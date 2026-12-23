package parser

import (
	"strconv"
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/lexer"
	"aurago/internal/wasbas/source"
)

func init() {
	stmtParsers[lexer.CLASS] = parseContainer
	stmtParsers[lexer.INTERFACE] = parseContainer
	stmtParsers[lexer.ENUM] = parseContainer
	for _, k := range []lexer.Kind{lexer.PROPERTY, lexer.OPERATOR, lexer.INHERITS, lexer.IMPLEMENTS} {
		stmtParsers[k] = parseStrayMember
	}
}

// modWords maps the lower-case member modifier words (Part 0 section 4.2) to
// their spelling in messages; "shared" is the SHARED keyword.
var modWords = map[string]string{
	"public": "Public", "private": "Private", "protected": "Protected", "shared": "Shared",
	"overridable": "Overridable", "overrides": "Overrides", "mustoverride": "MustOverride",
	"readonly": "ReadOnly", "default": "Default", "mustinherit": "MustInherit", "notinheritable": "NotInheritable",
}

// declWords are the modifier words in front of Class, Interface and Enum.
var declWords = map[string]bool{"public": true, "private": true, "mustinherit": true, "notinheritable": true}

// Member list states: Inherits and Implements come before every member.
const (
	stateStart = iota
	stateInherits
	stateImplements
	stateMembers
)

// declHead holds the modifier words in front of a Class, Interface or Enum;
// start is the first word, or the keyword when there is none.
type declHead struct {
	start          source.Pos
	public         bool
	mustInherit    bool
	notInheritable bool
}

// memberList collects the members of a Class, Interface or TYPE. kind is the
// block name of the End line ("Class", "Interface", "Type") and title the
// WB1031 container text ("Class 'C'"). class takes the Inherits and Implements
// clauses, typ the TYPE fields; state tracks the clause order.
type memberList struct {
	kind    string
	title   string
	class   *ast.ClassDecl
	iface   *ast.InterfaceDecl
	typ     *ast.TypeDecl
	state   int
	members []ast.Stmt
}

func (ml *memberList) add(s ast.Stmt) { ml.members = append(ml.members, s) }

// parseContainer parses a Class, Interface or Enum without modifier words.
func parseContainer(p *parser) ast.Stmt {
	return p.containerDecl(declHead{start: p.cur().Span.Start})
}

// parseDeclMods parses "[Public|Private] [MustInherit|NotInheritable]" in front
// of Class, Interface or Enum. Like parseModifier it claims the statement only
// when the words are followed by one of these keywords. MustInherit and
// NotInheritable in front of an Interface or Enum are WB1031.
func (p *parser) parseDeclMods() (ast.Stmt, bool) {
	i := p.pos
	for p.toks[i].Kind == lexer.IDENT && p.toks[i].Suffix == 0 && declWords[strings.ToLower(p.toks[i].Text)] {
		i++
	}
	kw := p.toks[i]
	if i == p.pos || (kw.Kind != lexer.CLASS && kw.Kind != lexer.INTERFACE && kw.Kind != lexer.ENUM) {
		return nil, false
	}
	h := declHead{start: p.cur().Span.Start}
	for p.pos < i {
		w := p.next()
		switch word := strings.ToLower(w.Text); {
		case word == "public":
			h.public = true
		case word == "private":
			// the default
		case kw.Kind != lexer.CLASS:
			container := "an Interface"
			if kw.Kind == lexer.ENUM {
				container = "an Enum"
			}
			p.errorAt(w.Span, "WB1031", "member", modWords[word], "container", container)
		case word == "mustinherit":
			h.mustInherit = true
		default:
			h.notInheritable = true
		}
	}
	return p.containerDecl(h), true
}

// containerDecl parses a Class, Interface or Enum whose modifier words h holds;
// the current token is the keyword. It returns nil for a nested declaration.
func (p *parser) containerDecl(h declHead) ast.Stmt {
	switch p.kind() {
	case lexer.INTERFACE:
		return p.interfaceDecl(h)
	case lexer.ENUM:
		return p.enumDecl(h)
	}
	return p.classDecl(h)
}

// blockedDecl reports a Class, Interface or Enum inside a procedure, block or
// member list (WB1019 at its keyword t) and returns true; the caller parses the
// declaration and drops it.
func (p *parser) blockedDecl(t lexer.Token) bool {
	if p.moduleLevel() {
		return false
	}
	p.errorAt(t.Span, "WB1019", "kind", tokenWord(t))
	return true
}

// classDecl parses a Class from its keyword: the name, "(Of A, B)", then the
// member list up to End Class.
func (p *parser) classDecl(h declHead) ast.Stmt {
	t := p.next()
	nested := p.blockedDecl(t)
	d := &ast.ClassDecl{Public: h.public, MustInherit: h.mustInherit, NotInheritable: h.notInheritable, Name: p.declName("Class")}
	if p.ofAhead() {
		d.TypeParams = p.parseTypeParams()
	}
	p.endStmt()
	ml := &memberList{kind: "Class", title: declTitle("Class", d.Name), class: d}
	d.EndSpan = p.parseMembers(t, ml)
	d.Members = ml.members
	d.S = p.span(h.start)
	if nested {
		return nil
	}
	return d
}

// interfaceDecl parses an Interface from its keyword: abstract Sub, Function
// and Property headers up to End Interface.
func (p *parser) interfaceDecl(h declHead) ast.Stmt {
	t := p.next()
	nested := p.blockedDecl(t)
	d := &ast.InterfaceDecl{Public: h.public, Name: p.declName("Interface")}
	if p.ofAhead() {
		d.TypeParams = p.parseTypeParams()
	}
	p.endStmt()
	ml := &memberList{kind: "Interface", title: declTitle("Interface", d.Name), iface: d}
	d.EndSpan = p.parseMembers(t, ml)
	d.Members = ml.members
	d.S = p.span(h.start)
	if nested {
		return nil
	}
	return d
}

// enumDecl parses an Enum from its keyword: one "Name [= value]" per line up
// to End Enum; any other line is WB1031.
func (p *parser) enumDecl(h declHead) ast.Stmt {
	t := p.next()
	nested := p.blockedDecl(t)
	d := &ast.EnumDecl{Public: h.public, Name: p.declName("Enum")}
	p.endStmt()
	title := declTitle("Enum", d.Name)
	if !p.push("Enum", 0, t.Span) {
		return nil
	}
	for {
		for p.kind() == lexer.NEWLINE || p.kind() == lexer.COLON {
			p.next()
		}
		if p.kind() == lexer.EOF || p.closesOuter() {
			break
		}
		m := p.cur()
		if name := p.closer(); name != "" {
			p.strayCloser(name)
			continue
		}
		if m.Kind != lexer.IDENT {
			p.errorAt(m.Span, "WB1031", "member", tokenWord(m), "container", title)
			p.skipToEOS()
			continue
		}
		em := &ast.EnumMember{Name: p.ident()}
		if p.got(lexer.EQ) {
			em.Value = p.parseExpr()
		}
		em.S = p.span(m.Span.Start)
		d.Members = append(d.Members, em)
		p.endStmt()
	}
	d.EndSpan = p.endBlock(t, "Enum")
	p.pop()
	d.S = p.span(h.start)
	if nested {
		return nil
	}
	return d
}

// parseMembers parses the member lines of a Class, Interface or TYPE through
// its End line. It returns the span of that line; when the line is missing it
// reports WB1013 at the opener and returns an empty span. A member body ends at
// its own End, at the container's End or at the next member header
// (closesOuter).
func (p *parser) parseMembers(opener lexer.Token, ml *memberList) source.Span {
	container, proc := p.container, p.proc
	p.container, p.proc = ml.title, nil
	defer func() { p.container, p.proc = container, proc }()
	if !p.push(ml.kind, 0, opener.Span) {
		return source.Span{}
	}
	for {
		for p.kind() == lexer.NEWLINE || p.kind() == lexer.COLON {
			p.next()
		}
		if p.kind() == lexer.EOF || p.closesOuter() {
			break
		}
		start := p.pos
		p.member(ml)
		if p.pos == start || p.toks[p.pos-1].Kind != lexer.NEWLINE {
			p.endStmt()
		}
		if p.pos == start {
			p.next()
		}
	}
	end := p.endBlock(opener, ml.kind)
	p.pop()
	return end
}

// member parses one line of a member list and adds the member to ml. A line
// that is not a member of this container is reported and dropped.
func (p *parser) member(ml *memberList) {
	t := p.cur()
	if name := p.closer(); name != "" {
		p.strayCloser(name)
		return
	}
	switch t.Kind {
	case lexer.INHERITS, lexer.IMPLEMENTS:
		p.headerClause(ml)
		return
	case lexer.METACMD:
		p.parseStmt()
		return
	}
	ml.state = stateMembers
	if feature, modifier := p.unsupportedAt(); feature != "" && !modifier {
		p.errorAt(t.Span, "WB4001", "feature", feature)
		p.skipToEOS()
		return
	}
	mods := p.parseMods(ml)
	k := p.cur()
	iface := ml.kind == "Interface"
	switch {
	case ml.class != nil && isWord(k, "event") && p.peekKind(1) == lexer.IDENT:
		name, tr := p.eventHeader()
		ml.add(&ast.FieldDecl{Base: ast.Base{S: p.span(t.Span.Start)}, Mods: mods, Name: name, Type: tr})
	case k.Kind == lexer.SUB || k.Kind == lexer.FUNCTION:
		p.memberProc(ml, mods, t.Span.Start)
	case p.asyncAhead(0):
		d := p.asyncDecl(iface || mods.MustOverride)
		d.Mods = mods
		d.S.Start = t.Span.Start
		ml.add(d)
	case p.toolAhead():
		tool := p.next()
		p.toolTok = &tool
		p.memberProc(ml, mods, t.Span.Start)
	case k.Kind == lexer.DIM || k.Kind == lexer.IDENT:
		p.memberFields(ml, mods)
	case k.Kind == lexer.PROPERTY:
		d := p.parseProperty(mods, iface || mods.MustOverride)
		d.S.Start = t.Span.Start
		ml.add(d)
	case k.Kind == lexer.OPERATOR && !iface:
		d := p.parseOperator(mods)
		d.S.Start = t.Span.Start
		ml.add(d)
	case k.Kind == lexer.CONST && !iface:
		c := parseConst(p).(*ast.ConstStmt)
		c.Mods, c.S.Start = mods, t.Span.Start
		ml.add(c)
	default:
		p.errorAt(k.Span, "WB1031", "member", tokenWord(k), "container", ml.title)
		p.parseStmt()
	}
}

// headerClause parses "Inherits T" or "Implements I1, I2". Only a Class takes
// them, and only before its members, with Inherits at most once and before
// Implements. A misplaced clause is WB1031 and dropped.
func (p *parser) headerClause(ml *memberList) {
	t := p.next()
	inherits := t.Kind == lexer.INHERITS
	var misplaced string
	if ml.iface != nil && inherits && ml.state != stateMembers {
		for {
			if tr := p.typeRef(false); tr != nil {
				ml.iface.Inherits = append(ml.iface.Inherits, tr)
			}
			if !p.got(lexer.COMMA) {
				break
			}
		}
		ml.state = stateInherits
		return
	}
	switch {
	case ml.class == nil:
		misplaced = ml.title
	case ml.state == stateMembers:
		misplaced = ml.title + " after its members"
	case inherits && ml.state == stateInherits:
		misplaced = ml.title + " more than once"
	case inherits && ml.state == stateImplements:
		misplaced = ml.title + " after Implements"
	}
	var types []*ast.TypeRef
	for {
		if tr := p.typeRef(false); tr != nil {
			types = append(types, tr)
		}
		if inherits || !p.got(lexer.COMMA) {
			break
		}
	}
	switch {
	case misplaced != "":
		p.errorAt(t.Span, "WB1031", "member", tokenWord(t), "container", misplaced)
	case inherits:
		ml.state = stateInherits
		if len(types) > 0 {
			ml.class.Inherits = types[0]
		}
	default:
		ml.state = stateImplements
		ml.class.Implements = append(ml.class.Implements, types...)
	}
}

// parseMods parses the modifier words in front of a member. A word counts only
// when the next token can continue a member header (modAhead), so a field
// named Default stays a field. Section 4.1 modifiers are WB4001 and
// MustInherit/NotInheritable WB1031; both are skipped. In an Interface only
// ReadOnly in front of Property is allowed. Any other word there is WB1031 at
// the first such word, and the member is kept without it.
func (p *parser) parseMods(ml *memberList) ast.Mods {
	var m ast.Mods
	var kept []lexer.Token
	start := p.cur().Span.Start
	for p.modAhead() {
		t := p.next()
		word := strings.ToLower(t.Text)
		switch word {
		case "public":
			m.Access = ast.AccessPublic
		case "private":
			m.Access = ast.AccessPrivate
		case "protected":
			m.Access = ast.AccessProtected
		case "shared":
			m.Shared = true
		case "overridable":
			m.Overridable = true
		case "overrides":
			m.Overrides = true
		case "mustoverride":
			m.MustOverride = true
		case "readonly":
			m.ReadOnly = true
		case "default":
			m.Default = true
		case "mustinherit", "notinheritable":
			p.errorAt(t.Span, "WB1031", "member", modWords[word], "container", ml.title)
			continue
		default:
			p.errorAt(t.Span, "WB4001", "feature", unsupportedWords[word])
			continue
		}
		kept = append(kept, t)
	}
	if p.cur().Span.Start.Offset != start.Offset {
		m.Span = p.span(start)
	}
	if ml.kind == "Interface" {
		property := p.kind() == lexer.PROPERTY
		for _, t := range kept {
			if !property || !strings.EqualFold(t.Text, "readonly") {
				p.errorAt(t.Span, "WB1031", "member", modWords[strings.ToLower(t.Text)], "container", ml.title)
				break
			}
		}
		m = ast.Mods{ReadOnly: m.ReadOnly && property, Span: m.Span}
	}
	return m
}

// memberProc parses a Sub or Function member. Interface members and
// MustOverride methods are headers only; Sub New in an Interface is WB1031 and
// dropped.
func (p *parser) memberProc(ml *memberList, mods ast.Mods, start source.Pos) {
	iface := ml.kind == "Interface"
	if iface && p.kind() == lexer.SUB && p.peekKind(1) == lexer.NEW {
		p.errorAt(p.cur().Span, "WB1031", "member", "Sub New", "container", ml.title)
		p.procDecl(true)
		return
	}
	d := p.procDecl(iface || mods.MustOverride)
	d.Mods = mods
	d.S.Start = start
	ml.add(d)
}

// memberFields parses a field line.
//   - A Class takes "[Dim [Shared]] a[(dims)|()] [As T] [= x], b ..." with one
//     FieldDecl per name. A later As T is shared as in Dim, and "a()" gives a
//     copy of T with Rank.
//   - A TYPE takes the old "x[(n)] As T" form.
//   - An Interface takes no fields (WB1031).
func (p *parser) memberFields(ml *memberList, mods ast.Mods) {
	t := p.cur()
	if ml.kind == "Interface" || (ml.typ != nil && t.Kind == lexer.DIM) {
		p.errorAt(t.Span, "WB1031", "member", tokenWord(t), "container", ml.title)
		p.skipToEOS()
		return
	}
	if ml.typ != nil {
		if f := p.parseField(); f != nil {
			f.Mods = mods
			ml.typ.Fields = append(ml.typ.Fields, f)
		}
		return
	}
	if p.got(lexer.DIM) && p.got(lexer.SHARED) {
		mods.Shared = true
	}
	var vars []*ast.DimVar
	for {
		v := p.parseDimVar()
		if v == nil {
			break
		}
		vars = append(vars, v)
		if !p.got(lexer.COMMA) {
			break
		}
	}
	shareTypes(vars)
	for _, v := range vars {
		f := &ast.FieldDecl{Base: v.Base, Mods: mods, Name: v.Name, Dims: v.Dims, Type: v.Type, Init: v.Init}
		switch {
		case !v.Dynamic:
		case v.Type != nil && v.Type.Rank > 0:
			f.DynamicRank = v.Rank
		case v.Type != nil:
			typ := ast.Clone(v.Type).(*ast.TypeRef)
			typ.Rank = v.Rank
			f.Type = typ
		case v.Init == nil:
			p.errorAt(v.Name.S, "WB1010", "expected", "'As <type>'", "found", "'"+v.Name.Name+"()'")
		}
		ml.add(f)
	}
}

// parseProperty parses a property from the Property keyword (Part 0 section
// 4.2). A property is full when an accessor line follows (accessorAhead); it
// then runs to End Property. Abstract properties and auto-properties take one
// line.
func (p *parser) parseProperty(mods ast.Mods, abstract bool) *ast.PropertyDecl {
	t := p.next()
	d := &ast.PropertyDecl{Mods: mods, Abstract: abstract}
	if p.kind() == lexer.LINE {
		d.Name = p.lineName()
	} else {
		d.Name = p.declName("Property")
	}
	if p.got(lexer.LPAREN) {
		d.Params = p.parseParams()
	}
	if p.got(lexer.AS) {
		d.Type = p.parseTypeRef()
	}
	if !abstract && p.got(lexer.EQ) {
		d.Init = p.parseExpr()
	}
	p.endStmt()
	if abstract || !p.accessorAhead() || !p.push("Property", 0, t.Span) {
		d.S = p.span(t.Span.Start)
		return d
	}
	for {
		for p.kind() == lexer.NEWLINE || p.kind() == lexer.COLON {
			p.next()
		}
		if p.kind() == lexer.EOF || p.closesOuter() || p.memberAhead() {
			break
		}
		w := p.cur()
		name := accessorWord(w)
		if name == "" || !p.accessorAt(p.pos) {
			p.errorAt(w.Span, "WB1010", "expected", "'Get' or 'Set'", "found", describe(w))
			p.skipToEOS()
			continue
		}
		a := p.parseAccessor(name)
		switch {
		case (name == "Get" && d.Get != nil) || (name == "Set" && d.Set != nil):
			p.errorAt(w.Span, "WB1031", "member", name, "container", declTitle("Property", d.Name)+" more than once")
		case name == "Get":
			d.Get = a
		default:
			d.Set = a
		}
	}
	d.EndSpan = p.endBlock(t, "Property")
	p.pop()
	d.S = p.span(t.Span.Start)
	return d
}

// accessorAhead reports whether the next non-blank line starts with an
// accessor (accessorAt).
func (p *parser) accessorAhead() bool {
	i := p.pos
	for p.toks[i].Kind == lexer.NEWLINE || p.toks[i].Kind == lexer.COLON {
		i++
	}
	return p.accessorAt(i)
}

// accessorAt reports whether toks[i] is the word Get or Set followed by the end
// of the line, ':' or '('.
func (p *parser) accessorAt(i int) bool {
	if accessorWord(p.toks[i]) == "" || i+1 >= len(p.toks) {
		return false
	}
	switch p.toks[i+1].Kind {
	case lexer.NEWLINE, lexer.COLON, lexer.EOF, lexer.LPAREN:
		return true
	}
	return false
}

// parseAccessor parses "Get ... End Get" or "Set(value As T) ... End Set". The
// body is parsed like a procedure body, so Return in a Get needs a value and
// in a Set has none.
func (p *parser) parseAccessor(name string) *ast.Accessor {
	t := p.next()
	a := &ast.Accessor{}
	if name == "Set" {
		if _, ok := p.expect(lexer.LPAREN, "'('"); ok {
			params := p.parseParams()
			if len(params) == 1 {
				a.Param = params[0]
			} else {
				p.errorAt(t.Span, "WB1010", "expected", "one parameter", "found", strconv.Itoa(len(params))+" parameters")
			}
		}
	}
	p.endStmt()
	save := p.proc
	p.proc = &ast.ProcDecl{Function: name == "Get"}
	if p.push(name, 0, t.Span) {
		a.Body = p.parseBlock()
		a.EndSpan = p.endBlock(t, name)
		p.pop()
	}
	p.proc = save
	a.S = p.span(t.Span.Start)
	return a
}

// parseOperator parses "Operator <op>(params) As T ... End Operator" into a
// ProcDecl with Function set, and with Operator and Name holding the
// canonical symbol (Part 0 section 4.5).
func (p *parser) parseOperator(mods ast.Mods) *ast.ProcDecl {
	t := p.next()
	d := &ast.ProcDecl{Function: true, Mods: mods}
	op := p.cur()
	if sym := operatorSymbol(op); sym != "" {
		p.next()
		d.Operator = sym
		d.Name = &ast.Ident{Base: ast.Base{S: op.Span}, Name: sym}
	} else {
		p.errorAt(op.Span, "WB1010", "expected", "operator", "found", describe(op))
	}
	if _, ok := p.expect(lexer.LPAREN, "'('"); ok {
		d.Params = p.parseParams()
	}
	if p.got(lexer.AS) {
		d.Result = p.parseTypeRef()
	}
	d.HeaderSpan = p.span(t.Span.Start)
	p.endStmt()
	p.procBody(d, t, "Operator", 0)
	return d
}

// operatorSymbol returns the canonical spelling of a declarable operator
// token, or "".
func operatorSymbol(t lexer.Token) string {
	switch t.Kind {
	case lexer.PLUS, lexer.MINUS, lexer.STAR, lexer.SLASH, lexer.BACKSLASH, lexer.CARET, lexer.AMP,
		lexer.EQ, lexer.NE, lexer.LT, lexer.GT, lexer.LE, lexer.GE:
		return t.Kind.String()
	case lexer.MOD, lexer.AND, lexer.OR, lexer.XOR, lexer.NOT:
		s, _ := lexer.CanonicalSpelling(t.Kind)
		return s
	}
	return ""
}

// parseStrayMember reports Property, Operator, Inherits or Implements outside
// a Class or TYPE (WB1031). A Property or Operator is parsed with its body and
// dropped; otherwise the rest of the statement is skipped.
func parseStrayMember(p *parser) ast.Stmt {
	t := p.cur()
	p.errorAt(t.Span, "WB1031", "member", tokenWord(t), "container", p.where())
	switch t.Kind {
	case lexer.PROPERTY:
		p.parseProperty(ast.Mods{}, false)
	case lexer.OPERATOR:
		p.parseOperator(ast.Mods{})
	default:
		p.next()
		p.skipToEOS()
	}
	return p.bad(t)
}

// endBlock consumes "End <name>" and returns its span; otherwise it reports
// WB1013 at the opener and returns an empty span. Call it while the block is
// still open, so that End Get and End Set are recognised.
func (p *parser) endBlock(opener lexer.Token, name string) source.Span {
	if p.closer() != name {
		p.missing(opener, name)
		return source.Span{}
	}
	end := p.next()
	p.next()
	return p.span(end.Span.Start)
}

// where is the WB1031 container text outside a member list.
func (p *parser) where() string {
	switch {
	case p.proc != nil:
		return "a procedure"
	case len(p.open) > 0:
		return "a block"
	}
	return "a module"
}

// memberAhead reports whether the current token starts a procedure header (Sub
// or Function). Inside a member list it also accepts a member header:
// Property, Operator, or modifier words followed by one of the four.
func (p *parser) memberAhead() bool {
	i := p.pos
	if p.container != "" {
		for isModWord(p.toks[i]) {
			i++
		}
	}
	switch p.toks[i].Kind {
	case lexer.SUB, lexer.FUNCTION:
		return true
	case lexer.PROPERTY, lexer.OPERATOR:
		return p.container != ""
	}
	return false
}

// modAhead reports whether the current token is a modifier word followed by a
// token that can continue a member header.
func (p *parser) modAhead() bool {
	if !isModWord(p.cur()) {
		return false
	}
	switch p.peekKind(1) {
	case lexer.SHARED, lexer.IDENT, lexer.DIM, lexer.CONST, lexer.SUB, lexer.FUNCTION,
		lexer.PROPERTY, lexer.OPERATOR, lexer.CLASS, lexer.INTERFACE, lexer.ENUM, lexer.TYPE:
		return true
	}
	return false
}

// isModWord reports a member modifier word: Shared, a modWords entry or a
// section 4.1 modifier written without a type suffix.
func isModWord(t lexer.Token) bool {
	if t.Kind == lexer.SHARED {
		return true
	}
	if t.Kind != lexer.IDENT || t.Suffix != 0 {
		return false
	}
	word := strings.ToLower(t.Text)
	return modWords[word] != "" || unsupportedMods[word]
}

// isOpen reports whether a block with the given name is open.
func (p *parser) isOpen(name string) bool {
	for _, b := range p.open {
		if b.name == name {
			return true
		}
	}
	return false
}

// isWord reports whether t is the contextual word w (case-insensitive, no type
// suffix).
func isWord(t lexer.Token, w string) bool {
	return t.Kind == lexer.IDENT && t.Suffix == 0 && strings.EqualFold(t.Text, w)
}

// accessorWord returns "Get" or "Set" when t is that word, else "".
func accessorWord(t lexer.Token) string {
	switch {
	case isWord(t, "get"):
		return "Get"
	case isWord(t, "set"):
		return "Set"
	}
	return ""
}

// tokenWord is the spelling of t in messages: the canonical keyword spelling,
// or the text as written.
func tokenWord(t lexer.Token) string {
	if s, ok := lexer.CanonicalSpelling(t.Kind); ok {
		return s
	}
	return t.Text
}

// declTitle is the WB1031 container text of a declaration, for example
// "Class 'C'"; kind alone when the name is missing.
func declTitle(kind string, name *ast.Ident) string {
	if name == nil {
		return kind
	}
	return kind + " '" + name.Name + "'"
}

// declName reads the name after a declaration keyword; nil after WB1010.
func (p *parser) declName(kind string) *ast.Ident {
	if p.kind() == lexer.IDENT {
		return p.ident()
	}
	p.expect(lexer.IDENT, kind+" name")
	return nil
}
