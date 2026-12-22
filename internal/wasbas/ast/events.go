package ast

// AddressExpr binds a procedure or instance method to a function value.
type AddressExpr struct {
	Base
	Target Expr // Ident or SelectorExpr
}

func (*AddressExpr) exprNode() {}

// EventStmt registers or removes a handler. RaiseEvent has no handler.
type EventStmt struct {
	Base
	Target  Expr
	Handler Expr
	Remove  bool
	Args    []Expr
}

func (*EventStmt) stmtNode() {}
