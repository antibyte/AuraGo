package sema

import (
	"errors"
	"fmt"
	"math"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/types"
)

// expr checks e and returns its natural type, or nil after an error (errors are
// reported once; nil operands suppress follow-up diagnostics).
func (c *checker) expr(e ast.Expr) types.Type {
	if e == nil {
		return nil
	}
	for _, h := range exprHandlers {
		if t, ok := h(c, e); ok {
			return c.record(e, t)
		}
	}
	var t types.Type
	switch e := e.(type) {
	case *ast.IntLit:
		t = c.intLit(e)
	case *ast.FloatLit:
		t = c.floatLit(e)
	case *ast.StringLit:
		t = c.constant(e, types.NewString(e.Value))
	case *ast.BoolLit:
		t = c.constant(e, types.NewBool(e.Value))
	case *ast.ParenExpr:
		t = c.expr(e.X)
		if v, ok := c.info.Consts[e.X]; ok && t != nil {
			c.info.Consts[e] = v
		}
	case *ast.UnaryExpr:
		t = c.unary(e)
	case *ast.BinaryExpr:
		t = c.binary(e)
	case *ast.SelectorExpr:
		t = c.selector(e)
	case *ast.Ident:
		t = c.ident(e)
	case *ast.BadExpr:
	default:
		c.internal(e.Span(), fmt.Sprintf("no checker for %T", e))
	}
	return c.record(e, t)
}

// record stores the natural type of e. A fixed string (CR-B7) is recorded as
// its FixedStringType with Convert String, and reads as String.
func (c *checker) record(e ast.Expr, t types.Type) types.Type {
	if bad(t) {
		return nil
	}
	if at, ok := t.(*types.ArrayType); ok && c.eventArrays[at] && e != c.eventTarget {
		c.report("WB1031", e.Span(), "member", "Event", "container", "a value expression")
		return nil
	}
	c.info.Types[e] = t
	if t.Kind() == types.FixedString {
		c.info.Convert[e] = types.TString
		return types.TString
	}
	return t
}

func (c *checker) constant(e ast.Expr, v types.ConstValue) types.Type {
	c.info.Consts[e] = v
	return v.Type
}

// ident types a variable, parameter, result variable or constant (user or
// builtin). Procedures and builtin functions are claimed earlier by the call
// handler.
func (c *checker) ident(id *ast.Ident) types.Type {
	sym := c.resolve(id)
	if sym == nil {
		return nil
	}
	switch sym.Kind {
	case SymVar, SymParam, SymResult:
		c.use(sym)
		return sym.Type
	case SymConst, SymBuiltin:
		if sym.Const == nil && sym.Kind == SymConst && diag.HasErrors(c.diags) {
			// The Const's initializer failed and its declaration already reported
			// the error; a use adds nothing (P2-2). A nil value without any error
			// stays an internal error below.
			c.use(sym)
			return nil
		}
		if sym.Const == nil {
			break
		}
		c.use(sym)
		c.info.Consts[id] = *sym.Const
		return sym.Type
	}
	c.internal(id.S, "no checker for a call of "+id.Name)
	return nil
}

// intLit types an integer literal (P0-14): Integer if it fits in 32 bits, else
// Long, while the suffixes % & ! # force Integer, Long, Single and Double. The
// magnitudes 2^31 (with %) and 2^63 are valid only directly after a unary minus
// (see unary); anywhere else they are WB2113.
func (c *checker) intLit(e *ast.IntLit) types.Type {
	if c.qbAt(e.S) {
		return c.qbIntLit(e)
	}
	switch e.Suffix {
	case '!':
		return c.constant(e, types.NewFloat(types.TSingle, float64(float32(e.Value))))
	case '#':
		return c.constant(e, types.NewFloat(types.TDouble, float64(e.Value)))
	case '%':
		if e.Value <= math.MaxInt32 {
			return c.constant(e, types.NewInt(types.TInteger, int64(e.Value)))
		}
		c.report("WB2113", e.S, "type", "Integer")
		return nil
	}
	if e.Suffix == 0 && e.Value <= math.MaxInt32 {
		return c.constant(e, types.NewInt(types.TInteger, int64(e.Value)))
	}
	if e.Value <= math.MaxInt64 {
		return c.constant(e, types.NewInt(types.TLong, int64(e.Value)))
	}
	c.report("WB2113", e.S, "type", "Long")
	return nil
}

func (c *checker) floatLit(e *ast.FloatLit) types.Type {
	if c.qbAt(e.S) {
		return c.qbFloatLit(e)
	}
	if e.Suffix == '!' {
		return c.constant(e, types.NewFloat(types.TSingle, e.Value))
	}
	return c.constant(e, types.NewFloat(types.TDouble, e.Value))
}

// minLiteral recognises the literal magnitudes that are only valid when negated.
func minLiteral(lit *ast.IntLit) (types.Type, types.ConstValue, bool) {
	switch {
	case lit.Suffix == '%' && lit.Value == 1<<31:
		return types.TInteger, types.NewInt(types.TInteger, math.MinInt32), true
	case (lit.Suffix == 0 || lit.Suffix == '&') && lit.Value == 1<<63:
		return types.TLong, types.NewInt(types.TLong, math.MinInt64), true
	}
	return nil, types.ConstValue{}, false
}

func bitwise(t types.Type) bool { return types.IsInteger(t) || t.Kind() == types.Boolean }

// concatable reports the types that '&' and Print format: numbers, Booleans,
// strings and enums (shown as their number, section 4.6).
func concatable(t types.Type) bool {
	if st, ok := t.(*types.StructType); ok && st.Nullable {
		return concatable(st.Fields[1].Type)
	}
	return t.Kind() == types.Scalar || types.IsNumeric(t) || t.Kind() == types.Boolean || t.Kind() == types.String || t.Kind() == types.Enum
}

func intOf(t types.Type) types.Type {
	if t.Kind() == types.Boolean {
		return types.TInteger
	}
	return t
}

func (c *checker) unary(e *ast.UnaryExpr) types.Type {
	if lit, ok := e.X.(*ast.IntLit); ok && e.Op == ast.UnaryNeg {
		if t, v, isMin := c.minLit(lit); isMin {
			c.info.Types[lit] = t
			return c.constant(e, v)
		}
	}
	xt := c.expr(e.X)
	if xt == nil {
		return nil
	}
	if res, found := c.userOperator(e.Op.Symbol(), true, []ast.Expr{e.X}, []types.Type{xt}, e.S); found {
		if res == nil {
			return nil
		}
		c.info.Calls[e] = res
		return res.Result
	}
	var op types.Op
	switch e.Op {
	case ast.UnaryNot:
		if bitwise(xt) {
			op = types.OpNot
		}
	case ast.UnaryNeg:
		if types.IsNumeric(xt) {
			op = types.OpNeg
		}
	case ast.UnaryPlus:
		if types.IsNumeric(xt) {
			op = types.OpPlus
		}
	}
	if op == 0 {
		c.report("WB2103", e.S, "op", e.Op.Symbol(), "type", xt.String())
		return nil
	}
	if v, ok := c.info.Consts[e.X]; ok {
		r, err := types.FoldUnary(op, v, c.opts.Checked)
		if err != nil {
			c.foldError(e, err, xt)
		} else {
			c.info.Consts[e] = r
		}
	}
	return xt
}

// binaryTypes applies P0-16. It returns the operation type the operands are
// converted to (nil for '&', which formats each operand with Str) and the
// result type.
func binaryTypes(op ast.BinaryOp, l, r types.Type) (opType, result types.Type, ok bool) {
	if l.Kind() == types.Scalar || r.Kind() == types.Scalar {
		return scalarOperands(op, l, r)
	}
	numeric := types.IsNumeric(l) && types.IsNumeric(r)
	lk, rk := l.Kind(), r.Kind()
	switch op {
	case ast.BinAdd, ast.BinSub, ast.BinMul:
		if op == ast.BinAdd && lk == types.String && rk == types.String {
			return types.TString, types.TString, true
		}
		if numeric {
			p := types.Promote(l, r)
			return p, p, true
		}
	case ast.BinDiv:
		if numeric && lk == types.Single && rk == types.Single {
			return types.TSingle, types.TSingle, true
		}
		if numeric {
			return types.TDouble, types.TDouble, true
		}
	case ast.BinIntDiv, ast.BinMod:
		if numeric && types.IsInteger(l) && types.IsInteger(r) {
			p := types.Promote(l, r) // CR-B14: Integer\Integer stays Integer, Short\Short is Short
			return p, p, true
		}
		if numeric {
			return types.TLong, types.TLong, true
		}
	case ast.BinPow:
		if numeric {
			return types.TDouble, types.TDouble, true
		}
	case ast.BinConcat:
		if concatable(l) && concatable(r) {
			return nil, types.TString, true
		}
	case ast.BinEq, ast.BinNe, ast.BinLt, ast.BinLe, ast.BinGt, ast.BinGe:
		if numeric {
			return types.Promote(l, r), types.TBoolean, true
		}
		if lk == rk && (lk == types.String || lk == types.Boolean) {
			return l, types.TBoolean, true
		}
		if lk == types.Enum && types.Identical(l, r) {
			return l, types.TBoolean, true
		}
	case ast.BinAnd, ast.BinOr, ast.BinXor, ast.BinEqv, ast.BinImp:
		if lk == types.Boolean && rk == types.Boolean {
			return types.TBoolean, types.TBoolean, true
		}
		if bitwise(l) && bitwise(r) {
			p := types.Promote(intOf(l), intOf(r))
			return p, p, true
		}
	case ast.BinAndAlso, ast.BinOrElse:
		if lk == types.Boolean && rk == types.Boolean {
			return types.TBoolean, types.TBoolean, true
		}
	case ast.BinShl, ast.BinShr:
		if types.IsInteger(l) && types.IsInteger(r) {
			p := types.Promote(l, r)
			return p, p, p != nil
		}
	}
	return nil, nil, false
}

func (c *checker) binary(e *ast.BinaryExpr) types.Type {
	lt, rt := c.expr(e.X), c.expr(e.Y)
	if lt == nil || rt == nil {
		return nil
	}
	if res, found := c.userOperator(e.Op.Symbol(), false, []ast.Expr{e.X, e.Y}, []types.Type{lt, rt}, e.OpSpan); found {
		if res == nil {
			return nil
		}
		c.info.Calls[e] = res
		return res.Result
	}
	opType, result, ok := binaryTypes(e.Op, lt, rt)
	qb := c.qbAt(e.OpSpan)
	if qb {
		opType, result, ok = qbBinaryTypes(e.Op, lt, rt)
	}
	if !ok {
		c.report("WB2102", e.OpSpan, "op", e.Op.Symbol(), "left", lt.String(), "right", rt.String())
		return nil
	}
	if opType != nil {
		c.convertOperand(e.X, lt, opType)
		c.convertOperand(e.Y, rt, opType)
	}
	if lt.Kind() == types.Scalar || rt.Kind() == types.Scalar {
		return result
	}
	if e.Op == ast.BinShl || e.Op == ast.BinShr {
		c.foldShift(e, opType)
	} else {
		c.fold(e, opType, result)
	}
	if qb {
		c.qbFoldCompare(e)
	}
	return result
}

func (c *checker) convertOperand(x ast.Expr, t, to types.Type) {
	if !types.Identical(t, to) {
		c.info.Convert[x] = to
	}
}

// fold folds a binary expression whose operands are both constant, with the
// runtime semantics of types.FoldBinary under the current Option Checked.
func (c *checker) fold(e *ast.BinaryExpr, opType, result types.Type) {
	x, okX := c.info.Consts[e.X]
	y, okY := c.info.Consts[e.Y]
	if !okX || !okY {
		return
	}
	if opType != nil {
		var err error
		if x, err = types.Convert(x, opType); err != nil {
			c.foldError(e, err, opType)
			return
		}
		if y, err = types.Convert(y, opType); err != nil {
			c.foldError(e, err, opType)
			return
		}
	}
	r, err := types.FoldBinary(types.Op(e.Op), x, y, c.opts.Checked)
	if err != nil {
		c.foldError(e, err, result)
		return
	}
	c.info.Consts[e] = r
}

// foldError maps a folding error: overflow is WB2113, division by zero WB2114;
// anything else leaves the expression non-constant.
func (c *checker) foldError(e ast.Expr, err error, t types.Type) {
	switch {
	case errors.Is(err, types.ErrOverflow):
		c.report("WB2113", e.Span(), "type", t.String())
	case errors.Is(err, types.ErrDivZero):
		c.report("WB2114", e.Span())
	}
}

// selector types x.field (WB2111 if x is not a TYPE, WB2110 for an unknown field).
func (c *checker) selector(e *ast.SelectorExpr) types.Type {
	if sym, handled := c.qualifiedSym(e); handled {
		if sym == nil {
			return nil
		}
		return c.qualifiedValue(e, sym)
	}
	xt := c.expr(e.X)
	if xt == nil {
		return nil
	}
	st, ok := xt.(*types.StructType)
	if !ok {
		c.report("WB2111", e.S, "type", xt.String())
		return nil
	}
	f := st.Field(e.Sel.Name)
	if f == nil {
		c.report("WB2110", e.Sel.S, "type", st.Name, "field", e.Sel.Name)
		return nil
	}
	c.info.Fields[e] = f
	return f.Type
}
