package parser

import (
	"slices"
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/builtins"
	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/lexer"
	"aurago/internal/wasbas/qbwords"
	"aurago/internal/wasbas/source"
)

// qbStmtWords maps a QB statement word to its parser (C.6). The key is the word
// in lower case plus its suffix ("mid$"). qb_stmt.go and qb_decl.go fill the
// map in init(), which avoids an initialization cycle; P4c adds its words the
// same way.
var qbStmtWords = map[string]stmtFunc{}

func init() {
	qbStmtWords["resume"] = parseResume
	qbStmtWords["error"] = parseErrorStmt
	qbStmtWords["swap"] = parseSwap
	qbStmtWords["mid$"] = parseMidAssign
	qbStmtWords["write"] = parseWrite
	qbStmtWords["system"] = parseSystem
	qbStmtWords["key"] = parseKey
}

// splitNext rewrites "NEXT a, b" as "NEXT a : NEXT b" in a QB file (P4b-13),
// so that each NEXT closes one For. The made-up COLON and NEXT tokens take the
// comma's span.
func splitNext(toks []lexer.Token) []lexer.Token {
	out := make([]lexer.Token, 0, len(toks))
	inNext := false
	for i, t := range toks {
		split := inNext && t.Kind == lexer.COMMA && toks[i-1].Kind == lexer.IDENT &&
			i+1 < len(toks) && toks[i+1].Kind == lexer.IDENT
		switch {
		case split:
			colon := lexer.Token{Kind: lexer.COLON, Span: t.Span, Text: ":"}
			next := lexer.Token{Kind: lexer.NEXT, Span: t.Span, Text: "NEXT"}
			out = append(out, colon, next)
			continue
		case t.Kind == lexer.NEXT:
			inNext = true
		case t.Kind == lexer.IDENT:
			// A name keeps the state: "NEXT a" may go on with ", b".
		default:
			inNext = false
		}
		out = append(out, t)
	}
	return out
}

// wordKey is the lookup key of a word: lower case plus its suffix ("mid$").
func wordKey(t lexer.Token) string {
	key := strings.ToLower(t.Text)
	if t.Suffix != 0 {
		key += string(t.Suffix)
	}
	return key
}

// peekTok returns the token n places ahead, or the last token (EOF) at the end.
func (p *parser) peekTok(n int) lexer.Token {
	if i := p.pos + n; i < len(p.toks) {
		return p.toks[i]
	}
	return p.toks[len(p.toks)-1]
}

// isZero reports whether t is the number 0 (ON ERROR GOTO 0, RESUME 0).
func isZero(t lexer.Token) bool {
	v, ok := lexer.IntValue(t.Text)
	return t.Kind == lexer.INT && ok && v == 0
}

// skipBad skips the rest of the statement and returns a BadStmt from t.
func (p *parser) skipBad(t lexer.Token) ast.Stmt {
	p.skipToEOS()
	return p.bad(t)
}

// qbLabel reports whether "Name:" at the start of a line, with a statement
// after it, is a label. That holds only in QB files, and only when Name is
// neither a builtin nor a QB statement word (P4b-13, CR-A13), so "CLS: PRINT"
// stays a call.
func (p *parser) qbLabel(t lexer.Token) bool {
	if !p.qb || builtins.Lookup(t.Text) != nil {
		return false
	}
	key := wordKey(t)
	if _, ok := qbStmtWords[key]; ok {
		return false
	}
	_, ok := qbwords.Statement(key)
	return !ok
}

// qbStmt parses the QB statement word at the current IDENT (C.6): a
// qbStmtWords entry, else a qbwords entry, which is rejected with its code. ok
// is false outside QB files, before an assignment, "." or ":=", and for every
// other name.
func (p *parser) qbStmt() (ast.Stmt, bool) {
	if !p.qb {
		return nil, false
	}
	next := p.peekKind(1)
	if _, isAssign := assignOp(next); isAssign || next == lexer.DOT || next == lexer.COLONEQ {
		return nil, false
	}
	if fn, ok := qbStmtWords[wordKey(p.cur())]; ok {
		return fn(p), true
	}
	return p.rejectWord()
}

// rejectWord reports the qbwords entry of the statement at the current token.
// It tries the two-word key, then the "(" key, then the word itself (C.5). It
// skips the statement and returns a BadStmt; ok is false when the table has no
// entry.
func (p *parser) rejectWord() (ast.Stmt, bool) {
	t, n := p.cur(), p.peekTok(1)
	key := wordKey(t)
	if n.Kind == lexer.IDENT || n.Kind.IsKeyword() {
		if w, ok := qbwords.Statement(key + " " + wordKey(n)); ok {
			return p.reject(t, n, w), true
		}
	}
	if n.Kind == lexer.LPAREN {
		if w, ok := qbwords.Statement(key + "("); ok {
			return p.reject(t, t, w), true
		}
	}
	if w, ok := qbwords.Statement(key); ok {
		return p.reject(t, t, w), true
	}
	return nil, false
}

// reject reports w over the tokens first to last, skips the rest of the
// statement and returns a BadStmt.
func (p *parser) reject(first, last lexer.Token, w qbwords.Word) ast.Stmt {
	p.reportWord(source.Span{Start: first.Span.Start, End: last.Span.End}, w)
	return p.skipBad(first)
}

// reportWord reports a qbwords entry. The {feature} argument is passed only
// when the code's template has it (WB4107 has none).
func (p *parser) reportWord(s source.Span, w qbwords.Word) {
	code := diag.Code(w.Code)
	if e, ok := diag.Lookup(code); ok && slices.Contains(e.Args, "feature") {
		p.errorAt(s, code, "feature", w.Feature)
		return
	}
	p.errorAt(s, code)
}

// parseGoSub parses GOSUB label (§4.2). Modern files keep parseUnsupported.
func parseGoSub(p *parser) ast.Stmt {
	if !p.qb {
		return parseUnsupported(p)
	}
	t := p.next()
	label := p.labelRef()
	if label == nil {
		return p.skipBad(t)
	}
	return &ast.GoSubStmt{Base: ast.Base{S: p.span(t.Span.Start)}, Label: label}
}

// parseGoSubReturn parses RETURN [label] in a QB file. It is always a GOSUB
// return, also inside a SUB or FUNCTION (C.4).
func parseGoSubReturn(p *parser) ast.Stmt {
	t := p.next()
	s := &ast.GoSubReturnStmt{}
	if !p.isEOS() {
		if s.Label = p.labelRef(); s.Label == nil {
			return p.skipBad(t)
		}
	}
	s.S = p.span(t.Span.Start)
	return s
}

// parseOn parses the ON statements of a QB file (§4.2): ON [LOCAL] ERROR ...,
// the event traps (WB4104) and ON expr GOTO|GOSUB labels. Modern files keep
// parseUnsupported.
func parseOn(p *parser) ast.Stmt {
	if !p.qb {
		return parseUnsupported(p)
	}
	t := p.next()
	if isWord(p.cur(), "local") && isWord(p.peekTok(1), "error") {
		p.next()
	}
	if isWord(p.cur(), "error") {
		return p.parseOnError(t)
	}
	if n := p.cur(); n.Kind == lexer.IDENT {
		if w, ok := qbwords.Statement("on " + wordKey(n)); ok {
			return p.reject(t, n, w)
		}
	}
	s := &ast.OnGoToStmt{Index: p.parseExpr()}
	switch p.kind() {
	case lexer.GOTO:
	case lexer.GOSUB:
		s.GoSub = true
	default:
		p.expect(lexer.GOTO, "'GoTo' or 'GoSub'")
		return p.skipBad(t)
	}
	p.next()
	for {
		label := p.labelRef()
		if label == nil {
			return p.skipBad(t)
		}
		s.Labels = append(s.Labels, label)
		if !p.got(lexer.COMMA) {
			break
		}
	}
	s.S = p.span(t.Span.Start)
	return s
}

// parseOnError parses the rest of ON [LOCAL] ERROR: GOTO label, GOTO 0 or
// RESUME NEXT (§4.2). t is the ON token; the current token is ERROR.
func (p *parser) parseOnError(t lexer.Token) ast.Stmt {
	p.next()
	s := &ast.OnErrorStmt{}
	switch {
	case p.got(lexer.GOTO):
		if isZero(p.cur()) {
			p.next()
		} else if s.Label = p.labelRef(); s.Label == nil {
			return p.skipBad(t)
		}
	case isWord(p.cur(), "resume") && p.peekKind(1) == lexer.NEXT:
		p.next()
		p.next()
		s.ResumeNext = true
	default:
		p.errorAt(p.cur().Span, "WB1010", "expected", "'GoTo' or 'Resume Next'", "found", describe(p.cur()))
		return p.skipBad(t)
	}
	s.S = p.span(t.Span.Start)
	return s
}

// parseResume parses RESUME, RESUME 0, RESUME NEXT and RESUME label (§4.2).
func parseResume(p *parser) ast.Stmt {
	t := p.next()
	s := &ast.ResumeStmt{}
	switch {
	case p.isEOS():
	case p.kind() == lexer.NEXT:
		p.next()
		s.Next = true
	case isZero(p.cur()):
		p.next()
	default:
		if s.Label = p.labelRef(); s.Label == nil {
			return p.skipBad(t)
		}
	}
	s.S = p.span(t.Span.Start)
	return s
}

// parseErrorStmt parses ERROR n (§4.2).
func parseErrorStmt(p *parser) ast.Stmt {
	t := p.next()
	s := &ast.ErrorStmt{Number: p.parseExpr()}
	s.S = p.span(t.Span.Start)
	return s
}

// parseSwap parses SWAP a, b (§4.5); sema checks that both are variables.
func parseSwap(p *parser) ast.Stmt {
	t := p.next()
	s := &ast.SwapStmt{A: p.parseTarget()}
	if _, ok := p.expect(lexer.COMMA, "','"); !ok {
		return p.skipBad(t)
	}
	s.B = p.parseTarget()
	s.S = p.span(t.Span.Start)
	return s
}

// parseMidAssign parses MID$(target, start[, length]) = value (§4.5). Only a
// MID$ at the start of a statement is an assignment; in an expression it stays
// a call.
func parseMidAssign(p *parser) ast.Stmt {
	t := p.next()
	s := &ast.MidAssignStmt{}
	if _, ok := p.expect(lexer.LPAREN, "'('"); !ok {
		return p.skipBad(t)
	}
	s.Target = p.parseExpr()
	if _, ok := p.expect(lexer.COMMA, "','"); !ok {
		return p.skipBad(t)
	}
	s.Start = p.parseExpr()
	if p.got(lexer.COMMA) {
		s.Length = p.parseExpr()
	}
	if _, ok := p.expect(lexer.RPAREN, "')'"); !ok {
		return p.skipBad(t)
	}
	if _, ok := p.expect(lexer.EQ, "'='"); !ok {
		return p.skipBad(t)
	}
	s.Value = p.parseExpr()
	s.S = p.span(t.Span.Start)
	return s
}

// parseWrite parses WRITE [expr {, expr}] (§4.5). WRITE # is P4c.
func parseWrite(p *parser) ast.Stmt {
	t := p.next()
	if p.kind() == lexer.HASH {
		return p.fileStmt(t, "WRITE #")
	}
	s := &ast.WriteStmt{}
	if !p.isEOS() {
		s.Items = append(s.Items, p.parseExpr())
		for p.got(lexer.COMMA) {
			s.Items = append(s.Items, p.parseExpr())
		}
	}
	s.S = p.span(t.Span.Start)
	return s
}

// parseSystem parses SYSTEM: an End without a code (§4.2).
func parseSystem(p *parser) ast.Stmt {
	t := p.next()
	return &ast.EndStmt{Base: ast.Base{S: t.Span}}
}

// parseKey parses KEY ON and KEY OFF, which give no node (C.4). Every other KEY
// form is rejected through qbwords: KEY(n) with WB4104, the rest with WB4103.
func parseKey(p *parser) ast.Stmt {
	if n := p.peekTok(1); n.Kind == lexer.ON || isWord(n, "off") {
		p.next()
		p.next()
		return nil
	}
	s, _ := p.rejectWord()
	return s
}

// thenWord consumes THEN. In QB files a GOTO may stand in its place, because
// "IF c GOTO lbl" is "IF c THEN GOTO lbl" (CR-A6); the GOTO stays for the
// branch to parse.
func (p *parser) thenWord() bool {
	if p.qb && p.kind() == lexer.GOTO {
		return true
	}
	_, ok := p.expect(lexer.THEN, "'Then'")
	return ok
}

// lineBranch parses the statements of a single-line If branch. In QB files a
// line number alone is a GoTo with the number's span (P4b-13).
func (p *parser) lineBranch() []ast.Stmt {
	if p.qb && p.kind() == lexer.INT {
		t := p.next()
		label := &ast.Ident{Base: ast.Base{S: t.Span}, Name: t.Text}
		return []ast.Stmt{&ast.GoToStmt{Base: ast.Base{S: t.Span}, Label: label}}
	}
	return p.singleLineStmts()
}

// parsePrintUsing parses PRINT USING f; v {(; | ,) v} [; | ,] (§4.6). The items
// have the plain Print shape and every item has a Value; the ";" after the
// format is not an item. t is PRINT; the current token is USING.
func (p *parser) parsePrintUsing(t lexer.Token, s *ast.PrintStmt) ast.Stmt {
	p.next()
	s.Using = p.parseExpr()
	if _, ok := p.expect(lexer.SEMI, "';'"); !ok {
		return p.skipBad(t)
	}
	for {
		start := p.cur().Span.Start
		item := &ast.PrintItem{Value: p.parseExpr()}
		switch p.kind() {
		case lexer.SEMI:
			item.Sep = ';'
			p.next()
		case lexer.COMMA:
			item.Sep = ','
			p.next()
		}
		item.S = p.span(start)
		s.Items = append(s.Items, item)
		if item.Sep == 0 || p.isEOS() {
			break
		}
	}
	s.S = p.span(t.Span.Start)
	return s
}

// fileStmt parses the file forms PRINT #, INPUT #, LINE INPUT # and WRITE #
// (P4c J2, J.12; the forms are in qb_files.go): the number and its comma,
// then the rest of the form. t is the statement's first token; the current
// token is the HASH, or the number after the word WRITE#. feature names the
// form.
func (p *parser) fileStmt(t lexer.Token, feature string) ast.Stmt {
	p.got(lexer.HASH)
	file := p.parseExpr()
	if _, ok := p.expect(lexer.COMMA, "','"); !ok {
		return p.skipBad(t)
	}
	switch feature {
	case "PRINT #":
		return p.printRest(t, &ast.PrintStmt{File: file})
	case "INPUT #":
		return p.fileInput(t, file)
	case "LINE INPUT #":
		return p.fileLineInput(t, file)
	}
	return p.fileWrite(t, file)
}

// lineGraphics parses QB LINE graphics (§4.8, P4c F2). t is LINE.
func (p *parser) lineGraphics(t lexer.Token) ast.Stmt {
	return p.qbLine(t)
}

// defEnd rejects EXIT DEF and END DEF (WB4107, CR-A7). t is EXIT or END; the
// current token is DEF.
func (p *parser) defEnd(t lexer.Token) ast.Stmt {
	w, _ := qbwords.Statement(wordKey(t) + " def")
	return p.reject(t, p.cur(), w)
}

// callWord rejects CALL ABSOLUTE, CALL INTERRUPT and CALL INTERRUPTX (WB4101).
// t is CALL; the current token is the procedure name.
func (p *parser) callWord(t lexer.Token) (ast.Stmt, bool) {
	n := p.cur()
	w, ok := qbwords.Statement("call " + wordKey(n))
	if !ok {
		return nil, false
	}
	return p.reject(t, n, w), true
}

// errNumber is a bare ERR in a QB expression: Err.Number, with every span on
// the word (C.4).
func errNumber(t lexer.Token) ast.Expr {
	b := ast.Base{S: t.Span}
	return &ast.SelectorExpr{Base: b, X: &ast.Ident{Base: b, Name: "Err"}, Sel: &ast.Ident{Base: b, Name: "Number"}}
}

// dialectLine checks a '$DIALECT metacommand. It must be on line 1 (WB1034)
// and have the strict form "'$DIALECT: QB|Modern|Default" of §4.1 (WB1010,
// CR-A10). source.DetectDialect decides what is valid, so the parser and
// FileSet.Add agree.
func (p *parser) dialectLine(t lexer.Token) {
	if t.Span.Start.Line != 1 {
		p.errorAt(t.Span, "WB1034")
		return
	}
	if _, ok := source.DetectDialect("'" + t.Text); ok {
		return
	}
	rest := strings.TrimSpace(t.Text[len("$DIALECT"):])
	if value, ok := strings.CutPrefix(rest, ":"); ok {
		p.errorAt(t.Span, "WB1010", "expected", "QB or Modern", "found", foundText(value))
		return
	}
	p.errorAt(t.Span, "WB1010", "expected", "':'", "found", foundText(rest))
}

// foundText is the {found} text of a '$DIALECT error: the text in quotes, or
// "end of line".
func foundText(s string) string {
	if s = strings.TrimSpace(s); s == "" {
		return "end of line"
	}
	return "'" + s + "'"
}

// includeLine rejects '$INCLUDE (WB4103). The lexer makes it a metacommand in
// QB files only (CR-A11).
func (p *parser) includeLine(t lexer.Token) {
	w, _ := qbwords.Statement("$include")
	p.reportWord(t.Span, w)
}
