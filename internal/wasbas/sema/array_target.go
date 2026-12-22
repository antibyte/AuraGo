package sema

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/types"
)

// A qualified resize must designate writable storage, never a property result.
func (c *checker) arrayTarget(e ast.Expr) (*Symbol, *types.ArrayType) {
	if id, ok := e.(*ast.Ident); ok {
		return c.arrayVar(id)
	}
	sel := e.(*ast.SelectorExpr)
	t := c.expr(sel)
	if t == nil {
		return nil, nil
	}
	at, ok := t.(*types.ArrayType)
	f := c.info.Fields[sel]
	if mr := c.info.Members[sel]; mr != nil {
		f = mr.Member.Field
	}
	if !ok || f == nil {
		c.report("WB2107", sel.S, "name", sel.Sel.Name)
		return nil, nil
	}
	root := c.lvalueRoot(sel)
	if root == nil || f.ReadOnly {
		c.report("WB2003", sel.Sel.S, "name", sel.Sel.Name)
		return nil, nil
	}
	root.Written = true
	return &Symbol{Type: t, Dynamic: len(f.Dims) == 0}, at
}
