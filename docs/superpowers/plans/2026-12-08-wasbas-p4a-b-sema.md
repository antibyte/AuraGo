# WasBas P4a — Part B: Sema (OOP)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the WasBas checker understand the P4a modern language: classes, interfaces, enums, TYPE members, properties, operators, constructors, Me/MyBase, access rules, overloads, named arguments, ParamArray, Nothing, Is, TypeOf, casts, For Each and array literals. It records every fact lowering needs (Part 0 §6), adds all 39 P4a diagnostics (§10), and gives a clean WB4001 for the constructs Parts C and E own (lambdas, generics, function types, Try, Throw).

**Architecture:**
- **`types` package.** New kinds (`Class`, `Interface`, `Enum`, `Nothing`) and the types `ClassType`, `InterfaceType`, `EnumType`, `Member`, `Access`, `TNothing`. Reference widening is added to `Widens`.
- **sema records.** `info.go` is rewritten with the new records: `Symbol`, `Proc`, `Call`, `Info`, `Program`, `ClassInfo`, `MemberRef`, `PropRef`, `ForEachInfo`.
- **New logic in new sema files:**
  - `pending.go`: WB4001 handlers and target typing;
  - `classes.go`: declarations, inheritance, overriding, class ids, enums;
  - `members.go`: member declarations, accessors, constructors, initializers;
  - `access.go`: member access and assignment;
  - `objects.go`: New, Me, MyBase, Nothing, ExprStmt, constructors, default properties, operators;
  - `args.go`: the overload, named-argument and ParamArray binder;
  - `casts.go`: Is, TypeOf, casts and enum conversions;
  - `foreach.go` and `literals.go`.
- **Existing files get small hooks only.**

**Tech Stack:** Go 1.27.4, standard library only (module `aurago`). Packages `internal/wasbas/types`, `internal/wasbas/sema`, `internal/wasbas/diag`, `internal/wasbas/conformance`; JSON files `ui/lang/wasbas/*.json`.

**Files:**
- **diag:**
  - `internal/wasbas/diag/catalog.go` (B0): the 39 P4a entries (catalog 88 → 127).
  - `internal/wasbas/diag/catalog_test.go` (B0): count 127 and two verbatim rows.
- **i18n:**
  - `ui/lang/wasbas/en.json` (B0): the 39 templates verbatim.
  - `ui/lang/wasbas/de.json` (B0): 39 German texts with the same placeholders.
  - `ui/lang/wasbas/{cs,da,el,es,fr,hi,it,ja,nl,no,pl,pt,sv,zh}.json` (B0): byte copies of en.json.
- **Tests and corpus prefixes:**
  - `internal/wasbas/sema/coverage_test.go` (B0): the `pendingP4a` set.
  - `internal/wasbas/conformance/conformance.go` (B0): prefixes `cls_ fn_ gen_ exc_`.
  - `internal/wasbas/conformance/conformance_test.go` (B0): Load accepts the new prefixes.
- **types:**
  - `internal/wasbas/types/types.go` (B1): new kinds, TNothing, Access, Member, ClassType, InterfaceType, EnumType, helpers, reference widening.
  - `internal/wasbas/types/const.go` (B1): enum constants in String, Convert, concat and compare.
- **sema records and pending features:**
  - `internal/wasbas/sema/info.go` (B1, rewrite): all new sema records.
  - `internal/wasbas/sema/pending.go` (B1, create): WB4001 for Lambda, Generics, function types, Try and Throw; `exprWant` / `wantHandlers`; `arrayOf`; `genericDecl`.
  - `internal/wasbas/sema/pending_test.go` (B1, create; B2 adds rows): the WB4001 pins.
  - `internal/wasbas/sema/symbols.go` (B1, B2): `resolveType` handles T()/(Of)/Function; members in `lookup`; `resultOf` handles overloads and members.
- **Declarations (B2):**
  - `internal/wasbas/sema/sema.go`: checker fields, the `checkModules` phases, `checkProc` owner and prologue.
  - `internal/wasbas/sema/classes.go` (create): classes, interfaces and enums; bases; overriding; WB2206; Impls; class ids; Shared initializers.
  - `internal/wasbas/sema/members.go` (create; B3 edits): member declarations, accessors, constructors, operators, constants, initializers, overload numbering.
  - `internal/wasbas/sema/decls.go` (B2, B5): hooks in `collectLabels`, `resolveFields`, `declareProcs`, `signature`, `param`; `dimVar`, `reDim` and `erase` for arrays.
  - `internal/wasbas/sema/flow.go` (B2, B5): `executable` and `bodies`.
  - `internal/wasbas/sema/modules.go` (B2): `moduleBody` allows ClassDecl in modules and drops Interface/Enum.
  - `internal/wasbas/sema/index.go` (B2, B5): no panic on class types; the kinds class, interface, enum, method, property.
  - `internal/wasbas/testdata/sema/p4a_classes.bas` (B2): WB2201–WB2204, WB2206–WB2208, WB2214–WB2216.
- **Member access (B3):**
  - `internal/wasbas/sema/access.go` (create): receivers, member access, access rules, member targets and roots, reference coercion.
  - `internal/wasbas/sema/objects.go` (create): objectExpr, New/Me/MyBase/Nothing/NamedArg handlers, ExprStmt, object call statements, constructors and base calls, default properties, user operators.
  - `internal/wasbas/sema/args.go` (create): the binder for overloads, named arguments, ParamArray and defaults; `procCall`.
  - `internal/wasbas/sema/calls.go` (B3, B4): hooks in `callHandler`, `callStmt`, `callExpr`, `bindArg`, `lvalueRoot`, `exprs`, `call`, `builtinCall`.
  - `internal/wasbas/sema/stmts.go` (B3, B5): member targets, compound user operators, array assignment, target-typed Return.
  - `internal/wasbas/sema/expr.go` (B3, B4): user operators; enum compare and concat.
  - `internal/wasbas/sema/convert.go` (B3): the reference-coercion hook in `coerce`.
  - `internal/wasbas/testdata/sema/p4a_members.bas` (B3): WB2122, WB2123, WB2205, WB2209–WB2213.
- **Calls and casts (B4):**
  - `internal/wasbas/sema/casts.go` (create): Is, TypeOf, DirectCast/TryCast/CType, enum arguments of C* conversions.
  - `internal/wasbas/testdata/sema/p4a_calls.bas`: WB2124–WB2128, WB2131, WB2132.
- **Statements and index (B5):**
  - `internal/wasbas/sema/foreach.go` (create): For Each.
  - `internal/wasbas/sema/literals.go` (create): array literals, natural and target-typed.
  - `internal/wasbas/sema/sema_test.go`: `TestIndexClasses`.
  - `internal/wasbas/testdata/sema/p4a_stmts.bas`: WB2129, WB2130.

---

## Contract for later parts

### C1. Tasks and batches (renumbered; Part 0 §14 outlines B0–B4)

Part 0's B1 is too large for one chunk, so it is split. The tasks are numbered contiguously, and every later number moves up by one.

| Task | Content | Batch |
|---|---|---|
| B0 | catalog + i18n + pending set + prefixes | 1 (must land before A3, which reports WB1031/WB1032) |
| B1 | type model (`types`), sema records (`info.go`), pending WB4001 features, `resolveType` | 2 |
| B2 | class/interface/enum/TYPE-member declarations, inheritance, overriding, interfaces, class ids, module-proc overload declarations | 2 |
| B3 | member access, Me/MyBase, properties, constructors, base calls, operators, access rules, binder, Nothing, reference conversions | 2 |
| B4 | module-proc overloads and named arguments wired to the binder, builtin named args, Is, TypeOf, casts, enum operations | 2 |
| B5 | For Each, array literals, array results and assignment, index kinds | 2 |

Tests per task (Part 0 §12 mapping):
- B0: catalog/i18n/coverage/Load.
- B1: `pending_test.go`.
- B2: `p4a_classes.bas` (and two pending rows).
- B3: `p4a_members.bas`.
- B4: `p4a_calls.bas`.
- B5: `p4a_stmts.bas` + `TestIndexClasses`.

### C2. `types` package additions (B1; final declarations)

```go
// types.go
const ( /* … */ Proc; Class; Interface; Enum; Nothing ) // appended in this order (Part 0 §6)
var TNothing = &Basic{Nothing, "Nothing"}             // the type of the Nothing literal

type Field struct { Name string; Type Type; Index int; Decl source.Span; Dims []Dim; ReadOnly bool } // + ReadOnly
type Param struct { Name string; Type Type; ByRef, Optional bool; Default *ConstValue; Array bool; ParamArray bool } // + ParamArray (Type is then a 1-D array)
type StructType struct { Name string; Fields []*Field; Decl source.Span; Index int; Module string; Members []*Member } // + Members
func (s *StructType) Lookup(name string) []*Member // fields, constants, methods, properties (never ctors/operators)
func (s *StructType) Ctors() []*Member             // its Sub New members

type Access uint8 // AccessPublic = 1, AccessPrivate, AccessProtected
func (a Access) String() string // "Public", "Private", "Protected"

type MemberKind uint8 // MemberField = 1, MemberConst, MemberMethod, MemberProperty, MemberCtor, MemberOperator

type Member struct {
	Kind      MemberKind
	Name      string // declared spelling; "New" for ctors; the operator symbol ("+", "Mod", "Not") for operators
	Owner     Type   // *ClassType, *InterfaceType, *StructType or *EnumType
	Access    Access
	Shared    bool // also true for constants, enum members and operators (no Me)
	ReadOnly  bool
	Virtual   bool // Overridable, MustOverride, Overrides, and every interface member
	Overrides bool
	Abstract  bool // MustOverride or interface member: no body
	Default   bool // the Default property
	Auto      bool // auto-property: stored like a field
	Unary     bool // unary operator
	HasGet    bool // properties
	HasSet    bool // properties (false for ReadOnly)
	Type      Type       // field/const/property type; method result (TVoid for Subs and ctors)
	Sig       *Signature // methods, ctors, operators; properties: index params, Result = Type
	Field     *Field     // instance storage of fields and instance auto-properties; nil when Shared
	Const     *ConstValue
	Slot      *Member // virtual members: root of the override chain (itself for a root)
	Overload  int     // 1-based among same-IR-named members of the owner; 0 = not overloaded
	Decl      source.Span
}
func (m *Member) LocalName(set bool) string // get_X/set_X, op_Add…, else Name
func (m *Member) IRName(set bool) string    // IRName(Owner)+"."+LocalName, "#n" for Overload >= 2
func OperatorName(op string, unary bool) string // op_Add Sub Mul Div IntDiv Mod Pow Concat Eq Ne Lt Gt Le Ge And Or Xor Neg Plus Not
func IRName(t Type) string // TYPE/class/interface/enum IRName(); other types: String()

type ClassType struct {
	Name           string
	Module         string // IR prefix of the declaring module; "" for the entry module
	Decl           source.Span
	Base           *ClassType
	Ifaces         []*InterfaceType // own Implements
	Fields         []*Field         // all instance storage, base first; Field.Index = position (lowering adds 1 for cid)
	Members        []*Member        // own members in declaration order; an implicit ctor is appended last
	MustInherit    bool
	NotInheritable bool
	ID             int // DFS preorder id (Program.Classes[ID])
	Last           int // highest id in the subtree
	Impls          map[*Member]*Member // interface member -> implementing member, bases' interfaces included
	TypeArgs       []Type // generic instances (Part C)
}
func (c *ClassType) Kind() Kind; String() string; IRName() string
func (c *ClassType) DerivesFrom(base *ClassType) bool // c == base or a descendant
func (c *ClassType) Implements(i *InterfaceType) bool // c or a base lists i
func (c *ClassType) Lookup(name string) []*Member     // own then bases; hide by kind, methods hide by SameParams
func (c *ClassType) Ctors() []*Member                 // own ctors

type InterfaceType struct { Name, Module string; Decl source.Span; Members []*Member; ID int } // ID = Program.Interfaces index
func (i *InterfaceType) Kind() Kind; String() string; IRName() string; Lookup(name string) []*Member

type EnumType struct { Name, Module string; Decl source.Span; Members []*Member; Index int } // Members: MemberConst, Const.I = value
func (e *EnumType) Kind() Kind; String() string; IRName() string; Member(name string) *Member

func DefaultProperty(t Type) *Member                    // class (bases searched) or TYPE
func Operators(t Type, op string, unary bool) []*Member // TYPE, or class and bases
func SameParams(a, b *Signature) bool                   // same count and identical param types
func IsRef(t Type) bool                                 // Class, Interface, Nothing, Proc (function values)
// Widens(from, to) is also true for: Nothing -> any valid type; class -> base class; class -> implemented interface.
```

`const.go`: an enum constant behaves like an Integer in `String`, concat and compare, and `Convert` handles it in both directions:
- enum → number goes as Integer;
- Integer/Long → enum is range-checked to int32 (ErrOverflow outside);
- any other conversion to an enum is ErrMismatch.

### C3. sema records (B1 `info.go`; final declarations)

```go
type Info struct {
	Types, Convert map[ast.Expr]types.Type; Consts map[ast.Expr]types.ConstValue
	Uses, Defs map[*ast.Ident]*Symbol; Calls map[ast.Node]*Call; Indexes map[*ast.CallExpr]*IndexInfo
	Fields map[*ast.SelectorExpr]*types.Field; Labels map[*ast.Ident]*ast.LabelStmt; Results map[*ast.Ident]*Proc
	Qualified map[*ast.SelectorExpr]*Symbol
	Members  map[ast.Expr]*MemberRef            // class field / auto-property / constant access (SelectorExpr or Ident)
	Props    map[ast.Expr]*PropRef              // full-property access (SelectorExpr, Ident, or CallExpr of indexed/Default)
	TypeRefs map[*ast.TypeRef]types.Type        // every TypeRef that resolved
	ForEach  map[*ast.ForEachStmt]*ForEachInfo
}
type CallKind uint8 // CallUser = 1, CallBuiltin, CallMethod, CallCtor, CallClosure (C), CallIntrinsic (C)
type Call struct {
	Kind CallKind; Proc *Proc; Builtin *builtins.Builtin; Overload *builtins.Overload
	Args []ast.Expr; Defaults []*types.ConstValue; ByRefOut []bool; Result types.Type
	Member     *types.Member // CallMethod/CallCtor: the method, ctor, operator or accessor's property
	Recv       ast.Expr      // receiver expression; nil with ImplicitMe, for type-name receivers and MyBase
	ImplicitMe bool          // pass the current Me
	Base       bool          // non-virtual call through MyBase, or a base constructor call
	Virtual    bool          // needs dispatch ($virt_/$iface_), unless CHA proves one target
	Static     bool          // no Me: Shared methods and operators (a Recv is evaluated and dropped)
	Pack       bool          // the last (ParamArray) parameter gets a new array of Packed
	Packed     []ast.Expr
}
type IndexInfo struct { Array *types.ArrayType; Subscripts []ast.Expr }
type SymbolKind uint8 // SymVar = 1 … SymBuiltin, SymMember (appended)
type Storage uint8    // unchanged
type Symbol struct {
	ID int; Kind SymbolKind; Name string; Type types.Type; Storage Storage; Dynamic bool
	Decl, Scope source.Span; Proc *Proc; Const *types.ConstValue; Param *types.Param; ParamIndex int
	Builtin *builtins.Builtin; Label *ast.LabelStmt; Written, Used bool; Module *Module; Public bool
	Member    *types.Member // SymMember
	Owner     *Symbol       // SymMember: the SymType symbol of its class/interface/TYPE/enum
	Overloads []*Proc       // first-declared SymProc of an overloaded module procedure: all overloads in order
	Captured  bool          // Part C
}
type Program struct {
	Symbols, Globals, Statics []*Symbol; Types []*types.StructType; Procs []*Proc; Main *Proc
	Data []DataItem; DataLabels map[*ast.LabelStmt]int; Options Options; Modules []*Module
	Classes    []*types.ClassType     // DFS preorder, Classes[i].ID == i
	Interfaces []*types.InterfaceType // declaration order
	Enums      []*types.EnumType      // declaration order
	Shared     []*Symbol              // Shared fields/auto-properties (SymMember, StorageGlobal), not in Globals
	ClassInfo  map[*types.ClassType]*ClassInfo
	ClassDecls map[*ast.ClassDecl]*ClassInfo
	Members    map[*types.Member]*MemberInfo // every member (classes, interfaces, TYPEs, enums)
	Catchable  bool // Part E
}
type ProcRole uint8 // RoleModule = 0, RoleMethod, RoleCtor, RoleGet, RoleSet, RoleOperator, RoleInit, RoleLambda (C)
type Proc struct {
	Sym *Symbol; Decl *ast.ProcDecl; Name string; Sig *types.Signature; Params []*Symbol; Result *Symbol
	Locals []*Symbol; Body []ast.Stmt; Labels map[string]*ast.LabelStmt; Module *Module
	Role     ProcRole
	Owner    types.Type    // class or TYPE of a member procedure
	Member   *types.Member // method/ctor/operator, or the property of an accessor
	Me       *Symbol       // implicit first parameter (SymParam "Me", ParamIndex -1, no Decl); nil when Shared
	Overload int           // module procedures: 1-based overload position (IR "#n" for n >= 2)
	BaseCall *Call         // ctor of a derived class: the base ctor call (Kind CallCtor, Base, ImplicitMe, Result TVoid)
	BaseStmt ast.Stmt      // the explicit "MyBase.New(…)" ExprStmt (first body statement); nil when BaseCall is implicit
	Parent   *Proc; Captures []*Symbol; UsesMe bool // Part C (lambdas)
}
func (p *Proc) IRName() string // module: "<prefix>.<name>"/"<name>" + "#n"; member: Member.IRName(Role == RoleSet); init: "<class>.__init"
type ClassInfo struct { Type *types.ClassType; Decl *ast.ClassDecl; Sym *Symbol; Module *Module; Init *Proc; Inits, Shared []FieldInit /* + unexported done */ }
type FieldInit struct { Member *types.Member; Sym *Symbol; Init ast.Expr } // Init checked + converted (Info.Convert) to Member.Type
type MemberInfo struct { Sym *Symbol; Proc, Get, Set *Proc } // Proc: method/ctor/operator; Get/Set: property accessors
type MemberRef struct { Member *types.Member; Field *types.Field; Sym *Symbol; Recv ast.Expr; Me bool }
type PropRef struct { Member *types.Member; Get, Set *Call }
type ForEachInfo struct { Var *Symbol; Elem, Conv types.Type; Array *types.ArrayType; Count *Call; CountField *types.Member; Item *Call }
```

Facts about these records:
- **`Program.Procs`** lists every Proc that has a body. Module procedures come first, then member procedures in declaration order, class by class: methods, ctors, accessors, operators, then the implicit ctor and the init proc.
  - Abstract members (interface, MustOverride) get a Proc with a Sig and parameter symbols. That Proc is not in `Procs`, and calls to it must dispatch.
  - Every Proc in `Procs` has a `Decl` with a valid `Name.S`. Accessors, implicit ctors and init procs get synthesized `ProcDecl`s.
- **Init proc.** A class with instance field initializers gets `ClassInfo.Init`: Role `RoleInit`, `Name "__init"`, with `Me` and no body. Lowering emits `Me.<field> = <Init converted>` for each entry of `ClassInfo.Inits`, in order.
- **Member symbols** (`SymMember`) live in no scope. Unqualified lookup inside a member body finds them through the owner type.
  - TYPE fields also have field members, which are the first entries of `StructType.Members`. Their symbols have no `Decl`, so the index lists TYPE fields only through `StructType.Fields`.
- **`Symbol.Proc` of a `SymMember`** is the method/ctor/operator Proc. It is nil for fields, constants and properties; use `Program.Members[m]` instead.

### C4. How constructs are recorded

| Construct | Record |
|---|---|
| method call `o.M(a)`, `M a`, `o.M` (paren-less), `Me.M`, `MyBase.M()` | `Info.Calls[node]` = `Call{Kind: CallMethod, Proc, Member, Recv or ImplicitMe, Base, Virtual, Static}`. `node` is the CallExpr, the SelectorExpr / Ident of a paren-less call, or the CallStmt. `Uses[name ident]` = the chosen member's symbol. Interface calls have `Member` = the interface member and `Virtual`. |
| class field / auto-property / constant `o.F`, `F` (inside a member), `C.Shared` | `Info.Members[expr]` = `MemberRef`. A constant also gets `Info.Consts[expr]`, and its receiver is not evaluated. |
| TYPE field `v.F` | unchanged: `Info.Fields[sel]`. Inside a TYPE member a bare `F` is `Info.Members[ident]` with `Me: true`. |
| property read `o.P`, `o.P(i)`, `P` | `Info.Props[expr].Get` (CallMethod on the getter, index args in `Args`). |
| property write `o.P = v`, `o.P(i) = v`, `Input o.P` | `Props[target].Set` (Args = index args; lowering appends the converted value); `Get` is nil. |
| compound `o.P += v` | `Props[target]` has both `Get` and `Set`. |
| default property `o(i)` / `o(i) = v` | `Info.Props[callExpr]` with `Member` = the Default property. |
| `New C(args)` | `Info.Calls[newExpr]` = `Call{Kind: CallCtor, Proc: ctor, Member, Result: C}`. Lowering allocates (`$new_C`), then calls the ctor with that Me. |
| TYPE `T(args)` (T declares a Sub New) | `Info.Calls[callExpr]` = `Call{Kind: CallCtor, Result: T}`. Lowering makes a zero value, then calls the ctor with Me = its reference. |
| `MyBase.New(args)` (first stmt of a ctor) | `Proc.BaseStmt` = that ExprStmt, `Proc.BaseCall` = `Info.Calls[callExpr]` = `Call{Kind: CallCtor, Base, ImplicitMe, Result: TVoid}` |
| implicit base call | `Proc.BaseCall` (Args all nil, Defaults set), `BaseStmt` nil. Lowering emits it first. |
| ctor order | BaseCall, then `ClassInfo.Init` (if any), then the body (without BaseStmt) |
| user operator `a + b`, `-a` | `Info.Calls[binaryExpr/unaryExpr]` = `Call{Kind: CallMethod, Static, Member: operator, Args: [X, Y] or [X]}` |
| compound assignment with a user operator | `Info.Calls[assignStmt]` (Args `[Target, Value]`). The result is converted back to the target type like a builtin compound. |
| `Nothing` | `Info.Types[lit] = TNothing`. Wherever it converts: `Info.Convert[lit]` = target (String → "", numbers → 0, TYPE → zero value, array/ref → null). |
| implicit class → base/interface | `Info.Convert[e]` = target type (no runtime check needed) |
| `a Is b` / `IsNot` | `Info.Types[isExpr] = TBoolean`; operands are refs or Nothing |
| `TypeOf x Is T` | `Info.TypeRefs[e.Type]` = T (class or interface) |
| `DirectCast/CType(x, T)` | class/interface T: `Info.Types[cast] = T` (runtime check, error 13). Numeric/enum T (CType, or DirectCast to an enum): `Info.Convert[x] = T`. Identical types: no-op. |
| `TryCast(x, T)` | `Info.Types[cast] = T` (Nothing on a wrong type) |
| array literal `{a, b}` | `Info.Types[lit]` = the 1-D `ArrayType`; each element carries `Info.Convert` to the element type |
| `For Each` | `Info.ForEach[stmt]` (C3); also `Uses`/`Defs` of the variable |
| ParamArray call | `Call.Pack` + `Call.Packed` (elements converted to the element type); `Args[last] == nil` and `Defaults[last] == nil`. A single argument of the identical array type is passed through: `Args[last] = x`, `Pack` false. |
| named arguments | mapped into `Args` in parameter order; lowering evaluates in parameter order |
| enum member `E.A` | `Info.Members[sel]` + `Info.Consts[sel]` (type `*EnumType`, value in `I`) |

### C5. Hook points and the phase order

**Handler lists.**
- `stmtHandlers`, `exprHandlers`, `finishers` are unchanged.
- New in B1: `wantHandlers []func(c *checker, e ast.Expr, want types.Type) (types.Type, bool)` and `(c *checker) exprWant(e, want) types.Type`. These are target-typed expressions: B5 registers the array-literal handler and Part C the lambda handler. Callers of `exprWant`:
  - `dimVar` initializers;
  - assignment values;
  - `Return` values;
  - binder arguments that wait for their parameter (`targetTyped`);
  - ParamArray elements;
  - array-literal elements;
  - field initializers.

**Pending features (B1 `pending.go`).** Part C deletes the Lambda/Generics/function-type cases and replaces `genericDecl`; Part E deletes the Try/Throw cases.
- `pendingStmt`: WB4001 "Try" / "Throw".
- `pendingExpr`: WB4001 "Lambda" / "Generics" for `GenericExpr`.
- `pendingTypeRef(tr) bool`: WB4001 "Function types" / "Generics". It is called first in `resolveType`.
- `genericDecl(name, params) bool`: WB4001 "Generics" at the name. The class or procedure is then skipped.
- `arrayOf(elem, rank, span)`: WB4001 "Arrays of arrays".
- `pending_test.go` pins each of these. Part C and Part E delete the rows they implement.

**Binder (B3 `args.go`).**
- `type candidate struct { proc *Proc; member *types.Member; sig *types.Signature }`.
- `bindCall(name *ast.Ident, cands []candidate, args []ast.Expr) *Call` evaluates every argument once and applies P4a-17/18/19. It reports WB2010/2011/2124/2126/2127.
- `procCall(name, sym, args)` handles module procedures.
- `targetTyped(x)` and `fitsTarget(x, t)` decide which arguments wait for their parameter type. Part C extends both for `LambdaExpr`.

**Lookup.**
- `lookup` (symbols.go) checks owner members at the module-global level when `c.owner != nil`.
- Part C inserts the prelude after `importedSym`.
- Side-effect-free helpers: `userValue(name)` (scopes + owner members + imports, no builtins), `typeNamed(id)` (type namespace + imports) and `moduleQualified(id)`. Part C adds prelude types to `typeNamed` and `moduleType`.

**Objects and calls.**
- `objectExpr` runs first in `callHandler`. It claims every non-module selector, unqualified member identifiers, member calls and TYPE construction.
- `callValue(e *ast.CallExpr, t types.Type)` applies arguments to a value of class/TYPE type (the Default property). `callExpr` and `applyArgs` call it before WB2107. Part C adds function-value calls (`CallClosure`) here.
- The ExprStmt handler (`objects.go`) evaluates any call expression with `c.stmtCall` set. A Sub call there is not WB2005; a non-call value is WB2004.

**Other hooks.**
- `skipLabelScan(n)` (members.go): `collectLabels` does not descend into Class, Interface, Enum or TYPE declarations. Part C adds `LambdaExpr`.
- `save()`/`restore()` (classes.go) save and restore the checker context (module, scopes, proc, owner). They are used for on-demand enum values, and Part C uses them for instantiation.
- `classList []*ClassInfo` (checker): Part C appends instance classes before `assignClassIDs` runs.
- `Proc.IRName`: Part C adds the lambda case.
- `flow.bodies`: Part E adds `TryStmt`.
- `Program.Catchable`: set by Part E.

**`checkModules` order (B2):**
1. buildModules (Part C: prelude modules first).
2. applyOptions; `Main.Body` = the module bodies, which keep `ClassDecl`; Interface and Enum declarations are dropped.
3. collectData.
4. Per module: `declareTypes`, then `declareClasses` (classes, interfaces, enums and enum member symbols). Part C registers templates here through `genericDecl`.
5. Per module: `topConsts`. Enum values are computed on demand.
6. `enumValues`.
7. `resolveFields`, then `orderTypes`.
8. `resolveBases` (WB2201–WB2204, cycles cut).
9. Per module: `declareProcs` (overloads, WB2125).
10. `declareMembers`: interfaces, TYPE members, class members, implicit ctors and init procs, then `finishClass` base first (layout, WB2207/WB2208, slots, WB2206, `Impls`).
11. `collectLabels` for Main and every Proc.
12. Module bodies (Main). A `ClassDecl` statement checks the Shared initializers in class context.
13. `for i := 0; i < len(Procs); i++ { checkProc }`. The index loop means procs appended during checking (Part C instances) are checked too. `checkProc` sets `c.owner` and calls `prologue`: RoleInit checks the instance initializers, RoleCtor sets up the base call.
14. `assignClassIDs` (DFS preorder over `classList`).
15. finishers.

### C6. Diagnostic positions

**Inheritance and interfaces:**
- WB2201–WB2204: at the `Inherits`/`Implements` TypeRef name. Arguments: name is the class (2201/2204) or the named type (2202/2203).
- WB2205: at `NewExpr.Type.Name`.
- WB2206: at the class name. One per class: the first missing MustOverride member, else the first missing interface member.
- WB2207 and WB2208: at the member name.

**Me, MyBase and constructors:**
- WB2209: at `Me`, at `MyBase`, or at the member identifier. Name is "Me", "MyBase" or the member.
- WB2210: at `MyBase`.
- WB2211: at the ctor name; for an implicit ctor, at the class name.

**Operators:**
- WB2212 and WB2213: at the operator token. Expected is "2", "1", or "1 or 2" for `+`/`-`.

**Declarations:**
- WB2214: at the member name.
- WB2215: at the enum member name.
- WB2216: at the property name.
- WB2125: at the later declaration's name.
- WB2128: at the parameter name.

**Calls:**
- WB2124: at the call name (the operator for operators, the type name for ctors).
- WB2126 and WB2127: at `NamedArg.Name`.

**Statements and casts:**
- WB2129: at the `In` expression.
- WB2130: at `{`.
- WB2131: at `IsExpr.OpSpan`.
- WB2132: at the cast's `X`.

**Member access:**
- WB2122: at the member identifier.
- WB2123: at the member identifier. Access is `Member.Access.String()`; type is the declaring owner.
- WB2110 (TYPE without that member) and WB2111 (no members): unchanged.

### C7. What Parts C and E add (no collisions)

**Part C:**
- WB2001 for `__` names, the prelude modules and their lookup, templates and instances (WB2219/2220/2301/5009).
- Lambdas: a want-handler and an expr-handler in a new `lambdas.go`, capture marking (`Symbol.Captured`, `Proc.Parent/Captures/UsesMe`), RoleLambda, `CallClosure`.
- Function types from `FuncTypeRef` (replacing the pending case).
- Intrinsics (`CallIntrinsic`).
- Part C does not change the C3 field set except for the fields marked "C".

**Part E:**
- A new `exceptions.go`: `TryStmt`/`ThrowStmt` handlers, which replace the pending cases.
- WB2401–2404, `Err`, `Catchable`, and `flow.bodies` for Try.

### C8. Notes for lowering (Part D)

- **Names.** Use `Proc.IRName()` for every function name, and name statics through it as well. Class heap types follow `Program.Classes`.
- **Me.** An instance member Proc takes `Me` first; Me is not in `Params`. In a TYPE member, Me is the struct reference.
- **ByRef.** `Call.ByRefOut` may mark a class field argument (its root is the field's member symbol). Properties and constants are never lvalues.
- **Shared members.**
  - `Program.Shared` symbols are globals.
  - Their initializers run where the `ClassDecl` stands in `Main.Body`: `Program.ClassDecls[decl].Shared`, in order.
  - Instance initializers run through `ClassInfo.Init`.
- **Types.** Enums are I32, and an enum converts like Integer wherever `Info.Convert` names a numeric type. Interface values and `Nothing` are `(ref null $Object)`.
- **Dispatch.**
  - Overrides share `Member.Slot`.
  - An interface call uses `ClassType.Impls[interface member]` for each class.
  - `Call.Proc` of an abstract member has no body.

## Part 0 change requests

1. **Testdata path (§3 row B).** The sema expectation programs live in `internal/wasbas/testdata/sema/`, not `internal/wasbas/sema/testdata/`: `sema/expect_test.go:17` sets `semaTestDir = "../testdata/sema"`. This is the same as Part A's change request 1, and Parts C and E are affected too.
2. **Task split (§14).** B0–B5 instead of B0–B4 (C1). Batches are unchanged: B0 is in batch 1, B1–B5 in batch 2. `moduleBody` moves from Part 0's B4 into B2, because classes in imported modules need it as soon as they exist.
3. **§12 test mapping.** WB2205 is tested in `p4a_members.bas` (B3), not in `p4a_classes.bas`, because it needs constructor binding. B1 gets `pending_test.go`, which pins the clean WB4001 of the Part C/E constructs.
4. **Sema decisions Part 0 leaves open** (written as accepted):
   - a. `Program.Shared` is separate from `Globals`, and a `ClassDecl` stays in `Main.Body` as the point where its Shared initializers run (§4.2 says "initialized with the module's globals, in module order").
   - b. TYPE field initializers and TYPE auto-properties are WB4001 ("TYPE field initializer", "TYPE auto-property"). P4a-7 keeps `Dim v As T` as a pure zero value, so there is no init call that could run them.
   - c. With named arguments, arguments are evaluated in parameter order (P4a-18 does not say).
   - d. P4a-20 array results require array assignment to dynamic arrays, parameters and function results, and `Dim b = <array expression>`. These become legal. WB4001 "Array assignment"/"Array initializer" stay for fixed arrays: the `sema_test.go:402–410` pins use `Dim a(3)`.
   - e. `T(args)` is construction only when TYPE `T` declares a `Sub New`. Otherwise `T(…)` keeps its old meaning (P4a-7: no memberwise constructor). Existing programs are therefore unaffected.
   - f. Class `Const` members default to `Public` (P4a-23 does not list constants).
   - g. Arrays of arrays (`Dim a() As Integer()`, `xs() As Integer()`) are WB4001 "Arrays of arrays".
   - h. Codes for cases §10 does not name:
     - `TypeOf` on a non-class/interface value: WB2131 with op "TypeOf".
     - `New`/`TypeOf … Is` with a non-class type: WB2202.
     - These are WB2214: ReadOnly property with Set; Default without parameters or a second Default; MustOverride in a class that is not MustInherit; Shared together with Overridable/Overrides/MustOverride; modifiers on constants, fields, ctors and operators that §4.2 does not allow.
     - A Set parameter whose type differs from the property type: WB2101.
     - A field without `As` and without `As New`: WB2009.
     - Enum overflow past Integer: WB2215.
   - i. Overload lookup across inheritance hides by signature (`ClassType.Lookup`), so overriding one overload keeps the others visible.
5. **Heads-up for Part C (P4a-8).** The inclusion scan matches identifier tokens. The contextual accessor word `Set` (Part A: an IDENT) equals the prelude class name `Set`, so every program with a property Set accessor would pull in `collections`. The scan should skip `Set` and `Get` at the start of an accessor line.

### Task B0: Catalog, translations, pending set and corpus prefixes

**Files:**
- Modify: `internal/wasbas/diag/catalog.go`, `internal/wasbas/conformance/conformance.go`, `ui/lang/wasbas/en.json`, `ui/lang/wasbas/de.json`, `ui/lang/wasbas/{cs,da,el,es,fr,hi,it,ja,nl,no,pl,pt,sv,zh}.json`
- Test: `internal/wasbas/diag/catalog_test.go`, `internal/wasbas/conformance/conformance_test.go`, `internal/wasbas/sema/coverage_test.go`

- [ ] **Step 1: Pin the new catalog size, two templates and the new prefixes**

Edit: `internal/wasbas/diag/catalog_test.go`
Old:
```go
	if len(Catalog) != 88 {
		t.Fatalf("catalog has %d entries, want 88", len(Catalog))
```
New:
```go
	if len(Catalog) != 127 {
		t.Fatalf("catalog has %d entries, want 127", len(Catalog))
```

Edit: `internal/wasbas/diag/catalog_test.go`
Old:
```go
		{"WB2105", "Converting {from} to {to} may lose data; use {fn}"},
```
New:
```go
		{"WB2105", "Converting {from} to {to} may lose data; use {fn}"},
		{"WB2132", "{cast} cannot convert {from} to {to}"},
		{"WB2301", "Error in {instance}: {message}"},
```

Edit: `internal/wasbas/conformance/conformance_test.go`
Old:
```go
func TestLoadRejectsBadCorpus(t *testing.T) {
```
New:
```go
func TestLoadAcceptsP4aPrefixes(t *testing.T) {
	var pairs []string
	for _, p := range []string{"cls_", "fn_", "gen_", "exc_"} {
		pairs = append(pairs, p+"probe.bas", "' "+p+"probe: prefix check\nPrint 1\n", p+"probe.out", " 1\n")
	}
	cases, err := Load(writeCaseFiles(t, pairs...))
	if err != nil {
		t.Fatal(err)
	}
	if len(cases) != 4 {
		t.Fatalf("loaded %d cases, want 4", len(cases))
	}
}

func TestLoadRejectsBadCorpus(t *testing.T) {
```

- [ ] **Step 2: Run the pins and watch them fail**

```bash
go test ./internal/wasbas/diag/ -count=1
```
Expected: FAIL. `TestCatalogShape` reports `catalog has 88 entries, want 127`, and `TestCatalogTemplatesVerbatim` reports the WB2132 and WB2301 templates as `""`.

```bash
go test ./internal/wasbas/conformance/ -run '(?i)(TestLoad)' -count=1
```
Expected: FAIL in `TestLoadAcceptsP4aPrefixes` with `cls_probe.bas: name must start with one of fmt_, num_, …`.

- [ ] **Step 3: Add the 39 catalog entries**

Edit: `internal/wasbas/diag/catalog.go`
Old:
```go
	entry("WB1030", Error, "Import statements must come before all other statements except Option"),
```
New:
```go
	entry("WB1030", Error, "Import statements must come before all other statements except Option"),
	entry("WB1031", Error, "'{member}' is not allowed in {container}"),
	entry("WB1032", Error, "A positional argument cannot follow a named argument"),
```

Edit: `internal/wasbas/diag/catalog.go`
Old:
```go
	entry("WB2121", Error, "'{name}' is Private in module '{module}'"),
```
New:
```go
	entry("WB2121", Error, "'{name}' is Private in module '{module}'"),
	entry("WB2122", Error, "'{type}' has no member '{name}'"),
	entry("WB2123", Error, "'{name}' is {access} in '{type}'"),
	entry("WB2124", Error, "The call to '{name}' is ambiguous between {count} overloads"),
	entry("WB2125", Error, "'{name}' already has an overload with the same parameter types"),
	entry("WB2126", Error, "'{proc}' has no parameter named '{name}'"),
	entry("WB2127", Error, "The argument for parameter '{name}' is given twice"),
	entry("WB2128", Error, "'ParamArray' must be the last parameter and a one-dimensional array"),
	entry("WB2129", Error, "'For Each' needs an array or a collection with Count and a Default Item property, found {type}"),
	entry("WB2130", Error, "Cannot infer the element type of this array literal; add 'As <type>'"),
	entry("WB2131", Error, "'{op}' needs class, interface or function values, found {type}"),
	entry("WB2132", Error, "{cast} cannot convert {from} to {to}"),
	entry("WB2201", Error, "Class '{name}' cannot inherit from itself"),
	entry("WB2202", Error, "'{name}' is not a class"),
	entry("WB2203", Error, "'{name}' is not an interface"),
	entry("WB2204", Error, "Class '{name}' cannot inherit from NotInheritable class '{base}'"),
	entry("WB2205", Error, "Cannot create an instance of MustInherit class '{name}'"),
	entry("WB2206", Error, "Class '{name}' must implement '{member}' of '{owner}'"),
	entry("WB2207", Error, "'{name}' is marked Overrides but no base class has an Overridable member with the same name and parameters"),
	entry("WB2208", Error, "'{name}' hides an Overridable member of '{base}'; add 'Overrides'"),
	entry("WB2209", Error, "'{name}' is only valid inside an instance member of a class or TYPE"),
	entry("WB2210", Error, "'MyBase.New' must be the first statement of a constructor"),
	entry("WB2211", Error, "Class '{base}' has no constructor without parameters; call MyBase.New first"),
	entry("WB2212", Error, "Operator '{op}' needs a parameter of type '{type}'"),
	entry("WB2213", Error, "Operator '{op}' takes {expected} parameter(s)"),
	entry("WB2214", Error, "'{modifier}' is not allowed on {what}"),
	entry("WB2215", Error, "Enum member '{name}' needs an Integer constant value"),
	entry("WB2216", Error, "Property '{name}' needs a Get accessor"),
	entry("WB2217", Error, "Cannot infer the type of parameter '{name}'; add 'As <type>'"),
	entry("WB2218", Error, "A lambda cannot use the ByRef parameter '{name}'"),
	entry("WB2219", Error, "'{name}' needs {expected} type argument(s) but got {got}"),
	entry("WB2220", Error, "Cannot infer type argument '{name}' of '{proc}'; add '(Of <type>)'"),
	entry("WB2301", Error, "Error in {instance}: {message}"),
	entry("WB2401", Error, "'{name}' does not inherit from Exception"),
	entry("WB2402", Error, "'Throw' without a value is only allowed inside 'Catch'"),
	entry("WB2403", Error, "Cannot jump into or out of a Try, Catch or Finally block"),
	entry("WB2404", Error, "Cannot leave a Finally block with '{stmt}'"),
```

Edit: `internal/wasbas/diag/catalog.go`
Old:
```go
	entry("WB5008", Error, "The compiler is busy; try again in a moment"),
```
New:
```go
	entry("WB5008", Error, "The compiler is busy; try again in a moment"),
	entry("WB5009", Error, "Generic instantiations are nested deeper than {limit}"),
```

- [ ] **Step 4: Run the catalog tests**

```bash
go test ./internal/wasbas/diag/ -count=1
```
Expected: `ok  	aurago/internal/wasbas/diag`. The order check in `TestCatalogShape` passes because the entries are in code order.

- [ ] **Step 5: Add the English and German texts and copy the other 14 locales**

Edit: `ui/lang/wasbas/en.json`
Old:
```json
  "wasbas.diag.WB1030": "Import statements must come before all other statements except Option",
```
New:
```json
  "wasbas.diag.WB1030": "Import statements must come before all other statements except Option",
  "wasbas.diag.WB1031": "'{member}' is not allowed in {container}",
  "wasbas.diag.WB1032": "A positional argument cannot follow a named argument",
```

Edit: `ui/lang/wasbas/en.json`
Old:
```json
  "wasbas.diag.WB2121": "'{name}' is Private in module '{module}'",
```
New:
```json
  "wasbas.diag.WB2121": "'{name}' is Private in module '{module}'",
  "wasbas.diag.WB2122": "'{type}' has no member '{name}'",
  "wasbas.diag.WB2123": "'{name}' is {access} in '{type}'",
  "wasbas.diag.WB2124": "The call to '{name}' is ambiguous between {count} overloads",
  "wasbas.diag.WB2125": "'{name}' already has an overload with the same parameter types",
  "wasbas.diag.WB2126": "'{proc}' has no parameter named '{name}'",
  "wasbas.diag.WB2127": "The argument for parameter '{name}' is given twice",
  "wasbas.diag.WB2128": "'ParamArray' must be the last parameter and a one-dimensional array",
  "wasbas.diag.WB2129": "'For Each' needs an array or a collection with Count and a Default Item property, found {type}",
  "wasbas.diag.WB2130": "Cannot infer the element type of this array literal; add 'As <type>'",
  "wasbas.diag.WB2131": "'{op}' needs class, interface or function values, found {type}",
  "wasbas.diag.WB2132": "{cast} cannot convert {from} to {to}",
  "wasbas.diag.WB2201": "Class '{name}' cannot inherit from itself",
  "wasbas.diag.WB2202": "'{name}' is not a class",
  "wasbas.diag.WB2203": "'{name}' is not an interface",
  "wasbas.diag.WB2204": "Class '{name}' cannot inherit from NotInheritable class '{base}'",
  "wasbas.diag.WB2205": "Cannot create an instance of MustInherit class '{name}'",
  "wasbas.diag.WB2206": "Class '{name}' must implement '{member}' of '{owner}'",
  "wasbas.diag.WB2207": "'{name}' is marked Overrides but no base class has an Overridable member with the same name and parameters",
  "wasbas.diag.WB2208": "'{name}' hides an Overridable member of '{base}'; add 'Overrides'",
  "wasbas.diag.WB2209": "'{name}' is only valid inside an instance member of a class or TYPE",
  "wasbas.diag.WB2210": "'MyBase.New' must be the first statement of a constructor",
  "wasbas.diag.WB2211": "Class '{base}' has no constructor without parameters; call MyBase.New first",
  "wasbas.diag.WB2212": "Operator '{op}' needs a parameter of type '{type}'",
  "wasbas.diag.WB2213": "Operator '{op}' takes {expected} parameter(s)",
  "wasbas.diag.WB2214": "'{modifier}' is not allowed on {what}",
  "wasbas.diag.WB2215": "Enum member '{name}' needs an Integer constant value",
  "wasbas.diag.WB2216": "Property '{name}' needs a Get accessor",
  "wasbas.diag.WB2217": "Cannot infer the type of parameter '{name}'; add 'As <type>'",
  "wasbas.diag.WB2218": "A lambda cannot use the ByRef parameter '{name}'",
  "wasbas.diag.WB2219": "'{name}' needs {expected} type argument(s) but got {got}",
  "wasbas.diag.WB2220": "Cannot infer type argument '{name}' of '{proc}'; add '(Of <type>)'",
  "wasbas.diag.WB2301": "Error in {instance}: {message}",
  "wasbas.diag.WB2401": "'{name}' does not inherit from Exception",
  "wasbas.diag.WB2402": "'Throw' without a value is only allowed inside 'Catch'",
  "wasbas.diag.WB2403": "Cannot jump into or out of a Try, Catch or Finally block",
  "wasbas.diag.WB2404": "Cannot leave a Finally block with '{stmt}'",
```

Edit: `ui/lang/wasbas/en.json`
Old:
```json
  "wasbas.diag.WB5008": "The compiler is busy; try again in a moment",
```
New:
```json
  "wasbas.diag.WB5008": "The compiler is busy; try again in a moment",
  "wasbas.diag.WB5009": "Generic instantiations are nested deeper than {limit}",
```

Edit: `ui/lang/wasbas/de.json`
Old:
```json
  "wasbas.diag.WB1030": "Import-Anweisungen müssen vor allen anderen Anweisungen außer Option stehen",
```
New:
```json
  "wasbas.diag.WB1030": "Import-Anweisungen müssen vor allen anderen Anweisungen außer Option stehen",
  "wasbas.diag.WB1031": "'{member}' ist in {container} nicht erlaubt",
  "wasbas.diag.WB1032": "Ein Positionsargument kann nicht auf ein benanntes Argument folgen",
```

Edit: `ui/lang/wasbas/de.json`
Old:
```json
  "wasbas.diag.WB2121": "'{name}' ist im Modul '{module}' Private",
```
New:
```json
  "wasbas.diag.WB2121": "'{name}' ist im Modul '{module}' Private",
  "wasbas.diag.WB2122": "'{type}' hat kein Mitglied '{name}'",
  "wasbas.diag.WB2123": "'{name}' ist in '{type}' {access}",
  "wasbas.diag.WB2124": "Der Aufruf von '{name}' ist zwischen {count} Überladungen mehrdeutig",
  "wasbas.diag.WB2125": "'{name}' hat schon eine Überladung mit denselben Parametertypen",
  "wasbas.diag.WB2126": "'{proc}' hat keinen Parameter namens '{name}'",
  "wasbas.diag.WB2127": "Das Argument für den Parameter '{name}' wurde zweimal angegeben",
  "wasbas.diag.WB2128": "'ParamArray' muss der letzte Parameter und ein eindimensionales Array sein",
  "wasbas.diag.WB2129": "'For Each' braucht ein Array oder eine Sammlung mit Count und einer Default-Eigenschaft Item, gefunden wurde {type}",
  "wasbas.diag.WB2130": "Der Elementtyp dieses Array-Literals lässt sich nicht ableiten; ergänze 'As <Typ>'",
  "wasbas.diag.WB2131": "'{op}' braucht Klassen-, Schnittstellen- oder Funktionswerte, gefunden wurde {type}",
  "wasbas.diag.WB2132": "{cast} kann {from} nicht in {to} umwandeln",
  "wasbas.diag.WB2201": "Die Klasse '{name}' kann nicht von sich selbst erben",
  "wasbas.diag.WB2202": "'{name}' ist keine Klasse",
  "wasbas.diag.WB2203": "'{name}' ist keine Schnittstelle",
  "wasbas.diag.WB2204": "Die Klasse '{name}' kann nicht von der NotInheritable-Klasse '{base}' erben",
  "wasbas.diag.WB2205": "Von der MustInherit-Klasse '{name}' kann keine Instanz erzeugt werden",
  "wasbas.diag.WB2206": "Die Klasse '{name}' muss '{member}' von '{owner}' implementieren",
  "wasbas.diag.WB2207": "'{name}' ist als Overrides markiert, aber keine Basisklasse hat ein Overridable-Mitglied mit demselben Namen und denselben Parametern",
  "wasbas.diag.WB2208": "'{name}' verdeckt ein Overridable-Mitglied von '{base}'; ergänze 'Overrides'",
  "wasbas.diag.WB2209": "'{name}' ist nur innerhalb eines Instanzmitglieds einer Klasse oder eines TYPE gültig",
  "wasbas.diag.WB2210": "'MyBase.New' muss die erste Anweisung eines Konstruktors sein",
  "wasbas.diag.WB2211": "Die Klasse '{base}' hat keinen Konstruktor ohne Parameter; rufe zuerst MyBase.New auf",
  "wasbas.diag.WB2212": "Der Operator '{op}' braucht einen Parameter vom Typ '{type}'",
  "wasbas.diag.WB2213": "Der Operator '{op}' hat {expected} Parameter",
  "wasbas.diag.WB2214": "'{modifier}' ist nicht erlaubt für: {what}",
  "wasbas.diag.WB2215": "Das Enum-Mitglied '{name}' braucht einen konstanten Integer-Wert",
  "wasbas.diag.WB2216": "Die Eigenschaft '{name}' braucht einen Get-Accessor",
  "wasbas.diag.WB2217": "Der Typ des Parameters '{name}' lässt sich nicht ableiten; ergänze 'As <Typ>'",
  "wasbas.diag.WB2218": "Ein Lambda kann den ByRef-Parameter '{name}' nicht verwenden",
  "wasbas.diag.WB2219": "'{name}' braucht {expected} Typargument(e), erhielt aber {got}",
  "wasbas.diag.WB2220": "Das Typargument '{name}' von '{proc}' lässt sich nicht ableiten; ergänze '(Of <Typ>)'",
  "wasbas.diag.WB2301": "Fehler in {instance}: {message}",
  "wasbas.diag.WB2401": "'{name}' erbt nicht von Exception",
  "wasbas.diag.WB2402": "'Throw' ohne Wert ist nur innerhalb von 'Catch' erlaubt",
  "wasbas.diag.WB2403": "Sprünge in einen oder aus einem Try-, Catch- oder Finally-Block sind nicht möglich",
  "wasbas.diag.WB2404": "Ein Finally-Block kann nicht mit '{stmt}' verlassen werden",
```

Edit: `ui/lang/wasbas/de.json`
Old:
```json
  "wasbas.diag.WB5008": "Der Compiler ist ausgelastet; bitte gleich noch einmal versuchen",
```
New:
```json
  "wasbas.diag.WB5008": "Der Compiler ist ausgelastet; bitte gleich noch einmal versuchen",
  "wasbas.diag.WB5009": "Generische Instanzen sind tiefer als {limit} verschachtelt",
```

Copy en.json over the 14 locales that must stay byte copies (`ui/desktop_wasbas_i18n_test.go:97`):
```bash
for l in cs da el es fr hi it ja nl no pl pt sv zh; do cp ui/lang/wasbas/en.json ui/lang/wasbas/$l.json; done
```
Expected: no output.

```bash
go test ./ui -run '(?i)(TestWasBasTranslations)' -count=1
```
Expected: `ok  	aurago/ui`. Every catalog code has its en template, de has the same placeholders, and the 14 copies match.

- [ ] **Step 6: Impact of the coverage helper**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "needsExpect" --direction upstream --repo .
```
Expected: LOW or UNKNOWN. On HIGH/CRITICAL, stop and report. On UNKNOWN, confirm the only caller with `git grep -n "needsExpect" -- internal/wasbas/sema` (TestCoverage) and go on.

- [ ] **Step 7: Add the pending set**

Without it, `TestCoverage` now fails, because 37 new WB1–WB4 codes have no expectation yet.

Edit: `internal/wasbas/sema/coverage_test.go`
Old:
```go
func needsExpect(code diag.Code) bool {
	switch code {
```
New:
```go
func needsExpect(code diag.Code) bool {
	if pendingP4a[code] {
		return false
	}
	switch code {
```

Edit: `internal/wasbas/sema/coverage_test.go`
Old:
```go
	switch string(code)[:3] {
	case "WB1", "WB2", "WB3", "WB4":
		return true
	}
	return false
}
```
New:
```go
	switch string(code)[:3] {
	case "WB1", "WB2", "WB3", "WB4":
		return true
	}
	return false
}

// pendingP4a lists the 39 P4a codes (Part 0 section 10). Their expectation
// files arrive with later tasks; a code with an expectation passes anyway.
// Part F's last task empties the set.
var pendingP4a = map[diag.Code]bool{
	"WB1031": true, "WB1032": true,
	"WB2122": true, "WB2123": true, "WB2124": true, "WB2125": true, "WB2126": true, "WB2127": true,
	"WB2128": true, "WB2129": true, "WB2130": true, "WB2131": true, "WB2132": true,
	"WB2201": true, "WB2202": true, "WB2203": true, "WB2204": true, "WB2205": true, "WB2206": true,
	"WB2207": true, "WB2208": true, "WB2209": true, "WB2210": true, "WB2211": true, "WB2212": true,
	"WB2213": true, "WB2214": true, "WB2215": true, "WB2216": true, "WB2217": true, "WB2218": true,
	"WB2219": true, "WB2220": true,
	"WB2301": true,
	"WB2401": true, "WB2402": true, "WB2403": true, "WB2404": true,
	"WB5009": true,
}
```

```bash
go test ./internal/wasbas/sema/ -run '(?i)(TestCoverage)' -count=1
```
Expected: `ok  	aurago/internal/wasbas/sema`.

- [ ] **Step 8: Accept the P4a corpus prefixes**

Edit: `internal/wasbas/conformance/conformance.go`
Old:
```go
var Prefixes = []string{"fmt_", "num_", "str_", "ctl_", "proc_", "arr_", "type_", "io_", "data_", "rnd_", "math_", "err_", "yield_"}
```
New:
```go
var Prefixes = []string{"fmt_", "num_", "str_", "ctl_", "proc_", "arr_", "type_", "io_", "data_", "rnd_", "math_", "err_", "yield_", "cls_", "fn_", "gen_", "exc_"}
```

```bash
go test ./internal/wasbas/conformance/ -run '(?i)(TestLoad)' -count=1
```
Expected: `ok  	aurago/internal/wasbas/conformance`. `TestLoadAcceptsP4aPrefixes`, `TestLoadReadsCasesAndDirectives` and `TestLoadRejectsBadCorpus` pass.

- [ ] **Step 9: Format check and commit**

```bash
gofmt -l internal/wasbas/diag internal/wasbas/conformance internal/wasbas/sema
```
Expected: no output.

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): P4a diagnostics catalog, translations, pending set and corpus prefixes" -- internal/wasbas/diag/catalog.go internal/wasbas/diag/catalog_test.go internal/wasbas/conformance/conformance.go internal/wasbas/conformance/conformance_test.go internal/wasbas/sema/coverage_test.go ui/lang/wasbas/en.json ui/lang/wasbas/de.json ui/lang/wasbas/cs.json ui/lang/wasbas/da.json ui/lang/wasbas/el.json ui/lang/wasbas/es.json ui/lang/wasbas/fr.json ui/lang/wasbas/hi.json ui/lang/wasbas/it.json ui/lang/wasbas/ja.json ui/lang/wasbas/nl.json ui/lang/wasbas/no.json ui/lang/wasbas/pl.json ui/lang/wasbas/pt.json ui/lang/wasbas/sv.json ui/lang/wasbas/zh.json
```
Expected: detect-changes lists the touched files (partial/UNKNOWN is normal for WasBas); the commit script prints the new commit hash.

### Task B1: Type model, sema records and pending features

**Files:**
- Create: `internal/wasbas/sema/pending.go`
- Modify: `internal/wasbas/types/types.go`, `internal/wasbas/types/const.go`, `internal/wasbas/sema/info.go` (full rewrite), `internal/wasbas/sema/symbols.go`
- Test: `internal/wasbas/sema/pending_test.go` (create)

After this task:
- Programs that use lambdas, generics, function types, Try or Throw give a clean WB4001 instead of WB9001.
- The class, interface, enum and member types exist in `types`.
- `info.go` has every record from contract C3, though nothing fills the new records yet.
- `resolveType` handles `T()`, `(Of …)` and function-type TypeRefs, and records `Info.TypeRefs`.

Interface for the rest of Part B and for Parts C and E:
- `c.unsupported(span, feature)` reports WB4001.
- `c.exprWant(e, want)` and `wantHandlers` handle target-typed expressions.
- `c.arrayOf(elem, rank, span)`, `c.genericDecl(name, params)` and `c.pendingTypeRef(tr)`.

- [ ] **Step 1: Write the pending-feature test**

File: `internal/wasbas/sema/pending_test.go`
```go
package sema

import (
	"strings"
	"testing"

	"aurago/internal/wasbas/diag"
)

// TestPendingFeatures pins the clean WB4001 of the P4a constructs that later
// parts implement (Part B contract C5). Part C deletes the function type,
// generic and lambda rows, Part E the Try and Throw rows.
func TestPendingFeatures(t *testing.T) {
	for _, tc := range []struct{ src, want, feature string }{
		{"Dim f As Function(Integer) As Integer\n", "WB4001@1:10", "Function types"},
		{"Dim p As Pair(Of Integer)\n", "WB4001@1:10", "Generics"},
		{"Dim g = Function(x As Integer) x * 2\n", "WB4001@1:9", "Lambda"},
		{"Dim m = Pick(Of Integer)(1, 2)\n", "WB4001@1:9", "Generics"},
		{"Try\n    Print 1\nCatch\nEnd Try\n", "WB4001@1:1", "Try"},
		{"Throw\n", "WB4001@1:1", "Throw"},
	} {
		k := checkText(t, tc.src)
		got := codes(k.all, diag.Error)
		if got != tc.want || !strings.Contains(messages(k.all), "'"+tc.feature+"' is not supported") {
			t.Errorf("%q: got %q, want %q (%s)\n%s", tc.src, got, tc.want, tc.feature, messages(k.all))
		}
	}
}
```

- [ ] **Step 2: Run it and watch it fail**

```bash
go test ./internal/wasbas/sema/ -run '(?i)(TestPendingFeatures)' -count=1
```
Expected: FAIL. The function-type and generic-type rows give `got ""`, because `resolveType` returns nil for a nil Name and says nothing. The lambda, `Pick(Of …)`, Try and Throw rows give `WB9001` (`no checker for *ast.LambdaExpr` and so on).

- [ ] **Step 3: Impact of the functions this task edits**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "Widens" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "Convert" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "concatText" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "foldCompare" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "ConstValue.String" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "newInfo" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "resolveType" --direction upstream --repo .
```
Expected: a risk level and caller list for each symbol.
- HIGH/CRITICAL: stop and report the callers.
- UNKNOWN, or a name that does not resolve (`ConstValue.String`): confirm with a scoped search, for example `git grep -n "Widens(\|types.Convert(\|resolveType(" -- internal/wasbas`, then go on.

All of these changes are additive: old types never take the new branches.

- [ ] **Step 4: Extend the type model**

Edit: `internal/wasbas/types/types.go`
Old:
```go
// Package types is the WasBas type model (Part 0 section 4.4): basic types,
// interned array types, TYPE structs, procedure signatures, promotion and
// widening, and typed constants (const.go).
package types

import (
	"strings"
	"sync"
```
New:
```go
// Package types is the WasBas type model (Part 0 section 4.4): basic types,
// interned array types, TYPE structs, classes, interfaces, enums and their
// members (P4a), procedure signatures, promotion and widening, and typed
// constants (const.go).
package types

import (
	"strconv"
	"strings"
	"sync"
```

Edit: `internal/wasbas/types/types.go`
Old:
```go
	Struct
	Proc
)
```
New:
```go
	Struct
	Proc
	Class
	Interface
	Enum
	Nothing
)
```

Edit: `internal/wasbas/types/types.go`
Old:
```go
// The predeclared types.
var (
```
New:
```go
// The predeclared types; TNothing is the type of the Nothing literal.
var (
```

Edit: `internal/wasbas/types/types.go`
Old:
```go
	TString  = &Basic{String, "String"}
)
```
New:
```go
	TString  = &Basic{String, "String"}
	TNothing = &Basic{Nothing, "Nothing"}
)
```

Edit: `internal/wasbas/types/types.go`
Old:
```go
type StructType struct {
	Name   string
	Fields []*Field
	Decl   source.Span
	Index  int
	Module string // IR prefix of the declaring module; "" for the entry module
}
```
New:
```go
type StructType struct {
	Name    string
	Fields  []*Field
	Decl    source.Span
	Index   int
	Module  string    // IR prefix of the declaring module; "" for the entry module
	Members []*Member // field members first, then the declared members (P4a-7)
}
```

Edit: `internal/wasbas/types/types.go`
Old:
```go
// Field is a TYPE field. Type is an *ArrayType for array fields, whose constant
// bounds are in Dims.
type Field struct {
	Name  string
	Type  Type
	Index int
	Decl  source.Span
	Dims  []Dim
}
```
New:
```go
// Field is a TYPE field or the instance storage of a class field or
// auto-property. Type is an *ArrayType for array fields, whose constant bounds
// are in Dims. ReadOnly fields are assignable only in constructors.
type Field struct {
	Name     string
	Type     Type
	Index    int
	Decl     source.Span
	Dims     []Dim
	ReadOnly bool
}
```

Edit: `internal/wasbas/types/types.go`
Old:
```go
// Param is a procedure parameter. ByRef is effective (ModeDefault means false in
// P1); Default is non-nil iff Optional; Type is an *ArrayType for array params.
type Param struct {
	Name     string
	Type     Type
	ByRef    bool
	Optional bool
	Default  *ConstValue
	Array    bool
}
```
New:
```go
// Param is a procedure parameter. ByRef is effective (ModeDefault means false in
// P1); Default is non-nil iff Optional; Type is an *ArrayType for array params.
// A ParamArray parameter is the last one and has a one-dimensional array Type.
type Param struct {
	Name       string
	Type       Type
	ByRef      bool
	Optional   bool
	Default    *ConstValue
	Array      bool
	ParamArray bool
}
```

Edit: `internal/wasbas/types/types.go`
Old:
```go
// Widens reports implicit widening (Integer→Long/Single/Double, Long→Single/Double,
// Single→Double) or identity.
func Widens(from, to Type) bool {
	if Identical(from, to) {
		return true
	}
```
New:
```go
// Widens reports implicit widening (Integer→Long/Single/Double, Long→Single/Double,
// Single→Double), reference widening (Nothing to any type, a class to a base
// class or an implemented interface) or identity.
func Widens(from, to Type) bool {
	if Identical(from, to) || refWidens(from, to) {
		return true
	}
```

Edit: `internal/wasbas/types/types.go`
Old:
```go
	case "string":
		return TString
	}
	return nil
}
```
New:
```go
	case "string":
		return TString
	}
	return nil
}

// Access is the declared accessibility of a member (P4a-23).
type Access uint8

// Accessibilities.
const (
	AccessPublic Access = iota + 1
	AccessPrivate
	AccessProtected
)

// String returns "Public", "Private" or "Protected".
func (a Access) String() string {
	switch a {
	case AccessPrivate:
		return "Private"
	case AccessProtected:
		return "Protected"
	}
	return "Public"
}

// MemberKind classifies a member.
type MemberKind uint8

// Member kinds.
const (
	MemberField MemberKind = iota + 1
	MemberConst
	MemberMethod
	MemberProperty
	MemberCtor
	MemberOperator
)

// Member is a field, constant, method, property, constructor or operator of a
// class, interface or TYPE, or a member of an enum (MemberConst). Sig holds the
// parameters of methods, constructors and operators and the index parameters
// of a property (its Result is Type then).
type Member struct {
	Kind      MemberKind
	Name      string // declared spelling; "New" for constructors; the operator symbol for operators
	Owner     Type   // *ClassType, *InterfaceType, *StructType or *EnumType
	Access    Access
	Shared    bool // no Me: Shared members, constants, enum members and operators
	ReadOnly  bool
	Virtual   bool // Overridable, MustOverride, Overrides, and every interface member
	Overrides bool
	Abstract  bool // no body: MustOverride and interface members
	Default   bool // the Default property
	Auto      bool // auto-property, stored like a field
	Unary     bool // unary operator
	HasGet    bool
	HasSet    bool
	Type      Type       // field, constant or property type; result of a method or operator (TVoid for Subs and constructors)
	Sig       *Signature // methods, constructors, operators; properties: the index parameters
	Field     *Field     // instance storage of a field or an instance auto-property; nil when Shared
	Const     *ConstValue
	Slot      *Member // virtual members: the root of the override chain (itself for a root)
	Overload  int     // 1-based position among the owner's members with the same IR name; 0 = not overloaded
	Decl      source.Span
}

// LocalName is the member's name inside its owner's IR namespace: get_Name and
// set_Name for property accessors, op_Add and so on for operators.
func (m *Member) LocalName(set bool) string {
	switch m.Kind {
	case MemberProperty:
		if set {
			return "set_" + m.Name
		}
		return "get_" + m.Name
	case MemberOperator:
		return OperatorName(m.Name, m.Unary)
	}
	return m.Name
}

// IRName is the IR function name of a method, constructor, operator or (with
// set) property accessor: "<owner>.<local>", "#n" appended for overload n >= 2.
func (m *Member) IRName(set bool) string {
	name := IRName(m.Owner) + "." + m.LocalName(set)
	if m.Overload >= 2 {
		name += "#" + strconv.Itoa(m.Overload)
	}
	return name
}

// operatorNames maps the case-folded operator symbols to their IR suffixes.
var operatorNames = map[string]string{
	"+": "Add", "-": "Sub", "*": "Mul", "/": "Div", "\x5c": "IntDiv", "mod": "Mod", "^": "Pow", "&": "Concat",
	"=": "Eq", "<>": "Ne", "<": "Lt", ">": "Gt", "<=": "Le", ">=": "Ge",
	"and": "And", "or": "Or", "xor": "Xor", "not": "Not",
}

// OperatorName maps an operator symbol to its IR local name: op_Add, op_Eq,
// op_Neg for unary minus and op_Plus for unary plus.
func OperatorName(op string, unary bool) string {
	if unary {
		switch op {
		case "-":
			return "op_Neg"
		case "+":
			return "op_Plus"
		}
	}
	if n, ok := operatorNames[strings.ToLower(op)]; ok {
		return "op_" + n
	}
	return "op_" + op
}

// IRName is the IR name of a TYPE, class, interface or enum (qualified by the
// module prefix in imported modules); other types give String.
func IRName(t Type) string {
	if n, ok := t.(interface{ IRName() string }); ok {
		return n.IRName()
	}
	if t == nil {
		return ""
	}
	return t.String()
}

func qualified(module, name string) string {
	if module == "" {
		return name
	}
	return module + "." + name
}

// ClassType is a class (P4a-1 to P4a-6). ID and Last number the classes in DFS
// preorder of the inheritance forest (sema.Program.Classes[ID] is the class),
// so a class C derives from B iff B.ID <= C.ID <= B.Last.
type ClassType struct {
	Name           string
	Module         string // IR prefix of the declaring module; "" for the entry module
	Decl           source.Span
	Base           *ClassType
	Ifaces         []*InterfaceType // own Implements list
	Fields         []*Field         // instance storage of the whole chain, base fields first; Field.Index = position
	Members        []*Member        // own members in declaration order; an implicit constructor comes last
	MustInherit    bool
	NotInheritable bool
	ID             int
	Last           int
	Impls          map[*Member]*Member // interface member -> implementing member (bases' interfaces included)
	TypeArgs       []Type              // type arguments of a generic instance (Part C)
}

// Kind returns Class.
func (c *ClassType) Kind() Kind { return Class }

// String returns the declared name.
func (c *ClassType) String() string { return c.Name }

// IRName is the class name, qualified by its module prefix in imported modules.
func (c *ClassType) IRName() string { return qualified(c.Module, c.Name) }

// DerivesFrom reports whether c is base or one of its descendants.
func (c *ClassType) DerivesFrom(base *ClassType) bool {
	for k := c; k != nil; k = k.Base {
		if k == base {
			return true
		}
	}
	return false
}

// Implements reports whether c or one of its bases lists i in Implements.
func (c *ClassType) Implements(i *InterfaceType) bool {
	for k := c; k != nil; k = k.Base {
		for _, x := range k.Ifaces {
			if x == i {
				return true
			}
		}
	}
	return false
}

// Lookup returns the members named name (case-insensitive) visible in c: its
// own, then those of its bases that no nearer member hides. A nearer member
// hides a base member when either is not a method; a method hides only
// methods with the same parameter types, so every visible overload is listed.
// Constructors and operators are never found by name.
func (c *ClassType) Lookup(name string) []*Member {
	var out []*Member
	for k := c; k != nil; k = k.Base {
		out = lookupInto(out, k.Members, name)
	}
	return out
}

// Ctors returns c's own constructors (constructors are not inherited).
func (c *ClassType) Ctors() []*Member { return ofKind(c.Members, MemberCtor) }

// Lookup returns the members of s named name (case-insensitive): field
// members, constants, methods and properties.
func (s *StructType) Lookup(name string) []*Member { return lookupInto(nil, s.Members, name) }

// Ctors returns the Sub New members of s.
func (s *StructType) Ctors() []*Member { return ofKind(s.Members, MemberCtor) }

// lookupInto appends the members of one level named name that the members
// already in out (the nearer levels) do not hide.
func lookupInto(out, members []*Member, name string) []*Member {
	n := len(out)
	for _, m := range members {
		if m.Kind == MemberCtor || m.Kind == MemberOperator || !strings.EqualFold(m.Name, name) {
			continue
		}
		if !hidden(out[:n], m) {
			out = append(out, m)
		}
	}
	return out
}

func hidden(nearer []*Member, m *Member) bool {
	for _, f := range nearer {
		if f.Kind != MemberMethod || m.Kind != MemberMethod || SameParams(f.Sig, m.Sig) {
			return true
		}
	}
	return false
}

func ofKind(members []*Member, kind MemberKind) []*Member {
	var out []*Member
	for _, m := range members {
		if m.Kind == kind {
			out = append(out, m)
		}
	}
	return out
}

// InterfaceType is an interface (P4a-4); every member is Abstract and Virtual.
// ID is the position in sema.Program.Interfaces.
type InterfaceType struct {
	Name    string
	Module  string
	Decl    source.Span
	Members []*Member
	ID      int
}

// Kind returns Interface.
func (i *InterfaceType) Kind() Kind { return Interface }

// String returns the declared name.
func (i *InterfaceType) String() string { return i.Name }

// IRName is the interface name, qualified by its module prefix in imported
// modules.
func (i *InterfaceType) IRName() string { return qualified(i.Module, i.Name) }

// Lookup returns the members of i named name (case-insensitive).
func (i *InterfaceType) Lookup(name string) []*Member { return lookupInto(nil, i.Members, name) }

// EnumType is an enum (Part 0 section 4.6): its members are MemberConst
// members whose Const.I holds the value. Index is the position in
// sema.Program.Enums.
type EnumType struct {
	Name    string
	Module  string
	Decl    source.Span
	Members []*Member
	Index   int
}

// Kind returns Enum.
func (e *EnumType) Kind() Kind { return Enum }

// String returns the declared name.
func (e *EnumType) String() string { return e.Name }

// IRName is the enum name, qualified by its module prefix in imported modules.
func (e *EnumType) IRName() string { return qualified(e.Module, e.Name) }

// Member returns the enum member with the given name (case-insensitive), or nil.
func (e *EnumType) Member(name string) *Member {
	for _, m := range e.Members {
		if strings.EqualFold(m.Name, name) {
			return m
		}
	}
	return nil
}

// DefaultProperty returns the Default property of a class (bases searched) or
// of a TYPE, or nil.
func DefaultProperty(t Type) *Member {
	switch t := t.(type) {
	case *ClassType:
		for k := t; k != nil; k = k.Base {
			if m := defaultIn(k.Members); m != nil {
				return m
			}
		}
	case *StructType:
		return defaultIn(t.Members)
	}
	return nil
}

func defaultIn(members []*Member) *Member {
	for _, m := range members {
		if m.Kind == MemberProperty && m.Default {
			return m
		}
	}
	return nil
}

// Operators returns the operator members for op (case-insensitive) with the
// given arity, declared by a TYPE, or by a class and its bases.
func Operators(t Type, op string, unary bool) []*Member {
	var out []*Member
	add := func(members []*Member) {
		for _, m := range members {
			if m.Kind == MemberOperator && m.Unary == unary && strings.EqualFold(m.Name, op) {
				out = append(out, m)
			}
		}
	}
	switch t := t.(type) {
	case *StructType:
		add(t.Members)
	case *ClassType:
		for k := t; k != nil; k = k.Base {
			add(k.Members)
		}
	}
	return out
}

// SameParams reports equal parameter counts and identical parameter types:
// the overload identity of P4a-17 (ByRef, Optional and results do not count).
func SameParams(a, b *Signature) bool {
	if a == nil || b == nil {
		return a == b
	}
	if len(a.Params) != len(b.Params) {
		return false
	}
	for i, p := range a.Params {
		if !Identical(p.Type, b.Params[i].Type) {
			return false
		}
	}
	return true
}

// IsRef reports the reference types: classes, interfaces, Nothing and
// function values.
func IsRef(t Type) bool {
	switch kindOf(t) {
	case Class, Interface, Nothing, Proc:
		return true
	}
	return false
}

// refWidens is the implicit reference widening: Nothing to any type, a class
// to a base class or to an interface it implements.
func refWidens(from, to Type) bool {
	if kindOf(from) == Nothing {
		k := kindOf(to)
		return k != Invalid && k != Void
	}
	c, ok := from.(*ClassType)
	if !ok {
		return false
	}
	switch to := to.(type) {
	case *ClassType:
		return c.DerivesFrom(to)
	case *InterfaceType:
		return c.Implements(to)
	}
	return false
}
```

- [ ] **Step 5: Enum constants in const.go**

Edit: `internal/wasbas/types/const.go`
Old:
```go
// Integer/Long/Boolean in I (Integer sign-extended, Boolean -1/0), Single (a float32 value) and Double in F, String in S.
```
New:
```go
// Integer, Long, Boolean and enum values in I (Integer sign-extended, Boolean -1/0), Single (a float32 value) and Double in F, String in S.
```

Edit: `internal/wasbas/types/const.go`
Old:
```go
	case Integer, Long:
		return strconv.FormatInt(c.I, 10)
	case Boolean:
```
New:
```go
	case Integer, Long, Enum:
		return strconv.FormatInt(c.I, 10)
	case Boolean:
```

Edit: `internal/wasbas/types/const.go`
Old:
```go
// and numeric never convert (ErrMismatch), nor does anything to Boolean.
func Convert(c ConstValue, to Type) (ConstValue, error) {
	from, dst := kindOf(c.Type), kindOf(to)
	if from == dst && from != Invalid {
```
New:
```go
// and numeric never convert (ErrMismatch), nor does anything to Boolean. An
// enum value converts like an Integer; only Integer and Long convert to an enum
// (range-checked to Integer).
func Convert(c ConstValue, to Type) (ConstValue, error) {
	from, dst := kindOf(c.Type), kindOf(to)
	if dst == Enum && from != Enum {
		if from != Integer && from != Long {
			return ConstValue{}, ErrMismatch
		}
		if c.I < math.MinInt32 || c.I > math.MaxInt32 {
			return ConstValue{}, ErrOverflow
		}
		return ConstValue{Type: to, I: c.I}, nil
	}
	if from == Enum && dst != Enum {
		from = Integer
	}
	if from == dst && from != Invalid {
```

Edit: `internal/wasbas/types/const.go`
Old:
```go
	case Integer, Long:
		return strconv.FormatInt(c.I, 10), nil
```
New:
```go
	case Integer, Long, Enum:
		return strconv.FormatInt(c.I, 10), nil
```

Edit: `internal/wasbas/types/const.go`
Old:
```go
	case Integer, Long, Boolean:
		switch {
		case x.I < y.I:
```
New:
```go
	case Integer, Long, Boolean, Enum:
		switch {
		case x.I < y.I:
```

- [ ] **Step 6: Run the types tests**

```bash
go test ./internal/wasbas/types/ -count=1
```
Expected: `ok  	aurago/internal/wasbas/types`. The existing Widens, Identical and Convert pins are unchanged.

- [ ] **Step 7: Rewrite info.go with the P4a records**

File: `internal/wasbas/sema/info.go`
```go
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
}

// ProcRole says what kind of body a Proc is: a module procedure (and Main), a
// method, a constructor, a property getter or setter, an operator, the field
// initializer procedure of a class (run by every constructor after the base
// call) or a lambda (Part C).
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
}

// IRName is the IR function name of p: "<prefix>.<name>" for a procedure of an
// imported module and "<name>" in the entry module, "#n" appended for overload
// n >= 2; Member.IRName for methods, constructors, operators and accessors;
// "<class>.__init" for the field initializer procedure.
func (p *Proc) IRName() string {
	switch {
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
}
```

- [ ] **Step 8: Create the pending-feature handlers and the target-typing hook**

File: `internal/wasbas/sema/pending.go`
```go
package sema

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/source"
	"aurago/internal/wasbas/types"
)

// The P4a constructs that later parts implement give a clean WB4001 until then
// (Part B contract C5): lambdas, generics and function types (Part C), Try and
// Throw (Part E). Each part deletes its cases here and its rows in
// pending_test.go.
func init() {
	stmtHandlers = append(stmtHandlers, (*checker).pendingStmt)
	exprHandlers = append(exprHandlers, (*checker).pendingExpr)
}

// wantHandlers check target-typed expressions (array literals, lambdas) against
// the type their context expects. ok is false when a handler does not apply;
// the result is recorded like an expression handler's.
var wantHandlers []func(c *checker, e ast.Expr, want types.Type) (types.Type, bool)

// exprWant checks e where the context expects want (a declared variable type,
// an assignment target, a parameter, a function result, an element type).
// Target-typed expressions take their type from want; every other expression
// is checked by expr. The caller still coerces the result to want.
func (c *checker) exprWant(e ast.Expr, want types.Type) types.Type {
	if e == nil {
		return nil
	}
	if !bad(want) {
		for _, h := range wantHandlers {
			if t, ok := h(c, e, want); ok {
				return c.record(e, t)
			}
		}
	}
	return c.expr(e)
}

// unsupported reports WB4001 for feature at span.
func (c *checker) unsupported(span source.Span, feature string) {
	c.report("WB4001", span, "feature", feature)
}

func (c *checker) pendingStmt(s ast.Stmt) bool {
	switch s := s.(type) {
	case *ast.TryStmt:
		c.unsupported(keywordSpan(s.S, len("Try")), "Try")
	case *ast.ThrowStmt:
		c.unsupported(keywordSpan(s.S, len("Throw")), "Throw")
	default:
		return false
	}
	return true
}

func (c *checker) pendingExpr(e ast.Expr) (types.Type, bool) {
	switch e := e.(type) {
	case *ast.LambdaExpr:
		n := len("Function")
		if e.Sub {
			n = len("Sub")
		}
		c.unsupported(keywordSpan(e.S, n), "Lambda")
	case *ast.GenericExpr:
		c.unsupported(e.S, "Generics")
	default:
		return nil, false
	}
	return nil, true
}

// pendingTypeRef reports WB4001 for a function type or a TypeRef with (Of ...)
// arguments and returns true; resolveType then yields nil.
func (c *checker) pendingTypeRef(tr *ast.TypeRef) bool {
	switch {
	case tr.Func != nil:
		c.unsupported(tr.S, "Function types")
	case len(tr.Args) > 0:
		c.unsupported(tr.S, "Generics")
	default:
		return false
	}
	return true
}

// genericDecl reports WB4001 for a generic class or procedure and returns true;
// the declaration is then skipped. Part C replaces it with template
// registration.
func (c *checker) genericDecl(name *ast.Ident, params []*ast.Ident) bool {
	if len(params) == 0 || name == nil {
		return false
	}
	c.unsupported(name.S, "Generics")
	return true
}

// arrayOf makes the array type of elem with rank dimensions. Arrays of arrays
// are WB4001 at span and give nil, as does a nil elem.
func (c *checker) arrayOf(elem types.Type, rank int, span source.Span) types.Type {
	if bad(elem) {
		return nil
	}
	if _, ok := elem.(*types.ArrayType); ok {
		c.unsupported(span, "Arrays of arrays")
		return nil
	}
	return types.NewArray(elem, rank)
}

// keywordSpan is the span of the n-character keyword that starts s.
func keywordSpan(s source.Span, n int) source.Span {
	end := s.Start
	end.Offset += n
	end.Col += n
	return source.Span{Start: s.Start, End: end}
}
```

- [ ] **Step 9: Make resolveType handle T(), (Of …), function types and TypeRefs**

Edit: `internal/wasbas/sema/symbols.go`
Old:
```go
// resolveType resolves a TypeRef to a basic type or a TYPE and records the use.
func (c *checker) resolveType(tr *ast.TypeRef) types.Type {
	if tr == nil || tr.Name == nil {
		return nil
	}
	if t := types.Primitive(tr.Name.Name); t != nil {
		return t
	}
	sym, reported := c.moduleType(tr)
	if sym == nil {
		if !reported {
			c.report("WB2006", tr.Name.S, "name", tr.Name.Name)
		}
		return nil
	}
	c.info.Uses[tr.Name] = sym
	return sym.Type
}
```
New:
```go
// resolveType resolves a TypeRef to a basic type, a TYPE, a class, an
// interface or an enum, or with Rank to an array of it, and records it in
// Info.TypeRefs. Function types and (Of ...) arguments are WB4001 until Part C.
func (c *checker) resolveType(tr *ast.TypeRef) types.Type {
	if tr == nil || c.pendingTypeRef(tr) || tr.Name == nil {
		return nil
	}
	t := c.namedType(tr)
	if t != nil && tr.Rank > 0 {
		t = c.arrayOf(t, tr.Rank, tr.S)
	}
	if t == nil {
		return nil
	}
	c.info.TypeRefs[tr] = t
	return t
}

// namedType resolves the name of a TypeRef: a primitive, or a type declared in
// the current or an imported module (the use is recorded).
func (c *checker) namedType(tr *ast.TypeRef) types.Type {
	if t := types.Primitive(tr.Name.Name); t != nil {
		return t
	}
	sym, reported := c.moduleType(tr)
	if sym == nil {
		if !reported {
			c.report("WB2006", tr.Name.S, "name", tr.Name.Name)
		}
		return nil
	}
	c.info.Uses[tr.Name] = sym
	return sym.Type
}
```

- [ ] **Step 10: Run the tests, vet and format check**

```bash
go test ./internal/wasbas/sema/ -run '(?i)(TestPendingFeatures)' -count=1
```
Expected: `ok  	aurago/internal/wasbas/sema`.

```bash
go test ./internal/wasbas/types/ ./internal/wasbas/sema/ -count=1
```
Expected: both `ok`. Existing programs are unaffected because they never reach the new branches. The pins in TestStatementErrors, TestCallErrors, TestIndex and TestModules are unchanged.

```bash
go vet ./internal/wasbas/types/ ./internal/wasbas/sema/ ./internal/wasbas/lower/
```
Expected: no output. `lower` still compiles against the extended records.

```bash
gofmt -l internal/wasbas/types internal/wasbas/sema
```
Expected: no output.

- [ ] **Step 11: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): P4a type model, sema records and clean WB4001 for pending features" -- internal/wasbas/types/types.go internal/wasbas/types/const.go internal/wasbas/sema/info.go internal/wasbas/sema/pending.go internal/wasbas/sema/pending_test.go internal/wasbas/sema/symbols.go
```
Expected: detect-changes lists the six files (partial/UNKNOWN is normal for WasBas); the commit script prints the new commit hash.

<!-- Coordination check (Part A note): B0 already covers both points. pendingP4a only skips the "missing expectation" check in TestCoverage, so codes that do have expectations (WB1031, WB1032 and WB4001 in internal/wasbas/testdata/sema/p4a_syntax.bas) still pass. The internal/wasbas/testdata/sema/ path is change request 1. B0 is unchanged. -->

### Task B2: Class, interface, enum and member declarations

**Files:**
- Create: `internal/wasbas/sema/classes.go`, `internal/wasbas/sema/members.go`, `internal/wasbas/sema/modifiers.go`, `internal/wasbas/testdata/sema/p4a_classes.bas`
- Modify: `internal/wasbas/sema/sema.go`, `internal/wasbas/sema/symbols.go`, `internal/wasbas/sema/decls.go`, `internal/wasbas/sema/flow.go`, `internal/wasbas/sema/modules.go`, `internal/wasbas/sema/index.go`
- Test: `internal/wasbas/testdata/sema/p4a_classes.bas`, `internal/wasbas/sema/pending_test.go`

After this task:
- Classes, interfaces, enums and TYPE members are declared.
- Inheritance is resolved (WB2201–WB2204).
- Overriding is linked (WB2207, WB2208) and obligations are checked (WB2206).
- Modifiers are validated (WB2214) and enum values computed (WB2215).
- Properties get accessors (WB2216).
- Module procedures can be overloaded (WB2125) and ParamArray is checked (WB2128).
- Class ids are assigned.

Member bodies are checked with `c.owner` set, and unqualified names find owner members through `lookup`. The member *uses* (access, calls, Me) arrive in B3. Until then a member body that names a member gives WB9001, and `p4a_classes.bas` avoids that.

Helpers later tasks and parts use:
- `c.save()`/`c.restore()`, `c.ensureEnum(et)`, `memberList(t, name)`;
- `c.prologue(p)` (B3 adds the constructor case);
- `classList` (Part C appends instance classes);
- the index-based `Procs` loop.

- [ ] **Step 1: Write the expectation program and the generic-declaration rows**

File: `internal/wasbas/testdata/sema/p4a_classes.bas`
```basic
' P4a classes: inheritance, overriding, interfaces, enums and modifiers
Interface IShape
    Function Area() As Double
    ReadOnly Property Title As String
End Interface
Type Pt
    X As Integer
End Type
NotInheritable Class Sealed
End Class
MustInherit Class Shape
    MustOverride Function Area() As Double
    Overridable Sub Render()
    End Sub
    Sub Shift(dx As Integer)
    End Sub
End Class
Class Self
    Inherits Self ' expect: WB2201 @19:14
End Class
Class FromType
    Inherits Pt ' expect: WB2202 @22:14
End Class
Class FromClass
    Implements Sealed ' expect: WB2203 @25:16
End Class
Class Child
    Inherits Sealed ' expect: WB2204 @28:14
End Class
Class Square ' expect: WB2206 @30:7
    Inherits Shape
End Class
Class Disc ' expect: WB2206 @33:7
    Implements IShape
    Function Area() As Double
        Return 3.14
    End Function
End Class
Class Bad
    Inherits Shape
    Overrides Function Area() As Double
        Return 1
    End Function
    Overrides Sub Shift(dx As Integer) ' expect: WB2207 @44:19
    End Sub
    Sub Render() ' expect: WB2208 @46:9
    End Sub
End Class
Type Vec
    X As Double
    Overridable Function Len2() As Double ' expect: WB2214 @51:26
        Return 0
    End Function
End Type
Class Ctor
    Shared Sub New() ' expect: WB2214 @56:16
    End Sub
End Class
Enum Hue
    Red
    Green = "g" ' expect: WB2215 @61:5
    Blue = 2.5 ' expect: WB2215 @62:5
End Enum
Class Props
    Property Size As Integer ' expect: WB2216 @65:14
        Set(value As Integer)
        End Set
    End Property
End Class
```

Edit: `internal/wasbas/sema/pending_test.go`
Old:
```go
		{"Throw\n", "WB4001@1:1", "Throw"},
```
New:
```go
		{"Throw\n", "WB4001@1:1", "Throw"},
		{"Class Box(Of T)\nEnd Class\n", "WB4001@1:7", "Generics"},
		{"Sub Swap(Of T)(a As T)\nEnd Sub\n", "WB4001@1:5", "Generics"},
```

- [ ] **Step 2: Run them and watch them fail**

```bash
go test ./internal/wasbas/sema/ -run '(?i)(TestExpect|TestPendingFeatures)' -count=1
```
Expected: FAIL.
- `TestExpect/p4a_classes` reports `diagnostics differ`, with WB9001 `no checker for *ast.ClassDecl` (and for the Interface and Enum declarations) instead of the 13 expectations.
- `TestPendingFeatures` reports `Class Box(Of T)`: got `WB9001@1:1`.
- It also reports `Sub Swap(Of T)`: got `WB2006@1:22`, because T is an unknown type.

- [ ] **Step 3: Impact of the functions this task edits**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "checkModules" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "newChecker" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "checkProc" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "lookup" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "resultOf" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "collectLabels" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "resolveFields" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "declareProcs" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "signature" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "param" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "executable" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "moduleBody" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "buildIndex" --direction upstream --repo .
```
Expected: a risk level and caller list for each.
- HIGH/CRITICAL: stop and report.
- UNKNOWN: confirm with `git grep -n "<name>(" -- internal/wasbas/sema` (for `lookup` and `param`, grep `c.lookup(` and `c.param(`), then go on.

Every edit is a hook that old programs never trigger. The one behaviour change is that a second Sub or Function with the same name in the same module becomes an overload: WB2125 for identical parameter types instead of WB2002. No existing pin covers duplicate procedure names; `git grep -n "WB2002" -- internal/wasbas` lists only variable, parameter, field and TYPE cases.

- [ ] **Step 4: Create classes.go**

File: `internal/wasbas/sema/classes.go`
```go
package sema

import (
	"math"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/source"
	"aurago/internal/wasbas/types"
)

func init() { stmtHandlers = append(stmtHandlers, (*checker).classStmt) }

// ifaceDecl is a declared interface waiting for its members.
type ifaceDecl struct {
	decl *ast.InterfaceDecl
	it   *types.InterfaceType
	sym  *Symbol
	mod  *Module
}

// enumDecl is a declared enum. items[i] declares et.Members[i]; the values are
// computed on demand (state 0 = not yet, 1 = running, 2 = done).
type enumDecl struct {
	decl  *ast.EnumDecl
	et    *types.EnumType
	mod   *Module
	items []*ast.EnumMember
	state uint8
}

// classStmt handles the class, interface and enum declarations of a module
// body. A ClassDecl stays in Main.Body: its Shared initializers are checked
// there in the class context, and lowering runs them there.
func (c *checker) classStmt(s ast.Stmt) bool {
	switch s := s.(type) {
	case *ast.ClassDecl:
		if ci := c.prog.ClassDecls[s]; ci != nil {
			saved := c.owner
			c.owner = ci.Type
			c.checkInits(ci.Shared)
			c.owner = saved
		}
	case *ast.InterfaceDecl, *ast.EnumDecl:
	default:
		return false
	}
	return true
}

// declareClasses declares the class, interface and enum names of one module
// body in the type namespace, and the enum members. Generic classes are
// skipped (genericDecl).
func (c *checker) declareClasses(body []ast.Stmt) {
	for _, s := range body {
		switch d := s.(type) {
		case *ast.ClassDecl:
			if d.Name == nil || c.genericDecl(d.Name, d.TypeParams) {
				continue
			}
			ct := &types.ClassType{Name: d.Name.Name, Module: c.prefix(), Decl: d.Name.S, MustInherit: d.MustInherit,
				NotInheritable: d.NotInheritable, Impls: map[*types.Member]*types.Member{}}
			sym := c.declareTypeName(d.Name, d.Public, ct)
			if sym == nil {
				continue
			}
			ci := &ClassInfo{Type: ct, Decl: d, Sym: sym, Module: c.cur}
			c.classList = append(c.classList, ci)
			c.prog.ClassInfo[ct] = ci
			c.prog.ClassDecls[d] = ci
		case *ast.InterfaceDecl:
			if d.Name == nil {
				continue
			}
			it := &types.InterfaceType{Name: d.Name.Name, Module: c.prefix(), Decl: d.Name.S}
			sym := c.declareTypeName(d.Name, d.Public, it)
			if sym == nil {
				continue
			}
			it.ID = len(c.prog.Interfaces)
			c.prog.Interfaces = append(c.prog.Interfaces, it)
			c.ifaceList = append(c.ifaceList, &ifaceDecl{decl: d, it: it, sym: sym, mod: c.cur})
		case *ast.EnumDecl:
			if d.Name == nil {
				continue
			}
			et := &types.EnumType{Name: d.Name.Name, Module: c.prefix(), Decl: d.Name.S}
			sym := c.declareTypeName(d.Name, d.Public, et)
			if sym == nil {
				continue
			}
			et.Index = len(c.prog.Enums)
			c.prog.Enums = append(c.prog.Enums, et)
			ed := &enumDecl{decl: d, et: et, mod: c.cur}
			c.enumList = append(c.enumList, ed)
			c.enumOf[et] = ed
			c.enumMembers(ed, sym)
		}
	}
}

// declareTypeName declares a class, interface or enum name like a TYPE name
// (WB2002 on a clash with another type or a primitive) and returns its symbol,
// or nil after the clash.
func (c *checker) declareTypeName(id *ast.Ident, public bool, t types.Type) *Symbol {
	c.declSuffix(id)
	key := fold(id.Name)
	if c.typeSyms[key] != nil || types.Primitive(id.Name) != nil {
		c.report("WB2002", id.S, "name", id.Name)
		return nil
	}
	sym := c.newSymbol(SymType, id.Name, t)
	sym.Public = public
	sym.Decl = id.S
	sym.Scope = c.global.span
	c.typeSyms[key] = sym
	c.info.Defs[id] = sym
	return sym
}

// prefix is the IR prefix of the current module ("" for the entry module).
func (c *checker) prefix() string {
	if c.cur == nil {
		return ""
	}
	return c.cur.Prefix
}

// enumMembers declares the members of an enum (Shared constants of the enum
// type); evalEnum computes their values.
func (c *checker) enumMembers(ed *enumDecl, owner *Symbol) {
	names := map[string]bool{}
	for _, em := range ed.decl.Members {
		if em == nil || em.Name == nil {
			continue
		}
		c.declSuffix(em.Name)
		key := fold(em.Name.Name)
		if names[key] {
			c.report("WB2002", em.Name.S, "name", em.Name.Name)
			continue
		}
		names[key] = true
		m := &types.Member{Kind: types.MemberConst, Name: em.Name.Name, Owner: ed.et, Access: types.AccessPublic,
			Shared: true, Type: ed.et, Const: &types.ConstValue{Type: ed.et}, Decl: em.Name.S}
		ed.et.Members = append(ed.et.Members, m)
		ed.items = append(ed.items, em)
		c.memberSymbol(m, em.Name, owner, ed.decl.S)
	}
}

// enumValues computes the member values of every enum.
func (c *checker) enumValues() {
	for _, ed := range c.enumList {
		c.evalEnum(ed)
	}
}

// ensureEnum computes the values of et's members if that has not happened
// yet (member access before enumValues runs, for example in a top-level Const).
func (c *checker) ensureEnum(et *types.EnumType) {
	if ed := c.enumOf[et]; ed != nil {
		c.evalEnum(ed)
	}
}

// evalEnum computes the member values of one enum in its module's global
// context (Part 0 section 4.6): the first is 0, each later one the previous
// plus 1 unless given. A given value must be an Integer constant, and an
// implicit value past the Integer range is WB2215 too.
func (c *checker) evalEnum(ed *enumDecl) {
	if ed.state != 0 {
		return
	}
	ed.state = 1
	saved := c.save()
	if ed.mod != nil {
		c.enter(ed.mod)
	}
	c.proc = c.prog.Main
	c.owner = nil
	next := int64(0)
	for i, m := range ed.et.Members {
		item := ed.items[i]
		v := next
		switch {
		case item.Value != nil:
			v = c.enumValue(item, next)
		case next > math.MaxInt32:
			c.report("WB2215", item.Name.S, "name", item.Name.Name)
			v = 0
		}
		m.Const.I = v
		next = v + 1
	}
	c.restore(saved)
	ed.state = 2
}

// enumValue checks a given member value: an Integer constant or a member of an
// enum. After an error the member keeps the value it would have had without one.
func (c *checker) enumValue(item *ast.EnumMember, next int64) int64 {
	t := c.expr(item.Value)
	if t == nil {
		return next
	}
	v, ok := c.info.Consts[item.Value]
	if k := t.Kind(); !ok || (k != types.Integer && k != types.Enum) {
		c.report("WB2215", item.Name.S, "name", item.Name.Name)
		return next
	}
	return v.I
}

// checkState is the checker context that on-demand checks (enum values; Part
// C instantiations) save and restore.
type checkState struct {
	cur       *Module
	global    *scope
	scope     *scope
	procScope *scope
	typeSyms  map[string]*Symbol
	proc      *Proc
	owner     types.Type
}

func (c *checker) save() checkState {
	return checkState{cur: c.cur, global: c.global, scope: c.scope, procScope: c.procScope, typeSyms: c.typeSyms, proc: c.proc, owner: c.owner}
}

func (c *checker) restore(s checkState) {
	c.cur, c.global, c.scope, c.procScope = s.cur, s.global, s.scope, s.procScope
	c.typeSyms, c.proc, c.owner = s.typeSyms, s.proc, s.owner
}

// resolveBases resolves Inherits and Implements of every class (WB2201-WB2204)
// and cuts inheritance cycles, one class per cycle (WB2201 there).
func (c *checker) resolveBases() {
	for _, ci := range c.classList {
		c.enter(ci.Module)
		if ci.Decl.Inherits != nil {
			c.resolveBase(ci.Type, ci.Decl.Inherits)
		}
		for _, tr := range ci.Decl.Implements {
			t := c.resolveType(tr)
			if t == nil {
				continue
			}
			it, ok := t.(*types.InterfaceType)
			if !ok {
				c.report("WB2203", typeRefSpan(tr), "name", t.String())
				continue
			}
			if !containsIface(ci.Type.Ifaces, it) {
				ci.Type.Ifaces = append(ci.Type.Ifaces, it)
			}
		}
	}
	for _, ci := range c.classList {
		if c.inCycle(ci.Type) {
			c.report("WB2201", typeRefSpan(ci.Decl.Inherits), "name", ci.Type.Name)
			ci.Type.Base = nil
		}
	}
}

// resolveBase sets the base class of ct: WB2202 when tr is no class, WB2201
// for the class itself, WB2204 for a NotInheritable base (kept as the base so
// that member lookup still works).
func (c *checker) resolveBase(ct *types.ClassType, tr *ast.TypeRef) {
	t := c.resolveType(tr)
	if t == nil {
		return
	}
	base, ok := t.(*types.ClassType)
	switch {
	case !ok:
		c.report("WB2202", typeRefSpan(tr), "name", t.String())
	case base == ct:
		c.report("WB2201", typeRefSpan(tr), "name", ct.Name)
	case base.NotInheritable:
		c.report("WB2204", typeRefSpan(tr), "name", ct.Name, "base", base.Name)
		ct.Base = base
	default:
		ct.Base = base
	}
}

// inCycle reports whether following Base from ct comes back to ct.
func (c *checker) inCycle(ct *types.ClassType) bool {
	k := ct.Base
	for i := 0; k != nil && i <= len(c.classList); i++ {
		if k == ct {
			return true
		}
		k = k.Base
	}
	return false
}

// typeRefSpan is the span of a TypeRef's name.
func typeRefSpan(tr *ast.TypeRef) source.Span {
	if tr.Name != nil {
		return tr.Name.S
	}
	return tr.S
}

// finishClass completes a class after its members are declared, base first:
// the instance layout, override slots (WB2207, WB2208), MustOverride
// obligations and interface implementations (WB2206).
func (c *checker) finishClass(ci *ClassInfo) {
	if ci.done {
		return
	}
	ci.done = true
	ct := ci.Type
	if ct.Base != nil {
		if bi := c.prog.ClassInfo[ct.Base]; bi != nil {
			c.finishClass(bi)
		}
	}
	c.layout(ct)
	for _, m := range ct.Members {
		c.overrides(ct, m)
	}
	if !ct.MustInherit {
		c.mustImplement(ct)
	}
	c.implementInterfaces(ct)
}

// layout lists the instance storage: the base fields first, then the own
// instance fields and auto-properties, each Field.Index its position.
func (c *checker) layout(ct *types.ClassType) {
	var fields []*types.Field
	if ct.Base != nil {
		fields = append(fields, ct.Base.Fields...)
	}
	for _, m := range ct.Members {
		if m.Field != nil {
			m.Field.Index = len(fields)
			fields = append(fields, m.Field)
		}
	}
	ct.Fields = fields
}

// overrides links a method or property to its override slot. Overrides needs
// a virtual base member with the same name, parameters and type (WB2207); a
// member that matches a virtual base member without Overrides hides it
// (WB2208).
func (c *checker) overrides(ct *types.ClassType, m *types.Member) {
	if m.Kind != types.MemberMethod && m.Kind != types.MemberProperty {
		return
	}
	var bm *types.Member
	if ct.Base != nil {
		bm = baseMatch(ct.Base, m)
	}
	switch {
	case m.Overrides && (bm == nil || !bm.Virtual || !types.Identical(bm.Type, m.Type)):
		c.report("WB2207", m.Decl, "name", m.Name)
		m.Slot = m
	case m.Overrides:
		m.Slot = bm.Slot
	case bm != nil && bm.Virtual && !m.Shared:
		c.report("WB2208", m.Decl, "name", m.Name, "base", bm.Owner.String())
		if m.Virtual {
			m.Slot = m
		}
	case m.Virtual:
		m.Slot = m
	}
}

// baseMatch finds the nearest base member of the same kind and name with the
// same parameter types.
func baseMatch(base *types.ClassType, m *types.Member) *types.Member {
	for _, bm := range base.Lookup(m.Name) {
		if bm.Kind == m.Kind && types.SameParams(bm.Sig, m.Sig) {
			return bm
		}
	}
	return nil
}

// mustImplement reports the first inherited MustOverride member that ct does
// not override (WB2206).
func (c *checker) mustImplement(ct *types.ClassType) {
	for k := ct.Base; k != nil; k = k.Base {
		for _, am := range k.Members {
			if am.Abstract && !overridden(ct, am) {
				c.report("WB2206", ct.Decl, "name", ct.Name, "member", am.Name, "owner", k.Name)
				return
			}
		}
	}
}

// overridden reports whether ct or a class between ct and the owner of the
// abstract member am overrides it with a body.
func overridden(ct *types.ClassType, am *types.Member) bool {
	if am.Slot == nil {
		return false
	}
	for k := ct; k != nil && k != am.Owner; k = k.Base {
		for _, m := range k.Members {
			if m.Slot == am.Slot && m != am && !m.Abstract {
				return true
			}
		}
	}
	return false
}

// implementInterfaces maps every member of every interface that ct or a base
// lists to its implementation (P4a-5). A missing member of one of ct's own
// Implements interfaces is WB2206.
func (c *checker) implementInterfaces(ct *types.ClassType) {
	for k := ct; k != nil; k = k.Base {
		for _, it := range k.Ifaces {
			for _, im := range it.Members {
				if impl := implementation(ct, im); impl != nil {
					ct.Impls[im] = impl
				} else if k == ct {
					c.report("WB2206", ct.Decl, "name", ct.Name, "member", im.Name, "owner", it.Name)
				}
			}
		}
	}
}

// implementation finds the Public instance member of ct (bases included) that
// implements the interface member im: the same kind, name, parameter types and
// type, and for a property the same accessors.
func implementation(ct *types.ClassType, im *types.Member) *types.Member {
	for _, m := range ct.Lookup(im.Name) {
		if m.Kind != im.Kind || m.Shared || m.Access != types.AccessPublic {
			continue
		}
		if !types.SameParams(m.Sig, im.Sig) || !types.Identical(m.Type, im.Type) {
			continue
		}
		if m.Kind == types.MemberProperty && (m.HasGet != im.HasGet || m.HasSet != im.HasSet) {
			continue
		}
		return m
	}
	return nil
}

// assignClassIDs numbers the classes in DFS preorder of the inheritance forest
// (roots and children in declaration order) and fills Program.Classes.
func (c *checker) assignClassIDs() {
	children := map[*types.ClassType][]*types.ClassType{}
	var roots []*types.ClassType
	for _, ci := range c.classList {
		if b := ci.Type.Base; b != nil {
			children[b] = append(children[b], ci.Type)
		} else {
			roots = append(roots, ci.Type)
		}
	}
	c.prog.Classes = nil
	var visit func(ct *types.ClassType)
	visit = func(ct *types.ClassType) {
		ct.ID = len(c.prog.Classes)
		c.prog.Classes = append(c.prog.Classes, ct)
		for _, k := range children[ct] {
			visit(k)
		}
		ct.Last = len(c.prog.Classes) - 1
	}
	for _, r := range roots {
		visit(r)
	}
}

func containsIface(list []*types.InterfaceType, it *types.InterfaceType) bool {
	for _, x := range list {
		if x == it {
			return true
		}
	}
	return false
}
```

- [ ] **Step 5: Create members.go**

File: `internal/wasbas/sema/members.go`
```go
package sema

import (
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/source"
	"aurago/internal/wasbas/types"
)

// memberScope is the class, interface or TYPE whose members are declared.
type memberScope struct {
	owner      types.Type
	ownerSym   *Symbol
	span       source.Span // the declaration: the Scope of its member symbols
	names      map[string]types.MemberKind
	list       *[]*types.Member
	ci         *ClassInfo // classes only
	hasDefault bool
}

func newMemberScope(owner types.Type, ownerSym *Symbol, span source.Span, list *[]*types.Member, ci *ClassInfo) *memberScope {
	return &memberScope{owner: owner, ownerSym: ownerSym, span: span, names: map[string]types.MemberKind{}, list: list, ci: ci}
}

// declareMembers declares the members of every interface, TYPE and class, in
// that order, then finishes the classes base first (Part B contract C5).
func (c *checker) declareMembers() {
	for _, id := range c.ifaceList {
		c.enter(id.mod)
		c.declareMemberList(newMemberScope(id.it, id.sym, id.decl.S, &id.it.Members, nil), id.decl.Members)
	}
	for _, td := range c.typeDecls {
		if td.mod != nil {
			c.enter(td.mod)
		}
		ms := newMemberScope(td.st, c.info.Defs[td.decl.Name], td.decl.S, &td.st.Members, nil)
		c.typeFieldMembers(ms, td.st)
		c.declareMemberList(ms, td.decl.Members)
	}
	for _, ci := range c.classList {
		c.enter(ci.Module)
		ms := newMemberScope(ci.Type, ci.Sym, ci.Decl.S, &ci.Type.Members, ci)
		c.declareMemberList(ms, ci.Decl.Members)
		c.implicitCtor(ms)
		c.initProc(ci)
	}
	for _, ci := range c.classList {
		c.finishClass(ci)
	}
}

// declareMemberList declares the members of one declaration with c.owner set,
// so that constants, bounds and defaults can use earlier members.
func (c *checker) declareMemberList(ms *memberScope, list []ast.Stmt) {
	c.owner = ms.owner
	for _, s := range list {
		switch d := s.(type) {
		case *ast.FieldDecl:
			c.fieldMember(ms, d)
		case *ast.PropertyDecl:
			c.propertyMember(ms, d)
		case *ast.ProcDecl:
			c.procMember(ms, d)
		case *ast.ConstStmt:
			c.constMembers(ms, d)
		}
	}
	c.owner = nil
}

// typeFieldMembers wraps the TYPE fields as the first members. Their symbols
// have no Decl: the index lists TYPE fields through StructType.Fields.
func (c *checker) typeFieldMembers(ms *memberScope, st *types.StructType) {
	for _, f := range st.Fields {
		m := &types.Member{Kind: types.MemberField, Name: f.Name, Owner: st, Access: types.AccessPublic, ReadOnly: f.ReadOnly,
			Type: f.Type, Field: f, Decl: f.Decl}
		ms.names[fold(f.Name)] = types.MemberField
		st.Members = append(st.Members, m)
		c.memberSymbol(m, nil, ms.ownerSym, ms.span)
	}
}

// memberAccess resolves the declared access (P4a-23): class fields default to
// Private and every other member to Public; TYPE members are always Public
// (WB2214 for Private and Protected).
func (c *checker) memberAccess(ms *memberScope, mods ast.Mods, id *ast.Ident, field bool) types.Access {
	switch mods.Access {
	case ast.AccessPublic:
		return types.AccessPublic
	case ast.AccessPrivate, ast.AccessProtected:
		if _, isType := ms.owner.(*types.StructType); isType {
			c.report("WB2214", id.S, "modifier", mods.Access.Title(), "what", "a TYPE member")
			return types.AccessPublic
		}
		if mods.Access == ast.AccessPrivate {
			return types.AccessPrivate
		}
		return types.AccessProtected
	}
	if field && isClass(ms.owner) {
		return types.AccessPrivate
	}
	return types.AccessPublic
}

// newMember makes the member declared at id with the (checked) modifiers.
// Interface members are always Abstract and Virtual.
func (c *checker) newMember(ms *memberScope, kind types.MemberKind, id *ast.Ident, mods ast.Mods, abstract, field bool) *types.Member {
	c.declSuffix(id)
	iface := isIface(ms.owner)
	return &types.Member{
		Kind:      kind,
		Name:      id.Name,
		Owner:     ms.owner,
		Access:    c.memberAccess(ms, mods, id, field),
		Shared:    mods.Shared,
		ReadOnly:  mods.ReadOnly,
		Virtual:   mods.Overridable || mods.Overrides || mods.MustOverride || iface,
		Overrides: mods.Overrides,
		Abstract:  abstract || iface,
		Default:   mods.Default,
		Decl:      id.S,
	}
}

// addMember appends m to the owner's members. Only methods may share a name
// (overloads); any other clash is WB2002. Constructors and operators have no
// member name. It reports false when m was not added.
func (c *checker) addMember(ms *memberScope, m *types.Member, id *ast.Ident) bool {
	if m.Kind != types.MemberCtor && m.Kind != types.MemberOperator {
		key := fold(m.Name)
		if k, ok := ms.names[key]; ok && (k != m.Kind || m.Kind != types.MemberMethod) {
			c.report("WB2002", id.S, "name", id.Name)
			return false
		}
		ms.names[key] = m.Kind
	}
	if !c.overload(ms, m, id) {
		return false
	}
	*ms.list = append(*ms.list, m)
	return true
}

// overload numbers the methods, constructors and operators of one owner that
// share an IR name, and reports the same parameter types twice (WB2125).
func (c *checker) overload(ms *memberScope, m *types.Member, id *ast.Ident) bool {
	if m.Kind != types.MemberMethod && m.Kind != types.MemberCtor && m.Kind != types.MemberOperator {
		return true
	}
	n := 0
	for _, o := range *ms.list {
		if o.Kind != m.Kind || !strings.EqualFold(o.LocalName(false), m.LocalName(false)) {
			continue
		}
		if types.SameParams(o.Sig, m.Sig) {
			c.report("WB2125", id.S, "name", id.Name)
			return false
		}
		if o.Overload == 0 {
			o.Overload = 1
		}
		n++
	}
	if n > 0 {
		m.Overload = n + 1
	}
	return true
}

// memberSymbol creates the SymMember symbol of m, declared at id (nil for an
// implicit member or a TYPE field), and links it in Program.Members.
func (c *checker) memberSymbol(m *types.Member, id *ast.Ident, owner *Symbol, scope source.Span) *Symbol {
	sym := c.newSymbol(SymMember, m.Name, m.Type)
	sym.Member = m
	sym.Owner = owner
	sym.Const = m.Const
	sym.Scope = scope
	if owner != nil {
		sym.Public = owner.Public
	}
	if id != nil {
		sym.Decl = id.S
		c.info.Defs[id] = sym
	}
	c.prog.Members[m] = &MemberInfo{Sym: sym}
	return sym
}

// memberProc creates the Proc of a method, constructor, operator or accessor
// declared by d: the implicit Me (unless Shared), then the signature with its
// parameter symbols and result variable.
func (c *checker) memberProc(ms *memberScope, d *ast.ProcDecl, m *types.Member, role ProcRole) *Proc {
	p := &Proc{Decl: d, Name: d.Name.Name, Body: d.Body, Labels: map[string]*ast.LabelStmt{}, Module: c.cur,
		Role: role, Owner: ms.owner, Member: m, Sym: c.prog.Members[m].Sym}
	if !m.Shared {
		c.newMe(p)
	}
	p.Sig = c.signature(p)
	return p
}

// newMe gives an instance member procedure its implicit first parameter Me.
func (c *checker) newMe(p *Proc) {
	me := c.newSymbol(SymParam, "Me", p.Owner)
	me.Storage = StorageParam
	me.ParamIndex = -1
	me.Proc = p
	p.Me = me
}

// finishProcMember completes a method, constructor or operator from its Proc
// and adds it; a member with a body joins Program.Procs.
func (c *checker) finishProcMember(ms *memberScope, m *types.Member, p *Proc, id *ast.Ident) {
	m.Sig, m.Type = p.Sig, p.Sig.Result
	info := c.prog.Members[m]
	info.Sym.Type = p.Sig
	info.Sym.Proc = p
	info.Proc = p
	if c.addMember(ms, m, id) && !m.Abstract {
		c.prog.Procs = append(c.prog.Procs, p)
	}
}

// procMember declares an operator, a constructor (Sub New) or a method.
func (c *checker) procMember(ms *memberScope, d *ast.ProcDecl) {
	if d.Name == nil {
		return
	}
	switch {
	case d.Operator != "":
		c.operatorMember(ms, d)
	case strings.EqualFold(d.Name.Name, "New") && !d.Function:
		c.ctorMember(ms, d)
	default:
		c.methodMember(ms, d)
	}
}

func (c *checker) methodMember(ms *memberScope, d *ast.ProcDecl) {
	mods := d.Mods
	c.checkMods(ms, types.MemberMethod, d.Name, &mods)
	m := c.newMember(ms, types.MemberMethod, d.Name, mods, d.Abstract, false)
	c.memberSymbol(m, d.Name, ms.ownerSym, ms.span)
	c.finishProcMember(ms, m, c.memberProc(ms, d, m, RoleMethod), d.Name)
}

func (c *checker) ctorMember(ms *memberScope, d *ast.ProcDecl) {
	mods := d.Mods
	c.checkMods(ms, types.MemberCtor, d.Name, &mods)
	m := c.newMember(ms, types.MemberCtor, d.Name, mods, false, false)
	c.memberSymbol(m, d.Name, ms.ownerSym, ms.span)
	c.finishProcMember(ms, m, c.memberProc(ms, d, m, RoleCtor), d.Name)
}

// implicitCtor gives a class without Sub New its implicit Public Sub New()
// (Part 0 section 4.2). Its symbol has no Decl; its synthesized Decl names the
// class, where WB2211 is reported for it.
func (c *checker) implicitCtor(ms *memberScope) {
	ct := classOf(ms.owner)
	if ct == nil || len(ct.Ctors()) > 0 {
		return
	}
	d := &ast.ProcDecl{Base: ast.Base{S: ms.span}, Public: true, Name: &ast.Ident{Base: ast.Base{S: ct.Decl}, Name: "New"}}
	m := &types.Member{Kind: types.MemberCtor, Name: "New", Owner: ct, Access: types.AccessPublic, Decl: ct.Decl}
	c.memberSymbol(m, nil, ms.ownerSym, ms.span)
	c.finishProcMember(ms, m, c.memberProc(ms, d, m, RoleCtor), d.Name)
}

// initProc creates the field initializer procedure of a class with instance
// initializers: RoleInit, no body (ClassInfo.Inits are its statements).
func (c *checker) initProc(ci *ClassInfo) {
	if len(ci.Inits) == 0 {
		return
	}
	ct := ci.Type
	d := &ast.ProcDecl{Base: ast.Base{S: ci.Decl.S}, Name: &ast.Ident{Base: ast.Base{S: ct.Decl}, Name: "__init"}}
	p := &Proc{Decl: d, Name: "__init", Labels: map[string]*ast.LabelStmt{}, Module: c.cur, Role: RoleInit, Owner: ct,
		Sig: &types.Signature{Result: types.TVoid}}
	c.newMe(p)
	ci.Init = p
	c.prog.Procs = append(c.prog.Procs, p)
}

func (c *checker) operatorMember(ms *memberScope, d *ast.ProcDecl) {
	mods := d.Mods
	c.checkMods(ms, types.MemberOperator, d.Name, &mods)
	mods.Shared = true
	m := c.newMember(ms, types.MemberOperator, d.Name, mods, false, false)
	m.Name = d.Operator
	c.memberSymbol(m, d.Name, ms.ownerSym, ms.span)
	p := c.memberProc(ms, d, m, RoleOperator)
	c.operatorShape(ms, d, m, p)
	c.finishProcMember(ms, m, p, d.Name)
}

// operatorShape checks the parameter count (WB2213: binary operators take 2,
// Not takes 1, + and - take 1 or 2) and that a parameter has the declaring
// type (WB2212). One parameter makes a unary operator.
func (c *checker) operatorShape(ms *memberScope, d *ast.ProcDecl, m *types.Member, p *Proc) {
	n := len(p.Sig.Params)
	expected, ok := "2", n == 2
	switch strings.ToLower(d.Operator) {
	case "+", "-":
		expected, ok = "1 or 2", n == 1 || n == 2
	case "not":
		expected, ok = "1", n == 1
	}
	if !ok {
		c.report("WB2213", d.Name.S, "op", d.Operator, "expected", expected)
		return
	}
	m.Unary = n == 1
	for _, prm := range p.Sig.Params {
		if types.Identical(prm.Type, ms.owner) {
			return
		}
	}
	c.report("WB2212", d.Name.S, "op", d.Operator, "type", ms.owner.String())
}

// propertyMember declares a property (Part 0 section 4.2): an auto-property is
// stored like a field; a full or abstract property gets getter and setter
// procedures. A full property needs Get (WB2216); ReadOnly forbids Set.
func (c *checker) propertyMember(ms *memberScope, d *ast.PropertyDecl) {
	if d.Name == nil {
		return
	}
	mods := d.Mods
	c.checkMods(ms, types.MemberProperty, d.Name, &mods)
	full := d.Get != nil || d.Set != nil
	m := c.newMember(ms, types.MemberProperty, d.Name, mods, d.Abstract, false)
	m.Auto = !full && !m.Abstract
	m.HasGet = d.Get != nil || !full
	m.HasSet = d.Set != nil || (!full && !m.ReadOnly)
	if d.Type == nil {
		c.report("WB2009", d.Name.S, "name", d.Name.Name)
	} else {
		m.Type = c.resolveType(d.Type)
	}
	if m.ReadOnly && d.Set != nil {
		c.report("WB2214", d.Name.S, "modifier", "ReadOnly", "what", "a property with a Set accessor")
	}
	if full && d.Get == nil {
		c.report("WB2216", d.Name.S, "name", d.Name.Name)
	}
	c.defaultProperty(ms, d, m)
	sym := c.memberSymbol(m, d.Name, ms.ownerSym, ms.span)
	if !c.addMember(ms, m, d.Name) {
		return
	}
	if m.Auto {
		c.autoProperty(ms, d, m, sym)
		return
	}
	c.accessors(ms, d, m)
}

// defaultProperty keeps Default only on the first property with parameters
// (WB2214 otherwise).
func (c *checker) defaultProperty(ms *memberScope, d *ast.PropertyDecl, m *types.Member) {
	if !m.Default {
		return
	}
	switch {
	case len(d.Params) == 0:
		c.report("WB2214", d.Name.S, "modifier", "Default", "what", "a property without parameters")
	case ms.hasDefault:
		c.report("WB2214", d.Name.S, "modifier", "Default", "what", "a second Default property")
	default:
		ms.hasDefault = true
		return
	}
	m.Default = false
}

// autoProperty stores an auto-property like a field. It takes no parameters
// (WB2216) and is WB4001 in a TYPE: P4a-7 keeps "Dim v As T" a plain zero
// value, so nothing could run its initializer.
func (c *checker) autoProperty(ms *memberScope, d *ast.PropertyDecl, m *types.Member, sym *Symbol) {
	m.Sig = &types.Signature{Result: m.Type}
	if _, isType := ms.owner.(*types.StructType); isType {
		c.unsupported(d.Name.S, "TYPE auto-property")
		return
	}
	if len(d.Params) > 0 {
		c.report("WB2216", d.Name.S, "name", d.Name.Name)
	}
	c.store(ms, m, sym, d.Init, nil)
}

// accessors creates the getter (a Function over the index parameters) and the
// setter (index parameters plus the value) of a full or abstract property.
// Their synthesized Decls carry the property's span and name.
func (c *checker) accessors(ms *memberScope, d *ast.PropertyDecl, m *types.Member) {
	info := c.prog.Members[m]
	if m.HasGet {
		gd := &ast.ProcDecl{Base: d.Base, Public: true, Function: true, Name: d.Name, Params: d.Params, Result: d.Type, Abstract: m.Abstract}
		if d.Get != nil {
			gd.Body, gd.EndSpan = d.Get.Body, d.Get.EndSpan
		}
		info.Get = c.memberProc(ms, gd, m, RoleGet)
		m.Sig = &types.Signature{Params: info.Get.Sig.Params, Result: m.Type}
	}
	if m.HasSet {
		params := append(append([]*ast.Param{}, d.Params...), c.valueParam(d))
		sd := &ast.ProcDecl{Base: d.Base, Public: true, Name: d.Name, Params: params, Abstract: m.Abstract}
		if d.Set != nil {
			sd.Body, sd.EndSpan = d.Set.Body, d.Set.EndSpan
		}
		info.Set = c.memberProc(ms, sd, m, RoleSet)
		c.setterParams(d, m, info)
		if m.Sig == nil {
			idx := info.Set.Sig.Params
			if n := len(idx); n > 0 {
				idx = idx[:n-1]
			}
			m.Sig = &types.Signature{Params: idx, Result: m.Type}
		}
	}
	for _, p := range []*Proc{info.Get, info.Set} {
		if p != nil && !m.Abstract {
			c.prog.Procs = append(c.prog.Procs, p)
		}
	}
}

// valueParam is the value parameter of a setter: the Set accessor's own, or an
// implicit "Value" of the property type for an abstract property.
func (c *checker) valueParam(d *ast.PropertyDecl) *ast.Param {
	if d.Set != nil && d.Set.Param != nil {
		return d.Set.Param
	}
	return &ast.Param{Base: d.Base, Name: &ast.Ident{Base: ast.Base{S: d.Name.S}, Name: "Value"}, Type: d.Type}
}

// setterParams finishes the setter's parameters. Index parameters the getter
// declared are not declared twice (their Defs stay with the getter's symbols),
// an implicit Value has no Decl, and a Set parameter whose type differs from
// the property type is WB2101.
func (c *checker) setterParams(d *ast.PropertyDecl, m *types.Member, info *MemberInfo) {
	set := info.Set
	n := len(set.Params)
	if n != len(d.Params)+1 {
		return
	}
	if info.Get != nil && len(info.Get.Params) == len(d.Params) {
		for i, prm := range d.Params {
			set.Params[i].Decl = source.Span{}
			c.info.Defs[prm.Name] = info.Get.Params[i]
		}
	}
	value := set.Params[n-1]
	if d.Set == nil || d.Set.Param == nil {
		value.Decl = source.Span{}
		delete(c.info.Defs, set.Decl.Params[n-1].Name)
		return
	}
	if !bad(value.Type) && !bad(m.Type) && !types.Identical(value.Type, m.Type) {
		c.report("WB2101", d.Set.Param.Name.S, "from", value.Type.String(), "to", m.Type.String())
	}
}

// fieldMember declares a class field: "x As T", "x As New T(args)", "x(3) As
// T" or "x() As T", with an optional initializer.
func (c *checker) fieldMember(ms *memberScope, d *ast.FieldDecl) {
	if d.Name == nil {
		return
	}
	mods := d.Mods
	c.checkMods(ms, types.MemberField, d.Name, &mods)
	m := c.newMember(ms, types.MemberField, d.Name, mods, false, true)
	var dims []types.Dim
	m.Type, dims = c.fieldType(d)
	sym := c.memberSymbol(m, d.Name, ms.ownerSym, ms.span)
	if !c.addMember(ms, m, d.Name) {
		return
	}
	if m.Shared && dims != nil {
		c.unsupported(d.Name.S, "Shared fixed array field")
		return
	}
	c.store(ms, m, sym, d.Init, dims)
}

// fieldType resolves the type of a class field: As T, or the class of "As New
// T(args)"; fixed dimensions give an array type with constant bounds. Without
// As it is WB2009.
func (c *checker) fieldType(d *ast.FieldDecl) (types.Type, []types.Dim) {
	var t types.Type
	if d.Type != nil {
		t = c.resolveType(d.Type)
	} else if ne, ok := d.Init.(*ast.NewExpr); ok && ne.Type != nil {
		t = c.resolveType(ne.Type)
	} else {
		c.report("WB2009", d.Name.S, "name", d.Name.Name)
	}
	if t == nil || len(d.Dims) == 0 {
		return t, nil
	}
	dims := c.fieldDims(d)
	return c.arrayOf(t, len(d.Dims), d.Name.S), dims
}

// store gives a field or auto-property its storage. Shared ones are globals
// (Program.Shared); instance ones get a Field that finishClass places in the
// layout. An array without bounds is dynamic. An initializer goes to
// ClassInfo.Inits or ClassInfo.Shared.
func (c *checker) store(ms *memberScope, m *types.Member, sym *Symbol, init ast.Expr, dims []types.Dim) {
	_, isArray := m.Type.(*types.ArrayType)
	sym.Dynamic = isArray && dims == nil
	if m.Shared {
		sym.Storage = StorageGlobal
		c.prog.Shared = append(c.prog.Shared, sym)
	} else {
		t := m.Type
		if t == nil {
			t = types.TInvalid
		}
		m.Field = &types.Field{Name: m.Name, Type: t, Decl: m.Decl, Dims: dims, ReadOnly: m.ReadOnly}
	}
	if init == nil || ms.ci == nil {
		return
	}
	fi := FieldInit{Member: m, Sym: sym, Init: init}
	if m.Shared {
		ms.ci.Shared = append(ms.ci.Shared, fi)
	} else {
		ms.ci.Inits = append(ms.ci.Inits, fi)
	}
}

// constMembers declares the constants of a Const statement in a class or TYPE:
// always Shared, Public unless declared otherwise.
func (c *checker) constMembers(ms *memberScope, s *ast.ConstStmt) {
	for _, it := range s.Items {
		if it == nil || it.Name == nil {
			continue
		}
		mods := s.Mods
		c.checkMods(ms, types.MemberConst, it.Name, &mods)
		mods.Shared = true
		m := c.newMember(ms, types.MemberConst, it.Name, mods, false, false)
		m.Type, m.Const = c.constValue(it)
		c.memberSymbol(m, it.Name, ms.ownerSym, ms.span)
		c.addMember(ms, m, it.Name)
	}
}

// constValue evaluates a member constant like a Const statement (WB2112 when
// it is not constant); the type is nil after an error.
func (c *checker) constValue(it *ast.ConstItem) (types.Type, *types.ConstValue) {
	var t types.Type
	if it.Type != nil {
		t = c.resolveType(it.Type)
	}
	vt := c.expr(it.Value)
	if vt == nil {
		return nil, nil
	}
	v, ok := c.info.Consts[it.Value]
	switch {
	case !ok:
		c.requireConst(it.Value)
	case it.Type == nil:
		return vt, &v
	case t != nil && c.coerce(it.Value, vt, t, ctxAssign):
		if nv, err := types.Convert(v, t); err == nil {
			return t, &nv
		}
	}
	return nil, nil
}

// typeField checks the modifiers and initializer of a TYPE field (P4a-7):
// only ReadOnly is allowed (Private and Protected are WB2214 too), and an
// initializer is WB4001. It reports whether the field has a type to resolve.
func (c *checker) typeField(fd *ast.FieldDecl) bool {
	mods := fd.Mods
	if mods.Access == ast.AccessPrivate || mods.Access == ast.AccessProtected {
		c.report("WB2214", fd.Name.S, "modifier", mods.Access.Title(), "what", "a TYPE member")
	}
	c.allowMods(fd.Name, &mods, "a TYPE field", modReadOnly)
	if fd.Init != nil {
		c.unsupported(fd.Init.Span(), "TYPE field initializer")
	}
	return fd.Type != nil
}

// checkInits checks field and auto-property initializers against the member
// types; the caller has set c.owner (and c.proc).
func (c *checker) checkInits(list []FieldInit) {
	for _, fi := range list {
		want := fi.Member.Type
		t := c.exprWant(fi.Init, want)
		if t != nil && !bad(want) {
			c.coerce(fi.Init, t, want, ctxAssign)
		}
		fi.Sym.Written = true
	}
}

// prologue runs before a member body is checked: the init procedure checks the
// instance field initializers.
func (c *checker) prologue(p *Proc) {
	switch p.Role {
	case RoleInit:
		if ci := c.prog.ClassInfo[classOf(p.Owner)]; ci != nil {
			c.checkInits(ci.Inits)
		}
	}
}

// overloadOf returns the earlier procedure symbol of the current module that a
// Sub or Function named id overloads (P4a-17), or nil.
func (c *checker) overloadOf(id *ast.Ident) *Symbol {
	sym := c.global.syms[fold(id.Name)]
	if sym == nil || sym.Kind != SymProc || sym.Module != c.cur {
		return nil
	}
	return sym
}

// joinOverload makes p an overload of the earlier procedure first. The same
// parameter types as an earlier overload are WB2125 (p is then dropped);
// otherwise the overloads are numbered in declaration order. The later symbol
// is reachable through Defs and first.Overloads only.
func (c *checker) joinOverload(first *Symbol, p *Proc, id *ast.Ident) bool {
	c.declSuffix(id)
	p.Sym.Decl = id.S
	p.Sym.Scope = c.scope.span
	c.info.Defs[id] = p.Sym
	if first.Overloads == nil {
		first.Overloads = []*Proc{first.Proc}
	}
	for _, o := range first.Overloads {
		if types.SameParams(o.Sig, p.Sig) {
			c.report("WB2125", id.S, "name", id.Name)
			return false
		}
	}
	first.Overloads = append(first.Overloads, p)
	for i, o := range first.Overloads {
		o.Overload = i + 1
	}
	return true
}

// paramArrayLast checks that a ParamArray parameter is the last one and a
// one-dimensional array (WB2128); a wrong one stays a normal parameter.
func (c *checker) paramArrayLast(p *Proc, sig *types.Signature) {
	for i, tp := range sig.Params {
		if !tp.ParamArray {
			continue
		}
		at, ok := tp.Type.(*types.ArrayType)
		if i != len(sig.Params)-1 || !ok || at.Rank != 1 {
			c.report("WB2128", p.Params[i].Decl)
			tp.ParamArray = false
		}
	}
}

// ownerMember finds an unqualified name inside a member body: the first member
// of that name visible in the owner (bases included).
func (c *checker) ownerMember(key string) *Symbol {
	list := memberList(c.owner, key)
	if len(list) == 0 {
		return nil
	}
	if info := c.prog.Members[list[0]]; info != nil {
		return info.Sym
	}
	return nil
}

// memberList looks a member name up in a class, TYPE, interface or enum.
func memberList(t types.Type, name string) []*types.Member {
	switch t := t.(type) {
	case *types.ClassType:
		return t.Lookup(name)
	case *types.StructType:
		return t.Lookup(name)
	case *types.InterfaceType:
		return t.Lookup(name)
	case *types.EnumType:
		if m := t.Member(name); m != nil {
			return []*types.Member{m}
		}
	}
	return nil
}

// skipLabelScan keeps collectLabels out of declarations whose bodies are
// procedures of their own.
func skipLabelScan(n ast.Node) bool {
	switch n.(type) {
	case *ast.ClassDecl, *ast.InterfaceDecl, *ast.EnumDecl, *ast.TypeDecl:
		return true
	}
	return false
}

func isIface(t types.Type) bool {
	_, ok := t.(*types.InterfaceType)
	return ok
}

func isClass(t types.Type) bool {
	_, ok := t.(*types.ClassType)
	return ok
}

func classOf(t types.Type) *types.ClassType {
	ct, _ := t.(*types.ClassType)
	return ct
}

func containsProc(list []*Proc, p *Proc) bool {
	for _, x := range list {
		if x == p {
			return true
		}
	}
	return false
}
```

The modifier checks live in their own file, so `members.go` stays under 800 lines after Part C adds the generic instances:

File: `internal/wasbas/sema/modifiers.go`
```go
package sema

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/types"
)

// Modifier bits for allowMods.
const (
	modShared = 1 << iota
	modOverridable
	modOverrides
	modMustOverride
	modReadOnly
	modDefault
)

// allowedMods returns the modifiers a member kind may carry in its owner
// (Part 0 sections 4.2 to 4.5) and the text WB2214 uses for it.
func allowedMods(owner types.Type, kind types.MemberKind) (int, string) {
	switch owner.(type) {
	case *types.InterfaceType:
		return modReadOnly, "an interface member"
	case *types.StructType:
		switch kind {
		case types.MemberProperty:
			return modShared | modReadOnly | modDefault, "a TYPE member"
		case types.MemberCtor:
			return 0, "a constructor"
		}
		return modShared, "a TYPE member"
	}
	switch kind {
	case types.MemberField:
		return modShared | modReadOnly, "a field"
	case types.MemberConst:
		return modShared, "a constant"
	case types.MemberMethod:
		return modShared | modOverridable | modOverrides | modMustOverride, "a method"
	case types.MemberProperty:
		return modShared | modOverridable | modOverrides | modMustOverride | modReadOnly | modDefault, "a property"
	case types.MemberCtor:
		return 0, "a constructor"
	}
	return modShared, "an operator"
}

// checkMods reports the modifiers that kind may not carry in its owner
// (WB2214) and clears them, so the member is declared without them. Shared
// excludes Overridable, Overrides, MustOverride and Default; MustOverride
// needs a MustInherit class.
func (c *checker) checkMods(ms *memberScope, kind types.MemberKind, id *ast.Ident, mods *ast.Mods) {
	allow, what := allowedMods(ms.owner, kind)
	c.allowMods(id, mods, what, allow)
	if mods.Shared {
		c.allowMods(id, mods, "a Shared member", modShared|modReadOnly)
	}
	if ct, ok := ms.owner.(*types.ClassType); ok && mods.MustOverride && !ct.MustInherit {
		c.report("WB2214", id.S, "modifier", "MustOverride", "what", "a member of a class that is not MustInherit")
	}
}

// allowMods reports WB2214 at id for every modifier of mods outside allow and
// clears it.
func (c *checker) allowMods(id *ast.Ident, mods *ast.Mods, what string, allow int) {
	check := func(set *bool, bit int, word string) {
		if *set && allow&bit == 0 {
			c.report("WB2214", id.S, "modifier", word, "what", what)
			*set = false
		}
	}
	check(&mods.Shared, modShared, "Shared")
	check(&mods.Overridable, modOverridable, "Overridable")
	check(&mods.Overrides, modOverrides, "Overrides")
	check(&mods.MustOverride, modMustOverride, "MustOverride")
	check(&mods.ReadOnly, modReadOnly, "ReadOnly")
	check(&mods.Default, modDefault, "Default")
}
```

- [ ] **Step 6: Checker state, phases and member bodies in sema.go**

Edit: `internal/wasbas/sema/sema.go`
Old:
```go
	ctx         context.Context
	stopped     bool
}
```
New:
```go
	ctx         context.Context
	stopped     bool
	owner       types.Type   // class, interface or TYPE whose member body is checked
	stmtCall    bool         // the call being checked is a statement (its result is discarded)
	compound    bool         // the assignment being checked is compound (a property is read and written)
	classList   []*ClassInfo // classes in declaration order; Part C appends instances
	ifaceList   []*ifaceDecl
	enumList    []*enumDecl
	enumOf      map[*types.EnumType]*enumDecl
}
```

Edit: `internal/wasbas/sema/sema.go`
Old:
```go
	c.globalUses = map[*Proc]map[*Symbol]bool{}
	return c
}
```
New:
```go
	c.globalUses = map[*Proc]map[*Symbol]bool{}
	c.enumOf = map[*types.EnumType]*enumDecl{}
	c.prog.ClassInfo = map[*types.ClassType]*ClassInfo{}
	c.prog.ClassDecls = map[*ast.ClassDecl]*ClassInfo{}
	c.prog.Members = map[*types.Member]*MemberInfo{}
	return c
}
```

Edit: `internal/wasbas/sema/sema.go`
Old:
```go
// checkModules checks the entry file (files[0]) and the modules it imports. Every
// phase runs over all modules in initialization order, each in its own scope, so
// a module sees the finished declarations of its imports; the top-level
// statements of the modules form Main.Body in that order, the entry last.
func (c *checker) checkModules(files []*ast.File) {
	mods := c.buildModules(files)
	entry := mods[len(mods)-1]
	f := entry.File
	c.applyOptions(f.Body)
	main := c.prog.Main
	c.prog.Modules = mods
	for _, m := range mods {
		main.Body = append(main.Body, m.body...)
	}
	c.enter(entry)
	c.collectData(f)
	for _, m := range mods {
		c.enter(m)
		c.declareTypes(m.File.Body)
	}
	for _, m := range mods {
		c.enter(m)
		c.topConsts(m.body)
	}
	c.resolveFields()
	c.orderTypes()
	for _, m := range mods {
		c.enter(m)
		c.declareProcs(m.File.Body)
	}
	if c.cancelled() {
		return
	}
	c.enter(entry)
	c.collectLabels(main, main.Body, f.S)
	for _, p := range c.prog.Procs {
		c.collectLabels(p, p.Body, p.Decl.S)
	}
	for _, m := range mods {
		c.enter(m)
		for _, s := range m.body {
			if c.cancelled() {
				return
			}
			c.stmt(s)
		}
	}
	for _, p := range c.prog.Procs {
		if c.cancelled() {
			return
		}
		c.enter(p.Module)
		c.checkProc(p)
	}
	c.enter(entry)
	if c.cancelled() {
		return
	}
	for _, fn := range finishers {
		fn(c)
	}
	c.prog.Options = c.opts
}
```
New:
```go
// checkModules checks the entry file (files[0]) and the modules it imports. Every
// phase runs over all modules in initialization order, each in its own scope, so
// a module sees the finished declarations of its imports; the top-level
// statements of the modules form Main.Body in that order, the entry last. The
// phases (Part B contract C5): type names (TYPEs, classes, interfaces, enums),
// top-level constants, enum values, TYPE fields, class bases, module procedures,
// members, labels, module bodies, procedure bodies (procedures appended while
// checking are checked too), class ids, finishers.
func (c *checker) checkModules(files []*ast.File) {
	mods := c.buildModules(files)
	entry := mods[len(mods)-1]
	f := entry.File
	c.applyOptions(f.Body)
	main := c.prog.Main
	c.prog.Modules = mods
	for _, m := range mods {
		main.Body = append(main.Body, m.body...)
	}
	c.enter(entry)
	c.collectData(f)
	for _, m := range mods {
		c.enter(m)
		c.declareTypes(m.File.Body)
		c.declareClasses(m.File.Body)
	}
	for _, m := range mods {
		c.enter(m)
		c.topConsts(m.body)
	}
	c.enumValues()
	c.resolveFields()
	c.orderTypes()
	c.resolveBases()
	for _, m := range mods {
		c.enter(m)
		c.declareProcs(m.File.Body)
	}
	c.declareMembers()
	if c.cancelled() {
		return
	}
	c.enter(entry)
	c.collectLabels(main, main.Body, f.S)
	for _, p := range c.prog.Procs {
		c.collectLabels(p, p.Body, p.Decl.S)
	}
	for _, m := range mods {
		c.enter(m)
		for _, s := range m.body {
			if c.cancelled() {
				return
			}
			c.stmt(s)
		}
	}
	for i := 0; i < len(c.prog.Procs); i++ {
		if c.cancelled() {
			return
		}
		p := c.prog.Procs[i]
		c.enter(p.Module)
		c.checkProc(p)
	}
	c.enter(entry)
	if c.cancelled() {
		return
	}
	c.assignClassIDs()
	for _, fn := range finishers {
		fn(c)
	}
	c.prog.Options = c.opts
}
```

Edit: `internal/wasbas/sema/sema.go`
Old:
```go
// checkProc checks one procedure body in a fresh procedure scope that holds the
// parameters (duplicates were reported when the signature was declared).
func (c *checker) checkProc(p *Proc) {
	c.proc = p
	c.procScope = newScope(c.global, p.Decl.S)
	c.scope = c.procScope
	for _, ps := range p.Params {
		key := fold(ps.Name)
		if c.scope.syms[key] == nil {
			c.scope.syms[key] = ps
		}
	}
	c.stmts(p.Body)
	c.scope = c.global
	c.procScope = nil
	c.proc = c.prog.Main
}
```
New:
```go
// checkProc checks one procedure body in a fresh procedure scope that holds the
// parameters (duplicates were reported when the signature was declared). A
// member body runs with its owner in c.owner, after the prologue.
func (c *checker) checkProc(p *Proc) {
	c.proc = p
	c.owner = p.Owner
	c.procScope = newScope(c.global, p.Decl.S)
	c.scope = c.procScope
	for _, ps := range p.Params {
		key := fold(ps.Name)
		if c.scope.syms[key] == nil {
			c.scope.syms[key] = ps
		}
	}
	c.prologue(p)
	c.stmts(p.Body)
	c.scope = c.global
	c.procScope = nil
	c.proc = c.prog.Main
	c.owner = nil
}
```

- [ ] **Step 7: Owner members in lookup, member results in resultOf**

Edit: `internal/wasbas/sema/symbols.go`
Old:
```go
// lookup finds name in the scopes, then among the Public declarations of the
// directly imported modules (c.ambiguous lists the modules when several export
// it), then among the builtins (special forms such as Print are keywords and
// never resolve here).
func (c *checker) lookup(name string) *Symbol {
	key := fold(name)
	for s := c.scope; s != nil; s = s.parent {
		if sym := s.syms[key]; sym != nil {
			return sym
		}
	}
	if sym, from := c.importedSym(key); sym != nil {
```
New:
```go
// lookup finds name in the scopes (inside a member body the owner's members
// come before the module globals), then among the Public declarations of the
// directly imported modules (c.ambiguous lists the modules when several export
// it), then among the builtins (special forms such as Print are keywords and
// never resolve here).
func (c *checker) lookup(name string) *Symbol {
	key := fold(name)
	for s := c.scope; s != nil; s = s.parent {
		if s == c.global && c.owner != nil {
			if sym := c.ownerMember(key); sym != nil {
				return sym
			}
		}
		if sym := s.syms[key]; sym != nil {
			return sym
		}
	}
	if sym, from := c.importedSym(key); sym != nil {
```

Edit: `internal/wasbas/sema/symbols.go`
Old:
```go
// resultOf maps the current function's own symbol to its result variable
// (P0-18: inside Function F a bare F is the result variable).
func (c *checker) resultOf(sym *Symbol) *Symbol {
	if sym != nil && sym.Kind == SymProc && sym.Proc == c.proc && c.proc.Result != nil {
		return c.proc.Result
	}
	return sym
}
```
New:
```go
// resultOf maps the current function's own symbol to its result variable
// (P0-18: inside Function F a bare F is the result variable). This also holds
// for an overloaded module function and for a member function or getter.
func (c *checker) resultOf(sym *Symbol) *Symbol {
	if sym == nil || c.proc.Result == nil {
		return sym
	}
	switch sym.Kind {
	case SymProc:
		if sym.Proc == c.proc || containsProc(sym.Overloads, c.proc) {
			return c.proc.Result
		}
	case SymMember:
		pm := c.proc.Member
		if pm != nil && (c.proc.Role == RoleMethod || c.proc.Role == RoleGet) &&
			sym.Member.Kind == pm.Kind && strings.EqualFold(sym.Member.Name, pm.Name) {
			return c.proc.Result
		}
	}
	return sym
}
```

- [ ] **Step 8: Declaration hooks in decls.go**

Edit: `internal/wasbas/sema/decls.go`
Old:
```go
		ast.Inspect(s, func(n ast.Node) bool {
			l, ok := n.(*ast.LabelStmt)
			if !ok {
				return true
			}
```
New:
```go
		ast.Inspect(s, func(n ast.Node) bool {
			if skipLabelScan(n) {
				return false
			}
			l, ok := n.(*ast.LabelStmt)
			if !ok {
				return true
			}
```

Edit: `internal/wasbas/sema/decls.go`
Old:
```go
			if fd == nil || fd.Name == nil || fd.Type == nil {
```
New:
```go
			if fd == nil || fd.Name == nil || !c.typeField(fd) {
```

Edit: `internal/wasbas/sema/decls.go`
Old:
```go
			f := &types.Field{Name: fd.Name.Name, Type: t, Index: len(td.st.Fields), Decl: fd.Name.S}
```
New:
```go
			f := &types.Field{Name: fd.Name.Name, Type: t, Index: len(td.st.Fields), Decl: fd.Name.S, ReadOnly: fd.Mods.ReadOnly}
```

Edit: `internal/wasbas/sema/decls.go`
Old:
```go
// declareProcs declares every Sub and Function with its signature, parameter
// symbols and result variable, so that calls may precede the declaration.
func (c *checker) declareProcs(body []ast.Stmt) {
	for _, s := range body {
		d, ok := s.(*ast.ProcDecl)
		if !ok || d.Name == nil {
			continue
		}
		p := &Proc{Decl: d, Name: d.Name.Name, Body: d.Body, Labels: map[string]*ast.LabelStmt{}, Module: c.cur}
		sym := c.newSymbol(SymProc, p.Name, nil)
		sym.Public = d.Public
		sym.Proc = p
		p.Sym = sym
		c.declare(d.Name, sym)
		p.Sig = c.signature(p)
		sym.Type = p.Sig
		c.prog.Procs = append(c.prog.Procs, p)
	}
}
```
New:
```go
// declareProcs declares every Sub and Function with its signature, parameter
// symbols and result variable, so that calls may precede the declaration. A
// later procedure with the name of an earlier one overloads it (P4a-17);
// generic procedures are skipped (genericDecl).
func (c *checker) declareProcs(body []ast.Stmt) {
	for _, s := range body {
		d, ok := s.(*ast.ProcDecl)
		if !ok || d.Name == nil || c.genericDecl(d.Name, d.TypeParams) {
			continue
		}
		p := &Proc{Decl: d, Name: d.Name.Name, Body: d.Body, Labels: map[string]*ast.LabelStmt{}, Module: c.cur}
		sym := c.newSymbol(SymProc, p.Name, nil)
		sym.Public = d.Public
		sym.Proc = p
		p.Sym = sym
		first := c.overloadOf(d.Name)
		if first == nil {
			c.declare(d.Name, sym)
		}
		p.Sig = c.signature(p)
		sym.Type = p.Sig
		if first != nil && !c.joinOverload(first, p, d.Name) {
			continue
		}
		c.prog.Procs = append(c.prog.Procs, p)
	}
}
```

Edit: `internal/wasbas/sema/decls.go`
Old:
```go
		ps.Dynamic = prm.Array
```
New:
```go
		ps.Dynamic = tp.Array
```

Edit: `internal/wasbas/sema/decls.go`
Old:
```go
		sig.Params = append(sig.Params, tp)
		p.Params = append(p.Params, ps)
	}
	if d.Function {
```
New:
```go
		sig.Params = append(sig.Params, tp)
		p.Params = append(p.Params, ps)
	}
	c.paramArrayLast(p, sig)
	if d.Function {
```

Edit: `internal/wasbas/sema/decls.go`
Old:
```go
// param builds one parameter: WB2009 without a type, WB2012 for a required
// parameter after an Optional one. ModeDefault is ByVal in P1; array parameters
// are always passed by reference and have ByRef false.
func (c *checker) param(prm *ast.Param, seenOptional *bool) *types.Param {
	tp := &types.Param{Name: prm.Name.Name, Type: types.TInvalid, Optional: prm.Optional, Array: prm.Array}
	tp.ByRef = prm.Mode == ast.ModeByRef && !prm.Array
	if prm.Type == nil {
		c.report("WB2009", prm.Name.S, "name", prm.Name.Name)
	} else if t := c.resolveType(prm.Type); t != nil {
		tp.Type = t
		if prm.Array {
			tp.Type = types.NewArray(t, prm.Rank)
		}
	}
	switch {
	case prm.Optional:
		*seenOptional = true
		tp.Default = c.paramDefault(prm, tp.Type)
	case *seenOptional:
		c.report("WB2012", prm.Name.S, "name", prm.Name.Name)
	}
	return tp
}
```
New:
```go
// param builds one parameter: WB2009 without a type, WB2012 for a required
// parameter after an Optional one (a ParamArray may follow Optional ones).
// ModeDefault is ByVal in P1; array parameters ("xs()" or "As T()") are always
// passed by reference and have ByRef false. Arrays of arrays are WB4001.
func (c *checker) param(prm *ast.Param, seenOptional *bool) *types.Param {
	tp := &types.Param{Name: prm.Name.Name, Type: types.TInvalid, Optional: prm.Optional, ParamArray: prm.ParamArray}
	if prm.Type == nil {
		c.report("WB2009", prm.Name.S, "name", prm.Name.Name)
	} else if t := c.resolveType(prm.Type); t != nil {
		tp.Type = t
		if prm.Array {
			tp.Type = types.TInvalid
			if at := c.arrayOf(t, prm.Rank, prm.Type.S); at != nil {
				tp.Type = at
			}
		}
	}
	_, isArray := tp.Type.(*types.ArrayType)
	tp.Array = prm.Array || isArray
	tp.ByRef = prm.Mode == ast.ModeByRef && !tp.Array
	switch {
	case prm.Optional:
		*seenOptional = true
		tp.Default = c.paramDefault(prm, tp.Type)
	case *seenOptional && !prm.ParamArray:
		c.report("WB2012", prm.Name.S, "name", prm.Name.Name)
	}
	return tp
}
```

- [ ] **Step 9: flow, module bodies and the index**

Edit: `internal/wasbas/sema/flow.go`
Old:
```go
// executable reports statements that run code; procedure, TYPE, Const and
// Static declarations, Option and DATA do not.
func executable(s ast.Stmt) bool {
	switch s := s.(type) {
	case *ast.ProcDecl, *ast.TypeDecl, *ast.ConstStmt, *ast.OptionStmt, *ast.DataStmt, *ast.BadStmt:
```
New:
```go
// executable reports statements that run code; procedure, TYPE, class,
// interface, enum, Const and Static declarations, Option and DATA do not.
func executable(s ast.Stmt) bool {
	switch s := s.(type) {
	case *ast.ProcDecl, *ast.TypeDecl, *ast.ClassDecl, *ast.InterfaceDecl, *ast.EnumDecl, *ast.ConstStmt,
		*ast.OptionStmt, *ast.DataStmt, *ast.BadStmt:
```

Edit: `internal/wasbas/sema/modules.go`
Old:
```go
// moduleBody collects the top-level statements of m that run at start-up. The
// entry module keeps everything except procedures, TYPEs and imports; any other
// module may only declare (WB4003).
func (c *checker) moduleBody(m *Module) []ast.Stmt {
	var body []ast.Stmt
	for _, s := range m.File.Body {
		switch s.(type) {
		case *ast.ProcDecl, *ast.TypeDecl, *ast.ImportStmt:
			continue
		}
		if !m.Entry {
			switch s.(type) {
			case *ast.DimStmt, *ast.ConstStmt, *ast.BadStmt:
```
New:
```go
// moduleBody collects the top-level statements of m that run at start-up. The
// entry module keeps everything except procedures, TYPEs, interfaces, enums and
// imports; any other module may only declare (WB4003). Class declarations stay:
// their Shared initializers run there.
func (c *checker) moduleBody(m *Module) []ast.Stmt {
	var body []ast.Stmt
	for _, s := range m.File.Body {
		switch s.(type) {
		case *ast.ProcDecl, *ast.TypeDecl, *ast.InterfaceDecl, *ast.EnumDecl, *ast.ImportStmt:
			continue
		}
		if !m.Entry {
			switch s.(type) {
			case *ast.DimStmt, *ast.ConstStmt, *ast.ClassDecl, *ast.BadStmt:
```

Edit: `internal/wasbas/sema/index.go`
Old:
```go
		case SymType:
			for _, f := range sym.Type.(*types.StructType).Fields {
				fieldOf[f] = ix.add(f.Name, "field", f.Type.String(), f.Decl, sym.Scope, id)
			}
```
New:
```go
		case SymType:
			if st, ok := sym.Type.(*types.StructType); ok {
				for _, f := range st.Fields {
					fieldOf[f] = ix.add(f.Name, "field", f.Type.String(), f.Decl, sym.Scope, id)
				}
			}
```

- [ ] **Step 10: Run the tests, vet and format check**

```bash
go test ./internal/wasbas/sema/ -run '(?i)(TestExpect|TestPendingFeatures)' -count=1
```
Expected: `ok  	aurago/internal/wasbas/sema`. `TestExpect/p4a_classes` gives exactly the 13 expectations, and the two generic rows give WB4001.

```bash
go test ./internal/wasbas/sema/ -count=1
```
Expected: `ok  	aurago/internal/wasbas/sema`. TestIndex, TestModules, TestDeclarationErrors, TestStatementErrors, TestCallErrors and TestCoverage are unchanged.

```bash
go vet ./internal/wasbas/sema/
```
Expected: no output.

```bash
gofmt -l internal/wasbas/sema
```
Expected: no output.

- [ ] **Step 11: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): sema declares classes, interfaces, enums and TYPE members" -- internal/wasbas/sema/classes.go internal/wasbas/sema/members.go internal/wasbas/sema/modifiers.go internal/wasbas/sema/sema.go internal/wasbas/sema/symbols.go internal/wasbas/sema/decls.go internal/wasbas/sema/flow.go internal/wasbas/sema/modules.go internal/wasbas/sema/index.go internal/wasbas/sema/pending_test.go internal/wasbas/testdata/sema/p4a_classes.bas
```
Expected: detect-changes lists the touched sema files (partial/UNKNOWN is normal for WasBas); the commit script prints the new commit hash.

### Task B3: Member access, constructors, MyBase, the binder and user operators

B3 adds the object model to expressions and statements:
- `X.Name` on classes, TYPEs, interfaces and enums, plus bare member names inside members;
- `Me` and `MyBase`, `New`, TYPE constructor calls `T(args)`, and the base constructor rule;
- properties, including the Default property behind `o(i)`;
- access rules, reference conversions and `Nothing`;
- user-defined operators;
- the shared overload binder with named arguments and ParamArray. B4 wires module procedures to the binder.

New logic goes in three new files. `calls.go`, `stmts.go`, `expr.go`, `convert.go` and `members.go` only get small hooks.

**Files:**
- Create: `internal/wasbas/sema/args.go`, `internal/wasbas/sema/access.go`, `internal/wasbas/sema/objects.go`
- Modify: `internal/wasbas/sema/calls.go`, `internal/wasbas/sema/stmts.go`, `internal/wasbas/sema/expr.go`, `internal/wasbas/sema/convert.go`, `internal/wasbas/sema/members.go`
- Test: `internal/wasbas/sema/objects_test.go`, `internal/wasbas/testdata/sema/p4a_members.bas`

- [ ] **Step 1: Impact analysis of every function B3 edits**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "callHandler" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "callStmt" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "exprs" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "callExpr" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "bindArg" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "lvalueRoot" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "target" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "assign" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "unary" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "binary" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "coerce" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "prologue" --direction upstream --repo .
```

Expected: every caller is inside `internal/wasbas/sema`.
- On HIGH or CRITICAL risk, stop and report.
- On UNKNOWN (likely for `prologue`, which B2 added), confirm with `git grep -n "prologue(" -- internal/wasbas/sema`, scoped the same way for any other symbol, and go on.

- [ ] **Step 2: Write the failing tests**

File: `internal/wasbas/testdata/sema/p4a_members.bas`
```basic
' P4a members: member access, Me and MyBase, constructors and operators
MustInherit Class Base
    Private secret As Integer
    Protected Shared count As Integer
    Sub New(n As Integer)
        secret = n
    End Sub
    Function Peek() As Integer
        Return secret
    End Function
End Class
Class Derived ' expect: WB2211 @12:7
    Inherits Base
End Class
Class Kid
    Inherits Base
    Sub New()
        MyBase.New(1)
        count += 1
    End Sub
    Sub Bump()
        MyBase.New(2) ' expect: WB2210 @22:9
    End Sub
End Class
Class Plain
    Function Twice() As Integer
        Return MyBase.Peek() ' expect: WB2209 @27:16
    End Function
    Shared Function Make() As Integer
        Return Me.Twice() ' expect: WB2209 @30:16
    End Function
End Class
Type Money
    Cents As Long
    Operator +(a As Money, b As Money) As Money
        Return a
    End Operator
    Operator -(a As Money, b As Money, c As Money) As Money ' expect: WB2213 @38:14
        Return a
    End Operator
    Operator *(a As Integer, b As Integer) As Money ' expect: WB2212 @41:14
        Dim m As Money
        Return m
    End Operator
End Type
Dim k As Kid = New Kid()
Print k.secret ' expect: WB2123 @47:9
Print k.Missing ' expect: WB2122 @48:9
Dim b As Base = New Base(1) ' expect: WB2205 @49:21
Dim p As Plain = New Plain()
Print p.Twice()
```

File: `internal/wasbas/sema/objects_test.go`
```go
package sema

import (
	"testing"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/diag"
)

const objectSrc = `Class Animal
    Protected legs As Integer
    Sub New(n As Integer)
        legs = n
    End Sub
    Overridable Function Speak() As String
        Return "..."
    End Function
    Default Property Item(i As Integer) As Integer
        Get
            Return legs + i
        End Get
        Set(value As Integer)
            legs = value
        End Set
    End Property
End Class
Class Dog
    Inherits Animal
    Sub New()
        MyBase.New(4)
    End Sub
    Overrides Function Speak() As String
        Return "Woof" & MyBase.Speak()
    End Function
End Class
Dim a As Animal = New Dog()
Print a.Speak()
a(1) = 3
Print a(2)
Dim d As Dog = Nothing
`

// findNode returns the node of type T that starts at line:col.
func findNode[T ast.Node](t *testing.T, f *ast.File, line, col int) T {
	t.Helper()
	var found T
	ok := false
	ast.Inspect(f, func(n ast.Node) bool {
		if x, is := n.(T); is && !ok {
			if s := n.Span().Start; s.Line == line && s.Col == col {
				found, ok = x, true
			}
		}
		return !ok
	})
	if !ok {
		t.Fatalf("no %T at %d:%d", found, line, col)
	}
	return found
}

func TestObjectInfo(t *testing.T) {
	k := checkText(t, objectSrc)
	if got := codes(k.all, diag.Error); got != "" {
		t.Fatalf("errors: %s\n%s", got, messages(k.all))
	}
	info := k.res.Info
	if r := info.Members[findNode[*ast.Ident](t, k.file, 4, 9)]; r == nil || !r.Me || r.Member.Name != "legs" {
		t.Errorf("legs = %+v", r)
	}
	if call := info.Calls[findNode[*ast.CallExpr](t, k.file, 21, 9)]; call == nil || call.Kind != CallCtor || !call.Base || !call.ImplicitMe {
		t.Errorf("MyBase.New(4) = %+v", call)
	}
	if call := info.Calls[findNode[*ast.CallExpr](t, k.file, 24, 25)]; call == nil || call.Kind != CallMethod || !call.Base || call.Virtual || !call.ImplicitMe || call.Recv != nil {
		t.Errorf("MyBase.Speak() = %+v", call)
	}
	newDog := findNode[*ast.NewExpr](t, k.file, 27, 19)
	if call := info.Calls[newDog]; call == nil || call.Kind != CallCtor || call.Result.String() != "Dog" {
		t.Errorf("New Dog() = %+v", call)
	}
	if to := info.Convert[newDog]; to == nil || to.String() != "Animal" {
		t.Errorf("Convert[New Dog()] = %v", to)
	}
	if call := info.Calls[findNode[*ast.CallExpr](t, k.file, 28, 7)]; call == nil || call.Kind != CallMethod || !call.Virtual || call.Recv == nil {
		t.Errorf("a.Speak() = %+v", call)
	}
	if p := info.Props[findNode[*ast.CallExpr](t, k.file, 29, 1)]; p == nil || p.Set == nil || p.Get != nil {
		t.Errorf("a(1) = 3: %+v", p)
	}
	if p := info.Props[findNode[*ast.CallExpr](t, k.file, 30, 7)]; p == nil || p.Get == nil || p.Set != nil {
		t.Errorf("a(2): %+v", p)
	}
	if to := info.Convert[findNode[*ast.NothingLit](t, k.file, 31, 16)]; to == nil || to.String() != "Dog" {
		t.Errorf("Convert[Nothing] = %v", to)
	}
}
```

- [ ] **Step 3: Run the tests and watch them fail**

```bash
go test ./internal/wasbas/sema/ -run '(?i)(TestExpect|TestObjectInfo)' -count=1
```
Expected: FAIL.
- TestExpect fails on `p4a_members.bas`: it reports unexpected WB9001 (`no checker for *ast.NewExpr`, `*ast.ExprStmt`, `*ast.MeExpr`), and WB2122, WB2123, WB2205, WB2209, WB2210 and WB2211 are missing.
- TestObjectInfo stops at `errors: WB9001@...`.

- [ ] **Step 4: Create the binder**

File: `internal/wasbas/sema/args.go`
```go
package sema

import (
	"strconv"
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/types"
)

// candidate is one procedure a call may bind to: a module procedure or a
// member (method, constructor, accessor or operator). proc is nil for members
// without a body of their own (MustOverride and interface members).
type candidate struct {
	proc   *Proc
	member *types.Member
	sig    *types.Signature
}

// argVal is one given argument. x is the value (a NamedArg is split into name
// and x; x is nil for an omitted positional argument) and t its natural type.
// A target-typed argument (array literal, lambda) is typed against the
// parameter it binds to, so its t stays nil.
type argVal struct {
	x      ast.Expr
	name   *ast.Ident
	t      types.Type
	target bool
}

// argMap assigns the arguments to one candidate: slot[i] is the index of the
// argument for parameter i (-1 when absent); extra lists, in order, the
// arguments that go to the ParamArray.
type argMap struct {
	slot  []int
	extra []int
}

// argVals evaluates the arguments of a call once for all candidates. A
// positional argument after a named one was WB1032 in the parser, so the call
// fails without a diagnostic of its own.
func (c *checker) argVals(args []ast.Expr) ([]argVal, bool) {
	vals := make([]argVal, len(args))
	ok, named := true, false
	for i, x := range args {
		if na, isNamed := x.(*ast.NamedArg); isNamed {
			named = true
			vals[i] = argVal{x: na.Value, name: na.Name}
		} else {
			if named {
				ok = false
			}
			vals[i] = argVal{x: x}
		}
		switch v := &vals[i]; {
		case v.x == nil:
		case targetTyped(v.x):
			v.target = true
		default:
			if v.t = c.expr(v.x); v.t == nil {
				ok = false
			}
		}
	}
	return vals, ok
}

func targetTyped(x ast.Expr) bool {
	switch x.(type) {
	case *ast.ArrayLit, *ast.LambdaExpr:
		return true
	}
	return false
}

// fitsTarget reports whether a target-typed argument can bind to type to: an
// array literal needs a one-dimensional array; a lambda is left to its own
// check (WB4001 in P4a).
func fitsTarget(x ast.Expr, to types.Type) bool {
	if _, isLit := x.(*ast.ArrayLit); isLit {
		at, ok := to.(*types.ArrayType)
		return ok && at.Rank == 1
	}
	return true
}

// mapArgs maps vals to the parameters of cd (Part 0 section 4.6): positional
// arguments first, then named ones; positional arguments past the fixed
// parameters go to a ParamArray. With report it gives WB2126 and WB2127 at the
// parameter name and WB2010 at name for a missing or surplus argument.
func (c *checker) mapArgs(name *ast.Ident, cd candidate, vals []argVal, report bool) (argMap, bool) {
	params := cd.sig.Params
	n := len(params)
	fixed := n
	if n > 0 && params[n-1].ParamArray {
		fixed = n - 1
	}
	m := argMap{slot: make([]int, n)}
	for i := range m.slot {
		m.slot[i] = -1
	}
	arity, ok := true, true
	for k, v := range vals {
		switch {
		case v.name != nil:
		case k < fixed:
			if v.x != nil {
				m.slot[k] = k
			}
		case fixed < n && v.x != nil:
			m.extra = append(m.extra, k)
		default:
			arity = false
		}
	}
	for k, v := range vals {
		if v.name == nil {
			continue
		}
		i := paramIndex(params[:fixed], v.name.Name)
		switch {
		case i < 0:
			ok = false
			if report {
				c.report("WB2126", v.name.S, "proc", name.Name, "name", v.name.Name)
			}
		case m.slot[i] >= 0:
			ok = false
			if report {
				c.report("WB2127", v.name.S, "name", v.name.Name)
			}
		default:
			m.slot[i] = k
		}
	}
	for i := 0; i < fixed; i++ {
		if m.slot[i] < 0 && !params[i].Optional {
			arity = false
		}
	}
	if !arity && report {
		c.report("WB2010", name.S, "name", name.Name, "expected", sigArity(params), "got", strconv.Itoa(countVals(vals)))
	}
	return m, ok && arity
}

func paramIndex(params []*types.Param, name string) int {
	for i, p := range params {
		if strings.EqualFold(p.Name, name) {
			return i
		}
	}
	return -1
}

// sigArity is the WB2010 "expected" text: "N or more" with a ParamArray.
func sigArity(params []*types.Param) string {
	required, n := 0, len(params)
	for _, p := range params {
		if !p.Optional && !p.ParamArray {
			required++
		}
	}
	if n > 0 && params[n-1].ParamArray {
		return strconv.Itoa(required) + " or more"
	}
	return arityText(required, n)
}

func countVals(vals []argVal) int {
	n := 0
	for _, v := range vals {
		if v.x != nil {
			n++
		}
	}
	return n
}

func valTypes(vals []argVal) string {
	parts := make([]string, len(vals))
	for i, v := range vals {
		if v.t != nil {
			parts[i] = v.t.String()
		}
	}
	return strings.Join(parts, ", ")
}

// fit compares the mapped arguments with the parameters: exact when every
// argument has its parameter's type, fits when each widens to it. Target-typed
// arguments must suit their parameter and are never exact; neither is packing
// into a ParamArray.
func fit(sig *types.Signature, m argMap, vals []argVal) (exact, fits bool) {
	exact, fits = true, true
	check := func(v argVal, to types.Type) {
		switch {
		case bad(to):
			exact, fits = false, false
		case v.target:
			exact = false
			if !fitsTarget(v.x, to) {
				fits = false
			}
		case !types.Widens(v.t, to):
			exact, fits = false, false
		case !types.Identical(v.t, to):
			exact = false
		}
	}
	for i, k := range m.slot {
		if k >= 0 {
			check(vals[k], sig.Params[i].Type)
		}
	}
	n := len(sig.Params)
	if n == 0 || !sig.Params[n-1].ParamArray {
		return exact, fits
	}
	at, ok := sig.Params[n-1].Type.(*types.ArrayType)
	if !ok {
		return false, false
	}
	if len(m.extra) == 1 && passThrough(vals[m.extra[0]], at) {
		return exact, fits
	}
	exact = false
	for _, k := range m.extra {
		check(vals[k], at.Elem)
	}
	return exact, fits
}

func passThrough(v argVal, at *types.ArrayType) bool {
	return !v.target && types.Identical(v.t, at)
}

// choose picks among the mapped candidates (P0-40 rules): the unique exact
// one, else the one whose parameter types all widen to those of every other
// fitting candidate. It returns -1 and the number of fitting candidates when
// there is none.
func choose(cands []candidate, maps []argMap, mapped []bool, vals []argVal) (int, int) {
	var exact, fits []int
	for i, cd := range cands {
		if !mapped[i] {
			continue
		}
		e, f := fit(cd.sig, maps[i], vals)
		if e {
			exact = append(exact, i)
		}
		if f {
			fits = append(fits, i)
		}
	}
	if len(exact) == 1 {
		return exact[0], len(fits)
	}
	best := -1
	for _, a := range fits {
		isBest := true
		for _, b := range fits {
			if a != b && !moreSpecificCand(cands[a], cands[b], maps[a], maps[b], vals) {
				isBest = false
				break
			}
		}
		if isBest {
			if best >= 0 {
				return -1, len(fits)
			}
			best = a
		}
	}
	return best, len(fits)
}

// argParam is the parameter type argument k binds to under m (the element
// type for a ParamArray argument), or nil.
func argParam(cd candidate, m argMap, k int) types.Type {
	for i, s := range m.slot {
		if s == k {
			return cd.sig.Params[i].Type
		}
	}
	n := len(cd.sig.Params)
	if n == 0 {
		return nil
	}
	at, ok := cd.sig.Params[n-1].Type.(*types.ArrayType)
	if !ok {
		return nil
	}
	for _, e := range m.extra {
		if e == k {
			return at.Elem
		}
	}
	return nil
}

func moreSpecificCand(a, b candidate, ma, mb argMap, vals []argVal) bool {
	for k, v := range vals {
		if v.x == nil {
			continue
		}
		pa, pb := argParam(a, ma, k), argParam(b, mb, k)
		if pa != nil && pb != nil && !types.Widens(pa, pb) {
			return false
		}
	}
	return true
}

// bindCall binds args to one of cands at name. A single candidate reports its
// own argument errors. With several, the chosen one is bound; WB2124 when
// several fit equally well, WB2011 when none fits. It returns nil after an
// error. Kind is CallUser; callers set CallMethod or CallCtor.
func (c *checker) bindCall(name *ast.Ident, cands []candidate, args []ast.Expr) *Call {
	vals, ok := c.argVals(args)
	if !ok || len(cands) == 0 {
		return nil
	}
	if len(cands) == 1 {
		m, ok := c.mapArgs(name, cands[0], vals, true)
		if !ok {
			return nil
		}
		return c.bindMapped(cands[0], m, vals)
	}
	maps := make([]argMap, len(cands))
	mapped := make([]bool, len(cands))
	for i, cd := range cands {
		maps[i], mapped[i] = c.mapArgs(name, cd, vals, false)
	}
	best, nfits := choose(cands, maps, mapped, vals)
	switch {
	case best >= 0:
		return c.bindMapped(cands[best], maps[best], vals)
	case nfits == 0:
		c.report("WB2011", name.S, "name", name.Name, "args", valTypes(vals))
	default:
		c.report("WB2124", name.S, "name", name.Name, "count", strconv.Itoa(nfits))
	}
	return nil
}

// bindMapped binds the mapped arguments to cd. Target-typed arguments are
// checked against their parameter type; every argument goes through
// bindTyped; absent ones take their default; a ParamArray gets packed elements
// or the one array passed through.
func (c *checker) bindMapped(cd candidate, m argMap, vals []argVal) *Call {
	params := cd.sig.Params
	n := len(params)
	res := &Call{Kind: CallUser, Proc: cd.proc, Member: cd.member, Result: cd.sig.Result}
	res.Args = make([]ast.Expr, n)
	res.Defaults = make([]*types.ConstValue, n)
	res.ByRefOut = make([]bool, n)
	ok := true
	var seen []*Symbol
	for i, k := range m.slot {
		if k < 0 {
			res.Defaults[i] = params[i].Default
			continue
		}
		v := vals[k]
		t := v.t
		if v.target {
			t = c.exprWant(v.x, params[i].Type)
		}
		res.Args[i] = v.x
		if !c.bindTyped(res, i, params[i], v.x, t, cd.proc, &seen) {
			ok = false
		}
	}
	if n > 0 && params[n-1].ParamArray && !c.bindPack(res, params[n-1], m, vals) {
		ok = false
	}
	if !ok {
		return nil
	}
	return res
}

// bindPack binds the ParamArray arguments. One argument of the array type
// itself is passed through; otherwise every argument becomes an element of a
// new array (Pack is set even when there are none).
func (c *checker) bindPack(res *Call, prm *types.Param, m argMap, vals []argVal) bool {
	at, isArray := prm.Type.(*types.ArrayType)
	if !isArray {
		return false
	}
	if len(m.extra) == 1 && passThrough(vals[m.extra[0]], at) {
		res.Args[len(res.Args)-1] = vals[m.extra[0]].x
		return true
	}
	res.Pack = true
	ok := true
	for _, k := range m.extra {
		v := vals[k]
		t := v.t
		if v.target {
			t = c.exprWant(v.x, at.Elem)
		}
		if !c.coerce(v.x, t, at.Elem, ctxConvert) {
			ok = false
		}
		res.Packed = append(res.Packed, v.x)
	}
	return ok
}

// candidates turns members into candidates, each with its own Proc.
func (c *checker) candidates(ms []*types.Member) []candidate {
	out := make([]candidate, 0, len(ms))
	for _, m := range ms {
		if m.Sig == nil {
			continue
		}
		var p *Proc
		if info := c.prog.Members[m]; info != nil {
			p = info.Proc
		}
		out = append(out, candidate{proc: p, member: m, sig: m.Sig})
	}
	return out
}

// methodCall binds a call of the methods ms (the accessible overloads of one
// name) at name.
func (c *checker) methodCall(name *ast.Ident, ms []*types.Member, args []ast.Expr) *Call {
	res := c.bindCall(name, c.candidates(ms), args)
	if res != nil {
		res.Kind = CallMethod
	}
	return res
}

// propGet binds the Get accessor of property m to the index arguments args. A
// property without Get was WB2216 at its declaration.
func (c *checker) propGet(name *ast.Ident, m *types.Member, args []ast.Expr) *Call {
	info := c.prog.Members[m]
	if !m.HasGet || m.Sig == nil || info == nil {
		c.exprs(args)
		return nil
	}
	res := c.bindCall(name, []candidate{{proc: info.Get, member: m, sig: m.Sig}}, args)
	if res != nil {
		res.Kind = CallMethod
	}
	return res
}

// setterCall derives the Set call of a property write from its Get call: the
// same receiver and index arguments, the Set accessor's Proc and no result.
// Lowering appends the converted value as the last argument.
func (c *checker) setterCall(pr *PropRef) *Call {
	set := *pr.Get
	set.Result = types.TVoid
	set.Proc = nil
	if info := c.prog.Members[pr.Member]; info != nil {
		set.Proc = info.Set
	}
	set.ByRefOut = make([]bool, len(pr.Get.ByRefOut))
	return &set
}
```

- [ ] **Step 5: Create member access**

File: `internal/wasbas/sema/access.go`
```go
package sema

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/source"
	"aurago/internal/wasbas/types"
)

// recvInfo describes the receiver of a member access. x is the receiver
// expression (nil for the implicit Me and for type names) and t its type.
// static marks a type-name receiver, base MyBase and me the current Me,
// written or implicit.
type recvInfo struct {
	x      ast.Expr
	t      types.Type
	static bool
	base   bool
	me     bool
}

// receiver checks the X of "X.Name" (Part 0 section 4.3). MyBase needs an
// instance member of a class that has a base class (else WB2209). A name that
// is no value here but a class, interface, enum or TYPE is a type-name
// receiver for Shared members, constants and enum members.
func (c *checker) receiver(x ast.Expr) (recvInfo, bool) {
	switch x := x.(type) {
	case *ast.MyBaseExpr:
		ct := classOf(c.owner)
		if c.proc == nil || c.proc.Me == nil || ct == nil || ct.Base == nil {
			c.report("WB2209", x.S, "name", "MyBase")
			return recvInfo{}, false
		}
		c.record(x, ct.Base)
		return recvInfo{x: x, t: ct.Base, base: true}, true
	case *ast.MeExpr:
		t := c.expr(x)
		return recvInfo{x: x, t: t, me: true}, t != nil
	case *ast.Ident:
		if !c.userValue(x.Name) {
			if sym := c.typeNamed(x); sym != nil {
				c.info.Uses[x] = sym
				return recvInfo{t: sym.Type, static: true}, sym.Type != nil
			}
		}
	case *ast.SelectorExpr:
		if sym := c.qualifiedTypeNamed(x); sym != nil {
			c.info.Uses[x.Sel] = sym
			return recvInfo{t: sym.Type, static: true}, sym.Type != nil
		}
	}
	t := c.expr(x)
	return recvInfo{x: x, t: t}, t != nil
}

// selectorUse checks "X.Name" and, with call, "X.Name(args)". inExpr requires
// a value: a Sub there is WB2005.
func (c *checker) selectorUse(sel *ast.SelectorExpr, call *ast.CallExpr, inExpr bool) types.Type {
	r, ok := c.receiver(sel.X)
	if !ok {
		if call != nil {
			c.exprs(call.Args)
		}
		return nil
	}
	return c.memberUse(sel, sel.Sel, r, call, inExpr)
}

// memberIdent checks a bare member name inside a class or TYPE member; the
// receiver is the implicit Me (no instance is needed for Shared members).
func (c *checker) memberIdent(id *ast.Ident, call *ast.CallExpr, inExpr bool) types.Type {
	c.useSuffix(id)
	return c.memberUse(id, id, recvInfo{t: c.owner, me: true}, call, inExpr)
}

// isMemberName reports whether id resolves to a member of the current class
// or TYPE (inside a Function or Get accessor its own name is its result
// variable instead).
func (c *checker) isMemberName(id *ast.Ident) bool {
	sym := c.resultOf(c.lookupIdent(id))
	return sym != nil && sym.Kind == SymMember
}

// memberUse resolves the member sel of receiver r. x is the member expression
// (the SelectorExpr or the bare Ident) and call the CallExpr around it, if
// any. A TYPE field reached through a value keeps the P1 Info.Fields record;
// methods and full properties become Calls and Props; fields, auto-properties
// and constants become a MemberRef.
func (c *checker) memberUse(x ast.Expr, sel *ast.Ident, r recvInfo, call *ast.CallExpr, inExpr bool) types.Type {
	if se, isSel := x.(*ast.SelectorExpr); isSel && !r.static {
		if st, ok := r.t.(*types.StructType); ok {
			if f := st.Field(sel.Name); f != nil {
				c.info.Fields[se] = f
				return c.withArgs(x, f.Type, call)
			}
		}
	}
	ms := c.lookupMembers(x.Span(), sel, r)
	if ms == nil {
		if call != nil {
			c.exprs(call.Args)
		}
		return nil
	}
	m := ms[0]
	switch {
	case m.Kind == types.MemberMethod:
		return c.methodUse(x, sel, r, ms, call, inExpr)
	case m.Kind == types.MemberProperty && !m.Auto:
		return c.propUse(x, sel, r, m, call)
	case m.Kind == types.MemberConst:
		if et, ok := m.Owner.(*types.EnumType); ok {
			c.ensureEnum(et)
		}
		if m.Const == nil {
			if call != nil {
				c.exprs(call.Args)
			}
			return nil
		}
		c.info.Consts[x] = *m.Const
	}
	sym := c.memberSym(m)
	ref := &MemberRef{Member: m, Field: m.Field, Sym: sym, Me: (r.me || r.base) && !m.Shared}
	if m.Kind != types.MemberConst {
		ref.Recv = recvExpr(r)
	}
	c.info.Members[x] = ref
	c.memberUses(sel, m)
	if sym != nil {
		c.use(sym)
		c.noteGlobalUse(sym)
	}
	return c.withArgs(x, m.Type, call)
}

// methodUse binds a method call. The Calls key is the CallExpr, or x for a
// call without parentheses.
func (c *checker) methodUse(x ast.Expr, sel *ast.Ident, r recvInfo, ms []*types.Member, call *ast.CallExpr, inExpr bool) types.Type {
	var args []ast.Expr
	node := ast.Node(x)
	if call != nil {
		args, node = call.Args, call
	}
	res := c.methodCall(sel, ms, args)
	if res == nil {
		return nil
	}
	receiverOf(res, res.Member, r)
	c.memberUses(sel, res.Member)
	c.info.Calls[node] = res
	if inExpr && res.Result.Kind() == types.Void {
		c.report("WB2005", sel.S, "name", sel.Name)
		return nil
	}
	return res.Result
}

// propUse binds the Get accessor of a full property. A property with
// parameters takes the call's arguments as its index (the Props key is then
// the CallExpr); otherwise the arguments apply to the value it returns.
func (c *checker) propUse(x ast.Expr, sel *ast.Ident, r recvInfo, m *types.Member, call *ast.CallExpr) types.Type {
	indexed := call != nil && m.Sig != nil && len(m.Sig.Params) > 0
	var args []ast.Expr
	key := x
	if indexed {
		args, key = call.Args, call
	}
	res := c.propGet(sel, m, args)
	if res == nil {
		if call != nil && !indexed {
			c.exprs(call.Args)
		}
		return nil
	}
	receiverOf(res, m, r)
	c.memberUses(sel, m)
	c.info.Props[key] = &PropRef{Member: m, Get: res}
	if indexed {
		return m.Type
	}
	return c.withArgs(x, m.Type, call)
}

// withArgs applies the arguments of call, if any, to the value x of type t.
func (c *checker) withArgs(x ast.Expr, t types.Type, call *ast.CallExpr) types.Type {
	if call == nil {
		return t
	}
	if c.record(x, t) == nil {
		c.exprs(call.Args)
		return nil
	}
	return c.applyArgs(call, t)
}

// lookupMembers finds the members called sel in r.t and keeps the accessible
// ones. It returns nil after one of these diagnostics:
//   - WB2111 at at: the type has no members;
//   - WB2110: a TYPE without that member;
//   - WB2122: a class, interface or enum without that member;
//   - WB2123: no accessible member of that name;
//   - WB2209: an instance member without an instance (reached through a type
//     name or from a Shared context).
func (c *checker) lookupMembers(at source.Span, sel *ast.Ident, r recvInfo) []*types.Member {
	var ms []*types.Member
	switch t := r.t.(type) {
	case *types.StructType:
		if ms = t.Lookup(sel.Name); len(ms) == 0 {
			c.report("WB2110", sel.S, "type", t.Name, "field", sel.Name)
			return nil
		}
	case *types.ClassType, *types.InterfaceType, *types.EnumType:
		if ms = memberList(t, sel.Name); len(ms) == 0 {
			c.report("WB2122", sel.S, "type", t.String(), "name", sel.Name)
			return nil
		}
	default:
		c.report("WB2111", at, "type", r.t.String())
		return nil
	}
	var vis []*types.Member
	for _, m := range ms {
		if c.accessible(m) {
			vis = append(vis, m)
		}
	}
	if len(vis) == 0 {
		c.report("WB2123", sel.S, "name", sel.Name, "access", ms[0].Access.String(), "type", ms[0].Owner.String())
		return nil
	}
	if !vis[0].Shared && (r.static || (r.me && (c.proc == nil || c.proc.Me == nil))) {
		c.report("WB2209", sel.S, "name", sel.Name)
		return nil
	}
	return vis
}

// accessible applies the access rules. A Private member is visible inside its
// own class or TYPE; a Protected member is also visible in derived classes.
func (c *checker) accessible(m *types.Member) bool {
	switch m.Access {
	case types.AccessPrivate:
		return c.owner != nil && c.owner == m.Owner
	case types.AccessProtected:
		ct, oc := classOf(c.owner), classOf(m.Owner)
		return ct != nil && oc != nil && (ct == oc || ct.DerivesFrom(oc))
	}
	return true
}

// receiverOf fills the receiver fields of a member call (see Call).
func receiverOf(res *Call, m *types.Member, r recvInfo) {
	res.Static = m.Shared
	res.Base = r.base
	res.Virtual = m.Virtual && !r.base
	res.ImplicitMe = (r.me || r.base) && !m.Shared
	res.Recv = recvExpr(r)
}

func recvExpr(r recvInfo) ast.Expr {
	if r.static || r.base || r.me {
		return nil
	}
	return r.x
}

func (c *checker) memberSym(m *types.Member) *Symbol {
	if info := c.prog.Members[m]; info != nil {
		return info.Sym
	}
	return nil
}

// memberUses records the member symbol for sel when it has a declaration.
func (c *checker) memberUses(sel *ast.Ident, m *types.Member) {
	if sym := c.memberSym(m); sym != nil && sym.Decl != (source.Span{}) {
		c.info.Uses[sel] = sym
	}
}

// userValue reports whether name denotes a value or procedure here: a visible
// declaration, an import or a member of the current class or TYPE (builtins
// do not count).
func (c *checker) userValue(name string) bool {
	return c.userVisible(name) || (c.owner != nil && len(memberList(c.owner, name)) > 0)
}

// typeNamed resolves id as a type name without diagnostics (except WB2119).
func (c *checker) typeNamed(id *ast.Ident) *Symbol {
	sym, _ := c.moduleType(&ast.TypeRef{Name: id})
	return sym
}

// moduleQualified reports whether id is a module qualifier here.
func (c *checker) moduleQualified(id *ast.Ident) bool {
	return len(c.modulesNamed(id.Name)) > 0 && !c.userVisible(id.Name)
}

// qualifiedTypeNamed resolves "Mod.T" as a type of a directly imported module
// (WB2121 when it is Private); nil when sel is not such a name.
func (c *checker) qualifiedTypeNamed(sel *ast.SelectorExpr) *Symbol {
	id, ok := sel.X.(*ast.Ident)
	if !ok || !c.moduleQualified(id) {
		return nil
	}
	mods := c.modulesNamed(id.Name)
	if len(mods) != 1 || mods[0].types[fold(sel.Sel.Name)] == nil {
		return nil
	}
	sym, _ := c.moduleType(&ast.TypeRef{Qual: id, Name: sel.Sel})
	return sym
}

func isStruct(t types.Type) bool {
	_, ok := t.(*types.StructType)
	return ok
}

// inCtorOf reports whether the current procedure is a constructor or the
// field initializer of owner, where ReadOnly members may be written.
func (c *checker) inCtorOf(owner types.Type) bool {
	p := c.proc
	return p != nil && owner != nil && (p.Role == RoleCtor || p.Role == RoleInit) && p.Owner == owner
}

// memberTarget finishes an assignment target that is a member access; t is
// its type as read. handled is false for other targets.
//   - A property needs Set (else WB2003) and gets its Set call. The Get call
//     stays only for a compound assignment.
//   - WB2003: constants, method calls, and ReadOnly members outside a
//     constructor of their owner.
//   - WB4001: a fixed-size array field.
func (c *checker) memberTarget(e ast.Expr, t types.Type) (types.Type, *Symbol, bool) {
	if pr := c.info.Props[e]; pr != nil {
		if !pr.Member.HasSet {
			c.report("WB2003", nameSpan(e), "name", pr.Member.Name)
			return nil, nil, true
		}
		pr.Set = c.setterCall(pr)
		if !c.compound {
			pr.Get = nil
		}
		return t, nil, true
	}
	if mr := c.info.Members[e]; mr != nil {
		m := mr.Member
		switch {
		case m.Kind == types.MemberConst, m.ReadOnly && !c.inCtorOf(m.Owner):
			c.report("WB2003", nameSpan(e), "name", m.Name)
			return nil, nil, true
		case m.Field != nil && len(m.Field.Dims) > 0:
			c.report("WB4001", nameSpan(e), "feature", "Array assignment")
			return nil, nil, true
		}
		root, _ := c.memberRoot(e)
		if root == nil {
			return nil, nil, false
		}
		root.Written = true
		return t, root, true
	}
	if se, ok := e.(*ast.SelectorExpr); ok {
		if f := c.info.Fields[se]; f != nil && f.ReadOnly && !c.inCtorOf(c.info.Types[se.X]) {
			c.report("WB2003", se.Sel.S, "name", f.Name)
			return nil, nil, true
		}
	}
	if call := c.info.Calls[e]; call != nil && call.Kind == CallMethod {
		c.report("WB2003", nameSpan(e), "name", exprName(e))
		return nil, nil, true
	}
	return nil, nil, false
}

// memberRoot is lvalueRoot for member accesses. handled is true for Me and for
// any expression with a MemberRef or PropRef.
//   - A Shared member or a class field or auto-property is rooted at its member
//     symbol.
//   - A TYPE member is rooted at its receiver.
//   - Constants, properties and ReadOnly members outside a constructor have no
//     root (a value).
func (c *checker) memberRoot(e ast.Expr) (*Symbol, bool) {
	if _, isMe := e.(*ast.MeExpr); isMe {
		if c.proc == nil {
			return nil, true
		}
		return c.proc.Me, true
	}
	if c.info.Props[e] != nil {
		return nil, true
	}
	mr := c.info.Members[e]
	if mr == nil {
		return nil, false
	}
	m := mr.Member
	switch {
	case m.Kind == types.MemberConst, m.ReadOnly && !c.inCtorOf(m.Owner):
		return nil, true
	case m.Shared || !isStruct(m.Owner):
		return mr.Sym, true
	case mr.Me && c.proc != nil:
		return c.proc.Me, true
	case mr.Recv != nil:
		return c.lvalueRoot(mr.Recv), true
	}
	return nil, true
}

// refCoerce handles conversions that involve a class, an interface or Nothing
// (P4a-6): widening (Nothing to any type, a class to its base class or to an
// interface it implements) is implicit and recorded; anything else is a
// mismatch. handled is false when neither type is a reference type.
func (c *checker) refCoerce(e ast.Expr, from, to types.Type, ctx convCtx) (ok, handled bool) {
	if !types.IsRef(from) && !types.IsRef(to) {
		return false, false
	}
	if types.Widens(from, to) {
		c.info.Convert[e] = to
		return true, true
	}
	c.mismatch(e.Span(), from, to, ctx)
	return false, true
}

// nameSpan is the span of the name a member expression ends in.
func nameSpan(e ast.Expr) source.Span {
	switch e := e.(type) {
	case *ast.SelectorExpr:
		return e.Sel.S
	case *ast.CallExpr:
		return nameSpan(e.Fun)
	}
	return e.Span()
}
```

- [ ] **Step 6: Create the object expressions and statements**

File: `internal/wasbas/sema/objects.go`
```go
package sema

import (
	"strconv"
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/source"
	"aurago/internal/wasbas/types"
)

func init() {
	exprHandlers = append(exprHandlers, (*checker).objectNode)
	stmtHandlers = append(stmtHandlers, (*checker).exprStmt)
}

// objectNode checks New, Me and Nothing, and the nodes that only appear
// inside other forms: MyBase (always the X of a member access) and NamedArg
// (an argument of a call that takes named arguments).
func (c *checker) objectNode(e ast.Expr) (types.Type, bool) {
	switch e := e.(type) {
	case *ast.NewExpr:
		return c.newExpr(e), true
	case *ast.MeExpr:
		if c.proc == nil || c.proc.Me == nil {
			c.report("WB2209", e.S, "name", "Me")
			return nil, true
		}
		c.use(c.proc.Me)
		return c.proc.Me.Type, true
	case *ast.MyBaseExpr:
		c.internal(e.S, "MyBase outside a member access")
		return nil, true
	case *ast.NothingLit:
		return types.TNothing, true
	case *ast.NamedArg:
		c.report("WB2126", e.Name.S, "proc", "expression", "name", e.Name.Name)
		c.expr(e.Value)
		return nil, true
	}
	return nil, false
}

// objectExpr is the first step of callHandler. It handles:
//   - member accesses and calls through a receiver;
//   - bare member names inside a class or TYPE;
//   - TYPE constructor calls "T(args)".
//
// It reads and clears c.stmtCall, so only the outermost expression of an
// ExprStmt may call a Sub. Module-qualified names stay with the P3 code.
func (c *checker) objectExpr(e ast.Expr) (types.Type, bool) {
	inExpr := !c.stmtCall
	c.stmtCall = false
	switch e := e.(type) {
	case *ast.SelectorExpr:
		if c.qualifiedExpr(e) {
			return nil, false
		}
		return c.selectorUse(e, nil, inExpr), true
	case *ast.Ident:
		if c.isMemberName(e) {
			return c.memberIdent(e, nil, inExpr), true
		}
	case *ast.CallExpr:
		if st, name := c.ctorType(e.Fun); st != nil {
			return c.construct(e, st, name), true
		}
		switch f := e.Fun.(type) {
		case *ast.SelectorExpr:
			if !c.qualifiedExpr(f) {
				return c.selectorUse(f, e, inExpr), true
			}
		case *ast.Ident:
			if c.isMemberName(f) {
				return c.memberIdent(f, e, inExpr), true
			}
		}
	}
	return nil, false
}

// qualifiedExpr reports "Mod.Name" with Mod a module qualifier.
func (c *checker) qualifiedExpr(e *ast.SelectorExpr) bool {
	id, ok := e.X.(*ast.Ident)
	return ok && c.moduleQualified(id)
}

// ctorType recognizes "T(args)" and "Mod.T(args)": T must be a TYPE that
// declares a constructor, with no value of that name in scope.
func (c *checker) ctorType(fun ast.Expr) (*types.StructType, *ast.Ident) {
	var sym *Symbol
	var name *ast.Ident
	switch f := fun.(type) {
	case *ast.Ident:
		if c.userValue(f.Name) {
			return nil, nil
		}
		sym, name = c.typeNamed(f), f
	case *ast.SelectorExpr:
		sym, name = c.qualifiedTypeNamed(f), f.Sel
	}
	if sym == nil {
		return nil, nil
	}
	st, ok := sym.Type.(*types.StructType)
	if !ok || len(st.Ctors()) == 0 {
		return nil, nil
	}
	c.info.Uses[name] = sym
	return st, name
}

// construct checks "T(args)" for a TYPE constructor.
func (c *checker) construct(e *ast.CallExpr, st *types.StructType, name *ast.Ident) types.Type {
	res := c.ctorCall(name, st, e.Args)
	if res == nil {
		return nil
	}
	c.info.Calls[e] = res
	return st
}

// newExpr checks "New T(args)". T must be a class (WB2202) that is not
// MustInherit (WB2205). The arguments bind to its accessible constructors.
func (c *checker) newExpr(e *ast.NewExpr) types.Type {
	t := c.resolveType(e.Type)
	if t == nil {
		c.exprs(e.Args)
		return nil
	}
	ct, ok := t.(*types.ClassType)
	switch {
	case !ok:
		c.report("WB2202", typeRefSpan(e.Type), "name", t.String())
	case ct.MustInherit:
		c.report("WB2205", e.Type.Name.S, "name", ct.Name)
	default:
		res := c.ctorCall(e.Type.Name, ct, e.Args)
		if res == nil {
			return nil
		}
		c.info.Calls[e] = res
		return ct
	}
	c.exprs(e.Args)
	return nil
}

// ctorCall binds the accessible constructors of t (a class or TYPE) at name;
// WB2123 when none is accessible.
func (c *checker) ctorCall(name *ast.Ident, t types.Type, args []ast.Expr) *Call {
	var all []*types.Member
	switch t := t.(type) {
	case *types.ClassType:
		all = t.Ctors()
	case *types.StructType:
		all = t.Ctors()
	}
	var ms []*types.Member
	for _, m := range all {
		if c.accessible(m) {
			ms = append(ms, m)
		}
	}
	if len(ms) == 0 {
		if len(all) > 0 {
			c.report("WB2123", name.S, "name", "New", "access", all[0].Access.String(), "type", t.String())
		} else {
			c.internal(name.S, "no constructor for "+t.String())
		}
		c.exprs(args)
		return nil
	}
	res := c.bindCall(name, c.candidates(ms), args)
	if res == nil {
		return nil
	}
	res.Kind, res.Result = CallCtor, t
	return res
}

// exprStmt checks a call statement that is not a CallStmt shape: a call
// through a receiver, MyBase.New, or a call chain. The outermost call may be
// a Sub. Anything that is not a call is WB2004.
func (c *checker) exprStmt(s ast.Stmt) bool {
	es, ok := s.(*ast.ExprStmt)
	if !ok {
		return false
	}
	if call, isCall := es.X.(*ast.CallExpr); isCall && isBaseNew(call) {
		c.baseNewStmt(es, call)
		return true
	}
	c.stmtCall = true
	t := c.expr(es.X)
	c.stmtCall = false
	if t != nil && c.info.Calls[es.X] == nil {
		c.report("WB2004", nameSpan(es.X), "name", exprName(es.X))
	}
	return true
}

func isBaseNew(call *ast.CallExpr) bool {
	sel, ok := call.Fun.(*ast.SelectorExpr)
	if !ok {
		return false
	}
	_, isBase := sel.X.(*ast.MyBaseExpr)
	return isBase && strings.EqualFold(sel.Sel.Name, "New")
}

// baseNewStmt checks "MyBase.New(…)". Only the first statement of a class
// constructor may call it (WB2210). Outside an instance member of a derived
// class, MyBase itself is WB2209.
func (c *checker) baseNewStmt(s *ast.ExprStmt, call *ast.CallExpr) {
	sel := call.Fun.(*ast.SelectorExpr)
	ct := classOf(c.owner)
	if c.proc == nil || c.proc.BaseStmt != s {
		if c.proc == nil || c.proc.Me == nil || ct == nil || ct.Base == nil {
			c.report("WB2209", sel.X.Span(), "name", "MyBase")
		} else {
			c.report("WB2210", sel.X.Span())
		}
		c.exprs(call.Args)
		return
	}
	res := c.ctorCall(sel.Sel, ct.Base, call.Args)
	if res == nil {
		return
	}
	res.Base, res.ImplicitMe, res.Result = true, true, types.TVoid
	c.proc.BaseCall = res
	c.info.Calls[call] = res
}

// baseCall runs before the body of a class constructor (Part 0 section 4.4).
// An explicit "MyBase.New(…)" as the first statement is remembered for
// exprStmt. Otherwise the base class needs an accessible constructor that
// takes no arguments; p.BaseCall invokes it implicitly (WB2211 if none).
func (c *checker) baseCall(p *Proc) {
	ct := classOf(p.Owner)
	if ct == nil || ct.Base == nil || p.Decl == nil {
		return
	}
	if body := p.Decl.Body; len(body) > 0 {
		if es, ok := body[0].(*ast.ExprStmt); ok {
			if call, isCall := es.X.(*ast.CallExpr); isCall && isBaseNew(call) {
				p.BaseStmt = es
				return
			}
		}
	}
	for _, m := range ct.Base.Ctors() {
		if defaultCtor(m) && c.accessible(m) {
			p.BaseCall = c.implicitBase(m)
			return
		}
	}
	c.report("WB2211", p.Decl.Name.S, "base", ct.Base.Name)
}

// defaultCtor reports a constructor callable without arguments.
func defaultCtor(m *types.Member) bool {
	if m.Sig == nil {
		return false
	}
	for _, prm := range m.Sig.Params {
		if !prm.Optional && !prm.ParamArray {
			return false
		}
	}
	return true
}

// implicitBase is the implicit base constructor call: no arguments, the
// defaults, and an empty array for a ParamArray.
func (c *checker) implicitBase(m *types.Member) *Call {
	n := len(m.Sig.Params)
	res := &Call{Kind: CallCtor, Member: m, Base: true, ImplicitMe: true, Result: types.TVoid,
		Args: make([]ast.Expr, n), Defaults: make([]*types.ConstValue, n), ByRefOut: make([]bool, n)}
	if info := c.prog.Members[m]; info != nil {
		res.Proc = info.Proc
	}
	for i, prm := range m.Sig.Params {
		if prm.ParamArray {
			res.Pack = true
			continue
		}
		res.Defaults[i] = prm.Default
	}
	return res
}

// objectCallStmt checks "X.Name args" and "Call X.Name(args)" when X is an
// object or a type name rather than a module. It returns false for module
// qualifiers and unknown names, which qualifiedCallStmt reports.
func (c *checker) objectCallStmt(s *ast.CallStmt) bool {
	q := s.Qual
	if c.moduleQualified(q) || (!c.userValue(q.Name) && c.typeNamed(q) == nil) {
		return false
	}
	r, ok := c.receiver(q)
	if !ok {
		c.exprs(s.Args)
		return true
	}
	c.stmtMember(s, s.Name, r, s.Args, q.S)
	return true
}

// memberCallStmt checks "Name args" for a member of the current class or TYPE.
func (c *checker) memberCallStmt(s *ast.CallStmt) {
	c.stmtMember(s, s.Name, recvInfo{t: c.owner, me: true}, s.Args, s.Name.S)
}

// stmtMember binds a member Sub or Function called as a statement at node
// (WB2004 for any other member).
func (c *checker) stmtMember(node ast.Node, sel *ast.Ident, r recvInfo, args []ast.Expr, at source.Span) {
	ms := c.lookupMembers(at, sel, r)
	if ms == nil {
		c.exprs(args)
		return
	}
	if ms[0].Kind != types.MemberMethod {
		c.report("WB2004", sel.S, "name", sel.Name)
		c.exprs(args)
		return
	}
	res := c.methodCall(sel, ms, args)
	if res == nil {
		return
	}
	receiverOf(res, res.Member, r)
	c.memberUses(sel, res.Member)
	c.info.Calls[node] = res
}

// callValue applies arguments to a class or TYPE value through its Default
// property: "o(i)" reads o.Item(i). handled is false when there is none.
func (c *checker) callValue(e *ast.CallExpr, t types.Type) (types.Type, bool) {
	m := types.DefaultProperty(t)
	if m == nil {
		return nil, false
	}
	name := &ast.Ident{Base: ast.Base{S: e.Fun.Span()}, Name: m.Name}
	if !c.accessible(m) {
		c.report("WB2123", name.S, "name", m.Name, "access", m.Access.String(), "type", m.Owner.String())
		c.exprs(e.Args)
		return nil, true
	}
	res := c.propGet(name, m, e.Args)
	if res == nil {
		return nil, true
	}
	receiverOf(res, m, recvInfo{x: e.Fun, t: t})
	c.info.Props[e] = &PropRef{Member: m, Get: res}
	return m.Type, true
}

// applyArgs applies a call's arguments to a value of type t: an array element,
// the Default property, or WB2107.
func (c *checker) applyArgs(e *ast.CallExpr, t types.Type) types.Type {
	if at, ok := t.(*types.ArrayType); ok {
		return c.index(e, at)
	}
	if rt, handled := c.callValue(e, t); handled {
		return rt
	}
	c.report("WB2107", e.S, "name", exprName(e.Fun))
	c.exprs(e.Args)
	return nil
}

// userOperator binds a TYPE or class operator for op (its source spelling)
// over the checked operands xs of types ts (Part 0 section 4.8). found is
// false when no operator of an operand type fits, so the built-in rules apply.
// The call is nil after WB2124.
func (c *checker) userOperator(op string, unary bool, xs []ast.Expr, ts []types.Type, span source.Span) (*Call, bool) {
	var ms []*types.Member
	for i, t := range ts {
		if i == 0 || !types.Identical(t, ts[0]) {
			ms = append(ms, types.Operators(t, op, unary)...)
		}
	}
	if len(ms) == 0 {
		return nil, false
	}
	vals := make([]argVal, len(xs))
	for i, x := range xs {
		vals[i] = argVal{x: x, t: ts[i]}
	}
	cands := c.candidates(ms)
	maps := make([]argMap, len(cands))
	mapped := make([]bool, len(cands))
	for i, cd := range cands {
		if len(cd.sig.Params) == len(xs) {
			maps[i], mapped[i] = argMap{slot: identity(len(xs))}, true
		}
	}
	best, nfits := choose(cands, maps, mapped, vals)
	switch {
	case best >= 0:
	case nfits == 0:
		return nil, false
	default:
		c.report("WB2124", span, "name", op, "count", strconv.Itoa(nfits))
		return nil, true
	}
	cd := cands[best]
	n := len(xs)
	res := &Call{Kind: CallMethod, Static: true, Proc: cd.proc, Member: cd.member, Result: cd.sig.Result,
		Args: xs, Defaults: make([]*types.ConstValue, n), ByRefOut: make([]bool, n)}
	for i, x := range xs {
		c.coerce(x, ts[i], cd.sig.Params[i].Type, ctxConvert)
	}
	return res, true
}

func identity(n int) []int {
	s := make([]int, n)
	for i := range s {
		s[i] = i
	}
	return s
}
```

- [ ] **Step 7: Hooks in calls.go**

Edit: `internal/wasbas/sema/calls.go`
Old:
```go
// callHandler claims call expressions (calls and array elements) and bare
// identifiers that denote a procedure or builtin function (paren-less calls;
// the current function's own name is its result variable instead).
func (c *checker) callHandler(e ast.Expr) (types.Type, bool) {
	switch e := e.(type) {
```
New:
```go
// callHandler claims call expressions (calls and array elements) and bare
// identifiers that denote a procedure or builtin function (paren-less calls;
// the current function's own name is its result variable instead). Member
// accesses, member names and TYPE constructor calls go to objectExpr first.
func (c *checker) callHandler(e ast.Expr) (types.Type, bool) {
	if t, ok := c.objectExpr(e); ok {
		return t, true
	}
	switch e := e.(type) {
```

Edit: `internal/wasbas/sema/calls.go`
Old:
```go
	if s.Qual != nil {
		c.qualifiedCallStmt(s)
		return
	}
```
New:
```go
	if s.Qual != nil {
		if !c.objectCallStmt(s) {
			c.qualifiedCallStmt(s)
		}
		return
	}
```

Edit: `internal/wasbas/sema/calls.go`
Old:
```go
	c.info.Uses[id] = sym
	if sym.Kind != SymProc && sym.Kind != SymBuiltin {
```
New:
```go
	c.info.Uses[id] = sym
	if sym.Kind == SymMember {
		c.memberCallStmt(s)
		return
	}
	if sym.Kind != SymProc && sym.Kind != SymBuiltin {
```

Edit: `internal/wasbas/sema/calls.go`
Old:
```go
func (c *checker) exprs(list []ast.Expr) {
	for _, x := range list {
		if x != nil {
			c.expr(x)
		}
	}
}
```
New:
```go
func (c *checker) exprs(list []ast.Expr) {
	for _, x := range list {
		if na, ok := x.(*ast.NamedArg); ok {
			x = na.Value
		}
		if x != nil {
			c.expr(x)
		}
	}
}
```

Edit: `internal/wasbas/sema/calls.go`
Old:
```go
	at, ok := ft.(*types.ArrayType)
	if !ok {
		c.report("WB2107", e.S, "name", exprName(e.Fun))
```
New:
```go
	at, ok := ft.(*types.ArrayType)
	if !ok {
		if t, handled := c.callValue(e, ft); handled {
			return t
		}
		c.report("WB2107", e.S, "name", exprName(e.Fun))
```

Edit: `internal/wasbas/sema/calls.go`
Old:
```go
func (c *checker) bindArg(res *Call, i int, prm *types.Param, x ast.Expr, p *Proc, seen *[]*Symbol) bool {
	t := c.expr(x)
	if t == nil || bad(prm.Type) {
```
New:
```go
func (c *checker) bindArg(res *Call, i int, prm *types.Param, x ast.Expr, p *Proc, seen *[]*Symbol) bool {
	return c.bindTyped(res, i, prm, x, c.expr(x), p, seen)
}

// bindTyped checks argument x of natural type t (nil after an error) against
// its parameter. p is the callee for WB3204; it is nil for members without a
// body of their own.
func (c *checker) bindTyped(res *Call, i int, prm *types.Param, x ast.Expr, t types.Type, p *Proc, seen *[]*Symbol) bool {
	if t == nil || bad(prm.Type) {
```

Edit: `internal/wasbas/sema/calls.go`
Old:
```go
				res.ByRefOut[i] = true
				c.noteByRef(root, x, p, seen)
```
New:
```go
				res.ByRefOut[i] = true
				if p != nil {
					c.noteByRef(root, x, p, seen)
				}
```

Edit: `internal/wasbas/sema/calls.go`
Old:
```go
func (c *checker) lvalueRoot(e ast.Expr) *Symbol {
	switch e := e.(type) {
```
New:
```go
func (c *checker) lvalueRoot(e ast.Expr) *Symbol {
	if root, ok := c.memberRoot(e); ok {
		return root
	}
	switch e := e.(type) {
```

- [ ] **Step 8: Hooks in stmts.go**

Edit: `internal/wasbas/sema/stmts.go`
Old:
```go
func (c *checker) assign(s *ast.AssignStmt) {
	tt, root := c.target(s.Target, "Assignment")
	vt := c.expr(s.Value)
	if tt == nil || vt == nil {
		return
	}
	if s.Op == ast.Assign {
		c.coerce(s.Value, vt, tt, ctxAssign)
		return
	}
	c.use(root)
	op := s.Op.Binary()
	opType, result, ok := binaryTypes(op, tt, vt)
```
New:
```go
func (c *checker) assign(s *ast.AssignStmt) {
	c.compound = s.Op != ast.Assign
	tt, root := c.target(s.Target, "Assignment")
	c.compound = false
	vt := c.expr(s.Value)
	if tt == nil || vt == nil {
		return
	}
	if s.Op == ast.Assign {
		c.coerce(s.Value, vt, tt, ctxAssign)
		return
	}
	if root != nil {
		c.use(root)
	}
	op := s.Op.Binary()
	if res, found := c.userOperator(op.Symbol(), false, []ast.Expr{s.Target, s.Value}, []types.Type{tt, vt}, s.Value.Span()); found {
		if res != nil {
			c.info.Calls[s] = res
			c.convertResult(s.Value.Span(), res.Result, tt)
		}
		return
	}
	opType, result, ok := binaryTypes(op, tt, vt)
```

Edit: `internal/wasbas/sema/stmts.go`
Old:
```go
// target checks an assignment, Input, Line Input or Read target and marks its
// root variable Written. It returns the target type and the root variable, or
// nil after an error: WB2003 for a name that is not a variable, WB4001 for a
// whole array, WB2014 for an expression that is not an lvalue.
func (c *checker) target(e ast.Expr, what string) (types.Type, *Symbol) {
	switch x := e.(type) {
	case *ast.Ident:
		return c.targetName(x)
	case *ast.SelectorExpr, *ast.CallExpr:
		t := c.expr(e)
		if t == nil {
			return nil, nil
		}
		if root := c.lvalueRoot(e); root != nil {
			root.Written = true
			return t, root
		}
	default:
		if c.expr(e) == nil {
			return nil, nil
		}
	}
	c.report("WB2014", e.Span(), "what", what)
	return nil, nil
}
```
New:
```go
// target checks an assignment, Input, Line Input or Read target and marks its
// root variable Written. It returns the target type and the root variable
// (nil for a property, whose PropRef gets the Set call), or nil after an
// error: WB2003 for a name that is not a variable, WB4001 for a whole array,
// WB2014 for an expression that is not an lvalue. Member targets go through
// memberTarget.
func (c *checker) target(e ast.Expr, what string) (types.Type, *Symbol) {
	switch x := e.(type) {
	case *ast.Ident:
		if !c.isMemberName(x) {
			return c.targetName(x)
		}
	case *ast.SelectorExpr, *ast.CallExpr:
	default:
		if c.expr(e) != nil {
			c.report("WB2014", e.Span(), "what", what)
		}
		return nil, nil
	}
	t := c.expr(e)
	if t == nil {
		return nil, nil
	}
	if mt, root, handled := c.memberTarget(e, t); handled {
		return mt, root
	}
	if root := c.lvalueRoot(e); root != nil {
		root.Written = true
		return t, root
	}
	c.report("WB2014", e.Span(), "what", what)
	return nil, nil
}
```

- [ ] **Step 9: User operators in expr.go**

Edit: `internal/wasbas/sema/expr.go`
Old:
```go
	xt := c.expr(e.X)
	if xt == nil {
		return nil
	}
	var op types.Op
```
New:
```go
	xt := c.expr(e.X)
	if xt == nil {
		return nil
	}
	if res, found := c.userOperator(e.Op.Symbol(), true, []ast.Expr{e.X}, []types.Type{xt}, e.S); found {
		if res == nil {
			return nil
		}
		c.info.Calls[e] = res
		return res.Result
	}
	var op types.Op
```

Edit: `internal/wasbas/sema/expr.go`
Old:
```go
	lt, rt := c.expr(e.X), c.expr(e.Y)
	if lt == nil || rt == nil {
		return nil
	}
```
New:
```go
	lt, rt := c.expr(e.X), c.expr(e.Y)
	if lt == nil || rt == nil {
		return nil
	}
	if res, found := c.userOperator(e.Op.Symbol(), false, []ast.Expr{e.X, e.Y}, []types.Type{lt, rt}, e.OpSpan); found {
		if res == nil {
			return nil
		}
		c.info.Calls[e] = res
		return res.Result
	}
```

- [ ] **Step 10: Reference conversions in convert.go**

Edit: `internal/wasbas/sema/convert.go`
Old:
```go
	if types.Identical(from, to) {
		return true
	}
	if !types.IsNumeric(from) || !types.IsNumeric(to) {
```
New:
```go
	if types.Identical(from, to) {
		return true
	}
	if ok, handled := c.refCoerce(e, from, to, ctx); handled {
		return ok
	}
	if !types.IsNumeric(from) || !types.IsNumeric(to) {
```

- [ ] **Step 11: The base constructor rule in the prologue**

Edit: `internal/wasbas/sema/members.go`
Old:
```go
func (c *checker) prologue(p *Proc) {
	switch p.Role {
	case RoleInit:
		if ci := c.prog.ClassInfo[classOf(p.Owner)]; ci != nil {
			c.checkInits(ci.Inits)
		}
	}
}
```
New:
```go
func (c *checker) prologue(p *Proc) {
	switch p.Role {
	case RoleInit:
		if ci := c.prog.ClassInfo[classOf(p.Owner)]; ci != nil {
			c.checkInits(ci.Inits)
		}
	case RoleCtor:
		c.baseCall(p)
	}
}
```

- [ ] **Step 12: Run the tests and watch them pass**

```bash
go test ./internal/wasbas/sema/ -run '(?i)(TestExpect|TestObjectInfo)' -count=1
```
Expected: `ok  aurago/internal/wasbas/sema`.

```bash
go test ./internal/wasbas/sema/ ./internal/wasbas/compiler/ -count=1
```
Expected: both packages `ok`. These tests stay green unchanged:
- TestDeclarationErrors: WB2110@5:11, WB2111@7:9.
- `sema_typedecl.bas`.
- TestStatementErrors.
- TestCallErrors: `n(1)` and `CRLF(1)` WB2107, `x 1` WB2004.
- TestIndex: TYPE field refs still come from Info.Fields.
- TestModules: module-qualified names bypass objectExpr.
- `p4a_classes.bas`.

If one fails, fix it inside this task.

```bash
gofmt -l internal/wasbas/sema
```
Expected: no output.

- [ ] **Step 13: Check the graph and commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
```
Expected: the changes are limited to `internal/wasbas/sema` and `internal/wasbas/testdata/sema`, with neither `partial: true` nor `truncated: true`. Re-run it if either flag appears.

```bash
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): member access, constructors, overload binder and user operators in sema" -- internal/wasbas/sema/args.go internal/wasbas/sema/access.go internal/wasbas/sema/objects.go internal/wasbas/sema/objects_test.go internal/wasbas/sema/calls.go internal/wasbas/sema/stmts.go internal/wasbas/sema/expr.go internal/wasbas/sema/convert.go internal/wasbas/sema/members.go internal/wasbas/testdata/sema/p4a_members.bas
```
Expected: one commit with exactly these ten paths.

### Task B4: Module overloads, named arguments, Is, TypeOf, casts and enum operators

B4 finishes the call side of P4a-17 to P4a-19 and adds section 4.7 and the enum operators from 4.6:
- module procedures go through the B3 binder whenever they have overloads, named arguments, a `ParamArray` or a target-typed argument; a single procedure called with plain positional arguments keeps the P1 `userCall` path;
- builtins reject named arguments (WB2126), and `CInt`, `CLng`, `CSng` and `CDbl` accept an enum value;
- `casts.go` checks `Is`/`IsNot` (WB2131), `TypeOf … Is` (WB2131, WB2202) and `DirectCast`/`TryCast`/`CType` (WB2132);
- two values of the same enum compare (which also makes `Select Case` work), and enums concatenate and print.

**Files:**
- Create: `internal/wasbas/sema/casts.go`
- Create: `internal/wasbas/sema/casts_test.go`
- Create: `internal/wasbas/testdata/sema/p4a_calls.bas`
- Modify: `internal/wasbas/sema/args.go` (adds `procCall`, `plainArgs`, `hasParamArray`)
- Modify: `internal/wasbas/sema/calls.go` (two hooks: `call`, `builtinCall`)
- Modify: `internal/wasbas/sema/expr.go` (`concatable`, `binaryTypes`)
- Test: `TestExpect` (`p4a_calls.bas`), `TestCastInfo`

- [ ] **Step 1: Write the expectation program and the Go test**

File: `internal/wasbas/testdata/sema/p4a_calls.bas`
```basic
' P4a calls: overloads, named arguments, ParamArray, Is and casts
Sub Show(a As Integer, b As Double)
End Sub
Sub Show(a As Double, b As Integer)
End Sub
Sub Show(a As Double, b As Integer) ' expect: WB2125 @6:5
End Sub
Sub Total(ParamArray xs() As Integer, last As Integer) ' expect: WB2128 @8:22
End Sub
Function Pick(x As Integer, Optional y As Integer = 2) As Integer
    Return x + y
End Function
Show 1, 2 ' expect: WB2124 @13:1
Print Pick(1, z:=3) ' expect: WB2126 @14:15
Print Pick(1, x:=3) ' expect: WB2127 @15:15
Class Node
End Class
Class Leaf
    Inherits Node
End Class
Dim n As Node = New Leaf()
Dim i As Integer = 3
Print n Is Nothing
Print i Is Nothing ' expect: WB2131 @24:9
Dim f As Leaf = DirectCast(n, Leaf)
Dim s As String = CType(n, String) ' expect: WB2132 @26:25
```

File: `internal/wasbas/sema/casts_test.go`
```go
package sema

import (
	"testing"

	"aurago/internal/wasbas/ast"
)

// TestCastInfo checks the conversions recorded for CInt and CType on enums
// and numbers, enum comparisons, Select Case and Print on an enum, and the
// folding of a constant CType.
func TestCastInfo(t *testing.T) {
	k := checkText(t, "Enum Color\n    Red\n    Green\nEnd Enum\nDim c As Color = Color.Green\n"+
		"Dim n As Integer = CInt(c)\nDim d As Double = CType(c, Double)\nDim back As Color = CType(n, Color)\n"+
		"Dim k As Integer = CType(3.75, Integer)\nIf c = Color.Red Then Print c & \"!\"\n"+
		"Select Case c\nCase Color.Red\n    Print c\nEnd Select\n")
	k.mustClean(t)
	info := k.res.Info
	if got := typeName(info.Convert[initOf(k.file, 2).(*ast.CallExpr).Args[0]]); got != "Integer" {
		t.Errorf("CInt(c) converts c to %s, want Integer", got)
	}
	if got := typeName(info.Convert[initOf(k.file, 3).(*ast.CastExpr).X]); got != "Double" {
		t.Errorf("CType(c, Double) converts c to %s, want Double", got)
	}
	if got := typeName(info.Convert[initOf(k.file, 4).(*ast.CastExpr).X]); got != "Color" {
		t.Errorf("CType(n, Color) converts n to %s, want Color", got)
	}
	if v, ok := info.Consts[initOf(k.file, 5)]; !ok || v.I != 4 || typeName(v.Type) != "Integer" {
		t.Errorf("CType(3.75, Integer) folds to %+v (%v), want Integer 4", v, ok)
	}
}
```

- [ ] **Step 2: Run them and watch them fail**

```bash
go test ./internal/wasbas/sema/ -run '(?i)(TestExpect|TestCastInfo)' -count=1
```
Expected: FAIL. `p4a_calls.bas` reports internal errors ("no checker for *ast.IsExpr", "*ast.CastExpr") and is missing WB2124, WB2127, WB2131 and WB2132. `TestCastInfo` fails with unexpected errors. The package still compiles.

- [ ] **Step 3: Impact of the functions this task edits**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "call" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "builtinCall" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "concatable" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "binaryTypes" --direction upstream --repo .
```
Expected: a risk level and a caller list for each symbol.
- HIGH/CRITICAL: stop and report the callers.
- UNKNOWN: confirm with `git grep -n "c\.call(\|builtinCall(\|concatable(\|binaryTypes(" -- internal/wasbas/sema`, then go on.

Every edit is additive. Old programs never reach the new branches: no enums, no named arguments, no overload sets.

- [ ] **Step 4: Create casts.go**

File: `internal/wasbas/sema/casts.go`
```go
package sema

import (
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/builtins"
	"aurago/internal/wasbas/types"
)

func init() { exprHandlers = append(exprHandlers, (*checker).castNode) }

// castNode checks the reference tests and casts of section 4.7: a Is b,
// TypeOf x Is T, DirectCast, TryCast and CType.
func (c *checker) castNode(e ast.Expr) (types.Type, bool) {
	switch e := e.(type) {
	case *ast.IsExpr:
		return c.isExpr(e), true
	case *ast.TypeOfExpr:
		return c.typeOfExpr(e), true
	case *ast.CastExpr:
		return c.castExpr(e), true
	}
	return nil, false
}

// objectType reports a class or interface type.
func objectType(t types.Type) bool {
	switch t.(type) {
	case *types.ClassType, *types.InterfaceType:
		return true
	}
	return false
}

// isExpr checks "a Is b" and "a IsNot b": reference equality of class,
// interface or function values, or Nothing (WB2131 at the operator).
func (c *checker) isExpr(e *ast.IsExpr) types.Type {
	lt, rt := c.expr(e.X), c.expr(e.Y)
	if lt == nil || rt == nil {
		return nil
	}
	op := "Is"
	if e.Not {
		op = "IsNot"
	}
	for _, t := range []types.Type{lt, rt} {
		if !types.IsRef(t) {
			c.report("WB2131", e.OpSpan, "op", op, "type", t.String())
			return nil
		}
	}
	return types.TBoolean
}

// typeOfExpr checks "TypeOf x Is T". x must be a class or interface value or
// Nothing (WB2131 at x), and T a class or interface (WB2202 at T).
// resolveType records T in Info.TypeRefs. At run time the result is False
// for Nothing.
func (c *checker) typeOfExpr(e *ast.TypeOfExpr) types.Type {
	xt := c.expr(e.X)
	tt := c.resolveType(e.Type)
	if xt == nil || tt == nil {
		return nil
	}
	if !objectType(xt) && xt.Kind() != types.Nothing {
		c.report("WB2131", e.X.Span(), "op", "TypeOf", "type", xt.String())
		return nil
	}
	if !objectType(tt) {
		c.report("WB2202", e.Type.S, "name", tt.String())
		return nil
	}
	return types.TBoolean
}

// castExpr checks DirectCast, TryCast and CType and returns the target type.
// An invalid cast is WB2132 at the operand.
func (c *checker) castExpr(e *ast.CastExpr) types.Type {
	xt := c.expr(e.X)
	to := c.resolveType(e.Type)
	if xt == nil || to == nil {
		return nil
	}
	if !c.castOK(e, xt, to) {
		c.report("WB2132", e.X.Span(), "cast", e.Kind.Title(), "from", xt.String(), "to", to.String())
		return nil
	}
	return to
}

// castOK applies section 4.7.
//   - Casting to the same type is always allowed; a constant stays constant.
//   - A class or interface target accepts Nothing (Convert to the target) or a
//     related class or interface value; lowering checks downcasts from the
//     CastExpr itself.
//   - TryCast allows nothing else.
//   - An enum target accepts an Integer, through DirectCast or CType; the value
//     is not checked.
//   - CType to a numeric type accepts a number, a Boolean or an enum, like the
//     C* functions.
//
// The enum and numeric casts record Info.Convert on the operand and fold
// constants.
func (c *checker) castOK(e *ast.CastExpr, xt, to types.Type) bool {
	switch {
	case types.Identical(xt, to):
		if v, ok := c.info.Consts[e.X]; ok {
			c.info.Consts[e] = v
		}
		return true
	case objectType(to):
		if xt.Kind() == types.Nothing {
			c.info.Convert[e.X] = to
			return true
		}
		return objectType(xt) && castRelated(xt, to)
	case e.Kind == ast.CastTry:
		return false
	case to.Kind() == types.Enum:
		if !types.Identical(xt, types.TInteger) {
			return false
		}
	case types.IsNumeric(to) && e.Kind == ast.CastCType:
		if !types.IsNumeric(xt) && xt.Kind() != types.Boolean && xt.Kind() != types.Enum {
			return false
		}
	default:
		return false
	}
	c.info.Convert[e.X] = to
	c.foldCast(e, to)
	return true
}

// castRelated reports whether a reference cast can succeed. Two classes must
// lie on one inheritance line; with an interface on either side, the cast may
// match at run time.
func castRelated(from, to types.Type) bool {
	fc, okF := from.(*types.ClassType)
	tc, okT := to.(*types.ClassType)
	if !okF || !okT {
		return true
	}
	return fc.DerivesFrom(tc) || tc.DerivesFrom(fc)
}

// foldCast folds an enum or numeric cast of a constant operand. Overflow is
// WB2113, as in the binary operators.
func (c *checker) foldCast(e *ast.CastExpr, to types.Type) {
	v, ok := c.info.Consts[e.X]
	if !ok {
		return
	}
	if v.Type != nil && v.Type.Kind() == types.Enum {
		v = types.ConstValue{Type: types.TInteger, I: v.I}
	}
	if to.Kind() == types.Enum {
		c.info.Consts[e] = types.ConstValue{Type: to, I: v.I}
		return
	}
	nv, err := types.Convert(v, to)
	if err != nil {
		c.foldError(e, err, to)
		return
	}
	c.info.Consts[e] = nv
}

// namedBuiltinArgs reports WB2126 for each named argument of a builtin call,
// because builtins take positional arguments only (P4a-18). It then checks
// the argument values. The result is true when any argument was named.
func (c *checker) namedBuiltinArgs(name *ast.Ident, args []ast.Expr) bool {
	found := false
	for _, x := range args {
		if na, ok := x.(*ast.NamedArg); ok && na.Name != nil {
			c.report("WB2126", na.Name.S, "proc", name.Name, "name", na.Name.Name)
			found = true
		}
	}
	if found {
		c.exprs(args)
	}
	return found
}

// enumArgs lets CInt, CLng, CSng and CDbl take an enum value (section 4.6).
// The argument is converted to Integer first, and overload resolution sees
// Integer.
func (c *checker) enumArgs(b *builtins.Builtin, args []ast.Expr, ts []types.Type) {
	switch strings.ToUpper(b.Name) {
	case "CINT", "CLNG", "CSNG", "CDBL":
	default:
		return
	}
	for i, t := range ts {
		if t != nil && t.Kind() == types.Enum {
			c.info.Convert[args[i]] = types.TInteger
			ts[i] = types.TInteger
		}
	}
}
```

Run `gofmt -l internal/wasbas/sema` after this step. If gofmt rewrites the list in the `castOK` doc comment, keep its form.

- [ ] **Step 5: Route module procedures through the binder**

Edit: `internal/wasbas/sema/args.go`
Old:
```go
// methodCall binds a call of the methods ms (the accessible overloads of one
// name) at name.
func (c *checker) methodCall(name *ast.Ident, ms []*types.Member, args []ast.Expr) *Call {
```
New:
```go
// procCall binds a call of the module procedure sym (P4a-17 to P4a-19). A
// single procedure called with plain positional arguments keeps the P1
// userCall path. Overloads, named arguments, a ParamArray and target-typed
// arguments go through bindCall. Info.Uses of the name ends up at the chosen
// overload's symbol.
func (c *checker) procCall(name *ast.Ident, sym *Symbol, args []ast.Expr) *Call {
	procs := sym.Overloads
	if len(procs) == 0 {
		procs = []*Proc{sym.Proc}
	}
	if len(procs) == 1 && plainArgs(args) && !hasParamArray(procs[0].Sig) {
		return c.userCall(name, procs[0], args)
	}
	cands := make([]candidate, len(procs))
	for i, p := range procs {
		cands[i] = candidate{proc: p, sig: p.Sig}
	}
	res := c.bindCall(name, cands, args)
	if res != nil && res.Proc != nil && res.Proc.Sym != nil {
		c.info.Uses[name] = res.Proc.Sym
	}
	return res
}

// plainArgs reports positional arguments without array literals or lambdas.
func plainArgs(args []ast.Expr) bool {
	for _, x := range args {
		if _, named := x.(*ast.NamedArg); named || targetTyped(x) {
			return false
		}
	}
	return true
}

// hasParamArray reports a signature whose last parameter is a ParamArray.
func hasParamArray(sig *types.Signature) bool {
	return sig != nil && len(sig.Params) > 0 && sig.Params[len(sig.Params)-1].ParamArray
}

// methodCall binds a call of the methods ms (the accessible overloads of one
// name) at name.
func (c *checker) methodCall(name *ast.Ident, ms []*types.Member, args []ast.Expr) *Call {
```

- [ ] **Step 6: Hook calls.go**

Edit: `internal/wasbas/sema/calls.go`
Old:
```go
	case sym.Kind == SymProc:
		res = c.userCall(name, sym.Proc, args)
```
New:
```go
	case sym.Kind == SymProc:
		res = c.procCall(name, sym, args)
```

Edit: `internal/wasbas/sema/calls.go`
Old:
```go
func (c *checker) builtinCall(name *ast.Ident, b *builtins.Builtin, args []ast.Expr) *Call {
	argTypes := make([]types.Type, len(args))
```
New:
```go
func (c *checker) builtinCall(name *ast.Ident, b *builtins.Builtin, args []ast.Expr) *Call {
	if c.namedBuiltinArgs(name, args) {
		return nil
	}
	argTypes := make([]types.Type, len(args))
```

Edit: `internal/wasbas/sema/calls.go`
Old:
```go
	if !ok {
		return nil
	}
	o, status := resolveOverload(b, args, argTypes)
```
New:
```go
	if !ok {
		return nil
	}
	c.enumArgs(b, args, argTypes)
	o, status := resolveOverload(b, args, argTypes)
```

- [ ] **Step 7: Enum comparisons, concatenation and Print**

Edit: `internal/wasbas/sema/expr.go`
Old:
```go
func concatable(t types.Type) bool {
	return types.IsNumeric(t) || t.Kind() == types.Boolean || t.Kind() == types.String
}
```
New:
```go
// concatable reports the types that '&' and Print format: numbers, Booleans,
// strings and enums (shown as their number, section 4.6).
func concatable(t types.Type) bool {
	return types.IsNumeric(t) || t.Kind() == types.Boolean || t.Kind() == types.String || t.Kind() == types.Enum
}
```

Edit: `internal/wasbas/sema/expr.go`
Old:
```go
		if lk == rk && (lk == types.String || lk == types.Boolean) {
			return l, types.TBoolean, true
		}
```
New:
```go
		if lk == rk && (lk == types.String || lk == types.Boolean) {
			return l, types.TBoolean, true
		}
		if lk == types.Enum && types.Identical(l, r) {
			return l, types.TBoolean, true
		}
```

`caseValue` uses `binaryTypes`, so `Select Case` on an enum works with no further edit. A comparison of two enum constants is not folded: `types.FoldBinary` returns `ErrMismatch` for enums, and `foldError` ignores that error.

- [ ] **Step 8: Run the tests, vet and format check**

```bash
go test ./internal/wasbas/sema/ -run '(?i)(TestExpect|TestCastInfo|TestCall|TestCoverage)' -count=1
go test ./internal/wasbas/sema/ -count=1
go vet ./internal/wasbas/sema/
gofmt -l internal/wasbas/sema
```
Expected: PASS for both test runs. vet is silent and gofmt lists nothing. `TestCallErrors` stays green because single procedures keep `userCall`.

If an earlier expectation file (`p4a_classes.bas`, `p4a_members.bas`) or a pinned test fails, fix it in this task.

- [ ] **Step 9: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): module overloads, named arguments, Is, TypeOf, casts and enum operators" -- internal/wasbas/sema/casts.go internal/wasbas/sema/casts_test.go internal/wasbas/testdata/sema/p4a_calls.bas internal/wasbas/sema/args.go internal/wasbas/sema/calls.go internal/wasbas/sema/expr.go
```
Expected: detect-changes lists only these files; partial or UNKNOWN is expected for WasBas. The script prints the new commit.

### Task B5: For Each, array literals, array results and index kinds

B5 covers:
- P4a-20: array literals, target-typed from a declared type, an assignment target, a parameter or a function result, with the dominant type otherwise (WB2130); dynamic arrays declared `T()` or inferred; whole-array assignment to dynamic arrays and function results.
- P4a-21: `For Each` over arrays and over `Count`/`Default Item` collections (WB2129), with `Info.ForEach`.
- `ReDim`/`Erase` on array fields.
- The editor index: class, interface, enum, field, method and property kinds, member containers, and implicit TYPE field references.

**Files:**
- Create: `internal/wasbas/sema/literals.go`
- Create: `internal/wasbas/sema/foreach.go`
- Create: `internal/wasbas/sema/index_test.go`
- Create: `internal/wasbas/testdata/sema/p4a_stmts.bas`
- Modify: `internal/wasbas/sema/decls.go` (`dimVar` rewrite; `reDim`/`erase` hooks)
- Modify: `internal/wasbas/sema/stmts.go` (`targetName`, `assign`, `returnStmt`)
- Modify: `internal/wasbas/sema/flow.go` (`bodies`)
- Modify: `internal/wasbas/sema/index.go` (kinds, containers, refs)
- Test: `TestExpect` (`p4a_stmts.bas`), `TestIndexClasses`, pinned `TestIndex`, `TestStatementErrors`

- [ ] **Step 1: Write the expectation program and the index test**

File: `internal/wasbas/testdata/sema/p4a_stmts.bas`
```basic
' P4a statements: For Each and array literals
Dim nums() As Integer = {1, 2, 3}
Dim total As Integer
For Each n In nums
    total += n
Next
For Each ch In "abc" ' expect: WB2129 @7:16
Next
Dim mixed = {1, "two"} ' expect: WB2130 @9:13
Dim none = {} ' expect: WB2130 @10:12
Print total
Function Pair() As Integer()
    Return {4, 5}
End Function
Class Evens
    ReadOnly Property Count As Integer
        Get
            Return 3
        End Get
    End Property
    Default ReadOnly Property Item(i As Integer) As Integer
        Get
            Return i * 2
        End Get
    End Property
End Class
Dim bag As Evens = New Evens()
For Each v As Double In bag
    Print v
Next v
nums = Pair()
For Each n In nums
    total += n
Next
```
Lines 12–34 must stay free of errors. They cover:
- an array result with a target-typed `Return`;
- a collection walked with a converting `As Double` variable;
- whole-array assignment to a dynamic array;
- a second loop that declares `n` again after the first loop's scope has closed.

File: `internal/wasbas/sema/index_test.go`
```go
package sema

import (
	"fmt"
	"sort"
	"strings"
	"testing"
)

// TestIndexClasses checks the index kinds and containers of a class with a
// field, a method and a property, and the references to its members.
func TestIndexClasses(t *testing.T) {
	k := checkText(t, "Class Counter\n    Private n As Integer\n    Sub Add(d As Integer)\n        n += d\n    End Sub\n"+
		"    ReadOnly Property Total As Integer\n        Get\n            Return n\n        End Get\n    End Property\n"+
		"End Class\nDim c As Counter = New Counter()\nc.Add(2)\nPrint c.Total\n")
	k.mustClean(t)
	ix := k.res.Index
	name := func(id int) string {
		if id < 0 || id >= len(ix.Decls) {
			return "-"
		}
		return ix.Decls[id].Name
	}
	var decls []string
	for _, d := range ix.Decls {
		decls = append(decls, fmt.Sprintf("%s %s %q @%d:%d in %s", d.Kind, d.Name, d.Type, d.Span.Start.Line, d.Span.Start.Col, name(d.Container)))
	}
	want := []string{
		`class Counter "Counter" @1:7 in -`,
		`field n "Integer" @2:13 in Counter`,
		`method Add "Sub(Integer)" @3:9 in Counter`,
		`parameter d "Integer" @3:13 in Add`,
		`property Total "Integer" @6:23 in Counter`,
		`variable c "Counter" @12:5 in -`,
	}
	sort.Strings(decls)
	sort.Strings(want)
	if got, w := strings.Join(decls, "\n"), strings.Join(want, "\n"); got != w {
		t.Errorf("decls =\n%s\nwant\n%s", got, w)
	}
	var refs []string
	for _, r := range ix.Refs {
		refs = append(refs, fmt.Sprintf("%s@%d:%d", name(r.Decl), r.Span.Start.Line, r.Span.Start.Col))
	}
	if got := strings.Join(refs, " "); got != "n@4:9 d@4:14 n@8:20 Counter@12:10 Counter@12:24 c@13:1 Add@13:3 c@14:7 Total@14:9" {
		t.Errorf("refs = %s", got)
	}
}
```
The test compares sorted declarations by name, so it does not depend on symbol order.

- [ ] **Step 2: Run them and watch them fail**

```bash
go test ./internal/wasbas/sema/ -run '(?i)(TestExpect|TestIndexClasses)' -count=1
```
Expected: FAIL.
- `p4a_stmts.bas` reports WB4001 "Array initializer" at 2:25 and internal errors for `*ast.ArrayLit` and `*ast.ForEachStmt`.
- `TestIndexClasses` lists `type Counter` and no members.

- [ ] **Step 3: Impact of the functions this task edits**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "dimVar" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "reDim" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "erase" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "targetName" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "assign" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "returnStmt" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "bodies" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "indexKind" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "buildIndex" --direction upstream --repo .
```
Expected: a risk level and a caller list for each symbol.
- HIGH/CRITICAL: stop and report the callers.
- UNKNOWN: confirm with `git grep -n "dimVar(\|reDim(\|erase(\|targetName(\|c\.assign(\|returnStmt(\|bodies(\|indexKind(\|buildIndex(" -- internal/wasbas/sema`, then go on.

Behaviour for P1–P3 programs stays the same:
- `exprWant` falls back to `expr` for every non-literal;
- fixed arrays and array parameters still give WB4001 on whole-array assignment;
- the new index kinds only apply to new declarations.

- [ ] **Step 4: Create literals.go**

File: `internal/wasbas/sema/literals.go`
```go
package sema

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/types"
)

func init() {
	exprHandlers = append(exprHandlers, (*checker).literalNode)
	wantHandlers = append(wantHandlers, (*checker).literalWant)
}

// literalWant types an array literal from a one-dimensional array target
// (P4a-20) and checks every element against the target's element type. Any
// other target leaves the literal to its natural type.
func (c *checker) literalWant(e ast.Expr, want types.Type) (types.Type, bool) {
	lit, ok := e.(*ast.ArrayLit)
	if !ok {
		return nil, false
	}
	at, ok := want.(*types.ArrayType)
	if !ok || at.Rank != 1 {
		return nil, false
	}
	good := true
	for _, x := range lit.Elems {
		t := c.exprWant(x, at.Elem)
		if t == nil || !c.coerce(x, t, at.Elem, ctxAssign) {
			good = false
		}
	}
	if !good {
		return nil, true
	}
	return want, true
}

// literalNode types an array literal without a target.
func (c *checker) literalNode(e ast.Expr) (types.Type, bool) {
	lit, ok := e.(*ast.ArrayLit)
	if !ok {
		return nil, false
	}
	return c.literalNatural(lit), true
}

// literalNatural gives a target-less literal the dominant type of its
// elements, as a 0-based one-dimensional array. With no dominant type, and
// for {} (which needs a target), it reports WB2130 at the brace. Each element
// is converted to the element type.
func (c *checker) literalNatural(lit *ast.ArrayLit) types.Type {
	ts := make([]types.Type, len(lit.Elems))
	good := true
	for i, x := range lit.Elems {
		if ts[i] = c.expr(x); ts[i] == nil {
			good = false
		}
	}
	if !good {
		return nil
	}
	elem := dominantType(ts)
	if elem == nil {
		c.report("WB2130", lit.S)
		return nil
	}
	for i, x := range lit.Elems {
		c.coerce(x, ts[i], elem, ctxAssign)
	}
	return types.NewArray(elem, 1)
}

// dominantType gives the element type of a literal: the widest type when all
// elements are numeric, otherwise the type that all elements share (String,
// Boolean, one enum, one class or one TYPE). It is nil for no elements,
// mixed types, Nothing and nested arrays.
func dominantType(ts []types.Type) types.Type {
	if len(ts) == 0 {
		return nil
	}
	first := ts[0]
	if types.IsNumeric(first) {
		p := first
		for _, t := range ts[1:] {
			if !types.IsNumeric(t) {
				return nil
			}
			p = types.Promote(p, t)
		}
		return p
	}
	for _, t := range ts[1:] {
		if !types.Identical(t, first) {
			return nil
		}
	}
	if _, isArray := first.(*types.ArrayType); isArray || first.Kind() == types.Nothing {
		return nil
	}
	return first
}

// inferVar types "Dim name[()] = init" from the initializer. Nothing has no
// type (WB2009). "Dim a() = x" needs an array of that rank (WB2104
// otherwise).
func (c *checker) inferVar(v *ast.DimVar, it types.Type) types.Type {
	if it.Kind() == types.Nothing {
		c.report("WB2009", v.Name.S, "name", v.Name.Name)
		return nil
	}
	if at, ok := it.(*types.ArrayType); v.Rank > 0 && (!ok || at.Rank != v.Rank) {
		c.mismatch(v.Init.Span(), it, types.NewArray(it, v.Rank), ctxAssign)
		return nil
	}
	return it
}

// wholeArrayTarget reports a symbol that a whole array may be assigned to
// (P4a-20): a dynamic array variable or a function result. Fixed arrays and
// array parameters may not.
func wholeArrayTarget(sym *Symbol) bool {
	return sym.Kind == SymResult || (sym.Kind == SymVar && sym.Dynamic)
}

// arrayVar resolves the array named by a ReDim or Erase item. It may be an
// array variable or parameter, or an array field of the current class or
// TYPE. A field goes through expr, so Info.Members records the implicit Me
// (WB2209 in a Shared member). Anything else is WB2107. It marks the array
// Written and returns nil after an error.
func (c *checker) arrayVar(id *ast.Ident) (*Symbol, *types.ArrayType) {
	sym := c.resolve(id)
	if sym == nil || sym.Type == nil {
		return nil, nil
	}
	field := sym.Kind == SymMember && sym.Member != nil && sym.Member.Kind == types.MemberField
	at, isArray := sym.Type.(*types.ArrayType)
	if !isArray || (!field && sym.Kind != SymVar && sym.Kind != SymParam) {
		c.report("WB2107", id.S, "name", id.Name)
		return nil, nil
	}
	if field && c.expr(id) == nil {
		return nil, nil
	}
	sym.Written = true
	return sym, at
}
```

- [ ] **Step 5: Create foreach.go**

File: `internal/wasbas/sema/foreach.go`
```go
package sema

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/types"
)

func init() { stmtHandlers = append(stmtHandlers, (*checker).forEachNode) }

func (c *checker) forEachNode(s ast.Stmt) bool {
	fe, ok := s.(*ast.ForEachStmt)
	if !ok {
		return false
	}
	c.forEach(fe)
	return true
}

// forEach checks "For Each x [As T] In e … Next [x]" (P4a-21).
//   - The source is checked before the loop variable is bound.
//   - The variable lives in a scope of the loop, so a new one is visible in
//     the body only.
//   - Info.ForEach is recorded when both the source and the variable are valid.
//   - The element converts to the variable's type like an assignment (WB2104).
func (c *checker) forEach(s *ast.ForEachStmt) {
	fi := c.forEachSource(s)
	c.openScope(s.S)
	if s.Var != nil {
		var elem types.Type
		if fi != nil {
			elem = fi.Elem
		}
		sym := c.forEachVar(s, elem)
		if sym != nil {
			c.nextVar(s, sym)
		}
		if fi != nil && sym != nil && !bad(sym.Type) && c.convertResult(s.Var.S, elem, sym.Type) {
			fi.Var = sym
			if !types.Identical(elem, sym.Type) {
				fi.Conv = sym.Type
			}
			c.info.ForEach[s] = fi
		}
	}
	c.block(s.Body, s.S)
	c.closeScope()
}

// forEachSource checks the In expression. An array of any rank walks its
// elements. A class or TYPE needs Count and a Default Item(Integer)
// property. Anything else is WB2129 at the expression.
func (c *checker) forEachSource(s *ast.ForEachStmt) *ForEachInfo {
	t := c.expr(s.In)
	if t == nil {
		return nil
	}
	if at, ok := t.(*types.ArrayType); ok {
		return &ForEachInfo{Elem: at.Elem, Array: at}
	}
	if fi := c.collection(s.In, t); fi != nil {
		return fi
	}
	c.report("WB2129", s.In.Span(), "type", t.String())
	return nil
}

// collection finds the Default property Item(Integer) of a class or TYPE and
// an Integer Count. Count is either a field or auto-property (CountField) or
// a parameterless property with Get (Count). Both calls take the In
// expression as receiver. Item's argument is nil because lowering passes the
// loop index.
func (c *checker) collection(in ast.Expr, t types.Type) *ForEachInfo {
	switch t.(type) {
	case *types.ClassType, *types.StructType:
	default:
		return nil
	}
	item := types.DefaultProperty(t)
	if item == nil || !indexedByInteger(item) || !c.accessible(item) {
		return nil
	}
	info := c.prog.Members[item]
	if info == nil || info.Get == nil {
		return nil
	}
	r := recvInfo{x: in, t: t}
	fi := &ForEachInfo{Elem: item.Type}
	fi.Item = &Call{Kind: CallMethod, Proc: info.Get, Member: item, Args: []ast.Expr{nil},
		Defaults: []*types.ConstValue{nil}, ByRefOut: []bool{false}, Result: item.Type}
	receiverOf(fi.Item, item, r)
	for _, m := range memberList(t, "Count") {
		if !c.accessible(m) || !types.Identical(m.Type, types.TInteger) {
			continue
		}
		if m.Kind == types.MemberField || m.Auto {
			fi.CountField = m
			return fi
		}
		if m.Kind != types.MemberProperty || !m.HasGet || (m.Sig != nil && len(m.Sig.Params) > 0) {
			continue
		}
		if get := c.prog.Members[m]; get != nil && get.Get != nil {
			fi.Count = &Call{Kind: CallMethod, Proc: get.Get, Member: m, Result: m.Type}
			receiverOf(fi.Count, m, r)
			return fi
		}
	}
	return nil
}

// indexedByInteger reports a readable property with one Integer parameter.
func indexedByInteger(m *types.Member) bool {
	return m.Kind == types.MemberProperty && m.HasGet && m.Sig != nil &&
		len(m.Sig.Params) == 1 && types.Identical(m.Sig.Params[0].Type, types.TInteger)
}

// forEachVar binds the loop variable. With As T, or when the name is not
// declared, it declares a new local of type T or of the element type (nil
// after an error). Otherwise it uses the existing variable, parameter or
// result variable, and reports WB2003 for any other symbol.
func (c *checker) forEachVar(s *ast.ForEachStmt, elem types.Type) *Symbol {
	if s.Type == nil && c.lookupIdent(s.Var) != nil {
		sym := c.resolve(s.Var)
		if sym == nil {
			return nil
		}
		if sym.Kind != SymVar && sym.Kind != SymParam && sym.Kind != SymResult {
			c.report("WB2003", s.Var.S, "name", s.Var.Name)
			return nil
		}
		sym.Written = true
		c.use(sym)
		c.record(s.Var, sym.Type)
		return sym
	}
	t := elem
	if s.Type != nil {
		t = c.resolveType(s.Type)
	}
	_, isArray := t.(*types.ArrayType)
	sym := c.declareVar(s.Var, t, StorageLocal, isArray)
	sym.Written = true
	c.use(sym)
	c.record(s.Var, t)
	return sym
}

// nextVar records the Next identifier as a use of the loop variable. The
// parser reported a mismatch (WB1015).
func (c *checker) nextVar(s *ast.ForEachStmt, sym *Symbol) {
	n := s.NextVar
	if n == nil || fold(n.Name) != fold(s.Var.Name) {
		return
	}
	c.info.Uses[n] = sym
	if sym.Kind == SymResult {
		c.info.Results[n] = sym.Proc
	}
}
```
As in Step 4 of B4, keep gofmt's form of the list in the `forEach` doc comment.

- [ ] **Step 6: Rewrite dimVar and hook ReDim and Erase**

Edit: `internal/wasbas/sema/decls.go`
Old:
```go
// dimVar declares one variable (P0-7). A Dim at the top level outside any block
// declares a global; Static gives static storage; everything else is local.
func (c *checker) dimVar(v *ast.DimVar, static bool) *Symbol {
	var elem types.Type
	if v.Type != nil {
		elem = c.resolveType(v.Type)
	}
	for _, b := range v.Dims {
		c.bound(b.Lower, static)
		c.bound(b.Upper, static)
	}
	var it types.Type
	if v.Init != nil {
		it = c.expr(v.Init)
		if v.Rank > 0 {
			c.report("WB4001", v.Init.Span(), "feature", "Array initializer")
			it = nil
		}
	}
	switch {
	case v.Type == nil && v.Init == nil:
		c.report("WB2009", v.Name.S, "name", v.Name.Name)
	case v.Type == nil && it != nil:
		if _, isArray := it.(*types.ArrayType); isArray {
			c.report("WB4001", v.Init.Span(), "feature", "Array assignment")
		} else {
			elem = it
		}
	case elem != nil && it != nil:
		c.coerce(v.Init, it, elem, ctxAssign)
	}
	vt := elem
	if v.Rank > 0 && elem != nil {
		vt = types.NewArray(elem, v.Rank)
	}
	storage := StorageLocal
	switch {
	case static:
		storage = StorageStatic
	case c.proc == c.prog.Main && c.scope == c.global:
		storage = StorageGlobal
	}
	sym := c.declareVar(v.Name, vt, storage, v.Dynamic)
	if static && v.Init != nil && it != nil && elem != nil {
		c.staticInit(sym, v.Init, elem)
	}
	return sym
}
```
New:
```go
// dimVar declares one variable (P0-7). A Dim at the top level outside any block
// declares a global; Static gives static storage; everything else is local.
// The initializer is checked against the declared type, so an array literal
// takes its element type from it (P4a-20); a fixed array still has no
// initializer. An array without bounds is dynamic, whether declared "T()" or
// inferred from an array initializer.
func (c *checker) dimVar(v *ast.DimVar, static bool) *Symbol {
	var elem types.Type
	if v.Type != nil {
		elem = c.resolveType(v.Type)
	}
	for _, b := range v.Dims {
		c.bound(b.Lower, static)
		c.bound(b.Upper, static)
	}
	vt := elem
	if v.Rank > 0 && elem != nil {
		vt = types.NewArray(elem, v.Rank)
	}
	var it types.Type
	if v.Init != nil {
		it = c.exprWant(v.Init, vt)
		if v.Rank > 0 && !v.Dynamic {
			c.report("WB4001", v.Init.Span(), "feature", "Array initializer")
			it = nil
		}
	}
	switch {
	case v.Type == nil && v.Init == nil:
		c.report("WB2009", v.Name.S, "name", v.Name.Name)
	case v.Type == nil && it != nil:
		vt = c.inferVar(v, it)
	case vt != nil && it != nil:
		c.coerce(v.Init, it, vt, ctxAssign)
	}
	_, isArray := vt.(*types.ArrayType)
	storage := StorageLocal
	switch {
	case static:
		storage = StorageStatic
	case c.proc == c.prog.Main && c.scope == c.global:
		storage = StorageGlobal
	}
	sym := c.declareVar(v.Name, vt, storage, v.Dynamic || (isArray && len(v.Dims) == 0))
	if static && v.Init != nil && it != nil && vt != nil {
		c.staticInit(sym, v.Init, vt)
	}
	return sym
}
```

Edit: `internal/wasbas/sema/decls.go`
Old:
```go
		sym := c.resolve(it.Name)
		if sym == nil || sym.Type == nil {
			continue
		}
		at, ok := sym.Type.(*types.ArrayType)
		if !ok || (sym.Kind != SymVar && sym.Kind != SymParam) {
			c.report("WB2107", it.Name.S, "name", it.Name.Name)
			continue
		}
		sym.Written = true
		if !sym.Dynamic {
```
New:
```go
		sym, at := c.arrayVar(it.Name)
		if sym == nil {
			continue
		}
		if !sym.Dynamic {
```

Edit: `internal/wasbas/sema/decls.go`
Old:
```go
	for _, id := range s.Names {
		sym := c.resolve(id)
		if sym == nil || sym.Type == nil {
			continue
		}
		if _, ok := sym.Type.(*types.ArrayType); !ok || (sym.Kind != SymVar && sym.Kind != SymParam) {
			c.report("WB2107", id.S, "name", id.Name)
			continue
		}
		sym.Written = true
	}
```
New:
```go
	for _, id := range s.Names {
		c.arrayVar(id)
	}
```
B2's `store` sets `Symbol.Dynamic` on member symbols for dynamic array fields, so `ReDim` on a fixed field still gives WB2116.

- [ ] **Step 7: Whole-array targets and target-typed values in stmts.go**

Edit: `internal/wasbas/sema/stmts.go`
Old:
```go
// targetName checks a bare name as a target: a variable, parameter or result
// variable (P0-18), but not a whole array.
func (c *checker) targetName(id *ast.Ident) (types.Type, *Symbol) {
	sym := c.resolve(id)
	if sym == nil {
		return nil, nil
	}
	if sym.Kind != SymVar && sym.Kind != SymParam && sym.Kind != SymResult {
		c.report("WB2003", id.S, "name", id.Name)
		return nil, nil
	}
	sym.Written = true
	if sym.Type == nil {
		return nil, nil
	}
	if _, isArray := sym.Type.(*types.ArrayType); isArray {
		c.report("WB4001", id.S, "feature", "Array assignment")
		return nil, nil
	}
```
New:
```go
// targetName checks a bare name as a target: a variable, parameter or result
// variable (P0-18). A whole array is a target only when it is dynamic or a
// function result (P4a-20); otherwise it is WB4001.
func (c *checker) targetName(id *ast.Ident) (types.Type, *Symbol) {
	sym := c.resolve(id)
	if sym == nil {
		return nil, nil
	}
	if sym.Kind != SymVar && sym.Kind != SymParam && sym.Kind != SymResult {
		c.report("WB2003", id.S, "name", id.Name)
		return nil, nil
	}
	sym.Written = true
	if sym.Type == nil {
		return nil, nil
	}
	if _, isArray := sym.Type.(*types.ArrayType); isArray && !wholeArrayTarget(sym) {
		c.report("WB4001", id.S, "feature", "Array assignment")
		return nil, nil
	}
```

Edit: `internal/wasbas/sema/stmts.go`
Old:
```go
	c.compound = false
	vt := c.expr(s.Value)
```
New:
```go
	c.compound = false
	vt := c.exprWant(s.Value, tt)
```

Edit: `internal/wasbas/sema/stmts.go`
Old:
```go
	t := c.expr(s.Value)
	res := c.proc.Result
```
New:
```go
	res := c.proc.Result
	var want types.Type
	if res != nil {
		want = res.Type
	}
	t := c.exprWant(s.Value, want)
```
`TestStatementErrors` keeps its pins: `a` there is the fixed `Dim a(3)`, so `a = 1` (6:1) and `Input s, a` (7:10) stay WB4001 with the "'Array assignment' is not supported" text.

- [ ] **Step 8: For Each bodies in flow.go**

Edit: `internal/wasbas/sema/flow.go`
Old:
```go
	case *ast.WhileStmt:
		return [][]ast.Stmt{s.Body}
	}
```
New:
```go
	case *ast.WhileStmt:
		return [][]ast.Stmt{s.Body}
	case *ast.ForEachStmt:
		return [][]ast.Stmt{s.Body}
	}
```

- [ ] **Step 9: Index kinds, member containers and references**

Edit: `internal/wasbas/sema/index.go`
Old:
```go
// IndexDecl is one declaration. Kind is "variable", "constant", "parameter",
// "sub", "function", "type", "field" or "label". Type is types.Type.String()
// and "" for labels. Container is the ID of the enclosing procedure or TYPE,
// or -1 at the top level. Doc may be "" in P1.
```
New:
```go
// IndexDecl is one declaration. Kind is "variable", "constant", "parameter",
// "sub", "function", "type", "class", "interface", "enum", "field", "method",
// "property" or "label". Type is types.Type.String() and "" for labels.
// Container is the ID of the enclosing procedure, member or declared type,
// or -1 at the top level. Doc may be "".
```

Edit: `internal/wasbas/sema/index.go`
Old:
```go
	case SymType:
		return "type"
	case SymLabel:
		return "label"
	}
	return ""
}
```
New:
```go
	case SymType:
		return indexTypeKind(sym.Type)
	case SymLabel:
		return "label"
	case SymMember:
		return indexMemberKind(sym.Member)
	}
	return ""
}

// indexTypeKind names a declared type: "class", "interface", "enum", or
// "type" for a TYPE.
func indexTypeKind(t types.Type) string {
	switch t.(type) {
	case *types.ClassType:
		return "class"
	case *types.InterfaceType:
		return "interface"
	case *types.EnumType:
		return "enum"
	}
	return "type"
}

// indexMemberKind names a member. Fields are "field"; constants and enum
// members are "constant"; methods, constructors and operators are "method";
// properties are "property".
func indexMemberKind(m *types.Member) string {
	if m == nil {
		return ""
	}
	switch m.Kind {
	case types.MemberField:
		return "field"
	case types.MemberConst:
		return "constant"
	case types.MemberMethod, types.MemberCtor, types.MemberOperator:
		return "method"
	case types.MemberProperty:
		return "property"
	}
	return ""
}
```

Edit: `internal/wasbas/sema/index.go`
Old:
```go
		container := -1
		if sym.Kind != SymProc && sym.Proc != nil {
			if id, ok := procOf[sym.Proc]; ok {
				container = id
			}
		}
```
New:
```go
		container := -1
		switch {
		case sym.Kind == SymMember && sym.Owner != nil:
			if id, ok := declOf[sym.Owner]; ok {
				container = id
			}
		case sym.Kind != SymProc && sym.Proc != nil:
			if id, ok := procOf[sym.Proc]; ok {
				container = id
			}
		}
```

Edit: `internal/wasbas/sema/index.go`
Old:
```go
		case SymProc:
			procOf[sym.Proc] = id
```
New:
```go
		case SymProc:
			procOf[sym.Proc] = id
		case SymMember:
			if info := c.prog.Members[sym.Member]; info != nil {
				for _, p := range []*Proc{info.Proc, info.Get, info.Set} {
					if p != nil {
						procOf[p] = id
					}
				}
			}
```

Edit: `internal/wasbas/sema/index.go`
Old:
```go
	for id, sym := range c.info.Uses {
		if d, ok := declOf[sym]; ok {
			ix.Refs = append(ix.Refs, IndexRef{Decl: d, Span: id.S})
		}
	}
```
New:
```go
	for id, sym := range c.info.Uses {
		if d, ok := declOf[sym]; ok {
			ix.Refs = append(ix.Refs, IndexRef{Decl: d, Span: id.S})
		} else if sym != nil && sym.Kind == SymMember && sym.Member != nil && sym.Member.Field != nil {
			// A TYPE field used by name inside a TYPE member: its member
			// symbol has no declaration of its own, the field entry does.
			if d, ok := fieldOf[sym.Member.Field]; ok {
				ix.Refs = append(ix.Refs, IndexRef{Decl: d, Span: id.S})
			}
		}
	}
```

Edit: `internal/wasbas/sema/index.go`
Old:
```go
		return a.Decl < b.Decl
	})
	return ix
}
```
New:
```go
		return a.Decl < b.Decl
	})
	refs := ix.Refs[:0]
	for _, r := range ix.Refs {
		if n := len(refs); n > 0 && refs[n-1] == r {
			continue
		}
		refs = append(refs, r)
	}
	ix.Refs = refs
	return ix
}
```
The dedupe pass covers a TYPE field reached through a selector. It can be recorded twice: once in `Info.Fields`, and once in `Info.Uses` if B3 recorded the member symbol there. `TestIndex` keeps its five refs.

How the existing index fields hold up:
- Member symbols are created after their owner's type symbol, so `declOf[sym.Owner]` is set when they are visited.
- Parameters come after their member symbol, so `procOf` is set for them.
- TYPE field member symbols have no `Decl`, so they are not listed twice.

- [ ] **Step 10: Run the tests, vet and format check**

```bash
go test ./internal/wasbas/sema/ -run '(?i)(TestExpect|TestIndex|TestStatement|TestCoverage)' -count=1
go test ./internal/wasbas/sema/ -count=1
go vet ./internal/wasbas/sema/
gofmt -l internal/wasbas/sema
```
Expected: PASS for both test runs. vet is silent and gofmt lists nothing.

If an earlier expectation file (`p4a_classes.bas`, `p4a_members.bas`, `p4a_calls.bas`) or a pinned test breaks, fix it in this task.

- [ ] **Step 11: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): For Each, array literals, array results and class index kinds" -- internal/wasbas/sema/literals.go internal/wasbas/sema/foreach.go internal/wasbas/sema/index_test.go internal/wasbas/testdata/sema/p4a_stmts.bas internal/wasbas/sema/decls.go internal/wasbas/sema/stmts.go internal/wasbas/sema/flow.go internal/wasbas/sema/index.go
```
Expected: detect-changes lists only these files; partial or UNKNOWN is expected for WasBas. The script prints the new commit.

## Self-review

**Spec coverage.**

Which task covers each part of the overview:
- **Section 1 decisions:**
  - P4a-5 and P4a-6 (implicit reference conversions, `Nothing`): B1 types and B3 `refCoerce`.
  - P4a-7 (TYPE members): B2 declarations and B3 access.
  - P4a-17 (overloads): B2 builds the overload sets with WB2125. B3 binds methods and constructors, B4 module procedures, B3 operators through `userOperator`.
  - P4a-18 (named arguments): B3 `mapArgs` (WB2126, WB2127); B4 rejects them for builtins.
  - P4a-19 (`ParamArray`): B2 checks the declaration (WB2128); B3 packs and passes through (`bindPack`); B4 routes it.
  - P4a-20: B5 array literals (WB2130), `T()` syntax (B1 `resolveType`), array results and whole-array assignment, plus dynamic inference.
  - P4a-21 (`For Each`): B5, including WB2129 and `Info.ForEach`.
  - P4a-23 (member access defaults): B2/B3.
- **Section 4:**
  - 4.2–4.5: B2 and B3.
  - 4.6 (enums): declarations in B2; access in B3; comparisons, `Select Case`, `&`, `Print`, the C* functions and enum casts in B4.
  - 4.7 (casts, `Is`, `TypeOf`): B4.
  - 4.8: B1 (types), B4 and B5.
- **Section 6 records:** `Calls` (all kinds), `Members`, `Props`, `Convert` (including `Nothing` and enum/numeric casts), `TypeRefs`, `ForEach`.
- **Section 10 codes:** every B code has an expectation:
  - `p4a_classes.bas`: WB2201–WB2208, WB2214–WB2216;
  - `p4a_members.bas`: WB2122, WB2123, WB2209–WB2213;
  - `p4a_calls.bas`: WB2124–WB2128, WB2131, WB2132;
  - `p4a_stmts.bas`: WB2129, WB2130.
- **Section 12 test policy:** one expectation file per batch, one index test with a class, a method and a property (B5), and only a few small Go tests (`TestCastInfo`, `TestObjectInfo`, `TestIndexClasses`).
- **`moduleBody` and `executable`:** handled in B2.

Not in Part B: lambdas, generics and the prelude (Part C, which keeps the B1 pending handlers until then), and exceptions (Part E).

**Placeholder scan.**
- No TBDs, ellipses or "similar to" steps. Every new file is complete.
- Every edit has an exact `Old` block taken from the current source or from the text of an earlier B task. Several B5 anchors are post-B3 text: `c.compound = false` in `assign`, and the B2 `StructType` guard in `index.go`.
- Each task has a failing run, a passing run, gofmt, vet, detect-changes and a `commit-paths.sh` line that lists every path the task writes.
- The pending set in `coverage_test.go` is left alone on purpose. Pruning it is optional, and Part F empties it.

**Type consistency.**
- B4 and B5 use only names that earlier tasks define, with their exact signatures:
  - binder: `candidate{proc, member, sig}`, `bindCall`, `targetTyped`;
  - receivers and members: `recvInfo{x, t, …}`, `receiverOf`, `memberList`, `accessible`;
  - expressions: `exprWant`, `wantHandlers`, `exprs` (which unwraps `NamedArg`), `foldError`, `mismatch`, `convertResult`;
  - symbols: `lookupIdent`, `resolve`, `declareVar`, `record`.
- They also use:
  - `Call` fields: `Kind`, `Proc`, `Member`, `Args`, `Defaults`, `ByRefOut`, `Result`, `Recv`, `Virtual`, `Static`, and the `CallMethod` kind;
  - `ForEachInfo` fields: `Var`, `Elem`, `Conv`, `Array`, `Count`, `CountField`, `Item`;
  - `MemberInfo` fields: `Proc`, `Get`, `Set`;
  - `Symbol` fields: `Overloads`, `Member`, `Owner`, `Dynamic`, `Proc.Sym`;
  - `types.Member` fields: `Kind`, `Auto`, `HasGet`, `Sig`, `Type`, `Field`;
  - `types.Param.ParamArray`, `types.Enum` and `types.Nothing` kinds, `IsRef`, `DefaultProperty`, `ClassType.DerivesFrom(*ClassType)`, and `ast.CastKind.Title()`.
- New helper names were checked against the repository and the earlier B tasks and do not clash: `objectType`, `castRelated`, `plainArgs`, `hasParamArray`, `dominantType`, `inferVar`, `wholeArrayTarget`, `arrayVar`, `indexedByInteger`, `indexTypeKind`, `indexMemberKind`.

**Known limits and hand-offs (by design; Part D and later parts rely on them):**
- **`ForEachInfo.Item`:** `Args[0]` is nil, and so is `Defaults[0]`. This breaks the general `Call` rule ("Defaults non-nil exactly where Args is nil"), and the `ForEachInfo` comment documents it: lowering passes the loop index there.
- **Things Part D must lower:**
  - `Convert` from enum to a numeric type, and from Integer to an enum;
  - enum operands of `&` and `Print` (formatted as numbers);
  - enum comparisons (`opType` is the enum itself);
  - `Is` with `Nothing`, which records no `Convert` because it has no target type;
  - downcasts from the `CastExpr` (operand type versus `Info.TypeRefs[e.Type]`);
  - `Info.Types[lit]` of array literals, together with each element's `Convert`;
  - assignments of a whole dynamic array, which rebind the reference (P4a-20).
- **Behaviours that stay strict for now:**
  - whole-array assignment to array parameters is WB4001;
  - a class field used as the `For Each` variable is WB2003;
  - `CType` from String is WB2132;
  - comparisons of two enum constants are not folded.
- **Wording:** WB2131's text says "class, interface or function values" even when reported for `TypeOf`, which accepts only class or interface values.
- **Binder notes:** WB2011 is reported when no overload maps. Deferred arguments (array literals, lambdas) are not checked when binding fails. A `Shared` fixed array field is WB4001 (B2).
- **For Part C:** the `checkState` save and restore from the earlier tasks is there for Part C's generic clones.
- **Impact gate:** `coerce`, `binaryTypes` and `resolveType` are hot spots. If impact analysis reports HIGH or CRITICAL for any of them, the executor stops and reports, as each task's impact step says.
