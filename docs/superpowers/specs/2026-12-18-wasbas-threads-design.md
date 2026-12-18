# WasBas threads — design

Paths are relative to the repository root; package names without a folder are below `internal/wasbas/`. File:line references are from the architecture findings of 2026-12-18. Anything not verified is listed in section 15.

## 0 Summary, goals, non-goals

WasBas gets real parallel threads.

- A thread is a second instance of the same Wasm module, with its own heap. In the browser it runs in a Web Worker. In Node, in a browser without Workers and in the Go interpreter, it runs as another instance in the same process.
- Threads never share memory. Arguments, results, channel values and the globals a thread reads are copied.
- The scheduler, channels, the `Parallel For` chunk logic and the copy codec are BASIC prelude code and generated IR, so they run in Wasm. JS and Go only move opaque messages.

**Goals**
- One-line thread start: `Thread F(args)`.
- Simple management: Done, Wait, Cancel, Result, WaitAll, WaitAny.
- Channels between threads.
- A data-parallel `Parallel For` that gives the same result on every machine.
- The same program runs, with the same results, in the IDE, in exports, in Node and in the Go interpreter.
- Programs that use no threads compile byte-identically to today.

**Non-goals (v1)**
- Shared memory, locks and atomics.
- Threads in QB dialect files or in server actions.
- Drawing, sound, input and windows from threads.
- Preserving user exception classes across a thread boundary.
- Channel `Close`.
- Copying Function values.
- Preempting an in-thread fallback instance in Release builds: like the main program today, a Release loop without host calls does not yield.

## 1 User decisions

On 2026-12-18 the user approved this design with real parallel threads ("Freigeben"). Coroutines (cooperative tasks on one core) were offered and not chosen.

The approved user-facing shape:
- `Thread <call>`;
- `t.Result`, `t.Done`, `t.Wait`, `t.Cancel`, `WaitAll`, `WaitAny`, `CpuCount()`;
- `Channel(Of T)`;
- `Parallel For` with element writes and reductions;
- copy semantics;
- a compile error when a thread writes a global;
- a main-only list;
- a status-bar indicator;
- a sequential fallback;
- `worker-src blob:` in exports;
- a real-time ray tracer demo.

## 2 Language

### 2.1 Thread

`Thread <call>` is a contextual form, valid as a statement or as an expression.

- The call must target a module-level Function or Sub. Qualified names of imported modules and generic procedure instances are allowed.
- Not allowed: methods, lambdas, function values, and procedures with ByRef parameters.
- A Function `F As R` gives `Thread(Of R)`. A Sub gives `Thread(Of Boolean)`, whose Result is True.
- As a statement, the thread starts and its handle is discarded.
- `Thread` followed by a name always means a thread start. A user Sub named `Thread` can still be called as `Thread(x)` or `Call Thread x`.

**`ThreadBase`** (non-generic prelude class, base of every `Thread(Of R)`):

| Member | Meaning |
|---|---|
| `Done As Boolean` (read-only property) | True when finished, failed or cancelled. When nothing is pending it yields one event-loop turn, so polling loops make progress. |
| `Wait()` | Waits until Done. Never raises the thread's own error (that is what `Result` does). A deadlock still ends the program with error 81 here. |
| `Cancel()` | Stops the thread at once, even in an endless loop. The thread becomes cancelled. |

**`Thread(Of R)`** adds `Result As R`. Result waits for the thread, returns its value, and re-raises a failure as a `ThreadError`.

**`ThreadError`** inherits `RuntimeError`.
- `Number`, `Message`, `Line` and `File` describe the original error inside the thread.
- For a cancelled thread, Number is 80 and the location is the statement that read Result.
- It can be caught with `Try … Catch e As ThreadError` or `Catch e As RuntimeError`.

**Waiting on several threads**
- `WaitAll(ParamArray ts() As ThreadBase)` waits for all of them.
- `WaitAny(ParamArray ts() As ThreadBase) As Integer` returns the 0-based index of the first finished thread.

**Cores**
- `CpuCount() As Integer` gives the core count the host reports: `navigator.hardwareConcurrency` in the browser, 4 in the Go interpreter by default.
- `UseCores n` caps the workers that `Parallel For` uses (1..CpuCount; the default is CpuCount). It never changes results.

These are prelude Public procedures, not builtins.

### 2.2 Channel(Of T)

`Dim ch As New Channel(Of String)` creates an unbounded FIFO.

| Member | Meaning |
|---|---|
| `Send v` | Copies v into the channel. |
| `Receive() As T` | Waits for a value. |
| `Available As Boolean` | True when Receive would not wait. |

- Channels can be passed to threads as arguments.
- T must be copyable (section 3).

### 2.3 Parallel For

`Parallel For v = a To b [Step s] … Next` runs the iterations in chunks on several workers.

1. The loop variable is Integer or Long. Any Step is allowed.
2. `Exit For`, `Return`, `GoTo` out of the body, and `End` are compile errors. A lambda inside the body is a compile error in v1.
3. The body may write:
   - variables declared in the body;
   - control variables of inner `For` loops (each chunk has its own; after the loop they keep the value they had before it);
   - reductions on a variable s that the body reads nowhere else: `s += e`, `s -= e`, `s *= e`, `s = s + e`, `s = s * e`, `s = Min(s, e)`, `s = Max(s, e)`;
   - elements `a(v, …)` whose first index is exactly the loop variable.
4. A written array may only be used as `a(v, …)` in the body, for reading or writing. Passing it, assigning it or another first index are compile errors. `LBound` and `UBound` of a written array are allowed for the second and later dimensions only.
5. Every other write the compiler can see is a compile error. This covers other array elements, member assignment on a captured object, `ReDim`, whole-array assignment and global writes.
6. After the loop, the loop variable holds its sequential end value.
7. Errors: the loop raises the error of the lowest failing chunk.
8. Nested inside a thread, or when no worker can be started, the same chunks run inline in order. The result is the same.

### 2.4 Rules for code that runs in a thread

Thread code means the call graph of a thread function or of a `Parallel For` body, including overrides and the lambdas created inside it. In thread code:

- **No writes to module-level variables, Shared fields or Statics.** The error suggests `Return` or a `Channel`.
- **No `Thread` start**, and no `Read` or `Restore`.
- **No parameter, result or read global whose type contains a Function type.**
- **Main only:** drawing, sound, input, windows and forms, files and storage, network, host services, `Sleep`, `Timer`, `Cls`, `Locate`, `Color`, `Width`, `Input`, `InKey` and `End`.
  - Technically: every builtin bound to a host module other than `wb`, `wb_data` and `wb_par`, plus these `wb` imports: `input_line`, `inkey`, `cls`, `locate`, `color`, `width`, `end`, `sleep`, `timer`.
  - `Sleep` and `Timer` are main-only in v1 because threads have no shared clock.
- **`Print` works.** Its output is forwarded to the main console.

**QB files:** `Thread` and `Parallel For` give WB4103 ("not supported in QB mode").

### 2.5 Examples

```basic
Function CountPrimes(lo As Long, hi As Long) As Long
    ' ...
End Function
Dim a = Thread CountPrimes(1, 2500000)
Dim b = Thread CountPrimes(2500001, 5000000)
Print a.Result + b.Result
```

```basic
Sub Producer(ch As Channel(Of String))
    For i = 1 To 3: ch.Send "item " & i: Next
End Sub
Dim ch As New Channel(Of String)
Thread Producer(ch)
For i = 1 To 3: Print ch.Receive(): Next
```

```basic
Dim img(179, 319) As Integer
Dim total As Double
Parallel For y = 0 To 179
    For x = 0 To 319
        img(y, x) = Shade(x, y)
        total += Brightness(img(y, x))
    Next
Next
```

## 3 Semantics

**Copies**
- Arguments, results and channel values are deep copies.
- Class instances are copied with their dynamic class. Sharing and cycles between objects are preserved inside one copy. So List, Map, Set, Queue and Stack work.
- Arrays and strings are copied by value. Two references to one array become two arrays.
- Map stays valid after a copy: only scalar, String and Enum keys exist (`sema/prelude.go:323-330`), and their hashes depend on content.
- Function values cannot be copied:
  - a static type that contains one is a compile error (WB2605);
  - a polymorphic object that carries a non-Nothing one raises error 5 at copy time.
- `Thread` and `ThreadBase` values cannot be copied. A `Channel` copies as its id and refers to the same channel.

**Globals**
- At start, a thread receives a snapshot of exactly the module-level variables, Shared members and prelude globals its call graph reads.
- Constants, Static initial values and DATA tables come from the instance prologue.
- Later changes in main are not visible to the thread.

**Random numbers**
- A thread's generator state is derived from main's state and the thread id with splitmix. A chunk's state is derived from main's state and the chunk index.
- Main's state does not advance. Streams differ per thread and are reproducible.

**Failures**
- A runtime error or uncaught exception in a thread ends that thread, and its worker is replaced.
- `Result` raises `ThreadError` with the original number, message and statement.
- If uncaught, the program stops with the original number at the original line in the thread function. A user exception (number 1000) keeps its message.

**Cancel**
- The worker is terminated immediately. `Result` raises `ThreadError` number 80.

**Program end**
- `End`, the last statement or an error stops all threads. There is no implicit join.
- The exit carries the number of threads still running, and the IDE prints a hint.

**Determinism**

| Deterministic on every host and core count | Not deterministic (real Workers) |
|---|---|
| Thread results and failures | Interleaving of `Print` lines from several threads |
| `Parallel For` results: fixed chunking K = min(iterations, 64), merge in chunk order | Arrival order on a channel with several senders |
| Random streams per thread and chunk | Which thread `WaitAny` reports when several finish close together |
| Which error a `Parallel For` raises (lowest chunk) | When `Done` turns True; `CpuCount()` |

The Go interpreter and the in-thread fallback schedule round-robin and are fully deterministic.

## 4 Architecture

### 4.1 Instances

- Each thread is a separate instance of the same compiled module.
- Main is instance 0. Workers have ids from 1 up.
- Instances never share Wasm globals or heap, so the optimizer's single-thread assumptions still hold inside each instance (section 5).

### 4.2 Host surface `wb_par`

Eight rows, appended after the service rows (registry indexes 307–314; total 315). All are thin pipes.

| Row | Signature | Meaning |
|---|---|---|
| `cores` | `() → i32` | Core count of the host. |
| `spawn` | `() → i32` | New worker id ≥ 1; 0 = none possible. |
| `post` | `(to i32, blob String)` | Queue blob for instance `to` (0 = main). |
| `recv` | `() → String` | Next queued message, or "" when none. |
| `from` | `() → i32` | Sender of the last received message (0 = main). |
| `wait` | `(block i32)` suspends | 1: until the queue is non-empty; 0: one event-loop turn. |
| `kill` | `(worker i32)` | Terminate a worker; its instance is gone. |
| `stat` | `(running i32, total i32)` | Feeds the IDE indicator. |

Blobs use the existing String parameter and result path (`codegen/select.go:589-642`). JS copies raw units with no text conversion. A message holds at most `rtlib.MaxLen` = 16,777,216 units (`rtlib/rtlib.go:14`); beyond that, error 7.

### 4.3 Message tags and layouts

Units are UTF-16. i32 is 2 units, low unit first. i64 is 4 units. str is an i32 length followed by the units. `enc(T)` is the codec output.

| Tag | Direction | Layout |
|---|---|---|
| `T` task | main→worker | self i32, id i32, kind i32, seed i64, enc(args), enc(snapshot) |
| `R` result | worker→main | id i32, enc(result) |
| `C` chunk | main→worker | self i32, loop i32, chunk i32, lo i64, hi i64, seed i64, captures str, slices |
| `D` chunk done | worker→main | loop i32, chunk i32, enc(reductions), slices |
| `S` send | worker→main | channel i32, enc(value) |
| `Q` receive request | worker→main | channel i32, mode i32 (1 = wait for a value, 0 = poll for `Available`) |
| `V` value | main→worker | channel i32, enc(value) |
| `N` none | main→worker | channel i32 (answer to a poll on an empty channel) |
| `F` fail | host-made, worker→main | number i32, stmt i32, message str |
| `X` dead | host-made, worker→main | (none) |

Main maps `from()` to the thread or chunk that worker was running. Print does not use blobs; the worker host forwards `print_str` and `print_zone` to the main console.

### 4.4 Prelude scheduler (`prelude/threads.bas`)

The new prelude module contains:
- ThreadBase, `Thread(Of R)`, ThreadError, `Channel(Of T)`;
- WaitAll, WaitAny, CpuCount, UseCores;
- the thread table, the worker pool and the channel broker;
- the `Parallel For` chunk scheduler and merger;
- the worker loop `__ParWorkerLoop`.

How it works:
- **Host access:** only through prelude-only intrinsics `__Par*`, on the pattern of `__pixpresent` (`lower/qb_intrinsics.go:38-41`; table `sema/prelude.go:229-243`).
- **Pool:** one worker per live thread, at most 64 live; further starts queue. `Parallel For` uses up to `UseCores` idle workers and main only coordinates.
- **Channel broker:** main owns every channel queue. A worker's Send, Receive and Available are messages to main. In a worker, `Available` answers after one round trip.
- **Channel ids** are unique across instances: creating instance id × 2^20 + a per-instance counter. A worker learns its instance id from the `self` field of its task or chunk message.
- **No `Try`** in this file. Failures are caught by the host (section 3) so that thread programs do not become catchable programs.

### 4.5 Codec

Lower generates `$enc_<key>` and `$dec_<key>` per static type, next to the `$copy_` pattern (`lower/structs.go:24-74`). They write into the existing `$sb` writer (`rtlib/strbuild.go:8-17`) and read with a new `$rd` reader.

- **Classes** dispatch on `cid` over all classes, like `$iface_` (`lower/dispatch.go:186-204`). Decoding allocates by `cid` (`lower/classes.go:67-80`).
- **Sharing and cycles:** on the first visit the encoder records `(object, cid)` and overwrites `cid` with −(n+1). A negative `cid` is a back-reference. All cids are restored at the end, and before raising.
- **Arrays:** rank, the lb/len pairs, then the elements.
- **Strings:** length plus units.

### 4.6 Worker root

- `$par_root` (FuncGen) runs:
  - the main prologue (ref globals, Static constants, Shared defaults, DATA tables; `lower/lower.go:376-393`);
  - `Err.Description = ""`;
  - `wb.err_take` when the program is catchable;
  - `__ParWorkerLoop`;
  - finally `$wb_uncaught` if an exception is left.
- Two new exports: `wb_par_worker` (call the root) and `wb_par_resume` (rewind into the root). The root exists only when the program contains a `Thread` start or a `Parallel For`.
- A generated dispatcher, selected by `kind`, decodes arguments and the snapshot into globals, sets the random state and calls the thread function or the outlined chunk function. It then encodes the result.

### 4.7 Pump hooks

- When the threads prelude is present, lowering inserts a non-suspending `__ParPump` call after every `Sleep`, `Flip` and `Input`.
- Pumping also happens inside every prelude call that waits or polls (Wait, Result, Done, Receive, Send, WaitAll, WaitAny).
- Channel traffic between threads moves only at these points. Fuel slices do not route messages.

## 5 Compiler changes by package

| Package | Change |
|---|---|
| `ast`, `parser` | `ThreadExpr`/`ThreadStmt`; `ForStmt.Parallel`. Statement form in `parseSimple` (`parser/stmt.go:173-215`), expression form in `parsePrimary` (`parser/expr.go:143`). |
| `format` | `skipMods` skips `Parallel` before `For` (`format/layout.go:286`). |
| `sema` | A threads flag in `scanIdents` (`sema/prelude.go:109-127`) includes the prelude for the syntax. Thread type check and `instantiate` of `Thread(Of R)` (`sema/generics.go:353-384`). `RoleParallel` procedure for the body, like a lambda (`sema/lambdas.go:83-135`), with a capture variant that does not set `Captured`. New finisher `sema/threads.go` for the rules of 2.4 (prelude procedures exempt). New intrinsics `__Par*`, `__ParEncode`, `__ParDecode`, `__ParRaise`. |
| `diag` | WB2601–WB2609; runtime messages 80 and 81 in `diag.RuntimeMessage`. |
| `prelude` | `threads.bas`; messages 80 and 81 in `__RuntimeText` (`prelude/exceptions.bas:43-89`). |
| `rtlib` | i32/i64 writers, the `$rd` reader, `rt_rnd_fork(k) → i64` and `rt_rnd_set(i64)`. |
| `lower` | New `codec.go`. Start sites call `$par_start_k`, whose body is filled after all procedures are lowered (pattern `lower/stmtlines.go:40-60`). Dispatcher, `$par_root`, outlined `<parent>$par<k>` as FuncUser with `Src`, `__ParRaise`, a `ThreadError` branch in `$wb_uncaught` (`lower/exceptions.go:338-367`), pump hooks. |
| `ir` | Unexported root field with `ParRoot()`/`SetParRoot()`. No new ops and no exported fields. |
| `resume` | `pruneUnreachable` marks the root (`resume/callgraph.go:40-41`). |
| `analysis`, `opt` | List the root as for QBFlush (`analysis/effects.go:142-143`); inline exclusion (`opt/inline.go:109`); opt snapshot (`opt/opt.go:63,90`). |
| `codegen` | Two runtime functions appended after `rtScratchGet` and exported only when a root exists (`codegen/runtime.go`, `codegen/codegen.go:233-241`). |
| `host` | Eight `wb_par` rows after the service rows. |
| `wbapp` | Clear rejection message (section 10). |

**Why the optimizer stays correct**
- The dispatcher and root are in `m.Funcs`, so `markOutside` already excludes the globals they touch from `MainOnly` and from promotion (`analysis/effects.go:159-171`; `opt/promote.go:26-39`).
- `wait` is a suspending host call and is handled like `Sleep`.

## 6 Go interpreter

- **One goroutine per instance with a baton**, at L0, L1 and L2.
  - Only the instance holding the baton runs.
  - `wait` blocks and hands the baton round-robin, by id, to the next runnable instance (main first).
- **Instances are clones of `interp`.**
  - Shared: compiled functions, layouts and constant strings.
  - Fresh: globals, mode, fuel, continuation stack, depth, statement and errTaken (`interp/interp.go:125-160`).
- **L2:** each instance runs its own driver over its root (`interp/l2.go:81-128`). Chaos is seeded from (Seed, instance id).
- **Budgets:** the step count, heap count and command map pass with the baton. The limits of `exec.go:89-98` therefore apply to the whole run.
- **`Print`** goes to the main `host.Machine`. **`cores()`** comes from a new `Options.Cores` (0 means 4).
- **Ending:**
  - A runtime error in a worker becomes an `F` message.
  - Step, time, memory, output and internal stops in a worker end the run.
  - `kill` and the run end reap every goroutine. There are no leaks, which matters because the server runs this code (`service/run.go:92-114`).
- **Deadlock:** main waiting while every instance is blocked and every queue is empty raises error 81 at main's statement.

## 7 JS runtime, runner, exports, CSP

**`par.js` (new, on demand)**
- `core.js` gets `ON_DEMAND.wb_par = {runtime: ['par.js']}` (`core.js:397-437`). The runner (`runner.js:589-606`), the Node host (`node-host.mjs:138-141`) and exports load it only for modules that import `wb_par`. The runner page list (`internal/server/wasbas_runner.go:35-48`) does not change.
- It installs `host.imports.wb_par` raw rather than through `defineImport`, because `defineImport` decodes strings (`core.js:325-351`).
- Worker side: `core.js`, `data.js` (if the module imports `wb_data`) and `par.js`. None of them touches the DOM.
  - The worker host fills every missing import with a stub that throws, because instantiation needs all imports.
  - It forwards print.
  - It catches traps and posts `F`.
- Each Worker receives the compiled `WebAssembly.Module` by postMessage.
- In-thread fallback: same worker host, same module, stepped at main's yields. Deadlock detection gives error 81.
- A Worker that fails before its ready message is replaced by an in-thread instance.

**Runner (`runner.js`)**
- `suspend` (`runner.js:412-441`): a `par` branch resumes on the next worker message.
- `finish` and `drop` (`runner.js:326-351, 375-384`): dispose workers.
- `stat` posts `wb:threads`. `wb:exit` carries the number of threads still running.
- `runner.js` (977 lines) must stay within the 1,100-line budget (`scripts/test-wasbas.mjs:16`).

**Script sources**
- In the runner: the Worker is created from a blob and calls `importScripts(<origin>/js/wasbas/runtime/…)`. `/js/` needs no session (`internal/server/auth.go:832`). Verified in Chrome 159 (section 15).
- In exports: `wasbas-export.js` adds `par` to its runtime list (`wasbas-export.js:121-138`) and inlines the source texts of core, data and par as strings. The worker builds its blob from them.

**CSP**
- The runner policy already contains `worker-src blob:` (`wasbas_runner.go:26`); unchanged.
- Exports have one policy change: add `worker-src blob:` to `POLICY` (`wasbas-export.js:12-13`) and to the header policy of the portable server (`internal/wbserver/server.go:89`).
- Why it is safe: the export page has an opaque origin. A blob Worker it starts inherits the same policy: no network beyond what `connect-src` already allows, no DOM, no storage of the parent. It can only run the code the page already inlines. No new origin or network capability is granted.

## 8 Diagnostics

| Code | Template |
|---|---|
| WB2601 | 'Thread' needs a call of a module-level Function or Sub without ByRef parameters |
| WB2602 | '{proc}' runs in a thread and writes '{name}'; return the value or send it on a Channel |
| WB2603 | '{proc}' runs in a thread and uses '{builtin}', which only the main program may use |
| WB2604 | A thread cannot start another thread |
| WB2605 | Values of type '{type}' cannot be copied to or from a thread |
| WB2606 | Parallel For: '{stmt}' cannot leave the loop body |
| WB2607 | Parallel For: '{name}' cannot be written here; write body variables, reductions or '{arr}({var}, …)' |
| WB2608 | Parallel For: the loop variable must be Integer or Long |
| WB2609 | Parallel For: '{arr}' is written, so it may only be used as '{arr}({var}, …)' |

- All are errors. WB2601–WB2605 are reported at the `Thread` word (at the `Parallel` word when a loop body calls offending code), with Related entries pointing at the offending statement and the call chain. WB2606, WB2607 and WB2609 are reported at the offending place inside the loop body, one per place, with a Related entry at the `Parallel` word. WB2608 is reported at the `Parallel` word.
- They come from sema, so the live checker shows them (`service/service.go:105-116`).
- `Read`/`Restore` in thread code use WB2603. Lambdas in a `Parallel For` body use WB2606.

**Runtime errors**
- **80 "Thread was cancelled"**: raised by Result after Cancel.
- **81 "Deadlock"**: raised only by the Go interpreter and the in-thread JS fallback. A browser with real Workers cannot see blocked workers and waits until the user presses Stop.

Both messages go into `prelude/exceptions.bas`, `diag`, `interp/interp.go:81` and `R.runtimeMessage`. TestRuntimeMessages keeps them equal. 74–76 were avoided because they are QBasic file error numbers.

## 9 IDE

- **Status bar:** while threads run, the status bar shows "Threads: running/total", fed by `wb:threads`. `checkIncoming` in `wasbas-run.js:97-124` gets a `wb:threads` case.
- **Exit hint:** when `wb:exit` reports threads still running, the console prints one hint line: the program ended while N threads were running and they were stopped.
- **Locale keys:** `wasbas.run.threads` and `wasbas.run.threads_stopped`, in all 16 locales of `ui/lang/wasbas` (cs, da, de, el, en, es, fr, hi, it, ja, nl, no, pl, pt, sv, zh).
- **Error location:** errors re-raised from threads point at the original line through the existing debug map (`runner.js:140-158`).

## 10 Server actions and the IR image

- **Server actions:** isolated BASIC actions accept only `wb`, `wb_host` and `wb_data` (`internal/wbapp/actions.go:115-131`). A `wb_par` import now gives "threads are not available in server actions" instead of the generic "forbidden server import".
- **IR image:** the format stays unchanged. No IR op is added, the root is stored in an unexported field (the image codec encodes exported fields only, `ir/image.go:81-86`), and host rows are appended. A future exported IR field would require a new `imageMagic` (`ir/image.go:14`).

## 11 Limits

| Limit | Value |
|---|---|
| Live threads | 64; further starts queue until one ends |
| Message size | 16,777,216 UTF-16 units; error 7 beyond |
| Chunks per Parallel For | K = min(iterations, 64) |
| Workers per Parallel For | UseCores (default CpuCount) idle workers |
| Interpreter cores | `Options.Cores`, default 4 |

A queued thread that another live thread depends on through a channel can deadlock. The handbook states this.

## 12 Testing (lean)

**Go**
- 1 parse golden: Thread forms and Parallel For.
- 1 sema case file covering WB2601–WB2609 and WB4103.
- 1 rtlib writer/reader round trip.
- 1 codegen check: the exports exist only with a root.
- `TestIRGoldens` unchanged, which proves byte identity.
- 1 wbapp rejection test.
- `host_test` count 315.

**Conformance** (scheduling-independent output; Go L0, L1, L2-chaos, L2-release and Node Wasm through the existing harness):
- `thread_basic.bas`: results, a copied object cycle, failure through Try, Cancel.
- `thread_channel.bas`.
- `parallel_for.bas`: sum and Max reduction, written rows, error from the lowest chunk.

**JS**
- 1 Node unit for `par.js` in-thread mode.
- Update `js_sync_test.go:22-32`, `scripts/test-wasbas.mjs` BUDGET_FILES, and possibly `test-runtime-unit.mjs:984-988`.

**Browser**
- 1 smoke with real Workers in the IDE.
- 1 export smoke from `file://`.

## 13 Documentation and showcase demo

**Documentation**
- A handbook chapter "Threads": Thread, Channel, Parallel For, the rules of 2.4 with each error explained, determinism, limits, and the dependency between queued threads.
- Reference entries for the prelude API.
- `documentation/wasbas.md` notes the `wb_par` rows and the export policy.
- Rebuild with `npm run build:wasbas-manual`.

**Demo** (48th gallery entry, category "performance"): a real-time ray tracer.
- A pure `Shade(x, y) As Integer`. The existing tracer writes globals (`examples/raytracer/tracer.bas:204-216`) and cannot be reused as is.
- `Parallel For y` fills `img(y, x)`.
- Main presents with `SetPixel` into a 320×180 image (640×360 optional) plus a scaled `DrawSprite`, as `examples/raytracer/main.bas:21,40-41` does.
- Keys switch `UseCores` live.
- The HUD shows the measured render time of the `Parallel For` and the speed-up against a one-core baseline measured in the same run.
- A bulk `SetPixels` builtin is a follow-up, only if the demo task measures the serial SetPixel tail above about 30% of a frame at 8 cores.
- Gallery bookkeeping:
  - meta.json and expect files;
  - `examples/examples_test.go:70,75` (48);
  - `wasbas-examples.js:15-18`;
  - `wasbas_app_browser_test.go:337`;
  - `internal/wasbas/AGENTS.md:11,18`;
  - `go generate ./internal/wasbas/examples`;
  - screenshot review.

## 14 Stages and exit criteria

**Stage 1 — plumbing and Thread.** Parser, host rows, rtlib, codec, prelude Thread parts, sema rules, lower, root plumbing, interpreter, `par.js`, runner, wbapp. Exit when:
- `thread_basic.bas` passes at every Go level and in Node;
- the IDE runs two CountPrimes threads on real Workers and the status bar shows them;
- a failing thread re-raised in main points at the thread function's line;
- `TestIRGoldens` is unchanged.

**Stage 2 — Channel.** Exit when:
- `thread_channel.bas` passes everywhere;
- a producer/consumer program runs in the IDE;
- the interpreter reports error 81 on a deliberate deadlock.

**Stage 3 — Parallel For.** Exit when:
- `parallel_for.bas` passes everywhere with identical output for `UseCores 1` and `UseCores CpuCount()`;
- the WB2606–WB2609 cases report correctly in the live checker.

**Stage 4 — exports, IDE, docs, demo.** Exit when:
- an exported HTML file runs threads from `file://`;
- the exit hint appears in 16 locales;
- the handbook is rebuilt and its tests pass;
- the demo shows a measured speed-up above 1 with 4+ cores and passes the screenshot review.

## 15 Risks and open points

- **Not verified:**
  - Firefox, WKWebView (macOS, iOS), WebKitGTK and Android WebView: Workers, importScripts and the export policy. The in-thread fallback covers them, without parallelism.
  - Whether `test-runtime-unit.mjs:984-988` pins the ON_DEMAND table.
  - The `types` API for enumerating overrides in the call-graph walk.
  - `cmd/wasbas-dev` internals.
  - The cost of the serial SetPixel tail.
- **Verified by the coordinator in Chrome 159** (a scratch probe outside the repository, 2026-12-18; the first three points also in Edge 159):
  - Under the runner CSP, in the sandboxed opaque iframe, a blob Worker can `importScripts` files below `<origin>/js/wasbas/runtime/` and is blocked for any other path.
  - A posted Module instantiates in the Worker.
  - 8 instances run in parallel.
  - The export policy works from `file://` once it has `worker-src blob:`.
- **Release busy loops in the in-thread fallback** never yield, so workers starve. In the IDE profile, fuel slices let them run.
- **Channel traffic between threads stalls** while main computes without Sleep, Flip, Input or a thread call. The handbook documents this.
- **One worker per live thread** costs one module instance each; 64 instances may be heavy on small devices.
- **The `Thread <name>` statement** changes the meaning of a bare call to a user Sub named Thread. None exists in the corpus.

## 16 Rejected alternatives

- **SharedArrayBuffer and shared WasmGC.** `SharedArrayBuffer` is undefined in the runner, and shared WasmGC has not shipped. Locks would also contradict the copy model.
- **Coroutines only.** The user chose real parallelism.
- **A codec over linear memory.** The IR has no memory ops and the interpreter has no linear memory, so the codec would need new ops in both engines. String blobs reuse the existing path and the same IR runs in both engines.
- **A mark field in `$Object`.** Lower hard-codes field index = `Field.Index` + 1 (`lower/classes.go:43-53`). cid-marking needs no layout change.
- **Scheduler in rtlib.** Go IR builders are harder to write and review than BASIC with generics and classes. The prelude runs identically in both engines.
- **Thread rules as an IR pass.** The live checker runs only sema, and an IR pass loses source spans and readable messages.
