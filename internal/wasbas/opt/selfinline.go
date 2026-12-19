package opt

import (
	"aurago/internal/wasbas/analysis"
	"aurago/internal/wasbas/ir"
)

// Limits of selfinline: copy levels, the largest body (values without statement marks) that is
// copied, and the size a function may reach in values.
const (
	selfInlineLevels = 2
	selfInlineBody   = 30
	selfInlineTotal  = 200
)

// selfInline copies a small, directly recursive user function into itself for a bounded number
// of levels, so that one entry fuel check pays for several logical calls. Every cycle of the
// call graph still contains a real call, so fuel and the depth limit keep working.
func selfInline(pc *passCtx) bool {
	m := pc.m
	if inlineExcGlobal(m) != nil {
		return false
	}
	cg := analysis.Calls(m)
	single := map[*ir.Func]bool{}
	for _, scc := range cg.SCCs {
		if len(scc) == 1 {
			single[scc[0]] = true
		}
	}
	in := &inliner{m: m, calls: cg, info: map[*ir.Func]*inlineInfo{}}
	changed := false
	for _, f := range m.Funcs {
		if pc.ctx != nil && pc.ctx.Err() != nil {
			return changed
		}
		if f.Kind != ir.FuncUser || !cg.Recursive[f] || !single[f] || len(f.Blocks) == 0 || f == m.Entry || f == m.QBFlush || f == m.ParRoot() {
			continue
		}
		if x := in.measure(f); x.never || x.size-x.marks > selfInlineBody {
			continue
		}
		changed = selfInlineFunc(f) || changed
	}
	return changed
}

// selfInlineFunc expands the calls of f to itself, level by level, from a snapshot of its
// original body. Copied calls still target f; the next level expands those.
func selfInlineFunc(f *ir.Func) bool {
	var sites []*ir.Value
	for _, b := range f.Blocks {
		for _, v := range b.Values {
			if v.Op == ir.OpCall && v.Func == f {
				sites = append(sites, v)
			}
		}
	}
	g0, size := selfSnapshot(f)
	total := 0
	for _, b := range f.Blocks {
		total += len(b.Values)
	}
	changed := false
	for level := 0; level < selfInlineLevels && len(sites) > 0; level++ {
		var next []*ir.Value
		for _, site := range sites {
			if total+size > selfInlineTotal {
				break
			}
			b := site.Block
			j := 0
			for b.Values[j] != site {
				j++
			}
			first := len(f.Blocks)
			site.Func = g0
			inlineSite(f, b, j, inlineExtracts(f)[site])
			for _, nb := range f.Blocks[first : first+len(g0.Blocks)] {
				for _, v := range nb.Values {
					if v.Op == ir.OpCall && v.Func == f {
						next = append(next, v)
					}
				}
			}
			total += size
			changed = true
		}
		sites = next
	}
	if changed {
		f.RemoveUnreachable()
	}
	return changed
}

// selfSnapshot returns a detached copy of f's body and its size in values. inlineSite loops over
// the blocks of its callee, which for f itself would be the blocks it is adding.
func selfSnapshot(f *ir.Func) (*ir.Func, int) {
	g := &ir.Func{Name: f.Name, Kind: f.Kind, Params: f.Params, Results: f.Results}
	vm := map[*ir.Value]*ir.Value{}
	bm := make(map[*ir.Block]*ir.Block, len(f.Blocks))
	size := 0
	for _, b := range f.Blocks {
		bm[b] = inlineCopy(g, b, vm)
		size += len(b.Values)
	}
	mapped := func(vs []*ir.Value) []*ir.Value {
		res := make([]*ir.Value, len(vs))
		for i, a := range vs {
			res[i] = vm[a]
		}
		return res
	}
	for _, b := range f.Blocks {
		nb := bm[b]
		for i, v := range b.Values {
			if len(v.Args) > 0 {
				nb.Values[i].Args = mapped(v.Args)
			}
		}
		t := b.Term
		nt := ir.Terminator{Kind: t.Kind, Cond: vm[t.Cond]}
		if t.Kind == ir.TermReturn {
			nt.Args = mapped(t.Args)
		}
		for _, e := range t.Succs {
			nt.Succs = append(nt.Succs, ir.Edge{To: bm[e.To], Args: mapped(e.Args)})
		}
		nb.Term = nt
	}
	return g, size
}
