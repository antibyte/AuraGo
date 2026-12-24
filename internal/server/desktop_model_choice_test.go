package server

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"path/filepath"
	"strings"
	"testing"

	"aurago/internal/config"
	"aurago/internal/desktop"
	"aurago/internal/llm"
)

func TestHomepageStudioModelChoiceKeepsItsMessages(t *testing.T) {
	s := &Server{Cfg: &config.Config{}}
	s.Cfg.Providers = []config.ProviderEntry{{ID: "main", Type: "openai", Model: "gpt-main"}}
	for want, chat := range map[string]desktopChatContext{
		`the model provider "nope" chosen in Homepage Studio is not available for chat`: {ProviderID: " nope ", Model: "a\nb"},
		"the model name chosen in Homepage Studio is invalid":                           {ProviderID: "main", Model: "a\nb"},
	} {
		if _, _, err := homepageStudioModelChoice(s, chat); err == nil || err.Error() != want {
			t.Errorf("error = %v, want %s", err, want)
		} else if code := desktopTurnErrorCode(err); (code == desktopTurnNoProvider) != strings.Contains(want, "provider") {
			t.Errorf("%s: code %s", want, code)
		}
	}
	for _, chosen := range [][2]string{{"nope", ""}, {"main", "a\x7f"}} {
		if _, _, err := chosenChatModel(s.Cfg, chosen[0], chosen[1]); err == nil || strings.Contains(err.Error(), "Homepage") {
			t.Errorf("shared error = %v, want a neutral text", err)
		}
	}
}

type codeStudioMainClient struct{ llm.ChatClient }

// codeStudioAITestServer has no desktop, so there is no agent setting to follow.
func codeStudioAITestServer() (*Server, *codeStudioMainClient) {
	s := &Server{Cfg: &config.Config{}}
	return s, configureCodeStudioAITest(s)
}

func configureCodeStudioAITest(s *Server) *codeStudioMainClient {
	main := &codeStudioMainClient{}
	s.LLMClient = main
	s.Cfg.LLM.Provider, s.Cfg.LLM.ProviderType, s.Cfg.LLM.Model = "main", "openai", "main-model"
	s.Cfg.FallbackLLM.Enabled = true
	s.Cfg.Providers = []config.ProviderEntry{
		{ID: "main", Type: "openai", BaseURL: "http://127.0.0.1:1/main", Model: "main-model", ContextWindow: 1000},
		{ID: "fast", Type: "openai", BaseURL: "http://127.0.0.1:1/fast", APIKey: "k", Model: "fast-model", ContextWindow: 2000, MaxOutputTokens: 200},
		{ID: "speech", Type: "openai", Model: "decide", Usage: config.ProviderUsageDecisions},
	}
	return main
}

func TestResolveCodeStudioAIRouteChosenProvider(t *testing.T) {
	s, _ := codeStudioAITestServer()
	ctx := context.Background()
	cfg, client, route, err := resolveCodeStudioAIRoute(ctx, s, " fast ", "")
	if err != nil {
		t.Fatal(err)
	}
	if cfg.LLM.Provider != "fast" || cfg.LLM.Model != "fast-model" || cfg.LLM.APIKey != "k" || cfg.FallbackLLM.Enabled {
		t.Fatalf("LLM = %+v, fallback %v", cfg.LLM, cfg.FallbackLLM.Enabled)
	}
	if route.ProviderID != "fast" || route.Model != "fast-model" || route.BaseURL != "http://127.0.0.1:1/fast" || !route.Primary ||
		route.ContextWindowOverride != 2000 || route.MaxOutputTokensOverride != 200 {
		t.Fatalf("route = %+v", route)
	}
	if s.Cfg.LLM.Provider != "main" || !s.Cfg.FallbackLLM.Enabled {
		t.Fatal("the choice changed the server's config")
	}
	if _, again, _, _ := resolveCodeStudioAIRoute(ctx, s, "fast", ""); again != client {
		t.Fatal("the same choice must reuse its client")
	}
	_, other, route, err := resolveCodeStudioAIRoute(ctx, s, "fast", " other-model ")
	if err != nil || other == client || route.Model != "other-model" || route.ContextWindowOverride != 0 {
		t.Fatalf("other model: err=%v route=%+v", err, route)
	}
	next := *s.Cfg
	s.CfgMu.Lock()
	s.Cfg = &next
	s.cfgSnapshot.Store(&next)
	s.CfgMu.Unlock()
	if _, renewed, _, _ := resolveCodeStudioAIRoute(ctx, s, "fast", ""); renewed == client {
		t.Fatal("a new configuration must get a new client")
	}
	for i := range 2 * codeStudioAIRouteCacheMax {
		if _, _, _, err := resolveCodeStudioAIRoute(ctx, s, "fast", fmt.Sprintf("m%d", i)); err != nil {
			t.Fatal(err)
		}
	}
	if n := len(s.codeStudioAIRoutes.routes); n > codeStudioAIRouteCacheMax {
		t.Fatalf("%d cached clients, want at most %d", n, codeStudioAIRouteCacheMax)
	}
}

func TestResolveCodeStudioAIRouteRefusesAnUnusableChoice(t *testing.T) {
	s, _ := codeStudioAITestServer()
	for _, chosen := range [][2]string{{"nope", ""}, {"speech", ""}, {"fast", strings.Repeat("m", chosenChatModelMaxLength+1)}} {
		_, client, _, err := resolveCodeStudioAIRoute(context.Background(), s, chosen[0], chosen[1])
		requireCodeStudioError(t, err, http.StatusConflict, "ai_provider_unavailable")
		if client != nil {
			t.Fatalf("%q returned a client", chosen)
		}
	}
	if _, _, _, err := resolveCodeStudioAIRoute(context.Background(), s, "nope", ""); !errors.Is(err, errChosenProviderUnavailable) {
		t.Fatalf("error = %v", err)
	}
	s.LLMClient = nil
	_, _, _, err := resolveCodeStudioAIRoute(context.Background(), s, "", "")
	requireCodeStudioError(t, err, http.StatusConflict, "ai_provider_unavailable")
}

func TestResolveCodeStudioAIRouteFollowsTheDesktopAgent(t *testing.T) {
	s := testCodeStudioServerWithFakeCodeContainer(t, 1)
	main := configureCodeStudioAITest(s)
	ctx := context.Background()
	// Bootstrap would deadlock on a service that was never initialised; the server
	// always initialises it.
	if err := s.DesktopService.Init(ctx); err != nil {
		t.Fatal(err)
	}
	// A model without a provider is no choice.
	cfg, client, route, err := resolveCodeStudioAIRoute(ctx, s, "", "ignored")
	if err != nil || client != llm.ChatClient(main) || cfg.LLM.Model != "main-model" || route.ContextWindowOverride != 1000 {
		t.Fatalf("main model: err=%v client=%T route=%+v", err, client, route)
	}
	if err := s.DesktopService.SetSetting(ctx, "agent.provider", "fast", desktop.SourceUser); err != nil {
		t.Fatal(err)
	}
	cfg, client, route, err = resolveCodeStudioAIRoute(ctx, s, "", "")
	if err != nil || cfg.LLM.Provider != "fast" || route.ProviderID != "fast" || client == llm.ChatClient(main) {
		t.Fatalf("agent provider: err=%v route=%+v", err, route)
	}
	if !cfg.FallbackLLM.Enabled {
		t.Fatal("the agent's own route keeps the configured fallback")
	}
	if _, again, _, _ := resolveCodeStudioAIRoute(ctx, s, "", ""); again != client {
		t.Fatal("the agent's provider must reuse its client")
	}
}

// Every way in which a server gets its model has to reach the model. Only a server that has
// none is told so, instead of the message going out to whatever address a client falls back to.
func TestDesktopTurnFindsItsModel(t *testing.T) {
	const task = "Implement a Go function that parses this file."
	provider := func(id string) config.ProviderEntry {
		return config.ProviderEntry{ID: id, Type: "openai", Model: "gpt-4o-mini", APIKey: "test-fixture", BaseURL: "http://127.0.0.1:1/v1"}
	}
	for name, tc := range map[string]struct {
		cfg   func(*config.Config)
		agent string // provider of the desktop agent
		chat  desktopChatContext
		opts  *desktopAgentTurnOptions
		model string // empty: no turn
	}{
		"main provider": {model: "gpt-4o-mini", cfg: func(c *config.Config) { c.Providers = []config.ProviderEntry{provider("main")} }},
		"provider without a model name": {model: "-", cfg: func(c *config.Config) {
			c.Providers = []config.ProviderEntry{{ID: "main", Type: "llamacpp", BaseURL: "http://127.0.0.1:1/v1"}}
		}},
		"provider that is not signed in": {model: "gpt-4o-mini", cfg: func(c *config.Config) {
			c.Providers = []config.ProviderEntry{provider("main")}
			c.Providers[0].AuthType, c.Providers[0].APIKey = "oauth2", ""
		}},
		"entry that is gone": {model: "-", cfg: func(c *config.Config) { c.Providers = []config.ProviderEntry{provider("other")} }},
		"managed local model": {model: "-", cfg: func(c *config.Config) {
			c.LLM.Provider, c.Providers = config.LocalLLMProviderID, []config.ProviderEntry{provider("other")}
		}},
		"old inline settings": {model: "old-model", cfg: func(c *config.Config) {
			c.LLM.Provider, c.LLM.LegacyURL, c.LLM.LegacyModel = "ollama", "http://127.0.0.1:1", "old-model"
		}},
		"only the router": {model: "gpt-4o-mini", cfg: func(c *config.Config) {
			c.LLM.Provider, c.Providers = "", []config.ProviderEntry{provider("code")}
			c.LLMRouter = config.DefaultLLMRouterConfig()
			c.LLMRouter.Enabled, c.LLMRouter.HelperFallback = true, false
			c.LLMRouter.Areas["coding"] = config.LLMRouterTarget{Provider: "code"}
		}},
		"only the fallback": {model: "-", cfg: func(c *config.Config) {
			c.LLM.Provider, c.Providers = "", []config.ProviderEntry{provider("spare")}
			c.FallbackLLM.Enabled, c.FallbackLLM.Provider = true, "spare"
		}},
		"only the desktop agent": {model: "gpt-4o-mini", agent: "desk", cfg: func(c *config.Config) {
			c.LLM.Provider, c.Providers = "", []config.ProviderEntry{provider("desk")}
		}},
		"only the choice of a window": {model: "chosen", chat: desktopChatContext{Source: "homepage-studio", HomepageMode: true, ProviderID: "page", Model: "chosen"},
			cfg: func(c *config.Config) { c.LLM.Provider, c.Providers = "", []config.ProviderEntry{provider("page")} }},
		"a frozen configuration": {model: "frozen", opts: &desktopAgentTurnOptions{SkipDesktopProvider: true, SessionID: "call"},
			cfg: func(c *config.Config) { c.LLM.Provider, c.Providers = "", []config.ProviderEntry{provider("other")} }},
		"never set up":                  {cfg: func(c *config.Config) { c.LLM.Provider = "" }},
		"providers, but none is chosen": {cfg: func(c *config.Config) { c.LLM.Provider, c.Providers = "", []config.ProviderEntry{provider("other")} }},
		"radio, telephone, agodesk": {opts: &desktopAgentTurnOptions{SkipDesktopProvider: true, SessionID: "meshcore"}, agent: "desk",
			cfg: func(c *config.Config) { c.LLM.Provider, c.Providers = "", []config.ProviderEntry{provider("desk")} }},
	} {
		t.Run(name, func(t *testing.T) {
			s := newTestDesktopChatServer(t)
			s.Cfg.LLM.Provider, s.Cfg.LLM.ProviderType, s.Cfg.LLM.Model = "main", "", ""
			tc.cfg(s.Cfg)
			s.Cfg.ResolveProviders()
			manager := llm.NewFailoverManager(s.Cfg, s.Logger)
			t.Cleanup(manager.Stop)
			s.LLMClient = manager
			if tc.agent != "" {
				s.Cfg.VirtualDesktop.Enabled, s.Cfg.VirtualDesktop.WorkspaceDir, s.Cfg.Directories.DataDir = true, t.TempDir(), t.TempDir()
				s.Cfg.SQLite.VirtualDesktopPath = filepath.Join(s.Cfg.Directories.DataDir, "desktop.db")
				svc, _, err := s.getDesktopService(t.Context())
				if err != nil {
					t.Fatal(err)
				}
				t.Cleanup(func() { _ = svc.Close() })
				if err := svc.SetSetting(t.Context(), "agent.provider", tc.agent, desktop.SourceUser); err != nil {
					t.Fatal(err)
				}
			}
			var turn preparedDesktopAgentTurn
			var err error
			if tc.opts == nil {
				turn, err = prepareDesktopAgentTurn(t.Context(), s, task, tc.chat, true)
			} else {
				if tc.model == "frozen" {
					frozen := *s.Cfg
					frozen.LLM.Model = "frozen"
					tc.opts.RuntimeConfig, tc.opts.RuntimeLLMClient = &frozen, manager
				}
				turn, err = prepareDesktopAgentTurnWithOptions(t.Context(), s, task, tc.chat, false, *tc.opts)
			}
			if tc.model == "" {
				if !errors.Is(err, errDesktopNoModel) {
					t.Fatalf("a turn without a model: %v", err)
				}
				return
			}
			if err != nil {
				t.Fatal(err)
			}
			if turn.runCfg.LLMClient == nil || tc.model != "-" && turn.req.Model != tc.model {
				t.Fatalf("model %q, client %T", turn.req.Model, turn.runCfg.LLMClient)
			}
		})
	}
}
