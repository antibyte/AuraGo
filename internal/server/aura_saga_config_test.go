package server

import (
	"encoding/json"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"aurago/internal/config"
)

// TestAuraSagaConfigPatchOfTheConfigPageIsAcceptedAndRoundTrips sends the PUT the config page produces for the
// AuraSaga block (data-path aura_saga.ai.* and aura_saga.narrator.*), checks the YAML on disk, the running
// configuration and the document GET /api/config hands back.
func TestAuraSagaConfigPatchOfTheConfigPageIsAcceptedAndRoundTrips(t *testing.T) {
	path := filepath.Join(t.TempDir(), "config.yaml")
	if err := os.WriteFile(path, []byte("server:\n  host: 127.0.0.1\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	cfg, err := config.Load(path)
	if err != nil {
		t.Fatal(err)
	}
	cfg.ConfigPath = path
	if !cfg.AuraSaga.AI.Enabled || cfg.AuraSaga.AI.MaxCallsPerDay != 400 || !cfg.AuraSaga.Narrator.Enabled ||
		cfg.AuraSaga.Narrator.CacheMB != 200 || cfg.AuraSaga.Narrator.MaxDailyCloudChars != 60000 {
		t.Fatalf("defaults of a config without the section: %+v", cfg.AuraSaga)
	}
	s := &Server{Cfg: cfg, Logger: slog.Default()}

	patch := `{"aura_saga":{"ai":{"enabled":false,"provider":"","model":"small-model","max_calls_per_day":0},"narrator":{"enabled":false,"cache_mb":0,"max_daily_cloud_chars":5000}}}`
	rec := httptest.NewRecorder()
	handleUpdateConfig(s).ServeHTTP(rec, httptest.NewRequest(http.MethodPut, "/api/config", strings.NewReader(patch)))
	if rec.Code != http.StatusOK {
		t.Fatalf("PUT = %d %s", rec.Code, rec.Body.String())
	}
	stored, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	for _, want := range []string{"aura_saga:", "model: small-model", "max_calls_per_day: 0", "cache_mb: 0", "max_daily_cloud_chars: 5000"} {
		if !strings.Contains(string(stored), want) {
			t.Errorf("config.yaml lacks %q:\n%s", want, stored)
		}
	}
	as := s.ConfigSnapshot().AuraSaga
	if as.AI.Enabled || as.AI.Model != "small-model" || as.AI.MaxCallsPerDay != 0 || as.Narrator.Enabled || as.Narrator.CacheMB != 0 || as.Narrator.MaxDailyCloudChars != 5000 {
		t.Errorf("the running configuration = %+v", as)
	}

	rec = httptest.NewRecorder()
	handleGetConfig(s).ServeHTTP(rec, httptest.NewRequest(http.MethodGet, "/api/config", nil))
	var got struct {
		AuraSaga config.AuraSagaConfig `json:"aura_saga"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &got); err != nil || rec.Code != http.StatusOK {
		t.Fatalf("GET = %d %v\n%s", rec.Code, err, rec.Body.String())
	}
	if got.AuraSaga != as {
		t.Errorf("GET /api/config aura_saga = %+v, want %+v", got.AuraSaga, as)
	}
}

// One bad value is refused with its key named and the file stays as it was.
func TestAuraSagaConfigRefusesABadValueBeforeTheWrite(t *testing.T) {
	path := filepath.Join(t.TempDir(), "config.yaml")
	original := "server:\n  host: 127.0.0.1\n"
	if err := os.WriteFile(path, []byte(original), 0o600); err != nil {
		t.Fatal(err)
	}
	cfg, err := config.Load(path)
	if err != nil {
		t.Fatal(err)
	}
	cfg.ConfigPath = path
	s := &Server{Cfg: cfg, Logger: slog.Default()}
	rec := httptest.NewRecorder()
	handleUpdateConfig(s).ServeHTTP(rec, httptest.NewRequest(http.MethodPut, "/api/config", strings.NewReader(`{"aura_saga":{"ai":{"max_calls_per_day":100001}}}`)))
	if rec.Code != http.StatusBadRequest || !strings.Contains(rec.Body.String(), "ai.max_calls_per_day") {
		t.Fatalf("PUT = %d %s", rec.Code, rec.Body.String())
	}
	stored, err := os.ReadFile(path)
	if err != nil || string(stored) != original {
		t.Fatalf("a refused patch changed the config file: %v\n%s", err, stored)
	}
	if s.ConfigSnapshot().AuraSaga.AI.MaxCallsPerDay != 400 {
		t.Errorf("a refused patch changed the running configuration")
	}
}
