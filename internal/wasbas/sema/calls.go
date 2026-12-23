package sema

import (
	"strconv"
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/builtins"
	"aurago/internal/wasbas/types"
)

func init() {
	exprHandlers = append(exprHandlers, (*checker).callHandler)
	stmtHandlers = append(stmtHandlers, (*checker).callStmtHandler)
	finishers = append(finishers, (*checker).aliasWarnings)
}

// callable reports a procedure or a builtin that is not a constant.
func callable(sym *Symbol) bool {
	if sym == nil {
		return false
	}
	if sym.Kind == SymProc {
		return true
	}
	return sym.Kind == SymBuiltin && sym.Const == nil
}

// callHandler claims call expressions (calls and array elements) and bare
// identifiers that denote a procedure or builtin function (paren-less calls;
// the current function's own name is its result variable instead). Member
// accesses, member names and TYPE constructor calls go to objectExpr first.
func (c *checker) callHandler(e ast.Expr) (types.Type, bool) {
	if t, ok := c.objectExpr(e); ok {
		return t, true
	}
	switch e := e.(type) {
	case *ast.CallExpr:
		return c.callExpr(e), true
	case *ast.Ident:
		sym := c.resultOf(c.lookupIdent(e))
		if !callable(sym) {
			return nil, false
		}
		c.useSuffix(e)
		c.info.Uses[e] = sym
		return c.call(e, e, sym, nil, true), true
	case *ast.SelectorExpr:
		sym, handled := c.qualifiedSym(e)
		if !handled {
			return nil, false
		}
		if sym == nil || !callable(sym) {
			return nil, sym == nil
		}
		return c.call(e, e.Sel, sym, nil, !c.stmtCalls[e]), true
	}
	return nil, false
}

func (c *checker) callStmtHandler(s ast.Stmt) bool {
	cs, ok := s.(*ast.CallStmt)
	if !ok {
		return false
	}
	c.callStmt(cs)
	return true
}

// callStmt checks "Name args" and "Call Name(args)". Functions may be called as
// statements; their result is discarded.
func (c *checker) callStmt(s *ast.CallStmt) {
	id := s.Name
	if id == nil {
		c.exprs(s.Args)
		return
	}
	if s.Qual != nil {
		if !c.objectCallStmt(s) {
			c.qualifiedCallStmt(s)
		}
		return
	}
	c.useSuffix(id)
	sym := c.lookupIdent(id)
	if sym == nil {
		c.report("WB2001", id.S, "name", id.Name)
		c.exprs(s.Args)
		return
	}
	c.info.Uses[id] = sym
	if c.closureStmt(s, sym) {
		return
	}
	if sym.Kind == SymMember {
		c.memberCallStmt(s)
		return
	}
	if sym.Kind != SymProc && sym.Kind != SymBuiltin {
		c.report("WB2004", id.S, "name", id.Name)
		c.exprs(s.Args)
		return
	}
	c.call(s, id, sym, s.Args, false)
}

func (c *checker) exprs(list []ast.Expr) {
	for _, x := range list {
		if na, ok := x.(*ast.NamedArg); ok {
			x = na.Value
		}
		if x != nil {
			c.expr(x)
		}
	}
}

// callExpr checks f(args): a call of a procedure or builtin, or an element of
// an array variable, array parameter or fixed array field.
func (c *checker) callExpr(e *ast.CallExpr) types.Type {
	id, isIdent := e.Fun.(*ast.Ident)
	if isIdent {
		if t, handled := c.qbCallExpr(e, id); handled {
			return t
		}
		sym := c.lookupIdent(id)
		if sym == nil {
			c.useSuffix(id)
			c.report("WB2001", id.S, "name", id.Name)
			c.exprs(e.Args)
			return nil
		}
		if callable(sym) {
			c.useSuffix(id)
			c.info.Uses[id] = sym
			return c.call(e, id, sym, e.Args, true)
		}
	}
	if sel, isSel := e.Fun.(*ast.SelectorExpr); isSel {
		if sym, handled := c.qualifiedSym(sel); handled {
			if sym == nil {
				c.exprs(e.Args)
				return nil
			}
			if callable(sym) {
				return c.call(e, sel.Sel, sym, e.Args, !c.stmtCalls[e])
			}
		}
	}
	ft := c.expr(e.Fun)
	if ft == nil {
		c.exprs(e.Args)
		return nil
	}
	at, ok := ft.(*types.ArrayType)
	if !ok {
		if t, handled := c.callValue(e, ft); handled {
			return t
		}
		c.report("WB2107", e.S, "name", exprName(e.Fun))
		c.exprs(e.Args)
		return nil
	}
	return c.index(e, at)
}

func exprName(e ast.Expr) string {
	switch e := e.(type) {
	case *ast.Ident:
		return e.Name
	case *ast.SelectorExpr:
		return e.Sel.Name
	case *ast.CallExpr:
		return exprName(e.Fun)
	}
	return "expression"
}

// index checks an array element access: one Integer subscript per dimension.
func (c *checker) index(e *ast.CallExpr, at *types.ArrayType) types.Type {
	ok := len(e.Args) == at.Rank
	for _, x := range e.Args {
		if x == nil {
			ok = false
			continue
		}
		if t := c.expr(x); t != nil {
			c.coerce(x, t, types.TInteger, ctxConvert)
		}
	}
	if !ok {
		c.report("WB2108", e.S, "name", exprName(e.Fun), "expected", strconv.Itoa(at.Rank), "got", strconv.Itoa(len(e.Args)))
		return nil
	}
	c.info.Indexes[e] = &IndexInfo{Array: at, Subscripts: e.Args}
	return at.Elem
}

// call binds a call of sym at node (a CallExpr, CallStmt or Ident). inExpr
// requires a value: calling a Sub there is WB2005.
func (c *checker) call(node ast.Node, name *ast.Ident, sym *Symbol, args []ast.Expr, inExpr bool) types.Type {
	var res *Call
	switch {
	case sym.Kind == SymProc:
		if c.qbAt(name.S) && (c.mediaProc(sym.Proc) || c.aiModuleProc(sym.Proc)) {
			c.report("WB4103", name.S, "feature", name.Name)
			c.exprs(args)
			return nil
		}
		if r, handled := c.aiUnderstand(name, sym, args); handled {
			res = r
		} else {
			res = c.procCall(name, sym, args)
		}
	case sym.Kind == SymBuiltin && (sym.Builtin.Kind == builtins.FuncKind || sym.Builtin.Kind == builtins.SubKind):
		res = c.builtinCall(name, sym.Builtin, args)
	case sym.Kind == SymBuiltin && c.qbSpecial(name, sym.Builtin):
		res = c.qbSpecialCall(name, sym.Builtin, args)
	default:
		c.report("WB2004", name.S, "name", name.Name)
		c.exprs(args)
		return nil
	}
	if res == nil {
		return nil
	}
	c.info.Calls[node] = res
	if inExpr && res.Result.Kind() == types.Void && node != c.voidCall {
		c.report("WB2005", name.S, "name", name.Name)
		return nil
	}
	return res.Result
}

func countArgs(args []ast.Expr) int {
	n := 0
	for _, x := range args {
		if x != nil {
			n++
		}
	}
	return n
}

func arityText(min, max int) string {
	if min == max {
		return strconv.Itoa(max)
	}
	return strconv.Itoa(min) + " to " + strconv.Itoa(max)
}

// userCall binds the arguments of a user procedure call; nil after an error.
func (c *checker) userCall(name *ast.Ident, p *Proc, args []ast.Expr) *Call {
	params := p.Sig.Params
	n := len(params)
	res := &Call{Kind: CallUser, Proc: p, Result: p.Sig.Result}
	res.Args = make([]ast.Expr, n)
	res.Defaults = make([]*types.ConstValue, n)
	res.ByRefOut = make([]bool, n)
	arityOK := len(args) <= n
	required := 0
	for i, prm := range params {
		if !prm.Optional {
			required++
			if i >= len(args) || args[i] == nil {
				arityOK = false
			}
		}
	}
	if !arityOK {
		c.report("WB2010", name.S, "name", name.Name, "expected", arityText(required, n), "got", strconv.Itoa(countArgs(args)))
	}
	ok := arityOK
	var seen []*Symbol
	for i, x := range args {
		if x == nil {
			continue
		}
		if i >= n || !arityOK {
			c.expr(x)
			continue
		}
		res.Args[i] = x
		if !c.bindArg(res, i, params[i], x, p, &seen) {
			ok = false
		}
	}
	if !ok {
		return nil
	}
	for i, prm := range params {
		if res.Args[i] == nil {
			res.Defaults[i] = prm.Default
		}
	}
	return res
}

// bindArg checks one argument against its parameter (P0-9, P0-10, D4).
func (c *checker) bindArg(res *Call, i int, prm *types.Param, x ast.Expr, p *Proc, seen *[]*Symbol) bool {
	return c.bindTyped(res, i, prm, x, c.expr(x), p, seen)
}

// bindTyped checks argument x of natural type t (nil after an error) against
// its parameter. p is the callee for WB3204; it is nil for members without a
// body of their own.
func (c *checker) bindTyped(res *Call, i int, prm *types.Param, x ast.Expr, t types.Type, p *Proc, seen *[]*Symbol) bool {
	if t == nil || bad(prm.Type) {
		return false
	}
	if prm.Array {
		if !types.Identical(t, prm.Type) {
			c.report("WB2101", x.Span(), "from", t.String(), "to", prm.Type.String())
			return false
		}
		if root := c.lvalueRoot(x); root != nil {
			root.Written = true
		}
		return true
	}
	if prm.ByRef {
		if root := c.lvalueRoot(x); root != nil {
			if !types.Identical(t, prm.Type) {
				c.report("WB2015", x.Span(), "param", prm.Name, "to", prm.Type.String(), "from", t.String())
				return false
			}
			root.Written = true
			if prm.Type.Kind() != types.Struct {
				res.ByRefOut[i] = true
				if p != nil {
					c.noteByRef(root, x, p, seen)
				}
			}
			return true
		}
	}
	return c.coerce(x, t, prm.Type, ctxConvert)
}

// lvalueRoot returns the variable at the root of an lvalue (a variable,
// parameter or result variable, an array element or a field of one), or nil if
// the checked expression e is not an lvalue. Parentheses make a value.
func (c *checker) lvalueRoot(e ast.Expr) *Symbol {
	if root, ok := c.memberRoot(e); ok {
		return root
	}
	switch e := e.(type) {
	case *ast.Ident:
		sym := c.info.Uses[e]
		if sym != nil && (sym.Kind == SymVar || sym.Kind == SymParam || sym.Kind == SymResult) {
			return sym
		}
	case *ast.SelectorExpr:
		if c.info.Fields[e] != nil {
			return c.lvalueRoot(e.X)
		}
		if sym := c.info.Qualified[e]; sym != nil && (sym.Kind == SymVar || sym.Kind == SymParam || sym.Kind == SymResult) {
			return sym
		}
	case *ast.CallExpr:
		if c.info.Indexes[e] != nil {
			return c.lvalueRoot(e.Fun)
		}
	}
	return nil
}

// noteByRef records WB3204 candidates. A plain variable passed ByRef twice in
// one call warns at once. A global is kept for the finisher, which checks
// whether the callee references it.
func (c *checker) noteByRef(root *Symbol, x ast.Expr, p *Proc, seen *[]*Symbol) {
	if _, plain := x.(*ast.Ident); plain {
		for _, s := range *seen {
			if s == root {
				c.report("WB3204", x.Span(), "name", root.Name, "proc", p.Name)
			}
		}
		*seen = append(*seen, root)
	}
	if root.Storage == StorageGlobal {
		c.byRefArgs = append(c.byRefArgs, byRefArg{sym: root, proc: p, span: x.Span()})
	}
}

func (c *checker) aliasWarnings() {
	for _, a := range c.byRefArgs {
		if c.globalUses[a.proc][a.sym] {
			c.report("WB3204", a.span, "name", a.sym.Name, "proc", a.proc.Name)
		}
	}
}

type overloadStatus uint8

const (
	overloadOK overloadStatus = iota
	overloadArity
	overloadNone
	overloadAmbiguous
)

// builtinCall resolves a builtin overload and converts the arguments to it. In
// a QB file it resolves against the QB list with implicit narrowing
// (qb_calls.go), and a BindPrelude overload becomes a prelude call.
func (c *checker) builtinCall(name *ast.Ident, b *builtins.Builtin, args []ast.Expr) *Call {
	if c.qbAt(name.S) && (builtins.IsDevice(b) || builtins.IsAI(b) || builtins.IsSpeech(b)) {
		c.report("WB4103", name.S, "feature", name.Name)
		c.exprs(args)
		return nil
	}
	if c.namedBuiltinArgs(name, args) {
		return nil
	}
	argTypes := make([]types.Type, len(args))
	ok := true
	for i, x := range args {
		if x == nil {
			continue
		}
		if argTypes[i] = c.expr(x); argTypes[i] == nil {
			ok = false
		}
	}
	if !ok {
		return nil
	}
	c.enumArgs(b, args, argTypes)
	list := c.qbOverloads(name, b)
	o, status := c.qbResolve(name, list, args, argTypes)
	switch status {
	case overloadArity:
		c.report("WB2010", name.S, "name", name.Name, "expected", builtinArity(list), "got", strconv.Itoa(countArgs(args)))
		return nil
	case overloadNone:
		c.report("WB2011", name.S, "name", name.Name, "args", typeList(args, argTypes))
		return nil
	case overloadAmbiguous:
		c.internal(name.S, "ambiguous overload of "+b.Name)
		return nil
	}
	c.g3dArgs(b, args)
	res := &Call{Kind: CallBuiltin, Builtin: b, Overload: o, Result: o.Result}
	if o.Target == "copyarray" {
		res.Result = argTypes[0]
	}
	res.Args = make([]ast.Expr, len(o.Params))
	res.Defaults = make([]*types.ConstValue, len(o.Params))
	for i, prm := range o.Params {
		var x ast.Expr
		if i < len(args) {
			x = args[i]
		}
		if x == nil {
			res.Defaults[i] = prm.Default
			continue
		}
		res.Args[i] = x
		if !prm.AnyArray {
			c.coerce(x, argTypes[i], prm.Type, ctxConvert)
		}
	}
	return c.preludeCall(name, res)
}

// resolveOverload applies P0-40: a unique exact match, else the most specific
// candidate applicable by widening.
func resolveOverload(b *builtins.Builtin, args []ast.Expr, ts []types.Type) (*builtins.Overload, overloadStatus) {
	var exact, fits []*builtins.Overload
	arity := false
	for i := range b.Overloads {
		o := &b.Overloads[i]
		if !arityFits(o.Params, args) {
			continue
		}
		arity = true
		isExact, widens := matchOverload(o, args, ts)
		if isExact {
			exact = append(exact, o)
		}
		if widens {
			fits = append(fits, o)
		}
	}
	switch {
	case !arity:
		return nil, overloadArity
	case len(exact) == 1:
		return exact[0], overloadOK
	case len(exact) > 1:
		return nil, overloadAmbiguous
	case len(fits) == 0:
		return nil, overloadNone
	}
	if best := mostSpecific(fits, args); best != nil {
		return best, overloadOK
	}
	return nil, overloadAmbiguous
}

func arityFits(params []builtins.Param, args []ast.Expr) bool {
	if len(args) > len(params) {
		return false
	}
	for i, p := range params {
		given := i < len(args) && args[i] != nil
		if !given && !p.Optional {
			return false
		}
	}
	return true
}

func matchOverload(o *builtins.Overload, args []ast.Expr, ts []types.Type) (exact, widens bool) {
	exact, widens = true, true
	for i, x := range args {
		if x == nil {
			continue
		}
		p := o.Params[i]
		if p.AnyArray {
			if _, isArray := ts[i].(*types.ArrayType); !isArray {
				return false, false
			}
			continue
		}
		if !types.Identical(ts[i], p.Type) {
			exact = false
		}
		if !types.Widens(ts[i], p.Type) {
			widens = false
		}
	}
	return exact, widens
}

// mostSpecific returns the candidate whose given parameter types all widen to
// those of every other candidate, or nil if there is no unique one.
func mostSpecific(fits []*builtins.Overload, args []ast.Expr) *builtins.Overload {
	var best *builtins.Overload
	for _, a := range fits {
		isBest := true
		for _, b := range fits {
			if a != b && !moreSpecific(a, b, args) {
				isBest = false
				break
			}
		}
		if isBest {
			if best != nil {
				return nil
			}
			best = a
		}
	}
	return best
}

func moreSpecific(a, b *builtins.Overload, args []ast.Expr) bool {
	for i, x := range args {
		if x == nil || a.Params[i].AnyArray {
			continue
		}
		if !types.NarrowerOrEqual(a.Params[i].Type, b.Params[i].Type) {
			return false
		}
	}
	return true
}

func builtinArity(b *builtins.Builtin) string {
	min, max := -1, 0
	for _, o := range b.Overloads {
		required := 0
		for _, p := range o.Params {
			if !p.Optional {
				required++
			}
		}
		if min < 0 || required < min {
			min = required
		}
		if len(o.Params) > max {
			max = len(o.Params)
		}
	}
	return arityText(min, max)
}

func typeList(args []ast.Expr, ts []types.Type) string {
	parts := make([]string, len(args))
	for i, x := range args {
		if x != nil && ts[i] != nil {
			parts[i] = ts[i].String()
		}
	}
	return strings.Join(parts, ", ")
}
