package reference

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"fmt"
	"regexp"
	"strings"
	"testing"
	"unicode/utf8"

	"aurago/internal/wasbas/builtins"
	"aurago/internal/wasbas/compiler"
	"aurago/internal/wasbas/format"
	"aurago/internal/wasbas/interp"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/lexer"
	"aurago/internal/wasbas/project"
	"aurago/internal/wasbas/types"
)

// decode parses a reference document.
func decode(t *testing.T, body []byte) document {
	t.Helper()
	var d document
	if err := json.Unmarshal(body, &d); err != nil {
		t.Fatalf("decode: %v", err)
	}
	return d
}

// noNulls reports every JSON null below path.
func noNulls(t *testing.T, path string, v any) {
	t.Helper()
	switch v := v.(type) {
	case nil:
		t.Errorf("null at %s", path)
	case map[string]any:
		for k, x := range v {
			noNulls(t, path+"."+k, x)
		}
	case []any:
		for i, x := range v {
			noNulls(t, fmt.Sprintf("%s[%d]", path, i), x)
		}
	}
}

func TestDocumentShape(t *testing.T) {
	body, _ := JSON("en")
	for _, want := range []string{
		`{"version":1,"lang":"en","keywords":["AddHandler","AddressOf","And","AndAlso","As",`,
		`],"types":["Boolean","Byte","Char","Date","Decimal","Double","Integer","Long","SByte","Short","Single","String","UInteger","ULong","UShort"],"builtins":[{"name":"Len","aliases":[],"kind":"function","category":"string","doc":"Returns the number of UTF-16 code units in s.","example":"","suspends":false,"signatures":[{"label":"Len(s As String) As Integer","params":[{"name":"s","type":"String","optional":false,"default":""}],"returns":"Integer"}]},{"name":"Mid","aliases":["Mid$"],`,
		`],"topics":[{"id":"program","title":"Program structure","keywords":["Print",`,
		`{"name":"Erl","aliases":[],"kind":"statement","category":"control","doc":"Returns the number of the last numbered line at or before the statement that raised the error, or 0.","example":"","suspends":false,"dialect":"qb","signatures":[]}],"topics":[`,
	} {
		if !bytes.Contains(body, []byte(want)) {
			t.Errorf("document lacks %s", want)
		}
	}
	if !bytes.HasPrefix(body, []byte(`{"version":1,`)) || !bytes.HasSuffix(body, []byte(`}]}`)) {
		t.Error("document is not one object that ends with the topic list")
	}
	var generic any
	if err := json.Unmarshal(body, &generic); err != nil {
		t.Fatal(err)
	}
	noNulls(t, "$", generic)
	d := decode(t, body)
	if strings.Join(d.Keywords, " ") != strings.Join(lexer.Keywords(), " ") {
		t.Errorf("keywords = %v", d.Keywords)
	}
	for _, name := range d.Types {
		if p := types.Primitive(name); p == nil || p.String() != name {
			t.Errorf("type %q is not a canonical primitive", name)
		}
	}
	if len(d.Builtins) != len(builtins.All) {
		t.Fatalf("%d builtins, the registry has %d", len(d.Builtins), len(builtins.All))
	}
	for i, b := range builtins.All {
		if d.Builtins[i].Name != b.Name {
			t.Errorf("builtin %d = %s, want %s (registry order)", i, d.Builtins[i].Name, b.Name)
		}
	}
}

func TestBuiltinSignatures(t *testing.T) {
	body, _ := JSON("en")
	byName := map[string]builtin{}
	for _, b := range decode(t, body).Builtins {
		byName[b.Name] = b
	}
	cases := []struct {
		name   string
		labels []string
	}{
		{"Mid", []string{"Mid(s As String, start As Integer) As String", "Mid(s As String, start As Integer, length As Integer) As String"}},
		{"Rnd", []string{"Rnd As Double", "Rnd(x As Double) As Double"}},
		{"Sleep", []string{"Sleep ms As Integer = -1"}},
		{"Cls", []string{"Cls", "Cls color As Integer"}},
		{"Locate", []string{"Locate row As Integer = -1, col As Integer = -1"}},
		{"LBound", []string{"LBound(a(), dimension As Integer = 1) As Integer"}},
		{"CRLF", []string{"CRLF As String"}},
		{"Print", nil},
	}
	for _, c := range cases {
		var got []string
		for _, s := range byName[c.name].Signatures {
			got = append(got, s.Label)
		}
		if strings.Join(got, " | ") != strings.Join(c.labels, " | ") {
			t.Fatalf("%s labels = %q, want %q", c.name, got, c.labels)
		}
	}
	if p := byName["Print"]; p.Kind != "statement" || len(p.Aliases) != 1 || p.Aliases[0] != "?" || p.Signatures == nil {
		t.Errorf("Print = %+v", p)
	}
	sleep := byName["Sleep"]
	if sleep.Kind != "sub" || !sleep.Suspends || sleep.Signatures[0].Returns != "" || sleep.Signatures[0].Params[0] != (param{Name: "ms", Type: "Integer", Optional: true, Default: "-1"}) {
		t.Errorf("Sleep = %+v", sleep)
	}
	mid := byName["Mid"]
	if mid.Kind != "function" || mid.Signatures[1].Returns != "String" || mid.Signatures[1].Params[2] != (param{Name: "length", Type: "Integer"}) {
		t.Errorf("Mid = %+v", mid)
	}
	if a := byName["LBound"].Signatures[0].Params[0]; a != (param{Name: "a", Type: "Array"}) {
		t.Errorf("LBound array parameter = %+v", a)
	}
	crlf := byName["CRLF"]
	if crlf.Kind != "const" || crlf.Category != "constant" || crlf.Signatures[0].Returns != "String" || len(crlf.Signatures[0].Params) != 0 {
		t.Errorf("CRLF = %+v", crlf)
	}
}

func TestGermanDocFallback(t *testing.T) {
	list := []*builtins.Builtin{
		{Name: "Twin", Kind: builtins.FuncKind, Category: "test", DocEN: "english", DocDE: "deutsch", Overloads: []builtins.Overload{{Result: types.TInteger}}},
		{Name: "Solo", Kind: builtins.SubKind, Category: "test", DocEN: "only english"},
	}
	de := decode(t, build("de", list).body)
	en := decode(t, build("en", list).body)
	if de.Lang != "de" || de.Builtins[0].Doc != "deutsch" || de.Builtins[1].Doc != "only english" {
		t.Errorf("de builtins = %+v", de.Builtins)
	}
	if en.Lang != "en" || en.Builtins[0].Doc != "english" {
		t.Errorf("en builtins = %+v", en.Builtins)
	}
	if got := de.Builtins[0]; got.Aliases == nil || len(got.Signatures) != 1 || got.Signatures[0].Label != "Twin As Integer" || got.Signatures[0].Params == nil {
		t.Errorf("Twin = %+v", got)
	}
	if got := de.Builtins[1].Signatures; got == nil || len(got) != 0 {
		t.Errorf("Solo signatures = %#v, want an empty list", got)
	}
}

func TestJSONPerLanguageAndETag(t *testing.T) {
	en, enTag := JSON("en")
	de, deTag := JSON("de")
	fr, frTag := JSON("fr")
	re := regexp.MustCompile(`^"wbref-[0-9a-f]{16}"$`)
	for _, tag := range []string{enTag, deTag} {
		if !re.MatchString(tag) {
			t.Errorf("etag %s", tag)
		}
	}
	sum := sha256.Sum256(en)
	if enTag != `"wbref-`+hex.EncodeToString(sum[:])[:16]+`"` {
		t.Errorf("etag %s does not hash the body", enTag)
	}
	if !bytes.Equal(fr, en) || frTag != enTag {
		t.Error("an unknown language must give the English document")
	}
	if enTag == deTag || decode(t, de).Lang != "de" {
		t.Errorf("de document: tag %s, en tag %s", deTag, enTag)
	}
	if again, tag := JSON("de"); &again[0] != &de[0] || tag != deTag {
		t.Error("the document must be built once per language")
	}
}

func TestTopics(t *testing.T) {
	want := []string{"program", "comments", "types", "dim", "const", "arrays", "type-blocks", "operators", "strings", "if", "select", "for", "do", "while", "exit-continue", "goto", "procedures", "data", "graphics", "game-loop", "sound",
		"classes", "properties", "enums", "lambdas", "values", "resources", "async", "namespaces", "generics", "for-each", "exceptions", "threads", "devices", "physics", "effects", "particles", "sprite-sheets", "model-clips", "llm", "ai", "speech", "narration", "vision", "qb", "on-error",
		"qb-graphics", "qb-sound", "qb-files", "everyday-syntax", "designer-components"}
	if len(topics) != len(want) {
		t.Fatalf("%d topics, want %d", len(topics), len(want))
	}
	for i, tp := range topics {
		if tp.ID != want[i] {
			t.Errorf("topic %d = %q, want %q", i, tp.ID, want[i])
		}
		if tp.Title == "" || len(tp.Keywords) == 0 || tp.Body == "" || !strings.HasSuffix(tp.Example, "\n") {
			t.Errorf("%s: incomplete topic", tp.ID)
		}
		if n := utf8.RuneCountInString(tp.Body); n > 1200 {
			t.Errorf("%s: body has %d characters, limit 1200", tp.ID, n)
		}
		if strings.ContainsAny(tp.Body+tp.Example, "\r\t") {
			t.Errorf("%s: CR or tab in the text", tp.ID)
		}
	}
}

// TestTopicExamplesRun compiles every topic example without any diagnostic, runs
// it to the end in the interpreter and checks that the formatter keeps it as is.
func TestTopicExamplesRun(t *testing.T) {
	ctx := context.Background()
	for _, tp := range topics {
		t.Run(tp.ID, func(t *testing.T) {
			res := compiler.IR(ctx, project.Single("main.bas", tp.Example), ir.L1, ir.ProfileNone)
			for _, d := range res.Diagnostics {
				t.Errorf("%d:%d %s %s", d.Span.Start.Line, d.Span.Start.Col, d.Code, d.Message)
			}
			if res.Module == nil {
				t.Fatal("no module")
			}
			r := interp.Run(ctx, res.Module, interp.Options{})
			if r.Stop != interp.StopDone || r.Stdout == "" {
				t.Errorf("stop %s, stdout %q, error %+v, internal %s", r.Stop, r.Stdout, r.Error, r.Internal)
			}
			if f := format.Source("main.bas", tp.Example); !f.OK || f.Changed {
				t.Errorf("not in the formatter's style (OK %v):\n%s", f.OK, f.Text)
			}
		})
	}
}
