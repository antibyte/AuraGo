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

// parseTypeRef parses a type name after "As"; nil after an error.
func (p *parser) parseTypeRef() *ast.TypeRef {
	if p.kind() != lexer.IDENT {
		p.expect(lexer.IDENT, "type name")
		return nil
	}
	name := p.ident()
	tr := &ast.TypeRef{Base: ast.Base{S: name.S}, Name: name}
	if p.kind() == lexer.DOT && p.peekKind(1) == lexer.IDENT {
		p.next()
		tr.Qual, tr.Name = name, p.ident()
		tr.S.End = tr.Name.S.End
	}
	return tr
}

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
	shareTypes(d.Vars)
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
		v.Type = p.parseTypeRef()
	}
	if p.got(lexer.EQ) {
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

func parseReDim(p *parser) ast.Stmt {
	t := p.next()
	s := &ast.ReDimStmt{Preserve: p.got(lexer.PRESERVE)}
	for {
		if p.kind() != lexer.IDENT {
			p.expect(lexer.IDENT, "array name")
			p.skipToEOS()
			break
		}
		item := &ast.ReDimItem{Name: p.ident()}
		if _, ok := p.expect(lexer.LPAREN, "'('"); ok {
			dims, dynamic, _ := p.parseDimList()
			if dynamic {
				p.errorAt(item.Name.S, "WB1010", "expected", "array bounds", "found", "'()'")
			}
			item.Dims = dims
		}
		if p.got(lexer.AS) {
			item.Type = p.parseTypeRef()
		}
		item.S = p.span(item.Name.S.Start)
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
		s.Names = append(s.Names, p.ident())
		if !p.got(lexer.COMMA) {
			break
		}
	}
	s.S = p.span(t.Span.Start)
	return s
}

// parseTypeDecl parses Type ... End Type. Inside a procedure it reports WB1019,
// parses the block and returns nil.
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
	if !p.push("Type", 0, t.Span) {
		return nil
	}
	for {
		for p.kind() == lexer.NEWLINE || p.kind() == lexer.COLON {
			p.next()
		}
		if p.kind() == lexer.EOF || p.closesOuter() {
			break
		}
		if f := p.parseField(); f != nil {
			d.Fields = append(d.Fields, f)
		}
		p.endStmt()
	}
	p.pop()
	if p.closer() == "Type" {
		p.next()
		p.next()
	} else {
		p.missing(t, "Type")
	}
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
		dims, dynamic, _ := p.parseDimList()
		if dynamic {
			p.errorAt(f.Name.S, "WB1010", "expected", "array bounds", "found", "'()'")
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

func parseProc(p *parser) ast.Stmt {
	t := p.next()
	d := &ast.ProcDecl{Function: t.Kind == lexer.FUNCTION}
	kind, name := ast.BlockSub, "Sub"
	if d.Function {
		kind, name = ast.BlockFunction, "Function"
	}
	if p.kind() == lexer.IDENT {
		d.Name = p.ident()
	} else {
		p.expect(lexer.IDENT, name+" name")
	}
	if p.got(lexer.LPAREN) {
		d.Params = p.parseParams()
	}
	if d.Function && p.got(lexer.AS) {
		d.Result = p.parseTypeRef()
	}
	d.HeaderSpan = p.span(t.Span.Start)
	p.endStmt()
	if !p.push(name, kind, t.Span) {
		return d
	}
	p.proc = d
	d.Body = p.parseBlock()
	p.proc = nil
	p.pop()
	if p.closer() == name {
		end := p.next()
		p.next()
		d.EndSpan = p.span(end.Span.Start)
	} else {
		p.missing(t, name)
	}
	d.S = p.span(t.Span.Start)
	return d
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
	if p.got(lexer.AS) {
		prm.Type = p.parseTypeRef()
	}
	if p.got(lexer.EQ) {
		prm.Default = p.parseExpr()
	}
	prm.S = p.span(start)
	return prm
}
