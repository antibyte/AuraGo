package server

import (
	"context"
	"crypto/tls"
	"encoding/json"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"sync"
	"testing"
	"time"

	"aurago/internal/desktop"
)

func (env *portTestEnv) list(t *testing.T) (ports []map[string]any, mode, reason string) {
	t.Helper()
	resp, body := env.read(t, http.MethodGet, env.origin+"/api/code-studio/ports", "Cookie", sessionCookieName+"="+env.session)
	var answer struct {
		Ports      []map[string]any `json:"ports"`
		Mode       string           `json:"mode"`
		ModeReason string           `json:"mode_reason"`
	}
	if err := json.Unmarshal([]byte(body), &answer); resp.StatusCode != http.StatusOK || err != nil || answer.Ports == nil {
		t.Fatalf("list = %d %s", resp.StatusCode, body)
	}
	return answer.Ports, answer.Mode, answer.ModeReason
}

func TestCodeStudioPortsList(t *testing.T) {
	env := newPortTestEnv(t)
	debugger := portsTestTag(t, codeStudioProcessDAP)
	env.docker.listening = []string{
		portsTestRow("0.0.0.0", 5173, 1000, 10), portsTestRow("127.0.0.1", 40001, 1000, 11),
		"p 20 - - - vite", "f 20 10", "p 21 " + debugger.String() + " - - dlv", "f 21 11",
	}
	ports, mode, reason := env.list(t)
	if len(ports) != 1 || fmt.Sprint(ports[0]) != "map[addresses:[0.0.0.0] pid:20 port:5173 process:vite]" {
		t.Errorf("ports = %v", ports)
	}
	if mode != codeStudioPortLocalhost || reason != "local_browser" {
		t.Errorf("mode = %s %s", mode, reason)
	}

	// The page asks again and again: that must neither start the container nor keep it.
	service := env.DesktopService.CodeContainer()
	if err := service.Stop(t.Context()); err != nil {
		t.Fatal(err)
	}
	env.container.inspectByName = map[string]desktop.CodeDockerInspect{"code-1": {ID: "code-1", Name: "/aurago-code-studio", NetworkMode: "none"}}
	asked := len(env.docker.commands)
	if ports, _, _ := env.list(t); len(ports) != 0 || service.IsRunning() || len(env.docker.commands) != asked {
		t.Errorf("a stopped container: %v, running %t", ports, service.IsRunning())
	}
}

func TestCodeStudioPortOpenRefusals(t *testing.T) {
	server := portTestServer(t, func(http.ResponseWriter, *http.Request) {})
	env := newPortTestEnv(t, server)
	debugger := portsTestTag(t, codeStudioProcessDAP)
	env.docker.listening = append(env.docker.listening, portsTestRow("172.17.0.2", 7100, 1000, 30), portsTestRow("127.0.0.1", 40001, 1000, 31),
		"p 21 "+debugger.String()+" - - dlv", "f 21 31")
	port := fmt.Sprint(portTestPort(server))
	for _, tc := range []struct {
		port, body string
		status     int
		code       string
	}{
		{"0", "{}", 400, "invalid_port"}, {"65536", "{}", 400, "invalid_port"}, {"-1", "{}", 400, "invalid_port"}, {"http", "{}", 400, "invalid_port"},
		{port, "{", 400, "invalid_json"},
		{port, `{"path":"//evil.example/"}`, 400, "invalid_path"}, {port, `{"path":"https://evil.example/"}`, 400, "invalid_path"},
		{port, `{"path":"/\\evil.example"}`, 400, "invalid_path"}, {port, `{"path":"/a\r\nb"}`, 400, "invalid_path"},
		{port, `{"path":"/a/../../api"}`, 400, "invalid_path"}, {port, `{"path":"/a/%2e%2e/%2E./api"}`, 400, "invalid_path"},
		{port, `{"path":"a"}`, 400, "invalid_path"}, {port, `{"path":"/%zz"}`, 400, "invalid_path"},
		{"9", "{}", 409, "port_not_listening"},
		{"40001", "{}", 409, "port_not_listening"}, // the debugger is not offered
		{"7100", "{}", 409, "port_not_loopback"},
	} {
		resp := env.send(t, http.MethodPost, env.origin+"/api/code-studio/ports/"+tc.port+"/open", strings.NewReader(tc.body), "Origin", env.origin, "Cookie", sessionCookieName+"="+env.session)
		body, _ := io.ReadAll(resp.Body)
		var answer struct{ Error, Code string }
		if err := json.Unmarshal(body, &answer); err != nil || resp.StatusCode != tc.status || answer.Code != tc.code || answer.Error == "" {
			t.Errorf("%s %s = %d %s, want %d %s", tc.port, tc.body, resp.StatusCode, body, tc.status, tc.code)
		}
	}
	if grants := env.codeStudioPorts.all(); len(grants) != 0 {
		t.Errorf("%d grants were given", len(grants))
	}

	// A body is optional, and the page can start anywhere.
	resp, body := env.read(t, http.MethodPost, env.origin+"/api/code-studio/ports/"+port+"/open", "Origin", env.origin, "Cookie", sessionCookieName+"="+env.session)
	if resp.StatusCode != http.StatusOK || !strings.Contains(body, `"limits":["script_cookies"]`) {
		t.Errorf("without a body: %d %s", resp.StatusCode, body)
	}
	o := env.openAt(t, codeStudioPortPath, portTestPort(server), "/docs/a%2Fb?q=ä b#top", env.session)
	if !strings.HasSuffix(o.URL, "/docs/a%2Fb?q=ä b#top") || !slices.Equal(o.Limits, codeStudioPortLimits) || o.SingleUse || time.Until(o.ExpiresAt) < 11*time.Hour {
		t.Errorf("opened = %+v", o.codeStudioPortOpened)
	}
}

func TestCodeStudioPortMode(t *testing.T) {
	env := newPortTestEnv(t)
	for name, tc := range map[string]struct {
		host, peer, agent, target string
		secure, proxy             bool
		change                    func()
		mode, reason              string
	}{
		"this machine":              {host: "localhost:8080", mode: "localhost", reason: "local_browser"},
		"by address":                {host: "127.0.0.1:8080", mode: "localhost", reason: "local_browser"},
		"by address 6":              {host: "[::1]:8080", peer: "[::1]:9", mode: "localhost", reason: "local_browser"},
		"safari":                    {host: "localhost:8080", agent: portTestSafari, mode: "path", reason: "preview_domain_missing"},
		"firefox":                   {host: "localhost:8080", agent: "Mozilla/5.0 (X11; Linux) Gecko/20100101 Firefox/140.0", mode: "localhost", reason: "local_browser"},
		"another machine":           {host: "localhost:8080", peer: "192.0.2.7:9", mode: "path", reason: "preview_domain_missing"},
		"a name":                    {host: "aurago.lan:8080", mode: "path", reason: "preview_domain_missing"},
		"a tunnel":                  {host: "localhost:8080", proxy: true, mode: "path", reason: "preview_domain_missing"},
		"without a port":            {host: "localhost", mode: "path", reason: "preview_domain_missing"},
		"https":                     {host: "aurago.example.org", secure: true, mode: "path", reason: "preview_domain_missing"},
		"gateway":                   {host: "aurago.example.org", secure: true, change: env.enableGateway, mode: "gateway"},
		"gateway by http":           {host: "aurago.example.org", change: env.enableGateway, mode: "path", reason: "https_required"},
		"gateway switched off":      {host: "aurago.example.org", secure: true, change: func() { env.enableGateway(); env.Cfg.Server.PreviewEnabled = false }, mode: "path", reason: "preview_disabled"},
		"gateway on request":        {host: "aurago.example.org", target: "?isolated=1", secure: true, change: func() { env.enableGateway(); env.Cfg.Server.PreviewEnabled = false }, mode: "gateway"},
		"gateway without login":     {host: "aurago.example.org", secure: true, change: func() { env.enableGateway(); env.Cfg.Auth.Enabled = false }, mode: "path", reason: "login_disabled"},
		"gateway on the same site":  {host: "aurago.example.org", secure: true, change: func() { env.enableGateway(); env.Cfg.Server.PreviewDomain = "apps.example.org" }, mode: "path", reason: "preview_domain_invalid"},
		"gateway from this machine": {host: "localhost:8080", change: env.enableGateway, mode: "localhost", reason: "local_browser"},
	} {
		t.Run(name, func(t *testing.T) {
			env.Cfg.Server.PreviewDomain, env.Cfg.Server.PreviewEnabled, env.Cfg.Auth.Enabled = "", false, true
			if tc.change != nil {
				tc.change()
			}
			r := httptest.NewRequest(http.MethodGet, "/api/code-studio/ports"+tc.target, nil)
			r.Host, r.RemoteAddr = tc.host, "127.0.0.1:9"
			if tc.peer != "" {
				r.RemoteAddr = tc.peer
			}
			if tc.secure {
				r.TLS = &tls.ConnectionState{}
			}
			if tc.proxy {
				r = r.WithContext(context.WithValue(r.Context(), forwardingHeadersContextKey{}, true))
			}
			r.Header.Set("User-Agent", portTestChrome)
			if tc.agent != "" {
				r.Header.Set("User-Agent", tc.agent)
			}
			if mode, reason := env.codeStudioPortMode(r); mode != tc.mode || reason != tc.reason {
				t.Errorf("mode = %s %q, want %s %q", mode, reason, tc.mode, tc.reason)
			}
		})
	}
}

func TestCodeStudioPortsKeepTheirOrigin(t *testing.T) {
	server, other := portTestServer(t, func(http.ResponseWriter, *http.Request) {}), portTestServer(t, func(http.ResponseWriter, *http.Request) {})
	env := newPortTestEnv(t, server, other)
	eachPortTestMode(t, func(t *testing.T, mode string) {
		first, again := env.open(t, mode, server), env.open(t, mode, server)
		if same := first.base == again.base; same != (mode != codeStudioPortPath) {
			t.Errorf("first %s, then %s", first.base, again.base)
		}
		if env.open(t, mode, other).base == first.base {
			t.Error("two ports share an origin")
		}
		if resp, _ := env.get(t, first, "/"); resp.StatusCode != http.StatusOK {
			t.Errorf("the first address = %d after a second open", resp.StatusCode)
		}
		env.CfgMu.Lock()
		env.Cfg.Server.PreviewDomain = ""
		env.CfgMu.Unlock()
	})
	// A renewed cookie is the same login; another login is not.
	local := env.open(t, codeStudioPortLocalhost, server)
	renewed := signSessionValue(env.Cfg.Auth.SessionSecret, time.Now().Add(2*time.Hour), sessionNonce(env.session))
	if o := env.openAt(t, codeStudioPortLocalhost, portTestPort(server), "/", renewed); o.base != local.base {
		t.Error("the renewed login got another origin")
	}
	stranger := createSessionValue(env.Cfg.Auth.SessionSecret, time.Now().Add(time.Hour))
	if o := env.openAt(t, codeStudioPortLocalhost, portTestPort(server), "/", stranger); o.base == local.base {
		t.Error("another login got the same origin")
	}
}

// fakePortBackend is a workspace without a transport.
type fakePortBackend struct {
	codeStudioProcessBackend
	mu     sync.Mutex
	ports  []codeStudioPort
	err    error
	dialed []string
	refuse []string
	looked int
}

func (b *fakePortBackend) ListenPorts(context.Context) ([]codeStudioPort, error) {
	b.mu.Lock()
	defer b.mu.Unlock()
	b.looked++
	return b.ports, b.err
}

func (b *fakePortBackend) DialPort(_ context.Context, port int, hosts ...string) (net.Conn, error) {
	b.mu.Lock()
	defer b.mu.Unlock()
	b.dialed = append(b.dialed, fmt.Sprint(port, hosts))
	if slices.Equal(hosts, b.refuse) {
		return nil, &codeStudioRemoteError{Status: http.StatusBadGateway, Code: "port_refused", Message: "refused"}
	}
	near, far := net.Pipe()
	go func() { _, _ = io.Copy(io.Discard, far) }()
	return near, nil
}

func portTestUser(s *Server, workspace string) *codeStudioPortUser {
	return s.codeStudioPortUserOf(httptest.NewRequest(http.MethodPost, "/", nil), workspace)
}

func portTestGrant(t *testing.T, s *Server, b codeStudioProcessBackend, workspace string, port int) *codeStudioPortGrant {
	t.Helper()
	g := &codeStudioPortGrant{mode: codeStudioPortPath, studio: codeStudioHandlers{server: s}, workspace: workspace, port: port}
	g.user.Store(portTestUser(s, workspace))
	g, _, err := s.issueCodeStudioPort(g, b, codeStudioPort{Port: port, Hosts: []string{"127.0.0.1"}})
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(g.revoke)
	return g
}

func TestCodeStudioPortGrantLimits(t *testing.T) {
	s := testCodeStudioServerWithFakeCodeContainer(t, 1)
	b := &fakePortBackend{}
	const remote = "device-1"
	var grants []*codeStudioPortGrant
	for i := range codeStudioPortGrants {
		g := portTestGrant(t, s, b, remote, i+1)
		g.used.Store(int64(i + 1))
		grants = append(grants, g)
	}
	grants[0].requests.Add(1) // is open somewhere
	portTestGrant(t, s, b, remote, 1000)
	if grants[0].ctx.Err() != nil || grants[1].ctx.Err() == nil || grants[2].ctx.Err() != nil {
		t.Error("the place was not taken from the grant unused for the longest time")
	}
	for _, g := range s.codeStudioPorts.all() {
		g.requests.Store(1)
	}
	g := &codeStudioPortGrant{mode: codeStudioPortPath, workspace: remote}
	g.user.Store(portTestUser(s, remote))
	_, _, err := s.issueCodeStudioPort(g, b, codeStudioPort{Port: 2000})
	requireCodeStudioError(t, err, http.StatusTooManyRequests, "ports_too_many")

	var conns []net.Conn
	for range codeStudioPortTunnels {
		conn, err := grants[2].dial(t.Context())
		if err != nil {
			t.Fatal(err)
		}
		conns = append(conns, conn)
	}
	ctx, cancel := context.WithTimeout(t.Context(), 50*time.Millisecond)
	defer cancel()
	_, err = grants[2].dial(ctx)
	requireCodeStudioError(t, err, http.StatusGatewayTimeout, "port_timeout")
	_ = conns[0].Close()
	conn, err := grants[2].dial(t.Context())
	if err != nil {
		t.Errorf("after one has ended: %v", err)
	}
	conns = append(conns, conn)
	for _, conn := range conns {
		_ = conn.Close()
	}
	waitCodeStudioLSP(t, "the tunnels and their slots", func() bool { return grants[2].tunnels.Load() == 0 && len(s.codeStudioPorts.slots) == 0 })
}

// On an SSH host the port can go to a program of somebody else, such as a database.
func TestCodeStudioPortFollowsItsServer(t *testing.T) {
	s := testCodeStudioServerWithFakeCodeContainer(t, 1)
	// In the container everything belongs to the workspace, so both addresses are tried.
	for listening, want := range map[string][]string{"127.0.0.1": {"127.0.0.1", "::1"}, "::1": {"::1", "127.0.0.1"}} {
		if got := newCodeStudioPortTarget(&codeStudioLocalBackend{}, codeStudioPort{Hosts: []string{listening}}).hosts; !slices.Equal(got, want) {
			t.Errorf("a server on %s is dialed at %q", listening, got)
		}
	}
	local := &fakePortBackend{refuse: []string{"127.0.0.1"}}
	g := portTestGrant(t, s, local, codeStudioLocalWorkspaceID, 5173)
	if _, err := g.dial(t.Context()); err == nil {
		t.Error("a refused connection was no error")
	}
	if want := []string{"5173 [127.0.0.1]"}; !slices.Equal(local.dialed, want) {
		t.Errorf("dialed %q, want %q", local.dialed, want)
	}

	remote := &fakePortBackend{}
	g = portTestGrant(t, s, remote, "device-1", 5432)
	conn, err := g.dial(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	_ = conn.Close()
	if remote.looked != 0 || !slices.Equal(remote.dialed, []string{"5432 [127.0.0.1]"}) {
		t.Errorf("looked %d times, dialed %q", remote.looked, remote.dialed)
	}
	g.forget()
	if _, err := g.dial(t.Context()); err == nil || len(remote.dialed) != 1 { // no such device any more
		t.Errorf("a workspace that is gone: %v, dialed %q", err, remote.dialed)
	}

	for name, tc := range map[string]struct {
		ports []codeStudioPort
		code  string
	}{
		"gone":     {nil, "port_not_listening"},
		"internal": {[]codeStudioPort{{Port: 1, Hosts: []string{"127.0.0.1"}, Internal: true}}, "port_not_listening"},
		"outside":  {[]codeStudioPort{{Port: 1, Addresses: []string{"192.0.2.1"}}}, "port_not_loopback"},
	} {
		_, err := findCodeStudioPort(t.Context(), &fakePortBackend{ports: tc.ports}, 1)
		if t.Run(name, func(t *testing.T) { requireCodeStudioError(t, err, http.StatusConflict, tc.code) }); err == nil {
			t.Errorf("%s: no error", name)
		}
	}
}
