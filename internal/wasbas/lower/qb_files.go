package lower

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/types"
)

// The QB file statements of P4c Part J (J.12). Each one calls the wb_io rows
// of the program's store. The rows with a statement id raise their errors at
// the statement (J.5); in catchable mode host() adds the error test. PRINT #,
// WRITE #, INPUT # and LINE INPUT # evaluate the file number first.

// openStmt lowers OPEN name FOR mode AS n.
func (fs *fnState) openStmt(s *ast.OpenStmt) {
	name := fs.strValue(s.Name)
	n := fs.intExpr(s.Number)
	fs.host("wb_io.open", name, fs.i32(int64(s.Mode)), n, fs.stmtVal())
}

// closeStmt lowers CLOSE: without numbers it closes every file (wb_io.close 0).
func (fs *fnState) closeStmt(s *ast.CloseStmt) {
	if len(s.Numbers) == 0 {
		fs.host("wb_io.close", fs.i32(0))
		return
	}
	for _, e := range s.Numbers {
		fs.host("wb_io.close", fs.intExpr(e))
	}
}

// killStmt lowers KILL name.
func (fs *fnState) killStmt(s *ast.KillStmt) {
	fs.host("wb_io.kill", fs.strValue(s.Name), fs.stmtVal())
}

// strValue evaluates e as a String.
func (fs *fnState) strValue(e ast.Expr) *ir.Value {
	v, t := fs.exprT(e)
	return fs.convert(v, t, types.TString)
}

// fileOut returns the writer of PRINT # and WRITE #: each call appends its
// text to file n with wb_io.write.
func (fs *fnState) fileOut(n *ir.Value) func(*ir.Value) {
	return func(v *ir.Value) { fs.host("wb_io.write", n, v, fs.stmtVal()) }
}

// filePrint lowers PRINT #n: the pieces of a PRINT in a QB file, each one a
// wb_io.write; a comma is wb_io.zone, and the line ends with LF unless the
// list ends with ';' or ','. PRINT # USING goes through printUsing.
func (fs *fnState) filePrint(s *ast.PrintStmt) {
	n := fs.intExpr(s.File)
	out := fs.fileOut(n)
	if s.Using != nil {
		fs.printUsing(s, out)
		return
	}
	newline := true
	for _, item := range s.Items {
		if item.Value != nil {
			out(fs.filePiece(item.Value))
		}
		switch item.Sep {
		case ';':
			newline = false
		case ',':
			fs.host("wb_io.zone", n, fs.stmtVal())
			newline = false
		default:
			newline = true
		}
	}
	if newline {
		out(fs.strConst("\n"))
	}
}

// filePiece is the PRINT text of one value in a QB file, as printValue makes
// it: a number with its sign space and a trailing space, anything else as
// toStr.
func (fs *fnState) filePiece(e ast.Expr) *ir.Value {
	v, t := fs.exprT(e)
	if types.IsNumeric(t) {
		num := fs.rt("rt_str_print_num", fs.qbNumText(v, t))
		return fs.rt("rt_str_concat", num, fs.strConst(" "))
	}
	return fs.toStr(v, t)
}

// fileWrite lowers WRITE #n: the line of writeStmt (strings in quotes,
// numbers as qbNumText, commas between the items, then LF), built with
// rt_str_concat and written with one wb_io.write.
func (fs *fnState) fileWrite(s *ast.WriteStmt) {
	n := fs.intExpr(s.File)
	cat := func(a, b *ir.Value) *ir.Value { return fs.rt("rt_str_concat", a, b) }
	text := fs.strConst("")
	for i, e := range s.Items {
		if i > 0 {
			text = cat(text, fs.strConst(","))
		}
		v, t := fs.exprT(e)
		switch {
		case isStrKind(t):
			q := fs.strConst("\"")
			text = cat(cat(cat(text, q), fs.toStr(v, t)), q)
		case types.IsNumeric(t):
			text = cat(text, fs.qbNumText(v, t))
		default:
			text = cat(text, fs.toStr(v, t))
		}
	}
	fs.fileOut(n)(cat(text, fs.strConst("\n")))
}

// fileInput lowers INPUT #n, targets: one wb_io.read_item per target, numeric
// (1) for a number target, which converts the item like Val (P0-21).
func (fs *fnState) fileInput(s *ast.InputStmt) {
	n := fs.intExpr(s.File)
	for _, target := range s.Targets {
		lv := fs.lvalue(target)
		if isStrKind(lv.t) {
			item := fs.host("wb_io.read_item", n, fs.i32(0), fs.stmtVal())
			lv.store(fs.convert(item, types.TString, lv.t))
			continue
		}
		item := fs.host("wb_io.read_item", n, fs.i32(1), fs.stmtVal())
		lv.store(fs.convert(fs.host("wb.parse_f64", item), types.TDouble, lv.t))
	}
}

// fileLineInput lowers LINE INPUT #n, target (wb_io.read_line).
func (fs *fnState) fileLineInput(s *ast.LineInputStmt) {
	n := fs.intExpr(s.File)
	line := fs.host("wb_io.read_line", n, fs.stmtVal())
	lv := fs.lvalue(s.Target)
	lv.store(fs.convert(line, types.TString, lv.t))
}
