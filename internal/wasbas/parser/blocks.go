package parser

import (
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/lexer"
)

func init() {
	stmtParsers[lexer.TRY] = parseTry
	stmtParsers[lexer.THROW] = parseThrow
}

// parseTry parses Try ... [Catch ...]... [Finally ...] End Try (Part 0
// section 4.11). The whole statement is one Try block, so Exit Try works in
// the body, the Catch clauses and Finally.
//   - A Catch or Finally after Finally is WB1031 and dropped.
//   - A Try with neither Catch nor Finally is WB1013.
func parseTry(p *parser) ast.Stmt {
	t := p.next()
	s := &ast.TryStmt{}
	p.endStmt()
	if !p.push("Try", ast.BlockTry, t.Span) {
		s.S = p.span(t.Span.Start)
		return s
	}
	s.Body = p.parseBlock()
	for {
		c := p.cur()
		if c.Kind != lexer.CATCH && c.Kind != lexer.FINALLY {
			break
		}
		p.next()
		cl := &ast.CatchClause{}
		if c.Kind == lexer.CATCH {
			p.catchHeader(cl)
		}
		p.endStmt()
		cl.Body = p.parseBlock()
		cl.S = p.span(c.Span.Start)
		switch {
		case s.HasFinally:
			p.errorAt(c.Span, "WB1031", "member", tokenWord(c), "container", "a Try block after Finally")
		case c.Kind == lexer.CATCH:
			s.Catches = append(s.Catches, cl)
		default:
			s.HasFinally, s.FinallySpan, s.Finally = true, c.Span, cl.Body
		}
	}
	s.EndSpan = p.endBlock(t, "Try")
	if len(s.Catches) == 0 && !s.HasFinally {
		p.errorAt(t.Span, "WB1013", "opener", "Try", "closer", "Catch or Finally")
	}
	p.pop()
	s.S = p.span(t.Span.Start)
	return s
}

// catchHeader parses "[e [As T]] [When cond]" after Catch.
func (p *parser) catchHeader(cl *ast.CatchClause) {
	if p.kind() == lexer.IDENT && !p.whenAhead() {
		cl.Var = p.ident()
		if p.got(lexer.AS) {
			cl.Type = p.typeRef(false)
		}
	}
	if p.whenAhead() {
		p.next()
		cl.When = p.parseExpr()
	}
}

// whenAhead reports the word When starting a Catch filter. It does not count
// when As or the end of the statement follows, so a variable named When stays
// a name.
func (p *parser) whenAhead() bool {
	return isWord(p.cur(), "when") && p.peekKind(1) != lexer.AS && !p.eosAt(1)
}

// parseThrow parses Throw [expr].
func parseThrow(p *parser) ast.Stmt {
	t := p.next()
	s := &ast.ThrowStmt{}
	if !p.isEOS() {
		s.X = p.parseExpr()
	}
	s.S = p.span(t.Span.Start)
	return s
}

// parseForEach parses "For Each x [As T] In e ... Next [x]" after the For
// token t. The block is a For block, so Exit For and Continue For work in it.
// A missing In is WB1010, and a wrong Next name WB1015.
func (p *parser) parseForEach(t lexer.Token) ast.Stmt {
	p.next()
	s := &ast.ForEachStmt{Var: p.ident()}
	if p.got(lexer.AS) {
		s.Type = p.parseTypeRef()
	}
	if isWord(p.cur(), "in") {
		p.next()
		s.In = p.parseExpr()
	} else {
		p.errorAt(p.cur().Span, "WB1010", "expected", "'In'", "found", describe(p.cur()))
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
			if !strings.EqualFold(s.NextVar.Name, s.Var.Name) {
				p.errorAt(s.NextVar.S, "WB1015", "found", s.NextVar.Name, "expected", s.Var.Name)
			}
		}
	} else {
		p.missing(t, "For")
	}
	s.S = p.span(t.Span.Start)
	return s
}
