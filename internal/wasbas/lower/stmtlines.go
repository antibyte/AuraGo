package lower

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/types"
)

// Statement tables (Part 0 P4b section 7.4, CR-D5). RuntimeError.Line and
// .File call the intrinsics __ErrLine(e) and __ErrFile(e). When the program
// reads them (Program.StmtLines), the statement id in Exception.__stmt is
// looked up in the generated functions $rt_stmt_line(id) i32 and
// $rt_stmt_file(id) str. Both are created without a body on first use;
// fillStmtTables builds the bodies at the end of lowering from m.Stmts and
// m.Files.

// errLineFile lowers __ErrLine(arg) (line) or __ErrFile(arg). Without
// Program.StmtLines it is 0 or "", and arg is not evaluated.
func (fs *fnState) errLineFile(arg ast.Expr, line bool) (*ir.Value, types.Type) {
	if !fs.l.prog.StmtLines {
		if line {
			return fs.i32(0), types.TInteger
		}
		return fs.strConst(""), types.TString
	}
	v, t := fs.exprT(arg)
	ct, ok := t.(*types.ClassType)
	if !ok {
		panic(internalf("statement table lookup on %s", t))
	}
	id := fs.fieldGet(v, ct, classField(ct, "__stmt"))
	if line {
		return fs.genCall(fs.l.stmtTable(true), id), types.TInteger
	}
	return fs.genCall(fs.l.stmtTable(false), id), types.TString
}

// stmtTable returns $rt_stmt_line (line) or $rt_stmt_file. The function has
// no body until fillStmtTables runs.
func (l *lowerer) stmtTable(line bool) *ir.Func {
	name, res := "$rt_stmt_file", ir.Ref(l.str)
	if line {
		name, res = "$rt_stmt_line", ir.I32
	}
	if f := l.gen[name]; f != nil {
		return f
	}
	f := l.m.NewFunc(name, ir.FuncGen, []ir.Type{ir.I32}, []ir.Type{res})
	l.gen[name] = f
	return f
}

// fillStmtTables builds the bodies of the statement tables that lowering
// used. Every statement has its id by now.
func (l *lowerer) fillStmtTables() {
	if f := l.gen["$rt_stmt_line"]; f != nil {
		l.fillStmtTable(f, true)
	}
	if f := l.gen["$rt_stmt_file"]; f != nil {
		l.fillStmtTable(f, false)
	}
}

// fillStmtTable builds one table. Its data is one string constant: two code
// units per statement for the line (low half first), or one for the file
// index. An id outside 0..len(m.Stmts)-1, such as -1, gives 0 or "".
func (l *lowerer) fillStmtTable(f *ir.Func, line bool) {
	units := make([]uint16, 0, 2*len(l.m.Stmts))
	for _, s := range l.m.Stmts {
		if line {
			units = append(units, uint16(s.Line), uint16(s.Line>>16))
		} else {
			units = append(units, uint16(s.File))
		}
	}
	fs := newFnState(l, nil, f)
	entry := f.Entry()
	fs.sealed[entry] = true
	fs.b = entry
	id := entry.Params[0]
	hit, miss := f.NewBlock(), f.NewBlock()
	fs.branch(fs.v(ir.OpLtU, ir.I32, id, fs.i32(int64(len(l.m.Stmts)))), hit, miss)
	fs.start(miss)
	if line {
		zero := fs.i32(0)
		fs.cur().SetReturn(zero)
	} else {
		empty := fs.strConst("")
		fs.cur().SetReturn(empty)
	}
	fs.start(hit)
	tab := fs.v(ir.OpConstStr, ir.Ref(l.str))
	tab.AuxInt = int64(l.m.AddString(units))
	if line {
		k := fs.v(ir.OpShl, ir.I32, id, fs.i32(1))
		lo := fs.dop(ir.OpDataGet, ir.I32, l.str, tab, k)
		hi := fs.dop(ir.OpDataGet, ir.I32, l.str, tab, fs.v(ir.OpAdd, ir.I32, k, fs.i32(1)))
		v := fs.v(ir.OpOr, ir.I32, lo, fs.v(ir.OpShl, ir.I32, hi, fs.i32(16)))
		fs.cur().SetReturn(v)
	} else {
		idx := fs.dop(ir.OpDataGet, ir.I32, l.str, tab, id)
		cases := make([]ir.Edge, len(l.m.Files))
		for i := range cases {
			cases[i] = ir.Edge{To: f.NewBlock()}
		}
		none := f.NewBlock()
		fs.cur().SetSwitch(idx, cases, ir.Edge{To: none})
		for i, path := range l.m.Files {
			fs.start(cases[i].To)
			s := fs.strConst(path)
			fs.cur().SetReturn(s)
		}
		fs.start(none)
		empty := fs.strConst("")
		fs.cur().SetReturn(empty)
	}
	fs.flushReplaced()
	f.RemoveUnreachable()
}
