package server

import (
	"bytes"
	"container/list"
	"context"
	"crypto/sha256"
	"errors"
	"fmt"
	"image"
	"image/draw"
	_ "image/gif"
	"image/jpeg"
	"image/png"
	"io"
	"net/http"
	"strconv"
	"strings"
	"sync"

	"aurago/internal/decisions"
	xdraw "golang.org/x/image/draw"
	_ "golang.org/x/image/webp"
)

const (
	desktopThumbMinSize   = 64
	desktopThumbMaxSize   = 1024
	desktopThumbDefault   = 256
	desktopThumbMaxPixels = 50_000_000
	desktopThumbCacheMax  = 64 << 20
	desktopThumbDecodes   = 2
)

var (
	errDesktopThumbTooLarge    = errors.New("image exceeds the thumbnail pixel limit")
	errDesktopThumbUnsupported = errors.New("image cannot be decoded")

	desktopThumbSlots = make(chan struct{}, desktopThumbDecodes)
	desktopThumbCache = newDesktopThumbLRU(desktopThumbCacheMax)
)

type desktopThumbEntry struct {
	key         string
	data        []byte
	contentType string
	// Size of the original after EXIF orientation, sent as X-Image-Width/Height.
	width, height int
}

// desktopThumbLRU is a byte-bounded in-memory LRU, safe for concurrent use.
type desktopThumbLRU struct {
	mu       sync.Mutex
	maxBytes int
	used     int
	order    *list.List
	items    map[string]*list.Element
}

func newDesktopThumbLRU(maxBytes int) *desktopThumbLRU {
	return &desktopThumbLRU{maxBytes: maxBytes, order: list.New(), items: map[string]*list.Element{}}
}

func (c *desktopThumbLRU) get(key string) (desktopThumbEntry, bool) {
	c.mu.Lock()
	defer c.mu.Unlock()
	el, ok := c.items[key]
	if !ok {
		return desktopThumbEntry{}, false
	}
	c.order.MoveToFront(el)
	return *el.Value.(*desktopThumbEntry), true
}

func (c *desktopThumbLRU) put(entry desktopThumbEntry) {
	if len(entry.data) > c.maxBytes {
		return
	}
	c.mu.Lock()
	defer c.mu.Unlock()
	if el, ok := c.items[entry.key]; ok {
		c.used -= len(el.Value.(*desktopThumbEntry).data)
		c.order.Remove(el)
		delete(c.items, entry.key)
	}
	c.items[entry.key] = c.order.PushFront(&entry)
	c.used += len(entry.data)
	for c.used > c.maxBytes {
		oldest := c.order.Back()
		if oldest == nil {
			break
		}
		evicted := oldest.Value.(*desktopThumbEntry)
		c.used -= len(evicted.data)
		delete(c.items, evicted.key)
		c.order.Remove(oldest)
	}
}

func handleDesktopThumbnail(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !requireDesktopPermission(s, w, r, desktopScopeRead) {
			return
		}
		if r.Method != http.MethodGet && r.Method != http.MethodHead {
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		side := desktopThumbDefault
		if raw := strings.TrimSpace(r.URL.Query().Get("size")); raw != "" {
			n, err := strconv.Atoi(raw)
			if err != nil {
				jsonError(w, "invalid size", http.StatusBadRequest)
				return
			}
			side = min(max(n, desktopThumbMinSize), desktopThumbMaxSize)
		}
		svc, _, err := s.getDesktopService(r.Context())
		if err != nil {
			jsonError(w, err.Error(), http.StatusServiceUnavailable)
			return
		}
		file, entry, mimeType, err := svc.OpenPreviewFile(r.Context(), r.URL.Query().Get("path"))
		if err != nil {
			jsonError(w, err.Error(), http.StatusBadRequest)
			return
		}
		defer file.Close()
		if !isDesktopPreviewImageMIME(mimeType) || mimeType == "image/avif" || mimeType == "image/bmp" {
			jsonError(w, "thumbnails are not available for this file type", http.StatusUnsupportedMediaType)
			return
		}
		maxSize := int64(svc.Config().MaxFileSizeMB) * 1024 * 1024
		if maxSize <= 0 {
			maxSize = 50 * 1024 * 1024
		}
		if entry.Size > maxSize {
			jsonError(w, "desktop thumbnail file exceeds max size", http.StatusRequestEntityTooLarge)
			return
		}

		key := fmt.Sprintf("%s|%d|%d|%d", entry.Path, side, entry.ModTime.UnixNano(), entry.Size)
		sum := sha256.Sum256([]byte(key))
		etag := fmt.Sprintf(`"%x"`, sum[:16])
		h := w.Header()
		h.Set("ETag", etag)
		h.Set("Cache-Control", "private, max-age=86400")
		h.Set("X-Content-Type-Options", "nosniff")
		if desktopThumbETagMatches(r.Header.Get("If-None-Match"), etag) {
			w.WriteHeader(http.StatusNotModified)
			return
		}

		// An error must not inherit the long-lived cache headers of the picture.
		fail := func(message string, status int) {
			h.Del("ETag")
			h.Set("Cache-Control", "no-store")
			jsonError(w, message, status)
		}

		cached, ok := desktopThumbCache.get(key)
		if !ok {
			// Reading happens inside the slot too: a folder view asks for many
			// thumbnails at once, and each original may be as large as maxSize.
			select {
			case desktopThumbSlots <- struct{}{}:
			case <-r.Context().Done():
				fail("request canceled", http.StatusServiceUnavailable)
				return
			}
			var encoded []byte
			var contentType string
			var origW, origH int
			data, err := io.ReadAll(io.LimitReader(file, maxSize+1))
			readOK := err == nil && int64(len(data)) <= maxSize
			if readOK {
				encoded, contentType, origW, origH, err = buildDesktopThumbnail(r.Context(), data, side)
			}
			<-desktopThumbSlots
			switch {
			case !readOK:
				fail("Could not read image", http.StatusBadRequest)
				return
			case errors.Is(err, errDesktopThumbTooLarge):
				fail(err.Error(), http.StatusRequestEntityTooLarge)
				return
			case err != nil:
				fail("thumbnails are not available for this file", http.StatusUnsupportedMediaType)
				return
			}
			cached = desktopThumbEntry{key: key, data: encoded, contentType: contentType, width: origW, height: origH}
			desktopThumbCache.put(cached)
		}
		h.Set("Content-Type", cached.contentType)
		h.Set("X-Image-Width", strconv.Itoa(cached.width))
		h.Set("X-Image-Height", strconv.Itoa(cached.height))
		h.Set("Access-Control-Expose-Headers", "X-Image-Width, X-Image-Height")
		h.Set("Content-Length", strconv.Itoa(len(cached.data)))
		w.WriteHeader(http.StatusOK)
		if r.Method == http.MethodGet {
			_, _ = w.Write(cached.data)
		}
	}
}

func desktopThumbETagMatches(header, etag string) bool {
	for _, part := range strings.Split(header, ",") {
		part = strings.TrimPrefix(strings.TrimSpace(part), "W/")
		if part == "*" || part == etag {
			return true
		}
	}
	return false
}

// buildDesktopThumbnail decodes untrusted bytes: the pixel limit is checked on
// the header before the full decode, a decoder panic becomes an error, the
// picture is fitted into side x side without upscaling, and the EXIF
// orientation of JPEGs is applied to the (small) result.
func buildDesktopThumbnail(ctx context.Context, data []byte, side int) (out []byte, contentType string, origW, origH int, err error) {
	defer func() {
		if recover() != nil {
			out, contentType, origW, origH, err = nil, "", 0, 0, errDesktopThumbUnsupported
		}
	}()
	cfg, format, cfgErr := image.DecodeConfig(bytes.NewReader(data))
	if cfgErr != nil || cfg.Width <= 0 || cfg.Height <= 0 {
		return nil, "", 0, 0, errDesktopThumbUnsupported
	}
	if int64(cfg.Width)*int64(cfg.Height) > desktopThumbMaxPixels {
		return nil, "", 0, 0, errDesktopThumbTooLarge
	}
	if ctx.Err() != nil {
		return nil, "", 0, 0, ctx.Err()
	}
	// image.Decode returns the first frame of an animated GIF.
	source, _, decErr := image.Decode(bytes.NewReader(data))
	if decErr != nil {
		return nil, "", 0, 0, errDesktopThumbUnsupported
	}
	bounds := source.Bounds()
	width, height := bounds.Dx(), bounds.Dy()
	if width <= 0 || height <= 0 {
		return nil, "", 0, 0, errDesktopThumbUnsupported
	}
	if longest := max(width, height); longest > side {
		scale := float64(side) / float64(longest)
		width, height = max(1, int(float64(width)*scale+.5)), max(1, int(float64(height)*scale+.5))
	}
	scaled := image.NewRGBA(image.Rect(0, 0, width, height))
	if width == bounds.Dx() && height == bounds.Dy() {
		draw.Draw(scaled, scaled.Bounds(), source, bounds.Min, draw.Src)
	} else {
		xdraw.CatmullRom.Scale(scaled, scaled.Bounds(), source, bounds, draw.Src, nil)
	}
	var result image.Image = scaled
	if format == "jpeg" {
		result = decisions.OrientImage(scaled, data)
	}
	origW, origH = cfg.Width, cfg.Height
	if rb := result.Bounds(); rb.Dx() != scaled.Bounds().Dx() || rb.Dy() != scaled.Bounds().Dy() {
		origW, origH = origH, origW // a quarter turn from the EXIF orientation
	}
	var buf bytes.Buffer
	if scaled.Opaque() {
		if err := jpeg.Encode(&buf, result, &jpeg.Options{Quality: 82}); err != nil {
			return nil, "", 0, 0, errDesktopThumbUnsupported
		}
		return buf.Bytes(), "image/jpeg", origW, origH, nil
	}
	if err := png.Encode(&buf, result); err != nil {
		return nil, "", 0, 0, errDesktopThumbUnsupported
	}
	return buf.Bytes(), "image/png", origW, origH, nil
}
