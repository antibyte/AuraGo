# WasBas codegen round 2: implementation plan

Paths are under `internal/wasbas/` unless noted. Line numbers refer to the base commit 9d90e8d96. Everything comes from reading the code and the IR dumps of the probe kernels. The plan was written before any code changed.

## Where the design spec is wrong

- **L2, Do While:** the gap has a different cause. `compare` wraps every comparison in `OpNeg` (lower/expr.go:215), and `rels`
  (opt/range.go:444-492) has no `OpNeg` case. So no `If` or `Do While` condition gives `range` any fact. Proof: the sumloop dump keeps its
  check although the bound is constant.
- **L2, `i <= UBound(a)` with unknown lower bound:** not provable, because ub may be 2147483647. `TestRangeKeepsWrappingLoop`
  (opt/range_test.go:107) pins this for `For` too.
- **T4:** `rt_str_eq` already exists (rtlib/strings.go:7), but lowering never uses it.
- **T3:** the `Asc(Mid$(w,k,1))` part is done (`sbCodeAt`, opt/strbuild.go:367).
- **T5:** the single allocation is done.
- **L1:** null array refs do exist, in catchable modules only.
- **T2, R2:** left out (coordinator's decision).

New rows in `Passes` (opt/registry.go:33) go at the end. `TestPassDifferential` runs each `Passes[4:]` row alone on `BaseOptions`
(conformance/run_test.go:113), so a pass must work without `promote` or `inline` and with `InlineBudget` 0. Update opt/registry_test.go:61.

## Package T

**T1 Prune and promote again. Correct, cause confirmed.**
- `markOutside` counts uncalled functions (analysis/effects.go:163), and `inline` never removes any (opt/inline.go:44-46).
- Move `pruneUnreachable` (resume/callgraph.go:30-62) to `analysis` and export it. Roots stay Entry, QBFlush and ParRoot. Call it at the end
  of `inline` and return `changed || pruned`. Skip it when `m.Entry` is nil.
- Append a second `promote` entry to `early` (opt/opt.go:161).
- Real removal is safe: resume does the same later, calls are never indirect (resume/callgraph.go:8-11), and the function renumbers `Index`,
  which ir/verify.go:201 checks.
- Who else touches a module variable:
  - Threads: `$par_root` runs the same prologue (lower/threads.go:356), so ref globals stay unpromoted. Correct, but no gain there.
  - GOSUB, On Error: plain edges (opt/promote.go:33).
  - Resumed frames: created after opt.
  - QBFlush: counted.
  - IDE watch: none; `DebugMap` has no variables (codegen/debugmap.go:13).
  - Host exports: no user globals (codegen/codegen.go:237-250).
- Catchable programs gain nothing: `inlineExcTest` (opt/inline.go:175) refuses their calls.
- Tests: Sub called twice plus an uncalled Sub; QB program with QBFlush; `Parallel For` reading the variable; error line inside the inlined
  append. Files: opt/promote_test.go, opt/inline_test.go. Tests that look up an inlined function by name need `Inline=false`.

**T4 String equality. In lowering.**
- `compare` (lower/expr.go:207) is the only user of `rt_str_cmp`. It serves `=`, `<>`, `<`, Select Case (`caseTest`, lower/control.go:113), Map
  keys (`eqValue`, lower/intrinsics.go:152) and QB. Option Compare does not exist in the Go code.
- For `OpEq`: `neg(rt_str_eq(a,b))`. For `OpNe`: `neg(eq(rt_str_eq, 0))`. Against constant `""`: compare `OpDataLen` with 0.
- Add an `OpRefEq` fast path to `buildEq`. Ordering keeps `rt_str_cmp`.
- Tests: same reference; equal length with different last unit; `""` on either side; lone surrogate. Files: rtlib/rtlib_test.go,
  str_compare.bas, ctl_select_string.bas.

**T3 One-character strings. Correct; only the comparisons are new.**
- Ceiling first: `v_midcmp` against `v_asccmp`.
- New pass `strchar` (opt/strchar.go) between the first `promote` and `inline`: module variables are SSA by then, and compares are still calls.
- Match `$rt_str_mid3(w,k,1,st)` whose uses are all one of:
  - `$rt_str_eq` or `$rt_str_cmp` against a `ConstStr` of length <= 1 or another match,
  - `OpDataLen`,
  - `$rt_str_asc`.

  Any other use (block argument, user call, store) rejects.
- Produce `$rt_str_code_or(w,k,st)`: error 5 for k < 1, -1 for k > Len(w), else the code unit. Eq becomes `OpEq code, c`, with -1 for `""`. For
  `cmp`, rewrite its users `op(r,0)` to `op(code,c)`; -1 keeps every ordering right. Len becomes `code >= 0`. Leave a value that also feeds
  `Asc` to `sbCodeAt`.
- Switch off through `sbCatchable` (opt/strbuild.go:316): functions required after lowering's unwind would raise fatally.
- Reuse `sbIsCall` and `rtlib.Require`.
- Tests: k = 0 (error 5, same line); k = Len+1 equals `""`; `<` against a constant; value also stored in a variable that is used
  elsewhere (no rewrite). Files: opt/strbuild_test.go, str_mid.bas.

**T5 32-bit `Str$`.**
- `rt_str_i32` only extends and calls `rt_str_i64` (rtlib/strconv.go:6).
- Give it a real i32 body; `rt_str_i64` branches to it when `extend(wrap x) == x`.
- Replace `rem.s` by `v - q*10`, which saves one division per digit. Keep the negative accumulator.
- Tests: -2147483648, 2147483648, 0, -1.

## Package L

**L0.** matmul's `$main` has no checks left. Useful kernels: heapsort (`SiftDown`), life (`StepLife`), blur, particles, sumloop, select.

**L2a Conditions. Do this first; a few lines.**
- In `rels` (opt/range.go:448):
  - `OpNeg`: recurse with the same truth (x != 0 exactly when -x != 0, also when wrapping).
  - `OpNe x,0`: recurse with the same truth; `OpEq x,0`: inverted.
  - `OpNot x`: inverted, only if x's interval lies in [-1,0].
- `header`, `induction` and `bounded` then handle Do While unchanged.
- Tests: Do While with constant bound; `If i >= 0 And i < n`; Not; a negated Integer that is not Boolean.

**L1 Header loads. Idea right.**
- Array header refs are not null everywhere lowering reads their fields:
  - globals and Shared/static members (`mainPrologue`, lower/lower.go:384), also before Dim
  - unset locals (`keyZero`, lower/closures.go:340)
  - TYPE fields (lower/structs.go:39), CLASS fields (lower/classes.go:67), elements (lower/arrays.go:68)
  - Nothing to array (lower/refs.go:71), codec results and thread arguments (lower/codec.go:248)
  - ReDim and Erase change the header in place (lower/arrays.go:153-226).
- Resume's zero values never reach a field read: the dispatch runs before old entry code (resume/rewrite.go:318), and opt refuses L2 modules
  (opt/opt.go:147).
- **Exception:** in catchable modules a throwing callee returns a null ref, until the `$wb_exc` test (lower/unwind.go:113-200).
- Change `analysis.NonNull` (analysis/effects.go:378): `HArray` refs from entry params, `GlobalGet`, `StructGet`, `DataGet`;
  `OpCall`/`OpExtract` only without `$wb_exc` (pass a flag); field 0 of an `HArray`. Not `HData` in general, because the GOSUB stack can be null.
- Callers: opt/licm.go:136, opt/range.go:1046. `licmWritten` still blocks loops with ReDim or Erase.
- The `GlobalGet` that promote inserts at the top of `$main` (opt/promote.go:61) can be null, but the prologue sets the global before any use.
- Tests: ReDim in the loop; callee that ReDims; Sub run before Dim (error 9, same line); array result in a Try. Files: opt/licm_test.go,
  analysis/analysis_test.go, opt_licm_call_writes.bas.

**L2b `rt_arr_dim`.**
- Today only an interval (opt/range.go:970). It computes in i64 (rtlib/arrays.go:11), so the result is exactly ub-lb+1.
- In `linAt` (:688), add `lin(ub) - lin(lb) + 1` for the call. Forms are congruent mod 2^32, and `form` (:719) uses one only when its interval
  fits, so nothing assumes no-wrap.
- That is not enough for `For i = 0 To n-1`: `prove` uses one fact, and `n-1` must fit. After the call, `refine` ub to [lb-1, lb+MaxLen-1]; if
  `lin(ub)` is n+k, refine n as well.
- **Refine only in non-catchable modules:** the handler is dominated by the call, and there the bound does not hold.
- Tests: `Dim a(n-1)` with loop to n-1; loop to n (check stays); lb = 1; Dim failing inside Try.

**L2c Reset counter. Optional; only `select` gains.** In `header` (:209), resolve the latch arg through in-loop join params to outside values or
p+step with p+step < n on that edge. Base is the hull of start, resets and n-1. Needs L2a. Tests: reset to a negative value; step 2.

**Rank-1 length = data length:** true in all constructors (lower/arrays.go:57-168, lower/literals.go:38, lower/codec.go:268), but useless for
`range`. Only L3 needs it.

**L3 V8-mergeable check.** At codegen/select.go:212, for rank 1 compare against `array.len` of the data ref with `i32.lt_u; i32.eqz`. Whether V8
merges it is unconfirmed; try one kernel before building.

**L5 Store-to-load.** Small: in `effect` (opt/gvn.go:287) add `OpDataSet` under the `OpDataGet` key; skip `HString` and `Pack != NarrowI32`. No such
pair was seen in the heapsort, life, matmul or sumloop IR dumps, so expect little. Build last.

**L4.** Not unless L0 shows a gain.

## Package C

- **C1:** `selectStmt` (lower/control.go:83), constant items only; `TermSwitch` exists. `x - min` may wrap: out of range goes to default.
- **C2:** codegen/select.go:482-545.
- **C3:** assign `Math.sin` etc. directly (core.js:941-946). Imports without recording or String pass unwrapped (core.js:542). `math_pow` stays
  `goPow`. Parallel workers: unconfirmed.
- **C4:** bit-exact only as `x*x`, `x*(x*x)`, `(x*x)*(x*x)`, which is what `buildPow` computes (rtlib/numbers.go:27). In `binary`
  (lower/expr.go:141).
- **C5:** `identity` (opt/constfold.go:107). Keep constants on the right: codegen/array_loops.go:109 matches that.

## Package R

**R1 Self-inlining. Feasible.**
- Depth limits: interpreter `MaxDepth` 10,000, then error 28 (interp/interp.go:115, interp/exec.go:357). Wasm: `RangeError` becomes 28 with line 0
  (runner.js:178-184, par.js:30, scripts/wasbas/node-host.mjs:95).
- No conformance case depends on depth: `qb_error_28_fatal.bas` is a constant `ERROR 28`, and interp/interp_test.go:309 uses a hand-built
  module. Step counts only fall. Counts from `--pgo-out` at level 1 would shrink for such functions.
- `insertEntryFuel` (resume/fuel.go:98) charges 1 per real entry of a recursive function. Every cycle still contains a real call, so a slice
  grows at most by the number of copies. Fuel is fixed at 1,000,000 (core.js:19). Weight 1 is fine.
- fib: one level covers 3 logical calls per entry, two levels 7. Fuel and mode tests fall by that factor.
- New module pass `selfinline` (opt/selfinline.go) right after `inline`, before the second `promote`. Off for Release.
- Conditions: `FuncUser`, only direct self-recursion, not `never`, no `$wb_exc` global, body <= 30 values without StmtMarks, total <= 200
  (tune).
- Method: copy f into a detached `ir.Func` g0 with `inlineCopy`; set `call.Func = g0`; call `inlineSite`. Without the snapshot, `inlineSite`
  loops over blocks it is adding (opt/inline.go:229-243). Copied calls still target f. Go breadth-first until the cap.
- Tests: error line in an inner level; ByRef parameter; chaos suspend in a copy; linear recursion 10,000 deep in an IDE build under node (frame
  size per level is unconfirmed). Files: proc_recursion_fib.bas, proc_hanoi.bas, resume/chaos_test.go.

## Conflicts

| File | Packages |
|---|---|
| opt/opt.go (`early`), opt/registry.go | T1, T3, R1 |
| opt/inline.go | T1 (prune call); R1 uses its own file |
| lower/expr.go | T4 `compare`, C4 `binary` |
| codegen/select.go | C2, L3 |
| resume/callgraph.go | T1 only |
| analysis/effects.go, opt/range.go, opt/gvn.go | L only |
| lower/control.go, opt/constfold.go, core.js | C only |
| documentation/wasbas.md | nobody; written after the merge |

Final `early` order: `promote`, `strchar`, `inline` (with prune), `selfinline`, `promote`.
