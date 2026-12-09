package parser

import (
	"strings"
	"testing"

	"aurago/internal/wasbas/ast"
)

func TestControlShapes(t *testing.T) {
	src := "If a Then\n  x = 1\nElseIf b Then\n  x = 2\nElse\n  x = 3\nEnd If\n" +
		"Do While a\nLoop\nDo\nLoop While b\nWhile c\nWend\n" +
		"For i = 1 To 2\n  Continue For\n  Exit For\nNext i\n" +
		"Select Case s\nCase \"a\"\n  Exit Select\nEnd Select\n" +
		"If a Then If b Then x = 1 Else x = 2\n"
	f, ds := parse(src)
	if len(ds) != 0 {
		t.Fatalf("diagnostics: %s", codes(ds))
	}
	if got, want := stmtTypes(f.Body), "IfStmt DoStmt DoStmt WhileStmt ForStmt SelectStmt IfStmt"; got != want {
		t.Fatalf("statements = %s, want %s", got, want)
	}
	if s := f.Body[0].(*ast.IfStmt); len(s.ElseIfs) != 1 || !s.HasElse || len(s.Else) != 1 || s.SingleLine {
		t.Errorf("block If = %+v", s)
	}
	if d := f.Body[1].(*ast.DoStmt); d.Test != ast.DoPre || d.Until {
		t.Errorf("Do While = %+v", d)
	}
	if d := f.Body[2].(*ast.DoStmt); d.Test != ast.DoPost || d.Until || d.Cond == nil {
		t.Errorf("Loop While = %+v", d)
	}
	fs := f.Body[4].(*ast.ForStmt)
	if fs.NextVar == nil || fs.NextVar.Name != "i" || stmtTypes(fs.Body) != "ContinueStmt ExitStmt" {
		t.Errorf("For = %+v", fs)
	}
	sel := f.Body[5].(*ast.SelectStmt)
	if len(sel.Cases) != 1 || len(sel.Cases[0].Items) != 1 || sel.Cases[0].Items[0].Kind != ast.CaseValue {
		t.Errorf("Select = %+v", sel)
	}
	outer := f.Body[6].(*ast.IfStmt)
	inner, ok := outer.Then[0].(*ast.IfStmt)
	if !outer.SingleLine || outer.HasElse || !ok || !inner.HasElse || !inner.SingleLine {
		t.Errorf("nested single-line If: outer %+v", outer)
	}
}

func TestControlErrors(t *testing.T) {
	cases := []struct{ src, want string }{
		{"If a Then\nx = 1", "WB1013@1:1"},
		{"For i = 1 To 2\nNext j", "WB1015@2:6"},
		{"Do While a\nLoop Until b", "WB1016@2:6"},
		{"Select Case a\nCase Else\nCase 1\nEnd Select", "WB1017@3:1"},
		{"If a Then\nElse\nElseIf b Then\nEnd If", "WB1018@3:1"},
		{"If a Then\nElse\nElse\nEnd If", "WB1018@3:1"},
		{"If a Then For i = 1 To 2", "WB1027@1:11"},
		{"For i = 1 To 2\nIf a Then\nNext", "WB1013@2:1"},
		{"Select Case a\nx = 1\nEnd Select", "WB1010@2:1"},
		{"Do\nx = 1", "WB1013@1:1"},
		{"While a\nx = 1", "WB1013@1:1"},
		{"Select Case a\nCase 1", "WB1013@1:1"},
		{"If a Then Exit Do", "WB1020@1:11"},
		{"Do\n  If a Then Exit Do\nLoop", ""},
		{"For Each x In a\nNext", ""},
		{"Try\nEnd Try", "WB1013@1:1"},
		{"Exit Try", "WB1020@1:1"},
		{"Try\nFinally\nCatch\nEnd Try", "WB1031@3:1"},
		{"Catch", "WB1014@1:1"},
	}
	for _, c := range cases {
		_, ds := parse(c.src)
		if got := codes(ds); got != c.want {
			t.Errorf("%q: diagnostics %q, want %q", c.src, got, c.want)
		}
	}
	msgs := []struct{ src, want string }{
		{"For i = 1 To 2\nNext j", "'Next j' does not match 'For i'"},
		{"If a Then For i = 1 To 2", "'For' cannot be used in a single-line If"},
		{"For i = 1 To 2\nIf a Then\nNext", "'If' is missing its 'End If'"},
		{"Do\nx = 1", "'Do' is missing its 'Loop'"},
	}
	for _, c := range msgs {
		_, ds := parse(c.src)
		if len(ds) != 1 || ds[0].Message != c.want {
			t.Errorf("%q: %+v, want %q", c.src, ds, c.want)
		}
	}
}

func TestBlockDepthLimit(t *testing.T) {
	src := strings.Repeat("If 1 Then\n", 300) + strings.Repeat("End If\n", 300)
	_, ds := parse(src)
	if got := codes(ds); got != "WB5001@257:1" {
		t.Fatalf("deep blocks: %q, want WB5001@257:1", got)
	}
	if ds[0].Message != "Blocks are nested deeper than 256" {
		t.Errorf("message = %q", ds[0].Message)
	}
	ok := strings.Repeat("If 1 Then\n", 100) + strings.Repeat("End If\n", 100)
	if _, ds := parse(ok); len(ds) != 0 {
		t.Errorf("100 nested Ifs: %s", codes(ds))
	}
}
