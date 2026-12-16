package opt

import "aurago/internal/wasbas/ir"

// simplifyCFG folds branches whose edges are identical, threads empty jump blocks and merges
// a block into its only predecessor when that predecessor jumps to it. Every step removes
// a block or an edge, so the loop terminates.
func simplifyCFG(f *ir.Func) bool {
	n := len(f.Blocks)
	f.RemoveUnreachable()
	changed := len(f.Blocks) != n
	// RemoveUnreachable rebuilds Preds before each iteration, including the first.
	for foldSameEdges(f) || threadEmpty(f) || mergeChain(f) {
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
