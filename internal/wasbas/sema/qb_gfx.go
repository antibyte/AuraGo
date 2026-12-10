package sema

import (
	"fmt"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/types"
)

// The QB graphics of P4c Part F (F.3). The parser turns each graphics
// statement into an *ast.QBCallStmt that names a private prelude procedure;
// qbCallStmt checks it like a call of that procedure. POINT(x, y) is the
// QB-only builtin Point (BindPrelude). qbPointExpr runs before callHandler, so
// the one-argument POINT(n) is WB4105 instead of an argument-count error.
func init() {
	stmtHandlers = append(stmtHandlers, (*checker).qbCallStmt)
	exprHandlers = append([]func(*checker, ast.Expr) (types.Type, bool){(*checker).qbPointExpr}, exprHandlers...)
}

// qbNeeds ORs the QBNeeds bits of the user files (P4c F.3).
func qbNeeds(files []*ast.File) uint32 {
	var n uint32
	for _, f := range files {
		if f != nil {
			n |= f.QBNeeds
		}
	}
	return n
}

// pixParams holds the parameter types of the __Pix intrinsics (P4c F.4), by
// case-folded name.
var pixParams = map[string][]types.Type{
	"__pixnew":     {types.TInteger},
	"__pixget":     {types.TString, types.TInteger},
	"__pixset":     {types.TString, types.TInteger, types.TInteger},
	"__pixfill":    {types.TString, types.TInteger, types.TInteger, types.TInteger},
	"__pixpresent": {types.TString, types.TInteger, types.TInteger, types.TString},
}

// pixArgs converts the arguments of the __Pix intrinsic name to their
// parameter types; t is the checked type of the first one.
func (c *checker) pixArgs(name string, args []ast.Expr, t types.Type) bool {
	ps := pixParams[name]
	ok := !bad(t) && c.coerce(args[0], t, ps[0], ctxConvert)
	for i := 1; i < len(ps); i++ {
		at := c.expr(args[i])
		ok = !bad(at) && c.coerce(args[i], at, ps[i], ctxConvert) && ok
	}
	return ok
}

// qbProcFits reports whether p can take a QBCallStmt with n arguments: a Sub
// with exactly n parameters, all ByVal (F.3).
func qbProcFits(p *Proc, n int) bool {
	if p == nil || p.Sig == nil || len(p.Sig.Params) != n {
		return false
	}
	if r := p.Sig.Result; r != nil && r.Kind() != types.Void {
		return false
	}
	for _, prm := range p.Sig.Params {
		if prm.ByRef {
			return false
		}
	}
	return true
}

// qbCallStmt checks a QB statement that the parser turned into a call of the
// prelude procedure Module.Proc (F.3). Each argument converts to its
// parameter type; a String colour in PAINT is WB4105 "PAINT tiles". The call
// is recorded as CallUser, so lowering uses the user-call path. A missing or
// unfit procedure is an internal error.
func (c *checker) qbCallStmt(s ast.Stmt) bool {
	q, ok := s.(*ast.QBCallStmt)
	if !ok {
		return false
	}
	p := c.preludeProc(q.Module, q.Proc)
	if !qbProcFits(p, len(q.Args)) {
		c.internal(q.S, fmt.Sprintf("%s needs the prelude Sub %s.%s with %d ByVal parameters", q.Word, q.Module, q.Proc, len(q.Args)))
		c.exprs(q.Args)
		return true
	}
	ok = true
	for i, a := range q.Args {
		t := c.expr(a)
		switch {
		case bad(t):
			ok = false
		case q.Proc == "__QbPaint" && i == 2 && t.Kind() == types.String:
			c.report("WB4105", a.Span(), "feature", "PAINT tiles")
			ok = false
		default:
			ok = c.coerce(a, t, p.Sig.Params[i].Type, ctxConvert) && ok
		}
	}
	if ok {
		n := len(q.Args)
		c.info.Calls[q] = &Call{Kind: CallUser, Proc: p, Args: q.Args, Defaults: make([]*types.ConstValue, n), ByRefOut: make([]bool, n), Result: types.TVoid}
	}
	return true
}

// qbPointExpr reports POINT(n), the one-argument form of the QB builtin
// Point, as WB4105 (F.3). It claims only a call of the builtin itself in a QB
// file; a user array or procedure named point passes through.
func (c *checker) qbPointExpr(e ast.Expr) (types.Type, bool) {
	call, ok := e.(*ast.CallExpr)
	if !ok || len(call.Args) != 1 {
		return nil, false
	}
	id, ok := call.Fun.(*ast.Ident)
	if !ok || id.Suffix != 0 || fold(id.Name) != "point" || !c.qbAt(id.S) {
		return nil, false
	}
	if sym := c.lookupIdent(id); sym == nil || sym.Kind != SymBuiltin {
		return nil, false
	}
	c.report("WB4105", id.S, "feature", "POINT(n)")
	c.exprs(call.Args)
	return nil, true
}
