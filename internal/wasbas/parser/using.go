package parser

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/lexer"
	"strconv"
)

// Each acquisition nests the following acquisitions inside its Try block.
// This releases in reverse order even when a later initializer throws.
// Preserve the original handle so rebinding the local cannot leak it.
func (p *parser) parseUsing() ast.Stmt {
	t := p.next()
	var resources []*ast.DimVar
	for {
		var item *ast.DimVar
		if p.kind() == lexer.IDENT && (p.peekKind(1) == lexer.AS || p.peekKind(1) == lexer.EQ) {
			item = p.parseDimVar()
			if item == nil {
				break
			}
		} else {
			x := p.parseExpr()
			if x == nil {
				break
			}
			item = &ast.DimVar{Base: ast.Base{S: x.Span()}, Init: x}
		}
		resources = append(resources, item)
		if !p.got(lexer.COMMA) {
			break
		}
	}
	p.endStmt()
	if !p.push("Using", ast.BlockTry, t.Span) {
		return p.bad(t)
	}
	body := p.parseBlock()
	end := p.endBlock(t, "Using")
	p.pop()
	scope := ast.Base{S: p.span(t.Span.Start)}
	for i := len(resources) - 1; i >= 0; i-- {
		item := resources[i]
		pos := item.Base
		key := "$resource" + strconv.Itoa(pos.S.Start.Offset)
		id := func(name string) *ast.Ident { return &ast.Ident{Base: pos, Name: name} }
		var prefix []ast.Stmt
		if item.Name != nil {
			prefix = append(prefix, &ast.DimStmt{Base: pos, Vars: []*ast.DimVar{item}})
			item = &ast.DimVar{Base: pos, Init: id(item.Name.Name)}
		}
		item.Name = id(key)
		prefix = append(prefix, &ast.DimStmt{Base: pos, Vars: []*ast.DimVar{item}})
		exists := &ast.IsExpr{Base: pos, Not: true, OpSpan: pos.S, X: id(key), Y: &ast.NothingLit{Base: pos}}
		method := &ast.SelectorExpr{Base: pos, X: id(key), Sel: id("Dispose")}
		call := &ast.ExprStmt{Base: pos, X: &ast.CallExpr{Base: pos, Fun: method}}
		cleanup := &ast.IfStmt{Base: pos, Cond: exists, Then: []ast.Stmt{call}}
		body = append(prefix, &ast.TryStmt{Base: scope, Body: body, HasFinally: true, Finally: []ast.Stmt{cleanup}, FinallySpan: end, EndSpan: end})
	}
	return &ast.IfStmt{Base: scope, Cond: &ast.BoolLit{Base: ast.Base{S: t.Span}, Value: true}, Then: body}
}
