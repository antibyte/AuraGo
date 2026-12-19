package lower

import (
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/types"
)

// constPowExp returns the exponent of x ^ n when n is a constant 2, 3 or 4, also behind the widening that sema
// puts around an Integer or Single exponent. These conversions are exact for 2, 3 and 4.
func constPowExp(b *ir.Value) (int, bool) {
	for (b.Op == ir.OpI2F || b.Op == ir.OpF2F || b.Op == ir.OpExtendS) && len(b.Args) == 1 {
		b = b.Args[0]
	}
	var e float64
	switch b.Op {
	case ir.OpConstF64, ir.OpConstF32:
		e = b.AuxF
	case ir.OpConstI32, ir.OpConstI64:
		e = float64(b.AuxInt)
	default:
		return 0, false
	}
	if e == 2 || e == 3 || e == 4 {
		return int(e), true
	}
	return 0, false
}

// powConst lowers x ^ 2, x ^ 3 and x ^ 4 as multiplications in the association order of rt_pow's repeated
// squaring (x*x, x*(x*x), (x*x)*(x*x)), so the value is bit-identical to the call and to the interpreter. x is
// an already evaluated operand and is read, not re-evaluated.
func (fs *fnState) powConst(a *ir.Value, at types.Type, b *ir.Value) (*ir.Value, bool) {
	n, ok := constPowExp(b)
	if !ok {
		return nil, false
	}
	x := fs.convert(a, at, types.TDouble)
	sq := fs.v(ir.OpMul, ir.F64, x, x)
	switch n {
	case 2:
		return sq, true
	case 3:
		return fs.v(ir.OpMul, ir.F64, x, sq), true
	}
	return fs.v(ir.OpMul, ir.F64, sq, sq), true
}
