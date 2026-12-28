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
	backupMu          sync.Mutex
	backupWriteFailed bool
	mu                sync.Mutex
	active            *systemGuardScan
	last              *systemGuardScan
	outcome           *systemGuardScan
	dropped           atomic.Uint64
	lastDropNanos     atomic.Int64
	activity          systemGuardActivity
	wake              chan struct{}
	path              string
	watch             *systemguard.State
	writeFailed       bool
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
	Automatic  bool                `json:"automatic,omitempty"`
	Kind       string              `json:"kind"`
	cancel     context.CancelFunc
}

func registerSystemGuardRoutes(mux *http.ServeMux, s *Server) {
	if cfg := s.ConfigSnapshot(); cfg != nil {
		s.systemGuard.load(cfg.Directories.DataDir)
	}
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
		case r.Method == http.MethodPost && (strings.HasPrefix(path, "/monitor/") || path == "/scans" || strings.HasPrefix(path, "/scans/") && strings.HasSuffix(path, "/cancel")):
			if !bearer && !checkCSRFOriginWithPolicy(r, true) {
				jsonError(w, "csrf_check_failed", http.StatusForbidden)
				return
			}
			if strings.HasPrefix(path, "/monitor/") {
				s.updateSystemGuard(w, r, path)
			} else if path == "/scans" {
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
	guard := s.currentLLMGuardian()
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
	var monitoring *systemguard.Monitor
	if runtime.watch != nil && runtime.path == filepath.Join(cfg.Directories.DataDir, "systemguard.json") {
		view := runtime.watch.Monitor
		view.Alerts = slices.Clone(view.Alerts)
		now := time.Now()
		for i, a := range view.Alerts {
			if a.Until != nil && !now.Before(*a.Until) {
				view.Alerts[i].Accepted = false
				view.Alerts[i].Until = nil
			}
		}
		monitoring = &view
	}
	writeFailed := runtime.writeFailed
	runtime.mu.Unlock()
	scope := "native"
	if cfg.Runtime.IsDocker {
		scope = "container"
	}
	writeJSON(w, map[string]interface{}{
		"scope": scope, "readonly": cfg.VirtualDesktop.ReadOnly,
		"active": active, "last": last, "outcome": outcome,
		"monitor": monitoring, "storage_error": writeFailed, "radar_available": cfg.VirtualDesktop.Radar.Enabled,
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

	scan := &systemGuardScan{ID: uid.New(), StartedAt: time.Now().UTC(), Phase: "checking", Kind: "full", cancel: cancel}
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
	runtime := &s.systemGuard
	runtime.mu.Lock()
	watch := runtime.watch
	if runtime.path != filepath.Join(cfg.Directories.DataDir, "systemguard.json") {
		watch = nil
	}
	runtime.mu.Unlock()
	// Reserve time to publish partial results even when a local probe times out.
	probeCtx := ctx
	if deadline, ok := ctx.Deadline(); ok {
		var cancel context.CancelFunc
		probeCtx, cancel = context.WithDeadline(ctx, deadline.Add(-3*time.Second))
		defer cancel()
	}
	report, refs := s.collectSystemGuard(probeCtx, cfg, scan, watch)
	slices.SortStableFunc(report.Findings, func(a, b systemguard.Finding) int {
		return systemGuardSeverity(b.Severity) - systemGuardSeverity(a.Severity)
	})
	for i := range report.Findings {
		report.Findings[i].ID = fmt.Sprintf("f%d", i+1)
	}
	var priority []string
	review := "not_needed"
	if scan.Kind == "full" && ctx.Err() == nil {
		runtime.mu.Lock()
		if scan.Phase != "cancelling" && ctx.Err() == nil {
			scan.Phase = "reviewing"
		}
		runtime.mu.Unlock()
		if probeCtx.Err() == nil {
			priority, review = s.reviewSystemGuard(probeCtx, cfg, client, report.Findings)
		} else {
			review = "timeout"
		}
	}

	finished := time.Now().UTC()
	var count int
	var critical bool
	err := publishDesktopResult(ctx, func() error {
		runtime.mu.Lock()
		defer runtime.mu.Unlock()
		if scan.Phase == "cancelling" || ctx.Err() != nil {
			return context.Canceled
		}
		count, critical = runtime.apply(watch, scan, report, refs, finished)
		scan.Phase, scan.FinishedAt = "completed", &finished
		if scan.Kind == "full" {
			scan.Review, scan.Priority, scan.Report = review, priority, &report
			runtime.last = scan
		}
		runtime.outcome, runtime.active = scan, nil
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
		return
	}
	s.notifySystemGuard(ctx, count, critical)
}

func (s *Server) collectSystemGuard(ctx context.Context, cfg *config.Config, scan *systemGuardScan, watch *systemguard.State) (systemguard.Report, map[string][]systemguard.Reference) {
	kind := scan.Kind
	var report systemguard.Report
	refs := map[string][]systemguard.Reference{}
	var tls *TLSConfig
	var files map[string]string
	if kind == "full" || kind == "startup" {
		tls = systemGuardTLSFiles(cfg)
		files = systemGuardFiles(cfg, tls)
	}
	if kind != "health" {
		bind := strings.Trim(config.EffectiveServerHost(cfg.Server.Host), "[]")
		addr, err := netip.ParseAddr(bind)
		loopback := strings.EqualFold(bind, "localhost") || err == nil && addr.IsLoopback()
		ports := []int{cfg.Server.Port}
		if cfg.Server.HTTPS.Enabled {
			ports = append(ports, cfg.Server.HTTPS.HTTPSPort, cfg.Server.HTTPS.HTTPPort)
		}
		report = systemguard.Collect(ctx, systemguard.Options{
			Container: cfg.Runtime.IsDocker, LoopbackOnly: loopback,
			AuraGoPorts: ports, ConfigFile: cfg.ConfigPath,
			VaultFile:  filepath.Join(cfg.Directories.DataDir, "vault.bin"),
			ExtraFiles: files, NetworkOnly: kind == "network",
		})
		refs["listeners"] = systemguard.SocketReferences(report.Sockets)
		if cfg.Runtime.IsDocker || cfg.Docker.Enabled {
			s.checkSystemGuardDocker(ctx, cfg, &report)
			refs["docker_ports"] = systemguard.SocketReferences(report.Published)
		}
	}
	now := time.Now().UTC()
	if tls != nil {
		refs["certificate"] = checkSystemGuardTLS(&report, tls, now)
	}
	if kind == "full" {
		s.systemGuard.checkBackup(&report, cfg.Directories.DataDir, now)
		if !scan.Automatic || watch != nil && watch.WeeklyDue(scan.StartedAt) {
			checkSystemGuardIntegrity(ctx, cfg, watch, &report, refs)
		}
	}
	if kind != "health" && watch != nil && watch.Radar {
		s.checkSystemGuardRadar(ctx, &report, cfg, now)
	}
	now = time.Now().UTC()
	s.checkSystemGuardHealth(&report, cfg, now)
	checkSystemGuardTokens(&report, s.currentTokenManager(), now)
	refs["aurago_config"] = s.checkSystemGuardConfig(ctx, &report, cfg)
	if watch != nil && watch.Enabled {
		watch.Compare(&report, "listeners", "new_listener", refs["listeners"])
		watch.Compare(&report, "docker_ports", "new_mapping", refs["docker_ports"])
		watch.Compare(&report, "certificate", "cert_changed", refs["certificate"])
		watch.Compare(&report, "aurago_config", "config_changed", refs["aurago_config"])
	}
	return report, refs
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

func (s *Server) systemGuardDockerClient(ctx context.Context, cfg *config.Config) (*dockerutil.Client, error) {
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
	return dockerutil.NewClient(host.Address, 5*time.Second), nil
}
