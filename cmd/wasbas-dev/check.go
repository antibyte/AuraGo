package main

import (
	"context"
	"fmt"
	"io"
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/compiler"
	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/lexer"
	"aurago/internal/wasbas/parser"
	"aurago/internal/wasbas/sema"
	"aurago/internal/wasbas/source"
)

func init() {
	register("check", "[--json] PATH", cmdCheck)
	register("dump", "[--tokens | --ast] PATH", cmdDump)
	register("ir", "[--level 0|1|2] [--profile debug|ide|release] [--passes LIST] [--func NAME] PATH", cmdIR)
}

// checkJSON is the `check --json` document.
type checkJSON struct {
	Diagnostics []diag.JSONDiagnostic `json:"diagnostics"`
	Index       sema.IndexJSON        `json:"index"`
}

func cmdCheck(args []string, stdout, stderr io.Writer) int {
	fl := newFlags("check", stderr)
	asJSON := fl.Bool("json", false, "print diagnostics and the symbol index as JSON")
	path, code := onePath(fl, args, stderr)
	if code != exitOK {
		return code
	}
	p, ok := loadProject(path, stderr)
	if !ok {
		return exitUsage
	}
	res := compiler.Check(context.Background(), p)
	if *asJSON {
		out := checkJSON{Diagnostics: make([]diag.JSONDiagnostic, 0, len(res.Diagnostics))}
		for _, d := range res.Diagnostics {
			out.Diagnostics = append(out.Diagnostics, diag.ToJSON(res.FileSet, d))
		}
		if res.Sema != nil && res.Sema.Index != nil {
			out.Index = res.Sema.Index.JSON(res.FileSet)
		}
		if out.Index.Decls == nil {
			out.Index.Decls = []sema.IndexDeclJSON{}
		}
		if out.Index.Refs == nil {
			out.Index.Refs = []sema.IndexRefJSON{}
		}
		if err := writeJSON(stdout, out); err != nil {
			fmt.Fprintf(stderr, "check: %v\n", err)
			return exitUsage
		}
	} else {
		printDiags(stdout, res.FileSet, res.Diagnostics)
	}
	if diag.HasErrors(res.Diagnostics) {
		return exitCompile
	}
	return exitOK
}

func cmdDump(args []string, stdout, stderr io.Writer) int {
	fl := newFlags("dump", stderr)
	tokens := fl.Bool("tokens", false, "print the token stream")
	asAST := fl.Bool("ast", false, "print the syntax tree (default)")
	path, code := onePath(fl, args, stderr)
	if code != exitOK {
		return code
	}
	if *tokens && *asAST {
		fmt.Fprintln(stderr, "dump: --tokens and --ast are exclusive")
		return exitUsage
	}
	p, ok := loadProject(path, stderr)
	if !ok {
		return exitUsage
	}
	entry, ok := entryFile(p)
	if !ok {
		fmt.Fprintf(stderr, "dump: %s has no entry .bas file\n", path)
		return exitUsage
	}
	fset := source.NewFileSet()
	f := fset.Add(entry.Path, entry.Text)
	var ds []diag.Diagnostic
	if *tokens {
		toks, tokDiags := lexer.Tokenize(f)
		ds = tokDiags
		text := lexer.FormatTokens(toks)
		if text != "" && !strings.HasSuffix(text, "\n") {
			text += "\n"
		}
		io.WriteString(stdout, text)
	} else {
		file, parseDiags := parser.ParseFile(f)
		ds = parseDiags
		if err := ast.Fprint(stdout, file); err != nil {
			fmt.Fprintf(stderr, "dump: %v\n", err)
			return exitUsage
		}
	}
	printDiags(stderr, fset, ds)
	if diag.HasErrors(ds) {
		return exitCompile
	}
	return exitOK
}

func cmdIR(args []string, stdout, stderr io.Writer) int {
	fl := newFlags("ir", stderr)
	level := fl.Int("level", 1, "IR level 0, 1 or 2")
	profileName := fl.String("profile", "ide", "profile for level 2: debug, ide or release")
	funcName := fl.String("func", "", "print only this function")
	passList := fl.String("passes", "", "optimizer pass list (see wasbas-dev passes)")
	path, code := onePath(fl, args, stderr)
	if code != exitOK {
		return code
	}
	lvl, prof, ok := levelAndProfile(*level, *profileName, stderr)
	if !ok {
		return exitUsage
	}
	copts, err := passFlag(*passList, lvl, prof)
	if err != nil {
		fmt.Fprintf(stderr, "ir: %v\n", err)
		return exitUsage
	}
	p, ok := loadProject(path, stderr)
	if !ok {
		return exitUsage
	}
	res := compiler.IRWith(context.Background(), p, lvl, prof, copts)
	printDiags(stderr, res.FileSet, res.Diagnostics)
	if res.Module == nil {
		return moduleExit(res.Diagnostics)
	}
	if *funcName == "" {
		io.WriteString(stdout, ir.Print(res.Module))
		return exitOK
	}
	f := res.Module.FuncByName(*funcName)
	if f == nil {
		fmt.Fprintf(stderr, "ir: no function %q\n", *funcName)
		return exitUsage
	}
	io.WriteString(stdout, ir.PrintFunc(res.Module, f))
	return exitOK
}
