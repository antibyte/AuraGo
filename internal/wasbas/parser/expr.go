package parser

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/lexer"
	"aurago/internal/wasbas/source"
)

// Binding powers, high binds tighter (Part 0 section 4.3): Imp 1, Eqv 2, Xor 3,
// Or/OrElse 4, And/AndAlso 5, Not 6 (prefix), comparisons 7, & 8, + - 9, Mod 10,
// \ 11, * / 12, unary - + 13, ^ 14. All binary operators are left-associative.
const (
	precNotOperand   = 7
	precUnaryOperand = 14
)

func binaryOp(k lexer.Kind) (ast.BinaryOp, int) {
	switch k {
	case lexer.IMP:
		return ast.BinImp, 1
	case lexer.EQV:
		return ast.BinEqv, 2
	case lexer.XOR:
		return ast.BinXor, 3
	case lexer.OR:
		return ast.BinOr, 4
	case lexer.ORELSE:
		return ast.BinOrElse, 4
	case lexer.AND:
		return ast.BinAnd, 5
	case lexer.ANDALSO:
		return ast.BinAndAlso, 5
	case lexer.AMP:
		return ast.BinConcat, 8
	case lexer.PLUS:
		return ast.BinAdd, 9
	case lexer.MINUS:
		return ast.BinSub, 9
	case lexer.MOD:
		return ast.BinMod, 10
	case lexer.BACKSLASH:
		return ast.BinIntDiv, 11
	case lexer.STAR:
		return ast.BinMul, 12
	case lexer.SLASH:
		return ast.BinDiv, 12
	case lexer.CARET:
		return ast.BinPow, 14
	}
	if op, ok := compareOp(k); ok {
		return op, 7
	}
	return 0, 0
}

func compareOp(k lexer.Kind) (ast.BinaryOp, bool) {
	switch k {
	case lexer.EQ:
		return ast.BinEq, true
	case lexer.NE:
		return ast.BinNe, true
	case lexer.LT:
		return ast.BinLt, true
	case lexer.LE:
		return ast.BinLe, true
	case lexer.GT:
		return ast.BinGt, true
	case lexer.GE:
		return ast.BinGe, true
	}
	return 0, false
}

func (p *parser) parseExpr() ast.Expr { return p.parseBinary(1) }

func (p *parser) parseBinary(minPrec int) ast.Expr {
	x := p.parseUnary()
	for {
		t := p.cur()
		op, prec := binaryOp(t.Kind)
		if prec == 0 || prec < minPrec {
			return x
		}
		p.next()
		y := p.parseBinary(prec + 1)
		x = &ast.BinaryExpr{Base: ast.Base{S: source.Span{Start: x.Span().Start, End: y.Span().End}}, Op: op, X: x, Y: y, OpSpan: t.Span}
	}
}

func (p *parser) parseUnary() ast.Expr {
	p.exprDepth++
	defer func() { p.exprDepth-- }()
	t := p.cur()
	if p.exprDepth > MaxExprDepth {
		p.limit(t.Span, "WB5002", MaxExprDepth)
		p.skipToEOS()
		return &ast.BadExpr{Base: ast.Base{S: t.Span}}
	}
	switch t.Kind {
	case lexer.MINUS, lexer.PLUS:
		p.next()
		x := p.parseBinary(precUnaryOperand)
		op := ast.UnaryNeg
		if t.Kind == lexer.PLUS {
			op = ast.UnaryPlus
		}
		return &ast.UnaryExpr{Base: ast.Base{S: source.Span{Start: t.Span.Start, End: x.Span().End}}, Op: op, X: x}
	case lexer.NOT:
		p.next()
		x := p.parseBinary(precNotOperand)
		return &ast.UnaryExpr{Base: ast.Base{S: source.Span{Start: t.Span.Start, End: x.Span().End}}, Op: ast.UnaryNot, X: x}
	}
	return p.parsePrimary()
}

func (p *parser) parsePrimary() ast.Expr {
	t := p.cur()
	switch t.Kind {
	case lexer.INT:
		p.next()
		v, _ := lexer.IntValue(t.Text)
		return &ast.IntLit{Base: ast.Base{S: t.Span}, Value: v, Suffix: t.Suffix, Text: t.Text}
	case lexer.FLOAT:
		p.next()
		v, _ := lexer.FloatValue(t.Text)
		return &ast.FloatLit{Base: ast.Base{S: t.Span}, Value: v, Suffix: t.Suffix, Text: t.Text}
	case lexer.STRING:
		p.next()
		return &ast.StringLit{Base: ast.Base{S: t.Span}, Value: t.Text}
	case lexer.TRUE, lexer.FALSE:
		p.next()
		return &ast.BoolLit{Base: ast.Base{S: t.Span}, Value: t.Kind == lexer.TRUE}
	case lexer.IDENT:
		return p.parsePostfixName()
	case lexer.LPAREN:
		p.next()
		x := p.parseExpr()
		p.expect(lexer.RPAREN, "')'")
		return &ast.ParenExpr{Base: ast.Base{S: p.span(t.Span.Start)}, X: x}
	}
	p.errorAt(t.Span, "WB1010", "expected", "expression", "found", describe(t))
	return &ast.BadExpr{Base: ast.Base{S: source.Span{Start: t.Span.Start, End: t.Span.Start}}}
}

// ident consumes the current IDENT token.
func (p *parser) ident() *ast.Ident {
	t := p.next()
	return &ast.Ident{Base: ast.Base{S: t.Span}, Name: t.Text, Suffix: t.Suffix}
}

// parsePostfixName parses a name followed by any number of "(args)" and ".field".
func (p *parser) parsePostfixName() ast.Expr {
	var x ast.Expr = p.ident()
	for {
		switch p.kind() {
		case lexer.LPAREN:
			p.next()
			args := p.parseArgList()
			x = &ast.CallExpr{Base: ast.Base{S: p.span(x.Span().Start)}, Fun: x, Args: args}
		case lexer.DOT:
			p.next()
			if p.kind() != lexer.IDENT {
				p.expect(lexer.IDENT, "field name")
				return x
			}
			sel := p.ident()
			x = &ast.SelectorExpr{Base: ast.Base{S: source.Span{Start: x.Span().Start, End: sel.S.End}}, X: x, Sel: sel}
		default:
			return x
		}
	}
}

// parseArgList parses arguments after "(" up to and including ")". Empty slots are nil.
func (p *parser) parseArgList() []ast.Expr {
	args := []ast.Expr{}
	if p.got(lexer.RPAREN) {
		return args
	}
	for {
		if p.kind() == lexer.COMMA || p.kind() == lexer.RPAREN {
			args = append(args, nil)
		} else {
			args = append(args, p.parseExpr())
		}
		if p.got(lexer.COMMA) {
			continue
		}
		p.expect(lexer.RPAREN, "',' or ')'")
		return args
	}
}
