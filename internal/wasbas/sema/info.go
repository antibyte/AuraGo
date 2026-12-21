package sema

import (
	"strconv"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/builtins"
	"aurago/internal/wasbas/source"
	"aurago/internal/wasbas/types"
)

// Info holds the side tables of a checked program. Types is the natural type of
// every well-typed expression, Convert the implicit conversion target applied
// after evaluating an expression, and Consts the value of every constant
// expression in its natural type (before Convert). Uses and Defs map resolved
// and declaring identifiers. Calls is keyed by *ast.CallExpr, *ast.CallStmt,
// *ast.Ident or *ast.SelectorExpr (a paren-less call), *ast.NewExpr (a
// constructor call), *ast.BinaryExpr or *ast.UnaryExpr (a user operator) and
// *ast.AssignStmt (a compound assignment through a user operator). Indexes
// lists array element accesses, Fields the TYPE fields selected through a
// receiver, Labels the GoTo and Restore targets, and Results the identifiers
// that denote a function result variable.
type Info struct {
	ArrayLengths map[*ast.SelectorExpr]*types.ArrayType
	Types        map[ast.Expr]types.Type
	Convert      map[ast.Expr]types.Type
	Consts       map[ast.Expr]types.ConstValue
	Uses         map[*ast.Ident]*Symbol
	Defs         map[*ast.Ident]*Symbol
	Calls        map[ast.Node]*Call
	Indexes      map[*ast.CallExpr]*IndexInfo
	Fields       map[*ast.SelectorExpr]*types.Field
	Labels       map[*ast.Ident]*ast.LabelStmt
	Results      map[*ast.Ident]*Proc
	// Qualified maps a "Mod.Name" selector to the module member it names; the
	// member's identifier is also in Uses.
	Qualified map[*ast.SelectorExpr]*Symbol
	// Members records class field, auto-property and constant accesses, enum
	// members, and TYPE fields named without a receiver inside a TYPE member
	// (the SelectorExpr or the Ident).
	Members map[ast.Expr]*MemberRef
	// Props records full-property accesses: the SelectorExpr or Ident, or the
	// CallExpr of an indexed or Default property access.
	Props map[ast.Expr]*PropRef
	// TypeRefs maps every TypeRef that resolved to its type.
	TypeRefs map[*ast.TypeRef]types.Type
	// ForEach describes every checked For Each statement.
	ForEach map[*ast.ForEachStmt]*ForEachInfo
	// Lambdas maps every checked lambda to its procedure (Part C).
	Lambdas map[*ast.LambdaExpr]*Proc
	// ErrUses marks every checked Err.Number (true) and Err.Description
	// (false) selector (Part E, P4a-13).
	ErrUses map[*ast.SelectorExpr]bool
	// ArrayArgs maps a QB "a()" that names a whole array to the array (P4b).
	ArrayArgs map[*ast.CallExpr]*Symbol
	// Threads maps every checked thread start (*ast.ThreadExpr or
	// *ast.ThreadStmt) to its start record.
	Threads map[ast.Node]*ThreadStart
	// Parallel maps every checked Parallel For to its kind.
	Parallel map[*ast.ForStmt]*ParKind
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
		Members:   map[ast.Expr]*MemberRef{},
		Props:     map[ast.Expr]*PropRef{},
		TypeRefs:  map[*ast.TypeRef]types.Type{},
		ForEach:   map[*ast.ForEachStmt]*ForEachInfo{},
		Lambdas:   map[*ast.LambdaExpr]*Proc{},
		ErrUses:   map[*ast.SelectorExpr]bool{},
		ArrayArgs: map[*ast.CallExpr]*Symbol{},
		Threads:   map[ast.Node]*ThreadStart{},
		Parallel:  map[*ast.ForStmt]*ParKind{},
	}
}

// CallKind says what a call targets.
type CallKind uint8

// Call kinds. CallClosure and CallIntrinsic are recorded by Part C.
const (
	CallUser CallKind = iota + 1
	CallBuiltin
	CallMethod
	CallCtor
	CallClosure
	CallIntrinsic
)

// Call is a resolved call. Args has one entry per parameter in order (named
// arguments already mapped), nil where omitted; Defaults is non-nil exactly
// where Args is nil, except for a packed ParamArray and for the index argument
// of ForEachInfo.Item (both nil). ByRefOut (CallUser, CallMethod, CallCtor)
// marks the arguments that are copied back: ByRef, non-TYPE parameter, lvalue
// argument. Result is TVoid for Subs and base constructor calls; a New
// expression or a TYPE construction has the constructed type.
type Call struct {
	Kind       CallKind
	Proc       *Proc
	Builtin    *builtins.Builtin
	Overload   *builtins.Overload
	Args       []ast.Expr
	Defaults   []*types.ConstValue
	ByRefOut   []bool
	Result     types.Type
	Member     *types.Member // CallMethod, CallCtor: the method, constructor or operator, or the accessor's property
	Recv       ast.Expr      // receiver; nil with ImplicitMe, for type-name receivers and for MyBase
	ImplicitMe bool          // the current Me is the receiver
	Base       bool          // non-virtual call through MyBase, or a base constructor call
	Virtual    bool          // dispatch on the receiver's class ($virt_ / $iface_) unless one target is proven
	Static     bool          // no Me: Shared methods and operators; a Recv is evaluated and dropped
	Pack       bool          // the last (ParamArray) parameter receives a new array of Packed
	Packed     []ast.Expr    // the packed ParamArray elements, each converted to the element type
	Extra      []ast.Expr    // BindPrelude: QB arguments beyond the procedure's parameters; evaluated and dropped
	Ai         *AiDecode     // CallIntrinsic __AiResult and __AiSchema: the decoder or the record schema (K6)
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
	SymMember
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
// SymProc and the declared type for SymType (*types.StructType, ClassType,
// InterfaceType or EnumType). Decl is the declaring identifier (zero for
// builtins, implicit variables, Me and synthesized members) and Scope the
// visibility region. Proc is the owner of locals, params, statics, labels and
// results, the procedure itself for SymProc, and nil for globals. Const holds
// the value of a SymConst and the initializer of a Static (nil means the
// default value). Written means assigned, ReDim'd, a Read/Input target or
// passed ByRef; Used means read anywhere.
//
// A SymMember is a member of a class, interface, TYPE or enum. It lives in no
// scope; inside a member body unqualified names find it through the owner.
// Its Type is the member's Type, or the Signature for methods, constructors
// and operators; Proc is the method, constructor or operator Proc (nil for
// fields, constants and properties, see Program.Members). Shared fields and
// auto-properties have StorageGlobal and are listed in Program.Shared.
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
	Module     *Module       // declaring module (nil for builtins)
	Public     bool          // exported by its module
	Member     *types.Member // SymMember: the member
	Owner      *Symbol       // SymMember: the SymType symbol of the owner
	Overloads  []*Proc       // the first SymProc of an overloaded module procedure: every overload in order
	Captured   bool          // used by a lambda (Part C)
	Base       int           // QB: OPTION BASE of the declaring file, the lower bound where a Bound has none (P4b-12)
	Implicit   bool          // QB: created by its first use, not declared (P4b-6)
	SharedDecl bool          // QB: module-level DIM SHARED or COMMON, visible in every procedure
}

// Program is what lowering consumes. Symbols[i].ID == i; Globals and Statics
// are in declaration order and Types in dependency order. Procs lists every
// procedure with a body: the module procedures of every module first, then the
// member procedures class by class (Part B contract C3). DataLabels maps a
// label to the first DATA index at or after it.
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
	// Classes lists the classes in DFS preorder of the inheritance forest
	// (Classes[i].ID == i); Interfaces and Enums are in declaration order.
	Classes    []*types.ClassType
	Interfaces []*types.InterfaceType
	Enums      []*types.EnumType
	// Shared lists the Shared fields and auto-properties (SymMember symbols
	// with StorageGlobal) in declaration order; they are not in Globals.
	Shared []*Symbol
	// ClassInfo and ClassDecls describe every class; Members links every
	// member of a class, interface, TYPE or enum to its symbol and procedures.
	ClassInfo  map[*types.ClassType]*ClassInfo
	ClassDecls map[*ast.ClassDecl]*ClassInfo
	Members    map[*types.Member]*MemberInfo
	// Catchable is set when the program needs the exception runtime (P4a-10,
	// Part E).
	Catchable bool
	// QBFiles holds the file IDs of the QB files; it is never nil (P4b).
	QBFiles map[int]bool
	// Erl is set when a QB program reads ERL (B3); StmtLines is set by Part D.
	Erl       bool
	StmtLines bool
	// Threads is set when a Thread start or a Parallel For exists; it gates
	// the worker root, the pump hooks and the threads prelude. ParKinds lists
	// the thread and loop kinds, numbered from 1 in source order.
	Threads  bool
	ParKinds []*ParKind
	// Ai describes the Tool Subs and tool sets of the program (K6 of the AI
	// plan); set by the checker, with an empty tool list when the program
	// declares no Tool Sub.
	Ai *AiInfo
}

// ThreadStart is a checked thread start. Call is the call of the thread
// procedure, Type the Thread(Of R) instance it creates and Kind the kind of
// that procedure.
type ThreadStart struct {
	Kind *ParKind
	Call *Call
	Type *types.ClassType
}

// ParKind is one thread procedure (Proc) or one Parallel For (Loop) that runs
// on a worker. K counts from 1. Reads are the globals and Shared members the
// code reads, Captures, Arrays and Reductions describe a loop, and Locals its
// body variables.
type ParKind struct {
	K          int
	Proc       *Proc
	Loop       *ast.ForStmt
	Reads      []*Symbol
	Captures   []*Symbol
	Arrays     []*Symbol
	Reductions []Reduction
	Locals     []*Symbol
}

// Reduction is a loop variable that the body only combines: Op is the compound
// operator, or "min" or "max" in Name.
type Reduction struct {
	Sym  *Symbol
	Op   ast.AssignOp
	Name string
}

// ProcRole says what kind of body a Proc is: a module procedure (and Main), a
// method, a constructor, a property getter or setter, an operator, the field
// initializer procedure of a class (run by every constructor after the base
// call), a lambda (Part C) or the body of a Parallel For (RoleParallel, with
// Parent set like a lambda).
type ProcRole uint8

// Procedure roles.
const (
	RoleModule ProcRole = iota
	RoleMethod
	RoleCtor
	RoleGet
	RoleSet
	RoleOperator
	RoleInit
	RoleLambda
	RoleParallel
)

// Proc is a procedure body or the main program. Main has a zero Sym, Decl and
// Name, and its Body is the top level without procedure, TYPE, interface and
// enum declarations (class declarations stay: their Shared initializers run
// there). Locals lists the StorageLocal variables in declaration order,
// block-scoped ones included. Labels is keyed by the case-folded name. A
// member procedure (Role other than RoleModule) has Owner and Member set and,
// unless Shared, the implicit Me as its first parameter (Me is not in Params).
// Accessors, implicit constructors and init procedures have synthesized Decls
// whose Name span points into the declaration.
type Proc struct {
	Sym      *Symbol
	Decl     *ast.ProcDecl
	Name     string
	Sig      *types.Signature
	Params   []*Symbol
	Result   *Symbol
	Locals   []*Symbol
	Body     []ast.Stmt
	Labels   map[string]*ast.LabelStmt
	Module   *Module       // declaring module (nil for Main)
	Role     ProcRole      // what the procedure is
	Owner    types.Type    // member procedures: the class, TYPE or interface
	Member   *types.Member // the method, constructor or operator, or the property of an accessor
	Me       *Symbol       // implicit first parameter (SymParam "Me", ParamIndex -1, no Decl); nil when Shared
	Overload int           // module procedures: 1-based overload position (IR "#n" for n >= 2); 0 = not overloaded
	BaseCall *Call         // constructor of a derived class: the base constructor call (explicit or implicit)
	BaseStmt ast.Stmt      // the explicit "MyBase.New(...)" statement (first in Body); nil when BaseCall is implicit
	Parent   *Proc         // lambdas: the enclosing procedure (Part C)
	Captures []*Symbol     // lambdas: the captured symbols (Part C)
	UsesMe   bool          // lambdas: the body uses Me (Part C)
	// QB records (P4b): QB marks a procedure of a QB file, StaticAll a
	// "SUB ... STATIC", GoSubs a body with GOSUB or ON ... GOSUB, OnError a
	// body with ON ERROR or RESUME; ErrLabels lists the ON ERROR GOTO targets
	// (handler index = position + 1).
	QB        bool
	StaticAll bool
	GoSubs    bool
	OnError   bool
	ErrLabels []*ast.LabelStmt
}

// IRName is the IR function name of p: "<prefix>.<name>" for a procedure of an
// imported module and "<name>" in the entry module, "#n" appended for overload
// n >= 2; Member.IRName for methods, constructors, operators and accessors;
// "<class>.__init" for the field initializer procedure; "<parent>$lambda<k>"
// for a lambda, with "$main" for a lambda at the top level; "<parent>$par<k>" for
// the body of a Parallel For (k is the kind number).
func (p *Proc) IRName() string {
	switch {
	case p.Role == RoleLambda || p.Role == RoleParallel:
		parent := "$main"
		if p.Parent != nil {
			if n := p.Parent.IRName(); n != "" {
				parent = n
			}
		}
		return parent + p.Name
	case p.Role == RoleInit:
		return types.IRName(p.Owner) + ".__init"
	case p.Member != nil:
		return p.Member.IRName(p.Role == RoleSet)
	}
	name := p.Name
	if p.Module != nil && !p.Module.Entry && p.Module.Prefix != "" {
		name = p.Module.Prefix + "." + name
	}
	if p.Overload >= 2 {
		name += "#" + strconv.Itoa(p.Overload)
	}
	return name
}

// ClassInfo describes a class declaration. Init is the field initializer
// procedure (nil when no instance field or auto-property has an initializer);
// lowering emits "Me.<field> = <Init>" for each entry of Inits, in order.
// Shared lists the Shared initializers, which run where the ClassDecl stands
// in Main.Body.
type ClassInfo struct {
	Type   *types.ClassType
	Decl   *ast.ClassDecl
	Sym    *Symbol
	Module *Module
	Init   *Proc
	Inits  []FieldInit
	Shared []FieldInit
	done   bool // finishClass ran
}

// FieldInit is one field or auto-property initializer. Init is checked and
// carries Info.Convert to Member.Type; Sym is the member symbol.
type FieldInit struct {
	Member *types.Member
	Sym    *Symbol
	Init   ast.Expr
}

// MemberInfo links a member to its symbol and procedures: Proc for methods,
// constructors and operators, Get and Set for property accessors (nil for
// auto-properties and missing accessors).
type MemberInfo struct {
	Sym  *Symbol
	Proc *Proc
	Get  *Proc
	Set  *Proc
}

// MemberRef is a class field, auto-property, constant or enum member access,
// or a TYPE field named without a receiver inside a TYPE member. Field is the
// instance storage (nil when Shared); Sym is the member symbol (StorageGlobal
// when Shared). Recv is the receiver expression, also for a Shared member
// reached through an instance (evaluated and dropped); it is nil with Me, for
// type-name receivers and for constants. Me means the current Me is the
// receiver.
type MemberRef struct {
	Member *types.Member
	Field  *types.Field
	Sym    *Symbol
	Recv   ast.Expr
	Me     bool
}

// PropRef is a full-property access. Get reads it (nil for a plain write); Set
// writes it (nil for a read; lowering appends the converted value to its
// Args). A compound assignment has both.
type PropRef struct {
	Member *types.Member
	Get    *Call
	Set    *Call
}

// ForEachInfo describes a For Each loop. Var is the loop variable, Elem the
// element type and Conv the conversion target from Elem to the variable's type
// (nil when identical). Over an array, Array is set. Over a collection, Count
// (a property getter call) or CountField (a field or auto-property) gives the
// length, and Item (the Default property getter; lowering passes the loop
// index as Args[0]) gives the elements; both calls have the In expression as
// Recv.
type ForEachInfo struct {
	Visitor    *ast.LambdaExpr // lazy iterator loop body
	Var        *Symbol
	Elem       types.Type
	Conv       types.Type
	Array      *types.ArrayType
	Count      *Call
	CountField *types.Member
	Item       *Call
}

// DataItem is one DATA item; numbers are stored as Double (P0-20).
type DataItem struct {
	Span   source.Span
	String bool
	Text   string
	Num    float64
	// Raw marks an unquoted QB item: Text is the trimmed text as written and
	// Num is 0 (B3 fills it).
	Raw bool
}
