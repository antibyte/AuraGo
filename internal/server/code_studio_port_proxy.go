package server

import (
	"context"
	_ "embed"
	"errors"
	"fmt"
	"html"
	"io"
	"log"
	"net"
	"net/http"
	"net/http/httputil"
	"net/netip"
	"net/url"
	"regexp"
	"slices"
	"strconv"
	"strings"
	"time"
)

// The page of a server that runs in a workspace, shown in the browser of the user. That
// server is workspace code: it must never be able to act as the user. Three ways lead to
// one proxy:
//
//   - gateway: an own host below server.preview_domain, see previewHostMiddleware.
//   - localhost: an own host below localhost, when the browser runs on this machine.
//   - path: a path of AuraGo itself. The browser would treat the page as AuraGo, so every
//     answer carries a sandbox that gives it an origin of its own, and what would act on
//     the origin of AuraGo is removed. codeStudioPortRewriter and the script
//     code_studio_port_shim.js make up for the prefix in the path.

const (
	codeStudioPortPrefix     = "/code-studio-port/"
	codeStudioPortHostPrefix = "cs-"
	codeStudioPortShimPath   = "/" + codeStudioPreviewInternal + "port.js"
	// codeStudioPortStall ends an answer whose browser takes nothing for this long.
	codeStudioPortStall = 10 * time.Minute
)

//go:embed code_studio_port_shim.js
var codeStudioPortShim []byte

var codeStudioPortHost = regexp.MustCompile(`(?i)^` + codeStudioPortHostPrefix + `([0-9a-f]{32})\.localhost(:[0-9]+)?$`)

// codeStudioPortMiddleware must stay outside of access log, tickets and login: the token
// is in the address and reaches neither the log nor a route of AuraGo.
func codeStudioPortMiddleware(s *Server, next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if match := codeStudioPortHost.FindStringSubmatch(r.Host); match != nil {
			s.serveCodeStudioPortHost(w, r, strings.ToLower(match[1]))
			return
		}
		if strings.HasPrefix(r.URL.Path, codeStudioPortPrefix) {
			s.serveCodeStudioPortPath(w, r)
			return
		}
		next.ServeHTTP(w, r)
	})
}

func (s *Server) serveCodeStudioPortHost(w http.ResponseWriter, r *http.Request, token string) {
	g := s.codeStudioPorts.find(token)
	// The name says who asks only when the browser itself is on this machine.
	if g == nil || g.mode != codeStudioPortLocalhost || !codeStudioPortDirect(r) || !strings.EqualFold("http://"+r.Host, g.origin) {
		writeCodeStudioPortError(newCodeStudioPortWriter(w, codeStudioPortLocalhost), r, errCodeStudioPortRevoked)
		return
	}
	s.serveCodeStudioPort(w, r, g, "", r.URL.EscapedPath())
}

func (s *Server) serveCodeStudioPortPath(w http.ResponseWriter, r *http.Request) {
	token, path, slash := strings.Cut(strings.TrimPrefix(r.URL.EscapedPath(), codeStudioPortPrefix), "/")
	g := s.codeStudioPorts.find(token)
	if g == nil || g.mode != codeStudioPortPath {
		writeCodeStudioPortError(newCodeStudioPortWriter(w, codeStudioPortPath), r, errCodeStudioPortRevoked)
		return
	}
	if !slash {
		codeStudioPreviewRedirect(newCodeStudioPortWriter(w, codeStudioPortPath), r, codeStudioPortPrefix+token+"/")
		return
	}
	s.serveCodeStudioPort(w, r, g, codeStudioPortPrefix+token, "/"+path)
}

// codeStudioPortDirect reports whether the browser runs on this machine and nothing
// stands between it and AuraGo.
func codeStudioPortDirect(r *http.Request) bool {
	if forwarded, _ := r.Context().Value(forwardingHeadersContextKey{}).(bool); forwarded || r.TLS != nil {
		return false
	}
	peer, err := netip.ParseAddr(remoteIP(r.RemoteAddr))
	return err == nil && peer.Unmap().IsLoopback()
}

// serveCodeStudioPort answers one request for the server behind g. path is the escaped
// path the server gets, prefix what stands before it in path mode.
func (s *Server) serveCodeStudioPort(rw http.ResponseWriter, r *http.Request, g *codeStudioPortGrant, prefix, path string) {
	w := newCodeStudioPortWriter(rw, g.mode)
	if !s.codeStudioPortAllowed(g) {
		writeCodeStudioPortError(w, r, errCodeStudioPortRevoked)
		return
	}
	if !g.originAllowed(r) {
		writeCodeStudioPortError(w, r, &codeStudioRemoteError{Status: http.StatusForbidden, Code: "forbidden_origin",
			Message: "Only the page of this port may do this."})
		return
	}
	if g.mode == codeStudioPortPath && serveCodeStudioPortInternal(w, r, path) {
		return
	}
	g.requests.Add(1)
	defer func() {
		g.used.Store(time.Now().UnixNano())
		g.requests.Add(-1)
	}()
	// The end of the grant cancels the request, and that also ends an upgraded connection.
	ctx, cancel := context.WithCancel(r.Context())
	defer cancel()
	defer context.AfterFunc(g.ctx, cancel)()
	// An upload may take longer than an API request.
	_ = w.controller.SetReadDeadline(time.Time{})
	_ = w.controller.SetWriteDeadline(time.Time{})

	urls := codeStudioPortURLs{prefix: prefix, origin: g.origin, port: g.port}
	proxy := &httputil.ReverseProxy{
		Transport:     codeStudioPortTransport{g},
		FlushInterval: -1,                         // events must arrive at once
		ErrorLog:      log.New(io.Discard, "", 0), // it would log what the server sent
		Rewrite:       func(pr *httputil.ProxyRequest) { g.rewriteRequest(pr, path) },
		ModifyResponse: func(resp *http.Response) error {
			g.changeResponse(r, resp, urls)
			return nil
		},
		ErrorHandler: func(_ http.ResponseWriter, _ *http.Request, err error) {
			if r.Context().Err() != nil {
				return // the browser is gone
			}
			failure := codeStudioPortFailure(g, err)
			if s.Logger != nil {
				s.Logger.Debug("code studio port request failed", "port", g.port, "mode", g.mode, "code", failure.Code)
			}
			writeCodeStudioPortError(w, r, failure)
		},
	}
	proxy.ServeHTTP(w, r.WithContext(ctx))
}

// originAllowed: requests that name an origin must come from the page itself. In path mode
// its origin is opaque. In the other modes "null" is what a browser sends for a form of a
// page without referrers, and only Sec-Fetch-Site, which no script can set, tells it from
// a foreign sandbox.
func (g *codeStudioPortGrant) originAllowed(r *http.Request) bool {
	origins := r.Header.Values("Origin")
	if len(origins) == 0 {
		return true
	}
	if len(origins) > 1 {
		return false
	}
	if g.mode == codeStudioPortPath {
		return origins[0] == "null"
	}
	return strings.EqualFold(origins[0], g.origin) || (origins[0] == "null" && r.Header.Get("Sec-Fetch-Site") == "same-origin")
}

// serveCodeStudioPortInternal answers what never reaches the server in path mode.
func serveCodeStudioPortInternal(w *codeStudioPortWriter, r *http.Request, path string) bool {
	switch {
	case path == codeStudioPortShimPath:
		w.Header().Set("Content-Type", "text/javascript; charset=utf-8")
		w.WriteHeader(http.StatusOK)
		if r.Method != http.MethodHead {
			_, _ = w.Write(codeStudioPortShim)
		}
	case r.Header.Get("Service-Worker") != "":
		writeCodeStudioPortError(w, r, &codeStudioRemoteError{Status: http.StatusForbidden, Code: "no_service_worker",
			Message: "Service workers do not run in this preview."})
	case r.Method == http.MethodOptions && r.Header.Get("Access-Control-Request-Method") != "":
		h := w.Header()
		h.Set("Access-Control-Allow-Methods", r.Header.Get("Access-Control-Request-Method"))
		if wanted := r.Header.Get("Access-Control-Request-Headers"); wanted != "" {
			h.Set("Access-Control-Allow-Headers", wanted) // "*" does not cover Authorization
		}
		if r.Header.Get("Access-Control-Request-Private-Network") != "" {
			h.Set("Access-Control-Allow-Private-Network", "true")
		}
		h.Set("Access-Control-Max-Age", "600")
		w.WriteHeader(http.StatusNoContent)
	default:
		return false
	}
	return true
}

// ---- request ----

// What a reverse proxy or a tunnel in front of AuraGo adds about the user or the
// connection, and what AuraGo's own page sends.
var (
	codeStudioPortRequestNames = []string{"Referer", "Forwarded", "Proxy-Authorization", "X-Real-Ip", "X-Scheme", "X-Client-Ip",
		"True-Client-Ip", "X-Remote-User", "X-Ms-Client-Principal", codeStudioWorkspaceHeader}
	codeStudioPortRequestPrefixes = []string{"X-Forwarded-", "X-Internal-", "X-Aurago-", "X-Setup-", "Cf-", "Tailscale-", "Remote-",
		"X-Authentik-", "X-Authelia-", "X-Auth-Request-", "X-Webauth-", "X-Pomerium-", "X-Goog-", "X-Amzn-", "X-Ms-Client-Principal-",
		"Ssl-Client-", "X-Ssl-"}
)

// rewriteRequest makes the request look like one of a browser that has opened the server
// directly: development servers check the host and the origin.
func (g *codeStudioPortGrant) rewriteRequest(pr *httputil.ProxyRequest, path string) {
	authority := codeStudioPortAuthority(g.port)
	out := pr.Out
	decoded, err := url.PathUnescape(path)
	if err != nil {
		decoded = path
	}
	out.URL = &url.URL{Scheme: "http", Host: authority, Path: decoded, RawPath: path, RawQuery: pr.In.URL.RawQuery, ForceQuery: pr.In.URL.ForceQuery}
	out.Host = authority
	h := out.Header
	for name := range h {
		if slices.ContainsFunc(codeStudioPortRequestPrefixes, func(prefix string) bool { return strings.HasPrefix(name, prefix) }) {
			delete(h, name)
		}
	}
	for _, name := range codeStudioPortRequestNames {
		h.Del(name)
	}
	if h.Get("Origin") != "" {
		h.Set("Origin", "http://"+authority)
	}
	// Our own check of the origin has passed. For the browser, the page and its files are
	// foreign to each other in path mode, and a server like that of Next refuses them.
	if site := h.Get("Sec-Fetch-Site"); site != "" && site != "none" {
		h.Set("Sec-Fetch-Site", "same-origin")
	}
	if g.mode == codeStudioPortPath {
		h.Del("Cookie")
		h.Set("Accept-Encoding", "identity") // HTML and CSS are changed on their way
	} else {
		keepCodeStudioPortCookies(h)
	}
	if !g.authorizationAllowed(h.Get("Authorization")) {
		h.Del("Authorization")
	}
}

func codeStudioPortAuthority(port int) string {
	if port == 80 {
		return "localhost"
	}
	return "localhost:" + strconv.Itoa(port)
}

// authorizationAllowed keeps credentials for AuraGo away from the server. In path mode
// the browser takes the page's address for one of AuraGo and adds a password that a
// reverse proxy asked for by itself; what remains can only come from a script.
func (g *codeStudioPortGrant) authorizationAllowed(value string) bool {
	if token, bearer := bearerCredential(value); bearer {
		if tm := g.server.currentTokenManager(); tm != nil {
			if _, valid := tm.Validate(token, ""); valid {
				return false
			}
		}
		return value != g.user.Load().authorization
	}
	if g.mode != codeStudioPortPath {
		return true
	}
	scheme, _, _ := strings.Cut(strings.TrimSpace(value), " ")
	switch strings.ToLower(scheme) {
	case "basic", "digest", "negotiate", "ntlm":
		return false
	}
	return true
}

func keepCodeStudioPortCookies(h http.Header) {
	var kept []string
	for _, line := range h.Values("Cookie") {
		for cookie := range strings.SplitSeq(line, ";") {
			cookie = strings.TrimSpace(cookie)
			if name, _, _ := strings.Cut(cookie, "="); cookie != "" && !reservedPreviewCookie(strings.TrimSpace(name)) {
				kept = append(kept, cookie)
			}
		}
	}
	h.Del("Cookie")
	if len(kept) > 0 {
		h.Set("Cookie", strings.Join(kept, "; "))
	}
}

// ---- answer ----

var (
	// codeStudioPortAnswerNames act on more than the page, or tell a web server in front of
	// AuraGo to send one of its own files instead.
	codeStudioPortAnswerNames = []string{"Clear-Site-Data", "Alt-Svc", "Strict-Transport-Security", "Service-Worker-Allowed", "Nel",
		"Report-To", "Reporting-Endpoints", "X-Frame-Options", "Public-Key-Pins",
		"X-Accel-Redirect", "X-Accel-Expires", "X-Accel-Limit-Rate", "X-Accel-Charset", "X-Sendfile", "X-Sendfile2", "X-Lighttpd-Send-File", "X-Reproxy-Url"}
	// codeStudioPortSharedNames act on the origin or on the host, which in path mode are
	// those of AuraGo, or keep a sandboxed page from loading.
	codeStudioPortSharedNames = []string{"Set-Cookie", "Set-Cookie2", "Content-Security-Policy-Report-Only", "Www-Authenticate",
		"Access-Control-Allow-Credentials", "Accept-Ch", "Critical-Ch", "Use-As-Dictionary", "Set-Login", "Origin-Agent-Cluster",
		"Secure-Session-Registration", "Secure-Session-Challenge", "Activate-Storage-Access", "Document-Isolation-Policy",
		"Cross-Origin-Opener-Policy", "Cross-Origin-Opener-Policy-Report-Only",
		"Cross-Origin-Embedder-Policy", "Cross-Origin-Embedder-Policy-Report-Only"}
)

// secureCodeStudioPortAnswer has the last word on every answer, whoever wrote it.
func secureCodeStudioPortAnswer(h http.Header, mode string) {
	for _, name := range codeStudioPortAnswerNames {
		h.Del(name)
	}
	h.Set("Referrer-Policy", "no-referrer")
	h.Set("X-Content-Type-Options", "nosniff")
	h.Set("Cache-Control", "no-store")
	h.Set("X-Accel-Buffering", "no") // nginx would collect events
	h.Del("Pragma")
	h.Del("Expires")
	if mode != codeStudioPortPath {
		for _, name := range []string{"Content-Security-Policy", "Content-Security-Policy-Report-Only"} {
			dropFrameAncestors(h, name)
		}
		return
	}
	for _, name := range codeStudioPortSharedNames {
		h.Del(name)
	}
	for name := range h {
		if strings.HasPrefix(name, "Sec-") && !strings.HasPrefix(name, "Sec-Websocket-") {
			delete(h, name)
		}
	}
	h.Set("Content-Security-Policy", codeStudioPreviewCSP)
	h.Set("Access-Control-Allow-Origin", "*") // the token is the capability, credentials are never sent
	h.Set("Access-Control-Expose-Headers", "*")
	h.Set("Cross-Origin-Resource-Policy", "cross-origin")
}

// dropFrameAncestors removes the one directive that would keep the preview from showing
// the page. A header can hold several policies.
func dropFrameAncestors(h http.Header, name string) {
	values := h.Values(name)
	h.Del(name)
	for _, value := range values {
		for policy := range strings.SplitSeq(value, ",") {
			var kept []string
			for directive := range strings.SplitSeq(policy, ";") {
				directive = strings.TrimSpace(directive)
				if words := strings.Fields(directive); len(words) > 0 && !strings.EqualFold(words[0], "frame-ancestors") {
					kept = append(kept, directive)
				}
			}
			if len(kept) > 0 {
				h.Add(name, strings.Join(kept, "; "))
			}
		}
	}
}

var codeStudioPortLink = regexp.MustCompile(`<[^>]*>`)

func (g *codeStudioPortGrant) changeResponse(r *http.Request, resp *http.Response, urls codeStudioPortURLs) {
	h := resp.Header
	secureCodeStudioPortAnswer(h, g.mode) // an upgraded connection does not pass codeStudioPortWriter
	for i, location := range h["Location"] {
		h["Location"][i] = urls.page(location)
	}
	for i, refresh := range h["Refresh"] {
		h["Refresh"][i] = urls.refresh(refresh)
	}
	if g.mode != codeStudioPortPath {
		cookies := h.Values("Set-Cookie")
		h.Del("Set-Cookie")
		for _, cookie := range cookies {
			if cookie, ok := codeStudioPortCookie(cookie); ok {
				h.Add("Set-Cookie", cookie)
			}
		}
		return
	}
	for i, link := range h["Link"] {
		h["Link"][i] = codeStudioPortLink.ReplaceAllStringFunc(link, func(target string) string {
			return "<" + urls.page(target[1:len(target)-1]) + ">"
		})
	}
	urls.rewriteBody(r, resp)
}

// codeStudioPortCookie lets the server keep its cookies although the page is shown inside
// AuraGo, a foreign site for the browser. They stay on the host of the page.
func codeStudioPortCookie(line string) (string, bool) {
	pair, attributes, _ := strings.Cut(line, ";")
	name, _, _ := strings.Cut(pair, "=")
	if reservedPreviewCookie(strings.TrimSpace(name)) {
		return "", false
	}
	for attribute := range strings.SplitSeq(attributes, ";") {
		key, _, _ := strings.Cut(attribute, "=")
		switch strings.ToLower(strings.TrimSpace(key)) {
		case "", "domain", "samesite", "secure", "partitioned":
		default:
			pair += ";" + attribute
		}
	}
	return pair + "; Secure; SameSite=None; Partitioned", true
}

// codeStudioPortTransport hides informational answers and trailers: both would pass
// headers on unchecked.
type codeStudioPortTransport struct{ grant *codeStudioPortGrant }

func (t codeStudioPortTransport) RoundTrip(r *http.Request) (*http.Response, error) {
	resp, err := t.grant.transport.RoundTrip(r.WithContext(codeStudioPortContext{r.Context()}))
	if err != nil {
		return nil, err
	}
	// The body writes its trailers into the original at its end.
	seen := *resp
	seen.Trailer = nil
	return &seen, nil
}

// codeStudioPortContext passes the end of a context on, but not its values. One of them
// is the hook with which ReverseProxy forwards informational answers.
type codeStudioPortContext struct{ context.Context }

func (codeStudioPortContext) Value(any) any { return nil }

// codeStudioPortFailure says what went wrong without the text of the error, which can hold
// what the server sent.
func codeStudioPortFailure(g *codeStudioPortGrant, err error) *codeStudioRemoteError {
	var coded *codeStudioRemoteError
	var timeout net.Error
	switch {
	case g.ctx.Err() != nil:
		return errCodeStudioPortRevoked
	case errors.As(err, &coded):
		return coded
	case strings.Contains(err.Error(), `malformed HTTP response "\x15\x03`):
		return &codeStudioRemoteError{Status: http.StatusBadGateway, Code: "port_https",
			Message: "This server wants HTTPS. Start it with plain HTTP to see it here."}
	case strings.Contains(err.Error(), "malformed HTTP"):
		return &codeStudioRemoteError{Status: http.StatusBadGateway, Code: "port_not_http", Message: "This program does not serve web pages."}
	case errors.As(err, &timeout) && timeout.Timeout():
		return &codeStudioRemoteError{Status: http.StatusGatewayTimeout, Code: "port_timeout", Message: "The server did not answer in time."}
	}
	return &codeStudioRemoteError{Status: http.StatusBadGateway, Code: "port_connection_lost", Message: "The connection to the server was lost. Reload the page."}
}

// writeCodeStudioPortError shows a page and tells the code to the window that embeds it.
// The code is no secret, so any window may hear it.
func writeCodeStudioPortError(w http.ResponseWriter, r *http.Request, failure *codeStudioRemoteError) {
	clear(w.Header())
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.WriteHeader(failure.Status)
	if r.Method == http.MethodHead {
		return
	}
	_, _ = fmt.Fprintf(w, codeStudioPreviewPageTemplate, "Preview unavailable", "Preview unavailable", html.EscapeString(failure.Message))
	_, _ = fmt.Fprintf(w, `<script>if(parent!==window)parent.postMessage({type:"aurago:port-error",code:%q},"*")</script>`, failure.Code)
}

// codeStudioPortWriter secures every answer at the last moment and ends one that nobody
// takes. Its deadline covers single writes, because an open stream may be silent for hours.
type codeStudioPortWriter struct {
	http.ResponseWriter
	controller *http.ResponseController
	mode       string
	started    bool
}

func newCodeStudioPortWriter(w http.ResponseWriter, mode string) *codeStudioPortWriter {
	return &codeStudioPortWriter{ResponseWriter: w, controller: http.NewResponseController(w), mode: mode}
}

// Unwrap lets a WebSocket take the connection over.
func (w *codeStudioPortWriter) Unwrap() http.ResponseWriter { return w.ResponseWriter }

func (w *codeStudioPortWriter) WriteHeader(status int) {
	if w.started {
		return
	}
	w.started = true
	secureCodeStudioPortAnswer(w.Header(), w.mode)
	w.ResponseWriter.WriteHeader(status)
}

func (w *codeStudioPortWriter) Write(p []byte) (int, error) {
	w.WriteHeader(http.StatusOK)
	defer w.limit()()
	return w.ResponseWriter.Write(p)
}

func (w *codeStudioPortWriter) FlushError() error {
	w.WriteHeader(http.StatusOK)
	defer w.limit()()
	return w.controller.Flush()
}

func (w *codeStudioPortWriter) limit() func() {
	_ = w.controller.SetWriteDeadline(time.Now().Add(codeStudioPortStall))
	return func() { _ = w.controller.SetWriteDeadline(time.Time{}) }
}
