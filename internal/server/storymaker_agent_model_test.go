package server

import (
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"aurago/internal/config"

	"gopkg.in/yaml.v3"
)

// The app lists the chat providers with their models, saves a choice into storymaker.agent (file and running
// configuration), and every job route then uses it; a provider that disappears falls back to the main model.
func TestStorymakerAgentModelChoiceIsListedSavedAndFallsBack(t *testing.T) {
	s, _, token := storymakerAgentRouteFixture(t, storymakerBlockingRun)
	path := filepath.Join(t.TempDir(), "config.yaml")
	if err := os.WriteFile(path, []byte("server:\n  ui_language: en\nstorymaker:\n  agent:\n    enabled: true\n    max_daily_jobs: 7\n"), 0o600); err != nil {
		t.Fatal(err)
	}
	next := *s.ConfigSnapshot()
	next.ConfigPath = path
	next.Providers = []config.ProviderEntry{
		{ID: "alt", Name: "Alt", Type: "openai", Model: "alt-small", Models: []config.ModelCost{{Name: "alt-large"}, {Name: "alt-small"}}},
		{ID: "img", Name: "Images", Type: "stability", Model: "sd"},
	}
	s.replaceConfigSnapshot(&next)

	var answer storymakerAgentModels
	w := storymakerRequest(s, token, http.MethodGet, "/agent/model", nil, nil)
	if w.Code != http.StatusOK {
		t.Fatalf("GET = %d %s", w.Code, w.Body.String())
	}
	decodeBody(t, w, &answer)
	if len(answer.Providers) != 1 || answer.Providers[0].ID != "alt" || !slices.Equal(answer.Providers[0].Models, []string{"alt-small", "alt-large"}) {
		t.Fatalf("providers = %+v, want only alt with alt-small, alt-large", answer.Providers)
	}
	if answer.Choice != (storymakerModelChoice{}) || answer.Default.Model != "test-model" || answer.Fallback {
		t.Fatalf("answer = %+v, want the empty choice and the main model", answer)
	}

	adminToken, _, err := s.TokenManager.Create("storymaker admin", []string{desktopScopeRead, desktopScopeWrite, "admin"}, nil)
	if err != nil {
		t.Fatal(err)
	}
	put := func(body string) *httptest.ResponseRecorder {
		return storymakerRequest(s, adminToken, http.MethodPut, "/agent/model", strings.NewReader(body), map[string]string{"Content-Type": "application/json"})
	}
	if w := put(`{"provider":"img","model":"sd"}`); w.Code != http.StatusUnprocessableEntity || !strings.Contains(w.Body.String(), "model_unavailable") {
		t.Fatalf("media provider = %d %s, want 422 model_unavailable", w.Code, w.Body.String())
	}
	w = put(`{"provider":"alt","model":"alt-large"}`)
	if w.Code != http.StatusOK {
		t.Fatalf("PUT = %d %s", w.Code, w.Body.String())
	}
	answer = storymakerAgentModels{}
	decodeBody(t, w, &answer)
	if answer.Choice != (storymakerModelChoice{Provider: "alt", Model: "alt-large"}) || answer.Agent["model"] != "alt-large" || answer.Agent["provider"] != "alt" {
		t.Fatalf("answer = %+v, want alt/alt-large in choice and agent block", answer)
	}
	if got := s.ConfigSnapshot().Storymaker.Agent; got.Provider != "alt" || got.Model != "alt-large" {
		t.Fatalf("running config = %+v", got)
	}
	saved, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	loaded := struct {
		Storymaker config.StorymakerConfig `yaml:"storymaker"`
	}{}
	if err := yaml.Unmarshal(saved, &loaded); err != nil {
		t.Fatal(err)
	}
	if a := loaded.Storymaker.Agent; a.Provider != "alt" || a.Model != "alt-large" || a.MaxDailyJobs != 7 || !strings.Contains(string(saved), "ui_language: en") {
		t.Fatalf("config file = %s", saved)
	}
	route, err := s.storymakerAgentResolveRoute("", "")
	if err != nil || route.cfg.LLM.Model != "alt-large" || route.fallback {
		t.Fatalf("route = %+v, %v; want alt-large", route, err)
	}

	// The provider is removed in the configuration page: jobs and the status fall back to the main model.
	gone := *s.ConfigSnapshot()
	gone.Providers = nil
	s.replaceConfigSnapshot(&gone)
	route, err = s.storymakerAgentResolveRoute("alt", "alt-large")
	if err != nil || route.cfg.LLM.Model != "test-model" || !route.fallback {
		t.Fatalf("fallback route = %+v, %v; want the main model", route, err)
	}
	answer = storymakerAgentModels{}
	decodeBody(t, storymakerRequest(s, token, http.MethodGet, "/agent/model", nil, nil), &answer)
	if !answer.Fallback || answer.Agent["fallback"] != true || answer.Agent["available"] != true || answer.Agent["model"] != "test-model" {
		t.Fatalf("fallback answer = %+v", answer)
	}
}

// The model choice is written into the global config.yaml, so a token with only desktop write scope is refused.
func TestStorymakerAgentModelPutNeedsAdmin(t *testing.T) {
	s, _, token := storymakerAgentRouteFixture(t, storymakerBlockingRun)
	path := filepath.Join(t.TempDir(), "config.yaml")
	const original = `storymaker:
  agent:
    enabled: true
`
	if err := os.WriteFile(path, []byte(original), 0o600); err != nil {
		t.Fatal(err)
	}
	next := *s.ConfigSnapshot()
	next.ConfigPath = path
	next.Providers = []config.ProviderEntry{{ID: "alt", Name: "Alt", Type: "openai", Model: "alt-small"}}
	s.replaceConfigSnapshot(&next)

	w := storymakerRequest(s, token, http.MethodPut, "/agent/model", strings.NewReader(`{"provider":"alt","model":"alt-small"}`), map[string]string{"Content-Type": "application/json"})
	if w.Code != http.StatusForbidden || !strings.Contains(w.Body.String(), "admin_required") {
		t.Fatalf("PUT without admin = %d %s, want 403 admin_required", w.Code, w.Body.String())
	}
	if saved, _ := os.ReadFile(path); string(saved) != original {
		t.Fatalf("config file changed: %s", saved)
	}
	if got := s.ConfigSnapshot().Storymaker.Agent; got.Provider != "" || got.Model != "" {
		t.Fatalf("running config changed: %+v", got)
	}
	if w := storymakerRequest(s, token, http.MethodGet, "/agent/model", nil, nil); w.Code != http.StatusOK {
		t.Fatalf("GET = %d, want 200", w.Code)
	}
}
