package server

import (
	"context"
	"errors"
	"io"
	"io/fs"
	"os"
	pathpkg "path"
	"path/filepath"
	"strings"
	"sync"

	"aurago/internal/codehistory"
	"aurago/internal/desktop"

	"github.com/pkg/sftp"
)

// codeStudioDisk is the file system of a workspace as the checkpoints of the agent see it.
// Paths are relative to the workspace, in slash form. Nothing follows a symbolic link at
// the path itself. The methods can be used at the same time.
type codeStudioDisk interface {
	Lstat(path string) (fs.FileInfo, error)
	ReadDir(path string) ([]fs.FileInfo, error)
	// Read returns a regular file of at most max bytes.
	Read(path string, max int64) ([]byte, error)
	Readlink(path string) (string, error)

	Remove(path string) error // a file, a link or an empty folder
	Mkdir(path string, mode fs.FileMode) error
	Chmod(path string, mode fs.FileMode) error
	Symlink(target, path string) error
	Rename(from, to string) error
}

// codeStudioFileState is what is at a path at one moment. The zero value says that there
// is nothing.
type codeStudioFileState struct {
	Exists   bool
	Type     codehistory.FileType
	Mode     fs.FileMode // permission bits; 0 for a link or if unknown
	Size     int64
	Modified int64  // in nanoseconds, of a regular file; 0 if unknown
	SHA      string // of the content or of where a link leads; "" if it was not read
	Content  []byte // nil if it was not read or is no longer needed
}

func (s codeStudioFileState) isFolder() bool {
	return s.Exists && s.Type == codehistory.TypeFolder
}

func (s codeStudioFileState) isFile() bool { return s.Exists && s.Type == codehistory.TypeFile }

// same reports whether both states have the same content. Files that were not read are
// compared by size and time.
func (s codeStudioFileState) same(other codeStudioFileState) bool {
	switch {
	case s.Exists != other.Exists || s.Type != other.Type:
		return false
	case !s.Exists || s.Type == codehistory.TypeFolder:
		return true
	case s.SHA != "" && other.SHA != "":
		return s.SHA == other.SHA
	}
	return s.Size == other.Size && s.Modified == other.Modified && s.Modified != 0
}

// sameMode ignores what one of the states does not know, and folders.
func (s codeStudioFileState) sameMode(other codeStudioFileState) bool {
	return !s.isFile() || !other.isFile() || s.Mode == 0 || other.Mode == 0 || s.Mode == other.Mode
}

// errCodeStudioSpecialFile is a device, a socket or a pipe. Checkpoints leave them alone.
var errCodeStudioSpecialFile = errors.New("not a file, a folder or a link")

// lookAtCodeStudioFile reads what is at the path. Files of more than limit bytes are only
// measured, all of them if limit is negative.
func lookAtCodeStudioFile(d codeStudioDisk, path string, limit int64) (codeStudioFileState, error) {
	info, err := d.Lstat(path)
	if codeStudioNothingThere(err) {
		return codeStudioFileState{}, nil
	}
	if err != nil {
		return codeStudioFileState{}, err
	}
	return codeStudioStateOf(d, path, info, limit)
}

func codeStudioStateOf(d codeStudioDisk, path string, info fs.FileInfo, limit int64) (codeStudioFileState, error) {
	state := codeStudioFileState{Exists: true, Mode: info.Mode().Perm()}
	switch {
	case info.IsDir():
		state.Type = codehistory.TypeFolder
	case info.Mode()&fs.ModeSymlink != 0:
		target, err := d.Readlink(path)
		if err != nil {
			return codeStudioFileState{}, err
		}
		state.Type, state.Mode = codehistory.TypeLink, 0
		state.Content, state.Size, state.SHA = []byte(target), int64(len(target)), codehistory.SHA256([]byte(target))
	case info.Mode().IsRegular():
		state.Size, state.Modified = info.Size(), info.ModTime().UnixNano()
		if info.Size() > limit {
			return state, nil
		}
		content, err := d.Read(path, limit)
		if err != nil {
			return state, err
		}
		state.Content, state.Size, state.SHA = append([]byte{}, content...), int64(len(content)), codehistory.SHA256(content)
	default:
		return codeStudioFileState{}, errCodeStudioSpecialFile
	}
	return state, nil
}

// codeStudioNothingThere recognises a missing file, also below a path that is a file.
func codeStudioNothingThere(err error) bool {
	return err != nil && (errors.Is(err, fs.ErrNotExist) || strings.Contains(err.Error(), "not a directory"))
}

// ---- local ----

// codeStudioRootDisk is the folder of the desktop, which is /workspace in the container.
type codeStudioRootDisk struct{ root *os.Root }

func (d codeStudioRootDisk) Lstat(path string) (fs.FileInfo, error) {
	return d.root.Lstat(filepath.FromSlash(path))
}

func (d codeStudioRootDisk) ReadDir(path string) ([]fs.FileInfo, error) {
	dir, err := d.root.Open(filepath.FromSlash(path))
	if err != nil {
		return nil, err
	}
	defer dir.Close()
	return dir.Readdir(-1)
}

func (d codeStudioRootDisk) Read(path string, max int64) ([]byte, error) {
	file, err := d.root.Open(filepath.FromSlash(path))
	if err != nil {
		return nil, err
	}
	defer file.Close()
	content, err := io.ReadAll(io.LimitReader(file, max+1))
	if err == nil && int64(len(content)) > max {
		err = errors.New("the file grew while it was read")
	}
	return content, err
}

func (d codeStudioRootDisk) Readlink(path string) (string, error) {
	return d.root.Readlink(filepath.FromSlash(path))
}

func (d codeStudioRootDisk) Remove(path string) error { return d.root.Remove(filepath.FromSlash(path)) }

func (d codeStudioRootDisk) Mkdir(path string, mode fs.FileMode) error {
	return d.root.Mkdir(filepath.FromSlash(path), mode.Perm())
}

func (d codeStudioRootDisk) Chmod(path string, mode fs.FileMode) error {
	return d.root.Chmod(filepath.FromSlash(path), mode.Perm())
}

func (d codeStudioRootDisk) Symlink(target, path string) error {
	return d.root.Symlink(target, filepath.FromSlash(path))
}

func (d codeStudioRootDisk) Rename(from, to string) error {
	if _, err := d.Lstat(to); err == nil && !strings.EqualFold(from, to) {
		return fs.ErrExist
	}
	return d.root.Rename(filepath.FromSlash(from), filepath.FromSlash(to))
}

// ---- SSH ----

// codeStudioSFTPDisk is the folder of an SSH workspace. Like every other access, it does
// not leave the workspace through a link in a parent folder.
type codeStudioSFTPDisk struct {
	b     *codeStudioSSHBackend
	files codeStudioSFTP

	mu       sync.Mutex
	confined map[string]error // by parent folder
}

func (d *codeStudioSFTPDisk) at(path string) (string, error) {
	target, err := codeStudioRemotePath(d.b.root, codeStudioWorkspaceRoot+"/"+path)
	if err != nil {
		return "", err
	}
	parent := pathpkg.Dir(target)
	if target == pathpkg.Clean(d.b.root) {
		parent = target // what is above it does not matter
	}
	d.mu.Lock()
	err, known := d.confined[parent]
	d.mu.Unlock()
	if !known {
		err = d.b.confine(d.files, parent)
		d.mu.Lock()
		if d.confined == nil {
			d.confined = map[string]error{}
		}
		d.confined[parent] = err
		d.mu.Unlock()
	}
	return target, err
}

// codeStudioSFTPDo runs an operation and gives a lost connection its code. A missing file
// stays recognisable.
func codeStudioSFTPDo[T any](d *codeStudioSFTPDisk, path string, run func(target string) (T, error)) (T, error) {
	target, err := d.at(path)
	if err != nil {
		var none T
		return none, err
	}
	result, err := run(target)
	if err != nil && !codeStudioSFTPNotExist(err) {
		err = codeStudioSFTPError(err, path)
	} else if err != nil {
		err = fs.ErrNotExist
	}
	return result, err
}

func (d *codeStudioSFTPDisk) change(path string, run func(target string) error) error {
	_, err := codeStudioSFTPDo(d, path, func(target string) (struct{}, error) { return struct{}{}, run(target) })
	return err
}

func (d *codeStudioSFTPDisk) Lstat(path string) (fs.FileInfo, error) {
	return codeStudioSFTPDo(d, path, d.files.Lstat)
}

func (d *codeStudioSFTPDisk) ReadDir(path string) ([]fs.FileInfo, error) {
	return codeStudioSFTPDo(d, path, d.files.ReadDir)
}

func (d *codeStudioSFTPDisk) Read(path string, max int64) ([]byte, error) {
	return codeStudioSFTPDo(d, path, func(target string) ([]byte, error) { return d.files.Read(target, path, max) })
}

func (d *codeStudioSFTPDisk) Readlink(path string) (string, error) {
	return codeStudioSFTPDo(d, path, d.files.ReadLink)
}

func (d *codeStudioSFTPDisk) Remove(path string) error { return d.change(path, d.files.Remove) }

func (d *codeStudioSFTPDisk) Mkdir(path string, mode fs.FileMode) error {
	return d.change(path, func(target string) error {
		return d.files.do(func(client *sftp.Client) error {
			if err := client.Mkdir(target); err != nil {
				return err
			}
			return client.Chmod(target, mode.Perm())
		})
	})
}

func (d *codeStudioSFTPDisk) Chmod(path string, mode fs.FileMode) error {
	return d.change(path, func(target string) error { return d.files.Chmod(target, mode.Perm()) })
}

func (d *codeStudioSFTPDisk) Symlink(target, path string) error {
	return d.change(path, func(link string) error { return d.files.Symlink(target, link) })
}

// Rename uses the rename of the SFTP protocol, which replaces nothing.
func (d *codeStudioSFTPDisk) Rename(from, to string) error {
	target, err := d.at(to)
	if err != nil {
		return err
	}
	if _, err := d.files.Lstat(target); err == nil && !strings.EqualFold(from, to) {
		return fs.ErrExist
	}
	return d.change(from, func(source string) error { return d.files.Rename(source, target) })
}

// ---- access ----

// withCodeStudioDisk runs fn on the files of a workspace, without its container. To
// change files, no other change of the desktop runs meanwhile; on SSH nothing can be
// locked, so fn checks as late as it can.
func (h codeStudioHandlers) withCodeStudioDisk(ctx context.Context, ws string, change bool, fn func(codeStudioDisk) error) error {
	if ws != codeStudioLocalWorkspaceID {
		b, err := h.codeStudioBackendByID(ctx, ws)
		if err != nil {
			return err
		}
		return withCodeStudioBackendDisk(ctx, b, change, fn)
	}
	svc, _, err := h.server.getDesktopService(ctx)
	if err != nil {
		return codeStudioUnavailableError{err}
	}
	if change {
		return svc.WithWorkspace(ctx, func(root *os.Root) error { return fn(codeStudioRootDisk{root}) })
	}
	root, err := os.OpenRoot(svc.Config().WorkspaceDir)
	if err != nil {
		return codeStudioUnavailableError{err}
	}
	defer root.Close()
	return fn(codeStudioRootDisk{root})
}

// withCodeStudioBackendDisk runs fn on the files of an SSH workspace.
func withCodeStudioBackendDisk(ctx context.Context, b codeStudioBackend, change bool, fn func(codeStudioDisk) error) error {
	remote, ok := b.(*codeStudioSSHBackend)
	if !ok {
		return errCodeStudioUnsupported
	}
	return remote.sftpDo(ctx, !change, func(files codeStudioSFTP) error { return fn(&codeStudioSFTPDisk{b: remote, files: files}) })
}

// codeStudioDiskPath resolves links in the folders above a path, so that a file has one
// name. The desktop does the same for the local workspace.
func codeStudioDiskPath(d codeStudioDisk, path string) string {
	remote, ok := d.(*codeStudioSFTPDisk)
	if !ok {
		return path
	}
	target, err := remote.at(path)
	if err != nil {
		return path
	}
	root, err := remote.b.realRoot(remote.files)
	if err != nil {
		return path
	}
	parent, err := remote.files.RealPath(pathpkg.Dir(target))
	if err != nil {
		return path
	}
	virtual, err := codeStudioVirtualPath(root, parent)
	if err != nil {
		return path
	}
	return pathpkg.Join(codeStudioRelativePath(virtual), pathpkg.Base(path))
}

// codeStudioDesktopFiles gives the checked save (saveCodeStudioFile) the local workspace
// without its container: the agent writes through the desktop as well, and undoing must
// work while the container is down.
type codeStudioDesktopFiles struct {
	codeStudioBackend // nil: only the methods below are used
	svc               *desktop.Service
}

var _ codeStudioFileBackend = codeStudioDesktopFiles{}

func (b codeStudioDesktopFiles) Info() codeStudioWorkspaceInfo { return codeStudioLocalWorkspaceInfo() }

func (b codeStudioDesktopFiles) OpenDownload(context.Context, string) (*codeStudioDownload, error) {
	return nil, errCodeStudioUnsupported
}

func (b codeStudioDesktopFiles) Read(_ context.Context, vpath string, max int64) ([]byte, error) {
	root, err := os.OpenRoot(b.svc.Config().WorkspaceDir)
	if err != nil {
		return nil, err
	}
	defer root.Close()
	return codeStudioRootDisk{root}.Read(codeStudioRelativePath(vpath), max)
}

func (b codeStudioDesktopFiles) Write(ctx context.Context, vpath string, content []byte, createOnly bool) error {
	return b.svc.WithWorkspace(ctx, func(root *os.Root) error {
		err := desktop.WriteRootFile(ctx, root, codeStudioRelativePath(vpath), content, 0o600, !createOnly)
		if errors.Is(err, fs.ErrExist) {
			return codeStudioExistsError("file already exists")
		}
		return err
	})
}

func (b codeStudioDesktopFiles) Replace(ctx context.Context, vpath string, content []byte, max int64, approve func(current []byte) error) error {
	path := codeStudioRelativePath(vpath)
	return b.svc.WithWorkspace(ctx, func(root *os.Root) error {
		disk := codeStudioRootDisk{root}
		info, err := disk.Lstat(path)
		if err != nil {
			return codeStudioUnreadableError{codeStudioDiskError(err)}
		}
		if !info.Mode().IsRegular() {
			return codeStudioBadRequest("target must be a regular file, not a symlink or directory")
		}
		current, err := disk.Read(path, max)
		if err != nil {
			return codeStudioUnreadableError{codeStudioDiskError(err)}
		}
		if err := approve(current); err != nil {
			return err
		}
		return desktop.WriteRootFile(ctx, root, path, content, info.Mode(), true)
	})
}

// codeStudioDiskError words a missing file like the other backends, see
// codeStudioFileMissing.
func codeStudioDiskError(err error) error {
	if codeStudioNothingThere(err) {
		return codeStudioBadRequest("no such file or directory")
	}
	return err
}

func codeStudioRelativePath(vpath string) string {
	return strings.TrimPrefix(strings.TrimPrefix(vpath, codeStudioWorkspaceRoot), "/")
}
