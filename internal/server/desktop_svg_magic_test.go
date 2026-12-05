package server

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"testing"

	"aurago/internal/config"
)

func TestSVGMagicStatusAndAccess(t *testing.T) {
	cfg := &config.Config{}
	cfg.Directories.DataDir = t.TempDir()
	cfg.VirtualDesktop.Enabled = true
	s := &Server{Cfg: cfg}
	capabilities := desktopCapabilities{s: s}
	if capabilities.HasCapability("svg_generator") {
		t.Fatal("disabled SVG Generator exposed SVG Magic")
	}
	mux := http.NewServeMux()
	s.registerSVGMagic(mux)
	request := func(method, path string, origin bool) *httptest.ResponseRecorder {
		r := httptest.NewRequest(method, "https://aura.example"+svgMagicRoute+path, nil)
		if origin {
			r.Header.Set("Origin", "https://aura.example")
		}
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, r)
		return w
	}
	response := request(http.MethodGet, "status", false)
	var status struct {
		Enabled bool
		State   string
	}
	if response.Code != http.StatusOK || json.Unmarshal(response.Body.Bytes(), &status) != nil ||
		status.Enabled || status.State != "runtime_missing" {
		t.Fatalf("status: %d %s", response.Code, response.Body.String())
	}
	if response = request(http.MethodPost, "convert", true); response.Code != http.StatusForbidden {
		t.Fatalf("disabled: %d %s", response.Code, response.Body.String())
	}
	cfg.SVGGenerator.Enabled = true
	if !capabilities.HasCapability("svg_generator") {
		t.Fatal("enabled SVG Generator did not expose SVG Magic")
	}
	if response = request(http.MethodPost, "runtime/install", false); response.Code != http.StatusForbidden {
		t.Fatalf("cross-origin: %d %s", response.Code, response.Body.String())
	}
	if response = request(http.MethodPost, "runtime/install", true); response.Code != http.StatusConflict {
		t.Fatalf("unprepared: %d %s", response.Code, response.Body.String())
	}
	cfg.VirtualDesktop.ReadOnly = true
	if response = request(http.MethodPost, "convert", true); response.Code != http.StatusForbidden {
		t.Fatalf("readonly: %d %s", response.Code, response.Body.String())
	}
}
