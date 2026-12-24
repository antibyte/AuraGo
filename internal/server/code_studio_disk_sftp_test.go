package server

import (
	"io"
	"os"
	"path/filepath"

	"github.com/pkg/sftp"
)

// studioDiskSFTP serves the disk of this computer as OpenSSH does: REALPATH follows links.
// The server of the sftp package only cleans the path.
type studioDiskSFTP struct{}

func studioDiskHandlers(sftp.Handlers) sftp.Handlers {
	return sftp.Handlers{FileGet: studioDiskSFTP{}, FilePut: studioDiskSFTP{}, FileCmd: studioDiskSFTP{}, FileList: studioDiskSFTP{}}
}

func (studioDiskSFTP) RealPath(name string) (string, error) { return filepath.EvalSymlinks(name) }

func (studioDiskSFTP) Readlink(name string) (string, error) { return os.Readlink(name) }

func (studioDiskSFTP) Fileread(r *sftp.Request) (io.ReaderAt, error) { return os.Open(r.Filepath) }

func (studioDiskSFTP) Filewrite(r *sftp.Request) (io.WriterAt, error) {
	flags := os.O_WRONLY
	for flag, set := range map[int]bool{os.O_CREATE: r.Pflags().Creat, os.O_EXCL: r.Pflags().Excl, os.O_TRUNC: r.Pflags().Trunc} {
		if set {
			flags |= flag
		}
	}
	return os.OpenFile(r.Filepath, flags, 0o600)
}

func (studioDiskSFTP) PosixRename(r *sftp.Request) error { return os.Rename(r.Filepath, r.Target) }

func (studioDiskSFTP) Filecmd(r *sftp.Request) error {
	switch r.Method {
	case "Setstat":
		if r.AttrFlags().Permissions {
			return os.Chmod(r.Filepath, r.Attributes().FileMode().Perm())
		}
		return nil
	case "Rename":
		if _, err := os.Lstat(r.Target); err == nil {
			return os.ErrExist
		}
		return os.Rename(r.Filepath, r.Target)
	case "Symlink": // Filepath is where the link leads
		return os.Symlink(r.Filepath, r.Target)
	case "Mkdir":
		return os.Mkdir(r.Filepath, 0o700)
	case "Rmdir", "Remove":
		return os.Remove(r.Filepath)
	}
	return sftp.ErrSSHFxOpUnsupported
}

func (studioDiskSFTP) Filelist(r *sftp.Request) (sftp.ListerAt, error) {
	if r.Method != "List" {
		info, err := os.Stat(r.Filepath)
		return studioDiskList{info}, err
	}
	entries, err := os.ReadDir(r.Filepath)
	var list studioDiskList
	for _, entry := range entries {
		if info, err := entry.Info(); err == nil {
			list = append(list, info)
		}
	}
	return list, err
}

func (studioDiskSFTP) Lstat(r *sftp.Request) (sftp.ListerAt, error) {
	info, err := os.Lstat(r.Filepath)
	return studioDiskList{info}, err
}

type studioDiskList []os.FileInfo

func (l studioDiskList) ListAt(out []os.FileInfo, offset int64) (int, error) {
	if offset >= int64(len(l)) {
		return 0, io.EOF
	}
	n := copy(out, l[offset:])
	if n < len(out) {
		return n, io.EOF
	}
	return n, nil
}
