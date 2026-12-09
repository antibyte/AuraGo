# WasBas P4a — Part 0: Overview and Frozen Contract

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Part 0 has no tasks of its own. It is the binding contract for Parts A–F. Do not rename, retype or reinterpret anything defined here. A part may add names that stay internal to it, as long as they do not clash. Where this file says "Part B's plan defines", that plan is the contract for the Go shape and the later parts follow it.

**Goal:** WasBas gets its modern language:
- classes with single inheritance, interfaces, properties, constructors and `Shared` members;
- methods, constructors and operators on TYPEs;
- enums, user overloads, named arguments, `ParamArray`, array literals, array results and `For Each`;
- lambdas with closures;
- generics by monomorphization, used by a WasBas-source prelude with `List`, `Map`, `Set`, `Queue`, `Stack`, `Vec2` and `Vec3`;
- `Try/Catch/Finally`, `Throw` and `Err`, with catchable runtime errors that also work across suspension.

The exit criteria are in section 2.

**Architecture:**
- **Front end.** New keywords, AST nodes and parser paths (Part A). Sema gets classes, members, overloads and the new statements (Part B), then lambdas, generics and the prelude loader (Part C).
- **No new wasm features.** Indirect calls (closures, virtual and interface calls) go through generated switch dispatchers that call their targets directly (P4a-3). The IR stays first-order, so the resume analysis (`resume/callgraph.go`) stays exact without change. Classes are GC struct subtypes of a root `$Object {cid}`. Type tests compare class id ranges.
- **Exceptions are software unwinding** (P4a-10). They need no wasm exception handling and no new control flow kinds in the IR. A global holds the exception in flight, and lowering turns raise points and post-call checks into ordinary branches. Programs without `Try` or `Throw` compile exactly as before.
- **Prelude.** WasBas source modules embedded in Go. A module is compiled only when a program mentions one of its names (P4a-8).

**Tech Stack:** as P3 (Go 1.27.4 standard library only; vanilla classic-script JS; Node ≥ 22; Git Bash). Wasm features stay the P3 set: GC structs and arrays, subtyping, `ref.cast`, `ref.eq`, multi-value, bulk memory. There is no `call_ref`, `ref.func`, table, element segment, tag, `try` or `try_table`.

**Spec:** `docs/superpowers/specs/2026-12-04-wasbas-design.md` (§3.5–§3.10, §4.5, §4.6, §5.1, §5.4, §19 P4). **Earlier contracts:** `…-wasbas-p1-0-overview.md`, `…-p2-0-overview.md`, `…-p3-0-overview.md`, `…-wasbas-modules-demos.md`. Everything frozen there still holds unless section 1 here changes it.

**Plan files** (all under `docs/superpowers/plans/`, git-ignored, committed by the coordinator through `commit-paths.sh`):
- `2026-12-08-wasbas-p4a-0-overview.md` (this file)
- `…-p4a-a-frontend.md`, `…-p4a-b-sema.md`, `…-p4a-c-lambdas-generics.md`, `…-p4a-d-backend.md`, `…-p4a-e-exceptions.md`, `…-p4a-f-corpus-docs.md`

**Research notes the part writers read** (facts with file:line at HEAD e0246cf34):
- `C:/disposable/wasbas/p4/recon-front.md` (lexer, AST, parser, types, sema, diagnostics catalog, sizes)
- `C:/disposable/wasbas/p4/recon-back.md` (IR, lower, resume, codegen, wasm, interp, runtime errors, probes, opt)
- `C:/disposable/wasbas/p4/recon-tests.md` (conformance format, goldens, builtins reference, IDE, i18n, examples, plan precedent, commands)

---

## 1. Decisions and spec amendments (P4a-1 … P4a-24)

This list wins over the spec for P4a.

- **P4a-1 Lean tests** (user decision, carried over from P3-1). Every task gets the focused tests that prove its behaviour, and nothing more:
  - no stress, fuzz or exhaustive table suites;
  - conformance programs are the main behaviour proof, because each one runs at L0, L1, L2 with chaos, and in three wasm builds in Go and Node;
  - section 12 lists the test of every task.
- **P4a-2 P4 is split.**
  - **P4a** (this plan) is the modern language.
  - **P4b** (later) is the QB dialect (§3.11), including the small integer types `Byte`, `SByte`, `Short`, `UShort`, `UInteger` and `ULong` (QB `INTEGER` needs `Short`), `On Error`/`Resume`/`Erl`, `RuntimeError.Line` and `.File`, `PLAY`, `DRAW`, `PAINT`, `SCREEN` modes, `PRINT USING`, storage-backed `OPEN`, the 30-program QB corpus, and growing the conformance suite to ≥ 400 programs.
  - P4a grows the corpus to ≥ 300 programs.
- **P4a-3 Indirect calls through generated dispatchers.** This amends §3.5 (vtable field, itables), §3.6 (closure = funcref + env) and §5.1.
  - A closure value is a struct `$Closure {fid i32, env (ref null $Env)}`. `fid` is the dense index of the target within its signature.
  - A closure call goes through `$call_<k>`, one generated function per function signature in use. It switches on `fid` and calls each candidate directly.
  - A virtual call goes through `$virt_…`, one per (static receiver class, method). It switches on the receiver's class id over the subtree and calls each override directly after a `ref.cast`.
  - An interface call goes through `$iface_…`, one per (interface, member). It switches on the class id over all classes.
  - Dispatchers are ordinary IR functions with direct `OpCall`s. The call graph therefore already contains every candidate. This is the conservative resolution by type that §5.1 asks for, and `pruneUnreachable`, `maySuspend`, the SCC fuel and the frame code need no change.
  - Lowering calls a method directly when its static receiver class's subtree has exactly one implementation (class hierarchy analysis), and for `MyBase` calls.
- **P4a-4 Class representation.**
  - The root is `$Object = struct {cid i32}`, non-final.
  - Each class `C` is a non-final struct subtype of its base, or of `$Object` when it has no `Inherits`. Its fields are `cid`, then the base's fields, then its own.
  - Class ids are assigned in DFS preorder over the inheritance forest: roots in declaration order (prelude modules first, then modules in init order), children in declaration order. `C.ID` is the class's id and `C.Last` is the highest id in its subtree. So `TypeOf x Is C` is `x IsNot Nothing AndAlso C.ID <= cid(x) <= C.Last`.
  - Interface tests use a generated `$isa_<I>` function (switch on cid).
  - Interface values and the static type of `Nothing` are `(ref null $Object)` in IR.
  - `Is`/`IsNot` compile to `ref.eq`. There is no `ToString`, no `Object` type for user code, no `Implements I.M` clause, no interface inheritance, no nested classes, no `WriteOnly`, and no events.
- **P4a-5 Interface implementation is implicit.** A class implements a member of interface `I` when it has, or inherits, a `Public` instance member with the same name and an identical signature (for a property: the same name, type and accessors). It is an error (WB2206) when an `Implements` interface member is missing.
- **P4a-6 `Nothing` is the default value of every type** (VB semantics): 0, `False`, `""`, a zero TYPE value, an empty dynamic array reference, or a null reference.
  - Assigning `Nothing` to a String gives `""`, so strings are still never null (spec §3.2).
  - `x Is Nothing` is allowed only for class, interface and function values (WB2131).
- **P4a-7 TYPE members.**
  - A TYPE may declare `Sub`/`Function` methods, `Sub New` constructors, operators, properties and constants. TYPEs still have no inheritance.
  - Inside a TYPE method, `Me` is the struct reference itself, so a method changes the value it was called on in place.
  - `T(args)` with `T` a TYPE name creates a zero value and calls the matching `Sub New`. There is no memberwise constructor, and no `New T(…)` for TYPEs. `Dim v As T` still gives the zero value without any call.
- **P4a-8 Prelude.** These are WasBas-source modules embedded in a new package `internal/wasbas/prelude` (section 7). This amends §4.6.
  - Prelude modules: `exceptions` (`Exception`, `RuntimeError`), `collections` (`List`, `Map`, `Set`, `Queue`, `Stack`) and `vec` (`Vec2`, `Vec3`).
  - There is **no `Color` TYPE**: colours stay Integer `&HRRGGBB` via `RGB` (P3-3), and the `Color` statement keeps its name.
  - A prelude module takes part in a compilation only when some user module mentions one of its public names as an identifier token (case-insensitive). `exceptions` is also included when a user module contains `Try` or `Throw`. Programs that mention none compile byte-for-byte as before.
  - Prelude `Public` names are visible unqualified in every user module. Lookup order: local scopes, module globals, explicit imports, prelude, builtins. A user declaration with the same name wins in user code.
  - Prelude module keys are `@prelude/<name>`, the IR prefix is `@<name>`, and the source path is `@prelude/<name>.bas`.
  - Names starting with `__` are reserved for the prelude. User code cannot declare or reference them (WB2001).
- **P4a-9 Generics by AST cloning.** `Class C(Of A, B)` and module-level `Function/Sub F(Of T)(…)` are templates. This amends §3.10.
  - Each distinct instantiation (template plus canonical type arguments) clones the template's AST with `ast.Clone` and checks the clone with the type parameters bound. An uninstantiated template is only parsed.
  - A diagnostic inside a clone is reported as WB2301 at the instantiation site, with the original message and a related location at the template line.
  - Instantiation depth is limited to 16 (WB5009).
  - Type arguments of a generic function are inferred from the arguments whose parameter type is exactly `T` or `T()`. All numeric candidates give the widest numeric type; anything else must agree (WB2220).
  - There are no constraints, no variance, no generic interfaces, no generic TYPEs and no generic methods inside classes.
  - The instance name is `<template IRName>(Of <arg>, …)`, with arguments spelled as in section 4.8.
- **P4a-10 Exceptions are software unwinding.** This amends §4.5 (no exnref and no `-eh=legacy`) and §5.4 (no nested try dispatch: a `Try` region is plain CFG). Details are in section 9. In brief:
  - A program is **catchable** when a user module contains `Try` or `Throw`. Otherwise nothing changes: checks still trap through `wb.rt_error`.
  - In a catchable program, raise points and post-call checks become branches to the innermost handler, or to the function's unwind exit. The exception in flight lives in the IR global `$wb_exc`. An uncaught exception reaches `$main`'s unwind exit and is reported.
- **P4a-11 Exception types.**
  - `Exception` has `Message`. `RuntimeError Inherits Exception` adds `Number`.
  - A runtime error inside a catchable program becomes `New RuntimeError(number)`, whose `Message` is `diag.RuntimeMessage(number)`.
  - `.File` and `.Line` move to P4b (§3.8 amended).
  - An uncaught `RuntimeError` is reported as before (its number and the raising statement). An uncaught other exception is runtime error **1000** "Unhandled exception" and carries the exception's message.
- **P4a-12 Uncatchable conditions are unchanged.** These stay fatal and skip `Finally`: stack overflow (28), out of memory (7), Stop, `End`, input exhausted, step/time/frame limits, wasm traps, and errors that a host import raises without `ErrCode` or `Stmt`.
- **P4a-13 `Err`.** `Err.Number` and `Err.Description` are read-only in the default dialect. They hold the number (`RuntimeError.Number`, or 1000 for other exceptions) and the message of the most recently entered `Catch`. Before any catch they are 0 and `""`. `Err.Clear`, `Erl` and `On Error` are P4b.
- **P4a-14 `When` and `Finally`.**
  - A `When` filter runs after the type match. An exception inside a filter propagates like any other (unlike VB).
  - `Finally` runs on the normal path, on the exception path, and on `Exit`/`Return`/`Continue` out of the `Try`.
  - `GoTo` into or out of a `Try`, `Catch` or `Finally` block is an error (WB2403).
  - Leaving a `Finally` block with `Return`, `Exit` or `Continue` is an error (WB2404).
- **P4a-15 Lambdas and closures.**
  - Lambda and function-type parameters are always `ByVal`. There is no `Optional` and no `ParamArray` on them.
  - A captured local or parameter lives in a cell (`$Cell_<k> {v}`) for its whole lifetime. A `Dim` executed in a loop body creates a new cell each time it runs.
  - The variable of `For` and `For Each` is one variable for the whole loop.
  - A lambda cannot use an enclosing `ByRef` parameter (WB2218).
  - A lambda inside an instance member captures `Me`.
  - Globals and statics are not captured; lambdas use them directly.
  - There is no `AddressOf`. A named procedure is passed with a lambda: `Function(a, b) Compare(a, b)`.
- **P4a-16 Function types** `Function(T1, …) As R` and `Sub(T1, …)`.
  - They are identical only when structurally identical (`types.Identical`); there is no variance.
  - They may be compared with `Is` and are `Nothing` by default.
  - Calling a `Nothing` function value raises error 91.
- **P4a-17 User overloads.**
  - Module procedures, methods, constructors and operators may be overloaded by parameter types.
  - Resolution is the builtin rule (exact, then most specific by widening, else WB2124 when ambiguous or WB2011 when none fits).
  - The same parameter types twice is WB2125. The return type does not take part.
- **P4a-18 Named arguments** (`name:=value`) apply to user procedures, methods and constructors. Positional arguments come first (WB1032). Builtins take no named arguments (WB2126).
- **P4a-19 `ParamArray`.** The last parameter may be `ParamArray xs() As T` (1-D, WB2128). Extra arguments are packed into a new 0-based array. A single argument of type `T()` is passed through as is.
- **P4a-20 Array literals, results and type syntax.**
  - `{a, b, …}` is a 0-based 1-D array. Its element type is the target's element type when there is a target, else the dominant type (all numeric: the widest; all String: String; all the same class: that class), else WB2130. `{}` needs a target.
  - Array types may also be written `T()` / `T(,)` after `As`.
  - Functions may return arrays (`Function F() As Integer()`). Arrays stay references (§3.4).
- **P4a-21 `For Each`.**
  - `For Each x [As T] In e … Next [x]`. With `As T`, or when `x` is not declared, `x` is declared as a new local with the element type.
  - Arrays of any rank are walked in row-major storage order.
  - Any class or TYPE with an Integer `Count` and a `Default` property `Item(Integer)` is walked by index: `Count` is read once at the start, and `Item(i)` is called for i = 0 … Count−1.
  - Strings, `Map` and `Set` cannot be walked directly; use `Keys()`, `Values()` or `ToList()`.
- **P4a-22 Keywords.** New reserved words are listed in section 4.1. Words used only in one position stay contextual identifiers: `Of`, `Each`, `Get`, `Set`, `When`, `Default`, `Overridable`, `Overrides`, `MustOverride`, `MustInherit`, `NotInheritable`, `ReadOnly`, `ParamArray`, `Public`, `Private`, `Protected`. Neither the conformance corpus nor the demos use any new reserved word as an identifier (checked at e0246cf34).
- **P4a-23 Member access defaults.**
  - Class fields declared with `Dim` or without a modifier are `Private`.
  - Methods, properties, constructors and operators default to `Public`.
  - TYPE members are always `Public`; `Private` on a TYPE member is WB2214.
  - `Protected` is visible in the class and its subclasses.
  - A module-level `Class`, `Interface` or `Enum` is `Private` to its module unless it is `Public` (§3.9).
- **P4a-24 Runtime error numbers.**
  - Index errors in collections give 9. `Map.Item` on a missing key also gives 9.
  - Popping or peeking an empty `Queue`/`Stack` gives 5.
  - A failed `DirectCast`/`CType` on classes gives 13.
  - A member access or method call on `Nothing` gives 91.
  - An uncaught non-runtime exception gives 1000 (P4a-11).

## 2. P4a scope and exit criteria

**In scope:** sections 4–11, i.e. spec §3.5–§3.10 and §19 P4 "modern language" with the amendments above.

**Exit criteria** (all must hold):
1. **Star Garden demo.** A new gallery demo `stargarden` (order 19) runs headless for a fixed number of frames and matches its goldens in Go (L1, and L2 IDE-Run with chaos), in all three builds and in Node. It is an original game in the spirit of spec §3.12, using classes with properties, `List(Of …)`, `For Each`, a lambda passed to `RemoveAll`, `Vec2` operators and a `Try`. It draws shapes only and loads no assets.
2. **Conformance ≥ 300 programs**, with per-group minimums `cls_` ≥ 30, `fn_` ≥ 20, `gen_` ≥ 25, `exc_` ≥ 22. Every program passes at L0, L1 and L2 (chaos seeds 1–3), in three builds, and in Node.
3. **Resume inside `Try` under chaos.** `resume/chaos_test.go` runs `testdata/l2/chaos_try.bas`. That program suspends inside `Try`, `Catch` and `Finally`, across a rethrow through resumable frames, and inside a lambda called from a `Try`. Its output equals L0 for seeds 1–3, and it suspends at least once.
4. **Dedicated exception tests** (Part E, section 12): runtime errors caught by type and number, `When`, `Finally` on every exit path, uncaught error 1000 with its message in Go and Node, and a catchable failure of a `Stmt` host import (`LoadImage` in Node gives a catchable error 53).
5. **No regressions.** The 203 existing programs and 18 demos keep byte-identical `.out`, `expect.out`, `expect.screen` and `expect.log` with no `-update`. The demos' L1 step counts stay within their `max_steps`.
6. **Guards are green:**
   - diagnostics catalog at 127 entries;
   - `ui/desktop_wasbas_i18n_test.go`;
   - reference topics and `TestTopicExamplesRun`;
   - `TestWasBasManualExamplesAreValidCalls` and `TestToolSchemaManualSync`;
   - the JS line budget (< 1100) and the Go line rule (≤ 800 lines per non-test file in touched packages).
7. **Test commands are green:** `go test ./internal/wasbas/... -count=1`, `go test ./internal/server -run '(?i)wasbas' -count=1`, `go test ./internal/agent -run '(?i)(wasbas|ToolSchemaManualSync)' -count=1`, `go test ./ui -run '(?i)(wasbas|ShippedWebAssetsLoadNothingExternal)' -count=1`, `npm run test:wasbas`, plus `go vet` and `gofmt -l` on the touched packages.
8. **Docs:**
   - `documentation/wasbas.md` gets a `### Language (P4a)` section;
   - the agent manual's Language list covers the new syntax;
   - seven new reference topics (section 11.3).

**Out of scope:** everything in P4a-2's P4b list; optimizer work beyond class hierarchy analysis (P5); a debugger view of objects (P8); IDE outline or class browser.

## 3. Parts, file ownership and dependencies

One owner per file. A later batch may edit a file owned by an earlier part when this table says so, using distinct anchors. "Modify" marks an existing file.

| Part | Writes |
|---|---|
| **A Front end** | Modify `internal/wasbas/lexer/token.go`, `lexer.go`, `spelling.go`, `spelling_test.go`, `lexer_test.go`; modify `internal/wasbas/ast/ast.go`, `expr.go`, `stmt.go`, `walk.go` (and `print.go` only if reflection misses a new node); create `internal/wasbas/ast/clone.go`, `clone_test.go`; modify `internal/wasbas/parser/*.go` and create new parser files (for example `class.go`, `lambda.go`, `try.go`); modify `parser/control_test.go` (the For Each pin) and `parser/parser_test.go`; create `internal/wasbas/parser/testdata/parse/p4a_*.bas` + `.ast`; modify `internal/wasbas/format/*.go` and its tests; create `internal/wasbas/sema/testdata/p4a_syntax.bas` (WB1031, WB1032 expectations) |
| **B Sema (OOP)** | Modify `internal/wasbas/types/types.go`, `const.go` and tests; modify every existing `internal/wasbas/sema/*.go` as needed, and create new sema files (for example `classes.go`, `members.go`, `overloads.go`, `args.go`, `foreach.go`, `literals.go`, `casts.go`); create `internal/wasbas/sema/testdata/p4a_classes.bas`, `p4a_members.bas`, `p4a_calls.bas`, `p4a_stmts.bas`; modify `internal/wasbas/sema/index.go`, `sema/coverage_test.go`; modify `internal/wasbas/diag/catalog.go`, `catalog_test.go`; modify `ui/lang/wasbas/<16>.json` (diagnostic keys only); modify `internal/wasbas/conformance/conformance.go` (prefix list only) |
| **C Lambdas, generics, prelude** | Create `internal/wasbas/sema/lambdas.go`, `generics.go`, `prelude.go`, `sema/testdata/p4a_lambdas.bas`, `p4a_generics.bas`; modify the B-owned sema files listed in Part C's plan (batch 3, after B); create package `internal/wasbas/prelude/` (`prelude.go`, `prelude_test.go`, `collections.bas`, `vec.bas`) |
| **D Back end** | Modify `internal/wasbas/ir/*`, `lower/*`, `opt/*`, `codegen/*`, `wasm/*`, `interp/*` (new files allowed in each); modify `internal/wasbas/resume/callgraph.go` (header comment only); create `internal/wasbas/lower/testdata/ir/classes.bas` + goldens; create `internal/wasbas/testdata/conformance/cls_*`, `fn_*`, `gen_*` programs |
| **E Exceptions** | Create `internal/wasbas/sema/exceptions.go`, `sema/testdata/p4a_try.bas`; modify B-owned sema files listed in Part E's plan (batch 4); create `internal/wasbas/prelude/exceptions.bas`; modify `internal/wasbas/host/registry.go`, `host_test.go`, `js_sync_test.go`; modify `internal/wasbas/interp/hostcall.go`, `interp.go` (batch 4; Part D does not edit `interp` after D1); modify `internal/wasbas/diag/runtime.go`, `diag_test.go`; modify `ui/js/wasbas/runtime/core.js`, `scripts/wasbas/node-host.mjs`, `test-runtime-unit.mjs` (batch 4); create `internal/wasbas/lower/exceptions.go`, `unwind.go` and modify D-owned lower files listed in Part E's plan (batch 5, after D); create `internal/wasbas/lower/testdata/ir/try.bas` + goldens; create `internal/wasbas/testdata/conformance/exc_*`; modify `ui/js/wasbas/runtime/runner.js`, `scripts/wasbas/test-runner-unit.mjs` (batch 6); modify `internal/wasbas/resume/chaos_test.go`, create `resume/testdata/l2/chaos_try.bas` |
| **F Corpus, demo, docs, IDE** | Modify `internal/wasbas/conformance/coverage_test.go` (group minimums, statement kinds); create further `cls_`/`fn_`/`gen_`/`exc_` programs to reach the minimums; modify `internal/wasbas/sema/coverage_test.go` (empty the pending set, last task); create `internal/wasbas/examples/stargarden/`; modify `internal/wasbas/examples/examples_test.go` (`galleryIDs`, `wantDemos = 19`); modify `internal/wasbas/reference/topics.go`, `reference_test.go`; modify `documentation/wasbas.md`, `prompts/tools_manuals/wasbas.md`; modify `ui/js/desktop/apps/wasbas/wasbas-check.js`, `wasbas-lang.js`; modify `ui/lang/wasbas/<16>.json` (editor kind keys and `wasbas.rt.1000`) and `ui/desktop_wasbas_i18n_test.go` (frozen kind list, and a runtime number range that includes 1000) |

**Import rules:**
- `sema` may import `prelude` (for its sources).
- `prelude` imports nothing from `internal/wasbas` except `source`, if needed for `*source.File`.
- `lower` may read the prelude classes only through the sema `Program`.
- No other new edges.

**Plan writing order:** Parts A and B are written first (wave 1). Parts C, D, E and F are written in wave 2; their writers read the A and B plans for the exact AST and sema Go shapes.

## 4. Language surface (shared by sema and lowering)

### 4.1 Tokens and keywords (Part A)

- New reserved keywords (each gets a `Kind`, a `kindNames` entry and a spelling): `CATCH`, `CTYPE`, `DIRECTCAST`, `FINALLY`, `IMPLEMENTS`, `INHERITS`, `INTERFACE`, `ISNOT`, `ME`, `MYBASE`, `NEW`, `NOTHING`, `OPERATOR`, `PROPERTY`, `THROW`, `TRYCAST`, `TYPEOF`. `CLASS`, `ENUM` and `TRY` already exist. That gives 80 keyword kinds, up from 63.
- The canonical spellings are `Catch CType DirectCast Finally Implements Inherits Interface IsNot Me MyBase New Nothing Operator Property Throw TryCast TypeOf`.
- New punctuation:
  - `{` `}` (tokens `LBRACE` and `RBRACE`; newlines inside braces are ignored, like inside parentheses);
  - `:=` (token `COLONEQ`).
- Contextual words (P4a-22) stay `IDENT`.
- Identifiers may start with `_` (already true). Names starting with `__` are reserved (P4a-8).
- These words give WB4001 with the feature name: `AddressOf`, `Event`, `RaiseEvent`, `WithEvents`, `Handles`, `Structure`, `Module`, `Namespace`, `With`, `Using`, `SyncLock`, `Friend`, `Shadows`, `Overloads`, `WriteOnly`, `NotOverridable`. They are recognised as identifiers in statement position, so they do not become keywords.

### 4.2 Classes

```basic
[Public] [MustInherit | NotInheritable] Class Name [(Of T1, T2)]
    [Inherits Base]
    [Implements I1, I2]
    [Public|Private|Protected] [Shared] [ReadOnly] Name As T [= init]   ' field; also "Dim Name As T", "Name As New T(args)"
    [access] [Shared] Const N = 5
    [access] Sub New([params]) … End Sub                                ' constructor, overloadable
    [access] [Shared] [Overridable|Overrides|MustOverride] Sub|Function Name([params]) [As T] … End Sub|Function
    [access] [Shared] [Overridable|Overrides|MustOverride] [Default] [ReadOnly] Property Name[(params)] As T [= init]
        Get … End Get
        Set(value As T) … End Set
    End Property
    [access] Operator op(params) As T … End Operator
End Class
```

- `Inherits` and `Implements` must come first in the body.
- `Me` is the current object. `MyBase.M(…)` calls the base implementation non-virtually. `MyBase.New(…)` may only be the first statement of a constructor (WB2210).
- **Construction:** `New C(args)` allocates with every field at its `Nothing` value (P4a-6), then calls the selected constructor. A constructor runs in this order:
  1. the explicit `MyBase.New(…)`, or an implicit parameterless one (WB2211 when the base has none);
  2. this class's field initializers in declaration order;
  3. the rest of its body.
- A class without `Sub New` gets an implicit `Public Sub New()`.
- `Shared` constructors do not exist (WB2214).
- **Fields:** `Shared` fields are globals. They are initialized with the module's globals, in module order. `ReadOnly` fields are assignable only in constructors of their class (else WB2003).
- **Properties:** auto-property `Property X As T [= init]` behaves as a field (a `ReadOnly` one is assignable only in constructors). A full property needs `Get` (WB2216); `ReadOnly` forbids `Set`. Parameterized properties are allowed. One parameterized property per class or TYPE may be `Default`; `o(i)` then means `o.Item(i)`, for reading and assignment.
- **Overriding:**
  - A method or property marked `Overridable`, `MustOverride` or `Overrides` is virtual.
  - `Overrides` needs an Overridable member with the same name and identical parameters in a base class (WB2207).
  - Declaring a member with the name and parameters of an inherited Overridable member without `Overrides` is WB2208.
  - `MustOverride` members have no body and need a `MustInherit` class.
  - A non-`MustInherit` class must override every inherited `MustOverride` member (WB2206).
  - `New` of a `MustInherit` class is WB2205.
- **Calls without arguments** may omit the parentheses: `v.Length`, `obj.Update`. Statement calls with arguments use parentheses: `obj.Move(1, 2)`.
- **Shared members** are reached through the class name (`Counter.Total`). Access through an instance also works and evaluates the instance.

### 4.3 TYPE members (P4a-7)

- A TYPE body allows fields (as today) plus methods, `Sub New`, operators, properties and `Const`.
- Not allowed in a TYPE: `Overridable`, `Overrides`, `MustOverride`, `Protected` and `Private`, `Shared` fields, `Inherits` and `Implements` (WB2214, or WB1031 for `Inherits`/`Implements`).

### 4.4 Interfaces

```basic
[Public] Interface IName
    Sub M(params)
    Function F(params) As T
    [ReadOnly] Property P As T
End Interface
```

- Members have no body and no modifiers (WB1031).
- A class or interface value converts implicitly to any interface the class implements (P4a-5).

### 4.5 Operators

- Declarable operators: binary `+ - * / \ Mod ^ & = <> < > <= >= And Or Xor`, unary `- + Not`. All are implicitly `Shared`.
- A binary operator takes 2 parameters and a unary operator 1 (WB2213). At least one parameter has the declaring type (WB2212).
- Operator lookup runs only when the builtin typing table (`sema/expr.go` `binaryTypes`) gives no result for the operand types. Candidates come from the operand types' declared operators, resolved like overloads (P4a-17).
- Compound assignment `a op= b` uses `a = a op b`.
- `=` and `<>` on classes are not defined unless declared (use `Is`). On TYPEs they are not defined unless declared, except inside the prelude's `__Equals` (section 7.3).
- `AndAlso`, `OrElse`, `Is` and `IsNot` cannot be overloaded.

### 4.6 Enums

```basic
[Public] Enum Name
    A
    B = 5
    C            ' 6
End Enum
```

- Members are Integer constants: the first is 0, and each later one is the previous plus 1 unless given. A given value must be an Integer constant expression (WB2215).
- Members are accessed as `Name.Member`.
- An enum is its own type (`types.EnumType`):
  - comparison operators work between two values of the same enum;
  - `Select Case` works on it;
  - conversion to a number is explicit (`CInt`, `CLng`, `CDbl`, `CType`);
  - conversion from Integer is `CType(n, Name)` or `DirectCast(n, Name)` and does not check the value.
- `&` and `Print` show the number.

### 4.7 Conversions, `Nothing`, `Is`, casts

- **Implicit:** class to base class or to an implemented interface; `Nothing` to anything (P4a-6); the existing numeric widening.
- **Explicit:**
  - `DirectCast(x, T)` and `CType(x, T)` on classes and interfaces: `Nothing` stays `Nothing`; a wrong type gives runtime error 13.
  - `TryCast(x, T)`: `Nothing` on a wrong type; class or interface `T` only.
  - `CType(x, T)` with a numeric or enum `T`: like the `C*` conversions.
  - Any other cast is WB2132.
- `TypeOf x Is T` and `TypeOf x IsNot T`: `x` must be a class or interface value; `T` must be a class or interface. The result is `False` for `Nothing`.
- `a Is b` and `a IsNot b`: reference equality of class, interface or function values, or `Nothing` (WB2131).

### 4.8 Procedures and types

- **Type syntax after `As`:**
  - `Name`, `Mod.Name`;
  - `Name(Of A, B)`;
  - `T()`, `T(,)`;
  - `Function(T1, T2) As R`, `Sub(T1)`.
- **Type spelling** for instance names, `WB2301` and the IDE:
  - basic types by their name;
  - TYPEs, classes, interfaces and enums by their declared name, qualified as `Mod.Name` outside their module;
  - arrays `T()` / `T(,)`;
  - generic instances `Name(Of A, B)`;
  - function types `Function(A, B) As R` and `Sub(A)`.
- Overloads, named arguments, `ParamArray` and array results follow P4a-17 to P4a-20.

### 4.9 Lambdas (P4a-15, P4a-16)

```basic
Function(x As Integer) x * 2            ' single-line Function: an expression body
Function(x) x * 2                        ' parameter types from the target function type
Sub(s) Print s                           ' single-line Sub: one statement
Function(a, b) As Integer                ' multi-line
    Return a - b
End Function
Sub()
    count += 1
End Sub
```

- **Target typing:** an assignment or initializer target, a parameter type, a `Return` value in a function with a function-type result, or an array literal element with a target.
- Without a target, every parameter needs `As` (WB2217). A single-line `Function` then gets the result type of its body, and a multi-line one needs `As`.
- Calling a function value: `f(args)`; `f()` for none. A bare `f` is the value itself.

### 4.10 Generics

- `Class Pair(Of A, B)`, `Function Max(Of T)(a As T, b As T) As T`, `Sub Swap(Of T)(ByRef a As T, ByRef b As T)`.
- **Use:** `New Pair(Of Integer, String)(1, "x")`, `Dim p As Pair(Of Integer, String)`, `Max(3, 5)`, `Max(Of Double)(3, 5)`.
- A wrong type argument count is WB2219.

### 4.11 Exceptions

```basic
Try
    …
Catch e As RuntimeError When e.Number = 9
    …
Catch e As MyError
    …
Catch                                    ' catches everything
    Throw                                ' rethrow (only inside Catch, else WB2402)
Finally
    …
End Try
Throw New MyError("bad input")
Exit Try                                 ' leaves the Try (Finally runs)
```

- `Catch e` alone means `Catch e As Exception`.
- A catch type must be `Exception` or derive from it (WB2401), and so must the value of `Throw` (WB2401).
- Clauses are tried in order, and the first match runs.
- `e` is a new local of the catch type, scoped to the procedure (WasBas has no block scopes).
- A `Try` needs at least one `Catch` or a `Finally` (WB1013 names the missing part).

## 5. AST contract (Part A)

New and changed nodes. Field names are binding. `Fprint` prints new fields by reflection, so parser goldens show them.

```go
// ast.go
type Access uint8 // AccessDefault (0), AccessPublic, AccessPrivate, AccessProtected
type Mods struct {
	Access                                                     Access
	Shared, Overridable, Overrides, MustOverride, ReadOnly, Default bool
	Span                                                       source.Span // the modifier words; empty when none
}
// BlockKind gains BlockTry (Exit Try) after BlockSelect.

// stmt.go — TypeRef extended
type TypeRef struct {
	Base
	Qual *Ident       // module of Mod.Name
	Name *Ident       // nil for a function type
	Args []*TypeRef   // (Of A, B)
	Rank int          // trailing "()" = 1, "(,)" = 2 …; 0 = not an array type
	Func *FuncTypeRef // Function(…) As R / Sub(…)
}
type FuncTypeRef struct {
	Base
	Sub    bool
	Params []*TypeRef
	Result *TypeRef // nil for Sub
}

// declarations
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
type EnumMember struct {
	Base
	Name  *Ident
	Value Expr // nil = previous + 1
}
// TypeDecl gains: Members []Stmt (methods, ctors, operators, properties, consts); Fields keeps the fields.
// FieldDecl gains: Mods Mods; Init Expr ("= x" or the NewExpr of "As New T(…)").
// ProcDecl gains:
//   Mods Mods
//   TypeParams []*Ident
//   Operator string // canonical spelling ("+", "Mod", "Not", …) for Operator declarations; Name holds the same text
//   Abstract bool   // no body: interface member or MustOverride
// A constructor is a ProcDecl named "New" (Function false).
// Param gains: ParamArray bool.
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
type Accessor struct {
	Base
	Param   *Param // Set(value As T); nil for Get
	Body    []Stmt
	EndSpan source.Span
}

// statements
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
type CatchClause struct {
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
	X Expr // a call through a member chain: obj.M(…), Me.M, a(i).M(…), f(…) on a function value
}

// expressions
type NewExpr struct {
	Base
	Type *TypeRef
	Args []Expr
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
type CastKind uint8 // CastDirect (1), CastTry, CastCType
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
	Elems []Expr
}
type GenericExpr struct {
	Base
	X    Expr // *Ident
	Args []*TypeRef
}
type NamedArg struct {
	Base
	Name  *Ident
	Value Expr
} // appears inside CallExpr.Args / NewExpr.Args
```

- **Precedence:** `Is`, `IsNot` and `TypeOf … Is` bind like the comparison operators (level 7). A lambda body extends as far right as possible.
- **`ast.Clone(n Node) Node`** makes a deep copy of any node. Spans are kept, nothing is shared, and nil stays nil. `ast.Inspect` visits every new child.
- **CallStmt and ExprStmt:** `CallStmt` stays the form of `Name args` and `X.Name args`, so existing goldens are unchanged. `X` may be a module or an object variable; sema decides (`obj.Update(dt)` is a `CallStmt` with `Qual` = `obj`). `ExprStmt` is used for every other call statement: longer chains, `Me.M`, `MyBase.M`, `a(i).M(…)`, and calls of function values.

## 6. Sema contract (Parts B, C, E)

Part B's plan defines the Go shapes (types package additions, `Symbol`/`Proc`/`Call`/`Info`/`Program` fields). This section fixes the facts lowering relies on.

- **`types.Kind`** appends `Class`, `Interface`, `Enum`, `Nothing`, in that order. New types: `*types.ClassType`, `*types.InterfaceType`, `*types.EnumType`, and the singleton `types.TNothing`. Function types are `*types.Signature` (kind `Proc`).
- **`ClassType`** carries:
  - `Name`, `Module`, `Decl`, `IRName()`, `Base`, `Ifaces`;
  - all instance fields with the base fields first;
  - own members;
  - `MustInherit`, `NotInheritable`;
  - `ID`, `Last`;
  - instance information for generics.
- **`StructType`** gains its members.
- **`Program`** gains:
  - `Classes` (DFS preorder, `Classes[i].ID == i`), `Interfaces`, `Enums`;
  - `Catchable bool` (P4a-10);
  - the prelude modules, which come before user modules in `Modules`.
- **Every procedure body** is a `Proc`: module procedures, methods, constructors, property accessors (`get_X`/`set_X`), operators, generic instances, lambdas and the implicit constructors. Each `Proc` says:
  - its owner type;
  - whether it takes `Me`;
  - for a virtual method, the root slot it implements;
  - for a lambda, its captured symbols and whether it uses `Me`.
- **Every call site** records its kind:
  - module procedure, builtin;
  - method (direct or virtual, through class or interface);
  - constructor, closure call;
  - prelude intrinsic (`__Equals`, `__Hash`, `__Raise`).
  The record also holds the receiver expression (or implicit `Me`), the arguments in parameter order after named-argument mapping, defaults, and the packed `ParamArray` elements.
- **Every property read or write** (including `o(i)` through a `Default` property and `+=` on a property) is recorded as getter and setter calls.
- **Every captured symbol** is marked. A symbol is captured when any lambda in its procedure uses it.
- **Every implicit conversion** sema inserts is recorded as today in `Info.Convert`. This includes class to base or interface, and `Nothing` to its target.
- **Diagnostics in generic clones** are wrapped as WB2301 (P4a-9). Templates are never lowered; only their instances are.
- **Lowering never sees an error.** As today, `Result.Program` is valid only when `HasErrors()` is false.

## 7. Prelude (Parts C and E)

### 7.1 Mechanism

- `internal/wasbas/prelude` embeds `collections.bas`, `vec.bas` and `exceptions.bas` with `//go:embed`. It exposes:

```go
type Module struct {
	Name  string   // "collections", "vec", "exceptions"
	Path  string   // "@prelude/collections.bas"
	Text  string
	Names []string // its Public names, for the inclusion scan (P4a-8)
}
func Modules() []Module // fixed order: exceptions, collections, vec
```

- Sema includes the modules selected by P4a-8 as extra modules with key `@prelude/<name>` and IR prefix `@<name>`, ahead of user modules.
- Prelude files never appear in the symbol index or in diagnostics, except as the related location of a WB2301. A Go test (Part C) compiles every prelude module with an empty program and requires zero diagnostics.

### 7.2 API (binding; the `.bas` files implement exactly this)

```basic
' collections.bas — insertion order is preserved everywhere, so iteration is deterministic
Public Class List(Of T)
    Sub New()
    ReadOnly Property Count As Integer
    Default Property Item(index As Integer) As T          ' index outside 0..Count-1 → error 9
    Sub Add(item As T)
    Sub Insert(index As Integer, item As T)               ' index outside 0..Count → error 9
    Sub RemoveAt(index As Integer)                        ' error 9
    Function Remove(item As T) As Boolean                 ' first match; __Equals
    Function RemoveAll(match As Function(T) As Boolean) As Integer
    Sub Clear()
    Function Contains(item As T) As Boolean
    Function IndexOf(item As T) As Integer                ' -1 when absent
    Sub Sort(compare As Function(T, T) As Integer)        ' stable
    Function ToArray() As T()
End Class
Public Class Map(Of K, V)          ' K: Integer, Long, Single, Double, Boolean, String or an enum (__Hash)
    Sub New()
    ReadOnly Property Count As Integer
    Default Property Item(key As K) As V                  ' Get: missing key → error 9; Set: add or replace
    Function ContainsKey(key As K) As Boolean
    Function GetOrDefault(key As K, fallback As V) As V
    Function Remove(key As K) As Boolean
    Sub Clear()
    Function Keys() As List(Of K)                         ' insertion order
    Function Values() As List(Of V)
End Class
Public Class Set(Of T)             ' T: as Map keys
    Sub New()
    ReadOnly Property Count As Integer
    Function Add(item As T) As Boolean                    ' False when already present
    Function Contains(item As T) As Boolean
    Function Remove(item As T) As Boolean
    Sub Clear()
    Function ToList() As List(Of T)
End Class
Public Class Queue(Of T)
    Sub New()
    ReadOnly Property Count As Integer
    Sub Enqueue(item As T)
    Function Dequeue() As T                               ' empty → error 5
    Function Peek() As T                                  ' empty → error 5
    Sub Clear()
End Class
Public Class Stack(Of T)
    Sub New()
    ReadOnly Property Count As Integer
    Sub Push(item As T)
    Function Pop() As T                                   ' empty → error 5
    Function Peek() As T                                  ' empty → error 5
    Sub Clear()
End Class

' vec.bas
Public Type Vec2
    X As Double
    Y As Double
    Sub New(x As Double, y As Double)
    Function Length() As Double
    Function Normalized() As Vec2                         ' zero stays zero
    Function Dot(o As Vec2) As Double
    Operator +(a As Vec2, b As Vec2) As Vec2              ' also: binary -, unary -, Vec2 * Double,
                                                          ' Double * Vec2, Vec2 / Double, =, <>
End Type
Public Type Vec3                    ' X, Y, Z; the same members as Vec2, plus:
    Function Cross(o As Vec3) As Vec3
End Type

' exceptions.bas (Part E)
Public Class Exception
    Sub New()                                             ' Message = "Exception"
    Sub New(message As String)
    Overridable ReadOnly Property Message As String
End Class
Public Class RuntimeError
    Inherits Exception
    Sub New(number As Integer)                            ' Message = diag.RuntimeMessage(number)
    ReadOnly Property Number As Integer
End Class
```

- `Exception` also holds the private field `__stmt As Integer`, the statement id of the last raise or `Throw`. Lowering sets it (section 9).
- `RuntimeError`'s message table is a `Select Case` in `exceptions.bas`. A Go test (Part E) checks it against `diag.RuntimeMessage` for every number that function knows.

### 7.3 Prelude intrinsics (sema: Part C; lowering: Part D)

Recognised only inside prelude modules. They are not builtins and not in the reference.
- `__Equals(a As T, b As T) As Boolean`:
  - numbers, Boolean, String and enums: `=`;
  - class, interface and function values: `Is`;
  - TYPEs: their `Operator =` when declared, else field by field (a generated `$eq_<T>`: fixed-array fields element by element, dynamic arrays by reference, nested TYPEs recursively).
- `__Hash(x) As Integer`: defined for Integer, Long, Single, Double, Boolean, String and enums. For any other type it is error WB2103 with operator `__Hash`, which surfaces as WB2301 at the instantiation.
  - Integer and enums: the value. Long: low xor high. Single/Double: the bits folded to i32. Boolean: the value. String: FNV-1a over UTF-16 units (an rtlib function).
  - The results are identical in every engine.
- `__Raise(n As Integer)`: raises runtime error `n` at the calling statement (`OpRaise`). In a catchable program that is a catchable `RuntimeError`.

## 8. Back end contract (Part D)

### 8.1 IR additions (`internal/wasbas/ir`)

- **`HeapKind HClass`**, a subtypable struct.
  - `Super` (nil or an `HClass`), and `Fields`. The super's fields are a prefix of `Fields`, with identical types.
  - `Super.Index < Index`.
  - Codegen emits it as a non-final struct with `Supers = [Super]`.
- **Root heap types** (created by lower on first need, in this order):
  - `Object` (HClass, fields `[cid i32]`);
  - `Env` (HClass, no fields);
  - `Closure` (HStruct `{fid i32, env Ref(Env)}`).
- **Per program:**
  - `C_<IRName>` per class in `Program.Classes` order, so a base always comes first;
  - `Env_<lambda name>` (HClass, Super `Env`; one field per captured cell, plus `me` when the lambda uses `Me`);
  - `Cell_<k>` (HStruct `{v}`) per value type k: `Cell_i32`, `Cell_i64`, `Cell_f32`, `Cell_f64`, `Cell_<heap name>`.
- **New ops** (valid at L0, L1 and L2):

| Op | Name | Args | Result | Aux |
|---|---|---|---|---|
| `OpRefCast` | `ref.cast` | x (ref) | `Ref(Heap)` | `Heap` = target `HClass`; a null input gives null; a wrong type is an internal error |
| `OpRefEq` | `ref.eq` | a, b (ref) | I32 | |
| `OpTestBounds` | `test.bounds` | as `check.bounds` without the stmt operand | I32 | as `check.bounds` |
| `OpTestNull` | `test.null` | as `check.null` without stmt | I32 | |
| `OpTestDivZero` | `test.divzero` | as `check.divzero` without stmt | I32 | |
| `OpTestOverflow` | `test.overflow` | as `check.overflow` without stmt | I32 | `AuxInt` = ArithKind |
| `OpTestF2I` | `test.f2i` | as `check.f2i` without stmt | I32 | as `check.f2i` |
| `OpTestNarrow` | `test.narrow` | as `check.narrow` without stmt | I32 | as `check.narrow` |

  - A `test.X` op yields 1 exactly when `check.X` with the same operands would raise.
  - `OpConstNull` becomes legal at every level.
  - `struct.get`/`struct.set` accept an operand whose heap is `Heap` or an `HClass` subtype of it.
  - The new ops have no side effects (DCE may remove them). `constFold` may fold `test.X` with constant operands.
- **Codegen:**
  - `ref.cast` emits `ref.cast null`; `ref.eq` emits `ref.eq`;
  - `test.X` emits the condition that `raiseIf` uses today, left as an i32;
  - `HClass` emits the subtype declaration.
- **Wasm package:** the validator accepts these, with subtyping on every operand check (calls, `local.set`, `return`, `struct.get`/`set`, `ref.eq`, `ref.cast`). The encoder emits struct supertypes.
- **Interp:**
  - `ref.cast` checks the layout's super chain;
  - `ref.eq` is pointer identity, and two nulls are equal;
  - `test.X` computes the same condition;
  - class instances are `structObj`s with field 0 = cid.

### 8.2 Lowering of classes, members and closures

- **Allocation:** `$new_C_<IRName>` sets `cid` and the `Nothing` values (P4a-6): `""` for strings, a new zero value for TYPE fields, new arrays for fixed-array fields, null otherwise. Then a constructor proc runs (`C.New`, with an overload suffix).
- **Methods** are procs with `Me` as the first parameter. Shared methods and operators have no `Me`.
- **Calls:**
  - `check.null` on the receiver at the call site (error 91);
  - a direct call when the method is not virtual, is called through `MyBase`, or has one implementation in the receiver's static subtree (CHA);
  - otherwise a call to `$virt_<C IRName>.<method>` or `$iface_<I IRName>.<member>`, each with the member's overload suffix.
- **Field access:** `struct.get`/`set` on the declaring class's heap, with `check.null`.
- **Casts and tests** (P4a-4, §4.7):
  - class tests are cid range checks;
  - interface tests call `$isa_<I IRName>`;
  - a failed `DirectCast`/`CType` raises 13.
- **Closures:**
  - a lambda is a `FuncUser` named `<enclosing proc IR name>$lambda<k>` (k counts per enclosing proc from 1, in source order). Its parameters are `(env Ref(Env_…), params…)`;
  - creating a closure is `struct.new Closure(fid, env)`;
  - a call is `check.null` on the closure, then `$call_<k>(clo, args…)`;
  - signatures are numbered k = 1, 2, … in first-use order, which is deterministic;
  - captured variables live in cells (P4a-15).
- **Dispatchers** are `FuncGen`:
  - `$call_<k>`, `$virt_…` and `$iface_…` end in a `Switch`. An impossible case is `Unreachable`;
  - each case does `ref.cast` on the receiver or env, then a direct `OpCall`.
- **TYPE methods** take the struct reference as `Me`. ByVal TYPE parameters keep the P1 copy-in rule.
- **For Each, array literals, ParamArray** lower to existing array ops and loops (P4a-19 to P4a-21).
- **Enums** are I32.
- **Generic instances** are ordinary classes and procs.
- **IR names:** methods `<owner IRName>.<name>`; property accessors `<owner>.get_<Name>` / `<owner>.set_<Name>`; operators `<owner>.op_<name>`, where name is one of `Add Sub Mul Div IntDiv Mod Pow Concat Eq Ne Lt Gt Le Ge And Or Xor Neg Plus Not`.
  - Every overload after the first gets the suffix `#2`, `#3`, … in declaration order.
  - Names must be unique and deterministic. The IR printer shows them as they are.

## 9. Exceptions back end (Part E)

### 9.1 Catchable mode (`Program.Catchable`)

1. **IR globals**, created only in catchable programs:
   - `$wb_exc`: `Ref(C_@exceptions.Exception)`, null when no exception is in flight;
   - `$wb_errnum` (I32) and `$wb_errdesc` (`Ref(str)`), created whenever `Err` is used, in any program.
2. **Unwind exit.** Every function gets an unwind exit block. It returns the zero value of each declared result, the way `resume`'s `saveAndReturn` does.
3. **User code** (lower, while lowering, so that handler blocks know their predecessors before sealing):
   - every check becomes `test.X` + `If` to a raise block. The raise block does `call $wb_rterr(num, stmt)` and jumps to the innermost handler, or to the unwind exit;
   - every `OpRaise` source (`raiseIfNonZero`, `__Raise`) takes the same raise path;
   - every call to a function that may throw is followed by `test.null(global.get $wb_exc)`; the non-null side jumps to the handler or the unwind exit. A part may skip this check after a callee that provably never throws (`$new_…`, `$copy_…`, `$eq_…`);
   - every host import with `Stmt: true` is followed by `n = call.host wb.err_take()` and a raise path on `n ≠ 0`;
   - `Throw x` sets `x.__stmt` to the statement id, stores `x` in `$wb_exc`, and jumps;
   - `Throw` alone stores the caught exception again, unchanged.
4. **Generated and rtlib functions** have no `Try`. A post-pass (`lower/unwind.go`) splits each of their blocks at check ops, `OpRaise` and calls to callees that may throw, and routes every raise to the unwind exit.
5. **Handler entry:**
   - `e = global.get $wb_exc`, then `global.set $wb_exc null`;
   - the catch clauses in order: type test (cid range), then `When`;
   - the first match binds the catch variable, sets `$wb_errnum`/`$wb_errdesc`, and runs the body;
   - when nothing matches, `$wb_exc = e` again, and control goes to the `Finally` (if any) and then outward.
6. **`Finally`** is lowered once. A pending-action value selects the continuation after it: normal, rethrow, return, or a specific `Exit`/`Continue` target. The return value is kept in a variable.
7. **`$main`'s unwind exit** calls `$wb_uncaught()`:
   - a `RuntimeError` → `wb.rt_error(e.Number, e.__stmt)`;
   - any other exception → `wb.rt_exc(1000, e.__stmt, e.Message)`.
   Both imports never return.
8. **Resume** sees ordinary blocks and globals. After a may-suspend call it tests `mode.check 1` first, then lower's exception test runs on the joined path. A caught exception held across a suspension is a normal live ref value, saved in the frame.

### 9.2 Host imports (registry rows appended after P3's 77; `Phase: 4`)

| # | Module.name | Params | Flags / result | `Idx…` |
|---|---|---|---|---|
| 77 | `wb.err_take` | — | → i | `IdxErrTake` |
| 78 | `wb.rt_exc` | i i s | `NoReturn` | `IdxRtExc` |

- **`err_take`** returns the error number a `Stmt` import recorded since the last `err_take` (0 when none), and clears it.
- **Catchable programs.** A module that imports `wb.err_take` is catchable. For such a module, the host, Go and JS alike:
  - records the error number of a failing `Stmt` import, and returns the result's zero value instead of raising;
  - does the same for the `res_i32` fetch of a failed suspending load.
- **Other modules** behave exactly as in P3.
- **`rt_exc(num, stmt, msg)`** raises runtime error `num` at `stmt` with detail `msg`:
  - Go: `RuntimeError{Number, Stmt, Line, Col, Message: msg}`;
  - JS: `WasBasRuntimeError(num, stmt, msg)`;
  - the runner shows the localized `wasbas.rt.1000` followed by ": " and the message.
- **Runtime number 1000.** `diag.RuntimeMessage(1000)` = `"Unhandled exception"`. `interp`'s `runtimeMessages` and `core.js` carry it too.

## 10. Diagnostics (catalog 88 → 127; Part B adds all of them in task B0)

Insert in code order. Templates are verbatim. `en.json` gets each template as is, `de.json` a German text with the same placeholders, and the 14 other locales stay byte copies of `en.json`.

| Code | Template |
|---|---|
| WB1031 | `'{member}' is not allowed in {container}` |
| WB1032 | `A positional argument cannot follow a named argument` |
| WB2122 | `'{type}' has no member '{name}'` |
| WB2123 | `'{name}' is {access} in '{type}'` |
| WB2124 | `The call to '{name}' is ambiguous between {count} overloads` |
| WB2125 | `'{name}' already has an overload with the same parameter types` |
| WB2126 | `'{proc}' has no parameter named '{name}'` |
| WB2127 | `The argument for parameter '{name}' is given twice` |
| WB2128 | `'ParamArray' must be the last parameter and a one-dimensional array` |
| WB2129 | `'For Each' needs an array or a collection with Count and a Default Item property, found {type}` |
| WB2130 | `Cannot infer the element type of this array literal; add 'As <type>'` |
| WB2131 | `'{op}' needs class, interface or function values, found {type}` |
| WB2132 | `{cast} cannot convert {from} to {to}` |
| WB2201 | `Class '{name}' cannot inherit from itself` |
| WB2202 | `'{name}' is not a class` |
| WB2203 | `'{name}' is not an interface` |
| WB2204 | `Class '{name}' cannot inherit from NotInheritable class '{base}'` |
| WB2205 | `Cannot create an instance of MustInherit class '{name}'` |
| WB2206 | `Class '{name}' must implement '{member}' of '{owner}'` |
| WB2207 | `'{name}' is marked Overrides but no base class has an Overridable member with the same name and parameters` |
| WB2208 | `'{name}' hides an Overridable member of '{base}'; add 'Overrides'` |
| WB2209 | `'{name}' is only valid inside an instance member of a class or TYPE` |
| WB2210 | `'MyBase.New' must be the first statement of a constructor` |
| WB2211 | `Class '{base}' has no constructor without parameters; call MyBase.New first` |
| WB2212 | `Operator '{op}' needs a parameter of type '{type}'` |
| WB2213 | `Operator '{op}' takes {expected} parameter(s)` |
| WB2214 | `'{modifier}' is not allowed on {what}` |
| WB2215 | `Enum member '{name}' needs an Integer constant value` |
| WB2216 | `Property '{name}' needs a Get accessor` |
| WB2217 | `Cannot infer the type of parameter '{name}'; add 'As <type>'` |
| WB2218 | `A lambda cannot use the ByRef parameter '{name}'` |
| WB2219 | `'{name}' needs {expected} type argument(s) but got {got}` |
| WB2220 | `Cannot infer type argument '{name}' of '{proc}'; add '(Of <type>)'` |
| WB2301 | `Error in {instance}: {message}` |
| WB2401 | `'{name}' does not inherit from Exception` |
| WB2402 | `'Throw' without a value is only allowed inside 'Catch'` |
| WB2403 | `Cannot jump into or out of a Try, Catch or Finally block` |
| WB2404 | `Cannot leave a Finally block with '{stmt}'` |
| WB5009 | `Generic instantiations are nested deeper than {limit}` |

- **Reused codes:**
  - WB1013 (missing `End Class`/`End Try`/… and a `Try` without `Catch` or `Finally`);
  - WB1019 (declaration inside a procedure);
  - WB1020 (`Exit Try` outside a `Try`);
  - WB2001 (`__` names in user code);
  - WB2002, WB2003 (`ReadOnly`);
  - WB2006, WB2010, WB2011, WB2101–WB2104, WB2110 (TYPE without that field or member);
  - WB2111 (`.` on something without members);
  - WB4001 (§4.1 list);
  - WB4003 (non-declaration at the top of a module; `ClassDecl`, `InterfaceDecl` and `EnumDecl` join the allowed list).
- **Coverage.** B0 adds the 39 codes to a pending set in `sema/coverage_test.go`. Each implementing task adds its expectation file (section 3). Part F's last task empties the set, so every new WB1–WB4 code then has an expectation (WB5009 is tested in `sema` Go tests, like WB5001).

## 11. Corpus, demo, docs, IDE (Part F, plus D and E for their programs)

### 11.1 Conformance

- **New prefixes** `cls_` (classes, interfaces, properties, operators, TYPE members, enums, casts), `fn_` (overloads, named arguments, ParamArray, array results, lambdas, closures), `gen_` (generics, prelude collections, `Vec2`/`Vec3`, For Each, array literals) and `exc_` (exceptions and `Err`). B0 adds them to `conformance.go`. The P1 lint rules apply: ≤ 80 lines, comment on line 1, no CR.
- **Who writes them:** Parts D and E write the programs that prove their own behaviour. Part F tops up to the section 2 minimums and adds the groups to `TestCorpusCounts`.
- **Suspension:** a program that suspends inside a `Try` (`Sleep`, `Input` with an `.in` file) is a finite `exc_` case, so chaos seeds 1–3 run it automatically.

### 11.2 Star Garden demo

- `internal/wasbas/examples/stargarden/` follows the P2 §9.2 and P3-23 rules: ≤ 300 lines per `.bas`, no `Rnd` (own LCG), headless frames with `expect.log`, `max_steps` ≤ 30,000,000 with ≥ 5% headroom.
- `meta.json` order 19, with tags `game` and `modern`.

### 11.3 Reference topics, docs, manual, IDE

- **Seven new topics** after `sound`: `classes`, `properties`, `enums`, `lambdas`, `generics`, `for-each`, `exceptions`. Each body is ≤ 1200 characters, and its example runs at L1 and is stable under `format.Source`.
- **`documentation/wasbas.md`:** a `### Language (P4a)` section with the class layout, dispatchers, catchable mode, prelude, and the P4a-2 split.
- **Agent manual:** the Language list gains classes, interfaces, enums, lambdas, generics, collections, `For Each` and `Try`.
- **IDE:**
  - `sema/index.go` (Part B) adds the declaration kinds `class`, `interface`, `enum`, `method`, `property`. Fields, constants and enum members keep `field` and `constant`, and `Container` names the owner.
  - Part F adds the i18n keys `wasbas.editor.kind_class`, `kind_interface`, `kind_enum`, `kind_method`, `kind_property` (en: `class`, `interface`, `enum`, `method`, `property`), the kind filters, icons and labels in `wasbas-check.js`, and `class`/`interface`/`enum`/`property`/`operator` in `DEFINING` in `wasbas-lang.js`.

## 12. Test policy and commands (P4a-1)

**One focused check per behaviour:**

| Task | Test it adds (and no more) |
|---|---|
| A1 lexer | keyword count 80 in `spelling_test.go`; one lexer test for `{`, `}`, `:=`, `_x` |
| A2 AST | `clone_test.go`: deep copy of a class with a lambda and a Try (no shared pointers, spans kept); `Inspect` reaches a node inside each new container |
| A3 declarations | parse goldens `p4a_class.bas` (class, interface, enum, TYPE members, property, operator, generics) |
| A4 expressions/statements | parse golden `p4a_expr_stmt.bas`; the For Each pin in `control_test.go` now parses; `p4a_syntax.bas` expectations for WB1031, WB1032, WB4001 words |
| A5 format | one round trip of a file with every new construct: `format.Source` is stable and keeps the parse |
| B0 catalog | catalog count 127; i18n test green; pending set; prefixes accepted by `Load` |
| B1 types + declarations | `p4a_classes.bas` expectations (WB2201–WB2208, WB2214–WB2216) |
| B2 members + access | `p4a_members.bas` (WB2122, WB2123, WB2209–WB2213) |
| B3 calls + overloads | `p4a_calls.bas` (WB2124–WB2128, WB2131, WB2132) |
| B4 statements + index | `p4a_stmts.bas` (WB2129, WB2130); one `index` test with a class, a method and a property |
| C1 prelude | `prelude_test.go`: every module compiles clean alone; inclusion scan (2 cases) |
| C2 lambdas | `p4a_lambdas.bas` (WB2217, WB2218) |
| C3 generics | `p4a_generics.bas` (WB2219, WB2220, WB2301); one Go test for WB5009 |
| C4 intrinsics + prelude sources | covered by D5's `gen_` programs |
| D1 IR primitives | one Go test: a hand-built module with a 3-class hierarchy, `ref.cast`, `ref.eq`, `test.bounds`; it verifies at L0, runs in interp, and emits wasm that validates; one verifier rejection (bad `Super` prefix) |
| D2 classes | `cls_` programs (≥ 20) + IR golden `classes` |
| D3 enums, For Each, literals, ParamArray, named, overloads | `cls_`/`fn_`/`gen_` programs (≥ 15) |
| D4 closures | `fn_` programs (≥ 8) |
| D5 generics + intrinsics + prelude | `gen_` programs (≥ 12) |
| E1 exception sema + prelude | `p4a_try.bas` (WB2401–WB2404); `exceptions.bas` message table test |
| E2 host imports (Go + JS) | registry count 79; one interp test (a failing `Stmt` import is recorded and taken); runtime unit: `err_take` and `rt_exc`; `js_sync_test` covers the two rows |
| E3 lowering + unwinding | `exc_` programs (≥ 18, including `LoadImage` 53 caught and uncaught 1000) + IR golden `try` |
| E4 runner + chaos | runner unit: error 1000 shows its message; `chaos_try.bas` in `TestChaosAgainstL0` |
| F1 corpus top-up + counts | `TestCorpusCounts` with the new minimums |
| F2 demo | `TestDemos` + Node stage |
| F3 docs/topics/IDE/manual | `TestTopics`, `TestTopicExamplesRun`, i18n, manual examples; empty pending set |

**Commands:**
- per Go package: `go test ./internal/wasbas/<pkg>/ -count=1`;
- conformance subset: `go test ./internal/wasbas/conformance -run 'TestConformance/cases/(cls_|fn_)' -count=1`;
- server: `go test ./internal/server -run '(?i)wasbas' -count=1`;
- agent: `go test ./internal/agent -run '(?i)(wasbas|ToolSchemaManualSync)' -count=1`;
- ui guards: `go test ./ui -run '(?i)(wasbas|ShippedWebAssetsLoadNothingExternal)' -count=1`;
- Node: `npm run test:wasbas`.

Never run `go build ./...` or a repo-wide `go test ./...`: they take over 30 minutes here. Scope every command to its packages.

**Known foreign failures:** report them, do not fix them. `TestBuildStopsAtDeadline` is wall-clock sensitive on a loaded machine: rerun it alone before treating it as a failure. Re-check the P3 §11 list at execution time.

## 13. Commit procedure

- P1–P3 §12 apply unchanged:
  - commit with `bash C:/disposable/wasbas/commit-paths.sh -m "subject" [-m "body"] -- <files>`;
  - run `node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .` before every commit (partial/UNKNOWN is expected for WasBas);
  - never `git add`, `git commit`, `git stash`, `git reset` or `git checkout`. Other sessions commit to main in the same checkout.
- **Impact analysis** (`run.cjs impact "<symbol>" --direction upstream --repo .`) is required before editing an existing function. The P4a hot spots are:
  - parser: `parseStmt`, `parsePrimary`, `parsePostfixName`, `parseArgList`, `closer`, `closesOuter`, `parseModifier`, `parseProc`, `parseTypeDecl`, `parseTypeRef`;
  - sema: `checkModules`, `moduleBody`, `lookup`, `resolveType`, `selector`, `callExpr`, `userCall`, `bindArg`, `resolveOverload`, `coerce`, `binaryTypes`, `indexKind`;
  - lower: `irType`, `run`, `declareStructs`;
  - other back end: `subType`, `planTypes`, the validator's `step`/`gcOp`, `compiler.value`;
  - host and runtime: `defineImport` (core.js), `hostCall`.
  The index lacks most WasBas symbols, so `UNKNOWN` is expected. Confirm UNKNOWN with a scoped `git grep`, and stop on HIGH or CRITICAL.
- **Commit message types:** `feat`, `fix`, `test`, `docs`, scope `(wasbas)`. One commit per task, or two when the task has a separate test-data commit.

## 14. Task index, dependencies and batches

Tasks are numbered per part. Within a part they run in order. Within a batch, different parts run in parallel.

| Part | Tasks (outline; the part file is authoritative) |
|---|---|
| A | A1 tokens and keywords · A2 AST nodes, `Clone`, `Inspect` · A3 parser declarations (class, interface, enum, TYPE members, property, operator, modifiers, generics, closers) · A4 parser expressions and statements (New, Me, MyBase, Nothing, Is/IsNot, TypeOf, casts, lambdas, array literals, named args, `(Of …)`, type syntax, For Each, Try/Catch/Finally/Throw, Exit Try, ExprStmt) · A5 formatter |
| B | B0 catalog + i18n + pending set + prefixes · B1 types + class/interface/enum/TYPE member declarations, inheritance, overrides, class ids · B2 member access, Me/MyBase, properties, operators, constructors, access rules · B3 overloads, named args, ParamArray, conversions, Nothing, Is, casts, TypeOf · B4 For Each, array literals, array results, index kinds, `moduleBody` |
| C | C1 prelude package + loader + lookup order + inclusion scan · C2 lambdas and function types (capture analysis) · C3 generics (templates, clone, instantiate, infer, WB2301, WB5009) · C4 prelude intrinsics in sema + `collections.bas` + `vec.bas` |
| D | D1 IR `HClass`, new ops, verifier, codegen, wasm validator, interp · D2 lowering of classes, members, properties, operators, casts, dispatchers, CHA · D3 enums, For Each, array literals and results, ParamArray, named args, user overloads · D4 closures (cells, env, `$call_`) · D5 generic instances, `__Equals`/`__Hash`/`__Raise`, `$eq_`, prelude programs |
| E | E1 exception sema (Try, Catch, When, Throw, Exit Try, WB2401–2404, `Err`, `Catchable`) + `exceptions.bas` · E2 host imports: Go registry rows, interp `err_take`/`rt_exc`/catchable recording, `core.js` + `node-host.mjs`, `RuntimeMessage(1000)` · E3 lowering (catchable mode, handlers, Finally, `$wb_rterr`, `$wb_uncaught`, unwind pass) + `exc_` programs · E4 runner error 1000 + chaos test |
| F | F1 corpus top-up + counts · F2 Star Garden demo · F3 topics, docs, manual, IDE kinds, i18n `rt.1000`, empty pending set |

**Batches:**

| Batch | Tasks | Needs |
|---|---|---|
| 1 | A1–A5, B0, D1 | P3 + modules (main) |
| 2 | B1–B4 | batch 1 (A) |
| 3 | C1–C4, D2–D3 | batch 2 |
| 4 | D4–D5, E1–E2 | batch 3 (D4 needs C2; D5 needs C3–C4; E1 needs B and C1) |
| 5 | E3, F1 | batch 4 (E3 needs D2–D5, E1 and E2: every catchable module imports `wb.rt_exc`, so Node needs E2 first) |
| 6 | E4, F2, F3 | batch 5 (F3 last within F: it empties the pending set) |

**After each batch:**
- `go test ./internal/wasbas/... -count=1`;
- the commands of the batch's tasks;
- `npm run test:wasbas` from batch 3 on;
- the existing 203 programs and 18 demos must stay green at every batch end (exit 5).

## 15. Risks and mitigations

| Risk | Mitigation |
|---|---|
| Keyword promotion breaks user programs that use `New`, `Me`, `Property`… as names | The corpus and demos use none (checked). Only 17 words are reserved; the rest stay contextual (P4a-22). |
| Prelude inclusion changes old programs | The inclusion is by name scan (P4a-8). Exit 5 requires byte-identical goldens. |
| Exception lowering breaks SSA (handlers with unknown predecessors) | Lower emits user-code exception edges while lowering. Only rtlib and generated code, whose unwind exit takes no values, is rewritten afterwards (section 9.1). |
| Catchable mode slows programs | It applies only to programs with `Try` or `Throw`. The cost is one global test per call that may throw, plus branch-form checks (the spec §5.5 cost class). |
| Dispatch cost on hot method calls | CHA gives direct calls for non-overridden methods. A `br_table` dispatch costs about what `call_indirect` does. |
| Monomorphization blows up code size | Instances are deduplicated by canonical name; there is a depth limit of 16; unused functions are pruned by `resume`. |
| A diagnostic inside a prelude instance confuses users | WB2301 names the instance and points at the user's instantiation line. The related location shows the prelude line. |
| Sema files grow past 800 lines | New logic goes into new files (section 3); `decls.go` and `calls.go` only get hooks. |
| `Map` and `Set` iteration order differs between engines | Insertion order is part of the API (section 7.2). Hashes are computed in WasBas or IR code, identical in every engine. |
| Validator lacks subtyping on some operand checks | D1's test exercises calls, locals, returns and struct access with subtypes. Frames already pass subtyped values to `$wb_push`. |

## 16. Change requests accepted from the part writers

Every change request below was accepted by the coordinator. The full text, with evidence, is in each part plan's `## Part 0 change requests` section; those sections win over this summary. Where a request changes this contract, the part plan is authoritative.

**Part A** (`2026-12-08-wasbas-p4a-a-frontend.md`, 11):
1. Testdata paths: parse goldens in `internal/wasbas/testdata/parse/`, sema expectation files in `internal/wasbas/testdata/sema/` (applies to B, C and E).
2. `ConstStmt.Mods`.
3. A2 adds the declaration nodes to the skip list of `lower.assignStmtIDs`.
4. `GenericExpr.X` may be a `SelectorExpr`.
5. Before Part B, new nodes give WB9001; B guards `resolveType` against `Name == nil`.
6. `In` is a contextual word.
7. Type syntax and `(Of …)` declarations move to A3 (`parser/typeref.go`).
8. `As New T(args)` gives `Type == nil` and `Init = NewExpr`.
9. New test files `lexer/p4a_test.go`, `lexer/softbreak_test.go`, rows in `parser/decl_test.go`.
10. The formatter indents bodies after modifiers (`Public Sub`).
11. Line breaks inside brackets of a multi-line lambda become NEWLINE (soft breaks).

**Part B** (`…-b-sema.md`, 5):
1. Testdata path as A1.
2. Tasks B0–B5 (B0 batch 1, B1–B5 batch 2); `moduleBody` moves to B2.
3. WB2205 is tested in `p4a_members.bas`; `pending_test.go` is added in B1.
4. Sema decisions:
   - Shared fields are kept separately.
   - TYPE field initializers and TYPE auto-properties are WB4001.
   - Named arguments are evaluated in parameter order.
   - Whole-array assignment is allowed to dynamic arrays and parameters, and so is `Dim b = arr`.
   - `T(args)` builds a TYPE value only when the TYPE has a `Sub New`.
   - Class `Const` members are Public.
   - Arrays of arrays are WB4001.
   - Codes for the cases left open: WB2131, 2202, 2214, 2101, 2009, 2215.
   - Overloads hide by signature.
5. The prelude scan skips `Get`/`Set` at the start of an accessor line.

**Part C** (`…-c-lambdas-generics.md`, 11):
1. The §7.1 prelude test compiles, per module, a program that uses its Public names (map `uses`).
2. Prelude files follow the user files in `Result.Files`, and template `ClassDecl`s are left out of the prelude module body. Prelude warnings are dropped; prelude errors are reported at their prelude position.
3. ByRef, Optional and ParamArray lambda parameters are WB4001. A multi-line Function lambda with neither `As` nor a target type is WB2009.
4. A Shared initializer in a generic class is WB4001.
5. WB2301 is reported at the outermost user instantiation site, with the original message and `Related` sites. WB5009 (limit 16) is reported unwrapped.
6. A generic function's own name is not its result variable. `o.M(Of T)(…)` is WB4001.
7. `__Equals` converts its second operand to the type of the first.
8. Closure call statements: `f 1`, `f(1)` and `o.f 1`. `Mod.f(1)` as a statement stays WB2004.
9. Prelude and instance symbols stay out of the index; template bodies are checked only as instances.
10. Shared fields of generic classes have no initializer (D6 was revised to match).
11. Generic call forms:
    - A generic call needs an argument list.
    - `Dim b As Box` without `(Of …)` is WB2219.
    - Template names are unique in their module.
    - Generic procedures do not overload.
    - `Box(Of Integer)(1)` is WB2004.

**Part D** (`…-d-backend.md`, 7):
1. IR goldens live in `internal/wasbas/testdata/ir/`.
2. Tasks D1–D6: D1 in batch 1, D2–D4 in batch 3, D5–D6 in batch 4.
3. An unset dynamic array, and `Nothing` as an array, are an empty array.
4. Upcasts get an explicit `ref.cast`; codegen emits nothing for one.
5. The wasm package is not edited.
6. `$hash_str` is a generated IR function (`FuncGen`).
7. Records Part C provides:
   - `Info.Lambdas`;
   - lambda IR name `<Parent>$lambda<k>`;
   - `Symbol.Captured`;
   - `*types.Signature` function values;
   - `CallClosure` with `Recv`;
   - `CallIntrinsic`;
   - generic instances as ordinary classes and procs.

**Part E** (`…-e-exceptions.md`, 13):
1. A Catch variable is scoped to its clause.
2. Leaving a Finally:
   - Exit, Continue or `Return` out of it is WB2404.
   - GoTo out of it is WB2403.
   - `Throw` and `End` are allowed.
3. `Err` records:
   - `Info.ErrUses` records each use.
   - Assigning to `Err.X` is WB2003; any other member is WB2122.
   - A user `Err` wins.
4. `exceptions.bas` internals: `__msg`, `__num`, `__RuntimeText`, `__ErrNumber`, `__ErrText`.
5. `RuntimeMessage(1000)` moves to E1.
6. The JS host learns catchability from the first `wb.err_take` call. Lowering emits that call as the first value of `$main`.
7. JS statement-id imports are wrapped in `stmtGuard`. Errors without a statement stay fatal.
8. Error 1000 display:
   - Go `Message` holds the exception message.
   - The runner sends `message` "Unhandled exception: <msg>" and `detail`.
   - The IDE shows `t('wasbas.rt.1000') + ': ' + detail`.
9. Paths `testdata/sema/p4a_try.bas` and `testdata/ir/try.bas`.
10. Extra files:
    - `interp/media.go`, `interp/exceptions_test.go`, `prelude/exceptions_test.go`;
    - deletion of `sema/pending_test.go`.
11. Task split: E3 (user-code lowering), E4 (unwind pass), E5 (runner and chaos).
12. Once `Program.Catchable` is set, every BASIC-built function is lowered in catchable mode: user and prelude modules, instances, members, init procs and lambdas.
13. §9.1 details:
    - `$wb_exc` stays null while a Finally runs.
    - ByRef arguments are not copied back on a throw.
    - Clause tests use the Try statement's id.
    - `err_take` is the first value of `$main`.

**Part F** (`…-f-corpus-demo-docs.md`, 2 and one coordinator addition):
1. F1 moves to batch 6.
2. F3 also edits `wasbas-console.js` and `wasbas-run.js` (`cleanError` keeps `detail`).
3. Coordinator addition: task F4, "Editor blocks for P4a". `wasbas-lang.js` learns the P4a blocks, and `For Each` keeps its own `Next`.

**Final task index and batches** (replaces the §14 tables):

| Batch | Tasks | Needs |
|---|---|---|
| 1 | B0, then A1–A5 in order (A3 needs B0), D1 | P3 + modules |
| 2 | B1–B5 | batch 1 |
| 3 | C1–C4; D2–D4 | batch 2 |
| 4 | D5–D6 (D5 needs C2, D6 needs C3–C4); E1–E2 (E1 needs B and C1) | batch 3 |
| 5 | E3–E4 | batch 4 (D2–D6, E1, E2) |
| 6 | E5 in parallel with F1 → F2 → F3 → F4 | batch 5 |

The after-batch checks of §14 are unchanged.

## 17. Dry run

**Setup.**
- Date and base: 2026-12-09, base 98768ff92.
- Method: all 30 tasks were applied with the plan applier to a scratch worktree (`D:/dev-scratch/wasbas-p4-dry`), batch by batch.
- The shell steps the applier skips were run as written:
  - the two locale copy loops (B0, F3);
  - E1's removal of `sema/pending_test.go`;
  - the `-update` goldens: parse `p4a_class` and `p4a_expr_stmt` (A3, A4), IR `classes` (D3) and `try` (E3), and the Star Garden demo (F2).

**Results at each batch end.** gofmt and `go vet` were clean, and every WasBas package passed.
- **Batch 1:** `TestWasBasTranslations` passed.
- **Batch 3:** 241 cases (203 old + 38 from D2–D4); Node stage 1,492 runs, 18 demos.
- **Batch 4:** 263 cases. The corpus counts are `cls` 28, `fn` 16 and `gen` 16, as F1 expects. The checks of D's self-review held:
  - `TestModulesCompile`, `TestInclusionScan`, `TestHashKeyType` and `TestPreludeIntrinsicsLowering` passed;
  - the old programs and the 18 demos, including hanoi with its `stack` array, kept their goldens.
- **Batch 5:** 282 cases, including 19 `exc_`. `TestUnwindPass` passed.
- **Batch 6:**
  - The corpus has 301 cases and `TestCorpusCounts` passed.
  - `TestChaosAgainstL0` (4 programs), `TestTopics`, `TestTopicExamplesRun` and `TestCoverage` (empty pending set) passed.
  - Node stage: 1,855 runs, 19 demos.
  - The ui and agent tests named in F3 passed. Runner unit: 27 checks; editor unit: 23; desktop console: 5.
  - `TestWasBasAppBrowser` and `TestWasBasGraphicsBrowser` passed.
- **Star Garden:**
  - L1 took 2,919,477 steps over 600 frames (limit 30 M).
  - Every count that F2's review checklist derives (screen, flip, clear, pset, rect, key_hit, key_down, draw_text, millisecs) matches. The bounded counts are inside their bounds: circle 10,059, set_alpha 2,660, tone 19.

**Plan fixes from the dry run:**
1. B4 and B5: two doc comments with lists in `sema/casts.go` (B4) and `sema/foreach.go` (B5) were not gofmt-clean. The File blocks now hold the gofmt output.
2. B2: after C3, `sema/members.go` reached 808 lines (Go rule: at most 800). The modifier bits, `allowedMods`, `checkMods` and `allowMods` move into a new file, `sema/modifiers.go` (78 lines), created in B2 and listed in its Files line and commit. `members.go` now ends at 736 lines.

**Second full run.** It used the fixed plans on a fresh copy:
- every generated golden is byte-identical to the first run;
- the final suite is green.
  - `go vet` passed, and so did every WasBas package.
  - `go test ./ui -run (?i)(wasbas|budget)` passed.
  - agent, server (both browser tests) and tools passed with `-run (?i)wasbas`.
  - The Node units passed: editor 23, desktop console 5, runner 27 and runtime 46 checks.
  - Node stage: 301 cases, 1,855 runs, 19 demos.

**What the dry run does not prove:**
- the red state before each task, because the applier checks only batch ends;
- the GitNexus impact steps.

## 18. Execution

Executed 2026-12-09 on `main` in batches by maker-agents (procedure: `C:/disposable/wasbas/p4/EXECUTE-BRIEF.md`). All 30
tasks are committed; nothing is pushed.

| Batch | Tasks and commits |
| --- | --- |
| 1 | B0 5960ccbc5, A1 09385ef4d, A2 77f9679e5, A3 970fc3a83, A4 0a19170a3, A5 dd19a8c13, D1 e5bb42f1d |
| 2 | B1 13bf4c6d0, B2 7acbcfaa6, B3 67f66cb8e, B4 6ac7b3280, B5 0871e8821 |
| 3 | C1 9ef1ad0c9, C2 16a95934e, C3 09280ae2d, C4 9de1aa19e, D2 e313f6960, D3 b1a35eeea, D4 bc7836bfb |
| 4 | D5 d26e11328, D6 d5f2d60eb, E1 1e06c14b2, E2 68d9629e5 |
| 5–6 | E3 0811109a1, E4 41f7ec54b, E5 168f0e9ec, F1 10163b971, F2 d75eb7705, F3 38f2a7c8d, F4 acec8617b |
| Review fixes | e988e57ac (five Important findings, below) |

**Impact results accepted.**
- HIGH, callers confirmed with `git grep`, changes additive or covered by the goldens: `assignStmtIDs`, `declaredNames`,
  `irType`, `paramTypes`, `lowerProc`, `callGraph` (comment only), `newInterp`, `WasBasRuntimeError`, `callFunc`,
  `runnerExitInfo`.
- CRITICAL: `createParser` (F4). It is the editor's language support; its only callers are the support module and the
  editor unit test, and both pass.
- In A2 and F4 the agents ran the impact check in the same call as the edit; both results were reviewed afterwards and
  accepted as above. The brief now requires a separate call.

**Deviations.**
- `lower/exceptions.go` is 334 lines (the plan said under 330; the 800-line rule holds).
- §17 counted 31 tasks; there are 30.
- Runtime error 7 from the image limit (`CreateImage`) is catchable, because it is raised through a statement import
  like every other catchable runtime error. P4a-12 listed "out of memory (7)" as fatal; the import rule wins and 7 stays
  catchable.

**Combined review** (one review over `8ed617467..acec8617b`): no Critical, five Important findings, all fixed in
e988e57ac with one regression case each.
1. `Exit`/`Continue` in a single-line `Sub` lambda saw the outer blocks and crashed in lowering (WB9001); the parser
   now clears the open blocks as for multi-line lambdas and reports WB1020.
2. `MyBase.X` on a `MustOverride` member crashed (no IR function); new diagnostic WB2221.
3. A `ReadOnly` override of a read-write `Overridable` property crashed at dispatch; overrides now compare the
   accessors and report WB2207.
4. An `Overridable` auto-property was read and written as a plain field through the base type (silent wrong result);
   virtual auto-properties now dispatch through `$virt_`.
5. An uncaught exception whose `Message` override throws crashed instead of ending with error 1000; the uncaught
   handler now falls back to "Exception". IR goldens `try.l0.ir` and `try.l1.ir` changed with it.

**Final checks after the fixes.** `gofmt -l internal/wasbas` empty, `go vet ./internal/wasbas/...` clean, every
`go test ./internal/wasbas/...` package ok, `go test ./ui -run '(?i)TestWasBasTranslations'` ok,
`node scripts/test-wasbas.mjs`: 303 cases, 1867 runs, 19 demos OK. Before the fixes also: ui `(wasbas|budget)`, agent,
server browser smoke (`AURAGO_RUN_BROWSER_SMOKE=1`) and tools tests ok; Node units editor 23, console 5, runner 27,
runtime 46 checks.
