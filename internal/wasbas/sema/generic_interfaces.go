package sema

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/types"
)

// interfaceInstance specializes an interface template and declares its members.
func (c *checker) interfaceInstance(in *instance) {
	t := in.tmpl
	d := ast.Clone(t.iface).(*ast.InterfaceDecl)
	it := &types.InterfaceType{Name: in.name, Module: t.mod.Prefix, Decl: d.Name.S, ID: len(c.prog.Interfaces)}
	sym := c.newSymbol(SymType, in.name, it)
	sym.Module, sym.Public, sym.Scope = t.mod, t.public, t.mod.global.span
	id := &ifaceDecl{decl: d, it: it, sym: sym, mod: t.mod}
	in.iface = id
	c.prog.Interfaces = append(c.prog.Interfaces, it)
	saved := c.save()
	c.enter(t.mod)
	c.proc, c.owner, c.inst = c.prog.Main, nil, in
	defer c.restore(saved)
	for _, tr := range d.Inherits {
		ty := c.resolveType(tr)
		if ty == nil {
			continue
		}
		base, ok := ty.(*types.InterfaceType)
		if !ok {
			c.report("WB2203", typeRefSpan(tr), "name", ty.String())
			continue
		}
		if base.DerivesFrom(it) {
			c.report("WB2201", typeRefSpan(tr), "name", it.Name)
			continue
		}
		if !containsIface(it.Bases, base) {
			it.Bases = append(it.Bases, base)
		}
	}
	c.declareMemberList(newMemberScope(it, sym, d.S, &it.Members, nil), d.Members)
}
