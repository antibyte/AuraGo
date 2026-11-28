package server

import (
	"html"
	"net/http"
)

const startraderStrudelPath = "/api/desktop/startrader/strudel"

func startraderStrudelCSP(origin string) string {
	return "sandbox allow-scripts; default-src 'none'; script-src 'unsafe-eval' " + origin + "/js/vendor/strudel/strudel.js " + origin + "/js/desktop/apps/startrader/strudel-player.js blob:; worker-src blob:; connect-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'self'; form-action 'none'; base-uri 'none'; object-src 'none'"
}

// handleStarTraderStrudel serves the sandboxed frame document of the StarTrader soundtrack. It follows the
// Synth Studio route: desktop read permission, enabled Desktop, GET and HEAD only, no inline script.
func (s *Server) handleStarTraderStrudel(w http.ResponseWriter, r *http.Request) {
	if !authenticateDesktopPermission(s, w, r, desktopScopeRead) {
		return
	}
	if r.Method != http.MethodGet && r.Method != http.MethodHead {
		w.Header().Set("Allow", "GET, HEAD")
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}
	if cfg := s.ConfigSnapshot(); cfg == nil || !cfg.VirtualDesktop.Enabled {
		http.Error(w, "Desktop unavailable", http.StatusServiceUnavailable)
		return
	}
	origin, ok := storymakerRequestOrigin(r)
	if !ok {
		http.Error(w, "Invalid host", http.StatusBadRequest)
		return
	}
	w.Header().Set("Content-Security-Policy", startraderStrudelCSP(origin))
	w.Header().Set("X-Frame-Options", "SAMEORIGIN")
	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("Referrer-Policy", "no-referrer")
	w.Header().Set("Permissions-Policy", "camera=(), microphone=(), midi=(), serial=(), usb=(), geolocation=()")
	if r.Method == http.MethodHead {
		return
	}
	o := html.EscapeString(origin)
	v := html.EscapeString(uiBuildVersion)
	_, _ = w.Write([]byte(`<!doctype html><html><head><meta charset="utf-8"><meta name="startrader-parent" content="` + o + `"></head><body style="margin:0;background:transparent"><button id="sound" type="button" style="width:100%;height:100%;min-height:36px;border:0;border-radius:8px;background:#e0752d;color:#fff;font:600 13px system-ui,sans-serif;cursor:pointer" hidden>▶</button><script src="` + o + `/js/vendor/strudel/strudel.js?v=` + v + `"></script><script src="` + o + `/js/desktop/apps/startrader/strudel-player.js?v=` + v + `"></script></body></html>`))
}
