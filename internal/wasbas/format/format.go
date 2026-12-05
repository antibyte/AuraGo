// Package format formats one WasBas source file (Part 0 section 4.3). It
// recomputes indentation, gives keywords and builtin names their canonical
// spelling, trims trailing whitespace and writes LF line ends with one final
// newline. It refuses input with syntax errors and re-lexes its own output.
package format

import (
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/lexer"
	"aurago/internal/wasbas/parser"
	"aurago/internal/wasbas/source"
)

// Result is the outcome of Source.
type Result struct {
	Text        string            // formatted text, or the input when !OK
	Changed     bool              // Text != input (after LF normalization of the input)
	OK          bool              // false: syntax errors or failed safety check; Text = input
	FileSet     *source.FileSet   // the file set the diagnostics refer to
	Diagnostics []diag.Diagnostic // lexer/parser errors when !OK (WB1xxx), or one WB9001 on a failed safety check
}

// Source formats one file. path is used only for diagnostics.
func Source(path, text string) Result {
	norm := normalizeNewlines(text)
	fs := source.NewFileSet()
	f := fs.Add(path, norm)
	file, ds := parser.ParseFile(f)
	if diag.HasErrors(ds) {
		return Result{Text: text, FileSet: fs, Diagnostics: ds}
	}
	toks, _ := lexer.Tokenize(f)
	return finish(path, text, norm, layout(norm, toks, declaredNames(file)), fs)
}

// finish runs the safety check (rule 6) on the formatted text out. On a mismatch
// the result keeps the input text and carries one WB9001.
func finish(path, text, norm, out string, fs *source.FileSet) Result {
	if !sameTokens(path, norm, out) {
		return Result{Text: text, FileSet: fs, Diagnostics: []diag.Diagnostic{diag.New("WB9001", source.Span{}, "detail", "format safety check")}}
	}
	return Result{Text: out, Changed: out != norm, OK: true, FileSet: fs}
}

// normalizeNewlines turns CRLF and lone CR into LF (rule 1).
func normalizeNewlines(s string) string {
	if !strings.Contains(s, "\r") {
		return s
	}
	return strings.ReplaceAll(strings.ReplaceAll(s, "\r\n", "\n"), "\r", "\n")
}

// declaredNames lists the lower-case names the file declares: variables,
// constants, parameters, procedures, TYPEs, fields and labels. Rule 4 leaves them
// as written even when they match a builtin.
func declaredNames(f *ast.File) map[string]bool {
	names := map[string]bool{}
	add := func(id *ast.Ident) {
		if id != nil {
			names[strings.ToLower(id.Name)] = true
		}
	}
	ast.Inspect(f, func(n ast.Node) bool {
		switch n := n.(type) {
		case *ast.DimVar:
			add(n.Name)
		case *ast.ConstItem:
			add(n.Name)
		case *ast.Param:
			add(n.Name)
		case *ast.ProcDecl:
			add(n.Name)
		case *ast.TypeDecl:
			add(n.Name)
		case *ast.FieldDecl:
			add(n.Name)
		case *ast.LabelStmt:
			names[strings.ToLower(n.Name)] = true
		}
		return true
	})
	return names
}
