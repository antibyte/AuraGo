package parser

import (
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/lexer"
)

// unsupportedWords maps the lower-case words of Part 0 section 4.1 to the
// feature name of their WB4001 diagnostic. They stay identifiers.
var unsupportedWords = map[string]string{
	"addressof": "AddressOf", "event": "Event", "raiseevent": "RaiseEvent", "withevents": "WithEvents",
	"handles": "Handles", "structure": "Structure", "module": "Module", "namespace": "Namespace",
	"with": "With", "using": "Using", "synclock": "SyncLock", "friend": "Friend",
	"shadows": "Shadows", "overloads": "Overloads", "writeonly": "WriteOnly", "notoverridable": "NotOverridable",
}

// unsupportedMods are the section 4.1 words that are modifiers: after WB4001
// the rest of the statement is parsed.
var unsupportedMods = map[string]bool{"friend": true, "shadows": true, "overloads": true, "writeonly": true, "notoverridable": true}

// unsupportedAt returns the WB4001 feature name when the current token is a
// section 4.1 word that starts a statement. The word must have no type suffix,
// and the next token must not be an assignment operator, "(", ".", ":=" or
// the end of the statement, so a variable or procedure with that name still
// works. modifier reports Friend, Shadows, Overloads, WriteOnly and
// NotOverridable.
func (p *parser) unsupportedAt() (feature string, modifier bool) {
	t := p.cur()
	if t.Kind != lexer.IDENT || t.Suffix != 0 {
		return "", false
	}
	word := strings.ToLower(t.Text)
	if feature = unsupportedWords[word]; feature == "" {
		return "", false
	}
	next := p.peekKind(1)
	if _, assign := assignOp(next); assign || next == lexer.LPAREN || next == lexer.DOT || next == lexer.COLONEQ || p.eosAt(1) {
		return "", false
	}
	return feature, unsupportedMods[word]
}

// unsupportedWord handles a section 4.1 word at the start of a statement. It
// reports WB4001. Then a modifier word is skipped and the rest is parsed as a
// statement; any other word skips the statement.
func (p *parser) unsupportedWord() (ast.Stmt, bool) {
	feature, modifier := p.unsupportedAt()
	if feature == "" {
		return nil, false
	}
	t := p.next()
	p.errorAt(t.Span, "WB4001", "feature", feature)
	if modifier {
		return p.parseStmt(), true
	}
	p.skipToEOS()
	return p.bad(t), true
}

// handles reports "Handles ..." after a procedure header (WB4001) and skips it.
func (p *parser) handles() {
	if t := p.cur(); isWord(t, "handles") {
		p.errorAt(t.Span, "WB4001", "feature", "Handles")
		p.skipToEOS()
	}
}

// endFeature returns "With", "Using", "SyncLock", "Structure", "Module" or
// "Namespace" when the current token (after End) is that word and ends the
// statement; "" otherwise.
func (p *parser) endFeature() string {
	t := p.cur()
	if t.Kind != lexer.IDENT || t.Suffix != 0 || !p.eosAt(1) {
		return ""
	}
	switch word := strings.ToLower(t.Text); word {
	case "with", "using", "synclock", "structure", "module", "namespace":
		return unsupportedWords[word]
	}
	return ""
}

// eosAt reports whether the token n places ahead ends the statement (isEOS).
func (p *parser) eosAt(n int) bool {
	switch p.peekKind(n) {
	case lexer.NEWLINE, lexer.COLON, lexer.EOF:
		return true
	case lexer.ELSE:
		return p.singleLine > 0
	}
	return false
}
