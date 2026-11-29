package tubewatch

import (
	"context"
	"errors"
	"log/slog"
	"path/filepath"
	"strings"
	"testing"
)

var testJPEG = "\xff\xd8\xff\xe0" + strings.Repeat("j", 64)

func TestThumbsCacheTypeAndSizeChecks(t *testing.T) {
	ctx := context.Background()
	f := newFakeFetcher()
	c := &thumbCache{dir: filepath.Join(t.TempDir(), "thumbs"), fetch: f, log: slog.Default()}
	f.set(thumbURL(vid(1)), fakePage{body: testJPEG, ctype: "image/jpeg"})
	f.set(thumbURL(vid(2)), fakePage{body: "<html>no</html>", ctype: "text/html"})
	f.set(thumbURL(vid(3)), fakePage{body: strings.Repeat("x", int(ImageLimit)+1), ctype: "image/jpeg"})
	for i := 0; i < 2; i++ {
		if data, ct, err := c.get(ctx, c.videoFile(vid(1)), thumbURL(vid(1))); err != nil || ct != "image/jpeg" || string(data) != testJPEG {
			t.Fatalf("thumb: %q %v", ct, err)
		}
	}
	if f.count(thumbURL(vid(1))) != 1 {
		t.Fatal("second read did not come from the disk cache")
	}
	if _, _, err := c.get(ctx, c.videoFile(vid(2)), thumbURL(vid(2))); !errors.Is(err, ErrNotFound) {
		t.Fatalf("non-image: %v", err)
	}
	if _, _, err := c.get(ctx, c.videoFile(vid(3)), thumbURL(vid(3))); !errors.Is(err, ErrTooLarge) {
		t.Fatalf("too large: %v", err)
	}
	c.removeVideos([]string{vid(1)})
	if _, _, err := c.get(ctx, c.videoFile(vid(1)), thumbURL(vid(1))); err != nil || f.count(thumbURL(vid(1))) != 2 {
		t.Fatal("removed thumbnail was not fetched again")
	}
}
