package lower

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/sema"
	"aurago/internal/wasbas/types"
)

// arrHeap returns the array object type of t and its data type.
func (fs *fnState) arrHeap(t *types.ArrayType) (*ir.HeapType, *ir.HeapType) {
	h := fs.l.irType(t).Heap
	return h, h.Data
}

func (fs *fnState) sget(h *ir.HeapType, obj *ir.Value, field int) *ir.Value {
	v := fs.v(ir.OpStructGet, h.Fields[field].Type, obj)
	v.Heap = h
	v.AuxInt = int64(field)
	return v
}

func (fs *fnState) sset(h *ir.HeapType, obj *ir.Value, field int, val *ir.Value) {
	v := fs.v(ir.OpStructSet, ir.Void, obj, val)
	v.Heap = h
	v.AuxInt = int64(field)
}

// dop emits a heap op with its Heap type set.
func (fs *fnState) dop(op ir.Op, t ir.Type, h *ir.HeapType, args ...*ir.Value) *ir.Value {
	v := fs.v(op, t, args...)
	v.Heap = h
	return v
}

// loopN emits `for k := 0; k < n; k++ { body(k) }` with a temporary SSA variable.
func (fs *fnState) loopN(n *ir.Value, body func(k *ir.Value)) {
	if fs.ins != nil {
		panic(internalf("loop inside the entry prologue"))
	}
	kv := &tempVar{t: types.TInteger}
	fs.writeVar(kv, fs.i32(0))
	head, inner, done := fs.f.NewBlock(), fs.f.NewBlock(), fs.f.NewBlock()
	fs.jump(head)
	fs.b = head
	k := fs.readVar(kv)
	fs.branch(fs.v(ir.OpLt, ir.I32, k, n), inner, done)
	fs.start(inner)
	body(k)
	fs.writeVar(kv, fs.v(ir.OpAdd, ir.I32, k, fs.i32(1)))
	fs.jump(head)
	fs.seal(head)
	fs.start(done)
}

// emptyArray returns an unallocated array (every dimension 0 To -1). It emits no control flow.
func (fs *fnState) emptyArray(t *types.ArrayType) *ir.Value {
	h, dh := fs.arrHeap(t)
	data := fs.dop(ir.OpDataNew, ir.Ref(dh), dh, fs.i32(0), fs.zero(t.Elem))
	fields := []*ir.Value{data}
	for d := 0; d < t.Rank; d++ {
		fields = append(fields, fs.i32(0), fs.i32(0))
	}
	return fs.dop(ir.OpStructNew, ir.Ref(h), h, append(fields, fs.i32(0))...)
}

// newData allocates total default elements; TYPE elements each get a fresh value.
func (fs *fnState) newData(t *types.ArrayType, total *ir.Value) *ir.Value {
	_, dh := fs.arrHeap(t)
	data := fs.dop(ir.OpDataNew, ir.Ref(dh), dh, total, fs.zero(t.Elem))
	if inner, ok := t.Elem.(*types.ArrayType); ok {
		fs.loopN(total, func(k *ir.Value) {
			fs.dop(ir.OpDataSet, ir.Void, dh, data, k, fs.emptyArray(inner))
		})
	}
	if st, ok := t.Elem.(*types.StructType); ok {
		fs.loopN(total, func(k *ir.Value) {
			fs.dop(ir.OpDataSet, ir.Void, dh, data, k, fs.newStruct(st))
		})
	}
	return data
}

func (fs *fnState) arrayObj(t *types.ArrayType, data *ir.Value, lbs, lens []*ir.Value) *ir.Value {
	return fs.arrayHeader(t, data, lbs, lens, false)
}

func (fs *fnState) arrayHeader(t *types.ArrayType, data *ir.Value, lbs, lens []*ir.Value, fixed bool) *ir.Value {
	h, _ := fs.arrHeap(t)
	fields := []*ir.Value{data}
	for d := range lbs {
		fields = append(fields, lbs[d], lens[d])
	}
	var flag int64
	if fixed {
		flag = 1
	}
	return fs.dop(ir.OpStructNew, ir.Ref(h), h, append(fields, fs.i32(flag))...)
}

func (fs *fnState) intExpr(e ast.Expr) *ir.Value {
	v, t := fs.exprT(e)
	return fs.convert(v, t, types.TInteger)
}

// bounds evaluates Dim/ReDim bounds: lower bounds, lengths (error 9) and the element count (error 7).
// base is the lower bound of a dimension written without one (Symbol.Base, P4b-12).
func (fs *fnState) bounds(dims []*ast.Bound, base int64) (lbs, lens []*ir.Value, total *ir.Value) {
	for _, d := range dims {
		var lb *ir.Value
		if d.Lower != nil {
			lb = fs.intExpr(d.Lower)
		} else {
			lb = fs.i32(base)
		}
		ub := fs.intExpr(d.Upper)
		n := fs.rt("rt_arr_dim", lb, ub, fs.stmtVal())
		lbs, lens = append(lbs, lb), append(lens, n)
		if total == nil {
			total = n
		} else {
			total = fs.rt("rt_arr_mul", total, n, fs.stmtVal())
		}
	}
	return lbs, lens, total
}

func arrayOf(sym *sema.Symbol) *types.ArrayType {
	t, ok := sym.Type.(*types.ArrayType)
	if !ok {
		panic(internalf("%s is not an array", sym.Name))
	}
	return t
}

// arrayRef evaluates a variable or a qualified array field exactly once.
func (fs *fnState) arrayRef(e ast.Expr) (*ir.Value, *types.ArrayType, int64) {
	if id, ok := e.(*ast.Ident); ok {
		if mr := fs.l.info.Members[id]; mr != nil {
			return fs.memberRefLval(mr).load(), mr.Member.Type.(*types.ArrayType), 0
		}
		sym := fs.symOf(id)
		return fs.load(sym), arrayOf(sym), fs.baseOf(id)
	}
	v, typ := fs.exprT(e)
	return v, typ.(*types.ArrayType), 0
}

// dimArray stores a new array object: allocated with bounds, or unallocated for "()".
func (fs *fnState) dimArray(sym *sema.Symbol, dv *ast.DimVar) {
	t := arrayOf(sym)
	if dv.Dims == nil {
		fs.store(sym, fs.emptyArray(t))
		return
	}
	lbs, lens, total := fs.bounds(dv.Dims, int64(sym.Base))
	fs.store(sym, fs.arrayHeader(t, fs.newData(t, total), lbs, lens, !sym.Dynamic))
}

// redim replaces data and bounds of the existing object in place, so every variable,
// parameter and field that holds the array sees the change.
func (fs *fnState) redim(s *ast.ReDimStmt) {
	for _, item := range s.Items {
		obj, t, base := fs.arrayRef(item.Name)
		h, _ := fs.arrHeap(t)
		lbs, lens, total := fs.bounds(item.Dims, base)
		fixed := fs.sget(h, obj, 1+2*t.Rank)
		fs.raiseIfNonZero(fs.v(ir.OpMul, ir.I32, fixed, fs.i32(9)))
		data := fs.newData(t, total)
		if s.Preserve {
			fs.preserve(t, obj, data, lbs, lens)
		}
		fs.sset(h, obj, 0, data)
		for d := range lbs {
			fs.sset(h, obj, 1+2*d, lbs[d])
			fs.sset(h, obj, 2+2*d, lens[d])
		}
	}
}

// preserve copies every old element whose absolute indices lie inside the new bounds.
func (fs *fnState) preserve(t *types.ArrayType, obj, data *ir.Value, lbs, lens []*ir.Value) {
	h, dh := fs.arrHeap(t)
	old := fs.sget(h, obj, 0)
	var olbs, olens []*ir.Value
	for d := 0; d < t.Rank; d++ {
		olbs = append(olbs, fs.sget(h, obj, 1+2*d))
		olens = append(olens, fs.sget(h, obj, 2+2*d))
	}
	et := fs.l.irType(t.Elem)
	n := fs.dop(ir.OpDataLen, ir.I32, dh, old)
	fs.loopN(n, func(f *ir.Value) {
		rest := f
		rel := make([]*ir.Value, t.Rank)
		for d := t.Rank - 1; d >= 0; d-- {
			rel[d] = fs.v(ir.OpRemS, ir.I32, rest, olens[d])
			if d > 0 {
				rest = fs.v(ir.OpDivS, ir.I32, rest, olens[d])
			}
		}
		var inside, flat *ir.Value
		for d := 0; d < t.Rank; d++ {
			nr := fs.v(ir.OpSub, ir.I32, fs.v(ir.OpAdd, ir.I32, olbs[d], rel[d]), lbs[d])
			ok := fs.v(ir.OpLtU, ir.I32, nr, lens[d])
			if inside == nil {
				inside, flat = ok, nr
			} else {
				inside = fs.v(ir.OpAnd, ir.I32, inside, ok)
				flat = fs.v(ir.OpAdd, ir.I32, fs.v(ir.OpMul, ir.I32, flat, lens[d]), nr)
			}
		}
		copyB, join := fs.f.NewBlock(), fs.f.NewBlock()
		fs.branch(inside, copyB, join)
		fs.start(copyB)
		fs.dop(ir.OpDataSet, ir.Void, dh, data, flat, fs.dop(ir.OpDataGet, et, dh, old, f))
		fs.jump(join)
		fs.start(join)
	})
}

// erase makes a dynamic array unallocated and resets a fixed array to default elements.
func (fs *fnState) erase(s *ast.EraseStmt) {
	for _, id := range s.Names {
		obj, t, _ := fs.arrayRef(id)
		h, dh := fs.arrHeap(t)
		fixed, dynamic, done := fs.f.NewBlock(), fs.f.NewBlock(), fs.f.NewBlock()
		fs.branch(fs.sget(h, obj, 1+2*t.Rank), fixed, dynamic)
		fs.start(fixed)
		old := fs.sget(h, obj, 0)
		fs.sset(h, obj, 0, fs.newData(t, fs.dop(ir.OpDataLen, ir.I32, dh, old)))
		fs.jump(done)
		fs.start(dynamic)
		fs.sset(h, obj, 0, fs.dop(ir.OpDataNew, ir.Ref(dh), dh, fs.i32(0), fs.zero(t.Elem)))
		for d := 0; d < t.Rank; d++ {
			fs.sset(h, obj, 1+2*d, fs.i32(0))
			fs.sset(h, obj, 2+2*d, fs.i32(0))
		}
		fs.jump(done)
		fs.start(done)
	}
}

// elemLval resolves an element: rel = sub - lb, check.bounds rel < len, flat = flat*len + rel.
func (fs *fnState) elemLval(e *ast.CallExpr) lval {
	ix := fs.l.info.Indexes[e]
	if ix == nil {
		panic(internalf("array access without index info"))
	}
	t := ix.Array
	h, dh := fs.arrHeap(t)
	obj, _ := fs.exprT(e.Fun)
	var flat *ir.Value
	for d, sub := range ix.Subscripts {
		s := fs.intExpr(sub)
		lb := fs.sget(h, obj, 1+2*d)
		n := fs.sget(h, obj, 2+2*d)
		rel := fs.v(ir.OpSub, ir.I32, s, lb)
		fs.checkOp(ir.OpCheckBounds, 0, rel, n)
		if flat == nil {
			flat = rel
		} else {
			flat = fs.v(ir.OpAdd, ir.I32, fs.v(ir.OpMul, ir.I32, flat, n), rel)
		}
	}
	data := fs.sget(h, obj, 0)
	et := fs.l.irType(t.Elem)
	return lval{t: t.Elem, load: func() *ir.Value { return fs.dop(ir.OpDataGet, et, dh, data, flat) }, store: func(v *ir.Value) { fs.dop(ir.OpDataSet, ir.Void, dh, data, flat, v) }}
}

// bound lowers LBound/UBound; a dimension outside 1..rank raises 9.
func (fs *fnState) bound(name string, args []*ir.Value, ts []types.Type) *ir.Value {
	t, ok := ts[0].(*types.ArrayType)
	if !ok {
		panic(internalf("%s of a non-array", name))
	}
	h, _ := fs.arrHeap(t)
	obj := args[0]
	dm1 := fs.v(ir.OpSub, ir.I32, args[1], fs.i32(1))
	fs.checkOp(ir.OpCheckBounds, 0, dm1, fs.i32(int64(t.Rank)))
	var res *ir.Value
	for d := 0; d < t.Rank; d++ {
		v := fs.sget(h, obj, 1+2*d)
		if name == "ubound" {
			v = fs.v(ir.OpSub, ir.I32, fs.v(ir.OpAdd, ir.I32, v, fs.sget(h, obj, 2+2*d)), fs.i32(1))
		}
		if res == nil {
			res = v
		} else {
			res = fs.v(ir.OpSelect, ir.I32, fs.v(ir.OpEq, ir.I32, dm1, fs.i32(int64(d))), v, res)
		}
	}
	return res
}
