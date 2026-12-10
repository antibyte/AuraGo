package sema

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/types"
)

// The QB file statements of P4c Part J (J.12): OPEN, CLOSE and KILL here. The
// file numbers of PRINT #, INPUT #, LINE INPUT # and WRITE # are checked with
// their statements. A file number converts to Integer like an ON index
// (qbInt); a file name must be a String (WB2101 otherwise).

func init() { stmtHandlers = append(stmtHandlers, (*checker).qbFileStmt) }

// qbFileStmt checks OPEN, CLOSE and KILL.
func (c *checker) qbFileStmt(s ast.Stmt) bool {
	switch s := s.(type) {
	case *ast.OpenStmt:
		c.qbFileName(s.Name)
		c.qbInt(s.Number)
	case *ast.CloseStmt:
		for _, n := range s.Numbers {
			c.qbInt(n)
		}
	case *ast.KillStmt:
		c.qbFileName(s.Name)
	default:
		return false
	}
	return true
}

// qbFileName checks a file name and records its conversion to String.
func (c *checker) qbFileName(e ast.Expr) {
	if t := c.expr(e); t != nil {
		c.coerce(e, t, types.TString, ctxConvert)
	}
}
