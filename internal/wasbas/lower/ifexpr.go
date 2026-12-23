package lower

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/ir"
)

// ifExpr evaluates only the selected branch.
func (fs *fnState) ifExpr(e *ast.IfExpr) *ir.Value {
	tmp := &tempVar{t: fs.l.info.Types[e]}
	cond := fs.cond(e.Cond)
	yes, no, done := fs.f.NewBlock(), fs.f.NewBlock(), fs.f.NewBlock()
	fs.cur().SetIf(cond, ir.Edge{To: yes}, ir.Edge{To: no})
	fs.seal(yes)
	fs.b = yes
	v, _ := fs.exprT(e.Then)
	fs.writeVar(tmp, v)
	fs.jump(done)
	fs.seal(no)
	fs.b = no
	v, _ = fs.exprT(e.Else)
	fs.writeVar(tmp, v)
	fs.jump(done)
	fs.seal(done)
	fs.b = done
	return fs.readVar(tmp)
}
