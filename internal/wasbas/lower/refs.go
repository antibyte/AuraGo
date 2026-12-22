package lower

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/types"
)

// objectExpr lowers the object expressions of Part 0 P4a §8.2 that natural has no case for:
// member and property reads, Me, Nothing, Is/IsNot, New, user operators and method calls
// without parentheses. ok is false for every other expression, so P3 programs take the
// unchanged paths.
func (fs *fnState) objectExpr(e ast.Expr) (*ir.Value, types.Type, bool) {
	info := fs.l.info
	if lv, ok := fs.memberLval(e); ok {
		return lv.load(), lv.t, true
	}
	switch e := e.(type) {
	case *ast.MeExpr:
		v, t := fs.me()
		return v, t, true
	case *ast.NothingLit:
		var t types.Type = types.TNothing
		if to := info.Convert[e]; to != nil {
			t = to
		}
		return fs.zero(t), t, true
	case *ast.IsExpr:
		return fs.isExpr(e), types.TBoolean, true
	case *ast.CastExpr:
		v, t := fs.castExpr(e)
		return v, t, true
	case *ast.TypeOfExpr:
		return fs.typeOfExpr(e), types.TBoolean, true
	case *ast.NewExpr, *ast.UnaryExpr, *ast.BinaryExpr:
		if c := info.Calls[e]; c != nil {
			v, t := fs.call(c)
			return v, t, true
		}
	case *ast.SelectorExpr:
		if c := info.Calls[e]; c != nil && info.Qualified[e] == nil {
			v, t := fs.call(c)
			return v, t, true
		}
	}
	return nil, nil, false
}

// me returns the current object and its type, the owner class or TYPE. Inside a lambda it is
// the Me that the environment holds (envPrologue).
func (fs *fnState) me() (*ir.Value, types.Type) {
	if fs.envMe != nil {
		return fs.envMe, fs.meType
	}
	if fs.proc == nil || fs.proc.Me == nil {
		panic(internalf("Me outside an instance member"))
	}
	return fs.readVar(fs.proc.Me), fs.proc.Me.Type
}

// null is the Nothing value of a class, interface or Nothing type: a typed const.null.
func (fs *fnState) null(t types.Type) *ir.Value {
	h := fs.l.irType(t).Heap
	return fs.dop(ir.OpConstNull, ir.Ref(h), h)
}

// convertRef converts from Nothing (to the target's default value: "", 0, a zero TYPE, an
// empty array or a typed null) and between reference types. A value whose IR heap differs
// from the target's gets an explicit ref.cast (change request 4); sema only asks for upcasts
// here, and D3's casts check downcasts first. ok is false for every other conversion.
func (fs *fnState) convertRef(v *ir.Value, from, to types.Type) (*ir.Value, bool) {
	if from.Kind() == types.Nothing {
		return fs.zero(to), true
	}
	if !types.IsRef(from) || !types.IsRef(to) {
		return nil, false
	}
	h := fs.l.irType(to).Heap
	if v.Type.Heap == h {
		return v, true
	}
	return fs.dop(ir.OpRefCast, ir.Ref(h), h, v), true
}

// isExpr lowers "a Is b" and "a IsNot b" to ref.eq; the result is a Boolean (-1 or 0).
func (fs *fnState) isExpr(e *ast.IsExpr) *ir.Value {
	a, at := fs.exprT(e.X)
	b, bt := fs.exprT(e.Y)
	if st, ok := at.(*types.StructType); ok && st.Nullable {
		return fs.testNullable(a, st, e.Not)
	}
	if st, ok := bt.(*types.StructType); ok && st.Nullable {
		return fs.testNullable(b, st, e.Not)
	}
	eq := fs.v(ir.OpRefEq, ir.I32, a, b)
	if e.Not {
		eq = fs.v(ir.OpEq, ir.I32, eq, fs.i32(0))
	}
	return fs.v(ir.OpNeg, ir.I32, eq)
}
