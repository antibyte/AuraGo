package lower

import (
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/sema"
	"aurago/internal/wasbas/types"
)

// excProg is the program-wide exception state (Part 0 P4a §9.1). A catchable
// program lowers every function that comes from BASIC source in catchable
// mode: user and prelude modules, generic instances, members, init procs and
// lambdas (Part E change request 12). Generated and rtlib functions are left
// to the unwind pass.
type excProg struct {
	// catchable is Program.Catchable.
	catchable bool
	// global is $wb_exc, the exception in flight; nil unless catchable.
	global *ir.Global
	// errNum and errDesc are $wb_errnum and $wb_errdesc; nil unless Err is used.
	errNum, errDesc *ir.Global
	// exc and rt are the prelude classes Exception and RuntimeError.
	exc, rt *types.ClassType
	// stmtField is Exception.__stmt and numField RuntimeError.__num.
	stmtField, numField *types.Field
	// rtCtor is RuntimeError.New(number).
	rtCtor *sema.Proc
	// errNumber and errText are @exceptions.__ErrNumber and __ErrText.
	errNumber, errText *sema.Proc
	// erl is $wb_erl, the ERL of the last error a handler took; nil unless
	// the program reads ERL (P4b).
	erl *ir.Global
}

// excFn is the exception state of one function in catchable mode.
type excFn struct {
	// unwind is the unwind exit: zero results, or $wb_uncaught in $main.
	unwind *ir.Block
	// targets are the blocks a raise goes to, innermost last.
	targets []*ir.Block
	// fins are the enclosing Finally blocks, innermost last.
	fins []*finCtx
	// caught holds the exception of each enclosing Catch, for a bare Throw.
	caught []*ir.Value
	// on is the On Error state of a procedure with ON ERROR (onerror.go).
	on *onFn
}

// declareExc creates the exception globals and finds the prelude members that
// lowering calls. A program without Try, Throw and Err gets nothing, so its IR
// stays byte-identical.
func (l *lowerer) declareExc() {
	x := &excProg{catchable: l.prog.Catchable}
	l.exc = x
	if x.catchable {
		for _, ct := range l.prog.Classes {
			switch ct.IRName() {
			case "@exceptions.Exception":
				x.exc = ct
			case "@exceptions.RuntimeError":
				x.rt = ct
			}
		}
		if x.exc == nil || x.rt == nil {
			panic(internalf("catchable program without the exceptions prelude"))
		}
		x.stmtField = classField(x.exc, "__stmt")
		x.numField = classField(x.rt, "__num")
		for _, m := range x.rt.Ctors() {
			if mi := l.prog.Members[m]; mi != nil && mi.Proc != nil && len(mi.Proc.Params) == 1 {
				x.rtCtor = mi.Proc
			}
		}
		for _, p := range l.prog.Procs {
			switch p.IRName() {
			case "@exceptions.__ErrNumber":
				x.errNumber = p
			case "@exceptions.__ErrText":
				x.errText = p
			}
		}
		if x.rtCtor == nil || x.errNumber == nil || x.errText == nil {
			panic(internalf("the exceptions prelude lacks RuntimeError.New, __ErrNumber or __ErrText"))
		}
		x.global = l.m.AddGlobal("$wb_exc", l.irType(x.exc))
	}
	if len(l.info.ErrUses) > 0 {
		x.errNum = l.m.AddGlobal("$wb_errnum", ir.I32)
		x.errDesc = l.m.AddGlobal("$wb_errdesc", ir.Ref(l.str))
	}
	if l.prog.Erl {
		x.erl = l.m.AddGlobal("$wb_erl", ir.I32)
	}
}

// classField returns the field of class ct named name (case-insensitive).
func classField(ct *types.ClassType, name string) *types.Field {
	for _, f := range ct.Fields {
		if strings.EqualFold(f.Name, name) {
			return f
		}
	}
	panic(internalf("class %s has no field %s", ct, name))
}

// excBegin runs right after fs.exit is created. $main sets Err.Description to
// "". In a catchable program every function gets its unwind exit, and $main
// arms wb.err_take as its first value (Part E change request 6) and builds
// $wb_uncaught.
func (fs *fnState) excBegin() {
	x := fs.l.exc
	if x == nil {
		return
	}
	isMain := fs.f.Kind == ir.FuncMain
	if isMain && x.errDesc != nil {
		fs.gset(x.errDesc, fs.strConst(""))
	}
	if !x.catchable {
		return
	}
	fs.exc = &excFn{unwind: fs.f.NewBlock()}
	if isMain {
		fs.atEntry(func() *ir.Value { return fs.host("wb.err_take") })
		fs.l.uncaughtFunc()
	}
}

// excEnd completes the unwind exit after the normal exit. $main reports the
// exception through $wb_uncaught; any other function returns zero values, and
// its caller's post-call test takes over.
func (fs *fnState) excEnd() {
	if fs.exc == nil {
		return
	}
	fs.start(fs.exc.unwind)
	if fs.f.Kind == ir.FuncMain {
		u := fs.l.uncaughtFunc()
		fs.v(ir.OpCall, ir.Void).Func = u
		fs.cur().SetUnreachable()
		fs.b = nil
		return
	}
	vals := make([]*ir.Value, len(fs.f.Results))
	for i, t := range fs.f.Results {
		vals[i] = fs.zeroOf(t)
	}
	fs.cur().SetReturn(vals...)
	fs.b = nil
}

// zeroOf is the zero of IR type t: 0, or a typed null for a reference.
func (fs *fnState) zeroOf(t ir.Type) *ir.Value {
	if t.Kind == ir.KRef {
		return fs.dop(ir.OpConstNull, t, t.Heap)
	}
	return fs.zeroIR(t)
}

// gget reads global g.
func (fs *fnState) gget(g *ir.Global) *ir.Value {
	v := fs.v(ir.OpGlobalGet, g.Type)
	v.Global = g
	return v
}

// gset writes v to global g.
func (fs *fnState) gset(g *ir.Global, v *ir.Value) {
	fs.v(ir.OpGlobalSet, ir.Void, v).Global = g
}

// checkOp emits the runtime check op with operands args. Outside catchable
// mode it is the check itself (operands, then the stmt id), exactly as before.
// In catchable mode it is the matching test op and a branch to a raise block
// (Part 0 P4a §9.1.3).
func (fs *fnState) checkOp(op ir.Op, aux int64, args ...*ir.Value) {
	if fs.exc == nil {
		c := fs.v(op, ir.Void, append(args, fs.stmtVal())...)
		c.AuxInt = aux
		return
	}
	if fs.ins != nil {
		panic(internalf("check inside the entry prologue"))
	}
	top, ok := ir.TestOf(op)
	if !ok {
		panic(internalf("op %v has no test op", op))
	}
	t := fs.v(top, ir.I32, args...)
	t.AuxInt = aux
	bad, good := fs.f.NewBlock(), fs.f.NewBlock()
	fs.branch(t, bad, good)
	fs.start(bad)
	fs.raiseTo(fs.i32(int64(checkNumber(op))))
	fs.start(good)
}

// checkNumber is the runtime error a check op raises (the numbers codegen and
// interp use).
func checkNumber(op ir.Op) int {
	switch op {
	case ir.OpCheckBounds:
		return 9
	case ir.OpCheckNull:
		return 91
	case ir.OpCheckDivZero:
		return 11
	}
	return 6
}

// raiseTo raises runtime error num at the current statement in catchable mode:
// $wb_rterr stores a new RuntimeError, then control goes to the innermost
// handler or the unwind exit.
// A constant 7 or 28 is fatal and never caught (unwind.go raiseSite).
func (fs *fnState) raiseTo(num *ir.Value) {
	if num.Op == ir.OpConstI32 && (num.AuxInt == 7 || num.AuxInt == 28) {
		st := fs.stmtVal()
		b := fs.cur()
		b.NewValue(ir.OpRaise, ir.Void, num, st)
		b.SetUnreachable()
		fs.b = nil
		return
	}
	st := fs.stmtVal()
	fs.v(ir.OpCall, ir.Void, num, st).Func = fs.l.rterrFunc()
	fs.jump(fs.raiseTarget())
}

// raiseTarget is where an exception raised here goes: the innermost handler,
// or the unwind exit.
func (fs *fnState) raiseTarget() *ir.Block {
	if n := len(fs.exc.targets); n > 0 {
		return fs.exc.targets[n-1]
	}
	if fs.exc.on != nil {
		return fs.onRaise()
	}
	return fs.exc.unwind
}

// afterCall follows a call to a function that may throw: a non-null $wb_exc
// goes to the innermost handler or the unwind exit (Part 0 P4a §9.1.3).
func (fs *fnState) afterCall() {
	if fs.ins != nil {
		panic(internalf("call check inside the entry prologue"))
	}
	none := fs.v(ir.OpTestNull, ir.I32, fs.gget(fs.l.exc.global))
	ok := fs.f.NewBlock()
	fs.branch(none, ok, fs.raiseTarget())
	fs.start(ok)
}

// takeErr follows a Stmt host import in catchable mode. The import recorded
// its error instead of stopping (Part 0 P4a §9.2), and wb.err_take returns it,
// or 0.
func (fs *fnState) takeErr() {
	n := fs.host("wb.err_take")
	bad, good := fs.f.NewBlock(), fs.f.NewBlock()
	fs.branch(n, bad, good)
	fs.start(bad)
	fs.raiseTo(n)
	fs.start(good)
}

// mayThrow reports whether a call to f needs the post-call test. Allocations,
// copies, equality, hashes and interface tests are generated code that never
// raises (Part 0 P4a §9.1.3); dispatchers and every BASIC function may.
func mayThrow(f *ir.Func) bool {
	if f.Kind != ir.FuncGen {
		return true
	}
	for _, p := range []string{"$new_", "$copy_", "$eq_", "$isa_", "$hash_str"} {
		if strings.HasPrefix(f.Name, p) {
			return false
		}
	}
	return true
}

// setErr makes Err describe the caught exception e when the program uses Err
// (P4a-13).
func (fs *fnState) setErr(e *ir.Value) {
	x := fs.l.exc
	if x.errNum == nil {
		return
	}
	n := fs.callFunc(fs.l.funcs[x.errNumber], e)
	d := fs.callFunc(fs.l.funcs[x.errText], e)
	fs.gset(x.errNum, n)
	fs.gset(x.errDesc, d)
}

// errExpr lowers Err.Number and Err.Description (P4a-13, Part E change
// request 3): reads of the globals that each entered Catch sets.
func (fs *fnState) errExpr(e ast.Expr) (*ir.Value, types.Type, bool) {
	if v, ok := fs.erlExpr(e); ok {
		return v, types.TInteger, true
	}
	sel, ok := e.(*ast.SelectorExpr)
	if !ok {
		return nil, nil, false
	}
	num, ok := fs.l.info.ErrUses[sel]
	if !ok {
		return nil, nil, false
	}
	if num {
		return fs.gget(fs.l.exc.errNum), types.TInteger, true
	}
	return fs.gget(fs.l.exc.errDesc), types.TString, true
}

// rterrFunc is $wb_rterr(num, stmt): $wb_exc = New RuntimeError(num) with
// __stmt = stmt. Its callers jump to a handler right after it, so it needs
// no test of its own; the unwind pass skips it.
func (l *lowerer) rterrFunc() *ir.Func {
	x := l.exc
	return l.genFunc("$wb_rterr", []ir.Type{ir.I32, ir.I32}, nil, func(fs *fnState) {
		p := fs.f.Entry().Params
		alloc := l.allocFunc(x.rt)
		obj := fs.v(ir.OpCall, alloc.Results[0])
		obj.Func = alloc
		fs.callFunc(l.funcs[x.rtCtor], obj, p[0])
		fs.fieldSet(obj, x.exc, x.stmtField, p[1])
		fs.gset(x.global, fs.refTo(obj, l.classHeap(x.exc)))
		fs.cur().SetReturn()
	})
}

// uncaughtFunc is $wb_uncaught(), the end of $main's unwind exit (Part 0 P4a
// §9.1.7). A RuntimeError stops with its number; any other exception stops
// with error 1000 and its message. $wb_exc is cleared first, so __ErrText
// runs like any other call (Part E change request 13). The unwind pass skips
// it.
func (l *lowerer) uncaughtFunc() *ir.Func {
	x := l.exc
	return l.genFunc("$wb_uncaught", nil, nil, func(fs *fnState) {
		e := fs.gget(x.global)
		fs.gset(x.global, fs.null(x.exc))
		st := fs.fieldGet(e, x.exc, x.stmtField)
		if l.thr != nil && l.thr.errClass != nil {
			l.uncaughtThreadError(fs, e, st)
		}
		rt, other := fs.f.NewBlock(), fs.f.NewBlock()
		fs.branch(fs.instanceOf(e, x.rt), rt, other)
		fs.start(rt)
		num := fs.fieldGet(fs.refTo(e, l.classHeap(x.rt)), x.rt, x.numField)
		fs.host("wb.rt_error", num, st)
		fs.cur().SetUnreachable()
		fs.b = nil
		fs.start(other)
		msg := fs.callFunc(l.funcs[x.errText], e)
		// A Message override that throws leaves $wb_exc set: clear it and end
		// with the fallback text instead of trapping on the missing message.
		none := fs.v(ir.OpTestNull, ir.I32, fs.gget(x.global))
		good, bad := fs.f.NewBlock(), fs.f.NewBlock()
		fs.branch(none, good, bad)
		fs.start(bad)
		fs.gset(x.global, fs.null(x.exc))
		fs.host("wb.rt_exc", fs.i32(1000), st, fs.strConst("Exception"))
		fs.cur().SetUnreachable()
		fs.b = nil
		fs.start(good)
		fs.host("wb.rt_exc", fs.i32(1000), st, msg)
		fs.cur().SetUnreachable()
		fs.b = nil
	})
}
