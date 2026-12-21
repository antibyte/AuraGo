package types

import (
	"math/big"
	"regexp"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"
)

// Exact scalars travel through the string ABI as canonical immutable values.
// No 64-bit unsigned integer or decimal ever passes through a JS Number.
var (
	TUInteger    = &Basic{Scalar, "UInteger"}
	TULong       = &Basic{Scalar, "ULong"}
	TDecimal     = &Basic{Scalar, "Decimal"}
	TChar        = &Basic{Scalar, "Char"}
	TDate        = &Basic{Scalar, "Date"}
	scalarNumber = regexp.MustCompile(`^[+-]?[0-9]+(?:[.][0-9]+)?(?:[Ee][+-]?[0-9]{1,2})?$`)
)

func ExactNumber(t Type) bool { return t == TUInteger || t == TULong || t == TDecimal }

func ScalarDefault(t Type) string {
	switch t {
	case TChar:
		return "\x00"
	case TDate:
		return "0001-01-01"
	default:
		return "0"
	}
}

// ScalarOp returns empty on invalid input/overflow and "!" on division by zero.
// Decimal has 28 fractional places, ties to even, and magnitude below 10^28.
func ScalarOp(kind, op, a, b string) string {
	if kind == "Char" || kind == "Date" {
		if op == "cmp" {
			return strconv.Itoa(strings.Compare(a, b))
		}
		if op != "cast" {
			return ""
		}
		if kind == "Char" {
			if utf8.ValidString(a) && utf8.RuneCountInString(a) == 1 {
				return a
			}
		} else if len(a) == 10 && a[:4] != "0000" {
			if _, err := time.Parse("2006-01-02", a); err == nil {
				return a
			}
		}
		return ""
	}
	if len(a) > 128 || !scalarNumber.MatchString(a) {
		return ""
	}
	x, ok := new(big.Rat).SetString(a)
	if !ok {
		return ""
	}
	if op != "cast" {
		if len(b) > 128 || !scalarNumber.MatchString(b) {
			return ""
		}
		y, ok := new(big.Rat).SetString(b)
		if !ok {
			return ""
		}
		switch op {
		case "cmp":
			return strconv.Itoa(x.Cmp(y))
		case "+":
			x.Add(x, y)
		case "-":
			x.Sub(x, y)
		case "*":
			x.Mul(x, y)
		case "/", "\\", "Mod":
			if y.Sign() == 0 {
				return "!"
			}
			ratio := new(big.Rat).Quo(x, y)
			if op == "/" {
				x = ratio
			} else {
				q := new(big.Rat).SetInt(new(big.Int).Quo(ratio.Num(), ratio.Denom()))
				if op == "Mod" {
					x.Sub(x, q.Mul(q, y))
				} else {
					x = q
				}
			}
		default:
			return ""
		}
	}
	if kind == "UInteger" || kind == "ULong" {
		bits := 32
		if kind == "ULong" {
			bits = 64
		}
		if !x.IsInt() || x.Sign() < 0 || x.Num().BitLen() > bits {
			return ""
		}
		return x.Num().String()
	}
	if kind != "Decimal" {
		return ""
	}
	scale := new(big.Int).Exp(big.NewInt(10), big.NewInt(28), nil)
	n := new(big.Int).Abs(x.Num())
	n.Mul(n, scale)
	q, r := new(big.Int), new(big.Int)
	q.QuoRem(n, x.Denom(), r)
	cmp := r.Lsh(r, 1).Cmp(x.Denom())
	if cmp > 0 || cmp == 0 && q.Bit(0) == 1 {
		q.Add(q, big.NewInt(1))
	}
	if q.Sign() == 0 {
		return "0"
	}
	digits := q.String()
	if len(digits) > 56 {
		return ""
	}
	if len(digits) < 29 {
		digits = strings.Repeat("0", 29-len(digits)) + digits
	}
	cut := len(digits) - 28
	s := strings.TrimRight(strings.TrimRight(digits[:cut]+"."+digits[cut:], "0"), ".")
	if x.Sign() < 0 {
		return "-" + s
	}
	return s
}
