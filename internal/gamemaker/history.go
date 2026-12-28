package gamemaker

import (
	"context"
	"database/sql"
	"fmt"
	"slices"
	"time"

	"aurago/internal/dbutil"
)

const messagePageSize = 100

// Read the cursor before the project projection. A concurrent change can then
// appear in both the projection and replay, but cannot fall between them.
func (s *Service) EventCursor(ctx context.Context, projectID string) (int64, error) {
	var id int64
	if err := s.db.QueryRowContext(ctx, "SELECT COALESCE(MAX(id),0) FROM gm_events WHERE project_id=?", projectID).Scan(&id); err != nil {
		return 0, fmt.Errorf("read game maker event cursor: %w", err)
	}
	return id, nil
}

type MessagePage struct {
	Messages []Message `json:"messages"`
	HasOlder bool      `json:"has_older"`
}

// MessagesBefore returns one chronological page, excluding the cursor itself.
func (s *Service) MessagesBefore(ctx context.Context, projectID string, before int64) (MessagePage, error) {
	query := "SELECT id,project_id,job_id,role,content,created_at FROM gm_messages WHERE project_id=?"
	args := []any{projectID}
	if before > 0 {
		query += " AND id<?"
		args = append(args, before)
	}
	rows, err := s.db.QueryContext(ctx, query+" ORDER BY id DESC LIMIT ?", append(args, messagePageSize+1)...)
	if err != nil {
		return MessagePage{}, fmt.Errorf("page game maker messages: %w", err)
	}
	defer rows.Close()
	page := MessagePage{Messages: make([]Message, 0, messagePageSize)}
	for rows.Next() {
		if len(page.Messages) == messagePageSize {
			page.HasOlder = true
			break
		}
		var m Message
		if err := rows.Scan(&m.ID, &m.ProjectID, &m.JobID, &m.Role, &m.Content, &m.CreatedAt); err != nil {
			return MessagePage{}, fmt.Errorf("read game maker message: %w", err)
		}
		m.Continuation = m.Role == "user" && m.Content == ContinuationPrompt
		page.Messages = append(page.Messages, m)
	}
	slices.Reverse(page.Messages)
	return page, rows.Err()
}

// Keep all durable facts (including prompt usage, plan summaries, revisions,
// job transitions and diagnostics), plus the latest 500 events unconditionally.
// Only discard superseded progress belonging to finished jobs.
func (s *Service) compactProgress(ctx context.Context, projectID string) error {
	_, err := s.db.ExecContext(ctx, `DELETE FROM gm_events
 WHERE project_id=? AND id < (SELECT id FROM gm_events WHERE project_id=? ORDER BY id DESC LIMIT 1 OFFSET 499)
 AND event_type IN ('model_progress','tool_call','tool_result','agent_capture','visual_progress','phase','text_delta','skill_activation')
 AND job_id IN (SELECT id FROM gm_jobs WHERE project_id=? AND status IN ('ready','cancelled','failed','interrupted'))`, projectID, projectID, projectID)
	return err
}

// Back up existing installations before adding the history indexes. Fresh
// databases have no gm_messages table at this point.
func backupBeforeHistoryIndexes(db *sql.DB) error {
	var existing, indexes int
	if err := db.QueryRow(`SELECT count(*) FROM sqlite_master WHERE type='table' AND name='gm_messages'`).Scan(&existing); err != nil {
		return err
	}
	if existing == 0 {
		return nil
	}
	if err := db.QueryRow(`SELECT count(*) FROM sqlite_master WHERE type='index' AND name IN ('gm_messages_project_idx','gm_events_job_type_idx','gm_events_project_type_idx')`).Scan(&indexes); err != nil {
		return err
	}
	if indexes == 3 {
		return nil
	}
	var seq int
	var name, path string
	if err := db.QueryRow("PRAGMA database_list").Scan(&seq, &name, &path); err != nil {
		return err
	}
	if path != "" {
		backup := path + ".before-studio-history-" + time.Now().UTC().Format("20060102T150405.000000000") + ".bak"
		if _, err := dbutil.BackupSQLite(context.Background(), db, backup); err != nil {
			return fmt.Errorf("backup before game maker history migration: %w", err)
		}
	}
	return nil
}
