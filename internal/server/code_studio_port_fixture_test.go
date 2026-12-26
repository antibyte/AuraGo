package server

import (
	"context"
	"crypto/tls"
	"encoding/json"
	"fmt"
	"io"
	"log/slog"
	"net"
	"net/http"
	"net/http/httptest"
	"os"
	"reflect"
	"runtime"
	"strings"
	"sync"
	"sync/atomic"
	"testing"
	"time"

	"aurago/internal/desktop"
	"aurago/internal/security"

	"github.com/gorilla/websocket"
)

// portTestEnv is AuraGo with the middlewares of its real server. The connections to the
// servers of the tests pass the Docker exec API and the frames of the tunnel.
type portTestEnv struct {
	*Server
	docker    *portTestDocker
	container *fakeServerCodeContainerDocker
	log       *lockedLog
	client    *http.Client // reaches AuraGo by every name
	mux       *http.ServeMux
	origin    string // of AuraGo by plain HTTP
	secure    string // the same by HTTPS
	session   string
	watch     atomic.Pointer[func(*http.Request)] // sees every request before AuraGo does
}

const (
	portTestSafari  = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15"
	portTestChrome  = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36"
	portTestGateway = "https://aurago.example.org"
)

// portTestDocker finds the listening ports the test names. Its tunnels are those of the
// real adapter.
type portTestDocker struct {
	codeStudioDockerAdapter

	mu        sync.Mutex
	listening []string // lines of the script
	commands  [][]string
}

func (d *portTestDocker) Exec(_ context.Context, _ string, cmd []string, _ time.Duration) (codeStudioExecResult, error) {
	d.mu.Lock()
	defer d.mu.Unlock()
	d.commands = append(d.commands, cmd)
	return codeStudioExecResult{Output: portsTestOutput(d.listening...)}, nil
}

func (d *portTestDocker) set(change func()) {
	d.mu.Lock()
	defer d.mu.Unlock()
	change()
}

// newPortTestEnv starts AuraGo with login. Each server becomes a server of the workspace.
func newPortTestEnv(t *testing.T, servers ...*httptest.Server) *portTestEnv {
	t.Helper()
	engine, adapter := newProcessTestEngine(t)
	s := testCodeStudioServerWithFakeCodeContainer(t, 1)
	s.Cfg.Auth.Enabled = true
	s.Cfg.Auth.SessionSecret = "ports-" + t.Name()
	if err := os.MkdirAll(s.Cfg.Directories.DataDir, 0o700); err != nil { // a logout is kept there
		t.Fatal(err)
	}
	env := &portTestEnv{Server: s, docker: &portTestDocker{codeStudioDockerAdapter: adapter}, log: &lockedLog{},
		session: createSessionValue(s.Cfg.Auth.SessionSecret, time.Now().Add(time.Hour))}
	s.Logger = slog.New(slog.NewTextHandler(env.log, &slog.HandlerOptions{Level: slog.LevelDebug}))
	s.AccessLogger = s.Logger
	vault, err := security.NewVault(strings.Repeat("d", 64), t.TempDir()+"/vault.bin")
	if err != nil {
		t.Fatal(err)
	}
	if s.TokenManager, err = security.NewTokenManager(vault, t.TempDir()+"/tokens.bin"); err != nil {
		t.Fatal(err)
	}
	env.container = &fakeServerCodeContainerDocker{containers: []desktop.CodeDockerContainer{{ID: "code-1", Names: []string{"/aurago-code-studio"}}},
		inspectByName: map[string]desktop.CodeDockerInspect{"code-1": {ID: "code-1", Name: "/aurago-code-studio", State: desktop.CodeDockerState{Running: true}, NetworkMode: "none"}}}
	s.DesktopService.CodeContainer().SetDockerClient(env.container)
	if _, err := s.DesktopService.CodeContainer().EnsureContainer(t.Context()); err != nil {
		t.Fatal(err)
	}
	for i, server := range servers {
		env.docker.listening = append(env.docker.listening, portsTestRow("127.0.0.1", portTestPort(server), 1000, 10+i))
	}

	go func() {
		for x := range engine.streams {
			tag, _ := strings.CutPrefix(x.Env[len(x.Env)-1], codeStudioSessionEnv+"=")
			parsed, _ := parseCodeStudioProcessTag(tag)
			startedOK(x, parsed.Nonce)
			go tunnelTestHelper(x)
		}
	}()

	h := codeStudioHandlers{server: s, docker: env.docker}
	mux := http.NewServeMux()
	mux.HandleFunc("/api/code-studio/ports", h.handlePorts)
	mux.HandleFunc("/api/code-studio/ports/{port}/open", h.handlePortOpen)
	mux.HandleFunc("/api/code-studio/exec", h.handleExec)
	mux.HandleFunc("/api/auth/logout", handleAuthLogoutAPI(s))
	chain := trustedProxyMiddleware(s, previewHostMiddleware(s, codeStudioPortMiddleware(s, desktopTicketMiddleware(panicRecoveryMiddleware(s.Logger,
		gzipMiddleware(accessLogMiddleware(s.accessLogger(), securityHeadersMiddleware(authMiddleware(s, mux), false, false), false)))))))
	handler := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if watch := env.watch.Load(); watch != nil {
			(*watch)(r)
		}
		chain.ServeHTTP(w, r)
	})
	plain, secure := httptest.NewServer(handler), httptest.NewTLSServer(handler)
	env.mux, env.origin, env.secure = mux, plain.URL, secure.URL
	dial := func(ctx context.Context, network, _ string) (net.Conn, error) {
		return (&net.Dialer{}).DialContext(ctx, network, plain.Listener.Addr().String())
	}
	env.client = &http.Client{
		CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
		Transport: &http.Transport{DialContext: dial, DisableCompression: true, DialTLSContext: func(ctx context.Context, network, _ string) (net.Conn, error) {
			return (&tls.Dialer{Config: &tls.Config{InsecureSkipVerify: true}}).DialContext(ctx, network, secure.Listener.Addr().String())
		}},
	}
	t.Cleanup(func() {
		for _, g := range s.codeStudioPorts.all() {
			g.revoke()
		}
		env.client.CloseIdleConnections()
		plain.Close()
		secure.Close()
		sessions := reflect.ValueOf(s.DesktopService.CodeContainer()).Elem().FieldByName("activeSessions")
		waitCodeStudioLSP(t, "admissions, slots and tunnels of the ports", func() bool {
			s.codeStudioWork.mu.Lock()
			runs := len(s.codeStudioWork.runs)
			s.codeStudioWork.mu.Unlock()
			return runs == 0 && sessions.Int() == 0 && len(s.codeStudioPorts.slots) == 0 && portTestTunnels() == 0
		})
		close(engine.streams)
	})
	return env
}

func portTestPort(server *httptest.Server) int {
	return server.Listener.Addr().(*net.TCPAddr).Port
}

func portTestTunnels() int {
	stacks := make([]byte, 4<<20)
	stacks = stacks[:runtime.Stack(stacks, true)]
	count := 0
	for stack := range strings.SplitSeq(string(stacks), "\n\n") {
		if strings.Contains(stack, "server.(*codeStudioTunnelConn)") || strings.Contains(stack, "server.(*codeStudioPortGrant)") {
			count++
		}
	}
	return count
}

// enableGateway configures an own domain for previews. AuraGo is then portTestGateway.
func (env *portTestEnv) enableGateway() {
	env.CfgMu.Lock()
	defer env.CfgMu.Unlock()
	env.Cfg.Server.PreviewDomain = "guest.example.net"
	env.Cfg.Server.PreviewEnabled = true
	env.Cfg.Server.HTTPS.Domain = "aurago.example.org"
}

// send sends a request as the browser of the user does; headers are pairs that win.
func (env *portTestEnv) send(t *testing.T, method, address string, body io.Reader, headers ...string) *http.Response {
	t.Helper()
	r, err := http.NewRequestWithContext(t.Context(), method, address, body)
	if err != nil {
		t.Fatal(err)
	}
	r.Header.Set("User-Agent", portTestChrome)
	for i := 0; i < len(headers); i += 2 {
		r.Header.Set(headers[i], headers[i+1])
	}
	resp, err := env.client.Do(r)
	if err != nil {
		t.Fatalf("%s %s: %v", method, address, err)
	}
	t.Cleanup(func() { _ = resp.Body.Close() })
	return resp
}

func (env *portTestEnv) read(t *testing.T, method, address string, headers ...string) (*http.Response, string) {
	t.Helper()
	resp := env.send(t, method, address, nil, headers...)
	body, err := io.ReadAll(resp.Body)
	if err != nil {
		t.Fatalf("%s %s: %v", method, address, err)
	}
	return resp, string(body)
}

// portTestOpened is an opened port as the page of the studio sees it.
type portTestOpened struct {
	codeStudioPortOpened
	base    string   // absolute address of the root of the page, without a slash
	headers []string // what the browser sends with every request of the page
}

// open opens a port in one of the three modes.
func (env *portTestEnv) open(t *testing.T, mode string, server *httptest.Server) portTestOpened {
	t.Helper()
	return env.openAt(t, mode, portTestPort(server), "/", env.session)
}

func (env *portTestEnv) openAt(t *testing.T, mode string, port int, path, session string) portTestOpened {
	t.Helper()
	origin, agent := env.origin, portTestChrome
	switch mode {
	case codeStudioPortGateway:
		env.enableGateway()
		origin = portTestGateway
	case codeStudioPortPath:
		agent = portTestSafari // it has no names below localhost
	}
	opened := portTestOpened{codeStudioPortOpened: env.request(t, mode, origin, port, path, session, agent)}
	switch mode {
	case codeStudioPortGateway:
		launch := env.send(t, http.MethodGet, opened.URL, nil)
		if launch.StatusCode != http.StatusSeeOther || launch.Header.Get("Location") != path || len(launch.Cookies()) != 1 {
			t.Fatalf("launch = %d %v", launch.StatusCode, launch.Header)
		}
		opened.base = "https://" + launch.Request.URL.Host
		opened.headers = []string{"Cookie", launch.Cookies()[0].Name + "=" + launch.Cookies()[0].Value}
	case codeStudioPortLocalhost:
		opened.base = strings.TrimSuffix(opened.URL, path)
	default:
		opened.base = env.origin + strings.TrimSuffix(opened.URL, path)
		// The page has the site of AuraGo, so the browser adds its cookie to a navigation.
		opened.headers = []string{"Cookie", sessionCookieName + "=" + session}
	}
	return opened
}

func (env *portTestEnv) request(t *testing.T, mode, origin string, port int, path, session, agent string) (opened codeStudioPortOpened) {
	t.Helper()
	resp := env.send(t, http.MethodPost, fmt.Sprintf("%s/api/code-studio/ports/%d/open", origin, port), strings.NewReader(fmt.Sprintf(`{"path":%q}`, path)),
		"Origin", origin, "Cookie", sessionCookieName+"="+session, "User-Agent", agent)
	answer, _ := io.ReadAll(resp.Body)
	if err := json.Unmarshal(answer, &opened); resp.StatusCode != http.StatusOK || err != nil || opened.Mode != mode {
		t.Fatalf("open = %d %s, want mode %s", resp.StatusCode, answer, mode)
	}
	return opened
}

func (o portTestOpened) origin() string {
	if o.Mode == codeStudioPortPath {
		return "null"
	}
	return o.base
}

func (o portTestOpened) token() string {
	switch o.Mode {
	case codeStudioPortPath:
		return strings.TrimPrefix(o.URL, codeStudioPortPrefix)[:64]
	case codeStudioPortLocalhost:
		return strings.TrimPrefix(o.URL, "http://"+codeStudioPortHostPrefix)[:32]
	}
	return o.URL[strings.LastIndexByte(o.URL, '/')+1:]
}

func (env *portTestEnv) get(t *testing.T, o portTestOpened, path string, headers ...string) (*http.Response, string) {
	t.Helper()
	return env.read(t, http.MethodGet, o.base+path, append(o.headers, headers...)...)
}

func (env *portTestEnv) socket(t *testing.T, o portTestOpened, path string, headers ...string) (*websocket.Conn, *http.Response, error) {
	t.Helper()
	header := http.Header{"Origin": {o.origin()}}
	for i, all := 0, append(o.headers, headers...); i < len(all); i += 2 {
		header.Set(all[i], all[i+1])
	}
	transport := env.client.Transport.(*http.Transport)
	conn, resp, err := (&websocket.Dialer{NetDialContext: transport.DialContext, NetDialTLSContext: transport.DialTLSContext}).
		DialContext(t.Context(), "ws"+strings.TrimPrefix(o.base, "http")+path, header)
	if err == nil {
		t.Cleanup(func() { _ = conn.Close() })
	}
	return conn, resp, err
}

var portTestModes = []string{codeStudioPortPath, codeStudioPortLocalhost, codeStudioPortGateway}

func eachPortTestMode(t *testing.T, test func(t *testing.T, mode string)) {
	for _, mode := range portTestModes {
		t.Run(mode, func(t *testing.T) { test(t, mode) })
	}
}
