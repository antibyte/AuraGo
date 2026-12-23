package lower

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/types"
)

func (fs *fnState) scalarOp(t types.Type, op string, a, b *ir.Value) *ir.Value {
	v := fs.host("wb.scalar_op", fs.strConst(t.String()), fs.strConst(op), a, b)
	if op == "/" || op == "Mod" || op == "\\" {
		fs.raiseIfNonZero(fs.v(ir.OpMul, ir.I32, fs.strCompare(ir.OpEq, v, fs.strConst("!")), fs.i32(11)))
	}
	fs.raiseIfNonZero(fs.v(ir.OpMul, ir.I32, fs.strCompare(ir.OpEq, v, fs.strConst("")), fs.i32(6)))
	return v
}

func (fs *fnState) scalarBinary(op ast.BinaryOp, a *ir.Value, at types.Type, b *ir.Value, bt types.Type) (*ir.Value, types.Type) {
	t := at
	if t.Kind() != types.Scalar {
		t = bt
	}
	a, b = fs.convert(a, at, t), fs.convert(b, bt, t)
	if cmp, ok := cmpOps[op]; ok {
		order := fs.scalarOp(t, "cmp", a, b)
		// Compare the -1/0/1 result as a signed integer.
		less := fs.strCompare(ir.OpEq, order, fs.strConst("-1"))
		more := fs.strCompare(ir.OpEq, order, fs.strConst("1"))
		return fs.compare(cmp, fs.v(ir.OpSub, ir.I32, more, less), types.TInteger, fs.i32(0), types.TInteger), types.TBoolean
	}
	return fs.scalarOp(t, op.Symbol(), a, b), t
}
