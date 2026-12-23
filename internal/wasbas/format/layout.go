package format

import (
	"strings"

	"aurago/internal/wasbas/builtins"
	"aurago/internal/wasbas/lexer"
)

// indentUnit is one indentation level (rule 3).
const indentUnit = "    "

// Block kinds on the nesting stack. For, Do, While, Sub, Function, Type, Class,
// Interface, Enum, Property, Operator, Try and multi-line lambdas each close
// with one closer, so they share bBlock. Get and Set accessors use bAccessor,
// because End Get and End Set close only an accessor.
const (
	bIf = iota + 1
	bSelect
	bCase
	bBlock
	bAccessor
)

// modWords are the modifier words that may stand in front of a declaration
// keyword (contract C7). Shared is a keyword and is checked by kind.
var modWords = map[string]bool{
	"public": true, "private": true, "protected": true, "overridable": true, "overrides": true,
	"mustoverride": true, "mustinherit": true, "notinheritable": true, "readonly": true, "default": true,
	"async": true, "iterator": true,
	"friend": true, "shadows": true, "overloads": true, "writeonly": true, "notoverridable": true,
}

// edit replaces bytes [start, end) of one line with text (a canonical spelling).
type edit struct {
	start, end int
	text       string
}

// line is one physical line of the LF-normalized input.
type line struct {
	text  string
	first int    // index into toks of the first token that starts on this line, or -1
	edits []edit // canonical spellings, in order
}

// logical describes one logical line (the tokens between two NEWLINE tokens).
type logical struct {
	level int // indentation level of its first statement
	label int // number of label tokens at its start (0, 1 or 2)
	after int // nesting depth after the line
}

// layout applies rules 1-5 to norm (LF line ends, no syntax errors). toks are its
// tokens; declared holds the lower-case names the file declares, and m the marks
// of its parse.
func layout(norm string, toks []lexer.Token, declared map[string]bool, m marks) string {
	if norm == "" {
		return ""
	}
	texts := strings.Split(norm, "\n")
	lines := make([]line, len(texts))
	starts := make([]bool, len(texts)) // the line begins a logical line
	for i, t := range texts {
		lines[i] = line{text: t, first: -1}
	}
	starts[0] = true
	for i, t := range toks {
		ln := t.Span.Start.Line - 1
		if ln < 0 || ln >= len(lines) || t.Kind == lexer.EOF {
			continue
		}
		if t.Kind == lexer.NEWLINE {
			if t.Text != "" && ln+1 < len(lines) {
				starts[ln+1] = true
			}
			continue
		}
		l := &lines[ln]
		if l.first < 0 {
			l.first = i
		}
		prev := lexer.EOF
		if i > 0 {
			prev = toks[i-1].Kind
		}
		start, end := byteIndex(l.text, t.Span.Start.Col), byteIndex(l.text, t.Span.End.Col)
		if s := spelling(t, l.text[start:end], prev, declared); s != "" {
			l.edits = append(l.edits, edit{start: start, end: end, text: s})
		}
	}
	infos := structure(toks, m)
	out := make([]string, 0, len(lines))
	cur := 0
	for i := range lines {
		l := &lines[i]
		out = append(out, l.format(starts[i], infos, cur, toks))
		for j := l.first; j >= 0 && j < len(toks) && toks[j].Span.Start.Line-1 == i; j++ {
			if info, ok := infos[j]; ok {
				cur = info.after
			}
		}
	}
	for len(out) > 0 && out[len(out)-1] == "" {
		out = out[:len(out)-1]
	}
	if len(out) == 0 {
		return ""
	}
	return strings.Join(out, "\n") + "\n"
}

// format returns the output text of l. start reports whether l begins a logical
// line; cur is the nesting depth before l, used for comment-only lines.
func (l *line) format(start bool, infos map[int]logical, cur int, toks []lexer.Token) string {
	text := strings.TrimRight(l.render(0), " \t")
	if !start {
		return text // continuation lines keep their leading whitespace
	}
	content := strings.TrimLeft(text, " \t")
	if content == "" {
		return ""
	}
	info, ok := infos[l.first]
	if !ok {
		return strings.Repeat(indentUnit, cur) + content // full-line comment
	}
	if info.label > 0 {
		labelStart := byteIndex(l.text, toks[l.first].Span.Start.Col)
		if strings.TrimLeft(l.text[:labelStart], " \t") == "" {
			labelEnd := byteIndex(l.text, toks[l.first+info.label-1].Span.End.Col)
			label := l.text[labelStart:labelEnd]
			rest := strings.TrimLeft(strings.TrimRight(l.render(labelEnd), " \t"), " \t")
			switch {
			case rest == "":
				return label
			case rest[0] == ':':
				return label + rest
			default:
				return label + " " + rest
			}
		}
	}
	return strings.Repeat(indentUnit, info.level) + content
}

// render returns l.text[from:] with the edits that start at or after from applied.
func (l *line) render(from int) string {
	var b strings.Builder
	pos := from
	for _, e := range l.edits {
		if e.start < from {
			continue
		}
		b.WriteString(l.text[pos:e.start])
		b.WriteString(e.text)
		pos = e.end
	}
	b.WriteString(l.text[pos:])
	return b.String()
}

// byteIndex converts a 1-based UTF-16 column of text to a byte index. Like
// source.Pos, it counts invalid bytes as one unit each.
func byteIndex(text string, col int) int {
	units := 0
	for i, r := range text {
		if units >= col-1 {
			return i
		}
		if r >= 0x10000 {
			units += 2
		} else {
			units++
		}
	}
	return len(text)
}

// spelling returns the canonical text of token t, written as src, or "" to keep
// src (rule 4). Keywords take lexer.CanonicalSpelling, builtin names the registry
// spelling of the name or alias. Identifiers after '.' and names the file declares
// are user identifiers and stay as written, and so does "?" (PRINT).
func spelling(t lexer.Token, src string, prev lexer.Kind, declared map[string]bool) string {
	if t.Kind.IsKeyword() {
		if c, ok := lexer.CanonicalSpelling(t.Kind); ok && c != src && strings.EqualFold(c, src) {
			return c
		}
		return ""
	}
	if t.Kind != lexer.IDENT || prev == lexer.DOT || declared[strings.ToLower(t.Text)] {
		return ""
	}
	b := builtins.LookupIn(src, false) // QB-only names (Erl) have no modern spelling
	if b == nil {
		return ""
	}
	if b.Name != src && strings.EqualFold(b.Name, src) {
		return b.Name
	}
	for _, a := range b.Aliases {
		if a != src && strings.EqualFold(a, src) {
			return a
		}
	}
	return ""
}

// structure walks the logical lines of toks. It returns, keyed by the index of
// each logical line's first token, the line's level, label length and the depth
// after it. m holds the marks of the parse.
func structure(toks []lexer.Token, m marks) map[int]logical {
	infos := map[int]logical{}
	n := nesting{m: m}
	first := -1
	for i, t := range toks {
		if t.Kind == lexer.NEWLINE || t.Kind == lexer.EOF {
			if first >= 0 {
				group := toks[first:i]
				level := n.line(group)
				infos[first] = logical{level: level, label: labelLen(group), after: len(n.stack)}
				first = -1
			}
			continue
		}
		if first < 0 {
			first = i
		}
	}
	return infos
}

// nesting tracks the open blocks while the logical lines are walked; m holds
// the marks of the parse.
type nesting struct {
	stack []int
	m     marks
}

func (n *nesting) push(k int) { n.stack = append(n.stack, k) }

func (n *nesting) pop() {
	if len(n.stack) > 0 {
		n.stack = n.stack[:len(n.stack)-1]
	}
}

func (n *nesting) top() int {
	if len(n.stack) == 0 {
		return 0
	}
	return n.stack[len(n.stack)-1]
}

// line processes one logical line (tokens without NEWLINE and EOF) and returns
// the level of its first statement.
//   - Statements start at the line start and after ':'. Modifier words in front
//     of a declaration keyword are skipped (skipMods).
//   - A single-line If ends the scan, because P1 forbids block openers and
//     closers inside it, except a block If whose Then ends the line.
//   - Sub, Function and Property headers without a body (m.flat) open no level;
//     Get and Set accessors (m.opens) open one.
//   - Inside a statement only the Sub or Function keyword of a multi-line
//     lambda (m.opens) opens a level. Its End Sub or End Function starts a later
//     line and closes it.
func (n *nesting) line(ts []lexer.Token) int {
	level := -1
	set := func(l int) {
		if level < 0 {
			level = max(l, 0)
		}
	}
	start := true
	for i := labelLen(ts); i < len(ts); i++ {
		if ts[i].Kind == lexer.COLON {
			start = true
			continue
		}
		if !start {
			if n.m.opens[ts[i].Span.Start.Offset] {
				n.push(bBlock)
			}
			continue
		}
		start = false
		at := ts[i].Span.Start.Offset
		i = skipMods(ts, i)
		switch ts[i].Kind {
		case lexer.IF:
			set(len(n.stack))
			if ts[len(ts)-1].Kind == lexer.THEN {
				n.push(bIf)
			}
			return level
		case lexer.ELSEIF:
			set(len(n.stack) - 1)
			return level
		case lexer.ELSE, lexer.CATCH, lexer.FINALLY:
			set(len(n.stack) - 1)
		case lexer.SELECT:
			set(len(n.stack))
			n.push(bSelect)
		case lexer.CASE:
			if n.top() == bCase {
				n.pop()
			}
			set(len(n.stack))
			n.push(bCase)
		case lexer.SUB, lexer.FUNCTION, lexer.PROPERTY:
			set(len(n.stack))
			if !n.m.flat[at] {
				n.push(bBlock)
			}
		case lexer.FOR, lexer.DO, lexer.WHILE, lexer.TYPE, lexer.CLASS, lexer.INTERFACE, lexer.ENUM, lexer.OPERATOR, lexer.TRY:
			set(len(n.stack))
			n.push(bBlock)
		case lexer.NEXT, lexer.LOOP, lexer.WEND:
			n.pop()
			set(len(n.stack))
		case lexer.END:
			if i+1 < len(ts) && n.closeEnd(ts[i+1]) {
				i++
			}
			set(len(n.stack))
		case lexer.IDENT:
			set(len(n.stack))
			if (strings.EqualFold(ts[i].Text, "with") || strings.EqualFold(ts[i].Text, "using") || strings.EqualFold(ts[i].Text, "namespace")) && i+1 < len(ts) && ts[i+1].Kind != lexer.EQ {
				n.push(bBlock)
			} else if n.m.opens[at] {
				n.push(bAccessor)
			}
		default:
			set(len(n.stack))
		}
	}
	set(len(n.stack))
	return level
}

// closeEnd pops the block that "End <next>" closes and reports whether next
// belongs to the closer. End Get and End Set close only an accessor.
func (n *nesting) closeEnd(next lexer.Token) bool {
	switch {
	case next.Kind == lexer.IDENT && (strings.EqualFold(next.Text, "with") || strings.EqualFold(next.Text, "using") || strings.EqualFold(next.Text, "namespace")):
	case isAccessorWord(next):
		if n.top() != bAccessor {
			return false
		}
	case closedByEnd(next.Kind):
		if next.Kind == lexer.SELECT && n.top() == bCase {
			n.pop()
		}
	default:
		return false
	}
	n.pop()
	return true
}

// closedByEnd reports the block keywords that follow End in a closer.
func closedByEnd(k lexer.Kind) bool {
	switch k {
	case lexer.IF, lexer.WHILE, lexer.SELECT, lexer.SUB, lexer.FUNCTION, lexer.TYPE,
		lexer.CLASS, lexer.INTERFACE, lexer.ENUM, lexer.PROPERTY, lexer.OPERATOR, lexer.TRY:
		return true
	}
	return false
}

// skipMods returns the index of the declaration keyword when ts[i] starts a run
// of modifier words that ends in Sub, Function, Property, Operator, Class,
// Interface, Enum, Type, Const or Dim; otherwise it returns i.
func skipMods(ts []lexer.Token, i int) int {
	if i+1 < len(ts) && ts[i].Kind == lexer.IDENT && ts[i].Suffix == 0 &&
		strings.EqualFold(ts[i].Text, "parallel") && ts[i+1].Kind == lexer.FOR {
		return i + 1
	}
	j := i
	for j < len(ts) && isModWord(ts[j]) {
		j++
	}
	if j+1 < len(ts) && ts[j].Kind == lexer.IDENT && ts[j].Suffix == 0 && strings.EqualFold(ts[j].Text, "tool") &&
		(ts[j+1].Kind == lexer.SUB || ts[j+1].Kind == lexer.FUNCTION) {
		j++
	}
	if j == i || j == len(ts) {
		return i
	}
	switch ts[j].Kind {
	case lexer.SUB, lexer.FUNCTION, lexer.PROPERTY, lexer.OPERATOR, lexer.CLASS,
		lexer.INTERFACE, lexer.ENUM, lexer.TYPE, lexer.CONST, lexer.DIM:
		return j
	}
	return i
}

// isModWord reports Shared or a modifier word written without a type suffix.
func isModWord(t lexer.Token) bool {
	if t.Kind == lexer.SHARED {
		return true
	}
	return t.Kind == lexer.IDENT && t.Suffix == 0 && modWords[strings.ToLower(t.Text)]
}

// isAccessorWord reports the word Get or Set written without a type suffix.
func isAccessorWord(t lexer.Token) bool {
	if t.Kind != lexer.IDENT || t.Suffix != 0 {
		return false
	}
	w := strings.ToLower(t.Text)
	return w == "get" || w == "set"
}

// labelLen is the number of label tokens that start a logical line (the parser's
// rules): 1 for a line number, 2 for "Name:" alone on its line, else 0.
func labelLen(ts []lexer.Token) int {
	switch {
	case len(ts) > 0 && ts[0].Kind == lexer.INT:
		return 1
	case len(ts) == 2 && ts[0].Kind == lexer.IDENT && ts[0].Suffix == 0 && ts[1].Kind == lexer.COLON:
		return 2
	}
	return 0
}
