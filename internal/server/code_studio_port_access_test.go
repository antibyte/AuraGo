package server

import (
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"aurago/internal/config"
	"aurago/internal/desktop"

	"github.com/gorilla/websocket"
)

// portTestLive is a page with an open WebSocket and an open event stream.
type portTestLive struct {
	env    *portTestEnv
	opened portTestOpened
	conn   *websocket.Conn
	ends   chan string
}

func (env *portTestEnv) live(t *testing.T, o portTestOpened) *portTestLive {
	t.Helper()
	conn, _, err := env.socket(t, o, "/hmr")
	if err != nil {
		t.Fatal(err)
	}
	live := &portTestLive{env: env, opened: o, conn: conn, ends: make(chan string, 2)}
	live.requireOpen(t, "at first")
	events := env.send(t, http.MethodGet, o.base+"/events", nil, o.headers...)
	if _, err := io.ReadFull(events.Body, make([]byte, 9)); err != nil {
		t.Fatal(err)
	}
	go func() { _, _ = io.Copy(io.Discard, events.Body); live.ends <- "events" }()
	return live
}

// requireOpen also proves that the stream has not ended.
func (l *portTestLive) requireOpen(t *testing.T, when string) {
	t.Helper()
	if err := l.conn.WriteMessage(websocket.TextMessage, []byte("x")); err != nil {
		t.Fatalf("%s: %v", when, err)
	}
	if _, _, err := l.conn.ReadMessage(); err != nil {
		t.Fatalf("%s: %v", when, err)
	}
	resp := l.env.send(t, http.MethodGet, l.opened.base+"/again", nil, l.opened.headers...) // another stream, so nobody reads it to its end
	_ = resp.Body.Close()
	if resp.StatusCode != http.StatusOK {
		t.Fatalf("%s: a new request = %d", when, resp.StatusCode)
	}
	select {
	case what := <-l.ends:
		t.Fatalf("%s: the %s ended", when, what)
	default:
	}
}

func (l *portTestLive) requireEnd(t *testing.T) {
	t.Helper()
	start := time.Now()
	go func() { _, _, _ = l.conn.ReadMessage(); l.ends <- "socket" }()
	for range 2 {
		select {
		case what := <-l.ends:
			t.Logf("%s ended after %v", what, time.Since(start).Round(time.Millisecond))
		case <-time.After(time.Until(start.Add(10 * time.Second))): // below 1 s, but test machines are busy
			t.Fatal("a connection is still open")
		}
	}
	if resp, body := l.env.get(t, l.opened, "/"); resp.StatusCode != http.StatusForbidden {
		t.Errorf("a new request = %d %s", resp.StatusCode, body)
	}
}

func (env *portTestEnv) configure(change func(cfg *config.Config)) {
	env.CfgMu.Lock()
	defer env.CfgMu.Unlock()
	change(env.Cfg)
}

func (env *portTestEnv) logout(t *testing.T, session string) {
	t.Helper()
	r := httptest.NewRequest(http.MethodPost, "/", nil)
	r.AddCookie(&http.Cookie{Name: sessionCookieName, Value: session})
	if !revokeRequestSession(env.Server, r) {
		t.Fatal("logout failed")
	}
}

// Everything that ends the right to a port ends its open connections within a second.
func TestCodeStudioPortConnectionsEndWithTheRight(t *testing.T) {
	server := portTestSocketServer(t)
	settings := func(change func(cfg *config.Config)) func(*testing.T, *portTestEnv) {
		return func(_ *testing.T, env *portTestEnv) { env.configure(change) }
	}
	for name, tc := range map[string]struct {
		mode string
		end  func(*testing.T, *portTestEnv)
	}{
		"logout": {codeStudioPortPath, func(t *testing.T, env *portTestEnv) {
			resp, body := env.read(t, http.MethodPost, env.origin+"/api/auth/logout", "Origin", env.origin, "Cookie", sessionCookieName+"="+env.session)
			if resp.StatusCode != http.StatusOK {
				t.Fatalf("logout = %d %s", resp.StatusCode, body)
			}
		}},
		"logout with a gateway":     {codeStudioPortGateway, func(t *testing.T, env *portTestEnv) { env.logout(t, env.session) }},
		"logout on this machine":    {codeStudioPortLocalhost, func(t *testing.T, env *portTestEnv) { env.logout(t, env.session) }},
		"read-only":                 {codeStudioPortLocalhost, settings(func(cfg *config.Config) { cfg.VirtualDesktop.ReadOnly = true })},
		"read-only gateway":         {codeStudioPortGateway, settings(func(cfg *config.Config) { cfg.VirtualDesktop.ReadOnly = true })},
		"desktop disabled":          {codeStudioPortPath, settings(func(cfg *config.Config) { cfg.VirtualDesktop.Enabled = false })},
		"code studio disabled":      {codeStudioPortPath, settings(func(cfg *config.Config) { cfg.VirtualDesktop.CodeStudio.Enabled = false })},
		"docker disabled":           {codeStudioPortPath, settings(func(cfg *config.Config) { cfg.Docker.Enabled = false })},
		"docker read-only":          {codeStudioPortPath, settings(func(cfg *config.Config) { cfg.Docker.ReadOnly = true })},
		"docker read-only, gateway": {codeStudioPortGateway, settings(func(cfg *config.Config) { cfg.Docker.ReadOnly = true })},
		"another container": {codeStudioPortPath, func(t *testing.T, env *portTestEnv) {
			env.container.containers = []desktop.CodeDockerContainer{{ID: "code-2", Names: []string{"/aurago-code-studio"}}}
			env.container.inspectByName = map[string]desktop.CodeDockerInspect{"code-2": {ID: "code-2", Name: "/aurago-code-studio", State: desktop.CodeDockerState{Running: true}, NetworkMode: "none"}}
			if id, err := env.DesktopService.CodeContainer().EnsureContainer(t.Context()); err != nil || id != "code-2" {
				t.Fatalf("container = %q %v", id, err)
			}
		}},
	} {
		t.Run(name, func(t *testing.T) {
			env := newPortTestEnv(t, server)
			live := env.live(t, env.open(t, tc.mode, server))
			tc.end(t, env)
			live.requireEnd(t)
		})
	}
}

func TestCodeStudioPortTokenOfADesktopClient(t *testing.T) {
	server := portTestSocketServer(t)
	env := newPortTestEnv(t, server)
	token, meta, err := env.TokenManager.Create("client", []string{desktopScopeRead, desktopScopeWrite}, nil)
	if err != nil {
		t.Fatal(err)
	}
	resp, body := env.read(t, http.MethodPost, fmt.Sprintf("%s/api/code-studio/ports/%d/open", env.origin, portTestPort(server)), "Authorization", "Bearer "+token, "User-Agent", portTestSafari)
	var o portTestOpened
	if err := json.Unmarshal([]byte(body), &o.codeStudioPortOpened); err != nil || resp.StatusCode != http.StatusOK || strings.Contains(body, token) {
		t.Fatalf("open = %d %s", resp.StatusCode, body)
	}
	o.base = env.origin + strings.TrimSuffix(o.URL, "/")
	live := env.live(t, o)
	if err := env.TokenManager.Delete(meta.ID); err != nil {
		t.Fatal(err)
	}
	live.requireEnd(t)
	waitCodeStudioLSP(t, "the end of the watch", func() bool {
		env.codeStudioPorts.mu.Lock()
		defer env.codeStudioPorts.mu.Unlock()
		return !env.codeStudioPorts.watching
	})
}

// The page of the studio renews the cookie of its login. A preview only knows the one with
// which it was opened, and must neither end before that login nor outlive it.
func TestCodeStudioPortsFollowTheLogin(t *testing.T) {
	server := portTestSocketServer(t)
	eachPortTestMode(t, func(t *testing.T, mode string) {
		const valid = 4 * time.Second // cookies count whole seconds
		login := func(env *portTestEnv) (live *portTestLive, expiry time.Time) {
			env.session = createSessionValue(env.Cfg.Auth.SessionSecret, time.Now().Add(valid))
			return env.live(t, env.open(t, mode, server)), signedSessionExpiry(env.Cfg.Auth.SessionSecret, env.session)
		}
		env := newPortTestEnv(t, server)
		env.mux.HandleFunc("/api/auth/activity", handleAuthActivity(env.Server))
		renewed, expiry := login(env)
		first := env.session
		resp, body := env.read(t, http.MethodPost, env.origin+"/api/auth/activity", "Origin", env.origin, "Cookie", sessionCookieName+"="+env.session)
		if resp.StatusCode != http.StatusOK || len(resp.Cookies()) != 1 || resp.Cookies()[0].Value == env.session {
			t.Fatalf("renewal = %d %s", resp.StatusCode, body)
		}
		stranger, second := login(env) // another login, which nobody renews
		time.Sleep(time.Until(expiry) + 2*codeStudioPortWatch)
		if validateSessionValue(env.Cfg.Auth.SessionSecret, first) {
			t.Fatal("the first cookie is still valid")
		}
		renewed.requireOpen(t, "after the old expiry")
		time.Sleep(time.Until(second))
		stranger.requireEnd(t)
		renewed.requireOpen(t, "after the end of the other login")

		env.logout(t, resp.Cookies()[0].Value)
		renewed.requireEnd(t)
	})
}

func TestCodeStudioPortsAndASwitchedLogin(t *testing.T) {
	server := portTestSocketServer(t)
	login := func(env *portTestEnv, on bool) { env.configure(func(cfg *config.Config) { cfg.Auth.Enabled = on }) }
	for _, mode := range []string{codeStudioPortPath, codeStudioPortLocalhost} { // the gateway needs a login
		t.Run(mode, func(t *testing.T) {
			env := newPortTestEnv(t, server)
			closed := env.live(t, env.open(t, mode, server))
			login(env, false)
			time.Sleep(2 * codeStudioPortWatch)
			closed.requireOpen(t, "without a login")
			// The browser still sends the cookie of its login. Who opens now does not need it.
			open := env.live(t, env.open(t, mode, server))
			if open.opened.base == closed.opened.base {
				t.Error("without a login the grant of a login was used again")
			}
			login(env, true)
			open.requireEnd(t)
			closed.requireOpen(t, "with the login again")
		})
	}
	t.Run(codeStudioPortGateway, func(t *testing.T) {
		env := newPortTestEnv(t, server)
		live := env.live(t, env.open(t, codeStudioPortGateway, server))
		login(env, false)
		time.Sleep(2 * codeStudioPortWatch)
		live.requireOpen(t, "without a login")
	})
}
