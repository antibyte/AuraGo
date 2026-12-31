package codegen

import (
	"math"
	"slices"

	"aurago/internal/wasbas/analysis"
	"aurago/internal/wasbas/ir"
)

// unitLoop is an ascending i32 For loop. A static end is exclusive.
// A dynamic limit is inclusive and may give an empty traversal.
type unitLoop struct {
	loop                   *analysis.Loop
	iv, next               *ir.Value
	start, end             int32
	limit                  *ir.Value
	pre, body, latch, exit *ir.Block
	ab                     *analysis.ArrayBoundsInfo
}

type arrayKernel struct {
	span        *unitLoop
	outer       *unitLoop
	store, load *ir.Value
	mapExpr     *ir.Value // out-of-place element-wise map expression (store != nil, load == nil)
	acc, term   *ir.Value // integer additive reduction (store == nil, load == nil)
	accHeap     *ir.HeapType
	srcDelta    int32 // constant source index offset for bulk copy (e.g. a(i) = a(i + 1))
	ops         []arrayOp
	inputs      int  // per-element operands independent of the recurrence
	fused       bool // a preceding kernel already emitted these updates
}

type arrayOp struct {
	op      ir.Op
	other   *ir.Value // nil for a square or unary op
	left    bool      // other is on the left of the accumulator
	indexed bool      // other depends on read-only elements at this index
	unary   bool      // unary op on accumulator (Sqrt, AbsF, Neg)
}

func (fc *fctx) arrayKernels() map[*ir.Block]*arrayKernel {
	fo := fc.forest()
	if fo.Irreducible || len(fo.Loops) == 0 {
		return nil
	}
	// Derive predecessor edges from the verified terminators. Cached Preds
	// need not be current after lowering.
	preds := make(map[*ir.Block][]*ir.Block)
	for _, b := range fc.f.RPO() {
		for _, e := range b.Term.Succs {
			preds[e.To] = append(preds[e.To], b)
		}
	}
	loops := make(map[*analysis.Loop]*unitLoop)
	plans := make(map[*ir.Block]*arrayKernel)
	// A failed dimension call can return to a handler with an unspecified
	// result. Only use its postcondition when failure stops execution.
	dynamic := fc.g != nil && !slices.ContainsFunc(fc.g.m.Globals, func(g *ir.Global) bool { return g.Name == "$wb_exc" })
	var ab *analysis.ArrayBoundsInfo
	if fc.g != nil {
		ab = fc.g.ab
	}
	for _, l := range fo.Loops {
		u := matchUnitLoop(l, preds, ab)
		if u == nil || u.limit != nil && !dynamic {
			continue
		}
		loops[l] = u
		if len(l.Blocks) != 2 || u.body != u.latch || u.start < 0 {
			continue
		}
		if len(l.Header.Params) == 2 {
			if u.limit == nil && u.end-u.start < 32 {
				continue
			}
			if rk := matchReductionBody(u); rk != nil {
				plans[l.Header] = rk
			}
			continue
		}
		if len(l.Header.Params) != 1 {
			continue
		}
		k := matchArrayBody(u)
		if k == nil {
			continue
		}
		isBulk := len(k.ops) == 0 && k.mapExpr == nil
		if u.limit == nil {
			minN := int32(8)
			if isBulk {
				minN = 4
			} else if k.mapExpr != nil {
				minN = 64
			}
			if u.end-u.start < minN {
				continue
			}
		}
		if parent := loops[l.Parent]; parent != nil && k.mapExpr == nil && k.canInterchange(parent) {
			k.outer = parent
			plans[parent.loop.Header] = k
		} else if isBulk || k.mapExpr != nil || k.inputs == 0 && u.limit == nil {
			// Packing additional inputs pays off only across repetitions (or multi-op maps).
			plans[l.Header] = k
		}
	}
	// Fuse adjacent traversals only across a private, constant-only bridge.
	// RPO gives deterministic pairing. Never skip a second entry to a loop.
	for _, l := range fo.Loops {
		k := plans[l.Header]
		if k == nil || k.fused || k.outer != nil || k.acc != nil || k.mapExpr != nil || len(k.ops) == 0 {
			continue
		}
		bridge := k.span.exit
		if len(preds[bridge]) != 1 || !constantBridge(bridge) {
			continue
		}
		other := plans[bridge.Term.Succs[0].To]
		if other != nil && k.canFuse(other, bridge) {
			k.ops = append(k.ops, other.ops...)
			other.fused = true
		}
	}
	return plans
}

func matchUnitLoop(l *analysis.Loop, preds map[*ir.Block][]*ir.Block, ab *analysis.ArrayBoundsInfo) *unitLoop {
	h := l.Header
	if len(h.Params) > 2 || h.Term.Kind != ir.TermIf || len(preds[h]) != 2 ||
		len(l.Latches) != 1 || len(l.Exits) != 1 || l.Exits[0].From != h || l.Exits[0].Succ != 0 {
		return nil
	}
	c := h.Term.Cond
	if c.Op != ir.OpGt || !invariant(c.Args[1], l) {
		return nil
	}
	iv := c.Args[0]
	if iv.Op != ir.OpParam || iv.Block != h || iv.Type.Kind != ir.KI32 {
		return nil
	}
	for _, v := range h.Values {
		if v != c && v.Op != ir.OpStmtMark && v.Op != ir.OpConstI32 {
			return nil
		}
	}
	pre, latch := preds[h][0], l.Latches[0]
	if pre == latch {
		pre = preds[h][1]
	}
	if pre == latch || l.Contains(pre) || pre.Term.Kind != ir.TermJump || latch.Term.Kind != ir.TermJump || len(latch.Params) != 0 {
		return nil
	}
	start, next := pre.Term.Succs[0].Args[iv.AuxInt], latch.Term.Succs[0].Args[iv.AuxInt]
	if start.Op != ir.OpConstI32 || next.Op != ir.OpAdd || next.Block != latch || next.Args[0] != iv ||
		next.Args[1].Op != ir.OpConstI32 || int32(next.Args[1].AuxInt) != 1 {
		return nil
	}
	u := &unitLoop{loop: l, iv: iv, next: next, start: int32(start.AuxInt),
		pre: pre, body: h.Term.Succs[1].To, latch: latch, exit: h.Term.Succs[0].To, ab: ab}
	if c.Args[1].Op != ir.OpConstI32 {
		u.limit = c.Args[1]
		return u
	}
	hi := int32(c.Args[1].AuxInt)
	// An overflowing increment can wrap or raise. Never replace such a loop.
	if hi == math.MaxInt32 || u.start > hi || int64(hi)-int64(u.start)+1 > math.MaxInt32 {
		return nil
	}
	u.end = hi + 1
	return u
}

func numericConst(v *ir.Value) bool {
	switch v.Op {
	case ir.OpConstI32, ir.OpConstI64, ir.OpConstF32, ir.OpConstF64:
		return true
	}
	return false
}

func invariant(v *ir.Value, l *analysis.Loop) bool {
	return numericConst(v) || !l.Contains(v.Block)
}

// A fresh backing store proves non-nullness and the entire interval.
// A successful rt_arr_dim(0, limit) returns exactly limit+1 in [0, MaxLen],
// so the last increment cannot wrap. Require the same SSA limit on each array.
// In Release, immutable interprocedural array bounds also prove static coverage.
func (u *unitLoop) covers(data *ir.Value) bool {
	if u.loop.Contains(data.Block) {
		return false
	}
	if data.Op != ir.OpDataNew {
		return u.limit == nil && u.ab != nil && u.ab.DataLenOf(data) >= u.end
	}
	n := data.Args[0]
	if u.limit == nil {
		return n.Op == ir.OpConstI32 && int32(n.AuxInt) >= u.end
	}
	return n.Op == ir.OpCall && n.Func.Kind == ir.FuncRtlib && n.Func.Name == "$rt_arr_dim" &&
		n.Args[0].Op == ir.OpConstI32 && n.Args[0].AuxInt == 0 && n.Args[1] == u.limit
}

// distinctArrayData reports whether backing-store refs a and b provably cannot alias.
func distinctArrayData(a, b *ir.Value, ab *analysis.ArrayBoundsInfo) bool {
	if a == b {
		return false
	}
	globalOf := func(v *ir.Value) *ir.Global {
		if ab == nil || v == nil || v.Op != ir.OpStructGet || v.AuxInt != 0 || v.Heap == nil || v.Heap.Kind != ir.HArray || len(v.Args) != 1 {
			return nil
		}
		g := v.Args[0]
		if g.Op != ir.OpGlobalGet || g.Global == nil || ab.Globals[g.Global] == nil {
			return nil
		}
		return g.Global
	}
	ga, gb := globalOf(a), globalOf(b)
	switch {
	case a.Op == ir.OpDataNew && b.Op == ir.OpDataNew:
		return true
	case ga != nil && gb != nil:
		return ga != gb
	case a.Op == ir.OpDataNew && gb != nil:
		return true
	case ga != nil && b.Op == ir.OpDataNew:
		return true
	}
	return false
}

func isArrayArith(op ir.Op) bool {
	switch op {
	case ir.OpAdd, ir.OpSub, ir.OpMul, ir.OpDivF, ir.OpSqrt, ir.OpAbsF, ir.OpNeg:
		return true
	}
	return false
}

func matchShiftIdx(idx, iv *ir.Value) (delta int32, ok bool) {
	if idx == iv {
		return 0, true
	}
	if idx.Op == ir.OpAdd && idx.Block == iv.Block {
		return 0, false
	}
	if idx.Op == ir.OpAdd && len(idx.Args) == 2 {
		if idx.Args[0] == iv && idx.Args[1].Op == ir.OpConstI32 {
			return int32(idx.Args[1].AuxInt), true
		}
		if idx.Args[1] == iv && idx.Args[0].Op == ir.OpConstI32 {
			return int32(idx.Args[0].AuxInt), true
		}
	}
	return 0, false
}

func matchArrayBody(u *unitLoop) *arrayKernel {
	k := &arrayKernel{span: u}
	arithmetic := 0
	var shiftAdd *ir.Value
	for _, v := range u.body.Values {
		if v == u.next || v.Op == ir.OpStmtMark || numericConst(v) {
			continue
		}
		if k.store != nil {
			return nil
		}
		switch v.Op {
		case ir.OpDataGet:
			if v.Args[1] == u.iv {
				if !u.covers(v.Args[0]) {
					return nil
				}
				continue
			}
			// Allow shifted source index u.iv + d for pure copy loops (checked below).
			if d, ok := matchShiftIdx(v.Args[1], u.iv); ok && shiftAdd == nil && v.Args[1].Block == u.body {
				if u.loop.Contains(v.Args[0].Block) || (v.Args[0].Op != ir.OpDataNew && (u.ab == nil || u.ab.DataLenOf(v.Args[0]) < 0)) {
					return nil
				}
				k.srcDelta = d
				shiftAdd = v.Args[1]
				continue
			}
			return nil
		case ir.OpAdd:
			if shiftAdd == nil {
				if d, ok := matchShiftIdx(v, u.iv); ok && d != 0 {
					// Could be a shifted index for a copy loop or ordinary arithmetic.
					shiftAdd = v
					k.srcDelta = d
					arithmetic++
					continue
				}
			}
			arithmetic++
			if arithmetic > 6 {
				return nil
			}
		case ir.OpSub, ir.OpMul, ir.OpDivF, ir.OpSqrt, ir.OpAbsF, ir.OpNeg:
			arithmetic++
			if arithmetic > 6 {
				return nil
			}
		case ir.OpDataSet:
			if v.Args[1] != u.iv || v.Heap.Kind != ir.HData {
				return nil
			}
			// Allow dynamic copy on fixed-size DataNew (>= 16 elems) when range already eliminated bounds checks.
			if !u.covers(v.Args[0]) {
				if u.limit == nil || v.Args[0].Op != ir.OpDataNew || u.loop.Contains(v.Args[0].Block) ||
					v.Args[0].Args[0].Op != ir.OpConstI32 || v.Args[0].Args[0].AuxInt < 16 {
					return nil
				}
			}
			k.store = v
		default:
			return nil
		}
	}
	if k.store == nil {
		return nil
	}
	x := k.store.Args[2]
	if shiftAdd != nil {
		// Only permit shifted index when the entire body is a pure copy loop.
		// When the shifted index was CSE'd with u.next, arithmetic is 0.
		wantArith := 1
		if shiftAdd == u.next {
			wantArith = 0
		}
		if x.Block != u.body || x.Op != ir.OpDataGet || x.Heap != k.store.Heap || x.Args[1] != shiftAdd || arithmetic != wantArith {
			return nil
		}
		if x.Args[0] == k.store.Args[0] && k.srcDelta < 0 {
			return nil
		}
		src := x.Args[0]
		if u.limit == nil {
			srcLen := int64(-1)
			if src.Op == ir.OpDataNew && src.Args[0].Op == ir.OpConstI32 {
				srcLen = src.Args[0].AuxInt
			} else if u.ab != nil {
				srcLen = int64(u.ab.DataLenOf(src))
			}
			if srcLen < 0 {
				return nil
			}
			if int64(u.start)+int64(k.srcDelta) < 0 || int64(u.end)+int64(k.srcDelta) > srcLen {
				return nil
			}
			if !u.covers(k.store.Args[0]) {
				return nil
			}
		} else if src != k.store.Args[0] || k.srcDelta < 0 {
			return nil
		}
		k.load = x
		return k
	}
	if !u.covers(k.store.Args[0]) {
		return nil
	}
	switch {
	case invariant(x, u.loop) && (x.Type.IsInt() || x.Type.IsFloat()):
		return k // fill
	case x.Block == u.body && x.Op == ir.OpDataGet && x.Heap == k.store.Heap:
		k.load = x
		return k // copy
	}
	if packed, _ := packedRead(k.store.Heap); packed || x.Type.Kind == ir.KI64 {
		return nil
	}
	if k.recurrence(x) {
		return k
	}
	// Reset partial ops from failed recurrence check and try out-of-place map.
	k.ops, k.load, k.inputs = nil, nil, 0
	if arithmetic >= 2 && x.Block == u.body && k.mapReadOnly(x) {
		k.mapExpr = x
		return k
	}
	return nil
}

// matchReductionBody matches a wrapping integer additive reduction:
// acc = acc + term(a(i), ...) inside a tight 2-block ascending unit-step loop.
func matchReductionBody(u *unitLoop) *arrayKernel {
	var acc *ir.Value
	for _, p := range u.loop.Header.Params {
		if p != u.iv {
			acc = p
		}
	}
	if acc == nil || !acc.Type.IsInt() {
		return nil
	}
	nextAcc := u.latch.Term.Succs[0].Args[acc.AuxInt]
	var term *ir.Value
	if nextAcc.Op != ir.OpAdd || nextAcc.Block != u.body || len(nextAcc.Args) != 2 {
		return nil
	}
	if nextAcc.Args[0] == acc {
		term = nextAcc.Args[1]
	} else if nextAcc.Args[1] == acc {
		term = nextAcc.Args[0]
	} else {
		return nil
	}
	var h *ir.HeapType
	var checkTerm func(v *ir.Value, depth int) bool
	checkTerm = func(v *ir.Value, depth int) bool {
		if depth > 6 {
			return false
		}
		if invariant(v, u.loop) {
			return true
		}
		if v.Block != u.body || v == u.next || v == nextAcc || v == acc {
			return false
		}
		switch v.Op {
		case ir.OpDataGet:
			if packed, _ := packedRead(v.Heap); packed || !u.covers(v.Args[0]) || v.Args[1] != u.iv || v.Heap == nil || v.Heap.Kind != ir.HData {
				return false
			}
			if h == nil {
				h = v.Heap
			} else if h != v.Heap {
				return false
			}
			return true
		case ir.OpAdd, ir.OpSub, ir.OpMul:
			return v.Type.IsInt() && checkTerm(v.Args[0], depth+1) && checkTerm(v.Args[1], depth+1)
		case ir.OpNeg, ir.OpExtendS, ir.OpExtendU:
			return v.Type.IsInt() && checkTerm(v.Args[0], depth+1)
		}
		return false
	}
	if !checkTerm(term, 0) || h == nil {
		return nil
	}
	for _, v := range u.body.Values {
		if v == u.next || v == nextAcc || v.Op == ir.OpStmtMark || numericConst(v) {
			continue
		}
		switch v.Op {
		case ir.OpDataGet, ir.OpAdd, ir.OpSub, ir.OpMul, ir.OpNeg, ir.OpExtendS, ir.OpExtendU:
		default:
			return nil
		}
	}
	return &arrayKernel{span: u, acc: acc, term: term, accHeap: h}
}

func (k *arrayKernel) mapReadOnly(v *ir.Value) bool {
	if invariant(v, k.span.loop) {
		return v.Type.Kind == k.store.Args[2].Type.Kind
	}
	if v.Block != k.span.body || v == k.span.next {
		return false
	}
	if v.Type.Kind != k.store.Args[2].Type.Kind {
		return false
	}
	switch v.Op {
	case ir.OpDataGet:
		return v.Heap == k.store.Heap && distinctArrayData(v.Args[0], k.store.Args[0], k.span.ab) && v.Args[1] == k.span.iv
	case ir.OpAdd, ir.OpSub, ir.OpMul, ir.OpDivF:
		if v.Op == ir.OpDivF && !v.Type.IsFloat() {
			return false
		}
		return k.mapReadOnly(v.Args[0]) && k.mapReadOnly(v.Args[1])
	case ir.OpSqrt, ir.OpAbsF, ir.OpNeg:
		if (v.Op == ir.OpSqrt || v.Op == ir.OpAbsF) && !v.Type.IsFloat() {
			return false
		}
		return k.mapReadOnly(v.Args[0])
	}
	return false
}

// Follow the value written back to the same element. Only one side may
// depend on that element, except for a square of the current accumulator.
// The body scan above bounds recursion and proves every load in bounds.
func (k *arrayKernel) recurrence(x *ir.Value) bool {
	if x.Block != k.span.body || x == k.span.next {
		return false
	}
	if x.Op == ir.OpDataGet {
		k.load = x
		return x.Args[0] == k.store.Args[0]
	}
	if x.Op == ir.OpSqrt || x.Op == ir.OpAbsF || x.Op == ir.OpNeg {
		if (x.Op == ir.OpSqrt || x.Op == ir.OpAbsF) && !x.Type.IsFloat() {
			return false
		}
		if !k.recurrence(x.Args[0]) {
			return false
		}
		k.ops = append(k.ops, arrayOp{op: x.Op, unary: true})
		return true
	}
	if x.Op != ir.OpAdd && x.Op != ir.OpSub && x.Op != ir.OpMul && x.Op != ir.OpDivF {
		return false
	}
	if x.Op == ir.OpDivF && !x.Type.IsFloat() {
		return false
	}
	a, b := x.Args[0], x.Args[1]
	op := arrayOp{op: x.Op}
	if x.Op != ir.OpMul || a != b {
		if !k.readOnly(b) {
			a, b = b, a
			op.left = true
			if !k.readOnly(b) {
				return false
			}
		}
		op.other = b
		op.indexed = !invariant(b, k.span.loop)
		if op.indexed {
			k.inputs++
		}
	}
	if !k.recurrence(a) {
		return false
	}
	k.ops = append(k.ops, op)
	return true
}

// Distinct data.new values are distinct allocations. An index-dependent
// operand may read them but never the destination or the counter itself.
func (k *arrayKernel) readOnly(v *ir.Value) bool {
	if invariant(v, k.span.loop) {
		return true
	}
	if v.Block != k.span.body || v == k.span.next {
		return false
	}
	switch v.Op {
	case ir.OpDataGet:
		return v.Heap == k.store.Heap && distinctArrayData(v.Args[0], k.store.Args[0], k.span.ab)
	case ir.OpAdd, ir.OpSub, ir.OpMul, ir.OpDivF:
		if v.Op == ir.OpDivF && !v.Type.IsFloat() {
			return false
		}
		return k.readOnly(v.Args[0]) && k.readOnly(v.Args[1])
	case ir.OpSqrt, ir.OpAbsF, ir.OpNeg:
		if (v.Op == ir.OpSqrt || v.Op == ir.OpAbsF) && !v.Type.IsFloat() {
			return false
		}
		return k.readOnly(v.Args[0])
	}
	return false
}

func constantBridge(b *ir.Block) bool {
	if len(b.Params) != 0 || b.Term.Kind != ir.TermJump {
		return false
	}
	for _, v := range b.Values {
		if v.Op != ir.OpStmtMark && !numericConst(v) {
			return false
		}
	}
	return true
}

// Interchange only when the entire outer body consists of the inner
// traversal and the outer step. Each element then has its own independent
// recurrence, with the original operation and rounding order.
func (k *arrayKernel) canInterchange(o *unitLoop) bool {
	u := k.span
	if o.limit != nil || len(o.loop.Blocks) != 5 || o.end-o.start < 2 ||
		o.body != u.pre || !constantBridge(u.pre) || u.exit != o.latch || o.loop.Contains(k.store.Args[0].Block) {
		return false
	}
	// If the inner counter is read after the outer loop, SSA carries its
	// final value through a second header parameter. No other state may
	// be carried across iterations.
	for i, p := range o.loop.Header.Params {
		if p != o.iv && o.latch.Term.Succs[0].Args[i] != u.iv {
			return false
		}
	}
	for _, v := range o.latch.Values {
		if v != o.next && v.Op != ir.OpStmtMark && !numericConst(v) {
			return false
		}
	}
	// No operand may change with the outer counter, including a leaf
	// of a compound input such as scale(i) * factor.
	for _, v := range u.body.Values {
		for _, x := range v.Args {
			if !u.loop.Contains(x.Block) && !invariant(x, o.loop) {
				return false
			}
		}
	}
	return true
}

func (k *arrayKernel) canFuse(other *arrayKernel, bridge *ir.Block) bool {
	if other == k || other.outer != nil || other.fused || len(other.ops) == 0 || other.span.pre != bridge ||
		k.span.limit != nil || other.span.limit != nil ||
		other.span.start != k.span.start || other.span.end != k.span.end || other.store.Args[0] != k.store.Args[0] ||
		len(k.ops)+len(other.ops) > 4 {
		return false
	}
	for _, op := range other.ops {
		if op.other == nil {
			continue
		}
		rhs := op.other
		if !numericConst(rhs) && (rhs.Block == bridge || k.span.loop.Contains(rhs.Block)) {
			return false
		}
	}
	return true
}
