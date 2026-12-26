package analysis

import (
	"math"

	"aurago/internal/wasbas/ir"
)

// TripLimit bounds the trip counts Trip reports.
const TripLimit = 4096

// Counted describes a counted loop.
type Counted struct {
	IV     *ir.Value // the header param that counts
	Start  int64
	Step   int64
	N      int64 // how many times the header test enters the body, 0..TripLimit
	Single bool  // the header test is the only exit of the loop
}

// tripDepth bounds the depth of the expressions Trip folds and compiles.
const tripDepth = 8

// Trip reports the constant trip count of l, or false.
//
// The header must end with an if that has exactly one successor inside l, and it must not be
// the entry block. The IV is the first integer header param with three properties: every edge
// from outside l enters it with one constant; every latch edge passes it as IV + k, k + IV or
// IV - k for one constant k != 0; and the header test depends on it. The test may be any
// integer expression of the IV and constants built from copies, + - * & | ^, negation, the
// compares, select, extend and wrap (P5a Part B change request B-1). It is simulated from the
// start value until it leaves the loop.
func Trip(f *ir.Func, l *Loop) (Counted, bool) {
	if f == nil || l == nil || l.Header == nil {
		return Counted{}, false
	}
	h, t := l.Header, l.Header.Term
	if h == f.Entry() || t.Kind != ir.TermIf || t.Cond == nil || len(t.Succs) != 2 {
		return Counted{}, false
	}
	in0 := l.Contains(t.Succs[0].To)
	if in0 == l.Contains(t.Succs[1].To) {
		return Counted{}, false
	}
	var predsFn func(*ir.Block) []*ir.Block
	if l.forest != nil {
		predsFn = l.forest.predsOf
	} else {
		preds := termPreds(f.RPO())
		predsFn = func(b *ir.Block) []*ir.Block { return preds[b] }
	}
	ev := &tripEval{entry: f.Entry(), predsFn: predsFn, memo: map[*ir.Value]tripVal{}}
	for _, p := range h.Params {
		if !p.Type.IsInt() {
			continue
		}
		c, ok := ev.induction(l, p)
		if !ok {
			continue
		}
		ev.iv, ev.sawIV = p, false
		test, ok := ev.compile(t.Cond, 0)
		if !ok || !ev.sawIV {
			continue
		}
		if c.N, ok = tripRun(test, c.Start, c.Step, p.Type.Kind == ir.KI32, in0); ok {
			c.Single = len(l.Exits) == 1
			return c, true
		}
	}
	return Counted{}, false
}

// tripVal is a memoized constant.
type tripVal struct {
	n  int64
	ok bool
}

// tripFn is a compiled expression: its value for the IV value x.
type tripFn func(x int64) int64

// tripEval evaluates the header test of one loop.
type tripEval struct {
	entry   *ir.Block
	predsFn func(*ir.Block) []*ir.Block
	memo    map[*ir.Value]tripVal // konst results; a value under evaluation counts as not constant
	iv      *ir.Value
	sawIV   bool
}

// induction reports the start and the step of p when every edge from outside l enters p with
// one constant and every latch edge passes p + k, k + p or p - k for one constant k != 0.
func (ev *tripEval) induction(l *Loop, p *ir.Value) (Counted, bool) {
	c := Counted{IV: p}
	start, step := false, false
	var last *ir.Block
	for _, pr := range ev.predsFn(l.Header) {
		if pr == last {
			continue
		}
		last = pr
		inside := l.Contains(pr)
		for _, e := range pr.Term.Succs {
			if e.To != l.Header || int(p.AuxInt) >= len(e.Args) {
				continue
			}
			a := e.Args[p.AuxInt]
			if inside {
				k, ok := ev.stepOf(a, p)
				if !ok || (step && k != c.Step) {
					return Counted{}, false
				}
				c.Step, step = k, true
				continue
			}
			n, ok := ev.konst(a, 0)
			if !ok || (start && n != c.Start) {
				return Counted{}, false
			}
			c.Start, start = n, true
		}
	}
	return c, start && step
}

// stepOf returns k when a is p + k, k + p or p - k, seen through copies, for a constant k != 0.
func (ev *tripEval) stepOf(a, p *ir.Value) (int64, bool) {
	a = tripStrip(a)
	if (a.Op != ir.OpAdd && a.Op != ir.OpSub) || len(a.Args) != 2 {
		return 0, false
	}
	x, k := tripStrip(a.Args[0]), a.Args[1]
	if a.Op == ir.OpAdd && x != p {
		x, k = tripStrip(a.Args[1]), a.Args[0]
	}
	if x != p {
		return 0, false
	}
	n, ok := ev.konst(k, 0)
	if !ok || n == 0 || (a.Op == ir.OpSub && n == math.MinInt64) {
		return 0, false
	}
	if a.Op == ir.OpSub {
		n = -n
	}
	return n, true
}

// tripStrip sees through copies.
func tripStrip(v *ir.Value) *ir.Value {
	for i := 0; i < tripDepth && v.Op == ir.OpCopy && len(v.Args) == 1; i++ {
		v = v.Args[0]
	}
	return v
}

// compile turns v into a function of the IV. Parts that do not depend on the IV are folded once.
func (ev *tripEval) compile(v *ir.Value, depth int) (tripFn, bool) {
	if v == ev.iv {
		ev.sawIV = true
		return func(x int64) int64 { return x }, true
	}
	if n, ok := ev.konst(v, 0); ok {
		return func(int64) int64 { return n }, true
	}
	if depth >= tripDepth || !v.Type.IsInt() || (v.Op != ir.OpCopy && v.Op != ir.OpSelect && !tripKnown(v.Op)) {
		return nil, false
	}
	args := make([]tripFn, len(v.Args))
	for i, a := range v.Args {
		fn, ok := ev.compile(a, depth+1)
		if !ok {
			return nil, false
		}
		args[i] = fn
	}
	op, rt := v.Op, v.Type
	switch {
	case op == ir.OpCopy && len(args) == 1:
		return args[0], true
	case op == ir.OpSelect && len(args) == 3:
		c, a, b := args[0], args[1], args[2]
		return func(x int64) int64 {
			if c(x) != 0 {
				return a(x)
			}
			return b(x)
		}, true
	case op != ir.OpCopy && op != ir.OpSelect && len(args) == 1:
		a, at := args[0], v.Args[0].Type
		return func(x int64) int64 { return tripApply(op, rt, at, a(x), 0) }, true
	case op != ir.OpCopy && op != ir.OpSelect && len(args) == 2:
		a, b, at := args[0], args[1], v.Args[0].Type
		return func(x int64) int64 { return tripApply(op, rt, at, a(x), b(x)) }, true
	}
	return nil, false
}

// konst returns the value of v when v does not depend on any loop: integer constants, seen
// through copies, the ops of compile and trivially constant params. Results are memoized.
func (ev *tripEval) konst(v *ir.Value, depth int) (int64, bool) {
	if r, ok := ev.memo[v]; ok {
		return r.n, r.ok
	}
	ev.memo[v] = tripVal{}
	n, ok := ev.konstOf(v, depth)
	ev.memo[v] = tripVal{n: n, ok: ok}
	return n, ok
}

// konstOf computes konst without the memo.
func (ev *tripEval) konstOf(v *ir.Value, depth int) (int64, bool) {
	if depth >= tripDepth || !v.Type.IsInt() {
		return 0, false
	}
	switch v.Op {
	case ir.OpConstI32:
		return int64(int32(v.AuxInt)), true
	case ir.OpConstI64:
		return v.AuxInt, true
	case ir.OpParam:
		return ev.konstParam(v, depth)
	case ir.OpCopy:
		return ev.konst(v.Args[0], depth+1)
	case ir.OpSelect:
		c, ok := ev.konst(v.Args[0], depth+1)
		if !ok {
			return 0, false
		}
		if c != 0 {
			return ev.konst(v.Args[1], depth+1)
		}
		return ev.konst(v.Args[2], depth+1)
	}
	if !tripKnown(v.Op) || len(v.Args) == 0 || len(v.Args) > 2 {
		return 0, false
	}
	var xs [2]int64
	for i, a := range v.Args {
		n, ok := ev.konst(a, depth+1)
		if !ok {
			return 0, false
		}
		xs[i] = n
	}
	return tripApply(v.Op, v.Type, v.Args[0].Type, xs[0], xs[1]), true
}

// konstParam folds a param whose incoming args are all one constant or the param itself.
// Params of the entry block come from the caller and are never constant.
func (ev *tripEval) konstParam(p *ir.Value, depth int) (int64, bool) {
	b := p.Block
	if b == nil || b == ev.entry {
		return 0, false
	}
	var n int64
	have := false
	var last *ir.Block
	for _, pr := range ev.predsFn(b) {
		if pr == last {
			continue
		}
		last = pr
		for _, e := range pr.Term.Succs {
			if e.To != b || int(p.AuxInt) >= len(e.Args) || e.Args[p.AuxInt] == p {
				continue
			}
			c, ok := ev.konst(e.Args[p.AuxInt], depth+1)
			if !ok || (have && c != n) {
				return 0, false
			}
			n, have = c, true
		}
	}
	return n, have
}

// tripRun simulates the header test from start and returns how often it enters the body.
// enter is the test outcome (true = non-zero) that enters it. More than TripLimit entries, or
// a step that takes the IV out of its type's range, gives false.
func tripRun(test tripFn, start, step int64, is32, enter bool) (int64, bool) {
	lo, hi := int64(math.MinInt64), int64(math.MaxInt64)
	if is32 {
		lo, hi = math.MinInt32, math.MaxInt32
	}
	x := start
	for n := int64(0); ; n++ {
		if (test(x) != 0) != enter {
			return n, true
		}
		if n == TripLimit || (step > 0 && x > hi-step) || (step < 0 && x < lo-step) {
			return 0, false
		}
		x += step
	}
}

// tripKnown lists the integer ops Trip evaluates besides copy and select.
func tripKnown(op ir.Op) bool {
	switch op {
	case ir.OpAdd, ir.OpSub, ir.OpMul, ir.OpNeg, ir.OpAnd, ir.OpOr, ir.OpXor,
		ir.OpEq, ir.OpNe, ir.OpLt, ir.OpLe, ir.OpGt, ir.OpGe, ir.OpLtU, ir.OpLeU, ir.OpGtU, ir.OpGeU,
		ir.OpExtendS, ir.OpExtendU, ir.OpWrap:
		return true
	}
	return false
}

// tripApply computes a tripKnown op. Values are kept sign-extended to 64 bits; rt is the result
// type and at the type of the first operand.
func tripApply(op ir.Op, rt, at ir.Type, a, b int64) int64 {
	switch op {
	case ir.OpAdd:
		return tripWrap(rt, a+b)
	case ir.OpSub:
		return tripWrap(rt, a-b)
	case ir.OpMul:
		return tripWrap(rt, a*b)
	case ir.OpNeg:
		return tripWrap(rt, -a)
	case ir.OpAnd:
		return a & b
	case ir.OpOr:
		return a | b
	case ir.OpXor:
		return a ^ b
	case ir.OpExtendS, ir.OpWrap:
		return int64(int32(a))
	case ir.OpExtendU:
		return int64(uint32(a))
	}
	ua, ub := uint64(a), uint64(b)
	if at.Kind == ir.KI32 {
		ua, ub = uint64(uint32(a)), uint64(uint32(b))
	}
	var r bool
	switch op {
	case ir.OpEq:
		r = a == b
	case ir.OpNe:
		r = a != b
	case ir.OpLt:
		r = a < b
	case ir.OpLe:
		r = a <= b
	case ir.OpGt:
		r = a > b
	case ir.OpGe:
		r = a >= b
	case ir.OpLtU:
		r = ua < ub
	case ir.OpLeU:
		r = ua <= ub
	case ir.OpGtU:
		r = ua > ub
	case ir.OpGeU:
		r = ua >= ub
	}
	if r {
		return 1
	}
	return 0
}

// tripWrap wraps n to the integer type t.
func tripWrap(t ir.Type, n int64) int64 {
	if t.Kind == ir.KI32 {
		return int64(int32(n))
	}
	return n
}
