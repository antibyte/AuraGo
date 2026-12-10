package compiler

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"testing"
	"time"

	"aurago/internal/wasbas/codegen"
	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/lower"
	"aurago/internal/wasbas/opt"
	"aurago/internal/wasbas/project"
	"aurago/internal/wasbas/resume"
	"aurago/internal/wasbas/sema"
)

func cancelledCtx() context.Context {
	ctx, cancel := context.WithCancel(context.Background())
	cancel()
	return ctx
}

func TestStageContextEntryPoints(t *testing.T) {
	ctx := cancelledCtx()
	if res := sema.CheckProjectContext(ctx, hello()); res.Program == nil || !hasCode(res.Diags, "WB5006") {
		t.Errorf("sema: want WB5006, got %v", res.Diags)
	}
	if m, ds := lower.ProgramContext(ctx, sema.CheckProject(hello())); m != nil || !hasCode(ds, "WB5006") {
		t.Errorf("lower: want no module and WB5006, got %v", ds)
	}
	l0 := IR(context.Background(), hello(), ir.L0, ir.ProfileNone).Module
	if err := opt.RunContext(ctx, l0, opt.DefaultOptions()); !errors.Is(err, context.Canceled) {
		t.Errorf("opt: err = %v, want context.Canceled", err)
	}
	l1 := IR(context.Background(), hello(), ir.L1, ir.ProfileNone).Module
	if err := resume.LowerContext(ctx, l1, resume.Options{Profile: ir.ProfileIDERun}); !errors.Is(err, context.Canceled) {
		t.Errorf("resume: err = %v, want context.Canceled", err)
	}
	l2 := IR(context.Background(), hello(), ir.L2, ir.ProfileIDERun).Module
	if out, err := codegen.EmitContext(ctx, l2, codegen.Options{Profile: ir.ProfileIDERun}); out != nil || !errors.Is(err, context.Canceled) {
		t.Errorf("codegen: err = %v, want context.Canceled", err)
	}
}

// busyProgram has 400 Subs of 100 statements each: far more than 50 ms of work.
func busyProgram() *project.Project {
	var b strings.Builder
	for s := 0; s < 400; s++ {
		fmt.Fprintf(&b, "Sub S%d(ByVal n As Integer)\n    Dim a As Long\n", s)
		for i := 0; i < 98; i++ {
			fmt.Fprintf(&b, "    a = a * 3 + n - %d\n", i)
		}
		b.WriteString("    Print a\nEnd Sub\n")
	}
	for s := 0; s < 400; s++ {
		fmt.Fprintf(&b, "S%d %d\n", s, s)
	}
	return project.Single("main.bas", b.String())
}

func TestBuildStopsAtDeadline(t *testing.T) {
	waitInFlight(t, 0, time.Second)
	// Baseline: the same build without the short deadline. The drain bound below scales with it, so the
	// test holds on a loaded machine (parsing is not cancellable), while an implementation that ignores
	// the context would still need nearly the whole baseline after Build returns.
	old := deadline
	t.Cleanup(func() { deadline = old })
	// The baseline must not hit the real compile deadline: under the full parallel test run
	// (TestPassDifferential and the other wasbas packages) it can take longer than 5 s.
	deadline = time.Minute
	base := time.Now()
	if res := Build(context.Background(), busyProgram(), ir.ProfileIDERun); res.Wasm == nil {
		t.Fatalf("baseline build failed: %v", res.Diagnostics)
	}
	full := time.Since(base)
	waitInFlight(t, 0, time.Second)
	deadline = 50 * time.Millisecond
	p := busyProgram()
	start := time.Now()
	res := Build(context.Background(), p, ir.ProfileIDERun)
	elapsed := time.Since(start)
	var wb5006 *diag.Diagnostic
	for i := range res.Diagnostics {
		if res.Diagnostics[i].Code == "WB5006" {
			wb5006 = &res.Diagnostics[i]
		}
	}
	if res.Wasm != nil || wb5006 == nil {
		t.Fatalf("want WB5006 and no wasm, got %v", res.Diagnostics)
	}
	if wb5006.Args["limit"] != "50" {
		t.Errorf("WB5006 limit = %q, want 50", wb5006.Args["limit"])
	}
	if elapsed > 2*time.Second {
		t.Errorf("Build returned after %v, want about 50ms", elapsed)
	}
	drain := full / 2
	if drain < 500*time.Millisecond {
		drain = 500 * time.Millisecond
	}
	waitInFlight(t, 0, drain)
}
