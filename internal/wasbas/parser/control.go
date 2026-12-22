package parser

import (
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/lexer"
)

func init() {
	stmtParsers[lexer.IF] = parseIf
	stmtParsers[lexer.SELECT] = parseSelect
	stmtParsers[lexer.FOR] = parseFor
	stmtParsers[lexer.DO] = parseDo
	stmtParsers[lexer.WHILE] = parseWhile
}

func parseIf(p *parser) ast.Stmt {
	t := p.next()
	s := &ast.IfStmt{Cond: p.parseExpr()}
	if !p.thenWord() {
		p.skipToEOS()
		s.S = p.span(t.Span.Start)
		return s
	}
	if k := p.kind(); k != lexer.NEWLINE && k != lexer.EOF {
		s.SingleLine = true
		p.singleLine++
		s.Then = p.lineBranch()
		if p.got(lexer.ELSE) {
			s.HasElse = true
			s.Else = p.lineBranch()
		}
		p.singleLine--
	} else {
		p.parseBlockIf(s, t)
	}
	s.S = p.span(t.Span.Start)
	return s
}

// singleLineStmts parses ':'-separated statements up to the end of the line or 'Else'.
func (p *parser) singleLineStmts() []ast.Stmt {
	var list []ast.Stmt
	for {
		for p.kind() == lexer.COLON {
			p.next()
		}
		if k := p.kind(); k == lexer.NEWLINE || k == lexer.EOF || k == lexer.ELSE {
			return list
		}
		start := p.pos
		if st := p.parseStmt(); st != nil {
			list = append(list, st)
		}
		p.endStmt()
		if p.pos == start {
			p.next()
		}
	}
}

func (p *parser) parseBlockIf(s *ast.IfStmt, t lexer.Token) {
	if !p.push("If", 0, t.Span) {
		return
	}
	s.Then = p.parseBlock()
	for more := true; more; {
		c := p.cur()
		switch c.Kind {
		case lexer.ELSEIF:
			p.next()
			cl := &ast.ElseIfClause{Cond: p.parseExpr()}
			p.expect(lexer.THEN, "'Then'")
			p.endStmt()
			if s.HasElse {
				p.errorAt(c.Span, "WB1018", "clause", "ElseIf")
			}
			cl.Body = p.parseBlock()
			cl.S = p.span(c.Span.Start)
			if !s.HasElse {
				s.ElseIfs = append(s.ElseIfs, cl)
			}
		case lexer.ELSE:
			p.next()
			p.endStmt()
			if s.HasElse {
				p.errorAt(c.Span, "WB1018", "clause", "Else")
				p.parseBlock()
				continue
			}
			s.HasElse = true
			s.Else = p.parseBlock()
		default:
			more = false
		}
	}
	p.pop()
	if p.kind() == lexer.END && p.peekKind(1) == lexer.IF {
		p.next()
		p.next()
		return
	}
	p.missing(t, "If")
}

func parseSelect(p *parser) ast.Stmt {
	t := p.next()
	p.expect(lexer.CASE, "'Case'")
	s := &ast.SelectStmt{Subject: p.parseExpr()}
	p.endStmt()
	if !p.push("Select", ast.BlockSelect, t.Span) {
		s.S = p.span(t.Span.Start)
		return s
	}
	for p.kind() == lexer.NEWLINE || p.kind() == lexer.COLON {
		p.next()
	}
	if k := p.kind(); k != lexer.CASE && k != lexer.EOF && !p.closesOuter() {
		p.errorAt(p.cur().Span, "WB1010", "expected", "'Case'", "found", describe(p.cur()))
		p.parseBlock()
	}
	sawElse := false
	for p.kind() == lexer.CASE {
		c := p.next()
		cl := &ast.CaseClause{}
		if p.got(lexer.ELSE) {
			cl.Else = true
		} else {
			cl.Items = p.parseCaseItems()
		}
		if sawElse {
			p.errorAt(c.Span, "WB1017")
		}
		p.endStmt()
		cl.Body = p.parseBlock()
		cl.S = p.span(c.Span.Start)
		s.Cases = append(s.Cases, cl)
		sawElse = sawElse || cl.Else
	}
	p.pop()
	if p.kind() == lexer.END && p.peekKind(1) == lexer.SELECT {
		p.next()
		p.next()
	} else {
		p.missing(t, "Select")
	}
	s.S = p.span(t.Span.Start)
	return s
}

func (p *parser) parseCaseItems() []*ast.CaseItem {
	var items []*ast.CaseItem
	for {
		start := p.cur().Span.Start
		it := &ast.CaseItem{}
		switch {
		case p.got(lexer.IS):
			it.Kind = ast.CaseIs
			if op, ok := compareOp(p.kind()); ok {
				p.next()
				it.Op = op
			} else {
				p.errorAt(p.cur().Span, "WB1010", "expected", "comparison operator", "found", describe(p.cur()))
			}
			it.X = p.parseExpr()
		default:
			if op, ok := compareOp(p.kind()); ok {
				p.next()
				it.Kind, it.Op = ast.CaseIs, op
				it.X = p.parseExpr()
				break
			}
			it.Kind = ast.CaseValue
			it.X = p.parseExpr()
			if p.got(lexer.TO) {
				it.Kind = ast.CaseRange
				it.Y = p.parseExpr()
			}
		}
		it.S = p.span(start)
		items = append(items, it)
		if !p.got(lexer.COMMA) {
			return items
		}
	}
}

func parseFor(p *parser) ast.Stmt {
	t := p.next()
	if p.kind() == lexer.IDENT && strings.EqualFold(p.cur().Text, "each") && p.peekKind(1) == lexer.IDENT {
		return p.parseForEach(t)
	}
	s := &ast.ForStmt{}
	if p.kind() == lexer.IDENT {
		s.Var = p.ident()
	} else {
		p.expect(lexer.IDENT, "loop variable")
	}
	if p.got(lexer.AS) {
		s.Type = p.parseTypeRef()
	}
	p.expect(lexer.EQ, "'='")
	s.Start = p.parseExpr()
	p.expect(lexer.TO, "'To'")
	s.End = p.parseExpr()
	if p.got(lexer.STEP) {
		s.Step = p.parseExpr()
	}
	p.endStmt()
	if !p.push("For", ast.BlockFor, t.Span) {
		s.S = p.span(t.Span.Start)
		return s
	}
	s.Body = p.parseBlock()
	p.pop()
	if p.got(lexer.NEXT) {
		if p.kind() == lexer.IDENT {
			s.NextVar = p.ident()
			if s.Var != nil && !strings.EqualFold(s.NextVar.Name, s.Var.Name) {
				p.errorAt(s.NextVar.S, "WB1015", "found", s.NextVar.Name, "expected", s.Var.Name)
			}
		}
	} else {
		p.missing(t, "For")
	}
	s.S = p.span(t.Span.Start)
	return s
}

func parseDo(p *parser) ast.Stmt {
	t := p.next()
	s := &ast.DoStmt{}
	if k := p.kind(); k == lexer.WHILE || k == lexer.UNTIL {
		p.next()
		s.Test = ast.DoPre
		s.Until = k == lexer.UNTIL
		s.Cond = p.parseExpr()
	}
	p.endStmt()
	if !p.push("Do", ast.BlockDo, t.Span) {
		s.S = p.span(t.Span.Start)
		return s
	}
	s.Body = p.parseBlock()
	p.pop()
	if p.got(lexer.LOOP) {
		if k := p.kind(); k == lexer.WHILE || k == lexer.UNTIL {
			kt := p.next()
			cond := p.parseExpr()
			if s.Test == ast.DoPre {
				p.errorAt(kt.Span, "WB1016")
			} else {
				s.Test = ast.DoPost
				s.Until = k == lexer.UNTIL
				s.Cond = cond
			}
		}
	} else {
		p.missing(t, "Do")
	}
	s.S = p.span(t.Span.Start)
	return s
}

func parseWhile(p *parser) ast.Stmt {
	t := p.next()
	s := &ast.WhileStmt{Cond: p.parseExpr()}
	p.endStmt()
	if !p.push("While", ast.BlockWhile, t.Span) {
		s.S = p.span(t.Span.Start)
		return s
	}
	s.Body = p.parseBlock()
	p.pop()
	if !p.qb && p.kind() == lexer.END && p.peekKind(1) == lexer.WHILE {
		p.next()
		p.next()
	} else if !p.got(lexer.WEND) {
		p.missing(t, "While")
	}
	s.S = p.span(t.Span.Start)
	return s
}
