package prelude_test

import (
	"context"
	"testing"

	"aurago/internal/wasbas/compiler"
	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/project"
)

// TestG3dClasses checks the 3D classes of g3d.bas (P6 Part 0 §5.4, §13 B6): the g3d program of uses, which touches
// every class, compiles at L1 and builds for IDE-Run, and a program with its own Class Light still compiles because
// a user declaration wins over a prelude class.
func TestG3dClasses(t *testing.T) {
	ctx := context.Background()
	if r := compiler.IR(ctx, project.Single("main.bas", uses["g3d"]), ir.L1, ir.ProfileNone); diag.HasErrors(r.Diagnostics) || r.Module == nil {
		t.Errorf("L1:\n%s", render(r.Diagnostics))
	}
	if b := compiler.Build(ctx, project.Single("main.bas", uses["g3d"]), ir.ProfileIDERun); diag.HasErrors(b.Diagnostics) || b.Wasm == nil {
		t.Errorf("IDE-Run:\n%s", render(b.Diagnostics))
	}
	own := "Class Light\n    Public Watts As Integer = 40\nEnd Class\nDim lamp As New Light()\nlamp.Watts += 20\nPrint lamp.Watts\n"
	if r := compiler.IR(ctx, project.Single("main.bas", own), ir.L1, ir.ProfileNone); diag.HasErrors(r.Diagnostics) || r.Module == nil {
		t.Errorf("own Class Light:\n%s", render(r.Diagnostics))
	}
}
