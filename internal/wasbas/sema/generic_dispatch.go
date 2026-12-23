package sema

import (
	"fmt"
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/types"
)

// A method edge is a promise to supply one implementation for every
// specialization used by the base or interface. Classes may themselves
// appear during specialization, after an earlier call has been checked.
type methodEdge struct {
	from, to *template
	ifaceFor *types.ClassType
}

func (c *checker) methodNamed(owner types.Type, key string) *template {
	for owner != nil {
		if t := c.methods[owner][key]; t != nil {
			return t
		}
		switch o := owner.(type) {
		case *types.ClassType:
			if o.Base == nil {
				return nil
			}
			owner = o.Base
		case *types.InterfaceType:
			for _, base := range o.Bases {
				if t := c.methodNamed(base, key); t != nil {
					return t
				}
			}
			return nil
		default:
			return nil
		}
	}
	return nil
}

// Compare open signatures by parameter position. Method parameters can be
// renamed in an override. Owner type arguments are already known here.
func (t *template) methodShape() string {
	names := map[string]string{}
	for k, v := range t.ownerArgs {
		names[k] = fold(spell(v))
	}
	for i, p := range t.params {
		names[fold(p.Name)] = fmt.Sprintf("#%d", i)
	}
	var shape func(*ast.TypeRef) string
	shape = func(tr *ast.TypeRef) string {
		if tr == nil {
			return "-"
		}
		var s string
		switch {
		case tr.Func != nil:
			s = "fn("
			for _, p := range tr.Func.Params {
				s += shape(p) + ","
			}
			s += ")" + shape(tr.Func.Result)
		case len(tr.Tuple) > 0:
			for _, p := range tr.Tuple {
				s += shape(p) + ","
			}
		case tr.Name != nil:
			s = fold(tr.Name.Name)
			if tr.Qual != nil {
				s = fold(tr.Qual.Name) + "." + s
			} else if name, ok := names[s]; ok {
				s = name
			}
			for _, a := range tr.Args {
				s += "<" + shape(a) + ">"
			}
		}
		if tr.Nullable {
			s += "?"
		}
		if tr.Rank != 0 {
			s += fmt.Sprint("[", tr.Rank, "]")
		}
		return s
	}
	var b strings.Builder
	for _, p := range t.params {
		fmt.Fprintf(&b, "<%s:%s>", fold(p.ConstraintKind), shape(p.Constraint))
	}
	for _, p := range t.proc.Params {
		if p != nil {
			fmt.Fprintf(&b, "(%d,%d,%t,%t,%s)", p.Mode, p.Rank, p.ParamArray, p.Optional, shape(p.Type))
		}
	}
	return b.String() + "->" + shape(t.proc.Result)
}

func (c *checker) genericContracts(ct *types.ClassType) {
	if len(c.methodDecls) == 0 {
		return
	}
	for _, t := range c.methodDecls {
		if t.method.Owner != ct {
			continue
		}
		m := t.method
		var base *template
		if ct.Base != nil {
			base = c.methodNamed(ct.Base, fold(t.name))
		}
		t.slot = t
		if m.Overrides {
			if base == nil || !base.method.Virtual || base.method.Access == types.AccessPrivate || base.methodShape() != t.methodShape() {
				c.report("WB2207", m.Decl, "name", m.Name)
				continue
			}
			t.slot = base.slot
		} else if base != nil && base.method.Virtual && !m.Shared {
			c.report("WB2208", m.Decl, "name", m.Name, "base", base.method.Owner.String())
		}
	}
	for _, t := range c.methodDecls {
		if !t.method.Virtual {
			continue
		}
		switch owner := t.method.Owner.(type) {
		case *types.ClassType:
			if owner == ct || !ct.DerivesFrom(owner) {
				continue
			}
			impl := c.methodNamed(ct, fold(t.name))
			if impl == nil || impl.slot != t.slot || impl.method.Abstract {
				if !ct.MustInherit && t.method.Abstract {
					c.report("WB2206", ct.Decl, "name", ct.Name, "member", t.name, "owner", owner.Name)
				}
				continue
			}
			if impl.method.Owner == ct {
				c.methodEdges = append(c.methodEdges, methodEdge{from: t, to: impl})
			}
		case *types.InterfaceType:
			for k := ct; k != nil; k = k.Base {
				for _, it := range k.Ifaces {
					if !it.DerivesFrom(owner) {
						continue
					}
					impl := c.methodNamed(ct, fold(t.name))
					if impl == nil || impl.method.Shared || !impl.public || impl.methodShape() != t.methodShape() {
						c.report("WB2206", ct.Decl, "name", ct.Name, "member", t.name, "owner", it.Name)
					} else {
						c.methodEdges = append(c.methodEdges, methodEdge{from: t, to: impl, ifaceFor: ct})
					}
				}
			}
		}
	}
}

// Grow the work list until both procedure bodies and dispatch targets
// stabilize. A concrete signature check protects the IR from two equally
// spelled names that resolve to different types in different modules.
func (c *checker) linkGenericMethods() {
	for i := 0; i < len(c.methodUses); i++ {
		in := c.methodUses[i]
		for _, e := range c.methodEdges {
			if e.from != in.tmpl {
				continue
			}
			saved := c.inst
			c.inst = in.outer
			impl := c.instantiate(e.to, in.args, in.site)
			c.inst = saved
			if impl == nil || impl.proc == nil {
				continue
			}
			if !types.SameParams(impl.proc.Sig, in.proc.Sig) || !types.Identical(impl.proc.Sig.Result, in.proc.Sig.Result) {
				c.report("WB2207", e.to.method.Decl, "name", e.to.name)
				continue
			}
			if e.ifaceFor != nil {
				e.ifaceFor.Impls[in.proc.Member] = impl.proc.Member
			}
		}
	}
}

// The ordinary devirtualizer, dispatchers and thread analysis consume the
// same concrete slots. Keep specializations out of source overload lookup.
func (c *checker) publishGenericMethods() {
	for _, in := range c.methodUses {
		m := in.proc.Member
		if ct, ok := m.Owner.(*types.ClassType); ok {
			root := in.tmpl.slot
			if root == nil {
				root = in.tmpl
			}
			if root.slots == nil {
				root.slots = map[string]*types.Member{}
			}
			key := typeKey(in.args)
			if root.slots[key] == nil {
				root.slots[key] = m
			}
			m.Slot = root.slots[key]
			ct.Members = append(ct.Members, m)
		} else if it, ok := m.Owner.(*types.InterfaceType); ok {
			it.Members = append(it.Members, m)
		}
	}
}
