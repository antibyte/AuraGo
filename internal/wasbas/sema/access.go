package sema

import (
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/source"
	"aurago/internal/wasbas/types"
)

// recvInfo describes the receiver of a member access. x is the receiver
// expression (nil for the implicit Me and for type names) and t its type.
// static marks a type-name receiver, base MyBase and me the current Me,
// written or implicit.
type recvInfo struct {
	x      ast.Expr
	t      types.Type
	static bool
	base   bool
	me     bool
}

// receiver checks the X of "X.Name" (Part 0 section 4.3). MyBase needs an
// instance member of a class that has a base class (else WB2209). A name that
// is no value here but a class, interface, enum or TYPE is a type-name
// receiver for Shared members, constants and enum members.
func (c *checker) receiver(x ast.Expr) (recvInfo, bool) {
	switch x := x.(type) {
	case *ast.MyBaseExpr:
		ct := classOf(c.owner)
		if c.proc == nil || c.proc.Me == nil || ct == nil || ct.Base == nil {
			c.report("WB2209", x.S, "name", "MyBase")
			return recvInfo{}, false
		}
		c.record(x, ct.Base)
		return recvInfo{x: x, t: ct.Base, base: true}, true
	case *ast.MeExpr:
		t := c.expr(x)
		return recvInfo{x: x, t: t, me: true}, t != nil
	case *ast.Ident:
		if !c.userValue(x.Name) {
			if sym := c.typeNamed(x); sym != nil {
				c.typeSuffix(x)
				c.info.Uses[x] = sym
				return recvInfo{t: sym.Type, static: true}, sym.Type != nil
			}
		}
	case *ast.SelectorExpr:
		if sym := c.qualifiedTypeNamed(x); sym != nil {
			c.typeSuffix(x.Sel)
			if id, ok := x.X.(*ast.Ident); ok {
				c.typeSuffix(id)
			}
			c.info.Uses[x.Sel] = sym
			return recvInfo{t: sym.Type, static: true}, sym.Type != nil
		}
	}
	t := c.expr(x)
	return recvInfo{x: x, t: t}, t != nil
}

// selectorUse checks "X.Name" and, with call, "X.Name(args)". inExpr requires
// a value: a Sub there is WB2005.
func (c *checker) selectorUse(sel *ast.SelectorExpr, call *ast.CallExpr, inExpr bool) types.Type {
	r, ok := c.receiver(sel.X)
	if !ok {
		if call != nil {
			c.exprs(call.Args)
		}
		return nil
	}
	if sel.Await {
		var valid bool
		if ct, ok := r.t.(*types.ClassType); ok {
			ci := c.prog.ClassInfo[ct]
			if in := c.instClass[ci]; in != nil {
				valid = in.tmpl == c.threadTemplate() || ci.Module.isPrelude() && ci.Module.Name == "tasks"
			}
			if ci != nil && ci.Module.isPrelude() && ci.Module.Name == "ai" && strings.HasPrefix(ct.Name, "Job") {
				valid = true
			}
		}
		if !valid {
			c.report("WB1031", sel.Sel.S, "member", "Await", "container", "an expression without a Task or Job result")
			return nil
		}
	}
	if at, isArray := r.t.(*types.ArrayType); isArray && strings.EqualFold(sel.Sel.Name, "Length") && call == nil {
		if c.info.ArrayLengths == nil {
			c.info.ArrayLengths = make(map[*ast.SelectorExpr]*types.ArrayType)
		}
		c.info.ArrayLengths[sel] = at
		return types.TInteger
	}
	return c.memberUse(sel, sel.Sel, r, call, inExpr)
}

// memberIdent checks a bare member name inside a class or TYPE member; the
// receiver is the implicit Me (no instance is needed for Shared members).
func (c *checker) memberIdent(id *ast.Ident, call *ast.CallExpr, inExpr bool) types.Type {
	c.useSuffix(id)
	return c.memberUse(id, id, recvInfo{t: c.owner, me: true}, call, inExpr)
}

// isMemberName reports whether id resolves to a member of the current class
// or TYPE (inside a Function or Get accessor its own name is its result
// variable instead).
func (c *checker) isMemberName(id *ast.Ident) bool {
	sym := c.resultOf(c.lookupIdent(id))
	return sym != nil && sym.Kind == SymMember
}

// memberUse resolves the member sel of receiver r. x is the member expression
// (the SelectorExpr or the bare Ident) and call the CallExpr around it, if
// any. A TYPE field reached through a value keeps the P1 Info.Fields record;
// methods and full properties become Calls and Props; fields, auto-properties
// and constants become a MemberRef.
func (c *checker) memberUse(x ast.Expr, sel *ast.Ident, r recvInfo, call *ast.CallExpr, inExpr bool) types.Type {
	if sel.Suffix != 0 && !c.qbAt(sel.S) {
		c.suffixError(sel, "WB4001")
	}
	if se, isSel := x.(*ast.SelectorExpr); isSel && !r.static {
		if st, ok := r.t.(*types.StructType); ok {
			if f := st.Field(sel.Name); f != nil {
				c.info.Fields[se] = f
				return c.withArgs(x, f.Type, call)
			}
		}
	}
	ms := c.lookupMembers(x.Span(), sel, r)
	if ms == nil {
		if call != nil {
			c.exprs(call.Args)
		}
		return nil
	}
	m := ms[0]
	switch {
	case m.Kind == types.MemberMethod:
		return c.methodUse(x, sel, r, ms, call, inExpr)
	case m.Kind == types.MemberProperty && (!m.Auto || m.Virtual):
		return c.propUse(x, sel, r, m, call)
	case m.Kind == types.MemberConst:
		if et, ok := m.Owner.(*types.EnumType); ok {
			c.ensureEnum(et)
		}
		if m.Const == nil {
			if call != nil {
				c.exprs(call.Args)
			}
			return nil
		}
		c.info.Consts[x] = *m.Const
	}
	sym := c.memberSym(m)
	ref := &MemberRef{Member: m, Field: m.Field, Sym: sym, Me: (r.me || r.base) && !m.Shared}
	if m.Kind != types.MemberConst {
		ref.Recv = recvExpr(r)
	}
	c.info.Members[x] = ref
	c.memberUses(sel, m)
	if sym != nil {
		c.use(sym)
		c.noteGlobalUse(sym)
	}
	return c.withArgs(x, m.Type, call)
}

// methodUse binds a method call. The Calls key is the CallExpr, or x for a
// call without parentheses.
func (c *checker) methodUse(x ast.Expr, sel *ast.Ident, r recvInfo, ms []*types.Member, call *ast.CallExpr, inExpr bool) types.Type {
	var args []ast.Expr
	node := ast.Node(x)
	if call != nil {
		args, node = call.Args, call
	}
	res := c.methodCall(sel, ms, args)
	if res == nil {
		return nil
	}
	if c.abstractBase(sel, res.Member, r) {
		return nil
	}
	receiverOf(res, res.Member, r)
	c.memberUses(sel, res.Member)
	c.info.Calls[node] = res
	if inExpr && res.Result.Kind() == types.Void {
		c.report("WB2005", sel.S, "name", sel.Name)
		return nil
	}
	return res.Result
}

// propUse binds the Get accessor of a full property. A property with
// parameters takes the call's arguments as its index (the Props key is then
// the CallExpr); otherwise the arguments apply to the value it returns.
func (c *checker) propUse(x ast.Expr, sel *ast.Ident, r recvInfo, m *types.Member, call *ast.CallExpr) types.Type {
	indexed := call != nil && m.Sig != nil && len(m.Sig.Params) > 0
	var args []ast.Expr
	key := x
	if indexed {
		args, key = call.Args, call
	}
	res := c.propGet(sel, m, args)
	if res == nil {
		if call != nil && !indexed {
			c.exprs(call.Args)
		}
		return nil
	}
	if c.abstractBase(sel, m, r) {
		return nil
	}
	receiverOf(res, m, r)
	c.memberUses(sel, m)
	c.info.Props[key] = &PropRef{Member: m, Get: res}
	if indexed {
		return m.Type
	}
	return c.withArgs(x, m.Type, call)
}

// withArgs applies the arguments of call, if any, to the value x of type t.
func (c *checker) withArgs(x ast.Expr, t types.Type, call *ast.CallExpr) types.Type {
	if call == nil {
		return t
	}
	if c.record(x, t) == nil {
		c.exprs(call.Args)
		return nil
	}
	return c.applyArgs(call, t)
}

// lookupMembers finds the members called sel in r.t and keeps the accessible
// ones. It returns nil after one of these diagnostics:
//   - WB2111 at at: the type has no members;
//   - WB2110: a TYPE without that member;
//   - WB2122: a class, interface or enum without that member;
//   - WB2123: no accessible member of that name;
//   - WB2209: an instance member without an instance (reached through a type
//     name or from a Shared context).
func (c *checker) lookupMembers(at source.Span, sel *ast.Ident, r recvInfo) []*types.Member {
	var ms []*types.Member
	switch t := r.t.(type) {
	case *types.StructType:
		if ms = t.Lookup(sel.Name); len(ms) == 0 {
			c.report("WB2110", sel.S, "type", t.Name, "field", sel.Name)
			return nil
		}
	case *types.ClassType, *types.InterfaceType, *types.EnumType:
		if ms = memberList(t, sel.Name); len(ms) == 0 {
			c.report("WB2122", sel.S, "type", t.String(), "name", sel.Name)
			return nil
		}
	default:
		c.report("WB2111", at, "type", r.t.String())
		return nil
	}
	var vis []*types.Member
	for _, m := range ms {
		if c.accessible(m) {
			vis = append(vis, m)
		}
	}
	if len(vis) == 0 {
		c.report("WB2123", sel.S, "name", sel.Name, "access", ms[0].Access.String(), "type", ms[0].Owner.String())
		return nil
	}
	if !vis[0].Shared && (r.static || (r.me && (c.proc == nil || c.proc.Me == nil))) {
		c.report("WB2209", sel.S, "name", sel.Name)
		return nil
	}
	return vis
}

// accessible applies the access rules. A Private member is visible inside its
// own class or TYPE; a Protected member is also visible in derived classes.
func (c *checker) accessible(m *types.Member) bool {
	switch m.Access {
	case types.AccessPrivate:
		return c.owner != nil && c.owner == m.Owner
	case types.AccessProtected:
		ct, oc := classOf(c.owner), classOf(m.Owner)
		return ct != nil && oc != nil && (ct == oc || ct.DerivesFrom(oc))
	}
	return true
}

// abstractBase reports WB2221 when MyBase reaches the MustOverride member m,
// which has no body to call.
func (c *checker) abstractBase(sel *ast.Ident, m *types.Member, r recvInfo) bool {
	if !r.base || !m.Abstract {
		return false
	}
	c.report("WB2221", sel.S, "name", sel.Name)
	return true
}

// receiverOf fills the receiver fields of a member call (see Call).
func receiverOf(res *Call, m *types.Member, r recvInfo) {
	res.Static = m.Shared
	res.Base = r.base
	res.Virtual = m.Virtual && !r.base
	res.ImplicitMe = (r.me || r.base) && !m.Shared
	res.Recv = recvExpr(r)
}

func recvExpr(r recvInfo) ast.Expr {
	if r.static || r.base || r.me {
		return nil
	}
	return r.x
}

func (c *checker) memberSym(m *types.Member) *Symbol {
	if info := c.prog.Members[m]; info != nil {
		return info.Sym
	}
	return nil
}

// memberUses records the member symbol for sel when it has a declaration.
func (c *checker) memberUses(sel *ast.Ident, m *types.Member) {
	if sym := c.memberSym(m); sym != nil && sym.Decl != (source.Span{}) {
		c.info.Uses[sel] = sym
	}
}

// userValue reports whether name denotes a value or procedure here: a visible
// declaration, an import or a member of the current class or TYPE (builtins
// do not count).
func (c *checker) userValue(name string) bool {
	return c.userVisible(name) || (c.owner != nil && len(memberList(c.owner, name)) > 0)
}

// typeNamed resolves id as a type name without diagnostics (except WB2119).
func (c *checker) typeNamed(id *ast.Ident) *Symbol {
	sym, _ := c.moduleType(&ast.TypeRef{Name: id})
	return sym
}

// moduleQualified reports whether id is a module qualifier here.
func (c *checker) moduleQualified(id *ast.Ident) bool {
	return id != nil && len(c.modulesNamed(id.Name)) > 0 && !c.qualifierShadowed(id.Name)
}

func (c *checker) qualifierShadowed(name string) bool {
	first, _, _ := strings.Cut(name, ".")
	return c.userVisible(first)
}

// qualifiedTypeNamed resolves "Mod.T" as a type of a directly imported module
// (WB2121 when it is Private); nil when sel is not such a name.
func (c *checker) qualifiedTypeNamed(sel *ast.SelectorExpr) *Symbol {
	id := c.qualifierExpr(sel.X)
	if !c.moduleQualified(id) {
		return nil
	}
	mods := c.modulesNamed(id.Name)
	if len(mods) != 1 || mods[0].types[fold(sel.Sel.Name)] == nil {
		return nil
	}
	sym, _ := c.moduleType(&ast.TypeRef{Qual: id, Name: sel.Sel})
	return sym
}

func isStruct(t types.Type) bool {
	_, ok := t.(*types.StructType)
	return ok
}

// inCtorOf reports whether the current procedure is a constructor or the
// field initializer of owner, where ReadOnly members may be written.
func (c *checker) inCtorOf(owner types.Type) bool {
	p := c.proc
	return p != nil && owner != nil && (p.Role == RoleCtor || p.Role == RoleInit) && p.Owner == owner
}

// memberTarget finishes an assignment target that is a member access; t is
// its type as read. handled is false for other targets.
//   - A property needs Set (else WB2003) and gets its Set call. The Get call
//     stays only for a compound assignment.
//   - WB2003: constants, method calls, and ReadOnly members outside a
//     constructor of their owner.
//   - WB4001: a fixed-size array field.
func (c *checker) memberTarget(e ast.Expr, t types.Type) (types.Type, *Symbol, bool) {
	if pr := c.info.Props[e]; pr != nil {
		if !pr.Member.HasSet {
			c.report("WB2003", nameSpan(e), "name", pr.Member.Name)
			return nil, nil, true
		}
		pr.Set = c.setterCall(pr)
		if !c.compound {
			pr.Get = nil
		}
		return t, nil, true
	}
	if mr := c.info.Members[e]; mr != nil {
		m := mr.Member
		switch {
		case m.Kind == types.MemberConst, m.ReadOnly && !c.inCtorOf(m.Owner):
			c.report("WB2003", nameSpan(e), "name", m.Name)
			return nil, nil, true
		case m.Field != nil && len(m.Field.Dims) > 0:
			c.report("WB4001", nameSpan(e), "feature", "Array assignment")
			return nil, nil, true
		}
		root, _ := c.memberRoot(e)
		if root == nil {
			return nil, nil, false
		}
		root.Written = true
		return t, root, true
	}
	if se, ok := e.(*ast.SelectorExpr); ok {
		if f := c.info.Fields[se]; f != nil && len(f.Dims) > 0 {
			c.report("WB4001", se.Sel.S, "feature", "Fixed array field assignment")
			return nil, nil, true
		}
		if f := c.info.Fields[se]; f != nil && f.ReadOnly && !c.inCtorOf(c.info.Types[se.X]) {
			c.report("WB2003", se.Sel.S, "name", f.Name)
			return nil, nil, true
		}
	}
	if call := c.info.Calls[e]; call != nil && call.Kind == CallMethod {
		c.report("WB2003", nameSpan(e), "name", exprName(e))
		return nil, nil, true
	}
	return nil, nil, false
}

// memberRoot is lvalueRoot for member accesses. handled is true for Me and for
// any expression with a MemberRef or PropRef.
//   - A Shared member or a class field or auto-property is rooted at its member
//     symbol.
//   - A TYPE member is rooted at its receiver.
//   - Constants, properties and ReadOnly members outside a constructor have no
//     root (a value).
func (c *checker) memberRoot(e ast.Expr) (*Symbol, bool) {
	if _, isMe := e.(*ast.MeExpr); isMe {
		if c.proc == nil {
			return nil, true
		}
		return c.proc.Me, true
	}
	if c.info.Props[e] != nil {
		return nil, true
	}
	mr := c.info.Members[e]
	if mr == nil {
		return nil, false
	}
	m := mr.Member
	switch {
	case m.Kind == types.MemberConst, m.ReadOnly && !c.inCtorOf(m.Owner):
		return nil, true
	case m.Shared || !isStruct(m.Owner):
		return mr.Sym, true
	case mr.Me && c.proc != nil:
		return c.proc.Me, true
	case mr.Recv != nil:
		return c.lvalueRoot(mr.Recv), true
	}
	return nil, true
}

// refCoerce handles conversions that involve a class, an interface or Nothing
// (P4a-6): widening (Nothing to any type, a class to its base class or to an
// interface it implements) is implicit and recorded; anything else is a
// mismatch. handled is false when neither type is a reference type.
func (c *checker) refCoerce(e ast.Expr, from, to types.Type, ctx convCtx) (ok, handled bool) {
	if !types.IsRef(from) && !types.IsRef(to) {
		return false, false
	}
	if types.Widens(from, to) {
		c.info.Convert[e] = to
		return true, true
	}
	c.mismatch(e.Span(), from, to, ctx)
	return false, true
}

// nameSpan is the span of the name a member expression ends in.
func nameSpan(e ast.Expr) source.Span {
	switch e := e.(type) {
	case *ast.SelectorExpr:
		return e.Sel.S
	case *ast.CallExpr:
		return nameSpan(e.Fun)
	}
	return e.Span()
}
