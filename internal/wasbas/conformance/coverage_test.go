package conformance

import (
	"strings"
	"testing"

	"aurago/internal/wasbas/builtins"
)

// token is one unit of the coarse BASIC scanner used by the coverage gates.
type token struct {
	kind byte   // 'i' identifier or keyword (lower case), 'n' number, 's' string, 'p' punctuation, 'l' newline
	text string // "" for strings
}

// twoCharOps lists the two-character operators the scanner keeps together.
const twoCharOps = "|<=|>=|<>|+=|-=|*=|/=|\x5c=|^=|&=|"

func isIdentStart(c byte) bool {
	return c == '_' || (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c >= 0x80
}

func isIdentChar(c byte) bool {
	return isIdentStart(c) || isDigit(c)
}

func isDigit(c byte) bool {
	return c >= '0' && c <= '9'
}

// scan splits BASIC source into coarse tokens. Comments are dropped, a string
// literal is one 's' token, a block comment is one 'p' token, REM is one
// "rem" token (the rest of its line is dropped), a lone '_' is the
// continuation token, and a '$' after an identifier is dropped.
func scan(src string) []token {
	toks := []token{{'l', "\n"}}
	i := 0
	for i < len(src) {
		c := src[i]
		switch {
		case c == '\n':
			toks = append(toks, token{'l', "\n"})
			i++
		case c == ' ' || c == '\t' || c == '\r':
			i++
		case c == '\'':
			for i < len(src) && src[i] != '\n' {
				i++
			}
		case c == '/' && i+1 < len(src) && src[i+1] == '\'':
			end := strings.Index(src[i+2:], "'/")
			if end < 0 {
				i = len(src)
			} else {
				i += 2 + end + 2
			}
			toks = append(toks, token{'p', "/''/"})
		case c == '"':
			j := i + 1
			for j < len(src) && src[j] != '\n' {
				if src[j] == '"' {
					if j+1 < len(src) && src[j+1] == '"' {
						j += 2
						continue
					}
					break
				}
				j++
			}
			i = j + 1
			toks = append(toks, token{'s', ""})
		case c == '_' && (i+1 >= len(src) || !isIdentChar(src[i+1])):
			toks = append(toks, token{'p', "_"})
			i++
		case isIdentStart(c):
			j := i
			for j < len(src) && isIdentChar(src[j]) {
				j++
			}
			word := strings.ToLower(src[i:j])
			if j < len(src) && src[j] == '$' {
				j++
			}
			i = j
			toks = append(toks, token{'i', word})
			if word == "rem" {
				for i < len(src) && src[i] != '\n' {
					i++
				}
			}
		case isDigit(c) || (c == '.' && i+1 < len(src) && isDigit(src[i+1])):
			j := i + 1
			for j < len(src) {
				d := src[j]
				expSign := (d == '-' || d == '+') && strings.IndexByte("eEdD", src[j-1]) >= 0
				if !isIdentChar(d) && d != '.' && !expSign {
					break
				}
				j++
			}
			toks = append(toks, token{'n', src[i:j]})
			i = j
		case c == '&' && i+2 < len(src) && strings.IndexByte("hHoObB", src[i+1]) >= 0 && isIdentChar(src[i+2]):
			j := i + 2
			for j < len(src) && isIdentChar(src[j]) {
				j++
			}
			toks = append(toks, token{'n', src[i:j]})
			i = j
		default:
			if i+1 < len(src) && strings.Contains(twoCharOps, "|"+src[i:i+2]+"|") {
				toks = append(toks, token{'p', src[i : i+2]})
				i += 2
			} else {
				toks = append(toks, token{'p', src[i : i+1]})
				i++
			}
		}
	}
	return append(toks, token{'l', "\n"})
}

// match reports whether pat occurs as a run of consecutive tokens in toks.
// Pattern elements: "<id>" any identifier or keyword, "<num>" any number,
// "\n" a newline, "<any>" any token except a newline, "<...>" any run of
// tokens without a newline (possibly empty); anything else matches a
// non-string token with exactly that text.
func match(toks []token, pat []string) bool {
	for i := range toks {
		if matchAt(toks, i, pat) {
			return true
		}
	}
	return false
}

func matchAt(toks []token, i int, pat []string) bool {
	if len(pat) == 0 {
		return true
	}
	if pat[0] == "<...>" {
		for j := i; j <= len(toks); j++ {
			if matchAt(toks, j, pat[1:]) {
				return true
			}
			if j < len(toks) && toks[j].kind == 'l' {
				return false
			}
		}
		return false
	}
	if i >= len(toks) {
		return false
	}
	tk := toks[i]
	var ok bool
	switch pat[0] {
	case "<id>":
		ok = tk.kind == 'i'
	case "<num>":
		ok = tk.kind == 'n'
	case "<any>":
		ok = tk.kind != 'l'
	case "\n":
		ok = tk.kind == 'l'
	default:
		ok = tk.kind != 's' && tk.text == pat[0]
	}
	return ok && matchAt(toks, i+1, pat[1:])
}

func wordsAt(toks []token, i int, words []string) bool {
	for k, w := range words {
		if i+k >= len(toks) || toks[i+k].kind == 's' || toks[i+k].text != w {
			return false
		}
	}
	return true
}

// statementStart reports whether toks[i] begins a statement: after a newline,
// ':', Then, Else, or a numeric line label at the start of a line.
func statementStart(toks []token, i int) bool {
	if i == 0 {
		return true
	}
	p := toks[i-1]
	switch {
	case p.kind == 'l', p.kind == 'p' && p.text == ":", p.kind == 'i' && (p.text == "then" || p.text == "else"):
		return true
	case p.kind == 'n':
		return i >= 2 && toks[i-2].kind == 'l'
	}
	return false
}

func endsBlock(next token) bool {
	if next.kind != 'i' {
		return false
	}
	switch next.text {
	case "if", "sub", "function", "select", "type":
		return true
	}
	return false
}

// builtinUsed reports whether any program uses b (by name or alias):
// functions followed by "(" (or anywhere if they have a zero-parameter
// overload), constants anywhere, Subs and special forms at statement start
// (End not followed by If/Sub/Function/Select/Type).
func builtinUsed(b *builtins.Builtin, progs [][]token) bool {
	zeroArg := false
	for _, ov := range b.Overloads {
		if len(ov.Params) == 0 {
			zeroArg = true
		}
	}
	for _, name := range append([]string{b.Name}, b.Aliases...) {
		words := strings.Fields(strings.ToLower(strings.TrimSuffix(name, "$")))
		if len(words) == 0 {
			continue
		}
		for _, toks := range progs {
			for i := range toks {
				if !wordsAt(toks, i, words) {
					continue
				}
				next := token{kind: 'l', text: "\n"}
				if i+len(words) < len(toks) {
					next = toks[i+len(words)]
				}
				switch b.Kind {
				case builtins.FuncKind:
					if zeroArg || next.text == "(" {
						return true
					}
				case builtins.ConstKind:
					return true
				default:
					if statementStart(toks, i) && !(strings.EqualFold(b.Name, "End") && endsBlock(next)) {
						return true
					}
				}
			}
		}
	}
	return false
}

// statementKinds are the P1 statement kinds and syntax forms (Part 0
// section 2) that at least one conformance program must contain.
var statementKinds = []struct {
	name string
	pats [][]string
}{
	{"Dim with As", [][]string{{"dim", "<id>", "as"}}},
	{"Dim with an inferred type", [][]string{{"dim", "<id>", "="}}},
	{"Dim of several names", [][]string{{"dim", "<id>", ",", "<id>", "as"}}},
	{"Dim of a fixed array", [][]string{{"dim", "<id>", "(", "<num>"}}},
	{"Dim of a dynamic array", [][]string{{"dim", "<id>", "(", ")"}}},
	{"Dim of a rank-2 dynamic array", [][]string{{"dim", "<id>", "(", ",", ")"}}},
	{"Dim Shared", [][]string{{"dim", "shared"}}},
	{"Const", [][]string{{"const", "<id>", "="}}},
	{"Const with As", [][]string{{"const", "<id>", "as"}}},
	{"Static", [][]string{{"static"}}},
	{"Option Explicit Off", [][]string{{"option", "explicit", "off"}}},
	{"Option Checked On", [][]string{{"option", "checked", "on"}}},
	{"Option Checked Off", [][]string{{"option", "checked", "off"}}},
	{"ReDim", [][]string{{"redim", "<id>"}}},
	{"ReDim Preserve", [][]string{{"redim", "preserve"}}},
	{"ReDim with To", [][]string{{"redim", "<...>", "to"}}},
	{"Erase", [][]string{{"erase"}}},
	{"Type ... End Type", [][]string{{"end", "type"}}},
	{"field access", [][]string{{"<id>", ".", "<id>"}}},
	{"nested field access", [][]string{{"<id>", ".", "<id>", ".", "<id>"}}},
	{"array field element", [][]string{{"<id>", ".", "<id>", "("}}},
	{"Sub", [][]string{{"\n", "sub", "<id>"}}},
	{"Function", [][]string{{"\n", "function", "<id>"}}},
	{"ByRef", [][]string{{"byref"}}},
	{"ByVal", [][]string{{"byval"}}},
	{"Optional", [][]string{{"optional"}}},
	{"Exit Sub", [][]string{{"exit", "sub"}}},
	{"Exit Function", [][]string{{"exit", "function"}}},
	{"Exit For", [][]string{{"exit", "for"}}},
	{"Exit Do", [][]string{{"exit", "do"}}},
	{"Exit While", [][]string{{"exit", "while"}}},
	{"Exit Select", [][]string{{"exit", "select"}}},
	{"Continue For", [][]string{{"continue", "for"}}},
	{"Continue Do", [][]string{{"continue", "do"}}},
	{"Continue While", [][]string{{"continue", "while"}}},
	{"Return with a value", [][]string{{"return", "<any>"}}},
	{"Return without a value", [][]string{{"return", "\n"}}},
	{"Call", [][]string{{"call", "<id>", "("}}},
	{"Let", [][]string{{"let"}}},
	{"block If", [][]string{{"then", "\n"}}},
	{"ElseIf", [][]string{{"elseif"}}},
	{"block Else", [][]string{{"\n", "else", "\n"}}},
	{"single-line If", [][]string{{"then", "<any>"}}},
	{"single-line If with Else", [][]string{{"then", "<any>", "<...>", "else", "<any>"}}},
	{"Select Case", [][]string{{"select", "case"}}},
	{"Case list", [][]string{{"case", "<...>", ","}}},
	{"Case To", [][]string{{"case", "<...>", "to"}}},
	{"Case Is", [][]string{{"case", "is"}}},
	{"Case Else", [][]string{{"case", "else"}}},
	{"For ... Next", [][]string{{"next"}}},
	{"For with Step", [][]string{{"step"}}},
	{"Next with a variable", [][]string{{"next", "<id>"}}},
	{"Do While", [][]string{{"do", "while"}}},
	{"Do Until", [][]string{{"do", "until"}}},
	{"Loop While", [][]string{{"loop", "while"}}},
	{"Loop Until", [][]string{{"loop", "until"}}},
	{"Do ... Loop", [][]string{{"do", "\n"}, {"do", ":"}}},
	{"While ... Wend", [][]string{{"wend"}}},
	{"GoTo label", [][]string{{"goto", "<id>"}}},
	{"GoTo line number", [][]string{{"goto", "<num>"}}},
	{"name label", [][]string{{"\n", "<id>", ":", "\n"}}},
	{"line number label", [][]string{{"\n", "<num>"}}},
	{"End with a code", [][]string{{"end", "<num>"}}},
	{"End without a code", [][]string{{"\n", "end", "\n"}}},
	{"Stop", [][]string{{"stop"}}},
	{"+=", [][]string{{"+="}}},
	{"-=", [][]string{{"-="}}},
	{"*=", [][]string{{"*="}}},
	{"/=", [][]string{{"/="}}},
	{"integer-division assignment", [][]string{{"\x5c="}}},
	{"^=", [][]string{{"^="}}},
	{"&=", [][]string{{"&="}}},
	{"Data", [][]string{{"data"}}},
	{"Read", [][]string{{"read"}}},
	{"Restore", [][]string{{"restore", "\n"}}},
	{"Restore label", [][]string{{"restore", "<id>"}}},
	{"Print", [][]string{{"print"}}},
	{"? alias", [][]string{{"\n", "?"}}},
	{"Print separator ;", [][]string{{";"}}},
	{"Print separator ,", [][]string{{"print", "<...>", ","}}},
	{"Input", [][]string{{"\n", "input"}}},
	{"Line Input", [][]string{{"line", "input"}}},
	{"REM", [][]string{{"rem"}}},
	{"block comment", [][]string{{"/''/"}}},
	{"line continuation", [][]string{{"_", "\n"}}},
	{"colon separator", [][]string{{"<any>", ":", "<id>"}}},
	{"AndAlso", [][]string{{"andalso"}}},
	{"OrElse", [][]string{{"orelse"}}},
	{"And", [][]string{{"and"}}},
	{"Or", [][]string{{"or"}}},
	{"Xor", [][]string{{"xor"}}},
	{"Not", [][]string{{"not"}}},
	{"Eqv", [][]string{{"eqv"}}},
	{"Imp", [][]string{{"imp"}}},
	{"Mod", [][]string{{"mod"}}},
	{"integer division", [][]string{{"\x5c"}}},
	{"power", [][]string{{"^"}}},
	{"<>", [][]string{{"<>"}}},
	{"<=", [][]string{{"<="}}},
	{">=", [][]string{{">="}}},
}

func TestScanTokens(t *testing.T) {
	src := "Print \"a'b\" ' c\nx &= 1: REM y\n/' z '/ Mid$(s, 2) _\nDim h = &HFF + 1e-6\n"
	var parts []string
	for _, tk := range scan(src) {
		switch tk.kind {
		case 'l':
			parts = append(parts, "NL")
		case 's':
			parts = append(parts, "STR")
		default:
			parts = append(parts, tk.text)
		}
	}
	want := "NL print STR NL x &= 1 : rem NL /''/ mid ( s , 2 ) _ NL dim h = &HFF + 1e-6 NL NL"
	if got := strings.Join(parts, " "); got != want {
		t.Errorf("scan =\n%s\nwant\n%s", got, want)
	}
}

func TestMatchPatterns(t *testing.T) {
	single := scan("If a Then b = 1 Else b = 2\n")
	block := scan("If a Then\n  b = 1\nEnd If\n")
	checks := []struct {
		toks []token
		pat  []string
		want bool
	}{
		{single, []string{"then", "<any>", "<...>", "else", "<any>"}, true},
		{block, []string{"then", "<any>"}, false},
		{block, []string{"then", "\n"}, true},
		{block, []string{"end", "if"}, true},
		{single, []string{"<id>", "=", "<num>"}, true},
		{block, []string{"then", "<...>", "end"}, false},
	}
	for i, c := range checks {
		if got := match(c.toks, c.pat); got != c.want {
			t.Errorf("check %d: match(%q) = %v, want %v", i, c.pat, got, c.want)
		}
	}
}

// TestCorpusCounts enforces the per-prefix minimums of P1 Part 0 section 13,
// the P4a group minimums, the groups qb_ (>= 60) and qbc_ (>= 30), the corpus
// size of >= 400 programs outside qbc_, and the mix of the qbc_ corpus: at
// least 10 programs with a .pix, 3 that use OPEN and 2 that use PLAY or SOUND
// (P4b Part 0 section 2, P4c exits 1 and 2).
func TestCorpusCounts(t *testing.T) {
	cases, err := Load(DefaultDir())
	if err != nil {
		t.Fatal(err)
	}
	count := map[string]int{}
	gotos := 0
	mix := map[string]int{}
	for _, c := range cases {
		count[Prefix(c.Name)]++
		if strings.HasPrefix(c.Name, "ctl_goto_") {
			gotos++
		}
		if !strings.HasPrefix(c.Name, "qbc_") {
			continue
		}
		if c.Pix != nil {
			mix["a .pix"]++
		}
		words := map[string]bool{}
		for _, tk := range scan(c.Source) {
			if tk.kind == 'i' {
				words[tk.text] = true
			}
		}
		if words["open"] {
			mix["OPEN"]++
		}
		if words["play"] || words["sound"] {
			mix["PLAY or SOUND"]++
		}
	}
	groups := []struct {
		prefixes []string
		min      int
	}{
		{[]string{"fmt_"}, 20},
		{[]string{"num_"}, 25},
		{[]string{"str_"}, 25},
		{[]string{"ctl_"}, 25},
		{[]string{"proc_"}, 20},
		{[]string{"arr_"}, 15},
		{[]string{"type_"}, 12},
		{[]string{"io_", "data_", "rnd_", "math_"}, 20},
		{[]string{"err_", "yield_"}, 15},
		{[]string{"cls_"}, 30},
		{[]string{"fn_"}, 20},
		{[]string{"gen_"}, 25},
		{[]string{"exc_"}, 22},
		{[]string{"qb_"}, 60},
		{[]string{"qbc_"}, 30},
	}
	for _, g := range groups {
		n := 0
		for _, p := range g.prefixes {
			n += count[p]
		}
		if n < g.min {
			t.Errorf("%s: %d cases, need >= %d", strings.Join(g.prefixes, "/"), n, g.min)
		}
	}
	if gotos < 2 {
		t.Errorf("ctl_goto_*: %d cases, need >= 2 (irreducible control flow)", gotos)
	}
	if n := len(cases) - count["qbc_"]; n < 400 {
		t.Errorf("corpus has %d cases outside qbc_, need >= 400", n)
	}
	for _, m := range []struct {
		what string
		min  int
	}{{"a .pix", 10}, {"OPEN", 3}, {"PLAY or SOUND", 2}} {
		if mix[m.what] < m.min {
			t.Errorf("qbc_ cases with %s: %d, need >= %d", m.what, mix[m.what], m.min)
		}
	}
}

// TestCorpusCoverage requires every P1 builtin (Part 0 section 4.6) and every
// P1 statement kind to appear in at least one conformance program.
func TestCorpusCoverage(t *testing.T) {
	cases, err := Load(DefaultDir())
	if err != nil {
		t.Fatal(err)
	}
	progs := make([][]token, 0, len(cases))
	for _, c := range cases {
		progs = append(progs, scan(c.Source))
	}
	for _, b := range builtins.All {
		if b.Phase != 1 {
			continue
		}
		if !builtinUsed(b, progs) {
			t.Errorf("builtin %s is not used by any conformance program", b.Name)
		}
	}
	for _, k := range statementKinds {
		found := false
		for _, toks := range progs {
			for _, pat := range k.pats {
				if match(toks, pat) {
					found = true
				}
			}
		}
		if !found {
			t.Errorf("statement kind %q does not appear in any conformance program", k.name)
		}
	}
}
