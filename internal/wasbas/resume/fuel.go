package resume

import (
	"aurago/internal/wasbas/analysis"
	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/ir"
)

// fuelWeight is the fuel cost of one back-edge or one recursive entry.
const fuelWeight = 1

// edgeRef names successor i of block b.
type edgeRef struct {
	b *ir.Block
	i int
}

// fuelled reports whether f gets fuel checks (never rtlib or generated code).
func fuelled(f *ir.Func) bool {
	return f.Kind == ir.FuncUser || f.Kind == ir.FuncMain
}

// backEdges lists every edge whose target is on the DFS stack when the edge
// is explored. Every cycle, reducible or not, contains at least one of them.
func backEdges(f *ir.Func) []edgeRef {
	if len(f.Blocks) == 0 {
		return nil
	}
	type frame struct {
		b *ir.Block
		i int
	}
	state := map[*ir.Block]int{f.Entry(): 1}
	stack := []frame{{f.Entry(), 0}}
	var out []edgeRef
	for len(stack) > 0 {
		top := &stack[len(stack)-1]
		if top.i < len(top.b.Term.Succs) {
			b, i := top.b, top.i
			top.i++
			s := b.Term.Succs[i].To
			switch state[s] {
			case 0:
				state[s] = 1
				stack = append(stack, frame{s, 0})
			case 1:
				out = append(out, edgeRef{b, i})
			}
			continue
		}
		state[top.b] = 2
		stack = stack[:len(stack)-1]
	}
	return out
}

// fuelCheck fills the empty block c with "fuel.dec; if then slow else to(args)".
// The slow block calls wb.slice and then continues at to(args).
func fuelCheck(m *ir.Module, c *ir.Block, to *ir.Block, args []*ir.Value) {
	fuelCheckWeight(m, c, to, args, fuelWeight)
}

// fuelCheckWeight is fuelCheck with the fuel weight w > 0: the check pays for w units of work.
func fuelCheckWeight(m *ir.Module, c *ir.Block, to *ir.Block, args []*ir.Value, w int64) {
	dec := c.NewValue(ir.OpFuelDec, ir.I32)
	dec.AuxInt = w
	slow := c.Func.NewBlock()
	h := host.Use(m, "wb.slice")
	sl := slow.NewValue(ir.OpCallHost, ir.Void)
	sl.AuxInt = int64(h.Index)
	sl.Sym = h.FullName()
	slow.SetJump(to, args...)
	c.SetIf(dec, ir.Edge{To: slow}, ir.Edge{To: to, Args: args})
}

// insertBackEdgeFuel splits every back-edge with a fuel check and returns how many it split.
func insertBackEdgeFuel(m *ir.Module, f *ir.Func) int {
	return len(backEdgeFuel(m, f))
}

// backEdgeFuel splits every back-edge with a fuel check and returns the check blocks in edge order.
func backEdgeFuel(m *ir.Module, f *ir.Func) []*ir.Block {
	edges := backEdges(f)
	checks := make([]*ir.Block, 0, len(edges))
	for _, e := range edges {
		old := e.b.Term.Succs[e.i]
		c := f.NewBlock()
		fuelCheck(m, c, old.To, old.Args)
		e.b.Term.Succs[e.i] = ir.Edge{To: c}
		checks = append(checks, c)
	}
	f.ComputePreds()
	return checks
}

// insertEntryFuel puts a fuel check at the entry: the entry keeps its params,
// its values and terminator move to a new body block.
func insertEntryFuel(m *ir.Module, f *ir.Func) {
	entry := f.Entry()
	body := f.NewBlock()
	body.Values = entry.Values
	for _, v := range body.Values {
		v.Block = body
	}
	entry.Values = nil
	body.Term = entry.Term
	entry.Term = ir.Terminator{}
	fuelCheck(m, entry, body, nil)
	f.ComputePreds()
}

// fuelThinMax is the largest trip count of a thin loop (P5 Part 0 §6.2).
const fuelThinMax = 256

// insertLoopFuel places the loop fuel checks of a fuelled function and returns how many it
// placed. Without thin, in an irreducible function, or when no loop is thin, it is
// insertBackEdgeFuel. Otherwise (P5 Part 0 §6.2, P5-14):
//   - a thin loop is an innermost loop without OpCall or OpCallHost whose trip count T is known,
//     1 <= T <= fuelThinMax; its back edges get no check;
//   - every other DFS back edge, into header h, gets a check of weight 1 plus the T of every thin
//     loop whose parent has header h;
//   - every exit edge of a thin loop without a parent gets a check of weight T.
//
// Invariant: every cycle that does not lie inside one thin loop has a checked back edge. In a
// reducible function the header that dominates a cycle closes it with a DFS back edge, and the
// cycle lies in the loop of that header; such an edge goes unchecked only when that loop is thin.
// An exit edge of a loop without a parent is never a back edge, so no edge is split twice.
// Loops, Trip and the back edges are computed before any block changes.
func insertLoopFuel(m *ir.Module, f *ir.Func, thin bool) int {
	back, exits := loopFuel(m, f, thin)
	return len(back) + exits
}

// loopFuel is insertLoopFuel that returns the check blocks it put on back edges, in the order it
// made them, and the number of thin-loop exit checks. H2 (wrap.go) wraps the headers of the
// back-edge checks.
func loopFuel(m *ir.Module, f *ir.Func, thin bool) ([]*ir.Block, int) {
	if !thin || len(f.Blocks) == 0 {
		return backEdgeFuel(m, f), 0
	}
	fo := analysis.Loops(f)
	if fo.Irreducible {
		return backEdgeFuel(m, f), 0
	}
	thinHeader := map[*ir.Block]bool{}
	extra := map[*ir.Block]int64{}
	var exits []edgeRef
	var exitTrips []int64
	for _, l := range fo.Loops {
		t, ok := fuelThinTrips(f, l)
		if !ok {
			continue
		}
		thinHeader[l.Header] = true
		if l.Parent != nil {
			extra[l.Parent.Header] += t
			continue
		}
		for _, e := range l.Exits {
			exits = append(exits, edgeRef{b: e.From, i: e.Succ})
			exitTrips = append(exitTrips, t)
		}
	}
	if len(thinHeader) == 0 {
		return backEdgeFuel(m, f), 0
	}
	var back []*ir.Block
	for _, e := range backEdges(f) {
		h := e.b.Term.Succs[e.i].To
		if thinHeader[h] {
			continue
		}
		back = append(back, fuelSplit(m, f, e, fuelWeight+extra[h]))
	}
	for i, e := range exits {
		fuelSplit(m, f, e, exitTrips[i])
	}
	f.ComputePreds()
	return back, len(exits)
}

// fuelThinTrips returns the trip count T of l when l is thin: it has no inner loop, no OpCall or
// OpCallHost, and analysis.Trip knows 1 <= T <= fuelThinMax.
func fuelThinTrips(f *ir.Func, l *analysis.Loop) (int64, bool) {
	if len(l.Children) > 0 {
		return 0, false
	}
	for _, b := range l.Blocks {
		for _, v := range b.Values {
			if v.Op == ir.OpCall || v.Op == ir.OpCallHost {
				return 0, false
			}
		}
	}
	c, ok := analysis.Trip(f, l)
	if !ok || c.N < 1 || c.N > fuelThinMax {
		return 0, false
	}
	return c.N, true
}

// fuelSplit splits edge e with a fuel check of weight w and returns the check block.
func fuelSplit(m *ir.Module, f *ir.Func, e edgeRef, w int64) *ir.Block {
	old := e.b.Term.Succs[e.i]
	c := f.NewBlock()
	fuelCheckWeight(m, c, old.To, old.Args, w)
	e.b.Term.Succs[e.i] = ir.Edge{To: c}
	return c
}
