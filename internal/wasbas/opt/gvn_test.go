package opt

import (
	"context"
	"strings"
	"testing"

	"aurago/internal/wasbas/interp"
	"aurago/internal/wasbas/ir"
)

// gvnBumpSrc reads and writes the same element in one statement.
const gvnBumpSrc = "Sub Bump(a() As Integer, i As Integer)\n  a(i) = a(i) + 1\nEnd Sub\nDim v(3) As Integer\nBump v, 2\nBump v, 2\nPrint v(2)\n"

// gvnFieldSrc reads b.V twice around a call: Grow writes V, Mark writes only W.
const gvnFieldSrc = "Class Box\n  Public V As Integer\n  Public W As Integer\nEnd Class\nSub Grow(b As Box)\n  b.V = b.V + 10\nEnd Sub\nSub Mark(b As Box)\n  b.W = 5\nEnd Sub\nFunction Changed(b As Box) As Integer\n  Dim x As Integer = b.V\n  Grow b\n  Changed = x + b.V\nEnd Function\nFunction Same(b As Box) As Integer\n  Dim x As Integer = b.V\n  Mark b\n  Same = x + b.V\nEnd Function\nDim bx As New Box\nbx.V = 1\nPrint Changed(bx); Same(bx)\n"

// gvnRun lowers src, runs the four P1 passes with or without gvn, checks the output and
// returns the module. The pass set is pinned, so inlining and unrolling never reshape the
// functions the tests inspect.
func gvnRun(t *testing.T, src, out string, on bool) *ir.Module {
	t.Helper()
	m := lowerSrc(t, src)
	o := BaseOptions()
	o.GVN = on
	if err := Run(m, o); err != nil {
		t.Fatal(err)
	}
	if got := interp.Run(context.Background(), m, interp.Options{}); got.Stop != interp.StopDone || got.Stdout != out {
		t.Fatalf("gvn %v: %s %q %s, want %q", on, got.Stop, got.Stdout, got.Internal, out)
	}
	return m
}

// gvnCount counts the values of f that match.
func gvnCount(f *ir.Func, match func(v *ir.Value) bool) int {
	n := 0
	for _, b := range f.Blocks {
		for _, v := range b.Values {
			if match(v) {
				n++
			}
		}
	}
	return n
}

// TestGVNOneBoundsCheck is the first C3 test of P5 Part 0 §11: in a(i) = a(i) + 1 the second
// check.bounds has the operands of the first, which dominates it, so gvn keeps one.
func TestGVNOneBoundsCheck(t *testing.T) {
	for _, c := range []struct {
		on   bool
		want int
	}{{false, 2}, {true, 1}} {
		m := gvnRun(t, gvnBumpSrc, " 2\n", c.on)
		bump := m.FuncByName("Bump")
		if n := gvnCount(bump, func(v *ir.Value) bool { return v.Op == ir.OpCheckBounds }); n != c.want {
			t.Fatalf("gvn %v: Bump keeps %d check.bounds, want %d\n%s", c.on, n, c.want, ir.PrintFunc(m, bump))
		}
	}
}

// TestGVNFieldAfterCall is the second C3 test: the load of b.V after Grow, which writes V, is
// not merged; after Mark, which writes only W, it is.
func TestGVNFieldAfterCall(t *testing.T) {
	isV := func(v *ir.Value) bool {
		return v.Op == ir.OpStructGet && strings.EqualFold(v.Heap.Fields[v.AuxInt].Name, "V")
	}
	for _, c := range []struct {
		on   bool
		same int
	}{{false, 2}, {true, 1}} {
		m := gvnRun(t, gvnFieldSrc, " 12 22\n", c.on)
		changed, same := gvnCount(m.FuncByName("Changed"), isV), gvnCount(m.FuncByName("Same"), isV)
		if changed != 2 || same != c.same {
			t.Fatalf("gvn %v: Changed loads V %d times (want 2), Same %d times (want %d)", c.on, changed, same, c.same)
		}
	}
}
