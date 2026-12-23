package server

import (
	"net/http"
	"net/http/httputil"
	"net/url"
	"slices"
	"strconv"
	"strings"
)

// What the server of a workspace gets to see of a request: nothing about the user, about
// AuraGo or about a proxy in front of it.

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
