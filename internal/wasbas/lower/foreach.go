package lower

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/sema"
	"aurago/internal/wasbas/types"
)

// forEach lowers For Each (Part 0 P4a-21) to a counted loop over a temporary index k from 0
// to n-1:
//   - over an array, the In value and its data are read once; n is the data length and
//     element k is data[k], which walks every rank in row-major storage order;
//   - over a collection, the In value is evaluated once as the receiver of Count and Item,
//     Count is read once, and element k is the Default Item getter called with k.
//
// The loop variable gets each element like an assignment. The loop is a BlockFor, so Exit
// For leaves it and Continue For goes to the increment. As in forStmt, values computed
// before the loop are used inside it.
func (fs *fnState) forEach(s *ast.ForEachStmt) {
	fi := fs.l.info.ForEach[s]
	if fi != nil && fi.Visitor != nil {
		producer, t := fs.object(s.In)
		visitor, _ := fs.closure(fi.Visitor)
		fs.callFunc(fs.l.closureDispatcher(t.(*types.Signature)), producer, visitor)
		return
	}
	if fi == nil || fi.Var == nil {
		panic(internalf("For Each without loop info"))
	}
	id := fs.sid
	var n *ir.Value
	var item func(*ir.Value) *ir.Value
	if fi.Array != nil {
		n, item = fs.arrayItems(s.In, fi.Array)
	} else {
		n, item = fs.collectionItems(fi)
	}
	kv := &tempVar{t: types.TInteger}
	fs.writeVar(kv, fs.i32(0))
	head, body, next, done := fs.f.NewBlock(), fs.f.NewBlock(), fs.f.NewBlock(), fs.f.NewBlock()
	fs.jump(head)
	fs.b = head
	k := fs.readVar(kv)
	fs.branch(fs.v(ir.OpLt, ir.I32, k, n), body, done)
	fs.start(body)
	fs.setLoopVar(fi, item(k))
	fs.push(ast.BlockFor, done, next)
	fs.stmts(s.Body)
	fs.pop()
	fs.jump(next)
	fs.start(next)
	fs.sid = id
	fs.writeVar(kv, fs.v(ir.OpAdd, ir.I32, fs.readVar(kv), fs.i32(1)))
	fs.jump(head)
	fs.seal(head)
	fs.start(done)
}

// arrayItems evaluates the array of a For Each and returns its element count and a reader
// of element k in storage order. The data is read once, so a ReDim in the body does not
// change the walk.
func (fs *fnState) arrayItems(in ast.Expr, t *types.ArrayType) (*ir.Value, func(*ir.Value) *ir.Value) {
	h, dh := fs.arrHeap(t)
	obj, _ := fs.exprT(in)
	data := fs.sget(h, obj, 0)
	n := fs.dop(ir.OpDataLen, ir.I32, dh, data)
	et := fs.l.irType(t.Elem)
	return n, func(k *ir.Value) *ir.Value { return fs.dop(ir.OpDataGet, et, dh, data, k) }
}

// collectionItems evaluates the In expression of a For Each once as the receiver that sema
// gave both Count and Item, reads Count and returns a caller of the Default Item getter with
// the index k in place of its nil Args[0]. Both calls dispatch like any member call.
func (fs *fnState) collectionItems(fi *sema.ForEachInfo) (*ir.Value, func(*ir.Value) *ir.Value) {
	v, t := fs.receiver(fi.Item)
	var n *ir.Value
	if fi.CountField != nil {
		n = fs.countField(fi.CountField, v)
	} else {
		me, f := fs.callee(fi.Count, v, t)
		n, _ = fs.finishCall(fi.Count, f, me, nil, nil)
	}
	me, f := fs.callee(fi.Item, v, t)
	return n, func(k *ir.Value) *ir.Value {
		r, _ := fs.finishCall(fi.Item, f, me, []*ir.Value{k}, nil)
		return r
	}
}

// countField reads a Count field or auto-property m of the collection obj, a class instance
// or a TYPE value. A Shared one is its global.
func (fs *fnState) countField(m *types.Member, obj *ir.Value) *ir.Value {
	if m.Shared {
		for _, s := range fs.l.prog.Shared {
			if s.Member == m {
				return fs.load(s)
			}
		}
		panic(internalf("Shared member %s has no global", m.Name))
	}
	return fs.ownerField(obj, m.Owner, m.Field).load()
}

// setLoopVar stores element v, of type fi.Elem, in the loop variable: converted like an
// assignment (fi.Conv), or copied into the variable's own value for a TYPE (P0-9).
func (fs *fnState) setLoopVar(fi *sema.ForEachInfo, v *ir.Value) {
	lv := fs.symLval(fi.Var)
	if lv.t.Kind() == types.Struct {
		fs.assignStruct(lv, v)
		return
	}
	to := fi.Elem
	if fi.Conv != nil {
		to = fi.Conv
	}
	lv.store(fs.convert(v, fi.Elem, to))
}
