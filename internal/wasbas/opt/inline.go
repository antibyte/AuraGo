package opt

import (
	"aurago/internal/wasbas/analysis"
	"aurago/internal/wasbas/ir"
)

// inlineDefaultBudget is the budget when Options.InlineBudget is 0; inlineGrowthCap is how many
// values one caller may gain in one run (P5 Part 0 section 5.7).
const (
	inlineDefaultBudget = 30
	inlineGrowthCap     = 2000
)

// inlineInfo is what inline knows about a callee: its size in values, whether it must never be
// inlined (an OpRaise in a catchable module or in an allocating non-user helper, a $wb_exc access
// or an irreducible CFG) and whether it has a cycle. It is measured once, after the callee's own
// call sites were inlined (callees come first).
type inlineInfo struct {
	size  int
	never bool
	loops bool
	marks int
	leaf  bool
}

// CallProfile is a read-only set of frequently entered user functions.
// It only affects profitability, never the legality of a transformation.
type CallProfile struct {
	Hot map[string]bool
}

// inliner holds one run of the inline pass.
type inliner struct {
	m          *ir.Module
	calls      *analysis.CallGraph
	exc        *ir.Global
	budget     int
	single     int
	info       map[*ir.Func]*inlineInfo
	specialize bool
	profile    *CallProfile
	growth     map[*ir.Func]int
	late       bool
}

// inline copies small callees into their callers (section 5.7). Callers are visited in the
// callees-first SCC order of the call graph, call sites in block and value order. At the end the
// functions that lost their callers are removed, so that the second promote only counts reachable
// functions (resume would prune them later anyway).
func inline(pc *passCtx) bool {
	return runInliner(pc, false)
}

func runInliner(pc *passCtx, late bool) bool {
	in := &inliner{m: pc.m, calls: analysis.Calls(pc.m), exc: inlineExcGlobal(pc.m), budget: pc.o.InlineBudget, single: pc.o.InlineSingle, info: map[*ir.Func]*inlineInfo{}}
	in.specialize, in.profile = pc.o.Specialize, pc.o.Profile
	in.growth, in.late = pc.inlineGrowth, late
	if in.budget == 0 {
		in.budget = inlineDefaultBudget
	}
	changed := false
	if late && in.specialize && (pc.o.Range || in.profile != nil && len(in.profile.Hot) != 0) {
		changed = in.specializeParameters(pc)
	}
	for _, scc := range in.calls.SCCs {
		for _, f := range scc {
			if pc.ctx != nil && pc.ctx.Err() != nil {
				return changed
			}
			if len(f.Blocks) > 0 && f != pc.m.QBFlush && in.into(f) {
				changed = true
			}
		}
	}
	if pc.m.Entry != nil && analysis.PruneUnreachable(pc.m) {
		changed = true
	}
	return changed
}

// inlineExcGlobal returns the exception global "$wb_exc", or nil when the program has none.
func inlineExcGlobal(m *ir.Module) *ir.Global {
	for _, g := range m.Globals {
		if g.Name == "$wb_exc" {
			return g
		}
	}
	return nil
}

// measure returns the facts about callee g.
func (in *inliner) measure(g *ir.Func) *inlineInfo {
	if x := in.info[g]; x != nil {
		return x
	}
	x := &inlineInfo{leaf: true}
	hasRaise, allocs := false, false
	for _, b := range g.Blocks {
		x.size += len(b.Values)
		for _, v := range b.Values {
			switch v.Op {
			case ir.OpStmtMark:
				x.marks++
			case ir.OpCall, ir.OpCallHost:
				x.leaf = false
			case ir.OpRaise:
				hasRaise = true
			case ir.OpDataNew, ir.OpStructNew:
				allocs = true
			}
			exc := in.exc != nil && v.Global == in.exc && (v.Op == ir.OpGlobalGet || v.Op == ir.OpGlobalSet)
			if exc {
				x.never = true
			}
		}
	}
	if hasRaise && (in.exc != nil || (allocs && g.Kind != ir.FuncUser)) {
		x.never = true
	}
	if !x.never {
		fo := analysis.Loops(g)
		x.never, x.loops = fo.Irreducible, len(fo.Loops) > 0
	}
	in.info[g] = x
	return x
}

// inlineKeepRtlib reports rtlib helpers that later passes (sccp, range,
// strbuild, codegen/array_loops) match by name, so early inlining keeps them
// as calls.
func inlineKeepRtlib(g *ir.Func) bool {
	if g.Kind != ir.FuncRtlib {
		return false
	}
	switch g.Name {
	case "$rt_arr_dim", "$rt_arr_mul", "$rt_str_concat", "$rt_str_mid3", "$rt_str_asc":
		return true
	}
	return false
}

// takes reports whether the call v in caller f is inlined, with the callee's facts.
func (in *inliner) takes(f *ir.Func, v *ir.Value) (*inlineInfo, bool) {
	g := v.Func
	if g == nil || g == f || g == in.m.Entry || g == in.m.QBFlush || g == in.m.ParRoot() || in.calls.Recursive[g] || len(g.Blocks) == 0 || inlineKeepRtlib(g) {
		return nil, false
	}
	if in.late && (f.Kind != ir.FuncUser && f.Kind != ir.FuncMain) {
		return nil, false
	}
	x := in.measure(g)
	// rtlib and generated code get no fuel checks (resume/fuel.go fuelled), so no cycle goes there.
	if x.never || (x.loops && f.Kind != ir.FuncUser && f.Kind != ir.FuncMain) {
		return nil, false
	}
	if in.late {
		if g.Kind == ir.FuncRtlib && !x.loops && x.size <= 16 {
			return x, true
		}
		if in.single > 0 && in.calls.Sites[g] == 1 && x.size <= in.single {
			return x, true
		}
		if g.Kind == ir.FuncUser && in.profile != nil && in.profile.Hot[g.Name] {
			return x, in.hotSite(x, v)
		}
		return nil, false
	}
	if x.size <= in.budget || (in.single > 0 && in.calls.Sites[g] == 1 && x.size <= in.single) {
		return x, true
	}
	if !in.specialize || !x.leaf || x.loops || g.Kind != ir.FuncUser || x.size > 2*in.budget {
		return nil, false
	}
	// Marks emit no instructions. Inlining exposes constant arguments to
	// SCCP and branch folding. Limit speculative credit to half the budget.
	credit := 0
	for _, arg := range v.Args {
		if isConst(arg) {
			credit += 8
		}
	}
	credit = min(credit+x.marks, in.budget/2)
	if in.profile != nil && in.profile.Hot[g.Name] {
		credit += in.budget / 2
	}
	return x, x.size <= in.budget+credit
}

// into inlines the chosen call sites of f until the growth cap. It walks the original blocks in
// order; after a site the walk goes on in the continuation block. Copied callee blocks are not
// walked: their calls were already decided in the callee.
func (in *inliner) into(f *ir.Func) bool {
	ext := inlineExtracts(f)
	grown := in.growth[f]
	changed := false
walk:
	for _, b := range append([]*ir.Block(nil), f.Blocks...) {
		cur := b
		for j := 0; j < len(cur.Values); j++ {
			v := cur.Values[j]
			if v.Op != ir.OpCall {
				continue
			}
			if grown >= inlineGrowthCap {
				break walk
			}
			x, ok := in.takes(f, v)
			if !ok || x.size > inlineGrowthCap-grown || inlineExcTest(cur, j, in.exc) {
				continue
			}
			cur = inlineSite(f, cur, j, ext[v])
			grown += x.size
			changed = true
			j = -1
		}
	}
	if changed {
		if in.growth != nil {
			in.growth[f] = grown
		}
		f.RemoveUnreachable()
	}
	return changed
}

// inlineExcTest reports whether the call b.Values[j] is followed by the exception test: the next
// call, host call or $wb_exc load in its block is that load (lower/exceptions.go afterCall,
// lower/unwind.go unwindBlock).
func inlineExcTest(b *ir.Block, j int, exc *ir.Global) bool {
	if exc == nil {
		return false
	}
	for _, v := range b.Values[j+1:] {
		switch {
		case v.Op == ir.OpGlobalGet && v.Global == exc:
			return true
		case v.Op == ir.OpCall || v.Op == ir.OpCallHost:
			return false
		}
	}
	return false
}

// inlineExtracts lists the extracts of every tuple value of f, in block and value order.
func inlineExtracts(f *ir.Func) map[*ir.Value][]*ir.Value {
	ext := map[*ir.Value][]*ir.Value{}
	for _, b := range f.Blocks {
		for _, v := range b.Values {
			if v.Op == ir.OpExtract {
				ext[v.Args[0]] = append(ext[v.Args[0]], v)
			}
		}
	}
	return ext
}

// inlineCopy appends a copy of the callee block gb to f: its params, and its values with every
// field but the operands, which inlineSite fills in once every value has its copy.
func inlineCopy(f *ir.Func, gb *ir.Block, vm map[*ir.Value]*ir.Value) *ir.Block {
	nb := f.NewBlock()
	for _, p := range gb.Params {
		vm[p] = nb.AddParam(p.Type)
	}
	for _, v := range gb.Values {
		x := nb.NewValue(v.Op, v.Type)
		x.AuxInt, x.AuxF, x.Func, x.Heap, x.Global, x.Sym = v.AuxInt, v.AuxF, v.Func, v.Heap, v.Global, v.Sym
		vm[v] = x
	}
	return nb
}

// inlineSite replaces the call b.Values[j] by a copy of its callee and returns the continuation
// block K, which takes the rest of b and b's terminator. b jumps to the copy of the callee entry
// with the call args; every callee return jumps to K, whose params are the callee results. A
// single-result call becomes "copy K.param0" at the top of K, and each extract of a tuple call
// becomes "copy K.param(k)" in place, so no other operand changes; copyprop removes the copies.
// StmtMarks and stmt operands are copied unchanged, so errors keep the callee's lines.
func inlineSite(f *ir.Func, b *ir.Block, j int, exts []*ir.Value) *ir.Block {
	call := b.Values[j]
	g, args := call.Func, call.Args
	vm := map[*ir.Value]*ir.Value{}
	bm := make(map[*ir.Block]*ir.Block, len(g.Blocks))
	for _, gb := range g.Blocks {
		bm[gb] = inlineCopy(f, gb, vm)
	}
	k := f.NewBlock()
	for _, t := range g.Results {
		k.AddParam(t)
	}
	mapped := func(vs []*ir.Value) []*ir.Value {
		res := make([]*ir.Value, len(vs))
		for i, a := range vs {
			res[i] = vm[a]
		}
		return res
	}
	for _, gb := range g.Blocks {
		nb := bm[gb]
		for i, v := range gb.Values {
			if len(v.Args) > 0 {
				nb.Values[i].Args = mapped(v.Args)
			}
		}
		t := gb.Term
		if t.Kind == ir.TermReturn {
			nb.Term = ir.Terminator{Kind: ir.TermJump, Succs: []ir.Edge{{To: k, Args: mapped(t.Args)}}}
			continue
		}
		nt := ir.Terminator{Kind: t.Kind, Cond: vm[t.Cond]}
		for _, e := range t.Succs {
			nt.Succs = append(nt.Succs, ir.Edge{To: bm[e.To], Args: mapped(e.Args)})
		}
		nb.Term = nt
	}
	k.Values = make([]*ir.Value, 0, len(b.Values)-j)
	if len(g.Results) == 1 {
		call.Op, call.Args, call.Func, call.Block = ir.OpCopy, []*ir.Value{k.Params[0]}, nil, k
		k.Values = append(k.Values, call)
	}
	for _, v := range b.Values[j+1:] {
		v.Block = k
		k.Values = append(k.Values, v)
	}
	for _, e := range exts {
		e.Op, e.Args, e.AuxInt = ir.OpCopy, []*ir.Value{k.Params[e.AuxInt]}, 0
	}
	k.Term = b.Term
	b.Values = b.Values[:j:j]
	b.Term = ir.Terminator{Kind: ir.TermJump, Succs: []ir.Edge{{To: bm[g.Entry()], Args: append([]*ir.Value(nil), args...)}}}
	return k
}
