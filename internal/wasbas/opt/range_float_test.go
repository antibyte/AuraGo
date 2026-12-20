package opt

import (
	"context"
	"testing"

	"aurago/internal/wasbas/interp"
	"aurago/internal/wasbas/ir"
)

func countRaises(f *ir.Func) int {
	n := 0
	for _, b := range f.Blocks {
		for _, v := range b.Values {
			if v.Op == ir.OpRaise {
				n++
			}
		}
	}
	return n
}

func TestRangeFloatEliminatesProvenChecks(t *testing.T) {
	cases := []struct {
		name, fn, src, stdin string
		wantRaises           int
		wantOut              string
	}{
		{
			name: "sqr after gt zero",
			fn:   "F",
			src: `Function F(disc As Double) As Double
  If disc > 0 Then Return Sqr(disc)
  Return 0
End Function
Dim d As Double
Input d
Print F(d)
`,
			stdin:      "9",
			wantRaises: 0,
			wantOut:    "? 9\n 3\n",
		},
		{
			name: "log after gt zero",
			fn:   "F",
			src: `Function F(x As Double) As Double
  If x > 0 Then Return Log(x)
  Return 0
End Function
Dim d As Double
Input d
Print F(d)
`,
			stdin:      "1",
			wantRaises: 0,
			wantOut:    "? 1\n 0\n",
		},
		{
			name: "sqr of non-neg i2f in loop",
			fn:   "F",
			src: `Option Checked On
Function F(n As Integer) As Double
  Dim s As Double = 0
  Dim i As Integer
  For i = 0 To n
    s += Sqr(CDbl(i))
  Next
  Return s
End Function
Dim n As Integer
Input n
Print F(n)
`,
			stdin:      "4",
			wantRaises: 0,
			wantOut:    "? 4\n 6.146264369941973\n",
		},
		{
			name: "unchecked loop to variable n keeps sqr guard",
			fn:   "F",
			src: `Function F(n As Integer) As Double
  Dim s As Double = 0
  Dim i As Integer
  For i = 0 To n
    s += Sqr(CDbl(i))
  Next
  Return s
End Function
Dim n As Integer
Input n
Print F(n)
`,
			stdin:      "4",
			wantRaises: 1,
			wantOut:    "? 4\n 6.146264369941973\n",
		},
		{
			name: "duplicate sqr shares guard",
			fn:   "F",
			src: `Function F(x As Double) As Double
  Return Sqr(x) + Sqr(x)
End Function
Dim d As Double
Input d
Print F(d)
`,
			stdin:      "9",
			wantRaises: 1,
			wantOut:    "? 9\n 6\n",
		},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			m := lowerSrc(t, c.src)
			if err := Run(m, DefaultOptions()); err != nil {
				t.Fatal(err)
			}
			f := m.FuncByName(c.fn)
			if f == nil {
				f = m.Entry
			}
			if got := countRaises(f); got != c.wantRaises {
				t.Fatalf("%s has %d raises, want %d:\n%s", f.Name, got, c.wantRaises, ir.PrintFunc(m, f))
			}
			if r := interp.Run(context.Background(), m, interp.Options{Stdin: []string{c.stdin}}); r.Stop != interp.StopDone || r.Stdout != c.wantOut {
				t.Fatalf("run: %s %q %s, want %q", r.Stop, r.Stdout, r.Internal, c.wantOut)
			}
		})
	}
}

func TestRangeFloatPreservesNaNAndUnderflow(t *testing.T) {
	errCases := []struct{ name, src string }{
		{
			name: "sqr of NaN",
			src: `Sub F(z As Double)
  Print Sqr(z / z)
End Sub
F 0
`,
		},
		{
			name: "not lt zero does not rule out NaN",
			src: `Sub F(x As Double)
  If Not (x < 0) Then Print Sqr(x)
End Sub
Sub Run(z As Double)
  F z / z
End Sub
Run 0
`,
		},
		{
			name: "sqr of x*x with NaN",
			src: `Sub F(x As Double)
  Print Sqr(x * x)
End Sub
Sub Run(z As Double)
  F z / z
End Sub
Run 0
`,
		},
		{
			name: "sqr of zero times inf",
			src: `Sub F(a As Double, b As Double)
  Print Sqr(a * b)
End Sub
Sub Run(z As Double, one As Double)
  F z, one / z
End Sub
Run 0, 1
`,
		},
		{
			name: "log after f64 to f32 underflow",
			src: `Sub F(d As Double)
  If d > 0 Then Print Log(CSng(d))
End Sub
F 1e-300
`,
		},
	}
	for _, c := range errCases {
		t.Run(c.name, func(t *testing.T) {
			m := lowerSrc(t, c.src)
			if err := Run(m, DefaultOptions()); err != nil {
				t.Fatal(err)
			}
			r := interp.Run(context.Background(), m, interp.Options{})
			if r.Stop != interp.StopError || r.Error == nil || r.Error.Number != 5 {
				t.Fatalf("stop=%s err=%+v stdout=%q internal=%s, want StopError 5", r.Stop, r.Error, r.Stdout, r.Internal)
			}
		})
	}
	t.Run("sqr preserves negative zero", func(t *testing.T) {
		const src = `Function F(z As Double) As Integer
  If 1.0 / Sqr(z) < 0 Then Return 1
  Return 0
End Function
Print F(-0.0)
`
		m := lowerSrc(t, src)
		if err := Run(m, DefaultOptions()); err != nil {
			t.Fatal(err)
		}
		if r := interp.Run(context.Background(), m, interp.Options{}); r.Stop != interp.StopDone || r.Stdout != " 1\n" {
			t.Fatalf("run: %s %q %s, want \" 1\\n\"", r.Stop, r.Stdout, r.Internal)
		}
	})
}

func TestRangePackedDataGetEliminatesBoundsCheck(t *testing.T) {
	m := newMod()
	u8 := m.DataTypePacked(ir.I32, ir.NarrowU8)
	i32d := m.DataType(ir.I32)
	f := m.NewFunc("Lookup", ir.FuncUser, []ir.Type{ir.Ref(u8), ir.Ref(i32d)}, []ir.Type{ir.I32})
	b := f.Entry()
	c0 := ci(b, ir.I32, 0)
	c256 := ci(b, ir.I32, 256)
	idx := b.NewValue(ir.OpDataGet, ir.I32, b.Params[0], c0)
	idx.Heap = u8
	b.NewValue(ir.OpCheckBounds, ir.Void, idx, c256, c0)
	val := b.NewValue(ir.OpDataGet, ir.I32, b.Params[1], idx)
	val.Heap = i32d
	b.SetReturn(val)
	verify(t, m)
	pc := &passCtx{ctx: context.Background(), m: m, o: DefaultOptions()}
	if !rangeChecks(pc, f) {
		t.Fatalf("expected bounds check elimination:\n%s", ir.PrintFunc(m, f))
	}
	verify(t, m)
	for _, v := range b.Values {
		if v.Op == ir.OpCheckBounds {
			t.Fatalf("OpCheckBounds was not eliminated:\n%s", ir.PrintFunc(m, f))
		}
	}
}
