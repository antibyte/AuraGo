package opt

import (
	"context"
	"testing"

	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/interp"
	"aurago/internal/wasbas/ir"
)

const inlineLoopSrc = `Function Sq(x As Integer) As Integer
  Return x * x
End Function
Function Fact(n As Integer) As Integer
  If n <= 1 Then
    Return 1
  End If
  Return n * Fact(n - 1)
End Function
Dim t As Integer = 0
Dim i As Integer
For i = 1 To 20
  t = t + Sq(i)
Next
Print t
Print Fact(5)
`

const inlineTrySrc = `Function Sq(x As Integer) As Integer
  Return x * x
End Function
Try
  Print Sq(7)
Catch
  Print "caught"
End Try
`

// inlineCallsTo counts the calls of f to the function named name.
func inlineCallsTo(f *ir.Func, name string) int {
	n := 0
	for _, b := range f.Blocks {
		for _, v := range b.Values {
			if v.Op == ir.OpCall && v.Func.Name == name {
				n++
			}
		}
	}
	return n
}

// TestInlineLoopCall: a small Function called in a loop is inlined into $main; the recursive
// Fact is still called, and Sq is pruned (P5 Part 0 §11 D4).
func TestInlineLoopCall(t *testing.T) {
	m := lowerSrc(t, inlineLoopSrc)
	if err := Run(m, DefaultOptions()); err != nil {
		t.Fatal(err)
	}
	if inlineCallsTo(m.Entry, "Sq") != 0 || inlineCallsTo(m.Entry, "Fact") == 0 {
		t.Fatalf("$main must inline Sq and still call the recursive Fact:\n%s", ir.Print(m))
	}
	if m.FuncByName("Sq") != nil {
		t.Fatal("inline must remove the functions that lost their callers")
	}
	r := interp.Run(context.Background(), m, interp.Options{})
	if r.Stop != interp.StopDone || r.Stdout != " 2870\n 120\n" {
		t.Fatalf("run: %s %q %s", r.Stop, r.Stdout, r.Internal)
	}
}

// TestInlineCatchable: in a catchable program the call is followed by the $wb_exc test and stays.
func TestInlineCatchable(t *testing.T) {
	m := lowerSrc(t, inlineTrySrc)
	if err := Run(m, DefaultOptions()); err != nil {
		t.Fatal(err)
	}
	if inlineCallsTo(m.Entry, "Sq") == 0 {
		t.Fatalf("a call followed by the $wb_exc test must stay a call:\n%s", ir.Print(m))
	}
	r := interp.Run(context.Background(), m, interp.Options{})
	if r.Stop != interp.StopDone || r.Stdout != " 49\n" {
		t.Fatalf("run: %s %q %s", r.Stop, r.Stdout, r.Internal)
	}
}

// inlinePromoteSrc: Add touches the module variable acc only through the main program once it is
// inlined; Unused is never called and still reads it.
const inlinePromoteSrc = "Dim acc As String\nSub Add(x As String)\n  acc = acc + x\nEnd Sub\nSub Unused()\n  Print acc\nEnd Sub\nAdd \"a\"\nAdd \"b\"\nPrint acc\n"

// TestInlinePrunesAndPromotesAgain: after inline the uncalled Subs are gone and the second
// promote keeps acc in SSA values, so $main has no global access left; with inline off the
// global stays.
func TestInlinePrunesAndPromotesAgain(t *testing.T) {
	count := func(m *ir.Module) int {
		n := 0
		for _, b := range m.Entry.Blocks {
			for _, v := range b.Values {
				if v.Op == ir.OpGlobalSet {
					n++
				}
			}
		}
		return n
	}
	m := lowerSrc(t, inlinePromoteSrc)
	if err := Run(m, DefaultOptions()); err != nil {
		t.Fatal(err)
	}
	if m.FuncByName("Add") != nil || m.FuncByName("Unused") != nil || count(m) != 0 {
		t.Fatalf("Add and Unused must be pruned and acc promoted:\n%s", ir.Print(m))
	}
	if r := interp.Run(context.Background(), m, interp.Options{}); r.Stop != interp.StopDone || r.Stdout != "ab\n" {
		t.Fatalf("run: %s %q %s", r.Stop, r.Stdout, r.Internal)
	}
	o := DefaultOptions()
	o.Inline = false
	m = lowerSrc(t, inlinePromoteSrc)
	if err := Run(m, o); err != nil {
		t.Fatal(err)
	}
	if m.FuncByName("Add") == nil || count(m) == 0 {
		t.Fatalf("without inline acc stays a global and Add stays:\n%s", ir.Print(m))
	}
}

// TestInlineOpRaiseNonCatchable: OpRaise blocks inlining only in catchable modules; when no
// $wb_exc exists, $rt_sqr and small user helpers with OpRaise inline and keep raising error 5.
func TestInlineOpRaiseNonCatchable(t *testing.T) {
	const src = `Print Sqr(9)
`
	const badSqr = `Sub Run(x As Double)
  Print Sqr(x)
End Sub
Run -1
`
	m := lowerSrc(t, src)
	if err := Run(m, DefaultOptions()); err != nil {
		t.Fatal(err)
	}
	if m.FuncByName("$rt_sqr") != nil {
		t.Fatalf("$rt_sqr must be inlined and pruned in a non-catchable module:\n%s", ir.Print(m))
	}
	if r := interp.Run(context.Background(), m, interp.Options{}); r.Stop != interp.StopDone || r.Stdout != " 3\n" {
		t.Fatalf("positive run: %s %q %s", r.Stop, r.Stdout, r.Internal)
	}
	bm := lowerSrc(t, badSqr)
	if err := Run(bm, DefaultOptions()); err != nil {
		t.Fatal(err)
	}
	if r := interp.Run(context.Background(), bm, interp.Options{}); r.Stop != interp.StopError || r.Error == nil || r.Error.Number != 5 {
		t.Fatalf("sqr(-1): stop=%s err=%+v stdout=%q internal=%s, want StopError 5", r.Stop, r.Error, r.Stdout, r.Internal)
	}

	buildUserRaise := func(catchable bool, arg int64) *ir.Module {
		um := newMod()
		if catchable {
			um.AddGlobal("$wb_exc", ir.I32)
		}
		callee := um.NewFunc("CheckPos", ir.FuncUser, []ir.Type{ir.I32}, []ir.Type{ir.I32})
		cb := callee.Entry()
		bad, ok := callee.NewBlock(), callee.NewBlock()
		cb.SetIf(cb.NewValue(ir.OpLt, ir.I32, cb.Params[0], ci(cb, ir.I32, 0)), ir.Edge{To: bad}, ir.Edge{To: ok})
		bad.NewValue(ir.OpRaise, ir.Void, ci(bad, ir.I32, 5), ci(bad, ir.I32, 0))
		bad.SetUnreachable()
		ok.SetReturn(cb.Params[0])
		mb := um.Entry.Entry()
		mb.Values = nil
		call := mb.NewValue(ir.OpCall, ir.I32, ci(mb, ir.I32, arg))
		call.Func = callee
		mb.SetReturn()
		verify(t, um)
		return um
	}
	um := buildUserRaise(false, -1)
	if err := Run(um, DefaultOptions()); err != nil {
		t.Fatal(err)
	}
	if um.FuncByName("CheckPos") != nil {
		t.Fatalf("CheckPos must be inlined and pruned when non-catchable:\n%s", ir.Print(um))
	}
	if r := interp.Run(context.Background(), um, interp.Options{}); r.Stop != interp.StopError || r.Error == nil || r.Error.Number != 5 {
		t.Fatalf("CheckPos(-1): stop=%s err=%+v stdout=%q internal=%s, want StopError 5", r.Stop, r.Error, r.Stdout, r.Internal)
	}
	cum := buildUserRaise(true, 9)
	if err := Run(cum, DefaultOptions()); err != nil {
		t.Fatal(err)
	}
	if inlineCallsTo(cum.Entry, "CheckPos") == 0 {
		t.Fatalf("catchable module must keep CheckPos as a call:\n%s", ir.Print(cum))
	}

	const catchable = `Try
  Print Sqr(9)
Catch
  Print "caught"
End Try
`
	cm := lowerSrc(t, catchable)
	if err := Run(cm, DefaultOptions()); err != nil {
		t.Fatal(err)
	}
	if inlineCallsTo(cm.Entry, "$rt_sqr") == 0 {
		t.Fatalf("catchable module must keep $rt_sqr as a call:\n%s", ir.Print(cm))
	}
	if r := interp.Run(context.Background(), cm, interp.Options{}); r.Stop != interp.StopDone || r.Stdout != " 3\n" {
		t.Fatalf("catchable run: %s %q %s", r.Stop, r.Stdout, r.Internal)
	}
}

func TestLateSingleSiteInlining(t *testing.T) {
	// Build a helper with >200 values in L0 that shrinks well below 200 after fixpoint opts,
	// so early inline leaves it alone and late inline inlines it at a single call site (but not at two).
	build := func(twoSites bool) *ir.Module {
		m := newMod()
		callee := m.NewFunc("Shrinkable", ir.FuncUser, []ir.Type{ir.I32}, []ir.Type{ir.I32})
		cb := callee.Entry()
		// 120 dead adds (240+ values before DCE) plus one live return expression.
		for i := 0; i < 120; i++ {
			cb.NewValue(ir.OpAdd, ir.I32, ci(cb, ir.I32, int64(i)), ci(cb, ir.I32, 1))
		}
		cb.SetReturn(cb.NewValue(ir.OpAdd, ir.I32, cb.Params[0], ci(cb, ir.I32, 7)))
		mb := m.Entry.Entry()
		mb.Values = nil
		c1 := mb.NewValue(ir.OpCall, ir.I32, ci(mb, ir.I32, 10))
		c1.Func = callee
		res := c1
		if twoSites {
			c2 := mb.NewValue(ir.OpCall, ir.I32, ci(mb, ir.I32, 20))
			c2.Func = callee
			res = mb.NewValue(ir.OpAdd, ir.I32, c1, c2)
		}
		h := host.Use(m, "wb.end")
		end := mb.NewValue(ir.OpCallHost, ir.Void, res)
		end.AuxInt = int64(h.Index)
		end.Sym = h.FullName()
		mb.SetUnreachable()
		verify(t, m)
		return m
	}

	m1 := build(false)
	o := DefaultOptions()
	o.InlineBudget = 1
	o.InlineSingle = 200
	if err := Run(m1, o); err != nil {
		t.Fatal(err)
	}
	if m1.FuncByName("Shrinkable") != nil || inlineCallsTo(m1.Entry, "Shrinkable") != 0 {
		t.Fatalf("expected single-site shrinkable callee to inline late and prune:\n%s", ir.Print(m1))
	}
	if r := interp.Run(context.Background(), m1, interp.Options{}); r.Stop != interp.StopDone || r.ExitCode != 17 {
		t.Fatalf("single-site run: %+v", r)
	}

	m2 := build(true)
	if err := Run(m2, o); err != nil {
		t.Fatal(err)
	}
	if m2.FuncByName("Shrinkable") == nil || inlineCallsTo(m2.Entry, "Shrinkable") != 2 {
		t.Fatalf("expected two-site callee to survive without PGO:\n%s", ir.Print(m2))
	}
}
