package parser

import (
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/lexer"
	"aurago/internal/wasbas/source"
)

// byteAtPosition converts a UTF-16 source offset back to a byte boundary.
func byteAtPosition(f *source.File, pos source.Pos) int {
	lo, hi := 0, len(f.Text)
	for lo < hi {
		mid := (lo + hi) / 2
		if f.PosAt(mid).Offset < pos.Offset {
			lo = mid + 1
		} else {
			hi = mid
		}
	}
	return lo
}

func (p *parser) interpolate(t lexer.Token) ast.Expr {
	base := byteAtPosition(p.f, t.Span.Start) + 2
	raw := t.Text
	var result ast.Expr
	appendPart := func(part ast.Expr) {
		if result == nil {
			result = part
			return
		}
		result = &ast.BinaryExpr{Base: ast.Base{S: t.Span}, Op: ast.BinConcat, X: result, Y: part, OpSpan: t.Span}
	}
	var literal strings.Builder
	flush := func() {
		if literal.Len() == 0 {
			return
		}
		appendPart(&ast.StringLit{Base: ast.Base{S: t.Span}, Value: literal.String()})
		literal.Reset()
	}
	for i := 0; i < len(raw); {
		c := raw[i]
		if i+1 < len(raw) && raw[i+1] == c && (c == '{' || c == '}' || c == '"') {
			literal.WriteByte(c)
			i += 2
			continue
		}
		if c == '}' {
			p.errorAt(p.f.SpanAt(base+i, base+i+1), "WB1010", "expected", "'{{'", "found", "'}'")
			i++
			continue
		}
		if c != '{' {
			literal.WriteByte(c)
			i++
			continue
		}
		flush()
		end, colon := interpolationEnd(raw, i+1)
		if end < 0 {
			p.errorAt(p.f.SpanAt(base+i, base+i+1), "WB1010", "expected", "'}'", "found", "end of string")
			break
		}
		stop := end
		format := ""
		if colon >= 0 {
			stop, format = colon, raw[colon+1:end]
		}
		x := p.interpolationExpr(raw[i+1:stop], base+i+1)
		span := p.f.SpanAt(base+i, base+end+1)
		fn := &ast.Ident{Base: ast.Base{S: span}, Name: "Format"}
		fmtArg := &ast.StringLit{Base: ast.Base{S: span}, Value: format}
		appendPart(&ast.CallExpr{Base: ast.Base{S: span}, Fun: fn, Args: []ast.Expr{x, fmtArg}})
		i = end + 1
	}
	flush()
	if result == nil {
		result = &ast.StringLit{Base: ast.Base{S: t.Span}}
	}
	return result
}

// interpolationEnd skips quoted strings and nested braces in an expression.
func interpolationEnd(s string, start int) (int, int) {
	depth, parens, colon := 0, 0, -1
	quoted := false
	for i := start; i < len(s); i++ {
		c := s[i]
		if c == '"' {
			if quoted && i+1 < len(s) && s[i+1] == '"' {
				i++
				continue
			}
			quoted = !quoted
			continue
		}
		if quoted {
			continue
		}
		switch c {
		case '(':
			parens++
		case ')':
			if parens > 0 {
				parens--
			}
		case '{':
			depth++
		case '}':
			if depth == 0 {
				return i, colon
			}
			depth--
		case ':':
			if depth == 0 && parens == 0 && colon < 0 && (i+1 == len(s) || s[i+1] != '=') {
				colon = i
			}
		}
	}
	return -1, colon
}

func (p *parser) interpolationExpr(text string, base int) ast.Expr {
	f := source.NewFileSet().Add(p.f.Path, text)
	toks, ds := lexer.Tokenize(f)
	remap := func(s source.Span) source.Span {
		return p.f.SpanAt(base+byteAtPosition(f, s.Start), base+byteAtPosition(f, s.End))
	}
	for i := range toks {
		toks[i].Span = remap(toks[i].Span)
	}
	for _, d := range ds {
		d.Span = remap(d.Span)
		p.diags = append(p.diags, d)
	}
	sub := &parser{f: p.f, toks: toks, errAt: map[int]bool{}, withName: p.withName, exprDepth: p.exprDepth, outerDepth: p.outerDepth + len(p.open)}
	x := sub.parseExpr()
	if sub.kind() != lexer.EOF {
		sub.errorAt(sub.cur().Span, "WB1010", "expected", "end of interpolation", "found", describe(sub.cur()))
	}
	p.diags = append(p.diags, sub.diags...)
	return x
}
