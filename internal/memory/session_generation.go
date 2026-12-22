package memory

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"errors"
	"fmt"
	"strings"
)

// ResolveUserSession advances a deleted fixed channel only for a fresh human input.
// Background work must retain its captured session ID and never call this method.
func (s *SQLiteMemory) ResolveUserSession(ctx context.Context, baseID string) (string, error) {
	if strings.TrimSpace(baseID) == "" {
		baseID = "default"
	}
	sessionID, err := s.resolveUserSessionSerialised(ctx, baseID)
	if !errors.Is(err, ErrSessionDeleted) {
		return sessionID, err
	}
	// The session is being deleted right now. Deletion holds sessionWriteMu, so
	// wait for it there and then advance to the next generation.
	if err := lockMemoryMutex(ctx, &s.sessionWriteMu); err != nil {
		return "", err
	}
	defer s.sessionWriteMu.Unlock()
	return s.resolveUserSessionSerialised(ctx, baseID)
}

func (s *SQLiteMemory) resolveUserSessionSerialised(ctx context.Context, baseID string) (string, error) {
	if err := lockMemoryMutex(ctx, &s.sessionResolveMu); err != nil {
		return "", err
	}
	defer s.sessionResolveMu.Unlock()
	if _, err := s.db.ExecContext(ctx, `CREATE TABLE IF NOT EXISTS chat_session_generations(base_hash TEXT PRIMARY KEY,session_id TEXT NOT NULL)`); err != nil {
		return "", fmt.Errorf("create incoming session generations: %w", err)
	}
	sessionID, needsWrite, err := s.resolveSessionGeneration(ctx, baseID, false)
	if err == nil && needsWrite {
		sessionID, _, err = s.resolveSessionGeneration(ctx, baseID, true)
	}
	return sessionID, err
}

// resolveSessionGeneration reads the current generation. Without write it only
// reads and reports needsWrite if a generation has to be advanced or published.
// With write its first statement takes the SQLite write lock: upgrading after
// the reads would fail with SQLITE_BUSY_SNAPSHOT once another writer committed.
func (s *SQLiteMemory) resolveSessionGeneration(ctx context.Context, baseID string, write bool) (sessionID string, needsWrite bool, err error) {
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return "", false, fmt.Errorf("begin incoming session resolution: %w", err)
	}
	defer tx.Rollback()
	key := fmt.Sprintf("%x", sha256.Sum256([]byte(baseID)))
	if write {
		if _, err := tx.ExecContext(ctx, `UPDATE chat_session_generations SET session_id=session_id WHERE base_hash=?`, key); err != nil {
			return "", false, fmt.Errorf("lock incoming session generation: %w", err)
		}
	}
	sessionID = baseID
	if err := tx.QueryRowContext(ctx, `SELECT session_id FROM chat_session_generations WHERE base_hash=?`, key).Scan(&sessionID); err != nil && err != sql.ErrNoRows {
		return "", false, fmt.Errorf("resolve incoming session generation: %w", err)
	}
	s.sessionRuntimeMu.Lock()
	closing := s.closingSessions[sessionID] > 0
	s.sessionRuntimeMu.Unlock()
	if closing {
		return "", false, ErrSessionDeleted
	}
	var hasTombstones, deleted bool
	if err := tx.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM sqlite_master WHERE type='table' AND name='deleted_chat_sessions')`).Scan(&hasTombstones); err != nil {
		return "", false, err
	}
	if hasTombstones {
		if err := tx.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM deleted_chat_sessions WHERE session_id=?)`, sessionID).Scan(&deleted); err != nil {
			return "", false, err
		}
	}
	if deleted {
		if !write {
			return "", true, nil
		}
		sessionID = "sess_" + rand.Text()
		if _, err := tx.ExecContext(ctx, `INSERT INTO chat_session_generations(base_hash,session_id) VALUES (?,?) ON CONFLICT(base_hash) DO UPDATE SET session_id=excluded.session_id`, key, sessionID); err != nil {
			return "", false, fmt.Errorf("advance incoming session generation: %w", err)
		}
	}
	// The shared human-facing default channel stays selectable after generation changes.
	if baseID == "default" && sessionID != baseID {
		var published bool
		if err := tx.QueryRowContext(ctx, `SELECT EXISTS(SELECT 1 FROM chat_sessions WHERE id=?)`, sessionID).Scan(&published); err != nil {
			return "", false, fmt.Errorf("check incoming chat session: %w", err)
		}
		if !published {
			if !write {
				return "", true, nil
			}
			if _, err := tx.ExecContext(ctx, `INSERT OR IGNORE INTO chat_sessions(id) VALUES(?)`, sessionID); err != nil {
				return "", false, fmt.Errorf("publish incoming chat session: %w", err)
			}
		}
	}
	if err := tx.Commit(); err != nil {
		return "", false, fmt.Errorf("commit incoming session generation: %w", err)
	}
	return sessionID, false, nil
}
