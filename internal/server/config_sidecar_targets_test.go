package server

import (
	"encoding/json"
	"fmt"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
)

func TestConfigSidecarTestTargets(t *testing.T) {
	const saved = "manifest:\n  url: http://manifest:2099\nomniroute:\n  url: http://omniroute:20128\ndograh:\n  api_url: http://dograh-api:8000\n  ui_url: http://dograh-ui:3010\n"
	for _, docker := range []bool{false, true} {
		t.Run(fmt.Sprintf("docker=%t", docker), func(t *testing.T) {
			base := newDraftTestServer(t)
			cfg := base.Cfg.Clone()
			if err := os.WriteFile(cfg.ConfigPath, []byte(saved), 0600); err != nil {
				t.Fatal(err)
			}
			for _, section := range []string{"manifest", "dograh"} {
				if err := base.Vault.WriteSecret(section+"_api_key", "test-sidecar-"+section); err != nil {
					t.Fatal(err)
				}
			}
			cfg.ApplyVaultSecrets(base.Vault)
			cfg.Runtime.IsDocker = docker
			cfg.Manifest.URL = "http://manifest:2099"
			cfg.OmniRoute.URL = "http://omniroute:20128"
			cfg.Dograh.APIURL = "http://dograh-api:8000"
			cfg.Dograh.UIURL = "http://dograh-ui:3010"
			if !docker {
				cfg.Manifest.URL = "http://127.0.0.1:2099"
				cfg.OmniRoute.URL = "http://127.0.0.1:20128"
				cfg.Dograh.APIURL = "http://127.0.0.1:8000"
				cfg.Dograh.UIURL = "http://127.0.0.1:3010"
			}
			s := &Server{Cfg: cfg, Vault: base.Vault, Logger: base.Logger}
			s.initConfigSnapshot()
			rec := httptest.NewRecorder()
			handleGetConfig(s)(rec, httptest.NewRequest(http.MethodGet, "/api/config", nil))
			if rec.Code != http.StatusOK || strings.Contains(rec.Body.String(), "test-sidecar-") {
				t.Fatalf("config response invalid or exposed credentials, status %d", rec.Code)
			}
			var view struct {
				Manifest  struct{ URL string }
				OmniRoute struct{ URL string }
				Dograh    struct {
					APIURL string `json:"api_url"`
					UIURL  string `json:"ui_url"`
				}
			}
			if err := json.Unmarshal(rec.Body.Bytes(), &view); err != nil {
				t.Fatal(err)
			}
			if view.OmniRoute.URL != cfg.OmniRoute.URL || view.Manifest.URL != cfg.Manifest.URL || view.Dograh.APIURL != cfg.Dograh.APIURL || view.Dograh.UIURL != cfg.Dograh.UIURL {
				t.Errorf("wrong target in browser: %+v", view)
			}
			got, err := os.ReadFile(cfg.ConfigPath)
			if err != nil || string(got) != saved {
				t.Fatal("config read changed the on-disk targets")
			}
			manifest := func(target string) error {
				draft, err := s.draftTestConfig(draftRequest(fmt.Sprintf(`{"draft":{"manifest":{"url":%q}}}`, target)))
				if err == nil && (draft.Manifest.URL != cfg.Manifest.URL || draft.Manifest.APIKey != "test-sidecar-manifest") {
					t.Error("wrong Manifest target or credential")
				}
				return err
			}
			dograh := func(target string) bool {
				draft := currentDograhConfig(s)
				ok := applyDograhPatch(httptest.NewRecorder(), draftRequest(fmt.Sprintf(`{"dograh":{"api_url":%q,"ui_url":%q}}`, target, view.Dograh.UIURL)), &draft)
				if ok && (draft.Dograh.APIURL != cfg.Dograh.APIURL || draft.Dograh.APIKey != "test-sidecar-dograh") {
					t.Error("wrong Dograh target or credential")
				}
				return ok
			}
			if err := manifest(view.Manifest.URL); err != nil {
				t.Errorf("unchanged Manifest rejected: %v", err)
			}
			if !dograh(view.Dograh.APIURL) {
				t.Error("unchanged Dograh rejected")
			}
			if manifest("https://changed.invalid") == nil || dograh("https://changed.invalid") {
				t.Error("target change accepted without explicit credentials")
			}
			if !docker && (manifest("http://manifest:2099") == nil || dograh("http://dograh-api:8000")) {
				t.Error("typed legacy alias bypassed target binding")
			}
			for _, target := range []string{"https://custom.invalid", "http://manifest:2100", "http://manifest:2099/edit"} {
				raw := map[string]interface{}{"url": target}
				injectRuntimeSidecarURLs(map[string]interface{}{"manifest": raw}, cfg)
				if raw["url"] != target {
					t.Error("custom or externally edited target changed on read")
				}
			}
		})
	}
}
