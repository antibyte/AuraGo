package server

import (
	"net/http"
	"net/http/httputil"
	"net/url"
	"regexp"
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
		"True-Client-Ip", "X-Remote-User", "X-Ms-Client-Principal", "X-Userinfo", "X-Access-Token", "X-Id-Token", "X-Auth-User",
		codeStudioWorkspaceHeader}
	codeStudioPortRequestPrefixes = []string{"X-Forwarded-", "X-Internal-", "X-Aurago-", "X-Setup-", "Cf-", "Tailscale-", "Remote-",
		"X-Authentik-", "X-Authelia-", "X-Auth-Request-", "X-Webauth-", "X-Pomerium-", "X-Goog-", "X-Amzn-", "X-Ms-Client-Principal-",
		"X-Token-", "X-Vouch-", "Oidc_", "Ssl-Client-", "X-Ssl-"}
)

// codeStudioPortSignOnCookies are how the names of the cookies begin with which a sign-on
// proxy knows the user, in lower case and without "__Host-", "__Secure-" and underscores
// before them. Whoever has such a cookie is the user for everything behind that proxy.
var codeStudioPortSignOnCookies = []string{
	"authelia_",  // authelia_session, with the endings _authz and _csrf
	"authentik_", // authentik_session, authentik_proxy_<hash>
	"cf_",        // Cloudflare Access: CF_Authorization, CF_AppSession
	"forward_auth", "oauth2_proxy", "oauth2-proxy", "pomerium", "vouchcookie", "vouchsession",
	"appserviceauthsession", "awselbauthsessioncookie", "gcp_iaap_", "gcp_iap_", "mod_auth_openidc",
}

func reservedCodeStudioPortCookie(name string) bool {
	if reservedPreviewCookie(name) {
		return true
	}
	name = strings.ToLower(name)
	for _, prefix := range []string{"__host-", "__secure-", "__http-", "http-"} { // "__Host-Http-" has two
		name = strings.TrimPrefix(name, prefix)
	}
	name = strings.TrimLeft(name, "_")
	return slices.ContainsFunc(codeStudioPortSignOnCookies, func(prefix string) bool { return strings.HasPrefix(name, prefix) })
}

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
	if slices.ContainsFunc(h.Values("Authorization"), func(value string) bool { return !g.authorizationAllowed(value) }) {
		h.Del("Authorization")
	}
}

func codeStudioPortAuthority(port int) string {
	if port == 80 {
		return "localhost"
	}
	return "localhost:" + strconv.Itoa(port)
}

// codeStudioPortPasswords are the schemes with which the browser itself answers a server
// that asks. It then adds them to every request, also to those for another server behind
// the same address.
var codeStudioPortPasswords = []string{"basic", "digest", "negotiate", "ntlm"}

// codeStudioPortPassword returns the place of the scheme of value in the list, or -1.
func codeStudioPortPassword(value string) int {
	words := strings.Fields(value)
	return slices.IndexFunc(codeStudioPortPasswords, func(scheme string) bool { return len(words) > 0 && strings.EqualFold(words[0], scheme) })
}

// authorizationAllowed keeps credentials for AuraGo and for a proxy in front of it away
// from the server. A password passes only on a host of its own and after the server has
// asked for one. In path mode the browser takes the page's address for one of AuraGo.
func (g *codeStudioPortGrant) authorizationAllowed(value string) bool {
	if token, bearer := bearerCredential(value); bearer {
		if tm := g.server.currentTokenManager(); tm != nil {
			if _, valid := tm.Validate(token, ""); valid {
				return false
			}
		}
		return value != g.user.Load().authorization
	}
	password := codeStudioPortPassword(value)
	return password < 0 || (g.mode != codeStudioPortPath && g.asked.Load()&(1<<password) != 0 && !g.guarded())
}

// guarded reports whether a proxy in front of AuraGo asks for a password itself: the one
// AuraGo manages, or one whose password came with the request that opened the port.
func (g *codeStudioPortGrant) guarded() bool {
	if g.user.Load().password {
		return true
	}
	if g.mode != codeStudioPortGateway {
		return false // nothing stands between, see codeStudioPortDirect
	}
	g.server.CfgMu.RLock()
	defer g.server.CfgMu.RUnlock()
	return g.server.Cfg != nil && g.server.Cfg.SecurityProxy.Enabled && g.server.Cfg.SecurityProxy.BasicAuth.Enabled
}

var codeStudioPortQuoted = regexp.MustCompile(`"(?:[^"\\]|\\.)*"?`)

// challenged remembers for which passwords the server asks.
func (g *codeStudioPortGrant) challenged(resp *http.Response) {
	if resp.StatusCode != http.StatusUnauthorized || g.mode == codeStudioPortPath {
		return
	}
	for _, line := range resp.Header.Values("Www-Authenticate") {
		// "Basic realm=x, charset=y, Digest realm=z": commas part both schemes and parameters
		for part := range strings.SplitSeq(codeStudioPortQuoted.ReplaceAllString(line, ""), ",") {
			if password := codeStudioPortPassword(part); password >= 0 {
				g.asked.Or(1 << password)
			}
		}
	}
}

func keepCodeStudioPortCookies(h http.Header) {
	var kept []string
	for _, line := range h.Values("Cookie") {
		for cookie := range strings.SplitSeq(line, ";") {
			cookie = strings.TrimSpace(cookie)
			if name, _, _ := strings.Cut(cookie, "="); cookie != "" && !reservedCodeStudioPortCookie(strings.TrimSpace(name)) {
				kept = append(kept, cookie)
			}
		}
	}
	h.Del("Cookie")
	if len(kept) > 0 {
		h.Set("Cookie", strings.Join(kept, "; "))
	}
}
