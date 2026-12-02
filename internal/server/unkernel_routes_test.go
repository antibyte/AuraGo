package server

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"testing/fstest"
	"time"

	"github.com/gorilla/websocket"

	"aurago/internal/config"
	"aurago/internal/tools"
	"aurago/internal/unkernel"
)

func unkernelTestFiles() fstest.MapFS {
	at := time.Date(2026, 12, 1, 12, 0, 0, 0, time.UTC)
	file := func(data string) *fstest.MapFile {
		return &fstest.MapFile{Data: []byte(data), Mode: 0o644, ModTime: at}
	}
	return fstest.MapFS{
		"index.html":                    file("<!doctype html><script>window.KW={}</script><div id=app></div>"),
		"assets/index-abc.js":           file(strings.Repeat("console.log('unkernel page');\n", 40)),
		"release/v-test/kernel.wasm.gz": file("\x1f\x8b\x08\x00kernel-bytes"),
		"release/v-test/alpine.erofs":   file("0123456789"),
	}
}

// newUnkernelTestServer wires the route as registerUnkernelRoutes does, inside the middlewares that touch its
// headers: gzip, the security headers and, like the auth middleware for a signed-in request, no-store plus Pragma.
func newUnkernelTestServer(t *testing.T, enabled bool) http.Handler {
	t.Helper()
	cfg := &config.Config{}
	cfg.Unkernel.Enabled = enabled
	s := &Server{Cfg: cfg}
	mux := http.NewServeMux()
	mux.Handle("/unkernel/", s.unkernelHandler(unkernelTestFiles()))
	signedIn := http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store, no-cache, must-revalidate, private")
		w.Header().Set("Pragma", "no-cache")
		mux.ServeHTTP(w, r)
	})
	return gzipMiddleware(securityHeadersMiddleware(signedIn, false, false))
}

func getUnkernel(h http.Handler, target string, headers map[string]string) *httptest.ResponseRecorder {
	req := httptest.NewRequest(http.MethodGet, target, nil)
	for k, v := range headers {
		req.Header.Set(k, v)
	}
	rec := httptest.NewRecorder()
	h.ServeHTTP(rec, req)
	return rec
}

func TestUnkernelRouteKeepsItsHeadersThroughTheMiddleware(t *testing.T) {
	if unkernel.Prefix != "/unkernel/" {
		t.Fatalf("unkernel.Prefix = %q, but the route is registered at /unkernel/", unkernel.Prefix)
	}
	h := newUnkernelTestServer(t, true)
	kernel := getUnkernel(h, "/unkernel/release/v-test/kernel.wasm.gz", map[string]string{"Accept-Encoding": "gzip"})
	hdr := kernel.Header()
	if kernel.Code != http.StatusOK || kernel.Body.String() != "\x1f\x8b\x08\x00kernel-bytes" || hdr.Get("Content-Encoding") != "" {
		t.Fatalf("kernel = %d %q encoding %q", kernel.Code, kernel.Body.String(), hdr.Get("Content-Encoding"))
	}
	for name, want := range map[string]string{
		"Cache-Control":                "private, max-age=31536000, immutable",
		"Pragma":                       "",
		"Permissions-Policy":           "display-capture=(self), fullscreen=(self), clipboard-read=(self), clipboard-write=(self), camera=(self), microphone=(self), serial=(self), usb=(self), bluetooth=(self), midi=()",
		"X-Frame-Options":              "SAMEORIGIN",
		"Cross-Origin-Embedder-Policy": "require-corp",
		"Cross-Origin-Opener-Policy":   "same-origin",
		"Content-Type":                 "application/gzip",
	} {
		if got := hdr.Get(name); got != want {
			t.Errorf("%s = %q, want %q", name, got, want)
		}
	}
	if csp := hdr.Get("Content-Security-Policy"); !strings.Contains(csp, "frame-ancestors 'self'") || strings.Contains(csp, "frame-ancestors 'none'") || !strings.Contains(csp, "connect-src 'self';") {
		t.Errorf("Content-Security-Policy = %q, want the page's own policy", csp)
	}
	image := getUnkernel(h, "/unkernel/release/v-test/alpine.erofs", map[string]string{"Range": "bytes=2-4", "Accept-Encoding": "gzip"})
	if image.Code != http.StatusPartialContent || image.Body.String() != "234" || image.Header().Get("ETag") == "" {
		t.Errorf("Range = %d %q etag %q", image.Code, image.Body.String(), image.Header().Get("ETag"))
	}
	page := getUnkernel(h, "/unkernel/", nil)
	if page.Code != http.StatusOK || !strings.Contains(page.Header().Get("Content-Security-Policy"), "'sha256-") || page.Header().Get("Cache-Control") != "private, no-cache" {
		t.Errorf("page = %d csp %q cache %q", page.Code, page.Header().Get("Content-Security-Policy"), page.Header().Get("Cache-Control"))
	}
}

func TestUnkernelRouteAnswers403WhenSwitchedOff(t *testing.T) {
	rec := getUnkernel(newUnkernelTestServer(t, false), "/unkernel/", nil)
	if rec.Code != http.StatusForbidden || !strings.Contains(rec.Body.String(), "unkernel.enabled") {
		t.Fatalf("switched off = %d %q", rec.Code, rec.Body.String())
	}
}

func TestUnkernelDesktopCapabilityFollowsBothSwitches(t *testing.T) {
	for _, tc := range []struct{ unkernel, desktop, want bool }{
		{true, true, true}, {true, false, false}, {false, true, false}, {false, false, false},
	} {
		cfg := &config.Config{}
		cfg.Unkernel.Enabled = tc.unkernel
		cfg.VirtualDesktop.Enabled = tc.desktop
		if got := (desktopCapabilities{s: &Server{Cfg: cfg}}).HasCapability("unkernel"); got != tc.want {
			t.Errorf("unkernel=%v desktop=%v: capability %v, want %v", tc.unkernel, tc.desktop, got, tc.want)
		}
	}
}

const unkernelTestSecret = "unkernel-test-secret"

func unkernelNetworkServer(authEnabled, network bool) *Server {
	cfg := &config.Config{}
	cfg.Unkernel.Enabled = true
	cfg.Unkernel.Network.Enabled = network
	cfg.Unkernel.AgentAccess = true
	cfg.Agent.AllowNetworkRequests = true
	cfg.Auth.Enabled = authEnabled
	cfg.Auth.SessionSecret = unkernelTestSecret
	return &Server{Cfg: cfg}
}

func TestUnkernelStatusReportsTheNetworkGate(t *testing.T) {
	session := &http.Cookie{Name: sessionCookieName, Value: createSessionValue(unkernelTestSecret, time.Now().Add(time.Hour))}
	for _, tc := range []struct {
		name          string
		auth, network bool
		remote        string
		cookie        *http.Cookie
		bearer        bool
		reason        string
	}{
		{"signed in", true, true, "192.0.2.10:5000", session, false, ""},
		{"switched off", true, false, "192.0.2.10:5000", session, false, "off"},
		{"no session", true, true, "192.0.2.10:5000", nil, false, "session"},
		{"token", true, true, "192.0.2.10:5000", session, true, "token"},
		{"login off, remote", false, true, "192.0.2.10:5000", nil, false, "login"},
		{"login off, local", false, true, "127.0.0.1:5000", nil, false, ""},
	} {
		req := httptest.NewRequest(http.MethodGet, "/api/unkernel/status", nil)
		req.Host = "localhost"
		req.RemoteAddr = tc.remote
		if tc.cookie != nil {
			req.AddCookie(tc.cookie)
		}
		if tc.bearer {
			req.Header.Set("Authorization", "Bearer some-token")
		}
		rec := httptest.NewRecorder()
		unkernelNetworkServer(tc.auth, tc.network).handleUnkernelStatus(rec, req)
		got := decodeUnkernelStatus(t, rec)
		if rec.Code != http.StatusOK || got.Network != (tc.reason == "") || got.Reason != tc.reason || rec.Header().Get("Cache-Control") != "no-store" {
			t.Errorf("%s: %d %s", tc.name, rec.Code, rec.Body.String())
		}
	}
	s := unkernelNetworkServer(true, true)
	s.Cfg.Unkernel.Enabled = false
	rec := httptest.NewRecorder()
	s.handleUnkernelStatus(rec, httptest.NewRequest(http.MethodGet, "/api/unkernel/status", nil))
	if rec.Code != http.StatusForbidden {
		t.Errorf("unkernel off: %d", rec.Code)
	}
}

type unkernelStatusBody struct {
	Network     bool   `json:"network"`
	Reason      string `json:"reason"`
	Agent       bool   `json:"agent"`
	AgentReason string `json:"agent_reason"`
	Lang        string `json:"lang"`
}

func decodeUnkernelStatus(t *testing.T, rec *httptest.ResponseRecorder) unkernelStatusBody {
	t.Helper()
	var got unkernelStatusBody
	if err := json.Unmarshal(rec.Body.Bytes(), &got); err != nil {
		t.Fatalf("status body %q: %v", rec.Body.String(), err)
	}
	return got
}

func TestUnkernelStatusReportsTheAgentGateAndLanguage(t *testing.T) {
	for _, tc := range []struct {
		name                       string
		auth, network, agent, send bool // send: agent.allow_network_requests
		bearer                     bool
		remote                     string
		reason                     string
	}{
		{"allowed", false, false, true, false, false, "127.0.0.1:5000", ""},
		{"allowed with the network and the permission", false, true, true, true, false, "127.0.0.1:5000", ""},
		{"network on without the permission", false, true, true, false, false, "127.0.0.1:5000", "network"},
		{"agent access off", false, true, false, true, false, "127.0.0.1:5000", "off"},
		{"login off, remote", false, false, true, true, false, "192.0.2.10:5000", "login"},
		{"no session", true, false, true, true, false, "192.0.2.10:5000", "session"},
		{"token", false, false, true, true, true, "127.0.0.1:5000", "token"},
	} {
		s := unkernelNetworkServer(tc.auth, tc.network)
		s.Cfg.Unkernel.AgentAccess, s.Cfg.Agent.AllowNetworkRequests = tc.agent, tc.send
		s.Cfg.Server.UILanguage = "Deutsch"
		req := httptest.NewRequest(http.MethodGet, "/api/unkernel/status", nil)
		req.Host = "localhost"
		req.RemoteAddr = tc.remote
		if tc.bearer {
			req.Header.Set("Authorization", "Bearer some-token")
		}
		rec := httptest.NewRecorder()
		s.handleUnkernelStatus(rec, req)
		got := decodeUnkernelStatus(t, rec)
		if rec.Code != http.StatusOK || got.AgentReason != tc.reason || got.Agent != (tc.reason == "") || got.Lang != "de" {
			t.Errorf("%s: %d %s", tc.name, rec.Code, rec.Body.String())
		}
	}
}

func TestUnkernelLoginOffRequiresDirectLoopback(t *testing.T) {
	for _, tt := range []struct {
		name, host, peer, forwarded string
		proxy, allowed              bool
	}{
		{name: "IPv4", host: "localhost:8080", peer: "127.0.0.1:5000", allowed: true},
		{name: "IPv6", host: "[::1]:8080", peer: "[::1]:5000", allowed: true},
		{name: "remote peer", host: "localhost", peer: "192.0.2.3:5000"},
		{name: "remote authority", host: "aurago.example", peer: "127.0.0.1:5000"},
		{name: "forwarding stripped", host: "localhost", peer: "127.0.0.1:5000", forwarded: "invalid"},
		{name: "proxy without forwarding", host: "localhost", peer: "127.0.0.1:5000", proxy: true},
		{name: "proxy with loopback forwarding", host: "localhost", peer: "127.0.0.1:5000", forwarded: "127.0.0.1", proxy: true},
	} {
		t.Run(tt.name, func(t *testing.T) {
			s := unkernelNetworkServer(false, true)
			s.Cfg.Server.HTTPS.BehindProxy = tt.proxy
			s.Cfg.Server.HTTPS.TrustedProxyCIDRs = []string{"127.0.0.1"}
			mux := http.NewServeMux()
			mux.HandleFunc("/api/unkernel/status", s.handleUnkernelStatus)
			mux.Handle("/api/unkernel/wisp", s.unkernelWispHandler())
			mux.Handle("/api/unkernel/bridge", s.unkernelBridgeHandler(s.unkernelBridgeHub()))
			handler := trustedProxyMiddleware(s, mux)
			for _, route := range []string{"status", "wisp", "bridge"} {
				req := httptest.NewRequest(http.MethodGet, "/api/unkernel/"+route, nil)
				req.Host, req.RemoteAddr = tt.host, tt.peer
				if tt.forwarded != "" {
					req.Header.Set("X-Forwarded-For", tt.forwarded)
				}
				rec := httptest.NewRecorder()
				handler.ServeHTTP(rec, req)
				if route == "status" {
					status := decodeUnkernelStatus(t, rec)
					if status.Network != tt.allowed || status.Agent != tt.allowed || !tt.allowed && (status.Reason != "login" || status.AgentReason != "login") {
						t.Errorf("status = %+v, allowed = %v", status, tt.allowed)
					}
					continue
				}
				want := http.StatusForbidden
				if tt.allowed {
					want = http.StatusBadRequest // the request passed the gate and reached the upgrade check
				}
				if rec.Code != want {
					t.Errorf("%s returned %d, want %d", route, rec.Code, want)
				}
			}
		})
	}
}

func TestUnkernelProxyWebSocketsRequireSessionAndBrowserOrigin(t *testing.T) {
	s := unkernelNetworkServer(true, true)
	s.Cfg.Server.HTTPS.BehindProxy = true
	s.Cfg.Server.HTTPS.TrustedProxyCIDRs = []string{"127.0.0.1"}
	mux := http.NewServeMux()
	mux.Handle("/api/unkernel/wisp", s.unkernelWispHandler())
	mux.Handle("/api/unkernel/bridge", s.unkernelBridgeHandler(s.unkernelBridgeHub()))
	srv := httptest.NewServer(trustedProxyMiddleware(s, mux))
	defer srv.Close()
	for _, route := range []string{"wisp", "bridge"} {
		endpoint := "ws" + strings.TrimPrefix(srv.URL, "http") + "/api/unkernel/" + route
		for _, tt := range []struct {
			origin  string
			session bool
			want    int
		}{
			{"https://aurago.example", true, http.StatusSwitchingProtocols},
			{"https://aurago.example", false, http.StatusForbidden},
			{"http://aurago.example", true, http.StatusForbidden},
		} {
			h := http.Header{}
			h.Set("Origin", tt.origin)
			h.Set("X-Forwarded-Host", "aurago.example")
			h.Set("X-Forwarded-Proto", "https")
			if tt.session {
				h.Set("Cookie", (&http.Cookie{Name: sessionCookieName, Value: createSessionValue(unkernelTestSecret, time.Now().Add(time.Hour))}).String())
			}
			conn, response, err := websocket.DefaultDialer.Dial(endpoint, h)
			if conn != nil {
				_ = conn.Close()
			}
			if response == nil || response.StatusCode != tt.want {
				t.Fatalf("%s origin %s session=%t: response=%v err=%v", route, tt.origin, tt.session, response, err)
			}
			_ = response.Body.Close()
		}
	}
}

// bridgeTestServer wires the routes as registerUnkernelRoutes does and serves them on httptest.
func bridgeTestServer(t *testing.T, s *Server) string {
	t.Helper()
	mux := http.NewServeMux()
	s.registerUnkernelRoutes(mux)
	t.Cleanup(func() { tools.WithdrawBrowserLinuxBridge(s.unkernelBridgeHub()) })
	srv := httptest.NewServer(mux)
	t.Cleanup(srv.Close)
	return srv.URL
}

func TestUnkernelBridgeRouteGatesAndConnectsTheAgentTool(t *testing.T) {
	s := unkernelNetworkServer(false, false) // login off; httptest clients come from loopback
	base := bridgeTestServer(t, s)
	url := "ws" + strings.TrimPrefix(base, "http") + "/api/unkernel/bridge"
	if !tools.BrowserLinuxAvailable() {
		t.Fatal("registerUnkernelRoutes did not publish the bridge to the agent tool")
	}
	if _, resp, err := websocket.DefaultDialer.Dial(url, http.Header{"Origin": {"https://evil.example"}}); err == nil || resp == nil || resp.StatusCode != http.StatusForbidden {
		t.Fatalf("foreign origin: %v %+v", err, resp)
	}
	c, _, err := websocket.DefaultDialer.Dial(url, http.Header{"Origin": {base}})
	if err != nil {
		t.Fatalf("same host: %v", err)
	}
	defer c.Close()
	_ = c.SetReadDeadline(time.Now().Add(10 * time.Second))
	if err := c.WriteJSON(map[string]any{"type": "hello", "v": 1, "page": "00000000000000aa", "mode": "tab", "distro": "alpine", "agent": true, "network": false, "running": true}); err != nil {
		t.Fatal(err)
	}
	var frame map[string]any
	if err := c.ReadJSON(&frame); err != nil || frame["type"] != "active" {
		t.Fatalf("after hello: %v %v, want active", frame, err)
	}
	if out, ok := tools.ExecuteBrowserLinux(context.Background(), tools.BrowserLinuxRequest{Operation: "status"}); !ok || !strings.Contains(out, `"page_open":true`) || !strings.Contains(out, `"agent_allowed":true`) {
		t.Fatalf("tool status = %v %s", ok, out)
	}
	done := make(chan string, 1)
	go func() {
		out, _ := tools.ExecuteBrowserLinux(context.Background(), tools.BrowserLinuxRequest{Operation: "exec", Command: "uname"})
		done <- out
	}()
	if err := c.ReadJSON(&frame); err != nil || frame["type"] != "request" || frame["op"] != "exec" {
		t.Fatalf("request = %v %v", frame, err)
	}
	if err := c.WriteJSON(map[string]any{"type": "result", "id": frame["id"], "ok": true, "result": map[string]any{"exit_code": 0, "stdout": "Linux\n"}}); err != nil {
		t.Fatal(err)
	}
	select {
	case out := <-done:
		if !strings.Contains(out, `"stdout":"Linux\n"`) {
			t.Fatalf("tool exec = %s", out)
		}
	case <-time.After(10 * time.Second):
		t.Fatal("the tool did not get the page's answer")
	}
}

func TestUnkernelBridgeRouteRefusesWithoutAgentAccess(t *testing.T) {
	s := unkernelNetworkServer(false, false)
	s.Cfg.Unkernel.AgentAccess = false
	base := bridgeTestServer(t, s)
	url := "ws" + strings.TrimPrefix(base, "http") + "/api/unkernel/bridge"
	_, resp, err := websocket.DefaultDialer.Dial(url, http.Header{"Origin": {base}})
	if err == nil || resp == nil || resp.StatusCode != http.StatusForbidden {
		t.Fatalf("agent_access off: %v %+v", err, resp)
	}
	body := make([]byte, 200)
	n, _ := resp.Body.Read(body)
	if !strings.Contains(string(body[:n]), "unkernel.agent_access") {
		t.Fatalf("403 text = %q, want the bridge's own text naming unkernel.agent_access", body[:n])
	}
}

func TestUnkernelWispRouteNeedsASameHostOrigin(t *testing.T) {
	s := unkernelNetworkServer(false, true) // login off; httptest clients come from loopback
	mux := http.NewServeMux()
	mux.Handle("/api/unkernel/wisp", s.unkernelWispHandler())
	srv := httptest.NewServer(mux)
	defer srv.Close()
	url := "ws" + strings.TrimPrefix(srv.URL, "http") + "/api/unkernel/wisp"
	if _, resp, err := websocket.DefaultDialer.Dial(url, http.Header{"Origin": {"https://evil.example"}}); err == nil || resp == nil || resp.StatusCode != http.StatusForbidden {
		t.Fatalf("foreign origin: %v %+v", err, resp)
	}
	c, _, err := websocket.DefaultDialer.Dial(url, http.Header{"Origin": {srv.URL}})
	if err != nil {
		t.Fatalf("same host: %v", err)
	}
	defer c.Close()
	_ = c.SetReadDeadline(time.Now().Add(10 * time.Second))
	if _, msg, err := c.ReadMessage(); err != nil || len(msg) != 9 || msg[0] != 0x03 {
		t.Fatalf("handshake = %x, %v; want a CONTINUE on stream 0", msg, err)
	}
}
