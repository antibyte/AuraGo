package server

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"sync"
	"testing"
	"time"

	"aurago/internal/agent"
	"aurago/internal/budget"
	"aurago/internal/config"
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

func TestFormaStudioRecoversModelLimit(t *testing.T) {
	s := formaTestServer(t, true)
	s.Cfg.LLM.Provider = "fixture"
	s.Cfg.Providers = []config.ProviderEntry{{
		ID: "fixture", Type: s.Cfg.LLM.ProviderType, BaseURL: s.Cfg.LLM.BaseURL, Model: s.Cfg.LLM.Model,
		ContextWindow: 65536, MaxOutputTokens: 32768,
	}}
	acc, err := s.openForma(t.Context(), formaStudio, true)
	if err != nil {
		t.Fatal(err)
	}
	const prompt = "Ein sehr detailliertes Auto"
	const base = "old = box(1, 1, 1)"
	const model = formaDraftExample + "\ncabin = box(1,0.8,0.4) | move(0,0,0.75)"
	for _, tc := range []struct {
		name        string
		native      bool
		steps       []string
		wantSource  string
		wantReserve int
	}{
		{"keep verified build when summary is truncated", true, []string{"build", "length"}, model, 0},
		{"retry native generation after truncation", true, []string{"length", "retry"}, model, 24576},
		{"retry without accumulated tools after context limit", true, []string{"invalid", "context", "retry"}, model, 4096},
		{"retry tool-free generation after truncation", false, []string{"length", "retry"}, model, 24576},
		{"reject stale build and repeated truncation", true, []string{"build", "invalid", "length", "length"}, "", 0},
	} {
		t.Run(tc.name, func(t *testing.T) {
			client := &formaLimitTestProvider{respond: func(n int, req openai.ChatCompletionRequest) (openai.ChatCompletionChoice, error) {
				if n >= len(tc.steps) {
					t.Fatalf("unexpected call %d", n+1)
				}
				choice := openai.ChatCompletionChoice{Message: openai.ChatCompletionMessage{Role: openai.ChatMessageRoleAssistant}}
				switch step := tc.steps[n]; step {
				case "build", "invalid":
					source := model
					if step == "invalid" {
						source = formaBrokenScene
					}
					args, _ := json.Marshal(map[string]string{"operation": "build", "source": source})
					choice.FinishReason = openai.FinishReasonToolCalls
					choice.Message.ToolCalls = []openai.ToolCall{{
						ID: fmt.Sprintf("build-%d", n), Type: openai.ToolTypeFunction,
						Function: openai.FunctionCall{Name: agent.FormaStudioDraftTool, Arguments: string(args)},
					}}
				case "context":
					return choice, &agent.ContextBudgetExceededError{}
				case "length":
					choice.FinishReason = openai.FinishReasonLength
					choice.Message.Content = "partial = box(1, 1, 1)"
				case "retry":
					if len(req.Tools) != 0 || len(req.Messages) != 2 || req.MaxTokens != tc.wantReserve ||
						strings.Contains(req.Messages[0].Content, "Local reference:") {
						t.Fatalf("retry was not an isolated source request with reserve %d (got %d)", tc.wantReserve, req.MaxTokens)
					}
					user := req.Messages[1].Content
					if !strings.Contains(user, prompt) || !strings.Contains(user, base) ||
						(tc.steps[0] == "invalid" && (!strings.Contains(user, "scene = body | cabin") || !strings.Contains(user, "FORMA_SOURCE"))) {
						t.Fatal("retry lost the task, editable source or latest diagnostics")
					}
					choice.FinishReason = openai.FinishReasonStop
					choice.Message.Content = model
				}
				return choice, nil
			}}
			ctx, cancel := context.WithCancel(t.Context())
			job := &formaJob{view: formaJobView{Status: "queued"}, cancel: cancel}
			s.runFormaJob(ctx, job, acc, formaRouteConfig{cfg: s.Cfg, client: client, native: tc.native}, formaJobInput{
				Name: tc.name, Prompt: prompt, Source: base,
			})
			if tc.wantSource == "" {
				if job.view.Status != "failed" || job.view.Code != "model_limit" || job.view.Model != nil {
					t.Fatalf("incomplete model must fail: %+v", job.view)
				}
			} else if job.view.Status != "completed" || job.view.Model == nil || job.view.Model.Source != tc.wantSource {
				t.Fatalf("valid model was not saved: %+v", job.view)
			}
			if got := int(client.calls.Load()); got != len(tc.steps) {
				t.Fatalf("attempts = %d, want %d", got, len(tc.steps))
			}
		})
	}
}

func TestFormaStudioFinishesDraftAfterNormalStop(t *testing.T) {
	s := formaTestServer(t, true)
	acc, err := s.openForma(t.Context(), formaStudio, true)
	if err != nil {
		t.Fatal(err)
	}
	const prompt = "A highly detailed car"
	const car = formaDraftExample + "\ncabin = box(1, 0.8, 0.4) | move(0, 0, 0.75)"
	for _, tc := range []struct {
		name  string
		steps []string
		want  string
	}{
		{"complete fenced source from native model", []string{"source"}, car},
		{"summary without a build", []string{"stop", "repair"}, car},
		{"summary after an invalid build", []string{"invalid", "stop", "repair"}, car},
		{"repair still invalid", []string{"invalid", "stop", "broken_repair"}, ""},
	} {
		t.Run(tc.name, func(t *testing.T) {
			client := &formaLimitTestProvider{respond: func(n int, req openai.ChatCompletionRequest) (openai.ChatCompletionChoice, error) {
				if n >= len(tc.steps) {
					t.Fatalf("unexpected call %d", n+1)
				}
				reply := openai.ChatCompletionChoice{
					FinishReason: openai.FinishReasonStop,
					Message:      openai.ChatCompletionMessage{Role: openai.ChatMessageRoleAssistant},
				}
				switch tc.steps[n] {
				case "source":
					reply.Message.Content = "```forma-pipe\n" + car + "\n```"
				case "stop":
					reply.Message.Content = "I designed the model."
				case "invalid":
					args, _ := json.Marshal(map[string]string{"operation": "build", "source": formaBrokenScene})
					reply.FinishReason = openai.FinishReasonToolCalls
					reply.Message.ToolCalls = []openai.ToolCall{{
						ID: "broken-car", Type: openai.ToolTypeFunction,
						Function: openai.FunctionCall{Name: agent.FormaStudioDraftTool, Arguments: string(args)},
					}}
				case "repair", "broken_repair":
					if len(req.Tools) != 0 || len(req.Messages) != 2 || !strings.Contains(req.Messages[0].Content, "Local reference:") {
						t.Fatal("repair needs one independent source-only request with the local grammar")
					}
					user := req.Messages[1].Content
					if !strings.Contains(user, prompt) || strings.Contains(user, "I designed the model.") ||
						(tc.steps[0] == "invalid" && (!strings.Contains(user, "scene = body | cabin") || !strings.Contains(user, "FORMA_SOURCE"))) {
						t.Fatal("repair must use the original request and the current build feedback")
					}
					reply.Message.Content = car
					if tc.steps[n] == "broken_repair" {
						reply.Message.Content = formaBrokenScene
					}
				}
				return reply, nil
			}}
			ctx, cancel := context.WithCancel(t.Context())
			job := &formaJob{view: formaJobView{Status: "queued"}, cancel: cancel}
			s.runFormaJob(ctx, job, acc, formaRouteConfig{cfg: s.Cfg, client: client, native: true},
				formaJobInput{Name: "Car", Prompt: prompt})
			if int(client.calls.Load()) != len(tc.steps) {
				t.Fatalf("provider calls = %d, want %d", client.calls.Load(), len(tc.steps))
			}
			if tc.want == "" {
				if job.view.Code != "agent_no_build" || job.view.Model != nil ||
					job.view.Inspection == nil || len(job.view.Inspection.Diagnostics) == 0 {
					t.Fatalf("invalid repair was saved or lost diagnostics: %+v", job.view)
				}
			} else if job.view.Status != "completed" || job.view.Model == nil ||
				job.view.Model.Source != tc.want || len(job.view.Model.Inspection.Parts) != 4 {
				t.Fatalf("complete source was not built and saved: %+v", job.view)
			}
		})
	}
}

type formaLimitTestProvider struct {
	formaTestProvider
	respond func(int, openai.ChatCompletionRequest) (openai.ChatCompletionChoice, error)
	seenCtx func(context.Context)
}

func (p *formaLimitTestProvider) CreateChatCompletion(ctx context.Context, req openai.ChatCompletionRequest) (openai.ChatCompletionResponse, error) {
	if p.seenCtx != nil {
		p.seenCtx(ctx)
	}
	choice, err := p.respond(int(p.calls.Add(1))-1, req)
	if err != nil {
		return openai.ChatCompletionResponse{}, err
	}
	return openai.ChatCompletionResponse{Model: req.Model, Choices: []openai.ChatCompletionChoice{choice}}, nil
}

func formaDraftTestCall(operation, source string, n int) openai.ChatCompletionChoice {
	args, _ := json.Marshal(map[string]string{"operation": operation, "source": source})
	return openai.ChatCompletionChoice{
		FinishReason: openai.FinishReasonToolCalls,
		Message: openai.ChatCompletionMessage{Role: openai.ChatMessageRoleAssistant, ToolCalls: []openai.ToolCall{{
			ID: fmt.Sprintf("draft-%d", n), Type: openai.ToolTypeFunction,
			Function: openai.FunctionCall{Name: agent.FormaStudioDraftTool, Arguments: string(args)},
		}}},
	}
}

func TestFormaStudioKeepsBuildAfterLaterModelFailure(t *testing.T) {
	s := formaTestServer(t, true)
	acc, err := s.openForma(t.Context(), formaStudio, true)
	if err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		name string
		fail error
	}{
		{"provider error", errors.New("status code: 503")},
		{"budget block", budget.ErrCompletionBudgetBlocked},
		{"deadline", context.DeadlineExceeded},
	} {
		t.Run(tc.name, func(t *testing.T) {
			var mu sync.Mutex
			var seen []time.Time
			client := &formaLimitTestProvider{
				respond: func(n int, _ openai.ChatCompletionRequest) (openai.ChatCompletionChoice, error) {
					if n == 0 {
						return formaDraftTestCall("build", formaDraftExample, n), nil
					}
					return openai.ChatCompletionChoice{}, tc.fail
				},
				seenCtx: func(ctx context.Context) {
					if deadline, ok := ctx.Deadline(); ok {
						mu.Lock()
						seen = append(seen, deadline)
						mu.Unlock()
					}
				},
			}
			ctx, cancel := context.WithTimeout(t.Context(), formaJobTimeout)
			defer cancel()
			jobDeadline, _ := ctx.Deadline()
			job := &formaJob{view: formaJobView{Status: "queued"}, cancel: cancel}
			route := formaRouteConfig{cfg: s.Cfg, client: client, native: true}
			s.runFormaJob(ctx, job, acc, route, formaJobInput{Name: "Car", Prompt: "A car"})
			if job.view.Status != "completed" || job.view.Model == nil || job.view.Model.Source != formaDraftExample {
				t.Fatalf("the finished build was lost: %+v", job.view)
			}
			mu.Lock()
			defer mu.Unlock()
			if len(seen) == 0 {
				t.Fatal("provider saw no deadline")
			}
			for _, deadline := range seen {
				if jobDeadline.Sub(deadline) < formaSaveReserve {
					t.Fatalf("provider deadline %v leaves less than %v before %v", deadline, formaSaveReserve, jobDeadline)
				}
			}
			if tc.fail == budget.ErrCompletionBudgetBlocked {
				probe := &formaLimitTestProvider{respond: func(int, openai.ChatCompletionRequest) (openai.ChatCompletionChoice, error) {
					return openai.ChatCompletionChoice{}, tc.fail
				}}
				dc := &agent.DispatchContext{Cfg: s.Cfg}
				_, _, err := agent.ExecuteMinimalLoop(t.Context(), probe, s.Cfg.LLM.Model, "system", "user", nil, dc, nil, s.Logger, &agent.MinimalLoopOptions{})
				if err == nil || !errors.Is(formaJobModelError(t.Context(), err), budget.ErrCompletionBudgetBlocked) {
					t.Fatalf("budget block did not reach formaJobModelError: %v", err)
				}
			}
		})
	}
}

func TestFormaStudioLivePreview(t *testing.T) {
	const base = "base = box(2, 1, 0.3)"
	const complete = formaDraftExample + "\ncabin = box(1, 0.8, 0.4) | move(0, 0, 0.75)"
	const path = "/api/forma/jobs/live-draft"
	for _, tc := range []struct {
		name   string
		native bool
		steps  []string
		saved  bool
	}{
		{"native", true, []string{"base", "invalid", "expanded", "build", "stop"}, true},
		{"text only", false, []string{"sketch", "source"}, true},
		{"preview alone cannot save", true, []string{"base", "stop", "invalid_repair"}, false},
	} {
		t.Run(tc.name, func(t *testing.T) {
			s := formaTestServer(t, true)
			s.Cfg.Agent.ActionPolicy.Enabled = true
			acc, err := s.openForma(t.Context(), formaStudio, true)
			if err != nil {
				t.Fatal(err)
			}
			mux := http.NewServeMux()
			s.registerFormaRoutes(mux)
			ctx, cancel, err := s.beginDesktopBackgroundRun(formaJobTimeout)
			if err != nil {
				t.Fatal(err)
			}
			defer cancel()
			job := &formaJob{view: formaJobView{ID: "live-draft", Status: "queued"}, cancel: cancel, epoch: acc.epoch}
			if err := s.forma.insertJob(job, acc.epoch); err != nil {
				t.Fatal(err)
			}
			readJob := func() formaJobView {
				t.Helper()
				var view formaJobView
				w := formaTestHTTP(t, mux, "GET", path, "", http.StatusOK)
				if err := json.Unmarshal(w.Body.Bytes(), &view); err != nil {
					t.Fatal(err)
				}
				return view
			}
			preview := func(sequence, parts int) {
				t.Helper()
				view := readJob()
				if view.Status != "running" || view.Model != nil || view.Preview == nil ||
					view.Preview.Sequence != sequence || len(view.Preview.Inspection.Parts) != parts {
					t.Fatalf("unexpected draft preview: %+v", view)
				}
				models, err := acc.library.List(ctx, formaOwnerScope, "", 10, 0)
				if err != nil || len(models) != 0 {
					t.Fatalf("provisional model entered the library: %v, %v", models, err)
				}
			}
			checkAssets := func() {
				t.Helper()
				for _, fixture := range []struct{ format, mime, signature string }{
					{"glb", "model/gltf-binary", "glTF"}, {"png", "image/png", "\x89PNG\r\n\x1a\n"},
				} {
					url := path + "/preview/" + fixture.format + "?sequence=1"
					w := formaTestHTTP(t, mux, "GET", url, "", http.StatusOK)
					if w.Header().Get("Cache-Control") != "no-store" || w.Header().Get("Content-Type") != fixture.mime ||
						!strings.HasPrefix(w.Body.String(), fixture.signature) {
						t.Fatalf("invalid provisional %s response: %v", fixture.format, w.Header())
					}
					req := formaTestRequest("GET", url, "")
					req.RemoteAddr = "192.0.2.1:12345"
					w = httptest.NewRecorder()
					mux.ServeHTTP(w, req)
					if w.Code != http.StatusUnauthorized {
						t.Fatalf("unauthenticated preview returned %d", w.Code)
					}
				}
				formaTestHTTP(t, mux, "GET", path+"/preview/forma?sequence=1", "", http.StatusBadRequest)
			}
			client := &formaLimitTestProvider{respond: func(n int, req openai.ChatCompletionRequest) (openai.ChatCompletionChoice, error) {
				if n >= len(tc.steps) {
					t.Fatalf("unexpected call %d", n+1)
				}
				reply := openai.ChatCompletionChoice{
					FinishReason: openai.FinishReasonStop,
					Message:      openai.ChatCompletionMessage{Role: openai.ChatMessageRoleAssistant},
				}
				switch tc.steps[n] {
				case "base":
					if len(req.Tools) != 1 || !strings.Contains(req.Messages[0].Content, "operation preview") {
						t.Fatal("the native agent was not asked to build in stages")
					}
					return formaDraftTestCall("preview", base, n), nil
				case "invalid":
					preview(1, 1)
					checkAssets()
					return formaDraftTestCall("preview", formaBrokenScene, n), nil
				case "expanded":
					preview(1, 1)
					return formaDraftTestCall("preview", formaDraftExample, n), nil
				case "build":
					preview(2, 3)
					formaTestHTTP(t, mux, "GET", path+"/preview/glb?sequence=1", "", http.StatusNotFound)
					return formaDraftTestCall("build", complete, n), nil
				case "stop":
					if tc.saved {
						preview(3, 4)
					} else {
						preview(1, 1)
					}
					reply.Message.Content = "Draft ready."
				case "sketch":
					if len(req.Tools) != 0 || !strings.Contains(req.Messages[0].Content, "first stage") {
						t.Fatal("expected a bounded tool-free sketch")
					}
					reply.Message.Content = base
				case "source", "invalid_repair":
					preview(1, 1)
					if len(req.Tools) != 0 ||
						!strings.Contains(req.Messages[1].Content, "<external_data>\n"+base+"\n</external_data>") {
						t.Fatal("the final source request did not include the checked stage as data")
					}
					reply.Message.Content = complete
					if tc.steps[n] == "invalid_repair" {
						reply.Message.Content = formaBrokenScene
					}
				}
				return reply, nil
			}}
			s.runFormaJob(ctx, job, acc, formaRouteConfig{cfg: s.Cfg, client: client, native: tc.native},
				formaJobInput{Name: "Car", Prompt: "Build a car with wheels and a cabin."})
			view := readJob()
			if view.Preview != nil || int(client.calls.Load()) != len(tc.steps) {
				t.Fatalf("job did not retire its live preview: %+v", view)
			}
			formaTestHTTP(t, mux, "GET", path+"/preview/glb?sequence=1", "", http.StatusNotFound)
			if tc.saved {
				if view.Status != "completed" || view.Model == nil || view.Model.Source != complete || view.Model.Revision != 1 {
					t.Fatalf("expected the final build as the only library revision: %+v", view)
				}
			} else if view.Status != "failed" || view.Code != "agent_no_build" || view.Model != nil {
				t.Fatalf("a provisional stage was treated as a final model: %+v", view)
			}
		})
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
