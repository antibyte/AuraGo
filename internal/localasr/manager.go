package localasr

import (
	"context"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"sync/atomic"
	"time"

	"aurago/internal/config"
	"aurago/internal/onnxrt"
)

var (
	ErrBusy     = errors.New("local_asr_busy")
	ErrReserved = errors.New("gpu_reserved")
	ErrDisabled = errors.New("local_asr_disabled")
	ErrStale    = errors.New("settings_changed")
	current     atomic.Pointer[Manager]
)

func Default() *Manager     { return current.Load() }
func SetDefault(m *Manager) { current.Store(m) }

type Status struct {
	Requirements
	Version   string                `json:"version"`
	Installed bool                  `json:"installed"`
	Loaded    bool                  `json:"loaded"`
	Device    Device                `json:"device"`
	Devices   []Device              `json:"devices,omitempty"`
	Threads   int                   `json:"threads"`
	Reserved  bool                  `json:"reserved"`
	Parked    bool                  `json:"parked"`
	Busy      bool                  `json:"busy"`
	Operation string                `json:"operation,omitempty"`
	Phase     string                `json:"phase,omitempty"`
	Error     string                `json:"error,omitempty"`
	Fallback  string                `json:"fallback,omitempty"`
	TestMS    int64                 `json:"test_ms"`
	LoadMS    int64                 `json:"load_ms"`
	Download  onnxrt.DownloadStatus `json:"download"`
}

type session interface {
	stop()
	alive() bool
	exchange(context.Context, []byte, string) (string, error)
}

// gate serializes all access to a session. mu protects configuration, status
// and reservations, and is never held while waiting for a worker or config save.
type Manager struct {
	mu         sync.Mutex
	ctx        context.Context
	cancel     context.CancelFunc
	root       string
	gate       chan struct{}
	cfg        config.LocalASRConfig
	generation uint64
	holds      int
	rewarm     bool
	status     Status
	opCancel   context.CancelFunc
	opDone     chan struct{}
	worker     session
	loaded     config.LocalASRConfig
	device     Device
	timer      *time.Timer
	launch     func(context.Context, string, config.LocalASRConfig, Device) (session, error)
	devices    func(context.Context, string, config.LocalASRConfig) []Device
}

func New(dataDir string) *Manager {
	root, _ := filepath.Abs(filepath.Join(dataDir, "local_asr"))
	ctx, cancel := context.WithCancel(context.Background())
	return &Manager{ctx: ctx, cancel: cancel, root: root, gate: make(chan struct{}, 1), devices: enumerate,
		launch: func(ctx context.Context, r string, c config.LocalASRConfig, d Device) (session, error) {
			return startProcess(ctx, r, c, d)
		}}
}
func (m *Manager) Status(c config.LocalASRConfig) Status {
	m.mu.Lock()
	s := m.status
	s.Reserved = m.holds > 0
	s.Parked = m.rewarm
	s.Busy = len(m.gate) > 0
	m.mu.Unlock()
	s.Version = Version
	s.Requirements = requirements(filepath.Dir(m.root), c)
	if st, err := os.Lstat(modelPath(m.root)); err == nil && st.Mode().IsRegular() && st.Size() == model.Size {
		for _, b := range s.Backends {
			if dirOK(runtimeDir(m.root, runtimeKey(b))) {
				s.Installed = true
				break
			}
		}
	}
	return s
}

func (m *Manager) Configure(c config.LocalASRConfig) {
	m.mu.Lock()
	if c == m.cfg || m.ctx.Err() != nil {
		m.mu.Unlock()
		return
	}
	m.cfg = c
	m.generation++
	g := m.generation
	m.rewarm = false
	m.mu.Unlock()
	go m.reconcile(g, false)
}
func (m *Manager) Close() {
	current.CompareAndSwap(m, nil)
	m.cancel()
	m.mu.Lock()
	done := m.opDone
	m.mu.Unlock()
	if done != nil {
		<-done
	}
	m.gate <- struct{}{}
	m.unload()
	<-m.gate
}
func (m *Manager) lock(ctx context.Context) error {
	select {
	case m.gate <- struct{}{}:
		return nil
	case <-ctx.Done():
		return ctx.Err()
	case <-m.ctx.Done():
		return ErrDisabled
	}
}
func (m *Manager) unlock() { <-m.gate }

func (m *Manager) reconcile(g uint64, resume bool) {
	if m.lock(m.ctx) != nil {
		return
	}
	defer m.unlock()
	m.mu.Lock()
	c := m.cfg
	stale := m.generation != g || m.ctx.Err() != nil
	held := m.holds != 0
	if !stale && held && c.Enabled && c.KeepLoaded && (resume || m.loaded != c) && c.Backend != "cpu" {
		m.rewarm = true
	}
	m.mu.Unlock()
	if stale {
		return
	}
	if m.loaded != c || !c.Enabled || resume && m.device.Backend == "cpu" {
		m.unload()
	}
	if !c.Enabled || !c.KeepLoaded || (held && c.Backend != "cpu") || c.Validate() != nil {
		return
	}
	if err := m.ensure(m.ctx, c, false); err != nil {
		m.mu.Lock()
		m.status.Error = errorCode(err)
		m.mu.Unlock()
		return
	}
	m.idle(c)
}
func (m *Manager) unload() {
	if m.timer != nil {
		m.timer.Stop()
		m.timer = nil
	}
	if m.worker != nil {
		m.worker.stop()
		m.worker = nil
	}
	m.device = Device{}
	m.loaded = config.LocalASRConfig{}
	m.mu.Lock()
	m.status.Loaded = false
	m.mu.Unlock()
}
func (m *Manager) idle(c config.LocalASRConfig) {
	if m.timer != nil {
		m.timer.Stop()
	}
	m.mu.Lock()
	temporary := m.holds > 0 && m.device.Backend == "cpu" && c.Backend != "cpu"
	m.mu.Unlock()
	if !c.KeepLoaded || temporary {
		m.unload()
		return
	}
	if c.IdleTimeoutSeconds == 0 {
		return
	}
	var next *time.Timer
	next = time.AfterFunc(time.Duration(c.IdleTimeoutSeconds)*time.Second, func() {
		if m.lock(m.ctx) != nil {
			return
		}
		defer m.unlock()
		if m.timer == next {
			m.unload()
		}
	})
	m.timer = next
}

func (m *Manager) ensure(ctx context.Context, c config.LocalASRConfig, force bool) error {
	if !force && m.worker != nil && m.loaded == c && m.worker.alive() {
		return nil
	}
	m.unload()
	ctx, cancel := context.WithTimeout(ctx, 90*time.Second)
	defer cancel()
	start := time.Now()
	m.mu.Lock()
	m.status.Phase = "loading"
	m.status.Fallback = ""
	m.status.Devices = nil
	m.mu.Unlock()
	defer func() { m.mu.Lock(); m.status.Phase = ""; m.mu.Unlock() }()
	var last error = errUnsupported
	for _, backend := range backends(c) {
		m.mu.Lock()
		held := m.holds > 0
		m.mu.Unlock()
		if held && backend != "cpu" {
			last = ErrReserved
			continue
		}
		ds := []Device{{Backend: backend, Name: strings.ToUpper(backend)}}
		if backend == "vulkan" {
			ds = m.devices(ctx, m.root, c)
		}
		m.mu.Lock()
		m.status.Devices = append(append([]Device{}, m.status.Devices...), ds...)
		m.mu.Unlock()
		if backend != "cpu" {
			last = errGPU
		}
		for _, d := range ds {
			if d.Backend == "vulkan" && c.Device != "auto" && c.Device != d.ID {
				continue
			}
			if ctx.Err() != nil {
				return ctx.Err()
			}
			m.mu.Lock()
			held = m.holds > 0
			m.mu.Unlock()
			if held && backend != "cpu" {
				last = ErrReserved
				break
			}
			w, err := m.launch(ctx, m.root, c, d)
			if err != nil {
				last = err
				continue
			}
			m.mu.Lock()
			if m.holds > 0 && backend != "cpu" {
				if m.cfg == c && c.Enabled && c.KeepLoaded {
					m.rewarm = true
				}
				m.mu.Unlock()
				w.stop()
				last = ErrReserved
				break
			}
			m.worker = w
			m.loaded = c
			m.device = d
			m.status.Loaded = true
			m.status.Device = d
			m.status.Threads = threadCount(c)
			m.status.LoadMS = time.Since(start).Milliseconds()
			if backend == "cpu" && c.Backend != "cpu" {
				m.status.Fallback = errorCode(last)
			}
			if m.status.Operation == "" {
				m.status.Error = ""
			}
			m.mu.Unlock()
			return nil
		}
	}
	return last
}

func errorCode(err error) string {
	if err == nil {
		return ""
	}
	for _, e := range []error{ErrDisabled, ErrBusy, ErrReserved, ErrStale, errVerify, errGPU, errRuntime, errProbe, errUnsupported, errDisk, errAudio, errDecoder} {
		if errors.Is(err, e) {
			return e.Error()
		}
	}
	if errors.Is(err, context.Canceled) {
		return "cancelled"
	}
	if errors.Is(err, context.DeadlineExceeded) {
		return "timeout"
	}
	return "installation_failed"
}

// HoldGPUStarts blocks new GPU sessions. A hot session can still serve until
// pressure on its adapter has been confirmed. Releases may arrive out of order.
func (m *Manager) HoldGPUStarts() func() {
	m.mu.Lock()
	m.holds++
	m.mu.Unlock()
	return sync.OnceFunc(func() {
		m.mu.Lock()
		m.holds--
		resume := m.holds == 0 && m.rewarm && m.cfg.Enabled && m.ctx.Err() == nil
		if m.holds == 0 {
			m.rewarm = false
		}
		g := m.generation
		m.mu.Unlock()
		if resume {
			go m.reconcile(g, true)
		}
	})
}

func (m *Manager) ParkIdleGPU(ctx context.Context, match func(string) bool) (bool, bool, error) {
	m.mu.Lock()
	s := m.status
	held := m.holds > 0
	m.mu.Unlock()
	if !held || !s.Loaded || s.Device.Backend == "cpu" || !match(s.Device.Name) {
		return false, false, nil
	}
	select {
	case m.gate <- struct{}{}:
	default:
		return false, true, nil
	}
	defer m.unlock()
	if ctx.Err() != nil {
		return false, false, ctx.Err()
	}
	if m.worker == nil || m.device.Backend == "cpu" || !match(m.device.Name) {
		return false, false, nil
	}
	m.mu.Lock()
	if m.holds == 0 || m.loaded != m.cfg {
		m.mu.Unlock()
		return false, false, nil
	}
	m.rewarm = m.cfg.Enabled && m.cfg.KeepLoaded
	m.mu.Unlock()
	m.unload()
	return true, false, nil
}
