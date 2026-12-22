package lsp

import (
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"os"
	"path/filepath"
	"sort"
	"strings"
	"testing"

	"aurago/internal/wasbas/builtins"
	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/format"
	"aurago/internal/wasbas/source"
)

const totalSrc = "Dim total As Integer\ntotal = 1\nPrint total\n"

const builtinSrc = "Dim n As Integer\nn = Len(\"abc\")\nPrint n\n"

const memberSrc = `Class Animal
    Public legs As Integer
    Public Function Speak() As String
        Return "..."
    End Function
End Class
Dim a As Animal
Print a.Speak()
`

func newAnalyzer(root string) *analyzer {
	return &analyzer{root: root, log: slog.New(slog.NewTextHandler(io.Discard, nil))}
}

// docOf builds an open document for a project file of a workspace.
func docOf(root, rel, text string) *document {
	path := filepath.Join(root, filepath.FromSlash(rel))
	return &document{uri: uriFromPath(path), path: path, version: 1, text: text}
}

func writeSource(t *testing.T, root, rel, text string) {
	t.Helper()
	path := filepath.Join(root, filepath.FromSlash(rel))
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		t.Fatalf("create %s: %v", filepath.Dir(path), err)
	}
	if err := os.WriteFile(path, []byte(text), 0o644); err != nil {
		t.Fatalf("write %s: %v", path, err)
	}
}

// analyzeSource checks one open document in an empty workspace.
func analyzeSource(t *testing.T, src string) (*snapshot, *document) {
	t.Helper()
	root := t.TempDir()
	doc := docOf(root, "main.bas", src)
	snap := newAnalyzer(root).analyze(context.Background(), []*document{doc}, doc.uri)
	fileIDOf(t, snap, doc)
	return snap, doc
}

func fileIDOf(t *testing.T, snap *snapshot, doc *document) int {
	t.Helper()
	id, ok := snap.fileID(doc.uri)
	if !ok {
		t.Fatalf("document %s is not part of the snapshot (uris %v)", doc.uri, snap.uris)
	}
	return id
}

func findDiagnostic(items []Diagnostic, code string) (Diagnostic, bool) {
	for _, item := range items {
		if item.Code == code {
			return item, true
		}
	}
	return Diagnostic{}, false
}

func itemLabels(items []CompletionItem) map[string]CompletionItem {
	out := make(map[string]CompletionItem, len(items))
	for _, item := range items {
		out[item.Label] = item
	}
	return out
}

func rangesOf(locs []Location) []Range {
	out := make([]Range, 0, len(locs))
	for _, loc := range locs {
		out = append(out, loc.Range)
	}
	return out
}

func TestAnalyzeReportsUndeclaredName(t *testing.T) {
	root := t.TempDir()
	doc := docOf(root, "main.bas", "Dim total As Integer\ntotal = missing\n")
	snap := newAnalyzer(root).analyze(context.Background(), []*document{doc}, doc.uri)
	items := snap.diagnostics(fileIDOf(t, snap, doc))
	d, ok := findDiagnostic(items, "WB2001")
	if !ok {
		t.Fatalf("diagnostics = %+v, want WB2001", items)
	}
	if want := (Position{Line: 1, Character: 8}); d.Range.Start != want {
		t.Errorf("range start = %+v, want %+v", d.Range.Start, want)
	}
	if d.Severity != int(diag.Error) || d.Source != sourceName {
		t.Errorf("severity = %d, source = %q; want %d, %q", d.Severity, d.Source, diag.Error, sourceName)
	}
	if !strings.Contains(d.Message, "missing") {
		t.Errorf("message = %q, want the name", d.Message)
	}
	if got := snap.globalDiagnostics(); len(got) != 0 {
		t.Errorf("global diagnostics = %+v, want none", got)
	}
}

func TestAnalyzeUsesOpenDocumentOverDisk(t *testing.T) {
	root := t.TempDir()
	writeSource(t, root, "main.bas", totalSrc)
	doc := docOf(root, "main.bas", "Dim total As Integer\ntotal = missing\n")
	snap := newAnalyzer(root).analyze(context.Background(), []*document{doc}, doc.uri)
	items := snap.diagnostics(fileIDOf(t, snap, doc))
	if _, ok := findDiagnostic(items, "WB2001"); !ok {
		t.Fatalf("diagnostics = %+v, want WB2001 from the open document", items)
	}
}

func TestAnalyzeProjectFiles(t *testing.T) {
	root := t.TempDir()
	mainSrc := "Import Util\nPrint Util.Answer\n"
	writeSource(t, root, "main.bas", mainSrc)
	writeSource(t, root, "util.bas", "Public Answer As Integer = \"s\"\n")
	doc := docOf(root, "main.bas", mainSrc)
	snap := newAnalyzer(root).analyze(context.Background(), []*document{doc}, doc.uri)

	mainID := fileIDOf(t, snap, doc)
	if snap.versions[mainID] != doc.version {
		t.Errorf("version of the open file = %d, want %d", snap.versions[mainID], doc.version)
	}
	utilURI := uriFromPath(filepath.Join(root, "util.bas"))
	utilID, ok := snap.fileID(utilURI)
	if !ok {
		t.Fatalf("util.bas is not part of the snapshot (uris %v)", snap.uris)
	}
	if _, ok := snap.versions[utilID]; ok {
		t.Error("a file that is not open must not carry a version")
	}
	items := snap.diagnostics(utilID)
	d, ok := findDiagnostic(items, "WB2104")
	if !ok {
		t.Fatalf("diagnostics of util.bas = %+v, want WB2104", items)
	}
	if want := (Position{Line: 0, Character: 27}); d.Range.Start != want {
		t.Errorf("range start = %+v, want %+v", d.Range.Start, want)
	}

	// A member of a module resolves into the module file.
	at := strings.Index(doc.text, "Answer") + 2
	loc := snap.definition(mainID, doc.text, at)
	want := &Location{URI: utilURI, Range: Range{Start: Position{Line: 0, Character: 7}, End: Position{Line: 0, Character: 13}}}
	if loc == nil || *loc != *want {
		t.Errorf("definition = %+v, want %+v", loc, want)
	}
}

func TestAnalyzeChecksUnimportedDocumentAlone(t *testing.T) {
	root := t.TempDir()
	writeSource(t, root, "main.bas", "Print 1\n")
	doc := docOf(root, "notes.bas", "Print missing\n")
	snap := newAnalyzer(root).analyze(context.Background(), []*document{doc}, doc.uri)
	part := snap.part(doc.uri)
	if part == nil || part == snap {
		t.Fatalf("part = %v, want the alone check of the document no module imports", part)
	}
	items := part.diagnostics(fileIDOf(t, part, doc))
	if _, ok := findDiagnostic(items, "WB2001"); !ok {
		t.Fatalf("diagnostics = %+v, want WB2001 for the document no module imports", items)
	}
}

func TestAnalyzeKeepsProjectBesideUnimportedDocument(t *testing.T) {
	root := t.TempDir()
	writeSource(t, root, "main.bas", "Dim total As Integer\ntotal = missing\n")
	doc := docOf(root, "notes.bas", "Print 1\n")
	snap := newAnalyzer(root).analyze(context.Background(), []*document{doc}, doc.uri)
	if snap.solo == nil {
		t.Fatal("solo = nil, want the alone check of the unimported document")
	}
	mainURI := uriFromPath(filepath.Join(root, "main.bas"))
	id, ok := snap.fileID(mainURI)
	if !ok {
		t.Fatalf("the project check lost %s (uris %v)", mainURI, snap.uris)
	}
	if _, ok := findDiagnostic(snap.diagnostics(id), "WB2001"); !ok {
		t.Errorf("project diagnostics = %+v, want the finding of main.bas", snap.diagnostics(id))
	}
	if _, ok := snap.solo.fileID(mainURI); ok {
		t.Error("the alone check holds a file of the project")
	}
}

func TestAnalyzeWithoutEntryKeepsProjectFinding(t *testing.T) {
	root := t.TempDir()
	writeSource(t, root, "a.bas", "Print 1\n")
	writeSource(t, root, "b.bas", "Print 2\n")
	doc := docOf(root, "a.bas", "Print missing\n")
	snap := newAnalyzer(root).analyze(context.Background(), []*document{doc}, doc.uri)
	part := snap.part(doc.uri)
	if part == nil {
		t.Fatalf("part = nil, want the alone check of the open document (uris %v)", snap.uris)
	}
	items := part.diagnostics(fileIDOf(t, part, doc))
	if _, ok := findDiagnostic(items, "WB2001"); !ok {
		t.Fatalf("diagnostics = %+v, want WB2001 for the open document", items)
	}
	global := snap.globalDiagnostics()
	if len(global) != 1 || global[0].Code != "WB6004" {
		t.Fatalf("global diagnostics = %+v, want the missing entry file", global)
	}
}

func TestGlobalDiagnostics(t *testing.T) {
	snap := &snapshot{
		fs: source.NewFileSet(),
		diags: []diag.Diagnostic{
			{Code: "WB6004", Severity: diag.Error, Message: "Entry file 'main.bas' was not found"},
			{Code: "WB2001", Severity: diag.Error, Span: source.Span{Start: source.Pos{File: 1, Line: 1, Col: 1}}, Message: "x"},
		},
	}
	got := snap.globalDiagnostics()
	if len(got) != 1 || got[0].Code != "WB6004" || got[0].Range != (Range{}) || got[0].Source != sourceName {
		t.Fatalf("global diagnostics = %+v, want the finding without a location", got)
	}
}

func TestDiagnosticsAreSorted(t *testing.T) {
	fs := source.NewFileSet()
	f := fs.Add("main.bas", totalSrc)
	snap := &snapshot{
		fs:   fs,
		uris: map[int]string{f.ID: "file:///workspace/main.bas"},
		diags: []diag.Diagnostic{
			{Code: "WB3001", Severity: diag.Warning, Span: source.Span{Start: source.Pos{File: f.ID, Line: 3, Col: 1}}},
			{Code: "WB2002", Severity: diag.Error, Span: source.Span{Start: source.Pos{File: f.ID, Line: 2, Col: 4}}},
			{Code: "WB2001", Severity: diag.Error, Span: source.Span{Start: source.Pos{File: f.ID, Line: 2, Col: 4}}},
			{Code: "WB1001", Severity: diag.Error, Span: source.Span{Start: source.Pos{File: f.ID, Line: 1, Col: 1}}},
		},
	}
	got := snap.diagnostics(f.ID)
	want := []string{"WB1001", "WB2001", "WB2002", "WB3001"}
	if len(got) != len(want) {
		t.Fatalf("diagnostics = %+v, want %d", got, len(want))
	}
	for i, code := range want {
		if got[i].Code != code {
			t.Errorf("diagnostic %d = %s, want %s", i, got[i].Code, code)
		}
	}
}

func TestCompletionScope(t *testing.T) {
	snap, doc := analyzeSource(t, totalSrc)
	id := fileIDOf(t, snap, doc)

	list := snap.completion(id, doc.text, offsetAt(doc.text, 2, 8)) // "Print to|tal"
	if list.IsIncomplete {
		t.Error("isIncomplete = true, want false")
	}
	items := itemLabels(list.Items)
	total, ok := items["total"]
	if !ok {
		t.Fatalf("labels = %v, want total", list.Items)
	}
	if total.Kind != completionVariable || !strings.HasPrefix(total.SortText, "0") || total.Detail != "variable As Integer" {
		t.Errorf("total = %+v, want a variable ranked first", total)
	}
	for _, item := range list.Items {
		if !strings.HasPrefix(strings.ToLower(item.Label), "to") {
			t.Errorf("label %q does not start with the prefix", item.Label)
		}
	}
	sorted := sort.SliceIsSorted(list.Items, func(i, j int) bool { return list.Items[i].SortText < list.Items[j].SortText })
	if !sorted {
		t.Errorf("items are not sorted by sortText: %+v", list.Items)
	}

	keywords := itemLabels(snap.completion(id, doc.text, offsetAt(doc.text, 0, 3)).Items) // "Dim| total"
	if kw, ok := keywords["Dim"]; !ok || kw.Kind != completionKeyword {
		t.Errorf("keyword completion = %+v, want Dim", keywords)
	}
}

func TestGeneratedNamesStayPrivate(t *testing.T) {
	snap, doc := analyzeSource(t, `Class Resource
    Public Sub Dispose()
    End Sub
End Class
Async Function Twice(n As Integer) As Task(Of Integer)
    Return n * 2
End Function
Using r As New Resource()
    Print Await Twice(21)
End Using
`)
	items := itemLabels(snap.scopeItems(fileIDOf(t, snap, doc), ""))
	if _, ok := items["Twice"]; !ok {
		t.Fatal("missing user-defined async function")
	}
	for name := range items {
		if strings.HasPrefix(name, "$") {
			t.Errorf("internal binding %s exposed in completion", name)
		}
	}
}

func TestModernLanguageCompletions(t *testing.T) {
	for _, header := range []string{"", "'$DIALECT: QB\n"} {
		snap, doc := analyzeSource(t, header+"Dim n As Integer\n")
		items := itemLabels(snap.scopeItems(fileIDOf(t, snap, doc), ""))
		for _, name := range []string{"Async", "Await", "Using", "Yield", "With", "Iterator", "AddHandler", "AddressOf", "Delegate", "UInteger", "Decimal", "IEnumerable", "Task"} {
			if _, found := items[name]; found != (header == "") {
				t.Errorf("completion %s with header %q present = %t", name, header, found)
			}
		}
	}
}

func TestCompletionBuiltins(t *testing.T) {
	snap, doc := analyzeSource(t, builtinSrc)
	id := fileIDOf(t, snap, doc)
	items := itemLabels(snap.completion(id, doc.text, offsetAt(doc.text, 1, 6)).Items) // "n = Le|n(...)"
	length, ok := items["Len"]
	if !ok {
		t.Fatalf("labels = %v, want Len", snap.completion(id, doc.text, offsetAt(doc.text, 1, 6)).Items)
	}
	if length.Kind != completionFunction || length.Detail == "" {
		t.Errorf("Len = %+v, want a function with a signature", length)
	}
}

func TestCompletionDialect(t *testing.T) {
	// A QB-only name that no modern name or alias starts with.
	modern := map[string]bool{}
	for _, b := range builtins.All {
		if b.QBOnly {
			continue
		}
		modern[strings.ToLower(b.Name)] = true
		for _, alias := range b.Aliases {
			modern[strings.ToLower(alias)] = true
		}
	}
	var qbOnly string
	for _, b := range builtins.All {
		if !b.QBOnly {
			continue
		}
		name := strings.ToLower(b.Name)
		conflict := false
		for other := range modern {
			if strings.HasPrefix(other, name) {
				conflict = true
				break
			}
		}
		if !conflict {
			qbOnly = name
			break
		}
	}
	if qbOnly == "" {
		t.Skip("the registry has no QB-only builtin without a modern name")
	}
	modernSnap, modernDoc := analyzeSource(t, totalSrc)
	if items := modernSnap.scopeItems(fileIDOf(t, modernSnap, modernDoc), qbOnly); len(items) != 0 {
		t.Errorf("modern completion offers the QB-only builtin %q: %+v", qbOnly, items)
	}
	qb, qbDoc := analyzeSource(t, "'$DIALECT: QB\n"+totalSrc)
	if items := qb.scopeItems(fileIDOf(t, qb, qbDoc), qbOnly); len(items) == 0 {
		t.Errorf("QB completion lacks %q", qbOnly)
	}
}

func TestCompletionMembers(t *testing.T) {
	snap, doc := analyzeSource(t, memberSrc)
	id := fileIDOf(t, snap, doc)
	dot := strings.Index(doc.text, "Print a.") + len("Print a.")

	items := itemLabels(snap.completion(id, doc.text, dot).Items)
	for _, want := range []string{"legs", "Speak"} {
		if _, ok := items[want]; !ok {
			t.Errorf("members = %+v, want %s", items, want)
		}
	}
	if _, ok := items["Print"]; ok {
		t.Error("a member completion must not list scope symbols")
	}
	for label, item := range items {
		if !strings.HasPrefix(item.SortText, "0") {
			t.Errorf("member %q has sortText %q, want the declaration rank", label, item.SortText)
		}
	}

	filtered := snap.completion(id, doc.text, dot+2).Items // "a.Sp|eak()"
	if len(filtered) != 1 || filtered[0].Label != "Speak" || filtered[0].Kind != completionMethod {
		t.Errorf("filtered members = %+v, want Speak", filtered)
	}
}

func TestCompletionMeMembers(t *testing.T) {
	snap, doc := analyzeSource(t, memberSrc)
	id := fileIDOf(t, snap, doc)
	text := strings.Replace(doc.text, `        Return "..."`, "        Me.", 1)
	items := itemLabels(snap.completion(id, text, strings.Index(text, "Me.")+len("Me.")).Items)
	for _, want := range []string{"legs", "Speak"} {
		if _, ok := items[want]; !ok {
			t.Errorf("members = %+v, want %s", items, want)
		}
	}
}

func TestCompletionMembersOfTypeVariable(t *testing.T) {
	src := "Type Box\n    left As Integer\n    right As Integer\nEnd Type\nDim b As Box\nPrint b.left\n"
	snap, doc := analyzeSource(t, src)
	id := fileIDOf(t, snap, doc)
	dot := strings.Index(doc.text, "Print b.") + len("Print b.")
	items := itemLabels(snap.completion(id, doc.text, dot).Items)
	for _, want := range []string{"left", "right"} {
		if _, ok := items[want]; !ok {
			t.Errorf("members = %+v, want %s", items, want)
		}
	}
	if len(items) != 2 {
		t.Errorf("members = %+v, want only the fields of the type", items)
	}
}

func TestHoverDeclaration(t *testing.T) {
	snap, doc := analyzeSource(t, totalSrc)
	id := fileIDOf(t, snap, doc)
	h := snap.hover(id, doc.text, offsetAt(doc.text, 2, 8)) // "Print to|tal"
	if h == nil {
		t.Fatal("hover = nil, want the declaration")
	}
	if h.Contents.Kind != "markdown" {
		t.Errorf("contents kind = %q, want markdown", h.Contents.Kind)
	}
	for _, want := range []string{"total", "Integer", "variable", "main.bas:1"} {
		if !strings.Contains(h.Contents.Value, want) {
			t.Errorf("hover %q lacks %q", h.Contents.Value, want)
		}
	}
	want := Range{Start: Position{Line: 2, Character: 6}, End: Position{Line: 2, Character: 11}}
	if h.Range == nil || *h.Range != want {
		t.Errorf("hover range = %+v, want %+v", h.Range, want)
	}
}

func TestHoverBuiltin(t *testing.T) {
	snap, doc := analyzeSource(t, builtinSrc)
	id := fileIDOf(t, snap, doc)
	h := snap.hover(id, doc.text, offsetAt(doc.text, 1, 5)) // "n = L|en"
	if h == nil {
		t.Fatal("hover = nil, want the builtin")
	}
	if !strings.Contains(h.Contents.Value, "Len") {
		t.Errorf("hover = %q, want the builtin name", h.Contents.Value)
	}
	want := Range{Start: Position{Line: 1, Character: 4}, End: Position{Line: 1, Character: 7}}
	if h.Range == nil || *h.Range != want {
		t.Errorf("hover range = %+v, want %+v", h.Range, want)
	}
}

func TestHoverUnknown(t *testing.T) {
	snap, doc := analyzeSource(t, totalSrc)
	id := fileIDOf(t, snap, doc)
	if h := snap.hover(id, doc.text, offsetAt(doc.text, 1, 6)); h != nil { // "total =| 1"
		t.Errorf("hover over an operator = %+v, want nil", h)
	}
	if h := snap.hover(id, doc.text, offsetAt(doc.text, 1, 8)); h != nil { // "total = 1|"
		t.Errorf("hover over a literal = %+v, want nil", h)
	}
	// A statement keyword with a builtin of its own still has a hover.
	if h := snap.hover(id, doc.text, offsetAt(doc.text, 2, 1)); h == nil { // "P|rint total"
		t.Error("hover over Print = nil, want the console builtin")
	}
}

func TestDefinition(t *testing.T) {
	snap, doc := analyzeSource(t, totalSrc)
	id := fileIDOf(t, snap, doc)
	loc := snap.definition(id, doc.text, offsetAt(doc.text, 2, 8)) // "Print to|tal"
	want := &Location{URI: doc.uri, Range: Range{Start: Position{Line: 0, Character: 4}, End: Position{Line: 0, Character: 9}}}
	if loc == nil || *loc != *want {
		t.Errorf("definition = %+v, want %+v", loc, want)
	}
	if loc := snap.definition(id, doc.text, offsetAt(doc.text, 1, 6)); loc != nil { // "total =| 1"
		t.Errorf("definition of an operator = %+v, want nil", loc)
	}
	if loc := snap.definition(id, doc.text, offsetAt(doc.text, 2, 1)); loc != nil { // "P|rint total"
		t.Errorf("definition of a statement keyword = %+v, want nil", loc)
	}
}

func TestReferences(t *testing.T) {
	snap, doc := analyzeSource(t, totalSrc)
	id := fileIDOf(t, snap, doc)
	decl := Range{Start: Position{Line: 0, Character: 4}, End: Position{Line: 0, Character: 9}}
	assign := Range{Start: Position{Line: 1, Character: 0}, End: Position{Line: 1, Character: 5}}
	print := Range{Start: Position{Line: 2, Character: 6}, End: Position{Line: 2, Character: 11}}

	all := snap.references(id, doc.text, offsetAt(doc.text, 0, 5), true)
	if got, want := rangesOf(all), []Range{decl, assign, print}; !equalRanges(got, want) {
		t.Errorf("references with the declaration = %+v, want %+v", got, want)
	}
	for _, loc := range all {
		if loc.URI != doc.uri {
			t.Errorf("reference URI = %q, want %q", loc.URI, doc.uri)
		}
	}
	uses := snap.references(id, doc.text, offsetAt(doc.text, 0, 5), false)
	if got, want := rangesOf(uses), []Range{assign, print}; !equalRanges(got, want) {
		t.Errorf("references without the declaration = %+v, want %+v", got, want)
	}
	if got := snap.references(id, doc.text, offsetAt(doc.text, 1, 6), true); len(got) != 0 { // "total =| 1"
		t.Errorf("references of an operator = %+v, want none", got)
	}
}

func equalRanges(got, want []Range) bool {
	if len(got) != len(want) {
		return false
	}
	for i := range got {
		if got[i] != want[i] {
			return false
		}
	}
	return true
}

func TestDocumentSymbols(t *testing.T) {
	src := "Type Box\n    left As Integer\nEnd Type\nDim total As Integer\nSub Greet(name As String)\n    Print name\nEnd Sub\n"
	snap, doc := analyzeSource(t, src)
	id := fileIDOf(t, snap, doc)
	syms := snap.documentSymbols(id)
	byName := map[string]DocumentSymbol{}
	for _, sym := range syms {
		byName[sym.Name] = sym
	}
	if len(syms) != 3 {
		t.Fatalf("symbols = %+v, want Box, total and Greet", syms)
	}
	box, ok := byName["Box"]
	if !ok || box.Kind != symbolStruct {
		t.Fatalf("Box = %+v, want a struct", box)
	}
	if len(box.Children) != 1 || box.Children[0].Name != "left" || box.Children[0].Kind != symbolField {
		t.Errorf("children of Box = %+v, want the field left", box.Children)
	}
	if want := (Range{Start: Position{Line: 0, Character: 5}, End: Position{Line: 0, Character: 8}}); box.SelectionRange != want {
		t.Errorf("selection range of Box = %+v, want %+v", box.SelectionRange, want)
	}
	greet, ok := byName["Greet"]
	if !ok || greet.Kind != symbolFunction {
		t.Fatalf("Greet = %+v, want a function", greet)
	}
	if len(greet.Children) != 1 || greet.Children[0].Name != "name" {
		t.Errorf("children of Greet = %+v, want the parameter name", greet.Children)
	}
	if total, ok := byName["total"]; !ok || total.Kind != symbolVariable {
		t.Errorf("total = %+v, want a variable", total)
	}
	// The range of a symbol encloses its name and every child.
	for _, sym := range syms {
		checkRangeContainment(t, sym)
	}
	if want := (Range{Start: Position{Line: 0, Character: 5}, End: Position{Line: 1, Character: 8}}); box.Range != want {
		t.Errorf("range of Box = %+v, want %+v", box.Range, want)
	}
}

// checkRangeContainment fails when a symbol range does not enclose its
// selection range and the ranges of its children.
func checkRangeContainment(t *testing.T, sym DocumentSymbol) {
	t.Helper()
	if before(sym.SelectionRange.Start, sym.Range.Start) || before(sym.Range.End, sym.SelectionRange.End) {
		t.Errorf("%s: selection range %+v is not inside range %+v", sym.Name, sym.SelectionRange, sym.Range)
	}
	for _, child := range sym.Children {
		if before(child.Range.Start, sym.Range.Start) || before(sym.Range.End, child.Range.End) {
			t.Errorf("%s: range %+v does not enclose the child %s (%+v)", sym.Name, sym.Range, child.Name, child.Range)
		}
		checkRangeContainment(t, child)
	}
}

// In a modern file & concatenates two names; only a QB file knows it as a suffix.
func TestConcatOperatorIsNotASuffix(t *testing.T) {
	src := "Dim prefix As String = \"p\"\nDim name As String = \"n\"\nPrint prefix&name\n"
	snap, doc := analyzeSource(t, src)
	id := fileIDOf(t, snap, doc)
	at := offsetAt(doc.text, 2, 13) // "Print prefix&|name"
	if h := snap.hover(id, doc.text, at); h == nil || !strings.Contains(h.Contents.Value, "name As String") {
		t.Errorf("hover behind the operator = %+v, want the declaration of name", h)
	}
	loc := snap.definition(id, doc.text, at)
	want := &Location{URI: doc.uri, Range: Range{Start: Position{Line: 1, Character: 4}, End: Position{Line: 1, Character: 8}}}
	if loc == nil || *loc != *want {
		t.Errorf("definition behind the operator = %+v, want %+v", loc, want)
	}
	if h := snap.hover(id, doc.text, offsetAt(doc.text, 2, 8)); h == nil || !strings.Contains(h.Contents.Value, "prefix As String") {
		t.Errorf("hover of the left operand = %+v, want the declaration of prefix", h)
	}
	if items := snap.completion(id, doc.text, at).Items; len(items) == 0 {
		t.Error("completion behind the operator is empty, want the scope")
	}
}

func TestFormattingEdits(t *testing.T) {
	src := "dim total as integer\ntotal = 1\nprint total\n"
	want := format.Source("main.bas", src)
	if !want.OK || !want.Changed {
		t.Fatalf("the test source is not formattable: %+v", want.Diagnostics)
	}
	edits := formattingEdits("main.bas", src)
	if len(edits) != 1 {
		t.Fatalf("edits = %+v, want one", edits)
	}
	if edits[0].NewText != want.Text {
		t.Errorf("new text = %q, want %q", edits[0].NewText, want.Text)
	}
	full := Range{Start: Position{}, End: endPosition(src)}
	if edits[0].Range != full {
		t.Errorf("edit range = %+v, want %+v", edits[0].Range, full)
	}
	if got := formattingEdits("main.bas", want.Text); len(got) != 0 {
		t.Errorf("edits of formatted text = %+v, want none", got)
	}
	if got := formattingEdits("main.bas", "Dim\n"); len(got) != 0 {
		t.Errorf("edits of a syntax error = %+v, want none", got)
	}
}

func TestCodeActions(t *testing.T) {
	snap, doc := analyzeSource(t, totalSrc)
	id := fileIDOf(t, snap, doc)
	span := source.Span{
		Start: source.Pos{File: id, Line: 2, Col: 1},
		End:   source.Pos{File: id, Line: 2, Col: 6},
	}
	foreign := source.Span{
		Start: source.Pos{File: id + 1000, Line: 1, Col: 1},
		End:   source.Pos{File: id + 1000, Line: 1, Col: 2},
	}
	snap.diags = append(snap.diags, diag.Diagnostic{
		Code: "WB2001", Severity: diag.Error, Span: span, Message: "'total' is not declared",
		Fixes: []diag.Fix{
			{Title: "Declare total", Edits: []diag.Edit{{Span: span, Text: "Dim total As Integer"}}},
			{Title: "Edit a file outside the project", Edits: []diag.Edit{{Span: foreign, Text: "x"}}},
		},
	})

	item, ok := findDiagnostic(snap.diagnostics(id), "WB2001")
	if !ok || len(item.Data) == 0 {
		t.Fatalf("diagnostic = %+v, want the fixes in its data", item)
	}
	var data quickFixData
	if err := json.Unmarshal(item.Data, &data); err != nil {
		t.Fatalf("unmarshal diagnostic data: %v", err)
	}
	if len(data.Fixes) != 1 || data.Fixes[0].Title != "Declare total" {
		t.Fatalf("fixes = %+v, want only the fix inside the project", data.Fixes)
	}
	wantRange := Range{Start: Position{Line: 1, Character: 0}, End: Position{Line: 1, Character: 5}}
	edits := data.Fixes[0].Edits
	if len(edits) != 1 || edits[0].URI != doc.uri || edits[0].Range != wantRange || edits[0].Text != "Dim total As Integer" {
		t.Fatalf("fix edits = %+v, want one edit in %s", edits, doc.uri)
	}

	actions := snap.codeActions(doc.uri, []Diagnostic{item}, nil)
	if len(actions) != 1 {
		t.Fatalf("actions = %+v, want one", actions)
	}
	action := actions[0]
	if action.Title != "Declare total" || action.Kind != "quickfix" || !action.IsPreferred {
		t.Errorf("action = %+v, want the preferred quick fix", action)
	}
	if len(action.Diagnostics) != 1 || action.Diagnostics[0].Code != "WB2001" {
		t.Errorf("action diagnostics = %+v, want the sent-back diagnostic", action.Diagnostics)
	}
	changes := action.Edit.Changes[doc.uri]
	if len(changes) != 1 || changes[0].NewText != "Dim total As Integer" || changes[0].Range != wantRange {
		t.Errorf("action edit = %+v, want the fix edit", changes)
	}

	// A diagnostic the client sent back without data is matched in the snapshot.
	raw := item
	raw.Data = nil
	if got := snap.codeActions(doc.uri, []Diagnostic{raw}, nil); len(got) != 1 {
		t.Errorf("actions without data = %+v, want one", got)
	}
	if got := snap.codeActions(doc.uri, []Diagnostic{item}, []string{"refactor"}); len(got) != 0 {
		t.Errorf("actions for another kind = %+v, want none", got)
	}
	if got := snap.codeActions(doc.uri, []Diagnostic{{Code: "WB9999", Range: item.Range}}, nil); len(got) != 0 {
		t.Errorf("actions of an unknown diagnostic = %+v, want none", got)
	}
	if got := snap.codeActions("file:///elsewhere.bas", []Diagnostic{raw}, nil); len(got) != 0 {
		t.Errorf("actions of a document outside the project = %+v, want none", got)
	}
}

func TestEnclosingTypeName(t *testing.T) {
	text := "Class Animal\n    Sub Speak()\n        Me.\n    End Sub\nEnd Class\nClass Dog\nEnd Class\nPrint 1\n"
	cases := []struct {
		line int
		want string
	}{
		{1, "Animal"},
		{2, "Animal"},
		{3, "Animal"},
		{4, "Animal"},
		{5, ""},
		{6, "Dog"},
		{7, ""},
		{8, ""},
	}
	for _, c := range cases {
		if got := enclosingTypeName(text, c.line); got != c.want {
			t.Errorf("enclosingTypeName(line %d) = %q, want %q", c.line, got, c.want)
		}
	}
}

func TestBaseTypeName(t *testing.T) {
	cases := []struct {
		in, want string
	}{
		{"Foo", "foo"},
		{"mod.Foo", "foo"},
		{"Foo()", "foo"},
		{" Foo ", "foo"},
		{"Foo(Of Integer)", "foo"},
		{"Integer", "integer"},
		{"", ""},
	}
	for _, c := range cases {
		if got := baseTypeName(c.in); got != c.want {
			t.Errorf("baseTypeName(%q) = %q, want %q", c.in, got, c.want)
		}
	}
}

func TestComparePosAndInSpan(t *testing.T) {
	pos := source.Pos{Line: 2, Col: 3}
	if got := comparePos(1, 9, pos); got != -1 {
		t.Errorf("comparePos(1:9) = %d, want -1", got)
	}
	if got := comparePos(3, 1, pos); got != 1 {
		t.Errorf("comparePos(3:1) = %d, want 1", got)
	}
	if got := comparePos(2, 2, pos); got != -1 {
		t.Errorf("comparePos(2:2) = %d, want -1", got)
	}
	if got := comparePos(2, 4, pos); got != 1 {
		t.Errorf("comparePos(2:4) = %d, want 1", got)
	}
	if got := comparePos(2, 3, pos); got != 0 {
		t.Errorf("comparePos(2:3) = %d, want 0", got)
	}

	span := source.Span{Start: source.Pos{File: 1, Line: 2, Col: 3}, End: source.Pos{File: 1, Line: 2, Col: 6}}
	cases := []struct {
		name      string
		span      source.Span
		id        int
		line, col int
		want      bool
	}{
		{"start", span, 1, 2, 3, true},
		{"end counts", span, 1, 2, 6, true},
		{"behind the end", span, 1, 2, 7, false},
		{"before the start", span, 1, 2, 2, false},
		{"line before", span, 1, 1, 3, false},
		{"line behind", span, 1, 3, 3, false},
		{"other file", span, 2, 2, 3, false},
		{"no location", source.Span{}, 1, 2, 3, false},
		{"open end", source.Span{Start: source.Pos{File: 1, Line: 2, Col: 3}}, 1, 2, 4, false},
	}
	for _, c := range cases {
		t.Run(c.name, func(t *testing.T) {
			if got := inSpan(c.span, c.id, c.line, c.col); got != c.want {
				t.Errorf("inSpan(%+v, %d, %d:%d) = %v, want %v", c.span, c.id, c.line, c.col, got, c.want)
			}
		})
	}
}

func TestKindMapping(t *testing.T) {
	if completionKind("sub") != completionFunction || completionKind("class") != completionClass || completionKind("parameter") != completionVariable {
		t.Error("completionKind maps a declaration kind wrongly")
	}
	if completionBuiltinKind(builtins.ConstKind) != completionConstant || completionBuiltinKind(builtins.FuncKind) != completionFunction {
		t.Error("completionBuiltinKind maps a builtin kind wrongly")
	}
	if symbolKind("type") != symbolStruct || symbolKind("field") != symbolField || symbolKind("label") != symbolKey || symbolKind("parameter") != symbolVariable {
		t.Error("symbolKind maps a declaration kind wrongly")
	}
}

func TestSnapshotWithoutIndex(t *testing.T) {
	snap := &snapshot{fs: source.NewFileSet(), uris: map[int]string{}, versions: map[int]int{}}
	doc := &document{uri: "file:///workspace/main.bas", path: "/workspace/main.bas", version: 1, text: totalSrc}
	if snap.covers(doc) {
		t.Error("an empty snapshot must not cover a document")
	}
	if id, ok := snap.fileID(doc.uri); ok || id != 0 {
		t.Error("an empty snapshot must not resolve a file ID")
	}
	if got := snap.documentSymbols(0); len(got) != 0 {
		t.Errorf("symbols = %+v, want none", got)
	}
	if got := snap.references(0, doc.text, 0, true); len(got) != 0 {
		t.Errorf("references = %+v, want none", got)
	}
	if loc := snap.definition(0, doc.text, 0); loc != nil {
		t.Errorf("definition = %+v, want nil", loc)
	}
	if h := snap.hover(0, doc.text, 0); h != nil {
		t.Errorf("hover = %+v, want nil", h)
	}
	if got := snap.completion(0, doc.text, 0); len(got.Items) == 0 {
		t.Error("completion without an index must still offer builtins and keywords")
	}
}
