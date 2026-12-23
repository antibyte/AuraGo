package sema

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/types"
)

// Exceptions (Part 0 sections 4.11 and 9, P4a-10 to P4a-14). A Try runs its
// body; the first Catch clause whose type and When filter match handles an
// exception; Finally runs on every way out. Every Catch clause is a scope of
// its own, so two clauses may both name their variable e. Throw needs an
// Exception value; a bare Throw rethrows inside a Catch. Err.Number and
// Err.Description are read-only. A user module with Try or Throw makes the
// program catchable.

func init() {
	exprHandlers = append([]func(*checker, ast.Expr) (types.Type, bool){(*checker).errExpr}, exprHandlers...)
	stmtHandlers = append(stmtHandlers, (*checker).excStmt)
	finishers = append(finishers, (*checker).tryJumps)
}

// excState is the exception part of the checker. catchProcs holds the
// procedure of every Catch body being checked, innermost last.
type excState struct {
	catchProcs []*Proc
}

// excStmt checks Try and Throw and rejects assignments to an Err member
// (WB2003).
func (c *checker) excStmt(s ast.Stmt) bool {
	switch s := s.(type) {
	case *ast.TryStmt:
		c.tryStmt(s)
	case *ast.ThrowStmt:
		c.throwStmt(s)
	case *ast.AssignStmt:
		sel, ok := s.Target.(*ast.SelectorExpr)
		if !ok || !c.isErr(sel) {
			return false
		}
		c.expr(s.Value)
		c.report("WB2003", s.Target.Span(), "name", "Err."+sel.Sel.Name)
	default:
		return false
	}
	return true
}

// tryStmt checks the body, every Catch clause and the Finally block, each in
// a scope of its own.
func (c *checker) tryStmt(s *ast.TryStmt) {
	c.noteCatchable()
	c.block(s.Body, s.S)
	exc := c.exceptionClass()
	for _, cl := range s.Catches {
		if cl != nil {
			c.catchClause(cl, exc)
		}
	}
	if s.HasFinally {
		c.finallyLeaves(s.Finally, map[ast.BlockKind]int{})
		c.block(s.Finally, s.FinallySpan)
	}
}

// catchClause checks one Catch clause. Its type must be Exception or derive
// from it (WB2401); without a type it is Exception. The variable is a new
// local of the clause, and When is a condition.
func (c *checker) catchClause(cl *ast.CatchClause, exc *types.ClassType) {
	c.openScope(cl.S)
	var t types.Type
	if exc != nil {
		t = exc
	}
	if cl.Type != nil {
		t = c.resolveType(cl.Type)
		if t != nil && exc != nil && !derivesException(t, exc) {
			c.report("WB2401", cl.Type.S, "name", t.String())
			t = nil
		}
	}
	if cl.Var != nil {
		c.declSuffix(cl.Var)
		c.declareVar(cl.Var, t, StorageLocal, false).Written = true
	}
	if cl.When != nil {
		c.cond(cl.When)
	}
	c.catchProcs = append(c.catchProcs, c.proc)
	c.stmts(cl.Body)
	c.catchProcs = c.catchProcs[:len(c.catchProcs)-1]
	c.closeScope()
}

// throwStmt checks Throw. A bare Throw must be inside a Catch of the current
// procedure (WB2402); a value must be Nothing or of a class derived from
// Exception (WB2401), and is converted to Exception.
func (c *checker) throwStmt(s *ast.ThrowStmt) {
	c.noteCatchable()
	if s.X == nil {
		if !c.inCatch() {
			c.report("WB2402", keywordSpan(s.S, len("Throw")))
		}
		return
	}
	t := c.expr(s.X)
	exc := c.exceptionClass()
	if t == nil || exc == nil {
		return
	}
	if t != types.TNothing && !derivesException(t, exc) {
		c.report("WB2401", s.X.Span(), "name", t.String())
		return
	}
	c.coerce(s.X, t, exc, ctxAssign)
}

// inCatch reports whether a Catch body of the current procedure is being
// checked; a lambda inside a Catch is a procedure of its own.
func (c *checker) inCatch() bool {
	for _, p := range c.catchProcs {
		if p == c.proc {
			return true
		}
	}
	return false
}

// Tasks must retain failures even in programs without a user-written Try.
func (c *checker) noteCatchable() {
	if !c.cur.isPrelude() || c.cur.Name == "tasks" {
		c.prog.Catchable = true
	}
}

// exceptionClass is the prelude class Exception, or nil when the exceptions
// module is not part of the program.
func (c *checker) exceptionClass() *types.ClassType {
	for _, m := range c.preludeMods {
		if m.Name != "exceptions" {
			continue
		}
		if sym := m.types[fold("Exception")]; sym != nil {
			if ct, ok := sym.Type.(*types.ClassType); ok {
				return ct
			}
		}
	}
	return nil
}

// derivesException reports whether t is exc or a class derived from it.
func derivesException(t types.Type, exc *types.ClassType) bool {
	ct, ok := t.(*types.ClassType)
	return ok && ct.DerivesFrom(exc)
}

// finallyLeaves reports WB2404 for every statement of a Finally block that
// leaves it: Return, and Exit or Continue whose target block is not inside
// the block (inner counts the enclosing blocks inside it, by kind).
func (c *checker) finallyLeaves(list []ast.Stmt, inner map[ast.BlockKind]int) {
	for _, s := range list {
		switch s := s.(type) {
		case *ast.ReturnStmt:
			c.report("WB2404", keywordSpan(s.S, len("Return")), "stmt", "Return")
		case *ast.ExitStmt:
			if inner[s.Kind] == 0 {
				c.report("WB2404", s.S, "stmt", "Exit "+s.Kind.Title())
			}
		case *ast.ContinueStmt:
			if inner[s.Kind] == 0 {
				c.report("WB2404", s.S, "stmt", "Continue "+s.Kind.Title())
			}
		}
		kind := innerKind(s)
		inner[kind]++
		for _, body := range bodies(s) {
			c.finallyLeaves(body, inner)
		}
		inner[kind]--
	}
}

// innerKind is the block kind an Exit or Continue inside s may target, or 0.
func innerKind(s ast.Stmt) ast.BlockKind {
	switch s.(type) {
	case *ast.ForStmt, *ast.ForEachStmt:
		return ast.BlockFor
	case *ast.DoStmt:
		return ast.BlockDo
	case *ast.WhileStmt:
		return ast.BlockWhile
	case *ast.SelectStmt:
		return ast.BlockSelect
	case *ast.TryStmt:
		return ast.BlockTry
	}
	return 0
}

// tryPart names one part of a Try statement: 0 is its body, i+1 its Catch
// clause i, -1 its Finally. The zero tryPart is code outside every Try.
type tryPart struct {
	try  *ast.TryStmt
	part int
}

// jumpSite is a GoTo and the Try part it stands in.
type jumpSite struct {
	g  *ast.GoToStmt
	at tryPart
}

// tryJumps reports WB2403 for every GoTo whose label stands in another Try
// part than the GoTo itself (into or out of a Try, Catch or Finally). It runs
// once all labels are resolved.
func (c *checker) tryJumps() {
	if !c.prog.Catchable {
		return
	}
	c.jumpRegions(c.prog.Main.Body)
	for _, p := range c.prog.Procs {
		c.jumpRegions(p.Body)
	}
}

func (c *checker) jumpRegions(body []ast.Stmt) {
	labels := map[*ast.LabelStmt]tryPart{}
	var gotos []jumpSite
	collectParts(body, tryPart{}, labels, &gotos)
	for _, j := range gotos {
		if l := c.info.Labels[j.g.Label]; l != nil && labels[l] != j.at {
			c.report("WB2403", j.g.S)
		}
	}
}

// collectParts records the Try part of every label and GoTo in list.
func collectParts(list []ast.Stmt, at tryPart, labels map[*ast.LabelStmt]tryPart, gotos *[]jumpSite) {
	for _, s := range list {
		switch s := s.(type) {
		case *ast.LabelStmt:
			labels[s] = at
		case *ast.GoToStmt:
			*gotos = append(*gotos, jumpSite{g: s, at: at})
		case *ast.TryStmt:
			collectParts(s.Body, tryPart{try: s}, labels, gotos)
			for i, cl := range s.Catches {
				if cl != nil {
					collectParts(cl.Body, tryPart{try: s, part: i + 1}, labels, gotos)
				}
			}
			collectParts(s.Finally, tryPart{try: s, part: -1}, labels, gotos)
			continue
		}
		for _, body := range bodies(s) {
			collectParts(body, at, labels, gotos)
		}
	}
}

// errExpr checks Err.Number (Integer) and Err.Description (String) and
// records them in Info.ErrUses (P4a-13); any other member is WB2122.
func (c *checker) errExpr(e ast.Expr) (types.Type, bool) {
	sel, ok := e.(*ast.SelectorExpr)
	if !ok || !c.isErr(sel) {
		return nil, false
	}
	switch fold(sel.Sel.Name) {
	case "number":
		c.info.ErrUses[sel] = true
		return types.TInteger, true
	case "description":
		c.info.ErrUses[sel] = false
		return types.TString, true
	}
	c.report("WB2122", sel.Sel.S, "type", "Err", "name", sel.Sel.Name)
	return nil, true
}

// isErr reports whether sel selects from the Err object: its left side is the
// name Err, and no visible value, module or type of that name hides it.
func (c *checker) isErr(sel *ast.SelectorExpr) bool {
	id, ok := sel.X.(*ast.Ident)
	if !ok || sel.Sel == nil || fold(id.Name) != "err" {
		return false
	}
	return !c.userValue(id.Name) && !c.moduleQualified(id) && c.typeNamed(id) == nil
}
