package opt

import (
	"aurago/internal/wasbas/analysis"
	"aurago/internal/wasbas/ir"
)

// licm hoists loop-invariant values into a loop preheader (Part 0 §5.4 with change request
// C4-1). Loops go innermost first, and the forest is recomputed after each loop that changed.
// A loop is simplified only when it has a value to hoist (lazy simplification, P5-21).
func licm(pc *passCtx, f *ir.Func) bool {
	fo := analysis.Loops(f)
	if fo.Irreducible || len(fo.Loops) == 0 {
		return false
	}
	heads := make([]*ir.Block, 0, len(fo.Loops))
	for i := len(fo.Loops) - 1; i >= 0; i-- {
		heads = append(heads, fo.Loops[i].Header)
	}
	ls := &licmState{pc: pc, f: f}
	changed := false
	for _, h := range heads {
		l := licmLoop(fo, h)
		if l == nil {
			continue
		}
		vals := ls.collect(fo, l)
		if len(vals) == 0 {
			continue
		}
		s, _ := loopSimplify(f, l)
		licmMove(s.preheader, vals)
		fo = s.forest
		changed = true
	}
	return changed
}

// licmLoop returns the loop of fo whose header is h.
func licmLoop(fo *analysis.Forest, h *ir.Block) *analysis.Loop {
	for _, l := range fo.Loops {
		if l.Header == h {
			return l
		}
	}
	return nil
}

// licmState is one run of licm over one function; nn caches analysis.NonNull(f, catchable).
type licmState struct {
	pc *passCtx
	f  *ir.Func
	nn map[*ir.Value]bool
}

// collect returns the values of l to hoist, in their original dominance order (l.Blocks is the
// header, then reverse postorder). A value is invariant when its operands are defined outside l
// or are invariant, and it is (a) speculable and not a test op, (b) a GlobalGet of a global no
// loop value writes, or (c) a StructGet or DataLen of a ref known non-null before the loop whose
// class no loop value writes. Invariant constants move only as operands of a moved value.
func (ls *licmState) collect(fo *analysis.Forest, l *analysis.Loop) []*ir.Value {
	var eff *analysis.Effects
	for _, b := range l.Blocks {
		for _, v := range b.Values {
			if v.Op == ir.OpGlobalGet || v.Op == ir.OpStructGet || v.Op == ir.OpDataLen {
				eff = ls.pc.effects()
			}
		}
	}
	var writers []*ir.Value
	if eff != nil {
		all := analysis.Class{Kind: analysis.ClassAny}
		for _, b := range l.Blocks {
			for _, v := range b.Values {
				if eff.Writes(v, all) {
					writers = append(writers, v)
				}
			}
		}
	}
	inv := map[*ir.Value]bool{}
	var hoist []*ir.Value
	for _, b := range l.Blocks {
		for _, v := range b.Values {
			if !licmOperands(l, inv, v) {
				continue
			}
			switch v.Op {
			case ir.OpGlobalGet:
				if licmWritten(eff, writers, eff.Read(v)) {
					continue
				}
			case ir.OpStructGet, ir.OpDataLen:
				if !ls.nonNull(fo, l, v.Args[0]) || licmWritten(eff, writers, eff.Read(v)) {
					continue
				}
			default:
				if _, test := ir.CheckOf(v.Op); test || !analysis.Speculable(v) {
					continue
				}
			}
			inv[v] = true
			if !licmConst(v) {
				hoist = append(hoist, v)
			}
		}
	}
	if len(hoist) == 0 {
		return nil
	}
	move := map[*ir.Value]bool{}
	for _, v := range hoist {
		move[v] = true
		for _, a := range v.Args {
			if licmConst(a) && l.Contains(a.Block) {
				move[a] = true
			}
		}
	}
	var out []*ir.Value
	for _, b := range l.Blocks {
		for _, v := range b.Values {
			if move[v] {
				out = append(out, v)
			}
		}
	}
	return out
}

// nonNull reports that r is not null on entry to l: analysis.NonNull, a CheckNull r in a block
// that strictly dominates the header, or a dominator whose only way in is the false edge of an
// If (TestNull r).
func (ls *licmState) nonNull(fo *analysis.Forest, l *analysis.Loop, r *ir.Value) bool {
	if ls.nn == nil {
		ls.nn = analysis.NonNull(ls.f, sbCatchable(ls.pc.m), ls.pc.o.HoistParams)
	}
	if ls.nn[r] {
		return true
	}
	for d := fo.Dom.Idom(l.Header); d != nil; d = fo.Dom.Idom(d) {
		for _, v := range d.Values {
			if v.Op == ir.OpCheckNull && v.Args[0] == r {
				return true
			}
		}
		if len(d.Preds) == 1 {
			t := d.Preds[0].Term
			if t.Kind == ir.TermIf && t.Succs[1].To == d && t.Succs[0].To != d && t.Cond != nil && t.Cond.Op == ir.OpTestNull && t.Cond.Args[0] == r {
				return true
			}
		}
	}
	return false
}

// licmOperands reports whether every operand of v is defined outside l or is invariant.
func licmOperands(l *analysis.Loop, inv map[*ir.Value]bool, v *ir.Value) bool {
	for _, a := range v.Args {
		if l.Contains(a.Block) && !inv[a] {
			return false
		}
	}
	return true
}

// licmWritten reports whether a loop value may write memory class c.
func licmWritten(eff *analysis.Effects, writers []*ir.Value, c analysis.Class) bool {
	for _, w := range writers {
		if eff.Writes(w, c) {
			return true
		}
	}
	return false
}

// licmConst reports a constant that is not a string.
func licmConst(v *ir.Value) bool {
	return isConst(v) || v.Op == ir.OpConstNull
}

// licmMove moves vals, in order, to the end of the preheader, before its jump.
func licmMove(ph *ir.Block, vals []*ir.Value) {
	moved := make(map[*ir.Value]bool, len(vals))
	seen := map[*ir.Block]bool{}
	var from []*ir.Block
	for _, v := range vals {
		moved[v] = true
		if !seen[v.Block] {
			seen[v.Block] = true
			from = append(from, v.Block)
		}
	}
	for _, b := range from {
		filterValues(b, func(v *ir.Value) bool { return !moved[v] })
	}
	for _, v := range vals {
		v.Block = ph
	}
	ph.Values = append(ph.Values, vals...)
}
