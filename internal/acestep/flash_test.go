package acestep

import (
	"context"
	"encoding/json"
	"errors"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"
	"time"

	"aurago/internal/config"
	"aurago/internal/dockerutil"
)

func flashProfile() Profile {
	return Profile{Model: flashModel, Device: Device{ID: "vulkan:1", Name: "AMD Radeon", Backend: "vulkan",
		UUID: "0000:03:00.0", RenderNodes: []string{"/dev/dri/renderD129"}, Verified: true},
		Quantization: "Q4_0", ComputePrecision: "fp32", MaxDuration: FlashMaxDuration, Fingerprint: "qualified-flash"}
}

func TestFlashHoldsSpeechOnceThroughQualificationAndGeneration(t *testing.T) {
	m := testManager(t)
	want := m.want
	want.Local.Model = config.LocalMusicFlash
	device := flashProfile().Device
	acquired, released := 0, 0
	m.SetFlashAdmission(func(_ context.Context, d Device, reserve float64) (func(), error) {
		if d.UUID != device.UUID || reserve != 1 {
			t.Fatal("incorrect adapter or reserve")
		}
		acquired++
		return func() { released++ }, nil
	})
	remote := want
	remote.DockerHost = "tcp://remote.test:2375"
	for _, w := range []desired{m.want, remote, want, want} {
		if err := m.prepareFlash(t.Context(), w, device); err != nil {
			t.Fatal(err)
		}
	}
	if acquired != 1 || released != 0 {
		t.Fatalf("acquired=%d released=%d", acquired, released)
	}
	m.finishFlash()
	m.finishFlash()
	if released != 1 {
		t.Fatalf("released %d times", released)
	}
	m.SetFlashAdmission(func(context.Context, Device, float64) (func(), error) {
		return func() { released++ }, errors.New("acestep_vram_busy")
	})
	m.want = want
	m.applied = fingerprint(want)
	profile := flashProfile()
	m.status.Profile = &profile
	_, err := m.Generate(t.Context(), Params{Prompt: "piano", Instrumental: true})
	if err == nil || err.Error() != "acestep_vram_busy" || released != 2 || !m.Status().Ready {
		t.Fatalf("failed admission escaped cleanup or submitted a job: %v, releases=%d", err, released)
	}
}

func TestFlashReadyAdapterRespectsSVGReservation(t *testing.T) {
	m := testManager(t)
	m.want.Local.Model = config.LocalMusicFlash
	profile := flashProfile()
	m.status.Profile = &profile
	m.applied = fingerprint(m.want)
	m.idleDeadline = time.Now().Add(idleWindow)
	release := m.HoldGPUStarts()
	defer release()
	ctx, cancel := context.WithTimeout(t.Context(), 50*time.Millisecond)
	defer cancel()
	_, err := m.Generate(ctx, Params{Prompt: "piano", Instrumental: true})
	if err == nil || err.Error() != "acestep_vram_busy" || !m.Status().Ready || m.idleDeadline.IsZero() {
		t.Fatalf("warm adapter bypassed SVG reservation or lost readiness: %v, %+v", err, m.Status())
	}
	release()
	if err := m.waitGPUStart(t.Context()); err != nil {
		t.Fatal(err)
	}
	for _, tc := range []struct {
		params Params
		want   string
	}{
		{Params{Prompt: "vocals"}, "lyrics_required"},
		{Params{Prompt: "long", Instrumental: true, DurationSeconds: 121}, "music_duration_out_of_range"},
	} {
		if _, err := m.Generate(t.Context(), tc.params); err == nil || err.Error() != tc.want {
			t.Errorf("got %v, want %s", err, tc.want)
		}
	}
}

func TestFlashRejectsWrongProfileOnSameImage(t *testing.T) {
	m := testManager(t)
	step := m.want
	flash := step
	flash.Local.Model = config.LocalMusicFlash
	image := manifest().Images["vulkan"]
	profile := flashProfile()
	api := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_ = json.NewEncoder(w).Encode(runtimeStatus{ImagePin: image, Ready: true, Profile: profile})
	}))
	defer api.Close()
	m.baseURL = api.URL
	if err := m.waitReadyFor(t.Context(), image, &step.Local); err == nil || err.Error() != "acestep_profile_changed" {
		t.Fatalf("Flash accepted as ACE-Step: %v", err)
	}
	if err := m.waitReadyFor(t.Context(), image, &flash.Local); err != nil {
		t.Fatal(err)
	}
	var info containerInfo
	info.Config.Image = image
	info.Config.Labels = dockerutil.ManagedLabels(Owner, "music", "runtime", fingerprint(flash))
	if !matchesRelease(info, flash) || matchesRelease(info, step) {
		t.Fatal("model switch did not invalidate qualification")
	}
	profile.Model = "acestep-v15-turbo"
	if profile.matchesModel(flash.Local) {
		t.Fatal("ACE-Step accepted for Flash")
	}
}

func TestFlashUsesOwnedWorkerAndParksOnlyOnMatchingAdapter(t *testing.T) {
	m := testManager(t)
	m.want.Local.Model = config.LocalMusicFlash
	profile := flashProfile()
	m.status.Profile = &profile
	m.applied = fingerprint(m.want)
	m.idleDeadline = time.Now().Add(idleWindow)
	var spec struct {
		Image string
		Env   []string
	}
	labels := dockerutil.ManagedLabels(Owner, "music", "runtime", m.applied)
	stopped := false
	docker := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case r.URL.Path == "/version":
			_, _ = w.Write([]byte(`{"ApiVersion":"1.45"}`))
		case strings.Contains(r.URL.Path, "/volumes/"):
			_ = json.NewEncoder(w).Encode(map[string]any{"Labels": labels})
		case strings.HasSuffix(r.URL.Path, "/containers/create") && r.URL.Query().Get("name") == ContainerName:
			if err := json.NewDecoder(r.Body).Decode(&spec); err != nil {
				t.Error(err)
			}
		case strings.HasSuffix(r.URL.Path, "/"+ContainerName+"/start"):
			w.WriteHeader(http.StatusNoContent)
		case strings.HasSuffix(r.URL.Path, "/"+ContainerName+"/json"):
			_ = json.NewEncoder(w).Encode(map[string]any{"Id": "worker", "State": map[string]bool{"Running": true}, "Config": map[string]any{"Labels": labels}})
		case strings.HasSuffix(r.URL.Path, "/worker/stop"):
			stopped = true
			w.WriteHeader(http.StatusNoContent)
		default:
			t.Errorf("unexpected request %s", r.URL.Path)
		}
	}))
	defer docker.Close()
	m.docker = dockerutil.NewClient(strings.Replace(docker.URL, "http://", "tcp://", 1), time.Second)
	if err := m.createRuntime(t.Context(), m.want, profile.Device, false); err != nil {
		t.Fatal(err)
	}
	if spec.Image != manifest().Images["vulkan"] || !slices.Contains(spec.Env, "AURAGO_MUSIC_MODEL="+config.LocalMusicFlash) ||
		!slices.Contains(spec.Env, "AURAGO_DEVICE_PCI="+profile.Device.UUID) {
		t.Fatal("Flash worker did not receive the Vulkan image, model and PCI selection")
	}
	if parked, busy, err := m.ParkIdleGPUOn(t.Context(), func(string) bool { return false }); parked || busy || err != nil || stopped {
		t.Fatal("unrelated adapter parked")
	}
	if parked, busy, err := m.ParkIdleGPUOn(t.Context(), func(name string) bool { return name == "AMD Radeon" }); !parked || busy || err != nil || !stopped || m.Status().State != "standby" {
		t.Fatalf("idle Flash adapter not parked: %v %v %v %+v", parked, busy, err, m.Status())
	}
}
