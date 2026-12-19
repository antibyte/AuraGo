package opt

import (
	"testing"

	"aurago/internal/wasbas/ir"
)

// rangeFuncBounds counts the bounds checks and tests left in fn after the IDE-Run pass set without inline.
func rangeFuncBounds(t *testing.T, src, fn string) int {
	t.Helper()
	m := lowerSrc(t, src)
	o := DefaultOptions()
	o.Inline, o.Unroll = false, false
	if err := Run(m, o); err != nil {
		t.Fatal(err)
	}
	f := m.FuncByName(fn)
	if f == nil {
		t.Fatalf("no function %s", fn)
	}
	n := 0
	for _, b := range f.Blocks {
		for _, v := range b.Values {
			if v.Op == ir.OpCheckBounds || v.Op == ir.OpTestBounds {
				n++
			}
		}
	}
	if n != 0 {
		t.Logf("%s:\n%s", fn, ir.PrintFunc(m, f))
	}
	return n
}

// Comparisons reach If and Do While wrapped in OpNeg (0 or -1). -x != 0 holds exactly when x != 0 even
// for x = -2^31, and ^x != 0 exactly when x != -1, so for a 0/-1 value Not inverts the truth.
func TestRangeConditions(t *testing.T) {
	for _, c := range []struct {
		name, src string
		want      int
	}{
		{"do while constant bound", `Function F() As Integer
  Dim a(99) As Integer
  Dim i As Integer = 0
  Do While i < 100
    a(i) = i
    i += 1
  Loop
  Return a(5)
End Function
Print F()
`, 0},
		{"do while bound reaches past the array", `Function F() As Integer
  Dim a(99) As Integer
  Dim i As Integer = 0
  Do While i <= 100
    a(i) = i
    i += 1
  Loop
  Return a(5)
End Function
Print F()
`, 1},
		{"if range and", `Function F(i As Integer) As Integer
  Dim a(99) As Integer
  If i >= 0 And i < 100 Then a(i) = 1
  Return a(5)
End Function
Print F(3)
`, 0},
		{"if range not", `Function F(i As Integer) As Integer
  Dim a(99) As Integer
  If Not (i < 0 Or i > 99) Then a(i) = 1
  Return a(5)
End Function
Print F(3)
`, 0},
		{"not of a plain integer gives nothing", `Function F(i As Integer) As Integer
  Dim a(99) As Integer
  Dim k As Integer = i And 1
  If Not k Then a(i) = 1
  Return a(5)
End Function
Print F(3)
`, 1},
		{"or does not bound", `Function F(i As Integer) As Integer
  Dim a(99) As Integer
  If i >= 0 Or i < 100 Then a(i) = 1
  Return a(5)
End Function
Print F(3)
`, 1},
	} {
		t.Run(c.name, func(t *testing.T) {
			if n := rangeFuncBounds(t, c.src, "F"); n != c.want {
				t.Fatalf("%d bounds checks left, want %d", n, c.want)
			}
		})
	}
}

// $rt_arr_dim returns ub - lb + 1 exactly, or fails (fatally outside Try), so Dim a(n - 1) with a
// loop to n - 1 needs no check, a loop to n keeps it, and a catchable program gets no refinement.
func TestRangeDimLength(t *testing.T) {
	loop := func(dim, to string) string {
		return "Function F(n As Integer) As Integer\n  Dim a(" + dim + ") As Integer\n  Dim i As Integer\n  Dim s As Integer = 0\n" +
			"  For i = " + to + "\n    a(i) = i\n    s += a(i)\n  Next\n  Return s\nEnd Function\nPrint F(10)\n"
	}
	try := "Try\n  Print F(3)\nCatch e As RuntimeError\n  Print e.Number\nEnd Try\n"
	for _, c := range []struct {
		name, src string
		want      int
	}{
		{"n-1 to n-1", loop("n - 1", "0 To n - 1"), 0},
		{"n to n", loop("n", "0 To n"), 0},
		{"1 to n", loop("1 To n", "1 To n"), 0},
		{"n-1 to n", loop("n - 1", "0 To n"), 1},
		{"1 to n, loop from 0", loop("1 To n", "0 To n"), 1},
		{"catchable", loop("n - 1", "0 To n - 1") + try, 1},
	} {
		t.Run(c.name, func(t *testing.T) {
			if n := rangeFuncBounds(t, c.src, "F"); n != c.want {
				t.Fatalf("%d bounds checks left, want %d", n, c.want)
			}
		})
	}
}
