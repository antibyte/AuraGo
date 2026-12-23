package codehistory

import (
	"bytes"
	"compress/gzip"
	"context"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"runtime"
	"slices"
	"strings"
	"sync"
	"syscall"
	"time"
	"unicode/utf8"

	"aurago/internal/fileutil"
)

// putBlobGrace is how long content stored by PutBlob stays without a row pointing to it.
const putBlobGrace = time.Hour

const blobSuffix = ".gz"

var blobSHA = regexp.MustCompile(`^[0-9a-f]{64}$`)

// blobUse says who works with one blob. Either holders is above 0 or gone is set; both
// are guarded by Store.mu.
type blobUse struct {
	store   *Store
	sha     string
	holders int
	gone    chan struct{} // closed when the removal has finished
	// writing lets the first of several savers of the same content write it. The others
	// would do the same work again and, on Windows, get in each other's way.
	writing sync.Mutex
}

// SHA256 returns the hash under which the store keeps data.
func SHA256(data []byte) string {
	sum := sha256.Sum256(data)
	return hex.EncodeToString(sum[:])
}

// IsBinary reports whether data cannot be edited as text: it contains a NUL byte or is
// not valid UTF-8, so that a trip through JSON would change it.
func IsBinary(data []byte) bool {
	return bytes.IndexByte(data, 0) >= 0 || !utf8.Valid(data)
}

// PutBlob stores data and returns its hash. The content stays for at least an hour; to
// keep it longer, a version or a checkpoint must point to it.
func (s *Store) PutBlob(ctx context.Context, data []byte) (string, error) {
	sha := SHA256(data)
	blob, err := s.hold(ctx, sha)
	if err != nil {
		return "", err
	}
	defer blob.release()
	if _, err := s.writeBlob(ctx, blob, data); err != nil {
		return "", err
	}
	if _, err := s.db.ExecContext(ctx, `UPDATE blobs SET kept_until = MAX(kept_until, ?) WHERE sha = ?`,
		millis(s.now().Add(putBlobGrace)), sha); err != nil {
		return "", fmt.Errorf("keep code history content: %w", err)
	}
	return sha, nil
}

// GetBlob returns the content with the hash sha. Content that does not match its hash is
// never returned.
func (s *Store) GetBlob(ctx context.Context, sha string) ([]byte, error) {
	if !blobSHA.MatchString(sha) {
		return nil, ErrBlobNotFound
	}
	blob, err := s.hold(ctx, sha)
	if err != nil {
		return nil, err
	}
	defer blob.release()
	var size int64
	var packed []byte
	err = s.db.QueryRowContext(ctx, `SELECT size, data FROM blobs LEFT JOIN contents USING (sha) WHERE sha = ?`, sha).Scan(&size, &packed)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, ErrBlobNotFound
	}
	if err != nil {
		return nil, fmt.Errorf("find code history content: %w", err)
	}
	if packed == nil {
		packed, err = readFile(ctx, s.blobPath(sha))
		if errors.Is(err, fs.ErrNotExist) {
			return nil, fmt.Errorf("%w: file is missing", ErrBlobDamaged)
		}
		if err != nil {
			return nil, fmt.Errorf("read code history content: %w", err)
		}
	}
	data, err := decompress(packed, size)
	if err != nil {
		return nil, fmt.Errorf("%w: %v", ErrBlobDamaged, err)
	}
	if SHA256(data) != sha {
		return nil, fmt.Errorf("%w: hash differs", ErrBlobDamaged)
	}
	return data, nil
}

func (s *Store) blobPath(sha string) string {
	return filepath.Join(s.blobs, sha[:2], sha+blobSuffix)
}

// readFile reads a file and waits out a virus scanner or a writer that has it open on
// Windows.
func readFile(ctx context.Context, path string) ([]byte, error) {
	for attempt := 1; ; attempt++ {
		data, err := os.ReadFile(path)
		blocked := errors.Is(err, fs.ErrPermission) || errors.Is(err, syscall.Errno(32)) // ERROR_SHARING_VIOLATION
		if err == nil || !blocked || runtime.GOOS != "windows" || attempt == 6 {
			return data, err
		}
		select {
		case <-time.After(time.Duration(attempt) * 15 * time.Millisecond):
		case <-ctx.Done():
			return nil, ctx.Err()
		}
	}
}

// hold keeps the blob from being removed until it is released. Writers hold a blob from
// before they look for it until a committed row points to it.
func (s *Store) hold(ctx context.Context, sha string) (*blobUse, error) {
	for {
		s.mu.Lock()
		use := s.inUse[sha]
		if use == nil {
			use = &blobUse{store: s, sha: sha}
			s.inUse[sha] = use
		}
		if use.gone == nil {
			use.holders++
			s.mu.Unlock()
			return use, nil
		}
		gone := use.gone
		s.mu.Unlock()
		select { // one row and one file are being removed
		case <-gone:
		case <-ctx.Done():
			return nil, ctx.Err()
		}
	}
}

func (u *blobUse) release() {
	u.store.mu.Lock()
	defer u.store.mu.Unlock()
	if u.holders--; u.holders == 0 {
		delete(u.store.inUse, u.sha)
	}
}

// claimRemoval gives the caller the blob alone, or reports that somebody uses it.
func (s *Store) claimRemoval(sha string) (done func(), ok bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.inUse[sha] != nil {
		return nil, false
	}
	use := &blobUse{gone: make(chan struct{})}
	s.inUse[sha] = use
	return func() {
		s.mu.Lock()
		delete(s.inUse, sha)
		s.mu.Unlock()
		close(use.gone)
	}, true
}

// isInline is the SQL condition "the content of this row of blobs is in the database".
const isInline = `EXISTS (SELECT 1 FROM contents WHERE contents.sha = blobs.sha)`

// writeBlob makes sure that the complete content is stored and known, and returns its size
// there. A small one is on the disk with the next sync of the database, like the row that
// will point to it; see durably.
func (s *Store) writeBlob(ctx context.Context, blob *blobUse, data []byte) (stored int64, err error) {
	blob.writing.Lock()
	defer blob.writing.Unlock()
	sha, target := blob.sha, s.blobPath(blob.sha)
	var inline bool
	err = s.db.QueryRowContext(ctx, `SELECT stored, `+isInline+` FROM blobs WHERE sha = ?`, sha).Scan(&stored, &inline)
	switch {
	case inline:
		return stored, nil
	case err == nil:
		if info, statErr := os.Stat(target); statErr == nil && info.Size() == stored {
			return stored, nil
		}
	case !errors.Is(err, sql.ErrNoRows):
		return 0, fmt.Errorf("find code history content: %w", err)
	}
	packed, err := compress(data)
	if err != nil {
		return 0, fmt.Errorf("compress code history content: %w", err)
	}
	stored, inline = int64(len(packed)), len(packed) <= s.inline
	if !inline {
		if err := writeBlobFile(ctx, target, packed); err != nil {
			return 0, err
		}
	}
	err = s.tx(ctx, func(tx *sql.Tx) error {
		_, err := tx.ExecContext(ctx, `INSERT INTO blobs (sha, size, stored) VALUES (?, ?, ?)
			ON CONFLICT(sha) DO UPDATE SET stored = excluded.stored`, sha, len(data), stored)
		if err == nil && inline {
			_, err = tx.ExecContext(ctx, `INSERT INTO contents (sha, data) VALUES (?, ?)`, sha, packed)
		}
		return err
	})
	if err != nil {
		return 0, fmt.Errorf("store code history content: %w", err)
	}
	return stored, nil
}

// writeBlobFile writes a synced file under a temporary name and renames it: the final name
// never shows a part.
func writeBlobFile(ctx context.Context, target string, packed []byte) error {
	dir := filepath.Dir(target)
	if err := os.MkdirAll(dir, 0o700); err != nil {
		return fmt.Errorf("create code history content folder: %w", err)
	}
	if err := fileutil.WriteFileContext(withoutValues{ctx}, target, packed, 0o600); err != nil {
		return fmt.Errorf("write code history content: %w", err)
	}
	syncDir(dir)
	return nil
}

// withoutValues keeps the deadline of a context but not its publication gate: that gate
// guards the write a caller is about to make, and entering it here could deadlock.
type withoutValues struct{ context.Context }

func (withoutValues) Value(any) any { return nil }

// syncDir makes a rename durable. Windows has no such call for folders.
func syncDir(dir string) {
	if runtime.GOOS == "windows" {
		return
	}
	if d, err := os.Open(dir); err == nil {
		_ = d.Sync()
		_ = d.Close()
	}
}

const unreferenced = `NOT EXISTS (SELECT 1 FROM versions WHERE versions.sha = blobs.sha)
	AND NOT EXISTS (SELECT 1 FROM checkpoint_files WHERE before_sha = blobs.sha)
	AND NOT EXISTS (SELECT 1 FROM checkpoint_files WHERE after_blob = blobs.sha)`

// removeUnused removes those of the given blobs that nothing points to. A blob in use is
// left to the next prune.
func (s *Store) removeUnused(ctx context.Context, shas []string) error {
	slices.Sort(shas)
	var failed error
	for _, sha := range slices.Compact(shas) {
		if err := s.removeBlob(ctx, sha); err != nil {
			failed = errors.Join(failed, err)
			if ctx.Err() != nil {
				break
			}
		}
	}
	return failed
}

func (s *Store) removeBlob(ctx context.Context, sha string) error {
	done, ok := s.claimRemoval(sha)
	if !ok {
		return nil
	}
	defer done()
	// The row goes first, and on the disk as well: a crash in between leaves a file without
	// a row, which the next start removes, and never a row without its file.
	remove := s.db.ExecContext
	if file, err := s.needsFile(ctx, sha); err != nil {
		return err
	} else if file {
		remove = s.durably
	}
	result, err := remove(ctx, `DELETE FROM blobs WHERE sha = ? AND kept_until <= ? AND `+unreferenced, sha, millis(s.now()))
	if err != nil {
		return fmt.Errorf("forget code history content: %w", err)
	}
	if n, _ := result.RowsAffected(); n == 0 {
		return nil
	}
	if err := os.Remove(s.blobPath(sha)); err != nil && !errors.Is(err, fs.ErrNotExist) {
		return fmt.Errorf("remove code history content: %w", err)
	}
	return nil
}

// sweep removes every blob without a reference.
func (s *Store) sweep(ctx context.Context) error {
	shas, err := scanStrings(s.db.QueryContext(ctx, `SELECT sha FROM blobs WHERE kept_until <= ? AND `+unreferenced, millis(s.now())))
	if err != nil {
		return fmt.Errorf("find unused code history content: %w", err)
	}
	return s.removeUnused(ctx, shas)
}

// reconcile repairs what a crash or a power failure can leave behind: files without a
// row, temporary files, and rows whose file is gone.
func (s *Store) reconcile(ctx context.Context) error {
	rows, err := scanStrings(s.db.QueryContext(ctx, `SELECT sha FROM blobs WHERE NOT `+isInline))
	if err != nil {
		return fmt.Errorf("list code history content: %w", err)
	}
	missing := make(map[string]bool, len(rows))
	for _, sha := range rows {
		missing[sha] = true
	}
	var stray []string
	err = filepath.WalkDir(s.blobs, func(path string, entry fs.DirEntry, err error) error {
		if err != nil {
			if errors.Is(err, fs.ErrNotExist) {
				return nil
			}
			return err
		}
		if entry.IsDir() {
			return ctx.Err()
		}
		sha := strings.TrimSuffix(entry.Name(), blobSuffix)
		if !blobSHA.MatchString(sha) || path != s.blobPath(sha) {
			if info, err := entry.Info(); err == nil && s.now().Sub(info.ModTime()) > time.Hour {
				_ = os.Remove(path)
			}
			return nil
		}
		if missing[sha] {
			delete(missing, sha)
		} else {
			stray = append(stray, sha)
		}
		return nil
	})
	if err != nil {
		return fmt.Errorf("scan code history content: %w", err)
	}
	for _, sha := range stray {
		if err := s.removeStray(ctx, sha); err != nil {
			return err
		}
	}
	for sha := range missing {
		if err := s.forgetMissing(ctx, sha); err != nil {
			return err
		}
	}
	return nil
}

// needsFile reports whether a blob is known and its content is not in the database.
func (s *Store) needsFile(ctx context.Context, sha string) (needed bool, err error) {
	err = s.db.QueryRowContext(ctx, `SELECT EXISTS (SELECT 1 FROM blobs WHERE sha = ? AND NOT `+isInline+`)`, sha).Scan(&needed)
	if err != nil {
		return false, fmt.Errorf("check code history content: %w", err)
	}
	return needed, nil
}

// removeStray removes a file that no blob needs.
func (s *Store) removeStray(ctx context.Context, sha string) error {
	done, ok := s.claimRemoval(sha)
	if !ok {
		return nil
	}
	defer done()
	needed, err := s.needsFile(ctx, sha)
	if err == nil && !needed {
		_ = os.Remove(s.blobPath(sha))
	}
	return err
}

// forgetMissing drops what points to a blob without a file: versions go, checkpoint files
// stay listed but cannot be restored.
func (s *Store) forgetMissing(ctx context.Context, sha string) error {
	done, ok := s.claimRemoval(sha)
	if !ok {
		return nil
	}
	defer done()
	if _, err := os.Stat(s.blobPath(sha)); !errors.Is(err, fs.ErrNotExist) {
		return nil
	}
	if needed, err := s.needsFile(ctx, sha); err != nil || !needed { // stored again meanwhile
		return err
	}
	var lost int64
	err := s.tx(ctx, func(tx *sql.Tx) error {
		for _, stmt := range []string{
			`DELETE FROM versions WHERE sha = ?`,
			`UPDATE checkpoint_files SET before_sha = NULL WHERE before_sha = ?`,
			`UPDATE checkpoint_files SET after_blob = NULL WHERE after_blob = ?`,
			`DELETE FROM blobs WHERE sha = ?`,
		} {
			result, err := tx.ExecContext(ctx, stmt, sha)
			if err != nil {
				return err
			}
			lost, _ = result.RowsAffected()
		}
		return nil
	})
	if err != nil {
		return fmt.Errorf("forget lost code history content: %w", err)
	}
	if lost > 0 {
		s.logger.Warn("Code Studio history lost the content of a file", "sha", sha)
	}
	return nil
}

func compress(data []byte) ([]byte, error) {
	var out bytes.Buffer
	zw, err := gzip.NewWriterLevel(&out, gzip.BestSpeed)
	if err != nil {
		return nil, err
	}
	if _, err := zw.Write(data); err != nil {
		return nil, err
	}
	if err := zw.Close(); err != nil {
		return nil, err
	}
	return out.Bytes(), nil
}

func decompress(packed []byte, size int64) ([]byte, error) {
	zr, err := gzip.NewReader(bytes.NewReader(packed))
	if err != nil {
		return nil, err
	}
	// One byte more than expected is enough to notice a wrong file.
	data, err := io.ReadAll(io.LimitReader(zr, size+1))
	if err != nil {
		return nil, err
	}
	if int64(len(data)) != size {
		return nil, errors.New("size differs")
	}
	return data, nil
}
