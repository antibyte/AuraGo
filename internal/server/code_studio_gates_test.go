package server

import (
	"encoding/json"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

// One row per method of every route the IDE overhaul adds. The checks stay valid when a
// handler replaces its not_available answer: they only look at the gate in front of it.
var codeStudioGatedRoutes = []struct {
	method, path, scope string
	op                  desktopOperation
}{
	{"POST", "ai/complete", desktopScopeWrite, desktopWrite},
	{"POST", "ai/edit", desktopScopeWrite, desktopWrite},
	{"POST", "ai/commit-message", desktopScopeWrite, desktopWrite},
	{"POST", "ai/review", desktopScopeWrite, desktopRead},
	{"POST", "ai/pull-request", desktopScopeWrite, desktopRead},
	{"GET", "runs", desktopScopeRead, desktopRead},
	{"POST", "runs", desktopScopeWrite, desktopExecute},
	{"DELETE", "runs/r1", desktopScopeWrite, desktopStop},
	{"POST", "runs/r1/stop", desktopScopeWrite, desktopStop},
	{"GET", "runs/r1/stream?from=0", desktopScopeWrite, desktopExecute},
	{"GET", "ports", desktopScopeRead, desktopRead},
	{"POST", "ports/5173/open", desktopScopeWrite, desktopExecute},
	{"GET", "dap?adapter=go", desktopScopeWrite, desktopExecute},
	{"GET", "tools", desktopScopeRead, desktopRead},
	{"POST", "start", desktopScopeWrite, desktopRead},
	{"POST", "projects", desktopScopeWrite, desktopWrite},
	{"POST", "clone", desktopScopeWrite, desktopExecute},
	{"GET", "history?path=/workspace/a.go", desktopScopeRead, desktopRead},
	{"DELETE", "history", desktopScopeWrite, desktopWrite},
	{"GET", "history/v1", desktopScopeRead, desktopRead},
	{"POST", "history/restore", desktopScopeWrite, desktopWrite},
	{"POST", "checkpoints", desktopScopeWrite, desktopWrite},
	{"GET", "checkpoints", desktopScopeRead, desktopRead},
	{"GET", "checkpoints/c1", desktopScopeRead, desktopRead},
	{"DELETE", "checkpoints/c1", desktopScopeWrite, desktopWrite},
	{"POST", "checkpoints/c1/restore", desktopScopeWrite, desktopWrite},
	{"GET", "conversations", desktopScopeAdmin, desktopRead},
	{"GET", "conversations/conversation1", desktopScopeAdmin, desktopRead},
	{"DELETE", "conversations/conversation1", desktopScopeWrite, desktopWrite},
	{"GET", "files/list", desktopScopeRead, desktopRead},
	{"POST", "file/copy", desktopScopeWrite, desktopWrite},
	{"GET", "git/graph", desktopScopeRead, desktopRead},
	{"GET", "git/operation", desktopScopeRead, desktopRead},
	{"POST", "git/operation", desktopScopeWrite, desktopWrite},
	{"POST", "git/checkout", desktopScopeWrite, desktopWrite},
	{"POST", "git/fetch", desktopScopeWrite, desktopWrite},
	{"GET", "git/file?ref=HEAD&path=a.go", desktopScopeRead, desktopRead},
	{"POST", "git/stage-content", desktopScopeWrite, desktopWrite},
	{"POST", "git/undo-commit", desktopScopeWrite, desktopWrite},
	{"POST", "git/programs", desktopScopeWrite, desktopExecute},
	{"GET", "git/remote", desktopScopeRead, desktopRead},
	{"POST", "git/remote", desktopScopeWrite, desktopWrite},
	{"GET", "git/tag", desktopScopeRead, desktopRead},
	{"POST", "git/tag", desktopScopeWrite, desktopWrite},
	{"POST", "git/resolve", desktopScopeWrite, desktopWrite},
	{"GET", "git/repositories", desktopScopeRead, desktopRead},
}

func TestCodeStudioRoutePermissions(t *testing.T) {
	// The Desktop is disabled in this server, so no handler reaches Docker behind the gate.
	s, readToken, _ := testDesktopPermissionServer(t)
	t.Cleanup(s.closeCodeStudioHistory)
	s.Logger = slog.Default()
	s.Cfg.Docker.Enabled, s.Cfg.VirtualDesktop.CodeStudio.Enabled = true, true
	token, _, err := s.TokenManager.Create("studio", []string{desktopScopeRead, desktopScopeWrite}, nil)
	if err != nil {
		t.Fatal(err)
	}
	admin, _, err := s.TokenManager.Create("chat", []string{desktopScopeAdmin}, nil)
	if err != nil {
		t.Fatal(err)
	}
	mux := http.NewServeMux()
	registerCodeStudioRoutes(mux, s)
	call := func(method, path, bearer string) (int, string) {
		req := httptest.NewRequest(method, "/api/code-studio/"+path, nil)
		req.Header.Set("Origin", "http://"+req.Host)
		if bearer != "" {
			req.Header.Set("Authorization", "Bearer "+bearer)
		}
		rec := httptest.NewRecorder()
		mux.ServeHTTP(rec, req)
		return rec.Code, rec.Body.String()
	}
	reached := func(t *testing.T, who string, status int, body string) {
		t.Helper()
		if strings.Contains(body, `"code":"desktop_disabled"`) {
			return // the last thing that the gate of a socket checks
		}
		switch status {
		case http.StatusUnauthorized, http.StatusForbidden, http.StatusMethodNotAllowed:
			t.Errorf("%s was refused: %d %s", who, status, body)
		case http.StatusNotImplemented:
			var answer map[string]string
			if json.Unmarshal([]byte(body), &answer) != nil || answer["code"] != "not_available" || answer["error"] == "" {
				t.Errorf("%s: 501 body = %s", who, body)
			}
		}
	}
	refused := func(t *testing.T, who string, status int, body string, want int, text string) {
		t.Helper()
		if status != want || !strings.Contains(body, text) {
			t.Errorf("%s = %d %s, want %d %s", who, status, body, want, text)
		}
	}
	for _, route := range codeStudioGatedRoutes {
		t.Run(route.method+" "+route.path, func(t *testing.T) {
			s.Cfg.VirtualDesktop.ReadOnly = false
			status, body := call(route.method, route.path, "")
			refused(t, "a caller without a session", status, body, http.StatusUnauthorized, "unauthorized")

			status, body = call(route.method, route.path, readToken)
			if route.scope == desktopScopeRead {
				reached(t, "a read token", status, body)
			} else {
				refused(t, "a read token", status, body, http.StatusForbidden, "desktop_scope_required")
			}

			status, body = call(route.method, route.path, token)
			token := token
			if route.scope == desktopScopeAdmin { // the chat itself needs it, too
				refused(t, "a read and write token", status, body, http.StatusForbidden, "desktop_scope_required")
				token = admin
				status, body = call(route.method, route.path, token)
			}
			reached(t, "a token with the scope", status, body)

			status, body = call(http.MethodPut, route.path, token)
			refused(t, "PUT", status, body, http.StatusMethodNotAllowed, `"code":"method_not_allowed"`)

			s.Cfg.VirtualDesktop.ReadOnly = true
			status, body = call(route.method, route.path, token)
			if route.op == desktopWrite || route.op == desktopExecute {
				refused(t, "a read-only desktop", status, body, http.StatusForbidden, `"code":"desktop_readonly"`)
			} else {
				reached(t, "a read-only desktop", status, body)
			}
		})
	}
}

func TestCodeStudioSocketGate(t *testing.T) {
	s, _, _ := testDesktopPermissionServer(t)
	s.Cfg.Auth.Enabled = false
	s.Cfg.VirtualDesktop.Enabled, s.Cfg.VirtualDesktop.CodeStudio.Enabled = true, true
	h := codeStudioHandlers{server: s}
	gate := func(query, origin string) (*http.Request, func(), bool, string) {
		req := httptest.NewRequest(http.MethodGet, "/api/code-studio/dap?"+query, nil)
		if origin != "" {
			req.Header.Set("Origin", origin)
		}
		rec := httptest.NewRecorder()
		done, ok := h.permitSocket(rec, req)
		return req, done, ok, rec.Body.String()
	}
	const own = "http://example.com"
	if _, _, ok, body := gate("", own); ok || !strings.Contains(body, "Docker is not enabled") {
		t.Fatalf("local workspace without Docker: ok=%v %s", ok, body)
	}
	if _, done, ok, body := gate("ws=ssh_1", own); !ok {
		t.Fatalf("an SSH workspace needs no Docker: %s", body)
	} else {
		done()
	}
	s.Cfg.Docker.Enabled = true
	for _, origin := range []string{"", "http://evil.example"} {
		if _, _, ok, body := gate("", origin); ok || !strings.Contains(body, "forbidden_origin") {
			t.Fatalf("origin %q: ok=%v %s", origin, ok, body)
		}
	}
	s.dockerTerminalRuns.mu.Lock()
	left := len(s.dockerTerminalRuns.runs)
	s.dockerTerminalRuns.mu.Unlock()
	if left > 0 {
		// The registry forgets a cancelled admission in its own goroutine.
		waitCodeStudioLSP(t, "refused sockets give their admission back", func() bool {
			s.dockerTerminalRuns.mu.Lock()
			defer s.dockerTerminalRuns.mu.Unlock()
			return len(s.dockerTerminalRuns.runs) == 0
		})
	}
	req, done, ok, body := gate("", own)
	if !ok {
		t.Fatalf("own origin was refused: %s", body)
	}
	defer done()
	if req.Context().Err() != nil {
		t.Fatal("the admitted request is already cancelled")
	}
	s.revokeDockerTerminals()
	if req.Context().Err() == nil {
		t.Fatal("a revoked admission must cancel the socket")
	}
}
