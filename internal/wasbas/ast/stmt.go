package ast

import "aurago/internal/wasbas/source"

// TypeRef is a type after As or New: "Name", "Mod.Name", "Name(Of A, B)", a
// function type (Func set, Name nil), and with Rank an array type "T()".
type TypeRef struct {
	Base
	Tuple    []*TypeRef
	Nullable bool
	Event    bool         // a compiler-managed list of typed Sub callbacks
	Qual     *Ident       // module of Mod.Name
	Name     *Ident       // nil for a function type
	Args     []*TypeRef   // (Of A, B)
	Rank     int          // trailing "()" = 1, "(,)" = 2 ...; 0 = not an array type
	Func     *FuncTypeRef // Function(...) As R / Sub(...)
	Fixed    Expr         // QB "STRING * n": the length n (Name is String); nil otherwise
}

// FuncTypeRef is "Function(T1, ...) As R" or "Sub(T1, ...)".
type FuncTypeRef struct {
	Iterator bool // a lazy producer accepting a typed visitor
	Base
	Sub    bool
	Params []*TypeRef
	Result *TypeRef // nil for Sub
}

// ImportStmt is "Import A" or "Import Engine.Physics"; Path holds the segments.
type NamespaceDecl struct {
	Base
	Name *Ident
	Body []Stmt
}

func (*NamespaceDecl) stmtNode() {}

type ImportStmt struct {
	Base
	Alias *Ident
	Path  []*Ident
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
// In modern files the parser copies a later "As T" to preceding vars that have
// neither As nor Init (FreeBASIC rule); the TypeRef pointer is shared. QB files
// do not copy (P4b CR-A4). Type nil = infer from Init, or in QB files from the
// suffix or the DEF table.
type DimVar struct {
	Base
	Name    *Ident
	Dims    []*Bound
	Dynamic bool
	Rank    int
	Type    *TypeRef
	Init    Expr
	Alias   bool // internal With receiver binding: retain the original value storage
}

// ConstStmt is Const with one or more items.
type ConstStmt struct {
	Base
	Public bool
	Items  []*ConstItem
	Mods   Mods // class and TYPE member constants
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
	Name Expr
	Dims []*Bound
	Type *TypeRef
}

// EraseStmt is Erase a, b.
type EraseStmt struct {
	Base
	Names []Expr
}

// OptionStmt is Option Explicit|Checked [On|Off]; Name is "explicit" or
// "checked". QB OPTION BASE n has Name "Base" and On = (n == 1).
type OptionStmt struct {
	Base
	Name string
	On   bool
}

// TypeDecl is Type ... End Type: the fields in Fields; methods, constructors,
// operators, properties and constants in Members (P4a-7).
type TypeDecl struct {
	Base
	Delegate *FuncTypeRef // a named structural signature, without fields or members
	Public   bool
	Name     *Ident
	Fields   []*FieldDecl
	Members  []Stmt // *ProcDecl, *PropertyDecl, *ConstStmt
}

// FieldDecl is one TYPE or Class field, optionally a fixed array. Init is
// "= x", or the *NewExpr of "As New T(args)" (Type is nil then).
type FieldDecl struct {
	Base
	DynamicRank int // rank on the name in a dynamic array field
	Mods        Mods
	Name        *Ident
	Dims        []*Bound
	Type        *TypeRef
	Init        Expr
}

// ProcDecl is a Sub or Function. Result is set for Functions only (nil gives
// WB2009 for the function name). Members of a Class, Interface or TYPE carry
// Mods (module-level procedures use Public); a constructor is named "New"; an
// Operator declaration has Function set and Operator equal to Name.Name.
type ProcDecl struct {
	Base
	Public     bool
	Function   bool
	AsyncSub   bool // Calls return a Task. AddressOf retains the Sub signature.
	Name       *Ident
	Params     []*Param
	Result     *TypeRef
	Body       []Stmt
	HeaderSpan source.Span
	EndSpan    source.Span
	Mods       Mods
	TypeParams []*Ident
	Operator   string // canonical spelling ("+", "Mod", "Not", ...); Name holds the same text
	Abstract   bool   // no body: interface member or MustOverride
	Static     bool   // QB: SUB or FUNCTION ... STATIC
	DefFn      bool   // QB: a single-line DEF FN; Body is one ReturnStmt
	Tool       bool   // "Tool Sub" or "Tool Function": an AI tool
	ToolSpan   source.Span
	Triggers   []Expr // "When" trigger words of a Tool, at least one when WhenSpan is set
	WhenSpan   source.Span
}

// Param is one procedure or lambda parameter; Array marks "a()" / "m(,)" with
// Rank, ParamArray marks "ParamArray xs() As T".
type Param struct {
	Base
	Mode       ParamMode
	Optional   bool
	Name       *Ident
	Array      bool
	Rank       int
	Type       *TypeRef
	Default    Expr
	ParamArray bool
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

// PrintStmt is Print (alias "?"). In QB files Using is the format of PRINT
// USING (nil for a plain Print) and File the file number of PRINT # (P4c; nil
// prints to the console).
type PrintStmt struct {
	Base
	File  Expr
	Using Expr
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
// File is the file number of QB INPUT # (P4c); nil reads the keyboard.
type InputStmt struct {
	Base
	File      Expr
	Prompt    Expr
	PromptSep byte
	Targets   []Expr
}

// LineInputStmt is Line Input [prompt (;|,)] target. File is the file number
// of QB LINE INPUT # (P4c); nil reads the keyboard.
type LineInputStmt struct {
	Base
	File      Expr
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
// Parallel marks "Parallel For".
type ForStmt struct {
	Base
	Var              *Ident
	Type             *TypeRef // optional loop-local declaration: For i As Integer
	Start, End, Step Expr
	Body             []Stmt
	NextVar          *Ident
	Parallel         bool
}

// ThreadStmt is "Thread F(args)" as a statement; the handle is discarded. Call
// is a *CallExpr.
type ThreadStmt struct {
	Base
	Call Expr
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
// Raw marks an unquoted QB item (P4b-15); Text is then the trimmed text as written.
type DataItem struct {
	Base
	String bool
	Raw    bool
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

func (*ThreadStmt) stmtNode() {}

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

// ClassDecl is [Public] [MustInherit|NotInheritable] Class ... End Class.
type ClassDecl struct {
	Base
	Public                      bool
	MustInherit, NotInheritable bool
	Name                        *Ident
	TypeParams                  []*Ident
	Inherits                    *TypeRef
	Implements                  []*TypeRef
	Members                     []Stmt // *FieldDecl, *ProcDecl, *PropertyDecl, *ConstStmt
	EndSpan                     source.Span
}

// InterfaceDecl is [Public] Interface ... End Interface.
type InterfaceDecl struct {
	Base
	TypeParams []*Ident
	Inherits   []*TypeRef
	Public     bool
	Name       *Ident
	Members    []Stmt // *ProcDecl and *PropertyDecl with Abstract set
	EndSpan    source.Span
}

// EnumDecl is [Public] Enum ... End Enum.
type EnumDecl struct {
	Base
	Public  bool
	Name    *Ident
	Members []*EnumMember
	EndSpan source.Span
}

// EnumMember is "Name [= Value]".
type EnumMember struct {
	Base
	Name  *Ident
	Value Expr // nil = previous + 1
}

// PropertyDecl is a property member. A full property has Get and/or Set and
// ends with End Property; an auto-property has neither (Init is its "= x").
type PropertyDecl struct {
	Base
	Mods     Mods
	Name     *Ident
	Params   []*Param
	Type     *TypeRef
	Init     Expr      // auto-property initializer
	Get, Set *Accessor // both nil = auto-property (unless Abstract)
	Abstract bool
	EndSpan  source.Span
}

// Accessor is "Get ... End Get" or "Set(value As T) ... End Set".
type Accessor struct {
	Base
	Param   *Param // Set(value As T); nil for Get
	Body    []Stmt
	EndSpan source.Span
}

// ForEachStmt is For Each Var [As Type] In In ... Next [NextVar].
type ForEachStmt struct {
	Base
	Var     *Ident
	Type    *TypeRef // "As T"; nil when absent
	In      Expr
	Body    []Stmt
	NextVar *Ident
}

// TryStmt is Try ... [Catch ...] [Finally ...] End Try. FinallySpan covers the
// Finally keyword and EndSpan "End Try".
type TryStmt struct {
	Base
	Body        []Stmt
	Catches     []*CatchClause
	Finally     []Stmt
	HasFinally  bool
	FinallySpan source.Span
	EndSpan     source.Span
}

// CatchClause is "Catch [Var [As Type]] [When When]" and its body.
type CatchClause struct {
	Base
	Var  *Ident   // nil for a bare Catch
	Type *TypeRef // nil = Exception
	When Expr
	Body []Stmt
}

// ThrowStmt is Throw [X].
type ThrowStmt struct {
	Base
	X Expr // nil = rethrow
}

// ExprStmt is a call statement that is not a CallStmt shape: a call through a
// longer member chain or of a function value, for example obj.M(1).N(2), Me.M,
// a(i).M(1) or F(Of T)(1).
type ExprStmt struct {
	Base
	X Expr // *CallExpr or *SelectorExpr
}

func (*FieldDecl) stmtNode() {}

func (*ClassDecl) stmtNode() {}

func (*InterfaceDecl) stmtNode() {}

func (*EnumDecl) stmtNode() {}

func (*PropertyDecl) stmtNode() {}

func (*ForEachStmt) stmtNode() {}

func (*TryStmt) stmtNode() {}

func (*ThrowStmt) stmtNode() {}

func (*ExprStmt) stmtNode() {}
