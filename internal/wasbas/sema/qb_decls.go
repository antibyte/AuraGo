package sema

import (
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/source"
	"aurago/internal/wasbas/types"
)

// QB declarations (P4b-6, P4b-11, P4b-12, B.4): DIM, STATIC, COMMON, SHARED,
// REDIM of a new name, parameters and results without As, INTEGER and LONG,
// STRING * n and DECLARE.

func init() {
	stmtHandlers = append(stmtHandlers, (*checker).qbDeclStmt)
	finishers = append(finishers, (*checker).checkDeclares)
}

// qbDeclStmt checks SHARED. DEF and DECLARE need no checking where they
// stand: qbModules and checkDeclares read them, and inside a procedure the
// parser reported WB1019.
func (c *checker) qbDeclStmt(s ast.Stmt) bool {
	switch s := s.(type) {
	case *ast.SharedStmt:
		c.sharedStmt(s)
	case *ast.DefTypeStmt, *ast.DeclareStmt:
	default:
		return false
	}
	return true
}

// qbProc marks a procedure of a QB file (B.4): Proc.QB, StaticAll for
// SUB/FUNCTION ... STATIC, and Public in a non-entry module (P4b-4).
func (c *checker) qbProc(p *Proc) {
	if !c.qbAt(p.Decl.S) {
		return
	}
	p.QB = true
	p.StaticAll = p.Decl.Static
	if c.qbExported(p.Decl.S) {
		p.Sym.Public = true
	}
}

// qbParamType is the type of a QB parameter written without As: its suffix or
// DEF type at the header, as an array for "x()".
func (c *checker) qbParamType(prm *ast.Param) types.Type {
	t := suffixType(c.typeChar(prm.Name))
	if !prm.Array {
		return t
	}
	rank := prm.Rank
	if rank < 1 {
		rank = 1
	}
	return types.NewArray(t, rank)
}

// qbParamKey records the OPTION BASE of a QB parameter and, when it is written
// without As, its type-character scope key (paramKey).
func (c *checker) qbParamKey(ps *Symbol, prm *ast.Param) {
	if !c.qbAt(prm.Name.S) {
		return
	}
	ps.Base = c.optionBase()
	if prm.Type == nil {
		c.qbKeys[ps] = fold(prm.Name.Name) + string(c.typeChar(prm.Name))
	}
}

// qbResultType is the result type of a QB FUNCTION or DEF FN without As: the
// suffix or DEF type of its name.
func (c *checker) qbResultType(d *ast.ProcDecl) types.Type {
	return suffixType(c.typeChar(d.Name))
}

// qbPrimitive maps the QB type names of a QB file (P4b-7): INTEGER is Short
// and LONG is Integer. Any other name resolves as in modern files (nil).
func (c *checker) qbPrimitive(tr *ast.TypeRef) types.Type {
	if tr.Qual != nil || !c.qbAt(tr.Name.S) {
		return nil
	}
	switch strings.ToLower(tr.Name.Name) {
	case "integer":
		return types.TShort
	case "long":
		return types.TInteger
	}
	return nil
}

// fixedType resolves "STRING * n" (P4b-11): n is a constant from 1 to 32767
// and the TypeRef belongs to a Dim, Static, Shared, Common or TYPE field
// (qbFixedOK). Anything else is WB2133 and gives String. handled is false for
// every other TypeRef.
func (c *checker) fixedType(tr *ast.TypeRef) (types.Type, bool) {
	if tr.Fixed == nil {
		return nil, false
	}
	n, ok := c.constInt(tr.Fixed)
	if !ok || n < 1 || n > 32767 || !c.qbFixedOK {
		c.report("WB2133", tr.S)
		return types.TString, true
	}
	return types.FixedStringOf(int(n)), true
}

// qbDimStmt checks a DIM, STATIC, COMMON or DIM SHARED of a QB file (B.4,
// CR-B13). At module level every name is a global, and DIM SHARED and COMMON
// make it SharedDecl. In a procedure the names are procedure-wide, and they
// are static for STATIC or in a SUB ... STATIC. STATIC at module level is
// WB2016.
func (c *checker) qbDimStmt(s *ast.DimStmt) {
	main := c.proc == c.prog.Main
	if s.Static && main {
		c.report("WB2016", s.S)
	}
	for _, v := range s.Vars {
		if v == nil || v.Name == nil {
			continue
		}
		sym := c.qbDimVar(v, c.qbStorage(s.Static && !main))
		sym.SharedDecl = s.Shared && main
	}
}

// qbDimVar declares one QB variable (B.4). Without As it has its suffix or DEF
// type and the type-character key. With As it has the bare key, and a suffix
// must name the same type (WB2017). An array whose bounds are not all constant
// is dynamic, so REDIM may resize it (QB's $DYNAMIC rule).
func (c *checker) qbDimVar(v *ast.DimVar, storage Storage) *Symbol {
	key := fold(v.Name.Name)
	var elem types.Type
	if v.Type != nil {
		c.qbFixedOK = true
		elem = c.resolveType(v.Type)
		c.qbFixedOK = false
		c.checkSuffix(v.Name, elem)
	} else {
		ch := c.typeChar(v.Name)
		elem, key = suffixType(ch), key+string(ch)
	}
	dynamic := v.Dynamic
	for _, b := range v.Dims {
		c.bound(b.Lower, storage == StorageStatic)
		c.bound(b.Upper, storage == StorageStatic)
		dynamic = dynamic || !c.isConst(b.Lower) || !c.isConst(b.Upper)
	}
	vt := elem
	if v.Rank > 0 && elem != nil {
		vt = types.NewArray(elem, v.Rank)
	}
	var it types.Type
	if v.Init != nil {
		it = c.exprWant(v.Init, vt)
	}
	sym := c.qbDeclareVar(v.Name, vt, storage, dynamic, key)
	sym.Decl = v.Name.S
	c.info.Defs[v.Name] = sym
	if it != nil && vt != nil && c.coerce(v.Init, it, vt, ctxAssign) && storage == StorageStatic {
		c.staticInit(sym, v.Init, vt)
	}
	return sym
}

// isConst reports a missing bound or one with a constant value.
func (c *checker) isConst(e ast.Expr) bool {
	if e == nil {
		return true
	}
	_, ok := c.info.Consts[e]
	return ok
}

// sharedStmt checks SHARED (CR-B13). At module level it is WB2134. In a
// procedure every name binds the module-level variable in the procedure scope
// from here on, and Info.Uses records it. A name the module does not have yet
// is created there: an implicit scalar, or a dynamic array for "a()".
func (c *checker) sharedStmt(s *ast.SharedStmt) {
	if c.proc == c.prog.Main {
		c.report("WB2134", s.S)
		return
	}
	for _, v := range s.Vars {
		if v == nil || v.Name == nil {
			continue
		}
		key := fold(v.Name.Name)
		var t types.Type
		if v.Type != nil {
			c.qbFixedOK = true
			t = c.resolveType(v.Type)
			c.qbFixedOK = false
		} else {
			ch := c.typeChar(v.Name)
			t, key = suffixType(ch), key+string(ch)
		}
		sym := c.global.syms[key]
		switch {
		case sym == nil && t == nil:
			continue
		case sym == nil:
			sym = c.sharedVar(v, t, key)
		case sym.Kind != SymVar:
			c.report("WB2003", v.Name.S, "name", v.Name.Name)
			continue
		}
		c.info.Uses[v.Name] = sym
		if c.procScope.syms[key] != nil {
			c.report("WB2002", v.Name.S, "name", v.Name.Name)
			continue
		}
		c.procScope.syms[key] = sym
	}
}

// sharedVar creates the module-level variable of a SHARED name that the module
// has not declared (CR-B13).
func (c *checker) sharedVar(v *ast.DimVar, t types.Type, key string) *Symbol {
	if v.Rank > 0 {
		t = types.NewArray(t, v.Rank)
	}
	sym := c.newSymbol(SymVar, v.Name.Name, t)
	sym.Storage = StorageGlobal
	sym.Dynamic = v.Rank > 0
	sym.Implicit = v.Rank == 0
	sym.Base = c.optionBase()
	sym.Scope = c.global.span
	c.prog.Globals = append(c.prog.Globals, sym)
	c.global.syms[key] = sym
	return sym
}

// qbReDim declares the array of a QB REDIM item that names nothing visible yet
// (B.4): a dynamic array with the item's rank and its As, suffix or DEF
// element type. reDim then checks the item as in modern files.
func (c *checker) qbReDim(it *ast.ReDimItem) {
	id, ok := it.Name.(*ast.Ident)
	if !ok {
		return
	}
	if !c.qbAt(id.S) || len(it.Dims) == 0 || c.qbLookup(id) != nil {
		return
	}
	key := fold(id.Name)
	var elem types.Type
	if it.Type != nil {
		elem = c.resolveType(it.Type)
	} else {
		ch := c.typeChar(id)
		elem, key = suffixType(ch), key+string(ch)
	}
	if elem == nil {
		return
	}
	sym := c.qbDeclareVar(id, types.NewArray(elem, len(it.Dims)), c.qbStorage(false), true, key)
	sym.Decl = id.S
}

// checkDeclares compares every DECLARE of a QB file with the SUB or FUNCTION
// of that name in the same file: the kind, and the parameter count when a
// list was written (WB2018).
func (c *checker) checkDeclares() {
	for _, m := range c.prog.Modules {
		if m.Dialect != source.DialectQB {
			continue
		}
		for _, s := range m.File.Body {
			d, ok := s.(*ast.DeclareStmt)
			if !ok || d.Name == nil || declareMatches(d, m.global.syms[fold(d.Name.Name)]) {
				continue
			}
			kind := "SUB"
			if d.Function {
				kind = "FUNCTION"
			}
			c.report("WB2018", d.Name.S, "kind", kind, "name", d.Name.Name)
		}
	}
}

func declareMatches(d *ast.DeclareStmt, sym *Symbol) bool {
	if sym == nil || sym.Kind != SymProc || sym.Proc == nil || sym.Proc.Decl == nil {
		return false
	}
	pd := sym.Proc.Decl
	return pd.Function == d.Function && (!d.HasParams || len(pd.Params) == len(d.Params))
}
