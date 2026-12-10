package parser

import (
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/lexer"
	"aurago/internal/wasbas/qbwords"
	"aurago/internal/wasbas/source"
)

func init() {
	for _, w := range []string{"defint", "deflng", "defsng", "defdbl", "defstr"} {
		qbStmtWords[w] = parseDefType
	}
	qbStmtWords["def"] = parseDef
	qbStmtWords["declare"] = parseDeclare
	qbStmtWords["common"] = parseCommon
	stmtParsers[lexer.SHARED] = parseShared
}

// defTypes maps a DEFtype word to the type character it sets (§4.3).
var defTypes = map[string]byte{"defint": '%', "deflng": '&', "defsng": '!', "defdbl": '#', "defstr": '$'}

// atModuleLevel reports WB1019 for a QB declaration inside a procedure and then
// returns false; the caller skips the statement.
func (p *parser) atModuleLevel(t lexer.Token, kind string) bool {
	if p.proc == nil {
		return true
	}
	p.errorAt(t.Span, "WB1019", "kind", kind)
	return false
}

// parseDefType parses DEFINT, DEFLNG, DEFSNG, DEFDBL and DEFSTR followed by
// letters {, letters} (§4.3).
func parseDefType(p *parser) ast.Stmt {
	t := p.next()
	if !p.atModuleLevel(t, strings.ToUpper(t.Text)) {
		return p.skipBad(t)
	}
	s := &ast.DefTypeStmt{Type: defTypes[wordKey(t)]}
	for {
		r, ok := p.letterRange()
		if !ok {
			return p.skipBad(t)
		}
		s.Ranges = append(s.Ranges, r)
		if !p.got(lexer.COMMA) {
			break
		}
	}
	s.S = p.span(t.Span.Start)
	return s
}

// letterRange parses LETTER [- LETTER] of a DEF statement: lower case, and a
// reversed range is swapped so that From <= To.
func (p *parser) letterRange() (ast.LetterRange, bool) {
	from, ok := p.letter()
	if !ok {
		return ast.LetterRange{}, false
	}
	to := from
	if p.got(lexer.MINUS) {
		if to, ok = p.letter(); !ok {
			return ast.LetterRange{}, false
		}
	}
	if to < from {
		from, to = to, from
	}
	return ast.LetterRange{From: from, To: to}, true
}

// letter reads one ASCII letter, written as a name without suffix, in lower
// case; anything else is WB1010.
func (p *parser) letter() (byte, bool) {
	t := p.cur()
	if t.Kind == lexer.IDENT && t.Suffix == 0 && len(t.Text) == 1 {
		if c := t.Text[0] | 0x20; c >= 'a' && c <= 'z' {
			p.next()
			return c, true
		}
	}
	p.errorAt(t.Span, "WB1010", "expected", "letter", "found", describe(t))
	return 0, false
}

// parseDef parses DEF FNname[(params)] = expr (§4.3): a single-line function,
// ProcDecl{Function, DefFn} whose body returns expr. HeaderSpan, EndSpan and S
// are the statement span; the ReturnStmt has the span of expr. DEF SEG is
// WB4101. A DEF FN without "=" on its line is multi-line (WB4107).
func parseDef(p *parser) ast.Stmt {
	t := p.next()
	n := p.cur()
	if w, ok := qbwords.Statement("def " + wordKey(n)); ok && n.Kind == lexer.IDENT {
		return p.reject(t, n, w)
	}
	if !p.atModuleLevel(t, "DEF FN") {
		return p.skipBad(t)
	}
	if n.Kind != lexer.IDENT || !strings.HasPrefix(strings.ToLower(n.Text), "fn") {
		p.errorAt(n.Span, "WB1010", "expected", "FN name", "found", describe(n))
		return p.skipBad(t)
	}
	d := &ast.ProcDecl{Function: true, DefFn: true, Name: p.ident()}
	if p.got(lexer.LPAREN) {
		d.Params = p.parseParams()
	}
	if !p.got(lexer.EQ) {
		return p.multiLineDef(t)
	}
	value := p.parseExpr()
	d.Body = []ast.Stmt{&ast.ReturnStmt{Base: ast.Base{S: value.Span()}, Value: value}}
	d.S = p.span(t.Span.Start)
	d.HeaderSpan, d.EndSpan = d.S, d.S
	return d
}

// multiLineDef reports a multi-line DEF FN (WB4107, CR-A7) over its header and
// skips the body through END DEF, so that the body's EXIT DEF and END DEF give
// no second error. t is DEF.
func (p *parser) multiLineDef(t lexer.Token) ast.Stmt {
	p.errorAt(source.Span{Start: t.Span.Start, End: p.prevEnd()}, "WB4107")
	for p.kind() != lexer.EOF {
		if p.kind() == lexer.END && isWord(p.peekTok(1), "def") {
			p.next()
			p.next()
			break
		}
		p.next()
	}
	return p.bad(t)
}

// parseDeclare parses DECLARE SUB|FUNCTION name [CDECL] [ALIAS "x"]
// [(params)] (§4.3). CDECL and ALIAS are dropped; parseParam drops SEG and
// leaves AS ANY untyped.
func parseDeclare(p *parser) ast.Stmt {
	t := p.next()
	if !p.atModuleLevel(t, "DECLARE") {
		return p.skipBad(t)
	}
	d := &ast.DeclareStmt{}
	switch p.kind() {
	case lexer.SUB:
	case lexer.FUNCTION:
		d.Function = true
	default:
		p.expect(lexer.SUB, "'Sub' or 'Function'")
		return p.skipBad(t)
	}
	p.next()
	if p.kind() != lexer.IDENT {
		p.expect(lexer.IDENT, "procedure name")
		return p.skipBad(t)
	}
	d.Name = p.ident()
	if isWord(p.cur(), "cdecl") {
		p.next()
	}
	if isWord(p.cur(), "alias") && p.peekKind(1) == lexer.STRING {
		p.next()
		p.next()
	}
	if p.got(lexer.LPAREN) {
		d.HasParams = true
		d.Params = p.parseParams()
	}
	d.S = p.span(t.Span.Start)
	return d
}

// anyType consumes the word ANY after AS in a QB parameter (DECLARE ... AS ANY);
// the parameter keeps a nil Type.
func (p *parser) anyType() bool {
	if p.qb && isWord(p.cur(), "any") {
		p.next()
		return true
	}
	return false
}

// parseCommon parses COMMON [SHARED] [/block/] vars (§4.3) as
// DimStmt{Shared: true}; the block name is dropped.
func parseCommon(p *parser) ast.Stmt {
	t := p.next()
	if !p.atModuleLevel(t, "COMMON") {
		return p.skipBad(t)
	}
	p.got(lexer.SHARED)
	if p.got(lexer.SLASH) {
		if p.kind() == lexer.IDENT {
			p.next()
		}
		p.expect(lexer.SLASH, "'/'")
	}
	d := &ast.DimStmt{Shared: true, Vars: p.dimVars()}
	d.S = p.span(t.Span.Start)
	return d
}

// parseShared parses SHARED vars in a QB file (§4.3). Sema reports WB2134 at
// module level. A modern file keeps WB1011, as before SHARED had a parser.
func parseShared(p *parser) ast.Stmt {
	t := p.next()
	if !p.qb {
		p.errorAt(t.Span, "WB1011", "found", describe(t))
		return p.skipBad(t)
	}
	s := &ast.SharedStmt{Vars: p.dimVars()}
	s.S = p.span(t.Span.Start)
	return s
}

// dimVars parses "var {, var}" as Dim does.
func (p *parser) dimVars() []*ast.DimVar {
	var vars []*ast.DimVar
	for {
		v := p.parseDimVar()
		if v == nil {
			break
		}
		vars = append(vars, v)
		if !p.got(lexer.COMMA) {
			break
		}
	}
	return vars
}

// parseRawData parses DATA in a QB file (§4.4). The lexer gives STRING and
// DATATEXT items between commas; every unquoted item is Raw, numbers included,
// and an item's span is its token's span.
func parseRawData(p *parser) ast.Stmt {
	t := p.next()
	s := &ast.DataStmt{}
	for {
		v := p.cur()
		item := &ast.DataItem{Base: ast.Base{S: v.Span}}
		switch v.Kind {
		case lexer.STRING:
			p.next()
			item.String, item.Text = true, v.Text
		case lexer.DATATEXT:
			p.next()
			item.Raw, item.Text = true, v.Text
		default:
			// An empty item the lexer did not mark: zero width at the stop token.
			item.Raw = true
			item.S = source.Span{Start: v.Span.Start, End: v.Span.Start}
		}
		s.Items = append(s.Items, item)
		if !p.got(lexer.COMMA) {
			break
		}
	}
	s.S = p.span(t.Span.Start)
	return s
}

// parseOptionBase parses OPTION BASE 0|1 in a QB file (P4b-12). It may stand
// anywhere at module level (WB1019 inside a procedure). A value other than 0
// or 1, and a later OPTION BASE with another value than the first, are WB1033
// at the value (CR-B9). t is OPTION; the current token is BASE.
func (p *parser) parseOptionBase(t lexer.Token) ast.Stmt {
	p.next()
	if !p.atModuleLevel(t, "OPTION BASE") {
		return p.skipBad(t)
	}
	n := p.cur()
	v, ok := lexer.IntValue(n.Text)
	if n.Kind != lexer.INT || !ok || v > 1 {
		p.errorAt(n.Span, "WB1033")
		return p.skipBad(t)
	}
	p.next()
	switch base := int(v) + 1; {
	case p.optionBase == 0:
		p.optionBase = base
	case p.optionBase != base:
		p.errorAt(n.Span, "WB1033")
		return p.skipBad(t)
	}
	return &ast.OptionStmt{Base: ast.Base{S: p.span(t.Span.Start)}, Name: "Base", On: v == 1}
}

// fixedString parses "* n" after the type name STRING in a QB file (P4b-11).
// n is an integer literal or a constant name; sema checks 1..32767. ok is
// false for every other type.
func (p *parser) fixedString(name *ast.Ident) (ast.Expr, bool) {
	if !p.qb || p.kind() != lexer.STAR || name.Suffix != 0 || !strings.EqualFold(name.Name, "string") {
		return nil, false
	}
	p.next()
	t := p.cur()
	switch t.Kind {
	case lexer.INT:
		p.next()
		v, _ := lexer.IntValue(t.Text)
		return &ast.IntLit{Base: ast.Base{S: t.Span}, Value: v, Suffix: t.Suffix, Text: t.Text}, true
	case lexer.IDENT:
		return p.ident(), true
	}
	p.errorAt(t.Span, "WB1010", "expected", "string length", "found", describe(t))
	return &ast.BadExpr{Base: ast.Base{S: source.Span{Start: t.Span.Start, End: t.Span.Start}}}, true
}

// lineName reads the keyword LINE as the member name "Line" (P4b-17). This
// applies after "." and as the name of a member Property, Function or Sub, in
// both dialects.
func (p *parser) lineName() *ast.Ident {
	t := p.next()
	return &ast.Ident{Base: ast.Base{S: t.Span}, Name: "Line"}
}
