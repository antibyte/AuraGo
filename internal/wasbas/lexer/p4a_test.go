package lexer

import "testing"

// TestP4aPunctuation covers the P4a tokens: ":=", "{" and "}" (a line break
// inside braces is ignored), a new keyword, and a name that starts with '_'.
func TestP4aPunctuation(t *testing.T) {
	toks, ds := lex("Move(dx:=1, _x)\nxs = {1,\n2}\nDim o As New Foo\n")
	if len(ds) != 0 {
		t.Fatalf("diagnostics: %s", codes(ds))
	}
	want := "IDENT ( IDENT := INT , IDENT ) NEWLINE IDENT = { INT , INT } NEWLINE DIM IDENT AS NEW IDENT NEWLINE EOF"
	if got := kinds(toks); got != want {
		t.Fatalf("kinds =\n%s\nwant\n%s", got, want)
	}
	if toks[6].Text != "_x" || toks[3].Text != ":=" {
		t.Errorf("texts = %q %q, want \"_x\" \":=\"", toks[6].Text, toks[3].Text)
	}
}
