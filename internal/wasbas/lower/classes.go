package lower

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/sema"
	"aurago/internal/wasbas/types"
)

// objectHeap returns the root class type Object {cid} (Part 0 P4a §8.2). Interface values and
// Nothing are references to it. It is made on first use, so a program without objects keeps
// its type list.
func (l *lowerer) objectHeap() *ir.HeapType {
	return l.m.ClassType("Object", nil, []ir.Field{{Name: "cid", Type: ir.I32}})
}

// classHeap returns the class type C_<IRName> of ct.
func (l *lowerer) classHeap(ct *types.ClassType) *ir.HeapType {
	h := l.classes[ct]
	if h == nil {
		panic(internalf("class %s is not declared", ct))
	}
	return h
}

// declareClasses creates Object and an empty class type per class in Program.Classes order
// (DFS preorder, so every base comes before its derived classes). It runs before
// declareStructs because TYPE fields may hold objects; fillClasses adds the fields.
func (l *lowerer) declareClasses() {
	if len(l.prog.Classes) == 0 {
		return
	}
	obj := l.objectHeap()
	for _, ct := range l.prog.Classes {
		super := obj
		if ct.Base != nil {
			super = l.classHeap(ct.Base)
		}
		l.classes[ct] = l.m.ClassType("C_"+ct.IRName(), super, nil)
	}
}

// fillClasses gives every class type its fields: cid, then ClassType.Fields with the base
// fields first. A base is therefore a prefix of each derived class, and the IR index of a
// field is Field.Index + 1.
func (l *lowerer) fillClasses() {
	for _, ct := range l.prog.Classes {
		fields := []ir.Field{{Name: "cid", Type: ir.I32}}
		for _, f := range ct.Fields {
			fields = append(fields, ir.Field{Name: f.Name, Type: l.irType(f.Type)})
		}
		l.classes[ct].Fields = fields
	}
}

// declareShared creates the global of each Shared field and auto-property, named
// g_<owner>.<name>. They come after the statics, so P3 programs keep their global list.
func (l *lowerer) declareShared() {
	for _, s := range l.prog.Shared {
		l.globals[s] = l.m.AddGlobal("g_"+types.IRName(s.Member.Owner)+"."+s.Name, l.irType(s.Type))
	}
}

// allocFunc is $new_C_<IRName>: a new object with its class id and every field at its
// Nothing value (P4a-6). Fixed array fields get their bounds, dynamic ones an empty array
// (change request 3), TYPE fields a fresh value.
func (l *lowerer) allocFunc(ct *types.ClassType) *ir.Func {
	h := l.classHeap(ct)
	return l.genFunc("$new_C_"+ct.IRName(), nil, []ir.Type{ir.Ref(h)}, func(fs *fnState) {
		vals := []*ir.Value{fs.i32(int64(ct.ID))}
		for _, f := range ct.Fields {
			if at, ok := f.Type.(*types.ArrayType); ok && len(f.Dims) > 0 {
				vals = append(vals, fs.fixedArray(at, f.Dims))
				continue
			}
			vals = append(vals, fs.zero(f.Type))
		}
		fs.cur().SetReturn(fs.dop(ir.OpStructNew, ir.Ref(h), h, vals...))
	})
}

// newObject lowers New C(args) (a CallCtor with a class Result): the arguments in parameter
// order, the allocation, then the constructor with the new object as Me. The allocation
// never raises, so it is a plain OpCall like newStruct.
func (fs *fnState) newObject(c *sema.Call) *ir.Value {
	ct, ok := c.Result.(*types.ClassType)
	if !ok {
		panic(internalf("New of %s", c.Result))
	}
	args, outs := fs.callArgs(c, len(c.Proc.Params))
	alloc := fs.l.allocFunc(ct)
	obj := fs.v(ir.OpCall, alloc.Results[0])
	obj.Func = alloc
	fs.finishCall(c, fs.target(c), obj, args, outs)
	return obj
}

// ctorCall lowers a constructor call in an expression: New C(args), or T(args) for a TYPE
// with a Sub New, which runs the constructor on a fresh zero value. Base constructor calls
// run only in ctorPrologue.
func (fs *fnState) ctorCall(c *sema.Call) (*ir.Value, types.Type) {
	switch t := c.Result.(type) {
	case *types.ClassType:
		return fs.newObject(c), t
	case *types.StructType:
		args, outs := fs.callArgs(c, len(c.Proc.Params))
		v := fs.newStruct(t)
		fs.finishCall(c, fs.target(c), v, args, outs)
		return v, t
	}
	panic(internalf("constructor call with result %s", c.Result))
}

// memberPrologue runs after the parameters are set up: a constructor starts with its base
// call and the field initializers, and an init proc consists of its initializers only.
func (fs *fnState) memberPrologue() {
	switch fs.proc.Role {
	case sema.RoleCtor:
		fs.ctorPrologue()
	case sema.RoleInit:
		fs.initBody()
	}
}

// ctorPrologue is the constructor order of Part 0 §4.2: the explicit MyBase.New(...) under its
// own statement id (statement skips it in the body) or the implicit base call, then the
// class's init proc.
func (fs *fnState) ctorPrologue() {
	p := fs.proc
	if p.BaseStmt != nil {
		if id, ok := fs.l.stmtIDs[p.BaseStmt]; ok {
			fs.mark(id)
		}
	}
	if p.BaseCall != nil {
		fs.methodCall(p.BaseCall)
	}
	ct, ok := p.Owner.(*types.ClassType)
	if !ok {
		return
	}
	if ci := fs.l.prog.ClassInfo[ct]; ci != nil && ci.Init != nil {
		me, _ := fs.me()
		fs.callFunc(fs.l.funcs[ci.Init], me)
	}
}

// initBody is the body of an init proc: Me.<field> = <initializer> for each entry of
// ClassInfo.Inits, in declaration order, each under its own statement id.
func (fs *fnState) initBody() {
	ct, _ := fs.proc.Owner.(*types.ClassType)
	ci := fs.l.prog.ClassInfo[ct]
	if ci == nil {
		panic(internalf("init proc %s has no class", fs.proc.IRName()))
	}
	me, _ := fs.me()
	for _, fi := range ci.Inits {
		fs.markInit(fi.Init)
		fs.storeInit(fs.classField(me, ct, fi.Member.Field), fi.Init)
	}
}

// classDecl runs the Shared initializers of a class where its declaration stands in Main.
// A generic template has no ClassDecls entry and lowers to nothing.
func (fs *fnState) classDecl(d *ast.ClassDecl) {
	ci := fs.l.prog.ClassDecls[d]
	if ci == nil {
		return
	}
	for _, fi := range ci.Shared {
		fs.markInit(fi.Init)
		fs.storeInit(fs.symLval(fi.Sym), fi.Init)
	}
}

// storeInit stores a field initializer, which sema has converted to the field type. A TYPE
// field keeps its own value and receives a copy.
func (fs *fnState) storeInit(lv lval, init ast.Expr) {
	v, t := fs.exprT(init)
	if lv.t.Kind() == types.Struct {
		fs.assignStruct(lv, v)
		return
	}
	lv.store(fs.convert(v, t, lv.t))
}

// markInit marks the statement id that assignStmtIDs gave an initializer.
func (fs *fnState) markInit(init ast.Expr) {
	if id, ok := fs.l.initIDs[init]; ok {
		fs.mark(id)
	}
}
