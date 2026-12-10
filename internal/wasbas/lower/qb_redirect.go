package lower

import (
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/sema"
)

// qbPiece is one console operation of a QB program whose target can change
// with the screen (P4b section 7.2). F3 retargets the pieces in P4c by editing
// qbRedirect only.
type qbPiece int

// The redirected pieces.
const (
	qbCls qbPiece = iota
	qbColor
	qbLocate
	qbPrintStr
	qbPrintZone
)

// qbTarget is where a piece goes: the prelude procedure module.proc, or the
// host import host when module is "".
type qbTarget struct{ module, proc, host string }

// qbPieces maps the Builtin.Name of a BindPrelude console builtin to its piece.
var qbPieces = map[string]qbPiece{"Cls": qbCls, "Color": qbColor, "Locate": qbLocate}

// qbRedirect is the redirect table. A program that includes the qbscreen
// prelude module (P4c F.4) sends every piece to its qbscreen procedure,
// which draws on the QB screen in a graphics mode and forwards to the text
// console in SCREEN 0. Any other program sends every piece to the text
// console (P4b). The Cls, Color and Locate targets take the parameters of
// their qb counterparts, because preludeTarget only swaps the callee of the
// call that sema bound to qb.__QbCls, qb.__QbColor or qb.__QbLocate.
func (l *lowerer) qbRedirect(p qbPiece) qbTarget {
	if l.hasPrelude("qbscreen") {
		switch p {
		case qbCls:
			return qbTarget{module: "qbscreen", proc: "__QbScrCls"}
		case qbColor:
			return qbTarget{module: "qbscreen", proc: "__QbScrColor"}
		case qbLocate:
			return qbTarget{module: "qbscreen", proc: "__QbScrLocate"}
		case qbPrintZone:
			return qbTarget{module: "qbscreen", proc: "__QbPrintZone"}
		}
		return qbTarget{module: "qbscreen", proc: "__QbPrint"}
	}
	switch p {
	case qbCls:
		return qbTarget{module: "qb", proc: "__QbCls"}
	case qbColor:
		return qbTarget{module: "qb", proc: "__QbColor"}
	case qbLocate:
		return qbTarget{module: "qb", proc: "__QbLocate"}
	case qbPrintZone:
		return qbTarget{host: "wb.print_zone"}
	}
	return qbTarget{host: "wb.print_str"}
}

// preludeFunc is the IR function of the procedure proc of the prelude module
// module. It panics when the program does not include that procedure.
func (l *lowerer) preludeFunc(module, proc string) *ir.Func {
	for _, p := range l.prog.Procs {
		if p.Role != sema.RoleModule || p.Module == nil || p.Module.Name != module || !strings.EqualFold(p.Name, proc) {
			continue
		}
		if f := l.funcs[p]; f != nil {
			return f
		}
	}
	panic(internalf("prelude procedure %s.%s is missing", module, proc))
}

// qbEmit calls target t with args: the host import, or the prelude procedure.
func (fs *fnState) qbEmit(t qbTarget, args ...*ir.Value) {
	if t.module == "" {
		fs.host(t.host, args...)
		return
	}
	fs.callFunc(fs.l.preludeFunc(t.module, t.proc), args...)
}

// printStr writes the text v of a PRINT or WRITE piece: through the redirect
// table in a QB file, to wb.print_str otherwise.
func (fs *fnState) printStr(n ast.Node, v *ir.Value) {
	if fs.l.qbAt(n) {
		fs.qbEmit(fs.l.qbRedirect(qbPrintStr), v)
		return
	}
	fs.host("wb.print_str", v)
}

// printZone moves to the next print zone (a PRINT comma), redirected in a QB
// file.
func (fs *fnState) printZone(n ast.Node) {
	if fs.l.qbAt(n) {
		fs.qbEmit(fs.l.qbRedirect(qbPrintZone))
		return
	}
	fs.host("wb.print_zone")
}
