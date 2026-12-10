package opt

import (
	"testing"

	"aurago/internal/wasbas/analysis"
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
Sub Twice(a() As Integer)
  Dim i As Integer
  For i = LBound(a) To UBound(a)
    a(i) = a(i) * 2
  Next
End Sub
v(2) = 5
Twice v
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
