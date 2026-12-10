package lower

import (
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/sema"
	"aurago/internal/wasbas/types"
)

// pixIntrinsic lowers the __Pix intrinsics of the qbscreen prelude (P4c F.4).
// A pixel buffer is a String whose UTF-16 units are palette indexes or colour
// bytes. __PixSet and __PixFill change it in place, which only the prelude
// may do; __PixPresent is the import wb_gfx.qb_present.
func (fs *fnState) pixIntrinsic(c *sema.Call, name string) (*ir.Value, types.Type) {
	str := fs.l.str
	arg := func(i int, t types.Type) *ir.Value {
		v, vt := fs.exprT(c.Args[i])
		return fs.convert(v, vt, t)
	}
	switch name {
	case "__pixnew":
		intrinsicArgs(c, name, 1)
		return fs.dop(ir.OpDataNew, ir.Ref(str), str, arg(0, types.TInteger), fs.i32(0)), types.TString
	case "__pixget":
		intrinsicArgs(c, name, 2)
		buf, i := arg(0, types.TString), arg(1, types.TInteger)
		return fs.dop(ir.OpDataGet, ir.I32, str, buf, i), types.TInteger
	case "__pixset":
		intrinsicArgs(c, name, 3)
		buf, i, v := arg(0, types.TString), arg(1, types.TInteger), arg(2, types.TInteger)
		fs.dop(ir.OpDataSet, ir.Void, str, buf, i, v)
	case "__pixfill":
		intrinsicArgs(c, name, 4)
		buf, i, n, v := arg(0, types.TString), arg(1, types.TInteger), arg(2, types.TInteger), arg(3, types.TInteger)
		fs.dop(ir.OpDataFill, ir.Void, str, buf, i, v, n)
	case "__pixpresent":
		intrinsicArgs(c, name, 4)
		pix, w, h, pal := arg(0, types.TString), arg(1, types.TInteger), arg(2, types.TInteger), arg(3, types.TString)
		fs.host("wb_gfx.qb_present", pix, w, h, pal)
	default:
		panic(internalf("unknown pixel intrinsic %q", name))
	}
	return nil, types.TVoid
}

// qbCallStmt lowers a QB statement that the parser turned into a prelude call
// (F.3). Sema recorded it as a CallUser call of the procedure, so it goes
// through the user-call path like any other call.
func (fs *fnState) qbCallStmt(s *ast.QBCallStmt) {
	c := fs.l.info.Calls[s]
	if c == nil || c.Kind != sema.CallUser || c.Proc == nil {
		panic(internalf("%s statement without a prelude call", s.Word))
	}
	fs.userCall(c)
}

// qbFlushFunc is the IR function of qbscreen.__QbFlush when the program
// includes the qbscreen prelude module, else nil (P4c F.5). The export
// wb_qb_flush calls it with no arguments and expects no results.
func (l *lowerer) qbFlushFunc() *ir.Func {
	if !l.hasPrelude("qbscreen") {
		return nil
	}
	f := l.preludeFunc("qbscreen", "__QbFlush")
	if len(f.Params) != 0 || len(f.Results) != 0 {
		panic(internalf("qbscreen.__QbFlush has %d parameters and %d results", len(f.Params), len(f.Results)))
	}
	return f
}

// hasPrelude reports whether the program includes the prelude module name
// (P4c F.4). F3's qbRedirect asks it for "qbscreen".
func (l *lowerer) hasPrelude(name string) bool {
	for _, m := range l.prog.Modules {
		if m != nil && m.Name == name && strings.HasPrefix(m.Key, "@prelude/") {
			return true
		}
	}
	return false
}
