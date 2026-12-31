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
	case k.acc != nil:
		fc.emitReduction(k)
	case k.mapExpr != nil:
		fc.emitMap(k)
	case len(k.ops) == 0:
		fc.emitBulk(k)
	default:
		fc.emitUpdates(k)
	}
	fc.finalIndex(u)
	a.LocalSet(fc.local[u.iv])
	for _, p := range u.loop.Header.Params {
		if p != u.iv && p != k.acc {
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
	emitGet := func(arr *ir.Value, idx int32) {
		fc.get(arr)
		a.I32Const(idx)
		packed, signed := packedRead(k.store.Heap)
		switch {
		case !packed:
			a.ArrayGet(h)
		case signed:
			a.ArrayGetS(h)
		default:
			a.ArrayGetU(h)
		}
	}
	if u.limit == nil && k.load != nil {
		n := u.end - u.start
		if n <= 12 {
			for i := int32(0); i < n; i++ {
				fc.get(k.store.Args[0])
				a.I32Const(u.start + i)
				emitGet(k.load.Args[0], u.start+k.srcDelta+i)
				a.ArraySet(h)
			}
			return
		}
		if n <= 15 {
			idx := fc.temp(wasm.I32, 0)
			packed, signed := packedRead(k.store.Heap)
			a.I32Const(u.start)
			a.LocalSet(idx)
			a.Loop(wasm.BlockEmpty)
			fc.get(k.store.Args[0])
			a.LocalGet(idx)
			fc.get(k.load.Args[0])
			a.LocalGet(idx)
			if k.srcDelta != 0 {
				a.I32Const(k.srcDelta)
				a.Op(wasm.OpI32Add)
			}
			switch {
			case !packed:
				a.ArrayGet(h)
			case signed:
				a.ArrayGetS(h)
			default:
				a.ArrayGetU(h)
			}
			a.ArraySet(h)
			a.LocalGet(idx)
			a.I32Const(1)
			a.Op(wasm.OpI32Add)
			a.LocalTee(idx)
			a.I32Const(u.end)
			a.Op(wasm.OpI32LtS)
			a.BrIf(0)
			a.End()
			return
		}
	}
	if u.limit == nil && k.load == nil && u.end-u.start <= 8 {
		n := u.end - u.start
		for i := int32(0); i < n; i++ {
			fc.get(k.store.Args[0])
			a.I32Const(u.start + i)
			fc.kernelOperand(k.store.Args[2])
			a.ArraySet(h)
		}
		return
	}
	if u.limit != nil && k.load != nil {
		// Short dynamic copies (including fannkuch's rotations) are faster inline than V8's array.copy call.
		fc.get(u.limit)
		a.I32Const(u.start + 15)
		a.Op(wasm.OpI32GeS)
		a.If(wasm.BlockEmpty)
		fc.get(k.store.Args[0])
		a.I32Const(u.start)
		fc.get(k.load.Args[0])
		a.I32Const(u.start + k.srcDelta)
		fc.get(u.limit)
		a.I32Const(1 - u.start)
		a.Op(wasm.OpI32Add)
		a.ArrayCopy(h, h)
		a.Else()
		idx := fc.temp(wasm.I32, 0)
		packed, signed := packedRead(k.store.Heap)
		a.I32Const(u.start)
		a.LocalSet(idx)
		a.Loop(wasm.BlockEmpty)
		fc.get(k.store.Args[0])
		a.LocalGet(idx)
		fc.get(k.load.Args[0])
		a.LocalGet(idx)
		if k.srcDelta != 0 {
			a.I32Const(k.srcDelta)
			a.Op(wasm.OpI32Add)
		}
		switch {
		case !packed:
			a.ArrayGet(h)
		case signed:
			a.ArrayGetS(h)
		default:
			a.ArrayGetU(h)
		}
		a.ArraySet(h)
		a.LocalGet(idx)
		a.I32Const(1)
		a.Op(wasm.OpI32Add)
		a.LocalTee(idx)
		fc.get(u.limit)
		a.Op(wasm.OpI32LeS)
		a.BrIf(0)
		a.End()
		a.End()
		a.End()
		return
	}
	fc.get(k.store.Args[0])
	a.I32Const(u.start)
	if k.load == nil {
		fc.kernelOperand(k.store.Args[2])
	} else {
		fc.get(k.load.Args[0])
		a.I32Const(u.start + k.srcDelta)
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
	lanes                                                    int32
	splat, extract, replace, add, sub, mul, div, abs, neg, sqrt uint32
}

func vectorFor(t ir.Type) vectorOps {
	switch t.Kind {
	case ir.KI32:
		return vectorOps{4, wasm.I32x4Splat, wasm.I32x4ExtractLane, wasm.I32x4ReplaceLane,
			wasm.I32x4Add, wasm.I32x4Sub, wasm.I32x4Mul, 0, 0, wasm.I32x4Neg, 0}
	case ir.KF32:
		return vectorOps{4, wasm.F32x4Splat, wasm.F32x4ExtractLane, wasm.F32x4ReplaceLane,
			wasm.F32x4Add, wasm.F32x4Sub, wasm.F32x4Mul, wasm.F32x4Div, wasm.F32x4Abs, wasm.F32x4Neg, wasm.F32x4Sqrt}
	case ir.KF64:
		return vectorOps{2, wasm.F64x2Splat, wasm.F64x2ExtractLane, wasm.F64x2ReplaceLane,
			wasm.F64x2Add, wasm.F64x2Sub, wasm.F64x2Mul, wasm.F64x2Div, wasm.F64x2Abs, wasm.F64x2Neg, wasm.F64x2Sqrt}
	}
	return vectorOps{lanes: 1}
}

func isPureI32RedTerm(v *ir.Value) bool {
	if v == nil || v.Type.Kind != ir.KI32 {
		return false
	}
	switch v.Op {
	case ir.OpConstI32, ir.OpParam, ir.OpGlobalGet:
		return true
	case ir.OpDataGet:
		return true
	case ir.OpNeg:
		return isPureI32RedTerm(v.Args[0])
	case ir.OpAdd, ir.OpSub, ir.OpMul:
		return isPureI32RedTerm(v.Args[0]) && isPureI32RedTerm(v.Args[1])
	}
	return false
}

func (fc *fctx) emitReduction(k *arrayKernel) {
	u, a := k.span, &fc.a
	h := fc.g.typeIdx[k.accHeap]
	accT := k.acc.Type
	if fc.g.o.SIMD && accT.Kind == ir.KI32 && isPureI32RedTerm(k.term) && (u.limit != nil || u.end-u.start >= 16) {
		fc.emitReductionSIMD(k, h)
		return
	}
	wt := fc.g.valType(accT)
	addOp := wasm.OpI32Add
	if accT.Kind == ir.KI64 {
		addOp = wasm.OpI64Add
	}
	idx := fc.temp(wasm.I32, 0)
	var accs [4]uint32
	for j := range accs {
		accs[j] = fc.temp(wt, 1+j)
		if accT.Kind == ir.KI32 {
			a.I32Const(0)
		} else {
			a.I64Const(0)
		}
		a.LocalSet(accs[j])
	}
	var emitTerm func(v *ir.Value, off int32)
	emitTerm = func(v *ir.Value, off int32) {
		switch {
		case invariant(v, u.loop):
			fc.kernelOperand(v)
		case v.Op == ir.OpDataGet:
			fc.get(v.Args[0])
			a.LocalGet(idx)
			if off > 0 {
				a.I32Const(off)
				a.Op(wasm.OpI32Add)
			}
			a.ArrayGet(h)
		case v.Op == ir.OpNeg:
			if v.Type.Kind == ir.KI32 {
				a.I32Const(0)
			} else {
				a.I64Const(0)
			}
			emitTerm(v.Args[0], off)
			ops, _ := binOpcode(ir.OpSub)
			a.Op(ops[kidx(v.Type)])
		case v.Op == ir.OpExtendS:
			emitTerm(v.Args[0], off)
			a.Op(wasm.OpI64ExtendI32S)
		case v.Op == ir.OpExtendU:
			emitTerm(v.Args[0], off)
			a.Op(wasm.OpI64ExtendI32U)
		default:
			emitTerm(v.Args[0], off)
			emitTerm(v.Args[1], off)
			ops, _ := binOpcode(v.Op)
			a.Op(ops[kidx(v.Type)])
		}
	}
	hasGroup := func(width int32) {
		a.LocalGet(idx)
		fc.get(u.limit)
		if width > 1 {
			a.I32Const(width - 1)
			a.Op(wasm.OpI32Sub)
		}
		a.Op(wasm.OpI32LeS)
	}
	runLoop := func(start, end int32, width int32) {
		if u.limit == nil || width > 1 {
			a.I32Const(start)
			a.LocalSet(idx)
		}
		if u.limit != nil {
			hasGroup(width)
			a.If(wasm.BlockEmpty)
		}
		a.Loop(wasm.BlockEmpty)
		for j := int32(0); j < width; j++ {
			a.LocalGet(accs[j])
			emitTerm(k.term, j)
			a.Op(addOp)
			a.LocalSet(accs[j])
		}
		a.LocalGet(idx)
		a.I32Const(width)
		a.Op(wasm.OpI32Add)
		if u.limit == nil {
			a.LocalTee(idx)
			a.I32Const(end)
			a.Op(wasm.OpI32LtS)
		} else {
			a.LocalSet(idx)
			hasGroup(width)
		}
		a.BrIf(0)
		a.End()
		if u.limit != nil {
			a.End()
		}
	}
	if u.limit != nil {
		runLoop(u.start, 0, 4)
		runLoop(0, 0, 1)
	} else {
		n := u.end - u.start
		split := u.end - n%4
		runLoop(u.start, split, 4)
		if split != u.end {
			runLoop(split, u.end, 1)
		}
	}
	fc.get(k.acc)
	a.LocalGet(accs[0])
	a.LocalGet(accs[1])
	a.Op(addOp)
	a.LocalGet(accs[2])
	a.LocalGet(accs[3])
	a.Op(addOp)
	a.Op(addOp)
	a.Op(addOp)
	a.LocalSet(fc.local[k.acc])
}

func (fc *fctx) emitReductionSIMD(k *arrayKernel, h uint32) {
	u, a := k.span, &fc.a
	fc.vectorized = true
	idx := fc.temp(wasm.I32, 0)
	vacc := fc.temp(wasm.V128, 0)
	sacc := fc.temp(wasm.I32, 1)
	a.I32Const(0)
	a.SIMD(wasm.I32x4Splat)
	a.LocalSet(vacc)
	a.I32Const(0)
	a.LocalSet(sacc)

	var emitScalar func(v *ir.Value, off int32)
	emitScalar = func(v *ir.Value, off int32) {
		switch {
		case invariant(v, u.loop):
			fc.kernelOperand(v)
		case v.Op == ir.OpDataGet:
			fc.get(v.Args[0])
			a.LocalGet(idx)
			if off > 0 {
				a.I32Const(off)
				a.Op(wasm.OpI32Add)
			}
			a.ArrayGet(h)
		case v.Op == ir.OpNeg:
			a.I32Const(0)
			emitScalar(v.Args[0], off)
			a.Op(wasm.OpI32Sub)
		default:
			emitScalar(v.Args[0], off)
			emitScalar(v.Args[1], off)
			ops, _ := binOpcode(v.Op)
			a.Op(ops[0])
		}
	}
	var emitVec func(v *ir.Value)
	emitVec = func(v *ir.Value) {
		switch {
		case invariant(v, u.loop):
			fc.kernelOperand(v)
			a.SIMD(wasm.I32x4Splat)
		case v.Op == ir.OpDataGet:
			for lane := int32(0); lane < 4; lane++ {
				emitScalar(v, lane)
				if lane == 0 {
					a.SIMD(wasm.I32x4Splat)
				} else {
					a.SIMDLane(wasm.I32x4ReplaceLane, byte(lane))
				}
			}
		case v.Op == ir.OpNeg:
			emitVec(v.Args[0])
			a.SIMD(wasm.I32x4Neg)
		case v.Op == ir.OpAdd:
			emitVec(v.Args[0])
			emitVec(v.Args[1])
			a.SIMD(wasm.I32x4Add)
		case v.Op == ir.OpSub:
			emitVec(v.Args[0])
			emitVec(v.Args[1])
			a.SIMD(wasm.I32x4Sub)
		case v.Op == ir.OpMul:
			emitVec(v.Args[0])
			emitVec(v.Args[1])
			a.SIMD(wasm.I32x4Mul)
		}
	}
	hasGroup := func(width int32) {
		a.LocalGet(idx)
		fc.get(u.limit)
		if width > 1 {
			a.I32Const(width - 1)
			a.Op(wasm.OpI32Sub)
		}
		a.Op(wasm.OpI32LeS)
	}
	runLoop := func(start, end int32, vec bool) {
		width := int32(1)
		if vec {
			width = 4
		}
		if u.limit == nil || width > 1 {
			a.I32Const(start)
			a.LocalSet(idx)
		}
		if u.limit != nil {
			hasGroup(width)
			a.If(wasm.BlockEmpty)
		}
		a.Loop(wasm.BlockEmpty)
		if vec {
			a.LocalGet(vacc)
			emitVec(k.term)
			a.SIMD(wasm.I32x4Add)
			a.LocalSet(vacc)
		} else {
			a.LocalGet(sacc)
			emitScalar(k.term, 0)
			a.Op(wasm.OpI32Add)
			a.LocalSet(sacc)
		}
		a.LocalGet(idx)
		a.I32Const(width)
		a.Op(wasm.OpI32Add)
		if u.limit == nil {
			a.LocalTee(idx)
			a.I32Const(end)
			a.Op(wasm.OpI32LtS)
		} else {
			a.LocalSet(idx)
			hasGroup(width)
		}
		a.BrIf(0)
		a.End()
		if u.limit != nil {
			a.End()
		}
	}
	if u.limit != nil {
		runLoop(u.start, 0, true)
		runLoop(0, 0, false)
	} else {
		n := u.end - u.start
		split := u.end - n%4
		runLoop(u.start, split, true)
		if split != u.end {
			runLoop(split, u.end, false)
		}
	}
	fc.get(k.acc)
	a.LocalGet(vacc)
	a.SIMDLane(wasm.I32x4ExtractLane, 0)
	a.LocalGet(vacc)
	a.SIMDLane(wasm.I32x4ExtractLane, 1)
	a.Op(wasm.OpI32Add)
	a.LocalGet(vacc)
	a.SIMDLane(wasm.I32x4ExtractLane, 2)
	a.LocalGet(vacc)
	a.SIMDLane(wasm.I32x4ExtractLane, 3)
	a.Op(wasm.OpI32Add)
	a.Op(wasm.OpI32Add)
	a.LocalGet(sacc)
	a.Op(wasm.OpI32Add)
	a.Op(wasm.OpI32Add)
	a.LocalSet(fc.local[k.acc])
}

func (fc *fctx) emitMap(k *arrayKernel) {
	u, a := k.span, &fc.a
	h := fc.heapIdx(k.store)
	dst := k.store.Args[0]
	elemT := k.store.Args[2].Type
	vec := vectorOps{lanes: 1}
	if fc.g.o.SIMD && (u.limit != nil || u.end-u.start >= 16) {
		vec = vectorFor(elemT)
	}
	vector := vec.lanes > 1
	if vector {
		fc.vectorized = true
	}
	idx := fc.temp(wasm.I32, 0)
	wt := fc.g.valType(elemT)
	if vector {
		wt = wasm.V128
	}
	outLocal := fc.temp(wt, 1)
	var emitScalar func(v *ir.Value, lane int32)
	emitScalar = func(v *ir.Value, lane int32) {
		switch {
		case invariant(v, u.loop):
			fc.kernelOperand(v)
		case v.Op == ir.OpDataGet:
			fc.get(v.Args[0])
			a.LocalGet(idx)
			if lane > 0 {
				a.I32Const(lane)
				a.Op(wasm.OpI32Add)
			}
			a.ArrayGet(h)
		case v.Op == ir.OpNeg:
			if elemT.Kind == ir.KI32 {
				a.I32Const(0)
				emitScalar(v.Args[0], lane)
				a.Op(wasm.OpI32Sub)
			} else if elemT.Kind == ir.KF32 {
				emitScalar(v.Args[0], lane)
				a.Op(wasm.OpF32Neg)
			} else {
				emitScalar(v.Args[0], lane)
				a.Op(wasm.OpF64Neg)
			}
		case v.Op == ir.OpSqrt, v.Op == ir.OpAbsF:
			emitScalar(v.Args[0], lane)
			ops, _ := unOpcode(v.Op)
			a.Op(ops[kidx(elemT)-2])
		default:
			emitScalar(v.Args[0], lane)
			emitScalar(v.Args[1], lane)
			ops, _ := binOpcode(v.Op)
			a.Op(ops[kidx(elemT)])
		}
	}
	var emitVec func(v *ir.Value)
	emitVec = func(v *ir.Value) {
		switch {
		case invariant(v, u.loop):
			fc.kernelOperand(v)
			a.SIMD(vec.splat)
		case v.Op == ir.OpDataGet:
			for lane := int32(0); lane < vec.lanes; lane++ {
				emitScalar(v, lane)
				if lane == 0 {
					a.SIMD(vec.splat)
				} else {
					a.SIMDLane(vec.replace, byte(lane))
				}
			}
		case v.Op == ir.OpNeg:
			emitVec(v.Args[0])
			a.SIMD(vec.neg)
		case v.Op == ir.OpAbsF:
			emitVec(v.Args[0])
			a.SIMD(vec.abs)
		case v.Op == ir.OpSqrt:
			emitVec(v.Args[0])
			a.SIMD(vec.sqrt)
		default:
			emitVec(v.Args[0])
			emitVec(v.Args[1])
			switch v.Op {
			case ir.OpAdd:
				a.SIMD(vec.add)
			case ir.OpSub:
				a.SIMD(vec.sub)
			case ir.OpMul:
				a.SIMD(vec.mul)
			case ir.OpDivF:
				a.SIMD(vec.div)
			}
		}
	}
	hasGroup := func(width int32) {
		a.LocalGet(idx)
		fc.get(u.limit)
		if width > 1 {
			a.I32Const(width - 1)
			a.Op(wasm.OpI32Sub)
		}
		a.Op(wasm.OpI32LeS)
	}
	runLoop := func(start, end int32, useVec bool) {
		width := int32(1)
		if useVec {
			width = vec.lanes
		}
		if u.limit == nil || width > 1 {
			a.I32Const(start)
			a.LocalSet(idx)
		}
		if u.limit != nil {
			hasGroup(width)
			a.If(wasm.BlockEmpty)
		}
		a.Loop(wasm.BlockEmpty)
		if useVec {
			emitVec(k.mapExpr)
			a.LocalSet(outLocal)
			for lane := int32(0); lane < width; lane++ {
				fc.get(dst)
				a.LocalGet(idx)
				if lane > 0 {
					a.I32Const(lane)
					a.Op(wasm.OpI32Add)
				}
				a.LocalGet(outLocal)
				a.SIMDLane(vec.extract, byte(lane))
				a.ArraySet(h)
			}
		} else {
			fc.get(dst)
			a.LocalGet(idx)
			emitScalar(k.mapExpr, 0)
			a.ArraySet(h)
		}
		a.LocalGet(idx)
		a.I32Const(width)
		a.Op(wasm.OpI32Add)
		if u.limit == nil {
			a.LocalTee(idx)
			a.I32Const(end)
			a.Op(wasm.OpI32LtS)
		} else {
			a.LocalSet(idx)
			hasGroup(width)
		}
		a.BrIf(0)
		a.End()
		if u.limit != nil {
			a.End()
		}
	}
	if u.limit != nil {
		if vector {
			runLoop(u.start, 0, true)
		}
		runLoop(0, 0, false)
	} else if vector {
		n := u.end - u.start
		split := u.end - n%vec.lanes
		runLoop(u.start, split, true)
		if split != u.end {
			runLoop(split, u.end, false)
		}
	} else {
		runLoop(u.start, u.end, false)
	}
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
		fc.vectorized = true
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
		case v.Op == ir.OpNeg:
			if v.Type.Kind == ir.KI32 {
				a.I32Const(0)
				element(v.Args[0], j, lane)
				a.Op(wasm.OpI32Sub)
			} else if v.Type.Kind == ir.KF32 {
				element(v.Args[0], j, lane)
				a.Op(wasm.OpF32Neg)
			} else {
				element(v.Args[0], j, lane)
				a.Op(wasm.OpF64Neg)
			}
		case v.Op == ir.OpSqrt, v.Op == ir.OpAbsF:
			element(v.Args[0], j, lane)
			ops, _ := unOpcode(v.Op)
			a.Op(ops[kidx(v.Type)-2])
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
	if repeats >= 16 {
		a.I32Const(repeats / 4)
		a.LocalSet(counter)
		a.Loop(wasm.BlockEmpty)
		for rep := 0; rep < 4; rep++ {
			for j := 0; j < groups; j++ {
				fc.emitArrayStep(k, vec, t, base, j, acc(j))
			}
		}
		a.LocalGet(counter)
		a.I32Const(1)
		a.Op(wasm.OpI32Sub)
		a.LocalTee(counter)
		a.BrIf(0)
		a.End()
		for rep := int32(0); rep < repeats%4; rep++ {
			for j := 0; j < groups; j++ {
				fc.emitArrayStep(k, vec, t, base, j, acc(j))
			}
		}
	} else {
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
		if step.unary {
			if vec.lanes == 1 {
				switch step.op {
				case ir.OpNeg:
					if k.load.Type.Kind == ir.KI32 {
						a.LocalSet(acc)
						a.I32Const(0)
						a.LocalGet(acc)
						a.Op(wasm.OpI32Sub)
					} else if k.load.Type.Kind == ir.KF32 {
						a.Op(wasm.OpF32Neg)
					} else {
						a.Op(wasm.OpF64Neg)
					}
				case ir.OpAbsF, ir.OpSqrt:
					ops, _ := unOpcode(step.op)
					a.Op(ops[kidx(k.load.Type)-2])
				}
			} else {
				switch step.op {
				case ir.OpNeg:
					a.SIMD(vec.neg)
				case ir.OpAbsF:
					a.SIMD(vec.abs)
				case ir.OpSqrt:
					a.SIMD(vec.sqrt)
				}
			}
			continue
		}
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
		case ir.OpDivF:
			a.SIMD(vec.div)
		}
	}
	a.LocalSet(acc)
}
