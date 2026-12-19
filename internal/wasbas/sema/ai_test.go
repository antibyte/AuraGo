package sema

import (
	"flag"
	"os"
	"strings"
	"testing"
	"unicode"

	"aurago/internal/wasbas/prelude"
	"aurago/internal/wasbas/types"
)

var updateAI = flag.Bool("update-ai", false, "rewrite the Tool Sub JSON golden")

// TestTriggerPatterns checks the rows of contract K7 (spec 2.7).
func TestTriggerPatterns(t *testing.T) {
	strasse := `\b(straße)`
	if unicode.ToUpper('ß') != 'ß' {
		strasse = `\b(stra(ß|` + string(unicode.ToUpper('ß')) + `)e)`
	}
	for _, tc := range []struct {
		words []string
		want  []string
	}{
		{[]string{"take", "pick up"}, []string{`\b(take|pick\s+up)`}},
		{[]string{"öffne"}, []string{`(^|[^A-Za-z0-9_])((ö|Ö)ffne)`}},
		{[]string{"c++"}, []string{`\b(c\+\+)`}},
		{[]string{"hol"}, []string{`\b(hol)`}},
		{[]string{"straße"}, []string{strasse}},
		{[]string{"€uro"}, []string{`(^|[^A-Za-z0-9_])(€uro)`}},
		{[]string{" a.b|c ", "(x)", "ÄRGER"}, []string{`\b(a\.b\|c)`, `(^|[^A-Za-z0-9_])(\(x\)|(ä|Ä)RGER)`}},
		{[]string{"nimm", "öffne", "heb  auf", "ünd"}, []string{`\b(nimm|heb\s+auf)`, `(^|[^A-Za-z0-9_])((ö|Ö)ffne|(ü|Ü)nd)`}},
		{nil, nil},
	} {
		got := triggerPatterns(tc.words)
		if strings.Join(got, "\n") != strings.Join(tc.want, "\n") {
			t.Errorf("%q: got %q, want %q", tc.words, got, tc.want)
		}
	}
}

// TestToolJSON checks the JSON of a small program against its golden file: the
// tools in global order and the record schema of a Type.
func TestToolJSON(t *testing.T) {
	const dir = "../testdata/sema/"
	src, err := os.ReadFile(dir + "ai_tool_json.src")
	if err != nil {
		t.Fatal(err)
	}
	res := CheckSource("main.bas", string(src), DefaultOptions())
	for _, d := range res.Diags {
		if d.Severity == 1 || d.Code != "WB3205" {
			t.Errorf("diagnostic %s %s", d.Code, d.Message)
		}
	}
	ai := res.Program.Ai
	if ai == nil || len(ai.Tools) != 4 || len(ai.Sets) != 1 || len(ai.Sets[0]) != 4 || len(ai.SetJSON) != 1 {
		t.Fatalf("tool info: %+v", ai)
	}
	var lines []string
	for i, tool := range ai.Tools {
		if ai.Sets[0][i] != i+1 || tool.Proc == nil {
			t.Errorf("tool %d: set %v proc %v", i, ai.Sets[0], tool.Proc)
		}
		lines = append(lines, toolJSON(tool))
	}
	if ai.SetJSON[0] != "["+strings.Join(lines, ",")+"]" {
		t.Errorf("set 0 is not the array of the tools:\n%s", ai.SetJSON[0])
	}
	var parcel *types.StructType
	for _, st := range res.Program.Types {
		if st.Name == "Parcel" {
			parcel = st
		}
	}
	if parcel == nil {
		t.Fatal("no Type Parcel")
	}
	schema, ok := recordSchema(res.FileSet, parcel)
	if !ok {
		t.Fatal("no record schema")
	}
	got := strings.Join(lines, "\n") + "\n" + schema + "\n"
	if *updateAI {
		if err := os.WriteFile(dir+"ai_tool_json.json", []byte(got), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	want, err := os.ReadFile(dir + "ai_tool_json.json")
	if err != nil {
		t.Fatal(err)
	}
	if got != strings.ReplaceAll(string(want), "\r\n", "\n") {
		t.Errorf("tool JSON differs from ai_tool_json.json:\n%s", got)
	}
}

// TestRecordSchemaRejects checks that an array field or a nested Type gives no
// record schema.
func TestRecordSchemaRejects(t *testing.T) {
	for _, src := range []string{
		"Type Bad\n    Xs(3) As Integer\nEnd Type\n",
		"Type Inner\n    A As Integer\nEnd Type\nType Bad\n    I As Inner\nEnd Type\n",
	} {
		res := CheckSource("main.bas", src, DefaultOptions())
		for _, st := range res.Program.Types {
			if st.Name == "Bad" {
				if s, ok := recordSchema(res.FileSet, st); ok {
					t.Errorf("%q: schema %s", src, s)
				}
			}
		}
	}
}

// TestInclusionDeclared checks the narrowed inclusion rule of H11: for the
// module ai a name that a user file declares is no mention.
func TestInclusionDeclared(t *testing.T) {
	pm := prelude.Module{Name: "ai", Names: []string{"Job", "Understand"}}
	other := prelude.Module{Name: "other", Names: []string{"Job"}}
	for _, tc := range []struct {
		src      string
		ai, user bool
	}{
		{"Dim job As Integer\nPrint job\n", false, true},
		{"Sub Run()\n    Dim job As Integer\n    job = 1\nEnd Sub\nRun\n", false, true},
		{"Dim job As Integer\nPrint Understand(\"x\")\n", true, true},
		{"Print Job\n", true, true},
	} {
		res := CheckSource("main.bas", tc.src, DefaultOptions())
		files := res.Files[:1]
		c := newChecker(DefaultOptions())
		idents, exc := c.scanIdents(files, true)
		declared := declaredNames(files)
		if got := mentions(pm, idents, exc, declared); got != tc.ai {
			t.Errorf("%q: ai mentioned %v, want %v", tc.src, got, tc.ai)
		}
		// Every other module keeps the old rule.
		if got := mentions(other, idents, exc, declared); got != idents["job"] {
			t.Errorf("%q: other module mentioned %v", tc.src, got)
		}
	}
}

// TestToolSubReservedNames checks that a Tool Sub reports the same parse
// diagnostic as a plain Sub when a parameter or the procedure itself is named
// with a reserved word, instead of ending in WB9001.
func TestToolSubReservedNames(t *testing.T) {
	for _, tc := range []struct{ name, tool, plain string }{
		{"parameter on", "Tool Sub F(room As String, on As Boolean)\nEnd Sub\n", "Sub F(room As String, on As Boolean)\nEnd Sub\n"},
		{"parameter Then", "Tool Sub F(Then As Boolean)\nEnd Sub\n", "Sub F(Then As Boolean)\nEnd Sub\n"},
		{"procedure name Step", "Tool Sub Step(a As String)\nEnd Sub\n", "Sub Step(a As String)\nEnd Sub\n"},
		{"procedure name Print", "Tool Sub Print()\nEnd Sub\n", "Sub Print()\nEnd Sub\n"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			want := ""
			for _, d := range CheckSource("main.bas", tc.plain, DefaultOptions()).Diags {
				if d.Severity == 1 {
					want += string(d.Code) + " "
				}
			}
			if want == "" {
				t.Fatal("the plain Sub gives no error")
			}
			got := ""
			for _, d := range CheckSource("main.bas", tc.tool, DefaultOptions()).Diags {
				if d.Severity == 1 {
					got += string(d.Code) + " "
				}
			}
			if got != want {
				t.Errorf("Tool Sub errors %q, plain Sub errors %q", got, want)
			}
		})
	}
}

// TestToolSubAcceptedWordParams checks that words a plain Sub accepts as
// parameter names (Error, Resume) also reach the tool description.
func TestToolSubAcceptedWordParams(t *testing.T) {
	res := CheckSource("main.bas", "' Lights a room.\nTool Sub Light(room As String, error As Boolean, resume As Boolean)\nEnd Sub\n", DefaultOptions())
	for _, d := range res.Diags {
		if d.Severity == 1 {
			t.Fatalf("diagnostic %s %s", d.Code, d.Message)
		}
	}
	ai := res.Program.Ai
	if ai == nil || len(ai.Tools) != 1 || len(ai.Tools[0].Params) != 3 || ai.Tools[0].Params[1].Name != "error" || ai.Tools[0].Params[2].Type != "boolean" {
		t.Fatalf("tool info: %+v", ai)
	}
	if !strings.Contains(ai.SetJSON[0], `"error"`) {
		t.Errorf("tool JSON lacks the parameter: %s", ai.SetJSON[0])
	}
}
