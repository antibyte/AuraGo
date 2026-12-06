package server

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"testing"

	"aurago/internal/agent"
	"aurago/internal/budget"
	"aurago/internal/llm"

	"github.com/sashabaranov/go-openai"
)

type formaRepairProvider struct {
	formaTestProvider
	t           *testing.T
	replacement string
	finalBuild  string
}

const formaBrokenScene = "body = box(4, 2, 1)\ncabin = box(2, 1.8, 0.8) | move(0, 0, 0.9)\nscene = body | cabin"

func (p *formaRepairProvider) CreateChatCompletion(_ context.Context, req openai.ChatCompletionRequest) (openai.ChatCompletionResponse, error) {
	n := p.calls.Add(1)
	choice := openai.ChatCompletionChoice{Message: openai.ChatCompletionMessage{Role: openai.ChatMessageRoleAssistant}}
	switch {
	case n <= 8:
		if len(req.Tools) != 1 || !strings.Contains(req.Messages[0].Content, formaDraftExample) {
			p.t.Fatal("missing Forma tool or multipart reference")
		}
		args := map[string]string{"operation": "build", "source": formaBrokenScene}
		switch n {
		case 1:
			args = map[string]string{"operation": "reference"}
		case 4, 7:
			args["source"] = "probe = box(1, 1, 1)"
		case 8:
			if p.finalBuild != "" {
				args["source"] = p.finalBuild
			}
		}
		data, _ := json.Marshal(args)
		choice.FinishReason = openai.FinishReasonToolCalls
		choice.Message.ToolCalls = []openai.ToolCall{{ID: fmt.Sprintf("draft-%d", n), Type: openai.ToolTypeFunction, Function: openai.FunctionCall{Name: agent.FormaStudioDraftTool, Arguments: string(data)}}}
	case n == 9:
		user := req.Messages[len(req.Messages)-1].Content
		if len(req.Tools) != 0 || len(req.Messages) != 2 || !strings.Contains(user, "detailed car") ||
			!strings.Contains(user, "scene = body | cabin") || !strings.Contains(user, "FORMA_SOURCE") || strings.Contains(user, "probe =") {
			p.t.Fatal("expected isolated repair with the original request and only the latest failed draft and diagnostics")
		}
		choice.FinishReason = openai.FinishReasonStop
		choice.Message.Content = p.replacement
		if p.replacement == "" {
			choice.FinishReason = openai.FinishReasonToolCalls
			choice.Message.ToolCalls = []openai.ToolCall{{ID: "forbidden", Type: openai.ToolTypeFunction,
				Function: openai.FunctionCall{Name: agent.FormaStudioDraftTool, Arguments: `{"operation":"build","source":"probe = box(1, 1, 1)"}`}}}
		}
	default:
		p.t.Fatal("repair exceeded the original request limit")
	}
	return openai.ChatCompletionResponse{Model: req.Model, Choices: []openai.ChatCompletionChoice{choice}}, nil
}

func TestFormaStudioRepairAfterToolLimit(t *testing.T) {
	s := formaTestServer(t, true)
	acc, err := s.openForma(t.Context(), formaStudio, true)
	if err != nil {
		t.Fatal(err)
	}
	run := func(client llm.ChatClient, prompt string) formaJobView {
		t.Helper()
		ctx, cancel := context.WithCancel(t.Context())
		job := &formaJob{view: formaJobView{Status: "queued"}, cancel: cancel}
		s.runFormaJob(ctx, job, acc, formaRouteConfig{cfg: s.Cfg, client: client, native: true}, formaJobInput{Name: prompt, Prompt: prompt})
		return job.view
	}
	first := run(&formaTestProvider{}, "A cube")
	if first.Status != "completed" || first.Model == nil {
		t.Fatalf("first job failed: %+v", first)
	}
	car := formaDraftExample + "\ncabin = box(1, 0.8, 0.4) | move(0, 0, 0.75)"
	provider := &formaRepairProvider{t: t, replacement: car}
	second := run(provider, "A detailed car")
	if second.Status != "completed" || second.Model == nil || second.Model.ID == first.Model.ID ||
		second.Model.Source != car || len(second.Model.Inspection.Parts) != 4 || provider.calls.Load() != 9 {
		t.Fatalf("second job failed to save the complete replacement: %+v", second)
	}
	failed := run(&formaRepairProvider{t: t, replacement: formaBrokenScene}, "Another detailed car")
	if failed.Code != "agent_no_build" || failed.Model != nil || failed.Inspection == nil || len(failed.Inspection.Diagnostics) == 0 {
		t.Fatalf("missing build diagnostics: %+v", failed)
	}
	malformed := run(&formaRepairProvider{t: t}, "A detailed car with invalid tool output")
	if malformed.Code != "model_response_invalid" || malformed.Model != nil || malformed.Inspection == nil || len(malformed.Inspection.Diagnostics) == 0 {
		t.Fatalf("unexpected tool call must preserve the last build error: %+v", malformed)
	}
	models, err := acc.library.List(t.Context(), formaOwnerScope, "", 10, 0)
	if err != nil || len(models) != 2 {
		t.Fatalf("expected exactly the two completed models, got %d: %v", len(models), err)
	}
	valid := &formaRepairProvider{t: t, finalBuild: car}
	if view := run(valid, "A detailed car ready at the limit"); view.Status != "completed" || view.Model == nil || view.Model.Source != car || valid.calls.Load() != 8 {
		t.Fatalf("valid final build required extra work: %+v", view)
	}
}

func TestFormaJobModelError(t *testing.T) {
	for _, tc := range []struct {
		err  error
		code string
	}{
		{errFormaRoute, "provider_unavailable"},
		{context.DeadlineExceeded, "timeout"},
		{context.Canceled, "cancelled"},
		{budget.ErrCompletionBudgetBlocked, "budget_blocked"},
		{budget.ErrCompletionBudgetUnavailable, "budget_unavailable"},
		{agent.ErrUnexpectedToolCallText, "model_response_invalid"},
		{&agent.IncompleteCompletionError{FinishReason: openai.FinishReasonLength}, "model_limit"},
		{&agent.IncompleteCompletionError{FinishReason: openai.FinishReasonContentFilter}, "model_response_invalid"},
		{&agent.ContextBudgetExceededError{}, "model_limit"},
		{errors.New("private upstream detail"), "model_request_failed"},
	} {
		err := formaJobModelError(t.Context(), fmt.Errorf("request: %w", tc.err))
		_, code, message := formaError(err)
		if code != tc.code || strings.Contains(message, "private upstream detail") {
			t.Errorf("error %T mapped to %q / %q, want %q", tc.err, code, message, tc.code)
		}
	}
}
