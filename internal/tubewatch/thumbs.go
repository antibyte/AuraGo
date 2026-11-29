package tubewatch

import (
	"context"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"mime"
	"net/http"
	"os"
	"path/filepath"
	"sync"
)

var imageTypes = map[string]bool{"image/jpeg": true, "image/png": true, "image/webp": true}

type thumbCache struct {
	dir   string
	fetch Fetcher
	log   *slog.Logger

	slotsOnce sync.Once
	slots     chan struct{}
}

const maxThumbFetches = 4

// acquire waits for one of maxThumbFetches outbound fetch slots; callers are queued, not rejected.
func (c *thumbCache) acquire(ctx context.Context) (func(), error) {
	c.slotsOnce.Do(func() { c.slots = make(chan struct{}, maxThumbFetches) })
	select {
	case c.slots <- struct{}{}:
		return func() { <-c.slots }, nil
	case <-ctx.Done():
		return nil, ctx.Err()
	}
}

// thumbURL returns "" unless videoID is a valid video id.
func thumbURL(videoID string) string {
	if !ValidVideoID(videoID) {
		return ""
	}
	return "https://i.ytimg.com/vi/" + videoID + "/mqdefault.jpg"
}

func (c *thumbCache) file(prefix, id string) string {
	if c.dir == "" {
		return ""
	}
	return filepath.Join(c.dir, prefix+id)
}

func (c *thumbCache) videoFile(id string) string {
	if !ValidVideoID(id) {
		return ""
	}
	return c.file("v_", id)
}

func (c *thumbCache) avatarFile(id string) string {
	if !ValidChannelID(id) {
		return ""
	}
	return c.file("c_", id)
}

func (c *thumbCache) removeVideos(ids []string) {
	for _, id := range ids {
		if f := c.videoFile(id); f != "" {
			_ = os.Remove(f)
		}
	}
}

func (c *thumbCache) removeAvatar(id string) {
	if f := c.avatarFile(id); f != "" {
		_ = os.Remove(f)
	}
}

func sniffImage(data []byte) string {
	if ct := http.DetectContentType(data); imageTypes[ct] {
		return ct
	}
	return ""
}

// get serves file when it holds a valid image, else fetches src (allowlisted hosts only) and caches it.
func (c *thumbCache) get(ctx context.Context, file, src string) ([]byte, string, error) {
	if src == "" {
		return nil, "", fmt.Errorf("%w: image id", ErrInvalidInput)
	}
	if file != "" {
		if f, err := os.Open(file); err == nil {
			data, rerr := io.ReadAll(io.LimitReader(f, ImageLimit+1))
			f.Close()
			if ct := sniffImage(data); rerr == nil && ct != "" && int64(len(data)) <= ImageLimit {
				return data, ct, nil
			}
			_ = os.Remove(file)
		}
	}
	release, err := c.acquire(ctx)
	if err != nil {
		return nil, "", err
	}
	res, err := c.fetch.Get(ctx, src, ImageLimit, nil, nil)
	release()
	switch {
	case errors.Is(err, ErrTooLarge):
		return nil, "", ErrTooLarge
	case err != nil:
		return nil, "", fmt.Errorf("%w: image fetch failed", ErrNotFound)
	case res.Status == http.StatusTooManyRequests:
		return nil, "", ErrRateLimited
	case res.Status != http.StatusOK:
		return nil, "", fmt.Errorf("%w: image http %d", ErrNotFound, res.Status)
	}
	declared, _, _ := mime.ParseMediaType(res.ContentType)
	ct := sniffImage(res.Body)
	if ct == "" || !imageTypes[declared] {
		return nil, "", fmt.Errorf("%w: not an image", ErrNotFound)
	}
	if file != "" {
		if err := writeAtomic(file, res.Body); err != nil && c.log != nil {
			c.log.Warn("[TubeWatch] Image cache write failed", "error", err)
		}
	}
	return res.Body, ct, nil
}

func writeAtomic(path string, data []byte) error {
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		return err
	}
	tmp, err := os.CreateTemp(filepath.Dir(path), ".tw-*")
	if err != nil {
		return err
	}
	name := tmp.Name()
	_, werr := tmp.Write(data)
	if cerr := tmp.Close(); werr == nil {
		werr = cerr
	}
	if werr == nil {
		werr = os.Rename(name, path)
	}
	if werr != nil {
		_ = os.Remove(name)
	}
	return werr
}
