package codegen

import (
	"sort"

	"aurago/internal/wasbas/analysis"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/wasm"
)

type ctxKind uint8

const (
	ctxOther ctxKind = iota
	ctxLoop
	ctxBlock
	ctxDispatch
	ctxRotExit
)

// ctxEntry is one open wasm control construct: a loop headed by b, a block
// followed by b, the dispatch loop, a rotated loop exit block or anything else.
type ctxEntry struct {
	kind ctxKind
	b    *ir.Block
}

type rotatedLoop struct {
	header     *ir.Block
	body       *ir.Block
	exit       *ir.Block
	exitEdge   ir.Edge
	bodyIsTrue bool
}

type structurer struct {
	fc          *fctx
	plan        *regionPlan
	rs          uint32
	ctx         []ctxEntry
	dispatchIdx int
	kernels     map[*ir.Block]*arrayKernel
	lockstep    map[*ir.Block]*lockstepKernel
	rot         map[*ir.Block]*rotatedLoop
}

// emitFunc emits the code of fc.f. fixed lists blocks that start their own
// region with number 1 + k (the state blocks of a resumable function).
func emitFunc(fc *fctx, fixed []*ir.Block) error {
	f := fc.f
	a := &fc.a
	s := &structurer{fc: fc, plan: planRegions(f, fixed), dispatchIdx: -1}
	p := s.plan
	if len(p.entries) == 1 {
		if fc.g.o.ArrayLoops && fc.g.o.Profile == ir.ProfileRelease && !fc.hasFuel && !f.Resumable && len(f.Blocks) >= 3 && len(fc.decls)+int(fc.nParams) < maxLocals-96 {
			s.kernels = fc.arrayKernels()
		}
		if fc.g.o.SIMD && fc.g.o.Profile == ir.ProfileRelease && !fc.hasFuel && !f.Resumable && len(f.Blocks) >= 4 && len(fc.decls)+int(fc.nParams) < maxLocals-96 {
			s.lockstep = fc.lockstepKernels()
		}
		s.doTree(p.entries[0], p.infos[p.entries[0]])
	} else {
		s.rs = fc.newLocal(wasm.I32)
		a.Loop(wasm.BlockEmpty)
		s.push(ctxDispatch, nil)
		n := len(p.entries)
		for i := 0; i < n; i++ {
			a.Block(wasm.BlockEmpty)
			s.push(ctxOther, nil)
		}
		a.LocalGet(s.rs)
		labels := make([]uint32, n-1)
		for i := range labels {
			labels[i] = uint32(i)
		}
		a.BrTable(labels, uint32(n-1))
		for _, e := range p.entries {
			s.end()
			if ri := p.infos[e]; ri != nil {
				s.doTree(e, ri)
			}
			a.Unreachable()
		}
		s.end()
	}
	if len(f.Results) > 0 {
		a.Unreachable()
	}
	return fc.err
}

func (s *structurer) push(kind ctxKind, b *ir.Block) {
	if kind == ctxDispatch {
		s.dispatchIdx = len(s.ctx)
	}
	s.ctx = append(s.ctx, ctxEntry{kind: kind, b: b})
}

func (s *structurer) end() {
	s.fc.a.End()
	last := len(s.ctx) - 1
	if last == s.dispatchIdx {
		s.dispatchIdx = -1
	}
	s.ctx = s.ctx[:last]
}

// depth returns the branch depth of the innermost matching construct.
func (s *structurer) depth(kind ctxKind, b *ir.Block) uint32 {
	if kind == ctxDispatch && s.dispatchIdx >= 0 {
		return uint32(len(s.ctx) - 1 - s.dispatchIdx)
	}
	for i := len(s.ctx) - 1; i >= 0; i-- {
		if s.ctx[i].kind == kind && s.ctx[i].b == b {
			return uint32(len(s.ctx) - 1 - i)
		}
	}
	id := -1
	if b != nil {
		id = b.ID
	}
	s.fc.fail("no enclosing label of kind %d for block %d", kind, id)
	return 0
}

// doTree emits x and everything it dominates in the region.
func (s *structurer) doTree(x *ir.Block, ri *regionInfo) {
	var ys []*ir.Block
	for _, c := range ri.kids[x] {
		if ri.merge[c] {
			ys = append(ys, c)
		}
	}
	sort.Slice(ys, func(i, j int) bool { return ri.rpo[ys[i]] > ri.rpo[ys[j]] })
	if ri.loop[x] {
		shadows := s.bindNonNullLoopRefs(x, ri)
		if r, ok := s.canRotateLoop(x, ri); ok {
			s.emitRotated(x, ys, r, ri)
			s.unbindNonNullLoopRefs(shadows)
			return
		}
		s.fc.a.Loop(wasm.BlockEmpty)
		s.push(ctxLoop, x)
		s.nodeWithin(x, ys, ri)
		s.end()
		s.unbindNonNullLoopRefs(shadows)
		return
	}
	s.nodeWithin(x, ys, ri)
}

func (s *structurer) bindNonNullLoopRefs(x *ir.Block, ri *regionInfo) []*ir.Value {
	fc := s.fc
	if !fc.g.o.Peephole || fc.g.o.Profile != ir.ProfileRelease || fc.hasFuel || fc.f.Resumable {
		return nil
	}
	if len(fc.decls)+int(fc.nParams) >= maxLocals-64 {
		return nil
	}
	if fc.nn == nil {
		catchable := false
		for _, g := range fc.g.m.Globals {
			if g.Name == "$wb_exc" {
				catchable = true
				break
			}
		}
		fc.nn = analysis.NonNull(fc.f, catchable, true)
	}
	// Collect blocks strictly inside the loop headed by x (blocks dominated by x in ri.order).
	inLoop := map[*ir.Block]bool{x: true}
	var stack []*ir.Block
	stack = append(stack, x)
	for len(stack) > 0 {
		cur := stack[len(stack)-1]
		stack = stack[:len(stack)-1]
		for _, k := range ri.kids[cur] {
			if !inLoop[k] {
				inLoop[k] = true
				stack = append(stack, k)
			}
		}
	}
	// Restrict to blocks that can actually reach x again (conservative: any block dominated by x
	// with rpo <= max back-edge source is inside the loop body).
	maxBack := ri.rpo[x]
	for _, b := range ri.order {
		if !inLoop[b] {
			continue
		}
		for _, e := range b.Term.Succs {
			if e.To == x && ri.rpo[b] > maxBack {
				maxBack = ri.rpo[b]
			}
		}
	}
	var refs []*ir.Value
	seen := map[*ir.Value]bool{}
	for _, b := range ri.order {
		if !inLoop[b] || ri.rpo[b] > maxBack {
			continue
		}
		for _, v := range b.Values {
			if len(v.Args) == 0 {
				continue
			}
			switch v.Op {
			case ir.OpDataGet, ir.OpDataSet, ir.OpDataLen, ir.OpDataCopy, ir.OpDataFill, ir.OpStructGet, ir.OpStructSet:
				checkRef := func(r *ir.Value) {
					if len(refs) >= 16 || r.Type.Kind != ir.KRef || r.Type.Heap == nil || seen[r] || !fc.nn[r] {
						return
					}
					if _, ok := fc.nnShadow[r]; ok {
						return
					}
					if _, ok := fc.local[r]; !ok {
						return
					}
					if r.Block == nil || inLoop[r.Block] {
						return
					}
					seen[r] = true
					refs = append(refs, r)
				}
				checkRef(v.Args[0])
				if v.Op == ir.OpDataCopy && len(v.Args) >= 3 {
					checkRef(v.Args[2])
				}
			}
			if len(refs) >= 16 {
				break
			}
		}
		if len(refs) >= 16 {
			break
		}
	}
	if len(refs) == 0 {
		return nil
	}
	if fc.nnShadow == nil {
		fc.nnShadow = map[*ir.Value]uint32{}
	}
	for _, r := range refs {
		hIdx, ok := fc.g.typeIdx[r.Type.Heap]
		if !ok {
			continue
		}
		nl := fc.newLocal(wasm.Ref(wasm.HeapType(hIdx)))
		fc.setEnd = 0
		fc.get(r)
		fc.a.RefAsNonNull()
		fc.a.LocalSet(nl)
		fc.setEnd = 0
		fc.nnShadow[r] = nl
	}
	return refs
}

func (s *structurer) unbindNonNullLoopRefs(refs []*ir.Value) {
	if len(refs) == 0 {
		return
	}
	for _, r := range refs {
		delete(s.fc.nnShadow, r)
	}
}

// canRotateLoop reports whether loop header x can be emitted as a guarded bottom-tested loop
// (one br_if per iteration instead of br_if + br). Only pure, non-escaping header tests in
// un-fuelled Release functions are rotated.
func (s *structurer) canRotateLoop(x *ir.Block, ri *regionInfo) (*rotatedLoop, bool) {
	fc := s.fc
	if !fc.g.o.Peephole || fc.g.o.Profile != ir.ProfileRelease || fc.hasFuel || fc.f.Resumable {
		return nil, false
	}
	if s.kernels[x] != nil || s.lockstep[x] != nil || x.Term.Kind != ir.TermIf || len(x.Values) > 6 {
		return nil, false
	}
	for _, v := range x.Values {
		if !analysis.Speculable(v) || fc.escapes[v] {
			return nil, false
		}
	}
	preds := map[*ir.Block][]*ir.Block{}
	var latches []*ir.Block
	backEdges := 0
	for _, b := range ri.order {
		if ri.rpo[b] < ri.rpo[x] {
			continue
		}
		for _, e := range b.Term.Succs {
			if s.plan.region[e.To] != ri.entry {
				continue
			}
			preds[e.To] = append(preds[e.To], b)
			if e.To == x {
				if b == x {
					return nil, false
				}
				backEdges++
				latches = append(latches, b)
			}
		}
	}
	if backEdges != 1 {
		return nil, false
	}
	inLoop := map[*ir.Block]bool{x: true}
	var queue []*ir.Block
	for _, l := range latches {
		if !inLoop[l] {
			inLoop[l] = true
			queue = append(queue, l)
		}
	}
	for len(queue) > 0 {
		cur := queue[0]
		queue = queue[1:]
		for _, p := range preds[cur] {
			if p == x || ri.rpo[p] < ri.rpo[x] || inLoop[p] {
				continue
			}
			inLoop[p] = true
			queue = append(queue, p)
		}
	}
	fo := fc.forest()
	if fo.Irreducible {
		return nil, false
	}
	var lp *analysis.Loop
	for _, l := range fo.Loops {
		if l.Header == x {
			lp = l
			break
		}
	}
	if lp == nil || fo.Innermost(latches[0]) != lp {
		return nil, false
	}
	e0, e1 := x.Term.Succs[0], x.Term.Succs[1]
	isBody := func(e ir.Edge) bool {
		return s.plan.region[e.To] == ri.entry && e.To != x && inLoop[e.To] && len(e.Args) == 0 && !ri.merge[e.To] && ri.idom[e.To] == x
	}
	isExit := func(e ir.Edge) bool {
		return s.plan.region[e.To] == ri.entry && !inLoop[e.To] && ri.rpo[e.To] > ri.rpo[x] && (ri.merge[e.To] || ri.idom[e.To] == x)
	}
	var bodyEdge, exitEdge ir.Edge
	var bodyIsTrue bool
	switch {
	case isBody(e0) && isExit(e1):
		bodyEdge, exitEdge, bodyIsTrue = e0, e1, true
	case isBody(e1) && isExit(e0):
		bodyEdge, exitEdge, bodyIsTrue = e1, e0, false
	default:
		return nil, false
	}
	for _, c := range ri.kids[x] {
		if ri.merge[c] && inLoop[c] {
			return nil, false
		}
	}
	return &rotatedLoop{
		header:     x,
		body:       bodyEdge.To,
		exit:       exitEdge.To,
		exitEdge:   exitEdge,
		bodyIsTrue: bodyIsTrue,
	}, true
}

func (s *structurer) emitRotated(x *ir.Block, ys []*ir.Block, r *rotatedLoop, ri *regionInfo) {
	if len(ys) > 0 {
		s.fc.a.Block(wasm.BlockEmpty)
		s.push(ctxBlock, ys[0])
		s.emitRotated(x, ys[1:], r, ri)
		s.end()
		s.doTree(ys[0], ri)
		return
	}
	fc := s.fc
	a := &fc.a
	a.Block(wasm.BlockEmpty)
	s.push(ctxRotExit, x)
	if fc.values(x) != nil {
		return
	}
	if r.bodyIsTrue {
		fc.condNot(x.Term.Cond)
	} else {
		fc.cond(x.Term.Cond)
	}
	a.BrIf(0)
	fc.setEnd = 0
	if s.rot == nil {
		s.rot = map[*ir.Block]*rotatedLoop{}
	}
	a.Loop(wasm.BlockEmpty)
	s.push(ctxLoop, x)
	s.rot[x] = r
	s.doTree(r.body, ri)
	delete(s.rot, x)
	s.end() // loop
	s.end() // rotExit
	s.branch(x, r.exitEdge, ri)
}

// nodeWithin wraps x's code in one block per merge child; each child's code follows its block.
func (s *structurer) nodeWithin(x *ir.Block, ys []*ir.Block, ri *regionInfo) {
	if len(ys) == 0 {
		if lk := s.lockstep[x]; lk != nil {
			s.fc.emitLockstepKernel(lk)
			s.branch(x, lk.exit, ri)
			return
		}
		k := s.kernels[x]
		if k != nil {
			s.fc.emitArrayKernel(k)
		} else if call, cut := s.fc.tailCallOf(x); call != nil {
			if s.fc.valuesUpTo(x, cut) != nil {
				return
			}
			s.fc.args(call)
			s.fc.a.ReturnCall(s.fc.g.funcBase + uint32(call.Func.Index))
			return
		}
		if s.fc.values(x) != nil {
			return
		}
		if k != nil {
			// The final header still defines the counter and any live-out
			// values. The kernel has consumed all iterations.
			s.branch(x, x.Term.Succs[0], ri)
			return
		}
		s.term(x, ri)
		return
	}
	s.fc.a.Block(wasm.BlockEmpty)
	s.push(ctxBlock, ys[0])
	s.nodeWithin(x, ys[1:], ri)
	s.end()
	s.doTree(ys[0], ri)
}

func (s *structurer) term(x *ir.Block, ri *regionInfo) {
	fc := s.fc
	a := &fc.a
	t := x.Term
	switch t.Kind {
	case ir.TermJump:
		s.branch(x, t.Succs[0], ri)
	case ir.TermIf:
		if fc.g.o.Peephole {
			if d0, ok0 := s.directBranch(x, t.Succs[0], ri); ok0 {
				fc.cond(t.Cond)
				a.BrIf(d0)
				fc.setEnd = 0
				s.branch(x, t.Succs[1], ri)
				return
			}
			if d1, ok1 := s.directBranch(x, t.Succs[1], ri); ok1 {
				fc.condNot(t.Cond)
				a.BrIf(d1)
				fc.setEnd = 0
				s.branch(x, t.Succs[0], ri)
				return
			}
		}
		fc.cond(t.Cond)
		a.If(wasm.BlockEmpty)
		fc.setEnd = 0
		s.push(ctxOther, nil)
		s.branch(x, t.Succs[0], ri)
		a.Else()
		fc.setEnd = 0
		s.branch(x, t.Succs[1], ri)
		s.end()
		fc.setEnd = 0
	case ir.TermSwitch:
		s.switchTerm(x, t, ri)
	case ir.TermDispatch:
		s.dispatch(t)
	case ir.TermReturn:
		fc.ret(t.Args)
	case ir.TermUnreachable:
		a.Unreachable()
	default:
		fc.fail("b%d has no terminator", x.ID)
	}
}

// switchTerm emits br_table with direct labels for enclosing loops/merges with no edge args,
// and deduplicated wrapper blocks for all remaining distinct target edges.
func (s *structurer) switchTerm(x *ir.Block, t ir.Terminator, ri *regionInfo) {
	fc := s.fc
	a := &fc.a
	stubOf := make([]int, len(t.Succs))
	var stubs []ir.Edge
	for i, e := range t.Succs {
		direct := len(e.Args) == 0 && s.plan.region[e.To] == ri.entry && (ri.rpo[e.To] <= ri.rpo[x] || ri.merge[e.To]) && s.rot[e.To] == nil
		if direct {
			stubOf[i] = -1
			continue
		}
		idx := -1
		for j, st := range stubs {
			if sameSwitchEdge(st, e) {
				idx = j
				break
			}
		}
		if idx < 0 {
			idx = len(stubs)
			stubs = append(stubs, e)
		}
		stubOf[i] = idx
	}
	for range stubs {
		a.Block(wasm.BlockEmpty)
		s.push(ctxOther, nil)
	}
	labelFor := func(i int) uint32 {
		if stubOf[i] >= 0 {
			return uint32(stubOf[i])
		}
		to := t.Succs[i].To
		if ri.rpo[to] <= ri.rpo[x] {
			return s.depth(ctxLoop, to)
		}
		return s.depth(ctxBlock, to)
	}
	fc.get(t.Cond)
	n := len(t.Succs)
	labels := make([]uint32, n-1)
	for i := range labels {
		labels[i] = labelFor(i)
	}
	a.BrTable(labels, labelFor(n-1))
	fc.setEnd = 0
	for _, e := range stubs {
		s.end()
		fc.setEnd = 0
		s.branch(x, e, ri)
	}
}

// directBranch returns the branch depth of an arg-free edge targeting an enclosing loop or merge
// block inside the same region.
func (s *structurer) directBranch(x *ir.Block, e ir.Edge, ri *regionInfo) (uint32, bool) {
	if len(e.Args) != 0 || s.plan.region[e.To] != ri.entry || s.rot[e.To] != nil {
		return 0, false
	}
	if ri.rpo[e.To] <= ri.rpo[x] {
		return s.depth(ctxLoop, e.To), true
	}
	if ri.merge[e.To] {
		return s.depth(ctxBlock, e.To), true
	}
	return 0, false
}

func sameSwitchEdge(a, b ir.Edge) bool {
	if a.To != b.To || len(a.Args) != len(b.Args) {
		return false
	}
	for i := range a.Args {
		if a.Args[i] != b.Args[i] {
			return false
		}
	}
	return true
}

// dispatch jumps to the state region st + 1 through the dispatch loop.
func (s *structurer) dispatch(t ir.Terminator) {
	fc := s.fc
	for k, e := range t.Succs {
		if len(e.Args) > 0 || s.plan.num[e.To] != 1+k || len(s.plan.entries) < 2 {
			fc.fail("dispatch target %d is not the fixed state region %d", k, 1+k)
			return
		}
	}
	fc.get(t.Cond)
	fc.a.I32Const(1)
	fc.a.Op(wasm.OpI32Add)
	fc.a.LocalSet(s.rs)
	fc.a.Br(s.depth(ctxDispatch, nil))
}

// branch moves the edge args and transfers control to e.To.
func (s *structurer) branch(src *ir.Block, e ir.Edge, ri *regionInfo) {
	fc := s.fc
	a := &fc.a
	t := e.To
	fc.edge(e)
	if s.plan.region[t] != ri.entry {
		n, ok := s.plan.num[t]
		if !ok {
			fc.fail("edge b%d -> b%d enters another region in the middle", src.ID, t.ID)
			return
		}
		a.I32Const(int32(n))
		a.LocalSet(s.rs)
		a.Br(s.depth(ctxDispatch, nil))
		return
	}
	switch {
	case ri.rpo[t] <= ri.rpo[src]:
		if r := s.rot[t]; r != nil {
			if fc.values(t) != nil {
				return
			}
			if r.bodyIsTrue {
				fc.cond(t.Term.Cond)
			} else {
				fc.condNot(t.Term.Cond)
			}
			d := s.depth(ctxLoop, t)
			a.BrIf(d)
			fc.setEnd = 0
			if d > 0 {
				a.Br(s.depth(ctxRotExit, t))
			}
			return
		}
		a.Br(s.depth(ctxLoop, t))
	case ri.merge[t]:
		a.Br(s.depth(ctxBlock, t))
	default:
		s.doTree(t, ri)
	}
}
