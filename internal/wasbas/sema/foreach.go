package sema

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/types"
)

func init() { stmtHandlers = append(stmtHandlers, (*checker).forEachNode) }

func (c *checker) forEachNode(s ast.Stmt) bool {
	fe, ok := s.(*ast.ForEachStmt)
	if !ok {
		return false
	}
	c.forEach(fe)
	return true
}

// forEach checks "For Each x [As T] In e … Next [x]" (P4a-21).
//   - The source is checked before the loop variable is bound.
//   - The variable lives in a scope of the loop, so a new one is visible in
//     the body only.
//   - Info.ForEach is recorded when both the source and the variable are valid.
//   - The element converts to the variable's type like an assignment (WB2104).
func (c *checker) forEach(s *ast.ForEachStmt) {
	fi := c.forEachSource(s)
	if fi != nil && fi.Visitor != nil {
		return
	}
	c.openScope(s.S)
	if s.Var != nil {
		var elem types.Type
		if fi != nil {
			elem = fi.Elem
		}
		sym := c.forEachVar(s, elem)
		if sym != nil {
			c.nextVar(s, sym)
		}
		if fi != nil && sym != nil && !bad(sym.Type) && c.convertResult(s.Var.S, elem, sym.Type) {
			fi.Var = sym
			if !types.Identical(elem, sym.Type) {
				fi.Conv = sym.Type
			}
			c.info.ForEach[s] = fi
		}
	}
	c.block(s.Body, s.S)
	c.closeScope()
}

// forEachSource checks the In expression. An array of any rank walks its
// elements. A class or TYPE needs Count and a Default Item(Integer)
// property. Anything else is WB2129 at the expression.
func (c *checker) forEachSource(s *ast.ForEachStmt) *ForEachInfo {
	t := c.expr(s.In)
	if t == nil {
		return nil
	}
	if producer, ok := t.(*types.Signature); ok && producer.Iterator {
		return c.iteratorLoop(s, producer)
	}
	if at, ok := t.(*types.ArrayType); ok {
		return &ForEachInfo{Elem: at.Elem, Array: at}
	}
	if fi := c.collection(s.In, t); fi != nil {
		return fi
	}
	c.report("WB2129", s.In.Span(), "type", t.String())
	return nil
}

// collection finds the Default property Item(Integer) of a class or TYPE and
// an Integer Count. Count is either a field or auto-property (CountField) or
// a parameterless property with Get (Count). Both calls take the In
// expression as receiver. Item's argument is nil because lowering passes the
// loop index.
func (c *checker) collection(in ast.Expr, t types.Type) *ForEachInfo {
	switch t.(type) {
	case *types.ClassType, *types.StructType:
	default:
		return nil
	}
	item := types.DefaultProperty(t)
	if item == nil || !indexedByInteger(item) || !c.accessible(item) {
		return nil
	}
	info := c.prog.Members[item]
	if info == nil || info.Get == nil {
		return nil
	}
	r := recvInfo{x: in, t: t}
	fi := &ForEachInfo{Elem: item.Type}
	fi.Item = &Call{Kind: CallMethod, Proc: info.Get, Member: item, Args: []ast.Expr{nil},
		Defaults: []*types.ConstValue{nil}, ByRefOut: []bool{false}, Result: item.Type}
	receiverOf(fi.Item, item, r)
	for _, m := range memberList(t, "Count") {
		if !c.accessible(m) || !types.Identical(m.Type, types.TInteger) {
			continue
		}
		if m.Kind == types.MemberField || m.Auto {
			fi.CountField = m
			return fi
		}
		if m.Kind != types.MemberProperty || !m.HasGet || (m.Sig != nil && len(m.Sig.Params) > 0) {
			continue
		}
		if get := c.prog.Members[m]; get != nil && get.Get != nil {
			fi.Count = &Call{Kind: CallMethod, Proc: get.Get, Member: m, Result: m.Type}
			receiverOf(fi.Count, m, r)
			return fi
		}
	}
	return nil
}

// indexedByInteger reports a readable property with one Integer parameter.
func indexedByInteger(m *types.Member) bool {
	return m.Kind == types.MemberProperty && m.HasGet && m.Sig != nil &&
		len(m.Sig.Params) == 1 && types.Identical(m.Sig.Params[0].Type, types.TInteger)
}

// forEachVar binds the loop variable. With As T, or when the name is not
// declared, it declares a new local of type T or of the element type (nil
// after an error). Otherwise it uses the existing variable, parameter or
// result variable, and reports WB2003 for any other symbol.
func (c *checker) forEachVar(s *ast.ForEachStmt, elem types.Type) *Symbol {
	if s.Type == nil && c.lookupIdent(s.Var) != nil {
		sym := c.resolve(s.Var)
		if sym == nil {
			return nil
		}
		if sym.Kind != SymVar && sym.Kind != SymParam && sym.Kind != SymResult {
			c.report("WB2003", s.Var.S, "name", s.Var.Name)
			return nil
		}
		sym.Written = true
		c.use(sym)
		c.record(s.Var, sym.Type)
		return sym
	}
	t := elem
	if s.Type != nil {
		t = c.resolveType(s.Type)
	}
	_, isArray := t.(*types.ArrayType)
	sym := c.declareVar(s.Var, t, StorageLocal, isArray)
	sym.Written = true
	c.use(sym)
	c.record(s.Var, t)
	return sym
}

// nextVar records the Next identifier as a use of the loop variable. The
// parser reported a mismatch (WB1015).
func (c *checker) nextVar(s *ast.ForEachStmt, sym *Symbol) {
	n := s.NextVar
	if n == nil || fold(n.Name) != fold(s.Var.Name) {
		return
	}
	if c.qbAt(n.S) {
		c.checkSuffix(n, sym.Type)
	} else if n.Suffix != 0 {
		c.suffixError(n, "WB4001")
	}
	c.info.Uses[n] = sym
	if sym.Kind == SymResult {
		c.info.Results[n] = sym.Proc
	}
}
