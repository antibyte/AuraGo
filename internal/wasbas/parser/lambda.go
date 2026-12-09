package parser

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/lexer"
)

// parseLambda parses a lambda at "Sub(" or "Function(" (Part 0 section 4.9).
//   - Multi-line: a Function with "As T" after its parameters, or a header
//     that ends the line. The body runs to End Sub or End Function.
//   - Single-line Function: one expression. Single-line Sub: one statement.
//     Both extend as far right as possible.
func (p *parser) parseLambda() ast.Expr {
	t := p.next()
	l := &ast.LambdaExpr{Sub: t.Kind == lexer.SUB}
	p.next()
	l.Params = p.parseParams()
	if !l.Sub && p.got(lexer.AS) {
		l.Result = p.parseTypeRef()
		l.Multi = true
		if k := p.kind(); k != lexer.NEWLINE && k != lexer.COLON && k != lexer.EOF {
			p.errorAt(p.cur().Span, "WB1012", "found", describe(p.cur()))
			p.skipToEOS()
		}
	}
	switch k := p.kind(); {
	case l.Multi || k == lexer.NEWLINE || k == lexer.COLON || k == lexer.EOF:
		l.Multi = true
		p.lambdaBody(l, t)
	case l.Sub:
		l.Body = p.lambdaStmt()
	default:
		l.Expr = p.parseExpr()
	}
	l.S = p.span(t.Span.Start)
	return l
}

// lambdaStmt parses the one statement of a single-line Sub lambda. A block
// statement there is WB1031.
func (p *parser) lambdaStmt() []ast.Stmt {
	t := p.cur()
	if name := singleLineForbidden(t.Kind); name != "" {
		p.errorAt(t.Span, "WB1031", "member", name, "container", "a single-line lambda")
		p.skipToEOS()
		return nil
	}
	save, open := p.proc, p.open
	p.outerDepth += len(open)
	p.proc, p.open = &ast.ProcDecl{}, nil
	defer func() {
		p.proc, p.open = save, open
		p.outerDepth -= len(open)
	}()
	if s := p.parseStmt(); s != nil {
		return []ast.Stmt{s}
	}
	return nil
}

// lambdaBody parses the body of a multi-line lambda through End Sub or End
// Function. The body sees no outer blocks (Exit For cannot leave the lambda),
// but they still count against the block depth limit. Return follows the
// lambda's Sub or Function kind.
func (p *parser) lambdaBody(l *ast.LambdaExpr, t lexer.Token) {
	name, kind := "Function", ast.BlockFunction
	if l.Sub {
		name, kind = "Sub", ast.BlockSub
	}
	open, proc, single := p.open, p.proc, p.singleLine
	p.outerDepth += len(open)
	p.open, p.proc, p.singleLine = nil, &ast.ProcDecl{Function: !l.Sub}, 0
	if p.push(name, kind, t.Span) {
		l.Body = p.parseBlock()
		l.EndSpan = p.endBlock(t, name)
	}
	p.open, p.proc, p.singleLine = open, proc, single
	p.outerDepth -= len(open)
}
