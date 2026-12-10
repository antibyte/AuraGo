package analysis

import "aurago/internal/wasbas/ir"

// CallGraph is the direct call graph of a module (OpCall only; WasBas emits no indirect calls).
type CallGraph struct {
	SCCs      [][]*ir.Func      // strongly connected components, callees first (Tarjan)
	Recursive map[*ir.Func]bool // in an SCC with two or more members, or calls itself
	Sites     map[*ir.Func]int  // number of OpCall values in the module that target the function

	// posOf is the position of every function in m.Funcs; edges lists the distinct callee
	// positions of every function, in call order.
	posOf map[*ir.Func]int
	edges [][]int
}

// Calls builds the call graph of m. It never renumbers functions.
func Calls(m *ir.Module) *CallGraph {
	n := len(m.Funcs)
	g := &CallGraph{Recursive: map[*ir.Func]bool{}, Sites: map[*ir.Func]int{}, posOf: make(map[*ir.Func]int, n), edges: make([][]int, n)}
	for i, f := range m.Funcs {
		g.posOf[f] = i
	}
	stamp := make([]int, n) // stamp[t] == i+1 once t is a callee of function i
	for i, f := range m.Funcs {
		for _, b := range f.Blocks {
			for _, v := range b.Values {
				if v.Op != ir.OpCall || v.Func == nil {
					continue
				}
				g.Sites[v.Func]++
				t, ok := g.posOf[v.Func]
				if !ok {
					continue
				}
				if t == i {
					g.Recursive[f] = true
				}
				if stamp[t] != i+1 {
					stamp[t] = i + 1
					g.edges[i] = append(g.edges[i], t)
				}
			}
		}
	}
	g.tarjan(m.Funcs)
	return g
}

// tarjan fills SCCs, callees first, and marks the members of SCCs with two or more functions.
func (g *CallGraph) tarjan(funcs []*ir.Func) {
	n := len(funcs)
	index, low, onStack := make([]int, n), make([]int, n), make([]bool, n)
	for i := range index {
		index[i] = -1
	}
	var stack []int
	next := 0
	var visit func(v int)
	visit = func(v int) {
		index[v], low[v] = next, next
		next++
		stack = append(stack, v)
		onStack[v] = true
		for _, w := range g.edges[v] {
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
		var comp []*ir.Func
		for {
			w := stack[len(stack)-1]
			stack = stack[:len(stack)-1]
			onStack[w] = false
			comp = append(comp, funcs[w])
			if w == v {
				break
			}
		}
		if len(comp) > 1 {
			for _, f := range comp {
				g.Recursive[f] = true
			}
		}
		g.SCCs = append(g.SCCs, comp)
	}
	for v := 0; v < n; v++ {
		if index[v] < 0 {
			visit(v)
		}
	}
}
