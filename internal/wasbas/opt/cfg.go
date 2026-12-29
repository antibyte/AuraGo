package opt

import (
	"aurago/internal/wasbas/analysis"
	"aurago/internal/wasbas/ir"
)

// simplifyCFG folds branches whose edges are identical, threads empty jump blocks and constant
// branches on block params, merges a block into its only predecessor when that predecessor
// jumps to it, and (in Release) if-converts pure mini-diamonds into select. Every step removes
// a block or an edge, so the loop terminates.
func simplifyCFG(pc *passCtx, f *ir.Func) bool {
	n := len(f.Blocks)
	f.RemoveUnreachable()
	changed := len(f.Blocks) != n
	// RemoveUnreachable rebuilds Preds before each iteration, including the first.
	for foldSameEdges(f) || threadEmpty(f) || threadConstBranch(f) || mergeChain(f) || foldSelectDiamond(pc, f) {
		changed = true
		f.RemoveUnreachable()
	}
	return changed
}

// foldSelectDiamond turns pure, non-trapping 1-arm and 2-arm diamonds feeding 1-2 block params
// into branchless select in Release mode.
func foldSelectDiamond(pc *passCtx, f *ir.Func) bool {
	if pc == nil || !pc.o.Specialize {
		return false
	}
	var uses *analysis.UseTable
	changed := false
	okArm := func(b, arm *ir.Block) bool {
		return arm != b && len(arm.Preds) == 1 && len(arm.Params) == 0 && arm.Term.Kind == ir.TermJump
	}
	armVals := func(arm *ir.Block) (spec []*ir.Value, cost int, ok bool) {
		for _, v := range arm.Values {
			if v.Op == ir.OpStmtMark {
				continue
			}
			if v.Type.Kind == ir.KVoid || v.Type.Kind == ir.KTuple || !analysis.Speculable(v) {
				return nil, 0, false
			}
			spec = append(spec, v)
			if !isConst(v) {
				cost++
			}
		}
		return spec, cost, true
	}
	noEscape := func(arm *ir.Block, vals []*ir.Value) bool {
		for _, v := range vals {
			if uses == nil {
				uses = analysis.NewUseTable(f)
			}
			for _, u := range uses.Of(v) {
				if u.Block == arm {
					continue
				}
				return false
			}
		}
		return true
	}
	for _, b := range f.Blocks {
		if b.Term.Kind != ir.TermIf || len(b.Term.Succs) != 2 || b.Term.Cond == nil {
			continue
		}
		s0, s1 := b.Term.Succs[0], b.Term.Succs[1]
		if s0.To == s1.To {
			continue
		}
		var arm0, arm1, join *ir.Block
		var e0, e1 ir.Edge
		switch {
		case okArm(b, s0.To) && okArm(b, s1.To) && len(s0.Args) == 0 && len(s1.Args) == 0 && s0.To.Term.Succs[0].To == s1.To.Term.Succs[0].To:
			arm0, arm1 = s0.To, s1.To
			e0, e1 = arm0.Term.Succs[0], arm1.Term.Succs[0]
			join = e0.To
		case okArm(b, s0.To) && len(s0.Args) == 0 && s0.To.Term.Succs[0].To == s1.To:
			arm0 = s0.To
			e0, e1 = arm0.Term.Succs[0], s1
			join = e0.To
		case okArm(b, s1.To) && len(s1.Args) == 0 && s1.To.Term.Succs[0].To == s0.To:
			arm1 = s1.To
			e0, e1 = s0, arm1.Term.Succs[0]
			join = e1.To
		default:
			continue
		}
		if join == b || join == arm0 || join == arm1 || len(join.Params) == 0 || len(join.Params) > 2 {
			continue
		}
		if len(e0.Args) != len(join.Params) || len(e1.Args) != len(join.Params) {
			continue
		}
		badType := false
		for _, p := range join.Params {
			if p.Type.Kind == ir.KVoid || p.Type.Kind == ir.KTuple {
				badType = true
				break
			}
		}
		if badType {
			continue
		}
		var v0, v1 []*ir.Value
		c0, c1 := 0, 0
		ok := true
		if arm0 != nil {
			v0, c0, ok = armVals(arm0)
		}
		if ok && arm1 != nil {
			v1, c1, ok = armVals(arm1)
		}
		if !ok || c0+c1 > 3 {
			continue
		}
		if arm0 != nil && !noEscape(arm0, v0) {
			continue
		}
		if arm1 != nil && !noEscape(arm1, v1) {
			continue
		}
		for _, v := range v0 {
			v.Block = b
			b.Values = append(b.Values, v)
		}
		for _, v := range v1 {
			v.Block = b
			b.Values = append(b.Values, v)
		}
		cond := b.Term.Cond
		for cond.Op == ir.OpNeg && cond.Type.Kind == ir.KI32 {
			cond = cond.Args[0]
		}
		res := make([]*ir.Value, len(join.Params))
		for k, p := range join.Params {
			if e0.Args[k] == e1.Args[k] {
				res[k] = e0.Args[k]
			} else {
				res[k] = b.NewValue(ir.OpSelect, p.Type, cond, e0.Args[k], e1.Args[k])
			}
		}
		b.SetJump(join, res...)
		if arm0 != nil {
			arm0.Values = nil
			arm0.SetUnreachable()
		}
		if arm1 != nil {
			arm1.Values = nil
			arm1.SetUnreachable()
		}
		changed = true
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

// threadEmpty redirects every edge into empty jump-only blocks to their final target in one pass.
// The jump args dominate the empty block and therefore every predecessor's end.
func threadEmpty(f *ir.Func) bool {
	nb := f.NextBlockID()
	empty := make([]bool, nb)
	var emptyExtra map[*ir.Block]bool
	hasAny := false
	for _, b := range f.Blocks[1:] {
		if len(b.Params) != 0 || len(b.Values) != 0 || b.Term.Kind != ir.TermJump {
			continue
		}
		if b.Term.Succs[0].To == b {
			continue
		}
		if uint(b.ID) < uint(nb) {
			empty[b.ID] = true
		} else {
			if emptyExtra == nil {
				emptyExtra = map[*ir.Block]bool{}
			}
			emptyExtra[b] = true
		}
		hasAny = true
	}
	if !hasAny {
		return false
	}
	isEmpty := func(b *ir.Block) bool {
		if uint(b.ID) < uint(nb) {
			return empty[b.ID]
		}
		return emptyExtra != nil && emptyExtra[b]
	}
	resolve := func(b *ir.Block) (ir.Edge, bool) {
		if !isEmpty(b) {
			return ir.Edge{}, false
		}
		cur := b.Term.Succs[0]
		for steps := 0; steps < len(f.Blocks) && isEmpty(cur.To); steps++ {
			if cur.To == b {
				return ir.Edge{}, false
			}
			cur = cur.To.Term.Succs[0]
		}
		return cur, cur.To != b
	}
	changed := false
	for _, p := range f.Blocks {
		for i := range p.Term.Succs {
			e := &p.Term.Succs[i]
			if to, ok := resolve(e.To); ok {
				e.To, e.Args = to.To, append([]*ir.Value(nil), to.Args...)
				changed = true
			}
		}
	}
	return changed
}

// threadConstBranch redirects edges that pass an i32 constant for the condition param of an
// empty TermIf or TermSwitch block straight to the chosen successor. Loop headers are skipped
// so reducible loops stay reducible, and params used outside the block are skipped to keep SSA
// dominance intact.
func threadConstBranch(f *ir.Func) bool {
	var dom *ir.DomTree
	var uses *analysis.UseTable
	var stale []bool
	changed := false
	nb := f.NextBlockID()
	for _, b := range f.Blocks[1:] {
		if len(b.Values) != 0 || len(b.Params) == 0 || (b.Term.Kind != ir.TermIf && b.Term.Kind != ir.TermSwitch) {
			continue
		}
		if stale != nil && uint(b.ID) < uint(nb) && stale[b.ID] {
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
			uses = analysis.NewUseTable(f)
		}
		escaped := false
		for _, prm := range b.Params {
			for _, u := range uses.Of(prm) {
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
				if stale == nil {
					stale = make([]bool, nb)
				}
				if uint(target.To.ID) < uint(nb) {
					stale[target.To.ID] = true
				}
				changed = true
			}
		}
	}
	return changed
}

// mergeChain appends blocks to their only predecessor when that predecessor jumps to them,
// batching all merges and parameter replacements into a single pass.
func mergeChain(f *ir.Func) bool {
	entry := f.Entry()
	nb := f.NextBlockID()
	merged := make([]bool, nb)
	var mergedExtra map[*ir.Block]bool
	isMerged := func(b *ir.Block) bool {
		if uint(b.ID) < uint(nb) {
			return merged[b.ID]
		}
		return mergedExtra != nil && mergedExtra[b]
	}
	setMerged := func(b *ir.Block) {
		if uint(b.ID) < uint(nb) {
			merged[b.ID] = true
			return
		}
		if mergedExtra == nil {
			mergedExtra = map[*ir.Block]bool{}
		}
		mergedExtra[b] = true
	}
	var repl map[*ir.Value]*ir.Value
	resolve := func(v *ir.Value) *ir.Value {
		if repl == nil {
			return v
		}
		for {
			r, ok := repl[v]
			if !ok {
				return v
			}
			v = r
		}
	}
	changed := false
	for _, p := range f.Blocks {
		if isMerged(p) {
			continue
		}
		for p.Term.Kind == ir.TermJump {
			e := p.Term.Succs[0]
			b := e.To
			if b == p || b == entry || len(b.Preds) != 1 || isMerged(b) {
				break
			}
			if len(b.Params) > 0 && repl == nil {
				repl = map[*ir.Value]*ir.Value{}
			}
			for i, prm := range b.Params {
				repl[prm] = resolve(e.Args[i])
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
			setMerged(b)
			changed = true
		}
	}
	if len(repl) > 0 {
		mapOperands(f, resolve)
	}
	return changed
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
