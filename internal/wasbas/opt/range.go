package opt

import (
	"math"
	"math/bits"

	"aurago/internal/wasbas/analysis"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/rtlib"
)

// Limits: lin and the branch decoding look rangeDepth values deep, a linear form has at most
// rangeAtoms atoms, a proof tries at most rangeFacts facts (most recent first), and the pair
// rule scans rangeScan values for a length load.
const (
	rangeDepth = 8
	rangeAtoms = 4
	rangeFacts = 64
	rangeScan  = 64
)

// rangeIv is the closed interval [lo, hi] of signed values.
type rangeIv struct{ lo, hi int64 }

// rangeFact says val(x) - val(y) <= c over the integers.
type rangeFact struct {
	x, y *ir.Value
	c    int64
}

// rangeTerm is c * val(v).
type rangeTerm struct {
	v *ir.Value
	c int64
}

// rangeLin is the linear form sum(terms) + k. Add, Sub, Neg and Mul wrap, so a value is
// congruent to its form modulo 2^width; it equals the form when the form's interval fits its
// type (change request C5-1).
type rangeLin struct {
	terms []rangeTerm
	k     int64
}

// rangeEdge is successor i of block b.
type rangeEdge struct {
	b *ir.Block
	i int
}

// rangeUndo restores one scoped refinement, or removes one non-null mark when null is set.
type rangeUndo struct {
	v    *ir.Value
	old  rangeIv
	had  bool
	null bool
}

// rangeFold turns v into the constant k.
type rangeFold struct {
	v *ir.Value
	k int64
}

// rangeCond gives the TermIf of b the constant condition k.
type rangeCond struct {
	b *ir.Block
	k int64
}

// rangeState is one run of range over one function. base holds the interval of each integer
// value at its own block. ref, nonNull and facts are scoped to the dominator subtree of the
// block that made them. pinned holds the overflow checks an induction variable relies on.
type rangeState struct {
	pc        *passCtx
	f         *ir.Func
	dom       *ir.DomTree
	heads     map[*ir.Block]*analysis.Loop
	preds     map[*ir.Block][]rangeEdge
	edges     map[rangeEdge][]rangeIv
	base      map[*ir.Value]rangeIv
	ref       map[*ir.Value]rangeIv
	nonNull   map[*ir.Value]bool
	nn        map[*ir.Value]bool
	undo      []rangeUndo
	facts     []rangeFact
	lins      map[*ir.Value]*rangeLin
	catchable bool
	pairs     map[*ir.Value]*ir.Value
	paired    map[*ir.Block]bool
	pinned    map[*ir.Value]bool
	drop      map[*ir.Value]bool
	konst     map[*ir.Value]bool
	folds     []rangeFold
	conds     []rangeCond
	reduce    map[*ir.Value]bool
}

// rangeChecks removes checks that cannot fail and folds integer compares and branch conditions
// that the operand ranges decide (Part 0 §5.5 with change requests C5-1 and C5-2). It walks the
// dominator tree once and applies its decisions afterwards.
func rangeChecks(pc *passCtx, f *ir.Func) bool {
	if !rangeWorth(f) {
		return false
	}
	fo := analysis.Loops(f)
	if fo.Irreducible {
		return false
	}
	s := &rangeState{pc: pc, f: f, dom: fo.Dom}
	s.heads = map[*ir.Block]*analysis.Loop{}
	s.preds = map[*ir.Block][]rangeEdge{}
	s.edges = map[rangeEdge][]rangeIv{}
	s.base = map[*ir.Value]rangeIv{}
	s.ref = map[*ir.Value]rangeIv{}
	s.nonNull = map[*ir.Value]bool{}
	s.lins = map[*ir.Value]*rangeLin{}
	s.catchable = sbCatchable(pc.m)
	s.pairs = map[*ir.Value]*ir.Value{}
	s.paired = map[*ir.Block]bool{}
	s.pinned = map[*ir.Value]bool{}
	s.drop = map[*ir.Value]bool{}
	s.konst = map[*ir.Value]bool{}
	s.reduce = map[*ir.Value]bool{}
	for _, l := range fo.Loops {
		s.heads[l.Header] = l
	}
	for _, b := range f.RPO() {
		for i, e := range b.Term.Succs {
			s.preds[e.To] = append(s.preds[e.To], rangeEdge{b, i})
		}
	}
	s.walk()
	packed := pc.o.PackArrays && s.packPrivateArrays()
	return s.apply() || packed
}

// walk visits the dominator tree depth first with the children in reverse postorder, so every
// predecessor of a block that is not a loop header is visited before the block.
func (s *rangeState) walk() {
	type frame struct {
		b     *ir.Block
		kid   int
		undo  int
		facts int
	}
	entry := s.f.Entry()
	stack := []frame{{b: entry, undo: len(s.undo), facts: len(s.facts)}}
	s.enter(entry)
	for len(stack) > 0 {
		top := &stack[len(stack)-1]
		kids := s.dom.Children(top.b)
		if top.kid < len(kids) {
			c := kids[top.kid]
			top.kid++
			stack = append(stack, frame{b: c, undo: len(s.undo), facts: len(s.facts)})
			s.enter(c)
			continue
		}
		s.rollback(top.undo)
		s.facts = s.facts[:top.facts]
		stack = stack[:len(stack)-1]
	}
}

// enter computes the params of b, applies the branch into b, visits its values and records the
// intervals of its outgoing edge args.
func (s *rangeState) enter(b *ir.Block) {
	switch l := s.heads[b]; {
	case l != nil:
		s.header(b, l)
	case b != s.f.Entry():
		s.join(b)
	}
	s.branch(b)
	for _, v := range b.Values {
		s.value(v)
	}
	s.exit(b)
}

// join gives each integer param of b the hull of its incoming arg intervals.
func (s *rangeState) join(b *ir.Block) {
	for k, p := range b.Params {
		if r, ok := s.union(s.preds[b], k); ok && rangeInt(p.Type) {
			s.base[p] = r
		}
	}
}

// union is the hull of the intervals that edges pass for param k; false when there is no edge or
// an edge has not been visited.
func (s *rangeState) union(edges []rangeEdge, k int) (rangeIv, bool) {
	var r rangeIv
	for i, e := range edges {
		ivs, ok := s.edges[e]
		if !ok || k >= len(ivs) {
			return rangeIv{}, false
		}
		if i == 0 {
			r = ivs[k]
		} else {
			r = rangeIv{min(r.lo, ivs[k].lo), max(r.hi, ivs[k].hi)}
		}
	}
	return r, len(edges) > 0
}

// header computes the params of loop header h. A param every latch passes back unchanged gets
// the hull of its start values (first, so a Select condition is known when decoding the test);
// any other param is tried as an induction variable.
func (s *rangeState) header(h *ir.Block, l *analysis.Loop) {
	var out, back []rangeEdge
	for _, e := range s.preds[h] {
		if l.Contains(e.b) {
			back = append(back, e)
		} else {
			out = append(out, e)
		}
	}
	body, truth := s.bodySide(h, l)
	for pass := 0; pass < 2; pass++ {
		for k, p := range h.Params {
			if !rangeInt(p.Type) {
				continue
			}
			self := true
			for _, e := range back {
				self = self && rangeArg(e, k) == p
			}
			if self != (pass == 0) {
				continue
			}
			start, ok := s.union(out, k)
			switch {
			case !ok:
			case self:
				s.base[p] = start
			default:
				s.induction(l, p, k, start, out, back, body, truth)
			}
		}
	}
}

// induction widens header param p to [start.lo, max] (or [min, start.hi]) when every latch edge
// passes p, p + s, s + p or p - s with a step of one sign that is constant or defined outside l,
// and no edge can wrap (change request C5-1): the header test bounds p (bounded), or an overflow
// check guards the add (guard, then pinned). With a single start value st it adds the fact
// st - p <= 0 (p - st <= 0 when p decreases).
func (s *rangeState) induction(l *analysis.Loop, p *ir.Value, k int, start rangeIv, out, back []rangeEdge, body *ir.Block, truth bool) {
	dir := 0
	var guards []*ir.Value
	for _, e := range back {
		a := rangeArg(e, k)
		if a == p {
			continue
		}
		d, step := s.step(l, p, a)
		if d == 0 || (dir != 0 && d != dir) {
			return
		}
		dir = d
		if s.bounded(l, p, d, step, e, body, truth) {
			continue
		}
		g := s.guard(a)
		if g == nil {
			return
		}
		guards = append(guards, g)
	}
	if dir == 0 {
		return
	}
	for _, g := range guards {
		s.pinned[g] = true
	}
	st := rangeArg(out[0], k)
	for _, e := range out[1:] {
		if rangeArg(e, k) != st {
			st = nil
		}
	}
	lo, hi := rangeFull(p.Type)
	if dir > 0 {
		s.base[p] = rangeIv{start.lo, hi}
		if st != nil {
			s.facts = append(s.facts, rangeFact{st, p, 0})
		}
		return
	}
	s.base[p] = rangeIv{lo, start.hi}
	if st != nil {
		s.facts = append(s.facts, rangeFact{p, st, 0})
	}
}

// step returns the direction and the step interval of latch arg a for param p.
func (s *rangeState) step(l *analysis.Loop, p, a *ir.Value) (int, rangeIv) {
	if (a.Op != ir.OpAdd && a.Op != ir.OpSub) || len(a.Args) != 2 {
		return 0, rangeIv{}
	}
	x := a.Args[1]
	switch {
	case a.Args[0] == p:
	case a.Op == ir.OpAdd && a.Args[1] == p:
		x = a.Args[0]
	default:
		return 0, rangeIv{}
	}
	if x == p || !rangeOutside(l, x) {
		return 0, rangeIv{}
	}
	d, _ := s.iv(x)
	if a.Op == ir.OpSub {
		var ok bool
		if d, ok = rangeNeg(d); !ok {
			return 0, rangeIv{}
		}
	}
	switch {
	case d.lo > 0:
		return 1, d
	case d.hi < 0:
		return -1, d
	}
	return 0, rangeIv{}
}

// bounded reports that latch edge e cannot wrap p: e leaves a block that the body successor of
// the header test dominates, and the test bounds p there by a value defined outside l with room
// for the step (change request C5-1, case i-a).
func (s *rangeState) bounded(l *analysis.Loop, p *ir.Value, d int, step rangeIv, e rangeEdge, body *ir.Block, truth bool) bool {
	if body == nil || !s.dom.Dominates(body, e.b) {
		return false
	}
	lo, hi := rangeFull(p.Type)
	for _, r := range s.rels(l.Header.Term.Cond, truth, 0, nil) {
		if d > 0 && r.x == p && r.y != p && rangeOutside(l, r.y) {
			y, _ := s.iv(r.y)
			top, ok1 := rangeAdd(y.hi, r.c)
			end, ok2 := rangeAdd(top, step.hi)
			if ok1 && ok2 && end <= hi {
				return true
			}
		}
		if d < 0 && r.y == p && r.x != p && rangeOutside(l, r.x) {
			x, _ := s.iv(r.x)
			bot, ok1 := rangeSub(x.lo, r.c)
			end, ok2 := rangeAdd(bot, step.lo)
			if ok1 && ok2 && end >= lo {
				return true
			}
		}
	}
	return false
}

// guard returns the overflow check that proves latch arg a = x + y (or x - y) does not wrap: a
// CheckOverflow of the same kind and operands earlier in a's block, or the TestOverflow whose
// false edge is the only way into a's block (change request C5-1, case i-c).
func (s *rangeState) guard(a *ir.Value) *ir.Value {
	kind := ir.ArithAdd
	if a.Op == ir.OpSub {
		kind = ir.ArithSub
	}
	same := func(c *ir.Value) bool {
		if ir.ArithKind(c.AuxInt) != kind || len(c.Args) < 2 {
			return false
		}
		x, y := c.Args[0], c.Args[1]
		if rangeSame(x, a.Args[0]) && rangeSame(y, a.Args[1]) {
			return true
		}
		return kind == ir.ArithAdd && rangeSame(x, a.Args[1]) && rangeSame(y, a.Args[0])
	}
	b := a.Block
	for _, v := range b.Values {
		if v == a {
			break
		}
		if v.Op == ir.OpCheckOverflow && same(v) {
			return v
		}
	}
	if in := s.preds[b]; len(in) == 1 && in[0].i == 1 {
		t := in[0].b.Term
		if t.Kind == ir.TermIf && t.Succs[0].To != b && t.Cond != nil && t.Cond.Op == ir.OpTestOverflow && same(t.Cond) {
			return t.Cond
		}
	}
	return nil
}

// bodySide returns the successor of h's TermIf inside l and the truth value of the condition on
// that edge, when that edge is the successor's only way in.
func (s *rangeState) bodySide(h *ir.Block, l *analysis.Loop) (*ir.Block, bool) {
	t := h.Term
	if t.Kind != ir.TermIf || t.Cond == nil || len(t.Succs) != 2 {
		return nil, false
	}
	in0, in1 := l.Contains(t.Succs[0].To), l.Contains(t.Succs[1].To)
	if in0 == in1 {
		return nil, false
	}
	b := t.Succs[1].To
	if in0 {
		b = t.Succs[0].To
	}
	if len(s.preds[b]) != 1 {
		return nil, false
	}
	return b, in0
}

// branch applies the condition of the TermIf edge that is b's only way in: the condition is
// non-zero or zero, the compares it implies narrow their operands and become facts, and the
// false edge of a TestNull marks its ref non-null.
func (s *rangeState) branch(b *ir.Block) {
	in := s.preds[b]
	if len(in) != 1 {
		return
	}
	t := in[0].b.Term
	if t.Kind != ir.TermIf || t.Cond == nil || t.Succs[0].To == t.Succs[1].To {
		return
	}
	truth, c := in[0].i == 0, t.Cond
	if !truth && c.Op == ir.OpTestNull && len(c.Args) == 1 {
		s.markNonNull(c.Args[0])
	}
	if r, ok := s.iv(c); ok {
		if !truth {
			s.refine(c, rangeIv{max(r.lo, 0), min(r.hi, 0)})
		} else if r.lo >= 0 {
			s.refine(c, rangeIv{max(r.lo, 1), r.hi})
		}
	}
	for _, r := range s.rels(c, truth, 0, nil) {
		s.relate(r)
	}
}

// rels appends the relations x - y <= c that c != 0 (truth) or c == 0 implies, through Copy,
// a Select with a known condition, And (true), Or (false) and signed integer compares.
func (s *rangeState) rels(c *ir.Value, truth bool, depth int, out []rangeFact) []rangeFact {
	if c == nil || depth > rangeDepth {
		return out
	}
	switch c.Op {
	case ir.OpCopy:
		return s.rels(c.Args[0], truth, depth+1, out)
	case ir.OpSelect:
		k, _ := s.iv(c.Args[0])
		switch {
		case k.lo > 0 || k.hi < 0:
			return s.rels(c.Args[1], truth, depth+1, out)
		case k.lo == 0 && k.hi == 0:
			return s.rels(c.Args[2], truth, depth+1, out)
		}
	case ir.OpNeg:
		// -x != 0 exactly when x != 0, also at -2^31, where -x wraps to x itself.
		if rangeInt(c.Type) {
			return s.rels(c.Args[0], truth, depth+1, out)
		}
	case ir.OpNot:
		// ^x is 0 exactly when x == -1, so for x in [-1, 0] it is non-zero exactly when x == 0.
		if x, ok := s.iv(c.Args[0]); ok && rangeBool(x) {
			return s.rels(c.Args[0], !truth, depth+1, out)
		}
	case ir.OpAnd:
		if truth {
			out = s.rels(c.Args[0], true, depth+1, out)
			return s.rels(c.Args[1], true, depth+1, out)
		}
	case ir.OpOr:
		if !truth {
			out = s.rels(c.Args[0], false, depth+1, out)
			return s.rels(c.Args[1], false, depth+1, out)
		}
	case ir.OpEq, ir.OpNe, ir.OpLt, ir.OpLe, ir.OpGt, ir.OpGe:
		x, y := c.Args[0], c.Args[1]
		if !rangeInt(x.Type) {
			break
		}
		if z, k := rangeConstOK(y); k && z == 0 && (c.Op == ir.OpEq || c.Op == ir.OpNe) {
			// x != 0 and x == 0 are exact, so a condition inside x gives its facts too.
			out = s.rels(x, truth == (c.Op == ir.OpNe), depth+1, out)
		}
		op := c.Op
		if !truth {
			op = rangeNot(op)
		}
		switch op {
		case ir.OpLt:
			out = append(out, rangeFact{x, y, -1})
		case ir.OpLe:
			out = append(out, rangeFact{x, y, 0})
		case ir.OpGt:
			out = append(out, rangeFact{y, x, -1})
		case ir.OpGe:
			out = append(out, rangeFact{y, x, 0})
		case ir.OpEq:
			out = append(out, rangeFact{x, y, 0}, rangeFact{y, x, 0})
		}
	}
	return out
}

// relate applies x - y <= c: it narrows both intervals and records the fact.
func (s *rangeState) relate(r rangeFact) {
	x, _ := s.iv(r.x)
	y, _ := s.iv(r.y)
	if _, k := rangeConstOK(r.x); !k {
		if top, ok := rangeAdd(y.hi, r.c); ok && top < x.hi {
			s.refine(r.x, rangeIv{x.lo, top})
		}
	}
	if _, k := rangeConstOK(r.y); !k {
		if bot, ok := rangeSub(x.lo, r.c); ok && bot > y.lo {
			s.refine(r.y, rangeIv{bot, y.hi})
		}
	}
	s.facts = append(s.facts, r)
}

// refine sets the scoped interval of v; an empty interval (dead branch) keeps the old one.
func (s *rangeState) refine(v *ir.Value, r rangeIv) {
	if r.lo > r.hi {
		return
	}
	old, had := s.ref[v]
	s.undo = append(s.undo, rangeUndo{v: v, old: old, had: had})
	s.ref[v] = r
}

// markNonNull records that v is not null in the current scope.
func (s *rangeState) markNonNull(v *ir.Value) {
	if s.nonNull[v] {
		return
	}
	s.undo = append(s.undo, rangeUndo{v: v, null: true})
	s.nonNull[v] = true
}

// rollback undoes the scoped changes made after the undo log had n entries.
func (s *rangeState) rollback(n int) {
	for len(s.undo) > n {
		u := s.undo[len(s.undo)-1]
		s.undo = s.undo[:len(s.undo)-1]
		switch {
		case u.null:
			delete(s.nonNull, u.v)
		case u.had:
			s.ref[u.v] = u.old
		default:
			delete(s.ref, u.v)
		}
	}
}

// value computes the interval of v and decides its check, test or compare.
func (s *rangeState) value(v *ir.Value) {
	if rangeInt(v.Type) {
		s.base[v] = s.eval(v)
	}
	switch {
	case v.Op == ir.OpI2F && s.pc.exactI32 != nil && v.Type.Kind == ir.KF32 && v.Args[0].Type.Kind == ir.KI32:
		// Record the proof here, while loop bounds dominate this conversion.
		// A later rewrite must still use the same integer source.
		x, _ := s.iv(v.Args[0])
		if x.lo >= -(1<<24) && x.hi <= 1<<24 {
			s.pc.exactI32[v] = v.Args[0]
		} else {
			delete(s.pc.exactI32, v)
		}
	case v.Op == ir.OpDivS || v.Op == ir.OpRemS:
		if d, ok := rangeConstOK(v.Args[1]); ok && d > 1 && d&(d-1) == 0 {
			if x, ok := s.iv(v.Args[0]); ok && x.lo >= 0 {
				s.reduce[v] = true
			}
		}
	case v.Op >= ir.OpCheckBounds && v.Op <= ir.OpCheckNarrow:
		if len(v.Args) > 0 && !s.pinned[v] && s.proven(v.Op, v.AuxInt, v.Args[:len(v.Args)-1]) {
			s.drop[v] = true
		}
		if v.Op == ir.OpCheckNull && len(v.Args) > 0 {
			s.markNonNull(v.Args[0])
		}
		if v.Op == ir.OpCheckNarrow && s.pc.exactI32 != nil && !s.catchable {
			// A successful narrowing check also bounds a later i2f. Keep
			// the fact scoped to instructions dominated by this check.
			lo, hi := ir.NarrowKind(v.AuxInt).Range()
			x, _ := s.iv(v.Args[0])
			s.refine(v.Args[0], rangeIv{max(x.lo, lo), min(x.hi, hi)})
		}
	case s.rangeIsDim(v):
		s.refineDim(v)
	case v.Op >= ir.OpTestBounds && v.Op <= ir.OpTestNarrow:
		c, _ := ir.CheckOf(v.Op)
		if !s.pinned[v] && s.proven(c, v.AuxInt, v.Args) {
			s.base[v] = rangeIv{0, 0}
			s.folds = append(s.folds, rangeFold{v, 0})
			s.konst[v] = true
		}
	case rangeCmp(v):
		if r := s.base[v]; r.lo == r.hi {
			s.folds = append(s.folds, rangeFold{v, r.lo})
			s.konst[v] = true
		}
	}
}

// proven reports that check op of kind aux cannot fail on args (the operands without stmt).
func (s *rangeState) proven(op ir.Op, aux int64, args []*ir.Value) bool {
	if len(args) == 0 {
		return false
	}
	if op == ir.OpCheckNull {
		return s.nnMap()[args[0]] || s.nonNull[args[0]]
	}
	x, ok := s.iv(args[0])
	if !ok {
		return false
	}
	switch op {
	case ir.OpCheckBounds:
		return len(args) == 2 && s.inBounds(args[0], args[1])
	case ir.OpCheckDivZero:
		return x.lo > 0 || x.hi < 0
	case ir.OpCheckNarrow:
		lo, hi := ir.NarrowKind(aux).Range()
		return x.lo >= lo && x.hi <= hi
	case ir.OpCheckOverflow:
		return s.noOverflow(ir.ArithKind(aux), args, x)
	}
	return false
}

// noOverflow reports that the checked operation of kind k on args (x = interval of args[0])
// fits its type.
func (s *rangeState) noOverflow(k ir.ArithKind, args []*ir.Value, x rangeIv) bool {
	lo, hi := rangeFull(args[0].Type)
	var r rangeIv
	ok := false
	switch k {
	case ir.ArithNeg:
		r, ok = rangeNeg(x)
	case ir.ArithAbs:
		return x.lo > lo
	default:
		if len(args) < 2 {
			return false
		}
		y, _ := s.iv(args[1])
		switch k {
		case ir.ArithAdd:
			r, ok = rangeIvAdd(x, y)
		case ir.ArithSub:
			r, ok = rangeIvSub(x, y)
		case ir.ArithMul:
			r, ok = rangeIvMul(x, y)
		case ir.ArithDivS:
			return y.lo > -1 || y.hi < -1 || x.lo > lo
		}
	}
	return ok && r.lo >= lo && r.hi <= hi
}

// inBounds proves that 0 <= idx < n as unsigned values: by intervals, or with D = lin(idx) by
// proving 0 <= D and D <= n - 1 over the integers, which pins idx to D (change request C5-1).
func (s *rangeState) inBounds(idx, n *ir.Value) bool {
	i, _ := s.iv(idx)
	m, _ := s.iv(n)
	if i.lo >= 0 && i.hi < m.lo {
		return true
	}
	d := s.lin(idx)
	low := rangeSum(d, -1, nil, 0)
	high := rangeSum(d, 1, s.form(n), -1)
	return low != nil && high != nil && s.prove(low, 0) && s.prove(high, -1)
}

// prove shows g <= k over the integers: by g's interval, or by one fact x - y <= c in scope that
// shares an atom with g, when interval(g - (x - y)).hi + c <= k.
func (s *rangeState) prove(g *rangeLin, k int64) bool {
	if r, ok := s.ivLin(g); ok && r.hi <= k {
		return true
	}
	tried := 0
	for i := len(s.facts) - 1; i >= 0 && tried < rangeFacts; i-- {
		fc := s.facts[i]
		f := rangeSum(s.form(fc.x), 1, s.form(fc.y), -1)
		if f == nil || !rangeShares(g, f) {
			continue
		}
		tried++
		d := rangeSum(g, 1, f, -1)
		if d == nil {
			continue
		}
		if r, ok := s.ivLin(d); ok {
			if top, ok := rangeAdd(r.hi, fc.c); ok && top <= k {
				return true
			}
		}
	}
	return false
}

// lin is the linear form of integer value v (memoized).
func (s *rangeState) lin(v *ir.Value) *rangeLin {
	if l := s.lins[v]; l != nil {
		return l
	}
	l := s.linAt(v, 0)
	s.lins[v] = l
	return l
}

// linAt looks through Copy, Add, Sub, Neg and Mul by a constant; anything else is an atom.
func (s *rangeState) linAt(v *ir.Value, depth int) *rangeLin {
	if k, ok := rangeConstOK(v); ok {
		return &rangeLin{k: k}
	}
	var l *rangeLin
	if depth < rangeDepth {
		switch v.Op {
		case ir.OpCopy:
			l = s.linAt(v.Args[0], depth+1)
		case ir.OpAdd:
			l = rangeSum(s.linAt(v.Args[0], depth+1), 1, s.linAt(v.Args[1], depth+1), 1)
		case ir.OpSub:
			l = rangeSum(s.linAt(v.Args[0], depth+1), 1, s.linAt(v.Args[1], depth+1), -1)
		case ir.OpNeg:
			l = rangeSum(s.linAt(v.Args[0], depth+1), -1, nil, 0)
		case ir.OpCall:
			if s.rangeIsDim(v) {
				l = s.dimLin(v, depth)
			}
		case ir.OpMul:
			if k, ok := rangeConstOK(v.Args[1]); ok {
				l = rangeSum(s.linAt(v.Args[0], depth+1), k, nil, 0)
			} else if k, ok := rangeConstOK(v.Args[0]); ok {
				l = rangeSum(s.linAt(v.Args[1], depth+1), k, nil, 0)
			}
		}
	}
	if l == nil || len(l.terms) > rangeAtoms {
		return rangeAtom(v)
	}
	return l
}

// form is v's linear form when it provably equals v (its interval fits v's type), else v as a
// single atom.
func (s *rangeState) form(v *ir.Value) *rangeLin {
	l := s.lin(v)
	if r, ok := s.ivLin(l); ok {
		lo, hi := rangeFull(v.Type)
		if r.lo >= lo && r.hi <= hi {
			return l
		}
	}
	return rangeAtom(v)
}

// ivLin is the interval of a linear form over the integers, from the scoped atom intervals. A
// lower-bound load and its paired length load with equal coefficients count together as
// lb + len in [MinInt32+1, MaxInt32+1] (change request C5-2).
func (s *rangeState) ivLin(l *rangeLin) (rangeIv, bool) {
	r := rangeIv{l.k, l.k}
	add := func(x rangeIv, c int64) bool {
		y, ok := rangeScale(x, c)
		if ok {
			r, ok = rangeIvAdd(r, y)
		}
		return ok
	}
	used := make([]bool, len(l.terms))
	for i, t := range l.terms {
		w := s.pair(t.v)
		if w == nil {
			continue
		}
		for j, u := range l.terms {
			if j == i || used[i] || used[j] || u.v != w || u.c != t.c {
				continue
			}
			if !add(rangeIv{math.MinInt32 + 1, math.MaxInt32 + 1}, t.c) {
				return rangeIv{}, false
			}
			used[i], used[j] = true, true
		}
	}
	for i, t := range l.terms {
		if used[i] {
			continue
		}
		x, ok := s.iv(t.v)
		if !ok || !add(x, t.c) {
			return rangeIv{}, false
		}
	}
	return r, true
}

// pair returns the length load paired with lower-bound load v, or nil.
func (s *rangeState) pair(v *ir.Value) *ir.Value {
	if !rangeLowerBound(v) || v.Block == nil {
		return nil
	}
	if !s.paired[v.Block] {
		s.pairBlock(v.Block)
	}
	return s.pairs[v]
}

// pairBlock pairs each lower-bound load in b with the length load of the same dimension and ref
// later in b, when no value in between may write either field (change request C5-2).
func (s *rangeState) pairBlock(b *ir.Block) {
	s.paired[b] = true
	for i, v := range b.Values {
		if !rangeLowerBound(v) {
			continue
		}
		for j := i + 1; j < len(b.Values) && j <= i+rangeScan; j++ {
			w := b.Values[j]
			if w.Op == ir.OpStructGet && w.Heap == v.Heap && w.AuxInt == v.AuxInt+1 && len(w.Args) == 1 && w.Args[0] == v.Args[0] {
				s.pairs[v] = w
				break
			}
			if s.writesBounds(w, v) {
				break
			}
		}
	}
}

// writesBounds reports whether w may write the lower-bound field of lb or the length field next
// to it.
func (s *rangeState) writesBounds(w, lb *ir.Value) bool {
	e := s.pc.effects()
	for _, fl := range []int{int(lb.AuxInt), int(lb.AuxInt) + 1} {
		c := analysis.Class{Kind: analysis.ClassField, Heap: analysis.CanonField(lb.Heap, fl), Field: fl}
		if e.Writes(w, c) {
			return true
		}
	}
	return false
}

// exit records the intervals of b's outgoing edge args and folds b's branch condition when its
// interval is a single truth value.
func (s *rangeState) exit(b *ir.Block) {
	for i, e := range b.Term.Succs {
		ivs := make([]rangeIv, len(e.Args))
		for k, a := range e.Args {
			ivs[k], _ = s.iv(a)
		}
		s.edges[rangeEdge{b, i}] = ivs
	}
	c := b.Term.Cond
	if b.Term.Kind != ir.TermIf || c == nil || c.Type.Kind != ir.KI32 || s.konst[c] {
		return
	}
	if _, ok := rangeConstOK(c); ok {
		return
	}
	switch r, _ := s.iv(c); {
	case r.lo > 0 || r.hi < 0:
		s.conds = append(s.conds, rangeCond{b, 1})
	case r.lo == 0 && r.hi == 0:
		s.conds = append(s.conds, rangeCond{b, 0})
	}
}

// apply removes the proven checks and turns the decided values and conditions into constants.
func (s *rangeState) apply() bool {
	changed := false
	// Rewrite only after all interval proofs. Constants can have other
	// users, so give each shift/mask its own operand in dominance order.
	if len(s.reduce) != 0 {
		for _, b := range s.f.Blocks {
			var values []*ir.Value
			original := b.Values
			for i, v := range original {
				if s.reduce[v] {
					if values == nil {
						values = append(make([]*ir.Value, 0, len(original)+1), original[:i]...)
					}
					d, _ := rangeConstOK(v.Args[1])
					k := b.NewValue(v.Args[1].Op, v.Type)
					if v.Op == ir.OpDivS {
						v.Op, k.AuxInt = ir.OpShrU, int64(bits.TrailingZeros64(uint64(d)))
					} else {
						v.Op, k.AuxInt = ir.OpAnd, d-1
					}
					v.Args[1] = k
					values = append(values, k)
				}
				if values != nil {
					values = append(values, v)
				}
			}
			if values != nil {
				b.Values = values
				changed = true
			}
		}
	}
	if len(s.drop) > 0 {
		for _, b := range s.f.Blocks {
			if filterValues(b, func(v *ir.Value) bool { return !s.drop[v] }) {
				changed = true
			}
		}
	}
	for _, fd := range s.folds {
		setInt(fd.v, fd.k)
		changed = true
	}
	for _, c := range s.conds {
		k := c.b.NewValue(ir.OpConstI32, ir.I32)
		k.AuxInt = c.k
		c.b.Term.Cond = k
		changed = true
	}
	return changed
}

// eval is the interval of integer value v at its block.
func (s *rangeState) eval(v *ir.Value) rangeIv {
	lo, hi := rangeFull(v.Type)
	full := rangeIv{lo, hi}
	arg := func(i int) rangeIv {
		r, _ := s.iv(v.Args[i])
		return r
	}
	fit := func(r rangeIv, ok bool) rangeIv {
		if !ok || r.lo < lo || r.hi > hi {
			return full
		}
		return r
	}
	if k, ok := rangeConstOK(v); ok {
		return rangeIv{k, k}
	}
	if _, test := ir.CheckOf(v.Op); test {
		return rangeIv{0, 1}
	}
	if v.Op >= ir.OpEq && v.Op <= ir.OpGeU {
		if rangeCmp(v) {
			return s.cmpIv(v)
		}
		return rangeIv{0, 1}
	}
	switch v.Op {
	case ir.OpCopy, ir.OpExtendS:
		return arg(0)
	case ir.OpAdd:
		return fit(rangeIvAdd(arg(0), arg(1)))
	case ir.OpSub:
		return fit(rangeIvSub(arg(0), arg(1)))
	case ir.OpMul:
		return fit(rangeIvMul(arg(0), arg(1)))
	case ir.OpDivS, ir.OpRemS:
		x, y := arg(0), arg(1)
		if x.lo >= 0 && y.lo == y.hi && y.lo > 0 {
			if v.Op == ir.OpDivS {
				return rangeIv{x.lo / y.lo, x.hi / y.lo}
			}
			return rangeIv{0, min(x.hi, y.lo-1)}
		}
	case ir.OpShrU:
		x, y := arg(0), arg(1)
		if x.lo >= 0 && y.lo == y.hi && y.lo >= 0 && y.lo < 32 {
			return rangeIv{x.lo >> y.lo, x.hi >> y.lo}
		}
	case ir.OpNeg:
		return fit(rangeNeg(arg(0)))
	case ir.OpOr, ir.OpXor:
		// Bitwise on all-zero and all-one words stays all-zero or all-one: Boolean values 0 / -1.
		if x, y := arg(0), arg(1); rangeBool(x) && rangeBool(y) {
			if v.Op == ir.OpOr {
				return rangeIv{min(x.lo, y.lo), min(x.hi, y.hi)}
			}
			return rangeIv{-1, 0}
		}
	case ir.OpNot:
		if x := arg(0); rangeBool(x) {
			return rangeIv{-x.hi - 1, -x.lo - 1}
		}
	case ir.OpAnd:
		x, y := arg(0), arg(1)
		switch {
		case rangeBool(x) && rangeBool(y):
			return rangeIv{max(x.lo, y.lo), max(x.hi, y.hi)}
		case x.lo >= 0 && y.lo >= 0:
			return rangeIv{0, min(x.hi, y.hi)}
		case x.lo >= 0:
			return rangeIv{0, x.hi}
		case y.lo >= 0:
			return rangeIv{0, y.hi}
		}
	case ir.OpSelect:
		c, x, y := arg(0), arg(1), arg(2)
		switch {
		case c.lo > 0 || c.hi < 0:
			return x
		case c.lo == 0 && c.hi == 0:
			return y
		}
		return rangeIv{min(x.lo, y.lo), max(x.hi, y.hi)}
	case ir.OpExtendU:
		if x := arg(0); x.lo >= 0 {
			return x
		}
		return rangeIv{0, math.MaxUint32}
	case ir.OpWrap:
		return fit(arg(0), true)
	case ir.OpCall:
		if v.Func != nil && v.Func.Kind == ir.FuncRtlib && v.Func.Name == "$rt_arr_dim" && len(v.Args) >= 2 {
			lb, ub := arg(0), arg(1)
			a, b := max(0, ub.lo-lb.hi+1), min(rtlib.MaxLen, ub.hi-lb.lo+1)
			if a <= b {
				return rangeIv{a, b}
			}
			return rangeIv{0, rtlib.MaxLen}
		}
	case ir.OpDataLen:
		return rangeIv{0, math.MaxInt32}
	case ir.OpStructGet:
		if v.Heap != nil && v.Heap.Kind == ir.HArray && v.AuxInt >= 2 && v.AuxInt%2 == 0 {
			return rangeIv{0, rtlib.MaxLen}
		}
	}
	return full
}

// cmpIv decides an integer compare from its operand intervals: [1,1], [0,0] or [0,1]. An
// unsigned compare is decided only when both operands are non-negative.
func (s *rangeState) cmpIv(v *ir.Value) rangeIv {
	x, _ := s.iv(v.Args[0])
	y, _ := s.iv(v.Args[1])
	op := v.Op
	if op >= ir.OpLtU {
		if x.lo < 0 || y.lo < 0 {
			return rangeIv{0, 1}
		}
		op = op - ir.OpLtU + ir.OpLt
	}
	var yes, no bool
	switch op {
	case ir.OpEq:
		yes, no = x.lo == x.hi && y.lo == y.hi && x.lo == y.lo, x.hi < y.lo || y.hi < x.lo
	case ir.OpNe:
		yes, no = x.hi < y.lo || y.hi < x.lo, x.lo == x.hi && y.lo == y.hi && x.lo == y.lo
	case ir.OpLt:
		yes, no = x.hi < y.lo, x.lo >= y.hi
	case ir.OpLe:
		yes, no = x.hi <= y.lo, x.lo > y.hi
	case ir.OpGt:
		yes, no = x.lo > y.hi, x.hi <= y.lo
	case ir.OpGe:
		yes, no = x.lo >= y.hi, x.hi < y.lo
	}
	switch {
	case yes:
		return rangeIv{1, 1}
	case no:
		return rangeIv{0, 0}
	}
	return rangeIv{0, 1}
}

// iv is the interval of integer value v in the current scope; false for other types.
func (s *rangeState) iv(v *ir.Value) (rangeIv, bool) {
	if !rangeInt(v.Type) {
		return rangeIv{}, false
	}
	if r, ok := s.ref[v]; ok {
		return r, true
	}
	if r, ok := s.base[v]; ok {
		return r, true
	}
	if k, ok := rangeConstOK(v); ok {
		return rangeIv{k, k}, true
	}
	lo, hi := rangeFull(v.Type)
	return rangeIv{lo, hi}, true
}

// nnMap is analysis.NonNull(f), computed on first use.
func (s *rangeState) nnMap() map[*ir.Value]bool {
	if s.nn == nil {
		s.nn = analysis.NonNull(s.f, sbCatchable(s.pc.m), true)
	}
	return s.nn
}

// rangeWorth reports whether f has a check or test range handles, or an integer compare.
func rangeWorth(f *ir.Func) bool {
	for _, b := range f.Blocks {
		for _, v := range b.Values {
			if rangeCheck(v.Op) || rangeCmp(v) || v.Op == ir.OpDivS || v.Op == ir.OpRemS {
				return true
			}
		}
	}
	return false
}

// rangeCheck reports the check and test ops range handles (all but the F2I pair).
func rangeCheck(op ir.Op) bool {
	if c, ok := ir.CheckOf(op); ok {
		op = c
	}
	return op >= ir.OpCheckBounds && op <= ir.OpCheckNarrow && op != ir.OpCheckF2I
}

// rangeCmp reports a compare of two integers.
func rangeCmp(v *ir.Value) bool {
	return v.Op >= ir.OpEq && v.Op <= ir.OpGeU && len(v.Args) == 2 && v.Args[0].Type.IsInt()
}

// rangeLowerBound reports a load of a lower-bound field (1+2d) of an array object.
func rangeLowerBound(v *ir.Value) bool {
	return v.Op == ir.OpStructGet && v.Heap != nil && v.Heap.Kind == ir.HArray && v.AuxInt%2 == 1 && len(v.Args) == 1
}

// rangeBool: every value in r is 0 or -1.
func rangeBool(r rangeIv) bool { return r.lo >= -1 && r.hi <= 0 }

func rangeInt(t ir.Type) bool { return t.Kind == ir.KI32 || t.Kind == ir.KI64 }

func rangeFull(t ir.Type) (int64, int64) {
	if t.Kind == ir.KI32 {
		return math.MinInt32, math.MaxInt32
	}
	return math.MinInt64, math.MaxInt64
}

// rangeConstOK returns the signed value of an integer constant.
func rangeConstOK(v *ir.Value) (int64, bool) {
	switch v.Op {
	case ir.OpConstI32:
		return int64(int32(v.AuxInt)), true
	case ir.OpConstI64:
		return v.AuxInt, true
	}
	return 0, false
}

// rangeSame reports the same value or two equal integer constants of one type.
func rangeSame(x, y *ir.Value) bool {
	if x == y {
		return true
	}
	a, ok1 := rangeConstOK(x)
	b, ok2 := rangeConstOK(y)
	return ok1 && ok2 && a == b && x.Type.Kind == y.Type.Kind
}

// rangeOutside reports an integer constant or a value defined outside l.
func rangeOutside(l *analysis.Loop, v *ir.Value) bool {
	_, k := rangeConstOK(v)
	return k || !l.Contains(v.Block)
}

func rangeArg(e rangeEdge, k int) *ir.Value { return e.b.Term.Succs[e.i].Args[k] }

func rangeNot(op ir.Op) ir.Op {
	switch op {
	case ir.OpEq:
		return ir.OpNe
	case ir.OpNe:
		return ir.OpEq
	case ir.OpLt:
		return ir.OpGe
	case ir.OpLe:
		return ir.OpGt
	case ir.OpGt:
		return ir.OpLe
	case ir.OpGe:
		return ir.OpLt
	}
	return op
}

func rangeAdd(a, b int64) (int64, bool) {
	c := a + b
	return c, (b >= 0) == (c >= a)
}

func rangeSub(a, b int64) (int64, bool) {
	c := a - b
	return c, (b >= 0) == (c <= a)
}

func rangeMul(a, b int64) (int64, bool) {
	if a == 0 || b == 0 {
		return 0, true
	}
	c := a * b
	if (a == -1 && b == math.MinInt64) || (b == -1 && a == math.MinInt64) || c/b != a {
		return 0, false
	}
	return c, true
}

func rangeIvAdd(x, y rangeIv) (rangeIv, bool) {
	lo, ok1 := rangeAdd(x.lo, y.lo)
	hi, ok2 := rangeAdd(x.hi, y.hi)
	return rangeIv{lo, hi}, ok1 && ok2
}

func rangeIvSub(x, y rangeIv) (rangeIv, bool) {
	lo, ok1 := rangeSub(x.lo, y.hi)
	hi, ok2 := rangeSub(x.hi, y.lo)
	return rangeIv{lo, hi}, ok1 && ok2
}

func rangeIvMul(x, y rangeIv) (rangeIv, bool) {
	r := rangeIv{math.MaxInt64, math.MinInt64}
	for _, a := range []int64{x.lo, x.hi} {
		for _, b := range []int64{y.lo, y.hi} {
			c, ok := rangeMul(a, b)
			if !ok {
				return rangeIv{}, false
			}
			r = rangeIv{min(r.lo, c), max(r.hi, c)}
		}
	}
	return r, true
}

func rangeNeg(x rangeIv) (rangeIv, bool) {
	lo, ok1 := rangeSub(0, x.hi)
	hi, ok2 := rangeSub(0, x.lo)
	return rangeIv{lo, hi}, ok1 && ok2
}

func rangeScale(x rangeIv, c int64) (rangeIv, bool) {
	a, ok1 := rangeMul(x.lo, c)
	b, ok2 := rangeMul(x.hi, c)
	return rangeIv{min(a, b), max(a, b)}, ok1 && ok2
}

func rangeAtom(v *ir.Value) *rangeLin { return &rangeLin{terms: []rangeTerm{{v, 1}}} }

// rangeSum is ca*a + cb*b with equal atoms merged, or nil on overflow; b may be nil.
func rangeSum(a *rangeLin, ca int64, b *rangeLin, cb int64) *rangeLin {
	out := &rangeLin{}
	if !out.add(a, ca) || !out.add(b, cb) {
		return nil
	}
	return out
}

// add adds c*o to l in place; o may be nil. l must not be a memoized form.
func (l *rangeLin) add(o *rangeLin, c int64) bool {
	if o == nil {
		return true
	}
	k, ok := rangeMul(o.k, c)
	if !ok {
		return false
	}
	if l.k, ok = rangeAdd(l.k, k); !ok {
		return false
	}
	for _, t := range o.terms {
		m, ok := rangeMul(t.c, c)
		if !ok {
			return false
		}
		i := 0
		for i < len(l.terms) && l.terms[i].v != t.v {
			i++
		}
		if i == len(l.terms) {
			l.terms = append(l.terms, rangeTerm{t.v, m})
			continue
		}
		if l.terms[i].c, ok = rangeAdd(l.terms[i].c, m); !ok {
			return false
		}
		if l.terms[i].c == 0 {
			l.terms = append(l.terms[:i], l.terms[i+1:]...)
		}
	}
	return true
}

// rangeShares reports whether two forms have an atom in common.
func rangeShares(a, b *rangeLin) bool {
	for _, x := range a.terms {
		for _, y := range b.terms {
			if x.v == y.v {
				return true
			}
		}
	}
	return false
}
