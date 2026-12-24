package memory

import (
	"context"
	"fmt"
	"unicode/utf8"
)

// SessionOverview is one session in a list: enough to find it again.
type SessionOverview struct {
	ID            string
	FirstQuestion string // the start of it; the caller redacts and cuts it further
	CreatedAt     string // RFC 3339
	LastActiveAt  string
	MessageCount  int // as GetSessionMessages returns them, without tools
}

const (
	overviewQuestionMax = 2000 // characters
	overviewMessages    = `is_internal = 0 AND role IN ('user', 'assistant') AND TRIM(content) <> ''`
)

// SessionOverviews lists the sessions whose ID starts with prefix, the last used one
// first. Such sessions need no row in chat_sessions. Deleted ones are left out, also while
// their messages are still being removed.
func (s *SQLiteMemory) SessionOverviews(ctx context.Context, prefix string, limit int) ([]SessionOverview, error) {
	if prefix == "" || limit < 1 {
		return nil, fmt.Errorf("a session prefix and a limit are required")
	}
	return s.sessionOverviews(ctx, prefix, prefix+string(utf8.MaxRune), limit)
}

// SessionOverview returns one session, or nil when it has no messages or is deleted.
func (s *SQLiteMemory) SessionOverview(ctx context.Context, sessionID string) (*SessionOverview, error) {
	found, err := s.sessionOverviews(ctx, sessionID, sessionID, 1)
	if err != nil || len(found) == 0 {
		return nil, err
	}
	return &found[0], nil
}

// sessionOverviews takes a range of IDs, because that can use the index on session_id.
func (s *SQLiteMemory) sessionOverviews(ctx context.Context, from, to string, limit int) ([]SessionOverview, error) {
	rows, err := s.db.QueryContext(ctx, `SELECT session_id, MIN(timestamp), MAX(timestamp), COUNT(*),
		COALESCE((SELECT substr(q.content, 1, ?) FROM messages q WHERE q.session_id = m.session_id AND q.role = 'user' AND `+overviewMessages+` ORDER BY q.id LIMIT 1), '')
		FROM messages m WHERE session_id BETWEEN ? AND ? AND `+overviewMessages+` GROUP BY session_id ORDER BY MAX(id) DESC`,
		overviewQuestionMax, from, to)
	if err != nil {
		return nil, fmt.Errorf("list sessions: %w", err)
	}
	defer rows.Close()
	found := []SessionOverview{}
	for rows.Next() {
		var o SessionOverview
		if err := rows.Scan(&o.ID, &o.CreatedAt, &o.LastActiveAt, &o.MessageCount, &o.FirstQuestion); err != nil {
			return nil, fmt.Errorf("read session: %w", err)
		}
		o.CreatedAt, o.LastActiveAt = sqliteDatetimeToRFC3339(o.CreatedAt), sqliteDatetimeToRFC3339(o.LastActiveAt)
		found = append(found, o)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("list sessions: %w", err)
	}
	rows.Close() // a store in memory has a single connection
	list := []SessionOverview{}
	for _, o := range found {
		if len(list) == limit {
			break
		}
		deleted, err := s.IsSessionDeleted(o.ID)
		if err != nil {
			return nil, fmt.Errorf("check deleted session: %w", err)
		}
		if !deleted {
			list = append(list, o)
		}
	}
	return list, s.archivedStarts(ctx, from, to, list)
}

// archivedStarts corrects sessions so long that their first messages are in the archive.
func (s *SQLiteMemory) archivedStarts(ctx context.Context, from, to string, list []SessionOverview) error {
	if len(list) == 0 {
		return nil
	}
	rows, err := s.db.QueryContext(ctx, `SELECT a.session_id, COALESCE(a.original_timestamp, ''), substr(a.content, 1, ?) FROM archived_messages a JOIN
		(SELECT MIN(id) AS id FROM archived_messages WHERE session_id BETWEEN ? AND ? AND `+overviewMessages+` AND role = 'user' GROUP BY session_id) f ON f.id = a.id`,
		overviewQuestionMax, from, to)
	if err != nil {
		return fmt.Errorf("list archived sessions: %w", err)
	}
	defer rows.Close()
	byID := map[string]*SessionOverview{}
	for i := range list {
		byID[list[i].ID] = &list[i]
	}
	for rows.Next() {
		var id, at, question string
		if err := rows.Scan(&id, &at, &question); err != nil {
			return fmt.Errorf("read archived session: %w", err)
		}
		if o := byID[id]; o != nil {
			o.FirstQuestion = question
			if at != "" {
				o.CreatedAt = sqliteDatetimeToRFC3339(at)
			}
		}
	}
	return rows.Err()
}
