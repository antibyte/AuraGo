package sema

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/types"
	"strconv"
)

func init() {
	exprHandlers = append(exprHandlers, (*checker).addressExpr)
	wantHandlers = append(wantHandlers, (*checker).addressWant)
	stmtHandlers = append(stmtHandlers, (*checker).eventStmt)
}

// A delegate introduces a name for a structural signature. All type names have
// been registered before this pass, including the classes used by callbacks.
func (c *checker) resolveDelegates(body []ast.Stmt) {
	for _, s := range body {
		decl, ok := s.(*ast.TypeDecl)
		if !ok || decl.Delegate == nil {
			continue
		}
		sym := c.info.Defs[decl.Name]
		if sym == nil {
			continue
		}
		dst, ok := sym.Type.(*types.Signature)
		if !ok {
			continue
		}
		if sig, ok := c.funcType(decl.Delegate).(*types.Signature); ok {
			if cyclicSignature(sig, dst, map[types.Type]bool{}) {
				c.report("WB1031", decl.Name.S, "member", decl.Name.Name, "container", "a recursive delegate")
				continue
			}
			*dst = *sig
		}
	}
}

func cyclicSignature(t types.Type, dst *types.Signature, visited map[types.Type]bool) bool {
	if t == dst {
		return true
	}
	if visited[t] {
		return false
	}
	visited[t] = true
	switch t := t.(type) {
	case *types.Signature:
		for _, p := range t.Params {
			if cyclicSignature(p.Type, dst, visited) {
				return true
			}
		}
		return cyclicSignature(t.Result, dst, visited)
	case *types.ArrayType:
		return cyclicSignature(t.Elem, dst, visited)
	}
	return false
}

func (c *checker) eventList(tr *ast.TypeRef, t types.Type) bool {
	at, ok := t.(*types.ArrayType)
	if !ok {
		return false
	}
	sig, ok := at.Elem.(*types.Signature)
	if !ok || sig.Result == nil || sig.Result.Kind() != types.Void {
		c.report("WB1031", tr.S, "member", at.Elem.String(), "container", "an Event requiring a Sub delegate")
		return false
	}
	if c.eventArrays == nil {
		c.eventArrays = map[*types.ArrayType]bool{}
	}
	c.eventArrays[at] = true
	return true
}

func callbackName(x ast.Expr) *ast.Ident {
	switch n := x.(type) {
	case *ast.Ident:
		return n
	case *ast.SelectorExpr:
		return n.Sel
	}
	return nil
}

func (c *checker) eventStmt(node ast.Stmt) bool {
	s, ok := node.(*ast.EventStmt)
	if !ok {
		return false
	}
	name := callbackName(s.Target)
	if name == nil {
		c.report("WB1031", s.S, "member", "expression", "container", "an event reference")
		return true
	}
	previous := c.eventTarget
	c.eventTarget = s.Target
	t := c.expr(s.Target)
	c.eventTarget = previous
	at, ok := t.(*types.ArrayType)
	if !ok || !c.eventArrays[at] {
		if t != nil {
			c.report("WB1031", name.S, "member", name.Name, "container", "an event reference")
		}
		return true
	}
	sig := at.Elem.(*types.Signature)
	if s.Handler != nil {
		t := c.exprWant(s.Handler, sig)
		if t != nil {
			c.coerce(s.Handler, t, sig, ctxConvert)
		}
		return true
	}
	if mr := c.info.Members[s.Target]; mr != nil && mr.Member.Owner != c.owner {
		c.report("WB1031", name.S, "member", "RaiseEvent", "container", "a different class")
		return true
	}
	if call := c.bindCall(name, []candidate{{sig: sig}}, s.Args); call != nil {
		call.Kind, call.Recv = CallClosure, s.Target
		c.info.Calls[s] = call
	}
	return true
}

// CallbackSignature keeps Async Sub handlers compatible with their
// event. Direct calls still return the task for callers that await it.
func (p *Proc) CallbackSignature() *types.Signature {
	if p.Decl != nil && p.Decl.AsyncSub {
		sig := *p.Sig
		sig.Result = types.TVoid
		return &sig
	}
	return p.Sig
}

func (c *checker) addressExpr(e ast.Expr) (types.Type, bool) { return c.addressWant(e, nil) }

func (c *checker) addressWant(e ast.Expr, want types.Type) (types.Type, bool) {
	a, ok := e.(*ast.AddressExpr)
	if !ok {
		return nil, false
	}
	id := callbackName(a.Target)
	if id == nil {
		c.report("WB1031", e.Span(), "member", "expression", "container", "AddressOf")
		return nil, true
	}
	choices := c.addressChoices(a)
	if len(choices) == 0 {
		return nil, true
	}
	var match *Call
	count := 0
	for _, choice := range choices {
		if want == nil || types.Identical(choice.Proc.CallbackSignature(), want) {
			match = choice
			count++
		}
	}
	if count == 0 {
		c.report("WB2011", id.S, "name", id.Name, "args", want.String())
		return nil, true
	}
	if count > 1 {
		c.report("WB2124", id.S, "name", id.Name, "count", strconv.Itoa(count))
		return nil, true
	}
	if match.Member != nil {
		c.memberUses(id, match.Member)
	} else if match.Proc.Sym != nil {
		c.info.Uses[id] = match.Proc.Sym
		c.use(match.Proc.Sym)
	}
	c.info.Calls[a] = match
	return match.Proc.CallbackSignature(), true
}

// Probe overloads without committing the receiver or evaluating it twice.
func (c *checker) addressChoices(a *ast.AddressExpr) []*Call {
	if list, ok := c.addresses[a]; ok {
		return list
	}
	if c.addresses == nil {
		c.addresses = map[*ast.AddressExpr][]*Call{}
	}
	c.addresses[a] = nil
	id := callbackName(a.Target)
	if id == nil {
		return nil
	}
	c.useSuffix(id)
	var sym *Symbol
	var r recvInfo
	switch x := a.Target.(type) {
	case *ast.Ident:
		sym = c.lookupIdent(x)
		if sym != nil && sym.Kind == SymMember {
			r = recvInfo{t: c.owner, me: true}
		}
	case *ast.SelectorExpr:
		if v, handled := c.qualifiedSym(x); handled {
			sym = v
		} else {
			var ok bool
			r, ok = c.receiver(x.X)
			if !ok {
				return nil
			}
		}
	}
	var list []*Call
	accept := func(p *Proc) bool {
		if p == nil || p.Sig == nil {
			return false
		}
		for _, param := range p.Sig.Params {
			if param.ByRef || param.Optional || param.ParamArray {
				return false
			}
		}
		return true
	}
	switch {
	case r.t != nil:
		ms := c.lookupMembers(a.S, id, r)
		if len(ms) == 0 {
			return nil
		}
		for _, cd := range c.candidates(ms) {
			if cd.member.Kind != types.MemberMethod || !accept(cd.proc) {
				continue
			}
			call := &Call{Kind: CallMethod, Proc: cd.proc, Member: cd.member, Result: cd.sig.Result}
			receiverOf(call, cd.member, r)
			list = append(list, call)
		}
	case sym == nil:
		c.report("WB2001", id.S, "name", id.Name)
		return nil
	case sym.Kind == SymProc:
		procs := sym.Overloads
		if len(procs) == 0 {
			procs = []*Proc{sym.Proc}
		}
		for _, p := range procs {
			if accept(p) {
				list = append(list, &Call{Kind: CallUser, Proc: p, Result: p.Sig.Result})
			}
		}
	}
	if len(list) == 0 {
		c.report("WB2011", id.S, "name", id.Name, "args", "delegate signature")
	}
	c.addresses[a] = list
	return list
}
