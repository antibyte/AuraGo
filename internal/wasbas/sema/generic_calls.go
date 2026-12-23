package sema

import (
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/types"
)

// Calls of generic procedures (Part 0 section 4.10): explicit type arguments
// "Pick(Of Long)(1, 2)", inferred ones "Pick(3, 5)" and "Swap x, y", each also
// module-qualified. The instance procedure is bound like an ordinary one
// (CallUser on the instance Proc).

func init() {
	exprHandlers = append([]func(*checker, ast.Expr) (types.Type, bool){(*checker).genericCall}, exprHandlers...)
	stmtHandlers = append([]func(*checker, ast.Stmt) bool{(*checker).genericStmt}, stmtHandlers...)
}

// genericCall checks the expressions that call a procedure template, and
// every GenericExpr. Like objectExpr it reads and clears c.stmtCall when it
// claims e.
func (c *checker) genericCall(e ast.Expr) (types.Type, bool) {
	switch e := e.(type) {
	case *ast.CallExpr:
		switch fun := e.Fun.(type) {
		case *ast.GenericExpr:
			if t, r, name := c.methodTemplate(fun.X); t != nil {
				return c.genericMethodCall(e, name, t, r, fun.Args, e.Args, c.claimStmtCall()), true
			}
			return c.explicitCall(e, fun, c.claimStmtCall()), true
		case *ast.Ident:
			if t, r, name := c.methodTemplate(fun); t != nil {
				return c.genericMethodCall(e, name, t, r, nil, e.Args, c.claimStmtCall()), true
			}
			if t := c.procTemplate(fun); t != nil {
				return c.inferredCall(e, fun, t, e.Args, c.claimStmtCall()), true
			}
		case *ast.SelectorExpr:
			if t, r, name := c.methodTemplate(fun); t != nil {
				return c.genericMethodCall(e, name, t, r, nil, e.Args, c.claimStmtCall()), true
			}
			q := c.qualifierExpr(fun.X)
			if t, ok := c.moduleTemplate(q, fun.Sel); ok {
				inExpr := c.claimStmtCall()
				if t == nil {
					c.exprs(e.Args)
					return nil, true
				}
				return c.inferredCall(e, fun.Sel, t, e.Args, inExpr), true
			}
		}
	case *ast.GenericExpr:
		c.claimStmtCall()
		if t, _ := c.calledTemplate(e.X); t != nil {
			c.unsupported(e.S, "Generic call without an argument list")
		}
		return nil, true
	case *ast.Ident:
		if t := c.procTemplate(e); t != nil {
			return c.inferredCall(e, e, t, nil, c.claimStmtCall()), true
		}
	}
	return nil, false
}

// claimStmtCall reads and clears c.stmtCall. It returns true when the call is
// inside an expression, so its result is used.
func (c *checker) claimStmtCall() bool {
	inExpr := !c.stmtCall
	c.stmtCall = false
	return inExpr
}

// genericStmt checks "Pick a, b", "Pick(a, b)" and "Mod.Pick a, b" when Pick
// is a procedure template.
func (c *checker) genericStmt(s ast.Stmt) bool {
	cs, ok := s.(*ast.CallStmt)
	if !ok || cs.Name == nil {
		return false
	}
	var expr ast.Expr = cs.Name
	if cs.Qual != nil {
		expr = &ast.SelectorExpr{Base: ast.Base{S: cs.S}, X: cs.Qual, Sel: cs.Name}
	}
	if t, r, name := c.methodTemplate(expr); t != nil {
		c.genericMethodCall(cs, name, t, r, nil, cs.Args, false)
		return true
	}
	var t *template
	if cs.Qual == nil {
		t = c.procTemplate(cs.Name)
	} else {
		var handled bool
		if t, handled = c.moduleTemplate(cs.Qual, cs.Name); handled && t == nil {
			c.exprs(cs.Args)
			return true
		}
	}
	if t == nil {
		return false
	}
	c.inferredCall(cs, cs.Name, t, cs.Args, false)
	return true
}

// procTemplate returns the procedure template that the unqualified name id
// calls, or nil: a visible value or procedure of that name wins.
func (c *checker) procTemplate(id *ast.Ident) *template {
	t, _ := c.findTemplate(fold(id.Name), false)
	if t == nil || c.userValue(id.Name) {
		return nil
	}
	return t
}

// moduleTemplate finds the procedure template "q.name" of a directly imported
// module. handled is false when q is no module qualifier or the module has no
// procedure template called name, so the ordinary checks apply. A Private
// template is WB2121.
func (c *checker) moduleTemplate(q, name *ast.Ident) (*template, bool) {
	if q == nil || len(c.templates) == 0 || !c.moduleQualified(q) {
		return nil, false
	}
	mods := c.modulesNamed(q.Name)
	if len(mods) != 1 {
		return nil, false
	}
	t := c.templates[mods[0]][fold(name.Name)]
	switch {
	case t == nil || t.proc == nil:
		return nil, false
	case !t.public:
		c.report("WB2121", name.S, "name", name.Name, "module", mods[0].Name)
		return nil, true
	}
	return t, true
}

// calledTemplate finds the procedure template that the X of a GenericExpr
// names, "Name" or "Mod.Name", and returns it with the called name. A class
// template or another value is WB2004, an unknown name WB2001.
// Method templates have already been checked on the receiver.
func (c *checker) calledTemplate(x ast.Expr) (*template, *ast.Ident) {
	switch x := x.(type) {
	case *ast.Ident:
		if t := c.procTemplate(x); t != nil {
			return t, x
		}
		if ct, _ := c.findTemplate(fold(x.Name), true); ct != nil || c.userValue(x.Name) {
			c.report("WB2004", x.S, "name", x.Name)
		} else {
			c.report("WB2001", x.S, "name", x.Name)
		}
		return nil, x
	case *ast.SelectorExpr:
		q := c.qualifierExpr(x.X)
		if t, handled := c.moduleTemplate(q, x.Sel); handled {
			return t, x.Sel
		}
		if q != nil && c.moduleQualified(q) {
			if m, ok := c.qualifier(q); ok && m != nil && c.member(m, x.Sel) != nil {
				c.report("WB2004", x.Sel.S, "name", x.Sel.Name)
			}
			return nil, x.Sel
		}
		if r, ok := c.receiver(x.X); ok {
			c.report("WB2122", x.Sel.S, "type", r.t.String(), "name", x.Sel.Name)
		}
		return nil, x.Sel
	}
	c.report("WB2004", nameSpan(x), "name", exprName(x))
	return nil, nil
}

// explicitCall checks "Name(Of A, ...)(args)": the template is instantiated
// with the given type arguments, then its instance is called.
func (c *checker) explicitCall(e *ast.CallExpr, g *ast.GenericExpr, inExpr bool) types.Type {
	t, name := c.calledTemplate(g.X)
	targs, ok := c.typeArgs(g.Args)
	if t == nil || !ok || !c.typeArgCount(name, len(t.params), len(targs)) {
		c.exprs(e.Args)
		return nil
	}
	in := c.instantiate(t, targs, g.S)
	if in == nil {
		c.exprs(e.Args)
		return nil
	}
	cd := candidate{proc: in.proc, sig: in.proc.Sig}
	return c.finishGenericCall(e, name, in, c.bindCall(name, []candidate{cd}, e.Args), inExpr)
}

// inferredCall checks a call of procedure template t without "(Of ...)": the
// type arguments are inferred from the arguments (infer), then the instance is
// called. The arguments are evaluated once.
func (c *checker) inferredCall(node ast.Node, name *ast.Ident, t *template, args []ast.Expr, inExpr bool) types.Type {
	vals, ok := c.argVals(args)
	if !ok {
		return nil
	}
	targs := c.infer(name, t, vals)
	if targs == nil {
		return nil
	}
	in := c.instantiate(t, targs, name.S)
	if in == nil {
		return nil
	}
	cd := candidate{proc: in.proc, sig: in.proc.Sig}
	m, ok := c.mapArgs(name, cd, vals, true)
	if !ok {
		return nil
	}
	return c.finishGenericCall(node, name, in, c.bindMapped(cd, m, vals), inExpr)
}

// infer infers the type arguments of t from vals (P4a-9). An argument gives a
// candidate for type parameter T when its parameter is declared exactly as T
// (the argument's type) or as a one-dimensional array of T (the element type
// of a one-dimensional array argument). The extra arguments of a ParamArray
// of T each give a candidate, or a single array argument its element type.
// Target-typed, omitted and Nothing arguments give none. All-numeric
// candidates give the widest type; any others must be identical. Otherwise it
// is WB2220 at name.
func (c *checker) infer(name *ast.Ident, t *template, vals []argVal) []types.Type {
	params := t.proc.Params
	n := len(params)
	fixed := n
	if n > 0 && params[n-1] != nil && params[n-1].ParamArray {
		fixed = n - 1
	}
	cands := make([][]types.Type, len(t.params))
	var extra []argVal
	for k, v := range vals {
		switch {
		case v.name != nil:
			addCandidate(t, cands, paramNamed(params[:fixed], v.name.Name), v, false)
		case k < fixed:
			addCandidate(t, cands, params[k], v, false)
		case fixed < n:
			extra = append(extra, v)
		}
	}
	if fixed < n {
		packed := true
		if len(extra) == 1 {
			_, isArray := extra[0].t.(*types.ArrayType)
			packed = !isArray
		}
		for _, v := range extra {
			addCandidate(t, cands, params[n-1], v, packed)
		}
	}
	out := make([]types.Type, len(t.params))
	for i, list := range cands {
		if out[i] = unify(list); out[i] == nil {
			c.report("WB2220", name.S, "name", t.params[i].Name, "proc", t.name)
			return nil
		}
	}
	return out
}

// addCandidate records the candidate that argument v gives the type parameter
// of prm. packed marks an element of a ParamArray.
func addCandidate(t *template, cands [][]types.Type, prm *ast.Param, v argVal, packed bool) {
	if v.x == nil || bad(v.t) || v.t.Kind() == types.Nothing {
		return
	}
	i, array := typeParamOf(t, prm)
	if i < 0 {
		return
	}
	at := v.t
	if array && !packed {
		a, ok := at.(*types.ArrayType)
		if !ok || a.Rank != 1 {
			return
		}
		at = a.Elem
	}
	cands[i] = append(cands[i], at)
}

// typeParamOf reports which type parameter of t the parameter prm is declared
// as. It is exactly T (array false), or a one-dimensional array of T,
// "x() As T" or "x As T()" (array true). The index is -1 for any other
// declaration.
func typeParamOf(t *template, prm *ast.Param) (int, bool) {
	if prm == nil || prm.Type == nil {
		return -1, false
	}
	tr := prm.Type
	if tr.Name == nil || tr.Qual != nil || len(tr.Args) > 0 || tr.Func != nil {
		return -1, false
	}
	rank := tr.Rank
	if prm.Array {
		if rank > 0 {
			return -1, false
		}
		rank = prm.Rank
	}
	if rank > 1 {
		return -1, false
	}
	for i, p := range t.params {
		if strings.EqualFold(p.Name, tr.Name.Name) {
			return i, rank == 1
		}
	}
	return -1, false
}

// paramNamed finds the parameter called name (case-insensitive); nil if none.
func paramNamed(params []*ast.Param, name string) *ast.Param {
	for _, p := range params {
		if p != nil && p.Name != nil && strings.EqualFold(p.Name.Name, name) {
			return p
		}
	}
	return nil
}

// unify combines the candidates for one type parameter: the widest when all
// are numeric, else their common type; nil when there is none.
func unify(list []types.Type) types.Type {
	if len(list) == 0 {
		return nil
	}
	numeric := true
	for _, t := range list {
		numeric = numeric && types.IsNumeric(t)
	}
	best := list[0]
	for _, t := range list[1:] {
		switch {
		case numeric:
			best = types.Promote(best, t)
		case !types.Identical(best, t):
			return nil
		}
	}
	return best
}

// finishGenericCall records a bound call of instance in at name: the use of
// the name, the call and its result. A Sub inside an expression is WB2005.
func (c *checker) finishGenericCall(node ast.Node, name *ast.Ident, in *instance, res *Call, inExpr bool) types.Type {
	if res == nil {
		return nil
	}
	c.info.Uses[name] = in.proc.Sym
	c.info.Calls[node] = res
	if res.Result.Kind() == types.Void && inExpr {
		c.report("WB2005", name.S, "name", name.Name)
		return nil
	}
	return res.Result
}
