package types

import (
	"errors"
	"math"
	"testing"
)

func sameConst(a, b ConstValue) bool {
	if !Identical(a.Type, b.Type) || a.I != b.I || a.S != b.S {
		return false
	}
	return a.F == b.F || (math.IsNaN(a.F) && math.IsNaN(b.F))
}

func TestConvert(t *testing.T) {
	cases := []struct {
		in   ConstValue
		to   Type
		want ConstValue
		err  error
	}{
		{NewInt(TLong, 70000), TInteger, ConstValue{Type: TInteger, I: 70000}, nil},
		{NewInt(TLong, 3000000000), TInteger, ConstValue{}, ErrOverflow},
		{NewInt(TLong, -5), TInteger, ConstValue{Type: TInteger, I: -5}, nil},
		{NewInt(TInteger, 7), TLong, ConstValue{Type: TLong, I: 7}, nil},
		{NewFloat(TDouble, 2.5), TInteger, ConstValue{Type: TInteger, I: 2}, nil},
		{NewFloat(TDouble, 3.5), TInteger, ConstValue{Type: TInteger, I: 4}, nil},
		{NewFloat(TDouble, -2.5), TInteger, ConstValue{Type: TInteger, I: -2}, nil},
		{NewFloat(TDouble, 2147483647.5), TInteger, ConstValue{}, ErrOverflow},
		{NewFloat(TDouble, -2147483648.5), TInteger, ConstValue{Type: TInteger, I: -2147483648}, nil},
		{NewFloat(TDouble, 1e19), TLong, ConstValue{}, ErrOverflow},
		{NewFloat(TDouble, math.NaN()), TInteger, ConstValue{}, ErrOverflow},
		{NewFloat(TDouble, 0.1), TSingle, ConstValue{Type: TSingle, F: float64(float32(0.1))}, nil},
		{NewFloat(TSingle, 0.1), TDouble, ConstValue{Type: TDouble, F: float64(float32(0.1))}, nil},
		{NewInt(TLong, 16777217), TSingle, ConstValue{Type: TSingle, F: 16777216}, nil},
		{NewBool(true), TInteger, ConstValue{Type: TInteger, I: -1}, nil},
		{NewBool(true), TDouble, ConstValue{Type: TDouble, F: -1}, nil},
		{NewString("1"), TInteger, ConstValue{}, ErrMismatch},
		{NewInt(TInteger, 1), TBoolean, ConstValue{}, ErrMismatch},
	}
	for i, c := range cases {
		got, err := Convert(c.in, c.to)
		if !errors.Is(err, c.err) || (c.err == nil && !sameConst(got, c.want)) {
			t.Errorf("case %d: Convert(%v, %s) = %+v, %v; want %+v, %v", i, c.in, c.to, got, err, c.want, c.err)
		}
	}
}

func TestFoldArithmetic(t *testing.T) {
	i32 := func(v int64) ConstValue { return NewInt(TInteger, v) }
	i64 := func(v int64) ConstValue { return NewInt(TLong, v) }
	f64 := func(v float64) ConstValue { return NewFloat(TDouble, v) }
	f32 := func(v float64) ConstValue { return NewFloat(TSingle, v) }
	cases := []struct {
		op      Op
		x, y    ConstValue
		checked bool
		want    ConstValue
		err     error
	}{
		{OpAdd, i32(2147483647), i32(1), false, i32(-2147483648), nil},
		{OpAdd, i32(2147483647), i32(1), true, ConstValue{}, ErrOverflow},
		{OpSub, i32(-2147483648), i32(1), false, i32(2147483647), nil},
		{OpMul, i64(3037000500), i64(3037000500), false, i64(-9223372036709301616), nil},
		{OpMul, i64(3037000500), i64(3037000500), true, ConstValue{}, ErrOverflow},
		{OpAdd, i64(math.MaxInt64), i64(1), true, ConstValue{}, ErrOverflow},
		{OpIntDiv, i32(7), i32(2), false, i32(3), nil},
		{OpIntDiv, i32(-7), i32(2), false, i32(-3), nil},
		{OpIntDiv, i32(7), i32(0), false, ConstValue{}, ErrDivZero},
		{OpIntDiv, i32(-2147483648), i32(-1), false, i32(-2147483648), nil},
		{OpIntDiv, i32(-2147483648), i32(-1), true, ConstValue{}, ErrOverflow},
		{OpMod, i32(-7), i32(2), false, i32(-1), nil},
		{OpMod, i32(7), i32(-1), false, i32(0), nil},
		{OpMod, i64(5), i64(0), false, ConstValue{}, ErrDivZero},
		{OpDiv, f64(1), f64(0), false, f64(math.Inf(1)), nil},
		{OpDiv, f32(1), f32(3), false, ConstValue{Type: TSingle, F: float64(float32(1) / float32(3))}, nil},
		{OpAdd, f32(0.1), f32(0.2), false, ConstValue{Type: TSingle, F: float64(float32(float32(0.1) + float32(0.2)))}, nil},
		{OpPow, f64(2), f64(10), false, f64(1024), nil},
		{OpPow, f64(2), f64(0.5), false, ConstValue{}, ErrNotConst},
		{OpPow, f64(3), f64(40), false, ConstValue{}, ErrNotConst},
		{OpPow, f64(2), f64(-1), false, ConstValue{}, ErrNotConst},
		{OpAdd, NewString("a"), NewString("b"), false, NewString("ab"), nil},
		{OpAdd, i32(1), i64(1), false, ConstValue{}, ErrMismatch},
		{OpDiv, i32(1), i32(2), false, ConstValue{}, ErrMismatch},
	}
	for i, c := range cases {
		got, err := FoldBinary(c.op, c.x, c.y, c.checked)
		if !errors.Is(err, c.err) || (c.err == nil && !sameConst(got, c.want)) {
			t.Errorf("case %d: FoldBinary(%d, %v, %v) = %+v, %v; want %+v, %v", i, c.op, c.x, c.y, got, err, c.want, c.err)
		}
	}
}

func TestFoldConcatCompareLogic(t *testing.T) {
	emoji, tilde := NewString(string(rune(0x1F600))), NewString(string(rune(0xFF5E)))
	nan := NewFloat(TDouble, math.NaN())
	cases := []struct {
		op   Op
		x, y ConstValue
		want ConstValue
		err  error
	}{
		{OpConcat, NewString("a"), NewInt(TInteger, 5), NewString("a5"), nil},
		{OpConcat, NewBool(true), NewString("!"), NewString("True!"), nil},
		{OpConcat, NewInt(TLong, -3), NewString(""), NewString("-3"), nil},
		{OpConcat, NewString("x"), NewFloat(TDouble, 1.5), ConstValue{}, ErrNotConst},
		{OpLt, NewInt(TInteger, 1), NewInt(TInteger, 2), NewBool(true), nil},
		{OpGe, NewString("a"), NewString("b"), NewBool(false), nil},
		{OpLt, emoji, tilde, NewBool(true), nil},
		{OpEq, nan, nan, NewBool(false), nil},
		{OpNe, nan, nan, NewBool(true), nil},
		{OpLt, NewBool(true), NewBool(false), NewBool(true), nil},
		{OpEq, NewInt(TInteger, 1), NewInt(TLong, 1), ConstValue{}, ErrMismatch},
		{OpAnd, NewInt(TInteger, 6), NewInt(TInteger, 3), NewInt(TInteger, 2), nil},
		{OpOr, NewBool(true), NewBool(false), NewBool(true), nil},
		{OpXor, NewInt(TLong, 5), NewInt(TLong, 3), NewInt(TLong, 6), nil},
		{OpEqv, NewInt(TInteger, 5), NewInt(TInteger, 3), NewInt(TInteger, -7), nil},
		{OpImp, NewBool(false), NewBool(false), NewBool(true), nil},
		{OpAndAlso, NewBool(true), NewBool(false), NewBool(false), nil},
		{OpOrElse, NewBool(false), NewBool(true), NewBool(true), nil},
		{OpAndAlso, NewInt(TInteger, 1), NewInt(TInteger, 1), ConstValue{}, ErrMismatch},
	}
	for i, c := range cases {
		got, err := FoldBinary(c.op, c.x, c.y, false)
		if !errors.Is(err, c.err) || (c.err == nil && !sameConst(got, c.want)) {
			t.Errorf("case %d: FoldBinary(%d) = %+v, %v; want %+v, %v", i, c.op, got, err, c.want, c.err)
		}
	}
}

func TestFoldUnaryAndString(t *testing.T) {
	minI := NewInt(TInteger, math.MinInt32)
	if got, err := FoldUnary(OpNeg, minI, false); err != nil || got.I != math.MinInt32 {
		t.Errorf("-MinInt32 unchecked = %+v, %v", got, err)
	}
	if _, err := FoldUnary(OpNeg, minI, true); !errors.Is(err, ErrOverflow) {
		t.Errorf("-MinInt32 checked: %v", err)
	}
	if got, _ := FoldUnary(OpNeg, NewFloat(TDouble, 0), false); !math.Signbit(got.F) {
		t.Error("-0.0 must keep its sign")
	}
	if got, _ := FoldUnary(OpNot, NewBool(true), false); got.I != 0 || got.Type != TBoolean {
		t.Errorf("Not True = %+v", got)
	}
	if got, _ := FoldUnary(OpNot, NewInt(TInteger, 0), false); got.I != -1 {
		t.Errorf("Not 0 = %+v", got)
	}
	if _, err := FoldUnary(OpPlus, NewString("a"), false); !errors.Is(err, ErrMismatch) {
		t.Errorf("+String: %v", err)
	}
	strs := []struct {
		c    ConstValue
		want string
	}{
		{NewInt(TLong, -3), "-3"},
		{NewBool(true), "True"},
		{NewString("ab"), "\"ab\""},
		{NewFloat(TSingle, 0.1), "0.1"},
		{NewFloat(TDouble, 0.5), "0.5"},
	}
	for _, s := range strs {
		if got := s.c.String(); got != s.want {
			t.Errorf("String() = %q, want %q", got, s.want)
		}
	}
	if NewInt(TInteger, 1<<32+5).I != 5 {
		t.Error("NewInt must wrap Integer values to 32 bits")
	}
}
