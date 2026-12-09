package sema

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/source"
	"aurago/internal/wasbas/types"
)

// The P4a constructs that later parts implement give a clean WB4001 until then
// (Part B contract C5): lambdas, generics and function types (Part C), Try and
// Throw (Part E). Each part deletes its cases here and its rows in
// pending_test.go.
func init() {
	stmtHandlers = append(stmtHandlers, (*checker).pendingStmt)
	exprHandlers = append(exprHandlers, (*checker).pendingExpr)
}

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

func (c *checker) pendingStmt(s ast.Stmt) bool {
	switch s := s.(type) {
	case *ast.TryStmt:
		c.unsupported(keywordSpan(s.S, len("Try")), "Try")
	case *ast.ThrowStmt:
		c.unsupported(keywordSpan(s.S, len("Throw")), "Throw")
	default:
		return false
	}
	return true
}

func (c *checker) pendingExpr(e ast.Expr) (types.Type, bool) {
	switch e := e.(type) {
	case *ast.LambdaExpr:
		n := len("Function")
		if e.Sub {
			n = len("Sub")
		}
		c.unsupported(keywordSpan(e.S, n), "Lambda")
	case *ast.GenericExpr:
		c.unsupported(e.S, "Generics")
	default:
		return nil, false
	}
	return nil, true
}

// pendingTypeRef reports WB4001 for a function type or a TypeRef with (Of ...)
// arguments and returns true; resolveType then yields nil.
func (c *checker) pendingTypeRef(tr *ast.TypeRef) bool {
	switch {
	case tr.Func != nil:
		c.unsupported(tr.S, "Function types")
	case len(tr.Args) > 0:
		c.unsupported(tr.S, "Generics")
	default:
		return false
	}
	return true
}

// genericDecl reports WB4001 for a generic class or procedure and returns true;
// the declaration is then skipped. Part C replaces it with template
// registration.
func (c *checker) genericDecl(name *ast.Ident, params []*ast.Ident) bool {
	if len(params) == 0 || name == nil {
		return false
	}
	c.unsupported(name.S, "Generics")
	return true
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
