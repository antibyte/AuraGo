package localasr

import (
	"bytes"
	"context"
	"encoding/binary"
	"errors"
	"os"
	"path/filepath"
	"strings"
	"sync/atomic"
	"testing"
	"time"

	"aurago/internal/config"
	"aurago/internal/onnxrt"
)

func probeWAV() []byte {
	data := make([]byte, 44+len(sample))
	copy(data, "RIFF")
	binary.LittleEndian.PutUint32(data[4:], uint32(len(data)-8))
	copy(data[8:], "WAVEfmt ")
	for i, v := range []uint32{16, 65537, sampleRate, 2 * sampleRate, 16<<16 | 2} {
		binary.LittleEndian.PutUint32(data[16+i*4:], v)
	}
	copy(data[36:], "data")
	binary.LittleEndian.PutUint32(data[40:], uint32(len(sample)))
	copy(data[44:], sample)
	return data
}

type fakeSession struct {
	backend string
	stopped atomic.Bool
}

func (f *fakeSession) alive() bool { return !f.stopped.Load() }
func (f *fakeSession) stop()       { f.stopped.Store(true) }
func (f *fakeSession) exchange(ctx context.Context, _ []byte, _ string) (string, error) {
	return f.backend, ctx.Err()
}

func fixture(t *testing.T) (*Manager, config.LocalASRConfig) {
	t.Helper()
	if _, ok := packages[runtimeKey("vulkan")]; !ok {
		t.Skip("requires a pinned Vulkan target")
	}
	c := config.DefaultLocalASR()
	c.Enabled = true
	m := New(t.TempDir())
	t.Cleanup(m.Close)
	m.devices = func(context.Context, string, config.LocalASRConfig) []Device {
		return []Device{{Backend: "vulkan", ID: "1", Name: "Arc"}}
	}
	m.launch = func(_ context.Context, _ string, _ config.LocalASRConfig, d Device) (session, error) {
		return &fakeSession{backend: d.Backend}, nil
	}
	m.cfg = c
	m.reconcile(0, false)
	return m, c
}
func waitStatus(t *testing.T, m *Manager, c config.LocalASRConfig, ok func(Status) bool) {
	t.Helper()
	until := time.Now().Add(4 * time.Second)
	for {
		s := m.Status(c)
		if ok(s) {
			return
		}
		if time.Now().After(until) {
			t.Fatalf("status: %+v", s)
		}
		time.Sleep(5 * time.Millisecond)
	}
}
func TestReservationResumesOnlyPreviouslyLoadedGPU(t *testing.T) {
	m, c := fixture(t)
	match := func(name string) bool { return name == "Arc" }
	release, second := m.HoldGPUStarts(), m.HoldGPUStarts()
	if park, _, _ := m.ParkIdleGPU(t.Context(), func(string) bool { return false }); park {
		t.Fatal("unrelated device parked")
	}
	if err := m.lock(t.Context()); err != nil {
		t.Fatal(err)
	}
	if park, busy, _ := m.ParkIdleGPU(t.Context(), match); park || !busy {
		t.Fatal("active worker interrupted")
	}
	m.unlock()
	if park, _, _ := m.ParkIdleGPU(t.Context(), match); !park {
		t.Fatal("idle worker not parked")
	}
	release()
	release()
	text, err := m.Transcribe(t.Context(), c, "", probeWAV())
	if err != nil || text != "cpu" || !m.Status(c).Parked || m.Status(c).Loaded {
		t.Fatalf("temporary CPU %q %v", text, err)
	}
	second()
	waitStatus(t, m, c, func(s Status) bool { return !s.Reserved && s.Loaded && s.Device.Backend == "vulkan" })
	if text, err = m.Transcribe(t.Context(), c, "", probeWAV()); err != nil || text != "vulkan" {
		t.Fatal(text, err)
	}
}
func TestReservationWithoutPermissionAndDisable(t *testing.T) {
	m, c := fixture(t)
	c.CPUFallback = false
	m.Configure(c)
	if _, err := m.Transcribe(t.Context(), c, "", probeWAV()); err != nil {
		t.Fatal(err)
	}
	waitStatus(t, m, c, func(s Status) bool { return !s.Busy })
	release := m.HoldGPUStarts()
	if park, _, _ := m.ParkIdleGPU(t.Context(), func(string) bool { return true }); !park {
		t.Fatal("not parked")
	}
	if _, err := m.Transcribe(t.Context(), c, "", probeWAV()); !errors.Is(err, ErrReserved) {
		t.Fatal(err)
	}
	c.Enabled = false
	m.Configure(c)
	release()
	if _, err := m.Transcribe(t.Context(), c, "", probeWAV()); !errors.Is(err, ErrDisabled) {
		t.Fatal(err)
	}
	if s := m.Status(c); s.Reserved || s.Parked || s.Loaded {
		t.Fatalf("stale worker restarted %+v", s)
	}
}
func TestRuntimeManifestAndPassiveStatus(t *testing.T) {
	for k, b := range packages {
		if err := onnxrt.ValidateAssetSpec(runtimeSpec(b)); err != nil {
			t.Fatal(err)
		}
		seen := map[string]bool{}
		for _, p := range b.Files {
			if seen[p.Name] || filepath.Base(p.Name) != p.Name || p.Size < 1 || len(p.SHA256) != 64 {
				t.Fatal(k, p.Name)
			}
			seen[p.Name] = true
		}
	}
	m := New(t.TempDir())
	defer m.Close()
	c := config.DefaultLocalASR()
	if s := m.Status(c); s.Installed || s.Loaded || s.DownloadBytes < model.Size {
		t.Fatal(s)
	}
	if _, err := os.Stat(m.root); !os.IsNotExist(err) {
		t.Fatal("passive read created runtime data")
	}
}
func TestNanoDevicesAndFrames(t *testing.T) {
	ds := vulkanDevices("ggml_vulkan: 0 = iGPU (Intel Corporation) | uma: 1 |\nggml_vulkan: 1 = GPU (NVIDIA) | uma: 0 |", "4,7")
	if len(ds) != 2 || ds[0].ID != "7" || ds[0].Name != "GPU" || ds[1].ID != "4" {
		t.Fatal(ds)
	}
	var sizes []int
	if err := readFrames(bytes.NewReader(make([]byte, maxFrame+32)), func(p []byte) error { sizes = append(sizes, len(p)); return nil }); err != nil || len(sizes) != 2 || sizes[1] != 32 {
		t.Fatal(err, sizes)
	}
	if err := readFrames(strings.NewReader("a"), func([]byte) error { return nil }); err == nil {
		t.Fatal("accepted half a sample")
	}
}

func TestFailedActivationAndCleanup(t *testing.T) {
	m, c := fixture(t)
	next := c
	next.Language = "de"
	// The tested generation must be discarded on persistence failure.
	if err := m.operation(t.Context(), 0, "test", c, nil); err != nil {
		t.Fatal(err)
	}
	if err := m.lock(t.Context()); err != nil {
		t.Fatal(err)
	}
	err := m.testAndCommit(t.Context(), 0, next, c, true, func() error { return ErrStale })
	m.unlock()
	if !errors.Is(err, ErrStale) {
		t.Fatal(err)
	}
	waitStatus(t, m, c, func(s Status) bool { return s.Loaded && !s.Busy })
	if err := m.lock(t.Context()); err != nil {
		t.Fatal(err)
	}
	defer m.unlock()
	if m.cfg != c || m.loaded != c || m.worker == nil {
		t.Fatal("previous settings not restored")
	}
}

func TestCorruptRuntimeRejected(t *testing.T) {
	root := t.TempDir()
	file := pin{Name: "lib.so", Size: 3, SHA256: "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"}
	b := bundle{Files: map[string]pin{"lib.so": file}}
	path := filepath.Join(root, file.Name)
	if err := os.WriteFile(path, []byte("abc"), 0600); err != nil {
		t.Fatal(err)
	}
	if !verified(root, b) {
		t.Fatal("valid library rejected")
	}
	if err := os.WriteFile(path, []byte("abd"), 0600); err != nil {
		t.Fatal(err)
	}
	if verified(root, b) {
		t.Fatal("accepted modified library")
	}
}
