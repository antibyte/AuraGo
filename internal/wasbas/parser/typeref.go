package parser

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/lexer"
)

// typeRef parses the type syntax of Part 0 section 4.8: Name, Mod.Name,
// Name(Of A, ...), Function(T, ...) As R and Sub(T, ...); with rank also a
// trailing "()" or "(,)" (an array type). New, TypeOf, Inherits and Implements
// take no rank. It returns nil after an error. Nested types count against the
// expression depth limit.
func (p *parser) typeRef(rank bool) *ast.TypeRef {
	p.exprDepth++
	defer func() { p.exprDepth-- }()
	t := p.cur()
	if p.exprDepth > MaxExprDepth {
		p.limit(t.Span, "WB5002", MaxExprDepth)
		p.skipToEOS()
		return nil
	}
	tr := &ast.TypeRef{}
	switch t.Kind {
	case lexer.LPAREN:
		p.next()
		tr.Tuple = append(tr.Tuple, p.typeRef(true))
		p.expect(lexer.COMMA, "','")
		for {
			tr.Tuple = append(tr.Tuple, p.typeRef(true))
			if !p.got(lexer.COMMA) {
				break
			}
		}
		p.expect(lexer.RPAREN, "')'")
	case lexer.FUNCTION, lexer.SUB:
		tr.Func = p.parseFuncType()
	case lexer.IDENT:
		tr.Name = p.ident()
		if fixed, ok := p.fixedString(tr.Name); ok {
			tr.Fixed = fixed
			break
		}
		if p.kind() == lexer.DOT && p.peekKind(1) == lexer.IDENT {
			p.next()
			tr.Qual, tr.Name = tr.Name, p.ident()
		}
		if p.ofAhead() {
			tr.Args = p.parseTypeArgs()
		}
	default:
		p.expect(lexer.IDENT, "type name")
		return nil
	}
	if !p.qb && p.kind() == lexer.PRINT && p.cur().Text == "?" {
		p.next()
		tr.Nullable = true
	}
	if rank && p.kind() == lexer.LPAREN && (p.peekKind(1) == lexer.RPAREN || p.peekKind(1) == lexer.COMMA) {
		p.next()
		tr.Rank = 1
		for p.got(lexer.COMMA) {
			tr.Rank++
		}
		p.expect(lexer.RPAREN, "')'")
	}
	tr.S = p.span(t.Span.Start)
	return tr
}

// parseFuncType parses "Function(T1, ...) As R" or "Sub(T1, ...)".
func (p *parser) parseFuncType() *ast.FuncTypeRef {
	t := p.next()
	ft := &ast.FuncTypeRef{Sub: t.Kind == lexer.SUB}
	if _, ok := p.expect(lexer.LPAREN, "'('"); ok && !p.got(lexer.RPAREN) {
		for {
			if tr := p.typeRef(true); tr != nil {
				ft.Params = append(ft.Params, tr)
			}
			if !p.got(lexer.COMMA) {
				break
			}
		}
		p.expect(lexer.RPAREN, "',' or ')'")
	}
	if !ft.Sub {
		if _, ok := p.expect(lexer.AS, "'As'"); ok {
			ft.Result = p.typeRef(true)
		}
	}
	ft.S = p.span(t.Span.Start)
	return ft
}

// ofAhead reports "(" followed by the word Of and a type or name: the start of
// "(Of ...)". A parameter named Of ("(Of As Integer)") is not matched.
func (p *parser) ofAhead() bool {
	if p.kind() != lexer.LPAREN || !isWord(p.toks[p.pos+1], "of") {
		return false
	}
	switch p.peekKind(2) {
	case lexer.IDENT, lexer.FUNCTION, lexer.SUB:
		return true
	}
	return false
}

// parseTypeArgs parses "(Of T1, T2)" after a type name; ofAhead holds.
func (p *parser) parseTypeArgs() []*ast.TypeRef {
	p.next()
	p.next()
	var args []*ast.TypeRef
	for {
		if tr := p.typeRef(true); tr != nil {
			args = append(args, tr)
		}
		if !p.got(lexer.COMMA) {
			break
		}
	}
	p.expect(lexer.RPAREN, "',' or ')'")
	return args
}

// parseTypeParams parses "(Of A, B)" after a Class or procedure name; ofAhead
// holds.
func (p *parser) parseTypeParams() []*ast.Ident {
	p.next()
	p.next()
	var params []*ast.Ident
	for {
		if p.kind() != lexer.IDENT {
			p.expect(lexer.IDENT, "type parameter")
			break
		}
		param := p.ident()
		params = append(params, param)
		if p.got(lexer.AS) {
			switch {
			case p.kind() == lexer.CLASS || isWord(p.cur(), "Structure"):
				param.ConstraintKind = p.next().Text
			default:
				param.Constraint = p.typeRef(false)
			}
		}
		if !p.got(lexer.COMMA) {
			break
		}
	}
	p.expect(lexer.RPAREN, "',' or ')'")
	return params
}
