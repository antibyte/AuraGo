package opt

import (
	"context"
	"testing"

	"aurago/internal/wasbas/interp"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/rtlib"
)

// sccpLoopSrc keeps k at 7 around a loop: only sccp sees that the k + 1 branch never runs.
const sccpLoopSrc = "Function Loopy(n As Integer) As Integer\n  Dim k As Integer = 7\n  Dim i As Integer\n  For i = 1 To n\n    If k <> 7 Then k = k + 1\n  Next\n  Loopy = k\nEnd Function\nPrint Loopy(3)\n"

// sccpReturn is the value the only one-value return of f returns, or nil.
func sccpReturn(f *ir.Func) *ir.Value {
	var r *ir.Value
	for _, b := range f.Blocks {
		if b.Term.Kind == ir.TermReturn && len(b.Term.Args) == 1 {
			if r != nil {
				return nil
			}
			r = b.Term.Args[0]
		}
	}
	return r
}

// TestSCCPLoopConstant is the first C2 test of P5 Part 0 §11: with sccp, Loopy returns the
// constant 7; the four P1 passes alone cannot see it. The pass set is pinned to the P1 passes
// plus sccp, so inlining and unrolling never reshape Loopy.
func TestSCCPLoopConstant(t *testing.T) {
	for _, on := range []bool{false, true} {
		m := lowerSrc(t, sccpLoopSrc)
		o := BaseOptions()
		o.SCCP = on
		if err := Run(m, o); err != nil {
			t.Fatal(err)
		}
		loopy := m.FuncByName("Loopy")
		r := sccpReturn(loopy)
		folded := r != nil && r.Op == ir.OpConstI32 && r.AuxInt == 7
		if folded != on {
			t.Fatalf("sccp %v: Loopy returns a constant 7: %v\n%s", on, folded, ir.PrintFunc(m, loopy))
		}
		if got := interp.Run(context.Background(), m, interp.Options{}); got.Stop != interp.StopDone || got.Stdout != " 7\n" {
			t.Fatalf("sccp %v: %s %q %s", on, got.Stop, got.Stdout, got.Internal)
		}
	}
}

// TestSCCPArrayDims is the second C2 test: $rt_arr_dim(0, 99) folds to 100 and the product
// $rt_arr_mul(100, 3) to 300, while $rt_arr_dim(5, 1), which raises error 9, stays a call.
func TestSCCPArrayDims(t *testing.T) {
	m := newMod()
	dim, mul := rtlib.Require(m, "rt_arr_dim"), rtlib.Require(m, "rt_arr_mul")
	f := m.NewFunc("F", ir.FuncUser, nil, []ir.Type{ir.I32})
	b := f.Entry()
	call := func(fn *ir.Func, x, y *ir.Value) *ir.Value {
		v := b.NewValue(ir.OpCall, ir.I32, x, y, ci(b, ir.I32, 0))
		v.Func = fn
		return v
	}
	ok := call(dim, ci(b, ir.I32, 0), ci(b, ir.I32, 99))
	prod := call(mul, ok, ci(b, ir.I32, 3))
	bad := call(dim, ci(b, ir.I32, 5), ci(b, ir.I32, 1))
	b.SetReturn(b.NewValue(ir.OpAdd, ir.I32, b.NewValue(ir.OpAdd, ir.I32, ok, prod), bad))
	verify(t, m)
	pc := &passCtx{ctx: context.Background(), m: m, o: BaseOptions()}
	if !sccp(pc, f) {
		t.Fatal("sccp changed nothing")
	}
	verify(t, m)
	if ok.Op != ir.OpConstI32 || ok.AuxInt != 100 || prod.Op != ir.OpConstI32 || prod.AuxInt != 300 {
		t.Fatalf("the in-range calls did not fold:\n%s", ir.PrintFunc(m, f))
	}
	if bad.Op != ir.OpCall || bad.Func != dim || len(bad.Args) != 3 {
		t.Fatalf("$rt_arr_dim(5, 1) must stay a call:\n%s", ir.PrintFunc(m, f))
	}
}
