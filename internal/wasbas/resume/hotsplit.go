package resume

import (
	"aurago/internal/wasbas/analysis"
	"aurago/internal/wasbas/ir"
)

// hotSplitMax is the largest body, in values before the resume rewrite, of a function that is
// split into a hot and a resume function.
const hotSplitMax = 200

// hotSplitCandidates lists the functions that get a separate resume function: user functions
// that are directly or mutually recursive, have no loop and a small body. Call it before the
// rewrite, while the body is still the plain L1 body with its fuel checks.
func hotSplitCandidates(m *ir.Module, g *callGraph) map[*ir.Func]bool {
	out := map[*ir.Func]bool{}
	for _, f := range m.Funcs {
		if f.Kind != ir.FuncUser || f == m.Entry || f == m.QBFlush || f == m.ParRoot() || !g.recursive(f.Index) {
			continue
		}
		size := 0
		for _, b := range f.Blocks {
			size += len(b.Values)
		}
		if size <= hotSplitMax && len(analysis.Loops(f).Loops) == 0 {
			out[f] = true
		}
	}
	return out
}

// hotSplit takes the rewritten function f apart. A resume function with f's name, signature,
// frame type and state numbers gets the complete L2 body, including the rewind dispatch. In f the
// rewind entry becomes a call of that function, and the dispatch and the state blocks go, so the
// code a call runs through when nothing suspends is small. Calls in the body of either stay calls of
// f; retargetRewind then sends the calls of the state blocks to the resume functions. A state
// block that is left behind as an empty stub keeps the verifier's rule of one block per state.
func hotSplit(m *ir.Module, f *ir.Func) *ir.Func {
	g := cloneFunc(m, f)
	entry := f.Blocks[0]
	call := ir.Edge{To: f.NewBlock()}
	r := call.To
	args := make([]*ir.Value, len(entry.Params))
	copy(args, entry.Params)
	c := r.NewValue(ir.OpCall, callType(f), args...)
	c.Func = g
	res := []*ir.Value{}
	switch {
	case c.Type.Kind == ir.KTuple:
		for i, t := range c.Type.Elems {
			e := r.NewValue(ir.OpExtract, t, c)
			e.AuxInt = int64(i)
			res = append(res, e)
		}
	case c.Type.Kind != ir.KVoid:
		res = append(res, c)
	}
	r.SetReturn(res...)
	entry.Term.Succs[0] = call
	f.RemoveUnreachable()
	for k := 0; k < f.NumStates; k++ {
		b := f.NewBlock()
		b.ResumeState = k
		b.SetUnreachable()
	}
	f.ComputePreds()
	return g
}

// retargetRewind makes every call in a state block of any function enter the resume function of a
// split callee, so a rewind goes through one frame per recursion level. Calls outside state blocks
// keep the hot function.
func retargetRewind(m *ir.Module, clone map[*ir.Func]*ir.Func) {
	for _, f := range m.Funcs {
		for _, b := range f.Blocks {
			if b.ResumeState < 0 {
				continue
			}
			for _, v := range b.Values {
				if c := clone[v.Func]; v.Op == ir.OpCall && c != nil {
					v.Func = c
				}
			}
		}
	}
}

// callType is the result type of a call of f.
func callType(f *ir.Func) ir.Type {
	switch len(f.Results) {
	case 0:
		return ir.Void
	case 1:
		return f.Results[0]
	}
	return ir.Tuple(f.Results...)
}

// cloneFunc appends an exact copy of f to the module and returns it. Calls keep their targets.
func cloneFunc(m *ir.Module, f *ir.Func) *ir.Func {
	g := &ir.Func{Index: len(m.Funcs), Name: f.Name, Kind: f.Kind, Params: f.Params, Results: f.Results, Src: f.Src, Resumable: f.Resumable, Frame: f.Frame, NumStates: f.NumStates}
	m.Funcs = append(m.Funcs, g)
	vm := map[*ir.Value]*ir.Value{}
	bm := make(map[*ir.Block]*ir.Block, len(f.Blocks))
	for _, b := range f.Blocks {
		nb := g.NewBlock()
		nb.ResumeState = b.ResumeState
		bm[b] = nb
		for _, p := range b.Params {
			vm[p] = nb.AddParam(p.Type)
		}
		for _, v := range b.Values {
			x := nb.NewValue(v.Op, v.Type)
			x.AuxInt, x.AuxF, x.Func, x.Heap, x.Global, x.Sym = v.AuxInt, v.AuxF, v.Func, v.Heap, v.Global, v.Sym
			vm[v] = x
		}
	}
	mapped := func(vs []*ir.Value) []*ir.Value {
		if len(vs) == 0 {
			return nil
		}
		res := make([]*ir.Value, len(vs))
		for i, a := range vs {
			res[i] = vm[a]
		}
		return res
	}
	for _, b := range f.Blocks {
		nb := bm[b]
		for i, v := range b.Values {
			nb.Values[i].Args = mapped(v.Args)
		}
		t := b.Term
		nt := ir.Terminator{Kind: t.Kind, Cond: vm[t.Cond], Args: mapped(t.Args)}
		for _, e := range t.Succs {
			nt.Succs = append(nt.Succs, ir.Edge{To: bm[e.To], Args: mapped(e.Args)})
		}
		nb.Term = nt
	}
	g.ComputePreds()
	return g
}
