package flows

import (
	"context"
	"time"
)

// RadarEntry describes an eligible published entry point without exposing a
// graph or any of its configured parameters to the Radar client.
type RadarEntry struct {
	FlowID   string `json:"flow_id"`
	Name     string `json:"name"`
	NodeID   string `json:"node_id"`
	Label    string `json:"label"`
	Kind     string `json:"kind"`
	Event    string `json:"event,omitempty"`
	Resource string `json:"resource,omitempty"`
	interval time.Duration
}

func radarEntries(rec *FlowRecord) []RadarEntry {
	if rec.Live == nil || rec.MissionID == "" {
		return nil
	}
	var entries []RadarEntry
	for i := range rec.Live.Nodes {
		n := &rec.Live.Nodes[i]
		// Durable graphs require a real manual invocation.
		if n.Type == durableApprovalType || n.Type == durableWaitType {
			return nil
		}
		if n.Settings.Disabled {
			continue
		}
		entry := RadarEntry{FlowID: rec.ID, Name: rec.Live.Name, NodeID: n.ID, Label: n.Label}
		if entry.Name == "" {
			entry.Name = rec.Name
		}
		if entry.Label == "" {
			entry.Label = n.Key
		}
		switch n.Type {
		case TypeTriggerManual:
			entry.Kind = "manual"
		case TypeTriggerAppEvent:
			event := textParam(n.Params, "event")
			if event != "radar_down" && event != "radar_recovered" {
				continue
			}
			seconds, _, err := minIntervalSeconds(n.Params)
			if err != nil {
				continue
			}
			entry.Kind = "radar"
			entry.Event = event
			entry.Resource = textParam(n.Params, "resource")
			entry.interval = time.Duration(seconds) * time.Second
		default:
			continue
		}
		entries = append(entries, entry)
	}
	return entries
}

// RadarEntries deliberately excludes drafts, disabled missions and unrelated triggers.
func (s *Service) RadarEntries(ctx context.Context) ([]RadarEntry, error) {
	recs, err := s.store.ListFlows(ctx, KindFlow)
	if err != nil {
		return nil, err
	}
	out := []RadarEntry{}
	for _, rec := range recs {
		if rec.Live != nil && s.bridge.FlowMissionEnabled(rec.MissionID) {
			out = append(out, radarEntries(rec)...)
		}
	}
	return out, nil
}

func (e RadarEntry) Matches(flow, node, kind, event, resource string) bool {
	return e.FlowID == flow && e.NodeID == node && e.Kind == kind &&
		(kind == "manual" || (e.Event == event && (e.Resource == "" || e.Resource == resource)))
}

// StartRadar starts only the validated node in the exact live revision we inspected.
// Never fan out a monitor to general device events. Passing nil to startLive
// preserves a manual trigger's own configured data, unlike normalizing "".
// The run keeps data and reads it in the background: pass a new map for every
// start and do not change it afterwards.
func (s *Service) StartRadar(ctx context.Context, flow, node, kind string, data map[string]any, reserve func(time.Duration) bool) (StartResult, error) {
	if err := s.automaticRunsAllowed(); err != nil {
		return StartResult{}, err
	}
	rec, err := s.requireFlow(ctx, flow)
	if err != nil {
		return StartResult{}, err
	}
	if rec.Live == nil {
		return StartResult{}, ErrNotPublished
	}
	if !s.bridge.FlowMissionEnabled(rec.MissionID) {
		return StartResult{}, s.notEnabledReason(rec.MissionID)
	}
	event, _ := data["event"].(string)
	resource, _ := data["resource_id"].(string)
	for _, entry := range radarEntries(rec) {
		if !entry.Matches(flow, node, kind, event, resource) {
			continue
		}
		if entry.interval > 0 && (reserve == nil || !reserve(entry.interval)) {
			return StartResult{Status: StartSkipped}, nil
		}
		trigger := "app_event"
		if entry.Kind == "manual" {
			data = nil
			trigger = "radar"
		}
		result, err := s.startLive(ctx, rec, node, trigger, data, true)
		s.afterTriggerStart(rec, node, trigger, result, err)
		return result, err
	}
	return StartResult{}, ErrNoTrigger
}
