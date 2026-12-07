package beyond

import (
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestUsageReserveReleaseAndLeft(t *testing.T) {
	path := filepath.Join(t.TempDir(), "beyond", "usage.json")
	u := NewUsage(path, nil)

	if got := u.Left(10); got != 10 {
		t.Fatalf("fresh Left = %d, want 10", got)
	}
	if !u.Reserve(3, 10) {
		t.Fatal("Reserve(3, 10) refused")
	}
	if got := u.Left(10); got != 7 {
		t.Fatalf("Left after 3 = %d, want 7", got)
	}
	u.Release(2)
	if got := u.Left(10); got != 9 {
		t.Fatalf("Left after release = %d, want 9", got)
	}
	u.Release(100)
	if got := u.Left(10); got != 10 {
		t.Fatalf("Left after an oversized release = %d, want 10", got)
	}
	u.Release(0)
	u.Release(-4)
	if got := u.Left(10); got != 10 {
		t.Fatalf("Left after ignored releases = %d, want 10", got)
	}

	if !u.Reserve(10, 10) {
		t.Fatal("Reserve up to the limit refused")
	}
	if u.Reserve(1, 10) {
		t.Fatal("Reserve past the limit accepted")
	}
	if got := u.Left(10); got != 0 {
		t.Fatalf("Left at the limit = %d, want 0", got)
	}
	if got := u.Left(20); got != 10 {
		t.Fatalf("Left with a higher limit = %d, want 10", got)
	}

	// A second counter over the same file sees the stored value.
	other := NewUsage(path, nil)
	if got := other.Left(10); got != 0 {
		t.Fatalf("second counter Left = %d, want 0", got)
	}

	// Limits that switch the AI off.
	if u.Reserve(1, 0) || u.Reserve(1, -1) || u.Reserve(-1, 10) {
		t.Fatal("a reservation was accepted that must be refused")
	}
	if got := u.Left(0); got != 0 {
		t.Fatalf("Left(0) = %d", got)
	}
}

func TestUsageStartsANewDayAtZero(t *testing.T) {
	now := time.Date(2026, 12, 6, 23, 30, 0, 0, time.Local)
	path := filepath.Join(t.TempDir(), "usage.json")
	u := NewUsage(path, func() time.Time { return now })

	if !u.Reserve(5, 10) {
		t.Fatal("Reserve refused")
	}
	if got := u.Left(10); got != 5 {
		t.Fatalf("Left = %d, want 5", got)
	}
	now = now.Add(2 * time.Hour) // next local day
	if got := u.Left(10); got != 10 {
		t.Fatalf("Left on the next day = %d, want 10", got)
	}
	if !u.Reserve(10, 10) {
		t.Fatal("Reserve on the next day refused")
	}
}

func TestUsageFailsClosedOnAnUnreadableFile(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "usage.json")
	if err := os.WriteFile(path, []byte("{not json"), 0o600); err != nil {
		t.Fatal(err)
	}
	u := NewUsage(path, nil)

	if u.Reserve(1, 10) {
		t.Fatal("a corrupt file still allowed a reservation")
	}
	if got := u.Left(10); got != 0 {
		t.Fatalf("Left with a corrupt file = %d, want 0", got)
	}
	if _, err := os.Stat(filepath.Join(dir, "usage.bad.json")); err != nil {
		t.Fatalf("the corrupt file was not kept as usage.bad.json: %v", err)
	}
	// The day stays blocked, also after a release.
	u.Release(1)
	if u.Reserve(1, 10) {
		t.Fatal("a blocked day accepted a reservation")
	}
}

func TestUsageFailsClosedOnAnUnreadablePath(t *testing.T) {
	dir := t.TempDir()
	// A directory in place of the file cannot be read or written.
	path := filepath.Join(dir, "usage.json")
	if err := os.Mkdir(path, 0o700); err != nil {
		t.Fatal(err)
	}
	u := NewUsage(path, nil)
	if u.Reserve(1, 10) {
		t.Fatal("an unreadable path allowed a reservation")
	}
	if got := u.Left(10); got != 0 {
		t.Fatalf("Left with an unreadable path = %d, want 0", got)
	}
}

func TestUsageRejectsAnInvalidDate(t *testing.T) {
	path := filepath.Join(t.TempDir(), "usage.json")
	if err := os.WriteFile(path, []byte(`{"date":"06.12.2026","calls":3}`), 0o600); err != nil {
		t.Fatal(err)
	}
	u := NewUsage(path, nil)
	if got := u.Left(10); got != 0 {
		t.Fatalf("Left with an invalid date = %d, want 0", got)
	}
	if err := os.WriteFile(path, []byte(`{"date":"2026-12-06","calls":-3}`), 0o600); err != nil {
		t.Fatal(err)
	}
	if got := u.Left(10); got != 0 {
		t.Fatalf("Left with a negative counter = %d, want 0", got)
	}
}
