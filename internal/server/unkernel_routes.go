package server

import (
	"encoding/json"
	"errors"
	"io/fs"
	"net"
	"net/http"
	"net/url"
	"strings"
	"sync"

	"aurago/internal/config"
	"aurago/internal/i18n"
	"aurago/internal/tools"
	"aurago/internal/unkernel"
	"aurago/internal/webassets"
)

// unkernelFiles is the vendored unkernel page in the web asset set (assets/web-assets.json root ui/unkernel).
var unkernelFiles fs.FS = webassets.Namespace("ui/unkernel")

// unkernelBridge is the agent bridge's hub, created once per Server.
type unkernelBridge struct {
	once sync.Once
	hub  *unkernel.Hub
}

// registerUnkernelRoutes serves the browser Linux: the page at /unkernel/ (internal/unkernel), its guest network at
// /api/unkernel/wisp, the agent bridge at /api/unkernel/bridge, and the gates the page and the desktop window read at
// /api/unkernel/status. It also publishes the bridge hub to the agent tool browser_linux.
//
// registerUIRoutes calls it before its recovery check, so a full server without the asset set answers 503 with the
// usual message. The standalone asset-recovery server (RunAssetRecovery) serves only its recovery UI and answers
// 404 here as everywhere else. The session gate is the generic auth middleware; none of these paths is in a bypass
// list.
func (s *Server) registerUnkernelRoutes(mux *http.ServeMux) {
	hub := s.unkernelBridgeHub()
	tools.SetBrowserLinuxBridge(hub)
	mux.Handle("/unkernel/", s.unkernelHandler(unkernelFiles))
	mux.Handle("/api/unkernel/wisp", s.unkernelWispHandler())
	mux.Handle("/api/unkernel/bridge", s.unkernelBridgeHandler(hub))
	mux.HandleFunc("/api/unkernel/status", s.handleUnkernelStatus)
}

// unkernelBridgeHub returns the server's bridge hub; registerUnkernelRoutes can run more than once per process, the
// hub (and so the open pages' state) stays one.
func (s *Server) unkernelBridgeHub() *unkernel.Hub {
	s.unkernelBridge.once.Do(func() { s.unkernelBridge.hub = unkernel.NewHub(s.Logger) })
	return s.unkernelBridge.hub
}

func (s *Server) unkernelHandler(files fs.FS) http.Handler {
	return unkernel.NewHandler(unkernel.Options{Files: files, Enabled: s.unkernelEnabled, Logger: s.Logger})
}

// withdrawUnkernelBridge takes the bridge hub away from the agent tool when the server stops, unless a newer server
// published its own hub meanwhile.
func (s *Server) withdrawUnkernelBridge() { tools.WithdrawBrowserLinuxBridge(s.unkernelBridgeHub()) }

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
		CheckOrigin: unkernelOriginMatches,
		Policy:      s.unkernelDialPolicy,
		Logger:      s.Logger,
	})
}

func (s *Server) unkernelBridgeHandler(hub *unkernel.Hub) http.Handler {
	return unkernel.NewBridgeHandler(hub, unkernel.BridgeOptions{
		Allowed: func(r *http.Request) error {
			if why := s.unkernelBridgeRefusal(r); why != "" {
				return errors.New(unkernelBridgeReasons[why])
			}
			return nil
		},
		Principal:   s.unkernelPrincipal,
		CheckOrigin: unkernelOriginMatches,
		Logger:      s.Logger,
	})
}

func unkernelOriginMatches(r *http.Request) bool {
	return requestOriginMatches(r, r.Header.Get("Origin"))
}

// unkernelNetworkReasons are the 403 texts of /api/unkernel/wisp; their keys are the reason codes of
// /api/unkernel/status.
var unkernelNetworkReasons = map[string]string{
	"off":     "The browser Linux has no network: unkernel.enabled or unkernel.network.enabled is off in the AuraGo configuration.",
	"login":   "With AuraGo's login off, the browser Linux's network needs a direct localhost connection.",
	"session": "The AuraGo session is not valid.",
	"token":   "The browser Linux's network takes the page's session, not a token.",
}

// unkernelBridgeReasons are the 403 texts of /api/unkernel/bridge; their keys are the agent reason codes of
// /api/unkernel/status ("network" is only a status reason, the bridge itself does not refuse for it).
var unkernelBridgeReasons = map[string]string{
	"off":     "AuraGo agent access to the browser Linux is switched off (unkernel.enabled or unkernel.agent_access).",
	"login":   "With AuraGo's login off, the browser Linux's agent bridge needs a direct localhost connection.",
	"session": "The AuraGo session is not valid.",
	"token":   "The agent bridge of the browser Linux takes the page's session, not a token.",
}

// unkernelBrowserRefusal says why r may not use a part of the browser Linux now, or "" when it may (design §5 and
// §12, point 2). partOn is the part's own switch (the guest network, the agent bridge). The conditions:
//   - unkernel.enabled and the part's switch on;
//   - no bearer token (only the page uses it);
//   - with login on, a valid session;
//   - with login off, a direct loopback connection to a loopback authority.
func unkernelBrowserRefusal(cfg *config.Config, r *http.Request, partOn bool) string {
	if cfg == nil || !cfg.Unkernel.Enabled || !partOn {
		return "off"
	}
	if r.Header.Get("Authorization") != "" {
		return "token"
	}
	if !cfg.Auth.Enabled {
		if cfg.Server.HTTPS.BehindProxy || r.Context().Value(forwardingHeadersContextKey{}) == true || !unkernelLoopbackRequest(r) {
			return "login"
		}
		return ""
	}
	if !IsAuthenticated(r, cfg.Auth.SessionSecret) {
		return "session"
	}
	return ""
}

func unkernelLoopbackRequest(r *http.Request) bool {
	if !net.ParseIP(remoteIP(r.RemoteAddr)).IsLoopback() || !validRequestAuthority(r.Host) {
		return false
	}
	authority, _ := url.Parse("http://" + r.Host)
	host := authority.Hostname()
	return strings.EqualFold(host, "localhost") || net.ParseIP(host).IsLoopback()
}

// unkernelNetworkRefusal says why r may not use the guest network now, or "".
func (s *Server) unkernelNetworkRefusal(r *http.Request) string {
	cfg := s.ConfigSnapshot()
	return unkernelBrowserRefusal(cfg, r, cfg != nil && cfg.Unkernel.Network.Enabled)
}

// unkernelBridgeRefusal says why r may not use the agent bridge now, or "".
func (s *Server) unkernelBridgeRefusal(r *http.Request) string {
	cfg := s.ConfigSnapshot()
	return unkernelBrowserRefusal(cfg, r, cfg != nil && cfg.Unkernel.AgentAccess)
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

// unkernelDialPolicy builds the policy used to admit streams and revoke open LAN streams.
func (s *Server) unkernelDialPolicy() *unkernel.DialPolicy {
	cfg := s.ConfigSnapshot()
	if cfg == nil {
		return &unkernel.DialPolicy{}
	}
	return &unkernel.DialPolicy{AllowLAN: cfg.Unkernel.Network.AllowLAN, AllowedHosts: cfg.Unkernel.Network.AllowedHosts}
}

// handleUnkernelStatus tells the desktop window and the page what may run for this browser, and if not, why:
//   - network/reason: the guest network (reason off, login, session, token);
//   - agent/agent_reason: the agent bridge, with the extra reason "network": the bridge may connect, but while
//     unkernel.network.enabled the agent tool also needs agent.allow_network_requests, so the agent cannot see it;
//   - lang: the language of the AuraGo UI, for the page's own texts.
func (s *Server) handleUnkernelStatus(w http.ResponseWriter, r *http.Request) {
	w.Header().Set("Cache-Control", "no-store")
	if r.Method != http.MethodGet {
		w.Header().Set("Allow", "GET")
		http.Error(w, "method not allowed", http.StatusMethodNotAllowed)
		return
	}
	cfg := s.ConfigSnapshot()
	if cfg == nil || !cfg.Unkernel.Enabled {
		http.Error(w, "The browser Linux (unkernel) is switched off: unkernel.enabled in the AuraGo configuration.", http.StatusForbidden)
		return
	}
	why := unkernelBrowserRefusal(cfg, r, cfg.Unkernel.Network.Enabled)
	agentWhy := unkernelBrowserRefusal(cfg, r, cfg.Unkernel.AgentAccess)
	if agentWhy == "" && cfg.Unkernel.Network.Enabled && !cfg.Agent.AllowNetworkRequests {
		agentWhy = "network"
	}
	w.Header().Set("Content-Type", "application/json")
	_ = json.NewEncoder(w).Encode(struct {
		Network     bool   `json:"network"`
		Reason      string `json:"reason"`
		Agent       bool   `json:"agent"`
		AgentReason string `json:"agent_reason"`
		Lang        string `json:"lang"`
	}{why == "", why, agentWhy == "", agentWhy, i18n.NormalizeLang(cfg.Server.UILanguage)})
}
