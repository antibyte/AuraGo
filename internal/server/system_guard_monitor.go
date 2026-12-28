package server

import (
	"context"
	"encoding/json"
	"errors"
	"io"
	"maps"
	"net/http"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"time"

	"aurago/internal/config"
	"aurago/internal/desktop"
	"aurago/internal/i18n"
	"aurago/internal/systemguard"
	"aurago/internal/uid"
)

const guardStateLimit = 4 << 20

func readGuardFile(path string, limit int64) ([]byte, error) {
	info, err := os.Lstat(path)
	if err != nil {
		return nil, err
	}
	if !info.Mode().IsRegular() || info.Size() > limit {
		return nil, os.ErrInvalid
	}
	f, err := os.Open(path)
	if err != nil {
		return nil, err
	}
	defer f.Close()
	opened, err := f.Stat()
	if err != nil || !os.SameFile(info, opened) || !opened.Mode().IsRegular() {
		return nil, os.ErrInvalid
	}
	data, err := io.ReadAll(io.LimitReader(f, limit+1))
	if err != nil {
		return nil, err
	}
	if int64(len(data)) != info.Size() {
		return nil, os.ErrInvalid
	}
	return data, nil
}

func (r *systemGuardRuntime) load(dir string) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if dir == "" || r.wake != nil {
		return
	}
	r.wake = make(chan struct{}, 1)
	r.path = filepath.Join(dir, "systemguard.json")
	var state systemguard.State
	b, err := readGuardFile(r.path, guardStateLimit)
	if err == nil {
		if json.Unmarshal(b, &state) != nil || state.Version != 1 || state.Reference == nil {
			return
		}
	} else if !os.IsNotExist(err) {
		return
	} else {
		state.Version = 1
		state.Reference = map[string][]systemguard.Reference{}
	}
	if state.Checks == nil {
		state.Checks = map[string]string{}
	}
	r.watch = &state
}

// Called with the runtime lock under the Desktop publication grant.
func (r *systemGuardRuntime) save(next systemguard.State) error {
	data, err := json.Marshal(next)
	if err == nil && len(data) > guardStateLimit {
		err = errors.New("systemguard state too large")
	}
	if err == nil {
		err = config.WriteFileAtomic(r.path, data, 0600)
	}
	r.writeFailed = err != nil
	if err == nil {
		r.watch = &next
	}
	return err
}

func (r *systemGuardRuntime) signal() {
	r.mu.Lock()
	defer r.mu.Unlock()
	select {
	case r.wake <- struct{}{}:
	default:
	}
}

func (s *Server) updateSystemGuard(w http.ResponseWriter, req *http.Request, path string) {
	if req.ContentLength != 0 {
		jsonError(w, "systemguard_empty_request", 400)
		return
	}
	ctx, cancel, err := s.beginDesktopRun(req.Context())
	if err != nil {
		writeDesktopPolicyError(w, err.Error(), "The desktop does not allow this action.")
		return
	}
	defer cancel()
	cfg := s.ConfigSnapshot()
	if cfg == nil || !cfg.VirtualDesktop.Enabled {
		jsonError(w, "desktop_disabled", 403)
		return
	}
	op, id, _ := strings.Cut(strings.TrimPrefix(path, "/monitor/"), "/")
	r := &s.systemGuard
	status := http.StatusConflict
	err = publishDesktopResult(ctx, func() error {
		r.mu.Lock()
		defer r.mu.Unlock()
		if r.watch == nil || r.path != filepath.Join(cfg.Directories.DataDir, "systemguard.json") {
			status = 503
			return errors.New("unavailable")
		}
		next := *r.watch
		switch op {
		case "enable", "disable":
			if id != "" {
				status = 400
				return errors.New("invalid request")
			}
			next.Enabled = op == "enable"
			if next.Enabled == r.watch.Enabled {
				return nil
			}
		case "radar-on", "radar-off":
			if id != "" {
				status = 400
				return errors.New("invalid request")
			}
			if r.active != nil {
				return errors.New("busy")
			}
			next.Radar = op == "radar-on"
			if next.Radar && !cfg.VirtualDesktop.Radar.Enabled {
				status = 403
				return errors.New("radar disabled")
			}
			if !next.Radar {
				next.Checks = maps.Clone(next.Checks)
				delete(next.Checks, "radar")
				next.Alerts = slices.DeleteFunc(slices.Clone(next.Alerts), func(a systemguard.Alert) bool { return a.Source == "radar" })
			}
		case "week", "accept", "reopen":
			if !next.Enabled || r.active != nil {
				return errors.New("busy")
			}
			index := slices.IndexFunc(next.Alerts, func(a systemguard.Alert) bool { return a.ID == id && a.Resolved == nil })
			if index < 0 {
				status = 404
				return errors.New("unknown finding")
			}
			next.Alerts = slices.Clone(next.Alerts)
			alert := &next.Alerts[index]
			alert.Accepted = op != "reopen"
			alert.Until = nil
			if op == "week" {
				until := time.Now().UTC().Add(7 * 24 * time.Hour)
				alert.Until = &until
			}
		default:
			status = 400
			return errors.New("invalid request")
		}
		if err := r.save(next); err != nil {
			status = 503
			return err
		}
		if !next.Enabled && r.active != nil && r.active.Automatic {
			r.active.Phase = "cancelling"
			r.active.cancel()
		}
		return nil
	})
	if err != nil {
		jsonError(w, "systemguard_monitor_update_failed", status)
		return
	}
	if op == "enable" || op == "disable" {
		r.signal()
	}
	w.WriteHeader(http.StatusNoContent)
}

func (s *Server) monitorSystemGuard(parent context.Context) func() {
	ctx, cancel := context.WithCancel(parent)
	done := make(chan struct{})
	go func() {
		defer close(done)
		r := &s.systemGuard
		ticker := time.NewTicker(30 * time.Second)
		defer ticker.Stop()
		startup, changed := true, true
		var retryAfter time.Time
		for ctx.Err() == nil {
			cfg := s.ConfigSnapshot()
			r.mu.Lock()
			watch, busy := r.watch, r.active != nil
			r.mu.Unlock()
			now := time.Now().UTC()
			if cfg == nil || !cfg.VirtualDesktop.Enabled || cfg.VirtualDesktop.ReadOnly || watch == nil || !watch.Enabled {
				startup = true
			} else if !busy && now.After(retryAfter) {
				kind := systemGuardDue(watch.Monitor, now, startup, changed)
				if kind != "" {
					if s.runScheduledSystemGuard(ctx, watch, kind) {
						startup, changed = false, false
						r.mu.Lock()
						if r.watch.LastHealth.Before(now) {
							// Back off on cancellation, timeout or failed storage only.
							retryAfter = time.Now().Add(5 * time.Minute)
						}
						r.mu.Unlock()
					}
				}
			}
			select {
			case <-ctx.Done():
				return
			case <-ticker.C:
			case <-r.wake:
				changed = true
				retryAfter = time.Time{}
			}
		}
	}()
	return func() { cancel(); <-done }
}

func systemGuardDue(w systemguard.Monitor, now time.Time, startup, changed bool) string {
	switch {
	case now.Sub(w.LastFull) >= 24*time.Hour && now.Sub(w.FullAttempt) >= 24*time.Hour:
		return "full"
	case startup:
		return "startup"
	case now.Sub(w.LastNetwork) >= 30*time.Minute:
		return "network"
	case changed || now.Sub(w.LastHealth) >= 5*time.Minute:
		return "health"
	}
	return ""
}

func (s *Server) runScheduledSystemGuard(parent context.Context, watch *systemguard.State, kind string) bool {
	ctx, cancel, err := s.beginBackgroundOperation(parent, desktopWrite, 100*time.Second)
	if err != nil {
		return false
	}
	defer cancel()
	cfg, client := s.chatRuntimeSnapshot()
	if cfg == nil || !cfg.VirtualDesktop.Enabled || cfg.VirtualDesktop.ReadOnly {
		return false
	}
	scan := &systemGuardScan{ID: uid.New(), StartedAt: time.Now().UTC(), Phase: "checking", Automatic: true, Kind: kind, cancel: cancel}
	r := &s.systemGuard
	err = publishDesktopResult(ctx, func() error {
		r.mu.Lock()
		defer r.mu.Unlock()
		if r.active != nil || r.watch != watch || !watch.Enabled || r.path != filepath.Join(cfg.Directories.DataDir, "systemguard.json") {
			return context.Canceled
		}
		if kind == "full" {
			// Reserve the daily attempt before a potentially billable review, even across a crash.
			next := *watch
			next.FullAttempt = scan.StartedAt
			if err := r.save(next); err != nil {
				return err
			}
		}
		r.active = scan
		r.outcome = nil
		return nil
	})
	if err != nil {
		return false
	}
	s.runSystemGuardScan(ctx, cfg, client, scan)
	return true
}

func (r *systemGuardRuntime) apply(watch *systemguard.State, scan *systemGuardScan, report systemguard.Report, refs map[string][]systemguard.Reference, now time.Time) (int, bool) {
	if watch == nil || r.watch != watch || !watch.Enabled {
		return 0, false
	}
	next := *watch
	next.Reference = maps.Clone(watch.Reference)
	next.Checks = maps.Clone(watch.Checks)
	next.LastHealth = now
	if scan.Kind != "health" {
		next.LastNetwork = now
	}
	if scan.Kind == "full" {
		next.LastFull = now
	}
	count, critical := next.Apply(report, refs, now)
	if scan.Kind == "full" && watch.WeeklyDue(scan.StartedAt) {
		next.Summarize(now)
	}
	if err := r.save(next); err != nil {
		return 0, false
	}
	return count, critical
}

func (s *Server) notifySystemGuard(ctx context.Context, count int, critical bool) {
	cfg := s.ConfigSnapshot()
	if count == 0 || ctx.Err() != nil || cfg == nil || !cfg.VirtualDesktop.Enabled || cfg.VirtualDesktop.ReadOnly {
		return
	}
	kind := "warning"
	if critical {
		kind = "error"
	}
	broadcastDesktopEvent(s, s.currentDesktopHub(), desktop.Event{Type: "notification", CreatedAt: time.Now().UTC(), Payload: map[string]any{
		"appId": "systemguard", "type": kind, "title": "SystemGuard",
		"message": i18n.T(cfg.Server.UILanguage, "systemguard.notification", map[string]any{"count": count}),
	}})
}
