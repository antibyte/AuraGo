package chatrt

import (
	"context"
	"errors"
	"path/filepath"
	"runtime"
	"strings"
	"syscall"
	"time"

	"aurago/internal/security"
)

// verifyTimeout bounds one install check (a variable so a test can shorten it).
var verifyTimeout = 2 * time.Minute

// ErrStorageFull indicates that the download and extraction do not fit the configured storage budget.
var ErrStorageFull = errors.New("chat runtime exceeds storage limit")

const (
	installTimeout  = 60 * time.Minute
	diskHeadroomMul = 4
	diskHeadroom    = 64 << 20

	errorHandleDiskFull syscall.Errno = 39  // ERROR_HANDLE_DISK_FULL
	errorDiskFull       syscall.Errno = 112 // ERROR_DISK_FULL
)

// installOp is the one running download. Its fields are guarded by Manager.mu.
type installOp struct {
	done      chan struct{}
	doneBytes map[string]int64
	err       error
	requested string // configured backend the install set was resolved for
}

func (op *installOp) doneTotal() int64 {
	var total int64
	for _, n := range op.doneBytes {
		total += n
	}
	return total
}

// Installed reports whether the install set is complete on disk. It never touches the network; the first call
// verifies the files (hashing the archives) and the result is cached until an install or a backend change.
func (m *Manager) Installed() bool {
	cfg := m.cfg()
	if !cfg.Enabled {
		return false
	}
	return m.installedFor(cfg, m.resolve(m.life))
}

func (m *Manager) installedFor(cfg Config, res resolution) bool {
	if res.unsupported {
		return false
	}
	m.mu.Lock()
	if m.inst != nil {
		m.mu.Unlock()
		return false // a verify would wait for the download's file lock
	}
	if m.installed != nil && m.sameBackendLocked(res) {
		v := *m.installed
		m.mu.Unlock()
		return v
	}
	m.mu.Unlock()

	m.verifyMu.Lock()
	defer m.verifyMu.Unlock()
	m.mu.Lock()
	if m.inst != nil {
		m.mu.Unlock()
		return false
	}
	if m.installed != nil && m.sameBackendLocked(res) {
		v := *m.installed
		m.mu.Unlock()
		return v
	}
	m.mu.Unlock()
	ctx, cancel := context.WithTimeout(m.life, verifyTimeout)
	defer cancel()
	ok := m.launcher.Verify(ctx, cfg.CacheDir, res.assets)
	m.mu.Lock()
	defer m.mu.Unlock()
	if ctx.Err() != nil { // the check was cut short: unknown for this call, not cached, tried again next time
		return false
	}
	// The result belongs to the backend it was computed for: a backend change meanwhile makes it unknown.
	if m.inst == nil && m.installed == nil && m.sameBackendLocked(res) && normalizeBackend(m.cfg().Backend) == res.requested {
		m.installed = &ok
	}
	return ok
}

// Do not cache a verification or installation for the temporary CPU choice of a timed-out probe.
func (m *Manager) sameBackendLocked(res resolution) bool {
	return m.res != nil && m.res.requested == res.requested && m.res.selected == res.selected
}

// Install starts or joins the download and returns when it ends.
func (m *Manager) Install(ctx context.Context) error {
	op, err := m.beginInstall(ctx)
	if err != nil {
		return err
	}
	select {
	case <-op.done:
	case <-ctx.Done():
		return ctx.Err()
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	return op.err
}

// BeginInstall registers the download (state "installing") and returns a channel that closes when it ends; the
// caller reads the result from Status. A second call while installing returns the same channel; with everything
// installed it returns a closed channel. ctx cancels the download, so pass a context that outlives the request
// for a background install.
func (m *Manager) BeginInstall(ctx context.Context) (<-chan struct{}, error) {
	op, err := m.beginInstall(ctx)
	if err != nil {
		return nil, err
	}
	return op.done, nil
}

func (m *Manager) beginInstall(ctx context.Context) (*installOp, error) {
	if err := m.precheck(); err != nil {
		return nil, err
	}
	res := m.resolve(ctx)
	if res.unsupported {
		return nil, ErrUnsupported
	}
	cfg := m.cfg()
	if m.installedFor(cfg, res) {
		m.mu.Lock()
		m.lastErrCode = ""
		m.gpuFailed = false
		m.failedFor = ""
		m.mu.Unlock()
		done := make(chan struct{})
		close(done)
		return &installOp{done: done}, nil
	}
	overBudget := cfg.StorageRemaining != nil && cfg.StorageRemaining() < res.totalBytes()*diskHeadroomMul
	m.mu.Lock()
	if m.closed {
		m.mu.Unlock()
		return nil, ErrClosed
	}
	if m.inst != nil {
		op := m.inst
		m.mu.Unlock()
		if op.requested != res.requested {
			return nil, ErrInstalling
		}
		return op, nil
	}
	if overBudget {
		m.mu.Unlock()
		return nil, ErrStorageFull
	}
	op := &installOp{done: make(chan struct{}), doneBytes: map[string]int64{}, requested: res.requested}
	m.inst = op
	m.lastErrCode = ""
	m.gpuFailed = false
	m.failedFor = ""
	m.installed = nil
	m.wg.Add(1)
	m.mu.Unlock()

	runCtx, cancel := context.WithTimeout(m.life, installTimeout)
	stopAfter := context.AfterFunc(ctx, cancel)
	go func() {
		defer m.wg.Done()
		defer cancel()
		defer stopAfter()
		err := m.runInstall(runCtx, cfg, res, op)
		cancelled := err != nil && (errors.Is(err, context.Canceled) || errors.Is(runCtx.Err(), context.Canceled))
		m.mu.Lock()
		// The result belongs to the backend the install was started for. When the configured backend changed in
		// the meantime, leave the state for the next resolve and check to compute.
		current := m.sameBackendLocked(res) && normalizeBackend(m.cfg().Backend) == op.requested
		switch {
		case err == nil:
			if current {
				ok := true
				m.installed = &ok
			}
		case cancelled:
			op.err = err
			if current {
				m.lastErrCode = "install_cancelled"
			}
			m.log.Warn("Chibi Sensei chat runtime install cancelled", "error", security.Scrub(err.Error()))
		default:
			op.err = err
			if current {
				ok := false
				m.installed = &ok
				m.lastErrCode = installErrorCode(err)
			}
			m.log.Warn("Chibi Sensei chat runtime install failed", "code", installErrorCode(err), "error", security.Scrub(err.Error()))
		}
		m.inst = nil
		m.mu.Unlock()
		close(op.done)
	}()
	return op, nil
}

// precheck answers the states that exclude an install.
func (m *Manager) precheck() error {
	m.mu.Lock()
	closed := m.closed
	m.mu.Unlock()
	if closed {
		return ErrClosed
	}
	if !m.cfg().Enabled {
		return ErrDisabled
	}
	return nil
}

func (m *Manager) runInstall(ctx context.Context, cfg Config, res resolution, op *installOp) error {
	need := res.totalBytes()*diskHeadroomMul + diskHeadroom
	free, err := m.freeDisk(filepath.Dir(cfg.CacheDir))
	switch {
	case err != nil: // a platform without a working probe still installs, without the check
		m.log.Warn("Chibi Sensei chat runtime could not check the free disk space", "error", security.Scrub(err.Error()))
	case free < need:
		return syscall.ENOSPC
	}
	return m.launcher.Install(ctx, cfg.CacheDir, res.assets, func(assetID string, done int64) {
		m.mu.Lock()
		op.doneBytes[assetID] = done
		m.mu.Unlock()
	})
}

// installErrorCode maps an install error to the code the status shows: disk_full, checksum_mismatch or
// download_failed (a cancelled install is reported as install_cancelled by the install goroutine). The raw error only goes to the log.
func installErrorCode(err error) string {
	if isNoSpace(err) {
		return "disk_full"
	}
	msg := err.Error()
	if strings.Contains(msg, "SHA-256") || strings.Contains(msg, "content length") || strings.Contains(msg, "received") {
		return "checksum_mismatch"
	}
	return "download_failed"
}

// isNoSpace reports whether err means the disk is full: ENOSPC or EDQUOT, or ERROR_DISK_FULL and
// ERROR_HANDLE_DISK_FULL on Windows. The error number decides; the English messages are a fallback for errors
// without a number.
func isNoSpace(err error) bool {
	if err == nil {
		return false
	}
	var errno syscall.Errno
	if errors.As(err, &errno) {
		if errno == syscall.ENOSPC || errno == syscall.EDQUOT {
			return true
		}
		return runtime.GOOS == "windows" && (errno == errorDiskFull || errno == errorHandleDiskFull)
	}
	msg := strings.ToLower(err.Error())
	return strings.Contains(msg, "no space left") || strings.Contains(msg, "not enough space on the disk") || strings.Contains(msg, "disk quota exceeded")
}
