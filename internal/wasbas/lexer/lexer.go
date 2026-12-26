package lexer

import (
	"fmt"
	"slices"
	"strings"
	"unicode"
	"unicode/utf8"

	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/source"
)

// Tokenize scans f. The result always ends with an EOF token. Comments and line
// continuations produce no tokens. A NEWLINE token ends each line, except inside
// open parentheses or braces; a block comment that spans lines yields one
// zero-width NEWLINE.
func Tokenize(f *source.File) ([]Token, []diag.Diagnostic) {
	lx := &lexer{f: f, src: f.Text, lineStart: true, qb: f.Dialect == source.DialectQB,
		toks: make([]Token, 0, min(64, len(f.Text)/4+1))}
	lx.run()
	lx.promote()
	return lx.toks, lx.diags
}

type lexer struct {
	f         *source.File
	src       string
	pos       int
	depth     int
	lineStart bool
	toks      []Token
	diags     []diag.Diagnostic
	soft      []softBreak // line breaks inside brackets, for promote (softbreak.go)
	qb        bool        // a QB file (P4b-3): the rules of qb.go apply
}

func (lx *lexer) run() {
	for lx.pos < len(lx.src) {
		c := lx.src[lx.pos]
		switch {
		case c == ' ' || c == '\t':
			lx.pos++
		case c == '\n' || c == '\r':
			lx.newline()
		case c == '\'':
			lx.lineComment()
		case c == '/' && lx.at(lx.pos+1) == '\'':
			lx.blockComment()
		case c == '"':
			lx.stringLit()
		case !lx.qb && c == '$' && lx.at(lx.pos+1) == '"':
			lx.interpolated()
		case isDigit(c) || (c == '.' && isDigit(lx.at(lx.pos+1))):
			lx.number()
		case c == '&' && isBaseLetter(lx.at(lx.pos+1)) && isBasedChar(lx.at(lx.pos+2)):
			lx.basedNumber()
		case c == '_' && !identRuneAt(lx.src, lx.pos+1):
			lx.underscore()
		case identStartAt(lx.src, lx.pos):
			lx.ident()
		default:
			lx.punct()
		}
	}
	lx.emit(EOF, lx.pos, lx.pos, "", 0)
}

func (lx *lexer) at(i int) byte {
	if i < len(lx.src) {
		return lx.src[i]
	}
	return 0
}

func (lx *lexer) emit(k Kind, start, end int, text string, suffix byte) {
	// Sample token density once. Long comments and literals alone should never
	// reserve a source-sized token array. Allow 12.5% headroom for denser lines.
	const sample = 256
	if len(lx.toks) == sample && end > 0 {
		estimate := min(128<<10, len(lx.src)*(sample+sample/8)/end)
		if estimate > cap(lx.toks) {
			lx.toks = slices.Grow(lx.toks, estimate-sample)
		}
	}
	lx.toks = append(lx.toks, Token{Kind: k, Span: lx.f.SpanAt(start, end), Text: text, Suffix: suffix})
	if k != NEWLINE {
		lx.lineStart = false
	}
}

func (lx *lexer) errorAt(start, end int, code diag.Code, kv ...string) {
	lx.diags = append(lx.diags, diag.New(code, lx.f.SpanAt(start, end), kv...))
}

func (lx *lexer) newline() {
	start := lx.pos
	lx.pos++
	if lx.src[start] == '\r' && lx.at(lx.pos) == '\n' {
		lx.pos++
	}
	lx.lineStart = true
	if lx.depth == 0 {
		lx.emit(NEWLINE, start, lx.pos, lx.src[start:lx.pos], 0)
	} else {
		lx.soft = append(lx.soft, softBreak{at: len(lx.toks), start: start, end: lx.pos})
	}
}

func (lx *lexer) lineEnd(i int) int {
	for i < len(lx.src) && lx.src[i] != '\n' && lx.src[i] != '\r' {
		i++
	}
	return i
}

func (lx *lexer) lineComment() {
	start := lx.pos
	end := lx.lineEnd(start)
	body := lx.src[start+1 : end]
	if lx.lineStart && strings.HasPrefix(body, "$") {
		lx.metacommand(start, end, body)
	}
	lx.pos = end
}

// metacommand handles a "'$NAME ..." comment that stands alone on its line.
func (lx *lexer) metacommand(start, end int, body string) {
	n := 1
	for n < len(body) && isASCIILetter(body[n]) {
		n++
	}
	switch name := strings.ToUpper(body[:n]); {
	case name == "$DIALECT", name == "$DYNAMIC", name == "$STATIC", name == "$INCLUDE" && lx.qb:
		lx.emit(METACMD, start, end, strings.TrimSpace(body), 0)
	default:
		lx.errorAt(start, end, "WB1006", "name", body[:n])
	}
}

func (lx *lexer) blockComment() {
	start := lx.pos
	rel := strings.Index(lx.src[start+2:], "'/")
	if rel < 0 {
		lx.errorAt(start, start+2, "WB1005")
		lx.pos = len(lx.src)
		return
	}
	end := start + 2 + rel + 2
	multi := strings.ContainsAny(lx.src[start:end], "\r\n")
	lx.pos = end
	if multi && lx.depth == 0 {
		lx.emit(NEWLINE, end, end, "", 0)
	} else if multi {
		lx.soft = append(lx.soft, softBreak{at: len(lx.toks), start: end, end: end})
	}
	lx.lineStart = false
}

func (lx *lexer) stringLit() {
	start := lx.pos
	var b strings.Builder
	i := start + 1
	for {
		if i >= len(lx.src) || lx.src[i] == '\n' || lx.src[i] == '\r' {
			lx.errorAt(start, i, "WB1002")
			break
		}
		if lx.src[i] == '"' {
			if lx.at(i+1) == '"' {
				b.WriteByte('"')
				i += 2
				continue
			}
			i++
			break
		}
		b.WriteByte(lx.src[i])
		i++
	}
	lx.pos = i
	if !lx.qb && (lx.at(i) == 'C' || lx.at(i) == 'c') && !identRuneAt(lx.src, i+1) {
		lx.pos++
		lx.emit(STRING, start, lx.pos, b.String(), 'C')
		return
	}
	lx.emit(STRING, start, i, b.String(), 0)
}

// underscore handles a standalone '_': a line continuation when only blanks
// follow it on the line, otherwise WB1007.
func (lx *lexer) underscore() {
	j := lx.pos + 1
	for j < len(lx.src) && (lx.src[j] == ' ' || lx.src[j] == '\t') {
		j++
	}
	if j < len(lx.src) && lx.src[j] != '\n' && lx.src[j] != '\r' {
		lx.errorAt(lx.pos, lx.pos+1, "WB1007")
		lx.pos++
		return
	}
	if j < len(lx.src) {
		j++
		if lx.src[j-1] == '\r' && lx.at(j) == '\n' {
			j++
		}
	}
	lx.pos = j
}

func isASCIIIdent(c byte) bool {
	return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || (c >= '0' && c <= '9') || c == '_'
}

func isASCIIIdentStart(c byte) bool {
	return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c == '_'
}

func (lx *lexer) ident() {
	start := lx.pos
	i := start
	ascii := true
	for i < len(lx.src) {
		c := lx.src[i]
		if c < 0x80 {
			if !isASCIIIdent(c) {
				break
			}
			i++
			continue
		}
		ascii = false
		r, size := utf8.DecodeRuneInString(lx.src[i:])
		if r != '_' && !unicode.IsLetter(r) && !unicode.IsDigit(r) {
			break
		}
		i += size
	}
	word := lx.src[start:i]
	var k Kind
	var ok bool
	if ascii && len(word) <= 16 {
		var buf [16]byte
		for j := 0; j < len(word); j++ {
			c := word[j]
			if c >= 'A' && c <= 'Z' {
				c += 'a' - 'A'
			}
			buf[j] = c
		}
		if len(word) == 3 && buf[0] == 'r' && buf[1] == 'e' && buf[2] == 'm' {
			lx.pos = lx.lineEnd(i)
			return
		}
		k, ok = keywords[string(buf[:len(word)])]
	} else {
		lower := strings.ToLower(word)
		if lower == "rem" {
			lx.pos = lx.lineEnd(i)
			return
		}
		k, ok = keywords[lower]
	}
	if ok && !(lx.qb && qbIdentWords[k]) {
		if !lx.qb && lx.at(i) == '=' {
			var assign Kind
			switch k {
			case AND:
				assign = ANDASSIGN
			case OR:
				assign = ORASSIGN
			case XOR:
				assign = XORASSIGN
			case MOD:
				assign = MODASSIGN
			}
			if assign != 0 {
				lx.pos = i + 1
				lx.emit(assign, start, lx.pos, lx.src[start:lx.pos], 0)
				return
			}
		}
		if lx.qb && lx.qbKeyword(k, start, i) {
			return
		}
		lx.pos = i
		lx.emit(k, start, i, word, 0)
		return
	}
	var suffix byte
	if c := lx.at(i); c == '$' || c == '%' || c == '!' || c == '#' || (c == '&' && lx.qb) {
		suffix = c
		i++
	}
	lx.pos = i
	lx.emit(IDENT, start, i, word, suffix)
}

var oneCharOps = [128]Kind{
	'+': PLUS, '-': MINUS, '*': STAR, '/': SLASH, '\x5c': BACKSLASH, '^': CARET, '&': AMP,
	'=': EQ, '<': LT, '>': GT, '(': LPAREN, ')': RPAREN, ',': COMMA, ';': SEMI, ':': COLON,
	'.': DOT, '?': PRINT, '{': LBRACE, '}': RBRACE,
}

func matchTwoCharOp(a, b byte) Kind {
	switch a {
	case '<':
		switch b {
		case '>':
			return NE
		case '=':
			return LE
		}
	case '>':
		if b == '=' {
			return GE
		}
	case '+':
		if b == '=' {
			return ADDASSIGN
		}
	case '-':
		if b == '=' {
			return SUBASSIGN
		}
	case '*':
		if b == '=' {
			return MULASSIGN
		}
	case '/':
		if b == '=' {
			return DIVASSIGN
		}
	case '\x5c':
		if b == '=' {
			return INTDIVASSIGN
		}
	case '^':
		if b == '=' {
			return POWASSIGN
		}
	case '&':
		if b == '=' {
			return CATASSIGN
		}
	case ':':
		if b == '=' {
			return COLONEQ
		}
	}
	return 0
}

func (lx *lexer) punct() {
	if !lx.qb && lx.at(lx.pos) == '#' && lx.at(lx.pos+11) == '#' && lx.at(lx.pos+5) == '-' && lx.at(lx.pos+8) == '-' {
		start := lx.pos
		lx.pos += 12
		lx.emit(STRING, start, lx.pos, lx.src[start+1:start+11], 'T')
		return
	}
	start := lx.pos
	c0 := lx.src[start]
	if !lx.qb && (c0 == '<' || c0 == '>') && lx.at(start+1) == c0 {
		k := SHL
		if c0 == '>' {
			k = SHR
		}
		lx.pos += 2
		if lx.at(lx.pos) == '=' {
			lx.pos++
			if k == SHL {
				k = SHLASSIGN
			} else {
				k = SHRASSIGN
			}
		}
		lx.emit(k, start, lx.pos, lx.src[start:lx.pos], 0)
		return
	}
	if start+2 <= len(lx.src) {
		if k := matchTwoCharOp(c0, lx.src[start+1]); k != 0 {
			lx.pos += 2
			lx.emit(k, start, lx.pos, lx.src[start:lx.pos], 0)
			return
		}
	}
	if c0 < 128 {
		if k := oneCharOps[c0]; k != 0 {
			lx.pos++
			switch k {
			case LPAREN, LBRACE:
				lx.depth++
			case RPAREN, RBRACE:
				if lx.depth > 0 {
					lx.depth--
				}
			}
			lx.emit(k, start, lx.pos, lx.src[start:lx.pos], 0)
			return
		}
	}
	if lx.qb && lx.src[start] == '#' {
		lx.pos++
		lx.emit(HASH, start, lx.pos, "#", 0)
		return
	}
	r, size := utf8.DecodeRuneInString(lx.src[start:])
	lx.errorAt(start, start+size, "WB1001", "char", charName(r))
	lx.pos += size
}

func charName(r rune) string {
	if r < 0x20 || r == 0x7f || r == utf8.RuneError {
		return fmt.Sprintf("U+%04X", r)
	}
	return string(r)
}

func identRuneAt(s string, i int) bool {
	if i >= len(s) {
		return false
	}
	if c := s[i]; c < 0x80 {
		return isASCIIIdent(c)
	}
	r, _ := utf8.DecodeRuneInString(s[i:])
	return r == '_' || unicode.IsLetter(r) || unicode.IsDigit(r)
}

func identStartAt(s string, i int) bool {
	if i >= len(s) {
		return false
	}
	if c := s[i]; c < 0x80 {
		return isASCIIIdentStart(c)
	}
	r, _ := utf8.DecodeRuneInString(s[i:])
	return r == '_' || unicode.IsLetter(r)
}
