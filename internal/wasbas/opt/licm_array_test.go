package opt

import (
	"testing"

	"aurago/internal/wasbas/analysis"
	"aurago/internal/wasbas/ir"
)

// licmHeaderLoads counts the struct.get values inside loops of fn after licm.
func licmHeaderLoads(t *testing.T, src, fn string, params bool) int {
	t.Helper()
	m := lowerSrc(t, src)
	o := BaseOptions()
	o.LICM, o.HoistParams = true, params
	if err := Run(m, o); err != nil {
		t.Fatal(err)
	}
	f := m.FuncByName(fn)
	fo := analysis.Loops(f)
	n := 0
	for _, b := range f.Blocks {
		if fo.Innermost(b) == nil {
			continue
		}
		for _, v := range b.Values {
			if v.Op == ir.OpStructGet {
				n++
			}
		}
	}
	if n != 0 {
		t.Logf("%s:\n%s", fn, ir.PrintFunc(m, f))
	}
	return n
}

func TestLICMHoistsArrayHeaders(t *testing.T) {
	const sum = `Dim g(9) As Integer
Function SumP(a() As Integer, n As Integer) As Integer
  Dim s As Integer = 0
  Dim i As Integer
  For i = 0 To n
    s = s + a(i)
  Next
  Return s
End Function
Function SumG(n As Integer) As Integer
  Dim s As Integer = 0
  Dim i As Integer
  For i = 0 To n
    s = s + g(i)
  Next
  Return s
End Function
Print SumP(g, 3); SumG(3)
`
	for _, fn := range []string{"SumP", "SumG"} {
		if n := licmHeaderLoads(t, sum, fn, true); n != 0 {
			t.Errorf("%s: %d header loads stay in the loop", fn, n)
		}
	}
	// ReDim changes the header in place, so its loads must stay inside the loop.
	const redim = `Function F(a() As Integer, n As Integer) As Integer
  Dim s As Integer = 0
  Dim i As Integer
  For i = 0 To n
    s = s + a(0)
    ReDim a(i + 1)
  Next
  Return s
End Function
Dim b(3) As Integer
Print F(b, 2)
`
	if n := licmHeaderLoads(t, redim, "F", true); n == 0 {
		t.Error("header loads of an array that ReDim changes in the loop were hoisted")
	}
}

// A callee that throws returns a null array in a catchable module, so call results are not non-null there.
func TestNonNullArrayCallResult(t *testing.T) {
	const body = `Function Make(n As Integer) As Integer()
  Dim r(n) As Integer
  Return r
End Function
Sub Use()
  Dim b() As Integer
  b = Make(3)
  Print UBound(b)
End Sub
Use
`
	for _, c := range []struct {
		name, src string
		want      bool
	}{{"plain", body, true}, {"catchable", body + "Try\n Use\nCatch e As RuntimeError\n Print 1\nEnd Try\n", false}} {
		m := lowerSrc(t, c.src)
		f := m.FuncByName("Use")
		nn := analysis.NonNull(f, sbCatchable(m), true)
		got := false
		for _, b := range f.Blocks {
			for _, v := range b.Values {
				if v.Op == ir.OpCall && v.Func != nil && v.Func.Name == "Make" {
					got = nn[v]
				}
			}
		}
		if got != c.want {
			t.Errorf("%s: call result non-null = %v, want %v\n%s", c.name, got, c.want, ir.PrintFunc(m, f))
		}
	}
}

// Without HoistParams (IDE-Run) the header loads of an array parameter stay in the loop; those of a module array still leave it.
func TestLICMParamHeadersOnlyWithHoistParams(t *testing.T) {
	const src = `Dim g(9) As Integer
Function SumP(a() As Integer, n As Integer) As Integer
  Dim s As Integer = 0
  Dim i As Integer
  For i = 0 To n
    s = s + a(i)
  Next
  Return s
End Function
Function SumG(n As Integer) As Integer
  Dim s As Integer = 0
  Dim i As Integer
  For i = 0 To n
    s = s + g(i)
  Next
  Return s
End Function
Print SumP(g, 3); SumG(3)
`
	if n := licmHeaderLoads(t, src, "SumP", false); n == 0 {
		t.Error("parameter headers were hoisted without HoistParams")
	}
	if n := licmHeaderLoads(t, src, "SumG", false); n != 0 {
		t.Errorf("module array headers: %d loads stay in the loop", n)
	}
}
