package main

import (
	"io"
	"log/slog"
	"os"
	"path/filepath"
	"testing"

	"aurago/internal/testutil"
	"github.com/gofrs/flock"
)

func TestRemoveStrayDataLocks(t *testing.T) {
	skills, outside := t.TempDir(), t.TempDir()
	write := func(path, content string) string {
		t.Helper()
		if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, []byte(content), 0o600); err != nil {
			t.Fatal(err)
		}
		return path
	}
	lockIn := func(parts ...string) string {
		return write(filepath.Join(append(parts, "aurago-data.lock")...), "")
	}
	stray := []string{lockIn(skills, "pkg"), lockIn(skills, "pkg", "refs")}
	kept := []string{
		lockIn(skills),
		write(filepath.Join(skills, "full", "aurago-data.lock"), "not empty"),
		write(filepath.Join(skills, "pkg", "other.lock"), ""),
		lockIn(skills, "held"),
		lockIn(skills, "busy"),
		lockIn(outside),
	}
	testutil.DirectoryLink(t, filepath.Join(skills, "pkg", "linked"), outside)
	testutil.DirectoryLink(t, filepath.Join(skills, "alias"), outside)

	locks := make(dataDirectoryLocks)
	defer locks.close()
	if err := locks.acquire(filepath.Join(skills, "held")); err != nil {
		t.Fatal(err)
	}
	other := flock.New(filepath.Join(skills, "busy", "aurago-data.lock"))
	if ok, err := other.TryLock(); err != nil || !ok {
		t.Fatal(ok, err)
	}
	defer other.Close()

	removeStrayDataLocks(skills, locks, slog.New(slog.NewTextHandler(io.Discard, nil)))
	for _, path := range stray {
		if _, err := os.Lstat(path); !os.IsNotExist(err) {
			t.Errorf("%s stayed: %v", path, err)
		}
	}
	for _, path := range kept {
		if _, err := os.Lstat(path); err != nil {
			t.Errorf("%s is gone: %v", path, err)
		}
	}
}
