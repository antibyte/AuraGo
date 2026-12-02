package unkernel

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"testing/fstest"
	"time"
)

const testIndex = "<!doctype html>\n<html><head>\n<script>window.KW = { t0: Date.now() };</script>\n" +
	"<script type=\"module\" crossorigin src=\"/unkernel/assets/index-abc.js\"></script>\n</head><body>\n" +
	"<script>\n  document.documentElement.dataset.boot = \"1\";\n</script>\n" +
	"<button type=\"button\" onclick=\"location.reload()\">Reload</button>\n</body></html>\n"

var testModTime = time.Date(2026, 12, 1, 12, 0, 0, 0, time.UTC)

func testFiles() fstest.MapFS {
	file := func(data string) *fstest.MapFile {
		return &fstest.MapFile{Data: []byte(data), Mode: 0o644, ModTime: testModTime}
	}
	return fstest.MapFS{
		"index.html":                    file(testIndex),
		"assets/index-abc.js":           file("console.log('page')\n"),
		"vm-sw.js":                      file("self.addEventListener('fetch', () => {})\n"),
		"LICENSE":                       file("GPL-2.0\n"),
		"release/v-test/kernel.wasm.gz": file("\x1f\x8b\x08\x00kernel"),
		"release/v-test/alpine.erofs":   file("0123456789abcdef"),
	}
}

// serve runs h with the headers the outer middlewares (securityHeadersMiddleware, the auth middleware) leave on every
// response before the route handler runs.
func serve(t *testing.T, h http.Handler, method, target string, headers map[string]string) *httptest.ResponseRecorder {
	t.Helper()
	req := httptest.NewRequest(method, target, nil)
	for k, v := range headers {
		req.Header.Set(k, v)
	}
	rec := httptest.NewRecorder()
	rec.Header().Set("Content-Security-Policy", "default-src 'self'; frame-ancestors 'none'")
	rec.Header().Set("Permissions-Policy", "serial=()")
	rec.Header().Add("Permissions-Policy", "midi=()")
	rec.Header().Set("X-Frame-Options", "DENY")
	rec.Header().Set("Cache-Control", "no-store, no-cache, must-revalidate, private")
	rec.Header().Set("Pragma", "no-cache")
	h.ServeHTTP(rec, req)
	return rec
}

func directive(policy, name string) string {
	for _, d := range strings.Split(policy, ";") {
		if d = strings.TrimSpace(d); d == name || strings.HasPrefix(d, name+" ") {
			return d
		}
	}
	return ""
}

func TestPageCarriesIsolationHeadersAndItsOwnPolicy(t *testing.T) {
	rec := serve(t, NewHandler(Options{Files: testFiles()}), http.MethodGet, "/unkernel/", nil)
	if rec.Code != http.StatusOK || rec.Body.String() != testIndex {
		t.Fatalf("GET /unkernel/ = %d %q", rec.Code, rec.Body.String())
	}
	hdr := rec.Header()
	for name, want := range map[string]string{
		"Cross-Origin-Opener-Policy":   "same-origin",
		"Cross-Origin-Embedder-Policy": "require-corp",
		"Cross-Origin-Resource-Policy": "same-origin",
		"X-Frame-Options":              "SAMEORIGIN",
		"X-Content-Type-Options":       "nosniff",
		"Content-Type":                 "text/html; charset=utf-8",
		"Cache-Control":                "private, no-cache",
	} {
		if got := hdr.Get(name); got != want {
			t.Errorf("%s = %q, want %q", name, got, want)
		}
	}
	if pp := hdr.Values("Permissions-Policy"); len(pp) != 1 || pp[0] != permissionsPolicy || hdr.Get("Pragma") != "" || hdr.Get("ETag") == "" {
		t.Errorf("headers = %v", hdr)
	}
	policy := hdr.Get("Content-Security-Policy")
	wantScript := "script-src 'self' 'wasm-unsafe-eval' " + hashSource("window.KW = { t0: Date.now() };") + " " +
		hashSource("\n  document.documentElement.dataset.boot = \"1\";\n") + " 'unsafe-hashes' " + hashSource("location.reload()")
	if got := directive(policy, "script-src"); got != wantScript {
		t.Errorf("script-src = %q, want %q", got, wantScript)
	}
	if directive(policy, "frame-ancestors") != "frame-ancestors 'self'" || directive(policy, "connect-src") != "connect-src 'self'" {
		t.Errorf("policy = %q", policy)
	}
}

func TestImagesAnswerRangesWithOneStrongETag(t *testing.T) {
	h := NewHandler(Options{Files: testFiles()})
	const image = "/unkernel/release/v-test/alpine.erofs"
	full := serve(t, h, http.MethodGet, image, nil)
	etag := full.Header().Get("ETag")
	if full.Code != http.StatusOK || full.Body.String() != "0123456789abcdef" || etag == "" || strings.HasPrefix(etag, "W/") {
		t.Fatalf("GET = %d %q etag %q", full.Code, full.Body.String(), etag)
	}
	part := serve(t, h, http.MethodGet, image, map[string]string{"Range": "bytes=4-7"})
	if part.Code != http.StatusPartialContent || part.Body.String() != "4567" || part.Header().Get("Content-Range") != "bytes 4-7/16" || part.Header().Get("ETag") != etag {
		t.Fatalf("Range = %d %q %q etag %q", part.Code, part.Body.String(), part.Header().Get("Content-Range"), part.Header().Get("ETag"))
	}
	for _, rec := range []*httptest.ResponseRecorder{full, part} {
		hdr := rec.Header()
		if hdr.Get("Content-Type") != "application/octet-stream" || hdr.Get("Cache-Control") != immutableCache || hdr.Get("Content-Encoding") != "" || hdr.Get("Accept-Ranges") != "bytes" {
			t.Errorf("headers = %v", hdr)
		}
	}
	if same := serve(t, h, http.MethodGet, image, map[string]string{"If-None-Match": etag}); same.Code != http.StatusNotModified || same.Header().Get("ETag") != etag {
		t.Errorf("If-None-Match = %d etag %q", same.Code, same.Header().Get("ETag"))
	}
	if beyond := serve(t, h, http.MethodGet, image, map[string]string{"Range": "bytes=99-"}); beyond.Code != http.StatusRequestedRangeNotSatisfiable {
		t.Errorf("Range past the end = %d", beyond.Code)
	}
}

func TestGzippedKernelGoesOutAsItsBytes(t *testing.T) {
	rec := serve(t, NewHandler(Options{Files: testFiles()}), http.MethodGet, "/unkernel/release/v-test/kernel.wasm.gz", map[string]string{"Accept-Encoding": "gzip"})
	if rec.Code != http.StatusOK || rec.Body.String() != "\x1f\x8b\x08\x00kernel" {
		t.Fatalf("GET = %d %q", rec.Code, rec.Body.String())
	}
	if rec.Header().Get("Content-Type") != "application/gzip" || rec.Header().Get("Content-Encoding") != "" || rec.Header().Get("Cache-Control") != immutableCache {
		t.Errorf("headers = %v", rec.Header())
	}
}

func TestSwitchMethodsAndPaths(t *testing.T) {
	off := serve(t, NewHandler(Options{Files: testFiles(), Enabled: func() bool { return false }}), http.MethodGet, "/unkernel/", nil)
	if off.Code != http.StatusForbidden || !strings.Contains(off.Body.String(), "unkernel.enabled") || off.Header().Get("Cross-Origin-Embedder-Policy") != "require-corp" {
		t.Fatalf("switched off = %d %q", off.Code, off.Body.String())
	}
	h := NewHandler(Options{Files: testFiles()})
	for _, tc := range []struct {
		method, target string
		code           int
		contentType    string
		body           string
	}{
		{http.MethodGet, "/unkernel/LICENSE", http.StatusOK, "text/plain; charset=utf-8", "GPL-2.0"},
		{http.MethodGet, "/unkernel/vm-sw.js", http.StatusOK, "text/javascript; charset=utf-8", "addEventListener"},
		{http.MethodGet, "/unkernel/vm/0a1b2c/8000/", http.StatusNotFound, "text/plain; charset=utf-8", "preview is switched off"},
		{http.MethodGet, "/unkernel/missing.js", http.StatusNotFound, "", ""},
		{http.MethodGet, "/unkernel/assets", http.StatusNotFound, "", ""},
		{http.MethodGet, "/unkernel/assets/", http.StatusNotFound, "", ""},
		{http.MethodGet, "/unkernel/../secret", http.StatusNotFound, "", ""},
		{http.MethodPost, "/unkernel/", http.StatusMethodNotAllowed, "", ""},
	} {
		rec := serve(t, h, tc.method, tc.target, nil)
		if rec.Code != tc.code || (tc.contentType != "" && rec.Header().Get("Content-Type") != tc.contentType) || !strings.Contains(rec.Body.String(), tc.body) {
			t.Errorf("%s %s = %d %q %q", tc.method, tc.target, rec.Code, rec.Header().Get("Content-Type"), rec.Body.String())
		}
	}
	if got := serve(t, h, http.MethodPost, "/unkernel/", nil).Header().Get("Allow"); got != "GET, HEAD" {
		t.Errorf("Allow = %q", got)
	}
	head := serve(t, h, http.MethodHead, "/unkernel/release/v-test/alpine.erofs", nil)
	if head.Code != http.StatusOK || head.Header().Get("Content-Length") != "16" || head.Body.Len() != 0 {
		t.Errorf("HEAD = %d length %q body %d", head.Code, head.Header().Get("Content-Length"), head.Body.Len())
	}
}

func TestMissingAssetSetAnswers503(t *testing.T) {
	// Without Files the handler reads the installed web asset set, which a test binary never has.
	rec := serve(t, NewHandler(Options{}), http.MethodGet, "/unkernel/", nil)
	if rec.Code != http.StatusServiceUnavailable || !strings.Contains(rec.Body.String(), "web resources unavailable") {
		t.Fatalf("GET without asset set = %d %q", rec.Code, rec.Body.String())
	}
	if rec.Header().Get("Cross-Origin-Embedder-Policy") != "require-corp" {
		t.Error("the 503 lost the isolation headers")
	}
}

func TestEveryShippedExtensionHasAContentType(t *testing.T) {
	data, err := os.ReadFile(filepath.Join("..", "..", "assets", "web-assets.json"))
	if err != nil {
		t.Fatal(err)
	}
	var spec struct {
		Roots []struct {
			Source     string   `json:"source"`
			Extensions []string `json:"extensions"`
		} `json:"roots"`
	}
	if err := json.Unmarshal(data, &spec); err != nil {
		t.Fatal(err)
	}
	for _, root := range spec.Roots {
		if root.Source != "ui/unkernel" {
			continue
		}
		for _, ext := range root.Extensions {
			if _, ok := contentTypes[ext]; !ok {
				t.Errorf("assets/web-assets.json ships %s files under ui/unkernel, but contentTypes has no type for them", ext)
			}
		}
		return
	}
	t.Fatal("assets/web-assets.json has no ui/unkernel root")
}
