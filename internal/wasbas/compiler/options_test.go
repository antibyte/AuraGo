package compiler

import (
	"context"
	"strings"
	"testing"

	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/opt"
	"aurago/internal/wasbas/project"
	"aurago/internal/wasbas/wasm"
)

// optionsSrc has a call and a counted loop, so a pass set or fuel-check thinning shows in it.
const optionsSrc = "Function Sum(n As Integer) As Integer\n  Dim i As Integer, s As Integer\n  For i = 1 To n\n    s += i\n  Next\n  Sum = s\nEnd Function\nPrint Sum(10)\n"

// TestOptionsPassesAndFuelThin checks P5 Part 0 §8: an empty pass set at L1 prints like L0
// except the level, and a build with fuel-check thinning off still builds.
func TestOptionsPassesAndFuelThin(t *testing.T) {
	ctx := context.Background()
	src := func() *project.Project { return project.Single("main.bas", optionsSrc) }
	l0 := IR(ctx, src(), ir.L0, ir.ProfileNone)
	none := IRWith(ctx, src(), ir.L1, ir.ProfileNone, Options{Passes: &opt.Options{}})
	if l0.Module == nil || none.Module == nil {
		t.Fatalf("no module: %v / %v", l0.Diagnostics, none.Diagnostics)
	}
	if got, want := ir.Print(none.Module), strings.Replace(ir.Print(l0.Module), "level=L0", "level=L1", 1); got != want {
		t.Fatalf("L1 without passes must print as L0 except the level:\n%s", got)
	}
	off := false
	b := BuildWith(ctx, src(), ir.ProfileIDERun, Options{FuelThin: &off})
	if diag.HasErrors(b.Diagnostics) || b.Wasm == nil {
		t.Fatalf("build with FuelThin off: %v", b.Diagnostics)
	}
	if err := wasm.Validate(b.Wasm); err != nil {
		t.Fatalf("validate: %v", err)
	}
}
