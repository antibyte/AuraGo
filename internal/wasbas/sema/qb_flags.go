package sema

import "aurago/internal/wasbas/types"

// stmtLineFlags sets Program.StmtLines when the program reads the Line or
// File property of RuntimeError (Part 0 P4b section 6.5). Only then does
// lowering build the statement tables behind __ErrLine and __ErrFile
// (section 7.4). It runs once, at the end of check.
func (c *checker) stmtLineFlags() {
	for _, p := range c.info.Props {
		if p != nil && errLineMember(p.Member) {
			c.prog.StmtLines = true
			return
		}
	}
	for _, m := range c.info.Members {
		if m != nil && errLineMember(m.Member) {
			c.prog.StmtLines = true
			return
		}
	}
}

// errLineMember reports whether m is RuntimeError.Line or RuntimeError.File
// of the exceptions prelude.
func errLineMember(m *types.Member) bool {
	if m == nil {
		return false
	}
	ct, ok := m.Owner.(*types.ClassType)
	if !ok || ct.IRName() != "@exceptions.RuntimeError" {
		return false
	}
	name := fold(m.Name)
	return name == "line" || name == "file"
}
