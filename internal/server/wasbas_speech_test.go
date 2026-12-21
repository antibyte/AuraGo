package server

import (
	"net/http"
	"net/url"
	"os"
	"path/filepath"
	"testing"

	"aurago/internal/phonon"
)

// TestWasBasSpeechFileNames checks the name rule of GET /api/wasbas/speech/file. A model file of the manifest is
// served from the Phonon folder. Every other name, a path trick and a catalogue voice that is not installed give 404.
func TestWasBasSpeechFileNames(t *testing.T) {
	t.Setenv("AURAGO_PHONON_DIR", t.TempDir())
	dir := filepath.Join(phonon.Root(), "model")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		t.Fatal(err)
	}
	var config phonon.File
	for _, f := range phonon.ModelFiles() {
		if f.Name == "config.json" {
			config = f
		}
	}
	if config.Size == 0 {
		t.Fatal("no config.json among phonon.ModelFiles")
	}
	// The route checks the name and the size; the page checks the SHA-256.
	if err := os.WriteFile(filepath.Join(dir, "config.json"), make([]byte, config.Size), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(dir, "default-voice.safetensors"), []byte("not served"), 0o644); err != nil {
		t.Fatal(err)
	}
	s := newWasBasTestServer(false)
	s.Cfg.Directories.DataDir = t.TempDir()
	rr := serveWasBas(s, http.MethodGet, "/api/wasbas/speech/file?name=config.json", "", nil)
	wantWasBasStatus(t, rr, 200)
	if rr.Body.Len() != int(config.Size) || rr.Header().Get("ETag") != `"`+config.SHA256+`"` || rr.Header().Get("Cache-Control") != "private, no-cache" {
		t.Errorf("config.json: %d bytes, ETag %q, Cache-Control %q", rr.Body.Len(), rr.Header().Get("ETag"), rr.Header().Get("Cache-Control"))
	}
	for _, query := range []string{
		"name=default-voice.safetensors",
		"name=model.q8.gguf",
		"name=CONFIG.JSON",
		"name=model%2Fconfig.json",
		"name=..%2Fmodel%2Fconfig.json",
		"name=" + url.QueryEscape(filepath.Join(dir, "config.json")),
		"voice=..%2Fmodel%2Fconfig.json",
		"voice=NbpkqMVS3CJeq2j8",
		"name=config.json&voice=NbpkqMVS3CJeq2j8",
		"",
	} {
		if rr := serveWasBas(s, http.MethodGet, "/api/wasbas/speech/file?"+query, "", nil); rr.Code != http.StatusNotFound {
			t.Errorf("%q = %d, want 404", query, rr.Code)
		}
	}
}
