package sema

import (
	"path"
	"sort"
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/parser"
	"aurago/internal/wasbas/project"
	"aurago/internal/wasbas/source"
	"aurago/internal/wasbas/types"
)

// Module is one compiled .bas file (spec section 3.9). The entry module is the
// program; every other module is reached through Import. Name is the file name
// without extension, Prefix the IR name prefix ("" for the entry module).
type Module struct {
	Name       string
	Key        string
	Prefix     string
	Path       string
	File       *ast.File
	Entry      bool
	qualifiers map[string][]*Module
	parent     *Module
	children   map[string]*Module
	Imports    []*Module // direct imports in source order, without duplicates
	// Dialect is the file's dialect; Explicit is a QB file's own Option
	// Explicit (modern files: the program's); OptionBase is 0 or 1 (P4b).
	Dialect     source.Dialect
	Explicit    bool
	OptionBase  int
	CallerLines bool // a prelude module whose errors report the calling user statement (prelude.Module.CallerLines)

	global *scope
	types  map[string]*Symbol
	body   []ast.Stmt // top-level statements that run (no procedures, TYPEs or imports)
}

// moduleRoot is the directory of the entry file: the base of every import path.
func moduleRoot(entryPath string) string {
	if i := strings.LastIndex(entryPath, "/"); i >= 0 {
		return entryPath[:i]
	}
	return ""
}

// importTarget returns the import path as written ("Engine.Physics") and the
// project path it resolves to ("src/engine/physics.bas").
func importTarget(root string, segs []*ast.Ident) (name, expected string) {
	parts := make([]string, len(segs))
	lower := make([]string, len(segs))
	for i, s := range segs {
		parts[i] = s.Name
		lower[i] = strings.ToLower(s.Name)
	}
	expected = strings.Join(lower, "/") + ".bas"
	if root != "" {
		expected = root + "/" + expected
	}
	return strings.Join(parts, "."), expected
}

// topImports lists the Import statements at the top level of f.
func topImports(f *ast.File) []*ast.ImportStmt {
	var out []*ast.ImportStmt
	for _, s := range f.Body {
		if imp, ok := s.(*ast.ImportStmt); ok && len(imp.Path) > 0 {
			out = append(out, imp)
		}
	}
	return out
}

// loadImports parses every module reachable from files[0] by Import (depth
// first, in statement order) and appends it to files. A module that is not in
// the project is WB6005 at its Import; a module with a line over the limit is
// reported by longLine and not parsed.
func loadImports(fs *source.FileSet, p *project.Project, files []*ast.File, ds []diag.Diagnostic) ([]*ast.File, []diag.Diagnostic) {
	byPath := map[string]project.File{}
	for _, pf := range p.Files {
		if strings.HasSuffix(strings.ToLower(pf.Path), ".bas") {
			byPath[strings.ToLower(pf.Path)] = pf
		}
	}
	root := moduleRoot(p.Entry)
	loaded := map[string]*ast.File{strings.ToLower(p.Entry): files[0]}
	var visit func(*ast.File)
	visit = func(f *ast.File) {
		importScopes(f.Body, func(imp *ast.ImportStmt, scope []string) {
			name, expected := importTarget(root, imp.Path)
			parts := strings.Split(fold(name), ".")
			for i := len(scope); i >= 0; i-- {
				if namespacePath(f, append(scope[:i:i], parts...)) {
					return
				}
			}
			for i := len(imp.Path); i > 0; i-- {
				_, file := importTarget(root, imp.Path[:i])
				key := strings.ToLower(file)
				pf, ok := byPath[key]
				if !ok {
					continue
				}
				mf := loaded[key]
				if mf == nil {
					sf := fs.AddWithDialect(pf.Path, pf.Text, manifestDialect(p))
					if d, long := longLine(sf); long {
						ds = append(ds, d)
						return
					}
					var md []diag.Diagnostic
					mf, md = parser.ParseFile(sf)
					ds = append(ds, md...)
					files = append(files, mf)
					loaded[key] = mf
					visit(mf)
				}
				if namespacePath(mf, parts[i:]) {
					return
				}
				break
			}
			ds = append(ds, diag.New("WB6005", imp.S, "name", name, "path", expected))
		}, nil)
	}
	visit(files[0])
	return files, ds
}

// buildModules turns the parsed files into modules: it resolves the imports,
// reports cycles (WB4002) and statements that may not stand at the top level of
// a non-entry module (WB4003), and returns the modules that are reachable from
// the entry in initialization order (imports first, the entry last).
func (c *checker) buildModules(files []*ast.File) []*Module {
	files, namespaces := expandNamespaces(files)
	root := moduleRoot(files[0].Source.Path)
	all := make([]*Module, 0, len(files))
	byPath := map[string]*Module{}
	byFile := map[*ast.File]*Module{}
	for i, f := range files {
		base := path.Base(f.Source.Path)
		name := strings.TrimSuffix(base, path.Ext(base))
		m := &Module{Name: name, Key: strings.ToLower(name), Path: f.Source.Path, File: f, Entry: i == 0}
		m.global = newScope(nil, f.S)
		m.types = map[string]*Symbol{}
		all = append(all, m)
		byPath[strings.ToLower(f.Source.Path)] = m
		byFile[f] = m
	}
	for f, children := range namespaces {
		m := byFile[f]
		m.children = map[string]*Module{}
		for key, child := range children {
			m.children[key] = byFile[child]
			byFile[child].parent = m
		}
	}
	type edge struct {
		stmt      *ast.ImportStmt
		target    *Module
		namespace bool
	}
	edges := map[*Module][]edge{}
	for _, m := range all {
		keys := make([]string, 0, len(namespaces[m.File]))
		for key := range namespaces[m.File] {
			keys = append(keys, key)
		}
		sort.Strings(keys)
		for _, key := range keys {
			t := byFile[namespaces[m.File][key]]
			if t != nil {
				edges[m] = append(edges[m], edge{stmt: &ast.ImportStmt{Alias: &ast.Ident{Name: key}}, target: t, namespace: true})
			}
		}
		for _, imp := range topImports(m.File) {
			t := m.resolveImport(root, imp.Path, byPath)
			if t != nil {
				edges[m] = append(edges[m], edge{stmt: imp, target: t})
			}
		}
	}
	state := map[*Module]int{}
	var order, stack []*Module
	var visit func(m *Module)
	visit = func(m *Module) {
		state[m] = 1
		stack = append(stack, m)
		for _, e := range edges[m] {
			// An import of a nested namespace exposes only that scope but
			// initializes its source file, including enclosing declarations.
			dependency := e.target
			if !e.namespace && m.sourceModule() != e.target.sourceModule() {
				dependency = e.target.sourceModule()
			}
			switch state[dependency] {
			case 1:
				if m.sourceModule() == dependency.sourceModule() && (m.parent != nil || dependency.parent != nil) {
					break
				}
				names := make([]string, 0, len(stack)+1)
				for _, s := range stack {
					names = append(names, s.Key)
				}
				names = append(names, e.target.Key)
				c.report("WB4002", e.stmt.S, "cycle", strings.Join(names, " → "))
				continue
			case 0:
				visit(dependency)
			}
			key := e.target.Key
			if e.stmt.Alias != nil {
				key = fold(e.stmt.Alias.Name)
			}
			if m.qualifiers == nil {
				m.qualifiers = map[string][]*Module{}
			}
			if !containsModule(m.qualifiers[key], e.target) {
				m.qualifiers[key] = append(m.qualifiers[key], e.target)
			}
			if !e.namespace && !containsModule(m.Imports, e.target) {
				m.Imports = append(m.Imports, e.target)
			}
		}
		stack = stack[:len(stack)-1]
		state[m] = 2
		order = append(order, m)
	}
	visit(all[0])
	for _, m := range all {
		for ns := m.parent; ns != nil; ns = ns.parent {
			for _, imp := range ns.Imports {
				if imp != m && !containsModule(m.Imports, imp) {
					m.Imports = append(m.Imports, imp)
				}
			}
		}
	}
	setPrefixes(order, root)
	for _, m := range order {
		m.body = c.moduleBody(m)
	}
	return order
}

func containsModule(list []*Module, m *Module) bool {
	for _, x := range list {
		if x == m {
			return true
		}
	}
	return false
}

// setPrefixes names the IR prefix of every non-entry module: its lower-case name,
// or its dotted project path when two modules share a name.
func setPrefixes(mods []*Module, root string) {
	count := map[string]int{}
	for _, m := range mods {
		count[m.Key]++
	}
	for _, m := range mods {
		switch {
		case m.Entry:
		case count[m.Key] == 1:
			m.Prefix = m.Key
		default:
			rel := strings.TrimPrefix(strings.ToLower(m.Path), strings.ToLower(root)+"/")
			rel = strings.TrimSuffix(rel, ".bas")
			m.Prefix = strings.ReplaceAll(rel, "/", ".")
		}
	}
}

// moduleBody collects the top-level statements of m that run at start-up. The
// entry module keeps everything except procedures, TYPEs, interfaces, enums,
// imports, DEF and DECLARE statements and the OPTION statements of a QB file
// (CR-B8); any other module may only declare (WB4003). Class declarations
// stay: their Shared initializers run there.
func (c *checker) moduleBody(m *Module) []ast.Stmt {
	var body []ast.Stmt
	for _, s := range m.File.Body {
		switch s.(type) {
		case *ast.ProcDecl, *ast.TypeDecl, *ast.InterfaceDecl, *ast.EnumDecl, *ast.ImportStmt, *ast.DefTypeStmt, *ast.DeclareStmt:
			continue
		case *ast.OptionStmt:
			if m.File.Dialect == source.DialectQB {
				continue
			}
		}
		if !m.Entry {
			switch s.(type) {
			case *ast.DimStmt, *ast.ConstStmt, *ast.ClassDecl, *ast.BadStmt:
			default:
				c.report("WB4003", s.Span(), "module", m.Name)
				continue
			}
		}
		body = append(body, s)
	}
	return body
}

// enter makes m the module being checked.
func (c *checker) enter(m *Module) {
	c.cur = m
	c.global = m.global
	c.scope = m.global
	c.procScope = nil
	c.typeSyms = m.types
}

// importedSym finds name among the Public declarations of the modules the
// current module imports directly; from lists every module that has one.
func (c *checker) importedSym(key string) (*Symbol, []*Module) {
	var found *Symbol
	var from []*Module
	if c.cur == nil {
		return nil, nil
	}
	for ns := c.cur.parent; ns != nil; ns = ns.parent {
		if sym := ns.global.syms[key]; sym != nil && sym.Public {
			return sym, []*Module{ns}
		}
	}
	for _, m := range c.cur.Imports {
		if s := m.global.syms[key]; s != nil && s.Public && s.Module == m {
			if found == nil {
				found = s
			}
			from = append(from, m)
		}
	}
	return found, from
}

// userVisible reports whether name is declared in a visible scope or exported by
// an import; builtins do not count.
func (c *checker) userVisible(name string) bool {
	key := fold(name)
	for s := c.scope; s != nil; s = s.parent {
		if s.syms[key] != nil {
			return true
		}
	}
	sym, _ := c.importedSym(key)
	return sym != nil
}

func moduleNames(mods []*Module) string {
	names := make([]string, len(mods))
	for i, m := range mods {
		names[i] = m.Name
	}
	return strings.Join(names, ", ")
}

// modulesNamed lists the directly imported modules called name.
func (c *checker) modulesNamed(name string) []*Module {
	if c.cur == nil {
		return nil
	}
	root, path, nested := strings.Cut(fold(name), ".")
	for ns := c.cur; ns != nil; ns = ns.parent {
		mods := ns.qualifiers[root]
		if len(mods) == 0 {
			continue
		}
		if !nested {
			return mods
		}
		var result []*Module
		parts := strings.Split(path, ".")
		for _, m := range mods {
			if child := descend(m, parts); child != nil {
				result = append(result, child)
			}
		}
		return result
	}
	return nil
}

// qualifier resolves id as the module qualifier of "id.Member". ok is false when
// id is not a module name here (no such import, or a visible symbol of that name
// keeps its own meaning); m is nil after a WB2119 for two modules of that name.
func (c *checker) qualifier(id *ast.Ident) (m *Module, ok bool) {
	mods := c.modulesNamed(id.Name)
	if len(mods) == 0 || c.qualifierShadowed(id.Name) {
		return nil, false
	}
	if len(mods) > 1 {
		c.report("WB2119", id.S, "name", id.Name, "modules", moduleNames(mods))
		return nil, true
	}
	return mods[0], true
}

// member finds the Public declaration called sel in m: WB2120 if there is none,
// WB2121 if it is Private. It returns nil after an error.
func (c *checker) member(m *Module, sel *ast.Ident) *Symbol {
	sym := m.global.syms[fold(sel.Name)]
	if sym == nil || sym.Module != m {
		c.report("WB2120", sel.S, "module", m.Name, "name", sel.Name)
		return nil
	}
	if !sym.Public {
		c.report("WB2121", sel.S, "name", sel.Name, "module", m.Name)
		return nil
	}
	return sym
}

// qualifiedSym resolves "Mod.Name" at e. handled is false when e.X is no module
// qualifier (then e is a TYPE field access); sym is nil after an error.
func (c *checker) qualifiedSym(e *ast.SelectorExpr) (sym *Symbol, handled bool) {
	id := c.qualifierExpr(e.X)
	if id == nil || c.cur == nil {
		return nil, false
	}
	m, ok := c.qualifier(id)
	if !ok {
		return nil, false
	}
	if m == nil {
		return nil, true
	}
	if id.Suffix != 0 && !c.qbAt(id.S) {
		c.suffixError(id, "WB4001")
	}
	if e.Sel.Suffix != 0 && !c.qbAt(e.Sel.S) {
		c.suffixError(e.Sel, "WB4001")
	}
	sym = c.member(m, e.Sel)
	if sym != nil {
		c.info.Qualified[e] = sym
		c.info.Uses[e.Sel] = sym
	}
	return sym, true
}

// qualifiedValue types "Mod.Name" for a variable, constant or array.
func (c *checker) qualifiedValue(e *ast.SelectorExpr, sym *Symbol) types.Type {
	c.noteGlobalUse(sym)
	switch sym.Kind {
	case SymVar:
		c.use(sym)
		return sym.Type
	case SymConst:
		c.use(sym)
		if sym.Const == nil {
			return nil
		}
		c.info.Consts[e] = *sym.Const
		return sym.Type
	}
	c.internal(e.S, "no checker for a use of "+e.Sel.Name)
	return nil
}

// noteGlobalUse records that the current procedure touches a global (WB3204).
func (c *checker) noteGlobalUse(sym *Symbol) {
	if sym.Storage != StorageGlobal || c.proc == c.prog.Main {
		return
	}
	m := c.globalUses[c.proc]
	if m == nil {
		m = map[*Symbol]bool{}
		c.globalUses[c.proc] = m
	}
	m[sym] = true
}

// qualifiedCallStmt checks "Mod.Sub args" and "Call Mod.Sub(args)".
func (c *checker) qualifiedCallStmt(s *ast.CallStmt) {
	q, id := s.Qual, s.Name
	m, ok := c.qualifier(q)
	if !ok {
		if c.userVisible(q.Name) {
			c.report("WB2004", q.S, "name", q.Name+"."+id.Name)
		} else {
			c.report("WB2001", q.S, "name", q.Name)
		}
		c.exprs(s.Args)
		return
	}
	if m == nil {
		c.exprs(s.Args)
		return
	}
	sym := c.member(m, id)
	if sym == nil {
		c.exprs(s.Args)
		return
	}
	c.info.Uses[id] = sym
	if sym.Kind != SymProc {
		c.report("WB2004", id.S, "name", id.Name)
		c.exprs(s.Args)
		return
	}
	c.call(s, id, sym, s.Args, false)
}

// moduleType resolves a TYPE name through the current module, its imports and
// the qualifier. reported is true after a diagnostic.
func (c *checker) moduleType(tr *ast.TypeRef) (sym *Symbol, reported bool) {
	key := fold(tr.Name.Name)
	if tr.Qual != nil {
		m, ok := c.qualifier(tr.Qual)
		if !ok {
			c.report("WB2006", tr.Qual.S, "name", tr.Qual.Name+"."+tr.Name.Name)
			return nil, true
		}
		if m == nil {
			return nil, true
		}
		sym = m.types[key]
		switch {
		case sym == nil:
			c.report("WB2120", tr.Name.S, "module", m.Name, "name", tr.Name.Name)
			return nil, true
		case !sym.Public:
			c.report("WB2121", tr.Name.S, "name", tr.Name.Name, "module", m.Name)
			return nil, true
		}
		return sym, false
	}
	if sym = c.typeSyms[key]; sym != nil || c.cur == nil {
		return sym, false
	}
	for ns := c.cur.parent; ns != nil; ns = ns.parent {
		if s := ns.types[key]; s != nil && s.Public {
			return s, false
		}
	}
	var from []*Module
	for _, m := range c.cur.Imports {
		if s := m.types[key]; s != nil && s.Public {
			if sym == nil {
				sym = s
			}
			from = append(from, m)
		}
	}
	if len(from) > 1 {
		c.report("WB2119", tr.Name.S, "name", tr.Name.Name, "modules", moduleNames(from))
	}
	if sym == nil {
		sym = c.preludeType(key)
	}
	return sym, false
}
