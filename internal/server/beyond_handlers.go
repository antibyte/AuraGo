package server

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"path/filepath"
	"strconv"
	"strings"
	"sync"
	"time"
	"unicode"
	"unicode/utf8"

	"aurago/internal/beyond"
	"aurago/internal/beyond/robinson"
	"aurago/internal/beyond/stuhkreis"
	"aurago/internal/config"
	"aurago/internal/i18n"
	"aurago/internal/llm"
	"aurago/internal/phonon"
	"aurago/internal/prompts"
	"aurago/internal/security"
)

const beyondAPIBase = "/api/desktop/beyond"

const (
	beyondCastBody  = 4 << 10
	beyondStartBody = 8 << 10
	beyondModelBody = 4 << 10

	// beyondSlots is the number of model calls that run at the same time.
	beyondSlots = 2
	// beyondRunTimeout bounds one run. The context ends earlier when the desktop turns read-only, the
	// configuration changes or the server stops.
	beyondRunTimeout = 45 * time.Minute
	// beyondRobinsonTimeout bounds one Robinson run. A run with many steps needs more time than a
	// discussion.
	beyondRobinsonTimeout = 4 * time.Hour
	// beyondMaxRefillSteps is the most steps one call may add to a Robinson run.
	beyondMaxRefillSteps = 5000
	// beyondCallDeadline bounds one model call.
	beyondCallDeadline = 60 * time.Second
	// beyondMaxThinking is the number of steps without a tool call in a row before a run gives up.
	beyondMaxThinking = 3
	// beyondMaxThoughtRunes bounds the visible inner voice of one step.
	beyondMaxThoughtRunes = 400
)

// beyondLocales are the user interface locales the app ships translations for.
var beyondLocales = []string{"cs", "da", "de", "el", "en", "es", "fr", "hi", "it", "ja", "nl", "no", "pl", "pt", "sv", "zh"}

// beyondLocale maps a locale of a request to a supported code; anything else is English.
func beyondLocale(raw string) string {
	code := strings.ToLower(strings.TrimSpace(raw))
	if len(code) > 2 {
		code = code[:2]
	}
	for _, l := range beyondLocales {
		if l == code {
			return l
		}
	}
	return "en"
}

// handleBeyond routes /api/desktop/beyond/*. Every handler goes through beyondAuthorize.
func handleBeyond(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !strings.HasPrefix(r.URL.Path, beyondAPIBase+"/") {
			beyondNotFound(w)
			return
		}
		parts := strings.Split(strings.Trim(strings.TrimPrefix(r.URL.Path, beyondAPIBase), "/"), "/")
		switch {
		case len(parts) == 1 && parts[0] == "meta":
			handleBeyondMeta(s, w, r)
		case len(parts) == 1 && parts[0] == "model":
			handleBeyondModel(s, w, r)
		case len(parts) == 2 && parts[0] == "stuhkreis" && parts[1] == "cast":
			handleBeyondCast(s, w, r)
		case len(parts) == 2 && parts[0] == "stuhkreis" && parts[1] == "start":
			handleBeyondStuhkreisStart(s, w, r)
		case len(parts) == 2 && parts[0] == "robinson" && parts[1] == "start":
			handleBeyondRobinsonStart(s, w, r)
		case len(parts) == 2 && parts[0] == "incognito" && (parts[1] == "cast" || parts[1] == "start"):
			handleBeyondIncognito(s, w, r, parts[1])
		case len(parts) == 2 && parts[0] == "oracle":
			handleBeyondOracle(s, w, r, parts[1])
		case len(parts) == 2 && parts[0] == "run":
			handleBeyondRun(s, w, r, parts[1])
		case len(parts) == 3 && parts[0] == "run" && parts[2] == "stop":
			handleBeyondRunStop(s, w, r, parts[1])
		case len(parts) == 3 && parts[0] == "run" && (parts[2] == "pause" || parts[2] == "resume"):
			handleBeyondPause(s, w, r, parts[1], parts[2] == "pause")
		case len(parts) == 3 && parts[0] == "run" && parts[2] == "steps":
			handleBeyondRunSteps(s, w, r, parts[1])
		case len(parts) == 4 && parts[0] == "run" && parts[2] == "speech":
			handleBeyondSpeech(s, w, r, parts[1], parts[3])
		default:
			beyondNotFound(w)
		}
	}
}

func beyondNotFound(w http.ResponseWriter) {
	writeBeyondError(w, http.StatusNotFound, "not_found", "Endpoint not found.")
}

func writeBeyondJSON(w http.ResponseWriter, status int, payload any) {
	w.Header().Set("Content-Type", "application/json; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	_ = json.NewEncoder(w).Encode(payload)
}

// writeBeyondError writes {"error": "<short English sentence>", "code": "<code>"}. The sentence is fixed text:
// no prompt, answer, model text or provider message ever goes into it.
func writeBeyondError(w http.ResponseWriter, status int, code, message string) {
	writeBeyondJSON(w, status, map[string]string{"error": message, "code": code})
}

// beyondMethod answers 405 unless the request uses one of the allowed methods.
func beyondMethod(w http.ResponseWriter, r *http.Request, allow string) bool {
	for _, m := range strings.Split(allow, ", ") {
		if r.Method == m {
			return true
		}
	}
	w.Header().Set("Allow", allow)
	writeBeyondError(w, http.StatusMethodNotAllowed, "method_not_allowed", "Method is not allowed for this endpoint.")
	return false
}

// beyondDecode decodes exactly one JSON document with unknown fields refused, bounded by limit. A body over
// the limit answers 413 too_large, anything else malformed 400 invalid_request. It returns false after answering.
func beyondDecode(w http.ResponseWriter, r *http.Request, dst any, limit int64) bool {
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
			writeBeyondError(w, http.StatusRequestEntityTooLarge, "too_large", "The request is too large.")
			return false
		}
		writeBeyondError(w, http.StatusBadRequest, "invalid_request", "The request body is not valid for this endpoint.")
		return false
	}
	return true
}

// beyondDecodeOptional is beyondDecode for endpoints whose body may be left out. An empty or blank body is
// accepted and leaves dst untouched; anything else goes through the same strict rules.
func beyondDecodeOptional(w http.ResponseWriter, r *http.Request, dst any, limit int64) bool {
	r.Body = http.MaxBytesReader(w, r.Body, limit)
	data, err := io.ReadAll(r.Body)
	if err != nil {
		var tooBig *http.MaxBytesError
		if errors.As(err, &tooBig) {
			writeBeyondError(w, http.StatusRequestEntityTooLarge, "too_large", "The request is too large.")
			return false
		}
		writeBeyondError(w, http.StatusBadRequest, "invalid_request", "The request body is not valid for this endpoint.")
		return false
	}
	if len(bytes.TrimSpace(data)) == 0 {
		return true
	}
	d := json.NewDecoder(bytes.NewReader(data))
	d.DisallowUnknownFields()
	if err := d.Decode(dst); err != nil {
		writeBeyondError(w, http.StatusBadRequest, "invalid_request", "The request body is not valid for this endpoint.")
		return false
	}
	if _, err := d.Token(); err != io.EOF {
		writeBeyondError(w, http.StatusBadRequest, "invalid_request", "The request body is not valid for this endpoint.")
		return false
	}
	return true
}

// beyondAuthorize is the gate every endpoint passes first: the desktop scope and operation
// (requireDesktopOperation answers 401, 403 and the read-only refusal itself), then the configuration with the
// Beyond section normalized. It returns false after answering.
func beyondAuthorize(s *Server, w http.ResponseWriter, r *http.Request, scope string, op desktopOperation) (*config.Config, bool) {
	if !requireDesktopOperation(s, w, r, scope, op) {
		return nil, false
	}
	cfg := s.ConfigSnapshot()
	if cfg == nil {
		writeBeyondError(w, http.StatusInternalServerError, "configuration_invalid", "The configuration is unavailable.")
		return nil, false
	}
	cp := *cfg
	if err := config.NormalizeBeyondConfig(&cp.Beyond); err != nil {
		writeBeyondError(w, http.StatusInternalServerError, "configuration_invalid", "The Beyond configuration is invalid.")
		return nil, false
	}
	return &cp, true
}

// beyondRequireAdmin answers 403 admin_required unless the caller is an administrator.
func beyondRequireAdmin(s *Server, w http.ResponseWriter, r *http.Request) bool {
	if requestHasAdmin(s, r) {
		return true
	}
	writeBeyondError(w, http.StatusForbidden, "admin_required", "An administrator is required for this action.")
	return false
}

// beyondRuntime holds everything a run needs besides the configuration: the runs, the drawn casts, the daily
// counter and the slots for the model calls. Runs are lost on a server restart; version 1 has no persistence.
type beyondRuntime struct {
	mu      sync.Mutex
	dataDir string
	usage   *beyond.Usage

	store     *beyond.Store
	casts     *stuhkreis.CastStore
	troupes   *stuhkreis.CastStore
	villageMu sync.Mutex
	slots     chan struct{}
	// robinson holds the sessions of the Robinson runs that can go on: a run that ran out of steps
	// keeps its island here until the run is dropped or the steps are filled up.
	robinson map[string]*beyondRobinsonSession
}

var (
	beyondRuntimesMu sync.Mutex
	beyondRuntimes   = map[*Server]*beyondRuntime{}
	// beyondLLMOverride replaces the model client; only tests set it.
	beyondLLMOverride llm.ChatClient

	errBeyondNoDataDir = errors.New("beyond: the data directory is unavailable")
)

func newBeyondRuntime(dataDir string, maxParallel int) *beyondRuntime {
	return &beyondRuntime{
		dataDir:  dataDir,
		usage:    beyond.NewUsage(filepath.Join(dataDir, "beyond", "usage.json"), nil),
		store:    beyond.NewStore(maxParallel, nil),
		casts:    stuhkreis.NewCastStore(nil),
		troupes:  stuhkreis.NewCastStore(nil),
		slots:    make(chan struct{}, beyondSlots),
		robinson: map[string]*beyondRobinsonSession{},
	}
}

// robinsonSession returns the session of the Robinson run with the given identifier.
func (rt *beyondRuntime) robinsonSession(id string) (*beyondRobinsonSession, bool) {
	rt.mu.Lock()
	defer rt.mu.Unlock()
	sess, ok := rt.robinson[id]
	return sess, ok
}

// setRobinsonSession keeps the session of a Robinson run.
func (rt *beyondRuntime) setRobinsonSession(id string, sess *beyondRobinsonSession) {
	rt.mu.Lock()
	defer rt.mu.Unlock()
	rt.robinson[id] = sess
}

// dropRobinsonSession forgets the session of a Robinson run.
func (rt *beyondRuntime) dropRobinsonSession(id string) {
	rt.mu.Lock()
	defer rt.mu.Unlock()
	delete(rt.robinson, id)
}

// sweepRobinson drops the sessions of the runs the store no longer keeps.
func (rt *beyondRuntime) sweepRobinson() {
	rt.mu.Lock()
	defer rt.mu.Unlock()
	for id := range rt.robinson {
		if _, ok := rt.store.Get(id); !ok {
			delete(rt.robinson, id)
		}
	}
}

// acquireBeyond returns the runtime of the server. The counter follows the data directory and the store follows
// the configured number of parallel runs.
func (s *Server) acquireBeyond() (*beyondRuntime, error) {
	if s == nil {
		return nil, errBeyondNoDataDir
	}
	cfg := s.ConfigSnapshot()
	if cfg == nil || strings.TrimSpace(cfg.Directories.DataDir) == "" {
		return nil, errBeyondNoDataDir
	}
	dataDir := filepath.Clean(cfg.Directories.DataDir)
	beyondRuntimesMu.Lock()
	defer beyondRuntimesMu.Unlock()
	rt := beyondRuntimes[s]
	if rt == nil {
		rt = newBeyondRuntime(dataDir, cfg.Beyond.MaxParallelRuns)
		beyondRuntimes[s] = rt
		return rt, nil
	}
	rt.mu.Lock()
	if rt.dataDir != dataDir {
		rt.dataDir = dataDir
		rt.usage = beyond.NewUsage(filepath.Join(dataDir, "beyond", "usage.json"), nil)
	}
	rt.mu.Unlock()
	rt.store.SetMaxParallel(cfg.Beyond.MaxParallelRuns)
	return rt, nil
}

// counter returns the daily counter of model calls.
func (rt *beyondRuntime) counter() *beyond.Usage {
	rt.mu.Lock()
	defer rt.mu.Unlock()
	return rt.usage
}

// beyondRuntimeOrError answers 503 not_configured when no runtime can be made.
func (s *Server) beyondRuntimeOrError(w http.ResponseWriter) (*beyondRuntime, bool) {
	rt, err := s.acquireBeyond()
	if err != nil {
		writeBeyondError(w, http.StatusServiceUnavailable, "not_configured", "Beyond storage is unavailable.")
		return nil, false
	}
	return rt, true
}

// beyondLimits are the configured bounds of the runs.
type beyondLimits struct {
	MaxCallsPerDay  int `json:"max_calls_per_day"`
	MaxParallelRuns int `json:"max_parallel_runs"`
	MaxTurns        int `json:"max_turns"`
	TurnDelayMs     int `json:"turn_delay_ms"`
	MaxSteps        int `json:"max_steps"`
	MaxDays         int `json:"max_days"`
}

// beyondTopic is one discussion topic with its localised text.
type beyondTopic struct {
	ID       string `json:"id"`
	Level    int    `json:"level"`
	Category string `json:"category"`
	Text     string `json:"text"`
}

// beyondMeta is the document of GET meta. It names a model and nothing that identifies a provider.
type beyondMeta struct {
	Available bool                `json:"available"`
	Reason    string              `json:"reason"`
	Model     string              `json:"model"`
	Fallback  bool                `json:"fallback"`
	CallsLeft int                 `json:"calls_left"`
	Admin     bool                `json:"admin"`
	Readonly  bool                `json:"readonly"`
	ReadAloud bool                `json:"read_aloud"`
	Limits    beyondLimits        `json:"limits"`
	Personas  []beyond.Persona    `json:"personas"`
	Topics    []beyondTopic       `json:"topics"`
	Tools     []robinson.ToolInfo `json:"tools"`
}

// beyondTopicText returns the localised text of a topic. It reports false when the desktop table has no text
// for it.
func beyondTopicText(locale string, topic beyond.Topic) (string, bool) {
	if !i18n.HasKey(locale, topic.Key) {
		return "", false
	}
	text := strings.TrimSpace(i18n.T(locale, topic.Key))
	if text == "" || text == topic.Key {
		return "", false
	}
	return text, true
}

func beyondTopics(locale string) []beyondTopic {
	out := make([]beyondTopic, 0, len(beyond.Topics))
	for _, t := range beyond.Topics {
		text, _ := beyondTopicText(locale, t)
		out = append(out, beyondTopic{ID: t.ID, Level: t.Level, Category: t.Category, Text: text})
	}
	return out
}

// handleBeyondMeta answers GET meta?locale=<code>.
func handleBeyondMeta(s *Server, w http.ResponseWriter, r *http.Request) {
	if !beyondMethod(w, r, http.MethodGet) {
		return
	}
	cfg, ok := beyondAuthorize(s, w, r, desktopScopeRead, desktopRead)
	if !ok {
		return
	}
	rt, ok := s.beyondRuntimeOrError(w)
	if !ok {
		return
	}
	locale := beyondLocale(r.URL.Query().Get("locale"))
	meta := beyondMeta{
		Admin:     requestHasAdmin(s, r),
		Readonly:  cfg.VirtualDesktop.ReadOnly,
		ReadAloud: !cfg.VirtualDesktop.ReadOnly && beyondSpeechAvailable(cfg, phonon.Root(), locale),
		Limits: beyondLimits{
			MaxCallsPerDay:  cfg.Beyond.MaxCallsPerDay,
			MaxParallelRuns: cfg.Beyond.MaxParallelRuns,
			MaxTurns:        cfg.Beyond.Stuhkreis.MaxTurns,
			TurnDelayMs:     cfg.Beyond.Stuhkreis.TurnDelayMs,
			MaxSteps:        cfg.Beyond.Robinson.MaxSteps,
			MaxDays:         cfg.Beyond.Robinson.MaxDays,
		},
		Personas: beyond.Personas,
		Topics:   beyondTopics(locale),
		Tools:    robinson.ToolList(),
	}
	meta.CallsLeft = rt.counter().Left(cfg.Beyond.MaxCallsPerDay)
	switch {
	case !cfg.Beyond.Enabled || cfg.Beyond.MaxCallsPerDay <= 0:
		meta.Reason = "disabled"
	case s.BudgetTracker != nil && s.BudgetTracker.IsBlocked(beyondBudgetCategory):
		meta.Reason = "budget"
	case meta.CallsLeft <= 0:
		meta.Reason = "daily_limit"
	default:
		gcfg, _, fallback, err := s.beyondRouteConfig(cfg)
		meta.Fallback = fallback
		if err != nil {
			meta.Reason = "no_model"
			break
		}
		meta.Available, meta.Model = true, gcfg.LLM.Model
	}
	writeBeyondJSON(w, http.StatusOK, meta)
}

// beyondRunAnswer is the document of GET run/{id}.
type beyondRunAnswer struct {
	PauseRemainingMS int64          `json:"pause_remaining_ms,omitempty"`
	ID               string         `json:"id"`
	Kind             beyond.Kind    `json:"kind"`
	Status           beyond.Status  `json:"status"`
	Reason           string         `json:"reason"`
	Seq              int64          `json:"seq"`
	Resync           bool           `json:"resync"`
	Events           []beyond.Event `json:"events"`
	Snapshot         map[string]any `json:"snapshot,omitempty"`
}

// handleBeyondRun answers GET run/{id}?since=N with the events after N. A client that fell behind the buffer
// gets resync and the snapshot; since=0 always carries the snapshot.
func handleBeyondRun(s *Server, w http.ResponseWriter, r *http.Request, id string) {
	if !beyondMethod(w, r, http.MethodGet) {
		return
	}
	if _, ok := beyondAuthorize(s, w, r, desktopScopeRead, desktopRead); !ok {
		return
	}
	// The query is checked before the run: a malformed since is a bad request whatever the run is.
	var since int64
	if raw := strings.TrimSpace(r.URL.Query().Get("since")); raw != "" {
		v, err := strconv.ParseInt(raw, 10, 64)
		if err != nil || v < 0 {
			writeBeyondError(w, http.StatusBadRequest, "invalid_request", "The since parameter is not valid.")
			return
		}
		since = v
	}
	rt, ok := s.beyondRuntimeOrError(w)
	if !ok {
		return
	}
	run, found := rt.store.Get(strings.TrimSpace(id))
	if !found {
		writeBeyondError(w, http.StatusNotFound, "unknown_run", "This run is not known.")
		return
	}
	update := run.Poll(since)
	if update.Events == nil {
		update.Events = []beyond.Event{}
	}
	writeBeyondJSON(w, http.StatusOK, beyondRunAnswer{
		PauseRemainingMS: update.PauseRemainingMS,
		ID:               run.ID, Kind: run.Kind, Status: update.Status, Reason: update.Reason, Seq: update.Seq,
		Resync: update.Resync, Events: update.Events, Snapshot: update.Snapshot,
	})
}

// Pausing preserves the original worker and its Desktop grant. Neither route
// can restart an ended run or mint a fresh grant after revocation.
func handleBeyondPause(s *Server, w http.ResponseWriter, r *http.Request, id string, pause bool) {
	if !beyondMethod(w, r, http.MethodPost) {
		return
	}
	cfg, ok := beyondAuthorize(s, w, r, desktopScopeWrite, desktopWrite)
	if !ok {
		return
	}
	if !pause && !cfg.Beyond.Enabled {
		writeBeyondError(w, http.StatusForbidden, "disabled", "Beyond is switched off.")
		return
	}
	if !beyondDecodeOptional(w, r, &struct{}{}, beyondCastBody) {
		return
	}
	rt, ok := s.beyondRuntimeOrError(w)
	if !ok {
		return
	}
	run, found := rt.store.Get(id)
	if !found {
		writeBeyondError(w, http.StatusNotFound, "unknown_run", "This run is not known.")
		return
	}
	until, ok := run.SetPaused(pause)
	if !ok {
		writeBeyondError(w, http.StatusConflict, "run_ended", "This run is no longer active.")
		return
	}
	writeBeyondJSON(w, http.StatusOK, map[string]any{"paused": pause, "remaining_ms": time.Until(until).Milliseconds()})
}

// handleBeyondRunStop answers POST run/{id}/stop. It passes desktopStop to requireDesktopOperation, so stopping
// stays possible on a read-only desktop.
func handleBeyondRunStop(s *Server, w http.ResponseWriter, r *http.Request, id string) {
	if !beyondMethod(w, r, http.MethodPost) {
		return
	}
	if !requireDesktopOperation(s, w, r, desktopScopeRead, desktopStop) {
		return
	}
	rt, ok := s.beyondRuntimeOrError(w)
	if !ok {
		return
	}
	id = strings.TrimSpace(id)
	if _, found := rt.store.Get(id); !found {
		writeBeyondError(w, http.StatusNotFound, "unknown_run", "This run is not known.")
		return
	}
	rt.store.Stop(id)
	writeBeyondJSON(w, http.StatusOK, map[string]bool{"ok": true})
}

// beginBeyondRun creates the run and the context of its goroutine. It answers and returns false when the
// desktop refuses the background run or too many runs are active.
func (s *Server) beginBeyondRun(w http.ResponseWriter, rt *beyondRuntime, kind beyond.Kind, snapshot map[string]any) (*beyond.Run, context.Context, context.CancelFunc, bool) {
	timeout := beyondRunTimeout
	if kind == beyond.KindRobinson {
		timeout = beyondRobinsonTimeout
	}
	ctx, cancel, err := s.beginDesktopBackgroundRun(timeout + beyond.PauseLimit)
	if err != nil {
		writeBeyondError(w, http.StatusForbidden, "desktop_readonly", "The desktop does not allow this action.")
		return nil, nil, nil, false
	}
	run, err := rt.store.Create(kind, snapshot, cancel)
	if err != nil {
		cancel()
		if errors.Is(err, beyond.ErrBusy) {
			writeBeyondError(w, http.StatusTooManyRequests, "busy", "Too many runs are active.")
			return nil, nil, nil, false
		}
		writeBeyondError(w, http.StatusInternalServerError, "run_failed", "The run could not be started.")
		return nil, nil, nil, false
	}
	run.StartClock(ctx, timeout)
	return run, ctx, cancel, true
}

// beyondEndReason reports why a run has to stop because its context ended: a stop request, or a revocation by
// a read-only switch, a configuration change or the server.
func beyondEndReason(ctx context.Context, run *beyond.Run) (string, bool) {
	if status, _, _ := run.State(); status == beyond.StatusStopping {
		return beyond.ReasonStopped, true
	}
	if ctx.Err() == nil {
		return "", false
	}
	return beyond.ReasonRevoked, true
}

// beyondFinish records the end of a run: a stopped or revoked run keeps its transcript, a failed one keeps it too.
func beyondFinish(run *beyond.Run, status beyond.Status, reason string) {
	run.SetStatus(status, reason)
}

// beyondToMap turns a state into the language-neutral map a client starts from.
func beyondToMap(v any) map[string]any {
	data, err := json.Marshal(v)
	if err != nil {
		return map[string]any{}
	}
	var m map[string]any
	if json.Unmarshal(data, &m) != nil {
		return map[string]any{}
	}
	return m
}

// beyondCleanText bounds a model text that is shown to the user: no control characters, one line, at most
// beyondMaxThoughtRunes characters.
func beyondCleanText(text string) string {
	text = strings.TrimSpace(security.StripThinkingTags(text))
	var b strings.Builder
	for _, r := range text {
		if r == '\n' || r == '\r' || r == '\t' {
			b.WriteRune(' ')
			continue
		}
		if unicode.IsControl(r) {
			continue
		}
		b.WriteRune(r)
	}
	out := strings.Join(strings.Fields(b.String()), " ")
	if utf8.RuneCountInString(out) > beyondMaxThoughtRunes {
		out = string([]rune(out)[:beyondMaxThoughtRunes])
	}
	return out
}

// beyondPersonaBody returns the full personality text of a built-in persona, or "" when it has none.
func beyondPersonaBody(cfg *config.Config, id string) string {
	return strings.TrimSpace(prompts.GetCorePersonalityBody(cfg.Directories.PromptsDir, id))
}

// beyondPersonaTraits renders the tendencies of a persona for the prompt.
func beyondPersonaTraits(cfg *config.Config, id string) string {
	meta := prompts.GetCorePersonalityMeta(cfg.Directories.PromptsDir, id)
	return stuhkreis.TraitsLine(meta.ConflictResponse, meta.EmpathyBias, meta.Volatility)
}

// beyondHasPersonaText reports whether a persona can take part with its real character.
func beyondHasPersonaText(cfg *config.Config) func(string) bool {
	return func(id string) bool { return beyondPersonaBody(cfg, id) != "" }
}
