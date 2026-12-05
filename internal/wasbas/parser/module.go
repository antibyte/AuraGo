package parser

import (
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/lexer"
	"aurago/internal/wasbas/source"
)

func init() { stmtParsers[lexer.IMPORT] = parseImport }

// parseImport parses "Import A" and "Import Engine.Physics". An import must stand
// at the top level before every statement except Option and other imports
// (WB1030); a misplaced one is dropped after the diagnostic.
func parseImport(p *parser) ast.Stmt {
	t := p.next()
	misplaced := p.proc != nil || len(p.open) > 0 || p.codeBefore(p.pos-1)
	if misplaced {
		p.errorAt(t.Span, "WB1030")
	}
	s := &ast.ImportStmt{}
	for {
		if p.kind() != lexer.IDENT {
			p.expect(lexer.IDENT, "module name")
			p.skipToEOS()
			return p.bad(t)
		}
		s.Path = append(s.Path, p.ident())
		if !p.got(lexer.DOT) {
			break
		}
	}
	s.S = p.span(t.Span.Start)
	if misplaced {
		return p.bad(t)
	}
	return s
}

// codeBefore reports whether any token before index end belongs to a statement
// other than Option or Import (comments are not tokens).
func (p *parser) codeBefore(end int) bool {
	for i := 0; i < end; {
		switch p.toks[i].Kind {
		case lexer.NEWLINE, lexer.COLON, lexer.METACMD:
			i++
		case lexer.OPTION, lexer.IMPORT:
			for i < end {
				k := p.toks[i].Kind
				if k == lexer.NEWLINE || k == lexer.COLON || k == lexer.EOF {
					break
				}
				i++
			}
		default:
			return true
		}
	}
	return false
}

// parseModifier parses "Public"/"Private" in front of Dim, Const, Sub, Function,
// Type and the short form "Public x As T [= init]". The words stay ordinary
// identifiers everywhere else, so it only claims a statement when the next token
// makes the modifier reading unambiguous.
func (p *parser) parseModifier() (ast.Stmt, bool) {
	t := p.cur()
	if t.Suffix != 0 {
		return nil, false
	}
	word := strings.ToLower(t.Text)
	if word != "public" && word != "private" {
		return nil, false
	}
	next := p.peekKind(1)
	short := false
	switch next {
	case lexer.DIM, lexer.CONST, lexer.SUB, lexer.FUNCTION, lexer.TYPE:
	case lexer.IDENT:
		if !p.shortDimAhead() {
			return nil, false
		}
		short = true
	default:
		return nil, false
	}
	p.next()
	word = "Public"
	if strings.EqualFold(t.Text, "private") {
		word = "Private"
	}
	nested := p.proc != nil || len(p.open) > 0
	if nested {
		p.errorAt(t.Span, "WB1019", "kind", word)
		if next == lexer.SUB || next == lexer.FUNCTION {
			p.skipToEOS()
			return p.bad(t), true
		}
	}
	var s ast.Stmt
	if short {
		s = p.parseShortDim(t)
	} else {
		s = stmtParsers[p.kind()](p)
	}
	if s == nil {
		return nil, true
	}
	public := word == "Public"
	switch d := s.(type) {
	case *ast.DimStmt:
		d.Public, d.S.Start = public, t.Span.Start
	case *ast.ConstStmt:
		d.Public, d.S.Start = public, t.Span.Start
	case *ast.TypeDecl:
		d.Public, d.S.Start = public, t.Span.Start
	case *ast.ProcDecl:
		d.Public, d.S.Start = public, t.Span.Start
	}
	return s, true
}

// shortDimAhead reports whether the tokens after the modifier read
// "name[(dims)] [, ...] As ..." up to the end of the statement.
func (p *parser) shortDimAhead() bool {
	switch p.peekKind(2) {
	case lexer.AS, lexer.LPAREN, lexer.COMMA:
	default:
		return false
	}
	depth := 0
	for i := p.pos + 1; i < len(p.toks); i++ {
		switch p.toks[i].Kind {
		case lexer.NEWLINE, lexer.COLON, lexer.EOF:
			return false
		case lexer.LPAREN:
			depth++
		case lexer.RPAREN:
			depth--
		case lexer.AS:
			if depth == 0 {
				return true
			}
		}
	}
	return false
}

// parseShortDim parses the variable list of "Public x As T"; mod is the modifier token.
func (p *parser) parseShortDim(mod lexer.Token) ast.Stmt {
	d := &ast.DimStmt{}
	for {
		v := p.parseDimVar()
		if v == nil {
			break
		}
		d.Vars = append(d.Vars, v)
		if !p.got(lexer.COMMA) {
			break
		}
	}
	shareTypes(d.Vars)
	d.S = p.span(mod.Span.Start)
	return d
}

// qualifiedCall turns a parsed "Mod.Sub" or "Mod.Sub(args)" target into a call
// statement with a module qualifier; ok is false for any other shape.
func (p *parser) qualifiedCall(target ast.Expr, start source.Pos) (*ast.CallStmt, bool) {
	switch x := target.(type) {
	case *ast.SelectorExpr:
		if q, ok := x.X.(*ast.Ident); ok {
			return &ast.CallStmt{Base: ast.Base{S: p.span(start)}, Qual: q, Name: x.Sel, Args: p.parseBareArgs()}, true
		}
	case *ast.CallExpr:
		if sel, ok := x.Fun.(*ast.SelectorExpr); ok && p.isEOS() {
			if q, ok := sel.X.(*ast.Ident); ok {
				return &ast.CallStmt{Base: ast.Base{S: x.S}, Qual: q, Name: sel.Sel, Args: x.Args}, true
			}
		}
	}
	return nil, false
}
