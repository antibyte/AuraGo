package server

import (
	"encoding/json"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"reflect"
	"regexp"
	"slices"
	"strings"
	"testing"

	"aurago/internal/config"
	"aurago/internal/security"
)

func newConfigSaveTestServer(t *testing.T, yaml string) *Server {
	t.Helper()
	tmpDir := t.TempDir()
	configPath := filepath.Join(tmpDir, "config.yaml")
	if err := os.WriteFile(configPath, []byte(yaml), 0o600); err != nil {
		t.Fatalf("write config: %v", err)
	}
	vault, err := security.NewVault("0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef", filepath.Join(tmpDir, "vault.bin"))
	if err != nil {
		t.Fatalf("init vault: %v", err)
	}
	loaded, err := config.Load(configPath)
	if err != nil {
		t.Fatalf("load config: %v", err)
	}
	loaded.ConfigPath = configPath
	return &Server{Cfg: loaded, Logger: slog.Default(), Vault: vault}
}

func saveConfigPatch(t *testing.T, s *Server, patch string) map[string]any {
	t.Helper()
	req := httptest.NewRequest(http.MethodPut, "/api/config", strings.NewReader(patch))
	rec := httptest.NewRecorder()
	handleUpdateConfig(s).ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("status = %d, want 200; body=%s", rec.Code, rec.Body.String())
	}
	var resp map[string]any
	if err := json.Unmarshal(rec.Body.Bytes(), &resp); err != nil {
		t.Fatalf("json.Unmarshal() error = %v; body=%s", err, rec.Body.String())
	}
	return resp
}

func jsonStrings(t *testing.T, resp map[string]any, field string) []string {
	t.Helper()
	raw, ok := resp[field].([]any)
	if !ok {
		t.Fatalf("%s = %#v, want a JSON array", field, resp[field])
	}
	out := make([]string, 0, len(raw))
	for _, v := range raw {
		s, ok := v.(string)
		if !ok {
			t.Fatalf("%s contains %#v, want strings only", field, v)
		}
		out = append(out, s)
	}
	return out
}

func TestHandleUpdateConfigReportsRestartReasonIDs(t *testing.T) {
	s := newConfigSaveTestServer(t, "agent:\n  max_concurrent_loops: 4\ntools:\n  skill_manager:\n    enabled: false\n")

	resp := saveConfigPatch(t, s, `{"agent":{"max_concurrent_loops":6},"tools":{"skill_manager":{"enabled":true}}}`)

	if resp["needs_restart"] != true {
		t.Fatalf("needs_restart = %v, want true; resp=%v", resp["needs_restart"], resp)
	}
	if got, want := jsonStrings(t, resp, "restart_reasons"), []string{"agent_concurrency", "skill_manager"}; !reflect.DeepEqual(got, want) {
		t.Fatalf("restart_reasons = %v, want %v", got, want)
	}
	// restart_reason keeps its legacy shape: English labels in the same order.
	if got, want := jsonStrings(t, resp, "restart_reason"), []string{"Agent concurrency", "Skill Manager"}; !reflect.DeepEqual(got, want) {
		t.Fatalf("restart_reason = %v, want %v", got, want)
	}
	msg, _ := resp["message"].(string)
	if msg != "Saved. Restart required for: Agent concurrency, Skill Manager" {
		t.Fatalf("message = %q, want the English fallback naming both reasons", msg)
	}
}

func TestHandleUpdateConfigHotReloadAnswerIsEnglishAndHasNoReasons(t *testing.T) {
	s := newConfigSaveTestServer(t, "discord:\n  enabled: false\n")

	resp := saveConfigPatch(t, s, `{"discord":{"enabled":true,"allowed_user_id":"1234","default_channel_id":"5678"}}`)

	if resp["needs_restart"] != false {
		t.Fatalf("needs_restart = %v, want false; resp=%v", resp["needs_restart"], resp)
	}
	if _, ok := resp["restart_reasons"]; ok {
		t.Fatalf("restart_reasons present on a hot reload: %v", resp)
	}
	if msg, _ := resp["message"].(string); msg != "Configuration saved and applied." {
		t.Fatalf("message = %q, want the English fallback", msg)
	}
}

func TestHandleUpdateConfigHotReloadsNetworkShareRoots(t *testing.T) {
	s := newConfigSaveTestServer(t, "network_shares:\n  enabled: true\n  readonly: true\n  allowed_roots: []\n  smb: {enabled: false}\n  nfs: {enabled: false}\n")
	s.NetworkShares = testNetworkSharesServer(t).NetworkShares
	root := t.TempDir()
	for _, roots := range [][]string{{filepath.ToSlash(root)}, {}} {
		patch, err := json.Marshal(map[string]any{"network_shares": map[string]any{"allowed_roots": roots}})
		if err != nil {
			t.Fatal(err)
		}
		resp := saveConfigPatch(t, s, string(patch))
		if resp["needs_restart"] != false {
			t.Fatalf("unexpected restart reasons: %v", resp["restart_reasons"])
		}
		loaded, err := config.LoadReadOnly(s.ConfigSnapshot().ConfigPath)
		if err != nil {
			t.Fatal(err)
		}
		snapshot := s.ConfigSnapshot()
		status := s.NetworkShares.Status()
		if got := status.AllowedRoots; len(got) != len(roots) || (len(got) == 1 && (!got[0].Available || got[0].Path != root)) ||
			!slices.Equal(got, snapshot.Runtime.NetworkShares.AllowedRoots) {
			t.Fatalf("manager roots = %v, snapshot = %v, want %v", got, snapshot.Runtime.NetworkShares.AllowedRoots, roots)
		}
		for _, cfg := range []*config.Config{snapshot, loaded} {
			got := cfg.NetworkShares.AllowedRoots
			if !cfg.NetworkShares.ReadOnly || !cfg.NetworkShares.Enabled || len(got) != len(roots) || (len(got) == 1 && got[0] != root) {
				t.Fatalf("unexpected share policy: %+v", cfg.NetworkShares)
			}
		}
	}
}

func TestHandleUpdateConfigRejectsInvalidNetworkSharePolicyBeforeWriting(t *testing.T) {
	const original = "network_shares:\n  enabled: true\n  readonly: true\n  allowed_roots: []\n  smb: {allowed_principals: [reader]}\n  nfs: {allowed_clients: [192.0.2.1]}\n"
	for _, patch := range []string{
		`{"smb":null}`,
		`{"nfs":null}`,
		`{"allowed_roots":["relative"]}`,
		`{"allowed_roots":null}`,
		`{"allowed_roots":[null]}`,
		`{"allowed_roots":"none"}`,
		`{"smb":{"allowed_principals":null}}`,
		`{"smb":{"allowed_principals":[123]}}`,
		`{"smb":{"allowed_principals":["[object Object]"]}}`,
		`{"nfs":{"allowed_clients":{"1":"192.0.2.1"}}}`,
		`{"nfs":{"allowed_clients":[null]}}`,
		`{"smb":{"allowed_principals":["test","TEST"]}}`,
		`{"nfs":{"allowed_clients":["*"]}}`,
	} {
		s := newConfigSaveTestServer(t, original)
		req := httptest.NewRequest(http.MethodPut, "/api/config", strings.NewReader(`{"network_shares":`+patch+`}`))
		rec := httptest.NewRecorder()
		handleUpdateConfig(s).ServeHTTP(rec, req)
		if rec.Code != http.StatusBadRequest {
			t.Errorf("invalid share policy %s: got %d, want 400", patch, rec.Code)
		}
		data, err := os.ReadFile(s.ConfigSnapshot().ConfigPath)
		if err != nil || string(data) != original {
			t.Errorf("invalid share policy changed the saved configuration: %v", err)
		}
	}
}

func TestConfigRestartReasonsAreStableAndTranslated(t *testing.T) {
	if len(configRestartReasons) == 0 {
		t.Fatal("no restart reasons registered")
	}
	idPattern := regexp.MustCompile(`^[a-z][a-z0-9_]*$`)
	seen := map[string]bool{}
	required := []string{
		"config.save_bar.saved_applied",
		"config.save_bar.restart_needed_for",
	}
	for _, reason := range configRestartReasons {
		if !idPattern.MatchString(reason.ID) {
			t.Fatalf("restart reason id %q is not a stable snake_case id", reason.ID)
		}
		if seen[reason.ID] {
			t.Fatalf("restart reason id %q registered twice", reason.ID)
		}
		seen[reason.ID] = true
		if strings.TrimSpace(reason.Label) == "" {
			t.Fatalf("restart reason %q has no English label", reason.ID)
		}
		required = append(required, "config.save_bar.restart_reason."+reason.ID)
	}
	commonDir := filepath.Join("..", "..", "ui", "lang", "config", "common")
	assertLocaleKeysExist(t, commonDir, required)

	// The sentence must keep its placeholder in every locale.
	entries, err := os.ReadDir(commonDir)
	if err != nil {
		t.Fatalf("ReadDir(%s): %v", commonDir, err)
	}
	locales := 0
	for _, entry := range entries {
		if entry.IsDir() || !strings.HasSuffix(entry.Name(), ".json") {
			continue
		}
		locales++
		data, err := os.ReadFile(filepath.Join(commonDir, entry.Name()))
		if err != nil {
			t.Fatalf("ReadFile(%s): %v", entry.Name(), err)
		}
		var values map[string]string
		if err := json.Unmarshal(data, &values); err != nil {
			t.Fatalf("Unmarshal(%s): %v", entry.Name(), err)
		}
		if !strings.Contains(values["config.save_bar.restart_needed_for"], "{{reasons}}") {
			t.Fatalf("%s: config.save_bar.restart_needed_for lacks {{reasons}}", entry.Name())
		}
	}
	if locales != 16 {
		t.Fatalf("found %d config/common locales, want 16", locales)
	}
}

func TestHandleUpdateConfigRebuildsTheGuardianForEachOfItsSettings(t *testing.T) {
	const yaml = `providers:
  - id: main
    type: openai
    name: Main
    base_url: https://main.example/v1
    model: main-model
  - id: other
    type: openai
    name: Other
    base_url: https://other.example/v1
    model: other-model
llm:
  provider: main
embeddings:
  provider: disabled
llm_guardian:
  enabled: true
`
	tests := []struct {
		name     string
		patch    string
		replaced bool
	}{
		{"rate limit", `{"llm_guardian":{"max_checks_per_minute":5}}`, true},
		{"tool level", `{"llm_guardian":{"tool_overrides":{"execute_shell":"off"}}}`, true},
		{"inherited main provider", `{"llm":{"provider":"other"}}`, true},
		{"unrelated save", `{"discord":{"enabled":true,"allowed_user_id":"1234","default_channel_id":"5678"}}`, false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			s := newConfigSaveTestServer(t, yaml)
			s.LLMGuardian = security.NewLLMGuardian(s.Cfg, s.Logger)
			before := s.currentLLMGuardian()
			if before == nil {
				t.Fatal("no guardian before the save")
			}
			saveConfigPatch(t, s, tt.patch)
			after := s.currentLLMGuardian()
			if replaced := after != before; replaced != tt.replaced {
				t.Fatalf("guardian replaced = %v, want %v", replaced, tt.replaced)
			}
		})
	}
}

func TestHandleUpdateConfigReportsA2ARestartOnlyForStartupSettings(t *testing.T) {
	const on = "a2a:\n  server:\n    enabled: true\n    agent_name: Old\n"
	const off = "a2a:\n  server:\n    enabled: false\n    agent_name: Old\n"
	tests := []struct {
		name  string
		yaml  string
		patch string
		want  bool
	}{
		{"card name", on, `{"a2a":{"server":{"agent_name":"New"}}}`, true},
		{"api key", on, `{"a2a":{"auth":{"api_key":"new-key"}}}`, false},
		{"server off", off, `{"a2a":{"server":{"agent_name":"New"}}}`, false},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			s := newConfigSaveTestServer(t, tt.yaml)
			resp := saveConfigPatch(t, s, tt.patch)
			var reasons []string
			if raw, ok := resp["restart_reasons"].([]any); ok && len(raw) > 0 {
				reasons = jsonStrings(t, resp, "restart_reasons")
			}
			if got := slices.Contains(reasons, "a2a"); got != tt.want {
				t.Fatalf("restart_reasons = %v, want a2a listed = %v", reasons, tt.want)
			}
		})
	}
}
