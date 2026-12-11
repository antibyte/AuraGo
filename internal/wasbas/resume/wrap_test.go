package resume

import (
	"testing"

	"aurago/internal/wasbas/analysis"
	"aurago/internal/wasbas/ir"
)

// TestWrapFuelHeaders (P5b Part 0 17.9 H2) runs the loop fuel insertion and wrapFuelHeaders on
// loopModule, the state right after H2 (H3's route test checks the lowered function). The
// header b1 sits in the loop of a wrapper W that jumps to b1 with W's params, every edge into b1
// from outside its loop comes from W, the loop of b1 has no call.host, and the slow block
// (wb.slice) jumps to W.
func TestWrapFuelHeaders(t *testing.T) {
	m, f := loopModule()
	b1 := f.Blocks[1]
	pruneUnreachable(m)
	checks, _ := loopFuel(m, f, false)
	wrapFuelHeaders(f, checks)
	l := analysis.Loops(f).Innermost(b1)
	if l == nil || l.Header != b1 || l.Parent == nil {
		t.Fatalf("b1 is not a loop header inside a wrapper loop:\n%s", ir.PrintFunc(m, f))
	}
	w := l.Parent.Header
	if w.Term.Kind != ir.TermJump || w.Term.Succs[0].To != b1 || len(w.Term.Succs[0].Args) != len(b1.Params) {
		t.Fatalf("the wrapper b%d does not jump to b1:\n%s", w.ID, ir.PrintFunc(m, f))
	}
	for j, a := range w.Term.Succs[0].Args {
		if a != w.Params[j] {
			t.Errorf("the wrapper passes v%d as arg %d, want its param", a.ID, j)
		}
	}
	for _, b := range l.Blocks {
		for _, v := range b.Values {
			if v.Op == ir.OpCallHost {
				t.Errorf("the loop of b1 calls %s in b%d", v.Sym, b.ID)
			}
		}
	}
	slows := 0
	for _, b := range f.Blocks {
		for _, e := range b.Term.Succs {
			if e.To == b1 && b != w && !l.Contains(b) {
				t.Errorf("b%d enters b1 from outside its loop", b.ID)
			}
		}
		for _, v := range b.Values {
			if v.Op != ir.OpCallHost || v.Sym != "wb.slice" {
				continue
			}
			slows++
			if b.Term.Kind != ir.TermJump || b.Term.Succs[0].To != w {
				t.Errorf("the slow block b%d does not continue at the wrapper:\n%s", b.ID, ir.PrintFunc(m, f))
			}
		}
	}
	if slows != 1 {
		t.Errorf("%d wb.slice calls, want 1", slows)
	}
}
