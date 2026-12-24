package agent

import (
	"context"
	"errors"
	"fmt"
	"html"
	"log/slog"
	"slices"
	"strings"
	"time"

	"aurago/internal/budget"
	"aurago/internal/config"
	"aurago/internal/llm"
	"aurago/internal/prompts"
	"aurago/internal/security"

	"github.com/sashabaranov/go-openai"
)

// MinimalLoopResult is the outcome of a single minimal agent turn.
type MinimalLoopResult struct {
	FinishReason         openai.FinishReason
	Response             string
	ToolCalls            int
	Duration             time.Duration
	PromptTokens         int
	CompletionTokens     int
	TotalTokens          int
	TokenSource          string
	UsedFallbackEstimate bool
}

// MinimalLoopOptions controls optional behaviour of ExecuteMinimalLoop.
type MinimalLoopOptions struct {
	PreparedPrompt *PreparedPromptProfile
	UsageObserver  *PromptUsageObserver
	// PreparedPromptReused records reuse of the same built profile across invocations.
	PreparedPromptReused bool
	PreserveReasoning    bool
	Checkpoint           func([]openai.ChatCompletionMessage) error
	// ResponseFormat is opt-in for tool-free structured workflows. The caller
	// must resolve provider support before requesting a structured format.
	ResponseFormat *openai.ChatCompletionResponseFormat
	// StreamText buffers a tool-free completion from SSE, avoiding a wait for the
	// entire output before response headers. Other minimal-loop callers stay unchanged.
	StreamText bool
	// OnTextDelta observes provisional assistant content only for tool-free
	// StreamText requests. Separate reasoning fields are never forwarded.
	// Callers must filter inline markup and wait for success before applying text.
	OnTextDelta func(string)
	// OnStreamActivity reports measured output, including private reasoning,
	// without exposing its contents. It runs on the same reader as OnTextDelta.
	OnStreamActivity func()
	// MaxOutputTokens requests an output reserve (including reasoning), clamped
	// to every eligible route's limit. Zero keeps the normal route-aware default.
	MaxOutputTokens int
	// MaxToolCalls limits individual calls including parallel batches; zero keeps the legacy limit.
	MaxToolCalls int
	// ReturnOnToolLimit lets artifact builders finalize the last tool result
	// themselves. At MaxToolCalls the loop returns without a text summary.
	ReturnOnToolLimit bool
	// MaxToolRounds caps the number of tool-call follow-up rounds.
	// 0 means "no tools at all" (the request is sent without tool schemas).
	// -1 or unset defaults to 3.
	MaxToolRounds int
	// Temperature overrides the sampling temperature when set. Callers that pin
	// code generation use a low value; nil keeps the provider default.
	Temperature *float32
	// BudgetCategory attributes every provider response to this budget category.
	// Empty categories use "chat" so minimal-loop responses are never silently exempt.
	BudgetCategory string
}

const defaultMaxToolRounds = 3

// ErrUnexpectedToolCallText rejects textual tool syntax without executing it.
// Callers may inspect the rejected assistant message for their own bounded data
// format, but must not dispatch it as a tool call.
var ErrUnexpectedToolCallText = errors.New("unexpected tool-call text in llm response")

// ErrUnexpectedToolCalls rejects native calls when the request forbids tools.
var ErrUnexpectedToolCalls = errors.New("unexpected tool calls in a tool-free request")

// ExecuteMinimalLoop runs a single-turn agent execution with tools but without
// personality, memory, RAG, or other heavy agent-loop features. It is used by
// the Looper app and similar structured workflows.
//
// If history is non-empty the conversation is continued; the systemPrompt is
// only injected when history is empty so the caller can maintain a multi-turn
// thread across loop steps. Every request round is route-budgeted, fitted,
// sanitized, atomically trimmed, validated, and optionally prompt-logged.
//
// opts is optional; a sensible default is used when nil.
func ExecuteMinimalLoop(
	ctx context.Context,
	client llm.ChatClient,
	model string,
	systemPrompt string,
	userPrompt string,
	tools []openai.Tool,
	dispatchCtx *DispatchContext,
	history []openai.ChatCompletionMessage,
	logger *slog.Logger,
	opts *MinimalLoopOptions,
) (MinimalLoopResult, []openai.ChatCompletionMessage, error) {
	start := time.Now()
	result := MinimalLoopResult{}

	if client == nil {
		return result, history, fmt.Errorf("llm client is required")
	}
	if dispatchCtx == nil {
		return result, history, fmt.Errorf("dispatch context is required")
	}
	if routes := candidateModelRoutes(dispatchCtx.Cfg, client, openai.ChatCompletionRequest{Model: model}); len(routes) == 1 {
		ctx = llm.WithCompletionRoute(ctx, routes[0])
	}
	if logger == nil {
		logger = slog.Default()
	}
	var profile *PreparedPromptProfile
	var observer *PromptUsageObserver
	if opts != nil {
		profile, observer = opts.PreparedPrompt, opts.UsageObserver
	}
	if profile != nil {
		systemPrompt, tools = profile.SystemPrompt(), profile.Tools()
	}
	localDispatch := *dispatchCtx
	dispatchCtx = &localDispatch
	if dispatchCtx.Logger == nil {
		dispatchCtx.Logger = logger
	}
	category := "chat"
	if opts != nil && strings.TrimSpace(opts.BudgetCategory) != "" {
		category = strings.TrimSpace(opts.BudgetCategory)
	}
	if dispatchCtx.BudgetTracker == nil {
		dispatchCtx.BudgetTracker, _ = budget.Tracking(ctx)
	}
	checkBudget := func() error {
		if err := ctx.Err(); err != nil {
			return err
		}
		if dispatchCtx.BudgetTracker == nil && dispatchCtx.Cfg != nil && dispatchCtx.Cfg.Budget.Enabled {
			return fmt.Errorf("%w: tracker unavailable", budget.ErrCompletionBudgetUnavailable)
		}
		if dispatchCtx.BudgetTracker != nil && dispatchCtx.BudgetTracker.IsBlocked(category) {
			return budget.ErrCompletionBudgetBlocked
		}
		return nil
	}
	if err := checkBudget(); err != nil {
		return result, history, err
	}
	ctx = budget.WithTracking(ctx, dispatchCtx.BudgetTracker, category)

	maxRounds := defaultMaxToolRounds
	noTools := false
	if opts != nil {
		if opts.MaxToolRounds > 0 {
			maxRounds = opts.MaxToolRounds
		} else if opts.MaxToolRounds == 0 {
			noTools = true
		}
		// -1 or unset → keep defaultMaxToolRounds
	}

	// When no tools are needed, strip tool schemas to save thousands of tokens.
	reqTools := tools
	if dispatchCtx.ToolScopeRestricted {
		names := make([]string, 0, len(dispatchCtx.AllowedTools))
		for name := range dispatchCtx.AllowedTools {
			names = append(names, name)
		}
		reqTools = filterSchemasByAllowedTools(reqTools, names)
	}
	if noTools || len(reqTools) == 0 {
		reqTools = nil
		maxRounds = 0
	}
	if len(reqTools) > 0 {
		dispatchCtx.DiscoveryRunID = acquireDiscoveryRun()
		defer releaseDiscoveryRun(dispatchCtx.DiscoveryRunID)
		all := reqTools
		if toolSchemaExists("discover_tools", reqTools) {
			all = dispatchCatalogSchemas(dispatchCtx)
		}
		setRunDiscoverToolsState(dispatchCtx, all, reqTools)
	}
	var addenda []prompts.PromptAddendum
	if dispatchCtx.MessageSource == "meshcore_reply" && !noTools {
		addenda = meshCorePromptAddenda(dispatchCtx.Cfg)
	}

	messages := make([]openai.ChatCompletionMessage, 0, len(history)+2)
	baseSystemPrompt := ""
	if len(history) == 0 && systemPrompt != "" {
		baseSystemPrompt = systemPrompt
		messages = append(messages, openai.ChatCompletionMessage{Role: openai.ChatMessageRoleSystem, Content: systemPrompt})
	} else {
		messages = append(messages, history...)
		if len(history) > 0 && history[0].Role == openai.ChatMessageRoleSystem {
			baseSystemPrompt = history[0].Content
		}
	}
	messages = append(messages, openai.ChatCompletionMessage{Role: openai.ChatMessageRoleUser, Content: userPrompt})
	currentUserIndex := len(messages) - 1
	currentTaskText := userPrompt
	if profile != nil {
		baseSystemPrompt = profile.SystemPrompt()
	}

	req := openai.ChatCompletionRequest{
		Model:    model,
		Messages: messages,
		Tools:    reqTools,
		Stream:   opts != nil && opts.StreamText && noTools,
	}
	if opts != nil && opts.Temperature != nil {
		req.Temperature = *opts.Temperature
	}
	if opts != nil && noTools {
		req.ResponseFormat = opts.ResponseFormat
	}
	if opts != nil {
		req.MaxTokens = opts.MaxOutputTokens
	}
	tokenCache := newTokenCountCache(512)
	formatRetried := false
	preserveReasoning := opts != nil && opts.PreserveReasoning

	for round := 0; round <= maxRounds; round++ {
		if err := checkBudget(); err != nil {
			return result, req.Messages, err
		}
		if opts != nil && opts.Checkpoint != nil {
			if err := opts.Checkpoint(req.Messages); err != nil {
				return result, req.Messages, fmt.Errorf("save agent continuation: %w", err)
			}
		}
		requestAddenda := append([]prompts.PromptAddendum(nil), addenda...)
		if dispatchCtx.HomepageRegistryDB != nil && (toolSchemaExists("homepage_registry", reqTools) || dispatchCtx.ToolScopeRestricted && func() bool { _, ok := dispatchCtx.AllowedTools["homepage_registry"]; return ok }()) {
			var allowed []string
			if dispatchCtx.ToolScopeRestricted {
				allowed = make([]string, 0, len(dispatchCtx.AllowedTools))
				for name := range dispatchCtx.AllowedTools {
					allowed = append(allowed, name)
				}
			}
			managed := managedSitesPromptContext(ctx, RunConfig{Config: dispatchCtx.Cfg, HomepageRegistryDB: dispatchCtx.HomepageRegistryDB, AllowedTools: allowed, SessionID: dispatchCtx.SessionID})
			if managed != "" {
				requestAddenda = append(requestAddenda, prompts.PromptAddendum{ID: "managed_websites", Text: security.IsolateExternalData(managed)})
			}
		}
		localHit := profile != nil && (round > 0 || formatRetried || opts.PreparedPromptReused)
		prepared, prepareErr := prepareMinimalLoopRequestWithProfileAndTaskAnchor(ctx, dispatchCtx.Cfg, client, &req, baseSystemPrompt, dispatchCtx.Guardian, logger, tokenCache, result.ToolCalls, preserveReasoning, profile, currentTaskText, currentUserIndex, localHit, requestAddenda...)
		if prepareErr != nil {
			return result, req.Messages, prepareErr
		}
		currentUserIndex = prepared.CurrentUserIndex
		if currentUserIndex >= 0 && currentUserIndex < len(req.Messages) && req.Messages[currentUserIndex].Role == openai.ChatMessageRoleUser {
			currentTaskText = messageText(req.Messages[currentUserIndex])
		}
		var resp openai.ChatCompletionResponse
		if dispatchCtx.DiscoveryRunID != "" {
			req.Tools = scopedCatalogSchemas(req.Tools, dispatchCtx)
			all := reqTools
			if toolSchemaExists("discover_tools", reqTools) {
				all = dispatchCatalogSchemas(dispatchCtx)
			}
			setRunDiscoverToolsState(dispatchCtx, all, req.Tools)
		}
		var err error
		if err := checkBudget(); err != nil {
			return result, req.Messages, err
		}
		callCtx, observe := observer.begin(ctx, req, prepared.ProviderType, profile.Revision(), localHit)
		capture := llm.UsageCaptureFromContext(callCtx)
		if capture == nil {
			callCtx, capture = llm.CaptureUsage(callCtx)
		}
		if opts != nil && opts.StreamText && noTools {
			var idle time.Duration
			if dispatchCtx.Cfg != nil {
				idle = time.Duration(dispatchCtx.Cfg.CircuitBreaker.LLMStreamChunkTimeoutSeconds) * time.Second
			}
			resp, err = minimalLoopStreamText(callCtx, client, req, idle, opts)
		} else {
			resp, err = client.CreateChatCompletion(callCtx, req)
		}
		modelForUsage := req.Model
		if resp.Model != "" {
			modelForUsage = resp.Model
		}
		if modelForUsage != "" {
			resp.Model = modelForUsage
		}
		resp, promptTokens, completionTokens, totalTokens, tokenSource, usedFallbackEstimate, shouldCharge := normalizeResponseUsage(req, resp)
		if len(resp.Choices) == 1 {
			// Diagnostic only: incomplete responses still return before applying
			// text or tools, but isolated adapters need their bounded retry cause.
			result.FinishReason = resp.Choices[0].FinishReason
		}
		if shouldCharge {
			accumulateMinimalLoopUsage(&result, promptTokens, completionTokens, totalTokens, tokenSource, usedFallbackEstimate)
		}
		if dispatchCtx.BudgetTracker != nil {
			dispatchCtx.BudgetTracker.RecordResponseUsage(category, prepared.ProviderType, modelForUsage, capture, promptTokens, completionTokens, shouldCharge)
		}
		if err == nil {
			if len(resp.Choices) != 1 {
				err = fmt.Errorf("empty response from llm")
			} else {
				err = syncCompletionError(callCtx, resp)
			}
		}
		observe(resp, err)
		if err != nil {
			if opts != nil && opts.Checkpoint != nil && opts.PreserveReasoning && len(resp.Choices) == 1 && resp.Choices[0].Message.ReasoningContent != "" {
				if saveErr := opts.Checkpoint(append(req.Messages, interruptedReasoningMessage(resp.Choices[0].Message.ReasoningContent))); saveErr != nil {
					return result, req.Messages, fmt.Errorf("save interrupted reasoning: %w", saveErr)
				}
			}
			return result, req.Messages, fmt.Errorf("llm call failed: %w", err)
		}
		if len(resp.Choices) != 1 {
			return result, req.Messages, fmt.Errorf("empty response from llm")
		}
		choice := resp.Choices[0]
		msg := choice.Message
		if msg.FunctionCall != nil {
			return result, req.Messages, fmt.Errorf("unexpected legacy function call")
		}
		result.FinishReason = choice.FinishReason
		if len(msg.ToolCalls) > 0 && (len(req.Tools) == 0 || req.ToolChoice == "none") {
			return result, req.Messages, ErrUnexpectedToolCalls
		}

		// Textual tool syntax is never an answer or an executable fallback.
		if len(msg.ToolCalls) == 0 {
			if opts != nil && opts.Checkpoint != nil {
				if err := opts.Checkpoint(append(req.Messages, msg)); err != nil {
					return result, req.Messages, fmt.Errorf("save agent continuation: %w", err)
				}
			}
			text, textErr := minimalLoopFinalText(msg.Content)
			if textErr != nil {
				if len(req.Tools) == 0 || formatRetried || choice.FinishReason != openai.FinishReasonStop {
					result.Duration = time.Since(start)
					return result, append(req.Messages, msg), textErr
				}
				formatRetried = true
				req.Messages = append(req.Messages, msg)
				correction := "Your previous response contained tool-call syntax as text. It was not executed. Use only the provided native function-calling interface if a tool is needed, or give the final answer as plain text. Never write XML/JSON tool calls in the answer or claim an unexecuted search succeeded."
				if profile != nil {
					req.Messages = append(req.Messages, openai.ChatCompletionMessage{Role: openai.ChatMessageRoleUser, Content: correction})
				} else {
					baseSystemPrompt += "\n" + correction
				}
				round-- // One format correction does not consume a tool round.
				continue
			}
			result.Response = text
			result.Duration = time.Since(start)
			return result, req.Messages, nil
		}

		// Execute tool calls
		req.Messages = append(req.Messages, msg)
		var toolBoundary agentLoopState

		for _, tc := range msg.ToolCalls {
			if err := ctx.Err(); err != nil {
				toolBoundary.toolBoundaryErr = err
			}
			dispatchCtx.ToolDetailFits = toolDetailBudgetCheck(prepared.Budget, req)
			dispatchCtx.inlineBasis = inlineBudgetBasis{InputTokens: prepared.Budget.minInputLimit(), BatchCalls: len(msg.ToolCalls)}
			toolResult := "Tool Output: {\"status\":\"error\",\"code\":\"tool_call_limit\"}"
			if toolBoundary.toolBoundaryErr != nil || toolBoundary.toolBoundaryNotice != "" {
				toolResult = `{"status":"skipped","code":"tool_batch_stopped","message":"Remaining calls were not executed while the run is stopped or an action awaits approval or outcome verification."}`
			} else if opts == nil || opts.MaxToolCalls <= 0 || result.ToolCalls < opts.MaxToolCalls {
				toolResult = executeMinimalToolCall(ctx, tc, dispatchCtx, userPrompt, logger, &toolBoundary)
				result.ToolCalls++
			}
			req.Messages = append(req.Messages, openai.ChatCompletionMessage{
				Role:       openai.ChatMessageRoleTool,
				Content:    toolResult,
				Name:       tc.Function.Name,
				ToolCallID: tc.ID,
			})
		}
		if err := ctx.Err(); err != nil {
			return result, req.Messages, err
		}
		if toolBoundary.toolBoundaryErr != nil {
			return result, req.Messages, toolBoundary.toolBoundaryErr
		}
		if toolBoundary.toolBoundaryNotice != "" {
			result.Response = toolBoundary.toolBoundaryNotice
			result.Duration = time.Since(start)
			return result, req.Messages, nil
		}
		if opts != nil && opts.MaxToolCalls > 0 && result.ToolCalls >= opts.MaxToolCalls {
			if opts.ReturnOnToolLimit {
				result.Duration = time.Since(start)
				return result, req.Messages, nil
			}
			if profile != nil {
				req.ToolChoice = "none"
			} else {
				req.Tools = nil
			}
		}
	}

	if err := checkBudget(); err != nil {
		return result, req.Messages, err
	}
	// Tool-round narration is not a final answer. Request a tool-free summary.
	if profile != nil {
		req.ToolChoice = "none"
	} else {
		req.Tools = nil
	}
	prepared, err := prepareMinimalLoopRequestWithProfileAndTaskAnchor(ctx, dispatchCtx.Cfg, client, &req, baseSystemPrompt, dispatchCtx.Guardian, logger, tokenCache, result.ToolCalls, preserveReasoning, profile, currentTaskText, currentUserIndex, profile != nil, addenda...)
	if err != nil {
		return result, req.Messages, err
	}
	currentUserIndex = prepared.CurrentUserIndex
	provider := ""
	if dispatchCtx.Cfg != nil {
		provider = dispatchCtx.Cfg.LLM.ProviderType
	}
	if err := checkBudget(); err != nil {
		return result, req.Messages, err
	}
	callCtx, observe := observer.begin(ctx, req, provider, profile.Revision(), profile != nil)
	capture := llm.UsageCaptureFromContext(callCtx)
	if capture == nil {
		callCtx, capture = llm.CaptureUsage(callCtx)
	}
	resp, err := client.CreateChatCompletion(callCtx, req)
	modelForUsage := req.Model
	if resp.Model != "" {
		modelForUsage = resp.Model
	}
	if modelForUsage != "" {
		resp.Model = modelForUsage
	}
	resp, promptTokens, completionTokens, totalTokens, tokenSource, usedFallbackEstimate, shouldCharge := normalizeResponseUsage(req, resp)
	if shouldCharge {
		accumulateMinimalLoopUsage(&result, promptTokens, completionTokens, totalTokens, tokenSource, usedFallbackEstimate)
	}
	if dispatchCtx.BudgetTracker != nil {
		dispatchCtx.BudgetTracker.RecordResponseUsage(category, prepared.ProviderType, modelForUsage, capture, promptTokens, completionTokens, shouldCharge)
	}
	if err == nil {
		if len(resp.Choices) != 1 {
			err = fmt.Errorf("empty summary response from llm")
		} else {
			err = syncCompletionError(callCtx, resp)
		}
	}
	observe(resp, err)
	if err != nil {
		return result, req.Messages, fmt.Errorf("llm summary call failed: %w", err)
	}
	if len(resp.Choices) != 1 {
		return result, req.Messages, fmt.Errorf("empty summary response from llm")
	}
	result.FinishReason = resp.Choices[0].FinishReason
	if len(resp.Choices[0].Message.ToolCalls) > 0 || resp.Choices[0].Message.FunctionCall != nil {
		return result, req.Messages, fmt.Errorf("unexpected tool calls in a tool-free summary")
	}
	result.Response, err = minimalLoopFinalText(resp.Choices[0].Message.Content)
	if err != nil {
		result.Duration = time.Since(start)
		return result, append(req.Messages, resp.Choices[0].Message), err
	}
	result.Duration = time.Since(start)
	return result, req.Messages, nil
}

// LastAssistantPlainText returns the newest non-empty assistant content with
// thinking tags stripped. Callers that received an error from ExecuteMinimalLoop
// may use it for structured recovery; it is not a successful MeshCore answer.
func LastAssistantPlainText(history []openai.ChatCompletionMessage) string {
	for i := len(history) - 1; i >= 0; i-- {
		if history[i].Role != openai.ChatMessageRoleAssistant {
			continue
		}
		text := strings.TrimSpace(security.StripThinkingTags(history[i].Content))
		if text != "" {
			return text
		}
	}
	return ""
}

func minimalLoopFinalText(content string) (string, error) {
	text := security.StripThinkingTags(content)
	// Detect escaped markup too, but preserve ordinary final text verbatim.
	probe := html.UnescapeString(text)
	_, toolMarkup := shouldSuppressStreamedToolCallText(probe)
	if toolMarkup || shouldSuppressStreamedToolCallJSON(probe) || (strings.Contains(probe, "{") && ParseToolCall(probe).IsTool) {
		return "", ErrUnexpectedToolCallText
	}
	return text, nil
}

func accumulateMinimalLoopUsage(result *MinimalLoopResult, promptTokens, completionTokens, totalTokens int, tokenSource string, usedFallbackEstimate bool) {
	if result == nil {
		return
	}
	if promptTokens > 0 {
		result.PromptTokens += promptTokens
	}
	if completionTokens > 0 {
		result.CompletionTokens += completionTokens
	}
	if totalTokens > 0 {
		result.TotalTokens += totalTokens
	}
	if usedFallbackEstimate {
		result.UsedFallbackEstimate = true
		result.TokenSource = "fallback_estimate"
	} else if result.TokenSource == "" {
		result.TokenSource = tokenSource
	}
}

func executeMinimalToolCall(
	ctx context.Context,
	tc openai.ToolCall,
	dispatchCtx *DispatchContext,
	userContext string,
	logger *slog.Logger,
	boundaries ...*agentLoopState,
) string {
	if logger == nil {
		logger = slog.Default()
	}

	toolCall := NativeToolCallToToolCall(tc, logger)
	if toolCall.NativeArgsMalformed {
		return invalidArgumentsResult(toolCall.NativeArgsError)
	}
	dispatched := DispatchToolCallResult(ctx, &toolCall, dispatchCtx, userContext)
	if len(boundaries) > 0 && boundaries[0] != nil {
		// Inspect the canonical call and complete raw result before output
		// bounding can omit the uncertainty/approval envelope.
		boundaries[0].noteToolRunBoundary(toolCall, dispatchCtx, dispatched.Output)
	}
	limit := 50000
	if dispatchCtx.Cfg != nil && dispatchCtx.Cfg.Agent.ToolOutputLimit > 0 {
		limit = dispatchCtx.Cfg.Agent.ToolOutputLimit
	}
	return boundedToolResult(dispatched.Output, limit, dispatched.Status)

}

// GetBuiltinToolSchemas returns the cached builtin tool schemas for the given config.
func GetBuiltinToolSchemas(cfg *config.Config) []openai.Tool {
	policy := BuildToolingPolicy(cfg, "")
	ff := buildToolFeatureFlags(RunConfig{Config: cfg}, policy)
	return builtinToolSchemasCached(ff)
}

// GetLooperWorkToolSchemas returns the Looper tool set for a step that must
// not open a desktop app. Every tool whose operation list contains an open
// operation loses it, so the model cannot ask for a window that the run would
// drop. The cached schemas stay untouched.
func GetLooperWorkToolSchemas(cfg *config.Config) []openai.Tool {
	schemas := GetLooperToolSchemas(cfg)
	out := make([]openai.Tool, 0, len(schemas))
	for _, t := range schemas {
		out = append(out, restrictDesktopOpenTool(t))
	}
	return out
}

// restrictDesktopOpenTool copies a tool schema and removes the open
// operations from its operation list.
func restrictDesktopOpenTool(t openai.Tool) openai.Tool {
	if t.Function == nil {
		return t
	}
	params, ok := t.Function.Parameters.(map[string]interface{})
	if !ok {
		return t
	}
	properties, ok := params["properties"].(map[string]interface{})
	if !ok {
		return t
	}
	operation, ok := properties["operation"].(map[string]interface{})
	if !ok {
		return t
	}
	enum, ok := operation["enum"].([]string)
	if !ok {
		return t
	}
	kept := make([]string, 0, len(enum))
	for _, op := range enum {
		if desktopOpenOperations[op] {
			continue
		}
		kept = append(kept, op)
	}
	if len(kept) == len(enum) {
		return t
	}
	newOperation := make(map[string]interface{}, len(operation))
	for key, value := range operation {
		newOperation[key] = value
	}
	newOperation["enum"] = kept
	newProperties := make(map[string]interface{}, len(properties))
	for key, value := range properties {
		newProperties[key] = value
	}
	newProperties["operation"] = newOperation
	newParams := make(map[string]interface{}, len(params))
	for key, value := range params {
		newParams[key] = value
	}
	newParams["properties"] = newProperties
	copied := t
	copied.Function = &openai.FunctionDefinition{
		Name:        t.Function.Name,
		Description: t.Function.Description,
		Strict:      t.Function.Strict,
		Parameters:  newParams,
	}
	return copied
}

// GetLooperToolSchemas returns a minimal base set for the Looper plus
// discover_tools/invoke_tool so the agent can dynamically access all
// enabled tools without sending 100+ schemas upfront.
func GetLooperToolSchemas(cfg *config.Config) []openai.Tool {
	all := GetBuiltinToolSchemas(cfg)

	looperBase := map[string]bool{
		"filesystem": true, "file_editor": true, "execute_shell": true,
		"execute_python": true, "docker": true, "api_request": true,
		"smart_file_read": true, "file_reader_advanced": true,
		"web_scraper": true, "manage_memory": true, "query_memory": true,
		"virtual_desktop": true,
		// With the desktop enabled the focused tools replace the virtual_desktop
		// mega schema, so the Looper needs them by name.
		"virtual_desktop_files": true, "virtual_desktop_apps": true,
		"discover_tools": true, "invoke_tool": true, "execute_skill": true,
		"run_tool": true,
	}

	var filtered []openai.Tool
	for _, t := range all {
		if t.Function != nil && looperBase[t.Function.Name] {
			filtered = append(filtered, t)
		}
	}
	if len(filtered) == 0 {
		return all
	}

	return filtered
}

// MinimalLoopDiscoverHint tells a minimal-loop model how to reach a tool that
// is not in its tool list. A prompt carries it only when discover_tools is
// among the tools the run offers.
const MinimalLoopDiscoverHint = "If a needed tool is not in your tool list, call discover_tools with operation=search and follow the returned call_method (hidden tools run through invoke_tool)."

// MinimalSystemPromptBuilder creates a minimal system prompt for the Looper.
func MinimalSystemPromptBuilder(availableTools []string) string {
	var b strings.Builder
	b.WriteString("You are a precise execution agent. Your job is to follow the instruction exactly and produce the requested output.\n")
	b.WriteString("You have access to AuraGo tools. Use them when needed to accomplish the task.\n")
	b.WriteString("Be concise and direct. Do not add unnecessary commentary.\n")
	if len(availableTools) > 0 {
		b.WriteString("\nAvailable tools: ")
		b.WriteString(strings.Join(availableTools, ", "))
		b.WriteString("\n")
	}
	if slices.Contains(availableTools, "discover_tools") {
		b.WriteString(MinimalLoopDiscoverHint)
		b.WriteString("\n")
	}
	return b.String()
}

// ParseExitBoolean parses an LLM response into a boolean for loop exit conditions.
func ParseExitBoolean(raw string) bool {
	decision, _ := ParseExitBooleanWithConfidence(raw)
	return decision
}

// ParseExitBooleanWithConfidence returns the boolean decision and whether the
// model's answer was clearly decisive.
//
// decisive == false means the response was ambiguous (no clear true/false signal).
// In that case the caller (e.g. the Desktop Looper) should consider a cheap
// clarification round ("reply only with true or false").
func ParseExitBooleanWithConfidence(raw string) (decision bool, decisive bool) {
	s := strings.TrimSpace(strings.ToLower(raw))
	if s == "" {
		return false, false
	}

	// Direct boolean strings — always decisive
	if s == "true" || s == "yes" || s == "ja" || s == "1" {
		return true, true
	}
	if s == "false" || s == "no" || s == "nein" || s == "0" {
		return false, true
	}

	// JSON boolean extraction
	if strings.Contains(s, `"true"`) {
		return true, true
	}
	if strings.Contains(s, `"false"`) {
		return false, true
	}

	// Look for standalone true/false words — scan backwards so the last
	// boolean in the response takes precedence.
	words := strings.FieldsFunc(s, func(r rune) bool {
		return r == ' ' || r == '\n' || r == '\t' || r == ',' || r == '.' || r == ';' || r == ':' || r == '!' || r == '?'
	})
	for i := len(words) - 1; i >= 0; i-- {
		w := words[i]
		if w == "true" {
			return true, true
		}
		if w == "false" {
			return false, true
		}
	}

	// Ambiguous answer — not decisive. Default to "continue looping".
	return false, false
}
