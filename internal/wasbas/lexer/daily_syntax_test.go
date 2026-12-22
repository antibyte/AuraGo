package lexer

import "testing"

func TestDailySyntaxTokens(t *testing.T) {
	toks, ds := lex("a <<= 2\na >>= 1\na And= 3 Or= 4 Xor= 2 Mod= 5\nPrint $\"fps {x:F2}\"\n")
	if len(ds) != 0 {
		t.Fatalf("diagnostics: %s", codes(ds))
	}
	want := []Kind{IDENT, SHLASSIGN, INT, NEWLINE, IDENT, SHRASSIGN, INT, NEWLINE, IDENT, ANDASSIGN, INT, ORASSIGN, INT, XORASSIGN, INT, MODASSIGN, INT, NEWLINE, PRINT, INTERPOLATED, NEWLINE, EOF}
	if len(toks) != len(want) {
		t.Fatalf("tokens: %s", kinds(toks))
	}
	for i, k := range want {
		if toks[i].Kind != k {
			t.Errorf("token %d: %s, want %s", i, toks[i].Kind, k)
		}
	}
}
