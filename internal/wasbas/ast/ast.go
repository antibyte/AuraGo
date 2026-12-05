// Package ast defines the WasBas syntax tree (Part 0 section 4.3).
package ast

import (
	"strconv"

	"aurago/internal/wasbas/source"
)

// Node is any syntax tree node.
type Node interface{ Span() source.Span }

// Expr is an expression node.
type Expr interface {
	Node
	exprNode()
}

// Stmt is a statement node.
type Stmt interface {
	Node
	stmtNode()
}

// Base is embedded in every node.
type Base struct{ S source.Span }

// Span returns the node's source range.
func (b *Base) Span() source.Span { return b.S }

// File is one parsed file. Body holds the top level in source order, including
// *ProcDecl and *TypeDecl.
type File struct {
	Base
	Source *source.File
	Body   []Stmt
}

// UnaryOp is a unary operator.
type UnaryOp uint8

const (
	UnaryNeg UnaryOp = iota + 1
	UnaryPlus
	UnaryNot
)

// BinaryOp is a binary operator. Precedence, high to low (all left-associative):
// ^ ; unary - + ; * / ; \ ; Mod ; + - ; & ; = <> < <= > >= ; Not (unary) ;
// And AndAlso ; Or OrElse ; Xor ; Eqv ; Imp.
type BinaryOp uint8

const (
	BinAdd BinaryOp = iota + 1
	BinSub
	BinMul
	BinDiv
	BinIntDiv
	BinMod
	BinPow
	BinConcat
	BinEq
	BinNe
	BinLt
	BinLe
	BinGt
	BinGe
	BinAnd
	BinOr
	BinXor
	BinEqv
	BinImp
	BinAndAlso
	BinOrElse
)

// ParamMode is the declared passing mode; ModeDefault means ByVal in P1.
type ParamMode uint8

const (
	ModeDefault ParamMode = iota
	ModeByVal
	ModeByRef
)

// AssignOp is "=" or a compound assignment operator.
type AssignOp uint8

const (
	Assign AssignOp = iota + 1
	AssignAdd
	AssignSub
	AssignMul
	AssignDiv
	AssignIntDiv
	AssignPow
	AssignConcat
)

// CaseKind distinguishes "Case 1", "Case 1 To 5" and "Case Is > 3".
type CaseKind uint8

const (
	CaseValue CaseKind = iota + 1
	CaseRange
	CaseIs
)

// DoTest says where a Do loop tests its condition.
type DoTest uint8

const (
	DoNone DoTest = iota
	DoPre
	DoPost
)

// BlockKind names the block an Exit or Continue refers to.
type BlockKind uint8

const (
	BlockFor BlockKind = iota + 1
	BlockDo
	BlockWhile
	BlockSub
	BlockFunction
	BlockSelect
)

var (
	unaryNames    = []string{"", "neg", "plus", "not"}
	unarySymbols  = []string{"", "-", "+", "Not"}
	binaryNames   = []string{"", "add", "sub", "mul", "div", "intdiv", "mod", "pow", "concat", "eq", "ne", "lt", "le", "gt", "ge", "and", "or", "xor", "eqv", "imp", "andalso", "orelse"}
	binarySymbols = []string{"", "+", "-", "*", "/", "\x5c", "Mod", "^", "&", "=", "<>", "<", "<=", ">", ">=", "And", "Or", "Xor", "Eqv", "Imp", "AndAlso", "OrElse"}
	modeNames     = []string{"default", "byval", "byref"}
	assignNames   = []string{"", "assign", "add", "sub", "mul", "div", "intdiv", "pow", "concat"}
	assignBinary  = []BinaryOp{0, 0, BinAdd, BinSub, BinMul, BinDiv, BinIntDiv, BinPow, BinConcat}
	caseNames     = []string{"", "value", "range", "is"}
	doNames       = []string{"none", "pre", "post"}
	blockNames    = []string{"", "for", "do", "while", "sub", "function", "select"}
	blockTitles   = []string{"", "For", "Do", "While", "Sub", "Function", "Select"}
)

func enumName(names []string, i int) string {
	if i >= 0 && i < len(names) && names[i] != "" {
		return names[i]
	}
	return "invalid(" + strconv.Itoa(i) + ")"
}

// String returns "neg", "plus" or "not".
func (op UnaryOp) String() string { return enumName(unaryNames, int(op)) }

// Symbol returns the source spelling ("-", "+", "Not").
func (op UnaryOp) Symbol() string { return enumName(unarySymbols, int(op)) }

// String returns the lower-case name ("add", "intdiv", "andalso", ...).
func (op BinaryOp) String() string { return enumName(binaryNames, int(op)) }

// Symbol returns the source spelling ("+", "\", "Mod", "AndAlso", ...).
func (op BinaryOp) Symbol() string { return enumName(binarySymbols, int(op)) }

// String returns "default", "byval" or "byref".
func (m ParamMode) String() string { return enumName(modeNames, int(m)) }

// String returns "assign", "add", "sub", "mul", "div", "intdiv", "pow" or "concat".
func (op AssignOp) String() string { return enumName(assignNames, int(op)) }

// Binary returns the operator of a compound assignment, or 0 for plain "=".
func (op AssignOp) Binary() BinaryOp {
	if int(op) < len(assignBinary) {
		return assignBinary[op]
	}
	return 0
}

// String returns "value", "range" or "is".
func (k CaseKind) String() string { return enumName(caseNames, int(k)) }

// String returns "none", "pre" or "post".
func (d DoTest) String() string { return enumName(doNames, int(d)) }

// String returns the lower-case block name ("for", "function", ...).
func (k BlockKind) String() string { return enumName(blockNames, int(k)) }

// Title returns the keyword spelling used in messages ("For", "Function", ...).
func (k BlockKind) Title() string { return enumName(blockTitles, int(k)) }
