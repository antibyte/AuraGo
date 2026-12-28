package ruview

import (
	"context"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"time"

	"aurago/internal/config"
)

// maxStorageEntries caps one walk. A data directory with more entries than
// this is treated as unreadable (storage_unreadable) instead of walked for
// minutes: the budget check must stay cheap enough to run on every recording
// start and every few seconds in the background.
const maxStorageEntries = 200_000

var (
	errStorageTooLarge   = errors.New("RuView data directory has too many entries")
	errStorageUnreadable = errors.New("RuView storage could not be checked")
)

func dataDirectory(c *config.Config) string {
	return filepath.Join(c.Directories.DataDir, "ruview", "data")
}

// A timestamp belongs to a completed walk. During a refresh the old sample
// stays expired and a concurrent start must fail closed.
func (m *Manager) sampleStorage(ctx context.Context, c *config.Config) (used int64, sampled bool, err error) {
	dir := dataDirectory(c)
	m.mu.Lock()
	if m.storageBusy {
		m.mu.Unlock()
		return 0, false, errStorageUnreadable
	}
	if dir == m.storageDir && !m.storageAt.IsZero() && time.Since(m.storageAt) < m.storageEvery {
		used, failed := m.storageUsed, m.storageErr
		m.mu.Unlock()
		if failed {
			return 0, false, errStorageUnreadable
		}
		return used, false, nil
	}
	m.storageBusy = true
	walk := m.walkStorage
	m.mu.Unlock()
	if walk == nil {
		walk = directoryBytes
	}
	used, err = walk(ctx, dir)
	m.mu.Lock()
	defer m.mu.Unlock()
	m.storageBusy = false
	if ctx.Err() != nil {
		return 0, false, ctx.Err()
	}
	m.storageAt, m.storageDir = time.Now(), dir
	m.storageUsed, m.storageKnown, m.storageErr = used, err == nil, err != nil
	return used, true, err
}

func (m *Manager) storageCheck(ctx context.Context, c *config.Config) (limited bool, err error) {
	used, _, err := m.sampleStorage(ctx, c)
	return err == nil && used >= c.RuView.StorageMB<<20, err
}

// directoryBytes sums the regular files below root. A missing root is empty
// (nothing recorded yet); links and special files are errors, and so is a
// directory with more than maxStorageEntries entries. The walk stops with ctx.
func directoryBytes(ctx context.Context, root string) (int64, error) {
	return walkBytes(ctx, root, maxStorageEntries)
}

func walkBytes(ctx context.Context, root string, limit int) (int64, error) {
	var size int64
	entries := 0
	err := filepath.WalkDir(root, func(path string, d os.DirEntry, err error) error {
		if err != nil {
			if path == root && errors.Is(err, fs.ErrNotExist) {
				return nil
			}
			return err
		}
		entries++
		if entries > limit {
			return errStorageTooLarge
		}
		if entries%256 == 0 {
			if err := ctx.Err(); err != nil {
				return err
			}
		}
		if d.Type()&os.ModeSymlink != 0 {
			return fmt.Errorf("RuView data directory contains a link")
		}
		if !d.IsDir() {
			i, e := d.Info()
			if e != nil {
				return e
			}
			if !i.Mode().IsRegular() {
				return fmt.Errorf("RuView data contains a special file")
			}
			size += i.Size()
		}
		return nil
	})
	if err == nil {
		err = ctx.Err()
	}
	return size, err
}
