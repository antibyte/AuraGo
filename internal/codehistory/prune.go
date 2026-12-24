package codehistory

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
)

// PruneDue reports whether the store was not pruned for an hour, and counts the caller's
// Prune as the next one. The first call after Open is always due.
func (s *Store) PruneDue() bool {
	s.mu.Lock()
	defer s.mu.Unlock()
	now := s.now()
	if elapsed := now.Sub(s.lastPrune); elapsed >= 0 && elapsed < pruneInterval {
		return false
	}
	s.lastPrune = now
	return true
}

// Prune removes what is too old or too much, and content that nothing points to. The
// first call also repairs what a crash left behind. Saves may go on meanwhile.
func (s *Store) Prune(ctx context.Context) error {
	var failed error
	step := func(what string, err error) {
		if err != nil {
			failed = errors.Join(failed, fmt.Errorf("%s: %w", what, err))
		}
	}
	s.mu.Lock()
	s.lastPrune = s.now()
	reconciled := s.reconciled
	s.mu.Unlock()
	if !reconciled {
		err := s.reconcile(ctx)
		step("repair code history", err)
		if err == nil {
			s.mu.Lock()
			s.reconciled = true
			s.mu.Unlock()
		}
	}
	cutoff := millis(s.now().Add(-s.limits.VersionAge))
	// A version that was the current one until a moment ago is not an old one: it goes when the
	// one after it is too old as well.
	_, err := s.db.ExecContext(ctx, `DELETE FROM versions WHERE created_at < ? AND (deleted = 1 OR EXISTS (SELECT 1 FROM versions AS later
		WHERE later.ws = versions.ws AND later.path = versions.path AND later.seq > versions.seq AND later.created_at < ?))`, cutoff, cutoff)
	step("remove old versions", err)
	_, err = s.db.ExecContext(ctx, `DELETE FROM skipped WHERE at < ?`, cutoff)
	step("remove old notes", err)
	_, err = s.db.ExecContext(ctx, `DELETE FROM checkpoints WHERE created_at < ?`, millis(s.now().Add(-s.limits.CheckpointAge)))
	step("remove old checkpoints", err)
	workspaces, err := scanStrings(s.db.QueryContext(ctx, `SELECT DISTINCT ws FROM versions`))
	step("list workspaces", err)
	for _, ws := range workspaces {
		step("limit workspace", s.capWorkspace(ctx, ws))
	}
	step("remove unused content", s.sweep(ctx))
	step("give back disk space", s.shrink(ctx))
	return failed
}

// shrink takes the free pages out of the database file, some at a time: nobody else can
// write meanwhile.
func (s *Store) shrink(ctx context.Context) error {
	const pages = 1000 // 4 MiB
	var free int
	if err := s.db.QueryRowContext(ctx, `PRAGMA freelist_count`).Scan(&free); err != nil {
		return err
	}
	for ; free > 0; free -= pages {
		if _, err := s.db.ExecContext(ctx, fmt.Sprintf(`PRAGMA incremental_vacuum(%d)`, pages)); err != nil {
			return err
		}
	}
	return nil
}

// addUsage counts a new version and reports whether the workspace may be over its cap.
// The sum ignores shared and replaced contents, so it is never too low.
func (s *Store) addUsage(ws string, stored int64) (check bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	used, known := s.usage[ws]
	if !known {
		return true
	}
	s.usage[ws] = used + stored
	return used+stored > s.limits.WorkspaceBytes
}

// capWorkspace measures the workspace and, if it is over its cap, removes the oldest
// versions until a tenth of the cap is free again, so that a full workspace is not
// measured on every save. The newest version of each existing file goes last, and only
// if these alone are over the cap. Promised versions stay; they have a limit of their own.
func (s *Store) capWorkspace(ctx context.Context, ws string) error {
	type row struct {
		seq, stored int64
		sha         string
		last, stays bool
	}
	s.mu.Lock()
	counted := s.usage[ws]
	s.mu.Unlock()
	var used int64
	var freed []string
	err := s.tx(ctx, func(tx *sql.Tx) error {
		rows, err := tx.QueryContext(ctx, `SELECT v.seq, v.sha, b.stored, v.deleted = 0 AND v.seq =
			(SELECT MAX(seq) FROM versions AS newest WHERE newest.ws = v.ws AND newest.path = v.path), `+promised+`
			FROM versions AS v JOIN blobs AS b ON b.sha = v.sha WHERE v.ws = ? ORDER BY v.seq`, millis(s.now().Add(-s.limits.VersionAge)), ws)
		if err != nil {
			return err
		}
		defer rows.Close()
		var all []row
		uses := map[string]int{}
		for rows.Next() {
			var r row
			if err := rows.Scan(&r.seq, &r.sha, &r.stored, &r.last, &r.stays); err != nil {
				return err
			}
			if uses[r.sha]++; uses[r.sha] == 1 {
				used += r.stored
			}
			all = append(all, r)
		}
		if err := rows.Err(); err != nil {
			return err
		}
		_ = rows.Close()
		target := s.limits.WorkspaceBytes - s.limits.WorkspaceBytes/pruneHysteresis
		if used <= s.limits.WorkspaceBytes {
			return nil
		}
		remove, err := tx.PrepareContext(ctx, `DELETE FROM versions WHERE seq = ?`)
		if err != nil {
			return err
		}
		defer remove.Close()
		for _, last := range []bool{false, true} {
			if last {
				target = s.limits.WorkspaceBytes
			}
			for _, r := range all {
				if used <= target {
					break
				}
				if r.stays || r.last != last {
					continue
				}
				if _, err := remove.ExecContext(ctx, r.seq); err != nil {
					return err
				}
				if uses[r.sha]--; uses[r.sha] == 0 {
					used -= r.stored
					freed = append(freed, r.sha)
				}
			}
		}
		return nil
	})
	if err != nil {
		return fmt.Errorf("limit code history of a workspace: %w", err)
	}
	s.mu.Lock()
	s.usage[ws] = used + max(0, s.usage[ws]-counted) // plus what other saves added meanwhile
	s.mu.Unlock()
	return s.removeUnused(ctx, freed)
}
