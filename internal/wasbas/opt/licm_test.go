package opt

import (
	"context"
	"testing"

	"aurago/internal/wasbas/analysis"
	"aurago/internal/wasbas/interp"
	"aurago/internal/wasbas/ir"
)

func TestReleaseTrigCalls(t *testing.T) {
	const src = `Function Wave(t As Double, n As Integer) As Double
 Dim i As Integer, total As Double
 For i = 1 To n
    total += Sin(t) + Cos(t) + Sin(t) + Sin(i + t)
    total += Rnd() + Rnd() + Timer() + Timer()
 Next
 Return total
End Function
Print Wave(0.35, 40)
Print Wave(2.0, 0)
`
	for _, tc := range []struct {
		name                string
		release, gvn, licm  bool
		sin, cos, invariant int
	}{
		{"release", true, true, true, 2, 1, 2},
		{"without gvn", true, false, true, 3, 1, 3},
		{"without licm", true, true, false, 2, 1, 0},
		{"ide", false, true, true, 3, 1, 0},
	} {
		t.Run(tc.name, func(t *testing.T) {
			o := ForProfile(ir.ProfileIDERun)
			if tc.release {
				o = ForProfile(ir.ProfileRelease)
			}
			o.Inline, o.GVN, o.LICM = false, tc.gvn, tc.licm
			m := profileModule(t, src, o)
			f := m.FuncByName("Wave")
			loops := analysis.Loops(f)
			count := map[string]int{}
			outside, rng, timer := 0, 0, 0
			for _, b := range f.Blocks {
				for _, v := range b.Values {
					if loops.Innermost(b) != nil {
						if v.Op == ir.OpCall && v.Func.Name == "$rt_rnd" {
							rng++
						}
						if v.Op == ir.OpCallHost && v.Sym == "wb.timer" {
							timer++
						}
					}
					if v.Op == ir.OpCallHost {
						count[v.Sym]++
						if loops.Innermost(b) == nil && pureTrig(v) {
							outside++
						}
					}
				}
			}
			if rng != 2 || timer != 2 {
				t.Fatalf("loop lost an effectful call: Rnd=%d Timer=%d\n%s", rng, timer, ir.PrintFunc(m, f))
			}
			if count["wb.math_sin"] != tc.sin || count["wb.math_cos"] != tc.cos || outside != tc.invariant {
				t.Fatalf("calls=%v invariant=%d\n%s", count, outside, ir.PrintFunc(m, f))
			}
		})
	}
}

const licmSrc = `Function Sum(n As Integer, k As Integer) As Integer
  Dim a(9) As Integer
  Dim s As Integer = 0
  Dim i As Integer
  For i = 1 To n
    s = s + a(3) + n \ k
  Next
  Return s
End Function
Print Sum(5, 2)
`

// TestLICMHoistsLengthKeepsTrapsInside: the length load of a local array leaves the loop; the
// data.get (it traps out of bounds) and the division by a variable (it traps on zero) stay.
func TestLICMHoistsLengthKeepsTrapsInside(t *testing.T) {
	m := lowerSrc(t, licmSrc)
	o := BaseOptions()
	o.LICM = true
	if err := Run(m, o); err != nil {
		t.Fatal(err)
	}
	f := m.FuncByName("Sum")
	fo := analysis.Loops(f)
	if len(fo.Loops) != 1 {
		t.Fatalf("want one loop:\n%s", ir.PrintFunc(m, f))
	}
	l := fo.Loops[0]
	lenSeen, lenIn, getIn, divIn := false, false, false, false
	for _, b := range f.Blocks {
		for _, v := range b.Values {
			switch {
			case v.Op == ir.OpStructGet && v.AuxInt == 2:
				lenSeen = true
				lenIn = lenIn || l.Contains(b)
			case v.Op == ir.OpDataGet:
				getIn = getIn || l.Contains(b)
			case v.Op == ir.OpDivS:
				divIn = divIn || l.Contains(b)
			}
		}
	}
	if !lenSeen || lenIn || !getIn || !divIn {
		t.Fatalf("length load seen %v, in loop %v; data.get in loop %v; div.s in loop %v:\n%s", lenSeen, lenIn, getIn, divIn, ir.PrintFunc(m, f))
	}
}

// TestLoopSimplifySplitsEdges builds a loop with two entry edges, two latch edges and an exit
// block that is also entered from outside, and checks the shape and the block params.
func TestLoopSimplifySplitsEdges(t *testing.T) {
	m := newMod()
	f := m.NewFunc("loopy", ir.FuncUser, []ir.Type{ir.I32}, []ir.Type{ir.I32})
	b0 := f.Entry()
	x := b0.Params[0]
	side, h, body, exit := f.NewBlock(), f.NewBlock(), f.NewBlock(), f.NewBlock()
	p := h.AddParam(ir.I32)
	r := exit.AddParam(ir.I32)
	c0, c1, c10 := ci(b0, ir.I32, 0), ci(b0, ir.I32, 1), ci(b0, ir.I32, 10)
	neg := b0.NewValue(ir.OpLt, ir.I32, x, c0)
	b0.SetIf(neg, ir.Edge{To: h, Args: []*ir.Value{c0}}, ir.Edge{To: side})
	side.SetIf(neg, ir.Edge{To: exit, Args: []*ir.Value{c1}}, ir.Edge{To: h, Args: []*ir.Value{c1}})
	h.SetIf(h.NewValue(ir.OpLt, ir.I32, p, c10), ir.Edge{To: body}, ir.Edge{To: exit, Args: []*ir.Value{p}})
	q := body.NewValue(ir.OpAdd, ir.I32, p, c1)
	body.SetIf(body.NewValue(ir.OpLt, ir.I32, q, x), ir.Edge{To: h, Args: []*ir.Value{q}}, ir.Edge{To: h, Args: []*ir.Value{c0}})
	exit.SetReturn(r)
	verify(t, m)
	s, changed := loopSimplify(f, analysis.Loops(f).Loops[0])
	verify(t, m)
	if !changed || s.loop == nil || s.loop.Header != h {
		t.Fatalf("changed %v, loop %v", changed, s.loop)
	}
	for _, b := range []*ir.Block{s.preheader, s.latch} {
		if b.Term.Kind != ir.TermJump || b.Term.Succs[0].To != h {
			t.Fatalf("block %d must jump to the header", b.ID)
		}
	}
	if len(h.Preds) != 2 || s.loop.Contains(s.preheader) || !s.loop.Contains(s.latch) {
		t.Fatalf("header preds %d, preheader in loop %v, latch in loop %v", len(h.Preds), s.loop.Contains(s.preheader), s.loop.Contains(s.latch))
	}
	if len(s.exits) != 1 || s.exits[0] == exit {
		t.Fatalf("want one new dedicated exit block, got %d", len(s.exits))
	}
	for _, pb := range s.exits[0].Preds {
		if !s.loop.Contains(pb) {
			t.Fatalf("exit block %d has the outside predecessor %d", s.exits[0].ID, pb.ID)
		}
	}
	if _, again := loopSimplify(f, s.loop); again {
		t.Fatal("a simplified loop must not change again")
	}
}

func TestLICMHoistsProvenDataGet(t *testing.T) {
	t.Run("constant in-bounds DataNew hoists with SCCP and GVN", func(t *testing.T) {
		m := lowerSrc(t, licmSrc)
		o := BaseOptions()
		o.SCCP, o.GVN, o.LICM = true, true, true
		if err := Run(m, o); err != nil {
			t.Fatal(err)
		}
		f := m.FuncByName("Sum")
		fo := analysis.Loops(f)
		for _, b := range f.Blocks {
			if !fo.Loops[0].Contains(b) {
				continue
			}
			for _, v := range b.Values {
				if v.Op == ir.OpDataGet {
					t.Fatalf("proven data.get stayed inside loop:\n%s", ir.PrintFunc(m, f))
				}
			}
		}
		if r := interp.Run(context.Background(), m, interp.Options{}); r.Stop != interp.StopDone || r.Stdout != " 10\n" {
			t.Fatalf("run: %s %q %s", r.Stop, r.Stdout, r.Internal)
		}
	})

	t.Run("out-of-bounds in zero-trip loop stays inside", func(t *testing.T) {
		const src = `Function F() As Integer
  Dim a(9) As Integer
  Dim s As Integer = 0
  Dim i As Integer
  For i = 1 To 0
    s += a(99)
  Next
  Return s
End Function
Print F()
`
		m := lowerSrc(t, src)
		o := BaseOptions()
		o.SCCP, o.LICM = true, true
		if err := Run(m, o); err != nil {
			t.Fatal(err)
		}
		if r := interp.Run(context.Background(), m, interp.Options{}); r.Stop != interp.StopDone || r.Stdout != " 0\n" {
			t.Fatalf("zero-trip out-of-bounds loop trapped or miscomputed: %s %q %s", r.Stop, r.Stdout, r.Internal)
		}
	})

	t.Run("dominating load hoists read-only DataGet but not written array", func(t *testing.T) {
		build := func(write bool) (*ir.Module, *ir.Func) {
			m := newMod()
			i32d := m.DataType(ir.I32)
			f := m.NewFunc("F", ir.FuncUser, []ir.Type{ir.Ref(i32d), ir.I32, ir.I32}, []ir.Type{ir.I32})
			b0, h, body, exit := f.Entry(), f.NewBlock(), f.NewBlock(), f.NewBlock()
			d, k, n := b0.Params[0], b0.Params[1], b0.Params[2]
			c0, c1 := ci(b0, ir.I32, 0), ci(b0, ir.I32, 1)
			b0.NewValue(ir.OpCheckNull, ir.Void, d, c0)
			pre := b0.NewValue(ir.OpDataGet, ir.I32, d, k)
			pre.Heap = i32d
			b0.SetJump(h, c0, pre)
			i, acc := h.AddParam(ir.I32), h.AddParam(ir.I32)
			h.SetIf(h.NewValue(ir.OpLt, ir.I32, i, n), ir.Edge{To: body}, ir.Edge{To: exit})
			if write {
				st := body.NewValue(ir.OpDataSet, ir.Void, d, i, i)
				st.Heap = i32d
			}
			inLoop := body.NewValue(ir.OpDataGet, ir.I32, d, k)
			inLoop.Heap = i32d
			body.SetJump(h, body.NewValue(ir.OpAdd, ir.I32, i, c1), body.NewValue(ir.OpAdd, ir.I32, acc, inLoop))
			exit.SetReturn(acc)
			verify(t, m)
			o := BaseOptions()
			o.LICM = true
			if err := Run(m, o); err != nil {
				t.Fatal(err)
			}
			return m, f
		}
		countInLoop := func(f *ir.Func) int {
			fo := analysis.Loops(f)
			n := 0
			for _, b := range f.Blocks {
				if !fo.Loops[0].Contains(b) {
					continue
				}
				for _, v := range b.Values {
					if v.Op == ir.OpDataGet {
						n++
					}
				}
			}
			return n
		}
		rm, rf := build(false)
		if n := countInLoop(rf); n != 0 {
			t.Fatalf("read-only loop kept %d data.get:\n%s", n, ir.PrintFunc(rm, rf))
		}
		wm, wf := build(true)
		if n := countInLoop(wf); n != 1 {
			t.Fatalf("written loop kept %d data.get, want 1:\n%s", n, ir.PrintFunc(wm, wf))
		}
	})

	t.Run("DataLen hoists out of loop that writes the array", func(t *testing.T) {
		m := newMod()
		i32d := m.DataType(ir.I32)
		f := m.NewFunc("FillLen", ir.FuncUser, []ir.Type{ir.Ref(i32d), ir.I32}, []ir.Type{ir.I32})
		b0, h, body, exit := f.Entry(), f.NewBlock(), f.NewBlock(), f.NewBlock()
		d, n := b0.Params[0], b0.Params[1]
		c0, c1 := ci(b0, ir.I32, 0), ci(b0, ir.I32, 1)
		b0.NewValue(ir.OpCheckNull, ir.Void, d, c0)
		b0.SetJump(h, c0, c0)
		i, acc := h.AddParam(ir.I32), h.AddParam(ir.I32)
		h.SetIf(h.NewValue(ir.OpLt, ir.I32, i, n), ir.Edge{To: body}, ir.Edge{To: exit})
		st := body.NewValue(ir.OpDataSet, ir.Void, d, i, i)
		st.Heap = i32d
		ln := body.NewValue(ir.OpDataLen, ir.I32, d)
		ln.Heap = i32d
		body.SetJump(h, body.NewValue(ir.OpAdd, ir.I32, i, c1), body.NewValue(ir.OpAdd, ir.I32, acc, ln))
		exit.SetReturn(acc)
		verify(t, m)
		o := BaseOptions()
		o.LICM = true
		if err := Run(m, o); err != nil {
			t.Fatal(err)
		}
		fo := analysis.Loops(f)
		for _, b := range f.Blocks {
			if !fo.Loops[0].Contains(b) {
				continue
			}
			for _, v := range b.Values {
				if v.Op == ir.OpDataLen {
					t.Fatalf("data.len stayed inside loop:\n%s", ir.PrintFunc(m, f))
				}
			}
		}
	})
}

func TestLICMHoistsNBodyOuterStructAndFields(t *testing.T) {
	const src = `Type Body
  x As Double
  y As Double
  z As Double
  vx As Double
  mass As Double
End Type
Dim bodies(4) As Body
Sub Advance()
  Dim i As Integer
  Dim j As Integer
  Dim dx As Double
  Dim dy As Double
  Dim dz As Double
  For i = 0 To 4
    For j = i + 1 To 4
      dx = bodies(i).x - bodies(j).x
      dy = bodies(i).y - bodies(j).y
      dz = bodies(i).z - bodies(j).z
      bodies(i).vx = bodies(i).vx - dx * bodies(j).mass
      bodies(j).vx = bodies(j).vx + (dx + dy + dz) * bodies(i).mass
    Next
  Next
End Sub
bodies(0).x = 1
bodies(0).mass = 2
bodies(1).x = 3
bodies(1).mass = 4
Advance
Print bodies(0).vx; bodies(1).vx
`
	orig := lowerSrc(t, src)
	want := interp.Run(context.Background(), orig, interp.Options{})
	m := lowerSrc(t, src)
	o := DefaultOptions()
	o.Inline, o.Unroll = false, false
	if err := Run(m, o); err != nil {
		t.Fatal(err)
	}
	f := m.FuncByName("Advance")
	fo := analysis.Loops(f)
	var inner *analysis.Loop
	for _, l := range fo.Loops {
		if l.Depth == 2 {
			inner = l
		}
	}
	if inner == nil {
		t.Fatalf("expected nested inner loop:\n%s", ir.PrintFunc(m, f))
	}
	dataGets, readFields := 0, 0
	for _, b := range inner.Blocks {
		for _, v := range b.Values {
			if v.Op == ir.OpDataGet {
				dataGets++
			}
			// Fields 0 (x), 1 (y), 2 (z) and 4 (mass) are read-only in Step.
			if v.Op == ir.OpStructGet && v.Heap != nil && v.Heap.Name == "T_Body" && (v.AuxInt == 0 || v.AuxInt == 1 || v.AuxInt == 2 || v.AuxInt == 4) {
				readFields++
			}
		}
	}
	// Only bodies(j) and its 4 read fields (x, y, z, mass) should remain in the inner loop.
	if dataGets != 1 || readFields != 4 {
		t.Fatalf("inner loop kept dataGets=%d (want 1) readFields=%d (want 4):\n%s", dataGets, readFields, ir.PrintFunc(m, f))
	}
	got := interp.Run(context.Background(), m, interp.Options{})
	if got.Stop != want.Stop || got.Stdout != want.Stdout {
		t.Fatalf("run = %s %q, want %s %q", got.Stop, got.Stdout, want.Stop, want.Stdout)
	}
}

func TestLICMReassociateAdds(t *testing.T) {
	m := newMod()
	f := m.NewFunc("Reassoc", ir.FuncUser, []ir.Type{ir.I32, ir.I32, ir.I32}, []ir.Type{ir.I32})
	b0, h, body, exit := f.Entry(), f.NewBlock(), f.NewBlock(), f.NewBlock()
	n, a, b := b0.Params[0], b0.Params[1], b0.Params[2]
	c0, c1 := ci(b0, ir.I32, 0), ci(b0, ir.I32, 1)
	b0.SetJump(h, c0, c0)
	i, acc := h.AddParam(ir.I32), h.AddParam(ir.I32)
	h.SetIf(h.NewValue(ir.OpLt, ir.I32, i, n), ir.Edge{To: body}, ir.Edge{To: exit})
	inner := body.NewValue(ir.OpAdd, ir.I32, i, a)
	outer := body.NewValue(ir.OpAdd, ir.I32, inner, b)
	body.SetJump(h, body.NewValue(ir.OpAdd, ir.I32, i, c1), body.NewValue(ir.OpAdd, ir.I32, acc, outer))
	exit.SetReturn(acc)
	verify(t, m)

	o := BaseOptions()
	o.LICM, o.DCE = true, true
	if err := Run(m, o); err != nil {
		t.Fatal(err)
	}
	verify(t, m)
	fo := analysis.Loops(f)
	if len(fo.Loops) != 1 {
		t.Fatalf("want 1 loop:\n%s", ir.PrintFunc(m, f))
	}
	l := fo.Loops[0]
	foundHoisted := false
	for _, blk := range f.Blocks {
		if l.Contains(blk) {
			continue
		}
		for _, v := range blk.Values {
			if v.Op == ir.OpAdd && ((v.Args[0] == a && v.Args[1] == b) || (v.Args[0] == b && v.Args[1] == a)) {
				foundHoisted = true
			}
		}
	}
	if !foundHoisted {
		t.Fatalf("expected (a + b) to be reassociated and hoisted out of the loop:\n%s", ir.PrintFunc(m, f))
	}
	inLoopAdds := 0
	for _, blk := range l.Blocks {
		for _, v := range blk.Values {
			if v.Op == ir.OpAdd {
				inLoopAdds++
			}
		}
	}
	// Expect only: i + 1, i + (a+b), acc + outer.
	if inLoopAdds != 3 {
		t.Fatalf("in-loop adds = %d, want 3:\n%s", inLoopAdds, ir.PrintFunc(m, f))
	}
}

func TestLICMTriangularIVAndPromoteMemory(t *testing.T) {
	t.Run("strength reduces triangular index in nested loop", func(t *testing.T) {
		const src = `Function Tri(n As Integer) As Integer
  Dim i As Integer, j As Integer, s As Integer
  For i = 0 To 9
    For j = 0 To 9
      s += ((i + j) * (i + j + 1)) \ 2 + i + 1
    Next
  Next
  Return s
End Function
Print Tri(10)
`
		mRef := lowerSrc(t, src)
		want := interp.Run(context.Background(), mRef, interp.Options{})
		m := lowerSrc(t, src)
		o := ForProfile(ir.ProfileRelease)
		o.Inline, o.Unroll = false, false
		if err := Run(m, o); err != nil {
			t.Fatal(err)
		}
		f := m.FuncByName("Tri")
		fo := analysis.Loops(f)
		for _, b := range f.Blocks {
			if fo.Innermost(b) == nil || fo.Innermost(b).Depth < 2 {
				continue
			}
			for _, v := range b.Values {
				if v.Op == ir.OpMul {
					t.Fatalf("expected triangular mul strength-reduced out of inner loop:\n%s", ir.PrintFunc(m, f))
				}
			}
		}
		got := interp.Run(context.Background(), m, interp.Options{})
		if got.Stop != interp.StopDone || got.Stdout != want.Stdout {
			t.Fatalf("got %q, want %q", got.Stdout, want.Stdout)
		}
	})

	t.Run("promotes loop-invariant struct field accumulator", func(t *testing.T) {
		m := newMod()
		st := m.StructType("Acc", []ir.Field{{Name: "v", Type: ir.I32}})
		f := m.NewFunc("Accum", ir.FuncUser, []ir.Type{ir.I32}, []ir.Type{ir.I32})
		b0, h, body, exit := f.Entry(), f.NewBlock(), f.NewBlock(), f.NewBlock()
		n := b0.Params[0]
		obj := b0.NewValue(ir.OpStructNew, ir.Ref(st), ci(b0, ir.I32, 0))
		obj.Heap = st
		b0.SetJump(h, ci(b0, ir.I32, 0))
		i := h.AddParam(ir.I32)
		h.SetIf(h.NewValue(ir.OpLt, ir.I32, i, n), ir.Edge{To: body}, ir.Edge{To: exit})
		ld := body.NewValue(ir.OpStructGet, ir.I32, obj)
		ld.Heap = st
		sum := body.NewValue(ir.OpAdd, ir.I32, ld, i)
		sw := body.NewValue(ir.OpStructSet, ir.Void, obj, sum)
		sw.Heap = st
		body.SetJump(h, body.NewValue(ir.OpAdd, ir.I32, i, ci(body, ir.I32, 1)))
		fin := exit.NewValue(ir.OpStructGet, ir.I32, obj)
		fin.Heap = st
		exit.SetReturn(fin)
		verify(t, m)

		o := ForProfile(ir.ProfileRelease)
		o.Inline, o.Unroll = false, false
		if err := Run(m, o); err != nil {
			t.Fatal(err)
		}
		fo := analysis.Loops(f)
		for _, b := range fo.Loops[0].Blocks {
			for _, v := range b.Values {
				if v.Op == ir.OpStructGet || v.Op == ir.OpStructSet {
					t.Fatalf("expected struct.get/set promoted out of loop:\n%s", ir.PrintFunc(m, f))
				}
			}
		}
	})
}
