package agent

import (
	"context"
	"errors"
	"io"
	"log/slog"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"aurago/internal/budget"
	"aurago/internal/config"
	"aurago/internal/llm"

	"github.com/sashabaranov/go-openai"
)

type minimalLoopRouteClient struct {
	routes   []llm.ModelRoute
	requests []openai.ChatCompletionRequest
	respond  func(openai.ChatCompletionRequest, int) (openai.ChatCompletionResponse, error)
}

func (c *minimalLoopRouteClient) CandidateRoutes(openai.ChatCompletionRequest) []llm.ModelRoute {
	return append([]llm.ModelRoute(nil), c.routes...)
}

func (c *minimalLoopRouteClient) CreateChatCompletion(_ context.Context, req openai.ChatCompletionRequest) (openai.ChatCompletionResponse, error) {
	c.requests = append(c.requests, req)
	if c.respond != nil {
		return c.respond(req, len(c.requests))
	}
	return openai.ChatCompletionResponse{Choices: []openai.ChatCompletionChoice{{
		FinishReason: openai.FinishReasonStop,
		Message:      openai.ChatCompletionMessage{Role: openai.ChatMessageRoleAssistant, Content: "done"},
	}}}, nil
}

func (c *minimalLoopRouteClient) CreateChatCompletionStream(context.Context, openai.ChatCompletionRequest) (llm.CompletionStream, error) {
	return nil, errors.New("streaming not implemented")
}

func minimalLoopTestRoutes() []llm.ModelRoute {
	return []llm.ModelRoute{
		{ProviderID: "primary", ProviderType: "custom", Model: "primary-model", Primary: true, ContextWindowOverride: 6000, MaxOutputTokensOverride: 512},
		{ProviderID: "fallback", ProviderType: "custom", Model: "fallback-model", ContextWindowOverride: 5000, MaxOutputTokensOverride: 512},
	}
}

func TestMinimalLoopResponseFormatIsOptInAndToolFree(t *testing.T) {
	for _, restricted := range []bool{true, false} {
		client := &minimalLoopRouteClient{routes: minimalLoopTestRoutes()}
		cfg := &config.Config{}
		cfg.Agent.ContextWindow = 6000
		opts := &MinimalLoopOptions{MaxToolRounds: 1, ResponseFormat: llm.JSONResponseFormat(true)}
		if restricted {
			opts.MaxToolRounds = 0
		}
		_, _, err := ExecuteMinimalLoop(context.Background(), client, "primary-model", "Return JSON.", "Inspect the image.", nil, &DispatchContext{Cfg: cfg}, nil, slog.New(slog.NewTextHandler(io.Discard, nil)), opts)
		if err != nil || len(client.requests) != 1 {
			t.Fatalf("request failed: %v", err)
		}
		if (client.requests[0].ResponseFormat != nil) != restricted {
			t.Fatal("structured output leaked outside the explicitly tool-free workflow")
		}
	}
}

func TestMinimalLoopAppliesConfiguredTemperature(t *testing.T) {
	client := &minimalLoopRouteClient{routes: minimalLoopTestRoutes()}
	cfg := &config.Config{}
	cfg.Agent.ContextWindow = 6000
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	temperature := float32(0.2)
	if _, _, err := ExecuteMinimalLoop(context.Background(), client, "primary-model", "Return JSON.", "Implement the game.", nil, &DispatchContext{Cfg: cfg}, nil, logger, &MinimalLoopOptions{MaxToolRounds: 0, Temperature: &temperature}); err != nil {
		t.Fatalf("request failed: %v", err)
	}
	if len(client.requests) != 1 || client.requests[0].Temperature != temperature {
		t.Fatalf("pinned temperature not sent: %+v", client.requests)
	}
	// A nil option keeps the provider default instead of forcing 0.
	client.requests = nil
	if _, _, err := ExecuteMinimalLoop(context.Background(), client, "primary-model", "Return JSON.", "Implement the game.", nil, &DispatchContext{Cfg: cfg}, nil, logger, &MinimalLoopOptions{MaxToolRounds: 0}); err != nil {
		t.Fatalf("request failed: %v", err)
	}
	if len(client.requests) != 1 || client.requests[0].Temperature != 0 {
		t.Fatalf("nil temperature must keep the provider default: %+v", client.requests)
	}
}

func TestPrepareMinimalLoopRequestFitsEveryRouteAndKeepsToolGroupsAtomic(t *testing.T) {
	client := &minimalLoopRouteClient{routes: minimalLoopTestRoutes()}
	cfg := &config.Config{}
	cfg.Agent.ContextWindow = 6000
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	messages := make([]openai.ChatCompletionMessage, 0, 20)
	for i := 0; i < 5; i++ {
		callID := "call-" + string(rune('a'+i))
		messages = append(messages,
			openai.ChatCompletionMessage{Role: openai.ChatMessageRoleUser, Content: strings.Repeat("old user context ", 90)},
			openai.ChatCompletionMessage{Role: openai.ChatMessageRoleAssistant, ToolCalls: []openai.ToolCall{{
				ID: callID, Type: openai.ToolTypeFunction, Function: openai.FunctionCall{Name: "test_tool", Arguments: `{}`},
			}}},
			openai.ChatCompletionMessage{Role: openai.ChatMessageRoleTool, ToolCallID: callID, Content: strings.Repeat("large tool result ", 100)},
			openai.ChatCompletionMessage{Role: openai.ChatMessageRoleAssistant, Content: "old result"},
		)
	}
	messages = append(messages, openai.ChatCompletionMessage{Role: openai.ChatMessageRoleUser, Content: "latest mandatory task"})
	req := openai.ChatCompletionRequest{Model: "primary-model", Messages: messages, MaxTokens: 512}

	prepared, err := prepareMinimalLoopRequest(context.Background(), cfg, client, &req, MinimalSystemPromptBuilder(nil), nil, logger, newTokenCountCache(512), 0)
	if err != nil {
		t.Fatalf("prepareMinimalLoopRequest: %v", err)
	}
	if len(prepared.Usage) != 2 {
		t.Fatalf("route usage count = %d, want 2", len(prepared.Usage))
	}
	for _, usage := range prepared.Usage {
		if !usage.Fits || usage.TotalTokens > usage.ContextWindow {
			t.Fatalf("route did not fit: %+v", usage)
		}
	}
	if !containsMessage(req.Messages, openai.ChatMessageRoleUser, "latest mandatory task") {
		t.Fatalf("latest task was trimmed: %#v", req.Messages)
	}
	if _, dropped := SanitizeToolMessages(req.Messages); dropped != 0 {
		t.Fatalf("route-aware trim split tool groups; sanitizer would drop %d messages", dropped)
	}
	systemCount := 0
	for _, message := range req.Messages {
		if message.Role == openai.ChatMessageRoleSystem {
			systemCount++
		}
	}
	if systemCount != 1 {
		t.Fatalf("system message count = %d, want 1", systemCount)
	}
}

func TestExecuteMinimalLoopNoToolsWritesFinalPromptLog(t *testing.T) {
	logDir := t.TempDir()
	cfg := &config.Config{}
	cfg.Agent.ContextWindow = 6000
	cfg.Logging.EnablePromptLog = true
	cfg.Logging.LogDir = logDir
	client := &minimalLoopRouteClient{routes: minimalLoopTestRoutes()}
	dispatchCtx := &DispatchContext{Cfg: cfg, LLMClient: client, SessionID: "looper"}
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))

	result, history, err := ExecuteMinimalLoop(context.Background(), client, "primary-model", MinimalSystemPromptBuilder(nil), "finish the task", nil, dispatchCtx, nil, logger, &MinimalLoopOptions{MaxToolRounds: 0})
	if err != nil {
		t.Fatalf("ExecuteMinimalLoop: %v", err)
	}
	if result.Response != "done" || len(client.requests) != 1 {
		t.Fatalf("result=%+v calls=%d", result, len(client.requests))
	}
	if len(client.requests[0].Tools) != 0 || len(history) == 0 {
		t.Fatalf("no-tools request was not preserved: %#v", client.requests[0])
	}
	raw, err := os.ReadFile(filepath.Join(logDir, "prompts.log"))
	if err != nil {
		t.Fatalf("read prompt log: %v", err)
	}
	for _, field := range []string{"\"provider\":\"custom\"", "\"prompt_revision\"", "\"builder_prompt_revision\"", "\"tool_catalog_hash\"", "\"build_id\""} {
		if !strings.Contains(string(raw), field) {
			t.Fatalf("prompt log missing %s: %s", field, raw)
		}
	}
}

func TestExecuteMinimalLoopRebudgetsNoToolSummary(t *testing.T) {
	tool := openai.Tool{Type: openai.ToolTypeFunction, Function: &openai.FunctionDefinition{Name: "test_tool", Parameters: map[string]any{"type": "object"}}}
	client := &minimalLoopRouteClient{routes: minimalLoopTestRoutes()}
	client.respond = func(req openai.ChatCompletionRequest, _ int) (openai.ChatCompletionResponse, error) {
		if len(req.Tools) == 0 {
			return openai.ChatCompletionResponse{Choices: []openai.ChatCompletionChoice{{FinishReason: openai.FinishReasonStop, Message: openai.ChatCompletionMessage{Role: openai.ChatMessageRoleAssistant, Content: "summary"}}}}, nil
		}
		return openai.ChatCompletionResponse{Choices: []openai.ChatCompletionChoice{{FinishReason: openai.FinishReasonToolCalls, Message: openai.ChatCompletionMessage{
			Role:      openai.ChatMessageRoleAssistant,
			ToolCalls: []openai.ToolCall{{ID: "call-loop", Type: openai.ToolTypeFunction, Function: openai.FunctionCall{Name: "test_tool", Arguments: `{}`}}},
		}}}}, nil
	}
	cfg := &config.Config{}
	cfg.Agent.ContextWindow = 6000
	dispatchCtx := &DispatchContext{Cfg: cfg, LLMClient: client, SessionID: "looper"}
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))

	result, history, err := ExecuteMinimalLoop(context.Background(), client, "primary-model", MinimalSystemPromptBuilder(nil), "use the tool", []openai.Tool{tool}, dispatchCtx, nil, logger, &MinimalLoopOptions{MaxToolRounds: 1})
	if err != nil {
		t.Fatalf("ExecuteMinimalLoop: %v", err)
	}
	if result.Response != "summary" || len(client.requests) != 3 {
		t.Fatalf("result=%+v calls=%d", result, len(client.requests))
	}
	if len(client.requests[len(client.requests)-1].Tools) != 0 {
		t.Fatal("summary request retained tool schemas")
	}
	for _, req := range client.requests {
		if req.MaxTokens != 512 {
			t.Fatalf("tool round or summary did not enforce the route output limit: %d", req.MaxTokens)
		}
	}
	if _, dropped := SanitizeToolMessages(history); dropped != 0 {
		t.Fatalf("summary history contains orphaned tool messages: %d", dropped)
	}
}

func TestExecuteMinimalLoopCancelledBeforeSend(t *testing.T) {
	client := &minimalLoopRouteClient{routes: minimalLoopTestRoutes()}
	cfg := &config.Config{}
	cfg.Agent.ContextWindow = 6000
	dispatchCtx := &DispatchContext{Cfg: cfg, LLMClient: client, SessionID: "looper"}
	ctx, cancel := context.WithCancel(context.Background())
	cancel()

	_, _, err := ExecuteMinimalLoop(ctx, client, "primary-model", MinimalSystemPromptBuilder(nil), "cancelled task", nil, dispatchCtx, nil, slog.New(slog.NewTextHandler(io.Discard, nil)), &MinimalLoopOptions{MaxToolRounds: 0})
	if err == nil {
		t.Fatal("expected cancelled minimal loop to fail")
	}
	if len(client.requests) != 0 {
		t.Fatalf("LLM calls = %d, want 0", len(client.requests))
	}
}

func TestExecuteMinimalLoopAccountsProviderUsageBeforeEmptyChoiceError(t *testing.T) {
	cfg := &config.Config{}
	cfg.Agent.ContextWindow = 6000
	cfg.Budget.Enabled = true
	cfg.Budget.DailyLimitUSD = 10
	tracker := budget.NewTracker(cfg, slog.New(slog.NewTextHandler(io.Discard, nil)), t.TempDir())
	t.Cleanup(tracker.Flush)
	client := &minimalLoopRouteClient{routes: minimalLoopTestRoutes()}
	client.respond = func(openai.ChatCompletionRequest, int) (openai.ChatCompletionResponse, error) {
		return openai.ChatCompletionResponse{Model: "actual-route-model", Usage: openai.Usage{PromptTokens: 41}}, nil
	}
	dc := &DispatchContext{Cfg: cfg, BudgetTracker: tracker}
	result, _, err := ExecuteMinimalLoop(context.Background(), client, "primary-model", "Return an answer.", "Current task", nil, dc, nil, slog.New(slog.NewTextHandler(io.Discard, nil)), &MinimalLoopOptions{MaxToolRounds: 0, BudgetCategory: "writer"})
	if err == nil || !strings.Contains(err.Error(), "empty response") {
		t.Fatalf("error = %v, want empty response", err)
	}
	if result.PromptTokens != 41 || result.CompletionTokens != 0 || result.TotalTokens != 41 {
		t.Fatalf("result usage = (%d,%d,%d), want (41,0,41)", result.PromptTokens, result.CompletionTokens, result.TotalTokens)
	}
	usage := tracker.GetStatus().Models["actual-route-model"]
	if usage.Calls != 1 || usage.InputTokens != 41 || usage.OutputTokens != 0 {
		t.Fatalf("booked usage = %+v, want one provider response", usage)
	}
}

func TestExecuteMinimalLoopDoesNotEstimateWhenNoResponseEvidenceExists(t *testing.T) {
	cfg := &config.Config{}
	cfg.Agent.ContextWindow = 6000
	cfg.Budget.Enabled = true
	cfg.Budget.DailyLimitUSD = 10
	tracker := budget.NewTracker(cfg, slog.New(slog.NewTextHandler(io.Discard, nil)), t.TempDir())
	t.Cleanup(tracker.Flush)
	client := &minimalLoopRouteClient{routes: minimalLoopTestRoutes(), respond: func(openai.ChatCompletionRequest, int) (openai.ChatCompletionResponse, error) {
		return openai.ChatCompletionResponse{}, nil
	}}
	result, _, err := ExecuteMinimalLoop(context.Background(), client, "primary-model", "Return an answer.", "Current task", nil, &DispatchContext{Cfg: cfg, BudgetTracker: tracker}, nil, slog.New(slog.NewTextHandler(io.Discard, nil)), &MinimalLoopOptions{MaxToolRounds: 0})
	if err == nil || result.PromptTokens != 0 || result.CompletionTokens != 0 || result.TotalTokens != 0 {
		t.Fatalf("result=%+v error=%v, want unaccounted empty response", result, err)
	}
	if len(tracker.GetStatus().Models) != 0 {
		t.Fatalf("empty response created budget usage: %+v", tracker.GetStatus().Models)
	}
}

func TestExecuteMinimalLoopAccountsPartialUsageOnProviderError(t *testing.T) {
	cfg := &config.Config{}
	cfg.Agent.ContextWindow = 6000
	cfg.Budget.Enabled = true
	cfg.Budget.DailyLimitUSD = 10
	tracker := budget.NewTracker(cfg, slog.New(slog.NewTextHandler(io.Discard, nil)), t.TempDir())
	t.Cleanup(tracker.Flush)
	partialText := "partial output before cancellation"
	client := &minimalLoopRouteClient{routes: minimalLoopTestRoutes(), respond: func(openai.ChatCompletionRequest, int) (openai.ChatCompletionResponse, error) {
		return openai.ChatCompletionResponse{Model: "actual-route-model", Usage: openai.Usage{PromptTokens: 17}, Choices: []openai.ChatCompletionChoice{{Message: openai.ChatCompletionMessage{Content: partialText}}}}, context.Canceled
	}}
	result, _, err := ExecuteMinimalLoop(context.Background(), client, "primary-model", "Return an answer.", "Current task", nil, &DispatchContext{Cfg: cfg, BudgetTracker: tracker}, nil, slog.New(slog.NewTextHandler(io.Discard, nil)), &MinimalLoopOptions{MaxToolRounds: 0, BudgetCategory: "personal_radio"})
	if !errors.Is(err, context.Canceled) || result.Response != "" {
		t.Fatalf("result=%+v error=%v, want canceled without applying partial output", result, err)
	}
	wantCompletion := estimateTokensForModel(partialText, "actual-route-model")
	if result.PromptTokens != 17 || result.CompletionTokens != wantCompletion || result.TotalTokens != 17+wantCompletion || !result.UsedFallbackEstimate {
		t.Fatalf("partial result usage = %+v, want prompt 17 and estimated partial completion %d", result, wantCompletion)
	}
	usage := tracker.GetStatus().Models["actual-route-model"]
	if usage.Calls != 1 || usage.InputTokens != 17 || usage.OutputTokens != wantCompletion {
		t.Fatalf("budget usage = %+v, want one recorded partial provider response", usage)
	}
}

func TestExecuteMinimalLoopAccountsEmptySummaryResponseBeforeReturning(t *testing.T) {
	cfg := &config.Config{}
	cfg.Agent.ContextWindow = 6000
	cfg.Budget.Enabled = true
	cfg.Budget.DailyLimitUSD = 10
	tracker := budget.NewTracker(cfg, slog.New(slog.NewTextHandler(io.Discard, nil)), t.TempDir())
	t.Cleanup(tracker.Flush)
	client := &minimalLoopRouteClient{routes: minimalLoopTestRoutes(), respond: func(req openai.ChatCompletionRequest, callNumber int) (openai.ChatCompletionResponse, error) {
		if len(req.Tools) == 0 {
			return openai.ChatCompletionResponse{Model: "actual-route-model", Usage: openai.Usage{PromptTokens: 11}}, nil
		}
		return openai.ChatCompletionResponse{Model: "actual-route-model", Usage: openai.Usage{PromptTokens: 5, CompletionTokens: 2, TotalTokens: 7}, Choices: []openai.ChatCompletionChoice{{FinishReason: openai.FinishReasonToolCalls, Message: openai.ChatCompletionMessage{
			Role:      openai.ChatMessageRoleAssistant,
			ToolCalls: []openai.ToolCall{{ID: "call-tool-" + string(rune('0'+callNumber)), Type: openai.ToolTypeFunction, Function: openai.FunctionCall{Name: "test_tool", Arguments: `{}`}}},
		}}}}, nil
	}}
	tool := openai.Tool{Type: openai.ToolTypeFunction, Function: &openai.FunctionDefinition{Name: "test_tool", Parameters: map[string]any{"type": "object"}}}
	result, _, err := ExecuteMinimalLoop(context.Background(), client, "primary-model", "Use the tool.", "Current task", []openai.Tool{tool}, &DispatchContext{Cfg: cfg, BudgetTracker: tracker}, nil, slog.New(slog.NewTextHandler(io.Discard, nil)), &MinimalLoopOptions{MaxToolRounds: 1, BudgetCategory: "looper"})
	if err == nil || !strings.Contains(err.Error(), "empty summary") || len(client.requests) != 3 {
		t.Fatalf("result=%+v error=%v calls=%d, want summary error after two tool rounds", result, err, len(client.requests))
	}
	if result.PromptTokens != 21 || result.CompletionTokens != 4 || result.TotalTokens != 25 {
		t.Fatalf("aggregate usage = (%d,%d,%d), want (21,4,25)", result.PromptTokens, result.CompletionTokens, result.TotalTokens)
	}
	usage := tracker.GetStatus().Models["actual-route-model"]
	if usage.Calls != 3 || usage.InputTokens != 21 || usage.OutputTokens != 4 {
		t.Fatalf("budget usage = %+v, want all three provider responses", usage)
	}
}

func TestExecuteMinimalLoopFailsClosedWhenRequiredToolSchemaCannotFit(t *testing.T) {
	client := &minimalLoopRouteClient{routes: []llm.ModelRoute{{
		ProviderID: "small", ProviderType: "custom", Model: "small-model", Primary: true,
		ContextWindowOverride: 4096, MaxOutputTokensOverride: 1000,
	}}}
	cfg := &config.Config{}
	cfg.Agent.ContextWindow = 4096
	dispatchCtx := &DispatchContext{Cfg: cfg, LLMClient: client, SessionID: "looper"}
	tool := openai.Tool{Type: openai.ToolTypeFunction, Function: &openai.FunctionDefinition{
		Name: "required_large_tool", Description: strings.Repeat("required schema detail ", 5000),
		Parameters: map[string]any{"type": "object"},
	}}

	_, _, err := ExecuteMinimalLoop(context.Background(), client, "small-model", MinimalSystemPromptBuilder(nil), "use the required tool", []openai.Tool{tool}, dispatchCtx, nil, slog.New(slog.NewTextHandler(io.Discard, nil)), &MinimalLoopOptions{MaxToolRounds: 1})
	if !IsContextBudgetExceeded(err) {
		t.Fatalf("error = %v, want context_budget_exceeded", err)
	}
	if len(client.requests) != 0 {
		t.Fatalf("LLM calls = %d, want 0", len(client.requests))
	}
}

func TestExecuteMinimalLoopKeepsRejectedAssistantInHistory(t *testing.T) {
	text := `{"action":"brave_search","query":"LoRa"}`
	cfg := &config.Config{}
	cfg.Agent.ContextWindow = 6000
	client := &minimalLoopRouteClient{routes: minimalLoopTestRoutes()}
	client.respond = func(openai.ChatCompletionRequest, int) (openai.ChatCompletionResponse, error) {
		return openai.ChatCompletionResponse{Choices: []openai.ChatCompletionChoice{{
			Message:      openai.ChatCompletionMessage{Role: openai.ChatMessageRoleAssistant, Content: text},
			FinishReason: openai.FinishReasonStop,
		}}}, nil
	}
	dc := &DispatchContext{Cfg: cfg, SessionID: "looper"}
	result, history, err := ExecuteMinimalLoop(context.Background(), client, "primary-model", "Public answers only", "question", nil, dc, nil, slog.New(slog.NewTextHandler(io.Discard, nil)), &MinimalLoopOptions{MaxToolRounds: 0})
	if err == nil || result.Response != "" {
		t.Fatalf("expected rejected tool text with empty Response: result=%+v err=%v", result, err)
	}
	if LastAssistantPlainText(history) != text {
		t.Fatalf("rejected assistant text missing from history: %#v", history)
	}
}

func TestLastAssistantPlainTextStripsThinking(t *testing.T) {
	got := LastAssistantPlainText([]openai.ChatCompletionMessage{
		{Role: openai.ChatMessageRoleUser, Content: "ignore"},
		{Role: openai.ChatMessageRoleAssistant, Content: "<think>hidden</think>visible answer"},
	})
	if got != "visible answer" {
		t.Fatalf("LastAssistantPlainText = %q", got)
	}
}

func TestMinimalLoopReturnOnToolLimit(t *testing.T) {
	for _, stop := range []bool{false, true} {
		cfg := &config.Config{}
		cfg.Agent.ContextWindow = 6000
		tool := openai.Tool{Type: openai.ToolTypeFunction, Function: &openai.FunctionDefinition{Name: "test_tool", Parameters: map[string]any{"type": "object"}}}
		client := &minimalLoopRouteClient{routes: minimalLoopTestRoutes()}
		client.respond = func(req openai.ChatCompletionRequest, n int) (openai.ChatCompletionResponse, error) {
			choice := openai.ChatCompletionChoice{FinishReason: openai.FinishReasonStop, Message: openai.ChatCompletionMessage{Role: "assistant", Content: "summary"}}
			if n == 1 {
				choice.FinishReason = openai.FinishReasonToolCalls
				choice.Message.Content = ""
				for _, id := range []string{"one", "two"} {
					choice.Message.ToolCalls = append(choice.Message.ToolCalls, openai.ToolCall{ID: id, Type: openai.ToolTypeFunction, Function: openai.FunctionCall{Name: "test_tool", Arguments: `{}`}})
				}
			} else if len(req.Tools) != 0 {
				t.Fatal("summary still has tools")
			}
			return openai.ChatCompletionResponse{Choices: []openai.ChatCompletionChoice{choice}, Usage: openai.Usage{PromptTokens: 20, CompletionTokens: 10, TotalTokens: 30}}, nil
		}
		dc := &DispatchContext{Cfg: cfg, ToolScopeRestricted: true, AllowedTools: map[string]struct{}{"test_tool": {}}}
		opts := &MinimalLoopOptions{MaxToolCalls: 1, MaxToolRounds: 1, ReturnOnToolLimit: stop}
		result, history, err := ExecuteMinimalLoop(t.Context(), client, "primary-model", "Build.", "Test", []openai.Tool{tool}, dc, nil, nil, opts)
		wantRequests, wantText := 2, "summary"
		if stop {
			wantRequests, wantText = 1, ""
		}
		if err != nil || len(client.requests) != wantRequests || result.ToolCalls != 1 || result.TotalTokens != 30*wantRequests || result.Response != wantText {
			t.Fatalf("stop=%v: requests=%d result=%+v err=%v", stop, len(client.requests), result, err)
		}
		if stop && (len(history) < 2 || history[len(history)-2].ToolCallID != "one" || history[len(history)-1].ToolCallID != "two" || !strings.Contains(history[len(history)-1].Content, "tool_call_limit")) {
			t.Fatalf("incomplete batch at the limit: %+v", history)
		}
	}
}

func TestExecuteMinimalLoopNeverReturnsToolText(t *testing.T) {
	for _, text := range []string{
		`<tool_call> <function=brave_search> <parameter=query>Freifunk Mesh Netz Baden-Württemberg 2025</parameter> </function> </tool_call>`,
		`<TOOL_CALL><function=execute_shell>`,
		`&lt;tool_call&gt;&lt;function=brave_search&gt;`,
		`[TOOL_CALL]{"action":"brave_search","query":"LoRa"}[/TOOL_CALL]`,
		`{"name":"brave_search","arguments":{"query":"LoRa"}}`,
		`{"action":"brave_search","query":"LoRa"}`,
		`Searching: {"tool":"brave_search","query":"LoRa"}`,
	} {
		for _, path := range []string{"tool-free", "correction", "summary", "call-limit"} {
			t.Run(path+"/"+text, func(t *testing.T) {
				cfg := &config.Config{}
				cfg.Agent.ContextWindow = 6000
				tool := openai.Tool{Type: openai.ToolTypeFunction, Function: &openai.FunctionDefinition{Name: "test_tool", Parameters: map[string]any{"type": "object"}}}
				client := &minimalLoopRouteClient{routes: minimalLoopTestRoutes()}
				client.respond = func(req openai.ChatCompletionRequest, _ int) (openai.ChatCompletionResponse, error) {
					msg := openai.ChatCompletionMessage{Role: "assistant", Content: text}
					reason := openai.FinishReasonStop
					if (path == "summary" || path == "call-limit") && len(req.Tools) > 0 {
						// Tool-round narration is not a final answer, even when it looks like prose.
						msg.Content = "I will search now."
						msg.ToolCalls = []openai.ToolCall{{ID: "call", Type: openai.ToolTypeFunction, Function: openai.FunctionCall{Name: "test_tool", Arguments: `{}`}}}
						reason = openai.FinishReasonToolCalls
					}
					return openai.ChatCompletionResponse{Choices: []openai.ChatCompletionChoice{{Message: msg, FinishReason: reason}}}, nil
				}
				opts := &MinimalLoopOptions{MaxToolRounds: 1}
				wantRequests, wantCalls := 2, 0
				if path == "tool-free" {
					opts.MaxToolRounds, wantRequests = 0, 1
				} else if path == "summary" {
					wantRequests, wantCalls = 3, 2
				} else if path == "call-limit" {
					opts.MaxToolCalls, wantCalls = 1, 1
				}
				dc := &DispatchContext{Cfg: cfg, ToolScopeRestricted: true, AllowedTools: map[string]struct{}{"test_tool": {}}}
				result, _, err := ExecuteMinimalLoop(context.Background(), client, "primary-model", "Public answers only", "question", []openai.Tool{tool}, dc, nil, slog.New(slog.NewTextHandler(io.Discard, nil)), opts)
				if err == nil || result.Response != "" || len(client.requests) != wantRequests || result.ToolCalls != wantCalls {
					t.Fatalf("tool text escaped or recovery was unbounded: result=%+v requests=%d err=%v", result, len(client.requests), err)
				}
			})
		}
	}
}

func TestMinimalSystemPromptDiscoverHint(t *testing.T) {
	if got := MinimalSystemPromptBuilder(nil); strings.Contains(got, MinimalLoopDiscoverHint) {
		t.Fatalf("a prompt without tools must not carry the discover hint:\n%s", got)
	}
	if got := MinimalSystemPromptBuilder([]string{"filesystem", "invoke_tool"}); strings.Contains(got, MinimalLoopDiscoverHint) {
		t.Fatalf("a prompt without discover_tools must not carry the discover hint:\n%s", got)
	}
	got := MinimalSystemPromptBuilder([]string{"filesystem", "discover_tools"})
	if strings.Count(got, MinimalLoopDiscoverHint) != 1 || !strings.HasSuffix(got, MinimalLoopDiscoverHint+"\n") {
		t.Fatalf("a prompt with discover_tools must end with the discover hint once:\n%s", got)
	}
}
