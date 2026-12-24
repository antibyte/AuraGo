package codehistory

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"io/fs"
	"slices"
	"time"
)

// CheckpointState is the life of a checkpoint: open while the agent turn runs, sealed
// when it ended, restored when all of its files were brought back.
type CheckpointState string

const (
	CheckpointOpen     CheckpointState = "open"
	CheckpointSealed   CheckpointState = "sealed"
	CheckpointRestored CheckpointState = "restored"
)

// FileKind says what the turn did to a file.
type FileKind string

const (
	FileCreated  FileKind = "created"
	FileModified FileKind = "modified"
	FileDeleted  FileKind = "deleted"
	FileMoved    FileKind = "moved" // created from another file; that file is listed as deleted
)

// FileType says what is at a path.
type FileType string

const (
	TypeFile   FileType = ""
	TypeFolder FileType = "folder"
	TypeLink   FileType = "link" // a symbolic link; its content is where it leads
)

// Checkpoint holds the files an agent turn changed, as they were before it.
type Checkpoint struct {
	ID, Workspace string
	Turn, Label   string // free text of the caller, for example the conversation and the request
	State         CheckpointState
	Claimed       bool // an agent turn uses or used it
	Commands      bool // the turn ran shell commands, whose changes may be missing here
	Truncated     bool // a limit left out contents or files
	Interrupted   bool // the turn did not end properly: the state after it is unknown
	Unlisted      int  // changed files beyond the list
	CreatedAt     time.Time
	SealedAt      time.Time        // zero while open
	FileCount     int              // without folders; a moved file counts once
	Files         []CheckpointFile // by path; Checkpoints leaves it empty
}

// NewCheckpoint describes a checkpoint to create.
type NewCheckpoint struct{ Turn, Label string }

// CreateCheckpoint opens a checkpoint. The oldest ones over the limit of the workspace are
// deleted, those of a running turn last.
func (s *Store) CreateCheckpoint(ctx context.Context, ws string, c NewCheckpoint) (Checkpoint, error) {
	if ws == "" {
		return Checkpoint{}, errors.New("checkpoint needs a workspace")
	}
	created := Checkpoint{ID: newID(), Workspace: ws, Turn: c.Turn, Label: c.Label, State: CheckpointOpen, CreatedAt: fromMillis(millis(s.now()))}
	if _, err := s.db.ExecContext(ctx, `INSERT INTO checkpoints (id, ws, turn, label, state, created_at) VALUES (?, ?, ?, ?, ?, ?)`,
		created.ID, ws, c.Turn, c.Label, CheckpointOpen, millis(created.CreatedAt)); err != nil {
		return Checkpoint{}, fmt.Errorf("create checkpoint: %w", err)
	}
	err := s.deleteCheckpoints(ctx, `id IN (SELECT id FROM checkpoints WHERE ws = ?
		ORDER BY id = ? DESC, state = 'open' AND claimed = 1 DESC, seq DESC LIMIT -1 OFFSET ?)`, ws, created.ID, s.limits.CheckpointsPerWorkspace)
	if err != nil { // the next one tries again
		s.logger.Warn("Code Studio could not remove old checkpoints", "error", err)
	}
	return created, nil
}

// ClaimCheckpoint gives an open checkpoint to one agent turn. A second claim fails with
// ErrCheckpointUsed.
func (s *Store) ClaimCheckpoint(ctx context.Context, ws, id string) error {
	return s.updateOpen(ctx, ws, id, `claimed = 1`, `claimed = 0`)
}

// NameCheckpoint sets what is only known when the turn starts.
func (s *Store) NameCheckpoint(ctx context.Context, ws, id string, c NewCheckpoint) error {
	return s.updateOpen(ctx, ws, id, `turn = ?, label = ?`, `1`, c.Turn, c.Label)
}

// MarkTruncated notes that changes are missing, because they could not be recorded, lie
// where the checkpoint does not reach, or came after the end of the turn. unlisted counts
// the files nobody can name.
func (s *Store) MarkTruncated(ctx context.Context, ws, id string, unlisted int) error {
	result, err := s.db.ExecContext(ctx, `UPDATE checkpoints SET truncated = 1, unlisted = unlisted + ? WHERE ws = ? AND id = ?`, unlisted, ws, id)
	if err != nil {
		return fmt.Errorf("update checkpoint: %w", err)
	}
	if n, _ := result.RowsAffected(); n == 0 {
		return ErrNotFound
	}
	return nil
}

// MarkCommands notes that the turn ran shell commands.
func (s *Store) MarkCommands(ctx context.Context, ws, id string) error {
	return s.updateOpen(ctx, ws, id, `commands = 1`, `1`)
}

func (s *Store) updateOpen(ctx context.Context, ws, id, set, where string, args ...any) error {
	result, err := s.db.ExecContext(ctx, `UPDATE checkpoints SET `+set+` WHERE ws = ? AND id = ? AND state = 'open' AND `+where, append(args, ws, id)...)
	if err != nil {
		return fmt.Errorf("update checkpoint: %w", err)
	}
	if n, _ := result.RowsAffected(); n > 0 {
		return nil
	}
	state, err := s.checkpointState(ctx, s.db, ws, id)
	switch {
	case err != nil:
		return err
	case state == CheckpointOpen:
		return ErrCheckpointUsed
	}
	return ErrCheckpointSealed
}

func (s *Store) checkpointState(ctx context.Context, q queryer, ws, id string) (CheckpointState, error) {
	var state CheckpointState
	err := q.QueryRowContext(ctx, `SELECT state FROM checkpoints WHERE ws = ? AND id = ?`, ws, id).Scan(&state)
	if errors.Is(err, sql.ErrNoRows) {
		return "", ErrNotFound
	}
	if err != nil {
		return "", fmt.Errorf("find checkpoint: %w", err)
	}
	return state, nil
}

// Seal ends the turn: the checkpoint takes no more files, after is asked for the current
// state of each one, and files that did not change are dropped. Files whose state after
// cannot say stay listed with AfterKnown false. Seal also completes a checkpoint that
// was interrupted; one that is already sealed is returned as it is. What Seal returns is on
// the disk with all contents. Pass a context that outlives an aborted turn.
func (s *Store) Seal(ctx context.Context, ws, id string, after func(ctx context.Context, path string) (AfterFile, error)) (Checkpoint, error) {
	// Interrupted until the last file is done, so that a crash in between is not hidden.
	ended, err := s.durably(ctx, `UPDATE checkpoints SET state = 'sealed', interrupted = 1, sealed_at = ? WHERE ws = ? AND id = ? AND state = 'open'`,
		millis(s.now()), ws, id)
	if err != nil {
		return Checkpoint{}, fmt.Errorf("seal checkpoint: %w", err)
	}
	c, err := s.Checkpoint(ctx, ws, id)
	if err != nil || !c.Interrupted {
		return c, err
	}
	if after == nil {
		if n, _ := ended.RowsAffected(); n == 0 {
			return c, nil
		}
		s.countLines(ctx, c, countingTime)
		return s.Checkpoint(ctx, ws, id)
	}
	for _, f := range c.Files {
		if f.AfterKnown {
			continue
		}
		state, err := after(ctx, f.Path)
		if err != nil {
			if ctx.Err() != nil {
				return Checkpoint{}, ctx.Err()
			}
			continue
		}
		if err := s.recordAfter(ctx, id, f, state); err != nil {
			return Checkpoint{}, err
		}
	}
	if c, err = s.Checkpoint(ctx, ws, id); err != nil {
		return Checkpoint{}, err
	}
	s.countLines(ctx, c, countingTime)
	if _, err := s.durably(ctx, `UPDATE checkpoints SET interrupted = 0 WHERE ws = ? AND id = ?`, ws, id); err != nil {
		return Checkpoint{}, fmt.Errorf("seal checkpoint: %w", err)
	}
	return s.Checkpoint(ctx, ws, id)
}

// sealAbandoned seals the checkpoints a stopped server left open.
func (s *Store) sealAbandoned() error {
	if _, err := s.db.Exec(`UPDATE checkpoints SET state = 'sealed', interrupted = 1, sealed_at = ? WHERE state = 'open'`, millis(s.now())); err != nil {
		return fmt.Errorf("seal abandoned checkpoints: %w", err)
	}
	return nil
}

const checkpointColumns = `id, ws, turn, label, state, claimed, commands, truncated, interrupted, unlisted, created_at, sealed_at,
	(SELECT COUNT(*) FROM checkpoint_files WHERE checkpoint_id = checkpoints.id AND
		((existed = 1 AND type_before <> 'folder') OR (exists_after = 1 AND type_after <> 'folder') OR (existed = 0 AND after_known = 0)) AND NOT
		(after_known = 1 AND exists_after = 0 AND path IN (SELECT from_path FROM checkpoint_files WHERE checkpoint_id = checkpoints.id AND
			(existed = 0 OR type_before = 'folder' AND exists_after = 1 AND type_after <> 'folder'))))`

func scanCheckpoint(row interface{ Scan(...any) error }) (Checkpoint, error) {
	var c Checkpoint
	var created, sealed int64
	err := row.Scan(&c.ID, &c.Workspace, &c.Turn, &c.Label, &c.State, &c.Claimed, &c.Commands, &c.Truncated, &c.Interrupted,
		&c.Unlisted, &created, &sealed, &c.FileCount)
	c.CreatedAt, c.SealedAt = fromMillis(created), fromMillis(sealed)
	return c, err
}

// Checkpoint returns one checkpoint of the workspace with its files. ErrNotFound covers
// checkpoints of other workspaces.
func (s *Store) Checkpoint(ctx context.Context, ws, id string) (Checkpoint, error) {
	c, err := scanCheckpoint(s.db.QueryRowContext(ctx, `SELECT `+checkpointColumns+` FROM checkpoints WHERE ws = ? AND id = ?`, ws, id))
	if errors.Is(err, sql.ErrNoRows) {
		return Checkpoint{}, ErrNotFound
	}
	if err != nil {
		return Checkpoint{}, fmt.Errorf("find checkpoint: %w", err)
	}
	rows, err := s.db.QueryContext(ctx, `SELECT path, from_path, existed, COALESCE(before_sha, ''), size_before, mode, after_known, exists_after,
		after_sha, after_blob IS NOT NULL, size_after, sensitive, is_binary, restored, type_before, type_after, mode_after, modified_after, mixed, carried,
		added, deleted FROM checkpoint_files WHERE checkpoint_id = ? ORDER BY path`, id)
	if err != nil {
		return Checkpoint{}, fmt.Errorf("list files of checkpoint: %w", err)
	}
	defer rows.Close()
	c.Files = []CheckpointFile{}
	carried, recoverable := map[string][]int64{}, map[string]bool{} // by the path before the turn; carried has the times
	for rows.Next() {
		var f CheckpointFile
		var mode, modeAfter uint32
		if err := rows.Scan(&f.Path, &f.From, &f.Existed, &f.BeforeSHA, &f.SizeBefore, &mode, &f.AfterKnown, &f.Exists, &f.AfterSHA,
			&f.AfterKept, &f.SizeAfter, &f.Sensitive, &f.Binary, &f.Restored, &f.TypeBefore, &f.TypeAfter, &modeAfter, &f.ModifiedAfter,
			&f.Mixed, &f.Carried, &f.Added, &f.Deleted); err != nil {
			return Checkpoint{}, fmt.Errorf("read file of checkpoint: %w", err)
		}
		f.Mode, f.ModeAfter = fs.FileMode(mode), fs.FileMode(modeAfter)
		f.Kind = f.kind()
		if f.Carried {
			carried[f.From] = append(carried[f.From], f.ModifiedAfter)
		}
		c.Files = append(c.Files, f)
	}
	if err := rows.Err(); err != nil {
		return Checkpoint{}, fmt.Errorf("list files of checkpoint: %w", err)
	}
	for i := range c.Files {
		if f := &c.Files[i]; f.Existed {
			f.Restorable = f.BeforeSHA != "" || f.TypeBefore == TypeFolder || len(carried[f.Path]) > 0
			// The old content is somewhere else, and the file that has its place looks the
			// same. Nobody could tell which of the two an undo finds here.
			if f.Restorable && f.BeforeSHA == "" && f.TypeBefore == TypeFile && f.Exists && f.TypeAfter == TypeFile && f.SizeBefore == f.SizeAfter &&
				!(f.Carried && f.From == f.Path) && slices.Contains(carried[f.Path], f.ModifiedAfter) {
				f.Restorable = false
			}
			recoverable[f.Path] = f.Restorable
		}
	}
	for i := range c.Files {
		if f := &c.Files[i]; !f.Existed { // the last copy of a file that cannot come back must stay
			f.Restorable = f.From == "" || recoverable[f.From]
		}
	}
	return c, nil
}

// Checkpoints returns the checkpoints of the workspace without their files, newest first.
// A path selects those that changed this file. A limit of 0 returns all.
func (s *Store) Checkpoints(ctx context.Context, ws, path string, limit int) ([]Checkpoint, error) {
	if limit <= 0 {
		limit = -1
	}
	rows, err := s.db.QueryContext(ctx, `SELECT `+checkpointColumns+` FROM checkpoints WHERE ws = ? AND (? = '' OR EXISTS
		(SELECT 1 FROM checkpoint_files WHERE checkpoint_id = checkpoints.id AND path = ?)) ORDER BY seq DESC LIMIT ?`, ws, path, path, limit)
	if err != nil {
		return nil, fmt.Errorf("list checkpoints: %w", err)
	}
	defer rows.Close()
	list := []Checkpoint{}
	for rows.Next() {
		c, err := scanCheckpoint(rows)
		if err != nil {
			return nil, fmt.Errorf("read checkpoint: %w", err)
		}
		list = append(list, c)
	}
	return list, rows.Err()
}

// MarkRestored notes which files were brought back. The checkpoint is restored when no
// restorable file is left.
func (s *Store) MarkRestored(ctx context.Context, ws, id string, paths []string) error {
	err := s.tx(ctx, func(tx *sql.Tx) error {
		state, err := s.checkpointState(ctx, tx, ws, id)
		if err != nil {
			return err
		}
		if state == CheckpointOpen {
			return errors.New("the agent turn still runs")
		}
		for _, path := range paths {
			if _, err := tx.ExecContext(ctx, `UPDATE checkpoint_files SET restored = 1 WHERE checkpoint_id = ? AND path = ?`, id, path); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return fmt.Errorf("mark checkpoint as restored: %w", err)
	}
	c, err := s.Checkpoint(ctx, ws, id)
	if err != nil || slices.ContainsFunc(c.Files, func(f CheckpointFile) bool { return f.Restorable && !f.Restored }) {
		return err
	}
	if _, err := s.db.ExecContext(ctx, `UPDATE checkpoints SET state = 'restored' WHERE id = ?`, id); err != nil {
		return fmt.Errorf("mark checkpoint as restored: %w", err)
	}
	return nil
}

// DeleteCheckpoint deletes a checkpoint and the contents only it used.
func (s *Store) DeleteCheckpoint(ctx context.Context, ws, id string) error {
	if _, err := s.checkpointState(ctx, s.db, ws, id); err != nil {
		return err
	}
	return s.deleteCheckpoints(ctx, `ws = ? AND id = ?`, ws, id)
}

func (s *Store) deleteCheckpoints(ctx context.Context, where string, args ...any) error {
	var freed []string
	err := s.tx(ctx, func(tx *sql.Tx) (err error) {
		freed, err = scanStrings(tx.QueryContext(ctx, `SELECT before_sha FROM checkpoint_files WHERE before_sha IS NOT NULL AND checkpoint_id IN
			(SELECT id FROM checkpoints WHERE `+where+`) UNION SELECT after_blob FROM checkpoint_files WHERE after_blob IS NOT NULL AND checkpoint_id IN
			(SELECT id FROM checkpoints WHERE `+where+`)`, append(append([]any{}, args...), args...)...))
		if err != nil {
			return err
		}
		_, err = tx.ExecContext(ctx, `DELETE FROM checkpoints WHERE `+where, args...)
		return err
	})
	if err != nil {
		return fmt.Errorf("delete checkpoints: %w", err)
	}
	return s.removeUnused(ctx, freed)
}
