package server

import (
	"archive/tar"
	"bytes"
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"mime/multipart"
	"net/http"
	"net/url"
	pathpkg "path"
	"strconv"
	"strings"
	"time"

	"aurago/internal/codehistory"
	"aurago/internal/tools"

	"github.com/pkg/sftp"
)

// Saving and uploading files. A save or an upload never loses what was on disk before.

// codeStudioFileBackend is the part of a workspace behind checked saves and downloads. It
// is separate from codeStudioBackend, like codeStudioProcessBackend.
type codeStudioFileBackend interface {
	codeStudioBackend
	// Replace overwrites a file of at most max bytes if approve accepts what is on the
	// disk, which is read as late as possible. A codeStudioUnreadableError says that there
	// was nothing to approve.
	Replace(ctx context.Context, vpath string, content []byte, max int64, approve func(current codeStudioStanding) error) error
	// OpenDownload opens a file of any size for reading. The caller closes it.
	OpenDownload(ctx context.Context, vpath string) (*codeStudioDownload, error)
}

var (
	_ codeStudioFileBackend = (*codeStudioLocalBackend)(nil)
	_ codeStudioFileBackend = (*codeStudioSSHBackend)(nil)
)

func codeStudioFilesOf(b codeStudioBackend) (codeStudioFileBackend, error) {
	if files, ok := b.(codeStudioFileBackend); ok {
		return files, nil
	}
	return nil, &codeStudioRemoteError{Status: http.StatusNotImplemented, Code: codeStudioCodeNotAvailable,
		Message: "This function is not available.", Err: errCodeStudioUnsupported}
}

// codeStudioFileConflict refuses a save because the file is not what the caller has seen.
type codeStudioFileConflict struct {
	CurrentSHA string // empty when there is no file
	Refusal    string // why overwriting loses the content, "" when the history keeps it or there is none
}

func (e *codeStudioFileConflict) Error() string { return "the file has changed in the meantime" }

// codeStudioUnreadableError is a failure to read the file that a save would replace.
type codeStudioUnreadableError struct{ error }

func (e codeStudioUnreadableError) Unwrap() error { return e.error }

// errCodeStudioFileMoved: the file changed between the approval and the write.
var errCodeStudioFileMoved = errors.New("the file changed while it was being saved")

func (h codeStudioHandlers) handleWriteFile(w http.ResponseWriter, r *http.Request) {
	if h.rejectReadOnly(w) {
		return
	}
	var body struct {
		Path       string `json:"path"`
		Content    string `json:"content"`
		CreateOnly bool   `json:"create_only"`
		// ExpectedSHA is the hash of the file as the caller has seen it, empty when there must
		// be none. Without it the save overwrites what it finds.
		ExpectedSHA *string `json:"expected_sha"`
	}
	r.Body = http.MaxBytesReader(w, r.Body, h.maxFileSizeBytes()*6+4096)
	if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
		if tooLarge := (*http.MaxBytesError)(nil); errors.As(err, &tooLarge) {
			writeCodeStudioCoded(w, http.StatusRequestEntityTooLarge, map[string]any{"error": "The file is larger than the limit.",
				"code": "file_too_large", "limit": h.maxFileSizeBytes()})
			return
		}
		refuseCodeStudioRequest(w, "Invalid JSON")
		return
	}
	path, ok := codeStudioPath(w, firstNonEmpty(body.Path, r.URL.Query().Get("path")))
	if !ok {
		return
	}
	if int64(len(body.Content)) > h.maxFileSizeBytes() {
		h.writeFileTooLarge(w, int64(len(body.Content)))
		return
	}
	b, err := h.backendFor(r)
	if err != nil {
		writeCodeStudioBackendError(w, err)
		return
	}
	content := []byte(body.Content)
	switch {
	case body.CreateOnly:
		err = b.Write(r.Context(), path, content, true)
	case body.ExpectedSHA != nil:
		err = h.saveCodeStudioFile(r.Context(), b, path, content, *body.ExpectedSHA)
	default:
		h.keepCodeStudioFile(r.Context(), b, path)
		err = b.Write(r.Context(), path, content, false)
	}
	if err != nil {
		h.writeSaveError(w, err)
		return
	}
	writeJSON(w, h.finishCodeStudioSave(r.Context(), b, path, content))
}

// saveCodeStudioFile writes content if the file on disk still is what the caller has seen:
// expected is its SHA-256, or empty when there must be no file. What it finds goes into the
// history first, and a conflict says whether that worked.
func (h codeStudioHandlers) saveCodeStudioFile(ctx context.Context, b codeStudioBackend, path string, content []byte, expected string) error {
	files, err := codeStudioFilesOf(b)
	if err != nil {
		return err
	}
	expected = strings.ToLower(strings.TrimSpace(expected))
	approve := func(current codeStudioStanding) error {
		if current.SHA != expected {
			return &codeStudioFileConflict{CurrentSHA: current.SHA, Refusal: h.secureCodeStudioFile(ctx, b.Info().ID, current.version(path))}
		}
		h.recordCodeStudioFile(ctx, b.Info().ID, current.version(path), 0)
		return nil
	}
	if expected == "" {
		if err = b.Write(ctx, path, content, true); errors.Is(err, errCodeStudioExists) {
			var current codeStudioStanding
			if current, err = lookAtReplaceable(ctx, b, path, h.maxFileSizeBytes()); err == nil {
				err = approve(current)
			}
		}
	} else if err = files.Replace(ctx, path, content, h.maxFileSizeBytes(), approve); errors.Is(err, errCodeStudioFileMoved) {
		err = files.Replace(ctx, path, content, h.maxFileSizeBytes(), approve) // finds what came in between
	}
	if unreadable := (codeStudioUnreadableError{}); errors.As(err, &unreadable) && codeStudioFileMissing(unreadable) {
		return &codeStudioFileConflict{}
	}
	return err
}

// lookAtReplaceable returns the file that a save is about to replace, or why it cannot be
// compared with what the caller has seen.
func lookAtReplaceable(ctx context.Context, b codeStudioBackend, path string, max int64) (codeStudioStanding, error) {
	found, err := b.Look(ctx, path, max)
	if err != nil {
		return found, codeStudioUnreadableError{err}
	}
	return found, found.replaceable()
}

// writeSaveError answers a save, an upload or a move that changed nothing.
func (h codeStudioHandlers) writeSaveError(w http.ResponseWriter, err error) {
	var conflict *codeStudioFileConflict
	var unreadable codeStudioUnreadableError
	var coded *codeStudioRemoteError
	switch {
	case errors.As(err, &conflict):
		writeCodeStudioConflict(w, "file_changed", conflict)
	case errors.Is(err, errCodeStudioExists):
		answer := map[string]any{"error": codeStudioAnswerTo(err).Message, "code": "file_exists"}
		if occupied := (codeStudioOccupiedError{}); errors.As(err, &occupied) {
			answer["type"] = occupied.Type
		}
		writeCodeStudioCoded(w, http.StatusConflict, answer)
	case errors.As(err, &unreadable) && !errors.As(err, &coded):
		h.warnCodeStudioFiles("code studio could not compare a file before a save", "error", err)
		writeCodeStudioCoded(w, http.StatusConflict, map[string]any{"error": "The file on disk could not be compared. Nothing was written.",
			"code": "file_unreadable"})
	default:
		writeCodeStudioOpError(w, err)
	}
}

// writeCodeStudioConflict answers with the hash of the file as it is now, so that the page
// can ask the user and try again, and whether the history keeps its content.
func writeCodeStudioConflict(w http.ResponseWriter, code string, conflict *codeStudioFileConflict) {
	answer := map[string]any{"error": "The file has changed in the meantime.", "code": code,
		"current_sha": conflict.CurrentSHA, "kept": conflict.Refusal == ""}
	if conflict.Refusal != "" {
		answer["reason"] = conflict.Refusal
	}
	writeCodeStudioCoded(w, http.StatusConflict, answer)
}

func (h codeStudioHandlers) warnCodeStudioFiles(message string, args ...any) {
	if h.server != nil && h.server.Logger != nil {
		h.server.Logger.Warn(message, args...)
	}
}

// finishCodeStudioSave notes the new content and returns the answer.
func (h codeStudioHandlers) finishCodeStudioSave(ctx context.Context, b codeStudioBackend, path string, content []byte) map[string]any {
	ws := b.Info().ID
	h.notifyWorkspaceChange(ws, path)
	h.recordCodeStudioFile(ctx, ws, codehistory.NewVersion{Path: path, RealPath: realCodeStudioPath(ctx, b, path),
		Content: content, Source: codehistory.SourceSave}, codeStudioHistorySaveWait)
	return map[string]any{"status": "ok", "path": path, "size": len(content), "sha": codehistory.SHA256(content)}
}

// handleUpload is POST /api/code-studio/upload with the form fields path (a folder), file
// and create_only ("true" refuses to replace a file). The answer says what became of the
// content of a replaced file.
func (h codeStudioHandlers) handleUpload(w http.ResponseWriter, r *http.Request) {
	if !h.requirePermission(w, r, desktopScopeWrite) {
		return
	}
	if h.rejectReadOnly(w) {
		return
	}
	if r.Method != http.MethodPost {
		refuseCodeStudioMethod(w)
		return
	}
	limit := h.maxFileSizeBytes()
	if limit > codeStudioMaxUploadSize {
		limit = codeStudioMaxUploadSize
	}
	r.Body = http.MaxBytesReader(w, r.Body, limit+(1<<20))
	if err := r.ParseMultipartForm(1 << 20); err != nil {
		answer := map[string]any{"error": "This is not a valid upload.", "code": "invalid_request"}
		if tooLarge := (*http.MaxBytesError)(nil); errors.As(err, &tooLarge) {
			answer["code"], answer["limit"] = "file_too_large", limit
		}
		writeCodeStudioCoded(w, http.StatusBadRequest, answer)
		return
	}
	defer r.MultipartForm.RemoveAll()
	destDir, ok := codeStudioPath(w, r.FormValue("path"))
	if !ok {
		return
	}
	file, header, err := r.FormFile("file")
	if err != nil {
		refuseCodeStudioRequest(w, "The field file is missing.")
		return
	}
	defer file.Close()
	h.writeUploadedFile(w, r, destDir, file, header, limit)
}

func (h codeStudioHandlers) writeUploadedFile(w http.ResponseWriter, r *http.Request, destDir string, file multipart.File, header *multipart.FileHeader, limit int64) {
	if header == nil || strings.TrimSpace(header.Filename) == "" {
		refuseCodeStudioRequest(w, "The file has no name.")
		return
	}
	name := pathpkg.Base(strings.ReplaceAll(header.Filename, "\\", "/"))
	path, ok := codeStudioPath(w, pathpkg.Join(destDir, name))
	if !ok {
		return
	}
	var buf bytes.Buffer
	if _, err := io.CopyN(&buf, file, limit+1); err != nil && err != io.EOF {
		refuseCodeStudioRequest(w, "The upload could not be read.")
		return
	}
	if int64(buf.Len()) > limit {
		writeCodeStudioCoded(w, http.StatusRequestEntityTooLarge, map[string]any{"error": "file exceeds configured maximum size",
			"code": "file_too_large", "size": header.Size, "limit": limit})
		return
	}
	b, err := h.backendFor(r)
	if err != nil {
		writeCodeStudioBackendError(w, err)
		return
	}
	createOnly := r.FormValue("create_only") == "true"
	var replaced *codeStudioRemoval
	if !createOnly {
		replaced, _ = h.keepCodeStudioTarget(r.Context(), b, codeStudioRelativePath(path))
	}
	if err := b.Write(r.Context(), path, buf.Bytes(), createOnly); err != nil {
		h.writeSaveError(w, err)
		return
	}
	answer := h.finishCodeStudioSave(r.Context(), b, path, buf.Bytes())
	writeJSON(w, replaced.replacedBy(codehistory.SHA256(buf.Bytes())).in(answer))
}

// Replace reads the file in one exec and writes it in another. The write compares again
// inside the container, right before the rename.
func (b *codeStudioLocalBackend) Replace(ctx context.Context, vpath string, content []byte, max int64, approve func(current codeStudioStanding) error) error {
	current, err := lookAtReplaceable(ctx, b, vpath, max)
	if err != nil {
		return err
	}
	if err := approve(current); err != nil {
		return err
	}
	result, err := b.h.writeContainerFile(ctx, b.containerID, vpath, content, false, current.SHA)
	switch {
	case err != nil:
		return err
	case result.ExitCode == codeStudioFileMoved:
		return errCodeStudioFileMoved
	case result.ExitCode != 0:
		return codeStudioBadRequest(strings.TrimSpace(result.Output))
	}
	return nil
}

// Replace uploads first and reads the file afterwards, so that only the answer of the
// server and the rename lie between the approval and the new content.
func (b *codeStudioSSHBackend) Replace(ctx context.Context, vpath string, content []byte, max int64, approve func(current codeStudioStanding) error) error {
	target, err := b.remote(vpath)
	if err != nil {
		return err
	}
	if target == b.root {
		return codeStudioBadRequest("cannot write the workspace root")
	}
	parent, renaming := pathpkg.Dir(target), false
	// After a rename whose answer got lost, a second try would take the new content for
	// somebody else's.
	return b.pool.withConn(ctx, b.rec.DeviceID, func(error) bool { return !renaming }, func(c *codeStudioSSHConn) error {
		files := c.files(ctx)
		if err := b.confine(files, parent); err != nil {
			return err
		}
		info, err := files.Lstat(target)
		if err != nil {
			return codeStudioUnreadableError{codeStudioSFTPError(err, vpath)}
		}
		if !info.Mode().IsRegular() {
			return codeStudioBadRequest("target must be a regular file, not a symlink or directory")
		}
		temp, err := codeStudioSFTPCall(files, func(client *sftp.Client) (string, error) {
			return codeStudioSFTPUpload(client, parent, target, content, info.Mode().Perm())
		}, files.discard)
		if err != nil {
			return err
		}
		current, err := b.look(files, vpath, max)
		if err != nil {
			err = codeStudioUnreadableError{err}
		} else if err = current.replaceable(); err == nil {
			err = approve(current)
		}
		if err != nil {
			files.discard(temp)
			return err
		}
		renaming = true
		return files.do(func(client *sftp.Client) error { return codeStudioSFTPPublish(client, temp, target) })
	})
}

// ---- managed container ----

const (
	codeStudioFileExists = 73
	codeStudioFileMoved  = 74
)

// File bytes travel through Docker's archive API, never exec arguments. Only a
// generated regular staging file is extracted into /tmp, outside user projects.
func (a codeStudioDockerAdapter) PutArchive(ctx context.Context, containerID string, data []byte) error {
	endpoint := "/containers/" + url.PathEscape(containerID) + "/archive?path=%2Ftmp&copyUIDGID=true&noOverwriteDirNonDir=true"
	body, status, err := tools.DockerRequestBytesContext(ctx, a.cfg, http.MethodPut, endpoint, data, "application/x-tar")
	if err != nil {
		return fmt.Errorf("transfer code studio file: %w", err)
	}
	if status != http.StatusOK {
		return fmt.Errorf("transfer code studio file: HTTP %d: %s", status, strings.TrimSpace(string(body)))
	}
	return nil
}

// writeContainerFile replaces a file only while its SHA-256 is expected, unless that is empty.
func (h codeStudioHandlers) writeContainerFile(ctx context.Context, containerID, path string, content []byte, createOnly bool, expected string) (codeStudioExecResult, error) {
	ctx, cancel := context.WithTimeout(ctx, 30*time.Second)
	defer cancel()
	name := ".aurago-code-write-" + rand.Text()
	var payload bytes.Buffer
	tw := tar.NewWriter(&payload)
	if err := tw.WriteHeader(&tar.Header{Name: name, Typeflag: tar.TypeReg, Size: int64(len(content)), Mode: 0600, Uid: 1000, Gid: 1000}); err != nil {
		return codeStudioExecResult{}, fmt.Errorf("prepare code studio file: %w", err)
	}
	if _, err := tw.Write(content); err != nil {
		return codeStudioExecResult{}, fmt.Errorf("encode code studio file: %w", err)
	}
	if err := tw.Close(); err != nil {
		return codeStudioExecResult{}, fmt.Errorf("close code studio archive: %w", err)
	}
	stage := "/tmp/" + name
	defer func() {
		cleanup, cancelCleanup := context.WithTimeout(context.Background(), 5*time.Second)
		defer cancelCleanup()
		_, _ = h.docker.Exec(cleanup, containerID, []string{"rm", "-f", "--", stage}, 5*time.Second)
	}()
	if err := h.docker.PutArchive(ctx, containerID, payload.Bytes()); err != nil {
		return codeStudioExecResult{}, err
	}
	cmd := []string{"python3", "-c", codeStudioInstallFileScript,
		codeStudioWorkspaceRoot, path, stage, strconv.FormatBool(createOnly), fmt.Sprintf("%x", sha256.Sum256(content)), strconv.Itoa(len(content))}
	if expected != "" {
		cmd = append(cmd, expected)
	}
	return h.docker.Exec(ctx, containerID, cmd, 30*time.Second)
}

// Open parent directories relative to no-follow descriptors, then publish a
// complete sibling file. link is exclusive; replace is atomic on that filesystem.
// Python is part of the managed Code Studio runtime; execution uses its normal user.
const codeStudioInstallFileScript = `import hashlib, os, secrets, stat, sys
root, target, source, create_only, digest, size = sys.argv[1:7]
expected = sys.argv[7] if len(sys.argv) > 7 else ''
parent = None
temporary = None

def moved(name):
    try:
        fd = os.open(name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=parent)
    except FileNotFoundError:
        return True
    current = hashlib.sha256()
    with os.fdopen(fd, 'rb') as found:
        for chunk in iter(lambda: found.read(1 << 20), b''):
            current.update(chunk)
    return current.hexdigest() != expected

try:
    parts = os.path.relpath(target, root).split('/')
    if any(p in ('', '.', '..') for p in parts):
        raise ValueError('invalid workspace file path')
    parent = os.open(root, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
    for part in parts[:-1]:
        try:
            os.mkdir(part, 0o700, dir_fd=parent)
        except FileExistsError:
            pass
        child = os.open(part, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=parent)
        os.close(parent)
        parent = child
    name = parts[-1]
    mode = 0o644
    try:
        existing = os.stat(name, dir_fd=parent, follow_symlinks=False)
    except FileNotFoundError:
        existing = None
    if existing is not None:
        if create_only == 'true':
            raise FileExistsError('file already exists')
        if not stat.S_ISREG(existing.st_mode):
            raise ValueError('target must be a regular file, not a symlink or directory')
        probe = os.open(name, os.O_WRONLY | os.O_NOFOLLOW, dir_fd=parent)
        os.close(probe)
        mode = stat.S_IMODE(existing.st_mode) & 0o777
    fd = os.open(source, os.O_RDONLY | os.O_NOFOLLOW)
    with os.fdopen(fd, 'rb') as staged:
        if not stat.S_ISREG(os.fstat(staged.fileno()).st_mode):
            raise ValueError('invalid staged file')
        content = staged.read(int(size) + 1)
    if len(content) != int(size) or hashlib.sha256(content).hexdigest() != digest:
        raise ValueError('incomplete file transfer')
    temporary = '.aurago-save-' + secrets.token_hex(16)
    fd = os.open(temporary, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600, dir_fd=parent)
    with os.fdopen(fd, 'wb') as output:
        output.write(content)
        output.flush()
        os.fchmod(output.fileno(), mode)
        os.fsync(output.fileno())
    if create_only == 'true':
        os.link(temporary, name, src_dir_fd=parent, dst_dir_fd=parent, follow_symlinks=False)
    else:
        if expected and moved(name):
            print('the file changed while it was being saved', file=sys.stderr)
            sys.exit(74)
        os.replace(temporary, name, src_dir_fd=parent, dst_dir_fd=parent)
        temporary = None
except FileExistsError:
    print('file already exists', file=sys.stderr)
    sys.exit(73)
except Exception as error:
    print(str(error), file=sys.stderr)
    sys.exit(1)
finally:
    if temporary is not None and parent is not None:
        try:
            os.unlink(temporary, dir_fd=parent)
        except FileNotFoundError:
            pass
    if parent is not None:
        os.close(parent)
`
