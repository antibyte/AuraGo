package server

import (
	"context"
	"errors"
	"fmt"
	"net"
	"net/http"
	"net/netip"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"aurago/internal/config"
	"aurago/internal/dockerhost"
	"aurago/internal/dockerutil"
	"aurago/internal/llm"
	"aurago/internal/security"
	"aurago/internal/systemguard"
	"aurago/internal/uid"
)

const systemGuardAPI = "/api/desktop/systemguard"

type systemGuardRuntime struct {
	mu      sync.Mutex
	active  *systemGuardScan
	last    *systemGuardScan
	outcome *systemGuardScan
	dropped atomic.Uint64
}

// Scan fields are read and written under the runtime lock. A published report
// is immutable. The terminal outcome can describe a cancellation separately.
type systemGuardScan struct {
	ID         string              `json:"id"`
	Phase      string              `json:"phase"`
	StartedAt  time.Time           `json:"started_at"`
	FinishedAt *time.Time          `json:"finished_at,omitempty"`
	Review     string              `json:"review,omitempty"`
	Priority   []string            `json:"priority,omitempty"`
	Report     *systemguard.Report `json:"report,omitempty"`
	cancel     context.CancelFunc
}

func registerSystemGuardRoutes(mux *http.ServeMux, s *Server) {
	mux.Handle(systemGuardAPI+"/", requireAdmin(s, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		if !authenticateDesktopPermission(s, w, r, desktopScopeAdmin) {
			return
		}
		cfg := s.ConfigSnapshot()
		if cfg == nil || !cfg.VirtualDesktop.Enabled {
			jsonError(w, "desktop_disabled", http.StatusForbidden)
			return
		}
		_, bearer := bearerCredential(r.Header.Get("Authorization"))
		if !bearer && !cfg.Auth.Enabled && !systemGuardLocalBrowser(cfg, r) {
			jsonError(w, "systemguard_admin_login_required", http.StatusForbidden)
			return
		}
		path := strings.TrimPrefix(r.URL.Path, systemGuardAPI)
		switch {
		case path == "/state" && r.Method == http.MethodGet:
			s.writeSystemGuardState(w, cfg)
		case path == "/events" && r.Method == http.MethodGet:
			s.writeSystemGuardEvents(w, r)
		case r.Method == http.MethodPost && (path == "/scans" || strings.HasPrefix(path, "/scans/") && strings.HasSuffix(path, "/cancel")):
			if !bearer && !checkCSRFOriginWithPolicy(r, true) {
				jsonError(w, "csrf_check_failed", http.StatusForbidden)
				return
			}
			if path == "/scans" {
				s.startSystemGuardScan(w, r)
			} else {
				id := strings.TrimSuffix(strings.TrimPrefix(path, "/scans/"), "/cancel")
				s.cancelSystemGuardScan(w, id)
			}
		default:
			jsonError(w, "method_not_allowed", http.StatusMethodNotAllowed)
		}
	})))
}

func systemGuardLocalBrowser(cfg *config.Config, r *http.Request) bool {
	if configAllowsRemoteIngress(cfg) {
		return false
	}
	peer, _, err := net.SplitHostPort(r.RemoteAddr)
	addr, parseErr := netip.ParseAddr(peer)
	if err != nil || parseErr != nil || !addr.IsLoopback() {
		return false
	}
	host, _, err := net.SplitHostPort(r.Host)
	if err != nil {
		host = strings.Trim(r.Host, "[]")
	}
	ip, err := netip.ParseAddr(host)
	return strings.EqualFold(host, "localhost") || err == nil && ip.IsLoopback()
}

func (s *Server) writeSystemGuardState(w http.ResponseWriter, cfg *config.Config) {
	s.CfgMu.RLock()
	guard := s.LLMGuardian
	s.CfgMu.RUnlock()
	var metrics *security.MetricsSnapshot
	if guard != nil && guard.Metrics != nil {
		snapshot := guard.Metrics.Snapshot()
		metrics = &snapshot
	}
	runtime := &s.systemGuard
	runtime.mu.Lock()
	var active *systemGuardScan
	if runtime.active != nil {
		value := *runtime.active
		active = &value
	}
	last, outcome := runtime.last, runtime.outcome
	runtime.mu.Unlock()
	scope := "native"
	if cfg.Runtime.IsDocker {
		scope = "container"
	}
	writeJSON(w, map[string]interface{}{
		"scope": scope, "readonly": cfg.VirtualDesktop.ReadOnly,
		"active": active, "last": last, "outcome": outcome,
		"provider": security.Scrub(cfg.LLM.Provider), "model": security.Scrub(cfg.LLM.Model),
		"guardian": map[string]interface{}{
			"local": true, "llm_enabled": cfg.LLMGuardian.Enabled, "llm_ready": guard != nil,
			"level": cfg.LLMGuardian.DefaultLevel, "fail_safe": cfg.LLMGuardian.FailSafe,
			"metrics": metrics, "missed_events": runtime.dropped.Load(),
		},
	})
}

func (s *Server) startSystemGuardScan(w http.ResponseWriter, r *http.Request) {
	if r.ContentLength != 0 {
		jsonError(w, "systemguard_empty_scan_request", http.StatusBadRequest)
		return
	}
	ctx, cancel, err := s.beginDesktopBackgroundRun(100 * time.Second)
	if err != nil {
		writeDesktopPolicyError(w, err.Error(), "The desktop does not allow this action.")
		return
	}
	cfg, client := s.chatRuntimeSnapshot()
	if cfg == nil || !cfg.VirtualDesktop.Enabled {
		cancel()
		jsonError(w, "desktop_disabled", http.StatusForbidden)
		return
	}

	scan := &systemGuardScan{ID: uid.New(), StartedAt: time.Now().UTC(), Phase: "checking", cancel: cancel}
	active := s.systemGuard.start(scan)
	if !active {
		cancel()
		jsonError(w, "systemguard_scan_running", http.StatusConflict)
		return
	}
	go s.runSystemGuardScan(ctx, cfg, client, scan)
	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusAccepted)
	writeJSON(w, map[string]string{"id": scan.ID, "phase": "checking"})
}

func (r *systemGuardRuntime) start(scan *systemGuardScan) bool {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.active != nil {
		return false
	}
	r.active = scan
	r.outcome = nil
	return true
}

func (s *Server) cancelSystemGuardScan(w http.ResponseWriter, id string) {
	runtime := &s.systemGuard
	runtime.mu.Lock()
	scan := runtime.active
	if scan == nil || scan.ID != id {
		already := runtime.outcome != nil && runtime.outcome.ID == id
		runtime.mu.Unlock()
		if already {
			w.WriteHeader(http.StatusNoContent)
			return
		}
		jsonError(w, "systemguard_scan_missing", http.StatusNotFound)
		return
	}
	scan.Phase = "cancelling"
	cancel := scan.cancel
	runtime.mu.Unlock()
	cancel()
	w.WriteHeader(http.StatusNoContent)
}

func (s *Server) runSystemGuardScan(ctx context.Context, cfg *config.Config, client llm.ChatClient, scan *systemGuardScan) {
	defer scan.cancel()
	bind := strings.Trim(config.EffectiveServerHost(cfg.Server.Host), "[]")
	addr, err := netip.ParseAddr(bind)
	loopback := strings.EqualFold(bind, "localhost") || err == nil && addr.IsLoopback()
	report := systemguard.Collect(ctx, systemguard.Options{
		Container: cfg.Runtime.IsDocker, LoopbackOnly: loopback,
		AuraGoPorts: []int{cfg.Server.Port, cfg.Server.HTTPS.HTTPSPort}, ConfigFile: cfg.ConfigPath,
		VaultFile: filepath.Join(cfg.Directories.DataDir, "vault.bin"),
	})
	if cfg.Runtime.IsDocker {
		rows, err := s.systemGuardDockerPorts(ctx, cfg)
		report.AddPublished(rows, err)
	}
	hints := CheckSecurity(cfg)
	configState := systemguard.StatusOK
	if len(hints) != 0 {
		configState = systemguard.StatusFinding
	}
	report.AddCheck("aurago_config", configState)
	for _, hint := range hints {
		report.Findings = append(report.Findings, systemguard.Finding{
			Code: hint.ID, Severity: hint.Severity,
			Title: security.Scrub(hint.Title), Description: security.Scrub(hint.Description),
		})
	}
	slices.SortStableFunc(report.Findings, func(a, b systemguard.Finding) int {
		return systemGuardSeverity(b.Severity) - systemGuardSeverity(a.Severity)
	})
	for i := range report.Findings {
		report.Findings[i].ID = fmt.Sprintf("f%d", i+1)
	}
	runtime := &s.systemGuard
	runtime.mu.Lock()
	if scan.Phase != "cancelling" && ctx.Err() == nil {
		scan.Phase = "reviewing"
	}
	runtime.mu.Unlock()
	priority, review := s.reviewSystemGuard(ctx, cfg, client, report.Findings)

	finished := time.Now().UTC()
	err = publishDesktopResult(ctx, func() error {
		runtime.mu.Lock()
		defer runtime.mu.Unlock()
		if scan.Phase == "cancelling" || ctx.Err() != nil {
			return context.Canceled
		}
		scan.Phase, scan.Review, scan.Priority, scan.Report, scan.FinishedAt = "completed", review, priority, &report, &finished
		runtime.last, runtime.outcome, runtime.active = scan, scan, nil
		return nil
	})
	if err != nil {
		runtime.mu.Lock()
		scan.Phase, scan.FinishedAt = "cancelled", &finished
		if errors.Is(err, context.DeadlineExceeded) {
			scan.Phase = "timeout"
		}
		runtime.outcome, runtime.active = scan, nil
		runtime.mu.Unlock()
	}
}

func systemGuardSeverity(value string) int {
	switch value {
	case SevCritical:
		return 3
	case SevWarning:
		return 2
	default:
		return 1
	}
}

func (s *Server) systemGuardDockerPorts(ctx context.Context, cfg *config.Config) ([]systemguard.Socket, error) {
	if !cfg.Docker.Enabled || !cfg.Runtime.DockerSocketOK || s.DockerHosts == nil {
		return nil, errors.New("local Docker metadata unavailable")
	}
	ctx, cancel := context.WithTimeout(ctx, 5*time.Second)
	defer cancel()
	host, err := s.DockerHosts.Host(ctx, dockerhost.LocalHostID)
	if err != nil {
		return nil, err
	}
	managedProxy := dockerHostIsComposeSocketProxy(cfg) && host.Address == dockerutil.NormalizeHost(cfg.Docker.Host)
	if !strings.HasPrefix(host.Address, "unix://") && !strings.HasPrefix(host.Address, "npipe://") && !managedProxy {
		return nil, errors.New("Docker endpoint is outside the local scan scope")
	}
	client := dockerutil.NewClient(host.Address, 5*time.Second)
	containers, err := dockerhost.ListContainers(ctx, client)
	if err != nil {
		return nil, err
	}
	var rows []systemguard.Socket
	for _, container := range containers {
		if container.State != "running" && container.State != "paused" && container.State != "restarting" {
			continue
		}
		name := ""
		if len(container.Names) != 0 {
			name = security.Scrub(container.Names[0])
		}
		for _, port := range container.Ports {
			if socket, ok := systemguard.NewSocket(port.Type, port.IP, port.PublicPort, 0, name); ok {
				socket.Target = port.PrivatePort
				rows = append(rows, socket)
				if len(rows) > systemguard.MaxSockets {
					return rows, nil
				}
			}
		}
	}
	return rows, nil
}
