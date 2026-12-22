package lexer

import (
	"math"
	"strconv"
	"strings"
)

// number scans a decimal integer or float literal with an optional suffix.
func (lx *lexer) number() {
	src := lx.src
	start := lx.pos
	i := scanDigits(src, start)
	float, malformed := false, false
	if i < len(src) && src[i] == '.' && !(i+1 < len(src) && isIdentByte(src[i+1]) && !isDigit(src[i+1])) {
		float = true
		i = scanDigits(src, i+1)
	}
	if !lx.qb && !badUnderscore(src[start:i]) {
		kind, n := byte(0), 0
		switch {
		case !float && (lx.at(i) == 'U' || lx.at(i) == 'u'):
			switch lx.at(i + 1) {
			case 'I', 'i':
				kind, n = 'U', 2
			case 'L', 'l':
				kind, n = 'L', 2
			}
		case (lx.at(i) == 'D' || lx.at(i) == 'd') && lx.at(i+1) != '+' && lx.at(i+1) != '-':
			kind, n = 'D', 1
		}
		if n > 0 && !identRuneAt(src, i+n) {
			lx.pos = i + n
			lx.emit(INT, start, lx.pos, strings.ReplaceAll(src[start:i], "_", ""), kind)
			return
		}
	}
	if i < len(src) && isExpLetter(src[i]) {
		j := i + 1
		if j < len(src) && (src[j] == '+' || src[j] == '-') {
			j++
		}
		switch {
		case j < len(src) && isDigit(src[j]):
			float = true
			i = scanDigits(src, j)
		case i+1 >= len(src) || !isIdentByte(src[i+1]):
			malformed = true
			i = j
		}
	}
	text := src[start:i]
	if badUnderscore(text) {
		malformed = true
	}
	suffix, end := numberSuffix(src, i)
	if suffix == '!' || suffix == '#' {
		float = true
	} else if float && suffix != 0 {
		malformed = true
	}
	lx.finishNumber(start, end, text, suffix, float, malformed)
}

// basedNumber scans &H, &O and &B literals (letters and digits up to the first other character).
func (lx *lexer) basedNumber() {
	src := lx.src
	start := lx.pos
	i := start + 2
	for i < len(src) && isBasedChar(src[i]) {
		i++
	}
	text := src[start:i]
	digits := text[2:]
	malformed := strings.HasPrefix(digits, "_") || strings.HasSuffix(digits, "_") ||
		!validDigits(strings.ReplaceAll(digits, "_", ""), baseOf(text[1]))
	suffix, end := numberSuffix(src, i)
	if suffix == '!' || suffix == '#' {
		malformed = true
	}
	lx.finishNumber(start, end, text, suffix, false, malformed)
}

func (lx *lexer) finishNumber(start, end int, text string, suffix byte, float, malformed bool) {
	kind := INT
	if float {
		kind = FLOAT
	}
	lit := lx.src[start:end]
	switch {
	case malformed:
		lx.errorAt(start, end, "WB1003", "text", lit)
	case kind == INT:
		based := strings.HasPrefix(text, "&")
		limit, typ := intLimit(based, suffix)
		if lx.qb {
			limit, typ = qbIntLimit(based, suffix)
		}
		v, ok := IntValue(text)
		if !ok && lx.qb && !based && suffix == 0 {
			if _, fok := FloatValue(text); fok {
				kind = FLOAT // P4b-8: a QB whole number beyond 64 bits is a Double
				break
			}
		}
		if !ok || v > limit {
			lx.errorAt(start, end, "WB1004", "text", lit, "type", typ)
		}
	default:
		if _, ok := FloatValue(text); !ok {
			lx.errorAt(start, end, "WB1004", "text", lit, "type", "Double")
		}
	}
	lx.pos = end
	lx.emit(kind, start, end, text, suffix)
	if lx.at(end) == '@' {
		lx.errorAt(end, end+1, "WB1001", "char", "@")
		lx.pos = end + 1
	}
}

// intLimit is the largest magnitude an integer literal may have. Decimal literals
// may reach 2^31 or 2^63 so that a leading minus gives the minimum value; sema
// rejects those magnitudes when they are not negated. Based literals stop at MaxInt.
func intLimit(based bool, suffix byte) (uint64, string) {
	if suffix == '%' {
		if based {
			return math.MaxInt32, "Integer"
		}
		return 1 << 31, "Integer"
	}
	if based {
		return math.MaxInt64, "Long"
	}
	return 1 << 63, "Long"
}

// IntValue returns the magnitude of an integer literal text ("123", "1_000",
// "&HFF", "&b1010"); ok is false if the text is malformed or exceeds 64 bits.
func IntValue(text string) (uint64, bool) {
	clean := strings.ReplaceAll(text, "_", "")
	base := 10
	if strings.HasPrefix(clean, "&") {
		if len(clean) < 2 {
			return 0, false
		}
		base = baseOf(clean[1])
		if base == 10 {
			return 0, false
		}
		clean = clean[2:]
	}
	if clean == "" {
		return 0, false
	}
	v, err := strconv.ParseUint(clean, base, 64)
	return v, err == nil
}

// FloatValue returns the correctly rounded float64 of a float literal text
// ("1.5", ".5", "1e-3", "1.5D3", "1_000.5"); ok is false on syntax errors and overflow.
func FloatValue(text string) (float64, bool) {
	clean := strings.Map(func(r rune) rune {
		switch r {
		case '_':
			return -1
		case 'd', 'D':
			return 'e'
		}
		return r
	}, text)
	v, err := strconv.ParseFloat(clean, 64)
	return v, err == nil
}

func numberSuffix(src string, i int) (byte, int) {
	if i >= len(src) {
		return 0, i
	}
	switch c := src[i]; c {
	case '%', '!', '#':
		return c, i + 1
	case '&':
		if ampIsSuffix(src, i) {
			return c, i + 1
		}
	}
	return 0, i
}

// ampIsSuffix reports whether the '&' at src[i], directly after a number, is the
// Long suffix rather than the concatenation operator: it is, unless an operand
// (letter, digit, '_', '"', '(', '&', '.') follows at once.
func ampIsSuffix(src string, i int) bool {
	if i+1 >= len(src) {
		return true
	}
	c := src[i+1]
	return !(isIdentByte(c) || c == '"' || c == '(' || c == '&' || c == '.')
}

func scanDigits(src string, i int) int {
	for i < len(src) && (isDigit(src[i]) || src[i] == '_') {
		i++
	}
	return i
}

// badUnderscore reports a '_' that is not followed by a digit.
func badUnderscore(text string) bool {
	for k := 0; k < len(text); k++ {
		if text[k] == '_' && (k+1 == len(text) || !isDigit(text[k+1])) {
			return true
		}
	}
	return false
}

func validDigits(s string, base int) bool {
	if s == "" {
		return false
	}
	for i := 0; i < len(s); i++ {
		if digitValue(s[i]) >= base {
			return false
		}
	}
	return true
}

func digitValue(c byte) int {
	lc := c | 0x20
	switch {
	case c >= '0' && c <= '9':
		return int(c - '0')
	case lc >= 'a' && lc <= 'f':
		v := lc - 'a'
		return int(v) + 10
	}
	return 99
}

func baseOf(c byte) int {
	switch c | 0x20 {
	case 'h':
		return 16
	case 'o':
		return 8
	case 'b':
		return 2
	}
	return 10
}

func isDigit(c byte) bool {
	return c >= '0' && c <= '9'
}

func isASCIILetter(c byte) bool {
	lc := c | 0x20
	return lc >= 'a' && lc <= 'z'
}

func isIdentByte(c byte) bool {
	return isDigit(c) || isASCIILetter(c) || c == '_' || c >= 0x80
}

func isBasedChar(c byte) bool {
	return isDigit(c) || isASCIILetter(c) || c == '_'
}

func isBaseLetter(c byte) bool {
	return baseOf(c) != 10 && isASCIILetter(c)
}

func isExpLetter(c byte) bool {
	lc := c | 0x20
	return lc == 'e' || lc == 'd'
}
