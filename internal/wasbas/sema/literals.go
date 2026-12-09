package sema

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/types"
)

func init() {
	exprHandlers = append(exprHandlers, (*checker).literalNode)
	wantHandlers = append(wantHandlers, (*checker).literalWant)
}

// literalWant types an array literal from a one-dimensional array target
// (P4a-20) and checks every element against the target's element type. Any
// other target leaves the literal to its natural type.
func (c *checker) literalWant(e ast.Expr, want types.Type) (types.Type, bool) {
	lit, ok := e.(*ast.ArrayLit)
	if !ok {
		return nil, false
	}
	at, ok := want.(*types.ArrayType)
	if !ok || at.Rank != 1 {
		return nil, false
	}
	good := true
	for _, x := range lit.Elems {
		t := c.exprWant(x, at.Elem)
		if t == nil || !c.coerce(x, t, at.Elem, ctxAssign) {
			good = false
		}
	}
	if !good {
		return nil, true
	}
	return want, true
}

// literalNode types an array literal without a target.
func (c *checker) literalNode(e ast.Expr) (types.Type, bool) {
	lit, ok := e.(*ast.ArrayLit)
	if !ok {
		return nil, false
	}
	return c.literalNatural(lit), true
}

// literalNatural gives a target-less literal the dominant type of its
// elements, as a 0-based one-dimensional array. With no dominant type, and
// for {} (which needs a target), it reports WB2130 at the brace. Each element
// is converted to the element type.
func (c *checker) literalNatural(lit *ast.ArrayLit) types.Type {
	ts := make([]types.Type, len(lit.Elems))
	good := true
	for i, x := range lit.Elems {
		if ts[i] = c.expr(x); ts[i] == nil {
			good = false
		}
	}
	if !good {
		return nil
	}
	elem := dominantType(ts)
	if elem == nil {
		c.report("WB2130", lit.S)
		return nil
	}
	for i, x := range lit.Elems {
		c.coerce(x, ts[i], elem, ctxAssign)
	}
	return types.NewArray(elem, 1)
}

// dominantType gives the element type of a literal: the widest type when all
// elements are numeric, otherwise the type that all elements share (String,
// Boolean, one enum, one class or one TYPE). It is nil for no elements,
// mixed types, Nothing and nested arrays.
func dominantType(ts []types.Type) types.Type {
	if len(ts) == 0 {
		return nil
	}
	first := ts[0]
	if types.IsNumeric(first) {
		p := first
		for _, t := range ts[1:] {
			if !types.IsNumeric(t) {
				return nil
			}
			p = types.Promote(p, t)
		}
		return p
	}
	for _, t := range ts[1:] {
		if !types.Identical(t, first) {
			return nil
		}
	}
	if _, isArray := first.(*types.ArrayType); isArray || first.Kind() == types.Nothing {
		return nil
	}
	return first
}

// inferVar types "Dim name[()] = init" from the initializer. Nothing has no
// type (WB2009). "Dim a() = x" needs an array of that rank (WB2104
// otherwise).
func (c *checker) inferVar(v *ast.DimVar, it types.Type) types.Type {
	if it.Kind() == types.Nothing {
		c.report("WB2009", v.Name.S, "name", v.Name.Name)
		return nil
	}
	if at, ok := it.(*types.ArrayType); v.Rank > 0 && (!ok || at.Rank != v.Rank) {
		c.mismatch(v.Init.Span(), it, types.NewArray(it, v.Rank), ctxAssign)
		return nil
	}
	return it
}

// wholeArrayTarget reports a symbol that a whole array may be assigned to
// (P4a-20): a dynamic array variable or a function result. Fixed arrays and
// array parameters may not.
func wholeArrayTarget(sym *Symbol) bool {
	return sym.Kind == SymResult || (sym.Kind == SymVar && sym.Dynamic)
}

// arrayVar resolves the array named by a ReDim or Erase item. It may be an
// array variable or parameter, or an array field of the current class or
// TYPE. A field goes through expr, so Info.Members records the implicit Me
// (WB2209 in a Shared member). Anything else is WB2107. It marks the array
// Written and returns nil after an error.
func (c *checker) arrayVar(id *ast.Ident) (*Symbol, *types.ArrayType) {
	sym := c.resolve(id)
	if sym == nil || sym.Type == nil {
		return nil, nil
	}
	field := sym.Kind == SymMember && sym.Member != nil && sym.Member.Kind == types.MemberField
	at, isArray := sym.Type.(*types.ArrayType)
	if !isArray || (!field && sym.Kind != SymVar && sym.Kind != SymParam) {
		c.report("WB2107", id.S, "name", id.Name)
		return nil, nil
	}
	if field && c.expr(id) == nil {
		return nil, nil
	}
	sym.Written = true
	return sym, at
}
