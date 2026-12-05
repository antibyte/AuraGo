package opt

import "aurago/internal/wasbas/ir"

// hasEffect reports values that stay even when unused: checks, raise, statement marks,
// stores, calls and the L2 state ops. Loads and allocations are pure.
func hasEffect(v *ir.Value) bool {
	switch v.Op {
	case ir.OpCheckBounds, ir.OpCheckNull, ir.OpCheckDivZero, ir.OpCheckOverflow, ir.OpCheckF2I, ir.OpCheckNarrow,
		ir.OpRaise, ir.OpStmtMark, ir.OpGlobalSet, ir.OpCall, ir.OpCallHost,
		ir.OpStructSet, ir.OpDataSet, ir.OpDataCopy, ir.OpDataFill,
		ir.OpModeCheck, ir.OpModeSet, ir.OpFuelDec, ir.OpSaveFrame, ir.OpLoadFrame:
		return true
	}
	return false
}

// dce removes values and block params that no effect, branch condition or return depends on.
// A param is live only if used; then the matching argument of every incoming edge is live.
func dce(f *ir.Func) bool {
	in := incoming(f)
	entry := f.Entry()
	live := make(map[*ir.Value]bool)
	var work []*ir.Value
	mark := func(v *ir.Value) {
		if !live[v] {
			live[v] = true
			work = append(work, v)
		}
	}
	for _, p := range entry.Params {
		mark(p)
	}
	for _, b := range f.Blocks {
		for _, v := range b.Values {
			if hasEffect(v) {
				mark(v)
			}
		}
		if b.Term.Cond != nil {
			mark(b.Term.Cond)
		}
		for _, a := range b.Term.Args {
			mark(a)
		}
	}
	for len(work) > 0 {
		v := work[len(work)-1]
		work = work[:len(work)-1]
		for _, a := range v.Args {
			mark(a)
		}
		if v.Op == ir.OpParam && v.Block != entry {
			for _, e := range in[v.Block] {
				mark(e.Args[v.AuxInt])
			}
		}
	}
	changed := false
	for _, b := range f.Blocks {
		if filterValues(b, func(v *ir.Value) bool { return live[v] }) {
			changed = true
		}
		if b == entry {
			continue
		}
		for k := len(b.Params) - 1; k >= 0; k-- {
			if !live[b.Params[k]] {
				removeParam(b, k, in[b])
				changed = true
			}
		}
	}
	return changed
}
