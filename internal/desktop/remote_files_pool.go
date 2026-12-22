package desktop

// Connection reuse for the file endpoints. A connection is leased to exactly one
// request at a time. Every access check of a request runs before the pool is
// asked, and an idle connection is only handed out again for the same device
// and the same resolved target.

import (
	"context"
	"crypto/hmac"
	"crypto/rand"
	"crypto/sha256"
	"encoding/binary"
	"errors"
	"io"
	"os"
	"strconv"
	"sync"
	"sync/atomic"
	"time"

	"aurago/internal/remote"
	"aurago/internal/smbclient"

	"github.com/pkg/sftp"
)

// Variables so that tests can shorten them.
var (
	remotePoolIdleTimeout      = time.Minute
	remotePoolMaxAge           = 10 * time.Minute
	remotePoolMaxIdlePerDevice = 2
	remotePoolMaxIdleTotal     = 16
	remotePoolProbeAfter       = 5 * time.Second
	remotePoolProbeTimeout     = 3 * time.Second
	// remoteCancelGrace is how long a cancelled write may still use its
	// connection to remove the temporary file.
	remoteCancelGrace = 5 * time.Second
)

// remoteFingerprintKey is random per process, so a fingerprint says nothing
// about the secret it was computed from.
var remoteFingerprintKey = func() []byte {
	key := make([]byte, 32)
	if _, err := rand.Read(key); err != nil {
		panic("remote files: no random key: " + err.Error())
	}
	return key
}()

type remoteFingerprint [sha256.Size]byte

// fingerprintTarget identifies everything a connection was opened with,
// including the host key policy it was verified under.
func fingerprintTarget(t fileTarget) remoteFingerprint {
	h := hmac.New(sha256.New, remoteFingerprintKey)
	field := func(b []byte) {
		var n [8]byte
		binary.BigEndian.PutUint64(n[:], uint64(len(b)))
		h.Write(n[:])
		h.Write(b)
	}
	for _, s := range []string{t.Backend, t.Host, strconv.Itoa(t.Port), t.Username, t.Domain, t.Share} {
		field([]byte(s))
	}
	field(t.Secret)
	// A removed or replaced known_hosts entry must be verified again.
	field([]byte(strconv.FormatBool(remote.InsecureHostKey)))
	if file, err := defaultKnownHostsFile(); err == nil {
		if info, err := os.Stat(file); err == nil {
			field([]byte(strconv.FormatInt(info.ModTime().UnixNano(), 10) + "/" + strconv.FormatInt(info.Size(), 10)))
		}
	}
	var out remoteFingerprint
	h.Sum(out[:0])
	return out
}

// pooledRemote is one authenticated connection.
type pooledRemote struct {
	fsys     remoteFS
	probe    func(context.Context) error
	deviceID string
	print    remoteFingerprint
	created  time.Time
	idleAt   time.Time   // guarded by remotePool.mu
	timer    *time.Timer // guarded by remotePool.mu
	dead     atomic.Bool
}

func (c *pooledRemote) destroy() { _ = c.fsys.Close() }

type remotePool struct {
	mu   sync.Mutex
	idle []*pooledRemote // longest idle first
}

var remoteConns = &remotePool{}

// removeLocked takes the idle entries matching drop out of the pool.
func (p *remotePool) removeLocked(drop func(*pooledRemote) bool) []*pooledRemote {
	var removed []*pooledRemote
	kept := p.idle[:0]
	for _, c := range p.idle {
		if drop(c) {
			c.timer.Stop()
			removed = append(removed, c)
		} else {
			kept = append(kept, c)
		}
	}
	clear(p.idle[len(kept):])
	p.idle = kept
	return removed
}

func (p *remotePool) remove(drop func(*pooledRemote) bool) {
	p.mu.Lock()
	removed := p.removeLocked(drop)
	p.mu.Unlock()
	for _, c := range removed {
		c.destroy() // never under the lock: closing may block on the network
	}
}

// discard closes c if it is idle; a leased connection is left to its request.
func (p *remotePool) discard(c *pooledRemote) {
	p.remove(func(other *pooledRemote) bool { return other == c })
}

func (p *remotePool) dropDevice(deviceID string) {
	p.remove(func(c *pooledRemote) bool { return c.deviceID == deviceID })
}

func (p *remotePool) closeIdle() {
	p.remove(func(*pooledRemote) bool { return true })
}

// take returns an idle connection of the device with this fingerprint, or nil.
// Connections of the device with another fingerprint are closed.
func (p *remotePool) take(ctx context.Context, deviceID string, print remoteFingerprint) *pooledRemote {
	p.mu.Lock()
	stale := p.removeLocked(func(c *pooledRemote) bool {
		return c.deviceID == deviceID && (c.print != print || time.Since(c.created) >= remotePoolMaxAge ||
			time.Since(c.idleAt) >= remotePoolIdleTimeout)
	})
	var found *pooledRemote
	var idleFor time.Duration
	for i := len(p.idle) - 1; i >= 0; i-- {
		if c := p.idle[i]; c.deviceID == deviceID {
			found, idleFor = c, time.Since(c.idleAt)
			p.removeLocked(func(other *pooledRemote) bool { return other == c })
			break
		}
	}
	p.mu.Unlock()
	for _, c := range stale {
		c.destroy()
	}
	if found == nil {
		return nil
	}
	if found.dead.Load() {
		found.destroy()
		return nil
	}
	if idleFor > remotePoolProbeAfter {
		probeCtx, cancel := context.WithTimeout(ctx, remotePoolProbeTimeout)
		defer cancel()
		if err := found.probe(probeCtx); err != nil {
			found.destroy()
			return nil
		}
	}
	return found
}

// put keeps a released connection for the next request.
func (p *remotePool) put(c *pooledRemote) {
	p.mu.Lock()
	life := min(remotePoolIdleTimeout, remotePoolMaxAge-time.Since(c.created))
	if c.dead.Load() || life <= 0 {
		p.mu.Unlock()
		c.destroy()
		return
	}
	c.idleAt = time.Now()
	c.timer = time.AfterFunc(life, func() { p.discard(c) })
	p.idle = append(p.idle, c)
	sameDevice := 0
	for _, other := range p.idle {
		if other.deviceID == c.deviceID {
			sameDevice++
		}
	}
	evicted := p.removeLocked(func(other *pooledRemote) bool {
		if sameDevice > remotePoolMaxIdlePerDevice && other.deviceID == c.deviceID {
			sameDevice--
			return true
		}
		return false
	})
	if over := len(p.idle) - remotePoolMaxIdleTotal; over > 0 {
		evicted = append(evicted, p.removeLocked(func(*pooledRemote) bool {
			over--
			return over >= 0
		})...)
	}
	p.mu.Unlock()
	for _, old := range evicted {
		old.destroy()
	}
}

// ---- lease ----

// remoteLease is the backend of one request. Close returns the connection to
// the pool unless the request was cancelled or the connection misbehaved.
type remoteLease struct {
	conn       *pooledRemote
	roots      []string
	ctx        context.Context
	stopCancel func() bool
	broken     atomic.Bool
	released   sync.Once

	mu   sync.Mutex
	busy chan struct{} // closed when the running write has finished
}

func newRemoteLease(ctx context.Context, conn *pooledRemote, roots []string) *remoteLease {
	l := &remoteLease{conn: conn, roots: roots, ctx: ctx}
	// pkg/sftp calls take no context: a cancelled request closes its connection.
	l.stopCancel = context.AfterFunc(ctx, l.cancelled)
	return l
}

func (l *remoteLease) cancelled() {
	l.mu.Lock()
	busy := l.busy
	l.mu.Unlock()
	if busy != nil {
		select {
		case <-busy:
		case <-time.After(remoteCancelGrace):
		}
	}
	l.conn.destroy()
}

func (l *remoteLease) hold() func() {
	done := make(chan struct{})
	l.mu.Lock()
	l.busy = done
	l.mu.Unlock()
	return func() { close(done) }
}

// Close ends the lease. File handles must be closed before.
func (l *remoteLease) Close() error {
	l.released.Do(func() {
		// stopCancel is false when the cancel handler already runs.
		damaged, ok := l.conn.fsys.(interface{ damaged() bool })
		if !l.stopCancel() || l.ctx.Err() != nil || l.broken.Load() || ok && damaged.damaged() {
			l.conn.destroy()
			return
		}
		remoteConns.put(l.conn)
	})
	return nil
}

// plainRemoteError reports that err is an ordinary answer about a file, after
// which the connection is still good.
func plainRemoteError(err error) bool {
	if err == nil || errors.Is(err, os.ErrNotExist) || errors.Is(err, os.ErrPermission) || errors.Is(err, os.ErrExist) ||
		errors.Is(err, errTooManyLinks) {
		return true
	}
	var fe *fileAccessError
	if errors.As(err, &fe) {
		return true
	}
	var status *sftp.StatusError
	if errors.As(err, &status) {
		code := status.FxCode()
		return code != sftp.ErrSSHFxNoConnection && code != sftp.ErrSSHFxConnectionLost
	}
	return smbclient.IsFileStatus(err)
}

func (l *remoteLease) note(err error) error {
	if !plainRemoteError(err) {
		l.broken.Store(true)
	}
	return err
}

func (l *remoteLease) Roots() []string   { return l.roots }
func (l *remoteLease) Backend() string   { return l.conn.fsys.Backend() }
func (l *remoteLease) RootLabel() string { return l.conn.fsys.RootLabel() }

func (l *remoteLease) ReadDir(ctx context.Context, p string) ([]sftpEntry, error) {
	entries, err := l.conn.fsys.ReadDir(ctx, p)
	return entries, l.note(err)
}

func (l *remoteLease) Stat(ctx context.Context, p string) (sftpEntry, error) {
	entry, err := l.conn.fsys.Stat(ctx, p)
	return entry, l.note(err)
}

func (l *remoteLease) Lstat(ctx context.Context, p string) (remoteInfo, error) {
	info, err := l.conn.fsys.Lstat(ctx, p)
	return info, l.note(err)
}

func (l *remoteLease) FollowLinks(ctx context.Context, p string) (string, error) {
	target, err := l.conn.fsys.FollowLinks(ctx, p)
	return target, l.note(err)
}

func (l *remoteLease) Mkdir(ctx context.Context, p string) error {
	return l.note(l.conn.fsys.Mkdir(ctx, p))
}

func (l *remoteLease) Remove(ctx context.Context, p string, isDir bool) error {
	return l.note(l.conn.fsys.Remove(ctx, p, isDir))
}

func (l *remoteLease) Rename(ctx context.Context, from, to string) error {
	return l.note(l.conn.fsys.Rename(ctx, from, to))
}

func (l *remoteLease) Replace(ctx context.Context, from, to string) error {
	return l.note(l.conn.fsys.Replace(ctx, from, to))
}

func (l *remoteLease) Open(ctx context.Context, p string) (io.ReadCloser, int64, error) {
	r, size, err := l.conn.fsys.Open(ctx, p)
	if err != nil {
		return nil, 0, l.note(err)
	}
	reader := &leasedReader{lease: l, r: r}
	if _, ok := r.(io.WriterTo); ok {
		return leasedWriterToReader{reader}, size, nil
	}
	return reader, size, nil
}

func (l *remoteLease) Create(ctx context.Context, p string) (io.WriteCloser, error) {
	w, err := l.conn.fsys.Create(ctx, p)
	if err != nil {
		return nil, l.note(err)
	}
	writer := &leasedWriter{lease: l, w: w}
	// Only offer what the backend's writer has: ReadFrom and Chmod of SFTP.
	if _, ok := w.(sftpWriter); ok {
		return leasedSFTPWriter{writer}, nil
	}
	return writer, nil
}

type leasedReader struct {
	lease *remoteLease
	r     io.ReadCloser
}

func (r *leasedReader) Read(p []byte) (int, error) {
	n, err := r.r.Read(p)
	if err != nil && err != io.EOF {
		r.lease.note(err)
	}
	return n, err
}

func (r *leasedReader) Close() error { return r.lease.note(r.r.Close()) }

// leasedWriterToReader keeps the concurrent reads of *sftp.File.WriteTo.
type leasedWriterToReader struct{ *leasedReader }

func (r leasedWriterToReader) WriteTo(w io.Writer) (int64, error) {
	n, err := r.r.(io.WriterTo).WriteTo(w)
	return n, r.lease.note(err)
}

type leasedWriter struct {
	lease *remoteLease
	w     io.WriteCloser
}

func (w *leasedWriter) Write(p []byte) (int, error) {
	n, err := w.w.Write(p)
	return n, w.lease.note(err)
}

func (w *leasedWriter) Close() error { return w.lease.note(w.w.Close()) }

func (w *leasedWriter) Abort(err error) {
	if a, ok := w.w.(abortableWriter); ok {
		a.Abort(err)
	}
}

// sftpWriter is what *sftp.File offers beyond io.WriteCloser.
type sftpWriter interface {
	io.ReaderFrom
	chmodWriter
}

type leasedSFTPWriter struct{ *leasedWriter }

func (w leasedSFTPWriter) ReadFrom(r io.Reader) (int64, error) {
	n, err := w.w.(sftpWriter).ReadFrom(r)
	return n, w.lease.note(err)
}

func (w leasedSFTPWriter) Chmod(mode os.FileMode) error {
	return w.lease.note(w.w.(sftpWriter).Chmod(mode))
}
