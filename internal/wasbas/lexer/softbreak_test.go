package lexer

import "testing"

// TestSoftBreaks checks contract C6: inside brackets only the line breaks of a
// multi-line lambda body become NEWLINE tokens. The break inside f(1, 2) and
// the break after the single-line lambda in g(...) stay suppressed.
func TestSoftBreaks(t *testing.T) {
	src := "Sort(xs, Function(a, b) As Integer\n    Return a - b\nEnd Function)\n" +
		"Apply(Sub(v)\n  Print v\nEnd Sub, f(1,\n2))\n" +
		"g(Function(x) x * 2,\n3)\n"
	toks, ds := lex(src)
	if len(ds) != 0 {
		t.Fatalf("diagnostics: %s", codes(ds))
	}
	want := "IDENT ( IDENT , FUNCTION ( IDENT , IDENT ) AS IDENT NEWLINE RETURN IDENT - IDENT NEWLINE END FUNCTION ) NEWLINE " +
		"IDENT ( SUB ( IDENT ) NEWLINE PRINT IDENT NEWLINE END SUB , IDENT ( INT , INT ) ) NEWLINE " +
		"IDENT ( FUNCTION ( IDENT ) IDENT * INT , INT ) NEWLINE EOF"
	if got := kinds(toks); got != want {
		t.Fatalf("kinds =\n%s\nwant\n%s", got, want)
	}
	if nl := toks[12]; nl.Text != "\n" || nl.Span.Start.Line != 1 || nl.Span.Start.Col != 35 {
		t.Errorf("promoted break = %q at %d:%d, want a line break at 1:35", nl.Text, nl.Span.Start.Line, nl.Span.Start.Col)
	}
}
