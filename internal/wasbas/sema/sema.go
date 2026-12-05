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
