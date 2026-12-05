package resume

import (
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
	dec := c.NewValue(ir.OpFuelDec, ir.I32)
	dec.AuxInt = fuelWeight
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
	edges := backEdges(f)
	for _, e := range edges {
		old := e.b.Term.Succs[e.i]
		c := f.NewBlock()
		fuelCheck(m, c, old.To, old.Args)
		e.b.Term.Succs[e.i] = ir.Edge{To: c}
	}
	f.ComputePreds()
	return len(edges)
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
