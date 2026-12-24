package server

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"
	"testing/synctest"
	"time"

	"aurago/internal/agent"
	"aurago/internal/budget"
	"aurago/internal/config"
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

func (fn wasbasProgramClient) CreateChatCompletionStream(ctx context.Context, req openai.ChatCompletionRequest) (llm.CompletionStream, error) {
	if !req.Stream || len(req.Tools) > 0 {
		return nil, errors.New("expected a tool-free stream")
	}
	code, err := fn(ctx, req)
	if err != nil {
		return nil, err
	}
	finish := openai.FinishReasonStop
	if strings.Contains(code, "partial-marker") {
		finish = openai.FinishReasonLength
	}
	return &wasbasTestStream{ctx: ctx, chunks: []string{code}, finish: finish}, nil
}

type wasbasTestStream struct {
	ctx     context.Context
	chunks  []string
	finish  openai.FinishReason
	wait    <-chan struct{}
	prelude <-chan string
}

func (s *wasbasTestStream) Recv() (openai.ChatCompletionStreamResponse, error) {
	var c openai.ChatCompletionStreamChoice
	if s.prelude != nil {
		select {
		case <-s.ctx.Done():
			return openai.ChatCompletionStreamResponse{}, s.ctx.Err()
		case data, ok := <-s.prelude:
			if ok {
				c.Delta.ReasoningContent = data
				return openai.ChatCompletionStreamResponse{Choices: []openai.ChatCompletionStreamChoice{c}}, nil
			}
			s.prelude = nil
		}
	}
	if len(s.chunks) != 0 {
		c.Delta.Content, s.chunks = s.chunks[0], s.chunks[1:]
		c.Delta.ReasoningContent = "private-reasoning"
	} else if s.finish != "" {
		if s.wait != nil {
			select {
			case <-s.ctx.Done():
				return openai.ChatCompletionStreamResponse{}, s.ctx.Err()
			case <-s.wait:
			}
		}
		c.FinishReason, s.finish = s.finish, ""
	} else {
		return openai.ChatCompletionStreamResponse{}, io.EOF
	}
	return openai.ChatCompletionStreamResponse{Choices: []openai.ChatCompletionStreamChoice{c}}, nil
}

func (*wasbasTestStream) Close() error { return nil }

type wasbasLiveClient struct {
	wasbasProgramClient
	stream func(context.Context, openai.ChatCompletionRequest) *wasbasTestStream
}

func (c wasbasLiveClient) CreateChatCompletionStream(ctx context.Context, req openai.ChatCompletionRequest) (llm.CompletionStream, error) {
	return c.stream(ctx, req), nil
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

const wasbasGeneratorBody = `{"prompt":"Draw the sunset"}`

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
		`{}`, `{"prompt":" "}`, `{"prompt":"x\u0000"}`,
		`{"prompt":"x","files":[]}`, `{"prompt":"x","tools":["shell"]}`,
		`{"prompt":"` + strings.Repeat("x", 4001) + `"}`,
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
		{"auth", "", &llm.LLMError{Category: llm.ErrCategoryAuthError}, 503, 1, "unavailable"},
		{"rate", "", &llm.LLMError{Category: llm.ErrCategoryRateLimit}, 429, 1, "rate_limit"},
		{"timeout", "", context.DeadlineExceeded, 504, 1, "cancelled"},
		{"context", "", &llm.LLMError{Category: llm.ErrCategoryContextLimit}, 422, 1, "context_limit"},
		{"filtered", "", &agent.IncompleteCompletionError{FinishReason: openai.FinishReasonContentFilter}, 403, 1, "withheld"},
		{"missing finish", "", &agent.IncompleteCompletionError{}, 502, 1, "incomplete"},
		{"partial tool", "", &agent.IncompleteCompletionError{FinishReason: openai.FinishReasonLength, HasToolCalls: true}, 502, 1, "incomplete"},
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

// Even syntactically valid text from a length-limited reply must be discarded.
type wasbasCutoffClient struct {
	wasbasProgramClient
}

func (client wasbasCutoffClient) CreateChatCompletion(ctx context.Context, req openai.ChatCompletionRequest) (openai.ChatCompletionResponse, error) {
	resp, err := client.wasbasProgramClient.CreateChatCompletion(ctx, req)
	if strings.Contains(resp.Choices[0].Message.Content, "partial-marker") {
		resp.Choices[0].FinishReason = openai.FinishReasonLength
		resp.Usage = openai.Usage{PromptTokens: 500, CompletionTokens: req.MaxTokens, TotalTokens: req.MaxTokens + 500}
	}
	return resp, err
}

func TestWasBasGenerateOutputLimit(t *testing.T) {
	const prompt = "amiga boingball demo"
	const partial = `Print "partial-marker"`
	const source = "Screen 320, 200\nCircle 100, 100, 36, RGB(240, 40, 50)\nFlip"
	for _, tc := range []struct {
		name, second, want string
		limit              int
	}{
		{"complete", source, "", 32768},
		{"capped", partial, "output_limit", 4096},
		{"compile error on retry", "Print undeclaredValue", "invalid_output", 32768},
	} {
		t.Run(tc.name, func(t *testing.T) {
			var calls int
			client := wasbasCutoffClient{func(_ context.Context, req openai.ChatCompletionRequest) (string, error) {
				calls++
				if len(req.Tools) != 0 || len(req.Messages) != 2 || !strings.Contains(req.Messages[1].Content, prompt) ||
					strings.Contains(req.Messages[1].Content, "partial-marker") {
					t.Fatal("request lost the isolated task or reused a partial draft")
				}
				if req.MaxTokens != min(tc.limit, 28672) {
					t.Fatalf("output reserve %d for limit %d", req.MaxTokens, tc.limit)
				}
				if calls == 1 {
					return partial, nil
				}
				if !strings.Contains(req.Messages[1].Content, "compact") {
					t.Fatal("no shorter answer requested")
				}
				return tc.second, nil
			}}
			s := wasbasGeneratorServer(t, nil)
			s.LLMClient = client
			s.Cfg.LLM.Provider, s.Cfg.LLM.ProviderType = "test", "openai"
			s.Cfg.Providers = []config.ProviderEntry{{ID: "test", Type: "openai", BaseURL: s.Cfg.LLM.BaseURL, Model: s.Cfg.LLM.Model, ContextWindow: 256000, MaxOutputTokens: tc.limit}}
			var log bytes.Buffer
			s.Logger = slog.New(slog.NewTextHandler(&log, nil))
			rr := generateWasBas(s, `{"prompt":"`+prompt+`"}`)
			if calls != 2 || strings.Contains(rr.Body.String(), "partial-marker") || strings.Contains(log.String(), "partial-marker") ||
				strings.Contains(log.String(), prompt) || !strings.Contains(log.String(), "code=output_limit") {
				t.Fatalf("wrong retry or leaked content, calls=%d status=%d", calls, rr.Code)
			}
			if tc.want != "" {
				wantWasBasError(t, rr, 422, tc.want)
				return
			}
			var reply wasbasDraft
			decodeWasBasBody(t, rr, &reply)
			if rr.Code != 200 || reply.Source != source+"\n" {
				t.Fatalf("reply: %d %#v", rr.Code, reply)
			}
		})
	}
}

func TestWasBasGenerateReview(t *testing.T) {
	for _, input := range []string{"' comment", "Print \"test\"\u202e", "```html\nPrint 1\n```", "```basic\nPrint 1\n```\nmore", strings.Repeat("a", wasbasDraftBytes+1)} {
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

func TestWasBasGenerateStream(t *testing.T) {
	for _, tc := range []struct {
		name   string
		finish openai.FinishReason
		want   string
	}{
		{"compiled", openai.FinishReasonStop, "writing activity delta checking done"},
		{"cutoff", openai.FinishReasonLength, "writing activity delta retry activity delta error"},
		{"interrupted", "", "writing activity delta error"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			s := wasbasGeneratorServer(t, nil)
			s.LLMClient = wasbasLiveClient{stream: func(ctx context.Context, req openai.ChatCompletionRequest) *wasbasTestStream {
				if !req.Stream || len(req.Tools) != 0 || strings.Contains(req.Messages[1].Content, "visible") {
					t.Fatal("expected isolated request without tools or a partial response")
				}
				return &wasbasTestStream{ctx: ctx, finish: tc.finish, chunks: []string{
					"<thi", "nk>hidden\nPrint 99\n</think>\n```was", "bas\r", "\nPrint \"visi", "ble\"\r\nSaveData \"a\", \"b\"\n```",
				}}
			}}
			rr := serveWasBas(s, http.MethodPost, "/api/wasbas/generate", wasbasGeneratorBody, map[string]string{"Origin": "http://example.com", "Accept": "text/event-stream"})
			body := rr.Body.String()
			if !rr.Flushed || rr.Header().Get("Content-Type") != "text/event-stream" || rr.Header().Get("Cache-Control") != "no-store" {
				t.Fatalf("stream headers: %d %#v", rr.Code, rr.Header())
			}
			for _, secret := range []string{"private-reasoning", "hidden", "Print 99", "```"} {
				if strings.Contains(body, secret) {
					t.Fatal("leaked internal content into source stream")
				}
			}
			var events []string
			for block := range strings.SplitSeq(strings.TrimSpace(body), "\n\n") {
				var event wasbasGenerationEvent
				if err := json.Unmarshal([]byte(strings.TrimPrefix(block, "data: ")), &event); err != nil {
					t.Fatal(err)
				}
				events = append(events, event.Type)
				switch event.Type {
				case "delta":
					if !strings.HasPrefix(event.Text, "Print \"visible\"\n") {
						t.Fatalf("bad delta %q", event.Text)
					}
				case "done":
					if event.Draft == nil || !slices.Contains(event.Draft.Review, "SaveData") || !strings.Contains(event.Draft.Source, "visible") {
						t.Fatal("invalid draft or missing import review")
					}
				case "error":
					if event.Error != map[string]string{"cutoff": "output_limit", "interrupted": "incomplete"}[tc.name] {
						t.Fatalf("failure %q", event.Error)
					}
				}
			}
			if strings.Join(events, " ") != tc.want {
				t.Fatalf("unexpected events: %v", events)
			}
		})
	}
}

func TestWasBasGenerateStreamDeadline(t *testing.T) {
	for _, mode := range []string{"active", "idle", "silent", "bounded"} {
		t.Run(mode, func(t *testing.T) {
			s := wasbasGeneratorServer(t, nil)
			s.Cfg.LLM.Provider, s.Cfg.LLM.ProviderType = "test", "openai"
			s.Cfg.Providers = []config.ProviderEntry{{ID: "test", Type: "openai", BaseURL: s.Cfg.LLM.BaseURL, Model: s.Cfg.LLM.Model, ContextWindow: 512000, MaxOutputTokens: 128000}}
			s.Cfg.CircuitBreaker.LLMStreamChunkTimeoutSeconds = 30
			synctest.Test(t, func(t *testing.T) {
				calls := 0
				s.LLMClient = wasbasLiveClient{stream: func(ctx context.Context, req openai.ChatCompletionRequest) *wasbasTestStream {
					calls++
					if req.MaxTokens != 65536 {
						t.Fatalf("wide route reserve = %d", req.MaxTokens)
					}
					early := make(chan string)
					go func() {
						defer close(early)
						for i := 0; i < 325 || mode == "bounded"; i++ {
							select {
							case <-ctx.Done():
								return
							case <-time.After(time.Second):
							}
							// Empty keepalives are not progress, even after real output.
							data := ""
							if mode != "silent" && (mode != "idle" || i == 0) {
								data = strings.Repeat("private text ", 8)
							}
							select {
							case early <- data:
							case <-ctx.Done():
								return
							}
						}
					}()
					return &wasbasTestStream{ctx: ctx, prelude: early, chunks: []string{"Print 42\n"}, finish: openai.FinishReasonStop}
				}}
				// Only the model stream runs on the fake clock. The compiler's
				// process-wide concurrency gate belongs to the real clock.
				ctx, cancel := context.WithTimeout(t.Context(), 30*time.Minute)
				defer cancel()
				rr := httptest.NewRecorder()
				live := &wasbasGenerationStream{w: rr, cancel: cancel}
				live.begin(0)
				opts := &agent.MinimalLoopOptions{StreamText: true, MaxOutputTokens: wasbasOutputTokens(gameMakerRouteLimits(s.Cfg)), OnTextDelta: live.receive, OnStreamActivity: live.progress}
				dc := &agent.DispatchContext{Cfg: s.Cfg, LLMClient: s.LLMClient, Broker: agent.NoopBroker{}, MessageSource: "wasbas"}
				start := time.Now()
				result, err := wasbasModelCall(ctx, dc, opts, wasbasProgramPrompt, "Print 42")
				_, code := wasbasGenerationFailure(err)
				duration, body := time.Since(start), rr.Body.String()
				pulses := strings.Count(body, `"type":"activity"`)
				if calls != 1 || strings.Contains(body, "private") {
					t.Fatal("expected one isolated model call without exposing private text")
				}
				switch mode {
				case "active":
					if duration != 325*time.Second || pulses != 65 || err != nil || strings.TrimSpace(result.Response) != "Print 42" || !strings.Contains(body, "Print 42") {
						t.Fatalf("active stream stopped after %v with %d updates: %v", duration, pulses, err)
					}
				case "idle":
					if duration != 31*time.Second || pulses != 1 || code != "stream_idle" {
						t.Fatalf("idle stream: %v, %s, %v", duration, body, err)
					}
				case "silent":
					if duration != 5*time.Minute || pulses != 0 || code != "cancelled" {
						t.Fatalf("silent stream: %v, %s, %v", duration, body, err)
					}
				case "bounded":
					if duration != 20*time.Minute || code != "cancelled" {
						t.Fatalf("unbounded stream: %v, %d updates", duration, pulses)
					}
				}
			})
		})
	}
}
