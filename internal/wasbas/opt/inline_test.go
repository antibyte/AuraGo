package opt

import (
	"context"
	"testing"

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
