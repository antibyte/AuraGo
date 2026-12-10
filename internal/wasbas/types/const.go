package types

import (
	"errors"
	"math"
	"strconv"
	"unicode/utf16"
)

// ConstValue is a typed constant with exact runtime semantics:
// Integer, Long, Boolean and enum values in I (Integer sign-extended, Boolean -1/0), Single (a float32 value) and Double in F, String in S.
type ConstValue struct {
	Type Type
	I    int64
	F    float64
	S    string
}

// Folding errors. Sema maps ErrOverflow to WB2113, ErrDivZero to WB2114 and
// ErrNotConst to "not constant".
var (
	ErrOverflow = errors.New("constant overflow")
	ErrDivZero  = errors.New("constant division by zero")
	ErrMismatch = errors.New("constant type mismatch")
	ErrNotConst = errors.New("not a foldable constant")
)

// Op is a folding operator. Values 1..21 equal ast.BinaryOp (OpAdd = BinAdd ...
// OpOrElse = BinOrElse); OpNeg, OpPlus and OpNot are the unary operators.
type Op uint8

const (
	OpAdd Op = iota + 1
	OpSub
	OpMul
	OpDiv
	OpIntDiv
	OpMod
	OpPow
	OpConcat
	OpEq
	OpNe
	OpLt
	OpLe
	OpGt
	OpGe
	OpAnd
	OpOr
	OpXor
	OpEqv
	OpImp
	OpAndAlso
	OpOrElse
	OpNeg
	OpPlus
	OpNot
)

// NewInt makes an integer constant; Integer values wrap to 32 bits and the
// small kinds to their width.
func NewInt(t Type, v int64) ConstValue {
	if kindOf(t) == Integer {
		v = int64(int32(v))
	}
	return ConstValue{Type: t, I: wrapSmall(kindOf(t), v)}
}

// NewFloat makes a Single or Double constant; Single values round to float32.
func NewFloat(t Type, f float64) ConstValue {
	if kindOf(t) == Single {
		f = float64(float32(f))
	}
	return ConstValue{Type: t, F: f}
}

// NewBool makes a Boolean constant (-1 / 0).
func NewBool(b bool) ConstValue {
	if b {
		return ConstValue{Type: TBoolean, I: -1}
	}
	return ConstValue{Type: TBoolean}
}

// NewString makes a String constant.
func NewString(s string) ConstValue { return ConstValue{Type: TString, S: s} }

// String renders the value for messages and the symbol index.
func (c ConstValue) String() string {
	switch kindOf(c.Type) {
	case Integer, Long, Enum, Byte, SByte, Short, UShort:
		return strconv.FormatInt(c.I, 10)
	case Boolean:
		if c.I != 0 {
			return "True"
		}
		return "False"
	case Single:
		return strconv.FormatFloat(c.F, 'g', -1, 32)
	case Double:
		return strconv.FormatFloat(c.F, 'g', -1, 64)
	case String:
		return strconv.Quote(c.S)
	}
	return "invalid"
}

// Convert converts c to type to with runtime semantics: float to integer rounds
// half to even with the check.f2i range (ErrOverflow outside), Long to Integer is
// range-checked, Boolean converts to -1/0, Double to Single rounds once. String
// and numeric never convert (ErrMismatch), nor does anything to Boolean. An
// enum value converts like an Integer; only Integer and Long convert to an enum
// (range-checked to Integer).
func Convert(c ConstValue, to Type) (ConstValue, error) {
	if r, handled, err := convertSmall(c, to); handled {
		return r, err
	}
	from, dst := kindOf(c.Type), kindOf(to)
	if dst == Enum && from != Enum {
		if from != Integer && from != Long {
			return ConstValue{}, ErrMismatch
		}
		if c.I < math.MinInt32 || c.I > math.MaxInt32 {
			return ConstValue{}, ErrOverflow
		}
		return ConstValue{Type: to, I: c.I}, nil
	}
	if from == Enum && dst != Enum {
		from = Integer
	}
	if from == dst && from != Invalid {
		return ConstValue{Type: to, I: c.I, F: c.F, S: c.S}, nil
	}
	switch dst {
	case Integer, Long:
		switch from {
		case Integer, Long, Boolean:
			if dst == Integer && (c.I < math.MinInt32 || c.I > math.MaxInt32) {
				return ConstValue{}, ErrOverflow
			}
			return ConstValue{Type: to, I: c.I}, nil
		case Single, Double:
			v, ok := floatToInt(c.F, dst)
			if !ok {
				return ConstValue{}, ErrOverflow
			}
			return ConstValue{Type: to, I: v}, nil
		}
	case Single:
		switch from {
		case Integer, Long, Boolean:
			return ConstValue{Type: to, F: float64(float32(c.I))}, nil
		case Double:
			return ConstValue{Type: to, F: float64(float32(c.F))}, nil
		}
	case Double:
		switch from {
		case Integer, Long, Boolean:
			return ConstValue{Type: to, F: float64(c.I)}, nil
		case Single:
			return ConstValue{Type: to, F: c.F}, nil
		}
	}
	return ConstValue{}, ErrMismatch
}

func floatToInt(x float64, dst Kind) (int64, bool) {
	if math.IsNaN(x) {
		return 0, false
	}
	if dst == Integer {
		if x < -2147483648.5 || x >= 2147483647.5 {
			return 0, false
		}
	} else if x < -9223372036854775808.0 || x >= 9223372036854775808.0 {
		return 0, false
	}
	return int64(math.RoundToEven(x)), true
}

// FoldUnary folds -x, +x and Not x on a numeric (Not: integer or Boolean) constant.
func FoldUnary(op Op, x ConstValue, checked bool) (ConstValue, error) {
	k := kindOf(x.Type)
	if isSmallKind(k) {
		return foldSmallUnary(op, x, checked)
	}
	switch op {
	case OpPlus:
		if IsNumeric(x.Type) {
			return x, nil
		}
	case OpNeg:
		switch k {
		case Integer:
			if checked && x.I == math.MinInt32 {
				return ConstValue{}, ErrOverflow
			}
			return NewInt(x.Type, -x.I), nil
		case Long:
			if checked && x.I == math.MinInt64 {
				return ConstValue{}, ErrOverflow
			}
			return ConstValue{Type: x.Type, I: -x.I}, nil
		case Single, Double:
			return NewFloat(x.Type, -x.F), nil
		}
	case OpNot:
		if k == Integer || k == Long || k == Boolean {
			return ConstValue{Type: x.Type, I: ^x.I}, nil
		}
	}
	return ConstValue{}, ErrMismatch
}

// FoldBinary folds x op y. Apart from OpConcat, both operands must already have the
// operation type chosen by sema (identical types; floats for OpDiv and OpPow,
// integers for OpIntDiv and OpMod, Booleans for OpAndAlso/OpOrElse).
func FoldBinary(op Op, x, y ConstValue, checked bool) (ConstValue, error) {
	if op == OpConcat {
		return foldConcat(x, y)
	}
	if !Identical(x.Type, y.Type) {
		return ConstValue{}, ErrMismatch
	}
	k := kindOf(x.Type)
	if isSmallKind(k) {
		return foldSmall(op, x, y, checked)
	}
	switch op {
	case OpEq, OpNe, OpLt, OpLe, OpGt, OpGe:
		return foldCompare(op, x, y)
	case OpAdd, OpSub, OpMul:
		if k == String && op == OpAdd {
			return NewString(x.S + y.S), nil
		}
		return foldArith(op, x, y, checked)
	case OpDiv:
		switch k {
		case Single:
			return ConstValue{Type: x.Type, F: float64(float32(float32(x.F) / float32(y.F)))}, nil
		case Double:
			return ConstValue{Type: x.Type, F: float64(x.F / y.F)}, nil
		}
	case OpIntDiv, OpMod:
		return foldIntDiv(op, x, y, checked)
	case OpPow:
		if k == Double {
			return foldPow(x, y)
		}
	case OpAnd, OpOr, OpXor, OpEqv, OpImp:
		if k == Integer || k == Long || k == Boolean {
			return ConstValue{Type: x.Type, I: bits(op, x.I, y.I)}, nil
		}
	case OpAndAlso:
		if k == Boolean {
			return NewBool(x.I != 0 && y.I != 0), nil
		}
	case OpOrElse:
		if k == Boolean {
			return NewBool(x.I != 0 || y.I != 0), nil
		}
	}
	return ConstValue{}, ErrMismatch
}

func foldArith(op Op, x, y ConstValue, checked bool) (ConstValue, error) {
	switch kindOf(x.Type) {
	case Integer, Long:
		a, b := x.I, y.I
		var r int64
		switch op {
		case OpAdd:
			r = a + b
		case OpSub:
			r = a - b
		default:
			r = a * b
		}
		if kindOf(x.Type) == Integer {
			if checked && (r < math.MinInt32 || r > math.MaxInt32) {
				return ConstValue{}, ErrOverflow
			}
			return NewInt(x.Type, r), nil
		}
		if checked && longOverflows(op, a, b) {
			return ConstValue{}, ErrOverflow
		}
		return ConstValue{Type: x.Type, I: r}, nil
	case Single:
		a, b := float32(x.F), float32(y.F)
		var r float32
		switch op {
		case OpAdd:
			r = float32(a + b)
		case OpSub:
			r = float32(a - b)
		default:
			r = float32(a * b)
		}
		return ConstValue{Type: x.Type, F: float64(r)}, nil
	case Double:
		var r float64
		switch op {
		case OpAdd:
			r = float64(x.F + y.F)
		case OpSub:
			r = float64(x.F - y.F)
		default:
			r = float64(x.F * y.F)
		}
		return ConstValue{Type: x.Type, F: r}, nil
	}
	return ConstValue{}, ErrMismatch
}

func longOverflows(op Op, a, b int64) bool {
	switch op {
	case OpAdd:
		return (b > 0 && a > math.MaxInt64-b) || (b < 0 && a < math.MinInt64-b)
	case OpSub:
		return (b < 0 && a > math.MaxInt64+b) || (b > 0 && a < math.MinInt64+b)
	}
	if a == 0 || b == 0 {
		return false
	}
	r := a * b
	return r/a != b || (a == -1 && b == math.MinInt64)
}

func foldIntDiv(op Op, x, y ConstValue, checked bool) (ConstValue, error) {
	k := kindOf(x.Type)
	if k != Integer && k != Long {
		return ConstValue{}, ErrMismatch
	}
	if y.I == 0 {
		return ConstValue{}, ErrDivZero
	}
	if y.I == -1 {
		if op == OpMod {
			return ConstValue{Type: x.Type}, nil
		}
		isMin := (k == Integer && x.I == math.MinInt32) || (k == Long && x.I == math.MinInt64)
		if checked && isMin {
			return ConstValue{}, ErrOverflow
		}
		return NewInt(x.Type, -x.I), nil
	}
	if op == OpMod {
		return ConstValue{Type: x.Type, I: x.I % y.I}, nil
	}
	return ConstValue{Type: x.Type, I: x.I / y.I}, nil
}

// foldPow folds Double ^ Double only when every pow algorithm agrees: an integer
// base, an integer exponent 0..64 and |result| <= 2^53 at every step.
func foldPow(x, y ConstValue) (ConstValue, error) {
	if y.F != math.Trunc(y.F) || y.F < 0 || y.F > 64 || x.F != math.Trunc(x.F) {
		return ConstValue{}, ErrNotConst
	}
	r := 1.0
	for i := 0; i < int(y.F); i++ {
		r = float64(r * x.F)
		if math.Abs(r) > 1<<53 {
			return ConstValue{}, ErrNotConst
		}
	}
	return ConstValue{Type: TDouble, F: r}, nil
}

func bits(op Op, a, b int64) int64 {
	switch op {
	case OpAnd:
		return a & b
	case OpOr:
		return a | b
	case OpXor:
		return a ^ b
	case OpEqv:
		return ^(a ^ b)
	}
	return ^a | b
}

func concatText(c ConstValue) (string, error) {
	switch kindOf(c.Type) {
	case String:
		return c.S, nil
	case Integer, Long, Enum, Byte, SByte, Short, UShort:
		return strconv.FormatInt(c.I, 10), nil
	case Boolean:
		if c.I != 0 {
			return "True", nil
		}
		return "False", nil
	case Single, Double:
		return "", ErrNotConst
	}
	return "", ErrMismatch
}

func foldConcat(x, y ConstValue) (ConstValue, error) {
	a, err := concatText(x)
	if err != nil {
		return ConstValue{}, err
	}
	b, err := concatText(y)
	if err != nil {
		return ConstValue{}, err
	}
	return NewString(a + b), nil
}

// compareUTF16 compares ordinally by UTF-16 code unit.
func compareUTF16(a, b string) int {
	ua, ub := utf16.Encode([]rune(a)), utf16.Encode([]rune(b))
	for i := 0; i < len(ua) && i < len(ub); i++ {
		if ua[i] != ub[i] {
			if ua[i] < ub[i] {
				return -1
			}
			return 1
		}
	}
	switch {
	case len(ua) < len(ub):
		return -1
	case len(ua) > len(ub):
		return 1
	}
	return 0
}

func foldCompare(op Op, x, y ConstValue) (ConstValue, error) {
	var c int
	switch kindOf(x.Type) {
	case String:
		c = compareUTF16(x.S, y.S)
	case Integer, Long, Boolean, Enum:
		switch {
		case x.I < y.I:
			c = -1
		case x.I > y.I:
			c = 1
		}
	case Single, Double:
		if math.IsNaN(x.F) || math.IsNaN(y.F) {
			return NewBool(op == OpNe), nil
		}
		switch {
		case x.F < y.F:
			c = -1
		case x.F > y.F:
			c = 1
		}
	default:
		return ConstValue{}, ErrMismatch
	}
	switch op {
	case OpEq:
		return NewBool(c == 0), nil
	case OpNe:
		return NewBool(c != 0), nil
	case OpLt:
		return NewBool(c < 0), nil
	case OpLe:
		return NewBool(c <= 0), nil
	case OpGt:
		return NewBool(c > 0), nil
	}
	return NewBool(c >= 0), nil
}
