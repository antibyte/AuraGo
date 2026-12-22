package types

import "testing"

func TestExactScalarSemantics(t *testing.T) {
	for _, c := range []struct{ kind, op, a, b, want string }{
		{"UInteger", "cast", "4294967295", "", "4294967295"},
		{"UInteger", "cast", "4294967296", "", ""},
		{"ULong", "+", "18446744073709551614", "1", "18446744073709551615"},
		{"ULong", "+", "18446744073709551615", "1", ""},
		{"UInteger", "-", "0", "1", ""},
		{"Decimal", "+", "0.1", "0.2", "0.3"},
		{"Decimal", "/", "1", "3", "0.3333333333333333333333333333"},
		{"Decimal", "/", "1", "0", "!"},
		{"Decimal", "cast", "0.00000000000000000000000000005", "", "0"},
		{"Decimal", "cast", "0.00000000000000000000000000015", "", "0.0000000000000000000000000002"},
		{"Char", "cast", "\U0001f331", "", "\U0001f331"},
		{"Char", "cast", "ab", "", ""},
		{"Date", "cast", "2024-02-29", "", "2024-02-29"},
		{"Date", "cast", "2025-02-29", "", ""},
	} {
		if got := ScalarOp(c.kind, c.op, c.a, c.b); got != c.want {
			t.Errorf("%s %s %s %s = %q, want %q", c.kind, c.a, c.op, c.b, got, c.want)
		}
	}
}
