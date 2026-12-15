package acestep

import (
	"context"
	"fmt"
	"sync"
	"time"

	"aurago/internal/config"
	"aurago/internal/dockerutil"
)

const idleWindow = 120 * time.Second

// FlashAdmission can park managed speech workers for a verified local GPU.
// The server supplies the policy before publishing or starting the manager.
type FlashAdmission func(context.Context, Device, float64) (release func(), err error)

func (m *Manager) SetFlashAdmission(admit FlashAdmission) {
	m.op.Lock()
	defer m.op.Unlock()
	m.admitFlash = admit
}

// Called under op. Keep the same reservation through first-time qualification
// and generation so Nano does not warm up between the two native processes.
func (m *Manager) prepareFlash(ctx context.Context, w desired, device Device) error {
	if w.Local.Model != config.LocalMusicFlash || m.admitFlash == nil || m.releaseFlash != nil ||
		!config.LocalGPUHost(w.DockerHost, w.InDocker) || !device.Verified || device.Backend != "vulkan" {
		return nil
	}
	ctx, cancel := context.WithTimeout(ctx, 30*time.Second)
	defer cancel()
	stop := context.AfterFunc(m.ctx, cancel)
	defer stop()
	release, err := m.admitFlash(ctx, device, *w.Local.VRAMReserveGB)
	if err != nil {
		if release != nil {
			release()
		}
		return err
	}
	m.releaseFlash = release
	return nil
}

func (m *Manager) finishFlash() {
	if m.releaseFlash != nil {
		m.releaseFlash()
		m.releaseFlash = nil
	}
}

func (m *Manager) cancelIdleLocked() {
	if m.idleTimer != nil {
		m.idleTimer.Stop()
		m.idleTimer = nil
	}
	m.idleDeadline = time.Time{}
}

func (m *Manager) armIdle() {
	m.mu.Lock()
	defer m.mu.Unlock()
	m.cancelIdleLocked()
	m.idleDeadline = time.Now().Add(idleWindow)
	m.idleTimer = time.AfterFunc(idleWindow, m.signal)
}

// HoldGPUStarts defers cold starts while SVG owns its GPU admission window.
// Resident ACE-Step models stay usable. Flash loads per job, even when the
// authenticated adapter is already running, so Generate also checks the hold.
func (m *Manager) HoldGPUStarts() func() {
	m.mu.Lock()
	if m.gpuHolds == 0 {
		m.gpuAvailable = make(chan struct{})
	}
	m.gpuHolds++
	m.mu.Unlock()
	return sync.OnceFunc(func() {
		m.mu.Lock()
		defer m.mu.Unlock()
		m.gpuHolds--
		if m.gpuHolds == 0 {
			close(m.gpuAvailable)
			m.gpuAvailable = nil
		}
	})
}

func (m *Manager) waitGPUStart(ctx context.Context) error {
	ctx, cancel := context.WithTimeout(ctx, 30*time.Second)
	defer cancel()
	for {
		m.mu.Lock()
		available := m.gpuAvailable
		m.mu.Unlock()
		if available == nil {
			return ctx.Err()
		}
		select {
		case <-available:
		case <-ctx.Done():
			return fmt.Errorf("acestep_vram_busy")
		}
	}
}

// ParkIdleGPU stops only the qualified, idle GPU worker owned by this manager.
func (m *Manager) ParkIdleGPU(ctx context.Context) (parked, busy bool, err error) {
	return m.ParkIdleGPUOn(ctx, func(string) bool { return true })
}

// ParkIdleGPUOn checks ownership and adapter identity under the operation lock.
func (m *Manager) ParkIdleGPUOn(ctx context.Context, match func(string) bool) (parked, busy bool, err error) {
	if !m.op.TryLock() {
		return false, true, nil
	}
	defer m.op.Unlock()
	m.mu.Lock()
	profile := m.status.Profile
	eligible := config.LocalGPUHost(m.want.DockerHost, m.want.InDocker) && m.want.Enabled && m.want.Writable && !m.manualStop && !m.idleDeadline.IsZero() &&
		m.applied == fingerprint(m.want) && profile != nil && profile.Device.Verified && profile.Device.Backend != "cpu" && match(profile.Device.Name)
	m.mu.Unlock()
	if !eligible {
		return false, false, nil
	}
	if err := m.park(ctx); err != nil {
		return false, false, err
	}
	return true, false, nil
}

func (m *Manager) park(ctx context.Context) error {
	if err := m.stopOwned(ctx, ContainerName); err != nil {
		return err
	}
	m.mu.Lock()
	m.cancelIdleLocked()
	m.mu.Unlock()
	m.setState("standby", "")
	return nil
}

func (m *Manager) connectDocker(ctx context.Context, w desired) error {
	host := dockerutil.NormalizeHost(w.DockerHost)
	if m.docker != nil && m.docker.Host() == host {
		return nil
	}
	if m.docker != nil {
		if err := m.stopOwned(ctx, ContainerName); err != nil {
			return fmt.Errorf("previous_runtime_stop_failed")
		}
		m.docker.CloseIdleConnections()
		m.baseURL = ""
		m.mu.Lock()
		m.applied = ""
		m.cancelIdleLocked()
		m.mu.Unlock()
		m.setState("standby", "")
	}
	m.docker = dockerutil.NewClient(w.DockerHost, 30*time.Second)
	return nil
}

func matchesRelease(info containerInfo, w desired) bool {
	if info.Config.Labels["aurago.fingerprint"] != fingerprint(w) {
		return false
	}
	for backend, image := range manifest().Images {
		if w.Local.Model == config.LocalMusicFlash && backend != "vulkan" {
			continue
		}
		if info.Config.Image == image {
			return true
		}
	}
	return false
}

func (m *Manager) connectQualified(ctx context.Context, w desired, info containerInfo) error {
	if err := m.runtimeKey(); err != nil {
		return err
	}
	if m.baseURL == "" {
		m.baseURL = "http://127.0.0.1:" + listenPort
		if w.InDocker {
			m.baseURL = "http://" + ContainerName + ":8001"
		}
	}
	if !info.State.Running {
		if _, err := m.docker.DoJSON(ctx, "POST", "containers/"+info.ID+"/start", nil, nil); err != nil {
			return err
		}
	}
	if err := m.waitReadyFor(ctx, info.Config.Image, &w.Local); err != nil {
		if !info.State.Running {
			cleanup, cancel := context.WithTimeout(context.Background(), 30*time.Second)
			defer cancel()
			if stopErr := m.stopOwned(cleanup, ContainerName); stopErr != nil {
				return fmt.Errorf("acestep_stop_failed")
			}
		}
		return err
	}
	return nil
}

func (m *Manager) adoptRunning(ctx context.Context, w desired) {
	m.mu.Lock()
	m.attempted = fingerprint(w)
	m.mu.Unlock()
	info, exists, err := m.inspectOwned(ctx, ContainerName)
	if err != nil {
		m.setState("error", safeError(err))
		return
	}
	if !exists || !info.State.Running {
		m.setState("standby", "")
		return
	}
	if matchesRelease(info, w) {
		probe, cancel := context.WithTimeout(ctx, 30*time.Second)
		defer cancel()
		if m.connectQualified(probe, w, info) == nil {
			m.runtimeReady(w)
			return
		}
	}
	if err := m.park(ctx); err != nil {
		m.setState("error", "runtime_stop_failed")
	}
}

func (m *Manager) runtimeReady(w desired) {
	m.mu.Lock()
	m.applied = fingerprint(w)
	m.forceQualification = false
	m.mu.Unlock()
	m.setState("ready", "")
	m.armIdle()
}

// startForUse runs under op. Cold setup has its existing setup budget and
// doesn't consume the inference timeout of the requesting job.
func (m *Manager) startForUse(parent context.Context, w desired) error {
	if err := w.Local.Validate(); err != nil {
		return fmt.Errorf("invalid_local_music_config")
	}
	ctx, cancel := context.WithTimeout(parent, 6*time.Hour)
	defer cancel()
	stopParent := context.AfterFunc(m.ctx, cancel)
	defer stopParent()
	m.mu.Lock()
	revision := fingerprint(w)
	if m.manualStop || fingerprint(m.want) != revision {
		m.mu.Unlock()
		return fmt.Errorf("acestep_not_ready")
	}
	force := m.forceQualification
	warm := m.applied == revision && (m.status.Ready || !m.idleDeadline.IsZero())
	m.setupCancel = cancel
	m.attempted = revision
	m.mu.Unlock()
	defer func() {
		m.mu.Lock()
		m.setupCancel = nil
		m.status.Pending = fingerprint(m.want) != revision || m.startRequested || m.manualStop
		m.mu.Unlock()
	}()
	if warm && !force && m.testConnection(ctx) == nil {
		m.runtimeReady(w)
		return nil
	}
	if err := m.waitGPUStart(ctx); err != nil {
		m.setState("standby", safeError(err))
		return err
	}
	if err := m.connectDocker(ctx, w); err != nil {
		m.setState("error", safeError(err))
		return err
	}
	m.setState("starting", "")
	info, exists, err := m.inspectOwned(ctx, ContainerName)
	if err == nil {
		if exists && !force && matchesRelease(info, w) {
			err = m.connectQualified(ctx, w, info)
		} else {
			err = m.install(ctx, w)
		}
	}
	if err != nil {
		if m.Status().Ready {
			m.armIdle()
		} else if safeError(err) == "acestep_vram_busy" {
			m.setState("standby", "acestep_vram_busy")
		} else {
			m.setState("error", safeError(err))
		}
		return err
	}
	m.runtimeReady(w)
	return nil
}
