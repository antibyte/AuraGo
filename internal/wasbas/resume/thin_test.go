package resume_test

import (
	"slices"
	"testing"

	"aurago/internal/wasbas/analysis"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/lower"
	"aurago/internal/wasbas/resume"
	"aurago/internal/wasbas/sema"
)

// thinSrc: ThinSpin runs For k = 1 To 8 inside an endless Do; ThinCount runs a top-level
// For k = 1 To 100 and prints the sum after the loop.
const thinSrc = "Sub ThinSpin()\n" +
	"  Dim s As Integer\n" +
	"  Dim k As Integer\n" +
	"  Do\n" +
	"    For k = 1 To 8\n" +
	"      s = k + 1\n" +
	"    Next\n" +
	"  Loop\n" +
	"End Sub\n" +
	"Sub ThinCount()\n" +
	"  Dim s As Integer\n" +
	"  Dim k As Integer\n" +
	"  For k = 1 To 100\n" +
	"    s = s + k\n" +
	"  Next\n" +
	"  Print s\n" +
	"End Sub\n" +
	"ThinCount\n" +
	"ThinSpin\n"

// thinModule lowers thinSrc to L0, the level Debug builds lower from.
func thinModule(t *testing.T) *ir.Module {
	t.Helper()
	res := sema.CheckSource("thin.bas", thinSrc, sema.DefaultOptions())
	if res.HasErrors() {
		t.Fatal("sema errors")
	}
	m, diags := lower.Program(res)
	if len(diags) > 0 || m == nil {
		t.Fatalf("lower: %+v", diags)
	}
	return m
}

// thinDecs lists the fuel.dec values of f in block order.
func thinDecs(f *ir.Func) []*ir.Value {
	var out []*ir.Value
	for _, b := range f.Blocks {
		for _, v := range b.Values {
			if v.Op == ir.OpFuelDec {
				out = append(out, v)
			}
		}
	}
	return out
}

// thinWeights lists the fuel.dec weights of every function of m, sorted.
func thinWeights(m *ir.Module) []int64 {
	var out []int64
	for _, f := range m.Funcs {
		for _, v := range thinDecs(f) {
			out = append(out, v.AuxInt)
		}
	}
	slices.Sort(out)
	return out
}

// TestThinLoops (P5 Part 0 §6.2): the inner For of ThinSpin has no check and its 8 trips are paid
// on the outer back edge (weight 9); the top-level For of ThinCount gets one exit check of weight 100.
func TestThinLoops(t *testing.T) {
	m := thinModule(t)
	spin, count := m.FuncByName("ThinSpin"), m.FuncByName("ThinCount")
	if spin == nil || count == nil {
		t.Fatal("ThinSpin or ThinCount is missing")
	}
	fo := analysis.Loops(spin)
	if len(fo.Loops) != 2 || fo.Loops[1].Parent != fo.Loops[0] {
		t.Fatalf("ThinSpin: %d loops, want an outer Do with one inner For\n%s", len(fo.Loops), ir.PrintFunc(m, spin))
	}
	outer := fo.Loops[0].Header
	if n := resume.InsertLoopFuel(m, spin, true); n != 1 {
		t.Fatalf("ThinSpin: insertLoopFuel = %d, want 1\n%s", n, ir.PrintFunc(m, spin))
	}
	if d := thinDecs(spin); len(d) != 1 || d[0].AuxInt != 9 || d[0].Block.Term.Succs[1].To != outer {
		t.Fatalf("ThinSpin: want one check of weight 9 on the outer back edge\n%s", ir.PrintFunc(m, spin))
	}
	fc := analysis.Loops(count)
	if len(fc.Loops) != 1 || len(fc.Loops[0].Exits) != 1 {
		t.Fatalf("ThinCount: %d loops, want one For with one exit\n%s", len(fc.Loops), ir.PrintFunc(m, count))
	}
	exit := fc.Loops[0].Exits[0].To()
	if n := resume.InsertLoopFuel(m, count, true); n != 1 {
		t.Fatalf("ThinCount: insertLoopFuel = %d, want 1\n%s", n, ir.PrintFunc(m, count))
	}
	if d := thinDecs(count); len(d) != 1 || d[0].AuxInt != 100 || d[0].Block.Term.Succs[1].To != exit {
		t.Fatalf("ThinCount: want one exit check of weight 100\n%s", ir.PrintFunc(m, count))
	}
}

// TestThinOff: Lower without Thin keeps today's weight-1 check on every back edge (two in ThinSpin,
// one in ThinCount); with Thin the same module gets the two thinned checks.
func TestThinOff(t *testing.T) {
	for _, c := range []struct {
		thin bool
		want []int64
	}{
		{false, []int64{1, 1, 1}},
		{true, []int64{9, 100}},
	} {
		m := thinModule(t)
		if err := resume.Lower(m, resume.Options{Profile: ir.ProfileDebug, Thin: c.thin}); err != nil {
			t.Fatalf("Thin %v: %v", c.thin, err)
		}
		if got := thinWeights(m); !slices.Equal(got, c.want) {
			t.Errorf("Thin %v: fuel.dec weights %v, want %v", c.thin, got, c.want)
		}
	}
}
