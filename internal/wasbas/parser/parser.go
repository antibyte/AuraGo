// Package parser builds the WasBas syntax tree: recursive descent for statements,
// a Pratt parser for expressions, recovery at statement boundaries, and the
// block (256) and expression (512) depth limits.
package parser

import (
	"strconv"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/lexer"
	"aurago/internal/wasbas/source"
)

// Depth limits (Part 0 section 4.2).
const (
	MaxBlockDepth = 256
	MaxExprDepth  = 512
)

type stmtFunc func(p *parser) ast.Stmt

// stmtParsers maps a statement keyword to its parser. stmt.go, decl.go and
// control.go register their entries in init().
var stmtParsers = map[lexer.Kind]stmtFunc{}

type openBlock struct {
	name string
	kind ast.BlockKind
}

type parser struct {
	async      bool
	generated  []ast.Stmt
	iterator   bool
	f          *source.File
	toks       []lexer.Token
	pos        int
	diags      []diag.Diagnostic
	errAt      map[int]bool
	open       []openBlock
	proc       *ast.ProcDecl
	singleLine int
	exprDepth  int
	limitHit   bool
	seenCode   bool
	codeSeen   bool         // a statement other than Option/Import has started (labels count)
	outerDepth int          // open blocks of the procedures around a multi-line lambda body
	container  string       // WB1031 container text of the member list being parsed; "" outside
	qb         bool         // a QB file (P4b-3): qb_stmt.go and qb_decl.go apply
	withName   string       // synthetic receiver of the innermost With block
	optionBase int          // the first OPTION BASE value plus one; 0 before it (A4)
	qbNeeds    uint32       // the QBNeed bits the QB statements of this file set (P4c)
	toolTok    *lexer.Token // a consumed "Tool" word that the next procDecl takes
	ownThread  bool         // the file declares its own Sub or Function Thread, so Thread is no contextual word
}

// ParseFile parses one file. It always returns a non-nil *ast.File (with BadStmt/BadExpr
// nodes on errors). The diagnostics (lexer and parser) are sorted.
func ParseFile(f *source.File) (*ast.File, []diag.Diagnostic) {
	toks, lexDiags := lexer.Tokenize(f)
	qb := f.Dialect == source.DialectQB
	if qb {
		toks = splitNext(toks)
	}
	p := &parser{f: f, toks: toks, errAt: map[int]bool{}, qb: qb, ownThread: declaresThread(toks)}
	p.diags = append(p.diags, lexDiags...)
	file := &ast.File{Source: f, Dialect: f.Dialect}
	file.Body = p.parseBlock()
	file.Body = append(file.Body, p.generated...)
	file.QBNeeds = p.qbFinish()
	file.S = f.SpanAt(0, len(f.Text))
	diag.Sort(p.diags)
	return file, p.diags
}

// declaresThread reports a Sub or Function named Thread in toks. A program that does so
// compiled before Thread starts existed, so there "Thread name" stays a call of its own
// procedure with the argument name.
func declaresThread(toks []lexer.Token) bool {
	for i := 1; i < len(toks); i++ {
		if (toks[i-1].Kind == lexer.SUB || toks[i-1].Kind == lexer.FUNCTION) && isWord(toks[i], "thread") {
			return true
		}
	}
	return false
}

func (p *parser) cur() lexer.Token { return p.toks[p.pos] }

func (p *parser) kind() lexer.Kind { return p.toks[p.pos].Kind }

func (p *parser) peekKind(n int) lexer.Kind {
	if i := p.pos + n; i < len(p.toks) {
		return p.toks[i].Kind
	}
	return lexer.EOF
}

func (p *parser) next() lexer.Token {
	t := p.toks[p.pos]
	if t.Kind != lexer.EOF {
		p.pos++
	}
	return t
}

func (p *parser) got(k lexer.Kind) bool {
	if p.kind() == k {
		p.next()
		return true
	}
	return false
}

// prevEnd is the end of the last consumed token, skipping line breaks and colons.
func (p *parser) prevEnd() source.Pos {
	i := p.pos - 1
	for i > 0 && (p.toks[i].Kind == lexer.NEWLINE || p.toks[i].Kind == lexer.COLON) {
		i--
	}
	if i < 0 {
		return p.toks[0].Span.Start
	}
	return p.toks[i].Span.End
}

func (p *parser) span(start source.Pos) source.Span {
	return source.Span{Start: start, End: p.prevEnd()}
}

func (p *parser) atLineStart() bool {
	return p.pos == 0 || p.toks[p.pos-1].Kind == lexer.NEWLINE
}

// errorAt records a diagnostic unless another error already starts at the same
// offset or a depth limit was hit.
func (p *parser) errorAt(s source.Span, code diag.Code, kv ...string) {
	if p.limitHit || p.errAt[s.Start.Offset] {
		return
	}
	p.errAt[s.Start.Offset] = true
	p.diags = append(p.diags, diag.New(code, s, kv...))
}

// limit reports a depth limit once; every later error is dropped.
func (p *parser) limit(s source.Span, code diag.Code, n int) {
	if p.limitHit {
		return
	}
	p.errorAt(s, code, "limit", strconv.Itoa(n))
	p.limitHit = true
}

func describe(t lexer.Token) string {
	switch t.Kind {
	case lexer.NEWLINE:
		return "end of line"
	case lexer.EOF:
		return "end of file"
	case lexer.STRING:
		return "string literal"
	case lexer.INT, lexer.FLOAT:
		return "number '" + t.Text + "'"
	case lexer.METACMD:
		return "metacommand"
	}
	return "'" + t.Text + "'"
}

func (p *parser) expect(k lexer.Kind, what string) (lexer.Token, bool) {
	t := p.cur()
	if t.Kind == k {
		p.next()
		return t, true
	}
	p.errorAt(t.Span, "WB1010", "expected", what, "found", describe(t))
	return t, false
}

// isEOS reports the end of a statement: line break, ':', end of file, or 'Else'
// inside a single-line If.
func (p *parser) isEOS() bool {
	switch p.kind() {
	case lexer.NEWLINE, lexer.COLON, lexer.EOF:
		return true
	case lexer.ELSE:
		return p.singleLine > 0
	}
	return false
}

func (p *parser) skipToEOS() {
	for !p.isEOS() {
		p.next()
	}
}

func (p *parser) endStmt() {
	if p.isEOS() {
		return
	}
	p.errorAt(p.cur().Span, "WB1012", "found", describe(p.cur()))
	p.skipToEOS()
}

func (p *parser) bad(start lexer.Token) *ast.BadStmt {
	return &ast.BadStmt{Base: ast.Base{S: p.span(start.Span.Start)}}
}

// parseBlock parses statements until end of file or a token that closes an open
// block (see closesOuter).
func (p *parser) parseBlock() []ast.Stmt {
	var list []ast.Stmt
	for {
		for p.kind() == lexer.NEWLINE || p.kind() == lexer.COLON {
			p.next()
		}
		if p.kind() == lexer.EOF || p.closesOuter() {
			return list
		}
		start := p.pos
		s := p.parseStmt()
		if s != nil {
			list = append(list, s)
		}
		// A block statement that stopped at the closer of an outer block (or at a
		// new Sub/Function) has already consumed its line break; it is complete.
		endedAtLineBreak := p.pos > start && p.toks[p.pos-1].Kind == lexer.NEWLINE
		if _, isLabel := s.(*ast.LabelStmt); !isLabel && !endedAtLineBreak {
			p.endStmt()
		}
		if p.pos == start {
			p.next()
		}
	}
}

// closer returns the name of the block the current token closes, or "". "End
// Get" and "End Set" count only while that accessor is open; elsewhere they
// stay "End" with an exit code.
func (p *parser) closer() string {
	switch p.kind() {
	case lexer.END:
		switch p.peekKind(1) {
		case lexer.IF:
			return "If"
		case lexer.WHILE:
			return "While"
		case lexer.SUB:
			return "Sub"
		case lexer.FUNCTION:
			return "Function"
		case lexer.SELECT:
			return "Select"
		case lexer.TYPE:
			return "Type"
		case lexer.CLASS:
			return "Class"
		case lexer.INTERFACE:
			return "Interface"
		case lexer.ENUM:
			return "Enum"
		case lexer.PROPERTY:
			return "Property"
		case lexer.OPERATOR:
			return "Operator"
		case lexer.TRY:
			return "Try"
		case lexer.IDENT:
			// A bare modern block terminator also needs a diagnostic when
			// unmatched. Preserve longer exit expressions such as End using + 1.
			bare := !p.qb && p.eosAt(2)
			if isWord(p.toks[p.pos+1], "namespace") && (bare || p.isOpen("Namespace")) {
				return "Namespace"
			}
			if isWord(p.toks[p.pos+1], "with") && (bare || p.isOpen("With")) {
				return "With"
			}
			if isWord(p.toks[p.pos+1], "using") && (bare || p.isOpen("Using")) {
				return "Using"
			}
			if w := accessorWord(p.toks[p.pos+1]); w != "" && p.isOpen(w) {
				return w
			}
		}
	case lexer.NEXT:
		return "For"
	case lexer.LOOP:
		return "Do"
	case lexer.WEND:
		return "While"
	case lexer.ELSE, lexer.ELSEIF:
		return "If"
	case lexer.CASE:
		return "Select"
	case lexer.CATCH, lexer.FINALLY:
		return "Try"
	}
	return ""
}

// closesOuter reports whether the current token ends an open block, or starts a
// new procedure or member while a procedure body is parsed (memberAhead).
func (p *parser) closesOuter() bool {
	if name := p.closer(); name != "" && p.isOpen(name) {
		return true
	}
	return p.proc != nil && p.memberAhead()
}

func closerText(name string) string {
	switch name {
	case "For":
		return "Next"
	case "Do":
		return "Loop"
	case "While":
		return "Wend"
	}
	return "End " + name
}

// push opens a block. Beyond MaxBlockDepth it reports WB5001, skips to the end
// of the file and returns false.
func (p *parser) push(name string, kind ast.BlockKind, at source.Span) bool {
	if p.outerDepth+len(p.open) >= MaxBlockDepth {
		p.limit(at, "WB5001", MaxBlockDepth)
		p.pos = len(p.toks) - 1
		return false
	}
	p.open = append(p.open, openBlock{name: name, kind: kind})
	return true
}

func (p *parser) pop() { p.open = p.open[:len(p.open)-1] }

// inside reports whether a block of the given kind is open.
func (p *parser) inside(kind ast.BlockKind) bool {
	for _, b := range p.open {
		if b.kind == kind {
			return true
		}
	}
	return false
}

func (p *parser) missing(opener lexer.Token, name string) {
	p.errorAt(opener.Span, "WB1013", "opener", name, "closer", closerText(name))
}
