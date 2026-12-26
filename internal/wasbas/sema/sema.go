// Package sema checks WasBas programs: scopes, declarations, expression types,
// calls, statements and flow warnings. It fills the Info side tables, the
// Program used by lowering and the symbol Index (Part 0 section 4.5).
package sema

import (
	"context"
	"encoding/json"
	"fmt"
	"sort"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/builtins"
	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/parser"
	"aurago/internal/wasbas/project"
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
	mod  *Module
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
	records      []*types.StructType
	typesOrdered bool
	opts         Options
	info         *Info
	prog         *Program
	diags        []diag.Diagnostic
	seen         map[diagKey]bool
	global       *scope
	cur          *Module
	ambiguous    []*Module
	procScope    *scope
	scope        *scope
	proc         *Proc
	typeSyms     map[string]*Symbol
	typeDecls    []typeDecl
	builtinSyms  map[*builtins.Builtin]*Symbol
	labelSyms    map[*ast.LabelStmt]*Symbol
	doneConsts   map[*ast.ConstStmt]bool
	globalUses   map[*Proc]map[*Symbol]bool
	byRefArgs    []byRefArg
	ctx          context.Context
	stopped      bool
	owner        types.Type   // class, interface or TYPE whose member body is checked
	stmtCall     bool         // the call being checked is a statement (its result is discarded)
	compound     bool         // the assignment being checked is compound (a property is read and written)
	classList    []*ClassInfo // classes in declaration order; Part C appends instances
	ifaceList    []*ifaceDecl
	enumList     []*enumDecl
	enumOf       map[*types.EnumType]*enumDecl

	// Part C state: the prelude (prelude.go), lambdas (lambdas.go) and
	// generic instances (generics.go).
	preludeState
	lambdaState
	genericState

	// Part E state: the Catch bodies being checked (exceptions.go).
	excState

	// P4b Part B state: DEF tables, QB parameter keys (qb_names.go).
	qbState

	// Thread state: the thread start being checked (threads.go).
	threadState

	// AI state: the Understand tool sets and record schemas (ai_calls.go).
	ai aiState
}

func newChecker(opts Options) *checker {
	c := &checker{opts: opts, info: newInfo(), seen: map[diagKey]bool{}}
	c.prog = &Program{DataLabels: map[*ast.LabelStmt]int{}, Options: opts, QBFiles: map[int]bool{}}
	c.prog.Main = &Proc{Sig: &types.Signature{Result: types.TVoid}, Labels: map[string]*ast.LabelStmt{}}
	c.global = newScope(nil, source.Span{})
	c.scope = c.global
	c.proc = c.prog.Main
	c.typeSyms = map[string]*Symbol{}
	c.builtinSyms = map[*builtins.Builtin]*Symbol{}
	c.labelSyms = map[*ast.LabelStmt]*Symbol{}
	c.doneConsts = map[*ast.ConstStmt]bool{}
	c.globalUses = map[*Proc]map[*Symbol]bool{}
	c.enumOf = map[*types.EnumType]*enumDecl{}
	c.prog.ClassInfo = map[*types.ClassType]*ClassInfo{}
	c.prog.ClassDecls = map[*ast.ClassDecl]*ClassInfo{}
	c.prog.Members = map[*types.Member]*MemberInfo{}
	return c
}

// Project limits checked by CheckProject (Part 0 section 4.2).
const (
	maxLineChars = 10000
)

// CheckSource = CheckProject(project.Single(path, text)) with opts overriding
// the manifest options.
func CheckSource(path, text string, opts Options) *Result {
	return checkProject(context.Background(), project.Single(path, text), &opts, true)
}

// CheckProject checks the project limits (WB5003-WB5005) and wasbas.json
// (WB6002-WB6004), then parses the entry file and
// checks it with the manifest options. Limit errors stop before parsing. The
// result is never nil, and its Diags include the parse diagnostics.
func CheckProject(p *project.Project) *Result {
	return checkProject(context.Background(), p, nil, true)
}

// CheckProjectContext is CheckProject with cooperative cancellation: the checker
// looks at ctx before parsing, before every top-level statement and before every
// procedure body. Once ctx has ended it stops, and the result's Diags hold WB5006
// (limit = the time the check ran; the compiler reports its own deadline instead).
func CheckProjectContext(ctx context.Context, p *project.Project) *Result {
	return checkProject(ctx, p, nil, true)
}

// CheckProjectNoIndex is CheckProjectContext without building the editor symbol Index.
// Callers that only compile IR or Wasm (not LSP or Check responses) skip sorting references.
func CheckProjectNoIndex(ctx context.Context, p *project.Project) *Result {
	return checkProject(ctx, p, nil, false)
}

func checkProject(ctx context.Context, p *project.Project, override *Options, withIndex bool) *Result {
	if p == nil {
		p = &project.Project{}
	}
	start := time.Now()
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
	if !stop && ctx.Err() == nil {
		files, ds = parseEntry(fs, p, ds)
	}
	res := check(ctx, start, fs, files, opts, withIndex)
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
	if n > project.MaxFiles {
		ds = append(ds, diag.New("WB5005", source.Span{}, "limit", strconv.Itoa(project.MaxFiles)))
	}
	if size > project.MaxSourceBytes {
		ds = append(ds, diag.New("WB5003", source.Span{}, "limit", strconv.Itoa(project.MaxSourceBytes)))
	}
	return ds
}

// manifestOptions validates wasbas.json and returns the options it selects:
// WB6002 for invalid JSON or an unknown dialect, WB6003 for unknown fields. The
// dialects are "qb", "modern" and its alias "default" (manifestDialect, CR-B3).
func manifestOptions(text string) (Options, []diag.Diagnostic) {
	opts := DefaultOptions()
	if len(text) > project.MaxManifestBytes {
		detail := fmt.Sprintf("wasbas.json is larger than %d bytes", project.MaxManifestBytes)
		return opts, []diag.Diagnostic{diag.New("WB6002", source.Span{}, "detail", detail)}
	}
	var m project.Manifest
	if err := json.Unmarshal([]byte(text), &m); err != nil {
		return opts, []diag.Diagnostic{diag.New("WB6002", source.Span{}, "detail", err.Error())}
	}
	var ds []diag.Diagnostic
	for _, field := range unknownFields(text) {
		ds = append(ds, diag.New("WB6003", source.Span{}, "field", field))
	}
	switch strings.ToLower(m.Dialect) {
	case "", "default", "modern", "qb":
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
		case "entry", "dialect", "backend":
			// wbapp validates the private backend definition separately.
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

// parseEntry adds the entry file to fs (as file 0) and parses it, then the
// modules it imports (loadImports). A missing entry is WB6004; a line longer than
// maxLineChars is WB5004 and skips parsing.
func parseEntry(fs *source.FileSet, p *project.Project, ds []diag.Diagnostic) ([]*ast.File, []diag.Diagnostic) {
	for _, pf := range p.Files {
		if p.Entry == "" || pf.Path != p.Entry {
			continue
		}
		f := fs.AddWithDialect(pf.Path, pf.Text, manifestDialect(p))
		if d, long := longLine(f); long {
			return nil, append(ds, d)
		}
		file, parseDiags := parser.ParseFile(f)
		return loadImports(fs, p, []*ast.File{file}, append(ds, parseDiags...))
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

// Check checks the program that starts at files[0] and the modules it imports
// (the other files) with opts as the base options; Option statements in the
// entry file override them.
func Check(fs *source.FileSet, files []*ast.File, opts Options) *Result {
	return check(context.Background(), time.Now(), fs, files, opts, true)
}

// check is Check under ctx; a check that stopped early reports WB5006. The
// prelude files it parsed follow the user files in Result.Files (file-set
// order).
func check(ctx context.Context, start time.Time, fs *source.FileSet, files []*ast.File, opts Options, withIndex bool) *Result {
	c := newChecker(opts)
	c.ctx = ctx
	c.fs = fs
	if !c.cancelled() && len(files) > 0 && files[0] != nil {
		c.checkModules(files)
		c.stmtLineFlags()
	}
	if c.stopped {
		c.diags = append(c.diags, cancelDiag(start))
	}
	diag.Sort(c.diags)
	var ix *Index
	if withIndex {
		ix = buildIndex(c)
	}
	return &Result{FileSet: fs, Files: c.withPrelude(files), Info: c.info, Program: c.prog, Index: ix, Diags: c.diags}
}

// cancelled reports whether the check context has ended, and remembers it.
func (c *checker) cancelled() bool {
	if !c.stopped && c.ctx != nil && c.ctx.Err() != nil {
		c.stopped = true
	}
	return c.stopped
}

// cancelDiag is the WB5006 of a stopped check; limit is the time it ran.
func cancelDiag(start time.Time) diag.Diagnostic {
	return diag.New("WB5006", source.Span{}, "limit", strconv.FormatInt(time.Since(start).Milliseconds(), 10))
}

// checkModules checks the entry file (files[0]) and the modules it imports. Every
// phase runs over all modules in initialization order, each in its own scope, so
// a module sees the finished declarations of its imports; the top-level
// statements of the modules form Main.Body in that order, the entry last. The
// phases (Part B contract C5): type names (TYPEs, classes, interfaces, enums),
// top-level constants, enum values, TYPE fields, class bases, module procedures,
// members, labels, module bodies, procedure bodies (procedures appended while
// checking are checked too), class ids, finishers.
func (c *checker) checkModules(files []*ast.File) {
	mods := c.buildModules(files)
	mods = append(c.preludeModules(files), mods...)
	entry := mods[len(mods)-1]
	f := entry.File
	c.applyOptions(f.Body)
	c.qbModules(mods)
	main := c.prog.Main
	c.prog.Modules = mods
	for _, m := range mods {
		main.Body = append(main.Body, m.body...)
	}
	c.enter(entry)
	c.collectData(f)
	for _, m := range mods[:len(mods)-1] {
		c.collectData(m.File)
	}
	for _, m := range mods {
		c.enter(m)
		c.declareTypes(m.File.Body)
		c.declareClasses(m.File.Body)
	}
	for _, m := range mods {
		c.enter(m)
		c.resolveDelegates(m.File.Body)
		c.topConsts(m.body)
	}
	c.enumValues()
	c.resolveFields()
	c.orderTypes()
	c.resolveBases()
	for _, m := range mods {
		c.enter(m)
		c.declareProcs(m.File.Body)
	}
	c.declareMembers()
	if c.cancelled() {
		return
	}
	c.enter(entry)
	c.collectLabels(main, main.Body, f.S)
	for _, p := range c.prog.Procs {
		c.collectLabels(p, p.Body, p.Decl.S)
	}
	for _, m := range mods {
		c.enter(m)
		for _, s := range m.body {
			if c.cancelled() {
				return
			}
			c.stmt(s)
		}
	}
	for i := 0; ; i++ {
		if i == len(c.prog.Procs) {
			c.linkGenericMethods()
			if i == len(c.prog.Procs) {
				break
			}
		}
		if c.cancelled() {
			return
		}
		p := c.prog.Procs[i]
		c.enter(p.Module)
		c.checkProc(p)
	}
	c.enter(entry)
	if c.cancelled() {
		return
	}
	c.publishGenericMethods()
	c.assignClassIDs()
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
// parameters (duplicates were reported when the signature was declared). A
// member body runs with its owner in c.owner, after the prologue; the body of
// a generic instance runs in its instance context (c.inst).
func (c *checker) checkProc(p *Proc) {
	c.inst = c.instOf[p]
	c.proc = p
	c.owner = p.Owner
	c.procScope = newScope(c.global, p.Decl.S)
	c.scope = c.procScope
	for _, ps := range p.Params {
		key := c.paramKey(ps)
		if c.scope.syms[key] == nil {
			c.scope.syms[key] = ps
		}
	}
	c.prologue(p)
	c.stmts(p.Body)
	c.scope = c.global
	c.procScope = nil
	c.proc = c.prog.Main
	c.owner = nil
	c.inst = nil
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

// report records a catalog diagnostic once per (code, position). Diagnostics
// inside prelude files and generic instances pass redirect first.
func (c *checker) report(code diag.Code, span source.Span, kv ...string) {
	if c.redirect(code, span, kv) {
		return
	}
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
