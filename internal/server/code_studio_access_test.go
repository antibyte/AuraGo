package server

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"regexp"
	"runtime"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"aurago/internal/config"
	"aurago/internal/desktop"
	"aurago/internal/security"

	"github.com/gorilla/websocket"
)

// codeStudioTestAccess is what permitSocket adds for a caller who may do everything.
func codeStudioTestAccess(ctx context.Context) context.Context {
	cfg := &config.Config{}
	cfg.VirtualDesktop.Enabled, cfg.VirtualDesktop.CodeStudio.Enabled = true, true
	return context.WithValue(ctx, codeStudioAccessKey{}, &codeStudioAccess{server: &Server{Cfg: cfg}, remote: true})
}

// accessTestInput collects what reaches a program.
type accessTestInput struct {
	mu   sync.Mutex
	text strings.Builder
}

func (i *accessTestInput) Write(p []byte) (int, error) {
	i.mu.Lock()
	defer i.mu.Unlock()
	return i.text.Write(p)
}

func (i *accessTestInput) String() string {
	i.mu.Lock()
	defer i.mu.Unlock()
	return i.text.String()
}

type accessTestLineDocker struct {
	fakeCodeStudioDockerAPI
	input accessTestInput
}

func (d *accessTestLineDocker) Exec(_ context.Context, _ string, cmd []string, _ time.Duration) (codeStudioExecResult, error) {
	_, _ = io.WriteString(&d.input, cmd[2])
	return codeStudioExecResult{Output: "ok\n"}, nil
}

// accessTest is a server with a login and one program behind a socket.
type accessTest struct {
	*runTestServer
	cookie *http.Cookie
	token  string
	id     string // of the token

	path  string // of the socket
	input func() string
	send  func(conn *websocket.Conn, text string) error
	run   string
}

func (a *accessTest) dial(t *testing.T, url string, credential http.Header) *websocket.Conn {
	t.Helper()
	credential.Set("Origin", url)
	conn, resp, err := websocket.DefaultDialer.Dial("ws"+strings.TrimPrefix(url, "http")+a.path, credential)
	if err != nil {
		t.Fatalf("dial %s: %v %+v", a.path, err, resp)
	}
	t.Cleanup(func() { _ = conn.Close() })
	return conn
}

func (a *accessTest) withCookie() http.Header { return http.Header{"Cookie": {a.cookie.String()}} }

func (a *accessTest) login(valid time.Duration) {
	a.cookie = &http.Cookie{Name: sessionCookieName, Value: createSessionValue(a.Cfg.Auth.SessionSecret, time.Now().Add(valid))}
}

// configure publishes a changed configuration as the settings page does.
func (a *accessTest) configure(change func(cfg *config.Config)) {
	next := *a.ConfigSnapshot()
	change(&next)
	a.CfgMu.Lock()
	defer a.CfgMu.Unlock()
	a.replaceConfigSnapshot(&next)
}

var accessTestSockets = []string{"run stream", "terminal", "line terminal", "SSH terminal", "language server", "debugger"}

func newAccessTest(t *testing.T, socket string) (*accessTest, string) {
	t.Helper()
	a := &accessTest{runTestServer: newRunTestServer(t)}
	t.Cleanup(func() {
		waitCodeStudioLSP(t, "the goroutines of the sockets", func() bool { return accessTestGoroutines() == 0 })
	})
	h := codeStudioHandlers{server: a.Server, docker: a.docker}
	binary := func(conn *websocket.Conn, text string) error {
		return conn.WriteMessage(websocket.BinaryMessage, []byte(text))
	}
	a.send = binary
	collect := func(source io.Reader) {
		input := &accessTestInput{}
		a.input = input.String
		go func() { _, _ = io.Copy(input, source) }()
	}
	var begin func()
	switch socket {
	case "run stream":
		run, p := a.start(t, `{"command":"cat","pty":true}`)
		a.run, a.input = run.ID, p.received
		a.path = "/api/code-studio/runs/" + run.ID + "/stream"
	case "terminal":
		engine := newCodeStudioTTYEngine(0)
		a.Cfg.Docker.Host = newContainerDockerAPI(t, engine.ServeHTTP)
		svc, _, err := a.getDesktopService(t.Context()) // a new one for this host
		if err != nil {
			t.Fatal(err)
		}
		t.Cleanup(func() { _ = svc.Close() })
		svc.CodeContainer().SetDockerClient(&fakeServerCodeContainerDocker{
			containers: []desktop.CodeDockerContainer{{ID: "code-1", Names: []string{"/aurago-code-studio"}}},
			inspectByName: map[string]desktop.CodeDockerInspect{
				"code-1": {ID: "code-1", State: desktop.CodeDockerState{Running: true}, NetworkMode: "none"}},
		})
		h.docker = nil
		a.path = "/api/code-studio/terminal"
		begin = func() {
			select {
			case shell := <-engine.streams:
				t.Cleanup(func() { _ = shell.Close() })
				collect(shell)
			case <-time.After(20 * time.Second):
				t.Fatal("the shell did not start")
			}
		}
	case "line terminal":
		docker := &accessTestLineDocker{}
		h.docker, a.input = docker, docker.input.String
		a.path = "/api/code-studio/terminal"
		a.send = func(conn *websocket.Conn, text string) error { return binary(conn, text+"\r") }
	case "SSH terminal":
		f := startCodeStudioSSHFixture(t)
		input := &accessTestInput{}
		f.typed, a.input = input, input.String
		h.remote = newCodeStudioRemote(f.testDial(t), a.Logger)
		t.Cleanup(h.remote.pool.closeAll)
		if err := f.adminSFTP(t).MkdirAll("/srv/app"); err != nil {
			t.Fatal(err)
		}
		store, err := h.workspaceStore(t.Context())
		if err != nil {
			t.Fatal(err)
		}
		rec, err := store.Upsert(t.Context(), "dev1", "/srv/app", "", nil)
		if err != nil {
			t.Fatal(err)
		}
		a.path = "/api/code-studio/terminal?ws=" + rec.ID
	case "language server":
		docker := newLSPTestDocker()
		h.docker = docker
		a.path = "/api/code-studio/lsp?lang=go"
		a.send = func(conn *websocket.Conn, text string) error { return conn.WriteJSON(text) }
		begin = func() { collect(waitCodeStudioLSPStream(t, docker).inR) }
	case "debugger":
		env := newDAPTestServer(t)
		a.runTestServer, h = &env.runTestServer, env.handler
		input := &accessTestInput{}
		a.input = input.String
		a.path = "/api/code-studio/dap?adapter=python&session=" + dapTestID(1)
		a.send = func(conn *websocket.Conn, text string) error {
			return conn.WriteJSON(map[string]any{"seq": 1, "type": "request", "command": "evaluate", "arguments": map[string]string{"expression": text}})
		}
		begin = func() {
			conn := env.adapter(t).connection(t)
			go func() {
				for message := range conn.got {
					if !strings.Contains(message, `"disconnect"`) { // the bridge ends the program itself
						_, _ = io.WriteString(input, message)
					}
				}
			}()
		}
	}

	vault, err := security.NewVault(strings.Repeat("d", 64), t.TempDir()+"/vault.bin")
	if err != nil {
		t.Fatal(err)
	}
	if a.TokenManager, err = security.NewTokenManager(vault, t.TempDir()+"/tokens.bin"); err != nil {
		t.Fatal(err)
	}
	token, meta, err := a.TokenManager.Create("studio", []string{desktopScopeAdmin}, nil)
	if err != nil {
		t.Fatal(err)
	}
	a.token, a.id = token, meta.ID
	if err := os.MkdirAll(a.Cfg.Directories.DataDir, 0o700); err != nil { // for the revoked sessions
		t.Fatal(err)
	}
	a.initConfigSnapshot()
	a.configure(func(cfg *config.Config) { cfg.Auth.Enabled = true })
	a.login(time.Hour)

	mux := http.NewServeMux()
	mux.HandleFunc("/api/code-studio/terminal", h.handleTerminal)
	mux.HandleFunc("/api/code-studio/lsp", h.handleLSP)
	mux.HandleFunc("/api/code-studio/dap", h.handleDAP)
	mux.HandleFunc("/api/code-studio/runs/{id}/stream", h.handleRunStream)
	mux.HandleFunc("/api/auth/activity", handleAuthActivity(a.Server))
	srv := httptest.NewServer(mux)
	t.Cleanup(srv.Close)
	if begin != nil {
		inner := begin
		var once sync.Once
		send := a.send
		a.send = func(conn *websocket.Conn, text string) error { once.Do(inner); return send(conn, text) }
	}
	return a, srv.URL
}

func accessTestGoroutines() int {
	stacks := make([]byte, 4<<20)
	count := 0
	for _, stack := range strings.Split(string(stacks[:runtime.Stack(stacks, true)]), "\n\n") {
		if strings.Contains(stack, "server.(*codeStudioSocket") || strings.Contains(stack, "server.(*codeStudioAccess)") {
			count++
		}
	}
	return count
}

func (a *accessTest) requireInput(t *testing.T, conn *websocket.Conn, text string) {
	t.Helper()
	if err := a.send(conn, text); err != nil {
		t.Fatal(err)
	}
	waitCodeStudioLSP(t, "the input "+text, func() bool { return strings.Contains(a.input(), text) })
}

// requireEnd sends more input at once, waits for the close frame and checks that the
// program got nothing after the event.
func (a *accessTest) requireEnd(t *testing.T, conn *websocket.Conn, code int) {
	t.Helper()
	before, began := a.input(), time.Now()
	_ = a.send(conn, "AFTER")
	_ = conn.SetReadDeadline(began.Add(20 * time.Second))
	for {
		_, _, err := conn.ReadMessage()
		if err == nil {
			_ = a.send(conn, "AFTER")
			continue
		}
		var closed *websocket.CloseError
		if !errors.As(err, &closed) || closed.Code != code || closed.Text == "" {
			t.Fatalf("close = %v, want %d with a reason", err, code)
		}
		break
	}
	if took := time.Since(began); took > 3*time.Second { // below 1 s, but test machines are busy
		t.Fatalf("the socket ended after %s", took)
	} else {
		t.Logf("the socket ended after %s", took.Round(time.Millisecond))
	}
	if got := a.input(); got != before {
		t.Fatalf("the program received %q after %q", strings.TrimPrefix(got, before), before)
	}
}

func TestCodeStudioSocketsEndWithTheAccess(t *testing.T) {
	if codeStudioAccessCheck+codeStudioAccessFarewell >= time.Second {
		t.Fatal("a socket must end within a second")
	}
	events := []struct {
		name   string
		code   int
		bearer bool
		local  bool // only the container needs Docker
		end    func(t *testing.T, a *accessTest)
	}{
		{name: "logout", code: codeStudioCloseSignedOut, end: func(t *testing.T, a *accessTest) {
			r := httptest.NewRequest(http.MethodPost, "/api/auth/logout", nil)
			r.AddCookie(a.cookie)
			if !revokeRequestSession(a.Server, r) {
				t.Fatal("the session was not revoked")
			}
		}},
		{name: "revoked token", code: codeStudioCloseSignedOut, bearer: true, end: func(t *testing.T, a *accessTest) {
			if err := a.TokenManager.Delete(a.id); err != nil {
				t.Fatal(err)
			}
		}},
		{name: "read-only", code: codeStudioCloseForbidden, end: func(_ *testing.T, a *accessTest) {
			a.configure(func(cfg *config.Config) { cfg.VirtualDesktop.ReadOnly = true })
		}},
		{name: "Code Studio off", code: codeStudioCloseForbidden, end: func(_ *testing.T, a *accessTest) {
			a.configure(func(cfg *config.Config) { cfg.VirtualDesktop.CodeStudio.Enabled = false })
		}},
		{name: "desktop off", code: codeStudioCloseForbidden, end: func(_ *testing.T, a *accessTest) {
			a.configure(func(cfg *config.Config) { cfg.VirtualDesktop.Enabled = false })
		}},
		{name: "Docker read-only", code: codeStudioCloseForbidden, local: true, end: func(_ *testing.T, a *accessTest) {
			a.configure(func(cfg *config.Config) { cfg.Docker.ReadOnly = true })
		}},
	}
	for _, socket := range accessTestSockets {
		for _, event := range events {
			if event.local && socket == "SSH terminal" {
				continue
			}
			t.Run(socket+"/"+event.name, func(t *testing.T) {
				a, url := newAccessTest(t, socket)
				credential := a.withCookie()
				if event.bearer {
					credential = http.Header{"Authorization": {"Bearer " + a.token}}
				}
				conn := a.dial(t, url, credential)
				a.requireInput(t, conn, "before")
				event.end(t, a)
				a.requireEnd(t, conn, event.code)
				if a.run == "" {
					return
				}
				state := func() codeStudioRun {
					service, err := a.openCodeStudioRuns()
					if err != nil {
						t.Fatal(err)
					}
					list := service.(*codeStudioRuns).List(codeStudioLocalWorkspaceID)
					return list[slices.IndexFunc(list, func(run codeStudioRun) bool { return run.ID == a.run })]
				}
				if event.code == codeStudioCloseForbidden {
					waitCodeStudioLSP(t, "the end of the run", func() bool {
						run := state()
						return run.State == codeStudioRunStopped && run.ReasonCode == "access_revoked"
					})
					return
				}
				// A new login finds the run again.
				a.login(time.Hour)
				if run := state(); run.State != codeStudioRunRunning {
					t.Fatalf("run = %+v", run)
				}
				a.requireInput(t, a.dial(t, url, a.withCookie()), "again")
			})
		}
	}
}

func TestCodeStudioSocketsFollowTheLogin(t *testing.T) {
	for _, socket := range accessTestSockets {
		t.Run(socket, func(t *testing.T) {
			a, url := newAccessTest(t, socket)
			a.login(4 * time.Second)
			renewed, expired := a.dial(t, url, a.withCookie()), time.Now().Add(4*time.Second)
			a.requireInput(t, renewed, "before")

			// The page renews the cookie of the same login, the socket keeps the old one.
			req, _ := http.NewRequest(http.MethodPost, url+"/api/auth/activity", nil)
			req.Header.Set("Origin", url)
			req.AddCookie(a.cookie)
			resp, err := http.DefaultClient.Do(req)
			if err != nil {
				t.Fatal(err)
			}
			_ = resp.Body.Close()
			cookies := resp.Cookies()
			if resp.StatusCode != http.StatusOK || len(cookies) != 1 || cookies[0].Value == a.cookie.Value {
				t.Fatalf("renewal = %d %v", resp.StatusCode, cookies)
			}
			time.Sleep(time.Until(expired) + 2*codeStudioAccessCheck)
			if validateSessionValue(a.Cfg.Auth.SessionSecret, a.cookie.Value) {
				t.Fatal("the first cookie is still valid")
			}
			a.requireInput(t, renewed, "renewed")

			// The logout with the new cookie ends the socket of the old one.
			r := httptest.NewRequest(http.MethodPost, "/api/auth/logout", nil)
			r.AddCookie(cookies[0])
			if !revokeRequestSession(a.Server, r) {
				t.Fatal("the session was not revoked")
			}
			a.requireEnd(t, renewed, codeStudioCloseSignedOut)
		})
	}
}

// A login that nobody renews ends by itself.
func TestCodeStudioSocketEndsWithAnExpiredLogin(t *testing.T) {
	a, url := newAccessTest(t, "run stream")
	a.login(2 * time.Second)
	sessionEnd := signedSessionExpiry(a.Cfg.Auth.SessionSecret, a.cookie.Value)
	conn := a.dial(t, url, a.withCookie())
	a.requireInput(t, conn, "before")
	stream := &runTestStream{Conn: conn}
	stream.requireClose(t, codeStudioCloseSignedOut)
	t.Logf("the socket ended %s after the login", time.Since(sessionEnd).Round(time.Millisecond))
}

// Settings that end the programs but not the access are no reason to stay away.
func TestCodeStudioSocketMayComeBackAfterOtherSettings(t *testing.T) {
	a, url := newAccessTest(t, "run stream")
	stream := &runTestStream{Conn: a.dial(t, url, a.withCookie())}
	stream.until(t, "hello")
	a.revokeDockerTerminals()
	stream.requireClose(t, websocket.CloseServiceRestart)
}

func TestCodeStudioAccessRefusals(t *testing.T) {
	a, _ := newAccessTest(t, "language server")
	reader, _, err := a.TokenManager.Create("reader", []string{desktopScopeRead}, nil)
	if err != nil {
		t.Fatal(err)
	}
	writer, _, err := a.TokenManager.Create("writer", []string{desktopScopeWrite}, nil)
	if err != nil {
		t.Fatal(err)
	}
	const remote = "ssh_1"
	for _, tc := range []struct {
		name, authorization, workspace, want string
		cookie                               bool
		change                               func(cfg *config.Config)
	}{
		{name: "session", cookie: true, workspace: codeStudioLocalWorkspaceID},
		{name: "session over SSH", cookie: true, workspace: remote},
		{name: "nobody", workspace: codeStudioLocalWorkspaceID, want: "unauthorized"},
		{name: "login switched off", workspace: codeStudioLocalWorkspaceID, change: func(cfg *config.Config) { cfg.Auth.Enabled = false }},
		{name: "empty token without a login", authorization: "Bearer ", workspace: codeStudioLocalWorkspaceID, want: "unauthorized",
			change: func(cfg *config.Config) { cfg.Auth.Enabled = false }},
		{name: "new session secret", cookie: true, workspace: codeStudioLocalWorkspaceID, want: "unauthorized",
			change: func(cfg *config.Config) { cfg.Auth.SessionSecret = "another" }},
		{name: "reader", authorization: "Bearer " + reader, workspace: codeStudioLocalWorkspaceID, want: "unauthorized"},
		{name: "writer", authorization: "Bearer " + writer, workspace: codeStudioLocalWorkspaceID},
		{name: "writer over SSH", authorization: "Bearer " + writer, workspace: remote, want: "unauthorized"},
		{name: "administrator over SSH", authorization: "Bearer " + a.token, workspace: remote},
		{name: "Docker off", cookie: true, workspace: codeStudioLocalWorkspaceID, want: "docker_disabled",
			change: func(cfg *config.Config) { cfg.Docker.Enabled = false }},
		{name: "Docker off over SSH", cookie: true, workspace: remote, change: func(cfg *config.Config) { cfg.Docker.Enabled = false }},
	} {
		t.Run(tc.name, func(t *testing.T) {
			before := *a.ConfigSnapshot()
			defer a.configure(func(cfg *config.Config) { *cfg = before })
			r := httptest.NewRequest(http.MethodGet, "/api/code-studio/dap", nil)
			if tc.cookie {
				r.AddCookie(a.cookie)
			}
			if tc.authorization != "" {
				r.Header.Set("Authorization", tc.authorization)
			}
			access := a.codeStudioAccessOf(r, tc.workspace)
			if tc.change != nil {
				a.configure(tc.change)
			}
			refused, code := access.refusal(), ""
			if refused != nil {
				code = refused.Code
			}
			if code != tc.want || access.allowed() != (tc.want == "") {
				t.Fatalf("refusal = %v, want %q", refused, tc.want)
			}
		})
	}
	if (*codeStudioAccess)(nil).allowed() {
		t.Fatal("a socket that no gate admitted is allowed")
	}
}

// codeStudioRegisteredRoutes reads the routes from the source, so that a new one cannot be
// forgotten.
func codeStudioRegisteredRoutes(t *testing.T) []string {
	t.Helper()
	files, err := filepath.Glob("code_studio_*.go")
	if err != nil {
		t.Fatal(err)
	}
	var routes []string
	for _, file := range files {
		if strings.HasSuffix(file, "_test.go") {
			continue
		}
		source, err := os.ReadFile(file)
		if err != nil {
			t.Fatal(err)
		}
		for _, match := range codeStudioRoutePattern.FindAllStringSubmatch(string(source), -1) {
			routes = append(routes, match[1])
		}
	}
	for _, known := range []string{"files", "terminal", "clone", "dap", "preview", "workspaces/"} {
		if !slices.Contains(routes, known) {
			t.Fatalf("%s is not among the routes %v", known, routes)
		}
	}
	return routes
}

var codeStudioRoutePattern = regexp.MustCompile(`HandleFunc\("/api/code-studio/([^"]+)"`)

// Without Code Studio, no route works on an SSH workspace or starts anything. The state
// can still be read, and a run can still be stopped and forgotten.
func TestCodeStudioRoutesNeedTheSwitch(t *testing.T) {
	s := testCodeStudioServerWithFakeCodeContainer(t, 1)
	mux := http.NewServeMux()
	registerCodeStudioRoutes(mux, s)
	h := newCodeStudioHandlers(s)
	store, err := h.workspaceStore(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	rec, err := store.Upsert(t.Context(), "dev1", "/srv/app", "", nil)
	if err != nil {
		t.Fatal(err)
	}
	s.Cfg.VirtualDesktop.CodeStudio.Enabled = false
	t.Cleanup(func() { _ = s.DesktopService.Close() }) // the new one of these settings
	call := func(method, path string) (int, string) {
		r := httptest.NewRequest(method, "/api/code-studio/"+path, strings.NewReader(`{"command":"ls"}`))
		r.Header.Set("Origin", "http://"+r.Host)
		r.Header.Set(codeStudioWorkspaceHeader, rec.ID)
		w := httptest.NewRecorder()
		mux.ServeHTTP(w, r)
		return w.Code, w.Body.String()
	}
	exempt := map[string]bool{"status": true, "runs/{id}": true, "runs/{id}/stop": true}
	for _, route := range codeStudioRegisteredRoutes(t) {
		if exempt[route] {
			continue
		}
		path := strings.NewReplacer("{id}", "x1", "{port}", "5173").Replace(route)
		if strings.HasSuffix(path, "/") {
			path += "x1"
		}
		refused := 0
		for _, method := range []string{http.MethodGet, http.MethodPost, http.MethodPut, http.MethodDelete} {
			status, body := call(method, path)
			var answer map[string]any
			switch _ = json.Unmarshal([]byte(body), &answer); {
			case status == http.StatusForbidden && answer["code"] == "code_studio_disabled":
				refused++
			case status != http.StatusMethodNotAllowed:
				t.Errorf("%s %s = %d %s", method, path, status, body)
			}
		}
		if refused == 0 {
			t.Errorf("%s takes none of the methods", path)
		}
	}
	if status, body := call("GET", "status"); status != http.StatusOK {
		t.Errorf("status = %d %s", status, body)
	}
	if status, body := call("POST", "runs/r1/stop"); status != http.StatusNotFound {
		t.Errorf("stop = %d %s", status, body)
	}
	if status, body := call("DELETE", "runs/r1"); status != http.StatusNotFound {
		t.Errorf("removal = %d %s", status, body)
	}
	if _, err := h.codeStudioBackendByID(t.Context(), rec.ID); err == nil {
		t.Error("the agent can still work on the SSH workspace")
	}
	if _, _, err := s.beginCodeStudioProcesses(nil, time.Minute); err == nil {
		t.Error("a run can still be started")
	}
}
