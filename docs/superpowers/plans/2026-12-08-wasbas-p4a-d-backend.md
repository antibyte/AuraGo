# WasBas P4a — Part D: Back end

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Carry the P4a language through the WasBas back end (Part 0 §8), so that it runs the same at L0, L1 and L2, in interp and in wasm:
- **IR.** A subtypable class heap kind `HClass`, plus `ref.cast`, `ref.eq` and the six `test.X` ops. Verifier, printer, optimizer, codegen and interp all handle them (D1).
- **Lowering of classes.** Allocation, constructors, init procs, fields, `Shared` members, methods, properties, operators, TYPE members, `Me`, `Nothing` and `Is` (D2). Then CHA, the `$virt_`/`$iface_`/`$isa_` dispatchers, class and interface casts, and `TypeOf` (D3).
- **More lowering.** Enums, `For Each`, array literals and array results, `ParamArray`, named arguments and user overloads (D4). Closures with cells, environments and `$call_<k>` (D5). Generic instances, the prelude intrinsics and `$eq_<T>` (D6).
- **Corpus.** `cls_`, `fn_` and `gen_` conformance programs, and the IR golden `classes`.

Programs without P4a constructs lower to byte-identical IR. Every existing IR, L2 and debug-map golden stays unchanged, and so do the 203 conformance outputs.

**Architecture:**
- **IR (D1).**
  - `HClass` is a struct kind with `Super`. Its super's fields are an exact prefix of its own, and `Super.Index < Index`.
  - The verifier stays exact everywhere except the object operand of `struct.get`/`struct.set`, which may be any derived class. An upcast is an explicit `ref.cast`. Codegen emits nothing for it (wasm subtyping accepts the operand), and interp passes it (change request 4).
  - `OpConstNull` becomes legal at every level.
  - `test.X` ops share their conditions with the checks. Codegen splits `overflowCond`/`f2iCond` out of `checkOverflow`/`checkF2I` without changing a byte. Interp computes the check condition, and `constFold` folds a test whose check provably passes to 0.
  - No wasm package edit is needed (change request 5). Interp is finished in D1: Part 0 §3 forbids D edits to `interp` after D1.
- **Class layout (D2).**
  - `Object = class {cid}` is the root. `C_<IRName>` extends its base, or `Object`, and its fields are `cid` followed by `ClassType.Fields`, so IR field index = `Field.Index + 1`.
  - Class heap types are created in `Program.Classes` order, so a base always comes first. `Object` is created only when a program has a class, so old programs keep their type list.
- **Names.**
  - Every function is named by `Proc.IRName()`. For module procedures that equals today's `modulePrefix(p.Module)+p.Name`.
  - Statics keep today's names unless their Proc is a member, an overload or a lambda.
- **New code in new files.**
  - `lower/classes.go`, `members.go`, `refs.go` (D2); `dispatch.go`, `casts.go` (D3); `foreach.go`, `literals.go` (D4); `closures.go` (D5); `intrinsics.go` (D6).
  - Existing lowering functions only get small hooks, and every Go file stays ≤ 800 lines.
- **Dispatchers** are `FuncGen` functions built with `l.genFunc`. They switch on `cid − first id` and end in a `Switch` whose impossible cases are `Unreachable`. Each case does `ref.cast`, then a direct `OpCall`.

**Tech Stack:** Go 1.27.4, module `aurago`, standard library only. Git Bash runs the commit helper.

**Tasks and batches** (Part 0 §14 renumbered; change request 2). Part 0's D2 is too large for one task, so it is split, and every later number moves up by one:

| Task | Content | Batch | Needs |
|---|---|---|---|
| D1 | IR `HClass`, `ref.cast`, `ref.eq`, `test.X`; verifier, printer, opt, codegen, interp | 1 | P3 + modules |
| D2 | class core: heap types, `$new_C_…`, ctors, init, fields, Shared, direct method calls, properties, operators, TYPE members, `Me`, `Nothing`, `Is` | 3 | B1–B5 |
| D3 | CHA, `$virt_`, `$iface_`, `$isa_`, casts, `TypeOf`, IR golden `classes`, callgraph comment | 3 | D2 |
| D4 | enums, For Each, array literals/results/assignment, ParamArray, named args, user overloads | 3 | D3 |
| D5 | closures: cells, environments, lambdas, `$call_<k>` | 4 | D4, C2 |
| D6 | generic instances, `__Equals`/`__Hash`/`__Raise`, `$eq_<T>`, `$hash_str`, prelude programs | 4 | D5, C3, C4 |

Tests (Part 0 §12, remapped):
- D1: one Go module test, plus the bad-`Super`-prefix verifier row;
- D2: ≥ 10 `cls_` programs;
- D3: ≥ 10 `cls_` programs and the IR golden `classes`;
- D4: ≥ 15 programs (5 `cls_`, 6 `fn_`, 4 `gen_`), with no lambdas or generics;
- D5: ≥ 8 `fn_` programs;
- D6: ≥ 12 `gen_` programs.

**Files:**
- Modify `internal/wasbas/ir/types.go`: `HClass`, `HeapType.DerivesFrom` (D1)
- Modify `internal/wasbas/ir/module.go`: `Module.ClassType` (D1)
- Modify `internal/wasbas/ir/ops.go`: eight new ops, `TestOf`, `CheckOf` (D1)
- Modify `internal/wasbas/ir/verify.go`: hooks for `HClass`, `const.null` at every level, struct ops on derived classes, the new ops (D1)
- Create `internal/wasbas/ir/verify_refs.go`: the verifier rules for `HClass` and the new ops (D1)
- Modify `internal/wasbas/ir/print.go`: class type lines, `ref.cast`, `test.overflow.<k>`, `test.f2i.<t>` (D1)
- Modify `internal/wasbas/ir/ir_test.go`: op table size 81 (D1)
- Modify `internal/wasbas/ir/verify_test.go`: the bad-`Super`-prefix row replaces "const null at L0" (D1)
- Modify `internal/wasbas/codegen/types.go`: `subType` for `HClass` (D1)
- Modify `internal/wasbas/codegen/select.go`: cases for the new ops; `overflowCond` and `f2iCond` split out (D1)
- Create `internal/wasbas/codegen/refs.go`: `refCast`, `testCond` (D1)
- Create `internal/wasbas/codegen/classes_test.go`: the D1 module test (D1)
- Modify `internal/wasbas/interp/compile.go`, `exec.go`: three opcodes and their hooks (D1)
- Create `internal/wasbas/interp/refs.go`: compile and run `ref.cast`, `ref.eq`, `test.X` (D1)
- Modify `internal/wasbas/opt/constfold.go`: `foldValue` hook (D1)
- Create `internal/wasbas/opt/tests.go`: `foldTest` (D1)
- Modify `internal/wasbas/lower/lower.go`: `run` (class types, Shared globals, IR names, statics), `irType`, `paramTypes`, `lowerProc`, `mainPrologue` (D2; enums D4; function types and lambdas D5)
- Modify `internal/wasbas/lower/ssa.go`: `zero`, `constVal` (D2, D4)
- Modify `internal/wasbas/lower/expr.go`: hooks in `exprT`, `natural`, `ident`, `unary`, `convert`, `intOf`, `toStr`, `call` (D2–D6)
- Modify `internal/wasbas/lower/stmt.go`: `statement`, `lvalue`, `assign`, `callStmt`, `printValue` (D2, D4)
- Modify `internal/wasbas/lower/calls.go`: `userCall` through `fs.callFunc`, receivers, ParamArray packs (D2, D4)
- Create `internal/wasbas/lower/classes.go`: class heap types, `$new_C_…`, constructors, init procs, Shared initializers (D2)
- Create `internal/wasbas/lower/members.go`: fields, Shared members, direct method calls, accessors, user operators, TYPE members, `T(args)` (D2)
- Create `internal/wasbas/lower/refs.go`: `Me`, `Nothing`, reference conversions, `Is`/`IsNot` (D2)
- Create `internal/wasbas/lower/dispatch.go`: CHA, `$virt_…`, `$iface_…`, `$isa_…` (D3)
- Create `internal/wasbas/lower/casts.go`: class tests, `TypeOf`, `DirectCast`, `CType`, `TryCast`, `testCast`, `instanceOf`, `isaFunc` (D3)
- Create `internal/wasbas/lower/foreach.go`: For Each over arrays and Count/Item objects (D4)
- Create `internal/wasbas/lower/literals.go`: array literals, ParamArray packing, array assignment and `Dim b = <array>` (D4)
- Create `internal/wasbas/lower/closures.go`: cells, environments, lambda functions, closures, `$call_<k>` (D5)
- Create `internal/wasbas/lower/intrinsics.go`: `__Equals`, `__Hash`, `__Raise`, `$eq_<T>`, `$hash_str` (D6)
- Modify `internal/wasbas/resume/callgraph.go`: header comment only (D3)
- Create `internal/wasbas/testdata/ir/classes.bas`, `classes.l0.ir`, `classes.l1.ir` (D3; change request 1)
- Create `internal/wasbas/testdata/conformance/cls_*.bas` + `.out` (D2, D3, D4), `fn_*.bas` + `.out` (D4, D5), `gen_*.bas` + `.out` (D4, D6)

---

## Part 0 change requests

1. **IR golden path (§3 rows D and E).**
   - **Change:** Part 0 names `internal/wasbas/lower/testdata/ir/classes.bas`. The IR golden test globs `filepath.Join("..", "testdata", "ir", "*.bas")` from package `lower` (`internal/wasbas/lower/golden_test.go:57`), so the programs live in `internal/wasbas/testdata/ir/`. D writes `internal/wasbas/testdata/ir/classes.bas`, `classes.l0.ir` and `classes.l1.ir`.
   - **Also affected:** Part E's `try` golden.
2. **Task split (§14 and §12).**
   - **Change:** D1–D6 replace D1–D5, as in the table above. Part 0's D2 becomes D2 (class core) and D3 (dispatch and casts), and Part 0's D3–D5 become D4–D6.
   - **Batches:** D1 is batch 1, D2–D4 batch 3, D5–D6 batch 4. The batch 4 note becomes "D5 needs C2; D6 needs C3–C4". The batch 5 note becomes "E3 needs D2–D6".
   - **§12 rows:** D2 "`cls_` ≥ 10"; D3 "`cls_` ≥ 10 + IR golden `classes`"; D4 "`cls_`/`fn_`/`gen_` ≥ 15"; D5 "`fn_` ≥ 8"; D6 "`gen_` ≥ 12". Row C4 reads "covered by D6's `gen_` programs".
   - **Why:** the class lowering does not fit one reviewable task or one chunk.
3. **Dynamic-array defaults (§8.2 against P4a-6).**
   - **Change:** §8.2 says `$new_C_…` sets "null otherwise", and Part B's C4 table says `Nothing` converts to null for arrays. P4a-6 says the default is "an empty dynamic array reference", and lowering has never made a null array: `zero` returns `emptyArray` (`internal/wasbas/lower/ssa.go:259-262`), and `$new_<T>` gives dynamic-array TYPE fields `fs.zero` (`structs.go:36-50`). So D gives dynamic-array fields, and `Nothing` converted to an array type, an empty array of that type. Only class, interface and function values are null.
4. **Exact operand types (§8.1).**
   - **Change:** §8.1 widens only `struct.get`/`set`. Every other verifier rule stays exact: `arg` (`ir/verify.go:398-402`), edges (`:311`), returns (`:356`), calls (`:587`). Lowering writes an explicit `ref.cast` upcast wherever a derived class value flows into a slot typed by a base class, by an interface, or by `Object` (`Ref(Object)`). That covers arguments, returns, block arguments, stores and globals.
   - **Implementation:** codegen emits nothing for a `ref.cast` whose operand's class derives from the target (`codegen/refs.go`, D1), so wasm sees plain subtyping; interp passes it.
   - **Rule:** `ref.cast` requires related classes, in either direction. `Env` and `Env_…` are `HClass`, so environment casts fit the rule.
5. **No wasm package edit.** §8.1 expects validator and encoder work. It already exists:
   - `ref.eq` pops two `eqref` (`wasm/validate_func.go:431-434`);
   - `ref.cast` pops the target's top type (`wasm/validate_gc.go:166-176`);
   - struct supertypes are encoded and validated for frames today (`codegen/types.go:78-82`).
   D1's test proves that calls, locals, returns, `struct.get` on a subtype and `ref.eq` validate. §3 row D keeps its `wasm/*` permission unused.
6. **`$hash_str` is a generated function (§7.3).** §7.3 calls the String hash "an rtlib function", but `internal/wasbas/rtlib` is not in Part D's write set (§3). D6 builds FNV-1a over UTF-16 units as the `FuncGen` `$hash_str` in `lower/intrinsics.go`. It is pure IR, so every engine gives the same result.
7. **Records D5 and D6 expect from Part C.** No Part C plan was available to this writer; if Part C names them differently, the coordinator maps them.
   - `Info.Lambdas map[*ast.LambdaExpr]*sema.Proc`. Each lambda Proc has `Role == RoleLambda`, `Parent`, `UsesMe`, `Params`, `Result`, and `Body` (nil for a single-line lambda, whose `LambdaExpr.Expr` lowering evaluates).
   - `Captures` lists every outer symbol that the lambda or a lambda nested in it uses. A middle lambda therefore forwards the cells its inner lambdas need.
   - `Proc.IRName()` of a lambda is `<Parent.IRName()>$lambda<k>` (Part B C5: "Part C adds the lambda case").
   - `Symbol.Captured` marks every captured local and parameter.
   - A function value has type `*types.Signature` (Kind `Proc`), and `Info.Types[lambda]` is its signature.
   - A closure call is `Info.Calls[node] = Call{Kind: CallClosure, Recv: <function-value expression>, Args, Result}`.
   - An intrinsic call is `Info.Calls[callExpr] = Call{Kind: CallIntrinsic, Args, Result}`. Lowering identifies it by the callee identifier's name (`__Equals`, `__Hash`, `__Raise`, case-insensitive), so Part C needs no new `Call` field.
   - Generic instances are ordinary `ClassType`s in `Program.Classes` and Procs in `Program.Procs`. A template's `ClassDecl` statement has no `Program.ClassDecls` entry, and lowering skips it.

## Notes for Part E

These are the lowering hook points Part E extends in batch 5. All of them exist after D6.
1. **Checks.**
   - `fs.check` (ssa.go, overflow checks);
   - the direct `OpCheck*` emissions in `binary`, `f2i` and `convert` (expr.go) and in `elemLval` and `bound` (arrays.go);
   - `fs.checkNull(x)` (members.go, D2), which emits every error-91 check: receivers, fields, properties and closure calls.
   `ir.TestOf(op)` (D1) gives each check its test op. `test.X` takes the check's operands without the stmt id.
2. **Raises.** Every raise path goes through `fs.raise` (ssa.go). That includes `raiseIfNonZero`, the failed `DirectCast`/`CType` branch of `castExpr` (casts.go, D3: `testCast` sends a failure to a block that calls `fs.raise(fs.i32(13))`), and `__Raise` (intrinsics.go, D6).
3. **Calls that may throw.**
   - `fs.callFunc(f, args...)` (members.go, D2) emits every `OpCall` to a user procedure, method, accessor, operator, constructor, init proc, dispatcher (`$virt_…`, `$iface_…`, `$call_…`) or lambda; `userCall` (calls.go) goes through it.
   - rtlib calls go through `fs.rt` (ssa.go) and may raise.
   - These never throw: `$new_…` (`newStruct`, and the allocation in `fs.newObject`), `$copy_…` (`copyCall`), `$eq_…`, `$isa_…` and `$hash_str`.
4. **Function shape.** `lowerProc` (lower.go) creates `fs.exit` and returns `fs.results()`; the unwind exit belongs next to it. `$main` is the `FuncMain` lowered there, after `mainPrologue`.
5. **Statements.** `fs.statement` (stmt.go) is the switch for `TryStmt`/`ThrowStmt`; D adds `ExprStmt`, `ClassDecl` and `ForEachStmt` there. `exitStmt`, `continueStmt` and `returnStmt` (control.go) leave blocks through `fs.flow.loops` and `fs.exit`, and a `Finally` must intercept them. D4's For Each pushes `ast.BlockFor` like `For`.
6. **Objects.**
   - `fs.newObject(call)` (classes.go, D2) allocates with `$new_C_<IRName>` and runs the constructor; it is usable for `New RuntimeError(n)`.
   - `fs.fieldGet(obj, ct, f)` and `fs.fieldSet(obj, ct, f, v)` (members.go, D2) access an instance field of declaring class `ct`; they are usable for `__stmt`.
   - `fs.instanceOf(v, to)` (casts.go, D3) is the i32 class test for a non-Nothing object: the cid range test for a class, `$isa_<I>` for an interface. `Catch e As T` must test `test.null` first, as `testCast` and `typeOfExpr` do.
7. **Generated functions.** `l.genFunc` (structs.go) builds every `FuncGen`: `$new_…`, `$copy_…`, `$virt_…`, `$iface_…`, `$isa_…`, `$call_…`, `$eq_…` and `$hash_str`. These are the functions the unwind post-pass rewrites.

### Task D1: IR class types, reference ops and test ops

**Files:**
- Modify: `internal/wasbas/ir/types.go`, `internal/wasbas/ir/module.go`, `internal/wasbas/ir/ops.go`, `internal/wasbas/ir/verify.go`, `internal/wasbas/ir/print.go`
- Create: `internal/wasbas/ir/verify_refs.go`
- Modify: `internal/wasbas/codegen/types.go`, `internal/wasbas/codegen/select.go`
- Create: `internal/wasbas/codegen/refs.go`
- Modify: `internal/wasbas/interp/compile.go`, `internal/wasbas/interp/exec.go`
- Create: `internal/wasbas/interp/refs.go`
- Modify: `internal/wasbas/opt/constfold.go`
- Create: `internal/wasbas/opt/tests.go`
- Test: `internal/wasbas/codegen/classes_test.go` (create), `internal/wasbas/ir/verify_test.go`, `internal/wasbas/ir/ir_test.go`

- [ ] **Step 1: Write the module test**

The module is built by hand: `Object ← C_A ← C_B`. It exercises `ref.cast` up and down, `ref.eq` (two nulls are equal), `struct.get` on a subtype operand, call arguments and results across an upcast, and `test.bounds`. It is verified at L0, run in interp, then verified at L2 and emitted, and the wasm is validated. The exit code is 42 only when every step behaves.

File: `internal/wasbas/codegen/classes_test.go`
```go
package codegen

import (
	"context"
	"testing"

	"aurago/internal/wasbas/interp"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/wasm"
)

// classModule builds the class hierarchy Object <- C_A <- C_B by hand (Part 0 P4a §12, task D1).
// Up(b C_B) returns b as a C_A, Area(a C_A) reads a.x, and $main allocates a C_B, reads x through
// the base heap, calls both, casts the object up to Object and back down to C_B, compares
// references and runs test.bounds. The exit code is 42 only when every step behaves.
func classModule() *ir.Module {
	m := ir.NewModule("cls")
	obj := m.ClassType("Object", nil, []ir.Field{{Name: "cid", Type: ir.I32}})
	ca := m.ClassType("C_A", obj, []ir.Field{{Name: "cid", Type: ir.I32}, {Name: "x", Type: ir.I32}})
	cb := m.ClassType("C_B", ca, []ir.Field{{Name: "cid", Type: ir.I32}, {Name: "x", Type: ir.I32}, {Name: "y", Type: ir.I32}})
	main := m.NewFunc("$main", ir.FuncMain, nil, nil)
	area := m.NewFunc("Area", ir.FuncUser, []ir.Type{ir.Ref(ca)}, []ir.Type{ir.I32})
	up := m.NewFunc("Up", ir.FuncUser, []ir.Type{ir.Ref(cb)}, []ir.Type{ir.Ref(ca)})

	ae := area.Entry()
	ae.SetReturn(builder{ae}.heap(ir.OpStructGet, ir.I32, ca, 1, ae.Params[0]))
	ue := up.Entry()
	// An upcast: codegen emits no instruction, the return relies on wasm subtyping.
	ue.SetReturn(builder{ue}.heap(ir.OpRefCast, ir.Ref(ca), ca, 0, ue.Params[0]))

	me := main.Entry()
	b := builder{me}
	k := func(n int64) *ir.Value { return b.aux(ir.OpConstI32, ir.I32, n) }
	// cid 2, x 7, y 5
	o := b.heap(ir.OpStructNew, ir.Ref(cb), cb, 0, k(2), k(7), k(5))
	// 7: a C_B operand on the C_A heap
	x := b.heap(ir.OpStructGet, ir.I32, ca, 1, o)
	a := b.v(ir.OpCall, ir.Ref(ca), o)
	a.Func = up
	// 7
	ar := b.v(ir.OpCall, ir.I32, a)
	ar.Func = area
	root := b.heap(ir.OpRefCast, ir.Ref(obj), obj, 0, a)
	// A real downcast: ref.cast null $C_B.
	back := b.heap(ir.OpRefCast, ir.Ref(cb), cb, 0, root)
	// 5
	y := b.heap(ir.OpStructGet, ir.I32, cb, 2, back)
	// 1: the same object
	same := b.v(ir.OpRefEq, ir.I32, back, o)
	nb := b.heap(ir.OpConstNull, ir.Ref(cb), cb, 0)
	// 0: null is not the object
	diff := b.v(ir.OpRefEq, ir.I32, nb, o)
	nobj := b.heap(ir.OpConstNull, ir.Ref(obj), obj, 0)
	// A null passes a downcast, and two nulls are equal: 1.
	nul := b.heap(ir.OpRefCast, ir.Ref(cb), cb, 0, nobj)
	nulls := b.v(ir.OpRefEq, ir.I32, nul, nb)
	// 1: index 3 is out of range for length 3
	tb := b.v(ir.OpTestBounds, ir.I32, k(3), k(3))
	sum := b.v(ir.OpAdd, ir.I32, x, ar)
	sum = b.v(ir.OpAdd, ir.I32, sum, y)
	sum = b.v(ir.OpAdd, ir.I32, sum, b.v(ir.OpMul, ir.I32, same, k(10)))
	sum = b.v(ir.OpAdd, ir.I32, sum, b.v(ir.OpMul, ir.I32, diff, k(100)))
	sum = b.v(ir.OpAdd, ir.I32, sum, b.v(ir.OpMul, ir.I32, nulls, k(3)))
	sum = b.v(ir.OpAdd, ir.I32, sum, b.v(ir.OpMul, ir.I32, tb, k(10)))
	hostCall(m, me, "wb.end", ir.Void, sum)
	me.SetUnreachable()
	return m
}

func TestClassesRunAndValidate(t *testing.T) {
	m := classModule()
	if err := ir.Verify(m); err != nil {
		t.Fatalf("Verify at L0: %v", err)
	}
	r := interp.Run(context.Background(), m, interp.Options{})
	if r.Stop != interp.StopDone || r.ExitCode != 42 {
		t.Fatalf("interp: stop %s, exit code %d, internal %q", r.Stop, r.ExitCode, r.Internal)
	}
	m.Level = ir.L2
	if err := ir.Verify(m); err != nil {
		t.Fatalf("Verify at L2: %v", err)
	}
	out, err := Emit(m, Options{Profile: ir.ProfileRelease})
	if err != nil {
		t.Fatalf("Emit: %v", err)
	}
	if err := wasm.Validate(out.Wasm); err != nil {
		t.Fatalf("wasm validation: %v", err)
	}
}
```

- [ ] **Step 2: Update the IR tests that the new ops change**

Two existing tests change:
- `TestProfileLevelOpNames` pins the op table at 73 entries. The eight new ops make it 81, ending in `OpTestNarrow` = 80.
- `TestVerifyRejects` has a "const null at L0" row. Part 0 §8.1 makes `const.null` legal at every level, so that row would now fail with "Verify accepted a broken module". It is replaced by the rejection that §12 asks for: a class whose fields do not start with its super's fields.

Edit: `internal/wasbas/ir/ir_test.go`
Old:
```go
	if len(opNames) != int(OpLoadFrame)+1 || int(OpLoadFrame) != 72 {
		t.Fatalf("op table size %d, OpLoadFrame=%d", len(opNames), OpLoadFrame)
	}
	checks := map[Op]string{OpParam: "param", OpConstNull: "const.null", OpDivS: "div.s", OpAbsF: "abs", OpCheckOverflow: "check.overflow", OpStmtMark: "stmt", OpCallHost: "call.host", OpDataFill: "data.fill", OpLoadFrame: "frame.load", OpSaveFrame: "frame.save", OpGeU: "ge.u"}
```
New:
```go
	if len(opNames) != int(OpTestNarrow)+1 || int(OpLoadFrame) != 72 || int(OpTestNarrow) != 80 {
		t.Fatalf("op table size %d, OpLoadFrame=%d, OpTestNarrow=%d", len(opNames), OpLoadFrame, OpTestNarrow)
	}
	if c, ok := CheckOf(OpTestF2I); !ok || c != OpCheckF2I {
		t.Errorf("CheckOf(test.f2i) = %s", c)
	}
	checks := map[Op]string{OpParam: "param", OpConstNull: "const.null", OpDivS: "div.s", OpAbsF: "abs", OpCheckOverflow: "check.overflow", OpStmtMark: "stmt", OpCallHost: "call.host", OpDataFill: "data.fill", OpLoadFrame: "frame.load", OpSaveFrame: "frame.save", OpGeU: "ge.u", OpRefCast: "ref.cast", OpTestNarrow: "test.narrow"}
```

Edit: `internal/wasbas/ir/ir_test.go`
Old:
```go
	for o := OpParam; o <= OpLoadFrame; o++ {
```
New:
```go
	for o := OpParam; o <= OpTestNarrow; o++ {
```

Edit: `internal/wasbas/ir/verify_test.go`
Old:
```go
		{"const null at L0", "const.null", func(fx *fixture) {
			n := fx.b0.NewValue(OpConstNull, Ref(fx.m.StrType()))
			n.Heap = fx.m.StrType()
		}},
```
New:
```go
		{"class prefix", "does not start with the fields", func(fx *fixture) {
			a := fx.m.ClassType("C_A", nil, []Field{{Name: "cid", Type: I32}, {Name: "x", Type: I32}})
			fx.m.ClassType("C_B", a, []Field{{Name: "cid", Type: I32}, {Name: "x", Type: F64}})
		}},
```

- [ ] **Step 3: Run the tests and watch them fail**

```bash
go test ./internal/wasbas/ir/ ./internal/wasbas/codegen/ -count=1
```
Expected: FAIL with build errors such as `undefined: OpTestNarrow`, `undefined: CheckOf`, `fx.m.ClassType undefined` and `m.ClassType undefined (type *ir.Module has no field or method ClassType)`.

- [ ] **Step 4: Impact analysis of the functions this task edits**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "subType" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "checkOverflow" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "checkF2I" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "foldValue" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "typeLine" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "heapType" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "opText" --direction upstream --repo .
```
Expected: `risk: UNKNOWN` or LOW for each, since the index lacks most WasBas symbols. On HIGH or CRITICAL, stop and report. The verifier's `value`, codegen's `fctx.value`, interp's `compiler.value` and `run` also get hooks. Their names are too generic for the index, so treat them like UNKNOWN and confirm every edited function's callers with a scoped grep:

```bash
git grep -n -e "subType(" -e "checkOverflow(" -e "checkF2I(" -e "fc.value(" -- internal/wasbas/codegen
git grep -n -e "foldValue(" -- internal/wasbas/opt
git grep -n -e "heapType(" -e "typeLine(" -e "opText(" -e "v.value(" -- internal/wasbas/ir
git grep -n -e "c.value(" -e "it.run(" -- internal/wasbas/interp
```
Expected: callers inside their own package only. `subType` is called from `heapTypes`. `checkOverflow`/`checkF2I` are called from `fctx.value`. `foldValue` is called from `constFold`. `heapType`/`value` are called from the verifier's `module`/`function`. `typeLine` and `opText` are called from the printer. `c.value` is called from `compile`, and `it.run` from the call paths in interp. Then go on.

- [ ] **Step 5: IR types, the class constructor and the ops**

Edit: `internal/wasbas/ir/types.go`
Old:
```go
	HStruct
	HFrame
)
```
New:
```go
	HStruct
	HFrame
	HClass
)
```

Edit: `internal/wasbas/ir/types.go`
Old:
```go
	Fields []Field
	Super  *HeapType
}
```
New:
```go
	Fields []Field
	Super  *HeapType
}

// DerivesFrom reports whether h is b or reaches b through its Super chain.
func (h *HeapType) DerivesFrom(b *HeapType) bool {
	for k := h; k != nil; k = k.Super {
		if k == b {
			return true
		}
	}
	return false
}
```

Edit: `internal/wasbas/ir/module.go`
Old:
```go
// FrameBase returns "$frame" with the single field {state, i32}.
```
New:
```go
// ClassType returns the class type with this exact name, creating it on first use. fields is the
// full field list and starts with the fields of super (nil for a root class). Lowering may create
// a class with nil fields first and set Fields before the module is verified.
func (m *Module) ClassType(name string, super *HeapType, fields []Field) *HeapType {
	if h := m.findType(name); h != nil && h.Kind == HClass {
		return h
	}
	return m.addType(&HeapType{Kind: HClass, Name: name, Super: super, Fields: append([]Field(nil), fields...)})
}

// FrameBase returns "$frame" with the single field {state, i32}.
```

Edit: `internal/wasbas/ir/ops.go`
Old:
```go
	OpSaveFrame
	OpLoadFrame
)
```
New:
```go
	OpSaveFrame
	OpLoadFrame
	OpRefCast
	OpRefEq
	OpTestBounds
	OpTestNull
	OpTestDivZero
	OpTestOverflow
	OpTestF2I
	OpTestNarrow
)
```

Edit: `internal/wasbas/ir/ops.go`
Old:
```go
	"frame.save",
	"frame.load",
}
```
New:
```go
	"frame.save",
	"frame.load",
	"ref.cast",
	"ref.eq",
	"test.bounds",
	"test.null",
	"test.divzero",
	"test.overflow",
	"test.f2i",
	"test.narrow",
}
```

Edit: `internal/wasbas/ir/ops.go`
Old:
```go
// isL2Op reports the ops allowed only in resumable L2 functions.
```
New:
```go
// TestOf returns the test op of check op o (OpTestBounds for OpCheckBounds, and so on). A test
// op takes the check's operands without the stmt id and yields 1 exactly when the check would
// raise (Part 0 P4a §8.1).
func TestOf(o Op) (Op, bool) {
	if o >= OpCheckBounds && o <= OpCheckNarrow {
		return OpTestBounds + (o - OpCheckBounds), true
	}
	return OpInvalid, false
}

// CheckOf returns the check op of test op o; it is the inverse of TestOf.
func CheckOf(o Op) (Op, bool) {
	if o >= OpTestBounds && o <= OpTestNarrow {
		return OpCheckBounds + (o - OpTestBounds), true
	}
	return OpInvalid, false
}

// isL2Op reports the ops allowed only in resumable L2 functions.
```

- [ ] **Step 6: Verifier rules**

Edit: `internal/wasbas/ir/verify.go`
Old:
```go
		for _, f := range h.Fields {
			v.storable(f.Type, "field "+f.Name+" of $"+h.Name)
		}
	default:
		v.failf("type $%s has unknown kind %d", h.Name, uint8(h.Kind))
```
New:
```go
		for _, f := range h.Fields {
			v.storable(f.Type, "field "+f.Name+" of $"+h.Name)
		}
	case HClass:
		v.classType(h)
	default:
		v.failf("type $%s has unknown kind %d", h.Name, uint8(h.Kind))
```

Edit: `internal/wasbas/ir/verify.go`
Old:
```go
	case OpConstNull:
		v.check(x, m.Level == L2, "const.null is only allowed at L2")
		v.want(x, 0)
		v.result(x, Ref(v.heap(x, HString, HData, HArray, HStruct, HFrame)))
```
New:
```go
	case OpConstNull:
		v.want(x, 0)
		v.result(x, Ref(v.heap(x, HString, HData, HArray, HStruct, HFrame, HClass)))
```

Edit: `internal/wasbas/ir/verify.go`
Old:
```go
	case OpStructNew:
		h := v.heap(x, HStruct, HArray, HFrame)
```
New:
```go
	case OpStructNew:
		h := v.heap(x, HStruct, HArray, HFrame, HClass)
```

Edit: `internal/wasbas/ir/verify.go`
Old:
```go
	case OpStructGet:
		v.want(x, 1)
		h := v.heap(x, HStruct, HArray, HFrame)
		v.arg(x, 0, Ref(h))
```
New:
```go
	case OpStructGet:
		v.want(x, 1)
		h := v.heap(x, HStruct, HArray, HFrame, HClass)
		v.object(x, h)
```

Edit: `internal/wasbas/ir/verify.go`
Old:
```go
	case OpStructSet:
		v.want(x, 2)
		h := v.heap(x, HStruct, HArray, HFrame)
		v.arg(x, 0, Ref(h))
```
New:
```go
	case OpStructSet:
		v.want(x, 2)
		h := v.heap(x, HStruct, HArray, HFrame, HClass)
		v.object(x, h)
```

Edit: `internal/wasbas/ir/verify.go`
Old:
```go
	default:
		v.check(x, false, "unknown op")
	}
```
New:
```go
	default:
		v.check(x, v.refOp(x), "unknown op")
	}
```

File: `internal/wasbas/ir/verify_refs.go`
```go
package ir

// classType checks an HClass (Part 0 P4a §8.1): storable fields, an earlier HClass as Super, and
// the fields of Super as an exact prefix of the fields.
func (v *verifier) classType(h *HeapType) {
	for _, f := range h.Fields {
		v.storable(f.Type, "field "+f.Name+" of $"+h.Name)
	}
	s := h.Super
	if s == nil {
		return
	}
	if !v.types[s] || s.Kind != HClass || s.Index >= h.Index {
		v.failf("class type $%s must extend an earlier class type", h.Name)
	}
	if len(s.Fields) > len(h.Fields) {
		v.failf("class type $%s does not start with the fields of $%s", h.Name, s.Name)
	}
	for i, f := range s.Fields {
		if !h.Fields[i].Type.Equal(f.Type) {
			v.failf("class type $%s does not start with the fields of $%s", h.Name, s.Name)
		}
	}
}

// object checks the object operand of struct.get and struct.set: Ref(h), or a reference to a
// class derived from h when h is a class.
func (v *verifier) object(x *Value, h *HeapType) {
	t := x.Args[0].Type
	if h.Kind == HClass && t.Kind == KRef && t.Heap != nil && t.Heap.Kind == HClass && t.Heap.DerivesFrom(h) {
		return
	}
	v.arg(x, 0, Ref(h))
}

// refOp checks the P4a reference and test ops and reports false for every other op. A test op
// takes the operands of its check without the trailing stmt id and yields an i32.
func (v *verifier) refOp(x *Value) bool {
	a := x.Args
	switch x.Op {
	case OpRefCast:
		v.want(x, 1)
		h := v.heap(x, HClass)
		src := a[0].Type
		v.check(x, src.Kind == KRef && src.Heap != nil && src.Heap.Kind == HClass, "needs a class reference operand")
		v.check(x, src.Heap.DerivesFrom(h) || h.DerivesFrom(src.Heap), "the classes are unrelated")
		v.result(x, Ref(h))
	case OpRefEq:
		v.want(x, 2)
		v.check(x, a[0].Type.Kind == KRef && a[1].Type.Kind == KRef, "needs ref operands")
		v.result(x, I32)
	case OpTestBounds:
		v.want(x, 2)
		v.arg(x, 0, I32)
		v.arg(x, 1, I32)
		v.result(x, I32)
	case OpTestNull:
		v.want(x, 1)
		v.check(x, a[0].Type.Kind == KRef, "needs a ref operand")
		v.result(x, I32)
	case OpTestDivZero:
		v.want(x, 1)
		v.check(x, a[0].Type.IsInt(), "needs an integer operand")
		v.result(x, I32)
	case OpTestOverflow:
		switch ArithKind(x.AuxInt) {
		case ArithAdd, ArithSub, ArithMul, ArithDivS:
			v.want(x, 2)
			v.check(x, a[0].Type.IsInt(), "needs integer operands")
			v.arg(x, 1, a[0].Type)
		case ArithNeg, ArithAbs:
			v.want(x, 1)
			v.check(x, a[0].Type.IsInt(), "needs an integer operand")
		default:
			v.check(x, false, "unknown arithmetic kind")
		}
		v.result(x, I32)
	case OpTestF2I:
		v.want(x, 1)
		v.check(x, a[0].Type.IsFloat(), "needs a float operand")
		v.check(x, x.AuxInt == int64(KI32) || x.AuxInt == int64(KI64), "AuxInt must be KI32 or KI64")
		v.result(x, I32)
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

- [ ] **Step 7: Printer**

Class types print as `type $C_B = class extends $C_A { cid: i32, … }`. `ref.cast` prints its target heap. The test ops with an `AuxInt` print a suffix like their checks; all other new ops use the default `<mnemonic> <args>` form.

Edit: `internal/wasbas/ir/print.go`
Old:
```go
		return "type $" + h.Name + " = frame " + fieldList(h.Fields)
	}
```
New:
```go
		return "type $" + h.Name + " = frame " + fieldList(h.Fields)
	case HClass:
		if h.Super != nil {
			return "type $" + h.Name + " = class extends " + heapRef(h.Super) + " " + fieldList(h.Fields)
		}
		return "type $" + h.Name + " = class " + fieldList(h.Fields)
	}
```

Edit: `internal/wasbas/ir/print.go`
Old:
```go
	case OpCheckF2I:
		return "check.f2i." + Type{Kind: Kind(v.AuxInt)}.String() + " " + args
	}
```
New:
```go
	case OpCheckF2I:
		return "check.f2i." + Type{Kind: Kind(v.AuxInt)}.String() + " " + args
	case OpRefCast:
		return "ref.cast " + heapRef(v.Heap) + " " + args
	case OpTestOverflow:
		return "test.overflow." + ArithKind(v.AuxInt).String() + " " + args
	case OpTestF2I:
		return "test.f2i." + Type{Kind: Kind(v.AuxInt)}.String() + " " + args
	}
```

- [ ] **Step 8: Run the IR tests**

```bash
go test ./internal/wasbas/ir/ -count=1 -run '(?i)(ProfileLevelOpNames|VerifyRejects|VerifyAccepts|Print)' -v
```
Expected: PASS, including `--- PASS: TestProfileLevelOpNames` and `--- PASS: TestVerifyRejects`. The "class prefix" row is rejected with "class type $C_B does not start with the fields of $C_A".

- [ ] **Step 9: Optimizer**

Test ops have no side effects, so `hasEffect` (dce.go) already lets DCE drop unused ones. `constFold` folds a test whose check provably passes to `const.i32 0`. Every test op returns early from `foldValue`, so the generic folders never see it.

File: `internal/wasbas/opt/tests.go`
```go
package opt

import "aurago/internal/wasbas/ir"

// foldTest turns a test op whose constant operands prove that its check would pass into
// const.i32 0 and reports whether it changed v. passes reads only the operands, which a test op
// shares with its check (the check's stmt operand is never read).
func foldTest(v *ir.Value) bool {
	chk, ok := ir.CheckOf(v.Op)
	if !ok || !passes(&ir.Value{Op: chk, Args: v.Args, AuxInt: v.AuxInt}) {
		return false
	}
	setInt(v, 0)
	return true
}
```

Edit: `internal/wasbas/opt/constfold.go`
Old:
```go
func foldValue(v *ir.Value) bool {
	a := v.Args
```
New:
```go
func foldValue(v *ir.Value) bool {
	if _, ok := ir.CheckOf(v.Op); ok {
		return foldTest(v)
	}
	a := v.Args
```

- [ ] **Step 10: Codegen**

`HClass` becomes a non-final struct with its super as supertype. `ref.cast` emits `ref.cast null`, except for an upcast, which emits nothing. A test op emits the condition its check passes to `raiseIf`. `checkOverflow` and `checkF2I` now call the shared condition functions and then `raiseIf` with the same stmt operand, so every existing check emits the same bytes as before.

Edit: `internal/wasbas/codegen/types.go`
Old:
```go
		return wasm.Struct(true, []uint32{g.typeIdx[h.Super]}, g.fields(h.Fields)...)
	}
	return wasm.Struct(true, nil, g.fields(h.Fields)...)
```
New:
```go
		return wasm.Struct(true, []uint32{g.typeIdx[h.Super]}, g.fields(h.Fields)...)
	case ir.HClass:
		if h.Super == nil {
			return wasm.Struct(false, nil, g.fields(h.Fields)...)
		}
		return wasm.Struct(false, []uint32{g.typeIdx[h.Super]}, g.fields(h.Fields)...)
	}
	return wasm.Struct(true, nil, g.fields(h.Fields)...)
```

Edit: `internal/wasbas/codegen/select.go`
Old:
```go
		fc.raiseIf(6, v.Args[1])
	case ir.OpRaise:
```
New:
```go
		fc.raiseIf(6, v.Args[1])
	case ir.OpRefCast:
		fc.refCast(v)
	case ir.OpRefEq:
		fc.args(v)
		a.RefEq()
	case ir.OpTestBounds, ir.OpTestNull, ir.OpTestDivZero, ir.OpTestOverflow, ir.OpTestF2I, ir.OpTestNarrow:
		fc.testCond(v)
	case ir.OpRaise:
```

Edit: `internal/wasbas/codegen/select.go`
Old:
```go
func (fc *fctx) checkOverflow(v *ir.Value) {
	a := &fc.a
	x := v.Args[0]
	k := kidx(x.Type)
	stmt := v.Args[len(v.Args)-1]
	ops := func(op ir.Op) byte {
```
New:
```go
func (fc *fctx) checkOverflow(v *ir.Value) {
	fc.overflowCond(v)
	fc.raiseIf(6, v.Args[len(v.Args)-1])
}

// overflowCond pushes the i32 condition "the arithmetic of v overflows" for check.overflow and
// test.overflow. It reads only the operands, never the stmt operand of the check.
func (fc *fctx) overflowCond(v *ir.Value) {
	a := &fc.a
	x := v.Args[0]
	k := kidx(x.Type)
	ops := func(op ir.Op) byte {
```

Edit: `internal/wasbas/codegen/select.go`
Old:
```go
	default:
		fc.get(x)
		fc.iconst(k, minInt(k))
		a.Op(eqOp(k))
	}
	fc.raiseIf(6, stmt)
}
```
New:
```go
	default:
		fc.get(x)
		fc.iconst(k, minInt(k))
		a.Op(eqOp(k))
	}
}
```

Edit: `internal/wasbas/codegen/select.go`
Old:
```go
// checkF2I raises 6 unless lo <= x < hi (NaN fails); f32 is promoted exactly first.
func (fc *fctx) checkF2I(v *ir.Value) {
	a := &fc.a
```
New:
```go
// checkF2I raises 6 unless lo <= x < hi (NaN fails); f32 is promoted exactly first.
func (fc *fctx) checkF2I(v *ir.Value) {
	fc.f2iCond(v)
	fc.raiseIf(6, v.Args[1])
}

// f2iCond pushes the i32 condition "x is outside the target range or NaN" of check.f2i and test.f2i.
func (fc *fctx) f2iCond(v *ir.Value) {
	a := &fc.a
```

Edit: `internal/wasbas/codegen/select.go`
Old:
```go
	a.Op(wasm.OpI32And)
	a.Op(wasm.OpI32Eqz)
	fc.raiseIf(6, v.Args[1])
}
```
New:
```go
	a.Op(wasm.OpI32And)
	a.Op(wasm.OpI32Eqz)
}
```

File: `internal/wasbas/codegen/refs.go`
```go
package codegen

import (
	"math"

	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/wasm"
)

// refCast emits ref.cast null to v.Heap. An upcast (the operand's class derives from the target)
// needs no instruction: wasm subtyping accepts the operand as it is (Part D change request 4).
func (fc *fctx) refCast(v *ir.Value) {
	x := v.Args[0]
	fc.get(x)
	if h := x.Type.Heap; h != nil && h.DerivesFrom(v.Heap) {
		return
	}
	fc.a.RefCast(wasm.RefNull(wasm.HeapType(fc.heapIdx(v))))
}

// testCond pushes the i32 condition of a test op: 1 exactly when the matching check would raise.
// The sequences are the ones the checks hand to raiseIf.
func (fc *fctx) testCond(v *ir.Value) {
	a := &fc.a
	switch v.Op {
	case ir.OpTestBounds:
		fc.get(v.Args[0])
		fc.get(v.Args[1])
		a.Op(wasm.OpI32GeU)
	case ir.OpTestNull:
		fc.get(v.Args[0])
		a.RefIsNull()
	case ir.OpTestDivZero:
		fc.get(v.Args[0])
		if kidx(v.Args[0].Type) == 0 {
			a.Op(wasm.OpI32Eqz)
		} else {
			a.Op(wasm.OpI64Eqz)
		}
	case ir.OpTestOverflow:
		fc.overflowCond(v)
	case ir.OpTestF2I:
		fc.f2iCond(v)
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

- [ ] **Step 11: Interp**

Class instances are ordinary `structObj`s. `layoutOf` numbers slots per register file in field order, so a base class's slots are a prefix of a derived class's slots, and `struct.get` on the base heap reads the right slot of a derived object. A `ref.cast` passes null and every object whose layout's class derives from the target. `ref.eq` is pointer identity, so two nulls are equal. A test op runs the condition of its check opcode.

Edit: `internal/wasbas/interp/compile.go`
Old:
```go
	opRet
	opUnreachable
)
```
New:
```go
	opRet
	opUnreachable
	opRefCast
	opRefEq
	opTest
)
```

Edit: `internal/wasbas/interp/compile.go`
Old:
```go
	}
	return instr{}, fmt.Errorf("op %s is not executable", v.Op)
}
```
New:
```go
	}
	if in, ok := c.refOp(v); ok {
		return in, nil
	}
	return instr{}, fmt.Errorf("op %s is not executable", v.Op)
}
```

Edit: `internal/wasbas/interp/exec.go`
Old:
```go
		case opUnreachable:
			it.halt(StopInternal, "unreachable executed in "+cf.f.Name)
```
New:
```go
		case opRefCast:
			R[in.d] = it.refCast(R[in.a], in.lay)
		case opRefEq:
			I[in.d] = b2i(R[in.a] == R[in.b])
		case opTest:
			I[in.d] = b2i(testHolds(opcode(in.imm), in, I, F, R))
		case opUnreachable:
			it.halt(StopInternal, "unreachable executed in "+cf.f.Name)
```

File: `internal/wasbas/interp/refs.go`
```go
package interp

import (
	"math"

	"aurago/internal/wasbas/ir"
)

// refOp compiles the P4a reference and test ops (Part 0 P4a §8.1). It reports false for any
// other op.
func (c *compiler) refOp(v *ir.Value) (instr, bool) {
	arg := func(i int) int32 { return c.reg[v.Args[i]].i }
	d := c.reg[v].i
	switch v.Op {
	case ir.OpRefCast:
		return instr{op: opRefCast, a: arg(0), d: d, lay: c.it.layoutOf(v.Heap)}, true
	case ir.OpRefEq:
		return instr{op: opRefEq, a: arg(0), b: arg(1), d: d}, true
	}
	chk, ok := ir.CheckOf(v.Op)
	if !ok {
		return instr{}, false
	}
	in := instr{op: opTest, a: arg(0), d: d, imm: int64(testCheck(chk, v))}
	if len(v.Args) > 1 {
		in.b = arg(1)
	}
	return in, true
}

// testCheck selects the check opcode whose condition test op v computes; the overflow and f2i
// variants follow the operand width exactly like compiler.value does for the checks.
func testCheck(chk ir.Op, v *ir.Value) opcode {
	switch chk {
	case ir.OpCheckBounds:
		return opCheckBounds
	case ir.OpCheckNull:
		return opCheckNull
	case ir.OpCheckDivZero:
		return opCheckDivZero
	case ir.OpCheckF2I:
		if v.AuxInt == int64(ir.KI64) {
			return opCheckF2I64
		}
		return opCheckF2I32
	case ir.OpCheckNarrow:
		return opCheckNarrow
	}
	op := opCheckOvMin32
	switch ir.ArithKind(v.AuxInt) {
	case ir.ArithAdd:
		op = opCheckOvAdd32
	case ir.ArithSub:
		op = opCheckOvSub32
	case ir.ArithMul:
		op = opCheckOvMul32
	case ir.ArithDivS:
		op = opCheckOvDivS32
	}
	if v.Args[0].Type.Kind == ir.KI64 {
		op++
	}
	return op
}

// testHolds reports whether check opcode op would raise on the operands of in. The conditions
// mirror the check cases of run in exec.go.
func testHolds(op opcode, in *instr, I []int64, F []float64, R []any) bool {
	switch op {
	case opCheckBounds:
		return uint32(I[in.a]) >= uint32(I[in.b])
	case opCheckNull:
		return R[in.a] == nil
	case opCheckDivZero:
		return I[in.a] == 0
	case opCheckOvAdd32:
		return !fits32(I[in.a] + I[in.b])
	case opCheckOvAdd64:
		return addOv64(I[in.a], I[in.b])
	case opCheckOvSub32:
		return !fits32(I[in.a] - I[in.b])
	case opCheckOvSub64:
		return subOv64(I[in.a], I[in.b])
	case opCheckOvMul32:
		return !fits32(I[in.a] * I[in.b])
	case opCheckOvMul64:
		return mulOv64(I[in.a], I[in.b])
	case opCheckOvDivS32:
		return I[in.a] == math.MinInt32 && I[in.b] == -1
	case opCheckOvDivS64:
		return I[in.a] == math.MinInt64 && I[in.b] == -1
	case opCheckOvMin32:
		return I[in.a] == math.MinInt32
	case opCheckOvMin64:
		return I[in.a] == math.MinInt64
	case opCheckF2I32:
		x := F[in.a]
		return !(x >= -2147483648.5 && x < 2147483647.5)
	case opCheckF2I64:
		x := F[in.a]
		return !(x >= -9223372036854775808.0 && x < 9223372036854775808.0)
	case opCheckNarrow:
		return !fits32(I[in.a])
	}
	return false
}

// refCast passes null and every object whose class derives from the target layout's class.
// Anything else is an internal error: lowering casts down only after a class id test.
func (it *interp) refCast(x any, target *layout) any {
	if x == nil {
		return nil
	}
	if o, ok := x.(*structObj); ok && o.l.h.DerivesFrom(target.h) {
		return x
	}
	it.halt(StopInternal, "ref.cast to $"+target.h.Name+" failed")
	return nil
}
```

- [ ] **Step 12: Run the D1 test**

```bash
go test ./internal/wasbas/codegen/ ./internal/wasbas/ir/ -run '(?i)(ClassesRunAndValidate|VerifyRejects|ProfileLevelOpNames)' -count=1 -v
```
Expected: PASS with `--- PASS: TestClassesRunAndValidate`, `--- PASS: TestVerifyRejects` and `--- PASS: TestProfileLevelOpNames`.

- [ ] **Step 13: Prove that nothing else changed**

D1 changes no lowering. The split check emitters write the same instruction sequence as before. So the IR goldens (`TestIRGoldens` in `lower`), the L2 goldens and chaos runs (`resume`), the debug-map checks over the L2 and conformance programs (`codegen`) and all 203 conformance programs must pass without `-update`.

```bash
go test ./internal/wasbas/ir/ ./internal/wasbas/codegen/ ./internal/wasbas/interp/ ./internal/wasbas/opt/ ./internal/wasbas/lower/ ./internal/wasbas/resume/ -count=1
```
Expected: `ok` for all six packages.

```bash
go test ./internal/wasbas/conformance -count=1
```
Expected: `ok`.

```bash
git status --short -- internal/wasbas/testdata/ir internal/wasbas/testdata/l2 internal/wasbas/testdata/conformance
```
Expected: no output. No golden or `.out` file was written.

- [ ] **Step 14: Vet and format**

```bash
go vet ./internal/wasbas/ir/ ./internal/wasbas/codegen/ ./internal/wasbas/interp/ ./internal/wasbas/opt/
```
Expected: no output, exit 0.

```bash
gofmt -l internal/wasbas/ir internal/wasbas/codegen internal/wasbas/interp internal/wasbas/opt
```
Expected: no output.

- [ ] **Step 15: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): IR class types, ref.cast, ref.eq and test ops" -- internal/wasbas/ir/types.go internal/wasbas/ir/module.go internal/wasbas/ir/ops.go internal/wasbas/ir/verify.go internal/wasbas/ir/verify_refs.go internal/wasbas/ir/print.go internal/wasbas/ir/ir_test.go internal/wasbas/ir/verify_test.go internal/wasbas/codegen/types.go internal/wasbas/codegen/select.go internal/wasbas/codegen/refs.go internal/wasbas/codegen/classes_test.go internal/wasbas/interp/compile.go internal/wasbas/interp/exec.go internal/wasbas/interp/refs.go internal/wasbas/opt/constfold.go internal/wasbas/opt/tests.go
```
Expected: detect-changes lists the edited WasBas symbols (partial or UNKNOWN is expected for WasBas). The helper commits exactly these 17 paths.

### Task D2: Class core lowering

**What this task does.** It lowers classes and TYPE members as Part B records them (C3/C4): heap types, `$new_C_<IRName>`, constructors, init procs, instance and Shared fields, direct method calls, properties, user operators, TYPE methods and constructors, `Me`, `Nothing` and `Is`/`IsNot`. Virtual and interface calls come in D3. D2's programs avoid `Overridable`, `MustOverride` and interfaces (change request 2).

**Records used:**
- `Call{Kind: CallMethod/CallCtor}` and `Proc.Me`, `BaseCall`, `BaseStmt`;
- `ClassInfo.Init/Inits/Shared` and `FieldInit`;
- `Info.Members` (`MemberRef`) and `Info.Props` (`PropRef`);
- `Program.Classes`, `Program.Shared` and `Program.ClassDecls`.

**Design:**
- **Class types.** Class shells are created before the TYPEs, because TYPE fields may hold objects. Their fields are filled after `declareStructs`, because class fields may hold TYPE values.
- **Me.** A method takes `Me` as its first IR parameter. Every receiver is converted to the callee's `Me` type, so a derived receiver gets an explicit `ref.cast` (change request 4). All other upcasts go through `convert` → `convertRef`, which covers arguments, returns, stores, globals and SSA block arguments.
- **Call layout.** `userCall` is split into `callArgs` and `finishCall`, and the call itself goes through `fs.callFunc`. For P3 programs the emitted sequence stays the same.
- **Properties.** A property access evaluates its receiver and index arguments once. So `o.P(i) += 1` calls the getter and then the setter on the same values.
- **Statement ids.**
  - `ClassDecl` keeps having no statement id (A2).
  - Field and auto-property initializers get ids from their `FieldDecl`/`PropertyDecl` (new `initIDs`). That way an error in an initializer reports its own line.
  - P3 programs have no initializers (TYPE fields never have one), so their ids are unchanged.
  - The explicit `MyBase.New(…)` is marked in the constructor prologue, and `statement` skips it in the body.
- **Old programs stay byte-identical.** Nothing new is created when `Program.Classes`, `Members`, `Props` and the new `Calls` keys are empty. Module procedure names (`Proc.IRName()`) and Static names are unchanged.

**Files:**
- Modify: `internal/wasbas/lower/lower.go`. Fields `classes` and `initIDs`; `newLowerer`; `run`; `assignStmtIDs`; new helpers `staticName` and `initStmt`; `irType`; `paramTypes`; `lowerProc`; `mainPrologue`.
- Modify: `internal/wasbas/lower/ssa.go` (`zero`).
- Modify: `internal/wasbas/lower/expr.go` (`natural`, `convert`, `call`).
- Modify: `internal/wasbas/lower/stmt.go` (`statement`, `lvalue`, `assign`).
- Modify: `internal/wasbas/lower/calls.go` (`userCall`, new `callArgs` and `finishCall`).
- Create: `internal/wasbas/lower/classes.go`, `internal/wasbas/lower/members.go`, `internal/wasbas/lower/refs.go`.
- Test: create `internal/wasbas/testdata/conformance/cls_fields_new`, `cls_ctor_order`, `cls_ctor_overloads`, `cls_methods_me`, `cls_properties`, `cls_shared`, `cls_operators`, `cls_type_members`, `cls_nothing_is`, `cls_null_error`, `cls_byref_fields`, `cls_field_kinds`. Each is a `.bas` plus a `.out`.

`structs.go` and `control.go` are not edited.

- [ ] **Step 1: Write the conformance programs**

Each `.out` ends with a newline. The programs print through `&`, so numbers carry no leading space.

File: `internal/wasbas/testdata/conformance/cls_fields_new.bas`
```basic
' cls_fields_new: New gives default fields; object variables share one object
Class Point
    Public X As Integer
    Public Y As Integer
    Public Name As String
    Public Visible As Boolean
End Class
Dim a As Point = New Point()
Dim b As New Point
Print "a: " & a.X & "," & a.Y & " [" & a.Name & "] " & a.Visible
a.X = 3
a.Y = 4
a.Name = "A"
a.Visible = True
b.X = 10
b.Name = "B"
Print "a: " & a.X & "," & a.Y & " " & a.Name & " " & a.Visible
Print "b: " & b.X & "," & b.Y & " " & b.Name & " " & b.Visible
Dim c As Point = a
c.X = 99
c.Name = c.Name & "+"
Print "a after c: " & a.X & " " & a.Name
Print "a Is c: " & (a Is c) & ", a Is b: " & (a Is b)
a = b
Print "a now " & a.Name & ", c still " & c.Name
```

File: `internal/wasbas/testdata/conformance/cls_fields_new.out`
```text
a: 0,0 [] False
a: 3,4 A True
b: 10,0 B False
a after c: 99 A+
a Is c: True, a Is b: False
a now B, c still A+
```

File: `internal/wasbas/testdata/conformance/cls_ctor_order.bas`
```basic
' cls_ctor_order: base constructor, then field initializers, then the body; MyBase calls the base method
Function Note(s As String) As Integer
    Print s
    Note = Len(s)
End Function
Class Animal
    Public Legs As Integer = Note("animal init")
    Public Name As String
    Sub New(n As String)
        Print "animal ctor " & n
        Name = n
    End Sub
    Function Describe() As String
        Return Name & " legs " & Legs
    End Function
End Class
Class Dog
    Inherits Animal
    Public Tricks As Integer = Note("dog init")
    Sub New()
        MyBase.New("rex")
        Print "dog ctor"
        Legs = 4
    End Sub
    Function Info() As String
        Return "dog: " & MyBase.Describe() & " tricks " & Tricks
    End Function
End Class
Class Puppy
    Inherits Dog
End Class
Dim d As New Dog()
Print d.Info()
Dim p As New Puppy
Print p.Describe() & " / " & p.Tricks
Dim a As Animal = p
Print a.Describe() & " " & (a Is p)
```

File: `internal/wasbas/testdata/conformance/cls_ctor_order.out`
```text
animal init
animal ctor rex
dog init
dog ctor
dog: rex legs 4 tricks 8
animal init
animal ctor rex
dog init
dog ctor
rex legs 4 / 8
rex legs 4 True
```

File: `internal/wasbas/testdata/conformance/cls_ctor_overloads.bas`
```basic
' cls_ctor_overloads: overloaded constructors and an Optional parameter pick the right Sub New
Class Panel
    Public W As Integer
    Public H As Integer
    Public Kind As String = "rect"
    Sub New()
        W = 1
        H = 1
    End Sub
    Sub New(side As Integer)
        W = side
        H = side
        Kind = "square"
    End Sub
    Sub New(w0 As Integer, h0 As Integer, Optional k As String = "custom")
        W = w0
        H = h0
        Kind = k
    End Sub
    Function Area() As Integer
        Return W * H
    End Function
    Function Describe() As String
        Return Kind & " " & W & "x" & H & "=" & Area()
    End Function
End Class
Dim p1 As New Panel
Dim p2 As New Panel(4)
Dim p3 As New Panel(2, 5)
Dim p4 As Panel = New Panel(3, 7, "tall")
Print p1.Describe()
Print p2.Describe()
Print p3.Describe()
Print p4.Describe()
```

File: `internal/wasbas/testdata/conformance/cls_ctor_overloads.out`
```text
rect 1x1=1
square 4x4=16
custom 2x5=10
tall 3x7=21
```

File: `internal/wasbas/testdata/conformance/cls_methods_me.bas`
```basic
' cls_methods_me: methods use fields through Me, call each other with and without parentheses, return Me
Class Counter
    Public Count As Integer
    Public Label As String
    Sub Add(n As Integer)
        Count = Count + n
    End Sub
    Function Twice() As Integer
        Return Me.Count * 2
    End Function
    Function Bump() As Counter
        Add(1)
        Return Me
    End Function
    Sub Show()
        Print Label & "=" & Count & " twice=" & Twice
    End Sub
End Class
Dim c As New Counter
c.Label = "c"
c.Add(5)
c.Show()
c.Bump().Bump().Show()
Print "twice: " & c.Twice()
Dim same As Counter = c.Bump()
Print "same: " & (same Is c)
c.Show
```

File: `internal/wasbas/testdata/conformance/cls_methods_me.out`
```text
c=5 twice=10
c=7 twice=14
twice: 14
same: True
c=8 twice=16
```

File: `internal/wasbas/testdata/conformance/cls_properties.bas`
```basic
' cls_properties: full, ReadOnly, auto, indexed and Default properties, read, written and compound
Class Temp
    Private mC As Integer
    Public Property Unit As String = "C"
    Public Property Celsius As Integer
        Get
            Return mC
        End Get
        Set(value As Integer)
            If value < -273 Then value = -273
            mC = value
        End Set
    End Property
    Public ReadOnly Property Fahrenheit As Integer
        Get
            Return (mC * 9) \ 5 + 32
        End Get
    End Property
End Class
Class Bag
    Private items(4) As String
    Public Default Property Item(i As Integer) As String
        Get
            Return items(i)
        End Get
        Set(value As String)
            items(i) = value
        End Set
    End Property
End Class
Dim t As New Temp
t.Celsius = 100
Print t.Celsius & t.Unit & " = " & t.Fahrenheit & "F"
t.Celsius = -500
Print "c=" & t.Celsius
t.Celsius += 10
Print "c=" & t.Celsius
t.Unit = "K"
Print "unit " & t.Unit
Dim b As New Bag
b(1) = "one"
b.Item(2) = "two"
b(1) &= "!"
Print b(1) & " " & b.Item(2) & " [" & b(3) & "]"
```

File: `internal/wasbas/testdata/conformance/cls_properties.out`
```text
100C = 212F
c=-273
c=-263
unit K
one! two []
```

File: `internal/wasbas/testdata/conformance/cls_shared.bas`
```basic
' cls_shared: Shared fields, constants and methods exist once per class, reached by class or object
Class Ticket
    Public Shared Issued As Integer = 100
    Public Shared Prefix As String = "T-"
    Public Const Limit As Integer = 103
    Public Number As Integer
    Sub New()
        Issued += 1
        Number = Issued
    End Sub
    Public Shared Function Remaining() As Integer
        Return Limit - Issued
    End Function
    Function Code() As String
        Return Prefix & Number
    End Function
End Class
Print "start " & Ticket.Issued & " left " & Ticket.Remaining()
Dim a As New Ticket
Dim b As New Ticket
Print a.Code() & " " & b.Code()
Ticket.Prefix = "X-"
Print a.Code() & " left " & Ticket.Remaining & " limit " & Ticket.Limit
Print "via object " & b.Issued
```

File: `internal/wasbas/testdata/conformance/cls_shared.out`
```text
start 100 left 3
T-101 T-102
X-101 left 1 limit 103
via object 102
```

File: `internal/wasbas/testdata/conformance/cls_operators.bas`
```basic
' cls_operators: user operators on a class and a TYPE: binary, unary, comparison, mixed and compound
Class Money
    Public Cents As Integer
    Sub New(c As Integer)
        Cents = c
    End Sub
    Public Operator +(a As Money, b As Money) As Money
        Return New Money(a.Cents + b.Cents)
    End Operator
    Public Operator *(a As Money, k As Integer) As Money
        Return New Money(a.Cents * k)
    End Operator
    Public Operator -(a As Money) As Money
        Return New Money(-a.Cents)
    End Operator
    Public Operator =(a As Money, b As Money) As Boolean
        Return a.Cents = b.Cents
    End Operator
    Public Operator <>(a As Money, b As Money) As Boolean
        Return a.Cents <> b.Cents
    End Operator
    Function Show() As String
        Return "$" & Cents
    End Function
End Class
Type Vec
    X As Integer
    Y As Integer
    Sub New(ax As Integer, ay As Integer)
        X = ax
        Y = ay
    End Sub
    Operator +(a As Vec, b As Vec) As Vec
        Return Vec(a.X + b.X, a.Y + b.Y)
    End Operator
    Function Show() As String
        Return "(" & X & "," & Y & ")"
    End Function
End Type
Dim a As New Money(250)
Dim b As New Money(75)
Dim c As Money = a + b
Print c.Show()
Dim t As Money = a * 3
Print "a*3=" & t.Show()
Dim n As Money = -a
Print "-a=" & n.Show()
Print "a=b " & (a = b) & ", a<>b " & (a <> b)
Dim d As New Money(250)
Print "a=d " & (a = d) & ", a Is d " & (a Is d)
c += a
Print "c+=a " & c.Show()
Dim v As Vec = Vec(1, 2)
Dim w As Vec = Vec(10, 20)
Dim s As Vec = v + w
Print s.Show()
v += w
Print v.Show() & " " & w.Show()
```

File: `internal/wasbas/testdata/conformance/cls_operators.out`
```text
$325
a*3=$750
-a=$-250
a=b False, a<>b True
a=d True, a Is d False
c+=a $575
(11,22)
(11,22) (10,20)
```

File: `internal/wasbas/testdata/conformance/cls_type_members.bas`
```basic
' cls_type_members: TYPE methods, constructor, property and constant act on the variable itself
Type Counter
    N As Integer
    Const Top = 3
    Sub New(start As Integer)
        N = start
    End Sub
    Sub Inc()
        If N < Top Then N = N + 1
    End Sub
    Function Text() As String
        Return "N=" & N
    End Function
    ReadOnly Property Full As Boolean
        Get
            Return N >= Top
        End Get
    End Property
End Type
Sub Bump(c As Counter)
    c.Inc()
    Print "inside " & c.Text()
End Sub
Dim a As Counter = Counter(1)
a.Inc()
Print a.Text() & " full " & a.Full
Dim b As Counter = a
b.Inc()
b.Inc()
Print a.Text() & " " & b.Text() & " full " & b.Full
Dim arr(2) As Counter
arr(1).Inc()
arr(1).Inc()
Print arr(0).Text() & " " & arr(1).Text() & " top " & Counter.Top
Bump a
Print "after " & a.Text()
```

File: `internal/wasbas/testdata/conformance/cls_type_members.out`
```text
N=2 full False
N=2 N=3 full True
N=0 N=2 top 3
inside N=3
after N=2
```

File: `internal/wasbas/testdata/conformance/cls_nothing_is.bas`
```basic
' cls_nothing_is: object variables start as Nothing; Is and IsNot compare references
Class Node
    Public Value As Integer
    Public NextNode As Node
End Class
Dim head As Node
Print "empty: " & (head Is Nothing)
Dim i As Integer
For i = 1 To 3
    Dim n As New Node
    n.Value = i * 10
    n.NextNode = head
    head = n
Next
Dim p As Node = head
Dim total As Integer
Do While p IsNot Nothing
    total = total + p.Value
    Print "v" & p.Value
    p = p.NextNode
Loop
Print "total " & total
head.NextNode = Nothing
Print "cut: " & (head.NextNode Is Nothing) & " " & (head IsNot Nothing)
Dim q As Node = head
Print "same: " & (q Is head)
q = Nothing
Print "q: " & (q Is Nothing) & ", head kept " & head.Value
```

File: `internal/wasbas/testdata/conformance/cls_nothing_is.out`
```text
empty: True
v30
v20
v10
total 60
cut: True True
same: True
q: True, head kept 30
```

File: `internal/wasbas/testdata/conformance/cls_null_error.bas`
```basic
' cls_null_error: a member access through Nothing raises error 91 at its statement
' expect-error: 91 @ 14
Class Box
    Public Size As Integer
    Function Twice() As Integer
        Return Size * 2
    End Function
End Class
Dim b As New Box
b.Size = 4
Print "twice " & b.Twice()
b = Nothing
Print "before"
Print b.Size
Print "after"
```

File: `internal/wasbas/testdata/conformance/cls_null_error.out`
```text
twice 8
before
```

File: `internal/wasbas/testdata/conformance/cls_byref_fields.bas`
```basic
' cls_byref_fields: a field as a ByRef argument; objects passed ByVal and ByRef
Class Acc
    Public Total As Integer
    Public Name As String
End Class
Sub AddTo(ByRef x As Integer, n As Integer)
    x = x + n
End Sub
Sub SetName(a As Acc, s As String)
    a.Name = s
    a = Nothing
End Sub
Sub Renew(ByRef a As Acc)
    Dim fresh As New Acc
    fresh.Name = "fresh"
    a = fresh
End Sub
Dim ac As New Acc
AddTo ac.Total, 5
AddTo ac.Total, 7
Print "total " & ac.Total
SetName ac, "kept"
Print "name " & ac.Name & " alive " & (ac IsNot Nothing)
Dim old As Acc = ac
Renew ac
Print ac.Name & " / " & old.Name & " / " & (ac Is old)
```

File: `internal/wasbas/testdata/conformance/cls_byref_fields.out`
```text
total 12
name kept alive True
fresh / kept / False
```

File: `internal/wasbas/testdata/conformance/cls_field_kinds.bas`
```basic
' cls_field_kinds: TYPE, fixed array, dynamic array, object and As New fields and their defaults
Type Pt
    X As Integer
    Y As Integer
End Type
Class Owner
    Public Tag As String = "own"
End Class
Class Shape
    Public Pos As Pt
    Public Corners(3) As Integer
    Public Extra() As Integer
    Public Parent As Owner
    Public Mine As New Owner
    Function SumCorners() As Integer
        Dim i As Integer
        For i = 0 To 3
            SumCorners = SumCorners + Corners(i)
        Next
    End Function
End Class
Dim s As New Shape
Print "pos " & s.Pos.X & "," & s.Pos.Y & " corners " & UBound(s.Corners) & " extra " & UBound(s.Extra)
Print "parent " & (s.Parent Is Nothing) & " mine " & s.Mine.Tag
s.Pos.X = 7
s.Corners(2) = 9
s.Corners(3) = 1
s.Mine.Tag = "changed"
Print "pos " & s.Pos.X & " sum " & s.SumCorners() & " tag " & s.Mine.Tag
Dim t As New Shape
Print "fresh " & t.Pos.X & " " & t.Corners(2) & " " & UBound(t.Extra) & " " & t.Mine.Tag
Dim p As Pt = s.Pos
p.Y = 5
Print "copy " & s.Pos.Y & " " & p.Y
s.Parent = t.Mine
Print "parent " & s.Parent.Tag & " " & (s.Parent Is t.Mine)
```

File: `internal/wasbas/testdata/conformance/cls_field_kinds.out`
```text
pos 0,0 corners 3 extra -1
parent True mine own
pos 7 sum 10 tag changed
fresh 0 0 -1 own
copy 0 5
parent own True
```

- [ ] **Step 2: Run the new programs and watch them fail**

```bash
go test ./internal/wasbas/conformance -run 'TestConformance/cases/cls_' -count=1
```
Expected: FAIL. Every new `cls_` case reports WB9001 from lowering, for example `type Point has no IR form` (irType has no class case yet). Sema accepts all twelve programs. A WB2xxx or WB1xxx diagnostic in this run is a Part A/B gap: stop and report it rather than change the program.

- [ ] **Step 3: Impact analysis of the functions this task edits**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "irType" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "paramTypes" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "lowerProc" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "mainPrologue" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "assignStmtIDs" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "userCall" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "lvalue" --direction upstream --repo .
```
Expected: `risk: UNKNOWN` or LOW for each, since the index lacks most WasBas symbols. On HIGH or CRITICAL, stop and report.

`run`, `newLowerer`, `zero`, `natural`, `convert`, `call`, `statement` and `assign` also get hooks. Their names are too generic for the index, so treat them like UNKNOWN and confirm the callers with a scoped grep:

```bash
git grep -n -e "newLowerer(" -e "\.irType(" -e "\.paramTypes(" -e "\.lowerProc(" -e "\.mainPrologue(" -e "\.assignStmtIDs(" -- internal/wasbas
git grep -n -e "fs\.zero(" -e "fs\.natural(" -e "fs\.convert(" -e "fs\.call(" -e "fs\.statement(" -e "fs\.lvalue(" -e "fs\.assign(" -e "fs\.userCall(" -- internal/wasbas
```
Expected: every hit is in `internal/wasbas/lower/`, because all of these are unexported. `l.run()` is called only from `ProgramContext` (lower.go). Continue.

- [ ] **Step 4: `lower.go`: class types, Shared globals, IR names, statement ids, Me**

Edit: `internal/wasbas/lower/lower.go`
Old:
```go
	globals  map[*sema.Symbol]*ir.Global
	funcs    map[*sema.Proc]*ir.Func
	structs  map[*types.StructType]*ir.HeapType
	gen      map[string]*ir.Func
```
New:
```go
	globals  map[*sema.Symbol]*ir.Global
	funcs    map[*sema.Proc]*ir.Func
	structs  map[*types.StructType]*ir.HeapType
	classes  map[*types.ClassType]*ir.HeapType
	initIDs  map[ast.Expr]int
	gen      map[string]*ir.Func
```

Edit: `internal/wasbas/lower/lower.go`
Old:
```go
	return &lowerer{res: res, info: res.Info, prog: res.Program, checked: res.Program.Options.Checked, stmtIDs: map[ast.Stmt]int{}, globals: map[*sema.Symbol]*ir.Global{}, funcs: map[*sema.Proc]*ir.Func{}, structs: map[*types.StructType]*ir.HeapType{}, gen: map[string]*ir.Func{}}
```
New:
```go
	return &lowerer{res: res, info: res.Info, prog: res.Program, checked: res.Program.Options.Checked, stmtIDs: map[ast.Stmt]int{}, globals: map[*sema.Symbol]*ir.Global{}, funcs: map[*sema.Proc]*ir.Func{}, structs: map[*types.StructType]*ir.HeapType{}, classes: map[*types.ClassType]*ir.HeapType{}, initIDs: map[ast.Expr]int{}, gen: map[string]*ir.Func{}}
```

Edit: `internal/wasbas/lower/lower.go`
Old:
```go
	l.declareStructs()
	for _, g := range l.prog.Globals {
		l.globals[g] = l.m.AddGlobal("g_"+modulePrefix(g.Module)+g.Name, l.irType(g.Type))
	}
	for _, s := range l.prog.Statics {
		owner := ""
		if s.Proc != nil {
			owner = s.Proc.Name
		}
		l.globals[s] = l.m.AddGlobal("s_"+modulePrefix(s.Module)+owner+"_"+s.Name, l.irType(s.Type))
	}
	main := l.m.NewFunc("$main", ir.FuncMain, nil, nil)
	main.Src = l.src(file)
	l.funcs[l.prog.Main] = main
	for _, p := range l.prog.Procs {
		f := l.m.NewFunc(modulePrefix(p.Module)+p.Name, ir.FuncUser, l.paramTypes(p), l.resultTypes(p))
```
New:
```go
	l.declareClasses()
	l.declareStructs()
	l.fillClasses()
	for _, g := range l.prog.Globals {
		l.globals[g] = l.m.AddGlobal("g_"+modulePrefix(g.Module)+g.Name, l.irType(g.Type))
	}
	for _, s := range l.prog.Statics {
		l.globals[s] = l.m.AddGlobal(staticName(s), l.irType(s.Type))
	}
	l.declareShared()
	main := l.m.NewFunc("$main", ir.FuncMain, nil, nil)
	main.Src = l.src(file)
	l.funcs[l.prog.Main] = main
	for _, p := range l.prog.Procs {
		f := l.m.NewFunc(p.IRName(), ir.FuncUser, l.paramTypes(p), l.resultTypes(p))
```

For a module procedure, `Proc.IRName()` is `modulePrefix(p.Module)+p.Name`, plus `#n` only for overloads, which P3 programs do not have. So function names stay the same.

Edit: `internal/wasbas/lower/lower.go`
Old:
```go
		switch s.(type) {
		case *ast.ProcDecl, *ast.TypeDecl, *ast.LabelStmt, *ast.DataStmt, *ast.OptionStmt, *ast.ConstStmt, *ast.BadStmt, *ast.ImportStmt,
			*ast.FieldDecl, *ast.ClassDecl, *ast.InterfaceDecl, *ast.EnumDecl, *ast.PropertyDecl:
			return true
```
New:
```go
		switch s := s.(type) {
		case *ast.FieldDecl:
			l.initStmt(s, s.Init)
			return true
		case *ast.PropertyDecl:
			l.initStmt(s, s.Init)
			return true
		case *ast.ProcDecl, *ast.TypeDecl, *ast.LabelStmt, *ast.DataStmt, *ast.OptionStmt, *ast.ConstStmt, *ast.BadStmt, *ast.ImportStmt,
			*ast.ClassDecl, *ast.InterfaceDecl, *ast.EnumDecl:
			return true
```

Edit: `internal/wasbas/lower/lower.go`
Old:
```go
		return ""
	}
	return m.Prefix + "."
}
```
New:
```go
		return ""
	}
	return m.Prefix + "."
}

// staticName is the global name of a Static: "s_<module prefix><proc>_<name>" as in P3, or
// "s_<Proc.IRName()>_<name>" for a Static of a member procedure, an overload or a lambda,
// whose Proc names are not unique.
func staticName(s *sema.Symbol) string {
	owner := ""
	if p := s.Proc; p != nil {
		if p.Role != sema.RoleModule || p.Overload >= 2 {
			return "s_" + p.IRName() + "_" + s.Name
		}
		owner = p.Name
	}
	return "s_" + modulePrefix(s.Module) + owner + "_" + s.Name
}

// initStmt numbers a field or auto-property initializer. It runs like a statement: in the
// init proc, or for a Shared member where its class is declared. TYPE fields never have one.
func (l *lowerer) initStmt(d ast.Stmt, init ast.Expr) {
	if init != nil {
		l.initIDs[init] = l.m.AddStmt(l.stmtInfo(d))
	}
}
```

Edit: `internal/wasbas/lower/lower.go`
Old:
```go
		return ir.Ref(h)
	}
	panic(internalf("type %s has no IR form", t))
}
```
New:
```go
		return ir.Ref(h)
	case types.Class:
		return ir.Ref(l.classHeap(t.(*types.ClassType)))
	case types.Interface, types.Nothing:
		return ir.Ref(l.objectHeap())
	}
	panic(internalf("type %s has no IR form", t))
}
```

Edit: `internal/wasbas/lower/lower.go`
Old:
```go
func (l *lowerer) paramTypes(p *sema.Proc) []ir.Type {
	var ts []ir.Type
	for _, s := range p.Params {
```
New:
```go
func (l *lowerer) paramTypes(p *sema.Proc) []ir.Type {
	var ts []ir.Type
	if p.Me != nil {
		ts = append(ts, l.irType(p.Me.Type))
	}
	for _, s := range p.Params {
```

Edit: `internal/wasbas/lower/lower.go`
Old:
```go
	for i, s := range p.Params {
		fs.writeVar(s, entry.Params[i])
	}
	if f.Kind == ir.FuncMain {
		fs.mainPrologue()
	}
	fs.copyInParams()
	fs.exit = f.NewBlock()
	fs.stmts(p.Body)
```
New:
```go
	params := entry.Params
	if p.Me != nil {
		fs.writeVar(p.Me, params[0])
		params = params[1:]
	}
	for i, s := range p.Params {
		fs.writeVar(s, params[i])
	}
	if f.Kind == ir.FuncMain {
		fs.mainPrologue()
	}
	fs.copyInParams()
	fs.exit = f.NewBlock()
	fs.memberPrologue()
	fs.stmts(p.Body)
```

Edit: `internal/wasbas/lower/lower.go`
Old:
```go
// mainPrologue initializes ref globals and statics at program start.
func (fs *fnState) mainPrologue() {
	l := fs.l
	all := append(append([]*sema.Symbol(nil), l.prog.Globals...), l.prog.Statics...)
```
New:
```go
// mainPrologue initializes ref globals, statics and Shared members at program start. Shared
// initializers run later, at their class declaration (classDecl).
func (fs *fnState) mainPrologue() {
	l := fs.l
	all := append(append(append([]*sema.Symbol(nil), l.prog.Globals...), l.prog.Statics...), l.prog.Shared...)
```

- [ ] **Step 5: `ssa.go`: Nothing as the default of references**

Edit: `internal/wasbas/lower/ssa.go`
Old:
```go
	case types.String:
		return fs.strConst("")
	}
	return fs.zeroIR(fs.l.irType(t))
```
New:
```go
	case types.String:
		return fs.strConst("")
	case types.Class, types.Interface, types.Nothing:
		return fs.null(t)
	}
	return fs.zeroIR(fs.l.irType(t))
```

- [ ] **Step 6: Create `classes.go`**

File: `internal/wasbas/lower/classes.go`
```go
package lower

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/sema"
	"aurago/internal/wasbas/types"
)

// objectHeap returns the root class type Object {cid} (Part 0 P4a §8.2). Interface values and
// Nothing are references to it. It is made on first use, so a program without objects keeps
// its type list.
func (l *lowerer) objectHeap() *ir.HeapType {
	return l.m.ClassType("Object", nil, []ir.Field{{Name: "cid", Type: ir.I32}})
}

// classHeap returns the class type C_<IRName> of ct.
func (l *lowerer) classHeap(ct *types.ClassType) *ir.HeapType {
	h := l.classes[ct]
	if h == nil {
		panic(internalf("class %s is not declared", ct))
	}
	return h
}

// declareClasses creates Object and an empty class type per class in Program.Classes order
// (DFS preorder, so every base comes before its derived classes). It runs before
// declareStructs because TYPE fields may hold objects; fillClasses adds the fields.
func (l *lowerer) declareClasses() {
	if len(l.prog.Classes) == 0 {
		return
	}
	obj := l.objectHeap()
	for _, ct := range l.prog.Classes {
		super := obj
		if ct.Base != nil {
			super = l.classHeap(ct.Base)
		}
		l.classes[ct] = l.m.ClassType("C_"+ct.IRName(), super, nil)
	}
}

// fillClasses gives every class type its fields: cid, then ClassType.Fields with the base
// fields first. A base is therefore a prefix of each derived class, and the IR index of a
// field is Field.Index + 1.
func (l *lowerer) fillClasses() {
	for _, ct := range l.prog.Classes {
		fields := []ir.Field{{Name: "cid", Type: ir.I32}}
		for _, f := range ct.Fields {
			fields = append(fields, ir.Field{Name: f.Name, Type: l.irType(f.Type)})
		}
		l.classes[ct].Fields = fields
	}
}

// declareShared creates the global of each Shared field and auto-property, named
// g_<owner>.<name>. They come after the statics, so P3 programs keep their global list.
func (l *lowerer) declareShared() {
	for _, s := range l.prog.Shared {
		l.globals[s] = l.m.AddGlobal("g_"+types.IRName(s.Member.Owner)+"."+s.Name, l.irType(s.Type))
	}
}

// allocFunc is $new_C_<IRName>: a new object with its class id and every field at its
// Nothing value (P4a-6). Fixed array fields get their bounds, dynamic ones an empty array
// (change request 3), TYPE fields a fresh value.
func (l *lowerer) allocFunc(ct *types.ClassType) *ir.Func {
	h := l.classHeap(ct)
	return l.genFunc("$new_C_"+ct.IRName(), nil, []ir.Type{ir.Ref(h)}, func(fs *fnState) {
		vals := []*ir.Value{fs.i32(int64(ct.ID))}
		for _, f := range ct.Fields {
			if at, ok := f.Type.(*types.ArrayType); ok && len(f.Dims) > 0 {
				vals = append(vals, fs.fixedArray(at, f.Dims))
				continue
			}
			vals = append(vals, fs.zero(f.Type))
		}
		fs.cur().SetReturn(fs.dop(ir.OpStructNew, ir.Ref(h), h, vals...))
	})
}

// newObject lowers New C(args) (a CallCtor with a class Result): the arguments in parameter
// order, the allocation, then the constructor with the new object as Me. The allocation
// never raises, so it is a plain OpCall like newStruct.
func (fs *fnState) newObject(c *sema.Call) *ir.Value {
	ct, ok := c.Result.(*types.ClassType)
	if !ok {
		panic(internalf("New of %s", c.Result))
	}
	args, outs := fs.callArgs(c, len(c.Proc.Params))
	alloc := fs.l.allocFunc(ct)
	obj := fs.v(ir.OpCall, alloc.Results[0])
	obj.Func = alloc
	fs.finishCall(c, fs.target(c), obj, args, outs)
	return obj
}

// ctorCall lowers a constructor call in an expression: New C(args), or T(args) for a TYPE
// with a Sub New, which runs the constructor on a fresh zero value. Base constructor calls
// run only in ctorPrologue.
func (fs *fnState) ctorCall(c *sema.Call) (*ir.Value, types.Type) {
	switch t := c.Result.(type) {
	case *types.ClassType:
		return fs.newObject(c), t
	case *types.StructType:
		args, outs := fs.callArgs(c, len(c.Proc.Params))
		v := fs.newStruct(t)
		fs.finishCall(c, fs.target(c), v, args, outs)
		return v, t
	}
	panic(internalf("constructor call with result %s", c.Result))
}

// memberPrologue runs after the parameters are set up: a constructor starts with its base
// call and the field initializers, and an init proc consists of its initializers only.
func (fs *fnState) memberPrologue() {
	switch fs.proc.Role {
	case sema.RoleCtor:
		fs.ctorPrologue()
	case sema.RoleInit:
		fs.initBody()
	}
}

// ctorPrologue is the constructor order of Part 0 §4.2: the explicit MyBase.New(...) under its
// own statement id (statement skips it in the body) or the implicit base call, then the
// class's init proc.
func (fs *fnState) ctorPrologue() {
	p := fs.proc
	if p.BaseStmt != nil {
		if id, ok := fs.l.stmtIDs[p.BaseStmt]; ok {
			fs.mark(id)
		}
	}
	if p.BaseCall != nil {
		fs.methodCall(p.BaseCall)
	}
	ct, ok := p.Owner.(*types.ClassType)
	if !ok {
		return
	}
	if ci := fs.l.prog.ClassInfo[ct]; ci != nil && ci.Init != nil {
		me, _ := fs.me()
		fs.callFunc(fs.l.funcs[ci.Init], me)
	}
}

// initBody is the body of an init proc: Me.<field> = <initializer> for each entry of
// ClassInfo.Inits, in declaration order, each under its own statement id.
func (fs *fnState) initBody() {
	ct, _ := fs.proc.Owner.(*types.ClassType)
	ci := fs.l.prog.ClassInfo[ct]
	if ci == nil {
		panic(internalf("init proc %s has no class", fs.proc.IRName()))
	}
	me, _ := fs.me()
	for _, fi := range ci.Inits {
		fs.markInit(fi.Init)
		fs.storeInit(fs.classField(me, ct, fi.Member.Field), fi.Init)
	}
}

// classDecl runs the Shared initializers of a class where its declaration stands in Main.
// A generic template has no ClassDecls entry and lowers to nothing.
func (fs *fnState) classDecl(d *ast.ClassDecl) {
	ci := fs.l.prog.ClassDecls[d]
	if ci == nil {
		return
	}
	for _, fi := range ci.Shared {
		fs.markInit(fi.Init)
		fs.storeInit(fs.symLval(fi.Sym), fi.Init)
	}
}

// storeInit stores a field initializer, which sema has converted to the field type. A TYPE
// field keeps its own value and receives a copy.
func (fs *fnState) storeInit(lv lval, init ast.Expr) {
	v, t := fs.exprT(init)
	if lv.t.Kind() == types.Struct {
		fs.assignStruct(lv, v)
		return
	}
	lv.store(fs.convert(v, t, lv.t))
}

// markInit marks the statement id that assignStmtIDs gave an initializer.
func (fs *fnState) markInit(init ast.Expr) {
	if id, ok := fs.l.initIDs[init]; ok {
		fs.mark(id)
	}
}
```

- [ ] **Step 7: Create `members.go`**

File: `internal/wasbas/lower/members.go`
```go
package lower

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/sema"
	"aurago/internal/wasbas/types"
)

// callFunc emits the call of a user procedure, method, accessor, operator, constructor, init
// proc, dispatcher or lambda f. Its type is Void, the single result, or a tuple of the
// results. Part E attaches its unwind check here.
func (fs *fnState) callFunc(f *ir.Func, args ...*ir.Value) *ir.Value {
	t := ir.Void
	switch len(f.Results) {
	case 0:
	case 1:
		t = f.Results[0]
	default:
		t = ir.Tuple(f.Results...)
	}
	call := fs.v(ir.OpCall, t, args...)
	call.Func = f
	return call
}

// checkNull raises error 91 when the object x is Nothing.
func (fs *fnState) checkNull(x *ir.Value) {
	fs.v(ir.OpCheckNull, ir.Void, x, fs.stmtVal())
}

// object evaluates a receiver. A class or interface value is checked for Nothing, except an
// explicit Me.
func (fs *fnState) object(e ast.Expr) (*ir.Value, types.Type) {
	v, t := fs.exprT(e)
	if _, isMe := e.(*ast.MeExpr); !isMe && types.IsRef(t) {
		fs.checkNull(v)
	}
	return v, t
}

// receiver evaluates the Me argument of a member call, converted to the callee's Me type (an
// upcast when the receiver's class derives from the callee's owner). A Shared call has no Me;
// its receiver, if written, is evaluated and dropped.
func (fs *fnState) receiver(c *sema.Call) *ir.Value {
	p := c.Proc
	if c.Static || p.Me == nil {
		if c.Recv != nil {
			fs.exprT(c.Recv)
		}
		return nil
	}
	var v *ir.Value
	var t types.Type
	if c.Recv != nil {
		v, t = fs.object(c.Recv)
	} else {
		v, t = fs.me()
	}
	return fs.convert(v, t, p.Me.Type)
}

// target is the function a call runs. D3 sends virtual calls through CHA or a dispatcher.
func (fs *fnState) target(c *sema.Call) *ir.Func {
	f := fs.l.funcs[c.Proc]
	if f == nil {
		panic(internalf("procedure %s has no IR function", c.Proc.IRName()))
	}
	return f
}

// methodCall lowers a method, accessor or user operator call, and the base constructor call
// of ctorPrologue: the receiver first, then the arguments in parameter order.
func (fs *fnState) methodCall(c *sema.Call) (*ir.Value, types.Type) {
	me := fs.receiver(c)
	args, outs := fs.callArgs(c, len(c.Proc.Params))
	return fs.finishCall(c, fs.target(c), me, args, outs)
}

// compoundCall lowers "target op= value" with a user operator (Info.Calls[assignStmt], Args
// [Target, Value]). The target is read once through lv; assign converts the result back.
func (fs *fnState) compoundCall(c *sema.Call, lv lval) (*ir.Value, types.Type) {
	ps := c.Proc.Params
	a := fs.convert(lv.load(), lv.t, ps[0].Type)
	b, bt := fs.exprT(c.Args[1])
	b = fs.convert(b, bt, ps[1].Type)
	return fs.finishCall(c, fs.target(c), nil, []*ir.Value{a, b}, nil)
}

// memberLval resolves a full property access (Info.Props) or a field, auto-property or Shared
// member access (Info.Members). ok is false for every other expression.
func (fs *fnState) memberLval(e ast.Expr) (lval, bool) {
	info := fs.l.info
	if pr := info.Props[e]; pr != nil {
		return fs.propLval(pr), true
	}
	if mr := info.Members[e]; mr != nil {
		return fs.memberRefLval(mr), true
	}
	return lval{}, false
}

// memberRefLval is the location of a MemberRef. A Shared member is its global, and a written
// receiver is evaluated and dropped. An instance member is a field of the receiver or of Me.
func (fs *fnState) memberRefLval(mr *sema.MemberRef) lval {
	if mr.Member.Shared {
		if mr.Recv != nil {
			fs.exprT(mr.Recv)
		}
		return fs.symLval(mr.Sym)
	}
	var obj *ir.Value
	if mr.Recv != nil {
		obj, _ = fs.object(mr.Recv)
	} else {
		obj, _ = fs.me()
	}
	return fs.ownerField(obj, mr.Member.Owner, mr.Field)
}

// ownerField is field f of obj, declared by owner: a class or a TYPE.
func (fs *fnState) ownerField(obj *ir.Value, owner types.Type, f *types.Field) lval {
	switch o := owner.(type) {
	case *types.ClassType:
		return fs.classField(obj, o, f)
	case *types.StructType:
		h := fs.l.structs[o]
		return lval{t: f.Type, load: func() *ir.Value { return fs.sget(h, obj, f.Index) }, store: func(v *ir.Value) { fs.sset(h, obj, f.Index, v) }}
	}
	panic(internalf("field %s of %s", f.Name, owner))
}

// classField is field f of obj, declared by class ct.
func (fs *fnState) classField(obj *ir.Value, ct *types.ClassType, f *types.Field) lval {
	return lval{t: f.Type, load: func() *ir.Value { return fs.fieldGet(obj, ct, f) }, store: func(v *ir.Value) { fs.fieldSet(obj, ct, f, v) }}
}

// fieldGet reads field f of class ct (its declaring class) from obj, which may be a derived
// class. IR field 0 is the class id.
func (fs *fnState) fieldGet(obj *ir.Value, ct *types.ClassType, f *types.Field) *ir.Value {
	return fs.sget(fs.l.classHeap(ct), obj, f.Index+1)
}

// fieldSet writes field f of class ct in obj.
func (fs *fnState) fieldSet(obj *ir.Value, ct *types.ClassType, f *types.Field, v *ir.Value) {
	fs.sset(fs.l.classHeap(ct), obj, f.Index+1, v)
}

// propLval is a full property access. The receiver and the index arguments are evaluated
// once, so a compound assignment runs the getter and then the setter on the same values; the
// setter gets the new value as its last argument. A plain write has only Set, whose Args are
// the index arguments.
func (fs *fnState) propLval(pr *sema.PropRef) lval {
	c, n := pr.Get, 0
	if c != nil {
		n = len(c.Proc.Params)
	} else {
		c = pr.Set
		n = len(c.Proc.Params) - 1
	}
	me := fs.receiver(c)
	args, _ := fs.callArgs(c, n)
	load := func() *ir.Value {
		v, _ := fs.finishCall(pr.Get, fs.target(pr.Get), me, args, nil)
		return v
	}
	store := func(v *ir.Value) {
		fs.finishCall(pr.Set, fs.target(pr.Set), me, append(append([]*ir.Value(nil), args...), v), nil)
	}
	return lval{t: pr.Member.Type, load: load, store: store}
}
```

- [ ] **Step 8: Create `refs.go`**

File: `internal/wasbas/lower/refs.go`
```go
package lower

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/types"
)

// objectExpr lowers the object expressions of Part 0 P4a §8.2 that natural has no case for:
// member and property reads, Me, Nothing, Is/IsNot, New, user operators and method calls
// without parentheses. ok is false for every other expression, so P3 programs take the
// unchanged paths.
func (fs *fnState) objectExpr(e ast.Expr) (*ir.Value, types.Type, bool) {
	info := fs.l.info
	if lv, ok := fs.memberLval(e); ok {
		return lv.load(), lv.t, true
	}
	switch e := e.(type) {
	case *ast.MeExpr:
		v, t := fs.me()
		return v, t, true
	case *ast.NothingLit:
		var t types.Type = types.TNothing
		if to := info.Convert[e]; to != nil {
			t = to
		}
		return fs.zero(t), t, true
	case *ast.IsExpr:
		return fs.isExpr(e), types.TBoolean, true
	case *ast.NewExpr, *ast.UnaryExpr, *ast.BinaryExpr:
		if c := info.Calls[e]; c != nil {
			v, t := fs.call(c)
			return v, t, true
		}
	case *ast.SelectorExpr:
		if c := info.Calls[e]; c != nil && info.Qualified[e] == nil {
			v, t := fs.call(c)
			return v, t, true
		}
	}
	return nil, nil, false
}

// me returns the current object and its type, the owner class or TYPE. D5 reads it from the
// environment inside a lambda.
func (fs *fnState) me() (*ir.Value, types.Type) {
	if fs.proc == nil || fs.proc.Me == nil {
		panic(internalf("Me outside an instance member"))
	}
	return fs.readVar(fs.proc.Me), fs.proc.Me.Type
}

// null is the Nothing value of a class, interface or Nothing type: a typed const.null.
func (fs *fnState) null(t types.Type) *ir.Value {
	h := fs.l.irType(t).Heap
	return fs.dop(ir.OpConstNull, ir.Ref(h), h)
}

// convertRef converts from Nothing (to the target's default value: "", 0, a zero TYPE, an
// empty array or a typed null) and between reference types. A value whose IR heap differs
// from the target's gets an explicit ref.cast (change request 4); sema only asks for upcasts
// here, and D3's casts check downcasts first. ok is false for every other conversion.
func (fs *fnState) convertRef(v *ir.Value, from, to types.Type) (*ir.Value, bool) {
	if from.Kind() == types.Nothing {
		return fs.zero(to), true
	}
	if !types.IsRef(from) || !types.IsRef(to) {
		return nil, false
	}
	h := fs.l.irType(to).Heap
	if v.Type.Heap == h {
		return v, true
	}
	return fs.dop(ir.OpRefCast, ir.Ref(h), h, v), true
}

// isExpr lowers "a Is b" and "a IsNot b" to ref.eq; the result is a Boolean (-1 or 0).
func (fs *fnState) isExpr(e *ast.IsExpr) *ir.Value {
	a, _ := fs.exprT(e.X)
	b, _ := fs.exprT(e.Y)
	eq := fs.v(ir.OpRefEq, ir.I32, a, b)
	if e.Not {
		eq = fs.v(ir.OpEq, ir.I32, eq, fs.i32(0))
	}
	return fs.v(ir.OpNeg, ir.I32, eq)
}
```

- [ ] **Step 9: `calls.go`: split `userCall` into `callArgs` and `finishCall`**

The emitted sequence is unchanged: the arguments in parameter order, one `OpCall`, the result, then the copy-out stores. `finishCall` puts `me` in front of the arguments when it is not nil.

Edit: `internal/wasbas/lower/calls.go`
Old:
```go
func (fs *fnState) userCall(c *sema.Call) (*ir.Value, types.Type) {
	p := c.Proc
	f := fs.l.funcs[p]
	if f == nil {
		panic(internalf("procedure %s has no IR function", p.Name))
	}
	args := make([]*ir.Value, len(p.Params))
	outs := make([]*lval, len(p.Params))
	for i, ps := range p.Params {
		var arg ast.Expr
		if i < len(c.Args) {
			arg = c.Args[i]
		}
		switch {
		case arg != nil && i < len(c.ByRefOut) && c.ByRefOut[i]:
			lv := fs.lvalue(arg)
			outs[i] = &lv
			args[i] = fs.convert(lv.load(), lv.t, ps.Type)
		case arg != nil:
			v, t := fs.exprT(arg)
			args[i] = fs.convert(v, t, ps.Type)
		default:
			d := defaultArg(c, ps, i)
			args[i] = fs.convert(fs.constVal(*d), d.Type, ps.Type)
		}
	}
	t := ir.Void
	switch len(f.Results) {
	case 0:
	case 1:
		t = f.Results[0]
	default:
		t = ir.Tuple(f.Results...)
	}
	call := fs.v(ir.OpCall, t, args...)
	call.Func = f
	result := func(i int) *ir.Value {
		if len(f.Results) == 1 {
			return call
		}
		e := fs.v(ir.OpExtract, f.Results[i], call)
		e.AuxInt = int64(i)
		return e
	}
	k := 0
	var ret *ir.Value
	if p.Result != nil {
		ret = result(0)
		k = 1
	}
	for i, ps := range p.Params {
		if !copyOut(ps) {
			continue
		}
		if outs[i] != nil {
			outs[i].store(fs.convert(result(k), ps.Type, outs[i].t))
		}
		k++
	}
	rt := c.Result
	if rt == nil {
		rt = types.TVoid
	}
	return ret, rt
}
```
New:
```go
func (fs *fnState) userCall(c *sema.Call) (*ir.Value, types.Type) {
	f := fs.target(c)
	args, outs := fs.callArgs(c, len(c.Proc.Params))
	return fs.finishCall(c, f, nil, args, outs)
}

// callArgs evaluates the arguments of c for the first n parameters of c.Proc, in parameter
// order, converted to the parameter types. outs holds the location of each ByRef lvalue
// argument; finishCall writes it back.
func (fs *fnState) callArgs(c *sema.Call, n int) ([]*ir.Value, []*lval) {
	p := c.Proc
	args := make([]*ir.Value, n)
	outs := make([]*lval, n)
	for i, ps := range p.Params[:n] {
		var arg ast.Expr
		if i < len(c.Args) {
			arg = c.Args[i]
		}
		switch {
		case arg != nil && i < len(c.ByRefOut) && c.ByRefOut[i]:
			lv := fs.lvalue(arg)
			outs[i] = &lv
			args[i] = fs.convert(lv.load(), lv.t, ps.Type)
		case arg != nil:
			v, t := fs.exprT(arg)
			args[i] = fs.convert(v, t, ps.Type)
		default:
			d := defaultArg(c, ps, i)
			args[i] = fs.convert(fs.constVal(*d), d.Type, ps.Type)
		}
	}
	return args, outs
}

// finishCall calls f with me (nil for none) in front of args, writes the copy-out results
// back to outs and returns the function result with its BASIC type.
func (fs *fnState) finishCall(c *sema.Call, f *ir.Func, me *ir.Value, args []*ir.Value, outs []*lval) (*ir.Value, types.Type) {
	p := c.Proc
	if me != nil {
		args = append([]*ir.Value{me}, args...)
	}
	call := fs.callFunc(f, args...)
	result := func(i int) *ir.Value {
		if len(f.Results) == 1 {
			return call
		}
		e := fs.v(ir.OpExtract, f.Results[i], call)
		e.AuxInt = int64(i)
		return e
	}
	k := 0
	var ret *ir.Value
	if p.Result != nil {
		ret = result(0)
		k = 1
	}
	for i, ps := range p.Params {
		if !copyOut(ps) {
			continue
		}
		if i < len(outs) && outs[i] != nil {
			outs[i].store(fs.convert(result(k), ps.Type, outs[i].t))
		}
		k++
	}
	rt := c.Result
	if rt == nil {
		rt = types.TVoid
	}
	return ret, rt
}
```

- [ ] **Step 10: `expr.go`: the object hook, reference conversions, member and constructor calls**

Edit: `internal/wasbas/lower/expr.go`
Old:
```go
	if c, ok := info.Consts[e]; ok {
		return fs.constVal(c), c.Type
	}
	switch e := e.(type) {
	case *ast.ParenExpr:
		return fs.exprT(e.X)
```
New:
```go
	if c, ok := info.Consts[e]; ok {
		return fs.constVal(c), c.Type
	}
	if v, t, ok := fs.objectExpr(e); ok {
		return v, t
	}
	switch e := e.(type) {
	case *ast.ParenExpr:
		return fs.exprT(e.X)
```

Edit: `internal/wasbas/lower/expr.go`
Old:
```go
// convert performs a numeric/Boolean conversion; identical types are a no-op.
func (fs *fnState) convert(v *ir.Value, from, to types.Type) *ir.Value {
	if to == nil || from == nil || types.Identical(from, to) {
		return v
	}
	fk := from.Kind()
```
New:
```go
// convert performs a numeric/Boolean conversion; identical types are a no-op. Nothing and
// reference conversions go through convertRef.
func (fs *fnState) convert(v *ir.Value, from, to types.Type) *ir.Value {
	if to == nil || from == nil || types.Identical(from, to) {
		return v
	}
	if r, ok := fs.convertRef(v, from, to); ok {
		return r
	}
	fk := from.Kind()
```

Edit: `internal/wasbas/lower/expr.go`
Old:
```go
func (fs *fnState) call(c *sema.Call) (*ir.Value, types.Type) {
	if c.Kind == sema.CallUser {
		return fs.userCall(c)
	}
	return fs.builtinCall(c)
}
```
New:
```go
func (fs *fnState) call(c *sema.Call) (*ir.Value, types.Type) {
	switch c.Kind {
	case sema.CallUser:
		return fs.userCall(c)
	case sema.CallMethod:
		return fs.methodCall(c)
	case sema.CallCtor:
		return fs.ctorCall(c)
	}
	return fs.builtinCall(c)
}
```

- [ ] **Step 11: `stmt.go`: class declarations, expression statements, member targets, user compound operators**

Edit: `internal/wasbas/lower/stmt.go`
Old:
```go
func (fs *fnState) statement(s ast.Stmt) {
	if id, ok := fs.l.stmtIDs[s]; ok {
		fs.mark(id)
	}
	switch s := s.(type) {
	case *ast.ConstStmt, *ast.OptionStmt, *ast.TypeDecl, *ast.ProcDecl, *ast.DataStmt, *ast.StopStmt:
```
New:
```go
func (fs *fnState) statement(s ast.Stmt) {
	// The explicit MyBase.New(...) already ran in the constructor prologue.
	if fs.proc != nil && fs.proc.BaseStmt != nil && s == fs.proc.BaseStmt {
		return
	}
	if id, ok := fs.l.stmtIDs[s]; ok {
		fs.mark(id)
	}
	switch s := s.(type) {
	case *ast.ConstStmt, *ast.OptionStmt, *ast.TypeDecl, *ast.ProcDecl, *ast.DataStmt, *ast.StopStmt, *ast.InterfaceDecl, *ast.EnumDecl:
	case *ast.ClassDecl:
		fs.classDecl(s)
	case *ast.ExprStmt:
		fs.exprT(s.X)
```

Edit: `internal/wasbas/lower/stmt.go`
Old:
```go
func (fs *fnState) lvalue(e ast.Expr) lval {
	switch e := e.(type) {
	case *ast.Ident:
		return fs.symLval(fs.symOf(e))
```
New:
```go
func (fs *fnState) lvalue(e ast.Expr) lval {
	if lv, ok := fs.memberLval(e); ok {
		return lv
	}
	switch e := e.(type) {
	case *ast.Ident:
		return fs.symLval(fs.symOf(e))
```

Edit: `internal/wasbas/lower/stmt.go`
Old:
```go
	if s.Op == ast.Assign {
		v, t = fs.exprT(s.Value)
	} else {
```
New:
```go
	if c := fs.l.info.Calls[s]; c != nil {
		v, t = fs.compoundCall(c, lv)
	} else if s.Op == ast.Assign {
		v, t = fs.exprT(s.Value)
	} else {
```

A TYPE-valued property is written through its setter, which copies its ByVal parameter. Only other TYPE targets are copied into in place.

Edit: `internal/wasbas/lower/stmt.go`
Old:
```go
	if lv.t.Kind() == types.Struct {
		fs.assignStruct(lv, v)
		return
	}
	lv.store(fs.convert(v, t, lv.t))
```
New:
```go
	if lv.t.Kind() == types.Struct && fs.l.info.Props[s.Target] == nil {
		fs.assignStruct(lv, v)
		return
	}
	lv.store(fs.convert(v, t, lv.t))
```

- [ ] **Step 12: Build and run the new programs**

```bash
go build ./internal/wasbas/... && go test ./internal/wasbas/conformance -run 'TestConformance/cases/cls_' -count=1 -v
```
Expected: twelve `--- PASS: TestConformance/cases/cls_…` lines and `ok`. Each case ran at every level and profile `TestConformance` uses, including the wasm builds.

- [ ] **Step 13: Prove that nothing else changed**

P3 programs take none of the new paths:
- `Program.Classes`, `Shared`, `Members`, `Props` and the new `Calls` keys are empty;
- `Proc.IRName()` and `staticName` keep the P3 names;
- `assignStmtIDs` hands out the same ids;
- `userCall` emits the same sequence.

So the IR goldens, the L2 goldens and chaos runs, the debug-map checks and every existing conformance program pass without `-update`. The formatter corpus check also covers the twelve new programs.

```bash
go test ./internal/wasbas/lower/ ./internal/wasbas/resume/ ./internal/wasbas/codegen/ ./internal/wasbas/opt/ ./internal/wasbas/interp/ ./internal/wasbas/compiler/ -count=1
```
Expected: `ok` for all six packages.

```bash
go test ./internal/wasbas/conformance ./internal/wasbas/format/ -count=1
```
Expected: `ok` for both. If `TestFormatCorpus` fails on a new `cls_` program, the formatter (Part A) has a gap. Stop and report it; D does not edit `format`.

```bash
git status --short -- internal/wasbas/testdata/ir internal/wasbas/testdata/l2
```
Expected: no output. No golden file was written.

- [ ] **Step 14: Vet and format**

```bash
go vet ./internal/wasbas/lower/
```
Expected: no output, exit 0.

```bash
gofmt -l internal/wasbas/lower
```
Expected: no output.

```bash
wc -l internal/wasbas/lower/lower.go internal/wasbas/lower/expr.go internal/wasbas/lower/stmt.go internal/wasbas/lower/calls.go internal/wasbas/lower/classes.go internal/wasbas/lower/members.go internal/wasbas/lower/refs.go
```
Expected: every file has at most 800 lines.

- [ ] **Step 15: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): lower classes, constructors, fields, properties, operators and TYPE members" -- internal/wasbas/lower/lower.go internal/wasbas/lower/ssa.go internal/wasbas/lower/expr.go internal/wasbas/lower/stmt.go internal/wasbas/lower/calls.go internal/wasbas/lower/classes.go internal/wasbas/lower/members.go internal/wasbas/lower/refs.go internal/wasbas/testdata/conformance/cls_fields_new.bas internal/wasbas/testdata/conformance/cls_fields_new.out internal/wasbas/testdata/conformance/cls_ctor_order.bas internal/wasbas/testdata/conformance/cls_ctor_order.out internal/wasbas/testdata/conformance/cls_ctor_overloads.bas internal/wasbas/testdata/conformance/cls_ctor_overloads.out internal/wasbas/testdata/conformance/cls_methods_me.bas internal/wasbas/testdata/conformance/cls_methods_me.out internal/wasbas/testdata/conformance/cls_properties.bas internal/wasbas/testdata/conformance/cls_properties.out internal/wasbas/testdata/conformance/cls_shared.bas internal/wasbas/testdata/conformance/cls_shared.out internal/wasbas/testdata/conformance/cls_operators.bas internal/wasbas/testdata/conformance/cls_operators.out internal/wasbas/testdata/conformance/cls_type_members.bas internal/wasbas/testdata/conformance/cls_type_members.out internal/wasbas/testdata/conformance/cls_nothing_is.bas internal/wasbas/testdata/conformance/cls_nothing_is.out internal/wasbas/testdata/conformance/cls_null_error.bas internal/wasbas/testdata/conformance/cls_null_error.out internal/wasbas/testdata/conformance/cls_byref_fields.bas internal/wasbas/testdata/conformance/cls_byref_fields.out internal/wasbas/testdata/conformance/cls_field_kinds.bas internal/wasbas/testdata/conformance/cls_field_kinds.out
```
Expected: detect-changes lists the edited lowering symbols (partial or UNKNOWN is expected for WasBas). The helper commits exactly these 32 paths.

### Task D3: CHA, dispatchers, casts and TypeOf

**What this task does.** It completes class lowering with the dynamic parts of Part 0 P4a §8.2 and §4.7:
- class hierarchy analysis (CHA);
- the generated dispatchers `$virt_<C>.<member>`, `$iface_<I>.<member>` and `$isa_<I>`;
- `DirectCast`, `TryCast` and `CType` on classes and interfaces;
- `TypeOf … Is/IsNot`;
- the IR golden `classes`;
- the updated header comment of `resume/callgraph.go`.

**Records used:**
- `Call.Virtual`, `Call.Member`, `Call.Proc`, `Call.Recv`, `Call.Static` and `Call.Base` (B3 `receiverOf`);
- `Member.Slot`, `Abstract`, `Auto`, `Field`, `Overload`, `LocalName` and `IRName`;
- `ClassType.ID`, `Last`, `MustInherit`, `Impls` and `Implements`;
- `Program.Classes` and `Program.Members` (`MemberInfo.Proc/Get/Set`);
- `Info.TypeRefs[e.Type]` of a `CastExpr` or `TypeOfExpr` (B4 hand-off: lowering checks downcasts from the `CastExpr` itself).

**Design:**
- **Receiver, then callee.** `receiver(c)` now returns the receiver and its static type without converting it. The new `callee(c, v, t)` picks the function and converts `v` to that function's `Me` parameter. `methodCall` and `propLval` use the pair. Non-virtual calls behave exactly as in D2: they convert to `c.Proc.Me.Type` and call `target(c)`.
- **CHA.** A virtual call on a receiver of static class C looks at every class in `Program.Classes[C.ID..C.Last]` that is not `MustInherit`. For each one it finds the nearest non-abstract member in the call's slot (`virtualImpl`).
  - If all of them run the same procedure P, and P has the same IR result shape as `c.Proc` (`sameShape`; an override may differ in `ByRef`), the call goes directly to P.
  - The receiver then gets an explicit `ref.cast` to P's owner. This can be a downcast, and it is safe: every class that can occur derives from P's owner, and the receiver has already passed its null check.
- **Dispatchers** are `FuncGen` functions built once per (receiver type, slot or interface member, accessor) key. They keep the key in a lazily created map, `lowerer.dispatch`.
  - **Parameters:** `Me` as a reference to C (or to `Object` for interfaces), followed by the arguments of `c.Proc`.
  - **Body:** read `cid`, `switch` on `cid − first`. Classes that run the same member share one case. Every other id goes to one `unreachable` block.
  - **Each case** does `ref.cast` to the implementation's owner, makes a direct call and returns in `c.Proc`'s result layout (`runImpl`). A copy-out that the implementation lacks returns the incoming argument unchanged.
  - **Auto-properties.** An auto-property that implements an interface property is read or written as its field.
- **Names.**
  - `$virt_<C IRName>.<LocalName>[#n]`, where `#n` is the overload suffix of the member the call sees (`c.Member`). Two different slots seen from one class can get the same name: a derived class may add a new Overridable overload whose suffix matches an inherited one. The second dispatcher is then named `…~2`.
  - `$iface_<I IRName>.<LocalName>[#n]` (`Member.IRName` of the interface member). Its table spans only the ids of the classes that implement the member.
  - `$isa_<I IRName>(cid) -> i32`.
- **Casts.** A cast keeps the D2 conversion path when the source or target is not a class or interface, or when `types.Widens` proves it. That covers identity, upcasts, `Nothing` (sema recorded `Convert`), numbers and enums. Every other class or interface cast tests at run time:
  - `test.null` sends `Nothing` straight through (`ref.cast` passes null);
  - a class target uses the id range test `cid − T.ID <=u T.Last − T.ID` (`eq` when T has no subclasses);
  - an interface target calls `$isa_<I>`;
  - on failure, `DirectCast`/`CType` raise 13 at the statement, and `TryCast` gives `Nothing`.
- **TypeOf.** The result is False for `Nothing`; otherwise it is the same instance test as a Boolean. `IsNot` is the bitwise `Not` of the `Is` result, so `TypeOf Nothing IsNot T` is True, as in VB. Part 0 §4.7's "False for Nothing" is read as the `Is` form. The corpus does not test `IsNot` on `Nothing`.
- **Unchanged.** Old programs and D2 programs (no `Overridable`, interfaces or casts) produce the same IR: non-virtual paths emit the same values, and dispatchers are created only on first use.

**Files:**
- Create: `internal/wasbas/lower/dispatch.go` and `internal/wasbas/lower/casts.go`.
- Modify `internal/wasbas/lower/members.go`: `receiver` (new signature), `target` (comment), `methodCall`, `propLval`.
- Modify `internal/wasbas/lower/refs.go`: two `objectExpr` cases.
- Modify `internal/wasbas/lower/lower.go`: the `dispatch` field.
- Modify `internal/wasbas/resume/callgraph.go`: the header comment of `callGraph` only.
- Test, conformance programs: create `cls_virtual_dispatch`, `cls_mustinherit`, `cls_virtual_props`, `cls_virtual_byref`, `cls_virtual_overloads`, `cls_iface_basic`, `cls_iface_props`, `cls_iface_inherit`, `cls_casts`, `cls_cast_error` and `cls_typeof` under `internal/wasbas/testdata/conformance/` (`.bas` plus `.out` each).
- Test, IR golden: create `internal/wasbas/testdata/ir/classes.bas`, plus the generated `classes.l0.ir` and `classes.l1.ir`.

- [ ] **Step 1: Write the conformance programs**

Every `.out` file ends with a newline. Names avoid builtins (`Sound`, `Circle`, `Rect`, `Line`, `Color`, `Width`, `Replace`, …) and keywords. No module variable shares a name, compared case-insensitively, with a class or with a field that a method reads.

File: `internal/wasbas/testdata/conformance/cls_virtual_dispatch.bas`
```basic
' cls_virtual_dispatch: Overridable and Overrides pick the method of the object's class
Class Animal
    Overridable Function Noise() As String
        Return "..."
    End Function
    Overridable Function Legs() As Integer
        Return 4
    End Function
End Class
Class Dog
    Inherits Animal
    Overrides Function Noise() As String
        Return "woof"
    End Function
End Class
Class Puppy
    Inherits Dog
End Class
Class Bird
    Inherits Animal
    Overrides Function Noise() As String
        Return "tweet"
    End Function
    Overrides Function Legs() As Integer
        Return 2
    End Function
End Class
Sub Speak(tag As String, a As Animal)
    Print tag & ": " & a.Noise() & " on " & a.Legs() & " legs"
End Sub
Speak "animal", New Animal()
Speak "dog", New Dog()
Speak "puppy", New Puppy()
Speak "bird", New Bird()
Dim pup As Dog = New Puppy()
Print "dog var: " & pup.Noise() & " " & pup.Legs()
Dim pet As Animal = pup
Print "same: " & (pet Is pup) & " " & pet.Noise()
Dim b As Bird = New Bird()
Print "bird var: " & b.Noise() & " " & b.Legs()
```

File: `internal/wasbas/testdata/conformance/cls_virtual_dispatch.out`
```text
animal: ... on 4 legs
dog: woof on 4 legs
puppy: woof on 4 legs
bird: tweet on 2 legs
dog var: woof 4
same: True woof
bird var: tweet 2
```

File: `internal/wasbas/testdata/conformance/cls_mustinherit.bas`
```basic
' cls_mustinherit: MustOverride members run the derived code; a lone subclass is called directly
MustInherit Class Shape
    Public Label As String
    MustOverride Function Area() As Integer
    MustOverride Function Corners() As Integer
    Function Info() As String
        Return Label & " area " & Area() & " corners " & Corners()
    End Function
End Class
Class Square
    Inherits Shape
    Public Side As Integer
    Overrides Function Area() As Integer
        Return Side * Side
    End Function
    Overrides Function Corners() As Integer
        Return 4
    End Function
End Class
Class Tri
    Inherits Shape
    Public W As Integer
    Public H As Integer
    Overrides Function Area() As Integer
        Return W * H \ 2
    End Function
    Overrides Function Corners() As Integer
        Return 3
    End Function
End Class
MustInherit Class Token
    MustOverride Function Text() As String
End Class
Class Word
    Inherits Token
    Public Chars As String
    Overrides Function Text() As String
        Return "<" & Chars & ">"
    End Function
End Class
Dim sq As New Square
sq.Label = "sq"
sq.Side = 5
Dim tr As New Tri
tr.Label = "tri"
tr.W = 6
tr.H = 3
Dim s As Shape = sq
Print s.Info()
s = tr
Print s.Info()
Print "area sum " & (sq.Area() + tr.Area())
Dim wd As New Word
wd.Chars = "hi"
Dim tk As Token = wd
Print tk.Text()
```

File: `internal/wasbas/testdata/conformance/cls_mustinherit.out`
```text
sq area 25 corners 4
tri area 9 corners 3
area sum 34
<hi>
```

File: `internal/wasbas/testdata/conformance/cls_virtual_props.bas`
```basic
' cls_virtual_props: Overridable properties dispatch Get and Set; a compound assignment uses both
Class Gauge
    Protected mV As Integer
    Public Overridable Property Level As Integer
        Get
            Return mV
        End Get
        Set(value As Integer)
            mV = value
        End Set
    End Property
    Public Overridable ReadOnly Property Unit As String
        Get
            Return "pt"
        End Get
    End Property
End Class
Class Capped
    Inherits Gauge
    Public Overrides Property Level As Integer
        Get
            Return mV
        End Get
        Set(value As Integer)
            If value > 10 Then value = 10
            mV = value
        End Set
    End Property
    Public Overrides ReadOnly Property Unit As String
        Get
            Return "max10"
        End Get
    End Property
End Class
Sub Fill(g As Gauge, n As Integer)
    g.Level = n
    g.Level += 3
    Print g.Level & " " & g.Unit
End Sub
Fill New Gauge(), 9
Fill New Capped(), 9
Fill New Capped(), 2
Dim c As New Capped
c.Level = 50
Print "direct " & c.Level & " " & c.Unit
```

File: `internal/wasbas/testdata/conformance/cls_virtual_props.out`
```text
12 pt
10 max10
5 max10
direct 10 max10
```

File: `internal/wasbas/testdata/conformance/cls_virtual_byref.bas`
```basic
' cls_virtual_byref: dispatched methods with ByRef parameters and loops copy their results back
Class Counter
    Overridable Sub Bump(ByRef n As Integer, times As Integer)
        n = n + times
    End Sub
    Overridable Function Walk(ByRef total As Integer, upTo As Integer) As String
        Dim i As Integer
        For i = 1 To upTo
            total = total + i
        Next
        Return "walk"
    End Function
End Class
Class Doubler
    Inherits Counter
    Overrides Sub Bump(ByRef n As Integer, times As Integer)
        Dim i As Integer
        For i = 1 To times
            n = n * 2
        Next
    End Sub
    Overrides Function Walk(ByRef total As Integer, upTo As Integer) As String
        Dim r As String = MyBase.Walk(total, upTo)
        total = total * 10
        Return r & "x10"
    End Function
End Class
Sub Exercise(c As Counter, tag As String)
    Dim v As Integer = 1
    c.Bump v, 3
    Dim s As Integer = 0
    Dim w As String = c.Walk(s, 4)
    Print tag & ": v=" & v & " s=" & s & " " & w
End Sub
Exercise New Counter(), "counter"
Exercise New Doubler(), "doubler"
```

File: `internal/wasbas/testdata/conformance/cls_virtual_byref.out`
```text
counter: v=4 s=10 walk
doubler: v=8 s=100 walkx10
```

File: `internal/wasbas/testdata/conformance/cls_virtual_overloads.bas`
```basic
' cls_virtual_overloads: each overload of an Overridable method dispatches on its own
Class Printer
    Overridable Function Fmt(n As Integer) As String
        Return "int " & n
    End Function
    Overridable Function Fmt(s As String) As String
        Return "str " & s
    End Function
End Class
Class Fancy
    Inherits Printer
    Overrides Function Fmt(s As String) As String
        Return "fancy " & MyBase.Fmt(s)
    End Function
End Class
Class Loud
    Inherits Fancy
    Overrides Function Fmt(n As Integer) As String
        Return "LOUD " & n
    End Function
End Class
Sub Both(p As Printer)
    Print p.Fmt(7) & " | " & p.Fmt("a")
End Sub
Both New Printer()
Both New Fancy()
Both New Loud()
Dim f As Fancy = New Loud()
Print f.Fmt(1) & " | " & f.Fmt("b")
```

File: `internal/wasbas/testdata/conformance/cls_virtual_overloads.out`
```text
int 7 | str a
int 7 | fancy str a
LOUD 7 | fancy str a
LOUD 1 | fancy str b
```

File: `internal/wasbas/testdata/conformance/cls_iface_basic.bas`
```basic
' cls_iface_basic: unrelated classes implement one interface; calls through it reach each class
Interface IGreeter
    Function Greet(who As String) As String
    Sub Wave(times As Integer)
End Interface
Class English
    Implements IGreeter
    Function Greet(who As String) As String
        Return "hello " & who
    End Function
    Sub Wave(times As Integer)
        Print "waves " & times
    End Sub
End Class
Class Pirate
    Implements IGreeter
    Public Ship As String = "pearl"
    Function Greet(who As String) As String
        Return "ahoy " & who & " from the " & Ship
    End Function
    Sub Wave(times As Integer)
        Dim i As Integer
        For i = 1 To times
            Print "arr";
        Next
        Print
    End Sub
End Class
Sub Meet(g As IGreeter, who As String)
    Print g.Greet(who)
    g.Wave 2
End Sub
Dim e As New English
Dim p As New Pirate
Meet e, "ann"
Meet p, "bob"
Dim g1 As IGreeter = p
Dim g2 As IGreeter = p
Print "same: " & (g1 Is g2) & " " & (g1 Is e)
g1 = Nothing
Print "cleared: " & (g1 Is Nothing)
```

File: `internal/wasbas/testdata/conformance/cls_iface_basic.out`
```text
hello ann
waves 2
ahoy bob from the pearl
arrarr
same: True False
cleared: True
```

File: `internal/wasbas/testdata/conformance/cls_iface_props.bas`
```basic
' cls_iface_props: interface properties implemented by an auto-property and by full properties
Interface IHasTitle
    Property Title As String
    ReadOnly Property Size As Integer
End Interface
Class Book
    Implements IHasTitle
    Public Property Title As String = "untitled"
    Public Pages As Integer = 100
    Public ReadOnly Property Size As Integer
        Get
            Return Pages
        End Get
    End Property
End Class
Class Song
    Implements IHasTitle
    Private mT As String
    Public Property Title As String
        Get
            Return "~" & mT & "~"
        End Get
        Set(value As String)
            mT = UCase(value)
        End Set
    End Property
    Public ReadOnly Property Size As Integer
        Get
            Return Len(mT)
        End Get
    End Property
End Class
Sub Retitle(h As IHasTitle, t As String)
    Print "before: " & h.Title & " (" & h.Size & ")"
    h.Title = t
    Print "after: " & h.Title & " (" & h.Size & ")"
End Sub
Dim b As New Book
Retitle b, "Dune"
Print "book field: " & b.Title
Retitle New Song(), "tune"
```

File: `internal/wasbas/testdata/conformance/cls_iface_props.out`
```text
before: untitled (100)
after: Dune (100)
book field: Dune
before: ~~ (0)
after: ~TUNE~ (4)
```

File: `internal/wasbas/testdata/conformance/cls_iface_inherit.bas`
```basic
' cls_iface_inherit: interface calls follow overrides and inherited implementations; two interfaces
Interface IPrice
    Function Price() As Integer
End Interface
Interface ILabel
    Function Tag() As String
End Interface
Class Item
    Implements IPrice
    Public Cost As Integer = 10
    Overridable Function Price() As Integer
        Return Cost
    End Function
End Class
Class Sale
    Inherits Item
    Overrides Function Price() As Integer
        Return MyBase.Price() - 3
    End Function
End Class
Class Gift
    Inherits Sale
    Implements ILabel
    Function Tag() As String
        Return "gift " & Price()
    End Function
End Class
Sub Bill(p As IPrice)
    Print "price " & p.Price()
End Sub
Bill New Item()
Bill New Sale()
Dim g As New Gift
g.Cost = 20
Bill g
Dim lb As ILabel = g
Print lb.Tag()
Dim ip As IPrice = g
Print "same " & (ip Is lb)
```

File: `internal/wasbas/testdata/conformance/cls_iface_inherit.out`
```text
price 10
price 7
price 17
gift 17
same True
```

File: `internal/wasbas/testdata/conformance/cls_casts.bas`
```basic
' cls_casts: DirectCast, TryCast and CType between classes and interfaces; Nothing stays Nothing
Interface IShow
    Function Show() As String
End Interface
Class Node
    Public Id As Integer
End Class
Class Leaf
    Inherits Node
    Implements IShow
    Function Show() As String
        Return "leaf " & Id
    End Function
End Class
Class Branch
    Inherits Node
End Class
Dim n As Node = New Leaf()
n.Id = 7
Dim lf As Leaf = DirectCast(n, Leaf)
Print "direct: " & lf.Show()
Dim br As Branch = TryCast(n, Branch)
Print "try branch: " & (br Is Nothing)
Dim s As IShow = TryCast(n, IShow)
Print "try ishow: " & s.Show()
Dim back As Node = CType(s, Node)
Print "ctype back: " & back.Id & " " & (back Is n)
Dim nobody As Node = Nothing
Print "nothing: " & (DirectCast(nobody, Leaf) Is Nothing) & " " & (TryCast(nobody, IShow) Is Nothing)
n = New Branch()
Print "branch as ishow: " & (TryCast(n, IShow) Is Nothing)
Print "up: " & DirectCast(lf, Node).Id
```

File: `internal/wasbas/testdata/conformance/cls_casts.out`
```text
direct: leaf 7
try branch: True
try ishow: leaf 7
ctype back: 7 True
nothing: True True
branch as ishow: True
up: 7
```

File: `internal/wasbas/testdata/conformance/cls_cast_error.bas`
```basic
' cls_cast_error: DirectCast to the wrong class raises error 13 at its statement
' expect-error: 13 @ 13
Class Fruit
End Class
Class Apple
    Inherits Fruit
End Class
Class Pear
    Inherits Fruit
End Class
Dim f As Fruit = New Pear()
Print "start"
Dim a As Apple = DirectCast(f, Apple)
Print "not reached"
```

File: `internal/wasbas/testdata/conformance/cls_cast_error.out`
```text
start
```

File: `internal/wasbas/testdata/conformance/cls_typeof.bas`
```basic
' cls_typeof: TypeOf Is and IsNot test classes and interfaces; Nothing is of no type
Interface IFly
    Sub Fly()
End Interface
Class Vehicle
End Class
Class Car
    Inherits Vehicle
End Class
Class Plane
    Inherits Vehicle
    Implements IFly
    Sub Fly()
        Print "zoom"
    End Sub
End Class
Class Jet
    Inherits Plane
End Class
Function Kinds(v As Vehicle) As String
    Dim s As String = ""
    If TypeOf v Is Vehicle Then s = s & "V"
    If TypeOf v Is Car Then s = s & "C"
    If TypeOf v Is Plane Then s = s & "P"
    If TypeOf v Is Jet Then s = s & "J"
    If TypeOf v Is IFly Then s = s & "F"
    Return "[" & s & "]"
End Function
Print "vehicle " & Kinds(New Vehicle())
Print "car " & Kinds(New Car())
Print "plane " & Kinds(New Plane())
Print "jet " & Kinds(New Jet())
Print "nothing " & Kinds(Nothing)
Dim f As IFly = New Jet()
Print "fly is jet " & (TypeOf f Is Jet) & ", is car " & (TypeOf f Is Car)
f.Fly()
Dim c As New Car
Print "car isnot plane " & (TypeOf c IsNot Plane) & ", isnot vehicle " & (TypeOf c IsNot Vehicle)
```

File: `internal/wasbas/testdata/conformance/cls_typeof.out`
```text
vehicle [V]
car [VC]
plane [VPF]
jet [VPJF]
nothing []
fly is jet True, is car False
zoom
car isnot plane True, isnot vehicle False
```

What each program exercises:
- **`cls_virtual_dispatch`:**
  - `Speak` uses `$virt_Animal.Noise` and `$virt_Animal.Legs`.
  - `pup.Noise()` is a direct call by CHA (subtree Dog and Puppy).
  - `pup.Legs()` is a direct call to the inherited `Animal.Legs`, an upcast.
- **`cls_mustinherit`:**
  - `Info` makes implicit-`Me` calls of abstract members. Its dispatcher has an unreachable case for `Shape`.
  - `tk.Text()` is a direct call with a downcast from `Token` to `Word`.
- **`cls_virtual_props`:** the Get and Set dispatchers, a compound assignment through both, and a direct call by CHA on `Capped`.
- **`cls_virtual_byref`:** tuple results through `runImpl`. The loops in the overrides make both dispatchers may-suspend in the L2 chaos runs, so `resume` rewrites them.
- **`cls_virtual_overloads`:** the dispatchers `$virt_Printer.Fmt`, `$virt_Printer.Fmt#2` and `$virt_Fancy.Fmt`. `f.Fmt("b")` is direct.
- **`cls_iface_basic`:** a may-suspend interface dispatcher (`Pirate.Wave` loops), and `Is` on interface values.
- **`cls_iface_props`:** an interface property whose implementations are an auto-property (a field read and write in the dispatcher) and a full property.
- **`cls_iface_inherit`:** `Impls` follows an override. `Gift` implements `IPrice` through `Sale.Price`, and it has two interfaces.
- **`cls_casts` and `cls_cast_error`:** every runtime cast path, plus error 13.
- **`cls_typeof`:** the class range tests (`le.u` for `Vehicle` and `Plane`, `eq` for `Car` and `Jet`), `$isa_IFly`, `Nothing`, and `IsNot`.

- [ ] **Step 2: Write the IR golden program**

File: `internal/wasbas/testdata/ir/classes.bas`
```basic
Interface INamed
    Function Name() As String
End Interface
Class Animal
    Implements INamed
    Public Legs As Integer
    Overridable Function Noise() As String
        Return "..."
    End Function
    Function Name() As String
        Return "animal"
    End Function
End Class
Class Dog
    Inherits Animal
    Overrides Function Noise() As String
        Return "woof"
    End Function
End Class
Class Cat
    Inherits Animal
    Overrides Function Noise() As String
        Return "meow"
    End Function
End Class
Dim a As Animal = New Dog()
Dim n As INamed = a
Print a.Noise() & " " & n.Name()
If TypeOf a Is Dog Then Print "dog"
If TypeOf a Is INamed Then Print "named"
Dim c As Cat = TryCast(a, Cat)
Print "cat " & (c Is Nothing)
Dim d As Dog = DirectCast(a, Dog)
d.Legs = 4
Print d.Noise() & " " & a.Legs
```

Its output, at L0 and L1 alike, is `woof animal`, `dog`, `named`, `cat True` and `woof 4`. `TestIRGoldens` checks that both levels finish with the same stdout.

- [ ] **Step 3: Run the new tests and watch them fail**

```bash
go test ./internal/wasbas/conformance -run 'TestConformance/cases/cls_(virtual_|mustinherit|iface_|cast|typeof)' -count=1
go test ./internal/wasbas/lower/ -run 'TestIRGoldens/classes' -count=1
```
Expected: FAIL.
- The interface, `MustOverride`, cast and `TypeOf` programs, and `TestIRGoldens/classes`, report WB9001 from lowering: "procedure … has no IR function" for an abstract procedure, or no lowering for `CastExpr`/`TypeOfExpr`.
- The programs that use only `Overridable` run but print the base method's text, because every call is still direct.
- Sema must accept all eleven programs and the golden program. A WB1xxx or WB2xxx diagnostic here is a Part A/B gap: stop and report it rather than change the program.

- [ ] **Step 4: Impact analysis of the functions this task edits**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "methodCall" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "propLval" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "objectExpr" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "callGraph" --direction upstream --repo .
```
Expected: `risk: UNKNOWN` or LOW for each. The D2 symbols are newer than the index. On HIGH or CRITICAL, stop and report.

`receiver`, `target` and the `lowerer` struct are too generic for the index, so confirm their callers with a scoped grep:

```bash
git grep -n -e "fs\.receiver(" -e "fs\.target(" -e "fs\.methodCall(" -e "fs\.propLval(" -e "fs\.objectExpr(" -- internal/wasbas
```
Expected: every hit is in `internal/wasbas/lower/`. `fs.receiver(` is called only from `methodCall` and `propLval`, and both are rewritten in Step 7, so the new two-value signature breaks no other caller. Continue.

- [ ] **Step 5: Create `dispatch.go`**

File: `internal/wasbas/lower/dispatch.go`
```go
package lower

import (
	"strconv"

	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/sema"
	"aurago/internal/wasbas/types"
)

// dispatchKey identifies a dispatcher: the static receiver type (a class for $virt_, an
// interface for $iface_), the override slot or interface member, and the accessor.
type dispatchKey struct {
	recv types.Type
	slot *types.Member
	set  bool
}

// callee picks the function that a member call runs and converts the receiver v (static
// type t; nil for a Shared call) to its Me parameter (Part 0 P4a §8.2):
//   - a non-virtual call and a MyBase call run c.Proc;
//   - a virtual call on a class receiver runs the one procedure that every class of the
//     receiver's static subtree runs (CHA), otherwise $virt_<C>.<member>;
//   - a call on an interface receiver runs $iface_<I>.<member>.
func (fs *fnState) callee(c *sema.Call, v *ir.Value, t types.Type) (*ir.Value, *ir.Func) {
	if v == nil {
		return nil, fs.target(c)
	}
	if !c.Virtual {
		return fs.convert(v, t, c.Proc.Me.Type), fs.target(c)
	}
	l := fs.l
	set := l.isSetter(c)
	var f *ir.Func
	switch rt := t.(type) {
	case *types.InterfaceType:
		f = l.ifaceFunc(rt, c, set)
	case *types.ClassType:
		if p := l.onlyImpl(rt, c.Member.Slot, set); p != nil && sameShape(c.Proc, p) {
			f = l.funcs[p]
		} else {
			f = l.virtFunc(rt, c, set)
		}
	default:
		panic(internalf("virtual call of %s on %s", c.Member.Name, t))
	}
	if f == nil {
		panic(internalf("virtual call of %s has no IR function", c.Member.Name))
	}
	return fs.refTo(v, f.Params[0].Heap), f
}

// refTo returns the reference v as a reference to heap type h: v itself when it already has
// that type, else an explicit ref.cast (an upcast, or a downcast the caller has proven).
func (fs *fnState) refTo(v *ir.Value, h *ir.HeapType) *ir.Value {
	if v.Type.Heap == h {
		return v
	}
	return fs.dop(ir.OpRefCast, ir.Ref(h), h, v)
}

// memberProc is the procedure of member m: the method itself, or its Set or Get accessor.
// It is nil for an auto-property.
func (l *lowerer) memberProc(m *types.Member, set bool) *sema.Proc {
	mi := l.prog.Members[m]
	switch {
	case mi == nil:
		return nil
	case m.Kind != types.MemberProperty:
		return mi.Proc
	case set:
		return mi.Set
	}
	return mi.Get
}

// isSetter reports whether c calls the Set accessor of a property.
func (l *lowerer) isSetter(c *sema.Call) bool {
	return c.Member.Kind == types.MemberProperty && l.memberProc(c.Member, true) == c.Proc
}

// virtualImpl is the member that class k runs for an override slot: the nearest
// non-abstract member of k or its bases in that slot, or nil when there is none.
func virtualImpl(k *types.ClassType, slot *types.Member) *types.Member {
	for ; k != nil; k = k.Base {
		for _, m := range k.Members {
			if m.Slot == slot && !m.Abstract {
				return m
			}
		}
	}
	return nil
}

// ifaceImpl is the member that class k runs for the interface member im, or nil when k
// cannot be instantiated or does not implement im. An Overridable implementation follows
// k's overrides.
func ifaceImpl(k *types.ClassType, im *types.Member) *types.Member {
	if k.MustInherit {
		return nil
	}
	m := k.Impls[im]
	if m != nil && m.Slot != nil {
		m = virtualImpl(k, m.Slot)
	}
	return m
}

// onlyImpl is class hierarchy analysis: the procedure that every class of ct's subtree that
// can be instantiated runs for slot. It is nil when they run different procedures, when
// none can be instantiated, or for an auto-property.
func (l *lowerer) onlyImpl(ct *types.ClassType, slot *types.Member, set bool) *sema.Proc {
	var only *sema.Proc
	for _, k := range l.prog.Classes[ct.ID : ct.Last+1] {
		if k.MustInherit {
			continue
		}
		var p *sema.Proc
		if m := virtualImpl(k, slot); m != nil {
			p = l.memberProc(m, set)
		}
		if p == nil || (only != nil && p != only) {
			return nil
		}
		only = p
	}
	return only
}

// sameShape reports whether procedures a and b have the same IR results: both or neither
// a Function, and the same copy-out parameters (an override may differ in ByRef).
func sameShape(a, b *sema.Proc) bool {
	if len(a.Params) != len(b.Params) || (a.Result == nil) != (b.Result == nil) {
		return false
	}
	for i, s := range a.Params {
		if copyOut(s) != copyOut(b.Params[i]) {
			return false
		}
	}
	return true
}

// localIRName is the member's IR name inside its owner, with the overload suffix #n.
func localIRName(m *types.Member, set bool) string {
	s := m.LocalName(set)
	if m.Overload >= 2 {
		s += "#" + strconv.Itoa(m.Overload)
	}
	return s
}

// virtFunc is $virt_<C>.<member>[#n], the dispatcher of virtual calls on a receiver of
// static class ct. Its table spans ct's subtree.
func (l *lowerer) virtFunc(ct *types.ClassType, c *sema.Call, set bool) *ir.Func {
	slot := c.Member.Slot
	impl := func(k *types.ClassType) *types.Member {
		if k.MustInherit {
			return nil
		}
		return virtualImpl(k, slot)
	}
	name := "$virt_" + ct.IRName() + "." + localIRName(c.Member, set)
	return l.dispatchFunc(dispatchKey{ct, slot, set}, name, l.classHeap(ct), c.Proc, set, ct.ID, ct.Last, impl)
}

// ifaceFunc is $iface_<I>.<member>[#n], the dispatcher of calls on a receiver of interface
// type it. Its table spans the ids of the classes that implement the member.
func (l *lowerer) ifaceFunc(it *types.InterfaceType, c *sema.Call, set bool) *ir.Func {
	im := c.Member
	impl := func(k *types.ClassType) *types.Member { return ifaceImpl(k, im) }
	first, last := 0, -1
	for _, k := range l.prog.Classes {
		if impl(k) != nil {
			if last < 0 {
				first = k.ID
			}
			last = k.ID
		}
	}
	return l.dispatchFunc(dispatchKey{it, im, set}, "$iface_"+im.IRName(set), l.objectHeap(), c.Proc, set, first, last, impl)
}

// dispatchFunc builds a dispatcher once per key (Part 0 P4a §8.2). It takes Me as a
// reference to recv plus the arguments of slot, reads the class id of Me and switches on
// cid - first. Every class k in [first, last] for which impl gives a member runs it, and
// classes that run the same member share a case. Every other id is unreachable.
func (l *lowerer) dispatchFunc(key dispatchKey, name string, recv *ir.HeapType, slot *sema.Proc, set bool, first, last int, impl func(k *types.ClassType) *types.Member) *ir.Func {
	if f := l.dispatch[key]; f != nil {
		return f
	}
	if l.dispatch == nil {
		l.dispatch = map[dispatchKey]*ir.Func{}
	}
	unique := name
	for n := 2; l.gen[unique] != nil; n++ {
		unique = name + "~" + strconv.Itoa(n)
	}
	params := append([]ir.Type{ir.Ref(recv)}, l.paramTypes(slot)[1:]...)
	f := l.genFunc(unique, params, l.resultTypes(slot), func(fs *fnState) {
		entry := fs.f.Entry()
		me, args := entry.Params[0], entry.Params[1:]
		cid := fs.sget(l.objectHeap(), me, 0)
		idx := fs.v(ir.OpSub, ir.I32, cid, fs.i32(int64(first)))
		none := fs.f.NewBlock()
		cases := make([]ir.Edge, last-first+1)
		blocks := map[*types.Member]*ir.Block{}
		var order []*types.Member
		for i := range cases {
			cases[i] = ir.Edge{To: none}
			m := impl(l.prog.Classes[first+i])
			if m == nil {
				continue
			}
			if blocks[m] == nil {
				blocks[m] = fs.f.NewBlock()
				order = append(order, m)
			}
			cases[i] = ir.Edge{To: blocks[m]}
		}
		fs.cur().SetSwitch(idx, cases, ir.Edge{To: none})
		for _, m := range order {
			fs.start(blocks[m])
			fs.runImpl(slot, m, set, me, args)
		}
		fs.start(none)
		fs.cur().SetUnreachable()
	})
	l.dispatch[key] = f
	return f
}

// runImpl ends the current dispatcher case. It runs member m for the dispatched procedure
// slot and returns in slot's result layout: the result, then slot's copy-out parameters. A
// copy-out that m lacks returns the incoming argument. An auto-property implementation
// reads or writes its field.
func (fs *fnState) runImpl(slot *sema.Proc, m *types.Member, set bool, me *ir.Value, args []*ir.Value) {
	if m.Auto {
		owner, _ := m.Owner.(*types.ClassType)
		obj := fs.refTo(me, fs.l.classHeap(owner))
		if set {
			fs.fieldSet(obj, owner, m.Field, args[len(args)-1])
			fs.cur().SetReturn()
			return
		}
		fs.cur().SetReturn(fs.fieldGet(obj, owner, m.Field))
		return
	}
	p := fs.l.memberProc(m, set)
	f := fs.l.funcs[p]
	if f == nil {
		panic(internalf("member %s has no IR function", m.Name))
	}
	call := fs.callFunc(f, append([]*ir.Value{fs.refTo(me, f.Params[0].Heap)}, args...)...)
	result := func(i int) *ir.Value {
		if len(f.Results) == 1 {
			return call
		}
		e := fs.v(ir.OpExtract, f.Results[i], call)
		e.AuxInt = int64(i)
		return e
	}
	var out []*ir.Value
	k := 0
	if p.Result != nil {
		out = append(out, result(0))
		k = 1
	}
	for i, s := range p.Params {
		mine := copyOut(s)
		if copyOut(slot.Params[i]) {
			if mine {
				out = append(out, result(k))
			} else {
				out = append(out, args[i])
			}
		}
		if mine {
			k++
		}
	}
	fs.cur().SetReturn(out...)
}
```

- [ ] **Step 6: Create `casts.go`**

File: `internal/wasbas/lower/casts.go`
```go
package lower

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/types"
)

// isObject reports a class or interface type.
func isObject(t types.Type) bool {
	switch t.(type) {
	case *types.ClassType, *types.InterfaceType:
		return true
	}
	return false
}

// castExpr lowers DirectCast, TryCast and CType (Part 0 P4a §4.7). A class or interface
// cast that is not a widening is checked at run time: Nothing stays Nothing, and a wrong
// class raises 13 (DirectCast, CType) or gives Nothing (TryCast). Every other cast
// (identity, widening, Nothing, numbers, enums) is the operand with the conversion that
// sema recorded.
func (fs *fnState) castExpr(e *ast.CastExpr) (*ir.Value, types.Type) {
	to := fs.l.info.TypeRefs[e.Type]
	v, t := fs.exprT(e.X)
	if !isObject(to) || !isObject(t) || types.Widens(t, to) {
		return fs.convert(v, t, to), to
	}
	h := fs.l.irType(to).Heap
	if e.Kind == ast.CastTry {
		return fs.tryCast(v, to, h), to
	}
	ok, bad := fs.f.NewBlock(), fs.f.NewBlock()
	fs.testCast(v, to, ok, bad)
	fs.start(bad)
	fs.raise(fs.i32(13))
	fs.start(ok)
	return fs.refTo(v, h), to
}

// testCast ends the current block with the run-time test of a cast: Nothing and instances
// of to go to pass, everything else to fail.
func (fs *fnState) testCast(v *ir.Value, to types.Type, pass, fail *ir.Block) {
	test := fs.f.NewBlock()
	fs.cur().SetIf(fs.v(ir.OpTestNull, ir.I32, v), ir.Edge{To: pass}, ir.Edge{To: test})
	fs.start(test)
	fs.cur().SetIf(fs.instanceOf(v, to), ir.Edge{To: pass}, ir.Edge{To: fail})
	fs.b = nil
}

// tryCast is TryCast(v, to): v as a reference to h when it is Nothing or an instance of to
// (ref.cast passes Nothing through), else Nothing.
func (fs *fnState) tryCast(v *ir.Value, to types.Type, h *ir.HeapType) *ir.Value {
	tmp := &tempVar{t: to}
	fs.writeVar(tmp, fs.null(to))
	hit, miss, done := fs.f.NewBlock(), fs.f.NewBlock(), fs.f.NewBlock()
	fs.testCast(v, to, hit, miss)
	fs.start(hit)
	fs.writeVar(tmp, fs.refTo(v, h))
	fs.jump(done)
	fs.start(miss)
	fs.jump(done)
	fs.start(done)
	return fs.readVar(tmp)
}

// typeOfExpr lowers "TypeOf x Is T" to a Boolean: False for Nothing, else the instance
// test. "IsNot" is its negation, so it is True for Nothing.
func (fs *fnState) typeOfExpr(e *ast.TypeOfExpr) *ir.Value {
	to := fs.l.info.TypeRefs[e.Type]
	v, _ := fs.exprT(e.X)
	tmp := &tempVar{t: types.TBoolean}
	fs.writeVar(tmp, fs.i32(0))
	test, done := fs.f.NewBlock(), fs.f.NewBlock()
	fs.cur().SetIf(fs.v(ir.OpTestNull, ir.I32, v), ir.Edge{To: done}, ir.Edge{To: test})
	fs.start(test)
	fs.writeVar(tmp, fs.v(ir.OpNeg, ir.I32, fs.instanceOf(v, to)))
	fs.jump(done)
	fs.start(done)
	r := fs.readVar(tmp)
	if e.Not {
		r = fs.v(ir.OpNot, ir.I32, r)
	}
	return r
}

// instanceOf is the i32 test "the object v (not Nothing) is an instance of to": the class
// id range check T.ID <= cid <= T.Last for a class, $isa_<I> for an interface.
func (fs *fnState) instanceOf(v *ir.Value, to types.Type) *ir.Value {
	cid := fs.sget(fs.l.objectHeap(), v, 0)
	switch to := to.(type) {
	case *types.ClassType:
		if to.ID == to.Last {
			return fs.v(ir.OpEq, ir.I32, cid, fs.i32(int64(to.ID)))
		}
		d := fs.v(ir.OpSub, ir.I32, cid, fs.i32(int64(to.ID)))
		return fs.v(ir.OpLeU, ir.I32, d, fs.i32(int64(to.Last-to.ID)))
	case *types.InterfaceType:
		return fs.callFunc(fs.l.isaFunc(to), cid)
	}
	panic(internalf("type test against %s", to))
}

// isaFunc is $isa_<I>(cid): 1 when the class with that id implements the interface it,
// else 0. Its Switch lists every class id; ids outside the table give 0.
func (l *lowerer) isaFunc(it *types.InterfaceType) *ir.Func {
	return l.genFunc("$isa_"+it.IRName(), []ir.Type{ir.I32}, []ir.Type{ir.I32}, func(fs *fnState) {
		yes, no := fs.f.NewBlock(), fs.f.NewBlock()
		cases := make([]ir.Edge, len(l.prog.Classes))
		for i, k := range l.prog.Classes {
			cases[i] = ir.Edge{To: no}
			if k.Implements(it) {
				cases[i] = ir.Edge{To: yes}
			}
		}
		fs.cur().SetSwitch(fs.f.Entry().Params[0], cases, ir.Edge{To: no})
		fs.start(yes)
		fs.cur().SetReturn(fs.i32(1))
		fs.start(no)
		fs.cur().SetReturn(fs.i32(0))
	})
}
```

- [ ] **Step 7: `members.go`: receiver, callee and the property accessors**

Edit: `internal/wasbas/lower/members.go`
Old:
```go
// receiver evaluates the Me argument of a member call, converted to the callee's Me type (an
// upcast when the receiver's class derives from the callee's owner). A Shared call has no Me;
// its receiver, if written, is evaluated and dropped.
func (fs *fnState) receiver(c *sema.Call) *ir.Value {
	p := c.Proc
	if c.Static || p.Me == nil {
		if c.Recv != nil {
			fs.exprT(c.Recv)
		}
		return nil
	}
	var v *ir.Value
	var t types.Type
	if c.Recv != nil {
		v, t = fs.object(c.Recv)
	} else {
		v, t = fs.me()
	}
	return fs.convert(v, t, p.Me.Type)
}

// target is the function a call runs. D3 sends virtual calls through CHA or a dispatcher.
func (fs *fnState) target(c *sema.Call) *ir.Func {
	f := fs.l.funcs[c.Proc]
	if f == nil {
		panic(internalf("procedure %s has no IR function", c.Proc.IRName()))
	}
	return f
}

// methodCall lowers a method, accessor or user operator call, and the base constructor call
// of ctorPrologue: the receiver first, then the arguments in parameter order.
func (fs *fnState) methodCall(c *sema.Call) (*ir.Value, types.Type) {
	me := fs.receiver(c)
	args, outs := fs.callArgs(c, len(c.Proc.Params))
	return fs.finishCall(c, fs.target(c), me, args, outs)
}
```
New:
```go
// receiver evaluates the receiver of a member call and returns it with its static type: the
// receiver expression, checked for Nothing, or the current Me. A Shared call has no Me (nil,
// nil); its receiver, if written, is evaluated and dropped. callee converts the value to the
// Me parameter of the function that runs.
func (fs *fnState) receiver(c *sema.Call) (*ir.Value, types.Type) {
	if c.Static || c.Proc.Me == nil {
		if c.Recv != nil {
			fs.exprT(c.Recv)
		}
		return nil, nil
	}
	if c.Recv != nil {
		return fs.object(c.Recv)
	}
	return fs.me()
}

// target is the IR function of c.Proc, the callee of a direct call. callee (dispatch.go)
// decides whether a member call is direct.
func (fs *fnState) target(c *sema.Call) *ir.Func {
	f := fs.l.funcs[c.Proc]
	if f == nil {
		panic(internalf("procedure %s has no IR function", c.Proc.IRName()))
	}
	return f
}

// methodCall lowers a method, accessor or user operator call, and the base constructor call
// of ctorPrologue: the receiver first, then the arguments in parameter order.
func (fs *fnState) methodCall(c *sema.Call) (*ir.Value, types.Type) {
	v, t := fs.receiver(c)
	me, f := fs.callee(c, v, t)
	args, outs := fs.callArgs(c, len(c.Proc.Params))
	return fs.finishCall(c, f, me, args, outs)
}
```

Edit: `internal/wasbas/lower/members.go`
Old:
```go
	me := fs.receiver(c)
	args, _ := fs.callArgs(c, n)
	load := func() *ir.Value {
		v, _ := fs.finishCall(pr.Get, fs.target(pr.Get), me, args, nil)
		return v
	}
	store := func(v *ir.Value) {
		fs.finishCall(pr.Set, fs.target(pr.Set), me, append(append([]*ir.Value(nil), args...), v), nil)
	}
	return lval{t: pr.Member.Type, load: load, store: store}
}
```
New:
```go
	v, t := fs.receiver(c)
	args, _ := fs.callArgs(c, n)
	load := func() *ir.Value {
		me, f := fs.callee(pr.Get, v, t)
		r, _ := fs.finishCall(pr.Get, f, me, args, nil)
		return r
	}
	store := func(x *ir.Value) {
		me, f := fs.callee(pr.Set, v, t)
		fs.finishCall(pr.Set, f, me, append(append([]*ir.Value(nil), args...), x), nil)
	}
	return lval{t: pr.Member.Type, load: load, store: store}
}
```

- [ ] **Step 8: `refs.go`: casts and TypeOf in `objectExpr`**

Edit: `internal/wasbas/lower/refs.go`
Old:
```go
	case *ast.IsExpr:
		return fs.isExpr(e), types.TBoolean, true
```
New:
```go
	case *ast.IsExpr:
		return fs.isExpr(e), types.TBoolean, true
	case *ast.CastExpr:
		v, t := fs.castExpr(e)
		return v, t, true
	case *ast.TypeOfExpr:
		return fs.typeOfExpr(e), types.TBoolean, true
```

A constant `CType` (for example `CType(3.75, Integer)`) never gets here, because `natural` returns `Info.Consts` first.

- [ ] **Step 9: `lower.go`: the dispatcher map**

Edit: `internal/wasbas/lower/lower.go`
Old:
```go
	classes  map[*types.ClassType]*ir.HeapType
	initIDs  map[ast.Expr]int
	gen      map[string]*ir.Func
```
New:
```go
	classes  map[*types.ClassType]*ir.HeapType
	initIDs  map[ast.Expr]int
	gen      map[string]*ir.Func
	dispatch map[dispatchKey]*ir.Func
```

`dispatchFunc` creates the map on first use, so `newLowerer` stays as D2 left it. `dispatch` is eight characters long, like `usesData`, so gofmt keeps the column.

- [ ] **Step 10: `resume/callgraph.go`: the header comment**

Edit: `internal/wasbas/resume/callgraph.go`
Old:
```go
// callGraph is the direct call graph of a module (P1 has no indirect calls).
```
New:
```go
// callGraph is the direct call graph of a module. WasBas emits no indirect calls: virtual
// and interface calls (P4a) go through the generated $virt_/$iface_ dispatchers, and
// closure calls through $call_<k>; their switch cases make direct calls, so this graph is
// complete and may-suspend flows through the dispatchers.
```

- [ ] **Step 11: Build and run the class programs**

```bash
go build ./internal/wasbas/...
go test ./internal/wasbas/conformance -run 'TestConformance/cases/cls_' -count=1
```
Expected: build OK, then `ok`. This runs all 23 `cls_` cases, D2's twelve and these eleven, at L0, L1, L2-IDE chaos 1–3 and L2-Release, and builds each one for the three profiles.
- If `cls_virtual_byref` or `cls_iface_basic` fails only at L2, a resumable dispatcher is the cause. Check the dispatcher with `ir.Print` at L2 before you change `resume`.
- If a D2 case now fails, the `receiver`/`callee` split changed a non-virtual path. That is a D3 bug.

- [ ] **Step 12: Generate and review the IR golden `classes`**

```bash
go test ./internal/wasbas/lower/ -run 'TestIRGoldens/classes' -update -count=1
go test ./internal/wasbas/lower/ -run 'TestIRGoldens' -count=1 -v
```
Expected: the first run writes `internal/wasbas/testdata/ir/classes.l0.ir` and `classes.l1.ir`. The second prints `--- PASS` for `byref`, `classes`, `fold`, `hello` and `loop`.

Review `classes.l0.ir` before you go on. Every item must hold; if one fails, fix the lowering, not the golden:
1. **Types.** The type list has `$Object` as a class with the single field `cid: i32`. `$C_Animal` extends `$Object` with fields `cid` and `Legs`. `$C_Dog` and `$C_Cat` extend `$C_Animal` with the same two fields. Program order is Animal 0, Dog 1, Cat 2.
2. **Allocation.** `@$new_C_Dog` exists and stores `const.i32 1` as the class id. Neither `@$new_C_Animal` nor `@$new_C_Cat` exists, because nothing allocates them.
3. **Virtual call.** In `@$main`, `a.Noise()` is a `check.null` followed by a call of `@$virt_Animal.Noise`.
4. **`@$virt_Animal.Noise`.** It takes `ref $C_Animal` and returns `ref $str`. It reads field 0 through `$Object` and ends in a `switch` with three cases and a default:
   - the case of id 0 calls `@Animal.Noise` without a `ref.cast`;
   - the cases of ids 1 and 2 `ref.cast` to `$C_Dog` and `$C_Cat` and call `@Dog.Noise` and `@Cat.Noise`;
   - the default block is `unreachable`.
5. **Interface call.** `n.Name()` calls `@$iface_INamed.Name`. All three ids in its switch go to one block that calls `@Animal.Name`.
6. **Class test.** `TypeOf a Is Dog` is a `test.null`, a field-0 read and an `eq` against `const.i32 1` (Dog has no subclass).
7. **Interface test.** `TypeOf a Is INamed` calls `@$isa_INamed`. Its switch sends ids 0, 1 and 2 to a block that returns 1, and the default to a block that returns 0.
8. **TryCast.** `TryCast(a, Cat)` has a `test.null`, an `eq` against `const.i32 2`, a `ref.cast $C_Cat` in its hit block, and a join block with a `ref $C_Cat` parameter.
9. **DirectCast.** `DirectCast(a, Dog)` has a block with `raise` of `const.i32 13`, reached only when the id test fails, and a `ref.cast $C_Dog` after it.
10. **CHA.** `d.Noise()` calls `@Dog.Noise` directly; there is no `$virt_Dog…` function.
11. **Widening.** `Dim n As INamed = a` is a single `ref.cast $Object` with no test.

Then review `classes.l1.ir`:
- the same dispatchers, `$isa_INamed` and direct calls are still there (opt does not inline);
- the cast and `TypeOf` checks are still there (the receivers are globals, so the tests cannot fold);
- `sub` against 0 in the dispatchers may be folded away.

- [ ] **Step 13: Prove that nothing else changed**

```bash
go test ./internal/wasbas/lower/ ./internal/wasbas/resume/ ./internal/wasbas/codegen/ ./internal/wasbas/opt/ ./internal/wasbas/interp/ ./internal/wasbas/compiler/ -count=1
go test ./internal/wasbas/conformance ./internal/wasbas/format/ -count=1
git status --short -- internal/wasbas/testdata/ir internal/wasbas/testdata/l2
```
Expected:
- **First two commands:** `ok` for every package. The existing IR goldens (`byref`, `fold`, `hello`, `loop`), the L2 resume and chaos goldens and the debug-map goldens are unchanged. The codegen debug-map check and `TestFormatCorpus` now also cover the eleven new programs, and `TestCorpusLint` accepts them.
- **`git status`:** only the three new untracked files `internal/wasbas/testdata/ir/classes.bas`, `classes.l0.ir` and `classes.l1.ir`. A modified tracked golden means a P3 or D2 path changed: stop and find the cause.

- [ ] **Step 14: Vet and format**

```bash
go vet ./internal/wasbas/lower/ ./internal/wasbas/resume/
gofmt -l internal/wasbas/lower internal/wasbas/resume
wc -l internal/wasbas/lower/dispatch.go internal/wasbas/lower/casts.go internal/wasbas/lower/members.go internal/wasbas/lower/refs.go internal/wasbas/lower/lower.go
```
Expected:
- `go vet` prints nothing;
- `gofmt -l` prints nothing;
- every file has at most 800 lines (dispatch.go about 250, casts.go about 140).

- [ ] **Step 15: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): CHA, virtual and interface dispatch, casts and TypeOf (P4a D3)" -- internal/wasbas/lower/dispatch.go internal/wasbas/lower/casts.go internal/wasbas/lower/members.go internal/wasbas/lower/refs.go internal/wasbas/lower/lower.go internal/wasbas/resume/callgraph.go internal/wasbas/testdata/ir/classes.bas internal/wasbas/testdata/ir/classes.l0.ir internal/wasbas/testdata/ir/classes.l1.ir internal/wasbas/testdata/conformance/cls_virtual_dispatch.bas internal/wasbas/testdata/conformance/cls_virtual_dispatch.out internal/wasbas/testdata/conformance/cls_mustinherit.bas internal/wasbas/testdata/conformance/cls_mustinherit.out internal/wasbas/testdata/conformance/cls_virtual_props.bas internal/wasbas/testdata/conformance/cls_virtual_props.out internal/wasbas/testdata/conformance/cls_virtual_byref.bas internal/wasbas/testdata/conformance/cls_virtual_byref.out internal/wasbas/testdata/conformance/cls_virtual_overloads.bas internal/wasbas/testdata/conformance/cls_virtual_overloads.out internal/wasbas/testdata/conformance/cls_iface_basic.bas internal/wasbas/testdata/conformance/cls_iface_basic.out internal/wasbas/testdata/conformance/cls_iface_props.bas internal/wasbas/testdata/conformance/cls_iface_props.out internal/wasbas/testdata/conformance/cls_iface_inherit.bas internal/wasbas/testdata/conformance/cls_iface_inherit.out internal/wasbas/testdata/conformance/cls_casts.bas internal/wasbas/testdata/conformance/cls_casts.out internal/wasbas/testdata/conformance/cls_cast_error.bas internal/wasbas/testdata/conformance/cls_cast_error.out internal/wasbas/testdata/conformance/cls_typeof.bas internal/wasbas/testdata/conformance/cls_typeof.out
```
Expected:
- **`detect-changes`:** lists only the lowering symbols, `callGraph` and the new test files. If the result is `partial: true` or `truncated: true`, run it again.
- **Commit:** one commit containing the 31 paths above.

**For later tasks:**
- `receiver(c)` returns `(value, static type)`, and `callee(c, v, t)` picks the function and converts the receiver. D4's named-argument and overload paths and D5's lambda `Me` reuse both unchanged.
- `refTo`, `instanceOf` and `isObject` are available to D4 (`For Each` over objects) and D6 (`$eq_<T>` on class values).

### Task D4: Enums, For Each, array literals and results, ParamArray, named arguments and overloads

**What this task does.** It lowers the remaining P4a call and array features that Part B records (B4, B5), with no lambdas and no generics (change request 2):
- enums as I32 (Part 0 §4.6, §8.2);
- array literals `{a, b}` and ParamArray packing (P4a-19, P4a-20);
- `Dim` initializers that bind a whole array, so array results and whole-array assignment work end to end (P4a-20);
- `ReDim` and `Erase` on array fields (B5 `arrayVar`);
- `For Each` over arrays of any rank and over collections with `Count` and a Default `Item` (P4a-21).

Named arguments (P4a-18) and module overloads (P4a-17) need no new lowering. The corpus pins them anyway.

**Records used:**
- `Info.ForEach[stmt]` = `ForEachInfo{Var, Elem, Conv, Array, Count, CountField, Item}`. `Item.Args[0]` and `Item.Defaults[0]` are nil, and lowering passes the loop index there (B5 hand-off).
- `Info.Types[lit]` of an `ast.ArrayLit` (a 0-based 1-D `ArrayType`), plus the `Info.Convert` of each element.
- `Call.Pack` and `Call.Packed`. With `Pack`, `Args[last]` and `Defaults[last]` are nil. A passed-through array sits in `Args[last]` with `Pack` false.
- `Call.Args` in parameter order after named-argument mapping, and `Call.Proc` of the chosen overload, whose IR function is `Proc.IRName()` with `#n` (D2).
- `Info.Members[id]` of a `ReDim`/`Erase` item that names a field, together with `Member.Field.Dims`.
- Enum values: `types.Enum` kind in `Info.Consts` (member access and folded casts), in `Info.Convert` (enum→number from `CInt`/`CLng`/`CSng`/`CDbl`/`CType`; Integer→enum from `CType`/`DirectCast`), and as the operand type of comparisons and `Select Case`.
- `Symbol.Dynamic`.

**Design:**
- **Enums are I32.**
  - `irType` and `constVal` treat `types.Enum` like Integer.
  - `convert` reads an enum as its Integer value, so enum→Integer costs nothing and enum→Long/Single/Double widens like Integer. Integer→enum is unchecked (§4.6).
  - `intOf` maps enums to Integer, so `compare`, and through it `Select Case`, works unchanged.
  - `toStr` and `printValue` format an enum as a number. `Print` adds the sign space like any number.
- **Array literals and ParamArray** share `packArray(t, elems)`:
  - the elements are evaluated left to right and converted as sema recorded;
  - a TYPE element is copied (P0-9);
  - then come one `data.new` with the zero fill, one `data.set` per element, and the array object with lower bound 0 and length n;
  - `{}` gives a length-0 array, the same as an unallocated one.
- **ParamArray in calls.** `callArgs` packs `Call.Packed` for the last parameter when `Pack` is set. Every call kind goes through `callArgs`: user procedures, methods, constructors, base calls and property accessors.
- **Named arguments and overloads.** Sema already maps named arguments into `Args` in parameter order, so they are evaluated in parameter order (Part 0 §6: "the arguments in parameter order after named-argument mapping"). An overload is an ordinary `Proc` with its own IR function. `fn_overloads` and `fn_named_args` therefore pass before this task; they pin the behaviour.
- **Whole arrays.**
  - Assignment, `Return`, function results and argument passing already store the array reference (D2's `assign`, `returnStmt`, `results`).
  - D4 adds the missing piece: `Dim a() As T = x` and `Dim b = x` store the array that `x` gives. Before this task, `dimArray` ignored the initializer.
  - `Nothing` assigned to an array is an empty array, through D2's `convertRef` → `zero` (change request 3).
- **Arrays are references.** P1's rule for `ReDim` and `Erase` stays: they change the array object in place. So every variable, parameter and field that holds the same object sees the new bounds, just as an array parameter always has. The corpus pins sharing only through element writes.
- **ReDim and Erase on fields.** `arrayRef(id)` loads the array through D2's `memberRefLval` when `Info.Members[id]` exists. That covers an instance field of `Me` and a Shared field's global. A field is dynamic unless it was declared with bounds. Variables and parameters emit the same sequence as before.
- **For Each** is a counted loop over a temporary index k:
  - **Array:** the `In` value and its data are read once; n is the data length and element k is `data[k]`. That walks every rank in row-major order, because `elemLval` stores the last subscript fastest.
  - **Collection:** the `In` expression is evaluated once, as the receiver that sema gave both `Count` and `Item` (`receiver(fi.Item)`). Then `Count` is read once: a field or auto-property directly, a getter through `callee`/`finishCall`. Element k is the Item getter called with k, and it dispatches like any member call.
  - **Loop variable:** it gets each element like an assignment (`Conv`). A TYPE element is copied into the variable's own value.
  - **Exit and Continue:** the loop pushes `ast.BlockFor` (A4: For Each is a `BlockFor`), so `Exit For` leaves it and `Continue For` goes to the increment.
  - **Dominance:** like `forStmt`'s end and step, the values computed before the loop are used inside it.
- **Unchanged for old programs.** P3, D2 and D3 programs produce the same IR:
  - the new branches fire only on enum types, `ArrayLit`, `ForEachStmt`, `Pack`, array `Dim` initializers (WB4001 before P4a) and field `MemberRef`s;
  - `ReDim`/`Erase` on variables emit the same values in the same order.

**Files:**
- Create: `internal/wasbas/lower/literals.go` (`arrayLit`, `packArray`) and `internal/wasbas/lower/foreach.go` (`forEach`, `arrayItems`, `collectionItems`, `countField`, `setLoopVar`).
- Modify `internal/wasbas/lower/lower.go`: `irType`.
- Modify `internal/wasbas/lower/ssa.go`: `constVal`.
- Modify `internal/wasbas/lower/expr.go`: `natural`, `intOf`, `convert`, `toStr`.
- Modify `internal/wasbas/lower/stmt.go`: `statement`, `dim`, `printValue`.
- Modify `internal/wasbas/lower/calls.go`: `callArgs`.
- Modify `internal/wasbas/lower/arrays.go`: new `arrayRef`; `redim`, `erase`.
- Test: create these programs under `internal/wasbas/testdata/conformance/`, each a `.bas` plus a `.out`:
  - `cls_enum_basic`, `cls_enum_convert`, `cls_array_fields`, `cls_foreach_items`, `cls_foreach_fields`;
  - `fn_overloads`, `fn_named_args`, `fn_paramarray`, `fn_array_results`, `fn_array_assign`, `fn_call_mix`;
  - `gen_array_literals`, `gen_foreach_arrays`, `gen_foreach_types`, `gen_literal_types`.

`control.go`, `members.go`, `refs.go`, `classes.go`, `dispatch.go` and `casts.go` are not edited.

- [ ] **Step 1: Write the conformance programs**

Every `.out` file ends with a newline. Names avoid three groups:
- builtins (`Line`, `Color`, `Mid`, `Log`, `Width`, …);
- keywords;
- the prelude class names `List`, `Map`, `Set`, `Queue`, `Stack` and `Exception`.

No module variable shares a name, compared case-insensitively, with a class or with a field that a method reads.

File: `internal/wasbas/testdata/conformance/cls_enum_basic.bas`
```basic
' cls_enum_basic: enum members count up from 0 or a given value, print as numbers and compare within the enum
Enum Level
    Low
    Medium = 5
    High
    Top = 20
End Enum
Class Gauge
    Public Title As String
    Public Lvl As Level
    Function Describe() As String
        If Lvl = Level.Low Then Return Title & " is low"
        If Lvl < Level.High Then Return Title & " is below high"
        Return Title & " is " & Lvl
    End Function
End Class
Print Level.Low; Level.Medium; Level.High; Level.Top
Print "high=" & Level.High
Dim lv As Level = Level.Medium
Print "lv=" & lv & " eq " & (lv = Level.Medium) & " ne " & (lv <> Level.High) & " lt " & (lv < Level.High) & " ge " & (lv >= Level.Top)
Dim g As New Gauge
g.Title = "g"
Print g.Describe() & " / default " & g.Lvl
g.Lvl = Level.Medium
Print g.Describe()
g.Lvl = Level.Top
Print g.Describe()
Dim ls(2) As Level
ls(1) = Level.High
Print "array " & ls(0) & " " & ls(1) & " " & ls(2)
lv = ls(1)
Print "copied " & lv & " " & (lv = Level.High)
```

File: `internal/wasbas/testdata/conformance/cls_enum_basic.out`
```text
 0 5 6 20
high=6
lv=5 eq True ne True lt True ge False
g is low / default 0
g is below high
g is 20
array 0 6 0
copied 6 True
```

File: `internal/wasbas/testdata/conformance/cls_enum_convert.bas`
```basic
' cls_enum_convert: enums convert explicitly with CInt, CLng, CDbl, CType and DirectCast and drive Select Case
Enum Heading
    North
    East
    South
    West
End Enum
Function Turn(h As Heading) As Heading
    Return CType((CInt(h) + 1) Mod 4, Heading)
End Function
Function Letter(h As Heading) As String
    Select Case h
        Case Heading.North
            Return "N"
        Case Heading.East, Heading.West
            Return "EW"
        Case Else
            Return "S"
    End Select
End Function
Sub Advance(ByRef h As Heading, steps As Integer)
    Dim i As Integer
    For i = 1 To steps
        h = Turn(h)
    Next
End Sub
Dim d As Heading = Heading.West
Print "turn " & Turn(d) & " " & Letter(Turn(d))
Print "cint " & CInt(Heading.South) & " clng " & CLng(d) & " cdbl " & (CDbl(d) / 2)
Print "ctype " & (CType(d, Integer) + 1) & " " & CType(Heading.East, Double)
Dim n As Integer = 2
Dim hd As Heading = DirectCast(n, Heading)
Print "direct " & Letter(hd) & " " & hd & " " & CType(9, Heading)
Advance d, 2
Print "advanced " & d & " " & Letter(d)
Dim i As Integer
Dim s As String
For i = 0 To 3
    s = s & Letter(CType(i, Heading))
Next
Print s
```

File: `internal/wasbas/testdata/conformance/cls_enum_convert.out`
```text
turn 0 N
cint 2 clng 3 cdbl 1.5
ctype 4 1
direct S 2 9
advanced 1 EW
NEWSEW
```

File: `internal/wasbas/testdata/conformance/cls_array_fields.bas`
```basic
' cls_array_fields: ReDim, ReDim Preserve, Erase and whole-array assignment on dynamic array fields
Class Pile
    Private items() As Integer
    Private top As Integer
    Public Shared History() As String
    Sub Push(v As Integer)
        ReDim Preserve items(top)
        items(top) = v
        top += 1
        Remember "push " & v
    End Sub
    Function Pop() As Integer
        top -= 1
        Dim v As Integer = items(top)
        If top > 0 Then
            ReDim Preserve items(top - 1)
        Else
            Erase items
        End If
        Remember "pop " & v
        Return v
    End Function
    Function Size() As Integer
        Return UBound(items) + 1
    End Function
    Sub Adopt(vs() As Integer)
        items = vs
        top = UBound(vs) + 1
    End Sub
    Public Shared Sub Remember(s As String)
        Dim n As Integer = UBound(History) + 1
        ReDim Preserve History(n)
        History(n) = s
    End Sub
End Class
Dim st As New Pile
st.Push(4)
st.Push(7)
st.Push(9)
Print "size " & st.Size()
Print "pop " & st.Pop() & " " & st.Pop() & " size " & st.Size()
Print "pop " & st.Pop() & " size " & st.Size()
st.Adopt({5, 6})
Print "adopted " & st.Size() & " pop " & st.Pop()
Dim i As Integer
For i = 0 To UBound(Pile.History)
    Print i & " " & Pile.History(i)
Next
```

File: `internal/wasbas/testdata/conformance/cls_array_fields.out`
```text
size 3
pop 9 7 size 1
pop 4 size 0
adopted 2 pop 6
0 push 4
1 push 7
2 push 9
3 pop 9
4 pop 7
5 pop 4
6 pop 6
```

File: `internal/wasbas/testdata/conformance/cls_foreach_items.bas`
```basic
' cls_foreach_items: For Each walks a class through its Count property and Default Item, reading Count once
Class Shelf
    Private names() As String
    Private used As Integer
    Sub Put(s As String)
        ReDim Preserve names(used)
        names(used) = s
        used += 1
    End Sub
    Public ReadOnly Property Count As Integer
        Get
            Print "(count " & used & ")"
            Return used
        End Get
    End Property
    Public Default Property Item(i As Integer) As String
        Get
            Return "<" & names(i) & ">"
        End Get
    End Property
End Class
Function MakeShelf() As Shelf
    Print "make"
    Dim sh As New Shelf
    sh.Put("pen")
    sh.Put("ink")
    Return sh
End Function
Dim shelf1 As Shelf = MakeShelf()
shelf1.Put("cap")
For Each entry In shelf1
    Print entry
    If entry = "<ink>" Then shelf1.Put("late")
Next
Dim n As Integer
For Each entry As String In MakeShelf()
    n += 1
Next
Print "walked " & n
Print shelf1(3) & " " & shelf1.Count
Dim bare As New Shelf
For Each entry In bare
    Print "never"
Next
Print "done"
```

File: `internal/wasbas/testdata/conformance/cls_foreach_items.out`
```text
make
(count 3)
<pen>
<ink>
<cap>
make
(count 2)
walked 2
(count 4)
<late> 4
(count 0)
done
```

File: `internal/wasbas/testdata/conformance/cls_foreach_fields.bas`
```basic
' cls_foreach_fields: For Each over a class with a Count field evaluates In once and reads Count once
Class Steps
    Public Count As Integer
    Public First As Integer
    Public Stride As Integer
    Sub New(n As Integer, f As Integer, s As Integer)
        Print "steps " & n
        Count = n
        First = f
        Stride = s
    End Sub
    Public Default Property Item(i As Integer) As Integer
        Get
            Return First + i * Stride
        End Get
    End Property
End Class
Dim walk As New Steps(4, 10, 5)
Dim txt As String
For Each v In walk
    txt = txt & " " & v
    walk.Count = 0
Next
Print "walk:" & txt & " count now " & walk.Count
txt = ""
For Each v In New Steps(6, 1, 1)
    If v = 2 Then Continue For
    If v = 5 Then Exit For
    txt = txt & " " & v
Next
Print "skip:" & txt
Dim total As Double
For Each v As Double In New Steps(3, 1, 2)
    total = total + v / 2
Next
Print "total " & total
Dim outer As New Steps(2, 1, 1)
txt = ""
For Each a In outer
    For Each b In outer
        txt = txt & " " & a & b
    Next
Next
Print "pairs:" & txt
```

File: `internal/wasbas/testdata/conformance/cls_foreach_fields.out`
```text
steps 4
walk: 10 15 20 25 count now 0
steps 6
skip: 1 3 4
steps 3
total 4.5
steps 2
pairs: 11 12 21 22
```

File: `internal/wasbas/testdata/conformance/fn_overloads.bas`
```basic
' fn_overloads: module overloads pick the exact match, else the most specific widening; Subs and ByRef too
Function Describe(n As Integer) As String
    Return "Integer " & n
End Function
Function Describe(x As Double) As String
    Return "Double " & x
End Function
Function Describe(s As String) As String
    Return "String " & s
End Function
Function Describe(a As Integer, b As Integer) As String
    Return "pair -> " & Describe(a + b)
End Function
Sub Widen(v As Long)
    Print "Long " & v
End Sub
Sub Widen(v As Double)
    Print "Double " & v
End Sub
Sub Grow(ByRef n As Integer)
    n = n * 2
End Sub
Sub Grow(ByRef s As String)
    s = s & s
End Sub
Print Describe(3)
Print Describe(2.5)
Print Describe("hi")
Print Describe(1, 2)
Dim big As Long = 7
Print Describe(big)
Dim f As Single = 1.5
Print Describe(f)
Widen 4
Widen big
Widen 0.25
Dim k As Integer = 21
Dim t As String = "ab"
Grow k
Grow t
Print k & " " & t
```

File: `internal/wasbas/testdata/conformance/fn_overloads.out`
```text
Integer 3
Double 2.5
String hi
pair -> Integer 3
Double 7
Double 1.5
Long 4
Long 7
Double 0.25
42 abab
```

File: `internal/wasbas/testdata/conformance/fn_named_args.bas`
```basic
' fn_named_args: name:=value arguments bind by name after positional ones; omitted Optional ones take defaults
Function Tiles(w As Integer, Optional h As Integer = 1, Optional pad As String = ".") As String
    Dim s As String
    Dim i As Integer
    For i = 1 To w * h
        s = s & pad
    Next
    Return w & "x" & h & " " & s
End Function
Sub Exchange(ByRef a As Integer, ByRef b As Integer)
    Dim t As Integer = a
    a = b
    b = t
End Sub
Sub Greet(who As String, Optional greeting As String = "Hello", Optional mark As String = "!")
    Print greeting & ", " & who & mark
End Sub
Print Tiles(3)
Print Tiles(2, pad:="#")
Print Tiles(pad:="*", h:=2, w:=2)
Print Tiles(1, h:=3)
Dim x As Integer = 1
Dim y As Integer = 5
Exchange b:=x, a:=y
Print "x=" & x & " y=" & y
Greet "Ada"
Greet "Bob", mark:="?"
Greet greeting:="Hi", who:="Cy"
```

File: `internal/wasbas/testdata/conformance/fn_named_args.out`
```text
3x1 ...
2x1 ##
2x2 ****
1x3 ...
x=5 y=1
Hello, Ada!
Hello, Bob?
Hi, Cy!
```

File: `internal/wasbas/testdata/conformance/fn_paramarray.bas`
```basic
' fn_paramarray: extra arguments are packed into a new 0-based array; one array of that type passes through
Function Total(ParamArray xs() As Integer) As Integer
    Dim s As Integer
    Dim i As Integer
    For i = 0 To UBound(xs)
        s = s + xs(i)
    Next
    Return s
End Function
Function Glue(sep As String, ParamArray parts() As String) As String
    Dim s As String
    Dim i As Integer
    For i = 0 To UBound(parts)
        If i > 0 Then s = s & sep
        s = s & parts(i)
    Next
    Return s & " [" & LBound(parts) & ".." & UBound(parts) & "]"
End Function
Function Mean(ParamArray xs() As Double) As Double
    Dim s As Double
    Dim i As Integer
    For i = 0 To UBound(xs)
        s = s + xs(i)
    Next
    Return s / (UBound(xs) + 1)
End Function
Sub Bump(ParamArray xs() As Integer)
    Dim i As Integer
    For i = 0 To UBound(xs)
        xs(i) = xs(i) + 1
    Next
End Sub
Print "total " & Total(1, 2, 3) & " " & Total() & " " & Total(5)
Dim nums() As Integer = {10, 20, 30}
Print "pass " & Total(nums)
Print Glue("-", "a", "b", "c")
Print Glue("+")
Print "mean " & Mean(1, 2) & " " & Mean(2, 3.5, 6.5)
Bump nums
Print "bumped " & nums(0) & " " & nums(2)
Dim n As Integer = 7
Bump n
Print "n " & n
```

File: `internal/wasbas/testdata/conformance/fn_paramarray.out`
```text
total 6 0 5
pass 60
a-b-c [0..2]
 [0..-1]
mean 1.5 4
bumped 11 31
n 7
```

File: `internal/wasbas/testdata/conformance/fn_array_results.bas`
```basic
' fn_array_results: functions return arrays through Return or their name; a result never set is empty
Function Evens(n As Integer) As Integer()
    Dim r(n - 1) As Integer
    Dim i As Integer
    For i = 0 To n - 1
        r(i) = i * 2
    Next
    Return r
End Function
Function Hues() As String()
    Hues = {"red", "green", "blue"}
End Function
Function NoneYet() As Double()
    Print "none yet"
End Function
Function Scaled(xs() As Integer, k As Integer) As Integer()
    Dim res() As Integer
    ReDim res(UBound(xs))
    Dim i As Integer
    For i = 0 To UBound(xs)
        res(i) = xs(i) * k
    Next
    Return res
End Function
Function Listing(xs() As Integer) As String
    Dim s As String
    Dim i As Integer
    For i = 0 To UBound(xs)
        s = s & " " & xs(i)
    Next
    Return "[" & s & " ]"
End Function
Dim ev() As Integer = Evens(4)
Print Listing(ev)
Print Listing(Scaled(ev, 10))
Print Listing(Scaled(Evens(2), 3))
Dim cs = Hues()
Print cs(0) & "/" & cs(2) & " " & UBound(cs)
Print "empty " & UBound(NoneYet())
Dim same() As Integer = ev
same(0) = 99
Print "shared " & ev(0)
ev = Evens(1)
Print Listing(ev) & " " & Listing(same)
For Each h In Hues()
    Print "<" & h & ">";
Next
Print
```

File: `internal/wasbas/testdata/conformance/fn_array_results.out`
```text
[ 0 2 4 6 ]
[ 0 20 40 60 ]
[ 0 6 ]
red/blue 2
none yet
empty -1
shared 99
[ 0 ] [ 99 2 4 6 ]
<red><green><blue>
```

File: `internal/wasbas/testdata/conformance/fn_array_assign.bas`
```basic
' fn_array_assign: whole-array assignment rebinds dynamic arrays; Dim initializers, literals and Nothing
Sub Show(tag As String, xs() As Integer)
    Dim s As String = tag & ":"
    Dim i As Integer
    For i = LBound(xs) To UBound(xs)
        s = s & " " & xs(i)
    Next
    Print s & " (" & (UBound(xs) - LBound(xs) + 1) & ")"
End Sub
Dim a() As Integer = {3, 1, 4}
Dim b() As Integer
Show "a", a
Show "b", b
b = a
b(0) = 30
Show "a", a
a = {1, 5, 9, 2, 6}
Show "a", a
Show "b", b
Dim c = a
c(4) = 60
Show "a", a
a = Nothing
Show "a", a
Show "c", c
Show "lit", {7, 8}
Dim keep() As Integer
Dim i As Integer
For i = 1 To 3
    Dim row() As Integer = {i, i * i}
    If i = 2 Then keep = row
Next
Show "keep", keep
Dim d() As Double = {1, 2.5}
Print "d " & d(0) & " " & d(1)
```

File: `internal/wasbas/testdata/conformance/fn_array_assign.out`
```text
a: 3 1 4 (3)
b: (0)
a: 30 1 4 (3)
a: 1 5 9 2 6 (5)
b: 30 1 4 (3)
a: 1 5 9 2 60 (5)
a: (0)
c: 1 5 9 2 60 (5)
lit: 7 8 (2)
keep: 2 4 (2)
d 1 2.5
```

File: `internal/wasbas/testdata/conformance/fn_call_mix.bas`
```basic
' fn_call_mix: named arguments and ParamArray on methods and constructors; a fixed overload beats a ParamArray
Class Poly
    Private pts() As Integer
    Public Title As String
    Sub New(caption As String, ParamArray coords() As Integer)
        Title = caption
        pts = coords
    End Sub
    Function Size(Optional factor As Integer = 1, Optional offset As Integer = 0) As Integer
        Return (UBound(pts) + 1) * factor + offset
    End Function
    Sub AddAll(ParamArray more() As Integer)
        Dim n As Integer = UBound(pts) + 1
        Dim i As Integer
        ReDim Preserve pts(n + UBound(more))
        For i = 0 To UBound(more)
            pts(n + i) = more(i)
        Next
    End Sub
    Function Listing() As String
        Dim s As String = Title & ":"
        Dim i As Integer
        For i = 0 To UBound(pts)
            s = s & " " & pts(i)
        Next
        Return s
    End Function
End Class
Function Pick(a As Integer) As String
    Return "one " & a
End Function
Function Pick(ParamArray xs() As Integer) As String
    Return "many " & (UBound(xs) + 1)
End Function
Dim p As New Poly("tri", 1, 2, 3)
Print p.Listing()
p.AddAll(4, 5)
Print p.Listing()
p.AddAll()
Print p.Size() & " " & p.Size(offset:=10) & " " & p.Size(factor:=2, offset:=1)
Dim q As Poly = New Poly(caption:="empty")
Print q.Listing() & " " & q.Size(3)
Print Pick(7) & ", " & Pick(7, 8) & ", " & Pick()
```

File: `internal/wasbas/testdata/conformance/fn_call_mix.out`
```text
tri: 1 2 3
tri: 1 2 3 4 5
5 15 11
empty: 0
one 7, many 2, many 0
```

File: `internal/wasbas/testdata/conformance/gen_array_literals.bas`
```basic
' gen_array_literals: {a, b} literals are 0-based and take the target's element type or the dominant one
Enum Suit
    Hearts
    Spades
End Enum
Class Badge
    Public Word As String
    Sub New(w As String)
        Word = w
    End Sub
End Class
Function Sum3(xs() As Double) As String
    Return LBound(xs) & ".." & UBound(xs) & " sum " & (xs(0) + xs(1) + xs(2))
End Function
Dim ds() As Double = {1, 2.5, 3}
Print Sum3(ds)
Print Sum3({4, 5, 6})
Dim mixed = {1, 2.5}
Print "mixed " & mixed(0) & " " & mixed(1) & " " & UBound(mixed)
Dim ws = {"x", "y", "z"}
Print ws(0) & ws(1) & ws(2)
Dim longs() As Long = {}
Print "empty " & UBound(longs)
Dim suits = {Suit.Spades, Suit.Hearts}
Print "suits " & suits(0) & " " & suits(1)
Dim badges = {New Badge("a"), New Badge("b")}
Print "badges " & badges(0).Word & badges(1).Word & " " & UBound(badges)
Dim ns() As Integer = {2, 4}
ns = {ns(1), ns(0), 8}
Print "swapped " & ns(0) & " " & ns(1) & " " & ns(2)
```

File: `internal/wasbas/testdata/conformance/gen_array_literals.out`
```text
0..2 sum 6.5
0..2 sum 15
mixed 1 2.5 1
xyz
empty -1
suits 1 0
badges ab 1
swapped 4 2 8
```

File: `internal/wasbas/testdata/conformance/gen_foreach_arrays.bas`
```basic
' gen_foreach_arrays: For Each walks arrays of any rank in storage order, with Exit For and Continue For
Dim nums() As Integer = {4, 8, 15, 16, 23, 42}
Dim total As Integer
For Each n In nums
    total += n
Next
Print "total " & total
Dim grid(1, 2) As Integer
Dim r As Integer
Dim c As Integer
For r = 0 To 1
    For c = 0 To 2
        grid(r, c) = r * 10 + c
    Next
Next
Dim s As String
For Each g In grid
    s = s & " " & g
Next
Print "grid:" & s
For Each x As Double In nums
    If x > 20 Then Exit For
    If x = 8 Then Continue For
    Print "half " & (x / 2)
Next
Dim w As String
For Each w In {"alpha", "beta"}
    Print w
Next w
Print "after " & w
Dim none() As Integer
For Each n In none
    Print "never"
Next
Print "empty ok"
s = ""
For Each a In {1, 2}
    For Each b In {10, 20}
        If b = 20 And a = 2 Then Exit For
        s = s & " " & (a * b)
    Next
    s = s & " |"
Next
Print "nested:" & s
```

File: `internal/wasbas/testdata/conformance/gen_foreach_arrays.out`
```text
total 108
grid: 0 1 2 10 11 12
half 2
half 7.5
half 8
alpha
beta
after beta
empty ok
nested: 10 20 | 20 |
```

File: `internal/wasbas/testdata/conformance/gen_foreach_types.bas`
```basic
' gen_foreach_types: For Each copies TYPE elements into the variable and shares class elements
Type Pt
    X As Integer
    Y As Integer
End Type
Class Ball
    Public Size As Integer
    Sub Grow()
        Size += 1
    End Sub
End Class
Dim pts(2) As Pt
Dim i As Integer
For i = 0 To 2
    pts(i).X = i
    pts(i).Y = i * i
Next
For Each p In pts
    p.X = p.X + 100
    Print p.X & "," & p.Y
Next
Print "array keeps " & pts(0).X & " " & pts(2).X
Dim balls(1) As Ball
balls(0) = New Ball()
balls(1) = New Ball()
balls(1).Size = 5
For Each b In balls
    b.Grow()
Next
Print "balls " & balls(0).Size & " " & balls(1).Size
Dim q As Pt
For Each q In pts
Next
q.Y = 99
Print "last " & q.X & "," & q.Y & " source " & pts(2).Y
Dim sizes() As Long = {7, 8}
Dim total As Double
For Each sz As Double In sizes
    total = total + sz / 4
Next
Print "total " & total
```

File: `internal/wasbas/testdata/conformance/gen_foreach_types.out`
```text
100,0
101,1
102,4
array keeps 0 2
balls 1 6
last 2,99 source 4
total 3.75
```

File: `internal/wasbas/testdata/conformance/gen_literal_types.bas`
```basic
' gen_literal_types: literal TYPE elements are copies, literal field initializers give each object its own array
Type Pt
    X As Integer
    Y As Integer
End Type
Class Palette
    Public Shades() As String = {"light", "dark"}
    Public Weights() As Double = {1, 0.5}
End Class
Dim a As Pt
a.X = 1
a.Y = 2
Dim ps() As Pt = {a, a}
ps(0).X = 10
a.Y = 20
Print ps(0).X & "," & ps(0).Y & " " & ps(1).X & "," & ps(1).Y & " a " & a.X & "," & a.Y
Dim pal As New Palette
Dim pal2 As New Palette
pal.Shades(0) = "pale"
Print pal.Shades(0) & " " & pal2.Shades(0) & " " & (pal.Weights(0) + pal.Weights(1))
Dim flags = {True, False, True}
Print flags(0) & " " & flags(1) & " " & UBound(flags)
Print "ub " & UBound({5, 6, 7}) & " lb " & LBound({"q"})
Dim big() As Long = {3000000000, 2}
Print "long " & (big(0) + big(1))
```

File: `internal/wasbas/testdata/conformance/gen_literal_types.out`
```text
10,2 1,2 a 1,20
pale light 1.5
True False 2
ub 2 lb 0
long 3000000002
```

- [ ] **Step 2: Run the new programs and watch them fail**

```bash
go test ./internal/wasbas/conformance -run 'TestConformance/cases/(cls_enum_|cls_array_fields|cls_foreach_|fn_|gen_)' -count=1
```
Expected: FAIL.
- **Enum programs and every program with a literal, `For Each` or a ParamArray:** WB9001 from lowering, one of:
  - "type Level has no IR form" (or Heading, Suit);
  - "expression *ast.ArrayLit is not lowered";
  - "statement *ast.ForEachStmt is not lowered";
  - "argument 1 of Total is missing" (`defaultArg` with `Pack`).
- **`fn_array_results` and `cls_array_fields`** may instead print wrong lines. `Dim ev() As Integer = Evens(4)` still gives an empty array, and `ReDim` on a field changes a throw-away value.
- **`fn_overloads` and `fn_named_args`** already pass. Sema maps named arguments into parameter order and binds each overload to its own procedure, which D2's `callArgs` lowers unchanged. Both stay as the pins of P4a-17 and P4a-18.
- **Sema must accept all fifteen programs.** A WB1xxx or WB2xxx diagnostic here is a Part A/B gap: stop and report it rather than change the program.

- [ ] **Step 3: Impact analysis of the functions this task edits**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "irType" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "constVal" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "toStr" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "intOf" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "printValue" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "callArgs" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "redim" --direction upstream --repo .
```
Expected: `risk: UNKNOWN` or LOW for each, because the index lacks most WasBas symbols and `callArgs` is newer than the index.
- If a report names a symbol outside `internal/wasbas/lower/`, the name matched another package; rely on the grep below.
- On HIGH or CRITICAL for a `lower` symbol, stop and report.

`convert`, `natural`, `statement`, `dim` and `erase` also change, but their names are too generic for the index. Treat them like UNKNOWN and confirm the callers with a scoped grep:

```bash
git grep -n -e "\.irType(" -e "fs\.constVal(" -e "fs\.toStr(" -e "intOf(" -e "fs\.printValue(" -e "fs\.callArgs(" -e "fs\.redim(" -- internal/wasbas
git grep -n -e "fs\.convert(" -e "fs\.natural(" -e "fs\.statement(" -e "fs\.dim(" -e "fs\.erase(" -- internal/wasbas
```
Expected: every hit is in `internal/wasbas/lower/`, because all of these are unexported. Continue.

- [ ] **Step 4: `lower.go` and `ssa.go`: enums are I32**

Edit: `internal/wasbas/lower/lower.go`
Old:
```go
	switch t.Kind() {
	case types.Integer, types.Boolean:
		return ir.I32
```
New:
```go
	switch t.Kind() {
	case types.Integer, types.Boolean, types.Enum:
		return ir.I32
```

Edit: `internal/wasbas/lower/ssa.go`
Old:
```go
	switch c.Type.Kind() {
	case types.Integer, types.Boolean:
		return fs.i32(c.I)
```
New:
```go
	switch c.Type.Kind() {
	case types.Integer, types.Boolean, types.Enum:
		return fs.i32(c.I)
```

`zero` needs no edit: its default branch is `zeroIR(irType(t))`, which is `const.i32 0` for an enum.

- [ ] **Step 5: `expr.go`: array literals, enum comparisons, conversions and text**

Edit: `internal/wasbas/lower/expr.go`
Old:
```go
	case *ast.StringLit:
		return fs.strConst(e.Value), types.TString
```
New:
```go
	case *ast.StringLit:
		return fs.strConst(e.Value), types.TString
	case *ast.ArrayLit:
		return fs.arrayLit(e)
```

Edit: `internal/wasbas/lower/expr.go`
Old:
```go
func intOf(t types.Type) types.Type {
	if t.Kind() == types.Boolean {
		return types.TInteger
	}
	return t
}
```
New:
```go
// intOf is the type that comparisons and logic use for t: Integer for a Boolean or an enum
// (Part 0 §4.6), t itself otherwise.
func intOf(t types.Type) types.Type {
	if k := t.Kind(); k == types.Boolean || k == types.Enum {
		return types.TInteger
	}
	return t
}
```

Edit: `internal/wasbas/lower/expr.go`
Old:
```go
	fk := from.Kind()
	if fk == types.Boolean {
		fk = types.Integer
	}
	switch to.Kind() {
	case types.Integer:
```
New:
```go
	// A Boolean or an enum value is its Integer value; an Integer becomes an enum unchecked
	// (Part 0 §4.6).
	fk := from.Kind()
	if fk == types.Boolean || fk == types.Enum {
		fk = types.Integer
	}
	switch to.Kind() {
	case types.Enum:
		if fk == types.Integer {
			return v
		}
	case types.Integer:
```

Edit: `internal/wasbas/lower/expr.go`
Old:
```go
	switch t.Kind() {
	case types.Integer:
		return fs.rt("rt_str_i32", v)
```
New:
```go
	switch t.Kind() {
	case types.Integer, types.Enum:
		return fs.rt("rt_str_i32", v)
```

- [ ] **Step 6: `stmt.go`: For Each, array initializers and printing enums**

Edit: `internal/wasbas/lower/stmt.go`
Old:
```go
	case *ast.ForStmt:
		fs.forStmt(s)
```
New:
```go
	case *ast.ForStmt:
		fs.forStmt(s)
	case *ast.ForEachStmt:
		fs.forEach(s)
```

Edit: `internal/wasbas/lower/stmt.go`
Old:
```go
		switch {
		case dv.Dims != nil || dv.Dynamic || sym.Type.Kind() == types.Array:
			fs.dimArray(sym, dv)
```
New:
```go
		switch {
		case dv.Init != nil && sym.Type.Kind() == types.Array:
			// "Dim a() As T = x" and "Dim b = x" bind the array that x gives (P4a-20).
			v, t := fs.exprT(dv.Init)
			fs.store(sym, fs.convert(v, t, sym.Type))
		case dv.Dims != nil || dv.Dynamic || sym.Type.Kind() == types.Array:
			fs.dimArray(sym, dv)
```

Edit: `internal/wasbas/lower/stmt.go`
Old:
```go
	case types.Integer, types.Long, types.Single, types.Double:
		v = fs.rt("rt_str_print_num", fs.toStr(v, t))
```
New:
```go
	case types.Integer, types.Long, types.Single, types.Double, types.Enum:
		v = fs.rt("rt_str_print_num", fs.toStr(v, t))
```

- [ ] **Step 7: `calls.go`: pack the ParamArray**

Edit: `internal/wasbas/lower/calls.go`
Old:
```go
		case arg != nil:
			v, t := fs.exprT(arg)
			args[i] = fs.convert(v, t, ps.Type)
		default:
			d := defaultArg(c, ps, i)
```
New:
```go
		case arg != nil:
			v, t := fs.exprT(arg)
			args[i] = fs.convert(v, t, ps.Type)
		case c.Pack && i == len(p.Params)-1:
			// The ParamArray gets a new array of the packed arguments (P4a-19).
			args[i] = fs.packArray(arrayOf(ps), c.Packed)
		default:
			d := defaultArg(c, ps, i)
```

- [ ] **Step 8: `arrays.go`: ReDim and Erase on fields**

Edit: `internal/wasbas/lower/arrays.go`
Old:
```go
func arrayOf(sym *sema.Symbol) *types.ArrayType {
	t, ok := sym.Type.(*types.ArrayType)
	if !ok {
		panic(internalf("%s is not an array", sym.Name))
	}
	return t
}
```
New:
```go
func arrayOf(sym *sema.Symbol) *types.ArrayType {
	t, ok := sym.Type.(*types.ArrayType)
	if !ok {
		panic(internalf("%s is not an array", sym.Name))
	}
	return t
}

// arrayRef loads the array object that a ReDim or Erase item names, with its type and
// whether it is dynamic. A field of the current object or a Shared field has a MemberRef
// (B5 arrayVar) and is dynamic unless declared with bounds; a variable or parameter keeps
// the P1 path.
func (fs *fnState) arrayRef(id *ast.Ident) (*ir.Value, *types.ArrayType, bool) {
	if mr := fs.l.info.Members[id]; mr != nil {
		t, ok := mr.Member.Type.(*types.ArrayType)
		if !ok {
			panic(internalf("%s is not an array", id.Name))
		}
		f := mr.Member.Field
		return fs.memberRefLval(mr).load(), t, f == nil || len(f.Dims) == 0
	}
	sym := fs.symOf(id)
	return fs.load(sym), arrayOf(sym), sym.Dynamic
}
```

Edit: `internal/wasbas/lower/arrays.go`
Old:
```go
// redim replaces data and bounds of the existing object in place (array params share it).
func (fs *fnState) redim(s *ast.ReDimStmt) {
	for _, item := range s.Items {
		sym := fs.symOf(item.Name)
		t := arrayOf(sym)
		h, _ := fs.arrHeap(t)
		obj := fs.load(sym)
		lbs, lens, total := fs.bounds(item.Dims)
```
New:
```go
// redim replaces data and bounds of the existing object in place, so every variable,
// parameter and field that holds the array sees the change.
func (fs *fnState) redim(s *ast.ReDimStmt) {
	for _, item := range s.Items {
		obj, t, _ := fs.arrayRef(item.Name)
		h, _ := fs.arrHeap(t)
		lbs, lens, total := fs.bounds(item.Dims)
```

Edit: `internal/wasbas/lower/arrays.go`
Old:
```go
	for _, id := range s.Names {
		sym := fs.symOf(id)
		t := arrayOf(sym)
		h, dh := fs.arrHeap(t)
		obj := fs.load(sym)
		if sym.Dynamic {
```
New:
```go
	for _, id := range s.Names {
		obj, t, dynamic := fs.arrayRef(id)
		h, dh := fs.arrHeap(t)
		if dynamic {
```

For a variable or parameter, the only emitted value is still the `load`, in the same position; `arrHeap` emits nothing. So the IR of P1–P3 programs with `ReDim`/`Erase` is byte-identical.

- [ ] **Step 9: Create `literals.go`**

File: `internal/wasbas/lower/literals.go`
```go
package lower

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/types"
)

// arrayLit lowers an array literal {a, b, ...} (Part 0 P4a-20). Sema recorded its type in
// Info.Types: a 0-based one-dimensional array whose element type comes from the target or
// is the dominant type of the elements.
func (fs *fnState) arrayLit(e *ast.ArrayLit) (*ir.Value, types.Type) {
	t, ok := fs.l.info.Types[e].(*types.ArrayType)
	if !ok {
		panic(internalf("array literal without an array type"))
	}
	return fs.packArray(t, e.Elems), t
}

// packArray builds a new 0-based one-dimensional array of type t from elems, for array
// literals and ParamArray packing (Call.Packed). The elements are evaluated left to right
// and converted to the element type as sema recorded; a TYPE element is copied (P0-9), so
// the array never shares a TYPE value with a variable. No elements give an empty array
// (bounds 0 To -1), like an unallocated one.
func (fs *fnState) packArray(t *types.ArrayType, elems []ast.Expr) *ir.Value {
	st, isStruct := t.Elem.(*types.StructType)
	vals := make([]*ir.Value, len(elems))
	for i, x := range elems {
		v, vt := fs.exprT(x)
		v = fs.convert(v, vt, t.Elem)
		if isStruct {
			c := fs.newStruct(st)
			fs.copyCall(st, c, v)
			v = c
		}
		vals[i] = v
	}
	_, dh := fs.arrHeap(t)
	n := fs.i32(int64(len(elems)))
	data := fs.dop(ir.OpDataNew, ir.Ref(dh), dh, n, fs.zero(t.Elem))
	for i, v := range vals {
		fs.dop(ir.OpDataSet, ir.Void, dh, data, fs.i32(int64(i)), v)
	}
	return fs.arrayObj(t, data, []*ir.Value{fs.i32(0)}, []*ir.Value{n})
}
```

- [ ] **Step 10: Create `foreach.go`**

File: `internal/wasbas/lower/foreach.go`
```go
package lower

import (
	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/sema"
	"aurago/internal/wasbas/types"
)

// forEach lowers For Each (Part 0 P4a-21) to a counted loop over a temporary index k from 0
// to n-1:
//   - over an array, the In value and its data are read once; n is the data length and
//     element k is data[k], which walks every rank in row-major storage order;
//   - over a collection, the In value is evaluated once as the receiver of Count and Item,
//     Count is read once, and element k is the Default Item getter called with k.
//
// The loop variable gets each element like an assignment. The loop is a BlockFor, so Exit
// For leaves it and Continue For goes to the increment. As in forStmt, values computed
// before the loop are used inside it.
func (fs *fnState) forEach(s *ast.ForEachStmt) {
	fi := fs.l.info.ForEach[s]
	if fi == nil || fi.Var == nil {
		panic(internalf("For Each without loop info"))
	}
	id := fs.sid
	var n *ir.Value
	var item func(*ir.Value) *ir.Value
	if fi.Array != nil {
		n, item = fs.arrayItems(s.In, fi.Array)
	} else {
		n, item = fs.collectionItems(fi)
	}
	kv := &tempVar{t: types.TInteger}
	fs.writeVar(kv, fs.i32(0))
	head, body, next, done := fs.f.NewBlock(), fs.f.NewBlock(), fs.f.NewBlock(), fs.f.NewBlock()
	fs.jump(head)
	fs.b = head
	k := fs.readVar(kv)
	fs.branch(fs.v(ir.OpLt, ir.I32, k, n), body, done)
	fs.start(body)
	fs.setLoopVar(fi, item(k))
	fs.push(ast.BlockFor, done, next)
	fs.stmts(s.Body)
	fs.pop()
	fs.jump(next)
	fs.start(next)
	fs.sid = id
	fs.writeVar(kv, fs.v(ir.OpAdd, ir.I32, fs.readVar(kv), fs.i32(1)))
	fs.jump(head)
	fs.seal(head)
	fs.start(done)
}

// arrayItems evaluates the array of a For Each and returns its element count and a reader
// of element k in storage order. The data is read once, so a ReDim in the body does not
// change the walk.
func (fs *fnState) arrayItems(in ast.Expr, t *types.ArrayType) (*ir.Value, func(*ir.Value) *ir.Value) {
	h, dh := fs.arrHeap(t)
	obj, _ := fs.exprT(in)
	data := fs.sget(h, obj, 0)
	n := fs.dop(ir.OpDataLen, ir.I32, dh, data)
	et := fs.l.irType(t.Elem)
	return n, func(k *ir.Value) *ir.Value { return fs.dop(ir.OpDataGet, et, dh, data, k) }
}

// collectionItems evaluates the In expression of a For Each once as the receiver that sema
// gave both Count and Item, reads Count and returns a caller of the Default Item getter with
// the index k in place of its nil Args[0]. Both calls dispatch like any member call.
func (fs *fnState) collectionItems(fi *sema.ForEachInfo) (*ir.Value, func(*ir.Value) *ir.Value) {
	v, t := fs.receiver(fi.Item)
	var n *ir.Value
	if fi.CountField != nil {
		n = fs.countField(fi.CountField, v)
	} else {
		me, f := fs.callee(fi.Count, v, t)
		n, _ = fs.finishCall(fi.Count, f, me, nil, nil)
	}
	me, f := fs.callee(fi.Item, v, t)
	return n, func(k *ir.Value) *ir.Value {
		r, _ := fs.finishCall(fi.Item, f, me, []*ir.Value{k}, nil)
		return r
	}
}

// countField reads a Count field or auto-property m of the collection obj, a class instance
// or a TYPE value. A Shared one is its global.
func (fs *fnState) countField(m *types.Member, obj *ir.Value) *ir.Value {
	if m.Shared {
		for _, s := range fs.l.prog.Shared {
			if s.Member == m {
				return fs.load(s)
			}
		}
		panic(internalf("Shared member %s has no global", m.Name))
	}
	return fs.ownerField(obj, m.Owner, m.Field).load()
}

// setLoopVar stores element v, of type fi.Elem, in the loop variable: converted like an
// assignment (fi.Conv), or copied into the variable's own value for a TYPE (P0-9).
func (fs *fnState) setLoopVar(fi *sema.ForEachInfo, v *ir.Value) {
	lv := fs.symLval(fi.Var)
	if lv.t.Kind() == types.Struct {
		fs.assignStruct(lv, v)
		return
	}
	to := fi.Elem
	if fi.Conv != nil {
		to = fi.Conv
	}
	lv.store(fs.convert(v, fi.Elem, to))
}
```

A new TYPE loop variable is never `Dim`med. Its first read yields the entry-block zero value (`zeroAtEntry`), and every iteration copies into that value.

- [ ] **Step 11: Build and run the new programs**

```bash
go build ./internal/wasbas/...
go test ./internal/wasbas/conformance -run 'TestConformance/cases/(cls_enum_|cls_array_fields|cls_foreach_|fn_|gen_)' -count=1 -v
```
Expected: the build succeeds and the test ends with `ok`. There is one `--- PASS: TestConformance/cases/<name>` line for each of the fifteen programs. Each case ran at L0, L1, L2-IDE chaos 1–3 and L2-Release, and was built for the three profiles.
- A case that fails only at L2 usually means a value live across a suspension in the For Each loop. Inspect the function with `ir.Print` at L2 before changing `resume`.
- If `cls_foreach_items` prints `(count …)` more than once per loop, `collectionItems` re-evaluates the receiver. It must call `receiver(fi.Item)` exactly once.

- [ ] **Step 12: Prove that nothing else changed**

```bash
go test ./internal/wasbas/lower/ ./internal/wasbas/resume/ ./internal/wasbas/codegen/ ./internal/wasbas/opt/ ./internal/wasbas/interp/ ./internal/wasbas/compiler/ -count=1
go test ./internal/wasbas/conformance ./internal/wasbas/format/ -count=1
git status --short -- internal/wasbas/testdata/ir internal/wasbas/testdata/l2
```
Expected:
- **First two commands:** `ok` for every package.
  - The IR goldens (`byref`, `classes`, `fold`, `hello`, `loop`), the L2 resume and chaos goldens and the debug-map goldens are unchanged.
  - All earlier conformance programs pass, including D2's and D3's `cls_` cases.
  - `TestCorpusLint` and `TestFormatCorpus` accept the fifteen new programs. If `TestFormatCorpus` fails on one of them, the formatter (Part A) has a gap: stop and report it. D does not edit `format`.
- **`git status`:** no output. No golden file was written or changed.

- [ ] **Step 13: Vet and format**

```bash
go vet ./internal/wasbas/lower/
gofmt -l internal/wasbas/lower
wc -l internal/wasbas/lower/foreach.go internal/wasbas/lower/literals.go internal/wasbas/lower/expr.go internal/wasbas/lower/stmt.go internal/wasbas/lower/arrays.go internal/wasbas/lower/calls.go internal/wasbas/lower/lower.go internal/wasbas/lower/ssa.go
```
Expected:
- `go vet` prints nothing;
- `gofmt -l` prints nothing (keep gofmt's form of the list in the `forEach` doc comment);
- every file has at most 800 lines (foreach.go about 110, literals.go about 50).

- [ ] **Step 14: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): enums, For Each, array literals and results, ParamArray, named arguments and overloads (P4a D4)" -- internal/wasbas/lower/lower.go internal/wasbas/lower/ssa.go internal/wasbas/lower/expr.go internal/wasbas/lower/stmt.go internal/wasbas/lower/calls.go internal/wasbas/lower/arrays.go internal/wasbas/lower/literals.go internal/wasbas/lower/foreach.go internal/wasbas/testdata/conformance/cls_enum_basic.bas internal/wasbas/testdata/conformance/cls_enum_basic.out internal/wasbas/testdata/conformance/cls_enum_convert.bas internal/wasbas/testdata/conformance/cls_enum_convert.out internal/wasbas/testdata/conformance/cls_array_fields.bas internal/wasbas/testdata/conformance/cls_array_fields.out internal/wasbas/testdata/conformance/cls_foreach_items.bas internal/wasbas/testdata/conformance/cls_foreach_items.out internal/wasbas/testdata/conformance/cls_foreach_fields.bas internal/wasbas/testdata/conformance/cls_foreach_fields.out internal/wasbas/testdata/conformance/fn_overloads.bas internal/wasbas/testdata/conformance/fn_overloads.out internal/wasbas/testdata/conformance/fn_named_args.bas internal/wasbas/testdata/conformance/fn_named_args.out internal/wasbas/testdata/conformance/fn_paramarray.bas internal/wasbas/testdata/conformance/fn_paramarray.out internal/wasbas/testdata/conformance/fn_array_results.bas internal/wasbas/testdata/conformance/fn_array_results.out internal/wasbas/testdata/conformance/fn_array_assign.bas internal/wasbas/testdata/conformance/fn_array_assign.out internal/wasbas/testdata/conformance/fn_call_mix.bas internal/wasbas/testdata/conformance/fn_call_mix.out internal/wasbas/testdata/conformance/gen_array_literals.bas internal/wasbas/testdata/conformance/gen_array_literals.out internal/wasbas/testdata/conformance/gen_foreach_arrays.bas internal/wasbas/testdata/conformance/gen_foreach_arrays.out internal/wasbas/testdata/conformance/gen_foreach_types.bas internal/wasbas/testdata/conformance/gen_foreach_types.out internal/wasbas/testdata/conformance/gen_literal_types.bas internal/wasbas/testdata/conformance/gen_literal_types.out
```
Expected:
- **`detect-changes`:** lists only the edited lowering symbols and the new test files. If the result is `partial: true` or `truncated: true`, run it again.
- **Commit:** one commit containing the 38 paths above.

**For later tasks:**
- **D5 (closures).**
  - `setLoopVar` writes the loop variable through `symLval`. A cell hook in `load`/`store` therefore also covers `For Each`, which keeps one variable for the whole loop (P4a-15).
  - Lambda arguments are target-typed like literals. They reach `callArgs` as ordinary `Args[i]`.
- **D6 (generics, prelude).**
  - `List(Of T)` and the other prelude collections with `Count` and a Default `Item` are walked by `collectionItems` unchanged, because generic instances are ordinary classes.
  - `packArray` and `arrayRef` are available for prelude code that builds or resizes arrays.

### Task D5: Closures (cells, environments, lambda functions and `$call_<k>` dispatchers)

**What this task does.** It lowers lambdas and function values (Part 0 P4a-3, P4a-15, P4a-16, §8.1, §8.2), using the records of change request 7. There are no generics yet (change request 2). D5 needs Part C's lambda task (C2), so it runs in batch 4.
- A lambda becomes a FuncUser `<Parent IR name>$lambda<k>` with the parameters `(env, params…)`.
- A lambda expression becomes `struct.new Closure(fid, env)`.
- A call of a function value is `check.null` on the value, then `$call_<k>(clo, args…)`.
- `$call_<k>` is a FuncGen that switches on `fid` and calls each candidate directly.
- A captured local or parameter lives in a cell `Cell_<k> {v}` for its whole lifetime. A `Dim` that runs in a loop body makes a new cell each time it runs.

**Records used** (change request 7; Part C must provide them):
- `Info.Lambdas map[*ast.LambdaExpr]*sema.Proc`. Each lambda Proc has:
  - `Role == RoleLambda`, `Parent`, `UsesMe`;
  - `Captures`, which is transitive: a middle lambda lists what its inner lambdas need;
  - `Params` (ByVal), `Result` (nil for a Sub) and `Sig`;
  - `IRName()` = `<Parent.IRName()>$lambda<k>`.
- `ast.LambdaExpr` (A2). A single-line Function has `Expr`. A single-line Sub has its one statement in `Body`, and a multi-line lambda has its statements there.
- `Symbol.Captured` and `Symbol.Proc` (the owning procedure).
- Function values have type `*types.Signature` (kind `Proc`), and `types.IsRef` is true for them. `Info.Convert` records `Nothing` → function type.
- `Call{Kind: CallClosure, Recv: <function-value expression>, Args}`. Args are in parameter order; lambda parameters have no Optional and no ParamArray.
- Statics of a lambda are in `Program.Statics`. D2's `staticName` already names them `s_<Proc.IRName()>_<name>`.

**Design:**
- **IR types** (§8.1), created on first need:
  - `Env` (HClass, no fields) always before `Closure` (HStruct `{fid i32, env Ref(Env)}`);
  - `Env_<lambda IR name>` (HClass, Super `Env`): one field per captured cell, plus `me`;
  - `Cell_<k> {v}` per IR value type: `Cell_i32`, `Cell_i64`, `Cell_f32`, `Cell_f64` or `Cell_<heap name>`.

  A program with classes already has `Object` first (D2's `declareClasses`). `irType` maps every function type to `Ref(Closure)`, and `zero` gives it a typed `const.null`.
- **Which symbols live in cells.**
  - In the procedure that owns them: every local, parameter or result with `Captured`. Globals, statics and `Me` never live in cells.
  - In a lambda: also every symbol that its environment holds.
  - The current cell is the SSA variable `cellKey{sym}`, and `load`/`store` go through it. `readIn` asks `keyIR`/`keyZero` for the variable's IR type and its value on a path that never wrote it. For a cell that value is a new cell at entry holding the default, so a captured variable whose `Dim` has not run still has a cell.
  - A captured parameter moves into a new cell after `copyInParams`.
  - Each executed `Dim` of a captured local makes a new cell (`dimCell`).
  - `For` and `For Each` do not `Dim` their variable, so it keeps one cell for the whole loop (P4a-15).
- **Environments.**
  - The fields are `Captures` in record order, minus globals and statics, then `me`.
  - `me` is held when the lambda, or a lambda nested in it, uses Me (`UsesMe`, a lambda `Me`, or a `Me` symbol in `Captures`). Lowering marks the lambdas in between itself.
  - Captures are forwarded once more from inner to outer lambdas. That changes nothing when the record is transitive as agreed, and keeps a middle lambda complete if it is not.
  - A lambda with neither cells nor Me gets a null `Env`.
  - Building an environment reads the creator's current cells. A missing cell is an internal error (WB9001) that names the lambda and the symbol.
- **Lambda functions.**
  - Lowering takes them from `Info.Lambdas`, skipping lambdas of generic templates, which have no lowered outer procedure. They are sorted in source order; clones of one template, which share spans, are ordered by IR name.
  - Lambda Procs that Part C may also list in `Program.Procs` are skipped in that loop.
  - Each lambda is lowered by `lowerProc` after all procedures:
    - `envPrologue` reads the environment;
    - `cellPrologue` moves captured parameters into cells;
    - the body is the AST's statements or, for a single-line Function, its expression stored in the result like a `Return`.
  - A single-line Function lambda gets its own statement id, numbered by `assignStmtIDs` in source order (key `initIDs[lambda]`), so a runtime error in its expression reports the lambda's line.
- **Calls and dispatch.**
  - A closure call evaluates the value through `fs.object`, so `Nothing` raises 91 before the arguments run, just as a member call's receiver does. Then come the arguments and `fs.callFunc($call_<k>)`.
  - Signatures are compared with `types.Identical` and numbered k = 1, 2, … in the source order of their first lambda. This is how D reads "first-use order".
  - A signature that only a call site uses (for example a value that is always `Nothing`) comes after them, and its dispatcher is just `unreachable`.
  - `fid` is the lambda's index within its signature.
  - The dispatcher reads `fid` and `env`, switches on `fid`, and in each case does `ref.cast` of `env` to `Env_<lambda>` and a direct `OpCall`. The default is `unreachable`.
- **Function values elsewhere** need no new code:
  - `Is`/`IsNot` is D2's `ref.eq`;
  - `Nothing` → function type is D2's `convertRef` → `zero`;
  - arrays, fields, globals and ByRef parameters of function type use the reference paths.
- **Unchanged for old programs.** Without lambdas or function types:
  - `Captured` is false everywhere, `cells` stays empty and no new type or function is made;
  - `keyIR`/`keyZero` return what `readIn` computed before;
  - `results` reads through `load`, which is `readVar` for a result.

  P3 and D2–D4 programs give byte-identical IR.

**Files:**
- Create: `internal/wasbas/lower/closures.go`.
- Modify `internal/wasbas/lower/lower.go`: field `clo`; `run`; `assignStmtIDs`; `irType`; `paramTypes`; `lowerProc`; `results`.
- Modify `internal/wasbas/lower/ssa.go`: `fnState`; `readIn`; `dropTrivial`; `zero`.
- Modify `internal/wasbas/lower/stmt.go`: `load`, `store`, `dim`.
- Modify `internal/wasbas/lower/expr.go`: `natural`, `call`.
- Modify `internal/wasbas/lower/refs.go`: `me`.
- Test: create these programs under `internal/wasbas/testdata/conformance/`, each a `.bas` plus a `.out`: `fn_lambda_basic`, `fn_closure_counter`, `fn_closure_loop`, `fn_closure_nested`, `fn_closure_me`, `fn_lambda_multiline`, `fn_lambda_types`, `fn_closure_kinds`, `fn_function_values`, `fn_lambda_null_error`.

These files are not edited: `classes.go`, `members.go`, `dispatch.go`, `casts.go`, `calls.go`, `control.go`, `structs.go`, `arrays.go`, `literals.go`, `foreach.go` and `io.go`.

- [ ] **Step 1: Write the conformance programs**

Every `.out` file ends with a newline. Every `Print` concatenates with `&`, so numbers carry no leading space.

Names avoid these groups:
- builtins and keywords;
- the prelude names `List`, `Map`, `Set`, `Queue`, `Stack`, `Exception`, `Vec2` and `Vec3`;
- names shared, compared case-insensitively, between a module variable and a class or a field that a method reads.

Lambda parameters never share a name with a variable in an enclosing scope. Single-line `Sub` lambdas appear only as initializers, assignments and `Return` values, never inside an argument list, where a `Print` body would swallow the next argument.

File: `internal/wasbas/testdata/conformance/fn_lambda_basic.bas`
```basic
' fn_lambda_basic: single-line Function and Sub lambdas, target typing and calls through function values
Function Apply(op As Function(Integer) As Integer, v As Integer) As Integer
    Return op(v)
End Function
Sub Twice(act As Sub(String), s As String)
    act(s)
    act(s & "!")
End Sub
Function Doubler() As Function(Integer) As Integer
    Return Function(n) n * 2
End Function
Dim inc As Function(Integer) As Integer = Function(n As Integer) n + 1
Dim sq As Function(Integer) As Integer = Function(n) n * n
Dim shout As Sub(String) = Sub(s) Print "<" & s & ">"
Print inc(4) & " " & sq(5) & " " & inc(sq(3))
Print Apply(inc, 10) & " " & Apply(sq, 7) & " " & Apply(Function(n) n - 100, 1)
Twice(shout, "hi")
Dim d As Function(Integer) As Integer = Doubler()
Print "doubled " & d(21) & " " & Apply(Doubler(), 8)
Dim half As Function(Double) As Double = Function(x) x / 2
Print half(5) & " " & half(0.5)
Dim greet As Function(String, Integer) As String = Function(who As String, k As Integer) who & "#" & k
Print greet("ann", 3)
Dim later As Sub()
Print "set " & (later IsNot Nothing)
later = Sub() Print "now set"
later()
Print "set " & (later IsNot Nothing)
```

File: `internal/wasbas/testdata/conformance/fn_lambda_basic.out`
```text
5 25 10
11 49 -99
<hi>
<hi!>
doubled 42 16
2.5 0.25
ann#3
set False
now set
set True
```

File: `internal/wasbas/testdata/conformance/fn_closure_counter.bas`
```basic
' fn_closure_counter: captured locals and parameters live in one cell shared by the procedure and its lambdas
Dim bump As Sub()
Dim look As Function() As Integer
Sub MakePair(start As Integer, stepBy As Integer)
    Dim n As Integer = start
    bump = Sub() n += stepBy
    look = Function() n
    n = n * 10
End Sub
Function Counter(start As Integer) As Function() As Integer
    Dim n As Integer = start
    Return Function() As Integer
        n += 1
        Return n
    End Function
End Function
Sub Tally()
    Dim total As Integer
    Dim plus As Sub(Integer) = Sub(v) total += v
    plus(3)
    plus(4)
    Print "local total " & total
    total = 100
    plus(1)
    Print "after reset " & total
End Sub
Sub Grow(limit As Integer)
    Dim stretch As Sub() = Sub() limit *= 2
    stretch()
    stretch()
    Print "param " & limit
End Sub
MakePair(2, 5)
Print "look " & look()
bump()
bump()
Print "look " & look()
Dim c1 As Function() As Integer = Counter(10)
Dim c2 As Function() As Integer = Counter(20)
Print c1() & " " & c1() & " " & c2() & " " & c1() & " " & c2()
Tally()
Grow(3)
MakePair(1, 1)
bump()
Print "new pair " & look()
```

File: `internal/wasbas/testdata/conformance/fn_closure_counter.out`
```text
look 20
look 30
11 12 21 13 22
local total 7
after reset 101
param 12
new pair 11
```

File: `internal/wasbas/testdata/conformance/fn_closure_loop.bas`
```basic
' fn_closure_loop: a Dim in a loop body makes a new cell per pass; For and For Each variables keep one cell
Function Fetch(f As Function() As Integer) As Integer
    Return f()
End Function
Sub Fire(s As Sub())
    s()
End Sub
Sub Run()
    Dim fresh(2) As Function() As Integer
    Dim same(2) As Function() As Integer
    Dim i As Integer
    For i = 0 To 2
        Dim k As Integer = i * 10
        fresh(i) = Function() k
        same(i) = Function() i
    Next
    Print "fresh " & Fetch(fresh(0)) & " " & Fetch(fresh(1)) & " " & Fetch(fresh(2))
    Print "same " & Fetch(same(0)) & " " & Fetch(same(2))
    Dim walk(2) As Function() As Integer
    Dim n As Integer
    For Each w As Integer In {4, 5, 6}
        walk(n) = Function() w
        n += 1
    Next
    Print "walk " & Fetch(walk(0)) & " " & Fetch(walk(2))
    Dim bumpers(1) As Sub()
    Dim readers(1) As Function() As Integer
    Dim j As Integer
    Do While j < 2
        Dim c As Integer = j + 1
        bumpers(j) = Sub() c *= 7
        readers(j) = Function() c
        j += 1
    Loop
    Fire(bumpers(0))
    Fire(bumpers(0))
    Fire(bumpers(1))
    Print "cells " & Fetch(readers(0)) & " " & Fetch(readers(1))
End Sub
Run()
```

File: `internal/wasbas/testdata/conformance/fn_closure_loop.out`
```text
fresh 0 10 20
same 3 3
walk 6 6
cells 49 14
```

File: `internal/wasbas/testdata/conformance/fn_closure_nested.bas`
```basic
' fn_closure_nested: lambdas inside lambdas forward the cells they need; lambdas return lambdas
Function Adder(a As Integer) As Function(Integer) As Integer
    Return Function(b) a + b
End Function
Function Compose(f As Function(Integer) As Integer, g As Function(Integer) As Integer) As Function(Integer) As Integer
    Return Function(v) g(f(v))
End Function
Function Logger(prefix As String) As Sub(String)
    Dim calls As Integer
    Return Sub(s As String)
        calls += 1
        Print prefix & calls & ": " & s
    End Sub
End Function
Sub Nest()
    Dim base As Integer = 100
    Dim maker As Function(Integer) As Function(Integer) As Integer = Function(m As Integer) As Function(Integer) As Integer
        Dim dbl As Integer = m * 2
        Return Function(v) base + dbl + m + v
    End Function
    Dim f1 As Function(Integer) As Integer = maker(1)
    Dim f2 As Function(Integer) As Integer = maker(5)
    Print "nest " & f1(0) & " " & f2(0)
    base = 1000
    Print "base moved " & f1(3) & " " & f2(3)
End Sub
Dim add5 As Function(Integer) As Integer = Adder(5)
Dim add7 As Function(Integer) As Integer = Adder(7)
Print add5(1) & " " & add7(1) & " " & add5(add7(0))
Dim both As Function(Integer) As Integer = Compose(add5, Function(v) v * 3)
Dim more As Function(Integer) As Integer = Compose(both, add7)
Print "compose " & both(1) & " " & more(0)
Nest()
Dim logA As Sub(String) = Logger("a")
Dim logB As Sub(String) = Logger("b")
logA("x")
logA("y")
logB("z")
```

File: `internal/wasbas/testdata/conformance/fn_closure_nested.out`
```text
6 8 12
compose 18 22
nest 103 115
base moved 1006 1018
a1: x
a2: y
b1: z
```

File: `internal/wasbas/testdata/conformance/fn_closure_me.bas`
```basic
' fn_closure_me: a lambda in an instance member captures Me and reads and writes its fields and methods
Class Account
    Public Owner As String
    Private balance As Integer
    Sub New(who As String)
        Owner = who
    End Sub
    Function Depositor() As Sub(Integer)
        Return Sub(v) balance += v
    End Function
    Function Reporter() As Function() As String
        Return Function() Owner & " has " & Me.Total()
    End Function
    Function Total() As Integer
        Return balance
    End Function
    Function Scaled(factor As Integer) As Function(Integer) As Integer
        Return Function(v) v * factor + balance
    End Function
    Function Chain() As Function() As Function() As Integer
        Return Function() As Function() As Integer
            Return Function() balance * 100
        End Function
    End Function
End Class
Dim acc As New Account("ann")
Dim pay As Sub(Integer) = acc.Depositor()
Dim report As Function() As String = acc.Reporter()
pay(5)
pay(7)
Print report()
acc.Owner = "bob"
Print report()
Dim sc As Function(Integer) As Integer = acc.Scaled(3)
Print "scaled " & sc(2)
Dim outer As Function() As Function() As Integer = acc.Chain()
Dim inner As Function() As Integer = outer()
pay(1)
Print "chain " & inner()
Dim other As New Account("cy")
Dim pay2 As Sub(Integer) = other.Depositor()
pay2(4)
Print other.Total() & " " & acc.Total()
```

File: `internal/wasbas/testdata/conformance/fn_closure_me.out`
```text
ann has 12
bob has 12
scaled 18
chain 1300
4 13
```

In `Chain`, only the inner lambda uses `Me`. The outer environment must still hold `Me` to hand it on, which pins the transitive `me` marking.

File: `internal/wasbas/testdata/conformance/fn_lambda_multiline.bas`
```basic
' fn_lambda_multiline: multi-line lambdas with locals, loops, early exits, a Static and recursion through a variable
Sub Run()
    Dim fact As Function(Integer) As Long
    fact = Function(n As Integer) As Long
        If n <= 1 Then Return 1
        Return n * fact(n - 1)
    End Function
    Print "fact " & fact(5) & " " & fact(15)
    Dim sumTo As Function(Integer) As Integer = Function(limit As Integer) As Integer
        Dim acc As Integer
        Dim i As Integer
        For i = 1 To limit
            If i Mod 3 = 0 Then Continue For
            acc += i
        Next
        Return acc
    End Function
    Print "sum " & sumTo(10)
    Dim describe As Function(Integer) As String = Function(v As Integer) As String
        If v = 0 Then
            Return "zero"
        ElseIf v < 0 Then
            Return "neg"
        End If
        Return "pos"
    End Function
    Print describe(0) & " " & describe(-4) & " " & describe(9)
    Dim ticket As Function() As Integer = Function() As Integer
        Static seq As Integer
        seq += 1
        Return seq
    End Function
    Print "tickets " & ticket() & " " & ticket() & " " & ticket()
    Dim guard As Sub(Integer) = Sub(v As Integer)
        If v < 0 Then Exit Sub
        Print "ok " & v
    End Sub
    guard(-1)
    guard(2)
End Sub
Run()
```

File: `internal/wasbas/testdata/conformance/fn_lambda_multiline.out`
```text
fact 120 1307674368000
sum 37
zero neg pos
tickets 1 2 3
ok 2
```

File: `internal/wasbas/testdata/conformance/fn_lambda_types.bas`
```basic
' fn_lambda_types: lambdas over every value kind, several lambdas per signature, function values in fields and arrays
Type Pt
    X As Integer
    Y As Integer
End Type
Class Shape
    Public Area As Function() As Double
End Class
Function Total(xs() As Integer, pick As Function(Integer) As Boolean) As Integer
    Dim i As Integer
    Dim s As Integer
    For i = 0 To UBound(xs)
        If pick(xs(i)) Then s += xs(i)
    Next
    Return s
End Function
Dim ops() As Function(Integer, Integer) As Integer = {Function(a, b) a + b, Function(a, b) a - b, Function(a, b) a * b}
For Each op As Function(Integer, Integer) As Integer In ops
    Print "op " & op(7, 3)
Next
Dim nums() As Integer = {1, 2, 5, 6, 9}
Dim evens As Function(Integer) As Boolean = Function(v) v Mod 2 = 0
Dim big As Function(Integer) As Boolean = Function(v) v > 4
Print "evens " & Total(nums, evens) & " big " & Total(nums, big) & " all " & Total(nums, Function(v) True)
Dim moved As Function(Pt, Integer) As Pt = Function(p As Pt, d As Integer) As Pt
    Dim r As Pt = p
    r.X = r.X + d
    Return r
End Function
Dim origin As Pt
origin.Y = 2
Dim q As Pt = moved(origin, 5)
Print "pt " & q.X & "," & q.Y & " origin " & origin.X
Dim sq As New Shape
Dim side As Double = 1.5
sq.Area = Function() side * side
Print "area " & sq.Area()
side = 2
Dim grow As Function(Shape) As Shape = Function(old As Shape) As Shape
    Dim nu As New Shape
    nu.Area = Function() old.Area() * 4
    Return nu
End Function
Dim grown As Shape = grow(sq)
Print "area " & sq.Area() & " grown " & grown.Area()
Dim joiner As Function(String, String) As String = Function(a, b) a & "-" & b
Dim widen As Function(Long) As Long = Function(v) v * 1000000
Dim negate As Function(Boolean) As Boolean = Function(v) Not v
Print joiner("x", "y") & " " & widen(5000) & " " & negate(True)
```

File: `internal/wasbas/testdata/conformance/fn_lambda_types.out`
```text
op 10
op 4
op 21
evens 8 big 20 all 23
pt 5,2 origin 0
area 2.25
area 4 grown 16
x-y 5000000000 False
```

Two signatures each have three lambdas, so their dispatchers have three cases: `Function(Integer, Integer) As Integer` and `Function(Integer) As Boolean`.

File: `internal/wasbas/testdata/conformance/fn_closure_kinds.bas`
```basic
' fn_closure_kinds: captured locals of every kind (numbers, String, Boolean, TYPE, array, object) share their cells
Type Pt
    X As Integer
    Y As Integer
End Type
Class Box
    Public Size As Integer
End Class
Sub Run()
    Dim big As Long = 50000
    Dim d As Double = 0.5
    Dim s As String = "a"
    Dim flag As Boolean
    Dim p As Pt
    Dim arr() As Integer
    ReDim arr(2)
    Dim b As New Box
    Dim change As Sub() = Sub()
        big *= 100000
        d *= 3
        s &= "b"
        flag = Not flag
        p.X += 4
        arr(1) = arr(1) + 10
        b.Size += 2
    End Sub
    change()
    change()
    Print big & " " & d & " " & s & " " & flag & " " & p.X & " " & arr(1) & " " & b.Size
    p.Y = 7
    arr(2) = 3
    b = New Box
    Dim report As Function() As String = Function() p.Y & " " & arr(2) & " " & b.Size
    Print report()
    ReDim arr(4)
    arr(2) = 8
    Print report() & " " & UBound(arr)
End Sub
Run()
```

File: `internal/wasbas/testdata/conformance/fn_closure_kinds.out`
```text
500000000000000 4.5 abb False 8 20 4
7 3 0
7 8 0 4
```

File: `internal/wasbas/testdata/conformance/fn_function_values.bas`
```basic
' fn_function_values: function values compare with Is, default to Nothing and pass ByVal and ByRef like references
Function Choose(goUp As Boolean) As Function(Integer) As Integer
    If goUp Then
        Return Function(v) v + 1
    End If
    Return Function(v) v - 1
End Function
Sub Exchange(ByRef a As Function(Integer) As Integer, ByRef b As Function(Integer) As Integer)
    Dim t As Function(Integer) As Integer = a
    a = b
    b = t
End Sub
Function Safe(f As Function(Integer) As Integer, v As Integer) As Integer
    If f Is Nothing Then Return 0
    Return f(v)
End Function
Dim up As Function(Integer) As Integer = Choose(True)
Dim down As Function(Integer) As Integer = Choose(False)
Print up(10) & " " & down(10)
Dim other As Function(Integer) As Integer = up
Print "alias " & (other Is up) & " " & (other Is down) & " " & (other IsNot down)
Exchange(up, down)
Print "swapped " & up(10) & " " & down(10) & " " & (other Is down)
Print "safe " & Safe(Nothing, 3) & " " & Safe(down, 3)
Dim again As Function(Integer) As Integer = Choose(True)
Print "fresh " & (again Is down) & " " & again(1)
Dim slots(1) As Function(Integer) As Integer
Print "slot " & (slots(0) Is Nothing)
slots(1) = again
Print "slot " & (slots(1) Is again) & " " & Safe(slots(0), 9) & " " & Safe(slots(1), 9)
```

File: `internal/wasbas/testdata/conformance/fn_function_values.out`
```text
11 9
alias True False True
swapped 9 11 True
safe 0 4
fresh False 2
slot True
slot True 0 10
```

File: `internal/wasbas/testdata/conformance/fn_lambda_null_error.bas`
```basic
' fn_lambda_null_error: calling a function value that is Nothing raises error 91 at its statement
' expect-error: 91 @ 14
Function Run(f As Function(Integer) As Integer, v As Integer) As Integer
    Return f(v)
End Function
Dim twice As Function(Integer) As Integer = Function(v As Integer) v * 2
Print "twice " & twice(4) & " " & Run(twice, 5)
Dim later As Function(Integer) As Integer
Print "unset " & (later Is Nothing)
later = twice
Print "same " & (later Is twice) & " " & later(6)
later = Nothing
Print "before"
Print later(1)
Print "after"
```

File: `internal/wasbas/testdata/conformance/fn_lambda_null_error.out`
```text
twice 8 10
unset True
same True 12
before
```

- [ ] **Step 2: Run the new programs and watch them fail**

```bash
go test ./internal/wasbas/conformance -run 'TestConformance/cases/(fn_lambda_|fn_closure_|fn_function_values)' -count=1
```
Expected: FAIL. Every one of the ten cases reports WB9001 from lowering. Typical messages:
- "type Function(Integer) As Integer has no IR form" (`irType` has no `Proc` case yet);
- "expression *ast.LambdaExpr is not lowered".

If Part C also lists lambda Procs in `Program.Procs`, the message may differ, but it is still WB9001.

Sema must accept all ten programs. A WB1xxx or WB2xxx diagnostic here is a Part A, B or C gap: stop and report it rather than change the program. D4's `fn_` programs are not selected by this pattern.

- [ ] **Step 3: Impact analysis of the functions this task edits**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "irType" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "paramTypes" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "lowerProc" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "assignStmtIDs" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "readIn" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "dropTrivial" --direction upstream --repo .
```
Expected: `risk: UNKNOWN` or LOW for each, because the index lacks most WasBas symbols.
- If a report names a symbol outside `internal/wasbas/lower/`, the name matched another package; rely on the grep below.
- On HIGH or CRITICAL for a `lower` symbol, stop and report.

`run`, `results`, `zero`, `load`, `store`, `dim`, `natural`, `call` and `me` also change, but their names are too generic for the index. Treat them like UNKNOWN and confirm the callers with a scoped grep:

```bash
git grep -n -e "\.irType(" -e "\.paramTypes(" -e "\.lowerProc(" -e "\.assignStmtIDs(" -e "fs\.readIn(" -e "fs\.dropTrivial(" -e "l\.run(" -e "fs\.results(" -- internal/wasbas
git grep -n -e "fs\.zero(" -e "fs\.load(" -e "fs\.store(" -e "fs\.dim(" -e "fs\.natural(" -e "fs\.call(" -e "fs\.me(" -- internal/wasbas
```
Expected: every hit is in `internal/wasbas/lower/`, because all of these are unexported. Continue.

- [ ] **Step 4: Create `closures.go`**

File: `internal/wasbas/lower/closures.go`
```go
package lower

import (
	"sort"
	"strconv"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/sema"
	"aurago/internal/wasbas/types"
)

// closureState is the closure lowering of a program (Part 0 P4a-3, P4a-15, P4a-16, §8):
//   - lambdas lists every lambda that lowering emits, in source order, and expr maps each
//     one back to its expression;
//   - caps lists the symbols whose cells the environment of a lambda holds, and me marks
//     the lambdas whose environment also holds Me;
//   - fid is the index of a lambda among the lambdas of its signature;
//   - sigs holds the closure signatures; signature k is sigs[k-1];
//   - env holds the Env_<lambda> class types.
type closureState struct {
	lambdas []*sema.Proc
	expr    map[*sema.Proc]*ast.LambdaExpr
	caps    map[*sema.Proc][]*sema.Symbol
	me      map[*sema.Proc]bool
	fid     map[*sema.Proc]int
	sigs    []*sigGroup
	env     map[*sema.Proc]*ir.HeapType
}

// sigGroup is one closure signature: its lambdas in fid order and its dispatcher $call_<k>.
type sigGroup struct {
	sig     *types.Signature
	lambdas []*sema.Proc
	call    *ir.Func
}

// cellKey is the SSA variable that holds the current cell of a captured symbol.
type cellKey struct{ sym *sema.Symbol }

// closures returns the closure state, creating it on first use.
func (l *lowerer) closures() *closureState {
	if l.clo == nil {
		l.clo = &closureState{
			expr: map[*sema.Proc]*ast.LambdaExpr{},
			caps: map[*sema.Proc][]*sema.Symbol{},
			me:   map[*sema.Proc]bool{},
			fid:  map[*sema.Proc]int{},
			env:  map[*sema.Proc]*ir.HeapType{},
		}
	}
	return l.clo
}

// envRoot is the root environment class Env, which has no fields. Every Env_<lambda> extends
// it, so a closure can hold any environment.
func (l *lowerer) envRoot() *ir.HeapType {
	return l.m.ClassType("Env", nil, nil)
}

// closureHeap is Closure {fid i32, env Ref(Env)}, the IR form of every function value.
func (l *lowerer) closureHeap() *ir.HeapType {
	env := ir.Ref(l.envRoot())
	return l.m.StructType("Closure", []ir.Field{{Name: "fid", Type: ir.I32}, {Name: "env", Type: env}})
}

// cellHeap is Cell_<k> {v}, the cell of a variable of type t. k names the IR type: Cell_i32,
// Cell_i64, Cell_f32, Cell_f64 or Cell_<heap name>.
func (l *lowerer) cellHeap(t types.Type) *ir.HeapType {
	it := l.irType(t)
	name := "Cell_" + it.String()
	if it.Kind == ir.KRef {
		name = "Cell_" + it.Heap.Name
	}
	return l.m.StructType(name, []ir.Field{{Name: "v", Type: it}})
}

// envHeap is Env_<lambda IR name>: one field per captured cell in caps order, then me when the
// environment holds Me.
func (l *lowerer) envHeap(p *sema.Proc) *ir.HeapType {
	c := l.closures()
	if h := c.env[p]; h != nil {
		return h
	}
	var fields []ir.Field
	for _, s := range c.caps[p] {
		fields = append(fields, ir.Field{Name: s.Name, Type: ir.Ref(l.cellHeap(s.Type))})
	}
	if c.me[p] {
		fields = append(fields, ir.Field{Name: "me", Type: l.irType(l.meType(p))})
	}
	h := l.m.ClassType("Env_"+p.IRName(), l.envRoot(), fields)
	c.env[p] = h
	return h
}

// declareLambdas runs once the procedures have IR functions (Part 0 P4a §8.2):
//   - it takes the lambdas of Info.Lambdas whose outermost procedure has an IR function (a
//     lambda of a generic template has none) and sorts them in source order, the clones of
//     one template lambda by IR name;
//   - it decides what each environment holds: the cells of Captures (globals and statics
//     never live in cells) and Me when the lambda or a lambda nested in it uses Me;
//   - it numbers the signatures k = 1, 2, ... in that order and gives each lambda its fid;
//   - it creates one FuncUser per lambda, named Proc.IRName(), with the parameters (env,
//     params...).
func (l *lowerer) declareLambdas() {
	c := l.closures()
	for e, p := range l.info.Lambdas {
		if l.funcs[outerProc(p)] != nil {
			c.expr[p] = e
			c.lambdas = append(c.lambdas, p)
		}
	}
	sort.Slice(c.lambdas, func(i, j int) bool {
		a, b := c.lambdas[i], c.lambdas[j]
		x, y := c.expr[a].Span().Start, c.expr[b].Span().Start
		switch {
		case x.File != y.File:
			return x.File < y.File
		case x.Offset != y.Offset:
			return x.Offset < y.Offset
		}
		return a.IRName() < b.IRName()
	})
	for _, p := range c.lambdas {
		if p.UsesMe || p.Me != nil {
			c.markMe(p)
		}
		for _, s := range p.Captures {
			switch {
			case s.Proc != nil && s == s.Proc.Me:
				c.markMe(p)
			case l.globals[s] == nil && !hasSym(c.caps[p], s):
				c.caps[p] = append(c.caps[p], s)
			}
		}
	}
	// Captures is transitive (change request 7). Forwarding the captures of inner lambdas to
	// the lambdas around them keeps every environment complete even if a record lists only
	// direct uses. Inner lambdas come later in source order, so walk backwards.
	for i := len(c.lambdas) - 1; i >= 0; i-- {
		q := c.lambdas[i]
		for _, s := range c.caps[q] {
			for up := q.Parent; up != nil && up.Role == sema.RoleLambda && s.Proc != up; up = up.Parent {
				if !hasSym(c.caps[up], s) {
					c.caps[up] = append(c.caps[up], s)
				}
			}
		}
	}
	for _, p := range c.lambdas {
		_, g := l.groupOf(p.Sig)
		c.fid[p] = len(g.lambdas)
		g.lambdas = append(g.lambdas, p)
	}
	for _, p := range c.lambdas {
		f := l.m.NewFunc(p.IRName(), ir.FuncUser, l.paramTypes(p), l.resultTypes(p))
		f.Src = l.src(c.expr[p])
		l.funcs[p] = f
	}
}

// outerProc is the procedure around lambda p, through any lambdas in between; it is p itself
// for every other procedure.
func outerProc(p *sema.Proc) *sema.Proc {
	for p.Role == sema.RoleLambda && p.Parent != nil {
		p = p.Parent
	}
	return p
}

// markMe records that the environment of lambda p holds Me, and so do the environments of the
// lambdas around p, which hand it on.
func (c *closureState) markMe(p *sema.Proc) {
	for q := p; q != nil && q.Role == sema.RoleLambda; q = q.Parent {
		c.me[q] = true
	}
}

// meType is the type of Me inside lambda p: the Me of the instance member around it.
func (l *lowerer) meType(p *sema.Proc) types.Type {
	q := outerProc(p)
	if q.Me == nil {
		panic(internalf("lambda %s uses Me outside an instance member", p.IRName()))
	}
	return q.Me.Type
}

func hasSym(list []*sema.Symbol, s *sema.Symbol) bool {
	for _, x := range list {
		if x == s {
			return true
		}
	}
	return false
}

// groupOf returns k and signature k, the closure signature identical to sig, adding it when it
// is new. declareLambdas numbers the lambda signatures first; a signature that only a call site
// uses comes after them and has no lambdas.
func (l *lowerer) groupOf(sig *types.Signature) (int, *sigGroup) {
	c := l.closures()
	for i, g := range c.sigs {
		if types.Identical(g.sig, sig) {
			return i + 1, g
		}
	}
	g := &sigGroup{sig: sig}
	c.sigs = append(c.sigs, g)
	return len(c.sigs), g
}

// lambdaStmt gives a single-line Function lambda its own statement id, in source order right
// after the statement that contains it, so that a runtime error in its expression reports the
// lambda's line. lambdaBody marks it through initIDs.
func (l *lowerer) lambdaStmt(n ast.Node) {
	if e, ok := n.(*ast.LambdaExpr); ok && e.Expr != nil {
		l.initIDs[e] = l.m.AddStmt(l.stmtInfo(e))
	}
}

// closureDispatcher is $call_<k>, the dispatcher of closure signature k (Part 0 P4a-3). It takes
// the closure and the arguments, switches on fid and calls the lambda with that index directly,
// with the environment cast to the lambda's Env_<lambda> type. Every other fid is unreachable;
// the dispatcher of a signature without lambdas consists of that alone.
func (l *lowerer) closureDispatcher(sig *types.Signature) *ir.Func {
	k, g := l.groupOf(sig)
	if g.call != nil {
		return g.call
	}
	params := []ir.Type{ir.Ref(l.closureHeap())}
	for _, p := range sig.Params {
		params = append(params, l.irType(p.Type))
	}
	var results []ir.Type
	if r := sig.Result; r != nil && r.Kind() != types.Void {
		results = append(results, l.irType(r))
	}
	g.call = l.genFunc("$call_"+strconv.Itoa(k), params, results, func(fs *fnState) {
		if len(g.lambdas) == 0 {
			fs.cur().SetUnreachable()
			return
		}
		entry := fs.f.Entry()
		clo, args := entry.Params[0], entry.Params[1:]
		ch := l.closureHeap()
		fid := fs.sget(ch, clo, 0)
		env := fs.sget(ch, clo, 1)
		none := fs.f.NewBlock()
		cases := make([]ir.Edge, len(g.lambdas))
		for i := range cases {
			cases[i] = ir.Edge{To: fs.f.NewBlock()}
		}
		fs.cur().SetSwitch(fid, cases, ir.Edge{To: none})
		for i, p := range g.lambdas {
			fs.start(cases[i].To)
			f := l.funcs[p]
			call := fs.callFunc(f, append([]*ir.Value{fs.refTo(env, f.Params[0].Heap)}, args...)...)
			if len(f.Results) == 0 {
				fs.cur().SetReturn()
			} else {
				fs.cur().SetReturn(call)
			}
		}
		fs.start(none)
		fs.cur().SetUnreachable()
	})
	return g.call
}

// owned reports whether sym lives in a cell that the function being lowered creates: a
// captured local, parameter or result of its own procedure (P4a-15). Globals, statics and Me
// never live in cells.
func (fs *fnState) owned(sym *sema.Symbol) bool {
	p := fs.proc
	return sym.Captured && p != nil && sym.Proc == p && sym != p.Me && fs.l.globals[sym] == nil
}

// inCell reports whether load and store reach sym through its current cell: a captured symbol
// of this procedure, or a capture that the environment of this lambda holds. A lambda that
// reads a variable of another procedure without capturing it is an internal error.
func (fs *fnState) inCell(sym *sema.Symbol) bool {
	if fs.cells[sym] || fs.owned(sym) {
		return true
	}
	if p := fs.proc; p != nil && p.Role == sema.RoleLambda && sym.Proc != nil && sym.Proc != p && fs.l.globals[sym] == nil {
		panic(internalf("lambda %s uses %s without capturing it", p.IRName(), sym.Name))
	}
	return false
}

// useCell makes cell the current cell of sym.
func (fs *fnState) useCell(sym *sema.Symbol, cell *ir.Value) {
	if fs.cells == nil {
		fs.cells = map[*sema.Symbol]bool{}
	}
	fs.cells[sym] = true
	fs.writeVar(cellKey{sym}, cell)
}

// newCell allocates a cell for a variable of type t that holds v.
func (fs *fnState) newCell(t types.Type, v *ir.Value) *ir.Value {
	h := fs.l.cellHeap(t)
	return fs.dop(ir.OpStructNew, ir.Ref(h), h, v)
}

// cellLoad reads sym from its current cell.
func (fs *fnState) cellLoad(sym *sema.Symbol) *ir.Value {
	return fs.sget(fs.l.cellHeap(sym.Type), fs.readVar(cellKey{sym}), 0)
}

// cellStore writes v into the current cell of sym.
func (fs *fnState) cellStore(sym *sema.Symbol, v *ir.Value) {
	fs.sset(fs.l.cellHeap(sym.Type), fs.readVar(cellKey{sym}), 0, v)
}

// dimCell gives a captured local a new cell each time its Dim runs, so the lambdas made in one
// loop pass keep that pass's variable (P4a-15). It does nothing for any other variable.
func (fs *fnState) dimCell(sym *sema.Symbol) {
	if fs.owned(sym) {
		fs.useCell(sym, fs.newCell(sym.Type, fs.zero(sym.Type)))
	}
}

// keyIR is the IR type of SSA variable key: Ref(Cell_...) for a cell, else the IR form of its
// BASIC type.
func (fs *fnState) keyIR(key any) ir.Type {
	if c, ok := key.(cellKey); ok {
		return ir.Ref(fs.l.cellHeap(c.sym.Type))
	}
	return fs.l.irType(fs.varType(key))
}

// keyZero is the value of SSA variable key on a path that never wrote it: the default value at
// entry, or for a cell a new cell at entry holding the default value. That cell is the
// variable's cell while no Dim of it has run.
func (fs *fnState) keyZero(key any) *ir.Value {
	if c, ok := key.(cellKey); ok {
		t := c.sym.Type
		return fs.atEntry(func() *ir.Value { return fs.newCell(t, fs.zero(t)) })
	}
	return fs.zeroAtEntry(fs.varType(key))
}

// envPrologue reads the environment parameter of a lambda. Each captured cell becomes the
// current cell of its symbol, and a held Me becomes the lambda's Me.
func (fs *fnState) envPrologue(env *ir.Value) {
	l, p := fs.l, fs.proc
	c := l.closures()
	if len(c.caps[p]) == 0 && !c.me[p] {
		return
	}
	h := l.envHeap(p)
	for i, s := range c.caps[p] {
		fs.useCell(s, fs.sget(h, env, i))
	}
	if c.me[p] {
		fs.envMe = fs.sget(h, env, len(c.caps[p]))
		fs.meType = l.meType(p)
	}
}

// cellPrologue moves each captured parameter into a new cell holding its incoming value. It
// runs after copyInParams, so the cell of a TYPE parameter holds the copy. Locals and the
// result get their cells from their Dim or, on a path without one, at entry (keyZero).
func (fs *fnState) cellPrologue() {
	if fs.proc == nil {
		return
	}
	for _, s := range fs.proc.Params {
		if fs.owned(s) {
			fs.useCell(s, fs.newCell(s.Type, fs.readVar(s)))
		}
	}
}

// closure lowers a lambda expression to struct.new Closure(fid, env) (Part 0 P4a §8.2). The
// environment holds the creator's current cell of every captured symbol and Me when needed; a
// lambda that needs neither gets a null environment.
func (fs *fnState) closure(e *ast.LambdaExpr) (*ir.Value, types.Type) {
	l := fs.l
	p := l.info.Lambdas[e]
	if p == nil || l.funcs[p] == nil {
		panic(internalf("lambda at line %d has no IR function", e.Span().Start.Line))
	}
	c := l.closures()
	root := l.envRoot()
	var env *ir.Value
	if len(c.caps[p]) == 0 && !c.me[p] {
		env = fs.dop(ir.OpConstNull, ir.Ref(root), root)
	} else {
		h := l.envHeap(p)
		var vals []*ir.Value
		for _, s := range c.caps[p] {
			if !fs.inCell(s) {
				panic(internalf("%s captures %s, which has no cell in %s", p.IRName(), s.Name, fs.f.Name))
			}
			vals = append(vals, fs.readVar(cellKey{s}))
		}
		if c.me[p] {
			me, t := fs.me()
			vals = append(vals, fs.convert(me, t, l.meType(p)))
		}
		env = fs.refTo(fs.dop(ir.OpStructNew, ir.Ref(h), h, vals...), root)
	}
	ch := l.closureHeap()
	return fs.dop(ir.OpStructNew, ir.Ref(ch), ch, fs.i32(int64(c.fid[p])), env), p.Sig
}

// lambdaBody lowers the body of a lambda: the statements of a multi-line lambda or of a
// single-line Sub, or the expression of a single-line Function, which is stored in the result
// like a Return under the lambda's own statement id.
func (fs *fnState) lambdaBody() {
	l := fs.l
	e := l.closures().expr[fs.proc]
	if e.Expr == nil {
		fs.stmts(e.Body)
		return
	}
	if _, ok := l.initIDs[e]; !ok {
		// A lambda in a generic instance is a clone that assignStmtIDs never visited.
		l.initIDs[e] = l.m.AddStmt(l.stmtInfo(e))
	}
	fs.markInit(e)
	res := fs.proc.Result
	if res == nil {
		panic(internalf("lambda %s has no result", fs.proc.IRName()))
	}
	v, t := fs.exprT(e.Expr)
	if res.Type.Kind() == types.Struct {
		fs.assignStruct(fs.symLval(res), v)
		return
	}
	fs.store(res, fs.convert(v, t, res.Type))
}

// closureCall lowers a call of a function value (CallClosure). The value is evaluated and
// checked for Nothing first (error 91, P4a-16), like the receiver of a member call. Then come
// the arguments in parameter order and the call of $call_<k>. Lambda parameters are ByVal, so
// nothing is copied back.
func (fs *fnState) closureCall(c *sema.Call) (*ir.Value, types.Type) {
	clo, t := fs.object(c.Recv)
	sig, ok := t.(*types.Signature)
	if !ok {
		panic(internalf("call of a %s value", t))
	}
	args := []*ir.Value{clo}
	for i, p := range sig.Params {
		if i >= len(c.Args) || c.Args[i] == nil {
			panic(internalf("argument %d of a closure call is missing", i+1))
		}
		v, at := fs.exprT(c.Args[i])
		args = append(args, fs.convert(v, at, p.Type))
	}
	call := fs.callFunc(fs.l.closureDispatcher(sig), args...)
	if sig.Result == nil || sig.Result.Kind() == types.Void {
		return nil, types.TVoid
	}
	return call, sig.Result
}
```

- [ ] **Step 5: `lower.go`: the closure state, lambda functions, statement ids, function types and the lambda prologue**

Edit: `internal/wasbas/lower/lower.go`
Old:
```go
	gen      map[string]*ir.Func
	dispatch map[dispatchKey]*ir.Func
```
New:
```go
	gen      map[string]*ir.Func
	dispatch map[dispatchKey]*ir.Func
	clo      *closureState
```

Edit: `internal/wasbas/lower/lower.go`
Old:
```go
		f := l.m.NewFunc(p.IRName(), ir.FuncUser, l.paramTypes(p), l.resultTypes(p))
		f.Src = l.src(p.Decl)
		l.funcs[p] = f
	}
	if l.cancelled() {
		return
	}
	l.lowerProc(l.prog.Main, main)
	for _, p := range l.prog.Procs {
		if l.cancelled() {
			return
		}
		l.lowerProc(p, l.funcs[p])
	}
```
New:
```go
		// Lambdas come from Info.Lambdas (declareLambdas), whether or not Procs lists them.
		if p.Role == sema.RoleLambda {
			continue
		}
		f := l.m.NewFunc(p.IRName(), ir.FuncUser, l.paramTypes(p), l.resultTypes(p))
		f.Src = l.src(p.Decl)
		l.funcs[p] = f
	}
	l.declareLambdas()
	if l.cancelled() {
		return
	}
	l.lowerProc(l.prog.Main, main)
	for _, p := range l.prog.Procs {
		if l.cancelled() {
			return
		}
		if p.Role != sema.RoleLambda {
			l.lowerProc(p, l.funcs[p])
		}
	}
	for _, p := range l.closures().lambdas {
		if l.cancelled() {
			return
		}
		l.lowerProc(p, l.funcs[p])
	}
```

Edit: `internal/wasbas/lower/lower.go`
Old:
```go
		s, ok := n.(ast.Stmt)
		if !ok {
			return true
		}
```
New:
```go
		s, ok := n.(ast.Stmt)
		if !ok {
			l.lambdaStmt(n)
			return true
		}
```

Edit: `internal/wasbas/lower/lower.go`
Old:
```go
	case types.Interface, types.Nothing:
		return ir.Ref(l.objectHeap())
	}
	panic(internalf("type %s has no IR form", t))
```
New:
```go
	case types.Interface, types.Nothing:
		return ir.Ref(l.objectHeap())
	case types.Proc:
		return ir.Ref(l.closureHeap())
	}
	panic(internalf("type %s has no IR form", t))
```

Edit: `internal/wasbas/lower/lower.go`
Old:
```go
	var ts []ir.Type
	if p.Me != nil {
		ts = append(ts, l.irType(p.Me.Type))
	}
```
New:
```go
	var ts []ir.Type
	switch {
	case p.Role == sema.RoleLambda:
		ts = append(ts, ir.Ref(l.envHeap(p)))
	case p.Me != nil:
		ts = append(ts, l.irType(p.Me.Type))
	}
```

Edit: `internal/wasbas/lower/lower.go`
Old:
```go
	params := entry.Params
	if p.Me != nil {
		fs.writeVar(p.Me, params[0])
		params = params[1:]
	}
	for i, s := range p.Params {
		fs.writeVar(s, params[i])
	}
	if f.Kind == ir.FuncMain {
		fs.mainPrologue()
	}
	fs.copyInParams()
	fs.exit = f.NewBlock()
	fs.memberPrologue()
	fs.stmts(p.Body)
```
New:
```go
	params := entry.Params
	switch {
	case p.Role == sema.RoleLambda:
		fs.envPrologue(params[0])
		params = params[1:]
	case p.Me != nil:
		fs.writeVar(p.Me, params[0])
		params = params[1:]
	}
	for i, s := range p.Params {
		fs.writeVar(s, params[i])
	}
	if f.Kind == ir.FuncMain {
		fs.mainPrologue()
	}
	fs.copyInParams()
	fs.cellPrologue()
	fs.exit = f.NewBlock()
	fs.memberPrologue()
	if p.Role == sema.RoleLambda {
		fs.lambdaBody()
	} else {
		fs.stmts(p.Body)
	}
```

Edit: `internal/wasbas/lower/lower.go`
Old:
```go
	if fs.proc.Result != nil {
		out = append(out, fs.readVar(fs.proc.Result))
	}
```
New:
```go
	if fs.proc.Result != nil {
		out = append(out, fs.load(fs.proc.Result))
	}
```

`clo` has three characters, so gofmt keeps the column of the field block (`dispatch` and `usesData` set it). For a result, `load` is `readVar` unless the result is captured, so the P3 sequence is unchanged.

- [ ] **Step 6: `ssa.go`: cell state, cell variables in `readIn`, and Nothing for function types**

Edit: `internal/wasbas/lower/ssa.go`
Old:
```go
	prologue int

	flow flowState
}
```
New:
```go
	prologue int

	flow flowState

	// Closures (D5): the symbols whose current cell is the SSA variable cellKey{sym}, and Me
	// inside a lambda with its type.
	cells  map[*sema.Symbol]bool
	envMe  *ir.Value
	meType types.Type
}
```

Edit: `internal/wasbas/lower/ssa.go`
Old:
```go
	case !fs.sealed[b]:
		v = b.AddParam(fs.l.irType(fs.varType(key)))
		fs.incomplete[b] = append(fs.incomplete[b], phiReq{key, v})
	case len(preds) == 0:
		v = fs.zeroAtEntry(fs.varType(key))
	case len(preds) == 1:
		v = fs.readIn(preds[0], key)
	default:
		v = b.AddParam(fs.l.irType(fs.varType(key)))
```
New:
```go
	case !fs.sealed[b]:
		v = b.AddParam(fs.keyIR(key))
		fs.incomplete[b] = append(fs.incomplete[b], phiReq{key, v})
	case len(preds) == 0:
		v = fs.keyZero(key)
	case len(preds) == 1:
		v = fs.readIn(preds[0], key)
	default:
		v = b.AddParam(fs.keyIR(key))
```

Edit: `internal/wasbas/lower/ssa.go`
Old:
```go
	if same == nil {
		same = fs.zeroAtEntry(fs.varType(key))
	}
```
New:
```go
	if same == nil {
		same = fs.keyZero(key)
	}
```

Edit: `internal/wasbas/lower/ssa.go`
Old:
```go
	case types.Class, types.Interface, types.Nothing:
		return fs.null(t)
```
New:
```go
	case types.Class, types.Interface, types.Nothing, types.Proc:
		return fs.null(t)
```

For every key except `cellKey`, `keyIR` and `keyZero` return exactly what `readIn` and `dropTrivial` computed before.

- [ ] **Step 7: `stmt.go`: `load`, `store` and `Dim` through cells**

Edit: `internal/wasbas/lower/stmt.go`
Old:
```go
	return fs.readVar(sym)
}
```
New:
```go
	if fs.inCell(sym) {
		return fs.cellLoad(sym)
	}
	return fs.readVar(sym)
}
```

Edit: `internal/wasbas/lower/stmt.go`
Old:
```go
	fs.writeVar(sym, v)
}
```
New:
```go
	if fs.inCell(sym) {
		fs.cellStore(sym, v)
		return
	}
	fs.writeVar(sym, v)
}
```

Edit: `internal/wasbas/lower/stmt.go`
Old:
```go
		if sym.Storage == sema.StorageStatic {
			continue
		}
		switch {
```
New:
```go
		if sym.Storage == sema.StorageStatic {
			continue
		}
		fs.dimCell(sym)
		switch {
```

Every write a `Dim` makes after `dimCell` goes through `store`, so it lands in the new cell. That covers the array, TYPE, initializer and default branches.

- [ ] **Step 8: `expr.go` and `refs.go`: lambda expressions, closure calls and Me in a lambda**

Edit: `internal/wasbas/lower/expr.go`
Old:
```go
	case *ast.ArrayLit:
		return fs.arrayLit(e)
```
New:
```go
	case *ast.ArrayLit:
		return fs.arrayLit(e)
	case *ast.LambdaExpr:
		return fs.closure(e)
```

Edit: `internal/wasbas/lower/expr.go`
Old:
```go
	case sema.CallCtor:
		return fs.ctorCall(c)
	}
	return fs.builtinCall(c)
```
New:
```go
	case sema.CallCtor:
		return fs.ctorCall(c)
	case sema.CallClosure:
		return fs.closureCall(c)
	}
	return fs.builtinCall(c)
```

Edit: `internal/wasbas/lower/refs.go`
Old:
```go
// me returns the current object and its type, the owner class or TYPE. D5 reads it from the
// environment inside a lambda.
func (fs *fnState) me() (*ir.Value, types.Type) {
	if fs.proc == nil || fs.proc.Me == nil {
```
New:
```go
// me returns the current object and its type, the owner class or TYPE. Inside a lambda it is
// the Me that the environment holds (envPrologue).
func (fs *fnState) me() (*ir.Value, types.Type) {
	if fs.envMe != nil {
		return fs.envMe, fs.meType
	}
	if fs.proc == nil || fs.proc.Me == nil {
```

A closure call reaches `call` from three places:
- `natural`'s `CallExpr` case (an expression or an `ExprStmt`);
- `callStmt` (a `CallStmt` such as `later()`);
- `ident`.

Implicit member accesses and calls inside a lambda (`balance`, `Owner`) reach `me()` through D2's `memberRefLval` and `receiver`.

- [ ] **Step 9: Build and run the new programs**

```bash
go build ./internal/wasbas/...
go test ./internal/wasbas/conformance -run 'TestConformance/cases/(fn_lambda_|fn_closure_|fn_function_values)' -count=1 -v
```
Expected: the build succeeds and the test ends with `ok`. There is one `--- PASS: TestConformance/cases/<name>` line for each of the ten programs. Each case ran at L0, L1, L2-IDE chaos 1–3 and L2-Release, and was built for the three profiles.

If a case fails, check these first:
- **WB9001 "… captures X, which has no cell in …" or "lambda … uses X without capturing it".** `Proc.Captures` or `Symbol.Captured` misses X. That is a Part C record gap: report it and do not patch lowering around it.
- **`fn_closure_loop` prints `fresh 20 20 20`.** `dimCell` did not run for `k`. Check that `k` has `Captured` and `Proc` set to `Run`.
- **`fn_closure_me` stops with "Me outside an instance member".** A lambda reached `me()` without an environment `me`. Check `UsesMe` on the inner lambda of `Chain`.
- **A case that fails only at L2.** This usually means a value live across a suspension inside a lambda or a dispatcher. Inspect the function with `ir.Print` at L2 before changing `resume`.

- [ ] **Step 10: Prove that nothing else changed**

```bash
go test ./internal/wasbas/lower/ ./internal/wasbas/resume/ ./internal/wasbas/codegen/ ./internal/wasbas/opt/ ./internal/wasbas/interp/ ./internal/wasbas/compiler/ -count=1
go test ./internal/wasbas/conformance ./internal/wasbas/format/ -count=1
git status --short -- internal/wasbas/testdata/ir internal/wasbas/testdata/l2
```
Expected:
- **First two commands:** `ok` for every package.
  - The IR goldens (`byref`, `classes`, `fold`, `hello`, `loop`) are unchanged, and so are the L2 resume, chaos and debug-map goldens.
  - All earlier conformance programs pass, including the `cls_`, `fn_` and `gen_` cases of D2–D4.
  - `TestCorpusLint` and `TestFormatCorpus` accept the ten new programs. If `TestFormatCorpus` fails on one of them, the formatter (Part A) has a gap with multi-line lambdas: stop and report it. D does not edit `format`.
- **`git status`:** no output. No golden file was written or changed.

- [ ] **Step 11: Vet and format**

```bash
go vet ./internal/wasbas/lower/
gofmt -l internal/wasbas/lower
wc -l internal/wasbas/lower/closures.go internal/wasbas/lower/lower.go internal/wasbas/lower/ssa.go internal/wasbas/lower/stmt.go internal/wasbas/lower/expr.go internal/wasbas/lower/refs.go
```
Expected:
- `go vet` prints nothing.
- `gofmt -l` prints nothing. Keep gofmt's form of the doc-comment lists in `closureState` and `declareLambdas`, and of the aligned keys in `closures`.
- Every file has at most 800 lines (closures.go about 400).

- [ ] **Step 12: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): lambdas and closures with cells, environments and call dispatchers (P4a D5)" -- internal/wasbas/lower/closures.go internal/wasbas/lower/lower.go internal/wasbas/lower/ssa.go internal/wasbas/lower/stmt.go internal/wasbas/lower/expr.go internal/wasbas/lower/refs.go internal/wasbas/testdata/conformance/fn_lambda_basic.bas internal/wasbas/testdata/conformance/fn_lambda_basic.out internal/wasbas/testdata/conformance/fn_closure_counter.bas internal/wasbas/testdata/conformance/fn_closure_counter.out internal/wasbas/testdata/conformance/fn_closure_loop.bas internal/wasbas/testdata/conformance/fn_closure_loop.out internal/wasbas/testdata/conformance/fn_closure_nested.bas internal/wasbas/testdata/conformance/fn_closure_nested.out internal/wasbas/testdata/conformance/fn_closure_me.bas internal/wasbas/testdata/conformance/fn_closure_me.out internal/wasbas/testdata/conformance/fn_lambda_multiline.bas internal/wasbas/testdata/conformance/fn_lambda_multiline.out internal/wasbas/testdata/conformance/fn_lambda_types.bas internal/wasbas/testdata/conformance/fn_lambda_types.out internal/wasbas/testdata/conformance/fn_closure_kinds.bas internal/wasbas/testdata/conformance/fn_closure_kinds.out internal/wasbas/testdata/conformance/fn_function_values.bas internal/wasbas/testdata/conformance/fn_function_values.out internal/wasbas/testdata/conformance/fn_lambda_null_error.bas internal/wasbas/testdata/conformance/fn_lambda_null_error.out
```
Expected:
- **`detect-changes`:** lists only the edited lowering symbols and the new files. If the result is `partial: true` or `truncated: true`, run it again.
- **Commit:** one commit containing the 26 paths above. The message has no `$`, so bash does not expand it.

**For later tasks:**
- **D6 (generics, intrinsics, prelude).**
  - Lambdas inside generic instances are clones that share the template's spans. `declareLambdas` orders them by IR name. `lambdaBody` gives a cloned single-line Function lambda its statement id lazily. The statements of cloned bodies still need ids from D6.
  - `groupOf` compares signatures with `types.Identical`, so an instance's function types share dispatchers with identical user signatures.
  - `__Equals` on function values compares with `ref.eq`, as `isExpr` does.
- **Part E (exceptions).**
  - A closure call checks `Nothing` through `fs.object` → `fs.checkNull`, and calls `$call_<k>` through `fs.callFunc`.
  - Lambdas are lowered by `lowerProc`, so the unwind exit next to `fs.exit` covers them.
  - `$call_<k>` calls user code, so it may throw.

### Task D6: Generic instances, prelude intrinsics, `$eq_<T>` and `$hash_str`

**What this task does.** D6 lowers three things:
- generic instances (Part 0 P4a-9, and §8.2's "Generic instances are ordinary classes and procs");
- the prelude intrinsics `__Equals`, `__Hash` and `__Raise` (§7.3);
- the generated functions `$eq_<T>` and `$hash_str` (change request 6).

It also adds the twelve `gen_` programs, which exercise the §7.2 prelude API: List, Map, Set, Queue, Stack, Vec2 and Vec3. D6 needs Part C's generics and intrinsics tasks (C3, C4), so it runs in batch 4 after D5.

**Records used** (change request 7, Part B, and Part C change requests 2, 10 and 11). Part C's D6 record check in C-03.md confirms each of them.
- **Generic instances:**
  - A class instance is an ordinary `ClassType` in `Program.Classes` and `Program.ClassInfo`. `TypeArgs` is set, and the name is like `List(Of Integer)`.
  - Its `ClassInfo.Decl` is the instance's clone of the template `ClassDecl`. `ast.Clone` keeps the spans.
  - Its member procedures are in `Program.Procs`.
  - A procedure instance is a `RoleModule` Proc named like `Pick(Of Integer)`, also in `Program.Procs`. Its `Body` holds cloned statements, which no file reaches.
- **Templates:**
  - A template has no `ClassDecls` entry and no `Proc`.
  - A user template's `ClassDecl` stays in `Main.Body`. Prelude template `ClassDecl`s are left out of it.
  - D2's `classDecl` returns early when it finds no entry, so a template lowers to nothing.
- **Shared members of generic classes (Part C change request 10):**
  - A Shared initializer in a generic class is WB4001, so no instance's `ClassInfo.Shared` has an entry.
  - A Shared field without an initializer has one symbol per instance in `Program.Shared`. It starts at its zero value.
  - D2's `declareShared` already gives each of these symbols a global.
- **Generic call forms (Part C change request 11):**
  - Every generic procedure call has an argument list. It is an ordinary `CallUser` whose `Proc` is the instance.
  - There are no generic methods.
  - A class template is always named with `(Of …)`.
- **Intrinsic calls:** `Info.Calls[n] = Call{Kind: CallIntrinsic, Args, Result}`. The node `n` is one of these:
  - a `CallExpr` whose `Fun` is the identifier `__Equals`, `__Hash` or `__Raise` (case-insensitive);
  - a `CallStmt` with that `Name`.

  The arguments are in parameter order:
  - `__Equals`: both arguments have the first one's type, which is `T` in the prelude;
  - `__Hash`: one argument of type `T`;
  - `__Raise`: one Integer.
- **`Operator =` of a TYPE:** found through `types.Operators(st, "=", false)` and `Program.Members[m].Proc`. Vec2 and Vec3 declare one in C1's `vec.bas`.
- **Prelude files:**
  - They follow the user files in `Result.Files`, so `Files[0]` stays the entry file and a prelude statement's file index is its IR file index.
  - `sema.CheckSource` runs the prelude scan.

**Design:**
- **Generic instances need almost no new code.**
  - `run` already makes an IR function for every `Proc` in `Program.Procs`.
  - `declareClasses` already makes a class type for every `ClassType`.
  - D5's `declareLambdas` already skips template lambdas and orders cloned lambdas by IR name.
  - Instance names such as `C_Box(Of Integer)` and `@collections.List(Of Integer).Add` contain spaces and brackets. They appear only in the IR printer, the name section and the debug map, which accept any text.
  - Templates are never lowered. The file walk still numbers their statements, but those ids are never marked.
- **Shared fields of generic classes.** They need nothing from D6. Each instance's Shared field is its own zero-initialized global (D2), and C change request 10 rules out initializers. `classDecl` keeps D2's early return for templates.
- **Statement ids for clones (`numberClones`).** A clone is in no file, so `assignStmtIDs` never reached it. Without ids, a runtime error inside an instance would report a stale statement. That includes the `__Raise` of a prelude collection, which is itself an instance.
  - `assignStmtIDs` now takes any root node and skips nodes that already have an id (`numbered`).
  - After the files, `numberClones` walks each `ClassInfo.Decl` in `Program.Classes` order. That covers member bodies, field initializers (the init procedure of an instance) and lambdas.
  - It then walks each `Proc.Body` in `Program.Procs` order, which covers the generic procedure instances.
  - Every file node already has its id. So a program without generics gets no new id, and the file ids stay dense and in source order.
- **Recognising intrinsic calls.** The `Call` record holds no name. On first use, `intrinsicName` indexes every `CallIntrinsic` of `Info.Calls` by the callee identifier of its node. `call` hands `CallIntrinsic` to `preludeIntrinsic`. That is a new name: `fs.intrinsic` is the existing lowering of builtin intrinsics.
- **`__Equals(a, b)`** returns a Boolean (-1/0):
  - numbers, Boolean and String compare through `fs.compare` with `=`;
  - enums compare their values with `i32.eq`;
  - class, interface and function values compare with `ref.eq`, like `Is`. Arrays compare by reference too, matching §7.3's "dynamic arrays by reference";
  - a TYPE uses its own `Operator =(a As T, b As T) As Boolean` when it declares one. That operator is user code, so it goes through `callFunc` and may raise. Otherwise a TYPE uses `$eq_<T>`.
- **`$eq_<T>(a, b)`** is a `FuncGen`. It compares the fields one by one:
  - a fixed-array field (`Field.Dims`) element by element;
  - a dynamic-array field by reference;
  - a nested TYPE through its own `$eq_`, recursively, never through a user operator. That is how D reads §7.3's "nested TYPEs recursively", and it keeps `$eq_` free of user code.

  The first unequal field returns 0. `$eq_<T>` never raises, so it is called through `genCall` rather than `callFunc`, and Part E attaches no unwind check.
- **`__Hash(x)`** returns an Integer:
  - Integer, Boolean and enums hash to the value itself.
  - Long folds its halves: the low half xor the high half (`wrap`, `shr_u 32`, `xor`).
  - Single and Double hash their bits (`OpBits`), and Double is then folded like a Long. A `select` first maps `-0` to `+0`, because `=` treats the two as equal and a Map must find either.
  - String goes through `$hash_str`.
- **`$hash_str(s)`** is a `FuncGen` that computes FNV-1a over the UTF-16 units, read with `data.len` and `data.get` on `$str`.
  - It starts at 2166136261 (stored as the i32 -2128831035).
  - For each unit it computes `h = (h xor unit) * 16777619` in wrapping i32 arithmetic.

  It is pure IR, so every engine gives the same value. It never raises.
- **`__Raise(n)`** is `fs.raise(n)` at the current statement, which is the prelude statement that calls it. Part E's hook turns it into a catchable RuntimeError.
- **Unchanged for old programs.** Without generics and the prelude:
  - `numberClones` adds no id;
  - `CallIntrinsic` never occurs;
  - `intr` stays nil.

  P3 programs and the D2–D5 programs give byte-identical IR.

**Files:**
- Create: `internal/wasbas/lower/intrinsics.go` (clone numbering, intrinsics, `$eq_<T>`, `$hash_str`).
- Create: `internal/wasbas/lower/intrinsics_test.go`.
- Modify `internal/wasbas/lower/lower.go`: field `intr`; `run`; `assignStmtIDs`.
- Modify `internal/wasbas/lower/expr.go`: `call`.
- Test: create these programs under `internal/wasbas/testdata/conformance/`, each a `.bas` plus a `.out`: `gen_class_box`, `gen_function_infer`, `gen_pair_nested`, `gen_list_basics`, `gen_list_sort_filter`, `gen_list_values`, `gen_map_strings`, `gen_map_key_kinds`, `gen_set_queue_stack`, `gen_vec_ops`, `gen_generic_lambdas`, `gen_instance_error`.

These files are not edited: `classes.go`, `closures.go`, `members.go`, `refs.go`, `dispatch.go`, `casts.go`, `calls.go`, `structs.go`, `arrays.go`, `literals.go`, `foreach.go`, `ssa.go` and `stmt.go`.

- [ ] **Step 1: Write the conformance programs**

Every `.out` file ends with a newline, and every `Print` concatenates with `&`.

**Names.** The programs never use these as names:
- builtins (`Max`, `Left`, `Line`, `Log`, `Second`, …) and keywords, including the P4a reserved words;
- for a module variable: a name that is, compared case-insensitively, also a class or a field that a method reads.

The prelude names `List`, `Map`, `Set`, `Queue`, `Stack`, `Vec2` and `Vec3` are used on purpose. No program declares its own type with one of these names.

**Part C's generic rules** (change requests 10 and 11):
- Every generic procedure call has an argument list. A generic Sub is called as a statement in the form `Exchange p, q`.
- Every class template is named with `(Of …)`.
- Template names are unique in their module.
- There are no generic method calls, no `Box(Of Integer)(1)` value forms and no Shared initializers in a generic class.
- Generic procedures whose parameters are `List(Of T)` are called with explicit `(Of …)`, because type arguments are inferred only from parameters of type `T` or `T()`.

**Other rules:**
- No generic class is instantiated with a type argument that one of its members cannot handle, because every member of an instance is checked.
- No printed value is a negative zero.

**Prelude API.** The collection calls follow Part 0 §7.2 exactly: C-04.md was not available while this task was written. The `Vec2` and `Vec3` calls follow C1's `vec.bas`. The programs that use the prelude are the coverage for row C4.

File: `internal/wasbas/testdata/conformance/gen_class_box.bas`
```basic
' gen_class_box: each type argument gives an ordinary class with its own members and its own Shared field
Class Box(Of T)
    Public Shared Made As Integer
    Private held As T
    Sub New(v As T)
        held = v
        Made += 1
    End Sub
    Public Property Content As T
        Get
            Return held
        End Get
        Set(value As T)
            held = value
        End Set
    End Property
    Function Describe() As String
        Return "[" & held & "] made " & Made
    End Function
    Function Copied(other As Box(Of T)) As Box(Of T)
        Return New Box(Of T)(other.Content)
    End Function
End Class
Dim bi As Box(Of Integer) = New Box(Of Integer)(7)
Dim bs As New Box(Of String)("seven")
Dim bd As Box(Of Double) = New Box(Of Double)(0.5)
Print bi.Describe()
Print bs.Describe()
Print bd.Describe()
bi.Content = bi.Content * 6
bs.Content &= "!"
bd.Content += 2
Print bi.Content & " " & bs.Content & " " & bd.Content
Dim bi2 As Box(Of Integer) = bi.Copied(New Box(Of Integer)(9))
Print bi2.Describe() & " / " & bs.Describe()
Print "shared " & bi.Made & " " & bs.Made & " " & bd.Made
```

File: `internal/wasbas/testdata/conformance/gen_class_box.out`
```text
[7] made 1
[seven] made 1
[0.5] made 1
42 seven! 2.5
[9] made 3 / [seven!] made 1
shared 3 1 1
```

File: `internal/wasbas/testdata/conformance/gen_function_infer.bas`
```basic
' gen_function_infer: generic functions and subs with inferred and explicit type arguments and T() parameters
Function Larger(Of T)(a As T, b As T) As T
    If a > b Then Return a
    Return b
End Function
Sub Exchange(Of T)(ByRef a As T, ByRef b As T)
    Dim tmp As T = a
    a = b
    b = tmp
End Sub
Function FirstOf(Of T)(xs() As T) As T
    Return xs(LBound(xs))
End Function
Function CountIf(Of T)(xs() As T, probe As T) As Integer
    Dim n As Integer
    For Each x As T In xs
        If x = probe Then n += 1
    Next
    Return n
End Function
Print Larger(3, 9) & " " & Larger("pear", "apple") & " " & Larger(2.5, 1)
Print Larger(Of Double)(3, 5) / 2 & " " & Larger(Of Long)(7, 2147483647) + 1
Dim p As Integer = 1, q As Integer = 2
Exchange p, q
Print p & " " & q
Dim s1 As String = "left", s2 As String = "right"
Exchange s1, s2
Print s1 & " " & s2
Dim words() As String = {"x", "y", "x", "z", "x"}
Dim nums() As Integer = {4, 8, 4}
Print FirstOf(words) & " " & FirstOf(nums) & " " & CountIf(words, "x") & " " & CountIf(nums, 4)
Print "doubles " & CountIf(Of Double)({0.5, 1.5, 0.5}, 0.5)
```

File: `internal/wasbas/testdata/conformance/gen_function_infer.out`
```text
9 pear 2.5
2.5 2147483648
2 1
right left
x 4 3 2
doubles 2
```

File: `internal/wasbas/testdata/conformance/gen_pair_nested.bas`
```basic
' gen_pair_nested: two type parameters, a generic class that refers to itself and generic classes inside generic classes
Class Pair(Of A, B)
    Public First As A
    Public Second As B
    Sub New(x As A, y As B)
        First = x
        Second = y
    End Sub
    Function Flip() As Pair(Of B, A)
        Return New Pair(Of B, A)(Second, First)
    End Function
    Function Text() As String
        Return "(" & First & ", " & Second & ")"
    End Function
End Class
Class Chain(Of T)
    Public Head As T
    Public Rest As Chain(Of T)
    Sub New(h As T, r As Chain(Of T))
        Head = h
        Rest = r
    End Sub
    Function Size() As Integer
        If Rest Is Nothing Then Return 1
        Return 1 + Rest.Size()
    End Function
End Class
Class Twin(Of T)
    Public Both As Pair(Of T, T)
    Sub New(v As T)
        Both = New Pair(Of T, T)(v, v)
    End Sub
End Class
Dim p As New Pair(Of Integer, String)(1, "one")
Dim f As Pair(Of String, Integer) = p.Flip()
Print p.Text() & " " & f.Text() & " " & f.Flip().Flip().Text()
Dim tw As New Twin(Of Double)(1.25)
tw.Both.Second *= 4
Print tw.Both.Text()
Dim c As Chain(Of String) = Nothing
Dim w As Integer
For w = 1 To 4
    c = New Chain(Of String)("w" & w, c)
Next
Print c.Head & " " & c.Rest.Head & " size " & c.Size()
Dim cc As New Chain(Of Chain(Of String))(c, Nothing)
Print cc.Head.Rest.Rest.Head & " " & cc.Size() & " " & cc.Head.Size()
Dim ps(2) As Pair(Of Integer, Integer)
Dim i As Integer
For i = 0 To 2
    ps(i) = New Pair(Of Integer, Integer)(i, i * i)
Next
For Each e As Pair(Of Integer, Integer) In ps
    Print e.Text();
Next
Print
```

File: `internal/wasbas/testdata/conformance/gen_pair_nested.out`
```text
(1, one) (one, 1) (one, 1)
(1.25, 5)
w4 w3 size 4
w2 1 4
(0, 0)(1, 1)(2, 4)
```

File: `internal/wasbas/testdata/conformance/gen_list_basics.bas`
```basic
' gen_list_basics: List(Of T) adds, inserts, removes, searches, converts and walks in insertion order
Dim nums As New List(Of Integer)
Print "empty " & nums.Count
Dim k As Integer
For k = 1 To 5
    nums.Add(k * 10)
Next
nums.Insert(0, 5)
nums.Insert(nums.Count, 99)
nums.Insert(3, 25)
Print "count " & nums.Count & " first " & nums(0) & " last " & nums(nums.Count - 1)
Print "items";
For Each v As Integer In nums
    Print " " & v;
Next
Print
nums(1) = 11
nums(2) += 1
nums.RemoveAt(4)
Print nums.Contains(40) & " " & nums.Contains(30) & " " & nums.IndexOf(25) & " " & nums.IndexOf(7)
Print nums.Remove(50) & " " & nums.Remove(50) & " " & nums.Count
Dim arr() As Integer = nums.ToArray()
Print "array " & LBound(arr) & ".." & UBound(arr) & ":";
For Each u As Integer In arr
    Print " " & u;
Next
Print
nums.Clear()
Print "cleared " & nums.Count & " " & nums.Contains(11)
Dim tags As New List(Of String)
tags.Add("b")
tags.Add("a")
tags.Add("b")
Print tags.IndexOf("b") & " " & tags.Remove("b") & " " & tags(0) & tags(1) & " " & tags.Count
```

File: `internal/wasbas/testdata/conformance/gen_list_basics.out`
```text
empty 0
count 8 first 5 last 99
items 5 10 20 25 30 40 50 99
True False 3 -1
True False 6
array 0..5: 5 11 21 25 40 99
cleared 0 False
0 True ab 2
```

File: `internal/wasbas/testdata/conformance/gen_list_sort_filter.bas`
```basic
' gen_list_sort_filter: List.Sort is stable with a comparison lambda and RemoveAll takes a predicate
Class Entry
    Public Key As Integer
    Public Tag As String
    Sub New(k As Integer, t As String)
        Key = k
        Tag = t
    End Sub
End Class
Function Joined(xs As List(Of Entry)) As String
    Dim s As String
    For Each x As Entry In xs
        s &= " " & x.Key & x.Tag
    Next
    Return s
End Function
Dim es As New List(Of Entry)
es.Add(New Entry(3, "a"))
es.Add(New Entry(1, "b"))
es.Add(New Entry(3, "c"))
es.Add(New Entry(2, "d"))
es.Add(New Entry(1, "e"))
es.Sort(Function(p, q) p.Key - q.Key)
Print "up" & Joined(es)
Dim down As Function(Entry, Entry) As Integer = Function(p, q) q.Key - p.Key
es.Sort(down)
Print "down" & Joined(es)
Print "removed " & es.RemoveAll(Function(p) p.Tag < "c") & ":" & Joined(es)
Dim ws As New List(Of String)
For Each w As String In {"pear", "fig", "apple", "kiwi", "date"}
    ws.Add(w)
Next
ws.Sort(Function(p, q) Len(p) - Len(q))
Dim shown As String
For Each w2 As String In ws
    shown &= " " & w2
Next
Print "by length" & shown
Print "short " & ws.RemoveAll(Function(p) Len(p) = 4) & " left " & ws.Count & " " & ws(0) & ws(1)
Print "none " & ws.RemoveAll(Function(p) p = "zzz")
Dim ns As New List(Of Integer)
For Each n As Integer In {5, -2, 9, 0, -7}
    ns.Add(n)
Next
ns.Sort(Function(p, q) p - q)
ns.Sort(Function(p, q) Abs(p) - Abs(q))
Dim sizes As String
For Each n2 As Integer In ns
    sizes &= " " & n2
Next
Print "by size" & sizes
```

File: `internal/wasbas/testdata/conformance/gen_list_sort_filter.out`
```text
up 1b 1e 2d 3a 3c
down 3a 3c 2d 1b 1e
removed 2: 3c 2d 1e
by length fig pear kiwi date apple
short 3 left 2 figapple
none 0
by size 0 -2 5 -7 9
```

File: `internal/wasbas/testdata/conformance/gen_list_values.bas`
```basic
' gen_list_values: Contains, IndexOf and Remove compare TYPEs field by field, objects and functions by identity
Type Spot
    X As Integer
    Y As Integer
End Type
Type Note
    Text As String
    At As Spot
    Marks(1 To 2) As Integer
    Weight As Double
End Type
Class Gadget
    Public Id As Integer
    Sub New(i As Integer)
        Id = i
    End Sub
End Class
Function MakeNote(t As String, x As Integer, m As Integer) As Note
    Dim nt As Note
    nt.Text = t
    nt.At.X = x
    nt.At.Y = -x
    nt.Marks(2) = m
    nt.Weight = 0.5
    Return nt
End Function
Dim notes As New List(Of Note)
notes.Add(MakeNote("a", 1, 7))
notes.Add(MakeNote("b", 2, 8))
notes.Add(MakeNote("a", 1, 9))
Print notes.IndexOf(MakeNote("a", 1, 9)) & " " & notes.IndexOf(MakeNote("a", 1, 7)) & " " & notes.Contains(MakeNote("b", 2, 7))
Dim probe As Note = MakeNote("b", 2, 8)
probe.Weight = 0.25
Print notes.Contains(probe) & " " & notes.Remove(MakeNote("b", 2, 8)) & " " & notes.Count
Dim spots As New List(Of Spot)
Dim sp As Spot
sp.X = 3
spots.Add(sp)
sp.Y = 4
spots.Add(sp)
Print spots.IndexOf(sp) & " " & spots(0).Y & " " & spots.Contains(sp)
Dim gs As New List(Of Gadget)
Dim g1 As New Gadget(1)
gs.Add(g1)
gs.Add(New Gadget(1))
Print gs.IndexOf(g1) & " " & gs.Contains(New Gadget(1)) & " " & gs.IndexOf(gs(1))
Dim fns As New List(Of Function(Integer) As Integer)
Dim twice As Function(Integer) As Integer = Function(n) n * 2
fns.Add(twice)
fns.Add(Function(n) n * 2)
Dim other As Function(Integer) As Integer = fns(1)
Print fns.IndexOf(twice) & " " & fns.Contains(Function(n) n * 2) & " " & other(5)
```

File: `internal/wasbas/testdata/conformance/gen_list_values.out`
```text
2 0 False
False True 2
1 0 True
0 False 1
0 False 10
```

File: `internal/wasbas/testdata/conformance/gen_map_strings.bas`
```basic
' gen_map_strings: Map(Of String, Integer) adds, replaces, looks up and removes keys in insertion order
Dim ages As New Map(Of String, Integer)
ages("ann") = 31
ages("bob") = 27
ages("cy") = 40
ages("bob") = 28
Print ages.Count & " " & ages("bob") & " " & ages.ContainsKey("cy") & " " & ages.ContainsKey("dee")
Print ages.GetOrDefault("dee", -1) & " " & ages.GetOrDefault("ann", -1)
Print ages.Remove("ann") & " " & ages.Remove("ann") & " " & ages.Count
ages("ann") = 32
ages("cy") += 1
Dim ks As List(Of String) = ages.Keys()
Dim vs As List(Of Integer) = ages.Values()
Dim i As Integer
Print "pairs";
For i = 0 To ks.Count - 1
    Print " " & ks(i) & "=" & vs(i);
Next
Print
Dim squares As New Map(Of String, Integer)
Dim k As Integer
For k = 1 To 200
    squares("n" & k) = k * k
Next
Dim total As Long
For k = 1 To 200 Step 7
    total += squares("n" & k)
Next
Print squares.Count & " " & total & " " & squares.ContainsKey("n0") & " " & squares.ContainsKey("n200")
Dim gone As Boolean
For k = 1 To 200
    If k Mod 3 <> 0 Then gone = squares.Remove("n" & k)
Next
Dim kept As List(Of String) = squares.Keys()
Print squares.Count & " " & kept(0) & " " & kept(1) & " " & kept(kept.Count - 1) & " " & squares("n99")
squares.Clear()
Print "cleared " & squares.Count & " " & squares.GetOrDefault("n3", 0)
Dim spell As New Map(Of String, String)
spell("A") = "upper"
spell("a") = "lower"
spell("") = "empty"
Print spell.Count & " " & spell("A") & " " & spell("a") & " [" & spell("") & "]"
```

File: `internal/wasbas/testdata/conformance/gen_map_strings.out`
```text
3 28 True False
-1 31
True False 2
pairs bob=28 cy=41 ann=32
200 383699 False True
66 n3 n6 n198 9801
cleared 0 0
3 upper lower [empty]
```

File: `internal/wasbas/testdata/conformance/gen_map_key_kinds.bas`
```basic
' gen_map_key_kinds: Map and Set keys of every hashable kind, with colliding hashes and a negative zero
Enum Suit
    Clubs
    Diamonds
    Hearts = 10
    Spades
End Enum
Dim byInt As New Map(Of Integer, String)
byInt(-1) = "minus "
byInt(0) = "zero "
byInt(2147483647) = "max"
Print byInt.Count & " " & byInt(-1) & byInt(0) & byInt(2147483647)
Dim byLong As New Map(Of Long, Integer)
byLong(1) = 10
byLong(4294967296) = 20
byLong(4294967297) = 30
byLong(-1) = 40
Print byLong(1) & " " & byLong(4294967296) & " " & byLong(4294967297) & " " & byLong(-1) & " " & byLong.ContainsKey(0)
Dim negz As Double = -1
negz = negz * 0
Dim byDbl As New Map(Of Double, String)
byDbl(0.5) = "half"
byDbl(negz) = "zero"
byDbl(0.1 + 0.2) = "sum"
Print byDbl.Count & " " & byDbl(0) & " " & byDbl(0.5) & " " & byDbl.ContainsKey(0.3)
byDbl(0) = "zero again"
Print byDbl.Count & " " & byDbl(negz)
Dim bySng As New Map(Of Single, Integer)
bySng(1.5) = 1
bySng(2.25) = 2
bySng(1.5) += 10
Print bySng.Count & " " & bySng(1.5) & " " & bySng(2.25)
Dim byBool As New Map(Of Boolean, String)
byBool(True) = "yes"
byBool(False) = "no"
Print byBool.Count & " " & byBool(1 > 0) & " " & byBool(1 < 0)
Dim bySuit As New Map(Of Suit, Integer)
bySuit(Suit.Hearts) = 3
bySuit(Suit.Clubs) = 1
bySuit(Suit.Spades) = 4
bySuit(Suit.Hearts) *= 2
Print bySuit.Count & " " & bySuit(Suit.Hearts) & " " & bySuit(Suit.Spades) & " " & bySuit.ContainsKey(Suit.Diamonds)
Dim seen As New Set(Of Long)
Print seen.Add(1) & " " & seen.Add(4294967296) & " " & seen.Add(1) & " " & seen.Count
Dim flags As New Set(Of Boolean)
Print flags.Add(True) & " " & flags.Add(2 = 2) & " " & flags.Add(False) & " " & flags.Count
```

The hash collisions in this program:
- The Long keys 1 and 4294967296 both hash to 1.
- The Long keys 4294967297 and -1 both hash to 0, which is also the hash of the missing key 0.
- `negz` is a negative zero, so `byDbl(0)` must find the entry stored under it.

File: `internal/wasbas/testdata/conformance/gen_map_key_kinds.out`
```text
3 minus zero max
10 20 30 40 False
3 zero half False
3 zero again
2 11 2
2 yes no
3 6 4 False
True True False 2
True False True 2
```

File: `internal/wasbas/testdata/conformance/gen_set_queue_stack.bas`
```basic
' gen_set_queue_stack: Set keeps insertion order without duplicates, Queue is first in first out and Stack last in first out
Dim seen As New Set(Of String)
Dim trace As String
For Each wd As String In {"to", "be", "or", "not", "to", "be"}
    If seen.Add(wd) Then
        trace &= " +" & wd
    Else
        trace &= " =" & wd
    End If
Next
Print "words" & trace & " count " & seen.Count
Print seen.Contains("or") & " " & seen.Remove("or") & " " & seen.Contains("or") & " " & seen.Remove("or")
Dim uniq As List(Of String) = seen.ToList()
Dim joined As String
For Each u As String In uniq
    joined &= " " & u
Next
Print "set" & joined
seen.Clear()
Print "cleared " & seen.Count & " " & seen.Add("to")
Dim waiting As New Queue(Of Integer)
Dim k As Integer
For k = 1 To 4
    waiting.Enqueue(k * k)
Next
Print "queue " & waiting.Count & " peek " & waiting.Peek()
Dim drained As String
Do While waiting.Count > 0
    drained &= " " & waiting.Dequeue()
Loop
Print "drained" & drained
waiting.Enqueue(7)
waiting.Enqueue(8)
Print waiting.Dequeue() & " " & waiting.Count
waiting.Clear()
Print "queue empty " & waiting.Count
Dim plates As New Stack(Of String)
plates.Push("red")
plates.Push("green")
plates.Push("blue")
Print "top " & plates.Peek() & " size " & plates.Count
Dim popped As String
Do While plates.Count > 0
    popped &= " " & plates.Pop()
Loop
Print "popped" & popped
plates.Push("solo")
plates.Clear()
Print "stack empty " & plates.Count
Dim ring As New Queue(Of String)
Dim taken As String
For k = 1 To 50
    ring.Enqueue("j" & k)
    If k Mod 3 = 0 Then taken = ring.Dequeue()
Next
Print ring.Count & " " & ring.Peek() & " " & taken
```

File: `internal/wasbas/testdata/conformance/gen_set_queue_stack.out`
```text
words +to +be +or +not =to =be count 4
True True False False
set to be not
cleared 0 True
queue 4 peek 1
drained 1 4 9 16
7 1
queue empty 0
top blue size 3
popped blue green red
stack empty 0
34 j17 j16
```

File: `internal/wasbas/testdata/conformance/gen_vec_ops.bas`
```basic
' gen_vec_ops: Vec2 and Vec3 values with every member and operator, and List lookups through their Operator =
Dim a As Vec2 = Vec2(3, 4)
Dim b As Vec2 = Vec2(1, -2)
Dim s As Vec2 = a + b
Dim d As Vec2 = a - b
Dim n As Vec2 = -a
Print s.X & "," & s.Y & " " & d.X & "," & d.Y & " " & n.X & "," & n.Y
Dim m As Vec2 = a * 2
Dim m2 As Vec2 = 0.5 * a
Dim q As Vec2 = a / 4
Print m.X & "," & m.Y & " " & m2.X & "," & m2.Y & " " & q.X & "," & q.Y
Print a.Length() & " " & a.Dot(b) & " " & (a = Vec2(3, 4)) & " " & (a <> b) & " " & (a = b)
Dim up As Vec2 = Vec2(0, 5)
up = up.Normalized()
Dim z As Vec2 = Vec2(0, 0)
z = z.Normalized()
Print up.X & "," & up.Y & " " & z.X & "," & z.Y & " " & z.Length()
Dim i3 As Vec3 = Vec3(1, 2, 3)
Dim j3 As Vec3 = Vec3(4, 5, 6)
Dim k3 As Vec3 = i3.Cross(j3)
Dim w3 As Vec3 = Vec3(2, 3, 6)
Print k3.X & "," & k3.Y & "," & k3.Z & " " & w3.Length() & " " & i3.Dot(j3) & " " & w3.Dot(w3)
Dim v3 As Vec3 = (i3 + j3) * 3 - k3
Dim h3 As Vec3 = 2 * (v3 / 4)
Dim n3 As Vec3 = -k3
Print v3.X & "," & v3.Y & "," & v3.Z & " " & h3.X & "," & h3.Y & "," & h3.Z & " " & n3.X & "," & n3.Y & "," & n3.Z
Dim u3 As Vec3 = Vec3(0, 0, 5)
u3 = u3.Normalized()
Print u3.X & "," & u3.Y & "," & u3.Z & " " & (v3 = Vec3(18, 15, 30)) & " " & (v3 <> h3)
Dim pts As New List(Of Vec2)
pts.Add(a)
pts.Add(b)
pts.Add(Vec2(3, 4))
Print pts.IndexOf(Vec2(1, -2)) & " " & pts.Contains(Vec2(4, 3)) & " " & pts.Remove(Vec2(3, 4)) & " " & pts.Count & " " & pts.IndexOf(a)
a.X = 7
Print pts(1).X & " " & a.X
```

The expected values follow C1's `vec.bas`:
- `Normalized` divides by `Length()` and returns zero for zero.
- `Cross` is `(Y*o.Z - Z*o.Y, Z*o.X - X*o.Z, X*o.Y - Y*o.X)`, which gives `(-3, 6, -3)`.

File: `internal/wasbas/testdata/conformance/gen_vec_ops.out`
```text
4,2 2,6 -3,-4
6,8 1.5,2 0.75,1
5 -5 True True False
0,1 0,0 0
-3,6,-3 7 32 49
18,15,30 9,7.5,15 3,-6,3
0,0,1 True True
1 False True 2 1
3 7
```

File: `internal/wasbas/testdata/conformance/gen_generic_lambdas.bas`
```basic
' gen_generic_lambdas: lambdas inside generic procedures and generic class methods are cloned per instance
Function Transform(Of T)(xs As List(Of T), f As Function(T) As T) As List(Of T)
    Dim res As New List(Of T)
    For Each x As T In xs
        res.Add(f(x))
    Next
    Return res
End Function
Function Tally(Of T)(xs As List(Of T), keep As Function(T) As Boolean) As Integer
    Dim n As Integer
    For Each x As T In xs
        If keep(x) Then n += 1
    Next
    Return n
End Function
Function Summer(Of T)(xs As List(Of T)) As T
    Dim acc As T
    Dim add As Sub(T) = Sub(v) acc += v
    For Each x As T In xs
        add(x)
    Next
    Return acc
End Function
Function Show(Of T)(xs As List(Of T)) As String
    Dim s As String
    For Each x As T In xs
        s &= " " & x
    Next
    Return s
End Function
Class Pool(Of T)
    Private items As New List(Of T)
    Private label As String
    Sub New(l As String)
        label = l
    End Sub
    Sub Put(v As T)
        items.Add(v)
    End Sub
    Function Finder(target As T) As Function() As Integer
        Return Function() items.IndexOf(target)
    End Function
    Function Tagger() As Function(T) As String
        Return Function(v) label & ":" & v
    End Function
End Class
Dim nums As New List(Of Integer)
For Each k As Integer In {1, 2, 3, 4}
    nums.Add(k)
Next
Dim factor As Integer = 10
Dim scaled As List(Of Integer) = Transform(Of Integer)(nums, Function(x) x * factor)
factor = 100
Dim plus As List(Of Integer) = Transform(Of Integer)(nums, Function(x) x + factor)
Dim ws As New List(Of String)
ws.Add("a")
ws.Add("b")
Dim loud As List(Of String) = Transform(Of String)(ws, Function(x) x & x)
Print "scaled" & Show(Of Integer)(scaled) & " plus" & Show(Of Integer)(plus) & " loud" & Show(Of String)(loud)
Print "even " & Tally(Of Integer)(nums, Function(x) x Mod 2 = 0) & " bb " & Tally(Of String)(loud, Function(x) x = "bb")
Dim ds As New List(Of Double)
ds.Add(0.5)
ds.Add(0.25)
Print "sums " & Summer(Of Integer)(nums) & " " & Summer(Of Double)(ds)
Dim pool1 As New Pool(Of Integer)("int")
pool1.Put(5)
pool1.Put(7)
Dim where7 As Function() As Integer = pool1.Finder(7)
Dim where9 As Function() As Integer = pool1.Finder(9)
pool1.Put(9)
Dim tagI As Function(Integer) As String = pool1.Tagger()
Dim pool2 As New Pool(Of String)("str")
pool2.Put("x")
Dim tagS As Function(String) As String = pool2.Tagger()
Dim findX As Function() As Integer = pool2.Finder("x")
Print where7() & " " & where9() & " " & tagI(3) & " " & tagS("y") & " " & findX()
```

File: `internal/wasbas/testdata/conformance/gen_generic_lambdas.out`
```text
scaled 10 20 30 40 plus 101 102 103 104 loud aa bb
even 2 bb 1
sums 10 0.75
1 2 int:3 str:y 0
```

File: `internal/wasbas/testdata/conformance/gen_instance_error.bas`
```basic
' gen_instance_error: a runtime error inside a generic instance reports the line of the template statement
' expect-error: 9 @ 6
Class Grid(Of T)
    Private cells(3) As T
    Sub Store(i As Integer, v As T)
        cells(i) = v
    End Sub
    Function Fetch(i As Integer) As T
        Return cells(i)
    End Function
End Class
Dim g As New Grid(Of String)
g.Store(1, "one")
Print "got " & g.Fetch(1)
Dim h As New Grid(Of Double)
h.Store(3, 2.5)
Print "got " & h.Fetch(3)
h.Store(4, 1)
Print "never"
```

File: `internal/wasbas/testdata/conformance/gen_instance_error.out`
```text
got one
got 2.5
```

What each program covers:
- **`gen_class_box`:** members, a property and a constructor in three instances. Each instance has its own zero-initialized Shared field.
- **`gen_function_infer`:** inference from `T` and from `T()`, the widest numeric type in inference, explicit `(Of …)`, a generic Sub statement with ByRef arguments, and `For Each` over `T()`.
- **`gen_pair_nested`:**
  - two type parameters;
  - a class that refers to itself;
  - `Chain(Of Chain(Of String))`;
  - an instance requested inside an instance (`Twin` → `Pair(Of T, T)`).
- **`gen_list_basics` and `gen_list_sort_filter`:** every `List` member, `Sort` checked for stability, and `For Each` over a `List` through D4's `collectionItems`.
- **`gen_list_values`:**
  - `$eq_Note`, which compares a string, a nested TYPE (through `$eq_Spot`), a fixed array and a Double;
  - value copies inside a List;
  - `ref.eq` for objects and function values.
- **`gen_map_strings`:** `$hash_str`, growth to 200 keys, and insertion order after a replace and after a remove followed by a re-add.
- **`gen_map_key_kinds`:** every `__Hash` kind, the collisions of the Long fold, and `-0`.
- **`gen_set_queue_stack`:** every `Set`, `Queue` and `Stack` member, and a queue that wraps around while it grows.
- **`gen_vec_ops`:** every `Vec2` and `Vec3` member. `List(Of Vec2)` lookups go through the TYPE's own `Operator =`.
- **`gen_generic_lambdas`:**
  - lambdas cloned in generic functions, including a captured local of type `T`;
  - lambdas in methods of generic classes that capture `Me` and a parameter;
  - a field initializer `As New List(Of T)` in a generic class.
- **`gen_instance_error`:** statement ids of clones. Error 9 comes from the `Grid(Of Double)` clone and is reported at template line 6.

- [ ] **Step 2: Write the Go test for what the corpus cannot show**

Two things are invisible to the corpus:
- The value of `$hash_str`. Collections iterate in insertion order, so hash values never show in the output.
- The statement of a prelude raise. `expect-error` lines refer to the user file.

File: `internal/wasbas/lower/intrinsics_test.go`
```go
package lower

import (
	"context"
	"strconv"
	"testing"
	"unicode/utf16"

	"aurago/internal/wasbas/interp"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/types"
)

// TestHashStrIsFNV1aOverUTF16Units runs $hash_str in the interpreter and compares it with
// FNV-1a over the UTF-16 units computed in Go (Part 0 §7.3). "\xc3\xa9" is an e with an acute
// accent; the last word holds a character outside the BMP, a surrogate pair in UTF-16.
func TestHashStrIsFNV1aOverUTF16Units(t *testing.T) {
	words := []string{"", "a", "ab", "Map key", "caf\xc3\xa9", "x\xf0\x9f\x98\x80y"}
	l := &lowerer{m: ir.NewModule("hash.bas"), gen: map[string]*ir.Func{}}
	l.str = l.m.StrType()
	main := l.m.NewFunc("$main", ir.FuncMain, nil, nil)
	fs := newFnState(l, nil, main)
	fs.sealed[main.Entry()] = true
	fs.b = main.Entry()
	want := ""
	for _, w := range words {
		h := fs.genCall(l.hashStrFunc(), fs.strConst(w))
		fs.host("wb.print_str", fs.toStr(h, types.TInteger))
		fs.host("wb.print_str", fs.strConst(" "))
		want += strconv.Itoa(int(fnv1aUTF16(w))) + " "
	}
	fs.cur().SetReturn()
	if err := ir.Verify(l.m); err != nil {
		t.Fatal(err)
	}
	r := interp.Run(context.Background(), l.m, interp.Options{})
	if r.Stop != interp.StopDone || r.Stdout != want {
		t.Fatalf("stop %s, internal %q\n got %q\nwant %q", r.Stop, r.Internal, r.Stdout, want)
	}
}

func fnv1aUTF16(s string) int32 {
	h := uint32(2166136261)
	for _, u := range utf16.Encode([]rune(s)) {
		h ^= uint32(u)
		h *= 16777619
	}
	return int32(h)
}

// TestPreludeIntrinsicsLowering checks that Contains on a TYPE without Operator = and a String
// key generate $eq_<T> and $hash_str, and that __Raise inside a prelude instance reports its
// error at the raising statement of the prelude file (clone statement ids).
func TestPreludeIntrinsicsLowering(t *testing.T) {
	m := compile(t, lines(
		"Type Spot",
		"    X As Integer",
		"End Type",
		"Dim spots As New List(Of Spot)",
		"Dim sp As Spot",
		"spots.Add(sp)",
		"Dim ages As New Map(Of String, Integer)",
		"ages(\"a\") = 1",
		"Print spots.Contains(sp) & \" \" & ages(\"a\")",
		"Dim q As New Queue(Of Integer)",
		"Print q.Dequeue()",
	))
	for _, name := range []string{"$eq_Spot", "$hash_str"} {
		f := m.FuncByName(name)
		if f == nil || f.Kind != ir.FuncGen || len(f.Results) != 1 || f.Results[0].Kind != ir.KI32 {
			t.Errorf("%s is missing or not a FuncGen with one i32 result", name)
		}
	}
	r := interp.Run(context.Background(), m, interp.Options{})
	if r.Stop != interp.StopError || r.Error == nil || r.Error.Number != 5 || r.Stdout != "True 1\n" {
		t.Fatalf("stop %s, error %+v, internal %q, stdout %q", r.Stop, r.Error, r.Internal, r.Stdout)
	}
	s := r.Error.Stmt
	if s < 0 || s >= len(m.Stmts) {
		t.Fatalf("error 5 at statement %d of %d", s, len(m.Stmts))
	}
	if f := m.Stmts[s].File; f < 0 || f >= len(m.Files) || m.Files[f] != "@prelude/collections.bas" {
		t.Fatalf("error 5 at statement %d in file %d, want @prelude/collections.bas (files %v)", s, f, m.Files)
	}
}
```

The test source follows Part C's rules:
- the class templates are named with `(Of …)`;
- there is no generic procedure, no Shared member and no `List(Of …)(…)` value form;
- `Add`, `Contains`, the Default `Item` of `Map`, and `Dequeue` are the §7.2 members.

- [ ] **Step 3: Run the new tests and watch them fail**

```bash
go test ./internal/wasbas/lower/ -run '(TestHashStrIsFNV1aOverUTF16Units|TestPreludeIntrinsicsLowering)' -count=1
go test ./internal/wasbas/conformance -run 'TestConformance/cases/gen_(class_box|function_infer|pair_nested|list_basics|list_sort_filter|list_values|map_strings|map_key_kinds|set_queue_stack|vec_ops|generic_lambdas|instance_error)' -count=1
```
Expected:
- **First command:** `FAIL` with a build error: `fs.genCall undefined` and `l.hashStrFunc undefined`.
- **Second command:** `FAIL`.
  - The eight programs that use the collections stop with WB9001 "builtin call without an overload", because `CallIntrinsic` still reaches `builtinCall`.
  - `gen_instance_error` reports a line other than 6, because the clone's statements have no ids.
  - `gen_class_box`, `gen_function_infer` and `gen_pair_nested` may pass already. Instances are ordinary classes and procedures, and a check without a statement id does not change their output.

- [ ] **Step 4: Impact analysis**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "assignStmtIDs" --direction upstream --repo .
```
Expected: `risk: UNKNOWN` or LOW. On HIGH or CRITICAL, stop and report.

`run`, `call` and the `lowerer` struct also change. Their names are too generic for the index, so treat them like UNKNOWN and confirm the callers with a scoped grep:

```bash
git grep -n -e "\.assignStmtIDs(" -e "fs\.call(" -e "\.intrinsic(" -- internal/wasbas/lower
```
Expected:
- `l.assignStmtIDs(f)` appears only in `run` (lower.go).
- `fs.call(` appears only in expr.go and stmt.go.
- `fs.intrinsic(` appears only in `builtinCall`. `preludeIntrinsic` is a new name and does not collide with it.

- [ ] **Step 5: Create `intrinsics.go`**

File: `internal/wasbas/lower/intrinsics.go`
```go
package lower

import (
	"strings"

	"aurago/internal/wasbas/ast"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/sema"
	"aurago/internal/wasbas/types"
)

// numberClones gives statement ids to the clones that sema checks for generic instances (Part 0
// P4a-9). A clone is in no file, so assignStmtIDs has not reached it. The walk takes each class
// declaration in Program.Classes order (an instance's member bodies, field initializers and
// lambdas), then the procedure bodies in Program.Procs order (the instances of generic
// procedures). Every node that a file holds already has its id and keeps it, so a program
// without generics gets no new id, and the ids of the files stay dense and in source order.
func (l *lowerer) numberClones() {
	for _, ct := range l.prog.Classes {
		if ci := l.prog.ClassInfo[ct]; ci != nil && ci.Decl != nil {
			l.assignStmtIDs(ci.Decl)
		}
	}
	for _, p := range l.prog.Procs {
		for _, s := range p.Body {
			l.assignStmtIDs(s)
		}
	}
}

// numbered reports whether assignStmtIDs has already given n its id: a statement, the
// initializer of a field or auto-property declaration, or a single-line Function lambda.
func (l *lowerer) numbered(n ast.Node) bool {
	switch n := n.(type) {
	case *ast.FieldDecl:
		_, ok := l.initIDs[n.Init]
		return ok
	case *ast.PropertyDecl:
		_, ok := l.initIDs[n.Init]
		return ok
	case *ast.LambdaExpr:
		_, ok := l.initIDs[n]
		return ok
	case ast.Stmt:
		_, ok := l.stmtIDs[n]
		return ok
	}
	return false
}

// intrinsicName is the case-folded callee name of a CallIntrinsic: "__equals", "__hash" or
// "__raise". The Call record holds no name (change request 7), so the first use indexes every
// intrinsic call of Info.Calls by its node.
func (l *lowerer) intrinsicName(c *sema.Call) string {
	if l.intr == nil {
		l.intr = map[*sema.Call]string{}
		for n, call := range l.info.Calls {
			if call != nil && call.Kind == sema.CallIntrinsic {
				l.intr[call] = strings.ToLower(calleeName(n))
			}
		}
	}
	return l.intr[c]
}

// calleeName is the name that a call node calls: the identifier of a call expression or a call
// statement, or a bare identifier; "" for anything else.
func calleeName(n ast.Node) string {
	switch n := n.(type) {
	case *ast.CallExpr:
		if id, ok := n.Fun.(*ast.Ident); ok {
			return id.Name
		}
	case *ast.CallStmt:
		if n.Name != nil {
			return n.Name.Name
		}
	case *ast.Ident:
		return n.Name
	}
	return ""
}

// preludeIntrinsic lowers a call of a prelude intrinsic (Part 0 §7.3). Sema records it as
// CallIntrinsic with the arguments in parameter order:
//   - __Equals(a, b) As Boolean compares two values of one type (equals);
//   - __Hash(x) As Integer hashes a Map or Set key (hash);
//   - __Raise(n) raises runtime error n at the current statement through fs.raise, which
//     Part E turns into a catchable RuntimeError.
func (fs *fnState) preludeIntrinsic(c *sema.Call) (*ir.Value, types.Type) {
	switch name := fs.l.intrinsicName(c); name {
	case "__equals":
		intrinsicArgs(c, name, 2)
		a, at := fs.exprT(c.Args[0])
		b, bt := fs.exprT(c.Args[1])
		return fs.equals(a, fs.convert(b, bt, at), at), types.TBoolean
	case "__hash":
		intrinsicArgs(c, name, 1)
		x, t := fs.exprT(c.Args[0])
		return fs.hash(x, t), types.TInteger
	case "__raise":
		intrinsicArgs(c, name, 1)
		n, t := fs.exprT(c.Args[0])
		fs.raise(fs.convert(n, t, types.TInteger))
		return nil, types.TVoid
	default:
		panic(internalf("unknown prelude intrinsic %q", name))
	}
}

// intrinsicArgs checks the arguments that sema guarantees.
func intrinsicArgs(c *sema.Call, name string, n int) {
	if len(c.Args) < n {
		panic(internalf("%s needs %d arguments, the call has %d", name, n, len(c.Args)))
	}
	for i, a := range c.Args[:n] {
		if a == nil {
			panic(internalf("argument %d of %s is missing", i+1, name))
		}
	}
}

// equals is __Equals on two values of type t, as a Boolean (-1 or 0). A TYPE uses its own
// Operator =(a As T, b As T) As Boolean when it declares one; that is user code and goes
// through callFunc. Everything else is eqValue.
func (fs *fnState) equals(a, b *ir.Value, t types.Type) *ir.Value {
	if st, ok := t.(*types.StructType); ok {
		if op := fs.l.eqOperator(st); op != nil {
			return fs.callFunc(op, a, b)
		}
	}
	return fs.eqValue(a, b, t)
}

// eqValue compares two values of type t without running user code, as a Boolean (-1 or 0):
//   - numbers, Boolean and String with =, enums by their I32 value;
//   - objects, interfaces, function values and arrays by reference, like Is;
//   - a TYPE field by field through $eq_<T>.
func (fs *fnState) eqValue(a, b *ir.Value, t types.Type) *ir.Value {
	switch t.Kind() {
	case types.Integer, types.Long, types.Single, types.Double, types.Boolean, types.String:
		return fs.compare(ir.OpEq, a, t, b, t)
	case types.Enum:
		return fs.v(ir.OpNeg, ir.I32, fs.v(ir.OpEq, ir.I32, a, b))
	case types.Class, types.Interface, types.Proc, types.Nothing, types.Array:
		return fs.v(ir.OpNeg, ir.I32, fs.v(ir.OpRefEq, ir.I32, a, b))
	case types.Struct:
		return fs.genCall(fs.l.eqFunc(t.(*types.StructType)), a, b)
	}
	panic(internalf("__Equals on %s", t))
}

// eqOperator is the IR function of the Operator = that a TYPE declares for two values of
// itself with a Boolean result, or nil when it has none.
func (l *lowerer) eqOperator(st *types.StructType) *ir.Func {
	for _, m := range types.Operators(st, "=", false) {
		if m.Sig == nil || len(m.Sig.Params) != 2 || m.Type == nil || m.Type.Kind() != types.Boolean {
			continue
		}
		if !types.Identical(m.Sig.Params[0].Type, st) || !types.Identical(m.Sig.Params[1].Type, st) {
			continue
		}
		if mi := l.prog.Members[m]; mi != nil && mi.Proc != nil {
			if f := l.funcs[mi.Proc]; f != nil && len(f.Results) == 1 {
				return f
			}
		}
	}
	return nil
}

// eqFunc is $eq_<T>(a, b), the field-by-field equality of a TYPE (Part 0 §7.3). Each field is
// compared with eqValue, so a nested TYPE goes through its own $eq_ and never through a user
// operator; a fixed-array field is compared element by element (eqFixed). The first unequal
// field returns 0, equal values return -1. It never raises.
func (l *lowerer) eqFunc(st *types.StructType) *ir.Func {
	h := l.structs[st]
	ref := ir.Ref(h)
	return l.genFunc("$eq_"+st.IRName(), []ir.Type{ref, ref}, []ir.Type{ir.I32}, func(fs *fnState) {
		a, b := fs.f.Entry().Params[0], fs.f.Entry().Params[1]
		differ := fs.f.NewBlock()
		for i, f := range st.Fields {
			x, y := fs.sget(h, a, i), fs.sget(h, b, i)
			var same *ir.Value
			if at, ok := f.Type.(*types.ArrayType); ok && len(f.Dims) > 0 {
				same = fs.eqFixed(at, x, y)
			} else {
				same = fs.eqValue(x, y, f.Type)
			}
			next := fs.f.NewBlock()
			fs.branch(same, next, differ)
			fs.start(next)
		}
		yes := fs.i32(-1)
		fs.cur().SetReturn(yes)
		fs.start(differ)
		no := fs.i32(0)
		fs.cur().SetReturn(no)
	})
}

// eqFixed compares two fixed arrays of one TYPE field element by element. Their bounds are the
// field's constant bounds, so only the elements can differ.
func (fs *fnState) eqFixed(t *types.ArrayType, x, y *ir.Value) *ir.Value {
	h, dh := fs.arrHeap(t)
	xd, yd := fs.sget(h, x, 0), fs.sget(h, y, 0)
	et := fs.l.irType(t.Elem)
	all := &tempVar{t: types.TBoolean}
	fs.writeVar(all, fs.i32(-1))
	fs.loopN(fs.dop(ir.OpDataLen, ir.I32, dh, xd), func(k *ir.Value) {
		e := fs.eqValue(fs.dop(ir.OpDataGet, et, dh, xd, k), fs.dop(ir.OpDataGet, et, dh, yd, k), t.Elem)
		fs.writeVar(all, fs.v(ir.OpAnd, ir.I32, fs.readVar(all), e))
	})
	return fs.readVar(all)
}

// hash is __Hash(x) for a key of type t (Part 0 §7.3): Integer, Boolean and enums are their
// own hash; Long folds its halves with xor; Single and Double hash their bits, with -0 taken
// as +0 because = treats both as equal; String is $hash_str. Every engine runs this IR, so the
// results are identical everywhere.
func (fs *fnState) hash(x *ir.Value, t types.Type) *ir.Value {
	switch t.Kind() {
	case types.Integer, types.Boolean, types.Enum:
		return x
	case types.Long:
		return fs.fold64(x)
	case types.Single:
		return fs.v(ir.OpBits, ir.I32, fs.plusZero(x, ir.F32))
	case types.Double:
		return fs.fold64(fs.v(ir.OpBits, ir.I64, fs.plusZero(x, ir.F64)))
	case types.String:
		return fs.genCall(fs.l.hashStrFunc(), x)
	}
	panic(internalf("__Hash on %s", t))
}

// fold64 is the low half of the i64 x xor its high half.
func (fs *fnState) fold64(x *ir.Value) *ir.Value {
	hi := fs.v(ir.OpWrap, ir.I32, fs.v(ir.OpShrU, ir.I64, x, fs.i64(32)))
	return fs.v(ir.OpXor, ir.I32, fs.v(ir.OpWrap, ir.I32, x), hi)
}

// plusZero maps -0 to +0 and leaves every other value of the float type t alone.
func (fs *fnState) plusZero(x *ir.Value, t ir.Type) *ir.Value {
	z := fs.zeroIR(t)
	return fs.v(ir.OpSelect, t, fs.v(ir.OpEq, ir.I32, x, z), z, x)
}

// hashStrFunc is $hash_str(s), FNV-1a over the UTF-16 units of s (change request 6): it starts
// at 2166136261, then xors in each unit and multiplies by 16777619, in wrapping 32-bit
// arithmetic. It is pure IR, so every engine computes the same value, and it never raises.
func (l *lowerer) hashStrFunc() *ir.Func {
	return l.genFunc("$hash_str", []ir.Type{ir.Ref(l.str)}, []ir.Type{ir.I32}, func(fs *fnState) {
		s := fs.f.Entry().Params[0]
		h := &tempVar{t: types.TInteger}
		fs.writeVar(h, fs.i32(2166136261))
		fs.loopN(fs.dop(ir.OpDataLen, ir.I32, l.str, s), func(k *ir.Value) {
			u := fs.dop(ir.OpDataGet, ir.I32, l.str, s, k)
			fs.writeVar(h, fs.v(ir.OpMul, ir.I32, fs.v(ir.OpXor, ir.I32, fs.readVar(h), u), fs.i32(16777619)))
		})
		res := fs.readVar(h)
		fs.cur().SetReturn(res)
	})
}

// genCall calls a generated function that never raises ($eq_<T>, $hash_str). It does not go
// through callFunc, so Part E attaches no unwind check to it.
func (fs *fnState) genCall(f *ir.Func, args ...*ir.Value) *ir.Value {
	v := fs.v(ir.OpCall, f.Results[0], args...)
	v.Func = f
	return v
}
```

`fs.i32` stores `int64(int32(n))`, so the FNV offset basis becomes -2128831035, which has the same bits. `OpDataGet` on `$str` gives the unit as an unsigned value (0 to 65535) in both the interpreter and codegen. That matches the Go reference in Step 2.

- [ ] **Step 6: `lower.go`: the intrinsic index, clone numbering and a root-node `assignStmtIDs`**

Edit: `internal/wasbas/lower/lower.go`
Old:
```go
	dispatch map[dispatchKey]*ir.Func
	clo      *closureState
```
New:
```go
	dispatch map[dispatchKey]*ir.Func
	clo      *closureState
	intr     map[*sema.Call]string
```

Edit: `internal/wasbas/lower/lower.go`
Old:
```go
	for _, f := range l.res.Files {
		l.assignStmtIDs(f)
	}
```
New:
```go
	for _, f := range l.res.Files {
		l.assignStmtIDs(f)
	}
	l.numberClones()
```

Edit: `internal/wasbas/lower/lower.go`
Old:
```go
// assignStmtIDs numbers the executable statements densely in source order (P0-30).
func (l *lowerer) assignStmtIDs(f *ast.File) {
	ast.Inspect(f, func(n ast.Node) bool {
		s, ok := n.(ast.Stmt)
```
New:
```go
// assignStmtIDs numbers the executable statements below root densely in source order (P0-30).
// A node that already has its id keeps it, so numberClones (intrinsics.go) can walk parts of
// the files again.
func (l *lowerer) assignStmtIDs(root ast.Node) {
	ast.Inspect(root, func(n ast.Node) bool {
		if l.numbered(n) {
			return true
		}
		s, ok := n.(ast.Stmt)
```

The rest of `assignStmtIDs` stays as D2 and D5 left it:
- `lambdaStmt` for non-statements;
- `initStmt` for `FieldDecl`/`PropertyDecl`;
- the skip list;
- `usesData`.

`run` passes an `*ast.File`, which is an `ast.Node`, so that call is unchanged. `intr` has four characters, so gofmt keeps the column of the field block.

- [ ] **Step 7: `expr.go`: intrinsic calls**

Edit: `internal/wasbas/lower/expr.go`
Old:
```go
	case sema.CallClosure:
		return fs.closureCall(c)
	}
	return fs.builtinCall(c)
```
New:
```go
	case sema.CallClosure:
		return fs.closureCall(c)
	case sema.CallIntrinsic:
		return fs.preludeIntrinsic(c)
	}
	return fs.builtinCall(c)
```

- [ ] **Step 8: Build and run the new tests**

```bash
go build ./internal/wasbas/...
go test ./internal/wasbas/lower/ -run '(TestHashStrIsFNV1aOverUTF16Units|TestPreludeIntrinsicsLowering)' -count=1 -v
go test ./internal/wasbas/conformance -run 'TestConformance/cases/gen_(class_box|function_infer|pair_nested|list_basics|list_sort_filter|list_values|map_strings|map_key_kinds|set_queue_stack|vec_ops|generic_lambdas|instance_error)' -count=1 -v
```
Expected:
- The build succeeds.
- The lower test prints `--- PASS` for both tests and ends with `ok`.
- The conformance test prints one `--- PASS: TestConformance/cases/<name>` line for each of the twelve programs and ends with `ok`. Each case ran at L0, L1, L2-IDE chaos 1–3 and L2-Release, and was built for the three profiles.

If a case fails, check these first:
- **WB1xxx or WB2xxx in a program.** Part A, B or C has a gap: stop and report it. The likely spots are:
  - `List(Of Function(Integer) As Integer)`;
  - `New Set(Of String)`;
  - `As New Chain(Of Chain(Of String))(…)`;
  - a parenless `As New List(Of Integer)`.
- **A collection member that C4's `collections.bas` names or declares differently from §7.2.** This covers the member name, the parameters and the Default `Item`. §7.2 is binding, so report it and do not change the program.
- **`gen_map_strings` prints `pairs ann=32 bob=28 cy=41`.** C4's `Map` re-adds a removed key at its old position. The insertion order of §7.2 puts a re-added key at the end: report it.
- **WB9001 "unknown prelude intrinsic".** Part C keys a `CallIntrinsic` on a node that is not a `CallExpr` with an identifier callee and not a `CallStmt`. That is a record gap: report it.
- **WB9001 about a missing global for `Made` in `gen_class_box`.** The per-instance Shared symbol is missing from `Program.Shared` (C change request 10): report it.
- **`gen_instance_error` reports a line other than 6.** `numberClones` missed the clone. Check that `ClassInfo.Decl` of `Grid(Of Double)` is the clone, and that `Proc.Body` of its `Store` holds the cloned statements.
- **`gen_map_key_kinds` stops with error 9 at `byDbl(0)`.** `plusZero` is not applied to the key.
- **`TestPreludeIntrinsicsLowering` fails with sema errors for `List`.** `sema.CheckSource` does not run the prelude scan (C1): report it.
- **The statement or file check of `TestPreludeIntrinsicsLowering` fails.** Either the raise inside the `Queue(Of Integer)` clone has no statement id (`numberClones`), or the prelude files are not in `Result.Files`.
- **`TestFormatCorpus` fails on a `gen_` program.** The formatter (Part A) has a gap with `(Of …)` or with function types as type arguments: stop and report it. D does not edit `format`.

- [ ] **Step 9: Prove that nothing else changed**

```bash
go test ./internal/wasbas/lower/ ./internal/wasbas/resume/ ./internal/wasbas/codegen/ ./internal/wasbas/opt/ ./internal/wasbas/interp/ ./internal/wasbas/compiler/ -count=1
go test ./internal/wasbas/conformance ./internal/wasbas/format/ -count=1
git status --short -- internal/wasbas/testdata/ir internal/wasbas/testdata/l2
```
Expected:
- **First two commands:** `ok` for every package.
  - The IR goldens (`byref`, `classes`, `fold`, `hello`, `loop`) are unchanged, and so are the L2 resume, chaos and debug-map goldens.
  - All earlier conformance programs pass, including the `cls_`, `fn_` and `gen_` cases of D2–D5.
  - `TestCorpusLint` and `TestFormatCorpus` accept the twelve new programs.
- **`git status`:** no output. No golden file was written or changed.

- [ ] **Step 10: Vet and format**

```bash
go vet ./internal/wasbas/lower/
gofmt -l internal/wasbas/lower
wc -l internal/wasbas/lower/intrinsics.go internal/wasbas/lower/intrinsics_test.go internal/wasbas/lower/lower.go internal/wasbas/lower/expr.go
```
Expected:
- `go vet` prints nothing.
- `gofmt -l` prints nothing. Keep gofmt's form of the doc-comment lists in `preludeIntrinsic` and `eqValue`.
- Every file has at most 800 lines. intrinsics.go is about 300 lines.

- [ ] **Step 11: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): generic instances, prelude intrinsics and the eq and hash_str generators (P4a D6)" -- internal/wasbas/lower/intrinsics.go internal/wasbas/lower/intrinsics_test.go internal/wasbas/lower/lower.go internal/wasbas/lower/expr.go internal/wasbas/testdata/conformance/gen_class_box.bas internal/wasbas/testdata/conformance/gen_class_box.out internal/wasbas/testdata/conformance/gen_function_infer.bas internal/wasbas/testdata/conformance/gen_function_infer.out internal/wasbas/testdata/conformance/gen_pair_nested.bas internal/wasbas/testdata/conformance/gen_pair_nested.out internal/wasbas/testdata/conformance/gen_list_basics.bas internal/wasbas/testdata/conformance/gen_list_basics.out internal/wasbas/testdata/conformance/gen_list_sort_filter.bas internal/wasbas/testdata/conformance/gen_list_sort_filter.out internal/wasbas/testdata/conformance/gen_list_values.bas internal/wasbas/testdata/conformance/gen_list_values.out internal/wasbas/testdata/conformance/gen_map_strings.bas internal/wasbas/testdata/conformance/gen_map_strings.out internal/wasbas/testdata/conformance/gen_map_key_kinds.bas internal/wasbas/testdata/conformance/gen_map_key_kinds.out internal/wasbas/testdata/conformance/gen_set_queue_stack.bas internal/wasbas/testdata/conformance/gen_set_queue_stack.out internal/wasbas/testdata/conformance/gen_vec_ops.bas internal/wasbas/testdata/conformance/gen_vec_ops.out internal/wasbas/testdata/conformance/gen_generic_lambdas.bas internal/wasbas/testdata/conformance/gen_generic_lambdas.out internal/wasbas/testdata/conformance/gen_instance_error.bas internal/wasbas/testdata/conformance/gen_instance_error.out
```
Expected:
- **`detect-changes`:** lists only the edited lowering symbols and the new files. If the result is `partial: true` or `truncated: true`, run it again.
- **Commit:** one commit containing the 28 paths above. The message has no `$`, so bash does not expand it.

**For later tasks (Part E):**
- `__Raise` goes through `fs.raise`, so it becomes a catchable RuntimeError at the prelude statement that calls it.
- `$eq_<T>` and `$hash_str` never raise and are called through `genCall`, which gets no unwind check. A TYPE's own `Operator =` is user code: it is called through `callFunc` and may raise.
- `numberClones` gives the statements of every clone an id, so a raise inside an instance reports the template line. That includes the prelude collections.

## Self-review

**Spec coverage against Part 0.**
- **By task:**
  - D1: §8.1, the IR additions, verifier, codegen and interpreter. There is no wasm package edit (change request 5).
  - D2: P4a-1 to P4a-6 and §8.2 for classes, members, properties, operators, `Me`, `Nothing` and `Is`.
  - D3: virtual and interface dispatch, CHA, casts and `TypeOf`.
  - D4: P4a-7 enums, P4a-17 overloads, P4a-18 named arguments, and P4a-19 to P4a-21 (`For Each`, array literals and results, `ParamArray`).
  - D5: P4a-3, P4a-15 and P4a-16 (lambdas, cells, environments, `$call_<k>`).
  - D6: P4a-9 generic instances, §7.3 intrinsics, `$eq_<T>` and `$hash_str`.
- **The §7.2 API** is exercised member by member by D6's `gen_` programs: every List, Map, Set, Queue, Stack, Vec2 and Vec3 member. Queue's error 5 is checked in `TestPreludeIntrinsicsLowering`. The Vec values follow C1's `vec.bas`. The collection calls follow §7.2 exactly, because C-04.md was not available.
- **§9 (exceptions)** belongs to Part E. The hooks it needs are listed in the notes of D1, D5 and D6.
- **§12 rows:**
  - D1: module and verifier tests;
  - D2: 12 `cls_`;
  - D3: 11 `cls_` plus the IR golden `classes`;
  - D4: 15 programs (5 `cls_`, 6 `fn_`, 4 `gen_`);
  - D5: 10 `fn_`;
  - D6: 12 `gen_` plus `intrinsics_test.go`.

  Row C4 is covered by D6's `gen_` programs.
- **Change requests:**
  - CR1: the IR golden path, used in D3;
  - CR2: six tasks in three batches;
  - CR3: empty arrays, in D2 and D4;
  - CR4: explicit upcasts, in D2 and D3;
  - CR5: no wasm package edit;
  - CR6: `$hash_str` is a FuncGen (D6);
  - CR7: the Part C records, used in D5 and D6.
- **Part C change requests:**
  - 10: no Shared initializers in generic classes. D6 has no path for them, and `gen_class_box` uses a zero-initialized Shared field.
  - 11: generic call forms and names. Every program follows them.

**Placeholder scan.**
- There are no TBDs, no TODOs, no "similar to" and no elided code.
- Every new file is complete.
- Every `Old:` block is quoted from the state the earlier tasks leave: the D5 field block, the `run` file loop and the `assignStmtIDs` header in lower.go, and the D5 `call` switch in expr.go.

**Type consistency.**
- **Shared helpers keep one name across tasks:**
  - `callFunc` and `checkNull` (D2);
  - `refTo` (D3);
  - `closureDispatcher` and `groupOf` (D5);
  - `initIDs` and `markInit` (D2). D5's `lambdaStmt` and `lambdaBody` and D6's `numbered` use them too;
  - `genFunc`, which builds every FuncGen.
- **Changes in D6:**
  - `assignStmtIDs` now takes `ast.Node` instead of `*ast.File`. Its callers are `run` and `numberClones`.
  - `preludeIntrinsic` is distinct from the builtin `intrinsic`.
  - `genCall` is used only for functions that never raise.
  - `classDecl` keeps its D2 form.
- **The `lowerer` fields after D6:** `res, info, prog, m, str, checked, stmtIDs, usesData, globals, funcs, structs, classes, initIDs, gen, dispatch, clo, intr, ctx, stopped`.

**Part C assumptions.**
- **Confirmed by C-03.md's D6 record check:**
  - `sema.CheckSource` runs the prelude scan;
  - the prelude files follow the user files in `Result.Files`;
  - an instance's `ClassInfo.Decl` is its clone;
  - `CallIntrinsic` is keyed on a `CallExpr` or a `CallStmt`;
  - each Shared field of a generic class has one symbol per instance in `Program.Shared`. This still matters for `gen_class_box`.
- **Still open until C4 exists:** `collections.bas` must match §7.2 (member names, parameters, Default `Item`, insertion order after a re-add), and `Queue.Dequeue` must raise 5 through `__Raise`. The Step 8 hints and `TestPreludeIntrinsicsLowering` show any difference.
