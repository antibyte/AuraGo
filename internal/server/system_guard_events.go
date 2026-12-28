package server

import (
	"context"
	"encoding/json"
	"net/http"
	"strconv"
	"time"

	"aurago/internal/memory"
	"aurago/internal/security"
)

const systemGuardEventType = "guardian_decision"

func (r *systemGuardRuntime) recordDrop() {
	r.dropped.Add(1)
	r.lastDropNanos.Store(time.Now().UnixNano())
}

func (s *Server) observeSystemGuard(ctx context.Context) func() {
	if s.ShortTermMem == nil {
		return func() {}
	}
	ctx, cancel := context.WithCancel(ctx)
	queue := make(chan security.GuardianEvent, 128)
	done := make(chan struct{})
	unbind := security.ObserveGuardianEvents(func(event security.GuardianEvent) {
		if ctx.Err() != nil {
			return
		}
		select {
		case queue <- event:
		default:
			s.systemGuard.recordDrop()
		}
	})
	go func() {
		defer close(done)
		for {
			select {
			case event := <-queue:
				if err := recordSystemGuardEvent(s.ShortTermMem, event); err != nil {
					s.systemGuard.recordDrop()
				}
			case <-ctx.Done():
				// Drain evidence already admitted before shutdown.
				for {
					select {
					case event := <-queue:
						if err := recordSystemGuardEvent(s.ShortTermMem, event); err != nil {
							s.systemGuard.recordDrop()
						}
					default:
						return
					}
				}
			}
		}
	}()
	return func() {
		unbind()
		cancel()
		<-done
	}
}

func recordSystemGuardEvent(stm *memory.SQLiteMemory, event security.GuardianEvent) error {
	b, err := json.Marshal(event)
	if err != nil {
		return err
	}
	status, summary := memory.AuditStatusBlocked, "Guardian blocked an activity"
	if event.Decision == security.DecisionQuarantine {
		status, summary = "quarantined", "Guardian withheld content"
	}
	_, err = stm.RecordAuditEvent(memory.AuditEvent{
		Source: memory.AuditSourceSystem, EventType: systemGuardEventType, Actor: "guardian",
		Timestamp: event.Occurred.Format(time.RFC3339Nano),
		TargetID:  event.Source, Status: status, Summary: summary, MetadataJSON: string(b),
	})
	return err
}

func (s *Server) writeSystemGuardEvents(w http.ResponseWriter, r *http.Request) {
	if s.ShortTermMem == nil {
		jsonError(w, "systemguard_events_unavailable", http.StatusServiceUnavailable)
		return
	}
	query := r.URL.Query()
	filter := memory.AuditFilter{Source: memory.AuditSourceSystem, Type: systemGuardEventType, Limit: 30}
	if source := query.Get("source"); source != "" {
		if security.GuardianEventSource(source) != source {
			jsonError(w, "invalid_event_source", http.StatusBadRequest)
			return
		}
		filter.TargetID = source
	}
	switch query.Get("decision") {
	case "":
	case "block":
		filter.Status = memory.AuditStatusBlocked
	case "quarantine":
		filter.Status = "quarantined"
	default:
		jsonError(w, "invalid_event_decision", http.StatusBadRequest)
		return
	}
	if raw := query.Get("offset"); raw != "" {
		offset, err := strconv.Atoi(raw)
		if err != nil || offset < 0 {
			jsonError(w, "invalid_event_offset", http.StatusBadRequest)
			return
		}
		filter.Offset = offset
	}
	page, err := s.ShortTermMem.SearchAuditEvents(filter)
	if err != nil {
		jsonError(w, "systemguard_events_unavailable", http.StatusServiceUnavailable)
		return
	}
	type row struct {
		ID   int64  `json:"id"`
		Time string `json:"timestamp"`
		security.GuardianEvent
	}
	items := make([]row, 0, len(page.Entries))
	for _, audit := range page.Entries {
		var event security.GuardianEvent
		if json.Unmarshal([]byte(audit.MetadataJSON), &event) == nil {
			items = append(items, row{ID: audit.ID, Time: audit.Timestamp, GuardianEvent: event})
		}
	}
	writeJSON(w, map[string]interface{}{
		"items": items, "total": page.Total, "offset": page.Offset, "limit": page.Limit,
	})
}
