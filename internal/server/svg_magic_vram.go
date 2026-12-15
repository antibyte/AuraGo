package server

import (
	"context"
	"errors"
	"math"
	"time"

	"aurago/internal/acestep"
	"aurago/internal/svggen"
)

type idleGPUWorker func(context.Context) (parked, busy bool, err error)

func (s *Server) admitSVGVRAM(ctx context.Context, probe func(context.Context) (svggen.Device, error), progress func(string, svggen.Device)) (func(), error) {
	return s.admitManagedGPU(ctx, probe, progress, true)
}

func (s *Server) admitFlashVRAM(ctx context.Context, gpu acestep.Device, reserveGB float64) (func(), error) {
	return s.admitFlashOnAMD(ctx, reserveGB, func() (svggen.Device, bool) {
		return svggen.LocalAMDDevice(gpu.UUID, gpu.Name)
	})
}

func (s *Server) admitFlashOnAMD(ctx context.Context, reserveGB float64, read func() (svggen.Device, bool)) (func(), error) {
	// The Q4 decoder peaks near 4.5 GiB on Renoir. GGML reports shared
	// heaps too, so require physical headroom as well as the runtime check.
	needed := 4608 + int(math.Ceil(reserveGB*1024))
	first, known := read()
	if !known || first.FreeMiB >= needed {
		return nil, nil
	}
	if first.TotalMiB < needed {
		return nil, errors.New("acestep_insufficient_vram")
	}
	probe := func(context.Context) (svggen.Device, error) {
		current, ok := read()
		if !ok || !current.MatchesAdapter(first.Name) || current.TotalMiB != first.TotalMiB {
			return current, svggen.ErrNoGPU
		}
		if current.FreeMiB < needed {
			return current, svggen.ErrVRAMBusy
		}
		return current, nil
	}
	release, err := s.admitManagedGPU(ctx, probe, func(string, svggen.Device) {}, false)
	if err != nil {
		release()
		if ctx.Err() == context.Canceled {
			return nil, ctx.Err()
		}
		return nil, errors.New("acestep_vram_busy")
	}
	return release, nil
}

// SVG may additionally park the music worker. Flash already holds the
// music operation lock and must never wait for or park its own adapter.
func (s *Server) admitManagedGPU(ctx context.Context, probe func(context.Context) (svggen.Device, error), progress func(string, svggen.Device), includeMusic bool) (func(), error) {
	var current svggen.Device
	reprobe := func(ctx context.Context) (svggen.Device, error) {
		d, err := probe(ctx)
		current = d
		return d, err
	}
	match := func(name string) bool { return current.MatchesAdapter(name) }
	releaseNano := func() {}
	releaseACE := func() {}
	var workers []idleGPUWorker
	if s.LocalASR != nil {
		releaseNano = s.LocalASR.HoldGPUStarts()
		workers = append(workers, func(ctx context.Context) (bool, bool, error) {
			if s.SIPPhone != nil {
				release, err := s.SIPPhone.ReserveSpeechLabStackChange()
				if err != nil {
					return false, true, nil
				}
				defer release()
			}
			return s.LocalASR.ParkIdleGPU(ctx, match)
		})
	}
	if includeMusic && s.LocalMusic != nil {
		releaseACE = s.LocalMusic.HoldGPUStarts()
	}
	var releaseSpeech func()
	if s.SpeechLabDeployer != nil {
		lease, err := s.SpeechLabDeployer.AcquireGPUReservation(ctx)
		if err == nil && lease != nil {
			releaseSpeech = lease.Release
			for _, stage := range []string{"asr", "tts", "llm"} {
				workers = append(workers, func(ctx context.Context) (bool, bool, error) {
					if !lease.Matches(stage, current.Backend, current.SingleAdapter(), match) {
						return false, false, nil
					}
					if s.SpeechLab != nil && s.SpeechLab.ActiveOperations() > 0 {
						return false, true, nil
					}
					if s.SIPPhone != nil {
						release, err := s.SIPPhone.ReserveSpeechLabStackChange()
						if err != nil {
							return false, true, nil
						}
						defer release()
					}
					return lease.Park(ctx, stage)
				})
			}
		}
	}
	if includeMusic && s.LocalMusic != nil {
		workers = append(workers, func(ctx context.Context) (bool, bool, error) { return s.LocalMusic.ParkIdleGPUOn(ctx, match) })
	}
	return func() {
		defer releaseNano()
		defer releaseACE()
		if releaseSpeech != nil {
			releaseSpeech()
		}
	}, reclaimSVGVRAM(ctx, reprobe, progress, workers, 30*time.Second)
}

func reclaimSVGVRAM(ctx context.Context, probe func(context.Context) (svggen.Device, error), progress func(string, svggen.Device), workers []idleGPUWorker, wait time.Duration) error {
	device, err := probe(ctx)
	if !errors.Is(err, svggen.ErrVRAMBusy) {
		return err
	}
	if len(workers) > 0 {
		progress("freeing_vram", device)
	}
	until := time.Now().Add(wait)
	opCtx := ctx
	if wait > 0 {
		var cancel context.CancelFunc
		opCtx, cancel = context.WithDeadline(ctx, until)
		defer cancel()
	}
	for {
		var pending []idleGPUWorker
		for _, worker := range workers {
			if ctx.Err() != nil {
				return ctx.Err()
			}
			if wait > 0 && opCtx.Err() != nil {
				return err
			}
			parked, busy, stopErr := worker(opCtx)
			if busy {
				pending = append(pending, worker)
			}
			if parked || stopErr != nil {
				device, err = probe(ctx)
				if !errors.Is(err, svggen.ErrVRAMBusy) {
					return err
				}
			}
		}
		remaining := time.Until(until)
		if remaining <= 0 {
			return err
		}
		progress("waiting_for_vram", device)
		if remaining > time.Second {
			remaining = time.Second
		}
		timer := time.NewTimer(remaining)
		select {
		case <-ctx.Done():
			timer.Stop()
			return ctx.Err()
		case <-timer.C:
		}
		device, err = probe(ctx)
		if !errors.Is(err, svggen.ErrVRAMBusy) || !time.Now().Before(until) {
			return err
		}
		workers = pending
	}
}
