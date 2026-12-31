package fileutil

import (
	"fmt"
	"os"

	"golang.org/x/sys/unix"
)

// SyncTree makes everything written below root durable. Linux flushes the file
// system that holds root in one call.
func SyncTree(root string) error {
	f, err := os.Open(root)
	if err != nil {
		return fmt.Errorf("fileutil: open %s to sync: %w", root, err)
	}
	defer f.Close()
	if err := unix.Syncfs(int(f.Fd())); err != nil {
		return fmt.Errorf("fileutil: sync file system of %s: %w", root, err)
	}
	return nil
}
