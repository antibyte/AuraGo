# WasBas P5 — Part 0: overview and contract (optimizer + benchmarks)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Part 0 has no tasks of its own. It is the binding contract for Parts A–E (phase P5a) and Parts F–K (phase P5b). Do not rename, retype or reinterpret anything defined here. A part may add names that stay internal to it, as long as they follow the naming rule of §5.0. Where this file says "Part X's plan defines", that plan is the contract for the Go shape, and later parts follow it.

**Goal:** WasBas programs run fast without any change in what they print, which errors they raise or on which line. P5a delivers:
- a benchmark suite with JS references;
- a pass registry with per-pass toggles and a per-pass differential test;
- a shared analysis library;
- eight new optimizer passes: `promote`, `sccp`, `gvn`, `licm`, `range`, `strbuild`, `inline`, `unroll`;
- cheaper fuel checks (fuel in a local, thinning of short counted loops);
- the first measured numbers in `documentation/wasbas.md`.

P5b adds packed arrays, scalar replacement, wasm peepholes, the WebGL2 sprite batcher, the SIMD and JS String Builtins evaluation, and the final §17 report.

**Base:** main at 2aae3648b (P4c landed and pushed). Line numbers below are at that commit; always confirm them against the real file.

**Measured baseline** (probe on Node 24.11.1, main 2aae3648b, scratch `C:/disposable/wasbas/p5/probe`):

| Kernel | Release vs JS | IDE-Run vs JS | Note |
|---|---|---|---|
| mandelbrot (Function with Double locals) | 1.02–1.07× | 1.00× | already at target |
| sieve, module-level code, Integer array 2M ×5 | 1.49–1.61× | 2.2–2.5× | module `Dim` variables are wasm globals |
| the same sieve inside a Function (locals) | 1.00× | 1.95× | IDE fuel overhead about 95% on a tight loop |
| strcat `s = s + "x"` 20,000 times | 172–183× | 284–378× | `rt_str_concat` copies; JS uses ropes |

- **Sizes.** Hello world: Release 702 B, IDE 969 B (target ≤ 4 KB, met).
- **Compile time** for a generated 10,503-line program:
  - `check` 163–171 ms including process start (target ≤ 150 ms, borderline);
  - Release build 486 ms (target ≤ 1.5 s, met);
  - IDE build 872 ms.

**Architecture:**
- **One registry, one pipeline.** `opt.Passes` is the only source of pass names. `opt.RunContext` runs the fixed order of P5-7. Every pass can be switched off through `compiler.Options` and the CLI `--passes`.
- **Shared analyses.** The new package `internal/wasbas/analysis` holds use lists, the loop forest, memory effects with call summaries, the call graph and trip counts. opt and resume both use it. It never imports opt.
- **New code in new files.** Each pass lives in its own file in `opt/`. Existing files get hooks only.
- **Fuel.** Codegen keeps the fuel counter in a wasm local. Resume drops the check of short counted loops and charges their trips to the enclosing check.
- **Interpreter stays the oracle.** The string builder is rtlib IR, so the interpreter runs it unchanged. No interpreter change is needed in P5a.
- **Measure first.** The benchmark suite lands before the first pass, so every task can be measured.

**Tech Stack:**
- Go 1.27.4, standard library only.
- Vanilla JS (ES modules) for the scripts under `scripts/wasbas/`.
- Node ≥ 22; Git Bash.
- Wasm features stay the P4 set.
- Nothing is loaded at run time.

**Spec:** `docs/superpowers/specs/2026-12-04-wasbas-design.md` §4.1, §4.4, §4.5, §5.5, §5.6, §16, §17, §19 P5, §20.

**Earlier contracts:** `…-wasbas-p1-0-overview.md` and `2026-12-09-wasbas-p4b-0-overview.md` (whose §13, §16 and §20.3 this file adapts). Everything frozen there still holds unless §1 here changes it.

**Plan files** (under `docs/superpowers/plans/`, git-ignored, committed by the coordinator through `commit-paths.sh`):
- `2026-12-10-wasbas-p5-0-overview.md` (this file);
- P5a: `2026-12-10-wasbas-p5a-a-bench.md`, `…-p5a-b-infra.md`, `…-p5a-c-scalar.md`, `…-p5a-d-fuel-strings.md`, `…-p5a-e-docs.md`;
- P5b: written after P5a has landed, and dated on the day they are written.

**Research notes** (file:line facts at 2aae3648b) are in `C:/disposable/wasbas/p5/`:
- `decisions.md`;
- `recon/ir-opt.md`, `recon/backend.md`, `recon/bench.md`.

---

## 1. Decisions and spec amendments (P5-1 … P5-22)

This list wins over the spec for P5. Each entry gives the rule and who decided it, or the evidence.

**P5-1 Two sub-phases under one contract.**
- **P5a:** Parts A–E: bench, infrastructure, scalar passes, fuel/strings/inline/unroll, measurements.
- **P5b:** Parts F–K: packed i8/i16 arrays, escape analysis with scalar replacement of TYPE values, wasm peepholes, the WebGL2 sprite batcher, the SIMD128 and JS String Builtins evaluation, and the final §17 report.
- P5b plans are written after P5a lands, against the real code.

*Decided by:* coordinator (D1).

**P5-2 Letters and files.**
- Parts continue across the sub-phases: A, B, C, D, E (P5a) and F, G, H, J, K (P5b). There is no letter I.
- Task ids are `<letter><n>`. Plan files are as listed above.

*Decided by:* coordinator (D2).

**P5-3 Lean tests (standing user rule: "nichts übertriebenes").** Every task adds exactly the tests §11 lists for it. Never add stress, fuzz, property or exhaustive suites. There is one combined review per ★ batch. *Decided by:* coordinator (D13, D15).

**P5-4 Performance is measured, not gated.** No test fails on a time or ratio. Targets are measured with `npm run bench:wasbas` and the Go benchmarks, and reported in `documentation/wasbas.md`. A miss is documented with its cause. *Decided by:* coordinator (D12, D13); spec §16 and §17.

**P5-5 Pass registry.**
- `opt.Options` gets one bool per new pass, plus two inline budgets (§5.0).
- `opt.Passes` is the ordered table (name, description, field accessor).
- The names:
  - P1 passes: `constfold`, `copyprop`, `dce`, `simplifycfg`;
  - new: `promote`, `sccp`, `gvn`, `licm`, `range`, `strbuild`, `inline`, `unroll`.
- `fuelthin` is not an opt pass (it lives in resume), but the CLI accepts it in the same list.

*Decided by:* coordinator (D3). *Adaptation:* the Go function of `range` is `rangeChecks`, because `range` is a Go keyword.

**P5-6 Pass sets per profile.**
- `opt.ForProfile(p)`:
  - Release: every pass, `InlineBudget` 60, `InlineSingle` 200;
  - IDE-Run and ProfileNone: every pass, `InlineBudget` 30, `InlineSingle` 0;
  - Debug: none.
- `opt.DefaultOptions()` returns `ForProfile(ir.ProfileIDERun)`. `opt.BaseOptions()` returns the four P1 passes.
- **L1** always optimizes, as today. Its set is `ForProfile(ir.ProfileRelease)` only for Release, and `ForProfile(ir.ProfileIDERun)` for every other profile.
- **Debug at L2** never runs opt (`compiler.go:223` is unchanged). An explicit pass list is ignored there.

*Decided by:* coordinator (D3); the L1 rule keeps `compiler.go:126-127` ("profile is ignored below L2") for all non-Release profiles.

**P5-7 Pipeline order inside `opt.RunContext`:**
1. **Round 0:** `promote`, then `inline`, once each.
2. **Fixpoint loop:** at most `maxRounds` (8) rounds of `sccp, constfold, copyprop, gvn, licm, range, dce, simplifycfg`. It stops after the first round in which no pass changed anything.
3. **Late passes:** `strbuild`, then `unroll`, once each.
4. **Repeat:** if a late pass changed something, the fixpoint loop runs again. It normally ends after one round.

Verification:
- `ir.Verify` runs after every pass run that reported a change, and after every pass of the first fixpoint round. This is today's `c || round == 0` rule (`opt.go:71`).
- Errors keep the forms `"<pass>: <verifier detail>"` and `"<pass>: internal error: <panic>"` (`opt.go:73, :88`).

*Decided by:* coordinator (D3).

**P5-8 Per-pass differential.** `conformance/run_test.go` gains `TestPassDifferential`:
- For every new pass P and every finite case: compile at L1 with `opt.BaseOptions()` plus P only, run the interpreter, and check the expectations (`.out`, expected error and line).
- `fuelthin`: compile at L2 IDE-Run with `BaseOptions()` and `FuelThin` on, and run with chaos seed 1.
- The test is skipped under `-short` and runs parallel per case.
- `TestConformance` keeps the full profile sets, so "all passes together" stays covered at L1, L2 and in Node.

*Decided by:* coordinator (D4). It closes spec §19 exit 2 for the P5a passes; P5b closes it for its own.

**P5-9 Shared analysis package** `internal/wasbas/analysis` (§4). *Decided by:* coordinator (D5).

**P5-10 `promote` is a new pass that is not in the spec list.** A global that no function other than `m.Entry` references becomes SSA values inside `$main`. *Spec amendment:* §19 P5 scope gains "module-global promotion". *Decided by:* coordinator (D6). *Evidence:* the module-level sieve runs at 1.49–1.61× JS because every access is `global.get`/`global.set`.

**P5-11 Memory and check rules for every pass:**
- `StructGet`, `DataGet`, `DataLen` and `GlobalGet` depend on memory. Calls kill memory according to the callee summary.
- Checks are never hoisted, sunk or moved across effects.
- A check may be removed only in two cases:
  - by `gvn`, when an identical check dominates it;
  - by `range`, when the operand ranges prove it cannot fail.
- Every remaining check keeps its error number and stmt operand.
- `OpStmtMark` keeps its order relative to every effect. Pure ops may move.

*Decided by:* coordinator (D7).

**P5-12 `range` proves checks with intervals and linear facts** (§5.5).
- Three patterns are required, each pinned by a test:
  - a constant array size with constant `For` bounds;
  - `For i = LBound(a) To UBound(a)` over an array parameter;
  - the sieve's `For j = i + i To N Step i` inside `For i = 2 To N`.
- It removes `CheckBounds`, `CheckNull`, `CheckOverflow`, `CheckDivZero` and `CheckNarrow` and their test forms.

*Decided by:* coordinator (D7). *Adaptation:* single linear facts (§5.5), because pure intervals cannot prove the LBound/UBound pattern when the length is unknown.

**P5-13 Fuel in a local.**
- In every function that contains `OpFuelDec`, codegen keeps fuel in an i32 local (§6.1).
- It loads the local at entry and after every call, and stores it before every call and every return.
- The Debug profile gets the same code.

*Decided by:* coordinator (D8).

**P5-14 Fuel thinning `fuelthin`.**
- An innermost counted loop with 1 ≤ T ≤ 256 trips and no calls gets no back-edge check. Its parent's checks get weight +T; without a parent, its exits get a check of weight T (§6.2).
- The invariant becomes "every cycle with an unbounded trip count has a fuel check". Entry checks of recursive functions are unchanged.
- *Spec amendment:* §5.6 and §19 "fuel-check thinning" are implemented in resume under the toggle name `fuelthin`. It is on by default for IDE-Run and Debug.

*Decided by:* coordinator (D8).

**P5-15 `strbuild`.** `s = s + x` in a loop becomes `rt_sb_new` / `rt_sb_add` / `rt_sb_str` (§5.6, §7). *Decided by:* coordinator (D9); spec §4.5 "`s = s + x` in loops becomes a builder in P5".

**P5-16 Inline also in IDE-Run.**
- *Spec amendment:* §4.4 "Optimizer: full + size-aware inlining" for Release becomes "inlining in IDE-Run (callee ≤ 30 values) and Release (≤ 60, plus ≤ 200 for a single call site)".
- *Evidence:* the runner shows no call stack, only line, column and file (`runner.js:107`, `:137`), and errors use the check's stmt operand.
- The never-inline rules are in §5.7.

*Decided by:* coordinator (D10). Part 0 adds three safety rules (§5.7, Coordinator notes).

**P5-17 CHA is already done in lowering.** `lower/dispatch.go:112 onlyImpl` makes virtual calls with a single implementation direct. P5 adds no opt CHA pass. After inlining a `$virt_`/`$call_` dispatcher, `sccp` folds known class-id switches; this is the extra devirtualization. *Spec amendment:* §19 P5 scope "CHA devirtualization" is satisfied by P2–P4 lowering plus `inline` + `sccp`. *Decided by:* coordinator (D10).

**P5-18 `unroll` does full unrolling only.**
- Conditions: trip count ≤ 8, body ≤ 40 IR values, no calls, innermost loop, reducible function.
- No partial unrolling and no vectorization in P5.

*Decided by:* coordinator (D11, D14).

**P5-19 Benchmarks** (spec §16): the kernels and JS references, `npm run bench:wasbas`, the Go compile benchmarks, and one compile-only Go test (§9). *Decided by:* coordinator (D12).

**P5-20 Out of scope for P5:**
- the single-HTML and 2D-skeleton export sizes of §17 (P9; the report says "P9");
- the debugger (P8);
- wasm EH / exnref (stays unused);
- partial unrolling and vectorization.

*Spec amendment:* §17 export-size targets move to P9. *Decided by:* coordinator (D14).

**P5-21 Determinism and no ping-pong.**
- **Determinism.** Every pass is deterministic. The order of IR changes never depends on Go map iteration: iterate `f.Blocks`, `b.Values`, `m.Funcs` or sorted slices.
  - *Evidence:* `codegen/debugmap_test.go:247-251` compiles every corpus program twice and requires byte-identical IDE-Run wasm.
- **No ping-pong.** A pass reports a change only when the IR changed. It must not create structure that a later pass of the same round removes again unless it also used that structure:
  - loop simplification is lazy (§5.0);
  - `simplifycfg`'s `threadEmpty` (`cfg.go:53`) removes empty preheaders.

*Decided by:* this Part 0 (evidence above).

**P5-22 Process (unchanged from P4b/P4c).**
- Execution uses `apply-step.mjs`, `exec-task.sh` and `commit-paths.sh` in the shared main checkout (§12).
- Nobody runs `git add/commit/stash/reset/checkout/restore/clean`.
- GitNexus impact runs before edits, one call per symbol; detect-changes runs before each commit.
- Agent roster: maker, test, reader, security, docs.
- Every P5a part is dry-run in a scratch worktree before the user's go. Nothing is pushed without the user's yes.
- Commit trailer: `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

*Decided by:* coordinator (D15).

---

## 2. Scope and exit criteria

**P5a scope:** §4–§10 of this file.

**P5a exit:**
1. **Nothing visible changes.**
   - Every existing conformance program is green at L0, L1, L2 (IDE chaos seeds 1–3) and L2-Release, and in Node (debug, ide, release).
   - The 27 demos are green in `TestDemos` and the Node demo stage.
   - Every `.l0.ir` golden and every L2 golden is byte-identical. `.l1.ir` goldens change only in the Generate steps that §11 names.
2. **Per-pass differential.** `TestPassDifferential` is green for all eight new passes and `fuelthin`. This closes spec §19 exit 2 for P5a.
3. **Toggles.**
   - `--passes LIST` works on `build`, `run`, `ir` and `build-suite`.
   - `wasbas-dev passes` lists 13 rows (12 opt passes and `fuelthin`).
   - `--passes none` gives an L1 that prints like L0 except for the level.
4. **Bench.** `npm run bench:wasbas` builds and runs all 7 kernels in 3 profiles, and every checksum equals the JS reference.
5. **Measured and reported** in `documentation/wasbas.md` § Performance. These are not CI gates; a miss is reported with its cause.

   | # | Target |
   |---|---|
   | a | module-level sieve Release ≤ 1.1× JS (baseline 1.49–1.61×) |
   | b | mandelbrot and the Function sieve stay ≤ 1.05× JS in Release |
   | c | strings kernel Release ≤ 3× JS (baseline strcat 172–183×) |
   | d | IDE-Run overhead vs Release ≤ 25% on nbody, mandelbrot, spectralnorm, fannkuch and sieve; the spec goal of 10% is reported honestly |
   | e | Debug ≤ 10× Release |
   | f | hello world Release ≤ 4 KB |
   | g | 10k-line program: Check ≤ 150 ms and Release build ≤ 1.5 s (Go benchmarks, in-process) |
   | h | suspend + resume at depth 5: the µs value against the 20 µs target |

6. **Docs.** The Developer CLI table documents `--passes` and `passes`. The § Performance section holds no `[[MEASURED:` token.

**P5b scope (outline; plans written after P5a lands; the binding P5b contract is §17):**
- packed i8/i16 arrays (F);
- escape analysis + SRA of TYPE values (G);
- wasm peepholes: stackification, `local.tee`, shared trap blocks per function, edge-copy coalescing (H);
- WebGL2 sprite batcher with Canvas2D fallback (J);
- SIMD128 and JS String Builtins: measure, decide and document; implement only if the decision says so (K);
- the final §17 report (K).

**P5b exit (outline):**
1. **Spec §19 exit 1** (closed by K): the §17 targets are measured and reported in `documentation/wasbas.md`, misses with causes.
2. **Spec §19 exit 2** (closed by K): the differential is green for every P5b pass or toggle, each toggleable via the CLI.
3. **Sprites:** the 2D sprite target (10,000 batched sprites at 60 fps, WebGL2) is measured in Chrome, or documented as a manual note.

**Out of scope (both):** see P5-20.

---

## 3. Parts, file ownership and dependencies

**Rules:**
- No two parts edit the same file in the same batch unless §13 orders them.
- New code goes into new files; existing files get hooks only.
- Go files stay under about 800 lines.
- Paths are under `internal/wasbas/` unless they start at the repo root.

| Part | Creates · Modifies |
|---|---|
| **A** bench | **A1 create:** `testdata/bench/{nbody,mandelbrot,spectralnorm,fannkuch,sieve,strings,sprites,hello,suspend5}.bas`, `scripts/wasbas/bench/{nbody,mandelbrot,spectralnorm,fannkuch,sieve,strings,sprites}.js`, `compiler/bench_test.go`. **A2 create:** `scripts/wasbas/bench.mjs`. **A2 modify:** `package.json` (one script line). |
| **B** infrastructure | **B1 create:** `analysis/{uses,loops,callgraph,effects,trip}.go`, `analysis/analysis_test.go`. **B2 create:** stubs `opt/{promote,sccp,gvn,licm,range,strbuild,inline,unroll}.go`, `opt/registry.go`, `opt/registry_test.go`. **B2 modify:** `opt/opt.go`. **B3 create:** `cmd/wasbas-dev/passes.go`, `compiler/options_test.go`. **B3 modify:** `compiler/compiler.go`, `resume/resume.go` (field `Thin` only), `cmd/wasbas-dev/{main.go,build.go,check.go,suite.go,main_test.go}`, `conformance/conformance.go` (`Prefixes` gains `"opt_"`), `conformance/run_test.go`, `documentation/wasbas.md` (Developer CLI only). |
| **C** scalar passes | **C1:** `opt/promote.go` (rewrite), `opt/promote_test.go`. **C2:** `opt/sccp.go`, `opt/sccp_test.go`. **C3:** `opt/gvn.go`, `opt/gvn_test.go`. **C4:** `opt/licm.go`, new `opt/loops.go`, `opt/licm_test.go`. **C5:** `opt/range.go`, `opt/range_test.go`. **Each:** up to 2 `testdata/conformance/opt_<pass>_*.bas` + `.out`, and the regenerated `testdata/ir/*.l1.ir` that change. |
| **D** fuel, strings, inline, unroll | **D1:** `codegen/locals.go` (`fctx` fields), `codegen/select.go`, `codegen/resumable.go`, new `codegen/fuel_test.go`. **D2:** `resume/fuel.go`, `resume/resume.go`, new `resume/thin_test.go`. **D3:** new `rtlib/strbuild.go`, `rtlib/rtlib.go` (`sigType`), `opt/strbuild.go`, `opt/strbuild_test.go`. **D4:** `opt/inline.go`, `opt/inline_test.go`. **D5:** `opt/unroll.go`, `opt/unroll_test.go`. **D3–D5 each:** up to 2 `opt_*` programs and the regenerated `.l1.ir`. |
| **E** measurements, docs | **E1:** `documentation/wasbas.md` (§ Profiles rows, new § Performance). Out of the repo: `C:/disposable/wasbas/p5/bench-p5a.json`. |

**Shared files and their order:**

| File | Edited by, in this order | Notes |
|---|---|---|
| `opt/opt.go` | B2 only | Later tasks never edit it. |
| `opt/<pass>.go` stubs | created by B2; replaced in full (one `File:` block) by C1, C2, C3, C4, C5, D3, D4, D5 | |
| `opt/loops.go` | created by C4 | D3 and D5 call it and never edit it. |
| `testdata/ir/*.l1.ir` | regenerated in Generate steps by C1, C2, C3, C4, C5, D3, D4, D5 | Each task bases its review on the previous task's output. |
| `resume/resume.go` | B3, then D2 | B3 adds the field only. |
| `documentation/wasbas.md` | B3, then E1 | B3 edits the Developer CLI section only. |

A later writer bases its Old texts on the earlier part's New text and anchors only on lines that part leaves unchanged.

**Dependencies:**
- A1 and B1 are independent.
- A2 needs A1; B2 needs B1; B3 needs B2.
- C1–C5 need B3, and run in this order.
- D1 needs B3 (only for batch order; it uses no B code).
- D2 needs B1 (`analysis.Trip`) and B3.
- D3 and D5 need C4 (`opt/loops.go`). D3–D5 run in order after C5.
- E1 needs everything else.

**P5b parts (outline only):**

| Part | Content | Expected files |
|---|---|---|
| F | packed arrays | new IR element kinds, verifier, printer, interp heap, codegen `array.get_s/u`, lowering of Byte/SByte/Short/UShort arrays |
| G | escape analysis + SRA | new `opt/sra.go`, pass name `sra`, sees through `$new_`/`$copy_` after `inline` |
| H | wasm peepholes | `codegen`, toggle `peephole` handled like `fuelthin` |
| J | WebGL2 device | new `ui/js/wasbas/runtime/gfx-webgl.js`, plugged in at `runner.js:702` |
| K | evaluations and final report | probes, measurements, decisions, final §17 report |

P5b gets its own batches 8–12 after P5a.

---

## 4. Analysis contract (`internal/wasbas/analysis`, B1)

The package imports only `aurago/internal/wasbas/ir` and the standard library. These declarations are exact. Unexported fields and helpers are free.

```go
// Package analysis holds the IR analyses shared by opt and resume (P5 Part 0 §4).
package analysis

// ---- uses.go ----

// UseKind says where an operand slot sits.
type UseKind uint8

const (
	UseArg  UseKind = iota // User.Args[Index]
	UseCond                // Block.Term.Cond
	UseRet                 // Block.Term.Args[Index]
	UseEdge                // Block.Term.Succs[Succ].Args[Index]
)

// Use is one operand slot that holds a value.
type Use struct {
	Kind  UseKind
	Block *ir.Block
	User  *ir.Value // UseArg only
	Succ  int       // UseEdge only
	Index int       // UseArg, UseRet, UseEdge
}

// UseMap lists the uses of every value of one function.
type UseMap map[*ir.Value][]Use

// Uses scans f once: blocks in f.Blocks order, values in order, then Cond, return args, edge args.
func Uses(f *ir.Func) UseMap

// Replace stores new in every slot recorded for old and moves those uses to new.
func (u UseMap) Replace(old, new *ir.Value)

// ---- loops.go ----

// Loop is a natural loop; natural loops that share a header are one Loop.
type Loop struct {
	Header   *ir.Block
	Latches  []*ir.Block // loop blocks with an edge to Header, in f.Blocks order
	Blocks   []*ir.Block // Header first, then the other blocks in reverse postorder
	Exits    []Exit      // edges from a loop block to a block outside, in Blocks then successor order
	Parent   *Loop       // innermost enclosing loop; nil for an outermost loop
	Children []*Loop
	Depth    int // 1 for an outermost loop
}

// Contains reports whether b belongs to l (blocks of nested loops included).
func (l *Loop) Contains(b *ir.Block) bool

// Exit is successor Succ of From; it leaves the loop.
type Exit struct {
	From *ir.Block
	Succ int
}

// To returns the block the exit edge enters.
func (e Exit) To() *ir.Block

// Forest is the loop forest of one function.
type Forest struct {
	Loops       []*Loop     // every loop; a parent before its children; siblings in RPO of their headers
	Dom         *ir.DomTree // the dominator tree the forest was built from
	Irreducible bool        // a retreating edge enters a block that does not dominate its source
}

// Loops builds the forest from the current terminators.
func Loops(f *ir.Func) *Forest

// Innermost returns the innermost loop that contains b, or nil.
func (fo *Forest) Innermost(b *ir.Block) *Loop

// Frontiers returns the dominance frontier of every reachable block (Cooper, Harvey and Kennedy).
func Frontiers(f *ir.Func, dom *ir.DomTree) map[*ir.Block][]*ir.Block

// ---- callgraph.go ----

// CallGraph is the direct call graph of a module (OpCall only; WasBas emits no indirect calls).
type CallGraph struct {
	SCCs      [][]*ir.Func      // strongly connected components, callees first (Tarjan)
	Recursive map[*ir.Func]bool // in an SCC with two or more members, or calls itself
	Sites     map[*ir.Func]int  // number of OpCall values in the module that target the function
}

// Calls builds the call graph of m.
func Calls(m *ir.Module) *CallGraph

// ---- effects.go ----

// ClassKind is the kind of a memory alias class.
type ClassKind uint8

const (
	ClassNone   ClassKind = iota
	ClassGlobal           // one module global: Global
	ClassField            // one field: Heap (canonical, see CanonField) and Field
	ClassData             // the elements of one data or string heap type: Heap
	ClassAny              // all memory
)

// Class is one memory alias class.
type Class struct {
	Kind   ClassKind
	Global *ir.Global
	Heap   *ir.HeapType
	Field  int
}

// FieldKey names a canonical field.
type FieldKey struct {
	Heap  *ir.HeapType
	Field int
}

// ClassSet is a set of classes; the zero value is empty.
type ClassSet struct {
	Any     bool
	Globals map[*ir.Global]bool
	Fields  map[FieldKey]bool
	Data    map[*ir.HeapType]bool
}

func (s *ClassSet) Add(c Class)
func (s *ClassSet) AddAll(t *ClassSet)

// Has reports whether s may contain memory of class c (always true when s.Any).
func (s *ClassSet) Has(c Class) bool

// Summary is what calling a function may do, callees included.
type Summary struct {
	Reads, Writes ClassSet
	Raises        bool // may stop with a runtime error (check, OpRaise, OpRefCast, host call, or a callee that may)
	Throws        bool // may write the exception global "$wb_exc"
	Suspends      bool // may reach a suspending host import
}

// Effects holds the summaries of one module, computed bottom-up over the SCCs of Calls(m).
type Effects struct{ /* unexported */ }

func Analyze(m *ir.Module) *Effects
func (e *Effects) Func(f *ir.Func) *Summary
func (e *Effects) Calls() *CallGraph

// MainOnly reports whether no function other than m.Entry contains a GlobalGet or GlobalSet of g.
// Every function of the module counts: user, rtlib, generated, lambdas and m.QBFlush.
func (e *Effects) MainOnly(g *ir.Global) bool

// Read returns the class a load reads (GlobalGet, StructGet, DataGet, DataLen), else Class{}.
func (e *Effects) Read(v *ir.Value) Class

// Writes reports whether v may write memory of class c.
func (e *Effects) Writes(v *ir.Value, c Class) bool

// Pure reports ops without memory access, allocation, raise or mark.
func Pure(v *ir.Value) bool

// Speculable reports pure ops that never trap, so they may run on a path that did not run them.
func Speculable(v *ir.Value) bool

// NonNull lists the refs of f that cannot be null: StructNew, DataNew and ConstStr results, and
// block params all of whose incoming args are non-null (cycles count as non-null).
func NonNull(f *ir.Func) map[*ir.Value]bool

// CanonField returns the heap type that owns field index field of h: for a class, the topmost
// ancestor (Super chain) that still has that field; otherwise h.
func CanonField(h *ir.HeapType, field int) *ir.HeapType

// ---- trip.go ----

// TripLimit bounds the trip counts Trip reports.
const TripLimit = 4096

// Counted describes a counted loop.
type Counted struct {
	IV     *ir.Value // the header param that counts
	Start  int64
	Step   int64
	N      int64 // how many times the header test enters the body, 0..TripLimit
	Single bool  // the header test is the only exit of the loop
}

// Trip reports the constant trip count of l, or false.
func Trip(f *ir.Func, l *Loop) (Counted, bool)
```

**Guarantees and rules:**
- **Loops.** These are natural loops of back edges whose target dominates their source.
  - `Irreducible` is true when the DFS from the entry finds a retreating edge (its target is on the DFS stack, as in `resume/fuel.go:24 backEdges`) whose target does not dominate its source.
  - Passes that move or remove code per loop (`licm`, `range`, `unroll`, `strbuild` and resume thinning) skip a function with `Irreducible`.
  - `promote`, `sccp`, `gvn` and `inline` work on any CFG.
- **Read classes:**
  - `GlobalGet` → `ClassGlobal`;
  - `StructGet` → `ClassField{CanonField(v.Heap, v.AuxInt)}`;
  - `DataGet` and `DataLen` → `ClassData{v.Heap}`.
- **Writes(v, c)** is false for `ClassNone`. Otherwise:
  - **Calls and main-only globals.** When v is a call or host call and c is a `ClassGlobal` with `MainOnly(c.Global)`, the result is false: no other function touches that global, and `$main` is never re-entered during a call.
  - **Write ops:**
    - `GlobalSet` writes its global;
    - `StructSet` writes its canonical field;
    - `DataSet`, `DataFill` and `DataCopy` (destination) write `ClassData{v.Heap}`.
  - **Calls:**
    - `OpCall` writes `Func(v.Func).Writes`;
    - `OpCallHost` writes everything. A host call can run exports such as `wb_qb_flush` while suspended (D5).
  - **Other ops:** allocations write nothing; all other ops write nothing.
  - **`ClassAny` query:** asks whether v writes anything at all.
- **Pure ops:**
  - constants except `ConstStr` (an allocation);
  - `Copy`; integer and float arithmetic, bitwise ops, shifts; `AbsF`, `Floor`, `Trunc`, `Sqrt`;
  - compares, `Select`, conversions (`ExtendS`/`ExtendU`/`Wrap`/`I2F`/`F2F`/`F2I`/`Bits`);
  - `Extract`, `RefEq`, and every test op.
- **Speculable** = Pure, except `DivS` and `RemS` on integers whose divisor is not a constant other than 0.
- **Trip.** It matches only a header-tested loop:
  - **Header test.** `Header.Term` is `TermIf` with one successor inside l. Its `Cond` is an integer compare (`Eq…GeU`) defined in the header, between the IV and a constant.
  - **IV.** The IV is an I32 or I64 header param:
    - every edge from outside l passes the same constant start;
    - every latch edge passes the same value `Add(IV, k)` or `Sub(IV, k)`, with k a non-zero constant.
  - **Constants.** A constant is `OpConstI32`/`OpConstI64`, seen through `OpCopy` and through "trivially constant" params: every incoming arg is that constant or the param itself, up to depth 4. Debug thinning on L0 needs this, because `forStmt` keeps end and step in SSA temps (`lower/control.go:151`).
  - **N** is computed by simulation: start at Start; at each step evaluate the test; stop at the exit; otherwise add Step. If the type would overflow, or more than `TripLimit` entries occur, the result is false.
  - **Single** is `len(l.Exits) == 1`.
- **Complexity:**
  - `Uses`, `Loops`, `Frontiers`, `NonNull`: O(V + E) per function, plus `Dominators`.
  - `Analyze`: O(total values + call edges × summary size).
  - No analysis is quadratic in the block count.
- **Validity.** A `UseMap` or `Forest` is valid until the IR changes other than through `UseMap.Replace`. Recompute after structural edits. An `Effects` is computed once per pass run (§5.0). Its summaries may be stale but stay conservative, because passes only remove effects or add effects that their callee summaries already included.

---

## 5. Pass contracts

### 5.0 Registry, shared rules and loop simplification

**Public registry** (B2; `opt/registry.go` holds the table and parsing, `opt/opt.go` the pipeline):

```go
// Options select the passes (one bool per row of Passes) and the inline budgets.
type Options struct {
	ConstFold, CopyProp, DCE, SimplifyCFG                     bool
	Promote, SCCP, GVN, LICM, Range, StrBuild, Inline, Unroll bool
	InlineBudget int // largest callee (IR values) inline takes at any call site; 0 means 30
	InlineSingle int // largest callee with exactly one call site in the module; 0 turns the rule off
}

// Pass is one row of the pass table.
type Pass struct {
	Name  string
	Desc  string
	Field func(o *Options) *bool
}

// Passes is the pass table, in this order: constfold, copyprop, dce, simplifycfg, promote, sccp,
// gvn, licm, range, strbuild, inline, unroll. It is the only source of pass names.
var Passes []Pass

func DefaultOptions() Options          // ForProfile(ir.ProfileIDERun)
func BaseOptions() Options             // constfold, copyprop, dce, simplifycfg
func ForProfile(p ir.Profile) Options  // P5-6
func ParsePasses(spec string, base Options) (Options, error)
```

**Descriptions** (`Desc`, exact):

| Pass | Desc |
|---|---|
| `constfold` | `fold constant operations, passing checks and constant branches` |
| `copyprop` | `replace copies and trivial block parameters` |
| `dce` | `remove values without uses or effects` |
| `simplifycfg` | `remove unreachable blocks, thread empty blocks, merge chains` |
| `promote` | `keep module variables that only the main program uses in SSA values` |
| `sccp` | `sparse conditional constant propagation` |
| `gvn` | `global value numbering; removes repeated loads and dominated duplicate checks` |
| `licm` | `hoist loop-invariant pure values and safe loads into a loop preheader` |
| `range` | `integer ranges; removes bounds, null, overflow, division and narrowing checks that cannot fail` |
| `strbuild` | `turn s = s + x in a loop into a string builder` |
| `inline` | `inline small non-recursive functions (IDE-Run 30, Release 60 values; Release single call 200)` |
| `unroll` | `fully unroll innermost loops with at most 8 iterations` |

**ParsePasses grammar:**
- `spec` is a comma list. Items are trimmed and empty items ignored. Items apply left to right, starting from `base`:
  - `default` → `base`;
  - `none` → every pass bool false (budgets kept);
  - `all` → every pass bool true;
  - `name` → on;
  - `-name` → off.
- The budgets always come from `base`.
- The empty spec returns `base`.
- Any other item fails with exactly:
  `unknown pass "<item>" (valid: constfold, copyprop, dce, simplifycfg, promote, sccp, gvn, licm, range, strbuild, inline, unroll, default, none, all)`.

**Internal pipeline types** (B2, `opt/opt.go`; exact names, because the pass files use them):

```go
// passCtx is what a pass sees besides the function.
type passCtx struct {
	ctx context.Context
	m   *ir.Module
	o   Options
	eff *analysis.Effects // nil until effects() is called; reset before every pass run
}

// effects returns analysis.Analyze(pc.m), computed once per pass run.
func (pc *passCtx) effects() *analysis.Effects

type pass struct {
	name   string
	on     bool
	run    func(pc *passCtx, f *ir.Func) bool // per function with blocks, in m.Funcs order
	module func(pc *passCtx) bool             // whole-module pass (inline); run is nil then
}
```

- P1 passes are wrapped as `func(_ *passCtx, f *ir.Func) bool { return constFold(f) }`.
- `runPass` checks `ctx` before every function, as today. A module pass checks `pc.ctx` between functions itself.

**Stubs** (B2). Each file has the function below with body `return false`. The owning task replaces the file in full.

| File | Function |
|---|---|
| `promote.go` | `func promote(pc *passCtx, f *ir.Func) bool` |
| `sccp.go` | `func sccp(pc *passCtx, f *ir.Func) bool` |
| `gvn.go` | `func gvn(pc *passCtx, f *ir.Func) bool` |
| `licm.go` | `func licm(pc *passCtx, f *ir.Func) bool` |
| `range.go` | `func rangeChecks(pc *passCtx, f *ir.Func) bool` |
| `strbuild.go` | `func strBuild(pc *passCtx, f *ir.Func) bool` |
| `inline.go` | `func inline(pc *passCtx) bool` |
| `unroll.go` | `func unroll(pc *passCtx, f *ir.Func) bool` |

**Shared rules for every pass:**
1. **Naming.** Every package-level identifier a pass file adds starts with its pass name: `promote…`, `sccp…`, `gvn…`, `licm…`, `range…`, `strBuild…`/`sb…`, `inline…`, `unroll…`. `opt/loops.go` uses `loop…`. No other shared helpers are allowed. A part that needs one files a change request.
2. **Changes.** A pass returns true only if it changed the IR. Edge edits go through `ir.Block` setters or end with `f.ComputePreds()`. Dead blocks are removed with `f.RemoveUnreachable()`.
3. **Use lists.** Use `analysis.Uses` instead of repeated `f.ReplaceUses`, which scans the whole function (`builder.go:202`).
4. **Determinism** (P5-21).
5. **Never** do any of these:
   - renumber or delete functions (resume's `pruneUnreachable`, `callgraph.go:30`, removes the dead ones);
   - add `ResumeState` or L2 ops;
   - move an `OpRaise`, or a NoReturn host call, away from the end of its block (`verify.go:250`).
6. **Lazy loop simplification.** A pass simplifies a loop only right before it transforms that loop.

**Loop simplification** (C4 creates `opt/loops.go`; exact declarations):

```go
// loopShape is a simplified natural loop.
type loopShape struct {
	forest    *analysis.Forest // recomputed after the simplification
	loop      *analysis.Loop   // the loop with the same header in forest
	preheader *ir.Block        // the only predecessor of the header outside the loop; ends with a jump to it
	latch     *ir.Block        // the only predecessor of the header inside the loop; ends with a jump to it
	exits     []*ir.Block      // dedicated exit blocks (every predecessor in the loop), in Exits order
}

// loopSimplify gives l a dedicated preheader, a single latch and dedicated exits by splitting edges.
// A new block receives the edge args as its own params and passes them on with a jump.
// It recomputes Preds and the forest. It changes nothing when l already has that shape.
// changed reports whether blocks were added.
func loopSimplify(f *ir.Func, l *analysis.Loop) (s *loopShape, changed bool)
```

### 5.1 `promote` (C1, `opt/promote.go`; `Options.Promote`; round 0)

- **Input:** only `f == pc.m.Entry`. A global g is promotable when `pc.effects().MainOnly(g)` is true and `$main` references it.
- **Transform (mem2reg):**
  1. Put one `GlobalGet g` at index 0 of the entry block as the initial value.
  2. Place block params at the iterated dominance frontier (`analysis.Frontiers`) of the blocks that contain a `GlobalSet g`.
  3. Rename along the dominator tree.
  4. Remove every `GlobalSet g` and replace every `GlobalGet g` (except the new one) with the current value.
- **Keep:** the global itself (it may become dead; codegen keeps it).
- **Works on:** any CFG, including On Error and GOSUB in main.
- **Never** promote a global that any other function references, `m.QBFlush` included. `$wb_exc`, `$wb_errnum` and `$wb_erl` are excluded automatically, because `$wb_rterr` touches them.
- **ByRef.** A promoted global passed ByRef is already copy-in/copy-out (D6) and needs nothing.
- **Interactions:** runs first. Every later pass then sees SSA values. Values live across suspends become frame slots (accepted).
- **Goldens:** every `.l1.ir` whose main uses module variables (expected: `fold`, `hello`, `loop`, `byref`, `qb_small`, `qb_gosub`, `qb_onerror`).

### 5.2 `sccp` (C2, `opt/sccp.go`; `Options.SCCP`; fixpoint round)

- **Algorithm:** Wegman–Zadeck over SSA with block params. The lattice is ⊤ / constant / ⊥; edges are marked executable.
- **Folding semantics are constfold's, never re-implemented.**
  - An op whose operands are all constants in the lattice is evaluated by applying `foldValue` (`constfold.go:81`) to a scratch copy whose operands are fresh constant values.
  - A scratch that becomes a constant gives that constant.
  - A scratch that becomes `OpCopy` of operand k gives operand k's lattice value.
  - Anything else gives ⊥.
- **Known calls:** an `OpCall` to `$rt_arr_dim(lb, ub, stmt)` (`rtlib/arrays.go:11`) with constant lb and ub, where `0 ≤ ub−lb+1 ≤ rtlib.MaxLen`, is the constant `ub−lb+1`. Likewise `$rt_arr_mul(c, n, stmt)` with `0 ≤ c·n ≤ MaxLen` is `c·n`. Every other call, load and param of the entry block is ⊥.
- **Rewrite:**
  - a value with a constant lattice becomes that constant in place (`setInt`/`setFloat`, `constfold.go:58`);
  - a block param with a constant lattice is replaced by a new constant at index 0 of its block;
  - a `TermIf`/`TermSwitch` with one executable successor becomes a `TermJump`;
  - unreachable blocks are removed.
- **Checks:** never removed by sccp. Their operands become constants, and `constfold` (next in the round) drops the passing ones (`constfold.go:379 passes`). A check that always fails stays.
- **Goldens:** `loop`, `fold`, `qb_small` (expected).

### 5.3 `gvn` (C3, `opt/gvn.go`; `Options.GVN`; fixpoint round)

- **Scheme:** scoped value numbering over the dominator tree. A value is visible in the subtree of its definition.
- **Merged:** two pure values with the same op, type, `AuxInt`, `AuxF` bits, `Heap`, `Global` and value-numbered operands. Operands are sorted for commutative `Add`, `Mul`, `And`, `Or`, `Xor`, `Eq` and `Ne`.
- **Never merged:**
  - allocations (`StructNew`, `DataNew`, `ConstStr`);
  - calls, `StmtMark`, `Raise`, params.
- **Loads** (`GlobalGet`, `StructGet`, `DataGet`, `DataLen`): L2 is replaced by a dominating L1 with the same op, heap/field/global and operands when no value on any path from L1 to L2 may write `e.Read(L2)` (`Effects.Writes`). The paths include the rest of L1's block, the blocks between them, and L2's block before L2.
  - For a function with more than 1,000 blocks, load merging is limited to one block.
- **Forwarding**, under the same path rule:
  - `GlobalSet g, x` → a later `GlobalGet g` becomes x;
  - `StructSet h.k (r, x)` → a later `StructGet h.k r` on the same SSA ref becomes x;
  - **allocation forwarding:** `StructGet h.k r` with `r = StructNew(…)` becomes operand k of the StructNew when neither the function nor any callee (summaries) writes `ClassField{CanonField(h,k), k}`. The sieve's length field needs this rule.
- **Checks:** a check is removed when a check with the same op and `AuxInt` and the same operands except the trailing stmt operand dominates it. Checks are a pure function of their operands, so the first one passing proves the second. Test ops are pure and merge normally.
- **Goldens:** `classes`, `byref`, `loop` (expected).

### 5.4 `licm` (C4, `opt/licm.go` + `opt/loops.go`; `Options.LICM`; fixpoint round)

- **Skip:** irreducible functions.
- **Order:** loops innermost first. Recompute the forest after each loop that changed.
- **A value is invariant when** every operand is defined outside the loop or is invariant, and one of these holds:
  - (a) `analysis.Speculable(v)`; or
  - (b) v is a `GlobalGet`, and no loop value writes that global (`Effects.Writes`, calls by summary, host calls everything except main-only globals); or
  - (c) v is a `StructGet` or `DataLen` on a loop-invariant ref r that is known non-null, and no loop value writes `e.Read(v)`. r is known non-null when:
    - `analysis.NonNull(f)[r]`; or
    - a `CheckNull r` sits in a block that dominates the header; or
    - the header is dominated by the false edge of an `If (TestNull r)`.
- **Never hoisted:**
  - `DataGet` (`array.get` traps out of bounds);
  - checks, test-and-branch pairs, calls, allocations, stores, marks.
- **Lazy simplification:** only when at least one value is hoistable does licm call `loopSimplify`. It then moves the hoistable values, in their original dominance order, to the end of the preheader, before its jump.
- **Goldens:** `loop` (expected).

### 5.5 `range` (C5, `opt/range.go`; `Options.Range`; fixpoint round)

- **Skip:** irreducible functions.
- **Two analyses on I32/I64 values.**
- **1) Constant intervals** `[lo, hi]` (int64), forward in RPO:
  - **Ops:** constants; `Add`, `Sub`, `Mul` and `Neg` with the mathematical interval, which becomes the full type range if it leaves the type; `And` with a non-negative constant gives `[0, c]`; `ExtendS`/`ExtendU`/`Wrap`; compares give `[0, 1]`; `Select`; `rt_arr_dim` results give `[0, MaxLen]`; `DataLen` gives `[0, MaxLen]`.
  - **Header params** of a loop widen by the step's sign. When every latch arg is `Add(p, s)` with `interval(s).lo > 0`, p ∈ `[start.lo, typeMax]`. The step `s < 0` mirrors this. Otherwise the full range.
  - **Branch refinement:** a block with a single predecessor whose `TermIf` compares x against y refines x and y (and an i32 condition itself to 0 or non-zero) in that block's dominator subtree.
- **2) Linear facts.**
  - `lin(v)` maps a value to Σ cᵢ·atomᵢ + c₀. It looks through `Add`, `Sub`, `Neg` and `Mul` by a constant, with depth ≤ 8 and ≤ 4 atoms. Atoms are all other values.
  - A fact `F ≤ c` (F linear) holds in a scope:
    - for each IV p of a loop (latch arg `Add(p, s)` with `interval(s).lo > 0`): `start − p ≤ 0` holds in the whole loop;
    - the body-side edge of a header test `p > U` (or `p ≥ U`) gives `p − U ≤ 0` (`≤ −1`) in the body's dominator subtree;
    - decreasing IVs mirror this;
    - any single-predecessor `TermIf` on `x < y`, `x ≤ y`, `x > y` or `x ≥ y` gives the matching fact in its subtree.
- **Proof of `G ≤ k`:** succeeds when `interval(G).hi ≤ k`, or when some fact `F ≤ c` in scope gives `interval(G − F).hi + c ≤ k`.
  - `interval` of a linear form substitutes each atom's interval.
  - Identical atoms cancel first.
  - One fact per proof; no chaining.
- **Removals** (the check is dropped; its test form becomes constant 0; `sccp`/`constfold`/`simplifycfg` remove the branch):

  | Check | Removed when |
  |---|---|
  | `CheckBounds(idx, n)` | `−idx ≤ 0` and `idx − n ≤ −1` are both proven |
  | `CheckOverflow` add/sub/mul/neg | the result interval of the operands fits the type |
  | `CheckOverflow` divs | the divisor interval excludes −1, or the dividend interval excludes the type minimum |
  | `CheckDivZero(x)` | 0 ∉ `interval(x)` |
  | `CheckNarrow(kind, x)` | `interval(x)` ⊆ `kind.Range()` |
  | `CheckNull(r)` | `NonNull(f)[r]`, or an identical `CheckNull` or `TestNull`-false edge dominates |

- **Folds:** an integer compare whose refined interval at its block is one constant is replaced by that constant. A `TermIf` whose condition is proven constant in its block gets a constant condition.
- **Required patterns,** each pinned by the C5 Go test:
  - (a) `Dim a(99)` with `For i = 0 To 99`;
  - (b) `For i = LBound(a) To UBound(a)` in a Sub with an array parameter;
  - (c) the sieve `For i = 2 To N` / `For j = i + i To N Step i` with `Const N`.

  The lowering shapes are `lower/arrays.go:229 elemLval` (`rel = sub − lb`, `CheckBounds(rel, len)`), `:256 bound` and `lower/control.go:132 forStmt`.
- **Goldens:** `loop`, `qb_small` (expected).

### 5.6 `strbuild` (D3, `opt/strbuild.go`; `Options.StrBuild`; late)

- **Skip:** irreducible functions.
- **Match,** on loops innermost first:
  - a header param s of type `ref $str`;
  - the latch edge passes c_k for s, and c_1…c_k is a chain of `OpCall $rt_str_concat`:
    - c_1 = concat(s, x_1), c_j = concat(c_{j−1}, x_j);
    - every c_j and every x_j is in the loop;
    - each c_j < k has exactly one use (the next concat), and c_k has exactly one use (the latch arg);
  - inside the loop, s has no use other than c_1's left operand;
  - after `loopSimplify` the loop has exactly one exit block E (exceptional exits to a handler or unwind block are extra exits, so such loops are skipped automatically);
  - every use of s outside the loop is in a block that E dominates, or is the arg of an edge into E at a param position where every incoming edge of E passes s.
- **Rewrite:**
  - at the end of the preheader: `b = call $rt_sb_new(s0)`, where s0 is the preheader's arg for s;
  - each c_j becomes `call $rt_sb_add(b, x_j)` in place, with type void;
  - the latch arg for s becomes s itself (copyprop folds it to s0);
  - at index 0 of E: `s' = call $rt_sb_str(b)`; every outside use of s, and the matched param of E, is replaced by s'.
- **Functions** come from `rtlib.Require` (§7).
- **Goldens:** none expected; any change is reviewed.

### 5.7 `inline` (D4, `opt/inline.go`; `Options.Inline`; round 0, module pass)

- **Order.** Callers are processed in the callees-first SCC order of `analysis.Calls(m)`, so a callee is measured after its own inlining. Call sites in each caller go in block and value order.
- **Size** = Σ `len(b.Values)` over the callee's blocks.
- **A call site is inlined when:**
  - size ≤ `InlineBudget` (0 → 30); or
  - `InlineSingle > 0`, `Sites[callee] == 1` and size ≤ `InlineSingle`.
- **Never inline:**
  - a callee in `Recursive`;
  - a callee that is `m.Entry` or `m.QBFlush`;
  - a callee that contains an `OpRaise`, or a `GlobalGet`/`GlobalSet` of the global named `$wb_exc`;
  - a call whose next `OpCall`/`OpCallHost`/`GlobalGet $wb_exc` in its block is that `GlobalGet $wb_exc` (the exception test; `lower/exceptions.go:246 afterCall`, `lower/unwind.go:157`);
  - a callee with `Loops(callee).Irreducible`;
  - into `m.QBFlush` (it must not gain loops or suspends; `resume.go:56`);
  - a callee that contains a cycle into a caller whose Kind is not `FuncUser`/`FuncMain` (rtlib and generated code get no fuel checks; `resume/fuel.go:18`).
- **Growth cap:** stop inlining into a caller once it has grown by 2,000 values in this pass.
- **Mechanics:**
  1. Split the caller block after the call into a continuation block K. K's params are the callee results.
  2. Clone the callee's blocks with fresh values. The callee entry clone keeps its params, and the caller block jumps to it with the call args.
  3. Each callee `TermReturn(args)` becomes `TermJump(K, args)`.
  4. Uses of the call become K's param, or K's param k for `Extract(call, k)`.
  5. StmtMarks and stmt operands are copied unchanged, so error lines stay the callee's.
- **Goldens:** `hello`, `byref`, `classes` (expected; `try` and `qb_onerror` are catchable and must not change because of inline).

### 5.8 `unroll` (D5, `opt/unroll.go`; `Options.Unroll`; late)

- **Conditions:**
  - an innermost loop l of a reducible function;
  - `Trip(f, l)` gives `1 ≤ N ≤ 8` and `Single`;
  - no `OpCall`/`OpCallHost` in l;
  - Σ values in l's blocks ≤ 40.
- **Mechanics:**
  1. After `loopSimplify`, make N+1 copies H₀…H_N of the header and N copies of the other loop blocks.
  2. H_k for k < N ends with a jump into body copy k.
  3. The latch copy k jumps to H_{k+1} with the latch args.
  4. H_N ends with a jump along the original exit edge with its args.
  5. The preheader jumps to H₀.
  6. Uses outside the loop (only header values, because the header test is the single exit) are remapped to H_N's copies.
  7. The original loop blocks are removed.
- **Folding:** the next fixpoint round folds the now-constant IV chain.
- **Goldens:** `loop` if it has a short constant loop (reviewed).

### 5.9 Golden rule

- Every pass task regenerates the `.l1.ir` goldens with `go test ./internal/wasbas/lower -run '(?i)(TestIRGoldens)' -count=1 -update` in its own Generate step.
- **Review checklist:**
  - no `.l0.ir` file changed;
  - only `.l1.ir` files changed, and only in functions the pass applies to;
  - `TestIRGoldens` passes without `-update` afterwards; it also checks that L0 and L1 print alike.
- The task's report lists the changed golden files.

---

## 6. Fuel contract (D1 codegen, D2 resume)

### 6.1 Fuel in a local (D1)

**Fields.** `fctx` (`codegen/locals.go:14`) gains `fuel uint32` and `hasFuel bool`.

**Entry.** In `emitFunction` (`codegen/resumable.go:34`), right after `newFctx`:
- if any value of f is `OpFuelDec`, set `hasFuel = true` and `fuel = fc.newLocal(wasm.I32)`;
- emit `global.get $wb_fuel; local.set fuel` before `emitFunc`, so it runs before the region dispatch loop.

**Emission rules** (`g.gFuel`, `codegen.go:164`):

| Site | Code |
|---|---|
| `OpFuelDec` (replaces `select.go:290-297`) | `local.get fuel; i32.const w; i32.sub; local.tee fuel; i32.const 0; i32.lt_s` (then `set(v)` as before) |
| `OpCall` and `OpCallHost`, when `hasFuel` | before the operands: `local.get fuel; global.set $wb_fuel`; right after the `call` and before `set(v)`: `global.get $wb_fuel; local.set fuel` |
| `ret()` (`locals.go:184`), when `hasFuel` | `local.get fuel; global.set $wb_fuel` before the result operands |

**What needs no rule:**
- Codegen-internal runtime calls (`$wb_scratch_put`, `$wb_push`, `$wb_pop`, `rt_error`) neither read nor write fuel and get nothing.
- `TermUnreachable` and the `OpRaise` → `rt_error` path end the program.
- The slow path is the IR block `call wb.slice`, a `CallHost`. The call rules make it store, call and reload.

**Correctness:**
- **Callers and callees.** Every function that caches fuel stores it before control leaves (call, host call, return). It reloads after a call, because callees spend fuel, `wb.slice` refills it through `wb_set_fuel`, and `wb_stop` (`runtime.go:72-75`) zeroes it between slices.
- **Rewinds.** A resumable function re-entered by rewind starts at its wasm entry, so the entry load runs before the `TermDispatch` state jump.
- **Unwinding** (mode 1 and catchable unwind exits) leaves through `TermReturn`, which stores.
- **Profiles.** Debug gets the same code. Release has no `OpFuelDec`, so its output is byte-identical.

### 6.2 Thinning (D2)

**Options.** `resume.Options` (`resume.go:11`) becomes `struct{ Profile ir.Profile; Thin bool }`. The zero value means no thinning, so direct callers and their fuel-count tests (`resume_test.go:165, :351`) are unchanged.

**Wiring.** In `LowerContext`, the fuel loop (`resume.go:35-43`) calls a new `insertLoopFuel(m, f, o.Thin)` instead of `insertBackEdgeFuel(m, f)`. Keep these unchanged:
- `insertBackEdgeFuel(m, f) int`, because `resume_test.go:165` calls it;
- `fuelCheck(m, c, to, args)`, as a wrapper of a new `fuelCheckWeight(m, c, to, args, w int64)`.

**`insertLoopFuel(m, f, thin)`:**
- When `!thin`, or `analysis.Loops(f).Irreducible`, it returns `insertBackEdgeFuel(m, f)`.
- **Thin loop:** an innermost loop L (no children) whose blocks contain no `OpCall`/`OpCallHost`, with `Trip(f, L)` known and `1 ≤ N ≤ 256`. Let T = N.
- **Back edges** (`backEdges`, `fuel.go:24`), for each DFS back edge into header h:
  - if h is the header of a thin loop: no check;
  - else: a check of weight 1 + Σ T over the thin loops whose `Parent.Header == h`.
- **Thin loop without a parent:** each of its exit edges is split with a check of weight T.
- **Entry checks** (`insertEntryFuel`) are unchanged.

**Invariant.** Every cycle that does not lie inside one thin loop contains a checked DFS back edge.

**Toggle wiring:** `compiler.Options.FuelThin` (nil = on) feeds `resume.Options.Thin` (§8). Release has no fuel, so Thin has no effect there.

---

## 7. rtlib contract for strbuild (D3)

**New file `rtlib/strbuild.go`:**

```go
func init() {
	register("rt_sb_new", "s>b", buildSBNew)
	register("rt_sb_add", "bs>", buildSBAdd)
	register("rt_sb_str", "b>s", buildSBStr)
}

// SBType returns the string builder struct "$sb" = {buf: ref $str, len: i32}, creating it on first use.
func SBType(m *ir.Module) *ir.HeapType {
	return m.StructType("sb", []ir.Field{{Name: "buf", Type: ir.Ref(m.StrType())}, {Name: "len", Type: ir.I32}})
}
```

**Signature letter.** `rtlib.go:69 sigType` gains `case 'b': return ir.Ref(SBType(m))`. The format is `register(name, sig, build)` (`rtlib.go:23`); the letters `i l f d s` exist.

**Semantics** (IR built with the `fn` helpers of `rtlib.go`):

| Function | Behaviour |
|---|---|
| `rt_sb_new(s0)` | `l = len(s0)`; `cap = min(max(16, 2·l), MaxLen)`; `buf = DataNew $str(cap, 0)`; `DataCopy(buf, 0, s0, 0, l)`; return `StructNew $sb(buf, l)` |
| `rt_sb_add(b, x)` | `n = b.len + len(x)`; `raiseIf(n > MaxLen, 7, −1)`, exactly as `buildConcat` (`strings.go:33`); if `n > DataLen(b.buf)`: `cap = min(max(2·DataLen(b.buf), n), MaxLen)`, `nb = DataNew $str(cap, 0)`, `DataCopy(nb, 0, b.buf, 0, b.len)`, `b.buf = nb`; then `DataCopy(b.buf, b.len, x, 0, len(x))`; `b.len = n` |
| `rt_sb_str(b)` | `r = DataNew $str(b.len, 0)`; `DataCopy(r, 0, b.buf, 0, b.len)`; return r |

**Properties:**
- No sum overflows i32, because strings are ≤ MaxLen = 2²⁴.
- Error 7 has the same condition and order as a chain of `rt_str_concat`. It is a constant 7, so it stays fatal in catchable programs (`unwind.go:102 raiseSite`).
- `$sb` is an ordinary ref, so frames save it across suspends.
- `TestEveryFunctionVerifies` and the no-stmt-op check (`rtlib_test.go:49`) cover the new functions automatically. The `frozen` list is not changed.

---

## 8. Compiler and CLI contract (B3)

**`compiler/compiler.go`:**

```go
// Options override the profile defaults of IR and Build. The zero value keeps them.
type Options struct {
	Passes   *opt.Options // optimizer pass set; ignored for the Debug profile at L2, which never optimizes
	FuelThin *bool        // fuel-check thinning for Debug and IDE-Run; nil = on
}

func IRWith(ctx context.Context, p *project.Project, level ir.Level, profile ir.Profile, o Options) *IRResult
func BuildWith(ctx context.Context, p *project.Project, profile ir.Profile, o Options) *BuildResult
```

- `IR` and `Build` call `IRWith`/`BuildWith` with `Options{}`; their signatures and docs stay. `runStages` and `runBuild` get a trailing `o Options` parameter.
- **Pass set** in `runStages`:
  - `*o.Passes` when it is non-nil;
  - at L1, `opt.ForProfile(ir.ProfileRelease)` if the profile is Release, else `opt.ForProfile(ir.ProfileIDERun)`;
  - at L2, `opt.ForProfile(profile)` after the existing None → IDERun mapping.
- **Resume options:** `resume.Options{Profile: profile, Thin: o.FuelThin == nil || *o.FuelThin}`.
- The server, the service and the agent tool keep calling `Build`.

**CLI `cmd/wasbas-dev`.** New file `passes.go`:

```go
// passFlag turns a --passes LIST into compiler options for one IR run (level, profile after
// the command's own defaults). The empty LIST gives compiler.Options{}.
func passFlag(list string, level ir.Level, profile ir.Profile) (compiler.Options, error)
```

- **Items.** passFlag trims items and ignores empty ones. Each item must be:
  - `default`, `none` or `all`; or
  - a name from `opt.Passes`, or `fuelthin`, optionally prefixed with `-`.
- **Error** for any other item (exactly): `--passes: unknown pass "<item>" (valid: constfold, copyprop, dce, simplifycfg, promote, sccp, gvn, licm, range, strbuild, inline, unroll, fuelthin, default, none, all)`.
- **fuelthin handling.** `fuelthin`/`-fuelthin` set `FuelThin` to true/false. `default` resets FuelThin to nil, `none` sets it false and `all` sets it true.
- **The rest** goes to `opt.ParsePasses(rest, base)`, with base = the P5-6 set for (level, profile).
- **Errors** print as `<command>: <error>`, with exit 2.

**Usage strings** (exact):

| Command | Usage |
|---|---|
| `build` | `--profile debug\|ide\|release -o OUT.wasm [--map OUT.map.json] [--passes LIST] PATH` |
| `run` | `[--level 0\|1\|2] [--profile debug\|ide\|release] [--passes LIST] [--stdin FILE] [--keys TEXT] [--chaos SEED] [--fuel N] [--max-steps N] [--timeout-ms N] [--json] PATH` |
| `ir` | `[--level 0\|1\|2] [--profile debug\|ide\|release] [--passes LIST] [--func NAME] PATH` |
| `build-suite` | `--out DIR [--suite DIR] [--profiles debug,ide,release] [--filter REGEX] [--passes LIST]` |
| `passes` | `(no arguments; prints the optimizer passes, their profiles and what they do)` |

The `main.go` doc comment gets the same lines.

- **build-suite** applies the list to the L1 reference run (`passFlag(list, ir.L1, ir.ProfileNone)`) and to each profile build (`passFlag(list, ir.L2, prof)`).
- **`run --level 0`** accepts and ignores the list.

**`wasbas-dev passes`:**
- Arguments → `passes: takes no arguments`, exit 2.
- Output on stdout, exit 0. Each line is `fmt.Sprintf("%-12s %-12s %s\n", name, profiles, desc)`:
  - first the header row `PASS`, `PROFILES`, `DESCRIPTION`;
  - then one row per `opt.Passes` entry;
  - then the row `fuelthin` / `debug,ide` / `no fuel check in short counted loops; the enclosing check pays their trips`.
- **profiles** is the comma list of `debug`, `ide`, `release` (in this order) for which `ForProfile` turns the pass on.

**`conformance/run_test.go`:**
- `runCase` becomes a wrapper of `runCaseWith(t, c, spec, maxSteps, o compiler.Options)`, which calls `compiler.IRWith`.
- `TestPassDifferential` (P5-8):
  - skip under `testing.Short()`;
  - structure `t.Run("cases", …)`, then `t.Run(c.Name, …)` with `t.Parallel()`, finite cases only;
  - for each name of `opt.Passes[4:]`, a run with label `pass-<name>`, L1, ProfileNone, `Passes: &o` where `o = opt.BaseOptions()` plus that pass;
  - then the run `pass-fuelthin`: L2 IDE-Run, chaos seed 1, `Passes: &base`, `FuelThin: &on`.
- `conformance.go:18 Prefixes` gains `"opt_"`.

---

## 9. Benchmark and measurement contract (A1, A2, E1)

**Kernels.** `internal/wasbas/testdata/bench/<k>.bas` for k ∈ {nbody, mandelbrot, spectralnorm, fannkuch, sieve, strings, sprites}, plus `hello.bas` and `suspend5.bas`.
- **Output.** Each kernel prints exactly one line, its integer checksum. Leading spaces are allowed; the bench compares `stdout.trim()`.
- **Checksums** use integer ops in the same operation order as the JS reference. No BASIC overflow occurs (use Long or masking). A float result is turned into an integer the same way in both: BASIC `Int(x * 1e9)` = JS `Math.floor(x * 1e9)`.
- **Sizes:** Release in Node takes 50–300 ms at A1's commit, and the JS reference ≥ 5 ms. The exception is `strings`, whose baseline may take up to 3 s (quadratic before `strbuild`).

| Kernel | Requirement |
|---|---|
| `sieve` | module-level code on purpose (exercises `promote`) |
| `nbody` | uses an array of a `TYPE Body` |
| `strings` | must contain a `s = s + x` loop, plus Len/Mid$/InStr work |
| `sprites` | `CreateImage` (no assets), N sprites per frame for F frames with `DrawSprite` and `Flip`; prints a position checksum |
| `hello.bas` | `Print "Hello, world!"` |
| `suspend5.bas` | `$main` → D1 → D2 → D3 → D4 → D5; D5 runs `For k = 1 To 20000: Sleep 0: Next`; prints `20000` |

**JS references.** `scripts/wasbas/bench/<k>.js` for the 7 kernels: idiomatic JS, `export function run()` returns the checksum (number or BigInt). No JS for hello and suspend5.

**Go** (`compiler/bench_test.go`, A1):
- `func gen10k() string`: deterministic, no randomness. 500 functions, each with `For`/`If`/`Select Case`/string work over about 20 lines, plus 500 calls from main; about 10,000 lines.
- `func BenchmarkCheck10k(b *testing.B)`: `compiler.Check` on `project.Single("gen10k.bas", gen10k())`.
- `func BenchmarkBuildRelease10k(b *testing.B)`: `compiler.Build` Release; `b.Fatal` without wasm.
- `func TestBenchPrograms(t *testing.T)`: every `../testdata/bench/*.bas` builds with no error diagnostic in Debug, IDE-Run and Release. Nothing executes in Go.

**`scripts/wasbas/bench.mjs`** (A2):
- **Command.** `package.json` gets `"bench:wasbas": "node scripts/wasbas/bench.mjs"`. Usage:
  `node scripts/wasbas/bench.mjs [--kernel NAME[,NAME…]] [--runs N] [--passes LIST] [--json FILE] [--go] [--fill FILE]`
- **Setup:**
  - It builds the dev CLI like `scripts/test-wasbas.mjs:263-265` (`go build -o <tmp>/wasbas-dev[.exe] ./cmd/wasbas-dev`).
  - Per kernel and profile it runs `wasbas-dev build --profile P -o <tmp>/<k>.<P>.wasm [--passes LIST] testdata/bench/<k>.bas`.
  - It compiles each module once with `new WebAssembly.Module`.
- **Timing:**
  - each run is `runModule(mod, {fuel: 1000000, maxYields: 1000000})` (`scripts/wasbas/node-host.mjs:87`);
  - one warm-up, then the best of `--runs` (default 5), using `performance.now()`;
  - the JS reference is timed the same way in the same process;
  - sprites uses `maxFrames: F + 1` and reports best ms / F.
- **Checks.** Every run must stop `done`. Every checksum must equal the JS checksum. Otherwise the script exits 1, after printing what differs.
- **Table** (stdout), one row per kernel, in this order:

  | Column | Content |
  |---|---|
  | `kernel` | kernel name |
  | `js ms` | JS time |
  | `release ms` | Release time |
  | `rel/js` | Release time / JS time |
  | `ide ms` | IDE-Run time |
  | `ide/rel` | IDE-Run overhead vs Release, in % |
  | `debug ms` | Debug time |
  | `dbg/rel` | Debug time / Release time |
  | `release B` | Release wasm size |

  Then three lines:
  - `hello: release N B, ide N B, debug N B`;
  - `suspend5: ide X us, release X us per suspend+resume` (µs = best ms × 1000 / `result.yields`);
  - `sprites: release X ms, ide X ms, debug X ms per frame (N sprites, F frames)`.
- **`--go`:** runs `go test ./internal/wasbas/compiler -run '^$' -bench '^(BenchmarkCheck10k|BenchmarkBuildRelease10k)$' -benchtime 5x -count 1` and parses `ns/op` into ms.
- **Exit codes:** 0 ok, 1 build/run/checksum failure, 2 usage.
- **`--json FILE`** writes:

```json
{"version":1,"date":"<ISO>","commit":"<git rev-parse --short HEAD>","node":"v24.11.1","v8":"<process.versions.v8>",
 "cpu":"<os.cpus()[0].model>","passes":"<LIST or empty>","runs":5,
 "kernels":{"<k>":{"checksum":"<text>","js_ms":0,"release_ms":0,"ide_ms":0,"debug_ms":0,
                   "release_bytes":0,"ide_bytes":0,"debug_bytes":0}},
 "sprites":{"sprites":0,"frames":0,"release_ms_per_frame":0,"ide_ms_per_frame":0,"debug_ms_per_frame":0},
 "hello":{"release_bytes":0,"ide_bytes":0,"debug_bytes":0},
 "suspend5":{"yields":0,"ide_us":0,"release_us":0},
 "go":{"check10k_ms":0,"build10k_release_ms":0}}
```

  `kernels` holds the six numeric and string kernels; `go` is present only with `--go`.

- **`--fill FILE`** replaces every `[[MEASURED:<key>]]` token in FILE in place:
  - it needs a full run (all kernels) and `--go`;
  - an unknown key, or a key whose value is missing, exits 1 and lists them; FILE is then unchanged.

**Token keys and formats:**

| Key | Format |
|---|---|
| `<k>.js_ms`, `<k>.release_ms`, `<k>.ide_ms` | `toFixed(1)` |
| `<k>.release_ratio` = release/js, `<k>.debug_ratio` = debug/release | `toFixed(2)` + `x` |
| `<k>.ide_overhead` = ide/release − 1 | signed whole percent, e.g. `+18%` |
| `<k>.release_bytes`, `hello.release_bytes`, `hello.ide_bytes` | integer with `,` thousands separator |
| `sprites.release_ms_per_frame`, `sprites.ide_ms_per_frame` | `toFixed(2)` |
| `suspend5.ide_us`, `suspend5.release_us` | `toFixed(1)` |
| `go.check10k_ms`, `go.build10k_release_ms` | `toFixed(1)` |
| `env.node`, `env.cpu`, `env.commit` | raw text |
| `env.date` | `YYYY-MM-DD` |

Here k ∈ {nbody, mandelbrot, spectralnorm, fannkuch, sieve, strings}.

**Measuring rules:**
- Close other heavy work.
- E1 runs the full bench once to fill the docs, and also writes `--json C:/disposable/wasbas/p5/bench-p5a.json` as the P5b baseline.
- Single-pass effects are measured with `--passes default,-<name>`. The JSON of such a run is not filled into the docs.

---

## 10. Docs

- **B3** edits `documentation/wasbas.md` § Developer CLI (`:22-42`):
  - adds `[--passes LIST]` to the build, run, ir and build-suite rows;
  - adds a row `passes` | "Lists the optimizer passes, their profiles and what they do";
  - adds one paragraph "Pass lists" with the grammar of §8, the `fuelthin` rule and two examples (`--passes default,-inline`, `--passes none,promote`).
- **E1** edits two places:
  - **§ Profiles table** (`:44-52`): changes the IR row to "L0, then resume | L1 (all passes, inline ≤ 30), then resume | L1 (all passes, inline ≤ 60, single call ≤ 200), then resume". It adds a row "Fuel" = "local counter, thinning | local counter, thinning | none".
  - **New `## Performance` section,** appended at the end of the file after `### Interpreter throughput` (`:402`), with these subsections:
    - `### Benchmarks`: the table of the 6 numeric and string kernels with tokens; the sprites, hello and suspend lines; the machine line `Node [[MEASURED:env.node]], [[MEASURED:env.cpu]], [[MEASURED:env.date]], commit [[MEASURED:env.commit]]`; the command `npm run bench:wasbas -- --go`.
    - `### Targets (spec §17)`: one row per target of §2 exit 5: target, measured value (tokens), met or missed, cause.
    - `### Compile time`: Go benchmark tokens and the command.
    - `### Not measured yet`: WebGL2 sprites (P5b), SIMD and JS String Builtins (P5b), export sizes (P9).
- **Filling.** E1's plan writes the text with tokens. A Generate step runs `node scripts/wasbas/bench.mjs --go --json C:/disposable/wasbas/p5/bench-p5a.json --fill documentation/wasbas.md`.
- **Writing the "met or missed" and "cause" cells.** The executor writes them after the fill, in a second Generate step whose plan text gives the rule:
  - "met" when the value is within the target;
  - otherwise "missed: " + one sentence naming the dominant cost seen in the profile or IR, for example "fuel checks in the inner loop" or "array.get bounds check kept: index not provably in range".
- **Check:** `git grep -n "\[\[MEASURED:" -- documentation/wasbas.md` prints nothing.
- **Handbook:** not touched. No P5a task changes a hashed handbook input: `documentation/wasbas-manual/**`, the `reference` output (builtins) or the `diagnostics` output (catalog). There are no `--html-only` runs and no `ui/wasbas-manual/` files in any commit.

---

## 11. Test policy and commands (P5-3: minimal tests)

| Task | Minimal tests it adds (and no more) |
|---|---|
| A1 | `TestBenchPrograms`; benchmarks compile and run once (`-benchtime 1x`) |
| A2 | none in Go. Run `npm run bench:wasbas -- --runs 1`: every checksum matches JS, exit 0 |
| B1 | `analysis/analysis_test.go`: (1) Loops on hand-built nested loops (depth, parent, latches, exits) and an irreducible two-entry cycle; (2) Effects: a global written through a call is in the caller's Writes, a host call writes everything but a main-only global, MainOnly is false for a global QBFlush reads; (3) Trip: `For i = 1 To 10` → N=10, step 2 → 5, a non-constant bound → false; (4) Uses + Replace on one function |
| B2 | `opt/registry_test.go`: ParsePasses (≤ 8 rows: default, none, all, name, -name, left-to-right order, the exact unknown error, empty), ForProfile/BaseOptions/DefaultOptions values. `TestRunOnLoweredPrograms` stays unchanged and green |
| B3 | `compiler/options_test.go`: `IRWith(L1, Passes: &opt.Options{})` prints as L0 except `level=`; `BuildWith(IDE, FuelThin: &false)` builds. `main_test.go`: `passes` prints 14 lines; `build --passes bogus` exits 2 with the exact text; `ir --passes none` matches L0 except the level. `TestPassDifferential` added and green (stubs) |
| C1 | `promote_test.go`: a module-level loop program: `$main` has no `GlobalGet`/`GlobalSet` of a main-only global; a global a Sub reads is still accessed. ≤ 2 `opt_promote_*` (ByRef of a promoted global; `Sleep 0` in the loop; QB module On Error/Resume Next with a module counter) |
| C2 | `sccp_test.go`: a value constant around a loop folds; `rt_arr_dim(0, 99)` folds to 100 and `rt_arr_dim(5, 1)` stays a call. ≤ 2 `opt_sccp_*` (constant negative Dim raises 9 at its line; constant division by a zero variable raises 11 at its line) |
| C3 | `gvn_test.go`: `a(i) = a(i) + 1` keeps one `check.bounds`; a field load after a call that writes the field is not merged. ≤ 2 `opt_gvn_*` (a field changed through a Sub between two reads; the first of two identical failing accesses reports its line) |
| C4 | `licm_test.go`: the `struct.get` of a local array's length leaves the loop; a `DataGet` and a division by a variable stay. ≤ 2 `opt_licm_*` (a loop that never runs, with a division by zero in its body, raises nothing; a loop calling a Sub that changes a global the loop reads) |
| C5 | `range_test.go`: patterns (a), (b), (c) of §5.5, each "no `check.bounds` in the loop" after the full set. ≤ 2 `opt_range_*` (off-by-one `To UBound(a) + 1` still raises 9 at the line; an Integer counter at the type limit still raises 6; the same out-of-range loop inside `Try` is caught) |
| D1 | `codegen/fuel_test.go`: IDE-Run build of a loop function: the decoded body has exactly 1 + (2 × call sites) `global.get`/`global.set` pairs of `$wb_fuel` and no `global.get $wb_fuel` inside the loop. `npm run test:wasbas` |
| D2 | `resume/thin_test.go`: `For k = 1 To 8` inside an endless `Do` has no `fuel.dec` in the inner loop and weight 9 on the outer back edge; a top-level `For k = 1 To 100` gets one exit check of weight 100; `Thin: false` gives today's counts. No conformance programs |
| D3 | `opt/strbuild_test.go`: after the full set the loop calls `$rt_sb_add` and no `$rt_str_concat`; one interp check of `rt_sb_new`/`add`/`str` building `"abc"`. ≤ 2 `opt_strbuild_*` (a chain `s = s + a + b` with `Exit For` and `Sleep 0`, s used after the loop; a loop where `Len(s)` is read inside, which is not rewritten but correct) |
| D4 | `opt/inline_test.go`: a small Function called in a loop is inlined (no `OpCall` to it in `$main`); a recursive one and one in a catchable program are not. ≤ 2 `opt_inline_*` (an error inside an inlined function reports the callee's line; ByRef params and a tuple result) |
| D5 | `opt/unroll_test.go`: `For k = 0 To 3` leaves no back edge in its function; `For k = 0 To 8` (9 trips) keeps its loop. ≤ 2 `opt_unroll_*` (an error in iteration 3 reports its line; a loop with `Exit For` is not unrolled and stays correct) |
| E1 | the fill check of §10; no new tests |

- **Conformance programs** have at most 80 lines. Line 1 is a comment, and the directives follow `conformance.go`. The `.out` file ends with a newline.
- **Fix what you break.** An existing test a change breaks is fixed in that task, and the plan names it. Expected cases are §5.9 goldens and B3's usage pins in `main_test.go`.

**Commands** (run from the repo root; always scoped):
- per package: `go test ./internal/wasbas/<pkg>/ -count=1`, for `analysis`, `opt`, `compiler`, `codegen`, `resume`, `rtlib`;
- CLI: `go test ./cmd/wasbas-dev -count=1`;
- goldens: `go test ./internal/wasbas/lower -run '(?i)(TestIRGoldens)' -count=1`; Generate with `-update` appended;
- new programs: `go test ./internal/wasbas/conformance -run '(?i)(TestConformance|TestPassDifferential)/cases/opt_' -count=1`;
- full conformance and differential: `go test ./internal/wasbas/conformance -count=1`;
- facade users (B3 only): `go test ./internal/wasbas/service -count=1` and `go test ./internal/server -run '(?i)wasbas' -count=1`;
- Node: `npm run test:wasbas`;
- bench: `npm run bench:wasbas -- --runs 1`;
- format and vet: `gofmt -l internal/wasbas cmd/wasbas-dev` (prints nothing) and `go vet ./internal/wasbas/... ./cmd/wasbas-dev`.

**After each batch:** `go test ./internal/wasbas/... ./cmd/wasbas-dev -count=1`, `npm run test:wasbas`, gofmt and vet.

**Never run** `go build ./...` or a repo-wide `go test ./...`; they take over 30 minutes here. Group `-run` patterns as `(?i)(a|b)`.

**Known foreign failures:** report them; do not fix them. `TestBuildStopsAtDeadline` is wall-clock sensitive, so rerun it alone before treating it as a failure.

---

## 12. Commit procedure

**Who does what:**
- maker-agent writes code;
- test-agent runs the tests;
- reader-agent does the combined ★ batch review;
- docs-agent writes E1's prose;
- no security review is needed: P5a adds no route, host import or file access.

**GitNexus:**
- Before editing an existing symbol, run `node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "<symbol>" --direction upstream --repo .`. Use one call per symbol, each in its own call.
  - On HIGH or CRITICAL: stop and report.
  - On UNKNOWN (expected for most WasBas symbols): confirm the callers with a scoped `git grep -n` and continue.
- **P5a hot spots** (existing symbols that P5a edits):
  - opt: `RunContext`, `runPass`, `DefaultOptions`, `Options`;
  - compiler: `runStages`, `runBuild`, `IR`, `Build`;
  - resume: `Options`, `LowerContext`, `fuelCheck`;
  - codegen: `fctx`, `emitFunction`, `value`, `ret`;
  - rtlib: `sigType`;
  - CLI: `cmdBuild`, `cmdRun`, `cmdIR`, `cmdBuildSuite`, `buildCase`;
  - conformance: `runCase`, `Prefixes`.
- **Ambiguous names** that exist elsewhere in the repo: `buildCase` (also in `conformance/run_test.go`), `value`, `Options`, `ret`, `runCase`, `Build`. Expect HIGH or ambiguous results for them, as in P4c §22.

**Each commit:**
- Run `node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .` first. PARTIAL is expected (foreign dirty files of other sessions); note it in the report.
- Then commit with `bash C:/disposable/wasbas/commit-paths.sh -m "<type>(wasbas): <summary>" -- <every path the task wrote>` in the main checkout.
- Nobody runs `git add`, `git commit`, `git stash`, `git reset`, `git checkout`, `git restore` or `git clean`. Nobody pushes.
- There is one commit per task. Types are `feat`, `perf`, `test` and `docs`.

---

## 13. Task index and batches

Tasks are numbered per part. Within a part they run in order. ★ marks a risky batch; it gets one combined review.

| Part | Tasks (outline; the part file is authoritative) |
|---|---|
| A | **A1** bench kernels (.bas + JS), `TestBenchPrograms`, Go compile benchmarks · **A2** `bench.mjs`, `npm run bench:wasbas`, baseline run |
| B | **B1** analysis package · **B2** opt registry, `ParsePasses`, profile sets, pipeline order, pass stubs · **B3** `compiler.Options`/`IRWith`/`BuildWith`, `resume.Options.Thin`, CLI `--passes` and `passes`, `TestPassDifferential`, `opt_` prefix, CLI docs |
| C | **C1** promote · **C2** sccp · **C3** gvn · **C4** licm + `opt/loops.go` · **C5** range |
| D | **D1** fuel in a local (codegen) · **D2** fuel thinning (resume) · **D3** strbuild + rtlib builder · **D4** inline · **D5** unroll |
| E | **E1** measurements, Profiles rows, § Performance |

| Batch | Tasks | Needs |
|---|---|---|
| 1 | A1, B1 | main at 2aae3648b |
| 2 | A2, B2 | batch 1 |
| 3 ★ | B3 | batch 2 |
| 4 ★ | C1, C2, C3 (in this order), D1 | batch 3 |
| 5 ★ | C4, C5 (in this order), D2 | batch 4 |
| 6 ★ | D3, D4, D5 (in this order) | batch 5 |
| 7 | E1 | batch 6 (closes P5a) |

**P5b (outline):**

| Batch | Tasks |
|---|---|
| 8 ★ | F (packed arrays) |
| 9 ★ | G (escape analysis / SRA) |
| 10 ★ | H (peepholes) |
| 11 | J (WebGL2) |
| 12 | K (evaluations, final report; closes P5) |

**Batch rules:**
- Within batch 4, C1–C3 regenerate the same goldens, so they run in order. D1 shares no file with them.
- Batch 5 works the same way, with D2.
- The existing ~431 programs, the 27 demos and every golden not named in §5.9 stay green and unchanged after each batch.

---

## 14. Risks and mitigations

| Risk | Mitigation |
|---|---|
| A pass changes an error number, error line or output | P5-11 rules; `TestPassDifferential` per pass; full-set L1/L2/Node runs; ≤ 2 targeted `opt_` programs per pass |
| Memory aliasing through calls, the host or class subtyping | `analysis.Effects` with callee summaries; host calls write everything except main-only globals; `CanonField` for class fields |
| A check hoisted or merged changes which error comes first | Checks never move; only a dominated identical check is removed (gvn), or a proven one (range) |
| `licm`/`simplifycfg` ping-pong makes every compile run 8 rounds | Lazy loop simplification; a pass reports change only for real changes (P5-21); B2's pipeline test checks the round count on `TestRunOnLoweredPrograms` |
| Non-determinism breaks the twice-compiled check (`debugmap_test.go:247`) | P5-21: no map-ordered transformations |
| Inlining loses fuel checks, or adds loops to `QBFlush` | §5.7: rules for callees with cycles and for `QBFlush` |
| Inlining blows up compile time or size | Budgets 30/60/200 and a 2,000-value growth cap; `BenchmarkBuildRelease10k` measured |
| Fuel local out of sync after refill or stop | Reload after every call and host call, store before every call and return, load at entry (§6.1); chaos runs and the rod stop test (`internal/server/wasbas_graphics_browser_test.go`, Stop ≤ 2 s) |
| Thinning leaves an unbounded cycle without a check | Thin loops only with a proven trip count ≤ 256 and no calls; reducible functions only; the invariant in §6.2; `pass-fuelthin` differential with chaos |
| The string builder changes error 7 or the memory-limit timing | Same `MaxLen` test and order as `rt_str_concat`; memory-limit timing already differs across profiles (accepted, recon risk 6) |
| `TestPassDifferential` makes the conformance run slower | Skipped under `-short`; parallel per case; L1 interpreter runs only |
| Measurements are noisy on Windows | Best of 5 after a warm-up; the machine line in the docs; targets are reported, not gated |
| The 10k compile gets slower with 8 more passes | Linear analyses; caps (gvn 1,000 blocks, inline growth); Go benchmark in E1 |

---

## 15. Brief for the part writers (read all of it)

You write one part of the WasBas P5a implementation plan. You can only read files, so the plan comes back as your reply text (handback). The coordinator extracts it byte for byte from your transcript and applies it with a script, so the format rules are strict.

### Inputs (read before writing)

1. **The contract:** this file. Read all of it; it is binding. Never rename, retype or reinterpret anything it defines. Cross-part agreements exist only here and in the `## Contract for later parts` sections of the wave 1 plans.
2. **Research notes** in `C:/disposable/wasbas/p5/`: `decisions.md`, `recon/ir-opt.md`, `recon/backend.md`, `recon/bench.md`. Line numbers may have moved, so always confirm against the real file.
3. **The spec** (§4.4, §4.5, §5.5, §5.6, §16, §17, §19 P5) and the P4b Part 0 (§13, §16, §20.3) for the process.
4. **The real code** in `C:/Users/Andi/Documents/repo/AuraGo`. Read every file you modify and every API you call. A format example of a finished part plan is `docs/superpowers/plans/2026-12-08-wasbas-p4a-a-frontend.md` (read its head and two tasks).
5. **Waves:**

| Part | Plan file | Wave | Reads first |
|---|---|---|---|
| A | `2026-12-10-wasbas-p5a-a-bench.md` | 1 | the real code |
| B | `2026-12-10-wasbas-p5a-b-infra.md` | 1 | the real code |
| C | `2026-12-10-wasbas-p5a-c-scalar.md` | 2 | B |
| D | `2026-12-10-wasbas-p5a-d-fuel-strings.md` | 2 | B (and the `opt/loops.go` declarations of §5.0, which C4 implements exactly) |
| E | `2026-12-10-wasbas-p5a-e-docs.md` | 3 | A, B, C, D |

- **Contract sections.** B and C start with `## Contract for later parts`:
  - **B:** the final declarations of §4 and §5.0 as written, the `passCtx`/`pass` shapes, the stub files, the compiler and CLI API, and the `TestPassDifferential` labels.
  - **C:** the final `opt/loops.go` declarations, and anything D needs from `sccp`/`gvn`/`range` behaviour.
- **Old texts.** The code of earlier waves does not exist yet. Base your Old texts on the files as they will be after the earlier batches (§13 and the §3 shared-file order).

### Output format (machine-applied — follow exactly)

**Header.** Start your first reply with exactly this header, with nothing before it:

```
# WasBas P5a — Part X: <name>

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** …
**Architecture:** …
**Tech Stack:** …
**Files:** (every file this part creates or modifies, with one line of purpose)
---
```

**Change requests.** Next comes `## Part 0 change requests` (after the contract section, for B and C). It holds the exact proposed change, the evidence (file:line) and the reason. Write the plan as if the request were accepted. If there are none, write "None".

**Tasks.** Each task starts with a line `### Task X1: <title>`, then `**Files:**` (Create/Modify/Test lines), then steps, each a line `- [ ] **Step N: <title>**`. Write "minimal tests" in each task.

**New file or full rewrite:** a line `` File: `relative/path` `` directly followed by ONE fenced code block with the complete file content. No placeholders, no "…", no "same as above". The stub replacements of C and D are full rewrites.

**Edit of an existing file:**
- A line `` Edit: `relative/path` ``, then a line `Old:` followed by a fenced block with the exact current text. It must occur exactly once in the file as it will be at that step.
- Then a line `New:` followed by a fenced block with the replacement.
- Copy Old text byte-exact (spaces, tabs, quotes). Write LF; the tool keeps the target's line endings. Keep Old blocks small but unique.
- The header forms are exactly `` Edit: `path` `` and `` File: `path` ``, each on its own line. `` Edit `path`: `` is not parsed (§20.3 lesson).

**Fences:** use ``` normally. If the content itself contains ```, use a longer fence (````).

**Commands:** put them in a fenced `bash` block, each followed by `Expected:` and the expected result. Run from the repo root.

**Order inside a task:** test first → run it and expect the stated failure → implementation → run it and expect PASS → commit.

**Generate steps:**
- Golden regeneration (`-update`), the bench fill (`--fill`) and any other generator each stand in their own `bash` block. The step title starts with "Generate".
- Each Generate step gives a review checklist (§5.9 for goldens).

**Impact step:** before a step that edits an existing Go or JS function, type or var, add a step that runs the impact command of §12 for that symbol, one call per symbol (a loop over symbols is allowed). It says what to do: on HIGH or CRITICAL stop and report; on UNKNOWN confirm with a scoped `git grep -n` and go on.

**Commit step** (every task ends with one):

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "feat(wasbas): <summary>" -- <every path the task wrote>
```

**Commit lines:**
- A commit line names every path explicitly, including each regenerated `testdata/ir/*.l1.ir` the Generate step changed.
- Because golden sets are known only after the run, a golden step may instead use the path-scoped expansion `$(git status --porcelain --untracked-files=all -- internal/wasbas/testdata/ir | cut -c4-)`.
- Never use a path-less expansion and never a placeholder such as `<each path …>`.
- Out-of-repo files (`C:/disposable/…`) are never in a commit line, and their File blocks come last in a task (§21.7 lesson).

### Content rules

- **Complete code.** Every step has complete, working code. You cannot run anything; the coordinator dry-runs the plan in a scratch copy.
  - Use real import paths (module `aurago`) and real names.
  - Go must be gofmt-clean (tabs).
- **Standard library only.**
  - Never write backslash-u in Go source (use `\x5c` or rune values), and never in JS (use `String.fromCodePoint`).
  - JS under `scripts/` is ES modules.
- **Go files under about 800 lines.** New pass code goes into its own file (§3). Existing files get hooks.
- **Minimal tests** (P5-3, §11): exactly the tests §11 lists, plus what a reviewer needs to trust a tricky change. No stress, fuzz, property or exhaustive table suites.
- **Fix what you break.** Every existing test your change breaks is fixed inside the task that breaks it. Say which test breaks and why.
- **Shared checkout.** Tasks touch only their listed files. Never run `git add`, `git commit`, `git stash`, `git reset` or `git checkout`. Never run `go build ./...` or a repo-wide `go test ./...`. Scope every command, and group `-run` patterns as `(?i)(a|b)`.
- **No external assets.** Nothing comes from the network.
- **English** identifiers, comments and messages.
- **Measured numbers** never appear in plan text as facts. E writes `[[MEASURED:<key>]]` tokens (§9) and the fill step replaces them.

### Size and chunks

- Deliver the part in chunks of at most about 70 KB per reply. End every reply except the last with a line `<!-- CONTINUES AFTER TASK X<n> -->` and stop. The coordinator answers "continue", and you write the next tasks without repeating the header.
- Never cut a task in half. A very large task may be split as X3a/X3b only if you renumber contiguously and state the batch of each task in the first chunk.
- Your last reply ends with `## Self-review`: Part 0 coverage for your part, a placeholder scan, type consistency against §4/§5/§8, and the golden and commit-line check. Keep it short.

## 16. Change requests accepted during planning


### 16.0 Coordinator decisions on the Part 0 draft (2026-12-10)

The Part 0 writer's adaptations of `decisions.md` are accepted as written in §1–§15: `rangeChecks` as the Go name of `range`; `resume.Options.Thin` with zero = off and the compiler turning it on; the L1 pass set rule of P5-6; the extra inline rules (no inlining into or from `QBFlush`, callees with a cycle only into `FuncUser`/`FuncMain` callers, growth cap 2,000 values); the exact strbuild match (one exit block, chains included, capacity clamped to `MaxLen`, signature letter `b`); sccp known-call folding of `$rt_arr_dim`/`$rt_arr_mul` and gvn allocation forwarding; single linear facts in `range`; `DataLen` kept as a memory read; no fuel-free call exemption; the exit targets of §2. `TestPassDifferential` stays in the normal conformance run; if the dry run shows it more than doubling the package time, the coordinator moves it behind an environment switch by change request.

### 16.1 Part change requests (accepted 2026-12-10)

Each part plan states its requests in full under `## Part 0 change requests`. Where a request and §1–§15 disagree, the request wins.
- **Part B.** B-1: `Trip` evaluates a small integer expression of the IV (the L0 `For` header test is a `select`), so Debug builds thin too.
- **Part C.**
  - C1-1: a global is promotable when `$main` sets it or reads it at least twice; pruned params; the four `$wb_` error globals are promoted when only `$main` touches them; golden list.
  - C2-1: sccp evaluates with opaque placeholders for ⊥ operands; a constant param is replaced only while used; a ⊤ branch marks all edges.
  - C3-1: gvn numbers constants by content but never replaces them; field loads key on `CanonField`.
  - C3-2: allocation forwarding also under the path rule (the module-level sieve needs it).
  - C4-1: licm leaves constants alone unless an operand of a moved value; test ops never move; strict dominance for `CheckNull`; new blocks are appended.
  - C5-1: induction variables need a no-wrap proof (bounded header test or a pinned overflow guard); linear forms are congruences.
  - C5-2: pattern (b) is proven only with checked arithmetic or a bounded test; array length/lower-bound pair rule; `DataLen` is `[0, MaxInt32]`.
  - C5-3: `lower/structs.go fixedArray` gets the `implicitArray` guard (C5 also owns that file).
- **Part D.**
  - D1-1: the D1 test counts reads (1 + calls) and writes (calls + returns) of `$wb_fuel` separately.
  - D1-2: `newFctx` allocates the fuel local.
  - D3-1: strbuild matches only chains of the loop itself that run through to the latch (nested-loop case), with a lazy `loopSimplify`.
  - D4-1: any `.l1.ir` may change where a call is inlined.
  - D4-2: tests that inspect a named function after the full pass set pin `Inline` and `Unroll` off (C and D tests comply).
  - D5-1: unroll needs exactly one latch that is not the header and ends with `TermJump`.
- **Part E.** E-1: § Not measured yet also lists the Function sieve and browsers; row b is judged on `mandelbrot`; a `d (goal)` row for +10%; `[[RESULT:]]`/`[[CAUSE:]]` markers; two notes under the Profiles table.

### 16.2 Dry run (2026-12-10)

Every task was applied to a scratch worktree on 2aae3648b and tested with the commands of its plan, batch by batch, with the after-batch checks of §11 (all WasBas Go packages, `npm run test:wasbas`, the bench). The plans were then replayed in batch order on a fresh worktree: the result is byte-identical to the tested tree, goldens included (only `documentation/wasbas.md` differs: tokens versus filled numbers).

Errata found and fixed in the plans:
- **B0 (new task, batch 1): a bug that is already on `main`.** `resume/rewrite.go fill` built the refill `struct.get` with the value's type, which `split` had already changed to i32 for a suspending host call with a result. A Sub or Function with `Line Input` into a local followed by a loop failed to compile for Debug and IDE-Run (WB9002). After C1/D4 the demos `calc` and `adventure` hit it at module level. Fix: the frame slot type; regression case `io_line_input_loop`.
- **B3-1:** `runCaseWith`'s parameter `o` was shadowed by `o := Outcome{…}` (build failure); renamed `co`.
- **B3-2:** `TestBuildStopsAtDeadline` ran its baseline build under the real 5 s deadline and failed twice under the full parallel run; the baseline now uses a one-minute deadline (B3 Step 18, `cancel_test.go` in B3's commit).
- **C5-1:** C5 Step 7 ran the whole `lower` package before Step 8 regenerated the goldens; it now skips `TestIRGoldens` there.

Measured in the dry run (best of 5, Node 24, the same machine; release ms / JS ms and IDE-Run over Release), before → after P5a:

| Kernel | Release / JS | IDE-Run vs Release | Debug / Release |
|---|---|---|---|
| nbody | 2.88x → 0.87x | +11% → +31% | 1.13x → 3.63x |
| mandelbrot | 1.02x → 1.07x | +1% → -2% | 0.98x → 1.04x |
| spectralnorm | 0.65x → 0.68x | +30% → +17% | 1.48x → 1.51x |
| fannkuch | 0.87x → 0.76x | +154% → +172% | 2.59x → 3.24x |
| sieve | 1.54x → 0.83x | +82% → +83% | 1.82x → 2.84x |
| strings | 66x → 3.67x | -5% → +8% | 0.95x → 21.8x |

Hello 724 B (unchanged); suspend5 0.2 µs; Go check10k 177.9 → 94.5 ms, build10k Release 596.7 → 949.9 ms (inline growth; target 1.5 s). The machine was not idle, so single ratios move by a few percent between runs. Expected misses for E1 to explain: b (mandelbrot near 1.05x), c (strings 3.67x), d (fannkuch and sieve inner loops have variable trip counts, so fuelthin does not apply), e (Debug runs no optimizer, so strings keeps the quadratic concat).

### 16.3 Execution record (2026-12-11)

Executed on main after the user's go ("Ja, ausführen"), one commit per task with the plan's own commit line, not pushed:

| Batch | Commits |
|---|---|
| 1 | A1 cb48baf0f, B0 fa24a7d22, B1 c19d8c340 |
| 2 | A2 e142b2fc7, B2 f39b57e99 |
| 3 ★ | B3 55aef0219 |
| 4 ★ | C1 446fc5418, C2 91959891a, C3 e69d3c658, D1 c928147de |
| 5 ★ | C4 c75091275, C5 15d80fc54, D2 350917404 |
| 6 ★ | D3 24aa5d059, D4 57910961c, D5 af7623185 |
| 7 | E1 6dc5c56c8 |

- **GitNexus.** The impact checks before the first edit gave HIGH for `RunContext`, `runStages`, `IR`, `newFctx`, `emitFunction`, `LowerContext` and `sigType`, and an ambiguous CRITICAL for `fill`, `runCase` and `ret`, as §12 expected. These were reported and covered by the dry run. Every detect-changes was PARTIAL, but only because of other sessions' dirty files.
- **Equality.** After D5, every file under `internal/wasbas`, `cmd/wasbas-dev`, `scripts/wasbas`, `ui/js/wasbas` and `package.json` equals the dry-run tree 0c4081126, goldens included.
- **Tests.**
  - `npm run test:wasbas`: 449 cases, 2767 runs and 27 demos OK; number cross-check OK.
  - Full Go run: 27 of 30 packages ok. `conformance`, `examples` and `manual` failed only with WB5006 (compile over 5 s) and WB5008 (compiler busy). The machine was at 100% CPU (a plugin sync plus old Python processes of other sessions).
  - Rerun of those three with `-p 1 -parallel 4`: all ok.
- **Reviews** (reader-agent, batches 3–6): no Critical or Important findings. Three Minor findings, none reachable:
  - batch 4: the `rt_error` trap paths do not store the fuel local first. §6.1 does not require it, and the host never reads `$wb_fuel` there.
  - batch 5: the range pair interval would be wrong for an empty array with lower bound `MinInt32`. Such an array cannot be declared, because sema rejects the bound `-2147483649` with WB2113.
  - batch 6: `rt_sb_add` is not unwound in catchable mode. strbuild does not fire under `On Error`: a QB `On Error Resume Next` loop gives no `rt_sb_` call.
- **E1:** a met; b met (mandelbrot only); c, d, d (goal) and e missed; f, g and h met. The causes are in documentation/wasbas.md § Targets.
- **Compile time (open follow-up).** The new passes cost CPU: each runs at 10–30 ms on a QB program, the fixpoint takes 3 + 2 rounds, and `ir.Verify` runs after every changing pass. The qb-vector Release build went from about 0.26 s to 1.2 s, and the conformance package time on an idle machine from 66 s to 86–98 s. Candidates for P5b: verify once per round outside tests, and reuse the analyses between passes.

### 16.4 Compile-time follow-up (2026-12-11, user: "Ja, Compile-Zeit zuerst")

Three commits, and the compiler output does not change. Every IR golden is equal, and so is the Wasm of all 449 conformance cases in Debug, IDE-Run and Release (2,691 files) and of all 27 demos in IDE-Run and Release.
- 562469767 replaces the pointer-keyed maps in `ir.Verify`, `Dominators`, `RPO` and `analysis.Uses` with ID-indexed tables. Each table has a pointer check and a fallback map.
- 2a7016b56 skips a (pass, function) pair that found nothing:
  - The skip lasts until the function's version changes. For gvn, licm and range it also ends when the effects summaries change (`Effects.Same`).
  - An unchanged module reuses its effects snapshot.
- ceae13f87 does two things:
  - After a pass, verification covers only the functions that changed (`ir.VerifyFuncs`). Round 0 of the first fixpoint stays a full verify.
  - `TestPassDifferential` runs only with `WASBAS_PASS_DIFF=1`. It had doubled the package time (§16.0 rule).

Measured on the same machine:

| What | Before | After |
|---|---|---|
| qb-vector Release build, single thread | 573 ms, 155 MB allocated | 300 ms, 78 MB allocated |
| 10k-line Release build | 1.22 s | 0.84 s |
| Package times at about 90% CPU load (conformance / examples / manual) | 71–82 / 10–15 / 17–22 s, with WB5006 timeouts | 44 / 8 / 15 s, no timeouts |

Before P5a the same packages took 25 / 5 / 8 s.

Under the same load the full WasBas Go suite is green (30 packages), and `npm run test:wasbas` is OK.

## 17. P5b contract (coordinator, 2026-12-11)

This section is the contract for P5b (Parts F, G, H, J, K). Where it disagrees with §1–§16, it wins for P5b. §11 (commands, "never run"), §12 (commit procedure), §15 (output format) and P5-3, P5-4, P5-11, P5-21 and P5-22 stay in force. The user decided on 2026-12-11 that the plans are executed without a further go once the dry run is green ("setze den plan dann ohne nachfrage um"). Nothing is pushed without the user's yes.

Research notes: `C:/disposable/wasbas/p5b/recon/{f,g,h,j,k}.md` (line numbers may have moved) and `C:/disposable/wasbas/p5b/STATUS.md` (the IDE-Run experiments).

### 17.1 Decisions

**P5b-1 Toggles, not passes, for representation and codegen changes.** Three new toggles join `fuelthin` in the `--passes` list. Each is on unless the list turns it off with `-<name>` or `none`; `<name>`, `all` and `default` turn it on again (the `fuelthin` rule of §8).

| Toggle | `compiler.Options` field (nil = on) | Reaches | `wasbas-dev passes` row: PROFILES · DESCRIPTION |
|---|---|---|---|
| `packed` | `Packed *bool` | `lower.Options.Packed` | `debug,ide,release` · `Byte, SByte, Short, UShort and Boolean arrays store 8 or 16 bits per element` |
| `resumeloops` | `ResumeLoops *bool` | `resume.Options.Loops` | `debug,ide,release` · `resumable loops stay reducible: fuel wrapper headers, loop-safe resume entries, rematerialized constants` |
| `peephole` | `Peephole *bool` | `codegen.Options.Peephole` | `debug,ide,release` · `wasm peepholes: no self-copies on edges, no negation before a branch` |

- `lower.Options{Packed bool}` is new. `lower.ProgramWith(ctx, res, o lower.Options)` is new; `lower.ProgramContext(ctx, res)` keeps its signature and means packed on.
- `resume.Options.Loops bool` and `codegen.Options.Peephole bool`: the zero value is off (like `Thin`); `runStages` and the build path turn them on unless the `compiler.Options` field is `&false`.
- The `passes` output gets the rows in this order after the opt rows: `fuelthin`, `packed`, `resumeloops`, `peephole`. With the `sra` row (P5b-2) it prints 18 lines.
- The `--passes` error text lists the toggles in the same order: `(valid: <opt names>, fuelthin, packed, resumeloops, peephole, default, none, all)`.

**P5b-2 `sra` is an opt pass.** `opt.Options.SRA bool`; `opt.Passes` row `sra` appended after `unroll` with Desc `scalar replacement of TYPE values that do not escape; their fields become SSA values`. It runs in the fixpoint after `copyprop`: `sccp, constfold, copyprop, sra, gvn, licm, range, dce, simplifycfg` (amends P5-7). It uses no `Effects`. `ForProfile` needs no edit (every non-Debug profile turns every row on). `BaseOptions` stays the four P1 passes.

**P5b-3 Differential (amends P5-8).** `TestPassDifferential` (still behind `WASBAS_PASS_DIFF=1`):
- the per-pass L1 runs (`opt.Passes[4:]`, so `sra` is included) use `Packed: &false`, so each run is P5a's base plus one pass;
- `pass-packed`: L1, `BaseOptions()`, `Packed: &true`;
- `pass-fuelthin`: as today, plus `ResumeLoops: &false`;
- `pass-resumeloops`: L2 IDE-Run, `BaseOptions()`, `FuelThin: &false`, `ResumeLoops: &true`, chaos seed 1.
- `peephole` changes wasm only; its differential is `npm run test:wasbas` (Node runs every conformance case in three profiles).

**P5b-4 P5-11 gains one clause.** A `struct.new`, `struct.get` or `struct.set` of a TYPE object that does not escape (§17.5) may be removed. Checks are still removed only by `gvn` and `range`.

**P5b-5 Packed arrays include Boolean** (as `s8`). Boolean values are only -1 or 0 (sema rejects Integer → Boolean in both dialects), so packing is lossless. The interpreter keeps charging 8 bytes per element (`interp/heap.go` `alloc(16+8n)`), so `StopMemoryLimit` does not move. Pixel buffers (`$str`), DATA tables (`data_i32`) and demo sources (`mem(...) As Integer`) are not changed. Spec §3.2 lines 115–116 ("stored as i8/i16 in arrays") become true; the P4b amendment ("i32 in arrays until P5") ends.

**P5b-6 The IDE-Run overhead has two causes, and H fixes both (replaces the cause text of row d).** Measured with experiment builds on the five kernels (`STATUS.md`, experiment 2):
1. A state block of a resume point jumps straight to the continuation block inside a loop. The loop then has a second entry, so codegen's `planRegions` splits it into many regions (Fannkuch 26, sieve `$main` 14), and loop entries, exits and back edges go through the dispatch `br_table`. Without these entries: fannkuch 2.7× → 1.3×, sieve 1.8× → 1.6×.
2. The fuel check's slow path calls `wb.slice` inside the hot loop body. With the call moved out of the inner loop (a wrapper header, §17.6), sieve 1.6× → 1.01×, spectralnorm 1.2× → 1.1×, nbody 1.1× → 1.08×. The `fuel.dec` compare and branch itself is cheap.
Fuel checks stay on every back edge; the fuel semantics (§6) do not change.

**P5b-7 Peepholes are small.** Only P1 (no edge copy whose source and target local are the same) and P3 (`if` on `neg x` branches on `x`, when the `neg` has no other use). Stackification, `local.tee`, shared trap blocks and constant rematerialization into traps are not in P5b (they change debug-map offsets and gave no speed in the experiments; recon H §2.1).

**P5b-8 WebGL2 device (J).** WebGL2 is the default for the modern-dialect graphics canvas, with an automatic Canvas2D fallback. AA differences on ellipse, line, triangle and fractional rect edges are accepted. The QB screen stays on Canvas2D. Details in §17.7.

**P5b-9 K decisions.**
- **SIMD128:** not implemented in P5 (P5-20: no vectorization, and no kernel gains without it). Recorded in the docs with the facts.
- **JS String Builtins:** not used. Strings are GC i16 arrays, so the builtins would only replace the two host copies per host call, and no kernel loops over host calls. Node 24 accepts `new WebAssembly.Module(bytes, {builtins: ['js-string']})` (coordinator probe `C:/disposable/wasbas/p5b/probe-jsstring.mjs`, 2026-12-11). Recorded in the docs.
- **Target c is fixed in K** (K1): the `Mid$` slice is fused into the builder add, and `Asc(Mid$(s, k, 1))` reads one code unit without allocating. Kept whatever the measured ratio is; the ratio is reported.
- **A Function sieve kernel** joins the bench (K2), so row b is measured in full.
- **The Debug waiver** (row e) covers every kernel, strings included (user, 2026-12-11: "debug darf langsamer sein").
- **The handbook** chapter `documentation/wasbas-manual/en/40-performance.md` is updated in K3 (it still says the optimizer "has four passes only"), and the handbook is rebuilt with `npm run build:wasbas-manual`.
- **Sprites (spec §17, 10,000 batched sprites at 60 fps):** measured by the coordinator in a real Chromium with a GPU through the out-of-repo harness of J2, or written as a manual note when no GPU browser is available. SwiftShader numbers are never reported as §17 numbers.

### 17.2 Scope and exit

**P5b exit:**
1. **Nothing visible changes.** Every conformance program is green at L0, L1, L2 (IDE chaos seeds 1–3) and L2-Release, and in Node (debug, ide, release). The 27 demos are green in `TestDemos` and in the Node demo stage. `.l0.ir` goldens are byte-identical unless §17.4 names them; `.l1.ir` and L2 goldens change only in the Generate steps of the part plans.
2. **Differential** (spec §19 exit 2): `WASBAS_PASS_DIFF=1` `TestPassDifferential` is green, with the runs of P5b-3.
3. **Toggles:** `wasbas-dev passes` prints 18 lines; each P5b toggle builds with `-name`.
4. **Measured and reported** (spec §19 exit 1): K3 writes the final §17 report in `documentation/wasbas.md` § Performance, with causes for misses.
5. **Sprites:** P5b-9.

### 17.3 Parts, file ownership and order

Paths are under `internal/wasbas/` unless they start at the repo root.

| Task | Creates · Modifies |
|---|---|
| **F1** toggles and stubs | **create:** `opt/sra.go` (stub `func sra(pc *passCtx, f *ir.Func) bool { return false }` with the pass comment). **modify:** `opt/registry.go` (`SRA`, row), `opt/opt.go` (fixpoint entry), `opt/registry_test.go`, `compiler/compiler.go` (three fields and their plumbing), `compiler/options_test.go`, `lower/lower.go` (`Options`, `ProgramWith`; `Packed` is carried but not used yet), `resume/resume.go` (field `Loops` only), `codegen/codegen.go` (field `Peephole` only), `cmd/wasbas-dev/passes.go`, `cmd/wasbas-dev/main_test.go`, `conformance/run_test.go` (P5b-3), `documentation/wasbas.md` (§ Developer CLI "Pass lists" paragraph only) |
| **F2** packed arrays | **modify:** `ir/types.go`, `ir/module.go`, `ir/verify.go`, `ir/print.go`, `ir/*_test.go` (one test), `lower/lower.go` (`irType` of arrays) and `lower/small.go` (`packOf`), `interp/heap.go`, `interp/exec.go`, `interp/compile.go`, `codegen/types.go`, `codegen/select.go` (the `OpDataGet` case only), one codegen test. **create:** `testdata/conformance/{arr_packed_small,arr_packed_boolean,qb_int_packed}.bas` + `.out` |
| **G1** sra | **replace:** `opt/sra.go` (one `File:` block). **create:** `opt/sra_test.go`, `testdata/conformance/{opt_sra_local,opt_sra_escape}.bas` + `.out`; regenerated `.l1.ir` goldens if any change |
| **H1** constant rematerialization | **create:** `resume/remat.go`, `resume/remat_test.go`. **modify:** `resume/rewrite.go` (one hook in `rewriteFunc`), regenerated L2 goldens |
| **H2** fuel wrapper headers | **create:** `resume/wrap.go`, `resume/wrap_test.go`. **modify:** `resume/fuel.go` (the fuel inserters report their back-edge slow blocks), `resume/resume.go` (one hook), `codegen/fuel_test.go` if its loop assertion breaks |
| **H3** loop-safe resume entries | **create:** `resume/route.go`, `resume/route_test.go`, `testdata/conformance/{resume_loops_nested,resume_loops_qb}.bas` + `.out`. **modify:** `resume/rewrite.go` (hooks: loop chains after `split`, routing after `newEntry`, before `repair`), `resume/resume.go` if `repair` needs extra variables, regenerated L2 goldens |
| **H4** peepholes | **create:** `codegen/peephole.go`, `codegen/peephole_test.go`. **modify:** `codegen/locals.go` (`edge`), the codegen file that emits `if` terminators (hook only) |
| **J1** WebGL2 device | **create:** `ui/js/wasbas/runtime/gfx-webgl.js`. **modify:** `scripts/wasbas/node-host.mjs` (`RUNTIME_FILES`), `scripts/wasbas/test-runner-unit.mjs` (fake-GL tests) |
| **J2** runner integration | **modify:** `ui/js/wasbas/runtime/runner.js`, `internal/server/wasbas_runner.go` (script list), every export or bundle file list that names `gfx2d.js`, `documentation/wasbas.md` (graphics device lines). **create:** one rod test file in `internal/server/`. Out of repo: the sprite harness under `C:/disposable/wasbas/p5b/gfx-bench/` |
| **K1** strings fusion | **modify:** `opt/strbuild.go`, `rtlib/strbuild.go`, `rtlib/strings.go` or the lowering of `Asc` (writer's choice, §17.8), `rtlib/rtlib.go` if a signature letter is needed, `opt/strbuild_test.go`. **create:** `testdata/conformance/opt_strbuild_slice.bas` + `.out`; regenerated `.l1.ir` goldens if any change |
| **K2** Function sieve kernel | **create:** `testdata/bench/sievefn.bas`, `scripts/wasbas/bench/sievefn.js`. **modify:** `scripts/wasbas/bench.mjs`, `compiler/bench_test.go` if it lists kernels |
| **K3** final report | **modify:** `documentation/wasbas.md` (§ Performance, § Profiles notes, the graphics line if J2 left a token), `documentation/wasbas-manual/en/40-performance.md`, the rebuilt `ui/wasbas-manual/**`. Out of repo: `C:/disposable/wasbas/p5b/bench-p5b.json` |

**Shared files and their order:** `documentation/wasbas.md`: F1 (Developer CLI), J2 (graphics lines), K3 (Performance). `lower/lower.go`: F1, F2. `resume/resume.go`: F1 (field), H2, H3. `resume/rewrite.go`: H1, H3. `codegen/select.go`: F2 (`OpDataGet` only); H4 must not anchor in that case. `opt/sra.go`: F1 stub, G1 full rewrite. A later writer bases its Old texts on the earlier part's New text and anchors only on lines that part leaves unchanged.

### 17.4 Part F contract

- **IR.** `ir.HeapType` gains `Pack NarrowKind` (zero = 32-bit storage). It is valid only for `HData` with `Elem == I32`; the verifier rejects anything else. `DataType` and `ArrayType` intern on (elem, pack) and (elem, rank, pack): names `data_s8`, `data_u8`, `data_s16`, `data_u16`, `arr_s8_<rank>` and so on. SByte and Boolean share `s8`. The printer writes `type $data_s8 = data i32 packed s8` and leaves the unpacked form unchanged. Value types and IR ops do not change.
- **Lowering.** One change: the element heap of `irType(Array)` uses `packOf(elem)`, which is `narrowKindOf` plus Boolean → `s8`, and 0 when `Options.Packed` is false. Store checks (`convert`, `fitSmall`, `checkSmall`) stay exactly as they are; they make packing lossless.
- **Codegen.** `subType(HData)` with `Pack != 0` gives a mutable `i8` or `i16` array. `OpDataGet` on a packed heap emits `array.get_s` (s8, s16) or `array.get_u` (u8, u16). `array.new`, `set`, `fill` and `copy` are unchanged.
- **Interpreter.** Packed `intData` sign- or zero-extends on get, and wraps on set and fill, exactly like wasm. Accounting is unchanged (P5b-5).
- **Goldens:** none of the existing IR goldens contains a packed array, so none changes.

### 17.5 Part G contract

As recon G §3 recommends, with these coordinator answers:
- **Candidates:** `struct.new` of a heap whose name starts with `T_` (TYPE values). Class, closure cell, frame, builder and array heaps are never candidates.
- **Webs:** refs joined by `copy` and by edge args into ref block params (union-find over slice indices). Allowed uses are Args[0] of `struct.get`/`struct.set` of the web's heap, `copy`, edge args into a param of the same web, and Args[1] of a `struct.set` whose target is in the same web. Every other use escapes the whole web (recon G §3.3 E1–E6), including calls (un-inlined `$copy_`/`$new_` too), storing into another object or array or global, returns, `ref.cast`, `ref.eq`, `check.null`, `test.null`, and a param fed by a non-web value.
- **Nested TYPEs escape in v1.** Un-inlined `$copy_`/`$new_` calls are not expanded.
- **Rewrite:** each field becomes an SSA variable. Block params go on the dominance frontiers and are renamed by a dominator walk. G copies the needed parts of promote's placement and renaming into `sra`-prefixed helpers (§5.0 naming rule; no shared helper).
- **Determinism:** P5-21. A function without a `T_` `struct.new` returns at once.
- **Goldens:** no existing golden contains a TYPE, so no `.l1.ir` should change; G checks it.

### 17.6 Part H contract

All of H runs only when `resume.Options.Loops` is true, and changes only resumable functions and the fuel checks of fuelled functions. Profiles: all three (Release has resumable functions too, for example `Sleep` in a game loop).

**H1 constant rematerialization** (`resume/remat.go`, called at the start of `rewriteFunc`, before liveness). Every use of an `OpConst*` value in a block other than the constant's block, or after a resume point in the same block, gets a fresh copy of the constant right before the use (for a terminator: at the end of its block). A constant left without uses is removed. After H1 no constant is live across a block boundary or a resume point, so constants never get frame slots or repair phis.

**H2 fuel wrapper headers** (`resume/wrap.go`, called right after the loop fuel insertion). For every back-edge fuel check whose target header `H` dominates the check block:
- one wrapper block `W` per `H` is created, with the same param types as `H`, ending in `jump H(W's params)`;
- every edge into `H` from a block that `H` does not dominate is redirected to `W` with the same args;
- the slow block (`call.host wb.slice`, then the jump) jumps to `W` instead of `H`, with the same args.
Thin-loop exit checks and entry checks do not change. After H2 the natural loop of `H` contains no call on the fuel path; the `wb.slice` call sits in the loop of `W`.

**H3 loop-safe resume entries** (`resume/route.go`). Goal: no state block jumps into a loop, so a reducible function stays reducible and codegen's region planner keeps one region per loop nest.
1. **Loop chains.** After all `split`s and before `fill`, `analysis.Loops(f)` gives, for each resume point `k`, the chain of loop headers containing its join block, outermost first: `H1 … Hn`. If the function is irreducible, H3 does nothing for it (today's behaviour).
2. **Target.** `T_k` is the block the state block `S_k` continues to on the non-unwinding path (`join_k`, or `fetch_k` for a host call with a fetch import), with the original edge args. **Shortcut:** when `T_k` is `join_k`, has no params and no values (constant copies excepted), and ends with a jump to `Hn`, the route ends at `Hn` with the jump's args instead of entering `Hn`'s loop (the usual case for a `wb.slice` join, whose `Hn` is the wrapper `W`).
3. **Preheaders.** Every header on a route (passed through or targeted) gets one preheader `P_H`: every edge into `H` from a block that `H` does not dominate goes to `P_H` instead, and `P_H` jumps to `H`. Restored values then merge in `P_H`, outside `H`'s loop, so loop invariants stay invariant (no header phis for them).
4. **Route param and test.** Every header that a route passes through (not a shortcut target) gets one extra i32 param `route`. `P_H` passes its own `route` param; every other edge into `H` (the back edges) passes a fresh `const.i32 -1`. `H`'s original values and terminator move to a new block; `H` itself tests `route`: -1 goes to the moved body, any routed state `k` goes to the next hop of route `k`. Normal entries into a preheader pass `route = -1`.
5. **Hops.** `S_k` jumps to `P_{H1}` with `route = k`. From `H_i` the route goes to `P_{H(i+1)}` with `route = k`, and from the innermost passed header to `T_k` (or, for the shortcut, to `P_{Hn}` with the join's jump args, constants copied into the hop block). The args for a header's params are the param value itself when it is live at the resume point (`rp.live`), and a zero value otherwise; `repair` then replaces each such use by the reaching definition. A continuation param fed by `S_k`'s call results gets one extra repair variable whose definition in `S_k` is the result.
6. **Repair** runs after H3, unchanged except for those extra variables. Frames, frame layout, states, `mode.check`/`mode.set` and the unwinding exits do not change.
7. **Invariant (H3's test):** after `resume.LowerContext` with `Loops` on, a function that was reducible stays reducible (`analysis.Loops(f).Irreducible` is false), and no state block's successor lies inside a loop.

**H4 peepholes:** P5b-7, in `codegen/peephole.go`, behind `codegen.Options.Peephole`.

**Measurement:** H's last task runs `npm run bench:wasbas -- --runs 3` and records the IDE-Run vs Release line of the five kernels in its commit message (not in the docs; K3 reports). No ratio is gated (P5-4).

### 17.7 Part J contract

- **Device.** `ui/js/wasbas/runtime/gfx-webgl.js` is a classic script, DOM-free at load time. `R.createWebGLDevice(canvas)` returns an object with the same 18 methods and semantics as `R.createCanvasDevice` (`gfx2d.js`), or null when `getContext('webgl2', {alpha: false, antialias: false, premultipliedAlpha: true, preserveDrawingBuffer: false})` fails. `R.createGfxDevice(canvas, mode)` with `mode` `'auto' | 'webgl2' | '2d'` returns `{device, kind, canvas}`; on fallback it replaces the canvas element with a fresh one (a canvas that has a WebGL context cannot give a 2D context).
- **Drawing.** A persistent multisampled framebuffer (renderbuffer, the logical canvas size) is the back buffer. Sprites and images are batched per (texture, blend); alpha and camera are baked into the vertices, so they never split a batch. Shapes become triangles. Every non-sprite op after a sprite run flushes, so program order holds. Text uses a Canvas2D glyph texture cache keyed by (string, size, colour) through `OffscreenCanvas` or a detached canvas. `present()` resolves the back buffer to the canvas with `blitFramebuffer` (`NEAREST`). `clear` ignores alpha, blend and camera, as the 2D device does.
- **Blend (premultiplied source):** source-over `ONE, ONE_MINUS_SRC_ALPHA`; lighter `ONE, ONE`; multiply `DST_COLOR, ONE_MINUS_SRC_ALPHA` (exact, because the back buffer is opaque).
- **Images** are uploaded from the `Int32Array` mirrors (`upload`); the mirror stays the source of truth. `decodeImage` reuses the 2D helper.
- **Context loss:** on `webglcontextrestored` the device rebuilds programs, buffers and textures from the mirrors; the screen is lost until the next draws. No mid-run device swap.
- **Runner.** The device is created at the old `createCanvasDevice` call, before the pointer listeners are bound. The mode comes from a runner init option `gfx` (default `'auto'`) that a test can set without an inline script (CSP); J2 chooses the exact channel after reading `runner.js` and the page that starts it. The runner reports the chosen kind where a rod test can read it (for example a `data-gfx` attribute on the canvas). The QB screen does not change.
- **Lists.** `gfx-webgl.js` joins the server script list after `gfx2d.js`, `RUNTIME_FILES` in `node-host.mjs`, and every export or bundle list that names `gfx2d.js` (J2 greps for it).
- **Sprite harness** (out of repo, `C:/disposable/wasbas/p5b/gfx-bench/`): a page that loads the runtime files, runs `testdata/bench/sprites.bas` built for Release with the WebGL2 device, and prints the median frame time over 300 frames. The coordinator opens it in the built-in browser pane.

### 17.8 Part K contract

- **K1** (★): in `opt/strbuild.go`, a chain operand that is `rt_str_mid3(s, start, len)` becomes one builder call `rt_sb_add_slice(b, s, start, len)` (new in `rtlib/strbuild.go`) with the same checks in the same order and the same error numbers as `rt_str_mid3` followed by `rt_sb_add`. `Asc(Mid$(s, k, 1))` becomes `rt_str_code_at(s, k)` with the errors of the pair (5 for `k < 1`, and 5 from `Asc` on the empty result when `k > Len(s)`); K1 chooses whether this lives in lowering or in `strbuild`, and says why. Error lines and stmt operands do not change.
- **K2:** `sievefn.bas` is the module sieve moved into a `Function`, with a JS reference with the same checksum; `bench.mjs` gains the kernel and its fill keys.
- **K3:** the final §17 report:
  - a fresh `node scripts/wasbas/bench.mjs --go --json C:/disposable/wasbas/p5b/bench-p5b.json --fill documentation/wasbas.md` on the final HEAD;
  - `### Targets (spec §17)` gains rows for spec §17 "numeric kernels Release ≤ 1.0× JS" and "goal ≤ 0.8× for integer-heavy kernels", the sprite row (P5b-9), and refreshed compile numbers; rows b, c, d and d (goal) are re-judged; causes are written by hand after the fill (§10 rule);
  - a new `### Evaluations (P5b)` subsection: SIMD128 and JS String Builtins (P5b-9), packed arrays, `sra`, the resume-loop fix and the WebGL2 device, each in two or three sentences;
  - `### Not measured yet` keeps only what is still open, and export sizes (P9);
  - the handbook chapter update and rebuild (P5b-9); `go test ./internal/wasbas/manual -count=1` must pass afterwards.

### 17.9 Tests (P5-3, lean)

| Task | Minimal tests it adds (and no more) |
|---|---|
| F1 | `registry_test.go` pins (names, `sra` row); `main_test.go`: `passes` prints 18 lines, `--passes bogus` exits 2 with the new text, `build --passes -packed,-resumeloops,-peephole` builds; `options_test.go`: `BuildWith` with all three `&false` builds |
| F2 | one `ir` test (verifier accepts `Pack` on `HData`/I32 and rejects it elsewhere; printer form); one codegen test (`Dim a(3) As Byte` reads use `array.get_u`, `SByte` uses `array.get_s`, no plain `array.get` on a packed type); the three conformance programs of recon F §3.4 |
| G1 | `sra_test.go`: (1) a local TYPE web disappears and the interpreter result is unchanged; (2) an escaping object (call, global, `data.set`) is left alone; (3) a diamond of two `struct.new` into one param becomes field params. Two conformance programs (recon G §4) |
| H1 | `remat_test.go`: a constant used after a `Sleep` gets no frame slot |
| H2 | `wrap_test.go`: in an IDE-Run L2 loop function the slow block jumps to a wrapper that jumps to the header, and the header's natural loop has no `call.host` |
| H3 | `route_test.go`: the invariant of §17.6 item 7 on the bench programs and on two hand-written functions (nested loops with `Sleep 0` in the inner loop; a `For` loop that calls a suspending Sub); an irreducible QB `GOTO` function is left as before. Two conformance programs: `resume_loops_nested` (an outer-loop value used in the inner loop after a suspend; an error after a resume reports its line) and `resume_loops_qb` (QB `DEFINT` loops with `SLEEP 0` and `GOSUB`) |
| H4 | `peephole_test.go`: a loop function has no `local.get x; local.set x` edge copy and no `i32` negation right before `if`/`br_if`; with `Peephole` off the old bytes come back |
| J1 | Node fake-GL tests in `test-runner-unit.mjs`: 10,000 sprites of one texture and blend give one draw (or a few chunked draws); a `Rect` between two sprite runs flushes in program order; `SetAlpha`/`Camera` changes do not split a batch; `getContext('webgl2')` returning null gives the 2D device with `kind` `'2d'` |
| J2 | one rod test with SwiftShader (`use-angle=swiftshader`, `enable-unsafe-swiftshader`, as in `ui/webgl_smoke_browser_test.go`): the P3 graphics smoke program once with `webgl2` and once with `2d`; each run reports its kind and passes the existing colour counts. It is skipped unless the existing browser-test switch is set |
| K1 | `strbuild_test.go`: the strings kernel loop calls `rt_sb_add_slice` and no `rt_str_mid3`; one conformance program `opt_strbuild_slice` (a `Mid$` chain with start 0 raises 5 at its line; `Asc(Mid$(s, Len(s) + 1, 1))` raises 5 at its line) |
| K2 | `TestBenchPrograms` covers the kernel; `npm run bench:wasbas -- --runs 1` checksums equal JS |
| K3 | the fill check of §10; `go test ./internal/wasbas/manual -count=1` |

**After each batch:** §11's after-batch commands. **After batches 9 and 10:** also `WASBAS_PASS_DIFF=1 go test ./internal/wasbas/conformance -run '(?i)(TestPassDifferential)' -count=1`.

### 17.10 Batches

| Batch | Tasks | Needs |
|---|---|---|
| 8 ★ | F1, F2 | main after the plan commit |
| 9 ★ | G1 | batch 8 |
| 10 ★ | H1, H2, H3, H4 (in this order) | batch 9 |
| 11 | J1, J2 | batch 10 (order only) |
| 12 ★ | K1, K2, K3 (in this order) | batch 11 (closes P5) |

One combined review per ★ batch (reader-agent), and for batch 11 one security-agent pass over the runner change (CSP, script list).

### 17.11 Brief changes for the P5b writers

§15 applies with these changes:
- The header is `# WasBas P5b — Part X: <name>`.
- Inputs: this §17 first, then `C:/disposable/wasbas/p5b/recon/<x>.md` for your part, then the real code at the current `main`.
- Plan files and waves:

| Part | Plan file | Wave | Reads first |
|---|---|---|---|
| F | `2026-12-11-wasbas-p5b-f-packed.md` | 1 | §17 |
| J | `2026-12-11-wasbas-p5b-j-webgl.md` | 1 | §17 |
| K | `2026-12-11-wasbas-p5b-k-report.md` | 1 | §17 |
| G | `2026-12-11-wasbas-p5b-g-sra.md` | 2 | F (F1's `opt/sra.go` stub, `opt.go` and `registry.go`) |
| H | `2026-12-11-wasbas-p5b-h-resume-loops.md` | 2 | F (F1's `resume.Options.Loops`, `codegen.Options.Peephole`, F2's `select.go` edit) |

- Nobody writes a `## Contract for later parts` section; §17 is the contract. F's plan must implement §17.1 P5b-1 to P5b-3 with exactly the names and strings given there.
- K writes the report text with `[[MEASURED:…]]` tokens for every number and leaves the met/missed and cause cells to a Generate step (§10 rule).
