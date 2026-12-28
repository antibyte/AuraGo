package server

import (
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"aurago/internal/config"
	"aurago/internal/llm"
	"aurago/internal/memory"
	"aurago/internal/security"
	"aurago/internal/systemguard"

	"github.com/sashabaranov/go-openai"
)

func systemGuardTestServer() (*Server, *http.ServeMux) {
	cfg := &config.Config{}
	cfg.Server.Host = "127.0.0.1"
	cfg.VirtualDesktop.Enabled = true
	s := &Server{Cfg: cfg}
	mux := http.NewServeMux()
	registerSystemGuardRoutes(mux, s)
	return s, mux
}

func systemGuardTestRequest(mux http.Handler, method, path, peer, origin string, body io.Reader) *httptest.ResponseRecorder {
	req := httptest.NewRequest(method, "http://localhost"+systemGuardAPI+path, body)
	req.RemoteAddr = peer
	if origin != "" {
		req.Header.Set("Origin", origin)
	}
	rec := httptest.NewRecorder()
	mux.ServeHTTP(rec, req)
	return rec
}

func TestSystemGuardRoutes(t *testing.T) {
	s, mux := systemGuardTestServer()
	const local = "127.0.0.1:1234"
	state := systemGuardTestRequest(mux, http.MethodGet, "/state", local, "", nil)
	if state.Code != http.StatusOK || state.Header().Get("Cache-Control") != "no-store" {
		t.Fatalf("state returned %d %s", state.Code, state.Body.String())
	}
	for _, check := range []struct {
		method, path, peer, origin, body string
		want                             int
	}{
		{"GET", "/state", "192.0.2.100:1234", "", "", 403},
		{"POST", "/scans", local, "http://elsewhere.test", "", 403},
		{"POST", "/scans", local, "", "", 403},
		{"POST", "/scans", local, "http://localhost", `{"target":"elsewhere.test"}`, 400},
	} {
		rec := systemGuardTestRequest(mux, check.method, check.path, check.peer, check.origin, strings.NewReader(check.body))
		if rec.Code != check.want {
			t.Errorf("%s %s: got %d %s, want %d", check.method, check.path, rec.Code, rec.Body.String(), check.want)
		}
	}

	ctx, cancel := context.WithCancel(context.Background())
	defer cancel()
	if !s.systemGuard.start(&systemGuardScan{ID: "existing", Phase: "checking", cancel: cancel}) {
		t.Fatal("could not reserve the test scan")
	}
	if rec := systemGuardTestRequest(mux, "POST", "/scans", local, "http://localhost", nil); rec.Code != http.StatusConflict {
		t.Fatalf("second scan returned %d %s", rec.Code, rec.Body.String())
	}
	s.Cfg.VirtualDesktop.ReadOnly = true
	if rec := systemGuardTestRequest(mux, "POST", "/scans", local, "http://localhost", nil); rec.Code != http.StatusForbidden {
		t.Fatalf("start in read-only returned %d %s", rec.Code, rec.Body.String())
	}
	if rec := systemGuardTestRequest(mux, "POST", "/scans/existing/cancel", local, "http://localhost", nil); rec.Code != http.StatusNoContent || ctx.Err() == nil {
		t.Fatalf("stop in read-only returned %d %s", rec.Code, rec.Body.String())
	}
}

func TestSystemGuardRequiresBothAdminScopes(t *testing.T) {
	s, mux := systemGuardTestServer()
	auth, _, _ := testDesktopPermissionServer(t)
	s.replaceTokenManager(auth.currentTokenManager())
	for _, tc := range []struct {
		scopes []string
		want   int
	}{
		{[]string{"admin"}, http.StatusForbidden},
		{[]string{desktopScopeAdmin}, http.StatusForbidden},
		{[]string{"admin", desktopScopeAdmin}, http.StatusOK},
	} {
		token, _, err := s.currentTokenManager().Create("fixture", tc.scopes, nil)
		if err != nil {
			t.Fatal(err)
		}
		req := httptest.NewRequest(http.MethodGet, systemGuardAPI+"/state", nil)
		req.Header.Set("Authorization", "Bearer "+token)
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		if rec.Code != tc.want {
			t.Errorf("scopes %v: got %d want %d", tc.scopes, rec.Code, tc.want)
		}
	}
}

func TestSystemGuardGuardianAudit(t *testing.T) {
	s, mux := systemGuardTestServer()
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	path := filepath.Join(t.TempDir(), "systemguard.sqlite")
	stm, err := memory.NewSQLiteMemory(path, logger)
	if err != nil {
		t.Fatal(err)
	}
	s.ShortTermMem = stm
	stop := s.observeSystemGuard(context.Background())
	security.ReportGuardianIngressBlock("telegram", security.ScanResult{
		Level: security.ThreatHigh, Patterns: []string{"private-test-fragment", "instruction_override"},
	})
	security.ReportGuardianDecision("desktop", "tool_call", "execute_shell", "run", security.GuardianResult{
		Decision: security.DecisionQuarantine, Reason: "fail-safe: LLM error: context deadline exceeded, private-test-fragment",
	})
	stop()
	if err := stm.Close(); err != nil {
		t.Fatal(err)
	}
	stm, err = memory.NewSQLiteMemory(path, logger)
	if err != nil {
		t.Fatal(err)
	}
	defer stm.Close()
	s.ShortTermMem = stm

	rec := systemGuardTestRequest(mux, "GET", "/events?source=desktop&decision=quarantine", "127.0.0.1:1234", "", nil)
	if rec.Code != http.StatusOK || !strings.Contains(rec.Body.String(), `"reason":"timeout"`) ||
		!strings.Contains(rec.Body.String(), `"tool":"execute_shell"`) || strings.Contains(rec.Body.String(), "private-test-fragment") ||
		strings.Contains(rec.Body.String(), "telegram") {
		t.Fatalf("filtered events = %d %s", rec.Code, rec.Body.String())
	}
	rec = systemGuardTestRequest(mux, "GET", "/events?source=telegram", "127.0.0.1:1234", "", nil)
	if !strings.Contains(rec.Body.String(), `"rule":"instruction_override"`) || strings.Contains(rec.Body.String(), "private-test-fragment") {
		t.Fatalf("local decision rule = %s", rec.Body.String())
	}
}

func TestSystemGuardScanWithoutModel(t *testing.T) {
	_, mux := systemGuardTestServer()
	const local = "127.0.0.1:1234"
	rec := systemGuardTestRequest(mux, "POST", "/scans", local, "http://localhost", nil)
	if rec.Code != http.StatusAccepted {
		t.Fatalf("scan start = %d %s", rec.Code, rec.Body.String())
	}
	// Allow the full 100-second operation budget, including slow OS probes.
	for deadline := time.Now().Add(105 * time.Second); time.Now().Before(deadline); time.Sleep(100 * time.Millisecond) {
		rec = systemGuardTestRequest(mux, "GET", "/state", local, "", nil)
		var state struct{ Last, Outcome *systemGuardScan }
		if err := json.Unmarshal(rec.Body.Bytes(), &state); err != nil {
			t.Fatal(err)
		}
		if state.Outcome != nil && state.Outcome.Phase != "completed" {
			t.Fatalf("scan terminated without a report: %s", state.Outcome.Phase)
		}
		if state.Last != nil {
			report := state.Last.Report
			if state.Last.Phase != "completed" || report == nil || len(report.Checks) < 6 ||
				state.Last.Review != "unavailable" && state.Last.Review != "not_needed" {
				t.Fatalf("scan publication = %+v", state.Last)
			}
			checks := map[string]bool{}
			for _, check := range report.Checks {
				checks[check.ID] = true
			}
			if !checks["backup"] || !checks["binary_integrity"] || !checks["ui_integrity"] || checks["radar"] {
				t.Fatal("manual scan missing evidence or consulted Radar without opt-in")
			}
			return
		}
	}
	t.Fatal("native scan did not publish its report")
}

func TestSystemGuardReviewAcceptsOnlyFindingIDs(t *testing.T) {
	findings := []systemguard.Finding{{ID: "f1"}, {ID: "f2"}}
	for _, tc := range []struct {
		text string
		ok   bool
	}{
		{`{"priority":["f2","f1"]}`, true},
		{`{"priority":[]}`, true},
		{`{"priority":["f3"]}`, false},
		{`{"priority":["f1","f1"]}`, false},
		{`{"priority":["f1"],"commands":["example"]}`, false},
		{`{"priority":["f1"]} {}`, false},
	} {
		if _, ok := parseSystemGuardPriority(tc.text, findings); ok != tc.ok {
			t.Errorf("parse priority validity for %s = %v, want %v", tc.text, ok, tc.ok)
		}
	}
}

type systemGuardTestChatClient struct {
	llm.ChatClient
	request openai.ChatCompletionRequest
}

func (c *systemGuardTestChatClient) CreateChatCompletion(_ context.Context, request openai.ChatCompletionRequest) (openai.ChatCompletionResponse, error) {
	c.request = request
	return openai.ChatCompletionResponse{Choices: []openai.ChatCompletionChoice{{
		Message:      openai.ChatCompletionMessage{Content: `{"priority":["f1"]}`},
		FinishReason: openai.FinishReasonStop,
	}}}, nil
}

func TestSystemGuardReviewSendsOnlyRuleEvidence(t *testing.T) {
	s, _ := systemGuardTestServer()
	s.Cfg.LLM.Model = "gpt-4.1-mini"
	client := &systemGuardTestChatClient{}
	priority, status := s.reviewSystemGuard(context.Background(), s.Cfg, client, []systemguard.Finding{{
		ID: "f1", Code: "listener_scope_drift", Severity: SevWarning,
		Title: "private process name", Description: "private listener address",
	}})
	if status != "completed" || len(priority) != 1 || priority[0] != "f1" {
		t.Fatalf("agent review = %v, %s", priority, status)
	}
	if len(client.request.Tools) != 0 || len(client.request.Messages) != 2 {
		t.Fatal("review must be a tool-free completion")
	}
	if data := client.request.Messages[1].Content; data != `[{"id":"f1","code":"listener_scope_drift","severity":"warning"}]` {
		t.Fatalf("unexpected model input: %q", data)
	}
}
