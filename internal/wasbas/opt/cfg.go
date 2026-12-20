package opt

import (
	"aurago/internal/wasbas/analysis"
	"aurago/internal/wasbas/ir"
)

// simplifyCFG folds branches whose edges are identical, threads empty jump blocks and constant
// branches on block params, and merges a block into its only predecessor when that predecessor
// jumps to it. Every step removes a block or an edge, so the loop terminates.
func simplifyCFG(f *ir.Func) bool {
	n := len(f.Blocks)
	f.RemoveUnreachable()
	changed := len(f.Blocks) != n
	// RemoveUnreachable rebuilds Preds before each iteration, including the first.
	for foldSameEdges(f) || threadEmpty(f) || threadConstBranch(f) || mergeChain(f) {
		changed = true
		f.RemoveUnreachable()
	}
	return changed
}

func sameEdge(a, b ir.Edge) bool {
	if a.To != b.To || len(a.Args) != len(b.Args) {
		return false
	}
	for i := range a.Args {
		if a.Args[i] != b.Args[i] {
			return false
		}
	}
	return true
}

func foldSameEdges(f *ir.Func) bool {
	changed := false
	for _, b := range f.Blocks {
		t := b.Term
		if t.Kind != ir.TermIf && t.Kind != ir.TermSwitch {
			continue
		}
		same := true
		for _, e := range t.Succs[1:] {
			same = same && sameEdge(e, t.Succs[0])
		}
		if same {
			e := t.Succs[0]
			b.SetJump(e.To, e.Args...)
			changed = true
		}
	}
	return changed
}

// threadEmpty redirects every edge into one empty jump-only block to that block's target.
// The jump args dominate the empty block and therefore every predecessor's end.
func threadEmpty(f *ir.Func) bool {
	for _, b := range f.Blocks[1:] {
		if len(b.Params) != 0 || len(b.Values) != 0 || b.Term.Kind != ir.TermJump {
			continue
		}
		to := b.Term.Succs[0]
		if to.To == b {
			continue
		}
		moved := false
		for _, p := range f.Blocks {
			for i := range p.Term.Succs {
				e := &p.Term.Succs[i]
				if e.To == b {
					e.To, e.Args = to.To, append([]*ir.Value(nil), to.Args...)
					moved = true
				}
			}
		}
		if moved {
			return true
		}
	}
	return false
}

// threadConstBranch redirects edges that pass an i32 constant for the condition param of an
// empty TermIf or TermSwitch block straight to the chosen successor. Loop headers are skipped
// so reducible loops stay reducible, and params used outside the block are skipped to keep SSA
// dominance intact.
func threadConstBranch(f *ir.Func) bool {
	var dom *ir.DomTree
	var uses analysis.UseMap
	for _, b := range f.Blocks[1:] {
		if len(b.Values) != 0 || len(b.Params) == 0 || (b.Term.Kind != ir.TermIf && b.Term.Kind != ir.TermSwitch) {
			continue
		}
		cond := b.Term.Cond
		if cond == nil || cond.Block != b || cond.Op != ir.OpParam {
			continue
		}
		condIdx := int(cond.AuxInt)
		if condIdx < 0 || condIdx >= len(b.Params) || b.Params[condIdx] != cond {
			continue
		}
		if dom == nil {
			dom = f.Dominators()
		}
		header := false
		for _, pred := range b.Preds {
			if dom.Dominates(b, pred) {
				header = true
				break
			}
		}
		if header {
			continue
		}
		if uses == nil {
			uses = analysis.Uses(f)
		}
		escaped := false
		for _, prm := range b.Params {
			for _, u := range uses[prm] {
				if u.Block != b {
					escaped = true
					break
				}
			}
			if escaped {
				break
			}
		}
		if escaped {
			continue
		}
		moved := false
		for _, p := range f.Blocks {
			for i := range p.Term.Succs {
				e := &p.Term.Succs[i]
				if e.To != b {
					continue
				}
				arg := e.Args[condIdx]
				if arg.Op != ir.OpConstI32 {
					continue
				}
				var target ir.Edge
				if b.Term.Kind == ir.TermIf {
					target = b.Term.Succs[1]
					if arg.AuxInt != 0 {
						target = b.Term.Succs[0]
					}
				} else {
					k := uint32(int32(arg.AuxInt))
					n := uint32(len(b.Term.Succs) - 1)
					if k < n {
						target = b.Term.Succs[k]
					} else {
						target = b.Term.Succs[n]
					}
				}
				if target.To == b {
					continue
				}
				newArgs := make([]*ir.Value, len(target.Args))
				for ai, a := range target.Args {
					if a.Block == b && a.Op == ir.OpParam {
						newArgs[ai] = e.Args[a.AuxInt]
					} else {
						newArgs[ai] = a
					}
				}
				e.To, e.Args = target.To, newArgs
				moved = true
			}
		}
		if moved {
			return true
		}
	}
	return false
}

// mergeChain appends one block to its only predecessor when that predecessor jumps to it.
func mergeChain(f *ir.Func) bool {
	entry := f.Entry()
	for _, p := range f.Blocks {
		if p.Term.Kind != ir.TermJump {
			continue
		}
		e := p.Term.Succs[0]
		b := e.To
		if b == p || b == entry || len(b.Preds) != 1 {
			continue
		}
		for i, prm := range b.Params {
			f.ReplaceUses(prm, e.Args[i])
		}
		b.Params = nil
		for _, v := range b.Values {
			v.Block = p
		}
		p.Values = append(p.Values, b.Values...)
		b.Values = nil
		t := b.Term
		b.SetUnreachable()
		setTerm(p, t)
		return true
	}
	return false
}

// setTerm gives b a copy of terminator t through the builder, which keeps Preds current.
func setTerm(b *ir.Block, t ir.Terminator) {
	switch t.Kind {
	case ir.TermJump:
		b.SetJump(t.Succs[0].To, t.Succs[0].Args...)
	case ir.TermIf:
		b.SetIf(t.Cond, t.Succs[0], t.Succs[1])
	case ir.TermSwitch:
		n := len(t.Succs) - 1
		b.SetSwitch(t.Cond, t.Succs[:n], t.Succs[n])
	case ir.TermDispatch:
		b.SetDispatch(t.Cond, t.Succs)
	case ir.TermReturn:
		b.SetReturn(t.Args...)
	default:
		b.SetUnreachable()
	}
}
