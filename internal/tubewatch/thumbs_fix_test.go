package tubewatch

import (
	"context"
	"errors"
	"log/slog"
	"os"
	"path/filepath"
	"testing"
)

func TestThumbsRejectUnsafeIDs(t *testing.T) {
	ctx := context.Background()
	root := t.TempDir()
	f := newFakeFetcher()
	c := &thumbCache{dir: filepath.Join(root, "thumbs"), fetch: f, log: slog.Default()}
	for _, id := range []string{"../x", "x/../../y", "a\\b", "", "short"} {
		if c.videoFile(id) != "" || c.avatarFile(id) != "" || thumbURL(id) != "" {
			t.Fatalf("id %q produced a path or url", id)
		}
		if _, _, err := c.get(ctx, c.videoFile(id), thumbURL(id)); !errors.Is(err, ErrInvalidInput) {
			t.Fatalf("id %q: %v", id, err)
		}
	}
	if len(f.calls) != 0 {
		t.Fatal("an invalid id reached the fetcher")
	}
	if c.videoFile(vid(1)) == "" || c.avatarFile(testChannel) == "" || thumbURL(vid(1)) == "" {
		t.Fatal("valid ids rejected")
	}
	if entries, _ := os.ReadDir(root); len(entries) != 0 {
		t.Fatal("something was created outside the cache")
	}
}
