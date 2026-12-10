package lower

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/rtlib"
	"aurago/internal/wasbas/types"
)

// input lowers Input (P0-21): the prompt, one line from the host (which echoes it), one field per target.
func (fs *fnState) input(s *ast.InputStmt) {
	if s.File != nil {
		fs.fileInput(s) // INPUT #: qb_files.go
		return
	}
	if s.Prompt != nil {
		p, _ := fs.exprT(s.Prompt)
		fs.host("wb.print_str", p)
	}
	if s.Prompt == nil || s.PromptSep == ';' {
		fs.host("wb.print_str", fs.strConst("? "))
	}
	line := fs.host("wb.input_line")
	for k, target := range s.Targets {
		field := fs.rt("rt_input_field", line, fs.i32(int64(k)))
		lv := fs.lvalue(target)
		if isStrKind(lv.t) {
			lv.store(fs.convert(field, types.TString, lv.t))
			continue
		}
		lv.store(fs.convert(fs.host("wb.parse_f64", field), types.TDouble, lv.t))
	}
}

// lineInput prints the prompt verbatim and stores the whole line.
func (fs *fnState) lineInput(s *ast.LineInputStmt) {
	if s.File != nil {
		fs.fileLineInput(s) // LINE INPUT #: qb_files.go
		return
	}
	if s.Prompt != nil {
		p, _ := fs.exprT(s.Prompt)
		fs.host("wb.print_str", p)
	}
	line := fs.host("wb.input_line")
	lv := fs.lvalue(s.Target)
	lv.store(fs.convert(line, types.TString, lv.t))
}

func (fs *fnState) readStmt(s *ast.ReadStmt) {
	for _, target := range s.Targets {
		lv := fs.lvalue(target)
		if isStrKind(lv.t) {
			lv.store(fs.convert(fs.rt("rt_read_str", fs.stmtVal()), types.TString, lv.t))
			continue
		}
		lv.store(fs.convert(fs.rt("rt_read_num", fs.stmtVal()), types.TDouble, lv.t))
	}
}

func (fs *fnState) restoreStmt(s *ast.RestoreStmt) {
	idx := 0
	if s.Label != nil {
		target := fs.l.info.Labels[s.Label]
		n, ok := fs.l.prog.DataLabels[target]
		if target == nil || !ok {
			panic(internalf("Restore %s has no DATA position", s.Label.Name))
		}
		idx = n
	}
	fs.rt("rt_restore", fs.i32(int64(idx)))
}

// initData fills the DATA tables in $main's prologue when the program reads DATA (P0-20).
func (fs *fnState) initData() {
	l := fs.l
	if !l.usesData {
		return
	}
	kind, num, str, pos := rtlib.DataGlobals(l.m)
	kh, nh, sh := kind.Type.Heap, num.Type.Heap, str.Type.Heap
	n := fs.i32(int64(len(l.prog.Data)))
	kd := fs.dop(ir.OpDataNew, kind.Type, kh, n, fs.i32(0))
	nd := fs.dop(ir.OpDataNew, num.Type, nh, n, fs.f64(0))
	sd := fs.dop(ir.OpDataNew, str.Type, sh, n, fs.strConst(""))
	for i, item := range l.prog.Data {
		k := fs.i32(int64(i))
		isStr, num := dataKind(item)
		if isStr {
			fs.dop(ir.OpDataSet, ir.Void, kh, kd, k, fs.i32(1))
		} else {
			fs.dop(ir.OpDataSet, ir.Void, nh, nd, k, fs.f64(num))
		}
		fs.dop(ir.OpDataSet, ir.Void, sh, sd, k, fs.strConst(item.Text))
	}
	fs.v(ir.OpGlobalSet, ir.Void, kd).Global = kind
	fs.v(ir.OpGlobalSet, ir.Void, nd).Global = num
	fs.v(ir.OpGlobalSet, ir.Void, sd).Global = str
	fs.v(ir.OpGlobalSet, ir.Void, fs.i32(0)).Global = pos
}
