package server

import (
	"context"
	"errors"
	"reflect"
	"testing"
	"time"

	"aurago/internal/llamacpp"
	"aurago/internal/svggen"
)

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
