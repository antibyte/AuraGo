package parser

import (
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/lexer"
)

func (p *parser) asyncAhead(i int) bool {
	k := p.peekKind(i + 1)
	return !p.qb && (k == lexer.FUNCTION || k == lexer.SUB) && isWord(p.toks[p.pos+i], "async")
}

// The outer signature belongs to the caller. The typed closure keeps the
// lexical scope (including Me) and has its own resumable activation per call.
func (p *parser) asyncDecl(abstract bool) *ast.ProcDecl {
	opener := p.next()
	d := p.procDecl(abstract)
	d.S.Start = opener.Span.Start
	if d.Name == nil {
		return d
	}
	pos := d.Name.Base
	if !d.Function {
		d.Function = true
		d.AsyncSub = true
		d.Result = &ast.TypeRef{Base: pos, Name: &ast.Ident{Base: pos, Name: "Task"}}
	}
	tr := d.Result
	if tr == nil || tr.Name == nil || !strings.EqualFold(tr.Name.Name, "Task") || tr.Qual != nil || len(tr.Args) > 1 || tr.Rank != 0 || tr.Nullable {
		p.errorAt(d.HeaderSpan, "WB1010", "expected", "Task or Task(Of T)", "found", "async result")
		return d
	}
	if abstract {
		return d
	}
	body := &ast.LambdaExpr{Base: d.Base, Multi: true, Async: true, Body: d.Body, EndSpan: d.EndSpan}
	start := &ast.NewExpr{Base: pos, Type: ast.Clone(tr).(*ast.TypeRef), Args: []ast.Expr{body}}
	if len(tr.Args) == 0 {
		body.Sub = true
		start.Args = append(start.Args, &ast.BoolLit{Base: pos, Value: true})
	} else {
		body.Result = ast.Clone(tr.Args[0]).(*ast.TypeRef)
	}
	d.Body = []ast.Stmt{&ast.ReturnStmt{Base: pos, Value: start}}
	return d
}

func (p *parser) awaitAhead() bool {
	return !p.qb && isWord(p.cur(), "await") && (p.callbackAhead(1) || p.peekKind(1) == lexer.LPAREN || p.peekKind(1) == lexer.NEW)
}

func (p *parser) awaitExpr() ast.Expr {
	t := p.next()
	x := p.parsePrimary()
	span := ast.Base{S: p.span(t.Span.Start)}
	return &ast.SelectorExpr{Base: span, X: x, Await: true, Sel: &ast.Ident{Base: ast.Base{S: t.Span}, Name: "Result"}}
}
