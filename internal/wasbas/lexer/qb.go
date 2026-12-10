package lexer

import "math"

// qbIdentWords are the 26 modern-only keywords that lex as IDENT in QB files
// (P4b-4), so that classic programs may use them as names.
var qbIdentWords = map[Kind]bool{
	ANDALSO: true, CATCH: true, CLASS: true, CONTINUE: true, CTYPE: true, DIRECTCAST: true,
	ENUM: true, FALSE: true, FINALLY: true, IMPLEMENTS: true, IMPORT: true, INHERITS: true,
	INTERFACE: true, ISNOT: true, ME: true, MYBASE: true, NEW: true, NOTHING: true,
	OPERATOR: true, ORELSE: true, PROPERTY: true, THROW: true, TRUE: true, TRY: true,
	TRYCAST: true, TYPEOF: true,
}

// qbKeyword emits the keyword k at src[start:end] of a QB file when k has a
// QB rule, and reports whether it did. INPUT directly followed by '$' is the
// builtin name INPUT$ (an IDENT with suffix '$'); DATA is followed by its raw
// items.
func (lx *lexer) qbKeyword(k Kind, start, end int) bool {
	switch {
	case k == INPUT && lx.at(end) == '$':
		lx.pos = end + 1
		lx.emit(IDENT, start, end+1, lx.src[start:end], '$')
	case k == DATA:
		lx.pos = end
		lx.emit(DATA, start, end, lx.src[start:end], 0)
		lx.dataItems()
	default:
		return false
	}
	return true
}

// dataItems scans the raw items of a QB DATA statement (P4b-15) up to the end
// of the line or a ':' outside quotes. A quoted item is a STRING. Any other
// item is one DATATEXT token, trimmed of blanks; an empty item is a
// zero-width token at its stop character. COMMA tokens separate the items. A
// "'" inside the items is data, as in QBasic.
func (lx *lexer) dataItems() {
	for {
		lx.skipBlanks()
		if lx.at(lx.pos) == '"' {
			lx.stringLit()
			lx.skipBlanks()
		} else {
			start := lx.pos
			i := start
			for i < len(lx.src) && !isDataStop(lx.src[i]) {
				i++
			}
			end := i
			for end > start && (lx.src[end-1] == ' ' || lx.src[end-1] == '\t') {
				end--
			}
			lx.emit(DATATEXT, start, end, lx.src[start:end], 0)
			lx.pos = i
		}
		if lx.at(lx.pos) != ',' {
			return
		}
		lx.emit(COMMA, lx.pos, lx.pos+1, ",", 0)
		lx.pos++
	}
}

func isDataStop(c byte) bool { return c == ',' || c == ':' || c == '\n' || c == '\r' }

func (lx *lexer) skipBlanks() {
	for c := lx.at(lx.pos); c == ' ' || c == '\t'; c = lx.at(lx.pos) {
		lx.pos++
	}
}

// qbIntLimit is intLimit for QB files (P4b-8): '%' is Short and '&' is the
// 32-bit Integer. Decimal literals may reach 32768 and 2^31 so that a leading
// minus gives the minimum (sema rejects them otherwise); based literals stop
// at &HFFFF and &HFFFFFFFF (two's complement). An unsuffixed decimal has no
// limit: QB makes a large one a Double.
func qbIntLimit(based bool, suffix byte) (uint64, string) {
	switch {
	case suffix == '%' && based:
		return 0xFFFF, "Short"
	case suffix == '%':
		return 1 << 15, "Short"
	case based:
		return 0xFFFFFFFF, "Integer"
	case suffix == '&':
		return 1 << 31, "Integer"
	}
	return math.MaxUint64, "Double"
}
