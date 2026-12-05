package ast

import "aurago/internal/wasbas/source"

// Ident is a name as written, without its suffix. Suffix is 0 or '$' (P1).
type Ident struct {
	Base
	Name   string
	Suffix byte
}

// IntLit is an integer literal. Value is the magnitude (decimal, &H, &O, &B;
// '_' removed); a minus sign is a UnaryExpr. Suffix is 0, '%', '&', '!' or '#'.
type IntLit struct {
	Base
	Value  uint64
	Suffix byte
	Text   string
}

// FloatLit is a float literal; Value is the correctly rounded float64 of Text
// ('D' exponent = 'E'). Suffix is 0, '!' or '#'.
type FloatLit struct {
	Base
	Value  float64
	Suffix byte
	Text   string
}

// StringLit is a string literal with "" escapes decoded.
type StringLit struct {
	Base
	Value string
}

// BoolLit is True or False.
type BoolLit struct {
	Base
	Value bool
}

// ParenExpr is (X).
type ParenExpr struct {
	Base
	X Expr
}

// UnaryExpr is -X, +X or Not X.
type UnaryExpr struct {
	Base
	Op UnaryOp
	X  Expr
}

// BinaryExpr is X Op Y; OpSpan covers the operator.
type BinaryExpr struct {
	Base
	Op     BinaryOp
	X, Y   Expr
	OpSpan source.Span
}

// CallExpr is f(args) or a(subscripts); sema decides. Fun is an *Ident or a
// *SelectorExpr. Args entries may be nil (omitted).
type CallExpr struct {
	Base
	Fun  Expr
	Args []Expr
}

// SelectorExpr is X.Sel.
type SelectorExpr struct {
	Base
	X   Expr
	Sel *Ident
}

// BadExpr marks an expression that failed to parse.
type BadExpr struct{ Base }

func (*Ident) exprNode() {}

func (*IntLit) exprNode() {}

func (*FloatLit) exprNode() {}

func (*StringLit) exprNode() {}

func (*BoolLit) exprNode() {}

func (*ParenExpr) exprNode() {}

func (*UnaryExpr) exprNode() {}

func (*BinaryExpr) exprNode() {}

func (*CallExpr) exprNode() {}

func (*SelectorExpr) exprNode() {}

func (*BadExpr) exprNode() {}
