package parser

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/lexer"
)

// init registers the QB sound statements (P4c H1, Part 0 section 4.9,
// P4b-28). SOUND and PLAY become calls of the private procedures of the
// prelude module qbsound through qbCall (Part F contract F.3), which sets
// ast.QBNeedSound so that sema includes the module.
func init() {
	qbStmtWords["sound"] = parseQBSound
	qbStmtWords["play"] = parseQBPlay
}

// parseQBSound parses SOUND freq, ticks into qbsound.__QbSound(freq, ticks).
func parseQBSound(p *parser) ast.Stmt {
	t := p.next()
	freq := p.parseExpr()
	if _, ok := p.expect(lexer.COMMA, "','"); !ok {
		return p.skipBad(t)
	}
	ticks := p.parseExpr()
	return p.qbCall(t, "qbsound", "__QbSound", ast.QBNeedSound, []ast.Expr{freq, ticks})
}

// parseQBPlay parses PLAY mml into qbsound.__QbPlay(mml). PLAY ON, PLAY OFF and
// PLAY STOP are event trapping: this parser takes precedence over the qbwords
// table, so it hands them to rejectWord, which reports their WB4104 entries.
func parseQBPlay(p *parser) ast.Stmt {
	if n := p.peekTok(1); n.Kind == lexer.ON || n.Kind == lexer.STOP || isWord(n, "off") {
		s, _ := p.rejectWord()
		return s
	}
	t := p.next()
	mml := p.parseExpr()
	return p.qbCall(t, "qbsound", "__QbPlay", ast.QBNeedSound, []ast.Expr{mml})
}
