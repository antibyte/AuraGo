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

// deadAllocStores finds private, non-escaping OpStructNew and constant-size OpDataNew allocations
// whose only uses are safe stores (OpStructSet, in-bounds OpDataSet, or in-bounds OpDataFill),
// returning those stores so dce drops both the stores and the allocations.
func deadAllocStores(f *ir.Func) map[*ir.Value]bool {
	var cands []*ir.Value
	isCand := map[*ir.Value]bool{}
	for _, b := range f.Blocks {
		for _, v := range b.Values {
			switch v.Op {
			case ir.OpStructNew:
				cands = append(cands, v)
				isCand[v] = true
			case ir.OpDataNew:
				if len(v.Args) >= 1 && v.Args[0].Op == ir.OpConstI32 && v.Args[0].AuxInt >= 0 {
					cands = append(cands, v)
					isCand[v] = true
				}
			}
		}
	}
	if len(cands) == 0 {
		return nil
	}
	// Map each value to the index in its block for local OpCheckBounds verification.
	checkBefore := func(store *ir.Value, idx, size *ir.Value) bool {
		b := store.Block
		for _, v := range b.Values {
			if v == store {
				return false
			}
			if v.Op == ir.OpCheckBounds && len(v.Args) >= 2 && v.Args[0] == idx {
				if v.Args[1] == size || (v.Args[1].Op == ir.OpConstI32 && size.Op == ir.OpConstI32 && v.Args[1].AuxInt == size.AuxInt) {
					return true
				}
			}
		}
		return false
	}
	safeStore := func(v, alloc *ir.Value) bool {
		if len(v.Args) < 1 || v.Args[0] != alloc {
			return false
		}
		switch v.Op {
		case ir.OpStructSet:
			return alloc.Op == ir.OpStructNew
		case ir.OpDataSet:
			if alloc.Op != ir.OpDataNew || len(v.Args) < 3 {
				return false
			}
			n := alloc.Args[0].AuxInt
			if v.Args[1].Op == ir.OpConstI32 {
				idx := v.Args[1].AuxInt
				return idx >= 0 && idx < n
			}
			return checkBefore(v, v.Args[1], alloc.Args[0])
		case ir.OpDataFill:
			if alloc.Op != ir.OpDataNew || len(v.Args) < 4 {
				return false
			}
			n := alloc.Args[0].AuxInt
			if v.Args[1].Op == ir.OpConstI32 && v.Args[3].Op == ir.OpConstI32 {
				off, cnt := v.Args[1].AuxInt, v.Args[3].AuxInt
				return off >= 0 && cnt >= 0 && off+cnt <= n
			}
		}
		return false
	}
	var deadStore map[*ir.Value]bool
	deadAlloc := map[*ir.Value]bool{}
	for iter := 0; iter < 4; iter++ {
		escaped := map[*ir.Value]bool{}
		stores := map[*ir.Value][]*ir.Value{}
		for _, b := range f.Blocks {
			for _, v := range b.Values {
				if deadStore != nil && deadStore[v] {
					continue
				}
				for j, a := range v.Args {
					if !isCand[a] || deadAlloc[a] {
						continue
					}
					if j == 0 && safeStore(v, a) {
						stores[a] = append(stores[a], v)
						continue
					}
					escaped[a] = true
				}
			}
			if b.Term.Cond != nil && isCand[b.Term.Cond] {
				escaped[b.Term.Cond] = true
			}
			for _, a := range b.Term.Args {
				if isCand[a] {
					escaped[a] = true
				}
			}
			for _, e := range b.Term.Succs {
				for _, a := range e.Args {
					if isCand[a] {
						escaped[a] = true
					}
				}
			}
		}
		progressed := false
		for _, c := range cands {
			if deadAlloc[c] || escaped[c] {
				continue
			}
			deadAlloc[c] = true
			progressed = true
			for _, st := range stores[c] {
				if deadStore == nil {
					deadStore = map[*ir.Value]bool{}
				}
				deadStore[st] = true
			}
		}
		if !progressed {
			break
		}
	}
	return deadStore
}

// dce removes values and block params that no effect, branch condition or return depends on.
// A param is live only if used; then the matching argument of every incoming edge is live.
func dce(f *ir.Func) bool {
	in := incomingTable(f)
	deadStore := deadAllocStores(f)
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
			if hasEffect(v) && (deadStore == nil || !deadStore[v]) {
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
