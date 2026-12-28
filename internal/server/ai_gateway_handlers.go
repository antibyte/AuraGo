package server

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strings"
	"time"

	"aurago/internal/budget"
	"aurago/internal/config"
	"aurago/internal/llm"
	"aurago/internal/prompts"
	"aurago/internal/security"
	openai "github.com/sashabaranov/go-openai"
)

func registerAIGatewayHandlers(mux *http.ServeMux, s *Server) {
	mux.HandleFunc("/api/ai-gateway/status", handleAIGatewayStatus(s))
	mux.HandleFunc("/api/ai-gateway/test", handleAIGatewayTest(s))
}

func handleAIGatewayStatus(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodGet {
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		writeAIGatewayProbeResult(w, s, r.Context(), false, "metadata", r.URL.Query().Get("provider_id"), nil)
	}
}

func handleAIGatewayTest(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost {
			jsonError(w, "Method not allowed", http.StatusMethodNotAllowed)
			return
		}
		var request struct {
			ProviderID string `json:"provider_id"`
			ProbeKind  string `json:"probe_kind"`
			// Draft is read again by draftTestConfig; only its presence is allowed here.
			Draft json.RawMessage `json:"draft"`
		}
		if r.Body != nil {
			raw, err := io.ReadAll(http.MaxBytesReader(w, r.Body, draftTestMaxBody))
			if err != nil {
				writeAIGatewayError(w, nil, "invalid_request", http.StatusBadRequest, 0)
				return
			}
			r.Body = io.NopCloser(bytes.NewReader(raw))
			decoder := json.NewDecoder(bytes.NewReader(raw))
			decoder.DisallowUnknownFields()
			if err := decoder.Decode(&request); err != nil && err != io.EOF {
				writeAIGatewayError(w, nil, "invalid_request", http.StatusBadRequest, 0)
				return
			}
			if decoder.Decode(&struct{}{}) != io.EOF {
				writeAIGatewayError(w, nil, "invalid_request", http.StatusBadRequest, 0)
				return
			}
		}
		if request.ProbeKind == "" {
			request.ProbeKind = "metadata"
		}
		if request.ProbeKind != "metadata" && request.ProbeKind != "generation" {
			writeAIGatewayError(w, nil, "invalid_probe_kind", http.StatusBadRequest, 0)
			return
		}
		// The gateway section as typed in the form; providers and their keys stay as saved.
		draftCfg, err := s.draftTestConfig(r)
		if err != nil {
			writeDraftTestConfigError(w, err)
			return
		}
		// A saved provider key must not travel to another account or gateway typed
		// into the form: a 400 asks to save first (clearer than a silent route-skipped
		// answer). Without a provider key the typed values can still be tested.
		if saved := s.ConfigSnapshot(); saved != nil && (strings.TrimSpace(saved.AIGateway.AccountID) != strings.TrimSpace(draftCfg.AIGateway.AccountID) ||
			strings.TrimSpace(saved.AIGateway.GatewayID) != strings.TrimSpace(draftCfg.AIGateway.GatewayID)) && aiGatewayProbeUsesProviderKey(draftCfg, request.ProviderID) {
			writeDraftTestConfigError(w, newDraftConfigError("The target of %q changed: save the account and gateway first, then test (Ziel geändert – bitte zuerst speichern)", "ai_gateway"))
			return
		}
		writeAIGatewayProbeResult(w, s, r.Context(), true, request.ProbeKind, request.ProviderID, draftCfg)
	}
}

// aiGatewayProbeUsesProviderKey reports whether the probe would send a provider
// credential (API key or OAuth token) of the chosen provider.
func aiGatewayProbeUsesProviderKey(cfg *config.Config, providerID string) bool {
	providerID = strings.TrimSpace(providerID)
	if providerID == "" {
		providerID = cfg.LLM.Provider
	}
	if p := cfg.FindProvider(providerID); p != nil {
		return strings.TrimSpace(p.APIKey) != "" || strings.TrimSpace(p.RuntimeAPIKey()) != "" || strings.TrimSpace(p.OAuthClientSecret) != ""
	}
	return strings.TrimSpace(cfg.LLM.APIKey) != ""
}

// writeAIGatewayProbeResult probes the saved configuration, or draftCfg when the
// test was started with the values typed in (draftTestConfig).
func writeAIGatewayProbeResult(w http.ResponseWriter, s *Server, parent context.Context, test bool, kind, providerID string, draftCfg *config.Config) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	s.CfgMu.RLock()
	revision := s.providerETag()
	var cfg config.Config
	if draftCfg != nil {
		cfg = *draftCfg
	} else {
		cfg = *s.Cfg
		cfg.Providers = append([]config.ProviderEntry(nil), s.Cfg.Providers...)
	}
	s.CfgMu.RUnlock()
	providerID = strings.TrimSpace(providerID)
	if providerID == "" {
		providerID = cfg.LLM.Provider
	}
	p := config.ProviderEntry{ID: providerID, Type: cfg.LLM.ProviderType, BaseURL: cfg.LLM.BaseURL, APIKey: cfg.LLM.APIKey, AccountID: cfg.LLM.AccountID, GatewayID: cfg.LLM.GatewayID, Model: cfg.LLM.Model}
	if saved := cfg.FindProvider(providerID); saved != nil {
		p = *saved
		if normalizeProviderAuthType(p.AuthType) == "oauth2" {
			p.APIKey = p.RuntimeAPIKey()
		}
	} else if providerID != "" && providerID != cfg.LLM.Provider {
		writeAIGatewayError(w, nil, "provider_not_found", http.StatusNotFound, 0)
		return
	}
	route := llm.ResolveProviderAIGatewayRoute(&cfg, p)
	result := aiGatewayDiagnostics(route)
	result["provider_id"] = providerID
	result["probe_kind"] = kind
	if !test || !route.RouteSupported {
		json.NewEncoder(w).Encode(result)
		return
	}
	writeSavedProviderProbe(w, s, parent, &cfg, p, kind, result, revision)
}

func executeProviderProbeNetwork(w http.ResponseWriter, s *Server, parent context.Context, cfg *config.Config, p config.ProviderEntry, kind string, result map[string]any) {
	var probeSecrets llmSecretScope
	probeSecrets.register(cfg, s.Vault)
	defer probeSecrets.replaceAccessTokens(nil)
	release := security.RegisterScopedSensitiveExact(p.APIKey)
	defer release()
	if p.APIKey == maskedKey || p.OAuthClientSecret == maskedKey {
		writeAIGatewayError(w, result, "invalid_masked_credential", 409, 0)
		return
	}
	if normalizeProviderAuthType(p.AuthType) == "oauth2" && p.APIKey == "" {
		writeAIGatewayError(w, result, "provider_auth_missing", 409, 0)
		return
	}
	if err := config.ValidateGatewayProvider(p); err != nil {
		writeAIGatewayError(w, result, "provider_incomplete", 409, 0)
		return
	}
	ctx, cancel := context.WithTimeout(parent, 20*time.Second)
	defer cancel()
	if s.integrationCtx != nil {
		stop := context.AfterFunc(s.integrationCtx, cancel)
		defer stop()
	}
	if kind == "generation" {
		if (p.APIKey == "" && !providerTypeWorksWithoutKey(p.Type)) || p.Model == "" || p.APIKey == maskedKey {
			writeAIGatewayError(w, result, "provider_auth_missing", http.StatusConflict, 0)
			return
		}
		if s.BudgetTracker == nil {
			writeAIGatewayError(w, result, "budget_unavailable", http.StatusConflict, 0)
			return
		}
		client := llm.NewClientFromProviderWithConfig(cfg, p.Type, p.BaseURL, p.APIKey, p.AccountID, p.GatewayID)
		ctx = budget.WithTracking(llm.WithSingleCompletionAttempt(ctx), s.BudgetTracker, "ai_gateway_test")
		request := openai.ChatCompletionRequest{Model: p.Model, MaxTokens: 32, Messages: []openai.ChatCompletionMessage{{Role: "user", Content: "Reply OK."}}}
		response, err := budget.CompleteChat(ctx, llm.WrapOpenAIClient(client), request, llm.ModelRoute{ProviderID: p.ID, ProviderType: p.Type, BaseURL: p.BaseURL, Model: p.Model}, "ai_gateway_test", 32, prompts.CountTokensForModelContext)
		if err != nil {
			code := "model_test_failed"
			upstreamStatus := 0
			var apiError *openai.APIError
			if errors.As(err, &apiError) {
				upstreamStatus = apiError.HTTPStatusCode
			}
			var requestError *openai.RequestError
			if errors.As(err, &requestError) && requestError.HTTPStatusCode != 0 {
				upstreamStatus = requestError.HTTPStatusCode
			}
			var rateLimit *llm.RateLimitError
			if errors.As(err, &rateLimit) {
				code = "gateway_rate_limited"
				upstreamStatus = http.StatusTooManyRequests
			} else {
				switch upstreamStatus {
				case http.StatusUnauthorized, http.StatusForbidden:
					code = "gateway_auth_failed"
				case http.StatusTooManyRequests:
					code = "gateway_rate_limited"
				}
			}
			if errors.Is(err, budget.ErrCompletionBudgetUnavailable) {
				code = "budget_unavailable"
			} else if errors.Is(err, budget.ErrCompletionBudgetBlocked) {
				code = "budget_blocked"
			} else if ctx.Err() != nil {
				code = "probe_cancelled"
			}
			writeAIGatewayError(w, result, code, http.StatusServiceUnavailable, upstreamStatus)
			return
		}
		if len(response.Choices) == 0 || response.Choices[0].FinishReason != openai.FinishReasonStop || strings.TrimSpace(response.Choices[0].Message.Content) == "" {
			writeAIGatewayError(w, result, "model_test_incomplete", http.StatusServiceUnavailable, 0)
			return
		}
		result["status"] = "ok"
		result["live_status"] = "ok"
		result["code"] = "model_test_ok"
		json.NewEncoder(w).Encode(result)
		return
	}
	if (p.Type == "workers-ai" || p.Type == "cloudflare-rest") && p.APIKey == "" {
		writeAIGatewayError(w, result, "provider_auth_missing", http.StatusConflict, 0)
		return
	}
	req, client, err := llm.ProviderMetadataProbe(ctx, cfg, p)
	if err != nil {
		writeAIGatewayError(w, result, "probe_failed", http.StatusServiceUnavailable, 0)
		return
	}
	if req == nil {
		if _, known := result["status"]; !known {
			result["status"] = "unsupported"
		}
		result["live_status"] = "skipped"
		result["code"] = "metadata_probe_unavailable"
		json.NewEncoder(w).Encode(result)
		return
	}
	resp, err := client.Do(req)
	if err != nil {
		code := "probe_failed"
		upstreamStatus := 0
		var rateLimit *llm.RateLimitError
		if errors.As(err, &rateLimit) {
			code = "gateway_rate_limited"
			upstreamStatus = http.StatusTooManyRequests
		}
		if ctx.Err() != nil {
			code = "probe_cancelled"
		}
		writeAIGatewayError(w, result, code, http.StatusServiceUnavailable, upstreamStatus)
		return
	}
	defer resp.Body.Close()
	_, _ = io.Copy(io.Discard, io.LimitReader(resp.Body, 4096))
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		code := "gateway_route_unavailable"
		if resp.StatusCode == 401 || resp.StatusCode == 403 {
			code = "gateway_auth_failed"
		} else if resp.StatusCode == 429 {
			code = "gateway_rate_limited"
		}
		writeAIGatewayError(w, result, code, http.StatusServiceUnavailable, resp.StatusCode)
		return
	}
	result["status"] = "ok"
	result["live_status"] = "ok"
	result["code"] = "metadata_probe_ok"
	json.NewEncoder(w).Encode(result)
}

func writeAIGatewayError(w http.ResponseWriter, result map[string]any, code string, status, upstreamStatus int) {
	if result == nil {
		result = map[string]any{}
	} else {
		result["live_status"] = "failed"
	}
	result["status"] = "error"
	result["code"] = code
	result["message"] = "AI Gateway test failed"
	if upstreamStatus > 0 {
		result["http_status"] = upstreamStatus
	}
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	json.NewEncoder(w).Encode(result)
}

func aiGatewayDiagnostics(route llm.AIGatewayRoute) map[string]any {
	return map[string]any{"status": route.Status, "message": route.Message, "provider": route.Provider, "mode": route.Mode, "endpoint": route.Endpoint, "segment": route.Segment, "route_supported": route.RouteSupported, "privacy_mode": route.PrivacyMode, "warnings": route.Warnings, "request_timeout_ms": route.RequestTimeoutMS, "request_timeout_effective_ms": route.EffectiveTimeoutMS}
}
