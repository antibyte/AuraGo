package server

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"net/http"
	"path/filepath"
	"strings"
	"sync"
	"time"

	"aurago/internal/config"
	"aurago/internal/inventory"
	"aurago/internal/radar"
	"aurago/internal/tools"
	"aurago/internal/uid"
)

const (
	radarAPI          = "/api/desktop/radar"
	radarMaxBodyBytes = 64 * 1024
)

type radarRuntime struct {
	server   *Server
	store    *radar.Store
	monitors *radarMonitors
	dataDir  string
	err      error

	mu          sync.Mutex
	closed      bool
	wg          sync.WaitGroup
	active      *radarActiveScan
	last        *radar.ScanRun
	probeSlots  chan struct{}
	subscribers map[string]map[chan radar.ScanEvent]struct{}

	fritzMu      sync.Mutex
	fritzCached  []radar.CorrelatedDevice
	fritzCacheAt time.Time
}

type radarActiveScan struct {
	run    *radar.ScanRun
	cancel context.CancelFunc
}

func (s *Server) startRadar() {
	s.radarMu.Lock()
	defer s.radarMu.Unlock()
	if s.radar != nil {
		return
	}
	cfg := s.ConfigSnapshot()
	if cfg == nil || cfg.Directories.DataDir == "" {
		return
	}
	dir, err := filepath.Abs(cfg.Directories.DataDir)
	rt := &radarRuntime{
		server:      s,
		dataDir:     dir,
		err:         err,
		probeSlots:  make(chan struct{}, 2),
		subscribers: make(map[string]map[chan radar.ScanEvent]struct{}),
	}
	if err == nil {
		rt.store, rt.err = radar.Open(filepath.Join(dir, config.RadarDBFilename))
		if rt.err == nil {
			if latest, lErr := rt.store.LatestScan(); lErr == nil {
				rt.last = latest
			}
		}
	}
	s.radar = rt
	if rt.err != nil {
		logger := s.Logger
		if logger == nil {
			logger = slog.Default()
		}
		logger.Warn("Radar storage initialization failed", "error", rt.err)
		return
	}
	rt.monitors = newRadarMonitors(rt)
	tools.SetRadarRuntime(rt, func() *config.Config {
		current := s.ConfigSnapshot()
		if current == nil {
			return nil
		}
		curDir, err := filepath.Abs(current.Directories.DataDir)
		if err != nil || curDir != rt.dataDir {
			return nil
		}
		return current
	})
}

func (s *Server) closeRadar() {
	s.radarMu.Lock()
	rt := s.radar
	s.radar = nil
	s.radarMu.Unlock()
	if rt == nil {
		return
	}
	rt.mu.Lock()
	rt.closed = true
	var cancel context.CancelFunc
	if rt.active != nil {
		cancel = rt.active.cancel
	}
	rt.mu.Unlock()
	// Cancel active scan before withdrawing the published runtime so agent calls
	// holding radarPublished.RLock() exit promptly instead of stalling shutdown.
	if cancel != nil {
		cancel()
	}
	if rt.monitors != nil {
		rt.monitors.stop()
	}
	tools.WithdrawRadarRuntime(rt)
	rt.wg.Wait()
	if rt.store != nil {
		_ = rt.store.Close()
	}
}

// Implement tools.RadarToolRuntime.
func (r *radarRuntime) ListInterfaces(ctx context.Context) ([]radar.InterfaceInfo, radar.DockerNetworkNotice, error) {
	ifaces, err := radar.ListInterfaces(ctx)
	cfg := r.server.ConfigSnapshot()
	inDocker := cfg != nil && cfg.Runtime.IsDocker
	notice := radar.DetectDockerNetworkMode(inDocker, ifaces)
	return ifaces, notice, err
}

func (r *radarRuntime) ListScans(limit int) ([]radar.ScanListItem, error) {
	return r.store.ListScans(limit)
}

func (r *radarRuntime) overlayHostMeta(run *radar.ScanRun) {
	if run == nil || r.store == nil {
		return
	}
	if meta, err := r.store.GetAllHostMeta(); err == nil && len(meta) > 0 {
		radar.ApplyHostMetaToRun(run, meta)
	}
}

func (r *radarRuntime) GetScan(id string) (*radar.ScanRun, error) {
	r.mu.Lock()
	if r.active != nil && r.active.run.ID == id {
		snap := cloneScanRun(r.active.run)
		r.mu.Unlock()
		return snap, nil
	}
	r.mu.Unlock()
	run, err := r.store.GetScan(id)
	if err == nil && run != nil {
		r.overlayHostMeta(run)
	}
	return run, err
}

func (r *radarRuntime) LatestScan() (*radar.ScanRun, error) {
	r.mu.Lock()
	last := r.last
	r.mu.Unlock()
	var run *radar.ScanRun
	var err error
	if last != nil {
		run = cloneScanRun(last)
	} else {
		run, err = r.store.LatestScan()
	}
	if err == nil && run != nil {
		r.overlayHostMeta(run)
	}
	return run, err
}

func (r *radarRuntime) RunScanSync(ctx context.Context, req radar.ScanRequest) (*radar.ScanRun, error) {
	timeout := 45 * time.Second
	if req.Mode == radar.ScanModeDeep {
		timeout = 150 * time.Second
	}
	sctx, cancel := context.WithTimeout(ctx, timeout)
	defer cancel()

	if strings.TrimSpace(req.ScanID) == "" {
		req.ScanID = uid.New()
	}
	// Share the single-scan admission lock with Desktop HTTP scans.
	active, err := r.beginScan(req, sctx, cancel)
	if err != nil {
		return nil, err
	}
	run := r.executeScan(sctx, req, active)
	return run, nil
}

func (r *radarRuntime) ProbeHost(ctx context.Context, ip string, opts radar.HostProbeOptions) (*radar.HostRecord, error) {
	select {
	case r.probeSlots <- struct{}{}:
		defer func() { <-r.probeSlots }()
	default:
		return nil, errors.New("probe_busy")
	}
	var existing *radar.HostRecord
	r.mu.Lock()
	if r.closed {
		r.mu.Unlock()
		return nil, errors.New("radar_unavailable")
	}
	r.wg.Add(1)
	if r.last != nil {
		for i := range r.last.Hosts {
			if r.last.Hosts[i].IP == ip {
				c := r.last.Hosts[i]
				existing = &c
				break
			}
		}
	}
	r.mu.Unlock()
	defer r.wg.Done()
	meta, _ := r.store.GetAllHostMeta()
	pctx, cancel := context.WithTimeout(ctx, 25*time.Second)
	defer cancel()
	host, err := radar.ProbeHost(pctx, ip, opts, existing, meta, r, nil)
	if err != nil {
		return nil, err
	}
	// Persist updated host record inside latest completed scan if present.
	r.mu.Lock()
	if r.last != nil {
		updated := false
		for i := range r.last.Hosts {
			if r.last.Hosts[i].IP == host.IP {
				r.last.Hosts[i] = *host
				updated = true
				break
			}
		}
		if !updated {
			r.last.Hosts = append(r.last.Hosts, *host)
		}
		snap := cloneScanRun(r.last)
		r.mu.Unlock()
		_ = r.store.SaveScan(snap)
	} else {
		r.mu.Unlock()
	}
	return host, nil
}

func (r *radarRuntime) CorrelateDevices() []radar.CorrelatedDevice {
	var out []radar.CorrelatedDevice
	// 1. Inventory SQLite devices.
	if r.server.InventoryDB != nil {
		if devices, err := inventory.ListAllDevices(r.server.InventoryDB); err == nil {
			for _, d := range devices {
				out = append(out, radar.CorrelatedDevice{
					IP:            d.IPAddress,
					MAC:           d.MACAddress,
					Hostname:      d.Name,
					Source:        "inventory",
					InventoryID:   d.ID,
					InventoryName: d.Name,
					Active:        true,
				})
			}
		}
	}
	// 2. Infra store nodes (lock-safe pointer capture).
	r.server.infraMu.Lock()
	infraRT := r.server.infraRuntime
	r.server.infraMu.Unlock()
	if infraRT != nil && infraRT.store != nil {
		sctx, cancel := context.WithTimeout(context.Background(), 2*time.Second)
		snap, err := infraRT.store.Snapshot(sctx)
		cancel()
		if err == nil {
			for _, n := range snap.Nodes {
				if n.Profile.IPAddress != "" || n.Profile.MACAddress != "" {
					out = append(out, radar.CorrelatedDevice{
						IP:          n.Profile.IPAddress,
						MAC:         n.Profile.MACAddress,
						Hostname:    n.Name,
						Source:      "infra",
						InfraNodeID: n.ID,
						Active:      true,
					})
				}
			}
		}
	}
	// 3. Cached FRITZ!Box hosts (read-only, 30s TTL, non-fatal).
	out = append(out, r.correlateFritzBox()...)
	return out
}

func (r *radarRuntime) correlateFritzBox() []radar.CorrelatedDevice {
	cfg := r.server.ConfigSnapshot()
	if cfg == nil || !cfg.FritzBox.Enabled {
		return nil
	}
	r.fritzMu.Lock()
	if time.Since(r.fritzCacheAt) < 30*time.Second && len(r.fritzCached) > 0 {
		cached := append([]radar.CorrelatedDevice(nil), r.fritzCached...)
		r.fritzMu.Unlock()
		return cached
	}
	r.fritzMu.Unlock()

	ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
	defer cancel()
	client, stopClient, err := desktopInfraNewFritzClient(ctx, r.server, cfg)
	if err != nil {
		return nil
	}
	defer stopClient()
	hosts, err := client.GetHostList()
	if err != nil {
		return nil
	}
	var res []radar.CorrelatedDevice
	for _, h := range hosts {
		res = append(res, radar.CorrelatedDevice{
			IP:             h.IPAddress,
			MAC:            h.MACAddress,
			Hostname:       h.Name,
			Source:         "fritzbox",
			FritzInterface: h.Interface,
			Active:         h.Active,
		})
	}
	r.fritzMu.Lock()
	r.fritzCached = res
	r.fritzCacheAt = time.Now()
	r.fritzMu.Unlock()
	return res
}

func (r *radarRuntime) beginScan(req radar.ScanRequest, _ context.Context, cancel context.CancelFunc) (*radarActiveScan, error) {
	mode := req.Mode
	if mode != radar.ScanModeDeep {
		mode = radar.ScanModeQuick
	}
	if strings.TrimSpace(req.Subnet) != "" {
		if _, _, err := radar.ValidateTargetSubnet(req.Subnet, mode, req.AllowLoopbackForTest); err != nil {
			return nil, err
		}
	}
	if mode == radar.ScanModeDeep && req.PortProfile == radar.PortProfileCustom {
		if _, err := radar.ParseCustomPorts(req.CustomPorts); err != nil {
			return nil, err
		}
	}
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.closed {
		return nil, errors.New("radar_unavailable")
	}
	if r.active != nil {
		return nil, errors.New("radar_scan_running")
	}
	scanID := strings.TrimSpace(req.ScanID)
	if scanID == "" {
		scanID = uid.New()
	}
	placeholder := &radar.ScanRun{
		ID:        scanID,
		Mode:      mode,
		Subnet:    strings.TrimSpace(req.Subnet),
		Status:    radar.StatusRunning,
		StartedAt: time.Now().UTC(),
		Progress:  radar.ScanProgress{Phase: radar.PhaseInit},
	}
	active := &radarActiveScan{run: placeholder, cancel: cancel}
	r.active = active
	r.wg.Add(1)
	return active, nil
}

func (r *radarRuntime) executeScan(ctx context.Context, req radar.ScanRequest, active *radarActiveScan) *radar.ScanRun {
	defer r.wg.Done()
	defer active.cancel()
	var prev *radar.ScanRun
	if strings.TrimSpace(req.Subnet) != "" {
		prev, _ = r.store.LatestScanForSubnet(strings.TrimSpace(req.Subnet))
	} else {
		prev, _ = r.store.LatestScan()
	}
	meta, _ := r.store.GetAllHostMeta()

	run, err := radar.RunScan(ctx, req, prev, meta, r, func(ev radar.ScanEvent) {
		r.mu.Lock()
		if active.run.ID == "" && ev.ScanID != "" {
			active.run.ID = ev.ScanID
		}
		if ev.Progress != nil {
			active.run.Progress = *ev.Progress
		}
		if ev.Host != nil {
			found := false
			for i := range active.run.Hosts {
				if active.run.Hosts[i].IP == ev.Host.IP {
					active.run.Hosts[i] = *ev.Host
					found = true
					break
				}
			}
			if !found {
				active.run.Hosts = append(active.run.Hosts, *ev.Host)
			}
		}
		if ev.Summary != nil {
			active.run.Summary = *ev.Summary
		}
		scanID := active.run.ID
		r.mu.Unlock()
		r.publishEvent(scanID, ev)
		r.publishEvent("*", ev)
	})

	if run == nil {
		now := time.Now().UTC()
		run = &radar.ScanRun{
			ID:         active.run.ID,
			Mode:       req.Mode,
			Subnet:     req.Subnet,
			Status:     radar.StatusFailed,
			StartedAt:  active.run.StartedAt,
			FinishedAt: &now,
		}
		if err != nil {
			run.Error = err.Error()
		}
		r.publishEvent(run.ID, radar.ScanEvent{Type: "error", ScanID: run.ID, Error: run.Error, Timestamp: now})
		r.publishEvent("*", radar.ScanEvent{Type: "error", ScanID: run.ID, Error: run.Error, Timestamp: now})
	} else if run.Status == radar.StatusCompleted {
		_ = r.store.SaveScan(run)
	}

	r.mu.Lock()
	if run.Status == radar.StatusCompleted {
		r.last = cloneScanRun(run)
	}
	if r.active == active {
		r.active = nil
	}
	r.mu.Unlock()
	return run
}

func (r *radarRuntime) subscribe(scanID string) (chan radar.ScanEvent, func()) {
	ch := make(chan radar.ScanEvent, 64)
	r.mu.Lock()
	if r.subscribers[scanID] == nil {
		r.subscribers[scanID] = make(map[chan radar.ScanEvent]struct{})
	}
	r.subscribers[scanID][ch] = struct{}{}
	r.mu.Unlock()
	return ch, func() {
		r.mu.Lock()
		if subs := r.subscribers[scanID]; subs != nil {
			delete(subs, ch)
			if len(subs) == 0 {
				delete(r.subscribers, scanID)
			}
		}
		r.mu.Unlock()
	}
}

func (r *radarRuntime) publishEvent(scanID string, ev radar.ScanEvent) {
	if scanID == "" {
		return
	}
	r.mu.Lock()
	subs := r.subscribers[scanID]
	targets := make([]chan radar.ScanEvent, 0, len(subs))
	for ch := range subs {
		targets = append(targets, ch)
	}
	r.mu.Unlock()
	for _, ch := range targets {
		select {
		case ch <- ev:
		default:
			// Drop oldest non-terminal frame if a slow client lags behind.
		}
	}
}

func cloneScanRun(src *radar.ScanRun) *radar.ScanRun {
	if src == nil {
		return nil
	}
	data, err := json.Marshal(src)
	if err != nil {
		c := *src
		return &c
	}
	var out radar.ScanRun
	if err := json.Unmarshal(data, &out); err != nil {
		c := *src
		return &c
	}
	return &out
}

func registerRadarRoutes(mux *http.ServeMux, s *Server) {
	mux.Handle(radarAPI+"/", requireAdmin(s, http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Header().Set("Cache-Control", "no-store")
		if !authenticateDesktopPermission(s, w, r, desktopScopeAdmin) {
			return
		}
		cfg := s.ConfigSnapshot()
		if cfg == nil || !cfg.VirtualDesktop.Enabled {
			jsonError(w, "desktop_disabled", http.StatusForbidden)
			return
		}
		if !cfg.VirtualDesktop.Radar.Enabled {
			jsonError(w, "radar_disabled", http.StatusForbidden)
			return
		}
		_, bearer := bearerCredential(r.Header.Get("Authorization"))
		if !bearer && !cfg.Auth.Enabled && !systemGuardLocalBrowser(cfg, r) {
			jsonError(w, "radar_admin_login_required", http.StatusForbidden)
			return
		}
		s.radarMu.RLock()
		rt := s.radar
		s.radarMu.RUnlock()
		if rt == nil || rt.store == nil {
			jsonError(w, "radar_unavailable", http.StatusServiceUnavailable)
			return
		}

		sub := strings.TrimPrefix(r.URL.Path, radarAPI)
		isMutation := r.Method == http.MethodPost || r.Method == http.MethodPut || r.Method == http.MethodDelete
		if isMutation && !bearer && !checkCSRFOriginWithPolicy(r, true) {
			jsonError(w, "csrf_check_failed", http.StatusForbidden)
			return
		}

		switch {
		case sub == "/monitors" || strings.HasPrefix(sub, "/monitors/"):
			if isMutation && cfg.VirtualDesktop.ReadOnly {
				jsonError(w, "desktop_readonly", http.StatusLocked)
				return
			}
			if rt.monitors == nil {
				jsonError(w, "radar_unavailable", http.StatusServiceUnavailable)
				return
			}
			rt.monitors.handle(w, r, strings.TrimPrefix(sub, "/monitors"))

		case sub == "/state" && r.Method == http.MethodGet:
			rt.handleState(w, r, cfg)

		case sub == "/scans" && r.Method == http.MethodPost:
			rt.handleStartScan(w, r, cfg)

		case strings.HasPrefix(sub, "/scans/") && strings.HasSuffix(sub, "/stream") && r.Method == http.MethodGet:
			id := strings.TrimSuffix(strings.TrimPrefix(sub, "/scans/"), "/stream")
			rt.handleStreamScan(w, r, id)

		case strings.HasPrefix(sub, "/scans/") && strings.HasSuffix(sub, "/cancel") && r.Method == http.MethodPost:
			id := strings.TrimSuffix(strings.TrimPrefix(sub, "/scans/"), "/cancel")
			rt.handleCancelScan(w, id)

		case strings.HasPrefix(sub, "/scans/") && r.Method == http.MethodGet:
			id := strings.TrimPrefix(sub, "/scans/")
			rt.handleGetScan(w, id)

		case strings.HasPrefix(sub, "/scans/") && r.Method == http.MethodDelete:
			if cfg.VirtualDesktop.ReadOnly {
				jsonError(w, "desktop_readonly", http.StatusLocked)
				return
			}
			id := strings.TrimPrefix(sub, "/scans/")
			rt.handleDeleteScan(w, id)

		case sub == "/hosts/probe" && r.Method == http.MethodPost:
			if cfg.VirtualDesktop.ReadOnly {
				jsonError(w, "desktop_readonly", http.StatusLocked)
				return
			}
			rt.handleProbeHost(w, r)

		case sub == "/hosts/ping" && r.Method == http.MethodPost:
			if cfg.VirtualDesktop.ReadOnly {
				jsonError(w, "desktop_readonly", http.StatusLocked)
				return
			}
			rt.handleLivePing(w, r)

		case sub == "/hosts/wol" && r.Method == http.MethodPost:
			if cfg.VirtualDesktop.ReadOnly {
				jsonError(w, "desktop_readonly", http.StatusLocked)
				return
			}
			rt.handleWoL(w, r)

		case sub == "/hosts/import-inventory" && r.Method == http.MethodPost:
			if cfg.VirtualDesktop.ReadOnly {
				jsonError(w, "desktop_readonly", http.StatusLocked)
				return
			}
			rt.handleImportInventory(w, r)

		case strings.HasPrefix(sub, "/hosts/") && strings.HasSuffix(sub, "/meta") && r.Method == http.MethodPut:
			if cfg.VirtualDesktop.ReadOnly {
				jsonError(w, "desktop_readonly", http.StatusLocked)
				return
			}
			key := strings.TrimSuffix(strings.TrimPrefix(sub, "/hosts/"), "/meta")
			rt.handleUpdateHostMeta(w, r, key)

		default:
			jsonError(w, "not_found", http.StatusNotFound)
		}
	})))
}

func (r *radarRuntime) handleState(w http.ResponseWriter, req *http.Request, cfg *config.Config) {
	ifaces, notice, _ := r.ListInterfaces(req.Context())
	history, _ := r.store.ListScans(30)
	r.mu.Lock()
	var active *radar.ScanRun
	if r.active != nil {
		active = cloneScanRun(r.active.run)
	}
	last := cloneScanRun(r.last)
	r.mu.Unlock()
	if last == nil {
		last, _ = r.store.LatestScan()
	}
	r.overlayHostMeta(last)
	keys := []string{}
	if r.monitors != nil {
		for _, m := range r.monitors.list() {
			keys = append(keys, m.HostKey)
		}
	}
	writeJSON(w, map[string]any{
		"monitored_hosts": keys,
		"enabled":         cfg.VirtualDesktop.Radar.Enabled,
		"agent_access":    cfg.VirtualDesktop.Radar.AgentAccess,
		"readonly":        cfg.VirtualDesktop.ReadOnly,
		"interfaces":      ifaces,
		"docker_notice":   notice,
		"active":          active,
		"last":            last,
		"history":         history,
	})
}

func (r *radarRuntime) handleStartScan(w http.ResponseWriter, req *http.Request, cfg *config.Config) {
	if cfg.VirtualDesktop.ReadOnly {
		jsonError(w, "desktop_readonly", http.StatusLocked)
		return
	}
	var scanReq radar.ScanRequest
	req = req.WithContext(withJSONBodyLimit(req.Context(), radarMaxBodyBytes))
	if err := decodeOptionalJSONRequest(w, req, &scanReq); err != nil {
		jsonError(w, "invalid_request", jsonDecodeStatus(err))
		return
	}
	if scanReq.Mode != radar.ScanModeDeep {
		scanReq.Mode = radar.ScanModeQuick
	}
	ctx, cancel, err := r.server.beginDesktopBackgroundRun(5 * time.Minute)
	if err != nil {
		writeDesktopPolicyError(w, err.Error(), "The desktop does not allow this action.")
		return
	}
	scanID := uid.New()
	scanReq.ScanID = scanID
	active, err := r.beginScan(scanReq, ctx, cancel)
	if err != nil {
		cancel()
		switch err.Error() {
		case "radar_scan_running":
			jsonError(w, "radar_scan_running", http.StatusConflict)
		case "radar_unavailable":
			jsonError(w, "radar_unavailable", http.StatusServiceUnavailable)
		default:
			jsonError(w, err.Error(), http.StatusBadRequest)
		}
		return
	}
	go r.executeScan(ctx, scanReq, active)

	w.Header().Set("Content-Type", "application/json")
	w.WriteHeader(http.StatusAccepted)
	writeJSON(w, map[string]any{
		"id":     scanID,
		"mode":   scanReq.Mode,
		"subnet": scanReq.Subnet,
		"status": radar.StatusRunning,
	})
}

func (r *radarRuntime) handleGetScan(w http.ResponseWriter, id string) {
	run, err := r.GetScan(id)
	if err != nil {
		jsonError(w, "radar_error", http.StatusInternalServerError)
		return
	}
	if run == nil {
		jsonError(w, "not_found", http.StatusNotFound)
		return
	}
	writeJSON(w, run)
}

func (r *radarRuntime) handleCancelScan(w http.ResponseWriter, id string) {
	r.mu.Lock()
	active := r.active
	if active == nil || (id != "" && id != "active" && active.run.ID != id) {
		r.mu.Unlock()
		w.WriteHeader(http.StatusNoContent)
		return
	}
	active.run.Status = radar.StatusCancelling
	cancel := active.cancel
	r.mu.Unlock()
	cancel()
	w.WriteHeader(http.StatusNoContent)
}

func (r *radarRuntime) handleDeleteScan(w http.ResponseWriter, id string) {
	deleted, err := r.store.DeleteScan(id)
	if err != nil {
		jsonError(w, "radar_error", http.StatusInternalServerError)
		return
	}
	if !deleted {
		jsonError(w, "not_found", http.StatusNotFound)
		return
	}
	r.mu.Lock()
	if r.last != nil && r.last.ID == id {
		r.last, _ = r.store.LatestScan()
	}
	r.mu.Unlock()
	w.WriteHeader(http.StatusNoContent)
}

func (r *radarRuntime) handleStreamScan(w http.ResponseWriter, req *http.Request, id string) {
	flusher, ok := w.(http.Flusher)
	if !ok {
		jsonError(w, "streaming_unsupported", http.StatusInternalServerError)
		return
	}
	w.Header().Set("Content-Type", "text/event-stream")
	w.Header().Set("Cache-Control", "no-store")
	w.Header().Set("X-Accel-Buffering", "no")

	// Subscribe to wildcard or specific scan id.
	key := id
	if key == "" || key == "active" {
		key = "*"
	}
	ch, unsub := r.subscribe(key)
	defer unsub()

	sendFrame := func(evName string, payload any) bool {
		b, err := json.Marshal(payload)
		if err != nil {
			return true
		}
		if _, err := fmt.Fprintf(w, "event: %s\ndata: %s\n\n", evName, b); err != nil {
			return false
		}
		flusher.Flush()
		return true
	}

	// Send initial snapshot if matching active or stored scan.
	if run, err := r.GetScan(id); err == nil && run != nil {
		if !sendFrame("snapshot", run) {
			return
		}
		if run.Status == radar.StatusCompleted || run.Status == radar.StatusCancelled || run.Status == radar.StatusFailed {
			return
		}
	}

	ticker := time.NewTicker(15 * time.Second)
	defer ticker.Stop()
	for {
		select {
		case <-req.Context().Done():
			return
		case ev := <-ch:
			if !sendFrame(ev.Type, ev) {
				return
			}
			if ev.Type == "completed" || ev.Type == "cancelled" || ev.Type == "error" {
				return
			}
		case <-ticker.C:
			cfg := r.server.ConfigSnapshot()
			if cfg == nil || !cfg.VirtualDesktop.Enabled || !cfg.VirtualDesktop.Radar.Enabled {
				return
			}
			if _, err := fmt.Fprintf(w, ": keepalive\n\n"); err != nil {
				return
			}
			flusher.Flush()
		}
	}
}

func (r *radarRuntime) handleProbeHost(w http.ResponseWriter, req *http.Request) {
	var body struct {
		Host        string             `json:"host"`
		PortProfile radar.PortProfile  `json:"port_profile,omitempty"`
		CustomPorts string             `json:"custom_ports,omitempty"`
		Speed       radar.SpeedProfile `json:"speed,omitempty"`
		EnableSNMP  bool               `json:"enable_snmp,omitempty"`
	}
	req = req.WithContext(withJSONBodyLimit(req.Context(), radarMaxBodyBytes))
	if err := decodeJSONRequest(w, req, &body); err != nil {
		jsonError(w, "invalid_request", jsonDecodeStatus(err))
		return
	}
	host, err := r.ProbeHost(req.Context(), body.Host, radar.HostProbeOptions{
		PortProfile: body.PortProfile,
		CustomPorts: body.CustomPorts,
		Speed:       body.Speed,
		EnableSNMP:  body.EnableSNMP,
	})
	if err != nil {
		if err.Error() == "probe_busy" {
			jsonError(w, "radar_probe_busy", http.StatusTooManyRequests)
			return
		}
		jsonError(w, err.Error(), http.StatusBadRequest)
		return
	}
	writeJSON(w, host)
}

func (r *radarRuntime) handleLivePing(w http.ResponseWriter, req *http.Request) {
	var body struct {
		Host  string `json:"host"`
		Count int    `json:"count"`
	}
	req = req.WithContext(withJSONBodyLimit(req.Context(), radarMaxBodyBytes))
	if err := decodeJSONRequest(w, req, &body); err != nil {
		jsonError(w, "invalid_request", jsonDecodeStatus(err))
		return
	}
	report, err := radar.LivePing(req.Context(), body.Host, body.Count, false)
	if err != nil {
		jsonError(w, err.Error(), http.StatusBadRequest)
		return
	}
	writeJSON(w, report)
}

func (r *radarRuntime) handleWoL(w http.ResponseWriter, req *http.Request) {
	var body struct {
		MAC         string `json:"mac"`
		BroadcastIP string `json:"broadcast_ip,omitempty"`
	}
	req = req.WithContext(withJSONBodyLimit(req.Context(), radarMaxBodyBytes))
	if err := decodeJSONRequest(w, req, &body); err != nil {
		jsonError(w, "invalid_request", jsonDecodeStatus(err))
		return
	}
	bcast := strings.TrimSpace(body.BroadcastIP)
	if bcast != "" && bcast != "255.255.255.255" {
		if _, err := radar.ValidateTargetHost(bcast, false); err != nil {
			jsonError(w, "invalid_broadcast_ip", http.StatusBadRequest)
			return
		}
	}
	if err := tools.SendWakeOnLAN(body.MAC, bcast); err != nil {
		jsonError(w, "wol_failed", http.StatusBadRequest)
		return
	}
	writeJSON(w, map[string]string{"status": "sent"})
}

func (r *radarRuntime) handleUpdateHostMeta(w http.ResponseWriter, req *http.Request, hostKey string) {
	var body struct {
		MAC         string `json:"mac"`
		IP          string `json:"ip"`
		CustomLabel string `json:"custom_label"`
		Notes       string `json:"notes"`
		Trusted     bool   `json:"trusted"`
	}
	req = req.WithContext(withJSONBodyLimit(req.Context(), radarMaxBodyBytes))
	if err := decodeJSONRequest(w, req, &body); err != nil {
		jsonError(w, "invalid_request", jsonDecodeStatus(err))
		return
	}
	meta, err := r.store.UpsertHostMeta(hostKey, body.MAC, body.IP, body.CustomLabel, body.Notes, body.Trusted)
	if err != nil {
		jsonError(w, err.Error(), http.StatusBadRequest)
		return
	}
	// Reflect metadata update in in-memory latest scan snapshot (including clearing label).
	r.mu.Lock()
	if r.last != nil {
		radar.ApplyHostMetaToRun(r.last, map[string]radar.HostMeta{meta.HostKey: *meta})
	}
	r.mu.Unlock()
	writeJSON(w, meta)
}

func (r *radarRuntime) handleImportInventory(w http.ResponseWriter, req *http.Request) {
	if r.server.InventoryDB == nil {
		jsonError(w, "inventory_unavailable", http.StatusServiceUnavailable)
		return
	}
	var body struct {
		Name        string `json:"name"`
		IP          string `json:"ip"`
		MAC         string `json:"mac"`
		Category    string `json:"category"`
		Description string `json:"description"`
	}
	req = req.WithContext(withJSONBodyLimit(req.Context(), radarMaxBodyBytes))
	if err := decodeJSONRequest(w, req, &body); err != nil {
		jsonError(w, "invalid_request", jsonDecodeStatus(err))
		return
	}
	if _, err := radar.ValidateTargetHost(body.IP, false); err != nil {
		jsonError(w, "invalid_host", http.StatusBadRequest)
		return
	}
	name := strings.TrimSpace(body.Name)
	if name == "" {
		name = body.IP
	}
	devType := strings.TrimSpace(body.Category)
	if devType == "" {
		devType = "device"
	}
	// Always unverified discovery: protocol=none, never replaces authenticated entries.
	rec := inventory.DeviceRecord{
		Name:        name,
		Type:        devType,
		Protocol:    inventory.ProtocolNone,
		IPAddress:   strings.TrimSpace(body.IP),
		Port:        0,
		MACAddress:  strings.TrimSpace(body.MAC),
		Description: strings.TrimSpace(body.Description),
		Tags:        []string{"radar"},
	}
	created, updated, err := inventory.UpsertDeviceByName(r.server.InventoryDB, rec, true)
	if err != nil {
		jsonError(w, "inventory_import_failed", http.StatusInternalServerError)
		return
	}
	writeJSON(w, map[string]any{"status": "ok", "created": created, "updated": updated, "name": name})
}
