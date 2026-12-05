package lower

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/types"
)

// TYPE values are lowered in Task B11, which replaces this file.

func (l *lowerer) declareStructs() {
	if len(l.prog.Types) > 0 {
		panic(internalf("TYPE declarations are lowered in Task B11"))
	}
}

func (fs *fnState) newStruct(st *types.StructType) *ir.Value {
	panic(internalf("TYPE %s is lowered in Task B11", st.Name))
}

func (fs *fnState) assignStruct(lv lval, src *ir.Value) {
	panic(internalf("TYPE assignment is lowered in Task B11"))
}

func (fs *fnState) fieldLval(e *ast.SelectorExpr) lval {
	panic(internalf("field access is lowered in Task B11"))
}

func (fs *fnState) copyInParams() {}
