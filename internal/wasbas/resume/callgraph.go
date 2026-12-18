// Package resume lowers L1 (or L0 for the Debug profile) to L2: may-suspend
// analysis over the call graph, fuel insertion, frame layout and the
// unwind/rewind rewrite of Part 0 section 5.4.
package resume

import "aurago/internal/wasbas/ir"

// callGraph is the direct call graph of a module. WasBas emits no indirect calls: virtual
// and interface calls (P4a) go through the generated $virt_/$iface_ dispatchers, and
// closure calls through $call_<k>; their switch cases make direct calls, so this graph is
// complete and may-suspend flows through the dispatchers.
// Function numbers are positions in m.Funcs (equal to Func.Index after renumber).
// sccs lists the strongly connected components callees-first (Tarjan order).
type callGraph struct {
	callees [][]int
	sccOf   []int
	sccs    [][]int
	selfRec []bool
}

// renumber makes Func.Index equal to the position in m.Funcs.
func renumber(m *ir.Module) {
	for i, f := range m.Funcs {
		f.Index = i
	}
}

// pruneUnreachable removes every function that m.Entry, m.QBFlush and m.ParRoot() cannot
// reach through direct calls and renumbers the rest.
func pruneUnreachable(m *ir.Module) {
	renumber(m)
	reach := make([]bool, len(m.Funcs))
	var work []*ir.Func
	mark := func(f *ir.Func) {
		if f != nil && !reach[f.Index] {
			reach[f.Index] = true
			work = append(work, f)
		}
	}
	mark(m.Entry)
	mark(m.QBFlush)   // the wb_qb_flush export is a root too (P4c)
	mark(m.ParRoot()) // so is $par_root, behind wb_par_worker and wb_par_resume
	for len(work) > 0 {
		f := work[len(work)-1]
		work = work[:len(work)-1]
		for _, b := range f.Blocks {
			for _, v := range b.Values {
				if v.Op == ir.OpCall {
					mark(v.Func)
				}
			}
		}
	}
	var kept []*ir.Func
	for _, f := range m.Funcs {
		if reach[f.Index] {
			kept = append(kept, f)
		}
	}
	m.Funcs = kept
	renumber(m)
}

func buildCallGraph(m *ir.Module) *callGraph {
	renumber(m)
	n := len(m.Funcs)
	g := &callGraph{callees: make([][]int, n), sccOf: make([]int, n), selfRec: make([]bool, n)}
	for _, f := range m.Funcs {
		seen := map[int]bool{}
		for _, b := range f.Blocks {
			for _, v := range b.Values {
				if v.Op != ir.OpCall || v.Func == nil {
					continue
				}
				t := v.Func.Index
				if t == f.Index {
					g.selfRec[f.Index] = true
				}
				if !seen[t] {
					seen[t] = true
					g.callees[f.Index] = append(g.callees[f.Index], t)
				}
			}
		}
	}
	g.tarjan(n)
	return g
}

func (g *callGraph) tarjan(n int) {
	index := make([]int, n)
	low := make([]int, n)
	onStack := make([]bool, n)
	for i := range index {
		index[i] = -1
	}
	var stack []int
	next := 0
	var visit func(v int)
	visit = func(v int) {
		index[v] = next
		low[v] = next
		next++
		stack = append(stack, v)
		onStack[v] = true
		for _, w := range g.callees[v] {
			if index[w] < 0 {
				visit(w)
				low[v] = min(low[v], low[w])
			} else if onStack[w] {
				low[v] = min(low[v], index[w])
			}
		}
		if low[v] != index[v] {
			return
		}
		var comp []int
		for {
			w := stack[len(stack)-1]
			stack = stack[:len(stack)-1]
			onStack[w] = false
			g.sccOf[w] = len(g.sccs)
			comp = append(comp, w)
			if w == v {
				break
			}
		}
		g.sccs = append(g.sccs, comp)
	}
	for v := 0; v < n; v++ {
		if index[v] < 0 {
			visit(v)
		}
	}
}

// recursive reports whether function f can call itself, directly or through its SCC.
func (g *callGraph) recursive(f int) bool {
	return g.selfRec[f] || len(g.sccs[g.sccOf[f]]) > 1
}

// isSuspendingHost reports whether v is a call of a suspending host import.
func isSuspendingHost(m *ir.Module, v *ir.Value) bool {
	if v.Op != ir.OpCallHost || v.AuxInt < 0 || int(v.AuxInt) >= len(m.Hosts) {
		return false
	}
	return m.Hosts[v.AuxInt].Suspends
}

// directSuspends reports whether f contains a suspending host call.
func directSuspends(m *ir.Module, f *ir.Func) bool {
	for _, b := range f.Blocks {
		for _, v := range b.Values {
			if isSuspendingHost(m, v) {
				return true
			}
		}
	}
	return false
}

// maySuspend computes, per function, whether it can reach a suspend source
// (spec section 5.1). SCCs come callees-first, so each callee outside the
// current SCC is already final.
func maySuspend(m *ir.Module, g *callGraph) []bool {
	ms := make([]bool, len(m.Funcs))
	for _, comp := range g.sccs {
		flag := false
		for _, f := range comp {
			if directSuspends(m, m.Funcs[f]) {
				flag = true
			}
			for _, c := range g.callees[f] {
				if ms[c] {
					flag = true
				}
			}
		}
		for _, f := range comp {
			ms[f] = flag
		}
	}
	return ms
}
