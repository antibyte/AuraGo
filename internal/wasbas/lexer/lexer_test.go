package lexer

import (
	"fmt"
	"strings"
	"testing"

	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/source"
)

func lex(src string) ([]Token, []diag.Diagnostic) {
	return Tokenize(source.NewFileSet().Add("t.bas", src))
}

func kinds(toks []Token) string {
	parts := make([]string, len(toks))
	for i, tk := range toks {
		parts[i] = tk.Kind.String()
	}
	return strings.Join(parts, " ")
}

func codes(ds []diag.Diagnostic) string {
	parts := make([]string, len(ds))
	for i, d := range ds {
		parts[i] = fmt.Sprintf("%s@%d:%d", d.Code, d.Span.Start.Line, d.Span.Start.Col)
	}
	return strings.Join(parts, " ")
}

func TestKindNames(t *testing.T) {
	if got := Kind(len(kindNames) - 1); got != INTERPOLATED {
		t.Fatalf("kindNames has %d entries, want %d", len(kindNames), int(INTERPOLATED)+1)
	}
	want := map[Kind]string{IDENT: "IDENT", METACMD: "METACMD", DOT: ".", BACKSLASH: "\x5c", CATASSIGN: "&=", AND: "AND", END: "END", IS: "IS", OPTIONAL: "OPTIONAL", SHARED: "SHARED", UNTIL: "UNTIL", XOR: "XOR"}
	for k, s := range want {
		if k.String() != s {
			t.Errorf("Kind %d String() = %q, want %q", int(k), k.String(), s)
		}
	}
	if k, ok := Keyword("ElseIf"); !ok || k != ELSEIF || !k.IsKeyword() {
		t.Errorf("Keyword(ElseIf) = %v, %v", k, ok)
	}
	if _, ok := Keyword("Integer"); ok {
		t.Error("Integer must not be a keyword")
	}
}

func TestTokenizeDensitySample(t *testing.T) {
	// Sparse files should not preallocate tokens for the contents of a comment.
	comment := "'" + strings.Repeat("x", 256<<10) + "\n"
	toks, ds := lex(comment)
	if len(ds) != 0 || kinds(toks) != "NEWLINE EOF" || cap(toks) > 256 {
		t.Fatalf("sparse input: %d tokens, capacity %d, diagnostics %s", len(toks), cap(toks), codes(ds))
	}
	// Cross the sampling boundary with dense input and with a sparse prefix.
	for _, prefix := range []string{"", comment} {
		lines := strings.Count(prefix, "\n")
		toks, ds = lex(prefix + strings.Repeat("Print 7\n", 512))
		if len(ds) != 0 || len(toks) != 512*3+1+lines || toks[len(toks)-1].Kind != EOF {
			t.Fatalf("density change: %d tokens, diagnostics %s", len(toks), codes(ds))
		}
		for i := range 512 {
			tok := toks[lines+i*3]
			if tok.Kind != PRINT || tok.Span.Start.Line != i+1+lines {
				t.Fatalf("statement %d moved at sample boundary", i)
			}
		}
	}
}

func TestTokenizeBasic(t *testing.T) {
	toks, ds := lex("Dim x As Integer = &HFF\nPrint x; \"a\"\"b\"\n")
	if len(ds) != 0 {
		t.Fatalf("diagnostics: %s", codes(ds))
	}
	if got, want := kinds(toks), "DIM IDENT AS IDENT = INT NEWLINE PRINT IDENT ; STRING NEWLINE EOF"; got != want {
		t.Fatalf("kinds = %q, want %q", got, want)
	}
	if toks[5].Text != "&HFF" || toks[3].Text != "Integer" {
		t.Errorf("texts = %q, %q", toks[5].Text, toks[3].Text)
	}
	s := toks[10]
	if s.Text != "a\"b" || s.Span.Start.Line != 2 || s.Span.Start.Col != 10 || s.Span.End.Col != 16 {
		t.Errorf("string token = %+v", s)
	}
	if toks[6].Span.Start.Col != 24 || toks[12].Span.Start.Line != 3 {
		t.Errorf("newline/eof positions = %+v / %+v", toks[6].Span, toks[12].Span)
	}
}

func TestFormatTokens(t *testing.T) {
	toks, _ := lex("x = 1")
	want := "1:1 IDENT \"x\"\n1:3 = \"=\"\n1:5 INT \"1\"\n1:6 EOF \"\"\n"
	if got := FormatTokens(toks); got != want {
		t.Fatalf("FormatTokens =\n%s\nwant\n%s", got, want)
	}
}

func TestKeywordsAndSuffixes(t *testing.T) {
	toks, ds := lex("dIM WHILE wend AndAlso Mid$(s) a% b! c#")
	if len(ds) != 0 {
		t.Fatalf("diagnostics: %s", codes(ds))
	}
	if got, want := kinds(toks), "DIM WHILE WEND ANDALSO IDENT ( IDENT ) IDENT IDENT IDENT EOF"; got != want {
		t.Fatalf("kinds = %q, want %q", got, want)
	}
	if toks[0].Text != "dIM" {
		t.Errorf("keyword text = %q", toks[0].Text)
	}
	if toks[4].Text != "Mid" || toks[4].Suffix != '$' || toks[4].Span.End.Col != 28 {
		t.Errorf("Mid$ token = %+v", toks[4])
	}
	if toks[8].Suffix != '%' || toks[9].Suffix != '!' || toks[10].Suffix != '#' {
		t.Errorf("suffixes = %q %q %q", toks[8].Suffix, toks[9].Suffix, toks[10].Suffix)
	}
}

func TestNumbers(t *testing.T) {
	cases := []struct {
		src    string
		kind   Kind
		text   string
		suffix byte
		diag   string
	}{
		{"123", INT, "123", 0, ""},
		{"1_000", INT, "1_000", 0, ""},
		{"&HFF&", INT, "&HFF", '&', ""},
		{"&b1010", INT, "&b1010", 0, ""},
		{"7%", INT, "7", '%', ""},
		{"1.5", FLOAT, "1.5", 0, ""},
		{".5", FLOAT, ".5", 0, ""},
		{"1e-3", FLOAT, "1e-3", 0, ""},
		{"1.5D3", FLOAT, "1.5D3", 0, ""},
		{"2!", FLOAT, "2", '!', ""},
		{"3#", FLOAT, "3", '#', ""},
		{"9223372036854775808", INT, "9223372036854775808", 0, ""},
		{"1e", INT, "1e", 0, "WB1003@1:1"},
		{"&HG1", INT, "&HG1", 0, "WB1003@1:1"},
		{"&O19", INT, "&O19", 0, "WB1003@1:1"},
		{"1_", INT, "1_", 0, "WB1003@1:1"},
		{"1.5%", FLOAT, "1.5", '%', "WB1003@1:1"},
		{"99999999999999999999", INT, "99999999999999999999", 0, "WB1004@1:1"},
		{"2147483649%", INT, "2147483649", '%', "WB1004@1:1"},
		{"1e999", FLOAT, "1e999", 0, "WB1004@1:1"},
		{"5@", INT, "5", 0, "WB1001@1:2"},
	}
	for _, c := range cases {
		toks, ds := lex(c.src)
		if len(toks) != 2 || toks[1].Kind != EOF {
			t.Errorf("%q: tokens = %s", c.src, kinds(toks))
			continue
		}
		tk := toks[0]
		if tk.Kind != c.kind || tk.Text != c.text || tk.Suffix != c.suffix {
			t.Errorf("%q: got %s %q suffix %q, want %s %q suffix %q", c.src, tk.Kind, tk.Text, tk.Suffix, c.kind, c.text, c.suffix)
		}
		if got := codes(ds); got != c.diag {
			t.Errorf("%q: diagnostics %q, want %q", c.src, got, c.diag)
		}
	}
	_, ds := lex("2147483649%")
	if len(ds) != 1 || ds[0].Message != "Number literal '2147483649%' does not fit in Integer" {
		t.Errorf("WB1004 message = %+v", ds)
	}
}

func TestLiteralValues(t *testing.T) {
	ints := []struct {
		text string
		want uint64
		ok   bool
	}{
		{"&HFFFFFFFF", 4294967295, true},
		{"1_000", 1000, true},
		{"&o17", 15, true},
		{"&H", 0, false},
	}
	for _, c := range ints {
		if v, ok := IntValue(c.text); v != c.want || ok != c.ok {
			t.Errorf("IntValue(%q) = %d, %v; want %d, %v", c.text, v, ok, c.want, c.ok)
		}
	}
	floats := []struct {
		text string
		want float64
	}{
		{"1.5D3", 1500},
		{".5", 0.5},
		{"2", 2},
		{"1_0.25", 10.25},
	}
	for _, c := range floats {
		if v, ok := FloatValue(c.text); v != c.want || !ok {
			t.Errorf("FloatValue(%q) = %v, %v; want %v", c.text, v, ok, c.want)
		}
	}
}

func TestAmpersand(t *testing.T) {
	cases := []struct{ src, want string }{
		{"1& 2", "INT INT EOF"},
		{"1&\"x\"", "INT & STRING EOF"},
		{"a&b", "IDENT & IDENT EOF"},
		{"s &h", "IDENT & IDENT EOF"},
		{"x = &H1F", "IDENT = INT EOF"},
	}
	for _, c := range cases {
		toks, ds := lex(c.src)
		if got := kinds(toks); got != c.want || len(ds) != 0 {
			t.Errorf("%q: kinds %q (diags %s), want %q", c.src, got, codes(ds), c.want)
		}
	}
	toks, _ := lex("1& 2")
	if toks[0].Suffix != '&' {
		t.Errorf("1& suffix = %q", toks[0].Suffix)
	}
}

func TestComments(t *testing.T) {
	toks, ds := lex("x = 1 ' hi\nREM all\n/' multi\nline '/ y\n")
	if len(ds) != 0 {
		t.Fatalf("diagnostics: %s", codes(ds))
	}
	if got, want := kinds(toks), "IDENT = INT NEWLINE NEWLINE NEWLINE IDENT NEWLINE EOF"; got != want {
		t.Fatalf("kinds = %q, want %q", got, want)
	}
	if p := toks[6].Span.Start; p.Line != 4 || p.Col != 9 {
		t.Errorf("y at %d:%d, want 4:9", p.Line, p.Col)
	}
	toks, ds = lex("/' abc")
	if codes(ds) != "WB1005@1:1" || kinds(toks) != "EOF" {
		t.Errorf("unterminated block comment: %s / %s", codes(ds), kinds(toks))
	}
}

func TestContinuation(t *testing.T) {
	toks, ds := lex("Print 1, _\n  2\n")
	if got := kinds(toks); got != "PRINT INT , INT NEWLINE EOF" || len(ds) != 0 {
		t.Fatalf("explicit continuation: %q %s", got, codes(ds))
	}
	if p := toks[3].Span.Start; p.Line != 2 || p.Col != 3 {
		t.Errorf("continued token at %d:%d, want 2:3", p.Line, p.Col)
	}
	toks, _ = lex("f(1,\n2)\nx")
	if got := kinds(toks); got != "IDENT ( INT , INT ) NEWLINE IDENT EOF" {
		t.Errorf("implicit continuation: %q", got)
	}
	toks, ds = lex("x = 1 _ 2")
	if codes(ds) != "WB1007@1:7" || kinds(toks) != "IDENT = INT INT EOF" {
		t.Errorf("bad continuation: %s / %s", codes(ds), kinds(toks))
	}
}

func TestStringsAndInvalidCharacters(t *testing.T) {
	toks, ds := lex("\"abc\nx")
	if codes(ds) != "WB1002@1:1" || kinds(toks) != "STRING NEWLINE IDENT EOF" || toks[0].Text != "abc" {
		t.Errorf("unterminated string: %s / %s / %q", codes(ds), kinds(toks), toks[0].Text)
	}
	toks, ds = lex("x = 1 ~ 2")
	if codes(ds) != "WB1001@1:7" || kinds(toks) != "IDENT = INT INT EOF" {
		t.Fatalf("invalid character: %s / %s", codes(ds), kinds(toks))
	}
	if ds[0].Message != "Invalid character '~'" {
		t.Errorf("message = %q", ds[0].Message)
	}
}

func TestMetacommands(t *testing.T) {
	toks, ds := lex("'$DYNAMIC\nx = 1 '$FOO\n'$foo: 1\n'$DIALECT: QB\n")
	if got, want := kinds(toks), "METACMD NEWLINE IDENT = INT NEWLINE NEWLINE METACMD NEWLINE EOF"; got != want {
		t.Fatalf("kinds = %q, want %q", got, want)
	}
	if codes(ds) != "WB1006@3:1" || ds[0].Message != "Unknown metacommand '$foo'" {
		t.Errorf("diagnostics = %s %+v", codes(ds), ds)
	}
	if toks[0].Text != "$DYNAMIC" || toks[7].Text != "$DIALECT: QB" {
		t.Errorf("metacommand texts = %q, %q", toks[0].Text, toks[7].Text)
	}
}

func TestUTF16Columns(t *testing.T) {
	toks, ds := lex("s = \"" + string(rune(0x1F600)) + "\" : t = 1")
	if len(ds) != 0 {
		t.Fatalf("diagnostics: %s", codes(ds))
	}
	if toks[2].Kind != STRING || toks[2].Span.End.Col != 9 || toks[2].Span.End.Offset != 8 {
		t.Errorf("string span = %+v", toks[2].Span)
	}
	if toks[3].Kind != COLON || toks[3].Span.Start.Col != 10 {
		t.Errorf("colon = %+v", toks[3])
	}
}

func TestOperators(t *testing.T) {
	toks, ds := lex("a <> b <= c >= d += e \x5c= f &= g ^ h ? i")
	want := "IDENT <> IDENT <= IDENT >= IDENT += IDENT \x5c= IDENT &= IDENT ^ IDENT PRINT IDENT EOF"
	if got := kinds(toks); got != want || len(ds) != 0 {
		t.Fatalf("kinds = %q (diags %s), want %q", got, codes(ds), want)
	}
	if toks[15].Text != "?" {
		t.Errorf("? text = %q", toks[14].Text)
	}
}
