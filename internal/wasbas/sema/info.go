package sema

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/builtins"
	"aurago/internal/wasbas/source"
	"aurago/internal/wasbas/types"
)

// Info holds the side tables of a checked program. Types is the natural type of
// every well-typed expression, Convert the implicit conversion target applied
// after evaluating an expression, and Consts the value of every constant
// expression in its natural type (before Convert). Uses and Defs map resolved
// and declaring identifiers. Calls is keyed by *ast.CallExpr, *ast.CallStmt or
// *ast.Ident (a paren-less call). Indexes lists array element accesses, Fields
// the selected TYPE fields, Labels the GoTo and Restore targets, and Results
// the identifiers that denote a function result variable.
type Info struct {
	Types   map[ast.Expr]types.Type
	Convert map[ast.Expr]types.Type
	Consts  map[ast.Expr]types.ConstValue
	Uses    map[*ast.Ident]*Symbol
	Defs    map[*ast.Ident]*Symbol
	Calls   map[ast.Node]*Call
	Indexes map[*ast.CallExpr]*IndexInfo
	Fields  map[*ast.SelectorExpr]*types.Field
	Labels  map[*ast.Ident]*ast.LabelStmt
	Results map[*ast.Ident]*Proc
	// Qualified maps a "Mod.Name" selector to the module member it names; the
	// member's identifier is also in Uses.
	Qualified map[*ast.SelectorExpr]*Symbol
}

func newInfo() *Info {
	return &Info{
		Types:   map[ast.Expr]types.Type{},
		Convert: map[ast.Expr]types.Type{},
		Consts:  map[ast.Expr]types.ConstValue{},
		Uses:    map[*ast.Ident]*Symbol{},
		Defs:    map[*ast.Ident]*Symbol{},
		Calls:   map[ast.Node]*Call{},
		Indexes: map[*ast.CallExpr]*IndexInfo{},
		Fields:  map[*ast.SelectorExpr]*types.Field{},
		Labels:  map[*ast.Ident]*ast.LabelStmt{},
		Results: map[*ast.Ident]*Proc{},

		Qualified: map[*ast.SelectorExpr]*Symbol{},
	}
}

// CallKind says whether a call targets a user procedure or a builtin.
type CallKind uint8

// Call kinds.
const (
	CallUser CallKind = iota + 1
	CallBuiltin
)

// Call is a resolved call. Args has one entry per parameter in order, nil where
// omitted; Defaults is non-nil exactly where Args is nil. ByRefOut (CallUser)
// marks the arguments that are copied back: ByRef, non-TYPE parameter, lvalue
// argument. Result is TVoid for Subs.
type Call struct {
	Kind     CallKind
	Proc     *Proc
	Builtin  *builtins.Builtin
	Overload *builtins.Overload
	Args     []ast.Expr
	Defaults []*types.ConstValue
	ByRefOut []bool
	Result   types.Type
}

// IndexInfo describes an array element access; every subscript carries Convert
// to Integer where needed.
type IndexInfo struct {
	Array      *types.ArrayType
	Subscripts []ast.Expr
}

// SymbolKind classifies a symbol.
type SymbolKind uint8

// Symbol kinds.
const (
	SymVar SymbolKind = iota + 1
	SymConst
	SymParam
	SymResult
	SymProc
	SymType
	SymLabel
	SymBuiltin
)

// Storage says where a variable lives.
type Storage uint8

// Storage classes.
const (
	StorageNone Storage = iota
	StorageGlobal
	StorageStatic
	StorageLocal
	StorageParam
)

// Symbol is a declared or implicit entity. Type is a *types.Signature for
// SymProc and a *types.StructType for SymType. Decl is the declaring identifier
// (zero for builtins and implicit variables) and Scope the visibility region.
// Proc is the owner of locals, params, statics, labels and results, the
// procedure itself for SymProc, and nil for globals. Const holds the value of a
// SymConst and the initializer of a Static (nil means the default value).
// Written means assigned, ReDim'd, a Read/Input target or passed ByRef; Used
// means read anywhere.
type Symbol struct {
	ID         int
	Kind       SymbolKind
	Name       string
	Type       types.Type
	Storage    Storage
	Dynamic    bool
	Decl       source.Span
	Scope      source.Span
	Proc       *Proc
	Const      *types.ConstValue
	Param      *types.Param
	ParamIndex int
	Builtin    *builtins.Builtin
	Label      *ast.LabelStmt
	Written    bool
	Used       bool
	Module     *Module // declaring module (nil for builtins)
	Public     bool    // exported by its module
}

// Program is what lowering consumes. Symbols[i].ID == i; Globals and Statics
// are in declaration order, Types in dependency order and Procs in source
// order. DataLabels maps a label to the first DATA index at or after it.
type Program struct {
	Symbols    []*Symbol
	Globals    []*Symbol
	Statics    []*Symbol
	Types      []*types.StructType
	Procs      []*Proc
	Main       *Proc
	Data       []DataItem
	DataLabels map[*ast.LabelStmt]int
	Options    Options
	// Modules lists the compiled modules in initialization order (imports first,
	// the entry module last). Main.Body is the concatenation of their top-level
	// statements in that order.
	Modules []*Module
}

// Proc is a user procedure or the main program. Main has a zero Sym, Decl and
// Name, and its Body is the top level without procedure and TYPE declarations.
// Locals lists the StorageLocal variables in declaration order, block-scoped
// ones included. Labels is keyed by the case-folded name.
type Proc struct {
	Sym    *Symbol
	Decl   *ast.ProcDecl
	Name   string
	Sig    *types.Signature
	Params []*Symbol
	Result *Symbol
	Locals []*Symbol
	Body   []ast.Stmt
	Labels map[string]*ast.LabelStmt
	Module *Module // declaring module (nil for Main)
}

// DataItem is one DATA item; numbers are stored as Double (P0-20).
type DataItem struct {
	Span   source.Span
	String bool
	Text   string
	Num    float64
}
