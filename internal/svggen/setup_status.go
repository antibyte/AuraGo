package svggen

import (
	"context"
	"errors"
	"time"

	"aurago/internal/llamacpp"
)

const (
	setupWaiting     = "waiting"
	setupRuntime     = "runtime"
	setupGPU         = "gpu"
	setupWaitingVRAM = "waiting_for_vram"
	setupModel       = "model"
	setupReady       = "ready"
)

// SetupStatus is a value-free description of the current preparation step.
type SetupStatus struct {
	Phase   string    `json:"phase"`
	Backend string    `json:"backend,omitempty"`
	Asset   string    `json:"asset,omitempty"`
	Error   string    `json:"error,omitempty"`
	RetryAt time.Time `json:"retry_at,omitzero"`
}

type runtimeSetupFailure struct {
	phase   string
	backend string
	err     error
}

func (e *runtimeSetupFailure) Error() string { return e.err.Error() }
func (e *runtimeSetupFailure) Unwrap() error { return e.err }

// SetSetupRetry publishes the scheduler's next attempt for the current root.
func (m *Manager) SetSetupRetry(dataDir string, next time.Time) {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.dir == dataDir && m.setup.Error != "" {
		m.setup.RetryAt = next
	}
}

func (m *Manager) finishSetup(err error) {
	m.finishSetupWithAssets(err, err == nil)
}

func (m *Manager) finishSetupWithAssets(err error, verified bool) {
	m.mu.Lock()
	m.prepared = verified && (err == nil || errors.Is(err, ErrVRAMBusy))
	var runtimeFailure *runtimeSetupFailure
	if errors.As(err, &runtimeFailure) {
		m.setup.Phase = runtimeFailure.phase
		m.setup.Backend = runtimeFailure.backend
		m.setup.Asset = ""
	}
	var assetError *llamacpp.SVGPackageError
	if errors.As(err, &assetError) {
		m.setup.Asset = assetError.Asset
	}
	switch {
	case err == nil:
		m.setup.Phase = setupReady
		m.setup.Asset = ""
		m.setup.Error = ""
		m.setup.RetryAt = time.Time{}
	case errors.Is(err, context.Canceled):
		m.setup = SetupStatus{Phase: setupWaiting}
	default:
		m.setup.Error = setupErrorCode(err, m.setup.Phase)
	}
	m.mu.Unlock()
	m.finish(err)
}

// SetupRetryable reports whether another attempt can help on the same build.
func SetupRetryable(err error) bool {
	return err != nil && !errors.Is(err, llamacpp.ErrSVGPlatform) && !errors.Is(err, llamacpp.ErrSVGPackageMissing)
}

func setupErrorCode(err error, phase string) string {
	var assetErr *llamacpp.SVGPackageError
	switch {
	case errors.Is(err, llamacpp.ErrSVGPlatform):
		return "platform_unsupported"
	case errors.Is(err, llamacpp.ErrSVGPackageMissing):
		return "runtime_package_missing"
	case errors.Is(err, llamacpp.ErrSVGPackageInvalid):
		return "runtime_package_invalid"
	case phase == setupGPU && errors.Is(err, context.DeadlineExceeded):
		return "gpu_probe_timed_out"
	case errors.Is(err, context.DeadlineExceeded):
		return "setup_timed_out"
	case phase == setupGPU && errors.Is(err, ErrRuntime):
		return "gpu_probe_failed"
	case !errors.Is(err, context.Canceled) && errors.As(err, &assetErr):
		return "runtime_package_failed"
	default:
		return Code(err)
	}
}
