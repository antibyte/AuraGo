package parser

import (
	"fmt"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/lexer"
)

// With is lowered to a scoped binding so the receiver is evaluated once.
func (p *parser) parseWith() ast.Stmt {
	t := p.next()
	receiver := p.parseExpr()
	p.endStmt()
	if !p.push("With", 0, t.Span) {
		return p.bad(t)
	}
	old := p.withName
	p.withName = fmt.Sprintf("@with%d", t.Span.Start.Offset)
	name := &ast.Ident{Base: ast.Base{S: t.Span}, Name: p.withName}
	body := p.parseBlock()
	p.endBlock(t, "With")
	p.withName = old
	p.pop()
	span := p.span(t.Span.Start)
	dim := &ast.DimStmt{Base: ast.Base{S: t.Span}, Vars: []*ast.DimVar{{
		Base: ast.Base{S: t.Span}, Name: name, Init: receiver, Alias: true,
	}}}
	return &ast.IfStmt{Base: ast.Base{S: span}, Cond: &ast.BoolLit{Base: ast.Base{S: t.Span}, Value: true}, Then: append([]ast.Stmt{dim}, body...)}
}

func (p *parser) withIdent(t lexer.Token) *ast.Ident {
	return &ast.Ident{Base: ast.Base{S: t.Span}, Name: p.withName}
}

func (p *parser) withMemberStmt() ast.Stmt {
	t := p.cur()
	target := p.postfix(p.withIdent(t))
	if op, ok := assignOp(p.kind()); ok {
		p.next()
		value := p.parseExpr()
		return &ast.AssignStmt{Base: ast.Base{S: p.span(t.Span.Start)}, Target: target, Op: op, Value: value}
	}
	if call, ok := p.qualifiedCall(target, t.Span.Start); ok {
		return call
	}
	return p.exprStmt(t, target)
}
