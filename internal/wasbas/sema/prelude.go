package sema

import (
	"strconv"
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/parser"
	"aurago/internal/wasbas/prelude"
	"aurago/internal/wasbas/source"
	"aurago/internal/wasbas/types"
)

// The prelude (Part 0 P4a-8 and section 7). A prelude module is compiled when
// a user module mentions one of its Public names as an identifier (in any
// case); the exceptions module also when the program uses Try or Throw.
// Prelude modules come ahead of the user modules, with key "@prelude/<name>"
// and IR prefix "@<name>". Their Public declarations are found after the
// scopes, the module globals and the imports and before the builtins, so a
// user declaration of the same name wins. Prelude files stay out of the index;
// inside them only errors (a prelude bug) are reported.

// preludeKey starts the key of every prelude module.
const preludeKey = "@prelude/"

// preludeState is the prelude part of the checker.
type preludeState struct {
	fs           *source.FileSet
	preludeMods  []*Module
	preludeFiles []*ast.File
	preludeIDs   map[int]bool
}

// isPrelude reports whether m is a prelude module.
func (m *Module) isPrelude() bool { return m != nil && strings.HasPrefix(m.Key, preludeKey) }

// preludeModules scans the user files and returns the prelude modules they
// need, parsed, in prelude.Modules order. A needed prelude module that
// mentions another one pulls it in too. A QB user file needs every module
// with AnyQB (qb, P4b-20), and a module with Need bits is needed when some
// user file's QBNeeds has one of them (qbscreen, P4c). Names that start with
// "__" are reserved for the prelude: WB2001 in user code.
func (c *checker) preludeModules(files []*ast.File) []*Module {
	idents, exc := c.scanIdents(files, true)
	declared := declaredNames(files)
	qb, needs := hasQBFile(files), qbNeeds(files)
	if c.fs == nil {
		return nil
	}
	all := prelude.Modules()
	parsed := make([]*ast.File, len(all))
	for changed := true; changed; {
		changed = false
		for i, pm := range all {
			need := mentions(pm, idents, exc, declared) || (qb && pm.AnyQB) || needs&pm.Need != 0
			if parsed[i] != nil || !need {
				continue
			}
			f, ds := parser.ParseFile(c.fs.Add(pm.Path, pm.Text))
			for _, d := range ds {
				if d.Severity == diag.Error {
					c.diags = append(c.diags, d)
				}
			}
			parsed[i] = f
			if c.preludeIDs == nil {
				c.preludeIDs = map[int]bool{}
			}
			c.preludeIDs[f.Source.ID] = true
			c.preludeFiles = append(c.preludeFiles, f)
			own, _ := c.scanIdents([]*ast.File{f}, false)
			for k := range own {
				idents[k] = true
			}
			changed = true
		}
	}
	for i, pm := range all {
		f := parsed[i]
		if f == nil {
			continue
		}
		m := &Module{Name: pm.Name, Key: preludeKey + pm.Name, Prefix: "@" + pm.Name, Path: pm.Path, File: f, CallerLines: pm.CallerLines}
		m.global = newScope(nil, f.S)
		m.types = map[string]*Symbol{}
		m.body = c.preludeBody(m)
		c.preludeMods = append(c.preludeMods, m)
	}
	return c.preludeMods
}

// preludeBody is the module body of prelude module m without its generic
// class templates, so a program that only mentions a template name keeps its
// Main.Body unchanged.
func (c *checker) preludeBody(m *Module) []ast.Stmt {
	var body []ast.Stmt
	for _, s := range c.moduleBody(m) {
		if d, ok := s.(*ast.ClassDecl); ok && len(d.TypeParams) > 0 {
			continue
		}
		body = append(body, s)
	}
	return body
}

// scanIdents collects the case-folded identifiers of files and reports whether
// they use Try or Throw, or QB's On Error or Resume (P4b-16). In user files
// (user set) a name that starts with "__" is WB2001.
func (c *checker) scanIdents(files []*ast.File, user bool) (map[string]bool, bool) {
	idents := map[string]bool{}
	exc := false
	for _, f := range files {
		ast.Inspect(f, func(n ast.Node) bool {
			switch n := n.(type) {
			case *ast.Ident:
				idents[fold(n.Name)] = true
				if user && strings.HasPrefix(n.Name, "__") {
					c.report("WB2001", n.S, "name", n.Name)
				}
			case *ast.TryStmt, *ast.ThrowStmt, *ast.OnErrorStmt, *ast.ResumeStmt:
				exc = true
			case *ast.ThreadExpr, *ast.ThreadStmt:
				idents["thread"] = true
			case *ast.ForStmt:
				if n.Parallel {
					idents["thread"] = true
				}
			}
			return true
		})
	}
	return idents, exc
}

// mentions reports whether prelude module pm is needed: one of its Public
// names is among idents, or it is the exceptions module and exc is set. For
// the module ai only, a name that a user file declares itself (declared) is no
// mention, so a program's own variable "job" does not pull the module in.
func mentions(pm prelude.Module, idents map[string]bool, exc bool, declared map[string]bool) bool {
	if exc && pm.Name == "exceptions" {
		return true
	}
	for _, n := range pm.Names {
		if (pm.Name == "ai" || pm.Name == "llm") && declared[fold(n)] {
			continue
		}
		if idents[fold(n)] {
			return true
		}
	}
	return false
}

// declaredNames collects the case-folded names that the user files declare
// themselves: procedures, types, classes, interfaces, enums, constants,
// variables and fields at any level (H11 of the AI plan).
func declaredNames(files []*ast.File) map[string]bool {
	out := map[string]bool{}
	add := func(id *ast.Ident) {
		if id != nil {
			out[fold(id.Name)] = true
		}
	}
	for _, f := range files {
		ast.Inspect(f, func(n ast.Node) bool {
			switch n := n.(type) {
			case *ast.ProcDecl:
				add(n.Name)
			case *ast.TypeDecl:
				add(n.Name)
			case *ast.ClassDecl:
				add(n.Name)
			case *ast.InterfaceDecl:
				add(n.Name)
			case *ast.EnumDecl:
				add(n.Name)
			case *ast.ConstItem:
				add(n.Name)
			case *ast.DimVar:
				add(n.Name)
			case *ast.FieldDecl:
				add(n.Name)
			}
			return true
		})
	}
	return out
}

// hasQBFile reports a user file in the QB dialect; the program then needs the
// qb prelude module (P4b-20).
func hasQBFile(files []*ast.File) bool {
	for _, f := range files {
		if f != nil && f.Dialect == source.DialectQB {
			return true
		}
	}
	return false
}

// preludeSym finds a Public value declaration (procedure, variable or
// constant) of a prelude module other than the current one.
func (c *checker) preludeSym(key string) *Symbol {
	for _, m := range c.preludeMods {
		if m == c.cur {
			continue
		}
		if s := m.global.syms[key]; s != nil && s.Public && s.Module == m {
			return s
		}
	}
	return nil
}

// preludeType finds a Public type of a prelude module other than the current
// one.
func (c *checker) preludeType(key string) *Symbol {
	for _, m := range c.preludeMods {
		if m == c.cur {
			continue
		}
		if s := m.types[key]; s != nil && s.Public {
			return s
		}
	}
	return nil
}

// redirect filters a diagnostic before report records it; true drops it.
// Warnings are dropped inside prelude files, inside the generic instance being
// checked and anywhere inside a template, where only clones are checked.
// Inside an instance an error becomes WB2301 at the user's site (wrap).
func (c *checker) redirect(code diag.Code, span source.Span, kv []string) bool {
	e, _ := diag.Lookup(code)
	if e.Severity != diag.Error {
		return c.preludeIDs[span.Start.File] || c.inst != nil || c.inTemplate(span)
	}
	if c.inst == nil {
		return false
	}
	c.wrap(diag.New(code, span, kv...))
	return true
}

// hiddenSym reports the symbols that stay out of the index: those declared in
// a prelude file or inside a generic template (the symbols of instances).
func (c *checker) hiddenSym(sym *Symbol) bool {
	return c.preludeIDs[sym.Decl.Start.File] || c.inTemplate(sym.Decl)
}

// withPrelude returns the user files followed by the parsed prelude files,
// which is file-set order.
func (c *checker) withPrelude(files []*ast.File) []*ast.File {
	if len(c.preludeFiles) == 0 {
		return files
	}
	out := make([]*ast.File, 0, len(files)+len(c.preludeFiles))
	out = append(out, files...)
	return append(out, c.preludeFiles...)
}

// Intrinsics (Part 0 section 7.3). __Equals, __Hash and __Raise exist only in
// prelude files. User code gets WB2001 for every "__" name (scanIdents); other
// "__" names are plain names in prelude code. A call is recorded as
// Call{Kind: CallIntrinsic, Args, Result} under the CallExpr or the CallStmt,
// with Args in parameter order. This file sorts after the other Part C files,
// so its init prepends last and these handlers run first.

func init() {
	exprHandlers = append([]func(*checker, ast.Expr) (types.Type, bool){(*checker).intrinsicExpr}, exprHandlers...)
	stmtHandlers = append([]func(*checker, ast.Stmt) bool{(*checker).intrinsicStmt}, stmtHandlers...)
}

// intrinsics holds the parameter count and the result of each intrinsic, by
// case-folded name.
var intrinsics = map[string]struct {
	params int
	result types.Type
}{
	"__equals":     {2, types.TBoolean},
	"__errfile":    {1, types.TString},
	"__errline":    {1, types.TInteger},
	"__hash":       {1, types.TInteger},
	"__pixfill":    {4, types.TVoid},
	"__pixget":     {2, types.TInteger},
	"__pixnew":     {1, types.TString},
	"__pixpresent": {4, types.TVoid},
	"__pixset":     {3, types.TVoid},
	"__raise":      {1, types.TVoid},

	// The thread intrinsics (threads design section 4.4, contract C3).
	// __ParDecode has the type of its sample; the entry is a placeholder.
	"__parcores":    {0, types.TInteger},
	"__parspawn":    {0, types.TInteger},
	"__parpost":     {2, types.TVoid},
	"__parrecv":     {0, types.TString},
	"__parfrom":     {0, types.TInteger},
	"__parwait":     {1, types.TVoid},
	"__parkill":     {1, types.TVoid},
	"__parstat":     {2, types.TVoid},
	"__parencode":   {1, types.TString},
	"__pardecode":   {3, types.TVoid},
	"__parraise":    {3, types.TVoid},
	"__pardispatch": {1, types.TString},
	"__parfork":     {1, types.TLong},

	// The media intrinsics (AI and media plan 1, contract C3).
	"__mediapolygon":        {3, types.TVoid},
	"__mediaimagepixels":    {1, types.TString},
	"__mediasetimagepixels": {2, types.TVoid},
	"__mediasoundsamples":   {1, types.TString},
	"__mediamicsamples":     {1, types.TString},

	// The particle intrinsic (particles Part 0 contract B).
	"__partdraw": {9, types.TVoid},
	"__fxstamp":  {11, types.TVoid},

	// The AI intrinsics (AI plan 2, contract K4). __AiResult has the type of
	// its sample; the entry is a placeholder.
	"__aicomplete":   {2, types.TInteger},
	"__aillm":        {5, types.TString},
	"__aiembed":      {1, types.TInteger},
	"__aitranscribe": {2, types.TInteger},
	"__aidescribe":   {2, types.TInteger},
	"__aiwait":       {2, types.TVoid},
	"__aistate":      {1, types.TInteger},
	"__airaw":        {1, types.TString},
	"__aierror":      {1, types.TString},
	"__aicancel":     {1, types.TVoid},
	"__aifree":       {1, types.TVoid},
	"__aitools":      {1, types.TString},
	"__airun":        {2, types.TInteger},
	"__aischema":     {1, types.TString},
	"__airesult":     {3, types.TVoid},
}

// intrinsicExpr checks "__Name(args)" in an expression of a prelude file. Like
// objectExpr it reads and clears c.stmtCall.
func (c *checker) intrinsicExpr(e ast.Expr) (types.Type, bool) {
	call, ok := e.(*ast.CallExpr)
	if !ok {
		return nil, false
	}
	id, ok := call.Fun.(*ast.Ident)
	if !ok || !c.intrinsicName(id) {
		return nil, false
	}
	return c.intrinsic(call, id, call.Args, c.claimStmtCall()), true
}

// intrinsicStmt checks the statements "__Name args" and "__Name(args)" of a
// prelude file.
func (c *checker) intrinsicStmt(s ast.Stmt) bool {
	cs, ok := s.(*ast.CallStmt)
	if !ok || cs.Qual != nil || cs.Name == nil || !c.intrinsicName(cs.Name) {
		return false
	}
	c.intrinsic(cs, cs.Name, cs.Args, false)
	return true
}

// intrinsicName reports whether id names an intrinsic inside a prelude file.
// Instance clones keep the template's positions, so their calls qualify too.
func (c *checker) intrinsicName(id *ast.Ident) bool {
	_, ok := intrinsics[fold(id.Name)]
	return ok && c.preludeIDs[id.S.Start.File]
}

// intrinsic checks the call of intrinsic id and records it under node. A wrong
// argument count is WB2010. __Equals converts its second operand to the type of
// the first (change request 7). __Hash takes a number, Boolean, String or enum,
// else WB2103 with op "__Hash" (WB2301 inside an instance). __Raise takes an
// Integer and has no value: WB2005 when inExpr.
func (c *checker) intrinsic(node ast.Node, id *ast.Ident, args []ast.Expr, inExpr bool) types.Type {
	spec := intrinsics[fold(id.Name)]
	if len(args) != spec.params || countArgs(args) != len(args) {
		c.report("WB2010", id.S, "name", id.Name, "expected", strconv.Itoa(spec.params), "got", strconv.Itoa(countArgs(args)))
		c.exprs(args)
		return nil
	}
	var t types.Type
	ok := true
	if len(args) > 0 {
		t = c.expr(args[0])
		ok = !bad(t)
	}
	result := spec.result
	var dec *AiDecode
	switch fold(id.Name) {
	case "__equals":
		ok = c.coerce(args[1], c.expr(args[1]), t, ctxConvert) && ok
	case "__hash":
		if ok && !hashable(t) {
			c.report("WB2103", args[0].Span(), "op", "__Hash", "type", t.String())
			ok = false
		}
	case "__errline", "__errfile":
		// __ErrLine(e As Exception) and __ErrFile(e As Exception) (P4b section 6.5).
		if exc := c.exceptionClass(); exc != nil {
			ok = c.coerce(args[0], t, exc, ctxConvert) && ok
		} else {
			ok = false
		}
	case "__pixnew", "__pixget", "__pixset", "__pixfill", "__pixpresent":
		ok = c.pixArgs(fold(id.Name), args, t) && ok
	case "__parcores", "__parspawn", "__parrecv", "__parfrom":
	case "__parpost":
		ok = c.parArgs(args, t, types.TInteger, types.TString) && ok
	case "__parstat":
		ok = c.parArgs(args, t, types.TInteger, types.TInteger) && ok
	case "__parraise":
		ok = c.parArgs(args, t, types.TInteger, types.TInteger, types.TString) && ok
	case "__pardispatch":
		ok = c.parArgs(args, t, types.TString) && ok
	case "__parencode":
		ok = ok && c.parEncodeArg(args[0], t)
	case "__pardecode":
		// __ParDecode(sample As T, blob As String, pos As Integer) As T.
		ok = c.parArgs(args, t, t, types.TString, types.TInteger) && ok
		result = t
	case "__mediapolygon":
		ok = c.parArgs(args, t, types.TString, types.TInteger, types.TInteger) && ok
	case "__mediaimagepixels", "__mediasoundsamples", "__mediamicsamples":
		ok = c.parArgs(args, t, types.TInteger) && ok
	case "__mediasetimagepixels":
		ok = c.parArgs(args, t, types.TInteger, types.TString) && ok
	case "__fxstamp":
		ok = c.parArgs(args, t, types.TInteger, types.TInteger, types.TDouble, types.TDouble, types.TDouble, types.TDouble, types.TDouble, types.TDouble, types.TDouble, types.TInteger, types.TDouble) && ok
	case "__partdraw":
		ok = c.parArgs(args, t, types.TInteger, types.TDouble, types.TDouble, types.TDouble, types.TDouble, types.TInteger, types.TInteger, types.TDouble, types.TInteger) && ok
	case "__aillm":
		ok = c.parArgs(args, t, types.TString, types.TString, types.TString, types.TInteger, types.TDouble) && ok
	case "__aicomplete":
		ok = c.parArgs(args, t, types.TString, types.TString) && ok
	case "__aiembed":
		ok = c.parArgs(args, t, types.TString) && ok
	case "__aitranscribe", "__aidescribe":
		ok = c.parArgs(args, t, types.TInteger, types.TString) && ok
	case "__aiwait":
		ok = c.parArgs(args, t, types.TInteger, types.TInteger) && ok
	case "__airun":
		ok = c.parArgs(args, t, types.TInteger, types.TString) && ok
	case "__aistate", "__airaw", "__aierror", "__aicancel", "__aifree", "__aitools":
		ok = c.parArgs(args, t, types.TInteger) && ok
	case "__aischema":
		// __AiSchema(sample As T) As String: T is a record Type (WB2614).
		if ok {
			if dec = c.aiSample(args[0], t, true); dec == nil {
				ok = false
			}
		}
	case "__airesult":
		// __AiResult(sample As T, job As Integer, k As Integer) As T.
		ok = c.parArgs(args, t, t, types.TInteger, types.TInteger) && ok
		if ok {
			if dec = c.aiSample(args[0], t, false); dec == nil {
				ok = false
			}
		}
		result = t
	default:
		// __ParWait,__ParKill and __ParFork take one Integer.
		ok = c.coerce(args[0], t, types.TInteger, ctxConvert)
	}
	if !ok {
		return nil
	}
	n := len(args)
	c.info.Calls[node] = &Call{Kind: CallIntrinsic, Args: args, Defaults: make([]*types.ConstValue, n), ByRefOut: make([]bool, n), Result: result, Ai: dec}
	if inExpr && result.Kind() == types.Void {
		c.report("WB2005", id.S, "name", id.Name)
		return nil
	}
	return result
}

// parArgs converts the arguments of a thread intrinsic to want, in order. t is
// the type of args[0], already checked (nil when the intrinsic has no
// arguments or its first one failed).
func (c *checker) parArgs(args []ast.Expr, t types.Type, want ...types.Type) bool {
	ok := true
	for i, x := range args {
		xt := t
		if i > 0 {
			xt = c.expr(x)
		}
		if bad(xt) || bad(want[i]) {
			ok = false
			continue
		}
		ok = c.coerce(x, xt, want[i], ctxConvert) && ok
	}
	return ok
}

// parEncodeArg checks the argument of __ParEncode(v): any value type, but one
// that cannot be copied to a thread is WB2605 at the user's site (the
// instantiation inside an instance), not wrapped as WB2301.
func (c *checker) parEncodeArg(x ast.Expr, t types.Type) bool {
	if bad(t) || t.Kind() == types.Void {
		return false
	}
	if !c.copyable(t) {
		span := x.Span()
		if c.inst != nil {
			span = c.inst.root().site
		}
		c.add(diag.New("WB2605", span, "type", t.String()))
	}
	return true
}

// hashable reports whether __Hash takes a value of type t (Part 0 section 7.3).
func hashable(t types.Type) bool {
	switch t.Kind() {
	case types.Integer, types.Long, types.Single, types.Double, types.Boolean, types.String, types.Enum:
		return true
	}
	return false
}
