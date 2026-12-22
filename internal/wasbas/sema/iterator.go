package sema

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/types"
)

// The callback runs synchronously. Its Boolean result is also the demand
// signal, so Exit For stops the producer before it can compute another item.
func (c *checker) iteratorLoop(s *ast.ForEachStmt, producer *types.Signature) *ForEachInfo {
	sig := producer.Params[0].Type.(*types.Signature)
	elem := sig.Params[0].Type
	if s.Var == nil {
		return nil
	}
	param := &ast.Param{Base: s.Var.Base, Name: s.Var, Type: s.Type}
	if s.NextVar != nil && fold(s.NextVar.Name) != fold(s.Var.Name) {
		c.report("WB2001", s.NextVar.S, "name", s.NextVar.Name)
	}
	rewriteVisitorExits(s.Body)
	body := append([]ast.Stmt{}, s.Body...)
	body = append(body, visitorReturn(s.Base, true))
	visitor := &ast.LambdaExpr{Base: s.Base, Multi: true, Params: []*ast.Param{param}, Body: body}
	got := c.lambda(visitor, sig)
	if got != nil && !types.Identical(got, sig) {
		c.mismatch(s.Var.S, got, sig, ctxConvert)
	}
	fi := &ForEachInfo{Visitor: visitor, Elem: elem, Var: c.info.Defs[s.Var]}
	c.info.ForEach[s] = fi
	return fi
}

func visitorReturn(at ast.Base, more bool) ast.Stmt {
	return &ast.ReturnStmt{Base: at, Value: &ast.BoolLit{Base: at, Value: more}}
}

func rewriteVisitorExits(list []ast.Stmt) {
	for i, s := range list {
		switch node := s.(type) {
		case *ast.ForStmt, *ast.ForEachStmt, *ast.ProcDecl:
			continue
		case *ast.ExitStmt:
			if node.Kind == ast.BlockFor {
				list[i] = visitorReturn(node.Base, false)
			}
		case *ast.ContinueStmt:
			if node.Kind == ast.BlockFor {
				list[i] = visitorReturn(node.Base, true)
			}
		default:
			for _, sub := range bodies(s) {
				rewriteVisitorExits(sub)
			}
		}
	}
}
