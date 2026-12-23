package parser

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/lexer"
	"aurago/internal/wasbas/source"
)

func init() {
	stmtParsers[lexer.ME] = parseObjectStmt
	stmtParsers[lexer.MYBASE] = parseObjectStmt
}

// parseP4aPrimary parses the P4a primaries (Part 0 sections 4.7 and 4.9):
// New, Me, MyBase, Nothing, TypeOf, the casts, lambdas and array literals,
// and AddressOf. ok is false for every other token.
func (p *parser) parseP4aPrimary(t lexer.Token) (ast.Expr, bool) {
	switch t.Kind {
	case lexer.NEW:
		return p.parseNew(), true
	case lexer.ME:
		p.next()
		return p.postfix(&ast.MeExpr{Base: ast.Base{S: t.Span}}), true
	case lexer.MYBASE:
		p.next()
		if p.kind() != lexer.DOT {
			p.expect(lexer.DOT, "'.'")
			return &ast.BadExpr{Base: ast.Base{S: t.Span}}, true
		}
		return p.postfix(&ast.MyBaseExpr{Base: ast.Base{S: t.Span}}), true
	case lexer.NOTHING:
		p.next()
		return &ast.NothingLit{Base: ast.Base{S: t.Span}}, true
	case lexer.TYPEOF:
		return p.parseTypeOf(), true
	case lexer.DIRECTCAST, lexer.TRYCAST, lexer.CTYPE:
		return p.parseCast(), true
	case lexer.SUB, lexer.FUNCTION:
		if p.peekKind(1) == lexer.LPAREN {
			return p.parseLambda(), true
		}
	case lexer.LBRACE:
		return p.parseArrayLit(), true
	case lexer.IDENT:
		if isWord(t, "addressof") && p.callbackAhead(1) {
			p.next()
			target := p.callbackTarget()
			return &ast.AddressExpr{Base: ast.Base{S: p.span(t.Span.Start)}, Target: target}, true
		}
	}
	return nil, false
}

// parseNew parses "New T[(args)]" and a following ".member" chain. Without a
// type it returns a BadExpr. A misplaced named argument (WB1032) stays in Args.
func (p *parser) parseNew() ast.Expr {
	t := p.next()
	typ := p.typeRef(false)
	if typ == nil {
		return &ast.BadExpr{Base: ast.Base{S: t.Span}}
	}
	n := &ast.NewExpr{Type: typ}
	if p.got(lexer.LPAREN) {
		n.Args = p.parseArgList()
	}
	n.S = p.span(t.Span.Start)
	if !p.qb && isWord(p.cur(), "with") && p.peekKind(1) == lexer.LBRACE {
		return p.objectInitializer(n, t)
	}
	return p.postfixDot(n)
}

// parseTypeOf parses "TypeOf x Is T" or "TypeOf x IsNot T". x is parsed above
// the comparison level, so "TypeOf a Is B AndAlso c" works.
func (p *parser) parseTypeOf() ast.Expr {
	t := p.next()
	x := p.parseBinary(precCompare + 1)
	op := p.cur()
	if op.Kind != lexer.IS && op.Kind != lexer.ISNOT {
		p.errorAt(op.Span, "WB1010", "expected", "'Is' or 'IsNot'", "found", describe(op))
		return &ast.BadExpr{Base: ast.Base{S: p.span(t.Span.Start)}}
	}
	p.next()
	typ := p.typeRef(false)
	if typ == nil {
		return &ast.BadExpr{Base: ast.Base{S: p.span(t.Span.Start)}}
	}
	return &ast.TypeOfExpr{Base: ast.Base{S: p.span(t.Span.Start)}, X: x, Type: typ, Not: op.Kind == lexer.ISNOT}
}

// parseCast parses DirectCast(x, T), TryCast(x, T) or CType(x, T) and a
// following ".member" chain. Without a type it returns a BadExpr.
func (p *parser) parseCast() ast.Expr {
	t := p.next()
	kind := ast.CastDirect
	switch t.Kind {
	case lexer.TRYCAST:
		kind = ast.CastTry
	case lexer.CTYPE:
		kind = ast.CastCType
	}
	if _, ok := p.expect(lexer.LPAREN, "'('"); !ok {
		return &ast.BadExpr{Base: ast.Base{S: t.Span}}
	}
	x := p.parseExpr()
	var typ *ast.TypeRef
	if _, ok := p.expect(lexer.COMMA, "','"); ok {
		typ = p.typeRef(true)
	}
	p.expect(lexer.RPAREN, "')'")
	if typ == nil {
		return &ast.BadExpr{Base: ast.Base{S: p.span(t.Span.Start)}}
	}
	return p.postfixDot(&ast.CastExpr{Base: ast.Base{S: p.span(t.Span.Start)}, Kind: kind, X: x, Type: typ})
}

// parseArrayLit parses "{a, b, ...}"; "{}" has no elements.
func (p *parser) parseArrayLit() ast.Expr {
	t := p.next()
	a := &ast.ArrayLit{}
	if !p.got(lexer.RBRACE) {
		for {
			a.Elems = append(a.Elems, p.parseExpr())
			if !p.got(lexer.COMMA) {
				break
			}
		}
		p.expect(lexer.RBRACE, "',' or '}'")
	}
	a.S = p.span(t.Span.Start)
	return a
}

// postfixDot continues x with postfix when a "." follows: (New T(1)).M,
// CType(o, T).M, (x).M. A "(" directly after x is not taken.
func (p *parser) postfixDot(x ast.Expr) ast.Expr {
	if p.kind() != lexer.DOT {
		return x
	}
	return p.postfix(x)
}

// parseObjectStmt parses a statement that starts with Me or MyBase: an
// assignment (Me.X = 1, Me(i) = v) or a call (Me.Update, MyBase.New(x)).
func parseObjectStmt(p *parser) ast.Stmt {
	t := p.cur()
	target := p.parsePrimary()
	if op, ok := assignOp(p.kind()); ok {
		if _, isBad := target.(*ast.BadExpr); !isBad {
			p.next()
			value := p.parseExpr()
			return &ast.AssignStmt{Base: ast.Base{S: p.span(t.Span.Start)}, Target: target, Op: op, Value: value}
		}
	}
	return p.exprStmt(t, target)
}

// exprStmt finishes a statement that is neither an assignment nor a CallStmt
// shape. A call or member chain that ends the statement becomes an ExprStmt
// (a(i).M(1), Me.M, F(Of T)(1)). A BadExpr gives a silent BadStmt. Anything
// else is WB1010 "expected '='".
func (p *parser) exprStmt(t lexer.Token, x ast.Expr) ast.Stmt {
	if _, ok := x.(*ast.SelectorExpr); ok && !p.isEOS() {
		args := p.parseBareArgs()
		if misplaced(args) != nil {
			return p.bad(t)
		}
		x = &ast.CallExpr{Base: ast.Base{S: p.span(t.Span.Start)}, Fun: x, Args: args}
	}
	switch x.(type) {
	case *ast.BadExpr:
		p.skipToEOS()
		return p.bad(t)
	case *ast.CallExpr, *ast.SelectorExpr:
		if p.isEOS() {
			return &ast.ExprStmt{Base: ast.Base{S: x.Span()}, X: x}
		}
	}
	p.errorAt(p.cur().Span, "WB1010", "expected", "'='", "found", describe(p.cur()))
	p.skipToEOS()
	return p.bad(t)
}

// parseArg parses one argument: "name:=value" (NamedArg) or an expression.
func (p *parser) parseArg() ast.Expr {
	if p.kind() == lexer.IDENT && p.peekKind(1) == lexer.COLONEQ {
		name := p.ident()
		p.next()
		v := p.parseExpr()
		return &ast.NamedArg{Base: ast.Base{S: source.Span{Start: name.S.Start, End: v.Span().End}}, Name: name, Value: v}
	}
	return p.parseExpr()
}

// misplaced returns the first positional argument after a named one, or nil.
// Omitted (nil) arguments do not count.
func misplaced(args []ast.Expr) ast.Expr {
	named := false
	for _, a := range args {
		switch a.(type) {
		case nil:
		case *ast.NamedArg:
			named = true
		default:
			if named {
				return a
			}
		}
	}
	return nil
}

// checkNamedOrder reports WB1032 at the first positional argument after a named
// one.
func (p *parser) checkNamedOrder(args []ast.Expr) {
	if a := misplaced(args); a != nil {
		p.errorAt(a.Span(), "WB1032")
	}
}
