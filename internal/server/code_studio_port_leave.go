package server

import (
	"fmt"
	"html"
	"io"
	"net/http"
	"slices"
	"strconv"
	"strings"

	"aurago/internal/i18n"
)

// The way from the page of a port, a Store app or a virtual computer to another host. A
// browser adds a cookie with SameSite=Strict by who has started a navigation, whatever hosts
// lie on its way. When AuraGo has opened the page and its server redirects, a foreign host
// can therefore send the browser back to AuraGo as the user. A page in between starts a
// navigation of its own, and it is nobody: its sandbox gives it no origin.

// openedFromOutside reports whether r opens a page and somebody else than the page before
// it may have started that: AuraGo, the user or somebody the browser does not name. itself
// is how the browser calls the page, if that tells it from AuraGo. What the page itself
// starts carries no login of AuraGo anyway, and a page in between would take the place of an
// app that only offers a download.
func openedFromOutside(r *http.Request, itself ...string) bool {
	if r.Method != http.MethodGet {
		return false // only the page itself sends a form here
	}
	if mode := r.Header.Get("Sec-Fetch-Mode"); mode != "" {
		if !strings.EqualFold(mode, "navigate") {
			return false
		}
	} else if r.Header.Get("Upgrade-Insecure-Requests") != "1" {
		// Browsers name the mode only to secure addresses, but tell the others that they
		// open a page. An old Safari does neither with HTTPS. Its pages ask for HTML and
		// XML; a script that wants a page asks for HTML alone.
		accept := strings.ToLower(r.Header.Get("Accept"))
		if !strings.Contains(accept, "text/html") || !strings.Contains(accept, "application/xml") {
			return false
		}
	}
	return !slices.Contains(itself, strings.ToLower(r.Header.Get("Sec-Fetch-Site")))
}

// opensPort is openedFromOutside for the page of a port.
func (g *codeStudioPortGrant) opensPort(r *http.Request) bool {
	if g.mode == codeStudioPortPath {
		return openedFromOutside(r, "cross-site") // it has no origin, and AuraGo is what has the same one
	}
	return openedFromOutside(r, "same-origin")
}

// leavePreview gives the browser the page in between when resp, the answer to r, leads away
// from a Store app or a virtual computer. The app has the address origin and everything
// below prefix. A redirect to AuraGo leaves it as well.
func leavePreview(r *http.Request, resp *http.Response, origin, prefix, lang string, itself ...string) {
	location := resp.Header.Get("Location")
	if location == "" || !codeStudioPortFollows(resp) || !openedFromOutside(r, itself...) {
		return
	}
	resp.Header.Set("Location", location) // of several, each browser takes another one
	page, known := (codeStudioPortAddress{}).resolve(origin + r.URL.EscapedPath())
	to, ok := page.resolve(location)
	stays := known && to.scheme == page.scheme && to.host == page.host && to.port == page.port && strings.HasPrefix(to.path, prefix)
	if ok && to.other == "" && !stays {
		leaveCodeStudioPort(resp, to.String(), lang)
	}
}

// codeStudioPortFollows reports whether a browser goes to the Location of resp.
func codeStudioPortFollows(resp *http.Response) bool {
	return slices.Contains([]int{301, 302, 303, 307, 308}, resp.StatusCode)
}

// foreign reports whether raw is a web address that belongs neither to the page nor to
// AuraGo.
func (u codeStudioPortURLs) foreign(raw string) bool {
	to, ok := u.base.resolve(raw)
	if !ok || to.other != "" || u.server(to) || u.aurago(to.host) {
		return false
	}
	to.login, to.path, to.query, to.fragment = "", "", "", ""
	return !strings.EqualFold(to.String(), u.origin)
}

const (
	// allow-scripts is what lets a sandboxed page move on by itself, in every browser. It
	// has no script, and none would run.
	codeStudioPortLeaveCSP = "sandbox allow-scripts; default-src 'none'; style-src 'unsafe-inline'"

	// The page is there for a moment only, so its text waits a second.
	codeStudioPortLeavePage = `<!doctype html><html lang="%[1]s"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>%[2]s</title>` +
		`<meta http-equiv="refresh" content="0; url=%[4]s"><style>:root{color-scheme:light dark;font-family:system-ui,sans-serif}` +
		`body{margin:0;min-height:100vh;display:grid;place-items:center;background:Canvas;color:CanvasText}` +
		`main{max-width:28rem;padding:2rem;text-align:center;line-height:1.5;animation:show 0s 1s both}@keyframes show{from{visibility:hidden}}` +
		`h1{font-size:1.15rem;margin:0 0 .5rem}p{margin:0 0 .5rem}a{display:block;max-height:40vh;overflow:auto;overflow-wrap:anywhere;color:LinkText}</style></head>` +
		`<body><main><h1>%[2]s</h1><p>%[3]s</p><a href="%[4]s">%[4]s</a></main></body></html>`
)

// leaveCodeStudioPort replaces the redirect resp by a page that goes to address. The
// cookies of the server stay: a sign-in needs them when it comes back.
func leaveCodeStudioPort(resp *http.Response, address, lang string) {
	page := fmt.Sprintf(codeStudioPortLeavePage, i18n.NormalizeLang(lang),
		codeStudioPortLeaveText(lang, "codeStudio.portLeave_title", "Opening another website"),
		codeStudioPortLeaveText(lang, "codeStudio.portLeave_hint", "If nothing happens, open it here:"),
		html.EscapeString(codeStudioPortASCII(address)))
	cookies := resp.Header["Set-Cookie"]
	clear(resp.Header)
	if len(cookies) > 0 {
		resp.Header["Set-Cookie"] = cookies
	}
	resp.Header.Set("Content-Type", "text/html; charset=utf-8")
	resp.Header.Set("Content-Security-Policy", codeStudioPortLeaveCSP) // path mode has its own sandbox
	resp.Header.Set("Content-Length", strconv.Itoa(len(page)))
	_ = resp.Body.Close()
	resp.StatusCode, resp.Status = http.StatusOK, "200 OK"
	resp.Body, resp.ContentLength = io.NopCloser(strings.NewReader(page)), int64(len(page))
}

func codeStudioPortLeaveText(lang, key, english string) string {
	text := i18n.T(lang, key)
	if text == key {
		text = english
	}
	return html.EscapeString(text)
}

// codeStudioPortASCII escapes the rest of address as a browser does it in a Location. In a
// page, the same bytes would first be read as text.
func codeStudioPortASCII(address string) string {
	var out strings.Builder
	for i := range len(address) {
		if c := address[i]; c < 0x80 {
			out.WriteByte(c)
		} else {
			_, _ = fmt.Fprintf(&out, "%%%02X", c)
		}
	}
	return out.String()
}
