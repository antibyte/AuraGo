package parser

import "aurago/internal/wasbas/ast"

// parseNamespace groups declarations in a named scope.
func (p *parser) parseNamespace() ast.Stmt {
	t := p.next()
	allowed := p.moduleLevel()
	if !allowed {
		p.errorAt(t.Span, "WB1019", "kind", "Namespace")
	}
	n := &ast.NamespaceDecl{Name: p.ident()}
	p.endStmt()
	if !p.push("Namespace", 0, t.Span) {
		return n
	}
	n.Body = p.parseBlock()
	p.endBlock(t, "Namespace")
	p.pop()
	n.S = p.span(t.Span.Start)
	if !allowed {
		return nil
	}
	return n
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
