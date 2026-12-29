package server

import (
	"bytes"
	"context"
	"crypto/rand"
	"errors"
	"fmt"
	"io"
	"net/http"
	"os"
	pathpkg "path"
	"sort"
	"strconv"
	"strings"
	"sync"
	"time"

	"aurago/internal/desktop"
	"aurago/internal/fileutil"

	"github.com/pkg/sftp"
	"golang.org/x/crypto/ssh"
)

var errCodeStudioOutsideRoot = errors.New("path is outside the workspace")

// normalizeCodeStudioRemoteRoot accepts absolute POSIX paths and ~ / ~/x (home = sftp Getwd).
func normalizeCodeStudioRemoteRoot(raw, home string) (string, error) {
	p := strings.TrimSpace(strings.ReplaceAll(raw, "\\", "/"))
	if strings.ContainsRune(p, 0) || p == "" {
		return "", errors.New("remote path is required")
	}
	if p == "~" || strings.HasPrefix(p, "~/") {
		if home == "" {
			return "", errors.New("remote home directory is unknown")
		}
		p = home + strings.TrimPrefix(p, "~")
	}
	if !strings.HasPrefix(p, "/") {
		return "", errors.New("remote path must be absolute")
	}
	return pathpkg.Clean(p), nil
}

func codeStudioRemoteInside(root, p string) bool {
	root, p = pathpkg.Clean(root), pathpkg.Clean(p)
	if root == "/" {
		return strings.HasPrefix(p, "/")
	}
	return p == root || strings.HasPrefix(p, root+"/")
}

// codeStudioRemotePath maps /workspace/<rel> to <root>/<rel>.
func codeStudioRemotePath(root, vpath string) (string, error) {
	v, err := sanitizeCodeStudioPath(vpath)
	if err != nil {
		return "", err
	}
	rel := strings.TrimPrefix(strings.TrimPrefix(v, codeStudioWorkspaceRoot), "/")
	if rel == "" {
		return pathpkg.Clean(root), nil
	}
	return pathpkg.Join(root, rel), nil
}

// codeStudioVirtualPath maps <root>/<rel> back to /workspace/<rel>.
func codeStudioVirtualPath(root, remote string) (string, error) {
	root, remote = pathpkg.Clean(root), pathpkg.Clean(remote)
	if !codeStudioRemoteInside(root, remote) {
		return "", errCodeStudioOutsideRoot
	}
	rel := strings.TrimPrefix(strings.TrimPrefix(remote, root), "/")
	if rel == "" {
		return codeStudioWorkspaceRoot, nil
	}
	return codeStudioWorkspaceRoot + "/" + rel, nil
}

func sortCodeStudioFileEntries(entries []codeStudioFileEntry) {
	sort.Slice(entries, func(i, j int) bool {
		if entries[i].Type != entries[j].Type {
			return entries[i].Type == "directory"
		}
		return strings.ToLower(entries[i].Name) < strings.ToLower(entries[j].Name)
	})
}

// codeStudioSSHCommandLine wraps a POSIX script for the user's login shell. A fish
// login shell can alter "\\" inside the single quotes; documented limitation.
func codeStudioSSHCommandLine(script string) string { return "sh -c " + shellQuote(script) }

// codeStudioCapabilitiesScript looks for the language servers in the same folders as their
// start does (handleRemoteLSP), and for the rest in the PATH that Exec has.
const codeStudioCapabilitiesScript = `printf 'os=%s\n' "$(uname -s 2>/dev/null)"
printf 'arch=%s\n' "$(uname -m 2>/dev/null)"
printf 'shell=%s\n' "${SHELL:-}"
has() { for t in "$@"; do if command -v "$t" >/dev/null 2>&1; then printf 'has=%s\n' "$t"; fi; done; }
has git grep gofmt python3
` + codeStudioRemoteLSPPath + `
has gopls pyright-langserver typescript-language-server clangd wasbas-lsp`

func parseCodeStudioCapabilities(output string, now time.Time) codeStudioCapabilities {
	caps := codeStudioCapabilities{Formatters: map[string]bool{"gofmt": false}, ProbedAt: now}
	for _, line := range strings.Split(output, "\n") {
		key, value, ok := strings.Cut(strings.TrimSpace(line), "=")
		if !ok {
			continue
		}
		switch key {
		case "os":
			caps.OS = value
		case "arch":
			caps.Arch = value
		case "shell":
			caps.Shell = value
		case "has":
			switch value {
			case "git":
				caps.Git = true
			case "grep":
				caps.Grep = true
			case "python3":
				caps.Python3 = true
			case "gofmt":
				caps.Formatters["gofmt"] = true
			case "gopls":
				caps.LSP.Go = true
			case "pyright-langserver":
				caps.LSP.Python = true
			case "typescript-language-server":
				caps.LSP.TypeScript = true
			case "clangd":
				caps.LSP.CPP = true
			case "wasbas-lsp":
				caps.LSP.WasBas = true
			}
		}
	}
	return caps
}

// codeStudioSSHGrepArgs: --null (not -Z: BSD grep reads -Z as decompress), -H for single files.
func codeStudioSSHGrepArgs(opts codeStudioSearchOptions, dir string) []string {
	args := []string{"grep", "-r", "-n", "-H", "-I", "-s", "--null"}
	if opts.Regex {
		args = append(args, "-E")
	} else {
		args = append(args, "-F")
	}
	if !opts.CaseSensitive {
		args = append(args, "-i")
	}
	if opts.WholeWord {
		args = append(args, "-w")
	}
	if inc := sanitizeCodeStudioGlob(opts.Include); inc != "" {
		args = append(args, "--include="+inc)
	}
	if exc := sanitizeCodeStudioExclude(opts.Exclude); exc != "" {
		args = append(args, "--exclude="+exc, "--exclude-dir="+exc)
	}
	return append(args, "-m", strconv.Itoa(opts.limit()+1), "-e", opts.Query, "--", dir)
}

// rewriteCodeStudioGrepPaths maps "remote\0rest\n" records to virtual paths; records
// outside root or incomplete are dropped.
func rewriteCodeStudioGrepPaths(root, output string) string {
	var b strings.Builder
	for output != "" {
		name, rest, ok := strings.Cut(output, "\x00")
		if !ok {
			break
		}
		line, tail, ended := strings.Cut(rest, "\n")
		output = tail
		if !ended {
			break
		}
		if v, err := codeStudioVirtualPath(root, name); err == nil {
			b.WriteString(v + "\x00" + line + "\n")
		}
	}
	return b.String()
}

type codeStudioSSHBackend struct {
	rec    codeStudioWorkspaceRecord
	root   string
	pool   *codeStudioSSHPool
	target codeStudioSSHTarget
	// programs is allowedPrograms, nil for a workspace that is not saved yet.
	programs func(repo string) string
}

var _ codeStudioBackend = (*codeStudioSSHBackend)(nil)

func newCodeStudioSSHBackend(rec codeStudioWorkspaceRecord, pool *codeStudioSSHPool, target codeStudioSSHTarget) *codeStudioSSHBackend {
	return &codeStudioSSHBackend{rec: rec, root: pathpkg.Clean(rec.Root), pool: pool, target: target}
}

func codeStudioSSHWorkspaceInfo(rec codeStudioWorkspaceRecord, target codeStudioSSHTarget, connected bool) codeStudioWorkspaceInfo {
	info := codeStudioWorkspaceInfo{ID: rec.ID, Kind: codeStudioWorkspaceKindSSH, Label: rec.Label, Root: rec.Root,
		DeviceID: rec.DeviceID, DeviceName: target.Name, Host: target.Host, Port: target.Port, User: target.User,
		Connected: connected, Capabilities: rec.Capabilities}
	if !rec.CreatedAt.IsZero() {
		created := rec.CreatedAt
		info.CreatedAt = &created
	}
	if !rec.LastUsedAt.IsZero() {
		used := rec.LastUsedAt
		info.LastUsedAt = &used
	}
	return info
}

func (b *codeStudioSSHBackend) allowedPrograms(repo string) string {
	if b.programs == nil {
		return ""
	}
	return b.programs(repo)
}

func (b *codeStudioSSHBackend) Info() codeStudioWorkspaceInfo {
	_, connected := b.pool.connected(b.rec.DeviceID)
	return codeStudioSSHWorkspaceInfo(b.rec, b.target, connected)
}

func (b *codeStudioSSHBackend) remote(vpath string) (string, error) {
	p, err := codeStudioRemotePath(b.root, vpath)
	if err != nil {
		return "", codeStudioBadRequest(err.Error())
	}
	return p, nil
}

func (b *codeStudioSSHBackend) sftpDo(ctx context.Context, retry bool, fn func(codeStudioSFTP) error) error {
	var retryable func(error) bool
	if retry {
		retryable = codeStudioSSHRetryAlways
	}
	return b.pool.withConn(ctx, b.rec.DeviceID, retryable, func(c *codeStudioSSHConn) error { return fn(c.files(ctx)) })
}

func codeStudioSFTPNotExist(err error) bool {
	var status *sftp.StatusError
	return errors.Is(err, os.ErrNotExist) || (errors.As(err, &status) && status.Code == uint32(sftp.ErrSSHFxNoSuchFile))
}

func codeStudioSFTPError(err error, what string) error {
	var status *sftp.StatusError
	switch {
	case err == nil || errors.Is(err, errCodeStudioSSHSilent):
		return err
	case codeStudioSSHBroken(err):
		return &codeStudioRemoteError{Status: http.StatusBadGateway, Code: "ssh_connection_lost", Message: "the SSH connection was lost", Err: err}
	case codeStudioSFTPNotExist(err):
		return codeStudioBadRequest(what + ": no such file or directory")
	case errors.Is(err, os.ErrPermission):
		return codeStudioBadRequest(what + ": permission denied")
	case errors.Is(err, os.ErrExist):
		return codeStudioExistsError(what + ": already exists")
	case errors.As(err, &status):
		return codeStudioBadRequest(what + ": " + codeStudioSFTPComplaint(status))
	}
	return err
}

// codeStudioSFTPComplaint returns what the server has said. The library puts it in quotes, in
// which codeStudioAnswerTo expects a name.
func codeStudioSFTPComplaint(status *sftp.StatusError) string {
	text := status.Error()
	from, to := strings.Index(text, `"`), strings.LastIndex(text, `"`)
	if said, err := strconv.Unquote(text[max(from, 0) : to+1]); err == nil && said != "" {
		return said
	}
	return text
}

func (b *codeStudioSSHBackend) realRoot(files codeStudioSFTP) (string, error) {
	c := files.c
	c.rootsMu.Lock()
	real, ok := c.realRoots[b.root]
	c.rootsMu.Unlock()
	if ok {
		return real, nil
	}
	real, err := files.RealPath(b.root)
	if err != nil {
		return "", codeStudioSFTPError(err, "workspace root")
	}
	real = pathpkg.Clean(real)
	c.rootsMu.Lock()
	c.realRoots[b.root] = real
	c.rootsMu.Unlock()
	return real, nil
}

// confine is a UX guard, NOT a security boundary: the same SSH user has a full shell in
// the terminal and exec. It stops editor operations from silently following a symlink
// out of the workspace. The nearest existing ancestor is resolved with RealPath.
func (b *codeStudioSSHBackend) confine(files codeStudioSFTP, remote string) error {
	_, err := b.placeOf(files, remote)
	return err
}

// placeOf is confine and returns the path without links.
func (b *codeStudioSSHBackend) placeOf(files codeStudioSFTP, remote string) (string, error) {
	realRoot, err := b.realRoot(files)
	if err != nil {
		return "", err
	}
	for p := remote; ; p = pathpkg.Dir(p) {
		real, err := files.RealPath(p)
		if err == nil {
			if !codeStudioRemoteInside(realRoot, real) {
				return "", codeStudioProbeRejection{message: "path is outside the workspace"}
			}
			return pathpkg.Join(real, strings.TrimPrefix(remote, p)), nil
		}
		if !codeStudioSFTPNotExist(err) {
			return "", codeStudioSFTPError(err, p)
		}
		if p == b.root || p == "/" {
			return remote, nil
		}
	}
}

// confineWrite is confine for the folder of a file that is about to be written. The agent
// may write into none of the folders .git, also behind a link.
func (b *codeStudioSSHBackend) confineWrite(ctx context.Context, files codeStudioSFTP, folder string) error {
	place, err := b.placeOf(files, folder)
	if err == nil && isCodeStudioAgentWrite(ctx) && fileutil.InGitFolder(place) {
		err = desktop.ErrAgentGitFolder
	}
	return err
}

func (b *codeStudioSSHBackend) List(ctx context.Context, vdir string) ([]codeStudioFileEntry, error) {
	dir, err := b.remote(vdir)
	if err != nil {
		return nil, err
	}
	var infos []os.FileInfo
	err = b.sftpDo(ctx, true, func(files codeStudioSFTP) error {
		if err := b.confine(files, dir); err != nil {
			return err
		}
		list, err := files.ReadDir(dir)
		infos = list
		return codeStudioSFTPError(err, vdir)
	})
	if err != nil {
		return nil, err
	}
	entries := make([]codeStudioFileEntry, 0, len(infos))
	for _, info := range infos {
		kind := "file" // ReadDir is lstat-based: a symlinked dir is a file, as locally
		if info.IsDir() {
			kind = "directory"
		}
		entries = append(entries, codeStudioFileEntry{Name: info.Name(), Path: pathpkg.Join(vdir, info.Name()),
			Type: kind, Size: info.Size(), Modified: info.ModTime().UTC()})
	}
	sortCodeStudioFileEntries(entries)
	return entries, nil
}

func (b *codeStudioSSHBackend) Probe(ctx context.Context, vpath string) (codeStudioFileProbe, error) {
	target, err := b.remote(vpath)
	if err != nil {
		return codeStudioFileProbe{}, codeStudioProbeRejection{message: err.Error()}
	}
	missing := codeStudioProbeRejection{message: "no such file or directory"}
	var probe codeStudioFileProbe
	err = b.sftpDo(ctx, true, func(files codeStudioSFTP) error {
		realRoot, err := b.realRoot(files)
		if err != nil {
			return err
		}
		real, err := files.RealPath(target)
		if err != nil {
			if codeStudioSFTPNotExist(err) {
				return missing
			}
			return codeStudioSFTPError(err, vpath)
		}
		virtual, err := codeStudioVirtualPath(realRoot, real)
		if err != nil {
			return codeStudioProbeRejection{message: "path is outside the workspace"}
		}
		info, err := files.Stat(real)
		if err != nil {
			if codeStudioSFTPNotExist(err) {
				return missing
			}
			return codeStudioSFTPError(err, vpath)
		}
		if !info.Mode().IsRegular() {
			return codeStudioProbeRejection{message: "not a regular file"}
		}
		probe = codeStudioFileProbe{Path: virtual, Size: info.Size(), Modified: info.ModTime().UTC()}
		return nil
	})
	return probe, err
}

func (b *codeStudioSSHBackend) Read(ctx context.Context, vpath string, max int64) ([]byte, error) {
	target, err := b.remote(vpath)
	if err != nil {
		return nil, err
	}
	var data []byte
	err = b.sftpDo(ctx, true, func(files codeStudioSFTP) error {
		if err := b.confine(files, target); err != nil {
			return err
		}
		data, err = files.Read(target, vpath, max)
		return err
	})
	return data, err
}

// codeStudioSFTPRead looks at the file first: opening a named pipe could block the
// connection forever, and a folder has no error of its own in SFTP.
func codeStudioSFTPRead(client *sftp.Client, target, what string, max int64) ([]byte, error) {
	tooLarge := &codeStudioStatusError{Status: http.StatusRequestEntityTooLarge, Message: "file exceeds configured maximum size"}
	info, err := client.Stat(target)
	switch {
	case err != nil:
		return nil, codeStudioSFTPError(err, what)
	case !info.Mode().IsRegular():
		return nil, codeStudioBadRequest(what + ": not a regular file")
	case info.Size() > max:
		return nil, tooLarge
	}
	f, err := client.Open(target)
	if err != nil {
		return nil, codeStudioSFTPError(err, what)
	}
	defer f.Close()
	data, err := io.ReadAll(io.LimitReader(f, max+1))
	if err != nil {
		return nil, codeStudioSFTPError(err, what)
	}
	if int64(len(data)) > max {
		return nil, tooLarge
	}
	return data, nil
}

func (b *codeStudioSSHBackend) Write(ctx context.Context, vpath string, content []byte, createOnly bool) error {
	target, err := b.remote(vpath)
	if err != nil {
		return err
	}
	if target == b.root {
		return codeStudioBadRequest("cannot write the workspace root")
	}
	parent := pathpkg.Dir(target)
	return b.sftpDo(ctx, !createOnly, func(files codeStudioSFTP) error {
		if err := b.confineWrite(ctx, files, parent); err != nil {
			return err
		}
		if err := files.MkdirAll(parent); err != nil {
			return codeStudioSFTPError(err, vpath)
		}
		if err := b.confineWrite(ctx, files, parent); err != nil {
			return err
		}
		mode := os.FileMode(0o644)
		info, err := files.Lstat(target)
		switch {
		case err == nil:
			if createOnly {
				return codeStudioExistsError("file already exists")
			}
			if !info.Mode().IsRegular() {
				return codeStudioBadRequest("target must be a regular file, not a symlink or directory")
			}
			mode = info.Mode().Perm()
		case !codeStudioSFTPNotExist(err):
			return codeStudioSFTPError(err, vpath)
		}
		return files.do(func(client *sftp.Client) error {
			if createOnly {
				return codeStudioSFTPWriteExclusive(client, target, content, mode)
			}
			temp, err := codeStudioSFTPUpload(client, parent, target, content, mode)
			if err != nil {
				return err
			}
			return codeStudioSFTPPublish(client, temp, target)
		})
	})
}

func codeStudioSFTPWriteExclusive(client *sftp.Client, target string, content []byte, mode os.FileMode) error {
	f, err := client.OpenFile(target, os.O_WRONLY|os.O_CREATE|os.O_EXCL)
	if err != nil {
		if errors.Is(err, os.ErrExist) {
			return codeStudioExistsError("file already exists")
		}
		return codeStudioSFTPError(err, target)
	}
	if _, err := f.Write(content); err != nil {
		_ = f.Close()
		_ = client.Remove(target)
		return codeStudioSFTPError(err, target)
	}
	if err := f.Close(); err != nil {
		_ = client.Remove(target)
		return codeStudioSFTPError(err, target)
	}
	_ = client.Chmod(target, mode) // best effort
	return nil
}

// codeStudioSFTPUpload writes a temporary sibling of target, which
// codeStudioSFTPPublish puts in its place.
func codeStudioSFTPUpload(client *sftp.Client, parent, target string, content []byte, mode os.FileMode) (string, error) {
	temp := pathpkg.Join(parent, ".aurago-save-"+strings.ToLower(rand.Text()))
	f, err := client.OpenFile(temp, os.O_WRONLY|os.O_CREATE|os.O_EXCL)
	if err != nil {
		return "", codeStudioSFTPError(err, target)
	}
	if _, err = f.Write(content); err != nil {
		_ = f.Close()
	} else {
		err = f.Close()
	}
	if err != nil {
		_ = client.Remove(temp)
		return "", codeStudioSFTPError(err, target)
	}
	_ = client.Chmod(temp, mode)
	return temp, nil
}

// codeStudioSFTPPublish puts the temporary file in the place of target.
func codeStudioSFTPPublish(client *sftp.Client, temp, target string) error {
	err := codeStudioSFTPReplace(client, temp, target)
	if err != nil {
		_ = client.Remove(temp)
	}
	return codeStudioSFTPError(err, target)
}

func (b *codeStudioSSHBackend) Delete(ctx context.Context, vpath string) error {
	target, err := b.remote(vpath)
	if err != nil {
		return err
	}
	if target == b.root {
		return codeStudioBadRequest("cannot change workspace root")
	}
	return b.sftpDo(ctx, false, func(files codeStudioSFTP) error {
		if err := b.confine(files, pathpkg.Dir(target)); err != nil {
			return err
		}
		return files.do(func(client *sftp.Client) error { return codeStudioSFTPRemoveAll(client, target) })
	})
}

// codeStudioSFTPRemoveAll never follows symlinks (Lstat / lstat-based ReadDir).
func codeStudioSFTPRemoveAll(client *sftp.Client, p string) error {
	info, err := client.Lstat(p)
	if err != nil {
		return codeStudioSFTPError(err, p)
	}
	if !info.IsDir() {
		return codeStudioSFTPError(client.Remove(p), p)
	}
	children, err := client.ReadDir(p)
	if err != nil {
		return codeStudioSFTPError(err, p)
	}
	for _, child := range children {
		if err := codeStudioSFTPRemoveAll(client, pathpkg.Join(p, child.Name())); err != nil {
			return err
		}
	}
	return codeStudioSFTPError(client.RemoveDirectory(p), p)
}

func (b *codeStudioSSHBackend) Mkdir(ctx context.Context, vpath string) error {
	target, err := b.remote(vpath)
	if err != nil {
		return err
	}
	return b.sftpDo(ctx, true, func(files codeStudioSFTP) error {
		if err := b.confine(files, target); err != nil {
			return err
		}
		return codeStudioSFTPError(files.MkdirAll(target), vpath)
	})
}

// codeStudioCappedBuffer keeps at most limit bytes and drains the rest (thread-safe:
// stdout and stderr may share it).
type codeStudioCappedBuffer struct {
	mu    sync.Mutex
	buf   []byte
	limit int
}

func newCodeStudioCappedBuffer(limit int) *codeStudioCappedBuffer {
	return &codeStudioCappedBuffer{limit: limit}
}

func (c *codeStudioCappedBuffer) Write(p []byte) (int, error) {
	c.mu.Lock()
	defer c.mu.Unlock()
	if room := c.limit - len(c.buf); room > 0 {
		c.buf = append(c.buf, p[:min(room, len(p))]...)
	}
	return len(p), nil
}

func (c *codeStudioCappedBuffer) String() string {
	c.mu.Lock()
	defer c.mu.Unlock()
	return string(c.buf)
}

// codeStudioRecordBuffer stops (closes full) after maxRecords lines or maxBytes.
type codeStudioRecordBuffer struct {
	mu                   sync.Mutex
	buf                  []byte
	records              int
	maxRecords, maxBytes int
	full                 chan struct{}
	once                 sync.Once
}

func newCodeStudioRecordBuffer(maxRecords, maxBytes int) *codeStudioRecordBuffer {
	return &codeStudioRecordBuffer{maxRecords: maxRecords, maxBytes: maxBytes, full: make(chan struct{})}
}

func (r *codeStudioRecordBuffer) Write(p []byte) (int, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	for _, ch := range p {
		if r.records >= r.maxRecords || len(r.buf) >= r.maxBytes {
			r.once.Do(func() { close(r.full) })
			break
		}
		r.buf = append(r.buf, ch)
		if ch == '\n' {
			r.records++
		}
	}
	return len(p), nil
}

func (r *codeStudioRecordBuffer) Full() bool {
	select {
	case <-r.full:
		return true
	default:
		return false
	}
}

// Complete returns the output up to the last full record.
func (r *codeStudioRecordBuffer) Complete() string {
	r.mu.Lock()
	defer r.mu.Unlock()
	if i := bytes.LastIndexByte(r.buf, '\n'); i >= 0 {
		return string(r.buf[:i+1])
	}
	return ""
}

func (b *codeStudioSSHBackend) run(ctx context.Context, script string, stdin []byte, stdout, stderr io.Writer, stop <-chan struct{}) (int, error) {
	code := -1
	err := b.pool.withConn(ctx, b.rec.DeviceID, codeStudioSSHRetrySessionOpen, func(c *codeStudioSSHConn) error {
		var err error
		code, err = c.run(ctx, codeStudioSSHCommandLine(script), stdin, stdout, stderr, stop)
		return err
	})
	return code, err
}

func (b *codeStudioSSHBackend) Exec(ctx context.Context, argv []string, vcwd string, stdin []byte, timeout time.Duration) (codeStudioExecResult, error) {
	if len(argv) == 0 || strings.TrimSpace(argv[0]) == "" {
		return codeStudioExecResult{}, errCodeStudioNoCommand
	}
	if timeout <= 0 || timeout > codeStudioMaxExecTime {
		timeout = codeStudioMaxExecTime
	}
	cwd := b.root
	if vcwd != "" {
		p, err := b.remote(vcwd)
		if err != nil {
			return codeStudioExecResult{}, err
		}
		cwd = p
	}
	ctx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()
	out := newCodeStudioCappedBuffer(codeStudioExecLimit(ctx) + 1)
	code, err := b.run(ctx, "cd "+shellQuote(cwd)+" && exec "+codeStudioShellJoin(argv), stdin, out, out, nil)
	if err != nil {
		if ctx.Err() != nil {
			return codeStudioExecResult{}, fmt.Errorf("code studio exec: %w", ctx.Err())
		}
		return codeStudioExecResult{}, err
	}
	return codeStudioExecResult{ExitCode: code, Output: out.String()}, nil
}

// Git pins English messages (codeStudioGitNotRepository / identity checks parse them).
func (b *codeStudioSSHBackend) Git(ctx context.Context, timeout time.Duration, args ...string) (codeStudioExecResult, error) {
	return b.Exec(ctx, codeStudioGitCommand(b, codeStudioGitEnglish, args...), "", nil, timeout)
}

func (b *codeStudioSSHBackend) Search(ctx context.Context, opts codeStudioSearchOptions) ([]codeStudioSearchResult, bool, error) {
	if strings.TrimSpace(opts.Query) == "" {
		return nil, false, errCodeStudioNoQuery
	}
	dir, err := b.remote(opts.Path)
	if err != nil {
		return nil, false, err
	}
	ctx, cancel := context.WithTimeout(ctx, 60*time.Second)
	defer cancel()
	out := newCodeStudioRecordBuffer(opts.limit()+1, 16<<20)
	errOut := newCodeStudioCappedBuffer(64 << 10)
	code, err := b.run(ctx, codeStudioShellJoin(codeStudioSSHGrepArgs(opts, dir)), nil, out, errOut, out.full)
	if err != nil && !out.Full() {
		return nil, false, err
	}
	text := out.Complete()
	if code == 127 {
		return nil, false, &codeStudioRemoteError{Status: http.StatusNotImplemented, Code: codeStudioCodeNotAvailable,
			Message: "Searching needs grep, which is not installed on " + b.target.Host + "."}
	}
	if code > 1 && text == "" && !out.Full() {
		return nil, false, codeStudioSearchError(errOut.String())
	}
	results, truncated, err := parseCodeStudioGrepRecords(rewriteCodeStudioGrepPaths(b.root, text), opts.limit())
	if err != nil {
		return nil, false, err
	}
	// grep can report an error after writing matches. Never offer bulk edits on that subset.
	return results, truncated || out.Full() || code > 1, nil
}

func (b *codeStudioSSHBackend) probeCapabilities(ctx context.Context) (*codeStudioCapabilities, error) {
	ctx, cancel := context.WithTimeout(ctx, 15*time.Second)
	defer cancel()
	out := newCodeStudioCappedBuffer(64 << 10)
	code, err := b.run(ctx, codeStudioCapabilitiesScript, nil, out, io.Discard, nil)
	if err != nil {
		return nil, err
	}
	if code != 0 {
		return nil, fmt.Errorf("capability probe exited with %d", code)
	}
	caps := parseCodeStudioCapabilities(out.String(), time.Now().UTC())
	return &caps, nil
}

// codeStudioSSHPipes are the streams of a session. Close ends every waiting Read and Write
// at once; the host may take longer.
type codeStudioSSHPipes struct {
	conn           *codeStudioSSHConn
	session        *ssh.Session
	input          *io.PipeReader // of the session
	stdin          *io.PipeWriter
	stdout, stderr *io.PipeReader
	release        func()
	once           sync.Once
	done           chan struct{} // closed when the session has ended on the host, too
	waitErr        error
}

// startCodeStudioSSHPipes takes over session and release. A terminal has no stderr of its own.
func startCodeStudioSSHPipes(ctx context.Context, c *codeStudioSSHConn, session *ssh.Session, release func(), terminal bool, command string) (*codeStudioSSHPipes, error) {
	p := &codeStudioSSHPipes{conn: c, session: session, release: release, done: make(chan struct{})}
	stdin, err := session.StdinPipe()
	if err == nil {
		var stdout, stderr *io.PipeWriter
		p.stdout, stdout = io.Pipe()
		p.stderr, stderr = p.stdout, stdout
		if !terminal {
			p.stderr, stderr = io.Pipe()
		}
		session.Stdout, session.Stderr = stdout, stderr
		if err = c.startSession(ctx, session, command); err == nil {
			p.input, p.stdin = codeStudioSSHInput(stdin)
			go func() {
				p.waitErr = session.Wait()
				_ = p.input.Close()
				_ = stdout.Close()
				_ = stderr.Close()
				release()
				close(p.done)
			}()
			return p, nil
		}
	}
	go session.Close()
	release()
	return nil, err
}

func (p *codeStudioSSHPipes) Read(b []byte) (int, error)  { return p.stdout.Read(b) }
func (p *codeStudioSSHPipes) Write(b []byte) (int, error) { return p.stdin.Write(b) }
func (p *codeStudioSSHPipes) CloseWrite() error           { return p.stdin.Close() }
func (p *codeStudioSSHPipes) Stderr() io.Reader           { return p.stderr }
func (p *codeStudioSSHPipes) Wait() error                 { <-p.done; return p.waitErr }

func (p *codeStudioSSHPipes) end(signal ssh.Signal) error {
	p.once.Do(func() {
		_ = p.input.Close()
		_ = p.stdout.Close()
		_ = p.stderr.Close()
		p.release()
		p.conn.hangUp(func() {
			if signal != "" {
				_ = p.session.Signal(signal)
			}
			_ = p.session.Close()
		}, p.done)
	})
	return nil
}

type codeStudioSSHTerminal struct{ *codeStudioSSHPipes }

func (t codeStudioSSHTerminal) Resize(_ context.Context, cols, rows int) error {
	return t.session.WindowChange(rows, cols)
}
func (t codeStudioSSHTerminal) End(context.Context) error { return t.end(ssh.SIGHUP) }
func (t codeStudioSSHTerminal) Close() error              { return t.end("") }

var (
	_ containerTerminalSession = codeStudioSSHTerminal{}
	_ containerTerminalEnder   = codeStudioSSHTerminal{}
)

// codeStudioSSHTerminalCommand: login shell in root; stays usable if root vanished.
func codeStudioSSHTerminalCommand(root string) string {
	return "exec sh -c " + shellQuote(`cd "$1" 2>/dev/null || printf 'aurago: cannot enter %s\r\n' "$1"; exec "${SHELL:-/bin/sh}" -l`) +
		" aurago-terminal " + shellQuote(root)
}

func (c *codeStudioSSHConn) acquireLong() (func(), error) {
	select {
	case c.longSem <- struct{}{}:
		return sync.OnceFunc(func() { <-c.longSem; c.touch() }), nil
	default:
		return nil, &codeStudioRemoteError{Status: http.StatusTooManyRequests, Code: "ssh_sessions_busy",
			Message: "Too many terminals, language servers and programs use this SSH connection. Close one and try again."}
	}
}

func (c *codeStudioSSHConn) openLongSession(ctx context.Context) (*ssh.Session, func(), error) {
	release, err := c.acquireLong()
	if err != nil {
		return nil, nil, err
	}
	session, err := c.openSession(ctx)
	if err != nil {
		release()
		return nil, nil, err
	}
	return session, release, nil
}

func (b *codeStudioSSHBackend) OpenTerminal(ctx context.Context, cols, rows int) (containerTerminalSession, error) {
	var term codeStudioSSHTerminal
	err := b.pool.withConn(ctx, b.rec.DeviceID, codeStudioSSHRetrySessionOpen, func(c *codeStudioSSHConn) error {
		session, release, err := c.openLongSession(ctx)
		if err != nil {
			return err
		}
		modes := ssh.TerminalModes{ssh.ECHO: 1, ssh.TTY_OP_ISPEED: 14400, ssh.TTY_OP_OSPEED: 14400}
		if err := c.ask(ctx, func() error { return session.RequestPty("xterm-256color", rows, cols, modes) }); err != nil {
			go session.Close()
			release()
			return err
		}
		pipes, err := startCodeStudioSSHPipes(ctx, c, session, release, true, codeStudioSSHTerminalCommand(b.root))
		term = codeStudioSSHTerminal{pipes}
		return err
	})
	if err != nil {
		return nil, err
	}
	return term, nil
}

type codeStudioSSHProcess struct{ *codeStudioSSHPipes }

func (p codeStudioSSHProcess) Close() error { return p.end(ssh.SIGKILL) }

func (b *codeStudioSSHBackend) StartProcess(ctx context.Context, argv []string, vcwd string) (codeStudioProcess, error) {
	if len(argv) == 0 {
		return nil, errCodeStudioNoCommand
	}
	cwd := b.root
	if vcwd != "" {
		p, err := b.remote(vcwd)
		if err != nil {
			return nil, err
		}
		cwd = p
	}
	var proc codeStudioSSHProcess
	err := b.pool.withConn(ctx, b.rec.DeviceID, codeStudioSSHRetrySessionOpen, func(c *codeStudioSSHConn) error {
		session, release, err := c.openLongSession(ctx)
		if err != nil {
			return err
		}
		command := codeStudioSSHCommandLine("cd " + shellQuote(cwd) + " && exec " + codeStudioShellJoin(argv))
		pipes, err := startCodeStudioSSHPipes(ctx, c, session, release, false, command)
		proc = codeStudioSSHProcess{pipes}
		return err
	})
	if err != nil {
		return nil, err
	}
	return proc, nil
}
