package server

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"aurago/internal/config"
	"aurago/internal/localasr"
	"aurago/internal/speechlab/deployer"
	"aurago/internal/svggen"
	"gopkg.in/yaml.v3"
)

func TestLocalASRGuardAndPassiveStatus(t *testing.T) {
	dir := t.TempDir()
	cfg := &config.Config{LocalASR: config.DefaultLocalASR()}
	s := &Server{Cfg: cfg, LocalASR: localasr.New(dir)}
	defer s.LocalASR.Close()
	mux := http.NewServeMux()
	registerLocalASRRoutes(mux, s)
	for _, tc := range []struct {
		path, method, auth, body string
		code                     int
	}{
		{"status", "GET", "", "", 200}, {"status", "GET", "Bearer untrusted", "", 403},
		{"install", "GET", "", "", 405}, {"remove", "POST", "Bearer untrusted", "", 403},
		{"install", "POST", "", "{}", 400}, {"install", "POST", "", `{"settings":{"backend":"bad"},"confirm":true}`, 400},
		{"install", "POST", "", `{"settings":{},"confirm":true,"url":"http://example.invalid"}`, 400},
		{"test", "POST", "", "", 409},
	} {
		r := httptest.NewRequest(tc.method, "http://localhost/api/local-asr/"+tc.path, strings.NewReader(tc.body))
		if tc.auth != "" {
			r.Header.Set("Authorization", tc.auth)
		}
		r.Header.Set("Origin", "http://localhost")
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, r)
		if w.Code != tc.code {
			t.Errorf("%s %s: %d %s", tc.method, tc.path, w.Code, w.Body.String())
		}
		if tc.code == 200 && (!strings.Contains(w.Body.String(), "download_bytes") || strings.Contains(w.Body.String(), dir)) {
			t.Fatal("unexpected status")
		}
	}
	if _, err := os.Stat(filepath.Join(dir, "local_asr")); !os.IsNotExist(err) {
		t.Fatal("unexpected download")
	}
}

func TestLocalASRSelectionPreservesRemoteProvider(t *testing.T) {
	original := []byte("# original\nwhisper:\n  provider: existing\n  mode: multimodal\nother: unchanged\n")
	settings := config.DefaultLocalASR()
	for _, enabled := range []bool{true, false} {
		settings.Enabled = enabled
		after, err := localASRYAML(original, settings)
		if err != nil {
			t.Fatal(err)
		}
		var c config.Config
		if err := yaml.Unmarshal(after, &c); err != nil {
			t.Fatal(err)
		}
		if c.Whisper.Provider != "existing" || c.Whisper.Mode != config.NanoMode || c.LocalASR != settings || !strings.Contains(string(after), "other: unchanged") {
			t.Fatal(string(after))
		}
		original = after
	}
}
func TestLocalASRChatPolicyAndStaleUpload(t *testing.T) {
	cfg := &config.Config{}
	cfg.Whisper.Mode = config.NanoMode
	s := &Server{Cfg: cfg}
	mux := http.NewServeMux()
	registerLocalASRRoutes(mux, s)
	policy := func() string {
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, httptest.NewRequest("GET", "/api/voice/input", nil))
		var p map[string]string
		if err := json.Unmarshal(w.Body.Bytes(), &p); err != nil {
			t.Fatal(err)
		}
		return p["mode"]
	}
	if policy() != config.NanoMode {
		t.Fatal("disabled local selection fell through to browser")
	}
	cfg.SpeechLab.Enabled = true
	cfg.SpeechLab.ChatInputEnabled = true
	cfg.SpeechLab.BaseURL = "http://127.0.0.1:8082"
	if policy() != "speech_lab" {
		t.Fatal("explicit speech lab override lost")
	}
	cfg.SpeechLab.Enabled = false
	cfg.Whisper.Mode = "whisper"
	r := httptest.NewRequest("POST", "/api/upload-voice", nil)
	r.Header.Set("X-AuraGo-ASR", config.NanoMode)
	w := httptest.NewRecorder()
	handleVoiceUpload(s)(w, r)
	if w.Code != http.StatusConflict {
		t.Fatal("stale upload was accepted")
	}
}
func TestLocalASRAdmissionRelease(t *testing.T) {
	m := localasr.New(t.TempDir())
	defer m.Close()
	s := &Server{LocalASR: m}
	for _, want := range []error{nil, svggen.ErrNoGPU, svggen.ErrVRAM, context.Canceled} {
		release, err := s.admitSVGVRAM(t.Context(), func(ctx context.Context) (svggen.Device, error) {
			if !m.Status(config.DefaultLocalASR()).Reserved {
				t.Fatal("cold starts not held at probe")
			}
			return svggen.Device{}, want
		}, func(string, svggen.Device) { t.Fatal("unnecessary reclamation") })
		if !errors.Is(err, want) {
			t.Fatal(err)
		}
		release()
		if m.Status(config.DefaultLocalASR()).Reserved {
			t.Fatal("leaked GPU hold")
		}
	}
	device := svggen.Device{Name: "Intel(R) Arc(TM) B580 Graphics"}
	if !device.MatchesAdapter("Intel Arc B580 Graphics") || device.MatchesAdapter("Intel UHD") {
		t.Fatal("GPU name resolution")
	}
	if !strings.HasPrefix(deployer.GPUControlVaultKey, "__aurago_") {
		t.Fatal("private key missing export protection")
	}
}
