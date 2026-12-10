# WasBas P5a — Part D: fuel, string builder, inlining, unrolling

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make fuel checks cheaper in IDE-Run and Debug, and give the optimizer three more passes (Part 0 §5.6–§5.8, §6, §7; P5-13, P5-14):
- **D1:** fuel lives in an i32 local in every function that has a fuel check (P5-13, §6.1);
- **D2:** short counted loops lose their back-edge check, and the enclosing check pays for their trips (P5-14, §6.2);
- **D3:** `s = s + x` chains in loops use an rtlib string builder (`strbuild`, §5.6, §7);
- **D4:** small functions are inlined (`inline`, §5.7);
- **D5:** loops with at most 8 trips are unrolled (`unroll`, §5.8).

Program output, error numbers and error lines do not change. D1 and D2 leave Release output byte-identical.

**Architecture:**
- **codegen (D1).**
  - `fctx` gains `fuel` and `hasFuel`. `newFctx` sets `hasFuel` when the function has an `OpFuelDec`, and then allocates the local last (CR D1-2).
  - `emitFunction` loads `$wb_fuel` into the local before `emitFunc`, so the load runs before the region dispatch loop.
  - `OpFuelDec` counts the local down.
  - `OpCall` and `OpCallHost` store the local before their operands and reload it right after the `call`.
  - `ret` stores the local before its operands.
  - Release has no `OpFuelDec`, so nothing changes there.
- **resume (D2).**
  - `insertLoopFuel(m, f, o.Thin)` replaces `insertBackEdgeFuel` in the `LowerContext` fuel loop.
  - It reads `analysis.Loops` and `analysis.Trip` (with CR B-1, Trip also works on L0 `For` loops, so Debug thins too).
  - `insertBackEdgeFuel` and `fuelCheck` keep their signatures. `fuelCheck` wraps the new `fuelCheckWeight`.
  - `compiler` already passes `Thin = FuelThin == nil || *FuelThin` (B3).
- **rtlib and opt (D3).** `rtlib/strbuild.go` registers `rt_sb_new`, `rt_sb_add` and `rt_sb_str`, and `sigType` gains the letter `b`. The late pass `strbuild` rewrites matched concat chains.
- **opt (D4, D5).** `inline` is the round-0 module pass. `unroll` is a late per-function pass.
- **D3–D5 files.** Each pass replaces its B2 stub in full and regenerates the `.l1.ir` goldens in its own Generate step.

**Tech Stack:** Go (module `aurago`), standard library only. Node runs `npm run test:wasbas` and `npm run bench:wasbas`. Git Bash runs the commit helper.

**Tasks and batches** (Part 0 §13):

| Task | Batch | Needs |
|---|---|---|
| D1 | 4 ★ (with C1–C3; no shared file) | B3 |
| D2 | 5 ★ (with C4, C5; no shared file) | D1, B1, B3 |
| D3 | 6 ★ (first) | batch 5 (`opt/loops.go` of C4) |
| D4 | 6 ★ (after D3) | D3 |
| D5 | 6 ★ (after D4) | D4 |

**Files:**
- Modify `internal/wasbas/codegen/locals.go`: the `fctx` fields `fuel` and `hasFuel`, the fuel local in `newFctx`, `fuelLoad`/`fuelStore`, and the store in `ret` (D1)
- Modify `internal/wasbas/codegen/select.go`: `OpFuelDec` on the local, and store/reload around `OpCall` and `OpCallHost` (D1)
- Modify `internal/wasbas/codegen/resumable.go`: the entry load in `emitFunction` (D1)
- Create `internal/wasbas/codegen/fuel_test.go`: the decoded-body test of §11 D1 (CR D1-1) (D1)
- Modify `internal/wasbas/resume/fuel.go`: `fuelCheckWeight`, `insertLoopFuel`, `fuelThinTrips`, `fuelSplit` (D2)
- Modify `internal/wasbas/resume/resume.go`: the fuel loop calls `insertLoopFuel(m, f, o.Thin)` (D2)
- Create `internal/wasbas/resume/thin_test.go`: the thinning tests of §11 D2 (D2)
- Create `internal/wasbas/rtlib/strbuild.go`: `rt_sb_new`, `rt_sb_add`, `rt_sb_str`, `SBType` (D3)
- Modify `internal/wasbas/rtlib/rtlib.go`: `sigType` letter `b` (D3)
- Modify `internal/wasbas/opt/strbuild.go`: full rewrite of the B2 stub, the `strbuild` pass (D3)
- Create `internal/wasbas/opt/strbuild_test.go` (D3)
- Modify `internal/wasbas/opt/inline.go`: full rewrite of the B2 stub, the `inline` pass (D4)
- Create `internal/wasbas/opt/inline_test.go` (D4)
- Modify `internal/wasbas/opt/unroll.go`: full rewrite of the B2 stub, the `unroll` pass (D5)
- Create `internal/wasbas/opt/unroll_test.go` (D5)
- Create up to two programs each, with their `.out` files: `internal/wasbas/testdata/conformance/opt_strbuild_*.bas` (D3), `opt_inline_*.bas` (D4) and `opt_unroll_*.bas` (D5)
- Modify the regenerated `internal/wasbas/testdata/ir/*.l1.ir` files that change (D3, D4, D5)
---

## Part 0 change requests

### CR D1-1: the §11 D1 test counts reads and writes of `$wb_fuel` separately

**Proposed change.** In §11, row D1, replace the test text with:

> `codegen/fuel_test.go`: IDE-Run build of a loop function.
> - In every function with a `fuel.dec`:
>   - the decoded body starts with `global.get $wb_fuel; local.set F`;
>   - it has exactly 1 + C `global.get $wb_fuel` and C + R `global.set $wb_fuel` (C = `OpCall` + `OpCallHost` values, R = `TermReturn` blocks);
>   - every later `global.get $wb_fuel` directly follows a `call` and is followed by `local.set F`;
>   - every `global.set $wb_fuel` directly follows `local.get F`;
>   - every `fuel.dec` is `local.get F; i32.const w; i32.sub; local.tee F; i32.const 0; i32.lt_s`.
> - A function without `fuel.dec` never reads or writes `$wb_fuel`.
>
> `npm run test:wasbas`

**Evidence:**
- §6.1 has a store before every call and every return, and a reload after every call. So the reads and the writes differ in number:
  - reads: one at entry plus one per call;
  - writes: one per call plus one per return. `ret` (`codegen/locals.go:184`) runs once for each `TermReturn` (`codegen/structure.go:165`).
  - "1 + (2 × call sites) pairs" has no term for returns.
- The slow block of every back-edge check calls `wb.slice` (`resume/fuel.go:61-66`), and that block is inside the loop.
  - §6.1 requires a reload after that call, so every fuelled loop contains one `global.get $wb_fuel`.
  - "No `global.get $wb_fuel` inside the loop" can hold only on the fast path. The rule "every later read directly follows a call" states exactly that.

**Reason.** With this wording the test checks §6.1 as written, and it can pass.

### CR D1-2: `newFctx` allocates the fuel local

**Proposed change.** In §6.1 "Entry", replace the first sub-bullet with:

> `newFctx` (`codegen/locals.go:31`) sets `hasFuel` when any value of f is `OpFuelDec`. It then allocates `fuel = fc.newLocal(wasm.I32)` as its last local.

The second sub-bullet stays: `emitFunction` emits `global.get $wb_fuel; local.set fuel` before `emitFunc`.

**Evidence:**
- Three emitters build bodies with `newFctx` and no `emitFunction`:
  - `straight` (`codegen/codegen_test.go:134`);
  - `structured` (`codegen/structure_test.go:11`);
  - the emitter of `TestFixedEntries` (`codegen/structure_test.go:136`).
- `straight` emits `selectModule`'s `Calc` in `TestSelectValidates`, and `Calc` has an `OpFuelDec` (`codegen_test.go:278`).
- If only `emitFunction` allocated the local, the new `OpFuelDec` code would read local 0 in those emitters.
- No local is allocated between `newFctx`'s return and the first statement of `emitFunction`, so the index is the one §6.1 gives.

**Reason.** One place decides the local, and every emitter that uses `newFctx` gets a valid one.

### Task D1: fuel in a local (codegen)

**Files:**
- Modify: `internal/wasbas/codegen/locals.go`, `internal/wasbas/codegen/select.go`, `internal/wasbas/codegen/resumable.go`
- Test: `internal/wasbas/codegen/fuel_test.go` (new)

**Batch:** 4 ★, next to C1–C3. D1 shares no file with them.

**Minimal tests:** the one test of §11 D1, in the wording of CR D1-1 (`TestFuelLocal`). Further checks:
- the existing codegen package: `TestEndToEndPrograms` builds every `testdata/l2` and conformance program in Debug, IDE-Run and Release, validates each module, and compares two IDE-Run compilations;
- one Release byte-identity comparison (Step 9);
- `npm run test:wasbas`;
- one bench run as a smoke test.

No existing test breaks:
- `TestSelectValidates` uses `straight`, and `newFctx` now allocates the local there (CR D1-2).
- `TestLocalsPoolAndMarks` builds a function without `OpFuelDec`, so it still has one local and its mark is still at offset 0.
- `TestEmitDebugMap` is Release.

**Call sites and exits** (verified in the code):
- **Calls:**
  - `OpCall`: user calls and the resume `again` re-calls in state blocks;
  - `OpCallHost`: through `callHost`, including its `$wb_scratch_put` before and its `$wb_scratch_get` after the host call. The `wb.slice` call of every slow block is an `OpCallHost`.
  - All of these go through `value` (`select.go:238-242`).
- **Codegen-internal calls** need no rule (§6.1): `$wb_push` (`OpSaveFrame`), `$wb_pop` (`OpLoadFrame`), and `rt_error` (`raiseIf`, `OpRaise`).
- **Exits:** the only exit is `fc.ret` from `TermReturn` (`structure.go:165`). Normal returns, mode-1 unwind returns and the resumable save-and-return paths are all `TermReturn`. `TermUnreachable` traps.

- [ ] **Step 1: Impact analysis for the symbols this task edits**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "fctx" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "newFctx" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "emitFunction" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "value" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "ret" --direction upstream --repo .
```
Expected: LOW, MEDIUM or UNKNOWN for the WasBas entries.
- `fctx`, `newFctx` and `emitFunction` are unexported, so every caller is in `internal/wasbas/codegen`.
- `value` and `ret` are ambiguous names (Part 0 §12). Judge only the entries in `internal/wasbas/codegen/select.go` and `internal/wasbas/codegen/locals.go`.
- On HIGH or CRITICAL for a WasBas entry, stop and report.
- On UNKNOWN, or when GitNexus resolves to another symbol, confirm with the command below and go on.

```bash
git grep -n "newFctx(\|emitFunction(\|fc\.value(\|fc\.ret(" -- internal/wasbas/codegen
```
Expected:
- `newFctx(`: `locals.go` (the definition), `resumable.go`, `codegen_test.go` (twice), `structure_test.go` (twice);
- `emitFunction(`: `resumable.go` (the definition), `codegen.go`, `structure_test.go`;
- `fc.value(`: `locals.go`;
- `fc.ret(`: `structure.go`, `codegen_test.go`.

- [ ] **Step 2: Write the failing test**

File: `internal/wasbas/codegen/fuel_test.go`
```go
package codegen

import (
	"slices"
	"testing"

	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/lower"
	"aurago/internal/wasbas/opt"
	"aurago/internal/wasbas/resume"
	"aurago/internal/wasbas/sema"
	"aurago/internal/wasbas/wasm"
)

// fuelSrc has one fuelled function with a loop; $main calls it and prints through rtlib helpers.
const fuelSrc = "Function Total(n As Integer) As Integer\n" +
	"  Dim i As Integer, s As Integer\n" +
	"  For i = 1 To n\n" +
	"    s += i\n" +
	"  Next\n" +
	"  Total = s\n" +
	"End Function\n" +
	"Print Total(100)\n"

// insn is one decoded instruction: the opcode (the prefix byte for 0xFB and 0xFC) and its first
// immediate (an index, a constant or the sub-opcode), or 0 when it has none.
type insn struct {
	op  byte
	imm int64
}

// decodeInsns splits a code body into instructions. It knows every instruction the wasm.Asm
// helpers can emit and fails the test on any other opcode.
func decodeInsns(t *testing.T, code []byte) []insn {
	t.Helper()
	pc := 0
	leb := func(signed bool) int64 {
		var x int64
		var shift uint
		for {
			if pc >= len(code) {
				t.Fatalf("LEB128 at byte %d runs past the end of the body", pc)
			}
			b := code[pc]
			pc++
			x |= int64(b&0x7f) << shift
			shift += 7
			if b&0x80 == 0 {
				if signed && shift < 64 && b&0x40 != 0 {
					x |= int64(-1) << shift
				}
				return x
			}
		}
	}
	valType := func() {
		if pc < len(code) && (code[pc] == 0x63 || code[pc] == 0x64) {
			pc++
		}
		leb(true)
	}
	var out []insn
	for pc < len(code) {
		op := code[pc]
		pc++
		in := insn{op: op}
		switch {
		case op == wasm.OpBlock, op == wasm.OpLoop, op == wasm.OpIf:
			valType()
		case op <= wasm.OpElse, op == wasm.OpEnd, op == wasm.OpReturn, op == wasm.OpDrop, op == wasm.OpSelect,
			op >= wasm.OpI32Eqz && op <= wasm.OpI64Extend32S, op == wasm.OpRefIsNull, op == wasm.OpRefEq:
		case op == wasm.OpBr, op == wasm.OpBrIf, op == wasm.OpCall, op == wasm.OpRefFunc,
			op >= wasm.OpLocalGet && op <= wasm.OpGlobalSet:
			in.imm = leb(false)
		case op == wasm.OpBrTable:
			for n := leb(false); n >= 0; n-- {
				leb(false)
			}
		case op == wasm.OpSelectT:
			for n := leb(false); n > 0; n-- {
				valType()
			}
		case op == wasm.OpI32Const, op == wasm.OpI64Const, op == wasm.OpRefNull:
			in.imm = leb(true)
		case op == wasm.OpF32Const:
			pc += 4
		case op == wasm.OpF64Const:
			pc += 8
		case op >= wasm.OpI32Load && op <= wasm.OpI64Store32:
			leb(false)
			leb(false)
		case op == wasm.OpMemorySize, op == wasm.OpMemoryGrow:
			pc++
		case op == wasm.OpPrefixGC:
			sub := uint32(leb(false))
			in.imm = int64(sub)
			switch sub {
			case wasm.GCArrayLen, wasm.GCAnyConvertExtern, wasm.GCExternConvertAny, wasm.GCRefI31, wasm.GCI31GetS, wasm.GCI31GetU:
			case wasm.GCStructNew, wasm.GCStructNewDefault, wasm.GCArrayNew, wasm.GCArrayNewDefault, wasm.GCArrayGet,
				wasm.GCArrayGetS, wasm.GCArrayGetU, wasm.GCArraySet, wasm.GCArrayFill,
				wasm.GCRefTest, wasm.GCRefTestNull, wasm.GCRefCast, wasm.GCRefCastNull:
				leb(true)
			case wasm.GCStructGet, wasm.GCStructGetS, wasm.GCStructGetU, wasm.GCStructSet, wasm.GCArrayNewFixed,
				wasm.GCArrayNewData, wasm.GCArrayNewElem, wasm.GCArrayCopy, wasm.GCArrayInitData, wasm.GCArrayInitElem:
				leb(false)
				leb(false)
			case wasm.GCBrOnCast, wasm.GCBrOnCastFail:
				pc++
				leb(false)
				leb(true)
				leb(true)
			default:
				t.Fatalf("GC sub-opcode %d is not handled", sub)
			}
		case op == wasm.OpPrefixMisc:
			sub := uint32(leb(false))
			in.imm = int64(sub)
			switch sub {
			case wasm.MiscI32TruncSatF32S, wasm.MiscI32TruncSatF32U, wasm.MiscI32TruncSatF64S, wasm.MiscI32TruncSatF64U,
				wasm.MiscI64TruncSatF32S, wasm.MiscI64TruncSatF32U, wasm.MiscI64TruncSatF64S, wasm.MiscI64TruncSatF64U:
			case wasm.MiscDataDrop, wasm.MiscMemoryFill:
				leb(false)
			case wasm.MiscMemoryInit, wasm.MiscMemoryCopy:
				leb(false)
				leb(false)
			default:
				t.Fatalf("misc sub-opcode %d is not handled", sub)
			}
		default:
			t.Fatalf("opcode 0x%02x at byte %d is not handled", op, pc-1)
		}
		out = append(out, in)
	}
	return out
}

// TestFuelLocal builds fuelSrc for IDE-Run and checks the fuel contract (P5 Part 0 §6.1, §11 D1 in
// the wording of CR D1-1) on every decoded body of an IR function: a function with a fuel.dec loads
// $wb_fuel into a local first, reloads it right after every call, stores it right before every call
// and return, and counts the local down; a function without a fuel.dec never touches $wb_fuel.
func TestFuelLocal(t *testing.T) {
	res := sema.CheckSource("fuel.bas", fuelSrc, sema.DefaultOptions())
	if res.HasErrors() {
		t.Fatal("sema errors")
	}
	m, diags := lower.Program(res)
	if len(diags) > 0 || m == nil {
		t.Fatalf("lower: %+v", diags)
	}
	if err := opt.Run(m, opt.BaseOptions()); err != nil {
		t.Fatalf("opt: %v", err)
	}
	if err := resume.Lower(m, resume.Options{Profile: ir.ProfileIDERun}); err != nil {
		t.Fatalf("resume.Lower: %v", err)
	}
	out, err := Emit(m, Options{Profile: ir.ProfileIDERun})
	if err != nil {
		t.Fatalf("Emit: %v", err)
	}
	if err := wasm.Validate(out.Wasm); err != nil {
		t.Fatalf("Validate: %v", err)
	}
	mod, err := wasm.Decode(out.Wasm)
	if err != nil {
		t.Fatalf("Decode: %v", err)
	}
	gFuel := int64(len(m.Globals) + 1)
	fuelled := 0
	for i, f := range m.Funcs {
		calls, rets, decs := 0, 0, 0
		for _, b := range f.RPO() {
			for _, v := range b.Values {
				switch v.Op {
				case ir.OpCall, ir.OpCallHost:
					calls++
				case ir.OpFuelDec:
					decs++
				}
			}
			if b.Term.Kind == ir.TermReturn {
				rets++
			}
		}
		ins := decodeInsns(t, mod.Code[i].Body)
		var gets, sets []int
		for k, in := range ins {
			switch {
			case in.op == wasm.OpGlobalGet && in.imm == gFuel:
				gets = append(gets, k)
			case in.op == wasm.OpGlobalSet && in.imm == gFuel:
				sets = append(sets, k)
			}
		}
		if decs == 0 {
			if len(gets)+len(sets) > 0 {
				t.Errorf("%s has no fuel.dec but reads $wb_fuel %d times and writes it %d times", f.Name, len(gets), len(sets))
			}
			continue
		}
		fuelled++
		if len(gets) == 0 || gets[0] != 0 || len(ins) < 2 || ins[1].op != wasm.OpLocalSet {
			t.Fatalf("%s: the body does not start with global.get $wb_fuel; local.set", f.Name)
		}
		fuel := ins[1].imm
		if len(gets) != 1+calls || len(sets) != calls+rets {
			t.Errorf("%s: %d reads and %d writes of $wb_fuel, want %d and %d (%d calls, %d returns)",
				f.Name, len(gets), len(sets), 1+calls, calls+rets, calls, rets)
		}
		for _, k := range gets[1:] {
			if ins[k-1].op != wasm.OpCall || k+1 >= len(ins) || ins[k+1] != (insn{op: wasm.OpLocalSet, imm: fuel}) {
				t.Errorf("%s: global.get $wb_fuel at instruction %d is not a reload right after a call", f.Name, k)
			}
		}
		for _, k := range sets {
			if ins[k-1] != (insn{op: wasm.OpLocalGet, imm: fuel}) {
				t.Errorf("%s: global.set $wb_fuel at instruction %d does not store the fuel local", f.Name, k)
			}
		}
		dec := []insn{
			{op: wasm.OpLocalGet, imm: fuel},
			{op: wasm.OpI32Const, imm: 1},
			{op: wasm.OpI32Sub},
			{op: wasm.OpLocalTee, imm: fuel},
			{op: wasm.OpI32Const},
			{op: wasm.OpI32LtS},
		}
		n := 0
		for k := 0; k+len(dec) <= len(ins); k++ {
			if slices.Equal(ins[k:k+len(dec)], dec) {
				n++
			}
		}
		if n != decs {
			t.Errorf("%s: %d fuel.dec sequences on the local, want %d", f.Name, n, decs)
		}
	}
	if fuelled == 0 {
		t.Fatal("no function has a fuel.dec; Total should have one on its loop back edge")
	}
}
```

- [ ] **Step 3: Run the test and expect the failure**

```bash
go test ./internal/wasbas/codegen/ -run '(?i)(TestFuelLocal)' -count=1
```
Expected: FAIL with `fuel_test.go:<line>: Total: the body does not start with global.get $wb_fuel; local.set` and `FAIL	aurago/internal/wasbas/codegen`. Today `fuel.dec` works on the global, and `Total`'s body starts with the mode check.

- [ ] **Step 4: Build the Release baseline (scratch files outside the repo)**

These steps build the CLI before and after the edit and compare the Release output of the whole conformance corpus and of the nine bench programs. The inputs are copied first, so new programs that other batch-4 tasks add do not change the input set. Run this step right before Step 5, and Step 9 right after Step 7, so the window for foreign edits stays short.

```bash
rm -rf C:/disposable/wasbas/p5/d1-check && mkdir -p C:/disposable/wasbas/p5/d1-check
cp -r internal/wasbas/testdata/conformance C:/disposable/wasbas/p5/d1-check/suite
cp -r internal/wasbas/testdata/bench C:/disposable/wasbas/p5/d1-check/bench
go build -o C:/disposable/wasbas/p5/d1-check/before.exe ./cmd/wasbas-dev
```
Expected: no output, exit 0.

- [ ] **Step 5: Implement the fuel local in `locals.go`**

Edit: `internal/wasbas/codegen/locals.go`
Old:
```go
	temps   map[string][]uint32
	marks   [][2]int
	err     error
}
```
New:
```go
	temps   map[string][]uint32
	marks   [][2]int
	err     error
	// fuel is the i32 local that caches $wb_fuel; hasFuel is set when f has an OpFuelDec
	// (P5 Part 0 §6.1).
	fuel    uint32
	hasFuel bool
}
```

Edit: `internal/wasbas/codegen/locals.go`
Old:
```go
// newFctx assigns locals: entry params are the wasm params, other block
// params and escaping values get their own local, block-local values share
// per-type pools, tuples get one local per element, unused values none.
```
New:
```go
// newFctx assigns locals: entry params are the wasm params, other block
// params and escaping values get their own local, block-local values share
// per-type pools, tuples get one local per element, unused values none.
// A function with an OpFuelDec gets one more i32 local, allocated last, that
// caches $wb_fuel (P5 Part 0 §6.1).
```

Edit: `internal/wasbas/codegen/locals.go`
Old:
```go
	for _, b := range f.Blocks {
		for j, v := range b.Values {
			for _, x := range v.Args {
				note(x, b, j)
			}
		}
		end := len(b.Values)
```
New:
```go
	for _, b := range f.Blocks {
		for j, v := range b.Values {
			if v.Op == ir.OpFuelDec {
				fc.hasFuel = true
			}
			for _, x := range v.Args {
				note(x, b, j)
			}
		}
		end := len(b.Values)
```

Edit: `internal/wasbas/codegen/locals.go`
Old:
```go
		for _, x := range order {
			release(x)
		}
	}
	return fc
}
```
New:
```go
		for _, x := range order {
			release(x)
		}
	}
	if fc.hasFuel {
		fc.fuel = fc.newLocal(wasm.I32)
	}
	return fc
}
```

Edit: `internal/wasbas/codegen/locals.go`
Old:
```go
func (fc *fctx) ret(args []*ir.Value) {
	for _, x := range args {
		fc.get(x)
	}
	fc.a.Return()
}
```
New:
```go
// ret stores the cached fuel and returns args.
func (fc *fctx) ret(args []*ir.Value) {
	fc.fuelStore()
	for _, x := range args {
		fc.get(x)
	}
	fc.a.Return()
}

// fuelLoad copies $wb_fuel into the fuel local: at function entry and right after every call,
// because callees spend fuel, wb.slice refills it and wb_stop zeroes it.
func (fc *fctx) fuelLoad() {
	if fc.hasFuel {
		fc.a.GlobalGet(fc.g.gFuel)
		fc.a.LocalSet(fc.fuel)
	}
}

// fuelStore copies the fuel local back to $wb_fuel, right before every call and every return.
func (fc *fctx) fuelStore() {
	if fc.hasFuel {
		fc.a.LocalGet(fc.fuel)
		fc.a.GlobalSet(fc.g.gFuel)
	}
}
```

- [ ] **Step 6: Implement the call and fuel.dec rules in `select.go`**

Edit: `internal/wasbas/codegen/select.go`
Old:
```go
	case ir.OpCall:
		fc.args(v)
		a.Call(g.funcBase + uint32(v.Func.Index))
	case ir.OpCallHost:
		fc.callHost(v)
```
New:
```go
	case ir.OpCall:
		fc.fuelStore()
		fc.args(v)
		a.Call(g.funcBase + uint32(v.Func.Index))
		fc.fuelLoad()
	case ir.OpCallHost:
		fc.fuelStore()
		fc.callHost(v)
		fc.fuelLoad()
```

Edit: `internal/wasbas/codegen/select.go`
Old:
```go
	case ir.OpFuelDec:
		a.GlobalGet(g.gFuel)
		a.I32Const(int32(v.AuxInt))
		a.Op(wasm.OpI32Sub)
		a.GlobalSet(g.gFuel)
		a.GlobalGet(g.gFuel)
		a.I32Const(0)
		a.Op(wasm.OpI32LtS)
```
New:
```go
	case ir.OpFuelDec:
		// The fuel local caches $wb_fuel (P5 Part 0 §6.1); newFctx allocates it in every
		// function that has an OpFuelDec.
		a.LocalGet(fc.fuel)
		a.I32Const(int32(v.AuxInt))
		a.Op(wasm.OpI32Sub)
		a.LocalTee(fc.fuel)
		a.I32Const(0)
		a.Op(wasm.OpI32LtS)
```

- [ ] **Step 7: Load the fuel local at entry in `resumable.go`**

Edit: `internal/wasbas/codegen/resumable.go`
Old:
```go
func (g *gen) emitFunction(f *ir.Func) (wasm.FuncBody, [][2]int, error) {
	fc := newFctx(g, f)
	var fixed []*ir.Block
```
New:
```go
func (g *gen) emitFunction(f *ir.Func) (wasm.FuncBody, [][2]int, error) {
	fc := newFctx(g, f)
	// The fuel local is loaded before the region dispatch loop, so a rewind re-entry
	// reads the refilled $wb_fuel before it jumps to its state.
	fc.fuelLoad()
	var fixed []*ir.Block
```

- [ ] **Step 8: Run the tests and expect PASS**

```bash
go test ./internal/wasbas/codegen/ -run '(?i)(TestFuelLocal|TestSelectValidates|TestLocalsPoolAndMarks)' -count=1 -v
```
Expected: `--- PASS: TestFuelLocal`, `--- PASS: TestSelectValidates`, `--- PASS: TestLocalsPoolAndMarks`, then `ok  	aurago/internal/wasbas/codegen`.

```bash
go test ./internal/wasbas/codegen/ -count=1
```
Expected: `ok  	aurago/internal/wasbas/codegen`. `TestEndToEndPrograms` validates every `testdata/l2` and conformance program in Debug, IDE-Run and Release, and finds the two IDE-Run compilations identical.

- [ ] **Step 9: Check that Release output is byte-identical**

```bash
go build -o C:/disposable/wasbas/p5/d1-check/after.exe ./cmd/wasbas-dev
cd C:/disposable/wasbas/p5/d1-check
for v in before after; do
  ./$v.exe build-suite --suite suite --out out-$v --profiles release > build-$v.log 2>&1 || echo "build-suite with $v.exe failed, see build-$v.log"
  for f in bench/*.bas; do
    ./$v.exe build --profile release -o out-$v/bench-$(basename "$f" .bas).wasm "$f" || echo "build of $f with $v.exe failed"
  done
done
diff -r out-before out-after && echo RELEASE-IDENTICAL
```
Expected: exactly one line, `RELEASE-IDENTICAL`.
- If `diff` lists files, D1 changed Release output. Stop and report.
- **One exception.** If `git status --short -- internal/wasbas cmd/wasbas-dev` shows changes from another task between Step 4 and this step, outside D1's four paths, the comparison is void. Report that instead.

- [ ] **Step 10: Run the Node harness and the bench smoke run**

```bash
npm run test:wasbas
```
Expected: exit 0. The last two lines are:
- `wasbas: number cross-check <N> values OK`;
- `wasbas: <cases> cases, <runs> runs, <demos> demos OK`.

Every case runs as debug, ide (plus chaos seeds 1, 2 and 3) and release. The chaos runs refill fuel inside `wb.slice` and suspend at random, so they exercise the reload after every call.

```bash
npm run bench:wasbas -- --runs 1
```
Expected: exit 0, no `FAIL` line, and stdout ends with `wasbas bench: OK`. Every checksum equals the JS reference. The `ide ms` and `debug ms` columns are recorded for E1 and not judged here.

- [ ] **Step 11 (optional): Stop in a real browser**

```bash
AURAGO_RUN_BROWSER_SMOKE=1 go test ./internal/server -run '(?i)(TestWasBasGraphicsBrowser)' -count=1 -timeout 15m
```
Expected: `ok  	aurago/internal/server`. The test requires Stop within 2000 ms. If Chrome cannot start from this shell, record "browser Stop test not run" in the report for the user's manual check.

- [ ] **Step 12: Format and vet**

```bash
gofmt -l internal/wasbas/codegen
go vet ./internal/wasbas/codegen
```
Expected: no output from either command, exit 0.

- [ ] **Step 13: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "perf(wasbas): keep fuel in a local in fuelled functions" -- internal/wasbas/codegen/locals.go internal/wasbas/codegen/select.go internal/wasbas/codegen/resumable.go internal/wasbas/codegen/fuel_test.go
```
Expected:
- detect-changes lists the changed codegen symbols (`fctx`, `newFctx`, `ret`, `fuelLoad`, `fuelStore`, `value`, `emitFunction`). PARTIAL is expected because of foreign dirty files; note it in the report.
- The helper prints the new commit with exactly these four files.

### Task D2: fuel thinning (resume)

**Files:**
- Modify: `internal/wasbas/resume/fuel.go`, `internal/wasbas/resume/resume.go`
- Test: `internal/wasbas/resume/thin_test.go` (new)

**Batch:** 5 ★, next to C4 and C5. D2 shares no file with them. B3 already added `Options.Thin` and the compiler wiring (`Thin: o.FuelThin == nil || *o.FuelThin`).

**Minimal tests:** exactly the tests of §11 D2:
- `TestThinLoops`: in `For k = 1 To 8` inside an endless `Do`, the inner loop has no `fuel.dec` and the outer back edge has weight 9. A top-level `For k = 1 To 100` gets one exit check of weight 100.
- `TestThinOff`: `Thin: false` gives today's counts.

No conformance programs. Further checks:
- the resume and compiler packages;
- the Go conformance run, which includes `pass-fuelthin` (L2 IDE-Run, chaos seed 1);
- `npm run test:wasbas`, whose endless cases must still yield;
- one bench smoke run.

No existing test breaks. `TestBackEdgeFuel` calls `insertBackEdgeFuel`, which is unchanged. `TestLowerProfiles`, `TestChaosAgainstL0`, `TestOnErrorUnderTry` and `codegen`'s `compileProgram` call `Lower` with `Options{Profile: p}`, so Thin is false and they get today's checks. `TestL2Goldens` is Release.

**Design** (Part 0 §6.2; the invariant is in the doc comment of `insertLoopFuel`):
- **Fallback.** Without `thin`, or with `Loops(f).Irreducible`, `insertLoopFuel` returns `insertBackEdgeFuel(m, f)`. It does the same when no loop is thin; the general path would then give exactly that output (weight 1 on every back edge, in the same order).
- **Before any edit.** `Loops`, `Trip` and `backEdges` are computed before any block changes. Trip reads the forest's predecessor lists, so the forest must not go stale.
- **Thin loop.**
  - The loop has no `Children`.
  - Its blocks have no `OpCall` or `OpCallHost`. This is checked first, because it is cheap.
  - `Trip` is known, with `1 ≤ N ≤ 256`. T = N.
- **Back edges** into a thin header get no check. Every other DFS back edge, into header h, gets `fuelCheckWeight` with weight `1 + Σ T` over the thin loops whose `Parent.Header == h`.
- **Exit edges** of a thin loop without a parent each get a check of weight T.
  - Such an edge is never a back edge: in a reducible function, it would put the loop inside the loop of its target, so the loop would have a parent.
  - The exits of two orphan loops never coincide.
  - So no edge is split twice.
- **Stop.** Every cycle that is not inside one thin loop keeps a checked back edge. Between two checks a function runs at most the bounded trips of the thin loops it passes on an acyclic path. `wb_stop` zeroes the fuel, and the next check calls `wb.slice`.
- **Determinism.** Maps are used for lookups only. All iteration runs over `fo.Loops`, `l.Exits` and `backEdges(f)`, which are slices.

- [ ] **Step 1: Impact analysis for the symbols this task edits**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "fuelCheck" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "LowerContext" --direction upstream --repo .
```
Expected:
- **`fuelCheck`:** LOW or UNKNOWN. Its callers are `insertBackEdgeFuel` and `insertEntryFuel` in `resume/fuel.go`.
- **`LowerContext`:** MEDIUM is likely. Its callers are `resume.Lower`, `compiler/compiler.go` and `compiler/cancel_test.go`, and through `compiler` the CLI and the service facade. The signature stays the same, and every caller with `Thin` false gets today's checks.
- On HIGH or CRITICAL, stop and report.
- On UNKNOWN, confirm with the command below and go on.

```bash
git grep -n "fuelCheck(\|LowerContext(" -- internal/wasbas
```
Expected:
- `fuelCheck(`: `resume/fuel.go` three times (the definition and two calls);
- `LowerContext(`: `resume/resume.go` twice (the definition and the call in `Lower`), one line in `compiler/compiler.go`, one in `compiler/cancel_test.go`.

- [ ] **Step 2: Write the failing tests**

File: `internal/wasbas/resume/thin_test.go`
```go
package resume

import (
	"slices"
	"testing"

	"aurago/internal/wasbas/analysis"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/lower"
	"aurago/internal/wasbas/sema"
)

// thinSrc: ThinSpin runs For k = 1 To 8 inside an endless Do; ThinCount runs a top-level
// For k = 1 To 100 and prints the sum after the loop.
const thinSrc = "Sub ThinSpin()\n" +
	"  Dim s As Integer\n" +
	"  Dim k As Integer\n" +
	"  Do\n" +
	"    For k = 1 To 8\n" +
	"      s = k + 1\n" +
	"    Next\n" +
	"  Loop\n" +
	"End Sub\n" +
	"Sub ThinCount()\n" +
	"  Dim s As Integer\n" +
	"  Dim k As Integer\n" +
	"  For k = 1 To 100\n" +
	"    s = s + k\n" +
	"  Next\n" +
	"  Print s\n" +
	"End Sub\n" +
	"ThinCount\n" +
	"ThinSpin\n"

// thinModule lowers thinSrc to L0, the level Debug builds lower from.
func thinModule(t *testing.T) *ir.Module {
	t.Helper()
	res := sema.CheckSource("thin.bas", thinSrc, sema.DefaultOptions())
	if res.HasErrors() {
		t.Fatal("sema errors")
	}
	m, diags := lower.Program(res)
	if len(diags) > 0 || m == nil {
		t.Fatalf("lower: %+v", diags)
	}
	return m
}

// thinDecs lists the fuel.dec values of f in block order.
func thinDecs(f *ir.Func) []*ir.Value {
	var out []*ir.Value
	for _, b := range f.Blocks {
		for _, v := range b.Values {
			if v.Op == ir.OpFuelDec {
				out = append(out, v)
			}
		}
	}
	return out
}

// thinWeights lists the fuel.dec weights of every function of m, sorted.
func thinWeights(m *ir.Module) []int64 {
	var out []int64
	for _, f := range m.Funcs {
		for _, v := range thinDecs(f) {
			out = append(out, v.AuxInt)
		}
	}
	slices.Sort(out)
	return out
}

// TestThinLoops (P5 Part 0 §6.2): the inner For of ThinSpin has no check and its 8 trips are paid
// on the outer back edge (weight 9); the top-level For of ThinCount gets one exit check of weight 100.
func TestThinLoops(t *testing.T) {
	m := thinModule(t)
	spin, count := m.FuncByName("ThinSpin"), m.FuncByName("ThinCount")
	if spin == nil || count == nil {
		t.Fatal("ThinSpin or ThinCount is missing")
	}
	fo := analysis.Loops(spin)
	if len(fo.Loops) != 2 || fo.Loops[1].Parent != fo.Loops[0] {
		t.Fatalf("ThinSpin: %d loops, want an outer Do with one inner For\n%s", len(fo.Loops), ir.PrintFunc(m, spin))
	}
	outer := fo.Loops[0].Header
	if n := insertLoopFuel(m, spin, true); n != 1 {
		t.Fatalf("ThinSpin: insertLoopFuel = %d, want 1\n%s", n, ir.PrintFunc(m, spin))
	}
	if d := thinDecs(spin); len(d) != 1 || d[0].AuxInt != 9 || d[0].Block.Term.Succs[1].To != outer {
		t.Fatalf("ThinSpin: want one check of weight 9 on the outer back edge\n%s", ir.PrintFunc(m, spin))
	}
	fc := analysis.Loops(count)
	if len(fc.Loops) != 1 || len(fc.Loops[0].Exits) != 1 {
		t.Fatalf("ThinCount: %d loops, want one For with one exit\n%s", len(fc.Loops), ir.PrintFunc(m, count))
	}
	exit := fc.Loops[0].Exits[0].To()
	if n := insertLoopFuel(m, count, true); n != 1 {
		t.Fatalf("ThinCount: insertLoopFuel = %d, want 1\n%s", n, ir.PrintFunc(m, count))
	}
	if d := thinDecs(count); len(d) != 1 || d[0].AuxInt != 100 || d[0].Block.Term.Succs[1].To != exit {
		t.Fatalf("ThinCount: want one exit check of weight 100\n%s", ir.PrintFunc(m, count))
	}
}

// TestThinOff: Lower without Thin keeps today's weight-1 check on every back edge (two in ThinSpin,
// one in ThinCount); with Thin the same module gets the two thinned checks.
func TestThinOff(t *testing.T) {
	for _, c := range []struct {
		thin bool
		want []int64
	}{
		{false, []int64{1, 1, 1}},
		{true, []int64{9, 100}},
	} {
		m := thinModule(t)
		if err := Lower(m, Options{Profile: ir.ProfileDebug, Thin: c.thin}); err != nil {
			t.Fatalf("Thin %v: %v", c.thin, err)
		}
		if got := thinWeights(m); !slices.Equal(got, c.want) {
			t.Errorf("Thin %v: fuel.dec weights %v, want %v", c.thin, got, c.want)
		}
	}
}
```

- [ ] **Step 3: Run the tests and expect the failure**

```bash
go test ./internal/wasbas/resume/ -run '(?i)(TestThinLoops|TestThinOff)' -count=1
```
Expected: FAIL to build, with `thin_test.go:<line>:<col>: undefined: insertLoopFuel` and `FAIL	aurago/internal/wasbas/resume [build failed]`.

- [ ] **Step 4: Implement `fuelCheckWeight` and `insertLoopFuel` in `fuel.go`**

Edit: `internal/wasbas/resume/fuel.go`
Old:
```go
import (
	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/ir"
)
```
New:
```go
import (
	"aurago/internal/wasbas/analysis"
	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/ir"
)
```

Edit: `internal/wasbas/resume/fuel.go`
Old:
```go
func fuelCheck(m *ir.Module, c *ir.Block, to *ir.Block, args []*ir.Value) {
	dec := c.NewValue(ir.OpFuelDec, ir.I32)
	dec.AuxInt = fuelWeight
```
New:
```go
func fuelCheck(m *ir.Module, c *ir.Block, to *ir.Block, args []*ir.Value) {
	fuelCheckWeight(m, c, to, args, fuelWeight)
}

// fuelCheckWeight is fuelCheck with the fuel weight w > 0: the check pays for w units of work.
func fuelCheckWeight(m *ir.Module, c *ir.Block, to *ir.Block, args []*ir.Value, w int64) {
	dec := c.NewValue(ir.OpFuelDec, ir.I32)
	dec.AuxInt = w
```

Edit: `internal/wasbas/resume/fuel.go`
Old:
```go
	entry.Term = ir.Terminator{}
	fuelCheck(m, entry, body, nil)
	f.ComputePreds()
}
```
New:
```go
	entry.Term = ir.Terminator{}
	fuelCheck(m, entry, body, nil)
	f.ComputePreds()
}

// fuelThinMax is the largest trip count of a thin loop (P5 Part 0 §6.2).
const fuelThinMax = 256

// insertLoopFuel places the loop fuel checks of a fuelled function and returns how many it
// placed. Without thin, in an irreducible function, or when no loop is thin, it is
// insertBackEdgeFuel. Otherwise (P5 Part 0 §6.2, P5-14):
//   - a thin loop is an innermost loop without OpCall or OpCallHost whose trip count T is known,
//     1 <= T <= fuelThinMax; its back edges get no check;
//   - every other DFS back edge, into header h, gets a check of weight 1 plus the T of every thin
//     loop whose parent has header h;
//   - every exit edge of a thin loop without a parent gets a check of weight T.
//
// Invariant: every cycle that does not lie inside one thin loop has a checked back edge. In a
// reducible function the header that dominates a cycle closes it with a DFS back edge, and the
// cycle lies in the loop of that header; such an edge goes unchecked only when that loop is thin.
// An exit edge of a loop without a parent is never a back edge, so no edge is split twice.
// Loops, Trip and the back edges are computed before any block changes.
func insertLoopFuel(m *ir.Module, f *ir.Func, thin bool) int {
	if !thin || len(f.Blocks) == 0 {
		return insertBackEdgeFuel(m, f)
	}
	fo := analysis.Loops(f)
	if fo.Irreducible {
		return insertBackEdgeFuel(m, f)
	}
	thinHeader := map[*ir.Block]bool{}
	extra := map[*ir.Block]int64{}
	var exits []edgeRef
	var exitTrips []int64
	for _, l := range fo.Loops {
		t, ok := fuelThinTrips(f, l)
		if !ok {
			continue
		}
		thinHeader[l.Header] = true
		if l.Parent != nil {
			extra[l.Parent.Header] += t
			continue
		}
		for _, e := range l.Exits {
			exits = append(exits, edgeRef{b: e.From, i: e.Succ})
			exitTrips = append(exitTrips, t)
		}
	}
	if len(thinHeader) == 0 {
		return insertBackEdgeFuel(m, f)
	}
	n := 0
	for _, e := range backEdges(f) {
		h := e.b.Term.Succs[e.i].To
		if thinHeader[h] {
			continue
		}
		fuelSplit(m, f, e, fuelWeight+extra[h])
		n++
	}
	for i, e := range exits {
		fuelSplit(m, f, e, exitTrips[i])
		n++
	}
	f.ComputePreds()
	return n
}

// fuelThinTrips returns the trip count T of l when l is thin: it has no inner loop, no OpCall or
// OpCallHost, and analysis.Trip knows 1 <= T <= fuelThinMax.
func fuelThinTrips(f *ir.Func, l *analysis.Loop) (int64, bool) {
	if len(l.Children) > 0 {
		return 0, false
	}
	for _, b := range l.Blocks {
		for _, v := range b.Values {
			if v.Op == ir.OpCall || v.Op == ir.OpCallHost {
				return 0, false
			}
		}
	}
	c, ok := analysis.Trip(f, l)
	if !ok || c.N < 1 || c.N > fuelThinMax {
		return 0, false
	}
	return c.N, true
}

// fuelSplit splits edge e with a fuel check of weight w.
func fuelSplit(m *ir.Module, f *ir.Func, e edgeRef, w int64) {
	old := e.b.Term.Succs[e.i]
	c := f.NewBlock()
	fuelCheckWeight(m, c, old.To, old.Args, w)
	e.b.Term.Succs[e.i] = ir.Edge{To: c}
}
```

- [ ] **Step 5: Wire `insertLoopFuel` into `LowerContext`**

Edit: `internal/wasbas/resume/resume.go`
Old:
```go
			if fuelled(f) {
				insertBackEdgeFuel(m, f)
			}
```
New:
```go
			if fuelled(f) {
				insertLoopFuel(m, f, o.Thin)
			}
```

- [ ] **Step 6: Run the tests and expect PASS**

```bash
go test ./internal/wasbas/resume/ -run '(?i)(TestThinLoops|TestThinOff|TestBackEdgeFuel|TestLowerProfiles)' -count=1 -v
```
Expected: `--- PASS` for `TestThinLoops`, `TestThinOff`, `TestBackEdgeFuel` and `TestLowerProfiles`, then `ok  	aurago/internal/wasbas/resume`.

```bash
go test ./internal/wasbas/resume/ -count=1
```
Expected: `ok  	aurago/internal/wasbas/resume`.

- [ ] **Step 7: Run the compiler package and the Go conformance run**

```bash
go test ./internal/wasbas/compiler/ -count=1
```
Expected: `ok  	aurago/internal/wasbas/compiler`. Compiler builds now thin by default, and `TestOptionsPassesAndFuelThin` still builds and validates with `FuelThin` off. `TestBuildStopsAtDeadline` is wall-clock sensitive; rerun it alone before treating a failure as real.

```bash
go test ./internal/wasbas/conformance -count=1
```
Expected: `ok  	aurago/internal/wasbas/conformance`.
- It includes `TestPassDifferential`'s `pass-fuelthin` runs: L2 IDE-Run, `opt.BaseOptions()`, `FuelThin` on, chaos seed 1.
- The default L2 runs also thin now, because the compiler passes `Thin` = true.
- Endless cases still reach `step_limit`.

- [ ] **Step 8: Run the Node harness and the bench smoke run**

```bash
npm run test:wasbas
```
Expected: exit 0. The last two lines are:
- `wasbas: number cross-check <N> values OK`;
- `wasbas: <cases> cases, <runs> runs, <demos> demos OK`.

Debug and IDE builds now thin. The endless cases (`stopAfterYields: 3`) still stop with `stopped`, which shows that every unbounded cycle still reaches `wb.slice`.

```bash
npm run bench:wasbas -- --runs 1
```
Expected: exit 0, no `FAIL` line, and stdout ends with `wasbas bench: OK`. The `ide ms` and `debug ms` columns are recorded for E1 and not judged here.

- [ ] **Step 9 (optional): Stop in a real browser**

```bash
AURAGO_RUN_BROWSER_SMOKE=1 go test ./internal/server -run '(?i)(TestWasBasGraphicsBrowser)' -count=1 -timeout 15m
```
Expected: `ok  	aurago/internal/server` (Stop within 2000 ms). If Chrome cannot start from this shell, record "browser Stop test not run" in the report.

- [ ] **Step 10: Format and vet**

```bash
gofmt -l internal/wasbas/resume
go vet ./internal/wasbas/resume
```
Expected: no output from either command, exit 0.

- [ ] **Step 11: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "perf(wasbas): thin the fuel checks of short counted loops" -- internal/wasbas/resume/fuel.go internal/wasbas/resume/resume.go internal/wasbas/resume/thin_test.go
```
Expected:
- detect-changes lists `fuelCheck`, `fuelCheckWeight`, `insertLoopFuel`, `fuelThinTrips`, `fuelSplit` and `LowerContext`. PARTIAL is expected because of foreign dirty files; note it in the report.
- The helper prints the new commit with exactly these three files.

## Self-review (D1–D2)

**Part 0 coverage:**
- **§6.1 / P5-13 → D1.** Every rule maps to one edit:

  | Rule | Edit |
  |---|---|
  | fields | `locals.go`, `fctx` |
  | allocation | `newFctx` (CR D1-2) |
  | entry load before `emitFunc`, so before the region dispatch loop and the rewind state jump | `resumable.go` |
  | `OpFuelDec` on the local | `select.go` |
  | store/reload around `OpCall` and `OpCallHost` | `select.go`. Covers user calls, resume `again` re-calls, host calls with their scratch helpers inside, and the `wb.slice` slow path |
  | store in `ret` | `locals.go`. Covers every `TermReturn`: normal returns, mode-1 unwind and the save-and-return paths |

  Codegen-internal calls are untouched (§6.1). Release has no `OpFuelDec`, so `hasFuel` is false everywhere and Step 9 checks byte identity.
- **§6.2 / P5-14 → D2:**
  - `insertLoopFuel(m, f, o.Thin)` sits in the fuel loop.
  - `fuelCheck` is now a wrapper of `fuelCheckWeight`.
  - `insertBackEdgeFuel` and `insertEntryFuel` are unchanged.
  - The irreducible fallback and the thin-loop rule follow §6.2: no children, no calls, `1 ≤ N ≤ 256`.
  - Parents get weight `1 + Σ T`; orphan exits get weight T.
  - The invariant is stated in the doc comment.
- **§11.** D1 follows the wording of CR D1-1. D2's two tests are exactly the §11 cases. No conformance programs.
- **§12.** Impact steps cover the hot spots `fctx`, `emitFunction`, `value`, `ret`, `LowerContext` and `fuelCheck`, plus `newFctx`.
- **§13.** D1 is in batch 4 and D2 in batch 5. Neither shares a file with Part C.

**Placeholder scan:** none. Every File and Edit block is complete. `<line>`, `<N>`, `<cases>`, `<runs>` and `<demos>` appear only in Expected texts.

**Type consistency:**
- `fuel uint32` and `hasFuel bool` (§6.1).
- `fuelCheckWeight(m *ir.Module, c *ir.Block, to *ir.Block, args []*ir.Value, w int64)`.
- `insertLoopFuel(m *ir.Module, f *ir.Func, thin bool) int`.
- The analysis API is used as B1 defines it:
  - `Loops(f) *Forest` with `Loops` and `Irreducible`;
  - `Loop.Header`, `Blocks`, `Exits`, `Parent` and `Children`;
  - `Exit{From, Succ}` and `Exit.To()`;
  - `Trip(f, l) (Counted, bool)` with `N int64`.
- `resume.Options{Profile, Thin}` literals are keyed. `opt.BaseOptions()` comes from B2.

**Goldens and commit lines:** no golden changes. The `.l0.ir` and `.l1.ir` goldens are not touched, and `testdata/l2` is Release. Both commit lines name every path explicitly, and none points outside the repo. The scratch files of D1 Steps 4 and 9 live in `C:/disposable/wasbas/p5/d1-check` and are never committed.

**Notes for the ★ batch reviews:**
1. **Behaviour-neutral shortcuts.** `insertLoopFuel` falls back to `insertBackEdgeFuel` when no loop is thin, and it returns early for a function without blocks. Both give exactly what the general path would.
2. **Weight bound.** A weight is at most 1 + 256 × (thin loops in one function). That is far below 2³¹, so `int32(v.AuxInt)` in codegen and the interpreter's i32 wrap stay exact.
3. **Uncharged trips.** Trips of a thin child are not charged when its parent exits without taking its back edge. This is bounded work, so it is not a Stop risk.
4. **Release identity window.** The check in D1 Step 9 is void if another batch-4 task edits `internal/wasbas` between Steps 4 and 9. The step says how to tell.

## Part 0 change requests (D3–D5)

### CR D3-1: strbuild matches only chains of the loop itself that run through to the latch (§5.6, Match)

**Proposed change.** Under "Match", add these conditions:

- Exactly one edge from inside l enters the header. This is the latch edge, and it is checked on the loop before simplification.
- Every c_j is in a block whose innermost loop is l itself. Being inside a nested loop of l does not count.
- No exit of l can be reached from the block of c_1 without passing the header.

Under "Rewrite", add two sentences:

- "The match is checked on the unsimplified loop first, including a prediction of `loopSimplify`. The prediction is that all exit edges enter one block X. If X has a predecessor outside l, there must be exactly one exit edge, and s must have no use outside l.
- `loopSimplify` runs only for a loop that passes this check (§5.0 rule 6). The full check then repeats on the simplified shape. A header param is tried at most once per pass run."

**Evidence:**
- §5.6 only requires c_j to be "in the loop". Take this code:
  ```
  For i = 1 To 3
      Do
          t = s + "x"
          j = j + 1
      Loop Until j Mod 4 = 0
      s = t
  Next
  ```
  The concat c = concat(s, "x") sits in the inner header/body block, which runs 4 times per outer iteration. After copyprop/dce remove t's dead inner-header param, c has exactly one use: the outer latch arg.
- §5.6 as written matches this loop, and `rt_sb_add` would then append "x" four times per outer iteration.
- `analysis.Loop.Contains` counts blocks of nested loops (b-infra-1.md loops.go `Contains`); `Forest.Innermost` gives the exact loop.
- The no-exit-after-c_1 rule is defensive. Under the other rules an observable exit between c_1 and the latch is an exceptional exit, which already makes a second exit block. With this rule, "the builder holds s at every exit" becomes a local property of the CFG instead of an argument over use counts.

**Reason:** correctness (the nested-loop case), plus lazy simplification without ping-pong against simplifycfg.

### CR D4-1: goldens that inline changes (§5.7, Goldens)

**Proposed change.** Replace "Goldens: `hello`, `byref`, `classes` (expected; `try` and `qb_onerror` … must not change because of inline)" with:

"Goldens: any `.l1.ir` can change where a call is inlined. That includes `byref`, `classes`, `hello`, `loop`, `fold` and the `qb_*` goldens with their prelude functions. In `try` and `qb_onerror`, every call followed by the `$wb_exc` test stays a call. Calls without that test, i.e. rtlib and generated helpers that cannot throw, are inlined there too."

**Evidence:** `internal/wasbas/testdata/ir/try.l1.ir:174-175` contains `call @$rt_str_i32(v34)` and `call @$rt_str_print_num(v35)` with no `$wb_exc` test after them. Both callees are small and have no `OpRaise`, no `$wb_exc` access and no cycle. (`$rt_str_i64`, which has a loop, is called from the rtlib function `$rt_str_i32`, so it is not inlined there.)

**Reason:** the §5.7 rules themselves inline those calls. The golden review needs the right expectation.

### CR D4-2: tests of earlier tasks that inspect one function after the full pass set (§11 C1–C5, D1, D2)

**Proposed change.** The tests in this list must not depend on whether D4 inlines a function or D5 unrolls a loop of at most 8 trips without calls:
- C1–C5 `opt/*_test.go`;
- D1 `codegen/fuel_test.go`;
- D2 `resume/thin_test.go`.

Each such test that runs `opt.DefaultOptions()` (or an IDE-Run/Release build) and then inspects a named function, or a loop inside one, pins its pass set. Example: `o := opt.DefaultOptions(); o.Inline, o.Unroll = false, false`, passed to `opt.Run` or as `compiler.Options{Passes: &o}`.

**Evidence:**
- **D2.** It tests `For k = 1 To 8` inside an endless `Do` and expects "weight 9 on the outer back edge". If its module ran the full set, D5 unrolls that loop (N = 8, no calls), and the weight becomes 1.
- **D1.** It inspects the body of "a loop function". D4 inlines a small one into `$main`, and resume's `pruneUnreachable` (`resume/callgraph.go:30`) then removes it.
- **C.** Tests whose loops have at most 8 trips lose their loop.

**Reason:** batch 6 runs after batches 4–5. The coordinator sees D1/D2 and C, and I cannot. D3–D5 must not weaken their own rules to keep those tests green.

### CR D5-1: unroll needs one latch that jumps to the header (§5.8, Conditions)

**Proposed change.** Add a condition: "l has exactly one latch, it is not the header, and it ends with `TermJump`".

**Evidence:**
- If `loopSimplify` has to merge several latches, the new latch block passes its own param to the header.
- `Trip` sees the step only through `OpCopy` (b-infra-1.md trip.go `stepOf`/`tripStrip`).
- So the loop would be split and then rejected.

**Reason:** lazy simplification (§5.0 rule 6). For loops are unaffected, because their increment block is the single latch.

### Task D3: strbuild pass and the rtlib string builder

**Files:**
- Create: `internal/wasbas/rtlib/strbuild.go`: `$sb`, `SBType`, `rt_sb_new`/`rt_sb_add`/`rt_sb_str` (§7).
- Modify: `internal/wasbas/rtlib/rtlib.go`: `sigType` gets the letter `b`.
- Modify: `internal/wasbas/opt/strbuild.go`: full rewrite of the B2 stub (§5.6, CR D3-1).
- Test: `internal/wasbas/opt/strbuild_test.go`.
- Test: `internal/wasbas/testdata/conformance/opt_strbuild_chain.bas`, `opt_strbuild_chain.out`, `opt_strbuild_len.bas`, `opt_strbuild_len.out`.
- Generate: `internal/wasbas/testdata/ir/*.l1.ir` (no change expected).

Batch 6 ★, first task (D3 → D4 → D5).

Minimal tests: exactly §11 D3, which is `TestStrBuildLoop` and one interp check `TestStrBuildRuntime`, plus 2 `opt_strbuild_*` programs. `TestEveryFunctionVerifies` covers the three new rtlib functions without new code.

- [ ] **Step 1: Impact analysis of the symbols this task edits**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "sigType" --direction upstream --repo .
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "strBuild" --direction upstream --repo .
```
Expected: risk LOW or UNKNOWN.
- On HIGH or CRITICAL: stop and report.
- On UNKNOWN: confirm with `git grep -n "sigType(" -- internal/wasbas/rtlib` (expected: the definition and the call in `parseSig`) and `git grep -n "strBuild" -- internal/wasbas/opt` (expected: the stub and its row in the pass table of `opt.go`), then go on.

- [ ] **Step 2: Write the tests and the conformance programs**

File: `internal/wasbas/opt/strbuild_test.go`
```go
package opt

import (
	"context"
	"testing"
	"unicode/utf16"

	"aurago/internal/wasbas/host"
	"aurago/internal/wasbas/interp"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/rtlib"
)

const strBuildSrc = `Function Build(n As Integer) As String
  Dim s As String = ""
  Dim i As Integer
  For i = 1 To n
    s = s + Chr$(64 + i) + "."
  Next
  Return s
End Function
Print Build(4)
`

// strBuildCalls counts the calls of f to the function named name.
func strBuildCalls(f *ir.Func, name string) int {
	n := 0
	for _, b := range f.Blocks {
		for _, v := range b.Values {
			if v.Op == ir.OpCall && v.Func.Name == name {
				n++
			}
		}
	}
	return n
}

// TestStrBuildLoop: after the full pass set the loop appends through $rt_sb_add and calls no
// $rt_str_concat (P5 Part 0 §11 D3).
func TestStrBuildLoop(t *testing.T) {
	m := lowerSrc(t, strBuildSrc)
	if err := Run(m, DefaultOptions()); err != nil {
		t.Fatal(err)
	}
	f := m.FuncByName("Build")
	if f == nil || strBuildCalls(f, "$rt_sb_add") == 0 || strBuildCalls(f, "$rt_str_concat") != 0 {
		t.Fatalf("Build must append through $rt_sb_add and call no $rt_str_concat:\n%s", ir.Print(m))
	}
	r := interp.Run(context.Background(), m, interp.Options{})
	if r.Stop != interp.StopDone || r.Stdout != "A.B.C.D.\n" {
		t.Fatalf("run: %s %q %s", r.Stop, r.Stdout, r.Internal)
	}
}

// TestStrBuildRuntime builds "abc" with rt_sb_new, rt_sb_add and rt_sb_str in the interpreter.
func TestStrBuildRuntime(t *testing.T) {
	m := ir.NewModule("t")
	b := m.NewFunc("$main", ir.FuncMain, nil, nil).Entry()
	str := func(s string) *ir.Value {
		v := b.NewValue(ir.OpConstStr, ir.Ref(m.StrType()))
		v.AuxInt = int64(m.AddString(utf16.Encode([]rune(s))))
		return v
	}
	call := func(name string, ty ir.Type, args ...*ir.Value) *ir.Value {
		v := b.NewValue(ir.OpCall, ty, args...)
		v.Func = rtlib.Require(m, name)
		return v
	}
	sb := call("rt_sb_new", ir.Ref(rtlib.SBType(m)), str("a"))
	call("rt_sb_add", ir.Void, sb, str("b"))
	call("rt_sb_add", ir.Void, sb, str("c"))
	out := call("rt_sb_str", ir.Ref(m.StrType()), sb)
	h := host.Use(m, "wb.print_str")
	p := b.NewValue(ir.OpCallHost, ir.Void, out)
	p.AuxInt, p.Sym = int64(h.Index), h.FullName()
	b.SetReturn()
	verify(t, m)
	r := interp.Run(context.Background(), m, interp.Options{})
	if r.Stop != interp.StopDone || r.Stdout != "abc" {
		t.Fatalf("run: %s %q %+v %s", r.Stop, r.Stdout, r.Error, r.Internal)
	}
}
```

File: `internal/wasbas/testdata/conformance/opt_strbuild_chain.bas`
```basic
' opt_strbuild_chain: s = s + a + b in a loop with Exit For and Sleep 0 becomes a string builder; s is used after the loop
Function Build(n As Integer, stopAt As Integer) As String
    Dim s As String = "<"
    Dim i As Integer
    For i = 1 To n
        If i = stopAt Then Exit For
        Sleep 0
        s = s + Chr$(64 + i) + "."
    Next
    Return s + ">"
End Function

Print Build(3, 99)
Print Build(20, 12)
Print Len(Build(20, 12))
Print Build(0, 1)
```

File: `internal/wasbas/testdata/conformance/opt_strbuild_chain.out`
```text
<A.B.C.>
<A.B.C.D.E.F.G.H.I.J.K.>
 24
<>
```

File: `internal/wasbas/testdata/conformance/opt_strbuild_len.bas`
```basic
' opt_strbuild_len: a loop that reads Len(s) is not turned into a string builder and stays correct
Function Digits(n As Integer) As String
    Dim s As String = ""
    Dim i As Integer
    For i = 1 To n
        s = s + Chr$(48 + Len(s) Mod 10)
    Next
    Return s
End Function

Print Digits(12)
Print Len(Digits(25))
```

File: `internal/wasbas/testdata/conformance/opt_strbuild_len.out`
```text
012345678901
 25
```

- [ ] **Step 3: Run the new tests and expect the failure**

```bash
go test ./internal/wasbas/opt/ -run '(?i)(TestStrBuild)' -count=1
```
Expected: FAIL. The test package does not build: `undefined: rtlib.SBType`.

The two programs already pass with the stub. They guard the rewrite.

- [ ] **Step 4: Add the string builder to rtlib**

File: `internal/wasbas/rtlib/strbuild.go`
```go
package rtlib

import "aurago/internal/wasbas/ir"

// The string builder behind the strbuild pass (P5 Part 0 section 7): "s = s + x" in a loop
// appends to a growing buffer instead of copying s on every iteration.
func init() {
	register("rt_sb_new", "s>b", buildSBNew)
	register("rt_sb_add", "bs>", buildSBAdd)
	register("rt_sb_str", "b>s", buildSBStr)
}

// SBType returns the string builder struct "$sb" = {buf: ref $str, len: i32}, creating it on first use.
func SBType(m *ir.Module) *ir.HeapType {
	return m.StructType("sb", []ir.Field{{Name: "buf", Type: ir.Ref(m.StrType())}, {Name: "len", Type: ir.I32}})
}

// Field indexes of $sb.
const (
	sbBuf = 0
	sbLen = 1
)

// sbGet reads field k, of type t, of the builder b.
func (g *fn) sbGet(b *ir.Value, k int64, t ir.Type) *ir.Value {
	x := g.heapOp(ir.OpStructGet, t, SBType(g.m), b)
	x.AuxInt = k
	return x
}

// sbSet writes v into field k of the builder b.
func (g *fn) sbSet(b *ir.Value, k int64, v *ir.Value) {
	g.heapOp(ir.OpStructSet, ir.Void, SBType(g.m), b, v).AuxInt = k
}

// buildSBNew: rt_sb_new(s0) copies s0 into a buffer of min(max(16, 2*len(s0)), MaxLen) units.
func buildSBNew(g *fn) {
	s0 := g.p(0)
	l := g.slen(s0)
	size := g.min(g.max(g.i32(16), g.mul(l, g.i32(2))), g.i32(MaxLen))
	buf := g.snew(size, g.i32(0))
	g.scopy(buf, g.i32(0), s0, g.i32(0), l)
	h := SBType(g.m)
	g.ret(g.heapOp(ir.OpStructNew, ir.Ref(h), h, buf, l))
}

// buildSBAdd: rt_sb_add(b, x) appends x. A total above MaxLen raises 7 with the condition and
// order of rt_str_concat (buildConcat). A buffer that is too short is first replaced by one of
// min(max(2*cap, n), MaxLen) units.
func buildSBAdd(g *fn) {
	b, x := g.p(0), g.p(1)
	l, lx := g.sbGet(b, sbLen, ir.I32), g.slen(x)
	n := g.add(l, lx)
	g.raiseIf(g.cmp(ir.OpGt, n, g.i32(MaxLen)), 7, g.i32(-1))
	buf := g.sbGet(b, sbBuf, g.strT())
	room := g.slen(buf)
	cur := g.ifElse(g.cmp(ir.OpGt, n, room), []ir.Type{g.strT()}, func() vals {
		grown := g.snew(g.min(g.max(g.mul(room, g.i32(2)), n), g.i32(MaxLen)), g.i32(0))
		g.scopy(grown, g.i32(0), buf, g.i32(0), l)
		g.sbSet(b, sbBuf, grown)
		return vals{grown}
	}, func() vals { return vals{buf} })
	g.scopy(cur[0], l, x, g.i32(0), lx)
	g.sbSet(b, sbLen, n)
	g.ret()
}

// buildSBStr: rt_sb_str(b) returns a new string of the first b.len units of the buffer.
func buildSBStr(g *fn) {
	b := g.p(0)
	l := g.sbGet(b, sbLen, ir.I32)
	r := g.snew(l, g.i32(0))
	g.scopy(r, g.i32(0), g.sbGet(b, sbBuf, g.strT()), g.i32(0), l)
	g.ret(r)
}
```

Edit: `internal/wasbas/rtlib/rtlib.go`
Old:
```go
	case 's':
		return ir.Ref(m.StrType())
	}
	panic("rtlib: bad signature letter " + string(c))
```
New:
```go
	case 's':
		return ir.Ref(m.StrType())
	case 'b':
		return ir.Ref(SBType(m))
	}
	panic("rtlib: bad signature letter " + string(c))
```

- [ ] **Step 5: Run the rtlib tests**

```bash
go test ./internal/wasbas/rtlib/ -count=1
```
Expected: `ok  aurago/internal/wasbas/rtlib`.

`TestEveryFunctionVerifies` now builds and verifies `rt_sb_new`, `rt_sb_add` and `rt_sb_str`, and finds no stmt op in them. `TestFrozenSignatures` is unchanged.

- [ ] **Step 6: Write the pass**

File: `internal/wasbas/opt/strbuild.go`
```go
package opt

import (
	"aurago/internal/wasbas/analysis"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/rtlib"
)

// sbMatch is a loop that strBuild rewrites: the header param s and the chain c_1 ... c_k of
// $rt_str_concat calls whose last element the latch passes back for s (P5 Part 0 section 5.6,
// change request D3-1).
type sbMatch struct {
	loop  *analysis.Loop
	s     *ir.Value
	chain []*ir.Value
}

// strBuild turns "s = s + x_1 + ... + x_k" in a loop into a string builder: rt_sb_new(s0) at the
// end of the preheader, rt_sb_add(b, x_j) in place of every concat of the chain, and
// rt_sb_str(b) at the start of the one exit block for the uses of s after the loop. Loops are
// tried innermost first, each header param at most once per run.
func strBuild(pc *passCtx, f *ir.Func) bool {
	changed := false
	tried := map[*ir.Value]bool{}
	for {
		fo := analysis.Loops(f)
		if fo.Irreducible {
			return changed
		}
		mt := sbFind(f, fo, tried)
		if mt == nil {
			return changed
		}
		tried[mt.s] = true
		if sbRewrite(pc.m, f, mt) {
			changed = true
		}
	}
}

// sbFind returns the first match, inner loops before outer ones, or nil.
func sbFind(f *ir.Func, fo *analysis.Forest, tried map[*ir.Value]bool) *sbMatch {
	var u analysis.UseMap
	for i := len(fo.Loops) - 1; i >= 0; i-- {
		l := fo.Loops[i]
		for _, s := range l.Header.Params {
			if tried[s] || !sbIsStr(s.Type) {
				continue
			}
			if u == nil {
				u = analysis.Uses(f)
			}
			if mt := sbCheck(f, fo, l, s, u); mt != nil {
				return mt
			}
		}
	}
	return nil
}

// sbIsStr reports whether t is ref $str.
func sbIsStr(t ir.Type) bool {
	return t.Kind == ir.KRef && t.Heap != nil && t.Heap.Kind == ir.HString
}

// sbCheck matches header param s of l before any simplification. It also predicts what
// loopSimplify will do, so that a loop which cannot be rewritten is never split (section 5.0
// rule 6).
func sbCheck(f *ir.Func, fo *analysis.Forest, l *analysis.Loop, s *ir.Value, u analysis.UseMap) *sbMatch {
	var last *ir.Value
	edges := 0
	for _, b := range l.Latches {
		for _, e := range b.Term.Succs {
			if e.To == l.Header {
				edges++
				last = e.Args[s.AuxInt]
			}
		}
	}
	if edges != 1 {
		return nil
	}
	chain := sbChain(fo, l, s, last, u)
	if chain == nil || !sbNoExitAfter(l, chain[0].Block) {
		return nil
	}
	x := sbExitTarget(l)
	if x == nil {
		return nil
	}
	outside, params, ok := sbUses(l, s, chain[0], x, u)
	if !ok {
		return nil
	}
	if sbOutsidePred(f, l, x) {
		// loopSimplify gives the one exit edge a block of its own, which nothing after it can use.
		if len(l.Exits) != 1 || len(outside) > 0 {
			return nil
		}
		return &sbMatch{loop: l, s: s, chain: chain}
	}
	for _, o := range outside {
		if !fo.Dom.Dominates(x, o.Block) {
			return nil
		}
	}
	for _, p := range params {
		if !sbAllPass(f, x, s, p) {
			return nil
		}
	}
	return &sbMatch{loop: l, s: s, chain: chain}
}

// sbChain walks from the latch arg back to s through left operands. Every step must be a
// $rt_str_concat call with exactly one use, in a block whose innermost loop is l, and with a
// right operand defined in l. It returns c_1 ... c_k, or nil.
func sbChain(fo *analysis.Forest, l *analysis.Loop, s, last *ir.Value, u analysis.UseMap) []*ir.Value {
	var rev []*ir.Value
	for v := last; v != s; v = v.Args[0] {
		if v.Op != ir.OpCall || v.Func == nil || v.Func.Name != "$rt_str_concat" || len(v.Args) != 2 {
			return nil
		}
		if fo.Innermost(v.Block) != l || len(u[v]) != 1 || !l.Contains(v.Args[1].Block) {
			return nil
		}
		rev = append(rev, v)
	}
	if len(rev) == 0 {
		return nil
	}
	chain := make([]*ir.Value, len(rev))
	for i, v := range rev {
		chain[len(rev)-1-i] = v
	}
	return chain
}

// sbNoExitAfter reports whether every path from start stays in l until it reaches the header,
// so an iteration that runs c_1 runs the whole chain before it can leave the loop.
func sbNoExitAfter(l *analysis.Loop, start *ir.Block) bool {
	seen := map[*ir.Block]bool{start: true}
	work := []*ir.Block{start}
	for len(work) > 0 {
		b := work[len(work)-1]
		work = work[:len(work)-1]
		for _, e := range b.Term.Succs {
			switch {
			case !l.Contains(e.To):
				return false
			case e.To == l.Header || seen[e.To]:
			default:
				seen[e.To] = true
				work = append(work, e.To)
			}
		}
	}
	return true
}

// sbExitTarget returns the block that every exit edge of l enters, or nil.
func sbExitTarget(l *analysis.Loop) *ir.Block {
	var x *ir.Block
	for _, e := range l.Exits {
		if x != nil && e.To() != x {
			return nil
		}
		x = e.To()
	}
	return x
}

// sbOutsidePred reports whether x has a predecessor outside l.
func sbOutsidePred(f *ir.Func, l *analysis.Loop, x *ir.Block) bool {
	for _, b := range f.Blocks {
		if l.Contains(b) {
			continue
		}
		for _, e := range b.Term.Succs {
			if e.To == x {
				return true
			}
		}
	}
	return false
}

// sbUses sorts the uses of s: the left operand of c_1, edge args into exit (their param
// positions) and uses outside l. Any other use inside l makes ok false.
func sbUses(l *analysis.Loop, s, c1 *ir.Value, exit *ir.Block, u analysis.UseMap) (outside []analysis.Use, params []int, ok bool) {
	for _, x := range u[s] {
		switch {
		case x.Kind == analysis.UseArg && x.User == c1 && x.Index == 0:
		case !l.Contains(x.Block):
			outside = append(outside, x)
		case x.Kind == analysis.UseEdge && x.Block.Term.Succs[x.Succ].To == exit:
			params = append(params, x.Index)
		default:
			return nil, nil, false
		}
	}
	return outside, params, true
}

// sbAllPass reports whether every edge into exit passes s at param position p.
func sbAllPass(f *ir.Func, exit *ir.Block, s *ir.Value, p int) bool {
	for _, b := range f.Blocks {
		for _, e := range b.Term.Succs {
			if e.To == exit && (p >= len(e.Args) || e.Args[p] != s) {
				return false
			}
		}
	}
	return true
}

// sbOneExit returns the only distinct block of exits, or nil.
func sbOneExit(exits []*ir.Block) *ir.Block {
	if len(exits) == 0 {
		return nil
	}
	for _, x := range exits[1:] {
		if x != exits[0] {
			return nil
		}
	}
	return exits[0]
}

// sbStore writes v into the operand slot of x.
func sbStore(x analysis.Use, v *ir.Value) {
	switch x.Kind {
	case analysis.UseArg:
		x.User.Args[x.Index] = v
	case analysis.UseCond:
		x.Block.Term.Cond = v
	case analysis.UseRet:
		x.Block.Term.Args[x.Index] = v
	case analysis.UseEdge:
		x.Block.Term.Succs[x.Succ].Args[x.Index] = v
	}
}

// sbRewrite simplifies the loop, checks the match again on the simplified shape and rewrites
// it. It reports whether the IR changed; a simplification alone counts.
func sbRewrite(m *ir.Module, f *ir.Func, mt *sbMatch) bool {
	sh, changed := loopSimplify(f, mt.loop)
	if sh == nil {
		return changed
	}
	exit := sbOneExit(sh.exits)
	if exit == nil {
		return changed
	}
	s, chain := mt.s, mt.chain
	last := chain[len(chain)-1]
	u := analysis.Uses(f)
	outside, params, ok := sbUses(sh.loop, s, chain[0], exit, u)
	if !ok || len(u[last]) != 1 {
		return changed
	}
	for _, o := range outside {
		if !sh.forest.Dom.Dominates(exit, o.Block) {
			return changed
		}
	}
	for _, p := range params {
		if !sbAllPass(f, exit, s, p) {
			return changed
		}
	}
	pre := sh.preheader
	b := pre.NewValue(ir.OpCall, ir.Ref(rtlib.SBType(m)), pre.Term.Succs[0].Args[s.AuxInt])
	b.Func = rtlib.Require(m, "rt_sb_new")
	add := rtlib.Require(m, "rt_sb_add")
	// The latch passes s itself back; copyprop folds the header param to s0.
	sbStore(u[last][0], s)
	for _, c := range chain {
		c.Func, c.Type, c.Args = add, ir.Void, []*ir.Value{b, c.Args[1]}
	}
	if len(outside) == 0 && len(params) == 0 {
		return true
	}
	str := exit.InsertValue(0, ir.OpCall, ir.Ref(m.StrType()), b)
	str.Func = rtlib.Require(m, "rt_sb_str")
	for _, o := range outside {
		sbStore(o, str)
	}
	for _, p := range params {
		u.Replace(exit.Params[p], str)
	}
	return true
}
```

- [ ] **Step 7: Run the tests and expect PASS**

```bash
go test ./internal/wasbas/opt/ -count=1
go test ./internal/wasbas/conformance -run '(?i)(TestConformance|TestPassDifferential)/cases/opt_' -count=1
go test ./internal/wasbas/codegen/ ./internal/wasbas/resume/ -count=1
go test ./internal/wasbas/conformance -count=1
```
Expected: four `ok` lines.

- The `pass-strbuild` differential runs every finite program.
- `TestEndToEndPrograms` builds `$sb` into valid wasm, and two IDE-Run builds are byte-identical.

If a C1–C5 or D1/D2 test fails, that is CR D4-2. Stop and report.

- [ ] **Step 8: Generate the L1 goldens**

```bash
go test ./internal/wasbas/lower -run '(?i)(TestIRGoldens)' -count=1 -update
```
Expected: `ok  aurago/internal/wasbas/lower`.

Review checklist (§5.9):
- No `.l0.ir` changed.
- No change is expected (§5.6). If a `.l1.ir` changed, every hunk must be the rewrite of a loop:
  - `call @$rt_sb_new` at the end of the preheader;
  - `call @$rt_sb_add(...)` (void) where `call @$rt_str_concat` was;
  - `call @$rt_sb_str` first in the exit block;
  - plus `type $sb` and the three `$rt_sb_*` functions.
  - Prelude functions (qb, exceptions) may hold such loops.
- Any other hunk: stop and report.
- The report lists the changed goldens (expected: none).

- [ ] **Step 9: Check the goldens, format and vet**

```bash
go test ./internal/wasbas/lower -run '(?i)(TestIRGoldens)' -count=1
git status --porcelain --untracked-files=all -- internal/wasbas/testdata/ir
gofmt -l internal/wasbas cmd/wasbas-dev
go vet ./internal/wasbas/... ./cmd/wasbas-dev
```
Expected:
- `ok`;
- the status prints nothing, or only the `.l1.ir` files reviewed in Step 8;
- gofmt prints nothing;
- vet is clean.

- [ ] **Step 10: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): strbuild pass and rtlib string builder" -- internal/wasbas/rtlib/strbuild.go internal/wasbas/rtlib/rtlib.go internal/wasbas/opt/strbuild.go internal/wasbas/opt/strbuild_test.go internal/wasbas/testdata/conformance/opt_strbuild_chain.bas internal/wasbas/testdata/conformance/opt_strbuild_chain.out internal/wasbas/testdata/conformance/opt_strbuild_len.bas internal/wasbas/testdata/conformance/opt_strbuild_len.out $(git status --porcelain --untracked-files=all -- internal/wasbas/testdata/ir | cut -c4-)
```
Expected:
- detect-changes reports PARTIAL (foreign dirty files of other sessions); note it in the report;
- one commit with exactly these paths.

### Task D4: inline pass

**Files:**
- Modify: `internal/wasbas/opt/inline.go`: full rewrite of the B2 stub (§5.7).
- Test: `internal/wasbas/opt/inline_test.go`.
- Test: `internal/wasbas/testdata/conformance/opt_inline_error_line.bas`, `opt_inline_error_line.out`, `opt_inline_byref.bas`, `opt_inline_byref.out`.
- Generate: `internal/wasbas/testdata/ir/*.l1.ir` (CR D4-1).

Batch 6 ★, after D3.

Minimal tests: exactly §11 D4:
- `TestInlineLoopCall`: Sq is inlined into `$main`, the recursive Fact is not;
- `TestInlineCatchable`;
- 2 `opt_inline_*` programs.

- [ ] **Step 1: Impact analysis of the stub this task replaces**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "inline" --direction upstream --repo .
```
Expected: risk LOW or UNKNOWN for `internal/wasbas/opt/inline.go`.
- The name is generic. Judge only the result for that file; symbols named `inline` elsewhere in the repo are unrelated.
- On HIGH or CRITICAL for it: stop and report.
- On UNKNOWN: confirm with `git grep -n "inline" -- internal/wasbas/opt/opt.go internal/wasbas/opt/inline.go`. Expected: the stub and the `module: inline` row of the pass table. Then go on.

- [ ] **Step 2: Write the tests and the conformance programs**

File: `internal/wasbas/opt/inline_test.go`
```go
package opt

import (
	"context"
	"testing"

	"aurago/internal/wasbas/interp"
	"aurago/internal/wasbas/ir"
)

const inlineLoopSrc = `Function Sq(x As Integer) As Integer
  Return x * x
End Function
Function Fact(n As Integer) As Integer
  If n <= 1 Then
    Return 1
  End If
  Return n * Fact(n - 1)
End Function
Dim t As Integer = 0
Dim i As Integer
For i = 1 To 20
  t = t + Sq(i)
Next
Print t
Print Fact(5)
`

const inlineTrySrc = `Function Sq(x As Integer) As Integer
  Return x * x
End Function
Try
  Print Sq(7)
Catch
  Print "caught"
End Try
`

// inlineCallsTo counts the calls of f to the function named name.
func inlineCallsTo(f *ir.Func, name string) int {
	n := 0
	for _, b := range f.Blocks {
		for _, v := range b.Values {
			if v.Op == ir.OpCall && v.Func.Name == name {
				n++
			}
		}
	}
	return n
}

// TestInlineLoopCall: a small Function called in a loop is inlined into $main; the recursive
// Fact is still called, and no function is removed (P5 Part 0 §11 D4).
func TestInlineLoopCall(t *testing.T) {
	m := lowerSrc(t, inlineLoopSrc)
	if err := Run(m, DefaultOptions()); err != nil {
		t.Fatal(err)
	}
	if inlineCallsTo(m.Entry, "Sq") != 0 || inlineCallsTo(m.Entry, "Fact") == 0 {
		t.Fatalf("$main must inline Sq and still call the recursive Fact:\n%s", ir.Print(m))
	}
	if m.FuncByName("Sq") == nil {
		t.Fatal("inline must not remove functions")
	}
	r := interp.Run(context.Background(), m, interp.Options{})
	if r.Stop != interp.StopDone || r.Stdout != " 2870\n 120\n" {
		t.Fatalf("run: %s %q %s", r.Stop, r.Stdout, r.Internal)
	}
}

// TestInlineCatchable: in a catchable program the call is followed by the $wb_exc test and stays.
func TestInlineCatchable(t *testing.T) {
	m := lowerSrc(t, inlineTrySrc)
	if err := Run(m, DefaultOptions()); err != nil {
		t.Fatal(err)
	}
	if inlineCallsTo(m.Entry, "Sq") == 0 {
		t.Fatalf("a call followed by the $wb_exc test must stay a call:\n%s", ir.Print(m))
	}
	r := interp.Run(context.Background(), m, interp.Options{})
	if r.Stop != interp.StopDone || r.Stdout != " 49\n" {
		t.Fatalf("run: %s %q %s", r.Stop, r.Stdout, r.Internal)
	}
}
```

File: `internal/wasbas/testdata/conformance/opt_inline_error_line.bas`
```basic
' opt_inline_error_line: a division by zero inside an inlined Function reports the Function's line
' expect-error: 11 @ 5
Function Share(total As Integer, parts As Integer) As Integer
    Dim r As Integer
    r = total \ parts
    Share = r
End Function

Dim k As Integer
For k = 2 To 0 Step -1
    Print Share(12, k)
Next
Print "not reached"
```

File: `internal/wasbas/testdata/conformance/opt_inline_error_line.out`
```text
 6
 12
```

File: `internal/wasbas/testdata/conformance/opt_inline_byref.bas`
```basic
' opt_inline_byref: an inlined Function with ByRef params returns a tuple; copy-in and copy-out stay exact
Function Bump(ByRef a As Integer, ByRef b As Integer, d As Integer) As Integer
    a = a + d
    b = b - d
    Bump = a * b
End Function

Dim x As Integer = 1
Dim y As Integer = 10
Dim p As Integer
Dim i As Integer
For i = 1 To 3
    p = Bump(x, y, i)
    Print x
    Print y
    Print p
Next
```

File: `internal/wasbas/testdata/conformance/opt_inline_byref.out`
```text
 2
 9
 18
 4
 7
 28
 7
 4
 28
```

- [ ] **Step 3: Run the new tests and expect the failure**

```bash
go test ./internal/wasbas/opt/ -run '(?i)(TestInline)' -count=1
```
Expected:
- FAIL: `TestInlineLoopCall` reports `$main must inline Sq and still call the recursive Fact`, because the stub inlines nothing;
- `TestInlineCatchable` already passes.

- [ ] **Step 4: Write the pass**

File: `internal/wasbas/opt/inline.go`
```go
package opt

import (
	"aurago/internal/wasbas/analysis"
	"aurago/internal/wasbas/ir"
)

// inlineDefaultBudget is the budget when Options.InlineBudget is 0; inlineGrowthCap is how many
// values one caller may gain in one run (P5 Part 0 section 5.7).
const (
	inlineDefaultBudget = 30
	inlineGrowthCap     = 2000
)

// inlineInfo is what inline knows about a callee: its size in values, whether it must never be
// inlined (an OpRaise, a $wb_exc access or an irreducible CFG) and whether it has a cycle. It is
// measured once, after the callee's own call sites were inlined (callees come first).
type inlineInfo struct {
	size  int
	never bool
	loops bool
}

// inliner holds one run of the inline pass.
type inliner struct {
	m      *ir.Module
	calls  *analysis.CallGraph
	exc    *ir.Global
	budget int
	single int
	info   map[*ir.Func]*inlineInfo
}

// inline copies small callees into their callers (section 5.7). Callers are visited in the
// callees-first SCC order of the call graph, call sites in block and value order. Functions are
// never removed or renumbered; resume prunes the ones that lost their callers.
func inline(pc *passCtx) bool {
	in := &inliner{m: pc.m, calls: analysis.Calls(pc.m), exc: inlineExcGlobal(pc.m), budget: pc.o.InlineBudget, single: pc.o.InlineSingle, info: map[*ir.Func]*inlineInfo{}}
	if in.budget == 0 {
		in.budget = inlineDefaultBudget
	}
	changed := false
	for _, scc := range in.calls.SCCs {
		for _, f := range scc {
			if pc.ctx != nil && pc.ctx.Err() != nil {
				return changed
			}
			if len(f.Blocks) > 0 && f != pc.m.QBFlush && in.into(f) {
				changed = true
			}
		}
	}
	return changed
}

// inlineExcGlobal returns the exception global "$wb_exc", or nil when the program has none.
func inlineExcGlobal(m *ir.Module) *ir.Global {
	for _, g := range m.Globals {
		if g.Name == "$wb_exc" {
			return g
		}
	}
	return nil
}

// measure returns the facts about callee g.
func (in *inliner) measure(g *ir.Func) *inlineInfo {
	if x := in.info[g]; x != nil {
		return x
	}
	x := &inlineInfo{}
	for _, b := range g.Blocks {
		x.size += len(b.Values)
		for _, v := range b.Values {
			exc := in.exc != nil && v.Global == in.exc && (v.Op == ir.OpGlobalGet || v.Op == ir.OpGlobalSet)
			if v.Op == ir.OpRaise || exc {
				x.never = true
			}
		}
	}
	if !x.never {
		fo := analysis.Loops(g)
		x.never, x.loops = fo.Irreducible, len(fo.Loops) > 0
	}
	in.info[g] = x
	return x
}

// takes reports whether the call v in caller f is inlined, with the callee's facts.
func (in *inliner) takes(f *ir.Func, v *ir.Value) (*inlineInfo, bool) {
	g := v.Func
	if g == nil || g == f || g == in.m.Entry || g == in.m.QBFlush || in.calls.Recursive[g] || len(g.Blocks) == 0 {
		return nil, false
	}
	x := in.measure(g)
	// rtlib and generated code get no fuel checks (resume/fuel.go fuelled), so no cycle goes there.
	if x.never || (x.loops && f.Kind != ir.FuncUser && f.Kind != ir.FuncMain) {
		return nil, false
	}
	return x, x.size <= in.budget || (in.single > 0 && in.calls.Sites[g] == 1 && x.size <= in.single)
}

// into inlines the chosen call sites of f until the growth cap. It walks the original blocks in
// order; after a site the walk goes on in the continuation block. Copied callee blocks are not
// walked: their calls were already decided in the callee.
func (in *inliner) into(f *ir.Func) bool {
	ext := inlineExtracts(f)
	grown := 0
	changed := false
walk:
	for _, b := range append([]*ir.Block(nil), f.Blocks...) {
		cur := b
		for j := 0; j < len(cur.Values); j++ {
			v := cur.Values[j]
			if v.Op != ir.OpCall {
				continue
			}
			if grown >= inlineGrowthCap {
				break walk
			}
			x, ok := in.takes(f, v)
			if !ok || inlineExcTest(cur, j, in.exc) {
				continue
			}
			cur = inlineSite(f, cur, j, ext[v])
			grown += x.size
			changed = true
			j = -1
		}
	}
	if changed {
		f.RemoveUnreachable()
	}
	return changed
}

// inlineExcTest reports whether the call b.Values[j] is followed by the exception test: the next
// call, host call or $wb_exc load in its block is that load (lower/exceptions.go afterCall,
// lower/unwind.go unwindBlock).
func inlineExcTest(b *ir.Block, j int, exc *ir.Global) bool {
	if exc == nil {
		return false
	}
	for _, v := range b.Values[j+1:] {
		switch {
		case v.Op == ir.OpGlobalGet && v.Global == exc:
			return true
		case v.Op == ir.OpCall || v.Op == ir.OpCallHost:
			return false
		}
	}
	return false
}

// inlineExtracts lists the extracts of every tuple value of f, in block and value order.
func inlineExtracts(f *ir.Func) map[*ir.Value][]*ir.Value {
	ext := map[*ir.Value][]*ir.Value{}
	for _, b := range f.Blocks {
		for _, v := range b.Values {
			if v.Op == ir.OpExtract {
				ext[v.Args[0]] = append(ext[v.Args[0]], v)
			}
		}
	}
	return ext
}

// inlineCopy appends a copy of the callee block gb to f: its params, and its values with every
// field but the operands, which inlineSite fills in once every value has its copy.
func inlineCopy(f *ir.Func, gb *ir.Block, vm map[*ir.Value]*ir.Value) *ir.Block {
	nb := f.NewBlock()
	for _, p := range gb.Params {
		vm[p] = nb.AddParam(p.Type)
	}
	for _, v := range gb.Values {
		x := nb.NewValue(v.Op, v.Type)
		x.AuxInt, x.AuxF, x.Func, x.Heap, x.Global, x.Sym = v.AuxInt, v.AuxF, v.Func, v.Heap, v.Global, v.Sym
		vm[v] = x
	}
	return nb
}

// inlineSite replaces the call b.Values[j] by a copy of its callee and returns the continuation
// block K, which takes the rest of b and b's terminator. b jumps to the copy of the callee entry
// with the call args; every callee return jumps to K, whose params are the callee results. A
// single-result call becomes "copy K.param0" at the top of K, and each extract of a tuple call
// becomes "copy K.param(k)" in place, so no other operand changes; copyprop removes the copies.
// StmtMarks and stmt operands are copied unchanged, so errors keep the callee's lines.
func inlineSite(f *ir.Func, b *ir.Block, j int, exts []*ir.Value) *ir.Block {
	call := b.Values[j]
	g, args := call.Func, call.Args
	vm := map[*ir.Value]*ir.Value{}
	bm := make(map[*ir.Block]*ir.Block, len(g.Blocks))
	for _, gb := range g.Blocks {
		bm[gb] = inlineCopy(f, gb, vm)
	}
	k := f.NewBlock()
	for _, t := range g.Results {
		k.AddParam(t)
	}
	mapped := func(vs []*ir.Value) []*ir.Value {
		res := make([]*ir.Value, len(vs))
		for i, a := range vs {
			res[i] = vm[a]
		}
		return res
	}
	for _, gb := range g.Blocks {
		nb := bm[gb]
		for i, v := range gb.Values {
			if len(v.Args) > 0 {
				nb.Values[i].Args = mapped(v.Args)
			}
		}
		t := gb.Term
		if t.Kind == ir.TermReturn {
			nb.Term = ir.Terminator{Kind: ir.TermJump, Succs: []ir.Edge{{To: k, Args: mapped(t.Args)}}}
			continue
		}
		nt := ir.Terminator{Kind: t.Kind, Cond: vm[t.Cond]}
		for _, e := range t.Succs {
			nt.Succs = append(nt.Succs, ir.Edge{To: bm[e.To], Args: mapped(e.Args)})
		}
		nb.Term = nt
	}
	k.Values = make([]*ir.Value, 0, len(b.Values)-j)
	if len(g.Results) == 1 {
		call.Op, call.Args, call.Func, call.Block = ir.OpCopy, []*ir.Value{k.Params[0]}, nil, k
		k.Values = append(k.Values, call)
	}
	for _, v := range b.Values[j+1:] {
		v.Block = k
		k.Values = append(k.Values, v)
	}
	for _, e := range exts {
		e.Op, e.Args, e.AuxInt = ir.OpCopy, []*ir.Value{k.Params[e.AuxInt]}, 0
	}
	k.Term = b.Term
	b.Values = b.Values[:j:j]
	b.Term = ir.Terminator{Kind: ir.TermJump, Succs: []ir.Edge{{To: bm[g.Entry()], Args: append([]*ir.Value(nil), args...)}}}
	return k
}
```

- [ ] **Step 5: Run the tests and expect PASS**

```bash
go test ./internal/wasbas/opt/ -count=1
go test ./internal/wasbas/conformance -run '(?i)(TestConformance|TestPassDifferential)/cases/opt_' -count=1
go test ./internal/wasbas/codegen/ ./internal/wasbas/resume/ -count=1
go test ./internal/wasbas/conformance -count=1
```
Expected: four `ok` lines.
- `TestRunOnLoweredPrograms` stays green: Show is inlined into `$main`, and Show itself is still one block.
- The `pass-inline` differential runs every finite program.
- `TestEndToEndPrograms` builds the corpus deterministically.
- The resume chaos and On Error tests pass.

If a C1–C5 or D1/D2 test fails because the function it inspects was inlined, that is CR D4-2. Stop and report; do not weaken the inline rules.

- [ ] **Step 6: Generate the L1 goldens**

```bash
go test ./internal/wasbas/lower -run '(?i)(TestIRGoldens)' -count=1 -update
```
Expected: `ok  aurago/internal/wasbas/lower`.

Review checklist (§5.9, CR D4-1):
- No `.l0.ir` changed.
- `git diff -- internal/wasbas/testdata/ir | grep -E '^[-+]func '` prints nothing: no function was added, removed or renumbered.
- Each hunk is a caller in which a `call @X(...)` became X's blocks:
  - the copies end in a jump to the continuation block;
  - `@X` itself is unchanged;
  - StmtMarks inside the copy are X's own.
- Expected: `byref` (`$main` no longer calls `@Twice`), `classes`, `hello`, `loop` (`@Total` inlined into `$main`; its loop stays), `fold`, and the `qb_*` prelude functions.
- In `try` and `qb_onerror`, every call followed by `global.get @$wb_exc` is still there. Only helper calls without that test, such as `$rt_str_i32` and `$rt_str_print_num`, are inlined.
- Any other hunk: stop and report. The report lists the changed goldens.

- [ ] **Step 7: Check the goldens, format and vet**

```bash
go test ./internal/wasbas/lower -run '(?i)(TestIRGoldens)' -count=1
git status --porcelain --untracked-files=all -- internal/wasbas/testdata/ir
gofmt -l internal/wasbas cmd/wasbas-dev
go vet ./internal/wasbas/... ./cmd/wasbas-dev
```
Expected:
- `ok`;
- the status lists only `.l1.ir` files;
- gofmt prints nothing;
- vet is clean.

- [ ] **Step 8: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): inline pass" -- internal/wasbas/opt/inline.go internal/wasbas/opt/inline_test.go internal/wasbas/testdata/conformance/opt_inline_error_line.bas internal/wasbas/testdata/conformance/opt_inline_error_line.out internal/wasbas/testdata/conformance/opt_inline_byref.bas internal/wasbas/testdata/conformance/opt_inline_byref.out $(git status --porcelain --untracked-files=all -- internal/wasbas/testdata/ir | cut -c4-)
```
Expected:
- PARTIAL from detect-changes (note it);
- one commit with these paths and the regenerated `.l1.ir` files.

### Task D5: full unroll of short constant loops

**Files:**
- Modify: `internal/wasbas/opt/unroll.go`: full rewrite of the B2 stub (§5.8, CR D5-1).
- Test: `internal/wasbas/opt/unroll_test.go`.
- Test: `internal/wasbas/testdata/conformance/opt_unroll_error.bas`, `opt_unroll_error.out`, `opt_unroll_exit.bas`, `opt_unroll_exit.out`.
- Generate: `internal/wasbas/testdata/ir/*.l1.ir`.

Batch 6 ★, last task; it closes the batch.

Minimal tests: exactly §11 D5:
- `TestUnrollShortLoops`: `For k = 0 To 3` leaves no loop, and `For k = 0 To 8` keeps its loop;
- 2 `opt_unroll_*` programs.

- [ ] **Step 1: Impact analysis of the stub this task replaces**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "unroll" --direction upstream --repo .
```
Expected: risk LOW or UNKNOWN for `internal/wasbas/opt/unroll.go`. Judge only that file's symbol.
- On HIGH or CRITICAL: stop and report.
- On UNKNOWN: confirm with `git grep -n "unroll" -- internal/wasbas/opt/opt.go internal/wasbas/opt/unroll.go` (expected: the stub and its pass-table row), then go on.

- [ ] **Step 2: Write the tests and the conformance programs**

File: `internal/wasbas/opt/unroll_test.go`
```go
package opt

import (
	"context"
	"testing"

	"aurago/internal/wasbas/analysis"
	"aurago/internal/wasbas/interp"
	"aurago/internal/wasbas/ir"
)

const unrollSrc = `Function Four() As Integer
  Dim s As Integer = 0
  Dim k As Integer
  For k = 0 To 3
    s = s + k * k
  Next
  Four = s
End Function
Function Nine() As Integer
  Dim s As Integer = 0
  Dim k As Integer
  For k = 0 To 8
    s = s + k * k
  Next
  Nine = s
End Function
Print Four()
Print Nine()
`

// TestUnrollShortLoops: For k = 0 To 3 leaves no back edge in its function; For k = 0 To 8
// (9 trips) keeps its loop (P5 Part 0 §11 D5).
func TestUnrollShortLoops(t *testing.T) {
	m := lowerSrc(t, unrollSrc)
	if err := Run(m, DefaultOptions()); err != nil {
		t.Fatal(err)
	}
	four, nine := m.FuncByName("Four"), m.FuncByName("Nine")
	if four == nil || nine == nil {
		t.Fatal("Four or Nine is missing")
	}
	if fo := analysis.Loops(four); len(fo.Loops) != 0 {
		t.Fatalf("For k = 0 To 3 must leave no back edge:\n%s", ir.Print(m))
	}
	if fo := analysis.Loops(nine); len(fo.Loops) != 1 {
		t.Fatalf("For k = 0 To 8 (9 trips) must keep its loop:\n%s", ir.Print(m))
	}
	r := interp.Run(context.Background(), m, interp.Options{})
	if r.Stop != interp.StopDone || r.Stdout != " 14\n 204\n" {
		t.Fatalf("run: %s %q %s", r.Stop, r.Stdout, r.Internal)
	}
}
```

File: `internal/wasbas/testdata/conformance/opt_unroll_error.bas`
```basic
' opt_unroll_error: an error in iteration 3 of a fully unrolled loop reports the body's line
' expect-error: 9 @ 13
Sub Fill()
    Dim a(2) As Integer
    Dim k As Integer
    Dim t As Integer = 0
    For k = 0 To 2
        a(k) = k * 3
        t = t + a(k)
    Next
    Print t
    For k = 1 To 5
        a(k) = k
    Next
    Print "not reached"
End Sub

Fill
```

File: `internal/wasbas/testdata/conformance/opt_unroll_error.out`
```text
 9
```

File: `internal/wasbas/testdata/conformance/opt_unroll_exit.bas`
```basic
' opt_unroll_exit: a short loop with Exit For has two exits, is not unrolled and stays correct
Function FirstOver(limit As Integer) As Integer
    Dim k As Integer
    Dim r As Integer = -1
    For k = 1 To 6
        If k * k > limit Then
            r = k
            Exit For
        End If
    Next
    FirstOver = r
End Function

Print FirstOver(10)
Print FirstOver(100)
Print FirstOver(3)
```

File: `internal/wasbas/testdata/conformance/opt_unroll_exit.out`
```text
 4
-1
 2
```

- [ ] **Step 3: Run the new test and expect the failure**

```bash
go test ./internal/wasbas/opt/ -run '(?i)(TestUnroll)' -count=1
```
Expected: FAIL with `For k = 0 To 3 must leave no back edge`, because the stub unrolls nothing.

- [ ] **Step 4: Write the pass**

File: `internal/wasbas/opt/unroll.go`
```go
package opt

import (
	"aurago/internal/wasbas/analysis"
	"aurago/internal/wasbas/ir"
)

// Limits of full unrolling (P5 Part 0 section 5.8).
const (
	unrollMaxTrips  = 8
	unrollMaxValues = 40
)

// unroll fully unrolls innermost counted loops of at most 8 trips without calls: N+1 copies of
// the header and N copies of the other loop blocks in a straight line. The next fixpoint round
// folds the now constant induction variable.
func unroll(_ *passCtx, f *ir.Func) bool {
	changed := false
	tried := map[*ir.Block]bool{}
	for {
		fo := analysis.Loops(f)
		if fo.Irreducible {
			return changed
		}
		l := unrollPick(f, fo, tried)
		if l == nil {
			return changed
		}
		tried[l.Header] = true
		if unrollLoop(f, l) {
			changed = true
		}
	}
}

// unrollPick returns the first untried innermost loop that fits, inner loops first.
func unrollPick(f *ir.Func, fo *analysis.Forest, tried map[*ir.Block]bool) *analysis.Loop {
	for i := len(fo.Loops) - 1; i >= 0; i-- {
		l := fo.Loops[i]
		if len(l.Children) == 0 && !tried[l.Header] && unrollFits(f, l) {
			return l
		}
	}
	return nil
}

// unrollFits checks the conditions of section 5.8 and change request D5-1: one latch that jumps
// to the header, no call, at most 40 values, and Trip with 1 <= N <= 8 and Single.
func unrollFits(f *ir.Func, l *analysis.Loop) bool {
	if len(l.Latches) != 1 || l.Latches[0] == l.Header || l.Latches[0].Term.Kind != ir.TermJump {
		return false
	}
	n := 0
	for _, b := range l.Blocks {
		n += len(b.Values)
		for _, v := range b.Values {
			if v.Op == ir.OpCall || v.Op == ir.OpCallHost {
				return false
			}
		}
	}
	if n > unrollMaxValues {
		return false
	}
	c, ok := analysis.Trip(f, l)
	return ok && c.Single && c.N >= 1 && c.N <= unrollMaxTrips
}

// unrollCopy appends a copy of block b to f: its params, and its values with every field but the
// operands, recording the copies in vm.
func unrollCopy(f *ir.Func, b *ir.Block, vm map[*ir.Value]*ir.Value) *ir.Block {
	nb := f.NewBlock()
	for _, p := range b.Params {
		vm[p] = nb.AddParam(p.Type)
	}
	for _, v := range b.Values {
		x := nb.NewValue(v.Op, v.Type)
		x.AuxInt, x.AuxF, x.Func, x.Heap, x.Global, x.Sym = v.AuxInt, v.AuxF, v.Func, v.Heap, v.Global, v.Sym
		vm[v] = x
	}
	return nb
}

// unrollArgs fills the operands of nb, the copy of b, through get.
func unrollArgs(b, nb *ir.Block, get func(*ir.Value) *ir.Value) {
	for i, v := range b.Values {
		if len(v.Args) == 0 {
			continue
		}
		args := make([]*ir.Value, len(v.Args))
		for j, a := range v.Args {
			args[j] = get(a)
		}
		nb.Values[i].Args = args
	}
}

// unrollLoop simplifies l and unrolls it (section 5.8 mechanics). H_k for k < N jumps into body
// copy k, the latch copy k jumps to H_k+1, H_N takes the exit edge, the preheader jumps to H_0
// and the uses after the loop (header values only, since the header test is the only exit) move
// to H_N's copies. It reports whether the IR changed; a simplification alone counts.
func unrollLoop(f *ir.Func, l *analysis.Loop) bool {
	sh, changed := loopSimplify(f, l)
	if sh == nil {
		return changed
	}
	lp := sh.loop
	h := lp.Header
	c, ok := analysis.Trip(f, lp)
	if !ok || !c.Single || c.N < 1 || c.N > unrollMaxTrips || len(sh.exits) != 1 || len(lp.Latches) != 1 {
		return changed
	}
	body, exit := h.Term.Succs[0], h.Term.Succs[1]
	if !lp.Contains(body.To) {
		body, exit = exit, body
	}
	n := int(c.N)
	rest := lp.Blocks[1:]
	heads := make([]*ir.Block, n+1)
	maps := make([]map[*ir.Value]*ir.Value, n+1)
	copies := make([]map[*ir.Block]*ir.Block, n)
	for k := 0; k <= n; k++ {
		maps[k] = map[*ir.Value]*ir.Value{}
		heads[k] = unrollCopy(f, h, maps[k])
		if k == n {
			break
		}
		copies[k] = map[*ir.Block]*ir.Block{}
		for _, b := range rest {
			copies[k][b] = unrollCopy(f, b, maps[k])
		}
	}
	for k := 0; k <= n; k++ {
		vm := maps[k]
		get := func(v *ir.Value) *ir.Value {
			if x, ok := vm[v]; ok {
				return x
			}
			return v
		}
		args := func(vs []*ir.Value) []*ir.Value {
			res := make([]*ir.Value, len(vs))
			for i, a := range vs {
				res[i] = get(a)
			}
			return res
		}
		unrollArgs(h, heads[k], get)
		if k == n {
			setTerm(heads[k], ir.Terminator{Kind: ir.TermJump, Succs: []ir.Edge{{To: exit.To, Args: args(exit.Args)}}})
			break
		}
		setTerm(heads[k], ir.Terminator{Kind: ir.TermJump, Succs: []ir.Edge{{To: copies[k][body.To], Args: args(body.Args)}}})
		for _, b := range rest {
			nb := copies[k][b]
			unrollArgs(b, nb, get)
			t := ir.Terminator{Kind: b.Term.Kind, Cond: get(b.Term.Cond)}
			for _, e := range b.Term.Succs {
				to := copies[k][e.To]
				if e.To == h {
					to = heads[k+1]
				}
				t.Succs = append(t.Succs, ir.Edge{To: to, Args: args(e.Args)})
			}
			setTerm(nb, t)
		}
	}
	pre := sh.preheader
	pre.SetJump(heads[0], pre.Term.Succs[0].Args...)
	f.RemoveUnreachable()
	last := maps[n]
	mapOperands(f, func(v *ir.Value) *ir.Value {
		if x, ok := last[v]; ok {
			return x
		}
		return v
	})
	return true
}
```

- [ ] **Step 5: Run the tests and expect PASS**

```bash
go test ./internal/wasbas/opt/ -count=1
go test ./internal/wasbas/conformance -run '(?i)(TestConformance|TestPassDifferential)/cases/opt_' -count=1
go test ./internal/wasbas/codegen/ ./internal/wasbas/resume/ -count=1
```
Expected: three `ok` lines.

If a C1–C5 or D1/D2 test fails because its loop of at most 8 trips was unrolled, that is CR D4-2. Stop and report.

- [ ] **Step 6: Generate the L1 goldens**

```bash
go test ./internal/wasbas/lower -run '(?i)(TestIRGoldens)' -count=1 -update
```
Expected: `ok  aurago/internal/wasbas/lower`.

Review checklist (§5.9):
- No `.l0.ir` changed.
- `git diff -- internal/wasbas/testdata/ir | grep -E '^[-+]func '` prints nothing.
- Each hunk is a short constant loop that became straight-line code, which the fixpoint then folded.
- Expected:
  - `qb_small.l1.ir` `$main`: `FOR i = 1 TO 2`, once promote has made `i` an SSA value. The `PRINT b; i > b` after the loop now reads the last copy's values.
  - possibly prelude functions with loops of at most 8 trips.
- `loop.l1.ir` keeps its loop: `Total(10)` has 10 trips.
- Any other hunk: stop and report. The report lists the changed goldens.

- [ ] **Step 7: Check the goldens and run the batch 6 suite**

```bash
go test ./internal/wasbas/lower -run '(?i)(TestIRGoldens)' -count=1
git status --porcelain --untracked-files=all -- internal/wasbas/testdata/ir
go test ./internal/wasbas/... ./cmd/wasbas-dev -count=1
npm run test:wasbas
gofmt -l internal/wasbas cmd/wasbas-dev
go vet ./internal/wasbas/... ./cmd/wasbas-dev
```
Expected:
- `ok`; the status lists only `.l1.ir` files;
- every package `ok`: conformance with `pass-strbuild`/`pass-inline`/`pass-unroll`, examples (27 demos at L1 and L2 chaos), codegen and resume;
- `npm run test:wasbas` passes;
- gofmt prints nothing; vet is clean.
- `TestBuildStopsAtDeadline` is wall-clock sensitive: rerun it alone before treating it as a failure.

- [ ] **Step 8: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): full unroll of short constant loops" -- internal/wasbas/opt/unroll.go internal/wasbas/opt/unroll_test.go internal/wasbas/testdata/conformance/opt_unroll_error.bas internal/wasbas/testdata/conformance/opt_unroll_error.out internal/wasbas/testdata/conformance/opt_unroll_exit.bas internal/wasbas/testdata/conformance/opt_unroll_exit.out $(git status --porcelain --untracked-files=all -- internal/wasbas/testdata/ir | cut -c4-)
```
Expected:
- PARTIAL from detect-changes (note it);
- one commit with these paths and the regenerated `.l1.ir` files.

## Self-review (D3–D5)

**Part 0 coverage**
- **§7.** Exact registration (`s>b`, `bs>`, `b>s`) and `SBType`.
- **`sigType`.** Gains `case 'b'`.
- **Semantics.**
  - `rt_sb_new`: `cap = min(max(16, 2l), MaxLen)`.
  - `rt_sb_add`: n, then `raiseIf(n > MaxLen, 7, -1)` in `buildConcat` order; then the grow branch with `min(max(2*cap, n), MaxLen)`, the copy, and `len = n`.
  - `rt_sb_str`: a new string of `len` units.
  - The frozen list is untouched. `TestEveryFunctionVerifies` covers the three functions.
- **§5.6.**
  - Matching:
    - skips irreducible functions; innermost first;
    - header param `ref $str`; the latch passes c_k;
    - the chain via `Args[0]`, each element with one use, each x_j in l;
    - s has no other use inside l;
    - one exit block after `loopSimplify`, deduplicated;
    - outside uses dominated by E, or exit-edge params where every edge passes s.
  - Rewrite:
    - `rt_sb_new(s0)` at the end of the preheader;
    - each c_j becomes a void `rt_sb_add` in place;
    - the latch arg becomes s;
    - `rt_sb_str` at index 0 of E, which replaces the outside uses and E's params.
  - Plus CR D3-1: innermost-loop chain, no exit after c_1, single latch edge, lazy prediction.
- **§5.7.**
  - Order and walk: callees-first SCCs; sites in block and value order.
  - Size: Σ values; budget 0 → 30; the single-site rule from the initial `Sites`.
  - Never inline:
    - Recursive callees, Entry and QBFlush, as callee and as caller;
    - `OpRaise` or `$wb_exc` access in the callee, or an irreducible callee;
    - an exception test after the call;
    - a cyclic callee into a non-user, non-main caller.
  - Growth cap 2000; callee entry params kept; returns become jumps to K with K's params as results.
  - Copied StmtMarks and stmt operands are unchanged. No function is removed or renumbered. ctx is checked between functions.
- **§5.8.** Every condition is implemented, plus CR D5-1. All seven mechanics steps are implemented, with the outside uses remapped to H_N.
- **§11.** Exactly the listed tests and 2 programs per pass. Each program is at most 18 lines, line 1 is a comment, and each `.out` ends with a newline.

**Placeholder scan.** There are no "…" or TODOs. Every file is complete. The goldens use the path-scoped expansion of §15.

**Type consistency**
- Calls use the §4/B.1 API exactly: `Loops`, `Forest.Dom`, `Innermost`, `Loop.Contains`, `Exits`/`To()`, `Latches`, `Trip`/`Counted`, `Uses`/`UseMap.Replace`, `Calls`/`SCCs`/`Recursive`/`Sites`.
- From §5.0: `loopShape`, `loopSimplify`, `passCtx.ctx`/`m`/`o`, `Options.InlineBudget`/`InlineSingle`.
- Existing helpers: `setTerm`, `mapOperands`, `lowerSrc`, `verify`.
- `Use.store` is unexported, so strbuild has its own `sbStore`.
- Every new package-level name starts with `sb`/`strBuild`, `inline` or `unroll`. There are no new shared helpers.
- The code has no backslash-u, no map-ordered transformation (maps are used only for lookups), and every file is under 300 lines.

**Deviations to note (not CRs)**
- Inline realizes "uses of the call become K's params" by turning the call into `copy K.p0` at the top of K, or each extract into `copy K.pk`. This touches no other operand, and copyprop folds the copies.
- After an inlined body, code offsets of the caller map to the callee's last mark until the caller's next StmtMark (§5.7 point 5 copies marks unchanged). Error lines come from explicit stmt operands, so they are unaffected.

**Goldens**
- D3 expects no change.
- D4 expects the changes of CR D4-1.
- D5 expects `qb_small` and possibly prelude functions.
- Each task reviews its changes and lists them.

**Commit lines** name every written path. Out-of-repo files: none.

**Risks for the coordinator**
- CR D4-2: the D1/D2 and C tests must pin their pass set when they inspect a function or a short loop.
- The exact shape of `loopShape.exits` (one entry per exit edge or per block) is not visible to me. strbuild deduplicates it, and unroll requires `len == 1`, which holds for a single exit edge.