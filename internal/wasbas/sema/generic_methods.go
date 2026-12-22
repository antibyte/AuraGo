package sema

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/types"
)

// genericMethodDecl records an instance method template separately from ordinary
// overloads. Each specialization gets its own nonvirtual method procedure.
func (c *checker) genericMethodDecl(ms *memberScope, d *ast.ProcDecl) {
	if d.Name == nil {
		return
	}
	if d.Abstract || d.Mods.Overridable || d.Mods.Overrides || d.Mods.MustOverride || isIface(ms.owner) {
		c.unsupported(d.Name.S, "Virtual generic methods")
		return
	}
	c.typeParams(d.TypeParams)
	if c.methods == nil {
		c.methods = map[types.Type]map[string]*template{}
	}
	if c.methods[ms.owner] == nil {
		c.methods[ms.owner] = map[string]*template{}
	}
	key := fold(d.Name.Name)
	if c.methods[ms.owner][key] != nil || ms.names[key] != 0 {
		c.report("WB2002", d.Name.S, "name", d.Name.Name)
		return
	}
	mods := d.Mods
	c.checkMods(ms, types.MemberMethod, d.Name, &mods)
	m := c.newMember(ms, types.MemberMethod, d.Name, mods, false, false)
	c.methods[ms.owner][key] = &template{name: d.Name.Name, span: d.S, proc: d, params: d.TypeParams,
		mod: c.cur, public: m.Access == types.AccessPublic, methodScope: ms, method: m,
		insts: map[string]*instance{}, names: map[string]bool{}}
}

// methodTemplate resolves a generic method on a receiver or implicit Me.
func (c *checker) methodTemplate(x ast.Expr) (*template, recvInfo, *ast.Ident) {
	var r recvInfo
	var name *ast.Ident
	switch e := x.(type) {
	case *ast.Ident:
		if c.owner == nil || c.methods[c.owner][fold(e.Name)] == nil {
			return nil, r, nil
		}
		r, name = recvInfo{t: c.owner, me: true}, e
	case *ast.SelectorExpr:
		if q, ok := e.X.(*ast.Ident); ok && c.moduleQualified(q) {
			return nil, r, nil
		}
		found := false
		for _, methods := range c.methods {
			if methods[fold(e.Sel.Name)] != nil {
				found = true
				break
			}
		}
		if !found {
			return nil, r, nil
		}
		var ok bool
		r, ok = c.receiver(e.X)
		if !ok {
			return nil, r, nil
		}
		name = e.Sel
	default:
		return nil, r, nil
	}
	for t := r.t; t != nil; {
		if m := c.methods[t][fold(name.Name)]; m != nil {
			return m, r, name
		}
		ct, ok := t.(*types.ClassType)
		if !ok || ct.Base == nil {
			break
		}
		t = ct.Base
	}
	return nil, r, nil
}

func (c *checker) genericMethodCall(node ast.Node, name *ast.Ident, t *template, r recvInfo, explicit []*ast.TypeRef, args []ast.Expr, inExpr bool) types.Type {
	if !c.accessible(t.method) {
		c.report("WB2123", name.S, "name", name.Name, "access", t.method.Access.String(), "type", t.method.Owner.String())
		c.exprs(args)
		return nil
	}
	vals, ok := c.argVals(args)
	if !ok {
		return nil
	}
	var ta []types.Type
	if explicit != nil {
		ta, ok = c.typeArgs(explicit)
		if !ok || !c.typeArgCount(name, len(t.params), len(ta)) {
			return nil
		}
	} else {
		ta = c.infer(name, t, vals)
		if ta == nil {
			return nil
		}
	}
	in := c.instantiate(t, ta, name.S)
	if in == nil || in.proc == nil {
		return nil
	}
	cd := candidate{proc: in.proc, member: in.proc.Member, sig: in.proc.Sig}
	m, ok := c.mapArgs(name, cd, vals, true)
	if !ok {
		return nil
	}
	res := c.bindMapped(cd, m, vals)
	if res != nil {
		res.Kind = CallMethod
		receiverOf(res, cd.member, r)
	}
	return c.finishGenericCall(node, name, in, res, inExpr)
}

func (c *checker) methodInstance(in *instance) {
	t := in.tmpl
	ms := t.methodScope
	d := ast.Clone(t.proc).(*ast.ProcDecl)
	d.Name.Name = in.name
	saved := c.save()
	c.enter(t.mod)
	c.proc, c.owner, c.inst = c.prog.Main, ms.owner, in
	defer c.restore(saved)
	m := *t.method
	m.Name = in.name
	c.memberSymbol(&m, nil, ms.ownerSym, ms.span)
	p := c.memberProc(ms, d, &m, RoleMethod)
	m.Sig, m.Type = p.Sig, p.Sig.Result
	info := c.prog.Members[&m]
	info.Sym.Type, info.Sym.Proc, info.Proc = p.Sig, p, p
	in.proc = p
	first := len(c.prog.Procs)
	c.prog.Procs = append(c.prog.Procs, p)
	c.adoptProcs(first, in)
}
