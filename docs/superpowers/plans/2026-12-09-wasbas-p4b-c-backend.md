# WasBas P4b — Part C: Back end

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give the WasBas back end everything a QB program needs in P4b:
- the IR narrow kinds for the small integer types;
- small-integer and fixed-string lowering, Option Base, and the QB result types;
- the QB statements: GOSUB/RETURN, ON … GOTO/GOSUB, raw DATA, SWAP, MID$ =, WRITE, ERROR n, implicit arrays, SUB … STATIC and DEF FN;
- the QB overload conversions and the redirect table;
- the QBasic random generator, CP437 CHR$/ASC, and `@prelude/qb.bas` with the QB console forms.

**Architecture:**
- **C1** widens `OpCheckNarrow`/`OpTestNarrow` with an AuxInt `ir.NarrowKind`. Every pass handles the kind: printer, verifier, constfold, codegen (`codegen/narrow.go`) and the interpreter. Kind 0 keeps its exact current behaviour, so no golden changes.
- **C2 and C3** are lowering only. New QB code lives in new `lower/` files. The existing files get one-line hooks.
  - Every QB statement goes through one dispatcher, `qbStmt`.
  - GOSUB keeps its return stack in two SSA variables of the procedure.
  - CLS, COLOR, LOCATE and the PRINT pieces go through one redirect table, which F3 retargets in P4c.
- **C4** adds two rtlib files (QB RND, CP437) and the prelude module `qb`. B3's `hasQBFile` already includes `qb` in every program that has a QB file. No sema file changes.

**Tech Stack:** Go standard library (module `aurago`), the WasBas IR/opt/resume/codegen/interp pipeline, rtlib IR builders, WasBas prelude source, conformance programs, and IR goldens.

**Files:**
- `internal/wasbas/ir/ops.go` — `NarrowKind`: constants, `String`, `Valid`, `Operand`, `Range` (C1)
- `internal/wasbas/ir/print.go` — prints `check.narrow.s16` and the other kind suffixes (C1)
- `internal/wasbas/ir/verify.go` — `check.narrow` operand type by kind (C1)
- `internal/wasbas/ir/verify_refs.go` — `test.narrow` operand type by kind; `narrowKind` helper (C1)
- `internal/wasbas/opt/constfold.go` — folds an in-range constant of any kind (C1)
- `internal/wasbas/codegen/narrow.go` (new) — `narrowCond`, the range compare of every kind (C1)
- `internal/wasbas/codegen/select.go` — `check.narrow` uses `narrowCond` (C1)
- `internal/wasbas/codegen/refs.go` — `test.narrow` uses `narrowCond` (C1)
- `internal/wasbas/interp/compile.go` — the kind goes into `instr.e` (C1)
- `internal/wasbas/interp/exec.go` — `check.narrow` by kind (C1)
- `internal/wasbas/interp/refs.go` — `test.narrow` by kind; `narrowFits` (C1)
- `internal/wasbas/interp/narrow_test.go` (new) — the C1 test (C1)
- `internal/wasbas/lower/small.go` (new) — small-int arithmetic, wrapping and checks, conversions, QB result types, Option Base (C2)
- `internal/wasbas/lower/fixedstr.go` (new) — fixed-string padding, defaults and conversions (C2)
- `internal/wasbas/rtlib/qbstr.go` (new) — `rt_str_fix` (C2), `rt_str_mid_set` (C3)
- `internal/wasbas/lower/lower.go` — `irType` for the new kinds (C2); `mainPrologue` and `lowerProc` hooks for implicit arrays (C3)
- `internal/wasbas/lower/expr.go`:
  - C2: hooks in `binary`, `unary`, `convert`, `toStr` and `intrinsic`;
  - C3: `a()` array arguments and QB overload argument and result fitting in `builtinCall`.
- `internal/wasbas/lower/ssa.go` — `zero`/`constVal` for the new kinds (C2); `fnState.qb` (C3)
- `internal/wasbas/lower/stmt.go`:
  - C2: PRINT of small kinds and fixed strings, and the QB trailing space;
  - C3: the `qbStmt` dispatch, PRINT through the redirect table, the PRINT USING guard, STATIC arrays in QB.
- `internal/wasbas/lower/io.go` — INPUT, LINE INPUT and READ into fixed strings (C2); raw DATA classification (C3)
- `internal/wasbas/lower/control.go` — FOR with a small-int counter (C2)
- `internal/wasbas/lower/arrays.go` — `Symbol.Base` as the default lower bound in DIM and REDIM (C2)
- `internal/wasbas/lower/qb_stmts.go` (new) — `qbStmt`, SWAP, MID$ =, WRITE, ERROR n (C3)
- `internal/wasbas/lower/qb_gosub.go` (new) — the GOSUB stack, GOSUB, RETURN, ON … GOTO/GOSUB (C3)
- `internal/wasbas/lower/qb_data.go` (new) — raw DATA items, classified at compile time (C3)
- `internal/wasbas/lower/qb_redirect.go` (new) — the QB redirect table and the print pieces (C3; F3 edits it)
- `internal/wasbas/lower/qb_calls.go` (new) — prelude call targets, `Extra` arguments, Single↔Double fitting (C3)
- `internal/wasbas/lower/qb_arrays.go` (new) — implicit arrays (`Base..10`) and QB STATIC arrays (C3)
- `internal/wasbas/lower/calls.go` — `userCall` uses `preludeTarget` and evaluates `Extra` (C3)
- `internal/wasbas/lower/closures.go` — `keyIR`/`keyZero` accept `*irVar` SSA keys (C3)
- `internal/wasbas/rtlib/qbrnd.go` (new) — `rt_qbrnd`, `rt_qbrnd_arg`, `rt_qbrnd_seed`, `rt_qbrnd_timer`, global `$rt_qbrnd` (C4)
- `internal/wasbas/rtlib/cp437.go` (new) — `rt_qb_chr`, `rt_qb_asc` and the CP437 table (C4)
- `internal/wasbas/prelude/qb.bas` (new) — the QB console forms, STRING$, INPUT$ and SLEEP (C4)
- `internal/wasbas/prelude/prelude.go` — embeds and registers module `qb` (C4)
- `internal/wasbas/prelude/prelude_test.go` — the `qb` program; pins the BindPrelude targets against their overloads (C4)
- `internal/wasbas/testdata/conformance/num_small_{wrap,convert,promote,checked}.{bas,out}` (new, C2)
- `internal/wasbas/testdata/conformance/qb_int_{suffixes,overflow,single,compare,fixed_str,option_base}.{bas,out}` (new, C2)
- `internal/wasbas/testdata/conformance/qb_{gosub_basic,gosub_return_err,on_goto,on_gosub,on_range_err,data_raw,data_raw_err,swap,mid_assign,write,shared,static_sub,def_fn,error_stmt,implicit_array}.{bas,out}` (new, C3)
- `internal/wasbas/testdata/conformance/qb_{rnd_default,rnd_randomize,chr_asc,chr_range_err,console_forms,sleep_keys,input_chars}.{bas,out}`, plus `qb_console_forms.screen` (new, C4)
- `internal/wasbas/testdata/ir/qb_small.{bas,l0.ir,l1.ir}` (new C2, regenerated C4)
- `internal/wasbas/testdata/ir/qb_gosub.{bas,l0.ir,l1.ir}` (new C3, regenerated C4)

---

## Contract for later parts

Batches (Part 0 §14): **C1** runs in batch 1. **C2, C3 and C4** run in batch 4, in that order. D (batch 5), E and P4c build on the names below. They are exact.

### C.1 IR (C1)

```go
// package ir (ops.go)
type NarrowKind int64 // AuxInt of OpCheckNarrow and OpTestNarrow
const ( NarrowI32 NarrowKind = 0; NarrowS8 = 1; NarrowU8 = 2; NarrowS16 = 3; NarrowU16 = 4 )
func (k NarrowKind) String() string           // "" for NarrowI32, else "s8" "u8" "s16" "u16"
func (k NarrowKind) Valid() bool
func (k NarrowKind) Operand() Type            // I64 for NarrowI32, I32 otherwise
func (k NarrowKind) Range() (lo, hi int64)    // inclusive bounds
```

- **Values.** `ir.NarrowKind(types.NarrowKind(t))` is the kind of a small type `t` (B.1 numbers match).
- **No result.** `OpCheckNarrow` stays `Void` for every kind. For kinds 1–4 the checked operand *is* the narrowed i32. Kind 0 is still followed by `OpWrap`, as today.
- **Printing.** Kind 0 prints `check.narrow`/`test.narrow` exactly as before. Kinds 1–4 print `check.narrow.s16 v3, v1`, and so on.
- **Helpers.** `codegen.(*fctx).narrowCond(v)` (`codegen/narrow.go`) and `interp.narrowFits(k int32, x int64) bool` (`interp/refs.go`).

### C.2 Lowering of types (C2)

- **IR types.** `irType`: Byte, SByte, Short and UShort → `I32`. FixedString → `Ref(l.str)`.
- **`lower/small.go`:**
  - `narrowKindOf(t types.Type) ir.NarrowKind`;
  - `(fs) fitSmall(x, t)`: the i32 result of small arithmetic. Checked mode gives `check.narrow.<kind>`, unchecked mode wraps;
  - `(fs) wrapSmall(x, t)`;
  - `(fs) checkSmall(x, t)`: always checks, for conversions;
  - `(fs) convertSmall(v, from, to) (*ir.Value, bool)`: the `convert` hook;
  - `(fs) binaryResult(e *ast.BinaryExpr, v, t) (*ir.Value, types.Type)`: gives a QB comparison `Short`, and `^` the `Single` that sema recorded;
  - `intDivType(at, bt) types.Type`: `\` and `Mod` use `types.Promote` on two integer kinds;
  - `(fs) baseOf(id *ast.Ident) int64`: `Symbol.Base`, or 0 for members.
- **`lower/fixedstr.go`:** `(fs) padFixed(v, n int)`, which calls `rt_str_fix`; `(fs) convertFixed(v, from, to) (*ir.Value, bool)`; `isStrKind(t)`, true for String and FixedString; `spaces(n int) string`.
  - Every store goes through `convert(v, t, lv.t)`. So assignment, initializers, ByRef copy-out, INPUT, LINE INPUT, READ, SWAP and MID$ all pad by the destination's declared type.
- **`(fs) bounds(dims []*ast.Bound, base int64)`.** The second parameter is new. `base` is used when `Bound.Lower` is nil, in DIM and REDIM.
- **PRINT in QB files.** A number prints as today (sign space, modern number text), followed by one trailing space. WRITE has neither space.
- **rtlib.** `rt_str_fix (s str, n i32) str` (`rtlib/qbstr.go`).

### C.3 QB statements, GOSUB stack and hook points (C3)

**Dispatch.** `statement()` (`lower/stmt.go`) ends in `default: fs.qbStmt(s)`. `(fs) qbStmt(s ast.Stmt)` (`lower/qb_stmts.go`) lowers:
- `GoSubStmt`, `GoSubReturnStmt`, `OnGoToStmt`, `ErrorStmt`, `SwapStmt`, `MidAssignStmt`, `WriteStmt`;
- `SharedStmt`, `DefTypeStmt`, `DeclareStmt`, which emit nothing.

Anything else panics with `statement %T is not lowered`. That includes `OnErrorStmt`, `ResumeStmt` and `QBCallStmt`.
- **Part D** adds `case *ast.OnErrorStmt:` and `case *ast.ResumeStmt:` to `statement()` in `stmt.go`, ahead of `default:`.
- **F2** handles `QBCallStmt` the same way.

**Per-statement hook points for Part D:**
- `statement()` keeps its shape: the `BaseStmt` skip, then `fs.mark(id)`, then the type switch. C adds no code between `fs.mark(id)` and the `switch`. D's per-statement prologue (`stmt_k`, `onCur`) goes there.
- Every QB statement is numbered by `assignStmtIDs` like any other statement.
- When `statement(s)` returns, `fs.b` is the block where normal flow continues. That is D's `after_k`:
  - for `GOSUB`, it is the statement's continuation block, which RETURN reaches;
  - for `ON … GOTO/GOSUB`, it is the fall-through or continuation block;
  - after an unconditional raise or jump, `fs.b` is nil, as for GOTO today.
- Every runtime error C raises goes through `fs.raise(n)`, `fs.checkOp`, or a raising rtlib or generated call followed by `afterCall`. So D's `raiseTarget()` dispatcher sees them all:
  - RETURN without GOSUB (3);
  - ON out of range (5);
  - ERROR n (n, or 5 when n is outside 1..255);
  - GOSUB depth (28);
  - MID$ (5);
  - narrowing (6).

**GOSUB stack** (`lower/qb_gosub.go`):

```go
type irVar struct{ t ir.Type }         // SSA key with a raw IR type (keyIR/keyZero in closures.go)
type qbFn struct {
	gs, top *irVar                     // gs: Ref(m.DataType(I32)), null until the first push; top: I32
	ids     map[ast.Stmt]int           // continuation id (from 1) of every GoSubStmt and ON … GOSUB
	conts   []*ir.Block                // conts[id-1]: where RETURN continues
}
// fnState gains: qb *qbFn (lower/ssa.go); built lazily by (fs) gosubState()
```

- **Ids and blocks.** `gosubState()` walks `fs.proc.Body` (not nested procedures) in source order. Each `GoSubStmt` and each `OnGoToStmt{GoSub: true}` gets the next id. Its continuation block is appended to `fs.flow.labelOrder`, so `finishLabels` seals it.
- **Push.** The generated function `$qb_gosub_push(st ref, top i32, id i32, stmt i32) -> ref` (via `genFunc`) does three things:
  - allocates 16 slots on first use;
  - doubles the stack when it is full, and raises 28 beyond 65536 entries;
  - stores `id` at `st[top]`.

  The caller writes back `gs` and `top+1`.
- **RETURN.** RETURN with an empty stack raises 3, and so does RETURN in a procedure without GOSUB. Otherwise RETURN pops and switches on `id-1` over `conts`; the default edge goes to a block that raises 3. `RETURN label` pops, raising 3 when the stack is empty, then jumps to the label.
- **ON n.** ON raises 5 for n outside 0..255, then uses a `TermSwitch` with the fall-through block as default:
  - **ON … GOTO:** case 0 and n > count fall through;
  - **ON … GOSUB:** n in 1..count pushes the statement's id and jumps to label n; any other n continues at the continuation block without a push.
- **Functions:** `(fs) gosubState() *qbFn`, `(fs) gosubStmt(s)`, `(fs) gosubReturn(s)`, `(fs) onGoTo(s)`, `(fs) gosubPush(id int)`, `(fs) gosubPop() *ir.Value`, `(l) gosubPushFunc() *ir.Func`.

**Redirect table** (`lower/qb_redirect.go`):

```go
type qbPiece int
const ( qbCls qbPiece = iota; qbColor; qbLocate; qbPrintStr; qbPrintZone )
type qbTarget struct{ module, proc, host string } // a prelude procedure, or a host import when module == ""
func (l *lowerer) qbRedirect(p qbPiece) qbTarget  // P4b: qb.__QbCls, qb.__QbColor, qb.__QbLocate, wb.print_str, wb.print_zone
func (l *lowerer) qbAt(n ast.Node) bool           // l.prog.QBFiles[n.Span().Start.File]
func (l *lowerer) preludeFunc(module, proc string) *ir.Func
func (fs *fnState) printStr(n ast.Node, v *ir.Value) // every PRINT text piece, in both dialects
func (fs *fnState) printZone(n ast.Node)             // every PRINT comma
```

**F3** edits only `qbRedirect`. In QB files, PRINT, WRITE and E's PRINT USING emit text only through `printStr`/`printZone`.

**Calls** (`lower/qb_calls.go`):
- `(fs) preludeTarget(c *sema.Call) *ir.Func`: a BindPrelude call of Cls, Color or Locate goes through `qbRedirect`, other calls through `fs.target(c)`;
- `(fs) dropExtra(c *sema.Call)`: evaluates `Call.Extra` and drops the values;
- `(fs) fitArgs(params []ir.Type, args []*ir.Value) []*ir.Value`;
- `(fs) fitIR(v, want ir.Type) *ir.Value`: F32↔F64 only;
- `(fs) fitResult(v, res types.Type) *ir.Value`.

**Arrays** (`lower/qb_arrays.go`):
- `(fs) initialValue(s *sema.Symbol) *ir.Value`: used by `mainPrologue`. An implicit array gets `Base..10` in every dimension, anything else `zero`;
- `(fs) implicitArray(t *types.ArrayType, base int) *ir.Value`;
- `(fs) qbPrologue()`: allocates implicit local arrays on procedure entry;
- `(fs) staticArray(sym, dv)`: a QB DIM of a static array allocates only while the array is still empty.

**Other C3 names:**
- **DATA** (`lower/qb_data.go`): `dataKind(item sema.DataItem) (isStr bool, num float64)`, `rawNumber(text string) bool`.
- **Statements** (`lower/qb_stmts.go`): `(fs) swapStmt`, `(fs) midAssign`, `(fs) writeStmt`, `(fs) errorStmt`.
- **rtlib:** `rt_str_mid_set (s str, start i32, len i32, v str, stmt i32) str`, where len -1 means the rest (`rtlib/qbstr.go`).

**Left to later parts:**
- **PRINT USING:** `print()` starts with `if s.Using != nil { panic(internalf("PRINT USING is not lowered")) }`. **E1** replaces exactly that statement with its hook.
- **`PrintStmt.File` and `WriteStmt.File`:** a non-nil `File` panics `internalf("file output is not lowered")`. **J2** replaces those lines.

### C.4 `qb.bas`, inclusion and rtlib (C4)

**Inclusion.** B3's `hasQBFile` (in `sema/prelude.go`) includes the prelude module named `qb` whenever the program has a QB user file. No mention scan is involved.
- Lowering lowers every procedure of every included module.
- So **any procedure added to `qb.bas` changes every `testdata/ir/qb_*` golden.**
- E1 must regenerate `qb_small`, `qb_gosub` and D's `qb_onerror` with `-update` and review them.

**`prelude.Module`.** It is unchanged: no `AnyQB` and no `Need` (CR-C6). The new entry is `{Name: "qb", Path: "@prelude/qb.bas", Text: qbText}`. `Modules()` order: exceptions, collections, vec, qb.

**`internal/wasbas/prelude/qb.bas`** (modern dialect; every procedure Private; parameters Integer, as the overloads in B.2):
- a header comment block;
- `Sub __QbSleep(seconds As Integer)`: `seconds <= 0` waits for one key and consumes it;
- `Function __QbInputChars(count As Integer) As String`: blocks; polls `InKey` with `Sleep 10`;
- `Sub __QbCls(mode As Integer)`: -1..2, else error 5;
- `Sub __QbColor(fore As Integer, back As Integer)`: fore 16–31 means fore − 16;
- `Sub __QbLocate(row As Integer, col As Integer)`: 0 keeps a coordinate; LOCATE's `cursor`, `start` and `stop` arrive in `Call.Extra`;
- `Function __QbString(count As Integer, code As Integer) As String`: code 0..255 in CP437, else error 5;
- `Function __QbStringS(count As Integer, s As String) As String`;
- `Private Function __QbCp(code As Integer) As String`: the CP437 character, from a hex table. **This is the last procedure in the file.** E1 appends its PRINT USING code after `__QbCp`; C4 gives its full text as the Old anchor.

Prelude code may use `__Raise n` and every modern builtin. It must not use QB-only builtins.

**rtlib:**
- `rtlib/qbrnd.go`: `rt_qbrnd () f64`, `rt_qbrnd_arg (x f64) f64`, `rt_qbrnd_seed (n f64)`, `rt_qbrnd_timer ()`, global `$rt_qbrnd` (i32, state XOR &H50000).
  - The values are exact in f32. Lowering converts them to the overloads' Single (`fitResult`).
  - `seedRNG` is unchanged: QB programs do not touch the modern generator.
- `rtlib/cp437.go`: `rt_qb_chr (n i32, stmt i32) str` and `rt_qb_asc (s str, stmt i32) i32`, plus `var cp437High = [128]rune{…}`.

Part C changes no handbook-hashed input (P4b-23), so no task runs `--html-only`. `qb.bas` declares no public type, so `manual.PreludeNames` does not change.

---

## Part 0 change requests

1. **CR-C1 (§3, §7.1): C1 edits four more files, and check.narrow stays Void.**
   - **Files.** C1 also modifies `ir/verify_refs.go`, `codegen/refs.go`, `interp/exec.go` and `interp/refs.go`. The test forms and the interpreter's run loop live there.
   - **Result type.** §7.1's "Result I32" column means the value lowering uses afterwards. `OpCheckNarrow` stays `Void` for every kind, because the verifier pins `Void` today. For kinds 1–4 the operand is that value. Kind 0 keeps its `OpWrap`.
2. **CR-C2 (§3): Part C's file list changes.**
   - **Also modified:** `lower/ssa.go`, `lower/control.go`, `lower/calls.go`, `lower/closures.go`.
   - **Also created:** `lower/qb_gosub.go`, `lower/qb_data.go`, `lower/qb_calls.go`, `lower/qb_arrays.go`, `rtlib/cp437.go`.
   - **No longer modified:** `rtlib/data.go` (CR-C4), `host/machine.go` and `ui/js/wasbas/runtime/console.js` (CR-C5), and the sema prelude-inclusion file (coordinator decision: B3's `hasQBFile`).
   - So Part C changes no JS file, and no C task needs `npm run test:wasbas`.
3. **CR-C3 (§7.2 GOSUB): how the stack grows.**
   - `gs` is null until the first push.
   - Pushing goes through the generated helper `$qb_gosub_push`: 16 slots, then doubling, and error 28 beyond 65536 entries.
   - RETURN with an empty stack raises 3, and so does RETURN in a procedure without GOSUB (CR-B15).
4. **CR-C4 (§3, §7.2 DATA): raw items are classified at compile time.**
   - A raw item whose text is a complete number in `Val` syntax becomes a numeric item. Its `str` slot keeps the text, as today.
   - Every other raw item becomes a string item.
   - The existing `rt_read_num` already raises 13 for a string item, and `rt_read_str` already returns a number's text. So `rtlib/data.go` needs no change.
5. **CR-C5 (§3, §9): `LOCATE 0` is handled in `qb.bas`.** `__QbLocate` maps 0 to -1 before it calls `Locate`, and the host keeps its rule. Changing `wb.locate` would break two pins:
   - the handbook's `Locate 0, 1` → error 5 example (`documentation/wasbas-manual/en/ref/l.md:946`, a hashed input);
   - `scripts/wasbas/test-runtime-unit.mjs:270`.
6. **CR-C6 (§9): no new `prelude.Module` fields in P4b.** The coordinator decided that B3 includes `qb` by name. So `prelude.Module` gains neither `AnyQB` nor `Need`. F3 and H1 add `Need` when they add the first module that uses it.
7. **CR-C7 (§12): C4 regenerates goldens.**
   - C4 regenerates `testdata/ir/qb_small.*` and `qb_gosub.*`, because every QB program now lowers all `qb.bas` procedures.
   - Every later change to `qb.bas` regenerates every `testdata/ir/qb_*` golden.
8. **CR-C8 (§7.2 PRINT, open point): number text in QB files.**
   - QB files print numbers with the modern text plus QB's trailing space. §7.2's WRITE rule implies that PRINT has the trailing space.
   - Two QBasic differences stay modern in P4b: QBasic prints `.5` (no leading zero) and its own exponent form.
   - Matching those would take a `printValue` hook in QB files and a number formatter for QB text. The coordinator decides whether that becomes a later task.

---

### Task C1: IR NarrowKind (ops, print, verify, constfold, codegen, interp)

**Files:**
- Create: `internal/wasbas/codegen/narrow.go`, `internal/wasbas/interp/narrow_test.go`
- Modify: `internal/wasbas/ir/ops.go`, `internal/wasbas/ir/print.go`, `internal/wasbas/ir/verify.go`, `internal/wasbas/ir/verify_refs.go`, `internal/wasbas/opt/constfold.go`, `internal/wasbas/codegen/select.go`, `internal/wasbas/codegen/refs.go`, `internal/wasbas/interp/compile.go`, `internal/wasbas/interp/exec.go`, `internal/wasbas/interp/refs.go`
- Test: `go test ./internal/wasbas/interp/ -run '(?i)(TestNarrowKinds)'`, then the four package suites

**Minimal tests (P4b-1, §12 C1):** exactly one test, `interp/narrow_test.go` `TestNarrowKinds`. It builds one module by hand and checks four things:
- at L0, `check.narrow.s16` raises 6 for 40000 and passes -32768; `test.narrow.u8` flags 256 and -1;
- the printer shows the kind;
- constfold folds the in-range constant check and keeps the one that raises;
- the optimized module goes through `resume.Lower` and `codegen.Emit` to wasm that validates.

**Tests this task breaks:** none. Kind 0 keeps its printer text, verifier rule, constfold rule, wasm bytes and interpreter condition. So every existing golden and test stays as it is.

**Handbook (P4b-23):** no hashed input changes, so there is no `--html-only` run.

- [ ] **Step 1: Impact checks for every edited function**

```bash
for s in opText value refOp passes testCond run testHolds; do
  echo "== $s"
  node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "$s" --direction upstream --repo .
done
```
Expected:
- **Which symbols count.** The names are generic, so take the WasBas methods:
  - `(*funcPrinter).opText` in `ir/print.go`;
  - `(*verifier).value` in `ir/verify.go`, `(*fctx).value` in `codegen/select.go` and `(*compiler).value` in `interp/compile.go`;
  - `(*verifier).refOp` in `ir/verify_refs.go` and `(*compiler).refOp` in `interp/refs.go`;
  - `passes` in `opt/constfold.go`;
  - `(*fctx).testCond` in `codegen/refs.go`;
  - `(*interp).run` in `interp/exec.go`;
  - `testHolds` in `interp/refs.go`.
- **Callers:** `ir.Print`/`PrintFunc`, `ir.Verify`, `constFold`/`foldTest`, codegen's function emitter, the interpreter's `compile`, and the interpreter's call path.
- **Risk.** Each edit adds kinds 1–4 to one `case` arm and leaves the kind-0 path unchanged. Expect LOW or MEDIUM.
- **On HIGH or CRITICAL** for any symbol, stop and report.
- **On UNKNOWN**, confirm with `git grep -n "<symbol>(" -- internal/wasbas/ir internal/wasbas/opt internal/wasbas/codegen internal/wasbas/interp` and continue.

- [ ] **Step 2: Write the failing test**

File: `internal/wasbas/interp/narrow_test.go`
```go
package interp

import (
	"strings"
	"testing"

	"aurago/internal/wasbas/codegen"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/opt"
	"aurago/internal/wasbas/resume"
	"aurago/internal/wasbas/wasm"
)

// narrowModule builds three functions over the small narrow kinds (P4b section
// 7.1): chk(x) runs check.narrow.s16 on its i32 parameter, fold checks the
// constants 1000 and 40000 as s16, and tst(x) returns test.narrow.u8 x.
func narrowModule() (m *ir.Module, chk, tst *ir.Func) {
	m = newModule()
	chk = checkFunc(m, func(b *ir.Block, p []*ir.Value, s *ir.Value) {
		b.NewValue(ir.OpCheckNarrow, ir.Void, p[0], s).AuxInt = int64(ir.NarrowS16)
	}, ir.I32)
	b := m.NewFunc("fold", ir.FuncUser, nil, nil).Entry()
	s := k32(b, 0)
	b.NewValue(ir.OpCheckNarrow, ir.Void, k32(b, 1000), s).AuxInt = int64(ir.NarrowS16)
	b.NewValue(ir.OpCheckNarrow, ir.Void, k32(b, 40000), s).AuxInt = int64(ir.NarrowS16)
	b.SetReturn()
	tst = m.NewFunc("tst", ir.FuncUser, []ir.Type{ir.I32}, []ir.Type{ir.I32})
	tb := tst.Entry()
	r := tb.NewValue(ir.OpTestNarrow, ir.I32, tb.Params[0])
	r.AuxInt = int64(ir.NarrowU8)
	tb.SetReturn(r)
	return m, chk, tst
}

// TestNarrowKinds is the C1 test (P4b section 12). At L0 check.narrow.s16 raises
// 6 for 40000 and passes -32768, and test.narrow.u8 flags 256 and -1. The
// printer shows the kind, constfold drops only the in-range constant check, and
// the optimized module lowers to L2 and emits wasm that validates.
func TestNarrowKinds(t *testing.T) {
	m, chk, tst := narrowModule()
	if sig := callStop(t, m, chk, Options{}, int64(40000)); sig.err.Number != 6 {
		t.Errorf("check.narrow.s16(40000) raised %d, want 6", sig.err.Number)
	}
	callOK(t, m, chk, int64(-32768))
	for x, want := range map[int64]int64{255: 0, 256: 1, -1: 1} {
		if got := callOK(t, m, tst, x)[0].(int64); got != want {
			t.Errorf("test.narrow.u8(%d) = %d, want %d", x, got, want)
		}
	}
	if n := strings.Count(ir.Print(m), "check.narrow.s16 "); n != 3 {
		t.Fatalf("before opt: %d check.narrow.s16, want 3", n)
	}
	if err := opt.Run(m, opt.DefaultOptions()); err != nil {
		t.Fatal(err)
	}
	text := ir.Print(m)
	if n := strings.Count(text, "check.narrow.s16 "); n != 2 || !strings.Contains(text, "test.narrow.u8 ") {
		t.Fatalf("after opt: %d check.narrow.s16, want 2 (1000 folded, 40000 kept):\n%s", n, text)
	}
	if err := resume.Lower(m, resume.Options{Profile: ir.ProfileRelease}); err != nil {
		t.Fatal(err)
	}
	out, err := codegen.Emit(m, codegen.Options{Profile: ir.ProfileRelease})
	if err != nil {
		t.Fatalf("Emit: %v", err)
	}
	if err := wasm.Validate(out.Wasm); err != nil {
		t.Fatalf("Validate: %v", err)
	}
}
```

- [ ] **Step 3: Run it and see it fail**

```bash
go test ./internal/wasbas/interp/ -run '(?i)(TestNarrowKinds)' -count=1
```
Expected: `FAIL aurago/internal/wasbas/interp [build failed]`, with `undefined: ir.NarrowS16` and `undefined: ir.NarrowU8`.

- [ ] **Step 4: Add `NarrowKind` to the IR**

Edit: `internal/wasbas/ir/ops.go`
Old:
```go
import "fmt"
```
New:
```go
import (
	"fmt"
	"math"
)
```

Edit: `internal/wasbas/ir/ops.go`
Old:
```go
	case ArithAbs:
		return "abs"
	}
	return fmt.Sprintf("arith(%d)", int64(k))
}
```
New:
```go
	case ArithAbs:
		return "abs"
	}
	return fmt.Sprintf("arith(%d)", int64(k))
}

// NarrowKind is the AuxInt of OpCheckNarrow and OpTestNarrow (P4b section 7.1).
// NarrowI32 checks an I64 operand against the int32 range; the small kinds check
// an I32 operand against their own range. The check yields no value: the
// operand itself is the narrowed value (kind 0 is still followed by OpWrap).
type NarrowKind int64

const (
	NarrowI32 NarrowKind = 0
	NarrowS8  NarrowKind = 1
	NarrowU8  NarrowKind = 2
	NarrowS16 NarrowKind = 3
	NarrowU16 NarrowKind = 4
)

// String returns the printer suffix: "" for NarrowI32, else "s8", "u8", "s16"
// or "u16".
func (k NarrowKind) String() string {
	switch k {
	case NarrowI32:
		return ""
	case NarrowS8:
		return "s8"
	case NarrowU8:
		return "u8"
	case NarrowS16:
		return "s16"
	case NarrowU16:
		return "u16"
	}
	return fmt.Sprintf("narrow(%d)", int64(k))
}

// Valid reports whether k is one of the five kinds.
func (k NarrowKind) Valid() bool { return k >= NarrowI32 && k <= NarrowU16 }

// Operand is the operand type of the check: I64 for NarrowI32, I32 otherwise.
func (k NarrowKind) Operand() Type {
	if k == NarrowI32 {
		return I64
	}
	return I32
}

// Range returns the inclusive bounds of the kind. An invalid kind gives the
// int32 range; the verifier rejects it anyway.
func (k NarrowKind) Range() (lo, hi int64) {
	switch k {
	case NarrowS8:
		return -128, 127
	case NarrowU8:
		return 0, 255
	case NarrowS16:
		return -32768, 32767
	case NarrowU16:
		return 0, 65535
	}
	return math.MinInt32, math.MaxInt32
}
```

- [ ] **Step 5: Print the kind**

Edit: `internal/wasbas/ir/print.go`
Old:
```go
	case OpCheckF2I:
		return "check.f2i." + Type{Kind: Kind(v.AuxInt)}.String() + " " + args
	case OpRefCast:
```
New:
```go
	case OpCheckF2I:
		return "check.f2i." + Type{Kind: Kind(v.AuxInt)}.String() + " " + args
	case OpCheckNarrow, OpTestNarrow:
		// Kind 0 falls through to the plain form below, as before P4b.
		if k := NarrowKind(v.AuxInt); k != NarrowI32 {
			return v.Op.String() + "." + k.String() + " " + args
		}
	case OpRefCast:
```

- [ ] **Step 6: Verify the operand by kind**

Edit: `internal/wasbas/ir/verify.go`
Old:
```go
	case OpCheckNarrow:
		v.want(x, 2)
		v.arg(x, 0, I64)
		v.arg(x, 1, I32)
		v.result(x, Void)
```
New:
```go
	case OpCheckNarrow:
		v.want(x, 2)
		v.narrowKind(x)
		v.arg(x, 1, I32)
		v.result(x, Void)
```

Edit: `internal/wasbas/ir/verify_refs.go`
Old:
```go
	case OpTestNarrow:
		v.want(x, 1)
		v.arg(x, 0, I64)
		v.result(x, I32)
	default:
		return false
	}
	return true
}
```
New:
```go
	case OpTestNarrow:
		v.want(x, 1)
		v.narrowKind(x)
		v.result(x, I32)
	default:
		return false
	}
	return true
}

// narrowKind checks the AuxInt of check.narrow and test.narrow and the operand
// type it implies (P4b section 7.1).
func (v *verifier) narrowKind(x *Value) {
	k := NarrowKind(x.AuxInt)
	v.check(x, k.Valid(), "unknown narrow kind")
	v.arg(x, 0, k.Operand())
}
```

- [ ] **Step 7: Fold an in-range constant of any kind**

Edit: `internal/wasbas/opt/constfold.go`
Old:
```go
	case ir.OpCheckNarrow:
		return isConst(a[0]) && a[0].AuxInt == int64(int32(a[0].AuxInt))
```
New:
```go
	case ir.OpCheckNarrow:
		lo, hi := ir.NarrowKind(v.AuxInt).Range()
		return isConst(a[0]) && a[0].AuxInt >= lo && a[0].AuxInt <= hi
```

`foldTest` (`opt/tests.go`) already passes the test op's AuxInt to `passes`, so `test.narrow` folds the same way.

- [ ] **Step 8: Emit the range compare for every kind**

File: `internal/wasbas/codegen/narrow.go`
```go
package codegen

import (
	"math"

	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/wasm"
)

// narrowCond pushes the i32 condition of check.narrow and test.narrow (P4b
// section 7.1): 1 exactly when the operand lies outside the range of the
// narrow kind in AuxInt. Kind 0 compares the i64 operand with the int32 range
// exactly as before P4b. The small kinds bias the i32 operand by -lo so that
// one unsigned compare covers both ends: x-lo >u hi-lo.
func (fc *fctx) narrowCond(v *ir.Value) {
	a := &fc.a
	x := v.Args[0]
	k := ir.NarrowKind(v.AuxInt)
	if k == ir.NarrowI32 {
		fc.get(x)
		a.I64Const(math.MinInt32)
		a.Op(wasm.OpI64LtS)
		fc.get(x)
		a.I64Const(math.MaxInt32)
		a.Op(wasm.OpI64GtS)
		a.Op(wasm.OpI32Or)
		return
	}
	lo, hi := k.Range()
	fc.get(x)
	if lo != 0 {
		a.I32Const(int32(-lo))
		a.Op(wasm.OpI32Add)
	}
	a.I32Const(int32(hi - lo))
	a.Op(wasm.OpI32GtU)
}
```

Edit: `internal/wasbas/codegen/select.go`
Old:
```go
	case ir.OpCheckNarrow:
		fc.get(v.Args[0])
		a.I64Const(math.MinInt32)
		a.Op(wasm.OpI64LtS)
		fc.get(v.Args[0])
		a.I64Const(math.MaxInt32)
		a.Op(wasm.OpI64GtS)
		a.Op(wasm.OpI32Or)
		fc.raiseIf(6, v.Args[1])
```
New:
```go
	case ir.OpCheckNarrow:
		fc.narrowCond(v)
		fc.raiseIf(6, v.Args[1])
```

`select.go` still uses `math` in `minInt` and its other cases, so its imports stay.

Edit: `internal/wasbas/codegen/refs.go`
Old:
```go
import (
	"math"

	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/wasm"
)
```
New:
```go
import (
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/wasm"
)
```

Edit: `internal/wasbas/codegen/refs.go`
Old:
```go
	case ir.OpTestNarrow:
		fc.get(v.Args[0])
		a.I64Const(math.MinInt32)
		a.Op(wasm.OpI64LtS)
		fc.get(v.Args[0])
		a.I64Const(math.MaxInt32)
		a.Op(wasm.OpI64GtS)
		a.Op(wasm.OpI32Or)
	}
}
```
New:
```go
	case ir.OpTestNarrow:
		fc.narrowCond(v)
	}
}
```

- [ ] **Step 9: Run the kind in the interpreter**

Edit: `internal/wasbas/interp/compile.go`
Old:
```go
	case ir.OpCheckNarrow:
		return instr{op: opCheckNarrow, a: a(0), c: a(1)}, nil
```
New:
```go
	case ir.OpCheckNarrow:
		return instr{op: opCheckNarrow, a: a(0), c: a(1), e: int32(v.AuxInt)}, nil
```

Edit: `internal/wasbas/interp/exec.go`
Old:
```go
		case opCheckNarrow:
			if !fits32(I[in.a]) {
				it.raise(6, int(I[in.c]))
			}
```
New:
```go
		case opCheckNarrow:
			if !narrowFits(in.e, I[in.a]) {
				it.raise(6, int(I[in.c]))
			}
```

Edit: `internal/wasbas/interp/refs.go`
Old:
```go
	in := instr{op: opTest, a: arg(0), d: d, imm: int64(testCheck(chk, v))}
```
New:
```go
	in := instr{op: opTest, a: arg(0), d: d, e: int32(v.AuxInt), imm: int64(testCheck(chk, v))}
```

Edit: `internal/wasbas/interp/refs.go`
Old:
```go
	case opCheckNarrow:
		return !fits32(I[in.a])
	}
	return false
}
```
New:
```go
	case opCheckNarrow:
		return !narrowFits(in.e, I[in.a])
	}
	return false
}

// narrowFits reports whether x lies in the range of narrow kind k (P4b section
// 7.1). I32 registers hold sign-extended values, so one compare serves every
// kind; kind 0 is the int32 range, as fits32.
func narrowFits(k int32, x int64) bool {
	lo, hi := ir.NarrowKind(k).Range()
	return x >= lo && x <= hi
}
```

`in.e` is unused by every other test op, so `refOp` can always set it. `fits32` keeps its other callers (the overflow checks).

- [ ] **Step 10: Run the test and the four package suites, and see them pass**

```bash
go test ./internal/wasbas/interp/ -run '(?i)(TestNarrowKinds)' -count=1
```
Expected: `ok  aurago/internal/wasbas/interp`.

```bash
go test ./internal/wasbas/ir/ ./internal/wasbas/opt/ ./internal/wasbas/codegen/ ./internal/wasbas/interp/ -count=1
```
Expected: four `ok` lines. Kind 0 is unchanged, so `TestOverflowAndConversionChecks`, the codegen all-ops module and the op-table pin pass as before.

```bash
gofmt -l internal/wasbas/ir internal/wasbas/opt internal/wasbas/codegen internal/wasbas/interp
```
Expected: no output.

- [ ] **Step 11: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): IR narrow kinds for the small integer types (P4b C1)" -- internal/wasbas/ir/ops.go internal/wasbas/ir/print.go internal/wasbas/ir/verify.go internal/wasbas/ir/verify_refs.go internal/wasbas/opt/constfold.go internal/wasbas/codegen/narrow.go internal/wasbas/codegen/select.go internal/wasbas/codegen/refs.go internal/wasbas/interp/compile.go internal/wasbas/interp/exec.go internal/wasbas/interp/refs.go internal/wasbas/interp/narrow_test.go
```
Expected:
- `detect-changes` lists only the symbols edited above, and its result is neither `partial` nor `truncated`. If it is, re-run it.
- The commit holds exactly these 12 paths.

### Task C2: Small-int and fixed-string lowering, Option Base, QB comparisons

**Files:**
- Create:
  - `internal/wasbas/lower/small.go`: small-int arithmetic, wrapping and checks, conversions, QB result types, `baseOf`, `qbAt`
  - `internal/wasbas/lower/fixedstr.go`: `STRING * n` padding, defaults and conversions
  - `internal/wasbas/lower/qb_numtext.go`: `qbNumText`, the number text of a QB PRINT/WRITE item (Part E1 replaces its body)
  - `internal/wasbas/rtlib/qbstr.go`: `rt_str_fix`
  - `internal/wasbas/testdata/conformance/num_small_{wrap,convert,promote,checked}.{bas,out}`
  - `internal/wasbas/testdata/conformance/qb_int_{suffixes,overflow,single,compare,fixed_str,option_base}.{bas,out}`
  - `internal/wasbas/testdata/ir/qb_small.bas`, `.l0.ir`, `.l1.ir`
- Modify:
  - `internal/wasbas/lower/lower.go`: `irType`
  - `internal/wasbas/lower/expr.go`: `natural`, `unary`, `binary`, `convert`, `toStr`, `builtinCall`
  - `internal/wasbas/lower/ssa.go`: `zero`, `constVal`
  - `internal/wasbas/lower/stmt.go`: `printValue`
  - `internal/wasbas/lower/io.go`: `input`, `lineInput`, `readStmt`
  - `internal/wasbas/lower/control.go`: `forStmt`
  - `internal/wasbas/lower/arrays.go`: `bounds`, `dimArray`, `redim`
- Test:
  - the conformance subset;
  - the corpus lint;
  - `go test ./internal/wasbas/lower/ ./internal/wasbas/rtlib/`;
  - `TestIRGoldens/qb_small`;
  - `npm run test:wasbas`.

**Minimal tests (P4b-1, §12 C2):** exactly the §12 set.
- **4 `num_small_*` programs (modern):**
  - `num_small_wrap`: unchecked wrapping of + − * Not and unary − for all four kinds;
  - `num_small_convert`: CByte…CUShort rounding, free widening, error 6;
  - `num_small_promote`: mixed promotion, `\` and `Mod`, comparisons, a Byte FOR counter;
  - `num_small_checked`: error 6 under `Option Checked On`.
- **6 `qb_int_*` programs:** `suffixes` (suffixes and DEFINT), `overflow` (error 6), `single` (`/`, `^` and literals), `compare` (-1/0), `fixed_str`, `option_base`.
- **IR golden `qb_small`.**

No other test is added.

**Constraints for the programs:**
- **Banned words.** B3 binds CLS, COLOR, LOCATE, SLEEP, STRING$ and INPUT$ to `qb.bas`, which only C4 creates. So C2's QB programs do not use them (they would be WB9001).
- **Trailing spaces.** A QB PRINT of a number now ends in a space (CR-C8). Every QB print line that ends in a number gets a final `"|"`, so no `.out` line ends in a space.
- **Number text.** The `.out` files show the modern number text. E1 (coordinator decision on CR-C8) turns it into QBasic text and regenerates the affected QB `.out` files.

**Contract amendments made by this task** (repeated in the Self-review):
- `qbAt` lives in `lower/small.go`, not in `qb_redirect.go`, because C2 already needs it.
- The new file `lower/qb_numtext.go` holds `(fs) qbNumText(v *ir.Value, t types.Type) *ir.Value`. It is the single number-to-text step of a QB PRINT item (C2) and a WRITE item (C3). It returns the text without the sign space and without the trailing space. Today it calls the modern `toStr`. **E1 replaces its body** with QBasic number text.
- **CR-C2's sentence "no C task needs `npm run test:wasbas`" is withdrawn.** `scripts/test-wasbas.mjs` runs every conformance case as wasm under Node. C2 runs it once (the first wasm use of `check.narrow.<kind>`), and C4 runs it once more at the end of batch 4.

**Design notes the steps rely on:**
- **Small values are canonical i32.** SByte and Short are sign-extended, Byte and UShort are zero-extended. Comparisons, `And`/`Or`/`Xor`, `\` and `Mod` therefore work on them unchanged.
  - Add, Sub, Mul, Neg and `\` go through `fitSmall`: checked mode emits `check.narrow.<kind>`, unchecked mode wraps.
  - `Not`, `Eqv` and `Imp` always wrap.
  - UShort × UShort can leave i32, but the wrapped i32 is then negative, so the U16 check still raises. The low 16 bits are right for the unchecked wrap.
- **Conversions into a small kind are always checked** (§7.2): Long through Integer (`check.narrow`, `wrap`), floats through `f2i`, then `check.narrow.<kind>`.
- **`Abs` gets no small hook.** The builtin overloads take Integer/Long/Single/Double, so a small argument arrives widened.
- **Fixed strings.** Every store already ends in `convert(v, t, lv.t)`, so `convertFixed` pads assignment, initializer and ByRef copy-out. INPUT, LINE INPUT and READ now store through `convert` as well.
- **QB comparisons** lower as before (i32 -1/0). `binaryResult` relabels them Short, so sema's `Convert` from Short applies. `^` in QB is converted to the Single that sema recorded.

- [ ] **Step 1: Impact checks for every edited function**

```bash
for s in irType natural unary binary convert toStr builtinCall zero constVal printValue input lineInput readStmt forStmt bounds dimArray redim; do
  echo "== $s"
  node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "$s" --direction upstream --repo .
done
```
Expected:
- **Where the symbols resolve.** Every symbol is the `lower` package method or function: `(*lowerer).irType`, and `(*fnState).natural` … `(*fnState).redim`. The names are generic (`convert`, `zero`, `input`, `bounds`), so take the one in `internal/wasbas/lower/`.
- **Callers.** They lie inside `internal/wasbas/lower`. Upstream are `lower.Program`/`ProgramContext`, and from there the compiler, service and tests.
- **Risk.**
  - The edits only add cases for kinds that no existing program produces: the small kinds, FixedString, QB files.
  - `binaryResult` and `printValue` leave modern files unchanged.
  - `intDivType` gives the old types for Integer/Long.
- **On HIGH or CRITICAL** for any symbol (likely candidates are the hubs `irType` and `convert`), stop and report.
- **On UNKNOWN**, confirm with `git grep -n "<symbol>(" -- internal/wasbas/lower` and continue.

- [ ] **Step 2: Write the failing conformance programs and the IR golden program**

File: `internal/wasbas/testdata/conformance/num_small_wrap.bas`
```basic
' num_small_wrap: Byte, SByte, Short and UShort arithmetic wraps while Option Checked is off
Dim a As Byte = 200
Dim b As Byte = 100
Print a + b
Print b - a
Print a * b
Print Not a
Dim s As SByte = 100
Print s + s
Dim m As SByte = -128
Print -m
Dim h As Short = 32767
Print h + CShort(1)
Dim u As UShort = 0
Print u - CUShort(1)
```

File: `internal/wasbas/testdata/conformance/num_small_wrap.out`
```text
 44
 156
 32
 55
-56
-128
-32768
 65535
```
Where the values come from:
- 300 mod 256 = 44, and −100 + 256 = 156;
- 20000 = 78·256 + 32;
- Not 200 = −201, and −201 + 256 = 55;
- 200 − 256 = −56;
- −(−128) wraps to −128;
- 32768 wraps to −32768;
- −1 wraps to 65535.

File: `internal/wasbas/testdata/conformance/num_small_convert.bas`
```basic
' num_small_convert: CByte..CUShort round half to even, widen freely and raise 6 out of range
' expect-error: 6 @ 13
Dim n As Integer = 255
Dim b As Byte = CByte(n)
Print b
Print CSByte(-128.4); CShort(2.5); CShort(3.5)
Print CUShort(65535.4)
Dim l As Long = b
Dim d As Double = b
Print l + 1; d / 2
Dim k As Integer = CByte(7) * 1000
Print k
Print CByte(n + 1)
```

File: `internal/wasbas/testdata/conformance/num_small_convert.out`
```text
 255
-128 2 4
 65535
 256 127.5
 7000
```

File: `internal/wasbas/testdata/conformance/num_small_promote.bas`
```basic
' num_small_promote: mixed small kinds promote to the narrowest common kind; \, Mod, comparisons and For use it
Dim b As Byte = 250
Dim s As SByte = -5
Dim h As Short = 1000
Dim u As UShort = 60000
Print b + s
Print h \ CShort(7); h Mod CShort(7)
Print u \ CUShort(7); u Mod CUShort(7)
Print b > s
Print u > h
Dim t As Integer = 0
Dim i As Byte
For i = 250 To 254
    t += i
Next
Print t; i
```

File: `internal/wasbas/testdata/conformance/num_small_promote.out`
```text
 245
 142 6
 8571 3
True
True
 1260 255
```
Where the values come from:
- Byte + SByte is Short: 245;
- 1000 = 142·7 + 6, and 60000 = 8571·7 + 3;
- UShort vs Short compares as Integer;
- 250 + … + 254 = 1260, and the counter ends at 255 (wrapped, unchecked).

File: `internal/wasbas/testdata/conformance/num_small_checked.bas`
```basic
' num_small_checked: under Option Checked On small-kind arithmetic raises error 6
' expect-error: 6 @ 9
Option Checked On
Dim a As Byte = 200
Dim b As Byte = 55
Print a + b
Dim h As Short = -32768
Print h + CShort(1)
Print a + b + CByte(1)
Print "never"
```

File: `internal/wasbas/testdata/conformance/num_small_checked.out`
```text
 255
-32767
```

File: `internal/wasbas/testdata/conformance/qb_int_suffixes.bas`
```basic
'$DIALECT: QB
' qb_int_suffixes: suffixes and DEFINT pick the type; INTEGER is Short and LONG is Integer
DEFINT I-K
a% = 32767
b& = 100000
c! = 1 / 3
d# = 1 / 3#
e$ = "text"
i = 7
PRINT a%; b&; i; "|"
PRINT c!; "|"
PRINT d#; "|"
PRINT e$; LEN(e$); "|"
DIM x AS INTEGER, y AS LONG
x = -32768
y = 2147483647
PRINT x; y; "|"
```

File: `internal/wasbas/testdata/conformance/qb_int_suffixes.out`
```text
 32767  100000  7 |
 0.33333334 |
 0.3333333333333333 |
text 4 |
-32768  2147483647 |
```
Notes on the expected text:
- A number prints as sign space, text, trailing space. Strings print as they are.
- `float32(1/3)` = 0.3333333432…. Seven digits (0.3333333) do not round-trip in `FormatSingle`; eight (0.33333334) do.

File: `internal/wasbas/testdata/conformance/qb_int_overflow.bas`
```basic
'$DIALECT: QB
' qb_int_overflow: INTEGER arithmetic is checked in QB programs; 32767 + 1 raises error 6
' expect-error: 6 @ 7
a% = 32766
a% = a% + 1
PRINT a%; "|"
a% = a% + 1
PRINT "never"
```

File: `internal/wasbas/testdata/conformance/qb_int_overflow.out`
```text
 32767 |
```

File: `internal/wasbas/testdata/conformance/qb_int_single.bas`
```basic
'$DIALECT: QB
' qb_int_single: / and ^ give SINGLE, a 9-digit literal is DOUBLE, # makes DOUBLE
PRINT 10 / 4; 1 / 8; "|"
PRINT 1 / 3; "|"
PRINT 1# / 3; "|"
PRINT 2 ^ 0.5; "|"
x = 3.14159265
y# = 3.14159265
PRINT x; y#; "|"
z = 1.5 * 2
PRINT z; "|"
```

File: `internal/wasbas/testdata/conformance/qb_int_single.out`
```text
 2.5  0.125 |
 0.33333334 |
 0.3333333333333333 |
 1.4142135 |
 3.1415927  3.14159265 |
 3 |
```
Notes on the expected text:
- **√2:** the float32 value is 1.4142135381…. 1.414214 rounds to the next float32, and 1.4142135 round-trips.
- **π:** the float32 value is 3.1415927410…. 3.141593 lies past the midpoint to the next float32, and 3.1415927 round-trips.
- **`y#`:** a Double prints its shortest text.

File: `internal/wasbas/testdata/conformance/qb_int_compare.bas`
```basic
'$DIALECT: QB
' qb_int_compare: comparisons give INTEGER -1 or 0, which mix with arithmetic and NOT
a = 5: b = 3
PRINT a > b; a < b; "|"
c% = (a > b) * 2
PRINT c%; (a = 5) + (b = 3); "|"
IF a > b THEN PRINT "yes"
t% = NOT (a > b)
PRINT t%; NOT 0; "|"
```

File: `internal/wasbas/testdata/conformance/qb_int_compare.out`
```text
-1  0 |
-2 -2 |
yes
 0 -1 |
```

File: `internal/wasbas/testdata/conformance/qb_int_fixed_str.bas`
```basic
'$DIALECT: QB
' qb_int_fixed_str: STRING * n pads and cuts on every store: variables, arrays, TYPE fields and READ
TYPE Rec
    nm AS STRING * 4
    n AS INTEGER
END TYPE
DIM s AS STRING * 5
PRINT "["; s; "]"
s = "ab"
PRINT "["; s; "]"; LEN(s); "|"
s = "abcdefg"
PRINT "["; s; "]"
DIM r AS Rec
r.nm = "xy"
PRINT "["; r.nm; "]"
DIM a(2) AS STRING * 3
a(1) = "toolong"
PRINT "["; a(1); "]["; a(2); "]"
t$ = s + "!"
PRINT t$
READ s
PRINT "["; s; "]"
DATA "hi"
```

File: `internal/wasbas/testdata/conformance/qb_int_fixed_str.out`
```text
[     ]
[ab   ] 5 |
[abcde]
[xy  ]
[too][   ]
abcde!
[hi   ]
```

File: `internal/wasbas/testdata/conformance/qb_int_option_base.bas`
```basic
'$DIALECT: QB
' qb_int_option_base: OPTION BASE 1 is the default lower bound of DIM and REDIM
' expect-error: 9 @ 14
OPTION BASE 1
DIM a(3) AS INTEGER
PRINT LBOUND(a); UBOUND(a); "|"
a(1) = 10: a(3) = 30
PRINT a(1) + a(3); "|"
REDIM b(2, 4) AS LONG
PRINT LBOUND(b, 1); LBOUND(b, 2); UBOUND(b, 2); "|"
DIM c(0 TO 2) AS INTEGER
PRINT LBOUND(c); "|"
PRINT "a(0):"
PRINT a(0)
```

File: `internal/wasbas/testdata/conformance/qb_int_option_base.out`
```text
 1  3 |
 40 |
 1  1  4 |
 0 |
a(0):
```

File: `internal/wasbas/testdata/ir/qb_small.bas`
```basic
'$DIALECT: QB
DEFINT A-Z
DIM s AS STRING * 3
FOR i = 1 TO 2
    b = i * 300 + 1
NEXT
s = "x"
PRINT b; i > b; s; "|"
```
It prints ` 601  0 x  |`. The loop keeps `i * 300 + 1` non-constant, so the `check.narrow.s16` checks survive into L1.

- [ ] **Step 3: Run them and see them fail**

```bash
go test ./internal/wasbas/conformance -run 'TestConformance/cases/(qb_|num_small_)' -count=1
```
Expected: FAIL. Every new case reports `compile failed` with WB9001: either `type Byte has no IR form` (or Short, SByte, UShort, `String * 5`), or `cannot convert Short to Single`.

```bash
go test ./internal/wasbas/lower/ -run '(?i)(TestIRGoldens)/(qb_small)' -count=1
```
Expected: FAIL with `lower: … WB9001 … type Short has no IR form`.

- [ ] **Step 4: Add `rt_str_fix`**

File: `internal/wasbas/rtlib/qbstr.go`
```go
package rtlib

// QB string helpers (P4b section 7.5).

func init() {
	register("rt_str_fix", "si>s", buildStrFix)
}

// buildStrFix is every store into a STRING * n location: the first n units of
// s, padded with spaces to exactly n (CR-B7).
func buildStrFix(g *fn) {
	s, n := g.p(0), g.p(1)
	r := g.snew(n, g.i32(32))
	g.scopy(r, g.i32(0), s, g.i32(0), g.min(g.slen(s), n))
	g.ret(r)
}
```

- [ ] **Step 5: Add the small-kind, fixed-string and number-text helpers**

File: `internal/wasbas/lower/small.go`
```go
package lower

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/types"
)

// This file lowers the small integer kinds Byte, SByte, Short and UShort and the
// QB typing rules that reach lowering (P4b section 7.2). A small value lives in
// an i32 and always lies inside its range (SByte and Short sign-extended, Byte
// and UShort zero-extended), so comparisons, And/Or/Xor, \ and Mod need no
// fix-up. Add, Sub, Mul, Neg and \ are done in i32 and brought back with
// fitSmall; conversions into a small kind are always checked.

// qbAt reports whether n lies in a QB file (B.4: the dialect of a node).
func (l *lowerer) qbAt(n ast.Node) bool { return l.prog.QBFiles[n.Span().Start.File] }

// narrowKindOf is the IR narrow kind of a small type; types.NarrowKind uses the
// same numbers (B.1, P4b section 7.1).
func narrowKindOf(t types.Type) ir.NarrowKind { return ir.NarrowKind(types.NarrowKind(t)) }

// fitSmall brings the i32 result of small arithmetic back into t: checked mode
// raises error 6 outside the range, unchecked mode wraps.
func (fs *fnState) fitSmall(x *ir.Value, t types.Type) *ir.Value {
	if fs.l.checked {
		return fs.checkSmall(x, t)
	}
	return fs.wrapSmall(x, t)
}

// checkSmall raises error 6 unless x lies in the range of t, in either mode,
// and returns x: the check yields no value of its own.
func (fs *fnState) checkSmall(x *ir.Value, t types.Type) *ir.Value {
	fs.checkOp(ir.OpCheckNarrow, int64(narrowKindOf(t)), x)
	return x
}

// wrapSmall keeps the low bits of x as a value of t: masked for Byte and
// UShort, sign-extended for SByte and Short.
func (fs *fnState) wrapSmall(x *ir.Value, t types.Type) *ir.Value {
	switch t.Kind() {
	case types.Byte:
		return fs.v(ir.OpAnd, ir.I32, x, fs.i32(0xFF))
	case types.UShort:
		return fs.v(ir.OpAnd, ir.I32, x, fs.i32(0xFFFF))
	}
	n := int64(16)
	if t.Kind() == types.SByte {
		n = 24
	}
	sh := fs.i32(n)
	return fs.v(ir.OpShrS, ir.I32, fs.v(ir.OpShl, ir.I32, x, sh), sh)
}

// convertSmall converts to or from a small kind and reports false when neither
// type is small. A small value converts onward like an Integer. Widening
// between small kinds is a no-op; every other conversion into a small kind is
// checked (error 6) whatever Option Checked says, after the usual conversion
// to Integer (f2i rounds half to even).
func (fs *fnState) convertSmall(v *ir.Value, from, to types.Type) (*ir.Value, bool) {
	fromSmall, toSmall := types.IsSmallInt(from), types.IsSmallInt(to)
	switch {
	case toSmall && fromSmall && types.Widens(from, to):
		return v, true
	case toSmall && fromSmall:
		return fs.checkSmall(v, to), true
	case toSmall:
		return fs.checkSmall(fs.convert(v, from, types.TInteger), to), true
	case fromSmall:
		return fs.convert(v, types.TInteger, to), true
	}
	return nil, false
}

// intDivType is the type of \ and Mod: types.Promote of two integer kinds
// (CR-B14, so Short \ Short is Short), Long otherwise, as before P4b.
func intDivType(at, bt types.Type) types.Type {
	if types.IsInteger(at) && types.IsInteger(bt) {
		return types.Promote(at, bt)
	}
	return types.TLong
}

// binaryResult gives a binary expression of a QB file the type sema recorded
// where QB differs from the shared lowering (P4b-8): a comparison is a Short
// -1/0 (the same i32), and ^ is a Single. Modern files keep the lowered type.
func (fs *fnState) binaryResult(e *ast.BinaryExpr, v *ir.Value, t types.Type) (*ir.Value, types.Type) {
	want := fs.l.info.Types[e]
	if want == nil || types.Identical(want, t) || !fs.l.qbAt(e) {
		return v, t
	}
	switch {
	case t.Kind() == types.Boolean && want.Kind() == types.Short:
		return v, want
	case t.Kind() == types.Double && want.Kind() == types.Single:
		return fs.convert(v, t, want), want
	}
	return v, t
}

// baseOf is the lower bound of an array dimension written without one: the
// Symbol.Base of the array (OPTION BASE, P4b-12), or 0 for a class member.
func (fs *fnState) baseOf(id *ast.Ident) int64 {
	if fs.l.info.Members[id] != nil {
		return 0
	}
	return int64(fs.symOf(id).Base)
}
```

File: `internal/wasbas/lower/fixedstr.go`
```go
package lower

import (
	"strings"

	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/types"
)

// Fixed-length strings (STRING * n, CR-B7). A fixed string holds an ordinary
// string of exactly n units. Reading one is a no-op; every store converts the
// value to the destination's declared type, and that conversion pads or cuts.

// isStrKind reports String or FixedString.
func isStrKind(t types.Type) bool {
	k := t.Kind()
	return k == types.String || k == types.FixedString
}

// spaces is the default value of a STRING * n: n spaces.
func spaces(n int) string { return strings.Repeat(" ", n) }

// padFixed cuts s to n units or pads it with spaces (rt_str_fix).
func (fs *fnState) padFixed(s *ir.Value, n int) *ir.Value {
	return fs.rt("rt_str_fix", s, fs.i32(int64(n)))
}

// convertFixed converts to or from a fixed string and reports false when
// neither type is one.
func (fs *fnState) convertFixed(v *ir.Value, from, to types.Type) (*ir.Value, bool) {
	if ft, ok := to.(*types.FixedStringType); ok {
		if !isStrKind(from) {
			panic(internalf("cannot convert %s to %s", from, to))
		}
		return fs.padFixed(v, ft.N), true
	}
	if from.Kind() == types.FixedString {
		return fs.convert(v, types.TString, to), true
	}
	return nil, false
}
```

File: `internal/wasbas/lower/qb_numtext.go`
```go
package lower

import (
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/types"
)

// qbNumText is the text of a number that a QB PRINT or WRITE item shows,
// without the sign space and without the trailing space (CR-C8). It is the
// only number-to-text step of QB output: P4b keeps the modern text, and Part
// E1 replaces this body with QBasic's number text.
func (fs *fnState) qbNumText(v *ir.Value, t types.Type) *ir.Value {
	return fs.toStr(v, t)
}
```

- [ ] **Step 6: Map the new kinds in `irType`, `zero` and `constVal`**

Edit: `internal/wasbas/lower/lower.go`
Old:
```go
	case types.Integer, types.Boolean, types.Enum:
		return ir.I32
```
New:
```go
	case types.Integer, types.Boolean, types.Enum, types.Byte, types.SByte, types.Short, types.UShort:
		return ir.I32
```

Edit: `internal/wasbas/lower/lower.go`
Old:
```go
	case types.String:
		return ir.Ref(l.str)
```
New:
```go
	case types.String, types.FixedString:
		return ir.Ref(l.str)
```

Edit: `internal/wasbas/lower/ssa.go`
Old:
```go
	case types.String:
		return fs.strConst("")
```
New:
```go
	case types.String:
		return fs.strConst("")
	case types.FixedString:
		return fs.strConst(spaces(t.(*types.FixedStringType).N))
```

Edit: `internal/wasbas/lower/ssa.go`
Old:
```go
	case types.Integer, types.Boolean, types.Enum:
		return fs.i32(c.I)
```
New:
```go
	case types.Integer, types.Boolean, types.Enum, types.Byte, types.SByte, types.Short, types.UShort:
		return fs.i32(c.I)
```

- [ ] **Step 7: Hook the expression lowering**

Edit: `internal/wasbas/lower/expr.go`
Old:
```go
		a, at := fs.exprT(e.X)
		b, bt := fs.exprT(e.Y)
		return fs.binary(e.Op, a, at, b, bt)
```
New:
```go
		a, at := fs.exprT(e.X)
		b, bt := fs.exprT(e.Y)
		v, t := fs.binary(e.Op, a, at, b, bt)
		return fs.binaryResult(e, v, t)
```

Edit: `internal/wasbas/lower/expr.go`
Old:
```go
func (fs *fnState) unary(e *ast.UnaryExpr) (*ir.Value, types.Type) {
	v, t := fs.exprT(e.X)
	it := fs.l.irType(t)
	switch e.Op {
	case ast.UnaryPlus:
		return v, t
	case ast.UnaryNeg:
		if it.IsInt() && fs.l.checked {
			fs.check(ir.ArithNeg, v)
		}
		return fs.v(ir.OpNeg, it, v), t
	}
	return fs.v(ir.OpNot, it, v), t
}
```
New:
```go
func (fs *fnState) unary(e *ast.UnaryExpr) (*ir.Value, types.Type) {
	v, t := fs.exprT(e.X)
	it := fs.l.irType(t)
	small := types.IsSmallInt(t)
	switch e.Op {
	case ast.UnaryPlus:
		return v, t
	case ast.UnaryNeg:
		if small {
			return fs.fitSmall(fs.v(ir.OpNeg, it, v), t), t
		}
		if it.IsInt() && fs.l.checked {
			fs.check(ir.ArithNeg, v)
		}
		return fs.v(ir.OpNeg, it, v), t
	}
	if small {
		// Not of a Byte or UShort leaves the range, so Not always wraps (P4b section 7.2).
		return fs.wrapSmall(fs.v(ir.OpNot, it, v), t), t
	}
	return fs.v(ir.OpNot, it, v), t
}
```

Edit: `internal/wasbas/lower/expr.go`
Old:
```go
		if it.IsInt() && fs.l.checked {
			fs.check(kind, x, y)
		}
		return fs.v(irop, it, x, y), t
```
New:
```go
		if types.IsSmallInt(t) {
			return fs.fitSmall(fs.v(irop, it, x, y), t), t
		}
		if it.IsInt() && fs.l.checked {
			fs.check(kind, x, y)
		}
		return fs.v(irop, it, x, y), t
```

Edit: `internal/wasbas/lower/expr.go`
Old:
```go
	case ast.BinIntDiv, ast.BinMod:
		var t types.Type = types.TLong
		if at.Kind() == types.Integer && bt.Kind() == types.Integer {
			t = types.TInteger
		}
		it := fs.l.irType(t)
		x, y := fs.convert(a, at, t), fs.convert(b, bt, t)
		fs.checkOp(ir.OpCheckDivZero, 0, y)
		if op == ast.BinMod {
			return fs.v(ir.OpRemS, it, x, y), t
		}
		if fs.l.checked {
```
New:
```go
	case ast.BinIntDiv, ast.BinMod:
		t := intDivType(at, bt)
		it := fs.l.irType(t)
		x, y := fs.convert(a, at, t), fs.convert(b, bt, t)
		fs.checkOp(ir.OpCheckDivZero, 0, y)
		if op == ast.BinMod {
			return fs.v(ir.OpRemS, it, x, y), t
		}
		if types.IsSmallInt(t) {
			return fs.fitSmall(fs.v(ir.OpDivS, it, x, y), t), t
		}
		if fs.l.checked {
```

Edit: `internal/wasbas/lower/expr.go`
Old:
```go
	case ast.BinAnd, ast.BinOr, ast.BinXor, ast.BinEqv, ast.BinImp:
		return fs.logic(op, a, at, b, bt)
```
New:
```go
	case ast.BinAnd, ast.BinOr, ast.BinXor, ast.BinEqv, ast.BinImp:
		v, t := fs.logic(op, a, at, b, bt)
		if (op == ast.BinEqv || op == ast.BinImp) && types.IsSmallInt(t) {
			v = fs.wrapSmall(v, t) // Eqv and Imp use Not (P4b section 7.2)
		}
		return v, t
```

Edit: `internal/wasbas/lower/expr.go`
Old:
```go
	if r, ok := fs.convertRef(v, from, to); ok {
		return r
	}
```
New:
```go
	if r, ok := fs.convertRef(v, from, to); ok {
		return r
	}
	if r, ok := fs.convertFixed(v, from, to); ok {
		return r
	}
	if r, ok := fs.convertSmall(v, from, to); ok {
		return r
	}
```

Edit: `internal/wasbas/lower/expr.go`
Old:
```go
	case types.Integer, types.Enum:
		return fs.rt("rt_str_i32", v)
```
New:
```go
	case types.Integer, types.Enum, types.Byte, types.SByte, types.Short, types.UShort:
		return fs.rt("rt_str_i32", v)
```

Edit: `internal/wasbas/lower/expr.go`
Old:
```go
	case types.String:
		return v
	}
	panic(internalf("cannot convert %s to String", t))
```
New:
```go
	case types.String, types.FixedString:
		return v
	}
	panic(internalf("cannot convert %s to String", t))
```

Edit: `internal/wasbas/lower/expr.go`
Old:
```go
	case builtins.BindIntrinsic:
		return fs.intrinsic(ov.Target, args, ts)
```
New:
```go
	case builtins.BindIntrinsic:
		if ov.Target == "cint" && ov.Result != nil {
			// "cint" converts to the overload's Result (B.2): Integer for the modern
			// CInt, Short for QB's CINT, Integer for QB's CLNG, a small kind for
			// CByte..CUShort.
			return fs.convert(args[0], ts[0], ov.Result), ov.Result
		}
		return fs.intrinsic(ov.Target, args, ts)
```

- [ ] **Step 8: Hook PRINT, INPUT, LINE INPUT, READ, FOR and the array bounds**

Edit: `internal/wasbas/lower/stmt.go`
Old:
```go
func (fs *fnState) printValue(e ast.Expr) {
	v, t := fs.exprT(e)
	switch t.Kind() {
	case types.Integer, types.Long, types.Single, types.Double, types.Enum:
		v = fs.rt("rt_str_print_num", fs.toStr(v, t))
	default:
		v = fs.toStr(v, t)
	}
	fs.host("wb.print_str", v)
}
```
New:
```go
func (fs *fnState) printValue(e ast.Expr) {
	v, t := fs.exprT(e)
	qbNum := types.IsNumeric(t) && fs.l.qbAt(e)
	switch {
	case qbNum:
		v = fs.rt("rt_str_print_num", fs.qbNumText(v, t))
	case types.IsNumeric(t) || t.Kind() == types.Enum:
		v = fs.rt("rt_str_print_num", fs.toStr(v, t))
	default:
		v = fs.toStr(v, t)
	}
	fs.host("wb.print_str", v)
	if qbNum {
		// QBasic prints a space after every number (CR-C8).
		fs.host("wb.print_str", fs.strConst(" "))
	}
}
```

`types.IsNumeric` covers Integer, Long, Single, Double and, since B1, the four small kinds. So modern output is unchanged.

Edit: `internal/wasbas/lower/io.go`
Old:
```go
		lv := fs.lvalue(target)
		if lv.t.Kind() == types.String {
			lv.store(field)
			continue
		}
```
New:
```go
		lv := fs.lvalue(target)
		if isStrKind(lv.t) {
			lv.store(fs.convert(field, types.TString, lv.t))
			continue
		}
```

Edit: `internal/wasbas/lower/io.go`
Old:
```go
	fs.lvalue(s.Target).store(line)
```
New:
```go
	lv := fs.lvalue(s.Target)
	lv.store(fs.convert(line, types.TString, lv.t))
```

Edit: `internal/wasbas/lower/io.go`
Old:
```go
		lv := fs.lvalue(target)
		if lv.t.Kind() == types.String {
			lv.store(fs.rt("rt_read_str", fs.stmtVal()))
			continue
		}
```
New:
```go
		lv := fs.lvalue(target)
		if isStrKind(lv.t) {
			lv.store(fs.convert(fs.rt("rt_read_str", fs.stmtVal()), types.TString, lv.t))
			continue
		}
```

Edit: `internal/wasbas/lower/control.go`
Old:
```go
	iv := fs.load(sym)
	if it.IsInt() && fs.l.checked {
		fs.check(ir.ArithAdd, iv, step)
	}
	fs.store(sym, fs.v(ir.OpAdd, it, iv, step))
```
New:
```go
	iv := fs.load(sym)
	if types.IsSmallInt(vt) {
		fs.store(sym, fs.fitSmall(fs.v(ir.OpAdd, it, iv, step), vt))
	} else {
		if it.IsInt() && fs.l.checked {
			fs.check(ir.ArithAdd, iv, step)
		}
		fs.store(sym, fs.v(ir.OpAdd, it, iv, step))
	}
```

Edit: `internal/wasbas/lower/arrays.go`
Old:
```go
// bounds evaluates Dim/ReDim bounds: lower bounds, lengths (error 9) and the element count (error 7).
func (fs *fnState) bounds(dims []*ast.Bound) (lbs, lens []*ir.Value, total *ir.Value) {
	for _, d := range dims {
		var lb *ir.Value
		if d.Lower != nil {
			lb = fs.intExpr(d.Lower)
		} else {
			lb = fs.i32(0)
		}
```
New:
```go
// bounds evaluates Dim/ReDim bounds: lower bounds, lengths (error 9) and the element count (error 7).
// base is the lower bound of a dimension written without one (Symbol.Base, P4b-12).
func (fs *fnState) bounds(dims []*ast.Bound, base int64) (lbs, lens []*ir.Value, total *ir.Value) {
	for _, d := range dims {
		var lb *ir.Value
		if d.Lower != nil {
			lb = fs.intExpr(d.Lower)
		} else {
			lb = fs.i32(base)
		}
```

Edit: `internal/wasbas/lower/arrays.go`
Old:
```go
	lbs, lens, total := fs.bounds(dv.Dims)
```
New:
```go
	lbs, lens, total := fs.bounds(dv.Dims, int64(sym.Base))
```

Edit: `internal/wasbas/lower/arrays.go`
Old:
```go
		lbs, lens, total := fs.bounds(item.Dims)
```
New:
```go
		lbs, lens, total := fs.bounds(item.Dims, fs.baseOf(item.Name))
```

TYPE array fields need no lowering change. B2's `fieldDims` already folds `Field.Base` into `types.Dim.Lower`, which `fixedArray` uses.

- [ ] **Step 9: Run the conformance subset, the lint and rtlib, and see them pass**

```bash
go test ./internal/wasbas/conformance -run 'TestConformance/cases/(qb_|num_small_)' -count=1
```
Expected: `ok  aurago/internal/wasbas/conformance`. All 10 new cases pass at L0, L1, L2 (three chaos seeds) and L2-release, and build for three profiles.

```bash
go test ./internal/wasbas/conformance -run '(?i)(TestCorpusLint|TestCorpusCounts|TestCorpusCoverage)' -count=1
```
Expected: `ok  aurago/internal/wasbas/conformance`.

```bash
go test ./internal/wasbas/rtlib/ -count=1
```
Expected: `ok  aurago/internal/wasbas/rtlib`. `TestEveryFunctionVerifies` now also builds `rt_str_fix`.

- [ ] **Step 10: Generate the `qb_small` golden (`-update`) and review it**

```bash
go test ./internal/wasbas/lower/ -run '(?i)(TestIRGoldens)/(qb_small)' -count=1 -update
```
Expected: `ok  aurago/internal/wasbas/lower`. It writes `internal/wasbas/testdata/ir/qb_small.l0.ir` and `qb_small.l1.ir`.

Review checklist. Open both files and confirm each point; stop and report if any fails:
1. **`qb_small.l0.ir`:**
   - The string table has `"   "` (three spaces), used as the default of `g_s` in `$main`'s prologue.
   - `s = "x"` becomes `call @$rt_str_fix(…, …)` with a `const.i32 3` argument.
2. **The loop in L0:**
   - The body `i * 300 + 1` is `mul` → `check.narrow.s16` → `add` → `check.narrow.s16`.
   - The FOR increment is `add` → `check.narrow.s16`.
   - None of these i32 ops has a `check.overflow`.
3. **The comparison `i > b`:** `gt` then `neg` (an i32 -1/0), printed through `$rt_str_i32` and `$rt_str_print_num`.
4. **Trailing spaces.** After each of the three numbers comes `call.host wb.print_str` of the `" "` string constant. After `s` there is none.
5. **`qb_small.l1.ir`:**
   - The `check.narrow.s16` on the constant step `1` is gone (folded).
   - The checks on the loop-dependent `mul`, `add` and increment are still there.
6. Both files end with the rtlib functions the program uses (`$rt_str_fix`, `$rt_str_i32`, `$rt_str_i64`, `$rt_str_print_num`, `$rt_str_concat`). Nothing else changed in other goldens.

```bash
go test ./internal/wasbas/lower/ -count=1
```
Expected: `ok  aurago/internal/wasbas/lower`. This covers every golden, unchanged for modern programs, plus `qb_small` without `-update`, `TestBuiltinBindings`, and the lowering tests.

- [ ] **Step 11: Run the Node suite once (first wasm use of the small narrow kinds)**

```bash
npm run test:wasbas
```
Expected: the last line is `wasbas: <n> cases, <r> runs, <d> demos OK`. Every conformance case, including the 10 new ones, runs as wasm for each profile.

- [ ] **Step 12: Format check and commit**

```bash
gofmt -l internal/wasbas/lower internal/wasbas/rtlib
```
Expected: no output.

**Tests this task breaks:** none.
- Modern goldens are unchanged: `binaryResult` returns modern values as they are, `intDivType` gives the old Integer/Long types, and `printValue` takes the old path.
- No hashed handbook input changes (P4b-23), so there is no `--html-only` run.

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): small integer kinds, fixed strings, Option Base and QB result types in lowering (P4b C2)" -- internal/wasbas/lower/small.go internal/wasbas/lower/fixedstr.go internal/wasbas/lower/qb_numtext.go internal/wasbas/rtlib/qbstr.go internal/wasbas/lower/lower.go internal/wasbas/lower/expr.go internal/wasbas/lower/ssa.go internal/wasbas/lower/stmt.go internal/wasbas/lower/io.go internal/wasbas/lower/control.go internal/wasbas/lower/arrays.go internal/wasbas/testdata/conformance/num_small_wrap.bas internal/wasbas/testdata/conformance/num_small_wrap.out internal/wasbas/testdata/conformance/num_small_convert.bas internal/wasbas/testdata/conformance/num_small_convert.out internal/wasbas/testdata/conformance/num_small_promote.bas internal/wasbas/testdata/conformance/num_small_promote.out internal/wasbas/testdata/conformance/num_small_checked.bas internal/wasbas/testdata/conformance/num_small_checked.out internal/wasbas/testdata/conformance/qb_int_suffixes.bas internal/wasbas/testdata/conformance/qb_int_suffixes.out internal/wasbas/testdata/conformance/qb_int_overflow.bas internal/wasbas/testdata/conformance/qb_int_overflow.out internal/wasbas/testdata/conformance/qb_int_single.bas internal/wasbas/testdata/conformance/qb_int_single.out internal/wasbas/testdata/conformance/qb_int_compare.bas internal/wasbas/testdata/conformance/qb_int_compare.out internal/wasbas/testdata/conformance/qb_int_fixed_str.bas internal/wasbas/testdata/conformance/qb_int_fixed_str.out internal/wasbas/testdata/conformance/qb_int_option_base.bas internal/wasbas/testdata/conformance/qb_int_option_base.out internal/wasbas/testdata/ir/qb_small.bas internal/wasbas/testdata/ir/qb_small.l0.ir internal/wasbas/testdata/ir/qb_small.l1.ir
```
Expected:
- `detect-changes` lists only the `lower` and `rtlib` symbols edited above, and its result is neither `partial` nor `truncated`. If it is, re-run it.
- The commit holds exactly these 34 paths.

### Task C3: GOSUB, ON, raw DATA, SWAP, MID$, WRITE, ERROR n, implicit and STATIC arrays, QB call fitting, redirect table

**Files:**
- Create:
  - `internal/wasbas/lower/qb_stmts.go`: `qbStmt`, SWAP, MID$ =, WRITE, ERROR n
  - `internal/wasbas/lower/qb_gosub.go`: the GOSUB stack, GOSUB, RETURN, ON … GOTO/GOSUB, `$qb_gosub_push`
  - `internal/wasbas/lower/qb_redirect.go`: the redirect table, `preludeFunc`, `printStr`, `printZone`
  - `internal/wasbas/lower/qb_calls.go`: `preludeTarget`, `dropExtra`, Single↔Double fitting
  - `internal/wasbas/lower/qb_data.go`: raw DATA classification
  - `internal/wasbas/lower/qb_arrays.go`: implicit arrays (`Base..10`) and QB STATIC arrays
  - `internal/wasbas/testdata/conformance/qb_{gosub_basic,gosub_return_err,on_goto,on_gosub,on_range_err,data_raw,data_raw_err,swap,mid_assign,write,shared,static_sub,def_fn,error_stmt,implicit_array}.{bas,out}`
  - `internal/wasbas/testdata/ir/qb_gosub.bas`, `.l0.ir`, `.l1.ir`
- Modify:
  - `internal/wasbas/lower/stmt.go`: `statement`, `print`, `printValue`, `dim`
  - `internal/wasbas/lower/expr.go`: `natural`, `builtinCall`
  - `internal/wasbas/lower/calls.go`: `userCall`
  - `internal/wasbas/lower/lower.go`: `mainPrologue`, `lowerProc`
  - `internal/wasbas/lower/ssa.go`: `fnState`
  - `internal/wasbas/lower/closures.go`: `keyIR`, `keyZero`
  - `internal/wasbas/lower/io.go`: `initData`
  - `internal/wasbas/rtlib/qbstr.go`: `rt_str_mid_set`
- Test: the conformance subset `qb_`, the corpus lint, `go test ./internal/wasbas/rtlib/`, `TestIRGoldens/qb_gosub`, `go test ./internal/wasbas/lower/`.

**Minimal tests (P4b-1, §12 C3):** exactly the §12 set. That is 15 `qb_*` programs (§12 asks for at least 14) and the IR golden `qb_gosub`:
- GOSUB: `gosub_basic`, `gosub_return_err` (error 3);
- ON: `on_goto`, `on_gosub`, `on_range_err` (error 5);
- raw DATA: `data_raw`, `data_raw_err` (error 13);
- the other statements: `swap`, `mid_assign` (error 5), `write`, `error_stmt`;
- declarations and arrays: `shared`, `static_sub`, `def_fn` (this one also covers the Single→f64 fitting through SQR), `implicit_array` (error 9; also covers `a()` array arguments).

No other test is added.

**Constraints for the programs:**
- **Words bound to `qb.bas`.** B3 binds CLS, COLOR, LOCATE, SLEEP, STRING$ and INPUT$ to `qb.bas`, so they stay WB9001 until C4. The programs also avoid CHR$, ASC, RND and RANDOMIZE, because their QB rtlib targets (`rt_qb_chr`, `rt_qbrnd*`) are only registered in C4.
- **Line ends.** Every QB print line that ends in a number gets a final `"|"`, because a QB number prints with a trailing space (CR-C8).
- **Number text.** `.out` files show the modern number text, which E1 regenerates.

**Contract amendments made by this task** (repeated in the Self-review):
1. **Error 28 is fatal and not catchable.** It comes from GOSUB depth, raised in `$qb_gosub_push`. The unwind pass keeps a raise of a constant 7 or 28 fatal (P4a-12, `lower/unwind.go` `raiseSite`), so ON ERROR (Part D) cannot trap it.
   - Remove 28 from the C.3 list of errors that "D's `raiseTarget()` dispatcher sees".
   - `$qb_gosub_push` is called with `genCall`, which emits no `afterCall`.
2. **New semantics for `rt_str_mid_set`'s length.** Lowering passes `rtlib.MaxLen` for an omitted length. A negative length raises 5, as in QBasic. This replaces "len -1 means the rest", so an explicit `-1` now raises 5.
3. **Extra names:**
   - `(fs) fitRt(name, args)` and `(fs) fitHost(name, args)` (`qb_calls.go`), which keep `expr.go`'s imports unchanged;
   - `(fs) labelTarget(id)`, `(fs) switchOn(n, zero, to)` and `(q) add` (closure), all in `qb_gosub.go`;
   - `(fs) qbEmit(t, args...)` (`qb_redirect.go`);
   - `digitsIn` and `digitOf` (`qb_data.go`).

   `fitResult` acts only on float results, so it never calls `irType` on a modern result type.
4. **SWAP of two TYPE values copies contents.** It goes through a temporary from `newStruct`/`copyCall` and then `assignStruct`. A ByRef TYPE parameter shares the caller's object, so exchanging the references would be wrong.
5. **`staticArray` runs only in QB files.** A modern `Static a(3)` still lowers as an unallocated array. That gap existed before P4b and is unchanged here.
6. **`qbPrologue` does not check `Proc.QB`.** It walks `proc.Locals` and acts on `Implicit` array symbols only, and only QB symbols are `Implicit`.

**Design notes the steps rely on:**
- **SSA keys.** The GOSUB stack uses `*irVar` keys. `keyIR` returns their raw type, and `keyZero` returns a typed null or `0` at entry. RETURN's switch edges feed the continuation blocks. Those blocks are in `labelOrder`, so `finishLabels` seals them after every RETURN has added its edges.
- **Duplicate switch targets.** A switch may list one target more than once, with per-edge arguments. `finally` (`trystmt.go`) already relies on this.
- **Modern IR is unchanged:**
  - `printStr` and `printZone` emit the same `call.host` as before. QB files do too in P4b, so `qb_small` keeps its golden.
  - `fitRt` and `fitHost` call `rtlib.Require` and `host.Use` at the same point that `fs.rt` and `fs.host` did. `fitIR` is a no-op when the kinds already agree.
  - `dataKind`, `initialValue`, `preludeTarget` and `dropExtra` reduce to the old behaviour for modern input.

- [ ] **Step 1: Impact checks for every edited function**

```bash
for s in statement print printValue dim natural builtinCall userCall mainPrologue lowerProc keyIR keyZero initData fnState buildStrFix; do
  echo "== $s"
  node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "$s" --direction upstream --repo .
done
```
Expected:
- **Where the symbols resolve.** Take the symbol in `internal/wasbas/lower/` (or `internal/wasbas/rtlib/qbstr.go` for `buildStrFix`). The names `print`, `dim` and `statement` are generic.
  - `buildStrFix` itself is not edited. It stands in for `qbstr.go`'s `init`, which only gains one `register` line and has no callers.
- **Callers.** Callers are inside `internal/wasbas/lower` and `internal/wasbas/rtlib`. Upstream are `lower.Program`/`ProgramContext`, and from there the compiler, service and tests.
- **Risk.** Every hook falls back to the old code for modern programs (see the design notes).
- **On HIGH or CRITICAL** for any symbol (likely candidates are `statement` and `builtinCall`), stop and report.
- **On UNKNOWN**, confirm with `git grep -n "<symbol>(" -- internal/wasbas/lower internal/wasbas/rtlib` and continue.

- [ ] **Step 2: Write the failing conformance programs and the IR golden program**

File: `internal/wasbas/testdata/conformance/qb_gosub_basic.bas`
```basic
'$DIALECT: QB
' qb_gosub_basic: GOSUB jumps to a label and RETURN comes back after it; nesting, RETURN label and GOSUB in a SUB
total = 0
FOR i = 1 TO 3
    GOSUB AddOne
NEXT
PRINT total; "|"
GOSUB Outer
PRINT "after outer"
GOSUB Away
PRINT "skipped"
Back:
PRINT "back"
CountIt
END

AddOne:
total = total + i
RETURN

Outer:
PRINT "outer"
GOSUB Inner
PRINT "outer again"
RETURN

Inner:
PRINT "inner"
RETURN

Away:
RETURN Back

SUB CountIt
    FOR k = 1 TO 2
        GOSUB Twice
    NEXT
    EXIT SUB
Twice:
    PRINT "sub"; k; "|"
    RETURN
END SUB
```

File: `internal/wasbas/testdata/conformance/qb_gosub_basic.out`
```text
 6 |
outer
inner
outer again
after outer
back
sub 1 |
sub 2 |
```

File: `internal/wasbas/testdata/conformance/qb_gosub_return_err.bas`
```basic
'$DIALECT: QB
' qb_gosub_return_err: RETURN without a pending GOSUB raises error 3
' expect-error: 3 @ 9
GOSUB Work
PRINT "returned"
PRINT "falling through"
Work:
PRINT "work"
RETURN
```

File: `internal/wasbas/testdata/conformance/qb_gosub_return_err.out`
```text
work
returned
falling through
work
```

File: `internal/wasbas/testdata/conformance/qb_on_goto.bas`
```basic
'$DIALECT: QB
' qb_on_goto: ON n GOTO picks label n; 0 and n beyond the list fall through; the index rounds
FOR n = 0 TO 4
    ON n GOTO One, Two, Three
    PRINT n; "none"
    GOTO Done
One:
    PRINT n; "one"
    GOTO Done
Two:
    PRINT n; "two"
    GOTO Done
Three:
    PRINT n; "three"
Done:
NEXT
x = 1.6
ON x GOTO Uno, Dos
Uno:
PRINT "uno"
END
Dos:
PRINT "dos"
```

File: `internal/wasbas/testdata/conformance/qb_on_goto.out`
```text
 0 none
 1 one
 2 two
 3 three
 4 none
dos
```

File: `internal/wasbas/testdata/conformance/qb_on_gosub.bas`
```basic
'$DIALECT: QB
' qb_on_gosub: ON n GOSUB calls subroutine n and returns after the statement; 0 and n beyond the list skip
FOR n = 0 TO 3
    ON n GOSUB Red, Green
    PRINT "next"; n; "|"
NEXT
END
Red:
PRINT "red"
RETURN
Green:
PRINT "green"
RETURN
```

File: `internal/wasbas/testdata/conformance/qb_on_gosub.out`
```text
next 0 |
red
next 1 |
green
next 2 |
next 3 |
```

File: `internal/wasbas/testdata/conformance/qb_on_range_err.bas`
```basic
'$DIALECT: QB
' qb_on_range_err: ON with an index above 255 raises error 5; 255 falls through
' expect-error: 5 @ 7
n = 255
ON n GOTO Here
PRINT "255 falls through"
ON n + 1 GOTO Here
Here:
PRINT "never"
```

File: `internal/wasbas/testdata/conformance/qb_on_range_err.out`
```text
255 falls through
```

File: `internal/wasbas/testdata/conformance/qb_data_raw.bas`
```basic
'$DIALECT: QB
' qb_data_raw: unquoted DATA items read as numbers or as text; an empty item reads as 0
DATA 12, -3.5, &H1F, 1E3, hello world, "quoted, text", , 007
READ a%, b!, c&, d#, w$, q$, e%, z$
PRINT a%; b!; c&; d#; "|"
PRINT w$; "|"; q$; "|"; e%; "|"; z$
```

File: `internal/wasbas/testdata/conformance/qb_data_raw.out`
```text
 12 -3.5  31  1000 |
hello world|quoted, text| 0 |007
```

File: `internal/wasbas/testdata/conformance/qb_data_raw_err.bas`
```basic
'$DIALECT: QB
' qb_data_raw_err: reading unquoted text into a number raises error 13
' expect-error: 13 @ 7
DATA 5, five
READ n
PRINT n; "|"
READ m
PRINT "never"
```

File: `internal/wasbas/testdata/conformance/qb_data_raw_err.out`
```text
 5 |
```

File: `internal/wasbas/testdata/conformance/qb_swap.bas`
```basic
'$DIALECT: QB
' qb_swap: SWAP exchanges numbers, array elements, TYPE values and strings; a fixed string is padded
TYPE Pt
    x AS INTEGER
END TYPE
a% = 1: b% = 2
SWAP a%, b%
PRINT a%; b%; "|"
DIM v(3) AS INTEGER
v(1) = 10: v(2) = 20
i = 1
SWAP v(i), v(i + 1)
PRINT v(1); v(2); "|"
DIM p AS Pt
DIM q AS Pt
p.x = 5: q.x = 7
SWAP p, q
PRINT p.x; q.x; "|"
l$ = "left": r$ = "right"
SWAP l$, r$
PRINT l$; " "; r$
DIM f AS STRING * 3
f = "abc": s$ = "right"
SWAP f, s$
PRINT "["; f; "]["; s$; "]"
```

File: `internal/wasbas/testdata/conformance/qb_swap.out`
```text
 2  1 |
 20  10 |
 7  5 |
right left
[rig][abc]
```

File: `internal/wasbas/testdata/conformance/qb_mid_assign.bas`
```basic
'$DIALECT: QB
' qb_mid_assign: MID$ = overwrites in place and never changes the length; a start past the end raises error 5
' expect-error: 5 @ 15
s$ = "abcdef"
MID$(s$, 2) = "XY"
PRINT s$
MID$(s$, 5, 1) = "QRS"
PRINT s$
MID$(s$, 5) = "LONGER"
PRINT s$; LEN(s$); "|"
DIM f AS STRING * 4
f = "wxyz"
MID$(f, 2, 2) = "12345"
PRINT f
MID$(f, 7) = "!"
```

File: `internal/wasbas/testdata/conformance/qb_mid_assign.out`
```text
aXYdef
aXYdQf
aXYdLO 6 |
w12z
```

File: `internal/wasbas/testdata/conformance/qb_write.bas`
```basic
'$DIALECT: QB
' qb_write: WRITE separates items with commas, quotes strings and prints numbers without spaces
a% = 5: b = -2.5: c$ = "hi"
WRITE a%, b, c$
WRITE
WRITE "x", 1 / 4, a% * 1000
```

File: `internal/wasbas/testdata/conformance/qb_write.out`
```text
5,-2.5,"hi"

"x",0.25,5000
```

File: `internal/wasbas/testdata/conformance/qb_shared.bas`
```basic
'$DIALECT: QB
' qb_shared: DIM SHARED and SHARED reach module variables; other names in a SUB stay local
DIM SHARED total AS INTEGER
hits = 5
x = 1
total = 10
AddUp 3
PRINT total; hits; x; "|"
SUB AddUp (n AS INTEGER)
    SHARED hits
    total = total + n
    hits = hits + 1
    x = 50
    PRINT x; "|"
END SUB
```

File: `internal/wasbas/testdata/conformance/qb_shared.out`
```text
 50 |
 13  6  1 |
```

File: `internal/wasbas/testdata/conformance/qb_static_sub.bas`
```basic
'$DIALECT: QB
' qb_static_sub: SUB ... STATIC keeps its variables and its DIM array between calls; a normal SUB starts fresh
FOR k = 1 TO 3
    Counter
    Fresh
NEXT
SUB Counter STATIC
    DIM hist(3) AS INTEGER
    n = n + 1
    hist(n) = n * 10
    PRINT n; hist(1) + hist(2) + hist(3); "|"
END SUB
SUB Fresh
    m = m + 1: PRINT m; "|"
END SUB
```

File: `internal/wasbas/testdata/conformance/qb_static_sub.out`
```text
 1  10 |
 1 |
 2  30 |
 1 |
 3  60 |
 1 |
```

File: `internal/wasbas/testdata/conformance/qb_def_fn.bas`
```basic
'$DIALECT: QB
' qb_def_fn: DEF FN defines single-line functions that FN names call; SQR of a SINGLE inside one
DEF FNsq(x) = x * x
DEF FNhyp(a, b) = SQR(FNsq(a) + FNsq(b))
DEF FNtag$(s$) = "<" + s$ + ">"
PRINT FNsq(1.5); FNhyp(3, 4); "|"
PRINT FNtag$("qb")
```

File: `internal/wasbas/testdata/conformance/qb_def_fn.out`
```text
 2.25  5 |
<qb>
```

File: `internal/wasbas/testdata/conformance/qb_error_stmt.bas`
```basic
'$DIALECT: QB
' qb_error_stmt: ERROR n raises error n
' expect-error: 13 @ 6
PRINT "start"
x% = 2
ERROR 11 + x%
PRINT "never"
```

File: `internal/wasbas/testdata/conformance/qb_error_stmt.out`
```text
start
```

File: `internal/wasbas/testdata/conformance/qb_implicit_array.bas`
```basic
'$DIALECT: QB
' qb_implicit_array: an array used without DIM has bounds 0 TO 10 and passes as a(); index 11 raises error 9
' expect-error: 9 @ 10
FOR i% = 0 TO 10
    sq(i%) = i% * i%
NEXT
grid(2, 3) = 5
PRINT sq(10); LBOUND(sq); UBOUND(sq); UBOUND(grid, 2); grid(2, 3); "|"
Fill sq()
PRINT sq(11)
SUB Fill (a())
    t$(3) = "three"
    PRINT t$(3); UBOUND(t$); a(4); "|"
END SUB
```

File: `internal/wasbas/testdata/conformance/qb_implicit_array.out`
```text
 100  0  10  10  5 |
three 10  16 |
```

File: `internal/wasbas/testdata/ir/qb_gosub.bas`
```basic
'$DIALECT: QB
n = 1
GOSUB Twice
ON n GOSUB Twice, Done
PRINT n; "|"
END
Twice:
n = n * 2
RETURN
Done:
RETURN
```
It prints ` 2 |`. It contains two push sites (ids 1 and 2), both ON switches, and two RETURNs.

- [ ] **Step 3: Run them and see them fail**

```bash
go test ./internal/wasbas/conformance -run 'TestConformance/cases/qb_' -count=1
```
Expected: FAIL. The six `qb_int_*` cases from C2 still pass. The 15 new cases fail:
- **Compile failure.** Most report `compile failed` with WB9001 `statement *ast.GoSubStmt is not lowered`, or the same message for `OnGoToStmt`, `SwapStmt`, `MidAssignStmt`, `WriteStmt`, `ErrorStmt`, `GoSubReturnStmt` or `SharedStmt`.
- **Verifier.** `qb_def_fn` fails the IR verifier, because an f32 argument reaches `$rt_sqr`.
- **Wrong output or wrong error.** The rest run but differ:
  - `qb_data_raw` and `qb_data_raw_err`: raw items read as 0;
  - `qb_static_sub`: error 9 at `hist(n)`;
  - `qb_implicit_array`: error 9 at line 5.

```bash
go test ./internal/wasbas/lower/ -run '(?i)(TestIRGoldens)/(qb_gosub)' -count=1
```
Expected: FAIL with `lower: … WB9001 … statement *ast.GoSubStmt is not lowered`.

- [ ] **Step 4: Add `rt_str_mid_set`**

Edit: `internal/wasbas/rtlib/qbstr.go`

Old:
```go
// QB string helpers (P4b section 7.5).

func init() {
	register("rt_str_fix", "si>s", buildStrFix)
}
```
New:
```go
import "aurago/internal/wasbas/ir"

// QB string helpers (P4b section 7.5).

func init() {
	register("rt_str_fix", "si>s", buildStrFix)
	register("rt_str_mid_set", "siisi>s", buildStrMidSet)
}
```

Edit: `internal/wasbas/rtlib/qbstr.go`

Old:
```go
	g.scopy(r, g.i32(0), s, g.i32(0), g.min(g.slen(s), n))
	g.ret(r)
}
```
New:
```go
	g.scopy(r, g.i32(0), s, g.i32(0), g.min(g.slen(s), n))
	g.ret(r)
}

// buildStrMidSet is MID$(s, start, n) = v: a copy of s whose units from start
// on are replaced by the first min(n, LEN(v), LEN(s) - start + 1) units of v,
// so the length never changes. start outside 1..LEN(s) or n < 0 raises 5;
// lowering passes MaxLen for an omitted n.
func buildStrMidSet(g *fn) {
	s, start, n, v, stmt := g.p(0), g.p(1), g.p(2), g.p(3), g.p(4)
	l := g.slen(s)
	off := g.sub(start, g.i32(1))
	g.raiseIf(g.cmp(ir.OpGeU, off, l), 5, stmt)
	g.raiseIf(g.cmp(ir.OpLt, n, g.i32(0)), 5, stmt)
	k := g.min(g.min(g.slen(v), g.sub(l, off)), n)
	r := g.snew(l, g.i32(0))
	g.scopy(r, g.i32(0), s, g.i32(0), l)
	g.scopy(r, off, v, g.i32(0), k)
	g.ret(r)
}
```

- [ ] **Step 5: Add the six QB lowering files**

File: `internal/wasbas/lower/qb_stmts.go`
```go
package lower

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/rtlib"
	"aurago/internal/wasbas/types"
)

// qbStmt lowers the QB statements that statement() does not know (P4b
// section 7.2). SHARED, DEFtype and DECLARE only declare. ON ERROR and RESUME
// (Part D) and the P4c call statements are not lowered yet.
func (fs *fnState) qbStmt(s ast.Stmt) {
	switch s := s.(type) {
	case *ast.GoSubStmt:
		fs.gosubStmt(s)
	case *ast.GoSubReturnStmt:
		fs.gosubReturn(s)
	case *ast.OnGoToStmt:
		fs.onGoTo(s)
	case *ast.ErrorStmt:
		fs.errorStmt(s)
	case *ast.SwapStmt:
		fs.swapStmt(s)
	case *ast.MidAssignStmt:
		fs.midAssign(s)
	case *ast.WriteStmt:
		fs.writeStmt(s)
	case *ast.SharedStmt, *ast.DefTypeStmt, *ast.DeclareStmt:
	default:
		panic(internalf("statement %T is not lowered", s))
	}
}

// swapStmt exchanges two locations (P4b-22); both are read before either is
// written. TYPE values swap their contents, because a ByRef TYPE parameter
// shares the caller's object. Other values are stored through convert, so a
// fixed string is padded.
func (fs *fnState) swapStmt(s *ast.SwapStmt) {
	a, b := fs.lvalue(s.A), fs.lvalue(s.B)
	x, y := a.load(), b.load()
	if st, ok := a.t.(*types.StructType); ok {
		tmp := fs.newStruct(st)
		fs.copyCall(st, tmp, x)
		fs.assignStruct(a, y)
		fs.assignStruct(b, tmp)
		return
	}
	a.store(fs.convert(y, b.t, a.t))
	b.store(fs.convert(x, a.t, b.t))
}

// midAssign lowers MID$(target, start[, n]) = value. rt_str_mid_set returns
// the new text, which is stored back (padded for a fixed string). An omitted
// n is MaxLen, "the rest".
func (fs *fnState) midAssign(s *ast.MidAssignStmt) {
	lv := fs.lvalue(s.Target)
	start := fs.intExpr(s.Start)
	var n *ir.Value
	if s.Length != nil {
		n = fs.intExpr(s.Length)
	} else {
		n = fs.i32(rtlib.MaxLen)
	}
	v, vt := fs.exprT(s.Value)
	old := fs.convert(lv.load(), lv.t, types.TString)
	r := fs.rt("rt_str_mid_set", old, start, n, fs.convert(v, vt, types.TString), fs.stmtVal())
	lv.store(fs.convert(r, types.TString, lv.t))
}

// writeStmt lowers WRITE: items separated by commas, strings in quotes,
// numbers as qbNumText (no sign space, no trailing space), then a newline.
// WRITE # is J2's.
func (fs *fnState) writeStmt(s *ast.WriteStmt) {
	if s.File != nil {
		panic(internalf("file output is not lowered"))
	}
	for i, e := range s.Items {
		if i > 0 {
			fs.printStr(s, fs.strConst(","))
		}
		v, t := fs.exprT(e)
		switch {
		case isStrKind(t):
			q := fs.strConst("\"")
			fs.printStr(s, q)
			fs.printStr(s, fs.toStr(v, t))
			fs.printStr(s, q)
		case types.IsNumeric(t):
			fs.printStr(s, fs.qbNumText(v, t))
		default:
			fs.printStr(s, fs.toStr(v, t))
		}
	}
	fs.printStr(s, fs.strConst("\n"))
}

// errorStmt lowers ERROR n: it raises n, or 5 when n is outside 1..255.
func (fs *fnState) errorStmt(s *ast.ErrorStmt) {
	n := fs.intExpr(s.Number)
	bad := fs.v(ir.OpGtU, ir.I32, fs.v(ir.OpSub, ir.I32, n, fs.i32(1)), fs.i32(254))
	fs.raise(fs.v(ir.OpSelect, ir.I32, bad, fs.i32(5), n))
}
```

File: `internal/wasbas/lower/qb_gosub.go`
```go
package lower

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/ir"
)

// GOSUB, RETURN and ON ... GOTO/GOSUB (P4b section 7.2, CR-C3). The return
// stack of a procedure lives in two SSA variables: gs, an i32 data array that
// is null until the first push, and top, the number of entries. GOSUB pushes
// the id of its continuation block; RETURN pops it and switches over all
// continuation blocks of the procedure.

// irVar is an SSA variable with a raw IR type (keyIR and keyZero accept it).
type irVar struct{ t ir.Type }

// qbFn is the GOSUB state of one procedure (fnState.qb).
type qbFn struct {
	gs, top *irVar

	// ids is the continuation id (from 1) of every GOSUB and ON ... GOSUB.
	ids map[ast.Stmt]int

	// conts[id-1] is the block where RETURN continues for id.
	conts []*ir.Block
}

// gosubState returns the GOSUB state of the procedure, building it on first
// use. Every GOSUB and ON ... GOSUB of the body (not of nested procedures,
// classes or lambdas) gets the next id in source order and a continuation
// block; finishLabels seals those blocks with the label blocks.
func (fs *fnState) gosubState() *qbFn {
	if fs.qb != nil {
		return fs.qb
	}
	q := &qbFn{gs: &irVar{t: ir.Ref(fs.l.m.DataType(ir.I32))}, top: &irVar{t: ir.I32}, ids: map[ast.Stmt]int{}}
	add := func(s ast.Stmt) {
		b := fs.f.NewBlock()
		fs.flow.labelOrder = append(fs.flow.labelOrder, b)
		q.conts = append(q.conts, b)
		q.ids[s] = len(q.conts)
	}
	for _, s := range fs.proc.Body {
		ast.Inspect(s, func(n ast.Node) bool {
			switch n := n.(type) {
			case *ast.ProcDecl, *ast.ClassDecl, *ast.LambdaExpr:
				return false
			case *ast.GoSubStmt:
				add(n)
			case *ast.OnGoToStmt:
				if n.GoSub {
					add(n)
				}
			}
			return true
		})
	}
	fs.qb = q
	return q
}

// labelTarget is the block of the label that id names.
func (fs *fnState) labelTarget(id *ast.Ident) *ir.Block {
	l := fs.l.info.Labels[id]
	if l == nil {
		panic(internalf("label %s has no target", id.Name))
	}
	return fs.labelBlock(l)
}

// gosubPush pushes id: $qb_gosub_push returns the stack, possibly a new one,
// and top grows by one.
func (fs *fnState) gosubPush(id int) {
	q := fs.gosubState()
	top := fs.readVar(q.top)
	st := fs.genCall(fs.l.gosubPushFunc(), fs.readVar(q.gs), top, fs.i32(int64(id)), fs.stmtVal())
	fs.writeVar(q.gs, st)
	fs.writeVar(q.top, fs.v(ir.OpAdd, ir.I32, top, fs.i32(1)))
}

// gosubPop raises 3 when the stack is empty, else removes and returns the
// top id.
func (fs *fnState) gosubPop() *ir.Value {
	q := fs.gosubState()
	top := fs.readVar(q.top)
	empty, ok := fs.f.NewBlock(), fs.f.NewBlock()
	fs.branch(fs.v(ir.OpEq, ir.I32, top, fs.i32(0)), empty, ok)
	fs.start(empty)
	fs.raise(fs.i32(3))
	fs.start(ok)
	t := fs.v(ir.OpSub, ir.I32, top, fs.i32(1))
	fs.writeVar(q.top, t)
	return fs.dop(ir.OpDataGet, ir.I32, fs.l.m.DataType(ir.I32), fs.readVar(q.gs), t)
}

// gosubStmt pushes the statement's id, jumps to the label and continues in
// the continuation block, which RETURN reaches.
func (fs *fnState) gosubStmt(s *ast.GoSubStmt) {
	q := fs.gosubState()
	id := q.ids[s]
	fs.gosubPush(id)
	fs.jump(fs.labelTarget(s.Label))
	fs.b = q.conts[id-1]
}

// gosubReturn lowers RETURN [label] of a QB file. Without a GOSUB in the
// procedure, or with an empty stack, it raises 3 (CR-B15). RETURN label pops
// and jumps; a plain RETURN switches on the popped id over every
// continuation block.
func (fs *fnState) gosubReturn(s *ast.GoSubReturnStmt) {
	if !fs.proc.GoSubs {
		fs.raise(fs.i32(3))
		return
	}
	q := fs.gosubState()
	id := fs.gosubPop()
	if s.Label != nil {
		fs.jump(fs.labelTarget(s.Label))
		return
	}
	cases := make([]ir.Edge, len(q.conts))
	for i, b := range q.conts {
		cases[i] = ir.Edge{To: b}
	}
	k := fs.v(ir.OpSub, ir.I32, id, fs.i32(1))
	bad := fs.f.NewBlock()
	fs.cur().SetSwitch(k, cases, ir.Edge{To: bad})
	fs.b = nil
	fs.start(bad)
	fs.raise(fs.i32(3))
}

// onGoTo lowers ON n GOTO/GOSUB l1, ..., lk. n outside 0..255 raises 5; 0 and
// n > k continue after the statement. ON ... GOSUB pushes its id only for
// 1..k, in one shared block, and then picks the label with a second switch.
func (fs *fnState) onGoTo(s *ast.OnGoToStmt) {
	n := fs.intExpr(s.Index)
	bad, ok := fs.f.NewBlock(), fs.f.NewBlock()
	fs.branch(fs.v(ir.OpGtU, ir.I32, n, fs.i32(255)), bad, ok)
	fs.start(bad)
	fs.raise(fs.i32(5))
	fs.start(ok)
	targets := make([]*ir.Block, len(s.Labels))
	for i, l := range s.Labels {
		targets[i] = fs.labelTarget(l)
	}
	if !s.GoSub {
		next := fs.f.NewBlock()
		fs.switchOn(n, next, targets)
		fs.start(next)
		return
	}
	q := fs.gosubState()
	id := q.ids[s]
	push := fs.f.NewBlock()
	via := make([]*ir.Block, len(targets))
	for i := range via {
		via[i] = push
	}
	fs.switchOn(n, q.conts[id-1], via)
	fs.start(push)
	fs.gosubPush(id)
	k := fs.v(ir.OpSub, ir.I32, n, fs.i32(1))
	cases := make([]ir.Edge, len(targets))
	for i, b := range targets {
		cases[i] = ir.Edge{To: b}
	}
	fs.cur().SetSwitch(k, cases, ir.Edge{To: targets[len(targets)-1]})
	fs.b = q.conts[id-1]
}

// switchOn ends the current block with a switch on n: i in 1..len(to) goes
// to to[i-1], 0 and every other value to zero.
func (fs *fnState) switchOn(n *ir.Value, zero *ir.Block, to []*ir.Block) {
	cases := []ir.Edge{{To: zero}}
	for _, b := range to {
		cases = append(cases, ir.Edge{To: b})
	}
	fs.cur().SetSwitch(n, cases, ir.Edge{To: zero})
	fs.b = nil
}

// gosubPushFunc is $qb_gosub_push(st, top, id, stmt) -> st. It stores id at
// st[top] and returns the stack: 16 new slots when st is null, a copy twice
// the size when st is full. A full stack of 65536 entries raises 28, which
// stays fatal: the unwind pass keeps a constant 7 or 28 fatal (P4a-12).
func (l *lowerer) gosubPushFunc() *ir.Func {
	h := l.m.DataType(ir.I32)
	ref := ir.Ref(h)
	return l.genFunc("$qb_gosub_push", []ir.Type{ref, ir.I32, ir.I32, ir.I32}, []ir.Type{ref}, func(fs *fnState) {
		ps := fs.f.Entry().Params
		st, top, id, stmt := ps[0], ps[1], ps[2], ps[3]
		fresh, old, keep, grow, deep, more, store := fs.f.NewBlock(), fs.f.NewBlock(), fs.f.NewBlock(), fs.f.NewBlock(), fs.f.NewBlock(), fs.f.NewBlock(), fs.f.NewBlock()
		s := store.AddParam(ref)
		null := fs.v(ir.OpTestNull, ir.I32, st)
		fs.cur().SetIf(null, ir.Edge{To: fresh}, ir.Edge{To: old})
		fs.b = fresh
		first := fs.dop(ir.OpDataNew, ref, h, fs.i32(16), fs.i32(0))
		fs.cur().SetJump(store, first)
		fs.b = old
		n := fs.dop(ir.OpDataLen, ir.I32, h, st)
		full := fs.v(ir.OpGeU, ir.I32, top, n)
		fs.cur().SetIf(full, ir.Edge{To: grow}, ir.Edge{To: keep})
		fs.b = keep
		fs.cur().SetJump(store, st)
		fs.b = grow
		limit := fs.v(ir.OpGeU, ir.I32, n, fs.i32(65536))
		fs.cur().SetIf(limit, ir.Edge{To: deep}, ir.Edge{To: more})
		fs.b = deep
		code := fs.i32(28)
		fs.cur().NewValue(ir.OpRaise, ir.Void, code, stmt)
		fs.cur().SetUnreachable()
		fs.b = more
		size := fs.v(ir.OpMul, ir.I32, n, fs.i32(2))
		bigger := fs.dop(ir.OpDataNew, ref, h, size, fs.i32(0))
		fs.dop(ir.OpDataCopy, ir.Void, h, bigger, fs.i32(0), st, fs.i32(0), n)
		fs.cur().SetJump(store, bigger)
		fs.b = store
		fs.dop(ir.OpDataSet, ir.Void, h, s, top, id)
		fs.cur().SetReturn(s)
	})
}
```

File: `internal/wasbas/lower/qb_redirect.go`
```go
package lower

import (
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/sema"
)

// qbPiece is one console operation of a QB program whose target can change
// with the screen (P4b section 7.2). F3 retargets the pieces in P4c by editing
// qbRedirect only.
type qbPiece int

// The redirected pieces.
const (
	qbCls qbPiece = iota
	qbColor
	qbLocate
	qbPrintStr
	qbPrintZone
)

// qbTarget is where a piece goes: the prelude procedure module.proc, or the
// host import host when module is "".
type qbTarget struct{ module, proc, host string }

// qbPieces maps the Builtin.Name of a BindPrelude console builtin to its piece.
var qbPieces = map[string]qbPiece{"Cls": qbCls, "Color": qbColor, "Locate": qbLocate}

// qbRedirect is the redirect table. In P4b every piece goes to the text console.
func (l *lowerer) qbRedirect(p qbPiece) qbTarget {
	switch p {
	case qbCls:
		return qbTarget{module: "qb", proc: "__QbCls"}
	case qbColor:
		return qbTarget{module: "qb", proc: "__QbColor"}
	case qbLocate:
		return qbTarget{module: "qb", proc: "__QbLocate"}
	case qbPrintZone:
		return qbTarget{host: "wb.print_zone"}
	}
	return qbTarget{host: "wb.print_str"}
}

// preludeFunc is the IR function of the procedure proc of the prelude module
// module. It panics when the program does not include that procedure.
func (l *lowerer) preludeFunc(module, proc string) *ir.Func {
	for _, p := range l.prog.Procs {
		if p.Role != sema.RoleModule || p.Module == nil || p.Module.Name != module || !strings.EqualFold(p.Name, proc) {
			continue
		}
		if f := l.funcs[p]; f != nil {
			return f
		}
	}
	panic(internalf("prelude procedure %s.%s is missing", module, proc))
}

// qbEmit calls target t with args: the host import, or the prelude procedure.
func (fs *fnState) qbEmit(t qbTarget, args ...*ir.Value) {
	if t.module == "" {
		fs.host(t.host, args...)
		return
	}
	fs.callFunc(fs.l.preludeFunc(t.module, t.proc), args...)
}

// printStr writes the text v of a PRINT or WRITE piece: through the redirect
// table in a QB file, to wb.print_str otherwise.
func (fs *fnState) printStr(n ast.Node, v *ir.Value) {
	if fs.l.qbAt(n) {
		fs.qbEmit(fs.l.qbRedirect(qbPrintStr), v)
		return
	}
	fs.host("wb.print_str", v)
}

// printZone moves to the next print zone (a PRINT comma), redirected in a QB
// file.
func (fs *fnState) printZone(n ast.Node) {
	if fs.l.qbAt(n) {
		fs.qbEmit(fs.l.qbRedirect(qbPrintZone))
		return
	}
	fs.host("wb.print_zone")
}
```

File: `internal/wasbas/lower/qb_calls.go`
```go
package lower

import (
	"aurago/internal/wasbas/builtins"
	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/rtlib"
	"aurago/internal/wasbas/sema"
	"aurago/internal/wasbas/types"
)

// preludeTarget is the callee of a user call. A QB console builtin bound to
// the prelude (BindPrelude Cls, Color, Locate) calls the procedure that the
// redirect table names; every other call calls fs.target(c).
func (fs *fnState) preludeTarget(c *sema.Call) *ir.Func {
	if c.Builtin != nil && c.Overload != nil && c.Overload.Bind == builtins.BindPrelude {
		if p, ok := qbPieces[c.Builtin.Name]; ok {
			t := fs.l.qbRedirect(p)
			if t.module == "" {
				panic(internalf("%s is redirected to a host import", c.Builtin.Name))
			}
			return fs.l.preludeFunc(t.module, t.proc)
		}
	}
	return fs.target(c)
}

// dropExtra evaluates the QB arguments beyond the procedure's parameters
// (LOCATE's cursor, start and stop) for their errors and drops the values.
func (fs *fnState) dropExtra(c *sema.Call) {
	for _, e := range c.Extra {
		fs.exprT(e)
	}
}

// fitArgs converts each argument to its parameter's float width: a QB
// overload takes a Single where its target takes an f64 (B.2). Other
// arguments stay as they are.
func (fs *fnState) fitArgs(params []ir.Type, args []*ir.Value) []*ir.Value {
	for i, a := range args {
		if i < len(params) {
			args[i] = fs.fitIR(a, params[i])
		}
	}
	return args
}

// fitIR converts v between f32 and f64 when want is the other float type;
// any other pair is returned unchanged.
func (fs *fnState) fitIR(v *ir.Value, want ir.Type) *ir.Value {
	if v == nil || !v.Type.IsFloat() || !want.IsFloat() || v.Type.Kind == want.Kind {
		return v
	}
	return fs.v(ir.OpF2F, want, v)
}

// fitResult converts the float result v of a target to the overload's
// result type res (Single or Double); anything else is returned unchanged.
func (fs *fnState) fitResult(v *ir.Value, res types.Type) *ir.Value {
	if v == nil || res == nil || !v.Type.IsFloat() {
		return v
	}
	switch res.Kind() {
	case types.Single:
		return fs.fitIR(v, ir.F32)
	case types.Double:
		return fs.fitIR(v, ir.F64)
	}
	return v
}

// fitRt fits args to the parameters of the rtlib function name.
func (fs *fnState) fitRt(name string, args []*ir.Value) []*ir.Value {
	return fs.fitArgs(rtlib.Require(fs.l.m, name).Params, args)
}

// fitHost fits args to the parameters of the host import name.
func (fs *fnState) fitHost(name string, args []*ir.Value) []*ir.Value {
	return fs.fitArgs(host.Use(fs.l.m, name).Params, args)
}
```

File: `internal/wasbas/lower/qb_data.go`
```go
package lower

import (
	"strings"

	"aurago/internal/wasbas/numfmt"
	"aurago/internal/wasbas/sema"
)

// dataKind classifies a DATA item for the data tables (CR-C4). Quoted and
// modern items keep what sema recorded. A raw QB item is a number when its
// text is one complete number in Val syntax, 0 when it is empty, and a string
// otherwise; its text slot keeps the text either way.
func dataKind(item sema.DataItem) (isStr bool, num float64) {
	if !item.Raw {
		return item.String, item.Num
	}
	text := strings.Trim(item.Text, " \t")
	switch {
	case text == "":
		return false, 0
	case rawNumber(text):
		return false, numfmt.ParseVal(text)
	}
	return true, 0
}

// rawNumber reports whether text is one complete number in Val syntax: &H,
// &O or &B followed by at least one digit of that base, or an optional sign,
// digits with an optional fraction (at least one digit in all) and an
// optional exponent E or D with an optional sign and at least one digit.
func rawNumber(text string) bool {
	s := strings.Trim(text, " \t")
	if len(s) >= 2 && s[0] == '&' {
		base := 0
		switch s[1] {
		case 'H', 'h':
			base = 16
		case 'O', 'o':
			base = 8
		case 'B', 'b':
			base = 2
		}
		return base != 0 && len(s) > 2 && digitsIn(s[2:], base) == len(s)-2
	}
	i := 0
	if i < len(s) && (s[i] == '+' || s[i] == '-') {
		i++
	}
	n := digitsIn(s[i:], 10)
	i += n
	if i < len(s) && s[i] == '.' {
		i++
		f := digitsIn(s[i:], 10)
		i += f
		n += f
	}
	if n == 0 {
		return false
	}
	if i < len(s) && strings.IndexByte("eEdD", s[i]) >= 0 {
		i++
		if i < len(s) && (s[i] == '+' || s[i] == '-') {
			i++
		}
		e := digitsIn(s[i:], 10)
		if e == 0 {
			return false
		}
		i += e
	}
	return i == len(s)
}

// digitsIn counts the leading digits of s in base (2, 8, 10 or 16).
func digitsIn(s string, base int) int {
	n := 0
	for n < len(s) && digitOf(s[n]) < base {
		n++
	}
	return n
}

// digitOf is the value of a hex digit, or 99 for any other byte.
func digitOf(c byte) int {
	switch {
	case c >= '0' && c <= '9':
		return int(c - '0')
	case c >= 'a' && c <= 'f':
		return int(c-'a') + 10
	case c >= 'A' && c <= 'F':
		return int(c-'A') + 10
	}
	return 99
}
```

File: `internal/wasbas/lower/qb_arrays.go`
```go
package lower

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/rtlib"
	"aurago/internal/wasbas/sema"
	"aurago/internal/wasbas/types"
)

// initialValue is the start value of a global or static (mainPrologue): an
// implicit QB array is allocated with bounds Base..10 (P4b-6), anything else
// is zero.
func (fs *fnState) initialValue(s *sema.Symbol) *ir.Value {
	if at, ok := s.Type.(*types.ArrayType); ok && s.Implicit {
		return fs.implicitArray(at, s.Base)
	}
	return fs.zero(s.Type)
}

// implicitArray allocates an array of t with bounds base..10 in every
// dimension. From rank 7 on that would exceed rtlib.MaxLen elements.
func (fs *fnState) implicitArray(t *types.ArrayType, base int) *ir.Value {
	n := int64(11 - base)
	total := int64(1)
	var lbs, lens []*ir.Value
	for d := 0; d < t.Rank; d++ {
		lbs = append(lbs, fs.i32(int64(base)))
		lens = append(lens, fs.i32(n))
		total *= n
	}
	if total > rtlib.MaxLen {
		panic(internalf("an implicit array of rank %d is too large", t.Rank))
	}
	return fs.arrayObj(t, fs.newData(t, fs.i32(total)), lbs, lens)
}

// qbPrologue allocates the implicit local arrays of a procedure on entry. Only
// QB symbols are Implicit; globals and statics are allocated by mainPrologue.
func (fs *fnState) qbPrologue() {
	for _, s := range fs.proc.Locals {
		if at, ok := s.Type.(*types.ArrayType); ok && s.Implicit {
			fs.store(s, fs.implicitArray(at, s.Base))
		}
	}
}

// staticArray lowers a QB DIM with bounds of a static array (SUB ... STATIC).
// It allocates only while the array is still empty, so the elements survive
// later calls.
func (fs *fnState) staticArray(sym *sema.Symbol, dv *ast.DimVar) {
	t := arrayOf(sym)
	h, dh := fs.arrHeap(t)
	n := fs.dop(ir.OpDataLen, ir.I32, dh, fs.sget(h, fs.load(sym), 0))
	alloc, done := fs.f.NewBlock(), fs.f.NewBlock()
	fs.branch(fs.v(ir.OpEq, ir.I32, n, fs.i32(0)), alloc, done)
	fs.start(alloc)
	fs.dimArray(sym, dv)
	fs.jump(done)
	fs.start(done)
}
```

- [ ] **Step 6: Hook the existing lowering**

Edit: `internal/wasbas/lower/ssa.go`

Old:
```go
	// Exceptions (E3): the state of catchable mode, nil outside it.
	exc *excFn
}
```
New:
```go
	// Exceptions (E3): the state of catchable mode, nil outside it.
	exc *excFn

	// QB (P4b C3): the GOSUB return stack of this procedure, nil until first use.
	qb *qbFn
}
```

Edit: `internal/wasbas/lower/closures.go`

Old:
```go
func (fs *fnState) keyIR(key any) ir.Type {
	if c, ok := key.(cellKey); ok {
		return ir.Ref(fs.l.cellHeap(c.sym.Type))
	}
	return fs.l.irType(fs.varType(key))
}
```
New:
```go
func (fs *fnState) keyIR(key any) ir.Type {
	if v, ok := key.(*irVar); ok {
		return v.t
	}
	if c, ok := key.(cellKey); ok {
		return ir.Ref(fs.l.cellHeap(c.sym.Type))
	}
	return fs.l.irType(fs.varType(key))
}
```

Edit: `internal/wasbas/lower/closures.go`

Old:
```go
	if c, ok := key.(cellKey); ok {
		t := c.sym.Type
		return fs.atEntry(func() *ir.Value { return fs.newCell(t, fs.zero(t)) })
	}
	return fs.zeroAtEntry(fs.varType(key))
```
New:
```go
	if v, ok := key.(*irVar); ok {
		return fs.atEntry(func() *ir.Value { return fs.zeroOf(v.t) })
	}
	if c, ok := key.(cellKey); ok {
		t := c.sym.Type
		return fs.atEntry(func() *ir.Value { return fs.newCell(t, fs.zero(t)) })
	}
	return fs.zeroAtEntry(fs.varType(key))
```

Edit: `internal/wasbas/lower/stmt.go`

Old:
```go
	default:
		panic(internalf("statement %T is not lowered", s))
```
New:
```go
	default:
		fs.qbStmt(s)
```

Edit: `internal/wasbas/lower/stmt.go`

Old:
```go
func (fs *fnState) print(s *ast.PrintStmt) {
	newline := true
```
New:
```go
func (fs *fnState) print(s *ast.PrintStmt) {
	if s.Using != nil {
		panic(internalf("PRINT USING is not lowered"))
	}
	if s.File != nil {
		panic(internalf("file output is not lowered"))
	}
	newline := true
```

Edit: `internal/wasbas/lower/stmt.go`

Old:
```go
		case ',':
			fs.host("wb.print_zone")
			newline = false
```
New:
```go
		case ',':
			fs.printZone(s)
			newline = false
```

Edit: `internal/wasbas/lower/stmt.go`

Old:
```go
	if newline {
		fs.host("wb.print_str", fs.strConst("\n"))
	}
```
New:
```go
	if newline {
		fs.printStr(s, fs.strConst("\n"))
	}
```

Edit: `internal/wasbas/lower/stmt.go`

Old:
```go
	fs.host("wb.print_str", v)
	if qbNum {
		// QBasic prints a space after every number (CR-C8).
		fs.host("wb.print_str", fs.strConst(" "))
	}
```
New:
```go
	fs.printStr(e, v)
	if qbNum {
		// QBasic prints a space after every number (CR-C8).
		fs.printStr(e, fs.strConst(" "))
	}
```

Edit: `internal/wasbas/lower/stmt.go`

Old:
```go
		if sym.Storage == sema.StorageStatic {
			continue
		}
```
New:
```go
		if sym.Storage == sema.StorageStatic {
			if dv.Dims != nil && fs.l.qbAt(dv) {
				fs.staticArray(sym, dv) // QB: allocated on the first run only
			}
			continue
		}
```

Edit: `internal/wasbas/lower/expr.go`

Old:
```go
	case *ast.CallExpr:
		if _, ok := info.Indexes[e]; ok {
```
New:
```go
	case *ast.CallExpr:
		if sym := info.ArrayArgs[e]; sym != nil {
			return fs.load(sym), sym.Type // QB "a()": the whole array
		}
		if _, ok := info.Indexes[e]; ok {
```

Edit: `internal/wasbas/lower/expr.go`

Old:
```go
	case builtins.BindRtlib:
		if ov.Stmt {
			args = append(args, fs.stmtVal())
		}
		return fs.rt(ov.Target, args...), ov.Result
	case builtins.BindHost:
		if ov.Stmt && !ov.ErrCode {
			args = append(args, fs.stmtVal()) // P3-12: the host raises the error itself
		}
		v := fs.host(ov.Target, args...)
		if ov.ErrCode {
			fs.raiseIfNonZero(v)
			return nil, types.TVoid
		}
		return v, ov.Result
```
New:
```go
	case builtins.BindRtlib:
		if ov.Stmt {
			args = append(args, fs.stmtVal())
		}
		args = fs.fitRt(ov.Target, args) // QB overloads: Single arguments of f64 targets (B.2)
		return fs.fitResult(fs.rt(ov.Target, args...), ov.Result), ov.Result
	case builtins.BindHost:
		if ov.Stmt && !ov.ErrCode {
			args = append(args, fs.stmtVal()) // P3-12: the host raises the error itself
		}
		args = fs.fitHost(ov.Target, args)
		v := fs.host(ov.Target, args...)
		if ov.ErrCode {
			fs.raiseIfNonZero(v)
			return nil, types.TVoid
		}
		return fs.fitResult(v, ov.Result), ov.Result
```

Edit: `internal/wasbas/lower/calls.go`

Old:
```go
	f := fs.target(c)
	args, outs := fs.callArgs(c, len(c.Proc.Params))
	return fs.finishCall(c, f, nil, args, outs)
```
New:
```go
	f := fs.preludeTarget(c)
	args, outs := fs.callArgs(c, len(c.Proc.Params))
	fs.dropExtra(c)
	return fs.finishCall(c, f, nil, args, outs)
```

Edit: `internal/wasbas/lower/lower.go`

Old:
```go
		case g.Type.Kind == ir.KRef:
			v = fs.zero(s.Type)
```
New:
```go
		case g.Type.Kind == ir.KRef:
			v = fs.initialValue(s)
```

Edit: `internal/wasbas/lower/lower.go`

Old:
```go
	fs.memberPrologue()
	if p.Role == sema.RoleLambda {
```
New:
```go
	fs.memberPrologue()
	fs.qbPrologue()
	if p.Role == sema.RoleLambda {
```

Edit: `internal/wasbas/lower/io.go`

Old:
```go
		k := fs.i32(int64(i))
		if item.String {
			fs.dop(ir.OpDataSet, ir.Void, kh, kd, k, fs.i32(1))
		} else {
			fs.dop(ir.OpDataSet, ir.Void, nh, nd, k, fs.f64(item.Num))
		}
```
New:
```go
		k := fs.i32(int64(i))
		isStr, num := dataKind(item)
		if isStr {
			fs.dop(ir.OpDataSet, ir.Void, kh, kd, k, fs.i32(1))
		} else {
			fs.dop(ir.OpDataSet, ir.Void, nh, nd, k, fs.f64(num))
		}
```

- [ ] **Step 7: Run the conformance subset, the lint and rtlib, and see them pass**

```bash
go test ./internal/wasbas/conformance -run 'TestConformance/cases/qb_' -count=1
```
Expected: `ok  aurago/internal/wasbas/conformance`. All 21 `qb_*` cases (15 new, 6 from C2) pass at L0, L1, L2 (three chaos seeds) and L2-release, and build for three profiles.

```bash
go test ./internal/wasbas/conformance -run '(?i)(TestCorpusLint|TestCorpusCounts|TestCorpusCoverage)' -count=1
```
Expected: `ok  aurago/internal/wasbas/conformance`.

```bash
go test ./internal/wasbas/rtlib/ -count=1
```
Expected: `ok  aurago/internal/wasbas/rtlib`. `TestEveryFunctionVerifies` now also builds `rt_str_mid_set`.

- [ ] **Step 8: Generate the `qb_gosub` golden (`-update`) and review it**

```bash
go test ./internal/wasbas/lower/ -run '(?i)(TestIRGoldens)/(qb_gosub)' -count=1 -update
```
Expected: `ok  aurago/internal/wasbas/lower`. It writes `internal/wasbas/testdata/ir/qb_gosub.l0.ir` and `qb_gosub.l1.ir`.

Review checklist. Open both files and confirm each point; stop and report if any fails:
1. **`$qb_gosub_push` (L0):**
   - It takes `(ref $data_i32, i32, i32, i32)` and returns `ref $data_i32`.
   - Its blocks are:
     - `test.null` → `data.new` of `const.i32 16`;
     - `data.len` then `ge.u top, n` → `ge.u n, 65536` → a block with `raise` of `const.i32 28` and `unreachable`;
     - `mul n, 2` → `data.new` → `data.copy`;
     - a join block with one ref param, `data.set`, `return`.
2. **Push sites in `$main`:** exactly two `call @$qb_gosub_push(…)`, with id arguments `const.i32 1` (the GOSUB) and `const.i32 2` (inside the ON's push block). After each comes an `add` of top and 1. There is no `$wb_exc` test after them.
3. **The ON statement:**
   - `gt.u` of the index and 255 branches to a block that raises `const.i32 5`.
   - Then `switch n [cont2, push, push] default cont2`.
   - The push block calls the helper, computes `sub n, 1`, and ends in `switch … [Twice, Done] default Done`.
4. **Each RETURN:**
   - `eq top, 0` → a block that raises `const.i32 3`;
   - `sub top, 1`, then `data.get` on the stack;
   - `sub id, 1`, then `switch … [cont1, cont2] default <block raising 3>`.
   - The two continuation blocks have block params for the stack and `top`.
5. **Output.** PRINT ends in `call.host wb.print_str` of `" "` after the number. This is the same host call as before C3, because the redirect table sends `qbPrintStr` to `wb.print_str`.
6. **`qb_gosub.l1.ir`:**
   - Both RETURN switches and both ON switches are still there.
   - `$qb_gosub_push` keeps its 16/65536/28 constants.
   - Nothing else changed in other goldens.

```bash
go test ./internal/wasbas/lower/ -count=1
```
Expected: `ok  aurago/internal/wasbas/lower`. This covers:
- every golden, unchanged, including `qb_small` (its PRINT pieces still lower to `call.host wb.print_str`);
- `qb_gosub` without `-update`;
- `TestBuiltinBindings`;
- the lowering tests.

- [ ] **Step 9: Format check and commit**

```bash
gofmt -l internal/wasbas/lower internal/wasbas/rtlib
```
Expected: no output.

**Tests this task breaks:** none.
- **Modern IR is unchanged:**
  - `printStr`/`printZone` emit the old host calls;
  - `fitRt`/`fitHost`/`fitResult` are no-ops for modern overloads, whose types match their targets (`TestBuiltinBindings`);
  - `dataKind`, `initialValue`, `qbPrologue`, `preludeTarget` and `dropExtra` reduce to the old code.
- **QB input of C2 is unchanged:** `qb_small` keeps its golden.
- **No Node run.** C3 needs no `npm run test:wasbas` (accepted amendment: C2 and C4 only).
- **No `--html-only` run,** because no hashed handbook input changes (P4b-23).

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): GOSUB, ON, raw DATA, SWAP, MID\$, WRITE, ERROR, implicit and STATIC arrays, QB call fitting and the redirect table (P4b C3)" -- internal/wasbas/lower/qb_stmts.go internal/wasbas/lower/qb_gosub.go internal/wasbas/lower/qb_redirect.go internal/wasbas/lower/qb_calls.go internal/wasbas/lower/qb_data.go internal/wasbas/lower/qb_arrays.go internal/wasbas/lower/stmt.go internal/wasbas/lower/expr.go internal/wasbas/lower/calls.go internal/wasbas/lower/lower.go internal/wasbas/lower/ssa.go internal/wasbas/lower/closures.go internal/wasbas/lower/io.go internal/wasbas/rtlib/qbstr.go internal/wasbas/testdata/conformance/qb_gosub_basic.bas internal/wasbas/testdata/conformance/qb_gosub_basic.out internal/wasbas/testdata/conformance/qb_gosub_return_err.bas internal/wasbas/testdata/conformance/qb_gosub_return_err.out internal/wasbas/testdata/conformance/qb_on_goto.bas internal/wasbas/testdata/conformance/qb_on_goto.out internal/wasbas/testdata/conformance/qb_on_gosub.bas internal/wasbas/testdata/conformance/qb_on_gosub.out internal/wasbas/testdata/conformance/qb_on_range_err.bas internal/wasbas/testdata/conformance/qb_on_range_err.out internal/wasbas/testdata/conformance/qb_data_raw.bas internal/wasbas/testdata/conformance/qb_data_raw.out internal/wasbas/testdata/conformance/qb_data_raw_err.bas internal/wasbas/testdata/conformance/qb_data_raw_err.out internal/wasbas/testdata/conformance/qb_swap.bas internal/wasbas/testdata/conformance/qb_swap.out internal/wasbas/testdata/conformance/qb_mid_assign.bas internal/wasbas/testdata/conformance/qb_mid_assign.out internal/wasbas/testdata/conformance/qb_write.bas internal/wasbas/testdata/conformance/qb_write.out internal/wasbas/testdata/conformance/qb_shared.bas internal/wasbas/testdata/conformance/qb_shared.out internal/wasbas/testdata/conformance/qb_static_sub.bas internal/wasbas/testdata/conformance/qb_static_sub.out internal/wasbas/testdata/conformance/qb_def_fn.bas internal/wasbas/testdata/conformance/qb_def_fn.out internal/wasbas/testdata/conformance/qb_error_stmt.bas internal/wasbas/testdata/conformance/qb_error_stmt.out internal/wasbas/testdata/conformance/qb_implicit_array.bas internal/wasbas/testdata/conformance/qb_implicit_array.out internal/wasbas/testdata/ir/qb_gosub.bas internal/wasbas/testdata/ir/qb_gosub.l0.ir internal/wasbas/testdata/ir/qb_gosub.l1.ir
```
Expected:
- **`detect-changes`** lists only the `lower` and `rtlib` symbols edited above, and its result is neither `partial` nor `truncated`. If it is, re-run it.
- **The commit** holds exactly these 47 paths.

### Task C4: QBasic RND, code page 437 CHR$/ASC and the `qb` prelude module

**Files:**
- Create:
  - `internal/wasbas/rtlib/qbrnd.go`
  - `internal/wasbas/rtlib/cp437.go`
  - `internal/wasbas/prelude/qb.bas`
  - `internal/wasbas/testdata/conformance/`:
    - `qb_rnd_default.bas` / `.out`
    - `qb_rnd_randomize.bas` / `.out`
    - `qb_chr_asc.bas` / `.out`
    - `qb_chr_range_err.bas` / `.out`
    - `qb_console_forms.bas` / `.out` / `.screen`
    - `qb_sleep_keys.bas` / `.out`
    - `qb_input_chars.bas` / `.out`
- Modify:
  - `internal/wasbas/prelude/prelude.go` (`Modules`, plus a new embed var)
  - `internal/wasbas/prelude/prelude_test.go` (the `uses` map)
  - `internal/wasbas/testdata/ir/qb_small.l0.ir`, `qb_small.l1.ir`, `qb_gosub.l0.ir`, `qb_gosub.l1.ir` (regenerated, CR-C7)
- Test:
  - the `qb_` conformance subset, then the corpus lint, counts and coverage;
  - `go test` on the `rtlib`, `prelude` and `lower` packages;
  - `TestCheckProject*` in `sema`;
  - `npm run test:wasbas` (once, at the end of batch 4).

**Minimal tests (§12 C4):** exactly the §12 set.
- **7 `qb_*` programs:**
  - RND without RANDOMIZE and with `RANDOMIZE 1`, the first 5 values pinned (2 programs);
  - CP437 `CHR$`/`ASC`/`STRING$`, plus a range error (2 programs);
  - `CLS`/`COLOR`/`LOCATE` with omitted values;
  - `SLEEP` and `INPUT$` with `keys=` (2 programs).
- **One `prelude_test.go` entry:** `uses["qb"]` makes `TestModulesCompile` compile `qb.bas` in a minimal QB program. The program calls every BindPrelude target, so the parameter lists of `qb.bas` are also checked against the B.2 overloads.

**Out of scope for C4:** C4 edits no file under `lower/`. Part D's anchors stay byte-identical: the `fs.mark` block and the ThrowStmt case in `lower/stmt.go`, and `l.unwindPass()` and `l.seedRNG()` in `lower/lower.go`. `seedRNG` keeps matching only the modern names, so QB programs never seed xoshiro.

**Design notes the steps rely on:**
- **RND state.**
  - `$rt_qbrnd` holds `state XOR &H50000`. The zero-initialized global therefore means the start state &H50000 (§7.5), and no code runs at program start.
  - A step is `(s * &HFD43FD + &HC39EC3) AND &HFFFFFF`. The product is computed in i32 and wraps; the low 24 bits stay exact.
  - The value is `s / 2^24` as an f64. It is exact in f32, so C3's `fitResult` makes it the overload's Single without rounding.
- **Pinned values** (computed by hand from research-qb-rnd.md):
  - Default chain: 11837123, 8949370, 9722709, 4858052, 5065847.
  - `RANDOMIZE 1` gives state 4190208 (&H3FF000), then 12832451, 1769082, 10292053, 15732932, 1801335.
  - `RANDOMIZE 1` again, now with low byte &H77, gives 4190327.
  - `RND(-1)` gives 3758214 every time.
  - The programs print `CLNG(RND * 16777216)`. That is exact, and integer text does not change when E1 switches QB number text.
- **The CP437 table exists twice.**
  - `rtlib/cp437.go` has it as runes; `CHR$` and `ASC` use it.
  - `qb.bas` has it as hex text; `STRING$(n, code)` uses it.
  - `qb_chr_asc` checks both against each other for all 256 codes, and also checks `ASC(CHR$(i)) = i`.
- **Error locations.** Errors that `qb.bas` raises (`CLS 3`, `STRING$(n, 300)`, `INPUT$(0)`, `COLOR 99` through `wb.color`) are reported at the `qb.bas` statement. That is the P4a rule for every prelude error. So no C4 program expects such an error; the one error case uses rtlib's `CHR$`, which reports the user's line.

- [ ] **Step 1: Impact analysis for `prelude.Modules`**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "Modules" --direction upstream --repo .
```
Expected:
- Callers: `sema.(*checker).preludeModules`, `manual.PreludeNames` and the two prelude tests. Risk LOW or MEDIUM.
- On HIGH or CRITICAL: stop and report.
- On UNKNOWN, or a result that mixes in other `Modules` symbols: confirm with the command below and continue. Expected: exactly 4 hits (`manual/run.go`, `prelude/exceptions_test.go`, `prelude/prelude_test.go`, `sema/prelude.go`).

```bash
git grep -n "prelude.Modules()" -- internal/wasbas
```

- [ ] **Step 2: Write the seven conformance programs**

File: `internal/wasbas/testdata/conformance/qb_rnd_default.bas`
```basic
'$DIALECT: QB
' qb_rnd_default: RND starts from state &H50000 (pinned); RND(1) steps, RND(0) repeats, RND(-1) reseeds
FOR i% = 1 TO 4
    PRINT CLNG(RND * 16777216);
NEXT
PRINT CLNG(RND(1) * 16777216); CLNG(RND(0) * 16777216); "|"
PRINT CLNG(RND(-1) * 16777216); CLNG(RND(-1) * 16777216); "|"
```

File: `internal/wasbas/testdata/conformance/qb_rnd_default.out`
```text
 11837123  8949370  9722709  4858052  5065847  5065847 |
 3758214  3758214 |
```

File: `internal/wasbas/testdata/conformance/qb_rnd_randomize.bas`
```basic
'$DIALECT: QB
' qb_rnd_randomize: RANDOMIZE n sets state bits 8-23 from n and keeps the low byte (pinned chain)
RANDOMIZE 1
PRINT CLNG(RND(0) * 16777216); "|"
FOR i% = 1 TO 5
    PRINT CLNG(RND * 16777216);
NEXT
PRINT "|"
RANDOMIZE 1
PRINT CLNG(RND(0) * 16777216); "|"
RANDOMIZE TIMER
RANDOMIZE
PRINT RND < 1; "|"
```

File: `internal/wasbas/testdata/conformance/qb_rnd_randomize.out`
```text
 4190208 |
 12832451  1769082  10292053  15732932  1801335 |
 4190327 |
-1 |
```

File: `internal/wasbas/testdata/conformance/qb_chr_asc.bas`
```basic
'$DIALECT: QB
' qb_chr_asc: CHR$, ASC and STRING$ use code page 437 for 128-255; both tables agree
PRINT CHR$(65); CHR$(219); CHR$(176); CHR$(225); CHR$(227); "|"
PRINT ASC("A"); ASC(CHR$(219)); ASC(CHR$(128)); ASC("é"); "|"
PRINT STRING$(3, 219); STRING$(2, "xy"); STRING$(2, 65); "|"
n% = 0
FOR i% = 0 TO 255
    IF STRING$(1, i%) <> CHR$(i%) OR ASC(CHR$(i%)) <> i% THEN n% = n% + 1
NEXT
PRINT n%; "|"
```

File: `internal/wasbas/testdata/conformance/qb_chr_asc.out`
```text
A█░ßπ|
 65  219  128  130 |
███xxAA|
 0 |
```

File: `internal/wasbas/testdata/conformance/qb_chr_range_err.bas`
```basic
'$DIALECT: QB
' qb_chr_range_err: CHR$ takes codes 0 to 255; 256 raises error 5 at the calling line
' expect-error: 5 @ 6
PRINT ASC(CHR$(255)); "|"
x% = 256
PRINT CHR$(x%)
```

File: `internal/wasbas/testdata/conformance/qb_chr_range_err.out`
```text
 255 |
```

File: `internal/wasbas/testdata/conformance/qb_console_forms.bas`
```basic
'$DIALECT: QB
' qb_console_forms: CLS, COLOR and LOCATE with omitted values; COLOR 16-31 drops the blink bit
PRINT "gone"
CLS 2
PRINT "gone too"
CLS
COLOR 20, 1
COLOR , 0
COLOR 7
PRINT "first"
LOCATE 3, 5
PRINT "here"
LOCATE 2, 3, 1
PRINT "mid"
LOCATE , 10
PRINT "col";
LOCATE 5
PRINT "row5"
```

File: `internal/wasbas/testdata/conformance/qb_console_forms.out`
```text
gone
gone too
first
here
mid
colrow5
```

File: `internal/wasbas/testdata/conformance/qb_console_forms.screen`
```text
first
  mid
    here col

            row5
```
(Line 4 of the `.screen` file is empty. Line 5 starts with 12 spaces. The text is the same as `io_cls_locate.screen`.)

File: `internal/wasbas/testdata/conformance/qb_sleep_keys.bas`
```basic
'$DIALECT: QB
' qb_sleep_keys: SLEEP n waits n seconds; SLEEP and SLEEP 0 wait for a key and take it
' wasbas: keys=abc
SLEEP 2
PRINT TIMER; "|"
SLEEP
SLEEP 0
PRINT TIMER; INKEY$; "|"
```

File: `internal/wasbas/testdata/conformance/qb_sleep_keys.out`
```text
 2 |
 2 c|
```

File: `internal/wasbas/testdata/conformance/qb_input_chars.bas`
```basic
'$DIALECT: QB
' qb_input_chars: INPUT$(n) takes the next n keys, without echo
' wasbas: keys=xyz12
a$ = INPUT$(2)
b$ = INPUT$(3)
PRINT a$; "|"; b$; "|"; LEN(INKEY$); "|"
```

File: `internal/wasbas/testdata/conformance/qb_input_chars.out`
```text
xy|z12| 0 |
```

Every file ends with one newline and contains no CR.

Why these outputs:
- The headless Timer starts at 0 and moves only through Sleep.
- The queued keys are there from the start, so `SLEEP` and `SLEEP 0` take `a` and `b` at once without advancing the clock.
- `COLOR 20` would be error 5 in `wb.color` without the 16–31 mapping.

- [ ] **Step 3: Add the `qb` program to `TestModulesCompile`**

Edit: `internal/wasbas/prelude/prelude_test.go`

Old:
```go
	"vec": "Dim a As Vec2 = Vec2(3, 4)\n" +
```
New:
```go
	"qb": "'$DIALECT: QB\n" +
		"CLS\n" +
		"COLOR 20, 1\n" +
		"LOCATE 2, 3\n" +
		"SLEEP 1\n" +
		"RANDOMIZE 3\n" +
		"PRINT STRING$(2, 219); STRING$(2, \"ab\"); INPUT$(1); CHR$(200); ASC(\"x\"); RND; RND(0)\n",
	"vec": "Dim a As Vec2 = Vec2(3, 4)\n" +
```

Without this entry, `TestModulesCompile` would fail once `Modules()` returns `qb` ("qb: no program in uses").

- [ ] **Step 4: Run the tests and see them fail**

```bash
go test ./internal/wasbas/conformance -run 'TestConformance/cases/qb_' -count=1
```
Expected: FAIL, and only the seven new cases fail.
- Cases that need `qb.bas` (`qb_console_forms`, `qb_sleep_keys`, `qb_input_chars`, the `STRING$` lines of `qb_chr_asc`) stop with WB9001: the `qb` procedure is missing.
- `qb_rnd_*`, `qb_chr_range_err` and the `CHR$` lines stop on `rtlib: unknown function rt_qbrnd` / `rt_qb_chr`. That is WB9001 through the lowering guard; if the test binary stops on that panic instead, it is the same expected failure.
- The 21 older `qb_` cases still pass.

`go test ./internal/wasbas/prelude/` still passes at this point, because `TestModulesCompile` only visits the modules that `Modules()` returns.

- [ ] **Step 5: Add the QB generator and the CP437 functions to rtlib**

File: `internal/wasbas/rtlib/qbrnd.go`
```go
package rtlib

import "aurago/internal/wasbas/ir"

// QBasic's RND and RANDOMIZE for QB files (P4b-19, research-qb-rnd.md): a
// 24-bit linear congruential generator. The global $rt_qbrnd holds the state
// XOR &H50000, so its zero initial value is the start state &H50000 and no
// code runs at program start. Modern files keep xoshiro128** (rng.go).

func init() {
	register("rt_qbrnd", ">d", buildQBRnd)
	register("rt_qbrnd_arg", "d>d", buildQBRndArg)
	register("rt_qbrnd_seed", "d>", buildQBRndSeed)
	register("rt_qbrnd_timer", ">", func(g *fn) {
		g.call("rt_qbrnd_seed", g.host("timer"))
		g.ret()
	})
}

// qbRndStart is the state before the first RANDOMIZE (P4b-19; unverified
// against QBasic and pinned by conformance).
const qbRndStart = 0x50000

func qbRndGlobal(m *ir.Module) *ir.Global { return global(m, "$rt_qbrnd", ir.I32) }

// qbState reads the generator state.
func (g *fn) qbState() *ir.Value {
	return g.bin(ir.OpXor, g.gget(qbRndGlobal(g.m)), g.i32(qbRndStart))
}

// setQBState stores the generator state s.
func (g *fn) setQBState(s *ir.Value) {
	g.gset(qbRndGlobal(g.m), g.bin(ir.OpXor, s, g.i32(qbRndStart)))
}

// qbStep stores and returns (s * &HFD43FD + &HC39EC3) AND &HFFFFFF. The i32
// product wraps, which keeps the low 24 bits exact.
func (g *fn) qbStep(s *ir.Value) *ir.Value {
	n := g.bin(ir.OpAnd, g.add(g.mul(s, g.i32(0xFD43FD)), g.i32(0xC39EC3)), g.i32(0xFFFFFF))
	g.setQBState(n)
	return n
}

// qbValue is s / 2^24, exact in f64 and in f32.
func (g *fn) qbValue(s *ir.Value) *ir.Value {
	return g.mul(g.v(ir.OpI2F, ir.F64, s), g.f64(1.0/16777216.0))
}

// buildQBRnd is RND: one step, then the new value.
func buildQBRnd(g *fn) {
	g.ret(g.qbValue(g.qbStep(g.qbState())))
}

// buildQBRndArg is RND(x): x < 0 takes the bits of Single x, adds the top byte
// to the low 24 bits and steps; x = 0 repeats the last value; else it steps.
func buildQBRndArg(g *fn) {
	x := g.p(0)
	zero := g.f64(0)
	reseed := func() vals {
		b := g.v(ir.OpBits, ir.I32, g.v(ir.OpF2F, ir.F32, x))
		s := g.add(g.bin(ir.OpAnd, b, g.i32(0xFFFFFF)), g.bin(ir.OpShrU, b, g.i32(24)))
		return vals{g.qbValue(g.qbStep(s))}
	}
	other := func() vals {
		return g.ifElse(g.cmp(ir.OpEq, x, zero), []ir.Type{ir.F64},
			func() vals { return vals{g.qbValue(g.qbState())} },
			func() vals { return vals{g.qbValue(g.qbStep(g.qbState()))} })
	}
	r := g.ifElse(g.cmp(ir.OpLt, x, zero), []ir.Type{ir.F64}, reseed, other)
	g.ret(r[0])
}

// buildQBRndSeed is RANDOMIZE n: with x the bits of Double n, state bits 8-23
// become ((x >> 24) XOR (x >> 40)) AND &HFFFF00; the low byte is kept.
func buildQBRndSeed(g *fn) {
	x := g.v(ir.OpBits, ir.I64, g.p(0))
	h := g.wrap(g.bin(ir.OpXor, g.bin(ir.OpShrU, x, g.i64(24)), g.bin(ir.OpShrU, x, g.i64(40))))
	hi := g.bin(ir.OpAnd, h, g.i32(0xFFFF00))
	lo := g.bin(ir.OpAnd, g.qbState(), g.i32(0xFF))
	g.setQBState(g.bin(ir.OpOr, hi, lo))
	g.ret()
}
```

File: `internal/wasbas/rtlib/cp437.go`
```go
package rtlib

import "aurago/internal/wasbas/ir"

// QB's CHR$ and ASC use code page 437 (P4b-18): codes 0-127 are ASCII and
// codes 128-255 are the characters of cp437High. prelude/qb.bas keeps the same
// table as hex text for STRING$(n, code); qb_chr_asc checks that they agree.

func init() {
	register("rt_qb_chr", "ii>s", buildQBChr)
	register("rt_qb_asc", "si>i", buildQBAsc)
}

// cp437High holds the Unicode characters of codes 128 to 255, all in the BMP.
var cp437High = [128]rune{
	0x00C7, 0x00FC, 0x00E9, 0x00E2, 0x00E4, 0x00E0, 0x00E5, 0x00E7, 0x00EA, 0x00EB, 0x00E8, 0x00EF, 0x00EE, 0x00EC, 0x00C4, 0x00C5,
	0x00C9, 0x00E6, 0x00C6, 0x00F4, 0x00F6, 0x00F2, 0x00FB, 0x00F9, 0x00FF, 0x00D6, 0x00DC, 0x00A2, 0x00A3, 0x00A5, 0x20A7, 0x0192,
	0x00E1, 0x00ED, 0x00F3, 0x00FA, 0x00F1, 0x00D1, 0x00AA, 0x00BA, 0x00BF, 0x2310, 0x00AC, 0x00BD, 0x00BC, 0x00A1, 0x00AB, 0x00BB,
	0x2591, 0x2592, 0x2593, 0x2502, 0x2524, 0x2561, 0x2562, 0x2556, 0x2555, 0x2563, 0x2551, 0x2557, 0x255D, 0x255C, 0x255B, 0x2510,
	0x2514, 0x2534, 0x252C, 0x251C, 0x2500, 0x253C, 0x255E, 0x255F, 0x255A, 0x2554, 0x2569, 0x2566, 0x2560, 0x2550, 0x256C, 0x2567,
	0x2568, 0x2564, 0x2565, 0x2559, 0x2558, 0x2552, 0x2553, 0x256B, 0x256A, 0x2518, 0x250C, 0x2588, 0x2584, 0x258C, 0x2590, 0x2580,
	0x03B1, 0x00DF, 0x0393, 0x03C0, 0x03A3, 0x03C3, 0x00B5, 0x03C4, 0x03A6, 0x0398, 0x03A9, 0x03B4, 0x221E, 0x03C6, 0x03B5, 0x2229,
	0x2261, 0x00B1, 0x2265, 0x2264, 0x2320, 0x2321, 0x00F7, 0x2248, 0x00B0, 0x2219, 0x00B7, 0x221A, 0x207F, 0x00B2, 0x25A0, 0x00A0,
}

// cp437Table is a string constant of the 128 characters, one UTF-16 unit each.
func (g *fn) cp437Table() *ir.Value { return g.cstr(string(cp437High[:])) }

// buildQBChr is CHR$(n): n outside 0-255 raises 5.
func buildQBChr(g *fn) {
	n, stmt := g.p(0), g.p(1)
	g.raiseIf(g.cmp(ir.OpGtU, n, g.i32(255)), 5, stmt)
	hi := g.sget(g.cp437Table(), g.sub(g.max(n, g.i32(128)), g.i32(128)))
	g.ret(g.snew(g.i32(1), g.sel(g.cmp(ir.OpLt, n, g.i32(128)), n, hi)))
}

// buildQBAsc is ASC(s): "" raises 5. It returns the code page 437 code of the
// first character, or its UTF-16 unit when code page 437 has no such character.
func buildQBAsc(g *fn) {
	s, stmt := g.p(0), g.p(1)
	g.raiseIf(g.cmp(ir.OpEq, g.slen(s), g.i32(0)), 5, stmt)
	u := g.sget(s, g.i32(0))
	t := g.cp437Table()
	end := g.i32(128)
	i := g.while(vals{g.i32(0)},
		func(v vals) *ir.Value {
			return g.bin(ir.OpAnd, g.cmp(ir.OpLt, v[0], end), g.cmp(ir.OpNe, g.sget(t, g.min(v[0], g.i32(127))), u))
		},
		func(v vals) vals { return vals{g.add(v[0], g.i32(1))} })[0]
	keep := g.bin(ir.OpOr, g.cmp(ir.OpLt, u, end), g.cmp(ir.OpEq, i, end))
	g.ret(g.sel(keep, u, g.add(i, end)))
}
```
(The loop clamps the read index with `min(i, 127)`. When `i` reaches 128 the condition is already false, so the extra read stays in bounds.)

```bash
go test ./internal/wasbas/rtlib/ -count=1
```
Expected: `ok  aurago/internal/wasbas/rtlib`. `TestEveryFunctionVerifies` now also builds and verifies the six new functions. `TestGlobalsAndImports` and `TestFrozenSignatures` are unchanged.

- [ ] **Step 6: Create `qb.bas` and register it**

File: `internal/wasbas/prelude/qb.bas`
```basic
' qb.bas: the QB console forms of the prelude (P4b-18, P4b-20). Sema binds
' CLS, COLOR, LOCATE, SLEEP, INPUT$ and STRING$ in QB files to these
' procedures (builtins.BindPrelude). The file is modern BASIC: every procedure
' is Private and uses only __Raise and modern builtins.

' SLEEP n waits n seconds; SLEEP and SLEEP 0 wait for a key and consume it.
Private Sub __QbSleep(seconds As Integer)
    If seconds > 0 Then
        Dim ms As Integer = Min(seconds, 2147483) * 1000
        Sleep ms
    Else
        Do While InKey() = ""
            Sleep 10
        Loop
    End If
End Sub

' INPUT$(n) reads n keys without echo and waits until they are there.
Private Function __QbInputChars(count As Integer) As String
    If count < 1 OrElse count > 32767 Then __Raise(5)
    Dim r As String = ""
    Dim k As String
    Do While Len(r) < count
        k = InKey()
        If k = "" Then
            Sleep 10
        Else
            r = r & k
        End If
    Loop
    Return r
End Function

' CLS [n]: -1 means omitted; 0, 1 and 2 all clear the text screen.
Private Sub __QbCls(mode As Integer)
    If mode < -1 OrElse mode > 2 Then __Raise(5)
    Cls
End Sub

' COLOR [f][, b]: -1 keeps a colour; f 16-31 is f - 16 (no blinking).
Private Sub __QbColor(fore As Integer, back As Integer)
    Dim f As Integer = fore
    If f >= 16 AndAlso f <= 31 Then f = f - 16
    Color f, back
End Sub

' LOCATE [row][, col]: 0 (omitted) keeps the coordinate (CR-C5). Arguments
' 3 to 5 never arrive here: lowering evaluates and drops them.
Private Sub __QbLocate(row As Integer, col As Integer)
    Dim r As Integer = row
    Dim c As Integer = col
    If r = 0 Then r = -1
    If c = 0 Then c = -1
    Locate r, c
End Sub

' STRING$(n, code): code is a code page 437 character, 0-255.
Private Function __QbString(count As Integer, code As Integer) As String
    If code < 0 OrElse code > 255 Then __Raise(5)
    Return String(count, __QbCp(code))
End Function

' STRING$(n, s$): n copies of the first character of s$.
Private Function __QbStringS(count As Integer, s As String) As String
    Return String(count, s)
End Function

' __QbCp is the character of code page 437 code 0-255. Codes 128-255 come from
' a table of 4-digit hex UTF-16 units; rtlib/cp437.go holds the same table.
' It stays the last procedure of the file: E1 appends after it.
Private Function __QbCp(code As Integer) As String
    If code < 128 Then Return Chr(code)
    Dim t As String = "00C700FC00E900E200E400E000E500E700EA00EB00E800EF00EE00EC00C400C5"
    t = t & "00C900E600C600F400F600F200FB00F900FF00D600DC00A200A300A520A70192"
    t = t & "00E100ED00F300FA00F100D100AA00BA00BF231000AC00BD00BC00A100AB00BB"
    t = t & "259125922593250225242561256225562555256325512557255D255C255B2510"
    t = t & "25142534252C251C2500253C255E255F255A25542569256625602550256C2567"
    t = t & "2568256425652559255825522553256B256A2518250C25882584258C25902580"
    t = t & "03B100DF039303C003A303C300B503C403A6039803A903B4221E03C603B52229"
    t = t & "226100B1226522642320232100F7224800B0221900B7221A207F00B225A000A0"
    Dim v As Integer = 0
    Dim i As Integer
    For i = 1 To 4
        v = v * 16 + InStr("0123456789ABCDEF", Mid(t, (code - 128) * 4 + i, 1)) - 1
    Next
    Return Chr(v)
End Function
```
**E1 anchor:** the `__QbCp` block, from its three comment lines to the final `End Function`, is the last text in the file. E1 uses it as its Old text and appends the PRINT USING code after it.

Check that `qb.bas` mentions none of the other prelude modules' Public names (`Exception`, `RuntimeError`, `List`, `Map`, `Set`, `Queue`, `Stack`, `Vec2`, `Vec3`). Otherwise the inclusion scan in `sema/prelude.go` would pull those modules into every QB program.

Edit: `internal/wasbas/prelude/prelude.go`

Old:
```go
//go:embed vec.bas
var vecText string

// Modules returns the prelude modules in their fixed order (exceptions,
// collections, vec). Every call returns a fresh slice.
func Modules() []Module {
	return []Module{
		{Name: "exceptions", Path: "@prelude/exceptions.bas", Text: exceptionsText, Names: []string{"Exception", "RuntimeError"}},
		{Name: "collections", Path: "@prelude/collections.bas", Text: collectionsText, Names: []string{"List", "Map", "Set", "Queue", "Stack"}},
		{Name: "vec", Path: "@prelude/vec.bas", Text: vecText, Names: []string{"Vec2", "Vec3"}},
	}
}
```
New:
```go
//go:embed vec.bas
var vecText string

//go:embed qb.bas
var qbText string

// Modules returns the prelude modules in their fixed order (exceptions,
// collections, vec, qb). Every call returns a fresh slice. The qb module has
// no Public names: sema includes it whenever a user file is QB (P4b-20).
func Modules() []Module {
	return []Module{
		{Name: "exceptions", Path: "@prelude/exceptions.bas", Text: exceptionsText, Names: []string{"Exception", "RuntimeError"}},
		{Name: "collections", Path: "@prelude/collections.bas", Text: collectionsText, Names: []string{"List", "Map", "Set", "Queue", "Stack"}},
		{Name: "vec", Path: "@prelude/vec.bas", Text: vecText, Names: []string{"Vec2", "Vec3"}},
		{Name: "qb", Path: "@prelude/qb.bas", Text: qbText},
	}
}
```

- [ ] **Step 7: Run the tests and see them pass**

```bash
go test ./internal/wasbas/prelude/ -count=1
```
Expected: `ok  aurago/internal/wasbas/prelude`. `TestModulesCompile` compiles `uses["qb"]` with no diagnostics, its module keys contain `@prelude/qb`, and `TestInclusionScan` is unchanged (modern programs never include `qb`).

```bash
go test ./internal/wasbas/conformance -run 'TestConformance/cases/qb_' -count=1
```
Expected: `ok  aurago/internal/wasbas/conformance`. All 28 `qb_` cases pass (C2's 6, C3's 15 and these 7). Each runs at L0, L1, L2 with three chaos seeds and L2-release, and builds for three profiles. Every older `qb_` case now includes `qb.bas` and still passes.

```bash
go test ./internal/wasbas/conformance -run '(?i)(TestCorpusLint|TestCorpusCounts|TestCorpusCoverage)' -count=1
```
Expected: `ok  aurago/internal/wasbas/conformance`.

```bash
go test ./internal/wasbas/sema/ -run '(?i)(TestCheckProject)' -count=1
```
Expected: `ok  aurago/internal/wasbas/sema`. The "qb dialect" case and `TestCheckProjectQBModule` now include `qb.bas`; it adds no diagnostic, and `QBFiles` still holds only the user file.

- [ ] **Step 8: Regenerate the `qb_small` and `qb_gosub` goldens (`-update`, CR-C7) and review them**

```bash
go test ./internal/wasbas/lower/ -run '(?i)(TestIRGoldens)/(qb_small|qb_gosub)' -count=1
```
Expected: FAIL in both subtests with a golden mismatch. Every QB program now lowers the eight `qb.bas` procedures.

```bash
go test ./internal/wasbas/lower/ -run '(?i)(TestIRGoldens)/(qb_small|qb_gosub)' -count=1 -update
git diff --stat -- internal/wasbas/testdata/ir
```
Expected: `ok  aurago/internal/wasbas/lower`. The stat lists exactly `qb_small.l0.ir`, `qb_small.l1.ir`, `qb_gosub.l0.ir` and `qb_gosub.l1.ir`.

Review checklist. Open the diff of each file and confirm every point; stop and report if any fails:
1. **The diff only adds material.** `func @$main` and, in `qb_gosub`, `func @$qb_gosub_push` have the same blocks and instructions as before. Only `string #`, `stmt #`, `file` and `import` numbers may differ.
2. **The eight new functions** are present:
   - `func @@qb.__QbSleep(i32) -> () kind=user`
   - `@@qb.__QbInputChars(i32) -> (ref $str)`
   - `@@qb.__QbCls(i32) -> ()`
   - `@@qb.__QbColor(i32, i32) -> ()`
   - `@@qb.__QbLocate(i32, i32) -> ()`
   - `@@qb.__QbString(i32, i32) -> (ref $str)`
   - `@@qb.__QbStringS(i32, ref $str) -> (ref $str)`
   - `@@qb.__QbCp(i32) -> (ref $str)`
3. **New supporting entries:**
   - imports, among them `wb.inkey`, `wb.sleep`, `wb.cls`, `wb.color` and `wb.locate`;
   - strings `""`, `"0123456789ABCDEF"` and the eight 64-digit hex rows;
   - `stmt` entries in `@prelude/qb.bas`;
   - the modern rtlib functions that `qb.bas` uses (`$rt_str_chr`, `$rt_str_string_s`, `$rt_str_mid3`, `$rt_str_instr2` with `$rt_str_instr_at`, `$rt_str_eq`, `$rt_str_concat`).
4. **No modern RNG.** `$main` gets no `call @$rt_rnd_seed` at its top, and no `$rt_qb*` function appears (neither program uses RND or CHR$).
5. **L1.** Each `.l1.ir` holds the same eight `@@qb` functions in optimized form (L1 removes no functions), and the `$main` changes from C2 and C3 are unchanged.

```bash
go test ./internal/wasbas/lower/ -count=1
```
Expected: `ok  aurago/internal/wasbas/lower`. This covers every golden without `-update`: the modern goldens are unchanged, and the two regenerated ones match. It also runs `TestBuiltinBindings` and the lowering tests.

- [ ] **Step 9: Run the Node suite (end of batch 4)**

```bash
npm run test:wasbas
```
Expected: the last line is `wasbas: <n> cases, <r> runs, <d> demos OK`, where `<n>` is 22 more than in C2's run (C3's 15 cases and these 7). This is the first wasm run of:
- the GOSUB helper, `rt_str_mid_set` and the other C3 code;
- the QB generator;
- `qb.bas` with its suspending `Sleep` calls in the prelude.

- [ ] **Step 10: Format check and commit**

```bash
gofmt -l internal/wasbas/rtlib internal/wasbas/prelude
```
Expected: no output.

**Tests this task breaks:**
- `TestIRGoldens/qb_small` and `/qb_gosub` break; Step 8 regenerates them (CR-C7).
- `TestModulesCompile` would break without `uses["qb"]`; Step 3 adds it.
- Nothing else:
  - modern programs never include `qb`;
  - QB sema tests only gain a module with no diagnostics;
  - `manual.PreludeNames` finds no public type in `qb.bas`, so the handbook name set and hash do not change (P4b-23). There is no `--html-only` run.

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): QBasic RND, code page 437 CHR\$/ASC and the qb prelude module (P4b C4)" -- internal/wasbas/rtlib/qbrnd.go internal/wasbas/rtlib/cp437.go internal/wasbas/prelude/qb.bas internal/wasbas/prelude/prelude.go internal/wasbas/prelude/prelude_test.go internal/wasbas/testdata/conformance/qb_rnd_default.bas internal/wasbas/testdata/conformance/qb_rnd_default.out internal/wasbas/testdata/conformance/qb_rnd_randomize.bas internal/wasbas/testdata/conformance/qb_rnd_randomize.out internal/wasbas/testdata/conformance/qb_chr_asc.bas internal/wasbas/testdata/conformance/qb_chr_asc.out internal/wasbas/testdata/conformance/qb_chr_range_err.bas internal/wasbas/testdata/conformance/qb_chr_range_err.out internal/wasbas/testdata/conformance/qb_console_forms.bas internal/wasbas/testdata/conformance/qb_console_forms.out internal/wasbas/testdata/conformance/qb_console_forms.screen internal/wasbas/testdata/conformance/qb_sleep_keys.bas internal/wasbas/testdata/conformance/qb_sleep_keys.out internal/wasbas/testdata/conformance/qb_input_chars.bas internal/wasbas/testdata/conformance/qb_input_chars.out internal/wasbas/testdata/ir/qb_small.l0.ir internal/wasbas/testdata/ir/qb_small.l1.ir internal/wasbas/testdata/ir/qb_gosub.l0.ir internal/wasbas/testdata/ir/qb_gosub.l1.ir
```
Expected:
- `detect-changes` lists `prelude.Modules`, the new `rtlib` symbols and the test var `uses`, and nothing under `lower/`. Its result is neither `partial` nor `truncated`; if it is, re-run it.
- The commit holds exactly these 24 paths.

## Self-review

**Part 0 coverage**
- **§12, as minimal sets:**
  - C1: `interp/narrow_test.go`.
  - C2: 4 `num_small_*`, 6 `qb_int_*`, golden `qb_small`.
  - C3: 15 `qb_*`, golden `qb_gosub`.
  - C4: 7 `qb_*` (RND pins with and without `RANDOMIZE 1`, CP437, console forms with omitted values, SLEEP and INPUT$ with `keys=`), plus `uses["qb"]` in `prelude_test.go`.
- **§7:**
  - §7.1 is C1.
  - §7.2: C2 covers IR types, small arithmetic, conversions, QB comparisons, fixed strings and lower bounds. C3 covers GOSUB, ON, SWAP, MID$, ERROR, WRITE, the redirect table and the dialect of a node.
  - §7.5: C2 has `rt_str_fix`, C3 `rt_str_mid_set`, C4 the RND functions, CP437 and `$rt_qbrnd`.
  - §9 `qb.bas` is C4, except PRINT USING, which is E1.
  - §7.3 and §7.4 belong to Part D, §7.6 to P4c.

**Placeholder scan:** no TBD, TODO or "similar to" text. `<n>`, `<r>` and `<d>` in the npm expectations stand for the runner's counts.

**Type consistency**
- The rtlib names and signatures match §7.5, including `rt_str_mid_set`'s MaxLen amendment.
- The `qb.bas` procedures match the B.2 overloads in names, Integer parameters and results. `uses["qb"]` calls each of them through sema's `preludeCall`.
- The C2 and C3 helper names (`qbAt`, `qbNumText`, `preludeTarget`, `qbRedirect`, `preludeFunc`, `fitResult`, `fitRt`) keep their files and signatures.
- C4 edits nothing in `lower/`, so Part D's anchors are untouched.

**Contract amendments (all of Part C)**
- **C2 (accepted):**
  - `qbAt` lives in `lower/small.go`.
  - `qbNumText` lives in `lower/qb_numtext.go`.
  - npm runs in C2 and C4; CR-C2's "no npm" sentence is withdrawn.
- **C3 (accepted):**
  1. Error 28 is fatal and not catchable.
  2. `rt_str_mid_set` uses MaxLen for an omitted length, and n < 0 raises 5.
  3. The extra helper names stay.
  4. SWAP copies TYPE contents.
  5. `staticArray` is QB-only.
  6. `qbPrologue` does not check `Proc.QB`.
- **C4 (new):**
  1. `rt_qb_asc` returns the UTF-16 unit when the first character is not in code page 437. §7.5 is silent on this.
  2. `SLEEP n` with n > 0 always waits n seconds; a key does not end it early, because no host call can look at a key without taking it. This belongs in §3.11 next to the "consumes the key" difference.
  3. `INPUT$(n)` raises 5 for n outside 1..32767, and `CLS n` raises 5 for n outside -1..2.
  4. The §12 test "`qb.bas` compiles alone" is `TestModulesCompile`'s `uses["qb"]` entry. Because it calls every target, it also pins them; there is no separate test for that.
  5. **Open point for the coordinator:** errors raised inside `qb.bas` (`CLS 3`, `STRING$(n, 300)`, `INPUT$(0)`, `COLOR 99`) report the `qb.bas` statement, as every prelude error does since P4a. D1's Line/File and D2's ERL would show that location, not the user's line.
- **CR-C7 stands:** any later change to `qb.bas` (E1's PRINT USING) regenerates every `testdata/ir/qb_*` golden, and that includes D's `qb_onerror`.
