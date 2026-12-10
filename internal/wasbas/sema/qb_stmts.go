package sema

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/types"
)

// QB statements (P4b-14, P4b-16, P4b-22, B.4). The checked forms are:
//   - GOSUB and RETURN;
//   - ON ... GOTO/GOSUB;
//   - ON ERROR, RESUME and ERROR;
//   - SWAP, MID$ = and WRITE;
//   - the PRINT USING format.
//
// The parser makes these nodes only in QB files. Their labels belong to the
// procedure being checked, as for GoTo. At module level that procedure is
// Main, whose labels are those of every module's top-level code.

func init() { stmtHandlers = append(stmtHandlers, (*checker).qbStmt) }

// qbStmt checks the QB statement kinds.
func (c *checker) qbStmt(s ast.Stmt) bool {
	switch s := s.(type) {
	case *ast.GoSubStmt:
		c.proc.GoSubs = true
		c.qbLabel(s.Label)
	case *ast.GoSubReturnStmt:
		c.qbLabel(s.Label) // without a GOSUB in the procedure GoSubs stays false (CR-B15)
	case *ast.OnGoToStmt:
		c.qbInt(s.Index)
		if s.GoSub {
			c.proc.GoSubs = true
		}
		for _, l := range s.Labels {
			c.qbLabel(l)
		}
	case *ast.OnErrorStmt:
		c.onError(s)
	case *ast.ResumeStmt:
		c.resume(s)
	case *ast.ErrorStmt:
		c.qbInt(s.Number)
	case *ast.SwapStmt:
		c.swap(s)
	case *ast.MidAssignStmt:
		c.midAssign(s)
	case *ast.WriteStmt:
		c.qbInt(s.File)
		for _, x := range s.Items {
			c.printItem(x)
		}
	default:
		return false
	}
	return true
}

// qbLabel resolves a label of the current procedure and records it in
// Info.Labels. A missing label is WB2007. A nil label (a plain RETURN) is
// nothing.
func (c *checker) qbLabel(id *ast.Ident) {
	if id != nil {
		c.labelRef(id, c.proc)
	}
}

// qbInt checks e and converts it to Integer (B.4: ON index, ERROR number,
// MID$ start and length). A number of another type converts implicitly;
// anything else is WB2101. A nil e is nothing.
func (c *checker) qbInt(e ast.Expr) {
	if e == nil {
		return
	}
	if t := c.expr(e); t != nil {
		c.coerce(e, t, types.TInteger, ctxConvert)
	}
}

// onError records ON ERROR (B.4):
//   - the procedure gets Proc.OnError;
//   - the program needs the exception runtime (Program.Catchable);
//   - GOTO label appends the label to Proc.ErrLabels once (handler index =
//     position + 1).
//
// GOTO 0 and RESUME NEXT have no label.
func (c *checker) onError(s *ast.OnErrorStmt) {
	c.proc.OnError = true
	c.noteCatchable()
	if s.Label == nil {
		return
	}
	c.labelRef(s.Label, c.proc)
	l := c.info.Labels[s.Label]
	if l == nil {
		return
	}
	for _, have := range c.proc.ErrLabels {
		if have == l {
			return
		}
	}
	c.proc.ErrLabels = append(c.proc.ErrLabels, l)
}

// resume checks RESUME, RESUME NEXT and RESUME label. The procedure needs an
// ON ERROR statement somewhere in its body, else WB2405 at the word RESUME.
func (c *checker) resume(s *ast.ResumeStmt) {
	c.proc.OnError = true
	c.qbLabel(s.Label)
	if c.hasOnError() {
		return
	}
	word := "Resume"
	if s.Next {
		word = "Resume Next"
	}
	c.report("WB2405", keywordSpan(s.S, len("Resume")), "stmt", word)
}

// hasOnError reports an ON ERROR statement in the procedure being checked. At
// module level it looks in the current module's top-level code.
func (c *checker) hasOnError() bool {
	body := c.proc.Body
	if c.proc == c.prog.Main && c.cur != nil {
		body = c.cur.body
	}
	found := false
	for _, s := range body {
		ast.Inspect(s, func(n ast.Node) bool {
			if _, ok := n.(*ast.OnErrorStmt); ok {
				found = true
			}
			return !found
		})
	}
	return found
}

// swap checks SWAP a, b (P4b-22). Both operands are targets, as in an
// assignment, and both are read. Their types must be identical, else WB2135.
// A fixed string reads as String, so it swaps with any String. Lowering pads
// the stores (CR-B7).
func (c *checker) swap(s *ast.SwapStmt) {
	if s.A == nil || s.B == nil {
		return
	}
	lt, lroot := c.target(s.A, "Swap")
	rt, rroot := c.target(s.B, "Swap")
	for _, root := range []*Symbol{lroot, rroot} {
		if root != nil {
			c.use(root)
		}
	}
	if lt != nil && rt != nil && !types.Identical(lt, rt) {
		c.report("WB2135", keywordSpan(s.S, len("Swap")), "left", lt.String(), "right", rt.String())
	}
}

// midAssign checks MID$(t, s[, n]) = v (P4b-22, section 6.4):
//   - t is a String variable, element or field, else WB2014;
//   - s and n convert to Integer;
//   - v must be a String (WB2104 otherwise).
//
// t is read and written.
func (c *checker) midAssign(s *ast.MidAssignStmt) {
	if s.Target == nil || s.Value == nil {
		return
	}
	t, root := c.target(s.Target, "Mid$")
	if root != nil {
		c.use(root)
	}
	if t != nil && t.Kind() != types.String {
		c.report("WB2014", s.Target.Span(), "what", "Mid$")
	}
	c.qbInt(s.Start)
	c.qbInt(s.Length)
	if vt := c.expr(s.Value); vt != nil {
		c.coerce(s.Value, vt, types.TString, ctxAssign)
	}
}

// printItem checks one WRITE value the way printStmt checks a Print item. A
// number, Boolean or string is accepted; any other type is WB2101 (to
// String).
func (c *checker) printItem(x ast.Expr) {
	if x == nil {
		return
	}
	if t := c.expr(x); t != nil && !concatable(t) {
		c.report("WB2101", x.Span(), "from", t.String(), "to", "String")
	}
}

// printUsing converts the PRINT # file number to Integer (P4c J2) and types
// the PRINT USING format as String (B.4). The items are checked by printStmt
// as for every Print.
func (c *checker) printUsing(s *ast.PrintStmt) {
	c.qbInt(s.File)
	if s.Using == nil {
		return
	}
	if t := c.expr(s.Using); t != nil {
		c.coerce(s.Using, t, types.TString, ctxConvert)
	}
}
