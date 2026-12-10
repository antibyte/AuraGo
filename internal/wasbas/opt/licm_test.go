package opt

import (
	"testing"

	"aurago/internal/wasbas/analysis"
	"aurago/internal/wasbas/ir"
)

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
