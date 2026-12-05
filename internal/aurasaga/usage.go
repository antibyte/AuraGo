package aurasaga

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"os"
	"path/filepath"
	"sync"
	"time"

	"aurago/internal/fileutil"
)

// The two counters of Usage.
const (
	UsageCalls = "calls"
	UsageChars = "chars"
)

// usageFile is the content of usage.json.
type usageFile struct {
	Date    string `json:"date"`
	Calls   int    `json:"calls"`
	Chars   int    `json:"chars"`
	Blocked bool   `json:"blocked,omitempty"` // both counters stay shut for the rest of this date
}

// Usage keeps the daily counters of model calls and cloud voice characters in one file. It fails
// closed: a file that cannot be read or understood stops spending.
type Usage struct {
	mu   sync.Mutex
	path string
	now  func() time.Time
}

// NewUsage makes the counters over the file at path. A nil clock means time.Now.
func NewUsage(path string, now func() time.Time) *Usage {
	if now == nil {
		now = time.Now
	}
	return &Usage{path: path, now: now}
}

func (u *Usage) badPath() string { return filepath.Join(filepath.Dir(u.path), "usage.bad.json") }

func (u *Usage) writeLocked(f usageFile) error {
	data, err := json.Marshal(f)
	if err != nil {
		return fmt.Errorf("aurasaga usage: encode: %w", err)
	}
	if err := os.MkdirAll(filepath.Dir(u.path), 0o700); err != nil {
		return fmt.Errorf("aurasaga usage: create directory: %w", err)
	}
	if err := fileutil.WriteFileContext(context.Background(), u.path, data, 0o600); err != nil {
		return fmt.Errorf("aurasaga usage: write: %w", err)
	}
	return nil
}

// loadLocked returns the counters of the current local date. A missing file or an older date starts
// at zero. A file that does not parse is renamed to usage.bad.json and replaced by one that blocks
// the rest of the day. Any other read error is returned.
func (u *Usage) loadLocked() (usageFile, error) {
	today := u.now().Format(time.DateOnly)
	fresh := usageFile{Date: today}
	data, err := os.ReadFile(u.path)
	if errors.Is(err, os.ErrNotExist) {
		return fresh, nil
	}
	if err != nil {
		return usageFile{}, fmt.Errorf("aurasaga usage: read: %w", err)
	}
	var cur usageFile
	if json.Unmarshal(data, &cur) != nil || cur.Calls < 0 || cur.Chars < 0 || !usageValidDate(cur.Date) {
		slog.Warn("aura saga usage file unreadable, blocking the day", "kept_as", filepath.Base(u.badPath()))
		_ = fileutil.Rename(u.path, u.badPath())
		fresh.Blocked = true
		if err := u.writeLocked(fresh); err != nil {
			return usageFile{}, err
		}
		return fresh, nil
	}
	if cur.Date != today {
		return fresh, nil
	}
	return cur, nil
}

func usageValidDate(date string) bool {
	_, err := time.Parse(time.DateOnly, date)
	return err == nil
}

func usageCounter(f *usageFile, kind string) *int {
	switch kind {
	case UsageCalls:
		return &f.Calls
	case UsageChars:
		return &f.Chars
	}
	return nil
}

// Reserve adds n to the counter of kind when the total stays within max, and writes the file. It
// answers false when the limit would be passed, the day is blocked, max is not positive, the file
// cannot be read or the write fails.
func (u *Usage) Reserve(kind string, n, max int) bool {
	if max <= 0 || n < 0 {
		return false
	}
	u.mu.Lock()
	defer u.mu.Unlock()
	cur, err := u.loadLocked()
	if err != nil || cur.Blocked {
		return false
	}
	c := usageCounter(&cur, kind)
	if c == nil || n > max-*c {
		return false
	}
	*c += n
	return u.writeLocked(cur) == nil
}

// Release gives n back to the counter of kind, never below zero. A blocked day stays blocked.
func (u *Usage) Release(kind string, n int) {
	if n <= 0 {
		return
	}
	u.mu.Lock()
	defer u.mu.Unlock()
	cur, err := u.loadLocked()
	if err != nil || cur.Blocked {
		return
	}
	c := usageCounter(&cur, kind)
	if c == nil {
		return
	}
	*c -= n
	if *c < 0 {
		*c = 0
	}
	_ = u.writeLocked(cur)
}

// Left is how much of max remains today for kind: 0 when the day is blocked, the file cannot be read
// or max is not positive.
func (u *Usage) Left(kind string, max int) int {
	if max <= 0 {
		return 0
	}
	u.mu.Lock()
	defer u.mu.Unlock()
	cur, err := u.loadLocked()
	if err != nil || cur.Blocked {
		return 0
	}
	c := usageCounter(&cur, kind)
	if c == nil || *c >= max {
		return 0
	}
	return max - *c
}
