package sema

import (
	"fmt"
	"strings"
	"testing"

	"aurago/internal/wasbas/project"
)

// moduleDiags checks a project and lists its diagnostics as CODE@path:line:col.
func moduleDiags(files map[string]string) (string, *Result) {
	var list []project.File
	for path, text := range files {
		list = append(list, project.File{Path: path, Text: text})
	}
	res := CheckProject(project.FromFiles(list))
	var parts []string
	for _, d := range res.Diags {
		parts = append(parts, fmt.Sprintf("%s@%s:%d:%d", d.Code, res.FileSet.Path(d.Span.Start.File), d.Span.Start.Line, d.Span.Start.Col))
	}
	return strings.Join(parts, " "), res
}

const (
	palette = "Public Const Soil = 7\nPublic Type Color\n  r As Integer\nEnd Type\n"
	physics = "Import Palette\nPublic Gravity As Double = 1.5\nPublic Grid(5, 5) As Integer\nPublic Sub Reset\n  Gravity = hidden + also\nEnd Sub\n" +
		"Public Sub Move(x As Integer, y As Integer)\n  Grid(x, y) = Soil\nEnd Sub\n" +
		"Public Function Speed(v As Double) As Double\n  Return v * Gravity\nEnd Function\n" +
		"Dim hidden As Integer\nPrivate Dim also As Integer = 2\n"
)

func TestModules(t *testing.T) {
	cases := []struct {
		name  string
		files map[string]string
		want  string
	}{
		{"qualified and unqualified use", map[string]string{
			"src/main.bas": "Import Palette\nImport Physics\nDim c As Palette.Color\nc.r = Palette.Soil\nPhysics.Gravity = 9.8\nPhysics.Reset\n" +
				"Physics.Move 1, 2\nCall Physics.Move(3, 4)\nDim s As Double = Physics.Speed(2)\nDim g As Integer = Physics.Grid(1, 2)\n" +
				"Dim w = Soil\nPrint c.r, s, g, w, Physics.Gravity\n",
			"src/palette.bas": palette, "src/physics.bas": physics}, ""},
		{"missing module", map[string]string{"src/main.bas": "Import Nope\n"}, "WB6005@src/main.bas:1:1"},
		{"cycle", map[string]string{"src/main.bas": "Import A\n", "src/a.bas": "Import B\n", "src/b.bas": "Import A\n"}, "WB4002@src/b.bas:1:1"},
		{"statement in a module", map[string]string{"src/main.bas": "Import A\n", "src/a.bas": "Public x As Integer\nPrint 1\n"}, "WB4003@src/a.bas:2:1"},
		{"private and unknown member", map[string]string{
			"src/main.bas": "Import A\nA.hidden = 1\nA.nope = 1\n", "src/a.bas": "Dim hidden As Integer\n"},
			"WB2121@src/main.bas:2:3 WB2120@src/main.bas:3:3 WB3001@src/a.bas:1:5"},
		{"ambiguous name", map[string]string{
			"src/main.bas": "Import A\nImport B\nv = 1\nA.v = 2\n", "src/a.bas": "Public v As Integer\n", "src/b.bas": "Public v As Integer\n"},
			"WB2119@src/main.bas:3:1"},
		{"own name shadows an import", map[string]string{
			"src/main.bas": "Import A\nDim v As Integer\nv = 2\nPrint v\n", "src/a.bas": "Public v As Integer\n"}, ""},
		{"diagnostic in a module", map[string]string{
			"src/main.bas": "Import A\nPrint A.x\n", "src/a.bas": "Public x As Integer = \"s\"\n"}, "WB2104@src/a.bas:1:23"},
		{"initialization uses an import", map[string]string{
			"src/main.bas": "Import B\nPrint B.y\n", "src/b.bas": "Import A\nPublic y As Integer = A.x + 1\n", "src/a.bas": "Public x As Integer = 2\n"}, ""},
	}
	for _, c := range cases {
		got, res := moduleDiags(c.files)
		if got != c.want {
			t.Errorf("%s: diagnostics %q, want %q", c.name, got, c.want)
		}
		if c.name == "initialization uses an import" && !res.HasErrors() {
			var names []string
			for _, m := range res.Program.Modules {
				names = append(names, m.Key)
			}
			if strings.Join(names, " ") != "a b main" {
				t.Errorf("%s: module order %v, want a b main", c.name, names)
			}
		}
	}
}
