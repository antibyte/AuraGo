package parser

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/lexer"
)

// parseNamespace groups declarations in a named scope.
func (p *parser) parseNamespace() ast.Stmt {
	t := p.next()
	allowed := p.moduleLevel()
	if !allowed {
		p.errorAt(t.Span, "WB1019", "kind", "Namespace")
	}
	parts := []*ast.Ident{p.ident()}
	for p.got(lexer.DOT) {
		if len(parts) >= MaxBlockDepth || p.kind() != lexer.IDENT {
			if p.kind() != lexer.IDENT {
				p.expect(lexer.IDENT, "namespace name")
			} else {
				p.limit(t.Span, "WB5001", MaxBlockDepth)
			}
			p.skipToEOS()
			break
		}
		parts = append(parts, p.ident())
	}
	n := &ast.NamespaceDecl{Name: parts[len(parts)-1]}
	p.endStmt()
	if !p.push("Namespace", 0, t.Span) {
		return n
	}
	outer := p.codeSeen
	p.codeSeen = false
	n.Body = p.parseBlock()
	p.codeSeen = outer
	p.endBlock(t, "Namespace")
	p.pop()
	n.S = p.span(t.Span.Start)
	if !allowed {
		return nil
	}
	for i := len(parts) - 2; i >= 0; i-- {
		n = &ast.NamespaceDecl{Base: n.Base, Name: parts[i], Body: []ast.Stmt{n}}
	}
	return n
}

// qualifiedName keeps the terminal identifier separate for diagnostics, F1
// and definition lookup. Only type references and explicit Call use this form.
func (p *parser) qualifiedName(id *ast.Ident) (*ast.Ident, *ast.Ident) {
	var q *ast.Ident
	for p.kind() == lexer.DOT && p.peekKind(1) == lexer.IDENT {
		if q == nil {
			q = id
		} else {
			q.Name += "." + id.Name
			q.S.End = id.S.End
			if id.Suffix != 0 {
				q.Suffix = id.Suffix
			}
		}
		p.next()
		id = p.ident()
	}
	return q, id
}

// moduleLevel permits declarations at the file or namespace level.
func (p *parser) moduleLevel() bool {
	if p.proc != nil {
		return false
	}
	for _, block := range p.open {
		if block.name != "Namespace" {
			return false
		}
	}
	return true
}
