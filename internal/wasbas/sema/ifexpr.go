package sema

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/types"
)

func init() { exprHandlers = append(exprHandlers, (*checker).ifExpression) }

func (c *checker) ifExpression(e ast.Expr) (types.Type, bool) {
	x, ok := e.(*ast.IfExpr)
	if !ok {
		return nil, false
	}
	c.cond(x.Cond)
	a, b := c.expr(x.Then), c.expr(x.Else)
	if a == nil || b == nil {
		return nil, true
	}
	var result types.Type
	switch {
	case types.Identical(a, b):
		result = a
	case types.IsNumeric(a) && types.IsNumeric(b):
		result = types.Promote(a, b)
	case types.Widens(a, b):
		result = b
	case types.Widens(b, a):
		result = a
	default:
		c.report("WB2104", x.Else.Span(), "from", b.String(), "to", a.String())
		return nil, true
	}
	c.convertOperand(x.Then, a, result)
	c.convertOperand(x.Else, b, result)
	return result, true
}
