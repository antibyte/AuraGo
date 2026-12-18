package server

import (
	"bytes"
	"encoding/binary"
	"hash/crc32"
	"image"
	"image/color"
	"image/jpeg"
	"image/png"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
)

func writeDesktopThumbFile(t *testing.T, srv *Server, name string, data []byte) {
	t.Helper()
	dir := filepath.Join(srv.Cfg.VirtualDesktop.WorkspaceDir, "Pictures")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		t.Fatalf("mkdir: %v", err)
	}
	if err := os.WriteFile(filepath.Join(dir, name), data, 0o644); err != nil {
		t.Fatalf("write %s: %v", name, err)
	}
}

func getDesktopThumb(srv *Server, query string, header map[string]string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(http.MethodGet, "/api/desktop/thumbnail?"+query, nil)
	for k, v := range header {
		req.Header.Set(k, v)
	}
	rr := httptest.NewRecorder()
	handleDesktopThumbnail(srv)(rr, req)
	return rr
}

func TestDesktopThumbnailScalesWithoutUpscaling(t *testing.T) {
	t.Parallel()
	srv, _ := testDesktopMediaServer(t)
	var big, small bytes.Buffer
	if err := jpeg.Encode(&big, image.NewRGBA(image.Rect(0, 0, 400, 200)), nil); err != nil {
		t.Fatal(err)
	}
	if err := jpeg.Encode(&small, image.NewRGBA(image.Rect(0, 0, 30, 20)), nil); err != nil {
		t.Fatal(err)
	}
	writeDesktopThumbFile(t, srv, "big.jpg", big.Bytes())
	writeDesktopThumbFile(t, srv, "small.jpg", small.Bytes())

	rr := getDesktopThumb(srv, "path=Pictures/big.jpg&size=64", nil)
	if rr.Code != http.StatusOK || rr.Header().Get("Content-Type") != "image/jpeg" {
		t.Fatalf("big: status %d type %q body %s", rr.Code, rr.Header().Get("Content-Type"), rr.Body.String())
	}
	cfg, _, err := image.DecodeConfig(rr.Body)
	if err != nil || cfg.Width != 64 || cfg.Height != 32 {
		t.Fatalf("big thumbnail = %+v err %v, want 64x32", cfg, err)
	}
	if rr.Header().Get("X-Image-Width") != "400" || rr.Header().Get("X-Image-Height") != "200" {
		t.Fatalf("original size headers = %q x %q", rr.Header().Get("X-Image-Width"), rr.Header().Get("X-Image-Height"))
	}
	if got := rr.Header().Get("Cache-Control"); got != "private, max-age=86400" {
		t.Fatalf("cache-control = %q", got)
	}
	if rr.Header().Get("X-Content-Type-Options") != "nosniff" {
		t.Fatal("missing nosniff")
	}

	rr = getDesktopThumb(srv, "path=Pictures/small.jpg", nil)
	cfg, _, err = image.DecodeConfig(rr.Body)
	if err != nil || cfg.Width != 30 || cfg.Height != 20 {
		t.Fatalf("small thumbnail = %+v err %v, want 30x20 (no upscaling)", cfg, err)
	}
}

func TestDesktopThumbnailKeepsAlphaAsPNGAnd304(t *testing.T) {
	t.Parallel()
	srv, _ := testDesktopMediaServer(t)
	img := image.NewNRGBA(image.Rect(0, 0, 100, 100))
	img.Set(5, 5, color.NRGBA{R: 255, A: 128})
	var buf bytes.Buffer
	if err := png.Encode(&buf, img); err != nil {
		t.Fatal(err)
	}
	writeDesktopThumbFile(t, srv, "alpha.png", buf.Bytes())

	rr := getDesktopThumb(srv, "path=Pictures/alpha.png&size=64", nil)
	if rr.Code != http.StatusOK || rr.Header().Get("Content-Type") != "image/png" {
		t.Fatalf("status %d type %q", rr.Code, rr.Header().Get("Content-Type"))
	}
	etag := rr.Header().Get("ETag")
	if etag == "" {
		t.Fatal("missing ETag")
	}
	rr = getDesktopThumb(srv, "path=Pictures/alpha.png&size=64", map[string]string{"If-None-Match": etag})
	if rr.Code != http.StatusNotModified || rr.Body.Len() != 0 {
		t.Fatalf("conditional status = %d body len %d, want 304 empty", rr.Code, rr.Body.Len())
	}
}

func TestDesktopThumbnailRejectsUndecodableAndHugeImages(t *testing.T) {
	t.Parallel()
	srv, _ := testDesktopMediaServer(t)
	writeDesktopThumbFile(t, srv, "broken.png", []byte("not really a png"))
	writeDesktopThumbFile(t, srv, "vector.svg", []byte("<svg xmlns='http://www.w3.org/2000/svg'/>"))

	// Header-only PNG that claims 10000x10000 pixels; it must be refused before any decode.
	ihdr := make([]byte, 13)
	binary.BigEndian.PutUint32(ihdr[0:], 10000)
	binary.BigEndian.PutUint32(ihdr[4:], 10000)
	ihdr[8], ihdr[9] = 8, 2
	chunk := make([]byte, 8)
	binary.BigEndian.PutUint32(chunk, uint32(len(ihdr)))
	copy(chunk[4:], "IHDR")
	crc := crc32.NewIEEE()
	crc.Write(chunk[4:])
	crc.Write(ihdr)
	huge := append([]byte("\x89PNG\r\n\x1a\n"), chunk...)
	huge = append(huge, ihdr...)
	huge = binary.BigEndian.AppendUint32(huge, crc.Sum32())
	writeDesktopThumbFile(t, srv, "huge.png", huge)

	for path, want := range map[string]int{
		"Pictures/broken.png": http.StatusUnsupportedMediaType,
		"Pictures/vector.svg": http.StatusUnsupportedMediaType,
		"Pictures/huge.png":   http.StatusRequestEntityTooLarge,
	} {
		if rr := getDesktopThumb(srv, "path="+path, nil); rr.Code != want {
			t.Errorf("%s: status = %d, want %d (%s)", path, rr.Code, want, rr.Body.String())
		}
	}
}

func TestDesktopThumbnailRequiresPermission(t *testing.T) {
	t.Parallel()
	srv, _ := testDesktopMediaServer(t)
	rr := getDesktopThumb(srv, "path=Pictures/a.png", map[string]string{"Authorization": "Bearer not-a-valid-token"})
	if rr.Code != http.StatusForbidden {
		t.Fatalf("status = %d, want 403", rr.Code)
	}
}

func TestDesktopThumbnailReportsOrientedOriginalSize(t *testing.T) {
	t.Parallel()
	srv, _ := testDesktopMediaServer(t)
	var plain bytes.Buffer
	if err := jpeg.Encode(&plain, image.NewRGBA(image.Rect(0, 0, 400, 200)), nil); err != nil {
		t.Fatal(err)
	}
	exif := []byte{'E', 'x', 'i', 'f', 0, 0, 'I', 'I', 42, 0, 8, 0, 0, 0, 1, 0, 0x12, 1, 3, 0, 1, 0, 0, 0, 6, 0, 0, 0, 0, 0, 0, 0}
	segment := []byte{0xff, 0xe1, 0, 0}
	binary.BigEndian.PutUint16(segment[2:], uint16(len(exif)+2))
	segment = append(segment, exif...)
	rotated := append(append(bytes.Clone(plain.Bytes()[:2]), segment...), plain.Bytes()[2:]...)
	writeDesktopThumbFile(t, srv, "turned.jpg", rotated)
	// The second request is a cache hit and must send the same size.
	for i := 0; i < 2; i++ {
		rr := getDesktopThumb(srv, "path=Pictures/turned.jpg&size=64", nil)
		if rr.Code != http.StatusOK || rr.Header().Get("X-Image-Width") != "200" || rr.Header().Get("X-Image-Height") != "400" {
			t.Fatalf("request %d: status %d size %qx%q, want 200x400", i, rr.Code, rr.Header().Get("X-Image-Width"), rr.Header().Get("X-Image-Height"))
		}
	}
}
