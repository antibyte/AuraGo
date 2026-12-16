package lower

import (
	"strings"
	"testing"

	"aurago/internal/wasbas/ir"
)

func TestLowerVerifierDiagnostic(t *testing.T) {
	m := ir.NewModule("broken")
	m.Entry = m.NewFunc("$main", ir.FuncMain, nil, nil)
	m.Entry.Entry().NewValue(ir.OpAdd, ir.I32) // Deliberately missing operands.
	m.Entry.Entry().SetReturn()
	got, ds := verifiedProgram(m)
	if got != nil || len(ds) != 1 || ds[0].Code != "WB9002" || !strings.Contains(ds[0].Message, "after lower") {
		t.Fatalf("invalid L0 escaped or lost its stage: module=%v diagnostics=%v", got, ds)
	}
}
