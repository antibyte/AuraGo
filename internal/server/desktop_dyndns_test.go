package server

import (
	"context"
	"crypto/tls"
	"encoding/base64"
	"encoding/json"
	"errors"
	"io"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"testing"
	"time"

	"aurago/internal/config"
	"aurago/internal/dyndns"
	"aurago/internal/security"
)

func newDynTest(t *testing.T) *desktopDynDNS {
	t.Helper()
	v, err := security.NewVault(strings.Repeat("12", 32), filepath.Join(t.TempDir(), "vault.bin"))
	if err != nil {
		t.Fatal(err)
	}
	cfg := &config.Config{}
	cfg.Server.Host = "127.0.0.1"
	cfg.VirtualDesktop.Enabled = true
	s := &Server{Cfg: cfg, Vault: v}
	t.Cleanup(s.revokeDesktopRuns)
	return &desktopDynDNS{s: s, wake: make(chan struct{}, 1), status: make(map[string]dynStatus)}
}

func dynCall(t *testing.T, d *desktopDynDNS, body string, c *http.Cookie, want int, edits ...func(*http.Request)) *httptest.ResponseRecorder {
	t.Helper()
	method := "POST"
	if body == "" {
		method = "GET"
	}
	req := httptest.NewRequest(method, "http://localhost"+dynRoute, strings.NewReader(body))
	ctx, cancel := context.WithCancel(req.Context())
	defer cancel()
	req = req.WithContext(ctx)
	req.RemoteAddr = "127.0.0.1:1234"
	req.Header.Set("Origin", "http://localhost")
	req.Header.Set("Content-Type", "application/json")
	if c != nil {
		req.AddCookie(c)
	}
	for _, edit := range edits {
		edit(req)
	}
	w := httptest.NewRecorder()
	requireAdmin(d.s, d).ServeHTTP(w, req)
	if w.Code != want {
		var res dyndns.Reply
		_ = json.Unmarshal(w.Body.Bytes(), &res)
		t.Fatalf("DynDNS request returned %d (%s), want %d", w.Code, res.Error, want)
	}
	return w
}

func dynTestKey(ch string) string {
	return base64.RawURLEncoding.EncodeToString([]byte(strings.Repeat(ch, 32)))
}

func dynTestResponse(status int, content string) *http.Response {
	return &http.Response{StatusCode: status, Body: io.NopCloser(strings.NewReader(content))}
}

func TestDesktopDynDNSSessionRenewal(t *testing.T) {
	d := newDynTest(t)
	d.s.Cfg.Auth.Enabled = true
	d.s.Cfg.Auth.SessionSecret = bearerSchemeTestSessionSecret
	d.fetch = func(*http.Request) (*http.Response, error) {
		return dynTestResponse(200, `{"token":"`+dynTestKey("a")+`"}`), nil
	}
	login := func(value string) func(*http.Request) {
		return func(r *http.Request) {
			r.TLS = &tls.ConnectionState{}
			r.URL.Scheme = "https"
			r.Header.Set("Origin", "https://localhost")
			r.AddCookie(&http.Cookie{Name: sessionCookieName, Value: value})
		}
	}
	secret := d.s.Cfg.Auth.SessionSecret
	first := createSessionValue(secret, time.Now().Add(time.Minute))
	dynCall(t, d, "", nil, 401)
	w := dynCall(t, d, `{"action":"request","email":"a@example.org"}`, nil, 200, login(first))
	cookies := w.Result().Cookies()
	if len(cookies) != 1 || !cookies[0].Secure || cookies[0].MaxAge != 600 {
		t.Fatal("insecure or missing verification cookie")
	}
	renewed := signSessionValue(secret, time.Now().Add(time.Hour), sessionNonce(first))
	next := createSessionValue(secret, time.Now().Add(time.Hour))
	if !strings.Contains(dynCall(t, d, "", cookies[0], 200, login(renewed)).Body.String(), `"phase":"verify"`) ||
		!strings.Contains(dynCall(t, d, "", cookies[0], 200, login(next)).Body.String(), `"phase":""`) {
		t.Fatal("verification must survive renewal but not a new login")
	}
	dynCall(t, d, "", cookies[0], 401, login(createSessionValue(secret, time.Now().Add(-time.Minute))))
}

func TestDesktopDynDNSGuards(t *testing.T) {
	d := newDynTest(t)
	d.fetch = func(*http.Request) (*http.Response, error) { t.Fatal("unexpected network request"); return nil, nil }
	get := dynCall(t, d, "", nil, 200)
	if !strings.Contains(get.Header().Get("Cache-Control"), "no-store") {
		t.Fatal("cacheable")
	}
	const req = `{"action":"request","email":"a@example.org"}`
	for _, edit := range []func(*http.Request){
		func(r *http.Request) { r.RemoteAddr = "192.0.2.1:2222" },
		func(r *http.Request) { r.Header.Set("Origin", "http://othersite.test") },
		func(r *http.Request) { r.Header.Del("Origin") },
		func(r *http.Request) { r.Header.Set("Sec-Fetch-Site", "cross-site") },
		func(r *http.Request) { r.Header.Set("Authorization", "Bearer test") },
		func(r *http.Request) { r.URL.RawQuery = "email=bad" },
		func(r *http.Request) { r.Host = "other.test"; r.Header.Set("Origin", "http://other.test") },
	} {
		dynCall(t, d, req, nil, 403, edit)
	}
	dynCall(t, d, req+"{}", nil, 400)
	dynCall(t, d, req+strings.Repeat(" ", 2048), nil, 400)
	dynCall(t, d, `{"action":"verify","code":"12345678"}`, nil, 403)
	dynCall(t, d, `{"action":"configure","name":"mail"}`, nil, 400)
	dynCall(t, d, `{"action":"request","url":"https://other.invalid"}`, nil, 400)
	d.s.Cfg.VirtualDesktop.ReadOnly = true
	dynCall(t, d, req, nil, 403)
	dynCall(t, d, `{"action":"logout"}`, nil, 200)
	d.sync(t.Context())
	d.s.Cfg.VirtualDesktop.Enabled = false
	dynCall(t, d, "", nil, 403)
}

func TestDesktopDynDNSCheckBeforeLogin(t *testing.T) {
	d := newDynTest(t)
	const query = `{"action":"check","name":"  Home-Office "}`
	d.fetch = func(*http.Request) (*http.Response, error) { t.Fatal("unexpected lookup"); return nil, nil }
	dynCall(t, d, query, nil, 403, func(r *http.Request) { r.Header.Set("Origin", "https://other.invalid") })
	dynCall(t, d, query, nil, 403, func(r *http.Request) { r.Header.Set("Authorization", "Bearer agent") })
	dynCall(t, d, `{"action":"check","name":"mail"}`, nil, 400)
	dynCall(t, d, `{"action":"reserve","name":"home-office"}`, nil, 403)
	d.s.Cfg.VirtualDesktop.ReadOnly = true
	cookie := &http.Cookie{Name: "aurago_dyn_local", Value: "verify." + dynTestKey("a")}
	answer := `{"available":true,"token":"ignore","key":"ignore","names":[{"name":"hidden"}]}`
	d.fetch = func(r *http.Request) (*http.Response, error) {
		raw, err := io.ReadAll(r.Body)
		if err != nil || string(raw) != `{"action":"check","name":"home-office"}` ||
			r.URL.String() != "https://dyn.aurago.org/api" || r.Header.Get("Authorization") != "" || r.Header.Get("Cookie") != "" {
			t.Fatal("name checks may transmit only the label and action")
		}
		return dynTestResponse(200, answer), nil
	}
	for _, c := range []*http.Cookie{nil, cookie} {
		w := dynCall(t, d, query, c, 200)
		if strings.TrimSpace(w.Body.String()) != `{"available":true}` || len(w.Result().Cookies()) != 0 {
			t.Fatal("unexpected data or session change on lookup")
		}
	}
	answer = `{"available":false}`
	if strings.TrimSpace(dynCall(t, d, query, nil, 200).Body.String()) != answer {
		t.Fatal("missing negative availability")
	}
	answer = `{}`
	dynCall(t, d, query, nil, 502)
	answer = `{"error":"rate_limit"}`
	dynCall(t, d, query, nil, 429)
}

func TestDesktopDynDNSIdentityAndRotation(t *testing.T) {
	d := newDynTest(t)
	pending, session, auto, router := dynTestKey("a"), dynTestKey("b"), dynTestKey("c"), dynTestKey("d")
	calls := 0
	d.fetch = func(req *http.Request) (*http.Response, error) {
		if req.URL.RawQuery != "" || req.URL.Scheme != "https" {
			t.Fatal("unsafe request")
		}
		if req.URL.Path == "/nic/update" {
			name, key, ok := req.BasicAuth()
			if !ok || name != "house" || key != auto {
				t.Fatal("wrong updater credential")
			}
			calls++
			switch req.URL.Host {
			case "v4.dyn.aurago.org":
				return dynTestResponse(200, "good 8.8.8.8\n"), nil
			case "v6.dyn.aurago.org":
				return dynTestResponse(200, "nochg 2606:4700:4700::1111\n"), nil
			}
			t.Fatal("wrong updater host")
		}
		if req.URL.String() != "https://dyn.aurago.org/api" {
			t.Fatal("unexpected endpoint")
		}
		var in dyndns.Request
		if err := json.NewDecoder(req.Body).Decode(&in); err != nil {
			t.Fatal(err)
		}
		var out dyndns.Reply
		auth := req.Header.Get("Authorization")
		switch in.Action {
		case "request":
			if auth != "" {
				t.Fatal("old identity leaked")
			}
			out.Token = pending
		case "verify":
			if auth != "Bearer "+pending || in.Code != "12345678" {
				t.Fatal("wrong challenge")
			}
			if security.Scrub(in.Code) == in.Code {
				t.Fatal("the mail code is readable in logs while it is in use")
			}
			out.Token = session
		case "configure":
			if auth != "Bearer "+session {
				t.Fatal("wrong session")
			}
			out.Key = auto
			if in.Mode == "router" {
				out.Key = router
			}
			out.Names = []dyndns.Record{{Name: in.Name, KeyID: "0123456789abcdef", Mode: in.Mode, Family: in.Family}}
		default:
			t.Fatalf("unexpected action %s", in.Action)
		}
		raw, _ := json.Marshal(out)
		return dynTestResponse(200, string(raw)), nil
	}
	var c *http.Cookie
	for _, body := range []string{`{"action":"request","email":"a@example.org"}`, `{"action":"verify","code":"12345678"}`} {
		res := dynCall(t, d, body, c, 200)
		cookies := res.Result().Cookies()
		if len(cookies) != 1 || !cookies[0].HttpOnly || cookies[0].Path != dynRoute || cookies[0].SameSite != http.SameSiteStrictMode || strings.Contains(res.Body.String(), `"token"`) {
			t.Fatal("invalid challenge cookie")
		}
		c = cookies[0]
	}
	if got := security.Scrub("Order 12345678"); got != "Order 12345678" {
		t.Fatalf("a used mail code still hides the same digits elsewhere: %q", got)
	}
	w := dynCall(t, d, `{"action":"configure","mode":"auto","name":"house","family":"both"}`, c, 200)
	if strings.Contains(w.Body.String(), auto) {
		t.Fatal("auto credential in browser")
	}
	if _, err := d.s.Vault.ReadSecretForAgent(dynVaultKey); !errors.Is(err, security.ErrSecretAgentAccessDenied) {
		t.Fatal("agent could read the secret")
	}
	d.s.Cfg.VirtualDesktop.ReadOnly = true
	d.sync(t.Context())
	if calls != 0 {
		t.Fatal("read-only update")
	}
	d.s.Cfg.VirtualDesktop.ReadOnly = false
	d.sync(t.Context())
	info := dynCall(t, d, "", nil, 200).Body.String()
	if calls != 2 || !strings.Contains(info, "8.8.8.8") || !strings.Contains(info, "2606:4700:4700::1111") || strings.Contains(info, auto) {
		t.Fatal("back-end update missing or leaked key")
	}
	res := dynCall(t, d, `{"action":"configure","mode":"router","name":"house","family":"ipv4"}`, c, 200)
	if !strings.Contains(res.Body.String(), router) {
		t.Fatal("missing one-time router credential")
	}
	if _, err := d.s.Vault.ReadSecret(dynVaultKey); !errors.Is(err, security.ErrSecretNotFound) {
		t.Fatal("stale updater key")
	}
	d.sync(t.Context())
	if calls != 2 || strings.Contains(dynCall(t, d, "", c, 200).Body.String(), router) {
		t.Fatal("router key retained or auto still running")
	}
}

func TestDesktopDynDNSForgetCancelsUpdates(t *testing.T) {
	d := newDynTest(t)
	raw, _ := json.Marshal(map[string]dynBinding{"first": {Key: dynTestKey("f"), KeyID: "0123456789abcdef", Family: "both"}})
	if err := d.s.Vault.WriteSecret(dynVaultKey, string(raw)); err != nil {
		t.Fatal(err)
	}
	started, finished := make(chan struct{}), make(chan struct{})
	d.fetch = func(r *http.Request) (*http.Response, error) {
		if r.URL.Host != "v4.dyn.aurago.org" {
			t.Error("late second update")
			return nil, context.Canceled
		}
		close(started)
		<-r.Context().Done()
		return nil, r.Context().Err()
	}
	go func() { d.sync(t.Context()); close(finished) }()
	select {
	case <-started:
	case <-time.After(3 * time.Second):
		t.Fatal("sync did not start")
	}
	dynCall(t, d, `{"action":"forget","name":"first"}`, nil, 200)
	select {
	case <-finished:
	case <-time.After(3 * time.Second):
		t.Fatal("sync not cancelled")
	}
	if len(d.status) != 0 {
		t.Fatal("stale result")
	}
}
