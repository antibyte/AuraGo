package server

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"slices"
	"strings"
	"time"

	"github.com/sashabaranov/go-openai"

	"aurago/internal/beyond"
	"aurago/internal/beyond/robinson"
	"aurago/internal/budget"
	"aurago/internal/config"
	"aurago/internal/llm"
	"aurago/internal/prompts"
	"aurago/internal/security"
)

const (
	// beyondBudgetCategory is the budget category of both experiments.
	beyondBudgetCategory = "beyond"
	beyondSchemaName     = "beyond_turn"
	// beyondMaxAnswerBytes bounds the answer content a call accepts.
	beyondMaxAnswerBytes = 1 << 20

	beyondStuhkreisTemperature float32 = 0.85
	beyondRobinsonTemperature  float32 = 0.7
	// beyondStuhkreisTokens is the output budget of one contribution. A model that thinks pays its reasoning
	// from the same budget, so it has to hold more than the answer itself.
	beyondStuhkreisTokens = 1200
	// beyondStuhkreisRetryTokens is the budget of the retry after an answer that was cut off or unusable.
	beyondStuhkreisRetryTokens = 2400
	beyondRobinsonTokens       = 600
)

var (
	errBeyondNoModel  = errors.New("no usable model")
	errBeyondWithheld = errors.New("the prompt was withheld by the security scan")
	errBeyondBudget   = errors.New("the AI budget is used up")
	errBeyondContext  = errors.New("the prompt exceeds the model context")
	// Errors after the provider answered.
	errBeyondCut = errors.New("the answer was cut off at the token limit")
	errBeyondBad = errors.New("the model returned no usable answer")
)

// beyondRoute is the model route of one call.
type beyondRoute struct {
	client      llm.ChatClient
	model       string
	structured  bool
	tools       bool
	limits      llm.ModelLimits
	credentials []string
	release     func()
}

// beyondRouteConfig is the one function that decides the model route; meta, GET model and the run loops all
// ask it.
//
//   - A named provider that passes the checks gets its own client without failover (its model, or beyond.model).
//   - A named provider that is gone or fails them does not end in an error: the main route is used and fallback
//     is true (its model name is dropped with it).
//   - No provider and a model: the main provider with that model, own client, no failover.
//   - Neither: the main route with AuraGo's client and its failover.
//
// No model at the end, or no client, is errBeyondNoModel.
func (s *Server) beyondRouteConfig(cfg *config.Config) (gcfg *config.Config, ownClient, fallback bool, err error) {
	if cfg == nil {
		return nil, false, false, errBeyondNoModel
	}
	providerID := strings.TrimSpace(cfg.Beyond.Provider)
	modelID := strings.TrimSpace(cfg.Beyond.Model)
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
		return nil, false, fallback, errBeyondNoModel
	}
	if !ownClient && s.LLMClient == nil && beyondLLMOverride == nil {
		return nil, false, fallback, errBeyondNoModel
	}
	return gcfg, ownClient, fallback, nil
}

// beyondBuildRoute builds the client and the capabilities of one call. The caller must call release when the
// call is over.
func (s *Server) beyondBuildRoute(cfg *config.Config) (*beyondRoute, error) {
	gcfg, ownClient, _, err := s.beyondRouteConfig(cfg)
	if err != nil {
		return nil, err
	}
	applyGameMakerStreamIdle(gcfg)
	var client llm.ChatClient
	switch {
	case beyondLLMOverride != nil:
		client = beyondLLMOverride
	case ownClient:
		// The global failover client overwrites request.Model with its system route.
		gcfg.FallbackLLM.Enabled = false
		client = llm.WrapOpenAIClient(llm.NewClientFromProviderWithConfig(gcfg, gcfg.LLM.ProviderType, gcfg.LLM.BaseURL, gcfg.LLM.APIKey, gcfg.LLM.AccountID, gcfg.LLM.GatewayID))
	default:
		client = s.LLMClient
	}
	if client == nil {
		return nil, errBeyondNoModel
	}
	keys := []string{gcfg.LLM.APIKey}
	if !ownClient {
		keys = append(keys, gcfg.FallbackLLM.APIKey) // the main client can fail over
	}
	for _, k := range keys {
		registerStaticLLMSecret(k)
	}
	registerStaticLLMSecret(gcfg.AIGateway.Token)
	caps := llm.ResolveConfigProviderCapabilities(gcfg)
	return &beyondRoute{
		client: client, model: gcfg.LLM.Model, structured: caps.StructuredOutputs,
		tools:       caps.ToolCalling || beyondLLMOverride != nil,
		limits:      gameMakerRouteLimits(gcfg),
		credentials: keys,
		release:     flowCredentialScope(append(append([]string{}, keys...), gcfg.AIGateway.Token)...),
	}, nil
}

// beyondScan runs the injection scan over both prompt texts; a withheld text never reaches the provider.
func (s *Server) beyondScan(system, user string) error {
	guardian := flowPromptGuardian
	if s.Guardian != nil {
		guardian = s.Guardian
	}
	for _, text := range []string{system, user} {
		scan, withhold := security.GateScanComposedPrompt(guardian, text)
		if withhold {
			if s.Logger != nil {
				s.Logger.Warn("[Beyond] Prompt withheld by the injection scan", "threat", scan.Level.String(), "patterns", scan.Patterns, "incomplete", scan.Incomplete)
			}
			return errBeyondWithheld
		}
	}
	return nil
}

// beyondSend makes one bounded call with budget tracking. A provider that refuses the strict schema gets one
// retry with json_object.
func (s *Server) beyondSend(ctx context.Context, rt *beyondRoute, request openai.ChatCompletionRequest) (openai.ChatCompletionResponse, error) {
	ctx = budget.WithTracking(ctx, s.BudgetTracker, beyondBudgetCategory)
	limit := max(request.MaxTokens, request.MaxCompletionTokens)
	resp, err := budget.CompleteChat(ctx, rt.client, request, rt.limits.Route, beyondBudgetCategory, limit, prompts.CountTokensForModelContext)
	if err != nil && ctx.Err() == nil && request.ResponseFormat != nil &&
		request.ResponseFormat.Type == openai.ChatCompletionResponseFormatTypeJSONSchema && flowAIFormatRejected(request, err) {
		request.ResponseFormat = llm.JSONResponseFormat(true)
		resp, err = budget.CompleteChat(ctx, rt.client, request, rt.limits.Route, beyondBudgetCategory, limit, prompts.CountTokensForModelContext)
	}
	switch {
	case err == nil:
	case ctx.Err() != nil:
		return openai.ChatCompletionResponse{}, ctx.Err()
	case errors.Is(err, budget.ErrCompletionBudgetBlocked):
		return openai.ChatCompletionResponse{}, errBeyondBudget
	case errors.Is(err, budget.ErrCompletionBudgetUnavailable):
		return openai.ChatCompletionResponse{}, errBeyondContext
	default:
		return openai.ChatCompletionResponse{}, flowScrubbedError("the AI request failed: ", err, rt.credentials...)
	}
	return resp, nil
}

// beyondReasoningRequest moves max_tokens and temperature to the fields the reasoning models accept.
func beyondReasoningRequest(request *openai.ChatCompletionRequest) {
	if errors.Is(openai.NewReasoningValidator().Validate(*request), openai.ErrReasoningModelMaxTokensDeprecated) {
		request.MaxTokens, request.MaxCompletionTokens, request.Temperature = 0, request.MaxTokens, 0
	}
}

// beyondCompleteJSON makes one call that must answer with a JSON object. A schema asks for strict structured
// outputs; without one the request asks for json_object.
func (s *Server) beyondCompleteJSON(ctx context.Context, rt *beyondRoute, system, user string, schema map[string]any, temperature float32, maxTokens int) (string, error) {
	if err := s.beyondScan(system, user); err != nil {
		return "", err
	}
	request := openai.ChatCompletionRequest{
		Model: rt.model, Temperature: temperature, MaxTokens: flowAIMaxTokensFor(maxTokens, rt.limits),
		Messages: []openai.ChatCompletionMessage{
			{Role: openai.ChatMessageRoleSystem, Content: system},
			{Role: openai.ChatMessageRoleUser, Content: user},
		},
	}
	if schema != nil && rt.structured {
		if data, err := json.Marshal(schema); err == nil {
			request.ResponseFormat = &openai.ChatCompletionResponseFormat{
				Type:       openai.ChatCompletionResponseFormatTypeJSONSchema,
				JSONSchema: &openai.ChatCompletionResponseFormatJSONSchema{Name: beyondSchemaName, Schema: json.RawMessage(data), Strict: true},
			}
		}
	} else {
		request.ResponseFormat = llm.JSONResponseFormat(true)
	}
	beyondReasoningRequest(&request)
	resp, err := s.beyondSend(ctx, rt, request)
	if err != nil {
		return "", err
	}
	if len(resp.Choices) == 0 {
		return "", errBeyondBad
	}
	choice := resp.Choices[0]
	if strings.EqualFold(strings.TrimSpace(string(choice.FinishReason)), string(openai.FinishReasonLength)) {
		return "", errBeyondCut
	}
	if len(choice.Message.Content) > beyondMaxAnswerBytes {
		return "", errBeyondBad
	}
	text := strings.TrimSpace(security.StripThinkingTags(choice.Message.Content))
	out, err := llm.NormalizeJSONContent(text)
	if err != nil || strings.TrimSpace(out) == "" {
		return "", errBeyondBad
	}
	return out, nil
}

// beyondToolDefinitions returns the world tools of the Robinson agent as function tools. They are the only
// tools a run can call; AuraGo's own tools are not reachable from here.
var beyondToolDefinitions = func() []openai.Tool {
	schemas := robinson.ToolSchemas()
	out := make([]openai.Tool, 0, len(schemas))
	for _, sc := range schemas {
		out = append(out, openai.Tool{Type: openai.ToolTypeFunction, Function: &openai.FunctionDefinition{
			Name: sc.Name, Description: sc.Description, Parameters: sc.Parameters,
		}})
	}
	return out
}()

// beyondCompleteTools makes one call with the world tools and returns the visible text and the tool calls.
func (s *Server) beyondCompleteTools(ctx context.Context, rt *beyondRoute, system, user string) (string, []openai.ToolCall, error) {
	if err := s.beyondScan(system, user); err != nil {
		return "", nil, err
	}
	request := openai.ChatCompletionRequest{
		Model: rt.model, Temperature: beyondRobinsonTemperature, MaxTokens: flowAIMaxTokensFor(beyondRobinsonTokens, rt.limits),
		Messages: []openai.ChatCompletionMessage{
			{Role: openai.ChatMessageRoleSystem, Content: system},
			{Role: openai.ChatMessageRoleUser, Content: user},
		},
		Tools:             beyondToolDefinitions,
		ToolChoice:        "auto",
		ParallelToolCalls: false,
	}
	beyondReasoningRequest(&request)
	resp, err := s.beyondSend(ctx, rt, request)
	if err != nil {
		return "", nil, err
	}
	if len(resp.Choices) == 0 {
		return "", nil, errBeyondBad
	}
	message := resp.Choices[0].Message
	if len(message.Content) > beyondMaxAnswerBytes {
		return "", nil, errBeyondBad
	}
	return strings.TrimSpace(security.StripThinkingTags(message.Content)), message.ToolCalls, nil
}

// beyondCallMeta is what one model call is logged with: identifiers and numbers only. Attempt and tokens are
// zero for a loop that does not retry and does not name a budget; tokens is the answer budget the loop asked
// for, which the route can still clamp.
type beyondCallMeta struct {
	run     string
	kind    beyond.Kind
	step    int
	attempt int
	tokens  int
}

// beyondCall runs one model call with the accounting of the plan: the budget, one of the slots, one unit of the
// daily counter and the route. It returns the reason a run has to end when the call did not succeed, and the
// error for the log; an empty reason means success. The reason is precise (`withheld`, `context`, `cut`,
// `unusable`, …) and is what the log line names as its code. A counter unit is reserved before the call and given
// back only when no request reached the provider.
func (s *Server) beyondCall(ctx context.Context, rt *beyondRuntime, cfg *config.Config, meta beyondCallMeta, call func(context.Context, *beyondRoute) error) (string, error) {
	start := time.Now()
	code := "ok"
	defer func() {
		if s.Logger == nil {
			return
		}
		args := []any{"run", meta.run, "kind", string(meta.kind), "step", meta.step, "code", code, "duration_ms", time.Since(start).Milliseconds()}
		if meta.attempt > 0 {
			args = append(args, "attempt", meta.attempt, "tokens", meta.tokens)
		}
		s.Logger.Info("[Beyond] model call", args...)
	}()
	if s.BudgetTracker != nil && s.BudgetTracker.IsBlocked(beyondBudgetCategory) {
		code = beyond.ReasonBudget
		return beyond.ReasonBudget, nil
	}
	select {
	case rt.slots <- struct{}{}:
		defer func() { <-rt.slots }()
	case <-ctx.Done():
		code = "cancelled"
		return "", ctx.Err()
	}
	counter := rt.counter()
	if !counter.Reserve(1, cfg.Beyond.MaxCallsPerDay) {
		code = beyond.ReasonDailyLimit
		return beyond.ReasonDailyLimit, nil
	}
	reached := false
	defer func() {
		if !reached {
			counter.Release(1)
		}
	}()
	route, err := s.beyondBuildRoute(cfg)
	if err != nil {
		code = beyond.ReasonNoModel
		return beyond.ReasonNoModel, err
	}
	defer route.release()
	callCtx, cancel := context.WithTimeout(ctx, beyondCallDeadline)
	defer cancel()
	err = call(callCtx, route)
	switch {
	case err == nil:
		reached = true
		return "", nil
	case ctx.Err() != nil:
		reached = true
		code = "cancelled"
		return "", ctx.Err()
	case errors.Is(err, errBeyondWithheld):
		code = beyond.ReasonWithheld
		return beyond.ReasonWithheld, err
	case errors.Is(err, errBeyondBudget):
		code = beyond.ReasonBudget
		return beyond.ReasonBudget, err
	case errors.Is(err, errBeyondContext):
		code = beyond.ReasonContext
		return beyond.ReasonContext, err
	case errors.Is(err, errBeyondCut):
		reached = true
		code = beyond.ReasonCut
		return beyond.ReasonCut, err
	case errors.Is(err, errBeyondBad):
		reached = true
		code = beyond.ReasonUnusable
		return beyond.ReasonUnusable, err
	default:
		reached = true
		code = beyond.ReasonProvider
		return beyond.ReasonProvider, err
	}
}

// beyondModelChoice is a provider and a model of the experiments. Empty strings mean the main route.
type beyondModelChoice struct {
	Provider string `json:"provider"`
	Model    string `json:"model"`
}

// beyondModels answers GET and PUT model.
type beyondModels struct {
	Choice    beyondModelChoice         `json:"choice"`
	Default   beyondModelChoice         `json:"default"`
	Fallback  bool                      `json:"fallback"`
	Providers []storymakerModelProvider `json:"providers"`
}

func (s *Server) beyondModelsAnswer(cfg *config.Config) beyondModels {
	_, _, fallback, _ := s.beyondRouteConfig(cfg)
	return beyondModels{
		Choice:    beyondModelChoice{Provider: cfg.Beyond.Provider, Model: cfg.Beyond.Model},
		Default:   beyondModelChoice{Provider: cfg.LLM.Provider, Model: cfg.LLM.Model},
		Fallback:  fallback,
		Providers: storymakerModelProviders(cfg),
	}
}

// handleBeyondModel answers GET and PUT model. Both need an administrator: the list names the configured
// providers, and the choice lands in the global config.yaml.
func handleBeyondModel(s *Server, w http.ResponseWriter, r *http.Request) {
	if !beyondMethod(w, r, "GET, PUT") {
		return
	}
	if r.Method == http.MethodGet {
		cfg, ok := beyondAuthorize(s, w, r, desktopScopeRead, desktopRead)
		if !ok || !beyondRequireAdmin(s, w, r) {
			return
		}
		writeBeyondJSON(w, http.StatusOK, s.beyondModelsAnswer(cfg))
		return
	}
	cfg, ok := beyondAuthorize(s, w, r, desktopScopeWrite, desktopWrite)
	if !ok || !beyondRequireAdmin(s, w, r) {
		return
	}
	var choice beyondModelChoice
	if !beyondDecode(w, r, &choice, beyondModelBody) {
		return
	}
	choice.Provider, choice.Model = strings.TrimSpace(choice.Provider), strings.TrimSpace(choice.Model)
	if !storymakerModelNameOK(choice.Model) || !storymakerModelNameOK(choice.Provider) {
		writeBeyondError(w, http.StatusBadRequest, "invalid_request", "The model name must have at most 200 characters and no control characters.")
		return
	}
	if choice.Provider != "" && !slices.ContainsFunc(storymakerModelProviders(cfg), func(p storymakerModelProvider) bool { return p.ID == choice.Provider }) {
		writeBeyondError(w, http.StatusUnprocessableEntity, "model_unavailable", "This provider is not available for Beyond.")
		return
	}
	if !s.saveBeyondModel(w, choice) {
		return
	}
	writeBeyondJSON(w, http.StatusOK, s.beyondModelsAnswer(s.ConfigSnapshot()))
}

// saveBeyondModel writes the two keys into the config file and the running configuration. On a failure it has
// answered.
func (s *Server) saveBeyondModel(w http.ResponseWriter, choice beyondModelChoice) bool {
	s.CfgSaveMu.Lock()
	defer s.CfgSaveMu.Unlock()
	s.CfgMu.RLock()
	configPath := s.Cfg.ConfigPath
	s.CfgMu.RUnlock()
	if configPath == "" {
		writeBeyondError(w, http.StatusInternalServerError, "configuration_invalid", "The configuration file is not known.")
		return false
	}
	if err := config.SaveBeyondModel(configPath, choice.Provider, choice.Model); err != nil {
		if s.Logger != nil {
			s.Logger.Error("[Beyond] The model could not be saved")
		}
		writeBeyondError(w, http.StatusInternalServerError, "configuration_invalid", "The configuration could not be saved.")
		return false
	}
	s.CfgMu.Lock()
	next := *s.Cfg
	next.Beyond.Provider = choice.Provider
	next.Beyond.Model = choice.Model
	s.replaceConfigSnapshot(&next)
	s.CfgMu.Unlock()
	return true
}
