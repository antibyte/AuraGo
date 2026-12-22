package lower

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/sema"
	"aurago/internal/wasbas/types"
)

// lval is an assignable location.
type lval struct {
	t     types.Type
	load  func() *ir.Value
	store func(*ir.Value)
}

var assignOps = map[ast.AssignOp]ast.BinaryOp{ast.AssignAdd: ast.BinAdd, ast.AssignSub: ast.BinSub, ast.AssignMul: ast.BinMul, ast.AssignDiv: ast.BinDiv, ast.AssignIntDiv: ast.BinIntDiv, ast.AssignPow: ast.BinPow, ast.AssignConcat: ast.BinConcat, ast.AssignAnd: ast.BinAnd, ast.AssignOr: ast.BinOr, ast.AssignXor: ast.BinXor, ast.AssignMod: ast.BinMod, ast.AssignShl: ast.BinShl, ast.AssignShr: ast.BinShr}

func (fs *fnState) stmts(list []ast.Stmt) {
	for _, s := range list {
		fs.statement(s)
	}
}

func (fs *fnState) statement(s ast.Stmt) {
	// The explicit MyBase.New(...) already ran in the constructor prologue.
	if fs.proc != nil && fs.proc.BaseStmt != nil && s == fs.proc.BaseStmt {
		return
	}
	if fs.onStmt(s) {
		return
	}
	if id, ok := fs.l.stmtIDs[s]; ok {
		fs.mark(id)
	}
	switch s := s.(type) {
	case *ast.ConstStmt, *ast.OptionStmt, *ast.TypeDecl, *ast.ProcDecl, *ast.DataStmt, *ast.StopStmt, *ast.InterfaceDecl, *ast.EnumDecl:
	case *ast.ClassDecl:
		fs.classDecl(s)
	case *ast.EventStmt:
		fs.event(s)
	case *ast.ExprStmt:
		fs.exprT(s.X)
	case *ast.DimStmt:
		fs.dim(s)
	case *ast.AssignStmt:
		fs.assign(s)
	case *ast.CallStmt:
		fs.callStmt(s)
	case *ast.PrintStmt:
		fs.print(s)
	case *ast.EndStmt:
		fs.end(s)
	case *ast.InputStmt:
		fs.input(s)
	case *ast.LineInputStmt:
		fs.lineInput(s)
	case *ast.ReadStmt:
		fs.readStmt(s)
	case *ast.RestoreStmt:
		fs.restoreStmt(s)
	case *ast.ReDimStmt:
		fs.redim(s)
	case *ast.EraseStmt:
		fs.erase(s)
	case *ast.IfStmt:
		fs.ifStmt(s)
	case *ast.SelectStmt:
		fs.selectStmt(s)
	case *ast.ForStmt:
		if k := fs.l.info.Parallel[s]; k != nil && s.Parallel {
			fs.parallelFor(s, k)
		} else {
			fs.forStmt(s)
		}
	case *ast.ForEachStmt:
		fs.forEach(s)
	case *ast.DoStmt:
		fs.doStmt(s)
	case *ast.WhileStmt:
		fs.whileStmt(s)
	case *ast.ExitStmt:
		fs.exitStmt(s)
	case *ast.ContinueStmt:
		fs.continueStmt(s)
	case *ast.GoToStmt:
		fs.gotoStmt(s)
	case *ast.LabelStmt:
		fs.label(s)
	case *ast.ReturnStmt:
		fs.returnStmt(s)
	case *ast.TryStmt:
		fs.tryStmt(s)
	case *ast.ThrowStmt:
		fs.throwStmt(s)
	case *ast.ThreadStmt:
		fs.threadStart(s)
	case *ast.OnErrorStmt:
		fs.onErrorStmt(s)
	case *ast.ResumeStmt:
		fs.resumeStmt(s)
	default:
		fs.qbStmt(s)
	}
}

// symOf resolves an identifier to its symbol (the result variable for a bare function name).
func (fs *fnState) symOf(id *ast.Ident) *sema.Symbol {
	info := fs.l.info
	if p := info.Results[id]; p != nil && p.Result != nil {
		return p.Result
	}
	if s := info.Uses[id]; s != nil {
		return s
	}
	if s := info.Defs[id]; s != nil {
		return s
	}
	panic(internalf("identifier %s is not resolved", id.Name))
}

func (fs *fnState) load(sym *sema.Symbol) *ir.Value {
	if g := fs.l.globals[sym]; g != nil && !fs.asLocal[sym] {
		v := fs.v(ir.OpGlobalGet, g.Type)
		v.Global = g
		return v
	}
	if fs.inCell(sym) {
		return fs.cellLoad(sym)
	}
	return fs.readVar(sym)
}

func (fs *fnState) store(sym *sema.Symbol, v *ir.Value) {
	if g := fs.l.globals[sym]; g != nil && !fs.asLocal[sym] {
		fs.v(ir.OpGlobalSet, ir.Void, v).Global = g
		return
	}
	if fs.inCell(sym) {
		fs.cellStore(sym, v)
		return
	}
	fs.writeVar(sym, v)
}

func (fs *fnState) symLval(sym *sema.Symbol) lval {
	return lval{t: sym.Type, load: func() *ir.Value { return fs.load(sym) }, store: func(v *ir.Value) { fs.store(sym, v) }}
}

func (fs *fnState) lvalue(e ast.Expr) lval {
	if lv, ok := fs.memberLval(e); ok {
		return lv
	}
	switch e := e.(type) {
	case *ast.Ident:
		return fs.symLval(fs.symOf(e))
	case *ast.ParenExpr:
		return fs.lvalue(e.X)
	case *ast.CallExpr:
		return fs.elemLval(e)
	case *ast.SelectorExpr:
		if fs.l.info.Qualified[e] != nil {
			return fs.symLval(fs.symOf(e.Sel))
		}
		return fs.fieldLval(e)
	}
	panic(internalf("%T is not assignable", e))
}

// dim (re-)initializes the variables of a Dim statement (P0-7). Statics are set at program start.
func (fs *fnState) dim(s *ast.DimStmt) {
	for _, dv := range s.Vars {
		sym := fs.l.info.Defs[dv.Name]
		if sym == nil {
			panic(internalf("Dim %s has no symbol", dv.Name.Name))
		}
		if sym.Storage == sema.StorageStatic {
			if dv.Dims != nil && fs.l.qbAt(dv) {
				fs.staticArray(sym, dv) // QB: allocated on the first run only
			}
			continue
		}
		fs.dimCell(sym)
		switch {
		case dv.Alias:
			v, _ := fs.exprT(dv.Init)
			fs.store(sym, v)
		case dv.Init != nil && sym.Type.Kind() == types.Array:
			// "Dim a() As T = x" and "Dim b = x" bind the array that x gives (P4a-20).
			v, t := fs.exprT(dv.Init)
			fs.store(sym, fs.convert(v, t, sym.Type))
		case dv.Dims != nil || dv.Dynamic || sym.Type.Kind() == types.Array:
			fs.dimArray(sym, dv)
		case sym.Type.Kind() == types.Struct:
			fs.store(sym, fs.zero(sym.Type))
			if dv.Init != nil {
				v, _ := fs.exprT(dv.Init)
				fs.assignStruct(fs.symLval(sym), v)
			}
		case dv.Init != nil:
			v, t := fs.exprT(dv.Init)
			fs.store(sym, fs.convert(v, t, sym.Type))
		default:
			fs.store(sym, fs.zero(sym.Type))
		}
	}
}

func (fs *fnState) assign(s *ast.AssignStmt) {
	lv := fs.lvalue(s.Target)
	var v *ir.Value
	var t types.Type
	if c := fs.l.info.Calls[s]; c != nil {
		v, t = fs.compoundCall(c, lv)
	} else if s.Op == ast.Assign {
		v, t = fs.exprT(s.Value)
	} else {
		op, ok := assignOps[s.Op]
		if !ok {
			panic(internalf("assignment operator %d", s.Op))
		}
		old := lv.load()
		r, rt := fs.exprT(s.Value)
		v, t = fs.binary(op, old, lv.t, r, rt)
	}
	if lv.t.Kind() == types.Struct && fs.l.info.Props[s.Target] == nil {
		fs.assignStruct(lv, v)
		return
	}
	lv.store(fs.convert(v, t, lv.t))
}

func (fs *fnState) callStmt(s *ast.CallStmt) {
	c := fs.l.info.Calls[s]
	if c == nil {
		panic(internalf("call of %s is not resolved", s.Name.Name))
	}
	fs.call(c)
}

// print lowers PRINT (Part 0 §6.4): ';' writes nothing, ',' advances a zone, no trailing separator writes "\n".
func (fs *fnState) print(s *ast.PrintStmt) {
	if s.File != nil {
		fs.filePrint(s) // PRINT #: qb_files.go
		return
	}
	if s.Using != nil {
		fs.printUsing(s, func(v *ir.Value) { fs.printStr(s, v) }) // PRINT USING: qb_using.go
		return
	}
	newline := true
	for _, item := range s.Items {
		if item.Value != nil {
			fs.printValue(item.Value)
		}
		switch item.Sep {
		case ';':
			newline = false
		case ',':
			fs.printZone(s)
			newline = false
		default:
			newline = true
		}
	}
	if newline {
		fs.printStr(s, fs.strConst("\n"))
	}
}

func (fs *fnState) printValue(e ast.Expr) {
	v, t := fs.exprT(e)
	qbNum := types.IsNumeric(t) && fs.l.qbAt(e)
	switch {
	case qbNum:
		v = fs.rt("rt_str_print_num", fs.qbNumText(v, t))
	case types.ExactNumber(t) || types.IsNumeric(t) || t.Kind() == types.Enum:
		v = fs.rt("rt_str_print_num", fs.toStr(v, t))
	default:
		v = fs.toStr(v, t)
	}
	fs.printStr(e, v)
	if qbNum {
		// QBasic prints a space after every number (CR-C8).
		fs.printStr(e, fs.strConst(" "))
	}
}

func (fs *fnState) end(s *ast.EndStmt) {
	var code *ir.Value
	if s.Code != nil {
		v, t := fs.exprT(s.Code)
		code = fs.convert(v, t, types.TInteger)
	} else {
		code = fs.i32(0)
	}
	fs.host("wb.end", code)
	fs.cur().SetUnreachable()
	fs.b = nil
}
