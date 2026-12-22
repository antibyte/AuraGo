package sema

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/types"
)

func init() { exprHandlers = append(exprHandlers, (*checker).objectInitializer) }

func (c *checker) objectInitializer(e ast.Expr) (types.Type, bool) {
	x, ok := e.(*ast.InitExpr)
	if !ok {
		return nil, false
	}
	t := c.expr(x.New)
	if t == nil {
		return nil, true
	}
	seen := map[string]bool{}
	for _, f := range x.Fields {
		name := f.Target.Sel
		if seen[fold(name.Name)] {
			c.report("WB2002", name.S, "name", name.Name)
		}
		seen[fold(name.Name)] = true
		members := c.lookupMembers(name.S, name, recvInfo{x: x.New, t: t})
		if len(members) == 0 {
			c.expr(f.Value)
			continue
		}
		m := members[0]
		if m.Shared || m.ReadOnly || (m.Kind != types.MemberField && m.Kind != types.MemberProperty) || (m.Kind == types.MemberProperty && (!m.HasSet || m.Sig != nil && len(m.Sig.Params) != 0)) {
			c.report("WB2003", name.S, "name", name.Name)
			c.expr(f.Value)
			continue
		}
		if m.Field != nil && len(m.Field.Dims) != 0 {
			c.report("WB4001", name.S, "feature", "Fixed array field assignment")
			c.expr(f.Value)
			continue
		}
		ft := c.memberUse(f.Target, name, recvInfo{x: x.New, t: t}, nil, false)
		if ft == nil {
			c.expr(f.Value)
			continue
		}
		c.record(f.Target, ft)
		if pr := c.info.Props[f.Target]; pr != nil {
			if !pr.Member.HasSet {
				c.report("WB2003", name.S, "name", name.Name)
			} else {
				pr.Set = c.setterCall(pr)
				pr.Get = nil
			}
		} else if m := c.info.Members[f.Target]; m != nil && (m.Member.ReadOnly || m.Member.Shared || m.Member.Kind == types.MemberConst) {
			c.report("WB2003", name.S, "name", name.Name)
		}
		if vt := c.exprWant(f.Value, ft); vt != nil {
			c.coerce(f.Value, vt, ft, ctxAssign)
		}
	}
	return t, true
}
