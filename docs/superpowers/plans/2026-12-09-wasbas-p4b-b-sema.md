# WasBas P4b — Part B: types, builtins, sema, catalog

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** This part adds the following:
- Small integer types (`Byte`, `SByte`, `Short`, `UShort`) and fixed-length strings, in both dialects.
- The builtin dialect fields and the QB overload lists.
- The 15 P4b diagnostic codes.
- A sema that checks QB files:
  - QB names and suffix keys, DEF tables, implicit variables and arrays, and `SHARED`;
  - QB declarations, statements and operators;
  - On Error bookkeeping.

  It records everything that lowering (Parts C and D) needs.

**Architecture:**
- **Additive APIs.** `types` gains new kinds after `Nothing`, `FixedStringType` and range helpers. `builtins` gains `QB`, `QBOnly`, `BindPrelude` and `LookupIn`.
- **Where the QB rules live.** Sema keeps one checker. Every QB rule lives in `sema/qb_names.go`, `qb_decls.go`, `qb_stmts.go` or `qb_calls.go`, behind one-line hooks in the existing files.
- **Dialect guard.** Each hook is guarded by the dialect of the file the node comes from (`Program.QBFiles[span.Start.File]`).
- **Modern files** follow exactly the old paths, with two exceptions that apply to both dialects by design: the small-type rules and the overload tie-break.

**Tech Stack:** Go 1.27.4 standard library only (module `aurago`). Node ≥ 22 for the handbook HTML build. Git Bash.

**Files:**

Created:
- `internal/wasbas/types/small.go` — small integer kinds: widening, promotion, ranges, constant conversion and folding
- `internal/wasbas/types/fixed.go` — `FixedStringType`, `FixedStringOf`
- `internal/wasbas/types/small_test.go` — one table test for Widens, Promote and IntRange
- `internal/wasbas/builtins/qb.go` — `LookupIn`, `CByte`/`CSByte`/`CShort`/`CUShort`, `Erl`, the QB overload lists
- `internal/wasbas/sema/qb_names.go` — dialect helpers, name keys, DEF tables, QB lookup, implicit variables and arrays, `SHARED` visibility, qbwords names
- `internal/wasbas/sema/qb_decls.go` — Dim/Static/Shared/Common, ReDim, QB signatures, Const suffixes, fixed strings, `INTEGER`/`LONG`, `OPTION BASE`, `DECLARE`
- `internal/wasbas/sema/qb_stmts.go` — GOSUB, RETURN, ON, ON ERROR, RESUME, ERROR, SWAP, MID$, WRITE, PRINT USING
- `internal/wasbas/sema/qb_calls.go` — QB literals and operators, implicit narrowing, QB calls and arrays, QB overload lists, BindPrelude calls, `Erl`
- `internal/wasbas/testdata/sema/small_types.bas`, `qb_names.bas`, `qb_stmts.bas` — sema expectation programs

Modified:
- `internal/wasbas/types/types.go` — kinds, type values, predicates, Widens/Promote hooks, `Primitive`, `Field.Base`
- `internal/wasbas/types/types_test.go` — the `Primitive("Byte")` pin (B1)
- `internal/wasbas/types/const.go` — small kinds in `NewInt`, `Convert`, the folding functions and text rendering
- `internal/wasbas/builtins/builtins.go` — `QB`, `QBOnly`, `BindPrelude`; `collect` appends the qb.go entries
- `internal/wasbas/builtins/builtins_test.go` — pins for Phase 4, QB lists and table order
- `internal/wasbas/reference/reference.go`, `reference_test.go` — four basic types and `"dialect": "qb"`
- `internal/wasbas/sema/sema.go` — `qbState`, QBFiles, dialect hooks, the checked rule, manifest dialect, parameter keys
- `internal/wasbas/sema/info.go` — the §6.3 fields, plus `Info.ArrayArgs`, `Call.Extra`, `DataItem.Raw`
- `internal/wasbas/sema/modules.go` — Module fields, `AddWithDialect`, QB module bodies
- `internal/wasbas/sema/symbols.go` — hooks in `declare`, `useSuffix`, `lookupIdent`, `resolve`, `namedType`, `resolveType`; `LookupIn` in `lookup` and `dollarBuiltin`
- `internal/wasbas/sema/decls.go` — hooks in `collectData`, `resolveFields`, `fieldDims`, `signature`, `dimStmt`, `constStmt`, `reDim`
- `internal/wasbas/sema/expr.go` — hooks in `record`, `intLit`, `floatLit`, `unary`, `binary`; IntDiv/Mod on small types
- `internal/wasbas/sema/calls.go` — QB `callExpr` hook, QB overload list, BindPrelude, tie-break
- `internal/wasbas/sema/args.go` — tie-break for user overloads (§6.6)
- `internal/wasbas/sema/convert.go` — QB coercion hook, `convFn` names for the small types
- `internal/wasbas/sema/stmts.go` — `targetName` returns the read type; PRINT USING hook
- `internal/wasbas/sema/prelude.go` — On Error pulls in the exceptions prelude; a QB user file pulls in the `qb` module (B3)
- `internal/wasbas/format/layout.go` — `spelling` reads `builtins.LookupIn(src, false)` (B3)
- `internal/wasbas/project/manifest.go` — the `Manifest` doc comment for the dialect values (B3)
- `internal/wasbas/sema/coverage_test.go` — pending set
- `internal/wasbas/sema/sema_test.go` — QBFiles/Module.Dialect check; manifest "qb" pin
- `internal/wasbas/diag/catalog.go`, `catalog_test.go` — 15 codes, 143 entries
- `ui/lang/wasbas/en.json`, `de.json` and 14 byte copies — the new `wasbas.diag.*` keys
- `internal/wasbas/conformance/conformance.go`, `conformance_test.go`, `coverage_test.go` — `qb_`/`qbc_` prefixes, the 200-line `qbc_` lint, the total that leaves out `qbc_`
- `documentation/wasbas-manual/manual.json` — `"coverage": "partial"`
- `documentation/wasbas-manual/en/12-types.md`, `en/appendix/a-compile-errors.md` — the `As Byte` passages
- `ui/wasbas-manual/` — HTML outputs regenerated by `--html-only` (P4b-23)

---

## Contract for later parts

Batches (Part 0 §14): **B0** runs in batch 1, **B1** in batch 2, and **B2** and **B3** in batch 3. Part C (batch 4) and Part D (batch 5) build on everything below. Names are exact.

### B.1 `types` (Task B1)

```go
// Kinds appended after Nothing (existing values keep their numbers):
const ( Byte Kind = Nothing + 1 + iota; SByte; Short; UShort; FixedString )

var TByte, TSByte, TShort, TUShort Type      // *Basic; String() "Byte", "SByte", "Short", "UShort"
type FixedStringType struct{ N int }         // Kind() FixedString; String() "String * N"
func FixedStringOf(n int) *FixedStringType   // interned: equal n give the same pointer
func IsSmallInt(t Type) bool                 // Byte, SByte, Short, UShort
func IntRange(t Type) (lo, hi int64)         // Integer, Long and the four small kinds; (0, 0) otherwise
func NarrowKind(t Type) int64                // 1 SByte, 2 Byte, 3 Short, 4 UShort, else 0 (= ir.NarrowKind)
// types.Field gains Base int (P4b-12).
```

**Predicates.** `IsNumeric` and `IsInteger` are true for the four small kinds. `IsFloat` is unchanged.

**`Primitive`.** `types.Primitive` maps `"byte"`, `"sbyte"`, `"short"` and `"ushort"` (any case) in both dialects. The QB names `INTEGER` → Short and `LONG` → Integer are mapped by sema per file, not by `Primitive`.

**`Widens`:**
- Byte → UShort, Short, Integer, Long, Single, Double;
- SByte → Short, Integer, Long, Single, Double;
- Short and UShort → Integer, Long, Single, Double.
- Integer, Long, Single and Double keep their order.
- Nothing widens to a small kind except the small kinds listed above.

**`Promote`:**
- Same kind gives that kind.
- If one operand widens to the other, the result is the wider one.
- Byte+SByte gives Short. SByte+UShort and Short+UShort give Integer.
- With Single or Double, a small kind acts like Integer.

**Constants:**
- `Convert` to a small kind checks `IntRange`; floats round half to even. A value out of range gives `ErrOverflow`.
- `NewInt` wraps to the kind's width.
- `FoldUnary` and `FoldBinary` fold `+ - * \ Mod And Or Xor Eqv Imp Not` and the comparisons on small kinds:
  - checked mode: a result out of range gives `ErrOverflow`;
  - unchecked mode: the result wraps.
- `/` and `^` never reach a small kind, because sema converts the operands to a float first.

### B.2 `builtins` (B1, B3)

```go
// Builtin gains (B1):
QB     []Overload // non-nil: QB files use these overloads instead of Overloads
QBOnly bool       // the entry exists only in QB files
// BindKind gains (B1), after BindConst:
BindPrelude // Target "<module>.<proc>": a private procedure of a prelude module
func LookupIn(name string, qb bool) *Builtin // Lookup; a QBOnly entry gives nil when !qb
```

**New entries.** All have Phase 4 and are appended to `All` after the sound builtins, in this order:

| Entry | Added by | Shape |
|---|---|---|
| `CByte`, `CSByte`, `CShort`, `CUShort` | B1 | FuncKind, category `math`. Five overloads each, with `x As Integer \| Long \| Single \| Double \| Boolean`, `BindIntrinsic` target `"cint"`, and Result the small type. Both dialects. |
| `Erl` | B3 | SpecialKind (one `BindSpecial` overload `"Erl"`, as for every special), category `control`, `QBOnly`. |

**QB overload lists (B3, `builtins/qb.go`).** These attach to existing entries. They are what QB files use.

| Entry | `QB` overloads |
|---|---|
| `CInt` | the five `x` types → `BindIntrinsic "cint"`, Result **Short** |
| `CLng` | the five `x` types → `BindIntrinsic "cint"`, Result **Integer** |
| `Sqr`, `Log` | `(x As Single) As Single` → `BindRtlib rt_sqr` / `rt_log` (Stmt), then the Double overload unchanged |
| `Sin Cos Tan Atn Exp` | `(x As Single) As Single` → the same `BindHost` target, then the Double overload unchanged |
| `Rnd` | `() As Single` → `BindRtlib rt_qbrnd`; `(x As Double) As Single` → `BindRtlib rt_qbrnd_arg` |
| `Randomize` | `()` → `BindRtlib rt_qbrnd_timer`; `(seed As Double)` → `BindRtlib rt_qbrnd_seed` |
| `Chr` | `(code As Integer) As String` → `BindRtlib rt_qb_chr` (Stmt) |
| `Asc` | `(s As String) As Integer` → `BindRtlib rt_qb_asc` (Stmt) |
| `String` | `(count As Integer, code As Integer) As String` → `BindPrelude qb.__QbString`; `(count As Integer, s As String) As String` → `BindPrelude qb.__QbStringS` |
| `Input` (special) | `(count As Integer) As String` → `BindPrelude qb.__QbInputChars` (the expression `INPUT$(n)`) |
| `Cls` | `(Optional mode As Integer = -1)` → `BindPrelude qb.__QbCls` |
| `Color` | `(Optional fore = -1, Optional back = -1)`, both Integer → `BindPrelude qb.__QbColor` |
| `Locate` | `(Optional row = 0, Optional col = 0, Optional cursor = 0, Optional start = 0, Optional stop = 0)`, all Integer → `BindPrelude qb.__QbLocate` |
| `Sleep` | `(Optional seconds As Integer = 0)` → `BindPrelude qb.__QbSleep` |

**Meaning for lowering (Part C):**
- **`"cint"`** means a checked conversion, rounding half to even, to the overload's `Result`. The Result is Integer for the modern `CInt`, and Short, Byte, SByte, UShort or Integer otherwise.
- **Shared targets.** When a QB overload's `Params`/`Result` differ from the host or rtlib signature of its Target, lowering converts each argument to the import's parameter type and the import's result back to `Overload.Result`. These are the Single math overloads and the `rt_qbrnd*` functions, which return f64.

### B.3 `reference` (B1)

- `basicTypes` becomes `Boolean Byte Double Integer Long SByte Short Single String UShort`.
- `builtin` gains `Dialect string \`json:"dialect,omitempty"\``, set to `"qb"` for `QBOnly` entries. It is placed after `suspends`, and is absent for every other entry.

### B.4 Sema records (B2 adds every field, B2/B3 fill them)

```go
// Program gains:  QBFiles map[int]bool (non-nil; file IDs of QB files); Erl bool; StmtLines bool (Part D sets it)
// Module gains:   Dialect source.Dialect; Explicit bool; OptionBase int (0 or 1)
// Symbol gains:   Base int; Implicit bool; SharedDecl bool
// Proc gains:     QB, StaticAll, GoSubs, OnError bool; ErrLabels []*ast.LabelStmt
// Info gains:     ArrayArgs map[*ast.CallExpr]*Symbol   // QB "a()" naming a whole array
// Call gains:     Extra []ast.Expr                      // BindPrelude: given QB arguments beyond the procedure's parameters
// DataItem gains: Raw bool                              // unquoted QB DATA item: Text is the trimmed text, Num 0
```

**The dialect of a node** is `prog.QBFiles[n.Span().Start.File]`. Prelude files are always modern.

**Options:**
- `Program.Options.Checked` already includes P4b-9: a program with a QB file runs checked unless the entry says `Option Checked Off`.
- `Module.Explicit` is the file's own `Option Explicit` in QB files, and `Options.Explicit` in modern files.

**How each construct is recorded** (QB files unless marked "both"):
- **Names.** `Info.Uses[id]` is the Symbol and `Info.Types[id]` its type, as today.
  - A suffix or DEF-typed variable is a separate Symbol per type character (`a`, `a%` and `a$` are three).
  - An `As`-declared variable is found by its bare name and by its matching suffix.
- **Implicit variable.** A `SymVar` with `Implicit: true`, the DEF/suffix type, and `Base` = `Module.OptionBase`:
  - at module level, and in a single-line DEF FN, a global in `Program.Globals`;
  - in a procedure, a local in `Proc.Locals`, or a static in `Program.Statics` when `Proc.StaticAll`.
- **Implicit array `a(i, j)`.**
  - It is a SymVar as above, with Type `ArrayType{elem, rank}`, `Dynamic: false` and `Implicit: true`. Each element access is in `Info.Indexes`, as today.
  - There is no `DimStmt`. **Lowering** allocates it with bounds `Base..10` in every dimension before first use: globals at program start, locals on procedure entry, statics once.
- **`DIM`/`STATIC`/`COMMON`/`DIM SHARED`** go through modern `dimVar` semantics, with these differences:
  - A DIM inside a block declares for the whole procedure. At module level it declares a global.
  - Module-level `DIM SHARED` and `COMMON` set `SharedDecl`.
  - `Base` is set on arrays.
- **`SHARED v`** in a procedure: `Info.Uses[v]` is the module-level Symbol (created implicitly if missing). It emits no code.
- **`REDIM`** of an undeclared name declares a dynamic array (`Dynamic: true`), then is checked as today.
- **Fixed strings (`STRING * n`).**
  - The declared type is `FixedStringOf(n)`, in `Symbol.Type`, `Field.Type` or `ArrayType.Elem`.
  - An expression or target naming such a location has `Types[e]` = the `FixedStringType` and `Convert[e]` = `String`. That conversion is a no-op.
  - No `Convert` *to* a FixedString is ever recorded. **Lowering pads** (`rt_str_fix`) at every store whose destination's declared type is a FixedString: assignment, initializer, Input, Line Input, Read, ByRef copy-out, SWAP and MID$. A variable's default value is n spaces.
- **`OPTION BASE`** sets `Module.OptionBase`. That value becomes `Symbol.Base` for arrays declared in the file, and `Field.Base` for TYPE array fields. Lowering uses it when `Bound.Lower` is nil, including in ReDim.
- **Declarations dropped from module bodies.** `DefTypeStmt`, `DeclareStmt` and a QB `OptionStmt` are not in `Main.Body` or any module body. A non-entry QB module may contain them.
- **`SharedStmt`** stays in procedure bodies and lowers to nothing.
- **`DEF FN`** (`ProcDecl{DefFn}`) is an ordinary module `Proc`. `SUB … STATIC` sets `Proc.StaticAll`, and every local of that procedure has `StorageStatic`.
- **Parameters.** QB parameters have `Param.ByRef` true unless written `ByVal` or an array. Every QB procedure has `Proc.QB` set.
- **Literals.**
  - Integer literals are `Short`, `Integer` or `Double` (P4b-8). Based literals use 16- or 32-bit two's complement.
  - Float literals are `Single` or `Double`.
- **Operators:**
  - **Comparisons** have `Types[e] = Short`. A folded constant is `Short -1/0`.
  - **`/` and `^`** have `Types[e] = Single`, with both operands carrying `Convert` to Single, unless an operand is Double.
  - **Both dialects:** `\` and `Mod` on two integer-kind operands give `Promote`. This is unchanged for Integer and Long; Short\Short gives Short.
- **Conversions:**
  - **Narrowing assignment or argument** (numeric to narrower numeric): `Convert[e]` = the target type, with no WB2105 and no WB3101. Lowering checks it (`OpCheckNarrow`, or `f2i` plus the check).
  - **Boolean to number:** `Convert[e]` = the number type, as -1/0.
- **GOSUB** records `Info.Labels[label]` and sets `Proc.GoSubs`.
- **RETURN.** `GoSubReturnStmt` records `Info.Labels[label]` when it has a label. If the procedure has no GOSUB, `GoSubs` stays false and lowering raises error 3.
- **`ON n GOTO|GOSUB`:**
  - `Convert[Index]` = Integer (unless it already is);
  - `Info.Labels` for every label;
  - `Proc.GoSubs` for GOSUB.
- **`ON ERROR GOTO label`:**
  - `Info.Labels[label]`;
  - `Proc.OnError`;
  - the label's `*ast.LabelStmt` is appended to `Proc.ErrLabels` if it is not there yet (handler index = position + 1);
  - `Program.Catchable`.

  `ON ERROR GOTO 0` and `ON ERROR RESUME NEXT` set `Proc.OnError` and `Program.Catchable`.
- **`RESUME`, `RESUME NEXT`, `RESUME label`** set `Proc.OnError` and record `Info.Labels[label]`. A procedure without any `OnErrorStmt` gives WB2405.
- **`ERROR n`** records `Convert[Number]` = Integer. **`ERR`** is P4a's `Err.Number` (`Info.ErrUses[sel] = true`).
- **`ERL`** records `Info.Calls[*ast.Ident] = &Call{Kind: CallBuiltin, Builtin: Erl, Overload: &Erl.Overloads[0], Result: types.TInteger}` and sets `Program.Erl`.
- **`SWAP a, b`**: both are checked as targets (Uses/Indexes/Fields/Members as for assignment), and their types are identical.
- **`MID$(t, s[, n]) = v`**:
  - `t` is a String lvalue;
  - `Convert` to Integer on `s` and `n` where needed;
  - `v` is String.
- **WRITE and PRINT USING.** WRITE items are typed like PRINT items. `PrintStmt.Using` is typed String.
- **DATA.** A raw item becomes `DataItem{Raw: true, Text}`. The table is still the entry file's.
- **`a()` (QB, zero arguments, `a` an array)** records:
  - `Info.ArrayArgs[call] = sym`;
  - `Types[call]` = the array type;
  - `Uses[id] = sym`.

  Lowering loads the array like the bare identifier.
- **QB builtin calls.**
  - The `Info.Calls[node]` entry is `CallBuiltin`, with `Overload` pointing into `Builtin.QB`.
  - **BindPrelude** calls are recorded as `Call{Kind: CallUser, Proc: <the prelude *Proc>, Builtin, Overload, Args, Defaults, ByRefOut (all false), Result}`.
    - `Args` and `Defaults` have one entry per procedure parameter.
    - Given QB arguments beyond those go to `Extra` in order (LOCATE 3–5). Lowering evaluates `Extra` and drops the values.
    - A missing prelude procedure is WB9001. That is the expected result until C4 adds `@prelude/qb.bas`.
- **Both dialects: `CByte`…`CUShort`.** `CallBuiltin`, Target `"cint"`, small Result.

### B.5 Hook points for Parts C, D, F and J

**Sema helpers** that later sema files may call:
- `func (c *checker) qbAt(span source.Span) bool`
- `func (c *checker) preludeProc(module, name string) *Proc` — B3, `qb_calls.go`. F2 uses it for `QBCallStmt`; F2 edits `qb_calls.go`.
- `func (c *checker) preludeCall(name *ast.Ident, res *Call) *Call` — B3; rewrites a CallBuiltin whose overload is `BindPrelude`.

**New statement kinds** are checked by `stmtHandlers` registered in `init` (pattern of `qb_stmts.go`). J2's `sema/qb_files.go` registers its own handler.

**Prelude inclusion (`sema/prelude.go`):**
- B3 adds `*ast.OnErrorStmt` and `*ast.ResumeStmt` to the exceptions trigger of `scanIdents`.
- B3 adds the `qb` module inclusion in the same file: a program with a QB user file includes `@prelude/qb` (`hasQBFile`). It is a no-op until C4 adds `prelude/qb.bas`. C4 edits no sema file.
- D adds the two intrinsics to `intrinsics` (batch 5).

**Part D's `sema/qb_flags.go`** is called from one line that D adds at the end of `check`. B does not touch that line.

### B.6 Diagnostics (B0)

- **Catalog.** All 15 codes of Part 0 §10.1 are in the catalog from B0 on, with the exact templates. `en.json` equals them. `de.json` is translated, and the 14 other locales are byte copies of `en.json`.
- **Pending set.** `sema/coverage_test.go` has `pending`. B2 removes `WB1033 WB1034 WB2017 WB2018 WB2133 WB2134 WB4101 WB4103 WB4104 WB4106 WB4107 WB4108`. B3 removes `WB2135 WB2405`. A5 removes `WB4004` and deletes the set (CR-B2).
- **Codes emitted by Part B:**
  - **B2:** WB2017, WB2018, WB2133, WB2134 and WB4106. B2 also emits WB4101, WB4103 and WB4001 for qbwords names in expressions.
  - **B3:** WB2135 and WB2405.
  - **B1:** none new. It emits WB2105 with `CByte`/`CSByte`/`CShort`/`CUShort` in `{fn}`.

## Part 0 change requests

**CR-B1 — `String` and `Input` are not new entries (§6.2).**
- **Change.** "QB-only: `Erl` (BindSpecial), `String` (`STRING$`), `Input` (`INPUT$`)" becomes: "QB-only: `Erl` (SpecialKind, BindSpecial). `String` and `Input` keep their entries and gain `QB` lists (B.2). In QB files sema accepts a SpecialKind entry that has a `QB` list as a function call."
- **Evidence.**
  - `builtins/strings.go:41` already defines `fn("String", …, []string{"String$"}, …)`.
  - `builtins/console.go:16` already defines `special("Input", …)`.
  - `buildIndex` (`builtins.go:86-95`) keeps one entry per folded name, so a second `String` would shadow the first in modern files.
- **Reason.** One name, one entry, and the reference and the handbook list it once (P4b-20 "rejected: a separate QB builtin table").

**CR-B2 — Pending set ownership (§10.1).**
- **Change.** Part A has no edit right on `sema/coverage_test.go`. So:
  - B2 removes the A3/A4 codes (`WB1033 WB1034 WB4101 WB4103 WB4104 WB4107 WB4108`) together with its own, once `qb_parse.bas` exists.
  - B3 removes `WB2135 WB2405`.
  - A5's file list gains `internal/wasbas/sema/coverage_test.go`: it deletes `WB4004` and the empty set.
- **Evidence.** §3 lists `sema/coverage_test.go` only under B.
- **Reason.** No two parts edit the file in one batch: A3/A4 are in batch 2, B2/B3 in batch 3, A5 in batch 4.

**CR-B3 — Manifest dialect in B2 (§4.1, §10.1 "codes that change").**
- **Change.** B2 owns `sema/sema.go`. It makes `manifestOptions` accept `"qb"` and `"modern"`, keeps `"default"` as modern, and passes the manifest default to `FileSet.AddWithDialect` in `parseEntry` and `loadImports`. It updates the `sema_test.go` pin `{"qb dialect", …, "WB4001@0:0"}` to no error. A5 only rewrites the handbook text about it.
- **Evidence:** `sema.go:229-235`, `modules.go:94`, `sema_test.go:537`.
- **Reason.** B2's QB sema tests need the manifest default. Today's `"default"` value is documented in the handbook.

**CR-B4 — Part B also modifies these files (§3).**
- **Change.** Part B also modifies:
  - `sema/args.go` — the §6.6 tie-break also covers user overloads, which are chosen in `choose`/`moreSpecificCand`;
  - `sema/convert.go` — QB narrowing, Boolean-to-number, FixedString targets and the WB2105 `{fn}` names;
  - `sema/prelude.go` — On Error includes the exceptions module (§7.3, "as for Try");
  - `sema/sema_test.go` — §12 B2 check and CR-B3 pin;
  - `builtins/builtins_test.go`, `reference/reference_test.go` — pins;
  - `format/layout.go` — `spelling` skips QB-only builtins, so a modern `erl` keeps its spelling (B3);
  - `project/manifest.go` — the doc comment of the `dialect` values (B3).

  It does **not** modify `builtins/math.go` or `builtins/console.go`: the QB lists attach from `builtins/qb.go`.
- **Evidence:** `args.go:246-317`, `convert.go:28-109`, `prelude.go:105-123`.
- **Batch conflicts.** None:
  - C edits no sema files in batch 4.
  - D edits `prelude.go` in batch 5.
  - A5 edits `sema_test.go` pins in batch 4.
  - B3 is the only `format/` and `project/` editor in batch 3 (A4 ran in batch 2).

**CR-B5 — QB lookup order (§6.4).**
- **Change.** The order becomes:
  1. The scopes, innermost first, with the P4b-6 visibility filter. At each scope, the bare-name key (constants, procedures, `As`-declared variables) comes before the suffix/DEF key.
  2. The imports' and preludes' Public declarations.
  3. The builtins (`LookupIn(name, true)`, without SpecialKind except as a call with a `QB` list).
  4. `qbwords.Name`.
  5. An implicit variable or array.
- **Evidence.** The modern `lookup` (`symbols.go:110-135`) already puts scopes before builtins.
- **Reason.**
  - A `DIM`med `min` or `count` in a classic program keeps working.
  - An inner scope (a parameter) wins over a SHARED module variable.

  An undeclared `min = 1` still names the builtin (WB2003), as before.

**CR-B6 — Names that §6.3 left to Part B.** These are new:
- `Call.Extra`;
- `Info.ArrayArgs`;
- `DataItem.Raw`.

These are recordings:
- BindPrelude calls are recorded as `CallUser` with `Proc` set.
- An `Erl` read is recorded as a `CallBuiltin` under its `*ast.Ident`.

Details are in B.4. *Reason:* lowering already handles `CallUser` (no new call path), and `Info.Calls` already accepts `*ast.Ident` keys (`info.go:16-18`).

**CR-B7 — Fixed-string stores (§6.3, §7.2).**
- **Change.** Reads record `Types = FixedStringType` and `Convert = String`, as §6.3 says. No `Convert` to `FixedString` is recorded. Lowering pads at every store by the destination's declared type (B.4).
- **Reason.**
  - Input, Read, Line Input, ByRef copy-out, SWAP and MID$ stores have no value expression that could carry a `Convert`, so one destination rule covers them all.
  - Targets type as `String`, so Input/Read/ByRef checks need no special case.

**CR-B8 — Declarations kept out of module bodies (§4.3, §5).**
- **Change.** `moduleBody` skips `DefTypeStmt` and `DeclareStmt` in every file, and `OptionStmt` in QB files, the way it skips `ProcDecl`. So a non-entry QB module may hold them without WB4003. `SharedStmt` stays in procedure bodies and lowers to nothing.
- **Reason.** No lowering code is needed for declarations, and `Main.Body` of modern programs is unchanged.

**CR-B9 — WB1033 comes only from the parser (§4.3, P4b-12).**
- **Change.** A4 reports both forms of WB1033: a value other than 0/1, and a second, different `OPTION BASE`. Sema takes the first `OPTION BASE` of the file. It compares `OptionStmt.Name` with `strings.EqualFold(name, "base")`.
- **Evidence.** The existing `OptionStmt.Name` values are lower case (`ast/stmt.go:100`), while §5 writes `"Base"`.

**CR-B10 — `qbwords.Name` input (§4.10).**
- **Change.** `qbwords.Name` matches case-insensitively. Sema calls it with the identifier plus `"$"` when the suffix is `$` (`"DATE$"`, `"ENVIRON$"`), and with the bare name otherwise. Sema reports `diag.Code(w.Code)` with `"feature", w.Feature`. Every WB41xx template and WB4001 have `{feature}`.

**CR-B11 — Corpus counts in B0 (§11).**
- **Change.** B0 only makes the total in `TestCorpusCounts` count cases outside `qbc_` (still ≥ 300). The `qb_` ≥ 40, `qbc_` ≥ 15 and 350 minimums come with E2 (§12 E2).
- **Reason.** No `qb_` program exists before C2, so a minimum in B0 would fail until E2.

**CR-B12 — Generalized `"cint"` target (§6.2).**
- **Change.** Target `"cint"` converts, with a check and rounding half to even, to the overload's `Result`. That Result is Integer, Short, Byte, SByte or UShort. The QB `CLng` uses `"cint"` with Result Integer, because QB LONG is 32 bits. `"clng"` stays Long.
- **Evidence.** `lower/bindings_test.go:14` knows only the existing intrinsic names. `builtins_test.go:32` pins the intrinsic list.

**CR-B13 — Where QB names live (P4b-6).**
- **SHARED.** `SHARED v` makes the module-level `v` visible in the procedure from that statement on. Uses before it create a local, as in QB. `SHARED v` of a name that does not exist at module level creates it there implicitly.
- **DIM.** A `DIM` inside a block of a QB file declares for the whole procedure. At module level it declares a global.
- **DEF FN.** Implicit names in a single-line DEF FN are created at module level.

  *Reason:* the visibility rule for DEF FN says it sees module-level variables.

**CR-B14 — `\` and `Mod` on small kinds (both dialects).**
- **Change.** With two integer-kind operands, the operation and result type is `Promote(l, r)`. Today Integer/Integer gives Integer and every other pair gives Long. Now Short\Short gives Short, Byte\Integer gives Integer, and Integer/Long and Long/Long still give Long.
- **Evidence:** `expr.go:228-234`.
- **Reason.** It is the 16-bit `\` that §7.2 lowers ("IntDiv … on a small result kind").

**CR-B15 — RETURN without GOSUB (P4b-14).** A `GoSubReturnStmt` in a procedure without `GOSUB`/`ON … GOSUB` leaves `Proc.GoSubs` false. Lowering raises error 3 there without building a stack.

**CR-B16 — Erl's shape (§6.2, §4.7).**
- **Change.** `Erl` is a SpecialKind entry with Phase 4, category `control`, `QBOnly`, and a single `BindSpecial "Erl"` overload. A read records `Result` Integer (32-bit; line numbers go up to 65529).
- **Evidence.** `builtins_test.go:103-106` requires BindSpecial to be on a SpecialKind with `Target == Name`.

**CR-B17 — Handbook Byte note (§11).** Besides the two `As Byte` examples, B1 rewrites the `[!NOTE]` in `en/12-types.md:29-31`. The note says `Byte` and `Short` do not exist, which is false after B1.

### Task B0: Catalog, i18n, pending set, conformance prefixes and lint, coverage partial

**Files:**
- Modify: `internal/wasbas/diag/catalog.go`, `internal/wasbas/diag/catalog_test.go`
- Modify: `ui/lang/wasbas/en.json`, `ui/lang/wasbas/de.json`, and the byte copies `ui/lang/wasbas/{cs,da,el,es,fr,hi,it,ja,nl,no,pl,pt,sv,zh}.json`
- Modify: `internal/wasbas/sema/coverage_test.go`
- Modify: `internal/wasbas/conformance/conformance.go`, `internal/wasbas/conformance/conformance_test.go`, `internal/wasbas/conformance/coverage_test.go`
- Modify: `documentation/wasbas-manual/manual.json`
- Modify: `ui/wasbas-manual/` (outputs of `--html-only`)
- Test:
  - `go test ./internal/wasbas/diag/`
  - `go test ./ui -run TestWasBasTranslations`
  - sema `TestCoverage`
  - conformance `Load`, lint and counts
  - manual `TestFresh` and `TestCoverage`

Minimal tests (P4b-1, §12 B0):
- the catalog count of 143, plus one verbatim template row and the argument list of the one template with a repeated placeholder (WB2018);
- the i18n test;
- `Load` accepts `qb_` and `qbc_`;
- the `qbc_` lint limit.

Tests this task breaks, and how it fixes them:
- **`TestCatalogShape`:** the count changes from 128 to 143.
- **`TestWasBasTranslations`:** en.json must equal the catalog, so the new keys are added.
- **sema `TestCoverage`:** the new codes have no expectation yet, so they go into the pending set.
- **manual `TestFresh`:** the catalog and `manual.json` are hashed inputs, so the `--html-only` build is rerun.

- [ ] **Step 1: Impact checks for the edited test functions**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "TestCatalogShape" --direction upstream --repo .
```
Expected: no upstream callers (a test function); risk LOW or UNKNOWN. On UNKNOWN confirm with `git grep -n "TestCatalogShape" -- internal/wasbas/diag` (only its definition) and go on. On HIGH or CRITICAL stop and report.

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "TestCatalogArgs" --direction upstream --repo .
```
Expected: as above; confirm UNKNOWN with `git grep -n "TestCatalogArgs" -- internal/wasbas/diag`.

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "TestCatalogTemplatesVerbatim" --direction upstream --repo .
```
Expected: as above; confirm UNKNOWN with `git grep -n "TestCatalogTemplatesVerbatim" -- internal/wasbas/diag`.

- [ ] **Step 2: Write the failing catalog tests**

Edit: `internal/wasbas/diag/catalog_test.go`
Old:
```go
	if len(Catalog) != 128 {
		t.Fatalf("catalog has %d entries, want 128", len(Catalog))
	}
```
New:
```go
	if len(Catalog) != 143 {
		t.Fatalf("catalog has %d entries, want 143", len(Catalog))
	}
```

Edit: `internal/wasbas/diag/catalog_test.go`
Old:
```go
		{"WB2112", ""},
		{"WB9002", "pass detail"},
```
New:
```go
		{"WB2112", ""},
		{"WB2018", "kind name"},
		{"WB9002", "pass detail"},
```

Edit: `internal/wasbas/diag/catalog_test.go`
Old:
```go
		{"WB2132", "{cast} cannot convert {from} to {to}"},
```
New:
```go
		{"WB2132", "{cast} cannot convert {from} to {to}"},
		{"WB4004", "'{feature}' is only available in QB mode; put '$DIALECT: QB on line 1"},
```

- [ ] **Step 3: Run the catalog tests and see them fail**

```bash
go test ./internal/wasbas/diag/ -count=1
```
Expected: FAIL. `TestCatalogShape` reports `catalog has 128 entries, want 143`. `TestCatalogArgs` reports `WB2018 args = "", want "kind name"`. `TestCatalogTemplatesVerbatim` reports the WB4004 row.

- [ ] **Step 4: Add the 15 P4b codes to the catalog**

Edit: `internal/wasbas/diag/catalog.go`
Old:
```go
	entry("WB1032", Error, "A positional argument cannot follow a named argument"),
```
New:
```go
	entry("WB1032", Error, "A positional argument cannot follow a named argument"),
	entry("WB1033", Error, "Option Base must be 0 or 1"),
	entry("WB1034", Error, "'$DIALECT' must be on line 1"),
```

Edit: `internal/wasbas/diag/catalog.go`
Old:
```go
	entry("WB2016", Error, "'Static' is only allowed inside a Sub or Function"),
```
New:
```go
	entry("WB2016", Error, "'Static' is only allowed inside a Sub or Function"),
	entry("WB2017", Error, "'{name}' is declared As {type}; the suffix '{suffix}' names a different type"),
	entry("WB2018", Error, "DECLARE {kind} '{name}' does not match a {kind} with that name and parameter count in this file"),
```

Edit: `internal/wasbas/diag/catalog.go`
Old:
```go
	entry("WB2132", Error, "{cast} cannot convert {from} to {to}"),
```
New:
```go
	entry("WB2132", Error, "{cast} cannot convert {from} to {to}"),
	entry("WB2133", Error, "A fixed-length string needs a constant length from 1 to 32767 and is allowed only in Dim, Static, Shared, Common and TYPE fields"),
	entry("WB2134", Error, "'Shared' is only allowed inside a Sub or Function"),
	entry("WB2135", Error, "'Swap' needs two variables of the same type, found {left} and {right}"),
```

Edit: `internal/wasbas/diag/catalog.go`
Old:
```go
	entry("WB2404", Error, "Cannot leave a Finally block with '{stmt}'"),
```
New:
```go
	entry("WB2404", Error, "Cannot leave a Finally block with '{stmt}'"),
	entry("WB2405", Error, "'{stmt}' needs 'On Error GoTo' in the same procedure"),
```

Edit: `internal/wasbas/diag/catalog.go`
Old:
```go
	entry("WB4003", Error, "Only declarations may appear at the top level of module '{module}'"),
```
New:
```go
	entry("WB4003", Error, "Only declarations may appear at the top level of module '{module}'"),
	entry("WB4004", Error, "'{feature}' is only available in QB mode; put '$DIALECT: QB on line 1"),
	entry("WB4101", Error, "'{feature}' reads or writes DOS memory or hardware ports, which WasBas does not have"),
	entry("WB4103", Error, "'{feature}' is not supported in QB mode"),
	entry("WB4104", Error, "Event trapping ('{feature}') is not supported in QB mode; poll InKey$ or Timer in a loop"),
	entry("WB4106", Error, "'{name}' is used as an array and as a variable; QB mode needs different names"),
	entry("WB4107", Error, "A multi-line 'DEF FN' is not supported in QB mode; use a FUNCTION"),
	entry("WB4108", Error, "'{feature}' needs a printer, which WasBas does not have; use PRINT"),
```

- [ ] **Step 5: Run the catalog tests and see them pass**

```bash
go test ./internal/wasbas/diag/ -count=1
```
Expected: `ok  aurago/internal/wasbas/diag`.

- [ ] **Step 6: Run the i18n test and see it fail**

```bash
go test ./ui -run '(?i)(TestWasBasTranslations)' -count=1
```
Expected: FAIL, with `en.json wasbas.diag.WB1033 = "", want the catalog template "Option Base must be 0 or 1"` and 14 more lines of that form.

- [ ] **Step 7: Add the keys to en.json**

Edit: `ui/lang/wasbas/en.json`
Old:
```json
  "wasbas.diag.WB1032": "A positional argument cannot follow a named argument",
```
New:
```json
  "wasbas.diag.WB1032": "A positional argument cannot follow a named argument",
  "wasbas.diag.WB1033": "Option Base must be 0 or 1",
  "wasbas.diag.WB1034": "'$DIALECT' must be on line 1",
```

Edit: `ui/lang/wasbas/en.json`
Old:
```json
  "wasbas.diag.WB2016": "'Static' is only allowed inside a Sub or Function",
```
New:
```json
  "wasbas.diag.WB2016": "'Static' is only allowed inside a Sub or Function",
  "wasbas.diag.WB2017": "'{name}' is declared As {type}; the suffix '{suffix}' names a different type",
  "wasbas.diag.WB2018": "DECLARE {kind} '{name}' does not match a {kind} with that name and parameter count in this file",
```

Edit: `ui/lang/wasbas/en.json`
Old:
```json
  "wasbas.diag.WB2132": "{cast} cannot convert {from} to {to}",
```
New:
```json
  "wasbas.diag.WB2132": "{cast} cannot convert {from} to {to}",
  "wasbas.diag.WB2133": "A fixed-length string needs a constant length from 1 to 32767 and is allowed only in Dim, Static, Shared, Common and TYPE fields",
  "wasbas.diag.WB2134": "'Shared' is only allowed inside a Sub or Function",
  "wasbas.diag.WB2135": "'Swap' needs two variables of the same type, found {left} and {right}",
```

Edit: `ui/lang/wasbas/en.json`
Old:
```json
  "wasbas.diag.WB2404": "Cannot leave a Finally block with '{stmt}'",
```
New:
```json
  "wasbas.diag.WB2404": "Cannot leave a Finally block with '{stmt}'",
  "wasbas.diag.WB2405": "'{stmt}' needs 'On Error GoTo' in the same procedure",
```

Edit: `ui/lang/wasbas/en.json`
Old:
```json
  "wasbas.diag.WB4003": "Only declarations may appear at the top level of module '{module}'",
```
New:
```json
  "wasbas.diag.WB4003": "Only declarations may appear at the top level of module '{module}'",
  "wasbas.diag.WB4004": "'{feature}' is only available in QB mode; put '$DIALECT: QB on line 1",
  "wasbas.diag.WB4101": "'{feature}' reads or writes DOS memory or hardware ports, which WasBas does not have",
  "wasbas.diag.WB4103": "'{feature}' is not supported in QB mode",
  "wasbas.diag.WB4104": "Event trapping ('{feature}') is not supported in QB mode; poll InKey$ or Timer in a loop",
  "wasbas.diag.WB4106": "'{name}' is used as an array and as a variable; QB mode needs different names",
  "wasbas.diag.WB4107": "A multi-line 'DEF FN' is not supported in QB mode; use a FUNCTION",
  "wasbas.diag.WB4108": "'{feature}' needs a printer, which WasBas does not have; use PRINT",
```

- [ ] **Step 8: Add the German texts to de.json**

The texts use the informal "du" form of the existing `de.json` (for example `verwende {fn}` in WB2105). WB2018 keeps `{kind}` twice.

Edit: `ui/lang/wasbas/de.json`
Old:
```json
  "wasbas.diag.WB1032": "Ein Positionsargument kann nicht auf ein benanntes Argument folgen",
```
New:
```json
  "wasbas.diag.WB1032": "Ein Positionsargument kann nicht auf ein benanntes Argument folgen",
  "wasbas.diag.WB1033": "Option Base muss 0 oder 1 sein",
  "wasbas.diag.WB1034": "'$DIALECT' muss in Zeile 1 stehen",
```

Edit: `ui/lang/wasbas/de.json`
Old:
```json
  "wasbas.diag.WB2016": "'Static' ist nur innerhalb einer Sub oder Function erlaubt",
```
New:
```json
  "wasbas.diag.WB2016": "'Static' ist nur innerhalb einer Sub oder Function erlaubt",
  "wasbas.diag.WB2017": "'{name}' ist als {type} deklariert; das Suffix '{suffix}' bezeichnet einen anderen Typ",
  "wasbas.diag.WB2018": "DECLARE {kind} '{name}' passt zu keiner {kind} mit diesem Namen und dieser Parameterzahl in dieser Datei",
```

Edit: `ui/lang/wasbas/de.json`
Old:
```json
  "wasbas.diag.WB2132": "{cast} kann {from} nicht in {to} umwandeln",
```
New:
```json
  "wasbas.diag.WB2132": "{cast} kann {from} nicht in {to} umwandeln",
  "wasbas.diag.WB2133": "Ein String fester Länge braucht eine konstante Länge von 1 bis 32767 und ist nur in Dim, Static, Shared, Common und TYPE-Feldern erlaubt",
  "wasbas.diag.WB2134": "'Shared' ist nur innerhalb einer Sub oder Function erlaubt",
  "wasbas.diag.WB2135": "'Swap' braucht zwei Variablen desselben Typs, gefunden: {left} und {right}",
```

Edit: `ui/lang/wasbas/de.json`
Old:
```json
  "wasbas.diag.WB2404": "Ein Finally-Block kann nicht mit '{stmt}' verlassen werden",
```
New:
```json
  "wasbas.diag.WB2404": "Ein Finally-Block kann nicht mit '{stmt}' verlassen werden",
  "wasbas.diag.WB2405": "'{stmt}' braucht 'On Error GoTo' in derselben Prozedur",
```

Edit: `ui/lang/wasbas/de.json`
Old:
```json
  "wasbas.diag.WB4003": "Im Modul '{module}' sind auf oberster Ebene nur Deklarationen erlaubt",
```
New:
```json
  "wasbas.diag.WB4003": "Im Modul '{module}' sind auf oberster Ebene nur Deklarationen erlaubt",
  "wasbas.diag.WB4004": "'{feature}' gibt es nur im QB-Modus; schreibe '$DIALECT: QB in Zeile 1",
  "wasbas.diag.WB4101": "'{feature}' liest oder schreibt DOS-Speicher oder Hardware-Ports, die es in WasBas nicht gibt",
  "wasbas.diag.WB4103": "'{feature}' wird im QB-Modus nicht unterstützt",
  "wasbas.diag.WB4104": "Ereignisbehandlung ('{feature}') wird im QB-Modus nicht unterstützt; frage InKey$ oder Timer in einer Schleife ab",
  "wasbas.diag.WB4106": "'{name}' wird als Array und als Variable verwendet; der QB-Modus braucht verschiedene Namen",
  "wasbas.diag.WB4107": "Ein mehrzeiliges 'DEF FN' wird im QB-Modus nicht unterstützt; verwende eine FUNCTION",
  "wasbas.diag.WB4108": "'{feature}' braucht einen Drucker, den es in WasBas nicht gibt; verwende PRINT",
```

- [ ] **Step 9: Copy en.json byte for byte to the 14 other locales**

```bash
for l in cs da el es fr hi it ja nl no pl pt sv zh; do cp ui/lang/wasbas/en.json "ui/lang/wasbas/$l.json"; done
```
Expected: no output.

- [ ] **Step 10: Run the i18n test and see it pass**

```bash
go test ./ui -run '(?i)(TestWasBasTranslations)' -count=1
```
Expected: `ok  aurago/ui`.

- [ ] **Step 11: Run the sema coverage test and see it fail**

```bash
go test ./internal/wasbas/sema/ -run '(?i)(TestCoverage)' -count=1
```
Expected: FAIL with `catalog codes without a sema expectation: WB1033 WB1034 WB2017 WB2018 WB2133 WB2134 WB2135 WB2405 WB4004 WB4101 WB4103 WB4104 WB4106 WB4107 WB4108`.

- [ ] **Step 12: Impact check for TestCoverage**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "TestCoverage" --direction upstream --repo .
```
Expected: no upstream callers; risk LOW or UNKNOWN. There are two `TestCoverage` functions (sema and manual). On UNKNOWN, confirm with `git grep -n "func TestCoverage" -- internal/wasbas` and go on. On HIGH or CRITICAL, stop and report.

- [ ] **Step 13: Add the pending set**

Edit: `internal/wasbas/sema/coverage_test.go`
Old:
```go
// TestCoverage requires every WB1-WB4 catalog code to appear in an expectation
// of some testdata/sema program (Part 0 section 8.2).
func TestCoverage(t *testing.T) {
```
New:
```go
// pending lists the P4b codes whose sema expectations arrive with later tasks
// (P4b Part 0 section 10.1). B2 removes its own codes and those of Part A
// except WB4004, B3 removes WB2135 and WB2405, and A5 removes WB4004 and
// deletes the set.
var pending = map[diag.Code]bool{
	"WB1033": true, "WB1034": true, "WB2017": true, "WB2018": true, "WB2133": true,
	"WB2134": true, "WB2135": true, "WB2405": true, "WB4004": true, "WB4101": true,
	"WB4103": true, "WB4104": true, "WB4106": true, "WB4107": true, "WB4108": true,
}

// TestCoverage requires every WB1-WB4 catalog code to appear in an expectation
// of some testdata/sema program (Part 0 section 8.2), except the pending ones.
func TestCoverage(t *testing.T) {
```

Edit: `internal/wasbas/sema/coverage_test.go`
Old:
```go
		if needsExpect(e.Code) && !seen[e.Code] {
```
New:
```go
		if needsExpect(e.Code) && !seen[e.Code] && !pending[e.Code] {
```

- [ ] **Step 14: Run the sema coverage test and see it pass**

```bash
go test ./internal/wasbas/sema/ -run '(?i)(TestCoverage|TestExpect)' -count=1
```
Expected: `ok  aurago/internal/wasbas/sema`.

- [ ] **Step 15: Impact checks for the conformance symbols**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "Prefixes" --direction upstream --repo .
```
Expected: callers `Prefix` and `Load` in `internal/wasbas/conformance`; risk LOW or UNKNOWN. On UNKNOWN, confirm with `git grep -n "Prefixes" -- internal/wasbas cmd scripts` (only `conformance.go`). On HIGH or CRITICAL, stop and report.

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "TestCorpusLint" --direction upstream --repo .
```
Expected: no callers. Confirm UNKNOWN with `git grep -n "TestCorpusLint" -- internal/wasbas/conformance`.

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "TestCorpusCounts" --direction upstream --repo .
```
Expected: no callers. Confirm UNKNOWN with `git grep -n "TestCorpusCounts" -- internal/wasbas/conformance`.

- [ ] **Step 16: Write the failing conformance test**

Edit: `internal/wasbas/conformance/conformance_test.go`
Old:
```go
func TestLoadRejectsBadCorpus(t *testing.T) {
```
New:
```go
// TestLoadAcceptsQBPrefixes loads one qb_ and one qbc_ case (P4b-24) and pins
// the lint's line limits: 200 for qbc_, 80 for every other prefix.
func TestLoadAcceptsQBPrefixes(t *testing.T) {
	var pairs []string
	for _, p := range []string{"qb_", "qbc_"} {
		pairs = append(pairs, p+"probe.bas", "'$DIALECT: QB\n' "+p+"probe: prefix check\nPRINT 1\n", p+"probe.out", " 1\n")
	}
	cases, err := Load(writeCaseFiles(t, pairs...))
	if err != nil {
		t.Fatal(err)
	}
	if len(cases) != 2 || Prefix(cases[0].Name) != "qb_" || Prefix(cases[1].Name) != "qbc_" {
		t.Fatalf("loaded %d cases with the wrong prefixes", len(cases))
	}
	if lineLimit("qbc_probe") != 200 || lineLimit("qb_probe") != 80 || lineLimit("fmt_probe") != 80 {
		t.Error("the lint allows 200 lines for qbc_ and 80 for every other prefix")
	}
}

func TestLoadRejectsBadCorpus(t *testing.T) {
```

- [ ] **Step 17: Run it and see it fail**

```bash
go test ./internal/wasbas/conformance/ -run '(?i)(TestLoadAcceptsQBPrefixes)' -count=1
```
Expected: FAIL to build with `undefined: lineLimit`.

- [ ] **Step 18: Add the prefixes, the lint limit and the counts rule**

Edit: `internal/wasbas/conformance/conformance.go`
Old:
```go
var Prefixes = []string{"fmt_", "num_", "str_", "ctl_", "proc_", "arr_", "type_", "io_", "data_", "rnd_", "math_", "err_", "yield_", "cls_", "fn_", "gen_", "exc_"}
```
New:
```go
var Prefixes = []string{"fmt_", "num_", "str_", "ctl_", "proc_", "arr_", "type_", "io_", "data_", "rnd_", "math_", "err_", "yield_", "cls_", "fn_", "gen_", "exc_", "qb_", "qbc_"}
```

Edit: `internal/wasbas/conformance/conformance_test.go`
Old:
```go
		if len(lines) > 80 {
			t.Errorf("%s.bas: %d lines; keep conformance programs short (<= 80)", c.Name, len(lines))
		}
```
New:
```go
		if limit := lineLimit(c.Name); len(lines) > limit {
			t.Errorf("%s.bas: %d lines; keep conformance programs short (<= %d)", c.Name, len(lines), limit)
		}
```

Edit: `internal/wasbas/conformance/conformance_test.go`
Old:
```go
// TestCorpusLint checks the real corpus: names, directives and files (through
// Load) plus the statically checkable corpus rules of Part 0 section 8.1.
```
New:
```go
// lineLimit is the lint's line limit for a case: 200 for the QB corpus (qbc_),
// 80 for every other prefix (P4b-24).
func lineLimit(name string) int {
	if strings.HasPrefix(name, "qbc_") {
		return 200
	}
	return 80
}

// TestCorpusLint checks the real corpus: names, directives and files (through
// Load) plus the statically checkable corpus rules of Part 0 section 8.1.
```

Edit: `internal/wasbas/conformance/coverage_test.go`
Old:
```go
	if len(cases) < 300 {
		t.Errorf("corpus has %d cases, need >= 300", len(cases))
	}
```
New:
```go
	if n := len(cases) - count["qbc_"]; n < 300 {
		t.Errorf("corpus has %d cases outside qbc_, need >= 300", n)
	}
```

- [ ] **Step 19: Run the conformance checks and see them pass**

```bash
go test ./internal/wasbas/conformance/ -run '(?i)(TestLoad|TestCorpusLint|TestCorpusCounts|TestDirectivesOnlyInLeadingBlock)' -count=1
```
Expected: `ok  aurago/internal/wasbas/conformance`.

- [ ] **Step 20: Set the handbook coverage to partial (P4b-23)**

Edit: `documentation/wasbas-manual/manual.json`
Old:
```json
  "coverage": "complete",
```
New:
```json
  "coverage": "partial",
```

- [ ] **Step 21: Rebuild the handbook HTML (rule P4b-23)**

The catalog and `manual.json` are hashed inputs.

```bash
node scripts/wasbas-manual/build.mjs --html-only
```
Expected: the build finishes with exit code 0 and reports the HTML outputs written. Coverage is partial, so missing entries for the new codes are only listed.

```bash
git status --porcelain --untracked-files=all -- ui/wasbas-manual
```
Expected: a list of modified files under `ui/wasbas-manual/`, at least ` M ui/wasbas-manual/build.json`. These are the files the commit step adds.

- [ ] **Step 22: Run the handbook checks**

```bash
go test ./internal/wasbas/manual -run '(?i)(TestFresh|TestCoverage)' -count=1
```
Expected: `ok  aurago/internal/wasbas/manual`. `TestFresh` may log `warning: pdf.inputHash … the PDF is stale`, which is allowed while coverage is partial. `TestCoverage` logs `coverage is partial: N of M names have no entry`.

- [ ] **Step 23: Run the ui guards**

```bash
go test ./ui -run '(?i)(wasbas|ShippedWebAssetsLoadNothingExternal)' -count=1
```
Expected: `ok  aurago/ui`.

- [ ] **Step 24: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): P4b catalog codes, i18n, pending set, qb_/qbc_ corpus prefixes" -- internal/wasbas/diag/catalog.go internal/wasbas/diag/catalog_test.go ui/lang/wasbas/en.json ui/lang/wasbas/de.json ui/lang/wasbas/cs.json ui/lang/wasbas/da.json ui/lang/wasbas/el.json ui/lang/wasbas/es.json ui/lang/wasbas/fr.json ui/lang/wasbas/hi.json ui/lang/wasbas/it.json ui/lang/wasbas/ja.json ui/lang/wasbas/nl.json ui/lang/wasbas/no.json ui/lang/wasbas/pl.json ui/lang/wasbas/pt.json ui/lang/wasbas/sv.json ui/lang/wasbas/zh.json internal/wasbas/sema/coverage_test.go internal/wasbas/conformance/conformance.go internal/wasbas/conformance/conformance_test.go internal/wasbas/conformance/coverage_test.go documentation/wasbas-manual/manual.json $(git status --porcelain --untracked-files=all -- ui/wasbas-manual | cut -c4-)
```
Expected:
- `detect-changes` lists the edited symbols. A partial or UNKNOWN result is expected for WasBas; note it in the report.
- `commit-paths.sh` prints one commit with the listed files.

# WasBas P4b — Part B: types, builtins, sema, catalog (continued)

### Task B1: Small integer types, fixed strings, builtin dialect fields, C-functions, tie-break, reference, Byte handbook fix

**Files:**
- Create:
  - `internal/wasbas/types/small.go`
  - `internal/wasbas/types/fixed.go`
  - `internal/wasbas/types/small_test.go`
  - `internal/wasbas/builtins/qb.go`
  - `internal/wasbas/testdata/sema/small_types.bas`
- Modify:
  - `internal/wasbas/types/types.go`, `internal/wasbas/types/const.go`, `internal/wasbas/types/types_test.go`
  - `internal/wasbas/builtins/builtins.go`, `internal/wasbas/builtins/builtins_test.go`
  - `internal/wasbas/reference/reference.go`, `internal/wasbas/reference/reference_test.go`
  - `internal/wasbas/sema/calls.go`, `internal/wasbas/sema/args.go`, `internal/wasbas/sema/convert.go`, `internal/wasbas/sema/expr.go`
  - `documentation/wasbas-manual/en/12-types.md`, `documentation/wasbas-manual/en/appendix/a-compile-errors.md`
  - `ui/wasbas-manual/` (outputs of `--html-only`)
- Test:
  - `go test ./internal/wasbas/types/ ./internal/wasbas/builtins/ ./internal/wasbas/reference/ ./internal/wasbas/sema/`
  - lower `TestBuiltinBindings`
  - format `TestFormatCorpus`
  - manual `TestFresh`, `TestCoverage` and `TestExamples`
  - the ui guards

**Minimal tests (P4b-1, §12 B1):**
- one `types` table test with 10 rows: Widens, Promote, IntRange, plus the tie-break order;
- builtins pins for the four C-functions and `LookupIn`;
- `testdata/sema/small_types.bas`: WB2105 without `CByte`, and the tie-break picks the `Short` overload.

**Tests this task breaks, and how it fixes them:**
- `types.TestPrimitiveAndStruct` pins `Primitive("Byte") == nil`. It now pins `TByte` and `UInteger` → nil.
- `builtins.TestTableOrder` gets the four new entries (`p4bOrder`).
- `builtins.TestRegistryInvariants` now allows Phase 4, also checks `QB` overloads, and knows `BindPrelude`.
- `reference.TestDocumentShape` pins the types list, which now has ten names.
- manual `TestExamples`: the two `As Byte` examples expect WB2006, which no longer happens. They now use `As Decimal`.
- manual `TestFresh`: the reference document (types, builtins) and the handbook are hashed inputs, so `--html-only` is rerun.

- [ ] **Step 1: Impact checks for the edited `types` symbols**

Run each command separately. For each one:
- on HIGH or CRITICAL, stop and report;
- on UNKNOWN, confirm the callers with the given `git grep -n` and continue.

`Widens` and `Promote` are P4b hot spots. For the old kinds, the changes keep every result.

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "Widens" --direction upstream --repo .
```
Expected: callers in `internal/wasbas/sema` and `internal/wasbas/lower`. On UNKNOWN: `git grep -n "types.Widens(" -- internal/wasbas`.

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "Promote" --direction upstream --repo .
```
Expected: callers in `sema/expr.go` and lower. On UNKNOWN: `git grep -n "types.Promote(" -- internal/wasbas`.

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "IsNumeric" --direction upstream --repo .
```
Expected: callers in sema and lower. On UNKNOWN: `git grep -n "types.IsNumeric(" -- internal/wasbas`.

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "IsInteger" --direction upstream --repo .
```
Expected: callers in sema and lower. On UNKNOWN: `git grep -n "types.IsInteger(" -- internal/wasbas`.

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "Primitive" --direction upstream --repo .
```
Expected: `namedType` in `sema/symbols.go` and the reference test. On UNKNOWN: `git grep -n "types.Primitive(" -- internal/wasbas`.

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "NewInt" --direction upstream --repo .
```
Expected: callers in types, sema and lower. On UNKNOWN: `git grep -n "NewInt(" -- internal/wasbas`.

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "Convert" --direction upstream --repo .
```
Expected: callers in sema (`coerce`, `fold`, const declarations) and lower. If the name is ambiguous, take the function in `internal/wasbas/types/const.go`. On UNKNOWN: `git grep -n "types.Convert(" -- internal/wasbas`.

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "FoldUnary" --direction upstream --repo .
```
Expected: `unary` in `sema/expr.go`. On UNKNOWN: `git grep -n "FoldUnary(" -- internal/wasbas`.

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "FoldBinary" --direction upstream --repo .
```
Expected: `fold` in `sema/expr.go`. On UNKNOWN: `git grep -n "FoldBinary(" -- internal/wasbas`.

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "concatText" --direction upstream --repo .
```
Expected: `foldConcat`. On UNKNOWN: `git grep -n "concatText(" -- internal/wasbas/types`.

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "String" --direction upstream --repo .
```
Expected: an ambiguous answer. Take the `ConstValue.String` method in `internal/wasbas/types/const.go`. On UNKNOWN: `git grep -n "\.String()" -- internal/wasbas/sema/symbols.go internal/wasbas/sema/decls.go`. Only messages and the symbol index use the text.

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "TestPrimitiveAndStruct" --direction upstream --repo .
```
Expected: no callers. On UNKNOWN: `git grep -n "TestPrimitiveAndStruct" -- internal/wasbas/types`.

- [ ] **Step 2: Write the failing types test and fix the Primitive pin**

File: `internal/wasbas/types/small_test.go`
```go
package types

import "testing"

// TestSmallTypes pins the P4b small-integer rules (Part 0 sections 6.1 and
// 6.6): widening, promotion, ranges and the overload tie-break order.
func TestSmallTypes(t *testing.T) {
	rangeIs := func(ty Type, lo, hi int64) bool {
		l, h := IntRange(ty)
		return l == lo && h == hi
	}
	cases := []struct {
		name string
		ok   bool
	}{
		{"Byte widens to UShort", Widens(TByte, TUShort)},
		{"SByte does not widen to UShort", !Widens(TSByte, TUShort)},
		{"Short widens to Single", Widens(TShort, TSingle)},
		{"Integer does not widen to Short", !Widens(TInteger, TShort)},
		{"Byte+SByte is Short", Promote(TByte, TSByte) == TShort},
		{"Short+UShort is Integer", Promote(TShort, TUShort) == TInteger},
		{"Byte+Single is Single", Promote(TByte, TSingle) == TSingle},
		{"UShort range", rangeIs(TUShort, 0, 65535)},
		{"SByte range", rangeIs(TSByte, -128, 127)},
		{"Short ranks below Integer", NarrowerOrEqual(TShort, TInteger) && !NarrowerOrEqual(TInteger, TShort) && NarrowerOrEqual(TSByte, TUShort)},
	}
	for _, c := range cases {
		if !c.ok {
			t.Error(c.name)
		}
	}
}
```

Edit: `internal/wasbas/types/types_test.go`
Old:
```go
	if Primitive("lOnG") != TLong || Primitive("string") != TString || Primitive("Byte") != nil || Primitive("Point") != nil {
```
New:
```go
	if Primitive("lOnG") != TLong || Primitive("string") != TString || Primitive("Byte") != TByte || Primitive("UInteger") != nil || Primitive("Point") != nil {
```

- [ ] **Step 3: Run the types tests and see them fail**

```bash
go test ./internal/wasbas/types/ -count=1
```
Expected: FAIL to build, with `undefined: TByte` (and `TSByte`, `TShort`, `TUShort`, `NarrowerOrEqual`, `IntRange`).

- [ ] **Step 4: Create `types/small.go`**

File: `internal/wasbas/types/small.go`
```go
package types

import "math"

// The small integer types of P4b-7 (Part 0 section 6.1). They exist in both
// dialects; QB's INTEGER is Short.
var (
	TByte   Type = &Basic{Byte, "Byte"}
	TSByte  Type = &Basic{SByte, "SByte"}
	TShort  Type = &Basic{Short, "Short"}
	TUShort Type = &Basic{UShort, "UShort"}
)

func isSmallKind(k Kind) bool { return k == Byte || k == SByte || k == Short || k == UShort }

// IsSmallInt reports Byte, SByte, Short or UShort.
func IsSmallInt(t Type) bool { return isSmallKind(kindOf(t)) }

// IntRange returns the value range of an integer type: Integer, Long and the
// four small kinds. Any other type gives (0, 0).
func IntRange(t Type) (lo, hi int64) {
	switch kindOf(t) {
	case Byte:
		return 0, math.MaxUint8
	case SByte:
		return math.MinInt8, math.MaxInt8
	case Short:
		return math.MinInt16, math.MaxInt16
	case UShort:
		return 0, math.MaxUint16
	case Integer:
		return math.MinInt32, math.MaxInt32
	case Long:
		return math.MinInt64, math.MaxInt64
	}
	return 0, 0
}

// NarrowKind is the ir.NarrowKind range code of a small type (P4b-10): 1 SByte,
// 2 Byte, 3 Short, 4 UShort; 0 for every other type.
func NarrowKind(t Type) int64 {
	switch kindOf(t) {
	case SByte:
		return 1
	case Byte:
		return 2
	case Short:
		return 3
	case UShort:
		return 4
	}
	return 0
}

// wideNumeric reports Integer, Long, Single and Double: the types every small
// kind widens to.
func wideNumeric(k Kind) bool { return k == Integer || k == Long || k == Single || k == Double }

// smallWidens decides Widens when either side is a small kind (handled true):
// Byte widens to UShort and Short, SByte to Short, and every small kind to
// Integer, Long, Single and Double. No other type widens to a small kind.
func smallWidens(from, to Type) (ok, handled bool) {
	fk, tk := kindOf(from), kindOf(to)
	if !isSmallKind(fk) && !isSmallKind(tk) {
		return false, false
	}
	switch fk {
	case Byte:
		return tk == UShort || tk == Short || wideNumeric(tk), true
	case SByte:
		return tk == Short || wideNumeric(tk), true
	case Short, UShort:
		return wideNumeric(tk), true
	}
	return false, true
}

// smallPromote decides Promote when either operand is a small kind (handled
// true): a widening pair gives the wider type (the same kind gives that kind),
// Byte+SByte gives Short, and SByte+UShort or Short+UShort give Integer. With a
// float a small kind acts like Integer, which the widening pair already gives.
func smallPromote(a, b Type) (t Type, handled bool) {
	if !IsSmallInt(a) && !IsSmallInt(b) {
		return nil, false
	}
	ka, kb := kindOf(a), kindOf(b)
	switch {
	case !IsNumeric(a) || !IsNumeric(b):
		return nil, true
	case Widens(a, b):
		return b, true
	case Widens(b, a):
		return a, true
	case ka == Byte && kb == SByte, ka == SByte && kb == Byte:
		return TShort, true
	}
	return TInteger, true
}

// tieRank is the overload tie-break rank of P4b Part 0 section 6.6: Byte and
// SByte 0, Short and UShort 1, Integer 2, Long 3, Single 4, Double 5; -1 for
// every other type.
func tieRank(t Type) int {
	switch kindOf(t) {
	case Byte, SByte:
		return 0
	case Short, UShort:
		return 1
	case Integer:
		return 2
	case Long:
		return 3
	case Single:
		return 4
	case Double:
		return 5
	}
	return -1
}

// NarrowerOrEqual is the overload order of section 6.6: a widens to b, or both
// are numeric and a's tie-break rank is at most b's. For the P1 types it is
// exactly Widens.
func NarrowerOrEqual(a, b Type) bool {
	if Widens(a, b) {
		return true
	}
	ra, rb := tieRank(a), tieRank(b)
	return ra >= 0 && rb >= 0 && ra <= rb
}

// wrapSmall wraps v to the width of a small kind; other kinds keep v.
func wrapSmall(k Kind, v int64) int64 {
	switch k {
	case Byte:
		return int64(uint8(v))
	case SByte:
		return int64(int8(v))
	case Short:
		return int64(int16(v))
	case UShort:
		return int64(uint16(v))
	}
	return v
}

// convertSmall is Convert when either side is a small kind (handled true).
// Integer, Long, Boolean, enum and small values convert to a small kind inside
// its IntRange, floats after rounding half to even; out of range is
// ErrOverflow, a String ErrMismatch. A small value converts to any other type
// like an Integer.
func convertSmall(c ConstValue, to Type) (r ConstValue, handled bool, err error) {
	from, dst := kindOf(c.Type), kindOf(to)
	if !isSmallKind(dst) {
		if !isSmallKind(from) {
			return ConstValue{}, false, nil
		}
		r, err = Convert(ConstValue{Type: TInteger, I: c.I}, to)
		return r, true, err
	}
	lo, hi := IntRange(to)
	v := c.I
	switch {
	case from == Integer || from == Long || from == Boolean || from == Enum || isSmallKind(from):
	case from == Single || from == Double:
		if math.IsNaN(c.F) || c.F < float64(lo)-0.5 || c.F >= float64(hi)+0.5 {
			return ConstValue{}, true, ErrOverflow
		}
		v = int64(math.RoundToEven(c.F))
	default:
		return ConstValue{}, true, ErrMismatch
	}
	if v < lo || v > hi {
		return ConstValue{}, true, ErrOverflow
	}
	return ConstValue{Type: to, I: v}, true, nil
}

// smallResult is r as a constant of the small type t: ErrOverflow outside
// IntRange when checked, else wrapped.
func smallResult(t Type, r int64, checked bool) (ConstValue, error) {
	if lo, hi := IntRange(t); checked && (r < lo || r > hi) {
		return ConstValue{}, ErrOverflow
	}
	return NewInt(t, r), nil
}

// foldSmallUnary folds -x, +x and Not x on a small constant.
func foldSmallUnary(op Op, x ConstValue, checked bool) (ConstValue, error) {
	switch op {
	case OpPlus:
		return x, nil
	case OpNeg:
		return smallResult(x.Type, -x.I, checked)
	case OpNot:
		return NewInt(x.Type, ^x.I), nil
	}
	return ConstValue{}, ErrMismatch
}

// foldSmall folds x op y on two small constants of the same type: the
// comparisons, + - * \ Mod and the bitwise operators. '/' and '^' never get
// here because sema converts their operands to a float first.
func foldSmall(op Op, x, y ConstValue, checked bool) (ConstValue, error) {
	switch op {
	case OpEq, OpNe, OpLt, OpLe, OpGt, OpGe:
		return foldCompare(op, ConstValue{Type: TInteger, I: x.I}, ConstValue{Type: TInteger, I: y.I})
	case OpAdd:
		return smallResult(x.Type, x.I+y.I, checked)
	case OpSub:
		return smallResult(x.Type, x.I-y.I, checked)
	case OpMul:
		return smallResult(x.Type, x.I*y.I, checked)
	case OpIntDiv, OpMod:
		if y.I == 0 {
			return ConstValue{}, ErrDivZero
		}
		if op == OpMod {
			return ConstValue{Type: x.Type, I: x.I % y.I}, nil
		}
		return smallResult(x.Type, x.I/y.I, checked)
	case OpAnd, OpOr, OpXor, OpEqv, OpImp:
		return NewInt(x.Type, bits(op, x.I, y.I)), nil
	}
	return ConstValue{}, ErrMismatch
}
```

- [ ] **Step 5: Create `types/fixed.go`**

File: `internal/wasbas/types/fixed.go`
```go
package types

import (
	"strconv"
	"sync"
)

// FixedStringType is QB's STRING * N (P4b-11): the declared type of a
// variable, TYPE field or array element. An expression that reads one has
// type String; every store pads or truncates to N.
type FixedStringType struct{ N int }

// Kind returns FixedString.
func (f *FixedStringType) Kind() Kind { return FixedString }

// String returns "String * N".
func (f *FixedStringType) String() string { return "String * " + strconv.Itoa(f.N) }

var fixedMu sync.Mutex

var fixedTypes = map[int]*FixedStringType{}

// FixedStringOf interns: equal n give the same pointer.
func FixedStringOf(n int) *FixedStringType {
	fixedMu.Lock()
	defer fixedMu.Unlock()
	if f, ok := fixedTypes[n]; ok {
		return f
	}
	f := &FixedStringType{N: n}
	fixedTypes[n] = f
	return f
}
```

- [ ] **Step 6: Add the kinds, predicates, hooks, `Primitive` names and `Field.Base` to types.go**

Edit: `internal/wasbas/types/types.go`
Old:
```go
	Enum
	Nothing
)
```
New:
```go
	Enum
	Nothing
	// P4b (section 6.1): appended, so the kinds above keep their values.
	Byte
	SByte
	Short
	UShort
	FixedString
)
```

Edit: `internal/wasbas/types/types.go`
Old:
```go
	Dims     []Dim
	ReadOnly bool
}
```
New:
```go
	Dims     []Dim
	ReadOnly bool
	Base     int // default lower bound of an array field from OPTION BASE (P4b-12)
}
```

Edit: `internal/wasbas/types/types.go`
Old:
```go
// IsNumeric reports Integer, Long, Single or Double.
func IsNumeric(t Type) bool {
	k := kindOf(t)
	return k == Integer || k == Long || k == Single || k == Double
}

// IsInteger reports Integer or Long.
func IsInteger(t Type) bool {
	k := kindOf(t)
	return k == Integer || k == Long
}
```
New:
```go
// IsNumeric reports Integer, Long, Single, Double or a small integer kind.
func IsNumeric(t Type) bool {
	k := kindOf(t)
	return k == Integer || k == Long || k == Single || k == Double || isSmallKind(k)
}

// IsInteger reports Integer, Long or a small integer kind.
func IsInteger(t Type) bool {
	k := kindOf(t)
	return k == Integer || k == Long || isSmallKind(k)
}
```

Edit: `internal/wasbas/types/types.go`
Old:
```go
	if Identical(from, to) || refWidens(from, to) {
		return true
	}
	rf, rt := numericRank(from), numericRank(to)
```
New:
```go
	if Identical(from, to) || refWidens(from, to) {
		return true
	}
	if ok, handled := smallWidens(from, to); handled {
		return ok
	}
	rf, rt := numericRank(from), numericRank(to)
```

Edit: `internal/wasbas/types/types.go`
Old:
```go
func Promote(a, b Type) Type {
	ra, rb := numericRank(a), numericRank(b)
```
New:
```go
func Promote(a, b Type) Type {
	if t, handled := smallPromote(a, b); handled {
		return t
	}
	ra, rb := numericRank(a), numericRank(b)
```

Edit: `internal/wasbas/types/types.go`
Old:
```go
// Primitive maps "integer", "long", "single", "double", "boolean", "string"
// (case-insensitive) to the basic type; nil otherwise.
```
New:
```go
// Primitive maps "integer", "long", "single", "double", "boolean", "string",
// "byte", "sbyte", "short" and "ushort" (case-insensitive) to the basic type;
// nil otherwise. QB's INTEGER and LONG are mapped by sema per file (P4b-8).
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
	case "byte":
		return TByte
	case "sbyte":
		return TSByte
	case "short":
		return TShort
	case "ushort":
		return TUShort
	}
	return nil
}
```

- [ ] **Step 7: Hook the small kinds into const.go**

Edit: `internal/wasbas/types/const.go`
Old:
```go
// NewInt makes an Integer or Long constant; Integer values wrap to 32 bits.
func NewInt(t Type, v int64) ConstValue {
	if kindOf(t) == Integer {
		v = int64(int32(v))
	}
	return ConstValue{Type: t, I: v}
}
```
New:
```go
// NewInt makes an integer constant; Integer values wrap to 32 bits and the
// small kinds to their width.
func NewInt(t Type, v int64) ConstValue {
	if kindOf(t) == Integer {
		v = int64(int32(v))
	}
	return ConstValue{Type: t, I: wrapSmall(kindOf(t), v)}
}
```

Edit: `internal/wasbas/types/const.go`
Old:
```go
	switch kindOf(c.Type) {
	case Integer, Long, Enum:
		return strconv.FormatInt(c.I, 10)
```
New:
```go
	switch kindOf(c.Type) {
	case Integer, Long, Enum, Byte, SByte, Short, UShort:
		return strconv.FormatInt(c.I, 10)
```

Edit: `internal/wasbas/types/const.go`
Old:
```go
func Convert(c ConstValue, to Type) (ConstValue, error) {
	from, dst := kindOf(c.Type), kindOf(to)
```
New:
```go
func Convert(c ConstValue, to Type) (ConstValue, error) {
	if r, handled, err := convertSmall(c, to); handled {
		return r, err
	}
	from, dst := kindOf(c.Type), kindOf(to)
```

Edit: `internal/wasbas/types/const.go`
Old:
```go
func FoldUnary(op Op, x ConstValue, checked bool) (ConstValue, error) {
	k := kindOf(x.Type)
```
New:
```go
func FoldUnary(op Op, x ConstValue, checked bool) (ConstValue, error) {
	k := kindOf(x.Type)
	if isSmallKind(k) {
		return foldSmallUnary(op, x, checked)
	}
```

Edit: `internal/wasbas/types/const.go`
Old:
```go
	if !Identical(x.Type, y.Type) {
		return ConstValue{}, ErrMismatch
	}
	k := kindOf(x.Type)
```
New:
```go
	if !Identical(x.Type, y.Type) {
		return ConstValue{}, ErrMismatch
	}
	k := kindOf(x.Type)
	if isSmallKind(k) {
		return foldSmall(op, x, y, checked)
	}
```

Edit: `internal/wasbas/types/const.go`
Old:
```go
		return c.S, nil
	case Integer, Long, Enum:
```
New:
```go
		return c.S, nil
	case Integer, Long, Enum, Byte, SByte, Short, UShort:
```

- [ ] **Step 8: Run the types tests and see them pass**

```bash
go test ./internal/wasbas/types/ -count=1
```
Expected: `ok  aurago/internal/wasbas/types`. The existing Widens and Promote tables still pass, because the old kinds take the old paths.

- [ ] **Step 9: Impact checks for the builtins and reference symbols**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "collect" --direction upstream --repo .
```
Expected: the `All` initializer only. If the name is ambiguous, take `internal/wasbas/builtins/builtins.go`. On UNKNOWN: `git grep -n "collect()" -- internal/wasbas/builtins`.

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "Builtin" --direction upstream --repo .
```
Expected: the struct is used across builtins, sema, lower, reference and manual. Only fields are appended, and no keyed literal changes meaning. On UNKNOWN: `git grep -n "builtins.Builtin{" -- internal/wasbas` (only `reference_test.go`, which uses keyed fields).

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "describe" --direction upstream --repo .
```
Expected: `build` in `internal/wasbas/reference/reference.go`. On UNKNOWN: `git grep -n "describe(" -- internal/wasbas/reference`.

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "TestTableOrder" --direction upstream --repo .
```
Expected: no callers. On UNKNOWN: `git grep -n "TestTableOrder" -- internal/wasbas/builtins`.

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "TestRegistryInvariants" --direction upstream --repo .
```
Expected: no callers. On UNKNOWN: `git grep -n "TestRegistryInvariants" -- internal/wasbas/builtins`.

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "TestDocumentShape" --direction upstream --repo .
```
Expected: no callers. On UNKNOWN: `git grep -n "TestDocumentShape" -- internal/wasbas/reference`.

- [ ] **Step 10: Write the failing builtins and reference tests**

Edit: `internal/wasbas/builtins/builtins_test.go`
Old:
```go
const p3Sound = "LoadSound PlaySound StopSound FreeSound Sound Beep"
```
New:
```go
const p3Sound = "LoadSound PlaySound StopSound FreeSound Sound Beep"

// p4bOrder is the P4b part of the table order (Phase 4, builtins/qb.go).
const p4bOrder = "CByte CSByte CShort CUShort"
```

Edit: `internal/wasbas/builtins/builtins_test.go`
Old:
```go
	want := tableOrder + " " + p3Order()
```
New:
```go
	want := tableOrder + " " + p3Order() + " " + p4bOrder
```

Edit: `internal/wasbas/builtins/builtins_test.go`
Old:
```go
		if b.DocEN == "" || (b.Phase != 1 && b.Phase != 3) || !cats[b.Category] || len(b.Overloads) == 0 {
```
New:
```go
		if b.DocEN == "" || (b.Phase != 1 && b.Phase != 3 && b.Phase != 4) || !cats[b.Category] || len(b.Overloads) == 0 {
```

Edit: `internal/wasbas/builtins/builtins_test.go`
Old:
```go
		for _, o := range b.Overloads {
			switch o.Bind {
```
New:
```go
		for _, o := range append(append([]Overload(nil), b.Overloads...), b.QB...) {
			switch o.Bind {
```

Edit: `internal/wasbas/builtins/builtins_test.go`
Old:
```go
			case BindIntrinsic:
				if !intr[o.Target] {
					t.Errorf("%s: unknown intrinsic %q", b.Name, o.Target)
				}
			}
```
New:
```go
			case BindIntrinsic:
				if !intr[o.Target] {
					t.Errorf("%s: unknown intrinsic %q", b.Name, o.Target)
				}
			case BindPrelude:
				if !strings.HasPrefix(o.Target, "qb.__Qb") {
					t.Errorf("%s: prelude target %q is not a qb.__Qb procedure", b.Name, o.Target)
				}
			}
```

Edit: `internal/wasbas/builtins/builtins_test.go`
Old:
```go
func TestDollarAliases(t *testing.T) {
```
New:
```go
// TestSmallConversions pins the P4b small-integer conversions (P4b-7): Phase 4,
// visible in both dialects, five overloads each on the "cint" intrinsic with
// the small type as result.
func TestSmallConversions(t *testing.T) {
	want := map[string]types.Type{"CByte": types.TByte, "CSByte": types.TSByte, "CShort": types.TShort, "CUShort": types.TUShort}
	for name, result := range want {
		b := LookupIn(name, false)
		if b == nil || b != LookupIn(name, true) || b.Phase != 4 || b.QBOnly || len(b.Overloads) != 5 {
			t.Errorf("%s = %+v", name, b)
			continue
		}
		for _, o := range b.Overloads {
			if o.Bind != BindIntrinsic || o.Target != "cint" || o.Result != result {
				t.Errorf("%s overload %+v", name, o)
			}
		}
	}
}

func TestDollarAliases(t *testing.T) {
```

Edit: `internal/wasbas/reference/reference_test.go`
Old:
```go
],"types":["Boolean","Double","Integer","Long","Single","String"],"builtins":[{"name":"Len",
```
New:
```go
],"types":["Boolean","Byte","Double","Integer","Long","SByte","Short","Single","String","UShort"],"builtins":[{"name":"Len",
```

- [ ] **Step 11: Run them and see them fail**

```bash
go test ./internal/wasbas/builtins/ ./internal/wasbas/reference/ -count=1
```
Expected:
- the builtins package fails to build with `undefined: LookupIn` and `undefined: BindPrelude`;
- reference FAILs with `document lacks ],"types":["Boolean","Byte",...`.

- [ ] **Step 12: Add the builtin dialect fields, `BindPrelude` and the qb.go entries**

Edit: `internal/wasbas/builtins/builtins.go`
Old:
```go
	BindSpecial
	BindConst
)
```
New:
```go
	BindSpecial
	BindConst
	BindPrelude // Target "<module>.<proc>": a private procedure of a prelude module (P4b-20)
)
```

Edit: `internal/wasbas/builtins/builtins.go`
Old:
```go
// Builtin is one registry entry. Phase is 1 for the P1 builtins and 3 for the P3
// media builtins; DocEN is required.
```
New:
```go
// Builtin is one registry entry. Phase is 1 for the P1 builtins, 3 for the P3
// media builtins and 4 for the P4b builtins; DocEN is required.
```

Edit: `internal/wasbas/builtins/builtins.go`
Old:
```go
	DocDE     string
	Example   string
}
```
New:
```go
	DocDE     string
	Example   string
	QB        []Overload // non-nil: QB files use these overloads instead of Overloads (P4b-20)
	QBOnly    bool       // the entry exists only in QB files
}
```

Edit: `internal/wasbas/builtins/builtins.go`
Old:
```go
	all = append(all, soundBuiltins()...)
	return all
```
New:
```go
	all = append(all, soundBuiltins()...)
	all = append(all, qbBuiltins()...)
	return all
```

File: `internal/wasbas/builtins/qb.go`
```go
package builtins

import "aurago/internal/wasbas/types"

// LookupIn is Lookup for a file of one dialect: a QBOnly entry is invisible
// outside QB files (P4b-20).
func LookupIn(name string, qb bool) *Builtin {
	b := Lookup(name)
	if b != nil && b.QBOnly && !qb {
		return nil
	}
	return b
}

// qbBuiltins are the P4b entries (Phase 4) in table order: the small-integer
// conversions of both dialects (P4b-7).
func qbBuiltins() []*Builtin {
	convertible := []types.Type{tI, tL, tS, tD, tB}
	conv := func(name string, result types.Type, doc string) *Builtin {
		var out []Overload
		for _, t := range convertible {
			out = append(out, ov(BindIntrinsic, "cint", result, arg("x", t)))
		}
		b := fn(name, "math", doc, nil, out...)
		b.Phase = 4
		return b
	}
	return []*Builtin{
		conv("CByte", types.TByte, "Converts x to Byte (0 to 255), rounding half to even; out of range raises error 6."),
		conv("CSByte", types.TSByte, "Converts x to SByte (-128 to 127), rounding half to even; out of range raises error 6."),
		conv("CShort", types.TShort, "Converts x to Short (-32768 to 32767), rounding half to even; out of range raises error 6."),
		conv("CUShort", types.TUShort, "Converts x to UShort (0 to 65535), rounding half to even; out of range raises error 6."),
	}
}
```

- [ ] **Step 13: Add the four types and the `dialect` field to the reference**

Edit: `internal/wasbas/reference/reference.go`
Old:
```go
// basicTypes lists the P1 types in document order.
var basicTypes = []string{"Boolean", "Double", "Integer", "Long", "Single", "String"}
```
New:
```go
// basicTypes lists the basic types in document order: the P1 types and the
// small integer types of P4b-7.
var basicTypes = []string{"Boolean", "Byte", "Double", "Integer", "Long", "SByte", "Short", "Single", "String", "UShort"}
```

Edit: `internal/wasbas/reference/reference.go`
Old:
```go
	Suspends   bool        `json:"suspends"`
	Signatures []signature `json:"signatures"`
}
```
New:
```go
	Suspends   bool        `json:"suspends"`
	Dialect    string      `json:"dialect,omitempty"`
	Signatures []signature `json:"signatures"`
}
```

Edit: `internal/wasbas/reference/reference.go`
Old:
```go
	if lang == "de" && b.DocDE != "" {
		out.Doc = b.DocDE
	}
	return out
```
New:
```go
	if lang == "de" && b.DocDE != "" {
		out.Doc = b.DocDE
	}
	if b.QBOnly {
		out.Dialect = "qb"
	}
	return out
```

- [ ] **Step 14: Run the builtins, reference and lowering-binding tests and see them pass**

```bash
go test ./internal/wasbas/builtins/ ./internal/wasbas/reference/ -count=1
```
Expected: `ok` for both packages.

```bash
go test ./internal/wasbas/lower/ -run '(?i)(TestBuiltinBindings)' -count=1
```
Expected: `ok  aurago/internal/wasbas/lower`. The four new entries use the known intrinsic `cint`.

- [ ] **Step 15: Impact checks for the edited sema functions**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "moreSpecific" --direction upstream --repo .
```
Expected: `mostSpecific` → `resolveOverload` (a P4b hot spot). On UNKNOWN: `git grep -n "moreSpecific(" -- internal/wasbas/sema`.

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "moreSpecificCand" --direction upstream --repo .
```
Expected: `choose` → `bindCall`. On UNKNOWN: `git grep -n "moreSpecificCand(" -- internal/wasbas/sema`.

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "convFn" --direction upstream --repo .
```
Expected: `narrow`. On UNKNOWN: `git grep -n "convFn(" -- internal/wasbas/sema`.

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "binaryTypes" --direction upstream --repo .
```
Expected: `binary` in `sema/expr.go`. On UNKNOWN: `git grep -n "binaryTypes(" -- internal/wasbas`.

- [ ] **Step 16: Write the failing sema program**

File: `internal/wasbas/testdata/sema/small_types.bas`
```basic
' small_types: Byte, SByte, Short, UShort, CByte and the overload tie-break (P4b-7, section 6.6)
Dim n As Integer = 200
Dim b As Byte = n ' expect: WB2105 @3:17
Dim c As Byte = CByte(n)
Dim s As SByte = -5
Dim u As UShort = 65535
Dim h As Short = s + c
Function Pick(a As Short, b As UShort) As String
    Return "short"
End Function
Function Pick(a As Integer, b As Short) As Integer
    Return 2
End Function
Dim r As String = Pick(s, c)
Print b; c; h; u; r
```

What it checks:
- Line 3: a non-constant Integer does not narrow to Byte implicitly (WB2105, `{fn}` = CByte).
- Line 4: `CByte` makes it legal.
- Line 7: SByte + Byte promotes to Short.
- Line 14:
  - `Pick(SByte, Byte)` fits both overloads only by widening.
  - The tie-break ranks `(Short, UShort)` below `(Integer, Short)` in every position, so the String overload wins and no WB2104 follows.
  - Without the tie-break the call is WB2124.

- [ ] **Step 17: Run it and see it fail**

```bash
go test ./internal/wasbas/sema/ -run '(?i)(TestExpect)/(small_types)' -count=1
```
Expected: FAIL with `got: WB2105 @3:17, WB2124 @14:19` and `want: WB2105 @3:17`.

- [ ] **Step 18: Apply the tie-break, the C-function names and integer `\`/`Mod` promotion**

Edit: `internal/wasbas/sema/calls.go`
Old:
```go
		if !types.Widens(a.Params[i].Type, b.Params[i].Type) {
```
New:
```go
		if !types.NarrowerOrEqual(a.Params[i].Type, b.Params[i].Type) {
```

Edit: `internal/wasbas/sema/args.go`
Old:
```go
		if pa != nil && pb != nil && !types.Widens(pa, pb) {
```
New:
```go
		if pa != nil && pb != nil && !types.NarrowerOrEqual(pa, pb) {
```

Edit: `internal/wasbas/sema/convert.go`
Old:
```go
	switch to.Kind() {
	case types.Integer:
		return "CInt"
```
New:
```go
	switch to.Kind() {
	case types.Byte:
		return "CByte"
	case types.SByte:
		return "CSByte"
	case types.Short:
		return "CShort"
	case types.UShort:
		return "CUShort"
	case types.Integer:
		return "CInt"
```

Edit: `internal/wasbas/sema/expr.go`
Old:
```go
	case ast.BinIntDiv, ast.BinMod:
		if numeric && lk == types.Integer && rk == types.Integer {
			return types.TInteger, types.TInteger, true
		}
```
New:
```go
	case ast.BinIntDiv, ast.BinMod:
		if numeric && types.IsInteger(l) && types.IsInteger(r) {
			p := types.Promote(l, r) // CR-B14: Integer\Integer stays Integer, Short\Short is Short
			return p, p, true
		}
```

- [ ] **Step 19: Run the sema package and the format corpus and see them pass**

```bash
go test ./internal/wasbas/sema/ -count=1
```
Expected: `ok  aurago/internal/wasbas/sema`. For the old types, `NarrowerOrEqual` equals `Widens`, and `Promote` of Integer/Long pairs is unchanged, so no other expectation moves.

```bash
go test ./internal/wasbas/format/ -run '(?i)(TestFormatCorpus)' -count=1
```
Expected: `ok  aurago/internal/wasbas/format` (`small_types.bas` formats idempotently).

- [ ] **Step 20: Fix the handbook passages that the Byte type breaks**

Edit: `documentation/wasbas-manual/en/12-types.md`
Old:
```markdown
> [!NOTE]
> WasBas has no `Byte`, `Short` or `UInteger` type in this build. A `Dim` statement that names one of them is reported as
> WB2006, "Unknown type". Use `Integer` or `Long` for whole numbers instead.
```
New:
```markdown
> [!NOTE]
> Four smaller whole-number types exist as well: `Byte` (0 to 255), `SByte` (-128 to 127), `Short` (-32768 to 32767)
> and `UShort` (0 to 65535). `CByte`, `CSByte`, `CShort` and `CUShort` convert a value to them. WasBas has no
> `UInteger` or `ULong` type; a `Dim` statement that names one of them is reported as WB2006, "Unknown type".
```

Edit: `documentation/wasbas-manual/en/12-types.md`
Old:
````markdown
```basic error=WB2006
Dim b As Byte = 1
Print b
```
````
New:
````markdown
```basic error=WB2006
Dim b As Decimal = 1
Print b
```
````

Edit: `documentation/wasbas-manual/en/appendix/a-compile-errors.md`
Old:
````markdown
```basic error=WB2006
Dim b As Byte = 1
Print b
```
````
New:
````markdown
```basic error=WB2006
Dim b As Decimal = 1
Print b
```
````

`Decimal` is "a type from another language", which the WB2006 Cause text names. The Fix example (`Dim b As Integer = 1`) is unchanged. The "six built-in types" sentences (`12-types.md` lines 8, 15 and 341) belong to E3.

- [ ] **Step 21: Rebuild the handbook HTML (rule P4b-23)**

The handbook, the reference document and `builtins.All` are hashed inputs.

```bash
node scripts/wasbas-manual/build.mjs --html-only
```
Expected: exit code 0. The HTML outputs are written.

```bash
git status --porcelain --untracked-files=all -- ui/wasbas-manual
```
Expected: modified files under `ui/wasbas-manual/`, at least `build.json` and the pages of `types` and `compile-errors`.

- [ ] **Step 22: Run the handbook checks and the ui guards**

```bash
go test ./internal/wasbas/manual -run '(?i)(TestFresh|TestCoverage|TestExamples)' -count=1
```
Expected: `ok  aurago/internal/wasbas/manual`.
- The `As Decimal` examples report WB2006.
- `TestCoverage` logs `Byte`, `SByte`, `Short`, `UShort` and the C-functions among the missing names (coverage is partial).

```bash
go test ./ui -run '(?i)(wasbas|ShippedWebAssetsLoadNothingExternal)' -count=1
```
Expected: `ok  aurago/ui`.

- [ ] **Step 23: gofmt check**

```bash
gofmt -l internal/wasbas/types internal/wasbas/builtins internal/wasbas/reference internal/wasbas/sema
```
Expected: no output. If any file is listed, run `gofmt -w` on that file and rerun Steps 8, 14 and 19.

- [ ] **Step 24: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): small integer types, fixed strings, builtin dialect fields, CByte..CUShort, overload tie-break" -- internal/wasbas/types/small.go internal/wasbas/types/fixed.go internal/wasbas/types/small_test.go internal/wasbas/types/types.go internal/wasbas/types/const.go internal/wasbas/types/types_test.go internal/wasbas/builtins/builtins.go internal/wasbas/builtins/qb.go internal/wasbas/builtins/builtins_test.go internal/wasbas/reference/reference.go internal/wasbas/reference/reference_test.go internal/wasbas/sema/calls.go internal/wasbas/sema/args.go internal/wasbas/sema/convert.go internal/wasbas/sema/expr.go internal/wasbas/testdata/sema/small_types.bas documentation/wasbas-manual/en/12-types.md documentation/wasbas-manual/en/appendix/a-compile-errors.md $(git status --porcelain --untracked-files=all -- ui/wasbas-manual | cut -c4-)
```
Expected:
- `detect-changes` lists the edited symbols. Report `partial`, `truncated` or UNKNOWN results.
- One commit with the listed files.

### Task B2: QB names, declarations, literals, operators and conversions in sema

**Files:**
- Create:
  - `internal/wasbas/sema/qb_names.go`: dialect helpers, the manifest dialect, keys, DEF tables, QB lookup, implicit variables, qbwords names
  - `internal/wasbas/sema/qb_decls.go`: DIM/STATIC/COMMON, SHARED, REDIM of a new name, QB parameters and results, INTEGER/LONG, `STRING * n`, DECLARE
  - `internal/wasbas/sema/qb_calls.go`: QB literals and operators, implicit narrowing, `name(args)` in QB files. B3 adds its overload lists, BindPrelude calls and `Erl` here.
  - `internal/wasbas/testdata/sema/qb_names.bas`
- Modify:
  - `internal/wasbas/sema/info.go`, `internal/wasbas/sema/modules.go`, `internal/wasbas/sema/sema.go`
  - `internal/wasbas/sema/symbols.go`, `internal/wasbas/sema/decls.go`, `internal/wasbas/sema/expr.go`
  - `internal/wasbas/sema/convert.go`, `internal/wasbas/sema/calls.go`, `internal/wasbas/sema/stmts.go`
  - `internal/wasbas/sema/coverage_test.go`, `internal/wasbas/sema/sema_test.go`
- Test:
  - `go test ./internal/wasbas/sema/`
  - format `TestFormatCorpus`
  - `go build ./internal/wasbas/...`

**Minimal tests (P4b-1, §12 B2):**
- `testdata/sema/qb_names.bas` expects WB2018, WB2017, WB4106, WB2134, WB4103 (a qbwords name) and WB2133. Every other line of it is clean QB.
- `TestCheckProjectQBModule` is a modern entry with an imported module that the manifest makes QB. It checks `Module.Dialect`, `Program.QBFiles`, `Module.Explicit`, P4b-4 (the QB SUB is Public) and P4b-9 (checked).

**Tests this task breaks, and how it fixes them:**
- **`sema.TestCheckProjectErrors`** pins `{"dialect": "qb"}` → `WB4001@0:0`. Under CR-B3 that is now no error.
- **`sema.TestCoverage`**: `pending` loses B2's codes and the Part A codes except WB4004 (CR-B2). Part A's `qb_parse.bas` (A3, A4) carries the expectations for WB1033, WB1034, WB4101, WB4104, WB4107 and WB4108. `qb_names.bas` adds WB4103.
- **Part A's `qb_parse.bas`** ran under the pre-B2 sema in batch 2. The dry run confirmed that it passes unchanged under B2 (Step 13).

**Design notes the steps rely on:**
- **Keys.** A QB variable written without `As` lives under its folded name plus its type character (`"a!"`, `"a$"`). Constants, procedures, and `As`-declared variables and parameters live under the bare folded name. `qbLookup` tries the bare key before the typed key at each scope (CR-B5).
- **No change to `declare`.** QB variables are bound by `qbDeclareVar`. Constants and procedures still use `declare`, whose `declSuffix` call is silent in QB files.
- **WB4106** is reported in two places:
  - at `name(args)` when `name` is a variable that is not an array;
  - at a bare array name used as an assignment, Input or Read target.
- **Dynamic arrays.** An array declared by DIM whose bounds are not all constant is `Dynamic`, so REDIM may resize it (QB's `$DYNAMIC` rule). This adds a line to B.4; the self-review lists it.

- [ ] **Step 1: Impact checks for every edited sema function**

```bash
for s in newChecker manifestOptions parseEntry checkModules checkProc loadImports moduleBody declSuffix useSuffix lookupIdent resolve resolveType namedType declareTypes resolveFields fieldDims declareProcs signature param dimStmt constStmt reDim record intLit floatLit unary binary coerce callExpr targetName newInfo TestCheckProjectErrors; do
  echo "== $s"
  node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "$s" --direction upstream --repo .
done
```
Expected:
- **Where the symbols resolve.** Every symbol resolves in `internal/wasbas/sema`. Generic names (`resolve`, `record`, `param`, `binary`, `unary`, `coerce`, `signature`, `newInfo`) may be ambiguous across the repo; take the function in `internal/wasbas/sema`.
- **Callers.** They stay in sema. `parseEntry`, `loadImports` and `manifestOptions` also reach `CheckProject` callers in `internal/wasbas/compiler` and `internal/wasbas/lsp`.
- **Risk.** It should be LOW, MEDIUM or UNKNOWN. Every hook is guarded by `qbAt`, so modern files keep their behaviour.
- **On HIGH or CRITICAL** for any symbol, stop and report.
- **On UNKNOWN**, confirm with `git grep -nw "<symbol>" -- internal/wasbas` and continue.

- [ ] **Step 2: Write the failing tests**

File: `internal/wasbas/testdata/sema/qb_names.bas`
```basic
'$DIALECT: QB
' QB names (P4b-6): keys, DECLARE, STRING * n, SHARED, arrays, qbwords names.
DECLARE SUB Show (a AS INTEGER)
DECLARE FUNCTION Twice% (n AS INTEGER, m AS INTEGER) ' expect: WB2018 @4:18
DIM count AS INTEGER
count = 5
count! = 2.5 ' expect: WB2017 @7:1
x = 1
PRINT x(2) ' expect: WB4106 @9:7
DIM s AS STRING * 8
s = "abc"
SHARED t ' expect: WB2134 @12:1
n = CSRLIN ' expect: WB4103 @13:5
Show count
PRINT Twice%(3); s; n

SUB Show (a AS INTEGER)
    PRINT a
END SUB

FUNCTION Twice% (n AS INTEGER)
    Twice% = n * 2
END FUNCTION

SUB Pad (p AS STRING * 4) ' expect: WB2133 @25:15
    PRINT p
END SUB
```

What each line checks:
- **Line 4:** the DECLARE lists two parameters, but `Twice%` has one.
- **Line 7:** `count` is declared `As INTEGER` (Short); `!` names Single. The constant 2.5 still narrows silently (B.4).
- **Line 9:** `x` is the implicit Single scalar `x!` from line 8, used with a subscript.
- **Line 12:** SHARED at module level.
- **Line 13:** `CSRLIN` is a qbwords name. `n` becomes the implicit `n!`.
- **Line 25:** `STRING * n` in a parameter.
- **Lines 14, 15 and 22** must stay clean:
  - `count` passes ByRef to a Short parameter;
  - `Twice%` with its matching suffix is a call;
  - the fixed string `s` reads as String;
  - inside `Twice%`, `Twice% =` is the result variable.

Edit: `internal/wasbas/sema/sema_test.go`
Old:
```go
		{"qb dialect", []project.File{{Path: "wasbas.json", Text: `{"dialect": "qb"}`}, entry}, "WB4001@0:0"},
```
New:
```go
		{"qb dialect", []project.File{{Path: "wasbas.json", Text: `{"dialect": "qb"}`}, entry}, ""},
```

Edit: `internal/wasbas/sema/sema_test.go`
Old:
```go
	if res := CheckProject(nil); res == nil || res.Program == nil || !res.HasErrors() {
		t.Fatal("CheckProject(nil) must return a result with WB6004")
	}
}
```
New:
```go
	if res := CheckProject(nil); res == nil || res.Program == nil || !res.HasErrors() {
		t.Fatal("CheckProject(nil) must return a result with WB6004")
	}
}

// TestCheckProjectQBModule checks the dialect records of a modern entry that
// imports a module the manifest makes QB (CR-B3, P4b-4, P4b-9).
func TestCheckProjectQBModule(t *testing.T) {
	res := CheckProject(project.FromFiles([]project.File{
		{Path: "wasbas.json", Text: `{"dialect": "qb"}`},
		{Path: "main.bas", Text: "'$DIALECT: MODERN\nImport Util\nHello\n"},
		{Path: "util.bas", Text: "SUB Hello\n    PRINT 1\nEND SUB\n"},
	}))
	if res.HasErrors() {
		t.Fatalf("diagnostics:\n%s", messages(res.Diags))
	}
	got := map[string]string{}
	for _, m := range res.Program.Modules {
		got[m.Name] = fmt.Sprintf("%s qb=%v explicit=%v", m.Dialect, res.Program.QBFiles[m.File.Source.ID], m.Explicit)
	}
	if got["main"] != "modern qb=false explicit=true" || got["util"] != "qb qb=true explicit=false" || len(res.Program.QBFiles) != 1 {
		t.Errorf("modules = %v, QBFiles = %v", got, res.Program.QBFiles)
	}
	if !res.Program.Options.Checked {
		t.Error("a program with a QB file runs checked (P4b-9)")
	}
}
```

Edit: `internal/wasbas/sema/coverage_test.go`
Old:
```go
// pending lists the P4b codes whose sema expectations arrive with later tasks
// (P4b Part 0 section 10.1). B2 removes its own codes and those of Part A
// except WB4004, B3 removes WB2135 and WB2405, and A5 removes WB4004 and
// deletes the set.
var pending = map[diag.Code]bool{
	"WB1033": true, "WB1034": true, "WB2017": true, "WB2018": true, "WB2133": true,
	"WB2134": true, "WB2135": true, "WB2405": true, "WB4004": true, "WB4101": true,
	"WB4103": true, "WB4104": true, "WB4106": true, "WB4107": true, "WB4108": true,
}
```
New:
```go
// pending lists the P4b codes whose sema expectations arrive with later tasks
// (P4b Part 0 section 10.1): B3 removes WB2135 and WB2405, and A5 removes
// WB4004 and deletes the set.
var pending = map[diag.Code]bool{
	"WB2135": true, "WB2405": true, "WB4004": true,
}
```

- [ ] **Step 3: Run them and see them fail**

```bash
go test ./internal/wasbas/sema/ -run '(?i)(TestExpect|TestCheckProject|TestCoverage)' -count=1
```
Expected: FAIL, the build fails with `res.Program.QBFiles undefined (type *Program has no field or method QBFiles)` and `m.Dialect undefined (type *Module has no field or method Dialect)`.

- [ ] **Step 4: Add the records (B.4, CR-B6)**

Edit: `internal/wasbas/sema/info.go`
Old:
```go
	// ErrUses marks every checked Err.Number (true) and Err.Description
	// (false) selector (Part E, P4a-13).
	ErrUses map[*ast.SelectorExpr]bool
}
```
New:
```go
	// ErrUses marks every checked Err.Number (true) and Err.Description
	// (false) selector (Part E, P4a-13).
	ErrUses map[*ast.SelectorExpr]bool
	// ArrayArgs maps a QB "a()" that names a whole array to the array (P4b).
	ArrayArgs map[*ast.CallExpr]*Symbol
}
```

Edit: `internal/wasbas/sema/info.go`
Old:
```go
		ErrUses:   map[*ast.SelectorExpr]bool{},
	}
}
```
New:
```go
		ErrUses:   map[*ast.SelectorExpr]bool{},
		ArrayArgs: map[*ast.CallExpr]*Symbol{},
	}
}
```

Edit: `internal/wasbas/sema/info.go`
Old:
```go
	Packed     []ast.Expr    // the packed ParamArray elements, each converted to the element type
}
```
New:
```go
	Packed     []ast.Expr    // the packed ParamArray elements, each converted to the element type
	Extra      []ast.Expr    // BindPrelude: QB arguments beyond the procedure's parameters; evaluated and dropped
}
```

Edit: `internal/wasbas/sema/info.go`
Old:
```go
	Captured   bool          // used by a lambda (Part C)
}
```
New:
```go
	Captured   bool          // used by a lambda (Part C)
	Base       int           // QB: OPTION BASE of the declaring file, the lower bound where a Bound has none (P4b-12)
	Implicit   bool          // QB: created by its first use, not declared (P4b-6)
	SharedDecl bool          // QB: module-level DIM SHARED or COMMON, visible in every procedure
}
```

Edit: `internal/wasbas/sema/info.go`
Old:
```go
	// Catchable is set when the program needs the exception runtime (P4a-10,
	// Part E).
	Catchable bool
}
```
New:
```go
	// Catchable is set when the program needs the exception runtime (P4a-10,
	// Part E).
	Catchable bool
	// QBFiles holds the file IDs of the QB files; it is never nil (P4b).
	QBFiles map[int]bool
	// Erl is set when a QB program reads ERL (B3); StmtLines is set by Part D.
	Erl       bool
	StmtLines bool
}
```

Edit: `internal/wasbas/sema/info.go`
Old:
```go
	UsesMe   bool          // lambdas: the body uses Me (Part C)
}
```
New:
```go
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
```

Edit: `internal/wasbas/sema/info.go`
Old:
```go
type DataItem struct {
	Span   source.Span
	String bool
	Text   string
	Num    float64
}
```
New:
```go
type DataItem struct {
	Span   source.Span
	String bool
	Text   string
	Num    float64
	// Raw marks an unquoted QB item: Text is the trimmed text as written and
	// Num is 0 (B3 fills it).
	Raw bool
}
```

Edit: `internal/wasbas/sema/modules.go`
Old:
```go
	Imports []*Module // direct imports in source order, without duplicates

	global *scope
```
New:
```go
	Imports []*Module // direct imports in source order, without duplicates
	// Dialect is the file's dialect; Explicit is a QB file's own Option
	// Explicit (modern files: the program's); OptionBase is 0 or 1 (P4b).
	Dialect    source.Dialect
	Explicit   bool
	OptionBase int

	global *scope
```

Edit: `internal/wasbas/sema/sema.go`
Old:
```go
	// Part E state: the Catch bodies being checked (exceptions.go).
	excState
}
```
New:
```go
	// Part E state: the Catch bodies being checked (exceptions.go).
	excState

	// P4b Part B state: DEF tables, QB parameter keys (qb_names.go).
	qbState
}
```

Edit: `internal/wasbas/sema/sema.go`
Old:
```go
	c.prog = &Program{DataLabels: map[*ast.LabelStmt]int{}, Options: opts}
```
New:
```go
	c.prog = &Program{DataLabels: map[*ast.LabelStmt]int{}, Options: opts, QBFiles: map[int]bool{}}
```

- [ ] **Step 5: Create `qb_names.go`**

File: `internal/wasbas/sema/qb_names.go`
```go
package sema

import (
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/builtins"
	"aurago/internal/wasbas/diag"
	"aurago/internal/wasbas/project"
	"aurago/internal/wasbas/qbwords"
	"aurago/internal/wasbas/source"
	"aurago/internal/wasbas/types"
)

// QB names (P4b-6, P4b Part 0 section 6.4). A QB variable written without As
// lives under its folded name plus its type character ("a%", "a$"), so a, a%
// and a$ are three variables; an As-declared variable or parameter, a
// constant and a procedure live under the bare folded name. A procedure sees
// a module-level variable only through DIM SHARED, COMMON or SHARED; a
// single-line DEF FN sees them all.

// qbState is the checker state for QB files (P4b Part B).
type qbState struct {
	// qbDefs holds the top-level DEF statements of every QB file by file ID,
	// in source order.
	qbDefs map[int][]*ast.DefTypeStmt
	// qbKeys holds the scope key of every QB parameter declared without As.
	qbKeys map[*Symbol]string
	// qbFixedOK allows STRING * n while the type of a Dim, Static, Shared,
	// Common or TYPE field is resolved; anywhere else it is WB2133.
	qbFixedOK bool
}

// manifestDialect is the default dialect of the project's .bas files (CR-B3):
// QB when wasbas.json says "dialect": "qb", else modern. A '$DIALECT line on
// line 1 of a file overrides it (source.FileSet.AddWithDialect).
func manifestDialect(p *project.Project) source.Dialect {
	if strings.EqualFold(p.Manifest.Dialect, "qb") {
		return source.DialectQB
	}
	return source.DialectModern
}

// qbAt reports whether span lies in a QB file (B.5). Prelude files are always
// modern.
func (c *checker) qbAt(span source.Span) bool { return c.prog.QBFiles[span.Start.File] }

// qbExported reports a declaration at span in a non-entry QB module: every
// SUB, FUNCTION and TYPE there is Public (P4b-4).
func (c *checker) qbExported(span source.Span) bool {
	return c.qbAt(span) && c.cur != nil && !c.cur.Entry
}

// qbModules fills the dialect records of every module (B.4): Module.Dialect,
// Program.QBFiles, OptionBase (the first OPTION BASE of the file, CR-B9),
// Explicit (a QB file's own Option Explicit, the program's in modern files)
// and the DEF tables. A program with a QB file runs checked unless the entry
// file has an Option Checked statement (P4b-9).
func (c *checker) qbModules(mods []*Module) {
	c.qbDefs = map[int][]*ast.DefTypeStmt{}
	c.qbKeys = map[*Symbol]string{}
	anyQB := false
	for _, m := range mods {
		m.Dialect = m.File.Dialect
		m.Explicit = c.opts.Explicit
		if m.Dialect != source.DialectQB {
			continue
		}
		anyQB = true
		m.Explicit = false
		id := m.File.Source.ID
		c.prog.QBFiles[id] = true
		base := false
		for _, s := range m.File.Body {
			switch s := s.(type) {
			case *ast.OptionStmt:
				switch {
				case strings.EqualFold(s.Name, "base") && !base:
					base = true
					if s.On {
						m.OptionBase = 1
					}
				case s.Name == "explicit":
					m.Explicit = s.On
				}
			case *ast.DefTypeStmt:
				c.qbDefs[id] = append(c.qbDefs[id], s)
			}
		}
	}
	if anyQB && !hasOption(mods[len(mods)-1].File.Body, "checked") {
		c.opts.Checked = true
	}
}

// hasOption reports an Option statement with the given lower-case name.
func hasOption(body []ast.Stmt, name string) bool {
	for _, s := range body {
		if o, ok := s.(*ast.OptionStmt); ok && o.Name == name {
			return true
		}
	}
	return false
}

// optionBase is the OPTION BASE of the module being checked (0 in modern
// files).
func (c *checker) optionBase() int {
	if c.cur == nil {
		return 0
	}
	return c.cur.OptionBase
}

// typeChar is the type character of a QB name (P4b-6): its suffix, else the
// letter's range in the last DEF statement before the name that covers it,
// else '!'. Inside a procedure that is the DEF table at its header, because
// DEF statements stand only at module level.
func (c *checker) typeChar(id *ast.Ident) byte {
	if id.Suffix != 0 {
		return id.Suffix
	}
	ch := byte('!')
	if id.Name == "" {
		return ch
	}
	letter := id.Name[0] | 0x20
	for _, d := range c.qbDefs[id.S.Start.File] {
		if d.S.Start.Offset >= id.S.Start.Offset {
			break
		}
		for _, r := range d.Ranges {
			if letter >= r.From && letter <= r.To {
				ch = d.Type
			}
		}
	}
	return ch
}

// suffixType maps a QB type character to its type (P4b-6): % Short,
// & Integer, ! Single, # Double, $ String.
func suffixType(ch byte) types.Type {
	switch ch {
	case '%':
		return types.TShort
	case '&':
		return types.TInteger
	case '#':
		return types.TDouble
	case '$':
		return types.TString
	}
	return types.TSingle
}

// valueType is the type a QB suffix is compared with: a variable's type or
// element type, or a function's result; nil when there is none.
func valueType(sym *Symbol) types.Type {
	t := sym.Type
	if sig, ok := t.(*types.Signature); ok {
		t = sig.Result
	}
	if at, ok := t.(*types.ArrayType); ok {
		t = at.Elem
	}
	if bad(t) || t.Kind() == types.Void {
		return nil
	}
	return t
}

// checkSuffix reports WB2017 when the suffix of id names another type than t,
// the declared type of a bare-key name (P4b-6). '$' fits a fixed string.
func (c *checker) checkSuffix(id *ast.Ident, t types.Type) {
	if id.Suffix == 0 || bad(t) {
		return
	}
	if types.Identical(suffixType(id.Suffix), t) || (id.Suffix == '$' && t.Kind() == types.FixedString) {
		return
	}
	c.report("WB2017", id.S, "name", id.Name, "type", t.String(), "suffix", string(id.Suffix))
}

// paramKey is the scope key of a parameter: its type-character key when it is
// a QB parameter written without As, else its folded name.
func (c *checker) paramKey(ps *Symbol) string {
	if key, ok := c.qbKeys[ps]; ok {
		return key
	}
	return fold(ps.Name)
}

// qbLookup is lookup for a name in a QB file (CR-B5): the scopes innermost
// first, each with the bare key before the type-character key, where a
// procedure other than a single-line DEF FN sees a module-level variable only
// when it is SharedDecl or listed in SHARED (P4b-6); then the imports and the
// prelude; then the builtins. A bare-key name written with a suffix of
// another type is WB2017. qbwords names and implicit variables come later
// (qbMissing).
func (c *checker) qbLookup(id *ast.Ident) *Symbol {
	bare := fold(id.Name)
	typed := bare + string(c.typeChar(id))
	hide := c.proc != c.prog.Main && c.proc.Decl != nil && !c.proc.Decl.DefFn
	for s := c.scope; s != nil; s = s.parent {
		for _, key := range [...]string{bare, typed} {
			sym := s.syms[key]
			if sym == nil || (hide && s == c.global && sym.Kind == SymVar && !sym.SharedDecl) {
				continue
			}
			if key == bare {
				c.checkSuffix(id, valueType(sym))
			}
			return sym
		}
	}
	if sym, _ := c.importedSym(bare); sym != nil {
		return sym
	}
	if sym := c.preludeSym(bare); sym != nil {
		return sym
	}
	if b := qbBuiltin(id); b != nil {
		return c.builtinSymbol(b)
	}
	return nil
}

// qbBuiltin finds the builtin a QB name denotes (CR-B5 step 3): with a '$'
// suffix the "$" alias ("LEFT$") or a String function of the bare name,
// without a suffix the name as written; other suffixes never name a builtin.
// A SpecialKind entry counts only with a QB list (INPUT$, CR-B1) or when it
// is QB-only (ERL).
func qbBuiltin(id *ast.Ident) *builtins.Builtin {
	var b *builtins.Builtin
	if id.Suffix == '$' {
		b = builtins.LookupIn(id.Name+"$", true)
	}
	if b == nil {
		b = builtins.LookupIn(id.Name, true)
		if b != nil && id.Suffix != 0 && !(id.Suffix == '$' && stringResult(b)) {
			b = nil
		}
	}
	if b != nil && b.Kind == builtins.SpecialKind && b.QB == nil && !b.QBOnly {
		return nil
	}
	return b
}

// stringResult reports a builtin with an overload that returns String.
func stringResult(b *builtins.Builtin) bool {
	for _, list := range [][]builtins.Overload{b.Overloads, b.QB} {
		for _, o := range list {
			if o.Result != nil && o.Result.Kind() == types.String {
				return true
			}
		}
	}
	return false
}

// qbMissing handles a QB name that qbLookup did not find (CR-B5 steps 4 and
// 5): a qbwords name is its code, an undeclared name under the file's own
// Option Explicit is WB2001, anything else becomes an implicit variable, an
// array of rank dimensions when rank > 0. It returns nil after an error.
func (c *checker) qbMissing(id *ast.Ident, rank int) *Symbol {
	if c.qbWord(id) {
		return nil
	}
	if c.cur != nil && c.cur.Explicit {
		c.report("WB2001", id.S, "name", id.Name)
		return nil
	}
	return c.qbImplicit(id, rank)
}

// qbWord reports a name that qbwords rejects in expressions (CR-B10): the name
// plus "$" for a '$' suffix, the bare name otherwise.
func (c *checker) qbWord(id *ast.Ident) bool {
	key := id.Name
	if id.Suffix == '$' {
		key += "$"
	}
	w, ok := qbwords.Name(key)
	if ok {
		c.report(diag.Code(w.Code), id.S, "feature", w.Feature)
	}
	return ok
}

// qbStorage is the storage of a variable that a QB statement declares here:
// global at module level, static for STATIC or in a SUB ... STATIC, else
// local (B.4).
func (c *checker) qbStorage(static bool) Storage {
	switch {
	case c.proc == c.prog.Main:
		return StorageGlobal
	case static || c.proc.StaticAll:
		return StorageStatic
	}
	return StorageLocal
}

// qbImplicit creates the implicit variable of a QB name (B.4): its suffix or
// DEF type, an array of rank dimensions when rank > 0, Implicit, and a global
// at module level and in a single-line DEF FN (CR-B13). Lowering allocates an
// implicit array with bounds Base..10.
func (c *checker) qbImplicit(id *ast.Ident, rank int) *Symbol {
	ch := c.typeChar(id)
	t := suffixType(ch)
	if rank > 0 {
		t = types.NewArray(t, rank)
	}
	storage := c.qbStorage(false)
	if c.proc.Decl != nil && c.proc.Decl.DefFn {
		storage = StorageGlobal
	}
	sym := c.qbDeclareVar(id, t, storage, false, fold(id.Name)+string(ch))
	sym.Implicit = true
	return sym
}

// qbDeclareVar creates a QB variable and binds it to key in the module scope
// (StorageGlobal) or the procedure scope (CR-B13: a DIM in a block declares
// for the whole procedure). A key that is taken there, also through the other
// form of the name, is WB2002. Decl and Defs are left to the caller.
func (c *checker) qbDeclareVar(id *ast.Ident, t types.Type, storage Storage, dynamic bool, key string) *Symbol {
	sym := c.newSymbol(SymVar, id.Name, t)
	sym.Storage = storage
	sym.Dynamic = dynamic
	sym.Base = c.optionBase()
	sc := c.global
	switch storage {
	case StorageGlobal:
		c.prog.Globals = append(c.prog.Globals, sym)
	case StorageStatic:
		sym.Proc = c.proc
		c.prog.Statics = append(c.prog.Statics, sym)
		sc = c.procScope
	default:
		sym.Proc = c.proc
		c.proc.Locals = append(c.proc.Locals, sym)
		sc = c.procScope
	}
	sym.Scope = sc.span
	if qbTaken(sc, id.Name, key) {
		c.report("WB2002", id.S, "name", id.Name)
		return sym
	}
	sc.syms[key] = sym
	return sym
}

// qbTaken reports whether key is bound in sc, or for a bare key any of its
// type-character keys, or for a type-character key the bare key.
func qbTaken(sc *scope, name, key string) bool {
	base := fold(name)
	if sc.syms[key] != nil || (key != base && sc.syms[base] != nil) {
		return true
	}
	if key == base {
		for _, ch := range "%&!#$" {
			if sc.syms[base+string(ch)] != nil {
				return true
			}
		}
	}
	return false
}
```

- [ ] **Step 6: Create `qb_decls.go`**

File: `internal/wasbas/sema/qb_decls.go`
```go
package sema

import (
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/source"
	"aurago/internal/wasbas/types"
)

// QB declarations (P4b-6, P4b-11, P4b-12, B.4): DIM, STATIC, COMMON, SHARED,
// REDIM of a new name, parameters and results without As, INTEGER and LONG,
// STRING * n and DECLARE.

func init() {
	stmtHandlers = append(stmtHandlers, (*checker).qbDeclStmt)
	finishers = append(finishers, (*checker).checkDeclares)
}

// qbDeclStmt checks SHARED. DEF and DECLARE need no checking where they
// stand: qbModules and checkDeclares read them, and inside a procedure the
// parser reported WB1019.
func (c *checker) qbDeclStmt(s ast.Stmt) bool {
	switch s := s.(type) {
	case *ast.SharedStmt:
		c.sharedStmt(s)
	case *ast.DefTypeStmt, *ast.DeclareStmt:
	default:
		return false
	}
	return true
}

// qbProc marks a procedure of a QB file (B.4): Proc.QB, StaticAll for
// SUB/FUNCTION ... STATIC, and Public in a non-entry module (P4b-4).
func (c *checker) qbProc(p *Proc) {
	if !c.qbAt(p.Decl.S) {
		return
	}
	p.QB = true
	p.StaticAll = p.Decl.Static
	if c.qbExported(p.Decl.S) {
		p.Sym.Public = true
	}
}

// qbParamType is the type of a QB parameter written without As: its suffix or
// DEF type at the header, as an array for "x()".
func (c *checker) qbParamType(prm *ast.Param) types.Type {
	t := suffixType(c.typeChar(prm.Name))
	if !prm.Array {
		return t
	}
	rank := prm.Rank
	if rank < 1 {
		rank = 1
	}
	return types.NewArray(t, rank)
}

// qbParamKey records the OPTION BASE of a QB parameter and, when it is written
// without As, its type-character scope key (paramKey).
func (c *checker) qbParamKey(ps *Symbol, prm *ast.Param) {
	if !c.qbAt(prm.Name.S) {
		return
	}
	ps.Base = c.optionBase()
	if prm.Type == nil {
		c.qbKeys[ps] = fold(prm.Name.Name) + string(c.typeChar(prm.Name))
	}
}

// qbResultType is the result type of a QB FUNCTION or DEF FN without As: the
// suffix or DEF type of its name.
func (c *checker) qbResultType(d *ast.ProcDecl) types.Type {
	return suffixType(c.typeChar(d.Name))
}

// qbPrimitive maps the QB type names of a QB file (P4b-7): INTEGER is Short
// and LONG is Integer. Any other name resolves as in modern files (nil).
func (c *checker) qbPrimitive(tr *ast.TypeRef) types.Type {
	if tr.Qual != nil || !c.qbAt(tr.Name.S) {
		return nil
	}
	switch strings.ToLower(tr.Name.Name) {
	case "integer":
		return types.TShort
	case "long":
		return types.TInteger
	}
	return nil
}

// fixedType resolves "STRING * n" (P4b-11): n is a constant from 1 to 32767
// and the TypeRef belongs to a Dim, Static, Shared, Common or TYPE field
// (qbFixedOK). Anything else is WB2133 and gives String. handled is false for
// every other TypeRef.
func (c *checker) fixedType(tr *ast.TypeRef) (types.Type, bool) {
	if tr.Fixed == nil {
		return nil, false
	}
	n, ok := c.constInt(tr.Fixed)
	if !ok || n < 1 || n > 32767 || !c.qbFixedOK {
		c.report("WB2133", tr.S)
		return types.TString, true
	}
	return types.FixedStringOf(int(n)), true
}

// qbDimStmt checks a DIM, STATIC, COMMON or DIM SHARED of a QB file (B.4,
// CR-B13). At module level every name is a global, and DIM SHARED and COMMON
// make it SharedDecl. In a procedure the names are procedure-wide, and they
// are static for STATIC or in a SUB ... STATIC. STATIC at module level is
// WB2016.
func (c *checker) qbDimStmt(s *ast.DimStmt) {
	main := c.proc == c.prog.Main
	if s.Static && main {
		c.report("WB2016", s.S)
	}
	for _, v := range s.Vars {
		if v == nil || v.Name == nil {
			continue
		}
		sym := c.qbDimVar(v, c.qbStorage(s.Static && !main))
		sym.SharedDecl = s.Shared && main
	}
}

// qbDimVar declares one QB variable (B.4). Without As it has its suffix or DEF
// type and the type-character key. With As it has the bare key, and a suffix
// must name the same type (WB2017). An array whose bounds are not all constant
// is dynamic, so REDIM may resize it (QB's $DYNAMIC rule).
func (c *checker) qbDimVar(v *ast.DimVar, storage Storage) *Symbol {
	key := fold(v.Name.Name)
	var elem types.Type
	if v.Type != nil {
		c.qbFixedOK = true
		elem = c.resolveType(v.Type)
		c.qbFixedOK = false
		c.checkSuffix(v.Name, elem)
	} else {
		ch := c.typeChar(v.Name)
		elem, key = suffixType(ch), key+string(ch)
	}
	dynamic := v.Dynamic
	for _, b := range v.Dims {
		c.bound(b.Lower, storage == StorageStatic)
		c.bound(b.Upper, storage == StorageStatic)
		dynamic = dynamic || !c.isConst(b.Lower) || !c.isConst(b.Upper)
	}
	vt := elem
	if v.Rank > 0 && elem != nil {
		vt = types.NewArray(elem, v.Rank)
	}
	var it types.Type
	if v.Init != nil {
		it = c.exprWant(v.Init, vt)
	}
	sym := c.qbDeclareVar(v.Name, vt, storage, dynamic, key)
	sym.Decl = v.Name.S
	c.info.Defs[v.Name] = sym
	if it != nil && vt != nil && c.coerce(v.Init, it, vt, ctxAssign) && storage == StorageStatic {
		c.staticInit(sym, v.Init, vt)
	}
	return sym
}

// isConst reports a missing bound or one with a constant value.
func (c *checker) isConst(e ast.Expr) bool {
	if e == nil {
		return true
	}
	_, ok := c.info.Consts[e]
	return ok
}

// sharedStmt checks SHARED (CR-B13). At module level it is WB2134. In a
// procedure every name binds the module-level variable in the procedure scope
// from here on, and Info.Uses records it. A name the module does not have yet
// is created there: an implicit scalar, or a dynamic array for "a()".
func (c *checker) sharedStmt(s *ast.SharedStmt) {
	if c.proc == c.prog.Main {
		c.report("WB2134", s.S)
		return
	}
	for _, v := range s.Vars {
		if v == nil || v.Name == nil {
			continue
		}
		key := fold(v.Name.Name)
		var t types.Type
		if v.Type != nil {
			c.qbFixedOK = true
			t = c.resolveType(v.Type)
			c.qbFixedOK = false
		} else {
			ch := c.typeChar(v.Name)
			t, key = suffixType(ch), key+string(ch)
		}
		sym := c.global.syms[key]
		switch {
		case sym == nil && t == nil:
			continue
		case sym == nil:
			sym = c.sharedVar(v, t, key)
		case sym.Kind != SymVar:
			c.report("WB2003", v.Name.S, "name", v.Name.Name)
			continue
		}
		c.info.Uses[v.Name] = sym
		if c.procScope.syms[key] != nil {
			c.report("WB2002", v.Name.S, "name", v.Name.Name)
			continue
		}
		c.procScope.syms[key] = sym
	}
}

// sharedVar creates the module-level variable of a SHARED name that the module
// has not declared (CR-B13).
func (c *checker) sharedVar(v *ast.DimVar, t types.Type, key string) *Symbol {
	if v.Rank > 0 {
		t = types.NewArray(t, v.Rank)
	}
	sym := c.newSymbol(SymVar, v.Name.Name, t)
	sym.Storage = StorageGlobal
	sym.Dynamic = v.Rank > 0
	sym.Implicit = v.Rank == 0
	sym.Base = c.optionBase()
	sym.Scope = c.global.span
	c.prog.Globals = append(c.prog.Globals, sym)
	c.global.syms[key] = sym
	return sym
}

// qbReDim declares the array of a QB REDIM item that names nothing visible yet
// (B.4): a dynamic array with the item's rank and its As, suffix or DEF
// element type. reDim then checks the item as in modern files.
func (c *checker) qbReDim(it *ast.ReDimItem) {
	if !c.qbAt(it.Name.S) || len(it.Dims) == 0 || c.qbLookup(it.Name) != nil {
		return
	}
	key := fold(it.Name.Name)
	var elem types.Type
	if it.Type != nil {
		elem = c.resolveType(it.Type)
	} else {
		ch := c.typeChar(it.Name)
		elem, key = suffixType(ch), key+string(ch)
	}
	if elem == nil {
		return
	}
	sym := c.qbDeclareVar(it.Name, types.NewArray(elem, len(it.Dims)), c.qbStorage(false), true, key)
	sym.Decl = it.Name.S
}

// checkDeclares compares every DECLARE of a QB file with the SUB or FUNCTION
// of that name in the same file: the kind, and the parameter count when a
// list was written (WB2018).
func (c *checker) checkDeclares() {
	for _, m := range c.prog.Modules {
		if m.Dialect != source.DialectQB {
			continue
		}
		for _, s := range m.File.Body {
			d, ok := s.(*ast.DeclareStmt)
			if !ok || d.Name == nil || declareMatches(d, m.global.syms[fold(d.Name.Name)]) {
				continue
			}
			kind := "SUB"
			if d.Function {
				kind = "FUNCTION"
			}
			c.report("WB2018", d.Name.S, "kind", kind, "name", d.Name.Name)
		}
	}
}

func declareMatches(d *ast.DeclareStmt, sym *Symbol) bool {
	if sym == nil || sym.Kind != SymProc || sym.Proc == nil || sym.Proc.Decl == nil {
		return false
	}
	pd := sym.Proc.Decl
	return pd.Function == d.Function && (!d.HasParams || len(pd.Params) == len(d.Params))
}
```

- [ ] **Step 7: Create `qb_calls.go`**

File: `internal/wasbas/sema/qb_calls.go`
```go
package sema

import (
	"math"
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/types"
)

// QB literals, operators, conversions and calls (P4b-8, P4b-10, B.4).

// qbIntLit types a QB integer literal (P4b-8): Short when it fits 16 bits,
// else Integer (32 bits), else Double. The suffixes '%' and '&' force Short
// and Integer; their magnitudes 32768 and 2^31 are valid only after a unary
// minus (minLit), anywhere else WB2113. &H, &O and &B literals up to &HFFFF
// are Short and up to &HFFFFFFFF Integer, read as two's complement ('&'
// forces Integer).
func (c *checker) qbIntLit(e *ast.IntLit) types.Type {
	v := e.Value
	switch e.Suffix {
	case '!':
		return c.constant(e, types.NewFloat(types.TSingle, float64(v)))
	case '#':
		return c.constant(e, types.NewFloat(types.TDouble, float64(v)))
	}
	if strings.HasPrefix(e.Text, "&") {
		switch {
		case e.Suffix != '&' && v <= math.MaxUint16:
			return c.constant(e, types.NewInt(types.TShort, int64(int16(uint16(v)))))
		case v <= math.MaxUint32:
			return c.constant(e, types.NewInt(types.TInteger, int64(int32(uint32(v)))))
		}
		c.report("WB2113", e.S, "type", "Integer")
		return nil
	}
	switch {
	case e.Suffix == '%' && v > math.MaxInt16:
		c.report("WB2113", e.S, "type", "Short")
		return nil
	case e.Suffix == '&' && v > math.MaxInt32:
		c.report("WB2113", e.S, "type", "Integer")
		return nil
	case e.Suffix != '&' && v <= math.MaxInt16:
		return c.constant(e, types.NewInt(types.TShort, int64(v)))
	case v <= math.MaxInt32:
		return c.constant(e, types.NewInt(types.TInteger, int64(v)))
	}
	return c.constant(e, types.NewFloat(types.TDouble, float64(v)))
}

// minLit recognises the literal magnitudes that are valid only when negated:
// in QB files 32768% and 2147483648&, elsewhere minLiteral's.
func (c *checker) minLit(lit *ast.IntLit) (types.Type, types.ConstValue, bool) {
	if !c.qbAt(lit.S) {
		return minLiteral(lit)
	}
	switch {
	case strings.HasPrefix(lit.Text, "&"):
	case lit.Suffix == '%' && lit.Value == 1<<15:
		return types.TShort, types.NewInt(types.TShort, math.MinInt16), true
	case lit.Suffix == '&' && lit.Value == 1<<31:
		return types.TInteger, types.NewInt(types.TInteger, math.MinInt32), true
	}
	return nil, types.ConstValue{}, false
}

// qbFloatLit types a QB float literal (P4b-8): Single with '!' or with at most
// seven significant digits and no D exponent, else Double.
func (c *checker) qbFloatLit(e *ast.FloatLit) types.Type {
	if e.Suffix == '!' || (e.Suffix == 0 && singleText(e.Text)) {
		return c.constant(e, types.NewFloat(types.TSingle, e.Value))
	}
	return c.constant(e, types.NewFloat(types.TDouble, e.Value))
}

// singleText reports a literal text with at most seven significant digits
// (leading zeros do not count) and no D exponent.
func singleText(text string) bool {
	digits, lead := 0, true
	for i := 0; i < len(text); i++ {
		ch := text[i]
		switch {
		case ch == 'd' || ch == 'D':
			return false
		case ch == 'e' || ch == 'E':
			return digits <= 7
		case ch == '0' && lead:
		case ch >= '0' && ch <= '9':
			lead = false
			digits++
		}
	}
	return digits <= 7
}

// qbBinaryTypes is binaryTypes in a QB file (B.4): '/' and '^' compute in
// Single unless an operand is Double, and comparisons give Short -1/0.
func qbBinaryTypes(op ast.BinaryOp, l, r types.Type) (opType, result types.Type, ok bool) {
	switch op {
	case ast.BinDiv, ast.BinPow:
		if !types.IsNumeric(l) || !types.IsNumeric(r) {
			return nil, nil, false
		}
		if l.Kind() == types.Double || r.Kind() == types.Double {
			return types.TDouble, types.TDouble, true
		}
		return types.TSingle, types.TSingle, true
	case ast.BinEq, ast.BinNe, ast.BinLt, ast.BinLe, ast.BinGt, ast.BinGe:
		if opType, _, ok = binaryTypes(op, l, r); ok {
			return opType, types.TShort, true
		}
		return nil, nil, false
	}
	return binaryTypes(op, l, r)
}

// qbFoldCompare turns a folded QB comparison into its Short value -1/0.
func (c *checker) qbFoldCompare(e *ast.BinaryExpr) {
	switch e.Op {
	case ast.BinEq, ast.BinNe, ast.BinLt, ast.BinLe, ast.BinGt, ast.BinGe:
	default:
		return
	}
	if v, ok := c.info.Consts[e]; ok && v.Type.Kind() == types.Boolean {
		c.info.Consts[e] = types.NewInt(types.TShort, v.I)
	}
}

// qbCoerce is the QB part of coerce (B.4). A Boolean converts to any number as
// -1/0. A number narrows implicitly to a narrower number with no WB2105 or
// WB3101; a constant must still fit (WB2113). handled is false outside QB
// files and for the conversions that modern files decide the same way.
func (c *checker) qbCoerce(e ast.Expr, from, to types.Type) (ok, handled bool) {
	if !c.qbAt(e.Span()) || !types.IsNumeric(to) {
		return false, false
	}
	if from.Kind() != types.Boolean {
		if !types.IsNumeric(from) || types.Widens(from, to) {
			return false, false
		}
		if v, isConst := c.info.Consts[e]; isConst {
			if _, err := types.Convert(v, to); err != nil {
				c.report("WB2113", e.Span(), "type", to.String())
				return false, true
			}
		}
	}
	c.info.Convert[e] = to
	return true, true
}

// qbCallExpr checks "name(args)" in a QB file (handled true, B.4). The result
// is one of:
//   - a call;
//   - an element of an array (a new name with arguments creates the array
//     implicitly);
//   - "a()" naming a whole array (Info.ArrayArgs);
//   - WB4106 for a variable that is not an array.
//
// A constant or type name takes the modern path (handled false).
func (c *checker) qbCallExpr(e *ast.CallExpr, id *ast.Ident) (types.Type, bool) {
	if !c.qbAt(id.S) {
		return nil, false
	}
	sym := c.lookupIdent(id)
	if sym == nil {
		if len(e.Args) > 0 {
			sym = c.qbMissing(id, len(e.Args))
		} else if !c.qbWord(id) {
			c.report("WB2001", id.S, "name", id.Name)
		}
		if sym == nil {
			c.exprs(e.Args)
			return nil, true
		}
	}
	if callable(sym) {
		c.info.Uses[id] = sym
		return c.call(e, id, sym, e.Args, true), true
	}
	if sym.Kind != SymVar && sym.Kind != SymParam && sym.Kind != SymResult {
		return nil, false
	}
	at, isArray := sym.Type.(*types.ArrayType)
	if !isArray {
		if sym.Type != nil {
			c.report("WB4106", id.S, "name", id.Name)
		}
		c.exprs(e.Args)
		return nil, true
	}
	if c.expr(id) == nil {
		c.exprs(e.Args)
		return nil, true
	}
	if len(e.Args) == 0 {
		c.info.ArrayArgs[e] = sym
		return at, true
	}
	return c.index(e, at), true
}
```

- [ ] **Step 8: Manifest dialect, module records and module bodies**

Edit: `internal/wasbas/sema/sema.go`
Old:
```go
// CheckProject checks the project limits (WB5003-WB5005) and wasbas.json
// (WB6002-WB6004, WB4001 for the QB dialect), then parses the entry file and
```
New:
```go
// CheckProject checks the project limits (WB5003-WB5005) and wasbas.json
// (WB6002-WB6004), then parses the entry file and
```

Edit: `internal/wasbas/sema/sema.go`
Old:
```go
// manifestOptions validates wasbas.json and returns the options it selects:
// WB6002 for invalid JSON or an unknown dialect, WB6003 for unknown fields and
// WB4001 for the QB dialect.
```
New:
```go
// manifestOptions validates wasbas.json and returns the options it selects:
// WB6002 for invalid JSON or an unknown dialect, WB6003 for unknown fields. The
// dialects are "qb", "modern" and its alias "default" (manifestDialect, CR-B3).
```

Edit: `internal/wasbas/sema/sema.go`
Old:
```go
	case "", "default":
	case "qb":
		ds = append(ds, diag.New("WB4001", source.Span{}, "feature", "QB dialect"))
	default:
```
New:
```go
	case "", "default", "modern", "qb":
	default:
```

Edit: `internal/wasbas/sema/sema.go`
Old:
```go
		f := fs.Add(pf.Path, pf.Text)
```
New:
```go
		f := fs.AddWithDialect(pf.Path, pf.Text, manifestDialect(p))
```

Edit: `internal/wasbas/sema/sema.go`
Old:
```go
	entry := mods[len(mods)-1]
	f := entry.File
	c.applyOptions(f.Body)
```
New:
```go
	entry := mods[len(mods)-1]
	f := entry.File
	c.applyOptions(f.Body)
	c.qbModules(mods)
```

Edit: `internal/wasbas/sema/sema.go`
Old:
```go
	for _, ps := range p.Params {
		key := fold(ps.Name)
```
New:
```go
	for _, ps := range p.Params {
		key := c.paramKey(ps)
```

Edit: `internal/wasbas/sema/modules.go`
Old:
```go
			sf := fs.Add(pf.Path, pf.Text)
```
New:
```go
			sf := fs.AddWithDialect(pf.Path, pf.Text, manifestDialect(p))
```

Edit: `internal/wasbas/sema/modules.go`
Old:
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
```
New:
```go
// moduleBody collects the top-level statements of m that run at start-up. The
// entry module keeps everything except procedures, TYPEs, interfaces, enums,
// imports, DEF and DECLARE statements and the OPTION statements of a QB file
// (CR-B8); any other module may only declare (WB4003). Class declarations
// stay: their Shared initializers run there.
func (c *checker) moduleBody(m *Module) []ast.Stmt {
	var body []ast.Stmt
	for _, s := range m.File.Body {
		switch s.(type) {
		case *ast.ProcDecl, *ast.TypeDecl, *ast.InterfaceDecl, *ast.EnumDecl, *ast.ImportStmt, *ast.DefTypeStmt, *ast.DeclareStmt:
			continue
		case *ast.OptionStmt:
			if m.File.Dialect == source.DialectQB {
				continue
			}
		}
```

- [ ] **Step 9: Name hooks in `symbols.go`**

The three-line WB4001 branch of `declSuffix` stays byte for byte, because A5 edits it (CR-A9).

Edit: `internal/wasbas/sema/symbols.go`
Old:
```go
func (c *checker) declSuffix(id *ast.Ident) {
	if id.Suffix != 0 {
```
New:
```go
func (c *checker) declSuffix(id *ast.Ident) {
	if c.qbAt(id.S) {
		return // QB: the suffix is part of the name (P4b-6)
	}
	if id.Suffix != 0 {
```

Edit: `internal/wasbas/sema/symbols.go`
Old:
```go
func (c *checker) useSuffix(id *ast.Ident) {
	if id.Suffix != 0 && !dollarBuiltin(id) {
```
New:
```go
func (c *checker) useSuffix(id *ast.Ident) {
	if c.qbAt(id.S) {
		return // QB: the suffix is part of the name (P4b-6)
	}
	if id.Suffix != 0 && !dollarBuiltin(id) {
```

Edit: `internal/wasbas/sema/symbols.go`
Old:
```go
func (c *checker) lookupIdent(id *ast.Ident) *Symbol {
	if dollarBuiltin(id) {
```
New:
```go
func (c *checker) lookupIdent(id *ast.Ident) *Symbol {
	if c.qbAt(id.S) {
		return c.qbLookup(id)
	}
	if dollarBuiltin(id) {
```

Edit: `internal/wasbas/sema/symbols.go`
Old:
```go
	c.useSuffix(id)
	sym := c.resultOf(c.lookupIdent(id))
	if sym == nil {
		if c.opts.Explicit {
```
New:
```go
	c.useSuffix(id)
	sym := c.resultOf(c.lookupIdent(id))
	if sym == nil && c.qbAt(id.S) {
		if sym = c.qbMissing(id, 0); sym == nil {
			return nil
		}
	}
	if sym == nil {
		if c.opts.Explicit {
```

Edit: `internal/wasbas/sema/symbols.go`
Old:
```go
	t, handled := c.specialType(tr)
	if !handled {
		if tr.Name == nil {
```
New:
```go
	t, handled := c.fixedType(tr)
	if !handled {
		t, handled = c.specialType(tr)
	}
	if !handled {
		if tr.Name == nil {
```

Edit: `internal/wasbas/sema/symbols.go`
Old:
```go
func (c *checker) namedType(tr *ast.TypeRef) types.Type {
	if t := types.Primitive(tr.Name.Name); t != nil {
```
New:
```go
func (c *checker) namedType(tr *ast.TypeRef) types.Type {
	if t := c.qbPrimitive(tr); t != nil {
		return t
	}
	if t := types.Primitive(tr.Name.Name); t != nil {
```

- [ ] **Step 10: Declaration hooks in `decls.go`**

Edit: `internal/wasbas/sema/decls.go`
Old:
```go
		sym.Public = d.Public
		sym.Decl = d.Name.S
```
New:
```go
		sym.Public = d.Public || c.qbExported(d.S)
		sym.Decl = d.Name.S
```

Edit: `internal/wasbas/sema/decls.go`
Old:
```go
			t := c.resolveType(fd.Type)
			if t == nil {
				t = types.TInvalid
			}
			f := &types.Field{Name: fd.Name.Name, Type: t, Index: len(td.st.Fields), Decl: fd.Name.S, ReadOnly: fd.Mods.ReadOnly}
			if len(fd.Dims) > 0 {
```
New:
```go
			c.qbFixedOK = true
			t := c.resolveType(fd.Type)
			c.qbFixedOK = false
			if t == nil {
				t = types.TInvalid
			}
			f := &types.Field{Name: fd.Name.Name, Type: t, Index: len(td.st.Fields), Decl: fd.Name.S, ReadOnly: fd.Mods.ReadOnly}
			f.Base = c.optionBase()
			if len(fd.Dims) > 0 {
```

Edit: `internal/wasbas/sema/decls.go`
Old:
```go
		lo, okLo := int64(0), true
```
New:
```go
		lo, okLo := int64(c.optionBase()), true
```

Edit: `internal/wasbas/sema/decls.go`
Old:
```go
		sym.Public = d.Public
		sym.Proc = p
		p.Sym = sym
```
New:
```go
		sym.Public = d.Public
		sym.Proc = p
		p.Sym = sym
		c.qbProc(p)
```

Edit: `internal/wasbas/sema/decls.go`
Old:
```go
		ps.ParamIndex = len(sig.Params)
		c.info.Defs[prm.Name] = ps
```
New:
```go
		ps.ParamIndex = len(sig.Params)
		c.qbParamKey(ps, prm)
		c.info.Defs[prm.Name] = ps
```

Edit: `internal/wasbas/sema/decls.go`
Old:
```go
		if d.Result == nil {
			c.report("WB2009", d.Name.S, "name", d.Name.Name)
		} else if t := c.resolveType(d.Result); t != nil {
```
New:
```go
		if d.Result == nil && c.qbAt(d.Name.S) {
			rt = c.qbResultType(d)
		} else if d.Result == nil {
			c.report("WB2009", d.Name.S, "name", d.Name.Name)
		} else if t := c.resolveType(d.Result); t != nil {
```

Edit: `internal/wasbas/sema/decls.go`
Old:
```go
	if prm.Type == nil {
		c.report("WB2009", prm.Name.S, "name", prm.Name.Name)
	} else if t := c.resolveType(prm.Type); t != nil {
```
New:
```go
	if prm.Type == nil && c.qbAt(prm.Name.S) {
		tp.Type = c.qbParamType(prm)
	} else if prm.Type == nil {
		c.report("WB2009", prm.Name.S, "name", prm.Name.Name)
	} else if t := c.resolveType(prm.Type); t != nil {
```

Edit: `internal/wasbas/sema/decls.go`
Old:
```go
	tp.ByRef = prm.Mode == ast.ModeByRef && !tp.Array
```
New:
```go
	tp.ByRef = (prm.Mode == ast.ModeByRef || (prm.Mode == ast.ModeDefault && c.qbAt(prm.S))) && !tp.Array
```

Edit: `internal/wasbas/sema/decls.go`
Old:
```go
func (c *checker) dimStmt(s *ast.DimStmt) {
	main := c.proc == c.prog.Main
```
New:
```go
func (c *checker) dimStmt(s *ast.DimStmt) {
	if c.qbAt(s.S) {
		c.qbDimStmt(s)
		return
	}
	main := c.proc == c.prog.Main
```

Edit: `internal/wasbas/sema/decls.go`
Old:
```go
		var t types.Type
		if it.Type != nil {
			t = c.resolveType(it.Type)
		}
		var val *types.ConstValue
		if vt := c.expr(it.Value); vt != nil {
			v, ok := c.info.Consts[it.Value]
			switch {
			case !ok:
				c.requireConst(it.Value)
			case it.Type == nil:
```
New:
```go
		var t types.Type
		if it.Type != nil {
			t = c.resolveType(it.Type)
		}
		typed := it.Type != nil
		if !typed && it.Name.Suffix != 0 && c.qbAt(it.Name.S) {
			t, typed = suffixType(it.Name.Suffix), true
		}
		var val *types.ConstValue
		if vt := c.expr(it.Value); vt != nil {
			v, ok := c.info.Consts[it.Value]
			switch {
			case !ok:
				c.requireConst(it.Value)
			case !typed:
```

Edit: `internal/wasbas/sema/decls.go`
Old:
```go
		sym, at := c.arrayVar(it.Name)
		if sym == nil {
			continue
		}
```
New:
```go
		c.qbReDim(it)
		sym, at := c.arrayVar(it.Name)
		if sym == nil {
			continue
		}
```

- [ ] **Step 11: Expression, conversion, call and target hooks**

Edit: `internal/wasbas/sema/expr.go`
Old:
```go
func (c *checker) record(e ast.Expr, t types.Type) types.Type {
	if bad(t) {
		return nil
	}
	c.info.Types[e] = t
	return t
}
```
New:
```go
// record stores the natural type of e. A fixed string (CR-B7) is recorded as
// its FixedStringType with Convert String, and reads as String.
func (c *checker) record(e ast.Expr, t types.Type) types.Type {
	if bad(t) {
		return nil
	}
	c.info.Types[e] = t
	if t.Kind() == types.FixedString {
		c.info.Convert[e] = types.TString
		return types.TString
	}
	return t
}
```

Edit: `internal/wasbas/sema/expr.go`
Old:
```go
func (c *checker) intLit(e *ast.IntLit) types.Type {
	switch e.Suffix {
```
New:
```go
func (c *checker) intLit(e *ast.IntLit) types.Type {
	if c.qbAt(e.S) {
		return c.qbIntLit(e)
	}
	switch e.Suffix {
```

Edit: `internal/wasbas/sema/expr.go`
Old:
```go
func (c *checker) floatLit(e *ast.FloatLit) types.Type {
	if e.Suffix == '!' {
```
New:
```go
func (c *checker) floatLit(e *ast.FloatLit) types.Type {
	if c.qbAt(e.S) {
		return c.qbFloatLit(e)
	}
	if e.Suffix == '!' {
```

Edit: `internal/wasbas/sema/expr.go`
Old:
```go
		if t, v, isMin := minLiteral(lit); isMin {
```
New:
```go
		if t, v, isMin := c.minLit(lit); isMin {
```

Edit: `internal/wasbas/sema/expr.go`
Old:
```go
	opType, result, ok := binaryTypes(e.Op, lt, rt)
	if !ok {
		c.report("WB2102", e.OpSpan, "op", e.Op.Symbol(), "left", lt.String(), "right", rt.String())
		return nil
	}
```
New:
```go
	opType, result, ok := binaryTypes(e.Op, lt, rt)
	qb := c.qbAt(e.OpSpan)
	if qb {
		opType, result, ok = qbBinaryTypes(e.Op, lt, rt)
	}
	if !ok {
		c.report("WB2102", e.OpSpan, "op", e.Op.Symbol(), "left", lt.String(), "right", rt.String())
		return nil
	}
```

Edit: `internal/wasbas/sema/expr.go`
Old:
```go
	c.fold(e, opType, result)
	return result
}
```
New:
```go
	c.fold(e, opType, result)
	if qb {
		c.qbFoldCompare(e)
	}
	return result
}
```

Edit: `internal/wasbas/sema/convert.go`
Old:
```go
	if ok, handled := c.refCoerce(e, from, to, ctx); handled {
		return ok
	}
```
New:
```go
	if ok, handled := c.refCoerce(e, from, to, ctx); handled {
		return ok
	}
	if ok, handled := c.qbCoerce(e, from, to); handled {
		return ok
	}
```

Edit: `internal/wasbas/sema/calls.go`
Old:
```go
	id, isIdent := e.Fun.(*ast.Ident)
	if isIdent {
		sym := c.lookupIdent(id)
		if sym == nil {
			c.useSuffix(id)
```
New:
```go
	id, isIdent := e.Fun.(*ast.Ident)
	if isIdent {
		if t, handled := c.qbCallExpr(e, id); handled {
			return t
		}
		sym := c.lookupIdent(id)
		if sym == nil {
			c.useSuffix(id)
```

The target keeps the read type String for a fixed string (CR-B7). In a QB file a whole array as a target is WB4106.

Edit: `internal/wasbas/sema/stmts.go`
Old:
```go
	sym.Written = true
	if sym.Type == nil {
		return nil, nil
	}
	if _, isArray := sym.Type.(*types.ArrayType); isArray && !wholeArrayTarget(sym) {
		c.report("WB4001", id.S, "feature", "Array assignment")
		return nil, nil
	}
	c.record(id, sym.Type)
	return sym.Type, sym
}
```
New:
```go
	sym.Written = true
	if sym.Type == nil {
		return nil, nil
	}
	_, isArray := sym.Type.(*types.ArrayType)
	switch {
	case isArray && c.qbAt(id.S):
		c.report("WB4106", id.S, "name", id.Name)
		return nil, nil
	case isArray && !wholeArrayTarget(sym):
		c.report("WB4001", id.S, "feature", "Array assignment")
		return nil, nil
	}
	return c.record(id, sym.Type), sym
}
```

- [ ] **Step 12: Run the sema tests and see them pass**

```bash
go test ./internal/wasbas/sema/ -count=1
```
Expected: `ok  aurago/internal/wasbas/sema`. This includes `TestExpect/qb_names`, `TestCheckProjectQBModule`, `TestCheckProjectErrors` and `TestCoverage`.

`TestCoverage` must not name a code. If it names one of WB1033, WB1034, WB4101, WB4104, WB4107 or WB4108, Part A's `qb_parse.bas` lacks that expectation. Stop and report; do not put the code back into `pending`.

- [ ] **Step 13: Check Part A's QB sema programs**

```bash
go test ./internal/wasbas/sema/ -run '(?i)(TestExpect)/(qb_)' -count=1 -v
```
Expected: `--- PASS: TestExpect/qb_names` and `--- PASS: TestExpect/qb_parse`.

The dry run confirmed that both pass with `qb_parse.bas` as Part A wrote it, so this task does not edit it. If either fails, stop and report.

- [ ] **Step 14: Format corpus and the WasBas build**

```bash
go test ./internal/wasbas/format/ -run '(?i)(TestFormatCorpus)' -count=1
```
Expected: `ok  aurago/internal/wasbas/format`. `qb_names.bas` comes back unchanged (A4).

```bash
go build ./internal/wasbas/... && go vet ./internal/wasbas/sema/
```
Expected: no output. Lowering, the compiler and the LSP still build with the new record fields.

- [ ] **Step 15: gofmt check**

```bash
gofmt -l internal/wasbas/sema
```
Expected: no output. If a file is listed, run `gofmt -w` on it and rerun Step 12.

- [ ] **Step 16: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): QB names, declarations, literals, operators and conversions in sema" -- internal/wasbas/sema/qb_names.go internal/wasbas/sema/qb_decls.go internal/wasbas/sema/qb_calls.go internal/wasbas/sema/info.go internal/wasbas/sema/modules.go internal/wasbas/sema/sema.go internal/wasbas/sema/symbols.go internal/wasbas/sema/decls.go internal/wasbas/sema/expr.go internal/wasbas/sema/convert.go internal/wasbas/sema/calls.go internal/wasbas/sema/stmts.go internal/wasbas/sema/coverage_test.go internal/wasbas/sema/sema_test.go internal/wasbas/testdata/sema/qb_names.bas
```
Expected:
- `detect-changes` lists the edited sema symbols. Report `partial`, `truncated` or UNKNOWN results.
- One commit with the listed files.

### Task B3: QB statements, On Error sema, QB overload lists, BindPrelude calls and Erl

**Files:**
- Create:
  - `internal/wasbas/sema/qb_stmts.go`: GOSUB, RETURN, ON … GOTO/GOSUB, ON ERROR, RESUME, ERROR, SWAP, MID$ =, WRITE and the PRINT USING format
  - `internal/wasbas/testdata/sema/qb_stmts.bas`
- Modify:
  - `internal/wasbas/builtins/qb.go`: `Erl`, `attachQBLists`
  - `internal/wasbas/builtins/builtins.go`: one line in `collect`
  - `internal/wasbas/builtins/builtins_test.go`: `p4bOrder`, `rtlibStmt`, `TestQBLists`
  - `internal/wasbas/reference/reference_test.go`: the `Erl` pin with `"dialect":"qb"`
  - `internal/wasbas/sema/qb_calls.go`: QB overload lists, QB narrowing for builtin arguments, SpecialKind calls, `Erl`, `preludeProc`, `preludeCall`
  - `internal/wasbas/sema/calls.go`, `symbols.go`, `decls.go`, `stmts.go`: one-line hooks
  - `internal/wasbas/sema/prelude.go`: On Error and Resume pull in the exceptions module, and a QB user file pulls in the `qb` module (`hasQBFile`, P4b-20)
  - `internal/wasbas/format/layout.go`: `spelling` reads `builtins.LookupIn(src, false)`
  - `internal/wasbas/project/manifest.go`: the `Manifest` doc comment for `"qb"`, `"modern"` and `"default"`
  - `internal/wasbas/sema/coverage_test.go`: `pending` keeps only WB4004
  - `ui/wasbas-manual/`: HTML outputs regenerated by `--html-only` (P4b-23; `builtins.All` is a hashed input)
- Test:
  - `go test ./internal/wasbas/builtins/ ./internal/wasbas/reference/ ./internal/wasbas/sema/`
  - lower `TestBuiltinBindings`, `go test ./internal/wasbas/format/`
  - the manual checks and the ui guards

**Minimal tests (P4b-1, §12 B3):**
- `testdata/sema/qb_stmts.bas` expects WB2135 (SWAP of a Short and a Single), WB2405 (RESUME in a SUB without ON ERROR) and WB2007 (GOSUB to an unknown label). It also holds a clean `ON … GOSUB` label list.
  - Every other line is clean QB: SWAP, ON GOTO, MID$ =, WRITE with ERL, raw DATA with READ, and a SUB with ON ERROR GOTO, ERROR, ERR, ERL and RESUME NEXT.
- `TestQBLists` pins the B.2 table in one function. The reference test gains one pin for the `Erl` entry.

**Tests this task breaks, and how it fixes them:**
- **`builtins.TestTableOrder`:** `Erl` joins the table, so `p4bOrder` gains ` Erl`.
- **`builtins.TestRegistryInvariants`:** this test checks the QB lists since B1. Their rtlib names join `rtlibStmt`.
- **`reference.TestDocumentShape`:** it gains the `Erl` pin. The count check reads `builtins.All`, so it follows by itself.
- **`sema.TestCoverage`:** `pending` loses WB2135 and WB2405, which `qb_stmts.bas` now expects.
- **manual `TestFresh`:** the reference document changed. The `--html-only` build reruns in Step 12.

**Design notes the steps rely on:**
- **QB lists.** QB lists attach to existing entries in `attachQBLists`, which `collect` runs after the qb.go entries are appended. `math.go`, `strings.go` and `console.go` stay untouched (CR-B4).
- **Overload choice in QB files.** `qbOverloads` lends `builtinCall` a copy of the Builtin whose `Overloads` is the QB list:
  - the copy shares the slice, so a resolved `Overload` points into `Builtin.QB`;
  - `Call.Builtin` stays the registry entry.
  - When no overload accepts the arguments by widening, `qbResolve` admits numbers and Booleans for numeric parameters (QB's implicit narrowing). `qbCoerce` from B2 then records the conversion without WB2105.
- **SpecialKind calls.** A SpecialKind builtin reaches `call` only from a QB file (B2's `qbBuiltin`). `INPUT$` goes through `builtinCall` with its QB list. `ERL` is recorded directly: `Program.Erl`, Result Integer.
- **BindPrelude calls.** `preludeCall` turns a resolved BindPrelude call into `CallUser` on the prelude procedure:
  - `Args` and `Defaults` are cut to the procedure's parameters;
  - the given arguments beyond them go to `Extra`.
  - The `qb` prelude module arrives with C4. Until then, every QB call of CLS, COLOR, LOCATE, SLEEP, STRING$ or INPUT$ is WB9001 (B.4). The test program avoids them.
- **`qb` prelude inclusion.** B3 already includes the `qb` module in every program with a QB user file (`hasQBFile` in `preludeModules`). The rule is a no-op until C4 adds `prelude/qb.bas`, and C4 edits no sema file.
- **Formatter.** `spelling` reads `builtins.LookupIn(src, false)`, so a modern identifier `erl` is not recased to the QB-only `Erl`. The formatter leaves QB files untouched (A4).
- **WB2405.** It needs an `OnErrorStmt` anywhere in the same procedure, so `RESUME` may stand above the `ON ERROR`. At module level, "the procedure" is the current module's top-level code.
- **Positions.** WB2135 and WB2405 are reported at the statement word.

- [ ] **Step 1: Impact checks for every edited function**

```bash
for s in collect qbBuiltins call builtinCall lookup dollarBuiltin collectData printStmt scanIdents preludeModules spelling TestDocumentShape; do
  echo "== $s"
  node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "$s" --direction upstream --repo .
done
```
Expected:
- **Where the symbols resolve:**
  - `collect` and `qbBuiltins` in `internal/wasbas/builtins`;
  - `TestDocumentShape` in `internal/wasbas/reference`;
  - `spelling` in `internal/wasbas/format`;
  - everything else in `internal/wasbas/sema`.
  - The `Manifest` edit changes only a doc comment and needs no impact call.
  - The generic names (`collect`, `call`, `lookup`) may be ambiguous across the repo. Take the WasBas function.
- **Callers:**
  - `collect` feeds the `All` variable;
  - `call` and `builtinCall` are reached from `callExpr`, `callStmt`, `callHandler` and B2's `qbCallExpr`;
  - `lookup` is reached from `lookupIdent`;
  - `scanIdents` from `preludeModules`, and `preludeModules` from `checkModules`;
  - `spelling` from the formatter's layout pass in `internal/wasbas/format`;
  - `collectData` from `checkModules`;
  - `printStmt` from `execStmt`.
- **Risk.** LOW, MEDIUM or UNKNOWN. Every sema hook is guarded by `qbAt` or by data that only QB files produce.
- **On HIGH or CRITICAL** for any symbol, stop and report.
- **On UNKNOWN**, confirm with `git grep -nw "<symbol>" -- internal/wasbas` and continue.

- [ ] **Step 2: Write the failing builtins and reference tests**

Edit: `internal/wasbas/builtins/builtins_test.go`
Old:
```go
// p4bOrder is the P4b part of the table order (Phase 4, builtins/qb.go).
const p4bOrder = "CByte CSByte CShort CUShort"
```
New:
```go
// p4bOrder is the P4b part of the table order (Phase 4, builtins/qb.go).
const p4bOrder = "CByte CSByte CShort CUShort Erl"
```

Edit: `internal/wasbas/builtins/builtins_test.go`
Old:
```go
	"rt_randomize_timer": false, "rt_rnd_seed": false,
}
```
New:
```go
	"rt_randomize_timer": false, "rt_rnd_seed": false,
	// QB overload lists (P4b-18, P4b-19); Part C4 adds them to rtlib.
	"rt_qbrnd": false, "rt_qbrnd_arg": false, "rt_qbrnd_timer": false, "rt_qbrnd_seed": false,
	"rt_qb_chr": true, "rt_qb_asc": true,
}
```

Edit: `internal/wasbas/builtins/builtins_test.go`
Old:
```go
func TestDollarAliases(t *testing.T) {
```
New:
```go
// TestQBLists pins the QB overload lists and Erl (B.2). It checks:
//   - which entries have a list;
//   - the QB results of CInt and CLng;
//   - that the Single math overloads use the Double overload's target;
//   - the QB rtlib names and the prelude bindings.
func TestQBLists(t *testing.T) {
	var names []string
	for _, b := range All {
		if b.QB != nil {
			names = append(names, b.Name)
		}
	}
	if got, want := strings.Join(names, " "), "Chr Asc String CInt CLng Sqr Sin Cos Tan Atn Exp Log Rnd Randomize Input Sleep Cls Locate Color"; got != want {
		t.Errorf("entries with a QB list = %s, want %s", got, want)
	}
	for name, result := range map[string]types.Type{"CInt": types.TShort, "CLng": types.TInteger} {
		q := Lookup(name).QB
		if len(q) != 5 || q[0].Bind != BindIntrinsic || q[0].Target != "cint" || q[4].Result != result || q[4].Params[0].Type != types.TBoolean {
			t.Errorf("%s QB = %+v", name, q)
		}
	}
	for _, name := range []string{"Sqr", "Sin", "Cos", "Tan", "Atn", "Exp", "Log"} {
		b := Lookup(name)
		q := b.QB
		if len(q) != 2 || q[0].Result != types.TSingle || q[0].Params[0].Type != types.TSingle || q[0].Target != b.Overloads[0].Target || q[0].Stmt != b.Overloads[0].Stmt || q[1].Result != types.TDouble {
			t.Errorf("%s QB = %+v", name, q)
		}
	}
	first := func(name string) Overload {
		if q := Lookup(name).QB; len(q) > 0 {
			return q[0]
		}
		return Overload{}
	}
	qbTargets := func(name string) string {
		var parts []string
		for _, o := range Lookup(name).QB {
			parts = append(parts, o.Target)
		}
		return strings.Join(parts, " ")
	}
	for name, want := range map[string]string{
		"Rnd": "rt_qbrnd rt_qbrnd_arg", "Randomize": "rt_qbrnd_timer rt_qbrnd_seed", "Chr": "rt_qb_chr", "Asc": "rt_qb_asc",
		"String": "qb.__QbString qb.__QbStringS", "Input": "qb.__QbInputChars", "Sleep": "qb.__QbSleep",
		"Cls": "qb.__QbCls", "Locate": "qb.__QbLocate", "Color": "qb.__QbColor",
	} {
		if got := qbTargets(name); got != want {
			t.Errorf("%s QB targets = %q, want %q", name, got, want)
		}
	}
	if r := first("Rnd"); r.Result != types.TSingle || len(r.Params) != 0 {
		t.Errorf("Rnd QB = %+v", r)
	}
	if loc := first("Locate"); loc.Bind != BindPrelude || len(loc.Params) != 5 || loc.Params[0].Default.I != 0 || loc.Params[4].Default.I != 0 {
		t.Errorf("Locate QB = %+v", loc)
	}
	if cls := first("Cls"); len(cls.Params) != 1 || cls.Params[0].Default.I != -1 {
		t.Errorf("Cls QB = %+v", cls)
	}
	erl := LookupIn("ERL", true)
	if erl == nil || LookupIn("Erl", false) != nil || !erl.QBOnly || erl.Kind != SpecialKind || erl.Phase != 4 || erl.Category != "control" || len(erl.Overloads) != 1 || erl.Overloads[0].Bind != BindSpecial {
		t.Errorf("Erl = %+v", erl)
	}
}

func TestDollarAliases(t *testing.T) {
```

Edit: `internal/wasbas/reference/reference_test.go`
Old:
```go
		`],"topics":[{"id":"program","title":"Program structure","keywords":["Print",`,
	} {
```
New:
```go
		`],"topics":[{"id":"program","title":"Program structure","keywords":["Print",`,
		`{"name":"Erl","aliases":[],"kind":"statement","category":"control","doc":"Returns the number of the last numbered line at or before the statement that raised the error, or 0.","example":"","suspends":false,"dialect":"qb","signatures":[]}],"topics":[`,
	} {
```

- [ ] **Step 3: Run them and see them fail**

```bash
go test ./internal/wasbas/builtins/ ./internal/wasbas/reference/ -count=1
```
Expected: FAIL in both packages.
- **builtins:**
  - `TestTableOrder`: the wanted list ends with `Erl`;
  - `TestQBLists`: `entries with a QB list = , want Chr Asc String …`, the CInt/CLng and math rows, the target rows, and `Erl = <nil>`.
  - `TestRegistryInvariants` still passes, because there are no QB lists yet.
- **reference:** `TestDocumentShape` reports ``document lacks {"name":"Erl",…``.

- [ ] **Step 4: Add `Erl` and the QB overload lists**

Edit: `internal/wasbas/builtins/qb.go`
Old:
```go
// qbBuiltins are the P4b entries (Phase 4) in table order: the small-integer
// conversions of both dialects (P4b-7).
func qbBuiltins() []*Builtin {
```
New:
```go
// qbBuiltins are the P4b entries (Phase 4) in table order: the small-integer
// conversions of both dialects (P4b-7) and the QB-only Erl (CR-B16).
func qbBuiltins() []*Builtin {
```

Edit: `internal/wasbas/builtins/qb.go`
Old:
```go
	return []*Builtin{
		conv("CByte", types.TByte, "Converts x to Byte (0 to 255), rounding half to even; out of range raises error 6."),
```
New:
```go
	erl := special("Erl", "control", "Returns the number of the last numbered line at or before the statement that raised the error, or 0.", nil)
	erl.Phase = 4
	erl.QBOnly = true
	return []*Builtin{
		conv("CByte", types.TByte, "Converts x to Byte (0 to 255), rounding half to even; out of range raises error 6."),
```

Edit: `internal/wasbas/builtins/qb.go`
Old:
```go
		conv("CUShort", types.TUShort, "Converts x to UShort (0 to 65535), rounding half to even; out of range raises error 6."),
	}
}
```
New:
```go
		conv("CUShort", types.TUShort, "Converts x to UShort (0 to 65535), rounding half to even; out of range raises error 6."),
		erl,
	}
}

// attachQBLists gives existing entries the overload lists that QB files use
// instead of Overloads (B.2, CR-B1):
//   - QB integer results for CInt and CLng;
//   - a Single overload ahead of the Double one for the float functions;
//   - the QBasic generator for Rnd and Randomize (P4b-19);
//   - CP437 for Chr and Asc;
//   - the qb prelude procedures for String, Input, Sleep, Cls, Locate and
//     Color (P4b-18).
//
// collect calls it once, after every entry exists.
func attachQBLists(all []*Builtin) {
	byName := make(map[string]*Builtin, len(all))
	for _, b := range all {
		byName[b.Name] = b
	}
	convertible := []types.Type{tI, tL, tS, tD, tB}
	conv := func(result types.Type) []Overload {
		out := make([]Overload, 0, len(convertible))
		for _, t := range convertible {
			out = append(out, ov(BindIntrinsic, "cint", result, arg("x", t)))
		}
		return out
	}
	byName["CInt"].QB = conv(types.TShort)
	byName["CLng"].QB = conv(tI) // QB LONG is 32 bits (CR-B12)
	for _, name := range []string{"Sqr", "Sin", "Cos", "Tan", "Atn", "Exp", "Log"} {
		b := byName[name]
		single := b.Overloads[0]
		single.Params = []Param{arg("x", tS)}
		single.Result = tS
		b.QB = []Overload{single, b.Overloads[0]}
	}
	byName["Rnd"].QB = []Overload{ov(BindRtlib, "rt_qbrnd", tS), ov(BindRtlib, "rt_qbrnd_arg", tS, arg("x", tD))}
	byName["Randomize"].QB = []Overload{ov(BindRtlib, "rt_qbrnd_timer", tV), ov(BindRtlib, "rt_qbrnd_seed", tV, arg("seed", tD))}
	byName["Chr"].QB = []Overload{withStmt(ov(BindRtlib, "rt_qb_chr", tStr, arg("code", tI)))}
	byName["Asc"].QB = []Overload{withStmt(ov(BindRtlib, "rt_qb_asc", tI, arg("s", tStr)))}
	byName["String"].QB = []Overload{
		ov(BindPrelude, "qb.__QbString", tStr, arg("count", tI), arg("code", tI)),
		ov(BindPrelude, "qb.__QbStringS", tStr, arg("count", tI), arg("s", tStr)),
	}
	byName["Input"].QB = []Overload{ov(BindPrelude, "qb.__QbInputChars", tStr, arg("count", tI))}
	byName["Sleep"].QB = []Overload{ov(BindPrelude, "qb.__QbSleep", tV, optArg("seconds", tI, 0))}
	byName["Cls"].QB = []Overload{ov(BindPrelude, "qb.__QbCls", tV, optArg("mode", tI, -1))}
	byName["Locate"].QB = []Overload{ov(BindPrelude, "qb.__QbLocate", tV,
		optArg("row", tI, 0), optArg("col", tI, 0), optArg("cursor", tI, 0), optArg("start", tI, 0), optArg("stop", tI, 0))}
	byName["Color"].QB = []Overload{ov(BindPrelude, "qb.__QbColor", tV, optArg("fore", tI, -1), optArg("back", tI, -1))}
}
```

Edit: `internal/wasbas/builtins/builtins.go`
Old:
```go
	all = append(all, qbBuiltins()...)
	return all
```
New:
```go
	all = append(all, qbBuiltins()...)
	attachQBLists(all)
	return all
```

`reference.go` needs no edit. B1's `describe` already writes `"dialect": "qb"` for a `QBOnly` entry, and `signatures` lists none for a SpecialKind entry.

- [ ] **Step 5: Run the builtins, reference and binding tests and see them pass**

```bash
go test ./internal/wasbas/builtins/ ./internal/wasbas/reference/ -count=1
```
Expected: `ok` for both packages.
- `TestRegistryInvariants` now also checks every QB overload:
  - each rtlib name is in `rtlibStmt` with its Stmt flag;
  - the host targets are the `wb.math_*` imports;
  - every BindPrelude target starts with `qb.__Qb`;
  - every Sub overload returns Void;
  - every optional parameter has a default.

```bash
go test ./internal/wasbas/lower/ -run '(?i)(TestBuiltinBindings)' -count=1
```
Expected: `ok  aurago/internal/wasbas/lower`. The test reads only `Overloads`. `Erl`'s BindSpecial overload has no case there.

- [ ] **Step 6: Write the failing sema program and shrink the pending set**

File: `internal/wasbas/testdata/sema/qb_stmts.bas`
```basic
'$DIALECT: QB
' qb_stmts: QB statements in sema (P4b B3): GOSUB, ON, ON ERROR, RESUME, ERROR, SWAP, MID$, WRITE, DATA.
DIM a AS INTEGER, b AS INTEGER, s AS STRING * 6
a = 1
b = 2
SWAP a, b
SWAP a, x! ' expect: WB2135 @7:1
ON a GOSUB Alpha, Beta
ON b GOTO Finish
GOSUB Nowhere ' expect: WB2007 @10:7
n = 2
MID$(s, n, 2) = "xy"
WRITE a, s, ERL
DATA 1, abc
READ n, t$
Finish:
END
Alpha:
RETURN
Beta:
RETURN

SUB Fails
    ON ERROR GOTO Handler
    ERROR 5
    EXIT SUB
Handler:
    PRINT ERR; ERL
    RESUME NEXT
END SUB

SUB Lost
    RESUME ' expect: WB2405 @33:5
END SUB
```

What each line checks:
- **Line 7:** `a` is Short (`AS INTEGER`) and `x!` is an implicit Single.
- **Line 10:** `Nowhere` is no label of the module-level code.
- **Line 33:** `Lost` has no `ON ERROR`.

Lines 6, 8, 9 and 11 to 29 must stay clean:
- **SWAP and ON:** `SWAP` of two Shorts; the `ON … GOSUB` label list and `ON … GOTO`.
- **MID$ =:** on a fixed string with a Single start (implicit narrowing).
- **WRITE:** with `ERL`.
- **DATA:** raw items, read into `n!` and `t$`. The DATA line carries no comment, because raw DATA would swallow it.
- **The labels:** after `END`, each with a `RETURN`.
- **SUB Fails:**
  - a handler label in the same procedure;
  - `ERROR 5`;
  - `ERR` and `ERL` in the handler;
  - `RESUME NEXT`.

Edit: `internal/wasbas/sema/coverage_test.go`
Old:
```go
// pending lists the P4b codes whose sema expectations arrive with later tasks
// (P4b Part 0 section 10.1): B3 removes WB2135 and WB2405, and A5 removes
// WB4004 and deletes the set.
var pending = map[diag.Code]bool{
	"WB2135": true, "WB2405": true, "WB4004": true,
}
```
New:
```go
// pending lists the P4b codes whose sema expectations arrive with later tasks
// (P4b Part 0 section 10.1): A5 removes WB4004 and deletes the set.
var pending = map[diag.Code]bool{
	"WB4004": true,
}
```

- [ ] **Step 7: Run it and see it fail**

```bash
go test ./internal/wasbas/sema/ -run '(?i)(TestExpect)/(qb_stmts)' -count=1
```
Expected: FAIL with `diagnostics differ`.
- `want: WB2007 @10:7, WB2135 @7:1, WB2405 @33:5`.
- `got` holds:
  - WB9001 (`no checker for *ast.SwapStmt` and the other QB statement nodes) at the statement starts;
  - WB2004 @28:16 for `ERL`, which `call` does not accept yet.

- [ ] **Step 8: Create `qb_stmts.go`**

File: `internal/wasbas/sema/qb_stmts.go`
```go
package sema

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/types"
)

// QB statements (P4b-14, P4b-16, P4b-22, B.4). The checked forms are:
//   - GOSUB and RETURN;
//   - ON ... GOTO/GOSUB;
//   - ON ERROR, RESUME and ERROR;
//   - SWAP, MID$ = and WRITE;
//   - the PRINT USING format.
//
// The parser makes these nodes only in QB files. Their labels belong to the
// procedure being checked, as for GoTo. At module level that procedure is
// Main, whose labels are those of every module's top-level code.

func init() { stmtHandlers = append(stmtHandlers, (*checker).qbStmt) }

// qbStmt checks the QB statement kinds.
func (c *checker) qbStmt(s ast.Stmt) bool {
	switch s := s.(type) {
	case *ast.GoSubStmt:
		c.proc.GoSubs = true
		c.qbLabel(s.Label)
	case *ast.GoSubReturnStmt:
		c.qbLabel(s.Label) // without a GOSUB in the procedure GoSubs stays false (CR-B15)
	case *ast.OnGoToStmt:
		c.qbInt(s.Index)
		if s.GoSub {
			c.proc.GoSubs = true
		}
		for _, l := range s.Labels {
			c.qbLabel(l)
		}
	case *ast.OnErrorStmt:
		c.onError(s)
	case *ast.ResumeStmt:
		c.resume(s)
	case *ast.ErrorStmt:
		c.qbInt(s.Number)
	case *ast.SwapStmt:
		c.swap(s)
	case *ast.MidAssignStmt:
		c.midAssign(s)
	case *ast.WriteStmt:
		// File is nil in P4b; J2 checks WRITE #.
		for _, x := range s.Items {
			c.printItem(x)
		}
	default:
		return false
	}
	return true
}

// qbLabel resolves a label of the current procedure and records it in
// Info.Labels. A missing label is WB2007. A nil label (a plain RETURN) is
// nothing.
func (c *checker) qbLabel(id *ast.Ident) {
	if id != nil {
		c.labelRef(id, c.proc)
	}
}

// qbInt checks e and converts it to Integer (B.4: ON index, ERROR number,
// MID$ start and length). A number of another type converts implicitly;
// anything else is WB2101. A nil e is nothing.
func (c *checker) qbInt(e ast.Expr) {
	if e == nil {
		return
	}
	if t := c.expr(e); t != nil {
		c.coerce(e, t, types.TInteger, ctxConvert)
	}
}

// onError records ON ERROR (B.4):
//   - the procedure gets Proc.OnError;
//   - the program needs the exception runtime (Program.Catchable);
//   - GOTO label appends the label to Proc.ErrLabels once (handler index =
//     position + 1).
//
// GOTO 0 and RESUME NEXT have no label.
func (c *checker) onError(s *ast.OnErrorStmt) {
	c.proc.OnError = true
	c.noteCatchable()
	if s.Label == nil {
		return
	}
	c.labelRef(s.Label, c.proc)
	l := c.info.Labels[s.Label]
	if l == nil {
		return
	}
	for _, have := range c.proc.ErrLabels {
		if have == l {
			return
		}
	}
	c.proc.ErrLabels = append(c.proc.ErrLabels, l)
}

// resume checks RESUME, RESUME NEXT and RESUME label. The procedure needs an
// ON ERROR statement somewhere in its body, else WB2405 at the word RESUME.
func (c *checker) resume(s *ast.ResumeStmt) {
	c.proc.OnError = true
	c.qbLabel(s.Label)
	if c.hasOnError() {
		return
	}
	word := "Resume"
	if s.Next {
		word = "Resume Next"
	}
	c.report("WB2405", keywordSpan(s.S, len("Resume")), "stmt", word)
}

// hasOnError reports an ON ERROR statement in the procedure being checked. At
// module level it looks in the current module's top-level code.
func (c *checker) hasOnError() bool {
	body := c.proc.Body
	if c.proc == c.prog.Main && c.cur != nil {
		body = c.cur.body
	}
	found := false
	for _, s := range body {
		ast.Inspect(s, func(n ast.Node) bool {
			if _, ok := n.(*ast.OnErrorStmt); ok {
				found = true
			}
			return !found
		})
	}
	return found
}

// swap checks SWAP a, b (P4b-22). Both operands are targets, as in an
// assignment, and both are read. Their types must be identical, else WB2135.
// A fixed string reads as String, so it swaps with any String. Lowering pads
// the stores (CR-B7).
func (c *checker) swap(s *ast.SwapStmt) {
	if s.A == nil || s.B == nil {
		return
	}
	lt, lroot := c.target(s.A, "Swap")
	rt, rroot := c.target(s.B, "Swap")
	for _, root := range []*Symbol{lroot, rroot} {
		if root != nil {
			c.use(root)
		}
	}
	if lt != nil && rt != nil && !types.Identical(lt, rt) {
		c.report("WB2135", keywordSpan(s.S, len("Swap")), "left", lt.String(), "right", rt.String())
	}
}

// midAssign checks MID$(t, s[, n]) = v (P4b-22, section 6.4):
//   - t is a String variable, element or field, else WB2014;
//   - s and n convert to Integer;
//   - v must be a String (WB2104 otherwise).
//
// t is read and written.
func (c *checker) midAssign(s *ast.MidAssignStmt) {
	if s.Target == nil || s.Value == nil {
		return
	}
	t, root := c.target(s.Target, "Mid$")
	if root != nil {
		c.use(root)
	}
	if t != nil && t.Kind() != types.String {
		c.report("WB2014", s.Target.Span(), "what", "Mid$")
	}
	c.qbInt(s.Start)
	c.qbInt(s.Length)
	if vt := c.expr(s.Value); vt != nil {
		c.coerce(s.Value, vt, types.TString, ctxAssign)
	}
}

// printItem checks one WRITE value the way printStmt checks a Print item. A
// number, Boolean or string is accepted; any other type is WB2101 (to
// String).
func (c *checker) printItem(x ast.Expr) {
	if x == nil {
		return
	}
	if t := c.expr(x); t != nil && !concatable(t) {
		c.report("WB2101", x.Span(), "from", t.String(), "to", "String")
	}
}

// printUsing types the PRINT USING format as String (B.4). The items are
// checked by printStmt as for every Print. PRINT # (File) is J2's.
func (c *checker) printUsing(s *ast.PrintStmt) {
	if s.Using == nil {
		return
	}
	if t := c.expr(s.Using); t != nil {
		c.coerce(s.Using, t, types.TString, ctxConvert)
	}
}
```

- [ ] **Step 9: Add the QB lists, SpecialKind calls, `Erl` and prelude calls to `qb_calls.go`**

Edit: `internal/wasbas/sema/qb_calls.go`
Old:
```go
import (
	"math"
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/types"
)

// QB literals, operators, conversions and calls (P4b-8, P4b-10, B.4).
```
New:
```go
import (
	"math"
	"strconv"
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/builtins"
	"aurago/internal/wasbas/types"
)

// QB literals, operators, conversions and calls (P4b-8, P4b-10, B.4), the QB
// overload lists, BindPrelude calls and Erl (B3).
```

Edit: `internal/wasbas/sema/qb_calls.go`
Old:
```go
	if len(e.Args) == 0 {
		c.info.ArrayArgs[e] = sym
		return at, true
	}
	return c.index(e, at), true
}
```
New:
```go
	if len(e.Args) == 0 {
		c.info.ArrayArgs[e] = sym
		return at, true
	}
	return c.index(e, at), true
}

// qbOverloads is b as builtinCall resolves it at name (B.2). In a QB file,
// when b has a QB list, it is a copy of b whose Overloads is that list;
// otherwise it is b itself. The copy shares the slice, so the resolved
// Overload points into Builtin.QB, while Call.Builtin stays the registry
// entry.
func (c *checker) qbOverloads(name *ast.Ident, b *builtins.Builtin) *builtins.Builtin {
	if b.QB == nil || !c.qbAt(name.S) {
		return b
	}
	view := *b
	view.Overloads = b.QB
	return &view
}

// qbResolve is resolveOverload with QB's implicit narrowing (B.4). In a QB
// file, a call that no overload accepts by widening takes the overload that
// accepts every argument once numbers and Booleans may meet numeric
// parameters, or the most specific of several. builtinCall then converts the
// arguments through qbCoerce. Modern files keep resolveOverload's answer.
func (c *checker) qbResolve(name *ast.Ident, b *builtins.Builtin, args []ast.Expr, ts []types.Type) (*builtins.Overload, overloadStatus) {
	o, status := resolveOverload(b, args, ts)
	if status != overloadNone || !c.qbAt(name.S) {
		return o, status
	}
	var fits []*builtins.Overload
	for i := range b.Overloads {
		cand := &b.Overloads[i]
		if arityFits(cand.Params, args) && qbArgsFit(cand, args, ts) {
			fits = append(fits, cand)
		}
	}
	if best := mostSpecific(fits, args); best != nil {
		return best, overloadOK
	}
	return nil, overloadNone
}

// qbArgsFit reports whether every given argument converts implicitly to its
// parameter of o in a QB file. It fits when it widens, or when a number or
// Boolean meets a numeric parameter.
func qbArgsFit(o *builtins.Overload, args []ast.Expr, ts []types.Type) bool {
	for i, x := range args {
		if x == nil {
			continue
		}
		p := o.Params[i]
		if p.AnyArray {
			if _, isArray := ts[i].(*types.ArrayType); !isArray {
				return false
			}
			continue
		}
		if types.Widens(ts[i], p.Type) {
			continue
		}
		if !(types.IsNumeric(ts[i]) || ts[i].Kind() == types.Boolean) || !types.IsNumeric(p.Type) {
			return false
		}
	}
	return true
}

// qbSpecial reports a SpecialKind builtin that a QB file calls like a
// function (CR-B1): one with a QB list (INPUT$) or a QB-only one (ERL).
func (c *checker) qbSpecial(name *ast.Ident, b *builtins.Builtin) bool {
	return b.Kind == builtins.SpecialKind && (b.QB != nil || b.QBOnly) && c.qbAt(name.S)
}

// qbSpecialCall binds a call of a qbSpecial builtin:
//   - ERL takes no arguments; its read sets Program.Erl and has Result Integer
//     (CR-B16);
//   - any other entry goes through builtinCall with its QB list.
func (c *checker) qbSpecialCall(name *ast.Ident, b *builtins.Builtin, args []ast.Expr) *Call {
	if !b.QBOnly {
		return c.builtinCall(name, b, args)
	}
	if len(args) > 0 {
		c.report("WB2010", name.S, "name", name.Name, "expected", "0", "got", strconv.Itoa(countArgs(args)))
		c.exprs(args)
		return nil
	}
	c.prog.Erl = true
	return &Call{Kind: CallBuiltin, Builtin: b, Overload: &b.Overloads[0], Result: types.TInteger}
}

// preludeProc finds procedure name of prelude module module, Public or not
// (B.5). It is nil when the module is not part of the program.
func (c *checker) preludeProc(module, name string) *Proc {
	for _, m := range c.preludeMods {
		if m.Name != module {
			continue
		}
		if sym := m.global.syms[fold(name)]; sym != nil && sym.Kind == SymProc {
			return sym.Proc
		}
	}
	return nil
}

// preludeCall rewrites a builtin call whose overload is BindPrelude (B.4,
// CR-B6) into a call of the prelude procedure Target "<module>.<proc>":
//   - Kind CallUser with Proc set;
//   - Args, Defaults and ByRefOut (all false) have one entry per procedure
//     parameter;
//   - the given arguments beyond those move to Extra in order (LOCATE 3-5).
//
// A missing procedure is WB9001; the qb prelude module arrives with C4.
// Other calls pass through unchanged.
func (c *checker) preludeCall(name *ast.Ident, res *Call) *Call {
	if res == nil || res.Overload == nil || res.Overload.Bind != builtins.BindPrelude {
		return res
	}
	module, proc, _ := strings.Cut(res.Overload.Target, ".")
	p := c.preludeProc(module, proc)
	if p == nil || p.Sig == nil || len(p.Sig.Params) > len(res.Args) {
		c.internal(name.S, "prelude procedure "+res.Overload.Target+" is missing or does not fit its overload")
		return nil
	}
	n := len(p.Sig.Params)
	out := &Call{Kind: CallUser, Proc: p, Builtin: res.Builtin, Overload: res.Overload, Result: res.Result}
	out.Args = res.Args[:n:n]
	out.Defaults = res.Defaults[:n:n]
	out.ByRefOut = make([]bool, n)
	for _, x := range res.Args[n:] {
		if x != nil {
			out.Extra = append(out.Extra, x)
		}
	}
	return out
}
```

- [ ] **Step 10: Hooks in `calls.go`, `symbols.go`, `decls.go`, `stmts.go` and `prelude.go`**

Edit: `internal/wasbas/sema/calls.go`
Old:
```go
	case sym.Kind == SymBuiltin && (sym.Builtin.Kind == builtins.FuncKind || sym.Builtin.Kind == builtins.SubKind):
		res = c.builtinCall(name, sym.Builtin, args)
	default:
```
New:
```go
	case sym.Kind == SymBuiltin && (sym.Builtin.Kind == builtins.FuncKind || sym.Builtin.Kind == builtins.SubKind):
		res = c.builtinCall(name, sym.Builtin, args)
	case sym.Kind == SymBuiltin && c.qbSpecial(name, sym.Builtin):
		res = c.qbSpecialCall(name, sym.Builtin, args)
	default:
```

Edit: `internal/wasbas/sema/calls.go`
Old:
```go
// builtinCall resolves a builtin overload and converts the arguments to it.
func (c *checker) builtinCall(name *ast.Ident, b *builtins.Builtin, args []ast.Expr) *Call {
```
New:
```go
// builtinCall resolves a builtin overload and converts the arguments to it. In
// a QB file it resolves against the QB list with implicit narrowing
// (qb_calls.go), and a BindPrelude overload becomes a prelude call.
func (c *checker) builtinCall(name *ast.Ident, b *builtins.Builtin, args []ast.Expr) *Call {
```

Edit: `internal/wasbas/sema/calls.go`
Old:
```go
	c.enumArgs(b, args, argTypes)
	o, status := resolveOverload(b, args, argTypes)
	switch status {
	case overloadArity:
		c.report("WB2010", name.S, "name", name.Name, "expected", builtinArity(b), "got", strconv.Itoa(countArgs(args)))
```
New:
```go
	c.enumArgs(b, args, argTypes)
	list := c.qbOverloads(name, b)
	o, status := c.qbResolve(name, list, args, argTypes)
	switch status {
	case overloadArity:
		c.report("WB2010", name.S, "name", name.Name, "expected", builtinArity(list), "got", strconv.Itoa(countArgs(args)))
```

Edit: `internal/wasbas/sema/calls.go`
Old:
```go
		if !prm.AnyArray {
			c.coerce(x, argTypes[i], prm.Type, ctxConvert)
		}
	}
	return res
}
```
New:
```go
		if !prm.AnyArray {
			c.coerce(x, argTypes[i], prm.Type, ctxConvert)
		}
	}
	return c.preludeCall(name, res)
}
```

Edit: `internal/wasbas/sema/symbols.go`
Old:
```go
	return id.Suffix == '$' && builtins.Lookup(id.Name+"$") != nil
```
New:
```go
	return id.Suffix == '$' && builtins.LookupIn(id.Name+"$", false) != nil
```

Edit: `internal/wasbas/sema/symbols.go`
Old:
```go
	if b := builtins.Lookup(name); b != nil && b.Kind != builtins.SpecialKind {
```
New:
```go
	if b := builtins.LookupIn(name, false); b != nil && b.Kind != builtins.SpecialKind {
```

Edit: `internal/wasbas/sema/decls.go`
Old:
```go
				d := DataItem{Span: it.S, String: it.String, Text: it.Text}
				if !it.String {
					d.Num = dataNumber(it.Text)
				}
```
New:
```go
				d := DataItem{Span: it.S, String: it.String, Text: it.Text, Raw: it.Raw}
				if !it.String && !it.Raw {
					d.Num = dataNumber(it.Text)
				}
```

Edit: `internal/wasbas/sema/stmts.go`
Old:
```go
func (c *checker) printStmt(s *ast.PrintStmt) {
	for _, it := range s.Items {
```
New:
```go
func (c *checker) printStmt(s *ast.PrintStmt) {
	c.printUsing(s)
	for _, it := range s.Items {
```

Edit: `internal/wasbas/sema/prelude.go`
Old:
```go
// scanIdents collects the case-folded identifiers of files and reports whether
// they use Try or Throw. In user files (user set) a name that starts with "__"
// is WB2001.
```
New:
```go
// scanIdents collects the case-folded identifiers of files and reports whether
// they use Try or Throw, or QB's On Error or Resume (P4b-16). In user files
// (user set) a name that starts with "__" is WB2001.
```

Edit: `internal/wasbas/sema/prelude.go`
Old:
```go
			case *ast.TryStmt, *ast.ThrowStmt:
				exc = true
```
New:
```go
			case *ast.TryStmt, *ast.ThrowStmt, *ast.OnErrorStmt, *ast.ResumeStmt:
				exc = true
```

A program with a QB user file includes the `qb` prelude module (P4b-20, §6.4). `prelude.Modules()` has no `qb` entry until C4 adds `prelude/qb.bas`, so until then this is a no-op. C4 edits no sema file.

Edit: `internal/wasbas/sema/prelude.go`
Old:
```go
// preludeModules scans the user files and returns the prelude modules they
// need, parsed, in prelude.Modules order. A needed prelude module that
// mentions another one pulls it in too. Names that start with "__" are
// reserved for the prelude: WB2001 in user code.
func (c *checker) preludeModules(files []*ast.File) []*Module {
	idents, exc := c.scanIdents(files, true)
```
New:
```go
// preludeModules scans the user files and returns the prelude modules they
// need, parsed, in prelude.Modules order. A needed prelude module that
// mentions another one pulls it in too, and a QB user file needs the qb
// module (P4b-20). Names that start with "__" are reserved for the prelude:
// WB2001 in user code.
func (c *checker) preludeModules(files []*ast.File) []*Module {
	idents, exc := c.scanIdents(files, true)
	qb := hasQBFile(files)
```

Edit: `internal/wasbas/sema/prelude.go`
Old:
```go
			if parsed[i] != nil || !mentions(pm, idents, exc) {
				continue
			}
```
New:
```go
			need := mentions(pm, idents, exc) || (qb && pm.Name == "qb")
			if parsed[i] != nil || !need {
				continue
			}
```

Edit: `internal/wasbas/sema/prelude.go`
Old:
```go
	for _, n := range pm.Names {
		if idents[fold(n)] {
			return true
		}
	}
	return false
}
```
New:
```go
	for _, n := range pm.Names {
		if idents[fold(n)] {
			return true
		}
	}
	return false
}

// hasQBFile reports a user file in the QB dialect; the program then needs the
// qb prelude module (P4b-20).
func hasQBFile(files []*ast.File) bool {
	for _, f := range files {
		if f != nil && f.Dialect == source.DialectQB {
			return true
		}
	}
	return false
}
```

The formatter recases builtin names in modern files. A QB-only entry has no modern spelling (open point 2).

Edit: `internal/wasbas/format/layout.go`
Old:
```go
	b := builtins.Lookup(src)
	if b == nil {
		return ""
	}
```
New:
```go
	b := builtins.LookupIn(src, false) // QB-only names (Erl) have no modern spelling
	if b == nil {
		return ""
	}
```

Edit: `internal/wasbas/project/manifest.go`
Old:
```go
// Manifest is the content of wasbas.json. Dialect is "" or "default"; "qb"
// gives WB4001 "QB dialect" in sema.
```
New:
```go
// Manifest is the content of wasbas.json. Dialect is the default dialect of
// the project's .bas files: "qb" makes them QB, and "", "default" and
// "modern" make them modern. A '$DIALECT line on line 1 of a file overrides
// it (P4b-3, CR-B3).
```

- [ ] **Step 11: Run the sema tests, the format package and the WasBas build, and see them pass**

```bash
go test ./internal/wasbas/sema/ -count=1
```
Expected: `ok  aurago/internal/wasbas/sema`.
- `TestCoverage` passes with `pending` = {WB4004}.
- Modern programs are unchanged:
  - `LookupIn(…, false)` differs from `Lookup` only for `Erl`, a SpecialKind entry that `lookup` already skipped;
  - every other hook is QB-guarded.

```bash
go test ./internal/wasbas/sema/ -run '(?i)(TestExpect)/(qb_)' -count=1 -v
```
Expected: `--- PASS: TestExpect/qb_names`, `--- PASS: TestExpect/qb_parse` and `--- PASS: TestExpect/qb_stmts`.

```bash
go test ./internal/wasbas/format/ -count=1
```
Expected: `ok  aurago/internal/wasbas/format`. `TestFormatCorpus` gives `qb_stmts.bas` back unchanged (A4). The spelling tests still pass, because `LookupIn(src, false)` differs from `Lookup` only for `Erl`.

```bash
go build ./internal/wasbas/... && go vet ./internal/wasbas/sema/ ./internal/wasbas/builtins/ ./internal/wasbas/format/ ./internal/wasbas/project/
```
Expected: no output.

- [ ] **Step 12: Rebuild the handbook HTML (rule P4b-23)**

`builtins.All` gained `Erl`, so the reference document (a hashed input) changed.

```bash
node scripts/wasbas-manual/build.mjs --html-only
```
Expected: exit code 0. The HTML outputs are written.

```bash
git status --porcelain --untracked-files=all -- ui/wasbas-manual
```
Expected: modified files under `ui/wasbas-manual/`, at least `build.json`.

- [ ] **Step 13: Run the handbook checks and the ui guards**

```bash
go test ./internal/wasbas/manual -run '(?i)(TestFresh|TestCoverage|TestExamples)' -count=1
```
Expected: `ok  aurago/internal/wasbas/manual`. Coverage is partial, so `TestCoverage` logs `erl` among the missing names.

```bash
go test ./ui -run '(?i)(wasbas|ShippedWebAssetsLoadNothingExternal)' -count=1
```
Expected: `ok  aurago/ui`.

- [ ] **Step 14: gofmt check**

```bash
gofmt -l internal/wasbas/builtins internal/wasbas/reference internal/wasbas/sema internal/wasbas/format internal/wasbas/project
```
Expected: no output. If a file is listed, run `gofmt -w` on it and rerun Steps 5 and 11.

- [ ] **Step 15: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): QB statements, On Error sema, QB overload lists, BindPrelude calls and Erl" -- internal/wasbas/builtins/qb.go internal/wasbas/builtins/builtins.go internal/wasbas/builtins/builtins_test.go internal/wasbas/reference/reference_test.go internal/wasbas/sema/qb_stmts.go internal/wasbas/sema/qb_calls.go internal/wasbas/sema/calls.go internal/wasbas/sema/symbols.go internal/wasbas/sema/decls.go internal/wasbas/sema/stmts.go internal/wasbas/sema/prelude.go internal/wasbas/sema/coverage_test.go internal/wasbas/testdata/sema/qb_stmts.bas internal/wasbas/format/layout.go internal/wasbas/project/manifest.go $(git status --porcelain --untracked-files=all -- ui/wasbas-manual | cut -c4-)
```
Expected:
- `detect-changes` lists the edited builtins and sema symbols. Report `partial`, `truncated` or UNKNOWN results.
- One commit with the listed files and the regenerated `ui/wasbas-manual/` files.

## Self-review

### Part 0 coverage for Part B

| Part 0 item | Where Part B delivers it |
|---|---|
| §6.1 types | **B1:** `types/small.go`, `fixed.go`, `types.go`, `const.go` (kinds, Widens, Promote, IntRange, NarrowKind, Primitive, constants, `Field.Base`). **B2:** fixed strings read as String (`record`). |
| §6.2 builtins | **B1:** `QB`, `QBOnly`, `BindPrelude`, `LookupIn`, `CByte`…`CUShort`. **B3:** `Erl` and every QB list of §4.7 (`attachQBLists`). The QB-only `String`/`Input` become QB lists (CR-B1). The P4c entries are not P4b. |
| §6.2 reference | **B1:** the four basic types and the `dialect` field. **B3:** the `Erl` pin. |
| §6.3 records | **B2** adds every field. It fills Module.Dialect/Explicit/OptionBase, Program.QBFiles, Symbol.Base/Implicit/SharedDecl, Proc.QB/StaticAll, `Info.ArrayArgs`. **B3** fills Proc.GoSubs/OnError/ErrLabels, Program.Erl, `Call.Extra`, `DataItem.Raw`, BindPrelude calls (`CallUser`, CR-B6) and the Erl call. `StmtLines` is Part D's. |
| §6.4 lookup and types | **B2:** CR-B5 order, DEF tables, implicit variables and arrays, narrowing (`qbCoerce`), Explicit, Checked (P4b-9 in `qbModules`), ByRef default. **B3:** narrowing for builtin arguments (`qbResolve`). |
| §6.4 statement checks | **B2:** WB2018, WB2133, WB2134, WB2017, WB4106. **B3:** WB2135, WB2405, WB2014 for the MID$ target. **B3** also includes the `qb` prelude module for a QB user file (a no-op until C4 adds `qb.bas`). |
| §6.5 | Part D. |
| §6.6 tie-break | **B1:** `calls.go` and `args.go` with `types.NarrowerOrEqual`. |
| §10.1 | **B0:** 15 codes, catalog count 143, en/de/14 copies, pending set. **B2:** shrinks the set to WB2135/WB2405/WB4004. **B3:** shrinks it to WB4004. **A5:** deletes it (CR-B2). |
| §12 B0–B3 | **B0:** catalog, i18n, `Load` prefixes, `qbc_` lint. **B1:** `small_test.go` (≤ 10 rows), builtins pins, `small_types.bas`. **B2:** `qb_names.bas`, `TestCheckProjectQBModule`. **B3:** `qb_stmts.bas`, plus one builtins and one reference pin. |
| P4b-6 / 7 / 8 / 9 | B2 / B1 / B2 (literals, `/`, `^`, comparisons) and B3 (Single math, CINT→Short, CLNG→Integer) / B2 |
| P4b-11 / 12 | B1 + B2 / B2 (with B1's `Field.Base`) |
| P4b-13 / 14 / 15 / 16 | existing label maps + B3 / B3 / B3 (`Raw`) / B3, sema side |
| P4b-18 / 19 / 20 | B3 bindings, C4 prelude / B3 bindings, C4 rtlib / B1 + B3 |
| P4b-21 / 22 | B2 (qbwords names in expressions) / B2 (DECLARE, DEF FN, STATIC, COMMON) and B3 (SWAP, MID$) |
| P4b-23 | B0, B1 and B3 run `--html-only`. B2 changes no hashed input. |

### Placeholder scan

- No TBD, TODO or "similar to" text. Every new file is complete, and every Edit has an exact Old block.
- Three anchors come from earlier B tasks. Each is copied verbatim from that task's New text:
  - B3 Step 4 anchors on B1's `qb.go` return list and doc comment.
  - B3 Step 6 anchors on B2's `pending` block.
  - B3 Step 9 anchors on B2's `qb_calls.go` import block and last function.
- B2 Step 13 stays conditional, as the coordinator asked. The dry run turns it into a concrete edit.

### Type consistency

- **B.5 signatures:**
  - `qbAt(source.Span) bool` (B2);
  - `preludeProc(module, name string) *Proc`;
  - `preludeCall(name *ast.Ident, res *Call) *Call` (B3, `qb_calls.go`).
- **Record fields.** B3 writes only fields that B2 declared: `Proc.GoSubs`, `Proc.OnError`, `Proc.ErrLabels []*ast.LabelStmt`, `Program.Erl`, `Call.Extra []ast.Expr`, `DataItem.Raw`.
- **AST fields.** B3 reads only A-1 contract fields:
  - `GoSubStmt.Label`, `GoSubReturnStmt.Label`;
  - `OnGoToStmt.Index/GoSub/Labels`, `OnErrorStmt.Label`, `ResumeStmt.Next/Label`, `ErrorStmt.Number`;
  - `SwapStmt.A/B`, `MidAssignStmt.Target/Start/Length/Value`, `WriteStmt.Items`;
  - `PrintStmt.Using`, `ast.DataItem.Raw`.
- **Builtins names:**
  - `BindPrelude` targets are `qb.__QbString`, `qb.__QbStringS`, `qb.__QbInputChars`, `qb.__QbCls`, `qb.__QbColor`, `qb.__QbLocate`, `qb.__QbSleep`. These are the §4.7 names that C4 must declare in `@prelude/qb.bas`.
  - The rtlib names are `rt_qbrnd`, `rt_qbrnd_arg`, `rt_qbrnd_timer`, `rt_qbrnd_seed`, `rt_qb_chr` (Stmt) and `rt_qb_asc` (Stmt), as in §4.7 and §7.5.
- **Erl:**
  - `special("Erl", "control", …)` with Phase 4 and `QBOnly`;
  - a read is `Call{CallBuiltin, Builtin: Erl, Overload: &Erl.Overloads[0], Result: TInteger}` (CR-B16).

### Cross-check against A4 (the coordinator's FYI)

- **The `OPTION BASE` lines in `qb_parse.bas`** (WB1033 at 15:13 and 17:13, a valid `OPTION BASE 0` on line 16):
  - Sema takes the first `OptionStmt` whose name EqualFolds `"base"`. That is line 16 (`On` false), or line 15 if the parser keeps that node, which also gives 0. So `OptionBase` is 0.
  - `applyOptions` ignores the name `Base`.
  - `moduleBody` drops QB `OptionStmt`s.
  - The B2 and B3 runs keep `TestExpect/qb_parse` green. B3 Step 11 runs it explicitly.
- **`OptionStmt.On` = value 1** matches B2's `if s.On { m.OptionBase = 1 }`.
- **`ProcDecl.Static`** feeds B2's `qbProc` (`StaticAll`). **`ProcDecl.DefFn`**, with its single `ReturnStmt` body and nil `Result`, matches:
  - B2's `qbResultType` (suffix or DEF table);
  - the `DefFn` cases in `qbLookup` (sees module variables) and `qbImplicit` (globals);
  - the modern `returnStmt`, which converts the value to the result.
- **WB1019 inside procedures** ("DEFINT", "DEF FN", "DECLARE", "COMMON", "OPTION BASE") needs no sema code. Whatever node the parser keeps is checked without a follow-on error:
  - `DefTypeStmt` and `DeclareStmt` are no-ops in `qbDeclStmt`;
  - an `OptionStmt` or a nested `ProcDecl` is a no-op in `declStmt` (`decls.go:28`);
  - `DimStmt{Shared}` from COMMON goes through `qbDimStmt`, where `SharedDecl` is set only at module level;
  - a `BadStmt` is skipped as before.

  `qbModules` and `checkDeclares` read only top-level statements.

### Corrections and notes for the coordinator

1. **B1 Step 17 `-run` pattern.** Fixed: the step runs `-run '(?i)(TestExpect)/(small_types)'`. The old form kept the slash inside the parentheses and ran no test.
2. **Header list.** Fixed: the header's Modified list names `internal/wasbas/types/types_test.go` (B1's `Primitive("Byte")` pin).
3. **B.1 additions and wording:**
   - B1 adds `types.NarrowerOrEqual` (the §6.6 rank) to B.1.
   - B.1's sentence "Nothing widens to a small kind except the small kinds listed above" means that no other kind widens to a small kind. The `Nothing` type is unchanged.
4. **B2 deviations from chunk 1's header and B.4:**
   - `declare` gets no hook. QB variables go through `qbDeclareVar`, and `declSuffix` is silent in QB files.
   - New B.4 line: a DIM array whose bounds are not all constant is `Dynamic` (QB `$DYNAMIC`).
   - QB argument narrowing for builtins landed in B3 (`qbResolve`), not B2.
   - `applyOptions` is unchanged. The P4b-9 checked rule lives in `qbModules`; §6.4 says "in applyOptions", and the behaviour is the same.
5. **B3 decisions that Parts C and D read:**
   - WB2135 and WB2405 point at the statement word. `{stmt}` is `Resume` or `Resume Next`.
   - A MID$ target that is a lvalue but not a String is WB2014, as §6.4 says.
   - `ERL()` written with parentheses is recorded under its `CallExpr`. Bare `ERL` is recorded under the `Ident`.
   - `hasOnError` at module level looks only at the current module's top-level code.
   - `PrintStmt.File` and `WriteStmt.File` stay unchecked; they are J2's.
   - `QBCallStmt` still has no checker, so it is WB9001 until F2.
6. **Until C4 lands, QB calls of CLS, COLOR, LOCATE, SLEEP, STRING$ and INPUT$ are WB9001** (B.4). C2 and C3 run in parallel with C4 in batch 4. Their `qb_*` programs must avoid these words, or be checked after C4.
7. **C4 should pin the BindPrelude targets.** `preludeCall` only checks that the procedure exists and has no more parameters than the overload. C4's `prelude_test.go` should check two things for each target:
   - its parameter types equal the overload's first parameters;
   - its result equals `Overload.Result`.
8. **`project/manifest.go:9-10`** documented `"qb"` as WB4001. Fixed in B3 Step 10: the comment now names `"qb"`, `"modern"` and `"default"`.

### Open points (decided)

1. **`qb` prelude inclusion: option B.** B3 Step 10 adds it to `sema/prelude.go` (`hasQBFile` in `preludeModules`). It is a no-op until C4 adds `prelude/qb.bas`. C4 edits no sema file, and B.5 no longer gives C4 a line. C4's QB console programs (CLS, COLOR, LOCATE, SLEEP, INPUT$, STRING$) show that the inclusion works.
2. **Formatter: fixed in B3.** `format/layout.go` `spelling` reads `builtins.LookupIn(src, false)`, so a modern `erl` keeps its spelling. B3 Step 11 runs the whole format package.
3. **`flow.go` `jumps` does not list `GoSubReturnStmt` or `ResumeStmt`.** No change: the effect is warnings only. C3 or D2 may add them.
