package codegen

import (
	"math"

	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/wasm"
)

// constOperand returns the value of an integer constant operand.
func constOperand(v *ir.Value) (int64, bool) {
	if v.Op == ir.OpConstI32 || v.Op == ir.OpConstI64 {
		return v.AuxInt, true
	}
	return 0, false
}

// addSubConstCond pushes "x + c" or "x - c" overflows as one signed compare of x with a limit, for a constant
// operand c. It reports false when neither operand shape applies (a constant minuend of a subtraction).
// The limit is exact in the integer type: MIN - c with c < 0 and MAX + c with c < 0 stay in range, also for
// c = MIN, where the limits are 0 and -1.
func (fc *fctx) addSubConstCond(v *ir.Value, k int) bool {
	x, y := v.Args[0], v.Args[1]
	add := ir.ArithKind(v.AuxInt) == ir.ArithAdd
	c, ok := constOperand(y)
	if !ok && add {
		x, y = y, x
		c, ok = constOperand(y)
	}
	if !ok {
		return false
	}
	max := int64(math.MaxInt32)
	if k == 1 {
		max = math.MaxInt64
	}
	min := minInt(k)
	a := &fc.a
	fc.consume(x)
	switch {
	case add && c >= 0:
		fc.iconst(k, max-c)
		a.Op(opGtS(k))
	case add:
		fc.iconst(k, min-c)
		a.Op(opLtS(k))
	case c >= 0:
		fc.iconst(k, min+c)
		a.Op(opLtS(k))
	default:
		fc.iconst(k, max+c)
		a.Op(opGtS(k))
	}
	return true
}

func opGtS(k int) byte {
	if k == 0 {
		return wasm.OpI32GtS
	}
	return wasm.OpI64GtS
}

func opLtS(k int) byte {
	if k == 0 {
		return wasm.OpI32LtS
	}
	return wasm.OpI64LtS
}

// mulOverflow64Cond pushes "x * y overflows" for 64-bit operands. When both fit in 32 bits the product fits in
// 64 and the division check is skipped: x + 2^31 and y + 2^31 (wrapping) are below 2^32 exactly for the values
// in -2^31 .. 2^31-1, and the or of both has no bit above 31 then.
func (fc *fctx) mulOverflow64Cond(x, y *ir.Value) {
	a := &fc.a
	fc.get(x)
	a.I64Const(1 << 31)
	a.Op(wasm.OpI64Add)
	fc.get(y)
	a.I64Const(1 << 31)
	a.Op(wasm.OpI64Add)
	a.Op(wasm.OpI64Or)
	a.I64Const(32)
	a.Op(wasm.OpI64ShrU)
	a.Op(wasm.OpI64Eqz)
	a.If(wasm.BlockOf(wasm.I32))
	a.I32Const(0)
	a.Else()
	fc.get(x)
	a.Op(wasm.OpI64Eqz)
	a.If(wasm.BlockOf(wasm.I32))
	a.I32Const(0)
	a.Else()
	fc.get(x)
	a.I64Const(-1)
	a.Op(wasm.OpI64Eq)
	a.If(wasm.BlockOf(wasm.I32))
	fc.get(y)
	a.I64Const(math.MinInt64)
	a.Op(wasm.OpI64Eq)
	a.Else()
	fc.get(x)
	fc.get(y)
	a.Op(wasm.OpI64Mul)
	fc.get(x)
	a.Op(wasm.OpI64DivS)
	fc.get(y)
	a.Op(wasm.OpI64Ne)
	a.End()
	a.End()
	a.End()
}
