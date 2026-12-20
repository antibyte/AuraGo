package opt

import (
	"context"
	"testing"

	"aurago/internal/wasbas/analysis"
	"aurago/internal/wasbas/interp"
	"aurago/internal/wasbas/ir"
)

const rangeSrcFill = `Function Fill() As Integer
  Dim a(99) As Integer
  Dim i As Integer
  For i = 0 To 99
    a(i) = i
  Next
  Return a(5)
End Function
Print Fill()
`

const rangeSrcTwice = `Dim v(1 To 3) As Integer
Dim w(2 To 5) As Integer
Sub Twice(a() As Integer)
  Dim i As Integer
  For i = LBound(a) To UBound(a)
    a(i) = a(i) * 2
  Next
End Sub
v(2) = 5
Twice v
Twice w
Print v(2)
`

const rangeSrcSieve = `Const N = 100
Function Sieve() As Integer
  Dim flags(N) As Integer
  Dim count As Integer = 0
  Dim i As Integer
  Dim j As Integer
  For i = 2 To N
    flags(i) = 1
  Next
  For i = 2 To N
    If flags(i) = 1 Then
      count += 1
      For j = i + i To N Step i
        flags(j) = 0
      Next
    End If
  Next
  Return count
End Function
Print Sieve()
`

// rangeLoopBounds runs the IDE-Run pass set without inline and unroll (they land later and would
// change where the loop lives) and counts the bounds checks and tests left in the loops of fn.
func rangeLoopBounds(t *testing.T, src, fn string) int {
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
	fo := analysis.Loops(f)
	if len(fo.Loops) == 0 {
		t.Fatalf("%s has no loop left:\n%s", fn, ir.PrintFunc(m, f))
	}
	n := 0
	for _, b := range f.Blocks {
		if fo.Innermost(b) == nil {
			continue
		}
		for _, v := range b.Values {
			if v.Op == ir.OpCheckBounds || v.Op == ir.OpTestBounds {
				n++
			}
		}
	}
	if n != 0 {
		t.Logf("%s after the pass set:\n%s", fn, ir.PrintFunc(m, f))
	}
	return n
}

// TestRangePatterns pins the three required patterns of Part 0 §5.5.
func TestRangePatterns(t *testing.T) {
	for _, c := range []struct{ name, fn, src string }{
		{"a constant Dim and For", "Fill", rangeSrcFill},
		{"b LBound to UBound checked", "Twice", "Option Checked On\n" + rangeSrcTwice},
		{"c sieve", "Sieve", rangeSrcSieve},
	} {
		t.Run(c.name, func(t *testing.T) {
			if n := rangeLoopBounds(t, c.src, c.fn); n != 0 {
				t.Fatalf("%d bounds checks stay in the loops of %s", n, c.fn)
			}
		})
	}
}

// TestRangeKeepsWrappingLoop pins change request C5-1: unchecked, the counter of
// For i = LBound(a) To UBound(a) wraps after UBound = 2147483647, so the check must stay.
func TestRangeKeepsWrappingLoop(t *testing.T) {
	if n := rangeLoopBounds(t, rangeSrcTwice, "Twice"); n == 0 {
		t.Fatal("the unchecked LBound..UBound loop lost its bounds check")
	}
}

func TestRangeNEInductionAndCheckBounds(t *testing.T) {
	const rotateSrc = `Function Rotate(n As Integer) As Integer
  If n < 1 Then Return 0
  Dim a(n - 1) As Integer
  Dim i As Integer
  Dim r As Integer = 1
  Dim t As Integer
  For i = 0 To n - 1
    a(i) = i + 1
  Next
  Do
    If r = n Then Exit Do
    t = a(0)
    For i = 0 To r - 1
      a(i) = a(i + 1)
    Next
    a(r) = t
    r += 1
  Loop
  Return a(0) * 10 + a(n - 1)
End Function
Print Rotate(5)
`
	t.Run("eliminates inner checks and matches L0", func(t *testing.T) {
		orig := lowerSrc(t, rotateSrc)
		want := interp.Run(context.Background(), orig, interp.Options{})
		m := lowerSrc(t, rotateSrc)
		o := DefaultOptions()
		o.Inline, o.Unroll = false, false
		if err := Run(m, o); err != nil {
			t.Fatal(err)
		}
		f := m.FuncByName("Rotate")
		fo := analysis.Loops(f)
		checks := 0
		for _, b := range f.Blocks {
			if fo.Innermost(b) == nil {
				continue
			}
			for _, v := range b.Values {
				if v.Op == ir.OpCheckBounds || v.Op == ir.OpTestBounds {
					checks++
				}
			}
		}
		if checks != 0 {
			t.Fatalf("expected 0 loop bounds checks in Rotate, got %d:\n%s", checks, ir.PrintFunc(m, f))
		}
		got := interp.Run(context.Background(), m, interp.Options{})
		if got.Stop != want.Stop || got.Stdout != want.Stdout {
			t.Fatalf("run = %s %q, want %s %q", got.Stop, got.Stdout, want.Stop, want.Stdout)
		}
	})

	t.Run("keeps error 9 for invalid bounds and negative/step-2/start>limit NE loops", func(t *testing.T) {
		cases := []struct {
			name string
			src  string
		}{
			{"step 2 NE loop", `Function F(n As Integer) As Integer
  Dim a(n - 1) As Integer
  Dim r As Integer = 0
  Do While r <> n
    a(r) = r
    r += 2
  Loop
  Return a(0)
End Function
Print F(3)
`},
			{"start greater than limit NE loop", `Function F(n As Integer) As Integer
  Dim a(3) As Integer
  Dim r As Integer = 5
  Do While r <> n
    a(r) = 1
    r += 1
  Loop
  Return a(0)
End Function
Print F(2)
`},
			{"negative limit", `Function F(n As Integer) As Integer
  Dim a(3) As Integer
  Dim r As Integer = 0
  Do While r <> n
    a(r) = 1
    r += 1
  Loop
  Return a(0)
End Function
Print F(-1)
`},
		}
		for _, tc := range cases {
			t.Run(tc.name, func(t *testing.T) {
				orig := lowerSrc(t, tc.src)
				want := interp.Run(context.Background(), orig, interp.Options{})
				m := lowerSrc(t, tc.src)
				o := DefaultOptions()
				o.Inline, o.Unroll = false, false
				if err := Run(m, o); err != nil {
					t.Fatal(err)
				}
				got := interp.Run(context.Background(), m, interp.Options{})
				if got.Stop != want.Stop || got.Stdout != want.Stdout ||
					(got.Error == nil) != (want.Error == nil) ||
					(got.Error != nil && got.Error.Number != want.Error.Number) {
					t.Fatalf("%s: got %s %q %+v, want %s %q %+v", tc.name, got.Stop, got.Stdout, got.Error, want.Stop, want.Stdout, want.Error)
				}
			})
		}
	})
}
