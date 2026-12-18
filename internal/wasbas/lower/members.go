package lower

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/sema"
	"aurago/internal/wasbas/types"
)

// callFunc emits the call of a user procedure, method, accessor, operator, constructor, init
// proc, dispatcher or lambda f. Its type is Void, the single result, or a tuple of the
// results. Part E attaches its unwind check here.
func (fs *fnState) callFunc(f *ir.Func, args ...*ir.Value) *ir.Value {
	t := ir.Void
	switch len(f.Results) {
	case 0:
	case 1:
		t = f.Results[0]
	default:
		t = ir.Tuple(f.Results...)
	}
	fs.noteThreadCall(f)
	call := fs.v(ir.OpCall, t, args...)
	call.Func = f
	if fs.exc != nil && mayThrow(f) {
		fs.afterCall()
	}
	return call
}

// checkNull raises error 91 when the object x is Nothing.
func (fs *fnState) checkNull(x *ir.Value) {
	fs.checkOp(ir.OpCheckNull, 0, x)
}

// object evaluates a receiver. A class or interface value is checked for Nothing, except an
// explicit Me.
func (fs *fnState) object(e ast.Expr) (*ir.Value, types.Type) {
	v, t := fs.exprT(e)
	if _, isMe := e.(*ast.MeExpr); !isMe && types.IsRef(t) {
		fs.checkNull(v)
	}
	return v, t
}

// receiver evaluates the receiver of a member call and returns it with its static type: the
// receiver expression, checked for Nothing, or the current Me. A Shared call has no Me (nil,
// nil); its receiver, if written, is evaluated and dropped. callee converts the value to the
// Me parameter of the function that runs.
func (fs *fnState) receiver(c *sema.Call) (*ir.Value, types.Type) {
	if c.Static || c.Proc.Me == nil {
		if c.Recv != nil {
			fs.exprT(c.Recv)
		}
		return nil, nil
	}
	if c.Recv != nil {
		return fs.object(c.Recv)
	}
	return fs.me()
}

// target is the IR function of c.Proc, the callee of a direct call. callee (dispatch.go)
// decides whether a member call is direct.
func (fs *fnState) target(c *sema.Call) *ir.Func {
	f := fs.l.funcs[c.Proc]
	if f == nil {
		panic(internalf("procedure %s has no IR function", c.Proc.IRName()))
	}
	return f
}

// methodCall lowers a method, accessor or user operator call, and the base constructor call
// of ctorPrologue: the receiver first, then the arguments in parameter order.
func (fs *fnState) methodCall(c *sema.Call) (*ir.Value, types.Type) {
	v, t := fs.receiver(c)
	me, f := fs.callee(c, v, t)
	args, outs := fs.callArgs(c, len(c.Proc.Params))
	return fs.finishCall(c, f, me, args, outs)
}

// compoundCall lowers "target op= value" with a user operator (Info.Calls[assignStmt], Args
// [Target, Value]). The target is read once through lv; assign converts the result back.
func (fs *fnState) compoundCall(c *sema.Call, lv lval) (*ir.Value, types.Type) {
	ps := c.Proc.Params
	a := fs.convert(lv.load(), lv.t, ps[0].Type)
	b, bt := fs.exprT(c.Args[1])
	b = fs.convert(b, bt, ps[1].Type)
	return fs.finishCall(c, fs.target(c), nil, []*ir.Value{a, b}, nil)
}

// memberLval resolves a full property access (Info.Props) or a field, auto-property or Shared
// member access (Info.Members). ok is false for every other expression.
func (fs *fnState) memberLval(e ast.Expr) (lval, bool) {
	info := fs.l.info
	if pr := info.Props[e]; pr != nil {
		return fs.propLval(pr), true
	}
	if mr := info.Members[e]; mr != nil {
		return fs.memberRefLval(mr), true
	}
	return lval{}, false
}

// memberRefLval is the location of a MemberRef. A Shared member is its global, and a written
// receiver is evaluated and dropped. An instance member is a field of the receiver or of Me.
func (fs *fnState) memberRefLval(mr *sema.MemberRef) lval {
	if mr.Member.Shared {
		if mr.Recv != nil {
			fs.exprT(mr.Recv)
		}
		return fs.symLval(mr.Sym)
	}
	var obj *ir.Value
	if mr.Recv != nil {
		obj, _ = fs.object(mr.Recv)
	} else {
		obj, _ = fs.me()
	}
	return fs.ownerField(obj, mr.Member.Owner, mr.Field)
}

// ownerField is field f of obj, declared by owner: a class or a TYPE.
func (fs *fnState) ownerField(obj *ir.Value, owner types.Type, f *types.Field) lval {
	switch o := owner.(type) {
	case *types.ClassType:
		return fs.classField(obj, o, f)
	case *types.StructType:
		h := fs.l.structs[o]
		return lval{t: f.Type, load: func() *ir.Value { return fs.sget(h, obj, f.Index) }, store: func(v *ir.Value) { fs.sset(h, obj, f.Index, v) }}
	}
	panic(internalf("field %s of %s", f.Name, owner))
}

// classField is field f of obj, declared by class ct.
func (fs *fnState) classField(obj *ir.Value, ct *types.ClassType, f *types.Field) lval {
	return lval{t: f.Type, load: func() *ir.Value { return fs.fieldGet(obj, ct, f) }, store: func(v *ir.Value) { fs.fieldSet(obj, ct, f, v) }}
}

// fieldGet reads field f of class ct (its declaring class) from obj, which may be a derived
// class. IR field 0 is the class id.
func (fs *fnState) fieldGet(obj *ir.Value, ct *types.ClassType, f *types.Field) *ir.Value {
	return fs.sget(fs.l.classHeap(ct), obj, f.Index+1)
}

// fieldSet writes field f of class ct in obj.
func (fs *fnState) fieldSet(obj *ir.Value, ct *types.ClassType, f *types.Field, v *ir.Value) {
	fs.sset(fs.l.classHeap(ct), obj, f.Index+1, v)
}

// propLval is a full property access. The receiver and the index arguments are evaluated
// once, so a compound assignment runs the getter and then the setter on the same values; the
// setter gets the new value as its last argument. A plain write has only Set, whose Args are
// the index arguments.
func (fs *fnState) propLval(pr *sema.PropRef) lval {
	c, n := pr.Get, 0
	if c != nil {
		n = len(c.Proc.Params)
	} else {
		c = pr.Set
		n = len(c.Proc.Params) - 1
	}
	v, t := fs.receiver(c)
	args, _ := fs.callArgs(c, n)
	load := func() *ir.Value {
		me, f := fs.callee(pr.Get, v, t)
		r, _ := fs.finishCall(pr.Get, f, me, args, nil)
		return r
	}
	store := func(x *ir.Value) {
		me, f := fs.callee(pr.Set, v, t)
		fs.finishCall(pr.Set, f, me, append(append([]*ir.Value(nil), args...), x), nil)
	}
	return lval{t: pr.Member.Type, load: load, store: store}
}
