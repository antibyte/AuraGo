package server

import (
	"context"
	"errors"
	"net/http"
	"slices"
	"strconv"
	"strings"
	"time"

	"aurago/internal/flows"
	"aurago/internal/radar"
	"aurago/internal/tools"
)

type radarMonitorInput struct {
	radar.MonitorSettings
	HostKey  string `json:"host_key"`
	ScanID   string `json:"scan_id"`
	Revision int64  `json:"revision"`
}

type radarMonitorOptions struct {
	Channels []string           `json:"channels"`
	Flows    []flows.RadarEntry `json:"flows"`
}

func (w *radarMonitors) options(ctx context.Context) radarMonitorOptions {
	s := w.rt.server
	cfg := s.ConfigSnapshot()
	logger := w.rt.monitorLogger()
	out := radarMonitorOptions{
		Channels: tools.AvailableNotificationChannels(cfg, personAlertDiscordSender(cfg, logger), personAlertTelnyxSender(ctx, cfg, logger)),
		Flows:    []flows.RadarEntry{},
	}
	if s.automaticFlowRunsAllowed() == nil {
		if entries, err := s.Flows.RadarEntries(ctx); err == nil {
			out.Flows = entries
		}
	}
	return out
}

func (o radarMonitorOptions) valid(settings radar.MonitorSettings, key string, old radar.MonitorSettings) bool {
	valid := func(a, previous radar.MonitorActions, event string) bool {
		for _, c := range a.Channels {
			if !slices.Contains(o.Channels, c) && !slices.Contains(previous.Channels, c) {
				return false
			}
		}
		f := a.Flow
		if f == nil || (previous.Flow != nil && *previous.Flow == *f) {
			return true
		}
		return slices.ContainsFunc(o.Flows, func(entry flows.RadarEntry) bool { return entry.Matches(f.FlowID, f.NodeID, f.Kind, event, key) })
	}
	return valid(settings.Down, old.Down, "radar_down") && valid(settings.Recovery, old.Recovery, "radar_recovered")
}

func (w *radarMonitors) fromScan(in radarMonitorInput) (radar.Monitor, bool) {
	var scan *radar.ScanRun
	var err error
	if in.ScanID != "" {
		scan, err = w.rt.GetScan(in.ScanID)
	} else {
		scan, err = w.rt.LatestScan()
	}
	if err == nil && scan != nil && in.HostKey != "" {
		for _, h := range scan.Hosts {
			if h.HostKey != in.HostKey {
				continue
			}
			m, err := radar.NewMonitor(h, in.MonitorSettings, time.Now().UTC())
			return m, err == nil && m.HostKey == in.HostKey
		}
	}
	return radar.Monitor{}, false
}

func (w *radarMonitors) handle(rw http.ResponseWriter, r *http.Request, path string) {
	id, sub, _ := strings.Cut(strings.TrimPrefix(path, "/"), "/")
	if r.Method == http.MethodGet {
		switch {
		case path == "":
			writeJSON(rw, map[string]any{"monitors": w.list()})
		case path == "/options":
			writeJSON(rw, w.options(r.Context()))
		case id != "" && sub == "events":
			w.mu.Lock()
			_, ok := w.items[id]
			w.mu.Unlock()
			if !ok {
				jsonError(rw, "not_found", 404)
				return
			}
			var before int64
			if value := r.URL.Query().Get("before"); value != "" {
				n, err := strconv.ParseInt(value, 10, 64)
				if err != nil || n < 1 {
					jsonError(rw, "invalid_request", 400)
					return
				}
				before = n
			}
			items, err := w.rt.store.MonitorHistory(id, before)
			if err != nil {
				jsonError(rw, "radar_error", 500)
				return
			}
			w.updateRuns(r.Context(), items, false)
			writeJSON(rw, map[string]any{"events": items})
		default:
			jsonError(rw, "not_found", 404)
		}
		return
	}
	create := r.Method == http.MethodPost && path == ""
	remove := r.Method == http.MethodDelete
	if !create && ((r.Method != http.MethodPut && !remove) || id == "" || sub != "") {
		jsonError(rw, "not_found", 404)
		return
	}
	in := radarMonitorInput{}
	var m radar.Monitor
	var options radarMonitorOptions
	if remove {
		in.Revision, _ = strconv.ParseInt(r.URL.Query().Get("revision"), 10, 64)
	} else {
		if create {
			in.DelaySeconds = 60
		}
		r.Body = http.MaxBytesReader(rw, r.Body, 32<<10)
		if err := decodeJSONRequest(rw, r, &in); err != nil {
			jsonError(rw, "invalid_request", jsonDecodeStatus(err))
			return
		}
		if !in.Valid() {
			jsonError(rw, "invalid_request", 400)
			return
		}
		if create {
			var ok bool
			m, ok = w.fromScan(in)
			if !ok || in.Revision != 0 {
				jsonError(rw, "invalid_host", 400)
				return
			}
			id = m.ID
		}
		options = w.options(r.Context())
	}
	result, code, problem := w.change(id, m, in, options, create, remove)
	if problem != "" {
		jsonError(rw, problem, code)
		return
	}
	writeJSON(rw, result)
}

// Keep response I/O outside the scheduler lock, even on a slow client.
func (w *radarMonitors) change(id string, m radar.Monitor, in radarMonitorInput, options radarMonitorOptions, create, remove bool) (any, int, string) {
	w.mu.Lock()
	defer w.mu.Unlock()
	if !w.allowed() {
		return nil, 503, "radar_unavailable"
	}
	var old radar.MonitorSettings
	if !create {
		var ok bool
		m, ok = w.items[id]
		if !ok {
			return nil, 404, "not_found"
		}
		if m.Revision != in.Revision {
			return nil, 409, "monitor_conflict"
		}
		old = m.MonitorSettings
	}
	var err error
	if remove {
		err = w.rt.store.DeleteMonitor(id, in.Revision)
	} else {
		if !options.valid(in.MonitorSettings, m.HostKey, old) {
			return nil, 400, "monitor_unavailable"
		}
		if !create {
			m.Configure(in.MonitorSettings, time.Now().UTC())
			m.Checked = time.Time{}
		}
		err = w.rt.store.SaveMonitor(m, in.Revision, nil)
	}
	if errors.Is(err, radar.ErrMonitorConflict) {
		return nil, 409, "monitor_conflict"
	}
	if err != nil {
		return nil, 500, "radar_error"
	}
	if remove {
		delete(w.items, id)
		return map[string]bool{"deleted": true}, 200, ""
	}
	w.items[id] = m
	w.signal()
	return m, 200, ""
}
