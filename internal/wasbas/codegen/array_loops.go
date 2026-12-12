package codegen

import (
	"math"

	"aurago/internal/wasbas/analysis"
	"aurago/internal/wasbas/ir"
)

// unitLoop is a canonical, positive-trip i32 For loop. End is exclusive,
// including when the source spelled the upper bound inclusively.
type unitLoop struct {
	loop                   *analysis.Loop
	iv, next               *ir.Value
	start, end             int32
	pre, body, latch, exit *ir.Block
}

type arrayKernel struct {
	span        *unitLoop
	outer       *unitLoop
	store, load *ir.Value
	ops         []*ir.Value // ordered arithmetic chain, accumulator always on the left
	fused       bool        // a preceding kernel already emitted these updates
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
	for _, l := range fo.Loops {
		u := matchUnitLoop(l, preds)
		if u == nil {
			continue
		}
		loops[l] = u
		if len(l.Header.Params) != 1 || len(l.Blocks) != 2 || u.body != u.latch || u.start < 0 || u.end-u.start < 8 {
			continue
		}
		k := matchArrayBody(u)
		if k == nil {
			continue
		}
		if parent := loops[l.Parent]; parent != nil && k.canInterchange(parent) {
			k.outer = parent
			plans[parent.loop.Header] = k
		} else {
			plans[l.Header] = k
		}
	}
	// Fuse adjacent traversals only across a private, constant-only bridge.
	// RPO gives deterministic pairing. Never skip a second entry to a loop.
	for _, l := range fo.Loops {
		k := plans[l.Header]
		if k == nil || k.fused || k.outer != nil || len(k.ops) == 0 {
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

func matchUnitLoop(l *analysis.Loop, preds map[*ir.Block][]*ir.Block) *unitLoop {
	h := l.Header
	if len(h.Params) > 2 || h.Term.Kind != ir.TermIf || len(preds[h]) != 2 ||
		len(l.Latches) != 1 || len(l.Exits) != 1 || l.Exits[0].From != h || l.Exits[0].Succ != 0 {
		return nil
	}
	c := h.Term.Cond
	if c.Op != ir.OpGt || c.Args[1].Op != ir.OpConstI32 {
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
	lo, hi := int32(start.AuxInt), int32(c.Args[1].AuxInt)
	// An overflowing increment can wrap or raise. Never replace such a loop.
	if hi == math.MaxInt32 || lo > hi || int64(hi)-int64(lo)+1 > math.MaxInt32 {
		return nil
	}
	return &unitLoop{l, iv, next, lo, hi + 1, pre, h.Term.Succs[1].To, latch, h.Term.Succs[0].To}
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

// A fresh fixed-size backing store proves non-nullness and the entire
// interval, even if a different pass is disabled. Array operations never
// cross a remaining check, call, aliasing write or observable side effect.
func (u *unitLoop) covers(data *ir.Value) bool {
	return data.Op == ir.OpDataNew && !u.loop.Contains(data.Block) &&
		data.Args[0].Op == ir.OpConstI32 && int32(data.Args[0].AuxInt) >= u.end
}

func matchArrayBody(u *unitLoop) *arrayKernel {
	k := &arrayKernel{span: u}
	var acc *ir.Value
	for _, v := range u.body.Values {
		if v == u.next || v.Op == ir.OpStmtMark || numericConst(v) {
			continue
		}
		if k.store != nil {
			return nil
		}
		switch v.Op {
		case ir.OpDataGet:
			if acc != nil || !u.covers(v.Args[0]) || v.Args[1] != u.iv {
				return nil
			}
			k.load, acc = v, v
		case ir.OpAdd, ir.OpSub, ir.OpMul:
			// A repeated SSA operand is the current element itself. Its
			// square has no dependence on a different lane or iteration.
			if acc == nil || v.Args[0] != acc || len(k.ops) >= 4 ||
				!square(v) && !invariant(v.Args[1], u.loop) {
				return nil
			}
			k.ops = append(k.ops, v)
			acc = v
		case ir.OpDataSet:
			if !u.covers(v.Args[0]) || v.Args[1] != u.iv || v.Heap.Kind != ir.HData {
				return nil
			}
			if acc == nil {
				if !invariant(v.Args[2], u.loop) || !v.Args[2].Type.IsInt() && !v.Args[2].Type.IsFloat() {
					return nil
				}
			} else if v.Args[2] != acc || k.load.Heap != v.Heap {
				return nil
			}
			k.store = v
		default:
			return nil
		}
	}
	if k.store == nil {
		return nil
	}
	if len(k.ops) > 0 {
		if packed, _ := packedRead(k.store.Heap); packed || k.store.Args[0] != k.load.Args[0] || acc.Type.Kind == ir.KI64 {
			return nil
		}
	}
	return k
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
	if len(k.ops) == 0 || len(o.loop.Blocks) != 5 || o.end-o.start < 2 ||
		o.body != u.pre || !constantBridge(u.pre) || u.exit != o.latch || o.loop.Contains(k.load.Args[0].Block) {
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
	for _, v := range k.ops {
		if !square(v) && !invariant(v.Args[1], o.loop) {
			return false
		}
	}
	return true
}

func square(v *ir.Value) bool {
	return v.Op == ir.OpMul && v.Args[0] == v.Args[1]
}

func (k *arrayKernel) canFuse(other *arrayKernel, bridge *ir.Block) bool {
	if other == k || other.outer != nil || other.fused || len(other.ops) == 0 || other.span.pre != bridge ||
		other.span.start != k.span.start || other.span.end != k.span.end || other.store.Args[0] != k.store.Args[0] ||
		len(k.ops)+len(other.ops) > 4 {
		return false
	}
	for _, op := range other.ops {
		if square(op) {
			continue
		}
		rhs := op.Args[1]
		if !numericConst(rhs) && (rhs.Block == bridge || k.span.loop.Contains(rhs.Block)) {
			return false
		}
	}
	return true
}
