package lower

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/sema"
	"aurago/internal/wasbas/types"
)

// Arrays are lowered in Task B11, which replaces this file.

func (fs *fnState) dimArray(sym *sema.Symbol, v *ast.DimVar) { fs.todo(v) }

func (fs *fnState) redim(s *ast.ReDimStmt) { fs.todo(s) }

func (fs *fnState) erase(s *ast.EraseStmt) { fs.todo(s) }

func (fs *fnState) elemLval(e *ast.CallExpr) lval {
	panic(internalf("array element access is lowered in Task B11"))
}

func (fs *fnState) bound(name string, args []*ir.Value, ts []types.Type) *ir.Value {
	panic(internalf("%s is lowered in Task B11", name))
}

func (fs *fnState) emptyArray(t *types.ArrayType) *ir.Value {
	panic(internalf("arrays are lowered in Task B11"))
}
