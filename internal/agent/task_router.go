package agent

import (
	"context"
	"crypto/sha256"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"aurago/internal/config"
	"aurago/internal/llm"
	openai "github.com/sashabaranov/go-openai"
)

type TaskRoutingDecision struct {
	TurnID                 string                    `json:"turn_id"`
	Area                   string                    `json:"area"`
	Source                 string                    `json:"source"`
	Reason                 string                    `json:"reason"`
	Provider               string                    `json:"provider"`
	Model                  string                    `json:"model"`
	ActualProvider         string                    `json:"actual_provider"`
	ActualModel            string                    `json:"actual_model"`
	ElapsedMS              int64                     `json:"elapsed_ms"`
	HelperUseful           bool                      `json:"helper_useful"`
	DecisionsUseful        bool                      `json:"decisions_useful"`
	SessionID              string                    `json:"session_id,omitempty"`
	RetryAfterSeconds      int                       `json:"retry_after_seconds,omitempty"`
	ToolCallingUnavailable bool                      `json:"tool_calling_unavailable,omitempty"`
	PreviewChecks          *TaskRoutingPreviewChecks `json:"preview_checks,omitempty"`
}

type TaskRoutingPreviewChecks struct {
	LocalRules string `json:"local_rules"`
	Helper     string `json:"helper"`
	Decisions  string `json:"decisions"`
}

var taskRoutingSequence atomic.Uint64

type activeTaskRouteProvider interface {
	ActiveRoute() llm.ModelRoute
}

type taskRoutingCacheEntry struct {
	classification llm.TaskClassification
	expires        time.Time
	fromDecisions  bool
}

type TaskRouterStats struct {
	Since              time.Time         `json:"since"`
	Decisions          map[string]int    `json:"decisions"`
	Sources            map[string]int    `json:"sources"`
	HelperAttempts     int               `json:"helper_attempts"`
	HelperFailures     int               `json:"helper_failures"`
	HelperInputTokens  int               `json:"helper_input_tokens"`
	HelperOutputTokens int               `json:"helper_output_tokens"`
	HelperUsageReports int               `json:"helper_usage_reports"`
	HelperUsageMissing int               `json:"helper_usage_missing"`
	Fallbacks          int               `json:"fallbacks"`
	DecisionAPI        TaskDecisionStats `json:"decision_api"`
}

var taskRouterState = struct {
	sync.Mutex
	cache    map[[32]byte]taskRoutingCacheEntry
	previous map[[32]byte]taskRoutingCacheEntry
	cooldown map[string]time.Time
	inflight map[[32]byte]bool
	tokens   float64
	refilled time.Time
	stats    TaskRouterStats
}{cache: map[[32]byte]taskRoutingCacheEntry{}, previous: map[[32]byte]taskRoutingCacheEntry{}, cooldown: map[string]time.Time{}, inflight: map[[32]byte]bool{}, tokens: 2,
	stats: TaskRouterStats{Since: time.Now(), Decisions: map[string]int{}, Sources: map[string]int{}}}

func SnapshotTaskRouterStats() TaskRouterStats {
	taskRouterState.Lock()
	defer taskRouterState.Unlock()
	s := taskRouterState.stats
	s.Decisions = make(map[string]int)
	for k, v := range taskRouterState.stats.Decisions {
		s.Decisions[k] = v
	}
	s.Sources = make(map[string]int)
	for k, v := range taskRouterState.stats.Sources {
		s.Sources[k] = v
	}
	return s
}

func taskRouterEligible(run RunConfig) bool {
	if run.TaskRoutingMode == "off" || run.TaskRoutingMode == "pinned" || run.IsMission || run.IsMaintenance || run.IsCoAgent || run.PreparedPrompt != nil || run.ExecutionHooks != nil || run.Checkpoint != nil {
		return false
	}
	if run.TaskRoutingMode == "auto" {
		return true
	}
	switch run.MessageSource {
	case "web_chat", "telegram", "whatsapp", "discord", "rocketchat", "sms", "desktop", "desktop_chat", "virtual_desktop_chat", "agodesk", "agodesk_chat", "meshcore":
		return true
	}
	return false
}

func taskRoutingIntent(req openai.ChatCompletionRequest, run RunConfig) string {
	if run.TaskRoutingText != nil {
		return *run.TaskRoutingText
	}
	if intent := runTaskIntent(run); intent != "" {
		return intent
	}
	for i := len(req.Messages) - 1; i >= 0; i-- {
		if req.Messages[i].Role == openai.ChatMessageRoleUser && !isTextModeToolResult(req.Messages[i]) {
			return messageText(req.Messages[i])
		}
	}
	return ""
}

func taskRoutingTarget(cfg *config.Config, area string) (*config.ProviderEntry, string) {
	t := cfg.LLMRouter.Areas[area]
	if strings.TrimSpace(t.Provider) == "" {
		return nil, "unassigned"
	}
	provider := cfg.FindProvider(t.Provider)
	if provider == nil {
		return nil, "provider_missing"
	}
	p := *provider
	if model := strings.TrimSpace(t.Model); model != "" && model != p.Model {
		p.Model = model
		p.ContextWindow, p.MaxOutputTokens = 0, 0
		p.Capabilities = config.ProviderCapabilities{}
	}
	if ok, _ := config.SpeechLabChatProviderEligibility(&p); !ok {
		return nil, "provider_ineligible"
	}
	if p.Model == "" {
		return nil, "model_missing"
	}
	if p.APIKey == "" && p.AuthType != "oauth2" {
		switch p.Type {
		case "ollama", "llamacpp", "lmstudio", "custom", "copilot", "manifest", "omniroute":
		default:
			return nil, "credentials_missing"
		}
	}
	if p.ID == config.LocalLLMProviderID && (!cfg.LocalLLM.Enabled || (cfg.LocalLLM.ModelFamily != "qwen" && cfg.LocalLLM.ModelFamily != "")) {
		return nil, "local_model_unqualified"
	}
	if p.Model == cfg.LLM.Model && (p.ID == cfg.LLM.Provider ||
		(strings.EqualFold(p.Type, cfg.LLM.ProviderType) && strings.TrimRight(p.BaseURL, "/") == strings.TrimRight(cfg.LLM.BaseURL, "/") && p.APIKey == cfg.LLM.APIKey && p.AccountID == cfg.LLM.AccountID)) {
		return nil, "same_as_default"
	}
	return &p, "selected"
}

func taskRoutingHelperUseful(cfg *config.Config) bool {
	for _, area := range config.LLMRouterAreas {
		if p, _ := taskRoutingTarget(cfg, area); p != nil {
			return true
		}
	}
	return false
}

func taskRoutingCacheKeys(cfg *config.Config, req openai.ChatCompletionRequest, run RunConfig, intent string) ([32]byte, [32]byte) {
	// Full effective config identity prevents stale credential, limit and model reuse.
	schemas, _ := json.Marshal(run.NativeToolSchemas)
	decisionConfig, _ := json.Marshal(cfg.Decisions)
	identity := fmt.Sprintf("task-rules-v2|%q|%q|%q|%x|%x|%s", run.SessionID, run.MessageSource, run.TaskRoutingMode, llm.TaskConfigFingerprint(cfg), sha256.Sum256(schemas), decisionConfig)
	for _, message := range req.Messages {
		for _, part := range message.MultiContent {
			identity += "|" + string(part.Type)
		}
	}
	if run.TaskRoutingImageInput {
		identity += "|image"
	}
	return sha256.Sum256([]byte(identity + "|" + strings.TrimSpace(intent))), sha256.Sum256([]byte(identity))
}

func taskRoutingCached(key, sessionKey [32]byte, continuation bool) (llm.TaskClassification, bool, bool) {
	taskRouterState.Lock()
	defer taskRouterState.Unlock()
	now := time.Now()
	for _, cache := range []map[[32]byte]taskRoutingCacheEntry{taskRouterState.cache, taskRouterState.previous} {
		for k, v := range cache {
			if now.After(v.expires) {
				delete(cache, k)
			}
		}
	}
	entry, ok := taskRouterState.cache[key]
	if continuation {
		entry, ok = taskRouterState.previous[sessionKey]
	}
	return entry.classification, ok, entry.fromDecisions
}

func taskRoutingRemember(key, sessionKey [32]byte, c llm.TaskClassification, fromDecisions bool) {
	taskRouterState.Lock()
	defer taskRouterState.Unlock()
	entry := taskRoutingCacheEntry{c, time.Now().Add(10 * time.Minute), fromDecisions}
	for _, pair := range []struct {
		cache map[[32]byte]taskRoutingCacheEntry
		key   [32]byte
	}{{taskRouterState.cache, key}, {taskRouterState.previous, sessionKey}} {
		if len(pair.cache) >= 256 {
			var oldest [32]byte
			var expiry time.Time
			for k, v := range pair.cache {
				if expiry.IsZero() || v.expires.Before(expiry) {
					oldest, expiry = k, v.expires
				}
			}
			delete(pair.cache, oldest)
		}
		pair.cache[pair.key] = entry
	}
}

func reserveTaskRoutingHelper(key [32]byte, session string, quota int) (func(), string, int) {
	taskRouterState.Lock()
	defer taskRouterState.Unlock()
	now := time.Now()
	for k, expiry := range taskRouterState.cooldown {
		if now.After(expiry) {
			delete(taskRouterState.cooldown, k)
		}
	}
	if quota <= 0 {
		return nil, "limited", 0
	}
	if wait := taskRoutingCooldownSeconds(taskRouterState.cooldown[session], now); wait > 0 {
		return nil, "cooldown", wait
	}
	if taskRouterState.inflight[key] || len(taskRouterState.cooldown) >= 256 {
		return nil, "limited", 0
	}
	if taskRouterState.refilled.IsZero() {
		taskRouterState.refilled = now
	}
	taskRouterState.tokens = min(2, taskRouterState.tokens+now.Sub(taskRouterState.refilled).Hours()*float64(quota))
	taskRouterState.refilled = now
	if taskRouterState.tokens < 1 {
		return nil, "limited", 0
	}
	taskRouterState.tokens--
	taskRouterState.cooldown[session] = now.Add(time.Minute)
	taskRouterState.inflight[key] = true
	return func() { taskRouterState.Lock(); delete(taskRouterState.inflight, key); taskRouterState.Unlock() }, "", 0
}

func taskRoutingCooldownSeconds(until, now time.Time) int {
	return max(0, int((until.Sub(now)+time.Second-1)/time.Second))
}

// PrepareTaskRouting is shared by HTTP preflight and the loop. It never mutates
// a published config or changes an already prepared decision.
func PrepareTaskRouting(ctx context.Context, req *openai.ChatCompletionRequest, run *RunConfig) error {
	if err := ctx.Err(); err != nil {
		return err
	}
	if run.TaskRouting != nil || run.Config == nil || !run.Config.LLMRouter.Enabled || !taskRouterEligible(*run) {
		return nil
	}
	start := time.Now()
	cfg := run.Config
	d := &TaskRoutingDecision{TurnID: fmt.Sprintf("%d-%d", start.UnixMilli(), taskRoutingSequence.Add(1)), Source: "default", Reason: "unassigned", Provider: cfg.LLM.Provider, Model: cfg.LLM.Model, SessionID: run.SessionID}
	if run.TaskRoutingPreview {
		d.PreviewChecks = &TaskRoutingPreviewChecks{LocalRules: "skipped", Helper: "skipped", Decisions: "skipped"}
	}
	run.TaskRouting = d
	defer func() {
		d.ElapsedMS = time.Since(start).Milliseconds()
		if run.TaskRoutingPreview {
			taskRouterState.Lock()
			d.RetryAfterSeconds = taskRoutingCooldownSeconds(taskRouterState.cooldown[run.SessionID], time.Now())
			taskRouterState.Unlock()
		}
		d.ActualProvider, d.ActualModel = d.Provider, d.Model
		if !run.TaskRoutingPreview {
			taskRouterState.Lock()
			taskRouterState.stats.Decisions[d.Area]++
			taskRouterState.stats.Sources[d.Source]++
			if d.Reason != "selected" && d.Reason != "unassigned" && d.Reason != "same_as_default" {
				taskRouterState.stats.Fallbacks++
			}
			taskRouterState.Unlock()
		}
	}()
	if !cfg.LLMRouter.HasAssignments() {
		return nil
	}
	intent := taskRoutingIntent(*req, *run)
	if strings.TrimSpace(intent) == "" {
		d.Reason = "uncertain"
		return nil
	}
	decisionService := taskDecisionSnapshot(*run)
	key, sessionKey := taskRoutingCacheKeys(cfg, *req, *run, intent)
	key = sha256.Sum256(append(key[:], decisionService.Identity[:]...))
	sessionKey = sha256.Sum256(append(sessionKey[:], decisionService.Identity[:]...))
	c, hit, fromDecisions := taskRoutingCached(key, sessionKey, llm.IsTaskContinuation(intent))
	if run.TaskRoutingPreview {
		hit = false
	}
	if hit {
		d.Source = "cache"
	} else {
		c = llm.ClassifyTask(intent)
		d.Source = "rules"
		fromDecisions = false
		if d.PreviewChecks != nil {
			d.PreviewChecks.LocalRules = "checked"
		}
	}
	if c.Uncertain {
		d.Source, d.Reason = "default", "uncertain"
		d.HelperUseful = taskRoutingHelperUseful(cfg)
		d.DecisionsUseful = d.HelperUseful && decisionService.Available
		useDecisions := d.DecisionsUseful && run.TaskRoutingClassifier != "local" && run.TaskRoutingClassifier != "helper"
		useHelper := !useDecisions && d.HelperUseful && cfg.LLMRouter.HelperFallback && llm.IsHelperLLMAvailable(cfg) && run.TaskRoutingClassifier != "local" && run.TaskRoutingClassifier != "decisions"
		if (useDecisions || useHelper) && !run.BudgetTracker.IsBlocked("routing") {
			if release, limit, wait := reserveTaskRoutingHelper(key, run.SessionID, cfg.LLMRouter.HelperMaxCallsPerHour); limit == "" {
				defer release()
				if useDecisions {
					var reason string
					c, reason = classifyTaskWithDecisions(ctx, *run, decisionService, intent)
					if d.PreviewChecks != nil {
						d.PreviewChecks.Decisions = "checked"
						switch reason {
						case "decisions_timeout":
							d.PreviewChecks.Decisions = "timeout"
						case "decisions_changed":
							d.PreviewChecks.Decisions = "skipped"
						case "", "decisions_uncertain":
						default:
							d.PreviewChecks.Decisions = "failed"
						}
					}
					if reason == "" {
						d.Source = "decisions"
						fromDecisions = true
					} else {
						d.Reason = reason
					}
				} else {
					result, err := classifyTaskWithHelper(ctx, *run, intent)
					if err == nil {
						c = result
						d.Source = "helper"
						if d.PreviewChecks != nil {
							d.PreviewChecks.Helper = "checked"
						}
					} else {
						d.Reason = "helper_unavailable"
						if d.PreviewChecks != nil {
							d.PreviewChecks.Helper = "failed"
							if errors.Is(err, context.DeadlineExceeded) {
								d.PreviewChecks.Helper = "timeout"
							}
						}
					}
				}
			} else {
				d.Reason, d.RetryAfterSeconds = "helper_"+limit, wait
				if useDecisions {
					d.Reason = "decisions_" + limit
				}
			}
		} else if useDecisions || useHelper {
			d.Reason = "classification_budget"
		} else if run.TaskRoutingClassifier == "decisions" {
			d.Reason = "decisions_unavailable"
		}
	}
	if err := ctx.Err(); err != nil {
		return err
	}
	if fromDecisions && decisionService.Current != nil && !decisionService.Current() {
		d.Source, d.Reason = "default", "decisions_changed"
		return nil
	}
	d.Area = c.Area()
	if d.Area == "" {
		if !run.TaskRoutingPreview {
			taskRouterState.Lock()
			delete(taskRouterState.previous, sessionKey)
			taskRouterState.Unlock()
		}
		return nil
	}
	if !run.TaskRoutingPreview {
		taskRoutingRemember(key, sessionKey, c, fromDecisions)
	}
	p, reason := taskRoutingTarget(cfg, d.Area)
	d.Reason = reason
	if p == nil {
		return nil
	}
	view := llm.TaskProviderConfig(cfg, *p)
	caps := llm.ResolveProviderCapabilities(*p, llm.CapabilityFallback{})
	if run.TaskRoutingImageInput && (!caps.Known || !caps.Image) {
		d.Reason = "capability_mismatch"
		return nil
	}
	if cfg.LLM.UseNativeFunctions && (!caps.Known || !caps.ToolCalling) {
		d.Reason = "capability_mismatch"
		return nil
	}
	client := llm.NewTaskRouteClient(cfg, run.LLMClient, p)
	probe := *req
	probe.Model = p.Model
	if run.TaskRoutingImageInput {
		// Include pending uploads in both capability filtering and token preflight.
		// Actual bytes are prepared by the owning ingress after route acceptance.
		probe.Messages = append([]openai.ChatCompletionMessage{}, probe.Messages...)
		for i := len(probe.Messages) - 1; i >= 0; i-- {
			if probe.Messages[i].Role != "user" {
				continue
			}
			message := &probe.Messages[i]
			alreadyPrepared := false
			for _, part := range message.MultiContent {
				if part.Type == openai.ChatMessagePartTypeImageURL {
					alreadyPrepared = true
					break
				}
			}
			if alreadyPrepared {
				break
			}
			parts := append([]openai.ChatMessagePart{}, message.MultiContent...)
			if message.Content != "" {
				parts = append(parts, openai.ChatMessagePart{Type: openai.ChatMessagePartTypeText, Text: message.Content})
				message.Content = ""
			}
			message.MultiContent = append(parts, openai.ChatMessagePart{Type: openai.ChatMessagePartTypeImageURL, ImageURL: &openai.ChatMessageImageURL{URL: "data:image/jpeg;base64,"}})
			break
		}
	}
	probe.Tools = minimumBudgetToolSchemas(*run, probe, VoiceOutputSuppressed(ctx))
	routes := client.CandidateRoutes(probe)
	if len(routes) == 0 || routes[0].ProviderID != p.ID || routes[0].Model != p.Model {
		d.Reason = "capability_mismatch"
		return nil
	}
	prepared := *run
	prepared.Config = view
	prepared.LLMClient = client
	budget, budgetErr := newRequestBudgetWithLimits(prepared.Config, prepared.LLMClient, probe, llm.ResolveModelLimitsCached)
	if budgetErr == nil {
		budgetErr = budget.validateMinimum(probe.Messages, probe.Tools, newTokenCountCache(128))
	}
	if budgetErr != nil {
		if ctx.Err() != nil {
			return ctx.Err()
		}
		d.Reason = "context_limit"
		return nil
	}
	if fromDecisions && decisionService.Current != nil && !decisionService.Current() {
		d.Area, d.Source, d.Reason = "", "default", "decisions_changed"
		return nil
	}
	run.Config, run.LLMClient = view, client
	req.Model = p.Model
	d.Provider, d.Model = p.ID, p.Model
	return nil
}

func publishTaskRouting(run RunConfig, broker FeedbackBroker) {
	if broker == nil || run.Config == nil {
		return
	}
	d := TaskRoutingDecision{TurnID: "capabilities:" + run.DiscoveryRunID, SessionID: run.SessionID, Source: "default", Reason: "unassigned", Provider: run.Config.LLM.Provider, Model: run.Config.LLM.Model}
	if run.TaskRouting != nil {
		d = *run.TaskRouting
	}
	if client, ok := run.LLMClient.(activeTaskRouteProvider); ok {
		route := client.ActiveRoute()
		d.ActualProvider, d.ActualModel = route.ProviderID, route.Model
		if d.ActualProvider != d.Provider || d.ActualModel != d.Model {
			d.Reason = "provider_failover"
		}
	}
	caps := llm.ResolveConfigProviderCapabilities(run.Config)
	for _, provider := range run.Config.Providers {
		if provider.ID == d.ActualProvider {
			provider.Model = d.ActualModel
			caps = llm.ResolveProviderCapabilities(provider, llm.CapabilityFallback{})
			break
		}
	}
	d.ToolCallingUnavailable = !caps.ToolCalling
	if run.TaskRouting == nil && !d.ToolCallingUnavailable {
		return
	}
	if typed, ok := broker.(TypedFeedbackBroker); ok {
		typed.SendTyped("llm_route", d)
		return
	}
	// Ordinary messaging channels must not receive diagnostic prose.
	if run.MessageSource == "web_chat" {
		data, _ := json.Marshal(d)
		broker.Send("llm_route", string(data))
	}
}

func finishTaskRouting(run RunConfig, broker FeedbackBroker) {
	publishTaskRouting(run, broker)
	if run.TaskRouting == nil || run.TaskRoutingPreview {
		return
	}
	if client, ok := run.LLMClient.(activeTaskRouteProvider); ok {
		actual := client.ActiveRoute()
		if actual.ProviderID != run.TaskRouting.Provider || actual.Model != run.TaskRouting.Model {
			taskRouterState.Lock()
			taskRouterState.stats.Fallbacks++
			taskRouterState.Unlock()
		}
	}
}
