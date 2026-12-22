package parser

import (
	"testing"

	"aurago/internal/wasbas/ast"
)

func TestDeclarationShapes(t *testing.T) {
	src := "Dim m(,) As Integer, n = 1\nStatic k As Long\nDim Shared g As Double\n" +
		"Const A = 1, B As String = \"x\"\nErase m, q\n" +
		"Sub S(a() As Integer, m(,) As Long, ByVal z As Double)\nEnd Sub\n" +
		"Function F\nEnd Function\n" +
		"Function G(Optional ByRef x As Integer = 2) As Long\nEnd Function\n"
	f, ds := parse(src)
	if len(ds) != 0 {
		t.Fatalf("diagnostics: %s", codes(ds))
	}
	if got, want := stmtTypes(f.Body), "DimStmt DimStmt DimStmt ConstStmt EraseStmt ProcDecl ProcDecl ProcDecl"; got != want {
		t.Fatalf("statements = %s, want %s", got, want)
	}
	d := f.Body[0].(*ast.DimStmt)
	if m := d.Vars[0]; !m.Dynamic || m.Rank != 2 || m.Type == nil || m.Dims != nil {
		t.Errorf("m(,) = %+v", m)
	}
	if n := d.Vars[1]; n.Init == nil || n.Type != nil {
		t.Errorf("n = 1 = %+v", n)
	}
	if !f.Body[1].(*ast.DimStmt).Static || !f.Body[2].(*ast.DimStmt).Shared {
		t.Error("Static/Shared flags are lost")
	}
	c := f.Body[3].(*ast.ConstStmt)
	if len(c.Items) != 2 || c.Items[1].Type == nil || c.Items[1].Type.Name.Name != "String" {
		t.Errorf("Const items = %+v", c.Items)
	}
	if e := f.Body[4].(*ast.EraseStmt); len(e.Names) != 2 {
		t.Errorf("Erase names = %d", len(e.Names))
	}
	s := f.Body[5].(*ast.ProcDecl)
	if s.Function || len(s.Params) != 3 || !s.Params[0].Array || s.Params[0].Rank != 1 || s.Params[1].Rank != 2 || s.Params[2].Mode != ast.ModeByVal {
		t.Errorf("Sub S params = %+v %+v %+v", s.Params[0], s.Params[1], s.Params[2])
	}
	if fn := f.Body[6].(*ast.ProcDecl); !fn.Function || fn.Result != nil || fn.Name.Name != "F" {
		t.Errorf("Function F = %+v", fn)
	}
	g := f.Body[7].(*ast.ProcDecl)
	if g.Result == nil || g.Result.Name.Name != "Long" {
		t.Errorf("Function G result = %+v", g.Result)
	}
	if prm := g.Params[0]; !prm.Optional || prm.Mode != ast.ModeByRef || prm.Default == nil {
		t.Errorf("Optional ByRef x = %+v", prm)
	}
	if g.HeaderSpan.Start.Line != 10 || g.HeaderSpan.End.Col != 52 || g.EndSpan.Start.Line != 11 {
		t.Errorf("Function G header %+v end %+v", g.HeaderSpan, g.EndSpan)
	}
}

func TestDeclarationErrors(t *testing.T) {
	cases := []struct{ src, want string }{
		{"Type T\n  x\nEnd Type", "WB1029@2:3"},
		{"Sub S\n  Type T\n    x As Integer\n  End Type\nEnd Sub", "WB1019@2:3"},
		{"Sub S\nx = 1", "WB1013@1:1"},
		{"Sub A\nSub B\nEnd Sub", "WB1013@1:1"},
		{"Sub S\n  Return 1\nEnd Sub", "WB1022@2:3"},
		{"Function F As Integer\n  Return\nEnd Function", "WB1023@2:3"},
		{"Sub S\n  Exit Function\nEnd Sub", "WB1020@2:3"},
		{"Sub S\n  Exit Sub\nEnd Sub", ""},
		{"Type T\n  x As Integer\n", "WB1013@1:1"},
		{"Dim 5", "WB1010@1:5"},
		{"Const N 5", "WB1010@1:9"},
		{"Sub S\nOption Explicit\nEnd Sub", "WB1026@2:1"},
		{"Class C\n  Sub M()\nEnd Class", "WB1013@2:3"},
		{"Class C\n  Dim x As Integer\n", "WB1013@1:1"},
		{"Interface I\n  Public Sub M()\nEnd Interface", "WB1031@2:3"},
		{"Sub S\n  Class C\n  End Class\nEnd Sub", "WB1019@2:3"},
		{"Enum E\n  A\n  Print 1\nEnd Enum", "WB1031@3:3"},
		{"MustInherit Interface I\nEnd Interface", "WB1031@1:1"},
		{"Class C\n  Print 1\n  Inherits B\nEnd Class", "WB1031@2:3 WB1031@3:3"},
		{"Class C\n  Sub M(Of T)()\n  End Sub\nEnd Class", ""},
		{"Class C\n  Property P As Integer\n    Get\n      Return 1\n    End Get\n    Get\n      Return 2\n    End Get\n  End Property\nEnd Class", "WB1031@6:5"},
		{"Sub New()\nEnd Sub", "WB1031@1:1"},
		{"Property P As Integer\nOperator +(a As Integer) As Integer\n  Return a\nEnd Operator", "WB1031@1:1 WB1031@2:1"},
		{"Friend Sub S()\nEnd Sub", "WB4001@1:1"},
		{"With x\n  y = 1\nEnd With", ""},
		{"Using x = New Widget()\n  With x\n    .Value = 1\n  End With\nEnd Using", ""},
		{"With x\n  y = 1", "WB1013@1:1"},
		{"Using x = New Widget()", "WB1013@1:1"},
		{"End Using\nEnd With\nEnd Namespace\nEnd While", "WB1014@1:1 WB1014@2:1 WB1014@3:1 WB1014@4:1"},
		{"End using + 1", ""},
		{"Sub T() Handles a.b\nEnd Sub", "WB4001@1:9"},
	}
	for _, c := range cases {
		_, ds := parse(c.src)
		if got := codes(ds); got != c.want {
			t.Errorf("%q: diagnostics %q, want %q", c.src, got, c.want)
		}
	}
	f, ds := parse("Sub A\nSub B\nEnd Sub")
	if stmtTypes(f.Body) != "ProcDecl ProcDecl" || ds[0].Message != "'Sub' is missing its 'End Sub'" {
		t.Errorf("recovery: %s / %+v", stmtTypes(f.Body), ds)
	}
	_, ds = parse("Type T\n  x\nEnd Type")
	if ds[0].Message != "TYPE field 'x' needs 'As <type>'" {
		t.Errorf("WB1029 message = %q", ds[0].Message)
	}
	msgs := []struct{ src, want string }{
		{"Sub New()\nEnd Sub", "'Sub New' is not allowed in a module"},
		{"Class C\n  Implements I\n  Inherits B\nEnd Class", "'Inherits' is not allowed in Class 'C' after Implements"},
		{"End Using", "'End Using' has no matching 'Using'"},
		{"End While", "'End While' has no matching 'While'"},
		{"End SyncLock", "'End SyncLock' is not supported in this version of WasBas"},
	}
	for _, c := range msgs {
		_, ds := parse(c.src)
		if len(ds) != 1 || ds[0].Message != c.want {
			t.Errorf("%q: %+v, want %q", c.src, ds, c.want)
		}
	}
}
