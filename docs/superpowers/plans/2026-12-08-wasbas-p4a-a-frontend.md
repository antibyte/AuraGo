# WasBas P4a — Part A: Front end

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the WasBas front end the P4a language surface (Part 0 sections 4 and 5):
- 17 new reserved keywords and the `{`, `}`, `:=` tokens;
- the new AST nodes, with `ast.Clone` and `ast.Inspect`;
- parser paths for classes, interfaces, enums, TYPE members, properties, operators, modifiers, generics and type syntax;
- expressions: `New`, `Me`, `MyBase`, `Nothing`, `Is`/`IsNot`, `TypeOf`, casts, lambdas, array literals, named arguments, `(Of …)`;
- statements: `For Each`, `Try/Catch/Finally`, `Throw`, `Exit Try`, `ExprStmt`;
- the formatter rules for all new blocks.

Programs without P4a syntax parse to byte-identical trees, and the existing parse goldens do not change.

**Architecture:**
- **Lexer.**
  - The keyword kinds stay alphabetical between `keywordBeg` and `keywordEnd`.
  - `{` and `}` change the bracket depth like `(` and `)`.
  - `:=` is a two-character operator.
  - A new `softbreak.go` turns the line breaks of a multi-line lambda body inside brackets into NEWLINE tokens (contract C6).
- **AST.** New nodes go into `expr.go` and `stmt.go`. `walk.go` is rewritten to visit every new child. `print.go` prints `Mods` as one `mods="…"` scalar. `clone.go` is a reflection deep copy.
- **Parser.**
  - New files: `class.go` (member lists), `typeref.go` (type syntax), `unsupported.go` (section 4.1 WB4001 words), `object.go` (object expressions, `ExprStmt`, named arguments), `lambda.go` and `blocks.go` (Try, Throw, For Each).
  - Existing functions get small hooks. `closer()` learns the new block closers. `closesOuter()` also stops a body at a new member header. `parseModifier` stays unchanged.
- **Formatter.** `layout.go` gets modifier skipping, the new block keywords and parse-derived marks (flat declarations, accessors, multi-line lambdas) that `format.go` collects from the AST.

**Tech Stack:** Go 1.27.4, module `aurago`, standard library only. Git Bash runs the commit helper.

**Tasks and batches** (Part 0 §14): A1–A5 are all batch 1 and run in order. **A3 needs B0 applied first**: A3 and A4 emit WB1031 and WB1032, and `diag.New` panics on an unknown code. Type syntax and `(Of …)` declarations move from A4 to A3 (change request 7). A4 keeps the expression and statement side.

**Files:**
- Modify `internal/wasbas/lexer/token.go`: 80 keyword kinds, `LBRACE`, `RBRACE`, `COLONEQ` (A1, full rewrite)
- Modify `internal/wasbas/lexer/spelling.go`: canonical spellings of the new keywords (A1, full rewrite)
- Modify `internal/wasbas/lexer/lexer.go`: `{` `}` `:=` and brace depth (A1); soft-break recording and `promote` call (A4)
- Modify `internal/wasbas/lexer/spelling_test.go`: keyword count 80 (A1)
- Create `internal/wasbas/lexer/p4a_test.go`: one test for `{`, `}`, `:=`, `_x` (A1)
- Create `internal/wasbas/lexer/softbreak.go`, `softbreak_test.go`: line breaks of multi-line lambdas inside brackets (A4)
- Modify `internal/wasbas/ast/ast.go`: `Access`, `Mods`, `CastKind`, `BlockTry` (A2)
- Modify `internal/wasbas/ast/expr.go`: 11 expression nodes (A2)
- Modify `internal/wasbas/ast/stmt.go`: `TypeRef`, `FuncTypeRef`, declarations, statements (A2)
- Modify `internal/wasbas/ast/walk.go`: `Inspect` over every new child (A2, full rewrite)
- Modify `internal/wasbas/ast/print.go`: `Mods` as one scalar (A2)
- Create `internal/wasbas/ast/clone.go`, `clone_test.go`: `ast.Clone` and its test (A2)
- Modify `internal/wasbas/lower/lower.go`: `assignStmtIDs` skip list, one line (A2; change request 3)
- Modify `internal/wasbas/parser/parser.go`: `outerDepth`, `container`, closers, `closesOuter`, `push` (A3); Try closers (A4)
- Modify `internal/wasbas/parser/stmt.go`: registrations, `singleLineForbidden`, `parseSimple` hook, `End With` (A3); statement calls, named arguments, `strayCloser`, `Exit Try` (A4)
- Modify `internal/wasbas/parser/decl.go`: `parseTypeRef`, `parseTypeDecl`, `parseProc` → `procDecl`, `ParamArray` (A3); `As New` (A4)
- Modify `internal/wasbas/parser/expr.go`: `Is`/`IsNot`, P4a primaries, postfix chains, named arguments (A4)
- Modify `internal/wasbas/parser/control.go`: `For Each` (A4)
- Create `internal/wasbas/parser/class.go`: Class, Interface, Enum, member lists, properties, operators (A3)
- Create `internal/wasbas/parser/typeref.go`: type syntax after `As`/`New`, `(Of …)` (A3)
- Create `internal/wasbas/parser/unsupported.go`: section 4.1 WB4001 words (A3)
- Create `internal/wasbas/parser/object.go`: New, Me, MyBase, Nothing, TypeOf, casts, array literals, ExprStmt, named arguments (A4)
- Create `internal/wasbas/parser/lambda.go`: lambdas (A4)
- Create `internal/wasbas/parser/blocks.go`: Try/Catch/Finally, Throw, For Each (A4)
- Modify `internal/wasbas/parser/decl_test.go` (A3), `internal/wasbas/parser/control_test.go` (A4)
- Create `internal/wasbas/testdata/parse/p4a_class.bas` + `.ast` (A3), `p4a_expr_stmt.bas` + `.ast` (A4)
- Create `internal/wasbas/testdata/sema/p4a_syntax.bas`: WB1031, WB1032 and WB4001 expectations (A4)
- Modify `internal/wasbas/format/format.go`, `layout.go` (A5, full rewrites); create `internal/wasbas/format/p4a_test.go` (A5)

Every Go file stays below 800 lines. The largest is `parser/class.go`, about 470.

---

## Contract for later parts

Wave 2 writers (C, D, E, F) can rely on this section and the task code below.

### C1. Tokens and keywords

- **New keyword kinds**, in alphabetical order between `keywordBeg` and `keywordEnd`: `CATCH CTYPE DIRECTCAST FINALLY IMPLEMENTS INHERITS INTERFACE ISNOT ME MYBASE NEW NOTHING OPERATOR PROPERTY THROW TRYCAST TYPEOF`.
  - That makes 80 keywords. `Kind.String()` gives the upper-case name.
  - `lexer.CanonicalSpelling` gives `Catch CType DirectCast Finally Implements Inherits Interface IsNot Me MyBase New Nothing Operator Property Throw TryCast TypeOf`.
- **New punctuation**, appended after `CATASSIGN`:
  - `LBRACE` (`"{"`), `RBRACE` (`"}"`), `COLONEQ` (`":="`);
  - `{` and `}` count as brackets: NEWLINE is suppressed inside them, as inside `(`…`)`.
- **Contextual words stay `IDENT`:** `Of`, `Each`, `In`, `Get`, `Set`, `When`, `Default`, `Overridable`, `Overrides`, `MustOverride`, `MustInherit`, `NotInheritable`, `ReadOnly`, `ParamArray`, `Public`, `Private`, `Protected`.
  - The parser matches them case-insensitively, and only when they have no type suffix.
  - The section 4.1 WB4001 words also stay `IDENT`.

### C2. AST (final Go declarations)

`ast.go`:

```go
// Access is a member or declaration access modifier (P4a-23).
type Access uint8

const (
	AccessDefault Access = iota
	AccessPublic
	AccessPrivate
	AccessProtected
)

func (a Access) String() string // "default", "public", "private", "protected"
func (a Access) Title() string  // "" for AccessDefault, else "Public", "Private", "Protected"

// Mods holds the modifier words in front of a member.
type Mods struct {
	Access       Access
	Shared       bool
	Overridable  bool
	Overrides    bool
	MustOverride bool
	ReadOnly     bool
	Default      bool
	Span         source.Span // the modifier words; empty when none
}

// String lists the set words in canonical order (access, Shared, Overridable,
// Overrides, MustOverride, Default, ReadOnly), separated by spaces; "" when none.
func (m Mods) String() string

type CastKind uint8

const (
	CastDirect CastKind = iota + 1
	CastTry
	CastCType
)

func (k CastKind) String() string // "direct", "try", "ctype"
func (k CastKind) Title() string  // "DirectCast", "TryCast", "CType"

// BlockKind gains BlockTry after BlockSelect: String "try", Title "Try".
```

`stmt.go`: changed nodes (new fields are appended, so the old ones keep their print order):

```go
type TypeRef struct {
	Base
	Qual *Ident       // module of Mod.Name
	Name *Ident       // nil for a function type
	Args []*TypeRef   // (Of A, B)
	Rank int          // trailing "()" = 1, "(,)" = 2 ...; 0 = not an array type
	Func *FuncTypeRef // Function(...) As R / Sub(...)
}

type FuncTypeRef struct {
	Base
	Sub    bool
	Params []*TypeRef
	Result *TypeRef // nil for Sub
}

type ConstStmt struct {
	Base
	Public bool
	Items  []*ConstItem
	Mods   Mods // class and TYPE member constants
}

type TypeDecl struct {
	Base
	Public  bool
	Name    *Ident
	Fields  []*FieldDecl
	Members []Stmt // *ProcDecl, *PropertyDecl, *ConstStmt (P4a-7)
}

type FieldDecl struct { // now also a Stmt (a Class member)
	Base
	Mods Mods
	Name *Ident
	Dims []*Bound
	Type *TypeRef
	Init Expr // "= x", or the *NewExpr of "As New T(args)" (Type is nil then)
}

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
	Mods       Mods
	TypeParams []*Ident
	Operator   string // canonical spelling ("+", "Mod", "Not", ...); Name holds the same text
	Abstract   bool   // no body: interface member or MustOverride
}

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
```

`stmt.go`: new nodes:

```go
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

type InterfaceDecl struct {
	Base
	Public  bool
	Name    *Ident
	Members []Stmt // *ProcDecl and *PropertyDecl with Abstract set
	EndSpan source.Span
}

type EnumDecl struct {
	Base
	Public  bool
	Name    *Ident
	Members []*EnumMember
	EndSpan source.Span
}

type EnumMember struct { // a Node, not a Stmt
	Base
	Name  *Ident
	Value Expr // nil = previous + 1
}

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

type Accessor struct { // a Node, not a Stmt
	Base
	Param   *Param // Set(value As T); nil for Get
	Body    []Stmt
	EndSpan source.Span
}

type ForEachStmt struct {
	Base
	Var     *Ident
	Type    *TypeRef // "As T"; nil when absent
	In      Expr
	Body    []Stmt
	NextVar *Ident
}

type TryStmt struct {
	Base
	Body        []Stmt
	Catches     []*CatchClause
	Finally     []Stmt
	HasFinally  bool
	FinallySpan source.Span
	EndSpan     source.Span
}

type CatchClause struct { // a Node, not a Stmt
	Base
	Var  *Ident   // nil for a bare Catch
	Type *TypeRef // nil = Exception
	When Expr
	Body []Stmt
}

type ThrowStmt struct {
	Base
	X Expr // nil = rethrow
}

type ExprStmt struct {
	Base
	X Expr // *CallExpr or *SelectorExpr: obj.M(...), Me.M, a(i).M(...), F(Of T)(...)
}
```

`expr.go`: new nodes (all `Expr`, except `NamedArg`, which implements `Expr` but only appears as an argument):

```go
type NewExpr struct {
	Base
	Type *TypeRef
	Args []Expr // nil without parentheses; empty for "()"; entries may be *NamedArg
}

type MeExpr struct{ Base }

type MyBaseExpr struct{ Base } // only as the X of a SelectorExpr

type NothingLit struct{ Base }

type IsExpr struct {
	Base
	X, Y   Expr
	Not    bool // IsNot
	OpSpan source.Span
}

type TypeOfExpr struct {
	Base
	X    Expr
	Type *TypeRef
	Not  bool
}

type CastExpr struct {
	Base
	Kind CastKind
	X    Expr
	Type *TypeRef
}

type LambdaExpr struct {
	Base
	Sub     bool
	Params  []*Param
	Result  *TypeRef // multi-line Function only
	Expr    Expr     // single-line Function
	Body    []Stmt   // single-line Sub (one statement) or multi-line body
	Multi   bool
	EndSpan source.Span
}

type ArrayLit struct {
	Base
	Elems []Expr // nil for "{}"
}

type GenericExpr struct {
	Base
	X    Expr // *Ident, or *SelectorExpr for Mod.Name(Of ...)
	Args []*TypeRef
}

type NamedArg struct {
	Base
	Name  *Ident
	Value Expr
}
```

`CallExpr.Fun` may now be any postfix expression: `*Ident`, `*SelectorExpr`, `*GenericExpr`, `*CallExpr`, `*MeExpr`.

`ast.Fprint` prints the new nodes by reflection:
- `Mods` is one header scalar, ` mods="Public Shared"`, omitted when empty;
- `CastKind` prints its `String()`;
- the extra spans (`EndSpan`, `FinallySpan`, `Mods.Span`, `OpSpan`) are not printed;
- zero values of the new fields on old nodes are omitted, so old goldens stay byte-identical.

### C3. Parser behaviour

**Declarations (module level).**
- **Class.** `[Public|Private] [MustInherit|NotInheritable] Class Name [(Of A, B)]` gives `*ClassDecl`. Its members are parsed until `End Class`.
- **Interface.** `[Public|Private] Interface Name` gives `*InterfaceDecl`.
- **Enum.** `[Public|Private] Enum Name` gives `*EnumDecl`. One `Name [= expr]` per line becomes an `*EnumMember`.
  - `MustInherit`/`NotInheritable` before Interface or Enum is WB1031 (container `an Interface`/`an Enum`).
  - A Class, Interface or Enum inside a procedure or block is WB1019 at its keyword. It is parsed and dropped.
- **TYPE.** `Type Name … End Type` gives `*TypeDecl`. Fields go to `Fields`, exactly as before (`x As T`, `x(5) As T`, WB1029 without `As`). Methods, `Sub New`, operators, properties and `Const` go to `Members`.
- **Module procedures.**
  - `[Public|Private] Sub|Function Name [(Of T, …)] [(params)] [As T]` gives `*ProcDecl` with `Public` set by `parseModifier`, as before. `Mods` stays zero at module level. Type parameters go to `TypeParams`.
  - `Sub New` outside a Class or TYPE is WB1031 (`'Sub New' is not allowed in a module`). It is kept with `Name.Name == "New"`.
- `Property`, `Operator`, `Inherits` and `Implements` outside a Class or TYPE are WB1031 (container `a module`, `a procedure` or `a block`). A Property or Operator is parsed with its body and dropped.

**Member lists** (Class, Interface, TYPE). Each member line is optional modifier words, then:
- `Sub`/`Function` gives a `*ProcDecl`. `Sub New` is a constructor: `Name.Name == "New"`, `Function == false`.
- `Property` gives a `*PropertyDecl`.
- `Operator <op>(params) As T … End Operator` gives a `*ProcDecl` with `Function = true` and `Operator` and `Name.Name` set to the symbol. The symbols are `+ - * / \ Mod ^ & = <> < > <= >= And Or Xor Not`.
- `Const` gives a `*ConstStmt` with `Mods`.
- Fields (Class only) give one `*FieldDecl` per name:
  - the forms are `[Dim [Shared]] name[(dims)|()] [As T | As New T(args)] [= init]`, and the names may be comma-separated;
  - a later `As T` is copied to earlier names that have neither (the FreeBASIC rule; the TypeRef pointer is shared);
  - `name() As T` gives `Type` = a copy of `T` with `Rank` = 1 (`(,)` gives 2);
  - `Dim Shared` sets `Mods.Shared` but no `Mods.Span`;
  - a field with neither `As` nor `=` keeps `Type == nil` and `Init == nil`; sema reports WB2009, as for `Dim x`.
- TYPE fields use the old `x As T` syntax and may carry `Mods`.

**Modifier words** are `Public Private Protected Shared Overridable Overrides MustOverride ReadOnly Default`.
- A word counts only when the next token can continue a member header: `Shared`, an identifier, `Dim`, `Const`, `Sub`, `Function`, `Property`, `Operator`, `Class`, `Interface`, `Enum` or `Type`. So a field named `Default As Integer` stays a field.
- `Friend Shadows Overloads WriteOnly NotOverridable` are WB4001 and are skipped.
- `MustInherit`/`NotInheritable` on a member are WB1031.
- The parser does not check which combinations are legal; sema does (WB2214).
- Member access defaults are sema's job: the parser leaves `AccessDefault`.

**Interface members** are headers only: `Abstract = true`, no body, no `End`. The only modifier allowed is `ReadOnly` before `Property`. Any other modifier is WB1031 at the first word, and the member is kept without it. Fields, `Const`, `Operator` and `Sub New` in an interface are WB1031 and dropped.

**MustOverride** methods and properties are `Abstract` headers too.

**Class header.** `Inherits T` (one type) and `Implements I1, I2` (it may repeat) must come before every member. Otherwise it is WB1031, and the clause is dropped. The container text says why:
- `Class 'C' after its members`;
- `Class 'C' more than once` (a second Inherits);
- `Class 'C' after Implements`;
- in an Interface or TYPE: the plain title, for example `Type 'Pt'`.

**Other lines in a member list.**
- A statement is WB1031 (member = its first word, container = `Class 'C'`, `Interface 'I'` or `Type 'T'`), then parsed and dropped.
- A nested Class, Interface, Enum or Type is WB1031 at its keyword, then parsed and dropped.
- A stray closer gives the usual WB1014.
- A missing `End Class`/`End Interface`/`End Type`/`End Enum` is WB1013 at the opener.
- Inside a member list a method body ends at its `End`, at the container's `End`, or at the next member header. A modifier run followed by `Sub`, `Function`, `Property` or `Operator` counts as a header, and so do `Sub` and `Function` alone. A body that ends early gives WB1013 for the method.

**Properties.**
- A property is *full* when the next non-blank line starts with the word `Get` or `Set` followed by the end of the line, `:`, or `(`. Then accessors follow until `End Property`.
- Otherwise it is an auto-property (`Property X As T [= init]`, `Get`/`Set` nil) or abstract, and it has no `End Property`.
- `Get … End Get` gives `Accessor{Param: nil}`. `Set(value As T) … End Set` gives `Accessor{Param}`; Set needs exactly one parameter in parentheses (else WB1010).
- A second Get or Set is WB1031 (`Property 'X' more than once`). Any other line in a full property is WB1010 (`expected 'Get' or 'Set'`).
- `Return` inside Get needs a value. Inside Set it must have none.
- Properties take `(params)` before `As`. `As New` is not supported on properties.

**Type syntax** after `As` (variables, fields, parameters, results, constants, Catch, For Each, casts, function types):
- `Name`;
- `Mod.Name`;
- `Name(Of T1, …)`;
- `Function(T1, …) As R` and `Sub(T1, …)` (`TypeRef.Func`, `Name == nil`);
- a trailing `()`/`(,)` gives `Rank`.

`New` and `TypeOf … Is` take the same syntax without the trailing rank. `Dim a(3) As Integer` keeps `Dims`; `Dim a() As Integer` keeps `Dynamic`/`Rank` on the DimVar, as before.

**Generics.**
- Type arguments appear in `TypeRef.Args`. `(Of …)` is recognised only as `(` + the word `Of` + an identifier, `Function` or `Sub`.
- After a name or `Mod.Name` in an expression, it gives `GenericExpr{X, Args}`. A call is then `CallExpr{Fun: GenericExpr}`.
- `(Of …)` after a member procedure's name is WB1031 (no generic methods). After a TYPE name it is WB1012.

**Expressions.**
- **New:** `New T[(args)]` gives `NewExpr`. `.member` chains may follow (`New Foo(1).Bar`).
- **Me:** `Me` gives `MeExpr` and may be followed by `.member` and `(args)`.
- **MyBase:** `MyBase` gives `MyBaseExpr`. It must be followed by `.` (else WB1010 `expected '.'`). `MyBase.New(…)` gives `CallExpr{Fun: SelectorExpr{X: MyBaseExpr, Sel: "New"}}`.
- **New after a dot:** after any `.`, `New` is accepted as the member name (an `Ident` named `New`).
- **Nothing** gives `NothingLit`.
- **Is/IsNot:** `a Is b` / `a IsNot b` gives `IsExpr` at comparison level 7, left-associative with `=` and `<`; the right side is parsed at level 8.
- **TypeOf:** `TypeOf x Is T` / `TypeOf x IsNot T` gives `TypeOfExpr`. It is a primary: `x` is parsed at level 8, so `TypeOf a Is B AndAlso c` works.
- **Casts:** `DirectCast(x, T)`, `TryCast(x, T)` and `CType(x, T)` give `CastExpr`, and `.member` chains may follow.
- **Never nil:** `NewExpr.Type`, `CastExpr.Type` and `TypeOfExpr.Type` are never nil. After a syntax error the parser returns a `BadExpr` instead.
- **Array literal:** `{a, b}` gives `ArrayLit`.
- **Named argument:** `name:=value` inside any argument list (`(…)` after a name, member, `New`, `Call`) and in bare statement arguments gives `NamedArg`.
  - A positional argument after a named one is WB1032 at that argument.
  - A call chain holding such a list becomes a `BadExpr`, and a call statement becomes a `BadStmt`. Inside `NewExpr.Args` the list is kept as it is.
- **Parenthesised chains:** `(expr).member` is now accepted after a parenthesised expression; `(expr)(…)` is not.
- **AddressOf:** `AddressOf Name` is WB4001 and gives a `BadExpr` over both words.
- **Lambdas** start at `Sub(`/`Function(` in expression position:
  - **Single-line Function:** `Function(params) expr` gives `Expr` set, `Multi` false.
  - **Single-line Sub:** `Sub(params) statement` gives `Body` = exactly that one statement, parsed with `parseStmt`. A block statement (For, Do, While, Select, Sub, Function, Type, Try, Class, Interface, Enum, Property, Operator) is WB1031 (container `a single-line lambda`).
  - **Multi-line:** the header is followed by the end of the line, a `:` or the end of the file, or a Function has `As T` after its parameters. The body runs to `End Sub`/`End Function`, and `Multi` is true. A Function with `As` must end its line (else WB1012).
  - The body sees no outer blocks: `Exit For` cannot leave a lambda, but the block depth limit counts them. `Return` follows the lambda's Sub or Function kind.
  - A single-line lambda body extends as far right as possible. `Apply(Sub(v) Print v, 3)` passes one argument, whose Print has two items.
  - A single-line `If` inside a single-line Sub lambda inside brackets is not supported.

**Statements.**
- **CallStmt** stays the form of these statements (Part 0 §5):
  - `Name args`, `Name(args)`, `Name()`, `X.Name args` and `X.Name(args)`, where `X` is a plain identifier (module or object; sema decides);
  - `Call X.Name(args)`.
  - `f(1)` with a plain name is always a `CallStmt`, also when `f` is a function-typed variable.
- **ExprStmt** covers every other call statement: a `*CallExpr` or `*SelectorExpr` that ends the statement and is not a CallStmt shape. Examples are `a(i).M(1)`, `s.Parts(0).Draw`, `Pick(Of Integer)(1, 2)`, `f(1)(2)`, `Me.M`, `Me.M(1)` and `MyBase.New(x)`.
  - Bare arguments after a longer chain or after `Me.M` are WB1010 (`expected '='`).
- **Assignments:** `o(i) = v`, `o.P(i) = v`, `Me.X = v`, `Me(i) = v` and compound operators give an `AssignStmt` whose `Target` is the postfix expression, as today. Sema decides between an array element, a default property and a property.
- **As New:** `Dim x As New T(args)` gives `DimVar{Type: nil, Init: *NewExpr}`, and fields behave the same way. `Dim a, b As New T` copies nothing to `a`.
- **For Each:** `For Each x [As T] In e … Next [x]` gives `ForEachStmt`.
  - `Each` and `In` are contextual. `For each = 1 To 3` is still a normal For.
  - A missing `In` is WB1010; `In` is nil then. A wrong `Next x` is WB1015.
  - The block is a `BlockFor`, so `Exit For` and `Continue For` work inside it.
- **Try:** `Try … [Catch …]… [Finally …] End Try` gives `TryStmt`.
  - Catch forms: `Catch`, `Catch e`, `Catch e As T`, then optionally `When cond`. `When` is a filter only when it is not followed by `As` or the end of the statement, so a variable named `when` stays a name.
  - A Try with neither Catch nor Finally is WB1013 (`'Try' is missing its 'Catch or Finally'`). A missing End Try is WB1013 (`End Try`).
  - A Catch or Finally after Finally is WB1031 (`a Try block after Finally`) and is dropped.
  - A stray Catch or Finally is WB1014 (`'Catch' has no matching 'Try'`).
  - `Exit Try` is a `BlockTry` exit; it is valid in the Try body, the Catch clauses and Finally.
- **Throw:** `Throw [expr]` gives `ThrowStmt`.

**Spans** (1-based line:col; `Start` and `End` as everywhere):

| Node | Span |
|---|---|
| ClassDecl, InterfaceDecl, EnumDecl | first modifier (or keyword) to the end of `End …`; `EndSpan` covers `End …` |
| member ProcDecl, PropertyDecl, ConstStmt | first modifier (or keyword) to the end; `HeaderSpan` starts at `Sub`/`Function`/`Operator` |
| FieldDecl | name to the end of its type or initializer; `Mods.Span` covers the modifier words |
| Accessor | `Get`/`Set` to the end of `End Get`/`End Set` |
| ForEachStmt | `For` to `Next [x]` |
| TryStmt | `Try` to `End Try`; `FinallySpan` is the `Finally` keyword; `EndSpan` is `End Try` |
| CatchClause | `Catch` to the end of its body |
| LambdaExpr | `Sub`/`Function` to the end of its expression, statement or `End` line |
| ExprStmt | its `X` |
| NamedArg | name to value |
| GenericExpr, NewExpr, CastExpr | first token to the closing `)` (or the type) |
| TypeRef, FuncTypeRef | first to last token, including `(Of …)` and `()` |
| ProcDecl `Name` for an operator | the operator token |
| ProcDecl `Name` for `Sub New` | the `New` keyword |

### C4. Diagnostics the front end adds

- **WB1031** `'{member}' is not allowed in {container}`:
  - member placement (above);
  - Interface modifiers;
  - TYPE `Inherits`/`Implements`;
  - `Sub New` in a module;
  - module-level Property/Operator/Inherits/Implements;
  - `(Of …)` on member procedures;
  - Catch or Finally after Finally;
  - block statements in single-line Sub lambdas.
- **WB1032** `A positional argument cannot follow a named argument`.
- **WB4001** for the section 4.1 words:
  - **At the start of a statement:** an identifier with no suffix that is not followed by `=`, a compound assignment, `(`, `.`, `:=` or the end of the statement.
    - Modifier words (`Friend Shadows Overloads WriteOnly NotOverridable`) are reported and then the rest of the statement is parsed normally.
    - Every other word skips the statement.
  - `End With|Using|SyncLock|Structure|Module|Namespace` alone on a statement gives WB4001 `End With` (and so on) at `End`.
  - `AddressOf` in an expression; `Handles …` after a procedure header (skipped).
- **Reused:** WB1010, WB1012, WB1013, WB1014, WB1015, WB1019, WB1020 (`Exit Try` outside Try), WB1027.

### C5. `ast.Clone` and `ast.Inspect`

- **`ast.Clone(n Node) Node`** returns a deep copy of any node or file:
  - every node reachable through fields is copied, and spans are copied with them;
  - nil and typed nil stay as they are;
  - pointers shared inside the tree (the TypeRef that `Dim a, b As T` gives both names) stay shared inside the copy, and nothing is shared with the original;
  - `File.Source` (a `*source.File`) is shared;
  - it is safe to call on any subtree. Part C clones class and procedure templates.
- **`ast.Inspect`** visits every node in source order:
  - ClassDecl: Name, TypeParams, Inherits, Implements, Members;
  - InterfaceDecl and EnumDecl: Name, Members; EnumMember: Name, Value;
  - TypeDecl: Name, Fields, Members; FieldDecl: Name, Dims, Type, Init;
  - ProcDecl: Name, TypeParams, Params, Result, Body; Param: Name, Type, Default;
  - PropertyDecl: Name, Params, Type, Init, Get, Set; Accessor: Param, Body;
  - TypeRef: Qual, Name, Args, Func; FuncTypeRef: Params, Result;
  - ForEachStmt: Var, Type, In, Body, NextVar;
  - TryStmt: Body, Catches, Finally; CatchClause: Var, Type, When, Body;
  - ThrowStmt and ExprStmt: X;
  - NewExpr: Type, Args; IsExpr: X, Y; TypeOfExpr and CastExpr: X, Type;
  - LambdaExpr: Params, Result, Expr, Body; ArrayLit: Elems; GenericExpr: X, Args; NamedArg: Name, Value;
  - MeExpr, MyBaseExpr and NothingLit have no children.
- **Consequence for later parts:** `Inspect` over a file now also descends into class, interface and TYPE members and into lambda bodies. That affects `sema.collectData`, `sema.collectLabels` and `lower.assignStmtIDs`, so Parts B, C and D must decide per walk whether that is wanted.
  - `FieldDecl` implements `Stmt` now.
  - A2 adds the new declaration nodes to the skip list of `lower.assignStmtIDs` (change request 3), so statement ids stay unchanged for programs with TYPEs.

### C6. Lexer: line breaks inside brackets

Line breaks inside `(…)`/`{…}` stay suppressed, except one case:
- **When a break counts.** A `Sub`/`Function` token inside brackets, not preceded by `End`, `Exit`, `As` or the word `Of`, and followed by `(`, starts a multi-line lambda when either of these holds after its matching `)`, optionally after `As <type>`:
  - a line break follows inside the brackets;
  - and the next token is not `)`, `}`, `,` or the end of the file.
- **What it does.** The line breaks at that bracket depth, up to the matching `End Sub`/`End Function`, become NEWLINE tokens with their source text. Block comments give zero-width NEWLINE tokens.
- **Nesting.** Nested lambdas work. When the enclosing bracket closes, an unfinished lambda is dropped.
- Programs without such lambdas tokenize exactly as before.

### C7. Formatter rules (`format.Source`)

These rules extend P1 rules 1–6.
- **Openers.** These keywords open one indentation level (4 spaces), also after modifier words:
  - `Class`, `Interface`, `Enum`, `Type`, `Sub`, `Function`, `Property`, `Operator`, `Try`;
  - `For` (also `For Each`), `Do`, `While`, block `If`, `Select` (with `Case` one level deeper).
  - Modifier words before an opener are `Public Private Protected Shared Overridable Overrides MustOverride MustInherit NotInheritable ReadOnly Default Friend Shadows Overloads WriteOnly NotOverridable`. They are skipped when the run ends in `Sub Function Property Operator Class Interface Enum Type Const Dim`.
- **Closers.** `End <keyword>` closes, and `Next`, `Loop` and `Wend` close their loops.
- **No block** for a Sub or Function header without a body (interface member, `MustOverride`), or a Property without `Get`/`Set`.
- **Accessors.** `Get` and `Set` accessors open a level; `End Get`/`End Set` close it.
- `Catch` and `Finally` sit at the level of their `Try`, like `Else`.
- **Multi-line lambdas.** The body lines sit one level deeper than the line that holds the lambda header. The `End Sub`/`End Function` line sits at the header line's level, and the rest of that line follows it (`End Sub, 3)`).
  - This does not work for a lambda inside an `If`/`ElseIf` condition or a single-line If. The output stays token-safe there, but its indentation is not meaningful.
- **Spelling.** All 80 keywords get their canonical spelling. Contextual words keep the case as written.
  - Builtin names are respelled unless they follow `.` or the file declares them.
  - Declared names now also include class, interface, enum, enum member, property, type parameter, Catch variable and For Each variable names.
- **Behaviour change.** `Public Sub`/`Private Function`/`Public Type` bodies are now indented (change request 10).
- **Stability.** A file in canonical form formats unchanged. Topic examples (`TestTopicExamplesRun`) must be written in exactly this form.

### C8. Sema and lowering before Parts B and D

- **No sema file changes in A.** Every new statement or expression node that reaches `checker.stmt`/`checker.expr` gives **WB9001** `no checker for *ast.X` (an error, so lowering never runs):
  - statements: ClassDecl, InterfaceDecl, EnumDecl, ForEachStmt, TryStmt, ThrowStmt, ExprStmt;
  - expressions: NewExpr, MeExpr, MyBaseExpr, NothingLit, IsExpr, TypeOfExpr, CastExpr, LambdaExpr, ArrayLit, GenericExpr, NamedArg.
- **New fields on old nodes are ignored** until Part B reads them: `TypeDecl.Members`, `FieldDecl.Mods`/`Init`, `ProcDecl.Mods`/`TypeParams`/`Operator`/`Abstract`, `Param.ParamArray`, `TypeRef.Args`/`Rank`/`Func`, `ConstStmt.Mods`.
  - A function-type `TypeRef` has `Name == nil`, and today's `resolveType` reads `Name`. Part B must handle it before any sema test feeds a function type. Until then the compiler's panic guard turns it into WB9001.
- **Expectation file.** `testdata/sema/p4a_syntax.bas` (A4) contains only constructs that reach sema as old nodes or as silent `BadStmt`/`BadExpr`. It needs B0's catalog entries for WB1031 and WB1032. B0's pending-set check in `sema/coverage_test.go` must accept a pending code that already has an expectation, because A4 adds both.

---

## Part 0 change requests

1. **Testdata paths (§3 row A).**
   - The parse goldens live in `internal/wasbas/testdata/parse/` (`parser/golden_test.go:34` globs `filepath.Join("..", "testdata", "parse")`), not in `parser/testdata/parse/`.
   - The sema expectation programs live in `internal/wasbas/testdata/sema/` (`sema/expect_test.go:17` `semaTestDir = "../testdata/sema"`), not in `sema/testdata/`.
   - So A writes `internal/wasbas/testdata/parse/p4a_class.*`, `p4a_expr_stmt.*` and `internal/wasbas/testdata/sema/p4a_syntax.bas`. The same applies to the Part B, C and E expectation files.
2. **`ConstStmt` gains `Mods Mods`.** §5 lists `*ConstStmt` in `ClassDecl.Members` and §4.2 allows `[access] [Shared] Const`, but §5 gives the modifiers no field. The field is appended, so old goldens are unchanged.
3. **A2 edits `internal/wasbas/lower/lower.go:146` (one line).**
   - `FieldDecl` must implement `Stmt` (it is in `ClassDecl.Members`). `assignStmtIDs` walks the file with `ast.Inspect` and gives every `ast.Stmt` an id unless it is in its skip list. `Inspect` already descends into `TypeDecl.Fields`, so without the edit every existing program with a TYPE would get extra statement ids, and the IR, L2 and debug-map outputs would change (exit criterion 5).
   - A2 adds `*ast.FieldDecl, *ast.ClassDecl, *ast.InterfaceDecl, *ast.EnumDecl, *ast.PropertyDecl` to that list. Part D owns `lower.go` from D2 on and keeps the entries.
4. **`GenericExpr.X` may also be a `*SelectorExpr`.** `Utils.Max(Of Double)(3, 5)` combines §4.10 with modules (§3.9).
5. **Sema before Part B (C8).** New nodes give WB9001 `no checker`, not WB4001, because Part A touches no sema file. Function-type TypeRefs have `Name == nil` (§5), so Part B must guard `resolveType`.
6. **P4a-22 misses `In`.** `For Each x In e` uses it, and it stays a contextual `IDENT`.
7. **Type syntax and `(Of …)` declarations move to A3.**
   - §14 lists type syntax and `(Of …)` under A4, but class fields, properties, generic classes and procedures (A3's golden) need them. A3 adds `parser/typeref.go`. A4 keeps the expression side (`GenericExpr`).
   - `parseModifier` (§13 hot-spot list) stays unchanged. Class/Interface/Enum modifiers use the new `parseDeclMods`, and member modifiers use `parseMods`.
8. **`As New T(args)`** gives `Type == nil` and `Init` = the `*NewExpr`, for `DimVar` and `FieldDecl`. No TypeRef is shared between `Type` and the NewExpr, so `Inspect` and `Clone` see the type once. `Dim a, b As New T` does not copy the initializer to `a`.
9. **Test files (§3 row A).**
   - A creates `lexer/p4a_test.go` and `lexer/softbreak_test.go` instead of editing `lexer_test.go`.
   - It adds rows to `parser/decl_test.go` instead of `parser/parser_test.go`.
   - `lexer_test.go` and `parser_test.go` stay unchanged.
10. **Formatter change for existing code.** Bodies after modifiers (`Public Sub`, `Private Function`, `Public Type`) are now indented. Today the modifier hides the block keyword from `nesting.line`, so such bodies stay at the outer level and the `End` line pops nothing. No test pins the old output: checked `format/*_test.go`, `reference/topics.go`, and the server and service tests.
11. **Line breaks inside brackets (§4.1).** §4.1 says newlines inside braces and parentheses are ignored. A multi-line lambda inside an argument list needs its body lines, so C6 defines the one exception. It changes no existing program.

---

### Task A1: Keywords and punctuation

**Files:**
- Modify: `internal/wasbas/lexer/token.go` (full rewrite), `internal/wasbas/lexer/spelling.go` (full rewrite), `internal/wasbas/lexer/lexer.go`
- Test: `internal/wasbas/lexer/spelling_test.go`, create `internal/wasbas/lexer/p4a_test.go`

- [ ] **Step 1: Write the failing tests**

`TestCanonicalSpelling` and `TestKeywords` pin 63 keywords and must move to 80 in this task.

Edit: `internal/wasbas/lexer/spelling_test.go`
Old:
```go
	if n != 63 || len(spellings) != 63 {
		t.Errorf("%d keyword kinds and %d spellings, want 63", n, len(spellings))
	}
	want := map[Kind]string{ANDALSO: "AndAlso", BYVAL: "ByVal", ELSEIF: "ElseIf", END: "End", GOTO: "GoTo", LINEINPUT: "LineInput", ORELSE: "OrElse", REDIM: "ReDim"}
```
New:
```go
	if n != 80 || len(spellings) != 80 {
		t.Errorf("%d keyword kinds and %d spellings, want 80", n, len(spellings))
	}
	want := map[Kind]string{ANDALSO: "AndAlso", BYVAL: "ByVal", ELSEIF: "ElseIf", END: "End", GOTO: "GoTo", LINEINPUT: "LineInput", ORELSE: "OrElse", REDIM: "ReDim",
		CTYPE: "CType", DIRECTCAST: "DirectCast", ISNOT: "IsNot", MYBASE: "MyBase", TRYCAST: "TryCast", TYPEOF: "TypeOf"}
```

Edit: `internal/wasbas/lexer/spelling_test.go`
Old:
```go
	if len(kw) != 63 || kw[0] != "And" || kw[len(kw)-1] != "Xor" {
```
New:
```go
	if len(kw) != 80 || kw[0] != "And" || kw[len(kw)-1] != "Xor" {
```

File: `internal/wasbas/lexer/p4a_test.go`
```go
package lexer

import "testing"

// TestP4aPunctuation covers the P4a tokens: ":=", "{" and "}" (a line break
// inside braces is ignored), a new keyword, and a name that starts with '_'.
func TestP4aPunctuation(t *testing.T) {
	toks, ds := lex("Move(dx:=1, _x)\nxs = {1,\n2}\nDim o As New Foo\n")
	if len(ds) != 0 {
		t.Fatalf("diagnostics: %s", codes(ds))
	}
	want := "IDENT ( IDENT := INT , IDENT ) NEWLINE IDENT = { INT , INT } NEWLINE DIM IDENT AS NEW IDENT NEWLINE EOF"
	if got := kinds(toks); got != want {
		t.Fatalf("kinds =\n%s\nwant\n%s", got, want)
	}
	if toks[6].Text != "_x" || toks[3].Text != ":=" {
		t.Errorf("texts = %q %q, want \"_x\" \":=\"", toks[6].Text, toks[3].Text)
	}
}
```

- [ ] **Step 2: Run the tests and see them fail**

```bash
go test ./internal/wasbas/lexer/ -run '(?i)(CanonicalSpelling|Keywords|P4aPunctuation)' -count=1
```
Expected: FAIL. The package does not compile: `undefined: CTYPE` (and the other new kinds).

- [ ] **Step 3: Impact analysis for the lexer edit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "punct" --direction upstream --repo .
```
Expected: LOW or UNKNOWN. The only caller is `lexer.run` in the same file.
- On HIGH or CRITICAL, stop and report.
- On UNKNOWN, confirm with `git grep -n "punct()" -- internal/wasbas/lexer` (only `lexer.go`) and continue.

`token.go` and `spelling.go` change only declarations and tables. `buildKeywords`, `Keyword`, `IsKeyword`, `CanonicalSpelling` and `Keywords` keep their bodies.

- [ ] **Step 4: Rewrite `token.go` with the 17 keywords and 3 punctuation kinds**

File: `internal/wasbas/lexer/token.go`
```go
// Package lexer turns WasBas source text into tokens.
package lexer

import (
	"fmt"
	"strings"

	"aurago/internal/wasbas/source"
)

// Kind is a token kind. Keywords lie strictly between keywordBeg and keywordEnd.
type Kind uint16

// Token kinds. String() returns the matching kindNames entry: "EOF", "NEWLINE",
// "IDENT", "INT", "FLOAT", "STRING", "METACMD", operator spellings ("+", "<=",
// "+=", "{", ":=") and keyword names in upper case. The order here and in
// kindNames must match.
const (
	EOF Kind = iota
	NEWLINE
	IDENT
	INT
	FLOAT
	STRING
	METACMD
	PLUS
	MINUS
	STAR
	SLASH
	BACKSLASH
	CARET
	AMP
	EQ
	NE
	LT
	LE
	GT
	GE
	LPAREN
	RPAREN
	COMMA
	SEMI
	COLON
	DOT
	ADDASSIGN
	SUBASSIGN
	MULASSIGN
	DIVASSIGN
	INTDIVASSIGN
	POWASSIGN
	CATASSIGN
	LBRACE
	RBRACE
	COLONEQ
	keywordBeg
	AND
	ANDALSO
	AS
	BYREF
	BYVAL
	CALL
	CASE
	CATCH
	CLASS
	CONST
	CONTINUE
	CTYPE
	DATA
	DIM
	DIRECTCAST
	DO
	ELSE
	ELSEIF
	END
	ENUM
	EQV
	ERASE
	EXIT
	FALSE
	FINALLY
	FOR
	FUNCTION
	GOSUB
	GOTO
	IF
	IMP
	IMPLEMENTS
	IMPORT
	INHERITS
	INPUT
	INTERFACE
	IS
	ISNOT
	LET
	LINE
	LINEINPUT
	LOOP
	ME
	MOD
	MYBASE
	NEW
	NEXT
	NOT
	NOTHING
	ON
	OPERATOR
	OPTION
	OPTIONAL
	OR
	ORELSE
	PRESERVE
	PRINT
	PROPERTY
	READ
	REDIM
	RESTORE
	RETURN
	SELECT
	SHARED
	STATIC
	STEP
	STOP
	SUB
	THEN
	THROW
	TO
	TRUE
	TRY
	TRYCAST
	TYPE
	TYPEOF
	UNTIL
	WEND
	WHILE
	XOR
	keywordEnd
)

var kindNames = []string{
	"EOF", "NEWLINE", "IDENT", "INT", "FLOAT", "STRING", "METACMD",
	"+", "-", "*", "/", "\x5c", "^", "&",
	"=", "<>", "<", "<=", ">", ">=",
	"(", ")", ",", ";", ":", ".",
	"+=", "-=", "*=", "/=", "\x5c=", "^=", "&=",
	"{", "}", ":=",
	"",
	"AND", "ANDALSO", "AS", "BYREF", "BYVAL", "CALL", "CASE", "CATCH", "CLASS", "CONST",
	"CONTINUE", "CTYPE", "DATA", "DIM", "DIRECTCAST", "DO", "ELSE", "ELSEIF", "END", "ENUM",
	"EQV", "ERASE", "EXIT", "FALSE", "FINALLY", "FOR", "FUNCTION", "GOSUB", "GOTO", "IF",
	"IMP", "IMPLEMENTS", "IMPORT", "INHERITS", "INPUT", "INTERFACE", "IS", "ISNOT", "LET", "LINE",
	"LINEINPUT", "LOOP", "ME", "MOD", "MYBASE", "NEW", "NEXT", "NOT", "NOTHING", "ON",
	"OPERATOR", "OPTION", "OPTIONAL", "OR", "ORELSE", "PRESERVE", "PRINT", "PROPERTY", "READ", "REDIM",
	"RESTORE", "RETURN", "SELECT", "SHARED", "STATIC", "STEP", "STOP", "SUB", "THEN", "THROW",
	"TO", "TRUE", "TRY", "TRYCAST", "TYPE", "TYPEOF", "UNTIL", "WEND", "WHILE", "XOR",
	"",
}

// String returns the kind name ("IDENT", "<=", "DIM", ...).
func (k Kind) String() string {
	if int(k) < len(kindNames) && kindNames[k] != "" {
		return kindNames[k]
	}
	return fmt.Sprintf("Kind(%d)", int(k))
}

// IsKeyword reports whether k is a reserved word.
func (k Kind) IsKeyword() bool { return k > keywordBeg && k < keywordEnd }

var keywords = buildKeywords()

func buildKeywords() map[string]Kind {
	m := make(map[string]Kind, int(keywordEnd-keywordBeg))
	for k := keywordBeg + 1; k < keywordEnd; k++ {
		m[strings.ToLower(kindNames[k])] = k
	}
	return m
}

// Keyword returns the keyword kind of word (case-insensitive).
func Keyword(word string) (Kind, bool) {
	k, ok := keywords[strings.ToLower(word)]
	return k, ok
}

// Token is one lexical token. Text is the source text as written (keywords keep
// their spelling; strings hold the decoded value; numbers exclude the suffix;
// METACMD holds the comment text after the quote, trimmed). Suffix is 0 or one of
// '%', '&', '!', '#', '$'; Span covers the suffix.
type Token struct {
	Kind   Kind
	Span   source.Span
	Text   string
	Suffix byte
}

// FormatTokens writes one line per token: "<line>:<col> <KIND> <text quoted with %q>".
func FormatTokens(toks []Token) string {
	var b strings.Builder
	for _, t := range toks {
		fmt.Fprintf(&b, "%d:%d %s %q\n", t.Span.Start.Line, t.Span.Start.Col, t.Kind, t.Text)
	}
	return b.String()
}
```

- [ ] **Step 5: Rewrite `spelling.go` with the new spellings**

File: `internal/wasbas/lexer/spelling.go`
```go
package lexer

import (
	"sort"
	"strings"
)

// spellings holds the display spelling of every keyword kind.
var spellings = map[Kind]string{
	AND: "And", ANDALSO: "AndAlso", AS: "As", BYREF: "ByRef", BYVAL: "ByVal",
	CALL: "Call", CASE: "Case", CATCH: "Catch", CLASS: "Class", CONST: "Const",
	CONTINUE: "Continue", CTYPE: "CType", DATA: "Data", DIM: "Dim", DIRECTCAST: "DirectCast",
	DO: "Do", ELSE: "Else", ELSEIF: "ElseIf", END: "End", ENUM: "Enum",
	EQV: "Eqv", ERASE: "Erase", EXIT: "Exit", FALSE: "False", FINALLY: "Finally",
	FOR: "For", FUNCTION: "Function", GOSUB: "GoSub", GOTO: "GoTo", IF: "If",
	IMP: "Imp", IMPLEMENTS: "Implements", IMPORT: "Import", INHERITS: "Inherits", INPUT: "Input",
	INTERFACE: "Interface", IS: "Is", ISNOT: "IsNot", LET: "Let", LINE: "Line",
	LINEINPUT: "LineInput", LOOP: "Loop", ME: "Me", MOD: "Mod", MYBASE: "MyBase",
	NEW: "New", NEXT: "Next", NOT: "Not", NOTHING: "Nothing", ON: "On",
	OPERATOR: "Operator", OPTION: "Option", OPTIONAL: "Optional", OR: "Or", ORELSE: "OrElse",
	PRESERVE: "Preserve", PRINT: "Print", PROPERTY: "Property", READ: "Read", REDIM: "ReDim",
	RESTORE: "Restore", RETURN: "Return", SELECT: "Select", SHARED: "Shared", STATIC: "Static",
	STEP: "Step", STOP: "Stop", SUB: "Sub", THEN: "Then", THROW: "Throw",
	TO: "To", TRUE: "True", TRY: "Try", TRYCAST: "TryCast", TYPE: "Type",
	TYPEOF: "TypeOf", UNTIL: "Until", WEND: "Wend", WHILE: "While", XOR: "Xor",
}

// CanonicalSpelling returns the display spelling of keyword kind k ("Dim", "End",
// "AndAlso", "ByVal", ...) and false if k is not a keyword.
func CanonicalSpelling(k Kind) (string, bool) {
	if !k.IsKeyword() {
		return "", false
	}
	s, ok := spellings[k]
	return s, ok
}

// Keywords returns every keyword's canonical spelling, sorted case-insensitively.
func Keywords() []string {
	out := make([]string, 0, len(spellings))
	for k := keywordBeg + 1; k < keywordEnd; k++ {
		if s, ok := spellings[k]; ok {
			out = append(out, s)
		}
	}
	sort.Slice(out, func(i, j int) bool { return strings.ToLower(out[i]) < strings.ToLower(out[j]) })
	return out
}
```

- [ ] **Step 6: Lex `:=`, `{` and `}`; braces change the depth**

Edit: `internal/wasbas/lexer/lexer.go`
Old:
```go
// continuations produce no tokens. A NEWLINE token ends each line, except inside
// open parentheses; a block comment that spans lines yields one zero-width NEWLINE.
```
New:
```go
// continuations produce no tokens. A NEWLINE token ends each line, except inside
// open parentheses or braces; a block comment that spans lines yields one
// zero-width NEWLINE.
```

Edit: `internal/wasbas/lexer/lexer.go`
Old:
```go
var twoCharOps = map[string]Kind{"<>": NE, "<=": LE, ">=": GE, "+=": ADDASSIGN, "-=": SUBASSIGN, "*=": MULASSIGN, "/=": DIVASSIGN, "\x5c=": INTDIVASSIGN, "^=": POWASSIGN, "&=": CATASSIGN}
```
New:
```go
var twoCharOps = map[string]Kind{"<>": NE, "<=": LE, ">=": GE, "+=": ADDASSIGN, "-=": SUBASSIGN, "*=": MULASSIGN, "/=": DIVASSIGN, "\x5c=": INTDIVASSIGN, "^=": POWASSIGN, "&=": CATASSIGN, ":=": COLONEQ}
```

Edit: `internal/wasbas/lexer/lexer.go`
Old:
```go
var oneCharOps = map[byte]Kind{'+': PLUS, '-': MINUS, '*': STAR, '/': SLASH, '\x5c': BACKSLASH, '^': CARET, '&': AMP, '=': EQ, '<': LT, '>': GT, '(': LPAREN, ')': RPAREN, ',': COMMA, ';': SEMI, ':': COLON, '.': DOT, '?': PRINT}
```
New:
```go
var oneCharOps = map[byte]Kind{'+': PLUS, '-': MINUS, '*': STAR, '/': SLASH, '\x5c': BACKSLASH, '^': CARET, '&': AMP, '=': EQ, '<': LT, '>': GT, '(': LPAREN, ')': RPAREN, ',': COMMA, ';': SEMI, ':': COLON, '.': DOT, '?': PRINT, '{': LBRACE, '}': RBRACE}
```

Edit: `internal/wasbas/lexer/lexer.go`
Old:
```go
		case LPAREN:
			lx.depth++
		case RPAREN:
```
New:
```go
		case LPAREN, LBRACE:
			lx.depth++
		case RPAREN, RBRACE:
```

- [ ] **Step 7: Run the lexer tests, then the packages that read the keyword list**

```bash
go test ./internal/wasbas/lexer/ -count=1
```
Expected: PASS (`ok  aurago/internal/wasbas/lexer`). `TestKindNames` still holds because `kindNames` ends with the `keywordEnd` entry.

```bash
go test ./internal/wasbas/parser/ ./internal/wasbas/format/ ./internal/wasbas/reference/ -count=1
```
Expected: PASS for all three:
- the parse goldens are unchanged;
- `TestDocumentShape` compares with `lexer.Keywords()`, so it follows the new list;
- no topic example uses a new keyword as a name.

- [ ] **Step 8: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): P4a keywords and the { } := tokens" -- internal/wasbas/lexer/token.go internal/wasbas/lexer/spelling.go internal/wasbas/lexer/lexer.go internal/wasbas/lexer/spelling_test.go internal/wasbas/lexer/p4a_test.go
```
Expected: detect-changes lists the lexer symbols (partial or UNKNOWN is normal for WasBas); the helper prints the new commit on `main`.

### Task A2: AST nodes, `ast.Clone` and `ast.Inspect`

**Files:**
- Modify: `internal/wasbas/ast/ast.go`, `internal/wasbas/ast/expr.go`, `internal/wasbas/ast/stmt.go`, `internal/wasbas/ast/walk.go` (full rewrite), `internal/wasbas/ast/print.go`, `internal/wasbas/lower/lower.go` (change request 3)
- Create: `internal/wasbas/ast/clone.go`
- Test: create `internal/wasbas/ast/clone_test.go`

- [ ] **Step 1: Write the failing test**

File: `internal/wasbas/ast/clone_test.go`
```go
package ast

import (
	"reflect"
	"strings"
	"testing"
)

// p4aFile builds a file with every P4a node: a class with a field, a constant,
// a method that holds a multi-line lambda and a Try, and a Default property; an
// interface; an enum; and a TYPE with a field and an operator. Every node gets
// its own line so that the printed spans tell the nodes apart.
func p4aFile() *File {
	line := 0
	next := func() Base {
		line++
		return b(line, 1, line, 9)
	}
	id := func(name string) *Ident { return &Ident{Base: next(), Name: name} }
	ty := func(name string) *TypeRef { return &TypeRef{Base: next(), Name: id(name)} }

	listType := &TypeRef{Base: next(), Name: id("List"), Args: []*TypeRef{ty("ListArg")}}
	field := &FieldDecl{Base: next(), Mods: Mods{Access: AccessPrivate, ReadOnly: true, Span: next().S}, Name: id("items"), Type: listType}
	limit := &ConstItem{Base: next(), Name: id("Limit"), Value: &IntLit{Base: next(), Value: 3, Text: "3"}}
	konst := &ConstStmt{Base: next(), Mods: Mods{Shared: true, Span: next().S}, Items: []*ConstItem{limit}}
	fnType := &TypeRef{Base: next(), Func: &FuncTypeRef{Base: next(), Params: []*TypeRef{ty("FnArg")}, Result: ty("FnResult")}}
	rest := &Param{Base: next(), Name: id("rest"), ParamArray: true, Type: fnType}
	baseCall := &CallExpr{Base: next(), Fun: &SelectorExpr{Base: next(), X: &MyBaseExpr{Base: next()}, Sel: id("baseCall")}, Args: []Expr{&ArrayLit{Base: next(), Elems: []Expr{id("elem")}}}}
	lambda := &LambdaExpr{Base: next(), Sub: true, Multi: true, Params: []*Param{{Base: next(), Name: id("lamParam")}}, Body: []Stmt{&ExprStmt{Base: next(), X: baseCall}}}
	throw := &ThrowStmt{Base: next(), X: &NewExpr{Base: next(), Type: ty("Oops"), Args: []Expr{&NamedArg{Base: next(), Name: id("code"), Value: id("codeValue")}}}}
	cast := &AssignStmt{Base: next(), Target: id("castTarget"), Op: Assign, Value: &CastExpr{Base: next(), Kind: CastTry, X: id("castValue"), Type: ty("CastType")}}
	catch := &CatchClause{Base: next(), Var: id("e"), Type: ty("Exception"), When: &IsExpr{Base: next(), X: id("isLeft"), Y: &NothingLit{Base: next()}, Not: true}, Body: []Stmt{cast}}
	probe := &AssignStmt{Base: next(), Target: id("flag"), Op: Assign, Value: &TypeOfExpr{Base: next(), X: id("probe"), Type: ty("ProbeType")}}
	loop := &ForEachStmt{Base: next(), Var: id("item"), Type: ty("ItemType"), In: id("source"), Body: []Stmt{probe}, NextVar: id("itemNext")}
	try := &TryStmt{Base: next(), Body: []Stmt{throw}, Catches: []*CatchClause{catch}, Finally: []Stmt{loop}, HasFinally: true}
	run := &ProcDecl{Base: next(), Mods: Mods{Access: AccessPublic, Overridable: true}, Name: id("Run"), Params: []*Param{rest}, Body: []Stmt{&AssignStmt{Base: next(), Target: id("handler"), Op: Assign, Value: lambda}, try}}
	pick := &CallExpr{Base: next(), Fun: &GenericExpr{Base: next(), X: id("Pick"), Args: []*TypeRef{ty("PickArg")}}, Args: []Expr{&MeExpr{Base: next()}}}
	get := &Accessor{Base: next(), Body: []Stmt{&ReturnStmt{Base: next(), Value: pick}}}
	set := &Accessor{Base: next(), Param: &Param{Base: next(), Name: id("value")}, Body: []Stmt{&ThrowStmt{Base: next()}}}
	prop := &PropertyDecl{Base: next(), Mods: Mods{Default: true}, Name: id("Item"), Params: []*Param{{Base: next(), Name: id("index")}}, Type: ty("ItemType2"), Get: get, Set: set}
	class := &ClassDecl{Base: next(), Public: true, MustInherit: true, Name: id("Shape"), TypeParams: []*Ident{id("T")}, Inherits: ty("Base"), Implements: []*TypeRef{ty("IShape")}, Members: []Stmt{field, konst, run, prop}}
	area := &ProcDecl{Base: next(), Function: true, Abstract: true, Name: id("Area"), Result: ty("Double")}
	iface := &InterfaceDecl{Base: next(), Name: id("IShape2"), Members: []Stmt{area}}
	enum := &EnumDecl{Base: next(), Name: id("Kind"), Members: []*EnumMember{{Base: next(), Name: id("Circle"), Value: id("CircleValue")}}}
	plus := &ProcDecl{Base: next(), Function: true, Operator: "+", Name: id("+"), TypeParams: []*Ident{id("U")}}
	vec := &TypeDecl{Base: next(), Name: id("Vec"), Fields: []*FieldDecl{{Base: next(), Name: id("X"), Type: ty("Double2"), Init: id("fieldInit")}}, Members: []Stmt{plus}}
	return &File{Base: next(), Body: []Stmt{class, iface, enum, vec}}
}

func printFile(t *testing.T, f *File) string {
	t.Helper()
	var sb strings.Builder
	if err := Fprint(&sb, f); err != nil {
		t.Fatal(err)
	}
	return sb.String()
}

// TestClone checks Clone on a tree with every P4a node: the copy prints the
// same (spans kept), shares no node with the original, keeps sharing inside
// the tree, and leaves nil and typed nil alone.
func TestClone(t *testing.T) {
	orig := p4aFile()
	dup := Clone(orig).(*File)
	want := printFile(t, orig)
	if got := printFile(t, dup); got != want {
		t.Fatalf("clone prints differently:\n--- clone\n%s--- original\n%s", got, want)
	}
	if !strings.Contains(want, `mods="Private ReadOnly"`) || !strings.Contains(want, "kind=try") || !strings.Contains(want, `operator="+"`) {
		t.Errorf("Fprint lost a new scalar:\n%s", want)
	}
	seen := map[uintptr]bool{}
	Inspect(orig, func(n Node) bool {
		seen[reflect.ValueOf(n).Pointer()] = true
		return true
	})
	Inspect(dup, func(n Node) bool {
		if seen[reflect.ValueOf(n).Pointer()] {
			t.Errorf("the clone shares a %T with the original", n)
		}
		return true
	})
	dup.Body[0].(*ClassDecl).Name.Name = "Changed"
	if got := printFile(t, orig); got != want {
		t.Error("changing the clone changed the original")
	}
	shared := &TypeRef{Base: b(1, 8, 1, 9), Name: &Ident{Base: b(1, 8, 1, 9), Name: "T"}}
	dim := &DimStmt{Base: b(1, 1, 1, 9), Vars: []*DimVar{{Base: b(1, 1, 1, 2), Name: &Ident{Name: "a"}, Type: shared}, {Base: b(1, 3, 1, 9), Name: &Ident{Name: "b"}, Type: shared}}}
	cd := Clone(dim).(*DimStmt)
	if cd.Vars[0].Type != cd.Vars[1].Type || cd.Vars[0].Type == shared {
		t.Error("a TypeRef shared by two DimVars must stay shared inside the clone, and only there")
	}
	if Clone(nil) != nil {
		t.Error("Clone(nil) is not nil")
	}
	var noIdent *Ident
	if got, ok := Clone(noIdent).(*Ident); !ok || got != nil {
		t.Errorf("Clone of a typed nil = %#v", got)
	}
}

// TestInspectP4a checks that Inspect reaches a name inside every new container,
// in source order.
func TestInspectP4a(t *testing.T) {
	var names []string
	Inspect(p4aFile(), func(n Node) bool {
		if id, ok := n.(*Ident); ok {
			names = append(names, id.Name)
		}
		return true
	})
	want := "Shape T Base IShape items List ListArg Limit Run rest FnArg FnResult handler lamParam baseCall elem " +
		"Oops code codeValue e Exception isLeft castTarget castValue CastType item ItemType source flag probe ProbeType itemNext " +
		"Item index ItemType2 Pick PickArg value IShape2 Area Double Kind Circle CircleValue Vec X Double2 fieldInit + U"
	if got := strings.Join(names, " "); got != want {
		t.Errorf("Inspect names =\n%s\nwant\n%s", got, want)
	}
}
```

- [ ] **Step 2: Run the test and see it fail**

```bash
go test ./internal/wasbas/ast/ -run '(?i)(Clone|InspectP4a)' -count=1
```
Expected: FAIL. The package does not compile, for example `undefined: ClassDecl` or `unknown field Mods in struct literal of type FieldDecl`.

- [ ] **Step 3: Impact analysis for the walked, printed and lowered functions**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "Inspect" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "Fprint" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "assignStmtIDs" --direction upstream --repo .
```
Expected: LOW, MEDIUM or UNKNOWN for the WasBas symbols.
- On HIGH or CRITICAL, stop and report.
- On UNKNOWN, confirm with `git grep -n "ast.Inspect(" -- internal/wasbas` (format.go, lower.go, sema/decls.go twice), `git grep -n "ast.Fprint(" -- internal/wasbas` (parser golden test only) and `git grep -n "assignStmtIDs" -- internal/wasbas/lower` (lower.go only). Then continue.

The old nodes keep their visit order and their printed form. The new fields on old nodes are zero in every existing tree, so `Fprint` omits them.

- [ ] **Step 4: Add `Access`, `Mods`, `CastKind` and `BlockTry` to `ast.go`**

Edit: `internal/wasbas/ast/ast.go`
Old:
```go
import (
	"strconv"

	"aurago/internal/wasbas/source"
)
```
New:
```go
import (
	"strconv"
	"strings"

	"aurago/internal/wasbas/source"
)
```

Edit: `internal/wasbas/ast/ast.go`
Old:
```go
	BlockFunction
	BlockSelect
)
```
New:
```go
	BlockFunction
	BlockSelect
	BlockTry
)
```

Edit: `internal/wasbas/ast/ast.go`
Old:
```go
	blockNames    = []string{"", "for", "do", "while", "sub", "function", "select"}
	blockTitles   = []string{"", "For", "Do", "While", "Sub", "Function", "Select"}
)
```
New:
```go
	blockNames    = []string{"", "for", "do", "while", "sub", "function", "select", "try"}
	blockTitles   = []string{"", "For", "Do", "While", "Sub", "Function", "Select", "Try"}
	accessNames   = []string{"default", "public", "private", "protected"}
	accessTitles  = []string{"", "Public", "Private", "Protected"}
	castNames     = []string{"", "direct", "try", "ctype"}
	castTitles    = []string{"", "DirectCast", "TryCast", "CType"}
)
```

Edit: `internal/wasbas/ast/ast.go`
Old:
```go
// Title returns the keyword spelling used in messages ("For", "Function", ...).
func (k BlockKind) Title() string { return enumName(blockTitles, int(k)) }
```
New:
```go
// Title returns the keyword spelling used in messages ("For", "Function", ...).
func (k BlockKind) Title() string { return enumName(blockTitles, int(k)) }

// Access is a member or declaration access modifier (P4a-23). AccessDefault
// means that no modifier was written; sema applies the defaults.
type Access uint8

const (
	AccessDefault Access = iota
	AccessPublic
	AccessPrivate
	AccessProtected
)

// String returns "default", "public", "private" or "protected".
func (a Access) String() string { return enumName(accessNames, int(a)) }

// Title returns the keyword spelling ("Public", "Private", "Protected"), or ""
// for AccessDefault.
func (a Access) Title() string {
	if a == AccessDefault {
		return ""
	}
	return enumName(accessTitles, int(a))
}

// Mods holds the modifier words in front of a Class, Interface or TYPE member.
// Module-level declarations keep using their Public field.
type Mods struct {
	Access       Access
	Shared       bool
	Overridable  bool
	Overrides    bool
	MustOverride bool
	ReadOnly     bool
	Default      bool
	Span         source.Span // the modifier words; empty when none
}

// String lists the set modifiers in canonical order (access, Shared,
// Overridable, Overrides, MustOverride, Default, ReadOnly), separated by
// spaces, or "" when none is set.
func (m Mods) String() string {
	var parts []string
	add := func(on bool, word string) {
		if on {
			parts = append(parts, word)
		}
	}
	add(m.Access != AccessDefault, m.Access.Title())
	add(m.Shared, "Shared")
	add(m.Overridable, "Overridable")
	add(m.Overrides, "Overrides")
	add(m.MustOverride, "MustOverride")
	add(m.Default, "Default")
	add(m.ReadOnly, "ReadOnly")
	return strings.Join(parts, " ")
}

// CastKind is the form of a CastExpr.
type CastKind uint8

const (
	CastDirect CastKind = iota + 1
	CastTry
	CastCType
)

// String returns "direct", "try" or "ctype".
func (k CastKind) String() string { return enumName(castNames, int(k)) }

// Title returns the keyword spelling ("DirectCast", "TryCast", "CType").
func (k CastKind) Title() string { return enumName(castTitles, int(k)) }
```

- [ ] **Step 5: Add the expression nodes to `expr.go`**

Edit: `internal/wasbas/ast/expr.go`
Old:
```go
// CallExpr is f(args) or a(subscripts); sema decides. Fun is an *Ident or a
// *SelectorExpr. Args entries may be nil (omitted).
```
New:
```go
// CallExpr is f(args) or a(subscripts); sema decides. Fun is an *Ident, a
// *SelectorExpr, a *GenericExpr, a *CallExpr or a *MeExpr. Args entries may be
// nil (omitted) or *NamedArg.
```

Edit: `internal/wasbas/ast/expr.go`
Old:
```go
func (*BadExpr) exprNode() {}
```
New:
```go
func (*BadExpr) exprNode() {}

// NewExpr is "New T[(args)]". Args is nil without parentheses and empty for
// "()"; its entries may be *NamedArg.
type NewExpr struct {
	Base
	Type *TypeRef
	Args []Expr
}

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
```

- [ ] **Step 6: Extend the changed nodes and add the declaration and statement nodes in `stmt.go`**

Edit: `internal/wasbas/ast/stmt.go`
Old:
```go
// TypeRef is "As <Name>".
type TypeRef struct {
	Base
	Qual *Ident // module qualifier of "Mod.Type"; nil otherwise
	Name *Ident
}
```
New:
```go
// TypeRef is a type after As or New: "Name", "Mod.Name", "Name(Of A, B)", a
// function type (Func set, Name nil), and with Rank an array type "T()".
type TypeRef struct {
	Base
	Qual *Ident       // module of Mod.Name
	Name *Ident       // nil for a function type
	Args []*TypeRef   // (Of A, B)
	Rank int          // trailing "()" = 1, "(,)" = 2 ...; 0 = not an array type
	Func *FuncTypeRef // Function(...) As R / Sub(...)
}

// FuncTypeRef is "Function(T1, ...) As R" or "Sub(T1, ...)".
type FuncTypeRef struct {
	Base
	Sub    bool
	Params []*TypeRef
	Result *TypeRef // nil for Sub
}
```

Edit: `internal/wasbas/ast/stmt.go`
Old:
```go
type ConstStmt struct {
	Base
	Public bool
	Items  []*ConstItem
}
```
New:
```go
type ConstStmt struct {
	Base
	Public bool
	Items  []*ConstItem
	Mods   Mods // class and TYPE member constants
}
```

Edit: `internal/wasbas/ast/stmt.go`
Old:
```go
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
```
New:
```go
// TypeDecl is Type ... End Type: the fields in Fields; methods, constructors,
// operators, properties and constants in Members (P4a-7).
type TypeDecl struct {
	Base
	Public  bool
	Name    *Ident
	Fields  []*FieldDecl
	Members []Stmt // *ProcDecl, *PropertyDecl, *ConstStmt
}

// FieldDecl is one TYPE or Class field, optionally a fixed array. Init is
// "= x", or the *NewExpr of "As New T(args)" (Type is nil then).
type FieldDecl struct {
	Base
	Mods Mods
	Name *Ident
	Dims []*Bound
	Type *TypeRef
	Init Expr
}
```

Edit: `internal/wasbas/ast/stmt.go`
Old:
```go
// ProcDecl is a Sub or Function. Result is set for Functions only (nil gives
// WB2009 for the function name).
```
New:
```go
// ProcDecl is a Sub or Function. Result is set for Functions only (nil gives
// WB2009 for the function name). Members of a Class, Interface or TYPE carry
// Mods (module-level procedures use Public); a constructor is named "New"; an
// Operator declaration has Function set and Operator equal to Name.Name.
```

Edit: `internal/wasbas/ast/stmt.go`
Old:
```go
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
```
New:
```go
	HeaderSpan source.Span
	EndSpan    source.Span
	Mods       Mods
	TypeParams []*Ident
	Operator   string // canonical spelling ("+", "Mod", "Not", ...); Name holds the same text
	Abstract   bool   // no body: interface member or MustOverride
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
```

Edit: `internal/wasbas/ast/stmt.go`
Old:
```go
func (*BadStmt) stmtNode() {}
```
New:
```go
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
	Public  bool
	Name    *Ident
	Members []Stmt // *ProcDecl and *PropertyDecl with Abstract set
	EndSpan source.Span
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
```

- [ ] **Step 7: Rewrite `walk.go` so `Inspect` visits every new child**

File: `internal/wasbas/ast/walk.go`
```go
package ast

import "reflect"

// Inspect visits n and its children depth-first in source order; f returning
// false skips the children. Nil nodes (also typed nil pointers) are not visited.
// It also descends into Class, Interface and TYPE members, accessors and lambda
// bodies.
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
		each(n.Args, f)
		Inspect(n.Func, f)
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
		each(n.Members, f)
	case *FieldDecl:
		Inspect(n.Name, f)
		each(n.Dims, f)
		Inspect(n.Type, f)
		Inspect(n.Init, f)
	case *ProcDecl:
		Inspect(n.Name, f)
		each(n.TypeParams, f)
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
	default:
		inspectP4a(n, f)
	}
}

// inspectP4a visits the children of the P4a nodes (Part 0 section 5).
func inspectP4a(n Node, f func(Node) bool) {
	switch n := n.(type) {
	case *FuncTypeRef:
		each(n.Params, f)
		Inspect(n.Result, f)
	case *ClassDecl:
		Inspect(n.Name, f)
		each(n.TypeParams, f)
		Inspect(n.Inherits, f)
		each(n.Implements, f)
		each(n.Members, f)
	case *InterfaceDecl:
		Inspect(n.Name, f)
		each(n.Members, f)
	case *EnumDecl:
		Inspect(n.Name, f)
		each(n.Members, f)
	case *EnumMember:
		Inspect(n.Name, f)
		Inspect(n.Value, f)
	case *PropertyDecl:
		Inspect(n.Name, f)
		each(n.Params, f)
		Inspect(n.Type, f)
		Inspect(n.Init, f)
		Inspect(n.Get, f)
		Inspect(n.Set, f)
	case *Accessor:
		Inspect(n.Param, f)
		each(n.Body, f)
	case *ForEachStmt:
		Inspect(n.Var, f)
		Inspect(n.Type, f)
		Inspect(n.In, f)
		each(n.Body, f)
		Inspect(n.NextVar, f)
	case *TryStmt:
		each(n.Body, f)
		each(n.Catches, f)
		each(n.Finally, f)
	case *CatchClause:
		Inspect(n.Var, f)
		Inspect(n.Type, f)
		Inspect(n.When, f)
		each(n.Body, f)
	case *ThrowStmt:
		Inspect(n.X, f)
	case *ExprStmt:
		Inspect(n.X, f)
	case *NewExpr:
		Inspect(n.Type, f)
		each(n.Args, f)
	case *IsExpr:
		Inspect(n.X, f)
		Inspect(n.Y, f)
	case *TypeOfExpr:
		Inspect(n.X, f)
		Inspect(n.Type, f)
	case *CastExpr:
		Inspect(n.X, f)
		Inspect(n.Type, f)
	case *LambdaExpr:
		each(n.Params, f)
		Inspect(n.Result, f)
		Inspect(n.Expr, f)
		each(n.Body, f)
	case *ArrayLit:
		each(n.Elems, f)
	case *GenericExpr:
		Inspect(n.X, f)
		each(n.Args, f)
	case *NamedArg:
		Inspect(n.Name, f)
		Inspect(n.Value, f)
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
```

- [ ] **Step 8: Print `Mods` as one scalar in `print.go`**

Without this step, `Fprint` panics on a `Mods` field: it is a struct, so it is treated as a child and `IsNil` is called on it.

Edit: `internal/wasbas/ast/print.go`
Old:
```go
//   - extra span fields (OpSpan, HeaderSpan, EndSpan) and File.Source are not printed.
```
New:
```go
//   - a Mods field is one scalar mods="Public Shared" (Mods.String, quoted with
//     %q), omitted when no modifier is set;
//   - extra span fields (OpSpan, HeaderSpan, EndSpan, FinallySpan) and File.Source
//     are not printed.
```

Edit: `internal/wasbas/ast/print.go`
Old:
```go
	fileType = reflect.TypeOf((*source.File)(nil))
)
```
New:
```go
	fileType = reflect.TypeOf((*source.File)(nil))
	modsType = reflect.TypeOf(Mods{})
)
```

Edit: `internal/wasbas/ast/print.go`
Old:
```go
		fv := e.Field(i)
		if text, ok := scalarText(fv); ok {
```
New:
```go
		fv := e.Field(i)
		if sf.Type == modsType {
			if m := fv.Interface().(Mods).String(); m != "" {
				fmt.Fprintf(&head, " %s=%q", lowerFirst(sf.Name), m)
			}
			continue
		}
		if text, ok := scalarText(fv); ok {
```

- [ ] **Step 9: Create `clone.go`**

File: `internal/wasbas/ast/clone.go`
```go
package ast

import "reflect"

// Clone returns a deep copy of n (Part 0 section 5). Every node reachable from
// n is copied with its spans; nil and typed nil pointers are returned as they
// are. Pointers shared inside the tree (the TypeRef that "Dim a, b As T" gives
// both names) stay shared inside the copy, and nothing is shared with the
// original. Values outside package ast that nodes point to, such as
// File.Source, are shared.
func Clone(n Node) Node {
	if isNil(n) {
		return n
	}
	c := cloner{memo: map[cloneKey]reflect.Value{}}
	return c.value(reflect.ValueOf(n)).Interface().(Node)
}

// astPkg is the import path of package ast; only its types are copied.
var astPkg = reflect.TypeOf(Base{}).PkgPath()

// cloneKey identifies one original node pointer.
type cloneKey struct {
	t reflect.Type
	p uintptr
}

// cloner copies values; memo maps an original node pointer to its copy.
type cloner struct{ memo map[cloneKey]reflect.Value }

func (c *cloner) value(v reflect.Value) reflect.Value {
	switch v.Kind() {
	case reflect.Pointer:
		if v.IsNil() || v.Type().Elem().PkgPath() != astPkg {
			return v
		}
		k := cloneKey{t: v.Type(), p: v.Pointer()}
		if dup, ok := c.memo[k]; ok {
			return dup
		}
		dup := reflect.New(v.Type().Elem())
		c.memo[k] = dup
		dup.Elem().Set(c.value(v.Elem()))
		return dup
	case reflect.Interface:
		if v.IsNil() {
			return v
		}
		dup := reflect.New(v.Type()).Elem()
		dup.Set(c.value(v.Elem()))
		return dup
	case reflect.Slice:
		if v.IsNil() {
			return v
		}
		dup := reflect.MakeSlice(v.Type(), v.Len(), v.Len())
		for i := 0; i < v.Len(); i++ {
			dup.Index(i).Set(c.value(v.Index(i)))
		}
		return dup
	case reflect.Struct:
		if v.Type().PkgPath() != astPkg {
			return v
		}
		dup := reflect.New(v.Type()).Elem()
		for i := 0; i < v.NumField(); i++ {
			dup.Field(i).Set(c.value(v.Field(i)))
		}
		return dup
	}
	return v
}
```

- [ ] **Step 10: Keep statement ids stable in `lower.assignStmtIDs` (change request 3)**

`FieldDecl` now implements `ast.Stmt`, and `Inspect` already visits TYPE fields. Without this edit every program with a TYPE would get extra statement ids, which changes the IR and L2 goldens.

Edit: `internal/wasbas/lower/lower.go`
Old:
```go
		case *ast.ProcDecl, *ast.TypeDecl, *ast.LabelStmt, *ast.DataStmt, *ast.OptionStmt, *ast.ConstStmt, *ast.BadStmt, *ast.ImportStmt:
```
New:
```go
		case *ast.ProcDecl, *ast.TypeDecl, *ast.LabelStmt, *ast.DataStmt, *ast.OptionStmt, *ast.ConstStmt, *ast.BadStmt, *ast.ImportStmt,
			*ast.FieldDecl, *ast.ClassDecl, *ast.InterfaceDecl, *ast.EnumDecl, *ast.PropertyDecl:
```

- [ ] **Step 11: Run the AST tests, the packages that read the AST, and the format checks**

```bash
go test ./internal/wasbas/ast/ -count=1
```
Expected: PASS. This covers `TestClone`, `TestInspectP4a`, and the unchanged `TestFprint`, `TestFprintScalars` and `TestInspectOrderAndSkip`.

```bash
go build ./internal/wasbas/... && go test ./internal/wasbas/parser/ ./internal/wasbas/format/ ./internal/wasbas/lower/ -count=1
```
Expected: the build succeeds and all three packages pass:
- the parse goldens are byte-identical, because the zero values of the new fields are not printed;
- the IR goldens are unchanged.

```bash
gofmt -l internal/wasbas/ast internal/wasbas/lower && go vet ./internal/wasbas/ast/ ./internal/wasbas/lower/
```
Expected: no output.

- [ ] **Step 12: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): P4a AST nodes, ast.Clone and Inspect over the new nodes" -- internal/wasbas/ast/ast.go internal/wasbas/ast/expr.go internal/wasbas/ast/stmt.go internal/wasbas/ast/walk.go internal/wasbas/ast/print.go internal/wasbas/ast/clone.go internal/wasbas/ast/clone_test.go internal/wasbas/lower/lower.go
```
Expected: detect-changes lists the ast symbols and `assignStmtIDs` (partial or UNKNOWN is normal for WasBas); the helper prints the new commit on `main`.

### Task A3: Declarations: classes, interfaces, enums, TYPE members, properties, operators, type syntax

**Precondition:** Part B task B0 must already be applied. A3 reports WB1031, and `diag.New` panics on a code that is not in the catalog. It also panics on an argument name the catalog entry does not declare (`member`, `container`).

**Files:**
- Create: `internal/wasbas/parser/class.go` (about 470 lines), `internal/wasbas/parser/typeref.go`, `internal/wasbas/parser/unsupported.go`
- Modify: `internal/wasbas/parser/parser.go`, `internal/wasbas/parser/stmt.go`, `internal/wasbas/parser/decl.go`
- Test: modify `internal/wasbas/parser/decl_test.go`; create `internal/wasbas/testdata/parse/p4a_class.bas` and the generated `internal/wasbas/testdata/parse/p4a_class.ast`

Notes on behaviour:
- **Init order.** Go runs the `init()` functions of a package in file-name order. So `class.go` registers `CLASS`, `INTERFACE`, `ENUM`, `PROPERTY`, `OPERATOR`, `INHERITS` and `IMPLEMENTS` before `stmt.go` runs. `stmt.go` must therefore stop mapping `CLASS` and `ENUM` to `parseUnsupported`; otherwise it would overwrite them. `TRY` stays unsupported until A4.
- **Old programs parse as before:**
  - TYPE fields still go through `parseField`.
  - Outside a member list, `closesOuter` still stops a procedure body only at `Sub`/`Function`.
  - `parseTypeRef` gives the same spans for `Name` and `Mod.Name`.
- **Sema.** After A3, sema reports WB9001 `no checker for *ast.ClassDecl` (and the same for InterfaceDecl and EnumDecl) for programs that use the new declarations (contract C8).

- [ ] **Step 1: Check that B0 is applied**

```bash
git grep -n -e '"WB1031"' -e '"WB1032"' -- internal/wasbas/diag/catalog.go
```
Expected: two `entry(...)` lines with the templates `'{member}' is not allowed in {container}` and `A positional argument cannot follow a named argument`. If there is no output, stop and report that B0 is missing.

- [ ] **Step 2: Write the failing tests**

Edit: `internal/wasbas/parser/decl_test.go`
Old:
```go
		{"Sub S\nOption Explicit\nEnd Sub", "WB1026@2:1"},
	}
```
New:
```go
		{"Sub S\nOption Explicit\nEnd Sub", "WB1026@2:1"},
		{"Class C\n  Sub M()\nEnd Class", "WB1013@2:3"},
		{"Class C\n  Dim x As Integer\n", "WB1013@1:1"},
		{"Interface I\n  Public Sub M()\nEnd Interface", "WB1031@2:3"},
		{"Sub S\n  Class C\n  End Class\nEnd Sub", "WB1019@2:3"},
		{"Enum E\n  A\n  Print 1\nEnd Enum", "WB1031@3:3"},
		{"MustInherit Interface I\nEnd Interface", "WB1031@1:1"},
		{"Class C\n  Print 1\n  Inherits B\nEnd Class", "WB1031@2:3 WB1031@3:3"},
		{"Class C\n  Sub M(Of T)()\n  End Sub\nEnd Class", "WB1031@2:9"},
		{"Class C\n  Property P As Integer\n    Get\n      Return 1\n    End Get\n    Get\n      Return 2\n    End Get\n  End Property\nEnd Class", "WB1031@6:5"},
		{"Sub New()\nEnd Sub", "WB1031@1:1"},
		{"Property P As Integer\nOperator +(a As Integer) As Integer\n  Return a\nEnd Operator", "WB1031@1:1 WB1031@2:1"},
		{"Friend Sub S()\nEnd Sub", "WB4001@1:1"},
		{"With x\n  y = 1\nEnd With", "WB4001@1:1 WB4001@3:1"},
		{"Sub T() Handles a.b\nEnd Sub", "WB4001@1:9"},
	}
```

Edit: `internal/wasbas/parser/decl_test.go`
Old:
```go
	_, ds = parse("Type T\n  x\nEnd Type")
	if ds[0].Message != "TYPE field 'x' needs 'As <type>'" {
		t.Errorf("WB1029 message = %q", ds[0].Message)
	}
}
```
New:
```go
	_, ds = parse("Type T\n  x\nEnd Type")
	if ds[0].Message != "TYPE field 'x' needs 'As <type>'" {
		t.Errorf("WB1029 message = %q", ds[0].Message)
	}
	msgs := []struct{ src, want string }{
		{"Sub New()\nEnd Sub", "'Sub New' is not allowed in a module"},
		{"Class C\n  Implements I\n  Inherits B\nEnd Class", "'Inherits' is not allowed in Class 'C' after Implements"},
		{"End Using", "'End Using' is not supported in this version of WasBas"},
	}
	for _, c := range msgs {
		_, ds := parse(c.src)
		if len(ds) != 1 || ds[0].Message != c.want {
			t.Errorf("%q: %+v, want %q", c.src, ds, c.want)
		}
	}
}
```

The parse golden is the input below. Its `.ast` is generated in Step 10.

File: `internal/wasbas/testdata/parse/p4a_class.bas`
```basic
' P4a declarations: interface, enum, classes, TYPE members, generics
Interface IShape
    Function Area() As Double
    ReadOnly Property Name As String
End Interface

Public Enum Kind
    Round
    Square = 5
    Other
End Enum

Public MustInherit Class Shape
    Implements IShape
    Protected Id As Integer
    Public Shared Count As Integer = 0
    Dim Tags() As String
    Const Limit = 10

    Sub New(newId As Integer)
        Id = newId
        Count += 1
    End Sub

    Public MustOverride Function Area() As Double

    Public Overridable ReadOnly Property Name As String
        Get
            Return "shape"
        End Get
    End Property

    Default Property Item(i As Integer) As String
        Get
            Return Tags(i)
        End Get
        Set(value As String)
            Tags(i) = value
        End Set
    End Property

    Property Size As Integer = 3
End Class

Class Pair(Of A, B)
    Inherits Shape
    Public First As A
    Public Second As List(Of B)
    Private Handler As Function(A, B) As Boolean
    Public Overrides Function Area() As Double
        Return 0
    End Function
End Class

Type Vec
    X As Double
    Sub New(x0 As Double)
        X = x0
    End Sub
    Operator -(a As Vec) As Vec
        Return Vec(-a.X)
    End Operator
End Type

Function Pick(Of T)(a As T, ParamArray rest() As T) As T()
    Return rest
End Function
```

- [ ] **Step 3: Run the tests and see them fail**

```bash
go test ./internal/wasbas/parser/ -run '(?i)(DeclarationErrors|ParseGoldens)' -count=1
```
Expected: FAIL.
- `TestDeclarationErrors` reports the new rows, for example `"Class C\n  Sub M()\nEnd Class": diagnostics "WB4001@1:1 ..."`, plus the three message checks.
- `TestParseGoldens/p4a_class` cannot open `p4a_class.ast`.

- [ ] **Step 4: Impact analysis for the parser functions this task changes**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "closer" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "closesOuter" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "push" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "parseSimple" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "singleLineForbidden" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "parseEnd" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "parseUnsupported" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "parseTypeRef" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "parseTypeDecl" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "parseProc" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "parseParam" --direction upstream --repo .
```
Expected: LOW, MEDIUM or UNKNOWN.
- All of these are unexported, so every caller is in `internal/wasbas/parser`.
- `closer` and `closesOuter` feed every block parser, so MEDIUM is likely there.
- `closer` and `push` can also match symbols in other languages. Read the entry for `internal/wasbas/parser/parser.go`.
- On HIGH or CRITICAL, stop and report.
- On UNKNOWN, confirm with `git grep -n -e "closer()" -e "closesOuter()" -e "\.push(" -e "parseSimple()" -e "singleLineForbidden(" -e "parseEnd" -e "parseUnsupported" -e "parseTypeRef()" -e "parseTypeDecl" -e "parseProc" -e "parseParam()" -- internal/wasbas`. Every hit must be in `internal/wasbas/parser`. Then continue.

- [ ] **Step 5: Create `typeref.go` (type syntax and `(Of …)`)**

File: `internal/wasbas/parser/typeref.go`
```go
package parser

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/lexer"
)

// typeRef parses the type syntax of Part 0 section 4.8: Name, Mod.Name,
// Name(Of A, ...), Function(T, ...) As R and Sub(T, ...); with rank also a
// trailing "()" or "(,)" (an array type). New, TypeOf, Inherits and Implements
// take no rank. It returns nil after an error. Nested types count against the
// expression depth limit.
func (p *parser) typeRef(rank bool) *ast.TypeRef {
	p.exprDepth++
	defer func() { p.exprDepth-- }()
	t := p.cur()
	if p.exprDepth > MaxExprDepth {
		p.limit(t.Span, "WB5002", MaxExprDepth)
		p.skipToEOS()
		return nil
	}
	tr := &ast.TypeRef{}
	switch t.Kind {
	case lexer.FUNCTION, lexer.SUB:
		tr.Func = p.parseFuncType()
	case lexer.IDENT:
		tr.Name = p.ident()
		if p.kind() == lexer.DOT && p.peekKind(1) == lexer.IDENT {
			p.next()
			tr.Qual, tr.Name = tr.Name, p.ident()
		}
		if p.ofAhead() {
			tr.Args = p.parseTypeArgs()
		}
	default:
		p.expect(lexer.IDENT, "type name")
		return nil
	}
	if rank && p.kind() == lexer.LPAREN && (p.peekKind(1) == lexer.RPAREN || p.peekKind(1) == lexer.COMMA) {
		p.next()
		tr.Rank = 1
		for p.got(lexer.COMMA) {
			tr.Rank++
		}
		p.expect(lexer.RPAREN, "')'")
	}
	tr.S = p.span(t.Span.Start)
	return tr
}

// parseFuncType parses "Function(T1, ...) As R" or "Sub(T1, ...)".
func (p *parser) parseFuncType() *ast.FuncTypeRef {
	t := p.next()
	ft := &ast.FuncTypeRef{Sub: t.Kind == lexer.SUB}
	if _, ok := p.expect(lexer.LPAREN, "'('"); ok && !p.got(lexer.RPAREN) {
		for {
			if tr := p.typeRef(true); tr != nil {
				ft.Params = append(ft.Params, tr)
			}
			if !p.got(lexer.COMMA) {
				break
			}
		}
		p.expect(lexer.RPAREN, "',' or ')'")
	}
	if !ft.Sub {
		if _, ok := p.expect(lexer.AS, "'As'"); ok {
			ft.Result = p.typeRef(true)
		}
	}
	ft.S = p.span(t.Span.Start)
	return ft
}

// ofAhead reports "(" followed by the word Of and a type or name: the start of
// "(Of ...)". A parameter named Of ("(Of As Integer)") is not matched.
func (p *parser) ofAhead() bool {
	if p.kind() != lexer.LPAREN || !isWord(p.toks[p.pos+1], "of") {
		return false
	}
	switch p.peekKind(2) {
	case lexer.IDENT, lexer.FUNCTION, lexer.SUB:
		return true
	}
	return false
}

// parseTypeArgs parses "(Of T1, T2)" after a type name; ofAhead holds.
func (p *parser) parseTypeArgs() []*ast.TypeRef {
	p.next()
	p.next()
	var args []*ast.TypeRef
	for {
		if tr := p.typeRef(true); tr != nil {
			args = append(args, tr)
		}
		if !p.got(lexer.COMMA) {
			break
		}
	}
	p.expect(lexer.RPAREN, "',' or ')'")
	return args
}

// parseTypeParams parses "(Of A, B)" after a Class or procedure name; ofAhead
// holds.
func (p *parser) parseTypeParams() []*ast.Ident {
	p.next()
	p.next()
	var params []*ast.Ident
	for {
		if p.kind() != lexer.IDENT {
			p.expect(lexer.IDENT, "type parameter")
			break
		}
		params = append(params, p.ident())
		if !p.got(lexer.COMMA) {
			break
		}
	}
	p.expect(lexer.RPAREN, "',' or ')'")
	return params
}
```

- [ ] **Step 6: Create `unsupported.go` (the section 4.1 WB4001 words)**

File: `internal/wasbas/parser/unsupported.go`
```go
package parser

import (
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/lexer"
)

// unsupportedWords maps the lower-case words of Part 0 section 4.1 to the
// feature name of their WB4001 diagnostic. They stay identifiers.
var unsupportedWords = map[string]string{
	"addressof": "AddressOf", "event": "Event", "raiseevent": "RaiseEvent", "withevents": "WithEvents",
	"handles": "Handles", "structure": "Structure", "module": "Module", "namespace": "Namespace",
	"with": "With", "using": "Using", "synclock": "SyncLock", "friend": "Friend",
	"shadows": "Shadows", "overloads": "Overloads", "writeonly": "WriteOnly", "notoverridable": "NotOverridable",
}

// unsupportedMods are the section 4.1 words that are modifiers: after WB4001
// the rest of the statement is parsed.
var unsupportedMods = map[string]bool{"friend": true, "shadows": true, "overloads": true, "writeonly": true, "notoverridable": true}

// unsupportedAt returns the WB4001 feature name when the current token is a
// section 4.1 word that starts a statement. The word must have no type suffix,
// and the next token must not be an assignment operator, "(", ".", ":=" or
// the end of the statement, so a variable or procedure with that name still
// works. modifier reports Friend, Shadows, Overloads, WriteOnly and
// NotOverridable.
func (p *parser) unsupportedAt() (feature string, modifier bool) {
	t := p.cur()
	if t.Kind != lexer.IDENT || t.Suffix != 0 {
		return "", false
	}
	word := strings.ToLower(t.Text)
	if feature = unsupportedWords[word]; feature == "" {
		return "", false
	}
	next := p.peekKind(1)
	if _, assign := assignOp(next); assign || next == lexer.LPAREN || next == lexer.DOT || next == lexer.COLONEQ || p.eosAt(1) {
		return "", false
	}
	return feature, unsupportedMods[word]
}

// unsupportedWord handles a section 4.1 word at the start of a statement. It
// reports WB4001. Then a modifier word is skipped and the rest is parsed as a
// statement; any other word skips the statement.
func (p *parser) unsupportedWord() (ast.Stmt, bool) {
	feature, modifier := p.unsupportedAt()
	if feature == "" {
		return nil, false
	}
	t := p.next()
	p.errorAt(t.Span, "WB4001", "feature", feature)
	if modifier {
		return p.parseStmt(), true
	}
	p.skipToEOS()
	return p.bad(t), true
}

// handles reports "Handles ..." after a procedure header (WB4001) and skips it.
func (p *parser) handles() {
	if t := p.cur(); isWord(t, "handles") {
		p.errorAt(t.Span, "WB4001", "feature", "Handles")
		p.skipToEOS()
	}
}

// endFeature returns "With", "Using", "SyncLock", "Structure", "Module" or
// "Namespace" when the current token (after End) is that word and ends the
// statement; "" otherwise.
func (p *parser) endFeature() string {
	t := p.cur()
	if t.Kind != lexer.IDENT || t.Suffix != 0 || !p.eosAt(1) {
		return ""
	}
	switch word := strings.ToLower(t.Text); word {
	case "with", "using", "synclock", "structure", "module", "namespace":
		return unsupportedWords[word]
	}
	return ""
}

// eosAt reports whether the token n places ahead ends the statement (isEOS).
func (p *parser) eosAt(n int) bool {
	switch p.peekKind(n) {
	case lexer.NEWLINE, lexer.COLON, lexer.EOF:
		return true
	case lexer.ELSE:
		return p.singleLine > 0
	}
	return false
}
```

- [ ] **Step 7: Create `class.go` (Class, Interface, Enum, member lists, properties, operators)**

File: `internal/wasbas/parser/class.go`
```go
package parser

import (
	"strconv"
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/lexer"
	"aurago/internal/wasbas/source"
)

func init() {
	stmtParsers[lexer.CLASS] = parseContainer
	stmtParsers[lexer.INTERFACE] = parseContainer
	stmtParsers[lexer.ENUM] = parseContainer
	for _, k := range []lexer.Kind{lexer.PROPERTY, lexer.OPERATOR, lexer.INHERITS, lexer.IMPLEMENTS} {
		stmtParsers[k] = parseStrayMember
	}
}

// modWords maps the lower-case member modifier words (Part 0 section 4.2) to
// their spelling in messages; "shared" is the SHARED keyword.
var modWords = map[string]string{
	"public": "Public", "private": "Private", "protected": "Protected", "shared": "Shared",
	"overridable": "Overridable", "overrides": "Overrides", "mustoverride": "MustOverride",
	"readonly": "ReadOnly", "default": "Default", "mustinherit": "MustInherit", "notinheritable": "NotInheritable",
}

// declWords are the modifier words in front of Class, Interface and Enum.
var declWords = map[string]bool{"public": true, "private": true, "mustinherit": true, "notinheritable": true}

// Member list states: Inherits and Implements come before every member.
const (
	stateStart = iota
	stateInherits
	stateImplements
	stateMembers
)

// declHead holds the modifier words in front of a Class, Interface or Enum;
// start is the first word, or the keyword when there is none.
type declHead struct {
	start          source.Pos
	public         bool
	mustInherit    bool
	notInheritable bool
}

// memberList collects the members of a Class, Interface or TYPE. kind is the
// block name of the End line ("Class", "Interface", "Type") and title the
// WB1031 container text ("Class 'C'"). class takes the Inherits and Implements
// clauses, typ the TYPE fields; state tracks the clause order.
type memberList struct {
	kind    string
	title   string
	class   *ast.ClassDecl
	typ     *ast.TypeDecl
	state   int
	members []ast.Stmt
}

func (ml *memberList) add(s ast.Stmt) { ml.members = append(ml.members, s) }

// parseContainer parses a Class, Interface or Enum without modifier words.
func parseContainer(p *parser) ast.Stmt {
	return p.containerDecl(declHead{start: p.cur().Span.Start})
}

// parseDeclMods parses "[Public|Private] [MustInherit|NotInheritable]" in front
// of Class, Interface or Enum. Like parseModifier it claims the statement only
// when the words are followed by one of these keywords. MustInherit and
// NotInheritable in front of an Interface or Enum are WB1031.
func (p *parser) parseDeclMods() (ast.Stmt, bool) {
	i := p.pos
	for p.toks[i].Kind == lexer.IDENT && p.toks[i].Suffix == 0 && declWords[strings.ToLower(p.toks[i].Text)] {
		i++
	}
	kw := p.toks[i]
	if i == p.pos || (kw.Kind != lexer.CLASS && kw.Kind != lexer.INTERFACE && kw.Kind != lexer.ENUM) {
		return nil, false
	}
	h := declHead{start: p.cur().Span.Start}
	for p.pos < i {
		w := p.next()
		switch word := strings.ToLower(w.Text); {
		case word == "public":
			h.public = true
		case word == "private":
			// the default
		case kw.Kind != lexer.CLASS:
			container := "an Interface"
			if kw.Kind == lexer.ENUM {
				container = "an Enum"
			}
			p.errorAt(w.Span, "WB1031", "member", modWords[word], "container", container)
		case word == "mustinherit":
			h.mustInherit = true
		default:
			h.notInheritable = true
		}
	}
	return p.containerDecl(h), true
}

// containerDecl parses a Class, Interface or Enum whose modifier words h holds;
// the current token is the keyword. It returns nil for a nested declaration.
func (p *parser) containerDecl(h declHead) ast.Stmt {
	switch p.kind() {
	case lexer.INTERFACE:
		return p.interfaceDecl(h)
	case lexer.ENUM:
		return p.enumDecl(h)
	}
	return p.classDecl(h)
}

// blockedDecl reports a Class, Interface or Enum inside a procedure, block or
// member list (WB1019 at its keyword t) and returns true; the caller parses the
// declaration and drops it.
func (p *parser) blockedDecl(t lexer.Token) bool {
	if p.proc == nil && len(p.open) == 0 {
		return false
	}
	p.errorAt(t.Span, "WB1019", "kind", tokenWord(t))
	return true
}

// classDecl parses a Class from its keyword: the name, "(Of A, B)", then the
// member list up to End Class.
func (p *parser) classDecl(h declHead) ast.Stmt {
	t := p.next()
	nested := p.blockedDecl(t)
	d := &ast.ClassDecl{Public: h.public, MustInherit: h.mustInherit, NotInheritable: h.notInheritable, Name: p.declName("Class")}
	if p.ofAhead() {
		d.TypeParams = p.parseTypeParams()
	}
	p.endStmt()
	ml := &memberList{kind: "Class", title: declTitle("Class", d.Name), class: d}
	d.EndSpan = p.parseMembers(t, ml)
	d.Members = ml.members
	d.S = p.span(h.start)
	if nested {
		return nil
	}
	return d
}

// interfaceDecl parses an Interface from its keyword: abstract Sub, Function
// and Property headers up to End Interface.
func (p *parser) interfaceDecl(h declHead) ast.Stmt {
	t := p.next()
	nested := p.blockedDecl(t)
	d := &ast.InterfaceDecl{Public: h.public, Name: p.declName("Interface")}
	p.endStmt()
	ml := &memberList{kind: "Interface", title: declTitle("Interface", d.Name)}
	d.EndSpan = p.parseMembers(t, ml)
	d.Members = ml.members
	d.S = p.span(h.start)
	if nested {
		return nil
	}
	return d
}

// enumDecl parses an Enum from its keyword: one "Name [= value]" per line up
// to End Enum; any other line is WB1031.
func (p *parser) enumDecl(h declHead) ast.Stmt {
	t := p.next()
	nested := p.blockedDecl(t)
	d := &ast.EnumDecl{Public: h.public, Name: p.declName("Enum")}
	p.endStmt()
	title := declTitle("Enum", d.Name)
	if !p.push("Enum", 0, t.Span) {
		return nil
	}
	for {
		for p.kind() == lexer.NEWLINE || p.kind() == lexer.COLON {
			p.next()
		}
		if p.kind() == lexer.EOF || p.closesOuter() {
			break
		}
		m := p.cur()
		if name := p.closer(); name != "" {
			p.strayCloser(name)
			continue
		}
		if m.Kind != lexer.IDENT {
			p.errorAt(m.Span, "WB1031", "member", tokenWord(m), "container", title)
			p.skipToEOS()
			continue
		}
		em := &ast.EnumMember{Name: p.ident()}
		if p.got(lexer.EQ) {
			em.Value = p.parseExpr()
		}
		em.S = p.span(m.Span.Start)
		d.Members = append(d.Members, em)
		p.endStmt()
	}
	d.EndSpan = p.endBlock(t, "Enum")
	p.pop()
	d.S = p.span(h.start)
	if nested {
		return nil
	}
	return d
}

// parseMembers parses the member lines of a Class, Interface or TYPE through
// its End line. It returns the span of that line; when the line is missing it
// reports WB1013 at the opener and returns an empty span. A member body ends at
// its own End, at the container's End or at the next member header
// (closesOuter).
func (p *parser) parseMembers(opener lexer.Token, ml *memberList) source.Span {
	container, proc := p.container, p.proc
	p.container, p.proc = ml.title, nil
	defer func() { p.container, p.proc = container, proc }()
	if !p.push(ml.kind, 0, opener.Span) {
		return source.Span{}
	}
	for {
		for p.kind() == lexer.NEWLINE || p.kind() == lexer.COLON {
			p.next()
		}
		if p.kind() == lexer.EOF || p.closesOuter() {
			break
		}
		start := p.pos
		p.member(ml)
		if p.pos == start || p.toks[p.pos-1].Kind != lexer.NEWLINE {
			p.endStmt()
		}
		if p.pos == start {
			p.next()
		}
	}
	end := p.endBlock(opener, ml.kind)
	p.pop()
	return end
}

// member parses one line of a member list and adds the member to ml. A line
// that is not a member of this container is reported and dropped.
func (p *parser) member(ml *memberList) {
	t := p.cur()
	if name := p.closer(); name != "" {
		p.strayCloser(name)
		return
	}
	switch t.Kind {
	case lexer.INHERITS, lexer.IMPLEMENTS:
		p.headerClause(ml)
		return
	case lexer.METACMD:
		p.parseStmt()
		return
	}
	ml.state = stateMembers
	if feature, modifier := p.unsupportedAt(); feature != "" && !modifier {
		p.errorAt(t.Span, "WB4001", "feature", feature)
		p.skipToEOS()
		return
	}
	mods := p.parseMods(ml)
	k := p.cur()
	iface := ml.kind == "Interface"
	switch {
	case k.Kind == lexer.SUB || k.Kind == lexer.FUNCTION:
		p.memberProc(ml, mods, t.Span.Start)
	case k.Kind == lexer.DIM || k.Kind == lexer.IDENT:
		p.memberFields(ml, mods)
	case k.Kind == lexer.PROPERTY:
		d := p.parseProperty(mods, iface || mods.MustOverride)
		d.S.Start = t.Span.Start
		ml.add(d)
	case k.Kind == lexer.OPERATOR && !iface:
		d := p.parseOperator(mods)
		d.S.Start = t.Span.Start
		ml.add(d)
	case k.Kind == lexer.CONST && !iface:
		c := parseConst(p).(*ast.ConstStmt)
		c.Mods, c.S.Start = mods, t.Span.Start
		ml.add(c)
	default:
		p.errorAt(k.Span, "WB1031", "member", tokenWord(k), "container", ml.title)
		p.parseStmt()
	}
}

// headerClause parses "Inherits T" or "Implements I1, I2". Only a Class takes
// them, and only before its members, with Inherits at most once and before
// Implements. A misplaced clause is WB1031 and dropped.
func (p *parser) headerClause(ml *memberList) {
	t := p.next()
	inherits := t.Kind == lexer.INHERITS
	var misplaced string
	switch {
	case ml.class == nil:
		misplaced = ml.title
	case ml.state == stateMembers:
		misplaced = ml.title + " after its members"
	case inherits && ml.state == stateInherits:
		misplaced = ml.title + " more than once"
	case inherits && ml.state == stateImplements:
		misplaced = ml.title + " after Implements"
	}
	var types []*ast.TypeRef
	for {
		if tr := p.typeRef(false); tr != nil {
			types = append(types, tr)
		}
		if inherits || !p.got(lexer.COMMA) {
			break
		}
	}
	switch {
	case misplaced != "":
		p.errorAt(t.Span, "WB1031", "member", tokenWord(t), "container", misplaced)
	case inherits:
		ml.state = stateInherits
		if len(types) > 0 {
			ml.class.Inherits = types[0]
		}
	default:
		ml.state = stateImplements
		ml.class.Implements = append(ml.class.Implements, types...)
	}
}

// parseMods parses the modifier words in front of a member. A word counts only
// when the next token can continue a member header (modAhead), so a field
// named Default stays a field. Section 4.1 modifiers are WB4001 and
// MustInherit/NotInheritable WB1031; both are skipped. In an Interface only
// ReadOnly in front of Property is allowed. Any other word there is WB1031 at
// the first such word, and the member is kept without it.
func (p *parser) parseMods(ml *memberList) ast.Mods {
	var m ast.Mods
	var kept []lexer.Token
	start := p.cur().Span.Start
	for p.modAhead() {
		t := p.next()
		word := strings.ToLower(t.Text)
		switch word {
		case "public":
			m.Access = ast.AccessPublic
		case "private":
			m.Access = ast.AccessPrivate
		case "protected":
			m.Access = ast.AccessProtected
		case "shared":
			m.Shared = true
		case "overridable":
			m.Overridable = true
		case "overrides":
			m.Overrides = true
		case "mustoverride":
			m.MustOverride = true
		case "readonly":
			m.ReadOnly = true
		case "default":
			m.Default = true
		case "mustinherit", "notinheritable":
			p.errorAt(t.Span, "WB1031", "member", modWords[word], "container", ml.title)
			continue
		default:
			p.errorAt(t.Span, "WB4001", "feature", unsupportedWords[word])
			continue
		}
		kept = append(kept, t)
	}
	if p.cur().Span.Start.Offset != start.Offset {
		m.Span = p.span(start)
	}
	if ml.kind == "Interface" {
		property := p.kind() == lexer.PROPERTY
		for _, t := range kept {
			if !property || !strings.EqualFold(t.Text, "readonly") {
				p.errorAt(t.Span, "WB1031", "member", modWords[strings.ToLower(t.Text)], "container", ml.title)
				break
			}
		}
		m = ast.Mods{ReadOnly: m.ReadOnly && property, Span: m.Span}
	}
	return m
}

// memberProc parses a Sub or Function member. Interface members and
// MustOverride methods are headers only; Sub New in an Interface is WB1031 and
// dropped.
func (p *parser) memberProc(ml *memberList, mods ast.Mods, start source.Pos) {
	iface := ml.kind == "Interface"
	if iface && p.kind() == lexer.SUB && p.peekKind(1) == lexer.NEW {
		p.errorAt(p.cur().Span, "WB1031", "member", "Sub New", "container", ml.title)
		p.procDecl(true)
		return
	}
	d := p.procDecl(iface || mods.MustOverride)
	d.Mods = mods
	d.S.Start = start
	ml.add(d)
}

// memberFields parses a field line.
//   - A Class takes "[Dim [Shared]] a[(dims)|()] [As T] [= x], b ..." with one
//     FieldDecl per name. A later As T is shared as in Dim, and "a()" gives a
//     copy of T with Rank.
//   - A TYPE takes the old "x[(n)] As T" form.
//   - An Interface takes no fields (WB1031).
func (p *parser) memberFields(ml *memberList, mods ast.Mods) {
	t := p.cur()
	if ml.kind == "Interface" || (ml.typ != nil && t.Kind == lexer.DIM) {
		p.errorAt(t.Span, "WB1031", "member", tokenWord(t), "container", ml.title)
		p.skipToEOS()
		return
	}
	if ml.typ != nil {
		if f := p.parseField(); f != nil {
			f.Mods = mods
			ml.typ.Fields = append(ml.typ.Fields, f)
		}
		return
	}
	if p.got(lexer.DIM) && p.got(lexer.SHARED) {
		mods.Shared = true
	}
	var vars []*ast.DimVar
	for {
		v := p.parseDimVar()
		if v == nil {
			break
		}
		vars = append(vars, v)
		if !p.got(lexer.COMMA) {
			break
		}
	}
	shareTypes(vars)
	for _, v := range vars {
		f := &ast.FieldDecl{Base: v.Base, Mods: mods, Name: v.Name, Dims: v.Dims, Type: v.Type, Init: v.Init}
		switch {
		case !v.Dynamic:
		case v.Type != nil:
			typ := ast.Clone(v.Type).(*ast.TypeRef)
			typ.Rank = v.Rank
			f.Type = typ
		case v.Init == nil:
			p.errorAt(v.Name.S, "WB1010", "expected", "'As <type>'", "found", "'"+v.Name.Name+"()'")
		}
		ml.add(f)
	}
}

// parseProperty parses a property from the Property keyword (Part 0 section
// 4.2). A property is full when an accessor line follows (accessorAhead); it
// then runs to End Property. Abstract properties and auto-properties take one
// line.
func (p *parser) parseProperty(mods ast.Mods, abstract bool) *ast.PropertyDecl {
	t := p.next()
	d := &ast.PropertyDecl{Mods: mods, Abstract: abstract, Name: p.declName("Property")}
	if p.got(lexer.LPAREN) {
		d.Params = p.parseParams()
	}
	if p.got(lexer.AS) {
		d.Type = p.parseTypeRef()
	}
	if !abstract && p.got(lexer.EQ) {
		d.Init = p.parseExpr()
	}
	p.endStmt()
	if abstract || !p.accessorAhead() || !p.push("Property", 0, t.Span) {
		d.S = p.span(t.Span.Start)
		return d
	}
	for {
		for p.kind() == lexer.NEWLINE || p.kind() == lexer.COLON {
			p.next()
		}
		if p.kind() == lexer.EOF || p.closesOuter() || p.memberAhead() {
			break
		}
		w := p.cur()
		name := accessorWord(w)
		if name == "" || !p.accessorAt(p.pos) {
			p.errorAt(w.Span, "WB1010", "expected", "'Get' or 'Set'", "found", describe(w))
			p.skipToEOS()
			continue
		}
		a := p.parseAccessor(name)
		switch {
		case (name == "Get" && d.Get != nil) || (name == "Set" && d.Set != nil):
			p.errorAt(w.Span, "WB1031", "member", name, "container", declTitle("Property", d.Name)+" more than once")
		case name == "Get":
			d.Get = a
		default:
			d.Set = a
		}
	}
	d.EndSpan = p.endBlock(t, "Property")
	p.pop()
	d.S = p.span(t.Span.Start)
	return d
}

// accessorAhead reports whether the next non-blank line starts with an
// accessor (accessorAt).
func (p *parser) accessorAhead() bool {
	i := p.pos
	for p.toks[i].Kind == lexer.NEWLINE || p.toks[i].Kind == lexer.COLON {
		i++
	}
	return p.accessorAt(i)
}

// accessorAt reports whether toks[i] is the word Get or Set followed by the end
// of the line, ':' or '('.
func (p *parser) accessorAt(i int) bool {
	if accessorWord(p.toks[i]) == "" || i+1 >= len(p.toks) {
		return false
	}
	switch p.toks[i+1].Kind {
	case lexer.NEWLINE, lexer.COLON, lexer.EOF, lexer.LPAREN:
		return true
	}
	return false
}

// parseAccessor parses "Get ... End Get" or "Set(value As T) ... End Set". The
// body is parsed like a procedure body, so Return in a Get needs a value and
// in a Set has none.
func (p *parser) parseAccessor(name string) *ast.Accessor {
	t := p.next()
	a := &ast.Accessor{}
	if name == "Set" {
		if _, ok := p.expect(lexer.LPAREN, "'('"); ok {
			params := p.parseParams()
			if len(params) == 1 {
				a.Param = params[0]
			} else {
				p.errorAt(t.Span, "WB1010", "expected", "one parameter", "found", strconv.Itoa(len(params))+" parameters")
			}
		}
	}
	p.endStmt()
	save := p.proc
	p.proc = &ast.ProcDecl{Function: name == "Get"}
	if p.push(name, 0, t.Span) {
		a.Body = p.parseBlock()
		a.EndSpan = p.endBlock(t, name)
		p.pop()
	}
	p.proc = save
	a.S = p.span(t.Span.Start)
	return a
}

// parseOperator parses "Operator <op>(params) As T ... End Operator" into a
// ProcDecl with Function set, and with Operator and Name holding the
// canonical symbol (Part 0 section 4.5).
func (p *parser) parseOperator(mods ast.Mods) *ast.ProcDecl {
	t := p.next()
	d := &ast.ProcDecl{Function: true, Mods: mods}
	op := p.cur()
	if sym := operatorSymbol(op); sym != "" {
		p.next()
		d.Operator = sym
		d.Name = &ast.Ident{Base: ast.Base{S: op.Span}, Name: sym}
	} else {
		p.errorAt(op.Span, "WB1010", "expected", "operator", "found", describe(op))
	}
	if _, ok := p.expect(lexer.LPAREN, "'('"); ok {
		d.Params = p.parseParams()
	}
	if p.got(lexer.AS) {
		d.Result = p.parseTypeRef()
	}
	d.HeaderSpan = p.span(t.Span.Start)
	p.endStmt()
	p.procBody(d, t, "Operator", 0)
	return d
}

// operatorSymbol returns the canonical spelling of a declarable operator
// token, or "".
func operatorSymbol(t lexer.Token) string {
	switch t.Kind {
	case lexer.PLUS, lexer.MINUS, lexer.STAR, lexer.SLASH, lexer.BACKSLASH, lexer.CARET, lexer.AMP,
		lexer.EQ, lexer.NE, lexer.LT, lexer.GT, lexer.LE, lexer.GE:
		return t.Kind.String()
	case lexer.MOD, lexer.AND, lexer.OR, lexer.XOR, lexer.NOT:
		s, _ := lexer.CanonicalSpelling(t.Kind)
		return s
	}
	return ""
}

// parseStrayMember reports Property, Operator, Inherits or Implements outside
// a Class or TYPE (WB1031). A Property or Operator is parsed with its body and
// dropped; otherwise the rest of the statement is skipped.
func parseStrayMember(p *parser) ast.Stmt {
	t := p.cur()
	p.errorAt(t.Span, "WB1031", "member", tokenWord(t), "container", p.where())
	switch t.Kind {
	case lexer.PROPERTY:
		p.parseProperty(ast.Mods{}, false)
	case lexer.OPERATOR:
		p.parseOperator(ast.Mods{})
	default:
		p.next()
		p.skipToEOS()
	}
	return p.bad(t)
}

// endBlock consumes "End <name>" and returns its span; otherwise it reports
// WB1013 at the opener and returns an empty span. Call it while the block is
// still open, so that End Get and End Set are recognised.
func (p *parser) endBlock(opener lexer.Token, name string) source.Span {
	if p.closer() != name {
		p.missing(opener, name)
		return source.Span{}
	}
	end := p.next()
	p.next()
	return p.span(end.Span.Start)
}

// where is the WB1031 container text outside a member list.
func (p *parser) where() string {
	switch {
	case p.proc != nil:
		return "a procedure"
	case len(p.open) > 0:
		return "a block"
	}
	return "a module"
}

// memberAhead reports whether the current token starts a procedure header (Sub
// or Function). Inside a member list it also accepts a member header:
// Property, Operator, or modifier words followed by one of the four.
func (p *parser) memberAhead() bool {
	i := p.pos
	if p.container != "" {
		for isModWord(p.toks[i]) {
			i++
		}
	}
	switch p.toks[i].Kind {
	case lexer.SUB, lexer.FUNCTION:
		return true
	case lexer.PROPERTY, lexer.OPERATOR:
		return p.container != ""
	}
	return false
}

// modAhead reports whether the current token is a modifier word followed by a
// token that can continue a member header.
func (p *parser) modAhead() bool {
	if !isModWord(p.cur()) {
		return false
	}
	switch p.peekKind(1) {
	case lexer.SHARED, lexer.IDENT, lexer.DIM, lexer.CONST, lexer.SUB, lexer.FUNCTION,
		lexer.PROPERTY, lexer.OPERATOR, lexer.CLASS, lexer.INTERFACE, lexer.ENUM, lexer.TYPE:
		return true
	}
	return false
}

// isModWord reports a member modifier word: Shared, a modWords entry or a
// section 4.1 modifier written without a type suffix.
func isModWord(t lexer.Token) bool {
	if t.Kind == lexer.SHARED {
		return true
	}
	if t.Kind != lexer.IDENT || t.Suffix != 0 {
		return false
	}
	word := strings.ToLower(t.Text)
	return modWords[word] != "" || unsupportedMods[word]
}

// isOpen reports whether a block with the given name is open.
func (p *parser) isOpen(name string) bool {
	for _, b := range p.open {
		if b.name == name {
			return true
		}
	}
	return false
}

// isWord reports whether t is the contextual word w (case-insensitive, no type
// suffix).
func isWord(t lexer.Token, w string) bool {
	return t.Kind == lexer.IDENT && t.Suffix == 0 && strings.EqualFold(t.Text, w)
}

// accessorWord returns "Get" or "Set" when t is that word, else "".
func accessorWord(t lexer.Token) string {
	switch {
	case isWord(t, "get"):
		return "Get"
	case isWord(t, "set"):
		return "Set"
	}
	return ""
}

// tokenWord is the spelling of t in messages: the canonical keyword spelling,
// or the text as written.
func tokenWord(t lexer.Token) string {
	if s, ok := lexer.CanonicalSpelling(t.Kind); ok {
		return s
	}
	return t.Text
}

// declTitle is the WB1031 container text of a declaration, for example
// "Class 'C'"; kind alone when the name is missing.
func declTitle(kind string, name *ast.Ident) string {
	if name == nil {
		return kind
	}
	return kind + " '" + name.Name + "'"
}

// declName reads the name after a declaration keyword; nil after WB1010.
func (p *parser) declName(kind string) *ast.Ident {
	if p.kind() == lexer.IDENT {
		return p.ident()
	}
	p.expect(lexer.IDENT, kind+" name")
	return nil
}
```

- [ ] **Step 8: Edit `parser.go`: state fields, closers, `closesOuter`, `push`**

Edit: `internal/wasbas/parser/parser.go`
Old:
```go
	limitHit   bool
	seenCode   bool
	codeSeen   bool // a statement other than Option/Import has started (labels count)
}
```
New:
```go
	limitHit   bool
	seenCode   bool
	codeSeen   bool   // a statement other than Option/Import has started (labels count)
	outerDepth int    // open blocks of the procedures around a multi-line lambda body
	container  string // WB1031 container text of the member list being parsed; "" outside
}
```

Edit: `internal/wasbas/parser/parser.go`
Old:
```go
// closer returns the name of the block the current token closes, or "".
```
New:
```go
// closer returns the name of the block the current token closes, or "". "End
// Get" and "End Set" count only while that accessor is open; elsewhere they
// stay "End" with an exit code.
```

Edit: `internal/wasbas/parser/parser.go`
Old:
```go
		case lexer.TYPE:
			return "Type"
		}
	case lexer.NEXT:
```
New:
```go
		case lexer.TYPE:
			return "Type"
		case lexer.CLASS:
			return "Class"
		case lexer.INTERFACE:
			return "Interface"
		case lexer.ENUM:
			return "Enum"
		case lexer.PROPERTY:
			return "Property"
		case lexer.OPERATOR:
			return "Operator"
		case lexer.IDENT:
			if w := accessorWord(p.toks[p.pos+1]); w != "" && p.isOpen(w) {
				return w
			}
		}
	case lexer.NEXT:
```

Edit: `internal/wasbas/parser/parser.go`
Old:
```go
// closesOuter reports whether the current token ends an open block, or starts a
// new procedure while one is open.
func (p *parser) closesOuter() bool {
	if name := p.closer(); name != "" {
		for _, b := range p.open {
			if b.name == name {
				return true
			}
		}
	}
	return p.proc != nil && (p.kind() == lexer.SUB || p.kind() == lexer.FUNCTION)
}
```
New:
```go
// closesOuter reports whether the current token ends an open block, or starts a
// new procedure or member while a procedure body is parsed (memberAhead).
func (p *parser) closesOuter() bool {
	if name := p.closer(); name != "" && p.isOpen(name) {
		return true
	}
	return p.proc != nil && p.memberAhead()
}
```

Edit: `internal/wasbas/parser/parser.go`
Old:
```go
	if len(p.open) >= MaxBlockDepth {
```
New:
```go
	if p.outerDepth+len(p.open) >= MaxBlockDepth {
```

- [ ] **Step 9: Edit `stmt.go`, then `decl.go`**

Edit: `internal/wasbas/parser/stmt.go`
Old:
```go
	for _, k := range []lexer.Kind{lexer.GOSUB, lexer.ON, lexer.TRY, lexer.CLASS, lexer.ENUM} {
```
New:
```go
	for _, k := range []lexer.Kind{lexer.GOSUB, lexer.ON, lexer.TRY} {
```

Edit: `internal/wasbas/parser/stmt.go`
Old:
```go
	case lexer.TYPE:
		return "Type"
	}
	return ""
}
```
New:
```go
	case lexer.TYPE:
		return "Type"
	case lexer.TRY:
		return "Try"
	case lexer.CLASS:
		return "Class"
	case lexer.INTERFACE:
		return "Interface"
	case lexer.ENUM:
		return "Enum"
	case lexer.PROPERTY:
		return "Property"
	case lexer.OPERATOR:
		return "Operator"
	}
	return ""
}
```

Edit: `internal/wasbas/parser/stmt.go`
Old:
```go
// parseSimple parses an assignment or a call statement that starts with a name.
func (p *parser) parseSimple() ast.Stmt {
	t := p.cur()
	if s, ok := p.parseModifier(); ok {
		return s
	}
```
New:
```go
// parseSimple parses a statement that starts with a name. The candidates, in
// order: a section 4.1 word (WB4001), modifier words in front of a
// declaration, an assignment, a call.
func (p *parser) parseSimple() ast.Stmt {
	t := p.cur()
	if s, ok := p.unsupportedWord(); ok {
		return s
	}
	if s, ok := p.parseDeclMods(); ok {
		return s
	}
	if s, ok := p.parseModifier(); ok {
		return s
	}
```

Edit: `internal/wasbas/parser/stmt.go`
Old:
```go
func parseEnd(p *parser) ast.Stmt {
	t := p.next()
	s := &ast.EndStmt{}
```
New:
```go
func parseEnd(p *parser) ast.Stmt {
	t := p.next()
	if f := p.endFeature(); f != "" {
		p.next()
		p.errorAt(t.Span, "WB4001", "feature", "End "+f)
		return p.bad(t)
	}
	s := &ast.EndStmt{}
```

Edit: `internal/wasbas/parser/stmt.go`
Old:
```go
	case lexer.TRY:
		feature = "Try"
	case lexer.CLASS:
		feature = "Class"
	case lexer.ENUM:
		feature = "Enum"
	}
```
New:
```go
	case lexer.TRY:
		feature = "Try"
	}
```

Edit: `internal/wasbas/parser/decl.go`
Old:
```go
// parseTypeRef parses a type name after "As"; nil after an error.
func (p *parser) parseTypeRef() *ast.TypeRef {
	if p.kind() != lexer.IDENT {
		p.expect(lexer.IDENT, "type name")
		return nil
	}
	name := p.ident()
	tr := &ast.TypeRef{Base: ast.Base{S: name.S}, Name: name}
	if p.kind() == lexer.DOT && p.peekKind(1) == lexer.IDENT {
		p.next()
		tr.Qual, tr.Name = name, p.ident()
		tr.S.End = tr.Name.S.End
	}
	return tr
}
```
New:
```go
// parseTypeRef parses the type after "As" (typeRef with a trailing rank); nil
// after an error.
func (p *parser) parseTypeRef() *ast.TypeRef { return p.typeRef(true) }
```

Edit: `internal/wasbas/parser/decl.go`
Old:
```go
// parseTypeDecl parses Type ... End Type. Inside a procedure it reports WB1019,
// parses the block and returns nil.
func parseTypeDecl(p *parser) ast.Stmt {
	t := p.next()
	inProc := p.proc != nil
	if inProc {
		p.errorAt(t.Span, "WB1019", "kind", "Type")
	}
	d := &ast.TypeDecl{}
	if p.kind() == lexer.IDENT {
		d.Name = p.ident()
	} else {
		p.expect(lexer.IDENT, "type name")
	}
	p.endStmt()
	if !p.push("Type", 0, t.Span) {
		return nil
	}
	for {
		for p.kind() == lexer.NEWLINE || p.kind() == lexer.COLON {
			p.next()
		}
		if p.kind() == lexer.EOF || p.closesOuter() {
			break
		}
		if f := p.parseField(); f != nil {
			d.Fields = append(d.Fields, f)
		}
		p.endStmt()
	}
	p.pop()
	if p.closer() == "Type" {
		p.next()
		p.next()
	} else {
		p.missing(t, "Type")
	}
	d.S = p.span(t.Span.Start)
	if inProc {
		return nil
	}
	return d
}
```
New:
```go
// parseTypeDecl parses Type ... End Type: fields as before, plus methods,
// constructors, operators, properties and constants as Members (P4a-7). Inside
// a procedure it reports WB1019, parses the block and returns nil.
func parseTypeDecl(p *parser) ast.Stmt {
	t := p.next()
	inProc := p.proc != nil
	if inProc {
		p.errorAt(t.Span, "WB1019", "kind", "Type")
	}
	d := &ast.TypeDecl{}
	if p.kind() == lexer.IDENT {
		d.Name = p.ident()
	} else {
		p.expect(lexer.IDENT, "type name")
	}
	p.endStmt()
	ml := &memberList{kind: "Type", title: declTitle("Type", d.Name), typ: d}
	p.parseMembers(t, ml)
	d.Members = ml.members
	d.S = p.span(t.Span.Start)
	if inProc {
		return nil
	}
	return d
}
```

Edit: `internal/wasbas/parser/decl.go`
Old:
```go
func parseProc(p *parser) ast.Stmt {
	t := p.next()
	d := &ast.ProcDecl{Function: t.Kind == lexer.FUNCTION}
	kind, name := ast.BlockSub, "Sub"
	if d.Function {
		kind, name = ast.BlockFunction, "Function"
	}
	if p.kind() == lexer.IDENT {
		d.Name = p.ident()
	} else {
		p.expect(lexer.IDENT, name+" name")
	}
	if p.got(lexer.LPAREN) {
		d.Params = p.parseParams()
	}
	if d.Function && p.got(lexer.AS) {
		d.Result = p.parseTypeRef()
	}
	d.HeaderSpan = p.span(t.Span.Start)
	p.endStmt()
	if !p.push(name, kind, t.Span) {
		return d
	}
	p.proc = d
	d.Body = p.parseBlock()
	p.proc = nil
	p.pop()
	if p.closer() == name {
		end := p.next()
		p.next()
		d.EndSpan = p.span(end.Span.Start)
	} else {
		p.missing(t, name)
	}
	d.S = p.span(t.Span.Start)
	return d
}
```
New:
```go
func parseProc(p *parser) ast.Stmt { return p.procDecl(false) }

// procDecl parses a Sub or Function: the header, then the body up to End Sub or
// End Function unless abstract (an Interface or MustOverride member has none).
// "Sub New" is a constructor named "New"; outside a Class or TYPE it is
// WB1031. "(Of T, ...)" after the name declares type parameters; on a member it
// is WB1031 (no generic methods). "Handles ..." is WB4001 and skipped.
func (p *parser) procDecl(abstract bool) *ast.ProcDecl {
	t := p.next()
	d := &ast.ProcDecl{Function: t.Kind == lexer.FUNCTION}
	kind, name := ast.BlockSub, "Sub"
	if d.Function {
		kind, name = ast.BlockFunction, "Function"
	}
	switch {
	case p.kind() == lexer.IDENT:
		d.Name = p.ident()
	case p.kind() == lexer.NEW && !d.Function:
		n := p.next()
		d.Name = &ast.Ident{Base: ast.Base{S: n.Span}, Name: "New"}
		if p.container == "" {
			p.errorAt(t.Span, "WB1031", "member", "Sub New", "container", p.where())
		}
	default:
		p.expect(lexer.IDENT, name+" name")
	}
	if p.ofAhead() {
		of := p.toks[p.pos+1]
		params := p.parseTypeParams()
		if p.container == "" {
			d.TypeParams = params
		} else {
			p.errorAt(of.Span, "WB1031", "member", "Of", "container", p.container)
		}
	}
	if p.got(lexer.LPAREN) {
		d.Params = p.parseParams()
	}
	if d.Function && p.got(lexer.AS) {
		d.Result = p.parseTypeRef()
	}
	d.HeaderSpan = p.span(t.Span.Start)
	p.handles()
	p.endStmt()
	if abstract {
		d.Abstract = true
		d.S = p.span(t.Span.Start)
		return d
	}
	p.procBody(d, t, name, kind)
	return d
}

// procBody parses the body of d through its End line; t is the Sub, Function
// or Operator keyword and name the block name. As before, d.S stays unset when
// the block depth limit stops the parse.
func (p *parser) procBody(d *ast.ProcDecl, t lexer.Token, name string, kind ast.BlockKind) {
	if !p.push(name, kind, t.Span) {
		return
	}
	save := p.proc
	p.proc = d
	d.Body = p.parseBlock()
	p.proc = save
	d.EndSpan = p.endBlock(t, name)
	p.pop()
	d.S = p.span(t.Span.Start)
}
```

Edit: `internal/wasbas/parser/decl.go`
Old:
```go
		case lexer.BYREF:
			p.next()
			prm.Mode = ast.ModeByRef
		default:
			done = true
```
New:
```go
		case lexer.BYREF:
			p.next()
			prm.Mode = ast.ModeByRef
		case lexer.IDENT:
			done = !isWord(p.cur(), "paramarray") || p.peekKind(1) != lexer.IDENT
			if !done {
				p.next()
				prm.ParamArray = true
			}
		default:
			done = true
```

- [ ] **Step 10: Build, then run the declaration, module and control tests**

```bash
go build ./internal/wasbas/... && go test ./internal/wasbas/parser/ -run '(?i)(Declaration|ModuleSyntax|ControlErrors|StatementErrors|BlockDepth)' -count=1
```
Expected:
- the build succeeds;
- `ok  aurago/internal/wasbas/parser`;
- `TestModuleSyntax` is unchanged (`Public = 3` still assigns; `Public Dim` inside a Sub is still WB1019);
- `TestBlockDepthLimit` still gives `WB5001@257:1`.

- [ ] **Step 11: Generate the `p4a_class` parse golden (goldens update) and review it**

This step rewrites goldens: `-update` writes `p4a_class.ast`. The `-run` filter keeps every other golden as it is.

```bash
go test ./internal/wasbas/parser/ -run 'TestParseGoldens/p4a_class' -update -count=1
git status --short -- internal/wasbas/testdata/parse
```
Expected:
- `ok  aurago/internal/wasbas/parser`;
- `git status` lists only the two untracked files `p4a_class.bas` and `p4a_class.ast`, with no `M` line.

Review `internal/wasbas/testdata/parse/p4a_class.ast` against this checklist. If an item does not match, fix the parser (not the golden) and generate the golden again.
1. There is no `Diagnostics:` section.
2. **File Body, in order:**
   - `InterfaceDecl @2:1-5:14`
   - `EnumDecl @7:1-11:9 public=true`
   - `ClassDecl @13:1-43:10 public=true mustInherit=true`
   - `ClassDecl @45:1-53:10`
   - `TypeDecl @55:1-63:9`
   - `ProcDecl @65:1-67:13 function=true`
3. **IShape Members:**
   - `ProcDecl @3:5-3:30 function=true abstract=true` with Result `Double` and no Body;
   - `PropertyDecl @4:5-4:37 mods="ReadOnly" abstract=true` with Type `String` and no Get or Set.
4. **Kind Members:** three `EnumMember` (Round, Square, Other). Only Square has a `Value:` (`IntLit ... value=5`).
5. **Shape:** `Implements:` holds TypeRef `IShape`. Members, in order:
   - `FieldDecl @15:15-15:28 mods="Protected"`;
   - `FieldDecl @16:19-16:39 mods="Public Shared"` with `Init: IntLit @16:38-16:39 value=0`;
   - FieldDecl Tags with `TypeRef @17:19-17:25 rank=1`;
   - ConstStmt Limit;
   - `ProcDecl @20:5-23:12` with `Ident @20:9-20:12 name="New"` and no `function=true`;
   - ProcDecl Area `mods="Public MustOverride" abstract=true`;
   - PropertyDecl Name `mods="Public Overridable ReadOnly"` with `Get: Accessor @28:9-30:16` and no Set;
   - PropertyDecl Item `mods="Default"` with Params `i`, a Get, and `Set: Accessor @37:9-39:16`, whose `Param` is `Param @37:13-37:28` named `value`;
   - PropertyDecl Size with `Init: IntLit ... value=3` and neither Get nor Set.
6. **Pair:**
   - `TypeParams:` holds A and B;
   - `Inherits:` holds TypeRef Shape;
   - FieldDecl First `mods="Public"`;
   - FieldDecl Second with TypeRef `List` and `Args:` TypeRef `B`;
   - FieldDecl Handler `mods="Private"` with `TypeRef @49:24-49:49` whose `Func:` is `FuncTypeRef @49:24-49:49` with Params A, B and Result Boolean;
   - ProcDecl Area `function=true mods="Public Overrides"` with a ReturnStmt body.
7. **Vec:**
   - `Fields:` holds FieldDecl X;
   - `Members:` holds ProcDecl New and `ProcDecl @60:5-62:17 function=true operator="-"` with `Name: Ident @60:14-60:15 name="-"`.
8. **Pick:**
   - Params `Param @65:21-65:27` (a) and `Param @65:29-65:51 array=true rank=1 paramArray=true`;
   - Result `TypeRef @65:56-65:59 rank=1`;
   - `TypeParams:` holds T, printed after Body.

- [ ] **Step 12: Run the parser package, the packages that read parse results, and the format checks**

```bash
go test ./internal/wasbas/parser/ -count=1
```
Expected: PASS.
- The six old goldens are byte-identical.
- `TestParseGoldens/p4a_class` and the new `TestDeclarationErrors` rows pass.

```bash
go test ./internal/wasbas/sema/ ./internal/wasbas/format/ -count=1
```
Expected: PASS.
- `testdata/sema/parse_blocks.bas` keeps WB1029 at 18:5 and WB1019 at 22:5.
- WB1031 is still in B0's pending set, because A3 adds no sema expectation for it.
- `TestFormatCorpus` is unchanged.

```bash
gofmt -l internal/wasbas/parser && go vet ./internal/wasbas/parser/
```
Expected: no output.

- [ ] **Step 13: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): parse classes, interfaces, enums, TYPE members, properties, operators and type syntax" -- internal/wasbas/parser/parser.go internal/wasbas/parser/stmt.go internal/wasbas/parser/decl.go internal/wasbas/parser/class.go internal/wasbas/parser/typeref.go internal/wasbas/parser/unsupported.go internal/wasbas/parser/decl_test.go internal/wasbas/testdata/parse/p4a_class.bas internal/wasbas/testdata/parse/p4a_class.ast
```
Expected: detect-changes lists the parser symbols (partial or UNKNOWN is normal for WasBas); the helper prints the new commit on `main`.

### Task A4: Expressions, statements and soft line breaks

**Precondition:** A3 is committed, and B0's catalog holds WB1031 and WB1032.

**Files:**
- Create: `internal/wasbas/lexer/softbreak.go`, `internal/wasbas/parser/object.go`, `internal/wasbas/parser/lambda.go`, `internal/wasbas/parser/blocks.go`
- Modify: `internal/wasbas/lexer/lexer.go`, `internal/wasbas/parser/expr.go`, `internal/wasbas/parser/stmt.go`, `internal/wasbas/parser/parser.go`, `internal/wasbas/parser/decl.go`, `internal/wasbas/parser/control.go`
- Test: create `internal/wasbas/lexer/softbreak_test.go`; modify `internal/wasbas/parser/control_test.go`; create `internal/wasbas/testdata/parse/p4a_expr_stmt.bas` and the generated `.ast`; create `internal/wasbas/testdata/sema/p4a_syntax.bas`

Notes:
- `blocks.go` registers `TRY` and `THROW`, and `object.go` registers `ME` and `MYBASE`. `blocks.go` sorts before `stmt.go`, so `stmt.go` must stop mapping `TRY` to `parseUnsupported`.
- Statements that were WB1010 `expected '='` and now end in a call or member chain become `ExprStmt`. Sema reports WB9001 for them until Part B (C8). No existing test or corpus program has such a statement: only `testdata/sema/parse_stmts.bas` expects WB1010, and that is for `If i > 0 Print 1`.
- `p4a_syntax.bas` has parse errors, so `TestFormatCorpus` skips it.

- [ ] **Step 1: Write the failing tests**

File: `internal/wasbas/lexer/softbreak_test.go`
```go
package lexer

import "testing"

// TestSoftBreaks checks contract C6: inside brackets only the line breaks of a
// multi-line lambda body become NEWLINE tokens. The break inside f(1, 2) and
// the break after the single-line lambda in g(...) stay suppressed.
func TestSoftBreaks(t *testing.T) {
	src := "Sort(xs, Function(a, b) As Integer\n    Return a - b\nEnd Function)\n" +
		"Apply(Sub(v)\n  Print v\nEnd Sub, f(1,\n2))\n" +
		"g(Function(x) x * 2,\n3)\n"
	toks, ds := lex(src)
	if len(ds) != 0 {
		t.Fatalf("diagnostics: %s", codes(ds))
	}
	want := "IDENT ( IDENT , FUNCTION ( IDENT , IDENT ) AS IDENT NEWLINE RETURN IDENT - IDENT NEWLINE END FUNCTION ) NEWLINE " +
		"IDENT ( SUB ( IDENT ) NEWLINE PRINT IDENT NEWLINE END SUB , IDENT ( INT , INT ) ) NEWLINE " +
		"IDENT ( FUNCTION ( IDENT ) IDENT * INT , INT ) NEWLINE EOF"
	if got := kinds(toks); got != want {
		t.Fatalf("kinds =\n%s\nwant\n%s", got, want)
	}
	if nl := toks[12]; nl.Text != "\n" || nl.Span.Start.Line != 1 || nl.Span.Start.Col != 35 {
		t.Errorf("promoted break = %q at %d:%d, want a line break at 1:35", nl.Text, nl.Span.Start.Line, nl.Span.Start.Col)
	}
}
```

Edit: `internal/wasbas/parser/control_test.go`
Old:
```go
		{"For Each x In a\nNext", "WB4001@1:1 WB1014@2:1"},
```
New:
```go
		{"For Each x In a\nNext", ""},
		{"Try\nEnd Try", "WB1013@1:1"},
		{"Exit Try", "WB1020@1:1"},
		{"Try\nFinally\nCatch\nEnd Try", "WB1031@3:1"},
		{"Catch", "WB1014@1:1"},
```

File: `internal/wasbas/testdata/parse/p4a_expr_stmt.bas`
```basic
' P4a expressions and statements
Class Ball
    Inherits Shape
    Public R As Double
    Sub New(r As Double)
        MyBase.New(r)
        Me.R = r
    End Sub
End Class

Dim b As New Ball(2)
Dim xs() As Integer = {3, 1, 2}
Dim twice As Function(Integer) As Integer = Function(x As Integer) x * 2
Dim show As Sub(String) = Sub(s As String) Print s
Dim add As Function(Integer, Integer) As Integer = Function(a As Integer, c As Integer) As Integer
    Return a + c
End Function
If b IsNot Nothing AndAlso TypeOf b Is Ball Then Print "ball"
Dim o As Object = DirectCast(b, Shape)
Dim t As Ball = TryCast(o, Ball)
Dim n As Integer = CType(2.5, Integer)
Move(dx:=1, dy:=2)
s.Update 1, 2
s.Parts(0).Draw(3)
f(1)
Pick(Of Integer)(1, 2)
xs.Sort(Function(p As Integer, q As Integer) As Integer
    Return p - q
End Function)
For Each v As Integer In xs
    Print v
Next v
Try
    Throw New Oops(1)
Catch e As Oops When e.Code = 1
    Exit Try
Catch
    Throw
Finally
    Print "done"
End Try
Print (New Ball(1)).R
b = Nothing
Print b Is Nothing
```

File: `internal/wasbas/testdata/sema/p4a_syntax.bas`
```basic
' P4a syntax errors: WB1031, WB1032 and the Part 0 section 4.1 words
Type Pt
    X As Double
    Inherits Base ' expect: WB1031 @4:5
    Implements IShape ' expect: WB1031 @5:5
    Print 1 ' expect: WB1031 @6:5
End Type
Sub Nudge(dx As Integer, dy As Integer)
End Sub
Nudge(dx:=1, 2) ' expect: WB1032 @10:14
Nudge dx:=1, 2 ' expect: WB1032 @11:14
Dim n As Integer
With n ' expect: WB4001 @13:1
Using n ' expect: WB4001 @14:1
SyncLock n ' expect: WB4001 @15:1
Structure S ' expect: WB4001 @16:1
Module M ' expect: WB4001 @17:1
Namespace N ' expect: WB4001 @18:1
Event Changed() ' expect: WB4001 @19:1
RaiseEvent Changed() ' expect: WB4001 @20:1
WithEvents w As Integer ' expect: WB4001 @21:1
Friend Sub S1() ' expect: WB4001 @22:1
End Sub
Shadows Sub S2() ' expect: WB4001 @24:1
End Sub
Overloads Sub S3() ' expect: WB4001 @26:1
End Sub
NotOverridable Sub S4() ' expect: WB4001 @28:1
End Sub
WriteOnly Dim k As Integer ' expect: WB4001 @30:1
n = AddressOf Nudge ' expect: WB4001 @31:5
Sub OnTick() Handles Clock.Tick ' expect: WB4001 @32:14
End Sub
End With ' expect: WB4001 @34:1
```

- [ ] **Step 2: Run the tests and see them fail**

```bash
go test ./internal/wasbas/lexer/ -run '(?i)(SoftBreaks)' -count=1
go test ./internal/wasbas/parser/ -run '(?i)(ControlErrors|ParseGoldens)' -count=1
go test ./internal/wasbas/sema/ -run 'TestExpect/p4a_syntax' -count=1
```
Expected: three FAILs.
- `TestSoftBreaks`: no NEWLINE inside the brackets.
- `TestControlErrors`: For Each is still WB4001, and Try is still WB4001.
- `TestParseGoldens/p4a_expr_stmt`: the `.ast` file is missing.
- `TestExpect/p4a_syntax`: diagnostics differ. For example, line 10 gives WB1010 at `:=` instead of WB1032.

- [ ] **Step 3: Impact analysis for the functions this task changes**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "Tokenize" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "newline" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "blockComment" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "parseBinary" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "parsePrimary" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "parsePostfixName" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "parseArgList" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "parseSimple" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "parseBareArgs" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "parseCall" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "strayCloser" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "exitKind" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "parseExit" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "parseUnsupported" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "closer" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "parseDimVar" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "parseFor" --direction upstream --repo .
```
Expected: LOW, MEDIUM or UNKNOWN.
- `Tokenize` has three callers: `parser.ParseFile`, `format.Source` and `format.sameTokens`. Its output changes only for multi-line lambdas inside brackets, which no existing program contains.
- Everything else is unexported, so its callers are in its own package.
- On HIGH or CRITICAL, stop and report.
- On UNKNOWN, confirm and continue:
  - `git grep -n -e "lexer.Tokenize(" -e "lx.newline()" -e "lx.blockComment()" -- internal/wasbas` must hit only `parser/parser.go`, `format/format.go`, `format/safety.go` and `lexer/lexer.go`;
  - `git grep -n -e "parseBinary(" -e "parsePrimary()" -e "parsePostfixName()" -e "parseArgList()" -e "parseBareArgs()" -e "strayCloser(" -e "exitKind(" -e "parseDimVar()" -- internal/wasbas` must hit only `internal/wasbas/parser`.

- [ ] **Step 4: Lexer: record line breaks inside brackets and promote the lambda ones**

File: `internal/wasbas/lexer/softbreak.go`
```go
package lexer

import "strings"

// softBreak is a line break inside brackets. It lies before toks[at] and covers
// src[start:end]; a block comment gives an empty one.
type softBreak struct{ at, start, end int }

// promote turns the line breaks of multi-line lambda bodies inside brackets
// into NEWLINE tokens (contract C6); every other break inside brackets stays
// suppressed.
func (lx *lexer) promote() {
	keep := lambdaBreaks(lx.toks, lx.soft)
	if len(keep) == 0 {
		return
	}
	out := make([]Token, 0, len(lx.toks)+len(keep))
	j := 0
	for i, t := range lx.toks {
		for ; j < len(keep) && keep[j].at == i; j++ {
			b := keep[j]
			out = append(out, Token{Kind: NEWLINE, Span: lx.f.SpanAt(b.start, b.end), Text: lx.src[b.start:b.end]})
		}
		out = append(out, t)
	}
	lx.toks = out
}

// lambdaBreaks returns the breaks that lie in the body of a multi-line lambda,
// at the bracket depth of its Sub or Function token, between the end of the
// header and its End Sub or End Function. A lambda that is still open when its
// bracket closes is dropped.
func lambdaBreaks(toks []Token, soft []softBreak) []softBreak {
	if len(soft) == 0 {
		return nil
	}
	breakAt := make(map[int]bool, len(soft))
	for _, b := range soft {
		breakAt[b.at] = true
	}
	var keep []softBreak
	var open []int // bracket depth of each unfinished lambda body
	depth, s := 0, 0
	for i := 0; i < len(toks); i++ {
		for ; s < len(soft) && soft[s].at <= i; s++ {
			if n := len(open); n > 0 && open[n-1] == depth {
				keep = append(keep, soft[s])
			}
		}
		switch toks[i].Kind {
		case LPAREN, LBRACE:
			depth++
		case RPAREN, RBRACE:
			if depth > 0 {
				depth--
			}
			for len(open) > 0 && open[len(open)-1] > depth {
				open = open[:len(open)-1]
			}
		case END:
			n := len(open)
			if n > 0 && open[n-1] == depth && i+1 < len(toks) && (toks[i+1].Kind == SUB || toks[i+1].Kind == FUNCTION) {
				open = open[:n-1]
				i++
			}
		case SUB, FUNCTION:
			if depth > 0 && lambdaStart(toks, i) && multiLine(toks, i, breakAt) {
				open = append(open, depth)
			}
		}
	}
	return keep
}

// lambdaStart reports whether the Sub or Function at toks[i] starts a lambda:
// "(" follows, and End, Exit, As or the word Of does not precede it.
func lambdaStart(toks []Token, i int) bool {
	if i+1 >= len(toks) || toks[i+1].Kind != LPAREN {
		return false
	}
	if i == 0 {
		return true
	}
	switch prev := toks[i-1]; prev.Kind {
	case END, EXIT, AS:
		return false
	case IDENT:
		return prev.Suffix != 0 || !strings.EqualFold(prev.Text, "of")
	}
	return true
}

// multiLine reports whether a line break inside the brackets follows the
// lambda header at toks[i]. After the matching ")" an optional "As <type>" is
// skipped. The break must come next, and the token after it must not be ")",
// "}", "," or the end of the file.
func multiLine(toks []Token, i int, breakAt map[int]bool) bool {
	k, depth := i+1, 0
	for ; k < len(toks); k++ {
		switch toks[k].Kind {
		case LPAREN, LBRACE:
			depth++
		case RPAREN, RBRACE:
			depth--
		case EOF:
			return false
		}
		if depth == 0 {
			break
		}
	}
	k++
	if k < len(toks) && toks[k].Kind == AS {
		for k, depth = k+1, 0; k < len(toks); k++ {
			kind := toks[k].Kind
			if depth == 0 && (breakAt[k] || kind == RPAREN || kind == RBRACE || kind == COMMA || kind == EOF) {
				break
			}
			switch kind {
			case LPAREN, LBRACE:
				depth++
			case RPAREN, RBRACE:
				depth--
			}
		}
	}
	if k >= len(toks) || !breakAt[k] {
		return false
	}
	switch toks[k].Kind {
	case RPAREN, RBRACE, COMMA, EOF:
		return false
	}
	return true
}
```

Edit: `internal/wasbas/lexer/lexer.go`
Old:
```go
	lx := &lexer{f: f, src: f.Text, lineStart: true}
	lx.run()
	return lx.toks, lx.diags
```
New:
```go
	lx := &lexer{f: f, src: f.Text, lineStart: true}
	lx.run()
	lx.promote()
	return lx.toks, lx.diags
```

Edit: `internal/wasbas/lexer/lexer.go`
Old:
```go
	toks      []Token
	diags     []diag.Diagnostic
}
```
New:
```go
	toks      []Token
	diags     []diag.Diagnostic
	soft      []softBreak // line breaks inside brackets, for promote (softbreak.go)
}
```

Edit: `internal/wasbas/lexer/lexer.go`
Old:
```go
	lx.lineStart = true
	if lx.depth == 0 {
		lx.emit(NEWLINE, start, lx.pos, lx.src[start:lx.pos], 0)
	}
}
```
New:
```go
	lx.lineStart = true
	if lx.depth == 0 {
		lx.emit(NEWLINE, start, lx.pos, lx.src[start:lx.pos], 0)
	} else {
		lx.soft = append(lx.soft, softBreak{at: len(lx.toks), start: start, end: lx.pos})
	}
}
```

Edit: `internal/wasbas/lexer/lexer.go`
Old:
```go
	if multi && lx.depth == 0 {
		lx.emit(NEWLINE, end, end, "", 0)
	}
```
New:
```go
	if multi && lx.depth == 0 {
		lx.emit(NEWLINE, end, end, "", 0)
	} else if multi {
		lx.soft = append(lx.soft, softBreak{at: len(lx.toks), start: end, end: end})
	}
```

```bash
go test ./internal/wasbas/lexer/ -count=1
```
Expected: PASS. This includes `TestSoftBreaks`. `TestP4aPunctuation` still has no NEWLINE inside `{1,\n2}`.

- [ ] **Step 5: Create `object.go` (object expressions, ExprStmt, named arguments)**

File: `internal/wasbas/parser/object.go`
```go
package parser

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/lexer"
	"aurago/internal/wasbas/source"
)

func init() {
	stmtParsers[lexer.ME] = parseObjectStmt
	stmtParsers[lexer.MYBASE] = parseObjectStmt
}

// parseP4aPrimary parses the P4a primaries (Part 0 sections 4.7 and 4.9):
// New, Me, MyBase, Nothing, TypeOf, the casts, lambdas and array literals,
// plus AddressOf (WB4001). ok is false for every other token.
func (p *parser) parseP4aPrimary(t lexer.Token) (ast.Expr, bool) {
	switch t.Kind {
	case lexer.NEW:
		return p.parseNew(), true
	case lexer.ME:
		p.next()
		return p.postfix(&ast.MeExpr{Base: ast.Base{S: t.Span}}), true
	case lexer.MYBASE:
		p.next()
		if p.kind() != lexer.DOT {
			p.expect(lexer.DOT, "'.'")
			return &ast.BadExpr{Base: ast.Base{S: t.Span}}, true
		}
		return p.postfix(&ast.MyBaseExpr{Base: ast.Base{S: t.Span}}), true
	case lexer.NOTHING:
		p.next()
		return &ast.NothingLit{Base: ast.Base{S: t.Span}}, true
	case lexer.TYPEOF:
		return p.parseTypeOf(), true
	case lexer.DIRECTCAST, lexer.TRYCAST, lexer.CTYPE:
		return p.parseCast(), true
	case lexer.SUB, lexer.FUNCTION:
		if p.peekKind(1) == lexer.LPAREN {
			return p.parseLambda(), true
		}
	case lexer.LBRACE:
		return p.parseArrayLit(), true
	case lexer.IDENT:
		if isWord(t, "addressof") && p.peekKind(1) == lexer.IDENT {
			p.next()
			name := p.next()
			p.errorAt(t.Span, "WB4001", "feature", "AddressOf")
			return &ast.BadExpr{Base: ast.Base{S: source.Span{Start: t.Span.Start, End: name.Span.End}}}, true
		}
	}
	return nil, false
}

// parseNew parses "New T[(args)]" and a following ".member" chain. Without a
// type it returns a BadExpr. A misplaced named argument (WB1032) stays in Args.
func (p *parser) parseNew() ast.Expr {
	t := p.next()
	typ := p.typeRef(false)
	if typ == nil {
		return &ast.BadExpr{Base: ast.Base{S: t.Span}}
	}
	n := &ast.NewExpr{Type: typ}
	if p.got(lexer.LPAREN) {
		n.Args = p.parseArgList()
	}
	n.S = p.span(t.Span.Start)
	return p.postfixDot(n)
}

// parseTypeOf parses "TypeOf x Is T" or "TypeOf x IsNot T". x is parsed above
// the comparison level, so "TypeOf a Is B AndAlso c" works.
func (p *parser) parseTypeOf() ast.Expr {
	t := p.next()
	x := p.parseBinary(precCompare + 1)
	op := p.cur()
	if op.Kind != lexer.IS && op.Kind != lexer.ISNOT {
		p.errorAt(op.Span, "WB1010", "expected", "'Is' or 'IsNot'", "found", describe(op))
		return &ast.BadExpr{Base: ast.Base{S: p.span(t.Span.Start)}}
	}
	p.next()
	typ := p.typeRef(false)
	if typ == nil {
		return &ast.BadExpr{Base: ast.Base{S: p.span(t.Span.Start)}}
	}
	return &ast.TypeOfExpr{Base: ast.Base{S: p.span(t.Span.Start)}, X: x, Type: typ, Not: op.Kind == lexer.ISNOT}
}

// parseCast parses DirectCast(x, T), TryCast(x, T) or CType(x, T) and a
// following ".member" chain. Without a type it returns a BadExpr.
func (p *parser) parseCast() ast.Expr {
	t := p.next()
	kind := ast.CastDirect
	switch t.Kind {
	case lexer.TRYCAST:
		kind = ast.CastTry
	case lexer.CTYPE:
		kind = ast.CastCType
	}
	if _, ok := p.expect(lexer.LPAREN, "'('"); !ok {
		return &ast.BadExpr{Base: ast.Base{S: t.Span}}
	}
	x := p.parseExpr()
	var typ *ast.TypeRef
	if _, ok := p.expect(lexer.COMMA, "','"); ok {
		typ = p.typeRef(true)
	}
	p.expect(lexer.RPAREN, "')'")
	if typ == nil {
		return &ast.BadExpr{Base: ast.Base{S: p.span(t.Span.Start)}}
	}
	return p.postfixDot(&ast.CastExpr{Base: ast.Base{S: p.span(t.Span.Start)}, Kind: kind, X: x, Type: typ})
}

// parseArrayLit parses "{a, b, ...}"; "{}" has no elements.
func (p *parser) parseArrayLit() ast.Expr {
	t := p.next()
	a := &ast.ArrayLit{}
	if !p.got(lexer.RBRACE) {
		for {
			a.Elems = append(a.Elems, p.parseExpr())
			if !p.got(lexer.COMMA) {
				break
			}
		}
		p.expect(lexer.RBRACE, "',' or '}'")
	}
	a.S = p.span(t.Span.Start)
	return a
}

// postfixDot continues x with postfix when a "." follows: (New T(1)).M,
// CType(o, T).M, (x).M. A "(" directly after x is not taken.
func (p *parser) postfixDot(x ast.Expr) ast.Expr {
	if p.kind() != lexer.DOT {
		return x
	}
	return p.postfix(x)
}

// parseObjectStmt parses a statement that starts with Me or MyBase: an
// assignment (Me.X = 1, Me(i) = v) or a call (Me.Update, MyBase.New(x)).
func parseObjectStmt(p *parser) ast.Stmt {
	t := p.cur()
	target := p.parsePrimary()
	if op, ok := assignOp(p.kind()); ok {
		if _, isBad := target.(*ast.BadExpr); !isBad {
			p.next()
			value := p.parseExpr()
			return &ast.AssignStmt{Base: ast.Base{S: p.span(t.Span.Start)}, Target: target, Op: op, Value: value}
		}
	}
	return p.exprStmt(t, target)
}

// exprStmt finishes a statement that is neither an assignment nor a CallStmt
// shape. A call or member chain that ends the statement becomes an ExprStmt
// (a(i).M(1), Me.M, F(Of T)(1)). A BadExpr gives a silent BadStmt. Anything
// else is WB1010 "expected '='".
func (p *parser) exprStmt(t lexer.Token, x ast.Expr) ast.Stmt {
	switch x.(type) {
	case *ast.BadExpr:
		p.skipToEOS()
		return p.bad(t)
	case *ast.CallExpr, *ast.SelectorExpr:
		if p.isEOS() {
			return &ast.ExprStmt{Base: ast.Base{S: x.Span()}, X: x}
		}
	}
	p.errorAt(p.cur().Span, "WB1010", "expected", "'='", "found", describe(p.cur()))
	p.skipToEOS()
	return p.bad(t)
}

// parseArg parses one argument: "name:=value" (NamedArg) or an expression.
func (p *parser) parseArg() ast.Expr {
	if p.kind() == lexer.IDENT && p.peekKind(1) == lexer.COLONEQ {
		name := p.ident()
		p.next()
		v := p.parseExpr()
		return &ast.NamedArg{Base: ast.Base{S: source.Span{Start: name.S.Start, End: v.Span().End}}, Name: name, Value: v}
	}
	return p.parseExpr()
}

// misplaced returns the first positional argument after a named one, or nil.
// Omitted (nil) arguments do not count.
func misplaced(args []ast.Expr) ast.Expr {
	named := false
	for _, a := range args {
		switch a.(type) {
		case nil:
		case *ast.NamedArg:
			named = true
		default:
			if named {
				return a
			}
		}
	}
	return nil
}

// checkNamedOrder reports WB1032 at the first positional argument after a named
// one.
func (p *parser) checkNamedOrder(args []ast.Expr) {
	if a := misplaced(args); a != nil {
		p.errorAt(a.Span(), "WB1032")
	}
}
```

- [ ] **Step 6: Create `lambda.go` and `blocks.go`**

File: `internal/wasbas/parser/lambda.go`
```go
package parser

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/lexer"
)

// parseLambda parses a lambda at "Sub(" or "Function(" (Part 0 section 4.9).
//   - Multi-line: a Function with "As T" after its parameters, or a header
//     that ends the line. The body runs to End Sub or End Function.
//   - Single-line Function: one expression. Single-line Sub: one statement.
//     Both extend as far right as possible.
func (p *parser) parseLambda() ast.Expr {
	t := p.next()
	l := &ast.LambdaExpr{Sub: t.Kind == lexer.SUB}
	p.next()
	l.Params = p.parseParams()
	if !l.Sub && p.got(lexer.AS) {
		l.Result = p.parseTypeRef()
		l.Multi = true
		if k := p.kind(); k != lexer.NEWLINE && k != lexer.COLON && k != lexer.EOF {
			p.errorAt(p.cur().Span, "WB1012", "found", describe(p.cur()))
			p.skipToEOS()
		}
	}
	switch k := p.kind(); {
	case l.Multi || k == lexer.NEWLINE || k == lexer.COLON || k == lexer.EOF:
		l.Multi = true
		p.lambdaBody(l, t)
	case l.Sub:
		l.Body = p.lambdaStmt()
	default:
		l.Expr = p.parseExpr()
	}
	l.S = p.span(t.Span.Start)
	return l
}

// lambdaStmt parses the one statement of a single-line Sub lambda. A block
// statement there is WB1031.
func (p *parser) lambdaStmt() []ast.Stmt {
	t := p.cur()
	if name := singleLineForbidden(t.Kind); name != "" {
		p.errorAt(t.Span, "WB1031", "member", name, "container", "a single-line lambda")
		p.skipToEOS()
		return nil
	}
	save := p.proc
	p.proc = &ast.ProcDecl{}
	defer func() { p.proc = save }()
	if s := p.parseStmt(); s != nil {
		return []ast.Stmt{s}
	}
	return nil
}

// lambdaBody parses the body of a multi-line lambda through End Sub or End
// Function. The body sees no outer blocks (Exit For cannot leave the lambda),
// but they still count against the block depth limit. Return follows the
// lambda's Sub or Function kind.
func (p *parser) lambdaBody(l *ast.LambdaExpr, t lexer.Token) {
	name, kind := "Function", ast.BlockFunction
	if l.Sub {
		name, kind = "Sub", ast.BlockSub
	}
	open, proc, single := p.open, p.proc, p.singleLine
	p.outerDepth += len(open)
	p.open, p.proc, p.singleLine = nil, &ast.ProcDecl{Function: !l.Sub}, 0
	if p.push(name, kind, t.Span) {
		l.Body = p.parseBlock()
		l.EndSpan = p.endBlock(t, name)
	}
	p.open, p.proc, p.singleLine = open, proc, single
	p.outerDepth -= len(open)
}
```

File: `internal/wasbas/parser/blocks.go`
```go
package parser

import (
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/lexer"
)

func init() {
	stmtParsers[lexer.TRY] = parseTry
	stmtParsers[lexer.THROW] = parseThrow
}

// parseTry parses Try ... [Catch ...]... [Finally ...] End Try (Part 0
// section 4.11). The whole statement is one Try block, so Exit Try works in
// the body, the Catch clauses and Finally.
//   - A Catch or Finally after Finally is WB1031 and dropped.
//   - A Try with neither Catch nor Finally is WB1013.
func parseTry(p *parser) ast.Stmt {
	t := p.next()
	s := &ast.TryStmt{}
	p.endStmt()
	if !p.push("Try", ast.BlockTry, t.Span) {
		s.S = p.span(t.Span.Start)
		return s
	}
	s.Body = p.parseBlock()
	for {
		c := p.cur()
		if c.Kind != lexer.CATCH && c.Kind != lexer.FINALLY {
			break
		}
		p.next()
		cl := &ast.CatchClause{}
		if c.Kind == lexer.CATCH {
			p.catchHeader(cl)
		}
		p.endStmt()
		cl.Body = p.parseBlock()
		cl.S = p.span(c.Span.Start)
		switch {
		case s.HasFinally:
			p.errorAt(c.Span, "WB1031", "member", tokenWord(c), "container", "a Try block after Finally")
		case c.Kind == lexer.CATCH:
			s.Catches = append(s.Catches, cl)
		default:
			s.HasFinally, s.FinallySpan, s.Finally = true, c.Span, cl.Body
		}
	}
	s.EndSpan = p.endBlock(t, "Try")
	if len(s.Catches) == 0 && !s.HasFinally {
		p.errorAt(t.Span, "WB1013", "opener", "Try", "closer", "Catch or Finally")
	}
	p.pop()
	s.S = p.span(t.Span.Start)
	return s
}

// catchHeader parses "[e [As T]] [When cond]" after Catch.
func (p *parser) catchHeader(cl *ast.CatchClause) {
	if p.kind() == lexer.IDENT && !p.whenAhead() {
		cl.Var = p.ident()
		if p.got(lexer.AS) {
			cl.Type = p.typeRef(false)
		}
	}
	if p.whenAhead() {
		p.next()
		cl.When = p.parseExpr()
	}
}

// whenAhead reports the word When starting a Catch filter. It does not count
// when As or the end of the statement follows, so a variable named When stays
// a name.
func (p *parser) whenAhead() bool {
	return isWord(p.cur(), "when") && p.peekKind(1) != lexer.AS && !p.eosAt(1)
}

// parseThrow parses Throw [expr].
func parseThrow(p *parser) ast.Stmt {
	t := p.next()
	s := &ast.ThrowStmt{}
	if !p.isEOS() {
		s.X = p.parseExpr()
	}
	s.S = p.span(t.Span.Start)
	return s
}

// parseForEach parses "For Each x [As T] In e ... Next [x]" after the For
// token t. The block is a For block, so Exit For and Continue For work in it.
// A missing In is WB1010, and a wrong Next name WB1015.
func (p *parser) parseForEach(t lexer.Token) ast.Stmt {
	p.next()
	s := &ast.ForEachStmt{Var: p.ident()}
	if p.got(lexer.AS) {
		s.Type = p.parseTypeRef()
	}
	if isWord(p.cur(), "in") {
		p.next()
		s.In = p.parseExpr()
	} else {
		p.errorAt(p.cur().Span, "WB1010", "expected", "'In'", "found", describe(p.cur()))
	}
	p.endStmt()
	if !p.push("For", ast.BlockFor, t.Span) {
		s.S = p.span(t.Span.Start)
		return s
	}
	s.Body = p.parseBlock()
	p.pop()
	if p.got(lexer.NEXT) {
		if p.kind() == lexer.IDENT {
			s.NextVar = p.ident()
			if !strings.EqualFold(s.NextVar.Name, s.Var.Name) {
				p.errorAt(s.NextVar.S, "WB1015", "found", s.NextVar.Name, "expected", s.Var.Name)
			}
		}
	} else {
		p.missing(t, "For")
	}
	s.S = p.span(t.Span.Start)
	return s
}
```

- [ ] **Step 7: Edit `expr.go`: Is/IsNot, the P4a primaries, postfix chains, named arguments**

Edit: `internal/wasbas/parser/expr.go`
Old:
```go
const (
	precNotOperand   = 7
	precUnaryOperand = 14
)
```
New:
```go
const (
	precNotOperand   = 7
	precCompare      = 7
	precUnaryOperand = 14
)
```

Edit: `internal/wasbas/parser/expr.go`
Old:
```go
		t := p.cur()
		op, prec := binaryOp(t.Kind)
		if prec == 0 || prec < minPrec {
			return x
		}
```
New:
```go
		t := p.cur()
		if (t.Kind == lexer.IS || t.Kind == lexer.ISNOT) && minPrec <= precCompare {
			p.next()
			y := p.parseBinary(precCompare + 1)
			x = &ast.IsExpr{Base: ast.Base{S: source.Span{Start: x.Span().Start, End: y.Span().End}}, X: x, Y: y, Not: t.Kind == lexer.ISNOT, OpSpan: t.Span}
			continue
		}
		op, prec := binaryOp(t.Kind)
		if prec == 0 || prec < minPrec {
			return x
		}
```

Edit: `internal/wasbas/parser/expr.go`
Old:
```go
func (p *parser) parsePrimary() ast.Expr {
	t := p.cur()
	switch t.Kind {
```
New:
```go
func (p *parser) parsePrimary() ast.Expr {
	t := p.cur()
	if x, ok := p.parseP4aPrimary(t); ok {
		return x
	}
	switch t.Kind {
```

Edit: `internal/wasbas/parser/expr.go`
Old:
```go
		p.next()
		x := p.parseExpr()
		p.expect(lexer.RPAREN, "')'")
		return &ast.ParenExpr{Base: ast.Base{S: p.span(t.Span.Start)}, X: x}
```
New:
```go
		p.next()
		x := p.parseExpr()
		p.expect(lexer.RPAREN, "')'")
		return p.postfixDot(&ast.ParenExpr{Base: ast.Base{S: p.span(t.Span.Start)}, X: x})
```

Edit: `internal/wasbas/parser/expr.go`
Old:
```go
// parsePostfixName parses a name followed by any number of "(args)" and ".field".
func (p *parser) parsePostfixName() ast.Expr {
	var x ast.Expr = p.ident()
	for {
		switch p.kind() {
		case lexer.LPAREN:
			p.next()
			args := p.parseArgList()
			x = &ast.CallExpr{Base: ast.Base{S: p.span(x.Span().Start)}, Fun: x, Args: args}
		case lexer.DOT:
			p.next()
			if p.kind() != lexer.IDENT {
				p.expect(lexer.IDENT, "field name")
				return x
			}
			sel := p.ident()
			x = &ast.SelectorExpr{Base: ast.Base{S: source.Span{Start: x.Span().Start, End: sel.S.End}}, X: x, Sel: sel}
		default:
			return x
		}
	}
}
```
New:
```go
// parsePostfixName parses a name followed by any number of "(args)",
// ".member" and "(Of ...)" (postfix).
func (p *parser) parsePostfixName() ast.Expr { return p.postfix(p.ident()) }

// postfix parses "(args)", ".member" and "(Of T, ...)" after x. "(Of ...)"
// follows only a name or a member (GenericExpr), and after "." the keyword New
// is a member name. A call whose arguments put a positional argument after a
// named one (WB1032) turns the whole chain into a BadExpr.
func (p *parser) postfix(x ast.Expr) ast.Expr {
	bad := false
loop:
	for {
		switch p.kind() {
		case lexer.LPAREN:
			if p.ofAhead() && isGenericBase(x) {
				args := p.parseTypeArgs()
				x = &ast.GenericExpr{Base: ast.Base{S: p.span(x.Span().Start)}, X: x, Args: args}
				continue
			}
			p.next()
			args := p.parseArgList()
			bad = bad || misplaced(args) != nil
			x = &ast.CallExpr{Base: ast.Base{S: p.span(x.Span().Start)}, Fun: x, Args: args}
		case lexer.DOT:
			p.next()
			sel := p.memberName()
			if sel == nil {
				break loop
			}
			x = &ast.SelectorExpr{Base: ast.Base{S: source.Span{Start: x.Span().Start, End: sel.S.End}}, X: x, Sel: sel}
		default:
			break loop
		}
	}
	if bad {
		return &ast.BadExpr{Base: ast.Base{S: x.Span()}}
	}
	return x
}

// isGenericBase reports whether "(Of ...)" may follow x: a name or a member.
func isGenericBase(x ast.Expr) bool {
	switch x.(type) {
	case *ast.Ident, *ast.SelectorExpr:
		return true
	}
	return false
}

// memberName reads the name after "."; the keyword New counts as a name
// (MyBase.New). nil after WB1010.
func (p *parser) memberName() *ast.Ident {
	if p.kind() == lexer.NEW {
		t := p.next()
		return &ast.Ident{Base: ast.Base{S: t.Span}, Name: "New"}
	}
	if p.kind() != lexer.IDENT {
		p.expect(lexer.IDENT, "field name")
		return nil
	}
	return p.ident()
}
```

Edit: `internal/wasbas/parser/expr.go`
Old:
```go
		if p.kind() == lexer.COMMA || p.kind() == lexer.RPAREN {
			args = append(args, nil)
		} else {
			args = append(args, p.parseExpr())
		}
		if p.got(lexer.COMMA) {
			continue
		}
		p.expect(lexer.RPAREN, "',' or ')'")
		return args
```
New:
```go
		if p.kind() == lexer.COMMA || p.kind() == lexer.RPAREN {
			args = append(args, nil)
		} else {
			args = append(args, p.parseArg())
		}
		if p.got(lexer.COMMA) {
			continue
		}
		p.expect(lexer.RPAREN, "',' or ')'")
		p.checkNamedOrder(args)
		return args
```

- [ ] **Step 8: Edit `stmt.go`, `parser.go`, `decl.go` and `control.go`**

Edit: `internal/wasbas/parser/stmt.go`
Old:
```go
	for _, k := range []lexer.Kind{lexer.GOSUB, lexer.ON, lexer.TRY} {
```
New:
```go
	for _, k := range []lexer.Kind{lexer.GOSUB, lexer.ON} {
```

Edit: `internal/wasbas/parser/stmt.go`
Old:
```go
	case lexer.ELSEIF:
		p.errorAt(t.Span, "WB1014", "closer", "ElseIf", "opener", name)
	default:
```
New:
```go
	case lexer.ELSEIF:
		p.errorAt(t.Span, "WB1014", "closer", "ElseIf", "opener", name)
	case lexer.CATCH, lexer.FINALLY:
		p.errorAt(t.Span, "WB1014", "closer", tokenWord(t), "opener", name)
	default:
```

Edit: `internal/wasbas/parser/stmt.go`
Old:
```go
		target := p.parsePostfixName()
		if op, ok := assignOp(p.kind()); ok {
```
New:
```go
		target := p.parsePostfixName()
		if _, isBad := target.(*ast.BadExpr); isBad {
			p.skipToEOS()
			return p.bad(t)
		}
		if op, ok := assignOp(p.kind()); ok {
```

Edit: `internal/wasbas/parser/stmt.go`
Old:
```go
		if cs, ok := p.qualifiedCall(target, t.Span.Start); ok {
			return cs
		}
		p.errorAt(p.cur().Span, "WB1010", "expected", "'='", "found", describe(p.cur()))
		p.skipToEOS()
		return p.bad(t)
	}
	name := p.ident()
	args := p.parseBareArgs()
	return &ast.CallStmt{Base: ast.Base{S: p.span(t.Span.Start)}, Name: name, Args: args}
}
```
New:
```go
		if cs, ok := p.qualifiedCall(target, t.Span.Start); ok {
			if misplaced(cs.Args) != nil {
				return p.bad(t)
			}
			return cs
		}
		return p.exprStmt(t, target)
	}
	name := p.ident()
	args := p.parseBareArgs()
	if misplaced(args) != nil {
		return p.bad(t)
	}
	return &ast.CallStmt{Base: ast.Base{S: p.span(t.Span.Start)}, Name: name, Args: args}
}
```

Edit: `internal/wasbas/parser/stmt.go`
Old:
```go
// parseBareArgs parses call arguments without parentheses ("Locate , 5").
func (p *parser) parseBareArgs() []ast.Expr {
	if p.isEOS() {
		return nil
	}
	var args []ast.Expr
	for {
		switch {
		case p.kind() == lexer.COMMA:
			args = append(args, nil)
		case p.isEOS():
			return append(args, nil)
		default:
			args = append(args, p.parseExpr())
		}
		if !p.got(lexer.COMMA) {
			return args
		}
	}
}
```
New:
```go
// parseBareArgs parses call arguments without parentheses ("Locate , 5",
// "Move dx:=1"). A positional argument after a named one is WB1032.
func (p *parser) parseBareArgs() []ast.Expr {
	if p.isEOS() {
		return nil
	}
	var args []ast.Expr
	for {
		switch {
		case p.kind() == lexer.COMMA:
			args = append(args, nil)
		case p.isEOS():
			args = append(args, nil)
			p.checkNamedOrder(args)
			return args
		default:
			args = append(args, p.parseArg())
		}
		if !p.got(lexer.COMMA) {
			p.checkNamedOrder(args)
			return args
		}
	}
}
```

Edit: `internal/wasbas/parser/stmt.go`
Old:
```go
	if p.got(lexer.LPAREN) {
		s.Args = p.parseArgList()
	} else {
		s.Args = p.parseBareArgs()
	}
	s.S = p.span(t.Span.Start)
	return s
```
New:
```go
	if p.got(lexer.LPAREN) {
		s.Args = p.parseArgList()
	} else {
		s.Args = p.parseBareArgs()
	}
	s.S = p.span(t.Span.Start)
	if misplaced(s.Args) != nil {
		return p.bad(t)
	}
	return s
```

Edit: `internal/wasbas/parser/stmt.go`
Old:
```go
	case lexer.SELECT:
		return ast.BlockSelect, true
	}
	return 0, false
```
New:
```go
	case lexer.SELECT:
		return ast.BlockSelect, true
	case lexer.TRY:
		return ast.BlockTry, true
	}
	return 0, false
```

Edit: `internal/wasbas/parser/stmt.go`
Old:
```go
		p.errorAt(p.cur().Span, "WB1010", "expected", "For, Do, While, Sub, Function or Select", "found", describe(p.cur()))
```
New:
```go
		p.errorAt(p.cur().Span, "WB1010", "expected", "For, Do, While, Sub, Function, Select or Try", "found", describe(p.cur()))
```

Edit: `internal/wasbas/parser/stmt.go`
Old:
```go
	case lexer.ON:
		feature = "On ... GoTo"
	case lexer.TRY:
		feature = "Try"
	}
```
New:
```go
	case lexer.ON:
		feature = "On ... GoTo"
	}
```

Edit: `internal/wasbas/parser/parser.go`
Old:
```go
		case lexer.OPERATOR:
			return "Operator"
		case lexer.IDENT:
```
New:
```go
		case lexer.OPERATOR:
			return "Operator"
		case lexer.TRY:
			return "Try"
		case lexer.IDENT:
```

Edit: `internal/wasbas/parser/parser.go`
Old:
```go
	case lexer.CASE:
		return "Select"
	}
	return ""
}
```
New:
```go
	case lexer.CASE:
		return "Select"
	case lexer.CATCH, lexer.FINALLY:
		return "Try"
	}
	return ""
}
```

Edit: `internal/wasbas/parser/decl.go`
Old:
```go
	if p.got(lexer.AS) {
		v.Type = p.parseTypeRef()
	}
	if p.got(lexer.EQ) {
		v.Init = p.parseExpr()
	}
```
New:
```go
	if p.got(lexer.AS) {
		if p.kind() == lexer.NEW {
			v.Init = p.parseNew()
		} else {
			v.Type = p.parseTypeRef()
		}
	}
	if v.Init == nil && p.got(lexer.EQ) {
		v.Init = p.parseExpr()
	}
```

Edit: `internal/wasbas/parser/control.go`
Old:
```go
	if p.kind() == lexer.IDENT && strings.EqualFold(p.cur().Text, "each") && p.peekKind(1) == lexer.IDENT {
		p.errorAt(t.Span, "WB4001", "feature", "For Each")
		p.skipToEOS()
		return p.bad(t)
	}
```
New:
```go
	if p.kind() == lexer.IDENT && strings.EqualFold(p.cur().Text, "each") && p.peekKind(1) == lexer.IDENT {
		return p.parseForEach(t)
	}
```

- [ ] **Step 9: Build, then run the parser unit tests**

```bash
go build ./internal/wasbas/... && go test ./internal/wasbas/parser/ -run '(?i)(Control|Declaration|Statement|ErrorMessages|ExpressionDepth|SimpleStatements|ModuleSyntax)' -count=1
```
Expected: the build succeeds, and `ok  aurago/internal/wasbas/parser`. This covers:
- the new For Each, Try, Exit Try, Catch-after-Finally and stray Catch rows;
- the unchanged pins `x = (1 + 2` (WB1010@1:11), `WB5002@1:517` and `a(1).b += 2`.

- [ ] **Step 10: Generate the `p4a_expr_stmt` parse golden (goldens update) and review it**

This step rewrites goldens: `-update` writes `p4a_expr_stmt.ast`. The `-run` filter keeps every other golden as it is.

```bash
go test ./internal/wasbas/parser/ -run 'TestParseGoldens/p4a_expr_stmt' -update -count=1
git status --short -- internal/wasbas/testdata/parse
```
Expected:
- `ok  aurago/internal/wasbas/parser`;
- `git status` lists only the untracked `p4a_expr_stmt.bas` and `p4a_expr_stmt.ast`, with no `M` line.

Review `internal/wasbas/testdata/parse/p4a_expr_stmt.ast` against this checklist. If an item does not match, fix the parser (not the golden) and generate the golden again.
1. There is no `Diagnostics:` section.
2. **Body statement types, in order:** ClassDecl `@2:1-9:10`, six DimStmt, IfStmt, three DimStmt, CallStmt, CallStmt, `ExprStmt @24:1-24:19`, CallStmt, `ExprStmt @26:1-26:23`, `CallStmt @27:1-29:14`, `ForEachStmt @30:1-32:7`, `TryStmt @33:1-41:8 hasFinally=true`, PrintStmt, AssignStmt, PrintStmt.
3. **Ball:**
   - Sub New's body holds `ExprStmt @6:9-6:22`. Its X is a CallExpr whose Fun is a SelectorExpr with `X: MyBaseExpr` and `Sel: Ident ... name="New"`.
   - Then an AssignStmt whose Target is `SelectorExpr @7:9-7:13` with `X: MeExpr @7:9-7:11`.
4. **DimVar b:** no Type; `Init: NewExpr @11:10-11:21` with TypeRef Ball and Args IntLit 2.
5. **DimVar xs:** `dynamic=true rank=1`, TypeRef Integer, and `Init: ArrayLit @12:23-12:32` with three IntLit.
6. **twice:** Type TypeRef with `Func: FuncTypeRef` (Params Integer, Result Integer); `Init: LambdaExpr @13:45-13:73` with Params x and `Expr:` BinaryExpr, and no Body.
7. **show:** Type FuncTypeRef `sub=true`; `Init: LambdaExpr @14:27-14:51 sub=true` with `Body:` PrintStmt `@14:44-14:51`.
8. **add:** `Init: LambdaExpr @15:52-17:13 multi=true` with Result Integer and `Body:` ReturnStmt.
9. **IfStmt** `singleLine=true`: Cond is the AndAlso BinaryExpr. Its X is `IsExpr ... not=true` with `Y: NothingLit`, and its Y is a TypeOfExpr with TypeRef Ball.
10. **The casts:** o has `CastExpr @19:19-19:39 kind=direct`, t has `kind=try`, and n has `kind=ctype` with X FloatLit.
11. **Move:** `CallStmt @22:1-22:19` with two `NamedArg`, the first `@22:6-22:11` (Name dx, Value IntLit 1).
12. **s.Update:** a CallStmt with `Qual: Ident ... name="s"`.
13. **Line 24 ExprStmt:** CallExpr, then Fun SelectorExpr `Draw`, then X CallExpr `Parts(0)`.
14. **Line 26 ExprStmt:** CallExpr whose Fun is `GenericExpr @26:1-26:17` (X Ident Pick, Args TypeRef Integer).
15. **xs.Sort:** CallStmt with Qual xs, Name Sort and one argument `LambdaExpr @27:9-29:13 multi=true`.
16. **ForEachStmt:** Var v, Type Integer, In Ident xs, Body PrintStmt, NextVar v.
17. **TryStmt:**
    - Body ThrowStmt with `X: NewExpr` (Oops, 1);
    - `CatchClause @35:1-36:13` with Var e, Type Oops, `When:` BinaryExpr and Body `ExitStmt ... kind=try`;
    - `CatchClause @37:1-38:10` with Body ThrowStmt without X;
    - `Finally:` PrintStmt.
18. **Line 42:** the PrintStmt item is `SelectorExpr @42:7-42:22` whose X is `ParenExpr @42:7-42:20` around `NewExpr @42:8-42:19`.
19. **Line 43** assigns `NothingLit @43:5-43:12`. **Line 44** prints `IsExpr @44:7-44:19` (no `not=`).

- [ ] **Step 11: Run the lexer, parser, sema and format packages, and the format checks**

```bash
go test ./internal/wasbas/lexer/ ./internal/wasbas/parser/ -count=1
```
Expected: PASS. The old parse goldens and `p4a_class.ast` stay byte-identical.

```bash
go test ./internal/wasbas/sema/ ./internal/wasbas/format/ -count=1
```
Expected: PASS.
- `TestExpect/p4a_syntax` matches its 25 expectations.
- B0's coverage test accepts WB1031 and WB1032: they are still in its pending list and now also have expectations (contract C8). If it instead reports these two codes as "pending but covered", delete exactly those two entries from the pending list in `internal/wasbas/sema/coverage_test.go`, rerun, and add that file to the commit below.
- `TestFormatCorpus` skips `p4a_syntax.bas`, because the file has parse errors.

```bash
gofmt -l internal/wasbas/lexer internal/wasbas/parser && go vet ./internal/wasbas/lexer/ ./internal/wasbas/parser/
```
Expected: no output.

- [ ] **Step 12: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): parse P4a expressions, lambdas, For Each, Try/Throw and named arguments" -- internal/wasbas/lexer/lexer.go internal/wasbas/lexer/softbreak.go internal/wasbas/lexer/softbreak_test.go internal/wasbas/parser/expr.go internal/wasbas/parser/stmt.go internal/wasbas/parser/parser.go internal/wasbas/parser/decl.go internal/wasbas/parser/control.go internal/wasbas/parser/object.go internal/wasbas/parser/lambda.go internal/wasbas/parser/blocks.go internal/wasbas/parser/control_test.go internal/wasbas/testdata/parse/p4a_expr_stmt.bas internal/wasbas/testdata/parse/p4a_expr_stmt.ast internal/wasbas/testdata/sema/p4a_syntax.bas
```
Expected: detect-changes lists the lexer and parser symbols (partial or UNKNOWN is normal for WasBas); the helper prints the new commit on `main`.

### Task A5: Formatter: new blocks, accessors, multi-line lambdas and modifier-led declarations

**Precondition:** A4 is committed.

**Files:**
- Modify: `internal/wasbas/format/format.go` (full rewrite), `internal/wasbas/format/layout.go` (full rewrite)
- Test: create `internal/wasbas/format/p4a_test.go`

Notes:
- Contract C7 holds the rules. `format.go` collects the parse-derived marks:
  - flat headers: interface members, `MustOverride`, properties without Get/Set;
  - accessor words;
  - the `Sub`/`Function` keyword of multi-line lambdas.
- `layout.go` gains three things:
  - it skips modifier words;
  - it handles the new block keywords and `End Get`/`End Set`;
  - it treats a lambda keyword in the middle of a statement as an opener.
- Change request 10 applies here. Bodies after `Public Sub`/`Private Function`/`Public Type` are now indented. No test pins the old output.
- The formatter does not touch line breaks. A promoted soft break (A4) is a NEWLINE token with non-empty text, so `layout` already treats the next line as the start of a logical line and re-indents it. A break that stays suppressed is still a continuation line.

- [ ] **Step 1: Write the failing round-trip test**

File: `internal/wasbas/format/p4a_test.go`
```go
package format

import (
	"regexp"
	"strings"
	"testing"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/parser"
	"aurago/internal/wasbas/source"
)

// spanText matches the " @l:c-l:c" span of a line in the .ast form.
var spanText = regexp.MustCompile(` @[0-9]+:[0-9]+-[0-9]+:[0-9]+`)

// parseDump parses text and returns its .ast form without spans and in lower
// case, because formatting moves tokens and respells keywords.
func parseDump(t *testing.T, text string) string {
	t.Helper()
	file, ds := parser.ParseFile(source.NewFileSet().Add("t.bas", text))
	if diag.HasErrors(ds) {
		t.Fatalf("parse errors: %v", ds)
	}
	var b strings.Builder
	if err := ast.Fprint(&b, file); err != nil {
		t.Fatal(err)
	}
	return strings.ToLower(spanText.ReplaceAllString(b.String(), ""))
}

// TestP4aRoundTrip formats one file with every P4a block (contract C7). The
// new blocks, accessors and multi-line lambda bodies are indented, header-only
// members are not, keywords take their canonical spelling, the result is
// stable, and it parses to the same tree. Run also covers change request 10:
// the body of a Public Sub is indented.
func TestP4aRoundTrip(t *testing.T) {
	in := lines(
		"interface IShape",
		"  function Area() as Double",
		"ReadOnly property Name as String",
		"end interface",
		"enum Colour",
		"Red",
		"        Green = 5",
		"end enum",
		"MustInherit class Shape",
		"implements IShape",
		"MustOverride function Area() as Double",
		"Public property Name as String",
		"end class",
		"class Box(Of T)",
		"inherits Shape",
		"Private items() as T",
		"Public property Count as Integer",
		"Get",
		"return 0",
		"end Get",
		"Set(value as Integer)",
		"print value",
		"end Set",
		"end property",
		"sub new(n as Integer)",
		"mybase.new()",
		"me.Count = n",
		"end sub",
		"Overrides function Area() as Double",
		"return 1",
		"end function",
		"Public shared operator +(a as Box(Of T), b as Box(Of T)) as Box(Of T)",
		"return a",
		"end operator",
		"end class",
		"type Pt",
		"X as Double",
		"sub Reset()",
		"X = 0",
		"end sub",
		"end type",
		"Public sub Run(xs() as Integer)",
		"for Each x as Integer In xs",
		"try",
		"if x > 2 then throw new Oops(x)",
		"dim o as Object = directcast(x, Object)",
		"if typeof o is Shape andalso o isnot nothing then exit try",
		"catch e as Oops When e.Code > 0",
		"print e.Code",
		"throw",
		"finally",
		"print \"done\"",
		"end try",
		"next",
		"end sub",
		"dim twice as function(Integer) as Integer = function(v as Integer) as Integer",
		"return v * 2",
		"end function",
		"Apply(sub(v as Integer)",
		"print v",
		"end sub, 3)",
	)
	want := lines(
		"Interface IShape",
		"    Function Area() As Double",
		"    ReadOnly Property Name As String",
		"End Interface",
		"Enum Colour",
		"    Red",
		"    Green = 5",
		"End Enum",
		"MustInherit Class Shape",
		"    Implements IShape",
		"    MustOverride Function Area() As Double",
		"    Public Property Name As String",
		"End Class",
		"Class Box(Of T)",
		"    Inherits Shape",
		"    Private items() As T",
		"    Public Property Count As Integer",
		"        Get",
		"            Return 0",
		"        End Get",
		"        Set(value As Integer)",
		"            Print value",
		"        End Set",
		"    End Property",
		"    Sub New(n As Integer)",
		"        MyBase.New()",
		"        Me.Count = n",
		"    End Sub",
		"    Overrides Function Area() As Double",
		"        Return 1",
		"    End Function",
		"    Public Shared Operator +(a As Box(Of T), b As Box(Of T)) As Box(Of T)",
		"        Return a",
		"    End Operator",
		"End Class",
		"Type Pt",
		"    X As Double",
		"    Sub Reset()",
		"        X = 0",
		"    End Sub",
		"End Type",
		"Public Sub Run(xs() As Integer)",
		"    For Each x As Integer In xs",
		"        Try",
		"            If x > 2 Then Throw New Oops(x)",
		"            Dim o As Object = DirectCast(x, Object)",
		"            If TypeOf o Is Shape AndAlso o IsNot Nothing Then Exit Try",
		"        Catch e As Oops When e.Code > 0",
		"            Print e.Code",
		"            Throw",
		"        Finally",
		"            Print \"done\"",
		"        End Try",
		"    Next",
		"End Sub",
		"Dim twice As Function(Integer) As Integer = Function(v As Integer) As Integer",
		"    Return v * 2",
		"End Function",
		"Apply(Sub(v As Integer)",
		"    Print v",
		"End Sub, 3)",
	)
	got := formatOK(t, in)
	if got != want {
		t.Errorf("p4a:\n--- got\n%s--- want\n%s", got, want)
	}
	if a, b := parseDump(t, in), parseDump(t, got); a != b {
		t.Errorf("formatting changed the parse:\n--- input\n%s--- output\n%s", a, b)
	}
}
```

- [ ] **Step 2: Run the test and see it fail**

```bash
go test ./internal/wasbas/format/ -run '(?i)(P4aRoundTrip)' -count=1
```
Expected: FAIL with a `p4a:` got/want diff.
- Class, interface, enum and property bodies, accessor bodies, and the `Run` body stay at column 1.
- `End Get` and `End Set` do not pop.
- The input already parses after A4, so `formatOK` does not stop early, and the parse comparison passes.

- [ ] **Step 3: Impact analysis for the functions this task changes**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "Source" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "declaredNames" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "layout" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "structure" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "nesting" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "closedByEnd" --direction upstream --repo .
```
Expected: LOW, MEDIUM or UNKNOWN.
- `format.Source` keeps its signature. Its callers are `service.Format` (`internal/wasbas/service/service.go`) and `reference_test.go`.
- The graph may resolve several symbols named `Source`. Read the entry in `internal/wasbas/format/format.go`.
- Everything else is unexported and used only inside `internal/wasbas/format`.
- On HIGH or CRITICAL, stop and report.
- On UNKNOWN, confirm and continue:
  - `git grep -n -e "layout(" -e "structure(" -e "declaredNames(" -e "closedByEnd(" -e "nesting" -- internal/wasbas/format` must hit only `format.go` and `layout.go`;
  - `git grep -n "format.Source(" -- internal` must hit only `service/service.go` and `reference/reference_test.go`.

- [ ] **Step 4: Rewrite `format.go` (declared names and block marks)**

File: `internal/wasbas/format/format.go`
```go
// Package format formats one WasBas source file (Part 0 section 4.3). It
// recomputes indentation, gives keywords and builtin names their canonical
// spelling, trims trailing whitespace and writes LF line ends with one final
// newline. It refuses input with syntax errors and re-lexes its own output.
package format

import (
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/lexer"
	"aurago/internal/wasbas/parser"
	"aurago/internal/wasbas/source"
)

// Result is the outcome of Source.
type Result struct {
	Text        string            // formatted text, or the input when !OK
	Changed     bool              // Text != input (after LF normalization of the input)
	OK          bool              // false: syntax errors or failed safety check; Text = input
	FileSet     *source.FileSet   // the file set the diagnostics refer to
	Diagnostics []diag.Diagnostic // lexer/parser errors when !OK (WB1xxx), or one WB9001 on a failed safety check
}

// Source formats one file. path is used only for diagnostics.
func Source(path, text string) Result {
	norm := normalizeNewlines(text)
	fs := source.NewFileSet()
	f := fs.Add(path, norm)
	file, ds := parser.ParseFile(f)
	if diag.HasErrors(ds) {
		return Result{Text: text, FileSet: fs, Diagnostics: ds}
	}
	toks, _ := lexer.Tokenize(f)
	return finish(path, text, norm, layout(norm, toks, declaredNames(file), blockMarks(file)), fs)
}

// finish runs the safety check (rule 6) on the formatted text out. On a mismatch
// the result keeps the input text and carries one WB9001.
func finish(path, text, norm, out string, fs *source.FileSet) Result {
	if !sameTokens(path, norm, out) {
		return Result{Text: text, FileSet: fs, Diagnostics: []diag.Diagnostic{diag.New("WB9001", source.Span{}, "detail", "format safety check")}}
	}
	return Result{Text: out, Changed: out != norm, OK: true, FileSet: fs}
}

// normalizeNewlines turns CRLF and lone CR into LF (rule 1).
func normalizeNewlines(s string) string {
	if !strings.Contains(s, "\r") {
		return s
	}
	return strings.ReplaceAll(strings.ReplaceAll(s, "\r\n", "\n"), "\r", "\n")
}

// declaredNames lists the lower-case names the file declares: variables,
// constants, parameters, procedures, TYPEs, fields, labels, classes,
// interfaces, enums and their members, properties, type parameters, and Catch
// and For Each variables. Rule 4 leaves them as written even when they match a
// builtin.
func declaredNames(f *ast.File) map[string]bool {
	names := map[string]bool{}
	add := func(ids ...*ast.Ident) {
		for _, id := range ids {
			if id != nil {
				names[strings.ToLower(id.Name)] = true
			}
		}
	}
	ast.Inspect(f, func(n ast.Node) bool {
		switch n := n.(type) {
		case *ast.DimVar:
			add(n.Name)
		case *ast.ConstItem:
			add(n.Name)
		case *ast.Param:
			add(n.Name)
		case *ast.ProcDecl:
			add(n.Name)
			add(n.TypeParams...)
		case *ast.TypeDecl:
			add(n.Name)
		case *ast.FieldDecl:
			add(n.Name)
		case *ast.LabelStmt:
			names[strings.ToLower(n.Name)] = true
		case *ast.ClassDecl:
			add(n.Name)
			add(n.TypeParams...)
		case *ast.InterfaceDecl:
			add(n.Name)
		case *ast.EnumDecl:
			add(n.Name)
		case *ast.EnumMember:
			add(n.Name)
		case *ast.PropertyDecl:
			add(n.Name)
		case *ast.CatchClause:
			add(n.Var)
		case *ast.ForEachStmt:
			add(n.Var)
		}
		return true
	})
	return names
}

// marks holds what the layout takes from the parse, keyed by byte offset:
//   - flat: the first token of a Sub, Function or Property header without a
//     body (interface member, MustOverride, auto-property), which opens no
//     level;
//   - opens: a Get or Set accessor word, or the Sub or Function keyword of a
//     multi-line lambda, which opens one level.
type marks struct{ flat, opens map[int]bool }

// blockMarks collects the marks of f. Member declarations start at their
// first modifier word, accessors at Get or Set, and lambdas at Sub or Function.
func blockMarks(f *ast.File) marks {
	m := marks{flat: map[int]bool{}, opens: map[int]bool{}}
	ast.Inspect(f, func(n ast.Node) bool {
		switch n := n.(type) {
		case *ast.ProcDecl:
			if n.Abstract {
				m.flat[n.S.Start.Offset] = true
			}
		case *ast.PropertyDecl:
			if n.Get == nil && n.Set == nil {
				m.flat[n.S.Start.Offset] = true
			}
		case *ast.Accessor:
			m.opens[n.S.Start.Offset] = true
		case *ast.LambdaExpr:
			if n.Multi {
				m.opens[n.S.Start.Offset] = true
			}
		}
		return true
	})
	return m
}
```

- [ ] **Step 5: Rewrite `layout.go` (modifiers, new blocks, accessors, lambdas)**

File: `internal/wasbas/format/layout.go`
```go
package format

import (
	"strings"

	"aurago/internal/wasbas/builtins"
	"aurago/internal/wasbas/lexer"
)

// indentUnit is one indentation level (rule 3).
const indentUnit = "    "

// Block kinds on the nesting stack. For, Do, While, Sub, Function, Type, Class,
// Interface, Enum, Property, Operator, Try and multi-line lambdas each close
// with one closer, so they share bBlock. Get and Set accessors use bAccessor,
// because End Get and End Set close only an accessor.
const (
	bIf = iota + 1
	bSelect
	bCase
	bBlock
	bAccessor
)

// modWords are the modifier words that may stand in front of a declaration
// keyword (contract C7). Shared is a keyword and is checked by kind.
var modWords = map[string]bool{
	"public": true, "private": true, "protected": true, "overridable": true, "overrides": true,
	"mustoverride": true, "mustinherit": true, "notinheritable": true, "readonly": true, "default": true,
	"friend": true, "shadows": true, "overloads": true, "writeonly": true, "notoverridable": true,
}

// edit replaces bytes [start, end) of one line with text (a canonical spelling).
type edit struct {
	start, end int
	text       string
}

// line is one physical line of the LF-normalized input.
type line struct {
	text  string
	first int    // index into toks of the first token that starts on this line, or -1
	edits []edit // canonical spellings, in order
}

// logical describes one logical line (the tokens between two NEWLINE tokens).
type logical struct {
	level int // indentation level of its first statement
	label int // number of label tokens at its start (0, 1 or 2)
	after int // nesting depth after the line
}

// layout applies rules 1-5 to norm (LF line ends, no syntax errors). toks are its
// tokens; declared holds the lower-case names the file declares, and m the marks
// of its parse.
func layout(norm string, toks []lexer.Token, declared map[string]bool, m marks) string {
	if norm == "" {
		return ""
	}
	texts := strings.Split(norm, "\n")
	lines := make([]line, len(texts))
	starts := make([]bool, len(texts)) // the line begins a logical line
	for i, t := range texts {
		lines[i] = line{text: t, first: -1}
	}
	starts[0] = true
	for i, t := range toks {
		ln := t.Span.Start.Line - 1
		if ln < 0 || ln >= len(lines) || t.Kind == lexer.EOF {
			continue
		}
		if t.Kind == lexer.NEWLINE {
			if t.Text != "" && ln+1 < len(lines) {
				starts[ln+1] = true
			}
			continue
		}
		l := &lines[ln]
		if l.first < 0 {
			l.first = i
		}
		prev := lexer.EOF
		if i > 0 {
			prev = toks[i-1].Kind
		}
		start, end := byteIndex(l.text, t.Span.Start.Col), byteIndex(l.text, t.Span.End.Col)
		if s := spelling(t, l.text[start:end], prev, declared); s != "" {
			l.edits = append(l.edits, edit{start: start, end: end, text: s})
		}
	}
	infos := structure(toks, m)
	out := make([]string, 0, len(lines))
	cur := 0
	for i := range lines {
		l := &lines[i]
		out = append(out, l.format(starts[i], infos, cur, toks))
		for j := l.first; j >= 0 && j < len(toks) && toks[j].Span.Start.Line-1 == i; j++ {
			if info, ok := infos[j]; ok {
				cur = info.after
			}
		}
	}
	for len(out) > 0 && out[len(out)-1] == "" {
		out = out[:len(out)-1]
	}
	if len(out) == 0 {
		return ""
	}
	return strings.Join(out, "\n") + "\n"
}

// format returns the output text of l. start reports whether l begins a logical
// line; cur is the nesting depth before l, used for comment-only lines.
func (l *line) format(start bool, infos map[int]logical, cur int, toks []lexer.Token) string {
	text := strings.TrimRight(l.render(0), " \t")
	if !start {
		return text // continuation lines keep their leading whitespace
	}
	content := strings.TrimLeft(text, " \t")
	if content == "" {
		return ""
	}
	info, ok := infos[l.first]
	if !ok {
		return strings.Repeat(indentUnit, cur) + content // full-line comment
	}
	if info.label > 0 {
		labelStart := byteIndex(l.text, toks[l.first].Span.Start.Col)
		if strings.TrimLeft(l.text[:labelStart], " \t") == "" {
			labelEnd := byteIndex(l.text, toks[l.first+info.label-1].Span.End.Col)
			label := l.text[labelStart:labelEnd]
			rest := strings.TrimLeft(strings.TrimRight(l.render(labelEnd), " \t"), " \t")
			switch {
			case rest == "":
				return label
			case rest[0] == ':':
				return label + rest
			default:
				return label + " " + rest
			}
		}
	}
	return strings.Repeat(indentUnit, info.level) + content
}

// render returns l.text[from:] with the edits that start at or after from applied.
func (l *line) render(from int) string {
	var b strings.Builder
	pos := from
	for _, e := range l.edits {
		if e.start < from {
			continue
		}
		b.WriteString(l.text[pos:e.start])
		b.WriteString(e.text)
		pos = e.end
	}
	b.WriteString(l.text[pos:])
	return b.String()
}

// byteIndex converts a 1-based UTF-16 column of text to a byte index. Like
// source.Pos, it counts invalid bytes as one unit each.
func byteIndex(text string, col int) int {
	units := 0
	for i, r := range text {
		if units >= col-1 {
			return i
		}
		if r >= 0x10000 {
			units += 2
		} else {
			units++
		}
	}
	return len(text)
}

// spelling returns the canonical text of token t, written as src, or "" to keep
// src (rule 4). Keywords take lexer.CanonicalSpelling, builtin names the registry
// spelling of the name or alias. Identifiers after '.' and names the file declares
// are user identifiers and stay as written, and so does "?" (PRINT).
func spelling(t lexer.Token, src string, prev lexer.Kind, declared map[string]bool) string {
	if t.Kind.IsKeyword() {
		if c, ok := lexer.CanonicalSpelling(t.Kind); ok && c != src && strings.EqualFold(c, src) {
			return c
		}
		return ""
	}
	if t.Kind != lexer.IDENT || prev == lexer.DOT || declared[strings.ToLower(t.Text)] {
		return ""
	}
	b := builtins.Lookup(src)
	if b == nil {
		return ""
	}
	if b.Name != src && strings.EqualFold(b.Name, src) {
		return b.Name
	}
	for _, a := range b.Aliases {
		if a != src && strings.EqualFold(a, src) {
			return a
		}
	}
	return ""
}

// structure walks the logical lines of toks. It returns, keyed by the index of
// each logical line's first token, the line's level, label length and the depth
// after it. m holds the marks of the parse.
func structure(toks []lexer.Token, m marks) map[int]logical {
	infos := map[int]logical{}
	n := nesting{m: m}
	first := -1
	for i, t := range toks {
		if t.Kind == lexer.NEWLINE || t.Kind == lexer.EOF {
			if first >= 0 {
				group := toks[first:i]
				level := n.line(group)
				infos[first] = logical{level: level, label: labelLen(group), after: len(n.stack)}
				first = -1
			}
			continue
		}
		if first < 0 {
			first = i
		}
	}
	return infos
}

// nesting tracks the open blocks while the logical lines are walked; m holds
// the marks of the parse.
type nesting struct {
	stack []int
	m     marks
}

func (n *nesting) push(k int) { n.stack = append(n.stack, k) }

func (n *nesting) pop() {
	if len(n.stack) > 0 {
		n.stack = n.stack[:len(n.stack)-1]
	}
}

func (n *nesting) top() int {
	if len(n.stack) == 0 {
		return 0
	}
	return n.stack[len(n.stack)-1]
}

// line processes one logical line (tokens without NEWLINE and EOF) and returns
// the level of its first statement.
//   - Statements start at the line start and after ':'. Modifier words in front
//     of a declaration keyword are skipped (skipMods).
//   - A single-line If ends the scan, because P1 forbids block openers and
//     closers inside it, except a block If whose Then ends the line.
//   - Sub, Function and Property headers without a body (m.flat) open no level;
//     Get and Set accessors (m.opens) open one.
//   - Inside a statement only the Sub or Function keyword of a multi-line
//     lambda (m.opens) opens a level. Its End Sub or End Function starts a later
//     line and closes it.
func (n *nesting) line(ts []lexer.Token) int {
	level := -1
	set := func(l int) {
		if level < 0 {
			level = max(l, 0)
		}
	}
	start := true
	for i := labelLen(ts); i < len(ts); i++ {
		if ts[i].Kind == lexer.COLON {
			start = true
			continue
		}
		if !start {
			if n.m.opens[ts[i].Span.Start.Offset] {
				n.push(bBlock)
			}
			continue
		}
		start = false
		at := ts[i].Span.Start.Offset
		i = skipMods(ts, i)
		switch ts[i].Kind {
		case lexer.IF:
			set(len(n.stack))
			if ts[len(ts)-1].Kind == lexer.THEN {
				n.push(bIf)
			}
			return level
		case lexer.ELSEIF:
			set(len(n.stack) - 1)
			return level
		case lexer.ELSE, lexer.CATCH, lexer.FINALLY:
			set(len(n.stack) - 1)
		case lexer.SELECT:
			set(len(n.stack))
			n.push(bSelect)
		case lexer.CASE:
			if n.top() == bCase {
				n.pop()
			}
			set(len(n.stack))
			n.push(bCase)
		case lexer.SUB, lexer.FUNCTION, lexer.PROPERTY:
			set(len(n.stack))
			if !n.m.flat[at] {
				n.push(bBlock)
			}
		case lexer.FOR, lexer.DO, lexer.WHILE, lexer.TYPE, lexer.CLASS, lexer.INTERFACE, lexer.ENUM, lexer.OPERATOR, lexer.TRY:
			set(len(n.stack))
			n.push(bBlock)
		case lexer.NEXT, lexer.LOOP, lexer.WEND:
			n.pop()
			set(len(n.stack))
		case lexer.END:
			if i+1 < len(ts) && n.closeEnd(ts[i+1]) {
				i++
			}
			set(len(n.stack))
		case lexer.IDENT:
			set(len(n.stack))
			if n.m.opens[at] {
				n.push(bAccessor)
			}
		default:
			set(len(n.stack))
		}
	}
	set(len(n.stack))
	return level
}

// closeEnd pops the block that "End <next>" closes and reports whether next
// belongs to the closer. End Get and End Set close only an accessor.
func (n *nesting) closeEnd(next lexer.Token) bool {
	switch {
	case isAccessorWord(next):
		if n.top() != bAccessor {
			return false
		}
	case closedByEnd(next.Kind):
		if next.Kind == lexer.SELECT && n.top() == bCase {
			n.pop()
		}
	default:
		return false
	}
	n.pop()
	return true
}

// closedByEnd reports the block keywords that follow End in a closer.
func closedByEnd(k lexer.Kind) bool {
	switch k {
	case lexer.IF, lexer.SELECT, lexer.SUB, lexer.FUNCTION, lexer.TYPE,
		lexer.CLASS, lexer.INTERFACE, lexer.ENUM, lexer.PROPERTY, lexer.OPERATOR, lexer.TRY:
		return true
	}
	return false
}

// skipMods returns the index of the declaration keyword when ts[i] starts a run
// of modifier words that ends in Sub, Function, Property, Operator, Class,
// Interface, Enum, Type, Const or Dim; otherwise it returns i.
func skipMods(ts []lexer.Token, i int) int {
	j := i
	for j < len(ts) && isModWord(ts[j]) {
		j++
	}
	if j == i || j == len(ts) {
		return i
	}
	switch ts[j].Kind {
	case lexer.SUB, lexer.FUNCTION, lexer.PROPERTY, lexer.OPERATOR, lexer.CLASS,
		lexer.INTERFACE, lexer.ENUM, lexer.TYPE, lexer.CONST, lexer.DIM:
		return j
	}
	return i
}

// isModWord reports Shared or a modifier word written without a type suffix.
func isModWord(t lexer.Token) bool {
	if t.Kind == lexer.SHARED {
		return true
	}
	return t.Kind == lexer.IDENT && t.Suffix == 0 && modWords[strings.ToLower(t.Text)]
}

// isAccessorWord reports the word Get or Set written without a type suffix.
func isAccessorWord(t lexer.Token) bool {
	if t.Kind != lexer.IDENT || t.Suffix != 0 {
		return false
	}
	w := strings.ToLower(t.Text)
	return w == "get" || w == "set"
}

// labelLen is the number of label tokens that start a logical line (the parser's
// rules): 1 for a line number, 2 for "Name:" alone on its line, else 0.
func labelLen(ts []lexer.Token) int {
	switch {
	case len(ts) > 0 && ts[0].Kind == lexer.INT:
		return 1
	case len(ts) == 2 && ts[0].Kind == lexer.IDENT && ts[0].Suffix == 0 && ts[1].Kind == lexer.COLON:
		return 2
	}
	return 0
}
```

- [ ] **Step 6: Run the format package**

```bash
go test ./internal/wasbas/format/ -count=1
```
Expected: `ok  aurago/internal/wasbas/format`.
- `TestP4aRoundTrip` passes.
- The P1 tests (`TestIndentsBlocks`, `TestLabels`, `TestComments`, `TestContinuationLines` and the others) are unchanged.
- `TestFormatCorpus` stays stable, and `ctl_if_nested.bas` and `ctl_goto_lineno.bas` come out unchanged.
- If a corpus program that uses `Public Sub` reports "not idempotent", the cause is a missing `skipMods` case. Fix `layout.go`, not the program.

- [ ] **Step 7: Run the topic examples and the service format test, then gofmt and vet**

```bash
go test ./internal/wasbas/reference/ ./internal/wasbas/service/ -run '(?i)(TopicExamplesRun|Format)' -count=1
```
Expected: two `ok` lines. No existing topic example uses a modifier-led block, so all examples still format unchanged.

```bash
gofmt -l internal/wasbas/format && go vet ./internal/wasbas/format/
```
Expected: no output.

- [ ] **Step 8: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): format P4a blocks, accessors, multi-line lambdas and modifier-led declarations" -- internal/wasbas/format/format.go internal/wasbas/format/layout.go internal/wasbas/format/p4a_test.go
```
Expected:
- detect-changes lists `Source`, `declaredNames`, `blockMarks`, `layout`, `structure` and the `nesting` methods (partial or UNKNOWN is normal for WasBas);
- the helper prints the new commit on `main`.

## Self-review

**Spec coverage** (Part 0 sections 4, 5 and 12, contract C1–C8):

| Requirement | Task |
|---|---|
| 17 new reserved keywords, `{` `}` `:=`, contextual words stay `IDENT` (C1) | A1 |
| §5 AST nodes, `Mods`, `CastKind`, `BlockTry`, `ast.Clone`, `Inspect` (C2, C5); `lower.assignStmtIDs` skip list (CR 3); `ConstStmt.Mods` (CR 2) | A2 |
| Class, Interface, Enum, TYPE members, modifiers, `Sub New`, Inherits/Implements, properties and accessors, operators, `(Of T)` declarations, type syntax (CR 7), `ParamArray` | A3 |
| §4.1 WB4001 words, `End With` and the like, `Handles` | A3 (`unsupported.go`); `AddressOf` in A4 |
| New, `As New` (CR 8), Me, MyBase, Nothing, Is/IsNot, TypeOf, casts, array literals, `(expr).member` | A4 |
| Lambdas, single-line and multi-line; line breaks inside brackets (C6, CR 11) | A4 |
| `(Of …)` in expressions, `GenericExpr` on a member too (CR 4) | A4 |
| Named arguments, WB1032 | A4 |
| For Each with `In` (CR 6), Try/Catch/Finally, Throw, Exit Try, ExprStmt | A4 |
| WB1031 placements (C4) | A3 (members, interface modifiers, TYPE Inherits/Implements, `Sub New` in a module, module members, generic methods); A4 (Catch or Finally after Finally, block statements in single-line Sub lambdas) |
| Formatter rules (C7), Public Sub bodies (CR 10) | A5 |
| No sema files in A; WB9001 for new nodes; `p4a_syntax.bas` (C8) | A4 (expectation file only) |
| §12 tests | A1 keyword count 80 + `lexer/p4a_test.go`; A2 `TestClone`, `TestInspectP4a`; A3 `p4a_class` golden; A4 `p4a_expr_stmt` golden, the For Each pin, `p4a_syntax.bas`; A5 `TestP4aRoundTrip` |
| Testdata paths (CR 1), test file placement (CR 9) | A3, A4 |

Tests beyond the §12 list, each kept on purpose:
- **A3's `decl_test.go` rows** (CR 9).
- **A4's `TestSoftBreaks`.** C6 is a token-level contract that Parts C and F rely on, and no golden shows NEWLINE tokens.
- **A4's four Try rows in `control_test.go`.** WB1013, WB1020, WB1031 and WB1014 placements cannot appear in an error-free golden.

**Placeholder scan:**
- Every `File:` block holds the complete file, with no TBD or TODO. `…` appears only in prose.
- A4's Old blocks are copied from the state after A3. A5 rewrites both formatter files completely, so no Old block can drift.
- Every command block has an `Expected:` line. Every task ends with detect-changes and the commit helper.
- Every edit of an existing function has an impact step before it. Each UNKNOWN fallback names a scoped `git grep`.

**Type and name consistency:**
- **A3 helpers used by A4:**
  - `typeRef(rank bool) *ast.TypeRef`, `ofAhead() bool`, `parseTypeArgs() []*ast.TypeRef`;
  - `isWord(t, w)`, `tokenWord(t)`, `eosAt(n)`;
  - `endBlock(opener, name) source.Span`, called before `pop`;
  - `singleLineForbidden(k) string`, the `outerDepth` field, and `procDecl(abstract)`.
- **A4 names used across files:**
  - `parseNew` (decl.go `As New`), `precCompare` (object.go `TypeOf`), `parseForEach` (control.go);
  - `postfix`/`postfixDot`, `parseArg`, `misplaced`, `checkNamedOrder` (expr.go, stmt.go), `exprStmt` (stmt.go, object.go).
- **A2 fields used by A5:** `ProcDecl.Abstract` and `TypeParams`, `PropertyDecl.Get`/`Set`, `Accessor`, `LambdaExpr.Multi`, `ClassDecl.TypeParams`, `EnumMember.Name`, `CatchClause.Var`, `ForEachStmt.Var`.
- **Span starts A5 keys on:**
  - member `ProcDecl` and `PropertyDecl` start at the first modifier (A3 `member` sets `S.Start` from the line's first token);
  - `Accessor` starts at `Get`/`Set` (A3 `parseAccessor`);
  - `LambdaExpr` starts at `Sub`/`Function` (A4 `parseLambda`);
  - `nesting.line` takes the statement's first-token offset before `skipMods`.
- **Diagnostic arguments match the catalog:**
  - WB1031 member + container; WB1032 none; WB1010 expected + found; WB1012 found;
  - WB1013 opener + closer; WB1014 closer + opener; WB1015 found + expected;
  - WB1019 and WB1020 kind; WB4001 feature; WB5002 limit.
- **Init order:**
  - `blocks.go`, `class.go` and `object.go` sort before `stmt.go`;
  - `stmt.go` no longer maps CLASS or ENUM (dropped in A3) or TRY (dropped in A4) to `parseUnsupported`.
- **File sizes:** every Go file stays under 800 lines. The largest are `parser/class.go` at about 470 and `format/layout.go` at about 390.

**Known limits** (written into C7, so later parts can rely on them):
- **A multi-line lambda in an `If`/`ElseIf` condition or a single-line If.** The output is token-safe and stable, but its indentation is not meaningful.
- **A lambda header after a suppressed bracket break.** The header line stays a continuation line.
- **Contextual words keep the case as written.** This covers `Each`, `In`, `When`, `Of`, `Get`, `Set` and the modifier words. The topic examples must use canonical case for these words.
