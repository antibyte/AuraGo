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
	if f.Dialect == source.DialectQB {
		// P4b-3: a QB file comes back unchanged.
		return Result{Text: text, OK: true, FileSet: fs}
	}
	toks, _ := lexer.Tokenize(f)
	return finish(path, text, norm, layout(norm, toks, declaredNames(file), blockMarks(file)), fs)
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
// constants, parameters, procedures, TYPEs, fields, labels, classes,
// interfaces, enums and their members, properties, type parameters, and Catch
// and For Each variables. Rule 4 leaves them as written even when they match a
// builtin.
func declaredNames(f *ast.File) map[string]bool {
	names := map[string]bool{}
	add := func(ids ...*ast.Ident) {
		for _, id := range ids {
			if id != nil {
				names[strings.ToLower(id.Name)] = true
			}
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
			add(n.TypeParams...)
		case *ast.TypeDecl:
			add(n.Name)
		case *ast.FieldDecl:
			add(n.Name)
		case *ast.LabelStmt:
			names[strings.ToLower(n.Name)] = true
		case *ast.ClassDecl:
			add(n.Name)
			add(n.TypeParams...)
		case *ast.InterfaceDecl:
			add(n.Name)
		case *ast.EnumDecl:
			add(n.Name)
		case *ast.EnumMember:
			add(n.Name)
		case *ast.PropertyDecl:
			add(n.Name)
		case *ast.CatchClause:
			add(n.Var)
		case *ast.ForEachStmt:
			add(n.Var)
		}
		return true
	})
	return names
}

// marks holds what the layout takes from the parse, keyed by byte offset:
//   - flat: the first token of a Sub, Function or Property header without a
//     body (interface member, MustOverride, auto-property), which opens no
//     level;
//   - opens: a Get or Set accessor word, or the Sub or Function keyword of a
//     multi-line lambda, which opens one level.
type marks struct{ flat, opens map[int]bool }

// blockMarks collects the marks of f. Member declarations start at their
// first modifier word, accessors at Get or Set, and lambdas at Sub or Function.
func blockMarks(f *ast.File) marks {
	m := marks{flat: map[int]bool{}, opens: map[int]bool{}}
	ast.Inspect(f, func(n ast.Node) bool {
		switch n := n.(type) {
		case *ast.ProcDecl:
			if n.Abstract {
				m.flat[n.S.Start.Offset] = true
			}
		case *ast.PropertyDecl:
			if n.Get == nil && n.Set == nil {
				m.flat[n.S.Start.Offset] = true
			}
		case *ast.Accessor:
			m.opens[n.S.Start.Offset] = true
		case *ast.LambdaExpr:
			if n.Multi {
				m.opens[n.S.Start.Offset] = true
			}
		}
		return true
	})
	return m
}
