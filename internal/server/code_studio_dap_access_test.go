package server

import (
	"cmp"
	"net/http"
	"net/http/httptest"
	"os"
	"strings"
	"testing"
	"time"

	"aurago/internal/config"
	"aurago/internal/security"

	"github.com/gorilla/websocket"
)

// dapTestAccess is a debug bridge behind a login, with a program of two processes.
type dapTestAccess struct {
	*accessTest
	env             *dapTestServer
	adapter         *dapTestAdapter
	root, child     *dapTestPage
	toRoot, toChild *dapTestConn
}

func newDAPTestAccess(t *testing.T, bearer bool, valid time.Duration) *dapTestAccess {
	t.Helper()
	env := newDAPTestServer(t)
	a := &dapTestAccess{accessTest: &accessTest{runTestServer: &env.runTestServer}, env: env}
	vault, err := security.NewVault(strings.Repeat("d", 64), t.TempDir()+"/vault.bin")
	if err != nil {
		t.Fatal(err)
	}
	if a.TokenManager, err = security.NewTokenManager(vault, t.TempDir()+"/tokens.bin"); err != nil {
		t.Fatal(err)
	}
	token, meta, err := a.TokenManager.Create("studio", []string{desktopScopeWrite}, nil)
	if err != nil {
		t.Fatal(err)
	}
	a.id = meta.ID
	if err := os.MkdirAll(a.Cfg.Directories.DataDir, 0o700); err != nil { // for the revoked sessions
		t.Fatal(err)
	}
	a.initConfigSnapshot()
	a.configure(func(cfg *config.Config) { cfg.Auth.Enabled = true })
	if a.login(valid); bearer {
		env.header = http.Header{"Authorization": {"Bearer " + token}}
	} else {
		env.header = a.withCookie()
	}
	a.root = env.page(t, "node", 1)
	a.adapter = env.adapter(t)
	a.toRoot = a.adapter.connection(t)
	a.root.send(t, dapTestLaunch("node", 1))
	a.toRoot.next(t)
	a.child, a.toChild = env.adopt(t, a.adapter, a.root, a.toRoot, 10, "main", 2)
	return a
}

// A run goes on without its page; a debugged program ends with the right to debug it, since
// nobody could reach it again. From that moment on the adapter gets nothing of the page.
func TestCodeStudioDAPEndsWithTheAccess(t *testing.T) {
	const after = `{"seq":9,"type":"request","command":"evaluate","arguments":{"expression":"after"}}`
	for name, tc := range map[string]struct {
		close  int
		reason string
		bearer bool
		valid  time.Duration // of the login
		end    func(t *testing.T, a *dapTestAccess)
	}{
		"logout": {close: codeStudioCloseSignedOut, reason: "The login has ended.", end: func(t *testing.T, a *dapTestAccess) {
			r := httptest.NewRequest(http.MethodPost, "/api/auth/logout", nil)
			r.AddCookie(a.cookie)
			if !revokeRequestSession(a.Server, r) {
				t.Fatal("the session was not revoked")
			}
		}},
		"expired login": {close: codeStudioCloseSignedOut, reason: "The login has ended.", valid: 5 * time.Second, end: func(_ *testing.T, a *dapTestAccess) {
			time.Sleep(time.Until(signedSessionExpiry(a.Cfg.Auth.SessionSecret, a.cookie.Value)))
		}},
		"revoked token": {close: codeStudioCloseSignedOut, reason: "The login has ended.", bearer: true, end: func(t *testing.T, a *dapTestAccess) {
			if err := a.TokenManager.Delete(a.id); err != nil {
				t.Fatal(err)
			}
		}},
		"read-only": {close: codeStudioCloseForbidden, reason: "The desktop is read-only.", end: func(_ *testing.T, a *dapTestAccess) {
			a.configure(func(cfg *config.Config) { cfg.VirtualDesktop.ReadOnly = true })
		}},
		"Code Studio off": {close: codeStudioCloseForbidden, reason: "Code Studio is switched off.", end: func(_ *testing.T, a *dapTestAccess) {
			a.configure(func(cfg *config.Config) { cfg.VirtualDesktop.CodeStudio.Enabled = false })
		}},
		"desktop off": {close: codeStudioCloseForbidden, reason: "The desktop is switched off.", end: func(_ *testing.T, a *dapTestAccess) {
			a.configure(func(cfg *config.Config) { cfg.VirtualDesktop.Enabled = false })
		}},
		"Docker read-only": {close: codeStudioCloseForbidden, reason: "Docker is read-only.", end: func(_ *testing.T, a *dapTestAccess) {
			a.configure(func(cfg *config.Config) { cfg.Docker.ReadOnly = true })
		}},
	} {
		t.Run(name, func(t *testing.T) {
			a := newDAPTestAccess(t, tc.bearer, cmp.Or(tc.valid, time.Hour))
			tc.end(t, a)
			began := time.Now()
			if name != "logout" { // there nobody but the bridge itself notices the end
				_ = a.root.WriteMessage(websocket.TextMessage, []byte(after))
				_ = a.child.WriteMessage(websocket.TextMessage, []byte(after))
			}

			messages, reason := a.root.requireClose(t, tc.close)
			if len(messages) != 0 || reason != tc.reason {
				t.Errorf("the page was closed with %q after %q", reason, messages)
			}
			// The other page can hear the end of the program first.
			_ = a.child.SetReadDeadline(began.Add(2 * dapTestWait))
			var err error
			for err == nil {
				_, _, err = a.child.ReadMessage()
			}
			if !websocket.IsCloseError(err, tc.close, websocket.CloseNormalClosure) {
				t.Errorf("the page of the process was closed with %v", err)
			}
			if took := time.Since(began); took > 5*time.Second { // below 1 s, but test machines are busy
				t.Errorf("the sockets ended after %s", took)
			} else {
				t.Logf("%s: the sockets ended after %s", name, took.Round(time.Millisecond))
			}

			a.toChild.requireDisconnect(t, true)
			a.toRoot.requireDisconnect(t, true)
			for _, conn := range []*dapTestConn{a.toRoot, a.toChild} {
				if raw := conn.next(t); raw != "" {
					t.Errorf("after the end the adapter got %s", raw)
				}
			}
			a.env.requireSessionOver(t, a.adapter)
		})
	}
}
