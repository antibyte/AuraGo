package codegen

import "aurago/internal/wasbas/ir"

// The wasm peepholes of P5b-7 (Part 0 17.6 H4) run when Options.Peephole is set. P1: an edge arg
// that already sits in the target param's local is not copied. P3: an if on "neg x" (i32, in the
// if's block, with no other use) branches on x, and the neg is not emitted.

// peepNegConds marks the negations that P3 folds. newFctx calls it after counting uses and before
// assigning locals: a folded neg gets no local, and the last use of its operand moves to the end
// of the block, so a pooled operand local stays held until the if reads it.
func (fc *fctx) peepNegConds(last map[*ir.Value]int) {
	for _, b := range fc.f.Blocks {
		c := b.Term.Cond
		if b.Term.Kind != ir.TermIf || c == nil || c.Op != ir.OpNeg || c.Block != b || c.Type.Kind != ir.KI32 || fc.uses[c] != 1 {
			continue
		}
		fc.uses[c] = 0
		if x := c.Args[0]; last[x] < len(b.Values) {
			last[x] = len(b.Values)
		}
		if fc.negCond == nil {
			fc.negCond = map[*ir.Value]bool{}
		}
		fc.negCond[c] = true
	}
}

// cond pushes the condition of an if: the operand x of a neg that P3 folded, else c itself.
func (fc *fctx) cond(c *ir.Value) {
	if fc.negCond[c] {
		c = c.Args[0]
	}
	fc.get(c)
}

// edgeNoSelfCopy is edge with P1: args whose local is the target param's own local are left out
// of the parallel copy. Block params have locals of their own, so no other set of this copy
// writes that local and the value stays where it is.
func (fc *fctx) edgeNoSelfCopy(e ir.Edge) {
	var keep []int
	for i, x := range e.Args {
		if l, ok := fc.local[x]; ok {
			if pl, pok := fc.local[e.To.Params[i]]; pok && l == pl {
				continue
			}
		}
		keep = append(keep, i)
	}
	for _, i := range keep {
		fc.get(e.Args[i])
	}
	for j := len(keep) - 1; j >= 0; j-- {
		fc.a.LocalSet(fc.local[e.To.Params[keep[j]]])
	}
}
