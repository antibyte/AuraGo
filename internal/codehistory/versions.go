package codehistory

import (
	"context"
	"database/sql"
	"errors"
	"fmt"
	"io/fs"
	"sync"
	"time"
)

// Source says why a version exists.
type Source string

const (
	// SourceSave is a save in the editor. Saves in quick succession become one version.
	SourceSave Source = "save"
	// SourceBaseline is content found on disk that Code Studio was about to replace.
	SourceBaseline Source = "baseline"
	// SourceRestore is a version brought back; its label is the time of that version.
	SourceRestore Source = "restore"
	// SourceAgent is a file written by the agent.
	SourceAgent Source = "agent"
	// SourceCheckpoint is a file written by undoing an agent turn.
	SourceCheckpoint Source = "checkpoint"
)

func (s Source) valid() bool {
	switch s {
	case SourceSave, SourceBaseline, SourceRestore, SourceAgent, SourceCheckpoint:
		return true
	}
	return false
}

// Skip says why the history does not keep a file. Empty means that it does.
type Skip string

const (
	SkipSecret Skip = "secret" // the path or a private key in the content
	SkipLarge  Skip = "large"
	SkipBinary Skip = "binary"
)

// Version is one state of a file. An ID always means the same content.
type Version struct {
	ID        string    `json:"id"`
	Path      string    `json:"path"`
	SHA       string    `json:"sha"` // SHA-256 of the content
	Size      int64     `json:"size"`
	Source    Source    `json:"source"`
	Label     string    `json:"label"`
	CreatedAt time.Time `json:"created_at"`
	// Kept: the store promises this version, see NewVersion.Keep.
	Kept bool `json:"-"`
	// Mode is what the file was allowed, 0 if nobody knows. A file that is gone gets it back.
	Mode fs.FileMode `json:"-"`
}

// NewVersion is what Record stores.
type NewVersion struct {
	Workspace string
	Path      string // virtual path below /workspace
	RealPath  string // without links in the folders above, if known; it may not name a secret either
	Content   []byte
	Source    Source
	Label     string
	Mode      fs.FileMode // its permissions, if known
	// Keep asks for a promise, for content that is about to go: whatever is saved, deleted
	// or pruned, the version stays for the age limit from now on. Only a clean-up that the
	// user orders and a new name of the file that sounds like a secret end it earlier. The
	// store refuses when it holds too many promises: Version.Kept of the answer is false
	// then, and the content becomes an ordinary version.
	Keep bool
}

// promised is the SQL condition "this version must stay". Its argument is the age limit.
const promised = `(kept = 1 AND created_at >= ?)`

// Skipped returns why a file with this path and content gets no version.
func (s *Store) Skipped(path string, content []byte) Skip {
	switch {
	case IsSensitivePath(path):
		return SkipSecret
	case int64(len(content)) > s.limits.VersionBytes:
		return SkipLarge
	case IsBinary(content):
		return SkipBinary
	case HasPrivateKey(string(content)):
		return SkipSecret
	}
	return ""
}

const versionColumns = `id, path, sha, size, source, label, created_at, kept, mode`

func scanVersion(row interface{ Scan(...any) error }) (Version, error) {
	var v Version
	var created int64
	var mode uint32
	err := row.Scan(&v.ID, &v.Path, &v.SHA, &v.Size, &v.Source, &v.Label, &created, &v.Kept, &mode)
	v.CreatedAt, v.Mode = fromMillis(created), fs.FileMode(mode)
	return v, err
}

// Record stores a new state of a file. It returns the version that stands for the content
// now, which is the newest one if nothing changed, or the reason why the file gets none.
// The version survives a crash of the program at once, and a power failure after Sync.
func (s *Store) Record(ctx context.Context, v NewVersion) (Version, Skip, error) {
	if v.Workspace == "" || v.Path == "" || !v.Source.valid() {
		return Version{}, "", errors.New("code history version needs a workspace, a path and a known source")
	}
	skip := s.Skipped(v.Path, v.Content)
	if IsSensitivePath(v.RealPath) {
		skip = SkipSecret
	}
	if skip != "" {
		return Version{}, skip, s.noteSkipped(ctx, v.Workspace, v.Path, skip)
	}
	sha := SHA256(v.Content)
	blob, err := s.hold(ctx, sha)
	if err != nil {
		return Version{}, "", err
	}
	release := sync.OnceFunc(blob.release)
	defer release()
	// Saving an unchanged file is common: find out before anything is compressed or written.
	if !v.Keep {
		if same, err := s.unchanged(ctx, s.db, v, sha); err != nil {
			return Version{}, "", err
		} else if same.ID != "" {
			return same, "", s.markKept(ctx, s.db, v.Workspace, v.Path)
		}
	}
	stored, err := s.writeBlob(ctx, blob, v.Content)
	if err != nil {
		return Version{}, "", err
	}
	var recorded Version
	var freed []string
	err = s.tx(ctx, func(tx *sql.Tx) error {
		recorded, freed, err = s.insertVersion(ctx, tx, v, sha)
		return err
	})
	if err != nil {
		return Version{}, "", fmt.Errorf("record code history version: %w", err)
	}
	s.unsynced.Store(true)
	release()
	// The version is safe from here on. A clean-up that fails is repeated by the next prune.
	if err := s.removeUnused(ctx, freed); err != nil {
		s.logger.Warn("Code Studio history clean-up failed", "error", err)
	}
	if s.addUsage(v.Workspace, stored) {
		if err := s.capWorkspace(ctx, v.Workspace); err != nil {
			s.logger.Warn("Code Studio history could not enforce its size limit", "error", err)
		}
	}
	return recorded, "", nil
}

type queryer interface {
	QueryRowContext(ctx context.Context, query string, args ...any) *sql.Row
	ExecContext(ctx context.Context, query string, args ...any) (sql.Result, error)
}

// unchanged returns the newest version if it holds the content. An older one does not do:
// what came after it could still be merged away, although it was on the disk as well.
func (s *Store) unchanged(ctx context.Context, q queryer, v NewVersion, sha string) (Version, error) {
	found, err := scanVersion(q.QueryRowContext(ctx, `SELECT `+versionColumns+` FROM
		(SELECT * FROM versions WHERE ws = ? AND path = ? ORDER BY seq DESC LIMIT 1) WHERE sha = ?`, v.Workspace, v.Path, sha))
	if errors.Is(err, sql.ErrNoRows) {
		return Version{}, nil
	}
	return found, err
}

// mayPromise reports whether the promises of the workspace, with this content among them,
// stay below their limit. Without one they would take the whole space of the workspace,
// and every ordinary version would go at once.
func (s *Store) mayPromise(ctx context.Context, tx *sql.Tx, ws, sha string, cutoff int64) (bool, error) {
	var used int64
	err := tx.QueryRowContext(ctx, `SELECT SUM(stored) FROM blobs WHERE sha = ? OR sha IN
		(SELECT sha FROM versions WHERE ws = ? AND `+promised+`)`, sha, ws, cutoff).Scan(&used)
	return used <= s.limits.KeptBytes, err
}

func (s *Store) markAlive(ctx context.Context, q queryer, ws, path string) error {
	_, err := q.ExecContext(ctx, `UPDATE versions SET deleted = 0 WHERE ws = ? AND path = ? AND deleted = 1`, ws, path)
	return err
}

// markKept notes that the file exists and that its last state is in the history.
func (s *Store) markKept(ctx context.Context, q queryer, ws, path string) error {
	if err := s.markAlive(ctx, q, ws, path); err != nil {
		return err
	}
	_, err := q.ExecContext(ctx, `DELETE FROM skipped WHERE ws = ? AND path = ?`, ws, path)
	return err
}

func (s *Store) insertVersion(ctx context.Context, tx *sql.Tx, v NewVersion, sha string) (Version, []string, error) {
	now := s.now()
	cutoff := millis(now.Add(-s.limits.VersionAge))
	keep := false
	if v.Keep {
		var err error
		if keep, err = s.mayPromise(ctx, tx, v.Workspace, sha, cutoff); err != nil {
			return Version{}, nil, err
		}
	}
	var freed []string
	mergeFrom := millis(now)
	if v.Source == SourceSave {
		// The window starts with the first save it covers. Measured from the previous save,
		// an hour of typing with autosave would leave a single version.
		var seq, start int64
		var old string
		err := tx.QueryRowContext(ctx, `SELECT seq, sha, merge_from FROM (SELECT * FROM versions WHERE ws = ? AND path = ? ORDER BY seq DESC LIMIT 1)
			WHERE source = ? AND merge_from > ? AND merge_from <= ?`, v.Workspace, v.Path, SourceSave,
			millis(now.Add(-s.limits.MergeWindow)), millis(now)).Scan(&seq, &old, &start)
		switch {
		case err == nil && old != sha:
			if _, err := tx.ExecContext(ctx, `DELETE FROM versions WHERE seq = ?`, seq); err != nil {
				return Version{}, nil, err
			}
			freed, mergeFrom = append(freed, old), start
		case err != nil && !errors.Is(err, sql.ErrNoRows):
			return Version{}, nil, err
		}
	}
	// Asked again inside the transaction: another save may have come first, and after a
	// merge the version before it may hold the same content (the change was undone).
	same, err := s.unchanged(ctx, tx, v, sha)
	if err != nil {
		return Version{}, nil, err
	}
	if err := s.markKept(ctx, tx, v.Workspace, v.Path); err != nil {
		return Version{}, nil, err
	}
	if same.ID != "" && (!keep || same.Kept) {
		if same.Kept = keep; keep { // a conflict that comes again does not fill the list
			same.CreatedAt, same.Mode = fromMillis(millis(now)), v.Mode.Perm()
			_, err = tx.ExecContext(ctx, `UPDATE versions SET created_at = ?, mode = ? WHERE id = ?`, millis(now), uint32(same.Mode), same.ID)
		}
		return same, freed, err
	}
	recorded := Version{ID: newID(), Path: v.Path, SHA: sha, Size: int64(len(v.Content)), Source: v.Source, Label: v.Label,
		CreatedAt: fromMillis(millis(now)), Kept: keep, Mode: v.Mode.Perm()}
	if _, err := tx.ExecContext(ctx, `INSERT INTO versions (id, ws, path, sha, size, source, label, created_at, merge_from, kept, mode)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`, recorded.ID, v.Workspace, v.Path, sha, recorded.Size, v.Source, v.Label, millis(now), mergeFrom, keep, uint32(recorded.Mode)); err != nil {
		return Version{}, nil, err
	}
	dropped, err := scanStrings(tx.QueryContext(ctx, `DELETE FROM versions WHERE ws = ? AND path = ? AND NOT `+promised+` AND seq <=
		(SELECT seq FROM versions WHERE ws = ? AND path = ? ORDER BY seq DESC LIMIT 1 OFFSET ?) RETURNING sha`,
		v.Workspace, v.Path, cutoff, v.Workspace, v.Path, s.limits.VersionsPerFile))
	return recorded, append(freed, dropped...), err
}

func (s *Store) noteSkipped(ctx context.Context, ws, path string, reason Skip) error {
	_, err := s.db.ExecContext(ctx, `INSERT INTO skipped (ws, path, reason, at) VALUES (?, ?, ?, ?)
		ON CONFLICT(ws, path) DO UPDATE SET reason = excluded.reason, at = excluded.at`, ws, path, reason, millis(s.now()))
	if err != nil {
		return fmt.Errorf("note skipped file: %w", err)
	}
	return nil
}

// List returns the versions of one file, newest first, and why its last state has none.
// A limit of 0 returns all.
func (s *Store) List(ctx context.Context, ws, path string, limit int) ([]Version, Skip, error) {
	if limit <= 0 {
		limit = -1
	}
	rows, err := s.db.QueryContext(ctx, `SELECT `+versionColumns+` FROM versions WHERE ws = ? AND path = ? ORDER BY seq DESC LIMIT ?`, ws, path, limit)
	if err != nil {
		return nil, "", fmt.Errorf("list code history versions: %w", err)
	}
	defer rows.Close()
	versions := []Version{}
	for rows.Next() {
		v, err := scanVersion(rows)
		if err != nil {
			return nil, "", fmt.Errorf("read code history version: %w", err)
		}
		versions = append(versions, v)
	}
	if err := rows.Err(); err != nil {
		return nil, "", fmt.Errorf("list code history versions: %w", err)
	}
	if IsSensitivePath(path) {
		return versions, SkipSecret, nil
	}
	var skip Skip
	err = s.db.QueryRowContext(ctx, `SELECT reason FROM skipped WHERE ws = ? AND path = ?`, ws, path).Scan(&skip)
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return nil, "", fmt.Errorf("find skipped file: %w", err)
	}
	return versions, skip, nil
}

// Get returns one version of the workspace with its content. ErrNotFound covers versions
// of other workspaces; ErrBlobDamaged means that the content is lost.
func (s *Store) Get(ctx context.Context, ws, id string) (Version, []byte, error) {
	v, err := scanVersion(s.db.QueryRowContext(ctx, `SELECT `+versionColumns+` FROM versions WHERE ws = ? AND id = ?`, ws, id))
	if errors.Is(err, sql.ErrNoRows) {
		return Version{}, nil, ErrNotFound
	}
	if err != nil {
		return Version{}, nil, fmt.Errorf("find code history version: %w", err)
	}
	content, err := s.GetBlob(ctx, v.SHA)
	if errors.Is(err, ErrBlobNotFound) { // removed since the first query
		return Version{}, nil, ErrNotFound
	}
	return v, content, err
}

// RenamePath moves the versions of a file, or of everything in a folder, to a new path.
// Versions that would end up under a sensitive path are deleted.
func (s *Store) RenamePath(ctx context.Context, ws, from, to string) error {
	if from == to {
		return nil
	}
	var freed []string
	err := s.tx(ctx, func(tx *sql.Tx) error {
		// The moved file is the current one at its new path, so its versions must be the
		// newest there, even if the file it replaced was saved later.
		replacing, err := scanInts(tx.QueryContext(ctx, `SELECT seq FROM versions AS moved WHERE ws = ? AND `+underPath("path")+`
			AND EXISTS (SELECT 1 FROM versions WHERE ws = moved.ws AND path = ? || substr(moved.path, length(?) + 1)) ORDER BY seq`,
			append(append([]any{ws}, pathRange(from)...), to, from)...))
		if err != nil {
			return err
		}
		for _, seq := range replacing {
			if _, err := tx.ExecContext(ctx, `UPDATE versions SET seq = (SELECT MAX(seq) FROM versions) + 1 WHERE seq = ?`, seq); err != nil {
				return err
			}
		}
		const moveRows = ` SET path = ? || substr(path, length(?) + 1) WHERE ws = ? AND `
		moved := append([]any{to, from, ws}, pathRange(from)...)
		if err := s.markAlive(ctx, tx, ws, from); err != nil { // what can be moved exists
			return err
		}
		if _, err := tx.ExecContext(ctx, `UPDATE versions`+moveRows+underPath("path"), moved...); err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, `UPDATE OR REPLACE skipped`+moveRows+underPath("path"), moved...); err != nil {
			return err
		}
		if _, err := tx.ExecContext(ctx, `UPDATE versions SET deleted = 0 WHERE ws = ? AND deleted = 1 AND path IN
			(SELECT path FROM versions WHERE ws = ? AND deleted = 0 AND `+underPath("path")+`)`,
			append([]any{ws, ws}, pathRange(to)...)...); err != nil {
			return err
		}
		paths, err := scanStrings(tx.QueryContext(ctx, `SELECT DISTINCT path FROM versions WHERE ws = ? AND `+underPath("path"),
			append([]any{ws}, pathRange(to)...)...))
		if err != nil {
			return err
		}
		for _, path := range paths {
			if !IsSensitivePath(path) {
				continue
			}
			shas, err := scanStrings(tx.QueryContext(ctx, `DELETE FROM versions WHERE ws = ? AND path = ? RETURNING sha`, ws, path))
			if err != nil {
				return err
			}
			freed = append(freed, shas...)
		}
		return nil
	})
	if err != nil {
		return fmt.Errorf("rename in code history: %w", err)
	}
	return s.removeUnused(ctx, freed)
}

// MarkDeleted notes that a file or folder was deleted. Its versions stay until they are
// too old; after that, even the newest one goes.
func (s *Store) MarkDeleted(ctx context.Context, ws, path string) error {
	_, err := s.db.ExecContext(ctx, `UPDATE versions SET deleted = 1 WHERE ws = ? AND `+underPath("path"),
		append([]any{ws}, pathRange(path)...)...)
	if err != nil {
		return fmt.Errorf("mark deleted file in code history: %w", err)
	}
	return nil
}

// ClearVersions deletes the versions of a file or folder and returns their number. The
// empty path means the whole workspace. Checkpoints stay.
func (s *Store) ClearVersions(ctx context.Context, ws, path string) (int, error) {
	where, args := `ws = ?`, []any{ws}
	if path != "" {
		where, args = where+` AND `+underPath("path"), append(args, pathRange(path)...)
	}
	var freed []string
	err := s.tx(ctx, func(tx *sql.Tx) (err error) {
		if freed, err = scanStrings(tx.QueryContext(ctx, `DELETE FROM versions WHERE `+where+` RETURNING sha`, args...)); err != nil {
			return err
		}
		_, err = tx.ExecContext(ctx, `DELETE FROM skipped WHERE `+where, args...)
		return err
	})
	if err != nil {
		return 0, fmt.Errorf("delete code history: %w", err)
	}
	return len(freed), s.removeUnused(ctx, freed)
}

// PurgeWorkspace deletes everything the store holds for a workspace, checkpoints included.
func (s *Store) PurgeWorkspace(ctx context.Context, ws string) error {
	if _, err := s.ClearVersions(ctx, ws, ""); err != nil {
		return err
	}
	s.mu.Lock()
	delete(s.usage, ws)
	s.mu.Unlock()
	return s.deleteCheckpoints(ctx, `ws = ?`, ws)
}

// Workspaces returns the IDs of all workspaces the store holds something for.
func (s *Store) Workspaces(ctx context.Context) ([]string, error) {
	ids, err := scanStrings(s.db.QueryContext(ctx, `SELECT ws FROM versions UNION SELECT ws FROM skipped UNION SELECT ws FROM checkpoints`))
	if err != nil {
		return nil, fmt.Errorf("list workspaces of the code history: %w", err)
	}
	return ids, nil
}

func scanInts(rows *sql.Rows, err error) ([]int64, error) {
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []int64
	for rows.Next() {
		var value int64
		if err := rows.Scan(&value); err != nil {
			return nil, err
		}
		out = append(out, value)
	}
	return out, rows.Err()
}

// RecoveryItem names a comparison source. Content still goes through the individual version or checkpoint reader.
type RecoveryItem struct {
	Kind      string    `json:"kind"`
	ID        string    `json:"id"`
	Path      string    `json:"path"`
	Label     string    `json:"label"`
	CreatedAt time.Time `json:"created_at"`
}

// Recovery searches workspace metadata, including versions of files no longer on disk.
func (s *Store) Recovery(ctx context.Context, ws, query string) ([]RecoveryItem, bool, error) {
	const limit = 200
	rows, err := s.db.QueryContext(ctx, `SELECT kind, id, path, label, at FROM (
		SELECT 'history' AS kind, id, path, label, created_at AS at FROM versions WHERE ws = ?
		UNION ALL
		SELECT 'checkpoint', c.id, f.path, c.label, c.sealed_at FROM checkpoints c JOIN checkpoint_files f ON c.id = f.checkpoint_id
		WHERE c.ws = ? AND c.state <> ? AND f.sensitive = 0 AND f.is_binary = 0
		AND f.type_before <> ? AND f.type_after <> ?
	) WHERE instr(lower(path || ' ' || label), lower(?)) > 0
	ORDER BY at DESC, id, path LIMIT ?`, ws, ws, CheckpointOpen, TypeFolder, TypeFolder, query, limit+1)
	if err != nil {
		return nil, false, fmt.Errorf("search recovery items: %w", err)
	}
	defer rows.Close()
	items := []RecoveryItem{}
	for rows.Next() {
		var item RecoveryItem
		var at int64
		if err := rows.Scan(&item.Kind, &item.ID, &item.Path, &item.Label, &at); err != nil {
			return nil, false, fmt.Errorf("read recovery item: %w", err)
		}
		if len(items) == limit {
			return items, true, nil
		}
		item.CreatedAt = fromMillis(at)
		items = append(items, item)
	}
	return items, false, rows.Err()
}
