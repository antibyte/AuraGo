package opt

import (
	"math"
	"slices"

	"aurago/internal/wasbas/ir"
)

// copyProp replaces every use of a copy with its source and drops the copies. Then it removes
// block params that receive one value (or equal constants) on every incoming edge.
func copyProp(f *ir.Func) bool {
	changed := false
	hasCopy := false
	for _, b := range f.Blocks {
		for _, v := range b.Values {
			if v.Op == ir.OpCopy {
				hasCopy = true
			}
		}
	}
	if hasCopy {
		mapOperands(f, func(v *ir.Value) *ir.Value {
			for v.Op == ir.OpCopy {
				v = v.Args[0]
			}
			return v
		})
		for _, b := range f.Blocks {
			filterValues(b, func(v *ir.Value) bool { return v.Op != ir.OpCopy })
		}
		changed = true
	}
	if trivialParams(f) {
		changed = true
	}
	return changed
}

// trivialParams removes params of non-entry blocks until none is trivial. A param is trivial
// when its incoming args (ignoring the param itself) are one value that strictly dominates
// the block, or equal constants, which are then re-created at the top of the block.
func trivialParams(f *ir.Func) bool {
	if !slices.ContainsFunc(f.Blocks[1:], func(b *ir.Block) bool { return len(b.Params) > 0 }) {
		return false
	}
	changed := false
	dom := f.Dominators()
	for again := true; again; {
		again = false
		in := incoming(f)
		for _, b := range f.Blocks[1:] {
			for k := len(b.Params) - 1; k >= 0; k-- {
				p := b.Params[k]
				w := sameArg(b, p, in[b], dom)
				if w == nil {
					continue
				}
				f.ReplaceUses(p, w)
				removeParam(b, k, in[b])
				again, changed = true, true
			}
		}
	}
	return changed
}

// sameArg returns the value that replaces p, or nil if p is not trivial.
func sameArg(b *ir.Block, p *ir.Value, in []*ir.Edge, dom *ir.DomTree) *ir.Value {
	var args []*ir.Value
	for _, e := range in {
		if a := e.Args[p.AuxInt]; a != p {
			args = append(args, a)
		}
	}
	if len(args) == 0 {
		return nil
	}
	w := args[0]
	same, consts := true, isConst(w)
	for _, a := range args[1:] {
		same = same && a == w
		consts = consts && isConst(a) && a.Op == w.Op && a.AuxInt == w.AuxInt && math.Float64bits(a.AuxF) == math.Float64bits(w.AuxF)
	}
	if same && w.Block != b && dom.Dominates(w.Block, b) {
		return w
	}
	if !consts {
		return nil
	}
	c := b.InsertValue(0, w.Op, w.Type)
	c.AuxInt, c.AuxF = w.AuxInt, w.AuxF
	return c
}
