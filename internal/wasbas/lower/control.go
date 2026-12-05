package lower

import "aurago/internal/wasbas/ast"

// flowState holds per-function control-flow state. Task B10 replaces this file.
type flowState struct{}

func (fs *fnState) ifStmt(s *ast.IfStmt) { fs.todo(s) }

func (fs *fnState) selectStmt(s *ast.SelectStmt) { fs.todo(s) }

func (fs *fnState) forStmt(s *ast.ForStmt) { fs.todo(s) }

func (fs *fnState) doStmt(s *ast.DoStmt) { fs.todo(s) }

func (fs *fnState) whileStmt(s *ast.WhileStmt) { fs.todo(s) }

func (fs *fnState) exitStmt(s *ast.ExitStmt) { fs.todo(s) }

func (fs *fnState) continueStmt(s *ast.ContinueStmt) { fs.todo(s) }

func (fs *fnState) gotoStmt(s *ast.GoToStmt) { fs.todo(s) }

func (fs *fnState) label(s *ast.LabelStmt) { fs.todo(s) }

func (fs *fnState) returnStmt(s *ast.ReturnStmt) { fs.todo(s) }

func (fs *fnState) finishLabels() {}
