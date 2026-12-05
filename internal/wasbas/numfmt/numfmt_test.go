package numfmt

import (
	"math"
	"testing"
)

func TestFormatDouble(t *testing.T) {
	a, b := 0.1, 0.2
	cases := []struct {
		x    float64
		want string
	}{
		{0.1, "0.1"}, {1e-5, "0.00001"}, {1e-6, "1E-6"}, {1e15, "1000000000000000"}, {1e16, "1E+16"},
		{a + b, "0.30000000000000004"}, {2.5, "2.5"}, {math.Copysign(0, -1), "0"}, {0, "0"},
		{123.456, "123.456"}, {-2.5, "-2.5"}, {1e100, "1E+100"}, {5e-324, "5E-324"}, {1.5e-5, "0.000015"},
		{-1e-7, "-1E-7"}, {100, "100"}, {1234567.25, "1234567.25"}, {123456789012345678, "1.2345678901234568E+17"},
		{math.NaN(), "NaN"}, {math.Inf(1), "Inf"}, {math.Inf(-1), "-Inf"},
	}
	for _, c := range cases {
		if got := FormatDouble(c.x); got != c.want {
			t.Errorf("FormatDouble(%v) = %q, want %q", c.x, got, c.want)
		}
	}
}

func TestFormatSingle(t *testing.T) {
	var one float32 = 1
	cases := []struct {
		x    float32
		want string
	}{
		{0.1, "0.1"}, {one / 3, "0.33333334"}, {1e8, "1E+8"}, {16777216, "16777216"}, {float32(math.Pi), "3.1415927"},
		{0.3, "0.3"}, {1e-6, "1E-6"}, {9999999, "9999999"}, {1e7, "10000000"}, {16777218, "16777218"},
		{-2.5, "-2.5"}, {1e-5, "0.00001"}, {1.5, "1.5"}, {100, "100"}, {0, "0"},
		{float32(math.NaN()), "NaN"}, {float32(math.Inf(1)), "Inf"}, {float32(math.Inf(-1)), "-Inf"},
	}
	for _, c := range cases {
		if got := FormatSingle(c.x); got != c.want {
			t.Errorf("FormatSingle(%v) = %q, want %q", c.x, got, c.want)
		}
	}
}

func TestParseVal(t *testing.T) {
	cases := []struct {
		in   string
		want float64
	}{
		{"  12abc", 12}, {"-3.5e2", -350}, {"1e", 1}, {".5", 0.5}, {"&HFF", 255}, {"1_000", 1}, {"- 3", 0}, {"", 0},
		{"&O17", 15}, {"&b101", 5}, {"1e400", math.Inf(1)}, {"1e-400", 0}, {"\x09 7", 7}, {"3.", 3}, {"1d2", 100},
		{"1e+", 1}, {"12e0003", 12000}, {"+4", 4}, {"&H", 0}, {"&HG", 0}, {"abc", 0}, {"-.25", -0.25},
	}
	for _, c := range cases {
		if got := ParseVal(c.in); got != c.want {
			t.Errorf("ParseVal(%q) = %v, want %v", c.in, got, c.want)
		}
	}
	if v := ParseVal("-0"); v != 0 || !math.Signbit(v) {
		t.Errorf("ParseVal(-0) = %v, want -0", v)
	}
	if v := ParseVal("- 3"); math.Signbit(v) {
		t.Error("ParseVal with empty digit runs must return +0")
	}
}
