package codegen

import (
	"sort"

	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/wasm"
)

type ctxKind uint8

const (
	ctxOther ctxKind = iota
	ctxLoop
	ctxBlock
	ctxDispatch
)

// ctxEntry is one open wasm control construct: a loop headed by b, a block
// followed by b, the dispatch loop or anything else (if, switch case, region).
type ctxEntry struct {
	kind ctxKind
	b    *ir.Block
}

type structurer struct {
	fc      *fctx
	plan    *regionPlan
	rs      uint32
	ctx     []ctxEntry
	kernels map[*ir.Block]*arrayKernel
}

// emitFunc emits the code of fc.f. fixed lists blocks that start their own
// region with number 1 + k (the state blocks of a resumable function).
func emitFunc(fc *fctx, fixed []*ir.Block) error {
	f := fc.f
	a := &fc.a
	s := &structurer{fc: fc, plan: planRegions(f, fixed)}
	p := s.plan
	if len(p.entries) == 1 {
		if fc.g.o.ArrayLoops && fc.g.o.Profile == ir.ProfileRelease && !fc.hasFuel && !f.Resumable && len(f.Blocks) >= 3 && len(fc.decls)+int(fc.nParams) < maxLocals-96 {
			s.kernels = fc.arrayKernels()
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
	s.ctx = append(s.ctx, ctxEntry{kind: kind, b: b})
}

func (s *structurer) end() {
	s.fc.a.End()
	s.ctx = s.ctx[:len(s.ctx)-1]
}

// depth returns the branch depth of the innermost matching construct.
func (s *structurer) depth(kind ctxKind, b *ir.Block) uint32 {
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
		s.fc.a.Loop(wasm.BlockEmpty)
		s.push(ctxLoop, x)
		s.nodeWithin(x, ys, ri)
		s.end()
		return
	}
	s.nodeWithin(x, ys, ri)
}

// nodeWithin wraps x's code in one block per merge child; each child's code follows its block.
func (s *structurer) nodeWithin(x *ir.Block, ys []*ir.Block, ri *regionInfo) {
	if len(ys) == 0 {
		k := s.kernels[x]
		if k != nil {
			s.fc.emitArrayKernel(k)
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
		fc.cond(t.Cond)
		a.If(wasm.BlockEmpty)
		s.push(ctxOther, nil)
		s.branch(x, t.Succs[0], ri)
		a.Else()
		s.branch(x, t.Succs[1], ri)
		s.end()
	case ir.TermSwitch:
		n := len(t.Succs)
		for i := 0; i < n; i++ {
			a.Block(wasm.BlockEmpty)
			s.push(ctxOther, nil)
		}
		fc.get(t.Cond)
		labels := make([]uint32, n-1)
		for i := range labels {
			labels[i] = uint32(i)
		}
		a.BrTable(labels, uint32(n-1))
		for i := 0; i < n; i++ {
			s.end()
			s.branch(x, t.Succs[i], ri)
		}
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
		a.Br(s.depth(ctxLoop, t))
	case ri.merge[t]:
		a.Br(s.depth(ctxBlock, t))
	default:
		s.doTree(t, ri)
	}
}
