package sema

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/types"
	"strconv"
)

// Verify constant conversions at the source. Dynamic conversions perform
// the same range and syntax checks through the runtime ABI.
func (c *checker) scalarCoerce(e ast.Expr, from, to types.Type, explicit bool) bool {
	if types.Identical(from, to) {
		return true
	}
	if to == types.TString && from.Kind() == types.Scalar && (explicit || from == types.TChar) {
		c.info.Convert[e] = to
		return true
	}
	if to.Kind() != types.Scalar {
		return false
	}
	val, literal := c.info.Consts[e]
	switch {
	case from == types.TString:
		if !explicit && (!literal || types.ExactNumber(to)) {
			return false
		}
	case types.ExactNumber(to) && (types.IsNumeric(from) || types.ExactNumber(from)):
		if !explicit && !literal && from.Kind() == types.Scalar && !(from == types.TUInteger && to == types.TULong || to == types.TDecimal) {
			return false
		}
	default:
		return false
	}
	if literal {
		text := val.S
		if types.IsFloat(val.Type) {
			text = strconv.FormatFloat(val.F, 'g', -1, 64)
		}
		if types.IsInteger(val.Type) {
			text = strconv.FormatInt(val.I, 10)
		}
		if types.ScalarOp(to.String(), "cast", text, "") == "" {
			return false
		}
	}
	c.info.Convert[e] = to
	return true
}

func scalarOperands(op ast.BinaryOp, a, b types.Type) (types.Type, types.Type, bool) {
	if op == ast.BinConcat && concatable(a) && concatable(b) {
		return nil, types.TString, true
	}
	t := a
	if a.Kind() != types.Scalar {
		t = b
	}
	if a != b {
		if !(types.ExactNumber(a) || types.IsNumeric(a)) || !(types.ExactNumber(b) || types.IsNumeric(b)) {
			return nil, nil, false
		}
		if a == types.TDecimal || b == types.TDecimal {
			t = types.TDecimal
		} else if a == types.TULong || b == types.TULong {
			t = types.TULong
		}
	}
	switch op {
	case ast.BinEq, ast.BinNe, ast.BinGe, ast.BinLe, ast.BinLt, ast.BinGt:
		return t, types.TBoolean, true
	case ast.BinAdd, ast.BinSub, ast.BinMul, ast.BinIntDiv, ast.BinMod:
		if types.ExactNumber(t) {
			return t, t, true
		}
	case ast.BinDiv:
		if types.ExactNumber(t) {
			return types.TDecimal, types.TDecimal, true
		}
	}
	return nil, nil, false
}
