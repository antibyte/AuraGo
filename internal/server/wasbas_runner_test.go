package server

import (
	"crypto/tls"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
)

// wasbasFrozenRunnerPage is the runner markup of Part 0 section 6.1; ORIGIN stands for the
// escaped origin.
const wasbasFrozenRunnerPage = `<!doctype html><html lang="en" data-wb-parent="ORIGIN"><head><meta charset="utf-8"><title>WasBas</title><link rel="stylesheet" href="ORIGIN/css/wasbas-runner.css"><link rel="stylesheet" href="ORIGIN/css/wasbas-forms.css"><script src="ORIGIN/js/wasbas/runtime/core.js"></script><script src="ORIGIN/js/wasbas/runtime/console.js"></script><script src="ORIGIN/js/wasbas/runtime/gfx2d.js"></script><script src="ORIGIN/js/wasbas/runtime/gfx-webgl.js"></script><script src="ORIGIN/js/wasbas/runtime/input.js"></script><script src="ORIGIN/js/wasbas/runtime/audio.js"></script><script src="ORIGIN/js/wasbas/runtime/qb-screen.js"></script><script src="ORIGIN/js/wasbas/runtime/storage.js"></script><script src="ORIGIN/js/wasbas/runtime/gui.js"></script><script src="ORIGIN/js/wasbas/runtime/data.js"></script><script src="ORIGIN/js/wasbas/runtime/net.js"></script><script src="ORIGIN/js/wasbas/runtime/host.js"></script><script src="ORIGIN/js/wasbas/runtime/screen-view.js"></script><script src="ORIGIN/js/wasbas/runtime/preview.js"></script><script src="ORIGIN/js/wasbas/runtime/runner.js"></script></head><body><div id="wb-screen" class="wb-screen" tabindex="0"></div></body></html>`

// wasbasFrozenRunnerCSP is the runner CSP of Part 0 section 6.1 (spec section 8.2).
func wasbasFrozenRunnerCSP(origin string) string {
	return "sandbox allow-scripts allow-pointer-lock; default-src 'none'; script-src " + origin + "/js/wasbas/runtime/ " + origin + "/js/vendor/wasbas/ 'wasm-unsafe-eval' blob:; worker-src blob:; style-src " + origin + "/css/wasbas-runner.css " + origin + "/css/wasbas-forms.css; img-src blob: data:; media-src blob:; font-src blob: data:; connect-src blob: data:; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'"
}

func wasbasRunnerRequest(method, host, token string) *http.Request {
	r := httptest.NewRequest(method, wasbasRunnerPath, nil)
	r.Host = host
	if token != "" {
		r.Header.Set("Authorization", "Bearer "+token)
	}
	return r
}

func TestWasBasRunnerPageIsFrozen(t *testing.T) {
	s, readToken, _ := testDesktopPermissionServer(t)
	mux := http.NewServeMux()
	registerWasBasRoutes(mux, s)
	w := httptest.NewRecorder()
	// Through the security middleware, as in production.
	securityHeadersMiddleware(mux, false, false).ServeHTTP(w, wasbasRunnerRequest(http.MethodGet, "aurago.example:8443", readToken))
	if w.Code != http.StatusOK {
		t.Fatalf("runner = %d %s", w.Code, w.Body.String())
	}
	origin := "http://aurago.example:8443"
	h := w.Header()
	csp := h.Get("Content-Security-Policy")
	if want := wasbasFrozenRunnerCSP(origin); csp != want {
		t.Errorf("CSP =\n%s\nwant\n%s", csp, want)
	}
	if got := WasBasRunnerCSP(origin); got != csp {
		t.Errorf("WasBasRunnerCSP = %q, header = %q", got, csp)
	}
	for _, kv := range [][2]string{
		{"Content-Type", "text/html; charset=utf-8"},
		{"Referrer-Policy", "no-referrer"},
		{"Cache-Control", "no-store"},
		{"X-Content-Type-Options", "nosniff"},
		{"X-Frame-Options", "SAMEORIGIN"},
	} {
		if got := h.Get(kv[0]); got != kv[1] {
			t.Errorf("%s = %q, want %q", kv[0], got, kv[1])
		}
	}
	for _, banned := range []string{"allow-same-origin", "'unsafe-inline'", "'unsafe-eval'"} {
		if strings.Contains(csp, banned) {
			t.Errorf("the runner CSP contains %s", banned)
		}
	}
	if want := strings.ReplaceAll(wasbasFrozenRunnerPage, "ORIGIN", origin); w.Body.String() != want {
		t.Errorf("page:\n%s\nwant:\n%s", w.Body.String(), want)
	}
	if strings.Contains(w.Body.String(), "<style") || strings.Contains(strings.ReplaceAll(w.Body.String(), "<script src=", ""), "<script") {
		t.Error("inline script or style in the runner page")
	}
}

func TestWasBasRunnerRefusesBadRequests(t *testing.T) {
	s, readToken, _ := testDesktopPermissionServer(t)
	handler := handleWasBasRunner(s)

	head := httptest.NewRecorder()
	handler.ServeHTTP(head, wasbasRunnerRequest(http.MethodHead, "aurago.example:8443", readToken))
	if head.Code != http.StatusOK || head.Body.Len() != 0 || head.Header().Get("Content-Security-Policy") == "" {
		t.Errorf("HEAD = %d with %d bytes, CSP %q", head.Code, head.Body.Len(), head.Header().Get("Content-Security-Policy"))
	}
	evil := httptest.NewRecorder()
	handler.ServeHTTP(evil, wasbasRunnerRequest(http.MethodGet, "evil.example/js/wasbas/runtime/ <script>", readToken))
	if evil.Code != http.StatusBadRequest || !strings.Contains(evil.Body.String(), "invalid_host") {
		t.Errorf("hostile Host = %d %s, want 400 invalid_host", evil.Code, evil.Body.String())
	}
	anon := httptest.NewRecorder()
	handler.ServeHTTP(anon, wasbasRunnerRequest(http.MethodGet, "aurago.example:8443", ""))
	if anon.Code != http.StatusUnauthorized {
		t.Errorf("anonymous runner = %d, want 401", anon.Code)
	}
	post := httptest.NewRecorder()
	handler.ServeHTTP(post, wasbasRunnerRequest(http.MethodPost, "aurago.example:8443", readToken))
	if post.Code != http.StatusMethodNotAllowed || post.Header().Get("Allow") != "GET, HEAD" {
		t.Errorf("POST runner = %d Allow %q, want 405 Allow GET, HEAD", post.Code, post.Header().Get("Allow"))
	}
}

func TestWasBasRunnerOriginFollowsTheRequest(t *testing.T) {
	secure := wasbasRunnerRequest(http.MethodGet, "aurago.example:8443", "")
	secure.TLS = &tls.ConnectionState{}
	if got, ok := wasbasRequestOrigin(secure); !ok || got != "https://aurago.example:8443" {
		t.Errorf("TLS origin = %q %v, want https://aurago.example:8443", got, ok)
	}
	if got, ok := wasbasRequestOrigin(wasbasRunnerRequest(http.MethodGet, "[::1]:8080", "")); !ok || got != "http://[::1]:8080" {
		t.Errorf("IPv6 origin = %q %v, want http://[::1]:8080", got, ok)
	}
	for _, host := range []string{"", "a b", "evil.example/x", "host:99999999", `a"b`} {
		if got, ok := wasbasRequestOrigin(wasbasRunnerRequest(http.MethodGet, host, "")); ok {
			t.Errorf("host %q accepted as %q", host, got)
		}
	}
}

func TestWasBasRunnerJoinsTheDesktopFrameList(t *testing.T) {
	stub := securityHeadersMiddleware(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		w.WriteHeader(http.StatusNoContent)
	}), false, false)
	framed := httptest.NewRecorder()
	stub.ServeHTTP(framed, httptest.NewRequest(http.MethodGet, wasbasRunnerPath, nil))
	if got := framed.Header().Get("X-Frame-Options"); got != "" {
		t.Fatalf("runner X-Frame-Options = %q, want none from the middleware (allowDesktopIframe)", got)
	}
	api := httptest.NewRecorder()
	stub.ServeHTTP(api, httptest.NewRequest(http.MethodGet, wasbasCheckPath, nil))
	if got := api.Header().Get("X-Frame-Options"); got != "DENY" {
		t.Fatalf("%s X-Frame-Options = %q, want DENY", wasbasCheckPath, got)
	}
}
