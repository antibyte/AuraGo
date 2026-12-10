package parser

import (
	"fmt"
	"strings"
	"testing"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/source"
)

func parse(src string) (*ast.File, []diag.Diagnostic) {
	return ParseFile(source.NewFileSet().Add("t.bas", src))
}

func codes(ds []diag.Diagnostic) string {
	parts := make([]string, len(ds))
	for i, d := range ds {
		parts[i] = fmt.Sprintf("%s@%d:%d", d.Code, d.Span.Start.Line, d.Span.Start.Col)
	}
	return strings.Join(parts, " ")
}

func stmtTypes(list []ast.Stmt) string {
	parts := make([]string, len(list))
	for i, s := range list {
		parts[i] = strings.TrimPrefix(fmt.Sprintf("%T", s), "*ast.")
	}
	return strings.Join(parts, " ")
}

func TestParseFileAlwaysReturnsFile(t *testing.T) {
	for _, src := range []string{"", ")))(((", "If\nFor\nSub", "x = \"open"} {
		f, _ := parse(src)
		if f == nil {
			t.Fatalf("ParseFile(%q) returned nil", src)
		}
	}
}

func TestStatementErrors(t *testing.T) {
	cases := []struct{ src, want string }{
		{"x = (1 + 2", "WB1010@1:11"},
		{"x = 1 +", "WB1010@1:8"},
		{"x = Rnd(", "WB1010@1:9"},
		{"= 5", "WB1011@1:1"},
		{"Print 1 )", "WB1012@1:9"},
		{"GoSub 10", "WB4004@1:1"},
		{"'$DIALECT: QB", ""},
		{"'$DIALECT QB", "WB1010@1:1"},
		{"Line 1, 2, 3, 4, 5", ""},
		{"Option Strict", "WB1025@1:8"},
		{"x = 1\nOption Explicit Off", "WB1026@2:1"},
		{"End If", "WB1014@1:1"},
		{"Next", "WB1014@1:1"},
		{"Case 1", "WB1028@1:1"},
		{"Return", "WB1024@1:1"},
		{"Exit For", "WB1020@1:1"},
		{"Continue Do", "WB1021@1:1"},
		{"GoTo", "WB1010@1:5"},
	}
	for _, c := range cases {
		_, ds := parse(c.src)
		if got := codes(ds); got != c.want {
			t.Errorf("%q: diagnostics %q, want %q", c.src, got, c.want)
		}
	}
}

func TestErrorMessages(t *testing.T) {
	cases := []struct{ src, want string }{
		{"= 5", "'=' cannot start a statement"},
		{"End If", "'End If' has no matching 'If'"},
		{"x = 1 +", "Expected expression, found end of file"},
		{"Print 1 )", "Expected end of statement, found ')'"},
		{"GoSub 10", "'GoSub' is only available in QB mode; put '$DIALECT: QB on line 1"},
		{"On Error GoTo 0", "'On Error' is only available in QB mode; put '$DIALECT: QB on line 1"},
		{"Option Base 1", "'Option Base' is only available in QB mode; put '$DIALECT: QB on line 1"},
	}
	for _, c := range cases {
		_, ds := parse(c.src)
		if len(ds) != 1 || ds[0].Message != c.want {
			t.Errorf("%q: diagnostics %+v, want message %q", c.src, ds, c.want)
		}
	}
}

func TestExpressionDepthLimit(t *testing.T) {
	deep := "x = " + strings.Repeat("(", 600) + "1" + strings.Repeat(")", 600)
	_, ds := parse(deep)
	if got := codes(ds); got != "WB5002@1:517" {
		t.Fatalf("deep expression: %q, want WB5002@1:517", got)
	}
	if ds[0].Message != "Expression is nested deeper than 512" {
		t.Errorf("message = %q", ds[0].Message)
	}
	ok := "x = " + strings.Repeat("(", 200) + "1" + strings.Repeat(")", 200)
	if _, ds := parse(ok); len(ds) != 0 {
		t.Errorf("200 parentheses: %s", codes(ds))
	}
}

func TestSimpleStatements(t *testing.T) {
	src := "Option Explicit Off\nOption Checked\n'$DYNAMIC\nStart:\nGoTo Start\nCls: Print\n" +
		"a(1).b += 2\nLet c = 3\nCall Foo(1)\nInput \"p\"; x, y\nLine Input s$\nData 1, -2.5, \"z\"\n" +
		"Read x\nRestore Start\nEnd 3\nStop\n"
	f, ds := parse(src)
	if len(ds) != 0 {
		t.Fatalf("diagnostics: %s", codes(ds))
	}
	want := "OptionStmt OptionStmt LabelStmt GoToStmt CallStmt PrintStmt AssignStmt AssignStmt CallStmt " +
		"InputStmt LineInputStmt DataStmt ReadStmt RestoreStmt EndStmt StopStmt"
	if got := stmtTypes(f.Body); got != want {
		t.Fatalf("statements =\n%s\nwant\n%s", got, want)
	}
	if o := f.Body[0].(*ast.OptionStmt); o.Name != "explicit" || o.On {
		t.Errorf("first option = %+v", o)
	}
	if o := f.Body[1].(*ast.OptionStmt); o.Name != "checked" || !o.On {
		t.Errorf("second option = %+v", o)
	}
	if l := f.Body[2].(*ast.LabelStmt); l.Name != "Start" || l.Number {
		t.Errorf("label = %+v", l)
	}
	a := f.Body[6].(*ast.AssignStmt)
	if _, ok := a.Target.(*ast.SelectorExpr); !ok || a.Op != ast.AssignAdd {
		t.Errorf("compound assignment = %+v", a)
	}
	if c := f.Body[8].(*ast.CallStmt); !c.Explicit || c.Name.Name != "Foo" || len(c.Args) != 1 {
		t.Errorf("Call statement = %+v", c)
	}
	if in := f.Body[9].(*ast.InputStmt); in.PromptSep != ';' || in.Prompt == nil || len(in.Targets) != 2 {
		t.Errorf("Input = %+v", in)
	}
	if li := f.Body[10].(*ast.LineInputStmt); li.Prompt != nil || li.Target.(*ast.Ident).Suffix != '$' {
		t.Errorf("Line Input = %+v", li)
	}
	d := f.Body[11].(*ast.DataStmt)
	if len(d.Items) != 3 || d.Items[0].Text != "1" || d.Items[1].Text != "-2.5" || !d.Items[2].String || d.Items[2].Text != "z" {
		t.Errorf("Data items = %+v %+v %+v", d.Items[0], d.Items[1], d.Items[2])
	}
	if e := f.Body[14].(*ast.EndStmt); e.Code == nil {
		t.Error("End 3 lost its code")
	}
}
