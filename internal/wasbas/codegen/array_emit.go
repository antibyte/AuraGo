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
		h := fc.heapIdx(k.store)
		fc.get(k.store.Args[0])
		a.I32Const(u.start)
		if k.load == nil {
			fc.kernelOperand(k.store.Args[2])
			a.I32Const(u.end - u.start)
			a.ArrayFill(h)
		} else {
			fc.get(k.load.Args[0])
			a.I32Const(u.start)
			a.I32Const(u.end - u.start)
			a.ArrayCopy(h, h)
		}
	default:
		fc.emitUpdates(k)
	}
	a.I32Const(u.end)
	a.LocalSet(fc.local[u.iv])
	for _, p := range u.loop.Header.Params {
		if p != u.iv {
			a.I32Const(k.span.end)
			a.LocalSet(fc.local[p])
		}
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
	if fc.g.o.SIMD && repeats >= 8 && n >= 16 {
		vec = vectorFor(k.load.Type)
	}
	groups := 4
	if repeats >= 8 && n >= 64 && len(k.ops) <= 2 {
		groups = 8
	}
	width := int32(groups) * vec.lanes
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
		for i, op := range k.ops {
			if square(op) {
				continue
			}
			fc.kernelOperand(op.Args[1])
			a.SIMD(vec.splat)
			a.LocalSet(fc.temp(t, 2+groups+i))
		}
	}
	acc := func(j int) uint32 { return fc.temp(t, 2+j) }
	address := func(j int, lane int32) {
		fc.get(data)
		a.LocalGet(idx)
		if offset := int32(j)*vec.lanes + lane; offset > 0 {
			a.I32Const(offset)
			a.Op(wasm.OpI32Add)
		}
	}
	a.I32Const(start)
	a.LocalSet(idx)
	a.Loop(wasm.BlockEmpty)
	for j := 0; j < groups; j++ {
		for lane := int32(0); lane < vec.lanes; lane++ {
			address(j, lane)
			a.ArrayGet(h)
			if vector {
				if lane == 0 {
					a.SIMD(vec.splat)
				} else {
					a.SIMDLane(vec.replace, byte(lane))
				}
			}
		}
		a.LocalSet(acc(j))
	}
	if repeats > 1 {
		a.I32Const(repeats)
		a.LocalSet(counter)
		a.Loop(wasm.BlockEmpty)
	}
	for j := 0; j < groups; j++ {
		a.LocalGet(acc(j))
		for i, op := range k.ops {
			if square(op) {
				// After a preceding operation (including a fused traversal)
				// the current element is on the stack, not in acc yet.
				if i != 0 {
					a.LocalTee(acc(j))
				}
				a.LocalGet(acc(j))
			} else if vector {
				a.LocalGet(fc.temp(t, 2+groups+i))
			} else {
				fc.kernelOperand(op.Args[1])
			}
			if vector {
				switch op.Op {
				case ir.OpAdd:
					a.SIMD(vec.add)
				case ir.OpSub:
					a.SIMD(vec.sub)
				case ir.OpMul:
					a.SIMD(vec.mul)
				}
			} else {
				ops, _ := binOpcode(op.Op)
				a.Op(ops[kidx(op.Type)])
			}
		}
		a.LocalSet(acc(j))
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
			address(j, lane)
			a.LocalGet(acc(j))
			if vector {
				a.SIMDLane(vec.extract, byte(lane))
			}
			a.ArraySet(h)
		}
	}
	a.LocalGet(idx)
	a.I32Const(int32(groups) * vec.lanes)
	a.Op(wasm.OpI32Add)
	a.LocalTee(idx)
	a.I32Const(end)
	a.Op(wasm.OpI32LtS)
	a.BrIf(0)
	a.End()
}
