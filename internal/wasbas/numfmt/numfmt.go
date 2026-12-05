// Package numfmt is the Go half of Part 0 §6.6 (core.js is the JS half).
package numfmt

import (
	"math"
	"strconv"
	"strings"
)

func special(x float64) (string, bool) {
	switch {
	case math.IsNaN(x):
		return "NaN", true
	case math.IsInf(x, 1):
		return "Inf", true
	case math.IsInf(x, -1):
		return "-Inf", true
	case x == 0:
		return "0", true
	}
	return "", false
}

// splitE splits strconv 'e' output into significant digits (trailing zeros stripped) and the exponent.
func splitE(s string) (string, int) {
	i := strings.IndexByte(s, 'e')
	e, _ := strconv.Atoi(s[i+1:])
	d := strings.TrimRight(strings.Replace(s[:i], ".", "", 1), "0")
	if d == "" {
		d = "0"
	}
	return d, e
}

// present applies step 4 and 5 of §6.6.
func present(neg bool, d string, e int, maxFixed int) string {
	n := len(d)
	var s string
	if e >= -5 && e <= maxFixed {
		switch {
		case e >= n-1:
			s = d + strings.Repeat("0", e-n+1)
		case e >= 0:
			s = d[:e+1] + "." + d[e+1:]
		default:
			s = "0." + strings.Repeat("0", -e-1) + d
		}
	} else {
		s = d[:1]
		if n > 1 {
			s += "." + d[1:]
		}
		if e < 0 {
			s += "E-" + strconv.Itoa(-e)
		} else {
			s += "E+" + strconv.Itoa(e)
		}
	}
	if neg {
		return "-" + s
	}
	return s
}

// FormatDouble returns the Str text of a Double.
func FormatDouble(x float64) string {
	if s, ok := special(x); ok {
		return s
	}
	d, e := splitE(strconv.FormatFloat(math.Abs(x), 'e', -1, 64))
	return present(x < 0, d, e, 15)
}

// roundDigits rounds the exact digit string all (exponent exp) to p significant
// digits, half away from zero, like JS toPrecision.
func roundDigits(all string, exp int, p int) (string, int) {
	d := []byte(all)
	for len(d) < p+1 {
		d = append(d, '0')
	}
	keep := append([]byte(nil), d[:p]...)
	if d[p] >= '5' {
		i := p - 1
		for i >= 0 {
			if keep[i] == '9' {
				keep[i] = '0'
				i--
				continue
			}
			keep[i]++
			break
		}
		if i < 0 {
			return "1" + strings.Repeat("0", p-1), exp + 1
		}
	}
	return string(keep), exp
}

// FormatSingle returns the Str text of a Single, using the toPrecision loop of §6.6.
func FormatSingle(x float32) string {
	f := float64(x)
	if s, ok := special(f); ok {
		return s
	}
	a := math.Abs(f)
	all, exp := splitE(strconv.FormatFloat(a, 'e', 120, 64))
	for p := 1; p <= 9; p++ {
		d, e := roundDigits(all, exp, p)
		text := d[:1]
		if len(d) > 1 {
			text += "." + d[1:]
		}
		text += "e" + strconv.Itoa(e)
		v, _ := strconv.ParseFloat(text, 64)
		if float32(v) == float32(a) {
			d = strings.TrimRight(d, "0")
			if d == "" {
				d = "0"
			}
			return present(x < 0, d, e, 7)
		}
	}
	d, e := splitE(strconv.FormatFloat(a, 'e', -1, 32))
	return present(x < 0, d, e, 7)
}

func isDigit(c byte) bool { return c >= '0' && c <= '9' }

func digitVal(c byte) int {
	switch {
	case c >= '0' && c <= '9':
		return int(c - '0')
	case c >= 'a' && c <= 'f':
		return int(c-'a') + 10
	case c >= 'A' && c <= 'F':
		return int(c-'A') + 10
	}
	return -1
}

// ParseVal implements Val (§6.6).
func ParseVal(s string) float64 {
	i := 0
	for i < len(s) && (s[i] == ' ' || s[i] == 0x09) {
		i++
	}
	if i+1 < len(s) && s[i] == '&' {
		base := 0
		switch s[i+1] {
		case 'H', 'h':
			base = 16
		case 'O', 'o':
			base = 8
		case 'B', 'b':
			base = 2
		}
		if base != 0 {
			v := 0.0
			for j := i + 2; j < len(s); j++ {
				d := digitVal(s[j])
				if d < 0 || d >= base {
					break
				}
				v = float64(v*float64(base)) + float64(d)
			}
			return v
		}
	}
	neg := false
	if i < len(s) && (s[i] == '+' || s[i] == '-') {
		neg = s[i] == '-'
		i++
	}
	start := i
	for i < len(s) && isDigit(s[i]) {
		i++
	}
	intPart := s[start:i]
	frac := ""
	if i < len(s) && s[i] == '.' {
		i++
		fs := i
		for i < len(s) && isDigit(s[i]) {
			i++
		}
		frac = s[fs:i]
	}
	if intPart == "" && frac == "" {
		return 0
	}
	expNeg := false
	expDigits := ""
	if i < len(s) && strings.IndexByte("eEdD", s[i]) >= 0 {
		j := i + 1
		en := false
		if j < len(s) && (s[j] == '+' || s[j] == '-') {
			en = s[j] == '-'
			j++
		}
		ds := j
		for j < len(s) && isDigit(s[j]) {
			j++
		}
		if j > ds {
			expNeg = en
			expDigits = s[ds:j]
		}
	}
	expDigits = strings.TrimLeft(expDigits, "0")
	if expDigits == "" {
		expDigits = "0"
	}
	if len(expDigits) > 6 {
		expDigits = "999999"
	}
	if intPart == "" {
		intPart = "0"
	}
	if frac == "" {
		frac = "0"
	}
	var b strings.Builder
	if neg {
		b.WriteByte('-')
	}
	b.WriteString(intPart)
	b.WriteByte('.')
	b.WriteString(frac)
	b.WriteByte('e')
	if expNeg {
		b.WriteByte('-')
	}
	b.WriteString(expDigits)
	v, _ := strconv.ParseFloat(b.String(), 64)
	return v
}
