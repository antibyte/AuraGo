package parser

import (
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/lexer"
)

// The QB file statements of P4c Part J (J.12). OPEN, CLOSE and KILL are
// qbStmtWords entries; PRINT #, INPUT #, LINE INPUT # and WRITE # reach
// fileStmt (qb_stmt.go) from their statement parsers. The forms WasBas lacks
// are WB4102 at the statement word: FOR RANDOM or BINARY, an ACCESS, SHARED
// or LOCK clause, LEN =, the legacy OPEN mode, #n, name, and a literal file
// name with ':' (a DOS device or drive). GET, PUT, FIELD, LSET, RSET, SEEK,
// LOCK, UNLOCK and the record functions are qbwords entries with that code.
func init() {
	qbStmtWords["open"] = parseOpen
	qbStmtWords["close"] = parseClose
	qbStmtWords["close#"] = parseClose
	qbStmtWords["kill"] = parseKill
	qbStmtWords["write#"] = parseWriteFile
}

// fileUnsupported reports the file form feature that WasBas lacks (WB4102)
// at the word t and skips the statement.
func (p *parser) fileUnsupported(t lexer.Token, feature string) ast.Stmt {
	p.errorAt(t.Span, "WB4102", "feature", feature)
	return p.skipBad(t)
}

// fileMode is the wb_io.open mode of the word after FOR: 1 INPUT, 2 OUTPUT,
// 3 APPEND, or 0.
func fileMode(t lexer.Token) int {
	switch {
	case t.Kind == lexer.INPUT:
		return 1
	case isWord(t, "output"):
		return 2
	case isWord(t, "append"):
		return 3
	}
	return 0
}

// deviceName reports a literal file name with ':' after the word t and
// returns its WB4102 feature, such as OPEN "COM1:".
func deviceName(t lexer.Token, name ast.Expr) (string, bool) {
	lit, ok := name.(*ast.StringLit)
	if !ok || !strings.Contains(lit.Value, ":") {
		return "", false
	}
	return strings.ToUpper(t.Text) + " \"" + lit.Value + "\"", true
}

// parseOpen parses OPEN name FOR INPUT|OUTPUT|APPEND AS [#]n.
func parseOpen(p *parser) ast.Stmt {
	t := p.next()
	s := &ast.OpenStmt{Name: p.parseExpr()}
	if p.kind() == lexer.COMMA {
		return p.fileUnsupported(t, "OPEN mode, #n, name")
	}
	if _, ok := p.expect(lexer.FOR, "'For'"); !ok {
		return p.skipBad(t)
	}
	m := p.cur()
	if s.Mode = fileMode(m); s.Mode == 0 {
		if isWord(m, "random") || isWord(m, "binary") {
			return p.fileUnsupported(t, "FOR "+strings.ToUpper(m.Text))
		}
		p.errorAt(m.Span, "WB1010", "expected", "INPUT, OUTPUT or APPEND", "found", describe(m))
		return p.skipBad(t)
	}
	p.next()
	if c := p.cur(); isWord(c, "access") || isWord(c, "lock") || c.Kind == lexer.SHARED {
		return p.fileUnsupported(t, strings.ToUpper(c.Text))
	}
	if _, ok := p.expect(lexer.AS, "'As'"); !ok {
		return p.skipBad(t)
	}
	p.got(lexer.HASH)
	s.Number = p.parseExpr()
	if isWord(p.cur(), "len") {
		return p.fileUnsupported(t, "LEN =")
	}
	if feature, ok := deviceName(t, s.Name); ok {
		return p.fileUnsupported(t, feature)
	}
	s.S = p.span(t.Span.Start)
	return s
}

// parseClose parses CLOSE [[#]n {, [#]n}]; CLOSE alone closes every file.
// "CLOSE#1" is the word CLOSE with the suffix '#', then the number.
func parseClose(p *parser) ast.Stmt {
	t := p.next()
	s := &ast.CloseStmt{}
	for !p.isEOS() {
		p.got(lexer.HASH)
		s.Numbers = append(s.Numbers, p.parseExpr())
		if !p.got(lexer.COMMA) {
			break
		}
	}
	s.S = p.span(t.Span.Start)
	return s
}

// parseKill parses KILL name.
func parseKill(p *parser) ast.Stmt {
	t := p.next()
	s := &ast.KillStmt{Name: p.parseExpr()}
	if feature, ok := deviceName(t, s.Name); ok {
		return p.fileUnsupported(t, feature)
	}
	s.S = p.span(t.Span.Start)
	return s
}

// parseWriteFile parses WRITE#n, items: the word WRITE with the suffix '#'.
func parseWriteFile(p *parser) ast.Stmt {
	t := p.next()
	return p.fileStmt(t, "WRITE #")
}

// fileInput parses the targets of INPUT #n, (no prompt).
func (p *parser) fileInput(t lexer.Token, file ast.Expr) ast.Stmt {
	s := &ast.InputStmt{File: file}
	s.Targets = append(s.Targets, p.parseTarget())
	for p.got(lexer.COMMA) {
		s.Targets = append(s.Targets, p.parseTarget())
	}
	s.S = p.span(t.Span.Start)
	return s
}

// fileLineInput parses the target of LINE INPUT #n,.
func (p *parser) fileLineInput(t lexer.Token, file ast.Expr) ast.Stmt {
	s := &ast.LineInputStmt{File: file, Target: p.parseTarget()}
	s.S = p.span(t.Span.Start)
	return s
}

// fileWrite parses the items of WRITE #n, [items].
func (p *parser) fileWrite(t lexer.Token, file ast.Expr) ast.Stmt {
	s := &ast.WriteStmt{File: file}
	if !p.isEOS() {
		s.Items = append(s.Items, p.parseExpr())
		for p.got(lexer.COMMA) {
			s.Items = append(s.Items, p.parseExpr())
		}
	}
	s.S = p.span(t.Span.Start)
	return s
}
