package sema

import (
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/builtins"
	"aurago/internal/wasbas/types"
)

func init() { exprHandlers = append(exprHandlers, (*checker).castNode) }

// castNode checks the reference tests and casts of section 4.7: a Is b,
// TypeOf x Is T, DirectCast, TryCast and CType.
func (c *checker) castNode(e ast.Expr) (types.Type, bool) {
	switch e := e.(type) {
	case *ast.IsExpr:
		return c.isExpr(e), true
	case *ast.TypeOfExpr:
		return c.typeOfExpr(e), true
	case *ast.CastExpr:
		return c.castExpr(e), true
	}
	return nil, false
}

// objectType reports a class or interface type.
func objectType(t types.Type) bool {
	switch t.(type) {
	case *types.ClassType, *types.InterfaceType:
		return true
	}
	return false
}

// isExpr checks "a Is b" and "a IsNot b": reference equality of class,
// interface or function values, or Nothing (WB2131 at the operator).
func (c *checker) isExpr(e *ast.IsExpr) types.Type {
	lt, rt := c.expr(e.X), c.expr(e.Y)
	if lt == nil || rt == nil {
		return nil
	}
	if st, ok := lt.(*types.StructType); ok && st.Nullable && rt == types.TNothing {
		return types.TBoolean
	}
	if st, ok := rt.(*types.StructType); ok && st.Nullable && lt == types.TNothing {
		return types.TBoolean
	}
	op := "Is"
	if e.Not {
		op = "IsNot"
	}
	for _, t := range []types.Type{lt, rt} {
		if !types.IsRef(t) {
			c.report("WB2131", e.OpSpan, "op", op, "type", t.String())
			return nil
		}
	}
	return types.TBoolean
}

// typeOfExpr checks "TypeOf x Is T". x must be a class or interface value or
// Nothing (WB2131 at x), and T a class or interface (WB2202 at T).
// resolveType records T in Info.TypeRefs. At run time the result is False
// for Nothing.
func (c *checker) typeOfExpr(e *ast.TypeOfExpr) types.Type {
	xt := c.expr(e.X)
	tt := c.resolveType(e.Type)
	if xt == nil || tt == nil {
		return nil
	}
	if !objectType(xt) && xt.Kind() != types.Nothing {
		c.report("WB2131", e.X.Span(), "op", "TypeOf", "type", xt.String())
		return nil
	}
	if !objectType(tt) {
		c.report("WB2202", e.Type.S, "name", tt.String())
		return nil
	}
	return types.TBoolean
}

// castExpr checks DirectCast, TryCast and CType and returns the target type.
// An invalid cast is WB2132 at the operand.
func (c *checker) castExpr(e *ast.CastExpr) types.Type {
	xt := c.expr(e.X)
	to := c.resolveType(e.Type)
	if xt == nil || to == nil {
		return nil
	}
	if e.Kind == ast.CastCType && (xt.Kind() == types.Scalar || to.Kind() == types.Scalar) && c.scalarCoerce(e.X, xt, to, true) {
		return to
	}
	if !c.castOK(e, xt, to) {
		c.report("WB2132", e.X.Span(), "cast", e.Kind.Title(), "from", xt.String(), "to", to.String())
		return nil
	}
	return to
}

// castOK applies section 4.7.
//   - Casting to the same type is always allowed; a constant stays constant.
//   - A class or interface target accepts Nothing (Convert to the target) or a
//     related class or interface value; lowering checks downcasts from the
//     CastExpr itself.
//   - TryCast allows nothing else.
//   - An enum target accepts an Integer, through DirectCast or CType; the value
//     is not checked.
//   - CType to a numeric type accepts a number, a Boolean or an enum, like the
//     C* functions.
//
// The enum and numeric casts record Info.Convert on the operand and fold
// constants.
func (c *checker) castOK(e *ast.CastExpr, xt, to types.Type) bool {
	switch {
	case types.Identical(xt, to):
		if v, ok := c.info.Consts[e.X]; ok {
			c.info.Consts[e] = v
		}
		return true
	case objectType(to):
		if xt.Kind() == types.Nothing {
			c.info.Convert[e.X] = to
			return true
		}
		return objectType(xt) && castRelated(xt, to)
	case e.Kind == ast.CastTry:
		return false
	case to.Kind() == types.Enum:
		if !types.Identical(xt, types.TInteger) {
			return false
		}
	case types.IsNumeric(to) && e.Kind == ast.CastCType:
		if !types.IsNumeric(xt) && xt.Kind() != types.Boolean && xt.Kind() != types.Enum {
			return false
		}
	default:
		return false
	}
	c.info.Convert[e.X] = to
	c.foldCast(e, to)
	return true
}

// castRelated reports whether a reference cast can succeed. Two classes must
// lie on one inheritance line; with an interface on either side, the cast may
// match at run time.
func castRelated(from, to types.Type) bool {
	fc, okF := from.(*types.ClassType)
	tc, okT := to.(*types.ClassType)
	if !okF || !okT {
		return true
	}
	return fc.DerivesFrom(tc) || tc.DerivesFrom(fc)
}

// foldCast folds an enum or numeric cast of a constant operand. Overflow is
// WB2113, as in the binary operators.
func (c *checker) foldCast(e *ast.CastExpr, to types.Type) {
	v, ok := c.info.Consts[e.X]
	if !ok {
		return
	}
	if v.Type != nil && v.Type.Kind() == types.Enum {
		v = types.ConstValue{Type: types.TInteger, I: v.I}
	}
	if to.Kind() == types.Enum {
		c.info.Consts[e] = types.ConstValue{Type: to, I: v.I}
		return
	}
	nv, err := types.Convert(v, to)
	if err != nil {
		c.foldError(e, err, to)
		return
	}
	c.info.Consts[e] = nv
}

// namedBuiltinArgs reports WB2126 for each named argument of a builtin call,
// because builtins take positional arguments only (P4a-18). It then checks
// the argument values. The result is true when any argument was named.
func (c *checker) namedBuiltinArgs(name *ast.Ident, args []ast.Expr) bool {
	found := false
	for _, x := range args {
		if na, ok := x.(*ast.NamedArg); ok && na.Name != nil {
			c.report("WB2126", na.Name.S, "proc", name.Name, "name", na.Name.Name)
			found = true
		}
	}
	if found {
		c.exprs(args)
	}
	return found
}

// enumArgs lets CInt, CLng, CSng and CDbl take an enum value (section 4.6).
// The argument is converted to Integer first, and overload resolution sees
// Integer.
func (c *checker) enumArgs(b *builtins.Builtin, args []ast.Expr, ts []types.Type) {
	switch strings.ToUpper(b.Name) {
	case "CINT", "CLNG", "CSNG", "CDBL":
	default:
		return
	}
	for i, t := range ts {
		if t != nil && t.Kind() == types.Enum {
			c.info.Convert[args[i]] = types.TInteger
			ts[i] = types.TInteger
		}
	}
}
