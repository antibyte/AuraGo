package parser

import (
	"strconv"
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/lexer"
	"aurago/internal/wasbas/qbwords"
)

// The QB graphics statements of P4c Part F (F.3). Each one becomes an
// *ast.QBCallStmt that calls a private procedure of the qbscreen prelude
// module with every argument in parameter order; an omitted argument is a
// constant with the span of the word. LINE arrives through lineGraphics.
func init() {
	qbStmtWords["screen"] = parseQBScreen
	qbStmtWords["pset"] = parseQBPSet
	qbStmtWords["preset"] = parseQBPSet
	qbStmtWords["circle"] = parseQBCircle
	qbStmtWords["paint"] = parseQBPaint
	qbStmtWords["draw"] = parseQBDraw
	qbStmtWords["palette"] = parseQBPalette
	qbStmtWords["wait"] = parseQBWait // only the frame sync WAIT &H3DA, 8 (CR-F18)
}

// qbCall returns the QBCallStmt of the QB word t: a call of the private
// prelude procedure module.proc with args complete and in parameter order.
// Word is t's text in upper case. It ORs need into the file's QBNeeds and
// spans t to the last consumed token.
func (p *parser) qbCall(t lexer.Token, module, proc string, need uint32, args []ast.Expr) ast.Stmt {
	p.qbNeeds |= need
	return &ast.QBCallStmt{Base: ast.Base{S: p.span(t.Span.Start)}, Word: strings.ToUpper(t.Text), Module: module, Proc: proc, Args: args}
}

// qbConst is the constant v with the span of t, used for an omitted argument:
// an *ast.IntLit, wrapped in an *ast.UnaryExpr{Op: ast.UnaryNeg} when v < 0.
func qbConst(t lexer.Token, v int64) ast.Expr {
	mag := v
	if v < 0 {
		mag = -v
	}
	lit := &ast.IntLit{Base: ast.Base{S: t.Span}, Value: uint64(mag), Text: strconv.FormatInt(mag, 10)}
	if v < 0 {
		return &ast.UnaryExpr{Base: ast.Base{S: t.Span}, Op: ast.UnaryNeg, X: lit}
	}
	return lit
}

// qbOr is e, or the constant v at t when the argument e was omitted.
func qbOr(e ast.Expr, t lexer.Token, v int64) ast.Expr {
	if e == nil {
		return qbConst(t, v)
	}
	return e
}

// qbOpt parses an optional argument: nil before a ',' or at the end of the
// statement.
func (p *parser) qbOpt() ast.Expr {
	if p.kind() == lexer.COMMA || p.isEOS() {
		return nil
	}
	return p.parseExpr()
}

// qbPoint parses [STEP](x, y). ok is false after a syntax error, which expect
// has reported.
func (p *parser) qbPoint() (x, y ast.Expr, step, ok bool) {
	step = p.got(lexer.STEP)
	if _, ok = p.expect(lexer.LPAREN, "'('"); !ok {
		return nil, nil, step, false
	}
	x = p.parseExpr()
	if _, ok = p.expect(lexer.COMMA, "','"); !ok {
		return nil, nil, step, false
	}
	y = p.parseExpr()
	if _, ok = p.expect(lexer.RPAREN, "')'"); !ok {
		return nil, nil, step, false
	}
	return x, y, step, true
}

// qbUnsupported reports the graphics form feature that WasBas lacks (WB4105)
// at the word t and skips the statement.
func (p *parser) qbUnsupported(t lexer.Token, feature string) ast.Stmt {
	p.errorAt(t.Span, "WB4105", "feature", feature)
	return p.skipBad(t)
}

// qbFinish returns the QBNeed bits of the file: those of its QB statements,
// plus QBNeedScreen when a QB file calls POINT (the name point without a
// suffix, followed by "(").
func (p *parser) qbFinish() uint32 {
	n := p.qbNeeds
	if !p.qb || n&ast.QBNeedScreen != 0 {
		return n
	}
	for i := 0; i+1 < len(p.toks); i++ {
		if isWord(p.toks[i], "point") && p.toks[i+1].Kind == lexer.LPAREN {
			return n | ast.QBNeedScreen
		}
	}
	return n
}

// parseQBScreen parses SCREEN m. A second argument (the colour switch or the
// pages) is WB4105.
func parseQBScreen(p *parser) ast.Stmt {
	t := p.next()
	if p.kind() == lexer.COMMA {
		return p.qbUnsupported(t, "SCREEN pages")
	}
	m := p.parseExpr()
	if p.kind() == lexer.COMMA {
		return p.qbUnsupported(t, "SCREEN pages")
	}
	return p.qbCall(t, "qbscreen", "__QbScreen", ast.QBNeedScreen, []ast.Expr{m})
}

// parseQBPSet parses PSET and PRESET [STEP](x, y)[, c]. Flags: 1 STEP,
// 2 PRESET (the omitted colour is the background), 4 colour omitted (its value
// is 0).
func parseQBPSet(p *parser) ast.Stmt {
	t := p.next()
	x, y, step, ok := p.qbPoint()
	if !ok {
		return p.skipBad(t)
	}
	var c ast.Expr
	if p.got(lexer.COMMA) {
		c = p.parseExpr()
	}
	flags := int64(0)
	if step {
		flags |= 1
	}
	if strings.EqualFold(t.Text, "preset") {
		flags |= 2
	}
	if c == nil {
		flags |= 4
	}
	return p.qbCall(t, "qbscreen", "__QbPSet", ast.QBNeedScreen, []ast.Expr{x, y, qbOr(c, t, 0), qbConst(t, flags)})
}

// qbLine parses [[STEP](x1, y1)]-[STEP](x2, y2)[, [c][, [B|BF][, style]]]
// after the word t (LINE, already consumed). Flags: 1 the first point is
// omitted, 2 STEP on the first point, 4 STEP on the second. box is 0, 1 (B)
// or 2 (BF). Flag 8: the colour is omitted (its value is 0).
func (p *parser) qbLine(t lexer.Token) ast.Stmt {
	var x1, y1 ast.Expr
	flags := int64(0)
	if p.kind() == lexer.MINUS {
		flags |= 1
	} else {
		x, y, step, ok := p.qbPoint()
		if !ok {
			return p.skipBad(t)
		}
		x1, y1 = x, y
		if step {
			flags |= 2
		}
	}
	if _, ok := p.expect(lexer.MINUS, "'-'"); !ok {
		return p.skipBad(t)
	}
	x2, y2, step, ok := p.qbPoint()
	if !ok {
		return p.skipBad(t)
	}
	if step {
		flags |= 4
	}
	var c, style ast.Expr
	box := int64(0)
	if p.got(lexer.COMMA) {
		c = p.qbOpt()
		if p.got(lexer.COMMA) {
			switch w := p.cur(); {
			case isWord(w, "b"):
				p.next()
				box = 1
			case isWord(w, "bf"):
				p.next()
				box = 2
			case w.Kind != lexer.COMMA && !p.isEOS():
				p.errorAt(w.Span, "WB1010", "expected", "'B' or 'BF'", "found", describe(w))
				return p.skipBad(t)
			}
			if p.got(lexer.COMMA) {
				style = p.parseExpr()
			}
		}
	}
	if c == nil {
		flags |= 8
	}
	return p.qbCall(t, "qbscreen", "__QbLine", ast.QBNeedScreen, []ast.Expr{qbOr(x1, t, 0), qbOr(y1, t, 0), x2, y2,
		qbOr(c, t, 0), qbConst(t, box), qbOr(style, t, -1), qbConst(t, flags)})
}

// parseQBCircle parses CIRCLE [STEP](x, y), r[, [c][, [start][, [end][, aspect]]]].
// Flags: 1 STEP, 2 start given, 4 end given, 8 aspect given, 16 colour omitted.
func parseQBCircle(p *parser) ast.Stmt {
	t := p.next()
	x, y, step, ok := p.qbPoint()
	if !ok {
		return p.skipBad(t)
	}
	if _, ok := p.expect(lexer.COMMA, "','"); !ok {
		return p.skipBad(t)
	}
	r := p.parseExpr()
	var opt [4]ast.Expr // colour, start, end, aspect
	for i := 0; i < len(opt) && p.got(lexer.COMMA); i++ {
		opt[i] = p.qbOpt()
	}
	flags := int64(0)
	if step {
		flags |= 1
	}
	if opt[1] != nil {
		flags |= 2
	}
	if opt[2] != nil {
		flags |= 4
	}
	if opt[3] != nil {
		flags |= 8
	}
	if opt[0] == nil {
		flags |= 16
	}
	return p.qbCall(t, "qbscreen", "__QbCircle", ast.QBNeedScreen, []ast.Expr{x, y, r,
		qbOr(opt[0], t, 0), qbOr(opt[1], t, 0), qbOr(opt[2], t, 0), qbOr(opt[3], t, 0), qbConst(t, flags)})
}

// parseQBPaint parses PAINT [STEP](x, y)[, [c][, border]]. A third argument
// (a background for tile patterns) is WB4105; sema rejects a String c. Flags:
// 1 STEP, 2 colour omitted, 4 border omitted (omitted values are 0).
func parseQBPaint(p *parser) ast.Stmt {
	t := p.next()
	x, y, step, ok := p.qbPoint()
	if !ok {
		return p.skipBad(t)
	}
	var c, border ast.Expr
	if p.got(lexer.COMMA) {
		c = p.qbOpt()
		if p.got(lexer.COMMA) {
			border = p.qbOpt()
			if p.kind() == lexer.COMMA {
				return p.qbUnsupported(t, "PAINT tiles")
			}
		}
	}
	flags := int64(0)
	if step {
		flags |= 1
	}
	if c == nil {
		flags |= 2
	}
	if border == nil {
		flags |= 4
	}
	return p.qbCall(t, "qbscreen", "__QbPaint", ast.QBNeedScreen, []ast.Expr{x, y, qbOr(c, t, 0), qbOr(border, t, 0), qbConst(t, flags)})
}

// parseQBDraw parses DRAW s.
func parseQBDraw(p *parser) ast.Stmt {
	t := p.next()
	s := p.parseExpr()
	return p.qbCall(t, "qbscreen", "__QbDraw", ast.QBNeedScreen, []ast.Expr{s})
}

// parseQBPalette parses PALETTE [attr, rgb]; flags 1 means no arguments.
// PALETTE USING stays a qbwords entry (WB4105).
func parseQBPalette(p *parser) ast.Stmt {
	if isWord(p.peekTok(1), "using") {
		s, _ := p.rejectWord()
		return s
	}
	t := p.next()
	if p.isEOS() {
		return p.qbCall(t, "qbscreen", "__QbPalette", ast.QBNeedScreen, []ast.Expr{qbConst(t, 0), qbConst(t, 0), qbConst(t, 1)})
	}
	attr := p.parseExpr()
	if _, ok := p.expect(lexer.COMMA, "','"); !ok {
		return p.skipBad(t)
	}
	rgb := p.parseExpr()
	return p.qbCall(t, "qbscreen", "__QbPalette", ast.QBNeedScreen, []ast.Expr{attr, rgb, qbConst(t, 0)})
}

// parseQBWait parses WAIT &H3DA, 8[, x], the VGA vertical-retrace idiom, as a
// frame sync (CR-F18): a call of qbscreen.__QbWait(x), x 0 when omitted. The
// port and the mask must be these integer literals in any spelling (986 is
// &H3DA). Every other WAIT form keeps its qbwords entry (WB4101).
func parseQBWait(p *parser) ast.Stmt {
	t := p.cur()
	if qbIntIs(p.peekTok(1), 0x3DA) && p.peekTok(2).Kind == lexer.COMMA && qbIntIs(p.peekTok(3), 8) {
		for i := 0; i < 4; i++ {
			p.next()
		}
		if p.kind() == lexer.COMMA || p.isEOS() {
			var x ast.Expr
			if p.got(lexer.COMMA) {
				x = p.parseExpr()
			}
			return p.qbCall(t, "qbscreen", "__QbWait", ast.QBNeedScreen, []ast.Expr{qbOr(x, t, 0)})
		}
	}
	w, _ := qbwords.Statement("wait")
	return p.reject(t, t, w)
}

// qbIntIs reports whether t is the integer literal v in any spelling.
func qbIntIs(t lexer.Token, v uint64) bool {
	n, ok := lexer.IntValue(t.Text)
	return t.Kind == lexer.INT && ok && n == v
}
