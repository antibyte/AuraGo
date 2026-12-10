package opt

import (
	"aurago/internal/wasbas/analysis"
	"aurago/internal/wasbas/ir"
)

// Limits of full unrolling (P5 Part 0 section 5.8).
const (
	unrollMaxTrips  = 8
	unrollMaxValues = 40
)

// unroll fully unrolls innermost counted loops of at most 8 trips without calls: N+1 copies of
// the header and N copies of the other loop blocks in a straight line. The next fixpoint round
// folds the now constant induction variable.
func unroll(_ *passCtx, f *ir.Func) bool {
	changed := false
	tried := map[*ir.Block]bool{}
	for {
		fo := analysis.Loops(f)
		if fo.Irreducible {
			return changed
		}
		l := unrollPick(f, fo, tried)
		if l == nil {
			return changed
		}
		tried[l.Header] = true
		if unrollLoop(f, l) {
			changed = true
		}
	}
}

// unrollPick returns the first untried innermost loop that fits, inner loops first.
func unrollPick(f *ir.Func, fo *analysis.Forest, tried map[*ir.Block]bool) *analysis.Loop {
	for i := len(fo.Loops) - 1; i >= 0; i-- {
		l := fo.Loops[i]
		if len(l.Children) == 0 && !tried[l.Header] && unrollFits(f, l) {
			return l
		}
	}
	return nil
}

// unrollFits checks the conditions of section 5.8 and change request D5-1: one latch that jumps
// to the header, no call, at most 40 values, and Trip with 1 <= N <= 8 and Single.
func unrollFits(f *ir.Func, l *analysis.Loop) bool {
	if len(l.Latches) != 1 || l.Latches[0] == l.Header || l.Latches[0].Term.Kind != ir.TermJump {
		return false
	}
	n := 0
	for _, b := range l.Blocks {
		n += len(b.Values)
		for _, v := range b.Values {
			if v.Op == ir.OpCall || v.Op == ir.OpCallHost {
				return false
			}
		}
	}
	if n > unrollMaxValues {
		return false
	}
	c, ok := analysis.Trip(f, l)
	return ok && c.Single && c.N >= 1 && c.N <= unrollMaxTrips
}

// unrollCopy appends a copy of block b to f: its params, and its values with every field but the
// operands, recording the copies in vm.
func unrollCopy(f *ir.Func, b *ir.Block, vm map[*ir.Value]*ir.Value) *ir.Block {
	nb := f.NewBlock()
	for _, p := range b.Params {
		vm[p] = nb.AddParam(p.Type)
	}
	for _, v := range b.Values {
		x := nb.NewValue(v.Op, v.Type)
		x.AuxInt, x.AuxF, x.Func, x.Heap, x.Global, x.Sym = v.AuxInt, v.AuxF, v.Func, v.Heap, v.Global, v.Sym
		vm[v] = x
	}
	return nb
}

// unrollArgs fills the operands of nb, the copy of b, through get.
func unrollArgs(b, nb *ir.Block, get func(*ir.Value) *ir.Value) {
	for i, v := range b.Values {
		if len(v.Args) == 0 {
			continue
		}
		args := make([]*ir.Value, len(v.Args))
		for j, a := range v.Args {
			args[j] = get(a)
		}
		nb.Values[i].Args = args
	}
}

// unrollLoop simplifies l and unrolls it (section 5.8 mechanics). H_k for k < N jumps into body
// copy k, the latch copy k jumps to H_k+1, H_N takes the exit edge, the preheader jumps to H_0
// and the uses after the loop (header values only, since the header test is the only exit) move
// to H_N's copies. It reports whether the IR changed; a simplification alone counts.
func unrollLoop(f *ir.Func, l *analysis.Loop) bool {
	sh, changed := loopSimplify(f, l)
	if sh == nil {
		return changed
	}
	lp := sh.loop
	h := lp.Header
	c, ok := analysis.Trip(f, lp)
	if !ok || !c.Single || c.N < 1 || c.N > unrollMaxTrips || len(sh.exits) != 1 || len(lp.Latches) != 1 {
		return changed
	}
	body, exit := h.Term.Succs[0], h.Term.Succs[1]
	if !lp.Contains(body.To) {
		body, exit = exit, body
	}
	n := int(c.N)
	rest := lp.Blocks[1:]
	heads := make([]*ir.Block, n+1)
	maps := make([]map[*ir.Value]*ir.Value, n+1)
	copies := make([]map[*ir.Block]*ir.Block, n)
	for k := 0; k <= n; k++ {
		maps[k] = map[*ir.Value]*ir.Value{}
		heads[k] = unrollCopy(f, h, maps[k])
		if k == n {
			break
		}
		copies[k] = map[*ir.Block]*ir.Block{}
		for _, b := range rest {
			copies[k][b] = unrollCopy(f, b, maps[k])
		}
	}
	for k := 0; k <= n; k++ {
		vm := maps[k]
		get := func(v *ir.Value) *ir.Value {
			if x, ok := vm[v]; ok {
				return x
			}
			return v
		}
		args := func(vs []*ir.Value) []*ir.Value {
			res := make([]*ir.Value, len(vs))
			for i, a := range vs {
				res[i] = get(a)
			}
			return res
		}
		unrollArgs(h, heads[k], get)
		if k == n {
			setTerm(heads[k], ir.Terminator{Kind: ir.TermJump, Succs: []ir.Edge{{To: exit.To, Args: args(exit.Args)}}})
			break
		}
		setTerm(heads[k], ir.Terminator{Kind: ir.TermJump, Succs: []ir.Edge{{To: copies[k][body.To], Args: args(body.Args)}}})
		for _, b := range rest {
			nb := copies[k][b]
			unrollArgs(b, nb, get)
			t := ir.Terminator{Kind: b.Term.Kind, Cond: get(b.Term.Cond)}
			for _, e := range b.Term.Succs {
				to := copies[k][e.To]
				if e.To == h {
					to = heads[k+1]
				}
				t.Succs = append(t.Succs, ir.Edge{To: to, Args: args(e.Args)})
			}
			setTerm(nb, t)
		}
	}
	pre := sh.preheader
	pre.SetJump(heads[0], pre.Term.Succs[0].Args...)
	f.RemoveUnreachable()
	last := maps[n]
	mapOperands(f, func(v *ir.Value) *ir.Value {
		if x, ok := last[v]; ok {
			return x
		}
		return v
	})
	return true
}
