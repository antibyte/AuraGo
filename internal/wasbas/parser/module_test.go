package parser

import (
	"testing"

	"aurago/internal/wasbas/ast"
)

func TestModuleSyntax(t *testing.T) {
	cases := []struct {
		name, src, stmts, diags string
	}{
		{"import", "Import A\n", "ImportStmt", ""},
		{"dotted import", "Option Explicit\nImport Engine.Physics\n", "OptionStmt ImportStmt", ""},
		{"public const", "Public Const N = 3\n", "ConstStmt", ""},
		{"private sub", "Private Sub S\nEnd Sub\n", "ProcDecl", ""},
		{"short public dim", "Public x As Integer = 3\n", "DimStmt", ""},
		{"qualified call", "Physics.Move 1, 2\n", "CallStmt", ""},
		{"qualified explicit call", "Call Physics.Move(1, 2)\n", "CallStmt", ""},
		{"import after code", "Dim x As Integer\nImport A\n", "DimStmt BadStmt", "WB1030@2:1"},
		{"public in sub", "Sub S\n  Public Dim y As Integer\nEnd Sub\n", "ProcDecl", "WB1019@2:3"},
		{"public as a name", "Public = 3\nPublic(2) = 1\n", "AssignStmt AssignStmt", ""},
	}
	for _, c := range cases {
		f, ds := parse(c.src)
		if got := codes(ds); got != c.diags {
			t.Errorf("%s: diagnostics %q, want %q", c.name, got, c.diags)
		}
		if got := stmtTypes(f.Body); got != c.stmts {
			t.Errorf("%s: statements %q, want %q", c.name, got, c.stmts)
		}
	}
	f, _ := parse("Import Engine.Physics\nPublic Const N = 3\nPrivate Sub S\nEnd Sub\nPublic x As Integer = 3\nPhysics.Move 1, 2\nCall Physics.Move(1, 2)\nDim c As Palette.Color\n")
	if imp := f.Body[0].(*ast.ImportStmt); len(imp.Path) != 2 || imp.Path[1].Name != "Physics" {
		t.Errorf("import path = %+v", imp.Path)
	}
	if !f.Body[1].(*ast.ConstStmt).Public || f.Body[2].(*ast.ProcDecl).Public {
		t.Error("Public/Private flags are wrong")
	}
	if d := f.Body[3].(*ast.DimStmt); !d.Public || d.Vars[0].Init == nil {
		t.Errorf("short Public Dim = %+v", d)
	}
	for _, i := range []int{4, 5} {
		if cs := f.Body[i].(*ast.CallStmt); cs.Qual == nil || cs.Qual.Name != "Physics" || cs.Name.Name != "Move" || len(cs.Args) != 2 {
			t.Errorf("statement %d = %+v", i, cs)
		}
	}
	if tr := f.Body[6].(*ast.DimStmt).Vars[0].Type; tr.Qual == nil || tr.Qual.Name != "Palette" || tr.Name.Name != "Color" {
		t.Errorf("qualified type = %+v", tr)
	}
}
