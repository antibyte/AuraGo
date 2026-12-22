package parser

import (
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/lexer"
	"aurago/internal/wasbas/source"
)

func init() {
	stmtParsers[lexer.PRINT] = parsePrint
	stmtParsers[lexer.INPUT] = parseInput
	stmtParsers[lexer.LINE] = parseLine
	stmtParsers[lexer.LINEINPUT] = parseLine
	stmtParsers[lexer.GOTO] = parseGoTo
	stmtParsers[lexer.END] = parseEnd
	stmtParsers[lexer.STOP] = parseStop
	stmtParsers[lexer.EXIT] = parseExit
	stmtParsers[lexer.CONTINUE] = parseContinue
	stmtParsers[lexer.RETURN] = parseReturn
	stmtParsers[lexer.DATA] = parseData
	stmtParsers[lexer.READ] = parseRead
	stmtParsers[lexer.RESTORE] = parseRestore
	stmtParsers[lexer.OPTION] = parseOption
	stmtParsers[lexer.LET] = parseLet
	stmtParsers[lexer.CALL] = parseCall
	stmtParsers[lexer.GOSUB] = parseGoSub
	stmtParsers[lexer.ON] = parseOn
}

// parseStmt parses one statement at the current token. It returns nil for
// metacommands and for discarded declarations.
func (p *parser) parseStmt() ast.Stmt {
	t := p.cur()
	switch t.Kind {
	case lexer.OPTION, lexer.IMPORT, lexer.METACMD, lexer.NEWLINE, lexer.COLON, lexer.EOF:
	default:
		p.codeSeen = true
	}
	if p.atLineStart() {
		if t.Kind == lexer.INT {
			p.next()
			return &ast.LabelStmt{Base: ast.Base{S: t.Span}, Name: t.Text, Number: true}
		}
		if t.Kind == lexer.IDENT && t.Suffix == 0 && p.peekKind(1) == lexer.COLON &&
			(p.peekKind(2) == lexer.NEWLINE || p.peekKind(2) == lexer.EOF || p.qbLabel(t)) {
			p.next()
			colon := p.next()
			return &ast.LabelStmt{Base: ast.Base{S: source.Span{Start: t.Span.Start, End: colon.Span.End}}, Name: t.Text}
		}
	}
	if p.singleLine > 0 {
		if name := singleLineForbidden(t.Kind); name != "" {
			p.errorAt(t.Span, "WB1027", "kind", name)
			p.skipToEOS()
			return p.bad(t)
		}
	}
	if t.Kind != lexer.OPTION && t.Kind != lexer.METACMD {
		p.seenCode = true
	}
	if name := p.closer(); name != "" {
		return p.strayCloser(name)
	}
	if t.Kind == lexer.METACMD {
		p.metacommand()
		return nil
	}
	if fn, ok := stmtParsers[t.Kind]; ok {
		return fn(p)
	}
	if t.Kind == lexer.DOT && p.withName != "" {
		return p.withMemberStmt()
	}
	if t.Kind == lexer.IDENT {
		if isWord(t, "namespace") && p.peekKind(1) == lexer.IDENT {
			return p.parseNamespace()
		}
		if isWord(t, "parallel") && p.peekKind(1) == lexer.FOR {
			if p.singleLine > 0 {
				p.errorAt(t.Span, "WB1027", "kind", "For")
				p.skipToEOS()
				return p.bad(t)
			}
			p.next()
			f := parseFor(p)
			if fs, ok := f.(*ast.ForStmt); ok {
				fs.Parallel = true
				fs.S.Start = t.Span.Start
			}
			return f
		}
		if p.toolAhead() {
			if p.singleLine > 0 {
				p.errorAt(t.Span, "WB1027", "kind", "Sub")
				p.skipToEOS()
				return p.bad(t)
			}
			tool := p.next()
			p.toolTok = &tool
			s := stmtParsers[p.kind()](p)
			if d, ok := s.(*ast.ProcDecl); ok {
				d.S.Start = tool.Span.Start
			}
			return s
		}
		if p.threadStart() {
			return p.parseThreadStmt()
		}
		if s, ok := p.qbStmt(); ok {
			return s
		}
		return p.parseSimple()
	}
	p.errorAt(t.Span, "WB1011", "found", describe(t))
	p.skipToEOS()
	return p.bad(t)
}

// toolAhead reports "Tool Sub" or "Tool Function": the contextual word Tool
// (no suffix) directly in front of Sub or Function. Every other use of Tool
// stays an ordinary name.
func (p *parser) toolAhead() bool {
	return isWord(p.cur(), "tool") && (p.peekKind(1) == lexer.SUB || p.peekKind(1) == lexer.FUNCTION)
}

// threadStart reports "Thread <name>": the contextual word Thread (no suffix)
// followed by a name. "Thread(5)" and "Call Thread(6)" stay ordinary calls, and so does
// every use of Thread in a file that declares its own Sub or Function Thread.
func (p *parser) threadStart() bool {
	return !p.ownThread && isWord(p.cur(), "thread") && p.peekKind(1) == lexer.IDENT
}

// parseThreadCall consumes "Thread" and parses the call after it. The call must
// be a *ast.CallExpr; otherwise it reports WB1011 and returns a BadExpr.
func (p *parser) parseThreadCall() ast.Expr {
	call := p.parsePostfixName()
	switch call.(type) {
	case *ast.CallExpr, *ast.BadExpr:
		return call
	}
	p.errorAt(call.Span(), "WB1011", "found", "a name that is not a call")
	return &ast.BadExpr{Base: ast.Base{S: call.Span()}}
}

func (p *parser) parseThreadStmt() ast.Stmt {
	t := p.next()
	call := p.parseThreadCall()
	if _, isBad := call.(*ast.BadExpr); isBad {
		p.skipToEOS()
		return p.bad(t)
	}
	return &ast.ThreadStmt{Base: ast.Base{S: p.span(t.Span.Start)}, Call: call}
}

func (p *parser) parseThreadExpr() ast.Expr {
	t := p.next()
	call := p.parseThreadCall()
	if _, isBad := call.(*ast.BadExpr); isBad {
		return call
	}
	return &ast.ThreadExpr{Base: ast.Base{S: p.span(t.Span.Start)}, Call: call}
}

func singleLineForbidden(k lexer.Kind) string {
	switch k {
	case lexer.FOR:
		return "For"
	case lexer.DO:
		return "Do"
	case lexer.WHILE:
		return "While"
	case lexer.SELECT:
		return "Select"
	case lexer.SUB:
		return "Sub"
	case lexer.FUNCTION:
		return "Function"
	case lexer.TYPE:
		return "Type"
	case lexer.TRY:
		return "Try"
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
	}
	return ""
}

func (p *parser) strayCloser(name string) ast.Stmt {
	t := p.cur()
	switch t.Kind {
	case lexer.CASE:
		p.errorAt(t.Span, "WB1028")
	case lexer.ELSE:
		p.errorAt(t.Span, "WB1014", "closer", "Else", "opener", name)
	case lexer.ELSEIF:
		p.errorAt(t.Span, "WB1014", "closer", "ElseIf", "opener", name)
	case lexer.CATCH, lexer.FINALLY:
		p.errorAt(t.Span, "WB1014", "closer", tokenWord(t), "opener", name)
	case lexer.END:
		p.errorAt(t.Span, "WB1014", "closer", "End "+name, "opener", name)
	default:
		p.errorAt(t.Span, "WB1014", "closer", closerText(name), "opener", name)
	}
	p.next()
	p.skipToEOS()
	return p.bad(t)
}

// metacommand checks a metacommand line: '$DIALECT (dialectLine) and, in QB
// files, '$INCLUDE (WB4103, CR-A11). '$DYNAMIC and '$STATIC do nothing.
func (p *parser) metacommand() {
	t := p.next()
	upper := strings.ToUpper(t.Text)
	switch {
	case strings.HasPrefix(upper, "$DIALECT"):
		p.dialectLine(t)
	case strings.HasPrefix(upper, "$INCLUDE"):
		p.includeLine(t)
	}
}

func assignOp(k lexer.Kind) (ast.AssignOp, bool) {
	switch k {
	case lexer.EQ:
		return ast.Assign, true
	case lexer.ADDASSIGN:
		return ast.AssignAdd, true
	case lexer.SUBASSIGN:
		return ast.AssignSub, true
	case lexer.MULASSIGN:
		return ast.AssignMul, true
	case lexer.DIVASSIGN:
		return ast.AssignDiv, true
	case lexer.INTDIVASSIGN:
		return ast.AssignIntDiv, true
	case lexer.POWASSIGN:
		return ast.AssignPow, true
	case lexer.CATASSIGN:
		return ast.AssignConcat, true
	case lexer.ANDASSIGN:
		return ast.AssignAnd, true
	case lexer.ORASSIGN:
		return ast.AssignOr, true
	case lexer.XORASSIGN:
		return ast.AssignXor, true
	case lexer.MODASSIGN:
		return ast.AssignMod, true
	case lexer.SHLASSIGN:
		return ast.AssignShl, true
	case lexer.SHRASSIGN:
		return ast.AssignShr, true
	}
	return 0, false
}

// parseSimple parses a statement that starts with a name. The candidates, in
// order: a section 4.1 word (WB4001), modifier words in front of a
// declaration, an assignment, a call.
func (p *parser) parseSimple() ast.Stmt {
	t := p.cur()
	if !p.qb && isWord(t, "with") && p.peekKind(1) != lexer.EQ && p.peekKind(1) != lexer.DOT && p.peekKind(1) != lexer.LPAREN && !p.eosAt(1) {
		return p.parseWith()
	}
	if !p.qb && isWord(t, "async") && p.peekKind(1) == lexer.FUNCTION {
		return p.asyncDecl()
	}
	if !p.qb && isWord(t, "iterator") && p.peekKind(1) == lexer.FUNCTION {
		return p.iteratorDecl()
	}
	if p.iterator && isWord(t, "yield") && !p.eosAt(1) {
		return p.yieldItem()
	}
	if !p.qb && isWord(t, "using") && (p.peekKind(1) == lexer.IDENT || p.peekKind(1) == lexer.NEW || p.peekKind(1) == lexer.ME) {
		return p.parseUsing()
	}
	if s, ok := p.eventSyntax(); ok {
		return s
	}
	if s, ok := p.unsupportedWord(); ok {
		return s
	}
	if s, ok := p.parseDeclMods(); ok {
		return s
	}
	if s, ok := p.parseModifier(); ok {
		return s
	}
	_, isAssign := assignOp(p.peekKind(1))
	if isAssign || p.peekKind(1) == lexer.LPAREN || p.peekKind(1) == lexer.DOT {
		target := p.parsePostfixName()
		if _, isBad := target.(*ast.BadExpr); isBad {
			p.skipToEOS()
			return p.bad(t)
		}
		if op, ok := assignOp(p.kind()); ok {
			p.next()
			value := p.parseExpr()
			return &ast.AssignStmt{Base: ast.Base{S: p.span(t.Span.Start)}, Target: target, Op: op, Value: value}
		}
		if call, ok := target.(*ast.CallExpr); ok && p.isEOS() {
			if id, ok := call.Fun.(*ast.Ident); ok {
				return &ast.CallStmt{Base: ast.Base{S: call.S}, Name: id, Args: call.Args}
			}
		}
		if cs, ok := p.qualifiedCall(target, t.Span.Start); ok {
			if misplaced(cs.Args) != nil {
				return p.bad(t)
			}
			return cs
		}
		return p.exprStmt(t, target)
	}
	name := p.ident()
	args := p.parseBareArgs()
	if misplaced(args) != nil {
		return p.bad(t)
	}
	return &ast.CallStmt{Base: ast.Base{S: p.span(t.Span.Start)}, Name: name, Args: args}
}

// parseBareArgs parses call arguments without parentheses ("Locate , 5",
// "Move dx:=1"). A positional argument after a named one is WB1032.
func (p *parser) parseBareArgs() []ast.Expr {
	if p.isEOS() {
		return nil
	}
	var args []ast.Expr
	for {
		switch {
		case p.kind() == lexer.COMMA:
			args = append(args, nil)
		case p.isEOS():
			args = append(args, nil)
			p.checkNamedOrder(args)
			return args
		default:
			args = append(args, p.parseArg())
		}
		if !p.got(lexer.COMMA) {
			p.checkNamedOrder(args)
			return args
		}
	}
}

func parseLet(p *parser) ast.Stmt {
	t := p.next()
	if p.kind() != lexer.IDENT {
		p.expect(lexer.IDENT, "variable")
		p.skipToEOS()
		return p.bad(t)
	}
	target := p.parsePostfixName()
	op, ok := assignOp(p.kind())
	if !ok {
		p.expect(lexer.EQ, "'='")
		p.skipToEOS()
		return p.bad(t)
	}
	p.next()
	value := p.parseExpr()
	return &ast.AssignStmt{Base: ast.Base{S: p.span(t.Span.Start)}, Target: target, Op: op, Value: value}
}

func parseCall(p *parser) ast.Stmt {
	t := p.next()
	if p.qb && p.kind() == lexer.IDENT {
		if s, ok := p.callWord(t); ok {
			return s
		}
	}
	if p.kind() != lexer.IDENT {
		p.expect(lexer.IDENT, "procedure name")
		p.skipToEOS()
		return p.bad(t)
	}
	s := &ast.CallStmt{Name: p.ident(), Explicit: true}
	if p.kind() == lexer.DOT && p.peekKind(1) == lexer.IDENT {
		p.next()
		s.Qual, s.Name = s.Name, p.ident()
	}
	if p.got(lexer.LPAREN) {
		s.Args = p.parseArgList()
	} else {
		s.Args = p.parseBareArgs()
	}
	s.S = p.span(t.Span.Start)
	if misplaced(s.Args) != nil {
		return p.bad(t)
	}
	return s
}

func parsePrint(p *parser) ast.Stmt {
	t := p.next()
	s := &ast.PrintStmt{}
	if p.qb && p.kind() == lexer.HASH {
		return p.fileStmt(t, "PRINT #")
	}
	return p.printRest(t, s)
}

// printRest parses the items of a Print, and PRINT USING in a QB file. t is
// PRINT; s carries the file of PRINT # (P4c J2).
func (p *parser) printRest(t lexer.Token, s *ast.PrintStmt) ast.Stmt {
	if p.qb && isWord(p.cur(), "using") {
		return p.parsePrintUsing(t, s)
	}
	for !p.isEOS() {
		start := p.cur().Span.Start
		item := &ast.PrintItem{}
		if k := p.kind(); k != lexer.SEMI && k != lexer.COMMA {
			item.Value = p.parseExpr()
		}
		switch p.kind() {
		case lexer.SEMI:
			item.Sep = ';'
			p.next()
		case lexer.COMMA:
			item.Sep = ','
			p.next()
		}
		item.S = p.span(start)
		s.Items = append(s.Items, item)
		if item.Sep == 0 {
			break
		}
	}
	s.S = p.span(t.Span.Start)
	return s
}

// parsePrompt parses an optional string-literal prompt followed by ';' or ','.
func (p *parser) parsePrompt() (ast.Expr, byte) {
	if p.kind() != lexer.STRING || (p.peekKind(1) != lexer.SEMI && p.peekKind(1) != lexer.COMMA) {
		return nil, 0
	}
	t := p.next()
	sep := byte(';')
	if p.next().Kind == lexer.COMMA {
		sep = ','
	}
	return &ast.StringLit{Base: ast.Base{S: t.Span}, Value: t.Text}, sep
}

func (p *parser) parseTarget() ast.Expr {
	if p.isEOS() {
		t := p.cur()
		p.errorAt(t.Span, "WB1010", "expected", "variable", "found", describe(t))
		return &ast.BadExpr{Base: ast.Base{S: source.Span{Start: t.Span.Start, End: t.Span.Start}}}
	}
	return p.parseExpr()
}

func parseInput(p *parser) ast.Stmt {
	t := p.next()
	if p.qb && p.kind() == lexer.HASH {
		return p.fileStmt(t, "INPUT #")
	}
	s := &ast.InputStmt{}
	s.Prompt, s.PromptSep = p.parsePrompt()
	s.Targets = append(s.Targets, p.parseTarget())
	for p.got(lexer.COMMA) {
		s.Targets = append(s.Targets, p.parseTarget())
	}
	s.S = p.span(t.Span.Start)
	return s
}

func parseLine(p *parser) ast.Stmt {
	t := p.next()
	if t.Kind == lexer.LINE {
		if p.qb && p.kind() != lexer.INPUT {
			return p.lineGraphics(t)
		}
		if p.kind() != lexer.INPUT {
			// Line graphics (P3): a call of the builtin Sub Line, the AST "Foo a, b" gets.
			name := &ast.Ident{Base: ast.Base{S: t.Span}, Name: t.Text}
			args := p.parseBareArgs()
			return &ast.CallStmt{Base: ast.Base{S: p.span(t.Span.Start)}, Name: name, Args: args}
		}
		p.next()
	}
	if p.qb && p.kind() == lexer.HASH {
		return p.fileStmt(t, "LINE INPUT #")
	}
	s := &ast.LineInputStmt{}
	s.Prompt, s.PromptSep = p.parsePrompt()
	s.Target = p.parseTarget()
	s.S = p.span(t.Span.Start)
	return s
}

// labelRef parses a label reference (name or line number); nil after an error.
func (p *parser) labelRef() *ast.Ident {
	t := p.cur()
	if t.Kind != lexer.IDENT && t.Kind != lexer.INT {
		p.errorAt(t.Span, "WB1010", "expected", "label", "found", describe(t))
		return nil
	}
	p.next()
	return &ast.Ident{Base: ast.Base{S: t.Span}, Name: t.Text}
}

func parseGoTo(p *parser) ast.Stmt {
	t := p.next()
	label := p.labelRef()
	if label == nil {
		p.skipToEOS()
		return p.bad(t)
	}
	return &ast.GoToStmt{Base: ast.Base{S: p.span(t.Span.Start)}, Label: label}
}

func parseRestore(p *parser) ast.Stmt {
	t := p.next()
	s := &ast.RestoreStmt{}
	if !p.isEOS() {
		s.Label = p.labelRef()
	}
	s.S = p.span(t.Span.Start)
	return s
}

func parseEnd(p *parser) ast.Stmt {
	t := p.next()
	if p.qb && isWord(p.cur(), "def") {
		return p.defEnd(t)
	}
	if f := p.endFeature(); f != "" {
		p.next()
		p.errorAt(t.Span, "WB4001", "feature", "End "+f)
		return p.bad(t)
	}
	s := &ast.EndStmt{}
	if !p.isEOS() {
		s.Code = p.parseExpr()
	}
	s.S = p.span(t.Span.Start)
	return s
}

func parseStop(p *parser) ast.Stmt {
	t := p.next()
	return &ast.StopStmt{Base: ast.Base{S: t.Span}}
}

func exitKind(k lexer.Kind) (ast.BlockKind, bool) {
	switch k {
	case lexer.FOR:
		return ast.BlockFor, true
	case lexer.DO:
		return ast.BlockDo, true
	case lexer.WHILE:
		return ast.BlockWhile, true
	case lexer.SUB:
		return ast.BlockSub, true
	case lexer.FUNCTION:
		return ast.BlockFunction, true
	case lexer.SELECT:
		return ast.BlockSelect, true
	case lexer.TRY:
		return ast.BlockTry, true
	}
	return 0, false
}

func parseExit(p *parser) ast.Stmt {
	t := p.next()
	if p.qb && isWord(p.cur(), "def") {
		return p.defEnd(t)
	}
	kind, ok := exitKind(p.kind())
	if !ok {
		p.errorAt(p.cur().Span, "WB1010", "expected", "For, Do, While, Sub, Function, Select or Try", "found", describe(p.cur()))
		p.skipToEOS()
		return p.bad(t)
	}
	p.next()
	s := &ast.ExitStmt{Base: ast.Base{S: p.span(t.Span.Start)}, Kind: kind}
	if !p.inside(kind) {
		p.errorAt(s.S, "WB1020", "kind", kind.Title())
	}
	return s
}

func parseContinue(p *parser) ast.Stmt {
	t := p.next()
	kind, ok := exitKind(p.kind())
	if !ok || (kind != ast.BlockFor && kind != ast.BlockDo && kind != ast.BlockWhile) {
		p.errorAt(p.cur().Span, "WB1010", "expected", "For, Do or While", "found", describe(p.cur()))
		p.skipToEOS()
		return p.bad(t)
	}
	p.next()
	s := &ast.ContinueStmt{Base: ast.Base{S: p.span(t.Span.Start)}, Kind: kind}
	if !p.inside(kind) {
		p.errorAt(s.S, "WB1021", "kind", kind.Title())
	}
	return s
}

func parseReturn(p *parser) ast.Stmt {
	if p.qb {
		return parseGoSubReturn(p)
	}
	t := p.next()
	s := &ast.ReturnStmt{}
	if !p.isEOS() {
		s.Value = p.parseExpr()
	}
	s.S = p.span(t.Span.Start)
	switch {
	case p.proc == nil:
		p.errorAt(s.S, "WB1024")
	case !p.proc.Function && s.Value != nil:
		p.errorAt(s.S, "WB1022")
	case p.proc.Function && s.Value == nil:
		p.errorAt(s.S, "WB1023")
	}
	return s
}

func parseData(p *parser) ast.Stmt {
	if p.qb {
		return parseRawData(p)
	}
	t := p.next()
	s := &ast.DataStmt{}
	for {
		start := p.cur()
		item := &ast.DataItem{}
		sign := ""
		if k := p.kind(); k == lexer.MINUS || k == lexer.PLUS {
			sign = p.next().Text
		}
		v := p.cur()
		switch {
		case v.Kind == lexer.INT || v.Kind == lexer.FLOAT:
			p.next()
			item.Text = sign + v.Text
		case v.Kind == lexer.STRING && sign == "":
			p.next()
			item.String = true
			item.Text = v.Text
		default:
			p.errorAt(v.Span, "WB1010", "expected", "number or string", "found", describe(v))
			p.skipToEOS()
			s.S = p.span(t.Span.Start)
			return s
		}
		item.S = p.span(start.Span.Start)
		s.Items = append(s.Items, item)
		if !p.got(lexer.COMMA) {
			break
		}
	}
	s.S = p.span(t.Span.Start)
	return s
}

func parseRead(p *parser) ast.Stmt {
	t := p.next()
	s := &ast.ReadStmt{}
	s.Targets = append(s.Targets, p.parseTarget())
	for p.got(lexer.COMMA) {
		s.Targets = append(s.Targets, p.parseTarget())
	}
	s.S = p.span(t.Span.Start)
	return s
}

func parseOption(p *parser) ast.Stmt {
	t := p.next()
	if p.qb && isWord(p.cur(), "base") {
		return p.parseOptionBase(t)
	}
	if p.seenCode || p.proc != nil {
		p.errorAt(t.Span, "WB1026")
	}
	nameTok := p.cur()
	if nameTok.Kind != lexer.IDENT {
		p.expect(lexer.IDENT, "option name")
		p.skipToEOS()
		return p.bad(t)
	}
	p.next()
	lower := strings.ToLower(nameTok.Text)
	if lower == "base" {
		p.errorAt(nameTok.Span, "WB4004", "feature", "Option Base")
		p.skipToEOS()
		return p.bad(t)
	}
	if lower != "explicit" && lower != "checked" {
		p.errorAt(nameTok.Span, "WB1025", "name", nameTok.Text)
		p.skipToEOS()
		return p.bad(t)
	}
	on := true
	switch {
	case p.kind() == lexer.ON:
		p.next()
	case p.kind() == lexer.IDENT && strings.EqualFold(p.cur().Text, "off"):
		p.next()
		on = false
	}
	return &ast.OptionStmt{Base: ast.Base{S: p.span(t.Span.Start)}, Name: lower, On: on}
}

// parseUnsupported reports GOSUB and every ON form in a file of the default
// dialect: they are QB-only forms (WB4004, P4b-21). ON ERROR and ON LOCAL
// ERROR name their own feature.
func parseUnsupported(p *parser) ast.Stmt {
	t := p.next()
	feature := t.Text
	switch t.Kind {
	case lexer.GOSUB:
		feature = "GoSub"
	case lexer.ON:
		feature = "On ... GoTo"
		w := p.cur()
		if isWord(w, "local") {
			w = p.peekTok(1)
		}
		if isWord(w, "error") {
			feature = "On Error"
		}
	}
	p.errorAt(t.Span, "WB4004", "feature", feature)
	p.skipToEOS()
	return p.bad(t)
}
