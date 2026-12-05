package aurasaga

import (
	"os"
	"path/filepath"
	"testing"
	"time"
)

type usageTestClock struct{ t time.Time }

func (c *usageTestClock) now() time.Time { return c.t }

func TestUsageReserveReleaseAndDayChange(t *testing.T) {
	path := filepath.Join(t.TempDir(), "sub", "usage.json")
	clk := &usageTestClock{time.Date(2026, 12, 5, 10, 0, 0, 0, time.Local)}
	u := NewUsage(path, clk.now)
	if got := u.Left(UsageCalls, 3); got != 3 {
		t.Fatalf("missing file: left %d", got)
	}
	if !u.Reserve(UsageCalls, 2, 3) || u.Reserve(UsageCalls, 2, 3) || !u.Reserve(UsageCalls, 1, 3) {
		t.Fatal("reserve against the limit misbehaves")
	}
	if u.Reserve(UsageCalls, 1, 0) || u.Reserve("other", 1, 5) {
		t.Fatal("max 0 or an unknown kind reserved")
	}
	if !u.Reserve(UsageChars, 100, 1000) {
		t.Fatal("chars not reserved")
	}
	u.Release(UsageCalls, 1)
	if got := u.Left(UsageCalls, 3); got != 1 {
		t.Fatalf("left after release: %d", got)
	}
	u.Release(UsageChars, 5000)
	if got := u.Left(UsageChars, 1000); got != 1000 {
		t.Fatalf("release went below zero: left %d", got)
	}
	// A new instance reads the same file; a new date starts at zero.
	u2 := NewUsage(path, clk.now)
	if got := u2.Left(UsageCalls, 3); got != 1 {
		t.Fatalf("persisted left: %d", got)
	}
	clk.t = clk.t.AddDate(0, 0, 1)
	if got := u2.Left(UsageCalls, 3); got != 3 {
		t.Fatalf("new day left: %d", got)
	}
}

func TestUsageBrokenFileBlocksTheDay(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "usage.json")
	if err := os.WriteFile(path, []byte("{not json"), 0o600); err != nil {
		t.Fatal(err)
	}
	clk := &usageTestClock{time.Date(2026, 12, 5, 10, 0, 0, 0, time.Local)}
	u := NewUsage(path, clk.now)
	if u.Reserve(UsageCalls, 1, 100) || u.Reserve(UsageChars, 1, 100) {
		t.Fatal("a broken file allowed spending")
	}
	if got := u.Left(UsageCalls, 100); got != 0 {
		t.Fatalf("left %d on a blocked day", got)
	}
	if b, err := os.ReadFile(filepath.Join(dir, "usage.bad.json")); err != nil || string(b) != "{not json" {
		t.Fatalf("bad file not kept: %v", err)
	}
	u.Release(UsageCalls, 1) // must not unblock
	if NewUsage(path, clk.now).Reserve(UsageCalls, 1, 100) {
		t.Fatal("the block did not survive a restart")
	}
	clk.t = clk.t.AddDate(0, 0, 1)
	if !u.Reserve(UsageCalls, 1, 100) {
		t.Fatal("the next day stayed blocked")
	}
}

func TestUsageReadErrorAndWriteFailure(t *testing.T) {
	dir := t.TempDir()
	clk := &usageTestClock{time.Date(2026, 12, 5, 10, 0, 0, 0, time.Local)}
	// The path is a directory: a read error other than "not found".
	if err := os.Mkdir(filepath.Join(dir, "usage.json"), 0o700); err != nil {
		t.Fatal(err)
	}
	if NewUsage(filepath.Join(dir, "usage.json"), clk.now).Reserve(UsageCalls, 1, 10) {
		t.Fatal("a read error reserved")
	}
	// The parent is a file: the write fails, so Reserve answers false.
	blocker := filepath.Join(dir, "file")
	if err := os.WriteFile(blocker, nil, 0o600); err != nil {
		t.Fatal(err)
	}
	if NewUsage(filepath.Join(blocker, "usage.json"), clk.now).Reserve(UsageCalls, 1, 10) {
		t.Fatal("a failed write reserved")
	}
}
