package server

import (
	"context"
	"encoding/json"
	"errors"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"aurago/internal/agent"
	"aurago/internal/config"
	"aurago/internal/forma"
	"aurago/internal/llm"

	"github.com/sashabaranov/go-openai"
)

func formaTestServer(t *testing.T, desktopEnabled bool) *Server {
	t.Helper()
	cfg := &config.Config{}
	cfg.Directories.DataDir = filepath.Join(t.TempDir(), "data")
	cfg.Forma = config.FormaConfig{Enabled: true, AgentRead: true, AgentWrite: true}
	cfg.VirtualDesktop.Enabled = desktopEnabled
	cfg.LLM.Model = "gpt-4.1-mini"
	cfg.LLM.ProviderType = "openai"
	cfg.LLM.BaseURL = "https://api.openai.com/v1"
	cfg.LLM.UseNativeFunctions = true
	s := &Server{Cfg: cfg, Logger: slog.New(slog.DiscardHandler)}
	t.Cleanup(s.closeForma)
	return s
}

func formaTestRequest(method, path, body string) *http.Request {
	r := httptest.NewRequest(method, "http://localhost"+path, strings.NewReader(body))
	r.RemoteAddr = "127.0.0.1:23456"
	r.Header.Set("Content-Type", "application/json")
	r.Header.Set("Origin", "http://localhost")
	return r
}

func formaTestHTTP(t *testing.T, mux *http.ServeMux, method, path, body string, status int) *httptest.ResponseRecorder {
	t.Helper()
	w := httptest.NewRecorder()
	mux.ServeHTTP(w, formaTestRequest(method, path, body))
	if w.Code != status {
		t.Fatalf("%s %s returned %d, want %d: %s", method, path, w.Code, status, w.Body)
	}
	return w
}

func formaTestUpdate(s *Server, edit func(*config.Config)) {
	old := s.ConfigSnapshot()
	next := old.Clone()
	edit(next)
	s.CfgMu.Lock()
	defer s.CfgMu.Unlock()
	s.Cfg = next
	s.cfgSnapshot.Store(next)
	s.updateFormaPolicy(old, next)
}

func TestFormaChatWithoutDesktop(t *testing.T) {
	s := formaTestServer(t, false)
	release := agent.RegisterFormaChatHandler(s.dispatchFormaChat)
	t.Cleanup(release)
	cfg := s.ConfigSnapshot()
	if !agent.RuntimeToolFeatureFlags(agent.RunConfig{Config: cfg, MessageSource: "web_chat", SessionID: "default", FormaWebOwner: true}).FormaEnabled {
		t.Fatal("Forma should be advertised to the authenticated owner with Desktop disabled")
	}
	if agent.RuntimeToolFeatureFlags(agent.RunConfig{Config: cfg, MessageSource: "web_chat", SessionID: "default"}).FormaEnabled {
		t.Fatal("Forma schema should not be advertised to untrusted requests")
	}
	dc := &agent.DispatchContext{Cfg: cfg, Logger: s.Logger, MessageSource: "web_chat", SessionID: "default", FormaWebOwner: true}
	run := func(arguments string, want agent.ToolResultStatus) string {
		t.Helper()
		tc := agent.NativeToolCallToToolCall(openai.ToolCall{Type: openai.ToolTypeFunction,
			Function: openai.FunctionCall{Name: "forma_model", Arguments: arguments}}, s.Logger)
		out := agent.DispatchToolCallResult(context.Background(), &tc, dc, "Please create a Forma model.")
		if out.Status != want {
			t.Fatalf("Forma dispatch status %s, want %s: %s", out.Status, want, out.Output)
		}
		return out.Output
	}
	run(`{"operation":"create","name":"Invalid"}`, agent.ToolResultFailed)
	source := "\nunits(\"cm\")\nbase = box(2, 4, 6)\n\n"
	data, _ := json.Marshal(map[string]string{"operation": "create", "name": "Socket", "source": source})
	run(string(data), agent.ToolResultSuccess)

	acc, err := s.openForma(context.Background(), formaChat, false)
	if err != nil {
		t.Fatal(err)
	}
	models, err := acc.library.List(context.Background(), formaOwnerScope, "Socket", 10, 0)
	if err != nil || len(models) != 1 {
		t.Fatalf("tool did not save model: %+v %v", models, err)
	}
	model := models[0]
	read, _ := json.Marshal(map[string]any{"operation": "read", "id": model.ID, "revision": model.Revision})
	if out := run(string(read), agent.ToolResultSuccess); !strings.Contains(out, `"source":`) ||
		!strings.Contains(out, "base = box(2, 4, 6)") || strings.Count(out, "<external_data>") != 1 {
		t.Fatalf("editable source must stay readable inside one boundary: %s", out)
	}
	export, _ := json.Marshal(map[string]any{"operation": "export", "id": model.ID, "revision": model.Revision, "format": "forma"})
	if out := run(string(export), agent.ToolResultSuccess); !strings.Contains(out, "/artifacts/forma?revision=1") {
		t.Fatalf("pinned export missing from tool result: %s", out)
	}
	mux := http.NewServeMux()
	s.registerFormaRoutes(mux)
	w := formaTestHTTP(t, mux, "GET", "/api/forma/models/"+model.ID+"/artifacts/forma?revision=1", "", http.StatusOK)
	if w.Body.String() != source {
		t.Fatalf("export did not preserve the exact source: %q", w.Body.String())
	}
	dc.FormaWebOwner = false
	run(string(read), agent.ToolResultDenied)
	formaTestUpdate(s, func(cfg *config.Config) { cfg.Forma.ReadOnly = true })
	formaTestHTTP(t, mux, "GET", "/api/forma/models/"+model.ID+"/artifacts/forma?revision=1", "", http.StatusOK)
	formaTestHTTP(t, mux, "POST", "/api/forma/selftest", "{}", http.StatusOK)
	formaTestUpdate(s, func(cfg *config.Config) { cfg.Forma.AgentRead = false })
	formaTestHTTP(t, mux, "GET", "/api/forma/models/"+model.ID+"/artifacts/forma?revision=1", "", http.StatusServiceUnavailable)
}

type formaTestProvider struct {
	calls atomic.Int32
}

func (p *formaTestProvider) CreateChatCompletion(ctx context.Context, req openai.ChatCompletionRequest) (openai.ChatCompletionResponse, error) {
	if err := ctx.Err(); err != nil {
		return openai.ChatCompletionResponse{}, err
	}
	choice := openai.ChatCompletionChoice{Message: openai.ChatCompletionMessage{Role: openai.ChatMessageRoleAssistant}}
	switch p.calls.Add(1) {
	case 1:
		if len(req.Tools) != 1 || req.Tools[0].Function.Name != "forma_studio_draft" {
			return openai.ChatCompletionResponse{}, errors.New("expected only the Forma draft tool")
		}
		choice.FinishReason = openai.FinishReasonToolCalls
		choice.Message.ToolCalls = []openai.ToolCall{{ID: "build-1", Type: openai.ToolTypeFunction,
			Function: openai.FunctionCall{Name: "forma_studio_draft", Arguments: `{"operation":"build","source":"part = box(1, 1, 1)"}`}}}
	case 2:
		choice.FinishReason = openai.FinishReasonStop
		choice.Message.Content = "Built a cube."
	default:
		return openai.ChatCompletionResponse{}, errors.New("unexpected model call")
	}
	return openai.ChatCompletionResponse{Model: req.Model, Choices: []openai.ChatCompletionChoice{choice}}, nil
}

func (*formaTestProvider) CreateChatCompletionStream(context.Context, openai.ChatCompletionRequest) (llm.CompletionStream, error) {
	return nil, errors.New("unexpected streaming request")
}

func TestFormaStudioPromptSavesBuiltRevision(t *testing.T) {
	s := formaTestServer(t, true)
	s.Cfg.Agent.ActionPolicy.Enabled = true
	provider := &formaTestProvider{}
	s.LLMClient = provider
	mux := http.NewServeMux()
	s.registerFormaRoutes(mux)
	start := formaTestHTTP(t, mux, "POST", "/api/forma/jobs", `{"prompt":"Make a cube","name":"Small cube"}`, http.StatusAccepted)
	var view formaJobView
	if err := json.Unmarshal(start.Body.Bytes(), &view); err != nil || view.ID == "" {
		t.Fatalf("job start = %s, %v", start.Body, err)
	}
	path := "/api/forma/jobs/" + view.ID
	for deadline := time.Now().Add(20 * time.Second); time.Now().Before(deadline); {
		got := formaTestHTTP(t, mux, "GET", path, "", http.StatusOK)
		if err := json.Unmarshal(got.Body.Bytes(), &view); err != nil {
			t.Fatal(err)
		}
		if view.Status == "completed" {
			break
		}
		if view.Status == "failed" || view.Status == "cancelled" {
			t.Fatalf("job terminated: %s", got.Body)
		}
		time.Sleep(20 * time.Millisecond)
	}
	if view.Model == nil || view.Model.Revision != 1 || view.Model.Source != formaSmokeSource || provider.calls.Load() != 2 {
		t.Fatalf("job did not persist model: %+v, calls=%d", view, provider.calls.Load())
	}
	w := formaTestHTTP(t, mux, "GET", "/api/forma/models/"+view.Model.ID+"/artifacts/glb?revision=1", "", http.StatusOK)
	if !strings.HasPrefix(w.Body.String(), "glTF") || w.Header().Get("Content-Type") != "model/gltf-binary" {
		t.Fatalf("persisted GLB was not served, type=%q", w.Header().Get("Content-Type"))
	}
	formaTestHTTP(t, mux, "PUT", "/api/forma/models/"+view.Model.ID,
		`{"revision":1,"source":"part = box(2, 2, 2)"}`, http.StatusOK)
	formaTestHTTP(t, mux, "PUT", "/api/forma/models/"+view.Model.ID,
		`{"revision":1,"source":"part = box(3, 3, 3)"}`, http.StatusConflict)
}

type formaLateProvider struct {
	formaTestProvider
	started chan struct{}
	release chan struct{}
}

func (p *formaLateProvider) CreateChatCompletion(_ context.Context, req openai.ChatCompletionRequest) (openai.ChatCompletionResponse, error) {
	n := int(p.calls.Add(1))
	if n == 1 {
		return openai.ChatCompletionResponse{Model: req.Model, Choices: []openai.ChatCompletionChoice{
			formaDraftTestCall("preview", formaSmokeSource, n),
		}}, nil
	}
	close(p.started)
	<-p.release
	return openai.ChatCompletionResponse{Model: req.Model, Choices: []openai.ChatCompletionChoice{
		formaDraftTestCall("build", formaSmokeSource, n),
	}}, nil
}

func TestFormaStudioRejectsPublicationAfterStopOrRevocation(t *testing.T) {
	for _, action := range []string{"stop", "revoke"} {
		t.Run(action, func(t *testing.T) {
			s := formaTestServer(t, true)
			ctx := t.Context()
			acc, err := s.openForma(ctx, formaStudio, true)
			if err != nil {
				t.Fatal(err)
			}
			model, _, err := acc.buildAndSave(ctx, "", 0, "Original", "part = box(2, 2, 2)")
			if err != nil {
				t.Fatal(err)
			}
			client := &formaLateProvider{started: make(chan struct{}), release: make(chan struct{})}
			t.Cleanup(func() {
				select {
				case <-client.release:
				default:
					close(client.release)
				}
			})
			s.LLMClient = client
			mux := http.NewServeMux()
			s.registerFormaRoutes(mux)
			body, _ := json.Marshal(formaJobInput{Prompt: "Make the part smaller", ID: model.ID, Revision: model.Revision})
			start := formaTestHTTP(t, mux, "POST", "/api/forma/jobs", string(body), http.StatusAccepted)
			var view formaJobView
			if err := json.Unmarshal(start.Body.Bytes(), &view); err != nil {
				t.Fatal(err)
			}
			select {
			case <-client.started:
			case <-time.After(15 * time.Second):
				t.Fatal("model did not reach the second stage")
			}
			path := "/api/forma/jobs/" + view.ID
			formaTestHTTP(t, mux, "GET", path+"/preview/glb?sequence=1", "", http.StatusOK)
			switch action {
			case "stop":
				formaTestHTTP(t, mux, "DELETE", path, "", http.StatusOK)
				formaTestHTTP(t, mux, "GET", path+"/preview/glb?sequence=1", "", http.StatusNotFound)
			case "revoke":
				formaTestUpdate(s, func(cfg *config.Config) { cfg.Forma.ReadOnly = true })
				formaTestHTTP(t, mux, "GET", path+"/preview/glb?sequence=1", "", http.StatusForbidden)
			}
			close(client.release)
			finished := false
			for deadline := time.Now().Add(10 * time.Second); time.Now().Before(deadline); {
				s.forma.jobsMu.Lock()
				job := s.forma.jobs[view.ID]
				finished = job.done
				view = job.view
				s.forma.jobsMu.Unlock()
				if finished {
					break
				}
				time.Sleep(20 * time.Millisecond)
			}
			if !finished || view.Status != "cancelled" || view.Model != nil || view.Preview != nil {
				t.Fatalf("job did not terminate without a model: %+v", view)
			}
			var latest forma.Revision
			got := formaTestHTTP(t, mux, "GET", "/api/forma/models/"+model.ID, "", http.StatusOK)
			if err := json.Unmarshal(got.Body.Bytes(), &latest); err != nil || latest.Revision != model.Revision || latest.Source != model.Source {
				t.Fatalf("late model changed the original revision: %s (%v)", got.Body, err)
			}
		})
	}
}

func TestFormaHTTPTrustBoundary(t *testing.T) {
	s := formaTestServer(t, true)
	mux := http.NewServeMux()
	s.registerFormaRoutes(mux)
	for _, tt := range []struct {
		name string
		edit func(*http.Request)
		want int
	}{
		{"local_owner", func(*http.Request) {}, http.StatusOK},
		{"remote", func(r *http.Request) { r.RemoteAddr = "192.0.2.1:12345" }, http.StatusUnauthorized},
		{"forwarded", func(r *http.Request) { r.Header.Set("X-Forwarded-For", "192.0.2.1") }, http.StatusUnauthorized},
		{"host_spoof", func(r *http.Request) { r.Host = "other.example" }, http.StatusUnauthorized},
		{"forged_origin", func(r *http.Request) { r.Header.Set("Origin", "https://other.example") }, http.StatusForbidden},
	} {
		t.Run(tt.name, func(t *testing.T) {
			req := formaTestRequest("POST", "/api/forma/selftest", "{}")
			tt.edit(req)
			if got := s.formaChatOwner(req, "admin"); got != (tt.want == http.StatusOK) {
				t.Fatalf("normal chat owner check = %v", got)
			}
			w := httptest.NewRecorder()
			mux.ServeHTTP(w, req)
			if w.Code != tt.want {
				t.Fatalf("status = %d, want %d: %s", w.Code, tt.want, w.Body)
			}
		})
	}
	formaTestHTTP(t, mux, "GET", "/api/forma/models/missing", "", http.StatusNotFound)
	secret := strings.Repeat("a", 64)
	formaTestUpdate(s, func(cfg *config.Config) {
		cfg.Auth.Enabled, cfg.Auth.SessionSecret = true, secret
	})
	req := formaTestRequest("GET", "/api/forma/status", "")
	req.RemoteAddr = "192.0.2.1:12345"
	req.AddCookie(&http.Cookie{Name: sessionCookieName, Value: createSessionValue(secret, time.Now().Add(time.Hour))})
	w := httptest.NewRecorder()
	mux.ServeHTTP(w, req)
	if w.Code != http.StatusOK {
		t.Fatalf("signed owner session refused: %d / %s", w.Code, w.Body)
	}
}
