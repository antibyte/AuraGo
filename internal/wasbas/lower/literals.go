package lower

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/types"
)

// arrayLit lowers an array literal {a, b, ...} (Part 0 P4a-20). Sema recorded its type in
// Info.Types: a 0-based one-dimensional array whose element type comes from the target or
// is the dominant type of the elements.
func (fs *fnState) arrayLit(e *ast.ArrayLit) (*ir.Value, types.Type) {
	t, ok := fs.l.info.Types[e].(*types.ArrayType)
	if !ok {
		panic(internalf("array literal without an array type"))
	}
	return fs.packArray(t, e.Elems), t
}

// packArray builds a new 0-based one-dimensional array of type t from elems, for array
// literals and ParamArray packing (Call.Packed). The elements are evaluated left to right
// and converted to the element type as sema recorded; a TYPE element is copied (P0-9), so
// the array never shares a TYPE value with a variable. No elements give an empty array
// (bounds 0 To -1), like an unallocated one.
func (fs *fnState) packArray(t *types.ArrayType, elems []ast.Expr) *ir.Value {
	st, isStruct := t.Elem.(*types.StructType)
	vals := make([]*ir.Value, len(elems))
	for i, x := range elems {
		v, vt := fs.exprT(x)
		v = fs.convert(v, vt, t.Elem)
		if isStruct {
			c := fs.newStruct(st)
			fs.copyCall(st, c, v)
			v = c
		}
		vals[i] = v
	}
	_, dh := fs.arrHeap(t)
	n := fs.i32(int64(len(elems)))
	data := fs.dop(ir.OpDataNew, ir.Ref(dh), dh, n, fs.zero(t.Elem))
	for i, v := range vals {
		fs.dop(ir.OpDataSet, ir.Void, dh, data, fs.i32(int64(i)), v)
	}
	return fs.arrayObj(t, data, []*ir.Value{fs.i32(0)}, []*ir.Value{n})
}
