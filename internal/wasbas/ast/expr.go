package ast

import "aurago/internal/wasbas/source"

// Ident is a name as written, without its suffix. Suffix is 0 or the type
// suffix as written: '$', '%', '!' or '#', and in QB files also '&'. Modern
// files accept only '$' on builtins (P1); sema reports the others.
type Ident struct {
	Base
	Name           string
	Suffix         byte
	Constraint     *TypeRef // generic type parameter constraint
	ConstraintKind string   // Class or Structure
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

// IfExpr selects one of two expressions without evaluating the other.
type IfExpr struct {
	Base
	Cond, Then, Else Expr
}

func (*IfExpr) exprNode() {}

// CallExpr is f(args) or a(subscripts); sema decides. Fun is an *Ident, a
// *SelectorExpr, a *GenericExpr, a *CallExpr or a *MeExpr. Args entries may be
// nil (omitted) or *NamedArg.
type CallExpr struct {
	Base
	Fun  Expr
	Args []Expr
}

// SelectorExpr is X.Sel.
type SelectorExpr struct {
	Base
	Await bool // Synthetic Result selection must name a task or job.
	X     Expr
	Sel   *Ident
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

// NewExpr is "New T[(args)]". Args is nil without parentheses and empty for
// "()"; its entries may be *NamedArg.
type NewExpr struct {
	Base
	Type *TypeRef
	Args []Expr
}

// InitExpr initializes members of a newly created object in source order.
type InitExpr struct {
	Base
	New    *NewExpr
	Fields []*InitField
}

type InitField struct {
	Base
	Target *SelectorExpr
	Value  Expr
}

func (*InitExpr) exprNode() {}

// MeExpr is Me, the current object.
type MeExpr struct{ Base }

// MyBaseExpr is MyBase.
type MyBaseExpr struct{ Base } // only as the X of a SelectorExpr

// NothingLit is Nothing.
type NothingLit struct{ Base }

// IsExpr is "X Is Y", or "X IsNot Y" when Not is set; OpSpan covers the operator.
type IsExpr struct {
	Base
	X, Y   Expr
	Not    bool // IsNot
	OpSpan source.Span
}

// TypeOfExpr is "TypeOf X Is Type", or "TypeOf X IsNot Type" when Not is set.
type TypeOfExpr struct {
	Base
	X    Expr
	Type *TypeRef
	Not  bool
}

// CastExpr is DirectCast(X, Type), TryCast(X, Type) or CType(X, Type).
type CastExpr struct {
	Base
	Kind CastKind
	X    Expr
	Type *TypeRef
}

// LambdaExpr is a Sub or Function lambda (Part 0 section 4.9). A single-line
// Function has Expr, a single-line Sub one statement in Body, and a multi-line
// lambda (Multi) its body in Body and its End line in EndSpan.
type LambdaExpr struct {
	Base
	Async   bool // Body of an async procedure, with a private continuation.
	Sub     bool
	Params  []*Param
	Result  *TypeRef // multi-line Function only
	Expr    Expr     // single-line Function
	Body    []Stmt   // single-line Sub (one statement) or multi-line body
	Multi   bool
	EndSpan source.Span
}

// ArrayLit is "{a, b, ...}"; Elems is nil for "{}".
type ArrayLit struct {
	Base
	Elems []Expr
}

// GenericExpr is "X(Of A, B)": a generic procedure named with type arguments.
type GenericExpr struct {
	Base
	X    Expr // *Ident, or *SelectorExpr for Mod.Name(Of ...)
	Args []*TypeRef
}

// NamedArg is "Name:=Value". It appears only in argument lists (CallExpr.Args,
// NewExpr.Args, CallStmt.Args).
type NamedArg struct {
	Base
	Name  *Ident
	Value Expr
}

func (*NewExpr) exprNode() {}

func (*MeExpr) exprNode() {}

func (*MyBaseExpr) exprNode() {}

func (*NothingLit) exprNode() {}

func (*IsExpr) exprNode() {}

func (*TypeOfExpr) exprNode() {}

func (*CastExpr) exprNode() {}

func (*LambdaExpr) exprNode() {}

func (*ArrayLit) exprNode() {}

func (*GenericExpr) exprNode() {}

func (*NamedArg) exprNode() {}

// ThreadExpr is "Thread F(args)" as an expression. Call is a *CallExpr.
type ThreadExpr struct {
	Base
	Call Expr
}

func (*ThreadExpr) exprNode() {}
