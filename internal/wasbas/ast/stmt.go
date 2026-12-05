package ast

import "aurago/internal/wasbas/source"

// TypeRef is "As <Name>".
type TypeRef struct {
	Base
	Qual *Ident // module qualifier of "Mod.Type"; nil otherwise
	Name *Ident
}

// ImportStmt is "Import A" or "Import Engine.Physics"; Path holds the segments.
type ImportStmt struct {
	Base
	Path []*Ident
}

// Bound is one array dimension "Lower To Upper"; Lower nil means 0.
type Bound struct {
	Base
	Lower Expr
	Upper Expr
}

// DimStmt is Dim, Dim Shared or Static.
type DimStmt struct {
	Base
	Static bool
	Shared bool
	Public bool // "Public" modifier (module export)
	Vars   []*DimVar
}

// DimVar is one declared name.
//   - Scalar: Dims nil, Dynamic false, Rank 0.
//   - "a(10)" / "m(1 To 3, 4)": Dims set, Rank = len(Dims).
//   - "a()" / "m(,)": Dims nil, Dynamic true, Rank = commas+1.
//
// The parser copies a later "As T" to preceding vars that have neither As nor
// Init (FreeBASIC rule); the TypeRef pointer is shared. Type nil = infer from Init.
type DimVar struct {
	Base
	Name    *Ident
	Dims    []*Bound
	Dynamic bool
	Rank    int
	Type    *TypeRef
	Init    Expr
}

// ConstStmt is Const with one or more items.
type ConstStmt struct {
	Base
	Public bool
	Items  []*ConstItem
}

// ConstItem is "Name [As T] = Value".
type ConstItem struct {
	Base
	Name  *Ident
	Type  *TypeRef
	Value Expr
}

// ReDimStmt is ReDim [Preserve].
type ReDimStmt struct {
	Base
	Preserve bool
	Items    []*ReDimItem
}

// ReDimItem is "Name(bounds) [As T]".
type ReDimItem struct {
	Base
	Name *Ident
	Dims []*Bound
	Type *TypeRef
}

// EraseStmt is Erase a, b.
type EraseStmt struct {
	Base
	Names []*Ident
}

// OptionStmt is Option Explicit|Checked [On|Off]; Name is "explicit" or "checked".
type OptionStmt struct {
	Base
	Name string
	On   bool
}

// TypeDecl is Type ... End Type.
type TypeDecl struct {
	Base
	Public bool
	Name   *Ident
	Fields []*FieldDecl
}

// FieldDecl is one TYPE field, optionally a fixed array.
type FieldDecl struct {
	Base
	Name *Ident
	Dims []*Bound
	Type *TypeRef
}

// ProcDecl is a Sub or Function. Result is set for Functions only (nil gives
// WB2009 for the function name).
type ProcDecl struct {
	Base
	Public     bool
	Function   bool
	Name       *Ident
	Params     []*Param
	Result     *TypeRef
	Body       []Stmt
	HeaderSpan source.Span
	EndSpan    source.Span
}

// Param is one procedure parameter; Array marks "a()" / "m(,)" with Rank.
type Param struct {
	Base
	Mode     ParamMode
	Optional bool
	Name     *Ident
	Array    bool
	Rank     int
	Type     *TypeRef
	Default  Expr
}

// AssignStmt is [Let] Target Op Value.
type AssignStmt struct {
	Base
	Target Expr
	Op     AssignOp
	Value  Expr
}

// CallStmt is a statement call; nil Args entries are omitted ("Locate , 5").
// Explicit marks "Call Foo(...)".
type CallStmt struct {
	Base
	Qual     *Ident // module qualifier of "Mod.Sub"; nil otherwise
	Name     *Ident
	Args     []Expr
	Explicit bool
}

// PrintStmt is Print (alias "?").
type PrintStmt struct {
	Base
	Items []*PrintItem
}

// PrintItem is one Print item; Value is nil for an empty item between
// separators, Sep is ';', ',' or 0.
type PrintItem struct {
	Base
	Value Expr
	Sep   byte
}

// InputStmt is Input [prompt (;|,)] targets. PromptSep is 0 when Prompt is nil.
type InputStmt struct {
	Base
	Prompt    Expr
	PromptSep byte
	Targets   []Expr
}

// LineInputStmt is Line Input [prompt (;|,)] target.
type LineInputStmt struct {
	Base
	Prompt    Expr
	PromptSep byte
	Target    Expr
}

// IfStmt is a block or single-line If.
type IfStmt struct {
	Base
	Cond       Expr
	Then       []Stmt
	ElseIfs    []*ElseIfClause
	Else       []Stmt
	HasElse    bool
	SingleLine bool
}

// ElseIfClause is one ElseIf branch.
type ElseIfClause struct {
	Base
	Cond Expr
	Body []Stmt
}

// SelectStmt is Select Case.
type SelectStmt struct {
	Base
	Subject Expr
	Cases   []*CaseClause
}

// CaseClause is one Case (Else marks Case Else).
type CaseClause struct {
	Base
	Else  bool
	Items []*CaseItem
	Body  []Stmt
}

// CaseItem is one Case item; Op is BinEq..BinGe for CaseIs, Y the CaseRange upper bound.
type CaseItem struct {
	Base
	Kind CaseKind
	Op   BinaryOp
	X    Expr
	Y    Expr
}

// ForStmt is For Var = Start To End [Step Step] ... Next [NextVar]; Step nil = 1.
type ForStmt struct {
	Base
	Var              *Ident
	Start, End, Step Expr
	Body             []Stmt
	NextVar          *Ident
}

// DoStmt is any Do/Loop form.
type DoStmt struct {
	Base
	Test  DoTest
	Until bool
	Cond  Expr
	Body  []Stmt
}

// WhileStmt is While ... Wend.
type WhileStmt struct {
	Base
	Cond Expr
	Body []Stmt
}

// ExitStmt is Exit For/Do/While/Sub/Function/Select.
type ExitStmt struct {
	Base
	Kind BlockKind
}

// ContinueStmt is Continue For/Do/While.
type ContinueStmt struct {
	Base
	Kind BlockKind
}

// ReturnStmt is Return [Value].
type ReturnStmt struct {
	Base
	Value Expr
}

// GoToStmt is GoTo label; for numeric labels Label.Name is the digits.
type GoToStmt struct {
	Base
	Label *Ident
}

// LabelStmt is "Name:" or a line number.
type LabelStmt struct {
	Base
	Name   string
	Number bool
}

// EndStmt is End [Code].
type EndStmt struct {
	Base
	Code Expr
}

// StopStmt is Stop.
type StopStmt struct{ Base }

// DataStmt is Data items.
type DataStmt struct {
	Base
	Items []*DataItem
}

// DataItem is one Data item; Text is the decoded string or the number's source text including its sign.
type DataItem struct {
	Base
	String bool
	Text   string
}

// ReadStmt is Read targets.
type ReadStmt struct {
	Base
	Targets []Expr
}

// RestoreStmt is Restore [label]; Label nil = first DATA item.
type RestoreStmt struct {
	Base
	Label *Ident
}

// BadStmt marks a statement that failed to parse.
type BadStmt struct{ Base }

func (*ImportStmt) stmtNode() {}

func (*DimStmt) stmtNode() {}

func (*ConstStmt) stmtNode() {}

func (*ReDimStmt) stmtNode() {}

func (*EraseStmt) stmtNode() {}

func (*OptionStmt) stmtNode() {}

func (*TypeDecl) stmtNode() {}

func (*ProcDecl) stmtNode() {}

func (*AssignStmt) stmtNode() {}

func (*CallStmt) stmtNode() {}

func (*PrintStmt) stmtNode() {}

func (*InputStmt) stmtNode() {}

func (*LineInputStmt) stmtNode() {}

func (*IfStmt) stmtNode() {}

func (*SelectStmt) stmtNode() {}

func (*ForStmt) stmtNode() {}

func (*DoStmt) stmtNode() {}

func (*WhileStmt) stmtNode() {}

func (*ExitStmt) stmtNode() {}

func (*ContinueStmt) stmtNode() {}

func (*ReturnStmt) stmtNode() {}

func (*GoToStmt) stmtNode() {}

func (*LabelStmt) stmtNode() {}

func (*EndStmt) stmtNode() {}

func (*StopStmt) stmtNode() {}

func (*DataStmt) stmtNode() {}

func (*ReadStmt) stmtNode() {}

func (*RestoreStmt) stmtNode() {}

func (*BadStmt) stmtNode() {}
