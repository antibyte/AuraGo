package parser

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/lexer"
)

// objectInitializer parses New T(...) With {.Name = value, ...}.
func (p *parser) objectInitializer(n *ast.NewExpr, start lexer.Token) ast.Expr {
	p.next()
	p.expect(lexer.LBRACE, "'{'")
	e := &ast.InitExpr{New: n}
	if !p.got(lexer.RBRACE) {
		for {
			t := p.cur()
			p.expect(lexer.DOT, "'.'")
			name := p.memberName()
			if name == nil {
				p.skipToEOS()
				return &ast.BadExpr{Base: ast.Base{S: t.Span}}
			}
			p.expect(lexer.EQ, "'='")
			v := p.parseExpr()
			target := &ast.SelectorExpr{Base: ast.Base{S: name.S}, X: n, Sel: name}
			e.Fields = append(e.Fields, &ast.InitField{Base: ast.Base{S: p.span(t.Span.Start)}, Target: target, Value: v})
			if !p.got(lexer.COMMA) {
				break
			}
		}
		p.expect(lexer.RBRACE, "',' or '}'")
	}
	e.S = p.span(start.Span.Start)
	return p.postfixDot(e)
}
