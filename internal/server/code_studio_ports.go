package server

import (
	"errors"
	"net"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"

	"aurago/internal/desktop"
)

// Listening ports of the workspace and their isolated addresses.

// codeStudioPortLimits are what a page cannot do in path mode. The page of the studio has
// a text for each of them. server.preview_domain lifts them.
var codeStudioPortLimits = []string{
	"cookies",         // and with them most logins
	"storage",         // localStorage and sessionStorage last until the next load
	"databases",       // IndexedDB, Cache Storage
	"workers",         // web workers and service workers
	"client_routing",  // routers that read location.pathname
	"script_location", // location = "/x"
}

// codeStudioPortHostedLimits hold for a page with its own host while AuraGo embeds it: for
// the browser its cookies are those of a third party. In a tab of its own they work.
var codeStudioPortHostedLimits = []string{
	"script_cookies", // document.cookie without SameSite=None; what the server sets is adjusted
}

type codeStudioPortOpened struct {
	URL       string    `json:"url"`
	Mode      string    `json:"mode"`
	ExpiresAt time.Time `json:"expires_at"`
	Limits    []string  `json:"limits"`
	// SingleUse: the address opens the page once and within a minute. A second window
	// needs a second request.
	SingleUse bool `json:"single_use"`
}

// handlePorts is GET /api/code-studio/ports.
func (h codeStudioHandlers) handlePorts(w http.ResponseWriter, r *http.Request) {
	if !h.permit(w, r, http.MethodGet, desktopScopeRead, desktopRead) {
		return
	}
	found, err := h.listedPorts(r)
	if err != nil {
		writeCodeStudioBackendError(w, err)
		return
	}
	ports, debugged := []codeStudioPort{}, h.debugSessionsOf(r)
	for _, port := range found {
		if !port.Internal {
			port.DebugSession = debugged[port.Tag]
			ports = append(ports, port)
		}
	}
	mode, reason := h.server.codeStudioPortMode(r)
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, map[string]any{"ports": ports, "mode": mode, "mode_reason": reason})
}

// debugSessionsOf returns the open debug sessions of the login of r in its workspace.
func (h codeStudioHandlers) debugSessionsOf(r *http.Request) map[string]string {
	workspace, err := codeStudioWorkspaceID(r)
	if err != nil {
		return nil
	}
	return h.server.codeStudioDebug.byTag(workspace, h.server.codeStudioAccessOf(r, workspace))
}

// listedPorts neither starts the container nor keeps it from its idle stop: the page asks
// every few seconds.
func (h *codeStudioHandlers) listedPorts(r *http.Request) ([]codeStudioPort, error) {
	workspace, err := codeStudioWorkspaceID(r)
	if err != nil {
		return nil, err
	}
	if workspace != codeStudioLocalWorkspaceID {
		b, err := h.portBackend(r)
		if err != nil {
			return nil, err
		}
		return b.ListenPorts(r.Context())
	}
	service, _, err := h.server.getDesktopService(r.Context())
	if err != nil {
		return nil, codeStudioUnavailableError{err}
	}
	if container := service.CodeContainer(); container != nil && !container.IsRunning() {
		return nil, nil
	}
	container, id, err := h.codeContainer(r.Context(), (*desktop.CodeContainerService).ContainerID)
	var notReady *desktop.CodeContainerNotReadyError
	if errors.As(err, &notReady) {
		return nil, nil
	}
	if err != nil {
		return nil, codeStudioUnavailableError{err}
	}
	return (&codeStudioLocalBackend{h: *h, container: container, containerID: id}).ListenPorts(r.Context())
}

func (h *codeStudioHandlers) portBackend(r *http.Request) (codeStudioProcessBackend, error) {
	b, err := h.backendFor(r)
	if err != nil {
		return nil, err
	}
	return codeStudioProcessesOf(b)
}

// handlePortOpen is POST /api/code-studio/ports/{port}/open: an isolated address for one port.
func (h codeStudioHandlers) handlePortOpen(w http.ResponseWriter, r *http.Request) {
	if !h.permit(w, r, http.MethodPost, desktopScopeWrite, desktopExecute) {
		return
	}
	codeStudioRequestOf(r.Context()).changesNothing()
	number, err := strconv.Atoi(r.PathValue("port"))
	if err != nil || number < 1 || number > 65535 {
		writeCodeStudioRemoteError(w, &codeStudioRemoteError{Status: http.StatusBadRequest, Code: "invalid_port", Message: "The port must be between 1 and 65535."})
		return
	}
	var body struct {
		Path string `json:"path"`
	}
	if err := decodeOptionalJSONRequest(w, r, &body, h.server); err != nil {
		writeCodeStudioRemoteError(w, &codeStudioRemoteError{Status: jsonDecodeStatus(err), Code: "invalid_json", Message: "Invalid JSON"})
		return
	}
	start, ok := codeStudioPortStart(body.Path)
	if !ok {
		writeCodeStudioRemoteError(w, &codeStudioRemoteError{Status: http.StatusBadRequest, Code: "invalid_path", Message: "The path must start with a single slash."})
		return
	}
	processes, err := h.portBackend(r)
	if err != nil {
		writeCodeStudioBackendError(w, err)
		return
	}
	port, err := findCodeStudioPort(r.Context(), processes, number)
	if err != nil {
		writeCodeStudioBackendError(w, err)
		return
	}
	opened, err := h.openCodeStudioPort(r, processes, port, start)
	if err != nil {
		writeCodeStudioBackendError(w, err)
		return
	}
	w.Header().Set("Cache-Control", "no-store")
	writeJSON(w, opened)
}

// codeStudioPortStart checks the first path of the page. The browser resolves it, so it
// must not be able to name another host.
func codeStudioPortStart(raw string) (string, bool) {
	if raw == "" {
		return "/", true
	}
	if !strings.HasPrefix(raw, "/") || strings.HasPrefix(raw, "//") || strings.Contains(raw, `\`) ||
		strings.ContainsFunc(raw, func(r rune) bool { return r < ' ' || r == 0x7f }) {
		return "", false
	}
	parsed, err := url.Parse(raw)
	if err != nil || parsed.Host != "" || parsed.Scheme != "" {
		return "", false
	}
	for segment := range strings.SplitSeq(parsed.Path, "/") {
		if segment == ".." { // would leave the prefix of path mode
			return "", false
		}
	}
	return parsed.String(), true
}

func (h codeStudioHandlers) openCodeStudioPort(r *http.Request, b codeStudioProcessBackend, port codeStudioPort, start string) (codeStudioPortOpened, error) {
	s := h.server
	mode, _ := s.codeStudioPortMode(r)
	workspace := b.Info().ID
	resource := previewResource{kind: previewKindStudio, id: workspace, port: strconv.Itoa(port.Port)}
	wanted := &codeStudioPortGrant{mode: mode, studio: h, workspace: workspace, port: port.Port}
	wanted.user.Store(s.codeStudioPortUserOf(r, workspace))
	if local, ok := b.(*codeStudioLocalBackend); ok {
		wanted.container = local.containerID
	}
	switch mode {
	case codeStudioPortGateway:
		domain, err := s.configuredPreviewDomain()
		if err != nil {
			return codeStudioPortOpened{}, err
		}
		wanted.site = "https://" + previewAuthority(r, previewResourceHost(domain, resource))
		wanted.origin = wanted.site
	case codeStudioPortLocalhost:
		_, wanted.site, _ = net.SplitHostPort(r.Host)
	}
	grant, token, err := s.issueCodeStudioPort(wanted, b, port)
	if err != nil {
		return codeStudioPortOpened{}, err
	}
	if refused := grant.user.Load().access.refusal(); refused != nil { // meanwhile
		grant.revoke()
		return codeStudioPortOpened{}, refused
	}
	opened := codeStudioPortOpened{Mode: mode, ExpiresAt: time.Unix(0, grant.expires.Load()).UTC().Truncate(time.Second), Limits: codeStudioPortHostedLimits}
	switch mode {
	case codeStudioPortGateway:
		opened.SingleUse = true
		opened.URL, err = s.issueStudioPreviewLaunch(r, resource, start, grant)
	case codeStudioPortLocalhost:
		opened.URL = grant.origin + start
	default:
		opened.URL = codeStudioPortPrefix + token + start
		opened.Limits = codeStudioPortLimits
	}
	return opened, err
}

// codeStudioPortMode decides how the page of a port is isolated for this browser. The
// reason of path mode tells what is missing for the gateway.
func (s *Server) codeStudioPortMode(r *http.Request) (mode, reason string) {
	s.CfgMu.RLock()
	configured := s.Cfg != nil && strings.TrimSpace(s.Cfg.Server.PreviewDomain) != ""
	login := s.Cfg != nil && s.Cfg.Auth.Enabled
	s.CfgMu.RUnlock()
	domain, err := s.configuredPreviewDomain()
	if err == nil {
		err = validatePreviewDomain(domain, previewRequestHost(r))
	}
	switch {
	case !configured:
		reason = "preview_domain_missing"
	case err != nil:
		reason = "preview_domain_invalid"
	case !s.previewRequested(r):
		reason = "preview_disabled"
	case !previewRequestSecure(r):
		reason = "https_required"
	case !login:
		reason = "login_disabled"
	default:
		return codeStudioPortGateway, ""
	}
	if codeStudioPortLocalBrowser(r) {
		return codeStudioPortLocalhost, "local_browser"
	}
	return codeStudioPortPath, reason
}

// codeStudioPortLocalBrowser: names below localhost lead to this machine only for a
// browser that runs on it. Safari asks the system for them, which does not know them.
func codeStudioPortLocalBrowser(r *http.Request) bool {
	host, port, err := net.SplitHostPort(r.Host)
	if err != nil || port == "" || !codeStudioPortDirect(r) {
		return false
	}
	switch strings.ToLower(host) {
	case "localhost", "127.0.0.1", "::1":
	default:
		return false
	}
	agent := r.UserAgent()
	return !strings.Contains(agent, "Safari/") || strings.Contains(agent, "Chrome/") || strings.Contains(agent, "Chromium/")
}
