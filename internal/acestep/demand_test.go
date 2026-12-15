package acestep

import (
	"context"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"aurago/internal/dockerutil"
	"aurago/internal/security"
)

func TestIdleRuntimeStopsAfterDeadline(t *testing.T) {
	m := testManager(t)
	m.status.Profile.Device = Device{Backend: "vulkan", Verified: true}
	m.key = "test-private-key"
	api := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_ = json.NewEncoder(w).Encode(runtimeStatus{Ready: true, Profile: *m.Status().Profile})
	}))
	t.Cleanup(api.Close)
	m.baseURL = api.URL
	var stops atomic.Int32
	docker := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case r.URL.Path == "/version":
			_, _ = io.WriteString(w, `{"ApiVersion":"1.45"}`)
		case r.Method == http.MethodPost && strings.HasSuffix(r.URL.Path, "/worker/stop"):
			stops.Add(1)
			w.WriteHeader(http.StatusNoContent)
		default:
			_ = json.NewEncoder(w).Encode(map[string]any{
				"Id": "worker", "State": map[string]bool{"Running": stops.Load() == 0},
				"Config": map[string]any{"Labels": dockerutil.ManagedLabels(Owner, "music", "runtime", "qualified")},
			})
		}
	}))
	t.Cleanup(docker.Close)
	m.want.DockerHost = strings.Replace(docker.URL, "http://", "tcp://", 1)
	m.docker = dockerutil.NewClient(m.want.DockerHost, time.Second)
	m.applied = fingerprint(m.want)
	lastUse := time.Now()
	m.idleDeadline = lastUse.Add(idleWindow)
	m.reconcile()
	if stops.Load() != 0 || !m.Status().Ready {
		t.Fatal("runtime stopped before its idle deadline")
	}
	m.idleDeadline = lastUse.Add(-time.Millisecond)
	m.reconcile()
	m.reconcile()
	if stopped := stops.Load(); stopped != 1 || m.Status().State != "standby" || m.Status().Ready {
		t.Fatalf("idle worker stopped %d times, status %+v", stopped, m.Status())
	}
	if m.applied != fingerprint(m.want) || m.Status().Profile == nil {
		t.Fatal("parking discarded the qualified runtime")
	}
}

func TestHeldGPUStartCanBeCancelledAndReopened(t *testing.T) {
	m := testManager(t)
	release := m.HoldGPUStarts()
	defer release()
	m.op.Lock()
	if parked, busy, err := m.ParkIdleGPU(context.Background()); parked || !busy || err != nil {
		t.Fatalf("active worker was eligible for parking: %t %t %v", parked, busy, err)
	}
	m.op.Unlock()
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	if err := m.waitGPUStart(ctx); err == nil || err.Error() != "acestep_vram_busy" {
		t.Fatalf("cold start passed the GPU reservation: %v", err)
	}
	release()
	if err := m.waitGPUStart(context.Background()); err != nil {
		t.Fatalf("cold start still blocked: %v", err)
	}
}

func TestDemandResumesQualifiedParkedWorker(t *testing.T) {
	m := testManager(t)
	var err error
	m.vault, err = security.NewVault(strings.Repeat("a", 64), filepath.Join(t.TempDir(), "vault.bin"))
	if err != nil {
		t.Fatal(err)
	}
	if err := m.vault.WriteSecret(VaultKey, "test-private-key"); err != nil {
		t.Fatal(err)
	}
	m.status.Profile.Device = Device{Backend: "vulkan", Verified: true}
	m.setState("standby", "")
	image := manifest().Images["vulkan"]
	var starts atomic.Int32
	api := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/aurago/status" || starts.Load() != 1 {
			t.Errorf("unexpected readiness probe: %s, starts %d", r.URL.Path, starts.Load())
		}
		_ = json.NewEncoder(w).Encode(runtimeStatus{ImagePin: image, Ready: true, Profile: *m.Status().Profile})
	}))
	t.Cleanup(api.Close)
	m.baseURL = api.URL
	docker := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case r.URL.Path == "/version":
			_, _ = io.WriteString(w, `{"ApiVersion":"1.45"}`)
		case r.Method == http.MethodPost && strings.HasSuffix(r.URL.Path, "/worker/start"):
			starts.Add(1)
			w.WriteHeader(http.StatusNoContent)
		case r.Method == http.MethodGet && strings.HasSuffix(r.URL.Path, "/"+ContainerName+"/json"):
			_ = json.NewEncoder(w).Encode(map[string]any{
				"Id": "worker", "State": map[string]bool{"Running": starts.Load() != 0},
				"Config": map[string]any{"Image": image, "Labels": dockerutil.ManagedLabels(Owner, "music", "runtime", fingerprint(m.want))},
			})
		default:
			t.Errorf("unexpected Docker call: %s %s", r.Method, r.URL.Path)
			w.WriteHeader(http.StatusNotFound)
		}
	}))
	t.Cleanup(docker.Close)
	m.want.DockerHost = strings.Replace(docker.URL, "http://", "tcp://", 1)
	m.docker = dockerutil.NewClient(m.want.DockerHost, time.Second)
	m.applied = fingerprint(m.want)
	if err := m.startForUse(t.Context(), m.want); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		m.mu.Lock()
		defer m.mu.Unlock()
		m.cancelIdleLocked()
	})
	if starts.Load() != 1 || !m.Status().Ready || m.idleDeadline.IsZero() {
		t.Fatalf("qualified worker did not resume: %+v", m.Status())
	}
}
