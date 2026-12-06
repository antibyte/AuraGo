package forma

import (
	"bytes"
	"context"
	"crypto/rand"
	"crypto/sha256"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"aurago/internal/dbutil"
	"aurago/internal/fileutil"

	_ "modernc.org/sqlite"
)

var (
	ErrNotFound       = errors.New("Forma model or revision was not found")
	ErrConflict       = errors.New("Forma model has a newer revision")
	ErrInvalidRequest = errors.New("invalid Forma request")
)

const (
	maxNameRunes   = 120
	maxRevisions   = 1000
	defaultPage    = 50
	maxPage        = 100
	libraryVersion = 1
)

type Library struct {
	db *sql.DB
}

type Model struct {
	ID        string    `json:"id"`
	Name      string    `json:"name"`
	Revision  int       `json:"revision"`
	UpdatedAt time.Time `json:"updated_at"`
}

type RevisionSummary struct {
	Revision  int       `json:"revision"`
	CreatedAt time.Time `json:"created_at"`
}

type Revision struct {
	ID         string     `json:"id"`
	Name       string     `json:"name"`
	Revision   int        `json:"revision"`
	Source     string     `json:"source"`
	Inspection Inspection `json:"inspection"`
	CreatedAt  time.Time  `json:"created_at"`
	GLB        []byte     `json:"-"`
	PNG        []byte     `json:"-"`
}

type SaveRequest struct {
	ID               string
	ExpectedRevision int
	Name             string
	Source           string
	Build            BuildResult
}

const librarySchema = `
CREATE TABLE forma_models (
	scope TEXT NOT NULL,
	id TEXT NOT NULL,
	revision INTEGER NOT NULL,
	PRIMARY KEY (scope, id)
);
CREATE TABLE forma_builds (
	scope TEXT NOT NULL,
	id TEXT NOT NULL,
	build_revision INTEGER NOT NULL,
	source TEXT NOT NULL CHECK(length(CAST(source AS BLOB)) BETWEEN 1 AND 65536),
	inspection BLOB NOT NULL CHECK(length(inspection) BETWEEN 1 AND 524288),
	glb BLOB NOT NULL CHECK(length(glb) BETWEEN 28 AND 16777216),
	png BLOB NOT NULL CHECK(length(png) BETWEEN 24 AND 2097152),
	checksums BLOB NOT NULL CHECK(length(checksums) = 128),
	PRIMARY KEY (scope, id, build_revision),
	FOREIGN KEY (scope, id) REFERENCES forma_models(scope, id) ON DELETE CASCADE
);
CREATE TABLE forma_revisions (
	scope TEXT NOT NULL,
	id TEXT NOT NULL,
	revision INTEGER NOT NULL,
	name TEXT NOT NULL,
	name_key TEXT NOT NULL,
	created_at INTEGER NOT NULL,
	build_revision INTEGER NOT NULL,
	PRIMARY KEY (scope, id, revision),
	FOREIGN KEY (scope, id) REFERENCES forma_models(scope, id) ON DELETE CASCADE,
	FOREIGN KEY (scope, id, build_revision) REFERENCES forma_builds(scope, id, build_revision)
);
PRAGMA user_version=1;
`

func OpenLibrary(path string) (*Library, error) {
	if path == "" {
		return nil, ErrInvalidRequest
	}
	if path != ":memory:" {
		if err := prepareLibraryFile(path); err != nil {
			return nil, fmt.Errorf("protect Forma library: %w", err)
		}
	}
	db, err := dbutil.Open(path, dbutil.WithImmediateTransactions(), dbutil.WithSynchronous("FULL"))
	if err != nil {
		return nil, fmt.Errorf("open Forma library: %w", err)
	}
	ctx, cancel := context.WithTimeout(context.Background(), 10*time.Second)
	defer cancel()
	if err := initLibrarySchema(ctx, db); err != nil {
		_ = db.Close()
		return nil, fmt.Errorf("initialize Forma library: %w", err)
	}
	return &Library{db: db}, nil
}

func prepareLibraryFile(path string) error {
	if err := os.MkdirAll(filepath.Dir(path), 0700); err != nil {
		return err
	}
	f, err := os.OpenFile(path, os.O_CREATE|os.O_EXCL|os.O_WRONLY, 0600)
	switch {
	case err == nil:
		if err := f.Close(); err != nil {
			return err
		}
	case !errors.Is(err, os.ErrExist):
		return err
	}
	info, err := os.Lstat(path)
	if err != nil {
		return err
	}
	if !info.Mode().IsRegular() {
		return errors.New("Forma library must be a regular file")
	}
	return fileutil.RestrictToOwner(path)
}

func initLibrarySchema(ctx context.Context, db *sql.DB) error {
	tx, err := db.BeginTx(ctx, nil)
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var version int
	if err := tx.QueryRowContext(ctx, "PRAGMA user_version").Scan(&version); err != nil {
		return err
	}
	switch version {
	case 0:
		if _, err := tx.ExecContext(ctx, librarySchema); err != nil {
			return err
		}
	case libraryVersion:
	default:
		return fmt.Errorf("unsupported Forma library schema version %d", version)
	}
	return tx.Commit()
}

func (l *Library) Close() error {
	return l.db.Close()
}

func (l *Library) List(ctx context.Context, scope, search string, limit, offset int) ([]Model, error) {
	if !validScope(scope) || utf8.RuneCountInString(search) > maxNameRunes || offset < 0 || limit < 0 {
		return nil, ErrInvalidRequest
	}
	if limit == 0 {
		limit = defaultPage
	}
	rows, err := l.db.QueryContext(ctx, `
		SELECT m.id, r.name, r.revision, r.created_at
		FROM forma_models m JOIN forma_revisions r
		  ON (r.scope, r.id, r.revision) = (m.scope, m.id, m.revision)
		WHERE m.scope = ? AND instr(r.name_key, ?) > 0
		ORDER BY r.created_at DESC, m.id
		LIMIT ? OFFSET ?`, scope, strings.ToLower(strings.TrimSpace(search)), min(limit, maxPage), offset)
	if err != nil {
		return nil, fmt.Errorf("list Forma models: %w", err)
	}
	defer rows.Close()
	result := make([]Model, 0)
	for rows.Next() {
		var m Model
		var ns int64
		if err := rows.Scan(&m.ID, &m.Name, &m.Revision, &ns); err != nil {
			return nil, fmt.Errorf("scan Forma model: %w", err)
		}
		m.UpdatedAt = time.Unix(0, ns).UTC()
		result = append(result, m)
	}
	return result, rows.Err()
}

func (l *Library) Get(ctx context.Context, scope, id string, revision int) (Revision, error) {
	if !validKey(scope, id) || revision < 0 {
		return Revision{}, ErrInvalidRequest
	}
	return scanRevision(l.db.QueryRowContext(ctx, `
		SELECT r.id, r.name, r.revision, b.source, b.inspection, r.created_at, b.glb, b.png, b.checksums
		FROM forma_models m
		JOIN forma_revisions r ON (r.scope, r.id) = (m.scope, m.id)
		JOIN forma_builds b ON (b.scope, b.id, b.build_revision) = (r.scope, r.id, r.build_revision)
		WHERE m.scope = ? AND m.id = ? AND r.revision = COALESCE(NULLIF(?, 0), m.revision)`, scope, id, revision))
}

func scanRevision(row *sql.Row) (Revision, error) {
	var r Revision
	var metadata, checksums []byte
	var ns int64
	err := row.Scan(&r.ID, &r.Name, &r.Revision, &r.Source, &metadata, &ns, &r.GLB, &r.PNG, &checksums)
	if errors.Is(err, sql.ErrNoRows) {
		return Revision{}, ErrNotFound
	}
	if err != nil {
		return Revision{}, fmt.Errorf("read Forma revision: %w", err)
	}
	digests := buildChecksums(r.Source, metadata, r.GLB, r.PNG)
	if !bytes.Equal(checksums, digests[:]) {
		return Revision{}, errors.New("Forma revision checksum verification failed")
	}
	r.CreatedAt = time.Unix(0, ns).UTC()
	if err := json.Unmarshal(metadata, &r.Inspection); err != nil {
		return Revision{}, fmt.Errorf("decode Forma revision metadata: %w", err)
	}
	if _, err := readGLB(r.GLB); err != nil {
		return Revision{}, err
	}
	if err := validatePNG(r.PNG); err != nil {
		return Revision{}, err
	}
	return r, nil
}

// Thumbnail verifies the PNG independently so listing images never loads GLBs.
func (l *Library) Thumbnail(ctx context.Context, scope, id string, revision int) ([]byte, error) {
	if !validKey(scope, id) || revision < 0 {
		return nil, ErrInvalidRequest
	}
	var png, checksum []byte
	err := l.db.QueryRowContext(ctx, `
		SELECT b.png, substr(b.checksums, 97, 32)
		FROM forma_models m
		JOIN forma_revisions r ON (r.scope, r.id) = (m.scope, m.id)
		JOIN forma_builds b ON (b.scope, b.id, b.build_revision) = (r.scope, r.id, r.build_revision)
		WHERE m.scope=? AND m.id=? AND r.revision=COALESCE(NULLIF(?, 0), m.revision)`,
		scope, id, revision).Scan(&png, &checksum)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("read Forma thumbnail: %w", err)
	}
	sum := sha256.Sum256(png)
	if !bytes.Equal(sum[:], checksum) {
		return nil, errors.New("Forma thumbnail checksum verification failed")
	}
	if err := validatePNG(png); err != nil {
		return nil, err
	}
	return png, nil
}

func buildChecksums(source string, metadata, glb, png []byte) [4 * sha256.Size]byte {
	var checksums [4 * sha256.Size]byte
	// The four fixed-width fields verify each original byte stream independently.
	for i, data := range [][]byte{[]byte(source), metadata, glb, png} {
		sum := sha256.Sum256(data)
		copy(checksums[i*sha256.Size:], sum[:])
	}
	return checksums
}

func (l *Library) History(ctx context.Context, scope, id string) ([]RevisionSummary, error) {
	if !validKey(scope, id) {
		return nil, ErrInvalidRequest
	}
	rows, err := l.db.QueryContext(ctx, `
		SELECT revision, created_at FROM forma_revisions
		WHERE scope=? AND id=? ORDER BY revision DESC`, scope, id)
	if err != nil {
		return nil, fmt.Errorf("list Forma revisions: %w", err)
	}
	defer rows.Close()
	result := make([]RevisionSummary, 0)
	for rows.Next() {
		var rev RevisionSummary
		var ns int64
		if err := rows.Scan(&rev.Revision, &ns); err != nil {
			return nil, fmt.Errorf("scan Forma revision: %w", err)
		}
		rev.CreatedAt = time.Unix(0, ns).UTC()
		result = append(result, rev)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}
	if len(result) == 0 {
		return nil, ErrNotFound
	}
	return result, nil
}

func (l *Library) Save(ctx context.Context, scope string, req SaveRequest) (Revision, error) {
	if !validScope(scope) || (req.ID == "" && req.ExpectedRevision != 0) ||
		(req.ID != "" && (!validKey(scope, req.ID) || req.ExpectedRevision <= 0)) {
		return Revision{}, ErrInvalidRequest
	}
	name := strings.TrimSpace(req.Name)
	if (req.ID == "" || name != "") && !validName(name) {
		return Revision{}, ErrInvalidRequest
	}
	if err := validateSource(req.Source); err != nil {
		return Revision{}, err
	}
	if !req.Build.OK || req.Build.sourceHash != sha256.Sum256([]byte(req.Source)) {
		return Revision{}, fmt.Errorf("%w: saving needs a successful build of this exact source", ErrInvalidRequest)
	}
	if _, err := readGLB(req.Build.GLB); err != nil {
		return Revision{}, err
	}
	if err := validatePNG(req.Build.PNG); err != nil {
		return Revision{}, err
	}
	metadata, err := json.Marshal(req.Build.Inspection)
	if err != nil {
		return Revision{}, fmt.Errorf("encode Forma revision metadata: %w", err)
	}
	if len(metadata) > maxMetadataBytes {
		return Revision{}, ErrLimit
	}
	checksums := buildChecksums(req.Source, metadata, req.Build.GLB, req.Build.PNG)

	tx, err := l.db.BeginTx(ctx, nil)
	if err != nil {
		return Revision{}, fmt.Errorf("begin Forma save: %w", err)
	}
	defer tx.Rollback()
	id := req.ID
	next := req.ExpectedRevision + 1
	if id == "" {
		id = strings.ToLower(rand.Text())
		if _, err := tx.ExecContext(ctx, `INSERT INTO forma_models(scope, id, revision) VALUES (?, ?, ?)`,
			scope, id, next); err != nil {
			return Revision{}, fmt.Errorf("create Forma model: %w", err)
		}
	} else {
		head, err := readHead(ctx, tx, scope, id, req.ExpectedRevision)
		if err != nil {
			return Revision{}, err
		}
		if name == "" {
			name = head.name
		}
	}
	if _, err := tx.ExecContext(ctx, `INSERT INTO forma_builds
		(scope, id, build_revision, source, inspection, glb, png, checksums) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
		scope, id, next, req.Source, metadata, req.Build.GLB, req.Build.PNG, checksums[:]); err != nil {
		return Revision{}, fmt.Errorf("store Forma build: %w", err)
	}
	now := time.Now().UTC()
	if err := appendRevision(ctx, tx, scope, id, name, next, next, now); err != nil {
		return Revision{}, err
	}
	if err := tx.Commit(); err != nil {
		return Revision{}, fmt.Errorf("commit Forma save: %w", err)
	}
	return Revision{
		ID: id, Name: name, Revision: next, CreatedAt: now, Source: req.Source,
		Inspection: req.Build.Inspection, GLB: req.Build.GLB, PNG: req.Build.PNG,
	}, nil
}

type revisionHead struct {
	name          string
	buildRevision int
}

func readHead(ctx context.Context, tx *sql.Tx, scope, id string, expected int) (revisionHead, error) {
	var r revisionHead
	var actual int
	err := tx.QueryRowContext(ctx, `
		SELECT m.revision, r.name, r.build_revision
		FROM forma_models m JOIN forma_revisions r
		  ON (r.scope, r.id, r.revision) = (m.scope, m.id, m.revision)
		WHERE m.scope=? AND m.id=?`, scope, id).Scan(&actual, &r.name, &r.buildRevision)
	switch {
	case errors.Is(err, sql.ErrNoRows):
		return revisionHead{}, ErrNotFound
	case err != nil:
		return revisionHead{}, fmt.Errorf("read Forma model head: %w", err)
	case actual != expected:
		return revisionHead{}, ErrConflict
	default:
		return r, nil
	}
}

func appendRevision(ctx context.Context, tx *sql.Tx, scope, id, name string,
	number, buildRevision int, now time.Time) error {
	if number > maxRevisions {
		return fmt.Errorf("%w: model has %d revisions", ErrLimit, maxRevisions)
	}
	if _, err := tx.ExecContext(ctx, `INSERT INTO forma_revisions
		(scope, id, revision, name, name_key, created_at, build_revision) VALUES (?, ?, ?, ?, ?, ?, ?)`,
		scope, id, number, name, strings.ToLower(name), now.UnixNano(), buildRevision); err != nil {
		return fmt.Errorf("append Forma revision: %w", err)
	}
	if _, err := tx.ExecContext(ctx, `UPDATE forma_models SET revision=? WHERE scope=? AND id=?`,
		number, scope, id); err != nil {
		return fmt.Errorf("advance Forma model head: %w", err)
	}
	return nil
}

func (l *Library) Rename(ctx context.Context, scope, id, name string, expected int) (Revision, error) {
	name = strings.TrimSpace(name)
	if !validName(name) {
		return Revision{}, ErrInvalidRequest
	}
	return l.revise(ctx, scope, id, name, 0, expected)
}

func (l *Library) Restore(ctx context.Context, scope, id string, revision, expected int) (Revision, error) {
	if revision <= 0 {
		return Revision{}, ErrInvalidRequest
	}
	return l.revise(ctx, scope, id, "", revision, expected)
}

func (l *Library) revise(ctx context.Context, scope, id, name string, restore, expected int) (Revision, error) {
	if !validKey(scope, id) || expected <= 0 {
		return Revision{}, ErrInvalidRequest
	}
	tx, err := l.db.BeginTx(ctx, nil)
	if err != nil {
		return Revision{}, fmt.Errorf("begin Forma revision update: %w", err)
	}
	defer tx.Rollback()
	head, err := readHead(ctx, tx, scope, id, expected)
	if err != nil {
		return Revision{}, err
	}
	build := head.buildRevision
	if restore != 0 {
		err := tx.QueryRowContext(ctx, `SELECT build_revision FROM forma_revisions
			WHERE scope=? AND id=? AND revision=?`, scope, id, restore).Scan(&build)
		if errors.Is(err, sql.ErrNoRows) {
			return Revision{}, ErrNotFound
		}
		if err != nil {
			return Revision{}, fmt.Errorf("find Forma revision to restore: %w", err)
		}
		name = head.name
	}
	next := expected + 1
	if err := appendRevision(ctx, tx, scope, id, name, next, build, time.Now().UTC()); err != nil {
		return Revision{}, err
	}
	// Read inside the write transaction so a second writer cannot alter the reply.
	r, err := scanRevision(tx.QueryRowContext(ctx, `
		SELECT r.id, r.name, r.revision, b.source, b.inspection, r.created_at, b.glb, b.png, b.checksums
		FROM forma_revisions r JOIN forma_builds b
		  ON (b.scope, b.id, b.build_revision) = (r.scope, r.id, r.build_revision)
		WHERE r.scope=? AND r.id=? AND r.revision=?`, scope, id, next))
	if err != nil {
		return Revision{}, err
	}
	if err := tx.Commit(); err != nil {
		return Revision{}, fmt.Errorf("commit Forma revision update: %w", err)
	}
	return r, nil
}

func (l *Library) Delete(ctx context.Context, scope, id string, expected int) error {
	if !validKey(scope, id) || expected <= 0 {
		return ErrInvalidRequest
	}
	tx, err := l.db.BeginTx(ctx, nil)
	if err != nil {
		return fmt.Errorf("begin Forma delete: %w", err)
	}
	defer tx.Rollback()
	if _, err := readHead(ctx, tx, scope, id, expected); err != nil {
		return err
	}
	if _, err := tx.ExecContext(ctx, "DELETE FROM forma_models WHERE scope=? AND id=?", scope, id); err != nil {
		return fmt.Errorf("delete Forma model: %w", err)
	}
	if err := tx.Commit(); err != nil {
		return fmt.Errorf("commit Forma delete: %w", err)
	}
	return nil
}

func validScope(scope string) bool {
	return strings.TrimSpace(scope) != "" && len(scope) <= 256 && utf8.ValidString(scope) &&
		strings.IndexFunc(scope, unicode.IsControl) == -1
}

func validKey(scope, id string) bool {
	if !validScope(scope) || id == "" || len(id) > 64 {
		return false
	}
	for i := range len(id) {
		ch := id[i]
		if !(ch >= 'a' && ch <= 'z' || ch >= 'A' && ch <= 'Z' ||
			ch >= '0' && ch <= '9' || ch == '-' || ch == '_') {
			return false
		}
	}
	return true
}

func validName(name string) bool {
	return name != "" && utf8.ValidString(name) && utf8.RuneCountInString(name) <= maxNameRunes &&
		strings.IndexFunc(name, unicode.IsControl) == -1
}
