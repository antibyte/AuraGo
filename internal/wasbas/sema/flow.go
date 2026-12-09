package sema

import "aurago/internal/wasbas/ast"

func init() { finishers = append(finishers, (*checker).flowWarnings) }

// flowWarnings reports unreachable statements (WB3002), functions that never
// set their result (WB3003) and variables that are never used (WB3001).
func (c *checker) flowWarnings() {
	c.unreachable(c.prog.Main.Body)
	for _, p := range c.prog.Procs {
		c.unreachable(p.Body)
		r := p.Result
		if r != nil && r.Type != nil && !r.Written && !endsWithJump(p.Body) {
			c.report("WB3003", p.Decl.Name.S, "name", p.Name)
		}
	}
	for _, sym := range c.prog.Symbols {
		if sym.Kind == SymVar && sym.Decl.IsValid() && !sym.Used && !sym.Written && !exported(sym) {
			c.report("WB3001", sym.Decl, "name", sym.Name)
		}
	}
}

// exported reports a Public declaration of an imported module: other modules
// may use it, so an unused one is no mistake.
func exported(sym *Symbol) bool {
	return sym.Public && sym.Module != nil && !sym.Module.Entry
}

// unreachable walks one statement list. After GoTo, Exit, Continue, Return,
// End or Throw the following statements are unreachable until the next label;
// each such run warns once, at its first executable statement. Nested lists
// (the parts of a Try included) are walked on their own.
func (c *checker) unreachable(list []ast.Stmt) {
	reachable, warned := true, false
	for _, s := range list {
		if s == nil {
			continue
		}
		if _, isLabel := s.(*ast.LabelStmt); isLabel {
			reachable, warned = true, false
			continue
		}
		if !reachable && !warned && executable(s) {
			c.report("WB3002", s.Span())
			warned = true
		}
		for _, body := range bodies(s) {
			c.unreachable(body)
		}
		if jumps(s) {
			reachable = false
		}
	}
}

// executable reports statements that run code; procedure, TYPE, class,
// interface, enum, Const and Static declarations, Option and DATA do not.
func executable(s ast.Stmt) bool {
	switch s := s.(type) {
	case *ast.ProcDecl, *ast.TypeDecl, *ast.ClassDecl, *ast.InterfaceDecl, *ast.EnumDecl, *ast.ConstStmt,
		*ast.OptionStmt, *ast.DataStmt, *ast.BadStmt:
		return false
	case *ast.DimStmt:
		return !s.Static
	}
	return true
}

// jumps reports statements after which the next statement does not run.
func jumps(s ast.Stmt) bool {
	switch s.(type) {
	case *ast.GoToStmt, *ast.ExitStmt, *ast.ContinueStmt, *ast.ReturnStmt, *ast.EndStmt, *ast.ThrowStmt:
		return true
	}
	return false
}

// bodies returns the nested statement lists of s.
func bodies(s ast.Stmt) [][]ast.Stmt {
	switch s := s.(type) {
	case *ast.IfStmt:
		out := [][]ast.Stmt{s.Then}
		for _, cl := range s.ElseIfs {
			if cl != nil {
				out = append(out, cl.Body)
			}
		}
		return append(out, s.Else)
	case *ast.SelectStmt:
		var out [][]ast.Stmt
		for _, cl := range s.Cases {
			if cl != nil {
				out = append(out, cl.Body)
			}
		}
		return out
	case *ast.ForStmt:
		return [][]ast.Stmt{s.Body}
	case *ast.DoStmt:
		return [][]ast.Stmt{s.Body}
	case *ast.WhileStmt:
		return [][]ast.Stmt{s.Body}
	case *ast.ForEachStmt:
		return [][]ast.Stmt{s.Body}
	case *ast.TryStmt:
		out := [][]ast.Stmt{s.Body}
		for _, cl := range s.Catches {
			if cl != nil {
				out = append(out, cl.Body)
			}
		}
		return append(out, s.Finally)
	}
	return nil
}

// endsWithJump reports a body whose last statement is End, GoTo or Throw, so
// that falling off the end without a result cannot happen there.
func endsWithJump(body []ast.Stmt) bool {
	for i := len(body) - 1; i >= 0; i-- {
		if body[i] == nil {
			continue
		}
		switch body[i].(type) {
		case *ast.EndStmt, *ast.GoToStmt, *ast.ThrowStmt:
			return true
		}
		return false
	}
	return false
}
