package sema

import (
	"math"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/source"
	"aurago/internal/wasbas/types"
)

func init() { stmtHandlers = append(stmtHandlers, (*checker).classStmt) }

// ifaceDecl is a declared interface waiting for its members.
type ifaceDecl struct {
	decl *ast.InterfaceDecl
	it   *types.InterfaceType
	sym  *Symbol
	mod  *Module
}

// enumDecl is a declared enum. items[i] declares et.Members[i]; the values are
// computed on demand (state 0 = not yet, 1 = running, 2 = done).
type enumDecl struct {
	decl  *ast.EnumDecl
	et    *types.EnumType
	mod   *Module
	items []*ast.EnumMember
	state uint8
}

// classStmt handles the class, interface and enum declarations of a module
// body. A ClassDecl stays in Main.Body: its Shared initializers are checked
// there in the class context, and lowering runs them there.
func (c *checker) classStmt(s ast.Stmt) bool {
	switch s := s.(type) {
	case *ast.ClassDecl:
		if ci := c.prog.ClassDecls[s]; ci != nil {
			saved := c.owner
			c.owner = ci.Type
			c.checkInits(ci.Shared)
			c.owner = saved
		}
	case *ast.InterfaceDecl, *ast.EnumDecl:
	default:
		return false
	}
	return true
}

// declareClasses declares the class, interface and enum names of one module
// body in the type namespace, and the enum members. Generic classes are
// skipped (genericDecl).
func (c *checker) declareClasses(body []ast.Stmt) {
	for _, s := range body {
		switch d := s.(type) {
		case *ast.ClassDecl:
			if d.Name == nil || c.genericDecl(d.Name, d.TypeParams) {
				continue
			}
			ct := &types.ClassType{Name: d.Name.Name, Module: c.prefix(), Decl: d.Name.S, MustInherit: d.MustInherit,
				NotInheritable: d.NotInheritable, Impls: map[*types.Member]*types.Member{}}
			sym := c.declareTypeName(d.Name, d.Public, ct)
			if sym == nil {
				continue
			}
			ci := &ClassInfo{Type: ct, Decl: d, Sym: sym, Module: c.cur}
			c.classList = append(c.classList, ci)
			c.prog.ClassInfo[ct] = ci
			c.prog.ClassDecls[d] = ci
		case *ast.InterfaceDecl:
			if d.Name == nil || c.genericDecl(d.Name, d.TypeParams) {
				continue
			}
			it := &types.InterfaceType{Name: d.Name.Name, Module: c.prefix(), Decl: d.Name.S}
			sym := c.declareTypeName(d.Name, d.Public, it)
			if sym == nil {
				continue
			}
			it.ID = len(c.prog.Interfaces)
			c.prog.Interfaces = append(c.prog.Interfaces, it)
			c.ifaceList = append(c.ifaceList, &ifaceDecl{decl: d, it: it, sym: sym, mod: c.cur})
		case *ast.EnumDecl:
			if d.Name == nil {
				continue
			}
			et := &types.EnumType{Name: d.Name.Name, Module: c.prefix(), Decl: d.Name.S}
			sym := c.declareTypeName(d.Name, d.Public, et)
			if sym == nil {
				continue
			}
			et.Index = len(c.prog.Enums)
			c.prog.Enums = append(c.prog.Enums, et)
			ed := &enumDecl{decl: d, et: et, mod: c.cur}
			c.enumList = append(c.enumList, ed)
			c.enumOf[et] = ed
			c.enumMembers(ed, sym)
		}
	}
}

// declareTypeName declares a class, interface or enum name like a TYPE name
// (WB2002 on a clash with another type or a primitive) and returns its symbol,
// or nil after the clash.
func (c *checker) declareTypeName(id *ast.Ident, public bool, t types.Type) *Symbol {
	c.declSuffix(id)
	key := fold(id.Name)
	if c.typeSyms[key] != nil || types.Primitive(id.Name) != nil {
		c.report("WB2002", id.S, "name", id.Name)
		return nil
	}
	sym := c.newSymbol(SymType, id.Name, t)
	sym.Public = public
	sym.Decl = id.S
	sym.Scope = c.global.span
	c.typeSyms[key] = sym
	c.info.Defs[id] = sym
	return sym
}

// prefix is the IR prefix of the current module ("" for the entry module).
func (c *checker) prefix() string {
	if c.cur == nil {
		return ""
	}
	return c.cur.Prefix
}

// enumMembers declares the members of an enum (Shared constants of the enum
// type); evalEnum computes their values.
func (c *checker) enumMembers(ed *enumDecl, owner *Symbol) {
	names := map[string]bool{}
	for _, em := range ed.decl.Members {
		if em == nil || em.Name == nil {
			continue
		}
		c.declSuffix(em.Name)
		key := fold(em.Name.Name)
		if names[key] {
			c.report("WB2002", em.Name.S, "name", em.Name.Name)
			continue
		}
		names[key] = true
		m := &types.Member{Kind: types.MemberConst, Name: em.Name.Name, Owner: ed.et, Access: types.AccessPublic,
			Shared: true, Type: ed.et, Const: &types.ConstValue{Type: ed.et}, Decl: em.Name.S}
		ed.et.Members = append(ed.et.Members, m)
		ed.items = append(ed.items, em)
		c.memberSymbol(m, em.Name, owner, ed.decl.S)
	}
}

// enumValues computes the member values of every enum.
func (c *checker) enumValues() {
	for _, ed := range c.enumList {
		c.evalEnum(ed)
	}
}

// ensureEnum computes the values of et's members if that has not happened
// yet (member access before enumValues runs, for example in a top-level Const).
func (c *checker) ensureEnum(et *types.EnumType) {
	if ed := c.enumOf[et]; ed != nil {
		c.evalEnum(ed)
	}
}

// evalEnum computes the member values of one enum in its module's global
// context (Part 0 section 4.6): the first is 0, each later one the previous
// plus 1 unless given. A given value must be an Integer constant, and an
// implicit value past the Integer range is WB2215 too.
func (c *checker) evalEnum(ed *enumDecl) {
	if ed.state != 0 {
		return
	}
	ed.state = 1
	saved := c.save()
	if ed.mod != nil {
		c.enter(ed.mod)
	}
	c.proc = c.prog.Main
	c.owner = nil
	next := int64(0)
	for i, m := range ed.et.Members {
		item := ed.items[i]
		v := next
		switch {
		case item.Value != nil:
			v = c.enumValue(item, next)
		case next > math.MaxInt32:
			c.report("WB2215", item.Name.S, "name", item.Name.Name)
			v = 0
		}
		m.Const.I = v
		next = v + 1
	}
	c.restore(saved)
	ed.state = 2
}

// enumValue checks a given member value: an Integer constant or a member of an
// enum. After an error the member keeps the value it would have had without one.
func (c *checker) enumValue(item *ast.EnumMember, next int64) int64 {
	t := c.expr(item.Value)
	if t == nil {
		return next
	}
	v, ok := c.info.Consts[item.Value]
	if k := t.Kind(); !ok || (k != types.Integer && k != types.Enum) {
		c.report("WB2215", item.Name.S, "name", item.Name.Name)
		return next
	}
	return v.I
}

// checkState is the checker context that on-demand checks (enum values; Part
// C instantiations) save and restore.
type checkState struct {
	cur       *Module
	global    *scope
	scope     *scope
	procScope *scope
	typeSyms  map[string]*Symbol
	proc      *Proc
	owner     types.Type
	inst      *instance
}

func (c *checker) save() checkState {
	return checkState{cur: c.cur, global: c.global, scope: c.scope, procScope: c.procScope, typeSyms: c.typeSyms, proc: c.proc, owner: c.owner,
		inst: c.inst}
}

func (c *checker) restore(s checkState) {
	c.cur, c.global, c.scope, c.procScope = s.cur, s.global, s.scope, s.procScope
	c.typeSyms, c.proc, c.owner, c.inst = s.typeSyms, s.proc, s.owner, s.inst
}

// resolveBases resolves Inherits and Implements of every class (WB2201-WB2204)
// and cuts inheritance cycles, one class per cycle (WB2201 there).
func (c *checker) resolveBases() {
	for _, id := range c.ifaceList {
		c.enter(id.mod)
		for _, tr := range id.decl.Inherits {
			t := c.resolveType(tr)
			if t == nil {
				continue
			}
			base, ok := t.(*types.InterfaceType)
			if !ok {
				c.report("WB2203", typeRefSpan(tr), "name", t.String())
				continue
			}
			if base.DerivesFrom(id.it) {
				c.report("WB2201", typeRefSpan(tr), "name", id.it.Name)
				continue
			}
			if !containsIface(id.it.Bases, base) {
				id.it.Bases = append(id.it.Bases, base)
			}
		}
	}
	for _, ci := range c.classList {
		if c.instClass[ci] != nil {
			continue
		}
		c.enter(ci.Module)
		c.classBases(ci)
	}
	for _, ci := range c.classList {
		if c.inCycle(ci.Type) {
			c.report("WB2201", typeRefSpan(ci.Decl.Inherits), "name", ci.Type.Name)
			ci.Type.Base = nil
		}
	}
}

// classBases resolves the Inherits and Implements of one class (WB2202 to
// WB2204). Generic instances run it from declareInstance.
func (c *checker) classBases(ci *ClassInfo) {
	if ci.Decl.Inherits != nil {
		c.resolveBase(ci.Type, ci.Decl.Inherits)
	}
	for _, tr := range ci.Decl.Implements {
		t := c.resolveType(tr)
		if t == nil {
			continue
		}
		it, ok := t.(*types.InterfaceType)
		if !ok {
			c.report("WB2203", typeRefSpan(tr), "name", t.String())
			continue
		}
		if !containsIface(ci.Type.Ifaces, it) {
			ci.Type.Ifaces = append(ci.Type.Ifaces, it)
		}
	}
}

// resolveBase sets the base class of ct: WB2202 when tr is no class, WB2201
// for the class itself, WB2204 for a NotInheritable base (kept as the base so
// that member lookup still works).
func (c *checker) resolveBase(ct *types.ClassType, tr *ast.TypeRef) {
	t := c.resolveType(tr)
	if t == nil {
		return
	}
	base, ok := t.(*types.ClassType)
	switch {
	case !ok:
		c.report("WB2202", typeRefSpan(tr), "name", t.String())
	case base == ct:
		c.report("WB2201", typeRefSpan(tr), "name", ct.Name)
	case base.NotInheritable:
		c.report("WB2204", typeRefSpan(tr), "name", ct.Name, "base", base.Name)
		ct.Base = base
	default:
		ct.Base = base
	}
}

// inCycle reports whether following Base from ct comes back to ct.
func (c *checker) inCycle(ct *types.ClassType) bool {
	k := ct.Base
	for i := 0; k != nil && i <= len(c.classList); i++ {
		if k == ct {
			return true
		}
		k = k.Base
	}
	return false
}

// typeRefSpan is the span of a TypeRef's name.
func typeRefSpan(tr *ast.TypeRef) source.Span {
	if tr.Name != nil {
		return tr.Name.S
	}
	return tr.S
}

// finishClass completes a class after its members are declared, base first:
// the instance layout, override slots (WB2207, WB2208), MustOverride
// obligations and interface implementations (WB2206). A generic instance is
// finished in its instance context, so its errors become WB2301.
func (c *checker) finishClass(ci *ClassInfo) {
	if ci.done {
		return
	}
	ci.done = true
	saved := c.inst
	c.inst = c.instClass[ci]
	defer func() { c.inst = saved }()
	ct := ci.Type
	if ct.Base != nil {
		if bi := c.prog.ClassInfo[ct.Base]; bi != nil {
			c.finishClass(bi)
		}
	}
	c.layout(ct)
	for _, m := range ct.Members {
		c.overrides(ct, m)
	}
	if !ct.MustInherit {
		c.mustImplement(ct)
	}
	c.implementInterfaces(ct)
	c.genericContracts(ct)
}

// layout lists the instance storage: the base fields first, then the own
// instance fields and auto-properties, each Field.Index its position.
func (c *checker) layout(ct *types.ClassType) {
	var fields []*types.Field
	if ct.Base != nil {
		fields = append(fields, ct.Base.Fields...)
	}
	for _, m := range ct.Members {
		if m.Field != nil {
			m.Field.Index = len(fields)
			fields = append(fields, m.Field)
		}
	}
	ct.Fields = fields
}

// overrides links a method or property to its override slot. Overrides needs
// a virtual base member with the same name, parameters and type (WB2207); a
// member that matches a virtual base member without Overrides hides it
// (WB2208).
func (c *checker) overrides(ct *types.ClassType, m *types.Member) {
	if m.Kind != types.MemberMethod && m.Kind != types.MemberProperty {
		return
	}
	var bm *types.Member
	if ct.Base != nil {
		bm = baseMatch(ct.Base, m)
	}
	switch {
	case m.Overrides && (bm == nil || !bm.Virtual || !types.Identical(bm.Type, m.Type) || !sameAccessors(bm, m)):
		c.report("WB2207", m.Decl, "name", m.Name)
		m.Slot = m
	case m.Overrides:
		m.Slot = bm.Slot
	case bm != nil && bm.Virtual && !m.Shared:
		c.report("WB2208", m.Decl, "name", m.Name, "base", bm.Owner.String())
		if m.Virtual {
			m.Slot = m
		}
	case m.Virtual:
		m.Slot = m
	}
}

// sameAccessors reports whether an override has the same Get and Set accessors
// as the base property (methods always match).
func sameAccessors(bm, m *types.Member) bool {
	return m.Kind != types.MemberProperty || (bm.HasGet == m.HasGet && bm.HasSet == m.HasSet)
}

// baseMatch finds the nearest base member of the same kind and name with the
// same parameter types.
func baseMatch(base *types.ClassType, m *types.Member) *types.Member {
	for _, bm := range base.Lookup(m.Name) {
		if bm.Kind == m.Kind && types.SameParams(bm.Sig, m.Sig) {
			return bm
		}
	}
	return nil
}

// mustImplement reports the first inherited MustOverride member that ct does
// not override (WB2206).
func (c *checker) mustImplement(ct *types.ClassType) {
	for k := ct.Base; k != nil; k = k.Base {
		for _, am := range k.Members {
			if am.Abstract && !overridden(ct, am) {
				c.report("WB2206", ct.Decl, "name", ct.Name, "member", am.Name, "owner", k.Name)
				return
			}
		}
	}
}

// overridden reports whether ct or a class between ct and the owner of the
// abstract member am overrides it with a body.
func overridden(ct *types.ClassType, am *types.Member) bool {
	if am.Slot == nil {
		return false
	}
	for k := ct; k != nil && k != am.Owner; k = k.Base {
		for _, m := range k.Members {
			if m.Slot == am.Slot && m != am && !m.Abstract {
				return true
			}
		}
	}
	return false
}

// implementInterfaces maps every member of every interface that ct or a base
// lists to its implementation (P4a-5). A missing member of one of ct's own
// Implements interfaces is WB2206.
func (c *checker) implementInterfaces(ct *types.ClassType) {
	for k := ct; k != nil; k = k.Base {
		for _, it := range k.Ifaces {
			for _, im := range it.AllMembers() {
				if impl := implementation(ct, im); impl != nil {
					ct.Impls[im] = impl
				} else if k == ct {
					c.report("WB2206", ct.Decl, "name", ct.Name, "member", im.Name, "owner", it.Name)
				}
			}
		}
	}
}

// implementation finds the Public instance member of ct (bases included) that
// implements the interface member im: the same kind, name, parameter types and
// type, and for a property the same accessors.
func implementation(ct *types.ClassType, im *types.Member) *types.Member {
	for _, m := range ct.Lookup(im.Name) {
		if m.Kind != im.Kind || m.Shared || m.Access != types.AccessPublic {
			continue
		}
		if !types.SameParams(m.Sig, im.Sig) || !types.Identical(m.Type, im.Type) {
			continue
		}
		if m.Kind == types.MemberProperty && (m.HasGet != im.HasGet || m.HasSet != im.HasSet) {
			continue
		}
		return m
	}
	return nil
}

// assignClassIDs numbers the classes in DFS preorder of the inheritance forest
// (roots and children in declaration order) and fills Program.Classes.
func (c *checker) assignClassIDs() {
	children := map[*types.ClassType][]*types.ClassType{}
	var roots []*types.ClassType
	for _, ci := range c.classList {
		if b := ci.Type.Base; b != nil {
			children[b] = append(children[b], ci.Type)
		} else {
			roots = append(roots, ci.Type)
		}
	}
	c.prog.Classes = nil
	var visit func(ct *types.ClassType)
	visit = func(ct *types.ClassType) {
		ct.ID = len(c.prog.Classes)
		c.prog.Classes = append(c.prog.Classes, ct)
		for _, k := range children[ct] {
			visit(k)
		}
		ct.Last = len(c.prog.Classes) - 1
	}
	for _, r := range roots {
		visit(r)
	}
}

func containsIface(list []*types.InterfaceType, it *types.InterfaceType) bool {
	for _, x := range list {
		if x == it {
			return true
		}
	}
	return false
}
