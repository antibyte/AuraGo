package sema

import (
	"fmt"
	"math"
	"strconv"
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/source"
	"aurago/internal/wasbas/types"
)

// Generics by AST cloning (Part 0 P4a-9 and section 4.10). A generic class or
// module procedure is a template: genericDecl registers it, and it is only
// parsed. Each distinct list of type arguments clones the template with
// ast.Clone and declares the clone as an ordinary class or procedure of the
// template's module, named "<template>(Of <arguments>)". The type parameters
// are bound while a clone is declared and checked (c.inst). An error inside an
// instance becomes WB2301 at the user's instantiation site (wrap); instances
// nested deeper than maxInstDepth are WB5009.

// maxInstDepth is the instantiation depth limit (WB5009).
const maxInstDepth = 16

// noLevel is the lookup level of a name that levels does not find.
const noLevel = math.MaxInt

// template is a generic class or procedure. span is its declaration, insts
// its instances by typeKey, names the instance names already given.
type template struct {
	name        string
	span        source.Span
	class       *ast.ClassDecl
	iface       *ast.InterfaceDecl
	methodScope *memberScope
	method      *types.Member
	ownerArgs   map[string]types.Type
	slot        *template
	slots       map[string]*types.Member
	proc        *ast.ProcDecl
	params      []*ast.Ident
	mod         *Module
	public      bool
	insts       map[string]*instance
	names       map[string]bool
}

// instance is one instantiation of a template. binds maps the folded type
// parameter names to args. site is where it was first requested and outer the
// instance whose declaration or body requested it (nil for a site outside
// instances); depth counts the chain from 1. class or proc is the clone.
type instance struct {
	tmpl  *template
	args  []types.Type
	binds map[string]types.Type
	name  string
	site  source.Span
	outer *instance
	depth int
	class *ClassInfo
	iface *ifaceDecl
	proc  *Proc
}

// genericState is the generics part of the checker: the templates of every
// module by folded name, the instance of every instance class and procedure,
// and the class instances whose members are not declared yet. membersReady is
// set once declareMembers has run; inst is the instance being declared or
// checked.
type genericState struct {
	templates    map[*Module]map[string]*template
	methods      map[types.Type]map[string]*template
	methodDecls  []*template
	methodUses   []*instance
	methodEdges  []methodEdge
	instClass    map[*ClassInfo]*instance
	instOf       map[*Proc]*instance
	pendingInst  []*instance
	membersReady bool
	draining     bool
	tooDeep      bool
	inst         *instance
}

// genericDecl registers a generic class or procedure of the current module as
// a template and returns true, so that the caller skips the declaration. A
// taken name (templateClash) or a repeated type parameter is WB2002; a Shared
// initializer is WB4001 (Part C change request 4).
func (c *checker) genericDecl(name *ast.Ident, params []*ast.Ident) bool {
	if len(params) == 0 || name == nil {
		return false
	}
	t := &template{name: name.Name, params: params, mod: c.cur, insts: map[string]*instance{}, names: map[string]bool{}}
	for _, s := range c.cur.File.Body {
		switch d := s.(type) {
		case *ast.ClassDecl:
			if d.Name == name {
				t.class, t.public, t.span = d, d.Public, d.S
			}
		case *ast.InterfaceDecl:
			if d.Name == name {
				t.iface, t.public, t.span = d, d.Public, d.S
			}
		case *ast.ProcDecl:
			if d.Name == name {
				t.proc, t.public, t.span = d, d.Public, d.S
			}
		}
	}
	if t.class == nil && t.iface == nil && t.proc == nil {
		return true
	}
	if c.templateClash(t, name) {
		c.report("WB2002", name.S, "name", name.Name)
		return true
	}
	c.typeParams(params)
	if t.class != nil {
		c.sharedInits(t.class)
	}
	if c.templates == nil {
		c.templates = map[*Module]map[string]*template{}
	}
	if c.templates[c.cur] == nil {
		c.templates[c.cur] = map[string]*template{}
	}
	c.templates[c.cur][fold(name.Name)] = t
	return true
}

// declName returns the name of a top-level declaration, whether it declares a
// type (else a procedure) and whether it is generic.
func declName(s ast.Stmt) (id *ast.Ident, isType, generic bool) {
	switch d := s.(type) {
	case *ast.ClassDecl:
		return d.Name, true, len(d.TypeParams) > 0
	case *ast.InterfaceDecl:
		return d.Name, true, len(d.TypeParams) > 0
	case *ast.EnumDecl:
		return d.Name, true, false
	case *ast.TypeDecl:
		return d.Name, true, false
	case *ast.ProcDecl:
		return d.Name, false, len(d.TypeParams) > 0
	}
	return nil, false, false
}

// templateClash reports whether the name of template t is taken in its
// namespace (types for a class template, module names for a procedure
// template): already declared, declared earlier in the module, or declared
// later by a declaration that is not generic.
func (c *checker) templateClash(t *template, name *ast.Ident) bool {
	key := fold(name.Name)
	isType := t.class != nil || t.iface != nil
	if isType && (c.typeSyms[key] != nil || types.Primitive(name.Name) != nil) {
		return true
	}
	if !isType && c.global.syms[key] != nil {
		return true
	}
	seen := false
	for _, s := range c.cur.File.Body {
		id, typ, generic := declName(s)
		switch {
		case id == name:
			seen = true
		case id == nil || typ != isType || fold(id.Name) != key:
		case !seen || !generic:
			return true
		}
	}
	return false
}

// typeParams reports a repeated type parameter name (WB2002).
func (c *checker) typeParams(params []*ast.Ident) {
	seen := map[string]bool{}
	for _, p := range params {
		if p == nil {
			continue
		}
		key := fold(p.Name)
		if seen[key] {
			c.report("WB2002", p.S, "name", p.Name)
		}
		seen[key] = true
	}
}

// sharedInits reports the Shared initializers of a generic class: no module
// statement of an instance could run them.
func (c *checker) sharedInits(d *ast.ClassDecl) {
	for _, s := range d.Members {
		switch m := s.(type) {
		case *ast.FieldDecl:
			if m.Mods.Shared && m.Init != nil && m.Name != nil {
				c.unsupported(m.Name.S, "Shared initializer in a generic class")
			}
		case *ast.PropertyDecl:
			if m.Mods.Shared && m.Init != nil && m.Name != nil {
				c.unsupported(m.Name.S, "Shared initializer in a generic class")
			}
		}
	}
}

// levels lists the modules that an unqualified name searches, nearest first:
// the lexical namespace chain, imports and prelude. Only the innermost
// level includes Private declarations.
func (c *checker) levels() [][]*Module {
	if c.cur == nil {
		return nil
	}
	var prel []*Module
	for _, m := range c.preludeMods {
		if m != c.cur {
			prel = append(prel, m)
		}
	}
	levels := [][]*Module{{c.cur}}
	for ns := c.cur.parent; ns != nil; ns = ns.parent {
		levels = append(levels, []*Module{ns})
	}
	return append(levels, c.cur.Imports, prel)
}

// findTemplate finds the nearest visible class template (class set) or
// procedure template called key, with its level; noLevel when there is none.
func (c *checker) findTemplate(key string, class bool) (*template, int) {
	if len(c.templates) == 0 {
		return nil, noLevel
	}
	for i, mods := range c.levels() {
		for _, m := range mods {
			t := c.templates[m][key]
			if t != nil && (t.class != nil || t.iface != nil) == class && (i == 0 || t.public) {
				return t, i
			}
		}
	}
	return nil, noLevel
}

// typeLevel is the level of the nearest plain type called key, noLevel when
// there is none.
func (c *checker) typeLevel(key string) int {
	for i, mods := range c.levels() {
		for _, m := range mods {
			if s := m.types[key]; s != nil && (i == 0 || s.Public) {
				return i
			}
		}
	}
	return noLevel
}

// classTemplate finds the class template that tr names, "Name" or "Mod.Name".
// For an unqualified name the nearest level wins, and at one level a template
// comes before a plain type. A plain type takes no type arguments (WB2219); no
// type at all is WB2006. It returns nil after an error.
func (c *checker) classTemplate(tr *ast.TypeRef) *template {
	if tr.Qual != nil {
		return c.qualifiedTemplate(tr)
	}
	key := fold(tr.Name.Name)
	t, level := c.findTemplate(key, true)
	plain := c.typeLevel(key)
	switch {
	case t != nil && level <= plain:
		return t
	case plain < noLevel || types.Primitive(tr.Name.Name) != nil:
		c.typeArgCount(tr.Name, 0, len(tr.Args))
	default:
		c.report("WB2006", tr.Name.S, "name", tr.Name.Name)
	}
	return nil
}

// qualifiedTemplate finds the class template "Mod.Name": WB2006 when Mod is no
// module here, WB2120 when the module has no such type, WB2121 when it is
// Private, WB2219 for a plain type.
func (c *checker) qualifiedTemplate(tr *ast.TypeRef) *template {
	m, ok := c.qualifier(tr.Qual)
	if !ok {
		c.report("WB2006", tr.Qual.S, "name", tr.Qual.Name+"."+tr.Name.Name)
		return nil
	}
	if m == nil {
		return nil
	}
	key := fold(tr.Name.Name)
	t := c.templates[m][key]
	if t != nil && t.class == nil && t.iface == nil {
		t = nil
	}
	s := m.types[key]
	switch {
	case t == nil && s == nil:
		c.report("WB2120", tr.Name.S, "module", m.Name, "name", tr.Name.Name)
	case (t != nil && !t.public) || (t == nil && !s.Public):
		c.report("WB2121", tr.Name.S, "name", tr.Name.Name, "module", m.Name)
	case t == nil:
		c.typeArgCount(tr.Name, 0, len(tr.Args))
	default:
		return t
	}
	return nil
}

// bareTemplate reports WB2219 for a class template named without type
// arguments, unless a plain type of that name is as near. handled is false
// when the name is no class template.
func (c *checker) bareTemplate(tr *ast.TypeRef) (types.Type, bool) {
	if tr.Qual != nil || len(c.templates) == 0 || types.Primitive(tr.Name.Name) != nil {
		return nil, false
	}
	key := fold(tr.Name.Name)
	t, level := c.findTemplate(key, true)
	if t == nil || c.typeLevel(key) <= level {
		return nil, false
	}
	c.typeArgCount(tr.Name, len(t.params), 0)
	return nil, true
}

// genericType resolves "Name(Of A, ...)" to its class instance and records the
// use of the name at the instance's symbol.
func (c *checker) genericType(tr *ast.TypeRef) types.Type {
	t := c.classTemplate(tr)
	args, ok := c.typeArgs(tr.Args)
	if t == nil || !ok || !c.typeArgCount(tr.Name, len(t.params), len(args)) {
		return nil
	}
	in := c.instantiate(t, args, tr.S)
	if in == nil {
		return nil
	}
	if in.iface != nil {
		c.info.Uses[tr.Name] = in.iface.sym
		return in.iface.it
	}
	c.info.Uses[tr.Name] = in.class.Sym
	return in.class.Type
}

// typeArgs resolves the type arguments of a generic type or call; ok is false
// after an error.
func (c *checker) typeArgs(trs []*ast.TypeRef) ([]types.Type, bool) {
	args := make([]types.Type, len(trs))
	ok := true
	for i, a := range trs {
		args[i] = c.resolveType(a)
		if bad(args[i]) {
			ok = false
		}
	}
	return args, ok
}

// typeArgCount reports WB2219 at id unless got equals expected.
func (c *checker) typeArgCount(id *ast.Ident, expected, got int) bool {
	if expected == got {
		return true
	}
	c.report("WB2219", id.S, "name", id.Name, "expected", strconv.Itoa(expected), "got", strconv.Itoa(got))
	return false
}

// instantiate returns the instance of t for args and creates it on first use.
// A class instance is declared at once after the members phase, else by
// declareMembers. A procedure instance gets its signature now, and its body is
// checked with the other procedures. Past maxInstDepth it reports WB5009 at
// the outermost site, stops all further instantiation and returns nil.
func (c *checker) instantiate(t *template, args []types.Type, site source.Span) *instance {
	if !c.checkConstraints(t, args, site) {
		return nil
	}
	key := typeKey(args)
	if in := t.insts[key]; in != nil {
		return in
	}
	if c.tooDeep {
		return nil
	}
	in := &instance{tmpl: t, args: args, binds: map[string]types.Type{}, site: site, outer: c.inst, depth: 1}
	if c.inst != nil {
		in.depth = c.inst.depth + 1
	}
	if in.depth > maxInstDepth {
		c.tooDeep = true
		c.add(diag.New("WB5009", in.root().site, "limit", strconv.Itoa(maxInstDepth)))
		return nil
	}
	for k, v := range t.ownerArgs {
		in.binds[k] = v
	}
	for i, p := range t.params {
		in.binds[fold(p.Name)] = args[i]
	}
	in.name = t.instanceName(args)
	t.insts[key] = in
	stmtCall, compound := c.stmtCall, c.compound
	c.stmtCall, c.compound = false, false
	if t.class != nil {
		c.classInstance(in)
	} else if t.iface != nil {
		c.interfaceInstance(in)
	} else if t.method != nil {
		c.methodInstance(in)
	} else {
		c.procInstance(in)
	}
	c.stmtCall, c.compound = stmtCall, compound
	return in
}

// root is the outermost instance of in's chain; its site is outside instances.
func (in *instance) root() *instance {
	for in.outer != nil {
		in = in.outer
	}
	return in
}

// instanceName is "<template>(Of <arguments>)", with "#n" appended when an
// instance with other arguments already has that name.
func (t *template) instanceName(args []types.Type) string {
	parts := make([]string, len(args))
	for i, a := range args {
		parts[i] = spell(a)
	}
	base := t.name + "(Of " + strings.Join(parts, ", ") + ")"
	name := base
	for n := 2; t.names[name]; n++ {
		name = base + "#" + strconv.Itoa(n)
	}
	t.names[name] = true
	return name
}

// spell is how instance names spell a type argument (Part 0 section 4.8):
// arrays as "T()" or "T(,)", function types by their signature, named types by
// name, qualified with the module prefix outside the entry and prelude
// modules.
func spell(t types.Type) string {
	switch t := t.(type) {
	case *types.ArrayType:
		return spell(t.Elem) + "(" + strings.Repeat(",", t.Rank-1) + ")"
	case *types.ClassType:
		return qualify(t.Module, t.Name)
	case *types.StructType:
		return qualify(t.Module, t.Name)
	case *types.InterfaceType:
		return qualify(t.Module, t.Name)
	case *types.EnumType:
		return qualify(t.Module, t.Name)
	}
	return t.String()
}

func qualify(prefix, name string) string {
	if prefix == "" || strings.HasPrefix(prefix, "@") {
		return name
	}
	return prefix + "." + name
}

// typeKey identifies a list of type arguments: arrays and function types
// structurally, every other type by identity.
func typeKey(args []types.Type) string {
	var b strings.Builder
	for _, t := range args {
		writeKey(&b, t)
		b.WriteByte(';')
	}
	return b.String()
}

func writeKey(b *strings.Builder, t types.Type) {
	switch t := t.(type) {
	case *types.ArrayType:
		writeKey(b, t.Elem)
		fmt.Fprintf(b, "(%d)", t.Rank)
	case *types.Signature:
		b.WriteString("fn(")
		for _, p := range t.Params {
			writeKey(b, p.Type)
			b.WriteByte(',')
		}
		b.WriteString(")")
		writeKey(b, t.Result)
	default:
		fmt.Fprintf(b, "%p", t)
	}
}

// classInstance creates the class of instance in from a clone of the template
// and queues it for declareInstance; after the members phase the queue is
// drained at once.
func (c *checker) classInstance(in *instance) {
	t := in.tmpl
	clone := ast.Clone(t.class).(*ast.ClassDecl)
	ct := &types.ClassType{Name: in.name, Module: t.mod.Prefix, Decl: t.class.Name.S, MustInherit: clone.MustInherit,
		NotInheritable: clone.NotInheritable, Impls: map[*types.Member]*types.Member{}, TypeArgs: in.args}
	sym := c.newSymbol(SymType, in.name, ct)
	sym.Module = t.mod
	sym.Public = true
	sym.Scope = t.mod.global.span
	ci := &ClassInfo{Type: ct, Decl: clone, Sym: sym, Module: t.mod}
	in.class = ci
	c.classList = append(c.classList, ci)
	c.prog.ClassInfo[ct] = ci
	if c.instClass == nil {
		c.instClass = map[*ClassInfo]*instance{}
	}
	c.instClass[ci] = in
	c.pendingInst = append(c.pendingInst, in)
	if c.membersReady && !c.draining {
		c.drainInstances()
	}
}

// drainInstances declares every pending class instance, including those that
// declaring them requests, and finishes them once the members phase is over
// (before that, declareMembers finishes them with the other classes).
func (c *checker) drainInstances() {
	c.draining = true
	var done []*instance
	for len(c.pendingInst) > 0 {
		in := c.pendingInst[0]
		c.pendingInst = c.pendingInst[1:]
		c.declareInstance(in)
		done = append(done, in)
	}
	c.draining = false
	if !c.membersReady {
		return
	}
	for _, in := range done {
		c.finishClass(in.class)
	}
}

// declareInstance declares a class instance the way declareMembers declares a
// class, in the template's module and the instance context. It covers the
// bases (the cloned Inherits and Implements, with the cycle check of
// resolveBases), the members, the implicit constructor and the init procedure.
func (c *checker) declareInstance(in *instance) {
	ci := in.class
	st := c.save()
	c.enter(ci.Module)
	c.proc = c.prog.Main
	c.owner = nil
	c.inst = in
	c.classBases(ci)
	if ci.Type.Base != nil && c.inCycle(ci.Type) {
		c.report("WB2201", typeRefSpan(ci.Decl.Inherits), "name", ci.Type.Name)
		ci.Type.Base = nil
	}
	first := len(c.prog.Procs)
	ms := newMemberScope(ci.Type, ci.Sym, ci.Decl.S, &ci.Type.Members, ci)
	c.declareMemberList(ms, ci.Decl.Members)
	c.implicitCtor(ms)
	c.initProc(ci)
	c.adoptProcs(first, in)
	c.restore(st)
}

// procInstance creates the procedure of instance in: a clone of the template's
// ProcDecl named after the instance, in the template's module (RoleModule).
// Its signature is resolved with the parameters bound; checkProc checks its
// body in the instance context.
func (c *checker) procInstance(in *instance) {
	t := in.tmpl
	d := ast.Clone(t.proc).(*ast.ProcDecl)
	st := c.save()
	c.enter(t.mod)
	c.proc = c.prog.Main
	c.owner = nil
	c.inst = in
	p := &Proc{Decl: d, Name: in.name, Body: d.Body, Labels: map[string]*ast.LabelStmt{}, Module: t.mod}
	sym := c.newSymbol(SymProc, in.name, nil)
	sym.Public = true
	sym.Proc = p
	sym.Scope = t.mod.global.span
	p.Sym = sym
	p.Sig = c.signature(p)
	sym.Type = p.Sig
	in.proc = p
	c.prog.Procs = append(c.prog.Procs, p)
	c.adoptProcs(len(c.prog.Procs)-1, in)
	c.restore(st)
}

// adoptProcs marks the procedures from index first on as belonging to
// instance in (unless they are instances of their own) and collects their
// labels once the label phase is over.
func (c *checker) adoptProcs(first int, in *instance) {
	if c.instOf == nil {
		c.instOf = map[*Proc]*instance{}
	}
	for _, p := range c.prog.Procs[first:] {
		if c.instOf[p] != nil {
			continue
		}
		c.instOf[p] = in
		if c.membersReady {
			c.collectLabels(p, p.Body, p.Decl.S)
		}
	}
}

// wrap reports error d of the instance being checked as WB2301 at the user's
// instantiation site (Part C change request 5). Related holds the original
// location, then every intermediate instantiation site.
func (c *checker) wrap(d diag.Diagnostic) {
	root := c.inst.root()
	w := diag.New("WB2301", root.site, "instance", root.name, "message", d.Message)
	w.Related = []diag.Related{{Span: d.Span, Message: d.Message}}
	for in := c.inst; in != root; in = in.outer {
		w.Related = append(w.Related, diag.Related{Span: in.site, Message: in.name})
	}
	c.add(w)
}

// add records d once per (code, position), without redirect.
func (c *checker) add(d diag.Diagnostic) {
	k := diagKey{code: d.Code, file: d.Span.Start.File, offset: d.Span.Start.Offset}
	if c.seen[k] {
		return
	}
	c.seen[k] = true
	c.diags = append(c.diags, d)
}

// inTemplate reports whether span lies inside a template declaration, where
// only clones are checked.
func (c *checker) inTemplate(span source.Span) bool {
	for _, byName := range c.templates {
		for _, t := range byName {
			if within(span, t.span) {
				return true
			}
		}
	}
	return false
}

// within reports whether span s lies inside outer.
func within(s, outer source.Span) bool {
	return s.IsValid() && s.Start.File == outer.Start.File &&
		outer.Start.Offset <= s.Start.Offset && s.End.Offset <= outer.End.Offset
}
