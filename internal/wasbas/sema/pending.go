package sema

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/source"
	"aurago/internal/wasbas/types"
)

// wantHandlers check target-typed expressions (array literals, lambdas) against
// the type their context expects. ok is false when a handler does not apply;
// the result is recorded like an expression handler's.
var wantHandlers []func(c *checker, e ast.Expr, want types.Type) (types.Type, bool)

// exprWant checks e where the context expects want (a declared variable type,
// an assignment target, a parameter, a function result, an element type).
// Target-typed expressions take their type from want; every other expression
// is checked by expr. The caller still coerces the result to want.
func (c *checker) exprWant(e ast.Expr, want types.Type) types.Type {
	if e == nil {
		return nil
	}
	if !bad(want) {
		for _, h := range wantHandlers {
			if t, ok := h(c, e, want); ok {
				return c.record(e, t)
			}
		}
	}
	return c.expr(e)
}

// unsupported reports WB4001 for feature at span.
func (c *checker) unsupported(span source.Span, feature string) {
	c.report("WB4001", span, "feature", feature)
}

// arrayOf makes the array type of elem with rank dimensions. Arrays of arrays
// are WB4001 at span and give nil, as does a nil elem.
func (c *checker) arrayOf(elem types.Type, rank int, span source.Span) types.Type {
	if bad(elem) {
		return nil
	}
	if _, ok := elem.(*types.ArrayType); ok {
		c.unsupported(span, "Arrays of arrays")
		return nil
	}
	return types.NewArray(elem, rank)
}

// keywordSpan is the span of the n-character keyword that starts s.
func keywordSpan(s source.Span, n int) source.Span {
	end := s.Start
	end.Offset += n
	end.Col += n
	return source.Span{Start: s.Start, End: end}
}
