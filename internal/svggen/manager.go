package svggen

import (
	"context"
	"errors"
	"sync"

	"aurago/internal/llamacpp"
	"aurago/internal/onnxrt"
)

var ErrBusy = errors.New("busy")

type Status struct {
	State            string                `json:"state"`
	RuntimeAvailable bool                  `json:"runtime_available"`
	ModelPresent     bool                  `json:"model_present"`
	Device           Device                `json:"device"`
	Download         onnxrt.DownloadStatus `json:"download"`
	Error            string                `json:"error,omitempty"`
	Build            string                `json:"build"`
}

type Manager struct {
	mu     sync.Mutex
	dir    string
	busy   bool
	status Status
}

func runtimeAvailable(dataDir string) bool {
	_, cuda := llamacpp.PreparedServer(dataDir, "cuda", false)
	_, vulkan := llamacpp.PreparedServer(dataDir, "vulkan", false)
	return cuda == nil || vulkan == nil
}

func (m *Manager) Status(dataDir string) Status {
	m.mu.Lock()
	status := m.status
	if m.dir != dataDir {
		status = Status{}
	}
	busy := m.busy
	m.mu.Unlock()
	status.Build = llamacpp.PreparedCommit
	status.RuntimeAvailable = runtimeAvailable(dataDir)
	status.ModelPresent = modelsPresent(dataDir)
	if busy {
		if status.State == "" {
			status.State = "busy"
		}
		return status
	}
	switch {
	case !status.RuntimeAvailable:
		status.State = "runtime_missing"
	case !status.ModelPresent:
		status.State = "model_missing"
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
	}
	m.dir = dataDir
	m.status = Status{State: state, Device: device}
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
	defer m.mu.Unlock()
	m.busy = false
	m.status.State = ""
	m.status.Download = onnxrt.DownloadStatus{}
	m.status.Error = Code(err)
}

func (m *Manager) BeginInstall(ctx context.Context, dataDir string) (<-chan struct{}, error) {
	if !runtimeAvailable(dataDir) {
		return nil, llamacpp.ErrPreparedRuntime
	}
	if !m.begin(dataDir, "installing") {
		return nil, ErrBusy
	}
	done := make(chan struct{})
	go func() {
		defer close(done)
		_, device, err := probeRuntime(ctx, dataDir)
		m.mu.Lock()
		m.status.Device = device
		m.mu.Unlock()
		if err != nil {
			m.finish(err)
			return
		}
		err = installModels(ctx, dataDir, func(progress onnxrt.DownloadStatus) {
			m.mu.Lock()
			m.status.Download = progress
			m.mu.Unlock()
		})
		if err != nil && ctx.Err() == nil {
			err = errDownload
		}
		m.finish(err)
	}()
	return done, nil
}

func (m *Manager) Convert(ctx context.Context, dataDir string, source []byte, progress func(string)) (string, error) {
	return m.convert(ctx, dataDir, source, progress, runLocal)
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
	defer func() { m.finish(err) }()
	progress("preparing")
	png, area, err := prepareImage(source)
	if err != nil {
		return "", err
	}
	if ctx.Err() != nil {
		return "", ctx.Err()
	}
	raw, err := run(ctx, dataDir, png, func(state string, device Device) {
		m.mu.Lock()
		m.status.State = state
		m.status.Device = device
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
	for _, known := range []error{ErrBusy, ErrImage, ErrSVG, ErrNoGPU, ErrVRAM, ErrOutputLimit, ErrModel, errDownload, llamacpp.ErrPreparedRuntime} {
		if errors.Is(err, known) {
			return known.Error()
		}
	}
	return ErrRuntime.Error()
}
