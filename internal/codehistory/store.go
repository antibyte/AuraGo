package codehistory

import (
	"context"
	"crypto/rand"
	"database/sql"
	"errors"
	"fmt"
	"log/slog"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"aurago/internal/dbutil"
	"aurago/internal/fileutil"

	_ "modernc.org/sqlite"
)

const (
	schemaVersion = 6
	historyDBName = "history.db"
	blobDirName   = "blobs"
	// inlineBytes is the largest compressed content that is kept in the database. Its log
	// brings many contents to the disk with one sync, while every file needs its own, and
	// an agent turn can change hundreds.
	inlineBytes     = 256 << 10
	pruneInterval   = time.Hour
	pruneHysteresis = 10 // a full workspace is pruned to cap - cap/10, not to the exact cap
)

var (
	// ErrNotFound means the workspace has no such version or checkpoint.
	ErrNotFound = errors.New("code history entry not found")
	// ErrBlobNotFound means the store holds no content with this hash.
	ErrBlobNotFound = errors.New("code history content not found")
	// ErrBlobDamaged means the content is lost: its file is gone or does not match its hash.
	ErrBlobDamaged = errors.New("code history content is damaged")
	// ErrCheckpointSealed means the checkpoint takes no more files.
	ErrCheckpointSealed = errors.New("checkpoint is sealed")
	// ErrCheckpointUsed means another agent turn already claimed the checkpoint.
	ErrCheckpointUsed = errors.New("checkpoint is already used")
)

// Limits bounds what the store keeps.
type Limits struct {
	VersionBytes    int64         // largest file kept as a version
	VersionsPerFile int           // oldest first
	VersionAge      time.Duration // the newest version of an existing file stays
	WorkspaceBytes  int64         // disk space of all versions of one workspace
	KeptBytes       int64         // the part of it that promises may take, see NewVersion.Keep
	MergeWindow     time.Duration // saves within this time become one version

	CheckpointFiles         int           // files whose content a checkpoint keeps
	CheckpointListed        int           // files a checkpoint names at all
	CheckpointFileBytes     int64         // largest file a checkpoint keeps
	CheckpointBytes         int64         // content of one checkpoint
	CheckpointsPerWorkspace int           // oldest first
	CheckpointAge           time.Duration // from its creation
}

// DefaultLimits are the limits of Code Studio.
func DefaultLimits() Limits {
	return Limits{
		VersionBytes:    1 << 20,
		VersionsPerFile: 100,
		VersionAge:      30 * 24 * time.Hour,
		WorkspaceBytes:  256 << 20,
		KeptBytes:       128 << 20,
		MergeWindow:     time.Minute,

		CheckpointFiles:         500,
		CheckpointListed:        5000,
		CheckpointFileBytes:     2 << 20,
		CheckpointBytes:         64 << 20,
		CheckpointsPerWorkspace: 10,
		CheckpointAge:           7 * 24 * time.Hour,
	}
}

// Store holds file versions and agent checkpoints of all workspaces in SQLite. Contents
// are compressed and known by their hash; large ones are files next to the database. It is
// safe for concurrent use. No lock is held while a file is read, compressed or written.
type Store struct {
	db     *sql.DB
	blobs  string
	limits Limits
	inline int // see inlineBytes
	now    func() time.Time
	logger *slog.Logger

	writing  chan struct{} // holds one: the transaction that runs, see tx
	syncing  sync.Mutex
	unsynced atomic.Bool // a version may not be on the disk yet, see Sync

	mu         sync.Mutex
	inUse      map[string]*blobUse // blobs being written, read or removed right now
	usage      map[string]int64    // workspace -> disk space of its versions, never below the truth
	lastPrune  time.Time
	reconciled bool
}

const schema = `
CREATE TABLE IF NOT EXISTS blobs (
	sha TEXT PRIMARY KEY,
	size INTEGER NOT NULL,
	stored INTEGER NOT NULL,
	kept_until INTEGER NOT NULL DEFAULT 0
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS contents (
	sha TEXT PRIMARY KEY REFERENCES blobs(sha) ON DELETE CASCADE,
	data BLOB NOT NULL
);
CREATE TABLE IF NOT EXISTS syncs (id INTEGER PRIMARY KEY, count INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS versions (
	seq INTEGER PRIMARY KEY AUTOINCREMENT,
	id TEXT NOT NULL UNIQUE,
	ws TEXT NOT NULL,
	path TEXT NOT NULL,
	sha TEXT NOT NULL REFERENCES blobs(sha),
	size INTEGER NOT NULL,
	source TEXT NOT NULL,
	label TEXT NOT NULL DEFAULT '',
	created_at INTEGER NOT NULL,
	merge_from INTEGER NOT NULL,
	deleted INTEGER NOT NULL DEFAULT 0,
	kept INTEGER NOT NULL DEFAULT 0,
	mode INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS versions_path ON versions(ws, path, seq);
CREATE INDEX IF NOT EXISTS versions_sha ON versions(sha);
CREATE INDEX IF NOT EXISTS versions_age ON versions(created_at);
CREATE TABLE IF NOT EXISTS skipped (
	ws TEXT NOT NULL,
	path TEXT NOT NULL,
	reason TEXT NOT NULL,
	at INTEGER NOT NULL,
	PRIMARY KEY (ws, path)
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS checkpoints (
	seq INTEGER PRIMARY KEY AUTOINCREMENT,
	id TEXT NOT NULL UNIQUE,
	ws TEXT NOT NULL,
	turn TEXT NOT NULL DEFAULT '',
	label TEXT NOT NULL DEFAULT '',
	state TEXT NOT NULL,
	claimed INTEGER NOT NULL DEFAULT 0,
	commands INTEGER NOT NULL DEFAULT 0,
	truncated INTEGER NOT NULL DEFAULT 0,
	interrupted INTEGER NOT NULL DEFAULT 0,
	unlisted INTEGER NOT NULL DEFAULT 0,
	bytes INTEGER NOT NULL DEFAULT 0,
	created_at INTEGER NOT NULL,
	sealed_at INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS checkpoints_ws ON checkpoints(ws, seq);
CREATE TABLE IF NOT EXISTS checkpoint_files (
	checkpoint_id TEXT NOT NULL REFERENCES checkpoints(id) ON DELETE CASCADE,
	path TEXT NOT NULL,
	from_path TEXT NOT NULL DEFAULT '',
	existed INTEGER NOT NULL,
	before_sha TEXT REFERENCES blobs(sha),
	size_before INTEGER NOT NULL DEFAULT 0,
	mode INTEGER NOT NULL DEFAULT 0,
	after_known INTEGER NOT NULL DEFAULT 0,
	exists_after INTEGER NOT NULL DEFAULT 0,
	after_sha TEXT NOT NULL DEFAULT '',
	after_blob TEXT REFERENCES blobs(sha),
	size_after INTEGER NOT NULL DEFAULT 0,
	sensitive INTEGER NOT NULL DEFAULT 0,
	is_binary INTEGER NOT NULL DEFAULT 0,
	restored INTEGER NOT NULL DEFAULT 0,
	type_before TEXT NOT NULL DEFAULT '',
	type_after TEXT NOT NULL DEFAULT '',
	mode_after INTEGER NOT NULL DEFAULT 0,
	modified_after INTEGER NOT NULL DEFAULT 0,
	mixed INTEGER NOT NULL DEFAULT 0,
	carried INTEGER NOT NULL DEFAULT 0,
	added INTEGER,
	deleted INTEGER,
	PRIMARY KEY (checkpoint_id, path)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS checkpoint_files_before ON checkpoint_files(before_sha);
CREATE INDEX IF NOT EXISTS checkpoint_files_after ON checkpoint_files(after_blob);
CREATE INDEX IF NOT EXISTS checkpoint_files_path ON checkpoint_files(path);`

// Open opens the store in dir and creates it if needed. The folder belongs to the store
// and is readable by the server's user only. Checkpoints that a crash left open are
// sealed. A damaged database is set aside together with its contents, in a folder that
// nobody cleans up, and the history starts empty.
func Open(dir string, logger *slog.Logger) (*Store, error) {
	if strings.TrimSpace(dir) == "" {
		return nil, errors.New("code history folder is required")
	}
	if logger == nil {
		logger = slog.New(slog.DiscardHandler)
	}
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return nil, fmt.Errorf("create code history folder: %w", err)
	}
	dir, err := filepath.EvalSymlinks(dir)
	if err != nil {
		return nil, fmt.Errorf("resolve code history folder: %w", err)
	}
	if err := fileutil.RestrictToOwner(dir); err != nil {
		return nil, fmt.Errorf("protect code history folder: %w", err)
	}
	dbPath := filepath.Join(dir, historyDBName)
	// SQLite gives its sidecar files the mode of the database file.
	f, err := os.OpenFile(dbPath, os.O_CREATE|os.O_RDWR, 0o600)
	if err != nil {
		return nil, fmt.Errorf("create code history database: %w", err)
	}
	_ = f.Close()
	if err := fileutil.RestrictToOwner(dbPath); err != nil {
		return nil, fmt.Errorf("protect code history database: %w", err)
	}
	db, err := dbutil.Open(dbPath, dbutil.WithOwnedRecovery(logger, blobDirName), dbutil.WithImmediateTransactions())
	if err != nil {
		return nil, fmt.Errorf("open code history database: %w", err)
	}
	blobs := filepath.Join(dir, blobDirName)
	if err := os.MkdirAll(blobs, 0o700); err != nil {
		_ = db.Close()
		return nil, fmt.Errorf("create code history content folder: %w", err)
	}
	s := &Store{db: db, blobs: blobs, limits: DefaultLimits(), inline: inlineBytes, now: time.Now, logger: logger,
		writing: make(chan struct{}, 1),
		inUse:   map[string]*blobUse{}, usage: map[string]int64{}}
	if err := s.initSchema(); err != nil {
		_ = db.Close()
		return nil, err
	}
	return s, nil
}

func (s *Store) initSchema() error {
	version, err := dbutil.GetUserVersion(s.db)
	if err != nil {
		return err
	}
	if version > schemaVersion {
		return fmt.Errorf("code history database has version %d, this build knows %d", version, schemaVersion)
	}
	if version < 3 {
		if err := s.enableShrinking(); err != nil {
			return err
		}
	}
	if _, err := s.db.Exec(schema); err != nil {
		return fmt.Errorf("create code history tables: %w", err)
	}
	missing := map[string]string{}
	if version == 1 {
		missing = map[string]string{"type_before": "TEXT NOT NULL DEFAULT ''", "type_after": "TEXT NOT NULL DEFAULT ''",
			"mode_after": "INTEGER NOT NULL DEFAULT 0", "modified_after": "INTEGER NOT NULL DEFAULT 0", "mixed": "INTEGER NOT NULL DEFAULT 0",
			"carried": "INTEGER NOT NULL DEFAULT 0"}
	}
	if version > 0 && version < 4 {
		missing["added"], missing["deleted"] = "INTEGER", "INTEGER" // unknown for older checkpoints
	}
	for column, definition := range missing {
		if err := dbutil.MigrateAddColumnChecked(s.db, "checkpoint_files", column, definition, s.logger); err != nil {
			return fmt.Errorf("extend code history tables: %w", err)
		}
	}
	if version > 0 && version < 5 {
		if err := dbutil.MigrateAddColumnChecked(s.db, "versions", "kept", "INTEGER NOT NULL DEFAULT 0", s.logger); err != nil {
			return fmt.Errorf("extend code history tables: %w", err)
		}
	}
	if version > 0 && version < 6 {
		if err := dbutil.MigrateAddColumnChecked(s.db, "versions", "mode", "INTEGER NOT NULL DEFAULT 0", s.logger); err != nil {
			return fmt.Errorf("extend code history tables: %w", err)
		}
	}
	if _, err := s.db.Exec(`CREATE INDEX IF NOT EXISTS versions_kept ON versions(ws, created_at) WHERE kept = 1`); err != nil {
		return fmt.Errorf("extend code history tables: %w", err)
	}
	if version < schemaVersion {
		if err := dbutil.SetUserVersion(s.db, schemaVersion); err != nil {
			return err
		}
	}
	return s.sealAbandoned()
}

// enableShrinking lets shrink work. The mode of a database only changes with VACUUM, on
// the same connection.
func (s *Store) enableShrinking() error {
	conn, err := s.db.Conn(context.Background())
	if err != nil {
		return fmt.Errorf("prepare code history database: %w", err)
	}
	defer conn.Close()
	for _, stmt := range []string{`PRAGMA auto_vacuum = INCREMENTAL`, `VACUUM`} {
		if _, err := conn.ExecContext(context.Background(), stmt); err != nil {
			return fmt.Errorf("prepare code history database: %w", err)
		}
	}
	return nil
}

// Close closes the database. Calls after it return an error.
func (s *Store) Close() error { return s.db.Close() }

// tx runs fn in one write transaction. The transactions of a process stand in line here:
// SQLite lets those that wait for its write lock look again in no order, and one without
// luck fails after busy_timeout. fn must not call tx.
func (s *Store) tx(ctx context.Context, fn func(tx *sql.Tx) error) error {
	select {
	case s.writing <- struct{}{}:
		defer func() { <-s.writing }()
	case <-ctx.Done():
		return ctx.Err()
	}
	tx, err := s.db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if err := fn(tx); err != nil {
		return err
	}
	return tx.Commit()
}

// durably runs one change and returns when it is on the disk, together with everything
// stored before it: SQLite syncs its log as a whole. Changes without it survive a crash of
// the program, but a power failure can take the last ones back. A statement that changes
// nothing syncs nothing.
func (s *Store) durably(ctx context.Context, change string, args ...any) (sql.Result, error) {
	conn, err := s.db.Conn(ctx)
	if err != nil {
		return nil, err
	}
	defer conn.Close()
	defer conn.ExecContext(context.WithoutCancel(ctx), `PRAGMA synchronous = NORMAL`)
	if _, err := conn.ExecContext(ctx, `PRAGMA synchronous = FULL`); err != nil {
		return nil, err
	}
	return conn.ExecContext(ctx, change, args...)
}

// Sync returns when every version recorded so far is on the disk. One call for many
// versions is much cheaper than a sync for each, so Record leaves it to the caller.
func (s *Store) Sync(ctx context.Context) error {
	s.syncing.Lock() // a second caller waits for versions the first one is syncing
	defer s.syncing.Unlock()
	if !s.unsynced.Swap(false) {
		return nil
	}
	if _, err := s.durably(ctx, `INSERT INTO syncs VALUES (1, 1) ON CONFLICT (id) DO UPDATE SET count = count + 1`); err != nil {
		s.unsynced.Store(true)
		return fmt.Errorf("sync code history: %w", err)
	}
	return nil
}

// newID returns an ID that cannot be guessed.
func newID() string { return strings.ToLower(rand.Text()) }

func millis(t time.Time) int64 { return t.UnixMilli() }

func fromMillis(ms int64) time.Time {
	if ms == 0 {
		return time.Time{}
	}
	return time.UnixMilli(ms).UTC()
}

// underPath is the SQL condition "column is the file at a path or below that folder".
// Its arguments come from pathRange. A range uses the index and, unlike LIKE, has no
// wildcards and is case-sensitive. '0' is the character after '/'.
func underPath(column string) string {
	return "(" + column + " = ? OR (" + column + " >= ? AND " + column + " < ?))"
}

func pathRange(path string) []any { return []any{path, path + "/", path + "0"} }

// scanStrings reads the only column of a query.
func scanStrings(rows *sql.Rows, err error) ([]string, error) {
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	var out []string
	for rows.Next() {
		var value string
		if err := rows.Scan(&value); err != nil {
			return nil, err
		}
		out = append(out, value)
	}
	return out, rows.Err()
}
