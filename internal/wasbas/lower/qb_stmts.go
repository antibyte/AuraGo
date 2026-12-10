package lower

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/rtlib"
	"aurago/internal/wasbas/types"
)

// qbStmt lowers the QB statements that statement() does not know (P4b
// section 7.2). SHARED, DEFtype and DECLARE only declare. ON ERROR and RESUME
// (Part D) and the P4c call statements are not lowered yet.
func (fs *fnState) qbStmt(s ast.Stmt) {
	switch s := s.(type) {
	case *ast.QBCallStmt: // the P4c graphics and sound statements (F.3)
		fs.qbCallStmt(s)
	case *ast.GoSubStmt:
		fs.gosubStmt(s)
	case *ast.GoSubReturnStmt:
		fs.gosubReturn(s)
	case *ast.OnGoToStmt:
		fs.onGoTo(s)
	case *ast.ErrorStmt:
		fs.errorStmt(s)
	case *ast.SwapStmt:
		fs.swapStmt(s)
	case *ast.MidAssignStmt:
		fs.midAssign(s)
	case *ast.WriteStmt:
		fs.writeStmt(s)
	case *ast.OpenStmt:
		fs.openStmt(s)
	case *ast.CloseStmt:
		fs.closeStmt(s)
	case *ast.KillStmt:
		fs.killStmt(s)
	case *ast.SharedStmt, *ast.DefTypeStmt, *ast.DeclareStmt:
	default:
		panic(internalf("statement %T is not lowered", s))
	}
}

// swapStmt exchanges two locations (P4b-22); both are read before either is
// written. TYPE values swap their contents, because a ByRef TYPE parameter
// shares the caller's object. Other values are stored through convert, so a
// fixed string is padded.
func (fs *fnState) swapStmt(s *ast.SwapStmt) {
	a, b := fs.lvalue(s.A), fs.lvalue(s.B)
	x, y := a.load(), b.load()
	if st, ok := a.t.(*types.StructType); ok {
		tmp := fs.newStruct(st)
		fs.copyCall(st, tmp, x)
		fs.assignStruct(a, y)
		fs.assignStruct(b, tmp)
		return
	}
	a.store(fs.convert(y, b.t, a.t))
	b.store(fs.convert(x, a.t, b.t))
}

// midAssign lowers MID$(target, start[, n]) = value. rt_str_mid_set returns
// the new text, which is stored back (padded for a fixed string). An omitted
// n is MaxLen, "the rest".
func (fs *fnState) midAssign(s *ast.MidAssignStmt) {
	lv := fs.lvalue(s.Target)
	start := fs.intExpr(s.Start)
	var n *ir.Value
	if s.Length != nil {
		n = fs.intExpr(s.Length)
	} else {
		n = fs.i32(rtlib.MaxLen)
	}
	v, vt := fs.exprT(s.Value)
	old := fs.convert(lv.load(), lv.t, types.TString)
	r := fs.rt("rt_str_mid_set", old, start, n, fs.convert(v, vt, types.TString), fs.stmtVal())
	lv.store(fs.convert(r, types.TString, lv.t))
}

// writeStmt lowers WRITE: items separated by commas, strings in quotes,
// numbers as qbNumText (no sign space, no trailing space), then a newline.
// WRITE # goes to fileWrite (qb_files.go).
func (fs *fnState) writeStmt(s *ast.WriteStmt) {
	if s.File != nil {
		fs.fileWrite(s)
		return
	}
	for i, e := range s.Items {
		if i > 0 {
			fs.printStr(s, fs.strConst(","))
		}
		v, t := fs.exprT(e)
		switch {
		case isStrKind(t):
			q := fs.strConst("\"")
			fs.printStr(s, q)
			fs.printStr(s, fs.toStr(v, t))
			fs.printStr(s, q)
		case types.IsNumeric(t):
			fs.printStr(s, fs.qbNumText(v, t))
		default:
			fs.printStr(s, fs.toStr(v, t))
		}
	}
	fs.printStr(s, fs.strConst("\n"))
}

// errorStmt lowers ERROR n: it raises n, or 5 when n is outside 1..255.
func (fs *fnState) errorStmt(s *ast.ErrorStmt) {
	n := fs.intExpr(s.Number)
	if n.Op == ir.OpConstI32 {
		// A constant 7 or 28 must reach raiseTo as a constant: it is fatal.
		code := n.AuxInt
		if code < 1 || code > 255 {
			code = 5
		}
		fs.raise(fs.i32(code))
		return
	}
	bad := fs.v(ir.OpGtU, ir.I32, fs.v(ir.OpSub, ir.I32, n, fs.i32(1)), fs.i32(254))
	fs.raise(fs.v(ir.OpSelect, ir.I32, bad, fs.i32(5), n))
}
