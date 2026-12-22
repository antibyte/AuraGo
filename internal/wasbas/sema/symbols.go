package sema

import (
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/builtins"
	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/source"
	"aurago/internal/wasbas/types"
)

// scope is one level of name visibility; keys are case-folded names. TYPE names
// live in their own namespace (checker.typeSyms), labels in Proc.Labels.
type scope struct {
	parent *scope
	syms   map[string]*Symbol
	span   source.Span
}

func newScope(parent *scope, span source.Span) *scope {
	return &scope{parent: parent, syms: map[string]*Symbol{}, span: span}
}

func fold(name string) string { return strings.ToLower(name) }

func (c *checker) newSymbol(kind SymbolKind, name string, t types.Type) *Symbol {
	s := &Symbol{ID: len(c.prog.Symbols), Kind: kind, Name: name, Type: t, Module: c.cur}
	c.prog.Symbols = append(c.prog.Symbols, s)
	return s
}

// openScope starts a block scope; closeScope ends it.
func (c *checker) openScope(span source.Span) { c.scope = newScope(c.scope, span) }

func (c *checker) closeScope() { c.scope = c.scope.parent }

// conflict returns the symbol that a new declaration of name in the current
// scope would clash with (P0-7). At the top level only the global scope counts;
// below it, the current scope and every enclosing local scope count, because
// shadowing an outer local is WB2002 while shadowing a global is allowed.
func (c *checker) conflict(name string) *Symbol {
	key := fold(name)
	for s := c.scope; s != nil; s = s.parent {
		if s == c.global && c.scope != c.global {
			return nil
		}
		if sym := s.syms[key]; sym != nil {
			return sym
		}
	}
	return nil
}

// declare binds id to sym in the current scope; on a clash it reports WB2002
// and the symbol stays reachable only through Defs.
func (c *checker) declare(id *ast.Ident, sym *Symbol) {
	c.declSuffix(id)
	sym.Decl = id.S
	sym.Scope = c.scope.span
	c.info.Defs[id] = sym
	if c.conflict(id.Name) != nil {
		c.report("WB2002", id.S, "name", id.Name)
		return
	}
	c.scope.syms[fold(id.Name)] = sym
}

// declareVar declares a variable with the given storage class.
func (c *checker) declareVar(id *ast.Ident, t types.Type, storage Storage, dynamic bool) *Symbol {
	sym := c.newSymbol(SymVar, id.Name, t)
	sym.Storage = storage
	sym.Dynamic = dynamic
	switch storage {
	case StorageGlobal:
		c.prog.Globals = append(c.prog.Globals, sym)
	case StorageStatic:
		sym.Proc = c.proc
		c.prog.Statics = append(c.prog.Statics, sym)
	default:
		sym.Proc = c.proc
		c.proc.Locals = append(c.proc.Locals, sym)
	}
	c.declare(id, sym)
	return sym
}

// declSuffix reports WB4004 for a type suffix on a declared name: suffixes on
// declarations are a QB-only form (P0-11, P4b-21). A suffix on a use stays
// WB4001 (useSuffix).
func (c *checker) declSuffix(id *ast.Ident) {
	if c.qbAt(id.S) {
		return // QB: the suffix is part of the name (P4b-6)
	}
	if id.Suffix != 0 {
		c.suffixError(id, "WB4004")
	}
}

// useSuffix reports WB4001 unless the suffix is '$' on a builtin string function.
func (c *checker) useSuffix(id *ast.Ident) {
	if c.qbAt(id.S) {
		return // QB: the suffix is part of the name (P4b-6)
	}
	if id.Suffix != 0 && !dollarBuiltin(id) {
		c.suffixError(id, "WB4001")
	}
}

// suffixError offers a local edit for a suffix rejected in modern code.
func (c *checker) suffixError(id *ast.Ident, code diag.Code) {
	n := len(c.diags)
	c.report(code, id.S, "feature", "Type suffix '"+string(id.Suffix)+"'")
	if len(c.diags) > n {
		c.diags[len(c.diags)-1].Fixes = []diag.Fix{{
			Title: "Remove the type suffix",
			Edits: []diag.Edit{{Span: id.S, Text: id.Name}},
		}}
	}
}

// Type names never carry a type suffix, including in QB files.
func (c *checker) typeSuffix(id *ast.Ident) {
	if id != nil && id.Suffix != 0 {
		c.suffixError(id, "WB4001")
	}
}

func dollarBuiltin(id *ast.Ident) bool {
	return id.Suffix == '$' && builtins.LookupIn(id.Name+"$", false) != nil
}

// lookup finds name in the scopes (inside a member body the owner's members
// come before the module globals), then among the Public declarations of the
// directly imported modules (c.ambiguous lists the modules when several export
// it), then among the builtins (special forms such as Print are keywords and
// never resolve here).
func (c *checker) lookup(name string) *Symbol {
	key := fold(name)
	for s := c.scope; s != nil; s = s.parent {
		if s == c.global && c.owner != nil {
			if sym := c.ownerMember(key); sym != nil {
				return sym
			}
		}
		if sym := s.syms[key]; sym != nil {
			return sym
		}
	}
	if sym, from := c.importedSym(key); sym != nil {
		if len(from) > 1 {
			c.ambiguous = from
		}
		return sym
	}
	if sym := c.preludeSym(key); sym != nil {
		return sym
	}
	if b := builtins.LookupIn(name, false); b != nil && b.Kind != builtins.SpecialKind {
		return c.builtinSymbol(b)
	}
	return nil
}

func (c *checker) builtinSymbol(b *builtins.Builtin) *Symbol {
	if sym := c.builtinSyms[b]; sym != nil {
		return sym
	}
	sym := c.newSymbol(SymBuiltin, b.Name, nil)
	sym.Builtin = b
	if b.Const != nil {
		sym.Type = b.Const.Type
		sym.Const = b.Const
	}
	c.builtinSyms[b] = sym
	return sym
}

// lookupIdent resolves id without diagnostics: a '$' alias always names the
// builtin; other names go through lookup.
func (c *checker) lookupIdent(id *ast.Ident) *Symbol {
	if c.qbAt(id.S) {
		return c.qbLookup(id)
	}
	if dollarBuiltin(id) {
		return c.builtinSymbol(builtins.Lookup(id.Name + "$"))
	}
	c.ambiguous = nil
	sym := c.lookup(id.Name)
	if c.ambiguous != nil {
		c.report("WB2119", id.S, "name", id.Name, "modules", moduleNames(c.ambiguous))
		c.ambiguous = nil
	}
	return sym
}

// resultOf maps the current function's own symbol to its result variable
// (P0-18: inside Function F a bare F is the result variable). This also holds
// for an overloaded module function and for a member function or getter.
func (c *checker) resultOf(sym *Symbol) *Symbol {
	if sym == nil || c.proc.Result == nil {
		return sym
	}
	switch sym.Kind {
	case SymProc:
		if sym.Proc == c.proc || containsProc(sym.Overloads, c.proc) {
			return c.proc.Result
		}
	case SymMember:
		pm := c.proc.Member
		if pm != nil && (c.proc.Role == RoleMethod || c.proc.Role == RoleGet) &&
			sym.Member.Kind == pm.Kind && strings.EqualFold(sym.Member.Name, pm.Name) {
			return c.proc.Result
		}
	}
	return sym
}

// resolve resolves a bare identifier used as a value or as an assignment
// target. Undeclared names are WB2001, or implicit Double variables under
// Option Explicit Off (P0-14). It records Uses, Results and the globals a
// procedure touches, and returns nil after an error.
func (c *checker) resolve(id *ast.Ident) *Symbol {
	c.useSuffix(id)
	sym := c.resultOf(c.lookupIdent(id))
	if sym == nil && c.qbAt(id.S) {
		if sym = c.qbMissing(id, 0); sym == nil {
			return nil
		}
	}
	if sym == nil {
		if c.opts.Explicit {
			c.report("WB2001", id.S, "name", id.Name)
			return nil
		}
		sym = c.implicitVar(id)
	}
	c.info.Uses[id] = sym
	if sym.Kind == SymResult {
		c.info.Results[id] = sym.Proc
	}
	if sym.Storage == StorageGlobal && c.proc != c.prog.Main {
		m := c.globalUses[c.proc]
		if m == nil {
			m = map[*Symbol]bool{}
			c.globalUses[c.proc] = m
		}
		m[sym] = true
	}
	return sym
}

// implicitVar declares an undeclared name as a Double: global at the top level,
// procedure-local inside a procedure.
func (c *checker) implicitVar(id *ast.Ident) *Symbol {
	sym := c.newSymbol(SymVar, id.Name, types.TDouble)
	if c.proc == c.prog.Main {
		sym.Storage = StorageGlobal
		sym.Scope = c.global.span
		c.prog.Globals = append(c.prog.Globals, sym)
		c.global.syms[fold(id.Name)] = sym
		return sym
	}
	sym.Storage = StorageLocal
	sym.Proc = c.proc
	sym.Scope = c.procScope.span
	c.proc.Locals = append(c.proc.Locals, sym)
	c.procScope.syms[fold(id.Name)] = sym
	return sym
}

// use marks sym as read.
func (c *checker) use(sym *Symbol) { sym.Used = true }

// resolveType resolves a TypeRef to a basic type, a TYPE, a class, an
// interface, an enum or a function type, or with Rank to an array of it, and
// records it in Info.TypeRefs. specialType handles the TypeRefs that are not
// a plain name.
func (c *checker) resolveType(tr *ast.TypeRef) types.Type {
	if tr == nil {
		return nil
	}
	// Type names are not builtin function calls, even when their spelling
	// happens to match a builtin.
	for _, id := range []*ast.Ident{tr.Qual, tr.Name} {
		c.typeSuffix(id)
	}
	t, handled := c.fixedType(tr)
	if !handled {
		t, handled = c.specialType(tr)
	}
	if !handled {
		if tr.Name == nil {
			return nil
		}
		t = c.namedType(tr)
	}
	if t != nil && tr.Nullable {
		if t.Kind() == types.Proc || t.Kind() == types.Void {
			c.report("WB1031", tr.S, "member", t.String(), "container", "a nullable value")
			return nil
		}
		t = c.valueRecord([]types.Type{types.TBoolean, t}, true)
	}
	if t != nil && tr.Rank > 0 {
		t = c.arrayOf(t, tr.Rank, tr.S)
	}
	if t == nil {
		return nil
	}
	if tr.Event {
		// Isolate the hidden subscription list from ordinary arrays of
		// delegates, even when both use the same interned element type.
		if array, ok := t.(*types.ArrayType); ok {
			event := *array
			t = &event
		}
		if !c.eventList(tr, t) {
			return nil
		}
	}
	c.info.TypeRefs[tr] = t
	return t
}

// specialType resolves the TypeRefs that are not a plain type name: function
// types, generic instances "Name(Of A, ...)", the type parameters of the
// generic instance being checked, and a class template named without type
// arguments (WB2219). handled is false for a plain name.
func (c *checker) specialType(tr *ast.TypeRef) (types.Type, bool) {
	switch {
	case len(tr.Tuple) > 0:
		return c.tupleType(tr.Tuple), true
	case tr.Func != nil:
		return c.funcType(tr.Func), true
	case tr.Name == nil:
		return nil, false
	case len(tr.Args) > 0:
		if tr.Qual == nil && fold(tr.Name.Name) == "ienumerable" && len(tr.Args) == 1 {
			item := c.resolveType(tr.Args[0])
			if bad(item) {
				return nil, true
			}
			_, array := item.(*types.ArrayType)
			visitor := &types.Signature{Params: []*types.Param{{Type: item, Array: array}}, Result: types.TBoolean}
			return &types.Signature{Iterator: true, Params: []*types.Param{{Type: visitor}}, Result: types.TVoid}, true
		}
		if tr.Qual == nil && fold(tr.Name.Name) == "task" && len(tr.Args) == 1 {
			if t := c.resolveType(tr.Args[0]); t != nil {
				if tmpl := c.threadTemplate(); tmpl != nil {
					if in := c.instantiate(tmpl, []types.Type{t}, tr.S); in != nil && in.class != nil {
						return in.class.Type, true
					}
				} else {
					c.report("WB2006", tr.S, "name", "Task")
				}
			}
			return nil, true
		}
		return c.genericType(tr), true
	case tr.Qual == nil && c.inst != nil:
		if t := c.inst.binds[fold(tr.Name.Name)]; t != nil {
			return t, true
		}
	}
	return c.bareTemplate(tr)
}

// namedType resolves the name of a TypeRef: a primitive, or a type declared in
// the current or an imported module (the use is recorded).
func (c *checker) namedType(tr *ast.TypeRef) types.Type {
	if t := c.qbPrimitive(tr); t != nil {
		return t
	}
	if t := types.Primitive(tr.Name.Name); t != nil {
		return t
	}
	sym, reported := c.moduleType(tr)
	if sym == nil {
		if !reported {
			c.report("WB2006", tr.Name.S, "name", tr.Name.Name)
		}
		return nil
	}
	if sym.Kind == SymType && sym.Module.isPrelude() && sym.Module.Name == "ai" && c.qbAt(tr.S) {
		c.report("WB4103", tr.Name.S, "feature", tr.Name.Name)
		return nil
	}
	c.info.Uses[tr.Name] = sym
	return sym.Type
}
