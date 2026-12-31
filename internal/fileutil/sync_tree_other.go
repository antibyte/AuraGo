//go:build !linux

package fileutil

import (
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"runtime"
	"syscall"
)

// SyncTree makes everything written below root durable: it syncs every regular
// file and, except on Windows, which has no directory sync, every folder.
// Links are not followed. A file must be writable by the caller on Windows.
func SyncTree(root string) error {
	return filepath.WalkDir(root, func(path string, entry fs.DirEntry, err error) error {
		if err != nil {
			return fmt.Errorf("fileutil: sync tree: %w", err)
		}
		flag := os.O_RDONLY
		if runtime.GOOS == "windows" {
			if !entry.Type().IsRegular() {
				return nil
			}
			flag = os.O_RDWR
		} else if !entry.Type().IsRegular() && !entry.IsDir() {
			return nil
		}
		f, err := os.OpenFile(path, flag, 0)
		if err != nil {
			return fmt.Errorf("fileutil: open %s to sync: %w", path, err)
		}
		defer f.Close()
		err = f.Sync()
		if err != nil && (!entry.IsDir() || !errors.Is(err, syscall.EINVAL) && !errors.Is(err, errors.ErrUnsupported)) {
			return fmt.Errorf("fileutil: sync %s: %w", path, err)
		}
		return nil
	})
}
