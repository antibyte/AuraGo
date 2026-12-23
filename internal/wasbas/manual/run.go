// Package manual checks the WasBas Handbook (handbook Part 0 section 10):
// RunExample runs one example of ui/wasbas-manual/examples.json on the
// interpreter, ExpectedNames lists every name the handbook must cover, and
// SourceHash recomputes the source hash that build.json records. The Node
// build (scripts/wasbas-manual/hash.mjs) computes the same hash.
package manual

import (
	"bytes"
	"context"
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"slices"
	"strconv"
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/builtins"
	"aurago/internal/wasbas/compiler"
	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/interp"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/lexer"
	"aurago/internal/wasbas/manual/manualdata"
	"aurago/internal/wasbas/parser"
	"aurago/internal/wasbas/prelude"
	"aurago/internal/wasbas/project"
	"aurago/internal/wasbas/qbwords"
	"aurago/internal/wasbas/service"
	"aurago/internal/wasbas/source"
)

// ExampleFile is one file of an example.
type ExampleFile struct {
	Name string `json:"name"`
	Text string `json:"text"`
}

// Example is one entry of examples.json (Part 0 section 6). Hold is the key
// script of the hold attribute (section 20.2 B5); RunExample passes it as
// interp.Options.KeyEvents.
type Example struct {
	ID           string          `json:"id"`
	Chapter      string          `json:"chapter"`
	Source       string          `json:"source"`
	Line         int             `json:"line"`
	Title        string          `json:"title"`
	Files        []ExampleFile   `json:"files"`
	Mode         string          `json:"mode"`
	Stdin        string          `json:"stdin"`
	Keys         string          `json:"keys"`
	Hold         []host.KeyEvent `json:"hold"`
	Frames       int             `json:"frames"`
	Output       *string         `json:"output"`
	Error        string          `json:"error"`
	RuntimeError int             `json:"runtimeError"`
	Image        string          `json:"image"`
}

// HashFile is one input file of the source hash: a path relative to the repo
// root with forward slashes, and the file's bytes as read from disk.
type HashFile struct {
	Path string
	Data []byte
}

// textExts are the extensions whose CR LF line ends become LF before hashing.
var textExts = map[string]bool{".md": true, ".json": true, ".svg": true, ".mjs": true, ".css": true, ".html": true}

// scriptExts are the hashed extensions directly in scripts/wasbas-manual.
var scriptExts = map[string]bool{".mjs": true, ".css": true, ".html": true}

// RepoRoot returns the nearest directory at or above the working directory
// that holds go.mod.
func RepoRoot() (string, error) {
	dir, err := os.Getwd()
	if err != nil {
		return "", err
	}
	for {
		if _, err := os.Stat(filepath.Join(dir, "go.mod")); err == nil {
			return dir, nil
		}
		parent := filepath.Dir(dir)
		if parent == dir {
			return "", errors.New("manual: no go.mod above the working directory")
		}
		dir = parent
	}
}

// LoadExamples reads the examples of an examples.json file.
func LoadExamples(path string) ([]Example, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return nil, err
	}
	var doc struct {
		Examples []Example `json:"examples"`
	}
	if err := json.Unmarshal(data, &doc); err != nil {
		return nil, fmt.Errorf("%s: %w", path, err)
	}
	return doc.Examples, nil
}

// AssetLoader loads "assets/<name>" from dir (documentation/wasbas-manual/assets).
func AssetLoader(dir string) host.AssetLoader {
	return func(p string) ([]byte, bool) {
		if !host.ValidAssetPath(p) {
			return nil, false
		}
		data, err := os.ReadFile(filepath.Join(dir, filepath.FromSlash(strings.TrimPrefix(p, "assets/"))))
		if err != nil {
			return nil, false
		}
		return data, true
	}
}

// RunExample checks one example as Part 0 section 10.1 describes: run and
// runtime-error compare the output (trailing newlines trimmed) when the
// example has one; graphics runs MaxFrames frames; error, no-run and fragment
// only compile or parse. The hold presses of run and graphics examples are the
// run's key script, interp.Options.KeyEvents, checked by
// service.ValidateKeyEvents as service.Run checks them (section 20.2 B5).
func RunExample(ctx context.Context, e Example, assets host.AssetLoader) error {
	files := make([]project.File, 0, len(e.Files))
	for _, f := range e.Files {
		files = append(files, project.File{Path: f.Name, Text: f.Text})
	}
	switch e.Mode {
	case "fragment":
		for _, f := range e.Files {
			fset := source.NewFileSet()
			_, ds := parser.ParseFile(fset.Add(f.Name, f.Text))
			if diag.HasErrors(ds) {
				return fmt.Errorf("the fragment does not parse:\n%s", formatDiags(fset, ds))
			}
		}
		return nil
	case "no-run", "error":
		res := compiler.Check(ctx, project.FromFiles(files))
		if e.Mode == "no-run" {
			if diag.HasErrors(res.Diagnostics) {
				return fmt.Errorf("does not compile:\n%s", formatDiags(res.FileSet, res.Diagnostics))
			}
			return nil
		}
		for _, d := range res.Diagnostics {
			if string(d.Code) == e.Error {
				return nil
			}
		}
		return fmt.Errorf("the checker does not report %s; it reports:\n%s", e.Error, formatDiags(res.FileSet, res.Diagnostics))
	case "run", "graphics", "runtime-error":
	default:
		return fmt.Errorf("unknown mode %q", e.Mode)
	}
	res := compiler.IR(ctx, project.FromFiles(files), ir.L1, ir.ProfileNone)
	if diag.HasErrors(res.Diagnostics) || res.Module == nil {
		return fmt.Errorf("does not compile:\n%s", formatDiags(res.FileSet, res.Diagnostics))
	}
	if err := service.ValidateKeyEvents(e.Hold); err != nil {
		return fmt.Errorf("hold: %w", err)
	}
	opts := interp.Options{Stdin: stdinLines(e.Stdin), Keys: e.Keys, KeyEvents: e.Hold, Assets: assets}
	if e.Mode == "graphics" {
		opts.MaxFrames = e.Frames
	}
	r := interp.Run(ctx, res.Module, opts)
	switch e.Mode {
	case "run":
		if r.Stop != interp.StopDone || r.Error != nil {
			return fmt.Errorf("want a normal end, got %s", describeStop(r))
		}
	case "graphics":
		if (r.Stop != interp.StopDone && r.Stop != interp.StopFrameLimit) || r.Error != nil {
			return fmt.Errorf("want done or frame_limit, got %s", describeStop(r))
		}
		return nil
	case "runtime-error":
		if r.Stop != interp.StopError || r.Error == nil || r.Error.Number != e.RuntimeError {
			return fmt.Errorf("want runtime error %d, got %s", e.RuntimeError, describeStop(r))
		}
	}
	if e.Output != nil {
		got, want := strings.TrimRight(r.Stdout, "\n"), strings.TrimRight(*e.Output, "\n")
		if got != want {
			return fmt.Errorf("output differs\n--- got ---\n%s\n--- want ---\n%s", got, want)
		}
	}
	return nil
}

// stdinLines splits the stdin attribute at "\n"; an empty text gives nil.
func stdinLines(text string) []string {
	if text == "" {
		return nil
	}
	return strings.Split(text, "\n")
}

// describeStop summarizes how a run ended.
func describeStop(r interp.Result) string {
	s := "stop " + string(r.Stop)
	if r.Error != nil {
		s += fmt.Sprintf(", runtime error %d at line %d: %s", r.Error.Number, r.Error.Line, r.Error.Message)
	}
	if r.Internal != "" {
		s += ", internal: " + r.Internal
	}
	return s
}

// formatDiags renders diagnostics one per line.
func formatDiags(fset *source.FileSet, ds []diag.Diagnostic) string {
	if len(ds) == 0 {
		return "(no diagnostics)"
	}
	lines := make([]string, 0, len(ds))
	for _, d := range ds {
		if fset == nil {
			lines = append(lines, d.Severity.String()+" "+string(d.Code)+": "+d.Message)
			continue
		}
		lines = append(lines, diag.Format(fset, d))
	}
	return strings.Join(lines, "\n")
}

// extOf returns the lower-case extension of the last path segment, "" without one.
func extOf(rel string) string {
	base := rel[strings.LastIndexByte(rel, '/')+1:]
	dot := strings.LastIndexByte(base, '.')
	if dot <= 0 {
		return ""
	}
	return strings.ToLower(base[dot:])
}

// NormalizeContent turns CR LF into LF for .md, .json, .svg, .mjs, .css and
// .html files and returns other files unchanged.
func NormalizeContent(rel string, data []byte) []byte {
	if !textExts[extOf(rel)] {
		return data
	}
	return bytes.ReplaceAll(data, []byte("\r\n"), []byte("\n"))
}

// HashInput builds the hashed stream: for each file sorted by path,
// path NUL content NUL; then "reference" NUL reference NUL "diagnostics" NUL
// diagnostics NUL.
func HashInput(files []HashFile, reference, diagnostics []byte) []byte {
	sorted := slices.Clone(files)
	slices.SortFunc(sorted, func(a, b HashFile) int { return strings.Compare(a.Path, b.Path) })
	var buf bytes.Buffer
	for _, f := range sorted {
		buf.WriteString(f.Path)
		buf.WriteByte(0)
		buf.Write(NormalizeContent(f.Path, f.Data))
		buf.WriteByte(0)
	}
	buf.WriteString("reference\x00")
	buf.Write(reference)
	buf.WriteByte(0)
	buf.WriteString("diagnostics\x00")
	buf.Write(diagnostics)
	buf.WriteByte(0)
	return buf.Bytes()
}

// HashedFiles reads every hashed file: all files under
// documentation/wasbas-manual, the .mjs, .css and .html files directly in
// scripts/wasbas-manual, and ui/css/wasbas-manual-content.css when it exists.
func HashedFiles(root string) ([]HashFile, error) {
	var out []HashFile
	add := func(rel string) error {
		data, err := os.ReadFile(filepath.Join(root, filepath.FromSlash(rel)))
		if err != nil {
			return err
		}
		out = append(out, HashFile{Path: rel, Data: data})
		return nil
	}
	srcDir := filepath.Join(root, "documentation", "wasbas-manual")
	if info, err := os.Stat(srcDir); err == nil && info.IsDir() {
		walkErr := filepath.WalkDir(srcDir, func(p string, d fs.DirEntry, err error) error {
			if err != nil {
				return err
			}
			if !d.Type().IsRegular() {
				return nil
			}
			rel, err := filepath.Rel(root, p)
			if err != nil {
				return err
			}
			return add(filepath.ToSlash(rel))
		})
		if walkErr != nil {
			return nil, walkErr
		}
	}
	entries, err := os.ReadDir(filepath.Join(root, "scripts", "wasbas-manual"))
	if err != nil {
		return nil, err
	}
	for _, e := range entries {
		if e.Type().IsRegular() && scriptExts[extOf(e.Name())] {
			if err := add("scripts/wasbas-manual/" + e.Name()); err != nil {
				return nil, err
			}
		}
	}
	if info, err := os.Stat(filepath.Join(root, "ui", "css", "wasbas-manual-content.css")); err == nil && info.Mode().IsRegular() {
		if err := add("ui/css/wasbas-manual-content.css"); err != nil {
			return nil, err
		}
	}
	return out, nil
}

// SourceHash is the hex SHA-256 that build.json records as sourceHash.
func SourceHash(root string) (string, error) {
	files, err := HashedFiles(root)
	if err != nil {
		return "", err
	}
	diagJSON, err := manualdata.DiagnosticsJSON()
	if err != nil {
		return "", err
	}
	sum := sha256.Sum256(HashInput(files, manualdata.ReferenceJSON(), diagJSON))
	return hex.EncodeToString(sum[:]), nil
}

// FileSHA256 is the hex SHA-256 of a file's bytes.
func FileSHA256(path string) (string, error) {
	data, err := os.ReadFile(path)
	if err != nil {
		return "", err
	}
	sum := sha256.Sum256(data)
	return hex.EncodeToString(sum[:]), nil
}

// ExpectedNames lists, sorted and lower case, every name the handbook must
// cover: keywords, builtin names, reference types, diagnostic codes ("wb1020"),
// runtime errors ("rt9"), the QB statement words (qbwords.Statements, P4b)
// and the public prelude types and members.
func ExpectedNames() ([]string, error) {
	set := map[string]bool{}
	for _, k := range lexer.Keywords() {
		set[strings.ToLower(k)] = true
	}
	for _, b := range builtins.All {
		set[strings.ToLower(b.Name)] = true
	}
	var ref struct {
		Types []string `json:"types"`
	}
	if err := json.Unmarshal(manualdata.ReferenceJSON(), &ref); err != nil {
		return nil, err
	}
	for _, name := range ref.Types {
		set[strings.ToLower(name)] = true
	}
	for _, e := range diag.Catalog {
		set[strings.ToLower(string(e.Code))] = true
	}
	for _, n := range manualdata.RuntimeErrors {
		set["rt"+strconv.Itoa(n)] = true
	}
	for _, w := range qbwords.Statements() {
		set[w] = true
	}
	names, err := PreludeNames()
	if err != nil {
		return nil, err
	}
	for _, n := range names {
		set[n] = true
	}
	out := make([]string, 0, len(set))
	for n := range set {
		out = append(out, n)
	}
	slices.Sort(out)
	return out, nil
}

// PreludeNames lists the public prelude classes, interfaces and TYPEs in lower
// case, each followed by "<name>.<member>" for its documented members
// (CR-M1-2).
func PreludeNames() ([]string, error) {
	var out []string
	for _, m := range prelude.Modules() {
		fset := source.NewFileSet()
		file, ds := parser.ParseFile(fset.Add(m.Path, m.Text))
		if diag.HasErrors(ds) || file == nil {
			return nil, fmt.Errorf("prelude %s does not parse:\n%s", m.Path, formatDiags(fset, ds))
		}
		for _, st := range file.Body {
			switch d := st.(type) {
			case *ast.ClassDecl:
				if d.Public && d.Name != nil {
					out = appendType(out, d.Name.Name, publicMembers(nil, d.Members, false))
				}
			case *ast.InterfaceDecl:
				if d.Public && d.Name != nil {
					out = appendType(out, d.Name.Name, publicMembers(nil, d.Members, true))
				}
			case *ast.TypeDecl:
				if d.Public && d.Name != nil {
					out = appendType(out, d.Name.Name, publicMembers(d.Fields, d.Members, true))
				}
			}
		}
	}
	return out, nil
}

// appendType adds the lower-case type name and "<type>.<member>" names.
func appendType(out []string, name string, members []string) []string {
	lower := strings.ToLower(name)
	out = append(out, lower)
	for _, m := range members {
		// Reserved prelude names are rejected in user code by scanIdents.
		if strings.HasPrefix(m, "__") {
			continue
		}
		out = append(out, lower+"."+strings.ToLower(m))
	}
	return out
}

// publicMembers lists the documented members: fields when fieldsPublic or
// declared Public (class fields default to Private), subs, functions and
// properties unless Private or Protected, never operators.
func publicMembers(fields []*ast.FieldDecl, members []ast.Stmt, fieldsPublic bool) []string {
	visible := func(a ast.Access) bool { return a == ast.AccessDefault || a == ast.AccessPublic }
	var out []string
	addField := func(f *ast.FieldDecl) {
		if f.Name != nil && (fieldsPublic || f.Mods.Access == ast.AccessPublic) {
			out = append(out, f.Name.Name)
		}
	}
	for _, f := range fields {
		addField(f)
	}
	for _, m := range members {
		switch d := m.(type) {
		case *ast.FieldDecl:
			addField(d)
		case *ast.ProcDecl:
			if d.Name != nil && d.Operator == "" && visible(d.Mods.Access) {
				out = append(out, d.Name.Name)
			}
		case *ast.PropertyDecl:
			if d.Name != nil && visible(d.Mods.Access) {
				out = append(out, d.Name.Name)
			}
		}
	}
	return out
}
