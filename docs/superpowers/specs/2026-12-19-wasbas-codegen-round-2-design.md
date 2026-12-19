# WasBas code generation, round 2 (design, 2026-12-19)

## Outcome

Built and kept, on base commit 9d90e8d96 (measured 2026-12-19; the numbers are in `documentation/wasbas.md`, section "Code generation round 2"):

- T1 (promotion after pruning in `inline`), T3 (`strchar`), T4 (`rt_str_eq` for equality), L1 (array header hoisting), L2a (range facts from conditions), L2b (exact length of `rt_arr_dim`), C1 (jump table), C2 (overflow checks), C3 (math built-ins), C4 (`x ^ 2`, `x ^ 3`, `x ^ 4`), R1 (`selfinline`, Release only).
- Added during the work, not in this design: a hot/resume split for small recursive functions (`resume/hotsplit.go`).

Tried and not kept, because nothing measurable was gained: C5 (algebraic identities), T5 (32-bit `Str$`), R1 in IDE-Run, a fuel counter without a cached local, and an L3 bounds check written for V8 to merge.

Not built: T2 (companion builder for module strings), because of its risk. R2 was left out by decision.

Deviations from this design:

- Array parameter headers are hoisted only in Release (`HoistParams`). In IDE-Run the loaded values stay live across the fuel check of short loops, which measured up to 8% slower on heapsort.
- The hot/resume split is not limited to IDE-Run. It applies to any small loop-free recursive function that may suspend. Debug and IDE-Run give recursive functions an entry fuel check, so the split applies there. In Release only a function that really suspends is split.
- `strchar` covers comparisons with one-character values and `Len`. `Asc` is not part of it; `Asc(Mid$(s, k, 1))` stays with `strbuild` (`sbCodeAt`), as before.
- L2b refines the bounds only in programs without `Try` or `On Error`.
- The `Select Case` table accepts duplicate values, and the first case that names a value wins, as in the chain. Cases after the first `Is` item keep the chain.

Scope approved by the user on 2026-12-19: fix the measured weak spots in Release and IDE-Run. An optimization without a
measurable gain is removed again. Program behavior stays the same: printed output, error numbers, error lines and their order.

Base commit: 9d90e8d96. Existing suite: `npm run bench:wasbas`.

## Measured starting point (Release / JS, IDE / Release)

| Kernel | Release / JS | IDE / Release | Cause |
|---|---|---|---|
| strbuildmod | 72x | 1.0x | `s = s + x` on a module variable inside a Sub stays `global.get`, `rt_str_concat`, `global.set`: O(n²) copying |
| math | 1.6-1.9x | 1.0x | Sin and Cos go through JS wrapper functions |
| strscan | 1.25x | 1.2x | `Mid$(s,i,1) = "a"` allocates a string and runs a three-way compare loop |
| Str$(Integer) | 1.4x | - | two passes of 64-bit divisions |
| Map with string keys | 1.36x | - | key equality uses the three-way compare loop |
| fib, tak | 0.38x, 0.62x | 6.5x, 5.3x | per-call fuel and suspend code; the larger body also stops V8 from inlining |
| select | 0.52x | 1.2x | 16 dense integer cases are a chain of compares, no jump table |
| heapsort, sumloop, fannkuch | 1.02x, 0.95x, 0.79x | - | bounds checks and array header loads stay in loops |

## Package T: text

- T1 Promotion after inlining. `promote` runs once before `inline` and looks at every function, also at ones nobody calls any
  more. Run it again after `inline` and count only functions reachable from the entry (and the thread worker root). A module
  variable touched only by inlined Subs then becomes an SSA value, and `strbuild` sees the loop.
- T2 Builder for module strings. A module-level String variable with an append `g = g + x` in a function other than main, or in
  a loop, that T1 cannot promote gets a companion builder. Append: `rt_sb_add`. Read: materialize once and cache until the next
  append. Plain assignment: reset. One append plus one read must not cost more than about twice today's concat.
- T3 One-character strings. `t = Mid$(w, k, 1)` whose uses are all comparisons with constants of at most one character (or with
  another such value), `Asc`, or `Len`, becomes a code unit: `rt_str_code_or(w, k, stmt)` raises error 5 for k < 1 and returns -1 for
  k > Len(w), because `Mid$` returns "" there. This has to happen before `inline` expands the compare function.
- T4 String equality (`=`, `<>`, Map keys, Select Case on strings): reference equality, then length, then units with early exit. Only
  ordering comparisons keep the three-way compare.
- T5 `Str$` of an Integer (and of a Long that fits 32 bits): 32-bit arithmetic, single allocation.

## Package L: loops

- L0 Measure the ceiling first: the same kernel with parameter arrays and with constant-size local arrays, whose checks the compiler
  already removes. Steps whose ceiling is below about 5% are not built.
- L1 Array header loads: lowering reads `lb`, `len` and `data` without a null check, so array references are never null by construction.
  If that invariant holds everywhere (parameters, globals, TYPE and class fields, resumed frames), `NonNull` may treat every array
  reference as not null, and LICM can hoist the header loads of parameters and globals.
- L2 Facts for `range`: `rt_arr_dim(lb, ub)` returns exactly `ub - lb + 1`; a rank-1 length equals the length of its data; a
  hand-written `Do While i <= UBound(a)` counter is bounded like a For variable; a counter with a reset
  (`i = i + 1: If i >= n Then i = 0`) is bounded by its guard.
- L3 Checks that remain: Wasm checks every `array.get` itself. Emit the BASIC check in the form V8 can merge with its own check
  (`index <u length of the same array`, rank 1), if a measurement shows that V8 does merge it.
- L4 Invariant checks in inner loops (the row check of `a(i, k)` in the k loop): peel or guard the loop only if L0 shows a gain that V8's own
  loop peeling does not already give.
- L5 Store-to-load forwarding for array elements in `gvn` (same data value, same index, unpacked element type).

## Package C: control flow, arithmetic, math

- C1 `Select Case` on an Integer with at least 4 constant, duplicate-free cases and a density of at least 50% becomes `switch` (br_table). The first
  matching case wins, as today. `Is`, `To` ranges that are small are expanded; other items keep the chain.
- C2 Overflow check of a 64-bit multiplication: if both operands fit in 32 bits there is no overflow and no division.
  Add and Sub with a constant operand: one comparison.
- C3 `Math.sin`, `cos`, `tan`, `atan`, `exp` and `log` are passed to the module as the built-in functions, not as wrappers; V8 then calls its
  C implementation without the JS call.
- C4 `x ^ 2`, `x ^ 3`, `x ^ 4` with a constant exponent become multiplications in lowering, for every profile and the interpreter alike.
- C5 Missing identities in `constfold`: constant on the left, `x * 0`, `x - x`, `x Xor x`, double negation, `wrap(extend x)`, `(x + c1) + c2` for wrapping
  integers without an overflow check. No float identity that changes NaN, infinity or signed zero.

## Package R: recursion in IDE-Run

- R1 Self-inlining: a small function that calls itself is copied into itself for a bounded number of levels and a bounded size. One
  entry fuel check then pays for several logical calls.
- R2 Cheaper suspend protocol per call, if R1 leaves IDE-Run above about 2x Release: one combined test instead of separate fuel and mode
  tests on the hot path.

## Rules for every package

- A new transformation is a named pass or belongs to an existing named pass, so that `--passes default,-NAME` switches it off.
- It works on scalar IR that the interpreter can run, or in codegen only.
- Catchable programs (`$wb_exc`), suspendable functions, threads (`ParRoot`), statement marks and the QB dialect are part of each test.
- Tests: one focused test per transformation, plus conformance cases for the edge cases named above. The differential run
  (interpreter L0 and L1 against Wasm) is the safety net.
- GitNexus `impact` before editing a symbol. HIGH or CRITICAL with callers only inside WasBas is recorded and allowed; anything else stops.

## Done when

- The probe table and the existing suite show the gains, and no kernel is more than 5% slower than before (outside noise).
- The 10k-line compile benchmarks stay within their targets (Check 150 ms, Release build 1.5 s).
- `go test ./internal/wasbas/... ./cmd/wasbas-dev`, `npm run test:wasbas` and the bench checksums are green.
- `documentation/wasbas.md` describes the passes and the new numbers.
