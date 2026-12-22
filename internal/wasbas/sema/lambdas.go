package sema

import (
	"sort"
	"strconv"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/source"
	"aurago/internal/wasbas/types"
)

// Lambdas and function values (Part 0 P4a-15, P4a-16 and section 4.9). A
// lambda is checked where it appears, as a procedure of its own (RoleLambda)
// whose scope sits inside the enclosing one. A fitting function type from the
// context types the parameters without "As" and the result. Function types
// are structural signatures; calling a function value is a CallClosure.

func init() {
	exprHandlers = append([]func(*checker, ast.Expr) (types.Type, bool){(*checker).lambdaExpr}, exprHandlers...)
	stmtHandlers = append([]func(*checker, ast.Stmt) bool{(*checker).markStmtCall}, stmtHandlers...)
	wantHandlers = append(wantHandlers, (*checker).lambdaWant)
	finishers = append(finishers, (*checker).numberLambdas)
}

// lambdaState is the lambda part of the checker: stmtCalls marks the call
// expressions of ExprStmts (their result is discarded), lambdaTypes the
// lambdas already checked, with their type (nil after an error).
type lambdaState struct {
	eventArrays map[*types.ArrayType]bool
	eventTarget ast.Expr
	addresses   map[*ast.AddressExpr][]*Call
	stmtCalls   map[ast.Expr]bool
	lambdaTypes map[*ast.LambdaExpr]types.Type
}

// markStmtCall remembers the call expression of an ExprStmt for closureCall,
// because objectExpr clears c.stmtCall before a function value is called. It
// never claims the statement.
func (c *checker) markStmtCall(s ast.Stmt) bool {
	if es, ok := s.(*ast.ExprStmt); ok && es.X != nil {
		if c.stmtCalls == nil {
			c.stmtCalls = map[ast.Expr]bool{}
		}
		c.stmtCalls[es.X] = true
	}
	return false
}

func (c *checker) lambdaExpr(e ast.Expr) (types.Type, bool) {
	l, ok := e.(*ast.LambdaExpr)
	if !ok {
		return nil, false
	}
	return c.lambda(l, nil), true
}

func (c *checker) lambdaWant(e ast.Expr, want types.Type) (types.Type, bool) {
	l, ok := e.(*ast.LambdaExpr)
	if !ok {
		return nil, false
	}
	sig, _ := want.(*types.Signature)
	return c.lambda(l, sig), true
}

// lambdaFits reports whether a lambda can take its types from sig: as many
// parameters, and a Sub for a Sub lambda, a Function for a Function lambda.
func lambdaFits(l *ast.LambdaExpr, sig *types.Signature) bool {
	if sig == nil || len(sig.Params) != len(l.Params) {
		return false
	}
	isSub := sig.Result == nil || sig.Result.Kind() == types.Void
	return isSub == l.Sub
}

// lambda checks lambda l against target (nil when the context gives no
// function type, or one that does not fit) and returns its signature, or nil
// after an error. Each lambda is checked once and recorded in Info.Lambdas.
func (c *checker) lambda(l *ast.LambdaExpr, target *types.Signature) types.Type {
	if t, done := c.lambdaTypes[l]; done {
		return t
	}
	if target != nil && !lambdaFits(l, target) {
		target = nil
	}
	st, stmtCall, compound := c.save(), c.stmtCall, c.compound
	c.stmtCall, c.compound = false, false
	n := len("Function")
	if l.Sub {
		n = len("Sub")
	}
	at := keywordSpan(l.S, n)
	p := &Proc{Role: RoleLambda, Parent: c.proc, Module: c.cur, Me: c.proc.Me, Name: "$lambda", Body: l.Body,
		Labels: map[string]*ast.LabelStmt{}}
	p.Decl = &ast.ProcDecl{Base: l.Base, Function: !l.Sub, Name: &ast.Ident{Base: ast.Base{S: at}, Name: p.Name},
		Params: l.Params, Result: l.Result, Body: l.Body}
	p.Sig = &types.Signature{Result: types.TVoid}
	c.proc = p
	c.openScope(l.S)
	c.procScope = c.scope
	ok := true
	for i, prm := range l.Params {
		if prm == nil || prm.Name == nil {
			ok = false
			continue
		}
		var want types.Type
		if target != nil {
			want = target.Params[i].Type
		}
		tp, good := c.lambdaParam(p, prm, want)
		ok = ok && good
		p.Sig.Params = append(p.Sig.Params, tp)
	}
	if !c.lambdaResult(l, p, target, at) {
		ok = false
	}
	if l.Body != nil {
		c.collectLabels(p, l.Body, l.S)
		c.stmts(l.Body)
	}
	c.restore(st)
	c.stmtCall, c.compound = stmtCall, compound
	c.captures(l, p)
	if !p.UsesMe {
		p.Me = nil
	}
	c.info.Lambdas[l] = p
	var t types.Type
	if ok {
		t = p.Sig
	}
	if c.lambdaTypes == nil {
		c.lambdaTypes = map[*ast.LambdaExpr]types.Type{}
	}
	c.lambdaTypes[l] = t
	return t
}

// lambdaParam declares parameter prm of lambda p in the lambda scope. Its type
// is "As T", else want (the target's parameter type), else WB2217. Lambda
// parameters are ByVal only: ByRef, Optional and ParamArray are WB4001.
func (c *checker) lambdaParam(p *Proc, prm *ast.Param, want types.Type) (*types.Param, bool) {
	ok := true
	feature := ""
	switch {
	case prm.Mode == ast.ModeByRef:
		feature = "ByRef lambda parameter"
	case prm.Optional:
		feature = "Optional lambda parameter"
	case prm.ParamArray:
		feature = "ParamArray lambda parameter"
	}
	if feature != "" {
		c.unsupported(prm.Name.S, feature)
		ok = false
	}
	var t types.Type = types.TInvalid
	switch {
	case prm.Type != nil:
		if rt := c.resolveType(prm.Type); rt != nil {
			t = rt
			if prm.Array {
				t = types.TInvalid
				if at := c.arrayOf(rt, prm.Rank, prm.Type.S); at != nil {
					t = at
				}
			}
		}
	case want != nil:
		t = want
	default:
		c.report("WB2217", prm.Name.S, "name", prm.Name.Name)
	}
	if bad(t) {
		ok = false
	}
	_, isArray := t.(*types.ArrayType)
	tp := &types.Param{Name: prm.Name.Name, Type: t, Array: isArray}
	ps := c.newSymbol(SymParam, prm.Name.Name, valid(t))
	ps.Storage = StorageParam
	ps.Dynamic = isArray
	ps.Proc = p
	ps.Param = tp
	ps.ParamIndex = len(p.Params)
	c.declare(prm.Name, ps)
	p.Params = append(p.Params, ps)
	return tp, ok
}

// lambdaResult gives lambda p its result. A Sub has none. A multi-line
// Function takes "As T", else the target's result; without either it is
// WB2009 (name "Function") at the keyword. A single-line Function's expression
// is checked here: its type is the result, converted to the target's result
// when there is a target. It returns false after an error.
func (c *checker) lambdaResult(l *ast.LambdaExpr, p *Proc, target *types.Signature, at source.Span) bool {
	if l.Sub {
		return true
	}
	var want types.Type
	if target != nil {
		want = target.Result
	}
	var rt types.Type = types.TInvalid
	if l.Expr == nil {
		switch {
		case l.Result != nil:
			if t := c.resolveType(l.Result); t != nil {
				rt = t
			}
		case want != nil:
			rt = want
		default:
			c.report("WB2009", at, "name", "Function")
		}
	} else {
		t := c.exprWant(l.Expr, want)
		switch {
		case t == nil:
		case want != nil:
			if c.coerce(l.Expr, t, want, ctxConvert) {
				rt = want
			}
		case t.Kind() == types.Void, t.Kind() == types.Nothing:
			c.report("WB2009", at, "name", "Function")
		default:
			rt = t
		}
	}
	p.Sig.Result = rt
	rs := c.newSymbol(SymResult, p.Name, valid(rt))
	rs.Storage = StorageLocal
	rs.Scope = l.S
	rs.Proc = p
	p.Result = rs
	return !bad(rt)
}

// captures fills the capture records of lambda p (P4a-15). Every local,
// parameter or result of an enclosing procedure that l uses is captured,
// nested lambdas included, so Captures is transitive. Globals and statics are
// not captured. Me, MyBase and implicit-Me members set UsesMe.
func (c *checker) captures(l *ast.LambdaExpr, p *Proc) {
	ast.Inspect(l, func(n ast.Node) bool {
		switch n := n.(type) {
		case *ast.Ident:
			c.capture(p, n)
		case *ast.MeExpr, *ast.MyBaseExpr:
			p.UsesMe = true
		}
		if c.usesMe(n) {
			p.UsesMe = true
		}
		return true
	})
}

// capture records the symbol that id uses if lambda p captures it. An
// enclosing ByRef parameter cannot be captured (WB2218).
func (c *checker) capture(p *Proc, id *ast.Ident) {
	sym := c.info.Uses[id]
	if sym == nil || sym.Proc == nil || sym.Proc == p {
		return
	}
	switch sym.Kind {
	case SymVar, SymParam, SymResult:
	default:
		return
	}
	if sym.Storage == StorageGlobal || sym.Storage == StorageStatic || sym == sym.Proc.Me || !encloses(sym.Proc, p) {
		return
	}
	if sym.Param != nil && sym.Param.ByRef {
		c.report("WB2218", id.S, "name", id.Name)
		return
	}
	sym.Captured = true
	for _, s := range p.Captures {
		if s == sym {
			return
		}
	}
	p.Captures = append(p.Captures, sym)
}

// encloses reports whether q is a strict ancestor of lambda p.
func encloses(q, p *Proc) bool {
	for x := p.Parent; x != nil; x = x.Parent {
		if x == q {
			return true
		}
	}
	return false
}

// usesMe reports whether node n reads the current Me: an implicit-Me call,
// member or property access, or a closure call through such a value.
func (c *checker) usesMe(n ast.Node) bool {
	if call := c.info.Calls[n]; call != nil {
		if call.ImplicitMe || (call.Kind == CallClosure && call.Recv != nil && c.usesMe(call.Recv)) {
			return true
		}
	}
	x, isExpr := n.(ast.Expr)
	if !isExpr {
		return false
	}
	if ref := c.info.Members[x]; ref != nil && ref.Me {
		return true
	}
	if pr := c.info.Props[x]; pr != nil {
		return (pr.Get != nil && pr.Get.ImplicitMe) || (pr.Set != nil && pr.Set.ImplicitMe)
	}
	return false
}

// numberLambdas names every lambda "$lambda<k>": k counts the lambdas of one
// parent procedure from 1 in source order (Proc.IRName adds the parent).
func (c *checker) numberLambdas() {
	byParent := map[*Proc][]*Proc{}
	for _, p := range c.info.Lambdas {
		byParent[p.Parent] = append(byParent[p.Parent], p)
	}
	for _, list := range byParent {
		sort.Slice(list, func(i, j int) bool {
			a, b := list[i].Decl.S.Start, list[j].Decl.S.Start
			if a.File != b.File {
				return a.File < b.File
			}
			return a.Offset < b.Offset
		})
		for k, p := range list {
			p.Name = "$lambda" + strconv.Itoa(k+1)
		}
	}
}

// funcType resolves "Function(T1, ...) As R" or "Sub(T1, ...)" to a
// structural signature (P4a-16) with ByVal, unnamed parameters; nil after an
// error.
func (c *checker) funcType(ft *ast.FuncTypeRef) types.Type {
	sig := &types.Signature{Result: types.TVoid, Iterator: ft.Iterator}
	ok := true
	for _, ptr := range ft.Params {
		t := c.resolveType(ptr)
		if t == nil {
			ok = false
			continue
		}
		_, isArray := t.(*types.ArrayType)
		sig.Params = append(sig.Params, &types.Param{Type: t, Array: isArray})
	}
	if !ft.Sub {
		if t := c.resolveType(ft.Result); t != nil {
			sig.Result = t
		} else {
			ok = false
		}
	}
	if !ok {
		return nil
	}
	return sig
}

// closureCall binds the call e of a function value of type sig (CallClosure,
// Recv = e.Fun). Calling a Sub value inside an expression is WB2005; the
// outermost call of an ExprStmt may be a Sub.
func (c *checker) closureCall(e *ast.CallExpr, sig *types.Signature) (types.Type, bool) {
	name := &ast.Ident{Base: ast.Base{S: nameSpan(e.Fun)}, Name: exprName(e.Fun)}
	res := c.bindCall(name, []candidate{{sig: sig}}, e.Args)
	if res == nil {
		return nil, true
	}
	res.Kind, res.Recv = CallClosure, e.Fun
	c.info.Calls[e] = res
	if res.Result.Kind() == types.Void && !c.stmtCalls[e] {
		c.report("WB2005", name.S, "name", name.Name)
		return nil, true
	}
	return res.Result, true
}

// closureStmt checks "f args" and "f(args)" for a variable, parameter or
// result f of function type (CallClosure, Recv = the name). It returns false
// for any other symbol.
func (c *checker) closureStmt(s *ast.CallStmt, sym *Symbol) bool {
	switch sym.Kind {
	case SymVar, SymParam, SymResult:
	default:
		return false
	}
	if _, ok := sym.Type.(*types.Signature); !ok {
		return false
	}
	sig, ok := c.expr(s.Name).(*types.Signature)
	if !ok {
		c.exprs(s.Args)
		return true
	}
	res := c.bindCall(s.Name, []candidate{{sig: sig}}, s.Args)
	if res == nil {
		return true
	}
	res.Kind, res.Recv = CallClosure, s.Name
	c.info.Calls[s] = res
	return true
}

// closureMember checks a statement call of a field or property f of function
// type: "o.f args" (Recv is a SelectorExpr built for the statement) or "f args"
// inside a member (Recv is the name, read through the implicit Me). The value
// is read like any member, then called. It returns false for other members.
func (c *checker) closureMember(node ast.Node, sel *ast.Ident, r recvInfo, m *types.Member, args []ast.Expr) bool {
	if _, ok := m.Type.(*types.Signature); !ok || (m.Kind != types.MemberField && m.Kind != types.MemberProperty) {
		return false
	}
	var fn ast.Expr = sel
	if cs, ok := node.(*ast.CallStmt); ok && cs.Qual != nil {
		fn = &ast.SelectorExpr{Base: ast.Base{S: source.Span{Start: cs.Qual.S.Start, End: sel.S.End}}, X: cs.Qual, Sel: sel}
	}
	sig, ok := c.record(fn, c.memberUse(fn, sel, r, nil, true)).(*types.Signature)
	if !ok {
		c.exprs(args)
		return true
	}
	res := c.bindCall(sel, []candidate{{sig: sig}}, args)
	if res == nil {
		return true
	}
	res.Kind, res.Recv = CallClosure, fn
	c.info.Calls[node] = res
	return true
}
