package sema

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/source"
	"aurago/internal/wasbas/types"
)

func init() { stmtHandlers = append(stmtHandlers, (*checker).execStmt) }

// execStmt checks the executable statements; calls are in calls.go and
// declarations in decls.go. Exit, Continue and Stop need no checking: the
// parser verified their context.
func (c *checker) execStmt(s ast.Stmt) bool {
	switch s := s.(type) {
	case *ast.AssignStmt:
		c.assign(s)
	case *ast.PrintStmt:
		c.printStmt(s)
	case *ast.InputStmt:
		c.qbInt(s.File) // INPUT # (P4c J2)
		if s.Prompt != nil {
			c.expr(s.Prompt)
		}
		for _, x := range s.Targets {
			c.fieldTarget(x, "Input")
		}
	case *ast.LineInputStmt:
		c.lineInput(s)
	case *ast.ReadStmt:
		for _, x := range s.Targets {
			c.fieldTarget(x, "Read")
		}
	case *ast.IfStmt:
		c.ifStmt(s)
	case *ast.SelectStmt:
		c.selectStmt(s)
	case *ast.ForStmt:
		c.forStmt(s)
	case *ast.DoStmt:
		if s.Test != ast.DoNone {
			c.cond(s.Cond)
		}
		c.block(s.Body, s.S)
	case *ast.WhileStmt:
		c.cond(s.Cond)
		c.block(s.Body, s.S)
	case *ast.ReturnStmt:
		c.returnStmt(s)
	case *ast.GoToStmt:
		if s.Label != nil {
			c.labelRef(s.Label, c.proc)
		}
	case *ast.RestoreStmt:
		if s.Label != nil {
			c.labelRef(s.Label, c.proc, c.prog.Main)
		}
	case *ast.EndStmt:
		if t := c.expr(s.Code); t != nil {
			c.coerce(s.Code, t, types.TInteger, ctxConvert)
		}
	case *ast.ExitStmt, *ast.ContinueStmt, *ast.StopStmt:
	default:
		return false
	}
	return true
}

// block checks a nested statement list in a scope of its own (P0-7). The scope
// spans the statements, or fallback when the list is empty.
func (c *checker) block(body []ast.Stmt, fallback source.Span) {
	span := fallback
	if n := len(body); n > 0 && body[0] != nil && body[n-1] != nil {
		span = source.Span{Start: body[0].Span().Start, End: body[n-1].Span().End}
	}
	c.openScope(span)
	c.stmts(body)
	c.closeScope()
}

// assign checks "target = value" and the compound forms. A compound assignment
// reads the target, applies the operator with the P0-16 typing of
// "target op value" and converts the result back to the target type; its
// diagnostics point at the value.
func (c *checker) assign(s *ast.AssignStmt) {
	c.compound = s.Op != ast.Assign
	tt, root := c.target(s.Target, "Assignment")
	c.compound = false
	vt := c.exprWant(s.Value, tt)
	if tt == nil || vt == nil {
		return
	}
	if s.Op == ast.Assign {
		c.coerce(s.Value, vt, tt, ctxAssign)
		return
	}
	if root != nil {
		c.use(root)
	}
	op := s.Op.Binary()
	if res, found := c.userOperator(op.Symbol(), false, []ast.Expr{s.Target, s.Value}, []types.Type{tt, vt}, s.Value.Span()); found {
		if res != nil {
			c.info.Calls[s] = res
			c.convertResult(s.Value.Span(), res.Result, tt)
		}
		return
	}
	opType, result, ok := binaryTypes(op, tt, vt)
	if !ok {
		c.report("WB2102", s.Value.Span(), "op", op.Symbol(), "left", tt.String(), "right", vt.String())
		return
	}
	if opType != nil {
		c.convertOperand(s.Value, vt, opType)
	}
	c.convertResult(s.Value.Span(), result, tt)
}

// target checks an assignment, Input, Line Input or Read target and marks its
// root variable Written. It returns the target type and the root variable
// (nil for a property, whose PropRef gets the Set call), or nil after an
// error: WB2003 for a name that is not a variable, WB4001 for a whole array,
// WB2014 for an expression that is not an lvalue. Member targets go through
// memberTarget.
func (c *checker) target(e ast.Expr, what string) (types.Type, *Symbol) {
	switch x := e.(type) {
	case *ast.Ident:
		if !c.isMemberName(x) {
			return c.targetName(x)
		}
	case *ast.SelectorExpr, *ast.CallExpr:
	default:
		if c.expr(e) != nil {
			c.report("WB2014", e.Span(), "what", what)
		}
		return nil, nil
	}
	t := c.expr(e)
	if t == nil {
		return nil, nil
	}
	if mt, root, handled := c.memberTarget(e, t); handled {
		return mt, root
	}
	if root := c.lvalueRoot(e); root != nil {
		root.Written = true
		return t, root
	}
	c.report("WB2014", e.Span(), "what", what)
	return nil, nil
}

// targetName checks a bare name as a target: a variable, parameter or result
// variable (P0-18). A whole array is a target only when it is dynamic or a
// function result (P4a-20); otherwise it is WB4001.
func (c *checker) targetName(id *ast.Ident) (types.Type, *Symbol) {
	sym := c.resolve(id)
	if sym == nil {
		return nil, nil
	}
	if sym.Kind != SymVar && sym.Kind != SymParam && sym.Kind != SymResult {
		c.report("WB2003", id.S, "name", id.Name)
		return nil, nil
	}
	sym.Written = true
	if sym.Type == nil {
		return nil, nil
	}
	_, isArray := sym.Type.(*types.ArrayType)
	switch {
	case isArray && c.qbAt(id.S):
		c.report("WB4106", id.S, "name", id.Name)
		return nil, nil
	case isArray && !wholeArrayTarget(sym):
		c.report("WB4001", id.S, "feature", "Array assignment")
		return nil, nil
	}
	return c.record(id, sym.Type), sym
}

// printStmt checks the Print items: numbers, Booleans and strings print; any
// other type is WB2101 (to String).
func (c *checker) printStmt(s *ast.PrintStmt) {
	c.printUsing(s)
	for _, it := range s.Items {
		if it == nil || it.Value == nil {
			continue
		}
		if t := c.expr(it.Value); t != nil && !concatable(t) {
			c.report("WB2101", it.Value.Span(), "from", t.String(), "to", "String")
		}
	}
}

// fieldTarget checks an Input or Read target: a numeric or String variable,
// array element or field (any other type is WB2101 from String).
func (c *checker) fieldTarget(x ast.Expr, what string) {
	t, _ := c.target(x, what)
	if t != nil && !types.IsNumeric(t) && t.Kind() != types.String {
		c.report("WB2101", x.Span(), "from", "String", "to", t.String())
	}
}

// lineInput checks Line Input; the target must be a String (WB2104).
func (c *checker) lineInput(s *ast.LineInputStmt) {
	c.qbInt(s.File) // LINE INPUT # (P4c J2)
	if s.Prompt != nil {
		c.expr(s.Prompt)
	}
	t, _ := c.target(s.Target, "Line Input")
	if t != nil && t.Kind() != types.String {
		c.report("WB2104", s.Target.Span(), "from", "String", "to", t.String())
	}
}

// cond checks a condition: Boolean or any numeric type (P0-16), else WB2106.
func (c *checker) cond(e ast.Expr) {
	t := c.expr(e)
	if t != nil && !types.IsNumeric(t) && t.Kind() != types.Boolean {
		c.report("WB2106", e.Span(), "type", t.String())
	}
}

func (c *checker) ifStmt(s *ast.IfStmt) {
	c.cond(s.Cond)
	c.block(s.Then, s.S)
	for _, cl := range s.ElseIfs {
		if cl != nil {
			c.cond(cl.Cond)
			c.block(cl.Body, cl.S)
		}
	}
	c.block(s.Else, s.S)
}

func (c *checker) selectStmt(s *ast.SelectStmt) {
	st := c.expr(s.Subject)
	for _, cl := range s.Cases {
		if cl == nil {
			continue
		}
		for _, it := range cl.Items {
			if it != nil {
				c.caseItem(it, st)
			}
		}
		c.block(cl.Body, cl.S)
	}
}

// caseItem checks one Case item against the subject type st (nil after an
// error): "=" for a value, ">=" and "<=" for the bounds of a range, the given
// operator for Is.
func (c *checker) caseItem(it *ast.CaseItem, st types.Type) {
	switch it.Kind {
	case ast.CaseRange:
		c.caseValue(it.X, ast.BinGe, st)
		c.caseValue(it.Y, ast.BinLe, st)
	case ast.CaseIs:
		c.caseValue(it.X, it.Op, st)
	default:
		c.caseValue(it.X, ast.BinEq, st)
	}
}

// caseValue checks that "subject op x" is defined (WB2102 at x) and converts x
// to the comparison type; the subject itself is never converted.
func (c *checker) caseValue(x ast.Expr, op ast.BinaryOp, st types.Type) {
	xt := c.expr(x)
	if xt == nil || st == nil {
		return
	}
	opType, _, ok := binaryTypes(op, st, xt)
	if !ok {
		c.report("WB2102", x.Span(), "op", op.Symbol(), "left", st.String(), "right", xt.String())
		return
	}
	c.convertOperand(x, xt, opType)
}

func (c *checker) forStmt(s *ast.ForStmt) {
	if s.Parallel {
		if c.qbAt(s.S) {
			c.report("WB4103", s.S, "feature", "Parallel For")
		} else {
			c.parallelFor(s)
			return
		}
	}
	if s.Type != nil {
		// Bounds are evaluated in the enclosing scope before the counter exists.
		vt := c.resolveType(s.Type)
		for _, x := range []ast.Expr{s.Start, s.End, s.Step} {
			if x != nil {
				if t := c.expr(x); t != nil && vt != nil {
					c.coerce(x, t, vt, ctxConvert)
				}
			}
		}
		c.openScope(s.S)
		if s.Var != nil && vt != nil {
			sym := c.declareVar(s.Var, vt, StorageLocal, false)
			sym.Written = true
		}
		c.forVar(s)
		c.block(s.Body, s.S)
		c.closeScope()
		return
	}
	var vt types.Type
	if s.Var != nil {
		vt = c.forVar(s)
	}
	for _, x := range []ast.Expr{s.Start, s.End, s.Step} {
		if x == nil {
			continue
		}
		if t := c.expr(x); t != nil && vt != nil {
			c.coerce(x, t, vt, ctxConvert)
		}
	}
	c.block(s.Body, s.S)
}

// forVar resolves the loop variable, which must be a numeric scalar variable
// (WB2115), and records it for the matching Next identifier as well (a
// mismatch was reported by the parser as WB1015).
func (c *checker) forVar(s *ast.ForStmt) types.Type {
	sym := c.resolve(s.Var)
	if sym == nil {
		return nil
	}
	isVar := sym.Kind == SymVar || sym.Kind == SymParam || sym.Kind == SymResult
	if !isVar || !types.IsNumeric(sym.Type) {
		c.report("WB2115", s.Var.S)
		return nil
	}
	sym.Written = true
	c.use(sym)
	c.record(s.Var, sym.Type)
	if n := s.NextVar; n != nil && fold(n.Name) == fold(s.Var.Name) {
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
	return sym.Type
}

// returnStmt converts a Function's return value to the result type and marks
// the result variable Written. A value in a Sub or at the top level was
// reported by the parser (WB1022, WB1024); it is still checked.
func (c *checker) returnStmt(s *ast.ReturnStmt) {
	if s.Value == nil {
		return
	}
	res := c.proc.Result
	var want types.Type
	if res != nil {
		want = res.Type
	}
	t := c.exprWant(s.Value, want)
	if res == nil {
		return
	}
	res.Written = true
	if t != nil && res.Type != nil {
		c.coerce(s.Value, t, res.Type, ctxConvert)
	}
}

// labelRef resolves a GoTo or Restore label among the labels of procs, in
// order (WB2007 when none has it), and records the target and label symbol.
func (c *checker) labelRef(id *ast.Ident, procs ...*Proc) {
	for _, p := range procs {
		if l := p.Labels[fold(id.Name)]; l != nil {
			c.info.Labels[id] = l
			c.info.Uses[id] = c.labelSyms[l]
			return
		}
	}
	c.report("WB2007", id.S, "name", id.Name)
}
