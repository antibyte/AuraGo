package lsp

import (
	"context"
	"encoding/json"
	"fmt"
	"log/slog"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
	"unicode/utf8"

	"aurago/internal/wasbas/builtins"
	"aurago/internal/wasbas/compiler"
	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/format"
	"aurago/internal/wasbas/lexer"
	"aurago/internal/wasbas/project"
	"aurago/internal/wasbas/reference"
	"aurago/internal/wasbas/sema"
	"aurago/internal/wasbas/source"
)

const (
	// maxCompletionItems bounds one completion answer.
	maxCompletionItems = 200
	// maxReferences bounds one references answer.
	maxReferences = 1000
	// maxSymbolDepth bounds the nesting of the document outline.
	maxSymbolDepth = 8
)

// LSP completion item kinds.
const (
	completionMethod    = 2
	completionFunction  = 3
	completionField     = 5
	completionVariable  = 6
	completionClass     = 7
	completionInterface = 8
	completionProperty  = 10
	completionEnum      = 13
	completionKeyword   = 14
	completionConstant  = 21
	completionStruct    = 22
)

// LSP document symbol kinds.
const (
	symbolClass     = 5
	symbolMethod    = 6
	symbolProperty  = 7
	symbolField     = 8
	symbolEnum      = 10
	symbolInterface = 11
	symbolFunction  = 12
	symbolVariable  = 13
	symbolConstant  = 14
	symbolKey       = 20
	symbolStruct    = 23
)

// document is one open text document as the client last sent it.
type document struct {
	uri     string
	path    string
	version int
	text    string
}

// snapshot is one checked project: the file set, the diagnostics and the
// symbol index of an analysis, with the URI of every project file.
type snapshot struct {
	fs       *source.FileSet
	index    *sema.Index
	diags    []diag.Diagnostic
	uris     map[int]string
	versions map[int]int

	// solo is the check of the focus document that the project check does not
	// cover. It travels beside the project check, so the project keeps its own
	// findings while such a document is edited.
	solo *snapshot
}

// analyzer loads the project of a workspace and checks it with the open
// documents laid over the files on disk.
type analyzer struct {
	root string
	log  *slog.Logger
}

// analyze checks the project. The open documents replace the files on disk,
// so unsaved edits are part of the result. A project checks its entry file
// and the modules it imports; when the document the user touched last is not
// among them (no entry file, or a file no module imports), that document is
// checked alone beside the project, so editing it still gives findings and the
// project keeps its own.
func (a *analyzer) analyze(ctx context.Context, docs []*document, focusURI string) *snapshot {
	p, err := a.loadProject(docs)
	if err != nil {
		a.log.Warn("wasbas project not loaded from disk", "error", err)
	}
	snap := a.check(ctx, p, docs)
	if doc := documentByURI(docs, focusURI); doc != nil {
		if _, ok := snap.fileID(doc.uri); !ok {
			a.log.Debug("document is not part of the checked project; checking it alone", "uri", doc.uri)
			snap.solo = a.check(ctx, project.Single(a.relOf(docs, doc), doc.text), docs)
		}
	}
	return snap
}

// documentByURI returns the open document with the given URI, or nil.
func documentByURI(docs []*document, uri string) *document {
	for _, doc := range docs {
		if doc.uri == uri {
			return doc
		}
	}
	return nil
}

// relOf returns the project path of an open document.
func (a *analyzer) relOf(docs []*document, doc *document) string {
	if rel, ok := relativePath(a.base(docs), doc.path); ok {
		return rel
	}
	return filepath.Base(doc.path)
}

// check runs the compiler on a project and maps its files to document URIs.
func (a *analyzer) check(ctx context.Context, p *project.Project, docs []*document) *snapshot {
	res := compiler.Check(ctx, p)
	snap := &snapshot{
		fs:       res.FileSet,
		diags:    res.Diagnostics,
		uris:     map[int]string{},
		versions: map[int]int{},
	}
	if res.Sema != nil {
		snap.index = res.Sema.Index
	}
	a.mapFiles(snap, p, docs)
	return snap
}

// loadProject reads the workspace from disk and lays the open documents over
// it. Without a workspace, or when the workspace cannot be read, the open
// documents are the project. The error explains a failed read; the project is
// usable either way.
func (a *analyzer) loadProject(docs []*document) (*project.Project, error) {
	var files []project.File
	var loadErr error
	if a.root != "" {
		p, err := project.Load(a.root)
		if err != nil {
			loadErr = fmt.Errorf("load project %s: %w", a.root, err)
		} else {
			files = append(files, p.Files...)
		}
	}
	base := a.base(docs)
	overlay := map[string]string{}
	for _, d := range docs {
		rel, ok := relativePath(base, d.path)
		if !ok || project.ValidatePath(rel) != nil {
			a.log.Debug("document is not part of the project", "uri", d.uri)
			continue
		}
		overlay[rel] = d.text
	}
	merged := make([]project.File, 0, len(files)+len(overlay))
	replaced := make(map[string]bool, len(overlay))
	for _, f := range files {
		if text, ok := overlay[f.Path]; ok {
			f.Text = text
			replaced[f.Path] = true
		}
		merged = append(merged, f)
	}
	for rel, text := range overlay {
		if !replaced[rel] {
			merged = append(merged, project.File{Path: rel, Text: text})
		}
	}
	return project.FromFiles(merged), loadErr
}

// base is the directory project paths are relative to: the workspace root, or
// the common directory of the open documents without one.
func (a *analyzer) base(docs []*document) string {
	if a.root != "" {
		return a.root
	}
	if len(docs) == 0 {
		return ""
	}
	dir := filepath.Dir(docs[0].path)
	for _, d := range docs[1:] {
		other := filepath.Dir(d.path)
		for !within(dir, other) {
			parent := filepath.Dir(dir)
			if parent == dir {
				return ""
			}
			dir = parent
		}
	}
	return dir
}

// within reports whether path is dir or lies below it.
func within(dir, path string) bool {
	rel, err := filepath.Rel(dir, path)
	if err != nil {
		return false
	}
	return rel != ".." && !strings.HasPrefix(rel, ".."+string(filepath.Separator))
}

// relativePath returns path relative to base with forward slashes, or false
// when path lies outside base.
func relativePath(base, path string) (string, bool) {
	if base == "" {
		return filepath.Base(path), true
	}
	rel, err := filepath.Rel(base, path)
	if err != nil {
		return "", false
	}
	rel = filepath.ToSlash(rel)
	if rel == ".." || strings.HasPrefix(rel, "../") {
		return "", false
	}
	return rel, true
}

// mapFiles records the URI of every project file of the snapshot. A file that
// is open keeps the URI the client sent; a prelude module has no URI.
func (a *analyzer) mapFiles(snap *snapshot, p *project.Project, docs []*document) {
	inProject := make(map[string]bool, len(p.Files))
	for _, f := range p.Files {
		inProject[f.Path] = true
	}
	base := a.base(docs)
	open := make(map[string]*document, len(docs))
	for _, d := range docs {
		if rel, ok := relativePath(base, d.path); ok {
			open[rel] = d
		}
	}
	for id := range snap.fs.Files {
		path := snap.fs.Path(id)
		if !inProject[path] {
			continue
		}
		if d, ok := open[path]; ok {
			snap.uris[id] = d.uri
			snap.versions[id] = d.version
			continue
		}
		if a.root == "" {
			continue
		}
		snap.uris[id] = uriFromPath(filepath.Join(a.root, filepath.FromSlash(path)))
	}
}

// ---- diagnostics ----

// diagnostics returns the findings of file id in position order. The result
// is never nil.
func (s *snapshot) diagnostics(id int) []Diagnostic {
	found := []diag.Diagnostic{}
	for _, d := range s.diags {
		if d.Span.IsValid() && d.Span.Start.File == id {
			found = append(found, d)
		}
	}
	diag.Sort(found)
	out := make([]Diagnostic, 0, len(found))
	for _, d := range found {
		out = append(out, s.diagnostic(d))
	}
	return out
}

// globalDiagnostics returns the findings without a location.
func (s *snapshot) globalDiagnostics() []Diagnostic {
	out := []Diagnostic{}
	for _, d := range globalDiags(s) {
		out = append(out, s.diagnostic(d))
	}
	return out
}

// globalDiags returns the findings of a snapshot that carry no location: the
// project findings (limits, manifest, entry file).
func globalDiags(s *snapshot) []diag.Diagnostic {
	var out []diag.Diagnostic
	for _, d := range s.diags {
		if !d.Span.IsValid() {
			out = append(out, d)
		}
	}
	return out
}

// diagnostic converts one finding; its quick fixes travel in Data.
func (s *snapshot) diagnostic(d diag.Diagnostic) Diagnostic {
	item := Diagnostic{
		Range:    rangeOf(d.Span),
		Severity: int(d.Severity),
		Code:     string(d.Code),
		Source:   sourceName,
		Message:  d.Message,
	}
	for _, r := range d.Related {
		uri, ok := s.uris[r.Span.Start.File]
		if !ok {
			continue
		}
		item.RelatedInformation = append(item.RelatedInformation, DiagnosticRelatedInformation{
			Location: Location{URI: uri, Range: rangeOf(r.Span)},
			Message:  r.Message,
		})
	}
	if fixes := s.fixesOf(d); len(fixes) > 0 {
		if data, err := json.Marshal(quickFixData{Fixes: fixes}); err == nil {
			item.Data = data
		}
	}
	return item
}

// fixesOf converts the suggested edits of a finding; an edit in a file that is
// not part of the project is dropped.
func (s *snapshot) fixesOf(d diag.Diagnostic) []quickFix {
	out := []quickFix{}
	for _, f := range d.Fixes {
		fix := quickFix{Title: f.Title, Edits: []quickFixEdit{}}
		for _, e := range f.Edits {
			uri, ok := s.uris[e.Span.Start.File]
			if !ok {
				continue
			}
			fix.Edits = append(fix.Edits, quickFixEdit{URI: uri, Range: rangeOf(e.Span), Text: e.Text})
		}
		if len(fix.Edits) > 0 {
			out = append(out, fix)
		}
	}
	return out
}

// codeActions returns the quick fixes of the diagnostics the client sent back.
// The fixes travel in the diagnostic data; a diagnostic without data is looked
// up in the snapshot by code and start position.
func (s *snapshot) codeActions(uri string, incoming []Diagnostic, only []string) []CodeAction {
	out := []CodeAction{}
	if len(only) > 0 && !containsFold(only, "quickfix") {
		return out
	}
	for _, raw := range incoming {
		var data quickFixData
		if len(raw.Data) > 0 && json.Unmarshal(raw.Data, &data) == nil && len(data.Fixes) > 0 {
			out = append(out, s.actionsFor(raw, data.Fixes)...)
			continue
		}
		if d, ok := s.matchDiagnostic(uri, raw); ok {
			out = append(out, s.actionsFor(raw, s.fixesOf(d))...)
		}
	}
	return out
}

// matchDiagnostic finds the finding of the snapshot that a sent-back
// diagnostic without data refers to.
func (s *snapshot) matchDiagnostic(uri string, raw Diagnostic) (diag.Diagnostic, bool) {
	id, ok := s.fileID(uri)
	if !ok {
		return diag.Diagnostic{}, false
	}
	for _, d := range s.diags {
		if !d.Span.IsValid() || d.Span.Start.File != id || string(d.Code) != raw.Code {
			continue
		}
		if rangeOf(d.Span).Start == raw.Range.Start {
			return d, true
		}
	}
	return diag.Diagnostic{}, false
}

// actionsFor builds one code action per fix.
func (s *snapshot) actionsFor(raw Diagnostic, fixes []quickFix) []CodeAction {
	out := make([]CodeAction, 0, len(fixes))
	for i, fix := range fixes {
		changes := map[string][]TextEdit{}
		for _, e := range fix.Edits {
			changes[e.URI] = append(changes[e.URI], TextEdit{Range: e.Range, NewText: e.Text})
		}
		out = append(out, CodeAction{
			Title:       fix.Title,
			Kind:        "quickfix",
			Diagnostics: []Diagnostic{raw},
			IsPreferred: i == 0,
			Edit:        &WorkspaceEdit{Changes: changes},
		})
	}
	return out
}

// containsFold reports whether list contains want, ignoring case.
func containsFold(list []string, want string) bool {
	for _, v := range list {
		if strings.EqualFold(v, want) {
			return true
		}
	}
	return false
}

// ---- index lookups ----

// fileID returns the file ID of a document URI.
func (s *snapshot) fileID(uri string) (int, bool) {
	for id, u := range s.uris {
		if u == uri {
			return id, true
		}
	}
	return 0, false
}

// covers reports whether the snapshot was checked with this version of an open
// document.
func (s *snapshot) covers(doc *document) bool {
	id, ok := s.fileID(doc.uri)
	return ok && s.versions[id] == doc.version
}

// part returns the check that holds uri: the project, or the alone check of
// the focus document. It returns nil when neither check covers uri.
func (s *snapshot) part(uri string) *snapshot {
	if s == nil {
		return nil
	}
	if _, ok := s.fileID(uri); ok {
		return s
	}
	if s.solo != nil {
		if _, ok := s.solo.fileID(uri); ok {
			return s.solo
		}
	}
	return nil
}

// comparePos compares a 1-based line and UTF-16 column with a WasBas position.
func comparePos(line, col int, p source.Pos) int {
	switch {
	case line < p.Line:
		return -1
	case line > p.Line:
		return 1
	case col < p.Col:
		return -1
	case col > p.Col:
		return 1
	}
	return 0
}

// inSpan reports whether a 1-based line and UTF-16 column lies in span. The
// end counts, so a cursor behind the last character of a name still hits it.
func inSpan(span source.Span, id, line, col int) bool {
	if !span.IsValid() || span.Start.File != id {
		return false
	}
	if comparePos(line, col, span.Start) < 0 {
		return false
	}
	end := span.End
	if !end.IsValid() {
		end = span.Start
	}
	return comparePos(line, col, end) <= 0
}

// declAt returns the index of the declaration at a position of file id: the
// declaration a reference there resolves to, or the declaration written there.
func (s *snapshot) declAt(id, line, col int) (int, bool) {
	if s.index == nil {
		return 0, false
	}
	for _, r := range s.index.Refs {
		if inSpan(r.Span, id, line, col) {
			return r.Decl, true
		}
	}
	for _, d := range s.index.Decls {
		if inSpan(d.Span, id, line, col) {
			return d.ID, true
		}
	}
	return 0, false
}

// isTypeKind reports whether kind names a declared type.
func isTypeKind(kind string) bool {
	switch kind {
	case "class", "interface", "enum", "type":
		return true
	}
	return false
}

// typeDecl returns the declaration of the named type.
func (s *snapshot) typeDecl(name string) (sema.IndexDecl, bool) {
	if s.index == nil || name == "" {
		return sema.IndexDecl{}, false
	}
	for _, d := range s.index.Decls {
		if isTypeKind(d.Kind) && strings.EqualFold(d.Name, name) {
			return d, true
		}
	}
	return sema.IndexDecl{}, false
}

// membersOf returns the declarations that belong to the type declID.
func (s *snapshot) membersOf(declID int) []sema.IndexDecl {
	var out []sema.IndexDecl
	if s.index == nil {
		return out
	}
	for _, d := range s.index.Decls {
		if d.Container == declID && d.ID != declID {
			out = append(out, d)
		}
	}
	return out
}

// baseTypeName returns the lower-case type name of a type string such as
// "Foo", "mod.Foo" or "Foo()".
func baseTypeName(typ string) string {
	typ = strings.TrimSpace(typ)
	end := 0
	for end < len(typ) {
		r, size := utf8.DecodeRuneInString(typ[end:])
		if !isIdentRune(r) && r != '.' {
			break
		}
		end += size
	}
	name := typ[:end]
	if i := strings.LastIndexByte(name, '.'); i >= 0 {
		name = name[i+1:]
	}
	return strings.ToLower(name)
}

// blockOpener matches the start of a Class, Interface or Type block.
var blockOpener = regexp.MustCompile(`(?i)^(?:(?:public|private|protected|friend|shared|mustinherit|notinheritable|abstract|partial)\s+)*(class|interface|type)\s+([\p{L}_][\p{L}\p{Nd}_]*)`)

// blockCloser matches the end of a Class, Interface or Type block.
var blockCloser = regexp.MustCompile(`(?i)^end\s+(?:class|interface|type)\b`)

// enclosingTypeName returns the name of the innermost Class, Interface or
// Type block that contains a 1-based line, by scanning the lines before it.
func enclosingTypeName(text string, line int) string {
	var stack []string
	start := 0
	for n := 1; n <= line && start <= len(text); n++ {
		trimmed := strings.TrimSpace(text[start:lineEnd(text, start)])
		if m := blockOpener.FindStringSubmatch(trimmed); m != nil {
			stack = append(stack, m[2])
		} else if blockCloser.MatchString(trimmed) && len(stack) > 0 {
			stack = stack[:len(stack)-1]
		}
		next, ok := nextLine(text, start)
		if !ok {
			break
		}
		start = next
	}
	if len(stack) == 0 {
		return ""
	}
	return stack[len(stack)-1]
}

// ownerOf returns the type declaration whose members a qualifier names: the
// type of the variable before the dot, the type itself, or the block that
// encloses Me and MyBase.
func (s *snapshot) ownerOf(id int, text string, qualifierStart, qualifierEnd, line int) (int, bool) {
	if s.index == nil {
		return 0, false
	}
	qualifier := text[qualifierStart:qualifierEnd]
	switch strings.ToLower(qualifier) {
	case "me", "mybase":
		if t, ok := s.typeDecl(enclosingTypeName(text, line)); ok {
			return t.ID, true
		}
		return 0, false
	}
	_, col := lineColAt(text, qualifierStart)
	if declID, ok := s.declAt(id, line, col); ok && declID < len(s.index.Decls) {
		d := s.index.Decls[declID]
		if isTypeKind(d.Kind) {
			return declID, true
		}
		if t, ok := s.typeDecl(baseTypeName(d.Type)); ok {
			return t.ID, true
		}
	}
	if t, ok := s.typeDecl(strings.TrimRight(qualifier, "$%!#&")); ok {
		return t.ID, true
	}
	return 0, false
}

// ---- completion ----

// completion returns the candidates at a byte offset of the text of file id.
func (s *snapshot) completion(id int, text string, offset int) CompletionList {
	qb := s.dialect(id) == source.DialectQB
	prefixStart := wordStart(text, offset, qb)
	prefix := strings.ToLower(text[prefixStart:offset])
	var items []CompletionItem
	if dot := prefixStart - 1; dot >= 0 && text[dot] == '.' {
		start := wordStart(text, dot, qb)
		if start < dot && !startsWithDigit(text, start) {
			line, _ := lineColAt(text, start)
			if owner, ok := s.ownerOf(id, text, start, dot, line); ok {
				items = s.declItems(s.membersOf(owner), prefix, "0")
			}
		}
	} else {
		items = s.scopeItems(id, prefix)
	}
	sort.SliceStable(items, func(i, j int) bool { return items[i].SortText < items[j].SortText })
	incomplete := len(items) > maxCompletionItems
	if incomplete {
		items = items[:maxCompletionItems]
	}
	return CompletionList{IsIncomplete: incomplete, Items: items}
}

// startsWithDigit reports whether the byte at offset starts a decimal digit.
func startsWithDigit(text string, offset int) bool {
	r, _ := utf8.DecodeRuneInString(text[offset:])
	return r >= '0' && r <= '9'
}

// scopeItems returns the project symbols, builtins and keywords that start
// with prefix.
func (s *snapshot) scopeItems(id int, prefix string) []CompletionItem {
	items := []CompletionItem{}
	seen := map[string]bool{}
	add := func(item CompletionItem) {
		key := strings.ToLower(item.Label)
		if seen[key] || !strings.HasPrefix(key, prefix) {
			return
		}
		seen[key] = true
		items = append(items, item)
	}
	if s.index != nil {
		for _, d := range s.index.Decls {
			add(declItem(d, "0"))
		}
	}
	qb := s.dialect(id) == source.DialectQB
	for _, b := range builtins.All {
		if b.QBOnly && !qb {
			continue
		}
		for _, name := range append([]string{b.Name}, b.Aliases...) {
			if isIdentName(name, qb) {
				add(builtinItem(b, name))
			}
		}
	}
	for _, keyword := range lexer.KeywordsForDialect(qb) {
		add(CompletionItem{Label: keyword, Kind: completionKeyword, SortText: "2" + strings.ToLower(keyword)})
	}
	if !qb {
		for _, name := range []string{"Char", "Date", "Decimal", "UInteger", "ULong", "Task", "IEnumerable"} {
			add(CompletionItem{Label: name, Kind: completionKeyword, SortText: "2" + strings.ToLower(name)})
		}
	}
	return items
}

// declItems converts the declarations that start with prefix.
func (s *snapshot) declItems(decls []sema.IndexDecl, prefix, rank string) []CompletionItem {
	out := []CompletionItem{}
	for _, d := range decls {
		if strings.HasPrefix(strings.ToLower(d.Name), prefix) {
			out = append(out, declItem(d, rank))
		}
	}
	return out
}

// dialect returns the dialect of file id.
func (s *snapshot) dialect(id int) source.Dialect {
	if f := s.fs.File(id); f != nil {
		return f.Dialect
	}
	return source.DialectModern
}

// declItem converts one declaration.
func declItem(d sema.IndexDecl, rank string) CompletionItem {
	item := CompletionItem{Label: d.Name, Kind: completionKind(d.Kind), SortText: rank + strings.ToLower(d.Name)}
	item.Detail = d.Kind
	if d.Type != "" {
		item.Detail += " As " + d.Type
	}
	if d.Doc != "" {
		item.Documentation = &MarkupContent{Kind: "markdown", Value: d.Doc}
	}
	return item
}

// builtinItem converts one builtin name or alias.
func builtinItem(b *builtins.Builtin, label string) CompletionItem {
	item := CompletionItem{Label: label, Kind: completionBuiltinKind(b.Kind), SortText: "1" + strings.ToLower(label)}
	if sigs := reference.SignatureLabels(b); len(sigs) > 0 {
		item.Detail = sigs[0]
	}
	if label != b.Name {
		item.Detail += " (alias of " + b.Name + ")"
	}
	if b.DocEN != "" {
		item.Documentation = &MarkupContent{Kind: "markdown", Value: builtinDoc(b)}
	}
	return item
}

// completionKind maps a declaration kind to an LSP completion kind.
func completionKind(kind string) int {
	switch kind {
	case "constant":
		return completionConstant
	case "sub", "function":
		return completionFunction
	case "type":
		return completionStruct
	case "class":
		return completionClass
	case "interface":
		return completionInterface
	case "enum":
		return completionEnum
	case "field":
		return completionField
	case "method":
		return completionMethod
	case "property":
		return completionProperty
	}
	return completionVariable
}

// completionBuiltinKind maps a builtin kind to an LSP completion kind.
func completionBuiltinKind(kind builtins.Kind) int {
	if kind == builtins.ConstKind {
		return completionConstant
	}
	return completionFunction
}

// symbolKind maps a declaration kind to an LSP document symbol kind.
func symbolKind(kind string) int {
	switch kind {
	case "constant":
		return symbolConstant
	case "sub", "function":
		return symbolFunction
	case "type":
		return symbolStruct
	case "class":
		return symbolClass
	case "interface":
		return symbolInterface
	case "enum":
		return symbolEnum
	case "field":
		return symbolField
	case "method":
		return symbolMethod
	case "property":
		return symbolProperty
	case "label":
		return symbolKey
	}
	return symbolVariable
}

// ---- hover, definition, references, outline ----

// hover returns the hover of the identifier at a byte offset, or nil.
func (s *snapshot) hover(id int, text string, offset int) *Hover {
	start, end := wordAt(text, offset, s.dialect(id) == source.DialectQB)
	if start == end {
		return nil
	}
	word := text[start:end]
	wordRange := rangeOfOffsets(text, start, end)
	line, col := lineColAt(text, start)
	if declID, ok := s.declAt(id, line, col); ok && declID < len(s.index.Decls) {
		return &Hover{Contents: MarkupContent{Kind: "markdown", Value: s.declDoc(s.index.Decls[declID])}, Range: &wordRange}
	}
	if b := builtins.Lookup(word); b != nil {
		return &Hover{Contents: MarkupContent{Kind: "markdown", Value: builtinDoc(b)}, Range: &wordRange}
	}
	return nil
}

// declDoc renders the hover text of a declaration.
func (s *snapshot) declDoc(d sema.IndexDecl) string {
	var b strings.Builder
	b.WriteString("```wasbas\n")
	b.WriteString(d.Name)
	if d.Type != "" {
		b.WriteString(" As " + d.Type)
	}
	b.WriteString("\n```\n")
	fmt.Fprintf(&b, "%s · %s:%d", d.Kind, s.fs.Path(d.Span.Start.File), d.Span.Start.Line)
	if d.Doc != "" {
		b.WriteString("\n\n" + d.Doc)
	}
	return b.String()
}

// builtinDoc renders the hover text of a builtin.
func builtinDoc(b *builtins.Builtin) string {
	var out strings.Builder
	sigs := reference.SignatureLabels(b)
	if len(sigs) == 0 {
		sigs = []string{b.Name}
	}
	out.WriteString("```wasbas\n" + strings.Join(sigs, "\n") + "\n```\n")
	out.WriteString(b.Category)
	if len(b.Aliases) > 0 {
		out.WriteString(" · also " + strings.Join(b.Aliases, ", "))
	}
	if b.DocEN != "" {
		out.WriteString("\n\n" + b.DocEN)
	}
	if b.Example != "" {
		out.WriteString("\n\n```wasbas\n" + b.Example + "\n```")
	}
	return out.String()
}

// definition returns the location of the declaration the identifier at a byte
// offset refers to, or nil.
func (s *snapshot) definition(id int, text string, offset int) *Location {
	declID, ok := s.declarationAt(id, text, offset)
	if !ok {
		return nil
	}
	d := s.index.Decls[declID]
	uri, ok := s.uris[d.Span.Start.File]
	if !ok {
		return nil
	}
	return &Location{URI: uri, Range: rangeOf(d.Span)}
}

// declarationAt returns the declaration index of the identifier at a byte offset.
func (s *snapshot) declarationAt(id int, text string, offset int) (int, bool) {
	start, end := wordAt(text, offset, s.dialect(id) == source.DialectQB)
	if start == end || s.index == nil {
		return 0, false
	}
	line, col := lineColAt(text, start)
	declID, ok := s.declAt(id, line, col)
	if !ok || declID >= len(s.index.Decls) {
		return 0, false
	}
	return declID, true
}

// references returns the locations of the declaration the identifier at a byte
// offset refers to and of every use of it.
func (s *snapshot) references(id int, text string, offset int, includeDeclaration bool) []Location {
	out := []Location{}
	declID, ok := s.declarationAt(id, text, offset)
	if !ok {
		return out
	}
	d := s.index.Decls[declID]
	if includeDeclaration {
		if uri, ok := s.uris[d.Span.Start.File]; ok {
			out = append(out, Location{URI: uri, Range: rangeOf(d.Span)})
		}
	}
	for _, r := range s.index.Refs {
		if r.Decl != declID {
			continue
		}
		uri, ok := s.uris[r.Span.Start.File]
		if !ok {
			continue
		}
		out = append(out, Location{URI: uri, Range: rangeOf(r.Span)})
		if len(out) >= maxReferences {
			break
		}
	}
	return out
}

// documentSymbols returns the outline of file id: its declarations, with the
// members of a type and the locals of a procedure below their owner.
func (s *snapshot) documentSymbols(id int) []DocumentSymbol {
	out := []DocumentSymbol{}
	if s.index == nil {
		return out
	}
	children := map[int][]sema.IndexDecl{}
	var tops []sema.IndexDecl
	for _, d := range s.index.Decls {
		if d.Span.Start.File != id {
			continue
		}
		if d.Container >= 0 && d.Container < len(s.index.Decls) && d.Container != d.ID &&
			s.index.Decls[d.Container].Span.Start.File == id {
			children[d.Container] = append(children[d.Container], d)
			continue
		}
		tops = append(tops, d)
	}
	var build func(d sema.IndexDecl, depth int) DocumentSymbol
	build = func(d sema.IndexDecl, depth int) DocumentSymbol {
		selection := rangeOf(d.Span)
		sym := DocumentSymbol{
			Name:           d.Name,
			Detail:         d.Type,
			Kind:           symbolKind(d.Kind),
			Range:          selection,
			SelectionRange: selection,
		}
		if depth >= maxSymbolDepth {
			return sym
		}
		for _, child := range children[d.ID] {
			sym.Children = append(sym.Children, build(child, depth+1))
		}
		// The range of a symbol encloses its name and every child, as the
		// protocol requires; the selection range stays the name itself.
		for _, child := range sym.Children {
			sym.Range = unionRange(sym.Range, child.Range)
		}
		return sym
	}
	for _, d := range tops {
		out = append(out, build(d, 0))
	}
	return out
}

// unionRange returns the smallest range that covers a and b.
func unionRange(a, b Range) Range {
	out := a
	if before(b.Start, out.Start) {
		out.Start = b.Start
	}
	if before(out.End, b.End) {
		out.End = b.End
	}
	return out
}

// before reports whether position a lies before position b.
func before(a, b Position) bool {
	if a.Line != b.Line {
		return a.Line < b.Line
	}
	return a.Character < b.Character
}

// rangeOfOffsets returns the LSP range of a byte range in text.
func rangeOfOffsets(text string, start, end int) Range {
	line, col := lineColAt(text, start)
	endLine, endCol := lineColAt(text, end)
	return Range{
		Start: Position{Line: line - 1, Character: col - 1},
		End:   Position{Line: endLine - 1, Character: endCol - 1},
	}
}

// lineColAt returns the 1-based line and UTF-16 column of a byte offset.
func lineColAt(text string, offset int) (int, int) {
	if offset < 0 {
		offset = 0
	}
	if offset > len(text) {
		offset = len(text)
	}
	for offset > 0 && offset < len(text) && !utf8.RuneStart(text[offset]) {
		offset--
	}
	line, start := 1, 0
	for {
		next, ok := nextLine(text, start)
		if !ok || next > offset {
			break
		}
		line++
		start = next
	}
	return line, utf16Len(text[start:min(offset, lineEnd(text, start))]) + 1
}

// ---- formatting ----

// formattingEdits returns the edit that formats text with the WasBas
// formatter. A file with syntax errors, a QB file and an already formatted
// file give no edit.
func formattingEdits(path, text string) []TextEdit {
	res := format.Source(path, text)
	if !res.OK || !res.Changed {
		return []TextEdit{}
	}
	return []TextEdit{{Range: Range{Start: Position{}, End: endPosition(text)}, NewText: res.Text}}
}
