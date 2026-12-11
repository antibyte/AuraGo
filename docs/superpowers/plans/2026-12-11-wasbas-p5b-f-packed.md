# WasBas P5b — Part F: packed arrays and the P5b toggles

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Implement §17.1 P5b-1 to P5b-3 and P5b-5 with §17.4:
- **F1** adds the toggle infrastructure:
  - the toggles `packed`, `resumeloops` and `peephole`, with their `compiler.Options` fields and the plumbing into `lower.Options.Packed`, `resume.Options.Loops` and `codegen.Options.Peephole`;
  - the `sra` opt row, its fixpoint entry and the stub `opt/sra.go`;
  - the CLI rows and items, the P5b-3 differential runs and the "Pass lists" docs.
- **F2** stores Byte, SByte, Short, UShort and Boolean array elements in wasm `i8`/`i16` arrays. The interpreter and wasm behave the same, and no program output changes.

**Architecture:**
- **Toggles.**
  - `compiler.Options` gets three `*bool` fields (nil = on), read by one helper, `toggleOn`.
  - `runStages` lowers through the new `lower.ProgramWith`. `ProgramContext` keeps its signature and means packed on.
  - `resume.Options.Loops` and `codegen.Options.Peephole` are plain fields (zero = off), set by the compiler and read by Part H.
  - In the CLI, one table `passToggles` drives the `passes` rows, the `--passes` items and the error text.
- **IR.** `HeapType.Pack NarrowKind` is valid only on `HData` of `I32`.
  - `DataTypePacked` and `ArrayTypePacked` intern on the pack (CR F-1). `DataType` and `ArrayType` keep their signatures and mean pack 0, so DATA tables stay `data_i32`.
  - The printer appends ` packed <kind>`. The verifier rejects every other use.
- **Lowering.** `irType(Array)` is the single choice point and calls `packOf`. Store checks are unchanged.
- **Interpreter.** `intData` carries the pack:
  - `data.new` takes it from `instr.imm`;
  - `data.set`, `data.fill` and `data.new` wrap to the low 8 or 16 bits;
  - `data.get` sign- or zero-extends.

  Accounting stays `16+8n`.
- **Codegen.** `subType(HData)` emits `i8`/`i16` storage. `OpDataGet` picks `array.get_s`/`get_u` through `packedRead`. Nothing else changes.

**Tech Stack:** Go 1.27.4, module `aurago`, standard library only. Git Bash runs the commit helper.

**Tasks and batches** (Part 0 §17.10):

| Task | Batch | Needs |
|---|---|---|
| F1 | 8 ★ | main after the plan commit |
| F2 | 8 ★ | F1 |

**Files:**
- Create `internal/wasbas/opt/sra.go`: the `sra` stub that G1 replaces (F1)
- Modify `internal/wasbas/opt/registry.go`: `Options.SRA` and the `sra` row (F1)
- Modify `internal/wasbas/opt/opt.go`: `sra` in the fixpoint after `copyprop` (F1)
- Modify `internal/wasbas/opt/registry_test.go`: names, `sra` row and error-text pins (F1)
- Modify `internal/wasbas/lower/lower.go`: `Options`, `ProgramWith`, `lowerer.packed` (F1); `irType` of arrays (F2)
- Modify `internal/wasbas/resume/resume.go`: field `Options.Loops` (F1)
- Modify `internal/wasbas/codegen/codegen.go`: field `Options.Peephole` (F1)
- Modify `internal/wasbas/compiler/compiler.go`: three toggle fields, `toggleOn`, plumbing (F1)
- Modify `internal/wasbas/compiler/options_test.go`: `TestOptionsTogglesOff` (F1)
- Rewrite `cmd/wasbas-dev/passes.go`: toggle table, rows, items, error text (F1)
- Modify `cmd/wasbas-dev/main_test.go`: 18 lines, new error text, `-packed,-resumeloops,-peephole` build (F1)
- Modify `internal/wasbas/conformance/run_test.go`: the P5b-3 runs of `TestPassDifferential` (F1)
- Modify `documentation/wasbas.md`: § Developer CLI "Pass lists" (F1)
- Modify `internal/wasbas/ir/types.go`, `ir/module.go`, `ir/verify.go`, `ir/print.go`: `Pack`, packed interning, check, printer (F2)
- Modify `internal/wasbas/ir/verify_test.go`: `TestPackedData` (F2)
- Modify `internal/wasbas/lower/small.go`: `packOf` (F2)
- Modify `internal/wasbas/interp/heap.go`, `interp/exec.go`, `interp/compile.go`: packed `intData` (F2)
- Modify `internal/wasbas/codegen/types.go`, `codegen/select.go` (`OpDataGet` case only): i8/i16 storage and `array.get_s/u` (F2)
- Create `internal/wasbas/codegen/packed_test.go`: `TestPackedDataGet` (F2)
- Create `internal/wasbas/testdata/conformance/{arr_packed_small,arr_packed_boolean,qb_int_packed}.bas` + `.out`: packed behaviour pins (F2)

---

## Part 0 change requests

**CR F-1 — Go shape of packed interning (§17.4 names no signatures).**
- **Proposed:** add `func (m *Module) DataTypePacked(elem Type, pack NarrowKind) *HeapType` and `func (m *Module) ArrayTypePacked(elem Type, rank int, pack NarrowKind) *HeapType`. `DataType(elem)` and `ArrayType(elem, rank)` keep their signatures and mean pack 0. All four look up with the pack.
- **Evidence:** these unpacked callers must stay i32:
  - the DATA tables (P5b-5): `rtlib/data.go:9-11` and `lower/qb_gosub.go:36`, `:93`, `:188`;
  - tests: `ir/ir_test.go:31-63`, `ir/print_test.go:14`, `:76`, `ir/verify_test.go:31`, `codegen/codegen_test.go:185`, `interp/interp_test.go:313`.
- **Reason:** no existing caller changes. Only `lower/lower.go` `irType` (`:251`) calls the packed form.

**CR F-2 — `packed` also applies at level 0 (amends §8 "`run --level 0` accepts and ignores the list").**
- **The problem:** P5b-1 routes `Packed` into lowering, and lowering runs at every level. `run --level 0` and `ir --level 0` therefore honour `packed`, `-packed` and `none`.
- **Consequence for the §8 pin** ("an empty pass list at L1 prints like L0 except the level"): it still holds for programs without small-type or Boolean arrays, and B3's pin uses `Print 1 + 2`, so it stays green. In general, `ir --passes none` equals `ir --level 0 --passes -packed` except the level.
- **Evidence:**
  - `cmd/wasbas-dev/build.go:103`, `:125` and `check.go:131`, `:140` hand the list's options to `IRWith` at every level;
  - `compiler/compiler.go:220` lowers at every level.
- **Docs:** the F1 docs paragraph says "Level 0 runs no optimizer, so only `packed` matters there."

### Task F1: P5b toggles and the sra stub

**Files:**
- Create: `internal/wasbas/opt/sra.go`
- Modify: `internal/wasbas/opt/registry.go`, `internal/wasbas/opt/opt.go`, `internal/wasbas/lower/lower.go`, `internal/wasbas/resume/resume.go`, `internal/wasbas/codegen/codegen.go`, `internal/wasbas/compiler/compiler.go`, `cmd/wasbas-dev/passes.go` (full rewrite), `documentation/wasbas.md`
- Test: `internal/wasbas/opt/registry_test.go`, `internal/wasbas/compiler/options_test.go`, `cmd/wasbas-dev/main_test.go`, `internal/wasbas/conformance/run_test.go`

**Minimal tests (§17.9 F1):**
- `registry_test.go` pins the names, the `sra` row and the error text.
- `main_test.go`:
  - `passes` prints 18 lines;
  - `--passes bogus` exits 2 with the new text;
  - `build --passes -packed,-resumeloops,-peephole` builds.
- `options_test.go`: `BuildWith` with all three toggles `&false` builds.

**Tests this task breaks and fixes:**
- `TestParsePasses`: the error text gains `sra`.
- `TestProfileSets`: the names and the `all` literal gain `sra`.
- `TestPassesCommandAndFlag`: 14 → 18 lines, and the new error text.
- `TestPassDifferential` gets the P5b-3 runs. It is gated by `WASBAS_PASS_DIFF`, but it must still compile.
- Nothing else pins the list: `fuelthin` occurs only in `passes.go`, `main_test.go`, `run_test.go` and `documentation/wasbas.md`.

No program output changes:
- `sra` returns false;
- `Packed` is carried to `lowerer.packed` but not read until F2;
- `Loops` and `Peephole` are not read until Part H.

- [ ] **Step 1: Impact checks for the edited symbols**

```bash
for s in Options Passes pipeline ProgramContext lowerer runStages runBuild BuildWith cmdPasses passFlag passListNames fuelThinDesc TestParsePasses TestProfileSets TestPassesCommandAndFlag TestPassDifferential; do
  node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "$s" --direction upstream --repo .
done
```
Expected:
- One result per symbol.
- `Options` (opt, compiler, resume, codegen, interp, sema and many other packages), `pipeline` and `runBuild` (also in `internal/cydcreator`) are ambiguous. The P5a record (§16.3) had HIGH for `runStages`.
- On HIGH or CRITICAL, stop and report; the coordinator decides (§12).
- On UNKNOWN, confirm with these commands and go on:

```bash
git grep -nE "lower\.(Program|ProgramContext)\(" -- internal cmd
git grep -nE "(resume|codegen)\.Options\{" -- internal cmd
git grep -nE "opt\.Passes|opt\.Options\{|compiler\.Options\{" -- internal cmd
git grep -nE "passFlag\(|passListNames\(|fuelThinDesc|BuildWith\(" -- cmd/wasbas-dev internal/wasbas
```
Expected, with line numbers at 6489a3310:
- **`lower.Program(`:** `analysis/analysis_test.go:124`, `codegen/debugmap_test.go:145`, `:272`, `codegen/fuel_test.go:146`, `interp/bench_test.go:22`, `opt/opt_test.go:225`, and in resume `chaos_test.go:28`, `onerror_test.go:71`, `thin_test.go:42`.
- **`lower.ProgramContext(`:** `compiler/compiler.go:220` and `compiler/cancel_test.go:32`.

  Both signatures stay.
- **`resume.Options{` / `codegen.Options{`:** keyed literals only. They are in:
  - `compiler.go:263`, `:306`;
  - `cancel_test.go:40`, `:44`;
  - `codegen/debugmap_test.go:43`, `:154`, `:279`, `structure_test.go:207`, `fuel_test.go:153`;
  - `interp/media_test.go:39`, `narrow_test.go:60`, `:63`.
- **`opt.Passes` / `compiler.Options{`:** `main_test.go:438`, `passes.go:27`, `:74`, `:100`, `:111`, `run_test.go:110`, `:113`, `:116`, `options_test.go:24`.
- **`passFlag(`:** `build.go:42`, `:103`, `check.go:131`, `suite.go:92`, `:181`, `:203`. They pass the whole options value on, so the new fields flow through.
- **`BuildWith(`:** `build.go:51`, `suite.go:207`, `compiler.go:173`, `:177`, `options_test.go:32`.
- **`fuelThinDesc`:** only in `passes.go`.

- [ ] **Step 2: Write the failing tests**

Edit: `internal/wasbas/opt/registry_test.go`
Old:
```go
	const want = `unknown pass "bogus" (valid: constfold, copyprop, dce, simplifycfg, promote, sccp, gvn, licm, range, strbuild, inline, unroll, default, none, all)`
```
New:
```go
	const want = `unknown pass "bogus" (valid: constfold, copyprop, dce, simplifycfg, promote, sccp, gvn, licm, range, strbuild, inline, unroll, sra, default, none, all)`
```

Edit: `internal/wasbas/opt/registry_test.go`
Old:
```go
	names := []string{"constfold", "copyprop", "dce", "simplifycfg", "promote", "sccp", "gvn", "licm", "range", "strbuild", "inline", "unroll"}
	if got := passNames(); !slices.Equal(got, names) {
		t.Fatalf("pass names %v", got)
	}
	all := Options{ConstFold: true, CopyProp: true, DCE: true, SimplifyCFG: true, Promote: true, SCCP: true, GVN: true, LICM: true, Range: true, StrBuild: true, Inline: true, Unroll: true}
```
New:
```go
	names := []string{"constfold", "copyprop", "dce", "simplifycfg", "promote", "sccp", "gvn", "licm", "range", "strbuild", "inline", "unroll", "sra"}
	if got := passNames(); !slices.Equal(got, names) {
		t.Fatalf("pass names %v", got)
	}
	if p, _ := passByName("sra"); p.Desc != "scalar replacement of TYPE values that do not escape; their fields become SSA values" {
		t.Errorf("sra row: %q", p.Desc)
	}
	all := Options{ConstFold: true, CopyProp: true, DCE: true, SimplifyCFG: true, Promote: true, SCCP: true, GVN: true, LICM: true, Range: true, StrBuild: true, Inline: true, Unroll: true, SRA: true}
```

Edit: `internal/wasbas/compiler/options_test.go`
Old:
```go
	b := BuildWith(ctx, src(), ir.ProfileIDERun, Options{FuelThin: &off})
	if diag.HasErrors(b.Diagnostics) || b.Wasm == nil {
		t.Fatalf("build with FuelThin off: %v", b.Diagnostics)
	}
	if err := wasm.Validate(b.Wasm); err != nil {
		t.Fatalf("validate: %v", err)
	}
}
```
New:
```go
	b := BuildWith(ctx, src(), ir.ProfileIDERun, Options{FuelThin: &off})
	if diag.HasErrors(b.Diagnostics) || b.Wasm == nil {
		t.Fatalf("build with FuelThin off: %v", b.Diagnostics)
	}
	if err := wasm.Validate(b.Wasm); err != nil {
		t.Fatalf("validate: %v", err)
	}
}

// togglesSrc fills a Byte array in a counted loop, so each P5b toggle has something to change.
const togglesSrc = "Dim b(9) As Byte\nDim i As Integer\nFor i = 0 To 9\n  b(i) = CByte(i * 20)\nNext\nPrint b(9)\n"

// TestOptionsTogglesOff checks P5b-1: a build with packed arrays, resumable loops and peepholes
// all off still builds and validates.
func TestOptionsTogglesOff(t *testing.T) {
	off := false
	o := Options{Packed: &off, ResumeLoops: &off, Peephole: &off}
	b := BuildWith(context.Background(), project.Single("main.bas", togglesSrc), ir.ProfileIDERun, o)
	if diag.HasErrors(b.Diagnostics) || b.Wasm == nil {
		t.Fatalf("build with the P5b toggles off: %v", b.Diagnostics)
	}
	if err := wasm.Validate(b.Wasm); err != nil {
		t.Fatalf("validate: %v", err)
	}
}
```

Edit: `cmd/wasbas-dev/main_test.go`
Old:
```go
// TestPassesCommandAndFlag pins the passes table, the --passes error text, and that an empty
// pass list at L1 prints like L0 except the level (P5 Part 0 §8).
func TestPassesCommandAndFlag(t *testing.T) {
	row := func(a, b, c string) string { return fmt.Sprintf("%-12s %-12s %s\n", a, b, c) }
	want := row("PASS", "PROFILES", "DESCRIPTION")
	for _, p := range opt.Passes {
		want += row(p.Name, "ide,release", p.Desc)
	}
	want += row("fuelthin", "debug,ide", "no fuel check in short counted loops; the enclosing check pays their trips")
	code, stdout, stderr := runCLI(t, "passes")
	if code != 0 || stderr != "" || stdout != want || strings.Count(stdout, "\n") != 14 {
```
New:
```go
// TestPassesCommandAndFlag pins the passes table with the toggle rows, the --passes error text,
// that a build with the three P5b toggles off works, and that an empty pass list at L1 prints
// like L0 except the level (P5 Part 0 §8, P5b-1).
func TestPassesCommandAndFlag(t *testing.T) {
	row := func(a, b, c string) string { return fmt.Sprintf("%-12s %-17s %s\n", a, b, c) }
	want := row("PASS", "PROFILES", "DESCRIPTION")
	for _, p := range opt.Passes {
		want += row(p.Name, "ide,release", p.Desc)
	}
	want += row("fuelthin", "debug,ide", "no fuel check in short counted loops; the enclosing check pays their trips")
	want += row("packed", "debug,ide,release", "Byte, SByte, Short, UShort and Boolean arrays store 8 or 16 bits per element")
	want += row("resumeloops", "debug,ide,release", "resumable loops stay reducible: fuel wrapper headers, loop-safe resume entries, rematerialized constants")
	want += row("peephole", "debug,ide,release", "wasm peepholes: no self-copies on edges, no negation before a branch")
	code, stdout, stderr := runCLI(t, "passes")
	if code != 0 || stderr != "" || stdout != want || strings.Count(stdout, "\n") != 18 {
```

Edit: `cmd/wasbas-dev/main_test.go`
Old:
```go
	code, _, stderr = runCLI(t, "build", "--profile", "ide", "-o", out, "--passes", "bogus", path)
	if want := "build: --passes: unknown pass \"bogus\" (valid: constfold, copyprop, dce, simplifycfg, promote, sccp, gvn, licm, range, strbuild, inline, unroll, fuelthin, default, none, all)\n"; code != 2 || stderr != want {
		t.Fatalf("build --passes bogus: exit %d, stderr %q", code, stderr)
	}
```
New:
```go
	code, _, stderr = runCLI(t, "build", "--profile", "ide", "-o", out, "--passes", "bogus", path)
	if want := "build: --passes: unknown pass \"bogus\" (valid: constfold, copyprop, dce, simplifycfg, promote, sccp, gvn, licm, range, strbuild, inline, unroll, sra, fuelthin, packed, resumeloops, peephole, default, none, all)\n"; code != 2 || stderr != want {
		t.Fatalf("build --passes bogus: exit %d, stderr %q", code, stderr)
	}
	code, _, stderr = runCLI(t, "build", "--profile", "ide", "-o", out, "--passes", "-packed,-resumeloops,-peephole", path)
	if code != 0 {
		t.Fatalf("build --passes -packed,-resumeloops,-peephole: exit %d, stderr %q", code, stderr)
	}
	if _, err := os.Stat(out); err != nil {
		t.Fatalf("build with the P5b toggles off wrote no module: %v", err)
	}
```

Edit: `internal/wasbas/conformance/run_test.go`
Old:
```go
// TestPassDifferential (P5-8) compiles every finite case at L1 with the four P1 passes plus
// one new pass, once per new pass, and checks the expectations. Then it runs the case once at
// L2 IDE-Run with fuel-check thinning on and chaos seed 1. TestConformance keeps covering all
// passes together.
```
New:
```go
// TestPassDifferential (P5-8, amended by P5b-3) compiles every finite case at L1 with the four
// P1 passes plus one new pass and packed arrays off, once per new pass, and checks the
// expectations. Then it runs the case once at L1 with the four P1 passes and packed arrays on,
// once at L2 IDE-Run with fuel-check thinning on and resumable loops off, and once at L2
// IDE-Run with thinning off and resumable loops on; both L2 runs use chaos seed 1.
// TestConformance keeps covering all passes and toggles together.
```

Edit: `internal/wasbas/conformance/run_test.go`
Old:
```go
				for _, p := range opt.Passes[4:] {
					o := opt.BaseOptions()
					*p.Field(&o) = true
					runCaseWith(t, c, runSpec{label: "pass-" + p.Name, level: ir.L1, profile: ir.ProfileNone}, c.MaxSteps, compiler.Options{Passes: &o})
				}
				base, on := opt.BaseOptions(), true
				runCaseWith(t, c, runSpec{label: "pass-fuelthin", level: ir.L2, profile: ir.ProfileIDERun, chaos: true, seed: 1}, c.MaxSteps, compiler.Options{Passes: &base, FuelThin: &on})
```
New:
```go
				off, on := false, true
				for _, p := range opt.Passes[4:] {
					o := opt.BaseOptions()
					*p.Field(&o) = true
					runCaseWith(t, c, runSpec{label: "pass-" + p.Name, level: ir.L1, profile: ir.ProfileNone}, c.MaxSteps, compiler.Options{Passes: &o, Packed: &off})
				}
				base := opt.BaseOptions()
				runCaseWith(t, c, runSpec{label: "pass-packed", level: ir.L1, profile: ir.ProfileNone}, c.MaxSteps, compiler.Options{Passes: &base, Packed: &on})
				runCaseWith(t, c, runSpec{label: "pass-fuelthin", level: ir.L2, profile: ir.ProfileIDERun, chaos: true, seed: 1}, c.MaxSteps, compiler.Options{Passes: &base, FuelThin: &on, ResumeLoops: &off})
				runCaseWith(t, c, runSpec{label: "pass-resumeloops", level: ir.L2, profile: ir.ProfileIDERun, chaos: true, seed: 1}, c.MaxSteps, compiler.Options{Passes: &base, FuelThin: &off, ResumeLoops: &on})
```

- [ ] **Step 3: Run the tests and see them fail**

```bash
go test ./internal/wasbas/opt/ -run '(?i)(TestParsePasses|TestProfileSets)' -count=1
go test ./internal/wasbas/compiler/ -run '(?i)(TestOptionsTogglesOff)' -count=1
go test ./cmd/wasbas-dev -run '(?i)(TestPassesCommandAndFlag)' -count=1
```
Expected:
- **opt:** build failure, `unknown field SRA in struct literal of type Options`.
- **compiler:** build failure, `unknown field Packed in struct literal of type Options` (and the same for `ResumeLoops` and `Peephole`).
- **cmd/wasbas-dev:** FAIL, `passes: exit 0, stderr "", stdout:` followed by today's 14-line table.

- [ ] **Step 4: opt: `SRA`, the `sra` row, the fixpoint entry and the stub**

File: `internal/wasbas/opt/sra.go`
```go
package opt

import "aurago/internal/wasbas/ir"

// sra is scalar replacement of aggregates (P5b-2, P5 Part 0 §17.5): the fields of a TYPE value
// that does not escape become SSA values.
// F1 stub: G1 replaces this file; until then the pass changes nothing.
func sra(pc *passCtx, f *ir.Func) bool {
	return false
}
```

Edit: `internal/wasbas/opt/registry.go`
Old:
```go
	Promote, SCCP, GVN, LICM, Range, StrBuild, Inline, Unroll bool

	InlineBudget int // largest callee (IR values) inline takes at any call site; 0 means 30
```
New:
```go
	Promote, SCCP, GVN, LICM, Range, StrBuild, Inline, Unroll bool

	// SRA is scalar replacement of TYPE values (P5b-2); it runs in the fixpoint after copyprop.
	SRA bool

	InlineBudget int // largest callee (IR values) inline takes at any call site; 0 means 30
```

Edit: `internal/wasbas/opt/registry.go`
Old:
```go
// gvn, licm, range, strbuild, inline, unroll. It is the only source of pass names.
```
New:
```go
// gvn, licm, range, strbuild, inline, unroll, sra. It is the only source of pass names.
```

Edit: `internal/wasbas/opt/registry.go`
Old:
```go
	{Name: "unroll", Desc: "fully unroll innermost loops with at most 8 iterations", Field: func(o *Options) *bool { return &o.Unroll }},
}
```
New:
```go
	{Name: "unroll", Desc: "fully unroll innermost loops with at most 8 iterations", Field: func(o *Options) *bool { return &o.Unroll }},
	{Name: "sra", Desc: "scalar replacement of TYPE values that do not escape; their fields become SSA values", Field: func(o *Options) *bool { return &o.SRA }},
}
```

Edit: `internal/wasbas/opt/opt.go`
Old:
```go
		{name: "copyprop", on: o.CopyProp, run: func(_ *passCtx, f *ir.Func) bool { return copyProp(f) }},
		{name: "gvn", on: o.GVN, run: gvn, effects: true},
```
New:
```go
		{name: "copyprop", on: o.CopyProp, run: func(_ *passCtx, f *ir.Func) bool { return copyProp(f) }},
		{name: "sra", on: o.SRA, run: sra},
		{name: "gvn", on: o.GVN, run: gvn, effects: true},
```

`ForProfile` needs no edit: `setAllPasses` turns the new row on for every non-Debug profile. `BaseOptions` stays the four P1 passes.

- [ ] **Step 5: lower, resume and codegen option fields**

Edit: `internal/wasbas/lower/lower.go`
Old:
```go
// ProgramContext is Program with cooperative cancellation: it looks at ctx before
// every function. Once ctx has ended it returns no module and one WB5006 (limit =
// the time it ran; the compiler reports its own deadline instead).
func ProgramContext(ctx context.Context, res *sema.Result) (m *ir.Module, ds []diag.Diagnostic) {
	start := time.Now()
```
New:
```go
// Options select lowering choices (P5b-1). The zero value turns every choice off; Program and
// ProgramContext lower with Options{Packed: true}.
type Options struct {
	Packed bool // Byte, SByte, Short, UShort and Boolean arrays store 8 or 16 bits per element (P5b Part F)
}

// ProgramContext is Program with cooperative cancellation: it looks at ctx before
// every function. Once ctx has ended it returns no module and one WB5006 (limit =
// the time it ran; the compiler reports its own deadline instead). Arrays are packed.
func ProgramContext(ctx context.Context, res *sema.Result) (m *ir.Module, ds []diag.Diagnostic) {
	return ProgramWith(ctx, res, Options{Packed: true})
}

// ProgramWith is ProgramContext with lowering options.
func ProgramWith(ctx context.Context, res *sema.Result, o Options) (m *ir.Module, ds []diag.Diagnostic) {
	start := time.Now()
```

Edit: `internal/wasbas/lower/lower.go`
Old:
```go
	l := newLowerer(res)
	l.ctx = ctx
	l.run()
```
New:
```go
	l := newLowerer(res)
	l.ctx = ctx
	l.packed = o.Packed
	l.run()
```

Edit: `internal/wasbas/lower/lower.go`
Old:
```go
	str     *ir.HeapType
	checked bool
```
New:
```go
	str     *ir.HeapType
	checked bool
	packed  bool // P5b-1: small-type and Boolean arrays use packed storage (read by packOf, F2)
```

Edit: `internal/wasbas/resume/resume.go`
Old:
```go
// check on every back edge.
type Options struct {
	Profile ir.Profile
	Thin    bool
}
```
New:
```go
// check on every back edge. Loops turns on the loop-safe resume lowering of P5b Part H (P5b-1);
// the zero value keeps today's lowering.
type Options struct {
	Profile ir.Profile
	Thin    bool
	Loops   bool
}
```

Edit: `internal/wasbas/codegen/codegen.go`
Old:
```go
// Options selects the profile; NameSection is set by the compiler for Debug and IDE-Run.
type Options struct {
	Profile     ir.Profile
	NameSection bool
}
```
New:
```go
// Options selects the profile; NameSection is set by the compiler for Debug and IDE-Run.
// Peephole turns on the wasm peepholes of P5b Part H (P5b-1, P5b-7); the zero value keeps
// today's code.
type Options struct {
	Profile     ir.Profile
	NameSection bool
	Peephole    bool
}
```

- [ ] **Step 6: compiler: the three toggle fields and their plumbing**

Edit: `internal/wasbas/compiler/compiler.go`
Old:
```go
// Options override the profile defaults of IR and Build. The zero value keeps them.
type Options struct {
	Passes   *opt.Options // optimizer pass set; ignored for the Debug profile at L2, which never optimizes
	FuelThin *bool        // fuel-check thinning for Debug and IDE-Run; nil = on
}
```
New:
```go
// Options override the profile defaults of IR and Build. The zero value keeps them. The four
// toggles (P5b-1) are on when nil and off when they point to false; toggleOn reads them.
type Options struct {
	Passes      *opt.Options // optimizer pass set; ignored for the Debug profile at L2, which never optimizes
	FuelThin    *bool        // fuel-check thinning for Debug and IDE-Run; nil = on
	Packed      *bool        // 8- and 16-bit storage for Byte, SByte, Short, UShort and Boolean arrays (lower.Options.Packed); nil = on
	ResumeLoops *bool        // reducible resumable loops (resume.Options.Loops); nil = on
	Peephole    *bool        // wasm peepholes (codegen.Options.Peephole); nil = on
}

// toggleOn reads a toggle of Options: nil and a pointer to true are on.
func toggleOn(b *bool) bool { return b == nil || *b }
```

Edit: `internal/wasbas/compiler/compiler.go`
Old:
```go
// BuildWith is Build with options (pass set and fuel-check thinning).
```
New:
```go
// BuildWith is Build with options (pass set and the toggles of P5b-1).
```

Edit: `internal/wasbas/compiler/compiler.go`
Old:
```go
	m, lowerDiags := lower.ProgramContext(ctx, res)
```
New:
```go
	m, lowerDiags := lower.ProgramWith(ctx, res, lower.Options{Packed: toggleOn(o.Packed)})
```

Edit: `internal/wasbas/compiler/compiler.go`
Old:
```go
	if err := resume.LowerContext(ctx, m, resume.Options{Profile: profile, Thin: o.FuelThin == nil || *o.FuelThin}); err != nil {
```
New:
```go
	if err := resume.LowerContext(ctx, m, resume.Options{Profile: profile, Thin: toggleOn(o.FuelThin), Loops: toggleOn(o.ResumeLoops)}); err != nil {
```

Edit: `internal/wasbas/compiler/compiler.go`
Old:
```go
	emitted, err := codegen.EmitContext(ctx, st.mod, codegen.Options{Profile: profile, NameSection: profile != ir.ProfileRelease})
```
New:
```go
	emitted, err := codegen.EmitContext(ctx, st.mod, codegen.Options{Profile: profile, NameSection: profile != ir.ProfileRelease, Peephole: toggleOn(o.Peephole)})
```

- [ ] **Step 7: CLI: toggle table, rows, items and error text**

File: `cmd/wasbas-dev/passes.go`
```go
package main

import (
	"fmt"
	"io"
	"strings"

	"aurago/internal/wasbas/compiler"
	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/opt"
)

func init() {
	register("passes", "(no arguments; prints the optimizer passes, their profiles and what they do)", cmdPasses)
}

// passToggle is a --passes item that is not an opt pass (P5-5, P5b-1): a compiler.Options field
// that is on when nil.
type passToggle struct {
	name     string
	profiles string
	desc     string
	field    func(o *compiler.Options) **bool
}

// passToggles lists the toggles in the order of the passes table and of the --passes error text.
var passToggles = []passToggle{
	{name: "fuelthin", profiles: "debug,ide", desc: "no fuel check in short counted loops; the enclosing check pays their trips", field: func(o *compiler.Options) **bool { return &o.FuelThin }},
	{name: "packed", profiles: "debug,ide,release", desc: "Byte, SByte, Short, UShort and Boolean arrays store 8 or 16 bits per element", field: func(o *compiler.Options) **bool { return &o.Packed }},
	{name: "resumeloops", profiles: "debug,ide,release", desc: "resumable loops stay reducible: fuel wrapper headers, loop-safe resume entries, rematerialized constants", field: func(o *compiler.Options) **bool { return &o.ResumeLoops }},
	{name: "peephole", profiles: "debug,ide,release", desc: "wasm peepholes: no self-copies on edges, no negation before a branch", field: func(o *compiler.Options) **bool { return &o.Peephole }},
}

// cmdPasses prints the pass table: a header, one row per opt.Passes entry and one row per toggle.
func cmdPasses(args []string, stdout, stderr io.Writer) int {
	if len(args) != 0 {
		fmt.Fprintln(stderr, "passes: takes no arguments")
		return exitUsage
	}
	fmt.Fprintf(stdout, "%-12s %-17s %s\n", "PASS", "PROFILES", "DESCRIPTION")
	for _, p := range opt.Passes {
		fmt.Fprintf(stdout, "%-12s %-17s %s\n", p.Name, passProfiles(p.Field), p.Desc)
	}
	for _, tg := range passToggles {
		fmt.Fprintf(stdout, "%-12s %-17s %s\n", tg.name, tg.profiles, tg.desc)
	}
	return exitOK
}

// passProfiles lists debug, ide and release, in this order, for the profiles whose pass set
// turns the pass on.
func passProfiles(field func(o *opt.Options) *bool) string {
	var on []string
	for _, p := range []ir.Profile{ir.ProfileDebug, ir.ProfileIDERun, ir.ProfileRelease} {
		o := opt.ForProfile(p)
		if *field(&o) {
			on = append(on, p.String())
		}
	}
	return strings.Join(on, ",")
}

// passFlag turns a --passes LIST into compiler options for one IR run (level, profile after
// the command's own defaults). The empty LIST gives compiler.Options{}. A toggle item sets its
// field ("name" on, "-name" off); "default" resets every toggle to nil (on), and "none" and
// "all" switch every toggle off or on. Every item except a toggle goes to opt.ParsePasses.
func passFlag(list string, level ir.Level, profile ir.Profile) (compiler.Options, error) {
	var o compiler.Options
	setToggle := func(tg passToggle, on bool) { *tg.field(&o) = &on }
	var rest []string
	for _, item := range strings.Split(list, ",") {
		item = strings.TrimSpace(item)
		name, off := strings.CutPrefix(item, "-")
		if tg, ok := toggleByName(name); ok {
			setToggle(tg, !off)
			continue
		}
		switch item {
		case "":
			continue
		case "default":
			for _, tg := range passToggles {
				*tg.field(&o) = nil
			}
		case "none", "all":
			for _, tg := range passToggles {
				setToggle(tg, item == "all")
			}
		default:
			if !knownPass(name) {
				return compiler.Options{}, fmt.Errorf("--passes: unknown pass %q (valid: %s, default, none, all)", item, strings.Join(passListNames(), ", "))
			}
		}
		rest = append(rest, item)
	}
	if len(rest) > 0 {
		set, err := opt.ParsePasses(strings.Join(rest, ","), passBase(level, profile))
		if err != nil {
			return compiler.Options{}, fmt.Errorf("--passes: %v", err)
		}
		o.Passes = &set
	}
	return o, nil
}

// passBase is the P5-6 pass set a --passes list starts from. At L2 it is the set of the
// profile, with ProfileNone meaning IDE-Run. Below L2 it is the Release set for Release and the
// IDE-Run set otherwise.
func passBase(level ir.Level, profile ir.Profile) opt.Options {
	if profile == ir.ProfileNone {
		profile = ir.ProfileIDERun
	}
	if level != ir.L2 && profile != ir.ProfileRelease {
		return opt.ForProfile(ir.ProfileIDERun)
	}
	return opt.ForProfile(profile)
}

// knownPass reports whether name is a row of opt.Passes.
func knownPass(name string) bool {
	for _, p := range opt.Passes {
		if p.Name == name {
			return true
		}
	}
	return false
}

// toggleByName returns the toggle with this name.
func toggleByName(name string) (passToggle, bool) {
	for _, tg := range passToggles {
		if tg.name == name {
			return tg, true
		}
	}
	return passToggle{}, false
}

// passListNames lists the opt pass names in table order, then the toggle names.
func passListNames() []string {
	names := make([]string, 0, len(opt.Passes)+len(passToggles))
	for _, p := range opt.Passes {
		names = append(names, p.Name)
	}
	for _, tg := range passToggles {
		names = append(names, tg.name)
	}
	return names
}
```

Behaviour is unchanged for every list that worked before:
- `fuelthin`/`-fuelthin` set the field and do not reach `ParsePasses`.
- `default`, `none` and `all` set the toggles and still go to `ParsePasses`.
- Any other item that is not a pass gives the error with the full name list.

- [ ] **Step 8: Docs: § Developer CLI "Pass lists"**

Edit: `documentation/wasbas.md`
Old:
```markdown
- `fuelthin` is fuel-check thinning in Debug and IDE-Run builds, not an optimizer pass. It is on unless the list turns it off with `-fuelthin` or `none`. `fuelthin`, `all` and `default` turn it on again.

Debug at level 2 never optimizes, so only `fuelthin` matters there. Level 0 ignores the list. An unknown item is a usage error (exit code 2). Two examples:
```
New:
```markdown
- Four items are toggles, not optimizer passes; `wasbas-dev passes` lists them after the passes:
  - `fuelthin`: fuel-check thinning in Debug and IDE-Run builds;
  - `packed`: Byte, SByte, Short, UShort and Boolean arrays store 8 or 16 bits per element;
  - `resumeloops`: resumable loops stay reducible (fuel wrapper headers, loop-safe resume entries, rematerialized constants);
  - `peephole`: small wasm peepholes (no self-copies on edges, no negation before a branch).
- A toggle is on unless the list turns it off with `-name` or `none`. `name`, `all` and `default` turn it on again.

Debug at level 2 never optimizes, so only the toggles matter there. Level 0 runs no optimizer, so only `packed` matters there. An unknown item is a usage error (exit code 2). Three examples:
```

Edit: `documentation/wasbas.md`
Old:
```markdown
- `--passes none,promote` runs only `promote`.
```
New:
```markdown
- `--passes none,promote` runs only `promote`, with every toggle off.
- `--passes -packed` keeps 32-bit storage for every array.
```

- [ ] **Step 9: Run the tests and see them pass**

```bash
go test ./internal/wasbas/opt/ ./internal/wasbas/compiler/ ./internal/wasbas/lower/ -count=1
go test ./cmd/wasbas-dev -count=1
```
Expected:
- All `ok`. The lower goldens are byte-identical, because `Packed` is not read yet.
- `TestBuildStopsAtDeadline` is wall-clock sensitive (§11). If only it fails, rerun it alone with `go test ./internal/wasbas/compiler/ -run '(?i)(TestBuildStopsAtDeadline)' -count=1`.

- [ ] **Step 10: The P5b-3 differential on three loop and resume cases**

```bash
WASBAS_PASS_DIFF=1 go test ./internal/wasbas/conformance -run '(?i)(TestPassDifferential)/cases/(arr_boolean|io_line_input_loop|opt_promote_byref_sleep)$' -count=1 -v
```
Expected:
- `ok`.
- `-v` shows `--- PASS: TestPassDifferential/cases/<name>` for each of the three cases.
- No `compile failed` line for the labels `pass-sra`, `pass-packed`, `pass-fuelthin` and `pass-resumeloops`.

- [ ] **Step 11: Format and vet**

```bash
gofmt -l internal/wasbas cmd/wasbas-dev
go vet ./internal/wasbas/... ./cmd/wasbas-dev
```
Expected: no output. If gofmt lists a file, run `gofmt -w` on that file and rerun this step.

- [ ] **Step 12: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): P5b toggles packed, resumeloops and peephole, and the sra pass stub" -- internal/wasbas/opt/sra.go internal/wasbas/opt/registry.go internal/wasbas/opt/opt.go internal/wasbas/opt/registry_test.go internal/wasbas/lower/lower.go internal/wasbas/resume/resume.go internal/wasbas/codegen/codegen.go internal/wasbas/compiler/compiler.go internal/wasbas/compiler/options_test.go cmd/wasbas-dev/passes.go cmd/wasbas-dev/main_test.go internal/wasbas/conformance/run_test.go documentation/wasbas.md
```
Expected:
- `detect-changes` lists:
  - `ProgramContext`, `runStages`, `runBuild`, `passFlag`, `cmdPasses`, `passListNames`, `pipeline` and the edited tests;
  - the new symbols `sra`, `ProgramWith`, `toggleOn`, `toggleByName`, `passToggles` and `TestOptionsTogglesOff`.
- A PARTIAL result is expected (foreign dirty files); note it.
- The helper prints one commit with the thirteen files.

### Task F2: packed i8/i16 arrays

**Files:**
- Create:
  - `internal/wasbas/codegen/packed_test.go`;
  - `internal/wasbas/testdata/conformance/arr_packed_small.bas`, `.out`;
  - `internal/wasbas/testdata/conformance/arr_packed_boolean.bas`, `.out`;
  - `internal/wasbas/testdata/conformance/qb_int_packed.bas`, `.out`.
- Modify:
  - `internal/wasbas/ir/types.go`, `ir/module.go`, `ir/verify.go`, `ir/print.go`;
  - `internal/wasbas/lower/lower.go`, `lower/small.go`;
  - `internal/wasbas/interp/heap.go`, `interp/exec.go`, `interp/compile.go`;
  - `internal/wasbas/codegen/types.go`, `codegen/select.go` (the `OpDataGet` case only).
- Test: `internal/wasbas/ir/verify_test.go`

**Minimal tests (§17.9 F2):**
- **ir:** one test, `TestPackedData`:
  - interning keeps `data_i32` apart from the packed types;
  - the printer form;
  - the verifier accepts `Pack` on `HData`/I32 and rejects it elsewhere.
- **codegen:** one test, `TestPackedDataGet`:
  - with packing on, `Byte` reads are `array.get_u` and `SByte` reads are `array.get_s`, and no read is a plain `array.get`;
  - with packing off, every read is a plain `array.get`. This is a reviewer aid for the toggle.
- **conformance:** the three programs of recon F §3.4.

**Tests this task breaks:** none expected.
- `DataType`/`ArrayType` keep their signatures and names for pack 0. The tests that pin `data_i32`/`arr_i32_1` use them.
- `newData` keeps its signature (`interp/interp_test.go:387`).
- No IR golden contains a small-type or Boolean array (§17.4). Only `qb_gosub` has `data_i32`, which is its DATA table and stays.

- [ ] **Step 1: Impact checks for the edited symbols**

```bash
for s in HeapType DataType ArrayType heapType typeLine irType intData run value subType; do
  node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "$s" --direction upstream --repo .
done
```
Expected:
- One result per symbol.
- `run` (interp `(*interp).run`) and `value` (interp `(*compiler).value`, codegen `(*fctx).value`) are ambiguous across the repo. `HeapType` is used by ir, lower, opt, resume, codegen and interp, so HIGH is likely.
- On HIGH or CRITICAL, stop and report; the coordinator decides (§12).
- On UNKNOWN, confirm with these commands and go on:

```bash
git grep -nE "\.(DataType|ArrayType)\(" -- internal/wasbas
git grep -n "intData" -- internal/wasbas
git grep -nE "ArrayGet(S|U)?\(" -- internal/wasbas/codegen
git grep -nE "case (ir\.)?HData" -- internal/wasbas
```
Expected, with line numbers at 6489a3310:
- **`.DataType(` / `.ArrayType(`:**
  - `codegen/codegen_test.go:185`, `interp/interp_test.go:313`;
  - `ir/ir_test.go:31`, `:41`, `:42`, `:45`, `:46`, `:60`, `:63`, `ir/module.go:191`, `ir/print_test.go:14`, `:76`, `ir/verify_test.go:31`;
  - `lower/lower.go:251`, `lower/qb_gosub.go:36`, `:93`, `:188`;
  - `rtlib/data.go:9`, `:10`, `:11`.

  All keep compiling and keep pack 0. Only `lower.go:251` moves to `ArrayTypePacked`.
- **`intData`:** `interp/exec.go:424`, `:438`, `:452`, `:466`, `:467`, `:482`, and `heap.go:52`, `:153`.
- **`ArrayGet`:** `codegen/runtime.go:154` (stack), `:218` (`$str`), `select.go:273`, `:275`.
- **`case HData`:** `codegen/types.go:76`, `ir/print.go:110`, `ir/verify.go:220`.

- [ ] **Step 2: Write the three conformance programs**

File: `internal/wasbas/testdata/conformance/arr_packed_small.bas`
```basic
' arr_packed_small: Byte, SByte, Short and UShort arrays (8- and 16-bit storage) keep their extremes
Type PackRec
    c(2) As Byte
End Type
Sub PutShort(a() As Short, k As Integer, v As Short)
    a(k) = v
End Sub
Sub DoubleU(ByRef x As UShort)
    x = x + x
End Sub
Dim b(2) As Byte
b(1) = 255
b(2) = 128
Print b(0); b(1); b(2)
Dim sb(1 To 3) As SByte
sb(1) = -128
sb(2) = 127
sb(3) = -1
Print LBound(sb); UBound(sb); sb(1); sb(2); sb(3)
Dim s() As Short
ReDim s(3)
PutShort s, 0, -32768
PutShort s, 3, 32767
Print s(0); s(1); s(2); s(3)
Dim u(1) As UShort
u(0) = 65535
u(1) = 30000
DoubleU u(1)
Print u(0); u(1)
Dim total As Long
For Each bv As Byte In b
    total += bv
Next
For Each sv As SByte In sb
    total += sv
Next
For Each hv As Short In s
    total += hv
Next
For Each uv As UShort In u
    total += uv
Next
Print "sum " & total
ReDim Preserve s(5)
s(5) = -2
Print UBound(s); s(0); s(3); s(4); s(5)
Dim p As PackRec, q As PackRec
p.c(1) = 250
q = p
q.c(1) = 7
Print p.c(1); q.c(1)
Dim e() As Byte
ReDim e(1)
e(1) = 200
Erase e
Print UBound(e)
ReDim e(1)
Print e(0); e(1)
```

File: `internal/wasbas/testdata/conformance/arr_packed_small.out`
```text
 0 255 128
 1 3-128 127-1
-32768 0 0 32767
 65535 60000
sum 125915
 5-32768 32767 0-2
 250 7
-1
 0 0
```

File: `internal/wasbas/testdata/conformance/arr_packed_boolean.bas`
```basic
' arr_packed_boolean: a Boolean array (8-bit storage) through a Sub and a Function, Not on an element, Sleep 0 in loops
Sub MarkEvery(flags() As Boolean, stepBy As Integer)
    Dim i As Integer
    For i = 0 To UBound(flags) Step stepBy
        flags(i) = True
        Sleep 0
    Next
End Sub
Sub Flip(ByRef b As Boolean)
    b = Not b
End Sub
Function CountTrue(flags() As Boolean) As Integer
    Dim i As Integer, n As Integer
    For i = 0 To UBound(flags)
        If flags(i) Then
            n += 1
        End If
    Next
    Return n
End Function
Dim cells(19) As Boolean
MarkEvery cells, 3
Print CountTrue(cells)
Flip cells(1)
cells(3) = Not cells(3)
Print "1 " & cells(1) & ", 3 " & cells(3)
Dim row As String
Dim k As Integer
For k = 0 To 19
    If cells(k) Then
        row = row & "#"
    Else
        row = row & "."
    End If
    Sleep 0
Next
Print row
Print CountTrue(cells)
```

File: `internal/wasbas/testdata/conformance/arr_packed_boolean.out`
```text
 7
1 True, 3 False
##....#..#..#..#..#.
 7
```

File: `internal/wasbas/testdata/conformance/qb_int_packed.bas`
```basic
'$DIALECT: QB
' qb_int_packed: a DEFINT array is Short (16-bit storage); CINT values, REDIM PRESERVE, and a runtime store of 32768 raises 6
' expect-error: 6 @ 23
DEFINT A-Z
REDIM s(3)
FOR i = 0 TO 3
    s(i) = CINT(i * 1000.4)
NEXT i
s(0) = CINT(-32767.6)
PRINT s(0); s(1); s(2); s(3); "|"
REDIM PRESERVE s(5)
s(5) = 32767
PRINT UBOUND(s); s(0); s(3); s(4); s(5); "|"
DIM t(2) AS INTEGER
t(1) = -1
t(2) = s(5)
PRINT t(1) + t(2); "|"
x& = 32767
s(4) = x&
PRINT s(4); "|"
x& = x& + 1
PRINT "storing"; x&; "|"
s(4) = x&
PRINT "never"
```

File: `internal/wasbas/testdata/conformance/qb_int_packed.out`
```text
-32768  1000  2001  3001 |
 5 -32768  3001  0  32767 |
 32766 |
 32767 |
storing 32768 |
```

- [ ] **Step 3: Run the programs before packing (they pin today's behaviour)**

```bash
go test ./internal/wasbas/conformance -run '(?i)(TestConformance)/cases/(arr_packed_small|arr_packed_boolean|qb_int_packed)$' -count=1 -v
```
Expected:
- `ok`, with `--- PASS` for each of the three cases. The interpreter runs at L0, L1, L2 (IDE chaos 1–3) and L2-Release, and the builds for all three profiles validate.
- Packing is not implemented yet, so a failure here means the program or its `.out` is wrong, not the code. In that case:
  1. Stop. Do not edit code.
  2. Report the failure with the output of `go run ./cmd/wasbas-dev run --level 0 <file>`.

  The coordinator corrects the plan text.

- [ ] **Step 4: Write the failing unit tests**

Edit: `internal/wasbas/ir/verify_test.go`
Old:
```go
			t.Errorf("%s: got %v, want an error mentioning %q", c.name, err, c.want)
		}
	}
}
```
New:
```go
			t.Errorf("%s: got %v, want an error mentioning %q", c.name, err, c.want)
		}
	}
}

// TestPackedData is the F2 ir test (P5b Part F): packed data types intern on (elem, pack) and
// (elem, rank, pack) apart from the unpacked ones, the printer shows the pack, and the verifier
// accepts Pack only on data of i32.
func TestPackedData(t *testing.T) {
	m := newFixture().m
	a := m.ArrayTypePacked(I32, 1, NarrowS8)
	d := a.Data
	if a.Name != "arr_s8_1" || d.Name != "data_s8" || d.Pack != NarrowS8 || a.Pack != NarrowI32 {
		t.Fatalf("packed array $%s over $%s (pack %s)", a.Name, d.Name, d.Pack)
	}
	if m.ArrayTypePacked(I32, 1, NarrowS8) != a || m.DataTypePacked(I32, NarrowS8) != d {
		t.Fatal("packed types are not interned")
	}
	plain := m.DataType(I32)
	if plain == d || plain.Pack != NarrowI32 || m.ArrayType(I32, 1).Data != plain {
		t.Fatal("data_i32 and arr_i32_1 must stay apart from the packed types")
	}
	if u := m.DataTypePacked(I32, NarrowU16); u.Name != "data_u16" || u == d {
		t.Fatalf("u16 data is $%s", u.Name)
	}
	if err := Verify(m); err != nil {
		t.Fatalf("packed data of i32 rejected: %v", err)
	}
	text := Print(m)
	for _, want := range []string{
		"type $data_i32 = data i32\n",
		"type $data_s8 = data i32 packed s8\n",
		"type $arr_s8_1 = array $data_s8 rank 1\n",
		"type $data_u16 = data i32 packed u16\n",
	} {
		if !strings.Contains(text, want) {
			t.Errorf("Print lacks %q:\n%s", want, text)
		}
	}
	for _, c := range []struct {
		name string
		mut  func(m *Module)
	}{
		{"i64 data", func(m *Module) { m.DataTypePacked(I64, NarrowS8) }},
		{"struct", func(m *Module) { m.StructType("T_Q", []Field{{Name: "x", Type: I32}}).Pack = NarrowU8 }},
		{"unknown kind", func(m *Module) { m.DataTypePacked(I32, NarrowKind(9)) }},
	} {
		bad := newFixture().m
		c.mut(bad)
		if err := Verify(bad); err == nil || !strings.Contains(err.Error(), "packed storage") {
			t.Errorf("%s: got %v, want a packed storage error", c.name, err)
		}
	}
}
```

File: `internal/wasbas/codegen/packed_test.go`
```go
package codegen

import (
	"context"
	"testing"

	"aurago/internal/wasbas/ir"
	"aurago/internal/wasbas/lower"
	"aurago/internal/wasbas/opt"
	"aurago/internal/wasbas/resume"
	"aurago/internal/wasbas/sema"
	"aurago/internal/wasbas/wasm"
)

// packedSrc reads a Byte array in ByteAt and an SByte array in SByteAt.
const packedSrc = "Function ByteAt(i As Integer) As Integer\n" +
	"  Dim a(3) As Byte\n" +
	"  a(i) = 200\n" +
	"  ByteAt = a(i)\n" +
	"End Function\n" +
	"Function SByteAt(i As Integer) As Integer\n" +
	"  Dim a(3) As SByte\n" +
	"  a(i) = -100\n" +
	"  SByteAt = a(i)\n" +
	"End Function\n" +
	"Print ByteAt(1); SByteAt(2)\n"

// TestPackedDataGet is the F2 codegen test (P5b Part F). With packing on, a Byte array read is
// array.get_u and an SByte array read is array.get_s, never a plain array.get (the validator
// rejects a plain array.get on a packed array). With packing off, both are a plain array.get.
func TestPackedDataGet(t *testing.T) {
	for _, packed := range []bool{true, false} {
		res := sema.CheckSource("packed.bas", packedSrc, sema.DefaultOptions())
		if res.HasErrors() {
			t.Fatal("sema errors")
		}
		m, diags := lower.ProgramWith(context.Background(), res, lower.Options{Packed: packed})
		if len(diags) > 0 || m == nil {
			t.Fatalf("lower: %+v", diags)
		}
		if err := opt.Run(m, opt.BaseOptions()); err != nil {
			t.Fatalf("opt: %v", err)
		}
		if err := resume.Lower(m, resume.Options{Profile: ir.ProfileRelease}); err != nil {
			t.Fatalf("resume.Lower: %v", err)
		}
		out, err := Emit(m, Options{Profile: ir.ProfileRelease})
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
		want := map[string]uint32{"ByteAt": wasm.GCArrayGetU, "SByteAt": wasm.GCArrayGetS}
		if !packed {
			want = map[string]uint32{"ByteAt": wasm.GCArrayGet, "SByteAt": wasm.GCArrayGet}
		}
		for i, f := range m.Funcs {
			sub, ok := want[f.Name]
			if !ok {
				continue
			}
			delete(want, f.Name)
			gets := 0
			for _, in := range decodeInsns(t, mod.Code[i].Body) {
				if in.op != wasm.OpPrefixGC {
					continue
				}
				switch uint32(in.imm) {
				case wasm.GCArrayGet, wasm.GCArrayGetS, wasm.GCArrayGetU:
					gets++
					if uint32(in.imm) != sub {
						t.Errorf("packed=%v: %s reads an array with GC sub-opcode %d, want %d", packed, f.Name, in.imm, sub)
					}
				}
			}
			if gets == 0 {
				t.Errorf("packed=%v: %s reads no array", packed, f.Name)
			}
		}
		if len(want) != 0 {
			t.Errorf("packed=%v: no function %v", packed, want)
		}
	}
}
```

- [ ] **Step 5: Run the unit tests and see them fail**

```bash
go test ./internal/wasbas/ir/ -run '(?i)(TestPackedData)' -count=1
go test ./internal/wasbas/codegen/ -run '(?i)(TestPackedDataGet)' -count=1
```
Expected:
- **ir:** build failure, `m.ArrayTypePacked undefined (type *Module has no field or method ArrayTypePacked)`.
- **codegen:** FAIL. The test compiles, because F1 added `lower.ProgramWith`. It reports `packed=true: ByteAt reads an array with GC sub-opcode 11, want 13` and `packed=true: SByteAt reads an array with GC sub-opcode 11, want 12`.

- [ ] **Step 6: IR: `Pack`, packed interning, verifier check, printer**

Edit: `internal/wasbas/ir/types.go`
Old:
```go
// HeapType is a GC heap type of the module.
type HeapType struct {
	Index  int
	Kind   HeapKind
	Name   string
	Elem   Type
	Rank   int
	Data   *HeapType
	Fields []Field
	Super  *HeapType
}
```
New:
```go
// HeapType is a GC heap type of the module. Pack is the packed storage of an HData of I32
// (P5b Part F): 0 stores 32 bits per element, NarrowS8/NarrowU8 8 bits and NarrowS16/NarrowU16
// 16 bits, and the kind's signedness says how data.get extends. Values stay I32.
type HeapType struct {
	Index  int
	Kind   HeapKind
	Name   string
	Elem   Type
	Rank   int
	Data   *HeapType
	Fields []Field
	Super  *HeapType
	Pack   NarrowKind
}
```

Edit: `internal/wasbas/ir/module.go`
Old:
```go
// DataType returns the interned "data_<elem>" array type.
func (m *Module) DataType(elem Type) *HeapType {
	for _, h := range m.Types {
		if h.Kind == HData && h.Elem.Equal(elem) {
			return h
		}
	}
	return m.addType(&HeapType{Kind: HData, Name: "data_" + typeTag(elem), Elem: elem})
}

// ArrayType returns the interned BASIC array object type "arr_<elem>_<rank>".
func (m *Module) ArrayType(elem Type, rank int) *HeapType {
	for _, h := range m.Types {
		if h.Kind == HArray && h.Rank == rank && h.Data != nil && h.Data.Elem.Equal(elem) {
			return h
		}
	}
	d := m.DataType(elem)
	fields := []Field{{Name: "data", Type: Ref(d)}}
	for i := 0; i < rank; i++ {
		fields = append(fields, Field{Name: fmt.Sprintf("lb%d", i), Type: I32}, Field{Name: fmt.Sprintf("len%d", i), Type: I32})
	}
	return m.addType(&HeapType{Kind: HArray, Name: fmt.Sprintf("arr_%s_%d", typeTag(elem), rank), Rank: rank, Data: d, Fields: fields})
}
```
New:
```go
// DataType returns the interned "data_<elem>" array type with 32-bit storage (pack 0).
func (m *Module) DataType(elem Type) *HeapType { return m.DataTypePacked(elem, NarrowI32) }

// DataTypePacked returns the data type of elem with packed storage pack, interned on (elem,
// pack) (P5b Part F): "data_<elem>" for pack 0, else "data_s8", "data_u8", "data_s16" or
// "data_u16". Only I32 elements may be packed; the verifier checks it.
func (m *Module) DataTypePacked(elem Type, pack NarrowKind) *HeapType {
	for _, h := range m.Types {
		if h.Kind == HData && h.Pack == pack && h.Elem.Equal(elem) {
			return h
		}
	}
	return m.addType(&HeapType{Kind: HData, Name: "data_" + packTag(elem, pack), Elem: elem, Pack: pack})
}

// ArrayType returns the interned BASIC array object type "arr_<elem>_<rank>" over
// DataType(elem).
func (m *Module) ArrayType(elem Type, rank int) *HeapType {
	return m.ArrayTypePacked(elem, rank, NarrowI32)
}

// ArrayTypePacked returns the BASIC array object type over DataTypePacked(elem, pack), interned
// on (elem, rank, pack): "arr_<elem>_<rank>" for pack 0, else for example "arr_s8_1".
func (m *Module) ArrayTypePacked(elem Type, rank int, pack NarrowKind) *HeapType {
	for _, h := range m.Types {
		if h.Kind == HArray && h.Rank == rank && h.Data != nil && h.Data.Pack == pack && h.Data.Elem.Equal(elem) {
			return h
		}
	}
	d := m.DataTypePacked(elem, pack)
	fields := []Field{{Name: "data", Type: Ref(d)}}
	for i := 0; i < rank; i++ {
		fields = append(fields, Field{Name: fmt.Sprintf("lb%d", i), Type: I32}, Field{Name: fmt.Sprintf("len%d", i), Type: I32})
	}
	return m.addType(&HeapType{Kind: HArray, Name: fmt.Sprintf("arr_%s_%d", packTag(elem, pack), rank), Rank: rank, Data: d, Fields: fields})
}

// packTag is the name part of elem with packed storage pack: the pack ("s8") when set, else
// typeTag(elem).
func packTag(elem Type, pack NarrowKind) string {
	if pack != NarrowI32 {
		return pack.String()
	}
	return typeTag(elem)
}
```

Edit: `internal/wasbas/ir/verify.go`
Old:
```go
func (v *verifier) heapType(h *HeapType) {
	switch h.Kind {
```
New:
```go
func (v *verifier) heapType(h *HeapType) {
	if h.Pack != NarrowI32 && (h.Kind != HData || !h.Elem.Equal(I32) || !h.Pack.Valid()) {
		v.failf("type $%s: packed storage %s needs data of i32", h.Name, h.Pack)
	}
	switch h.Kind {
```

Edit: `internal/wasbas/ir/print.go`
Old:
```go
	case HData:
		return "type $" + h.Name + " = data " + h.Elem.String()
```
New:
```go
	case HData:
		if h.Pack != NarrowI32 {
			return "type $" + h.Name + " = data " + h.Elem.String() + " packed " + h.Pack.String()
		}
		return "type $" + h.Name + " = data " + h.Elem.String()
```

- [ ] **Step 7: Lowering: `packOf` and the array heap**

Edit: `internal/wasbas/lower/small.go`
Old:
```go
func narrowKindOf(t types.Type) ir.NarrowKind { return ir.NarrowKind(types.NarrowKind(t)) }
```
New:
```go
func narrowKindOf(t types.Type) ir.NarrowKind { return ir.NarrowKind(types.NarrowKind(t)) }

// packOf is the packed storage of an array of t (P5b Part F, P5b-5): the narrow kind of Byte,
// SByte, Short and UShort, s8 for Boolean (only -1 and 0 are ever stored), and 0 (32-bit
// storage) for every other type or when packing is off. The store checks (convert, fitSmall,
// checkSmall) keep every stored value in range, so packing is lossless.
func (l *lowerer) packOf(t types.Type) ir.NarrowKind {
	if !l.packed {
		return ir.NarrowI32
	}
	if t.Kind() == types.Boolean {
		return ir.NarrowS8
	}
	return narrowKindOf(t)
}
```

Edit: `internal/wasbas/lower/lower.go`
Old:
```go
		return ir.Ref(l.m.ArrayType(l.irType(a.Elem), a.Rank))
```
New:
```go
		return ir.Ref(l.m.ArrayTypePacked(l.irType(a.Elem), a.Rank, l.packOf(a.Elem)))
```

`irType` is the only place that chooses an array heap. `arrHeap`, `dimArray`, `redim`, `preserve`, `erase`, `fixedArray`, `foreach` and literals all take the heap from it, so their data ops inherit the pack (recon F §1.3). DATA tables call `DataType(ir.I32)` directly and stay i32.

- [ ] **Step 8: Interpreter: packed `intData`**

Edit: `internal/wasbas/interp/heap.go`
Old:
```go
// Heap objects. Strings keep UTF-16 units; i32 and i64 elements share []int64.
type strObj struct{ u []uint16 }
type intData struct{ v []int64 }
```
New:
```go
// Heap objects. Strings keep UTF-16 units; i32 and i64 elements share []int64. A packed
// intData (pack != 0, P5b Part F) keeps only the low 8 or 16 bits of each element, like a wasm
// i8 or i16 array: data.new, data.set and data.fill wrap (packStore), data.get extends
// (packLoad). It is still charged 8 bytes per element (P5b-5).
type strObj struct{ u []uint16 }
type intData struct {
	v    []int64
	pack ir.NarrowKind
}
```

Edit: `internal/wasbas/interp/heap.go`
Old:
```go
	return &refData{v: v}
}
```
New:
```go
	return &refData{v: v}
}

// newPacked allocates a packed intData of n elements (pack is an ir.NarrowKind taken from
// instr.imm), all equal to the wrapped initI. It is charged like every intData (P5b-5).
func (it *interp) newPacked(pack, n, initI int64) *intData {
	k := ir.NarrowKind(pack)
	o := it.newData(dataInt, n, packStore(k, initI), 0, nil).(*intData)
	o.pack = k
	return o
}

// packStore wraps x to the bits a packed element keeps: the low 8 bits for s8 and u8, the low
// 16 bits for s16 and u16 (wasm array.set and array.fill on an i8 or i16 array).
func packStore(pack ir.NarrowKind, x int64) int64 {
	switch pack {
	case ir.NarrowS8, ir.NarrowU8:
		return x & 0xFF
	case ir.NarrowS16, ir.NarrowU16:
		return x & 0xFFFF
	}
	return x
}

// packLoad extends the stored bits of a packed element to an i32 value: sign-extended for s8
// and s16 (array.get_s), unchanged for u8 and u16 (array.get_u; the bits are already masked).
func packLoad(pack ir.NarrowKind, x int64) int64 {
	switch pack {
	case ir.NarrowS8:
		return int64(int8(x))
	case ir.NarrowS16:
		return int64(int16(x))
	}
	return x
}
```

Edit: `internal/wasbas/interp/compile.go`
Old:
```go
		return instr{op: opDataNew, a: a(0), b: a(1), c: dataClass(v.Heap), d: d}, nil
```
New:
```go
		return instr{op: opDataNew, a: a(0), b: a(1), c: dataClass(v.Heap), d: d, imm: int64(v.Heap.Pack)}, nil
```

Edit: `internal/wasbas/interp/exec.go`
Old:
```go
			default:
				R[in.d] = it.newData(in.c, n, I[in.b], 0, nil)
			}
```
New:
```go
			default:
				if in.imm != 0 {
					R[in.d] = it.newPacked(in.imm, n, I[in.b])
				} else {
					R[in.d] = it.newData(in.c, n, I[in.b], 0, nil)
				}
			}
```

Edit: `internal/wasbas/interp/exec.go`
Old:
```go
			case *intData:
				I[in.d] = o.v[idx]
```
New:
```go
			case *intData:
				if o.pack != 0 {
					I[in.d] = packLoad(o.pack, o.v[idx])
				} else {
					I[in.d] = o.v[idx]
				}
```

Edit: `internal/wasbas/interp/exec.go`
Old:
```go
			case *intData:
				o.v[idx] = I[in.c]
```
New:
```go
			case *intData:
				if o.pack != 0 {
					o.v[idx] = packStore(o.pack, I[in.c])
				} else {
					o.v[idx] = I[in.c]
				}
```

Edit: `internal/wasbas/interp/exec.go`
Old:
```go
			case *intData:
				for k := i0; k < i0+n; k++ {
					o.v[k] = I[in.c]
				}
```
New:
```go
			case *intData:
				x := I[in.c]
				if o.pack != 0 {
					x = packStore(o.pack, x)
				}
				for k := i0; k < i0+n; k++ {
					o.v[k] = x
				}
```

`data.copy` copies stored bits between objects of one heap type and stays unchanged, as does `data.len`.

- [ ] **Step 9: Codegen: i8/i16 storage and `array.get_s`/`get_u`**

Edit: `internal/wasbas/codegen/types.go`
Old:
```go
	case ir.HData:
		return wasm.Array(true, nil, wasm.MutField(g.valType(h.Elem)))
```
New:
```go
	case ir.HData:
		switch h.Pack {
		case ir.NarrowS8, ir.NarrowU8:
			return wasm.Array(true, nil, wasm.MutField(wasm.I8))
		case ir.NarrowS16, ir.NarrowU16:
			return wasm.Array(true, nil, wasm.MutField(wasm.I16))
		}
		return wasm.Array(true, nil, wasm.MutField(g.valType(h.Elem)))
```

Edit: `internal/wasbas/codegen/types.go`
Old:
```go
// heapTypes lists the non-function types of the rec group in index order.
```
New:
```go
// packedRead reports how data.get reads an element of h: packed means array.get_s or
// array.get_u instead of array.get, and signed picks array.get_s. $str is u16; packed data
// follows its Pack (P5b Part F).
func packedRead(h *ir.HeapType) (packed, signed bool) {
	switch {
	case h == nil:
		return false, false
	case h.Kind == ir.HString:
		return true, false
	case h.Pack == ir.NarrowS8, h.Pack == ir.NarrowS16:
		return true, true
	case h.Pack == ir.NarrowU8, h.Pack == ir.NarrowU16:
		return true, false
	}
	return false, false
}

// heapTypes lists the non-function types of the rec group in index order.
```

Edit: `internal/wasbas/codegen/select.go`
Old:
```go
	case ir.OpDataGet:
		fc.args(v)
		if v.Heap != nil && v.Heap.Kind == ir.HString {
			a.ArrayGetU(fc.heapIdx(v))
		} else {
			a.ArrayGet(fc.heapIdx(v))
		}
```
New:
```go
	case ir.OpDataGet:
		fc.args(v)
		switch packed, signed := packedRead(v.Heap); {
		case signed:
			a.ArrayGetS(fc.heapIdx(v))
		case packed:
			a.ArrayGetU(fc.heapIdx(v))
		default:
			a.ArrayGet(fc.heapIdx(v))
		}
```

`array.new`, `array.set` and `array.fill` take an i32 operand on packed arrays (the validator uses `Unpacked()`), and `array.copy` copies within one type. `DataNew`, `DataSet`, `DataCopy` and `DataFill` therefore stay as they are. This edit touches only the `OpDataGet` case. H4 must not anchor in it (§17.3).

- [ ] **Step 10: Run the unit tests and the touched packages**

```bash
go test ./internal/wasbas/ir/ ./internal/wasbas/codegen/ ./internal/wasbas/interp/ ./internal/wasbas/lower/ ./internal/wasbas/opt/ ./internal/wasbas/resume/ -count=1
```
Expected:
- All `ok`, including `TestPackedData` and `TestPackedDataGet`.
- `TestIRGoldens` writes nothing and passes: no golden contains a small-type or Boolean array.
- `TestRunOnLoweredPrograms` (opt) stays green.

- [ ] **Step 11: Conformance, demos, differential and Node**

```bash
go test ./internal/wasbas/conformance -run '(?i)(TestConformance)/cases/(arr_packed_small|arr_packed_boolean|qb_int_packed)$' -count=1 -v
go test ./internal/wasbas/conformance -count=1
go test ./internal/wasbas/examples -count=1
WASBAS_PASS_DIFF=1 go test ./internal/wasbas/conformance -run '(?i)(TestPassDifferential)/cases/(arr_packed_small|arr_packed_boolean|qb_int_packed|arr_boolean|qb_int_option_base|qb_demo_int_tables)$' -count=1 -v
go run ./cmd/wasbas-dev ir --level 0 internal/wasbas/testdata/conformance/arr_packed_boolean.bas | grep -c "data i32 packed s8"
go run ./cmd/wasbas-dev ir --level 0 --passes -packed internal/wasbas/testdata/conformance/arr_packed_boolean.bas | grep -c "data i32 packed"
npm run test:wasbas
```
Expected:
- **The three new cases:** `--- PASS` for each. The builds validate in Go with i8/i16 arrays.
- **Full conformance and `examples`:** `ok`. `TestDemos` covers `primes` (666,667 Booleans) and the QB DEFINT demos.
  - Under heavy CPU load, WB5006/WB5008 can appear (§16.3). Then rerun the failing package with `-p 1 -parallel 4` before treating it as a failure.
- **Differential:** `--- PASS` for all six cases. The `pass-packed` run (packed) and the per-pass runs (unpacked) agree with the `.out` files.
- **IR spot check:**
  - the first `grep -c` prints `1` (`type $data_s8 = data i32 packed s8`);
  - the second prints `0` and grep exits 1, which is expected: `-packed` gives `data_i32`.
- **Node:** every conformance case in debug, ide and release, plus the demos, OK. This is V8's run of the packed arrays.

- [ ] **Step 12: Format and vet**

```bash
gofmt -l internal/wasbas cmd/wasbas-dev
go vet ./internal/wasbas/... ./cmd/wasbas-dev
```
Expected: no output. If gofmt lists a file, run `gofmt -w` on that file and rerun this step.

- [ ] **Step 13: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): packed i8/i16 arrays for Byte, SByte, Short, UShort and Boolean" -- internal/wasbas/ir/types.go internal/wasbas/ir/module.go internal/wasbas/ir/verify.go internal/wasbas/ir/print.go internal/wasbas/ir/verify_test.go internal/wasbas/lower/lower.go internal/wasbas/lower/small.go internal/wasbas/interp/heap.go internal/wasbas/interp/exec.go internal/wasbas/interp/compile.go internal/wasbas/codegen/types.go internal/wasbas/codegen/select.go internal/wasbas/codegen/packed_test.go internal/wasbas/testdata/conformance/arr_packed_small.bas internal/wasbas/testdata/conformance/arr_packed_small.out internal/wasbas/testdata/conformance/arr_packed_boolean.bas internal/wasbas/testdata/conformance/arr_packed_boolean.out internal/wasbas/testdata/conformance/qb_int_packed.bas internal/wasbas/testdata/conformance/qb_int_packed.out
```
Expected:
- `detect-changes` lists:
  - `HeapType`, `DataType`, `ArrayType`, `heapType`, `typeLine`, `irType`, `intData`, `run`, `value` and `subType`;
  - the new `DataTypePacked`, `ArrayTypePacked`, `packTag`, `packOf`, `newPacked`, `packStore`, `packLoad`, `packedRead` and the two tests.
- PARTIAL is expected; note it.
- The helper prints one commit with the nineteen files.

- [ ] **Step 14: After-batch checks (batch 8 ★, Part 0 §11)**

```bash
go test ./internal/wasbas/... ./cmd/wasbas-dev -count=1
npm run test:wasbas
gofmt -l internal/wasbas cmd/wasbas-dev
go vet ./internal/wasbas/... ./cmd/wasbas-dev
```
Expected:
- Every package `ok`, Node OK, and gofmt and vet print nothing.
- `TestBuildStopsAtDeadline` is wall-clock sensitive: rerun it alone before counting it.
- On WB5006/WB5008 under load, rerun `conformance`, `examples` and `manual` with `-p 1 -parallel 4` (§16.3).
- Then the coordinator runs the combined ★ review of F1 and F2 (reader-agent).

## Self-review

- **Part 0 coverage.**
  - **P5b-1:**
    - field names `Packed`, `ResumeLoops`, `Peephole` (nil = on, via `toggleOn`);
    - `lower.Options{Packed}`, `lower.ProgramWith`, with `ProgramContext` = packed on;
    - `resume.Options.Loops` and `codegen.Options.Peephole`, zero = off and set by `runStages`/`runBuild`;
    - rows in the order `fuelthin, packed, resumeloops, peephole` with the exact PROFILES and DESCRIPTION, 18 lines with `sra`;
    - the exact error text.
  - **P5b-2:** `SRA`, the row after `unroll` with the exact Desc, the fixpoint `sccp, constfold, copyprop, sra, gvn, licm, range, dce, simplifycfg`, no `effects`, and `ForProfile`/`BaseOptions` unchanged.
  - **P5b-3:** per-pass L1 runs with `Packed: &false`; `pass-packed`; `pass-fuelthin` plus `ResumeLoops: &false`; `pass-resumeloops`.
  - **P5b-5 and §17.4:**
    - Boolean is s8;
    - accounting stays `16+8n`;
    - DATA tables stay `data_i32`;
    - the names `data_s8`/`arr_s8_<rank>`;
    - the printer form `= data i32 packed s8`;
    - the verifier is HData/I32 only;
    - codegen emits `i8`/`i16` and `get_s`/`get_u`, and nothing else changes;
    - the interpreter extends on get and wraps on set, fill and new.
  - **§17.9:** F1 and F2 add exactly the listed tests. F2's only extra is the packing-off half of `TestPackedDataGet`, as a reviewer aid.
  - **§17.3 ownership:** only the listed files are touched. `select.go` changes only in `OpDataGet`, and `opt/sra.go` keeps `func sra(pc *passCtx, f *ir.Func) bool` for G1.
- **Change requests:** CR F-1 (`DataTypePacked`/`ArrayTypePacked`) and CR F-2 (`packed` at level 0).
- **Placeholder scan:** none. Every File block is complete, and every Old block is copied from 6489a3310 and unique in its file.
- **Type consistency:**
  - `NarrowKind` is the `int64` type of `ir/ops.go`. `instr.imm` is `int64`.
  - The GC sub-opcodes are `uint32`. They are compared through `uint32(in.imm)`.
  - `compiler.Options` toggles are `*bool`. The `passToggle.field` accessor returns `**bool`.
- **Goldens:** none change (§17.4). No Generate step.
- **Commit lines:** both list every path written, F1 with 13 and F2 with 19. Nothing is outside the repo.
