package desktop

import (
	"context"
	"crypto/rand"
	"encoding/hex"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"os"
	"path"
	"strings"
	"sync"
	"time"
)

// ---- pending host-key trust ----

const (
	hostKeyPendingTTL = 5 * time.Minute
	hostKeyPendingMax = 256
)

type pendingHostKeyStore struct {
	mu      sync.Mutex
	entries map[string]pendingHostKey // by device id
}

type pendingHostKey struct {
	fingerprint string
	expires     time.Time
}

// hostKeyPending remembers the unknown host key a file operation just showed
// the user, so the trust endpoint can only confirm that exact key.
var hostKeyPending = &pendingHostKeyStore{entries: map[string]pendingHostKey{}}

func (s *pendingHostKeyStore) sweepLocked(now time.Time) {
	for id, e := range s.entries {
		if !now.Before(e.expires) {
			delete(s.entries, id)
		}
	}
}

func (s *pendingHostKeyStore) add(deviceID, fingerprint string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	now := fileProbeNow()
	s.sweepLocked(now)
	if _, exists := s.entries[deviceID]; !exists && len(s.entries) >= hostKeyPendingMax {
		return // bounded: refuse to grow, the user simply gets a fresh prompt later
	}
	s.entries[deviceID] = pendingHostKey{fingerprint: fingerprint, expires: now.Add(hostKeyPendingTTL)}
}

// get returns the pending fingerprint of a device (empty when none/expired).
func (s *pendingHostKeyStore) get(deviceID string) string {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.sweepLocked(fileProbeNow())
	return s.entries[deviceID].fingerprint
}

func (s *pendingHostKeyStore) consume(deviceID string) {
	s.mu.Lock()
	defer s.mu.Unlock()
	delete(s.entries, deviceID)
}

// ---- safe writes ----

// abortableWriter is implemented by writers that can discard a partial write
// instead of committing it.
type abortableWriter interface {
	Abort(err error)
}

// chmodWriter is implemented by writers whose file has permission bits.
type chmodWriter interface {
	Chmod(mode os.FileMode) error
}

// remoteHolder is implemented by backends that close their connection when the
// request is cancelled; hold delays that until the temporary file is gone.
type remoteHolder interface {
	hold() (release func())
}

// remoteInfo is the no-follow metadata of an existing path.
type remoteInfo struct {
	IsDir     bool
	IsLink    bool
	IsRegular bool
	Perm      os.FileMode
	HasPerm   bool // false when the backend has no permission bits
}

func destinationExistsError() *fileAccessError {
	return newFileAccessError(http.StatusConflict, codeDestinationExists, "the destination already exists")
}

func destinationIsDirError() *fileAccessError {
	return newFileAccessError(http.StatusConflict, codeDestinationIsDir, "the destination is a directory")
}

func tempSiblingPath(dst string) string { return hiddenSiblingPath(dst, ".part") }

// hiddenSiblingPath returns a random hidden name next to dst.
func hiddenSiblingPath(dst, suffix string) string {
	var r [4]byte
	_, _ = rand.Read(r[:])
	name := "." + path.Base(dst) + ".aurago-" + hex.EncodeToString(r[:]) + suffix
	return path.Join(path.Dir(dst), name)
}

// lstatOptional is Lstat where a missing path is not an error.
func lstatOptional(ctx context.Context, fsys remoteFS, p string) (remoteInfo, bool, error) {
	info, err := fsys.Lstat(ctx, p)
	if errors.Is(err, os.ErrNotExist) {
		return remoteInfo{}, false, nil
	}
	if err != nil {
		return remoteInfo{}, false, err
	}
	return info, true, nil
}

// caseAlias reports that to, which exists, is only the entry from under another
// spelling: a case-only rename on a case-insensitive file system.
func caseAlias(ctx context.Context, fsys remoteFS, from, to string) bool {
	if from == to || !strings.EqualFold(from, to) {
		return false
	}
	entries, err := fsys.ReadDir(ctx, path.Dir(to))
	if err != nil {
		return false
	}
	name := path.Base(to)
	for _, e := range entries {
		if e.Name == name {
			return false
		}
	}
	return true
}

// moveRemoteEntry renames from to to like mv: links at either end are not
// followed, directories are never replaced, and an existing file is replaced
// only with overwrite.
func moveRemoteEntry(ctx context.Context, fsys remoteFS, from, to string, overwrite bool) error {
	src, err := fsys.Lstat(ctx, from)
	if err != nil {
		return err
	}
	dst, exists, err := lstatOptional(ctx, fsys, to)
	if err != nil {
		return err
	}
	if !exists || caseAlias(ctx, fsys, from, to) {
		return fsys.Rename(ctx, from, to)
	}
	switch {
	case dst.IsDir:
		return destinationIsDirError()
	case src.IsDir || !overwrite || !(dst.IsRegular || dst.IsLink):
		return destinationExistsError()
	}
	return fsys.Replace(ctx, from, to)
}

// remoteWrite are the options of writeRemoteFileSafely.
type remoteWrite struct {
	// noReplace refuses an existing destination.
	noReplace bool
	// beforeCommit runs after the content is complete; an error discards it.
	beforeCommit func() error
}

// writeTarget checks the destination of a write and returns the path that will
// be replaced (the end of a symbolic link chain) with its current metadata.
func writeTarget(ctx context.Context, fsys remoteFS, dst string, noReplace bool) (string, remoteInfo, bool, error) {
	info, exists, err := lstatOptional(ctx, fsys, dst)
	if err != nil || !exists {
		return dst, info, exists, err
	}
	target := dst
	if info.IsLink {
		if target, err = fsys.FollowLinks(ctx, dst); err != nil {
			return "", info, false, err
		}
		if info, exists, err = lstatOptional(ctx, fsys, target); err != nil {
			return "", info, false, err
		}
	}
	switch {
	case exists && info.IsDir:
		return "", info, false, destinationIsDirError()
	case noReplace, exists && !info.IsRegular:
		return "", info, false, destinationExistsError()
	}
	return target, info, exists, nil
}

// contextSource stops a copy when the request is cancelled, hands out full
// buffers and remembers why reading failed, so that a truncated source is never
// committed even if a copy routine drops the error.
type contextSource struct {
	ctx context.Context
	r   io.Reader
	err error
}

func (s *contextSource) Read(p []byte) (int, error) {
	n := 0
	for n < len(p) {
		if err := s.ctx.Err(); err != nil {
			s.err = err
			return n, err
		}
		m, err := s.r.Read(p[n:])
		n += m
		if err != nil {
			if err != io.EOF {
				s.err = err
			}
			return n, err
		}
	}
	return n, nil
}

type contextWriter struct {
	ctx context.Context
	w   io.Writer
}

func (c contextWriter) Write(p []byte) (int, error) {
	if err := c.ctx.Err(); err != nil {
		return 0, err
	}
	return c.w.Write(p)
}

// copyRemoteData copies src to w until the context is cancelled. It keeps the
// source's WriteTo (concurrent SFTP reads) or the writer's ReadFrom.
func copyRemoteData(ctx context.Context, w io.Writer, src io.Reader) error {
	if wt, ok := src.(io.WriterTo); ok {
		_, err := wt.WriteTo(contextWriter{ctx: ctx, w: w})
		return err
	}
	source := &contextSource{ctx: ctx, r: src}
	_, err := io.Copy(w, source)
	if source.err != nil {
		return source.err
	}
	return err
}

// writeRemoteFileSafely streams src into a temporary sibling of the destination
// and renames it over the destination only after the whole transfer and the
// writer's Close succeeded. A symbolic link at dst stays a link; its target is
// written. On any failure the destination stays untouched and the temporary
// file is removed.
func writeRemoteFileSafely(ctx context.Context, fsys remoteFS, dst string, src io.Reader, opts remoteWrite) error {
	if h, ok := fsys.(remoteHolder); ok {
		defer h.hold()()
	}
	// A request cancelled before the hold has lost its connection already, or
	// is about to: start nothing.
	if err := ctx.Err(); err != nil {
		return err
	}
	target, old, exists, err := writeTarget(ctx, fsys, dst, opts.noReplace)
	if err != nil {
		return err
	}
	tmp := tempSiblingPath(target)
	w, err := fsys.Create(ctx, tmp)
	if err != nil {
		return fmt.Errorf("create destination: %w", err)
	}
	cleanup := func() {
		rmCtx, cancel := context.WithTimeout(context.WithoutCancel(ctx), 5*time.Second)
		defer cancel()
		if err := fsys.Remove(rmCtx, tmp, false); err != nil && !errors.Is(err, os.ErrNotExist) {
			slog.Warn("remote write: could not remove the temporary file", "path", tmp, "error", err)
		}
	}
	discard := func(cause error) {
		if a, ok := w.(abortableWriter); ok {
			a.Abort(cause)
		}
		_ = w.Close()
		cleanup()
	}
	// The replaced file keeps its permission bits. They are set while the
	// temporary file is still empty, so private content is never readable.
	if c, ok := w.(chmodWriter); ok && exists && old.HasPerm {
		if err := c.Chmod(old.Perm); err != nil {
			slog.Warn("remote write: could not keep the permission bits", "path", target, "error", err)
			// Some servers cannot chmod at all. That is harmless when the new
			// file already gives nobody more than the old one did.
			private := old.Perm&0o044 == 0
			if private {
				now, serr := fsys.Lstat(ctx, tmp)
				private = serr != nil || !now.HasPerm || now.Perm&^old.Perm != 0
			}
			if private {
				discard(err)
				return fmt.Errorf("keep the permissions of the private destination: %w", err)
			}
		}
	}
	if err := copyRemoteData(ctx, w, src); err != nil {
		discard(err)
		return err
	}
	if err := w.Close(); err != nil {
		cleanup()
		return err
	}
	err = ctx.Err()
	if err == nil && opts.beforeCommit != nil {
		err = opts.beforeCommit()
	}
	if err != nil {
		cleanup()
		return err
	}
	commit := fsys.Replace
	if opts.noReplace {
		commit = fsys.Rename
	}
	if err := commit(ctx, tmp, target); err != nil {
		cleanup()
		if now, found, statErr := lstatOptional(ctx, fsys, target); statErr == nil && found {
			if now.IsDir {
				return destinationIsDirError()
			}
			if opts.noReplace {
				return destinationExistsError()
			}
		}
		return fmt.Errorf("replace destination: %w", err)
	}
	return nil
}
