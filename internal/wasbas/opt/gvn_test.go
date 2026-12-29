package opt

import (
	"context"
	"strings"
	"testing"

	"aurago/internal/wasbas/host"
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

func TestGVNDataSetForwarding(t *testing.T) {
	t.Run("forwards unpacked store and kills on alias", func(t *testing.T) {
		const src = `Function RoundTrip(a() As Integer, i As Integer, x As Integer) As Integer
  a(i) = x
  Return a(i)
End Function
Function Alias(a() As Integer, b() As Integer, i As Integer, j As Integer, x As Integer, y As Integer) As Integer
  a(i) = x
  b(j) = y
  Return a(i)
End Function
Dim v(3) As Integer
Print RoundTrip(v, 1, 42); Alias(v, v, 1, 1, 10, 99)
`
		for _, c := range []struct {
			on        bool
			roundGets int
		}{{false, 1}, {true, 0}} {
			m := gvnRun(t, src, " 42 99\n", c.on)
			rt := m.FuncByName("RoundTrip")
			if n := gvnCount(rt, func(v *ir.Value) bool { return v.Op == ir.OpDataGet }); n != c.roundGets {
				t.Fatalf("gvn %v: RoundTrip has %d data.get, want %d:\n%s", c.on, n, c.roundGets, ir.PrintFunc(m, rt))
			}
			al := m.FuncByName("Alias")
			if n := gvnCount(al, func(v *ir.Value) bool { return v.Op == ir.OpDataGet }); n != 1 {
				t.Fatalf("gvn %v: Alias must keep data.get, got %d:\n%s", c.on, n, ir.PrintFunc(m, al))
			}
		}
	})

	t.Run("does not forward packed store", func(t *testing.T) {
		m := newMod()
		u8 := m.DataTypePacked(ir.I32, ir.NarrowU8)
		f := m.NewFunc("Pack", ir.FuncUser, nil, []ir.Type{ir.I32})
		b := f.Entry()
		d := b.NewValue(ir.OpDataNew, ir.Ref(u8), ci(b, ir.I32, 4), ci(b, ir.I32, 0))
		d.Heap = u8
		st := b.NewValue(ir.OpDataSet, ir.Void, d, ci(b, ir.I32, 0), ci(b, ir.I32, 300))
		st.Heap = u8
		g := b.NewValue(ir.OpDataGet, ir.I32, d, ci(b, ir.I32, 0))
		g.Heap = u8
		b.SetReturn(g)
		mainB := m.Entry.Entry()
		mainB.Values = nil
		call := mainB.NewValue(ir.OpCall, ir.I32)
		call.Func = f
		call.Args = nil
		okB, badB := m.Entry.NewBlock(), m.Entry.NewBlock()
		mainB.SetIf(mainB.NewValue(ir.OpEq, ir.I32, call, ci(mainB, ir.I32, 44)), ir.Edge{To: okB}, ir.Edge{To: badB})
		strT := m.StrType()
		prH := host.Use(m, "wb.print_str")
		emitMsg := func(blk *ir.Block, s string) {
			u := make([]uint16, len(s))
			for i, r := range s {
				u[i] = uint16(r)
			}
			sv := blk.NewValue(ir.OpConstStr, ir.Ref(strT))
			sv.AuxInt = int64(m.AddString(u))
			pv := blk.NewValue(ir.OpCallHost, ir.Void, sv)
			pv.AuxInt = int64(prH.Index)
			pv.Sym = prH.FullName()
			blk.SetReturn()
		}
		emitMsg(okB, "44")
		emitMsg(badB, "bad")
		verify(t, m)
		o := BaseOptions()
		o.GVN = true
		if err := Run(m, o); err != nil {
			t.Fatal(err)
		}
		if n := gvnCount(f, func(v *ir.Value) bool { return v.Op == ir.OpDataGet }); n != 1 {
			t.Fatalf("packed data.get must not be forwarded:\n%s", ir.PrintFunc(m, f))
		}
		if got := interp.Run(context.Background(), m, interp.Options{}); got.Stop != interp.StopDone || got.Stdout != "44" {
			t.Fatalf("run: %s %q %s, want \"44\"", got.Stop, got.Stdout, got.Internal)
		}
	})

	t.Run("folds DataLen of DataNew and keeps DataLen across DataSet", func(t *testing.T) {
		m := newMod()
		i32d := m.DataType(ir.I32)
		f := m.NewFunc("Lens", ir.FuncUser, []ir.Type{ir.I32, ir.Ref(i32d)}, []ir.Type{ir.I32})
		b := f.Entry()
		n, p := b.Params[0], b.Params[1]
		d := b.NewValue(ir.OpDataNew, ir.Ref(i32d), n, ci(b, ir.I32, 0))
		d.Heap = i32d
		l0 := b.NewValue(ir.OpDataLen, ir.I32, d)
		l0.Heap = i32d
		l1 := b.NewValue(ir.OpDataLen, ir.I32, p)
		l1.Heap = i32d
		st := b.NewValue(ir.OpDataSet, ir.Void, p, ci(b, ir.I32, 0), ci(b, ir.I32, 5))
		st.Heap = i32d
		l2 := b.NewValue(ir.OpDataLen, ir.I32, p)
		l2.Heap = i32d
		b.SetReturn(b.NewValue(ir.OpAdd, ir.I32, l0, b.NewValue(ir.OpAdd, ir.I32, l1, l2)))
		verify(t, m)
		o := BaseOptions()
		o.GVN = true
		if err := Run(m, o); err != nil {
			t.Fatal(err)
		}
		if got := gvnCount(f, func(v *ir.Value) bool { return v.Op == ir.OpDataLen }); got != 1 {
			t.Fatalf("want 1 data.len left (l0 folded to n, l2 merged into l1), got %d:\n%s", got, ir.PrintFunc(m, f))
		}
	})
}

func TestGVNArrDimCSEAndArrayBounds(t *testing.T) {
	t.Run("CSEs rt_arr_dim only in non-catchable modules", func(t *testing.T) {
		const base = `Function F(n As Integer) As Integer
  Dim a(n - 1) As Integer
  Dim b(n - 1) As Integer
  Dim c(n - 1) As Integer
  a(0) = 1
  b(0) = 2
  c(0) = 3
  Return a(0) + b(0) + c(0)
End Function
Print F(4)
`
		for _, tc := range []struct {
			name string
			src  string
			want int
		}{
			{"plain", base, 1},
			{"catchable", base + "Try\n  Print F(4)\nCatch e As RuntimeError\n  Print 0\nEnd Try\n", 3},
		} {
			t.Run(tc.name, func(t *testing.T) {
				m := lowerSrc(t, tc.src)
				o := BaseOptions()
				o.GVN = true
				if err := Run(m, o); err != nil {
					t.Fatal(err)
				}
				f := m.FuncByName("F")
				got := gvnCount(f, func(v *ir.Value) bool {
					return v.Op == ir.OpCall && v.Func != nil && v.Func.Name == "$rt_arr_dim"
				})
				if got != tc.want {
					t.Fatalf("$rt_arr_dim count = %d, want %d:\n%s", got, tc.want, ir.PrintFunc(m, f))
				}
			})
		}
	})

	t.Run("folds constant global and param array bounds but preserves ReDim", func(t *testing.T) {
		const src = `Dim g(1 To 4) As Integer
Dim d() As Long
ReDim d(4)
Function ReadG(i As Integer) As Integer
  Return g(i) + LBound(g) + UBound(g)
End Function
Function ReadP(a() As Integer) As Integer
  Return LBound(a) + UBound(a)
End Function
Function ReadD() As Integer
  Return UBound(d)
End Function
Sub Resize()
  ReDim d(8)
End Sub
g(2) = 10
d(0) = 1
Resize
Print ReadG(2); ReadP(g); ReadD()
`
		m := lowerSrc(t, src)
		want := interp.Run(context.Background(), m, interp.Options{})
		o := BaseOptions()
		o.SCCP, o.GVN = true, true
		if err := Run(m, o); err != nil {
			t.Fatal(err)
		}
		for _, fn := range []string{"ReadG", "ReadP"} {
			f := m.FuncByName(fn)
			if n := gvnCount(f, func(v *ir.Value) bool {
				return v.Op == ir.OpStructGet && v.Heap != nil && v.Heap.Kind == ir.HArray && v.AuxInt >= 1
			}); n != 0 {
				t.Fatalf("%s kept %d constant array bound loads:\n%s", fn, n, ir.PrintFunc(m, f))
			}
		}
		fd := m.FuncByName("ReadD")
		if n := gvnCount(fd, func(v *ir.Value) bool {
			return v.Op == ir.OpStructGet && v.Heap != nil && v.Heap.Kind == ir.HArray && v.AuxInt >= 1
		}); n == 0 {
			t.Fatalf("ReadD folded ReDimmed array bounds:\n%s", ir.PrintFunc(m, fd))
		}
		got := interp.Run(context.Background(), m, interp.Options{})
		if got.Stop != want.Stop || got.Stdout != want.Stdout {
			t.Fatalf("run = %s %q, want %s %q", got.Stop, got.Stdout, want.Stop, want.Stdout)
		}
	})
}

func TestGVNFreshAllocAndConstIndexDisambiguation(t *testing.T) {
	t.Run("distinct data.new allocations and const indices stay forwarded", func(t *testing.T) {
		const src = `Function F() As Integer
  Dim a(4) As Integer
  Dim b(4) As Integer
  a(0) = 11
  a(1) = 22
  b(0) = 33
  Return a(0) + a(1) + b(0)
End Function
Print F()
`
		m := gvnRun(t, src, " 66\n", true)
		f := m.FuncByName("F")
		if n := gvnCount(f, func(v *ir.Value) bool { return v.Op == ir.OpDataGet }); n != 0 {
			t.Fatalf("expected all 3 DataGets forwarded across distinct allocs/indices, got %d:\n%s", n, ir.PrintFunc(m, f))
		}
	})
	t.Run("distinct struct.new allocations stay forwarded via fromNew", func(t *testing.T) {
		m := newMod()
		st := m.StructType("Pair", []ir.Field{{Name: "v", Type: ir.I32}})
		f := m.NewFunc("S", ir.FuncUser, nil, []ir.Type{ir.I32})
		b := f.Entry()
		s1 := b.NewValue(ir.OpStructNew, ir.Ref(st), ci(b, ir.I32, 7))
		s1.Heap = st
		s2 := b.NewValue(ir.OpStructNew, ir.Ref(st), ci(b, ir.I32, 9))
		s2.Heap = st
		b.NewValue(ir.OpStructSet, ir.Void, s2, ci(b, ir.I32, 10)).Heap = st
		g1 := b.NewValue(ir.OpStructGet, ir.I32, s1)
		g1.Heap = st
		b.SetReturn(g1)
		verify(t, m)
		o := BaseOptions()
		o.GVN = true
		if err := Run(m, o); err != nil {
			t.Fatal(err)
		}
		if n := gvnCount(f, func(v *ir.Value) bool { return v.Op == ir.OpStructGet }); n != 0 {
			t.Fatalf("expected s1.v forwarded despite s2.v store, got %d:\n%s", n, ir.PrintFunc(m, f))
		}
	})
}
