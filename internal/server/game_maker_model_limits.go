package server

import (
	"net/http"
	"strings"

	"aurago/internal/config"
	"aurago/internal/llm"
)

// Legacy Storymaker thresholds; Game Maker has no model-size admission policy.
const gameMakerMinContextWindow = 16384

// Retained for the separate Storymaker model policy.
const (
	gameMakerSmallContextWindow = 65536
	gameMakerSmallOutputTokens  = 16384
)

func gameMakerModelLimits(cfg *config.Config, providerID, model string) llm.ModelLimits {
	defaults := llm.ModelLimits{Unknown: true}
	if cfg == nil {
		return defaults
	}
	route := llm.ModelRoute{
		ProviderID:   cfg.LLM.Provider,
		ProviderType: cfg.LLM.ProviderType,
		BaseURL:      cfg.LLM.BaseURL,
		Model:        cfg.LLM.Model,
		Primary:      true,
	}
	if providerID = strings.TrimSpace(providerID); providerID != "" {
		if provider := cfg.FindProvider(providerID); provider != nil {
			route.ProviderID = provider.ID
			route.ProviderType = provider.Type
			route.BaseURL = provider.BaseURL
			route.Model = provider.Model
			route.ContextWindowOverride = provider.ContextWindow
			route.MaxOutputTokensOverride = provider.MaxOutputTokens
		}
	}
	if model = strings.TrimSpace(model); model != "" {
		route.Model = model
	}
	if strings.TrimSpace(route.Model) == "" {
		return defaults
	}
	return llm.ResolveModelLimitsCached(route, cfg.Agent.ContextWindow)
}

// gameMakerRouteIsSmall reports the compact profile for a known route below
// 65536 context tokens or 16384 output tokens. Unknown models stay ordinary.
func gameMakerRouteIsSmall(limits llm.ModelLimits) bool {
	if limits.Unknown {
		return false
	}
	if limits.ContextWindow > 0 && limits.ContextWindow < gameMakerSmallContextWindow {
		return true
	}
	return limits.MaxOutputTokens > 0 && limits.MaxOutputTokens < gameMakerSmallOutputTokens
}

// gameMakerModelLimitBlocked reports a known model whose usable context is below
// the Studio floor. Unknown models and explicit opt-ins are never blocked.
func gameMakerModelLimitBlocked(cfg *config.Config, providerID, model string, allowSmall bool) (int, bool) {
	if allowSmall {
		return 0, false
	}
	limits := gameMakerModelLimits(cfg, providerID, model)
	if limits.Unknown || limits.ContextWindow <= 0 || limits.ContextWindow >= gameMakerMinContextWindow {
		return limits.ContextWindow, false
	}
	return limits.ContextWindow, true
}

func handleGameMakerModelLimits(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !requireDesktopPermission(s, w, r, desktopScopeRead) {
			return
		}
		if r.Method != http.MethodGet {
			gameMakerError(w, http.StatusMethodNotAllowed, "method", "Method not allowed")
			return
		}
		cfg := s.ConfigSnapshot()
		if cfg == nil {
			gameMakerError(w, http.StatusServiceUnavailable, "unavailable", "server not configured")
			return
		}
		providerID := strings.TrimSpace(r.URL.Query().Get("provider_id"))
		model := strings.TrimSpace(r.URL.Query().Get("model"))
		if providerID == "" && model == "" {
			gameMakerError(w, http.StatusBadRequest, "invalid_request", "provider_id or model is required")
			return
		}
		limits := gameMakerModelLimits(cfg, providerID, model)
		writeGameMakerJSON(w, http.StatusOK, map[string]any{
			"context_window":         limits.ContextWindow,
			"max_output_tokens":      limits.MaxOutputTokens,
			"known":                  !limits.Unknown,
			"context_source":         limits.ContextSource,
			"minimum_context_window": 0,
			"below_minimum":          false,
			"small_model":            false,
			"small_context_window":   gameMakerSmallContextWindow,
			"small_output_tokens":    gameMakerSmallOutputTokens,
			"warning":                limits.Warning,
		})
	}
}
