package localasr

import (
	"context"
	"errors"
	"os"
	"time"

	"aurago/internal/config"
	"aurago/internal/onnxrt"
)

func (m *Manager) Cancel() {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.opCancel != nil {
		m.opCancel()
	}
}

// Begin runs one explicit administrative operation. Commit persists the
// tested settings only if the caller's original configuration is still current.
func (m *Manager) Begin(action string, c config.LocalASRConfig, commit func() error) error {
	if err := c.Validate(); err != nil {
		return err
	}
	switch action {
	case "install", "repair", "test", "disable", "remove":
	default:
		return errors.New("invalid_action")
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.ctx.Err() != nil {
		return ErrDisabled
	}
	if m.opDone != nil {
		return ErrBusy
	}
	ctx, cancel := context.WithTimeout(m.ctx, 30*time.Minute)
	m.opCancel = cancel
	m.opDone = make(chan struct{})
	m.status.Operation = action
	m.status.Error = ""
	m.status.Download = onnxrt.DownloadStatus{}
	go func(g uint64) {
		defer cancel()
		err := m.operation(ctx, g, action, c, commit)
		m.mu.Lock()
		m.status.Operation = ""
		m.status.Error = errorCode(err)
		m.status.Phase = ""
		close(m.opDone)
		m.opDone = nil
		m.opCancel = nil
		m.mu.Unlock()
	}(m.generation)
	return nil
}

func (m *Manager) operation(ctx context.Context, g uint64, action string, c config.LocalASRConfig, commit func() error) error {
	if action == "install" || action == "repair" {
		if err := install(ctx, m.root, c, func(p onnxrt.DownloadStatus) {
			m.mu.Lock()
			m.status.Download = p
			m.mu.Unlock()
		}); err != nil {
			return err
		}
	}
	if err := m.lock(ctx); err != nil {
		return err
	}
	defer m.unlock()
	m.mu.Lock()
	stale := g != m.generation
	held := m.holds != 0
	old := m.cfg
	m.mu.Unlock()
	if stale {
		return ErrStale
	}
	if ctx.Err() != nil {
		return ctx.Err()
	}
	if action == "disable" || action == "remove" {
		if err := commit(); err != nil {
			return err
		}
		m.unload()
		if action == "remove" {
			if _, err := os.Lstat(m.root); os.IsNotExist(err) {
				return nil
			}
			if !dirOK(m.root) {
				return errVerify
			}
			return os.RemoveAll(m.root)
		}
		return nil
	}
	if held && c.Backend != "cpu" {
		return ErrReserved
	}
	return m.testAndCommit(ctx, g, c, old, action != "test", commit)
}

// testAndCommit runs under gate after optional file provisioning.
func (m *Manager) testAndCommit(ctx context.Context, g uint64, c, old config.LocalASRConfig, activate bool, commit func() error) error {
	// An upgrade must fit on the same GPU as the existing session. Keep the
	// previous settings on failure and restore their warm state after unlocking.
	previousWarm := m.worker != nil && old.Enabled && old.KeepLoaded
	success := false
	defer func() {
		if !success {
			m.unload()
			if previousWarm {
				go m.reconcile(g, true)
			}
		}
	}()
	if err := m.ensure(ctx, c, activate); err != nil {
		if ctx.Err() != nil {
			return ctx.Err()
		}
		return err
	}
	m.mu.Lock()
	if m.holds > 0 && c.Backend != "cpu" {
		m.mu.Unlock()
		return ErrReserved
	}
	m.status.Phase = "testing"
	m.mu.Unlock()
	start := time.Now()
	text, err := m.worker.exchange(ctx, sample, "en")
	if ctx.Err() != nil {
		return ctx.Err()
	}
	if err != nil || text == "" {
		return errProbe
	}
	m.mu.Lock()
	m.status.TestMS = time.Since(start).Milliseconds()
	m.mu.Unlock()
	if ctx.Err() != nil {
		return ctx.Err()
	}
	if activate {
		if err := commit(); err != nil {
			return err
		}
	}
	success = true
	m.idle(c)
	return nil
}
