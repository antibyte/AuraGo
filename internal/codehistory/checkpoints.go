package codehistory

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"io/fs"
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
	SealedAt      time.Time // zero while open
	FileCount     int
	Files         []CheckpointFile // by path; Checkpoints leaves it empty
}

// CheckpointFile is one changed file. While AfterKnown is false, Exists, AfterSHA and
// SizeAfter say nothing and Kind is a guess from the state before.
type CheckpointFile struct {
	Path       string
	From       string // where the turn moved the file from
	Kind       FileKind
	Existed    bool
	BeforeSHA  string // content before the turn, for GetBlob; empty if there was none or it was not kept
	SizeBefore int64
	Mode       fs.FileMode // before the turn; 0 if unknown
	AfterKnown bool
	Exists     bool
	AfterSHA   string // hash of the content after the turn
	AfterKept  bool   // GetBlob returns the content after the turn as well
	SizeAfter  int64
	Restorable bool // the state before can be brought back
	Sensitive  bool // the content must not be shown
	Binary     bool
	Restored   bool
}

// NewCheckpoint describes a checkpoint to create.
type NewCheckpoint struct{ Turn, Label string }

// BeforeFile is the state of a file that an agent turn is about to change.
type BeforeFile struct {
	Path    string
	From    string // set when the turn moves this file to Path
	Existed bool
	Mode    fs.FileMode
	Content []byte
	// Omitted says that the content of an existing file is not in Content, because it is
	// too large or could not be read. The file is listed but cannot be brought back.
	Omitted bool
	Size    int64 // of an omitted file
}

// AfterFile is the state of a file after the turn.
type AfterFile struct {
	Exists  bool
	Content []byte
	// Omitted says that only the size of an existing file is known.
	Omitted bool
	Size    int64
}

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

// MarkCommands notes that the turn ran shell commands.
func (s *Store) MarkCommands(ctx context.Context, ws, id string) error {
	return s.updateOpen(ctx, ws, id, `commands = 1`, `1`)
}

func (s *Store) updateOpen(ctx context.Context, ws, id, set, where string) error {
	result, err := s.db.ExecContext(ctx, `UPDATE checkpoints SET `+set+` WHERE ws = ? AND id = ? AND state = 'open' AND `+where, ws, id)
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

// HasBefore reports whether the checkpoint already holds the file, so that the caller
// need not read it again.
func (s *Store) HasBefore(ctx context.Context, ws, id, path string) (bool, error) {
	var found bool
	err := s.db.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM checkpoint_files JOIN checkpoints ON id = checkpoint_id
		WHERE ws = ? AND id = ? AND path = ?)`, ws, id, path).Scan(&found)
	if err != nil {
		return false, fmt.Errorf("find file of checkpoint: %w", err)
	}
	return found, nil
}

// RecordBefore stores the state of a file before the turn changes it. The first call per
// path wins; later ones change nothing. Limits never fail the call: the file is then
// listed without its content, or only counted.
func (s *Store) RecordBefore(ctx context.Context, ws, id string, f BeforeFile) error {
	if f.Path == "" {
		return errors.New("checkpoint file needs a path")
	}
	if known, err := s.HasBefore(ctx, ws, id, f.Path); err != nil || known {
		return err
	}
	size := int64(len(f.Content))
	keep := f.Existed && !f.Omitted && size <= s.limits.CheckpointFileBytes
	if f.Existed && f.Omitted {
		size = f.Size
	}
	sha := ""
	if keep {
		sha = SHA256(f.Content)
		blob, err := s.hold(ctx, sha)
		if err != nil {
			return err
		}
		defer blob.release()
		// Checked again below. Looking first saves writing the contents of a deleted
		// folder that has more files than a checkpoint holds.
		if keep, err = s.hasRoom(ctx, s.db, id, size); err != nil {
			return err
		}
		if keep {
			if _, err := s.writeBlob(ctx, blob, f.Content); err != nil {
				return err
			}
		}
	}
	err := s.tx(ctx, func(tx *sql.Tx) error {
		state, err := s.checkpointState(ctx, tx, ws, id)
		if err != nil {
			return err
		}
		if state != CheckpointOpen {
			return ErrCheckpointSealed
		}
		if keep {
			if keep, err = s.hasRoom(ctx, tx, id, size); err != nil {
				return err
			}
		}
		var listed int
		if err := tx.QueryRowContext(ctx, `SELECT COUNT(*) FROM checkpoint_files WHERE checkpoint_id = ?`, id).Scan(&listed); err != nil {
			return err
		}
		if listed >= s.limits.CheckpointListed {
			_, err := tx.ExecContext(ctx, `UPDATE checkpoints SET unlisted = unlisted + 1, truncated = 1 WHERE id = ?`, id)
			return err
		}
		if f.From != "" { // a file moved twice came from where it was at first
			var first string
			err := tx.QueryRowContext(ctx, `SELECT from_path FROM checkpoint_files WHERE checkpoint_id = ? AND path = ? AND existed = 0 AND from_path <> ''`,
				id, f.From).Scan(&first)
			if err == nil {
				f.From = first
			} else if !errors.Is(err, sql.ErrNoRows) {
				return err
			}
		}
		added, err := tx.ExecContext(ctx, `INSERT OR IGNORE INTO checkpoint_files
			(checkpoint_id, path, from_path, existed, before_sha, size_before, mode, sensitive, is_binary) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
			id, f.Path, f.From, f.Existed, sql.NullString{String: sha, Valid: keep}, size, uint32(f.Mode.Perm()),
			IsSensitivePath(f.Path) || HasPrivateKey(string(f.Content)), IsBinary(f.Content))
		if err != nil {
			return err
		}
		if n, _ := added.RowsAffected(); n == 0 || !f.Existed {
			return nil // another call was first, or there is no content
		}
		if !keep {
			_, err = tx.ExecContext(ctx, `UPDATE checkpoints SET truncated = 1 WHERE id = ?`, id)
			return err
		}
		_, err = tx.ExecContext(ctx, `UPDATE checkpoints SET bytes = bytes + ? WHERE id = ?`, size, id)
		return err
	})
	if err != nil {
		return fmt.Errorf("record file in checkpoint: %w", err)
	}
	return nil // content that lost a race is unused and goes with the next prune
}

// hasRoom reports whether the checkpoint can keep one more content of this size.
func (s *Store) hasRoom(ctx context.Context, q queryer, id string, size int64) (bool, error) {
	var kept int
	var used int64
	err := q.QueryRowContext(ctx, `SELECT bytes, (SELECT COUNT(*) FROM checkpoint_files WHERE checkpoint_id = checkpoints.id AND before_sha IS NOT NULL)
		FROM checkpoints WHERE id = ?`, id).Scan(&used, &kept)
	if errors.Is(err, sql.ErrNoRows) {
		return false, ErrNotFound
	}
	if err != nil {
		return false, fmt.Errorf("measure checkpoint: %w", err)
	}
	return kept < s.limits.CheckpointFiles && used+size <= s.limits.CheckpointBytes, nil
}

// Seal ends the turn: the checkpoint takes no more files, after is asked for the current
// state of each one, and files that did not change are dropped. Files whose state after
// cannot say stay listed with AfterKnown false. Seal also completes a checkpoint that
// was interrupted; one that is already sealed is returned as it is. Pass a context that
// outlives an aborted turn.
func (s *Store) Seal(ctx context.Context, ws, id string, after func(ctx context.Context, path string) (AfterFile, error)) (Checkpoint, error) {
	// Interrupted until the last file is done, so that a crash in between is not hidden.
	_, err := s.db.ExecContext(ctx, `UPDATE checkpoints SET state = 'sealed', interrupted = 1, sealed_at = ? WHERE ws = ? AND id = ? AND state = 'open'`,
		millis(s.now()), ws, id)
	if err != nil {
		return Checkpoint{}, fmt.Errorf("seal checkpoint: %w", err)
	}
	c, err := s.Checkpoint(ctx, ws, id)
	if err != nil || !c.Interrupted || after == nil {
		return c, err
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
	if _, err := s.db.ExecContext(ctx, `UPDATE checkpoints SET interrupted = 0 WHERE ws = ? AND id = ?`, ws, id); err != nil {
		return Checkpoint{}, fmt.Errorf("seal checkpoint: %w", err)
	}
	return s.Checkpoint(ctx, ws, id)
}

func (s *Store) recordAfter(ctx context.Context, id string, f CheckpointFile, after AfterFile) error {
	sha, size := "", after.Size
	if after.Exists && !after.Omitted {
		sha, size = SHA256(after.Content), int64(len(after.Content))
	}
	if !after.Exists {
		size = 0
	}
	if f.Existed == after.Exists && f.BeforeSHA == sha && (!f.Existed || sha != "") {
		_, err := s.db.ExecContext(ctx, `DELETE FROM checkpoint_files WHERE checkpoint_id = ? AND path = ?`, id, f.Path)
		if err != nil {
			return fmt.Errorf("drop unchanged file of checkpoint: %w", err)
		}
		if f.BeforeSHA == "" {
			return nil
		}
		return s.removeUnused(ctx, []string{f.BeforeSHA})
	}
	// The content after the turn shows what the agent did even if the user edits on. It is
	// a convenience: secrets and whatever goes beyond the limits are only hashed.
	sensitive := f.Sensitive || HasPrivateKey(string(after.Content))
	keep := sha != "" && !sensitive && size <= s.limits.CheckpointFileBytes
	if keep {
		blob, err := s.hold(ctx, sha)
		if err != nil {
			return err
		}
		defer blob.release()
		var used int64
		if err := s.db.QueryRowContext(ctx, `SELECT bytes FROM checkpoints WHERE id = ?`, id).Scan(&used); err != nil {
			return fmt.Errorf("measure checkpoint: %w", err)
		}
		if keep = used+size <= s.limits.CheckpointBytes; keep {
			if _, err := s.writeBlob(ctx, blob, after.Content); err != nil {
				return err
			}
		}
	}
	err := s.tx(ctx, func(tx *sql.Tx) error {
		if _, err := tx.ExecContext(ctx, `UPDATE checkpoint_files SET after_known = 1, exists_after = ?, after_sha = ?, after_blob = ?,
			size_after = ?, sensitive = ?, is_binary = is_binary OR ? WHERE checkpoint_id = ? AND path = ?`, after.Exists, sha,
			sql.NullString{String: sha, Valid: keep}, size, sensitive, IsBinary(after.Content), id, f.Path); err != nil {
			return err
		}
		if !keep {
			return nil
		}
		_, err := tx.ExecContext(ctx, `UPDATE checkpoints SET bytes = bytes + ? WHERE id = ?`, size, id)
		return err
	})
	if err != nil {
		return fmt.Errorf("record result in checkpoint: %w", err)
	}
	return nil
}

// sealAbandoned seals the checkpoints a stopped server left open.
func (s *Store) sealAbandoned() error {
	if _, err := s.db.Exec(`UPDATE checkpoints SET state = 'sealed', interrupted = 1, sealed_at = ? WHERE state = 'open'`, millis(s.now())); err != nil {
		return fmt.Errorf("seal abandoned checkpoints: %w", err)
	}
	return nil
}

const checkpointColumns = `id, ws, turn, label, state, claimed, commands, truncated, interrupted, unlisted, created_at, sealed_at,
	(SELECT COUNT(*) FROM checkpoint_files WHERE checkpoint_id = checkpoints.id)`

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
		after_sha, after_blob IS NOT NULL, size_after, sensitive, is_binary, restored FROM checkpoint_files WHERE checkpoint_id = ? ORDER BY path`, id)
	if err != nil {
		return Checkpoint{}, fmt.Errorf("list files of checkpoint: %w", err)
	}
	defer rows.Close()
	c.Files = []CheckpointFile{}
	for rows.Next() {
		var f CheckpointFile
		var mode uint32
		if err := rows.Scan(&f.Path, &f.From, &f.Existed, &f.BeforeSHA, &f.SizeBefore, &mode, &f.AfterKnown, &f.Exists, &f.AfterSHA,
			&f.AfterKept, &f.SizeAfter, &f.Sensitive, &f.Binary, &f.Restored); err != nil {
			return Checkpoint{}, fmt.Errorf("read file of checkpoint: %w", err)
		}
		f.Mode = fs.FileMode(mode)
		f.Kind = f.kind()
		f.Restorable = !f.Existed || f.BeforeSHA != ""
		c.Files = append(c.Files, f)
	}
	if err := rows.Err(); err != nil {
		return Checkpoint{}, fmt.Errorf("list files of checkpoint: %w", err)
	}
	c.FileCount = len(c.Files)
	return c, nil
}

func (f CheckpointFile) kind() FileKind {
	switch {
	case f.Existed && f.AfterKnown && !f.Exists:
		return FileDeleted
	case f.Existed:
		return FileModified
	case f.From != "":
		return FileMoved
	}
	return FileCreated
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
		_, err = tx.ExecContext(ctx, `UPDATE checkpoints SET state = 'restored' WHERE id = ? AND NOT EXISTS (SELECT 1 FROM checkpoint_files
			WHERE checkpoint_id = checkpoints.id AND restored = 0 AND (existed = 0 OR before_sha IS NOT NULL))`, id)
		return err
	})
	if err != nil {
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
