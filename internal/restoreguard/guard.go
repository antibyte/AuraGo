// Package restoreguard marks a data folder as freshly restored. While the mark
// is active, startup clean-up must not delete anything the database does not
// know: after a restore the database can be older than the files.
package restoreguard

import (
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"runtime"
	"syscall"
	"time"
)

// FileName is the guard file inside the protected data folder.
const FileName = ".restore-guard.json"

const maxBytes = 4 << 10

type guard struct {
	RestoreID string    `json:"restore_id"`
	Until     time.Time `json:"until"`
}

// Write publishes the guard in dir atomically and durably, readable by the
// owner only. It replaces an existing guard.
func Write(dir, restoreID string, until time.Time) error {
	if dir == "" || until.IsZero() {
		return errors.New("write restore guard: folder and end time are required")
	}
	data, err := json.Marshal(guard{RestoreID: restoreID, Until: until.UTC()})
	if err != nil {
		return fmt.Errorf("encode restore guard: %w", err)
	}
	if err := os.MkdirAll(dir, 0o750); err != nil {
		return fmt.Errorf("create restore guard folder: %w", err)
	}
	tmp, err := os.CreateTemp(dir, FileName+".tmp-*") // created with mode 0600
	if err != nil {
		return fmt.Errorf("create restore guard: %w", err)
	}
	defer os.Remove(tmp.Name())
	_, err = tmp.Write(data)
	if err == nil {
		err = tmp.Sync()
	}
	if closeErr := tmp.Close(); err == nil {
		err = closeErr
	}
	if err != nil {
		return fmt.Errorf("write restore guard: %w", err)
	}
	if err := os.Rename(tmp.Name(), filepath.Join(dir, FileName)); err != nil {
		return fmt.Errorf("publish restore guard: %w", err)
	}
	return syncDir(dir)
}

// Active reports whether clean-up in dir has to keep unknown data. Only a
// missing or an expired guard says no: a guard that is unreadable, malformed
// or not a regular file counts as active, because deleting data is the worse
// mistake.
func Active(dir string) bool {
	path := filepath.Join(dir, FileName)
	info, err := os.Lstat(path)
	if errors.Is(err, fs.ErrNotExist) {
		return false
	}
	if err != nil || !info.Mode().IsRegular() {
		return true
	}
	file, err := os.Open(path)
	if err != nil {
		return true
	}
	defer file.Close()
	data, err := io.ReadAll(io.LimitReader(file, maxBytes+1))
	if err != nil || len(data) > maxBytes {
		return true
	}
	var g guard
	if json.Unmarshal(data, &g) != nil || g.Until.IsZero() {
		return true
	}
	return time.Now().Before(g.Until)
}

// Remove deletes the guard of dir; a missing guard is not an error.
func Remove(dir string) error {
	if err := os.Remove(filepath.Join(dir, FileName)); err != nil && !errors.Is(err, fs.ErrNotExist) {
		return fmt.Errorf("remove restore guard: %w", err)
	}
	return nil
}

// syncDir makes the rename durable. Windows has no directory fsync, and some
// file systems refuse it.
func syncDir(dir string) error {
	if runtime.GOOS == "windows" {
		return nil
	}
	f, err := os.Open(dir)
	if err != nil {
		return fmt.Errorf("open restore guard folder: %w", err)
	}
	defer f.Close()
	if err := f.Sync(); err != nil && !errors.Is(err, syscall.EINVAL) && !errors.Is(err, errors.ErrUnsupported) {
		return fmt.Errorf("sync restore guard folder: %w", err)
	}
	return nil
}
