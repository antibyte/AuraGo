package codehistory

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"io/fs"
)

// CheckpointFile is one changed file. While AfterKnown is false, Exists, AfterSHA and
// SizeAfter say nothing and Kind is a guess from the state before.
type CheckpointFile struct {
	Path       string
	From       string // where the turn moved the file from
	Carried    bool   // the file still has the content that From had before the turn
	Kind       FileKind
	Existed    bool
	TypeBefore FileType
	BeforeSHA  string // content before the turn, for GetBlob; empty if there was none or it was not kept
	SizeBefore int64
	Mode       fs.FileMode // before the turn; 0 if unknown
	AfterKnown bool
	Exists     bool
	TypeAfter  FileType
	AfterSHA   string // hash of the content after the turn; empty if it was not read
	AfterKept  bool   // GetBlob returns the content after the turn as well
	SizeAfter  int64
	ModeAfter  fs.FileMode // 0 if unknown
	// ModifiedAfter is the time of the last change in the unit of the caller, or 0.
	ModifiedAfter int64
	// Mixed says that somebody else changed the file between two changes of the turn.
	Mixed      bool
	Restorable bool // the state before can be brought back
	Sensitive  bool // the content must not be shown
	Binary     bool
	Restored   bool
	// Added and Deleted count the lines that the turn changed, for a moved file against the
	// content it had at From. They are nil until the checkpoint is sealed and where the
	// contents cannot be compared, see countFile.
	Added, Deleted *int
}

// BeforeFile is the state of a file that an agent turn is about to change.
type BeforeFile struct {
	Path    string
	From    string // set when the turn moves this file to Path
	Existed bool
	Type    FileType
	Mode    fs.FileMode
	Content []byte
	// Omitted says that the content of an existing file is not in Content, because it is
	// too large or could not be read. The file is listed but cannot be brought back.
	Omitted bool
	Size    int64 // of an omitted file
	// Carried says that the content is safe without being kept: the turn only moved the file.
	Carried bool
}

// AfterFile is the state of a file after the turn.
type AfterFile struct {
	Exists  bool
	Type    FileType
	Mode    fs.FileMode
	Content []byte
	// Omitted says that the content of an existing file is not in Content. SHA is then its
	// hash, if that is known.
	Omitted  bool
	SHA      string
	Size     int64
	Modified int64
	From     string // see CheckpointFile; empty leaves what RecordBefore noted
	Carried  bool
	Mixed    bool
}

func (f CheckpointFile) kind() FileKind {
	before := f.Existed && f.TypeBefore != TypeFolder
	after := f.Exists && f.TypeAfter != TypeFolder
	switch {
	case before && f.AfterKnown && !after, f.FolderOnly() && f.Existed:
		return FileDeleted
	case before:
		return FileModified
	case f.From != "":
		return FileMoved
	}
	return FileCreated
}

// FolderOnly reports whether there is a folder and no file at the path, before or after.
func (f CheckpointFile) FolderOnly() bool {
	if !f.Existed && !f.Exists {
		return false
	}
	return (!f.Existed || f.TypeBefore == TypeFolder) && (!f.Exists || f.TypeAfter == TypeFolder)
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
	hasContent := f.Existed && f.Type != TypeFolder
	keep := hasContent && !f.Omitted && size <= s.limits.CheckpointFileBytes
	if hasContent && f.Omitted {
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
			(checkpoint_id, path, from_path, existed, type_before, before_sha, size_before, mode, sensitive, is_binary) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
			id, f.Path, f.From, f.Existed, f.Type, sql.NullString{String: sha, Valid: keep}, size, uint32(f.Mode.Perm()),
			IsSensitivePath(f.Path) || HasPrivateKey(string(f.Content)), IsBinary(f.Content))
		if err != nil {
			return err
		}
		if n, _ := added.RowsAffected(); n == 0 || !hasContent || !keep && f.Carried {
			return nil // another call was first, or there is no content to miss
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

// hasRoom reports whether the checkpoint can keep one more content of this size. Contents
// after the turn do not count: they must not take the place of what the undo needs.
func (s *Store) hasRoom(ctx context.Context, q queryer, id string, size int64) (bool, error) {
	var kept int
	var used int64
	err := q.QueryRowContext(ctx, `SELECT COUNT(*), COALESCE(SUM(size_before), 0) FROM checkpoint_files WHERE checkpoint_id = ? AND before_sha IS NOT NULL`,
		id).Scan(&kept, &used)
	if err != nil {
		return false, fmt.Errorf("measure checkpoint: %w", err)
	}
	return kept < s.limits.CheckpointFiles && used+size <= s.limits.CheckpointBytes, nil
}

// RecordAfter stores the state that the turn gave a file, while the turn still runs. The
// last call counts. A file that is as it was before the turn is dropped.
func (s *Store) RecordAfter(ctx context.Context, ws, id, path string, after AfterFile) error {
	switch state, err := s.checkpointState(ctx, s.db, ws, id); {
	case err != nil:
		return err
	case state != CheckpointOpen:
		return ErrCheckpointSealed
	}
	f := CheckpointFile{Path: path}
	var mode uint32
	err := s.db.QueryRowContext(ctx, `SELECT existed, type_before, COALESCE(before_sha, ''), size_before, mode, after_sha, after_blob IS NOT NULL,
		size_after, sensitive FROM checkpoint_files WHERE checkpoint_id = ? AND path = ?`, id, path).Scan(&f.Existed, &f.TypeBefore, &f.BeforeSHA,
		&f.SizeBefore, &mode, &f.AfterSHA, &f.AfterKept, &f.SizeAfter, &f.Sensitive)
	if errors.Is(err, sql.ErrNoRows) {
		return nil // beyond the list, and counted by RecordBefore
	}
	if err != nil {
		return fmt.Errorf("find file of checkpoint: %w", err)
	}
	f.Mode = fs.FileMode(mode)
	return s.recordAfter(ctx, id, f, after)
}

// ForgetFile drops a file from an open checkpoint, because the turn has taken its change
// back. The next RecordBefore counts as the first one.
func (s *Store) ForgetFile(ctx context.Context, ws, id, path string) error {
	switch state, err := s.checkpointState(ctx, s.db, ws, id); {
	case err != nil:
		return err
	case state != CheckpointOpen:
		return ErrCheckpointSealed
	}
	f := CheckpointFile{Path: path}
	err := s.db.QueryRowContext(ctx, `SELECT COALESCE(before_sha, ''), size_before, after_sha, after_blob IS NOT NULL, size_after
		FROM checkpoint_files WHERE checkpoint_id = ? AND path = ?`, id, path).Scan(&f.BeforeSHA, &f.SizeBefore, &f.AfterSHA, &f.AfterKept, &f.SizeAfter)
	if errors.Is(err, sql.ErrNoRows) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("find file of checkpoint: %w", err)
	}
	return s.dropFile(ctx, id, f)
}

func (s *Store) dropFile(ctx context.Context, id string, f CheckpointFile) error {
	freed, used := []string{}, int64(0)
	if f.AfterKept {
		freed, used = append(freed, f.AfterSHA), f.SizeAfter
	}
	if f.BeforeSHA != "" {
		freed, used = append(freed, f.BeforeSHA), used+f.SizeBefore
	}
	err := s.tx(ctx, func(tx *sql.Tx) error {
		if _, err := tx.ExecContext(ctx, `DELETE FROM checkpoint_files WHERE checkpoint_id = ? AND path = ?`, id, f.Path); err != nil {
			return err
		}
		_, err := tx.ExecContext(ctx, `UPDATE checkpoints SET bytes = bytes - ? WHERE id = ?`, used, id)
		return err
	})
	if err != nil {
		return fmt.Errorf("drop unchanged file of checkpoint: %w", err)
	}
	return s.removeUnused(ctx, freed)
}

func (s *Store) recordAfter(ctx context.Context, id string, f CheckpointFile, after AfterFile) error {
	hasContent := after.Exists && after.Type != TypeFolder
	sha, size := "", after.Size
	if hasContent && after.Omitted {
		sha = after.SHA
	} else if hasContent {
		sha, size = SHA256(after.Content), int64(len(after.Content))
	}
	if !hasContent {
		size = 0
	}
	if f.unchanged(after, sha) {
		return s.dropFile(ctx, id, f)
	}
	freed, used := []string{}, int64(0) // what the row held so far
	if f.AfterKept {
		freed, used = append(freed, f.AfterSHA), f.SizeAfter
	}
	// The content after the turn shows what the agent did even if the user edits on. It is
	// a convenience: secrets and whatever goes beyond the limits are only hashed.
	sensitive := f.Sensitive || HasPrivateKey(string(after.Content))
	keep := sha != "" && !sensitive && !after.Omitted && size <= s.limits.CheckpointFileBytes
	if after.Omitted && f.AfterKept && f.AfterSHA == sha {
		keep = true // still there from the last call
	} else if keep {
		blob, err := s.hold(ctx, sha)
		if err != nil {
			return err
		}
		defer blob.release()
		var held int64
		if err := s.db.QueryRowContext(ctx, `SELECT bytes FROM checkpoints WHERE id = ?`, id).Scan(&held); err != nil {
			return fmt.Errorf("measure checkpoint: %w", err)
		}
		if keep = held-used+size <= s.limits.CheckpointBytes; keep {
			if _, err := s.writeBlob(ctx, blob, after.Content); err != nil {
				return err
			}
		}
	}
	err := s.tx(ctx, func(tx *sql.Tx) error {
		if _, err := tx.ExecContext(ctx, `UPDATE checkpoint_files SET after_known = 1, exists_after = ?, type_after = ?, after_sha = ?, after_blob = ?,
			size_after = ?, mode_after = ?, modified_after = ?, mixed = mixed OR ?, carried = ?, from_path = CASE WHEN ? <> '' THEN ? ELSE from_path END,
			sensitive = ?, is_binary = is_binary OR ? WHERE checkpoint_id = ? AND path = ?`, after.Exists, after.Type, sha,
			sql.NullString{String: sha, Valid: keep}, size, uint32(after.Mode.Perm()), after.Modified, after.Mixed, after.Carried, after.From, after.From,
			sensitive, IsBinary(after.Content), id, f.Path); err != nil {
			return err
		}
		kept := int64(0)
		if keep {
			kept = size
		}
		_, err := tx.ExecContext(ctx, `UPDATE checkpoints SET bytes = bytes + ? WHERE id = ?`, kept-used, id)
		return err
	})
	if err != nil {
		return fmt.Errorf("record result in checkpoint: %w", err)
	}
	if len(freed) > 0 && !(keep && freed[0] == sha) {
		return s.removeUnused(ctx, freed)
	}
	return nil
}

// unchanged reports whether the turn left the file as it was. sha is the hash of after.
func (f CheckpointFile) unchanged(after AfterFile, sha string) bool {
	switch {
	case after.Mixed || f.Existed != after.Exists:
		return false
	case !f.Existed:
		return true
	case f.TypeBefore != after.Type:
		return false
	case f.TypeBefore == TypeFolder:
		return true
	}
	sameMode := f.Mode == 0 || after.Mode == 0 || f.Mode == after.Mode.Perm()
	return sha != "" && sha == f.BeforeSHA && sameMode
}
