package deployer

import (
	"bytes"
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"strings"
	"sync"
	"time"

	"aurago/internal/config"
	"aurago/internal/llamacpp"
	"aurago/internal/security"
)

const GPUControlVaultKey = "__aurago_speech_lab_gpu_control_key"
const GPUControlPath = "/api/v1/aurago-gpu-reservation"

// WithGPUControlVault enables the private GPU control channel on managed deployments.
func WithGPUControlVault(vault *security.Vault) Option {
	return func(m *Manager) { m.gpuVault = vault }
}

var gpuControlHTTP = &http.Client{
	Timeout:       15 * time.Second,
	Transport:     &http.Transport{DisableKeepAlives: true},
	CheckRedirect: func(*http.Request, []*http.Request) error { return http.ErrUseLastResponse },
}

func (m *Manager) gpuControlKey(create bool) (string, error) {
	if m.gpuVault == nil {
		return "", nil
	}
	key, err := m.gpuVault.ReadSecret(GPUControlVaultKey)
	if err == nil && key != "" {
		security.RegisterSensitive(key)
		return key, nil
	}
	if !create {
		return "", nil
	}
	key, err = llamacpp.RandomAPIKey()
	if err != nil {
		return "", err
	}
	security.RegisterSensitive(key)
	if err := m.gpuVault.WriteSecret(GPUControlVaultKey, key); err != nil {
		return "", err
	}
	return key, nil
}

type GPUReservation struct {
	manager *Manager
	base    string
	host    string
	key     string
	id      string
	backend string
	devices map[string]string
	done    sync.Once
}

func (m *Manager) AcquireGPUReservation(ctx context.Context) (*GPUReservation, error) {
	if !m.operationMu.TryLock() {
		return nil, nil
	}
	keepLock := false
	defer func() {
		if !keepLock {
			m.operationMu.Unlock()
		}
	}()
	op := m.operationSnapshot()
	_, state := m.snapshot()
	if m.requireManaged(op) != nil || len(state.ContainerIDs) == 0 || !config.LocalGPUHost(op.dockerHost, op.runningInDocker) || state.GPUBackend == config.SpeechLabGPUBackendCPU {
		return nil, nil
	}
	base := config.DefaultManagedSpeechLabBaseURL
	if op.runningInDocker {
		base = config.DefaultSpeechLabBaseURL
	}
	if op.readinessBaseURL != base || state.ReadinessBaseURL != base || state.DockerHost != op.dockerHost {
		return nil, nil
	}
	key, err := m.gpuControlKey(false)
	if err != nil || key == "" {
		return nil, err
	}
	id, err := llamacpp.RandomAPIKey()
	if err != nil {
		return nil, err
	}
	lease := &GPUReservation{backend: state.GPUBackend, manager: m, base: base, host: op.dockerHost, key: key, id: id}
	ctx, cancel := context.WithTimeout(ctx, 3*time.Second)
	defer cancel()
	result, err := lease.command(ctx, "hold", "")
	if err != nil {
		// A disconnected response can still have created the reservation.
		cleanup, done := context.WithTimeout(context.Background(), time.Second)
		defer done()
		_, _ = lease.command(cleanup, "release", "")
	}
	if err != nil || result != "held" {
		return nil, err
	}
	keepLock = true
	return lease, nil
}

// Matches rejects ambiguous device assignments from older controllers.
func (r *GPUReservation) Matches(stage, backend string, single bool, match func(string) bool) bool {
	if name := r.devices[stage]; name != "" {
		return match(name)
	}
	return single && (r.backend == backend || r.backend == config.SpeechLabGPUBackendAuto && backend == "vulkan")
}

func (r *GPUReservation) Park(ctx context.Context, stage string) (bool, bool, error) {
	op := r.manager.operationSnapshot()
	if err := r.manager.requireManaged(op); err != nil {
		return false, false, err
	}
	if op.readinessBaseURL != r.base || op.dockerHost != r.host {
		return false, false, fmt.Errorf("speech_lab_gpu_control_stale")
	}
	result, err := r.command(ctx, "park", stage)
	return result == "parked", result == "busy", err
}

func (r *GPUReservation) Release() {
	r.done.Do(func() {
		defer r.manager.operationMu.Unlock()
		ctx, cancel := context.WithTimeout(context.Background(), 3*time.Second)
		defer cancel()
		_, _ = r.command(ctx, "release", "")
	})
}

func (r *GPUReservation) command(ctx context.Context, action, stage string) (string, error) {
	body, err := json.Marshal(map[string]string{"action": action, "lease": r.id, "stage": stage})
	if err != nil {
		return "", err
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, strings.TrimRight(r.base, "/")+GPUControlPath, bytes.NewReader(body))
	if err != nil {
		return "", err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+r.key)
	resp, err := gpuControlHTTP.Do(req)
	if err != nil {
		return "", err
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusNotFound {
		return "", nil
	}
	if resp.StatusCode != http.StatusOK {
		return "", fmt.Errorf("speech_lab_gpu_control_http_%d", resp.StatusCode)
	}
	var result struct {
		State   string
		Devices map[string]string
	}
	if err := json.NewDecoder(io.LimitReader(resp.Body, 4096)).Decode(&result); err != nil {
		return "", err
	}
	if action == "hold" {
		r.devices = result.Devices
	}
	return result.State, nil
}
