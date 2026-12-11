package resume

import "aurago/internal/wasbas/ir"

// rematerializable reports whether v is a constant that H1 copies instead of keeping it live:
// every OpConst* except OpConstStr, which allocates.
func rematerializable(v *ir.Value) bool {
	switch v.Op {
	case ir.OpConstI32, ir.OpConstI64, ir.OpConstF32, ir.OpConstF64, ir.OpConstNull:
		return true
	}
	return false
}

// cloneConst appends a copy of the constant c to b.
func cloneConst(b *ir.Block, c *ir.Value) *ir.Value {
	v := b.NewValue(c.Op, c.Type)
	v.AuxInt = c.AuxInt
	v.AuxF = c.AuxF
	v.Heap = c.Heap
	return v
}

// rematConsts is H1 of P5b Part 0 17.6, run by rewriteFunc with Loops on before liveness. A use
// of a constant in another block, or after a resume point (a value in calls) of the constant's
// own block, reads a fresh copy made right before it; a terminator use reads one made at the end
// of its block. One copy serves the later uses of its block until the next resume point.
// Constants that lose all their uses are removed. Afterwards no constant is live across a block
// edge or a resume point, so none gets a frame slot or a repair phi.
func rematConsts(f *ir.Func, calls map[*ir.Value]bool) {
	moved := map[*ir.Value]bool{}
	for _, b := range f.Blocks {
		old := b.Values
		b.Values = make([]*ir.Value, 0, len(old))
		seen := 0
		at := map[*ir.Value]int{}
		copies := map[*ir.Value]*ir.Value{}
		fresh := func(a *ir.Value) *ir.Value {
			if !rematerializable(a) || (a.Block == b && at[a] == seen) {
				return a
			}
			if c := copies[a]; c != nil && at[c] == seen {
				return c
			}
			moved[a] = true
			c := cloneConst(b, a)
			at[c] = seen
			copies[a] = c
			return c
		}
		for _, v := range old {
			for i, a := range v.Args {
				v.Args[i] = fresh(a)
			}
			b.Values = append(b.Values, v)
			at[v] = seen
			if calls[v] {
				seen++
			}
		}
		if b.Term.Cond != nil {
			b.Term.Cond = fresh(b.Term.Cond)
		}
		for i, a := range b.Term.Args {
			b.Term.Args[i] = fresh(a)
		}
		for _, e := range b.Term.Succs {
			for i, a := range e.Args {
				e.Args[i] = fresh(a)
			}
		}
	}
	if len(moved) == 0 {
		return
	}
	used := map[*ir.Value]bool{}
	for _, b := range f.Blocks {
		for _, v := range b.Values {
			for _, a := range v.Args {
				used[a] = true
			}
		}
		if b.Term.Cond != nil {
			used[b.Term.Cond] = true
		}
		for _, a := range b.Term.Args {
			used[a] = true
		}
		for _, e := range b.Term.Succs {
			for _, a := range e.Args {
				used[a] = true
			}
		}
	}
	for _, b := range f.Blocks {
		kept := b.Values[:0]
		for _, v := range b.Values {
			if !moved[v] || used[v] {
				kept = append(kept, v)
			}
		}
		b.Values = kept
	}
}
