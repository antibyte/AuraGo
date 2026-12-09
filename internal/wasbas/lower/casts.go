package lower

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/types"
)

// isObject reports a class or interface type.
func isObject(t types.Type) bool {
	switch t.(type) {
	case *types.ClassType, *types.InterfaceType:
		return true
	}
	return false
}

// castExpr lowers DirectCast, TryCast and CType (Part 0 P4a §4.7). A class or interface
// cast that is not a widening is checked at run time: Nothing stays Nothing, and a wrong
// class raises 13 (DirectCast, CType) or gives Nothing (TryCast). Every other cast
// (identity, widening, Nothing, numbers, enums) is the operand with the conversion that
// sema recorded.
func (fs *fnState) castExpr(e *ast.CastExpr) (*ir.Value, types.Type) {
	to := fs.l.info.TypeRefs[e.Type]
	v, t := fs.exprT(e.X)
	if !isObject(to) || !isObject(t) || types.Widens(t, to) {
		return fs.convert(v, t, to), to
	}
	h := fs.l.irType(to).Heap
	if e.Kind == ast.CastTry {
		return fs.tryCast(v, to, h), to
	}
	ok, bad := fs.f.NewBlock(), fs.f.NewBlock()
	fs.testCast(v, to, ok, bad)
	fs.start(bad)
	fs.raise(fs.i32(13))
	fs.start(ok)
	return fs.refTo(v, h), to
}

// testCast ends the current block with the run-time test of a cast: Nothing and instances
// of to go to pass, everything else to fail.
func (fs *fnState) testCast(v *ir.Value, to types.Type, pass, fail *ir.Block) {
	test := fs.f.NewBlock()
	fs.cur().SetIf(fs.v(ir.OpTestNull, ir.I32, v), ir.Edge{To: pass}, ir.Edge{To: test})
	fs.start(test)
	fs.cur().SetIf(fs.instanceOf(v, to), ir.Edge{To: pass}, ir.Edge{To: fail})
	fs.b = nil
}

// tryCast is TryCast(v, to): v as a reference to h when it is Nothing or an instance of to
// (ref.cast passes Nothing through), else Nothing.
func (fs *fnState) tryCast(v *ir.Value, to types.Type, h *ir.HeapType) *ir.Value {
	tmp := &tempVar{t: to}
	fs.writeVar(tmp, fs.null(to))
	hit, miss, done := fs.f.NewBlock(), fs.f.NewBlock(), fs.f.NewBlock()
	fs.testCast(v, to, hit, miss)
	fs.start(hit)
	fs.writeVar(tmp, fs.refTo(v, h))
	fs.jump(done)
	fs.start(miss)
	fs.jump(done)
	fs.start(done)
	return fs.readVar(tmp)
}

// typeOfExpr lowers "TypeOf x Is T" to a Boolean: False for Nothing, else the instance
// test. "IsNot" is its negation, so it is True for Nothing.
func (fs *fnState) typeOfExpr(e *ast.TypeOfExpr) *ir.Value {
	to := fs.l.info.TypeRefs[e.Type]
	v, _ := fs.exprT(e.X)
	tmp := &tempVar{t: types.TBoolean}
	fs.writeVar(tmp, fs.i32(0))
	test, done := fs.f.NewBlock(), fs.f.NewBlock()
	fs.cur().SetIf(fs.v(ir.OpTestNull, ir.I32, v), ir.Edge{To: done}, ir.Edge{To: test})
	fs.start(test)
	fs.writeVar(tmp, fs.v(ir.OpNeg, ir.I32, fs.instanceOf(v, to)))
	fs.jump(done)
	fs.start(done)
	r := fs.readVar(tmp)
	if e.Not {
		r = fs.v(ir.OpNot, ir.I32, r)
	}
	return r
}

// instanceOf is the i32 test "the object v (not Nothing) is an instance of to": the class
// id range check T.ID <= cid <= T.Last for a class, $isa_<I> for an interface.
func (fs *fnState) instanceOf(v *ir.Value, to types.Type) *ir.Value {
	cid := fs.sget(fs.l.objectHeap(), v, 0)
	switch to := to.(type) {
	case *types.ClassType:
		if to.ID == to.Last {
			return fs.v(ir.OpEq, ir.I32, cid, fs.i32(int64(to.ID)))
		}
		d := fs.v(ir.OpSub, ir.I32, cid, fs.i32(int64(to.ID)))
		return fs.v(ir.OpLeU, ir.I32, d, fs.i32(int64(to.Last-to.ID)))
	case *types.InterfaceType:
		return fs.callFunc(fs.l.isaFunc(to), cid)
	}
	panic(internalf("type test against %s", to))
}

// isaFunc is $isa_<I>(cid): 1 when the class with that id implements the interface it,
// else 0. Its Switch lists every class id; ids outside the table give 0.
func (l *lowerer) isaFunc(it *types.InterfaceType) *ir.Func {
	return l.genFunc("$isa_"+it.IRName(), []ir.Type{ir.I32}, []ir.Type{ir.I32}, func(fs *fnState) {
		yes, no := fs.f.NewBlock(), fs.f.NewBlock()
		cases := make([]ir.Edge, len(l.prog.Classes))
		for i, k := range l.prog.Classes {
			cases[i] = ir.Edge{To: no}
			if k.Implements(it) {
				cases[i] = ir.Edge{To: yes}
			}
		}
		fs.cur().SetSwitch(fs.f.Entry().Params[0], cases, ir.Edge{To: no})
		fs.start(yes)
		fs.cur().SetReturn(fs.i32(1))
		fs.start(no)
		fs.cur().SetReturn(fs.i32(0))
	})
}
