package server

import (
	"encoding/json"
	"errors"
	"io/fs"
	"net"
	"net/http"

	"aurago/internal/desktop"
	"aurago/internal/unkernel"
	"aurago/internal/webassets"
)

// unkernelFiles is the vendored unkernel page in the web asset set (assets/web-assets.json root ui/unkernel).
var unkernelFiles fs.FS = webassets.Namespace("ui/unkernel")

// registerUnkernelRoutes serves the browser Linux: the page at /unkernel/ (internal/unkernel), its guest network at
// /api/unkernel/wisp, and the network gate the desktop window reads at /api/unkernel/status.
//
// registerUIRoutes calls it before its recovery check, so a full server without the asset set answers 503 with the
// usual message. The standalone asset-recovery server (RunAssetRecovery) serves only its recovery UI and answers
// 404 here as everywhere else. The session gate is the generic auth middleware; none of these paths is in a bypass
// list.
func (s *Server) registerUnkernelRoutes(mux *http.ServeMux) {
	mux.Handle("/unkernel/", s.unkernelHandler(unkernelFiles))
	mux.Handle("/api/unkernel/wisp", s.unkernelWispHandler())
	mux.HandleFunc("/api/unkernel/status", s.handleUnkernelStatus)
}

func (s *Server) unkernelHandler(files fs.FS) http.Handler {
	return unkernel.NewHandler(unkernel.Options{Files: files, Enabled: s.unkernelEnabled, Logger: s.Logger})
}

// unkernelEnabled reads unkernel.enabled from the current config snapshot, so a Config UI change applies at once.
func (s *Server) unkernelEnabled() bool {
	cfg := s.ConfigSnapshot()
	return cfg != nil && cfg.Unkernel.Enabled
}

func (s *Server) unkernelWispHandler() http.Handler {
	return unkernel.NewWispHandler(unkernel.WispOptions{
		Allowed: func(r *http.Request) error {
			if why := s.unkernelNetworkRefusal(r); why != "" {
				return errors.New(unkernelNetworkReasons[why])
			}
			return nil
		},
		Principal:   s.unkernelPrincipal,
		CheckOrigin: desktop.SameHostWebSocketOrigin,
		Policy:      s.unkernelDialPolicy,
		Logger:      s.Logger,
	})
}

// unkernelNetworkReasons are the 403 texts of /api/unkernel/wisp; their keys are the reason codes of
// /api/unkernel/status.
var unkernelNetworkReasons = map[string]string{
	"off":     "The browser Linux has no network: unkernel.enabled or unkernel.network.enabled is off in the AuraGo configuration.",
	"login":   "AuraGo's login is off, so the browser Linux's network works only in a browser on the AuraGo computer itself.",
	"session": "The AuraGo session is not valid.",
	"token":   "The browser Linux's network takes the page's session, not a token.",
}

// unkernelNetworkRefusal says why r may not use the guest network now, or "" when it may (design §5 and §12,
// point 2). The conditions:
//   - both switches on;
//   - no bearer token (only the page uses the network);
//   - with login on, a valid session;
//   - with login off, only a browser on the AuraGo computer itself (loopback, after the trusted-proxy rules).
func (s *Server) unkernelNetworkRefusal(r *http.Request) string {
	cfg := s.ConfigSnapshot()
	if cfg == nil || !cfg.Unkernel.Enabled || !cfg.Unkernel.Network.Enabled {
		return "off"
	}
	if r.Header.Get("Authorization") != "" {
		return "token"
	}
	if !cfg.Auth.Enabled {
		if ip := net.ParseIP(ClientIP(r, cfg.Server.HTTPS.BehindProxy)); ip == nil || !ip.IsLoopback() {
			return "login"
		}
		return ""
	}
	if !IsAuthenticated(r, cfg.Auth.SessionSecret) {
		return "session"
	}
	return ""
}

// unkernelPrincipal keys the per-login connection limit: the session nonce (stable across renewal), or one shared
// key when login is off.
func (s *Server) unkernelPrincipal(r *http.Request) string {
	cfg := s.ConfigSnapshot()
	if c, err := r.Cookie(sessionCookieName); err == nil && c.Value != "" && cfg != nil && cfg.Auth.Enabled {
		return "s:" + sessionNonce(c.Value)
	}
	return "local"
}

// unkernelDialPolicy builds the dial policy from the current config, so Config UI changes apply to new streams.
func (s *Server) unkernelDialPolicy() *unkernel.DialPolicy {
	cfg := s.ConfigSnapshot()
	if cfg == nil {
		return &unkernel.DialPolicy{}
	}
	return &unkernel.DialPolicy{AllowLAN: cfg.Unkernel.Network.AllowLAN, AllowedHosts: cfg.Unkernel.Network.AllowedHosts}
}

// handleUnkernelStatus tells the desktop window whether the guest network may run for this browser, and if not, why.
func (s *Server) handleUnkernelStatus(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if r.Method != http.MethodGet {
		w.Header().Set("Allow", "GET")
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	if !s.unkernelEnabled() {
		http.Error(w, "The browser Linux (unkernel) is switched off: unkernel.enabled in the AuraGo configuration.", http.StatusForbidden)
		return
	}
	why := s.unkernelNetworkRefusal(r)
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(struct {
		Network bool   `json:"network"`
		Reason  string `json:"reason"`
	}{why == "", why})
}
