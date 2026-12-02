package server

import (
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"
	"time"

	"aurago/internal/config"
	"aurago/internal/unkernel"
)

func unkernelTestFiles() fstest.MapFS {
	at := time.Date(2026, 12, 1, 12, 0, 0, 0, time.UTC)
	file := func(data string) *fstest.MapFile {
		return &fstest.MapFile{Data: []byte(data), Mode: 0o644, ModTime: at}
	}
	return fstest.MapFS{
		"index.html":                    file("<!doctype html><script>window.KW={}</script><div id=app></div>"),
		"assets/index-abc.js":           file(strings.Repeat("console.log('unkernel page');\n", 40)),
		"release/v-test/kernel.wasm.gz": file("\x1f\x8b\x08\x00kernel-bytes"),
		"release/v-test/alpine.erofs":   file("0123456789"),
	}
}

// newUnkernelTestServer wires the route as registerUnkernelRoutes does, inside the middlewares that touch its
// headers: gzip, the security headers and, like the auth middleware for a signed-in request, no-store plus Pragma.
func newUnkernelTestServer(t *testing.T, enabled bool) http.Handler {
	t.Helper()
	cfg := &config.Config{}
	cfg.Unkernel.Enabled = enabled
	s := &Server{Cfg: cfg}
	mux := http.NewServeMux()
	mux.Handle("/unkernel/", s.unkernelHandler(unkernelTestFiles()))
	signedIn := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store, no-cache, must-revalidate, private")
		w.Header().Set("Pragma", "no-cache")
		mux.ServeHTTP(w, r)
	})
	return gzipMiddleware(securityHeadersMiddleware(signedIn, false, false))
}

func getUnkernel(h http.Handler, target string, headers map[string]string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(http.MethodGet, target, nil)
	for k, v := range headers {
		req.Header.Set(k, v)
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec
}

func TestUnkernelRouteKeepsItsHeadersThroughTheMiddleware(t *testing.T) {
	if unkernel.Prefix != "/unkernel/" {
		t.Fatalf("unkernel.Prefix = %q, but the route is registered at /unkernel/", unkernel.Prefix)
	}
	h := newUnkernelTestServer(t, true)
	kernel := getUnkernel(h, "/unkernel/release/v-test/kernel.wasm.gz", map[string]string{"Accept-Encoding": "gzip"})
	hdr := kernel.Header()
	if kernel.Code != http.StatusOK || kernel.Body.String() != "\x1f\x8b\x08\x00kernel-bytes" || hdr.Get("Content-Encoding") != "" {
		t.Fatalf("kernel = %d %q encoding %q", kernel.Code, kernel.Body.String(), hdr.Get("Content-Encoding"))
	}
	for name, want := range map[string]string{
		"Cache-Control":                "private, max-age=31536000, immutable",
		"Pragma":                       "",
		"Permissions-Policy":           "display-capture=(self), fullscreen=(self), clipboard-read=(self), clipboard-write=(self), camera=(self), microphone=(self), serial=(self), usb=(self), bluetooth=(self), midi=()",
		"X-Frame-Options":              "SAMEORIGIN",
		"Cross-Origin-Embedder-Policy": "require-corp",
		"Cross-Origin-Opener-Policy":   "same-origin",
		"Content-Type":                 "application/gzip",
	} {
		if got := hdr.Get(name); got != want {
			t.Errorf("%s = %q, want %q", name, got, want)
		}
	}
	if csp := hdr.Get("Content-Security-Policy"); !strings.Contains(csp, "frame-ancestors 'self'") || strings.Contains(csp, "frame-ancestors 'none'") || !strings.Contains(csp, "connect-src 'self';") {
		t.Errorf("Content-Security-Policy = %q, want the page's own policy", csp)
	}
	image := getUnkernel(h, "/unkernel/release/v-test/alpine.erofs", map[string]string{"Range": "bytes=2-4", "Accept-Encoding": "gzip"})
	if image.Code != http.StatusPartialContent || image.Body.String() != "234" || image.Header().Get("ETag") == "" {
		t.Errorf("Range = %d %q etag %q", image.Code, image.Body.String(), image.Header().Get("ETag"))
	}
	page := getUnkernel(h, "/unkernel/", nil)
	if page.Code != http.StatusOK || !strings.Contains(page.Header().Get("Content-Security-Policy"), "'sha256-") || page.Header().Get("Cache-Control") != "private, no-cache" {
		t.Errorf("page = %d csp %q cache %q", page.Code, page.Header().Get("Content-Security-Policy"), page.Header().Get("Cache-Control"))
	}
}

func TestUnkernelRouteAnswers403WhenSwitchedOff(t *testing.T) {
	rec := getUnkernel(newUnkernelTestServer(t, false), "/unkernel/", nil)
	if rec.Code != http.StatusForbidden || !strings.Contains(rec.Body.String(), "unkernel.enabled") {
		t.Fatalf("switched off = %d %q", rec.Code, rec.Body.String())
	}
}

func TestUnkernelDesktopCapabilityFollowsBothSwitches(t *testing.T) {
	for _, tc := range []struct{ unkernel, desktop, want bool }{
		{true, true, true}, {true, false, false}, {false, true, false}, {false, false, false},
	} {
		cfg := &config.Config{}
		cfg.Unkernel.Enabled = tc.unkernel
		cfg.VirtualDesktop.Enabled = tc.desktop
		if got := (desktopCapabilities{s: &Server{Cfg: cfg}}).HasCapability("unkernel"); got != tc.want {
			t.Errorf("unkernel=%v desktop=%v: capability %v, want %v", tc.unkernel, tc.desktop, got, tc.want)
		}
	}
}
