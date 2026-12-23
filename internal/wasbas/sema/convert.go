package sema

import (
	"math"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/source"
	"aurago/internal/wasbas/types"
)

// convCtx selects the mismatch diagnostic: WB2104 for assignments and
// initializers, WB2101 for arguments, bounds, subscripts and return values.
type convCtx uint8

const (
	ctxAssign convCtx = iota + 1
	ctxConvert
)

func bad(t types.Type) bool { return t == nil || t == types.TInvalid }

// coerce checks the implicit conversion of the checked expression e (natural
// type from) to type to and records Info.Convert. Numeric widening is implicit.
// A constant may narrow when its value fits (P0-15), otherwise WB2113. Float to
// integer rounds half to even with WB3101. Any other non-constant narrowing is
// WB2105, and everything else must be identical. It returns false after
// reporting an error.
func (c *checker) coerce(e ast.Expr, from, to types.Type, ctx convCtx) bool {
	if bad(from) || bad(to) {
		return false
	}
	if types.Identical(from, to) {
		return true
	}
	if st, ok := to.(*types.StructType); ok && st.Nullable {
		if from == types.TNothing || types.Widens(from, st.Fields[1].Type) {
			c.info.Convert[e] = to
			return true
		}
		c.mismatch(e.Span(), from, to, ctx)
		return false
	}
	if from.Kind() == types.Scalar || to.Kind() == types.Scalar {
		if c.scalarCoerce(e, from, to, false) {
			return true
		}
		c.mismatch(e.Span(), from, to, ctx)
		return false
	}
	if ok, handled := c.refCoerce(e, from, to, ctx); handled {
		return ok
	}
	if ok, handled := c.qbCoerce(e, from, to); handled {
		return ok
	}
	if !types.IsNumeric(from) || !types.IsNumeric(to) {
		c.mismatch(e.Span(), from, to, ctx)
		return false
	}
	if !types.Widens(from, to) {
		if v, ok := c.info.Consts[e]; ok {
			if _, err := types.Convert(v, to); err != nil {
				c.report("WB2113", e.Span(), "type", to.String())
				return false
			}
			if types.IsFloat(from) && types.IsInteger(to) && v.F != math.Trunc(v.F) {
				c.roundWarning(e.Span(), from, to)
			}
		} else if !c.narrow(e.Span(), from, to) {
			return false
		}
	}
	c.info.Convert[e] = to
	return true
}

// narrow handles a non-constant narrowing: float to integer warns WB3101 and is
// allowed; anything else is WB2105.
func (c *checker) narrow(span source.Span, from, to types.Type) bool {
	if types.IsFloat(from) && types.IsInteger(to) {
		c.roundWarning(span, from, to)
		return true
	}
	c.report("WB2105", span, "from", from.String(), "to", to.String(), "fn", convFn(to))
	return false
}

// convertResult checks a value of type from that has no expression of its own
// (the result of a compound assignment) against the target type to.
func (c *checker) convertResult(span source.Span, from, to types.Type) bool {
	if bad(from) || bad(to) {
		return false
	}
	if types.Widens(from, to) {
		return true
	}
	if types.IsNumeric(from) && types.IsNumeric(to) {
		return c.narrow(span, from, to)
	}
	c.mismatch(span, from, to, ctxAssign)
	return false
}

func (c *checker) mismatch(span source.Span, from, to types.Type, ctx convCtx) {
	code := "WB2101"
	if ctx == ctxAssign {
		code = "WB2104"
	}
	c.report(diagCode(code), span, "from", from.String(), "to", to.String())
}

func (c *checker) roundWarning(span source.Span, from, to types.Type) {
	c.report("WB3101", span, "from", from.String(), "to", to.String())
}

// convFn names the explicit conversion function suggested by WB2105.
func convFn(to types.Type) string {
	switch to.Kind() {
	case types.Byte:
		return "CByte"
	case types.SByte:
		return "CSByte"
	case types.Short:
		return "CShort"
	case types.UShort:
		return "CUShort"
	case types.Integer:
		return "CInt"
	case types.Long:
		return "CLng"
	case types.Single:
		return "CSng"
	}
	return "CDbl"
}
