package opt

import (
	"context"
	"runtime"
	"testing"

	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/lower"
	"aurago/internal/wasbas/project"
	"aurago/internal/wasbas/sema"
)

// The pipeline gives the same module with one worker and with many, and of several failing
// functions the first in order is reported. GOMAXPROCS is process-wide: no t.Parallel.
func TestPipelineSameWithOneAndManyWorkers(t *testing.T) {
	p, err := project.Load("../examples/pico8")
	if err != nil {
		t.Fatal(err)
	}
	build := func(procs int, profile ir.Profile) (*ir.Module, string) {
		defer runtime.GOMAXPROCS(runtime.GOMAXPROCS(procs))
		res := sema.CheckProject(p)
		if res.HasErrors() {
			t.Fatalf("sema errors: %+v", res.Diags)
		}
		m, ds := lower.ProgramWith(context.Background(), res, lower.Options{Packed: true})
		if m == nil {
			t.Fatalf("lower: %+v", ds)
		}
		if err := Run(m, ForProfile(profile)); err != nil {
			t.Fatal(err)
		}
		return m, ir.Print(m)
	}
	var m *ir.Module
	for _, profile := range []ir.Profile{ir.ProfileIDERun, ir.ProfileRelease} {
		_, one := build(1, profile)
		big, many := build(8, profile)
		if one != many {
			t.Fatalf("profile %v: the module depends on the number of workers", profile)
		}
		m = big
	}
	if len(m.Funcs) < 64 {
		t.Fatalf("the program is too small to run concurrently: %d functions", len(m.Funcs))
	}

	defer runtime.GOMAXPROCS(runtime.GOMAXPROCS(8))
	first := ""
	for _, f := range m.Funcs {
		if len(f.Blocks) > 0 {
			first = f.Name
			break
		}
	}
	pc := &passCtx{ctx: context.Background(), m: m, ver: map[*ir.Func]uint64{}, clean: map[cleanKey]cleanStamp{}}
	_, err = runPass(pc, pass{name: "boom", parallel: true, run: func(_ *passCtx, f *ir.Func) bool { panic(f.Name) }})
	if err == nil || err.Error() != "boom: internal error: "+first {
		t.Fatalf("got %v, want the failure of %s", err, first)
	}
}
