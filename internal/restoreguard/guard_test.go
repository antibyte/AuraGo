package restoreguard

import (
	"os"
	"path/filepath"
	"testing"
	"time"
)

func TestGuardStates(t *testing.T) {
	write := func(content string) func(*testing.T, string) {
		return func(t *testing.T, dir string) {
			if err := os.WriteFile(filepath.Join(dir, FileName), []byte(content), 0o600); err != nil {
				t.Fatal(err)
			}
		}
	}
	guardUntil := func(d time.Duration) func(*testing.T, string) {
		return func(t *testing.T, dir string) {
			if err := Write(dir, "restore-1", time.Now().Add(d)); err != nil {
				t.Fatal(err)
			}
		}
	}
	tests := []struct {
		name  string
		setup func(*testing.T, string)
		want  bool
	}{
		{"missing", func(*testing.T, string) {}, false},
		{"active", guardUntil(time.Hour), true},
		{"expired", guardUntil(-time.Hour), false},
		{"malformed", write("{"), true},
		{"no end time", write(`{"restore_id":"x"}`), true},
		{"folder instead of file", func(t *testing.T, dir string) {
			if err := os.Mkdir(filepath.Join(dir, FileName), 0o750); err != nil {
				t.Fatal(err)
			}
		}, true},
		{"symlink", func(t *testing.T, dir string) {
			target := filepath.Join(t.TempDir(), "expired")
			if err := os.WriteFile(target, []byte(`{"until":"2000-01-01T00:00:00Z"}`), 0o600); err != nil {
				t.Fatal(err)
			}
			if err := os.Symlink(target, filepath.Join(dir, FileName)); err != nil {
				t.Skip("symlinks are not available:", err)
			}
		}, true},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			dir := t.TempDir()
			tt.setup(t, dir)
			if got := Active(dir); got != tt.want {
				t.Fatalf("Active = %t, want %t", got, tt.want)
			}
			if err := Remove(dir); err != nil {
				t.Fatal(err)
			}
			if err := Remove(dir); err != nil || Active(dir) {
				t.Fatalf("after Remove: err = %v, active = %t", err, Active(dir))
			}
		})
	}
}
