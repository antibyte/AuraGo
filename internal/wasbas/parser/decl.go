package parser

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/lexer"
)

func init() {
	stmtParsers[lexer.DIM] = parseDim
	stmtParsers[lexer.STATIC] = parseDim
	stmtParsers[lexer.CONST] = parseConst
	stmtParsers[lexer.REDIM] = parseReDim
	stmtParsers[lexer.ERASE] = parseErase
	stmtParsers[lexer.TYPE] = parseTypeDecl
	stmtParsers[lexer.SUB] = parseProc
	stmtParsers[lexer.FUNCTION] = parseProc
}

// parseTypeRef parses the type after "As" (typeRef with a trailing rank); nil
// after an error.
func (p *parser) parseTypeRef() *ast.TypeRef { return p.typeRef(true) }

func (p *parser) parseBound() *ast.Bound {
	start := p.cur().Span.Start
	b := &ast.Bound{}
	x := p.parseExpr()
	if p.got(lexer.TO) {
		b.Lower = x
		b.Upper = p.parseExpr()
	} else {
		b.Upper = x
	}
	b.S = p.span(start)
	return b
}

// parseDimList parses the part after "(" up to and including ")": either
// bounds ("10", "1 To 3, 4") or the dynamic forms "()" and "(,)".
func (p *parser) parseDimList() (dims []*ast.Bound, dynamic bool, rank int) {
	if k := p.kind(); k == lexer.RPAREN || k == lexer.COMMA {
		rank = 1
		for p.got(lexer.COMMA) {
			rank++
		}
		p.expect(lexer.RPAREN, "')'")
		return nil, true, rank
	}
	for {
		dims = append(dims, p.parseBound())
		if !p.got(lexer.COMMA) {
			break
		}
	}
	p.expect(lexer.RPAREN, "',' or ')'")
	return dims, false, len(dims)
}

func parseDim(p *parser) ast.Stmt {
	t := p.next()
	d := &ast.DimStmt{Static: t.Kind == lexer.STATIC}
	if t.Kind == lexer.DIM && p.got(lexer.SHARED) {
		d.Shared = true
	}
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
	if !p.qb {
		shareTypes(d.Vars)
	}
	d.S = p.span(t.Span.Start)
	return d
}

func (p *parser) parseDimVar() *ast.DimVar {
	if p.kind() != lexer.IDENT {
		p.expect(lexer.IDENT, "variable name")
		p.skipToEOS()
		return nil
	}
	name := p.ident()
	v := &ast.DimVar{Name: name}
	if p.got(lexer.LPAREN) {
		v.Dims, v.Dynamic, v.Rank = p.parseDimList()
	}
	if p.got(lexer.AS) {
		if p.kind() == lexer.NEW {
			v.Init = p.parseNew()
		} else {
			v.Type = p.parseTypeRef()
		}
	}
	if v.Init == nil && p.got(lexer.EQ) {
		v.Init = p.parseExpr()
	}
	v.S = p.span(name.S.Start)
	return v
}

// shareTypes applies the FreeBASIC rule "Dim a, b As Integer": a later As T is
// copied to earlier variables that have neither As nor an initializer.
func shareTypes(vars []*ast.DimVar) {
	var carry *ast.TypeRef
	for i := len(vars) - 1; i >= 0; i-- {
		v := vars[i]
		if v.Type != nil {
			carry = v.Type
		} else if v.Init == nil {
			v.Type = carry
		}
	}
}

func parseConst(p *parser) ast.Stmt {
	t := p.next()
	s := &ast.ConstStmt{}
	for {
		if p.kind() != lexer.IDENT {
			p.expect(lexer.IDENT, "constant name")
			p.skipToEOS()
			break
		}
		item := &ast.ConstItem{Name: p.ident()}
		if p.got(lexer.AS) {
			item.Type = p.parseTypeRef()
		}
		if _, ok := p.expect(lexer.EQ, "'='"); !ok {
			p.skipToEOS()
			item.S = p.span(item.Name.S.Start)
			s.Items = append(s.Items, item)
			break
		}
		item.Value = p.parseExpr()
		item.S = p.span(item.Name.S.Start)
		s.Items = append(s.Items, item)
		if !p.got(lexer.COMMA) {
			break
		}
	}
	s.S = p.span(t.Span.Start)
	return s
}

func (p *parser) arrayTarget() ast.Expr {
	var x ast.Expr = p.ident()
	for p.got(lexer.DOT) {
		sel := p.memberName()
		if sel == nil {
			break
		}
		x = &ast.SelectorExpr{Base: ast.Base{S: p.span(x.Span().Start)}, X: x, Sel: sel}
	}
	return x
}

func parseReDim(p *parser) ast.Stmt {
	t := p.next()
	s := &ast.ReDimStmt{Preserve: p.got(lexer.PRESERVE)}
	for {
		if p.kind() != lexer.IDENT {
			p.expect(lexer.IDENT, "array name")
			p.skipToEOS()
			break
		}
		item := &ast.ReDimItem{Name: p.arrayTarget()}
		if _, ok := p.expect(lexer.LPAREN, "'('"); ok {
			dims, dynamic, _ := p.parseDimList()
			if dynamic {
				p.errorAt(item.Name.Span(), "WB1010", "expected", "array bounds", "found", "'()'")
			}
			item.Dims = dims
		}
		if p.got(lexer.AS) {
			item.Type = p.parseTypeRef()
		}
		item.S = p.span(item.Name.Span().Start)
		s.Items = append(s.Items, item)
		if !p.got(lexer.COMMA) {
			break
		}
	}
	s.S = p.span(t.Span.Start)
	return s
}

func parseErase(p *parser) ast.Stmt {
	t := p.next()
	s := &ast.EraseStmt{}
	for {
		if p.kind() != lexer.IDENT {
			p.expect(lexer.IDENT, "array name")
			p.skipToEOS()
			break
		}
		s.Names = append(s.Names, p.arrayTarget())
		if !p.got(lexer.COMMA) {
			break
		}
	}
	s.S = p.span(t.Span.Start)
	return s
}

// parseTypeDecl parses Type ... End Type: fields as before, plus methods,
// constructors, operators, properties and constants as Members (P4a-7). Inside
// a procedure it reports WB1019, parses the block and returns nil.
func parseTypeDecl(p *parser) ast.Stmt {
	t := p.next()
	inProc := p.proc != nil
	if inProc {
		p.errorAt(t.Span, "WB1019", "kind", "Type")
	}
	d := &ast.TypeDecl{}
	if p.kind() == lexer.IDENT {
		d.Name = p.ident()
	} else {
		p.expect(lexer.IDENT, "type name")
	}
	p.endStmt()
	ml := &memberList{kind: "Type", title: declTitle("Type", d.Name), typ: d}
	p.parseMembers(t, ml)
	d.Members = ml.members
	d.S = p.span(t.Span.Start)
	if inProc {
		return nil
	}
	return d
}

func (p *parser) parseField() *ast.FieldDecl {
	if p.kind() != lexer.IDENT {
		p.expect(lexer.IDENT, "field name")
		p.skipToEOS()
		return nil
	}
	f := &ast.FieldDecl{Name: p.ident()}
	if p.got(lexer.LPAREN) {
		dims, dynamic, rank := p.parseDimList()
		if dynamic {
			f.DynamicRank = rank
		}
		f.Dims = dims
	}
	if p.got(lexer.AS) {
		f.Type = p.parseTypeRef()
	} else {
		p.errorAt(f.Name.S, "WB1029", "name", f.Name.Name)
	}
	f.S = p.span(f.Name.S.Start)
	return f
}

func parseProc(p *parser) ast.Stmt { return p.procDecl(false) }

// procDecl parses a Sub or Function: the header, then the body up to End Sub or
// End Function unless abstract (an Interface or MustOverride member has none).
// "Sub New" is a constructor named "New"; outside a Class or TYPE it is
// WB1031. "(Of T, ...)" after the name declares type parameters; on a member it
// is WB1031 (no generic methods). "Handles ..." is WB4001 and skipped.
func (p *parser) procDecl(abstract bool) *ast.ProcDecl {
	t := p.next()
	d := &ast.ProcDecl{Function: t.Kind == lexer.FUNCTION}
	if p.toolTok != nil {
		d.Tool, d.ToolSpan, p.toolTok = true, p.toolTok.Span, nil
	}
	kind, name := ast.BlockSub, "Sub"
	if d.Function {
		kind, name = ast.BlockFunction, "Function"
	}
	switch {
	case p.kind() == lexer.IDENT:
		d.Name = p.ident()
	case p.kind() == lexer.LINE && p.container != "":
		d.Name = p.lineName()
	case p.kind() == lexer.NEW && !d.Function:
		n := p.next()
		d.Name = &ast.Ident{Base: ast.Base{S: n.Span}, Name: "New"}
		if p.container == "" {
			p.errorAt(t.Span, "WB1031", "member", "Sub New", "container", p.where())
		}
	default:
		p.expect(lexer.IDENT, name+" name")
	}
	if p.ofAhead() {
		of := p.toks[p.pos+1]
		params := p.parseTypeParams()
		_ = of
		d.TypeParams = params
	}
	if p.got(lexer.LPAREN) {
		d.Params = p.parseParams()
	}
	if d.Function && p.got(lexer.AS) {
		d.Result = p.parseTypeRef()
	}
	if p.qb && p.got(lexer.STATIC) {
		d.Static = true
	}
	if isWord(p.cur(), "when") {
		w := p.next()
		for {
			d.Triggers = append(d.Triggers, p.parseExpr())
			if !p.got(lexer.COMMA) {
				break
			}
		}
		d.WhenSpan = p.span(w.Span.Start)
	}
	d.HeaderSpan = p.span(t.Span.Start)
	p.handles()
	p.endStmt()
	if abstract {
		d.Abstract = true
		d.S = p.span(t.Span.Start)
		return d
	}
	p.procBody(d, t, name, kind)
	return d
}

// procBody parses the body of d through its End line; t is the Sub, Function
// or Operator keyword and name the block name. As before, d.S stays unset when
// the block depth limit stops the parse.
func (p *parser) procBody(d *ast.ProcDecl, t lexer.Token, name string, kind ast.BlockKind) {
	if !p.push(name, kind, t.Span) {
		return
	}
	save := p.proc
	p.proc = d
	d.Body = p.parseBlock()
	p.proc = save
	d.EndSpan = p.endBlock(t, name)
	p.pop()
	d.S = p.span(t.Span.Start)
}

// parseParams parses parameters after "(" up to and including ")".
func (p *parser) parseParams() []*ast.Param {
	params := []*ast.Param{}
	if p.got(lexer.RPAREN) {
		return params
	}
	for {
		params = append(params, p.parseParam())
		if p.got(lexer.COMMA) {
			continue
		}
		p.expect(lexer.RPAREN, "',' or ')'")
		return params
	}
}

func (p *parser) parseParam() *ast.Param {
	start := p.cur().Span.Start
	prm := &ast.Param{}
	for done := false; !done; {
		switch p.kind() {
		case lexer.OPTIONAL:
			p.next()
			prm.Optional = true
		case lexer.BYVAL:
			p.next()
			prm.Mode = ast.ModeByVal
		case lexer.BYREF:
			p.next()
			prm.Mode = ast.ModeByRef
		case lexer.IDENT:
			if p.qb && isWord(p.cur(), "seg") && p.peekKind(1) == lexer.IDENT {
				// DECLARE ... (SEG x): SEG is dropped (C.4).
				p.next()
				continue
			}
			done = !isWord(p.cur(), "paramarray") || p.peekKind(1) != lexer.IDENT
			if !done {
				p.next()
				prm.ParamArray = true
			}
		default:
			done = true
		}
	}
	if p.kind() != lexer.IDENT {
		p.expect(lexer.IDENT, "parameter name")
		prm.S = p.span(start)
		return prm
	}
	prm.Name = p.ident()
	if p.got(lexer.LPAREN) {
		prm.Array = true
		prm.Rank = 1
		for p.got(lexer.COMMA) {
			prm.Rank++
		}
		p.expect(lexer.RPAREN, "')'")
	}
	if p.got(lexer.AS) && !p.anyType() {
		prm.Type = p.parseTypeRef()
	}
	if p.got(lexer.EQ) {
		prm.Default = p.parseExpr()
	}
	prm.S = p.span(start)
	return prm
}
