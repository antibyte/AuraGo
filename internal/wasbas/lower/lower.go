// Package lower translates a checked WasBas program into verified IR at level L0.
package lower

import (
	"context"
	"fmt"
	"strconv"
	"time"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/rtlib"
	"aurago/internal/wasbas/sema"
	"aurago/internal/wasbas/types"
)

// internalError is the panic value for lowering bugs; Program turns it into WB9001.
type internalError struct{ msg string }

func internalf(format string, args ...any) internalError {
	return internalError{fmt.Sprintf(format, args...)}
}

// Program lowers a checked program (res.HasErrors() must be false) to verified L0.
// The rtlib functions it uses are included. Verifier failures report WB9002.
func Program(res *sema.Result) (*ir.Module, []diag.Diagnostic) {
	return ProgramContext(context.Background(), res)
}

// Options select lowering choices (P5b-1). The zero value turns every choice off; Program and
// ProgramContext lower with Options{Packed: true}.
type Options struct {
	Packed bool // Byte, SByte, Short, UShort and Boolean arrays store 8 or 16 bits per element (P5b Part F)
}

// ProgramContext is Program with cooperative cancellation: it looks at ctx before
// every function. Once ctx has ended it returns no module and one WB5006 (limit =
// the time it ran; the compiler reports its own deadline instead). Arrays are packed.
func ProgramContext(ctx context.Context, res *sema.Result) (m *ir.Module, ds []diag.Diagnostic) {
	return ProgramWith(ctx, res, Options{Packed: true})
}

// ProgramWith is ProgramContext with lowering options.
func ProgramWith(ctx context.Context, res *sema.Result, o Options) (m *ir.Module, ds []diag.Diagnostic) {
	start := time.Now()
	defer func() {
		if r := recover(); r != nil {
			msg := fmt.Sprint(r)
			if e, ok := r.(internalError); ok {
				msg = e.msg
			}
			m, ds = nil, []diag.Diagnostic{wb9001(msg)}
		}
	}()
	if res == nil || res.HasErrors() || len(res.Files) == 0 || res.Program == nil || res.Info == nil {
		return nil, []diag.Diagnostic{wb9001("lower called on a program with errors")}
	}
	l := newLowerer(res)
	l.ctx = ctx
	l.packed = o.Packed
	l.run()
	if l.stopped {
		return nil, []diag.Diagnostic{diag.New("WB5006", (&ast.BadExpr{}).Span(), "limit", strconv.FormatInt(time.Since(start).Milliseconds(), 10))}
	}
	l.m.QBFlush = l.qbFlushFunc()
	return verifiedProgram(l.m)
}

func verifiedProgram(m *ir.Module) (*ir.Module, []diag.Diagnostic) {
	if err := ir.Verify(m); err != nil {
		return nil, []diag.Diagnostic{diag.New("WB9002", (&ast.BadExpr{}).Span(), "pass", "lower", "detail", err.Error())}
	}
	return m, nil
}

func wb9001(detail string) diag.Diagnostic {
	return diag.New("WB9001", (&ast.BadExpr{}).Span(), "detail", detail)
}

type lowerer struct {
	res     *sema.Result
	info    *sema.Info
	prog    *sema.Program
	m       *ir.Module
	str     *ir.HeapType
	checked bool
	packed  bool // P5b-1: small-type and Boolean arrays use packed storage (read by packOf, F2)

	stmtIDs  map[ast.Stmt]int
	usesData bool
	globals  map[*sema.Symbol]*ir.Global
	funcs    map[*sema.Proc]*ir.Func
	structs  map[*types.StructType]*ir.HeapType
	classes  map[*types.ClassType]*ir.HeapType
	initIDs  map[ast.Expr]int
	gen      map[string]*ir.Func
	dispatch map[dispatchKey]*ir.Func
	tasks    *taskCalls
	clo      *closureState
	intr     map[*sema.Call]string
	exc      *excProg
	ctx      context.Context
	stopped  bool
	cdc      *codecState  // thread copy codec globals, nil until first use
	thr      *thrState    // thread state, nil unless the threads prelude is part of the program
	cl       *callerLines // CallerLines state, nil unless a CallerLines prelude module is included
	// aiRecs holds the record Types that Extract fills, in first-use order.
	aiRecs []*types.StructType
}

func newLowerer(res *sema.Result) *lowerer {
	return &lowerer{res: res, info: res.Info, prog: res.Program, checked: res.Program.Options.Checked, stmtIDs: map[ast.Stmt]int{}, globals: map[*sema.Symbol]*ir.Global{}, funcs: map[*sema.Proc]*ir.Func{}, structs: map[*types.StructType]*ir.HeapType{}, classes: map[*types.ClassType]*ir.HeapType{}, initIDs: map[ast.Expr]int{}, gen: map[string]*ir.Func{}}
}

func (l *lowerer) run() {
	file := l.res.Files[0]
	l.m = ir.NewModule(file.Source.Path)
	l.str = l.m.StrType()
	// Files are added in file-set order, so a source position's file index is the
	// IR file index; the statements of all modules are numbered entry file first.
	for _, f := range l.res.Files {
		l.m.AddFile(f.Source.Path)
	}
	for _, f := range l.res.Files {
		l.assignStmtIDs(f)
	}
	l.numberClones()
	l.declareClasses()
	l.declareStructs()
	l.fillClasses()
	for _, g := range l.prog.Globals {
		l.globals[g] = l.m.AddGlobal("g_"+modulePrefix(g.Module)+g.Name, l.irType(g.Type))
	}
	for _, s := range l.prog.Statics {
		l.globals[s] = l.m.AddGlobal(staticName(s), l.irType(s.Type))
	}
	l.declareShared()
	l.declareExc()
	main := l.m.NewFunc("$main", ir.FuncMain, nil, nil)
	main.Src = l.src(file)
	l.funcs[l.prog.Main] = main
	for _, p := range l.prog.Procs {
		// Lambdas come from Info.Lambdas (declareLambdas), whether or not Procs lists them.
		if p.Role == sema.RoleLambda {
			continue
		}
		f := l.m.NewFunc(p.IRName(), ir.FuncUser, l.paramTypes(p), l.resultTypes(p))
		f.Src = l.src(p.Decl)
		l.funcs[p] = f
	}
	l.declareLambdas()
	l.declareCallerLines()
	l.declareThreads()
	l.declareTasks()
	if l.cancelled() {
		return
	}
	l.lowerProc(l.prog.Main, main)
	for _, p := range l.prog.Procs {
		if l.cancelled() {
			return
		}
		if p.Role != sema.RoleLambda {
			l.lowerProc(p, l.funcs[p])
		}
	}
	for _, p := range l.closures().lambdas {
		if l.cancelled() {
			return
		}
		l.lowerProc(p, l.funcs[p])
	}
	l.lowerParBodies()
	l.fillStmtTables()
	l.fillThreads()
	l.fillAI()
	l.unwindPass()
	l.seedRNG()
}

// cancelled reports whether the lowering context has ended, and remembers it.
func (l *lowerer) cancelled() bool {
	if !l.stopped && l.ctx != nil && l.ctx.Err() != nil {
		l.stopped = true
	}
	return l.stopped
}

// assignStmtIDs numbers the executable statements below root densely in source order (P0-30).
// A node that already has its id keeps it, so numberClones (intrinsics.go) can walk parts of
// the files again.
func (l *lowerer) assignStmtIDs(root ast.Node) {
	ast.Inspect(root, func(n ast.Node) bool {
		if l.numbered(n) {
			return true
		}
		s, ok := n.(ast.Stmt)
		if !ok {
			l.lambdaStmt(n)
			return true
		}
		switch s := s.(type) {
		case *ast.FieldDecl:
			l.initStmt(s, s.Init)
			return true
		case *ast.PropertyDecl:
			l.initStmt(s, s.Init)
			return true
		case *ast.ProcDecl, *ast.TypeDecl, *ast.LabelStmt, *ast.DataStmt, *ast.OptionStmt, *ast.ConstStmt, *ast.BadStmt, *ast.ImportStmt,
			*ast.ClassDecl, *ast.InterfaceDecl, *ast.EnumDecl:
			return true
		case *ast.ReadStmt, *ast.RestoreStmt:
			l.usesData = true
		}
		l.stmtIDs[s] = l.m.AddStmt(l.stmtInfo(s))
		return true
	})
}

func (l *lowerer) stmtInfo(n ast.Node) ir.StmtInfo {
	s := n.Span()
	return ir.StmtInfo{File: s.Start.File, Line: s.Start.Line, Col: s.Start.Col, EndLine: s.End.Line, EndCol: s.End.Col}
}

// modulePrefix is the IR name prefix of a module's declarations: "<module>." for
// an imported module, empty for the entry module.
func modulePrefix(m *sema.Module) string {
	if m == nil || m.Entry || m.Prefix == "" {
		return ""
	}
	return m.Prefix + "."
}

// staticName is the global name of a Static: "s_<module prefix><proc>_<name>" as in P3, or
// "s_<Proc.IRName()>_<name>" for a Static of a member procedure, an overload or a lambda,
// whose Proc names are not unique.
func staticName(s *sema.Symbol) string {
	owner := ""
	if p := s.Proc; p != nil {
		if p.Role != sema.RoleModule || p.Overload >= 2 {
			return "s_" + p.IRName() + "_" + s.Name
		}
		owner = p.Name
	}
	return "s_" + modulePrefix(s.Module) + owner + "_" + s.Name
}

// initStmt numbers a field or auto-property initializer. It runs like a statement: in the
// init proc, or for a Shared member where its class is declared. TYPE fields never have one.
func (l *lowerer) initStmt(d ast.Stmt, init ast.Expr) {
	if init != nil {
		l.initIDs[init] = l.m.AddStmt(l.stmtInfo(d))
	}
}

func (l *lowerer) src(n ast.Node) *ir.StmtInfo {
	si := l.stmtInfo(n)
	return &si
}

// irType maps a BASIC type to its IR type.
func (l *lowerer) irType(t types.Type) ir.Type {
	if t == nil {
		panic(internalf("missing type"))
	}
	switch t.Kind() {
	case types.Integer, types.Boolean, types.Enum, types.Byte, types.SByte, types.Short, types.UShort:
		return ir.I32
	case types.Long:
		return ir.I64
	case types.Single:
		return ir.F32
	case types.Double:
		return ir.F64
	case types.String, types.FixedString, types.Scalar:
		return ir.Ref(l.str)
	case types.Array:
		a := t.(*types.ArrayType)
		return ir.Ref(l.m.ArrayTypePacked(l.irType(a.Elem), a.Rank, l.packOf(a.Elem)))
	case types.Struct:
		h := l.structs[t.(*types.StructType)]
		if h == nil {
			panic(internalf("TYPE %s is not declared", t))
		}
		return ir.Ref(h)
	case types.Class:
		return ir.Ref(l.classHeap(t.(*types.ClassType)))
	case types.Interface, types.Nothing:
		return ir.Ref(l.objectHeap())
	case types.Proc:
		return ir.Ref(l.closureHeap())
	}
	panic(internalf("type %s has no IR form", t))
}

// copyOut reports whether a parameter's final value is returned to the caller (P0-10).
func copyOut(s *sema.Symbol) bool {
	if s.Param == nil || !s.Param.ByRef || s.Param.Array {
		return false
	}
	k := s.Type.Kind()
	return k != types.Struct && k != types.Array
}

func (l *lowerer) paramTypes(p *sema.Proc) []ir.Type {
	var ts []ir.Type
	switch {
	case p.Role == sema.RoleLambda:
		ts = append(ts, ir.Ref(l.envHeap(p)))
	case p.Me != nil:
		ts = append(ts, l.irType(p.Me.Type))
	}
	for _, s := range p.Params {
		ts = append(ts, l.irType(s.Type))
	}
	return ts
}

func (l *lowerer) resultTypes(p *sema.Proc) []ir.Type {
	var ts []ir.Type
	if p.Result != nil {
		ts = append(ts, l.irType(p.Result.Type))
	}
	for _, s := range p.Params {
		if copyOut(s) {
			ts = append(ts, l.irType(s.Type))
		}
	}
	return ts
}

func (l *lowerer) lowerProc(p *sema.Proc, f *ir.Func) {
	fs := newFnState(l, p, f)
	entry := f.Entry()
	fs.sealed[entry] = true
	fs.b = entry
	params := entry.Params
	switch {
	case p.Role == sema.RoleLambda:
		fs.envPrologue(params[0])
		params = params[1:]
	case p.Me != nil:
		fs.writeVar(p.Me, params[0])
		params = params[1:]
	}
	for i, s := range p.Params {
		fs.writeVar(s, params[i])
	}
	if f.Kind == ir.FuncMain {
		fs.mainPrologue()
	}
	fs.copyInParams()
	fs.cellPrologue()
	fs.exit = f.NewBlock()
	fs.excBegin()
	fs.memberPrologue()
	fs.qbPrologue()
	if p.Role == sema.RoleLambda {
		fs.lambdaBody()
	} else {
		fs.stmts(p.Body)
		if f.Kind == ir.FuncMain && l.tasks != nil && fs.b != nil {
			fs.callFunc(l.tasks.drain)
		}
	}
	fs.finishLabels()
	fs.jump(fs.exit)
	fs.seal(fs.exit)
	fs.b = fs.exit
	fs.exit.SetReturn(fs.results()...)
	fs.flushReplaced()
	fs.excEnd()
	f.RemoveUnreachable()
	if fs.inTask() {
		fs.splitTask()
	}
}

func (fs *fnState) results() []*ir.Value {
	var out []*ir.Value
	if fs.proc.Result != nil {
		out = append(out, fs.load(fs.proc.Result))
	}
	for _, s := range fs.proc.Params {
		if copyOut(s) {
			out = append(out, fs.readVar(s))
		}
	}
	return out
}

// mainPrologue initializes ref globals, statics and Shared members at program start. Shared
// initializers run later, at their class declaration (classDecl).
func (fs *fnState) mainPrologue() {
	l := fs.l
	all := append(append(append([]*sema.Symbol(nil), l.prog.Globals...), l.prog.Statics...), l.prog.Shared...)
	for _, s := range all {
		g := l.globals[s]
		var v *ir.Value
		switch {
		case s.Storage == sema.StorageStatic && s.Const != nil:
			v = fs.convert(fs.constVal(*s.Const), s.Const.Type, s.Type)
		case g.Type.Kind == ir.KRef:
			v = fs.initialValue(s)
		default:
			continue
		}
		fs.v(ir.OpGlobalSet, ir.Void, v).Global = g
	}
	fs.initData()
}

// seedRNG makes $main call rt_rnd_seed(0.0) first whenever an RNG function is present (P0-23).
func (l *lowerer) seedRNG() {
	for _, n := range []string{"$rt_rnd", "$rt_rnd_arg", "$rt_rnd_seed", "$rt_randomize_timer"} {
		if l.m.FuncByName(n) == nil {
			continue
		}
		entry := l.m.Entry.Entry()
		z := entry.InsertValue(0, ir.OpConstF64, ir.F64)
		z.AuxF = 0
		entry.InsertValue(1, ir.OpCall, ir.Void, z).Func = rtlib.Require(l.m, "rt_rnd_seed")
		return
	}
}
