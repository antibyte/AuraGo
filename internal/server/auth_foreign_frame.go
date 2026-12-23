package server

import (
	"net/http"
	"strings"
)

// dropForeignFrameLogin takes the login cookie from a request for a frame that another
// site has started or passed on. SameSite=Strict should do that, but browsers only look at
// who started the request: a page in a frame of the desktop could send the browser to a
// foreign host, and that one back to AuraGo with the login. AuraGo itself never leads a
// frame through another site. authMiddleware calls this first, so whatever decides about
// the login later finds no cookie. Browsers name the site only to HTTPS and this machine.
func dropForeignFrameLogin(r *http.Request) {
	if !strings.EqualFold(r.Header.Get("Sec-Fetch-Site"), "cross-site") {
		return
	}
	switch strings.ToLower(r.Header.Get("Sec-Fetch-Dest")) {
	case "iframe", "frame", "embed", "object":
		dropCookies(r.Header, func(name string) bool { return name == sessionCookieName })
	}
}

// dropCookies takes cookies from a request and leaves the others as they are.
func dropCookies(h http.Header, drop func(name string) bool) {
	var kept []string
	for _, line := range h.Values("Cookie") {
		for cookie := range strings.SplitSeq(line, ";") {
			cookie = strings.TrimSpace(cookie)
			if name, _, _ := strings.Cut(cookie, "="); cookie != "" && !drop(strings.TrimSpace(name)) {
				kept = append(kept, cookie)
			}
		}
	}
	h.Del("Cookie")
	if len(kept) > 0 {
		h.Set("Cookie", strings.Join(kept, "; "))
	}
}
