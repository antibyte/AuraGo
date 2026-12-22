package lower

import (
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/types"
)

func (fs *fnState) testNullable(v *ir.Value, st *types.StructType, present bool) *ir.Value {
	flag := fs.sget(fs.l.structs[st], v, 0)
	if present {
		return flag
	}
	return fs.v(ir.OpNeg, ir.I32, fs.v(ir.OpEq, ir.I32, flag, fs.i32(0)))
}

func (fs *fnState) putValueField(obj *ir.Value, st *types.StructType, index int, value *ir.Value) {
	h := fs.l.structs[st]
	if child, ok := st.Fields[index].Type.(*types.StructType); ok {
		fs.copyCall(child, fs.sget(h, obj, index), value)
		return
	}
	fs.sset(h, obj, index, value)
}
