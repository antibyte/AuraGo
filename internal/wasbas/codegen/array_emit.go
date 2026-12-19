package codegen

import (
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/wasm"
)

// Constants in a replaced block no longer have a defining instruction.
func (fc *fctx) kernelOperand(v *ir.Value) {
	if numericConst(v) {
		fc.pushNumber(v)
	} else {
		fc.get(v)
	}
}

func (fc *fctx) emitArrayKernel(k *arrayKernel) {
	u := k.span
	if k.outer != nil {
		u = k.outer
	}
	a := &fc.a
	// Keep statement locations for the replaced body at its first instruction.
	for _, b := range u.loop.Blocks {
		if b == u.loop.Header {
			continue
		}
		for _, v := range b.Values {
			if v.Op == ir.OpStmtMark {
				fc.value(v)
			}
		}
	}
	switch {
	case k.fused:
	case len(k.ops) == 0:
		fc.emitBulk(k)
	default:
		fc.emitUpdates(k)
	}
	fc.finalIndex(u)
	a.LocalSet(fc.local[u.iv])
	for _, p := range u.loop.Header.Params {
		if p != u.iv {
			fc.finalIndex(k.span)
			a.LocalSet(fc.local[p])
		}
	}
}

// An empty For loop leaves the counter at its initial value.
func (fc *fctx) finalIndex(u *unitLoop) {
	a := &fc.a
	if u.limit == nil {
		a.I32Const(u.end)
		return
	}
	fc.get(u.limit)
	a.I32Const(1)
	a.Op(wasm.OpI32Add)
	if u.start > 0 {
		a.I32Const(u.start)
		fc.get(u.limit)
		a.I32Const(u.start)
		a.Op(wasm.OpI32GeS)
		a.Select()
	}
}

// Invariant fills and copies have the same effect on every repetition.
// Skip empty ranges entirely: even a zero-length bulk op checks its offset.
func (fc *fctx) emitBulk(k *arrayKernel) {
	u, a := k.span, &fc.a
	if u.limit != nil {
		fc.get(u.limit)
		a.I32Const(u.start)
		a.Op(wasm.OpI32GeS)
		a.If(wasm.BlockEmpty)
	}
	h := fc.heapIdx(k.store)
	fc.get(k.store.Args[0])
	a.I32Const(u.start)
	if k.load == nil {
		fc.kernelOperand(k.store.Args[2])
	} else {
		fc.get(k.load.Args[0])
		a.I32Const(u.start)
	}
	if u.limit == nil {
		a.I32Const(u.end - u.start)
	} else {
		fc.get(u.limit)
		a.I32Const(1 - u.start)
		a.Op(wasm.OpI32Add)
	}
	if k.load == nil {
		a.ArrayFill(h)
	} else {
		a.ArrayCopy(h, h)
	}
	if u.limit != nil {
		a.End()
	}
}

type vectorOps struct {
	lanes                                  int32
	splat, extract, replace, add, sub, mul uint32
}

func vectorFor(t ir.Type) vectorOps {
	switch t.Kind {
	case ir.KI32:
		return vectorOps{4, wasm.I32x4Splat, wasm.I32x4ExtractLane, wasm.I32x4ReplaceLane, wasm.I32x4Add, wasm.I32x4Sub, wasm.I32x4Mul}
	case ir.KF32:
		return vectorOps{4, wasm.F32x4Splat, wasm.F32x4ExtractLane, wasm.F32x4ReplaceLane, wasm.F32x4Add, wasm.F32x4Sub, wasm.F32x4Mul}
	case ir.KF64:
		return vectorOps{2, wasm.F64x2Splat, wasm.F64x2ExtractLane, wasm.F64x2ReplaceLane, wasm.F64x2Add, wasm.F64x2Sub, wasm.F64x2Mul}
	}
	return vectorOps{lanes: 1}
}

func (fc *fctx) emitUpdates(k *arrayKernel) {
	u := k.span
	n := u.end - u.start
	repeats := int32(1)
	if k.outer != nil {
		repeats = k.outer.end - k.outer.start
	}
	// GC arrays have no vector load. Amortize packing over multiple
	// traversals. Extra independent recurrences hide arithmetic latency.
	vec := vectorOps{lanes: 1}
	if fc.g.o.SIMD && repeats >= 8 && (u.limit != nil || n >= 16) {
		vec = vectorFor(k.load.Type)
	}
	groups := 4
	if k.inputs >= 3 {
		groups = 2
	} else if k.inputs == 0 && repeats >= 8 && n >= 64 && len(k.ops) <= 2 {
		groups = 8
	}
	width := int32(groups) * vec.lanes
	if u.limit != nil {
		// The scalar group resumes at the first unprocessed index.
		fc.emitGroups(k, vec, u.start, 0, groups, repeats)
		fc.emitGroups(k, vectorOps{lanes: 1}, 0, 0, 1, repeats)
		return
	}
	split := u.end - n%width
	fc.emitGroups(k, vec, u.start, split, groups, repeats)
	if split != u.end {
		fc.emitGroups(k, vectorOps{lanes: 1}, split, u.end, 1, repeats)
	}
}

// emitGroups loads each group once, runs all repetitions in registers,
// then writes it back. The scalar tail never reads a partial vector.
func (fc *fctx) emitGroups(k *arrayKernel, vec vectorOps, start, end int32, groups int, repeats int32) {
	a := &fc.a
	h := fc.heapIdx(k.store)
	data := k.store.Args[0]
	idx := fc.temp(wasm.I32, 0)
	counter := fc.temp(wasm.I32, 1)
	t := fc.g.valType(k.load.Type)
	vector := vec.lanes > 1
	if vector {
		fc.g.vectorized = true
		t = wasm.V128
	}
	acc := func(j int) uint32 { return fc.temp(t, 2+j) }
	// Each read-only element expression occupies one register per group.
	// All groups share a splat for a uniform operand.
	base := make([]int, len(k.ops))
	next := 2 + groups
	for i, op := range k.ops {
		base[i] = next
		switch {
		case op.indexed:
			next += groups
		case vector && op.other != nil:
			fc.kernelOperand(op.other)
			a.SIMD(vec.splat)
			a.LocalSet(fc.temp(t, next))
			next++
		}
	}
	address := func(src *ir.Value, j int, lane int32) {
		fc.get(src)
		a.LocalGet(idx)
		if offset := int32(j)*vec.lanes + lane; offset > 0 {
			a.I32Const(offset)
			a.Op(wasm.OpI32Add)
		}
	}
	// Compute read-only inputs once per lane. All operands have the
	// destination element type. Keep scalar rounding at each operation.
	var element func(*ir.Value, int, int32)
	element = func(v *ir.Value, j int, lane int32) {
		switch {
		case invariant(v, k.span.loop):
			fc.kernelOperand(v)
		case v.Op == ir.OpDataGet:
			address(v.Args[0], j, lane)
			a.ArrayGet(h)
		default:
			element(v.Args[0], j, lane)
			element(v.Args[1], j, lane)
			ops, _ := binOpcode(v.Op)
			a.Op(ops[kidx(v.Type)])
		}
	}
	load := func(v *ir.Value, j int, local uint32) {
		for lane := int32(0); lane < vec.lanes; lane++ {
			element(v, j, lane)
			if vector {
				if lane == 0 {
					a.SIMD(vec.splat)
				} else {
					a.SIMDLane(vec.replace, byte(lane))
				}
			}
		}
		a.LocalSet(local)
	}
	width := int32(groups) * vec.lanes
	limit := k.span.limit
	// The limit is at least -1. Subtracting a group width cannot
	// underflow, even for an empty array or a very large start.
	hasGroup := func() {
		a.LocalGet(idx)
		fc.get(limit)
		if width > 1 {
			a.I32Const(width - 1)
			a.Op(wasm.OpI32Sub)
		}
		a.Op(wasm.OpI32LeS)
	}
	if limit == nil || width > 1 {
		a.I32Const(start)
		a.LocalSet(idx)
	}
	if limit != nil {
		hasGroup()
		a.If(wasm.BlockEmpty)
	}
	a.Loop(wasm.BlockEmpty)
	for j := 0; j < groups; j++ {
		load(k.load, j, acc(j))
		for i, op := range k.ops {
			if op.indexed {
				load(op.other, j, fc.temp(t, base[i]+j))
			}
		}
	}
	if repeats > 1 {
		a.I32Const(repeats)
		a.LocalSet(counter)
		a.Loop(wasm.BlockEmpty)
	}
	for j := 0; j < groups; j++ {
		fc.emitArrayStep(k, vec, t, base, j, acc(j))
	}
	if repeats > 1 {
		a.LocalGet(counter)
		a.I32Const(1)
		a.Op(wasm.OpI32Sub)
		a.LocalTee(counter)
		a.BrIf(0)
		a.End()
	}
	for j := 0; j < groups; j++ {
		for lane := int32(0); lane < vec.lanes; lane++ {
			address(data, j, lane)
			a.LocalGet(acc(j))
			if vector {
				a.SIMDLane(vec.extract, byte(lane))
			}
			a.ArraySet(h)
		}
	}
	a.LocalGet(idx)
	a.I32Const(width)
	a.Op(wasm.OpI32Add)
	if limit == nil {
		a.LocalTee(idx)
		a.I32Const(end)
		a.Op(wasm.OpI32LtS)
	} else {
		a.LocalSet(idx)
		hasGroup()
	}
	a.BrIf(0)
	a.End()
	if limit != nil {
		a.End()
	}
}

// emitArrayStep applies the same ordered recurrence to a scalar or vector.
func (fc *fctx) emitArrayStep(k *arrayKernel, vec vectorOps, t wasm.ValType, base []int, group int, acc uint32) {
	a := &fc.a
	operand := func(i int) {
		step := k.ops[i]
		switch {
		case step.indexed:
			a.LocalGet(fc.temp(t, base[i]+group))
		case vec.lanes > 1:
			a.LocalGet(fc.temp(t, base[i]))
		default:
			fc.kernelOperand(step.other)
		}
	}
	// Stack left operands in reverse order so even nested subtraction
	// keeps the original operand order without a temporary.
	for i := len(k.ops) - 1; i >= 0; i-- {
		if k.ops[i].left {
			operand(i)
		}
	}
	a.LocalGet(acc)
	for i, step := range k.ops {
		if step.other == nil {
			// A square after another operation needs the current result.
			if i != 0 {
				a.LocalTee(acc)
			}
			a.LocalGet(acc)
		} else if !step.left {
			operand(i)
		}
		if vec.lanes == 1 {
			ops, _ := binOpcode(step.op)
			a.Op(ops[kidx(k.load.Type)])
			continue
		}
		switch step.op {
		case ir.OpAdd:
			a.SIMD(vec.add)
		case ir.OpSub:
			a.SIMD(vec.sub)
		case ir.OpMul:
			a.SIMD(vec.mul)
		}
	}
	a.LocalSet(acc)
}
