package server

import (
	"context"
	"net/http"
	"sync"

	"aurago/internal/config"
	"aurago/internal/llm"
)

// codeStudioAIRouteCacheMax bounds the cached clients: the page chooses the model name.
const codeStudioAIRouteCacheMax = 16

type codeStudioAIRouteKey struct {
	provider, model string
	agent           bool // the desktop agent's provider, not a choice of the request
}

type codeStudioAIRoute struct {
	cfg    config.Config
	client llm.ChatClient
	route  llm.ModelRoute
}

// codeStudioAIRouteCache keeps the clients of one config snapshot, so completions
// reuse their HTTP connection. A new snapshot may carry new keys and drops them all.
type codeStudioAIRouteCache struct {
	mu       sync.Mutex
	snapshot *config.Config
	routes   map[codeStudioAIRouteKey]codeStudioAIRoute
}

func (c *codeStudioAIRouteCache) get(snapshot *config.Config, key codeStudioAIRouteKey, build func() codeStudioAIRoute) codeStudioAIRoute {
	c.mu.Lock()
	defer c.mu.Unlock()
	if c.routes == nil || c.snapshot != snapshot {
		c.snapshot, c.routes = snapshot, make(map[codeStudioAIRouteKey]codeStudioAIRoute)
	}
	if route, ok := c.routes[key]; ok {
		return route
	}
	if len(c.routes) >= codeStudioAIRouteCacheMax {
		clear(c.routes)
	}
	route := build()
	c.routes[key] = route
	return route
}

// resolveCodeStudioAIRoute picks the model of one Code Studio AI request: the provider
// and model the request names, else the desktop agent's provider, else the main model.
// cfg is the caller's own copy. The error is a codeStudioRemoteError with the code
// ai_provider_unavailable.
func resolveCodeStudioAIRoute(ctx context.Context, s *Server, providerID, model string) (config.Config, llm.ChatClient, llm.ModelRoute, error) {
	unavailable := func(message string, cause error) (config.Config, llm.ChatClient, llm.ModelRoute, error) {
		return config.Config{}, nil, llm.ModelRoute{}, &codeStudioRemoteError{Status: http.StatusConflict,
			Code: "ai_provider_unavailable", Message: message, Err: cause}
	}
	s.CfgMu.RLock()
	snapshot := s.ConfigSnapshot()
	if snapshot == nil {
		s.CfgMu.RUnlock()
		return unavailable("No language model is configured.", nil)
	}
	cfg := *snapshot
	s.CfgMu.RUnlock()

	provider, model, err := chosenChatModel(&cfg, providerID, model)
	if err != nil {
		return unavailable(err.Error(), err)
	}
	if provider != nil {
		found := s.codeStudioAIRoutes.get(snapshot, codeStudioAIRouteKey{provider: provider.ID, model: model}, func() codeStudioAIRoute {
			client := applyChosenChatModel(&cfg, provider, model)
			return codeStudioAIRoute{cfg: cfg, client: client, route: codeStudioAIModelRoute(&cfg)}
		})
		return found.cfg, found.client, found.route, nil
	}
	if agent := desktopAgentProviderID(ctx, s); usableChatProvider(&cfg, agent) != nil {
		found := s.codeStudioAIRoutes.get(snapshot, codeStudioAIRouteKey{provider: agent, agent: true}, func() codeStudioAIRoute {
			client := applyDesktopAgentProviderID(s, &cfg, agent)
			return codeStudioAIRoute{cfg: cfg, client: client, route: codeStudioAIModelRoute(&cfg)}
		})
		return found.cfg, found.client, found.route, nil
	}
	if s.LLMClient == nil || !hasChatModel(&cfg) {
		return unavailable("No language model is configured.", nil)
	}
	return cfg, s.LLMClient, codeStudioAIModelRoute(&cfg), nil
}

// codeStudioAIState tells the page before the first request whether AI requests can work.
// It names provider and model and nothing else of them: no key, no address.
type codeStudioAIState struct {
	Available bool   `json:"available"`
	Provider  string `json:"provider"` // ID and model of a request that chooses none
	Model     string `json:"model"`
	// AgentModel answers in the chat, and AgentEnabled says that it may use the desktop
	// there. A question (mode Ask) works without that.
	AgentModel   string `json:"agent_model"`
	AgentEnabled bool   `json:"agent_enabled"`
	// BudgetBlocked is about the AI requests. A budget that spares the main chat blocks them
	// earlier than the agent.
	BudgetBlocked bool `json:"budget_blocked"`
}

// codeStudioAIState asks no model.
func (h codeStudioHandlers) codeStudioAIState(ctx context.Context) codeStudioAIState {
	state := codeStudioAIState{BudgetBlocked: h.server.budgetTrackerSnapshot().IsBlocked(codeStudioAIComplete.category)}
	if cfg := h.server.ConfigSnapshot(); cfg != nil {
		state.AgentEnabled = cfg.VirtualDesktop.Enabled && cfg.VirtualDesktop.AllowAgentControl && cfg.Tools.VirtualDesktop.Enabled
	}
	if cfg, _, route, err := resolveCodeStudioAIRoute(ctx, h.server, "", ""); err == nil {
		state.Available, state.Provider, state.Model = true, route.ProviderID, route.Model
		if !namesMainModel(&cfg) { // only the fallback is left
			state.Provider, state.Model = cfg.FallbackLLM.Provider, cfg.FallbackLLM.Model
		}
		state.AgentModel = state.Model // the chat of the desktop resolves its model the same way
	}
	return state
}

// codeStudioAIModelRoute describes cfg.LLM for the budget. The limits of a provider
// entry belong to its own model, not to another one chosen for the same provider.
func codeStudioAIModelRoute(cfg *config.Config) llm.ModelRoute {
	route := llm.ModelRoute{ProviderID: cfg.LLM.Provider, ProviderType: cfg.LLM.ProviderType, BaseURL: cfg.LLM.BaseURL, Model: cfg.LLM.Model, Primary: true}
	if provider := cfg.FindProvider(cfg.LLM.Provider); provider != nil && provider.Model == cfg.LLM.Model {
		route.ContextWindowOverride, route.MaxOutputTokensOverride = provider.ContextWindow, provider.MaxOutputTokens
	}
	return route
}
