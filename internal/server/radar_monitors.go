package server

import (
	"context"
	"log/slog"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"time"

	"aurago/internal/radar"
)

// One scheduler per server, independent of scans, per-window polling and SSE.
type radarMonitors struct {
	rt        *radarRuntime
	ctx       context.Context
	cancel    context.CancelFunc
	wg        sync.WaitGroup
	mu        sync.Mutex
	items     map[string]radar.Monitor
	busy      map[string]bool
	wake      chan struct{}
	actions   chan struct{}
	agents    chan struct{}
	probe     func(context.Context, radar.Monitor, []radar.NeighborEntry, string) (string, radar.MonitorSignal)
	neighbors func(context.Context) []radar.NeighborEntry
	deliver   func(context.Context, radar.Monitor, radar.MonitorEvent, string) radar.MonitorResult
}

func (r *radarRuntime) monitorLogger() *slog.Logger {
	if r.server.Logger != nil {
		return r.server.Logger
	}
	return slog.Default()
}

func newRadarMonitors(rt *radarRuntime) *radarMonitors {
	list, err := rt.store.Monitors()
	if err == nil {
		err = rt.store.RecoverMonitorActions()
	}
	if err != nil {
		rt.monitorLogger().Warn("Cannot restore Radar monitors", "error", err)
		return nil
	}
	parent := rt.server.integrationCtx
	if parent == nil {
		parent = context.Background()
	}
	ctx, cancel := context.WithCancel(parent)
	w := &radarMonitors{
		rt: rt, ctx: ctx, cancel: cancel, items: make(map[string]radar.Monitor), busy: map[string]bool{},
		wake: make(chan struct{}, 1), actions: make(chan struct{}, 4), agents: make(chan struct{}, 1),
		probe: radar.CheckMonitor, neighbors: radar.ReadNeighbors,
	}
	w.deliver = w.dispatch
	for _, m := range list {
		if m.Status == "pending" {
			// A restart is a gap in observation, not proof of continuous loss.
			m.Status = "unknown"
			m.FirstMiss = time.Time{}
		}
		m.Checked = time.Time{}
		w.items[m.ID] = m
	}
	w.wg.Add(1)
	go w.schedule()
	if rt.server.Flows != nil {
		w.wg.Add(1)
		go w.followRuns()
	}
	for i := 0; i < 4; i++ {
		w.wg.Add(1)
		go w.consume(false, w.actions)
	}
	w.wg.Add(1)
	go w.consume(true, w.agents)
	if len(list) > 0 {
		w.signal()
		w.notify()
	}
	return w
}

func (w *radarMonitors) stop() { w.cancel(); w.wg.Wait() }

func (w *radarMonitors) allowed() bool {
	cfg := w.rt.server.ConfigSnapshot()
	if cfg == nil || !cfg.VirtualDesktop.Enabled || !cfg.VirtualDesktop.Radar.Enabled || cfg.VirtualDesktop.ReadOnly {
		return false
	}
	dir, err := filepath.Abs(cfg.Directories.DataDir)
	return err == nil && dir == w.rt.dataDir && w.ctx.Err() == nil
}

func (w *radarMonitors) signal() {
	select {
	case w.wake <- struct{}{}:
	default:
	}
}
func (w *radarMonitors) notify() {
	select {
	case w.agents <- struct{}{}:
	default:
	}
	for i := 0; i < cap(w.actions); i++ {
		select {
		case w.actions <- struct{}{}:
		default:
			return
		}
	}
}

func (w *radarMonitors) schedule() {
	defer w.wg.Done()
	tick := time.NewTicker(time.Second)
	defer tick.Stop()
	var neighbors []radar.NeighborEntry
	var readAt time.Time
	for {
		select {
		case <-w.ctx.Done():
			return
		case <-w.wake:
		case <-tick.C:
		}
		now := time.Now().UTC()
		w.mu.Lock()
		if len(w.items) == 0 {
			w.mu.Unlock()
			continue
		}
		if !w.allowed() {
			for id, m := range w.items {
				if !m.Paused && m.Status != "unknown" {
					m.Observe(now, radar.ProbeUnknown)
					w.items[id] = m
				}
			}
			w.mu.Unlock()
			continue
		}
		var batch []radar.Monitor
		for id, m := range w.items {
			if !m.Paused && !w.busy[id] && !now.Before(m.NextCheck()) {
				batch = append(batch, m)
			}
		}
		slices.SortFunc(batch, func(a, b radar.Monitor) int { return a.Checked.Compare(b.Checked) })
		batch = batch[:min(len(batch), max(0, 6-len(w.busy)))]
		for _, m := range batch {
			w.busy[m.ID] = true
		}
		w.mu.Unlock()
		if len(batch) == 0 {
			continue
		}
		if now.Sub(readAt) >= radar.MonitorInterval && slices.ContainsFunc(batch, func(m radar.Monitor) bool { return m.MAC != "" }) {
			neighbors = w.neighbors(w.ctx)
			readAt = now
		}
		for _, m := range batch {
			w.wg.Add(1)
			go w.check(m, neighbors)
		}
	}
}

func (w *radarMonitors) check(m radar.Monitor, neighbors []radar.NeighborEntry) {
	defer w.wg.Done()
	defer func() { w.mu.Lock(); delete(w.busy, m.ID); w.mu.Unlock() }()
	if !w.allowed() {
		return
	}
	ctx, cancel := context.WithTimeout(w.ctx, 8*time.Second)
	defer cancel()
	var scanned string
	if m.MAC != "" {
		w.rt.mu.Lock()
		if run := w.rt.last; run != nil {
			for _, h := range run.Hosts {
				if h.HostKey == m.HostKey && h.Reachable && h.DiffStatus != radar.DiffOffline {
					scanned = h.IP
					break
				}
			}
		}
		w.rt.mu.Unlock()
	}
	ip, sig := w.probe(ctx, m, neighbors, scanned)
	if ctx.Err() != nil {
		sig = radar.ProbeUnknown
	}
	w.observe(m.ID, m.Revision, ip, sig, time.Now().UTC())
}

func (w *radarMonitors) observe(id string, rev int64, ip string, sig radar.MonitorSignal, now time.Time) {
	w.mu.Lock()
	defer w.mu.Unlock()
	m, ok := w.items[id]
	if !ok || rev != m.Revision || m.Paused || !w.allowed() {
		return
	}
	old := m
	if sig == radar.ProbeOnline {
		m.IP = ip
	}
	event := m.Observe(now, sig)
	if event != nil || old.Status != m.Status || old.IP != m.IP || old.Checked.IsZero() {
		if err := w.rt.store.SaveMonitor(m, rev, event); err != nil {
			w.rt.monitorLogger().Error("Radar observation failed", "error", err)
			return
		}
	}
	w.items[id] = m
	if event != nil {
		w.notify()
	}
}

// The bounded consumers are independent of the probe loop. A slow agent must
// never block other actions or the detection of recovery.
func (w *radarMonitors) consume(agent bool, wake <-chan struct{}) {
	defer w.wg.Done()
	for {
		select {
		case <-w.ctx.Done():
			return
		case <-wake:
		}
		for w.ctx.Err() == nil {
			e, target, err := w.rt.store.ClaimMonitorAction(agent)
			if err != nil {
				w.rt.monitorLogger().Error("Cannot claim Radar action", "error", err)
				break
			}
			if target == "" {
				break
			}
			w.mu.Lock()
			m, found := w.items[e.MonitorID]
			w.mu.Unlock()
			result := radar.MonitorResult{Target: target, State: "skipped", Reason: "changed"}
			// Confirmed transitions survive a fast recovery. Reminders only
			// apply to a freshly observed, still-open outage.
			current := e.Kind != "reminder" || (m.OutageID == e.OutageID && m.Status == "offline" && !m.Checked.IsZero())
			if found && m.Revision == e.Revision && !m.Paused && w.allowed() && current {
				timeout := 45 * time.Second
				if agent {
					timeout = 5 * time.Minute
				}
				ctx, cancel := context.WithTimeout(w.ctx, timeout)
				result = w.deliver(ctx, m, e, target)
				cancel()
			}
			if err := w.rt.store.CompleteMonitorAction(e.ID, result); err != nil {
				w.rt.monitorLogger().Error("Cannot record Radar action", "error", err)
			}
		}
	}
}

func (w *radarMonitors) list() []radar.Monitor {
	w.mu.Lock()
	defer w.mu.Unlock()
	items := make([]radar.Monitor, 0, len(w.items))
	for _, m := range w.items {
		items = append(items, m)
	}
	slices.SortFunc(items, func(a, b radar.Monitor) int { return strings.Compare(a.HostKey, b.HostKey) })
	return items
}
