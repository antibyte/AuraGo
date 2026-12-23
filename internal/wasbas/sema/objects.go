package sema

import (
	"strconv"
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/source"
	"aurago/internal/wasbas/types"
)

func init() {
	exprHandlers = append(exprHandlers, (*checker).objectNode)
	stmtHandlers = append(stmtHandlers, (*checker).exprStmt)
}

// objectNode checks New, Me and Nothing, and the nodes that only appear
// inside other forms: MyBase (always the X of a member access) and NamedArg
// (an argument of a call that takes named arguments).
func (c *checker) objectNode(e ast.Expr) (types.Type, bool) {
	switch e := e.(type) {
	case *ast.NewExpr:
		return c.newExpr(e), true
	case *ast.MeExpr:
		if c.proc == nil || c.proc.Me == nil {
			c.report("WB2209", e.S, "name", "Me")
			return nil, true
		}
		c.use(c.proc.Me)
		return c.proc.Me.Type, true
	case *ast.MyBaseExpr:
		c.internal(e.S, "MyBase outside a member access")
		return nil, true
	case *ast.NothingLit:
		return types.TNothing, true
	case *ast.NamedArg:
		c.report("WB2126", e.Name.S, "proc", "expression", "name", e.Name.Name)
		c.expr(e.Value)
		return nil, true
	}
	return nil, false
}

// objectExpr is the first step of callHandler. It handles:
//   - member accesses and calls through a receiver;
//   - bare member names inside a class or TYPE;
//   - TYPE constructor calls "T(args)".
//
// It reads and clears c.stmtCall, so only the outermost expression of an
// ExprStmt may call a Sub. Module-qualified names stay with the P3 code.
func (c *checker) objectExpr(e ast.Expr) (types.Type, bool) {
	inExpr := !c.stmtCall
	c.stmtCall = false
	switch e := e.(type) {
	case *ast.SelectorExpr:
		if c.qualifiedExpr(e) {
			return nil, false
		}
		return c.selectorUse(e, nil, inExpr), true
	case *ast.Ident:
		if c.isMemberName(e) {
			return c.memberIdent(e, nil, inExpr), true
		}
	case *ast.CallExpr:
		if st, name := c.ctorType(e.Fun); st != nil {
			return c.construct(e, st, name), true
		}
		switch f := e.Fun.(type) {
		case *ast.SelectorExpr:
			if !c.qualifiedExpr(f) {
				return c.selectorUse(f, e, inExpr), true
			}
		case *ast.Ident:
			if c.isMemberName(f) {
				return c.memberIdent(f, e, inExpr), true
			}
		}
	}
	return nil, false
}

// qualifiedExpr reports "Mod.Name" with Mod a module qualifier.
func (c *checker) qualifiedExpr(e *ast.SelectorExpr) bool {
	return c.moduleQualified(c.qualifierExpr(e.X))
}

// ctorType recognizes "T(args)" and "Mod.T(args)": T must be a TYPE that
// declares a constructor, with no value of that name in scope.
func (c *checker) ctorType(fun ast.Expr) (*types.StructType, *ast.Ident) {
	var sym *Symbol
	var name *ast.Ident
	switch f := fun.(type) {
	case *ast.Ident:
		if c.userValue(f.Name) {
			return nil, nil
		}
		sym, name = c.typeNamed(f), f
	case *ast.SelectorExpr:
		sym, name = c.qualifiedTypeNamed(f), f.Sel
	}
	if sym == nil {
		return nil, nil
	}
	st, ok := sym.Type.(*types.StructType)
	if !ok || len(st.Ctors()) == 0 {
		return nil, nil
	}
	c.typeSuffix(name)
	if f, ok := fun.(*ast.SelectorExpr); ok {
		if id, ok := f.X.(*ast.Ident); ok {
			c.typeSuffix(id)
		}
	}
	c.info.Uses[name] = sym
	return st, name
}

// construct checks "T(args)" for a TYPE constructor.
func (c *checker) construct(e *ast.CallExpr, st *types.StructType, name *ast.Ident) types.Type {
	res := c.ctorCall(name, st, e.Args)
	if res == nil {
		return nil
	}
	c.info.Calls[e] = res
	return st
}

// newExpr checks "New T(args)". T must be a class (WB2202) that is not
// MustInherit (WB2205). The arguments bind to its accessible constructors.
func (c *checker) newExpr(e *ast.NewExpr) types.Type {
	t := c.resolveType(e.Type)
	if t == nil {
		c.exprs(e.Args)
		return nil
	}
	ct, ok := t.(*types.ClassType)
	switch {
	case !ok:
		c.report("WB2202", typeRefSpan(e.Type), "name", t.String())
	case ct.MustInherit:
		c.report("WB2205", e.Type.Name.S, "name", ct.Name)
	default:
		res := c.ctorCall(e.Type.Name, ct, e.Args)
		if res == nil {
			return nil
		}
		c.info.Calls[e] = res
		return ct
	}
	c.exprs(e.Args)
	return nil
}

// ctorCall binds the accessible constructors of t (a class or TYPE) at name;
// WB2123 when none is accessible.
func (c *checker) ctorCall(name *ast.Ident, t types.Type, args []ast.Expr) *Call {
	var all []*types.Member
	switch t := t.(type) {
	case *types.ClassType:
		all = t.Ctors()
	case *types.StructType:
		all = t.Ctors()
	}
	var ms []*types.Member
	for _, m := range all {
		if c.accessible(m) {
			ms = append(ms, m)
		}
	}
	if len(ms) == 0 {
		if len(all) > 0 {
			c.report("WB2123", name.S, "name", "New", "access", all[0].Access.String(), "type", t.String())
		} else {
			c.internal(name.S, "no constructor for "+t.String())
		}
		c.exprs(args)
		return nil
	}
	res := c.bindCall(name, c.candidates(ms), args)
	if res == nil {
		return nil
	}
	res.Kind, res.Result = CallCtor, t
	return res
}

// exprStmt checks a call statement that is not a CallStmt shape: a call
// through a receiver, MyBase.New, or a call chain. The outermost call may be
// a Sub. Anything that is not a call is WB2004.
func (c *checker) exprStmt(s ast.Stmt) bool {
	es, ok := s.(*ast.ExprStmt)
	if !ok {
		return false
	}
	if sel, ok := es.X.(*ast.SelectorExpr); ok && sel.Await {
		c.expr(sel)
		return true
	}
	if call, isCall := es.X.(*ast.CallExpr); isCall && isBaseNew(call) {
		c.baseNewStmt(es, call)
		return true
	}
	c.stmtCall = true
	t := c.expr(es.X)
	c.stmtCall = false
	if t != nil && c.info.Calls[es.X] == nil {
		c.report("WB2004", nameSpan(es.X), "name", exprName(es.X))
	}
	return true
}

func isBaseNew(call *ast.CallExpr) bool {
	sel, ok := call.Fun.(*ast.SelectorExpr)
	if !ok {
		return false
	}
	_, isBase := sel.X.(*ast.MyBaseExpr)
	return isBase && strings.EqualFold(sel.Sel.Name, "New")
}

// baseNewStmt checks "MyBase.New(…)". Only the first statement of a class
// constructor may call it (WB2210). Outside an instance member of a derived
// class, MyBase itself is WB2209.
func (c *checker) baseNewStmt(s *ast.ExprStmt, call *ast.CallExpr) {
	sel := call.Fun.(*ast.SelectorExpr)
	ct := classOf(c.owner)
	if c.proc == nil || c.proc.BaseStmt != s {
		if c.proc == nil || c.proc.Me == nil || ct == nil || ct.Base == nil {
			c.report("WB2209", sel.X.Span(), "name", "MyBase")
		} else {
			c.report("WB2210", sel.X.Span())
		}
		c.exprs(call.Args)
		return
	}
	res := c.ctorCall(sel.Sel, ct.Base, call.Args)
	if res == nil {
		return
	}
	res.Base, res.ImplicitMe, res.Result = true, true, types.TVoid
	c.proc.BaseCall = res
	c.info.Calls[call] = res
}

// baseCall runs before the body of a class constructor (Part 0 section 4.4).
// An explicit "MyBase.New(…)" as the first statement is remembered for
// exprStmt. Otherwise the base class needs an accessible constructor that
// takes no arguments; p.BaseCall invokes it implicitly (WB2211 if none).
func (c *checker) baseCall(p *Proc) {
	ct := classOf(p.Owner)
	if ct == nil || ct.Base == nil || p.Decl == nil {
		return
	}
	if body := p.Decl.Body; len(body) > 0 {
		if es, ok := body[0].(*ast.ExprStmt); ok {
			if call, isCall := es.X.(*ast.CallExpr); isCall && isBaseNew(call) {
				p.BaseStmt = es
				return
			}
		}
	}
	for _, m := range ct.Base.Ctors() {
		if defaultCtor(m) && c.accessible(m) {
			p.BaseCall = c.implicitBase(m)
			return
		}
	}
	c.report("WB2211", p.Decl.Name.S, "base", ct.Base.Name)
}

// defaultCtor reports a constructor callable without arguments.
func defaultCtor(m *types.Member) bool {
	if m.Sig == nil {
		return false
	}
	for _, prm := range m.Sig.Params {
		if !prm.Optional && !prm.ParamArray {
			return false
		}
	}
	return true
}

// implicitBase is the implicit base constructor call: no arguments, the
// defaults, and an empty array for a ParamArray.
func (c *checker) implicitBase(m *types.Member) *Call {
	n := len(m.Sig.Params)
	res := &Call{Kind: CallCtor, Member: m, Base: true, ImplicitMe: true, Result: types.TVoid,
		Args: make([]ast.Expr, n), Defaults: make([]*types.ConstValue, n), ByRefOut: make([]bool, n)}
	if info := c.prog.Members[m]; info != nil {
		res.Proc = info.Proc
	}
	for i, prm := range m.Sig.Params {
		if prm.ParamArray {
			res.Pack = true
			continue
		}
		res.Defaults[i] = prm.Default
	}
	return res
}

// objectCallStmt checks "X.Name args" and "Call X.Name(args)" when X is an
// object or a type name rather than a module. It returns false for module
// qualifiers and unknown names, which qualifiedCallStmt reports.
func (c *checker) objectCallStmt(s *ast.CallStmt) bool {
	q := s.Qual
	if c.moduleQualified(q) || (!c.userValue(q.Name) && c.typeNamed(q) == nil) {
		return false
	}
	r, ok := c.receiver(q)
	if !ok {
		c.exprs(s.Args)
		return true
	}
	c.stmtMember(s, s.Name, r, s.Args, q.S)
	return true
}

// memberCallStmt checks "Name args" for a member of the current class or TYPE.
func (c *checker) memberCallStmt(s *ast.CallStmt) {
	c.stmtMember(s, s.Name, recvInfo{t: c.owner, me: true}, s.Args, s.Name.S)
}

// stmtMember binds a member Sub or Function called as a statement at node
// (WB2004 for any other member).
func (c *checker) stmtMember(node ast.Node, sel *ast.Ident, r recvInfo, args []ast.Expr, at source.Span) {
	if sel.Suffix != 0 && !c.qbAt(sel.S) {
		c.suffixError(sel, "WB4001")
	}
	ms := c.lookupMembers(at, sel, r)
	if ms == nil {
		c.exprs(args)
		return
	}
	if ms[0].Kind != types.MemberMethod {
		if c.closureMember(node, sel, r, ms[0], args) {
			return
		}
		c.report("WB2004", sel.S, "name", sel.Name)
		c.exprs(args)
		return
	}
	res := c.methodCall(sel, ms, args)
	if res == nil {
		return
	}
	receiverOf(res, res.Member, r)
	c.memberUses(sel, res.Member)
	c.info.Calls[node] = res
}

// callValue applies arguments to a value: a function value is called
// (CallClosure); a class or TYPE value goes through its Default property,
// "o(i)" reads o.Item(i). handled is false when neither applies.
func (c *checker) callValue(e *ast.CallExpr, t types.Type) (types.Type, bool) {
	if sig, ok := t.(*types.Signature); ok {
		return c.closureCall(e, sig)
	}
	m := types.DefaultProperty(t)
	if m == nil {
		return nil, false
	}
	name := &ast.Ident{Base: ast.Base{S: e.Fun.Span()}, Name: m.Name}
	if !c.accessible(m) {
		c.report("WB2123", name.S, "name", m.Name, "access", m.Access.String(), "type", m.Owner.String())
		c.exprs(e.Args)
		return nil, true
	}
	res := c.propGet(name, m, e.Args)
	if res == nil {
		return nil, true
	}
	receiverOf(res, m, recvInfo{x: e.Fun, t: t})
	c.info.Props[e] = &PropRef{Member: m, Get: res}
	return m.Type, true
}

// applyArgs applies a call's arguments to a value of type t: an array element,
// the Default property, or WB2107.
func (c *checker) applyArgs(e *ast.CallExpr, t types.Type) types.Type {
	if at, ok := t.(*types.ArrayType); ok {
		return c.index(e, at)
	}
	if rt, handled := c.callValue(e, t); handled {
		return rt
	}
	c.report("WB2107", e.S, "name", exprName(e.Fun))
	c.exprs(e.Args)
	return nil
}

// userOperator binds a TYPE or class operator for op (its source spelling)
// over the checked operands xs of types ts (Part 0 section 4.8). found is
// false when no operator of an operand type fits, so the built-in rules apply.
// The call is nil after WB2124.
func (c *checker) userOperator(op string, unary bool, xs []ast.Expr, ts []types.Type, span source.Span) (*Call, bool) {
	var ms []*types.Member
	for i, t := range ts {
		if i == 0 || !types.Identical(t, ts[0]) {
			ms = append(ms, types.Operators(t, op, unary)...)
		}
	}
	if len(ms) == 0 {
		return nil, false
	}
	vals := make([]argVal, len(xs))
	for i, x := range xs {
		vals[i] = argVal{x: x, t: ts[i]}
	}
	cands := c.candidates(ms)
	maps := make([]argMap, len(cands))
	mapped := make([]bool, len(cands))
	for i, cd := range cands {
		if len(cd.sig.Params) == len(xs) {
			maps[i], mapped[i] = argMap{slot: identity(len(xs))}, true
		}
	}
	best, nfits := choose(cands, maps, mapped, vals)
	switch {
	case best >= 0:
	case nfits == 0:
		return nil, false
	default:
		c.report("WB2124", span, "name", op, "count", strconv.Itoa(nfits))
		return nil, true
	}
	cd := cands[best]
	n := len(xs)
	res := &Call{Kind: CallMethod, Static: true, Proc: cd.proc, Member: cd.member, Result: cd.sig.Result,
		Args: xs, Defaults: make([]*types.ConstValue, n), ByRefOut: make([]bool, n)}
	for i, x := range xs {
		c.coerce(x, ts[i], cd.sig.Params[i].Type, ctxConvert)
	}
	return res, true
}

func identity(n int) []int {
	s := make([]int, n)
	for i := range s {
		s[i] = i
	}
	return s
}
