package server

import (
	"bytes"
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"strconv"
	"testing"
)

// wasbasAssetServer is a WasBas test server whose desktop workspace is a temp folder with the project p. The project
// holds one small asset and one asset of 16 MiB + 1 byte, which is sparse where the file system allows it.
func wasbasAssetServer(t *testing.T) (*Server, []byte) {
	t.Helper()
	dir := t.TempDir()
	assets := filepath.Join(dir, "WasBas", "p", "assets")
	if err := os.MkdirAll(assets, 0o755); err != nil {
		t.Fatal(err)
	}
	small := []byte{0x89, 'P', 'N', 'G', 0, 1, 2, 0xff, '\n'}
	if err := os.WriteFile(filepath.Join(assets, "dot.png"), small, 0o644); err != nil {
		t.Fatal(err)
	}
	big, err := os.Create(filepath.Join(assets, "big.bin"))
	if err != nil {
		t.Fatal(err)
	}
	if err := big.Truncate(wasbasMaxAssetBytes + 1); err != nil {
		_ = big.Close()
		t.Fatal(err)
	}
	if err := big.Close(); err != nil {
		t.Fatal(err)
	}
	s := newWasBasTestServer(false)
	s.Cfg.VirtualDesktop.Enabled = true
	s.Cfg.VirtualDesktop.WorkspaceDir = dir
	return s, small
}

func wasbasAssetTarget(p string) string {
	return wasbasAssetPath + "?path=" + url.QueryEscape(p)
}

// Part 0 section 5.2: 200 with the exact bytes and headers, 400 outside assets/, 404, 413 above 16 MiB, 405 for POST.
func TestWasBasAssetServesProjectAssets(t *testing.T) {
	s, small := wasbasAssetServer(t)

	rr := serveWasBas(s, http.MethodGet, wasbasAssetTarget("WasBas/p/assets/dot.png"), "", nil)
	if rr.Code != http.StatusOK || !bytes.Equal(rr.Body.Bytes(), small) {
		t.Fatalf("asset = %d %q, want 200 with %q", rr.Code, rr.Body.Bytes(), small)
	}
	for name, want := range map[string]string{
		"Content-Type":            "application/octet-stream",
		"Cache-Control":           "no-store",
		"X-Content-Type-Options":  "nosniff",
		"Content-Security-Policy": "default-src 'none'",
		"Content-Length":          strconv.Itoa(len(small)),
	} {
		if got := rr.Header().Get(name); got != want {
			t.Errorf("%s = %q, want %q", name, got, want)
		}
	}

	wantWasBasError(t, serveWasBas(s, http.MethodGet, wasbasAssetTarget("WasBas/p/src/main.bas"), "", nil), http.StatusBadRequest, "bad_path")
	wantWasBasError(t, serveWasBas(s, http.MethodGet, wasbasAssetTarget("WasBas/p/assets/missing.png"), "", nil), http.StatusNotFound, "not_found")
	wantWasBasError(t, serveWasBas(s, http.MethodGet, wasbasAssetTarget("WasBas/p/assets/big.bin"), "", nil), http.StatusRequestEntityTooLarge, "too_large")

	rr = serveWasBas(s, http.MethodPost, wasbasAssetTarget("WasBas/p/assets/dot.png"), "", nil)
	wantWasBasError(t, rr, http.StatusMethodNotAllowed, "method_not_allowed")
	if got := rr.Header().Get("Allow"); got != "GET" {
		t.Fatalf("Allow = %q, want GET", got)
	}
}
