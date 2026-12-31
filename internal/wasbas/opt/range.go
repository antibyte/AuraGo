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

// rangeNE says val(x) != val(y) over the integers.
type rangeNE struct {
	x, y *ir.Value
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

// rangeFKind is a lower bound on a floating-point value that also rules out NaN.
type rangeFKind uint8

const (
	rangeFUnknown rangeFKind = iota
	rangeFNonNeg             // proven !NaN && >= 0.0 (includes -0.0, +0.0, +Inf)
	rangeFPos                // proven !NaN && > 0.0  (includes +Inf, excludes +-0.0)
)

// rangeFUndo restores one scoped float lower-bound refinement.
type rangeFUndo struct {
	v   *ir.Value
	old rangeFKind
	had bool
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

// rangeCopy turns v into a copy of x.
type rangeCopy struct {
	v, x *ir.Value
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
	fedges    map[rangeEdge][]rangeFKind
	base      map[*ir.Value]rangeIv
	fbase     map[*ir.Value]rangeFKind
	ref       map[*ir.Value]rangeIv
	fref      map[*ir.Value]rangeFKind
	nonNull   map[*ir.Value]bool
	nn        map[*ir.Value]bool
	undo      []rangeUndo
	fundo     []rangeFUndo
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
	copies    []rangeCopy
	reduce    map[*ir.Value]bool
	safe      map[safeDataKey]bool
	exactI32  map[*ir.Value]*ir.Value
	writeIv    map[*ir.Value]rangeIv
	elemRange  map[*ir.Value]rangeIv
	headerHint map[*ir.Value]rangeIv
}

// rangeChecks removes checks that cannot fail and folds integer compares and branch conditions
// that the operand ranges decide (Part 0 §5.5 with change requests C5-1 and C5-2). It walks the
// dominator tree once and applies its decisions afterwards.
func rangeChecks(pc *passCtx, f *ir.Func) bool {
	commit := rangeAnalyze(pc, f)
	return commit != nil && commit()
}

// rangeAnalyze only reads pc and changes f, so it may run for several functions at once.
// The returned commit, nil when there is nothing to do, updates the shared state and reports
// whether the pass changed anything. Commits run one at a time, in m.Funcs order.
func rangeAnalyze(pc *passCtx, f *ir.Func) func() bool {
	if !rangeWorth(f, pc.exactI32 != nil) {
		return nil
	}
	fo := analysis.Loops(f)
	if fo.Irreducible {
		return nil
	}
	s := &rangeState{pc: pc, f: f, dom: fo.Dom}
	s.heads = map[*ir.Block]*analysis.Loop{}
	s.preds = map[*ir.Block][]rangeEdge{}
	s.edges = map[rangeEdge][]rangeIv{}
	s.fedges = map[rangeEdge][]rangeFKind{}
	s.base = map[*ir.Value]rangeIv{}
	s.fbase = map[*ir.Value]rangeFKind{}
	s.ref = map[*ir.Value]rangeIv{}
	s.fref = map[*ir.Value]rangeFKind{}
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
	for _, b := range fo.Dom.ReversePostorder() {
		for i, e := range b.Term.Succs {
			s.preds[e.To] = append(s.preds[e.To], rangeEdge{b, i})
		}
	}
	s.walk()
	for round := 0; round < 2; round++ {
		improved := false
		if er := s.computePrivateElemRanges(); len(er) > 0 {
			for k, v := range er {
				prev, ok := s.elemRange[k]
				if !ok || v.lo > prev.lo || v.hi < prev.hi {
					if s.elemRange == nil {
						s.elemRange = map[*ir.Value]rangeIv{}
					}
					s.elemRange[k] = v
					improved = true
				}
			}
		}
		if s.computeHeaderHints() {
			improved = true
		}
		if !improved {
			break
		}
		s.resetWalk()
		s.walk()
	}
	// Publish only this function's current proofs in the ordered commit.
	// Capture the maps rather than retaining the entire range walk.
	safe, exact := s.safe, s.exactI32
	commitFacts := func() bool {
		if exact != nil {
			pc.exactI32[f] = exact
		} else {
			delete(pc.exactI32, f)
		}
		return pc.keepSafeData(f, safe)
	}
	// Packing may add a data type to the module, so it waits for the commit. Without a
	// candidate, apply changes f alone and the state of the walk is released here.
	if pc.o.PackArrays && s.mayPack() {
		return func() bool {
			safeGrew := commitFacts()
			packed := s.packPrivateArrays()
			return s.apply() || packed || safeGrew
		}
	}
	changed := s.apply()
	return func() bool {
		safeGrew := commitFacts()
		return changed || safeGrew
	}
}

// keepSafeData stores the loads range proved safe in f for licm and reports whether there is a
// new one.
func (pc *passCtx) keepSafeData(f *ir.Func, safe map[safeDataKey]bool) bool {
	safeGrew := false
	if pc.o.LICM && (len(safe) > 0 || len(pc.safeData[f]) > 0) {
		prev := pc.safeData[f]
		for k := range safe {
			if !prev[k] {
				safeGrew = true
				break
			}
		}
		if safeGrew {
			delete(pc.clean, cleanKey{"licm", f})
		}
		if len(safe) > 0 {
			if pc.safeData == nil {
				pc.safeData = map[*ir.Func]map[safeDataKey]bool{}
			}
			pc.safeData[f] = safe
		} else {
			delete(pc.safeData, f)
		}
	}
	return safeGrew
}

// walk visits the dominator tree depth first with the children in reverse postorder, so every
// predecessor of a block that is not a loop header is visited before the block.
func (s *rangeState) walk() {
	type frame struct {
		b     *ir.Block
		kid   int
		undo  int
		fundo int
		facts int
	}
	entry := s.f.Entry()
	stack := []frame{{b: entry, undo: len(s.undo), fundo: len(s.fundo), facts: len(s.facts)}}
	s.enter(entry)
	for len(stack) > 0 {
		top := &stack[len(stack)-1]
		kids := s.dom.Children(top.b)
		if top.kid < len(kids) {
			c := kids[top.kid]
			top.kid++
			stack = append(stack, frame{b: c, undo: len(s.undo), fundo: len(s.fundo), facts: len(s.facts)})
			s.enter(c)
			continue
		}
		s.rollback(top.undo)
		s.rollbackFloat(top.fundo)
		s.facts = s.facts[:top.facts]
		stack = stack[:len(stack)-1]
	}
}

// enter computes the params of b, applies the branch into b, visits its values and records the
// intervals of its outgoing edge args.
func (s *rangeState) enter(b *ir.Block) {
	switch l := s.heads[b]; {
	case l != nil:
		if s.pc.o.LICM {
			s.recordSafeDataGets(l)
		}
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

// recordSafeDataGets records OpDataGet values inside l whose backing store and index are defined
// outside l and already proven in bounds in the pre-loop dominator scope.
func (s *rangeState) recordSafeDataGets(l *analysis.Loop) {
	ab := s.pc.arrayBounds()
	for _, lb := range l.Blocks {
		for _, v := range lb.Values {
			if v.Op != ir.OpDataGet || len(v.Args) != 2 {
				continue
			}
			data, idx := v.Args[0], v.Args[1]
			if data.Block == nil || l.Contains(data.Block) || !rangeOutside(l, idx) {
				continue
			}
			safe := false
			switch {
			case data.Op == ir.OpDataNew && len(data.Args) >= 1:
				safe = s.inBounds(idx, data.Args[0])
			case data.Op == ir.OpConstStr && data.AuxInt >= 0 && int(data.AuxInt) < len(s.pc.m.Strings):
				if i, ok := s.iv(idx); ok && i.lo >= 0 && i.hi < int64(len(s.pc.m.Strings[data.AuxInt])) {
					safe = true
				}
			default:
				if n := ab.DataLenOf(data); n >= 0 {
					if i, ok := s.iv(idx); ok && i.lo >= 0 && i.hi < int64(n) {
						safe = true
					}
				}
			}
			if safe {
				if s.safe == nil {
					s.safe = map[safeDataKey]bool{}
				}
				s.safe[safeDataKey{val: v, data: data, idx: idx, header: l.Header}] = true
			}
		}
	}
}

// join gives each integer param of b the hull of its incoming arg intervals, and each float
// param the weakest lower bound shared by all incoming args.
func (s *rangeState) join(b *ir.Block) {
	for k, p := range b.Params {
		if rangeInt(p.Type) {
			if r, ok := s.union(s.preds[b], k); ok {
				s.base[p] = r
			}
		} else if p.Type.IsFloat() {
			if fk, ok := s.unionFloat(s.preds[b], k); ok && fk != rangeFUnknown {
				s.fbase[p] = fk
			}
		}
	}
}

// unionFloat is the weakest float lower bound passed for param k on edges; false when there is no
// edge or an edge has not been visited.
func (s *rangeState) unionFloat(edges []rangeEdge, k int) (rangeFKind, bool) {
	var fk rangeFKind
	for i, e := range edges {
		fks, ok := s.fedges[e]
		if !ok || k >= len(fks) {
			return rangeFUnknown, false
		}
		if i == 0 {
			fk = fks[k]
		} else {
			fk = min(fk, fks[k])
		}
		if fk == rangeFUnknown {
			return rangeFUnknown, true
		}
	}
	return fk, len(edges) > 0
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
			if p.Type.IsFloat() {
				if pass != 0 {
					continue
				}
				self := true
				for _, e := range back {
					self = self && rangeArg(e, k) == p
				}
				if self {
					if fk, ok := s.unionFloat(out, k); ok && fk != rangeFUnknown {
						s.fbase[p] = fk
					}
				}
				continue
			}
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
	if len(s.headerHint) > 0 {
		for _, p := range h.Params {
			if !rangeInt(p.Type) {
				continue
			}
			hint, ok := s.headerHint[p]
			if !ok {
				continue
			}
			lo, hi := rangeFull(p.Type)
			cur := rangeIv{lo, hi}
			if b, ok := s.base[p]; ok {
				cur = b
			}
			n := rangeIv{max(cur.lo, hint.lo), min(cur.hi, hint.hi)}
			if n.lo <= n.hi {
				s.base[p] = n
			}
		}
	}
}

// computeHeaderHints intersects each loop header param's interval with the hull of all incoming
// predecessor edge intervals from the completed walk.
func (s *rangeState) computeHeaderHints() bool {
	improved := false
	for h := range s.heads {
		preds := s.preds[h]
		if len(preds) == 0 {
			continue
		}
		for k, p := range h.Params {
			if !rangeInt(p.Type) {
				continue
			}
			hull, ok := s.union(preds, k)
			if !ok {
				continue
			}
			lo, hi := rangeFull(p.Type)
			cur := rangeIv{lo, hi}
			if prev, ok := s.headerHint[p]; ok {
				cur = prev
			}
			n := rangeIv{max(cur.lo, hull.lo), min(cur.hi, hull.hi)}
			if n.lo <= n.hi && (n.lo > cur.lo || n.hi < cur.hi) {
				if s.headerHint == nil {
					s.headerHint = map[*ir.Value]rangeIv{}
				}
				s.headerHint[p] = n
				improved = true
			}
		}
	}
	return improved
}

// induction widens header param p to [start.lo, max] (or [min, start.hi]) when every latch edge
// passes p, p + s, s + p or p - s with a step of one sign that is constant or defined outside l,
// and no edge can wrap (change request C5-1): the header test bounds p (bounded), or an overflow
// check guards the add (guard, then pinned). With a single start value st it adds the fact
// st - p <= 0 (p - st <= 0 when p decreases).
func (s *rangeState) induction(l *analysis.Loop, p *ir.Value, k int, start rangeIv, out, back []rangeEdge, body *ir.Block, truth bool) {
	st := rangeArg(out[0], k)
	for _, e := range out[1:] {
		if rangeArg(e, k) != st {
			st = nil
		}
	}
	dir := 0
	var guards []*ir.Value
	var eqLim *ir.Value
	allEqLim := true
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
			allEqLim = false
			continue
		}
		if lim := s.boundedNE(l, p, d, step, start, st, e, body, truth); lim != nil {
			if eqLim == nil {
				eqLim = lim
			} else if eqLim != lim {
				allEqLim = false
			}
			continue
		}
		allEqLim = false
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
	lo, hi := rangeFull(p.Type)
	if dir > 0 {
		top := hi
		if allEqLim && eqLim != nil {
			if yi, ok := s.iv(eqLim); ok && yi.hi < top {
				top = yi.hi
			}
			s.facts = append(s.facts, rangeFact{p, eqLim, 0})
		}
		s.base[p] = rangeIv{start.lo, top}
		if st != nil {
			s.facts = append(s.facts, rangeFact{st, p, 0})
		}
		return
	}
	bot := lo
	if allEqLim && eqLim != nil {
		if yi, ok := s.iv(eqLim); ok && yi.lo > bot {
			bot = yi.lo
		}
		s.facts = append(s.facts, rangeFact{eqLim, p, 0})
	}
	s.base[p] = rangeIv{bot, start.hi}
	if st != nil {
		s.facts = append(s.facts, rangeFact{p, st, 0})
	}
}

// boundedNE proves that a unit-step induction variable bounded by a header != / == test against a
// loop-invariant limit y cannot wrap or cross y when start is already on the entering side of y.
func (s *rangeState) boundedNE(l *analysis.Loop, p *ir.Value, d int, step, start rangeIv, st *ir.Value, e rangeEdge, body *ir.Block, truth bool) *ir.Value {
	if body == nil || !s.dom.Dominates(body, e.b) {
		return nil
	}
	if (d > 0 && (step.lo != 1 || step.hi != 1)) || (d < 0 && (step.lo != -1 || step.hi != -1)) {
		return nil
	}
	for _, ne := range s.neLimits(l.Header.Term.Cond, truth, 0, nil) {
		x, y := ne.x, ne.y
		if y == p {
			x, y = y, x
		}
		if x != p || y == p || !rangeOutside(l, y) || y.Type.Kind != p.Type.Kind {
			continue
		}
		yi, ok := s.iv(y)
		if d > 0 && ((ok && start.hi <= yi.lo) || (st != nil && s.proveLE(st, y))) {
			return y
		}
		if d < 0 && ((ok && start.lo >= yi.hi) || (st != nil && s.proveLE(y, st))) {
			return y
		}
	}
	return nil
}

func (s *rangeState) proveLE(a, b *ir.Value) bool {
	g := rangeSum(s.form(a), 1, s.form(b), -1)
	return g != nil && s.prove(g, 0)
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
	s.refineUnsigned(c, truth, 0)
	for _, ne := range s.neLimits(c, truth, 0, nil) {
		_, c1 := rangeConstOK(ne.x)
		_, c2 := rangeConstOK(ne.y)
		if c1 && c2 {
			continue
		}
		if s.proveLE(ne.x, ne.y) {
			s.relate(rangeFact{ne.x, ne.y, -1})
		} else if s.proveLE(ne.y, ne.x) {
			s.relate(rangeFact{ne.y, ne.x, -1})
		}
	}
	s.floatBranch(c, truth, 0)
}

// neLimits appends integer disequalities x != y implied by c != 0 (truth) or c == 0.
func (s *rangeState) neLimits(c *ir.Value, truth bool, depth int, out []rangeNE) []rangeNE {
	if c == nil || depth > rangeDepth {
		return out
	}
	switch c.Op {
	case ir.OpCopy:
		return s.neLimits(c.Args[0], truth, depth+1, out)
	case ir.OpSelect:
		k, _ := s.iv(c.Args[0])
		switch {
		case k.lo > 0 || k.hi < 0:
			return s.neLimits(c.Args[1], truth, depth+1, out)
		case k.lo == 0 && k.hi == 0:
			return s.neLimits(c.Args[2], truth, depth+1, out)
		}
	case ir.OpNeg:
		if rangeInt(c.Type) {
			return s.neLimits(c.Args[0], truth, depth+1, out)
		}
	case ir.OpNot:
		if x, ok := s.iv(c.Args[0]); ok && rangeBool(x) {
			return s.neLimits(c.Args[0], !truth, depth+1, out)
		}
	case ir.OpAnd:
		if truth {
			out = s.neLimits(c.Args[0], true, depth+1, out)
			return s.neLimits(c.Args[1], true, depth+1, out)
		}
	case ir.OpOr:
		if !truth {
			out = s.neLimits(c.Args[0], false, depth+1, out)
			return s.neLimits(c.Args[1], false, depth+1, out)
		}
	case ir.OpEq, ir.OpNe:
		x, y := c.Args[0], c.Args[1]
		if !rangeInt(x.Type) {
			break
		}
		if z, k := rangeConstOK(y); k && z == 0 && (c.Op == ir.OpEq || c.Op == ir.OpNe) {
			out = s.neLimits(x, truth == (c.Op == ir.OpNe), depth+1, out)
		}
		if (c.Op == ir.OpNe && truth) || (c.Op == ir.OpEq && !truth) {
			out = append(out, rangeNE{x, y})
		}
	}
	return out
}

// refineUnsigned narrows integer values (and x in (x - lo) <u span) implied by unsigned
// comparisons in branch condition c.
func (s *rangeState) refineUnsigned(c *ir.Value, truth bool, depth int) {
	if c == nil || depth > rangeDepth {
		return
	}
	switch c.Op {
	case ir.OpCopy:
		s.refineUnsigned(c.Args[0], truth, depth+1)
	case ir.OpNeg:
		if rangeInt(c.Type) {
			s.refineUnsigned(c.Args[0], truth, depth+1)
		}
	case ir.OpNot:
		if x, ok := s.iv(c.Args[0]); ok && rangeBool(x) {
			s.refineUnsigned(c.Args[0], !truth, depth+1)
		}
	case ir.OpAnd:
		if truth {
			s.refineUnsigned(c.Args[0], true, depth+1)
			s.refineUnsigned(c.Args[1], true, depth+1)
		}
	case ir.OpOr:
		if !truth {
			s.refineUnsigned(c.Args[0], false, depth+1)
			s.refineUnsigned(c.Args[1], false, depth+1)
		}
	case ir.OpEq, ir.OpNe:
		if len(c.Args) == 2 && rangeInt(c.Args[0].Type) {
			if z, ok := rangeConstOK(c.Args[1]); ok && z == 0 {
				s.refineUnsigned(c.Args[0], truth == (c.Op == ir.OpNe), depth+1)
			}
		}
	case ir.OpLtU, ir.OpLeU, ir.OpGtU, ir.OpGeU:
		if len(c.Args) != 2 || !rangeInt(c.Args[0].Type) {
			return
		}
		x, y := c.Args[0], c.Args[1]
		k, ok := rangeConstOK(y)
		if !ok || k < 0 {
			return
		}
		op := c.Op
		if !truth {
			switch op {
			case ir.OpLtU:
				op = ir.OpGeU
			case ir.OpLeU:
				op = ir.OpGtU
			case ir.OpGtU:
				op = ir.OpLeU
			case ir.OpGeU:
				op = ir.OpLtU
			}
		}
		xi, _ := s.iv(x)
		switch op {
		case ir.OpLtU, ir.OpLeU:
			hi := k
			if op == ir.OpLtU {
				if k == 0 {
					return
				}
				hi = k - 1
			}
			s.refine(x, rangeIv{max(xi.lo, 0), min(xi.hi, hi)})
			if x.Op == ir.OpSub && len(x.Args) == 2 {
				if lo, ok := rangeConstOK(x.Args[1]); ok {
					fl, fh := rangeFull(x.Type)
					if hiEnd, ok2 := rangeAdd(lo, hi); ok2 && lo >= fl && hiEnd <= fh {
						a := x.Args[0]
						ai, _ := s.iv(a)
						s.refine(a, rangeIv{max(ai.lo, lo), min(ai.hi, hiEnd)})
					}
				}
			}
		case ir.OpGtU, ir.OpGeU:
			if xi.lo >= 0 {
				lo := k
				if op == ir.OpGtU {
					var ok2 bool
					if lo, ok2 = rangeAdd(k, 1); !ok2 {
						return
					}
				}
				if lo > xi.lo {
					s.refine(x, rangeIv{lo, xi.hi})
				}
			}
		}
	}
}

// floatBranch applies lower-bound (and non-NaN) facts implied by c != 0 (truth) or c == 0.
// Under IEEE 754 only the true edge of ordered compares and the false edge of != rule out NaN.
func (s *rangeState) floatBranch(c *ir.Value, truth bool, depth int) {
	if c == nil || depth > rangeDepth {
		return
	}
	if r, ok := s.iv(c); ok {
		switch {
		case !truth:
			s.refine(c, rangeIv{max(r.lo, 0), min(r.hi, 0)})
		case r.lo >= 0:
			s.refine(c, rangeIv{max(r.lo, 1), r.hi})
		case r.hi <= 0:
			s.refine(c, rangeIv{r.lo, min(r.hi, -1)})
		}
	}
	switch c.Op {
	case ir.OpCopy:
		s.floatBranch(c.Args[0], truth, depth+1)
	case ir.OpSelect:
		k, _ := s.iv(c.Args[0])
		switch {
		case k.lo > 0 || k.hi < 0:
			s.floatBranch(c.Args[1], truth, depth+1)
		case k.lo == 0 && k.hi == 0:
			s.floatBranch(c.Args[2], truth, depth+1)
		}
	case ir.OpNeg:
		if rangeInt(c.Type) {
			s.floatBranch(c.Args[0], truth, depth+1)
		}
	case ir.OpNot:
		if x, ok := s.iv(c.Args[0]); ok && rangeBool(x) {
			s.floatBranch(c.Args[0], !truth, depth+1)
		}
	case ir.OpAnd:
		if truth {
			s.floatBranch(c.Args[0], true, depth+1)
			s.floatBranch(c.Args[1], true, depth+1)
		}
	case ir.OpOr:
		if !truth {
			s.floatBranch(c.Args[0], false, depth+1)
			s.floatBranch(c.Args[1], false, depth+1)
		}
	case ir.OpEq, ir.OpNe, ir.OpLt, ir.OpLe, ir.OpGt, ir.OpGe:
		if len(c.Args) != 2 {
			return
		}
		x, y := c.Args[0], c.Args[1]
		if rangeInt(x.Type) {
			if z, k := rangeConstOK(y); k && z == 0 && (c.Op == ir.OpEq || c.Op == ir.OpNe) {
				s.floatBranch(x, truth == (c.Op == ir.OpNe), depth+1)
			}
			return
		}
		if !x.Type.IsFloat() {
			return
		}
		if truth {
			switch c.Op {
			case ir.OpGe:
				if ky := s.fkind(y); ky >= rangeFNonNeg {
					s.refineFloat(x, ky)
				}
			case ir.OpGt:
				if s.fkind(y) >= rangeFNonNeg {
					s.refineFloat(x, rangeFPos)
				}
			case ir.OpLe:
				if kx := s.fkind(x); kx >= rangeFNonNeg {
					s.refineFloat(y, kx)
				}
			case ir.OpLt:
				if s.fkind(x) >= rangeFNonNeg {
					s.refineFloat(y, rangeFPos)
				}
			case ir.OpEq:
				if ky := s.fkind(y); ky >= rangeFNonNeg {
					s.refineFloat(x, ky)
				}
				if kx := s.fkind(x); kx >= rangeFNonNeg {
					s.refineFloat(y, kx)
				}
			}
		} else if c.Op == ir.OpNe {
			if ky := s.fkind(y); ky >= rangeFNonNeg {
				s.refineFloat(x, ky)
			}
			if kx := s.fkind(x); kx >= rangeFNonNeg {
				s.refineFloat(y, kx)
			}
		}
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

// refineFloat strengthens the scoped float lower bound of v.
func (s *rangeState) refineFloat(v *ir.Value, k rangeFKind) {
	if k <= s.fkind(v) {
		return
	}
	old, had := s.fref[v]
	s.fundo = append(s.fundo, rangeFUndo{v: v, old: old, had: had})
	s.fref[v] = k
}

// rollbackFloat undoes scoped float refinements made after s.fundo had n entries.
func (s *rangeState) rollbackFloat(n int) {
	for len(s.fundo) > n {
		u := s.fundo[len(s.fundo)-1]
		s.fundo = s.fundo[:len(s.fundo)-1]
		if u.had {
			s.fref[u.v] = u.old
		} else {
			delete(s.fref, u.v)
		}
	}
}

// value computes the interval of v and decides its check, test or compare.
func (s *rangeState) value(v *ir.Value) {
	if rangeInt(v.Type) {
		s.base[v] = s.eval(v)
	} else if v.Type.IsFloat() {
		if fk := s.evalFloat(v); fk != rangeFUnknown {
			s.fbase[v] = fk
		}
	}
	switch {
	case v.Op == ir.OpI2F && s.pc.exactI32 != nil && v.Type.Kind == ir.KF32 && v.Args[0].Type.Kind == ir.KI32:
		// Record the proof here, while loop bounds dominate this conversion.
		// A later rewrite must still use the same integer source.
		x, _ := s.iv(v.Args[0])
		if x.lo >= -(1<<24) && x.hi <= 1<<24 {
			if s.exactI32 == nil {
				s.exactI32 = make(map[*ir.Value]*ir.Value)
			}
			s.exactI32[v] = v.Args[0]
		}
	case v.Op == ir.OpDataSet || v.Op == ir.OpDataFill:
		if len(v.Args) >= 3 && rangeInt(v.Args[2].Type) {
			if r, ok := s.iv(v.Args[2]); ok {
				if s.writeIv == nil {
					s.writeIv = map[*ir.Value]rangeIv{}
				}
				s.writeIv[v] = r
			}
		}
	case v.Op == ir.OpShrU:
		if sh, ok := rangeConstOK(v.Args[1]); ok && sh >= 1 && sh < 64 {
			if x, ok := s.iv(v.Args[0]); ok && x.lo >= 0 {
				s.facts = append(s.facts, rangeFact{v, v.Args[0], 0})
			}
		}
	case v.Op == ir.OpDivS || v.Op == ir.OpRemS:
		if d, ok := rangeConstOK(v.Args[1]); ok && d > 1 {
			if x, ok := s.iv(v.Args[0]); ok && x.lo >= 0 {
				if d&(d-1) == 0 {
					s.reduce[v] = true
				}
				if v.Op == ir.OpDivS {
					s.facts = append(s.facts, rangeFact{v, v.Args[0], 0})
				}
			}
		}
	case v.Op >= ir.OpCheckBounds && v.Op <= ir.OpCheckNarrow:
		if len(v.Args) > 0 && !s.pinned[v] && s.proven(v.Op, v.AuxInt, v.Args[:len(v.Args)-1]) {
			s.drop[v] = true
		}
		if v.Op == ir.OpCheckNull && len(v.Args) > 0 {
			s.markNonNull(v.Args[0])
		}
		if v.Op == ir.OpCheckBounds && !s.catchable && len(v.Args) >= 2 {
			s.refineBounds(v.Args[0], v.Args[1])
		}
		if v.Op == ir.OpCheckNarrow && !s.catchable {
			// A successful narrowing check also bounds a later i2f or compare. Keep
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
	case rangeCmp(v) || rangeFloatCmp(v):
		if r := s.base[v]; r.lo == r.hi {
			s.folds = append(s.folds, rangeFold{v, r.lo})
			s.konst[v] = true
		} else if x := s.boolIdentity(v); x != nil {
			s.copies = append(s.copies, rangeCopy{v, x})
		}
	}
}

// boolIdentity returns x when v is an i32 comparison against a constant that is identical to x
// for x in [0, 1] (eq 1, ne 0, gt 0, ge 1, and commuted forms).
func (s *rangeState) boolIdentity(v *ir.Value) *ir.Value {
	if v.Type.Kind != ir.KI32 || len(v.Args) != 2 || !rangeInt(v.Args[0].Type) {
		return nil
	}
	op := v.Op
	x, y := v.Args[0], v.Args[1]
	c, ok := rangeConstOK(y)
	if !ok {
		c, ok = rangeConstOK(x)
		if !ok {
			return nil
		}
		x = y
		switch op {
		case ir.OpLt:
			op = ir.OpGt
		case ir.OpLe:
			op = ir.OpGe
		case ir.OpGt:
			op = ir.OpLt
		case ir.OpGe:
			op = ir.OpLe
		}
	}
	if x.Type.Kind != ir.KI32 {
		return nil
	}
	r, ok := s.iv(x)
	if !ok || r.lo < 0 || r.hi > 1 {
		return nil
	}
	switch op {
	case ir.OpEq:
		if c == 1 {
			return x
		}
	case ir.OpNe, ir.OpGt:
		if c == 0 {
			return x
		}
	case ir.OpGe:
		if c == 1 {
			return x
		}
	}
	return nil
}

// resetWalk clears per-walk mutable maps and result slices so walk() can re-run with element ranges.
func (s *rangeState) resetWalk() {
	s.edges = map[rangeEdge][]rangeIv{}
	s.fedges = map[rangeEdge][]rangeFKind{}
	s.base = map[*ir.Value]rangeIv{}
	s.fbase = map[*ir.Value]rangeFKind{}
	s.ref = map[*ir.Value]rangeIv{}
	s.fref = map[*ir.Value]rangeFKind{}
	s.nonNull = map[*ir.Value]bool{}
	s.undo = s.undo[:0]
	s.fundo = s.fundo[:0]
	s.facts = s.facts[:0]
	s.lins = map[*ir.Value]*rangeLin{}
	s.pairs = map[*ir.Value]*ir.Value{}
	s.paired = map[*ir.Block]bool{}
	s.pinned = map[*ir.Value]bool{}
	s.drop = map[*ir.Value]bool{}
	s.konst = map[*ir.Value]bool{}
	s.folds = s.folds[:0]
	s.conds = s.conds[:0]
	s.copies = s.copies[:0]
	s.reduce = map[*ir.Value]bool{}
	s.safe = nil
	s.exactI32 = nil
	s.writeIv = nil
}

// computePrivateElemRanges infers closed value intervals for elements stored in private,
// non-escaping integer data.new allocations, handling copies between private arrays via a small
// fixpoint. Returns nil when no array is narrowed strictly below its storage range.
func (s *rangeState) computePrivateElemRanges() map[*ir.Value]rangeIv {
	var cands []*ir.Value
	for _, b := range s.f.Blocks {
		for _, v := range b.Values {
			if v.Op == ir.OpDataNew && v.Heap != nil && v.Heap.Kind == ir.HData && rangeInt(v.Heap.Elem) && len(v.Args) >= 2 {
				cands = append(cands, v)
			}
		}
	}
	if len(cands) == 0 {
		return nil
	}
	uses := analysis.NewUseTable(s.f)
	type arrInfo struct {
		data   *ir.Value
		full   rangeIv
		cur    rangeIv
		writes []*ir.Value
		copies []*ir.Value // source data refs of OpDataCopy into this array
		hasGet bool
	}
	priv := map[*ir.Value]*arrInfo{}
	var order []*arrInfo
	for _, d := range cands {
		ok := true
		hasGet := false
		var ws, cps []*ir.Value
		for _, u := range uses.Of(d) {
			if u.Kind != analysis.UseArg {
				ok = false
				break
			}
			v := u.User
			switch {
			case u.Index == 0 && v.Op == ir.OpDataLen:
			case u.Index == 0 && v.Op == ir.OpDataGet:
				hasGet = true
			case u.Index == 0 && (v.Op == ir.OpDataSet || v.Op == ir.OpDataFill):
				ws = append(ws, v)
			case u.Index == 0 && v.Op == ir.OpDataCopy:
				if len(v.Args) >= 3 && v.Args[2] != d {
					cps = append(cps, v.Args[2])
				}
			case u.Index == 2 && v.Op == ir.OpDataCopy:
			default:
				ok = false
			}
			if !ok {
				break
			}
		}
		if !ok {
			continue
		}
		fullLo, fullHi := rangeFull(d.Heap.Elem)
		if d.Heap.Pack != ir.NarrowI32 {
			fullLo, fullHi = d.Heap.Pack.Range()
		}
		initIv, _ := s.iv(d.Args[1])
		ai := &arrInfo{
			data:   d,
			full:   rangeIv{fullLo, fullHi},
			cur:    initIv,
			writes: ws,
			copies: cps,
			hasGet: hasGet,
		}
		priv[d] = ai
		order = append(order, ai)
	}
	if len(order) == 0 {
		return nil
	}
	// Resolve write sources: a write of data.get(src, _) from another private array follows src's span.
	resolveIv := func(ai *arrInfo) rangeIv {
		r := ai.cur
		for _, w := range ai.writes {
			src := w.Args[2]
			var wr rangeIv
			have := false
			if src.Op == ir.OpDataGet && len(src.Args) >= 1 {
				if srcAI := priv[src.Args[0]]; srcAI != nil {
					wr, have = srcAI.cur, true
				}
			}
			if !have {
				if wiv, ok := s.writeIv[w]; ok {
					wr = wiv
				} else {
					wr, _ = s.iv(src)
				}
			}
			r.lo, r.hi = min(r.lo, wr.lo), max(r.hi, wr.hi)
		}
		for _, srcD := range ai.copies {
			if srcAI := priv[srcD]; srcAI != nil {
				r.lo, r.hi = min(r.lo, srcAI.cur.lo), max(r.hi, srcAI.cur.hi)
			} else {
				return ai.full
			}
		}
		if r.lo < ai.full.lo || r.hi > ai.full.hi {
			return ai.full
		}
		return r
	}
	// Seed initial intervals from non-copy writes, then propagate across private copies.
	for round := 0; round < 4; round++ {
		changed := false
		for _, ai := range order {
			next := resolveIv(ai)
			if next != ai.cur {
				ai.cur = next
				changed = true
			}
		}
		if !changed {
			break
		}
	}
	// Conservatively widen to full if any copy source wasn't already converged?
	// Fixpoint runs 4 rounds; verify every array satisfies all writes & copies.
	for _, ai := range order {
		if resolveIv(ai) != ai.cur {
			ai.cur = ai.full
		}
	}
	var out map[*ir.Value]rangeIv
	anyGet := false
	for _, ai := range order {
		if ai.cur.lo > ai.full.lo || ai.cur.hi < ai.full.hi {
			if out == nil {
				out = map[*ir.Value]rangeIv{}
			}
			out[ai.data] = ai.cur
			if ai.hasGet {
				anyGet = true
			}
		}
	}
	if !anyGet {
		return nil
	}
	return out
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

// refineBounds applies what a passing non-catchable OpCheckBounds(idx, n) proves when n >= 0:
// unsigned idx < n implies 0 <= idx < n and n >= 1.
func (s *rangeState) refineBounds(idx, n *ir.Value) {
	ni, ok := s.iv(n)
	if !ok || ni.lo < 0 {
		return
	}
	ii, ok := s.iv(idx)
	if !ok {
		return
	}
	ilo, ihi := max(ii.lo, 0), min(ii.hi, ni.hi-1)
	if ilo > ihi {
		return
	}
	if _, isC := rangeConstOK(idx); !isC && (ilo > ii.lo || ihi < ii.hi) {
		s.refine(idx, rangeIv{ilo, ihi})
	}
	nlo := max(ni.lo, ilo+1)
	if nlo > ni.hi {
		return
	}
	if _, isC := rangeConstOK(n); !isC && nlo > ni.lo {
		s.refine(n, rangeIv{nlo, ni.hi})
	}
	s.facts = append(s.facts, rangeFact{idx, n, -1})
	if l := s.form(n); len(l.terms) == 1 && l.terms[0].c == 1 {
		a := l.terms[0].v
		if a != n && rangeInt(a.Type) {
			if alo, ok := rangeSub(nlo, l.k); ok {
				ai, _ := s.iv(a)
				fl, fh := rangeFull(a.Type)
				if alo >= fl && alo <= fh && alo > ai.lo && alo <= ai.hi {
					s.refine(a, rangeIv{alo, ai.hi})
				}
			}
		}
	}
}

// prove shows g <= k over the integers: by g's interval, by one fact x - y <= c in scope that
// shares an atom with g, or (at depth 0) by a two-step transitive chain eliminating an atom of g.
func (s *rangeState) prove(g *rangeLin, k int64) bool {
	budget := rangeFacts
	return s.proveAt(g, k, 0, &budget)
}

func (s *rangeState) proveAt(g *rangeLin, k int64, depth int, budget *int) bool {
	if r, ok := s.ivLin(g); ok && r.hi <= k {
		return true
	}
	for i := len(s.facts) - 1; i >= 0 && *budget > 0; i-- {
		fc := s.facts[i]
		f := rangeSum(s.form(fc.x), 1, s.form(fc.y), -1)
		if f == nil || !rangeShares(g, f) {
			continue
		}
		*budget--
		d := rangeSum(g, 1, f, -1)
		if d == nil {
			continue
		}
		if r, ok := s.ivLin(d); ok {
			if top, ok := rangeAdd(r.hi, fc.c); ok && top <= k {
				return true
			}
		}
		if depth == 0 && len(d.terms) > 0 && len(d.terms) <= rangeAtoms && rangeDroppedAtom(g, d) {
			if nk, ok := rangeSub(k, fc.c); ok && s.proveAt(d, nk, 1, budget) {
				return true
			}
		}
	}
	return false
}

func rangeDroppedAtom(g, d *rangeLin) bool {
	for _, gt := range g.terms {
		found := false
		for _, dt := range d.terms {
			if dt.v == gt.v {
				found = true
				break
			}
		}
		if !found {
			return true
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
		hasFloat := false
		for k, a := range e.Args {
			ivs[k], _ = s.iv(a)
			hasFloat = hasFloat || a.Type.IsFloat()
		}
		edge := rangeEdge{b, i}
		s.edges[edge] = ivs
		if hasFloat {
			fks := make([]rangeFKind, len(e.Args))
			for k, a := range e.Args {
				if a.Type.IsFloat() {
					fks[k] = s.fkind(a)
				}
			}
			s.fedges[edge] = fks
		}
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
	for _, cp := range s.copies {
		if !s.drop[cp.v] {
			setCopy(cp.v, cp.x)
			changed = true
		}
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
		if rangeFloatCmp(v) {
			return s.cmpFloatIv(v)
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
	case ir.OpShl:
		x, y := arg(0), arg(1)
		if x.lo >= 0 && y.lo == y.hi && y.lo >= 0 {
			w := int64(63)
			if v.Type.Kind == ir.KI32 {
				w = 31
			}
			if y.lo < w && x.hi <= hi>>y.lo {
				return rangeIv{x.lo << y.lo, x.hi << y.lo}
			}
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
		if v.Func != nil && v.Func.Kind == ir.FuncRtlib {
			switch v.Func.Name {
			case "$rt_arr_dim":
				if len(v.Args) >= 2 {
					lb, ub := arg(0), arg(1)
					a, b := max(0, ub.lo-lb.hi+1), min(rtlib.MaxLen, ub.hi-lb.lo+1)
					if a <= b {
						return rangeIv{a, b}
					}
					return rangeIv{0, rtlib.MaxLen}
				}
			case "$rt_str_instr_at", "$rt_str_instr2", "$rt_str_instr3", "$rt_str_instr_char":
				return rangeIv{0, rtlib.MaxLen}
			case "$rt_str_code_at":
				return rangeIv{0, 65535}
			case "$rt_str_code_or":
				return rangeIv{-1, 65535}
			}
		}
	case ir.OpDataLen:
		if v.Heap != nil && v.Heap.Kind == ir.HString {
			return rangeIv{0, rtlib.MaxLen}
		}
		return rangeIv{0, math.MaxInt32}
	case ir.OpDataGet:
		if v.Heap != nil {
			if v.Heap.Kind == ir.HString {
				return rangeIv{0, 65535}
			}
			r := full
			if v.Heap.Kind == ir.HData && v.Heap.Pack != ir.NarrowI32 {
				lo, hi := v.Heap.Pack.Range()
				r = rangeIv{lo, hi}
			}
			if er, ok := s.elemRange[v.Args[0]]; ok {
				r = rangeIv{max(r.lo, er.lo), min(r.hi, er.hi)}
				if r.lo <= r.hi {
					return r
				}
			}
			return r
		}
	case ir.OpStructGet:
		if v.Heap != nil {
			if v.Heap.Kind == ir.HArray && v.AuxInt >= 2 && v.AuxInt%2 == 0 {
				return rangeIv{0, rtlib.MaxLen}
			}
			if v.Heap.Kind == ir.HStruct && v.Heap.Name == "sb" && v.AuxInt == 1 {
				return rangeIv{0, rtlib.MaxLen}
			}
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

// fkind returns the current scoped or base lower bound of floating-point value v.
func (s *rangeState) fkind(v *ir.Value) rangeFKind {
	if !v.Type.IsFloat() {
		return rangeFUnknown
	}
	if fk, ok := s.fref[v]; ok {
		return fk
	}
	if fk, ok := s.fbase[v]; ok {
		return fk
	}
	if c, ok := rangeFloatConstOK(v); ok {
		if c > 0 {
			return rangeFPos
		}
		if c >= 0 {
			return rangeFNonNeg
		}
	}
	return rangeFUnknown
}

// evalFloat computes the definition-site lower bound of floating-point value v.
func (s *rangeState) evalFloat(v *ir.Value) rangeFKind {
	if c, ok := rangeFloatConstOK(v); ok {
		if c > 0 {
			return rangeFPos
		}
		if c >= 0 {
			return rangeFNonNeg
		}
		return rangeFUnknown
	}
	switch v.Op {
	case ir.OpCopy:
		return s.fkind(v.Args[0])
	case ir.OpI2F:
		if x, ok := s.iv(v.Args[0]); ok {
			if x.lo > 0 {
				return rangeFPos
			}
			if x.lo >= 0 {
				return rangeFNonNeg
			}
		}
	case ir.OpF2F:
		k := s.fkind(v.Args[0])
		if v.Type.Kind == ir.KF64 {
			return k
		}
		// A positive f64 (e.g. 1e-300) can underflow to 0.0 in f32.
		if k == rangeFPos {
			return rangeFNonNeg
		}
		return k
	case ir.OpSqrt, ir.OpAbsF:
		// AbsF preserves NaN, so only forward an already proven non-NaN bound.
		return s.fkind(v.Args[0])
	case ir.OpAdd:
		a, b := s.fkind(v.Args[0]), s.fkind(v.Args[1])
		if a >= rangeFNonNeg && b >= rangeFNonNeg {
			if a == rangeFPos || b == rangeFPos {
				return rangeFPos
			}
			return rangeFNonNeg
		}
	case ir.OpMul:
		a, b := s.fkind(v.Args[0]), s.fkind(v.Args[1])
		// Never propagate x*x (NaN*NaN=NaN) or NonNeg*NonNeg (0*+Inf=NaN).
		// Subnormal underflow can also turn positive products into 0.
		if (a == rangeFPos && b == rangeFPos) ||
			(a >= rangeFNonNeg && rangeFinitePosConst(v.Args[1])) ||
			(b >= rangeFNonNeg && rangeFinitePosConst(v.Args[0])) {
			return rangeFNonNeg
		}
	case ir.OpSelect:
		a, b := s.fkind(v.Args[1]), s.fkind(v.Args[2])
		if a >= rangeFNonNeg && b >= rangeFNonNeg {
			return min(a, b)
		}
	case ir.OpFloor, ir.OpTrunc:
		if s.fkind(v.Args[0]) >= rangeFNonNeg {
			return rangeFNonNeg
		}
	}
	return rangeFUnknown
}

// cmpFloatIv decides a floating-point compare when one operand has a proven non-NaN lower bound
// and the other is a non-NaN constant.
func (s *rangeState) cmpFloatIv(v *ir.Value) rangeIv {
	x, y := v.Args[0], v.Args[1]
	op := v.Op
	c, ok := rangeFloatConstOK(y)
	val := x
	if !ok {
		c, ok = rangeFloatConstOK(x)
		if !ok {
			return rangeIv{0, 1}
		}
		val = y
		switch op {
		case ir.OpLt:
			op = ir.OpGt
		case ir.OpLe:
			op = ir.OpGe
		case ir.OpGt:
			op = ir.OpLt
		case ir.OpGe:
			op = ir.OpLe
		}
	}
	fk := s.fkind(val)
	if fk == rangeFUnknown {
		return rangeIv{0, 1}
	}
	strictZero := c < 0 || (c == 0 && fk == rangeFPos)
	switch op {
	case ir.OpGe:
		if c <= 0 {
			return rangeIv{1, 1}
		}
	case ir.OpGt:
		if strictZero {
			return rangeIv{1, 1}
		}
	case ir.OpLt:
		if c <= 0 {
			return rangeIv{0, 0}
		}
	case ir.OpLe:
		if strictZero {
			return rangeIv{0, 0}
		}
	case ir.OpEq:
		if strictZero {
			return rangeIv{0, 0}
		}
	case ir.OpNe:
		if strictZero {
			return rangeIv{1, 1}
		}
	}
	return rangeIv{0, 1}
}

// A caller that just masks a coordinate before passing it on may have no
// checks or comparisons. Its i32 to Single proof still matters at the call.
func rangeWorth(f *ir.Func, conversions bool) bool {
	for _, b := range f.Blocks {
		for _, v := range b.Values {
			if rangeCheck(v.Op) || rangeCmp(v) || rangeFloatCmp(v) || v.Op == ir.OpDivS || v.Op == ir.OpRemS ||
				conversions && v.Op == ir.OpI2F && v.Type.Kind == ir.KF32 {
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

// rangeFloatCmp reports a compare of two floats.
func rangeFloatCmp(v *ir.Value) bool {
	return v.Op >= ir.OpEq && v.Op <= ir.OpGe && len(v.Args) == 2 && v.Args[0].Type.IsFloat()
}

// rangeFloatConstOK returns the float value of a non-NaN float constant.
func rangeFloatConstOK(v *ir.Value) (float64, bool) {
	if (v.Op == ir.OpConstF32 || v.Op == ir.OpConstF64) && !math.IsNaN(v.AuxF) {
		return v.AuxF, true
	}
	return 0, false
}

func rangeFinitePosConst(v *ir.Value) bool {
	c, ok := rangeFloatConstOK(v)
	return ok && !math.IsInf(c, 0) && c > 0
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
