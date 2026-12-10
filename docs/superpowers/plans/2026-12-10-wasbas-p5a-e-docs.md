# WasBas P5a — Part E: measurements and docs

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Measure P5a and report the results in `documentation/wasbas.md`. This covers Part 0 §2 exit 5 and the second half of exit 6, plus §9 and §10. The § Profiles table gets the new pass sets and fuel handling. A new § Performance at the end of the file holds four things: the benchmark table, the eight targets (met or missed, with a cause for each miss), the compile times, and what is not measured yet. Every number comes from `bench.mjs --fill`; no number is typed by hand.

**Architecture:** E1 is a single docs task.
- **Tokens.** Step 2 writes the text with `[[MEASURED:<key>]]` tokens. It uses only keys from `FILL_KEYS` in `scripts/wasbas/bench.mjs` (Part 0 §9).
- **Markers.** The Met and Cause cells get `[[RESULT:<row>]]` and `[[CAUSE:<row>]]` markers.
- **Generate step 1** runs the full bench with `--go`. It writes `C:/disposable/wasbas/p5/bench-p5a.json`, which is the P5b baseline, and fills the tokens. If any key is unknown or has no value, bench.mjs leaves the file unchanged and exits 1.
- **Generate step 2** replaces the markers by the §10 rule. The executor reads the JSON and the level 2 IR of the kernels first, and a CPU profile when a compile-time target is missed.

There are no code changes and no new tests.

**Tech Stack:**
- Markdown.
- Node ≥ 22: `scripts/wasbas/bench.mjs` from A2.
- Go 1.27.4: `wasbas-dev`, the compile benchmarks and `go tool pprof`.
- Git Bash.

**Files:**
- Modify `documentation/wasbas.md`:
  - § Profiles: the IR row, a new Fuel row and two short notes;
  - a new § Performance after § Interpreter throughput.
- Out of the repo, never committed:
  - `C:/disposable/wasbas/p5/bench-p5a.json`: the post-P5a numbers, and the P5b baseline;
  - `C:/disposable/wasbas/p5/e1/`: IR dumps and CPU profiles for the Cause cells.

---

## Part 0 change requests

**E-1: Additions to what § Performance reports (§10).**

*Proposed change to Part 0 §10:*
1. `### Not measured yet` gains two items:
   - "A sieve inside a Function (the second half of target b): the suite has no such kernel; only the module-level `sieve` is measured."
   - "Browsers: the suite runs in Node only, while spec §17 states the kernel targets for Chrome."
2. Row b of `### Targets` is judged on `mandelbrot` alone. Its Met cell reads `met (mandelbrot only)` when that value is within 1.05×.
3. Target d gets a second row, `d (goal)`, for the spec's 10% goal. This way every row has one verdict and one cause sentence.
4. Step 2 of E1 writes `[[RESULT:<row>]]` and `[[CAUSE:<row>]]` markers into the Met and Cause cells. The second Generate step replaces them, and the final check greps for them together with `[[MEASURED:`.
5. Two short notes below the § Profiles table explain the inline limits and the fuel counter, so that the new cells can be read on their own.

*Evidence:*
- Part 0 §2 exit 5 b names "the Function sieve". The §9 kernel list has only `sieve`, described as "module-level code on purpose".
- A2's `KERNELS` and `FILL_KEYS` (`C:/disposable/wasbas/p5/plans/a-bench.md:1096`, `:1105-1121`) have no key for a Function sieve, and `fillFile` rejects unknown keys (`a-bench.md:1461-1466`). Part 0 §15 forbids typed numbers.
- Spec §17 (`docs/superpowers/specs/2026-12-04-wasbas-design.md:818`) says "in Chrome"; bench.mjs runs in Node (§9).
- bench.mjs fills only `\[\[MEASURED:([^\]]*)\]\]` (`a-bench.md:1459`), so the RESULT and CAUSE markers pass through the fill untouched.

*Reason:*
- The page cannot show a Function sieve number without a new kernel. A new kernel would change A1/A2 files and the §9 kernel set after they have landed. Stating the gap is honest and costs nothing.
- Items 3 to 5 make the cells unambiguous and checkable by a grep.

---

### Task E1: Measurements, Profiles rows, § Performance

Batch 7. It needs batch 6 and closes P5a.

**Files:**
- Modify: `documentation/wasbas.md` (§ Profiles rows and notes; new § Performance at the end of the file)
- Test: none
- Out of the repo, never committed: `C:/disposable/wasbas/p5/bench-p5a.json`, `C:/disposable/wasbas/p5/e1/*`

**Minimal tests** (§11 E1): only the fill check of §10, which requires that no `[[MEASURED:` token is left. No new tests.

- [ ] **Step 1: Preflight (no impact step: docs only)**

This task edits only Markdown. It changes no Go or JS function, type or var, so the impact calls of Part 0 §12 do not apply.

```bash
git log --oneline -1 -- internal/wasbas/opt/unroll.go
```
Expected: one line, D5's commit (its subject names `unroll`). This shows that batch 6 has landed.

```bash
git grep -c "Lists the optimizer passes, their profiles and what they do" -- documentation/wasbas.md
```
Expected: `documentation/wasbas.md:1`. B3's Developer CLI row is in place (first half of exit 6).

```bash
git grep -n -E "\[\[(MEASURED|RESULT|CAUSE):" -- documentation/wasbas.md
```
Expected: no output (git grep exits 1).

```bash
git status --porcelain -- documentation/wasbas.md internal/wasbas cmd/wasbas-dev scripts/wasbas package.json
```
Expected: no output. The bench builds the working tree, so uncommitted WasBas changes would distort the numbers. If anything is listed, stop and report it.

```bash
node scripts/wasbas/bench.mjs --help
```
Expected: `usage: node scripts/wasbas/bench.mjs [--kernel NAME[,NAME…]] [--runs N] [--passes LIST] [--json FILE] [--go] [--fill FILE]`, exit 0.

Close other heavy work before Step 4 (Part 0 §9). Do not stop processes this task did not start. If other processes keep a CPU busy, report them next to the numbers.

- [ ] **Step 2: Write the Profiles rows and § Performance with tokens**

Edit: `documentation/wasbas.md`
Old:
```
| IR | L0, then resume | L1, then resume | L1, then resume |
| Fuel checks | yes | yes | no |
| Name section | yes | yes | no |
| Debug map | full P1 map | full P1 map | full P1 map |
| Semantics | identical | identical | identical |

### Runtime ABI v1 (P1)
```
New:
```
| IR | L0, then resume | L1 (all passes, inline ≤ 30), then resume | L1 (all passes, inline ≤ 60, single call ≤ 200), then resume |
| Fuel checks | yes | yes | no |
| Fuel | local counter, thinning | local counter, thinning | none |
| Name section | yes | yes | no |
| Debug map | full P1 map | full P1 map | full P1 map |
| Semantics | identical | identical | identical |

- **Passes.** `wasbas-dev passes` lists the optimizer passes and the profiles that run them. The inline limits count the IR values of the callee: IDE-Run inlines a callee of at most 30 values; Release inlines one of at most 60 values, or of at most 200 values when the module calls it from one place only. Recursive functions are never inlined. Debug runs no optimizer. At level 1, `wasbas-dev ir` and `run` use the Release set with `--profile release` and the IDE-Run set otherwise.
- **Fuel.** A function that checks fuel keeps the counter in a wasm local. It loads `$wb_fuel` on entry and after every call, and stores it back before every call and return. An innermost counted loop with a constant trip count of at most 256 and no calls has no fuel check of its own: the check of the enclosing loop, or one check after the loop, pays for its iterations (`fuelthin`, on by default).

### Runtime ABI v1 (P1)
```

Edit: `documentation/wasbas.md`
Old:
```
Re-measure with `go test ./internal/wasbas/interp/ -run '^$' -bench '^BenchmarkInterpLoop$' -benchtime 2s -count 1` (Part B, B14).
```
New:
```
Re-measure with `go test ./internal/wasbas/interp/ -run '^$' -bench '^BenchmarkInterpLoop$' -benchtime 2s -count 1` (Part B, B14).

## Performance

WasBas measures its speed with a benchmark suite that runs in Node and with two Go compile benchmarks. The numbers are measurements, not CI gates: no test fails on a time or a ratio. This section shows the state after P5a, which added the optimizer passes `promote`, `sccp`, `gvn`, `licm`, `range`, `strbuild`, `inline` and `unroll` (`wasbas-dev passes` lists them), the fuel counter in a local and fuel-check thinning. P5b continues with packed arrays, scalar replacement, wasm peepholes and the WebGL2 sprite batcher.

### Benchmarks

`npm run bench:wasbas -- --go` runs `scripts/wasbas/bench.mjs`:
- It builds every program in `internal/wasbas/testdata/bench` with `wasbas-dev build` in the Release, IDE-Run and Debug profiles.
- It runs each build in Node through `scripts/wasbas/node-host.mjs`, with a fuel refill of 1,000,000 for IDE-Run and Debug. Each time is the best of 5 runs after one warm-up.
- It times the JS reference of each kernel (`scripts/wasbas/bench/`, idiomatic hand-written JS) the same way in the same process. Every run must stop normally and print the checksum of the JS reference; otherwise the script exits 1.
- Other options: `--kernel NAME[,NAME…]`, `--runs N`, `--passes LIST`, `--json FILE` and `--fill FILE`. A run with `--passes default,-NAME` shows what one pass is worth.

Release / JS below 1.00x means that the Release build is faster than the JS reference. IDE-Run vs Release is the extra time of the IDE-Run build (fuel checks and resumable code) over the Release build. Debug / Release compares the Debug build, which runs no optimizer.

| Kernel | JS ms | Release ms | Release / JS | IDE-Run ms | IDE-Run vs Release | Debug / Release | Release size (B) |
|---|---|---|---|---|---|---|---|
| `nbody` | [[MEASURED:nbody.js_ms]] | [[MEASURED:nbody.release_ms]] | [[MEASURED:nbody.release_ratio]] | [[MEASURED:nbody.ide_ms]] | [[MEASURED:nbody.ide_overhead]] | [[MEASURED:nbody.debug_ratio]] | [[MEASURED:nbody.release_bytes]] |
| `mandelbrot` | [[MEASURED:mandelbrot.js_ms]] | [[MEASURED:mandelbrot.release_ms]] | [[MEASURED:mandelbrot.release_ratio]] | [[MEASURED:mandelbrot.ide_ms]] | [[MEASURED:mandelbrot.ide_overhead]] | [[MEASURED:mandelbrot.debug_ratio]] | [[MEASURED:mandelbrot.release_bytes]] |
| `spectralnorm` | [[MEASURED:spectralnorm.js_ms]] | [[MEASURED:spectralnorm.release_ms]] | [[MEASURED:spectralnorm.release_ratio]] | [[MEASURED:spectralnorm.ide_ms]] | [[MEASURED:spectralnorm.ide_overhead]] | [[MEASURED:spectralnorm.debug_ratio]] | [[MEASURED:spectralnorm.release_bytes]] |
| `fannkuch` | [[MEASURED:fannkuch.js_ms]] | [[MEASURED:fannkuch.release_ms]] | [[MEASURED:fannkuch.release_ratio]] | [[MEASURED:fannkuch.ide_ms]] | [[MEASURED:fannkuch.ide_overhead]] | [[MEASURED:fannkuch.debug_ratio]] | [[MEASURED:fannkuch.release_bytes]] |
| `sieve` | [[MEASURED:sieve.js_ms]] | [[MEASURED:sieve.release_ms]] | [[MEASURED:sieve.release_ratio]] | [[MEASURED:sieve.ide_ms]] | [[MEASURED:sieve.ide_overhead]] | [[MEASURED:sieve.debug_ratio]] | [[MEASURED:sieve.release_bytes]] |
| `strings` | [[MEASURED:strings.js_ms]] | [[MEASURED:strings.release_ms]] | [[MEASURED:strings.release_ratio]] | [[MEASURED:strings.ide_ms]] | [[MEASURED:strings.ide_overhead]] | [[MEASURED:strings.debug_ratio]] | [[MEASURED:strings.release_bytes]] |

What the kernels exercise:
- `nbody`: five bodies in a module-level array of a `TYPE Body`, used in Subs; Double arithmetic.
- `mandelbrot`: escape counts in a Function with Double locals.
- `spectralnorm`: Double arrays passed to Subs, with one call per matrix element.
- `fannkuch`: integer arrays, permutations and prefix flips.
- `sieve`: the sieve of Eratosthenes as module-level code, outside any Sub or Function.
- `strings`: an `s = s + x` loop in a Function, then `InStr`, `Mid$` and `Len` work.

Three more programs:
- Hello world (`hello.bas`, size only): Release [[MEASURED:hello.release_bytes]] B, IDE-Run [[MEASURED:hello.ide_bytes]] B.
- Sprites (`sprites.bas`): each frame draws every sprite with `DrawSprite` and ends with `Flip`. Release [[MEASURED:sprites.release_ms_per_frame]] ms, IDE-Run [[MEASURED:sprites.ide_ms_per_frame]] ms per frame. Node runs it headless, so no pixels are drawn; the time covers the program and the runtime's checks, not drawing. Its JS reference only gives the checksum and is not timed.
- Suspend and resume at call depth 5 (`suspend5.bas`, `Sleep 0` 20,000 times): IDE-Run [[MEASURED:suspend5.ide_us]] µs, Release [[MEASURED:suspend5.release_us]] µs per suspend and resume. The value is the time of the whole run divided by its yields, so it includes the loop and the Node host.

Machine: Node [[MEASURED:env.node]], [[MEASURED:env.cpu]], [[MEASURED:env.date]], commit [[MEASURED:env.commit]].

### Targets (spec §17)

The P5 plan sets these targets for P5a from spec §17; P5b reports the full §17 list. A target is met when the value printed here is within it. A miss names the dominant cost seen in the level 2 IR (`wasbas-dev ir --level 2`) or in a CPU profile. The interpreter target (at least 30M IR ops/s) is in § Interpreter throughput.

| # | Target | Measured | Met | Cause |
|---|---|---|---|---|
| a | `sieve` (module-level code): Release ≤ 1.10× JS | [[MEASURED:sieve.release_ratio]] | [[RESULT:a]] | [[CAUSE:a]] |
| b | `mandelbrot` and a sieve inside a Function: Release ≤ 1.05× JS | `mandelbrot` [[MEASURED:mandelbrot.release_ratio]]; the Function sieve is not measured | [[RESULT:b]] | [[CAUSE:b]] |
| c | `strings`: Release ≤ 3× JS | [[MEASURED:strings.release_ratio]] | [[RESULT:c]] | [[CAUSE:c]] |
| d | IDE-Run vs Release ≤ +25% on `nbody`, `mandelbrot`, `spectralnorm`, `fannkuch` and `sieve` | `nbody` [[MEASURED:nbody.ide_overhead]], `mandelbrot` [[MEASURED:mandelbrot.ide_overhead]], `spectralnorm` [[MEASURED:spectralnorm.ide_overhead]], `fannkuch` [[MEASURED:fannkuch.ide_overhead]], `sieve` [[MEASURED:sieve.ide_overhead]] | [[RESULT:d]] | [[CAUSE:d]] |
| d (goal) | The same five kernels ≤ +10% (the spec §17 goal) | as in row d | [[RESULT:d-goal]] | [[CAUSE:d-goal]] |
| e | Debug ≤ 10× Release on all six kernels | `nbody` [[MEASURED:nbody.debug_ratio]], `mandelbrot` [[MEASURED:mandelbrot.debug_ratio]], `spectralnorm` [[MEASURED:spectralnorm.debug_ratio]], `fannkuch` [[MEASURED:fannkuch.debug_ratio]], `sieve` [[MEASURED:sieve.debug_ratio]], `strings` [[MEASURED:strings.debug_ratio]] | [[RESULT:e]] | [[CAUSE:e]] |
| f | Hello world: Release ≤ 4 KB (4,096 B) | [[MEASURED:hello.release_bytes]] B | [[RESULT:f]] | [[CAUSE:f]] |
| g | 10k-line program, Go benchmarks in process: Check ≤ 150 ms and Release build ≤ 1.5 s | Check [[MEASURED:go.check10k_ms]] ms, Release build [[MEASURED:go.build10k_release_ms]] ms | [[RESULT:g]] | [[CAUSE:g]] |
| h | Suspend and resume at call depth 5 ≤ 20 µs | IDE-Run [[MEASURED:suspend5.ide_us]] µs, Release [[MEASURED:suspend5.release_us]] µs | [[RESULT:h]] | [[CAUSE:h]] |

### Compile time

`go test ./internal/wasbas/compiler -run '^$' -bench '^(BenchmarkCheck10k|BenchmarkBuildRelease10k)$' -benchtime 5x -count 1` is what `--go` runs. Both benchmarks compile a generated program of about 10,000 lines in the Go process, so process start is not included. The generator `gen10k` (`internal/wasbas/compiler/bench_test.go`) writes 500 functions with `For`, `If`, `Select Case` and string work, and 500 calls from the main program.
- `Check` (front end, diagnostics and symbol index): [[MEASURED:go.check10k_ms]] ms.
- Release build (every stage, wasm validation included): [[MEASURED:go.build10k_release_ms]] ms.

### Not measured yet

- **WebGL2 sprites.** The spec §17 target of 10,000 batched sprites at 60 fps needs the WebGL2 sprite batcher of P5b. The Sprite Swarm note under Graphics, input and sound still applies.
- **SIMD128 and JS String Builtins.** P5b measures both and decides whether WasBas uses them.
- **Export sizes.** The single-HTML console export (spec target 60 KB) and the 2D game skeleton (200 KB without assets) come with the export in P9.
- **A sieve inside a Function** (the second half of target b). The suite has no such kernel; only the module-level `sieve` is measured.
- **Browsers.** The suite runs in Node only, while spec §17 states the kernel targets for Chrome.
```

- [ ] **Step 3: Count the tokens before the fill (expected to be present)**

```bash
grep -o "\[\[MEASURED:" documentation/wasbas.md | wc -l
```
Expected: `73`. The count breaks down as follows:
- § Benchmarks: 52 (42 in the table, 2 hello, 2 sprites, 2 suspend5, 4 on the machine line);
- § Targets: 19;
- § Compile time: 2.

Together they use all 54 keys of `FILL_KEYS`.

```bash
grep -oE "\[\[(RESULT|CAUSE):" documentation/wasbas.md | wc -l
```
Expected: `18`, two for each of the 9 target rows.

- [ ] **Step 4: Generate the numbers (full bench and fill)**

This is the only run whose numbers go into the docs (Part 0 §9). It takes a few minutes.

```bash
node scripts/wasbas/bench.mjs --go --json C:/disposable/wasbas/p5/bench-p5a.json --fill documentation/wasbas.md
```
Expected: exit 0. Stdout shows, in this order:
- the header `wasbas bench: node v… (V8 …), runs 5, passes (profile defaults)`;
- the table with six kernel rows;
- the `hello:`, `suspend5:`, `sprites:` and `go:` lines;
- `bench: wrote C:\disposable\wasbas\p5\bench-p5a.json`;
- `bench: filled 73 token(s) in C:\Users\Andi\Documents\repo\AuraGo\documentation\wasbas.md` (in a scratch worktree, the scratch path);
- `wasbas bench: OK`.

On exit 1 (a `FAIL` line, or `FAIL --fill: …` followed by `… is unchanged`):
- stop and report the output;
- never type numbers by hand, and do not commit.

If the run succeeded but the machine was busy, report that. The coordinator decides whether to re-run.

Review checklist (put it in the report; nothing here is a gate):
- [ ] `bench-p5a.json` has `version` 1, `passes` `""`, `runs` 5, six `kernels`, and `sprites`, `hello`, `suspend5` and `go`.
- [ ] Every kernel `checksum` equals the one in `C:/disposable/wasbas/p5/bench-baseline.json` (A2's run). The optimizer must not change any printed result. A kernel the coordinator resized after A2 is the only allowed exception.
- [ ] Put a before/after table in the report, built from `bench-baseline.json` and `bench-p5a.json`:
  - per kernel: release/js, ide/release and debug/release;
  - also hello release bytes, suspend5 µs and both `go` values.

  This table is for the report only, not for the docs.
- [ ] `env.commit` on the machine line is the HEAD the bench measured: the last P5a code commit.

- [ ] **Step 5: Check the fill**

```bash
git grep -n "\[\[MEASURED:" -- documentation/wasbas.md
```
Expected: no output (git grep exits 1). This is the §10 fill check.

```bash
grep -oE "\[\[(RESULT|CAUSE):" documentation/wasbas.md | wc -l
```
Expected: `18` (the fill leaves the markers alone).

```bash
grep -c "^Machine: Node v" documentation/wasbas.md
```
Expected: `1`.

- [ ] **Step 6: Generate the Met and Cause cells of § Targets**

The table is the one Step 2 wrote. Replace each of the 18 markers in `documentation/wasbas.md` with the Edit tool. Change nothing else in the rows, and leave the filled numbers alone.

**Verdict rule** (Part 0 §10): judge every row on the values as printed in its Measured cell. The page then agrees with itself.

| Row | Compare | `met` when |
|---|---|---|
| a | `sieve` Release / JS | ≤ 1.10x |
| b | `mandelbrot` Release / JS | ≤ 1.05x; then write `met (mandelbrot only)` (CR E-1) |
| c | `strings` Release / JS | ≤ 3.00x |
| d | the five IDE-Run vs Release values | each ≤ +25% (negative values count as within) |
| d (goal) | the same five values | each ≤ +10% |
| e | the six Debug / Release values | each ≤ 10.00x |
| f | hello Release bytes | ≤ 4,096 |
| g | Check ms and Release build ms | Check ≤ 150.0 and Release build ≤ 1500.0 |
| h | IDE-Run µs and Release µs | each ≤ 20.0 |

**Cell text:**
- `[[RESULT:<row>]]` becomes exactly `met`, `missed`, or, in row b only, `met (mandelbrot only)`.
- `[[CAUSE:<row>]]` becomes `-` for a met row.
- For a missed row it becomes one sentence that ends with a period and names the dominant cost. Rows d, d (goal), e and h also name the kernels or builds that miss. Part 0 §10 gives the style: "fuel checks in the inner loop", "array.get bounds check kept: index not provably in range".
- When d (goal) misses for the same reason as d, its cause may be `As in row d.`
- A cause sentence adds no numbers, because every number in this section comes from `--fill`. It also contains no `|` and no line break.

**Finding the cause of a miss:**
1. **Read the JSON.** Open `C:/disposable/wasbas/p5/bench-p5a.json` and compare the raw times of the missed row, for example `ide_ms` against `release_ms`, or `debug_ms` against `release_ms`. This tells you which build is slow.
2. **Dump the level 2 IR** of every program in every profile, with the commands below. Always run them; they are cheap. Then read the IR for the missed row:
   - **Rows a, b and c:** the Release IR of the kernel.
   - **Rows d and d (goal):** the IDE-Run IR next to the Release IR. Note what the IDE-Run loop has in addition.
   - **Row e:** the Debug IR, which is L0 plus resume, next to the Release IR. Note what the optimizer removes in Release.
   - **Row h:** `suspend5` in IDE-Run and Release.
   - **Row f:** `hello` in Release.

   In the function that does the work (`$main` for `sieve`), find the inner loop: a block that a later block reaches back to with `jump` or `if`, and the blocks between them. Then name what is left in it: `fuel.dec`, `check.*` or `test.*` ops, `global.get`/`global.set`, `call` or `call.host` with the callee, `struct.get` or `data.len` of a length, `frame.save`/`frame.load`, `mode.check`.
3. **Optional single-pass run.** To see what one pass or the thinning is worth, run one kernel with it switched off, for example `node scripts/wasbas/bench.mjs --kernel fannkuch --passes default,-fuelthin --runs 3`. Do not pass `--json` or `--fill`; these numbers serve the cause only and never go into the docs (Part 0 §9).
4. **Row g only:** profile the missed benchmark with the CPU profile commands below.

```bash
mkdir -p C:/disposable/wasbas/p5/e1
go build -o C:/disposable/wasbas/p5/e1/wasbas-dev.exe ./cmd/wasbas-dev
for k in nbody mandelbrot spectralnorm fannkuch sieve strings hello suspend5; do
  for p in release ide debug; do
    C:/disposable/wasbas/p5/e1/wasbas-dev.exe ir --level 2 --profile $p internal/wasbas/testdata/bench/$k.bas > C:/disposable/wasbas/p5/e1/$k.$p.ir || echo "FAIL $k $p"
  done
done
ls C:/disposable/wasbas/p5/e1/*.ir | wc -l
```
Expected: no `FAIL` line, then `24`.

Run this only when row g misses on Check:

```bash
go test ./internal/wasbas/compiler -run '^$' -bench '^BenchmarkCheck10k$' -benchtime 5x -count 1 -o C:/disposable/wasbas/p5/e1/compiler.test.exe -cpuprofile C:/disposable/wasbas/p5/e1/check10k.prof
go tool pprof -top -cum -nodecount 30 C:/disposable/wasbas/p5/e1/compiler.test.exe C:/disposable/wasbas/p5/e1/check10k.prof
```
Expected:
- the benchmark line, then `ok  aurago/internal/wasbas/compiler`;
- a table sorted by cumulative time. The first entries below `compiler.Check` show the stage that dominates (lexer, parser, sema or the symbol index).

No test binary is left in the repo, because `-o` puts it in `C:/disposable`.

Run this only when row g misses on the Release build:

```bash
go test ./internal/wasbas/compiler -run '^$' -bench '^BenchmarkBuildRelease10k$' -benchtime 5x -count 1 -o C:/disposable/wasbas/p5/e1/compiler.test.exe -cpuprofile C:/disposable/wasbas/p5/e1/build10k.prof
go tool pprof -top -cum -nodecount 30 C:/disposable/wasbas/p5/e1/compiler.test.exe C:/disposable/wasbas/p5/e1/build10k.prof
```
Expected:
- the benchmark line, then `ok  aurago/internal/wasbas/compiler`;
- a table sorted by cumulative time. The first entries below `compiler.Build` show the stage that dominates (front end, lowering, opt passes, resume, codegen or validation).

Review checklist (put it in the report):
- [ ] All 9 Met cells and all 9 Cause cells are written. Every met row has `-` as its cause.
- [ ] Each verdict follows the rule table for the printed values, so a reader can check every row from the page alone.
- [ ] For every missed row, the report gives the evidence: the IR lines and their function and profile, or the top pprof entries.
- [ ] No cause cell contains a number, a `|` or a line break.

- [ ] **Step 7: Final checks (markers gone, handbook untouched, page structure)**

```bash
git grep -n -E "\[\[(MEASURED|RESULT|CAUSE):" -- documentation/wasbas.md
```
Expected: no output (git grep exits 1). This closes exit 6: § Performance holds no `[[MEASURED:` token.

```bash
git status --porcelain -- documentation/wasbas.md documentation/wasbas-manual ui/wasbas-manual
```
Expected: exactly ` M documentation/wasbas.md`. The §10 handbook rule: no hashed handbook input changes. Do not run the handbook generator or any `--html-only` build in this task.

```bash
grep -E "^#{2,3} " documentation/wasbas.md | tail -6
```
Expected, as the last six headings:
```
### Interpreter throughput
## Performance
### Benchmarks
### Targets (spec §17)
### Compile time
### Not measured yet
```

```bash
node scripts/wasbas/feature-probe.mjs --check-doc documentation/wasbas.md
```
Expected: `documentation/wasbas.md: Node 24 row matches this engine`, exit 0. The new text adds no line that starts with `| Engine |` or `| Node `.

- [ ] **Step 8: Commit**

```bash
node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .
bash C:/disposable/wasbas/commit-paths.sh -m "docs(wasbas): P5a measurements, targets and profile rows" -- documentation/wasbas.md
```
Expected:
- detect-changes reports no changed symbol for this task, because it changed only Markdown. PARTIAL is expected because other sessions leave dirty files; note it in the report.
- The helper prints the new commit on `main` with one file, `documentation/wasbas.md`. There is no `documentation/wasbas-manual/` or `ui/wasbas-manual/` file in it (§10).
- `C:/disposable/…` files are never committed.

After this commit, P5a is complete. E1 changes only Markdown, so the after-batch checks of §11 from batch 6 still hold. Report the Targets table (exit 5 verdicts with their causes) and the before/after table of Step 4 to the coordinator.

## Self-review

- **Part 0 coverage:**
  - **§10 Profiles.** The IR row text and the new Fuel row match §10 word for word. The two notes below the table are CR E-1 item 5.
  - **§10 Performance.** The section is appended after § Interpreter throughput.
    - `### Benchmarks`: the six-kernel table with tokens; the sprites, hello and suspend lines; the machine line exactly as §10 gives it; the command `npm run bench:wasbas -- --go`.
    - `### Targets (spec §17)`: rows a to h of §2 exit 5, plus `d (goal)` (CR E-1 item 3).
    - `### Compile time`: the Go tokens and the command.
    - `### Not measured yet`: WebGL2 sprites, SIMD and JS String Builtins, export sizes (P9), plus the two CR E-1 items.
  - **§10 procedure.** The fill command is verbatim, the second Generate step gives the met/missed rule and the cause rule, the `git grep` check is in Steps 5 and 7, and the handbook non-touch check is in Steps 7 and 8.
  - **§9 tokens.** There are 73 tokens over all 54 `FILL_KEYS` keys (`a-bench.md:1105-1121`), with the §9 formats assumed by the rule table (`1.08x`, `+18%`, `4,096`, `150.0`).
  - **Process.** §11 E1 adds no tests. §12: one `docs` commit with one path. §13: batch 7. §3: E1 owns only `documentation/wasbas.md` and the out-of-repo JSON.
- **Placeholders.** The only markers are the `[[MEASURED:…]]` tokens (filled by bench.mjs in Step 4) and the `[[RESULT:…]]`/`[[CAUSE:…]]` markers (written in Step 6). Steps 5 and 7 check that none is left. The plan contains no measured number as a fact. The configuration constants in the text come from Part 0 §9 and §6.2: fuel 1,000,000, 20,000 `Sleep 0`, best of 5, the 256-trip limit, 500 functions.
- **Type and name consistency.** There is no code.
  - The CLI flags were checked against `cmd/wasbas-dev/check.go:117-150` (`ir --level/--profile`, profile passed at every level) and Part 0 §8.
  - The IR op names were checked against `internal/wasbas/ir/ops.go:144-178`, and the terminators (`jump`, `if`) against `ir/print.go:342-361`.
  - The `--check-doc` parsing was checked against `scripts/wasbas/feature-probe.mjs:56-81`.
- **Old texts.** Edit 1 is lines 48–54 of `documentation/wasbas.md`, and edit 2 is the end of line 404, both as at 2aae3648b. B3 (`b-infra.md:3414-3456`) edits only the Developer CLI rows (:29-33) and inserts after :42. No other P5a task edits the file. `apply-step.mjs` matches Old as a substring that must occur once; both do.
- **Goldens and commit line.** No golden is touched. The commit names `documentation/wasbas.md` only. There are no `File:` blocks, so the out-of-repo ordering rule does not apply.
