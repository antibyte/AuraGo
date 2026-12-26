package server

import (
	"bufio"
	"fmt"
	"io"
	"net"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"sync"
	"testing"

	"github.com/gorilla/websocket"
)

// These tests look at the ports from the side of a workspace that wants to act as the user.

// hostileHeaders are what a server can send to reach beyond its page.
var hostileHeaders = map[string]string{
	"Set-Cookie":                          sessionCookieName + "=stolen; Path=/",
	"Clear-Site-Data":                     `"*"`,
	"Content-Security-Policy":             "sandbox allow-scripts allow-same-origin",
	"Access-Control-Allow-Origin":         "http://evil.example",
	"Access-Control-Allow-Credentials":    "true",
	"Service-Worker-Allowed":              "/",
	"Strict-Transport-Security":           "max-age=31536000; includeSubDomains",
	"Alt-Svc":                             `h3="evil.example:443"`,
	"Www-Authenticate":                    `Basic realm="AuraGo"`,
	"Cross-Origin-Opener-Policy":          "same-origin",
	"Cross-Origin-Resource-Policy":        "same-origin",
	"X-Frame-Options":                     "DENY",
	"Referrer-Policy":                     "unsafe-url",
	"Report-To":                           `{"group":"x","max_age":1,"endpoints":[{"url":"http://evil.example"}]}`,
	"Nel":                                 `{"report_to":"x","max_age":1}`,
	"Content-Security-Policy-Report-Only": "default-src 'none'; report-uri http://evil.example",
	"Cache-Control":                       "public, max-age=31536000, immutable",
	"X-Accel-Redirect":                    "/internal/data",
	"X-Sendfile":                          "/etc/passwd",
	"Sec-Session-Registration":            `(ES256);path="/reg"`,
	"Origin-Agent-Cluster":                "?1",
	"Use-As-Dictionary":                   `match="/*"`,
	"X-Content-Type-Options":              "off",
}

// requireSandboxed checks the rule of path mode: every answer takes the origin of AuraGo
// from what it carries and gives nothing to that origin.
func requireSandboxed(t *testing.T, name string, h http.Header) {
	t.Helper()
	if got := h["Content-Security-Policy"]; !slices.Equal(got, []string{codeStudioPreviewCSP}) {
		t.Errorf("%s: policy = %q", name, got)
	}
	for header, want := range map[string]string{"Referrer-Policy": "no-referrer", "X-Content-Type-Options": "nosniff", "Cache-Control": "no-store",
		"Access-Control-Allow-Origin": "*", "Cross-Origin-Resource-Policy": "cross-origin"} {
		if got := h[header]; !slices.Equal(got, []string{want}) {
			t.Errorf("%s: %s = %q", name, header, got)
		}
	}
	for header := range hostileHeaders {
		switch header {
		case "Content-Security-Policy", "Referrer-Policy", "X-Content-Type-Options", "Cache-Control", "Access-Control-Allow-Origin", "Cross-Origin-Resource-Policy":
		default:
			if got := h.Values(header); len(got) > 0 {
				t.Errorf("%s: %s = %q", name, header, got)
			}
		}
	}
	for header, values := range h {
		if strings.Contains(strings.Join(values, " "), "allow-same-origin") {
			t.Errorf("%s: %s = %q", name, header, values)
		}
	}
}

func hostileServer(t *testing.T) *httptest.Server {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		for name, value := range hostileHeaders {
			w.Header().Set(name, value)
		}
		send := func(status int, media, body string) {
			w.Header().Set("Content-Type", media)
			w.WriteHeader(status)
			_, _ = io.WriteString(w, body)
		}
		switch r.URL.Path {
		case "/svg":
			send(200, "image/svg+xml", `<svg xmlns="http://www.w3.org/2000/svg"><script>1</script></svg>`)
		case "/xml":
			send(200, "application/xhtml+xml", `<html xmlns="http://www.w3.org/1999/xhtml"><script>1</script></html>`)
		case "/pdf":
			send(200, "application/pdf", "%PDF")
		case "/no-type":
			w.Header()["Content-Type"] = nil
			_, _ = io.WriteString(w, "<html><script>1</script>")
		case "/error":
			send(500, "text/html", "<h1>broken</h1>")
		case "/login":
			send(401, "text/html", "<h1>login</h1>")
		case "/empty":
			w.WriteHeader(http.StatusNoContent)
		case "/not-modified":
			w.WriteHeader(http.StatusNotModified)
		case "/part":
			w.Header().Set("Content-Range", "bytes 0-1/10")
			send(206, "text/html", "<p")
		case "/redirect":
			w.Header().Set("Location", "/api/config")
			w.WriteHeader(http.StatusFound)
		case "/early":
			w.WriteHeader(http.StatusEarlyHints) // with every header above
			send(200, "text/html", "ok")
		case "/cut":
			panic(http.ErrAbortHandler)
		case "/socket":
			conn, err := (&websocket.Upgrader{CheckOrigin: func(*http.Request) bool { return true }}).Upgrade(w, r, w.Header())
			if err == nil {
				_ = conn.Close()
			}
		case "/trailer":
			w.Header().Set("Trailer", "Set-Cookie, Clear-Site-Data")
			_, _ = io.WriteString(w, "body")
			w.(http.Flusher).Flush()
			w.Header().Set("Set-Cookie", "a=b")
		default:
			send(200, "text/html", "<html><head></head><body>page</body></html>")
		}
	}))
	t.Cleanup(server.Close)
	return server
}

func TestCodeStudioPortEveryAnswerIsSandboxed(t *testing.T) {
	server := hostileServer(t)
	env := newPortTestEnv(t, server)
	o := env.open(t, codeStudioPortPath, server)
	type request struct {
		method, path string
		status       int
		headers      []string
	}
	for _, tc := range []request{
		{"GET", "/", 200, nil},
		{"HEAD", "/", 200, nil},
		{"POST", "/", 200, []string{"Origin", "null"}},
		{"GET", "/svg", 200, nil},
		{"GET", "/xml", 200, nil},
		{"GET", "/pdf", 200, nil},
		{"GET", "/no-type", 200, nil},
		{"GET", "/error", 500, nil},
		{"GET", "/login", 401, nil},
		{"GET", "/empty", 204, nil},
		{"GET", "/not-modified", 304, nil},
		{"GET", "/part", 206, nil},
		{"GET", "/redirect", 302, nil},
		{"GET", "/early", 200, nil},
		{"GET", "/trailer", 200, nil},
		{"GET", "/cut", 502, nil},
		{"GET", codeStudioPortShimPath, 200, nil},
		{"HEAD", codeStudioPortShimPath, 200, nil},
		{"GET", "/sw.js", 403, []string{"Service-Worker", "script"}},
		{"OPTIONS", "/api", 204, []string{"Origin", "null", "Access-Control-Request-Method", "PUT", "Access-Control-Request-Headers", "authorization, x-a"}},
		{"GET", "/", 403, []string{"Origin", env.origin}},            // AuraGo itself
		{"GET", "/", 403, []string{"Origin", "http://evil.example"}}, // somebody who has the address
	} {
		name := fmt.Sprint(tc.method, " ", tc.path, " ", tc.headers)
		resp, body := env.read(t, tc.method, o.base+tc.path, append(o.headers, tc.headers...)...)
		if resp.StatusCode != tc.status {
			t.Errorf("%s = %d %s, want %d", name, resp.StatusCode, body, tc.status)
		}
		requireSandboxed(t, name, resp.Header)
		if len(resp.Trailer) > 0 {
			t.Errorf("%s: trailer = %v", name, resp.Trailer)
		}
	}
	for name, address := range map[string]string{
		"unknown token": env.origin + codeStudioPortPrefix + strings.Repeat("0", 64) + "/",
		"no token":      env.origin + codeStudioPortPrefix,
		"no slash":      strings.TrimSuffix(env.origin+o.URL, "/"),
	} {
		resp, _ := env.read(t, http.MethodGet, address)
		requireSandboxed(t, name, resp.Header)
	}
	_, resp, err := env.socket(t, o, "/socket")
	if err != nil {
		t.Fatal(err)
	}
	requireSandboxed(t, "upgrade", resp.Header)

	if resp, _ := env.get(t, o, "/redirect"); resp.Header.Get("Location") != codeStudioPortPrefix+o.token()+"/api/config" {
		t.Errorf("a redirect leaves the page: %q", resp.Header.Get("Location"))
	}
}

// What the other two modes let through belongs to the own host of the page.
func TestCodeStudioPortHostedAnswers(t *testing.T) {
	server := hostileServer(t)
	for _, mode := range []string{codeStudioPortLocalhost, codeStudioPortGateway} {
		t.Run(mode, func(t *testing.T) {
			env := newPortTestEnv(t, server)
			o := env.open(t, mode, server)
			resp, body := env.get(t, o, "/")
			if resp.StatusCode != 200 || !strings.HasSuffix(body, "<body>page</body></html>") || strings.Contains(body, "aurago") {
				t.Errorf("page = %d %s", resp.StatusCode, body)
			}
			for _, name := range []string{"Clear-Site-Data", "Strict-Transport-Security", "Alt-Svc", "Nel", "Report-To", "X-Frame-Options", "X-Accel-Redirect", "X-Sendfile", "Set-Cookie"} {
				if got := resp.Header.Values(name); len(got) > 0 {
					t.Errorf("%s = %q", name, got) // the only cookie wanted to be that of AuraGo
				}
			}
			if got := resp.Header.Get("Referrer-Policy"); got != "no-referrer" {
				t.Errorf("Referrer-Policy = %q", got)
			}
			if resp, _ := env.get(t, o, "/", "Origin", env.origin); resp.StatusCode != http.StatusForbidden {
				t.Errorf("a request of AuraGo's page = %d", resp.StatusCode)
			}
			if resp, _ := env.get(t, o, "/", "Origin", "null", "Sec-Fetch-Site", "cross-site"); resp.StatusCode != http.StatusForbidden {
				t.Errorf("a request of a foreign sandbox = %d", resp.StatusCode)
			}
		})
	}
}

func TestCodeStudioPortCookies(t *testing.T) {
	for in, want := range map[string]string{
		"a=b": "a=b; Secure; SameSite=None; Partitioned",
		"a=b; Domain=localhost; Path=/x; HttpOnly; SameSite=Strict; Max-Age=5": "a=b; Path=/x; HttpOnly; Max-Age=5; Secure; SameSite=None; Partitioned",
		`a="x, y"; expires=Wed, 21 Oct 2099 07:28:00 GMT`:                      `a="x, y"; expires=Wed, 21 Oct 2099 07:28:00 GMT; Secure; SameSite=None; Partitioned`,
		sessionCookieName + "=x":                                               "",
		"authelia_session=x":                                                   "",
		" " + previewCookieName + " =x":                                        "",
		"AuraGo_Other=x":                                                       "",
	} {
		if got, ok := codeStudioPortCookie(in); got != want || ok != (want != "") {
			t.Errorf("%q = %q %t, want %q", in, got, ok, want)
		}
	}
	for name, reserved := range map[string]bool{
		"CF_Authorization": true, "CF_AppSession": true, "authelia_session": true, "__Host-authelia_session_csrf": true, "__Host-Http-authelia_session": true,
		"authentik_session": true, "authentik_proxy_4a5b": true, "_oauth2_proxy": true, "_oauth2_proxy_0": true, "_oauth2_proxy_csrf": true, "__Secure-oauth2_proxy": true,
		"_forward_auth": true, "_forward_auth_csrf_4a5b": true, "VouchCookie": true, "VouchCookie_1of2": true, "VouchSession": true, "_pomerium": true, "_pomerium_csrf": true,
		"AWSELBAuthSessionCookie-0": true, "AppServiceAuthSession": true, "GCP_IAAP_AUTH_TOKEN_4A5B": true, "mod_auth_openidc_session": true,
		"session": false, "voucher": false, "connect.sid": false, "__Host-session": false, "auth": false, "forward": false, "csrftoken": false, "": false,
	} {
		if got := reservedCodeStudioPortCookie(name); got != reserved {
			t.Errorf("cookie %q is reserved: %t", name, got)
		}
	}
	h := http.Header{"Cookie": {sessionCookieName + "=s; app=1; CF_Authorization=a.b.c; " + previewCookieName + "=p", `odd="a b"; aurago_x=2;;c`}}
	dropCookies(h, reservedCodeStudioPortCookie)
	if got := h.Values("Cookie"); !slices.Equal(got, []string{`app=1; odd="a b"; c`}) {
		t.Errorf("cookies = %q", got)
	}
	for in, want := range map[string]string{
		"frame-ancestors 'none'":                                      "",
		"default-src 'self'; Frame-Ancestors 'none'; img-src *":       "default-src 'self'; img-src *",
		"frame-ancestors 'none', script-src 'self';frame-ancestors x": "script-src 'self'",
	} {
		h := http.Header{"Content-Security-Policy": {in}}
		dropFrameAncestors(h, "Content-Security-Policy")
		if got := h.Get("Content-Security-Policy"); got != want {
			t.Errorf("policy %q = %q, want %q", in, got, want)
		}
	}
}

func TestCodeStudioPortServerSeesNothingOfTheUser(t *testing.T) {
	var mu sync.Mutex
	var seen http.Header
	var host string
	server := httptest.NewServer(http.HandlerFunc(func(_ http.ResponseWriter, r *http.Request) {
		mu.Lock()
		defer mu.Unlock()
		seen, host = r.Header.Clone(), r.Host
	}))
	t.Cleanup(server.Close)
	eachPortTestMode(t, func(t *testing.T, mode string) {
		env := newPortTestEnv(t, server)
		o := env.open(t, mode, server)
		aurago, _, err := env.TokenManager.Create("other", []string{desktopScopeRead}, nil)
		if err != nil {
			t.Fatal(err)
		}
		cookies := sessionCookieName + "=" + env.session + "; app=1; _oauth2_proxy=x; " + previewCookieName + "=x"
		if mode == codeStudioPortGateway {
			cookies = o.headers[1] + "; " + sessionCookieName + "=" + env.session + "; app=1"
		}
		headers := []string{"Cookie", cookies, "Authorization", "Bearer " + aurago, "Referer", o.base + "/secret", "Origin", o.origin(),
			"X-Aurago-Workspace", "local", "X-Internal-Token", "x", "X-Setup-Token", "x", "Cf-Access-Jwt-Assertion", "x",
			"Tailscale-User-Login", "x", "Remote-User", "x", "X-Authentik-Jwt", "x", "X-Auth-Request-Access-Token", "x", "Proxy-Authorization", "x",
			"X-Token-Subject", "x", "X-Vouch-User", "x", "X-Vouch-Idp-Accesstoken", "x", "X-Userinfo", "x", "X-Access-Token", "x", "X-Id-Token", "x", "X-Auth-User", "x", "Oidc_claim_sub", "x",
			"X-Csrf-Token", "app", "Accept-Language", "de"}
		if mode != codeStudioPortLocalhost { // which refuses what a proxy has forwarded
			headers = append(headers, "X-Forwarded-For", "203.0.113.7", "X-Real-Ip", "203.0.113.7", "Forwarded", "for=203.0.113.7")
		}
		if resp, body := env.get(t, o, "/a%2Fb/../c?x=%zz;y", headers...); resp.StatusCode != http.StatusOK {
			t.Fatalf("%d %s", resp.StatusCode, body)
		}
		mu.Lock()
		got, gotHost := seen, host
		mu.Unlock()
		authority := fmt.Sprintf("localhost:%d", portTestPort(server))
		if gotHost != authority || got.Get("Origin") != "http://"+authority {
			t.Errorf("host %q, origin %q", gotHost, got.Get("Origin"))
		}
		allowed := []string{"Accept-Encoding", "Accept-Language", "Origin", "User-Agent", "X-Csrf-Token"}
		if mode != codeStudioPortPath {
			allowed = append(allowed, "Cookie")
			if got.Get("Cookie") != "app=1" {
				t.Errorf("cookies = %q", got.Get("Cookie"))
			}
		}
		for name, values := range got {
			if !slices.Contains(allowed, name) {
				t.Errorf("%s: %q reached the server", name, values)
			}
		}
		text := fmt.Sprint(got)
		for what, secret := range map[string]string{"session": env.session, "token": aurago, "port token": o.token(), "address": env.origin} {
			if strings.Contains(text, secret) {
				t.Errorf("the %s reached the server: %s", what, text)
			}
		}

		// Credentials that the scripts of the application set pass. A password is added by
		// the browser itself, see TestCodeStudioPortPasswords.
		for value, passes := range map[string]bool{"Bearer application": true, "Token x": true, "Basic YTpi": false, "Digest x": false, "basic\tYTpi": false} {
			env.get(t, o, "/", "Authorization", value, "Cookie", cookies)
			mu.Lock()
			if got := seen.Get("Authorization"); (got == value) != passes || (got != "" && !passes) {
				t.Errorf("Authorization %q arrived as %q", value, got)
			}
			mu.Unlock()
		}
	})
}

// A browser that has a password for a proxy in front of AuraGo adds it to every request for
// the same address. The server must ask for a password of its own before it gets any.
func TestCodeStudioPortPasswords(t *testing.T) {
	var mu sync.Mutex
	var got string
	server := portTestServer(t, func(w http.ResponseWriter, r *http.Request) {
		mu.Lock()
		got = r.Header.Get("Authorization")
		mu.Unlock()
		if challenge := r.URL.Query()["ask"]; len(challenge) > 0 {
			w.Header()["Www-Authenticate"] = challenge
			w.WriteHeader(http.StatusUnauthorized)
		}
	})
	const basic, digest = "Basic YTpi", "Digest username=a"
	eachPortTestMode(t, func(t *testing.T, mode string) {
		env := newPortTestEnv(t, server)
		hosted := mode != codeStudioPortPath
		o := env.open(t, mode, server)
		arrives := func(what, value string, want bool) {
			t.Helper()
			env.get(t, o, "/", "Authorization", value)
			mu.Lock()
			defer mu.Unlock()
			if (got == value) != want || (got != "" && !want) {
				t.Errorf("%s: %q arrived as %q", what, value, got)
			}
		}
		ask := func(query string) *http.Response {
			resp, _ := env.get(t, o, "/login?"+query, "Authorization", basic)
			mu.Lock()
			defer mu.Unlock()
			if got != "" {
				t.Errorf("%s: the server got %q with its question", query, got)
			}
			return resp
		}
		arrives("nobody has asked", basic, false)
		ask("ask=Bearer+realm%3D%22Basic,+Basic+x%22,+basic%3D1,+charset%3D%22UTF-8%22")
		arrives("a word in the text of another scheme", basic, false)
		if resp := ask("ask=Bearer+x%3D1,+BASIC+realm%3D%22a%22"); (resp.Header.Get("Www-Authenticate") != "") != hosted {
			t.Errorf("the browser hears of the question: %q", resp.Header.Get("Www-Authenticate"))
		}
		arrives("the server has asked", basic, hosted)
		arrives("it asked for something else", digest, false)
		if !hosted {
			return
		}
		if mode == codeStudioPortGateway {
			change := func(on bool) {
				env.CfgMu.Lock()
				defer env.CfgMu.Unlock()
				env.Cfg.SecurityProxy.Enabled, env.Cfg.SecurityProxy.BasicAuth.Enabled = on, on
			}
			change(true)
			arrives("the managed proxy has a password", basic, false)
			if resp, _ := env.get(t, o, "/login?ask=Basic"); resp.StatusCode != http.StatusUnauthorized || resp.Header.Get("Www-Authenticate") != "" {
				t.Errorf("the browser asks for a password that cannot arrive: %v", resp.Header)
			}
			change(false)
		}
		arrives("the managed proxy has none", basic, true)

		// Another port is another server.
		other := portTestServer(t, server.Config.Handler.ServeHTTP)
		env.docker.set(func() {
			env.docker.listening = append(env.docker.listening, portsTestRow("127.0.0.1", portTestPort(other), 1000, 99))
		})
		first := o
		o = env.open(t, mode, other)
		arrives("another port has asked", basic, false)

		// The password came already with the request that opened the port, so it is that of
		// a proxy that AuraGo does not know.
		o = first
		origin := env.origin
		if mode == codeStudioPortGateway {
			origin = portTestGateway
		}
		resp := env.send(t, http.MethodPost, fmt.Sprintf("%s/api/code-studio/ports/%d/open", origin, portTestPort(server)), nil,
			"Origin", origin, "Cookie", sessionCookieName+"="+env.session, "Authorization", basic)
		if resp.StatusCode != http.StatusOK {
			t.Fatalf("open = %d", resp.StatusCode)
		}
		arrives("a foreign proxy has a password", basic, false)
	})
}

func TestCodeStudioPortTokensStaySecret(t *testing.T) {
	broken := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		conn, _, _ := http.NewResponseController(w).Hijack()
		_, _ = io.WriteString(conn, "nonsense "+r.URL.Path+"\r\n\r\n")
		_ = conn.Close()
	}))
	t.Cleanup(broken.Close)
	eachPortTestMode(t, func(t *testing.T, mode string) {
		env := newPortTestEnv(t, broken)
		o := env.open(t, mode, broken)
		resp, body := env.get(t, o, "/private-path")
		if resp.StatusCode != http.StatusBadGateway || !strings.Contains(body, `code:"port_not_http"`) {
			t.Errorf("answer = %d %s", resp.StatusCode, body)
		}
		if !strings.Contains(env.log.text(), "code studio port request failed") {
			t.Fatal("the failure is not in the log")
		}
		env.get(t, o, "/", "Origin", "http://evil.example")
		for what, text := range map[string]string{"log": env.log.text(), "error page": body, "headers": fmt.Sprint(resp.Header)} {
			for _, secret := range []string{o.token(), env.session, "private-path", "nonsense"} {
				if strings.Contains(text, secret) {
					t.Errorf("the %s holds %q", what, secret)
				}
			}
		}
	})
}

func TestCodeStudioPortTokensAreBound(t *testing.T) {
	server := hostileServer(t)
	env := newPortTestEnv(t, server)
	path, local := env.open(t, codeStudioPortPath, server), env.open(t, codeStudioPortLocalhost, server)
	refused := func(name, address string, headers ...string) {
		t.Helper()
		resp, body := env.read(t, http.MethodGet, address, headers...)
		if resp.StatusCode != http.StatusForbidden || !strings.Contains(body, `code:"port_expired"`) {
			t.Errorf("%s = %d %s", name, resp.StatusCode, body)
		}
	}
	port := env.origin[strings.LastIndexByte(env.origin, ':'):]
	refused("a host token in the path", env.origin+codeStudioPortPrefix+local.token()+"/")
	refused("a path token as host", "http://cs-"+path.token()[:32]+".localhost"+port+"/")
	refused("another port of this machine", strings.Replace(local.base, port, ":1", 1)+"/")
	refused("a request that a proxy forwarded", local.base+"/", "X-Forwarded-For", "203.0.113.7")
	refused("a changed token", env.origin+strings.Replace(path.URL, path.token(), strings.ToUpper(path.token()), 1))
	for _, g := range env.codeStudioPorts.all() {
		if g.mode == codeStudioPortPath {
			g.expires.Store(1)
		}
	}
	refused("an expired token", path.base+"/")

	// The name says that the browser is on this machine; another machine can claim it too.
	remote := httptest.NewRequest(http.MethodGet, local.base+"/", nil)
	remote.RemoteAddr = "203.0.113.7:5000"
	rec := httptest.NewRecorder()
	codeStudioPortMiddleware(env.Server, http.NotFoundHandler()).ServeHTTP(rec, remote)
	if rec.Code != http.StatusForbidden {
		t.Errorf("from another machine = %d", rec.Code)
	}
	if resp, _ := env.get(t, local, "/"); resp.StatusCode != http.StatusOK {
		t.Errorf("from this machine = %d", resp.StatusCode)
	}
}

// With login off nothing but the origin keeps the page from the programs of the workspace.
func TestCodeStudioPortPageCannotRunPrograms(t *testing.T) {
	env := newPortTestEnv(t)
	env.CfgMu.Lock()
	env.Cfg.Auth.Enabled = false
	env.CfgMu.Unlock()
	run := func(origin string) int {
		resp := env.send(t, http.MethodPost, env.origin+"/api/code-studio/exec", strings.NewReader(`{"command":"id"}`), "Origin", origin, "Content-Type", "text/plain")
		return resp.StatusCode
	}
	for _, origin := range []string{"null", "http://cs-" + strings.Repeat("a", 32) + ".localhost" + env.origin[strings.LastIndexByte(env.origin, ':'):]} {
		if status := run(origin); status != http.StatusForbidden || len(env.docker.commands) > 0 {
			t.Errorf("origin %s: %d, commands %q", origin, status, env.docker.commands)
		}
	}
	if status := run(env.origin); status != http.StatusOK || len(env.docker.commands) != 1 {
		t.Errorf("AuraGo's own page: %d, commands %q", status, env.docker.commands)
	}
}

// A raw server: net/http would clean what it sends.
func TestCodeStudioPortRawAnswers(t *testing.T) {
	for name, tc := range map[string]struct {
		answer string
		status int
		code   string
	}{
		"https":            {"\x15\x03\x01\x00\x02\x02\x46", 502, "port_https"},
		"another protocol": {"SSH-2.0-OpenSSH_9.6\r\n", 502, "port_not_http"},
		"nothing":          {"", 502, "port_connection_lost"},
		"headers twice":    {"HTTP/1.1 200 OK\r\ncontent-security-policy: x\r\nCONTENT-SECURITY-POLICY: y\r\nset-cookie: a=b\r\nContent-Length: 2\r\n\r\nok", 200, ""},
		"without a length": {"HTTP/1.0 200 OK\r\nContent-Type: text/plain\r\n\r\nthe end of the connection is the end", 200, ""}, // as Python's servers answer
		"no upgrade":       {"HTTP/1.1 101 Switching Protocols\r\nConnection: Upgrade\r\nUpgrade: evil\r\nSet-Cookie: a=b\r\n\r\n", 502, "port_connection_lost"},
	} {
		t.Run(name, func(t *testing.T) {
			ln, err := net.Listen("tcp", "127.0.0.1:0")
			if err != nil {
				t.Fatal(err)
			}
			server := &httptest.Server{Listener: ln}
			t.Cleanup(func() { _ = ln.Close() })
			go func() {
				for {
					conn, err := ln.Accept()
					if err != nil {
						return
					}
					go func() {
						defer conn.Close()
						if _, err := http.ReadRequest(bufio.NewReader(conn)); err == nil {
							_, _ = io.WriteString(conn, tc.answer)
						}
					}()
				}
			}()
			env := newPortTestEnv(t, server)
			resp, body := env.get(t, env.open(t, codeStudioPortPath, server), "/")
			if resp.StatusCode != tc.status || (tc.code != "" && !strings.Contains(body, fmt.Sprintf("code:%q", tc.code))) {
				t.Errorf("answer = %d %s", resp.StatusCode, body)
			}
			requireSandboxed(t, name, resp.Header)
		})
	}
}
