package lower

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/types"
)

func (fs *fnState) objectInitializer(e *ast.InitExpr) (*ir.Value, types.Type) {
	obj, t := fs.exprT(e.New)
	for _, field := range e.Fields {
		target := field.Target
		if pr := fs.l.info.Props[target]; pr != nil {
			v, _ := fs.exprT(field.Value)
			me, fn := fs.callee(pr.Set, obj, t)
			fs.finishCall(pr.Set, fn, me, []*ir.Value{v}, nil)
			continue
		}
		var lv lval
		if f := fs.l.info.Fields[target]; f != nil {
			lv = fs.ownerField(obj, t, f)
		} else if m := fs.l.info.Members[target]; m != nil {
			lv = fs.ownerField(obj, m.Member.Owner, m.Field)
		}
		fs.storeInit(lv, field.Value)
	}
	return obj, t
}
