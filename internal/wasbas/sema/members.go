package sema

import (
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/source"
	"aurago/internal/wasbas/types"
)

// memberScope is the class, interface or TYPE whose members are declared.
type memberScope struct {
	owner      types.Type
	ownerSym   *Symbol
	span       source.Span // the declaration: the Scope of its member symbols
	names      map[string]types.MemberKind
	list       *[]*types.Member
	ci         *ClassInfo // classes only
	hasDefault bool
}

func newMemberScope(owner types.Type, ownerSym *Symbol, span source.Span, list *[]*types.Member, ci *ClassInfo) *memberScope {
	return &memberScope{owner: owner, ownerSym: ownerSym, span: span, names: map[string]types.MemberKind{}, list: list, ci: ci}
}

// declareMembers declares the members of every interface, TYPE and class, in
// that order, then those of the generic instances requested so far (Part C),
// then finishes the classes base first (Part B contract C5). Instances
// requested later are declared and finished when they are requested.
func (c *checker) declareMembers() {
	for _, id := range c.ifaceList {
		c.enter(id.mod)
		c.declareMemberList(newMemberScope(id.it, id.sym, id.decl.S, &id.it.Members, nil), id.decl.Members)
	}
	for _, td := range c.typeDecls {
		if td.mod != nil {
			c.enter(td.mod)
		}
		ms := newMemberScope(td.st, c.info.Defs[td.decl.Name], td.decl.S, &td.st.Members, nil)
		c.typeFieldMembers(ms, td.st)
		c.declareMemberList(ms, td.decl.Members)
	}
	for _, ci := range c.classList {
		if c.instClass[ci] != nil {
			continue
		}
		c.enter(ci.Module)
		ms := newMemberScope(ci.Type, ci.Sym, ci.Decl.S, &ci.Type.Members, ci)
		c.declareMemberList(ms, ci.Decl.Members)
		c.implicitCtor(ms)
		c.initProc(ci)
	}
	c.drainInstances()
	for _, ci := range c.classList {
		c.finishClass(ci)
	}
	c.membersReady = true
}

// declareMemberList declares the members of one declaration with c.owner set,
// so that constants, bounds and defaults can use earlier members.
func (c *checker) declareMemberList(ms *memberScope, list []ast.Stmt) {
	c.owner = ms.owner
	for _, s := range list {
		switch d := s.(type) {
		case *ast.FieldDecl:
			c.fieldMember(ms, d)
		case *ast.PropertyDecl:
			c.propertyMember(ms, d)
		case *ast.ProcDecl:
			c.procMember(ms, d)
		case *ast.ConstStmt:
			c.constMembers(ms, d)
		}
	}
	c.owner = nil
}

// typeFieldMembers wraps the TYPE fields as the first members. Their symbols
// have no Decl: the index lists TYPE fields through StructType.Fields.
func (c *checker) typeFieldMembers(ms *memberScope, st *types.StructType) {
	for _, f := range st.Fields {
		m := &types.Member{Kind: types.MemberField, Name: f.Name, Owner: st, Access: types.AccessPublic, ReadOnly: f.ReadOnly,
			Type: f.Type, Field: f, Decl: f.Decl}
		ms.names[fold(f.Name)] = types.MemberField
		st.Members = append(st.Members, m)
		c.memberSymbol(m, nil, ms.ownerSym, ms.span)
	}
}

// memberAccess resolves the declared access (P4a-23): class fields default to
// Private and every other member to Public; TYPE members are always Public
// (WB2214 for Private and Protected).
func (c *checker) memberAccess(ms *memberScope, mods ast.Mods, id *ast.Ident, field bool) types.Access {
	switch mods.Access {
	case ast.AccessPublic:
		return types.AccessPublic
	case ast.AccessPrivate, ast.AccessProtected:
		if _, isType := ms.owner.(*types.StructType); isType {
			c.report("WB2214", id.S, "modifier", mods.Access.Title(), "what", "a TYPE member")
			return types.AccessPublic
		}
		if mods.Access == ast.AccessPrivate {
			return types.AccessPrivate
		}
		return types.AccessProtected
	}
	if field && isClass(ms.owner) {
		return types.AccessPrivate
	}
	return types.AccessPublic
}

// newMember makes the member declared at id with the (checked) modifiers.
// Interface members are always Abstract and Virtual.
func (c *checker) newMember(ms *memberScope, kind types.MemberKind, id *ast.Ident, mods ast.Mods, abstract, field bool) *types.Member {
	c.declSuffix(id)
	iface := isIface(ms.owner)
	return &types.Member{
		Kind:      kind,
		Name:      id.Name,
		Owner:     ms.owner,
		Access:    c.memberAccess(ms, mods, id, field),
		Shared:    mods.Shared,
		ReadOnly:  mods.ReadOnly,
		Virtual:   mods.Overridable || mods.Overrides || mods.MustOverride || iface,
		Overrides: mods.Overrides,
		Abstract:  abstract || iface,
		Default:   mods.Default,
		Decl:      id.S,
	}
}

// addMember appends m to the owner's members. Only methods may share a name
// (overloads); any other clash is WB2002. Constructors and operators have no
// member name. It reports false when m was not added.
func (c *checker) addMember(ms *memberScope, m *types.Member, id *ast.Ident) bool {
	if m.Kind != types.MemberCtor && m.Kind != types.MemberOperator {
		key := fold(m.Name)
		if k, ok := ms.names[key]; ok && (k != m.Kind || m.Kind != types.MemberMethod) {
			c.report("WB2002", id.S, "name", id.Name)
			return false
		}
		ms.names[key] = m.Kind
	}
	if !c.overload(ms, m, id) {
		return false
	}
	*ms.list = append(*ms.list, m)
	return true
}

// overload numbers the methods, constructors and operators of one owner that
// share an IR name, and reports the same parameter types twice (WB2125).
func (c *checker) overload(ms *memberScope, m *types.Member, id *ast.Ident) bool {
	if m.Kind != types.MemberMethod && m.Kind != types.MemberCtor && m.Kind != types.MemberOperator {
		return true
	}
	n := 0
	for _, o := range *ms.list {
		if o.Kind != m.Kind || !strings.EqualFold(o.LocalName(false), m.LocalName(false)) {
			continue
		}
		if types.SameParams(o.Sig, m.Sig) {
			c.report("WB2125", id.S, "name", id.Name)
			return false
		}
		if o.Overload == 0 {
			o.Overload = 1
		}
		n++
	}
	if n > 0 {
		m.Overload = n + 1
	}
	return true
}

// memberSymbol creates the SymMember symbol of m, declared at id (nil for an
// implicit member or a TYPE field), and links it in Program.Members.
func (c *checker) memberSymbol(m *types.Member, id *ast.Ident, owner *Symbol, scope source.Span) *Symbol {
	sym := c.newSymbol(SymMember, m.Name, m.Type)
	sym.Member = m
	sym.Owner = owner
	sym.Const = m.Const
	sym.Scope = scope
	if owner != nil {
		sym.Public = owner.Public
	}
	if id != nil {
		sym.Decl = id.S
		c.info.Defs[id] = sym
	}
	c.prog.Members[m] = &MemberInfo{Sym: sym}
	return sym
}

// memberProc creates the Proc of a method, constructor, operator or accessor
// declared by d: the implicit Me (unless Shared), then the signature with its
// parameter symbols and result variable.
func (c *checker) memberProc(ms *memberScope, d *ast.ProcDecl, m *types.Member, role ProcRole) *Proc {
	p := &Proc{Decl: d, Name: d.Name.Name, Body: d.Body, Labels: map[string]*ast.LabelStmt{}, Module: c.cur,
		Role: role, Owner: ms.owner, Member: m, Sym: c.prog.Members[m].Sym}
	if !m.Shared {
		c.newMe(p)
	}
	p.Sig = c.signature(p)
	return p
}

// newMe gives an instance member procedure its implicit first parameter Me.
func (c *checker) newMe(p *Proc) {
	me := c.newSymbol(SymParam, "Me", p.Owner)
	me.Storage = StorageParam
	me.ParamIndex = -1
	me.Proc = p
	p.Me = me
}

// finishProcMember completes a method, constructor or operator from its Proc
// and adds it; a member with a body joins Program.Procs.
func (c *checker) finishProcMember(ms *memberScope, m *types.Member, p *Proc, id *ast.Ident) {
	m.Sig, m.Type = p.Sig, p.Sig.Result
	info := c.prog.Members[m]
	info.Sym.Type = p.Sig
	info.Sym.Proc = p
	info.Proc = p
	if c.addMember(ms, m, id) && !m.Abstract {
		c.prog.Procs = append(c.prog.Procs, p)
	}
}

// procMember declares an operator, a constructor (Sub New) or a method.
func (c *checker) procMember(ms *memberScope, d *ast.ProcDecl) {
	if len(d.TypeParams) > 0 {
		c.genericMethodDecl(ms, d)
		return
	}
	if d.Name == nil {
		return
	}
	switch {
	case d.Operator != "":
		c.operatorMember(ms, d)
	case strings.EqualFold(d.Name.Name, "New") && !d.Function:
		c.ctorMember(ms, d)
	default:
		c.methodMember(ms, d)
	}
}

func (c *checker) methodMember(ms *memberScope, d *ast.ProcDecl) {
	mods := d.Mods
	c.checkMods(ms, types.MemberMethod, d.Name, &mods)
	m := c.newMember(ms, types.MemberMethod, d.Name, mods, d.Abstract, false)
	c.memberSymbol(m, d.Name, ms.ownerSym, ms.span)
	c.finishProcMember(ms, m, c.memberProc(ms, d, m, RoleMethod), d.Name)
}

func (c *checker) ctorMember(ms *memberScope, d *ast.ProcDecl) {
	mods := d.Mods
	c.checkMods(ms, types.MemberCtor, d.Name, &mods)
	m := c.newMember(ms, types.MemberCtor, d.Name, mods, false, false)
	c.memberSymbol(m, d.Name, ms.ownerSym, ms.span)
	c.finishProcMember(ms, m, c.memberProc(ms, d, m, RoleCtor), d.Name)
}

// implicitCtor gives a class without Sub New its implicit Public Sub New()
// (Part 0 section 4.2). Its symbol has no Decl; its synthesized Decl names the
// class, where WB2211 is reported for it.
func (c *checker) implicitCtor(ms *memberScope) {
	ct := classOf(ms.owner)
	if ct == nil || len(ct.Ctors()) > 0 {
		return
	}
	d := &ast.ProcDecl{Base: ast.Base{S: ms.span}, Public: true, Name: &ast.Ident{Base: ast.Base{S: ct.Decl}, Name: "New"}}
	m := &types.Member{Kind: types.MemberCtor, Name: "New", Owner: ct, Access: types.AccessPublic, Decl: ct.Decl}
	c.memberSymbol(m, nil, ms.ownerSym, ms.span)
	c.finishProcMember(ms, m, c.memberProc(ms, d, m, RoleCtor), d.Name)
}

// initProc creates the field initializer procedure of a class with instance
// initializers: RoleInit, no body (ClassInfo.Inits are its statements).
func (c *checker) initProc(ci *ClassInfo) {
	if len(ci.Inits) == 0 {
		return
	}
	ct := ci.Type
	d := &ast.ProcDecl{Base: ast.Base{S: ci.Decl.S}, Name: &ast.Ident{Base: ast.Base{S: ct.Decl}, Name: "__init"}}
	p := &Proc{Decl: d, Name: "__init", Labels: map[string]*ast.LabelStmt{}, Module: c.cur, Role: RoleInit, Owner: ct,
		Sig: &types.Signature{Result: types.TVoid}}
	c.newMe(p)
	ci.Init = p
	c.prog.Procs = append(c.prog.Procs, p)
}

func (c *checker) operatorMember(ms *memberScope, d *ast.ProcDecl) {
	mods := d.Mods
	c.checkMods(ms, types.MemberOperator, d.Name, &mods)
	mods.Shared = true
	m := c.newMember(ms, types.MemberOperator, d.Name, mods, false, false)
	m.Name = d.Operator
	c.memberSymbol(m, d.Name, ms.ownerSym, ms.span)
	p := c.memberProc(ms, d, m, RoleOperator)
	c.operatorShape(ms, d, m, p)
	c.finishProcMember(ms, m, p, d.Name)
}

// operatorShape checks the parameter count (WB2213: binary operators take 2,
// Not takes 1, + and - take 1 or 2) and that a parameter has the declaring
// type (WB2212). One parameter makes a unary operator.
func (c *checker) operatorShape(ms *memberScope, d *ast.ProcDecl, m *types.Member, p *Proc) {
	n := len(p.Sig.Params)
	expected, ok := "2", n == 2
	switch strings.ToLower(d.Operator) {
	case "+", "-":
		expected, ok = "1 or 2", n == 1 || n == 2
	case "not":
		expected, ok = "1", n == 1
	}
	if !ok {
		c.report("WB2213", d.Name.S, "op", d.Operator, "expected", expected)
		return
	}
	m.Unary = n == 1
	for _, prm := range p.Sig.Params {
		if types.Identical(prm.Type, ms.owner) {
			return
		}
	}
	c.report("WB2212", d.Name.S, "op", d.Operator, "type", ms.owner.String())
}

// propertyMember declares a property (Part 0 section 4.2): an auto-property is
// stored like a field; a full or abstract property gets getter and setter
// procedures. A full property needs Get (WB2216); ReadOnly forbids Set.
func (c *checker) propertyMember(ms *memberScope, d *ast.PropertyDecl) {
	if d.Name == nil {
		return
	}
	mods := d.Mods
	c.checkMods(ms, types.MemberProperty, d.Name, &mods)
	full := d.Get != nil || d.Set != nil
	m := c.newMember(ms, types.MemberProperty, d.Name, mods, d.Abstract, false)
	m.Auto = !full && !m.Abstract
	m.HasGet = d.Get != nil || !full
	m.HasSet = d.Set != nil || (!full && !m.ReadOnly)
	if d.Type == nil {
		c.report("WB2009", d.Name.S, "name", d.Name.Name)
	} else {
		m.Type = c.resolveType(d.Type)
	}
	if m.ReadOnly && d.Set != nil {
		c.report("WB2214", d.Name.S, "modifier", "ReadOnly", "what", "a property with a Set accessor")
	}
	if full && d.Get == nil {
		c.report("WB2216", d.Name.S, "name", d.Name.Name)
	}
	c.defaultProperty(ms, d, m)
	sym := c.memberSymbol(m, d.Name, ms.ownerSym, ms.span)
	if !c.addMember(ms, m, d.Name) {
		return
	}
	if m.Auto {
		c.autoProperty(ms, d, m, sym)
		return
	}
	c.accessors(ms, d, m)
}

// defaultProperty keeps Default only on the first property with parameters
// (WB2214 otherwise).
func (c *checker) defaultProperty(ms *memberScope, d *ast.PropertyDecl, m *types.Member) {
	if !m.Default {
		return
	}
	switch {
	case len(d.Params) == 0:
		c.report("WB2214", d.Name.S, "modifier", "Default", "what", "a property without parameters")
	case ms.hasDefault:
		c.report("WB2214", d.Name.S, "modifier", "Default", "what", "a second Default property")
	default:
		ms.hasDefault = true
		return
	}
	m.Default = false
}

// autoProperty stores an auto-property like a field. It takes no parameters
// (WB2216) and is WB4001 in a TYPE: P4a-7 keeps "Dim v As T" a plain zero
// value, so nothing could run its initializer.
func (c *checker) autoProperty(ms *memberScope, d *ast.PropertyDecl, m *types.Member, sym *Symbol) {
	m.Sig = &types.Signature{Result: m.Type}
	if _, isType := ms.owner.(*types.StructType); isType {
		c.unsupported(d.Name.S, "TYPE auto-property")
		return
	}
	if len(d.Params) > 0 {
		c.report("WB2216", d.Name.S, "name", d.Name.Name)
	}
	c.store(ms, m, sym, d.Init, nil)
	if m.Virtual {
		// A virtual auto-property needs accessor procedures for the dispatcher's
		// signature; they get no body (lowering reads and writes the field).
		c.accessors(ms, d, m)
	}
}

// accessors creates the getter (a Function over the index parameters) and the
// setter (index parameters plus the value) of a full or abstract property.
// Their synthesized Decls carry the property's span and name.
func (c *checker) accessors(ms *memberScope, d *ast.PropertyDecl, m *types.Member) {
	info := c.prog.Members[m]
	if m.HasGet {
		gd := &ast.ProcDecl{Base: d.Base, Public: true, Function: true, Name: d.Name, Params: d.Params, Result: d.Type, Abstract: m.Abstract || m.Auto}
		if d.Get != nil {
			gd.Body, gd.EndSpan = d.Get.Body, d.Get.EndSpan
		}
		info.Get = c.memberProc(ms, gd, m, RoleGet)
		m.Sig = &types.Signature{Params: info.Get.Sig.Params, Result: m.Type}
	}
	if m.HasSet {
		params := append(append([]*ast.Param{}, d.Params...), c.valueParam(d))
		sd := &ast.ProcDecl{Base: d.Base, Public: true, Name: d.Name, Params: params, Abstract: m.Abstract || m.Auto}
		if d.Set != nil {
			sd.Body, sd.EndSpan = d.Set.Body, d.Set.EndSpan
		}
		info.Set = c.memberProc(ms, sd, m, RoleSet)
		c.setterParams(d, m, info)
		if m.Sig == nil {
			idx := info.Set.Sig.Params
			if n := len(idx); n > 0 {
				idx = idx[:n-1]
			}
			m.Sig = &types.Signature{Params: idx, Result: m.Type}
		}
	}
	for _, p := range []*Proc{info.Get, info.Set} {
		if p != nil && !m.Abstract && !m.Auto {
			c.prog.Procs = append(c.prog.Procs, p)
		}
	}
}

// valueParam is the value parameter of a setter: the Set accessor's own, or an
// implicit "Value" of the property type for an abstract property.
func (c *checker) valueParam(d *ast.PropertyDecl) *ast.Param {
	if d.Set != nil && d.Set.Param != nil {
		return d.Set.Param
	}
	return &ast.Param{Base: d.Base, Name: &ast.Ident{Base: ast.Base{S: d.Name.S}, Name: "Value"}, Type: d.Type}
}

// setterParams finishes the setter's parameters. Index parameters the getter
// declared are not declared twice (their Defs stay with the getter's symbols),
// an implicit Value has no Decl, and a Set parameter whose type differs from
// the property type is WB2101.
func (c *checker) setterParams(d *ast.PropertyDecl, m *types.Member, info *MemberInfo) {
	set := info.Set
	n := len(set.Params)
	if n != len(d.Params)+1 {
		return
	}
	if info.Get != nil && len(info.Get.Params) == len(d.Params) {
		for i, prm := range d.Params {
			set.Params[i].Decl = source.Span{}
			c.info.Defs[prm.Name] = info.Get.Params[i]
		}
	}
	value := set.Params[n-1]
	if d.Set == nil || d.Set.Param == nil {
		value.Decl = source.Span{}
		delete(c.info.Defs, set.Decl.Params[n-1].Name)
		return
	}
	if !bad(value.Type) && !bad(m.Type) && !types.Identical(value.Type, m.Type) {
		c.report("WB2101", d.Set.Param.Name.S, "from", value.Type.String(), "to", m.Type.String())
	}
}

// fieldMember declares a class field: "x As T", "x As New T(args)", "x(3) As
// T" or "x() As T", with an optional initializer.
func (c *checker) fieldMember(ms *memberScope, d *ast.FieldDecl) {
	if d.Name == nil {
		return
	}
	mods := d.Mods
	c.checkMods(ms, types.MemberField, d.Name, &mods)
	m := c.newMember(ms, types.MemberField, d.Name, mods, false, true)
	var dims []types.Dim
	m.Type, dims = c.fieldType(d)
	sym := c.memberSymbol(m, d.Name, ms.ownerSym, ms.span)
	if !c.addMember(ms, m, d.Name) {
		return
	}
	if m.Shared && dims != nil {
		c.unsupported(d.Name.S, "Shared fixed array field")
		return
	}
	c.store(ms, m, sym, d.Init, dims)
}

// fieldType resolves the type of a class field: As T, or the class of "As New
// T(args)"; fixed dimensions give an array type with constant bounds. Without
// As it is WB2009.
func (c *checker) fieldType(d *ast.FieldDecl) (types.Type, []types.Dim) {
	var t types.Type
	if d.Type != nil {
		t = c.resolveType(d.Type)
	} else if ne, ok := d.Init.(*ast.NewExpr); ok && ne.Type != nil {
		t = c.resolveType(ne.Type)
	} else {
		c.report("WB2009", d.Name.S, "name", d.Name.Name)
	}
	if t != nil && d.DynamicRank > 0 {
		t = types.NewArray(t, d.DynamicRank)
	}
	if t == nil || len(d.Dims) == 0 {
		return t, nil
	}
	dims := c.fieldDims(d)
	return c.arrayOf(t, len(d.Dims), d.Name.S), dims
}

// store gives a field or auto-property its storage. Shared ones are globals
// (Program.Shared); instance ones get a Field that finishClass places in the
// layout. An array without bounds is dynamic. An initializer goes to
// ClassInfo.Inits or ClassInfo.Shared.
func (c *checker) store(ms *memberScope, m *types.Member, sym *Symbol, init ast.Expr, dims []types.Dim) {
	_, isArray := m.Type.(*types.ArrayType)
	sym.Dynamic = isArray && dims == nil
	if m.Shared {
		sym.Storage = StorageGlobal
		c.prog.Shared = append(c.prog.Shared, sym)
	} else {
		t := m.Type
		if t == nil {
			t = types.TInvalid
		}
		m.Field = &types.Field{Name: m.Name, Type: t, Decl: m.Decl, Dims: dims, ReadOnly: m.ReadOnly}
	}
	if init == nil || ms.ci == nil {
		return
	}
	fi := FieldInit{Member: m, Sym: sym, Init: init}
	if m.Shared {
		ms.ci.Shared = append(ms.ci.Shared, fi)
	} else {
		ms.ci.Inits = append(ms.ci.Inits, fi)
	}
}

// constMembers declares the constants of a Const statement in a class or TYPE:
// always Shared, Public unless declared otherwise.
func (c *checker) constMembers(ms *memberScope, s *ast.ConstStmt) {
	for _, it := range s.Items {
		if it == nil || it.Name == nil {
			continue
		}
		mods := s.Mods
		c.checkMods(ms, types.MemberConst, it.Name, &mods)
		mods.Shared = true
		m := c.newMember(ms, types.MemberConst, it.Name, mods, false, false)
		m.Type, m.Const = c.constValue(it)
		c.memberSymbol(m, it.Name, ms.ownerSym, ms.span)
		c.addMember(ms, m, it.Name)
	}
}

// constValue evaluates a member constant like a Const statement (WB2112 when
// it is not constant); the type is nil after an error.
func (c *checker) constValue(it *ast.ConstItem) (types.Type, *types.ConstValue) {
	var t types.Type
	if it.Type != nil {
		t = c.resolveType(it.Type)
	}
	vt := c.expr(it.Value)
	if vt == nil {
		return nil, nil
	}
	v, ok := c.info.Consts[it.Value]
	switch {
	case !ok:
		c.requireConst(it.Value)
	case it.Type == nil:
		return vt, &v
	case t != nil && c.coerce(it.Value, vt, t, ctxAssign):
		if nv, err := types.Convert(v, t); err == nil {
			return t, &nv
		}
	}
	return nil, nil
}

// typeField checks the modifiers and initializer of a TYPE field (P4a-7):
// only ReadOnly is allowed (Private and Protected are WB2214 too), and an
// initializer is WB4001. It reports whether the field has a type to resolve.
func (c *checker) typeField(fd *ast.FieldDecl) bool {
	mods := fd.Mods
	if mods.Access == ast.AccessPrivate || mods.Access == ast.AccessProtected {
		c.report("WB2214", fd.Name.S, "modifier", mods.Access.Title(), "what", "a TYPE member")
	}
	c.allowMods(fd.Name, &mods, "a TYPE field", modReadOnly)
	if fd.Init != nil {
		c.unsupported(fd.Init.Span(), "TYPE field initializer")
	}
	return fd.Type != nil
}

// checkInits checks field and auto-property initializers against the member
// types; the caller has set c.owner (and c.proc).
func (c *checker) checkInits(list []FieldInit) {
	for _, fi := range list {
		want := fi.Member.Type
		t := c.exprWant(fi.Init, want)
		if t != nil && !bad(want) {
			c.coerce(fi.Init, t, want, ctxAssign)
		}
		fi.Sym.Written = true
	}
}

// prologue runs before a member body is checked: the init procedure checks the
// instance field initializers.
func (c *checker) prologue(p *Proc) {
	switch p.Role {
	case RoleInit:
		if ci := c.prog.ClassInfo[classOf(p.Owner)]; ci != nil {
			c.checkInits(ci.Inits)
		}
	case RoleCtor:
		c.baseCall(p)
	}
}

// overloadOf returns the earlier procedure symbol of the current module that a
// Sub or Function named id overloads (P4a-17), or nil.
func (c *checker) overloadOf(id *ast.Ident) *Symbol {
	sym := c.global.syms[fold(id.Name)]
	if sym == nil || sym.Kind != SymProc || sym.Module != c.cur {
		return nil
	}
	return sym
}

// joinOverload makes p an overload of the earlier procedure first. The same
// parameter types as an earlier overload are WB2125 (p is then dropped);
// otherwise the overloads are numbered in declaration order. The later symbol
// is reachable through Defs and first.Overloads only.
func (c *checker) joinOverload(first *Symbol, p *Proc, id *ast.Ident) bool {
	c.declSuffix(id)
	p.Sym.Decl = id.S
	p.Sym.Scope = c.scope.span
	c.info.Defs[id] = p.Sym
	if first.Overloads == nil {
		first.Overloads = []*Proc{first.Proc}
	}
	for _, o := range first.Overloads {
		if types.SameParams(o.Sig, p.Sig) {
			c.report("WB2125", id.S, "name", id.Name)
			return false
		}
	}
	first.Overloads = append(first.Overloads, p)
	for i, o := range first.Overloads {
		o.Overload = i + 1
	}
	return true
}

// paramArrayLast checks that a ParamArray parameter is the last one and a
// one-dimensional array (WB2128); a wrong one stays a normal parameter.
func (c *checker) paramArrayLast(p *Proc, sig *types.Signature) {
	for i, tp := range sig.Params {
		if !tp.ParamArray {
			continue
		}
		at, ok := tp.Type.(*types.ArrayType)
		if i != len(sig.Params)-1 || !ok || at.Rank != 1 {
			c.report("WB2128", p.Params[i].Decl)
			tp.ParamArray = false
		}
	}
}

// ownerMember finds an unqualified name inside a member body: the first member
// of that name visible in the owner (bases included).
func (c *checker) ownerMember(key string) *Symbol {
	list := memberList(c.owner, key)
	if len(list) == 0 {
		return nil
	}
	if info := c.prog.Members[list[0]]; info != nil {
		return info.Sym
	}
	return nil
}

// memberList looks a member name up in a class, TYPE, interface or enum.
func memberList(t types.Type, name string) []*types.Member {
	switch t := t.(type) {
	case *types.ClassType:
		return t.Lookup(name)
	case *types.StructType:
		return t.Lookup(name)
	case *types.InterfaceType:
		return t.Lookup(name)
	case *types.EnumType:
		if m := t.Member(name); m != nil {
			return []*types.Member{m}
		}
	}
	return nil
}

// skipLabelScan keeps collectLabels out of declarations whose bodies are
// procedures of their own, and out of lambdas (each has its own labels).
func skipLabelScan(n ast.Node) bool {
	switch n.(type) {
	case *ast.ClassDecl, *ast.InterfaceDecl, *ast.EnumDecl, *ast.TypeDecl, *ast.LambdaExpr:
		return true
	}
	return false
}

func isIface(t types.Type) bool {
	_, ok := t.(*types.InterfaceType)
	return ok
}

func isClass(t types.Type) bool {
	_, ok := t.(*types.ClassType)
	return ok
}

func classOf(t types.Type) *types.ClassType {
	ct, _ := t.(*types.ClassType)
	return ct
}

func containsProc(list []*Proc, p *Proc) bool {
	for _, x := range list {
		if x == p {
			return true
		}
	}
	return false
}
