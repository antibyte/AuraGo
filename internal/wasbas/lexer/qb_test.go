package lexer

import "testing"

// TestQBLexer checks the QB rules of P4b Part 0 section 4.1 on a 6-line QB
// file (the '&' suffix, TRUE as a name, INPUT$, '?', HASH and raw DATA
// items), then the QB literal limits.
func TestQBLexer(t *testing.T) {
	toks, ds := lex("'$DIALECT: QB\na& = 70000&\nIF TRUE THEN k$ = INPUT$(1)\n? a&\nPRINT #1, a&\nDATA 1, \"two\" , three four ,: x = 2\n")
	if len(ds) != 0 {
		t.Fatalf("diagnostics: %s", codes(ds))
	}
	want := "METACMD NEWLINE IDENT = INT NEWLINE IF IDENT THEN IDENT = IDENT ( INT ) NEWLINE PRINT IDENT NEWLINE " +
		"PRINT # INT , IDENT NEWLINE DATA DATATEXT , STRING , DATATEXT , DATATEXT : IDENT = INT NEWLINE EOF"
	if got := kinds(toks); got != want {
		t.Fatalf("kinds =\n%s\nwant\n%s", got, want)
	}
	if toks[2].Suffix != '&' || toks[4].Suffix != '&' || toks[4].Text != "70000" || toks[7].Text != "TRUE" {
		t.Errorf("a& / 70000& / TRUE = %+v %+v %+v", toks[2], toks[4], toks[7])
	}
	if in := toks[11]; in.Text != "INPUT" || in.Suffix != '$' || in.Span.End.Col != 25 {
		t.Errorf("INPUT$ = %+v", in)
	}
	if got := toks[26].Text + "|" + toks[28].Text + "|" + toks[30].Text + "|" + toks[32].Text; got != "1|two|three four|" {
		t.Errorf("DATA items = %q", got)
	}
	if e := toks[32].Span; e.Start.Col != 29 || e.End.Col != 29 {
		t.Errorf("empty DATA item span = %+v, want zero width at 6:29", e)
	}

	toks, ds = lex("'$DIALECT: QB\nx = 32768% + 32769% + &HFFFF% + &H10000% + 2147483649& + 99999999999999999999\n")
	if got := codes(ds); got != "WB1004@2:14 WB1004@2:33 WB1004@2:44" {
		t.Fatalf("QB literal limits: %s", got)
	}
	if ds[0].Message != "Number literal '32769%' does not fit in Short" {
		t.Errorf("message = %q", ds[0].Message)
	}
	if k := toks[len(toks)-3].Kind; k != FLOAT {
		t.Errorf("a 20-digit QB literal lexes as %s, want FLOAT", k)
	}
}
