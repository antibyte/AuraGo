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
	in := incomingTable(f)
	entry := f.Entry()
	nv := f.NextValueID()
	live := make([]bool, nv)
	var liveExtra map[*ir.Value]bool
	isLive := func(v *ir.Value) bool {
		if uint(v.ID) < uint(nv) {
			return live[v.ID]
		}
		return liveExtra != nil && liveExtra[v]
	}
	var work []*ir.Value
	mark := func(v *ir.Value) {
		if uint(v.ID) < uint(nv) {
			if live[v.ID] {
				return
			}
			live[v.ID] = true
		} else {
			if liveExtra != nil && liveExtra[v] {
				return
			}
			if liveExtra == nil {
				liveExtra = map[*ir.Value]bool{}
			}
			liveExtra[v] = true
		}
		work = append(work, v)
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
			for _, e := range in.of(v.Block) {
				mark(e.Args[v.AuxInt])
			}
		}
	}
	changed := false
	for _, b := range f.Blocks {
		if filterValues(b, isLive) {
			changed = true
		}
		if b == entry {
			continue
		}
		for k := len(b.Params) - 1; k >= 0; k-- {
			if !isLive(b.Params[k]) {
				removeParam(b, k, in.of(b))
				changed = true
			}
		}
	}
	return changed
}
