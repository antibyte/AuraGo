package gamemaker

import (
	"context"
	"fmt"
	"time"
)

func (s *Service) emit(ctx context.Context, projectID, jobID, eventType string, payload map[string]any) (Event, error) {
	now := time.Now().UTC()
	result, err := s.db.ExecContext(ctx, `INSERT INTO gm_events(project_id,job_id,event_type,payload,created_at)
		VALUES(?,?,?,?,?)`, projectID, jobID, eventType, eventJSON(payload), now)
	if err != nil {
		return Event{}, fmt.Errorf("append game maker event: %w", err)
	}
	id, _ := result.LastInsertId()
	event := Event{ID: id, ProjectID: projectID, JobID: jobID, Type: eventType, Payload: payload, CreatedAt: now}
	s.mu.RLock()
	var targets []chan Event
	for ch := range s.subscribers[projectID] {
		targets = append(targets, ch)
	}
	s.mu.RUnlock()
	for _, ch := range targets {
		select {
		case ch <- event:
		default:
		}
	}
	if eventType == "job_status" && (payload["status"] == "ready" || payload["status"] == "failed" || payload["status"] == "cancelled") {
		if err := s.compactProgress(ctx, projectID); err != nil && s.opts.Logger != nil {
			s.opts.Logger.Warn("Game Maker progress compaction failed", "error", err)
		}
	}
	return event, nil
}

func (s *Service) EventsAfter(ctx context.Context, projectID string, afterID int64, limit int) ([]Event, error) {
	if limit <= 0 || limit > 500 {
		limit = 500
	}
	rows, err := s.db.QueryContext(ctx, `SELECT id,project_id,job_id,event_type,payload,created_at
		FROM gm_events WHERE project_id=? AND id>? AND event_type <> 'text_delta' ORDER BY id LIMIT ?`, projectID, afterID, limit)
	if err != nil {
		return nil, fmt.Errorf("list game maker events: %w", err)
	}
	defer rows.Close()
	var out []Event
	for rows.Next() {
		var event Event
		var raw string
		if err := rows.Scan(&event.ID, &event.ProjectID, &event.JobID, &event.Type, &raw, &event.CreatedAt); err != nil {
			return nil, err
		}
		event.Payload = decodeEventPayload(raw)
		out = append(out, event)
	}
	return out, rows.Err()
}

// LastSourceWriteID is a job-local progress cursor, not validation evidence.
func (s *Service) LastSourceWriteID(ctx context.Context, jobID string) (int64, error) {
	var id int64
	err := s.db.QueryRowContext(ctx, "SELECT COALESCE(MAX(id),0) FROM gm_events WHERE job_id=? AND event_type='file_changed'", jobID).Scan(&id)
	if err != nil {
		return 0, fmt.Errorf("read game maker source progress: %w", err)
	}
	return id, nil
}

func (s *Service) Subscribe(projectID string) (<-chan Event, func(), error) {
	s.mu.Lock()
	total := 0
	for _, group := range s.subscribers {
		total += len(group)
	}
	if len(s.subscribers[projectID]) >= 16 || total >= 64 {
		s.mu.Unlock()
		return nil, nil, ErrStreamLimit
	}
	ch := make(chan Event, 32)
	if s.subscribers[projectID] == nil {
		s.subscribers[projectID] = map[chan Event]struct{}{}
	}
	s.subscribers[projectID][ch] = struct{}{}
	s.mu.Unlock()
	return ch, func() {
		s.mu.Lock()
		if subscribers := s.subscribers[projectID]; subscribers != nil {
			delete(subscribers, ch)
			if len(subscribers) == 0 {
				delete(s.subscribers, projectID)
			}
		}
		s.mu.Unlock()
	}, nil
}

// EmitAgentEvent records bounded agent progress without giving callers direct
// access to the database.
func (s *Service) EmitAgentEvent(ctx context.Context, projectID, jobID, eventType string, payload map[string]any) error {
	switch eventType {
	case "skill_activation", "file_changed", "asset_changed", "diagnostic", "phase", "token_usage", "prompt_usage", "tool_call", "tool_result", "model_progress", "visual_progress", "visual_result":
	default:
		return fmt.Errorf("unsupported game maker agent event %q", eventType)
	}
	_, err := s.emit(ctx, projectID, jobID, eventType, payload)
	return err
}
