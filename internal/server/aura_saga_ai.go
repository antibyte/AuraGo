package server

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"time"

	"github.com/sashabaranov/go-openai"

	"aurago/internal/aurasaga"
	"aurago/internal/budget"
	"aurago/internal/config"
	"aurago/internal/llm"
	"aurago/internal/prompts"
	"aurago/internal/security"
)

const (
	// auraSagaBudgetCategory is the budget category of the three AI endpoints.
	auraSagaBudgetCategory = "aura_saga"
	auraSagaSchemaName     = "aura_saga_answer"
	// auraSagaMaxAnswerBytes bounds the answer content a call accepts.
	auraSagaMaxAnswerBytes = 1 << 20

	auraSagaWindowBody = 64 << 10
	auraSagaTalkBody   = 96 << 10
	auraSagaIntentBody = 32 << 10

	auraSagaWindowDeadline = 45 * time.Second
	auraSagaTalkDeadline   = 12 * time.Second
	auraSagaIntentDeadline = 8 * time.Second

	auraSagaMaxTurns    = 8
	auraSagaMaxTurnText = 1280
	auraSagaMaxText     = 300
	auraSagaMaxCommands = 48
	auraSagaMaxCommand  = 120
)

var (
	errAuraSagaNoModel = errors.New("no usable model")
	// Errors for which no request reached the provider: the counter unit is given back.
	errAuraSagaWithheld = errors.New("the prompt was withheld by the security scan")
	errAuraSagaBudget   = errors.New("the AI budget is used up")
	errAuraSagaContext  = errors.New("the prompt exceeds the model context")
	// Errors after the provider answered.
	errAuraSagaCut = errors.New("the answer was cut off at the token limit")
	errAuraSagaBad = errors.New("the model returned no usable answer")
)

// auraSagaRoute is the model route of one call.
type auraSagaRoute struct {
	client      llm.ChatClient
	model       string
	structured  bool
	limits      llm.ModelLimits
	credentials []string
	release     func()
}

// auraSagaRouteConfig is the one function that decides the model route; meta, GET ai/model and the handlers
// all ask it.
//
//   - A named provider that passes the checks gets its own client without failover (its model, or
//     aura_saga.ai.model).
//   - A named provider that is gone or fails them does not end in an error: the main route is used and
//     fallback is true (its model name is dropped with it).
//   - No provider and a model: the main provider with that model, own client, no failover.
//   - Neither: the main route with AuraGo's client and its failover.
//
// No model at the end, or no client, is errAuraSagaNoModel.
func (s *Server) auraSagaRouteConfig(cfg *config.Config) (gcfg *config.Config, ownClient, fallback bool, err error) {
	if cfg == nil {
		return nil, false, false, errAuraSagaNoModel
	}
	providerID := strings.TrimSpace(cfg.AuraSaga.AI.Provider)
	modelID := strings.TrimSpace(cfg.AuraSaga.AI.Model)
	if providerID != "" {
		if found := cfg.FindProvider(providerID); found != nil {
			entry := *found
			if modelID != "" {
				entry.Model = modelID
			}
			if ok, _ := flowChatProviderEntryOK(&entry); ok && !entry.HasMaskedCredentials() &&
				!(entry.AuthType == "oauth2" && entry.RuntimeAPIKey() == "") {
				gcfg, ownClient = llm.TaskProviderConfig(cfg, entry), true
			}
		}
		if gcfg == nil {
			fallback, modelID = true, ""
		}
	}
	if gcfg == nil {
		gcfg = cfg.Clone()
		if modelID != "" {
			gcfg.LLM.Model = modelID
			ownClient = true
		}
	}
	if strings.TrimSpace(gcfg.LLM.Model) == "" {
		return nil, false, fallback, errAuraSagaNoModel
	}
	if !ownClient && s.LLMClient == nil && s.auraSagaLLMOverride == nil {
		return nil, false, fallback, errAuraSagaNoModel
	}
	return gcfg, ownClient, fallback, nil
}

// auraSagaBuildRoute builds the client and capabilities of one call (as chibiGeneratorRoute does). The caller
// must call release when the call is over.
func (s *Server) auraSagaBuildRoute(cfg *config.Config) (*auraSagaRoute, error) {
	gcfg, ownClient, _, err := s.auraSagaRouteConfig(cfg)
	if err != nil {
		return nil, err
	}
	applyGameMakerStreamIdle(gcfg)
	var client llm.ChatClient
	switch {
	case s.auraSagaLLMOverride != nil:
		client = s.auraSagaLLMOverride
	case ownClient:
		// The global failover client overwrites request.Model with its system route.
		gcfg.FallbackLLM.Enabled = false
		client = llm.WrapOpenAIClient(llm.NewClientFromProviderWithConfig(gcfg, gcfg.LLM.ProviderType, gcfg.LLM.BaseURL, gcfg.LLM.APIKey, gcfg.LLM.AccountID, gcfg.LLM.GatewayID))
	default:
		client = s.LLMClient
	}
	if client == nil {
		return nil, errAuraSagaNoModel
	}
	keys := []string{gcfg.LLM.APIKey}
	if !ownClient {
		keys = append(keys, gcfg.FallbackLLM.APIKey) // the main client can fail over
	}
	for _, k := range keys {
		registerStaticLLMSecret(k)
	}
	registerStaticLLMSecret(gcfg.AIGateway.Token)
	return &auraSagaRoute{client: client, model: gcfg.LLM.Model, structured: llm.ResolveConfigProviderCapabilities(gcfg).StructuredOutputs,
		limits: gameMakerRouteLimits(gcfg), credentials: keys, release: flowCredentialScope(append(append([]string{}, keys...), gcfg.AIGateway.Token)...)}, nil
}

// auraSagaComplete makes one call: the injection scan of both prompt texts, one strict json_schema request (with
// one json_object retry when the provider refuses the format) and a bounded, normalized answer. The errors that
// mean that no request reached the provider are errAuraSagaWithheld, errAuraSagaBudget and errAuraSagaContext.
func (s *Server) auraSagaComplete(ctx context.Context, rt *auraSagaRoute, p aurasaga.Prompt) (string, error) {
	guardian := flowPromptGuardian
	if s.Guardian != nil {
		guardian = s.Guardian
	}
	for _, text := range []string{p.System, p.User} {
		scan, withhold := security.GateScanComposedPrompt(guardian, text)
		if withhold {
			if s.Logger != nil {
				s.Logger.Warn("[AuraSaga] Prompt withheld by the injection scan", "threat", scan.Level.String(), "patterns", scan.Patterns, "incomplete", scan.Incomplete)
			}
			return "", errAuraSagaWithheld
		}
	}

	request := openai.ChatCompletionRequest{Model: rt.model, Temperature: p.Temperature, MaxTokens: flowAIMaxTokensFor(p.MaxTokens, rt.limits),
		Messages: []openai.ChatCompletionMessage{
			{Role: openai.ChatMessageRoleSystem, Content: p.System},
			{Role: openai.ChatMessageRoleUser, Content: p.User},
		}}
	if rt.structured && p.Schema != nil {
		if data, err := json.Marshal(p.Schema); err == nil {
			request.ResponseFormat = &openai.ChatCompletionResponseFormat{Type: openai.ChatCompletionResponseFormatTypeJSONSchema,
				JSONSchema: &openai.ChatCompletionResponseFormatJSONSchema{Name: auraSagaSchemaName, Schema: json.RawMessage(data), Strict: true}}
		}
	}
	// go-openai refuses max_tokens and a temperature other than 1 for the o1, o3, o4 and gpt-5 families.
	if errors.Is(openai.NewReasoningValidator().Validate(request), openai.ErrReasoningModelMaxTokensDeprecated) {
		request.MaxTokens, request.MaxCompletionTokens, request.Temperature = 0, request.MaxTokens, 0
	}

	ctx = budget.WithTracking(ctx, s.BudgetTracker, auraSagaBudgetCategory)
	limit := max(request.MaxTokens, request.MaxCompletionTokens)
	resp, err := budget.CompleteChat(ctx, rt.client, request, rt.limits.Route, auraSagaBudgetCategory, limit, prompts.CountTokensForModelContext)
	if err != nil && ctx.Err() == nil && flowAIFormatRejected(request, err) {
		request.ResponseFormat = llm.JSONResponseFormat(true)
		resp, err = budget.CompleteChat(ctx, rt.client, request, rt.limits.Route, auraSagaBudgetCategory, limit, prompts.CountTokensForModelContext)
	}
	switch {
	case err == nil:
	case ctx.Err() != nil:
		return "", ctx.Err()
	case errors.Is(err, budget.ErrCompletionBudgetBlocked):
		return "", errAuraSagaBudget
	case errors.Is(err, budget.ErrCompletionBudgetUnavailable):
		return "", errAuraSagaContext
	default:
		return "", flowScrubbedError("the AI request failed: ", err, rt.credentials...)
	}
	if len(resp.Choices) == 0 {
		return "", errAuraSagaBad
	}
	choice := resp.Choices[0]
	if strings.EqualFold(strings.TrimSpace(string(choice.FinishReason)), string(openai.FinishReasonLength)) {
		return "", errAuraSagaCut
	}
	if len(choice.Message.Content) > auraSagaMaxAnswerBytes {
		return "", errAuraSagaBad
	}
	text := strings.TrimSpace(security.StripThinkingTags(choice.Message.Content))
	out, err := llm.NormalizeJSONContent(text)
	if err != nil || strings.TrimSpace(out) == "" {
		return "", errAuraSagaBad
	}
	return out, nil
}

// auraSagaCall is the state of one AI request: the answer, and the one info line written when it ends.
type auraSagaCall struct {
	s        *Server
	w        http.ResponseWriter
	endpoint string
	story    string
	locale   string
	code     string
	armed    bool // the caller passed authorisation, so the call is logged
	start    time.Time
}

func (s *Server) newAuraSagaCall(w http.ResponseWriter, endpoint string) *auraSagaCall {
	return &auraSagaCall{s: s, w: w, endpoint: endpoint, code: "invalid_request", start: time.Now()}
}

// fail answers with the error document and records the code for the log line.
func (c *auraSagaCall) fail(status int, code, message string) {
	c.code = code
	writeAuraSagaError(c.w, status, code, message)
}

// done logs one info line: endpoint, story, locale, duration and outcome code. No text.
func (c *auraSagaCall) done() {
	if !c.armed || c.s.Logger == nil {
		return
	}
	c.s.Logger.Info("[AuraSaga] AI call", "endpoint", c.endpoint, "story", c.story, "locale", c.locale,
		"duration_ms", time.Since(c.start).Milliseconds(), "code", c.code)
}

// begin runs the checks every AI handler starts with, in the order of the contract: authorisation, decode,
// ai.enabled, the story and its version. dst is the request type; header reads its story, v and locale.
func (c *auraSagaCall) begin(r *http.Request, dst any, limit int64, header func() (story string, v int, locale string)) (*config.Config, *auraSagaRuntime, *aurasaga.Story, bool) {
	if !auraSagaMethod(c.w, r, http.MethodPost) {
		return nil, nil, nil, false
	}
	cfg, ok := auraSagaAuthorize(c.s, c.w, r, desktopScopeWrite, desktopRead)
	if !ok {
		return nil, nil, nil, false
	}
	c.armed = true
	if !auraSagaDecode(c.w, r, dst, limit) {
		return nil, nil, nil, false
	}
	if !cfg.AuraSaga.AI.Enabled || cfg.AuraSaga.AI.MaxCallsPerDay <= 0 {
		c.fail(http.StatusForbidden, "ai_off", "The AI storyteller is switched off.")
		return nil, nil, nil, false
	}
	rt, ok := c.s.auraSagaRuntimeOrError(c.w)
	if !ok {
		c.code = "not_configured"
		return nil, nil, nil, false
	}
	id, v, locale := header()
	story, ok := auraSagaStory(c.w, rt, id, v, locale)
	if !ok {
		c.code = "invalid_request"
		return nil, nil, nil, false
	}
	c.story, c.locale = story.ID, locale
	return cfg, rt, story, true
}

// table loads the story text of the request's locale.
func (c *auraSagaCall) table(rt *auraSagaRuntime, story *aurasaga.Story) (*aurasaga.Table, bool) {
	t, err := rt.loader.Text(story.ID, c.locale)
	if err != nil {
		c.fail(http.StatusNotFound, "unknown_story", "The story text is not available.")
		return nil, false
	}
	return t, true
}

// promptError answers the error of a prompt function. ref is the code for an unknown reference.
func (c *auraSagaCall) promptError(err error, refCode string) {
	switch {
	case errors.Is(err, aurasaga.ErrPromptTooLarge):
		c.fail(http.StatusInternalServerError, "pack_too_large", "The prompt is larger than the ceiling.")
	case errors.Is(err, aurasaga.ErrWithheld):
		c.fail(http.StatusUnprocessableEntity, "withheld", "The text was withheld.")
	case errors.Is(err, aurasaga.ErrUnknownRef) && refCode != "":
		c.fail(http.StatusNotFound, refCode, "The reference is not known.")
	default:
		c.fail(http.StatusBadRequest, "invalid_request", "The request is not valid.")
	}
}

// freeText checks a free text of the request before any slot or counter is taken.
func (c *auraSagaCall) freeText(text string, max int) bool {
	if _, err := aurasaga.CleanFreeText(text, max); err != nil {
		c.promptError(err, "")
		return false
	}
	return true
}

// invoke runs the rest of the order: the budget tracker, a slot, the daily counter, the route, the prompt, the
// scan and the call. It returns the model's JSON text, or false after answering. One counter unit is reserved
// before the call and given back only when no request reached the provider.
func (c *auraSagaCall) invoke(r *http.Request, cfg *config.Config, rt *auraSagaRuntime, slots chan struct{}, deadline time.Duration,
	refCode string, build func() (aurasaga.Prompt, error)) (string, bool) {
	s := c.s
	if s.BudgetTracker != nil && s.BudgetTracker.IsBlocked(auraSagaBudgetCategory) {
		c.fail(http.StatusTooManyRequests, "budget", "The AI budget is used up.")
		return "", false
	}
	releaseSlot, ok := auraSagaTakeSlot(slots)
	if !ok {
		c.fail(http.StatusTooManyRequests, "busy", "The storyteller is busy.")
		return "", false
	}
	defer releaseSlot()
	if !rt.usage.Reserve(aurasaga.UsageCalls, 1, cfg.AuraSaga.AI.MaxCallsPerDay) {
		c.fail(http.StatusTooManyRequests, "daily_limit", "The daily limit of model calls is used up.")
		return "", false
	}
	reached := false
	defer func() {
		if !reached {
			rt.usage.Release(aurasaga.UsageCalls, 1)
		}
	}()
	route, err := s.auraSagaBuildRoute(cfg)
	if err != nil {
		c.fail(http.StatusServiceUnavailable, "no_model", "No language model is available.")
		return "", false
	}
	defer route.release()
	prompt, err := build()
	if err != nil {
		c.promptError(err, refCode)
		return "", false
	}
	ctx, cancel := context.WithTimeout(r.Context(), deadline)
	defer cancel()
	raw, err := s.auraSagaComplete(ctx, route, prompt)
	switch {
	case err == nil:
		reached = true
		return raw, true
	case errors.Is(err, errAuraSagaWithheld):
		c.fail(http.StatusUnprocessableEntity, "withheld", "The security scan refused the text.")
	case errors.Is(err, errAuraSagaBudget):
		c.fail(http.StatusTooManyRequests, "budget", "The AI budget is used up.")
	case errors.Is(err, errAuraSagaContext):
		c.fail(http.StatusInternalServerError, "pack_too_large", "The prompt is too long for the model.")
	case errors.Is(err, errAuraSagaCut), errors.Is(err, errAuraSagaBad):
		reached = true
		c.fail(http.StatusBadGateway, "invalid", "The model gave no usable answer.")
	default:
		reached = true
		c.fail(http.StatusBadGateway, "provider", "The model request failed.")
	}
	return "", false
}

// auraSagaTurn is one turn of a conversation in a talk request.
type auraSagaTurn struct {
	Who  string `json:"who"`
	Text string `json:"text"`
}

type auraSagaWindowRequest struct {
	Story    string          `json:"story"`
	V        int             `json:"v"`
	Locale   string          `json:"locale"`
	Window   string          `json:"window"`
	Instance int             `json:"instance"`
	Digest   json.RawMessage `json:"digest"`
}

// handleAuraSagaWindow answers POST ai/window.
func handleAuraSagaWindow(s *Server, w http.ResponseWriter, r *http.Request) {
	c := s.newAuraSagaCall(w, "window")
	defer c.done()
	var req auraSagaWindowRequest
	cfg, rt, story, ok := c.begin(r, &req, auraSagaWindowBody, func() (string, int, string) { return req.Story, req.V, req.Locale })
	if !ok {
		return
	}
	win, found := story.Windows[req.Window]
	if !found {
		c.fail(http.StatusNotFound, "unknown_window", "This window is not known.")
		return
	}
	if req.Instance < 1 || req.Instance > win.Instances {
		c.fail(http.StatusBadRequest, "invalid_request", "The instance is out of range.")
		return
	}
	digest, err := aurasaga.ParseDigest(req.Digest, story)
	if err != nil {
		c.fail(http.StatusBadRequest, "invalid_request", "The digest is not valid.")
		return
	}
	table, ok := c.table(rt, story)
	if !ok {
		return
	}
	raw, ok := c.invoke(r, cfg, rt, rt.windowSlots, auraSagaWindowDeadline, "unknown_window", func() (aurasaga.Prompt, error) {
		return aurasaga.WindowPrompt(story, table, req.Locale, req.Window, req.Instance, digest)
	})
	if !ok {
		return
	}
	ans, err := aurasaga.CheckWindow(story, table, req.Window, req.Locale, []byte(raw))
	if err != nil {
		c.fail(http.StatusBadGateway, "invalid", "The model gave no usable answer.")
		return
	}
	ans.ID = rt.texts.Put(story.ID, req.Locale, ans.Paragraphs)
	c.code = "ok"
	writeAuraSagaJSON(w, http.StatusOK, ans)
}

type auraSagaTalkRequest struct {
	Story   string          `json:"story"`
	V       int             `json:"v"`
	Locale  string          `json:"locale"`
	Person  string          `json:"person"`
	Text    string          `json:"text"`
	History []auraSagaTurn  `json:"history"`
	Digest  json.RawMessage `json:"digest"`
}

// handleAuraSagaTalk answers POST ai/talk.
func handleAuraSagaTalk(s *Server, w http.ResponseWriter, r *http.Request) {
	c := s.newAuraSagaCall(w, "talk")
	defer c.done()
	var req auraSagaTalkRequest
	cfg, rt, story, ok := c.begin(r, &req, auraSagaTalkBody, func() (string, int, string) { return req.Story, req.V, req.Locale })
	if !ok {
		return
	}
	if person, found := story.People[req.Person]; !found || person.AI == "" {
		c.fail(http.StatusNotFound, "unknown_person", "This person cannot talk.")
		return
	}
	if len(req.History) > auraSagaMaxTurns {
		c.fail(http.StatusBadRequest, "invalid_request", "The history is too long.")
		return
	}
	if !c.freeText(req.Text, auraSagaMaxText) {
		return
	}
	history := make([]aurasaga.Turn, 0, len(req.History))
	for _, t := range req.History {
		if t.Who != "you" && t.Who != "them" {
			c.fail(http.StatusBadRequest, "invalid_request", "The history is not valid.")
			return
		}
		if !c.freeText(t.Text, auraSagaMaxTurnText) {
			return
		}
		history = append(history, aurasaga.Turn{Who: t.Who, Text: t.Text})
	}
	digest, err := aurasaga.ParseDigest(req.Digest, story)
	if err != nil {
		c.fail(http.StatusBadRequest, "invalid_request", "The digest is not valid.")
		return
	}
	table, ok := c.table(rt, story)
	if !ok {
		return
	}
	raw, ok := c.invoke(r, cfg, rt, rt.talkSlots, auraSagaTalkDeadline, "unknown_person", func() (aurasaga.Prompt, error) {
		return aurasaga.TalkPrompt(story, table, req.Locale, req.Person, req.Text, history, digest)
	})
	if !ok {
		return
	}
	ans, err := aurasaga.CheckTalk(story, req.Person, req.Locale, []byte(raw))
	if err != nil {
		c.fail(http.StatusBadGateway, "invalid", "The model gave no usable answer.")
		return
	}
	ans.ID = rt.texts.Put(story.ID, req.Locale, []string{ans.Reply})
	c.code = "ok"
	writeAuraSagaJSON(w, http.StatusOK, ans)
}

type auraSagaIntentRequest struct {
	Story    string   `json:"story"`
	V        int      `json:"v"`
	Locale   string   `json:"locale"`
	Text     string   `json:"text"`
	Commands []string `json:"commands"`
}

// handleAuraSagaIntent answers POST ai/intent. The prompt holds the numbered sentences and no command id.
func handleAuraSagaIntent(s *Server, w http.ResponseWriter, r *http.Request) {
	c := s.newAuraSagaCall(w, "intent")
	defer c.done()
	var req auraSagaIntentRequest
	cfg, rt, _, ok := c.begin(r, &req, auraSagaIntentBody, func() (string, int, string) { return req.Story, req.V, req.Locale })
	if !ok {
		return
	}
	if len(req.Commands) < 1 || len(req.Commands) > auraSagaMaxCommands {
		c.fail(http.StatusBadRequest, "invalid_request", "The number of commands is not valid.")
		return
	}
	if !c.freeText(req.Text, auraSagaMaxText) {
		return
	}
	for _, cmd := range req.Commands {
		if !c.freeText(cmd, auraSagaMaxCommand) {
			return
		}
	}
	raw, ok := c.invoke(r, cfg, rt, rt.talkSlots, auraSagaIntentDeadline, "", func() (aurasaga.Prompt, error) {
		return aurasaga.IntentPrompt(req.Locale, req.Text, req.Commands)
	})
	if !ok {
		return
	}
	choice, err := aurasaga.CheckIntent([]byte(raw), len(req.Commands))
	if err != nil {
		c.fail(http.StatusBadGateway, "invalid", "The model gave no usable answer.")
		return
	}
	c.code = "ok"
	writeAuraSagaJSON(w, http.StatusOK, map[string]int{"choice": choice})
}
