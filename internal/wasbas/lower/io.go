package lower

import "aurago/internal/wasbas/ast"

// Input and DATA are lowered in Task B11, which replaces this file.

func (fs *fnState) input(s *ast.InputStmt) { fs.todo(s) }

func (fs *fnState) lineInput(s *ast.LineInputStmt) { fs.todo(s) }

func (fs *fnState) readStmt(s *ast.ReadStmt) { fs.todo(s) }

func (fs *fnState) restoreStmt(s *ast.RestoreStmt) { fs.todo(s) }

func (fs *fnState) initData() {}
