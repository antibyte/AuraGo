package ast

import "reflect"

// Inspect visits n and its children depth-first in source order; f returning
// false skips the children. Nil nodes (also typed nil pointers) are not visited.
func Inspect(n Node, f func(Node) bool) {
	if isNil(n) || !f(n) {
		return
	}
	switch n := n.(type) {
	case *File:
		each(n.Body, f)
	case *ParenExpr:
		Inspect(n.X, f)
	case *UnaryExpr:
		Inspect(n.X, f)
	case *BinaryExpr:
		Inspect(n.X, f)
		Inspect(n.Y, f)
	case *CallExpr:
		Inspect(n.Fun, f)
		each(n.Args, f)
	case *SelectorExpr:
		Inspect(n.X, f)
		Inspect(n.Sel, f)
	case *TypeRef:
		Inspect(n.Qual, f)
		Inspect(n.Name, f)
	case *ImportStmt:
		each(n.Path, f)
	case *Bound:
		Inspect(n.Lower, f)
		Inspect(n.Upper, f)
	case *DimStmt:
		each(n.Vars, f)
	case *DimVar:
		Inspect(n.Name, f)
		each(n.Dims, f)
		Inspect(n.Type, f)
		Inspect(n.Init, f)
	case *ConstStmt:
		each(n.Items, f)
	case *ConstItem:
		Inspect(n.Name, f)
		Inspect(n.Type, f)
		Inspect(n.Value, f)
	case *ReDimStmt:
		each(n.Items, f)
	case *ReDimItem:
		Inspect(n.Name, f)
		each(n.Dims, f)
		Inspect(n.Type, f)
	case *EraseStmt:
		each(n.Names, f)
	case *TypeDecl:
		Inspect(n.Name, f)
		each(n.Fields, f)
	case *FieldDecl:
		Inspect(n.Name, f)
		each(n.Dims, f)
		Inspect(n.Type, f)
	case *ProcDecl:
		Inspect(n.Name, f)
		each(n.Params, f)
		Inspect(n.Result, f)
		each(n.Body, f)
	case *Param:
		Inspect(n.Name, f)
		Inspect(n.Type, f)
		Inspect(n.Default, f)
	default:
		inspectStmt(n, f)
	}
}

func inspectStmt(n Node, f func(Node) bool) {
	switch n := n.(type) {
	case *AssignStmt:
		Inspect(n.Target, f)
		Inspect(n.Value, f)
	case *CallStmt:
		Inspect(n.Qual, f)
		Inspect(n.Name, f)
		each(n.Args, f)
	case *PrintStmt:
		each(n.Items, f)
	case *PrintItem:
		Inspect(n.Value, f)
	case *InputStmt:
		Inspect(n.Prompt, f)
		each(n.Targets, f)
	case *LineInputStmt:
		Inspect(n.Prompt, f)
		Inspect(n.Target, f)
	case *IfStmt:
		Inspect(n.Cond, f)
		each(n.Then, f)
		each(n.ElseIfs, f)
		each(n.Else, f)
	case *ElseIfClause:
		Inspect(n.Cond, f)
		each(n.Body, f)
	case *SelectStmt:
		Inspect(n.Subject, f)
		each(n.Cases, f)
	case *CaseClause:
		each(n.Items, f)
		each(n.Body, f)
	case *CaseItem:
		Inspect(n.X, f)
		Inspect(n.Y, f)
	case *ForStmt:
		Inspect(n.Var, f)
		Inspect(n.Start, f)
		Inspect(n.End, f)
		Inspect(n.Step, f)
		each(n.Body, f)
		Inspect(n.NextVar, f)
	case *DoStmt:
		if n.Test == DoPost {
			each(n.Body, f)
			Inspect(n.Cond, f)
		} else {
			Inspect(n.Cond, f)
			each(n.Body, f)
		}
	case *WhileStmt:
		Inspect(n.Cond, f)
		each(n.Body, f)
	case *ReturnStmt:
		Inspect(n.Value, f)
	case *GoToStmt:
		Inspect(n.Label, f)
	case *EndStmt:
		Inspect(n.Code, f)
	case *DataStmt:
		each(n.Items, f)
	case *ReadStmt:
		each(n.Targets, f)
	case *RestoreStmt:
		Inspect(n.Label, f)
	}
}

func isNil(n Node) bool {
	if n == nil {
		return true
	}
	v := reflect.ValueOf(n)
	return v.Kind() == reflect.Pointer && v.IsNil()
}

func each[T Node](list []T, f func(Node) bool) {
	for _, x := range list {
		Inspect(x, f)
	}
}
