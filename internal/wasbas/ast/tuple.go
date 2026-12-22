package ast

// TupleExpr is an ordered value, with Item1 through ItemN.
type TupleExpr struct {
	Base
	Items []Expr
}

func (*TupleExpr) exprNode() {}
