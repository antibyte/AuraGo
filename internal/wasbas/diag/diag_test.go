package diag

import (
	"encoding/json"
	"testing"

	"aurago/internal/wasbas/source"
)

func testFile() (*source.FileSet, *source.File) {
	fs := source.NewFileSet()
	f := fs.Add("src/main.bas", "x = 1\ny = 2\n")
	return fs, f
}

func mustPanic(t *testing.T, name string, fn func()) {
	t.Helper()
	defer func() {
		if recover() == nil {
			t.Errorf("%s: expected a panic", name)
		}
	}()
	fn()
}

func TestNewRendersTemplate(t *testing.T) {
	_, f := testFile()
	d := New("WB2104", f.SpanAt(0, 1), "from", "String", "to", "Integer")
	if d.Message != "Type mismatch: cannot assign String to Integer" {
		t.Errorf("message = %q", d.Message)
	}
	if d.Severity != Error || d.Args["from"] != "String" || d.Args["to"] != "Integer" {
		t.Errorf("diagnostic = %+v", d)
	}
	e := New("WB1020", source.Span{}, "kind", "For")
	if e.Message != "'Exit For' is not inside a For block" {
		t.Errorf("repeated placeholder: %q", e.Message)
	}
	w := New("WB3002", source.Span{})
	if w.Severity != Warning || w.Message != "Unreachable code" || w.Args == nil {
		t.Errorf("warning = %+v", w)
	}
}

func TestNewPanics(t *testing.T) {
	cases := []struct {
		name string
		fn   func()
	}{
		{"unknown code", func() { New("WB0000", source.Span{}) }},
		{"missing arg", func() { New("WB2001", source.Span{}) }},
		{"extra arg", func() { New("WB3002", source.Span{}, "name", "x") }},
		{"odd pairs", func() { New("WB2001", source.Span{}, "name") }},
		{"duplicate arg", func() { New("WB2001", source.Span{}, "name", "a", "name", "b") }},
	}
	for _, c := range cases {
		mustPanic(t, c.name, c.fn)
	}
}

func TestFormat(t *testing.T) {
	fs, f := testFile()
	d := New("WB2001", f.SpanAt(6, 7), "name", "y")
	if got := Format(fs, d); got != "src/main.bas:2:1: error WB2001: 'y' is not declared" {
		t.Errorf("Format = %q", got)
	}
	w := New("WB3002", source.Span{})
	if got := Format(fs, w); got != "warning WB3002: Unreachable code" {
		t.Errorf("Format without location = %q", got)
	}
	if Hint.String() != "hint" || Info.String() != "info" {
		t.Error("severity names are wrong")
	}
}

func TestSortAndHasErrors(t *testing.T) {
	_, f := testFile()
	ds := []Diagnostic{
		New("WB2001", f.SpanAt(6, 7), "name", "y"),
		New("WB3001", f.SpanAt(0, 1), "name", "x"),
		New("WB2001", f.SpanAt(0, 1), "name", "x"),
	}
	Sort(ds)
	got := string(ds[0].Code) + " " + string(ds[1].Code) + " " + string(ds[2].Code)
	if got != "WB2001 WB3001 WB2001" || ds[2].Span.Start.Line != 2 {
		t.Errorf("sorted = %s (last on line %d)", got, ds[2].Span.Start.Line)
	}
	if !HasErrors(ds) || HasErrors(ds[1:2]) || HasErrors(nil) {
		t.Error("HasErrors is wrong")
	}
}

func TestJSON(t *testing.T) {
	fs, f := testFile()
	b, err := json.Marshal(ToJSON(fs, New("WB3002", f.SpanAt(0, 1))))
	if err != nil {
		t.Fatal(err)
	}
	want := `{"code":"WB3002","severity":"warning","file":"src/main.bas","range":{"start":{"line":1,"col":1},"end":{"line":1,"col":2}},"message":"Unreachable code","args":{}}`
	if string(b) != want {
		t.Errorf("json =\n%s\nwant\n%s", b, want)
	}
	b, err = json.Marshal(ToJSON(fs, New("WB9001", source.Span{}, "detail", "boom")))
	if err != nil {
		t.Fatal(err)
	}
	want = `{"code":"WB9001","severity":"error","file":"","range":{"start":{"line":1,"col":1},"end":{"line":1,"col":1}},"message":"Internal compiler error: boom. Please report this bug.","args":{"detail":"boom"}}`
	if string(b) != want {
		t.Errorf("json without location =\n%s\nwant\n%s", b, want)
	}
	rich := New("WB2002", f.SpanAt(6, 7), "name", "y")
	rich.Related = []Related{{Span: f.SpanAt(0, 1), Message: "declared here"}}
	rich.Fixes = []Fix{{Title: "Rename", Edits: []Edit{{Span: f.SpanAt(6, 7), Text: "z"}}}}
	j := ToJSON(fs, rich)
	if len(j.Related) != 1 || j.Related[0].File != "src/main.bas" || j.Related[0].Range.Start.Line != 1 {
		t.Errorf("related = %+v", j.Related)
	}
	if len(j.Fixes) != 1 || j.Fixes[0].Edits[0].Text != "z" || j.Fixes[0].Edits[0].Range.Start.Line != 2 {
		t.Errorf("fixes = %+v", j.Fixes)
	}
	if r := RangeJSON(source.Span{}); r.Start.Line != 1 || r.End.Col != 1 {
		t.Errorf("RangeJSON(zero) = %+v", r)
	}
}

func TestRuntimeMessage(t *testing.T) {
	cases := []struct {
		n    int
		want string
	}{
		{3, "Return without GoSub"},
		{4, "Out of DATA"},
		{5, "Illegal function call"},
		{6, "Overflow"},
		{7, "Out of memory"},
		{9, "Subscript out of range"},
		{11, "Division by zero"},
		{13, "Type mismatch"},
		{28, "Out of stack space"},
		{52, "Bad file name or number"},
		{53, "File not found"},
		{62, "Input past end of file"},
		{73, "Advanced feature unavailable"},
		{80, "Thread was cancelled"},
		{81, "Deadlock"},
		{91, "Object variable not set"},
		{92, "AI model not available"},
		{93, "AI request failed"},
		{94, "AI job was cancelled"},
		{95, "Speech model not available"},
		{96, "Speech voice not available"},
		{1000, "Unhandled exception"},
		{1234, "Runtime error 1234"},
		{0, "Runtime error 0"},
	}
	for _, c := range cases {
		if got := RuntimeMessage(c.n); got != c.want {
			t.Errorf("RuntimeMessage(%d) = %q, want %q", c.n, got, c.want)
		}
	}
}
