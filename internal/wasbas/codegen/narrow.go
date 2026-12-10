package codegen

import (
	"math"

	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/wasm"
)

// narrowCond pushes the i32 condition of check.narrow and test.narrow (P4b
// section 7.1): 1 exactly when the operand lies outside the range of the
// narrow kind in AuxInt. Kind 0 compares the i64 operand with the int32 range
// exactly as before P4b. The small kinds bias the i32 operand by -lo so that
// one unsigned compare covers both ends: x-lo >u hi-lo.
func (fc *fctx) narrowCond(v *ir.Value) {
	a := &fc.a
	x := v.Args[0]
	k := ir.NarrowKind(v.AuxInt)
	if k == ir.NarrowI32 {
		fc.get(x)
		a.I64Const(math.MinInt32)
		a.Op(wasm.OpI64LtS)
		fc.get(x)
		a.I64Const(math.MaxInt32)
		a.Op(wasm.OpI64GtS)
		a.Op(wasm.OpI32Or)
		return
	}
	lo, hi := k.Range()
	fc.get(x)
	if lo != 0 {
		a.I32Const(int32(-lo))
		a.Op(wasm.OpI32Add)
	}
	a.I32Const(int32(hi - lo))
	a.Op(wasm.OpI32GtU)
}
