package parser

import (
	"aurago/internal/wasbas/ast"
	"strings"
)

// An iterator is a factory of producers. Only enumeration enters its body.
// A producer accepts one visitor and stops when the visitor returns False.
func (p *parser) iteratorDecl() ast.Stmt {
	opener := p.next()
	outer := p.iterator
	p.iterator = true
	d := p.procDecl(false)
	p.iterator = outer
	d.S.Start = opener.Span.Start
	if d.Result == nil || d.Result.Name == nil || !strings.EqualFold(d.Result.Name.Name, "IEnumerable") || len(d.Result.Args) != 1 {
		p.errorAt(d.HeaderSpan, "WB1010", "expected", "IEnumerable(Of T)", "found", "iterator result")
		return d
	}
	pos := d.Result.Base
	item := d.Result.Args[0]
	visit := &ast.TypeRef{Base: pos, Func: &ast.FuncTypeRef{Base: pos, Params: []*ast.TypeRef{item}, Result: &ast.TypeRef{Base: pos, Name: &ast.Ident{Base: pos, Name: "Boolean"}}}}
	d.Result = &ast.TypeRef{Base: pos, Func: &ast.FuncTypeRef{Base: pos, Sub: true, Params: []*ast.TypeRef{visit}, Iterator: true}}
	send := &ast.Param{Base: pos, Name: &ast.Ident{Base: pos, Name: "$yield"}, Type: visit}
	producer := &ast.LambdaExpr{Base: d.Base, Sub: true, Multi: true, Params: []*ast.Param{send}, Body: d.Body, EndSpan: d.EndSpan}
	d.Body = []ast.Stmt{&ast.ReturnStmt{Base: d.Base, Value: producer}}
	return d
}

func (p *parser) yieldItem() ast.Stmt {
	t := p.next()
	value := p.parseExpr()
	pos := ast.Base{S: p.span(t.Span.Start)}
	visit := &ast.CallExpr{Base: pos, Fun: &ast.Ident{Base: pos, Name: "$yield"}, Args: []ast.Expr{value}}
	return &ast.IfStmt{Base: pos, Cond: visit, HasElse: true, Else: []ast.Stmt{&ast.ReturnStmt{Base: pos}}}
}
