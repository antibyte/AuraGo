package sema

import (
	"strconv"
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/source"
	"aurago/internal/wasbas/types"
)

func init() { stmtHandlers = append(stmtHandlers, (*checker).declStmt) }

// declStmt handles declarations and the statements that need no checking
// (Option, labels and DATA are processed before the bodies are walked).
func (c *checker) declStmt(s ast.Stmt) bool {
	switch s := s.(type) {
	case *ast.DimStmt:
		c.dimStmt(s)
	case *ast.ConstStmt:
		if !c.doneConsts[s] {
			c.constStmt(s)
		}
	case *ast.ReDimStmt:
		c.reDim(s)
	case *ast.EraseStmt:
		c.erase(s)
	case *ast.OptionStmt, *ast.TypeDecl, *ast.ProcDecl, *ast.LabelStmt, *ast.DataStmt, *ast.BadStmt:
	default:
		return false
	}
	return true
}

// collectData appends the DATA items of one file to the program-wide table, in
// source order, and maps every label to the first DATA index at or after it. The
// entry file comes first, so that Restore without a label starts at its first item.
func (c *checker) collectData(f *ast.File) {
	ast.Inspect(f, func(n ast.Node) bool {
		switch n := n.(type) {
		case *ast.LabelStmt:
			c.prog.DataLabels[n] = len(c.prog.Data)
		case *ast.DataStmt:
			for _, it := range n.Items {
				if it == nil {
					continue
				}
				d := DataItem{Span: it.S, String: it.String, Text: it.Text, Raw: it.Raw}
				if !it.String && !it.Raw {
					d.Num = dataNumber(it.Text)
				}
				c.prog.Data = append(c.prog.Data, d)
			}
		}
		return true
	})
}

// dataNumber converts a DATA number as written (sign, '_' separators, &H/&O/&B,
// a D exponent) to a Double. sema may not import the lexer, so this mirrors
// lexer.IntValue and lexer.FloatValue for the forms DATA allows.
func dataNumber(text string) float64 {
	s := strings.ReplaceAll(text, "_", "")
	sign := 1.0
	switch {
	case strings.HasPrefix(s, "-"):
		sign, s = -1, s[1:]
	case strings.HasPrefix(s, "+"):
		s = s[1:]
	}
	if len(s) > 2 && s[0] == '&' {
		base := 16
		switch s[1] {
		case 'o', 'O':
			base = 8
		case 'b', 'B':
			base = 2
		}
		u, err := strconv.ParseUint(s[2:], base, 64)
		if err != nil {
			return 0
		}
		return sign * float64(u)
	}
	s = strings.Map(func(r rune) rune {
		if r == 'd' || r == 'D' {
			return 'e'
		}
		return r
	}, s)
	f, _ := strconv.ParseFloat(s, 64)
	return sign * f
}

// collectLabels records the labels of one body, nested blocks included, so that
// GoTo can jump forward. Duplicates are WB2008.
func (c *checker) collectLabels(p *Proc, body []ast.Stmt, span source.Span) {
	for _, s := range body {
		ast.Inspect(s, func(n ast.Node) bool {
			if skipLabelScan(n) {
				return false
			}
			l, ok := n.(*ast.LabelStmt)
			if !ok {
				return true
			}
			key := fold(l.Name)
			if p.Labels[key] != nil {
				c.report("WB2008", l.S, "name", l.Name)
				return true
			}
			p.Labels[key] = l
			sym := c.newSymbol(SymLabel, l.Name, nil)
			sym.Decl = l.S
			sym.Scope = span
			sym.Proc = p
			sym.Label = l
			c.labelSyms[l] = sym
			return true
		})
	}
}

// declareTypes declares the TYPE names; fields are resolved after the
// top-level constants so that bounds may use them.
func (c *checker) declareTypes(body []ast.Stmt) {
	for _, s := range body {
		d, ok := s.(*ast.TypeDecl)
		if !ok || d.Name == nil {
			continue
		}
		c.declSuffix(d.Name)
		key := fold(d.Name.Name)
		if c.typeSyms[key] != nil || types.Primitive(d.Name.Name) != nil {
			c.report("WB2002", d.Name.S, "name", d.Name.Name)
			continue
		}
		if d.Delegate != nil {
			sym := c.newSymbol(SymType, d.Name.Name, &types.Signature{Result: types.TVoid})
			sym.Public, sym.Decl, sym.Scope = d.Public, d.Name.S, c.global.span
			c.typeSyms[key], c.info.Defs[d.Name] = sym, sym
			continue
		}
		st := &types.StructType{Name: d.Name.Name, Decl: d.Name.S}
		if c.cur != nil {
			st.Module = c.cur.Prefix
		}
		sym := c.newSymbol(SymType, d.Name.Name, st)
		sym.Public = d.Public || c.qbExported(d.S)
		sym.Decl = d.Name.S
		sym.Scope = c.global.span
		c.typeSyms[key] = sym
		c.info.Defs[d.Name] = sym
		c.typeDecls = append(c.typeDecls, typeDecl{decl: d, st: st, mod: c.cur})
	}
}

// topConsts evaluates the top-level Const statements first, in source order,
// so that TYPE bounds, Optional defaults and procedure bodies can use them.
func (c *checker) topConsts(body []ast.Stmt) {
	for _, s := range body {
		if cs, ok := s.(*ast.ConstStmt); ok {
			c.constStmt(cs)
			c.doneConsts[cs] = true
		}
	}
}

func (c *checker) resolveFields() {
	for _, td := range c.typeDecls {
		if td.mod != nil {
			c.enter(td.mod)
		}
		names := map[string]bool{}
		for _, fd := range td.decl.Fields {
			if fd == nil || fd.Name == nil || !c.typeField(fd) {
				continue
			}
			c.declSuffix(fd.Name)
			key := fold(fd.Name.Name)
			if names[key] {
				c.report("WB2002", fd.Name.S, "name", fd.Name.Name)
				continue
			}
			names[key] = true
			c.qbFixedOK = true
			t := c.resolveType(fd.Type)
			c.qbFixedOK = false
			if t == nil {
				t = types.TInvalid
			}
			f := &types.Field{Name: fd.Name.Name, Type: t, Index: len(td.st.Fields), Decl: fd.Name.S, ReadOnly: fd.Mods.ReadOnly}
			f.Base = c.optionBase()
			if fd.DynamicRank > 0 {
				f.Type = types.NewArray(t, fd.DynamicRank)
			}
			if len(fd.Dims) > 0 {
				f.Dims = c.fieldDims(fd)
				f.Type = types.NewArray(t, len(fd.Dims))
			}
			td.st.Fields = append(td.st.Fields, f)
		}
	}
}

// fieldDims evaluates the constant bounds of a fixed array field (WB2109).
func (c *checker) fieldDims(fd *ast.FieldDecl) []types.Dim {
	dims := make([]types.Dim, len(fd.Dims))
	for i, b := range fd.Dims {
		lo, okLo := int64(c.optionBase()), true
		if b.Lower != nil {
			lo, okLo = c.constInt(b.Lower)
		}
		hi, okHi := c.constInt(b.Upper)
		if !okLo || !okHi {
			c.report("WB2109", fd.Name.S, "name", fd.Name.Name)
		}
		dims[i] = types.Dim{Lower: lo, Upper: hi}
	}
	return dims
}

// constInt evaluates e as a constant integer; floats round half to even.
func (c *checker) constInt(e ast.Expr) (int64, bool) {
	t := c.expr(e)
	v, ok := c.info.Consts[e]
	if t == nil || !ok || !types.IsNumeric(t) {
		return 0, false
	}
	n, err := types.Convert(v, types.TLong)
	if err != nil {
		return 0, false
	}
	return n.I, true
}

// orderTypes reports TYPEs that contain themselves directly, through nested
// TYPEs or through fixed array fields (WB2118), and fills Program.Types in
// dependency order.
func (c *checker) orderTypes() {
	state := map[*types.StructType]int{}
	var visit func(st *types.StructType)
	visit = func(st *types.StructType) {
		state[st] = 1
		for _, f := range st.Fields {
			inner := structOf(f.Type)
			if inner == nil {
				continue
			}
			switch state[inner] {
			case 1:
				c.report("WB2118", inner.Decl, "name", inner.Name)
				f.Type = types.TInvalid
			case 0:
				visit(inner)
			}
		}
		state[st] = 2
		st.Index = len(c.prog.Types)
		c.prog.Types = append(c.prog.Types, st)
	}
	for _, td := range c.typeDecls {
		if state[td.st] == 0 {
			visit(td.st)
		}
	}
	for _, st := range c.records {
		if state[st] == 0 {
			visit(st)
		}
	}
	c.typesOrdered = true
}

func structOf(t types.Type) *types.StructType {
	for {
		a, ok := t.(*types.ArrayType)
		if !ok {
			break
		}
		t = a.Elem
	}
	st, _ := t.(*types.StructType)
	return st
}

// declareProcs declares every Sub and Function with its signature, parameter
// symbols and result variable, so that calls may precede the declaration. A
// later procedure with the name of an earlier one overloads it (P4a-17);
// generic procedures are skipped (genericDecl).
func (c *checker) declareProcs(body []ast.Stmt) {
	for _, s := range body {
		d, ok := s.(*ast.ProcDecl)
		if !ok || d.Name == nil || c.genericDecl(d.Name, d.TypeParams) {
			continue
		}
		p := &Proc{Decl: d, Name: d.Name.Name, Body: d.Body, Labels: map[string]*ast.LabelStmt{}, Module: c.cur}
		sym := c.newSymbol(SymProc, p.Name, nil)
		sym.Public = d.Public
		sym.Proc = p
		p.Sym = sym
		c.qbProc(p)
		first := c.overloadOf(d.Name)
		if first == nil {
			c.declare(d.Name, sym)
		}
		p.Sig = c.signature(p)
		sym.Type = p.Sig
		if first != nil && !c.joinOverload(first, p, d.Name) {
			continue
		}
		c.prog.Procs = append(c.prog.Procs, p)
	}
}

func valid(t types.Type) types.Type {
	if bad(t) {
		return nil
	}
	return t
}

func (c *checker) signature(p *Proc) *types.Signature {
	d := p.Decl
	sig := &types.Signature{Result: types.TVoid}
	names := map[string]bool{}
	seenOptional := false
	for _, prm := range d.Params {
		if prm == nil || prm.Name == nil {
			continue
		}
		c.declSuffix(prm.Name)
		tp := c.param(prm, &seenOptional)
		ps := c.newSymbol(SymParam, prm.Name.Name, valid(tp.Type))
		ps.Storage = StorageParam
		ps.Dynamic = tp.Array
		ps.Decl = prm.Name.S
		ps.Scope = d.S
		ps.Proc = p
		ps.Param = tp
		ps.ParamIndex = len(sig.Params)
		c.qbParamKey(ps, prm)
		c.info.Defs[prm.Name] = ps
		key := fold(prm.Name.Name)
		if names[key] {
			c.report("WB2002", prm.Name.S, "name", prm.Name.Name)
		}
		names[key] = true
		sig.Params = append(sig.Params, tp)
		p.Params = append(p.Params, ps)
	}
	c.paramArrayLast(p, sig)
	if d.Function {
		var rt types.Type = types.TInvalid
		if d.Result == nil && c.qbAt(d.Name.S) {
			rt = c.qbResultType(d)
		} else if d.Result == nil {
			c.report("WB2009", d.Name.S, "name", d.Name.Name)
		} else if t := c.resolveType(d.Result); t != nil {
			rt = t
		}
		sig.Result = rt
		rs := c.newSymbol(SymResult, p.Name, valid(rt))
		rs.Storage = StorageLocal
		rs.Decl = d.Name.S
		rs.Scope = d.S
		rs.Proc = p
		p.Result = rs
	}
	return sig
}

// param builds one parameter: WB2009 without a type, WB2012 for a required
// parameter after an Optional one (a ParamArray may follow Optional ones).
// Array parameters use a shared header unless explicitly declared ByVal in modern code.
func (c *checker) param(prm *ast.Param, seenOptional *bool) *types.Param {
	tp := &types.Param{Name: prm.Name.Name, Type: types.TInvalid, Optional: prm.Optional, ParamArray: prm.ParamArray}
	if prm.Type == nil && c.qbAt(prm.Name.S) {
		tp.Type = c.qbParamType(prm)
	} else if prm.Type == nil {
		c.report("WB2009", prm.Name.S, "name", prm.Name.Name)
	} else if t := c.resolveType(prm.Type); t != nil {
		tp.Type = t
		if prm.Array {
			tp.Type = types.TInvalid
			if at := c.arrayOf(t, prm.Rank, prm.Type.S); at != nil {
				tp.Type = at
			}
		}
	}
	_, isArray := tp.Type.(*types.ArrayType)
	tp.Array = prm.Array || isArray
	tp.CopyArray = isArray && prm.Mode == ast.ModeByVal && !c.qbAt(prm.S)
	tp.ByRef = (prm.Mode == ast.ModeByRef || (prm.Mode == ast.ModeDefault && c.qbAt(prm.S))) && !tp.Array
	switch {
	case prm.Optional:
		*seenOptional = true
		tp.Default = c.paramDefault(prm, tp.Type)
	case *seenOptional && !prm.ParamArray:
		c.report("WB2012", prm.Name.S, "name", prm.Name.Name)
	}
	return tp
}

// paramDefault evaluates an Optional default as a constant of the parameter
// type (WB2013 when it is missing or not constant). The result is never nil.
func (c *checker) paramDefault(prm *ast.Param, t types.Type) *types.ConstValue {
	zero := &types.ConstValue{Type: t}
	if prm.Default == nil || prm.Array {
		c.report("WB2013", prm.Name.S, "name", prm.Name.Name)
		return zero
	}
	dt := c.expr(prm.Default)
	if dt == nil {
		return zero
	}
	v, ok := c.info.Consts[prm.Default]
	if !ok {
		c.report("WB2013", prm.Name.S, "name", prm.Name.Name)
		return zero
	}
	if bad(t) || !c.coerce(prm.Default, dt, t, ctxConvert) {
		return zero
	}
	nv, err := types.Convert(v, t)
	if err != nil {
		return zero
	}
	return &nv
}

func (c *checker) dimStmt(s *ast.DimStmt) {
	if c.qbAt(s.S) {
		c.qbDimStmt(s)
		return
	}
	main := c.proc == c.prog.Main
	if s.Static && main {
		c.report("WB2016", s.S)
	}
	for _, v := range s.Vars {
		if v != nil && v.Name != nil {
			if sym := c.dimVar(v, s.Static && !main); sym != nil && main {
				sym.Public = s.Public
			}
		}
	}
}

// dimVar declares one variable (P0-7). A Dim at the top level outside any block
// declares a global; Static gives static storage; everything else is local.
// The initializer is checked against the declared type, so an array literal
// takes its element type from it (P4a-20); a fixed array still has no
// initializer. An array without bounds is dynamic, whether declared "T()" or
// inferred from an array initializer.
func (c *checker) dimVar(v *ast.DimVar, static bool) *Symbol {
	var elem types.Type
	if v.Type != nil {
		elem = c.resolveType(v.Type)
	}
	for _, b := range v.Dims {
		c.bound(b.Lower, static)
		c.bound(b.Upper, static)
	}
	vt := elem
	if v.Rank > 0 && elem != nil {
		vt = types.NewArray(elem, v.Rank)
	}
	var it types.Type
	if v.Init != nil {
		it = c.exprWant(v.Init, vt)
		if v.Rank > 0 && !v.Dynamic {
			c.report("WB4001", v.Init.Span(), "feature", "Array initializer")
			it = nil
		}
	}
	switch {
	case v.Type == nil && v.Init == nil:
		c.report("WB2009", v.Name.S, "name", v.Name.Name)
	case v.Type == nil && it != nil:
		vt = c.inferVar(v, it)
	case vt != nil && it != nil:
		c.coerce(v.Init, it, vt, ctxAssign)
	}
	_, isArray := vt.(*types.ArrayType)
	storage := StorageLocal
	switch {
	case static:
		storage = StorageStatic
	case c.proc == c.prog.Main && c.scope == c.global:
		storage = StorageGlobal
	}
	sym := c.declareVar(v.Name, vt, storage, v.Dynamic || (isArray && len(v.Dims) == 0))
	if static && v.Init != nil && it != nil && vt != nil {
		c.staticInit(sym, v.Init, vt)
	}
	return sym
}

// staticInit stores the constant initializer of a Static (WB2112, P0-19).
func (c *checker) staticInit(sym *Symbol, init ast.Expr, t types.Type) {
	v, ok := c.info.Consts[init]
	if !ok {
		c.requireConst(init)
		return
	}
	if nv, err := types.Convert(v, t); err == nil {
		sym.Const = &nv
	}
}

// bound checks one array bound: an Integer expression, constant when mustConst.
func (c *checker) bound(e ast.Expr, mustConst bool) {
	if e == nil {
		return
	}
	t := c.expr(e)
	if t == nil || !c.coerce(e, t, types.TInteger, ctxConvert) {
		return
	}
	if _, ok := c.info.Consts[e]; mustConst && !ok {
		c.requireConst(e)
	}
}

func (c *checker) constStmt(s *ast.ConstStmt) {
	for _, it := range s.Items {
		if it == nil || it.Name == nil {
			continue
		}
		var t types.Type
		if it.Type != nil {
			t = c.resolveType(it.Type)
		}
		typed := it.Type != nil
		if !typed && it.Name.Suffix != 0 && c.qbAt(it.Name.S) {
			t, typed = suffixType(it.Name.Suffix), true
		}
		var val *types.ConstValue
		if vt := c.expr(it.Value); vt != nil {
			v, ok := c.info.Consts[it.Value]
			switch {
			case !ok:
				c.requireConst(it.Value)
			case !typed:
				t, val = vt, &v
			case t != nil && c.coerce(it.Value, vt, t, ctxAssign):
				if nv, err := types.Convert(v, t); err == nil {
					val = &nv
				}
			}
		}
		if val == nil {
			t = nil
		}
		sym := c.newSymbol(SymConst, it.Name.Name, t)
		sym.Public = s.Public && c.scope == c.global
		sym.Const = val
		if c.scope != c.global {
			sym.Proc = c.proc
		}
		c.declare(it.Name, sym)
	}
}

// reDim checks ReDim: a dynamic array (WB2116 for fixed bounds), the same rank
// (WB2117) and, with As, the same element type.
func (c *checker) reDim(s *ast.ReDimStmt) {
	for _, it := range s.Items {
		if it == nil || it.Name == nil {
			continue
		}
		for _, b := range it.Dims {
			c.bound(b.Lower, false)
			c.bound(b.Upper, false)
		}
		c.qbReDim(it)
		sym, at := c.arrayTarget(it.Name)
		if sym == nil {
			continue
		}
		if !sym.Dynamic {
			c.report("WB2116", it.Name.Span(), "name", exprName(it.Name))
			continue
		}
		if len(it.Dims) > 0 && len(it.Dims) != at.Rank {
			c.report("WB2117", it.Name.Span(), "name", exprName(it.Name), "from", strconv.Itoa(at.Rank), "to", strconv.Itoa(len(it.Dims)))
		}
		if it.Type != nil {
			if et := c.resolveType(it.Type); et != nil && !types.Identical(et, at.Elem) {
				c.report("WB2104", it.Type.S, "from", et.String(), "to", at.Elem.String())
			}
		}
	}
}

func (c *checker) erase(s *ast.EraseStmt) {
	for _, id := range s.Names {
		c.arrayTarget(id)
	}
}
