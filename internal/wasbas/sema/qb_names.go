package sema

import (
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/builtins"
	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/project"
	"aurago/internal/wasbas/qbwords"
	"aurago/internal/wasbas/source"
	"aurago/internal/wasbas/types"
)

// QB names (P4b-6, P4b Part 0 section 6.4). A QB variable written without As
// lives under its folded name plus its type character ("a%", "a$"), so a, a%
// and a$ are three variables; an As-declared variable or parameter, a
// constant and a procedure live under the bare folded name. A procedure sees
// a module-level variable only through DIM SHARED, COMMON or SHARED; a
// single-line DEF FN sees them all.

// qbState is the checker state for QB files (P4b Part B).
type qbState struct {
	// qbDefs holds the top-level DEF statements of every QB file by file ID,
	// in source order.
	qbDefs map[int][]*ast.DefTypeStmt
	// qbKeys holds the scope key of every QB parameter declared without As.
	qbKeys map[*Symbol]string
	// qbFixedOK allows STRING * n while the type of a Dim, Static, Shared,
	// Common or TYPE field is resolved; anywhere else it is WB2133.
	qbFixedOK bool
}

// manifestDialect is the default dialect of the project's .bas files (CR-B3):
// QB when wasbas.json says "dialect": "qb", else modern. A '$DIALECT line on
// line 1 of a file overrides it (source.FileSet.AddWithDialect).
func manifestDialect(p *project.Project) source.Dialect {
	if strings.EqualFold(p.Manifest.Dialect, "qb") {
		return source.DialectQB
	}
	return source.DialectModern
}

// qbAt reports whether span lies in a QB file (B.5). Prelude files are always
// modern.
func (c *checker) qbAt(span source.Span) bool { return c.prog.QBFiles[span.Start.File] }

// qbExported reports a declaration at span in a non-entry QB module: every
// SUB, FUNCTION and TYPE there is Public (P4b-4).
func (c *checker) qbExported(span source.Span) bool {
	return c.qbAt(span) && c.cur != nil && !c.cur.Entry
}

// qbModules fills the dialect records of every module (B.4): Module.Dialect,
// Program.QBFiles, OptionBase (the first OPTION BASE of the file, CR-B9),
// Explicit (a QB file's own Option Explicit, the program's in modern files)
// and the DEF tables. A program with a QB file runs checked unless the entry
// file has an Option Checked statement (P4b-9).
func (c *checker) qbModules(mods []*Module) {
	c.qbDefs = map[int][]*ast.DefTypeStmt{}
	c.qbKeys = map[*Symbol]string{}
	anyQB := false
	for _, m := range mods {
		m.Dialect = m.File.Dialect
		m.Explicit = c.opts.Explicit
		if m.Dialect != source.DialectQB {
			continue
		}
		anyQB = true
		m.Explicit = false
		id := m.File.Source.ID
		c.prog.QBFiles[id] = true
		base := false
		for _, s := range m.File.Body {
			switch s := s.(type) {
			case *ast.OptionStmt:
				switch {
				case strings.EqualFold(s.Name, "base") && !base:
					base = true
					if s.On {
						m.OptionBase = 1
					}
				case s.Name == "explicit":
					m.Explicit = s.On
				}
			case *ast.DefTypeStmt:
				c.qbDefs[id] = append(c.qbDefs[id], s)
			}
		}
	}
	if anyQB && !hasOption(mods[len(mods)-1].File.Body, "checked") {
		c.opts.Checked = true
	}
}

// hasOption reports an Option statement with the given lower-case name.
func hasOption(body []ast.Stmt, name string) bool {
	for _, s := range body {
		if o, ok := s.(*ast.OptionStmt); ok && o.Name == name {
			return true
		}
	}
	return false
}

// optionBase is the OPTION BASE of the module being checked (0 in modern
// files).
func (c *checker) optionBase() int {
	if c.cur == nil {
		return 0
	}
	return c.cur.OptionBase
}

// typeChar is the type character of a QB name (P4b-6): its suffix, else the
// letter's range in the last DEF statement before the name that covers it,
// else '!'. Inside a procedure that is the DEF table at its header, because
// DEF statements stand only at module level.
func (c *checker) typeChar(id *ast.Ident) byte {
	if id.Suffix != 0 {
		return id.Suffix
	}
	ch := byte('!')
	if id.Name == "" {
		return ch
	}
	letter := id.Name[0] | 0x20
	for _, d := range c.qbDefs[id.S.Start.File] {
		if d.S.Start.Offset >= id.S.Start.Offset {
			break
		}
		for _, r := range d.Ranges {
			if letter >= r.From && letter <= r.To {
				ch = d.Type
			}
		}
	}
	return ch
}

// suffixType maps a QB type character to its type (P4b-6): % Short,
// & Integer, ! Single, # Double, $ String.
func suffixType(ch byte) types.Type {
	switch ch {
	case '%':
		return types.TShort
	case '&':
		return types.TInteger
	case '#':
		return types.TDouble
	case '$':
		return types.TString
	}
	return types.TSingle
}

// valueType is the type a QB suffix is compared with: a variable's type or
// element type, or a function's result; nil when there is none.
func valueType(sym *Symbol) types.Type {
	t := sym.Type
	if sig, ok := t.(*types.Signature); ok {
		t = sig.Result
	}
	if at, ok := t.(*types.ArrayType); ok {
		t = at.Elem
	}
	if bad(t) || t.Kind() == types.Void {
		return nil
	}
	return t
}

// checkSuffix reports WB2017 when the suffix of id names another type than t,
// the declared type of a bare-key name (P4b-6). '$' fits a fixed string.
func (c *checker) checkSuffix(id *ast.Ident, t types.Type) {
	if id.Suffix == 0 || bad(t) {
		return
	}
	if types.Identical(suffixType(id.Suffix), t) || (id.Suffix == '$' && t.Kind() == types.FixedString) {
		return
	}
	c.report("WB2017", id.S, "name", id.Name, "type", t.String(), "suffix", string(id.Suffix))
}

// paramKey is the scope key of a parameter: its type-character key when it is
// a QB parameter written without As, else its folded name.
func (c *checker) paramKey(ps *Symbol) string {
	if key, ok := c.qbKeys[ps]; ok {
		return key
	}
	return fold(ps.Name)
}

// qbLookup is lookup for a name in a QB file (CR-B5): the scopes innermost
// first, each with the bare key before the type-character key, where a
// procedure other than a single-line DEF FN sees a module-level variable only
// when it is SharedDecl or listed in SHARED (P4b-6); then the imports and the
// prelude; then the builtins. A bare-key name written with a suffix of
// another type is WB2017. qbwords names and implicit variables come later
// (qbMissing).
func (c *checker) qbLookup(id *ast.Ident) *Symbol {
	bare := fold(id.Name)
	typed := bare + string(c.typeChar(id))
	hide := c.proc != c.prog.Main && c.proc.Decl != nil && !c.proc.Decl.DefFn
	for s := c.scope; s != nil; s = s.parent {
		for _, key := range [...]string{bare, typed} {
			sym := s.syms[key]
			if sym == nil || (hide && s == c.global && sym.Kind == SymVar && !sym.SharedDecl) {
				continue
			}
			if key == bare {
				c.checkSuffix(id, valueType(sym))
			}
			return sym
		}
	}
	if sym, _ := c.importedSym(bare); sym != nil {
		return sym
	}
	if sym := c.preludeSym(bare); sym != nil {
		return sym
	}
	if b := qbBuiltin(id); b != nil {
		return c.builtinSymbol(b)
	}
	return nil
}

// qbBuiltin finds the builtin a QB name denotes (CR-B5 step 3): with a '$'
// suffix the "$" alias ("LEFT$") or a String function of the bare name,
// without a suffix the name as written; other suffixes never name a builtin.
// A SpecialKind entry counts only with a QB list (INPUT$, CR-B1) or when it
// is QB-only (ERL).
func qbBuiltin(id *ast.Ident) *builtins.Builtin {
	var b *builtins.Builtin
	if id.Suffix == '$' {
		b = builtins.LookupIn(id.Name+"$", true)
	}
	if b == nil {
		b = builtins.LookupIn(id.Name, true)
		if b != nil && id.Suffix != 0 && !(id.Suffix == '$' && stringResult(b)) {
			b = nil
		}
	}
	if b != nil && b.Kind == builtins.SpecialKind && b.QB == nil && !b.QBOnly {
		return nil
	}
	return b
}

// stringResult reports a builtin with an overload that returns String.
func stringResult(b *builtins.Builtin) bool {
	for _, list := range [][]builtins.Overload{b.Overloads, b.QB} {
		for _, o := range list {
			if o.Result != nil && o.Result.Kind() == types.String {
				return true
			}
		}
	}
	return false
}

// qbMissing handles a QB name that qbLookup did not find (CR-B5 steps 4 and
// 5): a qbwords name is its code, an undeclared name under the file's own
// Option Explicit is WB2001, anything else becomes an implicit variable, an
// array of rank dimensions when rank > 0. It returns nil after an error.
func (c *checker) qbMissing(id *ast.Ident, rank int) *Symbol {
	if c.qbWord(id) {
		return nil
	}
	if c.cur != nil && c.cur.Explicit {
		c.report("WB2001", id.S, "name", id.Name)
		return nil
	}
	return c.qbImplicit(id, rank)
}

// qbWord reports a name that qbwords rejects in expressions (CR-B10): the name
// plus "$" for a '$' suffix, the bare name otherwise.
func (c *checker) qbWord(id *ast.Ident) bool {
	key := id.Name
	if id.Suffix == '$' {
		key += "$"
	}
	w, ok := qbwords.Name(key)
	if ok {
		c.report(diag.Code(w.Code), id.S, "feature", w.Feature)
	}
	return ok
}

// qbStorage is the storage of a variable that a QB statement declares here:
// global at module level, static for STATIC or in a SUB ... STATIC, else
// local (B.4).
func (c *checker) qbStorage(static bool) Storage {
	switch {
	case c.proc == c.prog.Main:
		return StorageGlobal
	case static || c.proc.StaticAll:
		return StorageStatic
	}
	return StorageLocal
}

// qbImplicit creates the implicit variable of a QB name (B.4): its suffix or
// DEF type, an array of rank dimensions when rank > 0, Implicit, and a global
// at module level and in a single-line DEF FN (CR-B13). Lowering allocates an
// implicit array with bounds Base..10.
func (c *checker) qbImplicit(id *ast.Ident, rank int) *Symbol {
	ch := c.typeChar(id)
	t := suffixType(ch)
	if rank > 0 {
		t = types.NewArray(t, rank)
	}
	storage := c.qbStorage(false)
	if c.proc.Decl != nil && c.proc.Decl.DefFn {
		storage = StorageGlobal
	}
	sym := c.qbDeclareVar(id, t, storage, false, fold(id.Name)+string(ch))
	sym.Implicit = true
	return sym
}

// qbDeclareVar creates a QB variable and binds it to key in the module scope
// (StorageGlobal) or the procedure scope (CR-B13: a DIM in a block declares
// for the whole procedure). A key that is taken there, also through the other
// form of the name, is WB2002. Decl and Defs are left to the caller.
func (c *checker) qbDeclareVar(id *ast.Ident, t types.Type, storage Storage, dynamic bool, key string) *Symbol {
	sym := c.newSymbol(SymVar, id.Name, t)
	sym.Storage = storage
	sym.Dynamic = dynamic
	sym.Base = c.optionBase()
	sc := c.global
	switch storage {
	case StorageGlobal:
		c.prog.Globals = append(c.prog.Globals, sym)
	case StorageStatic:
		sym.Proc = c.proc
		c.prog.Statics = append(c.prog.Statics, sym)
		sc = c.procScope
	default:
		sym.Proc = c.proc
		c.proc.Locals = append(c.proc.Locals, sym)
		sc = c.procScope
	}
	sym.Scope = sc.span
	if qbTaken(sc, id.Name, key) {
		c.report("WB2002", id.S, "name", id.Name)
		return sym
	}
	sc.syms[key] = sym
	return sym
}

// qbTaken reports whether key is bound in sc, or for a bare key any of its
// type-character keys, or for a type-character key the bare key.
func qbTaken(sc *scope, name, key string) bool {
	base := fold(name)
	if sc.syms[key] != nil || (key != base && sc.syms[base] != nil) {
		return true
	}
	if key == base {
		for _, ch := range "%&!#$" {
			if sc.syms[base+string(ch)] != nil {
				return true
			}
		}
	}
	return false
}
