package parser

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/lexer"
	"strings"
)

// Compile an async procedure as a typed start routine plus a private worker.
// Its Task is the existing scheduler's handle, including cancellation, failure
// propagation and value serialization at the worker boundary.
func (p *parser) asyncDecl() ast.Stmt {
	opener := p.next()
	outer := p.async
	p.async = true
	d := p.procDecl(false)
	p.async = outer
	if d.Name == nil {
		return d
	}
	if d.Result == nil || d.Result.Name == nil || !strings.EqualFold(d.Result.Name.Name, "Task") || len(d.Result.Args) != 1 {
		p.errorAt(d.HeaderSpan, "WB1010", "expected", "Task(Of T)", "found", "async result")
		return d
	}
	pos := d.Name.Base
	worker := *d
	worker.Name = &ast.Ident{Base: pos, Name: "$async_" + d.Name.Name}
	worker.Public = false
	worker.Result = d.Result.Args[0]
	worker.Params = nil
	call := &ast.CallExpr{Base: pos, Fun: &ast.Ident{Base: pos, Name: worker.Name.Name}}
	for _, param := range d.Params {
		if param == nil || param.Name == nil {
			continue
		}
		name := *param.Name
		local := *param
		local.Name = &name
		worker.Params = append(worker.Params, &local)
		id := name
		call.Args = append(call.Args, &id)
	}
	p.generated = append(p.generated, &worker)
	d.S.Start = opener.Span.Start
	d.Body = []ast.Stmt{&ast.ReturnStmt{Base: pos, Value: &ast.ThreadExpr{Base: pos, Call: call}}}
	return d
}

func (p *parser) awaitExpr() ast.Expr {
	t := p.next()
	x := p.parsePrimary()
	span := ast.Base{S: p.span(t.Span.Start)}
	// A directly awaited local async call can continue on this worker. It
	// requires no additional worker and cannot exhaust the pool with joins.
	if p.async {
		if call, ok := x.(*ast.CallExpr); ok {
			if id, ok := call.Fun.(*ast.Ident); ok {
				for i := 2; i < len(p.toks); i++ {
					if isWord(p.toks[i-2], "async") && p.toks[i-1].Kind == lexer.FUNCTION && isWord(p.toks[i], strings.ToLower(id.Name)) {
						id.Name = "$async_" + id.Name
						return call
					}
				}
			}
		}
	}
	return &ast.SelectorExpr{Base: span, X: x, Await: true, Sel: &ast.Ident{Base: ast.Base{S: t.Span}, Name: "Result"}}
}
