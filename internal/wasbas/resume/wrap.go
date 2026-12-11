package resume

import "aurago/internal/wasbas/ir"

// wrapFuelHeaders is H2 of P5b Part 0 17.6, run right after the loop fuel insertion with Loops
// on. checks are the back-edge fuel checks, each "fuel.dec; if then slow else H(args)". Every H
// that dominates one of its checks gets one wrapper W with H's param types, "W(ps): jump H(ps)".
// Every edge into H from a block that H does not dominate, and the slow block of each such
// check, goes to W with the same args. The wb.slice call then sits in the loop of W, outside the
// natural loop of H. Dominance and the block order are computed once, before any change; W only
// forwards its params, so semantics hold on any graph.
func wrapFuelHeaders(f *ir.Func, checks []*ir.Block) {
	if len(checks) == 0 {
		return
	}
	dom := f.Dominators()
	rpo := f.RPO()
	wrap := map[*ir.Block]*ir.Block{}
	for _, c := range checks {
		h := c.Term.Succs[1].To
		if !dom.Dominates(h, c) {
			continue
		}
		w := wrap[h]
		if w == nil {
			w = f.NewBlock()
			for _, p := range h.Params {
				w.AddParam(p.Type)
			}
			w.SetJump(h, w.Params...)
			wrap[h] = w
		}
		slow := c.Term.Succs[0].To
		slow.Term.Succs[0].To = w
	}
	if len(wrap) == 0 {
		return
	}
	for _, b := range rpo {
		for i := range b.Term.Succs {
			e := &b.Term.Succs[i]
			if w := wrap[e.To]; w != nil && !dom.Dominates(e.To, b) {
				e.To = w
			}
		}
	}
	f.ComputePreds()
}
