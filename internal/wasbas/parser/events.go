package parser

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/lexer"
)

// The event words remain contextual so ordinary identifiers stay available.
func (p *parser) callbackAhead(n int) bool {
	k := p.peekKind(n)
	return k == lexer.IDENT || k == lexer.ME || k == lexer.MYBASE
}

func (p *parser) callbackTarget() ast.Expr {
	var x ast.Expr
	switch p.kind() {
	case lexer.ME:
		x = &ast.MeExpr{Base: ast.Base{S: p.next().Span}}
	case lexer.MYBASE:
		x = &ast.MyBaseExpr{Base: ast.Base{S: p.next().Span}}
	default:
		x = p.ident()
	}
	for p.got(lexer.DOT) {
		if p.kind() != lexer.IDENT {
			p.expect(lexer.IDENT, "member name")
			return &ast.BadExpr{Base: ast.Base{S: p.span(x.Span().Start)}}
		}
		sel := p.ident()
		x = &ast.SelectorExpr{Base: ast.Base{S: p.span(x.Span().Start)}, X: x, Sel: sel}
	}
	return x
}

func (p *parser) eventSyntax() (ast.Stmt, bool) {
	start, t := p.cur(), p.cur()
	public := isWord(t, "public")
	mod := public || isWord(t, "private")
	if mod && p.peekKind(1) == lexer.IDENT {
		t = p.toks[p.pos+1]
		if !isWord(t, "event") && !isWord(t, "delegate") {
			return nil, false
		}
		p.next()
	}
	switch {
	case isWord(t, "delegate") && (p.peekKind(1) == lexer.SUB || p.peekKind(1) == lexer.FUNCTION):
		p.next()
		kind := p.next()
		name := p.declName("Delegate")
		sig := p.eventSignature(kind.Kind == lexer.SUB)
		return &ast.TypeDecl{Base: ast.Base{S: p.span(start.Span.Start)}, Public: public, Name: name, Delegate: sig}, true
	case isWord(t, "event") && p.peekKind(1) == lexer.IDENT:
		name, tr := p.eventHeader()
		base := ast.Base{S: p.span(start.Span.Start)}
		return &ast.DimStmt{Base: base, Shared: true, Public: public, Vars: []*ast.DimVar{{Base: base, Name: name, Type: tr}}}, true
	case !mod && (isWord(t, "addhandler") || isWord(t, "removehandler") || isWord(t, "raiseevent")) && p.callbackAhead(1):
		p.next()
		s := &ast.EventStmt{Target: p.callbackTarget(), Remove: isWord(t, "removehandler")}
		if isWord(t, "raiseevent") {
			if p.got(lexer.LPAREN) {
				s.Args = p.parseArgList()
			} else if !p.isEOS() {
				s.Args = p.parseBareArgs()
			}
		} else {
			p.expect(lexer.COMMA, "','")
			s.Handler = p.parseExpr()
		}
		s.S = p.span(start.Span.Start)
		return s, true
	}
	if t.Span.Start != start.Span.Start {
		p.pos--
	}
	return nil, false
}

func (p *parser) eventHeader() (*ast.Ident, *ast.TypeRef) {
	t := p.next()
	name := p.ident()
	var tr *ast.TypeRef
	if p.got(lexer.AS) {
		tr = p.parseTypeRef()
	} else {
		tr = &ast.TypeRef{Func: p.eventSignature(true)}
	}
	if tr == nil {
		tr = &ast.TypeRef{}
	}
	tr.Event = true
	tr.Rank = 1
	tr.S = p.span(t.Span.Start)
	return name, tr
}

func (p *parser) eventSignature(sub bool) *ast.FuncTypeRef {
	start := p.cur().Span.Start
	sig := &ast.FuncTypeRef{Sub: sub}
	if p.got(lexer.LPAREN) {
		for _, arg := range p.parseParams() {
			if arg == nil {
				continue
			}
			if arg.Optional || arg.ParamArray || arg.Mode == ast.ModeByRef {
				p.errorAt(arg.S, "WB1031", "member", "ByRef, Optional or ParamArray", "container", "a delegate signature")
			}
			if arg.Type == nil {
				p.errorAt(arg.S, "WB1010", "expected", "an explicit parameter type", "found", "untyped parameter")
				continue
			}
			tr := *arg.Type
			if arg.Array {
				tr.Rank = arg.Rank
			}
			sig.Params = append(sig.Params, &tr)
		}
	}
	if !sub {
		p.expect(lexer.AS, "As")
		sig.Result = p.parseTypeRef()
	}
	sig.S = p.span(start)
	return sig
}
