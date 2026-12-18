package sema

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/types"
)

// Thread starts (threads design section 2.1). "Thread F(args)" is checked as
// the plain call F(args); the call must be a module-level Function or Sub
// without ByRef parameters (WB2601). The start has the type Thread(Of R) of
// the threads prelude, with R the result of F, or Boolean for a Sub. QB files
// reject the form with WB4103.

// threadState is the thread part of the checker: voidCall is the call of the
// thread start being checked, which may be a Sub although it stands in an
// expression position.
type threadState struct {
	voidCall ast.Node
}

func init() {
	exprHandlers = append([]func(*checker, ast.Expr) (types.Type, bool){(*checker).threadExpr}, exprHandlers...)
	stmtHandlers = append([]func(*checker, ast.Stmt) bool{(*checker).threadStmt}, stmtHandlers...)
}

// threadExpr checks "Thread F(args)" in an expression.
func (c *checker) threadExpr(e ast.Expr) (types.Type, bool) {
	te, ok := e.(*ast.ThreadExpr)
	if !ok {
		return nil, false
	}
	return c.threadStart(te, te.Call), true
}

// threadStmt checks "Thread F(args)" as a statement; the handle is dropped.
func (c *checker) threadStmt(s ast.Stmt) bool {
	ts, ok := s.(*ast.ThreadStmt)
	if !ok {
		return false
	}
	c.threadStart(ts, ts.Call)
	return true
}

// threadStart checks the start node (a ThreadExpr or ThreadStmt) with the call
// expression call. It records Info.Threads and Program.Threads and returns the
// Thread(Of R) instance type, or nil after an error. A failure of the call
// itself is reported by the call checker; WB2601 follows only for a call that
// checked but is not a module-level procedure.
func (c *checker) threadStart(node ast.Node, call ast.Expr) types.Type {
	if c.qbAt(node.Span()) {
		c.report("WB4103", node.Span(), "feature", "Thread")
		return nil
	}
	ce, ok := call.(*ast.CallExpr)
	if !ok {
		return nil
	}
	c.voidCall, c.stmtCall = ce, true
	t := c.expr(ce)
	c.voidCall, c.stmtCall = nil, false
	if t == nil {
		return nil
	}
	rec := c.info.Calls[ce]
	if rec == nil || !threadTarget(rec) {
		c.report("WB2601", node.Span())
		return nil
	}
	r := rec.Result
	if r == nil || r.Kind() == types.Void {
		r = types.TBoolean
	}
	tmpl := c.threadTemplate()
	if tmpl == nil {
		c.internal(node.Span(), "the threads prelude is missing")
		return nil
	}
	in := c.instantiate(tmpl, []types.Type{r}, node.Span())
	if in == nil || in.class == nil {
		return nil
	}
	c.info.Threads[node] = &ThreadStart{Call: rec, Type: in.class.Type}
	c.prog.Threads = true
	return in.class.Type
}

// threadTarget reports whether rec is a call of a module-level procedure
// without ByRef parameters.
func threadTarget(rec *Call) bool {
	if rec.Kind != CallUser || rec.Proc == nil || rec.Proc.Role != RoleModule || rec.Proc.Sig == nil {
		return false
	}
	for _, p := range rec.Proc.Sig.Params {
		if p.ByRef {
			return false
		}
	}
	return true
}

// threadTemplate is the generic class Thread(Of R) of the threads prelude.
func (c *checker) threadTemplate() *template {
	for _, m := range c.preludeMods {
		if m.Name == "threads" {
			return c.templates[m]["thread"]
		}
	}
	return nil
}
