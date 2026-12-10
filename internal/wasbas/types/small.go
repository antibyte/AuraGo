package types

import "math"

// The small integer types of P4b-7 (Part 0 section 6.1). They exist in both
// dialects; QB's INTEGER is Short.
var (
	TByte   Type = &Basic{Byte, "Byte"}
	TSByte  Type = &Basic{SByte, "SByte"}
	TShort  Type = &Basic{Short, "Short"}
	TUShort Type = &Basic{UShort, "UShort"}
)

func isSmallKind(k Kind) bool { return k == Byte || k == SByte || k == Short || k == UShort }

// IsSmallInt reports Byte, SByte, Short or UShort.
func IsSmallInt(t Type) bool { return isSmallKind(kindOf(t)) }

// IntRange returns the value range of an integer type: Integer, Long and the
// four small kinds. Any other type gives (0, 0).
func IntRange(t Type) (lo, hi int64) {
	switch kindOf(t) {
	case Byte:
		return 0, math.MaxUint8
	case SByte:
		return math.MinInt8, math.MaxInt8
	case Short:
		return math.MinInt16, math.MaxInt16
	case UShort:
		return 0, math.MaxUint16
	case Integer:
		return math.MinInt32, math.MaxInt32
	case Long:
		return math.MinInt64, math.MaxInt64
	}
	return 0, 0
}

// NarrowKind is the ir.NarrowKind range code of a small type (P4b-10): 1 SByte,
// 2 Byte, 3 Short, 4 UShort; 0 for every other type.
func NarrowKind(t Type) int64 {
	switch kindOf(t) {
	case SByte:
		return 1
	case Byte:
		return 2
	case Short:
		return 3
	case UShort:
		return 4
	}
	return 0
}

// wideNumeric reports Integer, Long, Single and Double: the types every small
// kind widens to.
func wideNumeric(k Kind) bool { return k == Integer || k == Long || k == Single || k == Double }

// smallWidens decides Widens when either side is a small kind (handled true):
// Byte widens to UShort and Short, SByte to Short, and every small kind to
// Integer, Long, Single and Double. No other type widens to a small kind.
func smallWidens(from, to Type) (ok, handled bool) {
	fk, tk := kindOf(from), kindOf(to)
	if !isSmallKind(fk) && !isSmallKind(tk) {
		return false, false
	}
	switch fk {
	case Byte:
		return tk == UShort || tk == Short || wideNumeric(tk), true
	case SByte:
		return tk == Short || wideNumeric(tk), true
	case Short, UShort:
		return wideNumeric(tk), true
	}
	return false, true
}

// smallPromote decides Promote when either operand is a small kind (handled
// true): a widening pair gives the wider type (the same kind gives that kind),
// Byte+SByte gives Short, and SByte+UShort or Short+UShort give Integer. With a
// float a small kind acts like Integer, which the widening pair already gives.
func smallPromote(a, b Type) (t Type, handled bool) {
	if !IsSmallInt(a) && !IsSmallInt(b) {
		return nil, false
	}
	ka, kb := kindOf(a), kindOf(b)
	switch {
	case !IsNumeric(a) || !IsNumeric(b):
		return nil, true
	case Widens(a, b):
		return b, true
	case Widens(b, a):
		return a, true
	case ka == Byte && kb == SByte, ka == SByte && kb == Byte:
		return TShort, true
	}
	return TInteger, true
}

// tieRank is the overload tie-break rank of P4b Part 0 section 6.6: Byte and
// SByte 0, Short and UShort 1, Integer 2, Long 3, Single 4, Double 5; -1 for
// every other type.
func tieRank(t Type) int {
	switch kindOf(t) {
	case Byte, SByte:
		return 0
	case Short, UShort:
		return 1
	case Integer:
		return 2
	case Long:
		return 3
	case Single:
		return 4
	case Double:
		return 5
	}
	return -1
}

// NarrowerOrEqual is the overload order of section 6.6: a widens to b, or both
// are numeric and a's tie-break rank is at most b's. For the P1 types it is
// exactly Widens.
func NarrowerOrEqual(a, b Type) bool {
	if Widens(a, b) {
		return true
	}
	ra, rb := tieRank(a), tieRank(b)
	return ra >= 0 && rb >= 0 && ra <= rb
}

// wrapSmall wraps v to the width of a small kind; other kinds keep v.
func wrapSmall(k Kind, v int64) int64 {
	switch k {
	case Byte:
		return int64(uint8(v))
	case SByte:
		return int64(int8(v))
	case Short:
		return int64(int16(v))
	case UShort:
		return int64(uint16(v))
	}
	return v
}

// convertSmall is Convert when either side is a small kind (handled true).
// Integer, Long, Boolean, enum and small values convert to a small kind inside
// its IntRange, floats after rounding half to even; out of range is
// ErrOverflow, a String ErrMismatch. A small value converts to any other type
// like an Integer.
func convertSmall(c ConstValue, to Type) (r ConstValue, handled bool, err error) {
	from, dst := kindOf(c.Type), kindOf(to)
	if !isSmallKind(dst) {
		if !isSmallKind(from) {
			return ConstValue{}, false, nil
		}
		r, err = Convert(ConstValue{Type: TInteger, I: c.I}, to)
		return r, true, err
	}
	lo, hi := IntRange(to)
	v := c.I
	switch {
	case from == Integer || from == Long || from == Boolean || from == Enum || isSmallKind(from):
	case from == Single || from == Double:
		if math.IsNaN(c.F) || c.F < float64(lo)-0.5 || c.F >= float64(hi)+0.5 {
			return ConstValue{}, true, ErrOverflow
		}
		v = int64(math.RoundToEven(c.F))
	default:
		return ConstValue{}, true, ErrMismatch
	}
	if v < lo || v > hi {
		return ConstValue{}, true, ErrOverflow
	}
	return ConstValue{Type: to, I: v}, true, nil
}

// smallResult is r as a constant of the small type t: ErrOverflow outside
// IntRange when checked, else wrapped.
func smallResult(t Type, r int64, checked bool) (ConstValue, error) {
	if lo, hi := IntRange(t); checked && (r < lo || r > hi) {
		return ConstValue{}, ErrOverflow
	}
	return NewInt(t, r), nil
}

// foldSmallUnary folds -x, +x and Not x on a small constant.
func foldSmallUnary(op Op, x ConstValue, checked bool) (ConstValue, error) {
	switch op {
	case OpPlus:
		return x, nil
	case OpNeg:
		return smallResult(x.Type, -x.I, checked)
	case OpNot:
		return NewInt(x.Type, ^x.I), nil
	}
	return ConstValue{}, ErrMismatch
}

// foldSmall folds x op y on two small constants of the same type: the
// comparisons, + - * \ Mod and the bitwise operators. '/' and '^' never get
// here because sema converts their operands to a float first.
func foldSmall(op Op, x, y ConstValue, checked bool) (ConstValue, error) {
	switch op {
	case OpEq, OpNe, OpLt, OpLe, OpGt, OpGe:
		return foldCompare(op, ConstValue{Type: TInteger, I: x.I}, ConstValue{Type: TInteger, I: y.I})
	case OpAdd:
		return smallResult(x.Type, x.I+y.I, checked)
	case OpSub:
		return smallResult(x.Type, x.I-y.I, checked)
	case OpMul:
		return smallResult(x.Type, x.I*y.I, checked)
	case OpIntDiv, OpMod:
		if y.I == 0 {
			return ConstValue{}, ErrDivZero
		}
		if op == OpMod {
			return ConstValue{Type: x.Type, I: x.I % y.I}, nil
		}
		return smallResult(x.Type, x.I/y.I, checked)
	case OpAnd, OpOr, OpXor, OpEqv, OpImp:
		return NewInt(x.Type, bits(op, x.I, y.I)), nil
	}
	return ConstValue{}, ErrMismatch
}
