package server

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/sashabaranov/go-openai"

	"aurago/internal/budget"
	"aurago/internal/config"
	"aurago/internal/desktop"
)

// What the page learns about the AI: before a request from GET /status, and after a turn
// that broke from the code in llm_stream_done.

func studioAIState(t *testing.T, h codeStudioHandlers) map[string]any {
	t.Helper()
	rec := httptest.NewRecorder()
	h.handleStatus(rec, httptest.NewRequest(http.MethodGet, "/api/code-studio/status", nil))
	var reply struct {
		Status     string         `json:"status"`
		CodeStudio map[string]any `json:"code_studio"`
		AI         map[string]any `json:"ai"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &reply); err != nil || rec.Code != 200 || reply.Status != "ok" || reply.CodeStudio["state"] == nil {
		t.Fatalf("status: %d %s (%v)", rec.Code, rec.Body, err)
	}
	for _, private := range []string{"127.0.0.1", "api_key", "base_url", "http://"} {
		if text := studioJSON(t, reply.AI); strings.Contains(text, private) {
			t.Fatalf("%q is in %s", private, text)
		}
	}
	return reply.AI
}

func TestCodeStudioStatusAboutAI(t *testing.T) {
	h, model, _ := studioAIHandlers(t)
	s := h.server
	s.Cfg.Budget.Enabled, s.Cfg.Budget.DailyLimitUSD, s.Cfg.Budget.Enforcement = true, 1, "partial"
	s.Cfg.Budget.DefaultCost = config.ModelCostRates{InputPerMillion: 1000, OutputPerMillion: 1000}
	s.BudgetTracker = budget.NewTracker(s.Cfg, s.Logger, t.TempDir())
	want := studioBody{"available": true, "provider": "main", "model": "main-model", "agent_model": "main-model", "agent_enabled": false, "budget_blocked": false}
	check := func(when string) {
		t.Helper()
		if got := studioJSON(t, studioAIState(t, h)); got != studioJSON(t, want) {
			t.Errorf("%s:\ngot  %s\nwant %s", when, got, studioJSON(t, want))
		}
	}
	check("at first")

	if err := s.DesktopService.SetSetting(t.Context(), "agent.provider", "fast", desktop.SourceUser); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = s.DesktopService.Close() }) // these settings lead to another service
	s.Cfg.VirtualDesktop.Enabled, s.Cfg.VirtualDesktop.AllowAgentControl, s.Cfg.Tools.VirtualDesktop.Enabled = true, true, true
	want["provider"], want["model"], want["agent_model"], want["agent_enabled"] = "fast", "fast-model", "fast-model", true
	check("with a provider for the agent")

	s.BudgetTracker.RecordForCategory("chat", "main-model", 1_000_000, 0)
	want["budget_blocked"] = true
	check("without budget")

	if err := s.DesktopService.SetSetting(t.Context(), "agent.provider", "", desktop.SourceUser); err != nil {
		t.Fatal(err)
	}
	next := *s.Cfg // a server that was never set up has a client, but nothing to ask
	next.LLM.Provider, next.LLM.Model, next.LLM.BaseURL = "", "", ""
	s.CfgMu.Lock()
	s.Cfg = &next
	s.cfgSnapshot.Store(&next)
	s.CfgMu.Unlock()
	want["available"], want["provider"], want["model"], want["agent_model"] = false, "", "", ""
	check("without a model")
	next.FallbackLLM.Enabled, next.FallbackLLM.Provider, next.FallbackLLM.Model, next.FallbackLLM.BaseURL = true, "spare", "spare-model", "http://127.0.0.1:1"
	want["available"], want["provider"], want["model"], want["agent_model"] = true, "spare", "spare-model", "spare-model"
	check("with a fallback only")
	next.FallbackLLM.Enabled = false
	s.BudgetTracker = nil
	studioAICall(t, h.handleAIComplete, studioBody{"prefix": "a"}, 409, "ai_provider_unavailable")
	if n := len(model.seen()); n != 0 {
		t.Fatalf("%d calls", n)
	}
}

func TestDesktopTurnErrorCode(t *testing.T) {
	for err, want := range map[error]string{
		fmt.Errorf("blocked: %w", budget.ErrCompletionBudgetBlocked): "ai_budget",
		errDesktopNoModel: "ai_provider_unavailable",
		fmt.Errorf("x: %w", errChosenProviderUnavailable):                    "ai_provider_unavailable",
		fmt.Errorf("model stream interrupted: %w", context.DeadlineExceeded): "turn_timeout",
		errors.New("request failed: context deadline exceeded"):              "turn_timeout",
		context.Canceled:                                    "turn_failed",
		&openai.APIError{HTTPStatusCode: 401}:               "turn_failed",
		errors.New("disk full"):                             "turn_failed",
		codeStudioAIError(404, "checkpoint_not_found", "x"): "checkpoint_not_found",
	} {
		if got := desktopTurnErrorCode(err); got != want {
			t.Errorf("%v: %q, want %q", err, got, want)
		}
	}
}

// Every way a turn can break ends with a code, in the answer and for the other windows of
// the session. The text is the one the chat of the desktop has always shown.
func TestBrokenTurnHasACode(t *testing.T) {
	b := newStudioTurnBench(t)
	s := b.server
	var failure error
	b.model.answer = func(context.Context, openai.ChatCompletionRequest) (openai.ChatCompletionMessage, error) {
		return openai.ChatCompletionMessage{}, failure
	}
	const private = "sk-hunter2 at https://api.example.org"
	broken := func(code string, chat map[string]any) {
		t.Helper()
		events := b.turn(t.Context(), "hello", chat)
		done, ok := studioEventNamed(events, "llm_stream_done")
		var payload LLMStreamDonePayload
		if err := json.Unmarshal([]byte(done.Raw), &payload); err != nil || !ok || !events[len(events)-1].Done {
			t.Fatalf("%s: %+v", code, events)
		}
		text, _ := studioEventNamed(events, "error_recovery")
		if payload.Code != code || payload.FinishReason != "error" || payload.Error == "" || text.Detail == "" || strings.Contains(done.Raw, "hunter2") {
			t.Fatalf("%s: %s, text %q", code, done.Raw, text.Detail)
		}
	}
	desk, studio := map[string]any{"source": "desktop-chat"}, studioChat(b.one, "conversation1")
	failure = &openai.APIError{HTTPStatusCode: 401, Message: private}
	broken("turn_failed", studio)
	broken("turn_failed", desk)
	failure = fmt.Errorf("%s: %w", private, context.DeadlineExceeded)
	broken("turn_timeout", studio)

	s.Cfg.Budget.Enabled, s.Cfg.Budget.DailyLimitUSD, s.Cfg.Budget.Enforcement = true, 1, "full"
	s.Cfg.Budget.DefaultCost = config.ModelCostRates{InputPerMillion: 1000, OutputPerMillion: 1000}
	s.BudgetTracker = budget.NewTracker(s.Cfg, s.Logger, t.TempDir())
	s.BudgetTracker.RecordForCategory("chat", "test-model", 1_000_000, 0)
	broken("ai_budget", studio)
	s.BudgetTracker, s.Cfg.Budget.Enabled = nil, false

	asked := len(b.model.requests)
	s.Cfg.LLM.Model, s.Cfg.LLM.BaseURL = "", ""
	broken("ai_provider_unavailable", studio)
	broken("ai_provider_unavailable", desk)
	if len(b.model.requests) != asked {
		t.Fatal("a turn without a model asked one")
	}
}
