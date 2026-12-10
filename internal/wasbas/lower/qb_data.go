package lower

import (
	"strings"

	"aurago/internal/wasbas/numfmt"
	"aurago/internal/wasbas/sema"
)

// dataKind classifies a DATA item for the data tables (CR-C4). Quoted and
// modern items keep what sema recorded. A raw QB item is a number when its
// text is one complete number in Val syntax, 0 when it is empty, and a string
// otherwise; its text slot keeps the text either way.
func dataKind(item sema.DataItem) (isStr bool, num float64) {
	if !item.Raw {
		return item.String, item.Num
	}
	text := strings.Trim(item.Text, " \t")
	switch {
	case text == "":
		return false, 0
	case rawNumber(text):
		return false, numfmt.ParseVal(text)
	}
	return true, 0
}

// rawNumber reports whether text is one complete number in Val syntax: &H,
// &O or &B followed by at least one digit of that base, or an optional sign,
// digits with an optional fraction (at least one digit in all) and an
// optional exponent E or D with an optional sign and at least one digit.
func rawNumber(text string) bool {
	s := strings.Trim(text, " \t")
	if len(s) >= 2 && s[0] == '&' {
		base := 0
		switch s[1] {
		case 'H', 'h':
			base = 16
		case 'O', 'o':
			base = 8
		case 'B', 'b':
			base = 2
		}
		return base != 0 && len(s) > 2 && digitsIn(s[2:], base) == len(s)-2
	}
	i := 0
	if i < len(s) && (s[i] == '+' || s[i] == '-') {
		i++
	}
	n := digitsIn(s[i:], 10)
	i += n
	if i < len(s) && s[i] == '.' {
		i++
		f := digitsIn(s[i:], 10)
		i += f
		n += f
	}
	if n == 0 {
		return false
	}
	if i < len(s) && strings.IndexByte("eEdD", s[i]) >= 0 {
		i++
		if i < len(s) && (s[i] == '+' || s[i] == '-') {
			i++
		}
		e := digitsIn(s[i:], 10)
		if e == 0 {
			return false
		}
		i += e
	}
	return i == len(s)
}

// digitsIn counts the leading digits of s in base (2, 8, 10 or 16).
func digitsIn(s string, base int) int {
	n := 0
	for n < len(s) && digitOf(s[n]) < base {
		n++
	}
	return n
}

// digitOf is the value of a hex digit, or 99 for any other byte.
func digitOf(c byte) int {
	switch {
	case c >= '0' && c <= '9':
		return int(c - '0')
	case c >= 'a' && c <= 'f':
		return int(c-'a') + 10
	case c >= 'A' && c <= 'F':
		return int(c-'A') + 10
	}
	return 99
}
