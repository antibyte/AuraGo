//go:build !windows

package desktop

import (
	"os"
	"syscall"
)

const openNonblock = syscall.O_NONBLOCK

// openFileNoFollow refuses symlinks and special files. A named pipe would keep the open
// waiting for its other end, so nothing is waited for until the file is known to be one.
func openFileNoFollow(path string, flag int, perm os.FileMode) (*os.File, error) {
	// Opening some devices has an effect of its own.
	if info, err := os.Lstat(path); err == nil && info.Mode()&specialFile != 0 {
		return nil, errSpecialFilePath()
	}
	file, err := os.OpenFile(path, flag|syscall.O_NOFOLLOW|syscall.O_NOCTTY|openNonblock, perm)
	if err != nil {
		return nil, err
	}
	if info, err := file.Stat(); err != nil || info.Mode()&specialFile != 0 {
		_ = file.Close()
		if err != nil {
			return nil, err
		}
		return nil, errSpecialFilePath()
	}
	return file, nil
}
