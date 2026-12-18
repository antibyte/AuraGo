# WasBas Threads Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add real parallel threads to WasBas: `Thread F(args)`, `Channel(Of T)` and `Parallel For`. They run as extra instances of the same module (Web Workers in the browser, in-process instances in Node and in the Go interpreter), with copy semantics and identical results on every host.

**Architecture:** The scheduler, channel broker and chunk logic live in a new BASIC prelude module `threads.bas`, which reaches the host only through `__Par*` intrinsics. Lowering generates a per-type copy codec, start functions, a dispatcher and a worker root `$par_root`. The Go interpreter runs one goroutine per instance with a baton, and the JS `par.js` routes opaque String blobs between instances. Programs without threads compile byte-identically to today.

**Tech Stack:** Go (compiler, interpreter), BASIC prelude, JS runtime, Node harness.

Spec: `docs/superpowers/specs/2026-12-18-wasbas-threads-design.md`. Below it is called "spec §n".

---

## Execution rules

1. Roles: maker-agent implements, test-agent runs suites, reader-agent does ONE combined review per stage (Critical/Important only), security-agent reviews the runner/export/CSP task; the main session only coordinates.
2. GitNexus: before editing an existing function, class or method run impact (MCP `impact` or `node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs impact "<symbol>" --direction upstream --repo .`), each in its own call BEFORE the edit, and report the risk line verbatim. HIGH/CRITICAL whose real callers are all inside internal/wasbas, ui/js/wasbas or the WasBas server files: log it in the task report and continue; anything else: stop and report. UNKNOWN: confirm callers with a scoped Grep. Before every commit run detect-changes (`--scope all`); foreign dirty files of other sessions are expected and must not be committed.
3. Commits: only the task's own files, with `bash C:/disposable/wasbas/threads/commit-paths.sh -m "<subject>" -- <paths>` (temp index; other sessions commit in this checkout; docs/ is git-ignored and still committed this way). Never `git add -A`, never amend, never push.
4. Go: package-scoped commands only (`go test ./internal/wasbas/<pkg>/...`), never `go build ./...`; under load add `-p 1 -parallel 4`. Group -run patterns as `(?i)(a|b)`.
5. Tests: the plan's tests only; no extra property, stress or mutation suites.
6. Goldens: inspect printed IR before any `-update`; programs without threads must stay byte-identical (TestIRGoldens without -update is the proof).
7. Stop only processes you started, by PID.

`DETECT` below means `node ../../../.gitnexus/maintenance/AuraGo/graph/run.cjs detect-changes --scope all --repo .`. Run it from the repository root. `partial: true` or `truncated: true` means re-run.

---

## Gap findings (verified by reading code on 2026-12-18)

- **ON_DEMAND pinning.** `scripts/wasbas/test-runtime-unit.mjs:984` pins `RUNTIME_FILES` (the files node-host always loads), not `ON_DEMAND`. `par.js` is on demand, so that check stays unchanged. The runner builds its allowed set from `R.ON_DEMAND` (`runner.js:831-834`), so adding `ON_DEMAND.wb_par` is enough there. `scripts/test-wasbas.mjs:37` (BUDGET_FILES) must list `par`.
- **JS sync test.** `internal/wasbas/host/js_sync_test.go:26-43` requires every non-`wb` registry row to be a `(module, JSFile)` pair. It also requires the file to hold one `def('<name>', '<sig>'` line per row. So `par.js` must declare its rows with a local `def` helper (speech.js pattern, `speech.js:7`).
- **Strings in defineImport.** `defineImport` (`core.js:325-351`) only wraps for `s` signatures or tracing, and `host.readStr`/`writeStr` copy raw UTF-16 units with `fromCharCode`/`charCodeAt`. That is not lossy. **Deviation from spec §7 "raw":** `par.js` uses `R.defineImport` and adds `wb_par` to the trace exclusion at `core.js:330`. Blobs never enter the command log, and the def-line test holds.
- **Override enumeration.** There is no Overrides API. Use `types.Member.Slot` (`types/types.go:381`, the root of the override chain) and `types.ClassType.Impls` (`types.go:469`, interface member → implementing member). Iterate over `sema.Program.Classes`. Map members to bodies with `Program.Members[m].Proc/Get/Set` (`sema/info.go:229-231,358-363`).
- **For parsing.** `parseFor` (`parser/control.go:189-226`) parses `Next v` into `NextVar` and reports WB1015 on a mismatch. `ast.ForStmt` is at `ast/stmt.go:267-273`.
- **AST printing and cloning.** `ast.Fprint` skips zero fields (`ast/print.go:76`), so a new `Parallel bool` leaves the existing parse goldens unchanged. `ast.Clone` is reflection-based (`ast/clone.go`). `ast.Inspect` is a type switch (`ast/walk.go`), so new nodes need cases there.
- **Dim inference.** `dimVar` (`sema/decls.go:436-478`) calls `c.exprWant(v.Init, nil)` and then `inferVar` (`sema/literals.go:106`). Any class type works, so `Dim t = Thread F()` needs only an expression handler that returns the `Thread(Of R)` instance type.
- **Intrinsic trace.** There are four steps:
  1. The table `sema/prelude.go:229-243` holds the fixed arity and result type per intrinsic.
  2. `intrinsic()` (`:282-321`) type-checks the call. **Trap:** it reads `args[0]` unconditionally at `:289`, so zero-argument intrinsics need a guard.
  3. Sema records `Call{Kind: CallIntrinsic}`, and `lower/intrinsics.go:90-114` switches on the name.
  4. Lowering emits `fs.host("<module>.<name>", …)` (`lower/ssa.go:333-346`, via `host.Use`). Example: `lower/qb_intrinsics.go:38-41`.
- **Delivery of UI files.** `ui/js/desktop/apps/wasbas/*.js` are served as files through `ui/js/desktop/core/module-loader.js:33-34`. `scripts/build-ui-bundles.js` does not mention wasbas, so no generated bundle needs a refresh. `ui/lang/wasbas/*.json` are plain files, checked by `ui/desktop_wasbas_i18n_test.go`. That test requires:
  - a `wasbas.diag.<code>` key equal to the catalog template for every catalog code;
  - a `wasbas.rt.<n>` key for every runtime message;
  - all 16 locales to have the same keys and placeholders.
- **wasbas-dev.** `cmd/wasbas-dev/build.go:142` builds `interp.Options`. No `--cores` flag is needed, because `Options.Cores` 0 means 4.
- **Sema case files.** Each case is a `.bas` file with `' expect: WBxxxx @line:col` comments (`sema/expect_test.go:19-49`). A QB file starts with `'$DIALECT: QB` (`testdata/sema/qb_files.bas:1`). Errors must match exactly; warnings are compared only when expected.
- **Parse goldens.** Pairs `internal/wasbas/testdata/parse/<name>.bas/.ast`, run by `TestParseGoldens` (`parser/golden_test.go`) with `-update`.
- **Conformance corpus.** Case names need a prefix from `conformance.Prefixes` (`conformance/conformance.go:18`). Error expectations use the directive `' expect-error: <n> @ <line>`. A `.out` file is always required.
- **Handbook coverage.** `internal/wasbas/manual` TestCoverage runs with `"coverage": "complete"`. It requires a handbook entry for:
  - every diag code;
  - every runtime error in `manualdata.RuntimeErrors` (`manual/manualdata/manualdata.go:17`);
  - every public prelude class and its public or default-access members (`manual/run.go:444-470`; Protected and Private are skipped).

  So TestCoverage is **expected red from T1 until T16**.
- **Access rules.** Private class members are class-only and Protected adds derived classes (`sema/access.go:246-255`). Private module procedures are visible inside their module (`prelude/exceptions.bas:22`).

---

## File map

| File | Responsibility |
|---|---|
| `internal/wasbas/diag/catalog.go` | WB2601–WB2609 entries |
| `internal/wasbas/diag/runtime.go`, `diag/diag_test.go` | Runtime messages 80, 81 |
| `internal/wasbas/interp/interp.go` | `runtimeMessages` 80/81; `Options.Cores` |
| `internal/wasbas/manual/manualdata/manualdata.go` | `RuntimeErrors` += 80, 81 |
| `internal/wasbas/prelude/exceptions.bas` | `Case 80`, `Case 81` in `__RuntimeText` |
| `ui/lang/wasbas/{cs,da,de,el,en,es,fr,hi,it,ja,nl,no,pl,pt,sv,zh}.json` | Diag, runtime and run keys |
| `ui/desktop_wasbas_i18n_test.go` | Frozen texts of the two run keys |
| `internal/wasbas/host/registry.go` | Eight `wb_par` rows, `IdxPar*` constants |
| `internal/wasbas/host/host_test.go` | Row count 315 |
| `internal/wasbas/host/js_sync_test.go` | Pair `{"wb_par", "par.js"}` |
| `ui/js/wasbas/runtime/par.js` (new) | wb_par host: base, in-thread and Worker modes, worker host |
| `ui/js/wasbas/runtime/core.js` | `ON_DEMAND.wb_par`; trace exclusion; runtime table 80/81; `wasmModule` option |
| `scripts/test-wasbas.mjs` | BUDGET_FILES += par |
| `scripts/wasbas/node-host.mjs` | Pass `wasmModule` to `createHost` |
| `scripts/wasbas/test-runtime-unit.mjs` | par.js in-thread unit check |
| `internal/wbapp/actions.go`, `internal/wbapp/app_test.go` | Clear rejection of `wb_par` |
| `internal/wasbas/ast/stmt.go`, `ast/expr.go`, `ast/walk.go` | `ThreadStmt`, `ThreadExpr`, `ForStmt.Parallel` |
| `internal/wasbas/parser/stmt.go`, `parser/expr.go`, `parser/control.go` | Thread forms; `Parallel For` |
| `internal/wasbas/format/layout.go` | `skipMods` skips `Parallel` |
| `internal/wasbas/testdata/parse/p7_threads.bas/.ast` (new) | Parse golden |
| `internal/wasbas/rtlib/strbuild.go`, `rtlib/reader.go` (new), `rtlib/rng.go`, `rtlib/rtlib_test.go` | Writers, `$rd` reader, rnd fork/set |
| `internal/wasbas/ir/module.go` | Unexported root, `ParRoot()`/`SetParRoot()` |
| `internal/wasbas/resume/callgraph.go` | Mark the root |
| `internal/wasbas/analysis/effects.go`, `opt/inline.go`, `opt/opt.go` | Root like QBFlush |
| `internal/wasbas/codegen/runtime.go`, `codegen/codegen.go`, `codegen/par_test.go` (new) | `wb_par_worker`/`wb_par_resume` |
| `internal/wasbas/prelude/threads.bas` (new), `prelude/prelude.go` | Scheduler prelude |
| `internal/wasbas/sema/prelude.go` | Intrinsics; threads flag in `scanIdents` |
| `internal/wasbas/sema/threads.go` (new) | Thread checks, finisher, rules 2.4 and 2.3, ParKinds |
| `internal/wasbas/sema/info.go` | `Program.Threads`, `Program.ParKinds`, `Info.Threads`, `Info.Parallel`, `RoleParallel` |
| `internal/wasbas/sema/stmts.go`, `sema/lambdas.go` | Dispatch of the new nodes; non-marking capture |
| `internal/wasbas/testdata/sema/threads_rules.bas`, `threads_qb.bas`, `threads_parallel.bas` (new) | Sema cases |
| `internal/wasbas/lower/codec.go` (new) | `$enc_`/`$dec_`, slices, cid marking |
| `internal/wasbas/lower/threads.go` (new) | Start sites, `$par_start_k`, `$par_run_k`, `$par_dispatch`, `$par_root`, pump hooks, intrinsics |
| `internal/wasbas/lower/parallel.go` (new) | Parallel For site and outlined body |
| `internal/wasbas/lower/intrinsics.go`, `lower/lower.go`, `lower/exceptions.go` | Wiring; ThreadError branch |
| `internal/wasbas/lower/threads_test.go` (new) | Lowering shape test |
| `internal/wasbas/interp/par.go` (new), `interp/hostcall.go`, `interp/l2.go`, `interp/exec.go` | Instances, baton, wb_par |
| `internal/wasbas/conformance/conformance.go` | Prefixes `thread_`, `parallel_` |
| `internal/wasbas/conformance/par_test.go` (new) | Goroutine reap, cores |
| `internal/wasbas/testdata/conformance/thread_basic`, `thread_channel`, `thread_deadlock`, `parallel_for` `.bas/.out` (new) | Conformance cases |
| `ui/js/wasbas/runtime/runner.js` | par suspend, dispose, `wb:threads`, exit count |
| `ui/js/desktop/apps/wasbas/wasbas-run.js`, `wasbas.js`, `wasbas-console.js` | Status bar, exit hint |
| `internal/server/wasbas_threads_browser_test.go` (new) | IDE and export smokes |
| `ui/js/desktop/apps/wasbas/wasbas-export.js`, `internal/wbserver/server.go` | par inlining, `worker-src blob:` |
| `documentation/wasbas-manual/…`, `documentation/wasbas.md`, `ui/wasbas-manual/*` (generated) | Handbook |
| `internal/wasbas/reference/topics_lang.go`, `ui/js/desktop/apps/wasbas/wasbas-lang.js` (only if T20 step 1 says so) | F1 topic `threads`; editor colours |
| `internal/wasbas/examples/raycores/*` (new), `examples/examples_test.go`, `examples/gallery.zip`-equivalent (via `go generate`), `ui/js/desktop/apps/wasbas/wasbas-examples.js`, `internal/server/wasbas_app_browser_test.go`, `internal/wasbas/AGENTS.md` | Demo |

---

## Shared contracts

### C1 Host rows (`host/registry.go`, appended after `serviceImports()`)

Build the table as `var Registry = append(append([]Import{…}, serviceImports()...), parImports...)`. `FirstService` stays 265, and the new `FirstPar = 307`. Every row has `JSFile: "par.js"` and `Phase: 7`, with no Stmt and no ErrCode.

| Index | Row | Params | Results | Suspends | Const |
|---|---|---|---|---|---|
| 307 | `wb_par.cores` | – | I32 | no | `IdxParCores` |
| 308 | `wb_par.spawn` | – | I32 | no | `IdxParSpawn` |
| 309 | `wb_par.post` | I32, Str | – | no | `IdxParPost` |
| 310 | `wb_par.recv` | – | Str | no | `IdxParRecv` |
| 311 | `wb_par.from` | – | I32 | no | `IdxParFrom` |
| 312 | `wb_par.wait` | I32 | – | **yes** | `IdxParWait` |
| 313 | `wb_par.kill` | I32 | – | no | `IdxParKill` |
| 314 | `wb_par.stat` | I32, I32 | – | no | `IdxParStat` |

`len(Registry) == 315`. JS signatures for `def`: `cores ''`, `spawn ''`, `post 'is'`, `recv ''`, `from ''`, `wait 'i'`, `kill 'i'`, `stat 'ii'`.

**Semantics:**
- `spawn` returns a new worker id ≥ 1, or 0 when none is possible.
- `post(0, b)` from a worker goes to main.
- `recv` returns the next message for the calling instance, or "".
- `from` returns the sender of the last received message (0 = main).
- `wait(1)` returns when the caller's queue is non-empty; `wait(0)` yields one turn.
- `kill(w)` terminates worker `w` and drops its queue.

### C2 Messages

Units are UTF-16. An i32 is 2 units, low unit first; an i64 is 4 units; a str is an i32 length followed by the units. Positions are 0-based unit indexes, and the tag is unit 0.

| Tag | Direction | Layout after the tag | Notes |
|---|---|---|---|
| `T` | main→worker | self i32 @1, id i32 @3, kind i32 @5, seed i64 @7, enc(args) @11, enc(snapshot) | |
| `R` | worker→main | id i32 @1, enc(result) @3 | Sub threads encode Boolean True |
| `C` | main→worker | self i32 @1, loop i32 @3 (= kind), chunk i32 @5, lo i64 @7, hi i64 @11, seed i64 @15, captures str @19, slices | `self = -1` means inline |
| `D` | worker→main | loop i32 @1, chunk i32 @3, enc(reductions) @5, slices | |
| `S` | worker→main | channel i32 @1, enc(value) @3 | |
| `Q` | worker→main | channel i32 @1, mode i32 @3 | 1 = wait for a value, 0 = poll |
| `V` | main→worker | channel i32 @1, enc(value) @3 | Main's own queue entries use this V shape |
| `N` | main→worker | channel i32 @1 | Poll answer on an empty channel |
| `F` | host-made, worker→main | number i32 @1, stmt i32 @3, message str @5 | The message is "" unless the number is 1000 |
| `X` | host-made, worker→main | (none) | Main treats it as a failure with number 7 |

`lo` and `hi` are iteration indexes. Chunk c of n iterations with K = min(n, 64) chunks covers `lo = (c*n)\K` to `hi = ((c+1)*n)\K - 1`. The loop variable is `start + i*step`.

**Seeds:**
- A thread with id t gets `rt_rnd_fork(t)`, taken at start time.
- Chunk c gets `rt_rnd_fork(-(c+1))`, taken at the loop site.

**Channel ids:** creating instance id × 1,048,576 + a per-instance counter from 1.

### C3 Intrinsics (prelude files only; add them to `sema/prelude.go:229` with exact arity)

| Name | Signature | Lowering |
|---|---|---|
| `__ParCores()` | `As Integer` | `wb_par.cores` |
| `__ParSpawn()` | `As Integer` | `wb_par.spawn` |
| `__ParPost(to As Integer, blob As String)` | Sub | `wb_par.post` |
| `__ParRecv()` | `As String` | `wb_par.recv` |
| `__ParFrom()` | `As Integer` | `wb_par.from` |
| `__ParWait(block As Integer)` | Sub, suspends | `wb_par.wait` |
| `__ParKill(worker As Integer)` | Sub | `wb_par.kill` |
| `__ParStat(running As Integer, total As Integer)` | Sub | `wb_par.stat` |
| `__ParEncode(v As T)` | `As String` | `enc(T)` of v, untagged. The type check runs `copyable(T)`; otherwise WB2605, reported at the instance's user site and not wrapped as WB2301. |
| `__ParDecode(sample As T, blob As String, pos As Integer)` | `As T` | `dec(T)` from unit `pos`; the result type is the type of `sample` |
| `__ParRaise(num As Integer, stmt As Integer, msg As String)` | Sub | See C9; `stmt = -1` means the current statement |
| `__ParDispatch(msg As String)` | `As String` | `$par_dispatch(msg)`; "" when the program has no kinds |
| `__ParFork(k As Integer)` | `As Long` | `rt_rnd_fork(k)` |

### C4 Public prelude API (`prelude/threads.bas`)

The module entry is `Names: ThreadBase, Thread, ThreadError, Channel, WaitAll, WaitAny, CpuCount, UseCores`.

```basic
Public Class ThreadBase
    Sub New()
    ReadOnly Property Done As Boolean   ' finished, failed or cancelled; yields one turn when nothing is pending
    Sub Wait()                          ' never raises
    Sub Cancel()                        ' becomes cancelled unless main already processed its R/F message
    Protected Function __Take() As String
    Private Sub __Start(kind As Integer, payload As String)
End Class
Public Class Thread(Of R)
    Inherits ThreadBase
    ReadOnly Property Result As R
End Class
Public Class ThreadError
    Inherits RuntimeError
    Sub New(number As Integer, message As String)
    Overrides ReadOnly Property Message As String  ' stored text if non-empty, else MyBase.Message
End Class
Public Class Channel(Of T)
    Sub New()
    Sub Send(value As T)
    Function Receive() As T
    ReadOnly Property Available As Boolean
End Class
Public Sub WaitAll(ParamArray ts() As ThreadBase)
Public Function WaitAny(ParamArray ts() As ThreadBase) As Integer   ' 0-based
Public Function CpuCount() As Integer
Public Sub UseCores(n As Integer)                                    ' clamps to 1..CpuCount()
```

**Field and state rules:**
- `ThreadBase` and `Channel(Of T)` each hold exactly one Private field, `__id As Integer`. All other state lives in module tables indexed by id.
- Consequence: the regular class codec copies a Channel as its id, so Channel needs no codec special case.
- A `ThreadBase` built by user code and never started counts as Done.
- `__ParStart` never pumps. That keeps `Cancel` right after a start deterministic.

### C5 Private prelude entry points (lowering calls them through `l.preludeFunc("threads", name)`, as in `lower/qb_intrinsics.go:66`)

| Signature | Called from |
|---|---|
| `Sub __ParWorkerLoop()` | `$par_root` |
| `Sub __ParPump()` | Pump hooks after Sleep, Flip and Input. Non-suspending; drains `recv` and routes. |
| `ThreadBase.__Start(kind As Integer, payload As String)` (method, called by IR name) | `$par_start_k` |
| `Function __ParLoopOpen(kind As Integer, chunks As Integer) As Integer` | Parallel site. Returns 1 for workers, 0 for inline (in a worker, or spawn gives 0 with no idle worker). |
| `Sub __ParLoopChunk(chunk As Integer, msg As String)` | Parallel site. `msg` is the C message without `self`; the prelude inserts self. Inline runs `__ParDispatch` with self −1 at once. |
| `Sub __ParLoopWait()` | Parallel site. Pumps until all chunks have a D or F, then raises the lowest failing chunk through `__ParRaise`. |
| `Function __ParLoopResult(chunk As Integer) As String` | Merge code. Returns the D blob. |
| `Sub __ParLoopClose()` | After the merge. Returns loop workers to the pool. |

Threads (no Parallel): this module-only state is excluded from snapshots: the thread table, the pool (≤ 64 live workers), the channel queues, `__parSelf` and `__parCores`.

### C6 Generated function names (lower)

| Name | Kind | Signature |
|---|---|---|
| `$enc_<key>` | FuncGen | `(v <T>, sb ref $sb)` |
| `$dec_<key>` | FuncGen | `(rd ref $rd) → <T>` |
| `$enc_slice_<key>` | FuncGen | `(a <array>, vlo i32, vhi i32, sb)` |
| `$dec_slice_<key>` | FuncGen | `(a <array>, rd)`; writes rows back |
| `$par_unmark` | FuncGen | Restores the marked cids from the side list |
| `$par_start_<k>` | FuncGen | Thread kinds: `(target params…) → ref <Thread(Of R) instance>`. Loop kinds: `(captured values…) → ref $str` (captures payload). |
| `$par_run_<k>` | FuncGen | `(rd ref $rd, inline i32) → ref $str` (R or D reply) |
| `$par_dispatch` | FuncGen | `(msg ref $str) → ref $str` |
| `$par_root` | FuncGen | `()` |
| `<parent>$par<k>` | FuncUser with Src | `(lo i64, hi i64, captures…, slices…, out ref $sb)` |

**Key grammar:**
- Scalars: `i8 i16 i32 i64 f32 f64 bool str` (IR representation; an Enum uses its underlying key).
- Arrays: `arr<rank>_<elemkey>`.
- TYPE: `st_<IRName>`.
- Any class or interface reference: `obj`. This is one cid dispatcher over all classes, which calls `$enc_cls_<IRName>`/`$dec_cls_<IRName>`.

**Kind numbers** k = 1… are assigned by sema in source order of first appearance (file order of `Program.Modules`, then span). One kind per distinct thread target procedure and one per Parallel loop.

### C7 Sema outputs (`sema/info.go`)

- `Program.Threads bool`: a Thread start or a Parallel For exists. It gates the root, the pump hooks and the prelude.
- `Program.ParKinds []*ParKind`, where `ParKind{K int; Proc *Proc; Loop *ast.ForStmt; Reads []*Symbol; Captures []*Symbol; Arrays []*Symbol; Reductions []Reduction; Locals []*Symbol}`.
  - `Reads` excludes globals of the `threads` prelude module, written arrays, reductions and inner For variables.
  - `Reduction{Sym *Symbol; Op ast.AssignOp or "min"/"max"}`.
- `Info.Threads map[ast.Node]*ThreadStart{Kind *ParKind; Call *Call; Type *types.ClassType}`, keyed by `*ast.ThreadExpr` or `*ast.ThreadStmt`.
- `Info.Parallel map[*ast.ForStmt]*ParKind`.
- `RoleParallel` is appended after `RoleLambda`. `Proc.IRName()` gives `<parent>$par<k>`.

### C8 Diagnostics (`diag/catalog.go`, all Error, inserted after WB2501)

| Code | Template |
|---|---|
| WB2601 | `'Thread' needs a call of a module-level Function or Sub without ByRef parameters` |
| WB2602 | `'{proc}' runs in a thread and writes '{name}'; return the value or send it on a Channel` |
| WB2603 | `'{proc}' runs in a thread and uses '{builtin}', which only the main program may use` |
| WB2604 | `A thread cannot start another thread` |
| WB2605 | `Values of type '{type}' cannot be copied to or from a thread` |
| WB2606 | `Parallel For: '{stmt}' cannot leave the loop body` |
| WB2607 | `Parallel For: '{name}' cannot be written here; write body variables, reductions or '{arr}({var}, …)'` |
| WB2608 | `Parallel For: the loop variable must be Integer or Long` |
| WB2609 | `Parallel For: '{arr}' is written, so it may only be used as '{arr}({var}, …)'` |

- **Span of WB2601–WB2605:** the start of the `Thread` word; for a loop kind, the start of `Parallel`. Related entries point at the offending statement and the call chain.
- **Span of WB2606, WB2607 and WB2609:** the offending place inside the loop body, one diagnostic per place, each with a Related entry at the `Parallel` word. The place is the exit statement or the lambda expression (WB2606), the assignment statement (WB2607) or the array expression (WB2609). A variable that fails the reduction rule because it is read elsewhere gets WB2607 at each of its writes.
- **Span of WB2608:** the start of `Parallel`.
- **WB2607 placeholders:** `{arr}` is the loop's first written array, or `a` when there is none; `{var}` is the loop variable.
- **WB2606 `{stmt}`:** `Exit For`, `Return`, `Exit Sub`, `Exit Function`, `GoTo`, `GoSub`, `End`, `Function` or `Sub` (for lambdas).
- **QB files:** WB4103 with `feature` `Thread` or `Parallel For`.
- WB2601 at an expression site yields no type. A WB2602–2605 finding keeps the expression type, so it does not cascade.

### C9 Runtime errors

- **80 `Thread was cancelled`.** Raised by Result or `__Take` after Cancel, at the reading statement.
- **81 `Deadlock`.** Raised by the Go interpreter and the JS in-thread fallback when an instance waits with `wait(1)`, every instance is blocked and every queue is empty. Reported at the waiting statement of main.
- **`__ParRaise` in catchable programs:** allocate `ThreadError(num, msg)`, set `Exception.__stmt` by fieldSet (the stmt argument, or the current statement for −1, as `lower/trystmt.go:257` does), then `raiseTarget`.
- **`__ParRaise` otherwise:** `wb.rt_exc(1000, stmt, msg)` when `num = 1000`, else `wb.rt_error(num, stmt)`.
- **`$wb_uncaught`** gets a ThreadError branch before the RuntimeError branch: number 1000 goes to `rt_exc(1000, stmt, Message)`, any other number to `rt_error(number, stmt)`.
- **Codec errors:** error 5 for a non-Nothing Function value met while encoding; error 7 when a message would exceed `rtlib.MaxLen`. Both restore the cids first.

### C10 Exports

- `wb_par_worker() → i32` (status as `wb_main`) and `wb_par_resume() → i32`.
- They are appended after `rtScratchGet` and emitted only when `m.ParRoot() != nil`.

### C11 JS messages

- `wb:threads` = `{type, runId, running, total, mode}`. `mode` is `'workers'` or `'inline'`; running and total are integers 0–1,000,000. It is posted on every `stat`.
- `wb:exit` gains `threads` (integer > 0) only when threads were still running. A missing field means 0, so the existing deep-equal runner tests stay valid.

### C12 Locale keys (all 16 locales; English and German below)

| Key | en | de |
|---|---|---|
| `wasbas.run.threads` | `Threads: {running}/{total}` | `Threads: {running}/{total}` |
| `wasbas.run.threads_stopped` | `The program ended while {count} threads were running; they were stopped` | `Das Programm endete, während {count} Threads liefen; sie wurden beendet` |
| `wasbas.rt.80` | `Thread was cancelled` | `Thread wurde abgebrochen` |
| `wasbas.rt.81` | `Deadlock` | `Verklemmung (Deadlock)` |
| `wasbas.diag.WB2601` | (template C8) | `'Thread' braucht den Aufruf einer Function oder Sub auf Modulebene ohne ByRef-Parameter` |
| `wasbas.diag.WB2602` | (C8) | `'{proc}' läuft in einem Thread und schreibt '{name}'; gib den Wert zurück oder sende ihn über einen Channel` |
| `wasbas.diag.WB2603` | (C8) | `'{proc}' läuft in einem Thread und verwendet '{builtin}', das nur das Hauptprogramm verwenden darf` |
| `wasbas.diag.WB2604` | (C8) | `Ein Thread kann keinen weiteren Thread starten` |
| `wasbas.diag.WB2605` | (C8) | `Werte vom Typ '{type}' können nicht in einen Thread oder aus einem Thread kopiert werden` |
| `wasbas.diag.WB2606` | (C8) | `Parallel For: '{stmt}' kann den Schleifenrumpf nicht verlassen` |
| `wasbas.diag.WB2607` | (C8) | `Parallel For: '{name}' darf hier nicht geschrieben werden; schreibe Variablen des Rumpfs, Reduktionen oder '{arr}({var}, …)'` |
| `wasbas.diag.WB2608` | (C8) | `Parallel For: Die Schleifenvariable muss Integer oder Long sein` |
| `wasbas.diag.WB2609` | (C8) | `Parallel For: '{arr}' wird geschrieben und darf deshalb nur als '{arr}({var}, …)' verwendet werden` |

The other 14 locales get real translations with identical placeholders.

---

## Stage 1 — Plumbing and Thread

### T1 Diagnostics, runtime messages, locales

- **Files:**
  - Modify: `diag/catalog.go:118` (after WB2501); `diag/runtime.go:45-48`; `diag/diag_test.go:143`; `interp/interp.go:81`; `ui/js/wasbas/runtime/core.js:47`; `prelude/exceptions.bas:43-89`; `manual/manualdata/manualdata.go:17`; the 16 locale files; `ui/desktop_wasbas_i18n_test.go:23-37`.
- **Depends on:** none. **Parallel with:** T2–T5.
- **Contract:** C8, C9 messages, C12.
- **Notes:**
  - `TestRuntimeMessages` (`prelude/exceptions_test.go:14`) parses `Case n` followed by a `Return "…"` line. Keep that two-line shape.
  - Every new catalog code needs its `wasbas.diag.*` key in all 16 locales in the same commit, or TestWasBasTranslations fails.
  - The handbook TestCoverage becomes red here. This is expected until T16.
- **Test:**
  - Extend `TestRuntimeMessage` (`diag/diag_test.go:126`) with `{80, "Thread was cancelled"}` and `{81, "Deadlock"}`.
  - Add the two `wasbas.run.*` keys to `wasbasFrozenText`.
- **Steps:**
  - [ ] Add the test rows. Run `go test ./internal/wasbas/diag/... ./ui/... -run '(?i)(TestRuntimeMessage|TestWasBasTranslations)' -count=1`. Expected red: missing 80/81 and missing keys.
  - [ ] Implement every file listed.
  - [ ] Run `go test ./internal/wasbas/diag/... ./internal/wasbas/prelude/... ./internal/wasbas/manual/manualdata/... -count=1` and `go test ./ui -run '(?i)(TestWasBasTranslations|TestWasBasRegistration)' -count=1`. Expected green.
  - [ ] DETECT.
  - [ ] Commit: `bash C:/disposable/wasbas/threads/commit-paths.sh -m "Add the WasBas thread diagnostics, runtime errors 80 and 81 and their translations" -- internal/wasbas/diag/catalog.go internal/wasbas/diag/runtime.go internal/wasbas/diag/diag_test.go internal/wasbas/interp/interp.go ui/js/wasbas/runtime/core.js internal/wasbas/prelude/exceptions.bas internal/wasbas/manual/manualdata/manualdata.go ui/desktop_wasbas_i18n_test.go ui/lang/wasbas/{cs,da,de,el,en,es,fr,hi,it,ja,nl,no,pl,pt,sv,zh}.json`

### T2 Host rows, par.js base host, wbapp rejection

- **Files:**
  - Create: `ui/js/wasbas/runtime/par.js`.
  - Modify:
    - `host/registry.go` (lines 34 and 314; constants after line 606);
    - `host/host_test.go:12-13`;
    - `host/js_sync_test.go:42`;
    - `core.js` (`:330` trace exclusion, `:436` ON_DEMAND, `:549-578` option `wasmModule`);
    - `scripts/test-wasbas.mjs:37`;
    - `internal/wbapp/actions.go:81-82,115-131`;
    - `internal/wbapp/app_test.go`.
- **Depends on:** none. **Parallel with:** T1, T3–T5.
- **Contract:** C1; `ON_DEMAND.wb_par = { requires: [], vendor: [], runtime: [{ file: 'par.js', realOnly: false }] }`.
  - **Base mode** (this task): `R.modules.par(host, opts)` sets `host.imports.wb_par = {}` and defines all eight rows:
    - `cores` = `navigator.hardwareConcurrency || 4`, or 4 in Node;
    - `spawn` → 0;
    - `recv` → "" through `host.writeStr`;
    - `from` → 0;
    - `wait` → `host.pending = {kind: 'par', block}` and returns 1;
    - `stat` stores `host.parStat = {running, total}`;
    - `post` and `kill` are no-ops for unknown ids.
  - Register `host.performers.par` as a no-op.
  - Option `wasmModule` is stored as `host.wasmModule`.
  - **wbapp:** `safeModule` returns `(ok bool, reason string)`; a `wb_par` import gives reason `threads are not available in server actions`, and `Compile` returns `fmt.Errorf("%s in %s", reason, name)`.
- **Notes:**
  - `worker.go:53` also calls `safeModule`; adapt it to the two results.
  - Use `R.defineImport(host, 'wb_par', …)` lines in the exact `def('name', 'sig',` shape.
  - par.js must not touch `document`.
- **Test:**
  - `TestRegistryTable`: want 315.
  - Add a check that `Lookup("wb_par.wait")` has Suspends and index 312.
  - `TestJSSyncImports` gains the pair `{wb_par, par.js}`.
  - New `TestThreadsRejectedInServerActions` (`internal/wbapp/app_test.go`), same shape as `TestServerFunctionAndArchive:104-116`. The server source is: `Function Twice(n As Integer) As Integer` / `Return n * 2` / `End Function` / `Function Act(payload As String) As String` / `Dim t = Thread Twice(2)` / `Return "{}"` / `End Function`. Assertions:
    - `Compile` returns an error;
    - the error contains `threads are not available in server actions`;
    - the error does not contain `forbidden server import`.
  - Run it after T8 (it needs lowering). Until then it is marked `t.Skip("needs T8")`, and T8 removes the skip.
- **Steps:**
  - [ ] Write the tests. Run `go test ./internal/wasbas/host/... -run '(?i)(TestRegistryTable|TestJSSyncImports)' -count=1`. Expected red: 307 rows, no par.js.
  - [ ] Implement.
  - [ ] Run `go test ./internal/wasbas/host/... ./internal/wasbas/builtins/... ./internal/wbapp/... -count=1` and `node scripts/wasbas/test-runtime-unit.mjs`. Expected green.
  - [ ] DETECT.
  - [ ] Commit: `bash C:/disposable/wasbas/threads/commit-paths.sh -m "Add the wb_par host rows, the par.js base host and the server-action rejection for WasBas threads" -- internal/wasbas/host/registry.go internal/wasbas/host/host_test.go internal/wasbas/host/js_sync_test.go ui/js/wasbas/runtime/par.js ui/js/wasbas/runtime/core.js scripts/test-wasbas.mjs internal/wbapp/actions.go internal/wbapp/worker.go internal/wbapp/app_test.go`

### T3 AST, parser, formatter

- **Files:**
  - Modify: `ast/stmt.go:266-273` (`Parallel bool` on ForStmt; new `ThreadStmt{Base; Call Expr}`); `ast/expr.go` (`ThreadExpr{Base; Call Expr}` + `exprNode`); `ast/walk.go` (cases next to `:222`); `parser/stmt.go:173-215`; `parser/expr.go:143`; `parser/control.go:189`; `format/layout.go:286`.
  - Create: `testdata/parse/p7_threads.bas` and `.ast`.
- **Depends on:** none. **Parallel with:** T1, T2, T4, T5.
- **Contract:**
  - In `parseSimple`, before `unsupportedWord`: an IDENT `thread` (case-insensitive, no suffix) whose next token is IDENT gives `ThreadStmt`. Its `Call` is `parsePostfixName()`, which must be a `*ast.CallExpr` (also qualified); otherwise WB1011.
  - In `parsePrimary`, the IDENT case: the same check gives `ThreadExpr`.
  - An IDENT `parallel` followed by token `FOR`: consume `parallel`, call `parseFor`, set `Parallel = true`, and start the span at `Parallel`.
  - `Thread(` and `Call Thread …` stay ordinary calls.
  - `stmtParsers` dispatch is keyed by token kind, so `Parallel` (an IDENT) reaches `parseSimple`. Check it before `p.qbStmt()` in `parseStmt:73-77`, so QB files parse it too (sema reports WB4103).
- **Notes:**
  - `skipMods` must accept `Parallel` only before `For`.
  - A single-line `Parallel For` is WB1027, like `For` (`singleLineForbidden`).
- **Test:** `p7_threads.bas`:
  ```basic
  ' p7_threads: Thread as a statement and an expression, a qualified target, Parallel For with Step and Next v, calls of a Sub named Thread
  Thread Worker(1, "a")
  Dim t = Thread Calc(2)
  Dim u = Thread Lib.Calc(3)
  Print (Thread Calc(4)).Result
  Parallel For y = 0 To 9 Step 2
      img(y) = y
  Next y
  Thread(5)
  Call Thread(6)
  ```
- **Steps:**
  - [ ] Write the `.bas`. Run `go test ./internal/wasbas/parser/... -run '(?i)(TestParseGoldens)' -count=1`. Expected red: missing `.ast`.
  - [ ] Implement.
  - [ ] Run with `-update`, inspect `p7_threads.ast` (ThreadStmt, ThreadExpr with a SelectorExpr fun, ForStmt `parallel=true`, two CallStmt nodes named Thread, no Diagnostics), then rerun without `-update`.
  - [ ] Run `go test ./internal/wasbas/parser/... ./internal/wasbas/ast/... ./internal/wasbas/format/... -count=1`. Expected green; existing goldens unchanged.
  - [ ] DETECT.
  - [ ] Commit: `bash C:/disposable/wasbas/threads/commit-paths.sh -m "Parse Thread starts and Parallel For in WasBas" -- internal/wasbas/ast/stmt.go internal/wasbas/ast/expr.go internal/wasbas/ast/walk.go internal/wasbas/parser/stmt.go internal/wasbas/parser/expr.go internal/wasbas/parser/control.go internal/wasbas/format/layout.go internal/wasbas/testdata/parse/p7_threads.bas internal/wasbas/testdata/parse/p7_threads.ast`

### T4 rtlib blob writer and reader, RNG fork

- **Files:**
  - Modify: `rtlib/strbuild.go:8-17`, `rtlib/rng.go:75-90`, `rtlib/rtlib_test.go`.
  - Create: `rtlib/reader.go`.
- **Depends on:** none. **Parallel with:** T1–T3, T5.
- **Contract:**
  - `rt_sb_add_i32(sb, i32)` and `rt_sb_add_i64(sb, i64)` append 2 or 4 units, low first.
  - `rt_sb_room(sb, n i32) → i32`: 1 when n more units fit within MaxLen.
  - `$rd {buf ref $str, pos i32}`, with `rt_rd_new(str, pos) → ref $rd`, `rt_rd_i32(rd) → i32`, `rt_rd_i64(rd) → i64`, `rt_rd_str(rd) → ref $str` (length-prefixed), `rt_rd_pos(rd) → i32`. Reading past the end raises 5.
  - `rt_rnd_fork(k i32) → i64` is splitmix64 of (rng0 ⊕ rotl(rng1, 17) ⊕ k·0x9E3779B97F4A7C15). It does not change the state.
  - `rt_rnd_set(seed i64)` seeds rng0–rng3 from splitmix64 steps of the seed and clears `$rt_rnd_last`.
- **Notes:** register with the `fn` builder pattern of `strbuild.go`. Sig letters are `i l f d s b` (`rtlib.go`).
- **Test:** `TestBlobRoundTrip` in `rtlib_test.go`, using the `newProg`/`p.call`/`p.out` harness (`:243-282`). Assertions:
  - i32 −2 and i64 min/max round-trip;
  - a str with a lone surrogate and an empty str round-trip;
  - `rt_rd_pos` advances by 2/4/len+2;
  - `rt_rnd_fork(1)` ≠ `rt_rnd_fork(2)`, and two calls give the same value (state unchanged);
  - after `rt_rnd_set(s)` two runs give the same next value.
- **Steps:**
  - [ ] Write the test. Run `go test ./internal/wasbas/rtlib/... -run '(?i)(TestBlobRoundTrip)' -count=1`. Expected red: unknown rt functions.
  - [ ] Implement.
  - [ ] Run `go test ./internal/wasbas/rtlib/... -count=1`. Expected green (`TestEveryFunctionVerifies` too).
  - [ ] DETECT.
  - [ ] Commit: `bash C:/disposable/wasbas/threads/commit-paths.sh -m "Add the rtlib blob writer, reader and random fork for WasBas threads" -- internal/wasbas/rtlib/strbuild.go internal/wasbas/rtlib/reader.go internal/wasbas/rtlib/rng.go internal/wasbas/rtlib/rtlib_test.go`

### T5 Root plumbing in ir, resume, analysis, opt, codegen

- **Files:**
  - Modify: `ir/module.go:70`; `resume/callgraph.go:40-41`; `analysis/effects.go:142-143`; `opt/inline.go:109`; `opt/opt.go:63,90`; `codegen/runtime.go:6-25,55-65`; `codegen/codegen.go:233-241`.
  - Create: `codegen/par_test.go`.
- **Depends on:** none. **Parallel with:** T1–T4.
- **Contract:**
  - Add `parRoot *Func` with `ParRoot()` and `SetParRoot(f)`; `SetParRoot` panics unless f is in `m.Funcs`.
  - Every QBFlush special case gets a root twin: prune marks it, `markOutside` treats it as an outside caller, it is never inlined, and the opt snapshot keeps it.
  - Codegen emits `wb_par_worker` (call root, return mode==1 like `wb_main`) and `wb_par_resume` (mode=2, call root), plus their exports, only when the root is set.
- **Notes:**
  - First run `Grep "m\.Entry|\.Entry\b" internal/wasbas/resume internal/wasbas/codegen internal/wasbas/interp`. Every place that treats Entry as the only resumable root must treat the root the same way; list each hit in the report.
  - `ir/image.go:81-86` encodes exported fields only, so the image format is unchanged. Do not bump `imageMagic`.
- **Test:** `TestParRootExports` in `codegen/par_test.go`. It builds an IR module by hand (pattern of `codegen_test.go`) with `$main` and a FuncGen `$par_root` that calls `wb.sleep`. Assertions:
  - without `SetParRoot`, the wasm has no export `wb_par_worker`;
  - with it, both `wb_par_worker` and `wb_par_resume` are exported;
  - the module validates;
  - export order: the rt exports first, then `wb_qb_flush` if present, then the two par exports.
- **Steps:**
  - [ ] Write the test. Run `go test ./internal/wasbas/codegen/... -run '(?i)(TestParRootExports)' -count=1`. Expected red: `SetParRoot` undefined.
  - [ ] Implement.
  - [ ] Run `go test ./internal/wasbas/ir/... ./internal/wasbas/resume/... ./internal/wasbas/analysis/... ./internal/wasbas/opt/... ./internal/wasbas/codegen/... -count=1` and `go test ./internal/wasbas/lower/... -run '(?i)(TestIRGoldens)' -count=1`. Expected green and unchanged.
  - [ ] DETECT.
  - [ ] Commit: `bash C:/disposable/wasbas/threads/commit-paths.sh -m "Add the WasBas worker root plumbing and the wb_par_worker exports" -- internal/wasbas/ir/module.go internal/wasbas/resume/callgraph.go internal/wasbas/analysis/effects.go internal/wasbas/opt/inline.go internal/wasbas/opt/opt.go internal/wasbas/codegen/runtime.go internal/wasbas/codegen/codegen.go internal/wasbas/codegen/par_test.go` (plus any Entry-twin files found by the Grep).

### T6 threads.bas (Thread part), intrinsics, Thread type check

- **Files:**
  - Create: `prelude/threads.bas`; `sema/threads.go` (check part); `testdata/sema/threads_rules.bas` (WB2601 lines only); `testdata/sema/threads_qb.bas`.
  - Modify: `prelude/prelude.go:24-60`; `sema/prelude.go:109-127,229-321`; `sema/info.go`; `sema/stmts.go:38`; `sema/expr` handler registration (pattern `sema/calls.go:15`).
- **Depends on:** T1, T3. **Parallel with:** T4, T5.
- **Contract:**
  - C3, C4 (ThreadBase, `Thread(Of R)`, ThreadError, WaitAll, WaitAny, CpuCount, UseCores, `__ParWorkerLoop`, `__ParPump`, `ThreadBase.__Start`), C7 `Info.Threads`, `Program.Threads`.
  - `scanIdents` sets `idents["thread"] = true` on ThreadExpr, ThreadStmt and Parallel For, so `mentions` includes the module (Names contains `Thread`).
  - The Thread check:
    1. resolve the call as a plain call (the existing call checker);
    2. require `Call.Kind == CallUser` with `Proc.Role == RoleModule` and no ByRef parameter, else WB2601;
    3. instantiate `Thread(Of R)`, where R is the result type, or Boolean for a Sub (`instantiate`, `sema/generics.go:353-384`);
    4. in a QB file (`c.qbAt`), report WB4103 instead.
- **Notes:**
  - Zero-arity guard in `intrinsic()` at `:289`.
  - The prelude may not use Try. No Throw in threads.bas.
  - ThreadError's constructor calls `MyBase.New(number)`.
  - The worker loop is `Do: __ParWait(1): m = __ParRecv(): If m <> "" Then __parSelf = __ParDecode(0, m, 1): __ParPost 0, __ParDispatch(m): Loop`.
  - `__ParTake(id)` waits by pumping with `__ParWait(1)` while the thread is unfinished.
  - Done: `__ParPump`, then `__ParWait(0)` only if the thread is unfinished and nothing was received.
  - Pool rules (C4/C5): reuse idle workers, spawn up to 64 live, queue the rest. On F or X, kill and forget the worker.
- **Test:** `threads_qb.bas`:
  ```basic
  '$DIALECT: QB
  ' threads_qb: Thread and Parallel For are WB4103 in QB files
  SUB Hello (n%)
      PRINT n%
  END SUB
  THREAD Hello(3) ' expect: WB4103 @6:1
  PARALLEL FOR i% = 1 TO 3 ' expect: WB4103 @7:1
  PRINT i%
  NEXT
  ```
  `threads_rules.bas` lines 1–45 of T7's file below (the WB2601 cases). Commit the full file in T7.
- **Steps:**
  - [ ] Write both case files (T6 part). Run `go test ./internal/wasbas/sema/... -run '(?i)(TestExpect)' -count=1`. Expected red.
  - [ ] Implement.
  - [ ] Run `go test ./internal/wasbas/sema/... ./internal/wasbas/prelude/... -count=1` and `go test ./internal/wasbas/lower/... -run '(?i)(TestIRGoldens)' -count=1`. Expected green and unchanged (no program in the goldens mentions Thread).
  - [ ] DETECT.
  - [ ] Commit: `bash C:/disposable/wasbas/threads/commit-paths.sh -m "Type-check WasBas Thread starts against the new threads prelude" -- internal/wasbas/prelude/threads.bas internal/wasbas/prelude/prelude.go internal/wasbas/sema/prelude.go internal/wasbas/sema/threads.go internal/wasbas/sema/info.go internal/wasbas/sema/stmts.go internal/wasbas/sema/calls.go internal/wasbas/testdata/sema/threads_rules.bas internal/wasbas/testdata/sema/threads_qb.bas`

### T7 Thread rules finisher and ParKinds

- **Files:** Modify `sema/threads.go`, `sema/info.go`, `sema/sema.go:366-432` (finisher registration) and `testdata/sema/threads_rules.bas`.
- **Depends on:** T6. **Parallel with:** T4, T5.
- **Contract:** C7 `ParKinds`; rules of spec §2.4 → WB2602–2605.
- **Call-graph walk** from each kind's Proc, with `ast.Inspect` over the bodies:
  - `CallUser` follows `Proc`.
  - `CallMethod`/`CallCtor` follow `Program.Members[m]`. For a Virtual call, also follow every member `mm` of every class in `Program.Classes` with `mm.Slot == m.Slot`. For an interface member, follow every `cls.Impls[m]`.
  - A constructor adds `ClassInfo.Init` of its class chain.
  - `Info.Props` adds the accessors.
  - `Info.Lambdas` inside the visited bodies are walked.
- **Determining step:** read `PropRef` and `ForEachInfo` in `sema/info.go`. Follow any `*Proc` or `*Call` they hold.
- **Rule checks:**
  - **Writes:** `AssignStmt`, ReDim, Erase, Read, Input targets, `ByRefOut` args. A write to a symbol with `StorageGlobal`, `StorageStatic` or a Shared member is WB2602 with `proc` = the writing procedure. Prelude procedures are exempt from WB2602 only.
  - **Main-only:**
    - `CallBuiltin` whose `Overload.Bind == BindHost` targets a module other than `wb`, `wb_data` or `wb_par`, or one of `wb.input_line inkey cls locate color width end sleep timer`;
    - `InputStmt`, `LineInputStmt`, `EndStmt`, `ReadStmt`, `RestoreStmt`.

    These give WB2603 with `builtin` = the BASIC name. They are checked inside prelude bodies too, reported at the user's Thread site.
  - **Thread starts** inside the walk: WB2604.
  - **Copyability** of params, the result and `Reads`: WB2605. `copyable(t)`:
    - scalars, String and Enum;
    - arrays of copyable elements;
    - TYPEs with copyable fields;
    - classes and interfaces whose static field closure has no Function type (memoised);
    - not ThreadBase or anything derived from it;
    - Channel instances count as copyable.
  - `Reads` = globals and Shared symbols read (via `Info.Uses` and `Info.Members`), minus `threads` module globals.
- **Test:** full `threads_rules.bas`:
  ```basic
  ' threads_rules: the thread rules WB2601-WB2605 (threads design section 2.4)
  Dim Counter As Integer
  Dim Hook As Function(Integer) As Integer
  Class Box
      Public V As Integer
      Sub Bump()
          V += 1
      End Sub
  End Class
  Function Pure(n As Integer) As Integer
      Return n + 1
  End Function
  Sub Bad(ByRef n As Integer)
      n = 1
  End Sub
  Function Writes(n As Integer) As Integer
      Counter = n
      Return n
  End Function
  Function Deep(n As Integer) As Integer
      Return Writes(n) + 1
  End Function
  Function Draws(n As Integer) As Integer
      Cls
      Return n
  End Function
  Function Nested(n As Integer) As Integer
      Dim t = Thread Pure(n)
      Return t.Result
  End Function
  Function TakesFn(f As Function(Integer) As Integer) As Integer
      Return f(1)
  End Function
  Function UsesHook(n As Integer) As Integer
      Return Hook(n)
  End Function
  Function Reads(n As Integer) As Integer
      Read n
      Return n
  End Function
  Dim b As New Box()
  Dim ok = Thread Pure(1)
  Thread b.Bump() ' expect: WB2601 @43:1
  Dim v As Integer
  Thread Bad(v) ' expect: WB2601 @45:1
  Dim w = Thread Deep(2) ' expect: WB2602 @46:9
  Dim d = Thread Draws(3) ' expect: WB2603 @47:9
  Dim n = Thread Nested(4) ' expect: WB2604 @48:9
  Dim f = Thread TakesFn(Function(k) k) ' expect: WB2605 @49:9
  Dim h = Thread UsesHook(5) ' expect: WB2605 @50:9
  Dim r = Thread Reads(6) ' expect: WB2603 @51:9
  Print ok.Result
  Data 1
  ```
- **Steps:**
  - [ ] Write the file. Run `go test ./internal/wasbas/sema/... -run '(?i)(TestExpect)' -count=1`. Expected red on lines 46–51.
  - [ ] Implement.
  - [ ] Run `go test ./internal/wasbas/sema/... -count=1`. Expected green.
  - [ ] DETECT.
  - [ ] Commit: `bash C:/disposable/wasbas/threads/commit-paths.sh -m "Enforce the WasBas thread rules and compute thread snapshots in sema" -- internal/wasbas/sema/threads.go internal/wasbas/sema/info.go internal/wasbas/sema/sema.go internal/wasbas/testdata/sema/threads_rules.bas`

### T8 Lowering: codec, start sites, dispatcher, root, intrinsics, pump hooks

- **Files:**
  - Create: `lower/codec.go`, `lower/threads.go`, `lower/threads_test.go`, `testdata/conformance/thread_basic.bas` and `.out`.
  - Modify: `lower/intrinsics.go:90-114`, `lower/lower.go:110-168,376-393`, `lower/exceptions.go:338-367`, `conformance/conformance.go:18`, `internal/wbapp/app_test.go` (remove the skip).
- **Depends on:** T2, T4, T5, T7. **Parallel with:** none.
- **Contract:** C2, C3, C5, C6, C9, C10. The run order in `lower.go`:
  1. procedures are lowered;
  2. `$par_start_k`, `$par_run_k`, `$par_dispatch` and the codec functions are filled after `fillStmtTables` (pattern `stmtlines.go:40-60`);
  3. `$par_root` is built only if `Program.Threads`, then `m.SetParRoot`.
- **Root body:** `mainPrologue`; `Err.Description = ""`; `wb.err_take` if catchable (copy `excBegin`, `exceptions.go:112-129`); call `__ParWorkerLoop`; `$wb_uncaught` if `$wb_exc` is set.
- **`$par_dispatch`:** reads the tag, skips self (unit 1–2; self −1 means inline), reads kind (T @5, C @3) and branches to `$par_run_k(rd, inline)`.
- **`$par_run_k` for threads:**
  1. `rt_rnd_set(seed)`;
  2. decode the args;
  3. decode the snapshot into globals;
  4. call the target;
  5. return `"R" + id + enc(result)`.
- **Codec:**
  - On the first visit of an object, the encoder records `(obj, cid)` in a side list and stores −(n+1) in `cid`; a negative cid encodes as a back-reference.
  - Every exit, normal or raising, goes through `$par_unmark` first.
  - Before every append it checks `rt_sb_room`, so error 7 is raised only after unmarking.
  - Decoding allocates by cid (`classes.go:67-80`) and keeps a table for back-references.
- **Pump hooks:** only when `Program.Threads` is set, add a call to `__ParPump` right after the IR of `wb.sleep`, `wb_gfx.flip` and `wb.input_line`. **Deviation from spec §4.7** ("when the prelude is present"): a user variable named `channel` must not change a program's IR. To find the emission sites, run `Grep "wb\.sleep|wb_gfx\.flip|input_line" internal/wasbas/lower`.
- **Notes:**
  - `Thread(Of R)` instances are allocated through `allocFunc` of the instance class (`classes.go:67-80`) and their `New()`.
  - `ThreadBase.__Start` is called by its IR name.
  - Field index = `Field.Index + 1` (`classes.go:43-53`).
- **Test:** `TestThreadLowering` in `lower/threads_test.go` lowers `thread_basic.bas` at L1. Assertions:
  - `ir.Verify` passes;
  - `m.ParRoot().Name == "$par_root"`;
  - `$par_dispatch`, `$par_start_1`, `$par_run_1`, `$enc_obj` and `$dec_obj` exist;
  - lowering `fn_paramarray.bas` gives `ParRoot() == nil` and no function name starts with `$par_`.

  The conformance case is committed here and stays red until T9:

  `thread_basic.bas`:
  ```basic
  ' thread_basic: results, a copied object cycle, a global snapshot, a Sub thread, failure through Try, Cancel, WaitAll and WaitAny
  Class Node
      Public Value As Integer
      Public Link As Node
  End Class
  Dim Scale As Integer = 3
  Function SumTo(n As Long) As Long
      Dim s As Long = 0
      Dim i As Long
      For i = 1 To n
          s += i
      Next
      Return s
  End Function
  Function Scaled(x As Integer) As Integer
      Return x * Scale
  End Function
  Function RingSum(head As Node) As Integer
      Dim s As Integer = 0
      Dim p As Node = head
      Do
          s += p.Value
          p.Value = 0
          p = p.Link
      Loop Until p Is head
      Return s
  End Function
  Function Divide(a As Integer, b As Integer) As Integer
      Return a \ b
  End Function
  Sub Quiet(n As Integer)
      Dim k As Integer = n * 2
  End Sub
  Dim a = Thread SumTo(1000)
  Dim b = Thread SumTo(2000)
  Print "sums " & a.Result & " " & b.Result
  Dim c = Thread Scaled(7)
  Scale = 100
  Print "scaled " & c.Result & " main " & Scale
  Dim n1 As New Node()
  Dim n2 As New Node()
  n1.Value = 5
  n2.Value = 8
  n1.Link = n2
  n2.Link = n1
  Dim r = Thread RingSum(n1)
  Print "ring " & r.Result & " original " & n1.Value + n2.Value
  Dim q = Thread Quiet(4)
  Print "sub " & q.Result
  Dim d = Thread Divide(1, 0)
  Try
      Print d.Result
  Catch e As ThreadError
      Print "thread error " & e.Number & " line " & e.Line & " " & e.Message
  End Try
  Dim x = Thread SumTo(50)
  x.Cancel()
  Try
      Print x.Result
  Catch e As RuntimeError
      Print "cancelled " & e.Number & " line " & e.Line & " " & e.Message
  End Try
  Dim w1 = Thread SumTo(10)
  Dim w2 = Thread SumTo(20)
  WaitAll w1, w2
  Print "waitall " & w1.Done & " " & w2.Done & " " & w1.Result + w2.Result
  Dim only = Thread SumTo(3)
  Print "waitany " & WaitAny(only) & " " & only.Result
  ```
  `thread_basic.out`:
  ```
  sums 500500 2001000
  scaled 21 main 100
  ring 13 original 13
  sub True
  thread error 11 line 29 Division by zero
  cancelled 80 line 59 Thread was cancelled
  waitall True True 265
  waitany 0 6
  ```
- **Steps:**
  - [ ] Write the test and the case. Add `"thread_", "parallel_"` to `Prefixes`. Run `go test ./internal/wasbas/lower/... -run '(?i)(TestThreadLowering)' -count=1`. Expected red.
  - [ ] Implement.
  - [ ] Run `go test ./internal/wasbas/lower/... -count=1` (TestIRGoldens unchanged; no `-update`), `go test ./internal/wasbas/conformance/... -run '(?i)(TestLoad|TestCorpus)' -count=1` and `go test ./internal/wbapp/... -count=1`. Expected green.
  - [ ] DETECT.
  - [ ] Commit: `bash C:/disposable/wasbas/threads/commit-paths.sh -m "Lower WasBas thread starts with a copy codec, a dispatcher and a worker root" -- internal/wasbas/lower/codec.go internal/wasbas/lower/threads.go internal/wasbas/lower/threads_test.go internal/wasbas/lower/intrinsics.go internal/wasbas/lower/lower.go internal/wasbas/lower/exceptions.go internal/wasbas/conformance/conformance.go internal/wasbas/testdata/conformance/thread_basic.bas internal/wasbas/testdata/conformance/thread_basic.out internal/wbapp/app_test.go`

### T9 Go interpreter instances

- **Files:**
  - Create: `interp/par.go`, `conformance/par_test.go`.
  - Modify: `interp/hostcall.go:14-40,129-136`, `interp/l2.go:81-128`, `interp/exec.go:89-98`, `interp/interp.go:29-46,91-111,125-198`.
- **Depends on:** T8. **Parallel with:** T10.
- **Contract:** spec §6. `Options.Cores int` (0 means 4) is what `cores()` returns.
- **Instances:**
  - Clone `interp` with shared `funcs`, `layouts` and `strs`, and fresh globals, mode, fuel, cont, depth, stmt and errTaken.
  - **Determining step:** read `interp/compile.go` for per-run state in `cfunc`. If it has any, compile per instance.
- **Baton:**
  - One goroutine per instance; only the holder runs.
  - `wait(1)` with an empty queue blocks the instance; `wait(0)` passes one turn round-robin by id, main first.
  - Quantum preemption: after 100,000 steps a non-main instance hands the baton on at the next step boundary. This is deterministic.
  - Step, heap and command budgets are shared.
- **L2:** every instance runs its own driver over its root (main `m.Entry`, workers `m.ParRoot()`), with chaos seed `Seed ^ (id × 0x9E3779B97F4A7C15)`.
- **Messages and errors:**
  - A worker's runtime error becomes an F message.
  - A worker hitting a step, time, memory or output stop, or an internal stop, ends the run.
  - `kill` and the run end reap every goroutine.
- **Deadlock:** main in `wait(1)` while every instance is blocked and every queue is empty → `it.raise(81, it.stmt)`.
- **Dispatch:** `par.go` implements `parCall(h, args) ([]any, bool)`, chained in `hostCall`'s default branch like `g3dCall`.
- **Test:**
  - `thread_basic` conformance green at L0, L1, L2-chaos 1–3 and L2-release.
  - `TestParReapsGoroutines` in `conformance/par_test.go`. It records `runtime.NumGoroutine()`, runs `thread_basic` through `compiler.IR` + `interp.Run` at L1 five times, and then expects the count back at the baseline within 2 s. A second case runs a program whose thread loops forever with `MaxSteps: 200000` and expects `StopStepLimit` and no leak.
  - `TestParCores`: a program printing `CpuCount()` outputs `2` with `Options{Cores: 2}` and `4` with zero options.
- **Steps:**
  - [ ] Write the tests. Run `go test ./internal/wasbas/conformance/... -run '(?i)(TestParReapsGoroutines|TestParCores)' -count=1` and `go test ./internal/wasbas/conformance/... -run 'TestConformance/cases/thread_basic' -count=1`. Expected red: internal "host import wb_par.* cannot run".
  - [ ] Implement.
  - [ ] Run the same commands. Then run `go test ./internal/wasbas/interp/... ./internal/wasbas/conformance/... -count=1 -p 1 -parallel 4`. Expected green (the whole corpus).
  - [ ] DETECT.
  - [ ] Commit: `bash C:/disposable/wasbas/threads/commit-paths.sh -m "Run WasBas threads in the Go interpreter with one goroutine per instance" -- internal/wasbas/interp/par.go internal/wasbas/interp/hostcall.go internal/wasbas/interp/l2.go internal/wasbas/interp/exec.go internal/wasbas/interp/interp.go internal/wasbas/conformance/par_test.go`

### T10 par.js in-thread and Worker modes, Node host, runner

- **Files:** Modify `ui/js/wasbas/runtime/par.js`, `runner.js` (`:326-351` finish, `:375-384` drop, `:412-441` suspend, `:589-606` loading), `scripts/wasbas/node-host.mjs:150-161` and `scripts/wasbas/test-runtime-unit.mjs`.
- **Depends on:** T8. **Parallel with:** T9.
- **Contract:**
  - **Hub:** `R.parHub(host, {makeInstance})`, which `R.modules.par` uses.
  - **Instance factory:**
    - `makeInstance(id)` returns `{start(), resume(), deliver(blob, from), kill()}`.
    - The in-thread factory instantiates `host.wasmModule` with a **worker host**:
      - `R.createHost` with the base modules;
      - `wb.print_str` and `wb.print_zone` forwarded to the main console;
      - a throwing stub (error 73) for every other import listed by `WebAssembly.Module.imports` and missing.
    - It calls `wb_par_worker` / `wb_par_resume`, and maps a thrown `WasBasRuntimeError` to an F blob (`number`, `stmt`, message only for 1000).
    - A non-WasBas error maps to F 28 for a stack overflow and to X otherwise.
  - **Main perform `par`:**
    - In-thread: step the runnable instances in id order; with `block = 1`, repeat until main's queue is non-empty; if all are blocked with empty queues, throw `WasBasRuntimeError(81, stmt)`.
    - Worker mode: a Promise resolved by the next worker message (`block = 1`) or by one MessageChannel turn (`block = 0`).
  - **Worker mode** is used when `typeof Worker === 'function'` and `opts.scriptBase` is set.
    - It creates a blob Worker that runs `importScripts(scriptBase + 'core.js', [data.js], 'par.js')`, or the concatenated `R.workerSources` texts when present (exports).
    - The Worker gets the Module by postMessage.
    - A Worker that fails before `ready` is replaced by an in-thread instance.
    - In runner.js, `env` passes `scriptBase = parentOrigin + '/js/wasbas/runtime/'`.
  - `stat` posts `wb:threads` through `host.onParStat`, which the runner sets to post C11.
  - `finish` and `drop` call `host.parDispose()`. `finish` adds `threads` to `wb:exit` when `host.parStat.running > 0`.
  - node-host passes `wasmModule: module`.
- **Notes:**
  - `runner.js` must stay below 1,100 lines (`test-wasbas.mjs:16`). Put the logic in par.js.
  - par.js must not touch `document`. It sets `mode` for C11.
- **Test:** check `par.js in-thread hub routes, reports from() and detects deadlock` in `test-runtime-unit.mjs`, using a fake `makeInstance`. Assertions:
  - two spawns give ids 1 and 2;
  - `post(1, "Tx")` reaches instance 1, and its reply shows `from() === 1` in main;
  - `kill(2)` then `post(2, …)` is dropped;
  - `wait(1)` with all fakes blocked throws error 81;
  - `stat(1, 2)` calls `onParStat({running: 1, total: 2})`.
- **Steps:**
  - [ ] Write the check. Run `node scripts/wasbas/test-runtime-unit.mjs`. Expected red: `R.parHub` undefined.
  - [ ] Implement.
  - [ ] Run `node scripts/wasbas/test-runtime-unit.mjs && node scripts/wasbas/test-runner-unit.mjs`, then `npm run test:wasbas`. Expected green: Node runs `thread_basic` in-thread with identical output.
  - [ ] DETECT.
  - [ ] Commit: `bash C:/disposable/wasbas/threads/commit-paths.sh -m "Route WasBas thread messages in par.js with in-thread instances and Web Workers" -- ui/js/wasbas/runtime/par.js ui/js/wasbas/runtime/runner.js scripts/wasbas/node-host.mjs scripts/wasbas/test-runtime-unit.mjs`

### T11 IDE status bar, exit hint, browser smoke

- **Files:**
  - Modify: `ui/js/desktop/apps/wasbas/wasbas-run.js:97-145,586-589`, `wasbas.js:185,498-530`, `wasbas-console.js:73-90`.
  - Create: `internal/server/wasbas_threads_browser_test.go`.
- **Depends on:** T10. **Parallel with:** none.
- **Contract:**
  - `checkIncoming` handles `wb:threads` (C11) and emits `onThreads({running, total, mode})`.
  - The `wb:exit` payload passes `threads`.
  - The IDE status bar shows `t('wasbas.run.threads', …)` while `running > 0` and sets `data-threads-mode` on `.wb-app`.
  - The console prints one `threads_stopped` line when `exit.threads > 0`.
- **Test:** `TestWasBasThreadsBrowser`, gated by `AURAGO_RUN_BROWSER_SMOKE=1`, using the helpers of `wasbas_export_browser_test.go` (`wbnbPage`, `wbnbWait`, `wbnbClick`).
  - Subtest `ide`:
    1. Put a program with two `CountPrimes(lo, hi)` threads (1–2,500,000 and 2,500,001–5,000,000) into the editor.
    2. Run it, with a MutationObserver recording the status texts.
    3. Assertions: the stdout total equals 348,513; a status text matched `^Threads: [12]/2$`; `.wb-app` has `data-threads-mode="workers"`.
  - Subtest `stopped`: `Thread Spin()` (an endless loop that only adds), then `Print "end"`. Assertion: the console shows the `threads_stopped` text with count 1.
- **Steps:**
  - [ ] Write the test. Run `AURAGO_RUN_BROWSER_SMOKE=1 go test ./internal/server -run '(?i)(TestWasBasThreadsBrowser)' -count=1 -timeout 30m`. Expected red: no status text.
  - [ ] Implement.
  - [ ] Rerun the same command, plus `go test ./ui -run '(?i)(TestWasBasTranslations|TestWasBasRegistration)' -count=1`. Expected green.
  - [ ] DETECT.
  - [ ] Commit: `bash C:/disposable/wasbas/threads/commit-paths.sh -m "Show running WasBas threads in the IDE status bar and the exit hint" -- ui/js/desktop/apps/wasbas/wasbas-run.js ui/js/desktop/apps/wasbas/wasbas.js ui/js/desktop/apps/wasbas/wasbas-console.js internal/server/wasbas_threads_browser_test.go`

---

## Stage 2 — Channel

### T12 Channel(Of T), broker, deadlock case

- **Files:**
  - Modify: `prelude/threads.bas`, `prelude/prelude.go` (Names already contains Channel), `sema/threads.go` (`copyable` accepts Channel instances), `internal/server/wasbas_threads_browser_test.go`.
  - Create: `testdata/conformance/thread_channel.bas/.out`, `thread_deadlock.bas/.out`.
- **Depends on:** T11. **Parallel with:** none.
- **Contract:** C2 tags S, Q, V and N; C4 Channel.
  - **Main side:** a queue per id. `Send` appends a V-shaped blob, or answers the oldest pending Q (mode 1) of a worker with a V. A Q with mode 0 on an empty queue gets N.
  - **Worker side:** `Send` posts S. `Receive` posts Q 1, then loops `__ParWait(1)` + `__ParRecv` until it gets the V for that channel. `Available` posts Q 0 and returns True on V, which it keeps in a one-slot local cache for the next Receive, and False on N.
  - **Ids:** `__parSelf × 1048576 + counter`.
- **Notes:** a single sender per channel keeps the order deterministic. Error 81 comes from T9/T10.
- **Test:** `thread_channel.bas`:
  ```basic
  ' thread_channel: a producer and a consumer thread, channels as arguments, objects on a channel, Available
  Class Item
      Public Name As String
      Public Count As Integer
  End Class
  Sub Producer(ch As Channel(Of String), n As Integer)
      Dim i As Integer
      For i = 1 To n
          ch.Send "item " & i
      Next
      ch.Send ""
  End Sub
  Function Collect(src As Channel(Of String), dst As Channel(Of Item)) As Integer
      Dim total As Integer = 0
      Dim s As String = src.Receive()
      Do While s <> ""
          Dim obj As New Item()
          obj.Name = UCase(s)
          obj.Count = Len(s)
          dst.Send obj
          total += 1
          s = src.Receive()
      Loop
      Return total
  End Function
  Dim words As New Channel(Of String)
  Dim items As New Channel(Of Item)
  Print "empty " & words.Available
  Dim p = Thread Producer(words, 3)
  Dim c = Thread Collect(words, items)
  Dim k As Integer
  For k = 1 To 3
      Dim got As Item = items.Receive()
      Print got.Name & " " & got.Count
  Next
  Print "collected " & c.Result & " producer " & p.Result
  Dim local As New Channel(Of Integer)
  local.Send 41
  Print "local " & local.Available & " " & (local.Receive() + 1) & " " & local.Available
  ```
  `thread_channel.out`:
  ```
  empty False
  ITEM 1 6
  ITEM 2 6
  ITEM 3 6
  collected 3 producer True
  local True 42 False
  ```
  `thread_deadlock.bas` (`.out` is an empty file):
  ```basic
  ' thread_deadlock: main waits on a channel that no thread will fill
  ' expect-error: 81 @ 8
  Sub Idle(ch As Channel(Of Integer))
      Dim v As Integer = ch.Receive()
  End Sub
  Dim ch As New Channel(Of Integer)
  Thread Idle(ch)
  Print ch.Receive()
  ```
  The browser test gets subtest `channel`: a producer/consumer program in the IDE. Assertion: stdout is three lines in order.
- **Steps:**
  - [ ] Write the cases. Run `go test ./internal/wasbas/conformance/... -run 'TestConformance/cases/(thread_channel|thread_deadlock)' -count=1`. Expected red: compile errors (no Channel).
  - [ ] Implement.
  - [ ] Rerun. Then run `go test ./internal/wasbas/sema/... ./internal/wasbas/conformance/... -count=1 -p 1 -parallel 4`, `npm run test:wasbas`, and `AURAGO_RUN_BROWSER_SMOKE=1 go test ./internal/server -run '(?i)(TestWasBasThreadsBrowser)' -count=1 -timeout 30m`. Expected green.
  - [ ] DETECT.
  - [ ] Commit: `bash C:/disposable/wasbas/threads/commit-paths.sh -m "Add WasBas channels between threads with a broker in the main program" -- internal/wasbas/prelude/threads.bas internal/wasbas/sema/threads.go internal/wasbas/testdata/conformance/thread_channel.bas internal/wasbas/testdata/conformance/thread_channel.out internal/wasbas/testdata/conformance/thread_deadlock.bas internal/wasbas/testdata/conformance/thread_deadlock.out internal/server/wasbas_threads_browser_test.go`

---

## Stage 3 — Parallel For

### T13 Sema for Parallel For

- **Files:**
  - Modify: `sema/threads.go`, `sema/info.go` (`RoleParallel`), `sema/lambdas.go:76-135,240-281`, `sema/stmts.go:281`.
  - Create: `testdata/sema/threads_parallel.bas`.
- **Depends on:** T12. **Parallel with:** none.
- **Contract:**
  - The body is checked as a `RoleParallel` Proc whose `Parent` is the enclosing procedure (lambda path).
  - The capture variant records `Captures` without setting `Symbol.Captured`, so parent variables stay unboxed.
  - Classification of the body's writes:
    - **body locals:** symbols whose `Proc` is the parallel proc;
    - **inner For variables:** written only as the control variable of an inner For;
    - **reductions:** written only in the forms of spec §2.3 and read nowhere else in the body;
    - **row writes:** `a(v, …)` where the first subscript is the bare loop variable.

    Any other write is WB2607.
  - A written array used in any other way is WB2609. Exception: `LBound`/`UBound` with a constant dimension ≥ 2.
  - Exits and lambdas are WB2606; a loop variable that is not Integer or Long is WB2608.
  - The loop's ParKind gets `Captures`, `Arrays`, `Reductions` and `Locals` (inner For variables), and `Reads` from the body's call graph (T7 walk, rules 2.4 apply).
  - In QB files, WB4103 only.
  - Spans as in C8: the user sees the mark on the line that must change.
- **Test:** `threads_parallel.bas`:
  ```basic
  ' threads_parallel: the Parallel For rules WB2606-WB2609 (threads design section 2.3)
  Dim a(9) As Integer
  Dim m(9, 3) As Integer
  Dim g As Integer
  Dim s As Long
  Dim i As Integer
  Dim d As Double
  Dim k As Integer
  Parallel For i = 0 To 9
      If i = 5 Then Exit For ' expect: WB2606 @10:19
  Next
  Parallel For i = 0 To 9
      g = i ' expect: WB2607 @13:5
  Next
  Parallel For d = 0 To 9 ' expect: WB2608 @15:1
      s += 1
  Next
  Parallel For i = 1 To 9
      a(i) = a(i - 1) ' expect: WB2609 @19:12
  Next
  Parallel For i = 0 To 9
      Dim f = Function(x As Integer) x + i ' expect: WB2606 @22:13
  Next
  Parallel For i = 0 To 9
      Dim t As Integer = i * 2
      For k = 0 To 3
          m(i, k) = t + k + UBound(m, 2)
      Next
      s += t
  Next
  Parallel For i = 0 To 9
      s += i ' expect: WB2607 @32:5
      Print s
  Next
  ```
- **Steps:**
  - [ ] Write the file. Run `go test ./internal/wasbas/sema/... -run '(?i)(TestExpect)' -count=1`. Expected red.
  - [ ] Implement.
  - [ ] Run `go test ./internal/wasbas/sema/... -count=1` and `go test ./internal/wasbas/lower/... -run '(?i)(TestIRGoldens)' -count=1`. Expected green and unchanged.
  - [ ] DETECT.
  - [ ] Commit: `bash C:/disposable/wasbas/threads/commit-paths.sh -m "Check the WasBas Parallel For rules and reductions in sema" -- internal/wasbas/sema/threads.go internal/wasbas/sema/info.go internal/wasbas/sema/lambdas.go internal/wasbas/sema/stmts.go internal/wasbas/testdata/sema/threads_parallel.bas`

### T14 Lowering and prelude for Parallel For

- **Files:**
  - Create: `lower/parallel.go`, `testdata/conformance/parallel_for.bas/.out`.
  - Modify: `lower/codec.go` (slices), `lower/threads.go` (`$par_run_k` for loops), `lower/stmt.go:114-136` (symbol remap inside the outlined body), `prelude/threads.bas` (C5 loop procedures, UseCores).
- **Depends on:** T13. **Parallel with:** none.
- **Contract:** C2 C and D messages; C5; C6 `<parent>$par<k>`, `$enc_slice_`/`$dec_slice_`.
- **Site:**
  1. Evaluate start, end and step once. Compute n (0 means skip all) and K = min(n, 64).
  2. `caps = $par_start_k(captures…)`, which holds enc(captures) + enc(snapshot).
  3. `__ParLoopOpen(k, K)`.
  4. For each c: build the C message without self, with the clamped slice rows `[max(lb, vmin) .. min(ub, vmax)]` of each written array, and call `__ParLoopChunk(c, msg)`.
  5. `__ParLoopWait()`.
  6. For c = 0…K−1: `__ParLoopResult(c)`. Merge the reductions in chunk order (`+=`/`-=` add the partial; `*=` multiplies; Min/Max combine) and apply `$dec_slice_` to each array.
  7. `__ParLoopClose()`. Set the loop variable to its sequential end value.
- **Outlined body:**
  - Reductions start at their identity: 0, 1, or the value of s before the loop for Min/Max.
  - Inner For variables and reductions map to fresh locals; captured locals map to params; written arrays map to the slice params.
  - Its epilogue writes enc(reductions) + the slices to `out`.
- **`$par_run_k` for loops:**
  - Worker mode: decode the snapshot into globals and `rt_rnd_set(seed)`.
  - Inline (self −1): skip the snapshot, save `$rt_rng0..3` and `$rt_rnd_last` into locals before `rt_rnd_set` and restore them after.
  - Reply: `"D" + loop + chunk + …`.
- **Prelude:** `UseCores` caps the loop workers. Inline mode applies when `__parSelf > 0` or when no worker can be obtained.
- **Test:** `parallel_for.bas`:
  ```basic
  ' parallel_for: sum and Max reductions, written rows, loop variables after the loop, UseCores 1 against all cores, the lowest failing chunk
  Function Cell(y As Integer, x As Integer) As Integer
      Return y * 10 + x
  End Function
  Function Check(y As Integer) As Integer
      If y = 70 Or y = 30 Then Return 1 \ (y - y)
      Return y
  End Function
  Dim grid(99, 9) As Integer
  Dim total As Long
  Dim best As Integer
  Dim pass As Integer
  Dim y As Integer
  Dim x As Integer
  For pass = 1 To 2
      If pass = 1 Then UseCores 1 Else UseCores CpuCount()
      total = 0
      best = -1
      Parallel For y = 0 To 99
          For x = 0 To 9
              grid(y, x) = Cell(y, x)
              total += grid(y, x)
              best = Max(best, grid(y, x))
          Next
      Next
      Print "pass " & pass & " total " & total & " best " & best & " y " & y & " x " & x
      Print "rows " & grid(0, 0) & " " & grid(50, 5) & " " & grid(99, 9)
  Next
  Dim hits As Integer
  Parallel For y = 99 To 0 Step -3
      hits += 1
  Next
  Print "step " & hits & " y " & y
  Try
      Parallel For y = 0 To 99
          total += Check(y)
      Next
  Catch e As RuntimeError
      Print "failed " & e.Number & " line " & e.Line
  End Try
  ```
  `parallel_for.out`:
  ```
  pass 1 total 499500 best 999 y 100 x 0
  rows 0 505 999
  pass 2 total 499500 best 999 y 100 x 0
  rows 0 505 999
  step 34 y -3
  failed 11 line 6
  ```
- **Steps:**
  - [ ] Write the case. Run `go test ./internal/wasbas/conformance/... -run 'TestConformance/cases/parallel_for' -count=1`. Expected red: internal panic in lowering (`unknown statement`) or a missing prelude procedure.
  - [ ] Implement.
  - [ ] Rerun. Then run `go test ./internal/wasbas/lower/... ./internal/wasbas/conformance/... -count=1 -p 1 -parallel 4` (TestIRGoldens unchanged) and `npm run test:wasbas`. Expected green.
  - [ ] DETECT.
  - [ ] Commit: `bash C:/disposable/wasbas/threads/commit-paths.sh -m "Run WasBas Parallel For in fixed chunks on worker instances" -- internal/wasbas/lower/parallel.go internal/wasbas/lower/codec.go internal/wasbas/lower/threads.go internal/wasbas/lower/stmt.go internal/wasbas/prelude/threads.bas internal/wasbas/testdata/conformance/parallel_for.bas internal/wasbas/testdata/conformance/parallel_for.out`

---

## Stage 4 — Exports, docs, demo

### T15 Exports and CSP (security-agent reviews this task)

- **Files:**
  - Modify: `ui/js/desktop/apps/wasbas/wasbas-export.js:9-13,115-168,179`, `internal/wbserver/server.go:89`, `internal/server/wasbas_threads_browser_test.go`.
- **Depends on:** T14. **Parallel with:** T16, T17.
- **Contract:**
  - **POLICY:** insert `worker-src blob:; ` before `base-uri`. The `connect-src data: blob:` replace at `:179` must still match.
  - **wbserver header:** append `worker-src blob:;` before `frame-ancestors`.
  - **Runtime list:** `uses('wb_par')` adds `script('par', 'runtime', true)`, plus one inline script `WasBasRuntime.workerSources = {core, data?, par}` built from the fetched texts. Use `JSON.stringify(text).replace(/</g, '\x5cu003c')` (Write-tool trap: write the escape as `\x5cu003c`).
  - `RUN_LABELS` gets `threads` and `threads_stopped`.
- **Notes:**
  - The export page has an opaque origin, and the blob Worker inherits its policy. Verified in Chrome 159 (spec §15).
  - `wasbas-run.js` is reused by the export bridge, so T11's handling already applies.
- **Test:** subtest `export` in `TestWasBasThreadsBrowser`:
  1. Export the `thread_basic` program with the capture pattern of `wasbas_export_browser_test.go:20-32`.
  2. Write the HTML to `t.TempDir()`.
  3. Open `file://…`.
  4. Assertions: stdout equals `thread_basic.out`; the runner reports `mode=workers`; the console has no CSP violation (listen for `securitypolicyviolation`).
- **Steps:**
  - [ ] Write the subtest. Run `AURAGO_RUN_BROWSER_SMOKE=1 go test ./internal/server -run '(?i)(TestWasBasThreadsBrowser|TestWasBasExportBrowser)' -count=1 -timeout 30m`. Expected red: the Worker is blocked or not found.
  - [ ] Implement.
  - [ ] Rerun, plus `go test ./internal/wbserver/... -count=1`. Expected green.
  - [ ] Security-agent review.
  - [ ] DETECT.
  - [ ] Commit: `bash C:/disposable/wasbas/threads/commit-paths.sh -m "Run WasBas threads in exported HTML with worker-src blob" -- ui/js/desktop/apps/wasbas/wasbas-export.js internal/wbserver/server.go internal/server/wasbas_threads_browser_test.go`

### T16 Handbook (docs-agent)

- **Files:** the handbook chapter source under `documentation/wasbas-manual/`, `documentation/wasbas.md`, and the regenerated `ui/wasbas-manual/*`.
- **Depends on:** T14. **Parallel with:** T15, T17.
- **Contract:** spec §13 documentation. The chapter "Threads" covers:
  - Thread, Channel and Parallel For;
  - each rule of §2.4 with its WB code, and WB2601–WB2609 with examples;
  - errors 80 and 81;
  - determinism, limits, and the dependency between queued threads.

  Reference entries:
  - `ThreadBase`, `ThreadBase.Done`, `ThreadBase.Wait`, `ThreadBase.Cancel`, `ThreadBase.New`;
  - `Thread`, `Thread.Result`;
  - `ThreadError`, `ThreadError.New`, `ThreadError.Message`;
  - `Channel`, `Channel.New`, `Channel.Send`, `Channel.Receive`, `Channel.Available`;
  - `WaitAll`, `WaitAny`, `CpuCount`, `UseCores`.

  `documentation/wasbas.md` lists the `wb_par` rows 307–314 and the export policy.
- **Determining step:** `Glob documentation/wasbas-manual/**` and read `manual.json` for the chapter list format. Add the chapter in the same format.
- **Test:** `TestCoverage` (red since T1) turns green.
- **Steps:**
  - [ ] Run `go test ./internal/wasbas/manual/... -run '(?i)(TestCoverage)' -count=1`. Expected red: missing entries (wb2601 …, rt80, threadbase …).
  - [ ] Write the docs.
  - [ ] Run `npm run build:wasbas-manual`.
  - [ ] Run `go test ./internal/wasbas/manual/... -count=1` and `npm run test:wasbas-manual`. Expected green.
  - [ ] DETECT.
  - [ ] Commit: `bash C:/disposable/wasbas/threads/commit-paths.sh -m "Document WasBas threads, channels and Parallel For in the handbook" -- <every changed documentation/ and ui/wasbas-manual/ file listed by git status>`

### T17 Ray Cores demo program

- **Files:** Create `internal/wasbas/examples/raycores/main.bas`, `shade.bas`, `meta.json`, `expect.json`, `expect.out`, `expect.log`.
- **Depends on:** T14. **Parallel with:** T15, T16.
- **Contract:** spec §13 demo.
  - **Rendering:**
    - A pure `Shade(x As Integer, y As Integer) As Integer`, with the scene in constants and a read-only global array. No global writes.
    - `Parallel For y` fills `img(y, x)` at 320×180.
    - Main draws with SetPixel into `CreateImage(320, 180)` and a scaled `DrawSprite` (`raytracer/main.bas:21,40-41`).
  - **Controls:**
    - keys 1–8 call `UseCores n`;
    - B measures a one-core baseline frame in the same run;
    - space pauses.
  - **HUD:**
    - render ms via `Timer` around the Parallel For;
    - speed-up = baseline ÷ current;
    - `--` when either time is 0, which is what the Go interpreter's virtual clock gives.
  - **Gallery rules** (`examples_test.go:104-111`): ≤ 300 lines per `.bas`, no `Rnd`.
- **Notes:**
  - The meta.json schema follows `raytracer/meta.json` (order 48, tags include `performance`).
  - The output must not include `CpuCount()`.
- **Test:** the gallery runs at L1 and L2 in `examples_test.go`.
- **Steps:**
  - [ ] Write `meta.json` and `expect.json` (frames 3). Run `go test ./internal/wasbas/examples/... -count=1`. Expected red: the demo is missing from galleryIDs and the count is 47.
  - [ ] Implement the program.
  - [ ] Run `go test ./internal/wasbas/examples/... -run '(?i)(raycores)' -update -count=1` and inspect `expect.out`/`expect.log` (HUD shows `--`, deterministic frames).
  - [ ] Continue in T18 for the bookkeeping; commit after T18's green run.
  - [ ] DETECT.
  - [ ] Commit: `bash C:/disposable/wasbas/threads/commit-paths.sh -m "Add the Ray Cores Parallel For demo to the WasBas gallery" -- internal/wasbas/examples/raycores/main.bas internal/wasbas/examples/raycores/shade.bas internal/wasbas/examples/raycores/meta.json internal/wasbas/examples/raycores/expect.json internal/wasbas/examples/raycores/expect.out internal/wasbas/examples/raycores/expect.log`

### T18 Gallery bookkeeping and screenshot review

- **Files:** Modify:
  - `examples/examples_test.go:70,75` (append `raycores`; 48);
  - `ui/js/desktop/apps/wasbas/wasbas-examples.js:15` (performance += `raycores`);
  - `internal/server/wasbas_app_browser_test.go:337` (48);
  - `internal/wasbas/AGENTS.md:11,18`;
  - the generated gallery archive (`go generate ./internal/wasbas/examples`).
- **Depends on:** T17. **Parallel with:** T19.
- **Notes:**
  - First run `git ls-files -v internal/wasbas/AGENTS.md`:
    - lowercase `h` (assume-unchanged): report to the coordinator, do not commit the file;
    - not tracked: edit it and skip the commit;
    - tracked normally: commit it.
- **Test:** `go test ./internal/wasbas/examples/... -count=1` and `AURAGO_RUN_BROWSER_SMOKE=1 go test ./internal/server -run '(?i)(TestWasBasAppBrowser|TestWasBasApplicationGalleryBrowser)' -count=1 -timeout 30m`.
- **Screenshot review:**
  - Capture at 4+ cores in the IDE; save under `C:/disposable/wasbas/threads/shots/`.
  - The review checks: the image is rich and the HUD readable; speed-up > 1 after B; switching cores is visibly live.
  - This is a "mindblowing" showcase check. Iterate on `shade.bas` until it passes.
- **Steps:**
  - [ ] Edit the lists. Run `go generate ./internal/wasbas/examples`.
  - [ ] Run the tests. Expected green.
  - [ ] Screenshot review.
  - [ ] DETECT.
  - [ ] Commit: `bash C:/disposable/wasbas/threads/commit-paths.sh -m "List Ray Cores as WasBas gallery demo 48" -- internal/wasbas/examples/examples_test.go ui/js/desktop/apps/wasbas/wasbas-examples.js internal/server/wasbas_app_browser_test.go <generated archive path from git status> [internal/wasbas/AGENTS.md]`

### T19 SetPixel tail measurement (decision only)

- **Depends on:** T17. **Parallel with:** T18.
- **Steps:**
  - [ ] In the IDE at 8 cores (or `CpuCount()` if lower), temporarily add HUD timing around the SetPixel loop in a scratch copy in `C:/disposable/wasbas/threads/` (not in the repo). Record the presentation ms and the frame ms over 100 frames.
  - [ ] Outcome ≤ 30% of the frame: record the numbers in the stage report; no code change.
  - [ ] Outcome > 30%: stop and report the numbers to the coordinator. A bulk `SetPixels` builtin needs its own design (out of scope here).

---

### T20 F1 reference topic and editor highlighting

- **Files:**
  - Modify: `internal/wasbas/reference/topics_lang.go` (one new topic appended to `langTopics`), `internal/wasbas/reference/reference_test.go` only if it pins the topic count or order.
  - Modify, only if step 1 says so: `ui/js/desktop/apps/wasbas/wasbas-lang.js`.
- **Depends on:** T14 (the example must compile). **Parallel with:** T15, T16, T17.
- **Contract:**
  - A topic with `ID: "threads"`, `Title: "Threads, channels and Parallel For"` and `Keywords: Thread, Parallel For, Channel, WaitAll, WaitAny, CpuCount, UseCores, ThreadError`. Its body states, in four short paragraphs: how to start a thread and read `Result`; `Done`, `Wait`, `Cancel`; copies instead of shared data and what only the main program may do; the write rules of `Parallel For`. Its example is the first example of spec §2.5 completed to a runnable program that prints one line, with no diagnostic at L1 (the convention stated at `reference/topics_lang.go:3-5`).
  - F1 on `Thread`, `Parallel`, `Channel`, `WaitAll`, `WaitAny`, `CpuCount`, `UseCores` opens this topic.
  - The editor colours `Thread` (before a name) and `Parallel` (before `For`) as keywords, and the prelude API names the way it colours `List` and `Map` today.
- **Notes:** `reference.build` takes its keyword list from `lexer.Keywords()` (`reference/reference.go:91`), which holds reserved words only; `Thread` and `Parallel` are contextual and must NOT become reserved words.
- **Test:** the existing `go test ./internal/wasbas/reference/... -count=1` (it compiles every topic example and checks the search index); add no new test.
- **Steps:**
  - [ ] Determine how contextual words and prelude names get their colour today: `grep -n "Each\|Overridable\|\"list\"\|prelude" ui/js/desktop/apps/wasbas/wasbas-lang.js internal/wasbas/reference/reference.go`. If they come from topic `Keywords` or from a list in `reference.go`, the new topic is enough. If `wasbas-lang.js` holds its own contextual list, add `thread` and `parallel` there, with the same look-ahead rule the file uses for the other contextual words.
  - [ ] Add the topic. Run `go test ./internal/wasbas/reference/... -count=1`. Expected green; a red run names the failing example line.
  - [ ] Run `go test ./ui -run '(?i)(wasbas)' -count=1` if `wasbas-lang.js` changed.
  - [ ] DETECT.
  - [ ] Commit: `bash C:/disposable/wasbas/threads/commit-paths.sh -m "Add the WasBas threads reference topic and editor highlighting" -- internal/wasbas/reference/topics_lang.go` (add `internal/wasbas/reference/reference_test.go` and `ui/js/desktop/apps/wasbas/wasbas-lang.js` to the list only if they changed).

---

## Stage reviews

**Stage 1 (after T11, reader-agent):**
- Byte identity: TestIRGoldens was never run with `-update`, and no `$par_` function appears for programs without threads.
- The codec restores cids on every exit path, including error 5 and error 7.
- The baton cannot deadlock or leak goroutines, and quantum preemption is deterministic.
- WB2601–2605 report at the Thread site, and prelude exemptions apply only to WB2602.
- par.js never touches the DOM, and blob data never enters the command log.

**Stage 2 (after T12):**
- One sender per channel gives FIFO order on every host.
- `Available` in a worker caches the received V; no value is lost or duplicated.
- Error 81 is raised at main's waiting statement in Go and in Node.

**Stage 3 (after T14):**
- Chunk boundaries, seeds and merge order do not depend on `UseCores` or host cores.
- Inline mode restores the RNG and never decodes a snapshot over live globals.
- Slices are clamped to the array bounds, and an out-of-range row raises 9 at the body line.
- Reductions on `-=` merge by addition, and Min/Max start from the pre-loop value.

**Stage 4 (after T20):**
- The export policy adds only `worker-src blob:`, and the security-agent findings are resolved.
- Handbook coverage is complete again.
- The demo passes the screenshot review and the gallery tests at 48.

---

## Exit checklist (spec §14)

**Stage 1**
- [ ] `go test ./internal/wasbas/conformance/... -run 'TestConformance/cases/thread_basic' -count=1` passes at L0, L1, L2-chaos 1–3 and L2-release.
- [ ] `npm run test:wasbas` passes (Node runs `thread_basic` in-thread).
- [ ] `AURAGO_RUN_BROWSER_SMOKE=1 go test ./internal/server -run '(?i)(TestWasBasThreadsBrowser)' -count=1 -timeout 30m`: subtest `ide` shows `Threads: n/2` with `mode=workers`.
- [ ] The `thread_basic` output line `thread error 11 line 29` proves that a re-raised failure points at the thread function's line.
- [ ] `go test ./internal/wasbas/lower/... -run '(?i)(TestIRGoldens)' -count=1` passes without `-update`.

**Stage 2**
- [ ] `go test ./internal/wasbas/conformance/... -run 'TestConformance/cases/(thread_channel|thread_deadlock)' -count=1` and `npm run test:wasbas` pass.
- [ ] Browser subtest `channel` passes.
- [ ] `thread_deadlock` expects 81 at line 8 in the Go interpreter.

**Stage 3**
- [ ] `go test ./internal/wasbas/conformance/... -run 'TestConformance/cases/parallel_for' -count=1` passes, with identical `pass 1` and `pass 2` lines (UseCores 1 against CpuCount).
- [ ] `go test ./internal/wasbas/sema/... -run '(?i)(TestExpect)' -count=1` passes, including `threads_parallel`.
- [ ] `go test ./internal/server -run '(?i)(TestWasBasCheckReportsDiagnosticsAndIndex)' -count=1` passes. The live checker path is `compiler.Check`, so WB26xx shows in the editor.

**Stage 4**
- [ ] Browser subtest `export` passes from `file://`.
- [ ] `go test ./ui -run '(?i)(TestWasBasTranslations)' -count=1` passes (exit hint keys in 16 locales).
- [ ] `npm run build:wasbas-manual`, `go test ./internal/wasbas/manual/... -count=1` and `npm run test:wasbas-manual` pass.
- [ ] `go test ./internal/wasbas/reference/... -count=1` passes with the `threads` topic.
- [ ] `go test ./internal/wasbas/examples/... -count=1` passes with 48 demos, and the screenshot review shows a speed-up > 1 at 4+ cores.
- [ ] Final package sweep: `go test ./internal/wasbas/... ./internal/wbapp/... ./internal/wbserver/... -count=1 -p 1 -parallel 4`.

---

## Out of scope

- Shared memory, locks, atomics and Channel `Close`.
- Threads in QB files and in server actions (rejected with a clear message).
- Drawing, sound, input, windows, files, network, `Sleep` and `Timer` inside threads.
- Preserving user exception classes across threads (only the number, message and line travel).
- Copying Function values, Thread handles across threads, and nested thread starts.
- Preemption of Release busy loops in the in-thread JS fallback.
- Verifying real Workers in browsers other than Chrome and Edge 159; where a Worker fails to start, the runtime falls back to in-thread instances.
- A bulk `SetPixels` builtin (T19 only measures).
- Editor completion for `Thread` and `Parallel` (highlighting and F1 are T20).
- Pushing, deploying, and a `--cores` flag for `wasbas-dev`.
