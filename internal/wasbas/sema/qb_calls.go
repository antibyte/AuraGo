package sema

import (
	"math"
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/types"
)

// QB literals, operators, conversions and calls (P4b-8, P4b-10, B.4).

// qbIntLit types a QB integer literal (P4b-8): Short when it fits 16 bits,
// else Integer (32 bits), else Double. The suffixes '%' and '&' force Short
// and Integer; their magnitudes 32768 and 2^31 are valid only after a unary
// minus (minLit), anywhere else WB2113. &H, &O and &B literals up to &HFFFF
// are Short and up to &HFFFFFFFF Integer, read as two's complement ('&'
// forces Integer).
func (c *checker) qbIntLit(e *ast.IntLit) types.Type {
	v := e.Value
	switch e.Suffix {
	case '!':
		return c.constant(e, types.NewFloat(types.TSingle, float64(v)))
	case '#':
		return c.constant(e, types.NewFloat(types.TDouble, float64(v)))
	}
	if strings.HasPrefix(e.Text, "&") {
		switch {
		case e.Suffix != '&' && v <= math.MaxUint16:
			return c.constant(e, types.NewInt(types.TShort, int64(int16(uint16(v)))))
		case v <= math.MaxUint32:
			return c.constant(e, types.NewInt(types.TInteger, int64(int32(uint32(v)))))
		}
		c.report("WB2113", e.S, "type", "Integer")
		return nil
	}
	switch {
	case e.Suffix == '%' && v > math.MaxInt16:
		c.report("WB2113", e.S, "type", "Short")
		return nil
	case e.Suffix == '&' && v > math.MaxInt32:
		c.report("WB2113", e.S, "type", "Integer")
		return nil
	case e.Suffix != '&' && v <= math.MaxInt16:
		return c.constant(e, types.NewInt(types.TShort, int64(v)))
	case v <= math.MaxInt32:
		return c.constant(e, types.NewInt(types.TInteger, int64(v)))
	}
	return c.constant(e, types.NewFloat(types.TDouble, float64(v)))
}

// minLit recognises the literal magnitudes that are valid only when negated:
// in QB files 32768% and 2147483648&, elsewhere minLiteral's.
func (c *checker) minLit(lit *ast.IntLit) (types.Type, types.ConstValue, bool) {
	if !c.qbAt(lit.S) {
		return minLiteral(lit)
	}
	switch {
	case strings.HasPrefix(lit.Text, "&"):
	case lit.Suffix == '%' && lit.Value == 1<<15:
		return types.TShort, types.NewInt(types.TShort, math.MinInt16), true
	case lit.Suffix == '&' && lit.Value == 1<<31:
		return types.TInteger, types.NewInt(types.TInteger, math.MinInt32), true
	}
	return nil, types.ConstValue{}, false
}

// qbFloatLit types a QB float literal (P4b-8): Single with '!' or with at most
// seven significant digits and no D exponent, else Double.
func (c *checker) qbFloatLit(e *ast.FloatLit) types.Type {
	if e.Suffix == '!' || (e.Suffix == 0 && singleText(e.Text)) {
		return c.constant(e, types.NewFloat(types.TSingle, e.Value))
	}
	return c.constant(e, types.NewFloat(types.TDouble, e.Value))
}

// singleText reports a literal text with at most seven significant digits
// (leading zeros do not count) and no D exponent.
func singleText(text string) bool {
	digits, lead := 0, true
	for i := 0; i < len(text); i++ {
		ch := text[i]
		switch {
		case ch == 'd' || ch == 'D':
			return false
		case ch == 'e' || ch == 'E':
			return digits <= 7
		case ch == '0' && lead:
		case ch >= '0' && ch <= '9':
			lead = false
			digits++
		}
	}
	return digits <= 7
}

// qbBinaryTypes is binaryTypes in a QB file (B.4): '/' and '^' compute in
// Single unless an operand is Double, and comparisons give Short -1/0.
func qbBinaryTypes(op ast.BinaryOp, l, r types.Type) (opType, result types.Type, ok bool) {
	switch op {
	case ast.BinDiv, ast.BinPow:
		if !types.IsNumeric(l) || !types.IsNumeric(r) {
			return nil, nil, false
		}
		if l.Kind() == types.Double || r.Kind() == types.Double {
			return types.TDouble, types.TDouble, true
		}
		return types.TSingle, types.TSingle, true
	case ast.BinEq, ast.BinNe, ast.BinLt, ast.BinLe, ast.BinGt, ast.BinGe:
		if opType, _, ok = binaryTypes(op, l, r); ok {
			return opType, types.TShort, true
		}
		return nil, nil, false
	}
	return binaryTypes(op, l, r)
}

// qbFoldCompare turns a folded QB comparison into its Short value -1/0.
func (c *checker) qbFoldCompare(e *ast.BinaryExpr) {
	switch e.Op {
	case ast.BinEq, ast.BinNe, ast.BinLt, ast.BinLe, ast.BinGt, ast.BinGe:
	default:
		return
	}
	if v, ok := c.info.Consts[e]; ok && v.Type.Kind() == types.Boolean {
		c.info.Consts[e] = types.NewInt(types.TShort, v.I)
	}
}

// qbCoerce is the QB part of coerce (B.4). A Boolean converts to any number as
// -1/0. A number narrows implicitly to a narrower number with no WB2105 or
// WB3101; a constant must still fit (WB2113). handled is false outside QB
// files and for the conversions that modern files decide the same way.
func (c *checker) qbCoerce(e ast.Expr, from, to types.Type) (ok, handled bool) {
	if !c.qbAt(e.Span()) || !types.IsNumeric(to) {
		return false, false
	}
	if from.Kind() != types.Boolean {
		if !types.IsNumeric(from) || types.Widens(from, to) {
			return false, false
		}
		if v, isConst := c.info.Consts[e]; isConst {
			if _, err := types.Convert(v, to); err != nil {
				c.report("WB2113", e.Span(), "type", to.String())
				return false, true
			}
		}
	}
	c.info.Convert[e] = to
	return true, true
}

// qbCallExpr checks "name(args)" in a QB file (handled true, B.4). The result
// is one of:
//   - a call;
//   - an element of an array (a new name with arguments creates the array
//     implicitly);
//   - "a()" naming a whole array (Info.ArrayArgs);
//   - WB4106 for a variable that is not an array.
//
// A constant or type name takes the modern path (handled false).
func (c *checker) qbCallExpr(e *ast.CallExpr, id *ast.Ident) (types.Type, bool) {
	if !c.qbAt(id.S) {
		return nil, false
	}
	sym := c.lookupIdent(id)
	if sym == nil {
		if len(e.Args) > 0 {
			sym = c.qbMissing(id, len(e.Args))
		} else if !c.qbWord(id) {
			c.report("WB2001", id.S, "name", id.Name)
		}
		if sym == nil {
			c.exprs(e.Args)
			return nil, true
		}
	}
	if callable(sym) {
		c.info.Uses[id] = sym
		return c.call(e, id, sym, e.Args, true), true
	}
	if sym.Kind != SymVar && sym.Kind != SymParam && sym.Kind != SymResult {
		return nil, false
	}
	at, isArray := sym.Type.(*types.ArrayType)
	if !isArray {
		if sym.Type != nil {
			c.report("WB4106", id.S, "name", id.Name)
		}
		c.exprs(e.Args)
		return nil, true
	}
	if c.expr(id) == nil {
		c.exprs(e.Args)
		return nil, true
	}
	if len(e.Args) == 0 {
		c.info.ArrayArgs[e] = sym
		return at, true
	}
	return c.index(e, at), true
}
