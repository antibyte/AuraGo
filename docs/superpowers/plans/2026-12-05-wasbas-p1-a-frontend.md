# WasBas P1 — Part A: Frontend

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the WasBas frontend: source positions, diagnostics, lexer, AST, parser, type model with constant folding, the builtin registry, the semantic checker with its side tables and symbol index, and project loading with limits. The output is exactly what Part 0 §4.1–§4.6 freeze, so Part B can lower it and Part D can expose it.

**Architecture:** The pipeline is `source → lexer → parser → ast → sema`. It lives in `internal/wasbas/{source,diag,lexer,ast,parser,types,builtins,sema,project}` and follows the import DAG in Part 0 §3. The parser is recursive descent with a Pratt expression parser. It recovers at statement boundaries and enforces the depth limits. Sema resolves names, types every expression, folds constants, resolves calls, records ByRef copy-out and array indexing, runs flow warnings and builds the `Index`. `CheckProject` adds the limits and manifest checks.

**Tech Stack:** Go 1.27.4, module `aurago`, standard library only. Tests use `testing`, golden files under `internal/wasbas/testdata/parse`, and `' expect:` files under `internal/wasbas/testdata/sema`.

**Files (all new except `.gitattributes`):**
- `.gitattributes`: append 2 lines (A1).
- `internal/wasbas/source/`: `source.go`, `source_test.go` (A1).
- `internal/wasbas/diag/`: `diag.go`, `catalog.go`, `runtime.go`, `diag_test.go`, `catalog_test.go` (A2).
- `internal/wasbas/lexer/`: `token.go`, `lexer.go`, `number.go`, `lexer_test.go` (A3).
- `internal/wasbas/ast/`: `ast.go`, `expr.go`, `stmt.go`, `walk.go`, `print.go`, `ast_test.go` (A4).
- `internal/wasbas/parser/`: `parser.go`, `expr.go`, `stmt.go`, `decl.go`, `control.go`, `parser_test.go`, `golden_test.go`, plus `internal/wasbas/testdata/parse/*.bas|*.ast` (A5–A7).
- `internal/wasbas/types/`: `types.go`, `const.go`, `types_test.go`, `const_test.go` (A8).
- `internal/wasbas/builtins/`: `builtins.go`, `strings.go`, `math.go`, `console.go`, `arrays.go`, `builtins_test.go` (A9).
- `internal/wasbas/sema/`: `sema.go`, `symbols.go`, `info.go`, `decls.go`, `expr.go`, `convert.go`, `calls.go`, `stmts.go`, `flow.go`, `index.go`, `sema_test.go`, `expect_test.go`, `coverage_test.go`, plus `internal/wasbas/testdata/sema/*.bas` (A10–A12, A14).
- `internal/wasbas/project/`: `project.go`, `manifest.go`, `project_test.go` (A13).

**Frontend rules decided in Part A.** These stay internal to Part A; other parts see only Part 0.
- **Reserved words** (the lexer's `token.go`): `And AndAlso As ByRef ByVal Call Case Class Const Continue Data Dim Do Else ElseIf End Enum Eqv Erase Exit False For Function GoSub GoTo If Imp Import Input Is Let Line LineInput Loop Mod Next Not On Option Optional Or OrElse Preserve Print Read ReDim Restore Return Select Shared Static Step Stop Sub Then To True Try Type Until Wend While Xor`. Type names (`Integer` … `String`) and builtin names stay identifiers. `?` lexes as `PRINT`. `Class Enum GoSub Import On Try` and `Line` without `Input` exist only so the parser can report WB4001.
- **`REM`** starts a comment wherever it appears as a whole word.
- **Metacommands.** `'$DIALECT`, `'$DYNAMIC` and `'$STATIC` on their own line become `METACMD` tokens. The parser ignores them, except that `'$DIALECT: QB` gives WB4001 `QB dialect`. Any other `'$name` on its own line is WB1006. After code, `'$…` is a plain comment.
- **Identifier suffixes.** `$ % ! #` are lexed as suffixes, and sema rejects every case except `$` on the string builtins (WB4001). After an identifier, `&` is always the concatenation operator. After a number, `&` is the Long suffix unless an operand follows immediately: a letter, digit, `_`, `"`, `(`, `&` or `.`.
- **Based literals.** `&H/&O/&B` are recognised only when an alphanumeric character or `_` follows the letter.
- **Literal range checks.** A decimal literal may have a magnitude up to 2^63 (2^31 with `%`), so that `-9223372036854775808` works; sema reports WB2113 when such a value is not negated. A based literal may have a magnitude up to 2^63−1 (2^31−1 with `%`). Anything larger is WB1004.
- **Line breaks.** Newlines inside open parentheses are skipped (spec §3.1). In P1, `[ ] { }` are WB1001. `_` continues a line only when nothing but blanks follows it; otherwise it is WB1007.
- **Labels.** `Name:` is a label only when it is the first token of a line and the colon is followed by the end of the line. An integer that is the first token of a line is a line-number label.

**Every task:**
- Run commands from the repo root.
- `gofmt -l <dir>` must print nothing.
- Commit per Part 0 §12:
  1. Run `node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .`, and run it again while it reports `partial: true` or `truncated: true`. Only symbols under `internal/wasbas` may show up as changed.
  2. Run `bash C:/disposable/wasbas/commit-paths.sh -m "…" -- <paths>`.

---

### Task A1: source + `.gitattributes`

**Files:**
- Modify: `.gitattributes` (append 2 lines)
- Create: `internal/wasbas/source/source.go`
- Test: `internal/wasbas/source/source_test.go`

- [ ] **Step 0: Make sure the commit helper exists.** If `C:/disposable/wasbas/commit-paths.sh` is missing, save the script from Part 0 §12 there with the Write tool, using LF line endings.

- [ ] **Step 1: Write the failing test.**

File: `internal/wasbas/source/source_test.go`
```go
package source

import "testing"

func TestFileSetLookup(t *testing.T) {
	fs := NewFileSet()
	a := fs.Add("main.bas", "x")
	b := fs.Add("src/b.bas", "")
	if a.ID != 0 || b.ID != 1 {
		t.Fatalf("ids = %d, %d; want 0, 1", a.ID, b.ID)
	}
	if fs.File(1) != b || fs.File(2) != nil || fs.File(-1) != nil {
		t.Fatal("File lookup is wrong")
	}
	if fs.Path(1) != "src/b.bas" || fs.Path(5) != "" {
		t.Fatalf("Path lookup is wrong: %q %q", fs.Path(1), fs.Path(5))
	}
	var none *FileSet
	if none.Path(0) != "" || none.File(0) != nil {
		t.Fatal("a nil FileSet must give no file")
	}
}

func TestPosAtLineEndings(t *testing.T) {
	f := NewFileSet().Add("main.bas", "ab\r\ncd\ne\rf")
	cases := []struct{ off, line, col, offset int }{
		{0, 1, 1, 0},
		{2, 1, 3, 2},
		{3, 1, 3, 2},
		{4, 2, 1, 3},
		{7, 3, 1, 6},
		{8, 3, 2, 7},
		{9, 4, 1, 8},
		{10, 4, 2, 9},
	}
	for _, c := range cases {
		got := f.PosAt(c.off)
		want := Pos{File: 0, Offset: c.offset, Line: c.line, Col: c.col}
		if got != want {
			t.Errorf("PosAt(%d) = %+v, want %+v", c.off, got, want)
		}
	}
	if f.LineCount() != 4 {
		t.Errorf("LineCount = %d, want 4", f.LineCount())
	}
	for i, want := range []string{"", "ab", "cd", "e", "f", ""} {
		if got := f.LineText(i); got != want {
			t.Errorf("LineText(%d) = %q, want %q", i, got, want)
		}
	}
}

func TestPosAtUTF16(t *testing.T) {
	text := "x" + string(rune(0x1F600)) + "y" + string(rune(0xE4)) + "z"
	f := NewFileSet().Add("u.bas", text)
	if p := f.PosAt(5); p.Col != 4 || p.Offset != 3 {
		t.Errorf("PosAt(5) = %+v, want col 4 offset 3", p)
	}
	if p := f.PosAt(8); p.Col != 6 || p.Offset != 5 {
		t.Errorf("PosAt(8) = %+v, want col 6 offset 5", p)
	}
	if p := f.PosAt(len(text)); p.Col != 7 || p.Offset != 6 {
		t.Errorf("PosAt(end) = %+v, want col 7 offset 6", p)
	}
}

func TestTrailingNewlineSpansAndZeroValues(t *testing.T) {
	f := NewFileSet().Add("t.bas", "a\n")
	if f.LineCount() != 2 {
		t.Fatalf("LineCount = %d, want 2", f.LineCount())
	}
	if p := f.PosAt(2); p.Line != 2 || p.Col != 1 || p.Offset != 2 {
		t.Errorf("PosAt(2) = %+v, want 2:1 offset 2", p)
	}
	if p := f.PosAt(99); p.Offset != 2 {
		t.Errorf("PosAt(99) must clamp to the end, got %+v", p)
	}
	s := f.SpanAt(0, 1)
	if !s.IsValid() || s.Start.Col != 1 || s.End.Col != 2 {
		t.Errorf("SpanAt(0, 1) = %+v", s)
	}
	if (Pos{}).IsValid() || (Span{}).IsValid() {
		t.Error("zero Pos and Span must be invalid")
	}
	lazy := &File{Text: "a\nb"}
	if p := lazy.PosAt(2); p.Line != 2 || p.Col != 1 {
		t.Errorf("File without Add: PosAt(2) = %+v", p)
	}
}
```

- [ ] **Step 2: Run the test and watch it fail.**

```bash
go test ./internal/wasbas/source/ -count=1
```
Expected: the build fails with errors such as `undefined: NewFileSet`.

- [ ] **Step 3: Implement.**

File: `internal/wasbas/source/source.go`
```go
// Package source holds the files of one WasBas compilation and maps UTF-8 byte
// offsets to positions counted in UTF-16 code units (CodeMirror offsets).
package source

import (
	"sort"
	"unicode/utf8"
)

// FileSet holds the files of one compilation. File IDs are indices into Files.
type FileSet struct{ Files []*File }

// NewFileSet returns an empty file set.
func NewFileSet() *FileSet { return &FileSet{} }

// Add appends a file. path is project-relative with forward slashes ("main.bas", "src/main.bas").
func (fs *FileSet) Add(path, text string) *File {
	f := &File{ID: len(fs.Files), Path: path, Text: text}
	f.buildLines()
	fs.Files = append(fs.Files, f)
	return f
}

// File returns the file with the given ID, or nil if out of range.
func (fs *FileSet) File(id int) *File {
	if fs == nil || id < 0 || id >= len(fs.Files) {
		return nil
	}
	return fs.Files[id]
}

// Path returns the path of file id, or "" if out of range.
func (fs *FileSet) Path(id int) string {
	if f := fs.File(id); f != nil {
		return f.Path
	}
	return ""
}

// File is one source file. Text is the original UTF-8 text (line endings preserved).
type File struct {
	ID    int
	Path  string
	Text  string
	lines []lineInfo
}

// lineInfo describes one line: bytes [start, end) are its content, its terminator
// (if any) ends before next, and unit is the UTF-16 offset of start.
type lineInfo struct {
	start int
	end   int
	next  int
	unit  int
}

func (f *File) buildLines() {
	t := f.Text
	lines := make([]lineInfo, 0, 16)
	start, unit := 0, 0
	for i := 0; i < len(t); i++ {
		c := t[i]
		if c != '\n' && c != '\r' {
			continue
		}
		next := i + 1
		if c == '\r' && next < len(t) && t[next] == '\n' {
			next++
		}
		lines = append(lines, lineInfo{start: start, end: i, next: next, unit: unit})
		unit += units(t[start:i]) + 1
		start = next
		i = next - 1
	}
	f.lines = append(lines, lineInfo{start: start, end: len(t), next: len(t), unit: unit})
}

func (f *File) table() []lineInfo {
	if f.lines == nil {
		f.buildLines()
	}
	return f.lines
}

// units counts the UTF-16 code units of s. Invalid bytes count as one unit each.
func units(s string) int {
	n := 0
	for i := 0; i < len(s); {
		r, size := utf8.DecodeRuneInString(s[i:])
		if r >= 0x10000 {
			n += 2
		} else {
			n++
		}
		i += size
	}
	return n
}

// PosAt converts a UTF-8 byte offset in Text to a Pos. The offset is clamped to
// [0, len(Text)]; an offset inside a line terminator maps to the terminator's position.
func (f *File) PosAt(byteOffset int) Pos {
	lines := f.table()
	off := byteOffset
	if off < 0 {
		off = 0
	}
	if off > len(f.Text) {
		off = len(f.Text)
	}
	i := sort.Search(len(lines), func(i int) bool { return lines[i].start > off }) - 1
	if i < 0 {
		i = 0
	}
	ln := lines[i]
	end := off
	if end > ln.end {
		end = ln.end
	}
	col := units(f.Text[ln.start:end])
	return Pos{File: f.ID, Offset: ln.unit + col, Line: i + 1, Col: col + 1}
}

// SpanAt converts a byte range [start, end) to a Span.
func (f *File) SpanAt(start, end int) Span {
	return Span{Start: f.PosAt(start), End: f.PosAt(end)}
}

// LineText returns line n (1-based) without its terminator; "" if out of range.
func (f *File) LineText(n int) string {
	lines := f.table()
	if n < 1 || n > len(lines) {
		return ""
	}
	ln := lines[n-1]
	return f.Text[ln.start:ln.end]
}

// LineCount returns the number of lines; a trailing terminator starts an empty last line.
func (f *File) LineCount() int { return len(f.table()) }

// Pos is a source position. Line and Col are 1-based; Col and Offset count UTF-16 code units.
// CRLF, LF and lone CR each end a line, and each terminator counts as ONE unit in Offset.
// The zero Pos (Line == 0) means "no position".
type Pos struct {
	File   int
	Offset int
	Line   int
	Col    int
}

// IsValid reports whether p carries a position.
func (p Pos) IsValid() bool { return p.Line > 0 }

// Span is [Start, End), End exclusive.
type Span struct{ Start, End Pos }

// IsValid reports whether s carries a position.
func (s Span) IsValid() bool { return s.Start.Line > 0 }
```

- [ ] **Step 4: Run the test and watch it pass.**

```bash
go test ./internal/wasbas/source/ -count=1
```
Expected: `ok  	aurago/internal/wasbas/source`

- [ ] **Step 5: Add the test-data line-ending rule.**

Edit: `.gitattributes`
Old:
```text
# The unkernel page patches must apply byte-exact to the pinned upstream source from Windows checkouts.
scripts/unkernel/patches/*.patch text eol=lf whitespace=-blank-at-eol,-space-before-tab
```
New:
```text
# The unkernel page patches must apply byte-exact to the pinned upstream source from Windows checkouts.
scripts/unkernel/patches/*.patch text eol=lf whitespace=-blank-at-eol,-space-before-tab
# WasBas test data is compared byte for byte.
internal/wasbas/testdata/** text eol=lf
```

```bash
git check-attr eol -- internal/wasbas/testdata/sema/probe.bas
```
Expected: `internal/wasbas/testdata/sema/probe.bas: eol: lf`

- [ ] **Step 6: Check formatting and vet.**

```bash
gofmt -l internal/wasbas/source
go vet ./internal/wasbas/source/
```
Expected: no output.

- [ ] **Step 7: Commit.**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): source file set with UTF-16 positions" -- .gitattributes internal/wasbas/source/source.go internal/wasbas/source/source_test.go
```

---

### Task A2: diag (catalog, JSON, runtime messages)

**Files:**
- Create: `internal/wasbas/diag/diag.go`, `internal/wasbas/diag/catalog.go`, `internal/wasbas/diag/runtime.go`
- Test: `internal/wasbas/diag/diag_test.go`, `internal/wasbas/diag/catalog_test.go`

- [ ] **Step 1: Write the failing tests.**

File: `internal/wasbas/diag/catalog_test.go`
```go
package diag

import (
	"strings"
	"testing"
)

func TestCatalogShape(t *testing.T) {
	if len(Catalog) != 80 {
		t.Fatalf("catalog has %d entries, want 80", len(Catalog))
	}
	warnings := map[Code]bool{"WB3001": true, "WB3002": true, "WB3003": true, "WB3101": true, "WB3204": true, "WB6003": true}
	prev := Code("")
	for _, e := range Catalog {
		if e.Code <= prev {
			t.Errorf("%s is out of order after %s", e.Code, prev)
		}
		prev = e.Code
		if len(e.Code) != 6 || !strings.HasPrefix(string(e.Code), "WB") {
			t.Errorf("malformed code %q", e.Code)
		}
		want := Error
		if warnings[e.Code] {
			want = Warning
		}
		if e.Severity != want {
			t.Errorf("%s severity = %s, want %s", e.Code, e.Severity, want)
		}
		if got, ok := Lookup(e.Code); !ok || got.Template != e.Template {
			t.Errorf("Lookup(%s) failed", e.Code)
		}
	}
	if _, ok := Lookup("WB1008"); ok {
		t.Error("WB1008 must not exist")
	}
}

func TestCatalogArgs(t *testing.T) {
	cases := []struct {
		code Code
		args string
	}{
		{"WB1001", "char"},
		{"WB1020", "kind"},
		{"WB2010", "name expected got"},
		{"WB2015", "param to from"},
		{"WB3204", "name proc"},
		{"WB2112", ""},
		{"WB9002", "pass detail"},
	}
	for _, c := range cases {
		e, _ := Lookup(c.code)
		if got := strings.Join(e.Args, " "); got != c.args {
			t.Errorf("%s args = %q, want %q", c.code, got, c.args)
		}
	}
}

func TestCatalogTemplatesVerbatim(t *testing.T) {
	cases := []struct {
		code Code
		tmpl string
	}{
		{"WB1007", "The line continuation '_' must be the last character on the line"},
		{"WB1029", "TYPE field '{name}' needs 'As <type>'"},
		{"WB2105", "Converting {from} to {to} may lose data; use {fn}"},
		{"WB3204", "'{name}' is passed ByRef to '{proc}' and is also used there or passed twice; copy-in/copy-out may differ from QBasic"},
		{"WB5004", "Line {line} is longer than {limit} characters"},
		{"WB9003", "Internal compiler error: wasm validation failed: {detail}. Please report this bug."},
	}
	for _, c := range cases {
		e, _ := Lookup(c.code)
		if e.Template != c.tmpl {
			t.Errorf("%s template = %q, want %q", c.code, e.Template, c.tmpl)
		}
	}
}
```

File: `internal/wasbas/diag/diag_test.go`
```go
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
		{91, "Object variable not set"},
		{1234, "Runtime error 1234"},
		{0, "Runtime error 0"},
	}
	for _, c := range cases {
		if got := RuntimeMessage(c.n); got != c.want {
			t.Errorf("RuntimeMessage(%d) = %q, want %q", c.n, got, c.want)
		}
	}
}
```

- [ ] **Step 2: Run the tests and watch them fail.**

```bash
go test ./internal/wasbas/diag/ -count=1
```
Expected: the build fails with errors such as `undefined: Catalog` and `undefined: New`.

- [ ] **Step 3: Implement.**

File: `internal/wasbas/diag/diag.go`
```go
// Package diag defines WasBas diagnostics, the stable code catalog and the
// runtime error messages.
package diag

import (
	"fmt"
	"slices"
	"sort"
	"strings"

	"aurago/internal/wasbas/source"
)

// Severity of a diagnostic.
type Severity int

const (
	Error   Severity = 1
	Warning Severity = 2
	Info    Severity = 3
	Hint    Severity = 4
)

// String returns "error", "warning", "info" or "hint".
func (s Severity) String() string {
	switch s {
	case Error:
		return "error"
	case Warning:
		return "warning"
	case Info:
		return "info"
	case Hint:
		return "hint"
	}
	return fmt.Sprintf("severity(%d)", int(s))
}

// Code is a stable diagnostic code such as "WB2104".
type Code string

// Diagnostic is one message. A zero Span means no location. Message is the
// catalog template rendered with Args.
type Diagnostic struct {
	Code     Code
	Severity Severity
	Span     source.Span
	Message  string
	Args     map[string]string
	Related  []Related
	Fixes    []Fix
}

// Related points at another location ("declared here").
type Related struct {
	Span    source.Span
	Message string
}

// Fix is a suggested edit set.
type Fix struct {
	Title string
	Edits []Edit
}

// Edit replaces Span with Text.
type Edit struct {
	Span source.Span
	Text string
}

// Entry is one catalog row. Template is English with {name} placeholders; Args
// lists the placeholder names in order of first appearance.
type Entry struct {
	Code     Code
	Severity Severity
	Template string
	Args     []string
}

var catalogIndex = indexCatalog()

func indexCatalog() map[Code]Entry {
	m := make(map[Code]Entry, len(Catalog))
	for _, e := range Catalog {
		m[e.Code] = e
	}
	return m
}

// Lookup returns the catalog entry of code.
func Lookup(code Code) (Entry, bool) {
	e, ok := catalogIndex[code]
	return e, ok
}

// placeholders returns the {name} placeholders of tmpl in order of first appearance.
func placeholders(tmpl string) []string {
	var names []string
	for i := 0; i < len(tmpl); i++ {
		if tmpl[i] != '{' {
			continue
		}
		j := strings.IndexByte(tmpl[i:], '}')
		if j < 0 {
			break
		}
		name := tmpl[i+1 : i+j]
		if !slices.Contains(names, name) {
			names = append(names, name)
		}
		i += j
	}
	return names
}

func render(tmpl string, args map[string]string) string {
	var b strings.Builder
	for i := 0; i < len(tmpl); i++ {
		if tmpl[i] == '{' {
			if j := strings.IndexByte(tmpl[i:], '}'); j > 0 {
				name := tmpl[i+1 : i+j]
				if v, ok := args[name]; ok {
					b.WriteString(v)
					i += j
					continue
				}
			}
		}
		b.WriteByte(tmpl[i])
	}
	return b.String()
}

// New builds a diagnostic from the catalog. kv are name/value pairs ("from", "String", "to", "Integer").
// It panics on an unknown code or a missing/extra arg name (programming error).
func New(code Code, span source.Span, kv ...string) Diagnostic {
	e, ok := Lookup(code)
	if !ok {
		panic("diag: unknown code " + string(code))
	}
	if len(kv)%2 != 0 {
		panic(fmt.Sprintf("diag: %s: odd number of name/value arguments", code))
	}
	args := make(map[string]string, len(kv)/2)
	for i := 0; i < len(kv); i += 2 {
		name := kv[i]
		if !slices.Contains(e.Args, name) {
			panic(fmt.Sprintf("diag: %s has no argument %q", code, name))
		}
		if _, dup := args[name]; dup {
			panic(fmt.Sprintf("diag: %s: argument %q given twice", code, name))
		}
		args[name] = kv[i+1]
	}
	for _, name := range e.Args {
		if _, ok := args[name]; !ok {
			panic(fmt.Sprintf("diag: %s: missing argument %q", code, name))
		}
	}
	return Diagnostic{Code: code, Severity: e.Severity, Span: span, Message: render(e.Template, args), Args: args}
}

// HasErrors reports whether any diagnostic has severity Error.
func HasErrors(ds []Diagnostic) bool {
	for _, d := range ds {
		if d.Severity == Error {
			return true
		}
	}
	return false
}

// Sort orders by file, line, col, then code (stable).
func Sort(ds []Diagnostic) {
	sort.SliceStable(ds, func(i, j int) bool {
		a, b := ds[i].Span.Start, ds[j].Span.Start
		if a.File != b.File {
			return a.File < b.File
		}
		if a.Line != b.Line {
			return a.Line < b.Line
		}
		if a.Col != b.Col {
			return a.Col < b.Col
		}
		return ds[i].Code < ds[j].Code
	})
}

// Format renders "<path>:<line>:<col>: <severity> <code>: <message>". Without a location: "<severity> <code>: <message>".
func Format(fs *source.FileSet, d Diagnostic) string {
	head := d.Severity.String() + " " + string(d.Code) + ": " + d.Message
	if !d.Span.IsValid() {
		return head
	}
	return fmt.Sprintf("%s:%d:%d: %s", fs.Path(d.Span.Start.File), d.Span.Start.Line, d.Span.Start.Col, head)
}

// JSONPos is a 1-based line and UTF-16 column.
type JSONPos struct {
	Line int `json:"line"`
	Col  int `json:"col"`
}

// JSONRange is a source range in JSON form.
type JSONRange struct {
	Start JSONPos `json:"start"`
	End   JSONPos `json:"end"`
}

// JSONRelated is Related in JSON form.
type JSONRelated struct {
	File    string    `json:"file"`
	Range   JSONRange `json:"range"`
	Message string    `json:"message"`
}

// JSONEdit is Edit in JSON form.
type JSONEdit struct {
	Range JSONRange `json:"range"`
	Text  string    `json:"text"`
}

// JSONFix is Fix in JSON form.
type JSONFix struct {
	Title string     `json:"title"`
	Edits []JSONEdit `json:"edits"`
}

// JSONDiagnostic is the wire form (spec section 4.2). Args is never null: {} when empty.
type JSONDiagnostic struct {
	Code     string            `json:"code"`
	Severity string            `json:"severity"`
	File     string            `json:"file"`
	Range    JSONRange         `json:"range"`
	Message  string            `json:"message"`
	Args     map[string]string `json:"args"`
	Related  []JSONRelated     `json:"related,omitempty"`
	Fixes    []JSONFix         `json:"fixes,omitempty"`
}

func spanFile(fs *source.FileSet, s source.Span) string {
	if !s.IsValid() {
		return ""
	}
	return fs.Path(s.Start.File)
}

// RangeJSON converts a span; no location gives 1:1-1:1, and an invalid End is replaced by Start.
func RangeJSON(s source.Span) JSONRange {
	if !s.IsValid() {
		return JSONRange{Start: JSONPos{Line: 1, Col: 1}, End: JSONPos{Line: 1, Col: 1}}
	}
	end := s.End
	if !end.IsValid() {
		end = s.Start
	}
	return JSONRange{Start: JSONPos{Line: s.Start.Line, Col: s.Start.Col}, End: JSONPos{Line: end.Line, Col: end.Col}}
}

// ToJSON converts d. No location gives file "" and range 1:1-1:1.
func ToJSON(fs *source.FileSet, d Diagnostic) JSONDiagnostic {
	args := make(map[string]string, len(d.Args))
	for k, v := range d.Args {
		args[k] = v
	}
	j := JSONDiagnostic{
		Code:     string(d.Code),
		Severity: d.Severity.String(),
		File:     spanFile(fs, d.Span),
		Range:    RangeJSON(d.Span),
		Message:  d.Message,
		Args:     args,
	}
	for _, r := range d.Related {
		j.Related = append(j.Related, JSONRelated{File: spanFile(fs, r.Span), Range: RangeJSON(r.Span), Message: r.Message})
	}
	for _, f := range d.Fixes {
		jf := JSONFix{Title: f.Title, Edits: []JSONEdit{}}
		for _, e := range f.Edits {
			jf.Edits = append(jf.Edits, JSONEdit{Range: RangeJSON(e.Span), Text: e.Text})
		}
		j.Fixes = append(j.Fixes, jf)
	}
	return j
}
```

File: `internal/wasbas/diag/catalog.go`
```go
package diag

// Catalog is the WasBas diagnostic catalog (Part 0 section 4.2), verbatim and in order.
// Codes are stable forever: never renumber or reword an entry.
var Catalog = []Entry{
	entry("WB1001", Error, "Invalid character '{char}'"),
	entry("WB1002", Error, "Unterminated string literal"),
	entry("WB1003", Error, "Malformed number literal '{text}'"),
	entry("WB1004", Error, "Number literal '{text}' does not fit in {type}"),
	entry("WB1005", Error, "Unterminated block comment"),
	entry("WB1006", Error, "Unknown metacommand '{name}'"),
	entry("WB1007", Error, "The line continuation '_' must be the last character on the line"),
	entry("WB1010", Error, "Expected {expected}, found {found}"),
	entry("WB1011", Error, "{found} cannot start a statement"),
	entry("WB1012", Error, "Expected end of statement, found {found}"),
	entry("WB1013", Error, "'{opener}' is missing its '{closer}'"),
	entry("WB1014", Error, "'{closer}' has no matching '{opener}'"),
	entry("WB1015", Error, "'Next {found}' does not match 'For {expected}'"),
	entry("WB1016", Error, "A Do loop cannot have a condition at both Do and Loop"),
	entry("WB1017", Error, "'Case Else' must be the last Case"),
	entry("WB1018", Error, "'{clause}' cannot follow 'Else'"),
	entry("WB1019", Error, "'{kind}' is not allowed inside a procedure"),
	entry("WB1020", Error, "'Exit {kind}' is not inside a {kind} block"),
	entry("WB1021", Error, "'Continue {kind}' is not inside a {kind} loop"),
	entry("WB1022", Error, "'Return' in a Sub cannot have a value"),
	entry("WB1023", Error, "'Return' in a Function needs a value"),
	entry("WB1024", Error, "'Return' is only allowed inside a Sub or Function"),
	entry("WB1025", Error, "Unknown option '{name}'"),
	entry("WB1026", Error, "Option statements must come before all other statements"),
	entry("WB1027", Error, "'{kind}' cannot be used in a single-line If"),
	entry("WB1028", Error, "'Case' is only allowed inside 'Select Case'"),
	entry("WB1029", Error, "TYPE field '{name}' needs 'As <type>'"),
	entry("WB2001", Error, "'{name}' is not declared"),
	entry("WB2002", Error, "'{name}' is already declared in this scope"),
	entry("WB2003", Error, "'{name}' cannot be assigned"),
	entry("WB2004", Error, "'{name}' is not a Sub or Function"),
	entry("WB2005", Error, "Sub '{name}' does not return a value"),
	entry("WB2006", Error, "Unknown type '{name}'"),
	entry("WB2007", Error, "Label '{name}' is not defined"),
	entry("WB2008", Error, "Label '{name}' is already defined"),
	entry("WB2009", Error, "'{name}' needs a type: add 'As <type>' or an initializer"),
	entry("WB2010", Error, "'{name}' expects {expected} argument(s) but got {got}"),
	entry("WB2011", Error, "No overload of '{name}' accepts ({args})"),
	entry("WB2012", Error, "Parameter '{name}' must be Optional because an earlier parameter is Optional"),
	entry("WB2013", Error, "Optional parameter '{name}' needs a constant default value"),
	entry("WB2014", Error, "{what} needs a variable, array element or field"),
	entry("WB2015", Error, "ByRef argument for '{param}' must have type {to}, found {from}"),
	entry("WB2016", Error, "'Static' is only allowed inside a Sub or Function"),
	entry("WB2101", Error, "Type mismatch: cannot convert {from} to {to}"),
	entry("WB2102", Error, "Operator '{op}' is not defined for {left} and {right}"),
	entry("WB2103", Error, "Operator '{op}' is not defined for {type}"),
	entry("WB2104", Error, "Type mismatch: cannot assign {from} to {to}"),
	entry("WB2105", Error, "Converting {from} to {to} may lose data; use {fn}"),
	entry("WB2106", Error, "A condition must be Boolean or numeric, found {type}"),
	entry("WB2107", Error, "'{name}' is not an array"),
	entry("WB2108", Error, "'{name}' has {expected} dimension(s) but {got} subscript(s) were given"),
	entry("WB2109", Error, "Array bounds of TYPE field '{name}' must be constant"),
	entry("WB2110", Error, "TYPE '{type}' has no field '{field}'"),
	entry("WB2111", Error, "'.' needs a TYPE value, found {type}"),
	entry("WB2112", Error, "A constant expression is required"),
	entry("WB2113", Error, "Constant value does not fit in {type}"),
	entry("WB2114", Error, "Division by zero in a constant expression"),
	entry("WB2115", Error, "The For loop variable must be a numeric variable"),
	entry("WB2116", Error, "'{name}' has fixed bounds and cannot be ReDim'd"),
	entry("WB2117", Error, "ReDim cannot change the number of dimensions of '{name}' from {from} to {to}"),
	entry("WB2118", Error, "TYPE '{name}' cannot contain itself"),
	entry("WB3001", Warning, "Variable '{name}' is declared but never used"),
	entry("WB3002", Warning, "Unreachable code"),
	entry("WB3003", Warning, "Function '{name}' does not return a value on all code paths"),
	entry("WB3101", Warning, "Implicit conversion from {from} to {to} rounds to the nearest even integer"),
	entry("WB3204", Warning, "'{name}' is passed ByRef to '{proc}' and is also used there or passed twice; copy-in/copy-out may differ from QBasic"),
	entry("WB4001", Error, "'{feature}' is not supported in this version of WasBas"),
	entry("WB5001", Error, "Blocks are nested deeper than {limit}"),
	entry("WB5002", Error, "Expression is nested deeper than {limit}"),
	entry("WB5003", Error, "Source is larger than {limit} bytes"),
	entry("WB5004", Error, "Line {line} is longer than {limit} characters"),
	entry("WB5005", Error, "The project has more than {limit} files"),
	entry("WB5006", Error, "Compilation took longer than {limit} ms"),
	entry("WB5007", Error, "The compiled program is larger than {limit} bytes"),
	entry("WB6002", Error, "wasbas.json is invalid: {detail}"),
	entry("WB6003", Warning, "wasbas.json: unknown field '{field}'"),
	entry("WB6004", Error, "Entry file '{path}' was not found"),
	entry("WB9001", Error, "Internal compiler error: {detail}. Please report this bug."),
	entry("WB9002", Error, "Internal compiler error: IR verification failed after {pass}: {detail}. Please report this bug."),
	entry("WB9003", Error, "Internal compiler error: wasm validation failed: {detail}. Please report this bug."),
}

func entry(code Code, sev Severity, tmpl string) Entry {
	return Entry{Code: code, Severity: sev, Template: tmpl, Args: placeholders(tmpl)}
}
```

File: `internal/wasbas/diag/runtime.go`
```go
package diag

import "strconv"

// RuntimeMessage returns the English text of a runtime error number; an unknown
// number gives "Runtime error <n>". core.js carries the identical table.
func RuntimeMessage(number int) string {
	switch number {
	case 3:
		return "Return without GoSub"
	case 4:
		return "Out of DATA"
	case 5:
		return "Illegal function call"
	case 6:
		return "Overflow"
	case 7:
		return "Out of memory"
	case 9:
		return "Subscript out of range"
	case 11:
		return "Division by zero"
	case 13:
		return "Type mismatch"
	case 28:
		return "Out of stack space"
	case 52:
		return "Bad file name or number"
	case 53:
		return "File not found"
	case 62:
		return "Input past end of file"
	case 91:
		return "Object variable not set"
	}
	return "Runtime error " + strconv.Itoa(number)
}
```

- [ ] **Step 4: Run the tests and watch them pass.**

```bash
go test ./internal/wasbas/diag/ -count=1
```
Expected: `ok  	aurago/internal/wasbas/diag`

- [ ] **Step 5: Check formatting and vet.**

```bash
gofmt -l internal/wasbas/diag
go vet ./internal/wasbas/diag/
```
Expected: no output.

- [ ] **Step 6: Commit.**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): diagnostics, catalog and runtime messages" -- internal/wasbas/diag/diag.go internal/wasbas/diag/catalog.go internal/wasbas/diag/runtime.go internal/wasbas/diag/diag_test.go internal/wasbas/diag/catalog_test.go
```

---

### Task A3: lexer

**Files:**
- Create: `internal/wasbas/lexer/token.go`, `internal/wasbas/lexer/lexer.go`, `internal/wasbas/lexer/number.go`
- Test: `internal/wasbas/lexer/lexer_test.go`

- [ ] **Step 1: Write the failing test.**

File: `internal/wasbas/lexer/lexer_test.go`
```go
package lexer

import (
	"fmt"
	"strings"
	"testing"

	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/source"
)

func lex(src string) ([]Token, []diag.Diagnostic) {
	return Tokenize(source.NewFileSet().Add("t.bas", src))
}

func kinds(toks []Token) string {
	parts := make([]string, len(toks))
	for i, tk := range toks {
		parts[i] = tk.Kind.String()
	}
	return strings.Join(parts, " ")
}

func codes(ds []diag.Diagnostic) string {
	parts := make([]string, len(ds))
	for i, d := range ds {
		parts[i] = fmt.Sprintf("%s@%d:%d", d.Code, d.Span.Start.Line, d.Span.Start.Col)
	}
	return strings.Join(parts, " ")
}

func TestKindNames(t *testing.T) {
	if got := Kind(len(kindNames) - 1); got != keywordEnd {
		t.Fatalf("kindNames has %d entries, want %d", len(kindNames), int(keywordEnd)+1)
	}
	want := map[Kind]string{IDENT: "IDENT", METACMD: "METACMD", DOT: ".", BACKSLASH: "\x5c", CATASSIGN: "&=", AND: "AND", END: "END", IS: "IS", OPTIONAL: "OPTIONAL", SHARED: "SHARED", UNTIL: "UNTIL", XOR: "XOR"}
	for k, s := range want {
		if k.String() != s {
			t.Errorf("Kind %d String() = %q, want %q", int(k), k.String(), s)
		}
	}
	if k, ok := Keyword("ElseIf"); !ok || k != ELSEIF || !k.IsKeyword() {
		t.Errorf("Keyword(ElseIf) = %v, %v", k, ok)
	}
	if _, ok := Keyword("Integer"); ok {
		t.Error("Integer must not be a keyword")
	}
}

func TestTokenizeBasic(t *testing.T) {
	toks, ds := lex("Dim x As Integer = &HFF\nPrint x; \"a\"\"b\"\n")
	if len(ds) != 0 {
		t.Fatalf("diagnostics: %s", codes(ds))
	}
	if got, want := kinds(toks), "DIM IDENT AS IDENT = INT NEWLINE PRINT IDENT ; STRING NEWLINE EOF"; got != want {
		t.Fatalf("kinds = %q, want %q", got, want)
	}
	if toks[5].Text != "&HFF" || toks[3].Text != "Integer" {
		t.Errorf("texts = %q, %q", toks[5].Text, toks[3].Text)
	}
	s := toks[10]
	if s.Text != "a\"b" || s.Span.Start.Line != 2 || s.Span.Start.Col != 10 || s.Span.End.Col != 16 {
		t.Errorf("string token = %+v", s)
	}
	if toks[6].Span.Start.Col != 24 || toks[12].Span.Start.Line != 3 {
		t.Errorf("newline/eof positions = %+v / %+v", toks[6].Span, toks[12].Span)
	}
}

func TestFormatTokens(t *testing.T) {
	toks, _ := lex("x = 1")
	want := "1:1 IDENT \"x\"\n1:3 = \"=\"\n1:5 INT \"1\"\n1:6 EOF \"\"\n"
	if got := FormatTokens(toks); got != want {
		t.Fatalf("FormatTokens =\n%s\nwant\n%s", got, want)
	}
}

func TestKeywordsAndSuffixes(t *testing.T) {
	toks, ds := lex("dIM WHILE wend AndAlso Mid$(s) a% b! c#")
	if len(ds) != 0 {
		t.Fatalf("diagnostics: %s", codes(ds))
	}
	if got, want := kinds(toks), "DIM WHILE WEND ANDALSO IDENT ( IDENT ) IDENT IDENT IDENT EOF"; got != want {
		t.Fatalf("kinds = %q, want %q", got, want)
	}
	if toks[0].Text != "dIM" {
		t.Errorf("keyword text = %q", toks[0].Text)
	}
	if toks[4].Text != "Mid" || toks[4].Suffix != '$' || toks[4].Span.End.Col != 28 {
		t.Errorf("Mid$ token = %+v", toks[4])
	}
	if toks[8].Suffix != '%' || toks[9].Suffix != '!' || toks[10].Suffix != '#' {
		t.Errorf("suffixes = %q %q %q", toks[8].Suffix, toks[9].Suffix, toks[10].Suffix)
	}
}

func TestNumbers(t *testing.T) {
	cases := []struct {
		src    string
		kind   Kind
		text   string
		suffix byte
		diag   string
	}{
		{"123", INT, "123", 0, ""},
		{"1_000", INT, "1_000", 0, ""},
		{"&HFF&", INT, "&HFF", '&', ""},
		{"&b1010", INT, "&b1010", 0, ""},
		{"7%", INT, "7", '%', ""},
		{"1.5", FLOAT, "1.5", 0, ""},
		{".5", FLOAT, ".5", 0, ""},
		{"1e-3", FLOAT, "1e-3", 0, ""},
		{"1.5D3", FLOAT, "1.5D3", 0, ""},
		{"2!", FLOAT, "2", '!', ""},
		{"3#", FLOAT, "3", '#', ""},
		{"9223372036854775808", INT, "9223372036854775808", 0, ""},
		{"1e", INT, "1e", 0, "WB1003@1:1"},
		{"&HG1", INT, "&HG1", 0, "WB1003@1:1"},
		{"&O19", INT, "&O19", 0, "WB1003@1:1"},
		{"1_", INT, "1_", 0, "WB1003@1:1"},
		{"1.5%", FLOAT, "1.5", '%', "WB1003@1:1"},
		{"99999999999999999999", INT, "99999999999999999999", 0, "WB1004@1:1"},
		{"2147483649%", INT, "2147483649", '%', "WB1004@1:1"},
		{"1e999", FLOAT, "1e999", 0, "WB1004@1:1"},
		{"5@", INT, "5", 0, "WB1001@1:2"},
	}
	for _, c := range cases {
		toks, ds := lex(c.src)
		if len(toks) != 2 || toks[1].Kind != EOF {
			t.Errorf("%q: tokens = %s", c.src, kinds(toks))
			continue
		}
		tk := toks[0]
		if tk.Kind != c.kind || tk.Text != c.text || tk.Suffix != c.suffix {
			t.Errorf("%q: got %s %q suffix %q, want %s %q suffix %q", c.src, tk.Kind, tk.Text, tk.Suffix, c.kind, c.text, c.suffix)
		}
		if got := codes(ds); got != c.diag {
			t.Errorf("%q: diagnostics %q, want %q", c.src, got, c.diag)
		}
	}
	_, ds := lex("2147483649%")
	if len(ds) != 1 || ds[0].Message != "Number literal '2147483649%' does not fit in Integer" {
		t.Errorf("WB1004 message = %+v", ds)
	}
}

func TestLiteralValues(t *testing.T) {
	ints := []struct {
		text string
		want uint64
		ok   bool
	}{
		{"&HFFFFFFFF", 4294967295, true},
		{"1_000", 1000, true},
		{"&o17", 15, true},
		{"&H", 0, false},
	}
	for _, c := range ints {
		if v, ok := IntValue(c.text); v != c.want || ok != c.ok {
			t.Errorf("IntValue(%q) = %d, %v; want %d, %v", c.text, v, ok, c.want, c.ok)
		}
	}
	floats := []struct {
		text string
		want float64
	}{
		{"1.5D3", 1500},
		{".5", 0.5},
		{"2", 2},
		{"1_0.25", 10.25},
	}
	for _, c := range floats {
		if v, ok := FloatValue(c.text); v != c.want || !ok {
			t.Errorf("FloatValue(%q) = %v, %v; want %v", c.text, v, ok, c.want)
		}
	}
}

func TestAmpersand(t *testing.T) {
	cases := []struct{ src, want string }{
		{"1& 2", "INT INT EOF"},
		{"1&\"x\"", "INT & STRING EOF"},
		{"a&b", "IDENT & IDENT EOF"},
		{"s &h", "IDENT & IDENT EOF"},
		{"x = &H1F", "IDENT = INT EOF"},
	}
	for _, c := range cases {
		toks, ds := lex(c.src)
		if got := kinds(toks); got != c.want || len(ds) != 0 {
			t.Errorf("%q: kinds %q (diags %s), want %q", c.src, got, codes(ds), c.want)
		}
	}
	toks, _ := lex("1& 2")
	if toks[0].Suffix != '&' {
		t.Errorf("1& suffix = %q", toks[0].Suffix)
	}
}

func TestComments(t *testing.T) {
	toks, ds := lex("x = 1 ' hi\nREM all\n/' multi\nline '/ y\n")
	if len(ds) != 0 {
		t.Fatalf("diagnostics: %s", codes(ds))
	}
	if got, want := kinds(toks), "IDENT = INT NEWLINE NEWLINE NEWLINE IDENT NEWLINE EOF"; got != want {
		t.Fatalf("kinds = %q, want %q", got, want)
	}
	if p := toks[6].Span.Start; p.Line != 4 || p.Col != 9 {
		t.Errorf("y at %d:%d, want 4:9", p.Line, p.Col)
	}
	toks, ds = lex("/' abc")
	if codes(ds) != "WB1005@1:1" || kinds(toks) != "EOF" {
		t.Errorf("unterminated block comment: %s / %s", codes(ds), kinds(toks))
	}
}

func TestContinuation(t *testing.T) {
	toks, ds := lex("Print 1, _\n  2\n")
	if got := kinds(toks); got != "PRINT INT , INT NEWLINE EOF" || len(ds) != 0 {
		t.Fatalf("explicit continuation: %q %s", got, codes(ds))
	}
	if p := toks[3].Span.Start; p.Line != 2 || p.Col != 3 {
		t.Errorf("continued token at %d:%d, want 2:3", p.Line, p.Col)
	}
	toks, _ = lex("f(1,\n2)\nx")
	if got := kinds(toks); got != "IDENT ( INT , INT ) NEWLINE IDENT EOF" {
		t.Errorf("implicit continuation: %q", got)
	}
	toks, ds = lex("x = 1 _ 2")
	if codes(ds) != "WB1007@1:7" || kinds(toks) != "IDENT = INT INT EOF" {
		t.Errorf("bad continuation: %s / %s", codes(ds), kinds(toks))
	}
}

func TestStringsAndInvalidCharacters(t *testing.T) {
	toks, ds := lex("\"abc\nx")
	if codes(ds) != "WB1002@1:1" || kinds(toks) != "STRING NEWLINE IDENT EOF" || toks[0].Text != "abc" {
		t.Errorf("unterminated string: %s / %s / %q", codes(ds), kinds(toks), toks[0].Text)
	}
	toks, ds = lex("x = 1 ~ 2")
	if codes(ds) != "WB1001@1:7" || kinds(toks) != "IDENT = INT INT EOF" {
		t.Fatalf("invalid character: %s / %s", codes(ds), kinds(toks))
	}
	if ds[0].Message != "Invalid character '~'" {
		t.Errorf("message = %q", ds[0].Message)
	}
}

func TestMetacommands(t *testing.T) {
	toks, ds := lex("'$DYNAMIC\nx = 1 '$FOO\n'$foo: 1\n'$DIALECT: QB\n")
	if got, want := kinds(toks), "METACMD NEWLINE IDENT = INT NEWLINE NEWLINE METACMD NEWLINE EOF"; got != want {
		t.Fatalf("kinds = %q, want %q", got, want)
	}
	if codes(ds) != "WB1006@3:1" || ds[0].Message != "Unknown metacommand '$foo'" {
		t.Errorf("diagnostics = %s %+v", codes(ds), ds)
	}
	if toks[0].Text != "$DYNAMIC" || toks[7].Text != "$DIALECT: QB" {
		t.Errorf("metacommand texts = %q, %q", toks[0].Text, toks[7].Text)
	}
}

func TestUTF16Columns(t *testing.T) {
	toks, ds := lex("s = \"" + string(rune(0x1F600)) + "\" : t = 1")
	if len(ds) != 0 {
		t.Fatalf("diagnostics: %s", codes(ds))
	}
	if toks[2].Kind != STRING || toks[2].Span.End.Col != 9 || toks[2].Span.End.Offset != 8 {
		t.Errorf("string span = %+v", toks[2].Span)
	}
	if toks[3].Kind != COLON || toks[3].Span.Start.Col != 10 {
		t.Errorf("colon = %+v", toks[3])
	}
}

func TestOperators(t *testing.T) {
	toks, ds := lex("a <> b <= c >= d += e \x5c= f &= g ^ h ? i")
	want := "IDENT <> IDENT <= IDENT >= IDENT += IDENT \x5c= IDENT &= IDENT ^ IDENT PRINT IDENT EOF"
	if got := kinds(toks); got != want || len(ds) != 0 {
		t.Fatalf("kinds = %q (diags %s), want %q", got, codes(ds), want)
	}
	if toks[15].Text != "?" {
		t.Errorf("? text = %q", toks[14].Text)
	}
}
```

- [ ] **Step 2: Run the test and watch it fail.**

```bash
go test ./internal/wasbas/lexer/ -count=1
```
Expected: the build fails with errors such as `undefined: Tokenize` and `undefined: Kind`.

- [ ] **Step 3: Implement the token kinds.**

File: `internal/wasbas/lexer/token.go`
```go
// Package lexer turns WasBas source text into tokens.
package lexer

import (
	"fmt"
	"strings"

	"aurago/internal/wasbas/source"
)

// Kind is a token kind. Keywords lie strictly between keywordBeg and keywordEnd.
type Kind uint16

// Token kinds. String() returns the matching kindNames entry: "EOF", "NEWLINE",
// "IDENT", "INT", "FLOAT", "STRING", "METACMD", operator spellings ("+", "<=",
// "+=") and keyword names in upper case. The order here and in kindNames must match.
const (
	EOF Kind = iota
	NEWLINE
	IDENT
	INT
	FLOAT
	STRING
	METACMD
	PLUS
	MINUS
	STAR
	SLASH
	BACKSLASH
	CARET
	AMP
	EQ
	NE
	LT
	LE
	GT
	GE
	LPAREN
	RPAREN
	COMMA
	SEMI
	COLON
	DOT
	ADDASSIGN
	SUBASSIGN
	MULASSIGN
	DIVASSIGN
	INTDIVASSIGN
	POWASSIGN
	CATASSIGN
	keywordBeg
	AND
	ANDALSO
	AS
	BYREF
	BYVAL
	CALL
	CASE
	CLASS
	CONST
	CONTINUE
	DATA
	DIM
	DO
	ELSE
	ELSEIF
	END
	ENUM
	EQV
	ERASE
	EXIT
	FALSE
	FOR
	FUNCTION
	GOSUB
	GOTO
	IF
	IMP
	IMPORT
	INPUT
	IS
	LET
	LINE
	LINEINPUT
	LOOP
	MOD
	NEXT
	NOT
	ON
	OPTION
	OPTIONAL
	OR
	ORELSE
	PRESERVE
	PRINT
	READ
	REDIM
	RESTORE
	RETURN
	SELECT
	SHARED
	STATIC
	STEP
	STOP
	SUB
	THEN
	TO
	TRUE
	TRY
	TYPE
	UNTIL
	WEND
	WHILE
	XOR
	keywordEnd
)

var kindNames = []string{
	"EOF", "NEWLINE", "IDENT", "INT", "FLOAT", "STRING", "METACMD",
	"+", "-", "*", "/", "\x5c", "^", "&",
	"=", "<>", "<", "<=", ">", ">=",
	"(", ")", ",", ";", ":", ".",
	"+=", "-=", "*=", "/=", "\x5c=", "^=", "&=",
	"",
	"AND", "ANDALSO", "AS", "BYREF", "BYVAL", "CALL", "CASE", "CLASS", "CONST", "CONTINUE",
	"DATA", "DIM", "DO", "ELSE", "ELSEIF", "END", "ENUM", "EQV", "ERASE", "EXIT",
	"FALSE", "FOR", "FUNCTION", "GOSUB", "GOTO", "IF", "IMP", "IMPORT", "INPUT", "IS",
	"LET", "LINE", "LINEINPUT", "LOOP", "MOD", "NEXT", "NOT", "ON", "OPTION", "OPTIONAL",
	"OR", "ORELSE", "PRESERVE", "PRINT", "READ", "REDIM", "RESTORE", "RETURN", "SELECT", "SHARED",
	"STATIC", "STEP", "STOP", "SUB", "THEN", "TO", "TRUE", "TRY", "TYPE", "UNTIL",
	"WEND", "WHILE", "XOR",
	"",
}

// String returns the kind name ("IDENT", "<=", "DIM", ...).
func (k Kind) String() string {
	if int(k) < len(kindNames) && kindNames[k] != "" {
		return kindNames[k]
	}
	return fmt.Sprintf("Kind(%d)", int(k))
}

// IsKeyword reports whether k is a reserved word.
func (k Kind) IsKeyword() bool { return k > keywordBeg && k < keywordEnd }

var keywords = buildKeywords()

func buildKeywords() map[string]Kind {
	m := make(map[string]Kind, int(keywordEnd-keywordBeg))
	for k := keywordBeg + 1; k < keywordEnd; k++ {
		m[strings.ToLower(kindNames[k])] = k
	}
	return m
}

// Keyword returns the keyword kind of word (case-insensitive).
func Keyword(word string) (Kind, bool) {
	k, ok := keywords[strings.ToLower(word)]
	return k, ok
}

// Token is one lexical token. Text is the source text as written (keywords keep
// their spelling; strings hold the decoded value; numbers exclude the suffix;
// METACMD holds the comment text after the quote, trimmed). Suffix is 0 or one of
// '%', '&', '!', '#', '$'; Span covers the suffix.
type Token struct {
	Kind   Kind
	Span   source.Span
	Text   string
	Suffix byte
}

// FormatTokens writes one line per token: "<line>:<col> <KIND> <text quoted with %q>".
func FormatTokens(toks []Token) string {
	var b strings.Builder
	for _, t := range toks {
		fmt.Fprintf(&b, "%d:%d %s %q\n", t.Span.Start.Line, t.Span.Start.Col, t.Kind, t.Text)
	}
	return b.String()
}
```

- [ ] **Step 4: Implement the scanner.**

File: `internal/wasbas/lexer/lexer.go`
```go
package lexer

import (
	"fmt"
	"strings"
	"unicode"
	"unicode/utf8"

	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/source"
)

// Tokenize scans f. The result always ends with an EOF token. Comments and line
// continuations produce no tokens. A NEWLINE token ends each line, except inside
// open parentheses; a block comment that spans lines yields one zero-width NEWLINE.
func Tokenize(f *source.File) ([]Token, []diag.Diagnostic) {
	lx := &lexer{f: f, src: f.Text, lineStart: true}
	lx.run()
	return lx.toks, lx.diags
}

type lexer struct {
	f         *source.File
	src       string
	pos       int
	depth     int
	lineStart bool
	toks      []Token
	diags     []diag.Diagnostic
}

func (lx *lexer) run() {
	for lx.pos < len(lx.src) {
		c := lx.src[lx.pos]
		switch {
		case c == ' ' || c == '\t':
			lx.pos++
		case c == '\n' || c == '\r':
			lx.newline()
		case c == '\'':
			lx.lineComment()
		case c == '/' && lx.at(lx.pos+1) == '\'':
			lx.blockComment()
		case c == '"':
			lx.stringLit()
		case isDigit(c) || (c == '.' && isDigit(lx.at(lx.pos+1))):
			lx.number()
		case c == '&' && isBaseLetter(lx.at(lx.pos+1)) && isBasedChar(lx.at(lx.pos+2)):
			lx.basedNumber()
		case c == '_' && !identRuneAt(lx.src, lx.pos+1):
			lx.underscore()
		case identStartAt(lx.src, lx.pos):
			lx.ident()
		default:
			lx.punct()
		}
	}
	lx.emit(EOF, lx.pos, lx.pos, "", 0)
}

func (lx *lexer) at(i int) byte {
	if i < len(lx.src) {
		return lx.src[i]
	}
	return 0
}

func (lx *lexer) emit(k Kind, start, end int, text string, suffix byte) {
	lx.toks = append(lx.toks, Token{Kind: k, Span: lx.f.SpanAt(start, end), Text: text, Suffix: suffix})
	if k != NEWLINE {
		lx.lineStart = false
	}
}

func (lx *lexer) errorAt(start, end int, code diag.Code, kv ...string) {
	lx.diags = append(lx.diags, diag.New(code, lx.f.SpanAt(start, end), kv...))
}

func (lx *lexer) newline() {
	start := lx.pos
	lx.pos++
	if lx.src[start] == '\r' && lx.at(lx.pos) == '\n' {
		lx.pos++
	}
	lx.lineStart = true
	if lx.depth == 0 {
		lx.emit(NEWLINE, start, lx.pos, lx.src[start:lx.pos], 0)
	}
}

func (lx *lexer) lineEnd(i int) int {
	for i < len(lx.src) && lx.src[i] != '\n' && lx.src[i] != '\r' {
		i++
	}
	return i
}

func (lx *lexer) lineComment() {
	start := lx.pos
	end := lx.lineEnd(start)
	body := lx.src[start+1 : end]
	if lx.lineStart && strings.HasPrefix(body, "$") {
		lx.metacommand(start, end, body)
	}
	lx.pos = end
}

// metacommand handles a "'$NAME ..." comment that stands alone on its line.
func (lx *lexer) metacommand(start, end int, body string) {
	n := 1
	for n < len(body) && isASCIILetter(body[n]) {
		n++
	}
	switch strings.ToUpper(body[:n]) {
	case "$DIALECT", "$DYNAMIC", "$STATIC":
		lx.emit(METACMD, start, end, strings.TrimSpace(body), 0)
	default:
		lx.errorAt(start, end, "WB1006", "name", body[:n])
	}
}

func (lx *lexer) blockComment() {
	start := lx.pos
	rel := strings.Index(lx.src[start+2:], "'/")
	if rel < 0 {
		lx.errorAt(start, start+2, "WB1005")
		lx.pos = len(lx.src)
		return
	}
	end := start + 2 + rel + 2
	multi := strings.ContainsAny(lx.src[start:end], "\r\n")
	lx.pos = end
	if multi && lx.depth == 0 {
		lx.emit(NEWLINE, end, end, "", 0)
	}
	lx.lineStart = false
}

func (lx *lexer) stringLit() {
	start := lx.pos
	var b strings.Builder
	i := start + 1
	for {
		if i >= len(lx.src) || lx.src[i] == '\n' || lx.src[i] == '\r' {
			lx.errorAt(start, i, "WB1002")
			break
		}
		if lx.src[i] == '"' {
			if lx.at(i+1) == '"' {
				b.WriteByte('"')
				i += 2
				continue
			}
			i++
			break
		}
		b.WriteByte(lx.src[i])
		i++
	}
	lx.pos = i
	lx.emit(STRING, start, i, b.String(), 0)
}

// underscore handles a standalone '_': a line continuation when only blanks
// follow it on the line, otherwise WB1007.
func (lx *lexer) underscore() {
	j := lx.pos + 1
	for j < len(lx.src) && (lx.src[j] == ' ' || lx.src[j] == '\t') {
		j++
	}
	if j < len(lx.src) && lx.src[j] != '\n' && lx.src[j] != '\r' {
		lx.errorAt(lx.pos, lx.pos+1, "WB1007")
		lx.pos++
		return
	}
	if j < len(lx.src) {
		j++
		if lx.src[j-1] == '\r' && lx.at(j) == '\n' {
			j++
		}
	}
	lx.pos = j
}

func (lx *lexer) ident() {
	start := lx.pos
	i := start
	for identRuneAt(lx.src, i) {
		_, size := utf8.DecodeRuneInString(lx.src[i:])
		i += size
	}
	word := lx.src[start:i]
	lower := strings.ToLower(word)
	if lower == "rem" {
		lx.pos = lx.lineEnd(i)
		return
	}
	if k, ok := keywords[lower]; ok {
		lx.pos = i
		lx.emit(k, start, i, word, 0)
		return
	}
	var suffix byte
	if c := lx.at(i); c == '$' || c == '%' || c == '!' || c == '#' {
		suffix = c
		i++
	}
	lx.pos = i
	lx.emit(IDENT, start, i, word, suffix)
}

var twoCharOps = map[string]Kind{"<>": NE, "<=": LE, ">=": GE, "+=": ADDASSIGN, "-=": SUBASSIGN, "*=": MULASSIGN, "/=": DIVASSIGN, "\x5c=": INTDIVASSIGN, "^=": POWASSIGN, "&=": CATASSIGN}

var oneCharOps = map[byte]Kind{'+': PLUS, '-': MINUS, '*': STAR, '/': SLASH, '\x5c': BACKSLASH, '^': CARET, '&': AMP, '=': EQ, '<': LT, '>': GT, '(': LPAREN, ')': RPAREN, ',': COMMA, ';': SEMI, ':': COLON, '.': DOT, '?': PRINT}

func (lx *lexer) punct() {
	start := lx.pos
	if start+2 <= len(lx.src) {
		if k, ok := twoCharOps[lx.src[start:start+2]]; ok {
			lx.pos += 2
			lx.emit(k, start, lx.pos, lx.src[start:lx.pos], 0)
			return
		}
	}
	if k, ok := oneCharOps[lx.src[start]]; ok {
		lx.pos++
		switch k {
		case LPAREN:
			lx.depth++
		case RPAREN:
			if lx.depth > 0 {
				lx.depth--
			}
		}
		lx.emit(k, start, lx.pos, lx.src[start:lx.pos], 0)
		return
	}
	r, size := utf8.DecodeRuneInString(lx.src[start:])
	lx.errorAt(start, start+size, "WB1001", "char", charName(r))
	lx.pos += size
}

func charName(r rune) string {
	if r < 0x20 || r == 0x7f || r == utf8.RuneError {
		return fmt.Sprintf("U+%04X", r)
	}
	return string(r)
}

func identRuneAt(s string, i int) bool {
	if i >= len(s) {
		return false
	}
	r, _ := utf8.DecodeRuneInString(s[i:])
	return r == '_' || unicode.IsLetter(r) || unicode.IsDigit(r)
}

func identStartAt(s string, i int) bool {
	if i >= len(s) {
		return false
	}
	r, _ := utf8.DecodeRuneInString(s[i:])
	return r == '_' || unicode.IsLetter(r)
}
```

- [ ] **Step 5: Implement number literals.**

File: `internal/wasbas/lexer/number.go`
```go
package lexer

import (
	"math"
	"strconv"
	"strings"
)

// number scans a decimal integer or float literal with an optional suffix.
func (lx *lexer) number() {
	src := lx.src
	start := lx.pos
	i := scanDigits(src, start)
	float, malformed := false, false
	if i < len(src) && src[i] == '.' && !(i+1 < len(src) && isIdentByte(src[i+1]) && !isDigit(src[i+1])) {
		float = true
		i = scanDigits(src, i+1)
	}
	if i < len(src) && isExpLetter(src[i]) {
		j := i + 1
		if j < len(src) && (src[j] == '+' || src[j] == '-') {
			j++
		}
		switch {
		case j < len(src) && isDigit(src[j]):
			float = true
			i = scanDigits(src, j)
		case i+1 >= len(src) || !isIdentByte(src[i+1]):
			malformed = true
			i = j
		}
	}
	text := src[start:i]
	if badUnderscore(text) {
		malformed = true
	}
	suffix, end := numberSuffix(src, i)
	if suffix == '!' || suffix == '#' {
		float = true
	} else if float && suffix != 0 {
		malformed = true
	}
	lx.finishNumber(start, end, text, suffix, float, malformed)
}

// basedNumber scans &H, &O and &B literals (letters and digits up to the first other character).
func (lx *lexer) basedNumber() {
	src := lx.src
	start := lx.pos
	i := start + 2
	for i < len(src) && isBasedChar(src[i]) {
		i++
	}
	text := src[start:i]
	digits := text[2:]
	malformed := strings.HasPrefix(digits, "_") || strings.HasSuffix(digits, "_") ||
		!validDigits(strings.ReplaceAll(digits, "_", ""), baseOf(text[1]))
	suffix, end := numberSuffix(src, i)
	if suffix == '!' || suffix == '#' {
		malformed = true
	}
	lx.finishNumber(start, end, text, suffix, false, malformed)
}

func (lx *lexer) finishNumber(start, end int, text string, suffix byte, float, malformed bool) {
	kind := INT
	if float {
		kind = FLOAT
	}
	lit := lx.src[start:end]
	switch {
	case malformed:
		lx.errorAt(start, end, "WB1003", "text", lit)
	case kind == INT:
		limit, typ := intLimit(strings.HasPrefix(text, "&"), suffix)
		if v, ok := IntValue(text); !ok || v > limit {
			lx.errorAt(start, end, "WB1004", "text", lit, "type", typ)
		}
	default:
		if _, ok := FloatValue(text); !ok {
			lx.errorAt(start, end, "WB1004", "text", lit, "type", "Double")
		}
	}
	lx.pos = end
	lx.emit(kind, start, end, text, suffix)
	if lx.at(end) == '@' {
		lx.errorAt(end, end+1, "WB1001", "char", "@")
		lx.pos = end + 1
	}
}

// intLimit is the largest magnitude an integer literal may have. Decimal literals
// may reach 2^31 or 2^63 so that a leading minus gives the minimum value; sema
// rejects those magnitudes when they are not negated. Based literals stop at MaxInt.
func intLimit(based bool, suffix byte) (uint64, string) {
	if suffix == '%' {
		if based {
			return math.MaxInt32, "Integer"
		}
		return 1 << 31, "Integer"
	}
	if based {
		return math.MaxInt64, "Long"
	}
	return 1 << 63, "Long"
}

// IntValue returns the magnitude of an integer literal text ("123", "1_000",
// "&HFF", "&b1010"); ok is false if the text is malformed or exceeds 64 bits.
func IntValue(text string) (uint64, bool) {
	clean := strings.ReplaceAll(text, "_", "")
	base := 10
	if strings.HasPrefix(clean, "&") {
		if len(clean) < 2 {
			return 0, false
		}
		base = baseOf(clean[1])
		if base == 10 {
			return 0, false
		}
		clean = clean[2:]
	}
	if clean == "" {
		return 0, false
	}
	v, err := strconv.ParseUint(clean, base, 64)
	return v, err == nil
}

// FloatValue returns the correctly rounded float64 of a float literal text
// ("1.5", ".5", "1e-3", "1.5D3", "1_000.5"); ok is false on syntax errors and overflow.
func FloatValue(text string) (float64, bool) {
	clean := strings.Map(func(r rune) rune {
		switch r {
		case '_':
			return -1
		case 'd', 'D':
			return 'e'
		}
		return r
	}, text)
	v, err := strconv.ParseFloat(clean, 64)
	return v, err == nil
}

func numberSuffix(src string, i int) (byte, int) {
	if i >= len(src) {
		return 0, i
	}
	switch c := src[i]; c {
	case '%', '!', '#':
		return c, i + 1
	case '&':
		if ampIsSuffix(src, i) {
			return c, i + 1
		}
	}
	return 0, i
}

// ampIsSuffix reports whether the '&' at src[i], directly after a number, is the
// Long suffix rather than the concatenation operator: it is, unless an operand
// (letter, digit, '_', '"', '(', '&', '.') follows at once.
func ampIsSuffix(src string, i int) bool {
	if i+1 >= len(src) {
		return true
	}
	c := src[i+1]
	return !(isIdentByte(c) || c == '"' || c == '(' || c == '&' || c == '.')
}

func scanDigits(src string, i int) int {
	for i < len(src) && (isDigit(src[i]) || src[i] == '_') {
		i++
	}
	return i
}

// badUnderscore reports a '_' that is not followed by a digit.
func badUnderscore(text string) bool {
	for k := 0; k < len(text); k++ {
		if text[k] == '_' && (k+1 == len(text) || !isDigit(text[k+1])) {
			return true
		}
	}
	return false
}

func validDigits(s string, base int) bool {
	if s == "" {
		return false
	}
	for i := 0; i < len(s); i++ {
		if digitValue(s[i]) >= base {
			return false
		}
	}
	return true
}

func digitValue(c byte) int {
	lc := c | 0x20
	switch {
	case c >= '0' && c <= '9':
		return int(c - '0')
	case lc >= 'a' && lc <= 'f':
		v := lc - 'a'
		return int(v) + 10
	}
	return 99
}

func baseOf(c byte) int {
	switch c | 0x20 {
	case 'h':
		return 16
	case 'o':
		return 8
	case 'b':
		return 2
	}
	return 10
}

func isDigit(c byte) bool {
	return c >= '0' && c <= '9'
}

func isASCIILetter(c byte) bool {
	lc := c | 0x20
	return lc >= 'a' && lc <= 'z'
}

func isIdentByte(c byte) bool {
	return isDigit(c) || isASCIILetter(c) || c == '_' || c >= 0x80
}

func isBasedChar(c byte) bool {
	return isDigit(c) || isASCIILetter(c) || c == '_'
}

func isBaseLetter(c byte) bool {
	return baseOf(c) != 10 && isASCIILetter(c)
}

func isExpLetter(c byte) bool {
	lc := c | 0x20
	return lc == 'e' || lc == 'd'
}
```

- [ ] **Step 6: Run the test and watch it pass.**

```bash
go test ./internal/wasbas/lexer/ -count=1
```
Expected: `ok  	aurago/internal/wasbas/lexer`

- [ ] **Step 7: Check formatting and vet.**

```bash
gofmt -l internal/wasbas/lexer
go vet ./internal/wasbas/lexer/
```
Expected: no output.

- [ ] **Step 8: Commit.**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): lexer with keywords, literals, comments and continuation" -- internal/wasbas/lexer/token.go internal/wasbas/lexer/lexer.go internal/wasbas/lexer/number.go internal/wasbas/lexer/lexer_test.go
```

### Task A4: ast (+ Fprint, Inspect)

**Files:**
- Create: `internal/wasbas/ast/ast.go`, `internal/wasbas/ast/expr.go`, `internal/wasbas/ast/stmt.go`, `internal/wasbas/ast/walk.go`, `internal/wasbas/ast/print.go`
- Test: `internal/wasbas/ast/ast_test.go`

`Fprint` follows Part 0 §8.3 and fixes the remaining details:
- The scalar key is the Go field name with its first letter lower-cased (`name`, `singleLine`, `promptSep`).
- Enums print as their name without the type prefix, in lower case (`BinIntDiv` → `intdiv`, `ModeByRef` → `byref`, `DoPost` → `post`).
- Bytes print as the character.
- Floats use `strconv.FormatFloat(v, 'g', -1, 64)`.
- Fields of type `source.Span` other than the header (`OpSpan`, `HeaderSpan`, `EndSpan`) are not printed, and neither is `File.Source`.
- A nil entry inside a child list prints as the line `nil`.
- `Fprint` does not print a `Diagnostics:` section. It only gets the `*ast.File`, so the parser golden test (A5) appends that section itself.

- [ ] **Step 1: Write the failing test.**

File: `internal/wasbas/ast/ast_test.go`
```go
package ast

import (
	"fmt"
	"strings"
	"testing"

	"aurago/internal/wasbas/source"
)

var (
	_ Expr = (*CallExpr)(nil)
	_ Expr = (*BadExpr)(nil)
	_ Stmt = (*ProcDecl)(nil)
	_ Stmt = (*TypeDecl)(nil)
	_ Stmt = (*LineInputStmt)(nil)
	_ Stmt = (*BadStmt)(nil)
	_ Node = (*CaseItem)(nil)
	_ Node = (*File)(nil)
)

func b(l1, c1, l2, c2 int) Base {
	return Base{S: source.Span{Start: source.Pos{Line: l1, Col: c1}, End: source.Pos{Line: l2, Col: c2}}}
}

func sampleFile() *File {
	x := &Ident{Base: b(1, 5, 1, 6), Name: "x"}
	ty := &TypeRef{Base: b(1, 10, 1, 17), Name: &Ident{Base: b(1, 10, 1, 17), Name: "Integer"}}
	sum := &BinaryExpr{Base: b(1, 20, 1, 25), Op: BinAdd,
		X: &IntLit{Base: b(1, 20, 1, 21), Value: 1, Text: "1"},
		Y: &IntLit{Base: b(1, 24, 1, 25), Value: 2, Text: "2"}}
	dim := &DimStmt{Base: b(1, 1, 1, 25), Vars: []*DimVar{{Base: b(1, 5, 1, 25), Name: x, Type: ty, Init: sum}}}
	pr := &PrintStmt{Base: b(2, 1, 2, 10), Items: []*PrintItem{{Base: b(2, 7, 2, 10),
		Value: &Ident{Base: b(2, 7, 2, 9), Name: "s", Suffix: '$'}, Sep: ';'}}}
	call := &CallStmt{Base: b(3, 1, 3, 13), Name: &Ident{Base: b(3, 1, 3, 7), Name: "Locate"},
		Args: []Expr{nil, &FloatLit{Base: b(3, 10, 3, 13), Value: 2.5, Text: "2.5"}}}
	return &File{Base: b(1, 1, 4, 1), Body: []Stmt{dim, pr, call}}
}

func TestFprint(t *testing.T) {
	var sb strings.Builder
	if err := Fprint(&sb, sampleFile()); err != nil {
		t.Fatal(err)
	}
	want := `File @1:1-4:1
  Body:
    DimStmt @1:1-1:25
      Vars:
        DimVar @1:5-1:25
          Name:
            Ident @1:5-1:6 name="x"
          Type:
            TypeRef @1:10-1:17
              Name:
                Ident @1:10-1:17 name="Integer"
          Init:
            BinaryExpr @1:20-1:25 op=add
              X:
                IntLit @1:20-1:21 value=1 text="1"
              Y:
                IntLit @1:24-1:25 value=2 text="2"
    PrintStmt @2:1-2:10
      Items:
        PrintItem @2:7-2:10 sep=;
          Value:
            Ident @2:7-2:9 name="s" suffix=$
    CallStmt @3:1-3:13
      Name:
        Ident @3:1-3:7 name="Locate"
      Args:
        nil
        FloatLit @3:10-3:13 value=2.5 text="2.5"
`
	if got := sb.String(); got != want {
		t.Fatalf("Fprint =\n%s\nwant\n%s", got, want)
	}
}

func TestFprintScalars(t *testing.T) {
	f := &File{Base: b(1, 1, 1, 30), Body: []Stmt{
		&IfStmt{Base: b(1, 1, 1, 30), Cond: &BoolLit{Base: b(1, 4, 1, 8), Value: true}, SingleLine: true, HasElse: true},
		&ExitStmt{Base: b(1, 1, 1, 9), Kind: BlockFunction},
		&ProcDecl{Base: b(1, 1, 1, 9), Params: []*Param{{Base: b(1, 1, 1, 9), Mode: ModeByRef, Array: true, Rank: 2}}},
	}}
	var sb strings.Builder
	if err := Fprint(&sb, f); err != nil {
		t.Fatal(err)
	}
	want := `File @1:1-1:30
  Body:
    IfStmt @1:1-1:30 hasElse=true singleLine=true
      Cond:
        BoolLit @1:4-1:8 value=true
    ExitStmt @1:1-1:9 kind=function
    ProcDecl @1:1-1:9
      Params:
        Param @1:1-1:9 mode=byref array=true rank=2
`
	if got := sb.String(); got != want {
		t.Fatalf("Fprint =\n%s\nwant\n%s", got, want)
	}
}

func typeNames(n Node, skip func(Node) bool) string {
	var names []string
	Inspect(n, func(m Node) bool {
		names = append(names, strings.TrimPrefix(fmt.Sprintf("%T", m), "*ast."))
		return skip == nil || !skip(m)
	})
	return strings.Join(names, " ")
}

func TestInspectOrderAndSkip(t *testing.T) {
	f := sampleFile()
	want := "File DimStmt DimVar Ident TypeRef Ident BinaryExpr IntLit IntLit PrintStmt PrintItem Ident CallStmt Ident FloatLit"
	if got := typeNames(f, nil); got != want {
		t.Errorf("Inspect order =\n%s\nwant\n%s", got, want)
	}
	skipDim := func(n Node) bool {
		_, ok := n.(*DimStmt)
		return ok
	}
	want = "File DimStmt PrintStmt PrintItem Ident CallStmt Ident FloatLit"
	if got := typeNames(f, skipDim); got != want {
		t.Errorf("Inspect with skip =\n%s\nwant\n%s", got, want)
	}
	loop := &DoStmt{Base: b(1, 1, 3, 10), Test: DoPost, Cond: &BoolLit{Base: b(3, 12, 3, 16)},
		Body: []Stmt{&StopStmt{Base: b(2, 1, 2, 5)}}}
	if got := typeNames(loop, nil); got != "DoStmt StopStmt BoolLit" {
		t.Errorf("post-test Do order = %s", got)
	}
	Inspect(nil, func(Node) bool { t.Fatal("nil must not be visited"); return true })
	var noIdent *Ident
	Inspect(noIdent, func(Node) bool { t.Fatal("typed nil must not be visited"); return true })
}

func TestEnumNames(t *testing.T) {
	cases := []struct{ got, want string }{
		{BinIntDiv.String(), "intdiv"},
		{BinIntDiv.Symbol(), "\x5c"},
		{BinMod.Symbol(), "Mod"},
		{BinOrElse.String(), "orelse"},
		{UnaryNot.String(), "not"},
		{UnaryNeg.Symbol(), "-"},
		{ModeByRef.String(), "byref"},
		{ModeDefault.String(), "default"},
		{AssignConcat.String(), "concat"},
		{CaseRange.String(), "range"},
		{DoPost.String(), "post"},
		{BlockFunction.Title(), "Function"},
		{BlockSelect.String(), "select"},
		{BinaryOp(99).String(), "invalid(99)"},
	}
	for _, c := range cases {
		if c.got != c.want {
			t.Errorf("got %q, want %q", c.got, c.want)
		}
	}
	if AssignIntDiv.Binary() != BinIntDiv || AssignAdd.Binary() != BinAdd || Assign.Binary() != 0 {
		t.Error("AssignOp.Binary is wrong")
	}
}
```

- [ ] **Step 2: Run the test and watch it fail.**

```bash
go test ./internal/wasbas/ast/ -count=1
```
Expected: the build fails with errors such as `undefined: Fprint` and `undefined: Ident`.

- [ ] **Step 3: Implement the core node types and enums.**

File: `internal/wasbas/ast/ast.go`
```go
// Package ast defines the WasBas syntax tree (Part 0 section 4.3).
package ast

import (
	"strconv"

	"aurago/internal/wasbas/source"
)

// Node is any syntax tree node.
type Node interface{ Span() source.Span }

// Expr is an expression node.
type Expr interface {
	Node
	exprNode()
}

// Stmt is a statement node.
type Stmt interface {
	Node
	stmtNode()
}

// Base is embedded in every node.
type Base struct{ S source.Span }

// Span returns the node's source range.
func (b *Base) Span() source.Span { return b.S }

// File is one parsed file. Body holds the top level in source order, including
// *ProcDecl and *TypeDecl.
type File struct {
	Base
	Source *source.File
	Body   []Stmt
}

// UnaryOp is a unary operator.
type UnaryOp uint8

const (
	UnaryNeg UnaryOp = iota + 1
	UnaryPlus
	UnaryNot
)

// BinaryOp is a binary operator. Precedence, high to low (all left-associative):
// ^ ; unary - + ; * / ; \ ; Mod ; + - ; & ; = <> < <= > >= ; Not (unary) ;
// And AndAlso ; Or OrElse ; Xor ; Eqv ; Imp.
type BinaryOp uint8

const (
	BinAdd BinaryOp = iota + 1
	BinSub
	BinMul
	BinDiv
	BinIntDiv
	BinMod
	BinPow
	BinConcat
	BinEq
	BinNe
	BinLt
	BinLe
	BinGt
	BinGe
	BinAnd
	BinOr
	BinXor
	BinEqv
	BinImp
	BinAndAlso
	BinOrElse
)

// ParamMode is the declared passing mode; ModeDefault means ByVal in P1.
type ParamMode uint8

const (
	ModeDefault ParamMode = iota
	ModeByVal
	ModeByRef
)

// AssignOp is "=" or a compound assignment operator.
type AssignOp uint8

const (
	Assign AssignOp = iota + 1
	AssignAdd
	AssignSub
	AssignMul
	AssignDiv
	AssignIntDiv
	AssignPow
	AssignConcat
)

// CaseKind distinguishes "Case 1", "Case 1 To 5" and "Case Is > 3".
type CaseKind uint8

const (
	CaseValue CaseKind = iota + 1
	CaseRange
	CaseIs
)

// DoTest says where a Do loop tests its condition.
type DoTest uint8

const (
	DoNone DoTest = iota
	DoPre
	DoPost
)

// BlockKind names the block an Exit or Continue refers to.
type BlockKind uint8

const (
	BlockFor BlockKind = iota + 1
	BlockDo
	BlockWhile
	BlockSub
	BlockFunction
	BlockSelect
)

var (
	unaryNames    = []string{"", "neg", "plus", "not"}
	unarySymbols  = []string{"", "-", "+", "Not"}
	binaryNames   = []string{"", "add", "sub", "mul", "div", "intdiv", "mod", "pow", "concat", "eq", "ne", "lt", "le", "gt", "ge", "and", "or", "xor", "eqv", "imp", "andalso", "orelse"}
	binarySymbols = []string{"", "+", "-", "*", "/", "\x5c", "Mod", "^", "&", "=", "<>", "<", "<=", ">", ">=", "And", "Or", "Xor", "Eqv", "Imp", "AndAlso", "OrElse"}
	modeNames     = []string{"default", "byval", "byref"}
	assignNames   = []string{"", "assign", "add", "sub", "mul", "div", "intdiv", "pow", "concat"}
	assignBinary  = []BinaryOp{0, 0, BinAdd, BinSub, BinMul, BinDiv, BinIntDiv, BinPow, BinConcat}
	caseNames     = []string{"", "value", "range", "is"}
	doNames       = []string{"none", "pre", "post"}
	blockNames    = []string{"", "for", "do", "while", "sub", "function", "select"}
	blockTitles   = []string{"", "For", "Do", "While", "Sub", "Function", "Select"}
)

func enumName(names []string, i int) string {
	if i >= 0 && i < len(names) && names[i] != "" {
		return names[i]
	}
	return "invalid(" + strconv.Itoa(i) + ")"
}

// String returns "neg", "plus" or "not".
func (op UnaryOp) String() string { return enumName(unaryNames, int(op)) }

// Symbol returns the source spelling ("-", "+", "Not").
func (op UnaryOp) Symbol() string { return enumName(unarySymbols, int(op)) }

// String returns the lower-case name ("add", "intdiv", "andalso", ...).
func (op BinaryOp) String() string { return enumName(binaryNames, int(op)) }

// Symbol returns the source spelling ("+", "\", "Mod", "AndAlso", ...).
func (op BinaryOp) Symbol() string { return enumName(binarySymbols, int(op)) }

// String returns "default", "byval" or "byref".
func (m ParamMode) String() string { return enumName(modeNames, int(m)) }

// String returns "assign", "add", "sub", "mul", "div", "intdiv", "pow" or "concat".
func (op AssignOp) String() string { return enumName(assignNames, int(op)) }

// Binary returns the operator of a compound assignment, or 0 for plain "=".
func (op AssignOp) Binary() BinaryOp {
	if int(op) < len(assignBinary) {
		return assignBinary[op]
	}
	return 0
}

// String returns "value", "range" or "is".
func (k CaseKind) String() string { return enumName(caseNames, int(k)) }

// String returns "none", "pre" or "post".
func (d DoTest) String() string { return enumName(doNames, int(d)) }

// String returns the lower-case block name ("for", "function", ...).
func (k BlockKind) String() string { return enumName(blockNames, int(k)) }

// Title returns the keyword spelling used in messages ("For", "Function", ...).
func (k BlockKind) Title() string { return enumName(blockTitles, int(k)) }
```

- [ ] **Step 4: Implement the expression nodes.**

File: `internal/wasbas/ast/expr.go`
```go
package ast

import "aurago/internal/wasbas/source"

// Ident is a name as written, without its suffix. Suffix is 0 or '$' (P1).
type Ident struct {
	Base
	Name   string
	Suffix byte
}

// IntLit is an integer literal. Value is the magnitude (decimal, &H, &O, &B;
// '_' removed); a minus sign is a UnaryExpr. Suffix is 0, '%', '&', '!' or '#'.
type IntLit struct {
	Base
	Value  uint64
	Suffix byte
	Text   string
}

// FloatLit is a float literal; Value is the correctly rounded float64 of Text
// ('D' exponent = 'E'). Suffix is 0, '!' or '#'.
type FloatLit struct {
	Base
	Value  float64
	Suffix byte
	Text   string
}

// StringLit is a string literal with "" escapes decoded.
type StringLit struct {
	Base
	Value string
}

// BoolLit is True or False.
type BoolLit struct {
	Base
	Value bool
}

// ParenExpr is (X).
type ParenExpr struct {
	Base
	X Expr
}

// UnaryExpr is -X, +X or Not X.
type UnaryExpr struct {
	Base
	Op UnaryOp
	X  Expr
}

// BinaryExpr is X Op Y; OpSpan covers the operator.
type BinaryExpr struct {
	Base
	Op     BinaryOp
	X, Y   Expr
	OpSpan source.Span
}

// CallExpr is f(args) or a(subscripts); sema decides. Fun is an *Ident or a
// *SelectorExpr. Args entries may be nil (omitted).
type CallExpr struct {
	Base
	Fun  Expr
	Args []Expr
}

// SelectorExpr is X.Sel.
type SelectorExpr struct {
	Base
	X   Expr
	Sel *Ident
}

// BadExpr marks an expression that failed to parse.
type BadExpr struct{ Base }

func (*Ident) exprNode() {}

func (*IntLit) exprNode() {}

func (*FloatLit) exprNode() {}

func (*StringLit) exprNode() {}

func (*BoolLit) exprNode() {}

func (*ParenExpr) exprNode() {}

func (*UnaryExpr) exprNode() {}

func (*BinaryExpr) exprNode() {}

func (*CallExpr) exprNode() {}

func (*SelectorExpr) exprNode() {}

func (*BadExpr) exprNode() {}
```

- [ ] **Step 5: Implement the declaration and statement nodes.**

File: `internal/wasbas/ast/stmt.go`
```go
package ast

import "aurago/internal/wasbas/source"

// TypeRef is "As <Name>".
type TypeRef struct {
	Base
	Name *Ident
}

// Bound is one array dimension "Lower To Upper"; Lower nil means 0.
type Bound struct {
	Base
	Lower Expr
	Upper Expr
}

// DimStmt is Dim, Dim Shared or Static.
type DimStmt struct {
	Base
	Static bool
	Shared bool
	Vars   []*DimVar
}

// DimVar is one declared name.
//   - Scalar: Dims nil, Dynamic false, Rank 0.
//   - "a(10)" / "m(1 To 3, 4)": Dims set, Rank = len(Dims).
//   - "a()" / "m(,)": Dims nil, Dynamic true, Rank = commas+1.
//
// The parser copies a later "As T" to preceding vars that have neither As nor
// Init (FreeBASIC rule); the TypeRef pointer is shared. Type nil = infer from Init.
type DimVar struct {
	Base
	Name    *Ident
	Dims    []*Bound
	Dynamic bool
	Rank    int
	Type    *TypeRef
	Init    Expr
}

// ConstStmt is Const with one or more items.
type ConstStmt struct {
	Base
	Items []*ConstItem
}

// ConstItem is "Name [As T] = Value".
type ConstItem struct {
	Base
	Name  *Ident
	Type  *TypeRef
	Value Expr
}

// ReDimStmt is ReDim [Preserve].
type ReDimStmt struct {
	Base
	Preserve bool
	Items    []*ReDimItem
}

// ReDimItem is "Name(bounds) [As T]".
type ReDimItem struct {
	Base
	Name *Ident
	Dims []*Bound
	Type *TypeRef
}

// EraseStmt is Erase a, b.
type EraseStmt struct {
	Base
	Names []*Ident
}

// OptionStmt is Option Explicit|Checked [On|Off]; Name is "explicit" or "checked".
type OptionStmt struct {
	Base
	Name string
	On   bool
}

// TypeDecl is Type ... End Type.
type TypeDecl struct {
	Base
	Name   *Ident
	Fields []*FieldDecl
}

// FieldDecl is one TYPE field, optionally a fixed array.
type FieldDecl struct {
	Base
	Name *Ident
	Dims []*Bound
	Type *TypeRef
}

// ProcDecl is a Sub or Function. Result is set for Functions only (nil gives
// WB2009 for the function name).
type ProcDecl struct {
	Base
	Function   bool
	Name       *Ident
	Params     []*Param
	Result     *TypeRef
	Body       []Stmt
	HeaderSpan source.Span
	EndSpan    source.Span
}

// Param is one procedure parameter; Array marks "a()" / "m(,)" with Rank.
type Param struct {
	Base
	Mode     ParamMode
	Optional bool
	Name     *Ident
	Array    bool
	Rank     int
	Type     *TypeRef
	Default  Expr
}

// AssignStmt is [Let] Target Op Value.
type AssignStmt struct {
	Base
	Target Expr
	Op     AssignOp
	Value  Expr
}

// CallStmt is a statement call; nil Args entries are omitted ("Locate , 5").
// Explicit marks "Call Foo(...)".
type CallStmt struct {
	Base
	Name     *Ident
	Args     []Expr
	Explicit bool
}

// PrintStmt is Print (alias "?").
type PrintStmt struct {
	Base
	Items []*PrintItem
}

// PrintItem is one Print item; Value is nil for an empty item between
// separators, Sep is ';', ',' or 0.
type PrintItem struct {
	Base
	Value Expr
	Sep   byte
}

// InputStmt is Input [prompt (;|,)] targets. PromptSep is 0 when Prompt is nil.
type InputStmt struct {
	Base
	Prompt    Expr
	PromptSep byte
	Targets   []Expr
}

// LineInputStmt is Line Input [prompt (;|,)] target.
type LineInputStmt struct {
	Base
	Prompt    Expr
	PromptSep byte
	Target    Expr
}

// IfStmt is a block or single-line If.
type IfStmt struct {
	Base
	Cond       Expr
	Then       []Stmt
	ElseIfs    []*ElseIfClause
	Else       []Stmt
	HasElse    bool
	SingleLine bool
}

// ElseIfClause is one ElseIf branch.
type ElseIfClause struct {
	Base
	Cond Expr
	Body []Stmt
}

// SelectStmt is Select Case.
type SelectStmt struct {
	Base
	Subject Expr
	Cases   []*CaseClause
}

// CaseClause is one Case (Else marks Case Else).
type CaseClause struct {
	Base
	Else  bool
	Items []*CaseItem
	Body  []Stmt
}

// CaseItem is one Case item; Op is BinEq..BinGe for CaseIs, Y the CaseRange upper bound.
type CaseItem struct {
	Base
	Kind CaseKind
	Op   BinaryOp
	X    Expr
	Y    Expr
}

// ForStmt is For Var = Start To End [Step Step] ... Next [NextVar]; Step nil = 1.
type ForStmt struct {
	Base
	Var              *Ident
	Start, End, Step Expr
	Body             []Stmt
	NextVar          *Ident
}

// DoStmt is any Do/Loop form.
type DoStmt struct {
	Base
	Test  DoTest
	Until bool
	Cond  Expr
	Body  []Stmt
}

// WhileStmt is While ... Wend.
type WhileStmt struct {
	Base
	Cond Expr
	Body []Stmt
}

// ExitStmt is Exit For/Do/While/Sub/Function/Select.
type ExitStmt struct {
	Base
	Kind BlockKind
}

// ContinueStmt is Continue For/Do/While.
type ContinueStmt struct {
	Base
	Kind BlockKind
}

// ReturnStmt is Return [Value].
type ReturnStmt struct {
	Base
	Value Expr
}

// GoToStmt is GoTo label; for numeric labels Label.Name is the digits.
type GoToStmt struct {
	Base
	Label *Ident
}

// LabelStmt is "Name:" or a line number.
type LabelStmt struct {
	Base
	Name   string
	Number bool
}

// EndStmt is End [Code].
type EndStmt struct {
	Base
	Code Expr
}

// StopStmt is Stop.
type StopStmt struct{ Base }

// DataStmt is Data items.
type DataStmt struct {
	Base
	Items []*DataItem
}

// DataItem is one Data item; Text is the decoded string or the number's source text including its sign.
type DataItem struct {
	Base
	String bool
	Text   string
}

// ReadStmt is Read targets.
type ReadStmt struct {
	Base
	Targets []Expr
}

// RestoreStmt is Restore [label]; Label nil = first DATA item.
type RestoreStmt struct {
	Base
	Label *Ident
}

// BadStmt marks a statement that failed to parse.
type BadStmt struct{ Base }

func (*DimStmt) stmtNode() {}

func (*ConstStmt) stmtNode() {}

func (*ReDimStmt) stmtNode() {}

func (*EraseStmt) stmtNode() {}

func (*OptionStmt) stmtNode() {}

func (*TypeDecl) stmtNode() {}

func (*ProcDecl) stmtNode() {}

func (*AssignStmt) stmtNode() {}

func (*CallStmt) stmtNode() {}

func (*PrintStmt) stmtNode() {}

func (*InputStmt) stmtNode() {}

func (*LineInputStmt) stmtNode() {}

func (*IfStmt) stmtNode() {}

func (*SelectStmt) stmtNode() {}

func (*ForStmt) stmtNode() {}

func (*DoStmt) stmtNode() {}

func (*WhileStmt) stmtNode() {}

func (*ExitStmt) stmtNode() {}

func (*ContinueStmt) stmtNode() {}

func (*ReturnStmt) stmtNode() {}

func (*GoToStmt) stmtNode() {}

func (*LabelStmt) stmtNode() {}

func (*EndStmt) stmtNode() {}

func (*StopStmt) stmtNode() {}

func (*DataStmt) stmtNode() {}

func (*ReadStmt) stmtNode() {}

func (*RestoreStmt) stmtNode() {}

func (*BadStmt) stmtNode() {}
```

- [ ] **Step 6: Implement Inspect.**

File: `internal/wasbas/ast/walk.go`
```go
package ast

import "reflect"

// Inspect visits n and its children depth-first in source order; f returning
// false skips the children. Nil nodes (also typed nil pointers) are not visited.
func Inspect(n Node, f func(Node) bool) {
	if isNil(n) || !f(n) {
		return
	}
	switch n := n.(type) {
	case *File:
		each(n.Body, f)
	case *ParenExpr:
		Inspect(n.X, f)
	case *UnaryExpr:
		Inspect(n.X, f)
	case *BinaryExpr:
		Inspect(n.X, f)
		Inspect(n.Y, f)
	case *CallExpr:
		Inspect(n.Fun, f)
		each(n.Args, f)
	case *SelectorExpr:
		Inspect(n.X, f)
		Inspect(n.Sel, f)
	case *TypeRef:
		Inspect(n.Name, f)
	case *Bound:
		Inspect(n.Lower, f)
		Inspect(n.Upper, f)
	case *DimStmt:
		each(n.Vars, f)
	case *DimVar:
		Inspect(n.Name, f)
		each(n.Dims, f)
		Inspect(n.Type, f)
		Inspect(n.Init, f)
	case *ConstStmt:
		each(n.Items, f)
	case *ConstItem:
		Inspect(n.Name, f)
		Inspect(n.Type, f)
		Inspect(n.Value, f)
	case *ReDimStmt:
		each(n.Items, f)
	case *ReDimItem:
		Inspect(n.Name, f)
		each(n.Dims, f)
		Inspect(n.Type, f)
	case *EraseStmt:
		each(n.Names, f)
	case *TypeDecl:
		Inspect(n.Name, f)
		each(n.Fields, f)
	case *FieldDecl:
		Inspect(n.Name, f)
		each(n.Dims, f)
		Inspect(n.Type, f)
	case *ProcDecl:
		Inspect(n.Name, f)
		each(n.Params, f)
		Inspect(n.Result, f)
		each(n.Body, f)
	case *Param:
		Inspect(n.Name, f)
		Inspect(n.Type, f)
		Inspect(n.Default, f)
	default:
		inspectStmt(n, f)
	}
}

func inspectStmt(n Node, f func(Node) bool) {
	switch n := n.(type) {
	case *AssignStmt:
		Inspect(n.Target, f)
		Inspect(n.Value, f)
	case *CallStmt:
		Inspect(n.Name, f)
		each(n.Args, f)
	case *PrintStmt:
		each(n.Items, f)
	case *PrintItem:
		Inspect(n.Value, f)
	case *InputStmt:
		Inspect(n.Prompt, f)
		each(n.Targets, f)
	case *LineInputStmt:
		Inspect(n.Prompt, f)
		Inspect(n.Target, f)
	case *IfStmt:
		Inspect(n.Cond, f)
		each(n.Then, f)
		each(n.ElseIfs, f)
		each(n.Else, f)
	case *ElseIfClause:
		Inspect(n.Cond, f)
		each(n.Body, f)
	case *SelectStmt:
		Inspect(n.Subject, f)
		each(n.Cases, f)
	case *CaseClause:
		each(n.Items, f)
		each(n.Body, f)
	case *CaseItem:
		Inspect(n.X, f)
		Inspect(n.Y, f)
	case *ForStmt:
		Inspect(n.Var, f)
		Inspect(n.Start, f)
		Inspect(n.End, f)
		Inspect(n.Step, f)
		each(n.Body, f)
		Inspect(n.NextVar, f)
	case *DoStmt:
		if n.Test == DoPost {
			each(n.Body, f)
			Inspect(n.Cond, f)
		} else {
			Inspect(n.Cond, f)
			each(n.Body, f)
		}
	case *WhileStmt:
		Inspect(n.Cond, f)
		each(n.Body, f)
	case *ReturnStmt:
		Inspect(n.Value, f)
	case *GoToStmt:
		Inspect(n.Label, f)
	case *EndStmt:
		Inspect(n.Code, f)
	case *DataStmt:
		each(n.Items, f)
	case *ReadStmt:
		each(n.Targets, f)
	case *RestoreStmt:
		Inspect(n.Label, f)
	}
}

func isNil(n Node) bool {
	if n == nil {
		return true
	}
	v := reflect.ValueOf(n)
	return v.Kind() == reflect.Pointer && v.IsNil()
}

func each[T Node](list []T, f func(Node) bool) {
	for _, x := range list {
		Inspect(x, f)
	}
}
```

- [ ] **Step 7: Implement Fprint.**

File: `internal/wasbas/ast/print.go`
```go
package ast

import (
	"fmt"
	"io"
	"reflect"
	"strconv"
	"strings"

	"aurago/internal/wasbas/source"
)

// Fprint writes the golden ".ast" form (Part 0 section 8.3):
//   - one node per line, indented 2 spaces per depth: "<Type> @<l>:<c>-<el>:<ec>";
//   - then the non-zero scalar fields in struct order as " key=value". The key is the
//     field name with its first letter lower-cased. Strings are %q, bytes are the
//     character, enums are their String() name, floats use 'g' with -1 precision;
//   - a child field is a line "<FieldName>:" with its children at depth+1. Nil
//     children and empty lists are omitted; a nil entry inside a list prints "nil";
//   - extra span fields (OpSpan, HeaderSpan, EndSpan) and File.Source are not printed.
func Fprint(w io.Writer, f *File) error {
	var p printer
	p.node(reflect.ValueOf(f), 0)
	_, err := io.WriteString(w, p.b.String())
	return err
}

var (
	baseType = reflect.TypeOf(Base{})
	spanType = reflect.TypeOf(source.Span{})
	fileType = reflect.TypeOf((*source.File)(nil))
)

type printer struct{ b strings.Builder }

func (p *printer) line(depth int, text string) {
	p.b.WriteString(strings.Repeat("  ", depth))
	p.b.WriteString(text)
	p.b.WriteByte('\n')
}

// node prints v: a pointer to a node struct, or an interface value holding one.
func (p *printer) node(v reflect.Value, depth int) {
	if v.Kind() == reflect.Interface {
		v = v.Elem()
	}
	if !v.IsValid() || v.IsNil() {
		p.line(depth, "nil")
		return
	}
	e := v.Elem()
	t := e.Type()
	s := v.Interface().(Node).Span()
	var head strings.Builder
	fmt.Fprintf(&head, "%s @%d:%d-%d:%d", t.Name(), s.Start.Line, s.Start.Col, s.End.Line, s.End.Col)
	var kids []int
	for i := 0; i < t.NumField(); i++ {
		sf := t.Field(i)
		if sf.Type == baseType || sf.Type == spanType || sf.Type == fileType {
			continue
		}
		fv := e.Field(i)
		if text, ok := scalarText(fv); ok {
			if !fv.IsZero() {
				fmt.Fprintf(&head, " %s=%s", lowerFirst(sf.Name), text)
			}
			continue
		}
		kids = append(kids, i)
	}
	p.line(depth, head.String())
	for _, i := range kids {
		fv := e.Field(i)
		name := t.Field(i).Name
		if fv.Kind() == reflect.Slice {
			if fv.Len() == 0 {
				continue
			}
			p.line(depth+1, name+":")
			for j := 0; j < fv.Len(); j++ {
				p.node(fv.Index(j), depth+2)
			}
			continue
		}
		if fv.IsNil() {
			continue
		}
		p.line(depth+1, name+":")
		p.node(fv, depth+2)
	}
}

// scalarText formats a scalar field; ok is false for child fields.
func scalarText(v reflect.Value) (string, bool) {
	if v.Kind() == reflect.Uint8 && v.Type().Name() != "uint8" {
		return v.Interface().(fmt.Stringer).String(), true
	}
	switch v.Kind() {
	case reflect.String:
		return strconv.Quote(v.String()), true
	case reflect.Bool:
		return strconv.FormatBool(v.Bool()), true
	case reflect.Uint8:
		return string(rune(v.Uint())), true
	case reflect.Int:
		return strconv.FormatInt(v.Int(), 10), true
	case reflect.Uint64:
		return strconv.FormatUint(v.Uint(), 10), true
	case reflect.Float64:
		return strconv.FormatFloat(v.Float(), 'g', -1, 64), true
	}
	return "", false
}

func lowerFirst(s string) string {
	if s == "" {
		return s
	}
	return strings.ToLower(s[:1]) + s[1:]
}
```

- [ ] **Step 8: Run the test and watch it pass.**

```bash
go test ./internal/wasbas/ast/ -count=1
```
Expected: `ok  	aurago/internal/wasbas/ast`

- [ ] **Step 9: Check formatting and vet.**

```bash
gofmt -l internal/wasbas/ast
go vet ./internal/wasbas/ast/
```
Expected: no output.

- [ ] **Step 10: Commit.**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): syntax tree with Inspect and golden printer" -- internal/wasbas/ast/ast.go internal/wasbas/ast/expr.go internal/wasbas/ast/stmt.go internal/wasbas/ast/walk.go internal/wasbas/ast/print.go internal/wasbas/ast/ast_test.go
```

### Task A5: parser core (expressions, simple statements, recovery, depth limits, golden infrastructure)

**Files:**
- Create: `internal/wasbas/parser/parser.go`, `internal/wasbas/parser/expr.go`, `internal/wasbas/parser/stmt.go`
- Test: `internal/wasbas/parser/parser_test.go`, `internal/wasbas/parser/golden_test.go`
- Test data: `internal/wasbas/testdata/parse/expr.bas`, `expr.ast`, `print_call.bas`, `print_call.ast`

How the parser is organised:
- **Statement dispatch** goes through the package map `stmtParsers`. `stmt.go` fills it in its `init()` in this task, `decl.go` in A6 and `control.go` in A7, so this task compiles and passes on its own.
- **Block ends.** Every block stops at the closer of any open block (`End X`, `Next`, `Loop`, `Wend`, `Else`, `ElseIf`, `Case`), and, inside a procedure, at `Sub`/`Function`. The owning block then either consumes its own closer or reports WB1013. A closer that no open block expects is WB1014 (WB1028 for `Case`).
- **Error deduplication.** Only the first error at a given source offset is kept.
- **Depth limits.** After WB5001 or WB5002 has been reported, every later error is dropped. WB5001 also skips the rest of the file.
- **Sorting.** `ParseFile` returns its diagnostics sorted.

- [ ] **Step 1: Write the failing tests and the first goldens.**

File: `internal/wasbas/parser/parser_test.go`
```go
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
		{"GoSub 10", "WB4001@1:1"},
		{"'$DIALECT: QB", "WB4001@1:1"},
		{"Line (1, 2)", "WB4001@1:1"},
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
		{"GoSub 10", "'GoSub' is not supported in this version of WasBas"},
		{"'$DIALECT: QB", "'QB dialect' is not supported in this version of WasBas"},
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
```

File: `internal/wasbas/parser/golden_test.go`
```go
package parser

import (
	"flag"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/source"
)

var update = flag.Bool("update", false, "rewrite the testdata/parse goldens")

// goldenText is ast.Fprint output plus a "Diagnostics:" section (Part 0 section 8.3).
func goldenText(name, src string) (string, error) {
	file, ds := ParseFile(source.NewFileSet().Add(name, src))
	var b strings.Builder
	if err := ast.Fprint(&b, file); err != nil {
		return "", err
	}
	if len(ds) > 0 {
		b.WriteString("Diagnostics:\n")
		for _, d := range ds {
			fmt.Fprintf(&b, "  %s @%d:%d %s\n", d.Code, d.Span.Start.Line, d.Span.Start.Col, d.Message)
		}
	}
	return b.String(), nil
}

func TestParseGoldens(t *testing.T) {
	dir := filepath.Join("..", "testdata", "parse")
	files, err := filepath.Glob(filepath.Join(dir, "*.bas"))
	if err != nil {
		t.Fatal(err)
	}
	if len(files) == 0 {
		t.Fatal("no parse goldens found")
	}
	for _, path := range files {
		name := strings.TrimSuffix(filepath.Base(path), ".bas")
		t.Run(name, func(t *testing.T) {
			raw, err := os.ReadFile(path)
			if err != nil {
				t.Fatal(err)
			}
			got, err := goldenText(name+".bas", strings.ReplaceAll(string(raw), "\r\n", "\n"))
			if err != nil {
				t.Fatal(err)
			}
			astPath := strings.TrimSuffix(path, ".bas") + ".ast"
			if *update {
				if err := os.WriteFile(astPath, []byte(got), 0o644); err != nil {
					t.Fatal(err)
				}
				return
			}
			wantRaw, err := os.ReadFile(astPath)
			if err != nil {
				t.Fatal(err)
			}
			if want := strings.ReplaceAll(string(wantRaw), "\r\n", "\n"); got != want {
				t.Errorf("%s.ast mismatch\n--- got\n%s--- want\n%s", name, got, want)
			}
		})
	}
}
```

File: `internal/wasbas/testdata/parse/expr.bas`
```bas
x = -2 ^ 2 + 3 * 4
y = Not a = b And c$
z = f(1, , q.r)
```

File: `internal/wasbas/testdata/parse/expr.ast`
```text
File @1:1-4:1
  Body:
    AssignStmt @1:1-1:19 op=assign
      Target:
        Ident @1:1-1:2 name="x"
      Value:
        BinaryExpr @1:5-1:19 op=add
          X:
            UnaryExpr @1:5-1:11 op=neg
              X:
                BinaryExpr @1:6-1:11 op=pow
                  X:
                    IntLit @1:6-1:7 value=2 text="2"
                  Y:
                    IntLit @1:10-1:11 value=2 text="2"
          Y:
            BinaryExpr @1:14-1:19 op=mul
              X:
                IntLit @1:14-1:15 value=3 text="3"
              Y:
                IntLit @1:18-1:19 value=4 text="4"
    AssignStmt @2:1-2:21 op=assign
      Target:
        Ident @2:1-2:2 name="y"
      Value:
        BinaryExpr @2:5-2:21 op=and
          X:
            UnaryExpr @2:5-2:14 op=not
              X:
                BinaryExpr @2:9-2:14 op=eq
                  X:
                    Ident @2:9-2:10 name="a"
                  Y:
                    Ident @2:13-2:14 name="b"
          Y:
            Ident @2:19-2:21 name="c" suffix=$
    AssignStmt @3:1-3:16 op=assign
      Target:
        Ident @3:1-3:2 name="z"
      Value:
        CallExpr @3:5-3:16
          Fun:
            Ident @3:5-3:6 name="f"
          Args:
            IntLit @3:7-3:8 value=1 text="1"
            nil
            SelectorExpr @3:12-3:15
              X:
                Ident @3:12-3:13 name="q"
              Sel:
                Ident @3:14-3:15 name="r"
```

File: `internal/wasbas/testdata/parse/print_call.bas`
```bas
Print a; , "b"
Locate , 5
10 GoTo 10
Foo 1 2
```

File: `internal/wasbas/testdata/parse/print_call.ast`
```text
File @1:1-5:1
  Body:
    PrintStmt @1:1-1:15
      Items:
        PrintItem @1:7-1:9 sep=;
          Value:
            Ident @1:7-1:8 name="a"
        PrintItem @1:10-1:11 sep=,
        PrintItem @1:12-1:15
          Value:
            StringLit @1:12-1:15 value="b"
    CallStmt @2:1-2:11
      Name:
        Ident @2:1-2:7 name="Locate"
      Args:
        nil
        IntLit @2:10-2:11 value=5 text="5"
    LabelStmt @3:1-3:3 name="10" number=true
    GoToStmt @3:4-3:11
      Label:
        Ident @3:9-3:11 name="10"
    CallStmt @4:1-4:6
      Name:
        Ident @4:1-4:4 name="Foo"
      Args:
        IntLit @4:5-4:6 value=1 text="1"
Diagnostics:
  WB1012 @4:7 Expected end of statement, found number '2'
```

- [ ] **Step 2: Run the tests and watch them fail.**

```bash
go test ./internal/wasbas/parser/ -count=1
```
Expected: the build fails with errors such as `undefined: ParseFile`.

- [ ] **Step 3: Implement the parser core.**

File: `internal/wasbas/parser/parser.go`
```go
// Package parser builds the WasBas syntax tree: recursive descent for statements,
// a Pratt parser for expressions, recovery at statement boundaries, and the
// block (256) and expression (512) depth limits.
package parser

import (
	"strconv"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/lexer"
	"aurago/internal/wasbas/source"
)

// Depth limits (Part 0 section 4.2).
const (
	MaxBlockDepth = 256
	MaxExprDepth  = 512
)

type stmtFunc func(p *parser) ast.Stmt

// stmtParsers maps a statement keyword to its parser. stmt.go, decl.go and
// control.go register their entries in init().
var stmtParsers = map[lexer.Kind]stmtFunc{}

type openBlock struct {
	name string
	kind ast.BlockKind
}

type parser struct {
	f          *source.File
	toks       []lexer.Token
	pos        int
	diags      []diag.Diagnostic
	errAt      map[int]bool
	open       []openBlock
	proc       *ast.ProcDecl
	singleLine int
	exprDepth  int
	limitHit   bool
	seenCode   bool
}

// ParseFile parses one file. It always returns a non-nil *ast.File (with BadStmt/BadExpr
// nodes on errors). The diagnostics (lexer and parser) are sorted.
func ParseFile(f *source.File) (*ast.File, []diag.Diagnostic) {
	toks, lexDiags := lexer.Tokenize(f)
	p := &parser{f: f, toks: toks, errAt: map[int]bool{}}
	p.diags = append(p.diags, lexDiags...)
	file := &ast.File{Source: f}
	file.Body = p.parseBlock()
	file.S = f.SpanAt(0, len(f.Text))
	diag.Sort(p.diags)
	return file, p.diags
}

func (p *parser) cur() lexer.Token { return p.toks[p.pos] }

func (p *parser) kind() lexer.Kind { return p.toks[p.pos].Kind }

func (p *parser) peekKind(n int) lexer.Kind {
	if i := p.pos + n; i < len(p.toks) {
		return p.toks[i].Kind
	}
	return lexer.EOF
}

func (p *parser) next() lexer.Token {
	t := p.toks[p.pos]
	if t.Kind != lexer.EOF {
		p.pos++
	}
	return t
}

func (p *parser) got(k lexer.Kind) bool {
	if p.kind() == k {
		p.next()
		return true
	}
	return false
}

// prevEnd is the end of the last consumed token, skipping line breaks and colons.
func (p *parser) prevEnd() source.Pos {
	i := p.pos - 1
	for i > 0 && (p.toks[i].Kind == lexer.NEWLINE || p.toks[i].Kind == lexer.COLON) {
		i--
	}
	if i < 0 {
		return p.toks[0].Span.Start
	}
	return p.toks[i].Span.End
}

func (p *parser) span(start source.Pos) source.Span {
	return source.Span{Start: start, End: p.prevEnd()}
}

func (p *parser) atLineStart() bool {
	return p.pos == 0 || p.toks[p.pos-1].Kind == lexer.NEWLINE
}

// errorAt records a diagnostic unless another error already starts at the same
// offset or a depth limit was hit.
func (p *parser) errorAt(s source.Span, code diag.Code, kv ...string) {
	if p.limitHit || p.errAt[s.Start.Offset] {
		return
	}
	p.errAt[s.Start.Offset] = true
	p.diags = append(p.diags, diag.New(code, s, kv...))
}

// limit reports a depth limit once; every later error is dropped.
func (p *parser) limit(s source.Span, code diag.Code, n int) {
	if p.limitHit {
		return
	}
	p.errorAt(s, code, "limit", strconv.Itoa(n))
	p.limitHit = true
}

func describe(t lexer.Token) string {
	switch t.Kind {
	case lexer.NEWLINE:
		return "end of line"
	case lexer.EOF:
		return "end of file"
	case lexer.STRING:
		return "string literal"
	case lexer.INT, lexer.FLOAT:
		return "number '" + t.Text + "'"
	case lexer.METACMD:
		return "metacommand"
	}
	return "'" + t.Text + "'"
}

func (p *parser) expect(k lexer.Kind, what string) (lexer.Token, bool) {
	t := p.cur()
	if t.Kind == k {
		p.next()
		return t, true
	}
	p.errorAt(t.Span, "WB1010", "expected", what, "found", describe(t))
	return t, false
}

// isEOS reports the end of a statement: line break, ':', end of file, or 'Else'
// inside a single-line If.
func (p *parser) isEOS() bool {
	switch p.kind() {
	case lexer.NEWLINE, lexer.COLON, lexer.EOF:
		return true
	case lexer.ELSE:
		return p.singleLine > 0
	}
	return false
}

func (p *parser) skipToEOS() {
	for !p.isEOS() {
		p.next()
	}
}

func (p *parser) endStmt() {
	if p.isEOS() {
		return
	}
	p.errorAt(p.cur().Span, "WB1012", "found", describe(p.cur()))
	p.skipToEOS()
}

func (p *parser) bad(start lexer.Token) *ast.BadStmt {
	return &ast.BadStmt{Base: ast.Base{S: p.span(start.Span.Start)}}
}

// parseBlock parses statements until end of file or a token that closes an open
// block (see closesOuter).
func (p *parser) parseBlock() []ast.Stmt {
	var list []ast.Stmt
	for {
		for p.kind() == lexer.NEWLINE || p.kind() == lexer.COLON {
			p.next()
		}
		if p.kind() == lexer.EOF || p.closesOuter() {
			return list
		}
		start := p.pos
		s := p.parseStmt()
		if s != nil {
			list = append(list, s)
		}
		// A block statement that stopped at the closer of an outer block (or at a
		// new Sub/Function) has already consumed its line break; it is complete.
		endedAtLineBreak := p.pos > start && p.toks[p.pos-1].Kind == lexer.NEWLINE
		if _, isLabel := s.(*ast.LabelStmt); !isLabel && !endedAtLineBreak {
			p.endStmt()
		}
		if p.pos == start {
			p.next()
		}
	}
}

// closer returns the name of the block the current token closes, or "".
func (p *parser) closer() string {
	switch p.kind() {
	case lexer.END:
		switch p.peekKind(1) {
		case lexer.IF:
			return "If"
		case lexer.SUB:
			return "Sub"
		case lexer.FUNCTION:
			return "Function"
		case lexer.SELECT:
			return "Select"
		case lexer.TYPE:
			return "Type"
		}
	case lexer.NEXT:
		return "For"
	case lexer.LOOP:
		return "Do"
	case lexer.WEND:
		return "While"
	case lexer.ELSE, lexer.ELSEIF:
		return "If"
	case lexer.CASE:
		return "Select"
	}
	return ""
}

// closesOuter reports whether the current token ends an open block, or starts a
// new procedure while one is open.
func (p *parser) closesOuter() bool {
	if name := p.closer(); name != "" {
		for _, b := range p.open {
			if b.name == name {
				return true
			}
		}
	}
	return p.proc != nil && (p.kind() == lexer.SUB || p.kind() == lexer.FUNCTION)
}

func closerText(name string) string {
	switch name {
	case "For":
		return "Next"
	case "Do":
		return "Loop"
	case "While":
		return "Wend"
	}
	return "End " + name
}

// push opens a block. Beyond MaxBlockDepth it reports WB5001, skips to the end
// of the file and returns false.
func (p *parser) push(name string, kind ast.BlockKind, at source.Span) bool {
	if len(p.open) >= MaxBlockDepth {
		p.limit(at, "WB5001", MaxBlockDepth)
		p.pos = len(p.toks) - 1
		return false
	}
	p.open = append(p.open, openBlock{name: name, kind: kind})
	return true
}

func (p *parser) pop() { p.open = p.open[:len(p.open)-1] }

// inside reports whether a block of the given kind is open.
func (p *parser) inside(kind ast.BlockKind) bool {
	for _, b := range p.open {
		if b.kind == kind {
			return true
		}
	}
	return false
}

func (p *parser) missing(opener lexer.Token, name string) {
	p.errorAt(opener.Span, "WB1013", "opener", name, "closer", closerText(name))
}
```

- [ ] **Step 4: Implement expressions.**

File: `internal/wasbas/parser/expr.go`
```go
package parser

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/lexer"
	"aurago/internal/wasbas/source"
)

// Binding powers, high binds tighter (Part 0 section 4.3): Imp 1, Eqv 2, Xor 3,
// Or/OrElse 4, And/AndAlso 5, Not 6 (prefix), comparisons 7, & 8, + - 9, Mod 10,
// \ 11, * / 12, unary - + 13, ^ 14. All binary operators are left-associative.
const (
	precNotOperand   = 7
	precUnaryOperand = 14
)

func binaryOp(k lexer.Kind) (ast.BinaryOp, int) {
	switch k {
	case lexer.IMP:
		return ast.BinImp, 1
	case lexer.EQV:
		return ast.BinEqv, 2
	case lexer.XOR:
		return ast.BinXor, 3
	case lexer.OR:
		return ast.BinOr, 4
	case lexer.ORELSE:
		return ast.BinOrElse, 4
	case lexer.AND:
		return ast.BinAnd, 5
	case lexer.ANDALSO:
		return ast.BinAndAlso, 5
	case lexer.AMP:
		return ast.BinConcat, 8
	case lexer.PLUS:
		return ast.BinAdd, 9
	case lexer.MINUS:
		return ast.BinSub, 9
	case lexer.MOD:
		return ast.BinMod, 10
	case lexer.BACKSLASH:
		return ast.BinIntDiv, 11
	case lexer.STAR:
		return ast.BinMul, 12
	case lexer.SLASH:
		return ast.BinDiv, 12
	case lexer.CARET:
		return ast.BinPow, 14
	}
	if op, ok := compareOp(k); ok {
		return op, 7
	}
	return 0, 0
}

func compareOp(k lexer.Kind) (ast.BinaryOp, bool) {
	switch k {
	case lexer.EQ:
		return ast.BinEq, true
	case lexer.NE:
		return ast.BinNe, true
	case lexer.LT:
		return ast.BinLt, true
	case lexer.LE:
		return ast.BinLe, true
	case lexer.GT:
		return ast.BinGt, true
	case lexer.GE:
		return ast.BinGe, true
	}
	return 0, false
}

func (p *parser) parseExpr() ast.Expr { return p.parseBinary(1) }

func (p *parser) parseBinary(minPrec int) ast.Expr {
	x := p.parseUnary()
	for {
		t := p.cur()
		op, prec := binaryOp(t.Kind)
		if prec == 0 || prec < minPrec {
			return x
		}
		p.next()
		y := p.parseBinary(prec + 1)
		x = &ast.BinaryExpr{Base: ast.Base{S: source.Span{Start: x.Span().Start, End: y.Span().End}}, Op: op, X: x, Y: y, OpSpan: t.Span}
	}
}

func (p *parser) parseUnary() ast.Expr {
	p.exprDepth++
	defer func() { p.exprDepth-- }()
	t := p.cur()
	if p.exprDepth > MaxExprDepth {
		p.limit(t.Span, "WB5002", MaxExprDepth)
		p.skipToEOS()
		return &ast.BadExpr{Base: ast.Base{S: t.Span}}
	}
	switch t.Kind {
	case lexer.MINUS, lexer.PLUS:
		p.next()
		x := p.parseBinary(precUnaryOperand)
		op := ast.UnaryNeg
		if t.Kind == lexer.PLUS {
			op = ast.UnaryPlus
		}
		return &ast.UnaryExpr{Base: ast.Base{S: source.Span{Start: t.Span.Start, End: x.Span().End}}, Op: op, X: x}
	case lexer.NOT:
		p.next()
		x := p.parseBinary(precNotOperand)
		return &ast.UnaryExpr{Base: ast.Base{S: source.Span{Start: t.Span.Start, End: x.Span().End}}, Op: ast.UnaryNot, X: x}
	}
	return p.parsePrimary()
}

func (p *parser) parsePrimary() ast.Expr {
	t := p.cur()
	switch t.Kind {
	case lexer.INT:
		p.next()
		v, _ := lexer.IntValue(t.Text)
		return &ast.IntLit{Base: ast.Base{S: t.Span}, Value: v, Suffix: t.Suffix, Text: t.Text}
	case lexer.FLOAT:
		p.next()
		v, _ := lexer.FloatValue(t.Text)
		return &ast.FloatLit{Base: ast.Base{S: t.Span}, Value: v, Suffix: t.Suffix, Text: t.Text}
	case lexer.STRING:
		p.next()
		return &ast.StringLit{Base: ast.Base{S: t.Span}, Value: t.Text}
	case lexer.TRUE, lexer.FALSE:
		p.next()
		return &ast.BoolLit{Base: ast.Base{S: t.Span}, Value: t.Kind == lexer.TRUE}
	case lexer.IDENT:
		return p.parsePostfixName()
	case lexer.LPAREN:
		p.next()
		x := p.parseExpr()
		p.expect(lexer.RPAREN, "')'")
		return &ast.ParenExpr{Base: ast.Base{S: p.span(t.Span.Start)}, X: x}
	}
	p.errorAt(t.Span, "WB1010", "expected", "expression", "found", describe(t))
	return &ast.BadExpr{Base: ast.Base{S: source.Span{Start: t.Span.Start, End: t.Span.Start}}}
}

// ident consumes the current IDENT token.
func (p *parser) ident() *ast.Ident {
	t := p.next()
	return &ast.Ident{Base: ast.Base{S: t.Span}, Name: t.Text, Suffix: t.Suffix}
}

// parsePostfixName parses a name followed by any number of "(args)" and ".field".
func (p *parser) parsePostfixName() ast.Expr {
	var x ast.Expr = p.ident()
	for {
		switch p.kind() {
		case lexer.LPAREN:
			p.next()
			args := p.parseArgList()
			x = &ast.CallExpr{Base: ast.Base{S: p.span(x.Span().Start)}, Fun: x, Args: args}
		case lexer.DOT:
			p.next()
			if p.kind() != lexer.IDENT {
				p.expect(lexer.IDENT, "field name")
				return x
			}
			sel := p.ident()
			x = &ast.SelectorExpr{Base: ast.Base{S: source.Span{Start: x.Span().Start, End: sel.S.End}}, X: x, Sel: sel}
		default:
			return x
		}
	}
}

// parseArgList parses arguments after "(" up to and including ")". Empty slots are nil.
func (p *parser) parseArgList() []ast.Expr {
	args := []ast.Expr{}
	if p.got(lexer.RPAREN) {
		return args
	}
	for {
		if p.kind() == lexer.COMMA || p.kind() == lexer.RPAREN {
			args = append(args, nil)
		} else {
			args = append(args, p.parseExpr())
		}
		if p.got(lexer.COMMA) {
			continue
		}
		p.expect(lexer.RPAREN, "',' or ')'")
		return args
	}
}
```

- [ ] **Step 5: Implement simple statements.**

File: `internal/wasbas/parser/stmt.go`
```go
package parser

import (
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/lexer"
	"aurago/internal/wasbas/source"
)

func init() {
	stmtParsers[lexer.PRINT] = parsePrint
	stmtParsers[lexer.INPUT] = parseInput
	stmtParsers[lexer.LINE] = parseLine
	stmtParsers[lexer.LINEINPUT] = parseLine
	stmtParsers[lexer.GOTO] = parseGoTo
	stmtParsers[lexer.END] = parseEnd
	stmtParsers[lexer.STOP] = parseStop
	stmtParsers[lexer.EXIT] = parseExit
	stmtParsers[lexer.CONTINUE] = parseContinue
	stmtParsers[lexer.RETURN] = parseReturn
	stmtParsers[lexer.DATA] = parseData
	stmtParsers[lexer.READ] = parseRead
	stmtParsers[lexer.RESTORE] = parseRestore
	stmtParsers[lexer.OPTION] = parseOption
	stmtParsers[lexer.LET] = parseLet
	stmtParsers[lexer.CALL] = parseCall
	for _, k := range []lexer.Kind{lexer.GOSUB, lexer.ON, lexer.TRY, lexer.CLASS, lexer.ENUM, lexer.IMPORT} {
		stmtParsers[k] = parseUnsupported
	}
}

// parseStmt parses one statement at the current token. It returns nil for
// metacommands and for discarded declarations.
func (p *parser) parseStmt() ast.Stmt {
	t := p.cur()
	if p.atLineStart() {
		if t.Kind == lexer.INT {
			p.next()
			return &ast.LabelStmt{Base: ast.Base{S: t.Span}, Name: t.Text, Number: true}
		}
		if t.Kind == lexer.IDENT && t.Suffix == 0 && p.peekKind(1) == lexer.COLON &&
			(p.peekKind(2) == lexer.NEWLINE || p.peekKind(2) == lexer.EOF) {
			p.next()
			colon := p.next()
			return &ast.LabelStmt{Base: ast.Base{S: source.Span{Start: t.Span.Start, End: colon.Span.End}}, Name: t.Text}
		}
	}
	if p.singleLine > 0 {
		if name := singleLineForbidden(t.Kind); name != "" {
			p.errorAt(t.Span, "WB1027", "kind", name)
			p.skipToEOS()
			return p.bad(t)
		}
	}
	if t.Kind != lexer.OPTION && t.Kind != lexer.METACMD {
		p.seenCode = true
	}
	if name := p.closer(); name != "" {
		return p.strayCloser(name)
	}
	if t.Kind == lexer.METACMD {
		p.metacommand()
		return nil
	}
	if fn, ok := stmtParsers[t.Kind]; ok {
		return fn(p)
	}
	if t.Kind == lexer.IDENT {
		return p.parseSimple()
	}
	p.errorAt(t.Span, "WB1011", "found", describe(t))
	p.skipToEOS()
	return p.bad(t)
}

func singleLineForbidden(k lexer.Kind) string {
	switch k {
	case lexer.FOR:
		return "For"
	case lexer.DO:
		return "Do"
	case lexer.WHILE:
		return "While"
	case lexer.SELECT:
		return "Select"
	case lexer.SUB:
		return "Sub"
	case lexer.FUNCTION:
		return "Function"
	case lexer.TYPE:
		return "Type"
	}
	return ""
}

func (p *parser) strayCloser(name string) ast.Stmt {
	t := p.cur()
	switch t.Kind {
	case lexer.CASE:
		p.errorAt(t.Span, "WB1028")
	case lexer.ELSE:
		p.errorAt(t.Span, "WB1014", "closer", "Else", "opener", name)
	case lexer.ELSEIF:
		p.errorAt(t.Span, "WB1014", "closer", "ElseIf", "opener", name)
	default:
		p.errorAt(t.Span, "WB1014", "closer", closerText(name), "opener", name)
	}
	p.next()
	p.skipToEOS()
	return p.bad(t)
}

func (p *parser) metacommand() {
	t := p.next()
	upper := strings.ToUpper(t.Text)
	if !strings.HasPrefix(upper, "$DIALECT") {
		return
	}
	value := strings.TrimSpace(strings.TrimPrefix(strings.TrimSpace(upper[len("$DIALECT"):]), ":"))
	switch value {
	case "QB":
		p.errorAt(t.Span, "WB4001", "feature", "QB dialect")
	case "", "DEFAULT":
	default:
		p.errorAt(t.Span, "WB1006", "name", t.Text)
	}
}

func assignOp(k lexer.Kind) (ast.AssignOp, bool) {
	switch k {
	case lexer.EQ:
		return ast.Assign, true
	case lexer.ADDASSIGN:
		return ast.AssignAdd, true
	case lexer.SUBASSIGN:
		return ast.AssignSub, true
	case lexer.MULASSIGN:
		return ast.AssignMul, true
	case lexer.DIVASSIGN:
		return ast.AssignDiv, true
	case lexer.INTDIVASSIGN:
		return ast.AssignIntDiv, true
	case lexer.POWASSIGN:
		return ast.AssignPow, true
	case lexer.CATASSIGN:
		return ast.AssignConcat, true
	}
	return 0, false
}

// parseSimple parses an assignment or a call statement that starts with a name.
func (p *parser) parseSimple() ast.Stmt {
	t := p.cur()
	_, isAssign := assignOp(p.peekKind(1))
	if isAssign || p.peekKind(1) == lexer.LPAREN || p.peekKind(1) == lexer.DOT {
		target := p.parsePostfixName()
		if op, ok := assignOp(p.kind()); ok {
			p.next()
			value := p.parseExpr()
			return &ast.AssignStmt{Base: ast.Base{S: p.span(t.Span.Start)}, Target: target, Op: op, Value: value}
		}
		if call, ok := target.(*ast.CallExpr); ok && p.isEOS() {
			if id, ok := call.Fun.(*ast.Ident); ok {
				return &ast.CallStmt{Base: ast.Base{S: call.S}, Name: id, Args: call.Args}
			}
		}
		p.errorAt(p.cur().Span, "WB1010", "expected", "'='", "found", describe(p.cur()))
		p.skipToEOS()
		return p.bad(t)
	}
	name := p.ident()
	args := p.parseBareArgs()
	return &ast.CallStmt{Base: ast.Base{S: p.span(t.Span.Start)}, Name: name, Args: args}
}

// parseBareArgs parses call arguments without parentheses ("Locate , 5").
func (p *parser) parseBareArgs() []ast.Expr {
	if p.isEOS() {
		return nil
	}
	var args []ast.Expr
	for {
		switch {
		case p.kind() == lexer.COMMA:
			args = append(args, nil)
		case p.isEOS():
			return append(args, nil)
		default:
			args = append(args, p.parseExpr())
		}
		if !p.got(lexer.COMMA) {
			return args
		}
	}
}

func parseLet(p *parser) ast.Stmt {
	t := p.next()
	if p.kind() != lexer.IDENT {
		p.expect(lexer.IDENT, "variable")
		p.skipToEOS()
		return p.bad(t)
	}
	target := p.parsePostfixName()
	op, ok := assignOp(p.kind())
	if !ok {
		p.expect(lexer.EQ, "'='")
		p.skipToEOS()
		return p.bad(t)
	}
	p.next()
	value := p.parseExpr()
	return &ast.AssignStmt{Base: ast.Base{S: p.span(t.Span.Start)}, Target: target, Op: op, Value: value}
}

func parseCall(p *parser) ast.Stmt {
	t := p.next()
	if p.kind() != lexer.IDENT {
		p.expect(lexer.IDENT, "procedure name")
		p.skipToEOS()
		return p.bad(t)
	}
	s := &ast.CallStmt{Name: p.ident(), Explicit: true}
	if p.got(lexer.LPAREN) {
		s.Args = p.parseArgList()
	} else {
		s.Args = p.parseBareArgs()
	}
	s.S = p.span(t.Span.Start)
	return s
}

func parsePrint(p *parser) ast.Stmt {
	t := p.next()
	s := &ast.PrintStmt{}
	for !p.isEOS() {
		start := p.cur().Span.Start
		item := &ast.PrintItem{}
		if k := p.kind(); k != lexer.SEMI && k != lexer.COMMA {
			item.Value = p.parseExpr()
		}
		switch p.kind() {
		case lexer.SEMI:
			item.Sep = ';'
			p.next()
		case lexer.COMMA:
			item.Sep = ','
			p.next()
		}
		item.S = p.span(start)
		s.Items = append(s.Items, item)
		if item.Sep == 0 {
			break
		}
	}
	s.S = p.span(t.Span.Start)
	return s
}

// parsePrompt parses an optional string-literal prompt followed by ';' or ','.
func (p *parser) parsePrompt() (ast.Expr, byte) {
	if p.kind() != lexer.STRING || (p.peekKind(1) != lexer.SEMI && p.peekKind(1) != lexer.COMMA) {
		return nil, 0
	}
	t := p.next()
	sep := byte(';')
	if p.next().Kind == lexer.COMMA {
		sep = ','
	}
	return &ast.StringLit{Base: ast.Base{S: t.Span}, Value: t.Text}, sep
}

func (p *parser) parseTarget() ast.Expr {
	if p.isEOS() {
		t := p.cur()
		p.errorAt(t.Span, "WB1010", "expected", "variable", "found", describe(t))
		return &ast.BadExpr{Base: ast.Base{S: source.Span{Start: t.Span.Start, End: t.Span.Start}}}
	}
	return p.parseExpr()
}

func parseInput(p *parser) ast.Stmt {
	t := p.next()
	s := &ast.InputStmt{}
	s.Prompt, s.PromptSep = p.parsePrompt()
	s.Targets = append(s.Targets, p.parseTarget())
	for p.got(lexer.COMMA) {
		s.Targets = append(s.Targets, p.parseTarget())
	}
	s.S = p.span(t.Span.Start)
	return s
}

func parseLine(p *parser) ast.Stmt {
	t := p.next()
	if t.Kind == lexer.LINE {
		if p.kind() != lexer.INPUT {
			p.errorAt(t.Span, "WB4001", "feature", "Line graphics")
			p.skipToEOS()
			return p.bad(t)
		}
		p.next()
	}
	s := &ast.LineInputStmt{}
	s.Prompt, s.PromptSep = p.parsePrompt()
	s.Target = p.parseTarget()
	s.S = p.span(t.Span.Start)
	return s
}

// labelRef parses a label reference (name or line number); nil after an error.
func (p *parser) labelRef() *ast.Ident {
	t := p.cur()
	if t.Kind != lexer.IDENT && t.Kind != lexer.INT {
		p.errorAt(t.Span, "WB1010", "expected", "label", "found", describe(t))
		return nil
	}
	p.next()
	return &ast.Ident{Base: ast.Base{S: t.Span}, Name: t.Text}
}

func parseGoTo(p *parser) ast.Stmt {
	t := p.next()
	label := p.labelRef()
	if label == nil {
		p.skipToEOS()
		return p.bad(t)
	}
	return &ast.GoToStmt{Base: ast.Base{S: p.span(t.Span.Start)}, Label: label}
}

func parseRestore(p *parser) ast.Stmt {
	t := p.next()
	s := &ast.RestoreStmt{}
	if !p.isEOS() {
		s.Label = p.labelRef()
	}
	s.S = p.span(t.Span.Start)
	return s
}

func parseEnd(p *parser) ast.Stmt {
	t := p.next()
	s := &ast.EndStmt{}
	if !p.isEOS() {
		s.Code = p.parseExpr()
	}
	s.S = p.span(t.Span.Start)
	return s
}

func parseStop(p *parser) ast.Stmt {
	t := p.next()
	return &ast.StopStmt{Base: ast.Base{S: t.Span}}
}

func exitKind(k lexer.Kind) (ast.BlockKind, bool) {
	switch k {
	case lexer.FOR:
		return ast.BlockFor, true
	case lexer.DO:
		return ast.BlockDo, true
	case lexer.WHILE:
		return ast.BlockWhile, true
	case lexer.SUB:
		return ast.BlockSub, true
	case lexer.FUNCTION:
		return ast.BlockFunction, true
	case lexer.SELECT:
		return ast.BlockSelect, true
	}
	return 0, false
}

func parseExit(p *parser) ast.Stmt {
	t := p.next()
	kind, ok := exitKind(p.kind())
	if !ok {
		p.errorAt(p.cur().Span, "WB1010", "expected", "For, Do, While, Sub, Function or Select", "found", describe(p.cur()))
		p.skipToEOS()
		return p.bad(t)
	}
	p.next()
	s := &ast.ExitStmt{Base: ast.Base{S: p.span(t.Span.Start)}, Kind: kind}
	if !p.inside(kind) {
		p.errorAt(s.S, "WB1020", "kind", kind.Title())
	}
	return s
}

func parseContinue(p *parser) ast.Stmt {
	t := p.next()
	kind, ok := exitKind(p.kind())
	if !ok || (kind != ast.BlockFor && kind != ast.BlockDo && kind != ast.BlockWhile) {
		p.errorAt(p.cur().Span, "WB1010", "expected", "For, Do or While", "found", describe(p.cur()))
		p.skipToEOS()
		return p.bad(t)
	}
	p.next()
	s := &ast.ContinueStmt{Base: ast.Base{S: p.span(t.Span.Start)}, Kind: kind}
	if !p.inside(kind) {
		p.errorAt(s.S, "WB1021", "kind", kind.Title())
	}
	return s
}

func parseReturn(p *parser) ast.Stmt {
	t := p.next()
	s := &ast.ReturnStmt{}
	if !p.isEOS() {
		s.Value = p.parseExpr()
	}
	s.S = p.span(t.Span.Start)
	switch {
	case p.proc == nil:
		p.errorAt(s.S, "WB1024")
	case !p.proc.Function && s.Value != nil:
		p.errorAt(s.S, "WB1022")
	case p.proc.Function && s.Value == nil:
		p.errorAt(s.S, "WB1023")
	}
	return s
}

func parseData(p *parser) ast.Stmt {
	t := p.next()
	s := &ast.DataStmt{}
	for {
		start := p.cur()
		item := &ast.DataItem{}
		sign := ""
		if k := p.kind(); k == lexer.MINUS || k == lexer.PLUS {
			sign = p.next().Text
		}
		v := p.cur()
		switch {
		case v.Kind == lexer.INT || v.Kind == lexer.FLOAT:
			p.next()
			item.Text = sign + v.Text
		case v.Kind == lexer.STRING && sign == "":
			p.next()
			item.String = true
			item.Text = v.Text
		default:
			p.errorAt(v.Span, "WB1010", "expected", "number or string", "found", describe(v))
			p.skipToEOS()
			s.S = p.span(t.Span.Start)
			return s
		}
		item.S = p.span(start.Span.Start)
		s.Items = append(s.Items, item)
		if !p.got(lexer.COMMA) {
			break
		}
	}
	s.S = p.span(t.Span.Start)
	return s
}

func parseRead(p *parser) ast.Stmt {
	t := p.next()
	s := &ast.ReadStmt{}
	s.Targets = append(s.Targets, p.parseTarget())
	for p.got(lexer.COMMA) {
		s.Targets = append(s.Targets, p.parseTarget())
	}
	s.S = p.span(t.Span.Start)
	return s
}

func parseOption(p *parser) ast.Stmt {
	t := p.next()
	if p.seenCode || p.proc != nil {
		p.errorAt(t.Span, "WB1026")
	}
	nameTok := p.cur()
	if nameTok.Kind != lexer.IDENT {
		p.expect(lexer.IDENT, "option name")
		p.skipToEOS()
		return p.bad(t)
	}
	p.next()
	lower := strings.ToLower(nameTok.Text)
	if lower != "explicit" && lower != "checked" {
		p.errorAt(nameTok.Span, "WB1025", "name", nameTok.Text)
		p.skipToEOS()
		return p.bad(t)
	}
	on := true
	switch {
	case p.kind() == lexer.ON:
		p.next()
	case p.kind() == lexer.IDENT && strings.EqualFold(p.cur().Text, "off"):
		p.next()
		on = false
	}
	return &ast.OptionStmt{Base: ast.Base{S: p.span(t.Span.Start)}, Name: lower, On: on}
}

func parseUnsupported(p *parser) ast.Stmt {
	t := p.next()
	feature := t.Text
	switch t.Kind {
	case lexer.GOSUB:
		feature = "GoSub"
	case lexer.ON:
		feature = "On ... GoTo"
	case lexer.TRY:
		feature = "Try"
	case lexer.CLASS:
		feature = "Class"
	case lexer.ENUM:
		feature = "Enum"
	case lexer.IMPORT:
		feature = "Import"
	}
	p.errorAt(t.Span, "WB4001", "feature", feature)
	p.skipToEOS()
	return p.bad(t)
}
```

- [ ] **Step 6: Run the tests and watch them pass.**

```bash
go test ./internal/wasbas/parser/ -count=1
```
Expected: `ok  	aurago/internal/wasbas/parser`

- [ ] **Step 7: Check formatting and vet.**

```bash
gofmt -l internal/wasbas/parser
go vet ./internal/wasbas/parser/
```
Expected: no output.

- [ ] **Step 8: Commit.**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): parser core with expressions, simple statements and recovery" -- internal/wasbas/parser/parser.go internal/wasbas/parser/expr.go internal/wasbas/parser/stmt.go internal/wasbas/parser/parser_test.go internal/wasbas/parser/golden_test.go internal/wasbas/testdata/parse/expr.bas internal/wasbas/testdata/parse/expr.ast internal/wasbas/testdata/parse/print_call.bas internal/wasbas/testdata/parse/print_call.ast
```

---

### Task A6: parser declarations

**Files:**
- Create: `internal/wasbas/parser/decl.go`
- Test: `internal/wasbas/parser/decl_test.go`
- Test data: `internal/wasbas/testdata/parse/decl.bas`, `decl.ast`, `decl_array.bas`, `decl_array.ast`

Declarations are parsed as follows:
- **Dim, Static and Dim Shared** all produce `DimStmt`.
- **Type sharing.** A later `As T` is copied to earlier variables that have neither `As` nor an initializer. The `TypeRef` pointer is shared.
- **Spans.** A `TypeRef` span covers only the type name. A `Param` span runs from its first modifier to its last part.
- **Nested declarations.** `Type` inside a procedure is WB1019; it is parsed and then dropped. A procedure body ends at `End Sub`/`End Function`, or at the next `Sub`/`Function` keyword, which gives WB1013.

- [ ] **Step 1: Write the failing tests and goldens.**

File: `internal/wasbas/parser/decl_test.go`
```go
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
}
```

File: `internal/wasbas/testdata/parse/decl.bas`
```bas
Dim a, b As Integer, s = "x"
Const N As Long = 10
Sub P(ByRef v As Double, Optional n As Integer = 1)
End Sub
```

File: `internal/wasbas/testdata/parse/decl.ast`
```text
File @1:1-5:1
  Body:
    DimStmt @1:1-1:29
      Vars:
        DimVar @1:5-1:6
          Name:
            Ident @1:5-1:6 name="a"
          Type:
            TypeRef @1:13-1:20
              Name:
                Ident @1:13-1:20 name="Integer"
        DimVar @1:8-1:20
          Name:
            Ident @1:8-1:9 name="b"
          Type:
            TypeRef @1:13-1:20
              Name:
                Ident @1:13-1:20 name="Integer"
        DimVar @1:22-1:29
          Name:
            Ident @1:22-1:23 name="s"
          Init:
            StringLit @1:26-1:29 value="x"
    ConstStmt @2:1-2:21
      Items:
        ConstItem @2:7-2:21
          Name:
            Ident @2:7-2:8 name="N"
          Type:
            TypeRef @2:12-2:16
              Name:
                Ident @2:12-2:16 name="Long"
          Value:
            IntLit @2:19-2:21 value=10 text="10"
    ProcDecl @3:1-4:8
      Name:
        Ident @3:5-3:6 name="P"
      Params:
        Param @3:7-3:24 mode=byref
          Name:
            Ident @3:13-3:14 name="v"
          Type:
            TypeRef @3:18-3:24
              Name:
                Ident @3:18-3:24 name="Double"
        Param @3:26-3:51 optional=true
          Name:
            Ident @3:35-3:36 name="n"
          Type:
            TypeRef @3:40-3:47
              Name:
                Ident @3:40-3:47 name="Integer"
          Default:
            IntLit @3:50-3:51 value=1 text="1"
```

File: `internal/wasbas/testdata/parse/decl_array.bas`
```bas
Type Pt
  x As Single
  c(2) As Integer
End Type
ReDim Preserve m(1 To 3, 4)
Dim d() As Long
```

File: `internal/wasbas/testdata/parse/decl_array.ast`
```text
File @1:1-7:1
  Body:
    TypeDecl @1:1-4:9
      Name:
        Ident @1:6-1:8 name="Pt"
      Fields:
        FieldDecl @2:3-2:14
          Name:
            Ident @2:3-2:4 name="x"
          Type:
            TypeRef @2:8-2:14
              Name:
                Ident @2:8-2:14 name="Single"
        FieldDecl @3:3-3:18
          Name:
            Ident @3:3-3:4 name="c"
          Dims:
            Bound @3:5-3:6
              Upper:
                IntLit @3:5-3:6 value=2 text="2"
          Type:
            TypeRef @3:11-3:18
              Name:
                Ident @3:11-3:18 name="Integer"
    ReDimStmt @5:1-5:28 preserve=true
      Items:
        ReDimItem @5:16-5:28
          Name:
            Ident @5:16-5:17 name="m"
          Dims:
            Bound @5:18-5:24
              Lower:
                IntLit @5:18-5:19 value=1 text="1"
              Upper:
                IntLit @5:23-5:24 value=3 text="3"
            Bound @5:26-5:27
              Upper:
                IntLit @5:26-5:27 value=4 text="4"
    DimStmt @6:1-6:16
      Vars:
        DimVar @6:5-6:16 dynamic=true rank=1
          Name:
            Ident @6:5-6:6 name="d"
          Type:
            TypeRef @6:12-6:16
              Name:
                Ident @6:12-6:16 name="Long"
```

- [ ] **Step 2: Run the tests and watch them fail.**

```bash
go test ./internal/wasbas/parser/ -count=1
```
Expected: FAIL. Look for `--- FAIL: TestDeclarationShapes`, `--- FAIL: TestDeclarationErrors`, `--- FAIL: TestParseGoldens/decl` and `--- FAIL: TestParseGoldens/decl_array`. The cause is that `Dim` still reports WB1011.

- [ ] **Step 3: Implement declarations.**

File: `internal/wasbas/parser/decl.go`
```go
package parser

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/lexer"
)

func init() {
	stmtParsers[lexer.DIM] = parseDim
	stmtParsers[lexer.STATIC] = parseDim
	stmtParsers[lexer.CONST] = parseConst
	stmtParsers[lexer.REDIM] = parseReDim
	stmtParsers[lexer.ERASE] = parseErase
	stmtParsers[lexer.TYPE] = parseTypeDecl
	stmtParsers[lexer.SUB] = parseProc
	stmtParsers[lexer.FUNCTION] = parseProc
}

// parseTypeRef parses a type name after "As"; nil after an error.
func (p *parser) parseTypeRef() *ast.TypeRef {
	if p.kind() != lexer.IDENT {
		p.expect(lexer.IDENT, "type name")
		return nil
	}
	name := p.ident()
	return &ast.TypeRef{Base: ast.Base{S: name.S}, Name: name}
}

func (p *parser) parseBound() *ast.Bound {
	start := p.cur().Span.Start
	b := &ast.Bound{}
	x := p.parseExpr()
	if p.got(lexer.TO) {
		b.Lower = x
		b.Upper = p.parseExpr()
	} else {
		b.Upper = x
	}
	b.S = p.span(start)
	return b
}

// parseDimList parses the part after "(" up to and including ")": either
// bounds ("10", "1 To 3, 4") or the dynamic forms "()" and "(,)".
func (p *parser) parseDimList() (dims []*ast.Bound, dynamic bool, rank int) {
	if k := p.kind(); k == lexer.RPAREN || k == lexer.COMMA {
		rank = 1
		for p.got(lexer.COMMA) {
			rank++
		}
		p.expect(lexer.RPAREN, "')'")
		return nil, true, rank
	}
	for {
		dims = append(dims, p.parseBound())
		if !p.got(lexer.COMMA) {
			break
		}
	}
	p.expect(lexer.RPAREN, "',' or ')'")
	return dims, false, len(dims)
}

func parseDim(p *parser) ast.Stmt {
	t := p.next()
	d := &ast.DimStmt{Static: t.Kind == lexer.STATIC}
	if t.Kind == lexer.DIM && p.got(lexer.SHARED) {
		d.Shared = true
	}
	for {
		v := p.parseDimVar()
		if v == nil {
			break
		}
		d.Vars = append(d.Vars, v)
		if !p.got(lexer.COMMA) {
			break
		}
	}
	shareTypes(d.Vars)
	d.S = p.span(t.Span.Start)
	return d
}

func (p *parser) parseDimVar() *ast.DimVar {
	if p.kind() != lexer.IDENT {
		p.expect(lexer.IDENT, "variable name")
		p.skipToEOS()
		return nil
	}
	name := p.ident()
	v := &ast.DimVar{Name: name}
	if p.got(lexer.LPAREN) {
		v.Dims, v.Dynamic, v.Rank = p.parseDimList()
	}
	if p.got(lexer.AS) {
		v.Type = p.parseTypeRef()
	}
	if p.got(lexer.EQ) {
		v.Init = p.parseExpr()
	}
	v.S = p.span(name.S.Start)
	return v
}

// shareTypes applies the FreeBASIC rule "Dim a, b As Integer": a later As T is
// copied to earlier variables that have neither As nor an initializer.
func shareTypes(vars []*ast.DimVar) {
	var carry *ast.TypeRef
	for i := len(vars) - 1; i >= 0; i-- {
		v := vars[i]
		if v.Type != nil {
			carry = v.Type
		} else if v.Init == nil {
			v.Type = carry
		}
	}
}

func parseConst(p *parser) ast.Stmt {
	t := p.next()
	s := &ast.ConstStmt{}
	for {
		if p.kind() != lexer.IDENT {
			p.expect(lexer.IDENT, "constant name")
			p.skipToEOS()
			break
		}
		item := &ast.ConstItem{Name: p.ident()}
		if p.got(lexer.AS) {
			item.Type = p.parseTypeRef()
		}
		if _, ok := p.expect(lexer.EQ, "'='"); !ok {
			p.skipToEOS()
			item.S = p.span(item.Name.S.Start)
			s.Items = append(s.Items, item)
			break
		}
		item.Value = p.parseExpr()
		item.S = p.span(item.Name.S.Start)
		s.Items = append(s.Items, item)
		if !p.got(lexer.COMMA) {
			break
		}
	}
	s.S = p.span(t.Span.Start)
	return s
}

func parseReDim(p *parser) ast.Stmt {
	t := p.next()
	s := &ast.ReDimStmt{Preserve: p.got(lexer.PRESERVE)}
	for {
		if p.kind() != lexer.IDENT {
			p.expect(lexer.IDENT, "array name")
			p.skipToEOS()
			break
		}
		item := &ast.ReDimItem{Name: p.ident()}
		if _, ok := p.expect(lexer.LPAREN, "'('"); ok {
			dims, dynamic, _ := p.parseDimList()
			if dynamic {
				p.errorAt(item.Name.S, "WB1010", "expected", "array bounds", "found", "'()'")
			}
			item.Dims = dims
		}
		if p.got(lexer.AS) {
			item.Type = p.parseTypeRef()
		}
		item.S = p.span(item.Name.S.Start)
		s.Items = append(s.Items, item)
		if !p.got(lexer.COMMA) {
			break
		}
	}
	s.S = p.span(t.Span.Start)
	return s
}

func parseErase(p *parser) ast.Stmt {
	t := p.next()
	s := &ast.EraseStmt{}
	for {
		if p.kind() != lexer.IDENT {
			p.expect(lexer.IDENT, "array name")
			p.skipToEOS()
			break
		}
		s.Names = append(s.Names, p.ident())
		if !p.got(lexer.COMMA) {
			break
		}
	}
	s.S = p.span(t.Span.Start)
	return s
}

// parseTypeDecl parses Type ... End Type. Inside a procedure it reports WB1019,
// parses the block and returns nil.
func parseTypeDecl(p *parser) ast.Stmt {
	t := p.next()
	inProc := p.proc != nil
	if inProc {
		p.errorAt(t.Span, "WB1019", "kind", "Type")
	}
	d := &ast.TypeDecl{}
	if p.kind() == lexer.IDENT {
		d.Name = p.ident()
	} else {
		p.expect(lexer.IDENT, "type name")
	}
	p.endStmt()
	if !p.push("Type", 0, t.Span) {
		return nil
	}
	for {
		for p.kind() == lexer.NEWLINE || p.kind() == lexer.COLON {
			p.next()
		}
		if p.kind() == lexer.EOF || p.closesOuter() {
			break
		}
		if f := p.parseField(); f != nil {
			d.Fields = append(d.Fields, f)
		}
		p.endStmt()
	}
	p.pop()
	if p.closer() == "Type" {
		p.next()
		p.next()
	} else {
		p.missing(t, "Type")
	}
	d.S = p.span(t.Span.Start)
	if inProc {
		return nil
	}
	return d
}

func (p *parser) parseField() *ast.FieldDecl {
	if p.kind() != lexer.IDENT {
		p.expect(lexer.IDENT, "field name")
		p.skipToEOS()
		return nil
	}
	f := &ast.FieldDecl{Name: p.ident()}
	if p.got(lexer.LPAREN) {
		dims, dynamic, _ := p.parseDimList()
		if dynamic {
			p.errorAt(f.Name.S, "WB1010", "expected", "array bounds", "found", "'()'")
		}
		f.Dims = dims
	}
	if p.got(lexer.AS) {
		f.Type = p.parseTypeRef()
	} else {
		p.errorAt(f.Name.S, "WB1029", "name", f.Name.Name)
	}
	f.S = p.span(f.Name.S.Start)
	return f
}

func parseProc(p *parser) ast.Stmt {
	t := p.next()
	d := &ast.ProcDecl{Function: t.Kind == lexer.FUNCTION}
	kind, name := ast.BlockSub, "Sub"
	if d.Function {
		kind, name = ast.BlockFunction, "Function"
	}
	if p.kind() == lexer.IDENT {
		d.Name = p.ident()
	} else {
		p.expect(lexer.IDENT, name+" name")
	}
	if p.got(lexer.LPAREN) {
		d.Params = p.parseParams()
	}
	if d.Function && p.got(lexer.AS) {
		d.Result = p.parseTypeRef()
	}
	d.HeaderSpan = p.span(t.Span.Start)
	p.endStmt()
	if !p.push(name, kind, t.Span) {
		return d
	}
	p.proc = d
	d.Body = p.parseBlock()
	p.proc = nil
	p.pop()
	if p.closer() == name {
		end := p.next()
		p.next()
		d.EndSpan = p.span(end.Span.Start)
	} else {
		p.missing(t, name)
	}
	d.S = p.span(t.Span.Start)
	return d
}

// parseParams parses parameters after "(" up to and including ")".
func (p *parser) parseParams() []*ast.Param {
	params := []*ast.Param{}
	if p.got(lexer.RPAREN) {
		return params
	}
	for {
		params = append(params, p.parseParam())
		if p.got(lexer.COMMA) {
			continue
		}
		p.expect(lexer.RPAREN, "',' or ')'")
		return params
	}
}

func (p *parser) parseParam() *ast.Param {
	start := p.cur().Span.Start
	prm := &ast.Param{}
	for done := false; !done; {
		switch p.kind() {
		case lexer.OPTIONAL:
			p.next()
			prm.Optional = true
		case lexer.BYVAL:
			p.next()
			prm.Mode = ast.ModeByVal
		case lexer.BYREF:
			p.next()
			prm.Mode = ast.ModeByRef
		default:
			done = true
		}
	}
	if p.kind() != lexer.IDENT {
		p.expect(lexer.IDENT, "parameter name")
		prm.S = p.span(start)
		return prm
	}
	prm.Name = p.ident()
	if p.got(lexer.LPAREN) {
		prm.Array = true
		prm.Rank = 1
		for p.got(lexer.COMMA) {
			prm.Rank++
		}
		p.expect(lexer.RPAREN, "')'")
	}
	if p.got(lexer.AS) {
		prm.Type = p.parseTypeRef()
	}
	if p.got(lexer.EQ) {
		prm.Default = p.parseExpr()
	}
	prm.S = p.span(start)
	return prm
}
```

- [ ] **Step 4: Run the tests and watch them pass.**

```bash
go test ./internal/wasbas/parser/ -count=1
```
Expected: `ok  	aurago/internal/wasbas/parser`

- [ ] **Step 5: Check formatting and vet.**

```bash
gofmt -l internal/wasbas/parser
go vet ./internal/wasbas/parser/
```
Expected: no output.

- [ ] **Step 6: Commit.**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): parse declarations, TYPEs and procedures" -- internal/wasbas/parser/decl.go internal/wasbas/parser/decl_test.go internal/wasbas/testdata/parse/decl.bas internal/wasbas/testdata/parse/decl.ast internal/wasbas/testdata/parse/decl_array.bas internal/wasbas/testdata/parse/decl_array.ast
```

---

### Task A7: parser control flow and parse goldens

**Files:**
- Create: `internal/wasbas/parser/control.go`
- Test: `internal/wasbas/parser/control_test.go`
- Test data: `internal/wasbas/testdata/parse/control.bas`, `control.ast`, `select_io.bas`, `select_io.ast`

Control-flow parsing works like this:
- **If.** If is single-line when anything other than the end of the line follows `Then`. In single-line form, `Else` binds to the innermost single-line If, and For/Do/While/Select/Sub/Function/Type are WB1027.
- **Select Case.** `Case` items accept `Is <op> x`, a bare `<op> x`, `x To y` and `x`. A statement before the first `Case` is WB1010.
- **For Each** is WB4001.
- **Spans.** A `CaseClause` span runs from `Case` to the end of its last body statement.

- [ ] **Step 1: Write the failing tests and goldens.**

File: `internal/wasbas/parser/control_test.go`
```go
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
		{"For Each x In a\nNext", "WB4001@1:1 WB1014@2:1"},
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
```

File: `internal/wasbas/testdata/parse/control.bas`
```bas
If a Then b = 1 Else Stop
For i = 1 To 3 Step 2
Next
Do
Loop Until x
```

File: `internal/wasbas/testdata/parse/control.ast`
```text
File @1:1-6:1
  Body:
    IfStmt @1:1-1:26 hasElse=true singleLine=true
      Cond:
        Ident @1:4-1:5 name="a"
      Then:
        AssignStmt @1:11-1:16 op=assign
          Target:
            Ident @1:11-1:12 name="b"
          Value:
            IntLit @1:15-1:16 value=1 text="1"
      Else:
        StopStmt @1:22-1:26
    ForStmt @2:1-3:5
      Var:
        Ident @2:5-2:6 name="i"
      Start:
        IntLit @2:9-2:10 value=1 text="1"
      End:
        IntLit @2:14-2:15 value=3 text="3"
      Step:
        IntLit @2:21-2:22 value=2 text="2"
    DoStmt @4:1-5:13 test=post until=true
      Cond:
        Ident @5:12-5:13 name="x"
```

File: `internal/wasbas/testdata/parse/select_io.bas`
```bas
Select Case k
Case 1, 2 To 3, Is > 4
  Input "n"; v
Case Else
End Select
Data -1, "a"
```

File: `internal/wasbas/testdata/parse/select_io.ast`
```text
File @1:1-7:1
  Body:
    SelectStmt @1:1-5:11
      Subject:
        Ident @1:13-1:14 name="k"
      Cases:
        CaseClause @2:1-3:15
          Items:
            CaseItem @2:6-2:7 kind=value
              X:
                IntLit @2:6-2:7 value=1 text="1"
            CaseItem @2:9-2:15 kind=range
              X:
                IntLit @2:9-2:10 value=2 text="2"
              Y:
                IntLit @2:14-2:15 value=3 text="3"
            CaseItem @2:17-2:23 kind=is op=gt
              X:
                IntLit @2:22-2:23 value=4 text="4"
          Body:
            InputStmt @3:3-3:15 promptSep=;
              Prompt:
                StringLit @3:9-3:12 value="n"
              Targets:
                Ident @3:14-3:15 name="v"
        CaseClause @4:1-4:10 else=true
    DataStmt @6:1-6:13
      Items:
        DataItem @6:6-6:8 text="-1"
        DataItem @6:10-6:13 string=true text="a"
```

- [ ] **Step 2: Run the tests and watch them fail.**

```bash
go test ./internal/wasbas/parser/ -count=1
```
Expected: FAIL. Look for `--- FAIL: TestControlShapes`, `--- FAIL: TestControlErrors`, `--- FAIL: TestBlockDepthLimit`, `--- FAIL: TestParseGoldens/control` and `--- FAIL: TestParseGoldens/select_io`. The cause is that `If`/`For`/`Do`/`While`/`Select` still report WB1011.

- [ ] **Step 3: Implement control flow.**

File: `internal/wasbas/parser/control.go`
```go
package parser

import (
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/lexer"
)

func init() {
	stmtParsers[lexer.IF] = parseIf
	stmtParsers[lexer.SELECT] = parseSelect
	stmtParsers[lexer.FOR] = parseFor
	stmtParsers[lexer.DO] = parseDo
	stmtParsers[lexer.WHILE] = parseWhile
}

func parseIf(p *parser) ast.Stmt {
	t := p.next()
	s := &ast.IfStmt{Cond: p.parseExpr()}
	if _, ok := p.expect(lexer.THEN, "'Then'"); !ok {
		p.skipToEOS()
		s.S = p.span(t.Span.Start)
		return s
	}
	if k := p.kind(); k != lexer.NEWLINE && k != lexer.EOF {
		s.SingleLine = true
		p.singleLine++
		s.Then = p.singleLineStmts()
		if p.got(lexer.ELSE) {
			s.HasElse = true
			s.Else = p.singleLineStmts()
		}
		p.singleLine--
	} else {
		p.parseBlockIf(s, t)
	}
	s.S = p.span(t.Span.Start)
	return s
}

// singleLineStmts parses ':'-separated statements up to the end of the line or 'Else'.
func (p *parser) singleLineStmts() []ast.Stmt {
	var list []ast.Stmt
	for {
		for p.kind() == lexer.COLON {
			p.next()
		}
		if k := p.kind(); k == lexer.NEWLINE || k == lexer.EOF || k == lexer.ELSE {
			return list
		}
		start := p.pos
		if st := p.parseStmt(); st != nil {
			list = append(list, st)
		}
		p.endStmt()
		if p.pos == start {
			p.next()
		}
	}
}

func (p *parser) parseBlockIf(s *ast.IfStmt, t lexer.Token) {
	if !p.push("If", 0, t.Span) {
		return
	}
	s.Then = p.parseBlock()
	for more := true; more; {
		c := p.cur()
		switch c.Kind {
		case lexer.ELSEIF:
			p.next()
			cl := &ast.ElseIfClause{Cond: p.parseExpr()}
			p.expect(lexer.THEN, "'Then'")
			p.endStmt()
			if s.HasElse {
				p.errorAt(c.Span, "WB1018", "clause", "ElseIf")
			}
			cl.Body = p.parseBlock()
			cl.S = p.span(c.Span.Start)
			if !s.HasElse {
				s.ElseIfs = append(s.ElseIfs, cl)
			}
		case lexer.ELSE:
			p.next()
			p.endStmt()
			if s.HasElse {
				p.errorAt(c.Span, "WB1018", "clause", "Else")
				p.parseBlock()
				continue
			}
			s.HasElse = true
			s.Else = p.parseBlock()
		default:
			more = false
		}
	}
	p.pop()
	if p.kind() == lexer.END && p.peekKind(1) == lexer.IF {
		p.next()
		p.next()
		return
	}
	p.missing(t, "If")
}

func parseSelect(p *parser) ast.Stmt {
	t := p.next()
	p.expect(lexer.CASE, "'Case'")
	s := &ast.SelectStmt{Subject: p.parseExpr()}
	p.endStmt()
	if !p.push("Select", ast.BlockSelect, t.Span) {
		s.S = p.span(t.Span.Start)
		return s
	}
	for p.kind() == lexer.NEWLINE || p.kind() == lexer.COLON {
		p.next()
	}
	if k := p.kind(); k != lexer.CASE && k != lexer.EOF && !p.closesOuter() {
		p.errorAt(p.cur().Span, "WB1010", "expected", "'Case'", "found", describe(p.cur()))
		p.parseBlock()
	}
	sawElse := false
	for p.kind() == lexer.CASE {
		c := p.next()
		cl := &ast.CaseClause{}
		if p.got(lexer.ELSE) {
			cl.Else = true
		} else {
			cl.Items = p.parseCaseItems()
		}
		if sawElse {
			p.errorAt(c.Span, "WB1017")
		}
		p.endStmt()
		cl.Body = p.parseBlock()
		cl.S = p.span(c.Span.Start)
		s.Cases = append(s.Cases, cl)
		sawElse = sawElse || cl.Else
	}
	p.pop()
	if p.kind() == lexer.END && p.peekKind(1) == lexer.SELECT {
		p.next()
		p.next()
	} else {
		p.missing(t, "Select")
	}
	s.S = p.span(t.Span.Start)
	return s
}

func (p *parser) parseCaseItems() []*ast.CaseItem {
	var items []*ast.CaseItem
	for {
		start := p.cur().Span.Start
		it := &ast.CaseItem{}
		switch {
		case p.got(lexer.IS):
			it.Kind = ast.CaseIs
			if op, ok := compareOp(p.kind()); ok {
				p.next()
				it.Op = op
			} else {
				p.errorAt(p.cur().Span, "WB1010", "expected", "comparison operator", "found", describe(p.cur()))
			}
			it.X = p.parseExpr()
		default:
			if op, ok := compareOp(p.kind()); ok {
				p.next()
				it.Kind, it.Op = ast.CaseIs, op
				it.X = p.parseExpr()
				break
			}
			it.Kind = ast.CaseValue
			it.X = p.parseExpr()
			if p.got(lexer.TO) {
				it.Kind = ast.CaseRange
				it.Y = p.parseExpr()
			}
		}
		it.S = p.span(start)
		items = append(items, it)
		if !p.got(lexer.COMMA) {
			return items
		}
	}
}

func parseFor(p *parser) ast.Stmt {
	t := p.next()
	if p.kind() == lexer.IDENT && strings.EqualFold(p.cur().Text, "each") && p.peekKind(1) == lexer.IDENT {
		p.errorAt(t.Span, "WB4001", "feature", "For Each")
		p.skipToEOS()
		return p.bad(t)
	}
	s := &ast.ForStmt{}
	if p.kind() == lexer.IDENT {
		s.Var = p.ident()
	} else {
		p.expect(lexer.IDENT, "loop variable")
	}
	p.expect(lexer.EQ, "'='")
	s.Start = p.parseExpr()
	p.expect(lexer.TO, "'To'")
	s.End = p.parseExpr()
	if p.got(lexer.STEP) {
		s.Step = p.parseExpr()
	}
	p.endStmt()
	if !p.push("For", ast.BlockFor, t.Span) {
		s.S = p.span(t.Span.Start)
		return s
	}
	s.Body = p.parseBlock()
	p.pop()
	if p.got(lexer.NEXT) {
		if p.kind() == lexer.IDENT {
			s.NextVar = p.ident()
			if s.Var != nil && !strings.EqualFold(s.NextVar.Name, s.Var.Name) {
				p.errorAt(s.NextVar.S, "WB1015", "found", s.NextVar.Name, "expected", s.Var.Name)
			}
		}
	} else {
		p.missing(t, "For")
	}
	s.S = p.span(t.Span.Start)
	return s
}

func parseDo(p *parser) ast.Stmt {
	t := p.next()
	s := &ast.DoStmt{}
	if k := p.kind(); k == lexer.WHILE || k == lexer.UNTIL {
		p.next()
		s.Test = ast.DoPre
		s.Until = k == lexer.UNTIL
		s.Cond = p.parseExpr()
	}
	p.endStmt()
	if !p.push("Do", ast.BlockDo, t.Span) {
		s.S = p.span(t.Span.Start)
		return s
	}
	s.Body = p.parseBlock()
	p.pop()
	if p.got(lexer.LOOP) {
		if k := p.kind(); k == lexer.WHILE || k == lexer.UNTIL {
			kt := p.next()
			cond := p.parseExpr()
			if s.Test == ast.DoPre {
				p.errorAt(kt.Span, "WB1016")
			} else {
				s.Test = ast.DoPost
				s.Until = k == lexer.UNTIL
				s.Cond = cond
			}
		}
	} else {
		p.missing(t, "Do")
	}
	s.S = p.span(t.Span.Start)
	return s
}

func parseWhile(p *parser) ast.Stmt {
	t := p.next()
	s := &ast.WhileStmt{Cond: p.parseExpr()}
	p.endStmt()
	if !p.push("While", ast.BlockWhile, t.Span) {
		s.S = p.span(t.Span.Start)
		return s
	}
	s.Body = p.parseBlock()
	p.pop()
	if !p.got(lexer.WEND) {
		p.missing(t, "While")
	}
	s.S = p.span(t.Span.Start)
	return s
}
```

- [ ] **Step 4: Run the tests and watch them pass.**

```bash
go test ./internal/wasbas/parser/ -count=1
```
Expected: `ok  	aurago/internal/wasbas/parser`

- [ ] **Step 5: Check formatting and vet, then run the batch-2 frontend packages so far.**

```bash
gofmt -l internal/wasbas/parser
go vet ./internal/wasbas/parser/
go test ./internal/wasbas/source/ ./internal/wasbas/diag/ ./internal/wasbas/lexer/ ./internal/wasbas/ast/ ./internal/wasbas/parser/ -count=1
```
Expected: gofmt and vet print nothing, and all five packages report `ok`.

- [ ] **Step 6: Commit.**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): parse control flow, Select Case and loops" -- internal/wasbas/parser/control.go internal/wasbas/parser/control_test.go internal/wasbas/testdata/parse/control.bas internal/wasbas/testdata/parse/control.ast internal/wasbas/testdata/parse/select_io.bas internal/wasbas/testdata/parse/select_io.ast
```

### Task A8: types + ConstValue folding

**Files:**
- Create: `internal/wasbas/types/types.go`, `internal/wasbas/types/const.go`
- Test: `internal/wasbas/types/types_test.go`, `internal/wasbas/types/const_test.go`

The type model is exactly Part 0 §4.4. On top of it, A8 adds folding helpers that are internal to Part A:
- **Value constructors:** `NewInt`, `NewFloat`, `NewBool`, `NewString`.
- **`Convert`**, which follows the runtime conversion rules: float→int rounds half to even, with the `check.f2i` range; Long→Integer gets a range check; Boolean becomes −1/0; Double→Single rounds once.
- **`FoldUnary` and `FoldBinary`.** They use an `Op` enum whose values 1–21 equal `ast.BinaryOp`, so sema converts with `types.Op(op)`; the unary ops follow at 22–24. Results match the runtime ops bit for bit:
  - Integers wrap, or give `ErrOverflow` under `checked`. `\` and `Mod` by zero give `ErrDivZero`.
  - `/` follows IEEE.
  - Single arithmetic rounds to float32 after every op, and every float result passes through an explicit conversion, so Go cannot fuse operations.
  - String comparison is ordinal by UTF-16 code unit.
- **What is not folded.** `ErrNotConst` covers `&` with a float operand (formatting is `numfmt`'s job) and any `^` whose result is not obviously exact. `^` is folded only for an integer base, an integer exponent 0..64, and |result| ≤ 2^53, because only then does every pow algorithm agree with `rt_pow`.
- **Typing is sema's job.** Callers must pass both operands already converted to the operation type, except for `&`.

- [ ] **Step 1: Write the failing tests.**

File: `internal/wasbas/types/types_test.go`
```go
package types

import "testing"

func TestBasicTypes(t *testing.T) {
	cases := []struct {
		typ  Type
		kind Kind
		name string
	}{
		{TInteger, Integer, "Integer"},
		{TLong, Long, "Long"},
		{TSingle, Single, "Single"},
		{TDouble, Double, "Double"},
		{TBoolean, Boolean, "Boolean"},
		{TString, String, "String"},
		{TVoid, Void, "Void"},
		{TInvalid, Invalid, "invalid"},
	}
	for _, c := range cases {
		if c.typ.Kind() != c.kind || c.typ.String() != c.name {
			t.Errorf("%v: kind %d name %q, want %d %q", c.typ, c.typ.Kind(), c.typ.String(), c.kind, c.name)
		}
	}
	if !IsNumeric(TSingle) || IsNumeric(TBoolean) || !IsInteger(TLong) || IsInteger(TDouble) || !IsFloat(TSingle) || IsFloat(TLong) {
		t.Error("numeric predicates are wrong")
	}
	if IsNumeric(nil) || IsInteger(nil) || IsFloat(nil) {
		t.Error("predicates must accept nil")
	}
}

func TestArrays(t *testing.T) {
	a := NewArray(TInteger, 1)
	if NewArray(TInteger, 1) != a || NewArray(TInteger, 2) == a {
		t.Fatal("NewArray must intern by (elem, rank)")
	}
	if a.Kind() != Array || a.String() != "Integer()" {
		t.Errorf("Integer() = %d %q", a.Kind(), a.String())
	}
	if s := NewArray(TDouble, 2).String(); s != "Double(,)" {
		t.Errorf("Double(,) = %q", s)
	}
	pt := &StructType{Name: "Point"}
	if s := NewArray(pt, 1).String(); s != "Point()" {
		t.Errorf("Point() = %q", s)
	}
	if !Identical(&ArrayType{Elem: TInteger, Rank: 1}, a) {
		t.Error("structurally equal arrays must be identical")
	}
}

func TestSignatures(t *testing.T) {
	sig := &Signature{Params: []*Param{{Name: "a", Type: TInteger}, {Name: "s", Type: TString}}, Result: TLong}
	if sig.Kind() != Proc || sig.String() != "Function(Integer, String) As Long" {
		t.Errorf("signature = %d %q", sig.Kind(), sig.String())
	}
	sub := &Signature{Params: []*Param{{Name: "v", Type: NewArray(TDouble, 1), Array: true}}, Result: TVoid}
	if sub.String() != "Sub(Double())" {
		t.Errorf("sub signature = %q", sub.String())
	}
	same := &Signature{Params: []*Param{{Name: "x", Type: TInteger}, {Name: "y", Type: TString}}, Result: TLong}
	if !Identical(sig, same) {
		t.Error("structurally equal signatures must be identical")
	}
	byRef := &Signature{Params: []*Param{{Name: "x", Type: TInteger, ByRef: true}, {Name: "y", Type: TString}}, Result: TLong}
	if Identical(sig, byRef) || Identical(TInteger, TLong) || !Identical(nil, nil) || Identical(TInteger, nil) {
		t.Error("Identical is wrong")
	}
}

func TestWidensAndPromote(t *testing.T) {
	widen := []struct {
		from, to Type
		want     bool
	}{
		{TInteger, TLong, true},
		{TInteger, TSingle, true},
		{TInteger, TDouble, true},
		{TLong, TSingle, true},
		{TLong, TDouble, true},
		{TSingle, TDouble, true},
		{TInteger, TInteger, true},
		{TString, TString, true},
		{TLong, TInteger, false},
		{TDouble, TSingle, false},
		{TSingle, TLong, false},
		{TBoolean, TInteger, false},
		{TInteger, TBoolean, false},
		{TInteger, TString, false},
	}
	for _, c := range widen {
		if got := Widens(c.from, c.to); got != c.want {
			t.Errorf("Widens(%s, %s) = %v", c.from, c.to, got)
		}
	}
	promote := []struct{ a, b, want Type }{
		{TInteger, TInteger, TInteger},
		{TInteger, TLong, TLong},
		{TLong, TSingle, TSingle},
		{TInteger, TDouble, TDouble},
		{TSingle, TSingle, TSingle},
		{TBoolean, TInteger, nil},
		{TString, TInteger, nil},
	}
	for _, c := range promote {
		if got := Promote(c.a, c.b); got != c.want {
			t.Errorf("Promote(%s, %s) = %v, want %v", c.a, c.b, got, c.want)
		}
	}
}

func TestPrimitiveAndStruct(t *testing.T) {
	if Primitive("lOnG") != TLong || Primitive("string") != TString || Primitive("Byte") != nil || Primitive("Point") != nil {
		t.Error("Primitive is wrong")
	}
	s := &StructType{Name: "Point", Fields: []*Field{{Name: "X", Type: TDouble, Index: 0}, {Name: "y", Type: TDouble, Index: 1}}}
	if s.Kind() != Struct || s.String() != "Point" {
		t.Errorf("struct = %d %q", s.Kind(), s.String())
	}
	if s.Field("x") != s.Fields[0] || s.Field("Y").Index != 1 || s.Field("z") != nil {
		t.Error("StructType.Field must be case-insensitive")
	}
}
```

File: `internal/wasbas/types/const_test.go`
```go
package types

import (
	"errors"
	"math"
	"testing"
)

func sameConst(a, b ConstValue) bool {
	if !Identical(a.Type, b.Type) || a.I != b.I || a.S != b.S {
		return false
	}
	return a.F == b.F || (math.IsNaN(a.F) && math.IsNaN(b.F))
}

func TestConvert(t *testing.T) {
	cases := []struct {
		in   ConstValue
		to   Type
		want ConstValue
		err  error
	}{
		{NewInt(TLong, 70000), TInteger, ConstValue{Type: TInteger, I: 70000}, nil},
		{NewInt(TLong, 3000000000), TInteger, ConstValue{}, ErrOverflow},
		{NewInt(TLong, -5), TInteger, ConstValue{Type: TInteger, I: -5}, nil},
		{NewInt(TInteger, 7), TLong, ConstValue{Type: TLong, I: 7}, nil},
		{NewFloat(TDouble, 2.5), TInteger, ConstValue{Type: TInteger, I: 2}, nil},
		{NewFloat(TDouble, 3.5), TInteger, ConstValue{Type: TInteger, I: 4}, nil},
		{NewFloat(TDouble, -2.5), TInteger, ConstValue{Type: TInteger, I: -2}, nil},
		{NewFloat(TDouble, 2147483647.5), TInteger, ConstValue{}, ErrOverflow},
		{NewFloat(TDouble, -2147483648.5), TInteger, ConstValue{Type: TInteger, I: -2147483648}, nil},
		{NewFloat(TDouble, 1e19), TLong, ConstValue{}, ErrOverflow},
		{NewFloat(TDouble, math.NaN()), TInteger, ConstValue{}, ErrOverflow},
		{NewFloat(TDouble, 0.1), TSingle, ConstValue{Type: TSingle, F: float64(float32(0.1))}, nil},
		{NewFloat(TSingle, 0.1), TDouble, ConstValue{Type: TDouble, F: float64(float32(0.1))}, nil},
		{NewInt(TLong, 16777217), TSingle, ConstValue{Type: TSingle, F: 16777216}, nil},
		{NewBool(true), TInteger, ConstValue{Type: TInteger, I: -1}, nil},
		{NewBool(true), TDouble, ConstValue{Type: TDouble, F: -1}, nil},
		{NewString("1"), TInteger, ConstValue{}, ErrMismatch},
		{NewInt(TInteger, 1), TBoolean, ConstValue{}, ErrMismatch},
	}
	for i, c := range cases {
		got, err := Convert(c.in, c.to)
		if !errors.Is(err, c.err) || (c.err == nil && !sameConst(got, c.want)) {
			t.Errorf("case %d: Convert(%v, %s) = %+v, %v; want %+v, %v", i, c.in, c.to, got, err, c.want, c.err)
		}
	}
}

func TestFoldArithmetic(t *testing.T) {
	i32 := func(v int64) ConstValue { return NewInt(TInteger, v) }
	i64 := func(v int64) ConstValue { return NewInt(TLong, v) }
	f64 := func(v float64) ConstValue { return NewFloat(TDouble, v) }
	f32 := func(v float64) ConstValue { return NewFloat(TSingle, v) }
	cases := []struct {
		op      Op
		x, y    ConstValue
		checked bool
		want    ConstValue
		err     error
	}{
		{OpAdd, i32(2147483647), i32(1), false, i32(-2147483648), nil},
		{OpAdd, i32(2147483647), i32(1), true, ConstValue{}, ErrOverflow},
		{OpSub, i32(-2147483648), i32(1), false, i32(2147483647), nil},
		{OpMul, i64(3037000500), i64(3037000500), false, i64(-9223372036709301616), nil},
		{OpMul, i64(3037000500), i64(3037000500), true, ConstValue{}, ErrOverflow},
		{OpAdd, i64(math.MaxInt64), i64(1), true, ConstValue{}, ErrOverflow},
		{OpIntDiv, i32(7), i32(2), false, i32(3), nil},
		{OpIntDiv, i32(-7), i32(2), false, i32(-3), nil},
		{OpIntDiv, i32(7), i32(0), false, ConstValue{}, ErrDivZero},
		{OpIntDiv, i32(-2147483648), i32(-1), false, i32(-2147483648), nil},
		{OpIntDiv, i32(-2147483648), i32(-1), true, ConstValue{}, ErrOverflow},
		{OpMod, i32(-7), i32(2), false, i32(-1), nil},
		{OpMod, i32(7), i32(-1), false, i32(0), nil},
		{OpMod, i64(5), i64(0), false, ConstValue{}, ErrDivZero},
		{OpDiv, f64(1), f64(0), false, f64(math.Inf(1)), nil},
		{OpDiv, f32(1), f32(3), false, ConstValue{Type: TSingle, F: float64(float32(1) / float32(3))}, nil},
		{OpAdd, f32(0.1), f32(0.2), false, ConstValue{Type: TSingle, F: float64(float32(float32(0.1) + float32(0.2)))}, nil},
		{OpPow, f64(2), f64(10), false, f64(1024), nil},
		{OpPow, f64(2), f64(0.5), false, ConstValue{}, ErrNotConst},
		{OpPow, f64(3), f64(40), false, ConstValue{}, ErrNotConst},
		{OpPow, f64(2), f64(-1), false, ConstValue{}, ErrNotConst},
		{OpAdd, NewString("a"), NewString("b"), false, NewString("ab"), nil},
		{OpAdd, i32(1), i64(1), false, ConstValue{}, ErrMismatch},
		{OpDiv, i32(1), i32(2), false, ConstValue{}, ErrMismatch},
	}
	for i, c := range cases {
		got, err := FoldBinary(c.op, c.x, c.y, c.checked)
		if !errors.Is(err, c.err) || (c.err == nil && !sameConst(got, c.want)) {
			t.Errorf("case %d: FoldBinary(%d, %v, %v) = %+v, %v; want %+v, %v", i, c.op, c.x, c.y, got, err, c.want, c.err)
		}
	}
}

func TestFoldConcatCompareLogic(t *testing.T) {
	emoji, tilde := NewString(string(rune(0x1F600))), NewString(string(rune(0xFF5E)))
	nan := NewFloat(TDouble, math.NaN())
	cases := []struct {
		op   Op
		x, y ConstValue
		want ConstValue
		err  error
	}{
		{OpConcat, NewString("a"), NewInt(TInteger, 5), NewString("a5"), nil},
		{OpConcat, NewBool(true), NewString("!"), NewString("True!"), nil},
		{OpConcat, NewInt(TLong, -3), NewString(""), NewString("-3"), nil},
		{OpConcat, NewString("x"), NewFloat(TDouble, 1.5), ConstValue{}, ErrNotConst},
		{OpLt, NewInt(TInteger, 1), NewInt(TInteger, 2), NewBool(true), nil},
		{OpGe, NewString("a"), NewString("b"), NewBool(false), nil},
		{OpLt, emoji, tilde, NewBool(true), nil},
		{OpEq, nan, nan, NewBool(false), nil},
		{OpNe, nan, nan, NewBool(true), nil},
		{OpLt, NewBool(true), NewBool(false), NewBool(true), nil},
		{OpEq, NewInt(TInteger, 1), NewInt(TLong, 1), ConstValue{}, ErrMismatch},
		{OpAnd, NewInt(TInteger, 6), NewInt(TInteger, 3), NewInt(TInteger, 2), nil},
		{OpOr, NewBool(true), NewBool(false), NewBool(true), nil},
		{OpXor, NewInt(TLong, 5), NewInt(TLong, 3), NewInt(TLong, 6), nil},
		{OpEqv, NewInt(TInteger, 5), NewInt(TInteger, 3), NewInt(TInteger, -7), nil},
		{OpImp, NewBool(false), NewBool(false), NewBool(true), nil},
		{OpAndAlso, NewBool(true), NewBool(false), NewBool(false), nil},
		{OpOrElse, NewBool(false), NewBool(true), NewBool(true), nil},
		{OpAndAlso, NewInt(TInteger, 1), NewInt(TInteger, 1), ConstValue{}, ErrMismatch},
	}
	for i, c := range cases {
		got, err := FoldBinary(c.op, c.x, c.y, false)
		if !errors.Is(err, c.err) || (c.err == nil && !sameConst(got, c.want)) {
			t.Errorf("case %d: FoldBinary(%d) = %+v, %v; want %+v, %v", i, c.op, got, err, c.want, c.err)
		}
	}
}

func TestFoldUnaryAndString(t *testing.T) {
	minI := NewInt(TInteger, math.MinInt32)
	if got, err := FoldUnary(OpNeg, minI, false); err != nil || got.I != math.MinInt32 {
		t.Errorf("-MinInt32 unchecked = %+v, %v", got, err)
	}
	if _, err := FoldUnary(OpNeg, minI, true); !errors.Is(err, ErrOverflow) {
		t.Errorf("-MinInt32 checked: %v", err)
	}
	if got, _ := FoldUnary(OpNeg, NewFloat(TDouble, 0), false); !math.Signbit(got.F) {
		t.Error("-0.0 must keep its sign")
	}
	if got, _ := FoldUnary(OpNot, NewBool(true), false); got.I != 0 || got.Type != TBoolean {
		t.Errorf("Not True = %+v", got)
	}
	if got, _ := FoldUnary(OpNot, NewInt(TInteger, 0), false); got.I != -1 {
		t.Errorf("Not 0 = %+v", got)
	}
	if _, err := FoldUnary(OpPlus, NewString("a"), false); !errors.Is(err, ErrMismatch) {
		t.Errorf("+String: %v", err)
	}
	strs := []struct {
		c    ConstValue
		want string
	}{
		{NewInt(TLong, -3), "-3"},
		{NewBool(true), "True"},
		{NewString("ab"), "\"ab\""},
		{NewFloat(TSingle, 0.1), "0.1"},
		{NewFloat(TDouble, 0.5), "0.5"},
	}
	for _, s := range strs {
		if got := s.c.String(); got != s.want {
			t.Errorf("String() = %q, want %q", got, s.want)
		}
	}
	if NewInt(TInteger, 1<<32+5).I != 5 {
		t.Error("NewInt must wrap Integer values to 32 bits")
	}
}
```

- [ ] **Step 2: Run the tests and watch them fail.**

```bash
go test ./internal/wasbas/types/ -count=1
```
Expected: the build fails with errors such as `undefined: TInteger` and `undefined: NewInt`.

- [ ] **Step 3: Implement the type model.**

File: `internal/wasbas/types/types.go`
```go
// Package types is the WasBas type model (Part 0 section 4.4): basic types,
// interned array types, TYPE structs, procedure signatures, promotion and
// widening, and typed constants (const.go).
package types

import (
	"strings"
	"sync"

	"aurago/internal/wasbas/source"
)

// Kind classifies a type.
type Kind uint8

const (
	Invalid Kind = iota
	Void
	Integer
	Long
	Single
	Double
	Boolean
	String
	Array
	Struct
	Proc
)

// Type is any WasBas type. String gives "Integer", "String", "Integer()",
// "Double(,)", "Point", "Function(Integer, String) As Long".
type Type interface {
	Kind() Kind
	String() string
}

// Basic is a predeclared type.
type Basic struct {
	kind Kind
	name string
}

// Kind returns the basic kind.
func (b *Basic) Kind() Kind { return b.kind }

// String returns the type name.
func (b *Basic) String() string { return b.name }

// The predeclared types.
var (
	TInvalid = &Basic{Invalid, "invalid"}
	TVoid    = &Basic{Void, "Void"}
	TInteger = &Basic{Integer, "Integer"}
	TLong    = &Basic{Long, "Long"}
	TSingle  = &Basic{Single, "Single"}
	TDouble  = &Basic{Double, "Double"}
	TBoolean = &Basic{Boolean, "Boolean"}
	TString  = &Basic{String, "String"}
)

// ArrayType is an array of Elem with Rank dimensions.
type ArrayType struct {
	Elem Type
	Rank int
}

// Kind returns Array.
func (a *ArrayType) Kind() Kind { return Array }

// String returns "Elem()" with Rank-1 commas.
func (a *ArrayType) String() string {
	return a.Elem.String() + "(" + strings.Repeat(",", a.Rank-1) + ")"
}

type arrayKey struct {
	elem Type
	rank int
}

var arrayMu sync.Mutex

var arrayTypes = map[arrayKey]*ArrayType{}

// NewArray interns: identical (elem, rank) give the same pointer.
func NewArray(elem Type, rank int) *ArrayType {
	arrayMu.Lock()
	defer arrayMu.Unlock()
	k := arrayKey{elem: elem, rank: rank}
	if a, ok := arrayTypes[k]; ok {
		return a
	}
	a := &ArrayType{Elem: elem, Rank: rank}
	arrayTypes[k] = a
	return a
}

// StructType is a TYPE. Name is the declared spelling; Index is the position in
// sema.Program.Types.
type StructType struct {
	Name   string
	Fields []*Field
	Decl   source.Span
	Index  int
}

// Kind returns Struct.
func (s *StructType) Kind() Kind { return Struct }

// String returns the declared name.
func (s *StructType) String() string { return s.Name }

// Field returns the field with the given name (case-insensitive), or nil.
func (s *StructType) Field(name string) *Field {
	for _, f := range s.Fields {
		if strings.EqualFold(f.Name, name) {
			return f
		}
	}
	return nil
}

// Field is a TYPE field. Type is an *ArrayType for array fields, whose constant
// bounds are in Dims.
type Field struct {
	Name  string
	Type  Type
	Index int
	Decl  source.Span
	Dims  []Dim
}

// Dim is one constant array dimension.
type Dim struct{ Lower, Upper int64 }

// Param is a procedure parameter. ByRef is effective (ModeDefault means false in
// P1); Default is non-nil iff Optional; Type is an *ArrayType for array params.
type Param struct {
	Name     string
	Type     Type
	ByRef    bool
	Optional bool
	Default  *ConstValue
	Array    bool
}

// Signature is a procedure type; Result is TVoid for Subs.
type Signature struct {
	Params []*Param
	Result Type
}

// Kind returns Proc.
func (s *Signature) Kind() Kind { return Proc }

// String returns "Function(Integer, String) As Long" or "Sub(Double())".
func (s *Signature) String() string {
	parts := make([]string, len(s.Params))
	for i, p := range s.Params {
		parts[i] = p.Type.String()
	}
	list := "(" + strings.Join(parts, ", ") + ")"
	if s.Result == nil || s.Result.Kind() == Void {
		return "Sub" + list
	}
	return "Function" + list + " As " + s.Result.String()
}

// Identical reports type identity: the same basic, struct or interned array;
// arrays and signatures are also compared structurally.
func Identical(a, b Type) bool {
	if a == nil || b == nil {
		return a == nil && b == nil
	}
	if a == b {
		return true
	}
	switch x := a.(type) {
	case *ArrayType:
		y, ok := b.(*ArrayType)
		return ok && x.Rank == y.Rank && Identical(x.Elem, y.Elem)
	case *Signature:
		y, ok := b.(*Signature)
		if !ok || len(x.Params) != len(y.Params) || !Identical(x.Result, y.Result) {
			return false
		}
		for i, p := range x.Params {
			q := y.Params[i]
			if p.ByRef != q.ByRef || p.Optional != q.Optional || !Identical(p.Type, q.Type) {
				return false
			}
		}
		return true
	}
	return false
}

func kindOf(t Type) Kind {
	if t == nil {
		return Invalid
	}
	return t.Kind()
}

// IsNumeric reports Integer, Long, Single or Double.
func IsNumeric(t Type) bool {
	k := kindOf(t)
	return k == Integer || k == Long || k == Single || k == Double
}

// IsInteger reports Integer or Long.
func IsInteger(t Type) bool {
	k := kindOf(t)
	return k == Integer || k == Long
}

// IsFloat reports Single or Double.
func IsFloat(t Type) bool {
	k := kindOf(t)
	return k == Single || k == Double
}

func numericRank(t Type) int {
	switch kindOf(t) {
	case Integer:
		return 0
	case Long:
		return 1
	case Single:
		return 2
	case Double:
		return 3
	}
	return -1
}

// Widens reports implicit widening (Integer→Long/Single/Double, Long→Single/Double,
// Single→Double) or identity.
func Widens(from, to Type) bool {
	if Identical(from, to) {
		return true
	}
	rf, rt := numericRank(from), numericRank(to)
	return rf >= 0 && rt >= 0 && rf < rt
}

// Promote returns the arithmetic result type (lattice Integer < Long < Single <
// Double; the maximum), or nil if either operand is not numeric.
func Promote(a, b Type) Type {
	ra, rb := numericRank(a), numericRank(b)
	if ra < 0 || rb < 0 {
		return nil
	}
	if ra >= rb {
		return a
	}
	return b
}

// Primitive maps "integer", "long", "single", "double", "boolean", "string"
// (case-insensitive) to the basic type; nil otherwise.
func Primitive(name string) Type {
	switch strings.ToLower(name) {
	case "integer":
		return TInteger
	case "long":
		return TLong
	case "single":
		return TSingle
	case "double":
		return TDouble
	case "boolean":
		return TBoolean
	case "string":
		return TString
	}
	return nil
}
```

- [ ] **Step 4: Implement constants and folding.**

File: `internal/wasbas/types/const.go`
```go
package types

import (
	"errors"
	"math"
	"strconv"
	"unicode/utf16"
)

// ConstValue is a typed constant with exact runtime semantics:
// Integer/Long/Boolean in I (Integer sign-extended, Boolean -1/0), Single (a float32 value) and Double in F, String in S.
type ConstValue struct {
	Type Type
	I    int64
	F    float64
	S    string
}

// Folding errors. Sema maps ErrOverflow to WB2113, ErrDivZero to WB2114 and
// ErrNotConst to "not constant".
var (
	ErrOverflow = errors.New("constant overflow")
	ErrDivZero  = errors.New("constant division by zero")
	ErrMismatch = errors.New("constant type mismatch")
	ErrNotConst = errors.New("not a foldable constant")
)

// Op is a folding operator. Values 1..21 equal ast.BinaryOp (OpAdd = BinAdd ...
// OpOrElse = BinOrElse); OpNeg, OpPlus and OpNot are the unary operators.
type Op uint8

const (
	OpAdd Op = iota + 1
	OpSub
	OpMul
	OpDiv
	OpIntDiv
	OpMod
	OpPow
	OpConcat
	OpEq
	OpNe
	OpLt
	OpLe
	OpGt
	OpGe
	OpAnd
	OpOr
	OpXor
	OpEqv
	OpImp
	OpAndAlso
	OpOrElse
	OpNeg
	OpPlus
	OpNot
)

// NewInt makes an Integer or Long constant; Integer values wrap to 32 bits.
func NewInt(t Type, v int64) ConstValue {
	if kindOf(t) == Integer {
		v = int64(int32(v))
	}
	return ConstValue{Type: t, I: v}
}

// NewFloat makes a Single or Double constant; Single values round to float32.
func NewFloat(t Type, f float64) ConstValue {
	if kindOf(t) == Single {
		f = float64(float32(f))
	}
	return ConstValue{Type: t, F: f}
}

// NewBool makes a Boolean constant (-1 / 0).
func NewBool(b bool) ConstValue {
	if b {
		return ConstValue{Type: TBoolean, I: -1}
	}
	return ConstValue{Type: TBoolean}
}

// NewString makes a String constant.
func NewString(s string) ConstValue { return ConstValue{Type: TString, S: s} }

// String renders the value for messages and the symbol index.
func (c ConstValue) String() string {
	switch kindOf(c.Type) {
	case Integer, Long:
		return strconv.FormatInt(c.I, 10)
	case Boolean:
		if c.I != 0 {
			return "True"
		}
		return "False"
	case Single:
		return strconv.FormatFloat(c.F, 'g', -1, 32)
	case Double:
		return strconv.FormatFloat(c.F, 'g', -1, 64)
	case String:
		return strconv.Quote(c.S)
	}
	return "invalid"
}

// Convert converts c to type to with runtime semantics: float to integer rounds
// half to even with the check.f2i range (ErrOverflow outside), Long to Integer is
// range-checked, Boolean converts to -1/0, Double to Single rounds once. String
// and numeric never convert (ErrMismatch), nor does anything to Boolean.
func Convert(c ConstValue, to Type) (ConstValue, error) {
	from, dst := kindOf(c.Type), kindOf(to)
	if from == dst && from != Invalid {
		return ConstValue{Type: to, I: c.I, F: c.F, S: c.S}, nil
	}
	switch dst {
	case Integer, Long:
		switch from {
		case Integer, Long, Boolean:
			if dst == Integer && (c.I < math.MinInt32 || c.I > math.MaxInt32) {
				return ConstValue{}, ErrOverflow
			}
			return ConstValue{Type: to, I: c.I}, nil
		case Single, Double:
			v, ok := floatToInt(c.F, dst)
			if !ok {
				return ConstValue{}, ErrOverflow
			}
			return ConstValue{Type: to, I: v}, nil
		}
	case Single:
		switch from {
		case Integer, Long, Boolean:
			return ConstValue{Type: to, F: float64(float32(c.I))}, nil
		case Double:
			return ConstValue{Type: to, F: float64(float32(c.F))}, nil
		}
	case Double:
		switch from {
		case Integer, Long, Boolean:
			return ConstValue{Type: to, F: float64(c.I)}, nil
		case Single:
			return ConstValue{Type: to, F: c.F}, nil
		}
	}
	return ConstValue{}, ErrMismatch
}

func floatToInt(x float64, dst Kind) (int64, bool) {
	if math.IsNaN(x) {
		return 0, false
	}
	if dst == Integer {
		if x < -2147483648.5 || x >= 2147483647.5 {
			return 0, false
		}
	} else if x < -9223372036854775808.0 || x >= 9223372036854775808.0 {
		return 0, false
	}
	return int64(math.RoundToEven(x)), true
}

// FoldUnary folds -x, +x and Not x on a numeric (Not: integer or Boolean) constant.
func FoldUnary(op Op, x ConstValue, checked bool) (ConstValue, error) {
	k := kindOf(x.Type)
	switch op {
	case OpPlus:
		if IsNumeric(x.Type) {
			return x, nil
		}
	case OpNeg:
		switch k {
		case Integer:
			if checked && x.I == math.MinInt32 {
				return ConstValue{}, ErrOverflow
			}
			return NewInt(x.Type, -x.I), nil
		case Long:
			if checked && x.I == math.MinInt64 {
				return ConstValue{}, ErrOverflow
			}
			return ConstValue{Type: x.Type, I: -x.I}, nil
		case Single, Double:
			return NewFloat(x.Type, -x.F), nil
		}
	case OpNot:
		if k == Integer || k == Long || k == Boolean {
			return ConstValue{Type: x.Type, I: ^x.I}, nil
		}
	}
	return ConstValue{}, ErrMismatch
}

// FoldBinary folds x op y. Apart from OpConcat, both operands must already have the
// operation type chosen by sema (identical types; floats for OpDiv and OpPow,
// integers for OpIntDiv and OpMod, Booleans for OpAndAlso/OpOrElse).
func FoldBinary(op Op, x, y ConstValue, checked bool) (ConstValue, error) {
	if op == OpConcat {
		return foldConcat(x, y)
	}
	if !Identical(x.Type, y.Type) {
		return ConstValue{}, ErrMismatch
	}
	k := kindOf(x.Type)
	switch op {
	case OpEq, OpNe, OpLt, OpLe, OpGt, OpGe:
		return foldCompare(op, x, y)
	case OpAdd, OpSub, OpMul:
		if k == String && op == OpAdd {
			return NewString(x.S + y.S), nil
		}
		return foldArith(op, x, y, checked)
	case OpDiv:
		switch k {
		case Single:
			return ConstValue{Type: x.Type, F: float64(float32(float32(x.F) / float32(y.F)))}, nil
		case Double:
			return ConstValue{Type: x.Type, F: float64(x.F / y.F)}, nil
		}
	case OpIntDiv, OpMod:
		return foldIntDiv(op, x, y, checked)
	case OpPow:
		if k == Double {
			return foldPow(x, y)
		}
	case OpAnd, OpOr, OpXor, OpEqv, OpImp:
		if k == Integer || k == Long || k == Boolean {
			return ConstValue{Type: x.Type, I: bits(op, x.I, y.I)}, nil
		}
	case OpAndAlso:
		if k == Boolean {
			return NewBool(x.I != 0 && y.I != 0), nil
		}
	case OpOrElse:
		if k == Boolean {
			return NewBool(x.I != 0 || y.I != 0), nil
		}
	}
	return ConstValue{}, ErrMismatch
}

func foldArith(op Op, x, y ConstValue, checked bool) (ConstValue, error) {
	switch kindOf(x.Type) {
	case Integer, Long:
		a, b := x.I, y.I
		var r int64
		switch op {
		case OpAdd:
			r = a + b
		case OpSub:
			r = a - b
		default:
			r = a * b
		}
		if kindOf(x.Type) == Integer {
			if checked && (r < math.MinInt32 || r > math.MaxInt32) {
				return ConstValue{}, ErrOverflow
			}
			return NewInt(x.Type, r), nil
		}
		if checked && longOverflows(op, a, b) {
			return ConstValue{}, ErrOverflow
		}
		return ConstValue{Type: x.Type, I: r}, nil
	case Single:
		a, b := float32(x.F), float32(y.F)
		var r float32
		switch op {
		case OpAdd:
			r = float32(a + b)
		case OpSub:
			r = float32(a - b)
		default:
			r = float32(a * b)
		}
		return ConstValue{Type: x.Type, F: float64(r)}, nil
	case Double:
		var r float64
		switch op {
		case OpAdd:
			r = float64(x.F + y.F)
		case OpSub:
			r = float64(x.F - y.F)
		default:
			r = float64(x.F * y.F)
		}
		return ConstValue{Type: x.Type, F: r}, nil
	}
	return ConstValue{}, ErrMismatch
}

func longOverflows(op Op, a, b int64) bool {
	switch op {
	case OpAdd:
		return (b > 0 && a > math.MaxInt64-b) || (b < 0 && a < math.MinInt64-b)
	case OpSub:
		return (b < 0 && a > math.MaxInt64+b) || (b > 0 && a < math.MinInt64+b)
	}
	if a == 0 || b == 0 {
		return false
	}
	r := a * b
	return r/a != b || (a == -1 && b == math.MinInt64)
}

func foldIntDiv(op Op, x, y ConstValue, checked bool) (ConstValue, error) {
	k := kindOf(x.Type)
	if k != Integer && k != Long {
		return ConstValue{}, ErrMismatch
	}
	if y.I == 0 {
		return ConstValue{}, ErrDivZero
	}
	if y.I == -1 {
		if op == OpMod {
			return ConstValue{Type: x.Type}, nil
		}
		isMin := (k == Integer && x.I == math.MinInt32) || (k == Long && x.I == math.MinInt64)
		if checked && isMin {
			return ConstValue{}, ErrOverflow
		}
		return NewInt(x.Type, -x.I), nil
	}
	if op == OpMod {
		return ConstValue{Type: x.Type, I: x.I % y.I}, nil
	}
	return ConstValue{Type: x.Type, I: x.I / y.I}, nil
}

// foldPow folds Double ^ Double only when every pow algorithm agrees: an integer
// base, an integer exponent 0..64 and |result| <= 2^53 at every step.
func foldPow(x, y ConstValue) (ConstValue, error) {
	if y.F != math.Trunc(y.F) || y.F < 0 || y.F > 64 || x.F != math.Trunc(x.F) {
		return ConstValue{}, ErrNotConst
	}
	r := 1.0
	for i := 0; i < int(y.F); i++ {
		r = float64(r * x.F)
		if math.Abs(r) > 1<<53 {
			return ConstValue{}, ErrNotConst
		}
	}
	return ConstValue{Type: TDouble, F: r}, nil
}

func bits(op Op, a, b int64) int64 {
	switch op {
	case OpAnd:
		return a & b
	case OpOr:
		return a | b
	case OpXor:
		return a ^ b
	case OpEqv:
		return ^(a ^ b)
	}
	return ^a | b
}

func concatText(c ConstValue) (string, error) {
	switch kindOf(c.Type) {
	case String:
		return c.S, nil
	case Integer, Long:
		return strconv.FormatInt(c.I, 10), nil
	case Boolean:
		if c.I != 0 {
			return "True", nil
		}
		return "False", nil
	case Single, Double:
		return "", ErrNotConst
	}
	return "", ErrMismatch
}

func foldConcat(x, y ConstValue) (ConstValue, error) {
	a, err := concatText(x)
	if err != nil {
		return ConstValue{}, err
	}
	b, err := concatText(y)
	if err != nil {
		return ConstValue{}, err
	}
	return NewString(a + b), nil
}

// compareUTF16 compares ordinally by UTF-16 code unit.
func compareUTF16(a, b string) int {
	ua, ub := utf16.Encode([]rune(a)), utf16.Encode([]rune(b))
	for i := 0; i < len(ua) && i < len(ub); i++ {
		if ua[i] != ub[i] {
			if ua[i] < ub[i] {
				return -1
			}
			return 1
		}
	}
	switch {
	case len(ua) < len(ub):
		return -1
	case len(ua) > len(ub):
		return 1
	}
	return 0
}

func foldCompare(op Op, x, y ConstValue) (ConstValue, error) {
	var c int
	switch kindOf(x.Type) {
	case String:
		c = compareUTF16(x.S, y.S)
	case Integer, Long, Boolean:
		switch {
		case x.I < y.I:
			c = -1
		case x.I > y.I:
			c = 1
		}
	case Single, Double:
		if math.IsNaN(x.F) || math.IsNaN(y.F) {
			return NewBool(op == OpNe), nil
		}
		switch {
		case x.F < y.F:
			c = -1
		case x.F > y.F:
			c = 1
		}
	default:
		return ConstValue{}, ErrMismatch
	}
	switch op {
	case OpEq:
		return NewBool(c == 0), nil
	case OpNe:
		return NewBool(c != 0), nil
	case OpLt:
		return NewBool(c < 0), nil
	case OpLe:
		return NewBool(c <= 0), nil
	case OpGt:
		return NewBool(c > 0), nil
	}
	return NewBool(c >= 0), nil
}
```

- [ ] **Step 5: Run the tests and watch them pass.**

```bash
go test ./internal/wasbas/types/ -count=1
```
Expected: `ok  	aurago/internal/wasbas/types`

- [ ] **Step 6: Check formatting and vet.**

```bash
gofmt -l internal/wasbas/types
go vet ./internal/wasbas/types/
```
Expected: no output.

- [ ] **Step 7: Commit.**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): type model and constant folding" -- internal/wasbas/types/types.go internal/wasbas/types/const.go internal/wasbas/types/types_test.go internal/wasbas/types/const_test.go
```

---

### Task A9: builtins registry

**Files:**
- Create: `internal/wasbas/builtins/builtins.go`, `internal/wasbas/builtins/strings.go`, `internal/wasbas/builtins/math.go`, `internal/wasbas/builtins/console.go`, `internal/wasbas/builtins/arrays.go`
- Test: `internal/wasbas/builtins/builtins_test.go`

`All` holds exactly the rows of Part 0 §4.6, in table order:
- `strings.go` covers Len…Replace.
- `math.go` covers Abs…Max.
- `console.go` covers Print…Timer, End and Stop.
- `arrays.go` covers LBound, UBound, ReDim, Erase, Data, Read, Restore and the four constants.

Special and constant builtins carry one overload each: `{Bind: BindSpecial|BindConst, Target: Name, Result: TVoid|TString}`. That way every builtin has at least one overload. `DocDE` and `Example` stay empty in P1.

- [ ] **Step 1: Write the failing test.**

File: `internal/wasbas/builtins/builtins_test.go`
```go
package builtins

import (
	"sort"
	"strings"
	"testing"

	"aurago/internal/wasbas/types"
)

const tableOrder = "Len Mid Left Right InStr UCase LCase Trim LTrim RTrim Str Val Chr Asc String Space Replace " +
	"Abs Sgn Int Fix CInt CLng CSng CDbl Sqr Sin Cos Tan Atn Exp Log Rnd Randomize Min Max " +
	"Print Input LineInput InKey Sleep Cls Locate Color Width Timer End Stop " +
	"LBound UBound ReDim Erase Data Read Restore CRLF LF TAB QUOTE"

// rtlibStmt lists the frozen rtlib names used by builtins (Part 0 section 4.9)
// and whether each takes a trailing stmt argument.
var rtlibStmt = map[string]bool{
	"rt_str_mid2": true, "rt_str_mid3": true, "rt_str_left": true, "rt_str_right": true,
	"rt_str_instr2": false, "rt_str_instr3": true, "rt_str_ucase": false, "rt_str_lcase": false,
	"rt_str_trim": false, "rt_str_ltrim": false, "rt_str_rtrim": false, "rt_str_i32": false,
	"rt_str_i64": false, "rt_str_bool": false, "rt_str_chr": true, "rt_str_asc": true,
	"rt_str_string_n": true, "rt_str_string_s": true, "rt_str_space": true, "rt_str_replace": false,
	"rt_sqr": true, "rt_log": true, "rt_rnd": false, "rt_rnd_arg": false,
	"rt_randomize_timer": false, "rt_rnd_seed": false,
}

var hostNames = "print_str print_zone cls locate color width input_line inkey sleep timer slice rt_error end " +
	"math_sin math_cos math_tan math_atan math_exp math_log math_pow fmt_f64 fmt_f32 parse_f64 res_i32 res_f64 res_str"

var intrinsics = "len abs sgn int fix cint clng csng cdbl min max lbound ubound"

func TestTableOrder(t *testing.T) {
	names := make([]string, len(All))
	for i, b := range All {
		names[i] = b.Name
	}
	if got := strings.Join(names, " "); got != tableOrder {
		t.Fatalf("All =\n%s\nwant\n%s", got, tableOrder)
	}
}

func TestLookup(t *testing.T) {
	if Lookup("mid$") == nil || Lookup("mid$") != Lookup("MID") {
		t.Error("Mid$ alias lookup failed")
	}
	if b := Lookup("line input"); b == nil || b.Name != "LineInput" {
		t.Errorf("Line Input lookup = %v", b)
	}
	if b := Lookup("?"); b == nil || b.Name != "Print" {
		t.Errorf("? lookup = %v", b)
	}
	if Lookup("nope") != nil || Lookup("Integer") != nil {
		t.Error("unknown names must give nil")
	}
}

func TestRegistryInvariants(t *testing.T) {
	cats := map[string]bool{"string": true, "math": true, "console": true, "array": true, "data": true, "control": true, "constant": true}
	host := map[string]bool{}
	for _, n := range strings.Fields(hostNames) {
		host["wb."+n] = true
	}
	intr := map[string]bool{}
	for _, n := range strings.Fields(intrinsics) {
		intr[n] = true
	}
	for _, b := range All {
		if b.DocEN == "" || b.Phase != 1 || !cats[b.Category] || len(b.Overloads) == 0 {
			t.Errorf("%s: doc %q phase %d category %q overloads %d", b.Name, b.DocEN, b.Phase, b.Category, len(b.Overloads))
		}
		if (b.Kind == ConstKind) != (b.Const != nil) {
			t.Errorf("%s: Const set iff ConstKind", b.Name)
		}
		for _, o := range b.Overloads {
			switch o.Bind {
			case BindSpecial:
				if b.Kind != SpecialKind || o.Target != b.Name {
					t.Errorf("%s: special binding mismatch", b.Name)
				}
			case BindConst:
				if b.Kind != ConstKind {
					t.Errorf("%s: const binding on non-const", b.Name)
				}
			case BindRtlib:
				want, ok := rtlibStmt[o.Target]
				if !ok || want != o.Stmt {
					t.Errorf("%s: rtlib target %q (stmt %v) is not frozen", b.Name, o.Target, o.Stmt)
				}
			case BindHost:
				if !host[o.Target] {
					t.Errorf("%s: unknown host import %q", b.Name, o.Target)
				}
			case BindIntrinsic:
				if !intr[o.Target] {
					t.Errorf("%s: unknown intrinsic %q", b.Name, o.Target)
				}
			}
			if b.Kind == FuncKind && o.Result == types.TVoid || b.Kind == SubKind && o.Result != types.TVoid {
				t.Errorf("%s: result %v does not fit kind %d", b.Name, o.Result, b.Kind)
			}
			seenOptional := false
			for _, p := range o.Params {
				if p.Optional != (p.Default != nil) {
					t.Errorf("%s: param %s Default iff Optional", b.Name, p.Name)
				}
				if seenOptional && !p.Optional {
					t.Errorf("%s: required param %s after an optional one", b.Name, p.Name)
				}
				seenOptional = seenOptional || p.Optional
				if (p.Type == nil) != p.AnyArray {
					t.Errorf("%s: param %s Type nil iff AnyArray", b.Name, p.Name)
				}
			}
		}
	}
}

func targets(b *Builtin) string {
	parts := make([]string, len(b.Overloads))
	for i, o := range b.Overloads {
		parts[i] = o.Target
	}
	return strings.Join(parts, " ")
}

func TestOverloadDetails(t *testing.T) {
	if got := targets(Lookup("Str")); got != "rt_str_i32 rt_str_i64 wb.fmt_f32 wb.fmt_f64 rt_str_bool" {
		t.Errorf("Str targets = %s", got)
	}
	in := Lookup("InStr")
	if in.Overloads[0].Stmt || !in.Overloads[1].Stmt || len(in.Overloads[1].Params) != 3 {
		t.Error("InStr overloads are wrong")
	}
	loc := Lookup("Locate").Overloads[0]
	if !loc.Stmt || !loc.ErrCode || loc.Bind != BindHost || loc.Params[0].Default.I != -1 || loc.Params[1].Default.I != -1 {
		t.Errorf("Locate = %+v", loc)
	}
	w := Lookup("Width").Overloads[0]
	if w.Params[0].Optional || !w.Params[1].Optional || w.Params[1].Default.I != -1 {
		t.Errorf("Width = %+v", w)
	}
	sl := Lookup("Sleep")
	if !sl.Suspends || sl.Kind != SubKind || sl.Overloads[0].Params[0].Default.I != -1 {
		t.Errorf("Sleep = %+v", sl)
	}
	lb := Lookup("LBound").Overloads[0]
	if !lb.Params[0].AnyArray || lb.Params[0].Type != nil || lb.Params[1].Default.I != 1 || !lb.Stmt || lb.Result != types.TInteger {
		t.Errorf("LBound = %+v", lb)
	}
	ci := Lookup("CInt")
	if len(ci.Overloads) != 5 || ci.Overloads[4].Params[0].Type != types.TBoolean || ci.Overloads[2].Result != types.TInteger {
		t.Errorf("CInt overloads = %d", len(ci.Overloads))
	}
	for _, o := range Lookup("Sgn").Overloads {
		if o.Result != types.TInteger {
			t.Error("Sgn must return Integer for every overload")
		}
	}
	if m := Lookup("Max"); len(m.Overloads) != 4 || m.Overloads[1].Params[1].Type != types.TLong {
		t.Error("Max overloads are wrong")
	}
	if c := Lookup("crlf"); c.Const.S != "\r\n" || c.Const.Type != types.TString {
		t.Errorf("CRLF = %+v", c.Const)
	}
	if q := Lookup("QUOTE"); q.Const.S != "\"" || Lookup("TAB").Const.S != "\t" || Lookup("LF").Const.S != "\n" {
		t.Error("QUOTE/TAB/LF values are wrong")
	}
	if r := Lookup("Randomize"); r.Kind != SubKind || targets(r) != "rt_randomize_timer rt_rnd_seed" {
		t.Errorf("Randomize = %s", targets(r))
	}
}

func TestDollarAliases(t *testing.T) {
	var got []string
	for _, b := range All {
		for _, a := range b.Aliases {
			if strings.HasSuffix(a, "$") {
				got = append(got, a)
			}
		}
	}
	sort.Strings(got)
	want := []string{"Chr$", "InKey$", "LCase$", "LTrim$", "Left$", "Mid$", "RTrim$", "Right$", "Space$", "Str$", "String$", "Trim$", "UCase$"}
	if strings.Join(got, " ") != strings.Join(want, " ") {
		t.Errorf("$ aliases = %v, want %v", got, want)
	}
}
```

- [ ] **Step 2: Run the test and watch it fail.**

```bash
go test ./internal/wasbas/builtins/ -count=1
```
Expected: the build fails with errors such as `undefined: All` and `undefined: Lookup`.

- [ ] **Step 3: Implement the registry core.**

File: `internal/wasbas/builtins/builtins.go`
```go
// Package builtins is the single source of truth for WasBas builtins (Part 0
// section 4.6): names, aliases, overloads and their lowering bindings.
package builtins

import (
	"strings"

	"aurago/internal/wasbas/types"
)

// Kind classifies a builtin.
type Kind uint8

const (
	FuncKind Kind = iota + 1
	SubKind
	ConstKind
	SpecialKind
)

// BindKind says how lowering implements an overload.
type BindKind uint8

const (
	BindIntrinsic BindKind = iota + 1
	BindRtlib
	BindHost
	BindSpecial
	BindConst
)

// Param is one builtin parameter; Type is nil when AnyArray.
type Param struct {
	Name     string
	Type     types.Type
	Optional bool
	Default  *types.ConstValue
	AnyArray bool
}

// Overload is one signature with its binding. Result is TVoid for Subs. Stmt:
// lowering appends the current stmt id (i32) as a trailing argument. ErrCode: the
// host returns an i32 error code; non-zero raises that error.
type Overload struct {
	Params  []Param
	Result  types.Type
	Bind    BindKind
	Target  string
	Stmt    bool
	ErrCode bool
}

// Builtin is one registry entry. Phase is 1 in P1; DocEN is required.
type Builtin struct {
	Name      string
	Aliases   []string
	Kind      Kind
	Overloads []Overload
	Const     *types.ConstValue
	Suspends  bool
	Phase     int
	Category  string
	DocEN     string
	DocDE     string
	Example   string
}

// All lists every builtin in Part 0 table order.
var All = collect()

func collect() []*Builtin {
	var all []*Builtin
	all = append(all, stringBuiltins()...)
	all = append(all, mathBuiltins()...)
	all = append(all, consoleBuiltins()...)
	all = append(all, arrayBuiltins()...)
	return all
}

var index = buildIndex()

func buildIndex() map[string]*Builtin {
	m := make(map[string]*Builtin, 2*len(All))
	for _, b := range All {
		m[strings.ToLower(b.Name)] = b
		for _, a := range b.Aliases {
			m[strings.ToLower(a)] = b
		}
	}
	return m
}

// Lookup is case-insensitive and includes aliases.
func Lookup(name string) *Builtin { return index[strings.ToLower(name)] }

// Shorthands for the registry tables.
var (
	tI   = types.TInteger
	tL   = types.TLong
	tS   = types.TSingle
	tD   = types.TDouble
	tB   = types.TBoolean
	tStr = types.TString
	tV   = types.TVoid
)

func arg(name string, t types.Type) Param { return Param{Name: name, Type: t} }

func optArg(name string, t types.Type, def int64) Param {
	return Param{Name: name, Type: t, Optional: true, Default: &types.ConstValue{Type: t, I: def}}
}

func ov(bind BindKind, target string, result types.Type, params ...Param) Overload {
	return Overload{Params: params, Result: result, Bind: bind, Target: target}
}

func withStmt(o Overload) Overload {
	o.Stmt = true
	return o
}

func fn(name, category, doc string, aliases []string, overloads ...Overload) *Builtin {
	return &Builtin{Name: name, Aliases: aliases, Kind: FuncKind, Overloads: overloads, Phase: 1, Category: category, DocEN: doc}
}

func sub(name, category, doc string, aliases []string, overloads ...Overload) *Builtin {
	b := fn(name, category, doc, aliases, overloads...)
	b.Kind = SubKind
	return b
}

func special(name, category, doc string, aliases []string) *Builtin {
	b := fn(name, category, doc, aliases, ov(BindSpecial, name, tV))
	b.Kind = SpecialKind
	return b
}

func constant(name, value, doc string) *Builtin {
	b := fn(name, "constant", doc, nil, ov(BindConst, name, tStr))
	b.Kind = ConstKind
	b.Const = &types.ConstValue{Type: types.TString, S: value}
	return b
}
```

- [ ] **Step 4: Implement the string builtins.**

File: `internal/wasbas/builtins/strings.go`
```go
package builtins

func stringBuiltins() []*Builtin {
	s := arg("s", tStr)
	find := arg("find", tStr)
	return []*Builtin{
		fn("Len", "string", "Returns the number of UTF-16 code units in s.", nil,
			ov(BindIntrinsic, "len", tI, s)),
		fn("Mid", "string", "Returns the part of s that starts at start (1-based), optionally length units long.", []string{"Mid$"},
			withStmt(ov(BindRtlib, "rt_str_mid2", tStr, s, arg("start", tI))),
			withStmt(ov(BindRtlib, "rt_str_mid3", tStr, s, arg("start", tI), arg("length", tI)))),
		fn("Left", "string", "Returns the first n units of s.", []string{"Left$"},
			withStmt(ov(BindRtlib, "rt_str_left", tStr, s, arg("n", tI)))),
		fn("Right", "string", "Returns the last n units of s.", []string{"Right$"},
			withStmt(ov(BindRtlib, "rt_str_right", tStr, s, arg("n", tI)))),
		fn("InStr", "string", "Returns the 1-based position of find in s (optionally from start), or 0.", nil,
			ov(BindRtlib, "rt_str_instr2", tI, s, find),
			withStmt(ov(BindRtlib, "rt_str_instr3", tI, arg("start", tI), s, find))),
		fn("UCase", "string", "Converts ASCII and Latin-1 letters of s to upper case.", []string{"UCase$"},
			ov(BindRtlib, "rt_str_ucase", tStr, s)),
		fn("LCase", "string", "Converts ASCII and Latin-1 letters of s to lower case.", []string{"LCase$"},
			ov(BindRtlib, "rt_str_lcase", tStr, s)),
		fn("Trim", "string", "Removes leading and trailing spaces from s.", []string{"Trim$"},
			ov(BindRtlib, "rt_str_trim", tStr, s)),
		fn("LTrim", "string", "Removes leading spaces from s.", []string{"LTrim$"},
			ov(BindRtlib, "rt_str_ltrim", tStr, s)),
		fn("RTrim", "string", "Removes trailing spaces from s.", []string{"RTrim$"},
			ov(BindRtlib, "rt_str_rtrim", tStr, s)),
		fn("Str", "string", "Converts a number or Boolean to its text without a leading space.", []string{"Str$"},
			ov(BindRtlib, "rt_str_i32", tStr, arg("x", tI)),
			ov(BindRtlib, "rt_str_i64", tStr, arg("x", tL)),
			ov(BindHost, "wb.fmt_f32", tStr, arg("x", tS)),
			ov(BindHost, "wb.fmt_f64", tStr, arg("x", tD)),
			ov(BindRtlib, "rt_str_bool", tStr, arg("x", tB))),
		fn("Val", "string", "Parses the leading number of s; returns 0 when there is none.", nil,
			ov(BindHost, "wb.parse_f64", tD, s)),
		fn("Chr", "string", "Returns the one-unit string with UTF-16 code unit code.", []string{"Chr$"},
			withStmt(ov(BindRtlib, "rt_str_chr", tStr, arg("code", tI)))),
		fn("Asc", "string", "Returns the first UTF-16 code unit of s.", nil,
			withStmt(ov(BindRtlib, "rt_str_asc", tI, s))),
		fn("String", "string", "Returns n copies of a code unit, or of the first unit of s.", []string{"String$"},
			withStmt(ov(BindRtlib, "rt_str_string_n", tStr, arg("n", tI), arg("code", tI))),
			withStmt(ov(BindRtlib, "rt_str_string_s", tStr, arg("n", tI), s))),
		fn("Space", "string", "Returns n spaces.", []string{"Space$"},
			withStmt(ov(BindRtlib, "rt_str_space", tStr, arg("n", tI)))),
		fn("Replace", "string", "Replaces every occurrence of find in s with replacement, left to right.", nil,
			ov(BindRtlib, "rt_str_replace", tStr, s, find, arg("replacement", tStr))),
	}
}
```

- [ ] **Step 5: Implement the math builtins.**

File: `internal/wasbas/builtins/math.go`
```go
package builtins

import "aurago/internal/wasbas/types"

func mathBuiltins() []*Builtin {
	numeric := []types.Type{tI, tL, tS, tD}
	convertible := []types.Type{tI, tL, tS, tD, tB}
	same := func(target string) []Overload {
		var out []Overload
		for _, t := range numeric {
			out = append(out, ov(BindIntrinsic, target, t, arg("x", t)))
		}
		return out
	}
	to := func(target string, result types.Type, from []types.Type) []Overload {
		var out []Overload
		for _, t := range from {
			out = append(out, ov(BindIntrinsic, target, result, arg("x", t)))
		}
		return out
	}
	pair := func(target string) []Overload {
		var out []Overload
		for _, t := range numeric {
			out = append(out, ov(BindIntrinsic, target, t, arg("a", t), arg("b", t)))
		}
		return out
	}
	x := arg("x", tD)
	return []*Builtin{
		fn("Abs", "math", "Returns the absolute value of x.", nil, same("abs")...),
		fn("Sgn", "math", "Returns -1, 0 or 1 for the sign of x (NaN gives 0).", nil, to("sgn", tI, numeric)...),
		fn("Int", "math", "Rounds x down to an integer value (floor).", nil, same("int")...),
		fn("Fix", "math", "Truncates x toward zero.", nil, same("fix")...),
		fn("CInt", "math", "Converts x to Integer, rounding half to even; out of range raises error 6.", nil, to("cint", tI, convertible)...),
		fn("CLng", "math", "Converts x to Long, rounding half to even; out of range raises error 6.", nil, to("clng", tL, convertible)...),
		fn("CSng", "math", "Converts x to Single.", nil, to("csng", tS, convertible)...),
		fn("CDbl", "math", "Converts x to Double.", nil, to("cdbl", tD, convertible)...),
		fn("Sqr", "math", "Returns the square root of x; a negative x raises error 5.", nil,
			withStmt(ov(BindRtlib, "rt_sqr", tD, x))),
		fn("Sin", "math", "Returns the sine of x (radians).", nil, ov(BindHost, "wb.math_sin", tD, x)),
		fn("Cos", "math", "Returns the cosine of x (radians).", nil, ov(BindHost, "wb.math_cos", tD, x)),
		fn("Tan", "math", "Returns the tangent of x (radians).", nil, ov(BindHost, "wb.math_tan", tD, x)),
		fn("Atn", "math", "Returns the arc tangent of x in radians.", nil, ov(BindHost, "wb.math_atan", tD, x)),
		fn("Exp", "math", "Returns e raised to the power x.", nil, ov(BindHost, "wb.math_exp", tD, x)),
		fn("Log", "math", "Returns the natural logarithm of x; x <= 0 raises error 5.", nil,
			withStmt(ov(BindRtlib, "rt_log", tD, x))),
		fn("Rnd", "math", "Returns a pseudo-random number in [0, 1); Rnd(x) reseeds, repeats or draws.", nil,
			ov(BindRtlib, "rt_rnd", tD),
			ov(BindRtlib, "rt_rnd_arg", tD, x)),
		sub("Randomize", "math", "Seeds the random generator from Timer, or with seed.", nil,
			ov(BindRtlib, "rt_randomize_timer", tV),
			ov(BindRtlib, "rt_rnd_seed", tV, arg("seed", tD))),
		fn("Min", "math", "Returns the smaller of a and b.", nil, pair("min")...),
		fn("Max", "math", "Returns the larger of a and b.", nil, pair("max")...),
	}
}
```

- [ ] **Step 6: Implement the console and control builtins.**

File: `internal/wasbas/builtins/console.go`
```go
package builtins

func hostErr(target string, params ...Param) Overload {
	o := ov(BindHost, target, tV, params...)
	o.Stmt = true
	o.ErrCode = true
	return o
}

func consoleBuiltins() []*Builtin {
	sleep := sub("Sleep", "console", "Waits ms milliseconds; without an argument it waits for a key.", nil,
		ov(BindHost, "wb.sleep", tV, optArg("ms", tI, -1)))
	sleep.Suspends = true
	return []*Builtin{
		special("Print", "console", "Writes values to the console; ';' joins, ',' moves to the next zone.", []string{"?"}),
		special("Input", "console", "Reads a line from the console into one or more variables.", nil),
		special("LineInput", "console", "Reads a whole line from the console into a String variable.", []string{"Line Input"}),
		fn("InKey", "console", "Returns the next key from the key queue, or \"\" when there is none.", []string{"InKey$"},
			ov(BindHost, "wb.inkey", tStr)),
		sleep,
		sub("Cls", "console", "Clears the screen and moves the cursor to row 1, column 1.", nil,
			ov(BindHost, "wb.cls", tV)),
		sub("Locate", "console", "Moves the cursor; an omitted row or col keeps its value.", nil,
			hostErr("wb.locate", optArg("row", tI, -1), optArg("col", tI, -1))),
		sub("Color", "console", "Sets the foreground and background colours (0-15).", nil,
			hostErr("wb.color", optArg("fg", tI, -1), optArg("bg", tI, -1))),
		sub("Width", "console", "Sets the screen size (40 or 80 columns; 25, 43 or 50 rows) and clears it.", nil,
			hostErr("wb.width", arg("cols", tI), optArg("rows", tI, -1))),
		fn("Timer", "console", "Returns the seconds since midnight (virtual in headless runs).", nil,
			ov(BindHost, "wb.timer", tD)),
		special("End", "control", "Ends the program, optionally with an exit code.", nil),
		special("Stop", "control", "Pauses in the debugger; does nothing in P1.", nil),
	}
}
```

- [ ] **Step 7: Implement the array, data and constant builtins.**

File: `internal/wasbas/builtins/arrays.go`
```go
package builtins

func arrayBuiltins() []*Builtin {
	anyArray := Param{Name: "a", AnyArray: true}
	dimension := optArg("dimension", tI, 1)
	return []*Builtin{
		fn("LBound", "array", "Returns the lower bound of dimension (default 1) of array a.", nil,
			withStmt(ov(BindIntrinsic, "lbound", tI, anyArray, dimension))),
		fn("UBound", "array", "Returns the upper bound of dimension (default 1) of array a.", nil,
			withStmt(ov(BindIntrinsic, "ubound", tI, anyArray, dimension))),
		special("ReDim", "array", "Re-allocates a dynamic array; Preserve keeps the overlapping elements.", nil),
		special("Erase", "array", "Resets arrays: dynamic arrays become empty, fixed arrays are cleared.", nil),
		special("Data", "data", "Lists constant numbers and strings for Read.", nil),
		special("Read", "data", "Reads the next Data items into variables.", nil),
		special("Restore", "data", "Moves the Data pointer to the start or to a label.", nil),
		constant("CRLF", "\r\n", "Carriage return plus line feed."),
		constant("LF", "\n", "Line feed."),
		constant("TAB", "\t", "Horizontal tab."),
		constant("QUOTE", "\"", "A double quote character."),
	}
}
```

- [ ] **Step 8: Run the test and watch it pass.**

```bash
go test ./internal/wasbas/builtins/ -count=1
```
Expected: `ok  	aurago/internal/wasbas/builtins`

- [ ] **Step 9: Check formatting and vet, then run batch 2 of Part A.**

```bash
gofmt -l internal/wasbas/types internal/wasbas/builtins
go vet ./internal/wasbas/types/ ./internal/wasbas/builtins/
go test ./internal/wasbas/source/ ./internal/wasbas/diag/ ./internal/wasbas/lexer/ ./internal/wasbas/ast/ ./internal/wasbas/parser/ ./internal/wasbas/types/ ./internal/wasbas/builtins/ -count=1
```
Expected: gofmt and vet print nothing, and all seven packages report `ok`.

- [ ] **Step 10: Commit.**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): builtin registry for the P1 builtins" -- internal/wasbas/builtins/builtins.go internal/wasbas/builtins/strings.go internal/wasbas/builtins/math.go internal/wasbas/builtins/console.go internal/wasbas/builtins/arrays.go internal/wasbas/builtins/builtins_test.go
```

### Task A10: sema core: Info, symbols, scopes, declarations, expressions, conversions, Index

**Files:**
- Create: `internal/wasbas/sema/info.go`, `internal/wasbas/sema/sema.go`, `internal/wasbas/sema/symbols.go`, `internal/wasbas/sema/decls.go`, `internal/wasbas/sema/expr.go`, `internal/wasbas/sema/convert.go`, `internal/wasbas/sema/index.go`
- Test: `internal/wasbas/sema/sema_test.go`

This task builds the first working checker. Its handlers are registered the same way the parser registers `stmtParsers`: each file adds its handler in `init()`.
- `stmtHandlers` are statement handlers. Each returns false for statements it does not own.
- `exprHandlers` run before the core expression switch.
- `finishers` run after all bodies are checked.

Coverage by task:
- **A10 (this task):** declarations and the no-op statements, plus the core expressions (literals, identifiers, unary, binary, parentheses and fields) with all folding and conversion rules.
- **A11:** `calls.go`, which adds calls, array elements and call statements.
- **A12:** `stmts.go` and `flow.go`, which add the remaining statements and the flow warnings.

A statement or expression that has no handler yet gets WB9001 "no checker for …". The tests of this task therefore use only declarations, with expressions inside initializers.

`Check` works in these passes:
1. Apply the top-level `Option` statements.
2. Collect DATA and the DATA labels in source order.
3. Declare the TYPE names.
4. Evaluate the top-level `Const` statements in source order.
5. Resolve TYPE fields (constant bounds), detect cycles, and order the TYPEs by dependency.
6. Declare the procedure signatures, with parameter symbols and Optional defaults.
7. Collect the labels of each procedure.
8. Check the main body. A top-level `Dim` outside any block declares a global at that point.
9. Check each procedure body in source order.
10. Run the finishers.

As a result, globals are visible in every procedure regardless of source order, and in the main program from their `Dim` onward.

Symbol IDs are dense and follow creation order. This makes the index and the program tables deterministic. TYPE values use `*types.StructType` throughout.

- [ ] **Step 1: Write the failing test.**

File: `internal/wasbas/sema/sema_test.go`
```go
package sema

import (
	"fmt"
	"strings"
	"testing"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/parser"
	"aurago/internal/wasbas/source"
	"aurago/internal/wasbas/types"
)

type checked struct {
	file *ast.File
	res  *Result
	fs   *source.FileSet
	all  []diag.Diagnostic
}

// checkText parses and checks src as "main.bas" and merges the parse and sema
// diagnostics (CheckSource arrives in Task A13).
func checkText(t *testing.T, src string) checked {
	t.Helper()
	fs := source.NewFileSet()
	file, parseDiags := parser.ParseFile(fs.Add("main.bas", src))
	res := Check(fs, []*ast.File{file}, DefaultOptions())
	all := append(append([]diag.Diagnostic{}, parseDiags...), res.Diags...)
	diag.Sort(all)
	return checked{file: file, res: res, fs: fs, all: all}
}

// codes renders the diagnostics of one severity as "CODE@line:col"; when only
// is given, other codes are skipped.
func codes(ds []diag.Diagnostic, sev diag.Severity, only ...diag.Code) string {
	var out []string
	for _, d := range ds {
		if d.Severity != sev || (len(only) > 0 && !hasCode(only, d.Code)) {
			continue
		}
		out = append(out, fmt.Sprintf("%s@%d:%d", d.Code, d.Span.Start.Line, d.Span.Start.Col))
	}
	return strings.Join(out, " ")
}

func hasCode(list []diag.Code, code diag.Code) bool {
	for _, c := range list {
		if c == code {
			return true
		}
	}
	return false
}

func messages(ds []diag.Diagnostic) string {
	var b strings.Builder
	for _, d := range ds {
		fmt.Fprintf(&b, "%s @%d:%d %s\n", d.Code, d.Span.Start.Line, d.Span.Start.Col, d.Message)
	}
	return b.String()
}

func (k checked) mustClean(t *testing.T) {
	t.Helper()
	if got := codes(k.all, diag.Error); got != "" {
		t.Fatalf("unexpected errors: %s\n%s", got, messages(k.all))
	}
}

func typeName(t types.Type) string {
	if t == nil {
		return "<nil>"
	}
	return t.String()
}

func symbolNames(list []*Symbol) string {
	parts := make([]string, len(list))
	for i, s := range list {
		parts[i] = s.Name + " " + typeName(s.Type)
	}
	return strings.Join(parts, ", ")
}

func initOf(f *ast.File, i int) ast.Expr { return f.Body[i].(*ast.DimStmt).Vars[0].Init }

func TestProgramTables(t *testing.T) {
	k := checkText(t, "Type Rect\n    tl As Point\n    br As Point\nEnd Type\n"+
		"Type Point\n    x As Integer\n    y As Integer\nEnd Type\n"+
		"Const Max = 10\nDim total As Long\nDim Shared names(Max) As String\n"+
		"Sub Show(r As Rect, Optional times As Integer = 2)\n    Static calls As Integer\n    Dim i As Integer = times\nEnd Sub\n"+
		"Function Area(r As Rect) As Long\n    Dim w As Long = r.br.x - r.tl.x\nEnd Function\n")
	k.mustClean(t)
	p := k.res.Program
	var names []string
	for i, st := range p.Types {
		if st.Index != i {
			t.Errorf("Types[%d].Index = %d", i, st.Index)
		}
		names = append(names, st.Name)
	}
	if got := strings.Join(names, " "); got != "Point Rect" {
		t.Errorf("Types = %s, want dependency order Point Rect", got)
	}
	if got := symbolNames(p.Globals); got != "total Long, names String()" {
		t.Errorf("Globals = %s", got)
	}
	if got := symbolNames(p.Statics); got != "calls Integer" {
		t.Errorf("Statics = %s", got)
	}
	if len(p.Procs) != 2 || p.Procs[0].Sig.String() != "Sub(Rect, Integer)" || p.Procs[1].Sig.String() != "Function(Rect) As Long" {
		t.Fatalf("Procs = %+v", p.Procs)
	}
	show := p.Procs[0]
	if d := show.Sig.Params[1].Default; d == nil || d.I != 2 || !show.Sig.Params[1].Optional {
		t.Errorf("times default = %+v", d)
	}
	if got := symbolNames(show.Params); got != "r Rect, times Integer" {
		t.Errorf("Show params = %s", got)
	}
	if got := symbolNames(show.Locals); got != "i Integer" {
		t.Errorf("Show locals = %s", got)
	}
	if r := p.Procs[1].Result; r == nil || r.Kind != SymResult || r.Type != types.TLong || show.Result != nil {
		t.Errorf("results: Area %+v, Show %+v", p.Procs[1].Result, show.Result)
	}
	if len(p.Main.Body) != 3 || p.Main.Sym != nil || p.Main.Name != "" {
		t.Errorf("Main = %d statements, name %q", len(p.Main.Body), p.Main.Name)
	}
	for i, s := range p.Symbols {
		if s.ID != i {
			t.Fatalf("Symbols[%d].ID = %d", i, s.ID)
		}
	}
	if !p.Options.Explicit || p.Options.Checked {
		t.Errorf("Options = %+v", p.Options)
	}
}

func TestDeclarationErrors(t *testing.T) {
	cases := []struct{ src, want string }{
		{"Dim a As Integer\nDim a As Long\n", "WB2002@2:5"},
		{"Sub S(x As Integer, x As Long)\nEnd Sub\n", "WB2002@1:21"},
		{"Sub S()\n    Dim x As Integer\n    Dim x As Long\nEnd Sub\n", "WB2002@3:9"},
		{"Dim x As Integer\nSub S()\n    Dim x As Long\nEnd Sub\n", ""},
		{"Sub S()\nEnd Sub\nDim s As Integer\n", "WB2002@3:5"},
		{"Type T\n    a As Integer\n    a As Long\nEnd Type\n", "WB2002@3:5"},
		{"Static s As Integer\n", "WB2016@1:1"},
		{"Dim v\n", "WB2009@1:5"},
		{"Function F()\nEnd Function\n", "WB2009@1:10"},
		{"Dim p As Pointt\n", "WB2006@1:10"},
		{"Type A\n    b As B\nEnd Type\nType B\n    a As A\nEnd Type\n", "WB2118@1:6"},
		{"Type N\n    n As N\nEnd Type\n", "WB2118@1:6"},
		{"Type T\n    a(\"x\") As Integer\nEnd Type\n", "WB2109@2:5"},
		{"Sub S(Optional a As Integer = 1, b As Integer)\nEnd Sub\n", "WB2012@1:34"},
		{"Sub S(Optional a As Integer)\nEnd Sub\n", "WB2013@1:16"},
		{"Dim n% As Integer\n", "WB4001@1:5"},
		{"Dim i As Integer = 3000000000\n", "WB2113@1:20"},
		{"Dim b As Boolean = 1\n", "WB2104@1:20"},
		{"Dim l As Long = 5\nDim i As Integer = l\n", "WB2105@2:20"},
		{"Dim s = \"a\" + 1\n", "WB2102@1:13"},
		{"Dim t = -\"a\"\n", "WB2103@1:9"},
		{"Const Z = 1 \x5c 0\n", "WB2114@1:11"},
		{"Sub S()\n    Dim n As Integer\n    Const C = n\nEnd Sub\n", "WB2112@3:15"},
		{"Type P\n    x As Integer\nEnd Type\nDim p As P\nDim a = p.z\nDim n As Integer\nDim b = n.x\n", "WB2110@5:11 WB2111@7:9"},
		{"Dim a = b\n", "WB2001@1:9"},
		{"x:\nx:\n", "WB2008@2:1"},
		{"Dim a(3) As Integer\nReDim a(5)\n", "WB2116@2:7"},
		{"Dim m(,) As Integer\nReDim m(5)\n", "WB2117@2:7"},
		{"Dim x As Integer\nReDim x(5)\n", "WB2107@2:7"},
		{"Dim d() As Integer\nReDim d(5) As String\n", "WB2104@2:15"},
		{"Dim d() As Integer\nReDim Preserve d(1 To 5)\n", ""},
		{"Dim x As Integer\nErase x\n", "WB2107@2:7"},
	}
	for _, c := range cases {
		k := checkText(t, c.src)
		if got := codes(k.all, diag.Error); got != c.want {
			t.Errorf("%q:\n got  %s\n want %s\n%s", c.src, got, c.want, messages(k.all))
		}
	}
}

func TestInferredTypesAndFolding(t *testing.T) {
	k := checkText(t, "Dim a = 7 \x5c 2\nDim b = 7 / 2\nDim c = 1! / 3!\nDim d = 2 ^ 2\nDim e = \"n\" & 5\n"+
		"Dim f = 5 > 3\nDim g = True And 3\nDim h = 3000000000\nDim k = -2147483648\n"+
		"Dim m = -2147483648%\nDim n = 2.5 \x5c 1\nDim o = 1& + 1\nDim p = 1.5! * 2\nDim q = 5 Mod 3\n")
	k.mustClean(t)
	want := "a Integer, b Double, c Single, d Double, e String, f Boolean, g Integer, h Long, " +
		"k Long, m Integer, n Long, o Long, p Single, q Integer"
	if got := symbolNames(k.res.Program.Globals); got != want {
		t.Errorf("Globals =\n%s\nwant\n%s", got, want)
	}
	single := types.NewFloat(types.TSingle, float64(float32(1)/float32(3))).String()
	values := []string{"3", "3.5", single, "4", "\"n5\"", "True", "3", "3000000000", "-2147483648", "-2147483648", "2", "2", "3", "2"}
	for i, w := range values {
		v, ok := k.res.Info.Consts[initOf(k.file, i)]
		if !ok || v.String() != w {
			t.Errorf("const %d = %v (%v), want %s", i, v, ok, w)
		}
	}
	div := initOf(k.file, 1).(*ast.BinaryExpr)
	if k.res.Info.Convert[div.X] != types.TDouble || k.res.Info.Convert[div.Y] != types.TDouble {
		t.Error("the operands of / must convert to Double")
	}
	cat := initOf(k.file, 4).(*ast.BinaryExpr)
	if _, ok := k.res.Info.Convert[cat.Y]; ok || k.res.Info.Types[cat] != types.TString {
		t.Error("& must not convert its operands and must give String")
	}
}

func TestConversionsRecorded(t *testing.T) {
	k := checkText(t, "Dim l As Long = 1\nDim d As Double = 1\nDim s As Single = 0.1\nDim i As Integer = 2.5\n"+
		"Dim j As Integer = 2.0\nDim x As Double = 2\nDim y As Integer = x * 2\n")
	k.mustClean(t)
	want := []types.Type{types.TLong, types.TDouble, types.TSingle, types.TInteger, types.TInteger, types.TDouble, types.TInteger}
	for i, w := range want {
		if got := k.res.Info.Convert[initOf(k.file, i)]; got != w {
			t.Errorf("Convert[init %d] = %v, want %v", i, got, w)
		}
	}
	if got := codes(k.all, diag.Warning, "WB3101"); got != "WB3101@4:20 WB3101@7:20" {
		t.Errorf("WB3101 warnings = %q", got)
	}
	mul := initOf(k.file, 6).(*ast.BinaryExpr)
	if k.res.Info.Convert[mul.Y] != types.TDouble || k.res.Info.Types[mul] != types.TDouble {
		t.Error("x * 2 must be Double with the 2 converted")
	}
}

func TestIndex(t *testing.T) {
	k := checkText(t, "Const K = 2\nType P\n    x As Integer\nEnd Type\nDim g As P\n"+
		"Sub S(a As Integer)\n    Dim b As Integer = a + K + g.x\nL1:\nEnd Sub\n")
	k.mustClean(t)
	ix := k.res.Index
	var decls []string
	for _, d := range ix.Decls {
		decls = append(decls, fmt.Sprintf("%d %s %s %q @%d:%d c%d", d.ID, d.Kind, d.Name, d.Type, d.Span.Start.Line, d.Span.Start.Col, d.Container))
	}
	wantDecls := []string{
		"0 type P \"P\" @2:6 c-1",
		"1 field x \"Integer\" @3:5 c0",
		"2 constant K \"Integer\" @1:7 c-1",
		"3 sub S \"Sub(Integer)\" @6:5 c-1",
		"4 parameter a \"Integer\" @6:7 c3",
		"5 label L1 \"\" @8:1 c3",
		"6 variable g \"P\" @5:5 c-1",
		"7 variable b \"Integer\" @7:9 c3",
	}
	if got, want := strings.Join(decls, "\n"), strings.Join(wantDecls, "\n"); got != want {
		t.Errorf("decls =\n%s\nwant\n%s", got, want)
	}
	var refs []string
	for _, r := range ix.Refs {
		refs = append(refs, fmt.Sprintf("%d@%d:%d", r.Decl, r.Span.Start.Line, r.Span.Start.Col))
	}
	if got := strings.Join(refs, " "); got != "0@5:10 4@7:24 2@7:28 6@7:32 1@7:34" {
		t.Errorf("refs = %s", got)
	}
	js := ix.JSON(k.fs)
	if len(js.Decls) != 8 || js.Decls[0].File != "main.bas" || js.Decls[0].Range.Start != (diag.JSONPos{Line: 2, Col: 6}) || len(js.Refs) != 5 || js.Refs[4].Decl != 1 {
		t.Errorf("JSON = %+v", js)
	}
}

func TestDataTable(t *testing.T) {
	k := checkText(t, "Data 1, \"two\", -3.5\nFirst:\nData &H10, 2D1\nSub S()\n    Data 7\nEnd Sub\nLast:\n")
	k.mustClean(t)
	p := k.res.Program
	var items []string
	for _, d := range p.Data {
		if d.String {
			items = append(items, d.Text)
		} else {
			items = append(items, fmt.Sprintf("%s=%g", d.Text, d.Num))
		}
	}
	if got := strings.Join(items, " "); got != "1=1 two -3.5=-3.5 &H10=16 2D1=20 7=7" {
		t.Errorf("Data = %s", got)
	}
	first, last := p.Main.Labels["first"], p.Main.Labels["last"]
	if first == nil || last == nil || p.DataLabels[first] != 3 || p.DataLabels[last] != 6 {
		t.Errorf("DataLabels: first %v last %v map %v", first, last, p.DataLabels)
	}
}

func TestExplicitOff(t *testing.T) {
	k := checkText(t, "Option Explicit Off\nDim a = b + 1\n")
	k.mustClean(t)
	p := k.res.Program
	if got := symbolNames(p.Globals); got != "b Double, a Double" || p.Options.Explicit {
		t.Errorf("Globals = %s, options %+v", got, p.Options)
	}
	if b := p.Globals[0]; b.Decl.IsValid() || b.Storage != StorageGlobal || !b.Used {
		t.Errorf("implicit b = %+v", b)
	}
}

func TestNoFiles(t *testing.T) {
	r := Check(source.NewFileSet(), nil, DefaultOptions())
	if r.Program == nil || r.Program.Main == nil || r.Index == nil || r.HasErrors() {
		t.Fatalf("empty check: %+v", r)
	}
}
```

- [ ] **Step 2: Run the test and confirm it fails.**

```bash
go test ./internal/wasbas/sema/ -count=1
```
Expected: the build fails with errors such as `undefined: Check`, `undefined: Result` and `undefined: DefaultOptions`.

- [ ] **Step 3: Implement the frozen result types.**

File: `internal/wasbas/sema/info.go`
```go
package sema

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/builtins"
	"aurago/internal/wasbas/source"
	"aurago/internal/wasbas/types"
)

// Info holds the side tables of a checked program. Types is the natural type of
// every well-typed expression, Convert the implicit conversion target applied
// after evaluating an expression, and Consts the value of every constant
// expression in its natural type (before Convert). Uses and Defs map resolved
// and declaring identifiers. Calls is keyed by *ast.CallExpr, *ast.CallStmt or
// *ast.Ident (a paren-less call). Indexes lists array element accesses, Fields
// the selected TYPE fields, Labels the GoTo and Restore targets, and Results
// the identifiers that denote a function result variable.
type Info struct {
	Types   map[ast.Expr]types.Type
	Convert map[ast.Expr]types.Type
	Consts  map[ast.Expr]types.ConstValue
	Uses    map[*ast.Ident]*Symbol
	Defs    map[*ast.Ident]*Symbol
	Calls   map[ast.Node]*Call
	Indexes map[*ast.CallExpr]*IndexInfo
	Fields  map[*ast.SelectorExpr]*types.Field
	Labels  map[*ast.Ident]*ast.LabelStmt
	Results map[*ast.Ident]*Proc
}

func newInfo() *Info {
	return &Info{
		Types:   map[ast.Expr]types.Type{},
		Convert: map[ast.Expr]types.Type{},
		Consts:  map[ast.Expr]types.ConstValue{},
		Uses:    map[*ast.Ident]*Symbol{},
		Defs:    map[*ast.Ident]*Symbol{},
		Calls:   map[ast.Node]*Call{},
		Indexes: map[*ast.CallExpr]*IndexInfo{},
		Fields:  map[*ast.SelectorExpr]*types.Field{},
		Labels:  map[*ast.Ident]*ast.LabelStmt{},
		Results: map[*ast.Ident]*Proc{},
	}
}

// CallKind says whether a call targets a user procedure or a builtin.
type CallKind uint8

// Call kinds.
const (
	CallUser CallKind = iota + 1
	CallBuiltin
)

// Call is a resolved call. Args has one entry per parameter in order, nil where
// omitted; Defaults is non-nil exactly where Args is nil. ByRefOut (CallUser)
// marks the arguments that are copied back: ByRef, non-TYPE parameter, lvalue
// argument. Result is TVoid for Subs.
type Call struct {
	Kind     CallKind
	Proc     *Proc
	Builtin  *builtins.Builtin
	Overload *builtins.Overload
	Args     []ast.Expr
	Defaults []*types.ConstValue
	ByRefOut []bool
	Result   types.Type
}

// IndexInfo describes an array element access; every subscript carries Convert
// to Integer where needed.
type IndexInfo struct {
	Array      *types.ArrayType
	Subscripts []ast.Expr
}

// SymbolKind classifies a symbol.
type SymbolKind uint8

// Symbol kinds.
const (
	SymVar SymbolKind = iota + 1
	SymConst
	SymParam
	SymResult
	SymProc
	SymType
	SymLabel
	SymBuiltin
)

// Storage says where a variable lives.
type Storage uint8

// Storage classes.
const (
	StorageNone Storage = iota
	StorageGlobal
	StorageStatic
	StorageLocal
	StorageParam
)

// Symbol is a declared or implicit entity. Type is a *types.Signature for
// SymProc and a *types.StructType for SymType. Decl is the declaring identifier
// (zero for builtins and implicit variables) and Scope the visibility region.
// Proc is the owner of locals, params, statics, labels and results, the
// procedure itself for SymProc, and nil for globals. Const holds the value of a
// SymConst and the initializer of a Static (nil means the default value).
// Written means assigned, ReDim'd, a Read/Input target or passed ByRef; Used
// means read anywhere.
type Symbol struct {
	ID         int
	Kind       SymbolKind
	Name       string
	Type       types.Type
	Storage    Storage
	Dynamic    bool
	Decl       source.Span
	Scope      source.Span
	Proc       *Proc
	Const      *types.ConstValue
	Param      *types.Param
	ParamIndex int
	Builtin    *builtins.Builtin
	Label      *ast.LabelStmt
	Written    bool
	Used       bool
}

// Program is what lowering consumes. Symbols[i].ID == i; Globals and Statics
// are in declaration order, Types in dependency order and Procs in source
// order. DataLabels maps a label to the first DATA index at or after it.
type Program struct {
	Symbols    []*Symbol
	Globals    []*Symbol
	Statics    []*Symbol
	Types      []*types.StructType
	Procs      []*Proc
	Main       *Proc
	Data       []DataItem
	DataLabels map[*ast.LabelStmt]int
	Options    Options
}

// Proc is a user procedure or the main program. Main has a zero Sym, Decl and
// Name, and its Body is the top level without procedure and TYPE declarations.
// Locals lists the StorageLocal variables in declaration order, block-scoped
// ones included. Labels is keyed by the case-folded name.
type Proc struct {
	Sym    *Symbol
	Decl   *ast.ProcDecl
	Name   string
	Sig    *types.Signature
	Params []*Symbol
	Result *Symbol
	Locals []*Symbol
	Body   []ast.Stmt
	Labels map[string]*ast.LabelStmt
}

// DataItem is one DATA item; numbers are stored as Double (P0-20).
type DataItem struct {
	Span   source.Span
	String bool
	Text   string
	Num    float64
}
```

- [ ] **Step 4: Implement the checker driver.**

File: `internal/wasbas/sema/sema.go`
```go
// Package sema checks WasBas programs: scopes, declarations, expression types,
// calls, statements and flow warnings. It fills the Info side tables, the
// Program used by lowering and the symbol Index (Part 0 section 4.5).
package sema

import (
	"fmt"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/builtins"
	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/source"
	"aurago/internal/wasbas/types"
)

// Options are the effective compile options.
type Options struct {
	Explicit bool
	Checked  bool
}

// DefaultOptions returns Explicit on and Checked off.
func DefaultOptions() Options { return Options{Explicit: true} }

// Result is the outcome of a check. Program is never nil; it is only valid for
// lowering when HasErrors is false. Diags are sorted.
type Result struct {
	FileSet *source.FileSet
	Files   []*ast.File
	Info    *Info
	Program *Program
	Index   *Index
	Diags   []diag.Diagnostic
}

// HasErrors reports whether any diagnostic is an error.
func (r *Result) HasErrors() bool { return diag.HasErrors(r.Diags) }

// stmtHandlers check statements. Each file registers its handler in init; a
// handler returns false for statements it does not own.
var stmtHandlers []func(c *checker, s ast.Stmt) bool

// exprHandlers run before the core expression switch (calls.go registers calls,
// array elements and paren-less calls).
var exprHandlers []func(c *checker, e ast.Expr) (types.Type, bool)

// finishers run after every body is checked (flow warnings, ByRef aliasing).
var finishers []func(c *checker)

type typeDecl struct {
	decl *ast.TypeDecl
	st   *types.StructType
}

// byRefArg is a WB3204 candidate: global sym passed ByRef to proc at span.
type byRefArg struct {
	sym  *Symbol
	proc *Proc
	span source.Span
}

type diagKey struct {
	code   diag.Code
	file   int
	offset int
}

// checker holds the state of one Check call.
type checker struct {
	opts        Options
	info        *Info
	prog        *Program
	diags       []diag.Diagnostic
	seen        map[diagKey]bool
	global      *scope
	procScope   *scope
	scope       *scope
	proc        *Proc
	typeSyms    map[string]*Symbol
	typeDecls   []typeDecl
	builtinSyms map[*builtins.Builtin]*Symbol
	labelSyms   map[*ast.LabelStmt]*Symbol
	doneConsts  map[*ast.ConstStmt]bool
	globalUses  map[*Proc]map[*Symbol]bool
	byRefArgs   []byRefArg
}

func newChecker(opts Options) *checker {
	c := &checker{opts: opts, info: newInfo(), seen: map[diagKey]bool{}}
	c.prog = &Program{DataLabels: map[*ast.LabelStmt]int{}, Options: opts}
	c.prog.Main = &Proc{Sig: &types.Signature{Result: types.TVoid}, Labels: map[string]*ast.LabelStmt{}}
	c.global = newScope(nil, source.Span{})
	c.scope = c.global
	c.proc = c.prog.Main
	c.typeSyms = map[string]*Symbol{}
	c.builtinSyms = map[*builtins.Builtin]*Symbol{}
	c.labelSyms = map[*ast.LabelStmt]*Symbol{}
	c.doneConsts = map[*ast.ConstStmt]bool{}
	c.globalUses = map[*Proc]map[*Symbol]bool{}
	return c
}

// Check checks files[0] (P1 compiles exactly one file) with opts as the base
// options; Option statements in the source override them.
func Check(fs *source.FileSet, files []*ast.File, opts Options) *Result {
	c := newChecker(opts)
	if len(files) > 0 && files[0] != nil {
		c.checkFile(files[0])
	}
	diag.Sort(c.diags)
	return &Result{FileSet: fs, Files: files, Info: c.info, Program: c.prog, Index: buildIndex(c), Diags: c.diags}
}

func (c *checker) checkFile(f *ast.File) {
	c.global.span = f.S
	c.applyOptions(f.Body)
	main := c.prog.Main
	for _, s := range f.Body {
		switch s.(type) {
		case *ast.ProcDecl, *ast.TypeDecl:
		default:
			main.Body = append(main.Body, s)
		}
	}
	c.collectData(f)
	c.declareTypes(f.Body)
	c.topConsts(main.Body)
	c.resolveFields()
	c.orderTypes()
	c.declareProcs(f.Body)
	c.collectLabels(main, main.Body, f.S)
	for _, p := range c.prog.Procs {
		c.collectLabels(p, p.Body, p.Decl.S)
	}
	c.stmts(main.Body)
	for _, p := range c.prog.Procs {
		c.checkProc(p)
	}
	for _, fn := range finishers {
		fn(c)
	}
	c.prog.Options = c.opts
}

// applyOptions applies the top-level Option statements over the base options.
func (c *checker) applyOptions(body []ast.Stmt) {
	for _, s := range body {
		o, ok := s.(*ast.OptionStmt)
		if !ok {
			continue
		}
		switch o.Name {
		case "explicit":
			c.opts.Explicit = o.On
		case "checked":
			c.opts.Checked = o.On
		}
	}
}

// checkProc checks one procedure body in a fresh procedure scope that holds the
// parameters (duplicates were reported when the signature was declared).
func (c *checker) checkProc(p *Proc) {
	c.proc = p
	c.procScope = newScope(c.global, p.Decl.S)
	c.scope = c.procScope
	for _, ps := range p.Params {
		key := fold(ps.Name)
		if c.scope.syms[key] == nil {
			c.scope.syms[key] = ps
		}
	}
	c.stmts(p.Body)
	c.scope = c.global
	c.procScope = nil
	c.proc = c.prog.Main
}

func (c *checker) stmts(list []ast.Stmt) {
	for _, s := range list {
		c.stmt(s)
	}
}

func (c *checker) stmt(s ast.Stmt) {
	if s == nil {
		return
	}
	for _, h := range stmtHandlers {
		if h(c, s) {
			return
		}
	}
	c.internal(s.Span(), fmt.Sprintf("no checker for %T", s))
}

// report records a catalog diagnostic once per (code, position).
func (c *checker) report(code diag.Code, span source.Span, kv ...string) {
	k := diagKey{code: code, file: span.Start.File, offset: span.Start.Offset}
	if c.seen[k] {
		return
	}
	c.seen[k] = true
	c.diags = append(c.diags, diag.New(code, span, kv...))
}

func (c *checker) internal(span source.Span, detail string) {
	c.report("WB9001", span, "detail", detail)
}

// requireConst reports WB2112 at e unless an error already starts there:
// folding reports WB2113/WB2114 itself, and one error per position is enough.
func (c *checker) requireConst(e ast.Expr) {
	s := e.Span().Start
	for _, d := range c.diags {
		if d.Severity == diag.Error && d.Span.Start.File == s.File && d.Span.Start.Offset == s.Offset {
			return
		}
	}
	c.report("WB2112", e.Span())
}
```

- [ ] **Step 5: Implement scopes and name resolution.**

File: `internal/wasbas/sema/symbols.go`
```go
package sema

import (
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/builtins"
	"aurago/internal/wasbas/source"
	"aurago/internal/wasbas/types"
)

// scope is one level of name visibility; keys are case-folded names. TYPE names
// live in their own namespace (checker.typeSyms), labels in Proc.Labels.
type scope struct {
	parent *scope
	syms   map[string]*Symbol
	span   source.Span
}

func newScope(parent *scope, span source.Span) *scope {
	return &scope{parent: parent, syms: map[string]*Symbol{}, span: span}
}

func fold(name string) string { return strings.ToLower(name) }

func (c *checker) newSymbol(kind SymbolKind, name string, t types.Type) *Symbol {
	s := &Symbol{ID: len(c.prog.Symbols), Kind: kind, Name: name, Type: t}
	c.prog.Symbols = append(c.prog.Symbols, s)
	return s
}

// openScope starts a block scope; closeScope ends it.
func (c *checker) openScope(span source.Span) { c.scope = newScope(c.scope, span) }

func (c *checker) closeScope() { c.scope = c.scope.parent }

// conflict returns the symbol that a new declaration of name in the current
// scope would clash with (P0-7). At the top level only the global scope counts;
// below it, the current scope and every enclosing local scope count, because
// shadowing an outer local is WB2002 while shadowing a global is allowed.
func (c *checker) conflict(name string) *Symbol {
	key := fold(name)
	for s := c.scope; s != nil; s = s.parent {
		if s == c.global && c.scope != c.global {
			return nil
		}
		if sym := s.syms[key]; sym != nil {
			return sym
		}
	}
	return nil
}

// declare binds id to sym in the current scope; on a clash it reports WB2002
// and the symbol stays reachable only through Defs.
func (c *checker) declare(id *ast.Ident, sym *Symbol) {
	c.declSuffix(id)
	sym.Decl = id.S
	sym.Scope = c.scope.span
	c.info.Defs[id] = sym
	if c.conflict(id.Name) != nil {
		c.report("WB2002", id.S, "name", id.Name)
		return
	}
	c.scope.syms[fold(id.Name)] = sym
}

// declareVar declares a variable with the given storage class.
func (c *checker) declareVar(id *ast.Ident, t types.Type, storage Storage, dynamic bool) *Symbol {
	sym := c.newSymbol(SymVar, id.Name, t)
	sym.Storage = storage
	sym.Dynamic = dynamic
	switch storage {
	case StorageGlobal:
		c.prog.Globals = append(c.prog.Globals, sym)
	case StorageStatic:
		sym.Proc = c.proc
		c.prog.Statics = append(c.prog.Statics, sym)
	default:
		sym.Proc = c.proc
		c.proc.Locals = append(c.proc.Locals, sym)
	}
	c.declare(id, sym)
	return sym
}

// declSuffix reports WB4001 for a type suffix on a declared name (P0-11).
func (c *checker) declSuffix(id *ast.Ident) {
	if id.Suffix != 0 {
		c.report("WB4001", id.S, "feature", "Type suffix '"+string(id.Suffix)+"'")
	}
}

// useSuffix reports WB4001 unless the suffix is '$' on a builtin string function.
func (c *checker) useSuffix(id *ast.Ident) {
	if id.Suffix != 0 && !dollarBuiltin(id) {
		c.report("WB4001", id.S, "feature", "Type suffix '"+string(id.Suffix)+"'")
	}
}

func dollarBuiltin(id *ast.Ident) bool {
	return id.Suffix == '$' && builtins.Lookup(id.Name+"$") != nil
}

// lookup finds name in the scopes, then among the builtins (special forms such
// as Print are keywords and never resolve here).
func (c *checker) lookup(name string) *Symbol {
	key := fold(name)
	for s := c.scope; s != nil; s = s.parent {
		if sym := s.syms[key]; sym != nil {
			return sym
		}
	}
	if b := builtins.Lookup(name); b != nil && b.Kind != builtins.SpecialKind {
		return c.builtinSymbol(b)
	}
	return nil
}

func (c *checker) builtinSymbol(b *builtins.Builtin) *Symbol {
	if sym := c.builtinSyms[b]; sym != nil {
		return sym
	}
	sym := c.newSymbol(SymBuiltin, b.Name, nil)
	sym.Builtin = b
	if b.Const != nil {
		sym.Type = b.Const.Type
		sym.Const = b.Const
	}
	c.builtinSyms[b] = sym
	return sym
}

// lookupIdent resolves id without diagnostics: a '$' alias always names the
// builtin; other names go through lookup.
func (c *checker) lookupIdent(id *ast.Ident) *Symbol {
	if dollarBuiltin(id) {
		return c.builtinSymbol(builtins.Lookup(id.Name + "$"))
	}
	return c.lookup(id.Name)
}

// resultOf maps the current function's own symbol to its result variable
// (P0-18: inside Function F a bare F is the result variable).
func (c *checker) resultOf(sym *Symbol) *Symbol {
	if sym != nil && sym.Kind == SymProc && sym.Proc == c.proc && c.proc.Result != nil {
		return c.proc.Result
	}
	return sym
}

// resolve resolves a bare identifier used as a value or as an assignment
// target. Undeclared names are WB2001, or implicit Double variables under
// Option Explicit Off (P0-14). It records Uses, Results and the globals a
// procedure touches, and returns nil after an error.
func (c *checker) resolve(id *ast.Ident) *Symbol {
	c.useSuffix(id)
	sym := c.resultOf(c.lookupIdent(id))
	if sym == nil {
		if c.opts.Explicit {
			c.report("WB2001", id.S, "name", id.Name)
			return nil
		}
		sym = c.implicitVar(id)
	}
	c.info.Uses[id] = sym
	if sym.Kind == SymResult {
		c.info.Results[id] = sym.Proc
	}
	if sym.Storage == StorageGlobal && c.proc != c.prog.Main {
		m := c.globalUses[c.proc]
		if m == nil {
			m = map[*Symbol]bool{}
			c.globalUses[c.proc] = m
		}
		m[sym] = true
	}
	return sym
}

// implicitVar declares an undeclared name as a Double: global at the top level,
// procedure-local inside a procedure.
func (c *checker) implicitVar(id *ast.Ident) *Symbol {
	sym := c.newSymbol(SymVar, id.Name, types.TDouble)
	if c.proc == c.prog.Main {
		sym.Storage = StorageGlobal
		sym.Scope = c.global.span
		c.prog.Globals = append(c.prog.Globals, sym)
		c.global.syms[fold(id.Name)] = sym
		return sym
	}
	sym.Storage = StorageLocal
	sym.Proc = c.proc
	sym.Scope = c.procScope.span
	c.proc.Locals = append(c.proc.Locals, sym)
	c.procScope.syms[fold(id.Name)] = sym
	return sym
}

// use marks sym as read.
func (c *checker) use(sym *Symbol) { sym.Used = true }

// resolveType resolves a TypeRef to a basic type or a TYPE and records the use.
func (c *checker) resolveType(tr *ast.TypeRef) types.Type {
	if tr == nil || tr.Name == nil {
		return nil
	}
	if t := types.Primitive(tr.Name.Name); t != nil {
		return t
	}
	sym := c.typeSyms[fold(tr.Name.Name)]
	if sym == nil {
		c.report("WB2006", tr.Name.S, "name", tr.Name.Name)
		return nil
	}
	c.info.Uses[tr.Name] = sym
	return sym.Type
}
```

- [ ] **Step 6: Implement the declarations.**

File: `internal/wasbas/sema/decls.go`
```go
package sema

import (
	"strconv"
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/source"
	"aurago/internal/wasbas/types"
)

func init() { stmtHandlers = append(stmtHandlers, (*checker).declStmt) }

// declStmt handles declarations and the statements that need no checking
// (Option, labels and DATA are processed before the bodies are walked).
func (c *checker) declStmt(s ast.Stmt) bool {
	switch s := s.(type) {
	case *ast.DimStmt:
		c.dimStmt(s)
	case *ast.ConstStmt:
		if !c.doneConsts[s] {
			c.constStmt(s)
		}
	case *ast.ReDimStmt:
		c.reDim(s)
	case *ast.EraseStmt:
		c.erase(s)
	case *ast.OptionStmt, *ast.TypeDecl, *ast.ProcDecl, *ast.LabelStmt, *ast.DataStmt, *ast.BadStmt:
	default:
		return false
	}
	return true
}

// collectData builds the program-wide DATA table in source order and maps every
// label to the first DATA index at or after it.
func (c *checker) collectData(f *ast.File) {
	ast.Inspect(f, func(n ast.Node) bool {
		switch n := n.(type) {
		case *ast.LabelStmt:
			c.prog.DataLabels[n] = len(c.prog.Data)
		case *ast.DataStmt:
			for _, it := range n.Items {
				if it == nil {
					continue
				}
				d := DataItem{Span: it.S, String: it.String, Text: it.Text}
				if !it.String {
					d.Num = dataNumber(it.Text)
				}
				c.prog.Data = append(c.prog.Data, d)
			}
		}
		return true
	})
}

// dataNumber converts a DATA number as written (sign, '_' separators, &H/&O/&B,
// a D exponent) to a Double. sema may not import the lexer, so this mirrors
// lexer.IntValue and lexer.FloatValue for the forms DATA allows.
func dataNumber(text string) float64 {
	s := strings.ReplaceAll(text, "_", "")
	sign := 1.0
	switch {
	case strings.HasPrefix(s, "-"):
		sign, s = -1, s[1:]
	case strings.HasPrefix(s, "+"):
		s = s[1:]
	}
	if len(s) > 2 && s[0] == '&' {
		base := 16
		switch s[1] {
		case 'o', 'O':
			base = 8
		case 'b', 'B':
			base = 2
		}
		u, err := strconv.ParseUint(s[2:], base, 64)
		if err != nil {
			return 0
		}
		return sign * float64(u)
	}
	s = strings.Map(func(r rune) rune {
		if r == 'd' || r == 'D' {
			return 'e'
		}
		return r
	}, s)
	f, _ := strconv.ParseFloat(s, 64)
	return sign * f
}

// collectLabels records the labels of one body, nested blocks included, so that
// GoTo can jump forward. Duplicates are WB2008.
func (c *checker) collectLabels(p *Proc, body []ast.Stmt, span source.Span) {
	for _, s := range body {
		ast.Inspect(s, func(n ast.Node) bool {
			l, ok := n.(*ast.LabelStmt)
			if !ok {
				return true
			}
			key := fold(l.Name)
			if p.Labels[key] != nil {
				c.report("WB2008", l.S, "name", l.Name)
				return true
			}
			p.Labels[key] = l
			sym := c.newSymbol(SymLabel, l.Name, nil)
			sym.Decl = l.S
			sym.Scope = span
			sym.Proc = p
			sym.Label = l
			c.labelSyms[l] = sym
			return true
		})
	}
}

// declareTypes declares the TYPE names; fields are resolved after the
// top-level constants so that bounds may use them.
func (c *checker) declareTypes(body []ast.Stmt) {
	for _, s := range body {
		d, ok := s.(*ast.TypeDecl)
		if !ok || d.Name == nil {
			continue
		}
		c.declSuffix(d.Name)
		key := fold(d.Name.Name)
		if c.typeSyms[key] != nil || types.Primitive(d.Name.Name) != nil {
			c.report("WB2002", d.Name.S, "name", d.Name.Name)
			continue
		}
		st := &types.StructType{Name: d.Name.Name, Decl: d.Name.S}
		sym := c.newSymbol(SymType, d.Name.Name, st)
		sym.Decl = d.Name.S
		sym.Scope = c.global.span
		c.typeSyms[key] = sym
		c.info.Defs[d.Name] = sym
		c.typeDecls = append(c.typeDecls, typeDecl{decl: d, st: st})
	}
}

// topConsts evaluates the top-level Const statements first, in source order,
// so that TYPE bounds, Optional defaults and procedure bodies can use them.
func (c *checker) topConsts(body []ast.Stmt) {
	for _, s := range body {
		if cs, ok := s.(*ast.ConstStmt); ok {
			c.constStmt(cs)
			c.doneConsts[cs] = true
		}
	}
}

func (c *checker) resolveFields() {
	for _, td := range c.typeDecls {
		names := map[string]bool{}
		for _, fd := range td.decl.Fields {
			if fd == nil || fd.Name == nil || fd.Type == nil {
				continue
			}
			c.declSuffix(fd.Name)
			key := fold(fd.Name.Name)
			if names[key] {
				c.report("WB2002", fd.Name.S, "name", fd.Name.Name)
				continue
			}
			names[key] = true
			t := c.resolveType(fd.Type)
			if t == nil {
				t = types.TInvalid
			}
			f := &types.Field{Name: fd.Name.Name, Type: t, Index: len(td.st.Fields), Decl: fd.Name.S}
			if len(fd.Dims) > 0 {
				f.Dims = c.fieldDims(fd)
				f.Type = types.NewArray(t, len(fd.Dims))
			}
			td.st.Fields = append(td.st.Fields, f)
		}
	}
}

// fieldDims evaluates the constant bounds of a fixed array field (WB2109).
func (c *checker) fieldDims(fd *ast.FieldDecl) []types.Dim {
	dims := make([]types.Dim, len(fd.Dims))
	for i, b := range fd.Dims {
		lo, okLo := int64(0), true
		if b.Lower != nil {
			lo, okLo = c.constInt(b.Lower)
		}
		hi, okHi := c.constInt(b.Upper)
		if !okLo || !okHi {
			c.report("WB2109", fd.Name.S, "name", fd.Name.Name)
		}
		dims[i] = types.Dim{Lower: lo, Upper: hi}
	}
	return dims
}

// constInt evaluates e as a constant integer; floats round half to even.
func (c *checker) constInt(e ast.Expr) (int64, bool) {
	t := c.expr(e)
	v, ok := c.info.Consts[e]
	if t == nil || !ok || !types.IsNumeric(t) {
		return 0, false
	}
	n, err := types.Convert(v, types.TLong)
	if err != nil {
		return 0, false
	}
	return n.I, true
}

// orderTypes reports TYPEs that contain themselves directly, through nested
// TYPEs or through fixed array fields (WB2118), and fills Program.Types in
// dependency order.
func (c *checker) orderTypes() {
	state := map[*types.StructType]int{}
	var visit func(st *types.StructType)
	visit = func(st *types.StructType) {
		state[st] = 1
		for _, f := range st.Fields {
			inner := structOf(f.Type)
			if inner == nil {
				continue
			}
			switch state[inner] {
			case 1:
				c.report("WB2118", inner.Decl, "name", inner.Name)
				f.Type = types.TInvalid
			case 0:
				visit(inner)
			}
		}
		state[st] = 2
		st.Index = len(c.prog.Types)
		c.prog.Types = append(c.prog.Types, st)
	}
	for _, td := range c.typeDecls {
		if state[td.st] == 0 {
			visit(td.st)
		}
	}
}

func structOf(t types.Type) *types.StructType {
	if a, ok := t.(*types.ArrayType); ok {
		t = a.Elem
	}
	st, _ := t.(*types.StructType)
	return st
}

// declareProcs declares every Sub and Function with its signature, parameter
// symbols and result variable, so that calls may precede the declaration.
func (c *checker) declareProcs(body []ast.Stmt) {
	for _, s := range body {
		d, ok := s.(*ast.ProcDecl)
		if !ok || d.Name == nil {
			continue
		}
		p := &Proc{Decl: d, Name: d.Name.Name, Body: d.Body, Labels: map[string]*ast.LabelStmt{}}
		sym := c.newSymbol(SymProc, p.Name, nil)
		sym.Proc = p
		p.Sym = sym
		c.declare(d.Name, sym)
		p.Sig = c.signature(p)
		sym.Type = p.Sig
		c.prog.Procs = append(c.prog.Procs, p)
	}
}

func valid(t types.Type) types.Type {
	if bad(t) {
		return nil
	}
	return t
}

func (c *checker) signature(p *Proc) *types.Signature {
	d := p.Decl
	sig := &types.Signature{Result: types.TVoid}
	names := map[string]bool{}
	seenOptional := false
	for _, prm := range d.Params {
		if prm == nil || prm.Name == nil {
			continue
		}
		c.declSuffix(prm.Name)
		tp := c.param(prm, &seenOptional)
		ps := c.newSymbol(SymParam, prm.Name.Name, valid(tp.Type))
		ps.Storage = StorageParam
		ps.Dynamic = prm.Array
		ps.Decl = prm.Name.S
		ps.Scope = d.S
		ps.Proc = p
		ps.Param = tp
		ps.ParamIndex = len(sig.Params)
		c.info.Defs[prm.Name] = ps
		key := fold(prm.Name.Name)
		if names[key] {
			c.report("WB2002", prm.Name.S, "name", prm.Name.Name)
		}
		names[key] = true
		sig.Params = append(sig.Params, tp)
		p.Params = append(p.Params, ps)
	}
	if d.Function {
		var rt types.Type = types.TInvalid
		if d.Result == nil {
			c.report("WB2009", d.Name.S, "name", d.Name.Name)
		} else if t := c.resolveType(d.Result); t != nil {
			rt = t
		}
		sig.Result = rt
		rs := c.newSymbol(SymResult, p.Name, valid(rt))
		rs.Storage = StorageLocal
		rs.Decl = d.Name.S
		rs.Scope = d.S
		rs.Proc = p
		p.Result = rs
	}
	return sig
}

// param builds one parameter: WB2009 without a type, WB2012 for a required
// parameter after an Optional one. ModeDefault is ByVal in P1; array parameters
// are always passed by reference and have ByRef false.
func (c *checker) param(prm *ast.Param, seenOptional *bool) *types.Param {
	tp := &types.Param{Name: prm.Name.Name, Type: types.TInvalid, Optional: prm.Optional, Array: prm.Array}
	tp.ByRef = prm.Mode == ast.ModeByRef && !prm.Array
	if prm.Type == nil {
		c.report("WB2009", prm.Name.S, "name", prm.Name.Name)
	} else if t := c.resolveType(prm.Type); t != nil {
		tp.Type = t
		if prm.Array {
			tp.Type = types.NewArray(t, prm.Rank)
		}
	}
	switch {
	case prm.Optional:
		*seenOptional = true
		tp.Default = c.paramDefault(prm, tp.Type)
	case *seenOptional:
		c.report("WB2012", prm.Name.S, "name", prm.Name.Name)
	}
	return tp
}

// paramDefault evaluates an Optional default as a constant of the parameter
// type (WB2013 when it is missing or not constant). The result is never nil.
func (c *checker) paramDefault(prm *ast.Param, t types.Type) *types.ConstValue {
	zero := &types.ConstValue{Type: t}
	if prm.Default == nil || prm.Array {
		c.report("WB2013", prm.Name.S, "name", prm.Name.Name)
		return zero
	}
	dt := c.expr(prm.Default)
	if dt == nil {
		return zero
	}
	v, ok := c.info.Consts[prm.Default]
	if !ok {
		c.report("WB2013", prm.Name.S, "name", prm.Name.Name)
		return zero
	}
	if bad(t) || !c.coerce(prm.Default, dt, t, ctxConvert) {
		return zero
	}
	nv, err := types.Convert(v, t)
	if err != nil {
		return zero
	}
	return &nv
}

func (c *checker) dimStmt(s *ast.DimStmt) {
	main := c.proc == c.prog.Main
	if s.Static && main {
		c.report("WB2016", s.S)
	}
	for _, v := range s.Vars {
		if v != nil && v.Name != nil {
			c.dimVar(v, s.Static && !main)
		}
	}
}

// dimVar declares one variable (P0-7). A Dim at the top level outside any block
// declares a global; Static gives static storage; everything else is local.
func (c *checker) dimVar(v *ast.DimVar, static bool) {
	var elem types.Type
	if v.Type != nil {
		elem = c.resolveType(v.Type)
	}
	for _, b := range v.Dims {
		c.bound(b.Lower, static)
		c.bound(b.Upper, static)
	}
	var it types.Type
	if v.Init != nil {
		it = c.expr(v.Init)
		if v.Rank > 0 {
			c.report("WB4001", v.Init.Span(), "feature", "Array initializer")
			it = nil
		}
	}
	switch {
	case v.Type == nil && v.Init == nil:
		c.report("WB2009", v.Name.S, "name", v.Name.Name)
	case v.Type == nil && it != nil:
		if _, isArray := it.(*types.ArrayType); isArray {
			c.report("WB4001", v.Init.Span(), "feature", "Array assignment")
		} else {
			elem = it
		}
	case elem != nil && it != nil:
		c.coerce(v.Init, it, elem, ctxAssign)
	}
	vt := elem
	if v.Rank > 0 && elem != nil {
		vt = types.NewArray(elem, v.Rank)
	}
	storage := StorageLocal
	switch {
	case static:
		storage = StorageStatic
	case c.proc == c.prog.Main && c.scope == c.global:
		storage = StorageGlobal
	}
	sym := c.declareVar(v.Name, vt, storage, v.Dynamic)
	if static && v.Init != nil && it != nil && elem != nil {
		c.staticInit(sym, v.Init, elem)
	}
}

// staticInit stores the constant initializer of a Static (WB2112, P0-19).
func (c *checker) staticInit(sym *Symbol, init ast.Expr, t types.Type) {
	v, ok := c.info.Consts[init]
	if !ok {
		c.requireConst(init)
		return
	}
	if nv, err := types.Convert(v, t); err == nil {
		sym.Const = &nv
	}
}

// bound checks one array bound: an Integer expression, constant when mustConst.
func (c *checker) bound(e ast.Expr, mustConst bool) {
	if e == nil {
		return
	}
	t := c.expr(e)
	if t == nil || !c.coerce(e, t, types.TInteger, ctxConvert) {
		return
	}
	if _, ok := c.info.Consts[e]; mustConst && !ok {
		c.requireConst(e)
	}
}

func (c *checker) constStmt(s *ast.ConstStmt) {
	for _, it := range s.Items {
		if it == nil || it.Name == nil {
			continue
		}
		var t types.Type
		if it.Type != nil {
			t = c.resolveType(it.Type)
		}
		var val *types.ConstValue
		if vt := c.expr(it.Value); vt != nil {
			v, ok := c.info.Consts[it.Value]
			switch {
			case !ok:
				c.requireConst(it.Value)
			case it.Type == nil:
				t, val = vt, &v
			case t != nil && c.coerce(it.Value, vt, t, ctxAssign):
				if nv, err := types.Convert(v, t); err == nil {
					val = &nv
				}
			}
		}
		if val == nil {
			t = nil
		}
		sym := c.newSymbol(SymConst, it.Name.Name, t)
		sym.Const = val
		if c.scope != c.global {
			sym.Proc = c.proc
		}
		c.declare(it.Name, sym)
	}
}

// reDim checks ReDim: a dynamic array (WB2116 for fixed bounds), the same rank
// (WB2117) and, with As, the same element type.
func (c *checker) reDim(s *ast.ReDimStmt) {
	for _, it := range s.Items {
		if it == nil || it.Name == nil {
			continue
		}
		for _, b := range it.Dims {
			c.bound(b.Lower, false)
			c.bound(b.Upper, false)
		}
		sym := c.resolve(it.Name)
		if sym == nil || sym.Type == nil {
			continue
		}
		at, ok := sym.Type.(*types.ArrayType)
		if !ok || (sym.Kind != SymVar && sym.Kind != SymParam) {
			c.report("WB2107", it.Name.S, "name", it.Name.Name)
			continue
		}
		sym.Written = true
		if !sym.Dynamic {
			c.report("WB2116", it.Name.S, "name", it.Name.Name)
			continue
		}
		if len(it.Dims) > 0 && len(it.Dims) != at.Rank {
			c.report("WB2117", it.Name.S, "name", it.Name.Name, "from", strconv.Itoa(at.Rank), "to", strconv.Itoa(len(it.Dims)))
		}
		if it.Type != nil {
			if et := c.resolveType(it.Type); et != nil && !types.Identical(et, at.Elem) {
				c.report("WB2104", it.Type.S, "from", et.String(), "to", at.Elem.String())
			}
		}
	}
}

func (c *checker) erase(s *ast.EraseStmt) {
	for _, id := range s.Names {
		sym := c.resolve(id)
		if sym == nil || sym.Type == nil {
			continue
		}
		if _, ok := sym.Type.(*types.ArrayType); !ok || (sym.Kind != SymVar && sym.Kind != SymParam) {
			c.report("WB2107", id.S, "name", id.Name)
			continue
		}
		sym.Written = true
	}
}
```

- [ ] **Step 7: Implement the core expressions and folding.**

File: `internal/wasbas/sema/expr.go`
```go
package sema

import (
	"errors"
	"fmt"
	"math"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/types"
)

// expr checks e and returns its natural type, or nil after an error (errors are
// reported once; nil operands suppress follow-up diagnostics).
func (c *checker) expr(e ast.Expr) types.Type {
	if e == nil {
		return nil
	}
	for _, h := range exprHandlers {
		if t, ok := h(c, e); ok {
			return c.record(e, t)
		}
	}
	var t types.Type
	switch e := e.(type) {
	case *ast.IntLit:
		t = c.intLit(e)
	case *ast.FloatLit:
		t = c.floatLit(e)
	case *ast.StringLit:
		t = c.constant(e, types.NewString(e.Value))
	case *ast.BoolLit:
		t = c.constant(e, types.NewBool(e.Value))
	case *ast.ParenExpr:
		t = c.expr(e.X)
		if v, ok := c.info.Consts[e.X]; ok && t != nil {
			c.info.Consts[e] = v
		}
	case *ast.UnaryExpr:
		t = c.unary(e)
	case *ast.BinaryExpr:
		t = c.binary(e)
	case *ast.SelectorExpr:
		t = c.selector(e)
	case *ast.Ident:
		t = c.ident(e)
	case *ast.BadExpr:
	default:
		c.internal(e.Span(), fmt.Sprintf("no checker for %T", e))
	}
	return c.record(e, t)
}

func (c *checker) record(e ast.Expr, t types.Type) types.Type {
	if bad(t) {
		return nil
	}
	c.info.Types[e] = t
	return t
}

func (c *checker) constant(e ast.Expr, v types.ConstValue) types.Type {
	c.info.Consts[e] = v
	return v.Type
}

// ident types a variable, parameter, result variable or constant (user or
// builtin). Procedures and builtin functions are claimed earlier by the call
// handler.
func (c *checker) ident(id *ast.Ident) types.Type {
	sym := c.resolve(id)
	if sym == nil {
		return nil
	}
	switch sym.Kind {
	case SymVar, SymParam, SymResult:
		c.use(sym)
		return sym.Type
	case SymConst, SymBuiltin:
		if sym.Const == nil {
			break
		}
		c.use(sym)
		c.info.Consts[id] = *sym.Const
		return sym.Type
	}
	c.internal(id.S, "no checker for a call of "+id.Name)
	return nil
}

// intLit types an integer literal (P0-14): Integer if it fits in 32 bits, else
// Long, while the suffixes % & ! # force Integer, Long, Single and Double. The
// magnitudes 2^31 (with %) and 2^63 are valid only directly after a unary minus
// (see unary); anywhere else they are WB2113.
func (c *checker) intLit(e *ast.IntLit) types.Type {
	switch e.Suffix {
	case '!':
		return c.constant(e, types.NewFloat(types.TSingle, float64(float32(e.Value))))
	case '#':
		return c.constant(e, types.NewFloat(types.TDouble, float64(e.Value)))
	case '%':
		if e.Value <= math.MaxInt32 {
			return c.constant(e, types.NewInt(types.TInteger, int64(e.Value)))
		}
		c.report("WB2113", e.S, "type", "Integer")
		return nil
	}
	if e.Suffix == 0 && e.Value <= math.MaxInt32 {
		return c.constant(e, types.NewInt(types.TInteger, int64(e.Value)))
	}
	if e.Value <= math.MaxInt64 {
		return c.constant(e, types.NewInt(types.TLong, int64(e.Value)))
	}
	c.report("WB2113", e.S, "type", "Long")
	return nil
}

func (c *checker) floatLit(e *ast.FloatLit) types.Type {
	if e.Suffix == '!' {
		return c.constant(e, types.NewFloat(types.TSingle, e.Value))
	}
	return c.constant(e, types.NewFloat(types.TDouble, e.Value))
}

// minLiteral recognises the literal magnitudes that are only valid when negated.
func minLiteral(lit *ast.IntLit) (types.Type, types.ConstValue, bool) {
	switch {
	case lit.Suffix == '%' && lit.Value == 1<<31:
		return types.TInteger, types.NewInt(types.TInteger, math.MinInt32), true
	case (lit.Suffix == 0 || lit.Suffix == '&') && lit.Value == 1<<63:
		return types.TLong, types.NewInt(types.TLong, math.MinInt64), true
	}
	return nil, types.ConstValue{}, false
}

func bitwise(t types.Type) bool { return types.IsInteger(t) || t.Kind() == types.Boolean }

func concatable(t types.Type) bool {
	return types.IsNumeric(t) || t.Kind() == types.Boolean || t.Kind() == types.String
}

func intOf(t types.Type) types.Type {
	if t.Kind() == types.Boolean {
		return types.TInteger
	}
	return t
}

func (c *checker) unary(e *ast.UnaryExpr) types.Type {
	if lit, ok := e.X.(*ast.IntLit); ok && e.Op == ast.UnaryNeg {
		if t, v, isMin := minLiteral(lit); isMin {
			c.info.Types[lit] = t
			return c.constant(e, v)
		}
	}
	xt := c.expr(e.X)
	if xt == nil {
		return nil
	}
	var op types.Op
	switch e.Op {
	case ast.UnaryNot:
		if bitwise(xt) {
			op = types.OpNot
		}
	case ast.UnaryNeg:
		if types.IsNumeric(xt) {
			op = types.OpNeg
		}
	case ast.UnaryPlus:
		if types.IsNumeric(xt) {
			op = types.OpPlus
		}
	}
	if op == 0 {
		c.report("WB2103", e.S, "op", e.Op.Symbol(), "type", xt.String())
		return nil
	}
	if v, ok := c.info.Consts[e.X]; ok {
		r, err := types.FoldUnary(op, v, c.opts.Checked)
		if err != nil {
			c.foldError(e, err, xt)
		} else {
			c.info.Consts[e] = r
		}
	}
	return xt
}

// binaryTypes applies P0-16. It returns the operation type the operands are
// converted to (nil for '&', which formats each operand with Str) and the
// result type.
func binaryTypes(op ast.BinaryOp, l, r types.Type) (opType, result types.Type, ok bool) {
	numeric := types.IsNumeric(l) && types.IsNumeric(r)
	lk, rk := l.Kind(), r.Kind()
	switch op {
	case ast.BinAdd, ast.BinSub, ast.BinMul:
		if op == ast.BinAdd && lk == types.String && rk == types.String {
			return types.TString, types.TString, true
		}
		if numeric {
			p := types.Promote(l, r)
			return p, p, true
		}
	case ast.BinDiv:
		if numeric && lk == types.Single && rk == types.Single {
			return types.TSingle, types.TSingle, true
		}
		if numeric {
			return types.TDouble, types.TDouble, true
		}
	case ast.BinIntDiv, ast.BinMod:
		if numeric && lk == types.Integer && rk == types.Integer {
			return types.TInteger, types.TInteger, true
		}
		if numeric {
			return types.TLong, types.TLong, true
		}
	case ast.BinPow:
		if numeric {
			return types.TDouble, types.TDouble, true
		}
	case ast.BinConcat:
		if concatable(l) && concatable(r) {
			return nil, types.TString, true
		}
	case ast.BinEq, ast.BinNe, ast.BinLt, ast.BinLe, ast.BinGt, ast.BinGe:
		if numeric {
			return types.Promote(l, r), types.TBoolean, true
		}
		if lk == rk && (lk == types.String || lk == types.Boolean) {
			return l, types.TBoolean, true
		}
	case ast.BinAnd, ast.BinOr, ast.BinXor, ast.BinEqv, ast.BinImp:
		if lk == types.Boolean && rk == types.Boolean {
			return types.TBoolean, types.TBoolean, true
		}
		if bitwise(l) && bitwise(r) {
			p := types.Promote(intOf(l), intOf(r))
			return p, p, true
		}
	case ast.BinAndAlso, ast.BinOrElse:
		if lk == types.Boolean && rk == types.Boolean {
			return types.TBoolean, types.TBoolean, true
		}
	}
	return nil, nil, false
}

func (c *checker) binary(e *ast.BinaryExpr) types.Type {
	lt, rt := c.expr(e.X), c.expr(e.Y)
	if lt == nil || rt == nil {
		return nil
	}
	opType, result, ok := binaryTypes(e.Op, lt, rt)
	if !ok {
		c.report("WB2102", e.OpSpan, "op", e.Op.Symbol(), "left", lt.String(), "right", rt.String())
		return nil
	}
	if opType != nil {
		c.convertOperand(e.X, lt, opType)
		c.convertOperand(e.Y, rt, opType)
	}
	c.fold(e, opType, result)
	return result
}

func (c *checker) convertOperand(x ast.Expr, t, to types.Type) {
	if !types.Identical(t, to) {
		c.info.Convert[x] = to
	}
}

// fold folds a binary expression whose operands are both constant, with the
// runtime semantics of types.FoldBinary under the current Option Checked.
func (c *checker) fold(e *ast.BinaryExpr, opType, result types.Type) {
	x, okX := c.info.Consts[e.X]
	y, okY := c.info.Consts[e.Y]
	if !okX || !okY {
		return
	}
	if opType != nil {
		var err error
		if x, err = types.Convert(x, opType); err != nil {
			c.foldError(e, err, opType)
			return
		}
		if y, err = types.Convert(y, opType); err != nil {
			c.foldError(e, err, opType)
			return
		}
	}
	r, err := types.FoldBinary(types.Op(e.Op), x, y, c.opts.Checked)
	if err != nil {
		c.foldError(e, err, result)
		return
	}
	c.info.Consts[e] = r
}

// foldError maps a folding error: overflow is WB2113, division by zero WB2114;
// anything else leaves the expression non-constant.
func (c *checker) foldError(e ast.Expr, err error, t types.Type) {
	switch {
	case errors.Is(err, types.ErrOverflow):
		c.report("WB2113", e.Span(), "type", t.String())
	case errors.Is(err, types.ErrDivZero):
		c.report("WB2114", e.Span())
	}
}

// selector types x.field (WB2111 if x is not a TYPE, WB2110 for an unknown field).
func (c *checker) selector(e *ast.SelectorExpr) types.Type {
	xt := c.expr(e.X)
	if xt == nil {
		return nil
	}
	st, ok := xt.(*types.StructType)
	if !ok {
		c.report("WB2111", e.S, "type", xt.String())
		return nil
	}
	f := st.Field(e.Sel.Name)
	if f == nil {
		c.report("WB2110", e.Sel.S, "type", st.Name, "field", e.Sel.Name)
		return nil
	}
	c.info.Fields[e] = f
	return f.Type
}
```

- [ ] **Step 8: Implement the implicit conversions.**

File: `internal/wasbas/sema/convert.go`
```go
package sema

import (
	"math"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/source"
	"aurago/internal/wasbas/types"
)

// convCtx selects the mismatch diagnostic: WB2104 for assignments and
// initializers, WB2101 for arguments, bounds, subscripts and return values.
type convCtx uint8

const (
	ctxAssign convCtx = iota + 1
	ctxConvert
)

func bad(t types.Type) bool { return t == nil || t == types.TInvalid }

// coerce checks the implicit conversion of the checked expression e (natural
// type from) to type to and records Info.Convert. Numeric widening is implicit.
// A constant may narrow when its value fits (P0-15), otherwise WB2113. Float to
// integer rounds half to even with WB3101. Any other non-constant narrowing is
// WB2105, and everything else must be identical. It returns false after
// reporting an error.
func (c *checker) coerce(e ast.Expr, from, to types.Type, ctx convCtx) bool {
	if bad(from) || bad(to) {
		return false
	}
	if types.Identical(from, to) {
		return true
	}
	if !types.IsNumeric(from) || !types.IsNumeric(to) {
		c.mismatch(e.Span(), from, to, ctx)
		return false
	}
	if !types.Widens(from, to) {
		if v, ok := c.info.Consts[e]; ok {
			if _, err := types.Convert(v, to); err != nil {
				c.report("WB2113", e.Span(), "type", to.String())
				return false
			}
			if types.IsFloat(from) && types.IsInteger(to) && v.F != math.Trunc(v.F) {
				c.roundWarning(e.Span(), from, to)
			}
		} else if !c.narrow(e.Span(), from, to) {
			return false
		}
	}
	c.info.Convert[e] = to
	return true
}

// narrow handles a non-constant narrowing: float to integer warns WB3101 and is
// allowed; anything else is WB2105.
func (c *checker) narrow(span source.Span, from, to types.Type) bool {
	if types.IsFloat(from) && types.IsInteger(to) {
		c.roundWarning(span, from, to)
		return true
	}
	c.report("WB2105", span, "from", from.String(), "to", to.String(), "fn", convFn(to))
	return false
}

// convertResult checks a value of type from that has no expression of its own
// (the result of a compound assignment) against the target type to.
func (c *checker) convertResult(span source.Span, from, to types.Type) bool {
	if bad(from) || bad(to) {
		return false
	}
	if types.Widens(from, to) {
		return true
	}
	if types.IsNumeric(from) && types.IsNumeric(to) {
		return c.narrow(span, from, to)
	}
	c.mismatch(span, from, to, ctxAssign)
	return false
}

func (c *checker) mismatch(span source.Span, from, to types.Type, ctx convCtx) {
	code := "WB2101"
	if ctx == ctxAssign {
		code = "WB2104"
	}
	c.report(diagCode(code), span, "from", from.String(), "to", to.String())
}

func (c *checker) roundWarning(span source.Span, from, to types.Type) {
	c.report("WB3101", span, "from", from.String(), "to", to.String())
}

// convFn names the explicit conversion function suggested by WB2105.
func convFn(to types.Type) string {
	switch to.Kind() {
	case types.Integer:
		return "CInt"
	case types.Long:
		return "CLng"
	case types.Single:
		return "CSng"
	}
	return "CDbl"
}
```

- [ ] **Step 9: Implement the symbol index.**

`diagCode`, the string-to-`diag.Code` helper that `convert.go` uses, lives in this file next to the other `diag` uses.

File: `internal/wasbas/sema/index.go`
```go
package sema

import (
	"sort"

	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/source"
	"aurago/internal/wasbas/types"
)

// Index lists declarations and references for editor features.
type Index struct {
	Decls []IndexDecl
	Refs  []IndexRef
}

// IndexDecl is one declaration. Kind is "variable", "constant", "parameter",
// "sub", "function", "type", "field" or "label". Type is types.Type.String()
// and "" for labels. Container is the ID of the enclosing procedure or TYPE,
// or -1 at the top level. Doc may be "" in P1.
type IndexDecl struct {
	ID        int
	Name      string
	Kind      string
	Type      string
	Span      source.Span
	Scope     source.Span
	Container int
	Doc       string
}

// IndexRef is one resolved reference to Decls[Decl].
type IndexRef struct {
	Decl int
	Span source.Span
}

// IndexJSON is the JSON form of an Index.
type IndexJSON struct {
	Decls []IndexDeclJSON `json:"decls"`
	Refs  []IndexRefJSON  `json:"refs"`
}

// IndexDeclJSON is the JSON form of an IndexDecl.
type IndexDeclJSON struct {
	ID        int            `json:"id"`
	Name      string         `json:"name"`
	Kind      string         `json:"kind"`
	Type      string         `json:"type"`
	File      string         `json:"file"`
	Range     diag.JSONRange `json:"range"`
	Scope     diag.JSONRange `json:"scope"`
	Container int            `json:"container"`
	Doc       string         `json:"doc"`
}

// IndexRefJSON is the JSON form of an IndexRef.
type IndexRefJSON struct {
	Decl  int            `json:"decl"`
	File  string         `json:"file"`
	Range diag.JSONRange `json:"range"`
}

func diagCode(s string) diag.Code { return diag.Code(s) }

// JSON converts the index; the slices are never nil.
func (ix *Index) JSON(fs *source.FileSet) IndexJSON {
	out := IndexJSON{Decls: []IndexDeclJSON{}, Refs: []IndexRefJSON{}}
	if ix == nil {
		return out
	}
	for _, d := range ix.Decls {
		j := IndexDeclJSON{ID: d.ID, Name: d.Name, Kind: d.Kind, Type: d.Type, Container: d.Container, Doc: d.Doc}
		j.File = fs.Path(d.Span.Start.File)
		j.Range = diag.RangeJSON(d.Span)
		j.Scope = diag.RangeJSON(d.Scope)
		out.Decls = append(out.Decls, j)
	}
	for _, r := range ix.Refs {
		out.Refs = append(out.Refs, IndexRefJSON{Decl: r.Decl, File: fs.Path(r.Span.Start.File), Range: diag.RangeJSON(r.Span)})
	}
	return out
}

func indexKind(sym *Symbol) string {
	switch sym.Kind {
	case SymVar:
		return "variable"
	case SymConst:
		return "constant"
	case SymParam:
		return "parameter"
	case SymProc:
		if sym.Proc.Decl.Function {
			return "function"
		}
		return "sub"
	case SymType:
		return "type"
	case SymLabel:
		return "label"
	}
	return ""
}

func symbolType(sym *Symbol) string {
	if sym.Kind == SymLabel || sym.Type == nil {
		return ""
	}
	return sym.Type.String()
}

func (ix *Index) add(name, kind, typ string, span, scope source.Span, container int) int {
	id := len(ix.Decls)
	ix.Decls = append(ix.Decls, IndexDecl{ID: id, Name: name, Kind: kind, Type: typ, Span: span, Scope: scope, Container: container})
	return id
}

// buildIndex lists the declared symbols in symbol order (fields right after
// their TYPE) and every resolved use, sorted by position.
func buildIndex(c *checker) *Index {
	ix := &Index{Decls: []IndexDecl{}, Refs: []IndexRef{}}
	declOf := map[*Symbol]int{}
	fieldOf := map[*types.Field]int{}
	procOf := map[*Proc]int{}
	for _, sym := range c.prog.Symbols {
		kind := indexKind(sym)
		if kind == "" || !sym.Decl.IsValid() {
			continue
		}
		container := -1
		if sym.Kind != SymProc && sym.Proc != nil {
			if id, ok := procOf[sym.Proc]; ok {
				container = id
			}
		}
		id := ix.add(sym.Name, kind, symbolType(sym), sym.Decl, sym.Scope, container)
		declOf[sym] = id
		switch sym.Kind {
		case SymProc:
			procOf[sym.Proc] = id
		case SymType:
			for _, f := range sym.Type.(*types.StructType).Fields {
				fieldOf[f] = ix.add(f.Name, "field", f.Type.String(), f.Decl, sym.Scope, id)
			}
		}
	}
	for id, sym := range c.info.Uses {
		if d, ok := declOf[sym]; ok {
			ix.Refs = append(ix.Refs, IndexRef{Decl: d, Span: id.S})
		}
	}
	for sel, f := range c.info.Fields {
		if d, ok := fieldOf[f]; ok {
			ix.Refs = append(ix.Refs, IndexRef{Decl: d, Span: sel.Sel.S})
		}
	}
	sort.Slice(ix.Refs, func(i, j int) bool {
		a, b := ix.Refs[i], ix.Refs[j]
		if a.Span.Start.File != b.Span.Start.File {
			return a.Span.Start.File < b.Span.Start.File
		}
		if a.Span.Start.Offset != b.Span.Start.Offset {
			return a.Span.Start.Offset < b.Span.Start.Offset
		}
		return a.Decl < b.Decl
	})
	return ix
}
```

- [ ] **Step 10: Run the tests and confirm they pass.**

```bash
go test ./internal/wasbas/sema/ -count=1
```
Expected: `ok  	aurago/internal/wasbas/sema`

If a column in `TestDeclarationErrors` differs, count the source line again by hand. The expected value is the 1-based UTF-16 column of the span named in that `report` call. Do not bend the checker to fit a miscount.

- [ ] **Step 11: Check formatting and vet.**

```bash
gofmt -l internal/wasbas/sema
go vet ./internal/wasbas/sema/
```
Expected: no output.

- [ ] **Step 12: Commit.**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): sema core with declarations, expressions and index" -- internal/wasbas/sema/info.go internal/wasbas/sema/sema.go internal/wasbas/sema/symbols.go internal/wasbas/sema/decls.go internal/wasbas/sema/expr.go internal/wasbas/sema/convert.go internal/wasbas/sema/index.go internal/wasbas/sema/sema_test.go
```

---

### Task A11: sema calls, overloads, ByRef and array elements

**Files:**
- Create: `internal/wasbas/sema/calls.go`
- Modify: `internal/wasbas/sema/sema_test.go` (created in A10; the Edit appends tests after `TestNoFiles`)

`calls.go` registers three things:
- **An expression handler.** It claims `*ast.CallExpr` (a call or an array element) and bare identifiers that denote a procedure or a builtin function (paren-less calls). The current function's own name is not claimed, because inside the function it is the result variable (P0-18).
- **A statement handler** for `*ast.CallStmt`.
- **A finisher** for the WB3204 aliasing warning.

User calls bind arguments per parameter:
- An omitted Optional parameter takes its constant default (`Defaults`).
- An array parameter needs an identical array type.
- A ByRef parameter with an lvalue argument needs exactly the parameter type (WB2015). For non-TYPE parameters it also sets `ByRefOut` and marks the root variable as Written.
- Every other argument converts like ByVal (P0-10).

Builtin calls use P0-40 overload resolution: an exact match first, then the most specific candidate applicable by widening. Errors:
- No overload takes the argument count: WB2010.
- No overload takes the argument types: WB2011.
- An ambiguous match: WB9001.

Array elements convert each subscript to Integer and check the subscript count against the rank (WB2108).

WB3204 has two triggers:
- the same plain variable is passed ByRef twice in one call;
- a global is passed ByRef to a procedure whose body also references that global.

- [ ] **Step 1: Write the failing tests.**

Edit: `internal/wasbas/sema/sema_test.go`

Old:
```go
func TestNoFiles(t *testing.T) {
	r := Check(source.NewFileSet(), nil, DefaultOptions())
	if r.Program == nil || r.Program.Main == nil || r.Index == nil || r.HasErrors() {
		t.Fatalf("empty check: %+v", r)
	}
}
```

New:
```go
func TestNoFiles(t *testing.T) {
	r := Check(source.NewFileSet(), nil, DefaultOptions())
	if r.Program == nil || r.Program.Main == nil || r.Index == nil || r.HasErrors() {
		t.Fatalf("empty check: %+v", r)
	}
}

func TestCalls(t *testing.T) {
	k := checkText(t, "Function Add(a As Integer, Optional b As Integer = 10) As Integer\n"+
		"    Dim r As Integer = a + b\nEnd Function\n"+
		"Sub Inc(ByRef x As Integer, ByRef y As Long)\nEnd Sub\n"+
		"Dim n As Integer = Add(1)\nDim m As Integer = Add(1, 2)\nDim l As Long\n"+
		"Inc n, l\nInc n + 1, 5\n"+
		"Dim s As String = Left$(\"abc\", 2)\nDim v As Double = Sqr(2)\nDim w As Double = Timer\n"+
		"Dim arr(3) As Integer\nDim e As Integer = arr(2)\nDim u As Integer = UBound(arr)\n")
	k.mustClean(t)
	info := k.res.Info
	callAt := func(n ast.Node) *Call {
		t.Helper()
		cl := info.Calls[n]
		if cl == nil {
			t.Fatalf("no call recorded for %T at %v", n, n.Span().Start)
		}
		return cl
	}
	add := callAt(initOf(k.file, 2))
	if add.Kind != CallUser || add.Proc.Name != "Add" || add.Args[1] != nil || add.Defaults[1] == nil || add.Defaults[1].I != 10 || add.Defaults[0] != nil || add.Result != types.TInteger {
		t.Errorf("Add(1) = %+v", add)
	}
	if two := callAt(initOf(k.file, 3)); two.Defaults[1] != nil || two.Args[1] == nil {
		t.Errorf("Add(1, 2) = %+v", two)
	}
	byRef := callAt(k.file.Body[5])
	if len(byRef.ByRefOut) != 2 || !byRef.ByRefOut[0] || !byRef.ByRefOut[1] {
		t.Errorf("Inc n, l ByRefOut = %v", byRef.ByRefOut)
	}
	if n := info.Uses[k.file.Body[5].(*ast.CallStmt).Args[0].(*ast.Ident)]; n == nil || !n.Written || !n.Used {
		t.Errorf("n after ByRef = %+v", n)
	}
	temp := callAt(k.file.Body[6])
	if temp.ByRefOut[0] || temp.ByRefOut[1] || info.Convert[temp.Args[1]] != types.TLong {
		t.Errorf("Inc n + 1, 5 = %+v", temp)
	}
	if left := callAt(initOf(k.file, 7)); left.Kind != CallBuiltin || left.Builtin.Name != "Left" || left.Overload.Target != "rt_str_left" {
		t.Errorf("Left$ = %+v", left)
	}
	sqr := callAt(initOf(k.file, 8))
	if sqr.Overload.Target != "rt_sqr" || info.Convert[sqr.Args[0]] != types.TDouble || sqr.Result != types.TDouble {
		t.Errorf("Sqr(2) = %+v", sqr)
	}
	if timer := callAt(initOf(k.file, 9)); timer.Builtin.Name != "Timer" || len(timer.Args) != 0 {
		t.Errorf("Timer = %+v", timer)
	}
	elem := initOf(k.file, 11).(*ast.CallExpr)
	if ix := info.Indexes[elem]; ix == nil || ix.Array.String() != "Integer()" || len(ix.Subscripts) != 1 || info.Types[elem] != types.TInteger {
		t.Errorf("arr(2) index = %+v", info.Indexes[elem])
	}
	ub := callAt(initOf(k.file, 12))
	if ub.Overload.Target != "ubound" || ub.Args[1] != nil || ub.Defaults[1] == nil || ub.Defaults[1].I != 1 {
		t.Errorf("UBound(arr) = %+v", ub)
	}
}

func TestCallErrors(t *testing.T) {
	cases := []struct{ src, want string }{
		{"Sub S(a As Integer)\nEnd Sub\nS\n", "WB2010@3:1"},
		{"Sub S()\nEnd Sub\nDim x As Integer = S()\n", "WB2005@3:20"},
		{"Sub S()\nEnd Sub\nDim y = S\n", "WB2005@3:9"},
		{"Dim x As Integer\nx 1\n", "WB2004@2:1"},
		{"Dim y = Foo(1)\n", "WB2001@1:9"},
		{"Dim s As String = Left(1, 2)\n", "WB2011@1:19"},
		{"Dim n As Integer\nDim y = n(1)\n", "WB2107@2:9"},
		{"Dim y = CRLF(1)\n", "WB2107@1:9"},
		{"Dim a(2, 2) As Integer\nDim y = a(1)\n", "WB2108@2:9"},
		{"Sub T(ByRef x As Long)\nEnd Sub\nDim i As Integer\nT i\n", "WB2015@4:3"},
		{"Dim l As Long = 5\nDim a(3) As Integer\nDim y = a(l)\n", "WB2105@3:11"},
		{"Dim y = Len()\n", "WB2010@1:9"},
		{"Function F(a As Integer, Optional b As Integer = 1) As Integer\nEnd Function\nDim y = F()\n", "WB2010@3:9"},
		{"Sub V(v() As Double)\nEnd Sub\nDim a(3) As Integer\nV a\n", "WB2101@4:3"},
		{"Function Seven() As Integer\nEnd Function\nDim y As Integer = Seven + Seven()\n", ""},
	}
	for _, c := range cases {
		k := checkText(t, c.src)
		if got := codes(k.all, diag.Error); got != c.want {
			t.Errorf("%q:\n got  %s\n want %s\n%s", c.src, got, c.want, messages(k.all))
		}
	}
}

func TestByRefAliasWarning(t *testing.T) {
	k := checkText(t, "Dim g As Integer\nSub P(ByRef a As Integer, ByRef b As Integer)\n    Dim t As Integer = g\nEnd Sub\nP g, g\n")
	k.mustClean(t)
	if got := codes(k.all, diag.Warning, "WB3204"); got != "WB3204@5:3 WB3204@5:6" {
		t.Errorf("WB3204 = %q\n%s", got, messages(k.all))
	}
}
```

- [ ] **Step 2: Run the tests and confirm they fail.**

```bash
go test ./internal/wasbas/sema/ -run '(?i)(Calls|CallErrors|ByRefAlias)' -count=1
```
Expected: FAIL with `--- FAIL: TestCalls`, `--- FAIL: TestCallErrors` and `--- FAIL: TestByRefAliasWarning`, showing `WB9001` messages such as `no checker for *ast.CallExpr` and `no checker for *ast.CallStmt`.

- [ ] **Step 3: Implement calls.**

File: `internal/wasbas/sema/calls.go`
```go
package sema

import (
	"strconv"
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/builtins"
	"aurago/internal/wasbas/types"
)

func init() {
	exprHandlers = append(exprHandlers, (*checker).callHandler)
	stmtHandlers = append(stmtHandlers, (*checker).callStmtHandler)
	finishers = append(finishers, (*checker).aliasWarnings)
}

// callable reports a procedure or a builtin that is not a constant.
func callable(sym *Symbol) bool {
	if sym == nil {
		return false
	}
	if sym.Kind == SymProc {
		return true
	}
	return sym.Kind == SymBuiltin && sym.Const == nil
}

// callHandler claims call expressions (calls and array elements) and bare
// identifiers that denote a procedure or builtin function (paren-less calls;
// the current function's own name is its result variable instead).
func (c *checker) callHandler(e ast.Expr) (types.Type, bool) {
	switch e := e.(type) {
	case *ast.CallExpr:
		return c.callExpr(e), true
	case *ast.Ident:
		sym := c.resultOf(c.lookupIdent(e))
		if !callable(sym) {
			return nil, false
		}
		c.useSuffix(e)
		c.info.Uses[e] = sym
		return c.call(e, e, sym, nil, true), true
	}
	return nil, false
}

func (c *checker) callStmtHandler(s ast.Stmt) bool {
	cs, ok := s.(*ast.CallStmt)
	if !ok {
		return false
	}
	c.callStmt(cs)
	return true
}

// callStmt checks "Name args" and "Call Name(args)". Functions may be called as
// statements; their result is discarded.
func (c *checker) callStmt(s *ast.CallStmt) {
	id := s.Name
	if id == nil {
		c.exprs(s.Args)
		return
	}
	c.useSuffix(id)
	sym := c.lookupIdent(id)
	if sym == nil {
		c.report("WB2001", id.S, "name", id.Name)
		c.exprs(s.Args)
		return
	}
	c.info.Uses[id] = sym
	if sym.Kind != SymProc && sym.Kind != SymBuiltin {
		c.report("WB2004", id.S, "name", id.Name)
		c.exprs(s.Args)
		return
	}
	c.call(s, id, sym, s.Args, false)
}

func (c *checker) exprs(list []ast.Expr) {
	for _, x := range list {
		if x != nil {
			c.expr(x)
		}
	}
}

// callExpr checks f(args): a call of a procedure or builtin, or an element of
// an array variable, array parameter or fixed array field.
func (c *checker) callExpr(e *ast.CallExpr) types.Type {
	id, isIdent := e.Fun.(*ast.Ident)
	if isIdent {
		sym := c.lookupIdent(id)
		if sym == nil {
			c.useSuffix(id)
			c.report("WB2001", id.S, "name", id.Name)
			c.exprs(e.Args)
			return nil
		}
		if callable(sym) {
			c.useSuffix(id)
			c.info.Uses[id] = sym
			return c.call(e, id, sym, e.Args, true)
		}
	}
	ft := c.expr(e.Fun)
	if ft == nil {
		c.exprs(e.Args)
		return nil
	}
	at, ok := ft.(*types.ArrayType)
	if !ok {
		c.report("WB2107", e.S, "name", exprName(e.Fun))
		c.exprs(e.Args)
		return nil
	}
	return c.index(e, at)
}

func exprName(e ast.Expr) string {
	switch e := e.(type) {
	case *ast.Ident:
		return e.Name
	case *ast.SelectorExpr:
		return e.Sel.Name
	case *ast.CallExpr:
		return exprName(e.Fun)
	}
	return "expression"
}

// index checks an array element access: one Integer subscript per dimension.
func (c *checker) index(e *ast.CallExpr, at *types.ArrayType) types.Type {
	ok := len(e.Args) == at.Rank
	for _, x := range e.Args {
		if x == nil {
			ok = false
			continue
		}
		if t := c.expr(x); t != nil {
			c.coerce(x, t, types.TInteger, ctxConvert)
		}
	}
	if !ok {
		c.report("WB2108", e.S, "name", exprName(e.Fun), "expected", strconv.Itoa(at.Rank), "got", strconv.Itoa(len(e.Args)))
		return nil
	}
	c.info.Indexes[e] = &IndexInfo{Array: at, Subscripts: e.Args}
	return at.Elem
}

// call binds a call of sym at node (a CallExpr, CallStmt or Ident). inExpr
// requires a value: calling a Sub there is WB2005.
func (c *checker) call(node ast.Node, name *ast.Ident, sym *Symbol, args []ast.Expr, inExpr bool) types.Type {
	var res *Call
	switch {
	case sym.Kind == SymProc:
		res = c.userCall(name, sym.Proc, args)
	case sym.Kind == SymBuiltin && (sym.Builtin.Kind == builtins.FuncKind || sym.Builtin.Kind == builtins.SubKind):
		res = c.builtinCall(name, sym.Builtin, args)
	default:
		c.report("WB2004", name.S, "name", name.Name)
		c.exprs(args)
		return nil
	}
	if res == nil {
		return nil
	}
	c.info.Calls[node] = res
	if inExpr && res.Result.Kind() == types.Void {
		c.report("WB2005", name.S, "name", name.Name)
		return nil
	}
	return res.Result
}

func countArgs(args []ast.Expr) int {
	n := 0
	for _, x := range args {
		if x != nil {
			n++
		}
	}
	return n
}

func arityText(min, max int) string {
	if min == max {
		return strconv.Itoa(max)
	}
	return strconv.Itoa(min) + " to " + strconv.Itoa(max)
}

// userCall binds the arguments of a user procedure call; nil after an error.
func (c *checker) userCall(name *ast.Ident, p *Proc, args []ast.Expr) *Call {
	params := p.Sig.Params
	n := len(params)
	res := &Call{Kind: CallUser, Proc: p, Result: p.Sig.Result}
	res.Args = make([]ast.Expr, n)
	res.Defaults = make([]*types.ConstValue, n)
	res.ByRefOut = make([]bool, n)
	arityOK := len(args) <= n
	required := 0
	for i, prm := range params {
		if !prm.Optional {
			required++
			if i >= len(args) || args[i] == nil {
				arityOK = false
			}
		}
	}
	if !arityOK {
		c.report("WB2010", name.S, "name", name.Name, "expected", arityText(required, n), "got", strconv.Itoa(countArgs(args)))
	}
	ok := arityOK
	var seen []*Symbol
	for i, x := range args {
		if x == nil {
			continue
		}
		if i >= n || !arityOK {
			c.expr(x)
			continue
		}
		res.Args[i] = x
		if !c.bindArg(res, i, params[i], x, p, &seen) {
			ok = false
		}
	}
	if !ok {
		return nil
	}
	for i, prm := range params {
		if res.Args[i] == nil {
			res.Defaults[i] = prm.Default
		}
	}
	return res
}

// bindArg checks one argument against its parameter (P0-9, P0-10, D4).
func (c *checker) bindArg(res *Call, i int, prm *types.Param, x ast.Expr, p *Proc, seen *[]*Symbol) bool {
	t := c.expr(x)
	if t == nil || bad(prm.Type) {
		return false
	}
	if prm.Array {
		if !types.Identical(t, prm.Type) {
			c.report("WB2101", x.Span(), "from", t.String(), "to", prm.Type.String())
			return false
		}
		if root := c.lvalueRoot(x); root != nil {
			root.Written = true
		}
		return true
	}
	if prm.ByRef {
		if root := c.lvalueRoot(x); root != nil {
			if !types.Identical(t, prm.Type) {
				c.report("WB2015", x.Span(), "param", prm.Name, "to", prm.Type.String(), "from", t.String())
				return false
			}
			root.Written = true
			if prm.Type.Kind() != types.Struct {
				res.ByRefOut[i] = true
				c.noteByRef(root, x, p, seen)
			}
			return true
		}
	}
	return c.coerce(x, t, prm.Type, ctxConvert)
}

// lvalueRoot returns the variable at the root of an lvalue (a variable,
// parameter or result variable, an array element or a field of one), or nil if
// the checked expression e is not an lvalue. Parentheses make a value.
func (c *checker) lvalueRoot(e ast.Expr) *Symbol {
	switch e := e.(type) {
	case *ast.Ident:
		sym := c.info.Uses[e]
		if sym != nil && (sym.Kind == SymVar || sym.Kind == SymParam || sym.Kind == SymResult) {
			return sym
		}
	case *ast.SelectorExpr:
		if c.info.Fields[e] != nil {
			return c.lvalueRoot(e.X)
		}
	case *ast.CallExpr:
		if c.info.Indexes[e] != nil {
			return c.lvalueRoot(e.Fun)
		}
	}
	return nil
}

// noteByRef records WB3204 candidates. A plain variable passed ByRef twice in
// one call warns at once. A global is kept for the finisher, which checks
// whether the callee references it.
func (c *checker) noteByRef(root *Symbol, x ast.Expr, p *Proc, seen *[]*Symbol) {
	if _, plain := x.(*ast.Ident); plain {
		for _, s := range *seen {
			if s == root {
				c.report("WB3204", x.Span(), "name", root.Name, "proc", p.Name)
			}
		}
		*seen = append(*seen, root)
	}
	if root.Storage == StorageGlobal {
		c.byRefArgs = append(c.byRefArgs, byRefArg{sym: root, proc: p, span: x.Span()})
	}
}

func (c *checker) aliasWarnings() {
	for _, a := range c.byRefArgs {
		if c.globalUses[a.proc][a.sym] {
			c.report("WB3204", a.span, "name", a.sym.Name, "proc", a.proc.Name)
		}
	}
}

type overloadStatus uint8

const (
	overloadOK overloadStatus = iota
	overloadArity
	overloadNone
	overloadAmbiguous
)

// builtinCall resolves a builtin overload and converts the arguments to it.
func (c *checker) builtinCall(name *ast.Ident, b *builtins.Builtin, args []ast.Expr) *Call {
	argTypes := make([]types.Type, len(args))
	ok := true
	for i, x := range args {
		if x == nil {
			continue
		}
		if argTypes[i] = c.expr(x); argTypes[i] == nil {
			ok = false
		}
	}
	if !ok {
		return nil
	}
	o, status := resolveOverload(b, args, argTypes)
	switch status {
	case overloadArity:
		c.report("WB2010", name.S, "name", name.Name, "expected", builtinArity(b), "got", strconv.Itoa(countArgs(args)))
		return nil
	case overloadNone:
		c.report("WB2011", name.S, "name", name.Name, "args", typeList(args, argTypes))
		return nil
	case overloadAmbiguous:
		c.internal(name.S, "ambiguous overload of "+b.Name)
		return nil
	}
	res := &Call{Kind: CallBuiltin, Builtin: b, Overload: o, Result: o.Result}
	res.Args = make([]ast.Expr, len(o.Params))
	res.Defaults = make([]*types.ConstValue, len(o.Params))
	for i, prm := range o.Params {
		var x ast.Expr
		if i < len(args) {
			x = args[i]
		}
		if x == nil {
			res.Defaults[i] = prm.Default
			continue
		}
		res.Args[i] = x
		if !prm.AnyArray {
			c.coerce(x, argTypes[i], prm.Type, ctxConvert)
		}
	}
	return res
}

// resolveOverload applies P0-40: a unique exact match, else the most specific
// candidate applicable by widening.
func resolveOverload(b *builtins.Builtin, args []ast.Expr, ts []types.Type) (*builtins.Overload, overloadStatus) {
	var exact, fits []*builtins.Overload
	arity := false
	for i := range b.Overloads {
		o := &b.Overloads[i]
		if !arityFits(o.Params, args) {
			continue
		}
		arity = true
		isExact, widens := matchOverload(o, args, ts)
		if isExact {
			exact = append(exact, o)
		}
		if widens {
			fits = append(fits, o)
		}
	}
	switch {
	case !arity:
		return nil, overloadArity
	case len(exact) == 1:
		return exact[0], overloadOK
	case len(exact) > 1:
		return nil, overloadAmbiguous
	case len(fits) == 0:
		return nil, overloadNone
	}
	if best := mostSpecific(fits, args); best != nil {
		return best, overloadOK
	}
	return nil, overloadAmbiguous
}

func arityFits(params []builtins.Param, args []ast.Expr) bool {
	if len(args) > len(params) {
		return false
	}
	for i, p := range params {
		given := i < len(args) && args[i] != nil
		if !given && !p.Optional {
			return false
		}
	}
	return true
}

func matchOverload(o *builtins.Overload, args []ast.Expr, ts []types.Type) (exact, widens bool) {
	exact, widens = true, true
	for i, x := range args {
		if x == nil {
			continue
		}
		p := o.Params[i]
		if p.AnyArray {
			if _, isArray := ts[i].(*types.ArrayType); !isArray {
				return false, false
			}
			continue
		}
		if !types.Identical(ts[i], p.Type) {
			exact = false
		}
		if !types.Widens(ts[i], p.Type) {
			widens = false
		}
	}
	return exact, widens
}

// mostSpecific returns the candidate whose given parameter types all widen to
// those of every other candidate, or nil if there is no unique one.
func mostSpecific(fits []*builtins.Overload, args []ast.Expr) *builtins.Overload {
	var best *builtins.Overload
	for _, a := range fits {
		isBest := true
		for _, b := range fits {
			if a != b && !moreSpecific(a, b, args) {
				isBest = false
				break
			}
		}
		if isBest {
			if best != nil {
				return nil
			}
			best = a
		}
	}
	return best
}

func moreSpecific(a, b *builtins.Overload, args []ast.Expr) bool {
	for i, x := range args {
		if x == nil || a.Params[i].AnyArray {
			continue
		}
		if !types.Widens(a.Params[i].Type, b.Params[i].Type) {
			return false
		}
	}
	return true
}

func builtinArity(b *builtins.Builtin) string {
	min, max := -1, 0
	for _, o := range b.Overloads {
		required := 0
		for _, p := range o.Params {
			if !p.Optional {
				required++
			}
		}
		if min < 0 || required < min {
			min = required
		}
		if len(o.Params) > max {
			max = len(o.Params)
		}
	}
	return arityText(min, max)
}

func typeList(args []ast.Expr, ts []types.Type) string {
	parts := make([]string, len(args))
	for i, x := range args {
		if x != nil && ts[i] != nil {
			parts[i] = ts[i].String()
		}
	}
	return strings.Join(parts, ", ")
}
```

- [ ] **Step 4: Run the tests and confirm they pass.**

```bash
go test ./internal/wasbas/sema/ -count=1
```
Expected: `ok  	aurago/internal/wasbas/sema`. The A10 tests keep passing.

- [ ] **Step 5: Check formatting and vet.**

```bash
gofmt -l internal/wasbas/sema
go vet ./internal/wasbas/sema/
```
Expected: no output.

- [ ] **Step 6: Commit.**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): sema calls, overloads, ByRef and array elements" -- internal/wasbas/sema/calls.go internal/wasbas/sema/sema_test.go
```

### Task A12: sema statements and flow warnings

**Files:**
- Create: `internal/wasbas/sema/stmts.go`
- Create: `internal/wasbas/sema/flow.go`
- Modify: `internal/wasbas/sema/sema_test.go` (the Edit appends tests after `TestByRefAliasWarning`)

After this task every statement type has a handler, so WB9001 "no checker for …" can only come from a parser bug.

`stmts.go` registers one statement handler, `execStmt`, for every executable statement except calls (calls.go) and declarations (decls.go). Its rules:

- **Assignment, Input, Line Input and Read targets** go through `target`:
  - A bare name must resolve to a variable, parameter or result variable. Anything else is WB2003. A whole array is WB4001 "Array assignment".
  - An array element or field must be an lvalue (`lvalueRoot`). A value expression is WB2014, whose `what` is "Assignment", "Input", "Line Input" or "Read".
  - The root variable is marked Written.
- **`=`** converts the value with the assignment rules (`coerce`, ctxAssign).
- **Compound assignments** read the target, so its root is also marked Used:
  - The operation types the operands with `binaryTypes(op, target, value)`, as `t = t op v` would. A failure is WB2102.
  - The value gets `Convert` to the operation type.
  - The result converts back to the target type with `convertResult` (WB2105 or WB3101).
  - Diagnostics of compound assignments point at the value.
- **Print** accepts numbers, Booleans and strings. Any other item is WB2101 (to String).
- **Input and Read** targets must be numeric or String (otherwise WB2101 from String). The **Line Input** target must be a String (otherwise WB2104).
- **Conditions** (If, ElseIf, Do, While) must be Boolean or numeric (WB2106).
- **Nested statement lists** open a block scope that spans their statements (P0-7):
  - This covers Then, each ElseIf, Else, each Case, and the For, Do and While bodies.
  - A Dim inside a block is local, and shadowing an outer local is WB2002.
- **Select Case:** every Case item must compare with the subject:
  - The comparison is `=` for a value, `>=`/`<=` for the bounds of a range, and the given operator for `Is`. A failure is WB2102 at the item.
  - An item converts to the comparison type when that differs. The subject is never converted; lowering promotes it.
- **For:**
  - The loop variable must be a numeric scalar variable (WB2115). It is marked Written and Used, and recorded in `Uses` for both the For and the matching Next identifier.
  - Start, End and Step convert to its type (ctxConvert).
- **Return value:** converts to the function result type (ctxConvert) and marks the result variable Written.
- **GoTo** targets a label of the current procedure. **Restore** targets one of the current procedure or else of the main program. A missing label is WB2007. The target goes into `Info.Labels`, and `Uses` maps the label identifier to its SymLabel.
- **End code:** converts to Integer.

`flow.go` registers a finisher with three warnings:
- **WB3002, unreachable code:**
  - After GoTo, Exit, Continue, Return or End, the following statements of the same list are unreachable until the next label.
  - Each such run warns once, at its first executable statement. Procedure, TYPE, Const, Static, Option and DATA statements are skipped.
  - Nested lists are walked on their own.
- **WB3003, missing result:** a Function whose result variable is never Written and whose body does not end with End or GoTo. It warns at the function name.
- **WB3001, unused variable:** a declared variable (valid Decl) that is neither Used nor Written. Implicit variables have no Decl and never warn.

- [ ] **Step 1: Write the failing tests.**

Edit: `internal/wasbas/sema/sema_test.go`

Old:
```go
func TestByRefAliasWarning(t *testing.T) {
	k := checkText(t, "Dim g As Integer\nSub P(ByRef a As Integer, ByRef b As Integer)\n    Dim t As Integer = g\nEnd Sub\nP g, g\n")
	k.mustClean(t)
	if got := codes(k.all, diag.Warning, "WB3204"); got != "WB3204@5:3 WB3204@5:6" {
		t.Errorf("WB3204 = %q\n%s", got, messages(k.all))
	}
}
```

New:
```go
func TestByRefAliasWarning(t *testing.T) {
	k := checkText(t, "Dim g As Integer\nSub P(ByRef a As Integer, ByRef b As Integer)\n    Dim t As Integer = g\nEnd Sub\nP g, g\n")
	k.mustClean(t)
	if got := codes(k.all, diag.Warning, "WB3204"); got != "WB3204@5:3 WB3204@5:6" {
		t.Errorf("WB3204 = %q\n%s", got, messages(k.all))
	}
}

func TestStatementErrors(t *testing.T) {
	k := checkText(t, "Const K = 1\nDim n As Integer\nDim s As String\nDim a(3) As Integer\n"+
		"K = 2\na = 1\nInput s, a\nLine Input n\nIf s Then n = 1\nFor s = 1 To 3\nNext\n"+
		"GoTo Nowhere\nLen(s) = 1\nn += \"x\"\nSelect Case n\nCase \"a\"\nEnd Select\nPrint a\n"+
		"If n > 0 Then\n    Dim inner As Integer = n\n    If n > 1 Then\n        Dim inner As Long\n    End If\nEnd If\n")
	want := "WB2003@5:1 WB4001@6:1 WB4001@7:10 WB2104@8:12 WB2106@9:4 WB2115@10:5 WB2007@12:6 " +
		"WB2014@13:1 WB2102@14:6 WB2102@16:6 WB2101@18:7 WB2002@22:13"
	if got := codes(k.all, diag.Error); got != want {
		t.Errorf("errors:\n got  %s\n want %s\n%s", got, want, messages(k.all))
	}
	all := messages(k.all)
	for _, text := range []string{"Assignment needs a variable, array element or field", "'Array assignment' is not supported"} {
		if !strings.Contains(all, text) {
			t.Errorf("missing message %q in\n%s", text, all)
		}
	}
}

func TestStatementInfo(t *testing.T) {
	k := checkText(t, "Dim total As Long\nDim d As Double = 1\nDim i As Integer\nDim words As String\n"+
		"For i = 1 To 10 Step 2\n    total += i\nNext i\n"+
		"d /= 4\nwords &= 1\n"+
		"Select Case d\nCase 1 To 3, Is > 2.5\n    total = 0\nEnd Select\n"+
		"If total > 0 Then\n    Dim tmp As Integer = 1\n    total = tmp\nElse\n    Dim tmp As String = \"x\"\n    words = tmp\nEnd If\n"+
		"GoTo Done\nDone:\nRestore Done\n"+
		"Function Twice(x As Integer) As Integer\n    Twice = x * 2\nEnd Function\n")
	k.mustClean(t)
	info, body := k.res.Info, k.file.Body
	loop := body[4].(*ast.ForStmt)
	iSym := info.Uses[loop.Var]
	if iSym == nil || iSym.Name != "i" || info.Uses[loop.NextVar] != iSym || !iSym.Written || !iSym.Used {
		t.Fatalf("For variable = %+v, Next variable = %+v", iSym, info.Uses[loop.NextVar])
	}
	add := loop.Body[0].(*ast.AssignStmt)
	if got := typeName(info.Convert[add.Value]); got != "Long" {
		t.Errorf("total += i converts i to %s, want Long", got)
	}
	if got := typeName(info.Convert[body[5].(*ast.AssignStmt).Value]); got != "Double" {
		t.Errorf("d /= 4 converts 4 to %s, want Double", got)
	}
	if to, ok := info.Convert[body[6].(*ast.AssignStmt).Value]; ok {
		t.Errorf("words &= 1 converts its operand to %s", typeName(to))
	}
	items := body[7].(*ast.SelectStmt).Cases[0].Items
	if typeName(info.Convert[items[0].X]) != "Double" || typeName(info.Convert[items[0].Y]) != "Double" {
		t.Errorf("Case 1 To 3 bounds convert to %s and %s", typeName(info.Convert[items[0].X]), typeName(info.Convert[items[0].Y]))
	}
	if to, ok := info.Convert[items[1].X]; ok {
		t.Errorf("Is > 2.5 converts to %s", typeName(to))
	}
	if got := symbolNames(k.res.Program.Main.Locals); got != "tmp Integer, tmp String" {
		t.Errorf("Main locals = %s", got)
	}
	if got := symbolNames(k.res.Program.Globals); got != "total Long, d Double, i Integer, words String" {
		t.Errorf("Globals = %s", got)
	}
	label := body[10].(*ast.LabelStmt)
	goTo, restore := body[9].(*ast.GoToStmt), body[11].(*ast.RestoreStmt)
	if info.Labels[goTo.Label] != label || info.Labels[restore.Label] != label {
		t.Errorf("label targets = %v, %v", info.Labels[goTo.Label], info.Labels[restore.Label])
	}
	if sym := info.Uses[goTo.Label]; sym == nil || sym.Kind != SymLabel || sym.Label != label {
		t.Errorf("GoTo label symbol = %+v", sym)
	}
	set := body[12].(*ast.ProcDecl).Body[0].(*ast.AssignStmt).Target.(*ast.Ident)
	p := k.res.Program.Procs[0]
	if info.Results[set] != p || info.Uses[set] != p.Result || !p.Result.Written {
		t.Errorf("Twice = x * 2: Results %v, Uses %+v", info.Results[set], info.Uses[set])
	}
}

func TestFlowWarnings(t *testing.T) {
	k := checkText(t, "Dim unused As Integer\nDim kept As Integer\nkept = 1\n"+
		"Sub S()\n    Print \"a\"\n    Exit Sub\n    Print \"b\"\n    Print \"c\"\nagain:\n    Print \"d\"\nEnd Sub\n"+
		"Function NoValue() As Integer\n    Print \"x\"\nEnd Function\n"+
		"Function Stops() As Integer\n    End\nEnd Function\n"+
		"Function Fine() As Integer\n    Return 1\nEnd Function\n"+
		"End\nPrint \"after\"\nData 1, 2\n")
	k.mustClean(t)
	want := "WB3001@1:5 WB3002@7:5 WB3003@12:10 WB3002@22:1"
	if got := codes(k.all, diag.Warning, "WB3001", "WB3002", "WB3003"); got != want {
		t.Errorf("warnings:\n got  %s\n want %s\n%s", got, want, messages(k.all))
	}
}
```

- [ ] **Step 2: Run the tests and confirm they fail.**

```bash
go test ./internal/wasbas/sema/ -run '(?i)(StatementErrors|StatementInfo|FlowWarnings)' -count=1
```
Expected: FAIL with `--- FAIL: TestStatementErrors`, `--- FAIL: TestStatementInfo` and `--- FAIL: TestFlowWarnings`, showing `WB9001` messages such as `no checker for *ast.AssignStmt` and `no checker for *ast.PrintStmt`.

- [ ] **Step 3: Implement the statements.**

File: `internal/wasbas/sema/stmts.go`
```go
package sema

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/source"
	"aurago/internal/wasbas/types"
)

func init() { stmtHandlers = append(stmtHandlers, (*checker).execStmt) }

// execStmt checks the executable statements; calls are in calls.go and
// declarations in decls.go. Exit, Continue and Stop need no checking: the
// parser verified their context.
func (c *checker) execStmt(s ast.Stmt) bool {
	switch s := s.(type) {
	case *ast.AssignStmt:
		c.assign(s)
	case *ast.PrintStmt:
		c.printStmt(s)
	case *ast.InputStmt:
		if s.Prompt != nil {
			c.expr(s.Prompt)
		}
		for _, x := range s.Targets {
			c.fieldTarget(x, "Input")
		}
	case *ast.LineInputStmt:
		c.lineInput(s)
	case *ast.ReadStmt:
		for _, x := range s.Targets {
			c.fieldTarget(x, "Read")
		}
	case *ast.IfStmt:
		c.ifStmt(s)
	case *ast.SelectStmt:
		c.selectStmt(s)
	case *ast.ForStmt:
		c.forStmt(s)
	case *ast.DoStmt:
		if s.Test != ast.DoNone {
			c.cond(s.Cond)
		}
		c.block(s.Body, s.S)
	case *ast.WhileStmt:
		c.cond(s.Cond)
		c.block(s.Body, s.S)
	case *ast.ReturnStmt:
		c.returnStmt(s)
	case *ast.GoToStmt:
		if s.Label != nil {
			c.labelRef(s.Label, c.proc)
		}
	case *ast.RestoreStmt:
		if s.Label != nil {
			c.labelRef(s.Label, c.proc, c.prog.Main)
		}
	case *ast.EndStmt:
		if t := c.expr(s.Code); t != nil {
			c.coerce(s.Code, t, types.TInteger, ctxConvert)
		}
	case *ast.ExitStmt, *ast.ContinueStmt, *ast.StopStmt:
	default:
		return false
	}
	return true
}

// block checks a nested statement list in a scope of its own (P0-7). The scope
// spans the statements, or fallback when the list is empty.
func (c *checker) block(body []ast.Stmt, fallback source.Span) {
	span := fallback
	if n := len(body); n > 0 && body[0] != nil && body[n-1] != nil {
		span = source.Span{Start: body[0].Span().Start, End: body[n-1].Span().End}
	}
	c.openScope(span)
	c.stmts(body)
	c.closeScope()
}

// assign checks "target = value" and the compound forms. A compound assignment
// reads the target, applies the operator with the P0-16 typing of
// "target op value" and converts the result back to the target type; its
// diagnostics point at the value.
func (c *checker) assign(s *ast.AssignStmt) {
	tt, root := c.target(s.Target, "Assignment")
	vt := c.expr(s.Value)
	if tt == nil || vt == nil {
		return
	}
	if s.Op == ast.Assign {
		c.coerce(s.Value, vt, tt, ctxAssign)
		return
	}
	c.use(root)
	op := s.Op.Binary()
	opType, result, ok := binaryTypes(op, tt, vt)
	if !ok {
		c.report("WB2102", s.Value.Span(), "op", op.Symbol(), "left", tt.String(), "right", vt.String())
		return
	}
	if opType != nil {
		c.convertOperand(s.Value, vt, opType)
	}
	c.convertResult(s.Value.Span(), result, tt)
}

// target checks an assignment, Input, Line Input or Read target and marks its
// root variable Written. It returns the target type and the root variable, or
// nil after an error: WB2003 for a name that is not a variable, WB4001 for a
// whole array, WB2014 for an expression that is not an lvalue.
func (c *checker) target(e ast.Expr, what string) (types.Type, *Symbol) {
	switch x := e.(type) {
	case *ast.Ident:
		return c.targetName(x)
	case *ast.SelectorExpr, *ast.CallExpr:
		t := c.expr(e)
		if t == nil {
			return nil, nil
		}
		if root := c.lvalueRoot(e); root != nil {
			root.Written = true
			return t, root
		}
	default:
		if c.expr(e) == nil {
			return nil, nil
		}
	}
	c.report("WB2014", e.Span(), "what", what)
	return nil, nil
}

// targetName checks a bare name as a target: a variable, parameter or result
// variable (P0-18), but not a whole array.
func (c *checker) targetName(id *ast.Ident) (types.Type, *Symbol) {
	sym := c.resolve(id)
	if sym == nil {
		return nil, nil
	}
	if sym.Kind != SymVar && sym.Kind != SymParam && sym.Kind != SymResult {
		c.report("WB2003", id.S, "name", id.Name)
		return nil, nil
	}
	sym.Written = true
	if sym.Type == nil {
		return nil, nil
	}
	if _, isArray := sym.Type.(*types.ArrayType); isArray {
		c.report("WB4001", id.S, "feature", "Array assignment")
		return nil, nil
	}
	c.record(id, sym.Type)
	return sym.Type, sym
}

// printStmt checks the Print items: numbers, Booleans and strings print; any
// other type is WB2101 (to String).
func (c *checker) printStmt(s *ast.PrintStmt) {
	for _, it := range s.Items {
		if it == nil || it.Value == nil {
			continue
		}
		if t := c.expr(it.Value); t != nil && !concatable(t) {
			c.report("WB2101", it.Value.Span(), "from", t.String(), "to", "String")
		}
	}
}

// fieldTarget checks an Input or Read target: a numeric or String variable,
// array element or field (any other type is WB2101 from String).
func (c *checker) fieldTarget(x ast.Expr, what string) {
	t, _ := c.target(x, what)
	if t != nil && !types.IsNumeric(t) && t.Kind() != types.String {
		c.report("WB2101", x.Span(), "from", "String", "to", t.String())
	}
}

// lineInput checks Line Input; the target must be a String (WB2104).
func (c *checker) lineInput(s *ast.LineInputStmt) {
	if s.Prompt != nil {
		c.expr(s.Prompt)
	}
	t, _ := c.target(s.Target, "Line Input")
	if t != nil && t.Kind() != types.String {
		c.report("WB2104", s.Target.Span(), "from", "String", "to", t.String())
	}
}

// cond checks a condition: Boolean or any numeric type (P0-16), else WB2106.
func (c *checker) cond(e ast.Expr) {
	t := c.expr(e)
	if t != nil && !types.IsNumeric(t) && t.Kind() != types.Boolean {
		c.report("WB2106", e.Span(), "type", t.String())
	}
}

func (c *checker) ifStmt(s *ast.IfStmt) {
	c.cond(s.Cond)
	c.block(s.Then, s.S)
	for _, cl := range s.ElseIfs {
		if cl != nil {
			c.cond(cl.Cond)
			c.block(cl.Body, cl.S)
		}
	}
	c.block(s.Else, s.S)
}

func (c *checker) selectStmt(s *ast.SelectStmt) {
	st := c.expr(s.Subject)
	for _, cl := range s.Cases {
		if cl == nil {
			continue
		}
		for _, it := range cl.Items {
			if it != nil {
				c.caseItem(it, st)
			}
		}
		c.block(cl.Body, cl.S)
	}
}

// caseItem checks one Case item against the subject type st (nil after an
// error): "=" for a value, ">=" and "<=" for the bounds of a range, the given
// operator for Is.
func (c *checker) caseItem(it *ast.CaseItem, st types.Type) {
	switch it.Kind {
	case ast.CaseRange:
		c.caseValue(it.X, ast.BinGe, st)
		c.caseValue(it.Y, ast.BinLe, st)
	case ast.CaseIs:
		c.caseValue(it.X, it.Op, st)
	default:
		c.caseValue(it.X, ast.BinEq, st)
	}
}

// caseValue checks that "subject op x" is defined (WB2102 at x) and converts x
// to the comparison type; the subject itself is never converted.
func (c *checker) caseValue(x ast.Expr, op ast.BinaryOp, st types.Type) {
	xt := c.expr(x)
	if xt == nil || st == nil {
		return
	}
	opType, _, ok := binaryTypes(op, st, xt)
	if !ok {
		c.report("WB2102", x.Span(), "op", op.Symbol(), "left", st.String(), "right", xt.String())
		return
	}
	c.convertOperand(x, xt, opType)
}

func (c *checker) forStmt(s *ast.ForStmt) {
	var vt types.Type
	if s.Var != nil {
		vt = c.forVar(s)
	}
	for _, x := range []ast.Expr{s.Start, s.End, s.Step} {
		if x == nil {
			continue
		}
		if t := c.expr(x); t != nil && vt != nil {
			c.coerce(x, t, vt, ctxConvert)
		}
	}
	c.block(s.Body, s.S)
}

// forVar resolves the loop variable, which must be a numeric scalar variable
// (WB2115), and records it for the matching Next identifier as well (a
// mismatch was reported by the parser as WB1015).
func (c *checker) forVar(s *ast.ForStmt) types.Type {
	sym := c.resolve(s.Var)
	if sym == nil {
		return nil
	}
	isVar := sym.Kind == SymVar || sym.Kind == SymParam || sym.Kind == SymResult
	if !isVar || !types.IsNumeric(sym.Type) {
		c.report("WB2115", s.Var.S)
		return nil
	}
	sym.Written = true
	c.use(sym)
	c.record(s.Var, sym.Type)
	if n := s.NextVar; n != nil && fold(n.Name) == fold(s.Var.Name) {
		c.info.Uses[n] = sym
		if sym.Kind == SymResult {
			c.info.Results[n] = sym.Proc
		}
	}
	return sym.Type
}

// returnStmt converts a Function's return value to the result type and marks
// the result variable Written. A value in a Sub or at the top level was
// reported by the parser (WB1022, WB1024); it is still checked.
func (c *checker) returnStmt(s *ast.ReturnStmt) {
	if s.Value == nil {
		return
	}
	t := c.expr(s.Value)
	res := c.proc.Result
	if res == nil {
		return
	}
	res.Written = true
	if t != nil && res.Type != nil {
		c.coerce(s.Value, t, res.Type, ctxConvert)
	}
}

// labelRef resolves a GoTo or Restore label among the labels of procs, in
// order (WB2007 when none has it), and records the target and label symbol.
func (c *checker) labelRef(id *ast.Ident, procs ...*Proc) {
	for _, p := range procs {
		if l := p.Labels[fold(id.Name)]; l != nil {
			c.info.Labels[id] = l
			c.info.Uses[id] = c.labelSyms[l]
			return
		}
	}
	c.report("WB2007", id.S, "name", id.Name)
}
```

- [ ] **Step 4: Run the statement tests and confirm they pass.**

```bash
go test ./internal/wasbas/sema/ -run '(?i)(StatementErrors|StatementInfo)' -count=1
```
Expected: `ok  	aurago/internal/wasbas/sema`. `TestFlowWarnings` still fails, because nothing reports flow warnings yet.

- [ ] **Step 5: Implement the flow warnings.**

File: `internal/wasbas/sema/flow.go`
```go
package sema

import "aurago/internal/wasbas/ast"

func init() { finishers = append(finishers, (*checker).flowWarnings) }

// flowWarnings reports unreachable statements (WB3002), functions that never
// set their result (WB3003) and variables that are never used (WB3001).
func (c *checker) flowWarnings() {
	c.unreachable(c.prog.Main.Body)
	for _, p := range c.prog.Procs {
		c.unreachable(p.Body)
		r := p.Result
		if r != nil && r.Type != nil && !r.Written && !endsWithJump(p.Body) {
			c.report("WB3003", p.Decl.Name.S, "name", p.Name)
		}
	}
	for _, sym := range c.prog.Symbols {
		if sym.Kind == SymVar && sym.Decl.IsValid() && !sym.Used && !sym.Written {
			c.report("WB3001", sym.Decl, "name", sym.Name)
		}
	}
}

// unreachable walks one statement list. After GoTo, Exit, Continue, Return or
// End the following statements are unreachable until the next label; each
// such run warns once, at its first executable statement. Nested lists are
// walked on their own.
func (c *checker) unreachable(list []ast.Stmt) {
	reachable, warned := true, false
	for _, s := range list {
		if s == nil {
			continue
		}
		if _, isLabel := s.(*ast.LabelStmt); isLabel {
			reachable, warned = true, false
			continue
		}
		if !reachable && !warned && executable(s) {
			c.report("WB3002", s.Span())
			warned = true
		}
		for _, body := range bodies(s) {
			c.unreachable(body)
		}
		if jumps(s) {
			reachable = false
		}
	}
}

// executable reports statements that run code; procedure, TYPE, Const and
// Static declarations, Option and DATA do not.
func executable(s ast.Stmt) bool {
	switch s := s.(type) {
	case *ast.ProcDecl, *ast.TypeDecl, *ast.ConstStmt, *ast.OptionStmt, *ast.DataStmt, *ast.BadStmt:
		return false
	case *ast.DimStmt:
		return !s.Static
	}
	return true
}

// jumps reports statements after which the next statement does not run.
func jumps(s ast.Stmt) bool {
	switch s.(type) {
	case *ast.GoToStmt, *ast.ExitStmt, *ast.ContinueStmt, *ast.ReturnStmt, *ast.EndStmt:
		return true
	}
	return false
}

// bodies returns the nested statement lists of s.
func bodies(s ast.Stmt) [][]ast.Stmt {
	switch s := s.(type) {
	case *ast.IfStmt:
		out := [][]ast.Stmt{s.Then}
		for _, cl := range s.ElseIfs {
			if cl != nil {
				out = append(out, cl.Body)
			}
		}
		return append(out, s.Else)
	case *ast.SelectStmt:
		var out [][]ast.Stmt
		for _, cl := range s.Cases {
			if cl != nil {
				out = append(out, cl.Body)
			}
		}
		return out
	case *ast.ForStmt:
		return [][]ast.Stmt{s.Body}
	case *ast.DoStmt:
		return [][]ast.Stmt{s.Body}
	case *ast.WhileStmt:
		return [][]ast.Stmt{s.Body}
	}
	return nil
}

// endsWithJump reports a body whose last statement is End or GoTo, so that
// falling off the end without a result cannot happen there.
func endsWithJump(body []ast.Stmt) bool {
	for i := len(body) - 1; i >= 0; i-- {
		if body[i] == nil {
			continue
		}
		switch body[i].(type) {
		case *ast.EndStmt, *ast.GoToStmt:
			return true
		}
		return false
	}
	return false
}
```

- [ ] **Step 6: Run the tests and confirm they pass.**

```bash
go test ./internal/wasbas/sema/ -count=1
```
Expected: `ok  	aurago/internal/wasbas/sema`. The A10 and A11 tests keep passing; they compare warnings only through explicit code filters.

- [ ] **Step 7: Check formatting and vet.**

```bash
gofmt -l internal/wasbas/sema
go vet ./internal/wasbas/sema/
```
Expected: no output.

- [ ] **Step 8: Commit.**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): sema statements and flow warnings" -- internal/wasbas/sema/stmts.go internal/wasbas/sema/flow.go internal/wasbas/sema/sema_test.go
```

### Task A13: project, CheckProject and CheckSource

**Files:**
- Create: `internal/wasbas/project/project.go`
- Create: `internal/wasbas/project/manifest.go`
- Create: `internal/wasbas/project/project_test.go`
- Modify: `internal/wasbas/sema/sema.go` (two Edits: the import block, and new functions inserted before `Check`; the `requireConst` patch from A10 stays untouched)
- Modify: `internal/wasbas/sema/sema_test.go` (two Edits: the import block, and tests appended after `TestFlowWarnings`)

**`project`** is pure data plus file loading. It imports only the standard library.
- `FromFiles` keeps the `.bas` files (extension case-insensitive) and the root `wasbas.json`. It normalizes paths to forward slashes without `./`, and sorts `Files` by Path.
- Invalid manifest JSON, including a type error, leaves `Manifest` zero but keeps `ManifestText`.
- `Entry` follows Part 0: the manifest entry (cleaned), else `src/main.bas`, else `main.bas`, else the only `.bas` file, else `""`.
- `Load` reads one file (giving `Single(filepath.Base(path), text)`) or walks a directory.

**`sema.CheckProject`** works in this order:
1. **Limits.** It counts the `.bas` files and their bytes: more than 200 files is WB5005, more than 2 MiB is WB5003. Both have no location, and either error stops before parsing.
2. **Manifest.** When `ManifestText` is non-empty:
   - Invalid JSON is WB6002, and so is an unknown dialect.
   - Unknown fields are WB6003 warnings, named `field` or `options.field`, sorted. They are matched case-insensitively, like encoding/json.
   - The `qb` dialect is WB4001 "QB dialect".
   - Manifest problems do not stop the check.
3. **Entry.**
   - A missing entry is WB6004. Its path is "main.bas" when nothing could be resolved.
   - Only the entry is added to the FileSet, so its file ID is 0, as `lower` expects.
   - A line longer than 10,000 characters is WB5004 at that line, and parsing is skipped.
4. **Parse and check.** The entry is parsed and checked with the manifest options (`Explicit` nil = true). Parse diagnostics are merged into `Result.Diags`, which is sorted. The result is never nil.

**`CheckSource(path, text, opts)`** is the same pipeline on `project.Single`, with `opts` replacing the manifest options.

Part 0 §3 lists no new sema file, so these functions go into `sema.go`, and their tests into `sema_test.go`.

- [ ] **Step 1: Write the failing project tests.**

File: `internal/wasbas/project/project_test.go`
```go
package project

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func paths(files []File) string {
	parts := make([]string, len(files))
	for i, f := range files {
		parts[i] = f.Path
	}
	return strings.Join(parts, " ")
}

func TestSingle(t *testing.T) {
	p := Single("hello.bas", "Print 1\n")
	if len(p.Files) != 1 || p.Files[0].Path != "hello.bas" || p.Files[0].Text != "Print 1\n" || p.Entry != "hello.bas" || p.ManifestText != "" {
		t.Errorf("Single = %+v", p)
	}
}

func TestFromFilesEntry(t *testing.T) {
	cases := []struct {
		name  string
		files []File
		entry string
	}{
		{"manifest", []File{{Path: ManifestName, Text: `{"entry": "./app/start.bas"}`}, {Path: "app/start.bas"}, {Path: "main.bas"}}, "app/start.bas"},
		{"src main first", []File{{Path: "main.bas"}, {Path: "src/main.bas"}}, "src/main.bas"},
		{"main", []File{{Path: "main.bas"}, {Path: "other.bas"}}, "main.bas"},
		{"only file", []File{{Path: "game.bas"}, {Path: "notes.txt"}}, "game.bas"},
		{"ambiguous", []File{{Path: "a.bas"}, {Path: "b.bas"}}, ""},
		{"none", nil, ""},
	}
	for _, c := range cases {
		if got := FromFiles(c.files).Entry; got != c.entry {
			t.Errorf("%s: Entry = %q, want %q", c.name, got, c.entry)
		}
	}
}

func TestFromFilesNormalizes(t *testing.T) {
	p := FromFiles([]File{
		{Path: "src\x5cmain.bas", Text: "Print 1\n"},
		{Path: "README.md", Text: "x"},
		{Path: "lib/Util.BAS", Text: ""},
		{Path: ManifestName, Text: "{not json"},
	})
	if got := paths(p.Files); got != "lib/Util.BAS src/main.bas wasbas.json" {
		t.Errorf("Files = %s", got)
	}
	if p.ManifestText != "{not json" || p.Manifest.Entry != "" || p.Manifest.Options.Explicit != nil || p.Entry != "src/main.bas" {
		t.Errorf("manifest %+v, text %q, entry %q", p.Manifest, p.ManifestText, p.Entry)
	}
	q := FromFiles([]File{{Path: ManifestName, Text: `{"entry": 5, "dialect": "qb"}`}, {Path: "main.bas"}})
	if q.Manifest.Dialect != "" || q.Entry != "main.bas" {
		t.Errorf("a manifest with a type error must stay zero: %+v, entry %q", q.Manifest, q.Entry)
	}
}

func TestLoad(t *testing.T) {
	dir := t.TempDir()
	write := func(rel, text string) {
		t.Helper()
		full := filepath.Join(dir, filepath.FromSlash(rel))
		if err := os.MkdirAll(filepath.Dir(full), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(full, []byte(text), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	write("main.bas", "Print 1\n")
	write("lib/util.bas", "Sub U()\nEnd Sub\n")
	write("notes.txt", "ignored")
	write(ManifestName, `{"entry": "main.bas", "options": {"checked": true}}`)
	p, err := Load(dir)
	if err != nil {
		t.Fatal(err)
	}
	if got := paths(p.Files); got != "lib/util.bas main.bas wasbas.json" {
		t.Errorf("Files = %s", got)
	}
	if p.Entry != "main.bas" || p.ManifestText == "" || !p.Manifest.Options.Checked {
		t.Errorf("project = %+v", p)
	}
	single, err := Load(filepath.Join(dir, "lib", "util.bas"))
	if err != nil || single.Entry != "util.bas" || len(single.Files) != 1 || single.Files[0].Text != "Sub U()\nEnd Sub\n" {
		t.Errorf("Load(file) = %+v, %v", single, err)
	}
	if _, err := Load(filepath.Join(dir, "missing.bas")); err == nil {
		t.Error("Load of a missing path must fail")
	}
}
```

- [ ] **Step 2: Run the project tests and confirm they fail.**

```bash
go test ./internal/wasbas/project/ -count=1
```
Expected: the build fails with errors such as `undefined: Single`, `undefined: FromFiles`, `undefined: Load` and `undefined: ManifestName`.

- [ ] **Step 3: Implement the project.**

File: `internal/wasbas/project/project.go`
```go
// Package project describes a WasBas project: its .bas files, the optional
// wasbas.json manifest and the resolved entry file (Part 0 section 4.5).
package project

import (
	"io/fs"
	"os"
	"path/filepath"
	"sort"
)

// ManifestName is the file name of the project manifest.
const ManifestName = "wasbas.json"

// File is one project file. Path is project-relative with forward slashes.
type File struct {
	Path string
	Text string
}

// Project is a set of files. Files holds the .bas files sorted by Path plus
// wasbas.json if present; ManifestText is "" without a manifest; Entry is the
// resolved entry path: the manifest entry, else "src/main.bas", else
// "main.bas", else the only .bas file, and "" if there is none.
type Project struct {
	Files        []File
	Manifest     Manifest
	ManifestText string
	Entry        string
}

// Single builds a one-file project: Files = [{Path: path, Text: text}],
// Entry = path.
func Single(path, text string) *Project {
	return &Project{Files: []File{{Path: path, Text: text}}, Entry: path}
}

// FromFiles builds a project from in-memory files (may include "wasbas.json").
// Paths are normalized to forward slashes; files other than .bas and the root
// manifest are dropped. Invalid JSON leaves Manifest zero; sema reports WB6002.
func FromFiles(files []File) *Project {
	p := &Project{}
	for _, f := range files {
		path := cleanPath(f.Path)
		if path != ManifestName && !isBas(path) {
			continue
		}
		if path == ManifestName {
			p.ManifestText = f.Text
			p.Manifest = parseManifest(f.Text)
		}
		p.Files = append(p.Files, File{Path: path, Text: f.Text})
	}
	sort.SliceStable(p.Files, func(i, j int) bool { return p.Files[i].Path < p.Files[j].Path })
	p.Entry = resolveEntry(p)
	return p
}

// Load reads a .bas file (giving Single(filepath.Base(path), text)) or a
// directory (every .bas file below it plus its wasbas.json). Errors are I/O
// errors only.
func Load(path string) (*Project, error) {
	info, err := os.Stat(path)
	if err != nil {
		return nil, err
	}
	if !info.IsDir() {
		data, err := os.ReadFile(path)
		if err != nil {
			return nil, err
		}
		return Single(filepath.Base(path), string(data)), nil
	}
	var files []File
	err = filepath.WalkDir(path, func(name string, d fs.DirEntry, walkErr error) error {
		if walkErr != nil {
			return walkErr
		}
		if d.IsDir() {
			return nil
		}
		rel, err := filepath.Rel(path, name)
		if err != nil {
			return err
		}
		rel = filepath.ToSlash(rel)
		if rel != ManifestName && !isBas(rel) {
			return nil
		}
		data, err := os.ReadFile(name)
		if err != nil {
			return err
		}
		files = append(files, File{Path: rel, Text: string(data)})
		return nil
	})
	if err != nil {
		return nil, err
	}
	return FromFiles(files), nil
}
```

File: `internal/wasbas/project/manifest.go`
```go
package project

import (
	"encoding/json"
	"path"
	"strings"
)

// Manifest is the content of wasbas.json. Dialect is "" or "default"; "qb"
// gives WB4001 "QB dialect" in sema.
type Manifest struct {
	Entry   string          `json:"entry,omitempty"`
	Dialect string          `json:"dialect,omitempty"`
	Options ManifestOptions `json:"options"`
}

// ManifestOptions are the compile options of the manifest; Explicit nil means
// true.
type ManifestOptions struct {
	Checked  bool  `json:"checked,omitempty"`
	Explicit *bool `json:"explicit,omitempty"`
}

// parseManifest decodes text; any error, a type error included, leaves the
// manifest zero.
func parseManifest(text string) Manifest {
	var m Manifest
	if err := json.Unmarshal([]byte(text), &m); err != nil {
		return Manifest{}
	}
	return m
}

// cleanPath turns p into the project form: forward slashes and no "./".
func cleanPath(p string) string {
	p = strings.ReplaceAll(p, "\x5c", "/")
	if p == "" {
		return ""
	}
	return path.Clean(p)
}

func isBas(p string) bool { return strings.EqualFold(path.Ext(p), ".bas") }

// resolveEntry applies the entry rule: the manifest entry, else src/main.bas,
// else main.bas, else the only .bas file, else "".
func resolveEntry(p *Project) string {
	if p.Manifest.Entry != "" {
		return cleanPath(p.Manifest.Entry)
	}
	var bas []string
	for _, f := range p.Files {
		if isBas(f.Path) {
			bas = append(bas, f.Path)
		}
	}
	for _, want := range []string{"src/main.bas", "main.bas"} {
		for _, b := range bas {
			if b == want {
				return want
			}
		}
	}
	if len(bas) == 1 {
		return bas[0]
	}
	return ""
}
```

- [ ] **Step 4: Run the project tests and confirm they pass.**

```bash
go test ./internal/wasbas/project/ -count=1
```
Expected: `ok  	aurago/internal/wasbas/project`

- [ ] **Step 5: Write the failing sema tests.**

Edit: `internal/wasbas/sema/sema_test.go`

Old:
```go
import (
	"fmt"
	"strings"
	"testing"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/parser"
	"aurago/internal/wasbas/source"
	"aurago/internal/wasbas/types"
)
```

New:
```go
import (
	"fmt"
	"strings"
	"testing"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/parser"
	"aurago/internal/wasbas/project"
	"aurago/internal/wasbas/source"
	"aurago/internal/wasbas/types"
)
```

Edit: `internal/wasbas/sema/sema_test.go`

Old:
```go
func TestFlowWarnings(t *testing.T) {
	k := checkText(t, "Dim unused As Integer\nDim kept As Integer\nkept = 1\n"+
		"Sub S()\n    Print \"a\"\n    Exit Sub\n    Print \"b\"\n    Print \"c\"\nagain:\n    Print \"d\"\nEnd Sub\n"+
		"Function NoValue() As Integer\n    Print \"x\"\nEnd Function\n"+
		"Function Stops() As Integer\n    End\nEnd Function\n"+
		"Function Fine() As Integer\n    Return 1\nEnd Function\n"+
		"End\nPrint \"after\"\nData 1, 2\n")
	k.mustClean(t)
	want := "WB3001@1:5 WB3002@7:5 WB3003@12:10 WB3002@22:1"
	if got := codes(k.all, diag.Warning, "WB3001", "WB3002", "WB3003"); got != want {
		t.Errorf("warnings:\n got  %s\n want %s\n%s", got, want, messages(k.all))
	}
}
```

New:
```go
func TestFlowWarnings(t *testing.T) {
	k := checkText(t, "Dim unused As Integer\nDim kept As Integer\nkept = 1\n"+
		"Sub S()\n    Print \"a\"\n    Exit Sub\n    Print \"b\"\n    Print \"c\"\nagain:\n    Print \"d\"\nEnd Sub\n"+
		"Function NoValue() As Integer\n    Print \"x\"\nEnd Function\n"+
		"Function Stops() As Integer\n    End\nEnd Function\n"+
		"Function Fine() As Integer\n    Return 1\nEnd Function\n"+
		"End\nPrint \"after\"\nData 1, 2\n")
	k.mustClean(t)
	want := "WB3001@1:5 WB3002@7:5 WB3003@12:10 WB3002@22:1"
	if got := codes(k.all, diag.Warning, "WB3001", "WB3002", "WB3003"); got != want {
		t.Errorf("warnings:\n got  %s\n want %s\n%s", got, want, messages(k.all))
	}
}

func TestCheckSource(t *testing.T) {
	res := CheckSource("main.bas", "x = 1\nPrint x\n", DefaultOptions())
	if got := codes(res.Diags, diag.Error); got != "WB2001@1:1 WB2001@2:7" {
		t.Errorf("Explicit On: %s", got)
	}
	res = CheckSource("main.bas", "x = 1\nPrint x\n", Options{Explicit: false, Checked: true})
	if res.HasErrors() || len(res.Files) != 1 || res.FileSet.Path(0) != "main.bas" || !res.Program.Options.Checked {
		t.Fatalf("Explicit Off: %d files, options %+v\n%s", len(res.Files), res.Program.Options, messages(res.Diags))
	}
	if got := symbolNames(res.Program.Globals); got != "x Double" {
		t.Errorf("implicit globals = %s", got)
	}
	res = CheckSource("main.bas", "Print 1 +\nPrint y\n", DefaultOptions())
	if got := codes(res.Diags, diag.Error); got != "WB1010@1:10 WB2001@2:7" {
		t.Errorf("parse and sema errors = %s", got)
	}
}

func TestCheckProject(t *testing.T) {
	p := project.FromFiles([]project.File{
		{Path: "wasbas.json", Text: `{"entry": "src/app.bas", "options": {"explicit": false, "checked": true, "fast": 1}, "extra": true}`},
		{Path: "src/app.bas", Text: "x = 1\nPrint x\n"},
		{Path: "main.bas", Text: "* 1\n"},
	})
	res := CheckProject(p)
	if res.HasErrors() || len(res.Files) != 1 || res.Files[0].Source.Path != "src/app.bas" {
		t.Fatalf("%d files, diagnostics:\n%s", len(res.Files), messages(res.Diags))
	}
	if o := res.Program.Options; o.Explicit || !o.Checked {
		t.Errorf("manifest options = %+v", o)
	}
	var fields []string
	for _, d := range res.Diags {
		if d.Code == "WB6003" {
			fields = append(fields, d.Args["field"])
		}
	}
	if got := strings.Join(fields, " "); got != "extra options.fast" {
		t.Errorf("WB6003 fields = %q", got)
	}
}

func TestCheckProjectErrors(t *testing.T) {
	many := make([]project.File, 201)
	for i := range many {
		many[i] = project.File{Path: fmt.Sprintf("f%03d.bas", i), Text: "Print 1\n"}
	}
	entry := project.File{Path: "main.bas", Text: "Print 1\n"}
	cases := []struct {
		name  string
		files []project.File
		want  string
	}{
		{"invalid json", []project.File{{Path: "wasbas.json", Text: "{"}, entry}, "WB6002@0:0"},
		{"qb dialect", []project.File{{Path: "wasbas.json", Text: `{"dialect": "qb"}`}, entry}, "WB4001@0:0"},
		{"missing entry", []project.File{{Path: "wasbas.json", Text: `{"entry": "nope.bas"}`}, entry}, "WB6004@0:0"},
		{"no files", nil, "WB6004@0:0"},
		{"long line", []project.File{{Path: "main.bas", Text: "Print 1\n" + strings.Repeat("x", 10001) + "\n"}}, "WB5004@2:1"},
		{"too large", []project.File{{Path: "main.bas", Text: strings.Repeat("a", 2<<20+1)}}, "WB5003@0:0"},
		{"too many files", many, "WB5005@0:0"},
	}
	for _, c := range cases {
		res := CheckProject(project.FromFiles(c.files))
		if res == nil || res.Program == nil || res.Info == nil || res.Index == nil || res.FileSet == nil {
			t.Fatalf("%s: incomplete result %+v", c.name, res)
		}
		if got := codes(res.Diags, diag.Error); got != c.want {
			t.Errorf("%s: errors = %s, want %s\n%s", c.name, got, c.want, messages(res.Diags))
		}
	}
	if res := CheckProject(nil); res == nil || res.Program == nil || !res.HasErrors() {
		t.Fatal("CheckProject(nil) must return a result with WB6004")
	}
}
```

- [ ] **Step 6: Run the sema tests and confirm they fail.**

```bash
go test ./internal/wasbas/sema/ -run '(?i)(CheckSource|CheckProject)' -count=1
```
Expected: the build fails with `undefined: CheckSource` and `undefined: CheckProject`.

- [ ] **Step 7: Implement CheckProject and CheckSource.**

Edit: `internal/wasbas/sema/sema.go`

Old:
```go
import (
	"fmt"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/builtins"
	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/source"
	"aurago/internal/wasbas/types"
)
```

New:
```go
import (
	"encoding/json"
	"fmt"
	"sort"
	"strconv"
	"strings"
	"unicode/utf8"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/builtins"
	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/parser"
	"aurago/internal/wasbas/project"
	"aurago/internal/wasbas/source"
	"aurago/internal/wasbas/types"
)
```

Edit: `internal/wasbas/sema/sema.go`

Old:
```go
// Check checks files[0] (P1 compiles exactly one file) with opts as the base
// options; Option statements in the source override them.
func Check(fs *source.FileSet, files []*ast.File, opts Options) *Result {
```

New:
```go
// Project limits checked by CheckProject (Part 0 section 4.2).
const (
	maxProjectBytes = 2 << 20
	maxProjectFiles = 200
	maxLineChars    = 10000
)

// CheckSource = CheckProject(project.Single(path, text)) with opts overriding
// the manifest options.
func CheckSource(path, text string, opts Options) *Result {
	return checkProject(project.Single(path, text), &opts)
}

// CheckProject checks the project limits (WB5003-WB5005) and wasbas.json
// (WB6002-WB6004, WB4001 for the QB dialect), then parses the entry file and
// checks it with the manifest options. Limit errors stop before parsing. The
// result is never nil, and its Diags include the parse diagnostics.
func CheckProject(p *project.Project) *Result {
	return checkProject(p, nil)
}

func checkProject(p *project.Project, override *Options) *Result {
	if p == nil {
		p = &project.Project{}
	}
	fs := source.NewFileSet()
	ds := projectLimits(p)
	stop := diag.HasErrors(ds)
	opts := DefaultOptions()
	if p.ManifestText != "" {
		mopts, md := manifestOptions(p.ManifestText)
		opts = mopts
		ds = append(ds, md...)
	}
	if override != nil {
		opts = *override
	}
	var files []*ast.File
	if !stop {
		files, ds = parseEntry(fs, p, ds)
	}
	res := Check(fs, files, opts)
	res.Diags = append(ds, res.Diags...)
	diag.Sort(res.Diags)
	return res
}

// projectLimits checks the number (WB5005) and the total size (WB5003) of the
// project's .bas files.
func projectLimits(p *project.Project) []diag.Diagnostic {
	var ds []diag.Diagnostic
	n, size := 0, 0
	for _, f := range p.Files {
		if f.Path == project.ManifestName {
			continue
		}
		n++
		size += len(f.Text)
	}
	if n > maxProjectFiles {
		ds = append(ds, diag.New("WB5005", source.Span{}, "limit", strconv.Itoa(maxProjectFiles)))
	}
	if size > maxProjectBytes {
		ds = append(ds, diag.New("WB5003", source.Span{}, "limit", strconv.Itoa(maxProjectBytes)))
	}
	return ds
}

// manifestOptions validates wasbas.json and returns the options it selects:
// WB6002 for invalid JSON or an unknown dialect, WB6003 for unknown fields and
// WB4001 for the QB dialect.
func manifestOptions(text string) (Options, []diag.Diagnostic) {
	opts := DefaultOptions()
	var m project.Manifest
	if err := json.Unmarshal([]byte(text), &m); err != nil {
		return opts, []diag.Diagnostic{diag.New("WB6002", source.Span{}, "detail", err.Error())}
	}
	var ds []diag.Diagnostic
	for _, field := range unknownFields(text) {
		ds = append(ds, diag.New("WB6003", source.Span{}, "field", field))
	}
	switch strings.ToLower(m.Dialect) {
	case "", "default":
	case "qb":
		ds = append(ds, diag.New("WB4001", source.Span{}, "feature", "QB dialect"))
	default:
		ds = append(ds, diag.New("WB6002", source.Span{}, "detail", "unknown dialect '"+m.Dialect+"'"))
	}
	opts.Checked = m.Options.Checked
	if m.Options.Explicit != nil {
		opts.Explicit = *m.Options.Explicit
	}
	return opts, ds
}

// unknownFields lists the manifest keys that project.Manifest does not have,
// as "name" or "options.name", sorted. Keys match case-insensitively, as in
// encoding/json.
func unknownFields(text string) []string {
	var top map[string]json.RawMessage
	if json.Unmarshal([]byte(text), &top) != nil {
		return nil
	}
	var out []string
	for key, value := range top {
		switch strings.ToLower(key) {
		case "entry", "dialect":
		case "options":
			var opts map[string]json.RawMessage
			if json.Unmarshal(value, &opts) != nil {
				continue
			}
			for name := range opts {
				if l := strings.ToLower(name); l != "checked" && l != "explicit" {
					out = append(out, "options."+name)
				}
			}
		default:
			out = append(out, key)
		}
	}
	sort.Strings(out)
	return out
}

// parseEntry adds the entry file to fs (as file 0) and parses it. A missing
// entry is WB6004; a line longer than maxLineChars is WB5004 and skips parsing.
func parseEntry(fs *source.FileSet, p *project.Project, ds []diag.Diagnostic) ([]*ast.File, []diag.Diagnostic) {
	for _, pf := range p.Files {
		if p.Entry == "" || pf.Path != p.Entry {
			continue
		}
		f := fs.Add(pf.Path, pf.Text)
		if d, long := longLine(f); long {
			return nil, append(ds, d)
		}
		file, parseDiags := parser.ParseFile(f)
		return []*ast.File{file}, append(ds, parseDiags...)
	}
	path := p.Entry
	if path == "" {
		path = "main.bas"
	}
	return nil, append(ds, diag.New("WB6004", source.Span{}, "path", path))
}

// longLine finds the first line of f with more than maxLineChars characters.
func longLine(f *source.File) (diag.Diagnostic, bool) {
	text := f.Text
	for start := 0; start <= len(text); {
		end := start
		for end < len(text) && text[end] != '\n' && text[end] != '\r' {
			end++
		}
		if utf8.RuneCountInString(text[start:end]) > maxLineChars {
			span := f.SpanAt(start, end)
			return diag.New("WB5004", span, "line", strconv.Itoa(span.Start.Line), "limit", strconv.Itoa(maxLineChars)), true
		}
		if end == len(text) {
			break
		}
		start = end + 1
		if text[end] == '\r' && start < len(text) && text[start] == '\n' {
			start++
		}
	}
	return diag.Diagnostic{}, false
}

// Check checks files[0] (P1 compiles exactly one file) with opts as the base
// options; Option statements in the source override them.
func Check(fs *source.FileSet, files []*ast.File, opts Options) *Result {
```

- [ ] **Step 8: Run the tests and confirm they pass.**

```bash
go test ./internal/wasbas/sema/ ./internal/wasbas/project/ -count=1
```
Expected:
```text
ok  	aurago/internal/wasbas/sema
ok  	aurago/internal/wasbas/project
```
Part B's lower tests that call `sema.CheckSource` now compile too.

- [ ] **Step 9: Check formatting and vet.**

```bash
gofmt -l internal/wasbas/sema internal/wasbas/project
go vet ./internal/wasbas/sema/ ./internal/wasbas/project/
```
Expected: no output.

- [ ] **Step 10: Commit.**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): project loading, CheckProject and CheckSource with limits" -- internal/wasbas/project/project.go internal/wasbas/project/manifest.go internal/wasbas/project/project_test.go internal/wasbas/sema/sema.go internal/wasbas/sema/sema_test.go
```

### Task A14: sema expect runner, coverage test and testdata

**Files:**
- Create: `internal/wasbas/sema/expect_test.go`
- Create: `internal/wasbas/sema/coverage_test.go`
- Create: `internal/wasbas/testdata/sema/lex_errors.bas`
- Create: `internal/wasbas/testdata/sema/lex_block_comment.bas`
- Create: `internal/wasbas/testdata/sema/parse_stmts.bas`
- Create: `internal/wasbas/testdata/sema/parse_blocks.bas`
- Create: `internal/wasbas/testdata/sema/sema_names.bas`
- Create: `internal/wasbas/testdata/sema/sema_calls.bas`
- Create: `internal/wasbas/testdata/sema/sema_types.bas`
- Create: `internal/wasbas/testdata/sema/sema_arrays.bas`
- Create: `internal/wasbas/testdata/sema/sema_typedecl.bas`
- Create: `internal/wasbas/testdata/sema/sema_consts.bas`
- Create: `internal/wasbas/testdata/sema/warnings.bas`

The runner implements Part 0 §8.2:
- Every `testdata/sema/*.bas` program goes through `CheckSource(name, text, DefaultOptions())`.
- `' expect: CODE @line:col, …` comments anywhere in the file list the expected diagnostics.
- The set of all errors must equal the expected errors.
- Warnings are compared only for the warning codes that appear in an expectation of that file.

`TestCoverage` requires every catalog code with prefix WB1, WB2, WB3 or WB4 to appear in some expectation. It also rejects unknown codes.

The programs are small and grouped by area, so that every reported error is predictable. Several expectations cannot sit on the faulty line and are on a separate line instead:
- **WB1002:** an unterminated string swallows the rest of its line.
- **WB1006:** a metacommand comment fills its line.
- **WB1005:** an unterminated block comment swallows the rest of the file.
- **Errors at a line break:** a trailing comment would move the line break. The programs avoid such errors, for example by using `If … Print` for WB1010.

- [ ] **Step 1: Write the runner and the coverage test.**

File: `internal/wasbas/sema/expect_test.go`
```go
package sema

import (
	"fmt"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strconv"
	"strings"
	"testing"

	"aurago/internal/wasbas/diag"
)

// semaTestDir holds the expectation programs (Part 0 section 8.2).
const semaTestDir = "../testdata/sema"

var expectItem = regexp.MustCompile(`^(WB[0-9]{4}) @([0-9]+):([0-9]+)$`)

// expectation is one expected diagnostic: its code and 1-based start.
type expectation struct {
	code diag.Code
	line int
	col  int
}

func (e expectation) String() string { return fmt.Sprintf("%s @%d:%d", e.code, e.line, e.col) }

// parseExpects collects the "' expect: CODE @line:col, ..." items of text.
func parseExpects(text string) ([]expectation, error) {
	var out []expectation
	for n, line := range strings.Split(text, "\n") {
		i := strings.Index(line, "' expect:")
		if i < 0 {
			continue
		}
		for _, item := range strings.Split(line[i+len("' expect:"):], ",") {
			m := expectItem.FindStringSubmatch(strings.TrimSpace(item))
			if m == nil {
				return nil, fmt.Errorf("line %d: malformed expectation %q", n+1, strings.TrimSpace(item))
			}
			l, _ := strconv.Atoi(m[2])
			c, _ := strconv.Atoi(m[3])
			out = append(out, expectation{code: diag.Code(m[1]), line: l, col: c})
		}
	}
	return out, nil
}

// expectFiles lists the expectation programs in name order.
func expectFiles(t *testing.T) []string {
	t.Helper()
	files, err := filepath.Glob(filepath.Join(semaTestDir, "*.bas"))
	if err != nil || len(files) == 0 {
		t.Fatalf("no sema expectation programs in %s (%v)", semaTestDir, err)
	}
	sort.Strings(files)
	return files
}

// readExpects reads one program and its expectations.
func readExpects(t *testing.T, path string) (string, []expectation) {
	t.Helper()
	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	want, err := parseExpects(string(data))
	if err != nil {
		t.Fatalf("%s: %v", filepath.Base(path), err)
	}
	return string(data), want
}

// renderSet sorts and de-duplicates expectations for comparison.
func renderSet(list []expectation) string {
	seen := map[string]bool{}
	var out []string
	for _, e := range list {
		if s := e.String(); !seen[s] {
			seen[s] = true
			out = append(out, s)
		}
	}
	sort.Strings(out)
	return strings.Join(out, ", ")
}

// TestExpect runs every testdata/sema program through CheckSource. All errors
// must match the expectations exactly; warnings are compared only for the
// warning codes the program expects somewhere.
func TestExpect(t *testing.T) {
	for _, path := range expectFiles(t) {
		name := filepath.Base(path)
		t.Run(strings.TrimSuffix(name, ".bas"), func(t *testing.T) {
			text, want := readExpects(t, path)
			warn := map[diag.Code]bool{}
			for _, e := range want {
				if entry, ok := diag.Lookup(e.code); ok && entry.Severity == diag.Warning {
					warn[e.code] = true
				}
			}
			res := CheckSource(name, text, DefaultOptions())
			var got []expectation
			for _, d := range res.Diags {
				if d.Severity == diag.Error || (d.Severity == diag.Warning && warn[d.Code]) {
					got = append(got, expectation{code: d.Code, line: d.Span.Start.Line, col: d.Span.Start.Col})
				}
			}
			if g, w := renderSet(got), renderSet(want); g != w {
				t.Errorf("diagnostics differ\n got: %s\nwant: %s\nall:\n%s", g, w, messages(res.Diags))
			}
		})
	}
}
```

File: `internal/wasbas/sema/coverage_test.go`
```go
package sema

import (
	"path/filepath"
	"strings"
	"testing"

	"aurago/internal/wasbas/diag"
)

// needsExpect reports the catalog codes that testdata/sema must cover: WB1xxx
// to WB4xxx. WB5xxx and WB6xxx are tested in parser_test.go, sema_test.go and
// project_test.go; WB9xxx cannot be provoked.
func needsExpect(code diag.Code) bool {
	switch string(code)[:3] {
	case "WB1", "WB2", "WB3", "WB4":
		return true
	}
	return false
}

// TestCoverage requires every WB1-WB4 catalog code to appear in an expectation
// of some testdata/sema program (Part 0 section 8.2).
func TestCoverage(t *testing.T) {
	seen := map[diag.Code]bool{}
	for _, path := range expectFiles(t) {
		_, want := readExpects(t, path)
		for _, e := range want {
			if _, ok := diag.Lookup(e.code); !ok {
				t.Errorf("%s: unknown code %s", filepath.Base(path), e.code)
			}
			seen[e.code] = true
		}
	}
	var missing []string
	for _, e := range diag.Catalog {
		if needsExpect(e.Code) && !seen[e.Code] {
			missing = append(missing, string(e.Code))
		}
	}
	if len(missing) > 0 {
		t.Errorf("catalog codes without a sema expectation: %s", strings.Join(missing, " "))
	}
}
```

- [ ] **Step 2: Run them and confirm they fail.**

```bash
go test ./internal/wasbas/sema/ -run '(?i)(Expect|Coverage)' -count=1 -v
```
Expected: FAIL with `--- FAIL: TestExpect` and `--- FAIL: TestCoverage`, both reporting `no sema expectation programs in ../testdata/sema`.

- [ ] **Step 3: Write the expectation programs.**

File: `internal/wasbas/testdata/sema/lex_errors.bas`
```bas
Dim a As Integer = 1 @ ' expect: WB1001 @1:22
' expect: WB1002 @3:7
Print "abc
Print 1e ' expect: WB1003 @4:7
Print 1e999 ' expect: WB1004 @5:7
' expect: WB1006 @7:1
'$INCLUDE: 'x.bi'
Print 1 _ ' expect: WB1007 @8:9
```

File: `internal/wasbas/testdata/sema/lex_block_comment.bas`
```bas
' expect: WB1005 @2:9
Print 1 /' never closed
Print 2
```

File: `internal/wasbas/testdata/sema/parse_stmts.bas`
```bas
Dim i As Integer
If i > 0 Print 1 ' expect: WB1010 @2:10
* 2 ' expect: WB1011 @3:1
Print 1 2 ' expect: WB1012 @4:9
Next ' expect: WB1014 @5:1
Case 1 ' expect: WB1028 @6:1
Exit For ' expect: WB1020 @7:1
Continue Do ' expect: WB1021 @8:1
Return ' expect: WB1024 @9:1
If i > 0 Then For ' expect: WB1027 @10:15
For i = 1 To 2
Next j ' expect: WB1015 @12:6
Do While i < 3
    i += 1
Loop Until i > 5 ' expect: WB1016 @15:6
```

File: `internal/wasbas/testdata/sema/parse_blocks.bas`
```bas
Option Foo ' expect: WB1025 @1:8
Dim i As Integer
Option Checked ' expect: WB1026 @3:1
Select Case i
Case Else
    Print 1
Case 1 ' expect: WB1017 @7:1
    Print 2
End Select
If i > 0 Then
    Print 1
Else
    Print 2
ElseIf i < 0 Then ' expect: WB1018 @14:1
    Print 3
End If
Type P
    x ' expect: WB1029 @18:5
End Type
Sub S()
    Return 1 ' expect: WB1022 @21:5
    Type T ' expect: WB1019 @22:5
        y As Integer
    End Type
End Sub
Function F() As Integer
    Return ' expect: WB1023 @27:5
End Function
While i < 3 ' expect: WB1013 @29:1
    i += 1
```

File: `internal/wasbas/testdata/sema/sema_names.bas`
```bas
Dim a As Integer
Dim a As Long ' expect: WB2002 @2:5
Print b ' expect: WB2001 @3:7
Const K = 1
K = 2 ' expect: WB2003 @5:1
a 1 ' expect: WB2004 @6:1
Sub S()
End Sub
Print S ' expect: WB2005 @9:7
Dim p As Pointy ' expect: WB2006 @10:10
GoTo Missing ' expect: WB2007 @11:6
Here:
Here: ' expect: WB2008 @13:1
Dim z ' expect: WB2009 @14:5
Dim n% As Integer ' expect: WB4001 @15:5
```

File: `internal/wasbas/testdata/sema/sema_calls.bas`
```bas
Sub Two(a As Integer, b As Integer)
End Sub
Sub Opt(Optional a As Integer = 1, b As Integer) ' expect: WB2012 @3:36
End Sub
Sub NoDef(Optional c As Integer) ' expect: WB2013 @5:20
End Sub
Sub Ref(ByRef r As Long)
End Sub
Dim n As Integer
Two 1 ' expect: WB2010 @10:1
Print Len(1, 2, 3) ' expect: WB2010 @11:7
Print Abs("x") ' expect: WB2011 @12:7
Ref n ' expect: WB2015 @13:5
Static s As Integer ' expect: WB2016 @14:1
Input 1 + n ' expect: WB2014 @15:7
```

File: `internal/wasbas/testdata/sema/sema_types.bas`
```bas
Sub Take(x As Integer)
End Sub
Dim n As Integer
Dim s As String
Dim l As Long
Take "a" ' expect: WB2101 @6:6
Print s - 1 ' expect: WB2102 @7:9
Print -s ' expect: WB2103 @8:7
n = s ' expect: WB2104 @9:5
n = l ' expect: WB2105 @10:5
If s Then Print 1 ' expect: WB2106 @11:4
For s = 1 To 2 ' expect: WB2115 @12:5
Next
```

File: `internal/wasbas/testdata/sema/sema_arrays.bas`
```bas
Dim n As Integer
Dim fixed(3) As Integer
Dim dyn() As Integer
Print n(1) ' expect: WB2107 @4:7
Print fixed(1, 2) ' expect: WB2108 @5:7
ReDim fixed(5) ' expect: WB2116 @6:7
ReDim dyn(2, 2) ' expect: WB2117 @7:7
```

File: `internal/wasbas/testdata/sema/sema_typedecl.bas`
```bas
Type Grid
    cells(Len("ab")) As Integer ' expect: WB2109 @2:5
End Type
Type Node ' expect: WB2118 @4:6
    child As Node
End Type
Type Pt
    x As Integer
End Type
Dim p As Pt
Dim n As Integer
Print p.y ' expect: WB2110 @12:9
Print n.x ' expect: WB2111 @13:7
```

File: `internal/wasbas/testdata/sema/sema_consts.bas`
```bas
Const A = Len("x") ' expect: WB2112 @1:11
Const B = 1 \ 0 ' expect: WB2114 @2:11
Dim small As Integer = 3000000000 ' expect: WB2113 @3:24
```

File: `internal/wasbas/testdata/sema/warnings.bas`
```bas
Dim unused As Integer ' expect: WB3001 @1:5
Dim g As Integer
Dim d As Double = 2.5
g = d ' expect: WB3101 @4:5
Sub P(ByRef a As Integer, ByRef b As Integer)
    a = b + g
End Sub
P g, g ' expect: WB3204 @8:3, WB3204 @8:6
Function F() As Integer ' expect: WB3003 @9:10
    Print 1
End Function
Print F()
End
Print "never" ' expect: WB3002 @14:1
```

- [ ] **Step 4: Run the runner and the coverage test and confirm they pass.**

```bash
go test ./internal/wasbas/sema/ -run '(?i)(Expect|Coverage)' -count=1 -v
```
Expected: `--- PASS: TestExpect` with eleven passing subtests (`TestExpect/lex_block_comment` through `TestExpect/warnings`), `--- PASS: TestCoverage`, and `ok  	aurago/internal/wasbas/sema`.

- [ ] **Step 5: Run the Part A packages, formatting and vet.**

```bash
go test ./internal/wasbas/sema/ ./internal/wasbas/project/ ./internal/wasbas/parser/ ./internal/wasbas/lexer/ -count=1
gofmt -l internal/wasbas
go vet ./internal/wasbas/...
```
Expected: an `ok` line for each of the four packages; `gofmt` and `go vet` print nothing.

- [ ] **Step 6: Commit.**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "test(wasbas): sema expect runner, catalog coverage and expectation programs" -- internal/wasbas/sema/expect_test.go internal/wasbas/sema/coverage_test.go internal/wasbas/testdata/sema/lex_errors.bas internal/wasbas/testdata/sema/lex_block_comment.bas internal/wasbas/testdata/sema/parse_stmts.bas internal/wasbas/testdata/sema/parse_blocks.bas internal/wasbas/testdata/sema/sema_names.bas internal/wasbas/testdata/sema/sema_calls.bas internal/wasbas/testdata/sema/sema_types.bas internal/wasbas/testdata/sema/sema_arrays.bas internal/wasbas/testdata/sema/sema_typedecl.bas internal/wasbas/testdata/sema/sema_consts.bas internal/wasbas/testdata/sema/warnings.bas
```
