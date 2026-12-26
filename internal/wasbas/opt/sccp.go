package opt

import (
	"math"

	"aurago/internal/wasbas/analysis"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/rtlib"
)

// sccpKind is the height of a lattice value: top (nothing known yet; the zero value), one
// constant, or bottom (not a constant).
type sccpKind uint8

const (
	sccpTop sccpKind = iota
	sccpConst
	sccpBottom
)

// sccpLat is a lattice value. A constant keeps its constant op, AuxInt and AuxF bits.
type sccpLat struct {
	kind sccpKind
	op   ir.Op
	i    int64
	f    uint64
}

// sccpBot is bottom; every bottom value equals it.
var sccpBot = sccpLat{kind: sccpBottom}

// sccpEdge names successor succ of block from.
type sccpEdge struct {
	from *ir.Block
	succ int
}

// sccpSolver is one Wegman-Zadeck run over a function.
type sccpSolver struct {
	uses        *analysis.UseTable
	lat         []sccpLat
	latExtra    map[*ir.Value]sccpLat
	exec        []bool
	execExtra   map[*ir.Block]bool
	edgeBase    []int
	edgeBaseExt map[*ir.Block]int
	edgeExec    []bool
	edgeExtra   map[sccpEdge]bool
	blocks      []*ir.Block
	vals        []*ir.Value

	scratchArgs [3]ir.Value
	scratchPtrs [3]*ir.Value
	scratchVal  ir.Value
}

func (s *sccpSolver) isExec(b *ir.Block) bool {
	if uint(b.ID) < uint(len(s.exec)) {
		return s.exec[b.ID]
	}
	return s.execExtra != nil && s.execExtra[b]
}

func (s *sccpSolver) setExec(b *ir.Block) {
	if uint(b.ID) < uint(len(s.exec)) {
		s.exec[b.ID] = true
		return
	}
	if s.execExtra == nil {
		s.execExtra = map[*ir.Block]bool{}
	}
	s.execExtra[b] = true
}

func (s *sccpSolver) getLat(v *ir.Value) sccpLat {
	if uint(v.ID) < uint(len(s.lat)) {
		return s.lat[v.ID]
	}
	if s.latExtra != nil {
		return s.latExtra[v]
	}
	return sccpLat{}
}

func (s *sccpSolver) setLat(v *ir.Value, l sccpLat) {
	if uint(v.ID) < uint(len(s.lat)) {
		s.lat[v.ID] = l
		return
	}
	if s.latExtra == nil {
		s.latExtra = map[*ir.Value]sccpLat{}
	}
	s.latExtra[v] = l
}

func (s *sccpSolver) isEdgeExec(b *ir.Block, i int) bool {
	if uint(b.ID) < uint(len(s.edgeBase)) {
		if base := s.edgeBase[b.ID]; base >= 0 {
			return s.edgeExec[base+i]
		}
	}
	if s.edgeExtra != nil {
		return s.edgeExtra[sccpEdge{from: b, succ: i}]
	}
	return false
}

func (s *sccpSolver) markEdgeExec(b *ir.Block, i int) bool {
	if uint(b.ID) < uint(len(s.edgeBase)) {
		if base := s.edgeBase[b.ID]; base >= 0 {
			idx := base + i
			if s.edgeExec[idx] {
				return false
			}
			s.edgeExec[idx] = true
			return true
		}
	}
	k := sccpEdge{from: b, succ: i}
	if s.edgeExtra != nil && s.edgeExtra[k] {
		return false
	}
	if s.edgeExtra == nil {
		s.edgeExtra = map[sccpEdge]bool{}
	}
	s.edgeExtra[k] = true
	return true
}

// sccp is sparse conditional constant propagation (P5 Part 0 §5.2, change request C2-1):
// Wegman-Zadeck over SSA with block params. Only edges proven executable count, and a block
// param is the meet of the args its executable incoming edges pass. Pure ops fold with
// constfold's foldValue on a scratch copy, so the folding rules are constfold's. A call of
// $rt_arr_dim or $rt_arr_mul with constant operands whose result lies in 0..rtlib.MaxLen is that
// constant; every other call, every load and the params of the entry block are bottom.
//
// The rewrite turns constant values into constants in place, replaces a constant param that is
// still used by a constant at the top of its block, turns an If or Switch on a constant into a
// jump and removes the blocks that no executable edge reaches. Checks stay: their operands may
// become constants, and constfold, next in the round, drops the ones that pass.
func sccp(_ *passCtx, f *ir.Func) bool {
	nb := f.NextBlockID()
	edgeBase := make([]int, nb)
	for i := range edgeBase {
		edgeBase[i] = -1
	}
	var edgeBaseExt map[*ir.Block]int
	totalEdges := 0
	for _, b := range f.Blocks {
		if uint(b.ID) < uint(nb) && edgeBase[b.ID] < 0 {
			edgeBase[b.ID] = totalEdges
		} else {
			if edgeBaseExt == nil {
				edgeBaseExt = map[*ir.Block]int{}
			}
			edgeBaseExt[b] = totalEdges
		}
		totalEdges += len(b.Term.Succs)
	}
	s := &sccpSolver{
		uses:        analysis.NewUseTable(f),
		lat:         make([]sccpLat, f.NextValueID()),
		exec:        make([]bool, nb),
		edgeBase:    edgeBase,
		edgeBaseExt: edgeBaseExt,
		edgeExec:    make([]bool, totalEdges),
	}
	s.solve(f.Entry())
	changed := false
	// Params first: Replace writes into operand slots, and the in-place rewrite below drops the
	// operands of the values it turns into constants.
	for _, b := range f.Blocks {
		if !s.isExec(b) {
			continue
		}
		at := 0
		for _, p := range b.Params {
			l := s.get(p)
			if l.kind != sccpConst || len(s.uses.Of(p)) == 0 {
				continue
			}
			c := b.InsertValue(at, l.op, p.Type)
			sccpSet(c, l)
			s.uses.Replace(p, c)
			at++
			changed = true
		}
	}
	for _, b := range f.Blocks {
		if !s.isExec(b) {
			continue
		}
		for _, v := range b.Values {
			if l := s.get(v); l.kind == sccpConst && !isConst(v) {
				v.Func, v.Heap, v.Global, v.Sym = nil, nil, nil, ""
				sccpSet(v, l)
				changed = true
			}
		}
		t := &b.Term
		if t.Kind != ir.TermIf && t.Kind != ir.TermSwitch {
			continue
		}
		if c := s.get(t.Cond); c.kind == sccpConst {
			e := t.Succs[sccpPick(t, c.i)]
			b.SetJump(e.To, e.Args...)
			changed = true
		}
	}
	n := len(f.Blocks)
	for _, b := range f.Blocks {
		if !s.isExec(b) {
			f.RemoveUnreachable()
			break
		}
	}
	return changed || len(f.Blocks) != n
}

// solve runs both worklists to the fixed point, starting from the entry block, whose params
// (the function's arguments) are bottom.
func (s *sccpSolver) solve(entry *ir.Block) {
	s.setExec(entry)
	for _, p := range entry.Params {
		s.setLat(p, sccpBot)
	}
	s.blocks = append(s.blocks, entry)
	for len(s.blocks) > 0 || len(s.vals) > 0 {
		if n := len(s.blocks); n > 0 {
			b := s.blocks[n-1]
			s.blocks = s.blocks[:n-1]
			for _, v := range b.Values {
				s.eval(v)
			}
			s.term(b)
			continue
		}
		v := s.vals[len(s.vals)-1]
		s.vals = s.vals[:len(s.vals)-1]
		for _, u := range s.uses.Of(v) {
			s.use(v, u)
		}
	}
}

// use revisits operand slot u after the value of v went down.
func (s *sccpSolver) use(v *ir.Value, u analysis.Use) {
	switch u.Kind {
	case analysis.UseArg:
		if s.isExec(u.Block) {
			s.eval(u.User)
		}
	case analysis.UseCond:
		if s.isExec(u.Block) {
			s.term(u.Block)
		}
	case analysis.UseEdge:
		if s.isEdgeExec(u.Block, u.Succ) {
			s.lower(u.Block.Term.Succs[u.Succ].To.Params[u.Index], s.get(v))
		}
	}
}

// eval lowers v to the value its op gives now; void values carry no lattice value.
func (s *sccpSolver) eval(v *ir.Value) {
	if v.Type.Kind != ir.KVoid {
		s.lower(v, s.value(v))
	}
}

// lower meets the value of v with x and queues v when that changed it.
func (s *sccpSolver) lower(v *ir.Value, x sccpLat) {
	old := s.get(v)
	if n := sccpMeet(old, x); n != old {
		s.setLat(v, n)
		s.vals = append(s.vals, v)
	}
}

// get is the current lattice value of v: a constant is itself, anything not seen yet is top.
func (s *sccpSolver) get(v *ir.Value) sccpLat {
	if isConst(v) {
		return sccpConstOf(v)
	}
	return s.getLat(v)
}

// value is the transfer function of v.
func (s *sccpSolver) value(v *ir.Value) sccpLat {
	switch {
	case isConst(v):
		return sccpConstOf(v)
	case !v.Type.IsInt() && !v.Type.IsFloat():
		return sccpBot
	case v.Op == ir.OpCopy:
		return s.get(v.Args[0])
	case v.Op == ir.OpCall:
		return s.call(v)
	case analysis.Pure(v):
		return s.fold(v)
	}
	return sccpBot
}

// fold evaluates pure v with foldValue on a scratch copy (change request C2-1). A top operand
// makes the result top. A constant operand becomes a fresh constant and a bottom operand an
// opaque param, so the rules that need only some constant operands (Select on a constant
// condition, the integer identities) still apply. A constant scratch is that constant, a copy
// of operand k is operand k's value, anything else is bottom.
func (s *sccpSolver) fold(v *ir.Value) sccpLat {
	n := len(v.Args)
	var args []*ir.Value
	var x *ir.Value
	if n <= len(s.scratchArgs) {
		for i, a := range v.Args {
			switch l := s.get(a); l.kind {
			case sccpTop:
				return sccpLat{}
			case sccpConst:
				s.scratchArgs[i] = ir.Value{Op: l.op, Type: a.Type, AuxInt: l.i, AuxF: math.Float64frombits(l.f)}
			default:
				s.scratchArgs[i] = ir.Value{Op: ir.OpParam, Type: a.Type}
			}
			s.scratchPtrs[i] = &s.scratchArgs[i]
		}
		args = s.scratchPtrs[:n]
		s.scratchVal = ir.Value{Op: v.Op, Type: v.Type, AuxInt: v.AuxInt, AuxF: v.AuxF, Heap: v.Heap, Args: args}
		x = &s.scratchVal
	} else {
		args = make([]*ir.Value, n)
		for i, a := range v.Args {
			switch l := s.get(a); l.kind {
			case sccpTop:
				return sccpLat{}
			case sccpConst:
				args[i] = &ir.Value{Op: l.op, Type: a.Type, AuxInt: l.i, AuxF: math.Float64frombits(l.f)}
			default:
				args[i] = &ir.Value{Op: ir.OpParam, Type: a.Type}
			}
		}
		x = &ir.Value{Op: v.Op, Type: v.Type, AuxInt: v.AuxInt, AuxF: v.AuxF, Heap: v.Heap, Args: args}
	}
	if !foldValue(x) {
		return sccpBot
	}
	if isConst(x) {
		return sccpConstOf(x)
	}
	if x.Op == ir.OpCopy {
		for i, a := range args {
			if x.Args[0] == a {
				return s.get(v.Args[i])
			}
		}
	}
	return sccpBot
}

// call folds $rt_arr_dim(lb, ub, stmt) to ub-lb+1 and $rt_arr_mul(c, n, stmt) to c*n when both
// operands are constant and the result lies in 0..rtlib.MaxLen. Outside that range the call
// raises (error 9 or 7), so it stays.
func (s *sccpSolver) call(v *ir.Value) sccpLat {
	g := v.Func
	if g == nil || g.Kind != ir.FuncRtlib || len(v.Args) != 3 || v.Type.Kind != ir.KI32 {
		return sccpBot
	}
	mul := g.Name == "$rt_arr_mul"
	if !mul && g.Name != "$rt_arr_dim" {
		return sccpBot
	}
	x, y := s.get(v.Args[0]), s.get(v.Args[1])
	if x.kind == sccpTop || y.kind == sccpTop {
		return sccpLat{}
	}
	if x.kind != sccpConst || y.kind != sccpConst || x.op != ir.OpConstI32 || y.op != ir.OpConstI32 {
		return sccpBot
	}
	a, b := int64(int32(x.i)), int64(int32(y.i))
	n := b - a + 1
	if mul {
		n = a * b
	}
	if n < 0 || n > rtlib.MaxLen {
		return sccpBot
	}
	return sccpLat{kind: sccpConst, op: ir.OpConstI32, i: n}
}

// term marks the edges the terminator of b may take: the chosen one of an If or Switch on a
// constant, else all of them.
func (s *sccpSolver) term(b *ir.Block) {
	t := &b.Term
	if t.Kind == ir.TermIf || t.Kind == ir.TermSwitch {
		if c := s.get(t.Cond); c.kind == sccpConst {
			s.markEdge(b, sccpPick(t, c.i))
			return
		}
	}
	for i := range t.Succs {
		s.markEdge(b, i)
	}
}

// markEdge makes successor i of b executable: the params of the target meet the edge args, and
// a target reached for the first time is queued.
func (s *sccpSolver) markEdge(b *ir.Block, i int) {
	if !s.markEdgeExec(b, i) {
		return
	}
	e := b.Term.Succs[i]
	for j, p := range e.To.Params {
		s.lower(p, s.get(e.Args[j]))
	}
	if !s.isExec(e.To) {
		s.setExec(e.To)
		s.blocks = append(s.blocks, e.To)
	}
}

// sccpMeet is the greatest lower bound of a and b.
func sccpMeet(a, b sccpLat) sccpLat {
	switch {
	case a.kind == sccpTop:
		return b
	case b.kind == sccpTop, a == b:
		return a
	}
	return sccpBot
}

// sccpConstOf is the lattice value of constant c.
func sccpConstOf(c *ir.Value) sccpLat {
	return sccpLat{kind: sccpConst, op: c.Op, i: c.AuxInt, f: math.Float64bits(c.AuxF)}
}

// sccpSet turns v into the constant l with constfold's setInt or setFloat.
func sccpSet(v *ir.Value, l sccpLat) {
	if l.op == ir.OpConstF32 || l.op == ir.OpConstF64 {
		setFloat(v, math.Float64frombits(l.f))
		return
	}
	setInt(v, l.i)
}

// sccpPick is the successor an If or Switch takes on the constant c, as foldTerm picks it.
func sccpPick(t *ir.Terminator, c int64) int {
	if t.Kind == ir.TermIf {
		if c != 0 {
			return 0
		}
		return 1
	}
	if c >= 0 && c < int64(len(t.Succs)-1) {
		return int(c)
	}
	return len(t.Succs) - 1
}
