package server

import (
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"strings"

	"aurago/internal/aurasaga"
	"aurago/internal/config"
	"aurago/internal/tools"
)

const auraSagaAPIBase = "/api/desktop/aura-saga"

// handleAuraSaga routes /api/desktop/aura-saga/*. Every handler goes through auraSagaAuthorize.
func handleAuraSaga(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !strings.HasPrefix(r.URL.Path, auraSagaAPIBase+"/") {
			auraSagaNotFound(w)
			return
		}
		parts := strings.Split(strings.Trim(strings.TrimPrefix(r.URL.Path, auraSagaAPIBase), "/"), "/")
		switch {
		case len(parts) == 1 && parts[0] == "meta":
			handleAuraSagaMeta(s, w, r)
		case len(parts) == 2 && parts[0] == "ai" && parts[1] == "model":
			handleAuraSagaModel(s, w, r)
		case len(parts) == 2 && parts[0] == "ai" && parts[1] == "window":
			handleAuraSagaWindow(s, w, r)
		case len(parts) == 2 && parts[0] == "ai" && parts[1] == "talk":
			handleAuraSagaTalk(s, w, r)
		case len(parts) == 2 && parts[0] == "ai" && parts[1] == "intent":
			handleAuraSagaIntent(s, w, r)
		case len(parts) == 1 && parts[0] == "narrate":
			handleAuraSagaNarrate(s, w, r)
		default:
			auraSagaNotFound(w)
		}
	}
}

func auraSagaNotFound(w http.ResponseWriter) {
	writeAuraSagaError(w, http.StatusNotFound, "not_found", "Endpoint not found.")
}

func writeAuraSagaJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}

// writeAuraSagaError writes {"error": "<short English sentence>", "code": "<code>"}. The sentence is fixed text:
// no prompt, answer, player word or provider message ever goes into it.
func writeAuraSagaError(w http.ResponseWriter, status int, code, message string) {
	writeAuraSagaJSON(w, status, map[string]string{"error": message, "code": code})
}

// auraSagaMethod answers 405 unless the request uses method (and, for the PUT of ai/model, allow lists both).
func auraSagaMethod(w http.ResponseWriter, r *http.Request, allow string) bool {
	for _, m := range strings.Split(allow, ", ") {
		if r.Method == m {
			return true
		}
	}
	w.Header().Set("Allow", allow)
	writeAuraSagaError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Method is not allowed for this endpoint.")
	return false
}

// auraSagaDecode decodes exactly one JSON document with unknown fields refused, bounded by limit. A body over
// the limit answers 413 too_large, anything else malformed 400 invalid_request. It returns false after answering.
func auraSagaDecode(w http.ResponseWriter, r *http.Request, dst any, limit int64) bool {
	r.Body = http.MaxBytesReader(w, r.Body, limit)
	d := json.NewDecoder(r.Body)
	d.DisallowUnknownFields()
	err := d.Decode(dst)
	if err == nil {
		if _, err2 := d.Token(); err2 != io.EOF {
			err = errors.New("trailing JSON data")
		}
	}
	if err != nil {
		var tooBig *http.MaxBytesError
		if errors.As(err, &tooBig) {
			writeAuraSagaError(w, http.StatusRequestEntityTooLarge, "too_large", "The request is too large.")
			return false
		}
		writeAuraSagaError(w, http.StatusBadRequest, "invalid_request", "The request body is not valid for this endpoint.")
		return false
	}
	return true
}

// auraSagaAuthorize is the gate every endpoint passes first: the desktop scope and operation
// (requireDesktopOperation answers 401, 403 and the read-only refusal itself), then the configuration with the
// AuraSaga section normalized. It returns false after answering.
func auraSagaAuthorize(s *Server, w http.ResponseWriter, r *http.Request, scope string, op desktopOperation) (*config.Config, bool) {
	if !requireDesktopOperation(s, w, r, scope, op) {
		return nil, false
	}
	cfg := s.ConfigSnapshot()
	if cfg == nil {
		writeAuraSagaError(w, http.StatusInternalServerError, "configuration_invalid", "The configuration is unavailable.")
		return nil, false
	}
	cp := *cfg
	if err := config.NormalizeAuraSagaConfig(&cp.AuraSaga); err != nil {
		writeAuraSagaError(w, http.StatusInternalServerError, "configuration_invalid", "The AuraSaga configuration is invalid.")
		return nil, false
	}
	return &cp, true
}

// auraSagaRequireAdmin answers 403 admin_required unless the caller is an administrator.
func auraSagaRequireAdmin(s *Server, w http.ResponseWriter, r *http.Request) bool {
	if requestHasAdmin(s, r) {
		return true
	}
	writeAuraSagaError(w, http.StatusForbidden, "admin_required", "An administrator is required for this action.")
	return false
}

// auraSagaTakeSlot takes a place in ch without waiting; the returned func gives it back.
func auraSagaTakeSlot(ch chan struct{}) (func(), bool) {
	select {
	case ch <- struct{}{}:
		return func() { <-ch }, true
	default:
		return nil, false
	}
}

// auraSagaRuntimeOrError answers 503 not_configured when no runtime can be made.
func (s *Server) auraSagaRuntimeOrError(w http.ResponseWriter) (*auraSagaRuntime, bool) {
	rt, err := s.acquireAuraSaga()
	if err != nil {
		writeAuraSagaError(w, http.StatusServiceUnavailable, "not_configured", "AuraSaga storage is unavailable.")
		return nil, false
	}
	return rt, true
}

// auraSagaStory loads the story of a request and checks its version and the locale. It answers and returns false
// on 400 (bad locale), 404 unknown_story and 409 pack_mismatch.
func auraSagaStory(w http.ResponseWriter, rt *auraSagaRuntime, id string, v int, locale string) (*aurasaga.Story, bool) {
	if !aurasaga.ValidLocale(locale) {
		writeAuraSagaError(w, http.StatusBadRequest, "invalid_request", "The locale is not supported.")
		return nil, false
	}
	story, err := rt.loader.Story(id)
	if err != nil {
		writeAuraSagaError(w, http.StatusNotFound, "unknown_story", "This story is not known.")
		return nil, false
	}
	if story.V != v {
		writeAuraSagaError(w, http.StatusConflict, "pack_mismatch", "The story pack has another version.")
		return nil, false
	}
	return story, true
}

// auraSagaMeta is the document of GET meta. It names a model and whether the voice is local, and nothing
// that identifies a provider, an address or a voice.
type auraSagaMeta struct {
	AI       auraSagaMetaAI       `json:"ai"`
	Narrator auraSagaMetaNarrator `json:"narrator"`
	Admin    bool                 `json:"admin"`
	Readonly bool                 `json:"readonly"`
}

type auraSagaMetaAI struct {
	Enabled   bool   `json:"enabled"`
	Available bool   `json:"available"`
	Reason    string `json:"reason"`
	Model     string `json:"model"`
	Fallback  bool   `json:"fallback"`
	CallsLeft int    `json:"calls_left"`
}

type auraSagaMetaNarrator struct {
	Enabled   bool   `json:"enabled"`
	Available bool   `json:"available"`
	Reason    string `json:"reason"`
	Local     bool   `json:"local"`
}

// handleAuraSagaMeta answers GET meta?locale=<code>.
func handleAuraSagaMeta(s *Server, w http.ResponseWriter, r *http.Request) {
	if !auraSagaMethod(w, r, http.MethodGet) {
		return
	}
	cfg, ok := auraSagaAuthorize(s, w, r, desktopScopeRead, desktopRead)
	if !ok {
		return
	}
	rt, ok := s.auraSagaRuntimeOrError(w)
	if !ok {
		return
	}
	locale := r.URL.Query().Get("locale")
	if !aurasaga.ValidLocale(locale) {
		locale = ""
	}
	meta := auraSagaMeta{
		AI:       s.auraSagaMetaAI(cfg, rt),
		Narrator: s.auraSagaMetaNarrator(cfg, rt, locale),
		Admin:    requestHasAdmin(s, r),
		Readonly: cfg.VirtualDesktop.ReadOnly,
	}
	writeAuraSagaJSON(w, http.StatusOK, meta)
}

func (s *Server) auraSagaMetaAI(cfg *config.Config, rt *auraSagaRuntime) auraSagaMetaAI {
	ai := cfg.AuraSaga.AI
	out := auraSagaMetaAI{Enabled: ai.Enabled}
	if ai.MaxCallsPerDay > 0 {
		out.CallsLeft = rt.usage.Left(aurasaga.UsageCalls, ai.MaxCallsPerDay)
	}
	if !ai.Enabled || ai.MaxCallsPerDay <= 0 {
		out.Reason = "disabled"
		return out
	}
	gcfg, _, fallback, err := s.auraSagaRouteConfig(cfg)
	out.Fallback = fallback
	switch {
	case err != nil:
		out.Reason = "no_model"
	case s.BudgetTracker != nil && s.BudgetTracker.IsBlocked(auraSagaBudgetCategory):
		out.Reason = "budget"
	case out.CallsLeft <= 0:
		out.Reason = "daily_limit"
	default:
		out.Available, out.Model = true, gcfg.LLM.Model
	}
	return out
}

// auraSagaMetaNarrator judges the narrator for locale ("" when the query had none). It asks the same functions
// as the narrate endpoint (narratorSupport, tools.TTSReady, the daily characters), so the menu never offers a
// voice the endpoint would refuse. Reasons: disabled, not_configured, language, daily_limit.
func (s *Server) auraSagaMetaNarrator(cfg *config.Config, rt *auraSagaRuntime, locale string) auraSagaMetaNarrator {
	out := auraSagaMetaNarrator{Enabled: cfg.AuraSaga.Narrator.Enabled}
	if !out.Enabled {
		out.Reason = "disabled"
		return out
	}
	if !tools.TTSReady(cfg, tools.TTSRouteTool) {
		out.Reason = "not_configured"
		return out
	}
	provider := tools.BuildTTSConfig(cfg, tools.TTSRouteTool, locale).Provider
	ok, local := narratorSupport(provider, cfg.TTS.Language, locale)
	out.Local = local
	switch {
	case locale != "" && !ok:
		out.Reason = "language"
	case !local && rt.usage.Left(aurasaga.UsageChars, cfg.AuraSaga.Narrator.MaxDailyCloudChars) <= 0:
		out.Reason = "daily_limit"
	default:
		out.Available = true
	}
	return out
}
