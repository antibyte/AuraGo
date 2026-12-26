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
	in := incomingTable(f)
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
	for again := true; again; {
		again = false
		for _, b := range f.Blocks[1:] {
			edges := in.of(b)
			for k := len(b.Params) - 1; k >= 0; k-- {
				p := b.Params[k]
				w := sameArg(b, p, edges, dom, resolve)
				if w == nil {
					continue
				}
				if repl == nil {
					repl = map[*ir.Value]*ir.Value{}
				}
				repl[p] = w
				removeParam(b, k, edges)
				again, changed = true, true
			}
		}
	}
	if len(repl) > 0 {
		mapOperands(f, resolve)
	}
	return changed
}

// sameArg returns the value that replaces p, or nil if p is not trivial.
func sameArg(b *ir.Block, p *ir.Value, in []*ir.Edge, dom *ir.DomTree, resolve func(*ir.Value) *ir.Value) *ir.Value {
	var w *ir.Value
	same, consts := true, false
	seen := 0
	for _, e := range in {
		a := resolve(e.Args[p.AuxInt])
		if a == p {
			continue
		}
		if seen == 0 {
			w = a
			consts = isConst(w)
		} else {
			same = same && a == w
			consts = consts && isConst(a) && a.Op == w.Op && a.AuxInt == w.AuxInt && math.Float64bits(a.AuxF) == math.Float64bits(w.AuxF)
		}
		seen++
	}
	if seen == 0 {
		return nil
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
