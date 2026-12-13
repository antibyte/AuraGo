package server

import (
	"context"
	"errors"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"
	"time"

	"aurago/internal/budget"
	"aurago/internal/llm"
	openai "github.com/sashabaranov/go-openai"
)

type wasbasProgramClient func(context.Context, openai.ChatCompletionRequest) (string, error)

func (fn wasbasProgramClient) CreateChatCompletion(ctx context.Context, req openai.ChatCompletionRequest) (openai.ChatCompletionResponse, error) {
	code, err := fn(ctx, req)
	return openai.ChatCompletionResponse{Choices: []openai.ChatCompletionChoice{{
		FinishReason: openai.FinishReasonStop,
		Message:      openai.ChatCompletionMessage{Role: "assistant", Content: code},
	}}}, err
}

func (wasbasProgramClient) CreateChatCompletionStream(context.Context, openai.ChatCompletionRequest) (llm.CompletionStream, error) {
	return nil, errors.New("unexpected stream")
}

func wasbasGeneratorServer(t *testing.T, model wasbasProgramClient) *Server {
	t.Helper()
	s, _, _ := testDesktopPermissionServer(t)
	configureDesktopAppsHandlerTest(t, s)
	s.Cfg.Auth.Enabled = false
	s.Cfg.LLM.Model = "test"
	s.LLMClient = model
	return s
}

const wasbasGeneratorBody = `{"prompt":"Draw the sunset","confirm_cost":true}`

func generateWasBas(s *Server, body string) *httptest.ResponseRecorder {
	return serveWasBas(s, http.MethodPost, "/api/wasbas/generate", body, map[string]string{"Origin": "http://example.com"})
}

func TestWasBasGenerateProgram(t *testing.T) {
	var requests []openai.ChatCompletionRequest
	s := wasbasGeneratorServer(t, func(_ context.Context, req openai.ChatCompletionRequest) (string, error) {
		requests = append(requests, req)
		if len(requests) == 1 {
			return "Print missingSun", nil
		}
		return "```basic\r\nPrint \"Sunset\"\r\n```", nil
	})
	rr := generateWasBas(s, wasbasGeneratorBody)
	if rr.Code != 200 || rr.Header().Get("Cache-Control") != "no-store" || len(requests) != 2 {
		t.Fatalf("generation: %d %s, %d model calls", rr.Code, rr.Body.String(), len(requests))
	}
	var reply wasbasDraft
	decodeWasBasBody(t, rr, &reply)
	if reply.Source != "Print \"Sunset\"\n" || reply.Review == nil || len(reply.Review) != 0 {
		t.Fatalf("draft = %+v", reply)
	}
	for i, req := range requests {
		if len(req.Tools) > 0 || len(req.Messages) != 2 || req.Messages[0].Role != "system" ||
			strings.Contains(req.Messages[0].Content, "Draw the sunset") || req.Messages[1].Role != "user" ||
			!strings.Contains(req.Messages[1].Content, "Draw the sunset") {
			t.Fatalf("call %d was not isolated", i)
		}
	}
	repair := requests[1].Messages[1].Content
	if !strings.Contains(repair, "WB2001") || !strings.Contains(repair, "missingSun") {
		t.Fatal("repair missed the draft or compiler diagnostic")
	}
}

func TestWasBasGeneratePermissions(t *testing.T) {
	s := wasbasGeneratorServer(t, func(context.Context, openai.ChatCompletionRequest) (string, error) {
		t.Fatal("denied generation reached the provider")
		return "", nil
	})
	for _, body := range []string{
		`{}`, `{"prompt":"x"}`, `{"prompt":"x","confirm_cost":false}`, `{"prompt":" ","confirm_cost":true}`,
		`{"prompt":"x","confirm_cost":true,"files":[]}`, `{"prompt":"x","confirm_cost":true,"tools":["shell"]}`,
		`{"prompt":"` + strings.Repeat("x", 4001) + `","confirm_cost":true}`,
	} {
		if rr := generateWasBas(s, body); rr.Code != 400 {
			t.Errorf("malformed request: %d", rr.Code)
		}
	}
	for _, origin := range []string{"", "https://other.invalid"} {
		if rr := serveWasBas(s, "POST", "/api/wasbas/generate", wasbasGeneratorBody, map[string]string{"Origin": origin}); rr.Code != 403 {
			t.Errorf("origin %q: %d", origin, rr.Code)
		}
	}
	if rr := serveWasBas(s, "GET", "/api/wasbas/generate", "", nil); rr.Code != 405 {
		t.Errorf("method: %d", rr.Code)
	}
	s.Cfg.Auth.Enabled = true
	if rr := generateWasBas(s, wasbasGeneratorBody); rr.Code != 401 {
		t.Errorf("missing session: %d", rr.Code)
	}
	s.Cfg.Auth.Enabled = false
	s.Cfg.VirtualDesktop.ReadOnly = true
	if rr := generateWasBas(s, wasbasGeneratorBody); rr.Code != 403 {
		t.Errorf("read only: %d", rr.Code)
	}
	s.Cfg.VirtualDesktop.ReadOnly = false
	s.LLMClient = nil
	wantWasBasError(t, generateWasBas(s, wasbasGeneratorBody), 503, "unavailable")
}

func TestWasBasGenerateFailures(t *testing.T) {
	for _, tc := range []struct {
		name, source string
		err          error
		code, calls  int
		want         string
	}{
		{"compiler", "Print undeclaredValue", nil, 422, 2, "invalid_output"},
		{"empty", "  ", nil, 422, 1, "invalid_output"},
		{"provider", "", errors.New("private upstream error"), 502, 1, "provider_failed"},
		{"budget", "", budget.ErrCompletionBudgetBlocked, 429, 1, "budget_blocked"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			calls := 0
			s := wasbasGeneratorServer(t, func(context.Context, openai.ChatCompletionRequest) (string, error) {
				calls++
				return tc.source, tc.err
			})
			rr := generateWasBas(s, wasbasGeneratorBody)
			if rr.Code != tc.code || !strings.Contains(rr.Body.String(), tc.want) || calls != tc.calls ||
				strings.Contains(rr.Body.String(), "private upstream") || strings.Contains(rr.Body.String(), "undeclaredValue") {
				t.Fatalf("got %d %s, calls %d", rr.Code, rr.Body.String(), calls)
			}
		})
	}
}

func TestWasBasGenerateReview(t *testing.T) {
	for _, input := range []string{"' comment", "Print \"test\"\u202e", "```html\nPrint 1\n```", "```basic\nPrint 1\n```\nmore", strings.Repeat("a", 65537)} {
		if wasbasGeneratedSource(input) != "" {
			t.Error("accepted invalid output")
		}
	}
	s := wasbasGeneratorServer(t, func(context.Context, openai.ChatCompletionRequest) (string, error) {
		return "If HostCan(\"agent\") Then Print AgentAsk(\"Hello\")\nSaveData \"key\", \"value\"", nil
	})
	rr := generateWasBas(s, wasbasGeneratorBody)
	var reply wasbasDraft
	decodeWasBasBody(t, rr, &reply)
	if rr.Code != 200 || !slices.Contains(reply.Review, "AgentAsk") || !slices.Contains(reply.Review, "SaveData") {
		t.Fatalf("missing sensitive imports: %d %s", rr.Code, rr.Body.String())
	}
}

func TestWasBasGenerateCancellation(t *testing.T) {
	started := make(chan struct{})
	s := wasbasGeneratorServer(t, func(ctx context.Context, _ openai.ChatCompletionRequest) (string, error) {
		close(started)
		<-ctx.Done()
		return "Print 42", nil
	})
	mux := http.NewServeMux()
	registerWasBasRoutes(mux, s)
	call := func(ctx context.Context) *httptest.ResponseRecorder {
		r := httptest.NewRequestWithContext(ctx, "POST", "/api/wasbas/generate", strings.NewReader(wasbasGeneratorBody))
		r.Header.Set("Origin", "http://example.com")
		rr := httptest.NewRecorder()
		mux.ServeHTTP(rr, r)
		return rr
	}
	ctx, cancel := context.WithTimeout(t.Context(), 10*time.Second)
	defer cancel()
	done := make(chan *httptest.ResponseRecorder, 1)
	go func() { done <- call(ctx) }()
	select {
	case <-started:
	case rr := <-done:
		t.Fatalf("first request: %d %s", rr.Code, rr.Body.String())
	case <-ctx.Done():
		t.Fatal("model call did not start")
	}
	wantWasBasError(t, call(ctx), 429, "busy")
	cancel()
	select {
	case rr := <-done:
		wantWasBasError(t, rr, 504, "cancelled")
	case <-time.After(3 * time.Second):
		t.Fatal("model did not stop on cancellation")
	}
}
