package server

// The WasBas runner page (GET|HEAD /api/desktop/wasbas/runner) is the document of the sandboxed
// iframe in which the WasBas IDE runs compiled programs (Part 0 section 6.1). The page has no
// inline script or style; its fixed assets are named in the CSP, which allows 'wasm-unsafe-eval'
// for the module and nothing inline, and connect-src allows only blob: and data:. The sandbox
// directive has allow-scripts and allow-pointer-lock but no allow-same-origin, so the page has an
// opaque origin and cannot read the desktop's cookies, storage or API. data-wb-parent names the
// origin runner.js posts its messages to.

import (
	"html"
	"net/http"
	"net/url"
	"regexp"
	"strings"
)

// wasbasRunnerHostPattern is the host form the page accepts (the Storymaker player's rule); the
// host ends up in a header and in markup.
var wasbasRunnerHostPattern = regexp.MustCompile(`^[A-Za-z0-9.\-]+(:[0-9]{1,5})?$|^\[[0-9A-Fa-f:.]+\](:[0-9]{1,5})?$`)

// WasBasRunnerCSP is the Content-Security-Policy of the runner page for an origin (spec section
// 8.2).
func WasBasRunnerCSP(origin string) string {
	return "sandbox allow-scripts allow-pointer-lock; default-src 'none'; script-src " + origin + "/js/wasbas/runtime/ " + origin + "/js/vendor/wasbas/ 'wasm-unsafe-eval' blob:; worker-src blob:; style-src " + origin + "/css/wasbas-runner.css " + origin + "/css/wasbas-forms.css; img-src blob: data:; media-src blob:; font-src blob: data:; connect-src blob: data:; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'"
}

// WasBasRunnerPage is the markup of the runner page (Part 0 section 6.1).
func WasBasRunnerPage(origin string) string {
	o := html.EscapeString(origin)
	return `<!doctype html><html lang="en" data-wb-parent="` + o + `"><head><meta charset="utf-8"><title>WasBas</title>` +
		`<link rel="stylesheet" href="` + o + `/css/wasbas-runner.css">` +
		`<link rel="stylesheet" href="` + o + `/css/wasbas-forms.css">` +
		`<script src="` + o + `/js/wasbas/runtime/core.js"></script>` +
		`<script src="` + o + `/js/wasbas/runtime/console.js"></script>` +
		`<script src="` + o + `/js/wasbas/runtime/gfx2d.js"></script>` +
		`<script src="` + o + `/js/wasbas/runtime/gfx-webgl.js"></script>` +
		`<script src="` + o + `/js/wasbas/runtime/input.js"></script>` +
		`<script src="` + o + `/js/wasbas/runtime/audio.js"></script>` +
		`<script src="` + o + `/js/wasbas/runtime/qb-screen.js"></script>` +
		`<script src="` + o + `/js/wasbas/runtime/storage.js"></script>` +
		`<script src="` + o + `/js/wasbas/runtime/gui.js"></script>` +
		`<script src="` + o + `/js/wasbas/runtime/data.js"></script>` +
		`<script src="` + o + `/js/wasbas/runtime/net.js"></script>` +
		`<script src="` + o + `/js/wasbas/runtime/host.js"></script>` +
		`<script src="` + o + `/js/wasbas/runtime/screen-view.js"></script>` +
		`<script src="` + o + `/js/wasbas/runtime/preview.js"></script>` +
		`<script src="` + o + `/js/wasbas/runtime/runner.js"></script>` +
		`</head><body><div id="wb-screen" class="wb-screen" tabindex="0"></div></body></html>`
}

// wasbasRequestOrigin returns the origin the browser used for this request: the scheme from TLS
// or a trusted proxy header, the host from the request. runner.js posts to this origin, so it
// must be what the browser sees.
func wasbasRequestOrigin(r *http.Request) (string, bool) {
	host := strings.TrimSpace(r.Host)
	if host == "" || !wasbasRunnerHostPattern.MatchString(host) {
		return "", false
	}
	scheme := "http"
	if r.TLS != nil || trustedForwardedRequest(r) && strings.EqualFold(strings.TrimSpace(strings.Split(r.Header.Get("X-Forwarded-Proto"), ",")[0]), "https") {
		scheme = "https"
	}
	return (&url.URL{Scheme: scheme, Host: host}).String(), true
}

// The optional transport is a separate opaque sibling. It cannot run Wasm,
// load the editor or read the application origin. Only the trusted parent
// can transfer the private port used for consented requests.
func wasbasTransport(origin string) (string, string) {
	script := origin + "/js/wasbas/runtime/transport.js"
	csp := "sandbox allow-scripts; default-src 'none'; script-src " + script +
		"; connect-src https: wss: http://localhost:* http://127.0.0.1:* ws://localhost:* ws://127.0.0.1:*; frame-ancestors 'self'; base-uri 'none'; form-action 'none'"
	page := `<!doctype html><html data-wb-parent="` + html.EscapeString(origin) + `"><head><meta charset="utf-8"><script src="` +
		html.EscapeString(script) + `"></script></head></html>`
	return csp, page
}

// handleWasBasRunner serves GET|HEAD /api/desktop/wasbas/runner. The page needs no workspace and
// no config switch, only a signed-in desktop (a session or a desktop:read token).
func handleWasBasRunner(s *Server) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if !wasbasAllow(s, w, r, http.MethodGet, http.MethodHead) {
			return
		}
		origin, ok := wasbasRequestOrigin(r)
		if !ok {
			writeWasBasError(w, http.StatusBadRequest, "invalid_host", "The request has no usable Host header.")
			return
		}
		h := w.Header()
		h.Set("Content-Type", "text/html; charset=utf-8")
		policy, page := WasBasRunnerCSP(origin), WasBasRunnerPage(origin)
		if r.URL.Query().Get("transport") == "1" {
			policy, page = wasbasTransport(origin)
		}
		h.Set("Content-Security-Policy", policy)
		h.Set("Referrer-Policy", "no-referrer")
		h.Set("Cache-Control", "no-store")
		h.Set("X-Content-Type-Options", "nosniff")
		// securityHeadersMiddleware leaves X-Frame-Options off for this path (allowDesktopIframe); the
		// CSP's frame-ancestors 'self' is the rule, and this header says the same to older browsers.
		h.Set("X-Frame-Options", "SAMEORIGIN")
		w.WriteHeader(http.StatusOK)
		if r.Method == http.MethodGet {
			_, _ = w.Write([]byte(page))
		}
	}
}
