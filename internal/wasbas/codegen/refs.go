package codegen

import (
	"math"

	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/wasm"
)

// refCast emits ref.cast null to v.Heap. An upcast (the operand's class derives from the target)
// needs no instruction: wasm subtyping accepts the operand as it is (Part D change request 4).
func (fc *fctx) refCast(v *ir.Value) {
	x := v.Args[0]
	fc.get(x)
	if h := x.Type.Heap; h != nil && h.DerivesFrom(v.Heap) {
		return
	}
	fc.a.RefCast(wasm.RefNull(wasm.HeapType(fc.heapIdx(v))))
}

// testCond pushes the i32 condition of a test op: 1 exactly when the matching check would raise.
// The sequences are the ones the checks hand to raiseIf.
func (fc *fctx) testCond(v *ir.Value) {
	a := &fc.a
	switch v.Op {
	case ir.OpTestBounds:
		fc.get(v.Args[0])
		fc.get(v.Args[1])
		a.Op(wasm.OpI32GeU)
	case ir.OpTestNull:
		fc.get(v.Args[0])
		a.RefIsNull()
	case ir.OpTestDivZero:
		fc.get(v.Args[0])
		if kidx(v.Args[0].Type) == 0 {
			a.Op(wasm.OpI32Eqz)
		} else {
			a.Op(wasm.OpI64Eqz)
		}
	case ir.OpTestOverflow:
		fc.overflowCond(v)
	case ir.OpTestF2I:
		fc.f2iCond(v)
	case ir.OpTestNarrow:
		fc.get(v.Args[0])
		a.I64Const(math.MinInt32)
		a.Op(wasm.OpI64LtS)
		fc.get(v.Args[0])
		a.I64Const(math.MaxInt32)
		a.Op(wasm.OpI64GtS)
		a.Op(wasm.OpI32Or)
	}
}
