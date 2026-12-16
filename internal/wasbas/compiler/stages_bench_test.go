package compiler

import (
	"bytes"
	"context"
	"runtime"
	"sync/atomic"
	"testing"
	"time"

	"aurago/internal/wasbas/codegen"
	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/examples"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/lower"
	"aurago/internal/wasbas/opt"
	"aurago/internal/wasbas/project"
	"aurago/internal/wasbas/resume"
	"aurago/internal/wasbas/sema"
	"aurago/internal/wasbas/wasm"
)

func BenchmarkBuildIDE10k(b *testing.B) {
	src := gen10k()
	for b.Loop() {
		r := Build(b.Context(), project.Single("gen10k.bas", src), ir.ProfileIDERun)
		if r.Wasm == nil {
			b.Fatal(r.Diagnostics)
		}
	}
}

// Compare the cost of a guarded call with the wait at the slot gate alone.
// The queue workload uses at least twice as many workers as slots and yields
// once per slot holder. Measure each wait separately from the holder's work.
func BenchmarkCompilerAdmission(b *testing.B) {
	b.Run("Guarded", func(b *testing.B) {
		ctx := b.Context()
		b.RunParallel(func(pb *testing.PB) {
			for pb.Next() {
				if _, ds := guarded(ctx, func() bool { return true }); len(ds) != 0 {
					b.Error(ds)
					return
				}
			}
		})
	})
	b.Run("Queue", func(b *testing.B) {
		ctx := b.Context()
		cpus := runtime.GOMAXPROCS(0)
		b.SetParallelism((2*Slots + cpus - 1) / cpus)
		var waits atomic.Int64
		b.RunParallel(func(pb *testing.PB) {
			var total time.Duration
			for pb.Next() {
				start := time.Now()
				if !acquireSlot(ctx) {
					b.Error(ctx.Err())
					return
				}
				total += time.Since(start)
				runtime.Gosched()
				releaseSlot()
			}
			waits.Add(int64(total))
		})
		b.ReportMetric(float64(waits.Load())/float64(b.N), "wait-ns/op")
	})
}

// Time stages in one pipeline so each mutating step sees fresh IR. The reference
// build outside the timer catches drift between this probe and the real facade.
func BenchmarkCompilerStages(b *testing.B) {
	pulse, ok := examples.Get("pulse", "en")
	if !ok {
		b.Fatal("missing PULSE")
	}
	for _, work := range []struct {
		name string
		p    *project.Project
	}{{"gen10k", project.Single("gen10k.bas", gen10k())}, {"pulse", project.FromFiles(pulse.Files)}} {
		for _, profile := range []ir.Profile{ir.ProfileIDERun, ir.ProfileRelease} {
			b.Run(work.name+"/"+profile.String(), func(b *testing.B) {
				benchmarkStages(b, b.Context(), work.p, profile)
			})
		}
	}
}

func benchmarkStages(b *testing.B, ctx context.Context, p *project.Project, profile ir.Profile) {
	ref := Build(ctx, p, profile)
	if ref.Wasm == nil {
		b.Fatal(ref.Diagnostics)
	}
	names := [...]string{"sema", "lower", "opt", "resume", "emit", "validate", "debug-map"}
	var elapsed [len(names)]time.Duration
	for b.Loop() {
		last := time.Now()
		mark := func(i int) {
			now := time.Now()
			elapsed[i] += now.Sub(last)
			last = now
		}
		r := sema.CheckProjectContext(ctx, p)
		if r.HasErrors() {
			b.Fatal(r.Diags)
		}
		mark(0)
		m, ds := lower.ProgramContext(ctx, r)
		if m == nil || diag.HasErrors(ds) {
			b.Fatal(ds)
		}
		mark(1)
		if err := opt.RunContext(ctx, m, opt.ForProfile(profile)); err != nil {
			b.Fatal(err)
		}
		mark(2)
		if err := resume.LowerContext(ctx, m, resume.Options{Profile: profile, Thin: true, Loops: true}); err != nil {
			b.Fatal(err)
		}
		mark(3)
		out, err := codegen.EmitContext(ctx, m, codegen.Options{Profile: profile, NameSection: profile != ir.ProfileRelease, Peephole: true, Literals: true, ArrayLoops: true, SIMD: true})
		if err != nil {
			b.Fatal(err)
		}
		mark(4)
		if err := wasm.Validate(out.Wasm); err != nil {
			b.Fatal(err)
		}
		mark(5)
		debug := []byte("null")
		if out.DebugMap != nil {
			debug, err = out.DebugMap.JSON()
			if err != nil {
				b.Fatal(err)
			}
		}
		mark(6)
		if !bytes.Equal(ref.Wasm, out.Wasm) || !bytes.Equal(ref.DebugMap, debug) {
			b.Fatal("stage output differs from compiler.Build")
		}
	}
	for i, name := range names {
		b.ReportMetric(float64(elapsed[i])/float64(time.Millisecond)/float64(b.N), name+"-ms/op")
	}
}
