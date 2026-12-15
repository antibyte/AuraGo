package svggen

import (
	"context"
	"errors"
	"image"
	"sync"

	"aurago/internal/llamacpp"
	"aurago/internal/onnxrt"
)

var ErrBusy = errors.New("busy")

// ConversionOptions keeps backend admission and live events scoped to a single request.
type ConversionOptions struct {
	AdmitGPU GPUAdmission
	Progress func(string)
	Preview  func(string)
}

type Status struct {
	State            string                `json:"state"`
	CanConvert       bool                  `json:"can_convert"`
	RequiredFreeMiB  int                   `json:"required_free_mib"`
	RuntimeAvailable bool                  `json:"runtime_available"`
	ModelPresent     bool                  `json:"model_present"`
	Device           Device                `json:"device"`
	Download         onnxrt.DownloadStatus `json:"download"`
	Error            string                `json:"error,omitempty"`
	Build            string                `json:"build"`
	Setup            SetupStatus           `json:"setup"`
}

type Manager struct {
	mu         sync.Mutex
	dir        string
	busy       bool
	prepared   bool
	status     Status
	setup      SetupStatus
	releaseGPU func()
}

func runtimeAvailable(dataDir string) bool {
	return llamacpp.SVGServerPresent(dataDir, "cuda") || llamacpp.SVGServerPresent(dataDir, "vulkan")
}

func (m *Manager) NeedsSetup(dataDir string) bool {
	m.mu.Lock()
	prepared := m.dir == dataDir && m.prepared
	memoryBusy := m.dir == dataDir && m.setup.Error == ErrVRAMBusy.Error()
	busy := m.busy
	m.mu.Unlock()
	return !busy && (memoryBusy || !prepared || !runtimeAvailable(dataDir) || !modelsPresent(dataDir))
}

func (m *Manager) Status(dataDir string) Status {
	m.mu.Lock()
	status := m.status
	prepared := m.dir == dataDir && m.prepared
	if m.dir != dataDir {
		status = Status{}
	} else {
		status.Setup = m.setup
	}
	busy := m.busy
	m.mu.Unlock()
	status.Build = llamacpp.PreparedCommit
	status.RuntimeAvailable = runtimeAvailable(dataDir)
	status.ModelPresent = modelsPresent(dataDir)
	status.RequiredFreeMiB = llamacpp.SVGMinimumFreeMiB
	status.CanConvert = !busy && prepared && status.RuntimeAvailable && status.ModelPresent &&
		(status.Setup.Error == "" || status.Setup.Error == ErrVRAMBusy.Error())
	if status.Setup.Phase == "" {
		status.Setup.Phase = setupWaiting
	}
	if status.Setup.Error != "" {
		status.Error = status.Setup.Error
	}
	if busy {
		if status.State == "" {
			status.State = "busy"
		}
		return status
	}
	switch {
	case status.Setup.Error != "":
		status.State = "setup_failed"
	case !status.RuntimeAvailable:
		status.State = "runtime_missing"
	case !status.ModelPresent:
		status.State = "model_missing"
	case !prepared:
		status.State = "installing"
	default:
		status.State = "ready"
	}
	return status
}

func (m *Manager) begin(dataDir, state string) bool {
	m.mu.Lock()
	defer m.mu.Unlock()
	if m.busy {
		return false
	}
	device := m.status.Device
	if m.dir != dataDir {
		device = Device{}
		m.prepared = false
		m.setup = SetupStatus{}
	}
	m.dir = dataDir
	m.status = Status{State: state, Device: device}
	if state == "installing" {
		m.setup = SetupStatus{Phase: setupRuntime}
		m.status.Device = Device{}
	}
	m.busy = true
	return true
}

func (m *Manager) finish(err error) {
	var stopping *runtimeStopping
	if errors.As(err, &stopping) {
		m.mu.Lock()
		m.status.State = "busy"
		m.status.Error = Code(err)
		m.mu.Unlock()
		go func() {
			<-stopping.done
			m.release(err)
		}()
		return
	}
	m.release(err)
}

func (m *Manager) release(err error) {
	m.mu.Lock()
	release := m.releaseGPU
	m.releaseGPU = nil
	m.mu.Unlock()
	if release != nil {
		release()
	}
	m.mu.Lock()
	defer m.mu.Unlock()
	m.busy = false
	m.status.State = ""
	m.status.Download = onnxrt.DownloadStatus{}
	m.status.Error = Code(err)
}

// Prepare installs and probes the runtime before downloading the model.
func (m *Manager) Prepare(ctx context.Context, dataDir string) (err error) {
	if !m.begin(dataDir, "installing") {
		return ErrBusy
	}
	m.mu.Lock()
	verified := m.prepared && modelsPresent(dataDir)
	m.mu.Unlock()
	defer func() { m.finishSetupWithAssets(err, verified) }()
	progress := func(download onnxrt.DownloadStatus) {
		m.mu.Lock()
		m.status.Download = download
		m.mu.Unlock()
	}
	step := func(phase, backend string) {
		m.mu.Lock()
		m.setup.Phase = phase
		m.setup.Backend = backend
		m.setup.Asset = ""
		m.status.Download = onnxrt.DownloadStatus{}
		m.mu.Unlock()
	}
	waiting := func(device Device) {
		m.mu.Lock()
		m.setup = SetupStatus{Phase: setupWaitingVRAM, Backend: device.Backend}
		m.status.Device = device
		m.mu.Unlock()
	}
	_, device, err := probeRuntime(ctx, dataDir, progress, step, waiting)
	if err != nil && !errors.Is(err, ErrVRAMBusy) {
		return err
	}
	if verified {
		return err
	}
	gpuErr := err
	step(setupModel, device.Backend)
	if err := installModels(ctx, dataDir, progress, func(asset string) {
		m.mu.Lock()
		m.setup.Asset = asset
		m.status.Download = onnxrt.DownloadStatus{}
		m.mu.Unlock()
	}); err != nil {
		if ctx.Err() != nil {
			return ctx.Err()
		}
		return errDownload
	}
	verified = true
	return gpuErr
}

func (m *Manager) Convert(ctx context.Context, dataDir string, source []byte, progress func(string)) (string, error) {
	return m.ConvertWithPreview(ctx, dataDir, source, progress, nil)
}

// ConvertWithPreview publishes passive drafts for this request only. Only a
// successful return value is complete and suitable for export.
func (m *Manager) ConvertWithPreview(ctx context.Context, dataDir string, source []byte, progress, preview func(string)) (string, error) {
	return m.ConvertWithAdmission(ctx, dataDir, source, ConversionOptions{Progress: progress, Preview: preview})
}

func (m *Manager) ConvertWithAdmission(ctx context.Context, dataDir string, source []byte, options ConversionOptions) (string, error) {
	if options.Progress == nil {
		options.Progress = func(string) {}
	}
	return m.convert(ctx, dataDir, source, options.Progress, func(ctx context.Context, dataDir string, png []byte, area image.Rectangle, update func(string, Device)) (string, error) {
		options.Preview = previewUpdates(area, options.Preview)
		return runLocal(ctx, dataDir, png, update, options, func(release func()) {
			m.mu.Lock()
			m.releaseGPU = release
			m.mu.Unlock()
		})
	})
}

func (m *Manager) finishConversion(err error) {
	var failure *runtimeSetupFailure
	if !errors.Is(err, context.Canceled) && errors.As(err, &failure) {
		m.mu.Lock()
		verified := m.prepared && errors.Is(err, ErrVRAMBusy) && modelsPresent(m.dir)
		m.mu.Unlock()
		m.finishSetupWithAssets(err, verified)
		return
	}
	if errors.Is(err, ErrModel) || errors.Is(err, llamacpp.ErrPreparedRuntime) || errors.Is(err, llamacpp.ErrSVGPackageInvalid) {
		m.mu.Lock()
		m.prepared = false
		m.setup = SetupStatus{Phase: setupWaiting}
		m.mu.Unlock()
	}
	m.finish(err)
}

func (m *Manager) convert(ctx context.Context, dataDir string, source []byte, progress func(string), run runner) (out string, err error) {
	if !runtimeAvailable(dataDir) {
		return "", llamacpp.ErrPreparedRuntime
	}
	if !modelsPresent(dataDir) {
		return "", ErrModel
	}
	if !m.begin(dataDir, "preparing") {
		return "", ErrBusy
	}
	defer func() { m.finishConversion(err) }()
	progress("preparing")
	png, area, err := prepareImage(source)
	if err != nil {
		return "", err
	}
	if ctx.Err() != nil {
		return "", ctx.Err()
	}
	raw, err := run(ctx, dataDir, png, area, func(state string, device Device) {
		m.mu.Lock()
		m.status.State = state
		m.status.Device = device
		if state == "generating" {
			m.prepared = true
			m.setup = SetupStatus{Phase: setupReady, Backend: device.Backend}
		}
		m.mu.Unlock()
		progress(state)
	})
	if err != nil {
		return "", err
	}
	if ctx.Err() != nil {
		return "", ctx.Err()
	}
	progress("validating")
	return safeSVG(raw, area)
}

var errDownload = errors.New("download_failed")

// Code returns a stable, value-free error identifier.
func Code(err error) string {
	switch {
	case err == nil:
		return ""
	case errors.Is(err, context.Canceled):
		return "cancelled"
	case errors.Is(err, context.DeadlineExceeded):
		return "timed_out"
	}
	for _, known := range []error{ErrBusy, ErrImage, ErrSVG, ErrNoGPU, ErrVRAM, ErrVRAMBusy, ErrOutputLimit, ErrModel, errDownload, llamacpp.ErrPreparedRuntime} {
		if errors.Is(err, known) {
			return known.Error()
		}
	}
	return ErrRuntime.Error()
}
