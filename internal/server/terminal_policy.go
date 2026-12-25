package server

import (
	"context"
	"net/http"
	"strings"

	"aurago/internal/config"
)

// Terminal admission shares the config publication lock, so a concurrent
// revocation either cancels this connection or rejects it before shell creation.
func (s *Server) admitDockerTerminal(w http.ResponseWriter, r *http.Request, expectedHost ...string) (context.CancelFunc, bool) {
	s.CfgMu.RLock()
	defer s.CfgMu.RUnlock()
	cfg := s.ConfigSnapshot()
	hostChanged := cfg != nil && len(expectedHost) > 0 && expectedHost[0] != cfg.Docker.Host
	if denied := dockerTerminalDenied(cfg, hostChanged); denied != nil {
		jsonError(w, denied.Message, denied.Status)
		return nil, false
	}
	if r.Context().Err() != nil {
		jsonError(w, "terminal request was canceled", http.StatusRequestTimeout)
		return nil, false
	}
	ctx, cancel := s.registerDockerTerminal(r.Context())
	*r = *r.WithContext(ctx)
	return cancel, true
}

// admitDockerBackground is admitDockerTerminal for work that outlives its request, such
// as a Code Studio run. host is the Docker host the work was prepared for. The returned
// context ends with parent, with done and when Docker is disabled, set to read-only or
// moved to another host. Unlike a terminal, whose shell survives the revocation, the
// owner must then end its processes, with a context of its own. The error is a
// codeStudioRemoteError.
func (s *Server) admitDockerBackground(parent context.Context, host string) (ctx context.Context, done func(), err error) {
	s.CfgMu.RLock()
	defer s.CfgMu.RUnlock()
	cfg := s.ConfigSnapshot()
	// The Desktop service trims the configured host.
	hostChanged := cfg != nil && strings.TrimSpace(host) != strings.TrimSpace(cfg.Docker.Host)
	if denied := dockerTerminalDenied(cfg, hostChanged); denied != nil {
		return nil, nil, denied
	}
	if err := parent.Err(); err != nil {
		return nil, nil, &codeStudioRemoteError{Status: http.StatusRequestTimeout, Code: "canceled", Message: "The request was canceled", Err: err}
	}
	ctx, cancel := s.registerDockerTerminal(parent)
	return ctx, cancel, nil
}

// dockerTerminalDenied returns why cfg admits no process in a container, or nil.
func dockerTerminalDenied(cfg *config.Config, hostChanged bool) *codeStudioRemoteError {
	switch {
	case cfg == nil || !cfg.Docker.Enabled:
		return &codeStudioRemoteError{Status: http.StatusServiceUnavailable, Code: "docker_disabled", Message: "Docker is not enabled"}
	case hostChanged:
		return &codeStudioRemoteError{Status: http.StatusConflict, Code: "docker_host_changed", Message: "Docker host changed; retry the request"}
	case cfg.Docker.ReadOnly:
		return &codeStudioRemoteError{Status: http.StatusForbidden, Code: "docker_readonly", Message: "Docker is in read-only mode"}
	}
	return nil
}

// registerDockerTerminal must run under CfgMu, see admitDockerTerminal.
func (s *Server) registerDockerTerminal(parent context.Context) (context.Context, context.CancelFunc) {
	registry := &s.dockerTerminalRuns
	registry.mu.Lock()
	if registry.runs == nil {
		registry.runs = make(map[uint64]context.CancelFunc)
	}
	registry.next++
	id := registry.next
	ctx, cancel := context.WithCancel(parent)
	request := codeStudioRequestOf(parent)
	registry.runs[id] = func() { request.end(); cancel() }
	registry.mu.Unlock()
	context.AfterFunc(ctx, func() { registry.mu.Lock(); delete(registry.runs, id); registry.mu.Unlock() })
	return ctx, cancel
}

func (s *Server) revokeDockerTerminals() {
	registry := &s.dockerTerminalRuns
	registry.mu.Lock()
	runs := registry.runs
	registry.runs = nil
	registry.mu.Unlock()
	for _, cancel := range runs {
		cancel()
	}
}
