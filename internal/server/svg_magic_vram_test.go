package server

import (
	"context"
	"errors"
	"reflect"
	"testing"
	"time"

	"aurago/internal/acestep"
	"aurago/internal/config"
	"aurago/internal/llamacpp"
	"aurago/internal/localasr"
	"aurago/internal/svggen"
)

func TestFlashAdmissionSharesNanoReservationWithoutHoldingMusic(t *testing.T) {
	nano := localasr.New(t.TempDir())
	defer nano.Close()
	music := acestep.New(&config.Config{}, nil, nil)
	defer music.Close()
	s := &Server{LocalASR: nano, LocalMusic: music}
	held := func() bool { return nano.Status(config.DefaultLocalASR()).Reserved }
	device := svggen.Device{Name: "Radeon", Backend: "vulkan", TotalMiB: 8192, FreeMiB: 5632}
	// No pressure or no confirmed adapter must leave speech entirely alone.
	for _, known := range []bool{false, true} {
		release, err := s.admitFlashOnAMD(t.Context(), 1, func() (svggen.Device, bool) { return device, known })
		if release != nil || err != nil || held() {
			t.Fatal("unnecessary reservation")
		}
	}
	calls := 0
	release, err := s.admitFlashOnAMD(t.Context(), 1, func() (svggen.Device, bool) {
		calls++
		if calls == 1 {
			d := device
			d.FreeMiB--
			return d, true
		}
		if !held() {
			t.Fatal("Nano was not reserved during pressure check")
		}
		return device, true
	})
	if err != nil || release == nil || !held() || calls != 2 {
		t.Fatalf("incorrect reservation, probes %d, err %v", calls, err)
	}
	// Simulate SVG Magic arriving during a native Flash generation.
	endSVG, err := s.admitSVGVRAM(t.Context(), func(context.Context) (svggen.Device, error) {
		return device, nil
	}, func(string, svggen.Device) { t.Fatal("unexpected parking") })
	if err != nil {
		t.Fatal(err)
	}
	release()
	if !held() {
		t.Fatal("ending Flash released SVG Magic's reservation")
	}
	endSVG()
	if held() {
		t.Fatal("leaked Nano reservation")
	}
	device.FreeMiB = 200
	ctx, cancel := context.WithCancel(t.Context())
	cancel()
	if _, err := s.admitFlashOnAMD(ctx, 1, func() (svggen.Device, bool) { return device, true }); !errors.Is(err, context.Canceled) || held() {
		t.Fatalf("failed cancellation or leaked reservation: %v", err)
	}
}

func TestReclaimSVGVRAMProbesBetweenWorkers(t *testing.T) {
	var calls []string
	free := 8
	probe := func(context.Context) (svggen.Device, error) {
		calls = append(calls, "probe")
		device := svggen.Device{FreeMiB: free}
		if free < llamacpp.SVGMinimumFreeMiB {
			return device, svggen.ErrVRAMBusy
		}
		return device, nil
	}
	worker := func(name string, freed int) idleGPUWorker {
		return func(context.Context) (bool, bool, error) {
			calls = append(calls, name)
			free += freed
			return true, false, nil
		}
	}
	workers := []idleGPUWorker{worker("asr", 2400), worker("tts", 2250), worker("llm", 100), worker("ace", 3000)}
	if err := reclaimSVGVRAM(t.Context(), probe, func(string, svggen.Device) {}, workers, 0); err != nil {
		t.Fatal(err)
	}
	if want := []string{"probe", "asr", "probe", "tts", "probe"}; !reflect.DeepEqual(calls, want) {
		t.Fatalf("release sequence %v, want %v", calls, want)
	}
}

func TestReclaimSVGVRAMOnlyRelievesFreeMemoryPressure(t *testing.T) {
	worker := func(context.Context) (bool, bool, error) {
		t.Fatal("managed worker was stopped")
		return false, false, nil
	}
	for _, probeErr := range []error{nil, svggen.ErrVRAM, svggen.ErrNoGPU} {
		probe := func(context.Context) (svggen.Device, error) { return svggen.Device{}, probeErr }
		if err := reclaimSVGVRAM(t.Context(), probe, func(string, svggen.Device) {}, []idleGPUWorker{worker}, 0); !errors.Is(err, probeErr) {
			t.Fatalf("got %v, want %v", err, probeErr)
		}
	}
}

func TestReclaimSVGVRAMWaitCanBeCancelled(t *testing.T) {
	ctx, cancel := context.WithCancel(t.Context())
	defer cancel()
	var phases []string
	probe := func(context.Context) (svggen.Device, error) { return svggen.Device{}, svggen.ErrVRAMBusy }
	worker := func(context.Context) (bool, bool, error) { return false, true, nil }
	err := reclaimSVGVRAM(ctx, probe, func(state string, _ svggen.Device) {
		phases = append(phases, state)
		if state == "waiting_for_vram" {
			cancel()
		}
	}, []idleGPUWorker{worker}, 30*time.Second)
	if !errors.Is(err, context.Canceled) || !reflect.DeepEqual(phases, []string{"freeing_vram", "waiting_for_vram"}) {
		t.Fatalf("waiting outcome %v, %v", err, phases)
	}
}
