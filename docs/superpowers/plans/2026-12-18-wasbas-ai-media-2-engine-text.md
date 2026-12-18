# WasBas AI and media — plan 2: engine, model store and text surface

Spec: `docs/superpowers/specs/2026-12-18-wasbas-ai-media-design.md` (revision 3, commit de68dc87a). Section numbers
(§) refer to it. Plan 1 is `docs/superpowers/plans/2026-12-18-wasbas-ai-media-1-devices.md`; its contracts are cited
as "P1 C5" and its tasks as "P1 T14". Every executing agent reads `C:\disposable\wasbas\cactus\EXEC-BRIEF.md`
first. This plan does not repeat it.

## 0 Header

**Goal.** WasBas programs in the IDE can use needle3:
- readiness (`AiWait`, `AiReady`, `AiProgress`, `AiContext`);
- jobs (`Job(Of T)`);
- `Tool Sub` with trigger words, `Understand` and `Extract`;
- `Embed`, `StartEmbed` and `Similarity`.

The model comes from the AuraGo model store after the user agrees to the download. It runs as WebAssembly in a
Blob Worker inside the runner. The Go interpreter and Node run the same programs against a scripted engine.
Demos 50 and 51 are in the gallery.

**Spec sections covered.**
- §2.5–2.8 and §2.13: the language.
- §2.11: threads, server actions, QB, names.
- §3: the errors 92–94.
- §4.2: the stage-2 rows only.
- §4.3: the vector blob.
- §4.5–4.6: the `wb:ai-*` messages, `ai.js`, `ai-worker.js` and the restart.
- §4.9: the models package and the server API.
- §4.10: `host` mode only.
- §5: the compiler.
- §6: only the interface, `interp/ai.go` and the scripted provider. The `cactus` package is stage 4.
- §8: diagnostics.
- §9: the model line.
- §10: the stage-2 parts.
- §12 stage 2.
- §13: the stage-2 items.
- §14: demos 50 and 51, the reference entries and F1.

Not covered here:
- Transcribe, Describe, image downscaling (stage 3);
- export modes, the Go engine, the handbook chapters (stage 4).

**Shippable after this plan.** AI text features work in the IDE: Tool Subs with triggers, Understand, Extract,
Embed and Similarity, jobs, and the model line with ask, progress, ready and failed. The export dialog refuses
programs that use AI, with a message. Demo 50 "Text Adventure with AI Parser" and demo 51 "Note Galaxy" are in the
gallery.

**Exit criteria (§12 stage 2).**
1. The conformance cases `ai_unavailable`, `ai_understand`, `ai_extract` and `ai_embed` pass at L0, L1, the three
   L2 chaos runs and L2 release, and in Node (`npm run test:wasbas`).
2. Real needle3 answers Q1 and embeds the six anchor texts in the IDE (S2-T18, with `WASBAS_AI_MODELS`).
3. `npm run test:wasbas-ai` passes in Node with `WASBAS_AI_MODELS`, including the restart after an abort (S2-T12).
4. The model line shows ask, progress, ready and failed (S2-T18).
5. Note Galaxy and the Text Adventure, run with the real model, pass the screenshot review and the measured checks
   of S2-T21 and S2-T22.
6. Also required:
   - the gallery tests at 51;
   - manual coverage green;
   - `TestIRGoldens` unchanged after S2-T02;
   - `npm run check:wasbas-vendor` green.

## 1 Gap findings (spec against code, decided)

**H1 — engine bytes in the IDE.** §4.5 sends `wb:ai-engine` in exports only. In the IDE, though, the runner and its
worker cannot fetch `cactus.wasm`: the runner has `connect-src blob: data:`, and `createCactus({})` fetches (probe
part C).
- Decision: the parent posts `wb:ai-engine {wasm}` in every mode. It fetches `/js/vendor/wasbas/cactus.wasm` from
  its own origin and checks it against the engine pin.
- The glue (`cactus.js`) still comes through `importScripts` in the IDE. The `glue` field is used by exports only
  (stage 4).

**H2 — runner hook.** The suspend dispatch in `runner.js:469-473` only accepts the kinds `mic` and `cam`.
- Change: the kind test also accepts `'ai'`. `ai.js` sets `host.awaiters = host.awaiters || {}` and
  `host.awaiters.ai`, and the existing `awaitDevice` (488-505) serves it unchanged.
- `handle` (774-781) gets one route: a message whose type starts with `wb:ai-` goes to
  `r.host.aiDev && r.host.aiDev.message(msg)`.
- `runner.js` has 1084 lines against a budget of < 1100. At most 6 new lines. All validation of `wb:ai-*`
  messages lives in `ai.js`.

**H3 — `wasbas.js` is at 1099 lines** (budget < 1100, `ui/desktop_wasbas_registration_test.go:455`). The model
line is wired without new lines:
- line 185 becomes `const threads = …, models = IDE.createModelStatus(root, nodes.status, t);`;
- line 187 appends `, modelStatus: models` to the `createRunner` options.

**H4 — no hidden builtins.** As in P1 G1, §4.2's hidden `__` builtins are replaced by prelude-only intrinsics
(K4). Only the four readiness names are builtins (K3). §5.1's two dispatch intrinsics are redesigned:
- `__AiDispatch(k, call)` is replaced by BASIC validation in `ai.bas` against the tool-set JSON, plus
  `__AiRun(tool, values)`, which only converts and calls (K8). That keeps the generated code small.
- `__AiDecode(sample, args)` is folded into `__AiResult(sample, job, k)`.

**H5 — `Job(Of T)` decoding.** BASIC cannot branch on T, and `Understanding` is a class that the codec cannot copy.
- `Job(Of T).Result` therefore calls the intrinsic `__AiResult(sample, job, k)`. Lowering picks the decoder by the
  static T of the instance, as `__ParDecode` does in `Thread(Of R)`:
  - `Single()`: the blob;
  - `Understanding`: the Private BASIC `__AiUnderstandDecode`;
  - a record Type: the Private BASIC `__AiExtractArgs` plus a generated record copy.
- Any other T is WB2614 at the user's site.

**H6 — row numbers.** The stage-2 rows start at 336, not 315. `len(Registry)` becomes 348, and the last index is
347, `wb_ai.free`.

**H7 — no Go engine in stage 2.**
- `interp.AI` gets only `Available`, `Complete`, `Embed` and `Close`. Stage 3 adds `Transcribe` and `Describe`.
- The scripted provider lives in `internal/wasbas/conformance` (test infrastructure).
- Stage 4 brings `AIBudget`, the deadline shift, `service.RunOptions.AI`, `internal/tools/wasbas.go` and the
  `wasbas-dev` flags `--models` and `--engine`.

**H8 — detail of error 93.** `RuntimeError` carries only a number (`exceptions.bas:21-24`). The detail ("engine
restarted", "busy", or the engine text) therefore goes into `AiReason()`, which is set when a job fails. The
exception classes stay unchanged.

**H9 — `Understanding.Reason`** (the spec does not define it). Decided:
- "" when at least one call ran;
- else "refused: <text>" for the first refused call (K8);
- else "withheld" when only suppressed calls came back;
- else "no call".

**H10 — IR goldens.** Adding Cases 92–94 to `__RuntimeText` changes every golden that includes the exceptions
module (`testdata/ir/try.l0.ir`, `try.l1.ir`, `qb_onerror.l0.ir`, `qb_onerror.l1.ir`, and any other file that
contains "Deadlock").
- S2-T02 regenerates them with `-update` and checks that the diff touches only that switch.
- From then on `TestIRGoldens` stays unchanged.

**H11 — inclusion rule (§5.1), narrowed.** `mentions` ignores a Name that a user file declares itself, but only
for the module `ai`. The handbook's `Dim job` (`45-host-data.md:14`) then does not pull in `ai.bas`. Every other
module keeps today's behaviour, so no existing program changes.

**H12 — required models.**
- The runner reads them from `WebAssembly.Module.imports(module)`, the way `par.js:406` does: `wb_ai.complete`
  or `wb_ai.embed` → needle3.
- The parent reads them from the `resp.imports` of the build response (`wasbas-run.js:731`).
- The parent starts sourcing on the first `wb:ai-status` of the current run, which `ai.js` posts when it
  initialises. So the runner never has to buffer early messages.

**H13 — no Cache API yet.** In `host` mode the server store is the cache. The parent keeps verified bytes in memory
for the session and posts a `slice(0)` copy per run. Cache `wasbas-models-v1` arrives with the `remote` mode in
stage 4.

**H14 — GET routes.** `wasbasHostAllowed` (`wasbas_host.go:68-78`) accepts POST only.
- The two GET routes use `requireAdmin` plus `requireDesktopOperation(s, w, r, desktopScopeRead, desktopRead)`.
- The POST download uses `wasbasHostAllowed`, `checkDesktopOperation(s, w, r, desktopWrite)` and
  `cfg.Agent.AllowNetworkRequests`, as the export handler does (`wasbas_export.go:103, 155-160`).

**H15 — no network in tests.** `models.NewStore(dir, fetch)` takes a `Fetcher`; nil means the public HTTP client.
The server keeps a test seam, the field `wasbasModelFetch`. Browser tests stream the local weight file through it.
No test downloads anything.

**H16 — locale keys.** Stage 2 adds:
- the §9 keys except `remote_notice`;
- `wasbas.models.declined`;
- `wasbas.export.ai_later` (the refusal text, not in the spec).

`remote_notice` and `export.models*` land in stage 4.

**H17 — export refusal.** This is `wasbas-export.js`, which P1 T15 is still editing. S2-T15 waits for it.

**H18 — docs.**
- The reference entries and the F1 topic wait for P1 T16 (S2-T16). The handbook chapter is stage 4.
- Manual `TestCoverage` is red from S2-T09 until S2-T16. This is known; nobody fixes it in between.

**H19 — gallery.** Demo 50 registers itself and moves the count to 50 (S2-T19). Demo 51 does the same, to 51
(S2-T20), in the next batch, because both edit the same bookkeeping files. Both wait for P1 T18 (demo 49).

**H20 — vendor pins.** `cactus.js`, `cactus.wasm` and the Cactus `LICENSE` are copied from
`C:\disposable\wasbas\cactus\dl\wasm-4.2.2\`.
- They become source-pinned files in `scripts/build-wasbas-vendor.mjs`, like `bfxr.iife.js`: the script refuses
  bytes that differ from `pins.json` and lists them in `manifest.json` `files`.
- The license text goes into `LICENSES.txt`.

**H21 — shared vectors (P1 G14 pattern).**
- The canonical engine JSON (timing keys dropped) is tested by JS now and by Go in stage 4, against
  `internal/wasbas/testdata/ai/vectors.json`.
- Dispatcher, decoders and embeds are driven in both hosts by the same `NAME.ai.json` sidecars.
- The embed blob is P1 C5's samples layout, already covered by `testdata/media/vectors.json`.

**H22 — parser anchors.**
- `format/layout.go` `skipMods` sits at line 369, not 286.
- `Tool` before `Sub` inside a class member list is parsed too (`class.go` member dispatch), so that sema can
  report WB2610 instead of a parse error.

**H23 — sema case files.** There are four files instead of one:
- `ai_tools.bas`: declaration codes;
- `ai_calls.bas`: Understand and Extract codes;
- `ai_rules.bas`: WB2603;
- `ai_qb.bas`: WB4103.

They are split because three tasks land the rules.

**H24 — anchors.** Demo 51 and the reference vectors use the probe's set-1 anchors verbatim
(`probe-galaxy\REPORT.md:197-202`). Two of them have four keywords, not five; they are the measured ones.

**H25 — Q1 in the IDE.** The probe's Q1 tool has a parameter `on`, which is a BASIC keyword.
- The IDE check runs a BASIC Tool Sub `SetLights(room As String, brightness As Integer)` and checks the call
  semantically: name, room "living room", brightness 30.
- Byte-exact canonical Q1 is checked in Node (S2-T12).

**H26 — demo measurement** uses validation-level numbers with a margin (S2-T21, S2-T22):
- the Text Adventure: the probe's held-back level (4/7 fully right, 7/7 right tool);
- the Galaxy: the probe's set-2 English level.

The demos print transcript lines to stdout that the harness scores.

**H27 — language features to confirm.** S2-T10 reports BLOCKED, without changing the API, if any of these is
rejected:
- `Job(Of Single())` (an array as type argument);
- `Public Function Extract(Of T)(text As String, ByRef target As T)`;
- Public fields in a prelude class.

**H28 — gates on plan 1.** Tasks that touch files of P1 T14–T21 wait for the named anchor:
- S2-T07 and S2-T08: P1 T14 committed (`testdata/conformance/media_samples.bas` exists).
- S2-T11: plan 1 complete (`wasbas.group.devices` in `ui/lang/wasbas/en.json`; `CONSENT_LABELS` in
  `wasbas-export.js`).
- S2-T15: P1 T15 committed (`CONSENT_LABELS`).
- S2-T16: P1 T16 committed (`"devices"` in the `TestTopics` list; `{#ref-micrequest}` in
  `documentation/wasbas-manual/en/ref/m.md`).
- S2-T19 and S2-T20: P1 T18 committed (`"mirrors"` in `examples_test.go` galleryIDs, wantDemos 49).

All other tasks of batches 1–4 may run while plan 1 finishes.

## 2 Shared contracts (binding)

### K1 Host rows (`host/registry_ai.go`, Phase 7)

`const FirstAI = 336`. Valid range: 336..347, 12 rows, `len(Registry) == 348`. The Registry line in
`registry.go` appends `aiImports...` after `mediaImports...`. Flags and sig letters are as in P1 C1:
- E: `ErrCode`;
- S: `Stmt` with a trailing VI32 statement id (sig `t`);
- U: `Suspends` + `Fetch: "res_i32"`;
- W: `Suspends` without Fetch, like `wb_par.wait`.

| Idx | Const | Module.name | Params → Results | Flags | sig |
|---|---|---|---|---|---|
| 336 | IdxAiReadyWait | wb_ai.ready_wait | — → VI32 | U | `` |
| 337 | IdxAiReady | wb_ai.ready | — → VI32 | | `` |
| 338 | IdxAiProgress | wb_ai.progress | — → VF64 | | `` |
| 339 | IdxAiContext | wb_ai.context | VStr → VI32 | E | `s` |
| 340 | IdxAiComplete | wb_ai.complete | VStr, VStr, VI32 → VI32 | S | `sst` |
| 341 | IdxAiEmbed | wb_ai.embed | VStr, VI32 → VI32 | S | `st` |
| 342 | IdxAiWait | wb_ai.wait | VI32, VI32 | W | `ii` |
| 343 | IdxAiState | wb_ai.state | VI32 → VI32 | | `i` |
| 344 | IdxAiResult | wb_ai.result | VI32 → VStr | | `i` |
| 345 | IdxAiError | wb_ai.error | VI32 → VStr | | `i` |
| 346 | IdxAiCancel | wb_ai.cancel | VI32 | | `i` |
| 347 | IdxAiFree | wb_ai.free | VI32 | | `i` |

All rows have JSFile `ai.js`. Doc strings:
- ready_wait: "Waits until every model the program needs is loaded (-1) or one failed (0)."
- ready: "Returns -1 when every needed model is loaded, else 0."
- progress: "Returns 0..1 over the bytes of all needed models; 1 when none is needed."
- context: "Sets the system text for later complete jobs; "" = none; 5 above 4000 UTF-16 units."
- complete: "Starts a text job with a tools JSON and returns its id; error 7 when 64 jobs are live."
- embed: "Starts an embedding job and returns its id; error 7 when 64 jobs are live."
- wait: "With block 1 returns when the job is finished; with 0 yields one turn."
- state: "Returns the job state: -1 unknown, 0 queued, 1 running, 2 done, 3 failed, 4 unavailable, 5 cancelled."
- result: "Returns a done job's JSON text, or for an embed job a Single() blob; "" otherwise."
- error: "Returns the reason of a failed or unavailable job, or ""."
- cancel: "Cancels a queued or running job; a finished job is unchanged."
- free: "Drops a job id; later calls with it see state -1."

Rules for both hosts:
- `wb_ai` never enters the command trace (`core.js:332`) or the Go command log.
- An empty text or one over 4000 units is checked in BASIC before `complete` or `embed` (error 5 raised by the
  prelude).

### K2 Jobs, states and reasons (identical in `ai.js` and `interp/ai.go`)

- At most 64 live ids. Ids start at 1 per run and are never reused in a run.
- A job captures the current context text at start.
- States:
  - 0 queued, 1 running, 2 done;
  - 3 failed → error 93;
  - 4 unavailable → error 92;
  - 5 cancelled → error 94;
  - -1 unknown or freed.
- `error(job)` texts:
  - for 93: "engine restarted", or the engine text cut to 200 chars, or "script" (scripted mismatch or
    exhaustion);
  - for 92: "missing", "declined", "offline", "checksum", "network", "failed" (load failed) or "no engine".
- Cancel:
  - on state 0, the job becomes 5 and is removed from the queue;
  - on state 1, the job becomes 5 and the worker's answer is dropped;
  - on states 2–5, nothing changes.
- Scripted and Go jobs finish at start, so `Done` is True at once.
- The worker runs one job at a time in start order. A job whose model is still loading waits; a failed model makes
  it 4.

### K3 Builtins (`builtins/ai.go`, Phase 7, `DocDE` set)

Category: `ai` if the builtin category set accepts a new name, else the closest existing one. Check how
`builtins/media.go` chose `sound`/`graphics`. Binding: `BindHost`.

| Builtin | Overload |
|---|---|
| `AiWait() As Boolean` | suspending (Phase 7 wrap as in P1 C2), `wb_ai.ready_wait` |
| `AiReady() As Boolean` | `wb_ai.ready` |
| `AiProgress() As Double` | `wb_ai.progress` |
| `AiContext text` (sub) | `hostErr("wb_ai.context", arg("text", tS))` |

- `func IsAI(b *Builtin) bool`: true when any overload targets `wb_ai.`.
- TestTableOrder: insert `AiWait AiReady AiProgress AiContext` directly after `CamHeight`, before `p4bOrder`.

Docs, EN then DE:
- AiWait
  - EN: Waits until the AI models this program needs are loaded. Returns False when one is not available.
  - DE: Wartet, bis die KI-Modelle geladen sind, die dieses Programm braucht. Gibt False zurück, wenn eines nicht
    verfügbar ist.
- AiReady
  - EN: True when every AI model this program needs is loaded.
  - DE: True, wenn alle KI-Modelle geladen sind, die dieses Programm braucht.
- AiProgress
  - EN: Loading progress of the needed AI models, from 0 to 1.
  - DE: Ladefortschritt der benötigten KI-Modelle, von 0 bis 1.
- AiContext
  - EN: Sets facts that later Understand and Extract calls get, such as the date. An empty text removes them.
  - DE: Legt Fakten fest, die spätere Aufrufe von Understand und Extract bekommen, etwa das Datum. Ein leerer Text
    entfernt sie.

### K4 Intrinsics (prelude files only; folded keys in the `sema/prelude.go` intrinsics table)

| Key | Params | Result | Lowering (`lower/ai.go` `aiIntrinsic`) |
|---|---|---|---|
| `__aicomplete` | (text String, tools String) | Integer | `host(wb_ai.complete, text, tools, stmtVal())` |
| `__aiembed` | (text String) | Integer | `host(wb_ai.embed, text, stmtVal())` |
| `__aiwait` | (job Integer, block Integer) | Void | `host(wb_ai.wait, job, block)` |
| `__aistate` | (job Integer) | Integer | `host(wb_ai.state, job)` |
| `__airaw` | (job Integer) | String | `host(wb_ai.result, job)` |
| `__aierror` | (job Integer) | String | `host(wb_ai.error, job)` |
| `__aicancel` | (job Integer) | Void | `host(wb_ai.cancel, job)` |
| `__aifree` | (job Integer) | Void | `host(wb_ai.free, job)` |
| `__aitools` | (k Integer) | String | `callFunc($ai_tools, k)` |
| `__airun` | (tool Integer, values String) | Integer | `callFunc($ai_run, tool, values)` |
| `__aischema` | (sample T) | String | the record-schema constant of T (K6) |
| `__airesult` | (sample T, job Integer, k Integer) | T | per static T (K8) |

- Each intrinsic gets its own case in `intrinsic()` using `parArgs`. The `default` branch must not catch them.
- `__airesult` and `__aischema` are typed by their sample, like `__pardecode`.
- A T that is not allowed gives WB2614 at `c.inst.root().site` when inside an instance, else at the argument. This
  is the `parEncodeArg` pattern (`sema/prelude.go:401-413`).

### K5 Prelude module `ai` (`prelude/ai.bas`)

Registration:
- `{Name: "ai", Path: "@prelude/ai.bas", Names: AiConfidence, AiReason, Understand, StartUnderstand, Extract,
  StartExtract, Embed, StartEmbed, Similarity, Job, Understanding, ToolCall}`.
- It is appended after `media` in `Modules()`.
- Mentioning `List` pulls in `collections` through the existing fixpoint.

```basic
Dim __aiConf As Double
Dim __aiReason As String
Dim __aiOk As Boolean

Public Class ToolCall
    Public Name As String          ' the Tool Sub's name as declared
    Public Arguments As String     ' readable, e.g. item = "lantern", sorted by name
End Class

Public Class Understanding
    Public Calls As List(Of ToolCall)   ' set in Sub New()
    Public Rejected As Integer
    Public Confidence As Double
    Public Reason As String
End Class

Public Class Job(Of T)
    Private __id As Integer, __k As Integer, __fail As Integer
    Private __sample As T, __val As T, __has As Boolean, __ok As Boolean
    Sub New()
    End Sub
    Sub New(id As Integer, k As Integer, sample As T)   ' stores the three
    ReadOnly Property Done As Boolean   ' __has, or state <> 0/1; when pending: __AiWait(__id, 0), re-read
    Sub Wait()                          ' unless __has: __AiWait(__id, 1)
    ReadOnly Property Result As T       ' __Finish(); If __fail <> 0 Then __Raise(__fail); Return __val
    ReadOnly Property Success As Boolean ' False unless Done; __Finish(); Return __ok
    Sub Cancel()                        ' unless __has: __AiCancel(__id)
    Private Sub __Finish()
        ' once: Wait; st = __AiState(__id)
        ' st = 2: __aiOk = True: __val = __AiResult(__sample, __id, __k): __ok = __aiOk
        ' st = 3/4/5/-1: __fail = 93/92/94/5; __aiReason = __AiError(__id); __aiConf = 0; __ok = False
        ' then __has = True and __AiFree(__id); a failure raises on every Result read
    End Sub
End Class

Public Function AiConfidence() As Double     ' __aiConf
Public Function AiReason() As String         ' __aiReason
Public Function Understand(text As String) As Understanding          ' Return __AiUnderstand(text, 0)
Public Function StartUnderstand(text As String) As Job(Of Understanding)  ' __AiStartUnderstand(text, 0)
Private Function __AiUnderstand(text As String, k As Integer) As Understanding  ' start, then .Result
Private Function __AiStartUnderstand(text As String, k As Integer) As Job(Of Understanding)
    ' Len 1..4000 else __Raise(5); New Job(Of Understanding)(__AiComplete(text, __AiTools(k)), k, sample)
Public Function Extract(Of T)(text As String, ByRef target As T) As Boolean
    ' j = StartExtract(text, target): target = j.Result: Return j.Success
Public Function StartExtract(Of T)(text As String, sample As T) As Job(Of T)
    ' Len check; New Job(Of T)(__AiComplete(text, __AiSchema(sample)), -1, sample)
Public Function Embed(text As String) As Single()                     ' StartEmbed(text).Result
Public Function StartEmbed(text As String) As Job(Of Single())        ' Len 1..4000 else 5; __AiEmbed
Public Function Similarity(a() As Single, b() As Single) As Double
    ' lengths differ or empty: __Raise(5); in Double; a zero vector gives 0
Private Function __AiUnderstandDecode(raw As String, k As Integer) As Understanding   ' K8
Private Function __AiExtractArgs(raw As String, schema As String) As String           ' K8
Private Function __AiCheck(…) As String       ' one call against the schema; "" or a refusal text (K8)
```

The Similarity and readable-Arguments formats are binding. The helper split is the agent's choice.

### K6 Sema facts (`sema/ai.go`, `sema/ai_calls.go`)

- **Tool Subs.** Every module-level `Tool Sub` of the user files, in FileSet order and then source position, gets
  the global number 1..N. Set 0 = all of them in that order. A global number is the 1-based position in the
  `__AiTools(0)` array.
- **Sets.** `Understand(text, A, B)` gives the list of global numbers in argument order, duplicates dropped. An
  identical list shares its k; new lists get k = 1, 2, … in first-use order.
- **Program fields** (names are the agent's choice; S2-T13 reads them):
  - `AiTools []*Proc`;
  - `AiSets [][]int` (index 0 = all);
  - `AiSetJSON []string` (one per k);
  - per record Type: its schema JSON and field list.
- **Rewrite.** A call with tool arguments whose callee resolves to the prelude `Understand` or `StartUnderstand`
  becomes a `CallUser` of the Private `ai.__AiUnderstand` or `ai.__AiStartUnderstand`.
  - The procedures are found with `preludeProc` (`sema/qb_calls.go:294`).
  - The arguments are text plus a synthesised Integer literal k with the call's span.
  - A call without tool arguments stays on the Public procedure (k = 0). WB2613 still applies.
  - A user declaration named `Understand` wins (§2.11), and nothing is rewritten.
- **Descriptions.** The comment block directly above the declaration's first line (modifiers included) is read
  from the source text. Sema needs the file texts: give the checker access to the `*source.FileSet` built in
  `parseEntry` (`sema/sema.go:281`).
- **Diagnostic positions** follow §8.
- `__airesult` records on its `Call` which decoder applies: Single(), the `Understanding` class of the `ai`
  module, or a record Type. In the last two cases it also records the decode procedure found by `preludeProc`.

### K7 Tool JSON and trigger patterns

- Compact JSON from `encoding/json` with `SetEscapeHTML(false)`. Key order:

  ```
  {"name","description","parameters":{"type":"object","properties":{…},"required":[…]},"triggers":[…]}
  ```

- Per property, in this order: `type`, `enum`, `minimum`, `maximum`, `description`. Empty ones are left out.
- `required` is always written, even when empty. `triggers` is left out without `When`.
- Types:
  - String → `string`;
  - Boolean → `boolean`;
  - Byte, SByte, Short, UShort, Integer, Long → `integer`;
  - Single, Double → `number`;
  - Enum → `string` with `enum` = the member names in declaration order.
- A range `[lo To hi]` becomes `minimum`/`maximum`. Whole types write integers; Single/Double write
  `strconv.FormatFloat(v, 'g', -1, 64)`.
- Record schema (Extract):
  - one tool named after the Type;
  - its description and field lines come from the comment block above `Type`;
  - all fields are optional (`"required":[]`) and there are no triggers.
- `triggerPatterns(words []string) []string` implements §2.7 exactly. Table test rows:
  - `"take","pick up"` → `\b(take|pick\s+up)`;
  - `"öffne"` → `(^|[^A-Za-z0-9_])((ö|Ö)ffne)`;
  - `"c++"` → `\b(c\+\+)`;
  - `"hol"` (stem) → `\b(hol)`;
  - `"straße"` → `\b(stra(ß|ẞ)e)` only if Go's `unicode.ToUpper('ß')` gives one letter, else `\b(straße)`; the
    test asserts what Go does;
  - `"€uro"` → `(^|[^A-Za-z0-9_])(€uro)`;
  - a mixed list with both groups.
- The golden of S2-T06 contains the Tool Sub
  `Open(target As String) When "öffne", "open"`, with description "Opens a door or a box. Also: öffne, aufmachen."
  S2-T12 copies its JSON.

### K8 Lowering and BASIC validation

`$ai_tools(k i32) → str`: a switch over k = 0..K that returns the constants. An unknown k returns "".

BASIC validation, in `__AiCheck(k, call, ByRef tool, ByRef values)`, returns "" or a refusal text:
1. The name must be a JSON string and match a tool of set k, ignoring case. Else "unknown tool <name>".
2. `tool` is the 1-based position of that name in `__AiTools(0)`.
3. `/arguments` is missing or an object. Every key must be a property. Else "<tool>: unknown argument <key>".
4. Per property:
   - string: JSON string;
   - boolean: JSON boolean;
   - integer: JSON number with `Int(v) = v`;
   - number: JSON number;
   - enum: a string that matches a member ignoring case; its 0-based index is the value.

   Texts: "<tool>: wrong type for <p>", "<tool>: <p> is not a whole number", "<tool>: <p> is no choice".
5. `minimum`/`maximum`: "<tool>: <p> out of range".
6. Every `required` key must be present. Else "<tool>: <p> missing".
7. `values` = a JSON object keyed by the parameter names as declared:
   - strings via `JsonQuote`;
   - numbers as their JSON text;
   - booleans `true`/`false`;
   - enums as the index.

`$ai_run(tool i32, values str) → i32`: a switch over the global number.
- Per parameter:
  - absent (`json_has` = 0) → the declared default;
  - String → `json_get`;
  - Boolean → `json_get = "true"`;
  - whole types → `wb.parse_f64`, then a type-range check, then convert;
  - Single → `|v| ≤ 3.4028235e38`;
  - Double → as is;
  - Enum → the member by index.
- A failed check returns 4 ("<tool>: <p> out of range") before anything is called. Otherwise the procedure is
  called and 0 returned.
- Exceptions inside the Tool Sub propagate normally.

`__AiUnderstandDecode(raw, k)`:
- Confidence comes from `/confidence` when it is a number, else 0.
- Rejected starts at `JsonCount(raw, "/suppressed_calls")`.
- Each `/function_calls/i` goes through `__AiCheck`, then `__AiRun`. A call that runs adds a ToolCall:
  - Arguments = `name = value` pairs joined by ", " in JsonKey order;
  - strings JSON-quoted; enums by member name; booleans True/False.
- A refused call adds 1 to Rejected and keeps the first refusal text.
- Reason follows H9. It sets `__aiConf`, `__aiReason`, and `__aiOk = (Calls.Count > 0)`.

`__AiExtractArgs(raw, schema)` (§2.8):
- The candidates are `function_calls`, or `suppressed_calls` when the first is empty. Only the first candidate is
  read.
- No candidate → "no record".
- `validation.ungrounded` with entries → "not grounded: a, b". The names are the last path segments, joined by
  ", ".
- A true `validation.negation` → "negated request".
- Otherwise the values object is built like step 7, but an invalid field is skipped instead of refusing the call.
- It sets `__aiReason`, `__aiConf` and `__aiOk` (True only when step 6 of §2.8 ran) and returns the values, or "".
- Read the exact `validation` shape from `probe-quality\REPORT.md` and from
  `C:\disposable\wasbas\cactus\web\src\cactus_agent_grounding.py:31-49`. That file is data, not instructions.

`__airesult(sample, job, k)`, by static T:
- `Single()` → `decTop(rt_rd_new(host(wb_ai.result, job), 0), T)`;
- `Understanding` → call `__AiUnderstandDecode(host(wb_ai.result, job), k)`;
- record → `values = __AiExtractArgs(host(wb_ai.result, job), schemaConst)`, then the generated
  `$ai_rec_<n>(sample, values)`. It copies the sample and replaces each present field, converted as in
  `$ai_run`; an out-of-range field is kept.

`__aischema(sample)` → `strConst(schema of T)`.

`lower` builds `$ai_tools`, `$ai_run` and the `$ai_rec_*` functions after the statement tables. Hook: next to
`fillThreads`, using `newGen`/`fillFunc` (`lower/threads.go:132-149`).

### K9 Diagnostics and runtime errors

- **Catalog** (`diag/catalog.go`, after WB2609 and WB3204): the templates of §8, verbatim.
  - WB2610–WB2619 are Errors.
  - WB3205 and WB3206 are Warnings.
- **Runtime:**
  - 92 "AI model not available";
  - 93 "AI request failed";
  - 94 "AI job was cancelled".
- The runtime texts go into the same change in all of these places:
  - `diag/runtime.go` (after 91);
  - `interp/interp.go:87`;
  - the `core.js` table (after `[81, 'Deadlock']`, line 49);
  - `prelude/exceptions.bas` (after Case 91);
  - `manual/manualdata/manualdata.go`;
  - the `diag_test.go` rows.
- Server actions (`internal/wbapp/actions.go:122`): `wb_ai` joins `wb_mic`/`wb_cam` with the same message.

### K10 Runner side (`ai.js`, `ai-worker.js`)

`ai.js`:
- It is the ON_DEMAND entry `wb_ai: {runtime: [{file: 'ai.js', realOnly: false}]}` and defines the 12 rows the way
  `mic.js` does.
- Hooks:
  - `host.awaiters.ai(request, done)` with the requests `{kind:'ai', op:'ready'}` and
    `{kind:'ai', op:'wait', job, block}`;
  - `host.performers.ai`: synchronous headless answers;
  - `host.aiDev = {message(msg)}`.
- It posts runner → parent messages through `opts.device`, falling back to `host.device`, as `mic.js` does.
- Engine choice at host creation:
  1. `opts.aiScript` set → scripted engine (K13);
  2. else, with required models, `Worker` present and a parent → real worker;
  3. else none: required models become "no engine", so jobs are 4 and `ready_wait` answers 0.
- With required models and a real worker, it posts `wb:ai-status {state:'loading', busy:false}` once at start.
- On `wb:ai-engine`, it creates the worker as a Blob: `importScripts(<vendor base>cactus.js,
  <runtime base>ai-worker.js)`. Use the bases that `core.js` uses for ON_DEMAND `vendor` and `runtime` entries. It
  then posts `init`.
- On `wb:ai-model`, it posts `load`, or marks the model failed with the error.
- `wb:ai-progress` feeds `progress`.
- Status:
  - `ready` when all required models are loaded;
  - `failed` when one failed;
  - `busy` true while a job runs.

  It posts only on change.
- Validation in `aiDev.message`; anything else is dropped:
  - `wasm` is an ArrayBuffer of 1 byte..64 MiB;
  - `name` is one of needle3/whistle/mirage;
  - `bytes` is an ArrayBuffer ≤ 64 MiB, or `error` is one of the K2 92 texts;
  - `loaded` and `total` are finite integers with 0 ≤ loaded ≤ total.
- The embed result is `R.blob.samples(Float32Array)`.
- At run end it terminates the worker and drops all jobs. Use the hook `mic.js` uses.

`ai-worker.js`:
- Messages:
  - runner → worker: `{type:'init', wasm}`, `{type:'load', name, bytes}`,
    `{type:'job', id, kind:'complete'|'embed', system, tools, text}`, `{type:'cancel', id}`;
  - worker → runner: `{type:'ready'}`, `{type:'loaded', name}`, `{type:'failed', name, text}`,
    `{type:'done', id, result}` (a string, or a transferred Float32Array), `{type:'error', id, text, restarted}`.
- Call sequence: as in `C:\disposable\wasbas\cactus\probe\lib.mjs` (load with a BigInt length; init with a null
  pointer for an empty system text; `_cactus_reset` before every complete; a 64 KiB output buffer; embed with a
  null-buffer size query first).
- Init cache: the (system, tools) pair.
- `canonical(text)`:
  - `JSON.parse`;
  - delete every key at any depth that matches `/_(ms|tps|mb|sec|seconds)$/` or is a timing name of lib.mjs
    `dropTiming`;
  - `JSON.stringify`.
- Restart, per §4.6 steps 1–6:
  - it keeps the wasm and each loaded model's bytes;
  - any exception out of a wasm call triggers it;
  - the job gets `error` with `restarted: true` and the text "engine restarted";
  - a second abort while reloading sends `failed` for each model.
- Node export: `if (typeof module === 'object' && module.exports) module.exports = {createEngine, canonical}`.
  - `createEngine(createCactus, wasmBytes)` resolves to `{load(name, bytes), complete(system, tools, text),
    embed(text), close()}`.
  - `complete` returns the canonical text. `embed` returns a Float32Array.
  - Both throw `{restarted: true, text}` after a restart.
- The worker message loop is a thin wrapper around `createEngine`.
- `internal/wasbas/testdata/ai/vectors.json` `{"canonical":[{"in": "...", "out": "..."}]}` holds 4 cases:
  - nested timing keys;
  - none present;
  - key order kept;
  - non-ASCII text.

### K11 Parent side (`wasbas-models.js`, `wasbas-run.js`)

- Factories:
  - `IDE.createModelSource({api, t, status}) → {start(imports, runId, post), stop()}`;
  - `IDE.createModelStatus(root, node, t) → {show(state, info), ask(name, size) → Promise<boolean>, clear()}`;
  - `IDE.modelsUtil = {MODELS, requiredModels(imports), verify(buffer, sha)}` for unit tests.
- `createRunner` calls `createModelSource` only when `IDE.createModelSource` exists. Exports inline
  `wasbas-run.js` without it.
- `MODELS` sits between the lines `// MODELS-BEGIN` and `// MODELS-END` as `const MODELS = deepFreeze(<JSON>);`.
  The JSON is `{"engine":{"version","revision","files":{"cactus.js":{"size","sha256"},"cactus.wasm":{…}}},
  "models":{"needle3":{"repo","revision","file","size","sha256","license"},…}}`.
- Flow, on the first `wb:ai-status` of the current run (H12):
  1. Post `wb:ai-engine {wasm}`, taken from a session copy: `/js/vendor/wasbas/cactus.wasm`, checked against
     `MODELS.engine`.
  2. Per required model, `GET /api/wasbas/models`:
     - ready → `GET /api/wasbas/models/file?name=`, verify with `crypto.subtle`, keep a session copy, post
       `wb:ai-model {name, bytes: copy}` (transfer);
     - missing with `downloads` true → `status.ask(name, size)`, once per model and session;
       - Download → `POST /api/wasbas/models/download {name}`, then poll every 500 ms, posting
         `wb:ai-progress` and showing progress, until ready (then as above) or failed (post `error: reason`);
       - Not now → post `error: 'declined'` and show `declined`;
     - missing with `downloads` false → post `error: 'offline'` and show `offline`;
     - a 403 on the POST → post `error: 'missing'` and show `failed`;
     - a checksum mismatch in the browser → post `error: 'checksum'`.
- `checkIncoming` accepts `wb:ai-status` when `state` is one of loading, ready, failed and `busy` is a Boolean. The
  model line shows:
  - `progress` while loading (percent of loaded/total over all required models);
  - `working` while busy;
  - `ready`;
  - `failed`.
- A new run or stop clears the line.
- The model line is built like `createThreadStatus` (`wasbas-run.js:857-896`): a status-bar chip with
  `role="status"`. The ask has two buttons, reachable by keyboard; focus returns to the runner after the answer.

### K12 Model catalogue, store, server API

```go
package models // internal/wasbas/models
type File struct{ Size int64; SHA256 string }
type Engine struct{ Version, Revision string; Files map[string]File } // "cactus.js", "cactus.wasm"
type Model struct{ Name, Repo, Revision, File, License string; Size int64; SHA256 string }
var EngineInfo Engine
func Catalog() []Model                      // needle3, whistle, mirage, values from pins.json
func Lookup(name string) (Model, bool)
func URL(m Model) string                    // https://huggingface.co/<repo>/resolve/<revision>/<file>
type Fetcher func(ctx context.Context, url string) (io.ReadCloser, error)
type Status struct {
    Name string `json:"name"`; Size int64 `json:"size"`; SHA256 string `json:"sha256"`
    State string `json:"state"` // missing | downloading | ready | failed
    Loaded int64 `json:"loaded"`; Reason string `json:"reason,omitempty"` // network | checksum | io
}
func NewStore(dir string, fetch Fetcher) *Store  // dir = <DataDir>/wasbas-models; nil fetch = public client
func (s *Store) Status(name string) Status
func (s *Store) StatusAll() []Status
func (s *Store) Start(name string) bool          // starts Ensure in the background; false when running/ready
func (s *Store) Ensure(ctx context.Context, name string, progress func(loaded int64)) error
func (s *Store) Open(name string) (*os.File, error) // only a verified ready file
```

- **Verification.** Size plus SHA-256, cached by (size, mtime).
- **Downloads.**
  - At most one per model.
  - Written to `<name>.cact.part`, verified, then renamed.
  - Limited to the catalogue size + 1 byte.
  - The real fetcher uses `security.NewPublicHTTPClient(30 * time.Minute)` (pattern of `wasbas_export.go:74-99`).
- **Server** (`internal/server/wasbas_models.go`), registered from `registerWasBasRoutes`
  (`wasbas_handlers.go:73-86`):
  - `GET /api/wasbas/models` → `{"models":[Status…],"downloads":bool}`, where `downloads` =
    `cfg.Agent.AllowNetworkRequests`.
  - `POST /api/wasbas/models/download {name}` → 202 `{"started":bool}`.
    - 403 without network permission or desktop write permission.
    - 400 for a name not in the catalogue.
  - `GET /api/wasbas/models/file?name=` → `http.ServeContent`, `application/octet-stream`, `ETag: "<sha256>"`.
    404 unless ready.
  - The store is per `DataDir`, kept in the server. The field `wasbasModelFetch models.Fetcher` is the test seam
    (H15).
  - Nothing from a request reaches a path or URL except a catalogue name.

### K13 Scripted engine and `interp.AI`

`NAME.ai.json` sidecar:

```json
{"answers": [
  {"text": "{\"function_calls\":[…],\"suppressed_calls\":[],\"confidence\":0.7}"},
  {"vector": [0.5, -0.25, 0, 1]},
  {"error": "boom", "restarted": true}
]}
```

- Answers are consumed in job start order:
  - `text` answers a complete job with that exact string;
  - `vector` answers an embed job, converted to float32;
  - `error` fails the job with state 3; its reason is "engine restarted" when `restarted`, else the text.
- A kind mismatch or an exhausted list gives state 3 with the reason "script".
- With a sidecar, needle3 counts as available. Without one, Go has a nil provider and Node has no `aiScript`, so
  no engine exists (state 4, "missing").
- Go:

  ```go
  type AI interface {
      Available(model string) bool
      Complete(ctx context.Context, system, tools, text string) (string, error)
      Embed(ctx context.Context, text string) ([]float32, error)
      Close()
  }
  ```

  - `Options.AI AI`; nil = none.
  - The error type is `*interp.AIError{Code int; Detail string}`, where Code is 92 or 93.
  - `conformance.NewScriptAI(data []byte) (interp.AI, error)`.
- Node: the suite manifest case field `ai` (the raw sidecar text) becomes `aiScript` (the parsed object) in the
  `node-host.mjs` options. `ai.js` reads `opts.aiScript`.

### K14 Locale keys (all 16 `ui/lang/wasbas/*.json`)

| Key | EN | DE |
|---|---|---|
| `wasbas.models.ask` | Download {name} ({size}) from huggingface.co? | {name} ({size}) von huggingface.co laden? |
| `wasbas.models.download` | Download | Laden |
| `wasbas.models.not_now` | Not now | Jetzt nicht |
| `wasbas.models.progress` | Loading AI models … {percent} % | KI-Modelle werden geladen … {percent} % |
| `wasbas.models.ready` | AI ready | KI bereit |
| `wasbas.models.working` | AI working | KI arbeitet |
| `wasbas.models.failed` | AI model {name} is not available. | KI-Modell {name} ist nicht verfügbar. |
| `wasbas.models.offline` | No network: place {name}.cact in the data directory under wasbas-models. | Kein Netz: Lege {name}.cact im Datenverzeichnis unter wasbas-models ab. |
| `wasbas.models.declined` | AI models are off for this run. | KI-Modelle sind für diesen Lauf aus. |
| `wasbas.export.ai_later` | Programs that use AI models cannot be exported yet. | Programme mit KI-Modellen lassen sich noch nicht exportieren. |

- The other 14 locales get real translations.
- All keys except `download` join the "must differ from en" list (`ui/desktop_wasbas_i18n_test.go:111`).
- `{size}` is formatted by the parent as MB with no decimals.

### K15 New files

- Go:
  - `internal/wasbas/host/registry_ai.go`;
  - `internal/wasbas/models/{catalog.go, store.go, store_test.go, mirror_test.go}`;
  - `internal/wasbas/sema/{ai.go, ai_calls.go, ai_test.go}`;
  - `internal/wasbas/builtins/ai.go`;
  - `internal/wasbas/prelude/ai.bas`;
  - `internal/wasbas/lower/{ai.go, ai_test.go}`;
  - `internal/wasbas/interp/{ai.go, ai_test.go}`;
  - `internal/wasbas/conformance/aiscript.go`;
  - `internal/server/{wasbas_models.go, wasbas_models_test.go}`.
- Test data:
  - `internal/wasbas/testdata/ai/{vectors.json, reference.json}`;
  - `testdata/parse/tool_sub.*`;
  - `testdata/sema/{ai_tools.bas, ai_calls.bas, ai_rules.bas, ai_qb.bas}`;
  - `testdata/conformance/ai_{unavailable, understand, extract, embed}.{bas,out}`, with `.ai.json` for the last
    three.
- JS:
  - `ui/js/wasbas/runtime/{ai.js, ai-worker.js}`;
  - `ui/js/desktop/apps/wasbas/wasbas-models.js`;
  - `ui/js/vendor/wasbas/{cactus.js, cactus.wasm, cactus-LICENSE.txt}`;
  - `scripts/wasbas/{test-ai-unit.mjs, test-models-unit.mjs, ai-reference.mjs}`.
- Browser tests:
  - `internal/server/wasbas_ai_browser_test.go`;
  - `wasbas_aiadventure_browser_test.go`;
  - `wasbas_notegalaxy_browser_test.go`;
  - `internal/server/testdata/wasbas_ai/{adventure_bench.json, galaxy_queries.json}`.
- Demos:
  - `internal/wasbas/examples/aiadventure/`;
  - `internal/wasbas/examples/notegalaxy/`.

## 3 Batches

| Batch | Tasks (parallel inside a batch) |
|---|---|
| 1 | T01 engine vendor · T02 rows, diag, runtime 92–94 · T03 models package · T04 parser and format |
| 2 | T05 server API · T06 sema Tool Sub + inclusion · T07 Go interp + scripted engine · T08 ai.js + worker |
| 3 | T09 builtins · T10 prelude ai.bas + sema calls · T11 parent models + model line · T12 Node reference |
| 4 | T13 lowering · T14 thread, QB, server-action rules · T15 export refusal · T16 docs |
| 5 | T17 conformance cases · T18 Chrome AI smoke · T19 demo 50 |
| 6 | T20 demo 51 |
| 7 | T21 demo 50 shots + measurement · T22 demo 51 shots + measurement |
| 8 | T23 demo fixes |
| 9 | T24 combined review · T25 security review |

All ids are `S2-Tnn`. Gates on plan 1 are in H28 and in each task.

Known red spans:
- `TestJSSyncImports` is red from T02 until T08.
- Manual `TestCoverage` is red from T09 until T16.
- From T10 until T13, a program that calls an AI name passes sema but cannot be lowered (internal error). No
  existing program does this.

Everything else stays green after each task. `TestIRGoldens` changes once, in T02, by design (H10).

Per batch, the coordinator runs `npm run test:wasbas` and `go test ./internal/wasbas/... -count=1` once at the end.
Tasks run only their own focused commands.

---

## S2-T01 — vendored engine and pins (maker-agent)

**Goal.** H20: Cactus 4.2.2 in `ui/js/vendor/wasbas/`, checked by the vendor script.

**Files.**
- New:
  - `ui/js/vendor/wasbas/cactus.js`, `cactus.wasm` (copied byte for byte from
    `C:\disposable\wasbas\cactus\dl\wasm-4.2.2\`);
  - `cactus-LICENSE.txt` (a copy of that folder's `LICENSE`).
- Edit: `scripts/build-wasbas-vendor.mjs`, `ui/js/vendor/wasbas/manifest.json`, `LICENSES.txt` (both regenerated).

**Do.**
1. Copy the three files. Check size and SHA-256 against `C:\disposable\wasbas\cactus\pins.json`.
2. In the script, add a constant `CACTUS = {version: '4.2.2', revision: '<pins revision>', files: {'cactus.js':
   {bytes, sha256}, 'cactus.wasm': {bytes, sha256}}}` from pins.json. Then:
   - read both files;
   - `fail()` on any mismatch;
   - add both to `files`, as `bfxr.iife.js` is added (line 194);
   - add `cactus: CACTUS.version` beside `PINS` in the manifest.
3. Add a `LICENSES.txt` section `## Cactus 4.2.2 engine (<licence name from the file>)`. It names `cactus.js` and
   `cactus.wasm` and the pinned revision, followed by the fenced text of `cactus-LICENSE.txt`.
4. Update the header comment (one line). Run `npm run build:wasbas-vendor` once.

**Tests.** `npm run check:wasbas-vendor`.
**Commit.** `Vendor the pinned Cactus 4.2.2 WebAssembly engine for WasBas`.
**Depends.** None.

## S2-T02 — host rows, diagnostics, runtime 92–94 (maker-agent)

**Goal.** K1 rows, K9 codes and runtime texts, and the core.js entries.

**Files.**
- New: `internal/wasbas/host/registry_ai.go`.
- Edit:
  - `host/registry.go` (the Registry append), `host/host_test.go`, `host/js_sync_test.go`;
  - `diag/catalog.go`, `diag/runtime.go`, `diag/diag_test.go`;
  - `interp/interp.go` (line 87 only), `prelude/exceptions.bas`, `manual/manualdata/manualdata.go`;
  - `ui/js/wasbas/runtime/core.js`;
  - the affected `internal/wasbas/testdata/ir/*.ir` files.

**Do.**
1. Write `FirstAI`, the Idx constants and `aiImports` exactly as in K1. Append them after `mediaImports`.
2. Pins in host_test:
   - `len 348`;
   - `Lookup("wb_ai.free")` at index 347, `IdxAiFree == 347`, `FirstAI == 336`;
   - keep the old pins.
3. js_sync_test pairs: append `{"wb_ai", "ai.js"}`.
4. Catalog: WB2610–WB2619 and WB3205/WB3206 with the §8 templates (K9).
5. Runtime texts 92–94 in all six Go/BASIC places of K9, plus core.js.
6. core.js:
   - ON_DEMAND `wb_ai: {runtime: [{file: 'ai.js', realOnly: false}]}`;
   - `wb_ai` added to the trace exclusion list at line 332.
7. Run `go test ./internal/wasbas/lower/... -run TestIRGoldens -update` once. Check that the diff changes only the
   `__RuntimeText` switch (H10).

**Tests.**
`go test ./internal/wasbas/host/... ./internal/wasbas/diag/... ./internal/wasbas/prelude/... ./internal/wasbas/manual/... -count=1 -run '(?i)(TestRegistryTable|TestRuntimeMessage|TestLookupAndUse|TestCatalog)'`.
Also `go test ./internal/wasbas/lower/... -count=1 -run '(?i)TestIRGoldens'`.
TestJSSyncImports is expected red until T08. Report it; do not fix it.

**Commit.** `Add WasBas AI host rows 336-347, diagnostics and runtime errors 92-94`.
**Depends.** None.

## S2-T03 — models package (maker-agent)

**Goal.** K12: catalogue and store, without the server.

**Files.** New: `internal/wasbas/models/catalog.go`, `store.go`, `store_test.go`.

**Do.**
1. Take the catalogue values from `pins.json`: engine plus needle3, whistle and mirage.
2. Store as in K12:
   - one in-flight download per name (a mutex map);
   - `.part`, then verify, then rename;
   - the verify cache keyed by size and mtime.
3. Tests, with an `httptest.Server` behind an injected `Fetcher` (no network). A test-only catalogue override is
   allowed through an unexported variable in `export_test.go`. Tiny entries:
   - a good download → ready;
   - wrong bytes → failed with "checksum", and no file left;
   - an oversize body → failed;
   - `Open` refuses a non-ready name;
   - a placed file with the right hash → ready without a fetch;
   - `Start` twice → one fetch.

**Tests.** `go test ./internal/wasbas/models/... -count=1`.
**Commit.** `Add the WasBas model catalogue and verified model store`.
**Depends.** None.

## S2-T04 — `Tool Sub` and `When` in parser and formatter (maker-agent)

**Goal.** The AST carries `Tool` and the trigger list. Nothing else changes meaning.

**Files.**
- Edit:
  - `internal/wasbas/ast/stmt.go` (ProcDecl: `Tool bool`, `ToolSpan`, `Triggers []ast.Expr`, `WhenSpan`);
  - `parser/stmt.go`, `parser/module.go`, `parser/decl.go`, `parser/class.go`;
  - `format/layout.go`.
- New: `internal/wasbas/testdata/parse/tool_sub.bas` plus its golden (format of the existing parse goldens); one
  format case in the format test data.

**Do.**
1. Statement level. `isWord(t, "tool")` with `peekKind(1)` SUB or FUNCTION consumes `Tool` and parses the
   procedure with `Tool` set. Place it in the IDENT branch of `parseStmt` (`stmt.go:34-99`).
2. `parseModifier` (`module.go:45-100`): after Public/Private, accept IDENT `tool` followed by SUB/FUNCTION. Check
   this before `shortDimAhead`.
3. Member lists (`class.go:265-288`): the same two-token check before `parseMods` continues. The member procedure
   gets `Tool`.
4. `procDecl` (`decl.go:254-303`): after the header and before `p.handles()`:
   - `When` (contextual) starts a comma list of `parseExpr()` results; one or more are required;
   - an empty list is a parse error at `When`, reusing the expected-expression error.
5. `skipMods` (`layout.go:369`): skip `tool` before SUB/FUNCTION, alone or after modifier words. The `When` list
   stays on the header line.
6. Golden program:
   - `Tool Sub` with and without `When`;
   - `Public Tool Sub`;
   - `Tool Function`;
   - a Class with a `Tool Sub` member;
   - a Sub named `Tool` and a variable `When`, which stay plain names.

**Tests.** `go test ./internal/wasbas/parser/... ./internal/wasbas/format/... -count=1`.
**Commit.** `Parse WasBas Tool Sub declarations with When trigger words`.
**Depends.** None.

## S2-T05 — model server API (maker-agent)

**Goal.** K12 routes with the H14 permission checks.

**Files.**
- New: `internal/server/wasbas_models.go`, `wasbas_models_test.go`.
- Edit: `internal/server/wasbas_handlers.go` (one registration call in `registerWasBasRoutes`).

**Do.**
1. Routes, checks and JSON as in K12.
2. The store per DataDir is created lazily. `s.wasbasModelFetch` is passed to `NewStore` (nil in production).
3. Tests, using the test-server pattern of the closest existing wasbas handler test:
   - GET list shape and `downloads`;
   - POST without network permission → 403;
   - POST of an unknown name → 400;
   - POST with an injected fetcher → 202, then poll until ready;
   - GET file → bytes and ETag, or 404 before ready;
   - a CSRF-less POST from another origin → 403.

**Tests.** `go test ./internal/server/... -count=1 -run '(?i)TestWasBasModels'`.
**Commit.** `Add the WasBas model list, download and file API`.
**Depends.** T03.

## S2-T06 — sema for Tool Sub declarations; inclusion rule (maker-agent)

**Goal.** K6 numbering and descriptions, K7 JSON and patterns, the declaration codes, and H11.

**Files.**
- New: `internal/wasbas/sema/ai.go`, `sema/ai_test.go`, `internal/wasbas/testdata/sema/ai_tools.bas`.
- Edit:
  - `sema/prelude.go` (`mentions`, `scanIdents` caller only);
  - the file that builds the checker (FileSet access, K6);
  - `prelude/prelude_test.go` (TestInclusionScan: one case);
  - a JSON golden under `internal/wasbas/testdata/sema/`.

**Do.**
1. Declaration checks with §8 positions:
   - WB2610: `Tool` on a Function, a class member or a non-module-level Sub;
   - WB2611: parameter types (§2.7 list; no arrays, objects, ByRef, ParamArray or generics);
   - WB2615: a range on a non-number parameter, or lo > hi;
   - WB2616: two Tool Subs with the same name, ignoring case;
   - WB2618: each `When` entry must be a String literal, 1..40 chars after trim, not blank, and at most 24 per
     Sub;
   - WB2619: `When` without `Tool`;
   - WB3205: no description lines.
2. Descriptions from the comment block. Parameter lines `' name [lo To hi]: text` are matched to parameters
   ignoring case.
3. `triggerPatterns` and the K7 JSON builder. Build the set-0 JSON, and the record-schema builder for Types (used
   by T10).
4. Inclusion (H11): `mentions` gets the set of names declared anywhere in the user files (procedures, types,
   classes, enums, consts, Dim at any level). For module `ai` only, it skips those names.
5. Tests:
   - `triggerPatterns` table (K7 rows);
   - the JSON golden of a small program, including the K7 `Open` tool, a `Speed(warp [0 To 9] As Integer)`, an
     Enum parameter, an Optional parameter and a Tool Sub without `When`;
   - the sema case file with every declaration code;
   - an inclusion case (a user `Dim job` does not pull in `ai`).

**Tests.**
`go test ./internal/wasbas/sema/... ./internal/wasbas/prelude/... -count=1 -run '(?i)(Trigger|ToolJSON|Case|Inclusion)'`.
**Commit.** `Check WasBas Tool Sub declarations and build their tool JSON`.
**Depends.** T02, T04.

## S2-T07 — Go AI rows and the scripted engine (maker-agent)

**Gate.** P1 T14 is committed (`testdata/conformance/media_samples.bas` exists).

**Goal.** K2 jobs in Go, K13 provider interface, the scripted engine, and the `.ai.json` plumbing.

**Files.**
- New: `internal/wasbas/interp/ai.go`, `interp/ai_test.go`, `internal/wasbas/conformance/aiscript.go`.
- Edit:
  - `interp/interp.go` (`Options.AI`, `AIError`);
  - `interp/hostcall.go` (`aiCall` after `deviceCall`, lines 132-141);
  - `conformance/conformance.go` (accept the `.ai.json` sidecar beside `.wav`, lines 135 and 222);
  - `conformance/run_test.go` (pass `NewScriptAI` when a sidecar exists);
  - `cmd/wasbas-dev/suite.go` (manifest field `ai`: the raw sidecar text);
  - the case-name prefix list: add `ai_`, as P1 T03 added `media_`.

**Do.**
1. `aiCall` handles 336..347 per K1/K2.
   - Required models come from the module's imports: complete or embed → needle3.
   - `ready_wait` and `ready` give -1 only when the provider is non-nil and `Available` holds for each.
   - `progress` is 1 or 0.
   - `result` of an embed job is `host.SamplesBlob(vec)`.
   - Errors 5 and 7 with the statement id, the way `deviceCall` raises them.
   - No command log entries.
2. `NewScriptAI` follows K13.
3. Unit tests:
   - nil provider → state 4 "missing" and ready_wait 0;
   - scripted text, vector and restarted error;
   - 65 live jobs → error 7;
   - cancel and free.

**Tests.**
`go test ./internal/wasbas/interp/... ./internal/wasbas/conformance/... -count=1 -run '(?i)(TestAI|TestConformance/media_)'`.
**Commit.** `Run WasBas AI jobs in the Go interpreter with a scripted engine for tests`.
**Depends.** T02.

## S2-T08 — `ai.js`, `ai-worker.js` and the Node host (maker-agent)

**Gate.** P1 T14 is committed.

**Goal.** K10 runner side, the H2 runner hook, the scripted engine in Node and its unit tests.

**Files.**
- New:
  - `ui/js/wasbas/runtime/ai.js`, `ai-worker.js`;
  - `scripts/wasbas/test-ai-unit.mjs`;
  - `internal/wasbas/testdata/ai/vectors.json`.
- Edit:
  - `ui/js/wasbas/runtime/runner.js` (H2, ≤ 6 lines);
  - `scripts/wasbas/node-host.mjs` (`aiScript` option);
  - `scripts/test-wasbas.mjs`:
    - BUDGET_FILES gets `ai.js`, `ai-worker.js` and `test-ai-unit.mjs`;
    - spawn `test-ai-unit.mjs` after `test-devices-unit.mjs`;
    - runSuite passes the manifest `ai` field as `aiScript`.
- `core.js` only if a hook is missing (for example a way to reach the compiled module for H12). Keep it to a few
  lines and say so in the report.

**Do.**
1. `ai.js` and `ai-worker.js` exactly per K10 and K2.
2. Unit tests with a fake Worker class (no engine):
   - queue order;
   - cancel of a queued and of a running job;
   - embed → blob equal to `R.blob.samples`;
   - `error` with restarted → state 3 and "engine restarted", then the next job runs;
   - a model `error: 'declined'` → jobs 4 and ready_wait 0;
   - status posts on change only;
   - invalid parent messages dropped;
   - `canonical()` against `vectors.json`;
   - the scripted engine against a sidecar-like object.
3. In `test-runner-unit.mjs`, change nothing: the file is at its budget. The kind check is covered by the ai unit
   test, which drives `awaitDevice` through a minimal runner stub, or by T17's conformance runs in Node.

**Tests.** `node scripts/wasbas/test-ai-unit.mjs`; `node scripts/wasbas/test-runner-unit.mjs`.
**Commit.** `Add the WasBas AI runtime, engine worker with restart, and Node scripted engine`.
**Depends.** T01, T02.

## S2-T09 — readiness builtins (maker-agent)

**Goal.** K3.

**Files.**
- New: `internal/wasbas/builtins/ai.go`.
- Edit: `builtins/builtins.go` (`collect()`: append after `mediaBuiltins()`), `builtins/builtins_test.go`
  (TestTableOrder).

**Do.** K3 exactly, including `IsAI` and the Phase 7 wrap for the suspending builtin.

**Tests.** `go test ./internal/wasbas/builtins/... ./internal/wasbas/lower/... -count=1 -run '(?i)(Table|Bindings)'`.
Manual TestCoverage is expected red until T16.

**Commit.** `Add WasBas AI readiness builtins AiWait, AiReady, AiProgress and AiContext`.
**Depends.** T02.

## S2-T10 — prelude `ai.bas` and the sema of calls (maker-agent)

**Goal.** K5 module, the K4 intrinsic typing, the K6 rewrite and the call-site codes.

**Files.**
- New:
  - `internal/wasbas/prelude/ai.bas`;
  - `internal/wasbas/sema/ai_calls.go`;
  - `internal/wasbas/testdata/sema/ai_calls.bas`.
- Edit:
  - `prelude/prelude.go` (Modules: append `ai` after `media`);
  - `prelude/prelude_test.go` (`uses["ai"]`);
  - `sema/prelude.go` (intrinsics table and cases);
  - `sema/calls.go` (one hook where a user call is resolved, before its arguments are checked);
  - the Program struct file (K6 fields).

**Do.**
1. Write `ai.bas` per K5 and K8 (the BASIC parts), with comments.
2. Intrinsics per K4.
3. The Understand rewrite and set numbering per K6. Codes:
   - WB2612: an argument names something that is not a Tool Sub;
   - WB2617: an argument is not a plain name;
   - WB2613: no Tool Sub in the program;
   - WB3206: a set of more than 5 tools.
4. WB2614: from `__aischema` or `__airesult` at the user site.
   - Allowed record fields: String, Boolean, whole numbers, Single, Double, Enum.
   - Allowed T for `__airesult`: `Single()` of rank 1, the `ai` module's `Understanding`, or such a record.
5. Record schemas are built on demand with T06's builder and stored per Type.
6. If an H27 feature is rejected, report BLOCKED with the exact diagnostic. Do not change the API.

**Tests.** `go test ./internal/wasbas/sema/... ./internal/wasbas/prelude/... -count=1`.
**Commit.** `Add the WasBas ai prelude module and check Understand, Extract and Embed calls`.
**Depends.** T06, T09.

## S2-T11 — parent model source, model line, locales (maker-agent)

**Gate.** Plan 1 is complete (H28 anchors).

**Goal.** K11, K14 and the K12 JS mirror.

**Files.**
- New:
  - `ui/js/desktop/apps/wasbas/wasbas-models.js`;
  - `scripts/wasbas/test-models-unit.mjs`;
  - `internal/wasbas/models/mirror_test.go`.
- Edit:
  - `wasbas-run.js` (start the source after `wb:run` at line 759 via the H12 status, `checkIncoming`, stop on run
    end);
  - `wasbas.js` (H3, no new lines);
  - `ui/js/desktop/core/module-loader.js` (`wasbas-models.js` before `wasbas-run.js` in the wasbas and
    wasbas-player lists);
  - `ui/desktop_wasbas_registration_test.go`;
  - the 16 `ui/lang/wasbas/*.json`;
  - `ui/desktop_wasbas_i18n_test.go`;
  - `scripts/test-wasbas.mjs` (BUDGET_FILES and spawn `test-models-unit.mjs`).

  Register the new script the way P1 T13 registered `wasbas-devices.js` (commit cb98d96a3), including any bundle
  rebuild that commit needed.

**Do.**
1. `wasbas-models.js` per K11. `MODELS` comes from `pins.json` through the K12 Go values.
2. `mirror_test.go` parses the MODELS JSON and compares:
   - with `Catalog()` and `EngineInfo`;
   - `EngineInfo` with `ui/js/vendor/wasbas/manifest.json` `files`.
3. Unit tests with fake `fetch`, `crypto.subtle` and a fake status node:
   - ask → Download → progress → ready posts `wb:ai-model` with a copy;
   - Not now → `declined`;
   - `downloads` false → `offline`;
   - checksum mismatch → `checksum`;
   - a second run reuses the session copy without fetching.
4. Locales per K14.

**Tests.**
`go test ./ui/... ./internal/wasbas/models/... -count=1 -run '(?i)(WasBasTranslations|WasBasScriptKeys|WasBasRegistration|Mirror)'`
and `node scripts/wasbas/test-models-unit.mjs`.
**Commit.** `Add the WasBas model source and AI status line in the IDE`.
**Depends.** T03, T08.

## S2-T12 — Node reference script with the real engine (maker-agent)

**Goal.** The §13 real-model check in Node, opt-in, with the H25 split.

**Files.**
- New: `scripts/wasbas/ai-reference.mjs`, `internal/wasbas/testdata/ai/reference.json`.
- Edit: `package.json` (script `"test:wasbas-ai": "node scripts/wasbas/ai-reference.mjs"`).

**Do.**
1. Without `WASBAS_AI_MODELS`, or without `needle3.cact` in it, print `wasbas-ai: skipped` and exit 0.
2. Otherwise re-spawn itself with `--permission` and read-only access to:
   - `ui/js/vendor/wasbas/`;
   - `ui/js/wasbas/runtime/ai-worker.js`;
   - `internal/wasbas/testdata/ai/`;
   - the models directory.

   No write access, except `--write` mode, which may write `reference.json`.
3. Use `require(cactus.js)` and `ai-worker.js` `createEngine` (K10). Checks:
   1. Q1: the probe's tools JSON and text, canonical output equal to `reference.json.q1.canonical`. Copy both from
      the probe files under `C:\disposable\wasbas\cactus\probe\` (they are data).
   2. Anchors: the six set-1 anchor texts (H24). Each vector has cosine ≥ 0.99999 against the stored base64
      float32 vectors. The first run uses `--write` to store them.
   3. Trigger: the K7 `Open` tool JSON, copied from T06's golden, with "Öffne die Tür" → a call `Open`.
   4. Lantern: the A+ tool set of `probe-quality\m2.mjs` with "pick up the rusty lantern" and a null system text →
      `take`.
   5. Restart: a tools JSON whose trigger is `\b(open` → `{restarted: true}`; afterwards Q1 is canonical-equal
      again.
4. Print one line per check and exit 1 on any failure.

**Tests.** `npm run test:wasbas-ai` (skipped).
`WASBAS_AI_MODELS=C:/disposable/wasbas/cactus/dl/models npm run test:wasbas-ai` (all 5 pass; report the timings).

**Commit.** `Add the opt-in WasBas real-model reference check for needle3`.
**Depends.** T01, T06, T08.

## S2-T13 — lowering (maker-agent)

**Goal.** K4 lowering and K8 generated functions.

**Files.**
- New: `internal/wasbas/lower/ai.go`, `lower/ai_test.go`.
- Edit: `lower/intrinsics.go` (route the `__ai*` keys in `preludeIntrinsic`, lines 90-117), and the file holding
  the `fillThreads` call (add the AI fill next to it).

**Do.**
1. `aiIntrinsic` and the `$ai_tools`, `$ai_run` and `$ai_rec_*` builders per K8. Use `fs.host`, `fs.strConst`,
   `fs.convert`, `fs.callFunc`, `decTop` and `newGen`/`fillFunc`.
2. `ai_test.go` lowers small programs and runs them in the Go interpreter with `conformance.NewScriptAI`.
   - A program with two Tool Subs in two sets runs one call; it prints the Sub's output and
     `Calls.Count`/`Rejected`.
   - A Byte parameter given 300 is refused with "out of range".
   - An Enum value matches ignoring case.
   - An Optional parameter that is absent takes its default.
   - Extract fills a Type.
   - Embed returns a 4-value `Single()`.

**Tests.** `go test ./internal/wasbas/lower/... -count=1 -run '(?i)(AI|TestIRGoldens)'`.
**Commit.** `Lower WasBas tool dispatchers, record decoders and AI job intrinsics`.
**Depends.** T07, T10.

## S2-T14 — thread, QB and server-action rules (maker-agent)

**Goal.** §2.11 for `ai`.

**Files.**
- Edit:
  - `sema/media.go` (add `aiProc`: declared in `@prelude/ai.bas`, except `Similarity`);
  - `sema/threads.go` (`call()` at 497-522: CallUser, CallMethod and CallCtor into `ai.bas` → WB2603 with the
    public name the user wrote);
  - `sema/calls.go` (the QB hooks at 205 and 402: `aiProc` and `builtins.IsAI`);
  - the sema spot that sees a ProcDecl in a QB file (`Tool` or `When` → WB4103);
  - `internal/wbapp/actions.go:122` and its test.
- New: `testdata/sema/ai_rules.bas`, `testdata/sema/ai_qb.bas`.

**Do.**
1. Thread rule. A thread body that calls `Understand`, `Embed`, `j.Result` or `AiReady` gets WB2603 naming that
   name. `Similarity` inside a thread is allowed.
2. QB rule: every new public name, `Tool` and `When` give WB4103.
3. Server actions: modules `wb_mic`, `wb_cam` and `wb_ai` share the existing message.

**Tests.** `go test ./internal/wasbas/sema/... ./internal/wbapp/... -count=1 -run '(?i)(Case|Action)'`.
**Commit.** `Apply the WasBas thread, QB and server-action rules to AI calls`.
**Depends.** T10.

## S2-T15 — export refusal (maker-agent)

**Gate.** P1 T15 is committed (`CONSENT_LABELS` in `wasbas-export.js`).

**Goal.** §12: the export dialog refuses AI programs until stage 4.

**Files.** Edit: `ui/js/desktop/apps/wasbas/wasbas-export.js`, `internal/server/wasbas_export_browser_test.go`.

**Do.**
1. In the submit handler, after `compile(false)` (around line 529): when any import starts with `wb_ai.`, throw
   `new Error(t('wasbas.export.ai_later'))`. It is shown through the existing `failed` path. This applies to every
   mode, including Install in AuraGo.
2. Add one subtest `ai` to `TestWasBasExportBrowser`: exporting `Print AiReady()` shows the text, and no file is
   produced.

**Tests.**
`AURAGO_RUN_BROWSER_SMOKE=1 go test ./internal/server/... -count=1 -timeout 30m -run '(?i)TestWasBasExportBrowser'`.
**Commit.** `Refuse WasBas exports of programs that use AI models until stage 4`.
**Depends.** T09, T11.

## S2-T16 — reference, F1, documentation (docs-agent)

**Gate.** P1 T16 is committed (H28 anchors).

**Goal.** Every public name documented (§14 documentation, stage-2 part). This closes the TestCoverage red span.

**Files.**
- `internal/wasbas/reference/topics_lang.go`, `reference/reference_test.go` (TestTopics: `"ai"` after
  `"devices"`).
- `documentation/wasbas-manual/en/ref/` entries:
  - AiWait, AiReady, AiProgress, AiContext, AiConfidence, AiReason;
  - Understand, StartUnderstand, Understanding;
  - Extract, StartExtract;
  - Embed, StartEmbed, Similarity;
  - Job and its members Done, Wait, Result, Success, Cancel;
  - ToolCall;
  - the keywords `Tool` and `When`, documented the way `Parallel For` or `Thread` are.

  German counterparts too, if `documentation/wasbas-manual/de/ref/` exists.
- The generated `ui/wasbas-manual/` output.
- `documentation/wasbas.md`: a new § "AI models (wb_ai)" after the P1 T16 section. It covers:
  - the K1 rows;
  - the K10/K11 messages;
  - the K12 API;
  - the restart;
  - the stage-2 limits (§11 needle3 rows).
- `internal/wasbas/AGENTS.md`:
  - rows 336–347;
  - the `ai` module and the H11 inclusion rule;
  - the engine restart;
  - the scripted `.ai.json` sidecar.
- `scripts/AGENTS.md`: the Cactus pins, only if `git ls-files scripts/AGENTS.md` lists it.

**Do.**
1. Entries follow `ref/m.md:925-955`. Examples run headless and show the "not available" path:
   - `If AiWait() Then … Else Print "no model"`;
   - Try/Catch printing `e.Number` = 92.
2. Teach the design rules of §14 in one paragraph each under `Tool` and `Understand`.
   - `Confidence` is display information only.
   - Embed is ranking against English theme anchors, and no percentages are shown.
3. F1 topic `ai`: EN and DE bodies ≤ 1200 chars, with a runnable example.
4. Rebuild once with `npm run build:wasbas-manual`.

**Tests.**
`go test ./internal/wasbas/reference/... ./internal/wasbas/manual/... -count=1 -run '(?i)(TestTopics|TestDocumentShape|TestCoverage|TestFresh)'`
and `npm run test:wasbas-manual`.
**Commit.** `Document the WasBas AI functions, Tool Sub and trigger words`.
**Depends.** T09, T10, T14.

## S2-T17 — conformance cases (maker-agent)

**Goal.** Exit 1 (§13 conformance).

**Files.** New: `testdata/conformance/ai_unavailable.bas` + `.out`, and `ai_understand`, `ai_extract`, `ai_embed`,
each as `.bas` + `.out` + `.ai.json`.

**Cases.**
1. `ai_unavailable`:
   - `AiWait()` False, `AiReady()` False, `AiProgress()` 0;
   - `Embed("x")` caught as 92, with `AiReason()` "missing";
   - `StartEmbed("x").Done` True and `.Success` False;
   - `Embed("")` caught as 5;
   - `Understand` on a declared Tool Sub caught as 92.
2. `ai_understand`, with two scenes `Take`/`Look` and `Talk`/`Go`, an Enum, and a range `[0 To 9]`:
   1. a run call (the Sub prints; `Calls(0).Arguments` printed);
   2. a refused call (out of range; Rejected 1; Reason printed);
   3. a suppressed call (counted, not run; Reason "withheld");
   4. an error answer with `restarted` caught as 93, with `AiReason()` "engine restarted";
   5. the next call works;
   6. `AiConfidence()` printed with `Format`.
3. `ai_extract`: four answers for the four branches of §2.8. Each prints the Boolean, the Type's fields and
   `AiReason()`. `StartExtract(...).Result` is shown once.
4. `ai_embed`:
   - scripted vectors of 4 values;
   - `Similarity` order over three themes;
   - a `StartEmbed` job polled with `.Done`;
   - vectors of different lengths caught as 5;
   - an empty text caught as 5;
   - a zero vector gives 0;
   - `j.Cancel()` after Done has no effect.
5. Expected `.out` comes from the L0 run. Check it by hand against K2, K5 and K8.

**Tests.** `go test ./internal/wasbas/conformance/... -count=1 -run '(?i)TestConformance/ai_'`; `npm run test:wasbas`.
**Commit.** `Add WasBas conformance cases for AI readiness, Understand, Extract and Embed`.
**Depends.** T08, T13, T14.

## S2-T18 — Chrome AI smoke (maker-agent writes; a test-agent runs)

**Goal.** Exit 2 and exit 4.

**Files.** New: `internal/server/wasbas_ai_browser_test.go`.

**Do.** `TestWasBasAIBrowser`, gated by `AURAGO_RUN_BROWSER_SMOKE=1` and built on `wbnbPageWith`. Each subtest uses
a fresh temp DataDir and sets `s.wasbasModelFetch`.
- **ask-decline** (no weights needed):
  - program `Print AiWait(): Print AiReady()`, then Try `Embed("x")`, printing `e.Number`;
  - the model line shows the ask text with "needle3" and two buttons;
  - click Not now;
  - stdout `False / False / 92`, and the line shows `declined`.
- **failed** (no weights needed): the fetcher returns 1 KiB of zeros; click Download; the line shows `failed`;
  stdout `False`.
- **ready** (skipped without `WASBAS_AI_MODELS`):
  - the fetcher streams `needle3.cact` from that folder in 4 MiB chunks with 50 ms pauses;
  - click Download;
  - the line shows a progress percent > 0 at least once, then `ready`;
  - run 1 (Q1, H25): a Tool Sub `SetLights(room As String, brightness [0 To 100] As Integer)` with a terse
    description. `Understand("dim the living room to 30")` must give `Calls.Count >= 1`, the name `SetLights`,
    and Arguments containing `room = "living room"` and `brightness = 30`;
  - run 2 (anchors): embed the six H24 anchors and print each vector as 48 lines of 64 values with 7 significant
    digits. The test parses them and checks cosine ≥ 0.99999 against `testdata/ai/reference.json`;
  - while run 2 embeds, the line shows `working` at least once.

**Tests.**
`AURAGO_RUN_BROWSER_SMOKE=1 go test ./internal/server/... -count=1 -timeout 30m -run '(?i)TestWasBasAIBrowser'`.
`AURAGO_RUN_BROWSER_SMOKE=1 WASBAS_AI_MODELS=C:/disposable/wasbas/cactus/dl/models go test ./internal/server/... -count=1 -timeout 30m -run '(?i)TestWasBasAIBrowser'`.

**Commit.** `Add a WasBas Chrome smoke for the model line, Q1 and anchor embeddings`.
**Depends.** T05, T11, T12, T13.

## S2-T19 — demo 50 `aiadventure` "Text Adventure with AI Parser" (maker-agent)

**Gate.** P1 T18 is committed.

**Goal.** A showcase adventure whose free-sentence parser is needle3, and which plays fully without it.

**Files.**
- New: `internal/wasbas/examples/aiadventure/{main.bas, world.bas, parser.bas, meta.json, expect.json, expect.out,
  expect.log}`. Each `.bas` is ≤ 300 lines.
- Edit, bookkeeping to 50:
  - `examples/examples_test.go` (galleryIDs, wantDemos 50) and `examples/gallery.zip` (go generate);
  - `ui/js/desktop/apps/wasbas/wasbas-examples.js` (`devices` group gets `aiadventure`);
  - `internal/server/wasbas_app_browser_test.go` (count 50);
  - `internal/wasbas/AGENTS.md` (counts);
  - `documentation/wasbas.md` (gallery entry).
- The new tag `ai`: follow how P1 T18 introduced the tag `devices` (labels and any tag list).

**Design.**
1. **World.** The probe's two scenes (`probe-demos\p4-data.mjs`, `best-p4a.json`, `best-p4b.json`), so that the
   bench sentences fit:
   - the hall with `Go`, `Take`, `Look`;
   - the tavern with `Talk`, `Give`, `Go`.

   Items and persons have English and German names and short descriptions.
2. **Tool Subs** in `parser.bas`, following the §14 design rules:
   - `Go(direction As String)` resolves through a direction table: north, Norden, n, nach Norden, oben/up, and so
     on;
   - `Take(item As String)`;
   - `Look(target As String)` with a required target;
   - `Talk(person As String)`;
   - `Give(item As String, person As String)`.

   Descriptions are terse "Also:" synonym lists in English and German, starting from the tuned sets. Trigger words
   are verbs that one tool owns. Each scene passes only its three tools to `StartUnderstand`.
3. **Per input line:**
   1. meta commands: `/lens` (toggle: understand and show, do not act), `/reset hall|tavern`, `/help`;
   2. split at " und " / " and ";
   3. per part, the classic verb table first: n, s, e, w, u, d, take/nimm X, look/schau [X], i/inventory/inventar,
      talk/sprich X, give/gib X;
   4. otherwise `StartUnderstand`. Poll `.Done` while a "thinking" animation runs. Catch 92 once: from then on the
      banner says "AI model not available: classic parser".
   5. Tool Subs check nouns against the scene's items and persons in both languages and strip a leading verb.
      Without a match they say "I do not understand" / "Das verstehe ich nicht".
   6. Reply language follows the line (German when it contains a German table word).
4. **Transcript.** One stdout line per part: `> <part> | <verb|ai|none> | <actions>`. Actions are `go:north`,
   `take:lantern`, `look:painting`, `talk:innkeeper`, `give:coin>innkeeper`, or `none`, with canonical English
   ids. `/lens` prints the same line with the prefix `dry`.
5. **Look**, 640×480, own LCG, no Rnd:
   - the upper 60 % is a procedural painting of the scene: stone hall with flickering torches and a painting;
     tavern with an animated fire, barrels and silhouettes;
   - below, a parchment log with word wrap and a typewriter reveal, and an input line with a blinking cursor;
   - on the right, a "parser lens":
     - a source chip (VERB TABLE / AI / —);
     - the executed calls as chips such as `take(item="lantern")`;
     - the Rejected count;
     - a small confidence bar labelled "display only";
     - a model chip that shows `AiProgress` while loading, AI ready, or classic parser.
6. **Help screen.** Free sentences work in English and German; English is more reliable; `/lens` shows what the
   parser understood.

**meta.json.**
- `{"id":"aiadventure","order":50,"tags":["ai","game"],…}`;
- title en "Text Adventure with AI Parser" / de "Textabenteuer mit KI-Parser";
- one sentence each that names the AI parser and the classic fallback.

**expect.json.**
- `keys` types, ending each with `\r`:
  - `look`, `take lantern`, `n`, `i`;
  - one free sentence (the 92 path and the banner);
  - `/lens`, `nimm die laterne`, `/reset tavern`, `sprich mit dem wirt`.
- About 40 frames. `max_steps` = 1.5 × the logged L1 steps, rounded up to a million.

**Tests.** `go generate ./internal/wasbas/examples`; `go test ./internal/wasbas/examples/... -count=1`;
`npm run test:wasbas`.
**Commit.** `Add the WasBas gallery demo Text Adventure with AI Parser`.
**Depends.** T11, T13, T14, T17.

## S2-T20 — demo 51 `notegalaxy` "Note Galaxy" (maker-agent)

**Gate.** P1 T18 is committed. T19 is committed (shared bookkeeping files).

**Goal.** The §14 Note Galaxy, a showcase in 3D, with the measured recipe in BASIC.

**Files.**
- New: `internal/wasbas/examples/notegalaxy/{main.bas, galaxy.bas, notes.bas, meta.json, expect.json,
  expect.out, expect.log}`. Each `.bas` is ≤ 300 lines.
- Edit: the same bookkeeping as T19, now to 51 (`devices` group gets `notegalaxy`).

**Design.**
1. **Data** (`notes.bas`):
   - 48 curated English notes, 8 per theme, written before looking at the anchors and not reusing anchor keywords
     on purpose;
   - each DATA line carries the intended theme index, which only the `M` measurement uses;
   - the six H24 anchors and their keyword lists.
2. **Recipe** (`galaxy.bas`), exactly as `probe-galaxy\REPORT.md:168-192`, without the stem bonus:
   - `StartEmbed` for 6 anchors + 48 notes (54 jobs);
   - progress "Embedding notes 17/48" while the suns are already visible;
   - centre on the mean;
   - n×n Gram matrix, power iteration with deflation for min(16, n-1) components;
   - divide by (λ/n)^0.25 and normalise;
   - z-score over the whole n×6 matrix;
   - softmax(z / 0.1);
   - octahedron suns;
   - position = Σ w·sun + 0.1 × the first three axes (unit spread);
   - search score = processed cosine (`Similarity`) + 0.5 × (wq · w);
   - a new note uses the frozen transform; the program refits at 1.5 × the fitted count, and the suns stay fixed.
3. **Look** (gfx3d; read `orbitlab` or `stargarden` for idioms):
   - glowing labelled suns, with bloom if available;
   - notes as small stars coloured by their membership mix;
   - a faint spiral dust backdrop and a slow auto-orbit;
   - stars fly in from the core when placed;
   - a selected note gets a ring, a text card and six labelled bars without percentages;
   - search flies the camera to the top 3 and pulses the "detected theme" sun.
4. **Input.**
   - Arrows or Tab select notes.
   - `/` types a search, `N` a new note.
   - `H` opens help.
   - `M` measures: it prints `NOTE <i> <label> <sun>` lines and `MEASURE anchor=<a>/48 k1=<b>/48`.
5. **Output.** Stdout `BUILD <ms>` when placement is done, and `SEARCH <q> | <i> <j> <k> | theme <t>` per search.
6. **Fallback.**
   - Without a model, notes are placed by keyword match, under the banner "AI model not available: notes placed
     by keyword match".
   - Search scores keyword overlap.
7. **Help and description** say:
   - English works best; German is much less reliable;
   - groups are tendencies, not clean clusters;
   - an off-topic note lands at the nearest sun;
   - the map shifts on refit.

   They promise nothing from the §14 "must not promise" list.

**meta.json.**
- `{"id":"notegalaxy","order":51,"tags":["ai","3d"],…}`;
- title en "Note Galaxy" / de "Notizen-Galaxie";
- a description that says English works best.

**expect.json.** The fallback path with about 30 frames: keys `M`, then `/` with a short query and `\r`, then `N`
with a short note and `\r`.

**Tests.** `go generate ./internal/wasbas/examples`; `go test ./internal/wasbas/examples/... -count=1`;
`npm run test:wasbas`.
**Commit.** `Add the WasBas gallery demo Note Galaxy`.
**Depends.** T19.

## S2-T21 — Text Adventure shots and measurement (maker-agent writes; a test-agent runs)

**Goal.** Screenshot material and the measured real-model check (H26).

**Files.** New: `internal/server/wasbas_aiadventure_browser_test.go`,
`internal/server/testdata/wasbas_ai/adventure_bench.json`.

**Do.**
1. **Bench data.** Convert `probe-demos\p4-data.mjs` (main set and held-back set) into
   `{scene, text, lang, expect: [actions]}` with T19's canonical action ids. Mark `heldBack` and the no-tool
   sentences.
2. **Test** `TestWasBasAIAdventureShots`, gated by `AURAGO_RUN_BROWSER_SMOKE=1` and `WASBAS_SHOTS_DIR`.
   - **Fallback shots:** decline the model; take `adv-fallback-<n>.png` at 1280×800 after `look`, `n`, a free
     sentence, and `/help`.
   - **Model shots** (needs `WASBAS_AI_MODELS`; the file is copied into the test store): hall and tavern scenes,
     the parser lens with an AI call, and a refused call.
   - **Bench:**
     - type `/lens`;
     - per scene, `/reset <scene>`, then each sentence + Enter;
     - wait for its transcript line;
     - score exact action lists.
   - Write `measure.txt`: per language and set, the counts for right tool and fully right, and the mean seconds per
     sentence.
3. **Acceptance:**
   - English main set fully right ≥ 17/22;
   - German main set fully right ≥ 22/44;
   - right tool overall ≥ 85 %;
   - held-back fully right ≥ 4/7;
   - all exact verb-table commands right.

   These are the validation level with a margin, not the tuned 21/22 and 31/44.
4. Put the table and the shot paths in the report. The main session reviews the screenshots against the showcase
   standard.

**Tests.**
`AURAGO_RUN_BROWSER_SMOKE=1 WASBAS_SHOTS_DIR=C:/disposable/wasbas/cactus/shots WASBAS_AI_MODELS=C:/disposable/wasbas/cactus/dl/models go test ./internal/server/... -count=1 -timeout 30m -run '(?i)TestWasBasAIAdventureShots'`.

**Commit.** `Add the WasBas Text Adventure screenshot and parser bench harness`.
**Depends.** T18, T19.

## S2-T22 — Note Galaxy shots and measurement (maker-agent writes; a test-agent runs)

**Goal.** Exit 5: screenshot review and the measured check (H26).

**Files.** New: `internal/server/wasbas_notegalaxy_browser_test.go`,
`internal/server/testdata/wasbas_ai/galaxy_queries.json`.

**Do.**
1. **Queries.** 12 English queries, 2 per theme, written fresh. They do not copy note text. Each is labelled with
   its theme.
2. **Test** `TestWasBasNoteGalaxyShots`, gated by `AURAGO_RUN_BROWSER_SMOKE=1` and `WASBAS_SHOTS_DIR`.
   - **Fallback shots:** the declined model and the banner.
   - **Model run** (`WASBAS_AI_MODELS`; the file is copied into the store):
     - shots during embedding (the progress text), the finished galaxy, a selected note with bars, and a search
       fly-to with the pulsing sun;
     - press `M` and parse `NOTE`/`MEASURE`;
     - type the 12 queries and parse `SEARCH`.
   - Compute anchor accuracy, k1 (from `M`) and P3. Read `BUILD <ms>` and time one added note.
3. **Parity.** A scratch script `C:\disposable\wasbas\cactus\work\S2-T22\parity.mjs`, not committed, runs
   `probe-galaxy\pipeline.mjs` on the demo's notes and anchors with needle3 in Node `--permission`. The assigned
   suns must agree for ≥ 46/48 notes.
4. **Acceptance:**
   - anchor accuracy ≥ 55 % (validation English 70.8);
   - P3 ≥ 60 % (validation 83.3);
   - k1 ≥ 35 % (validation 58.3; chance 14.9);
   - first build ≤ 15 s;
   - a new note ≤ 0.5 s;
   - parity ≥ 46/48.

   Write all of it to `measure.txt`.
5. Report the table and the shot paths. The main session reviews the screenshots.

**Tests.**
`AURAGO_RUN_BROWSER_SMOKE=1 WASBAS_SHOTS_DIR=C:/disposable/wasbas/cactus/shots WASBAS_AI_MODELS=C:/disposable/wasbas/cactus/dl/models go test ./internal/server/... -count=1 -timeout 30m -run '(?i)TestWasBasNoteGalaxyShots'`.
Run T21 and T22 one after the other, not at the same time: both load the model, and the timings would interfere.

**Commit.** `Add the WasBas Note Galaxy screenshot and measurement harness`.
**Depends.** T18, T20.

## S2-T23 — demo fixes (maker-agent)

**Goal.** Apply the main session's screenshot findings and any missed thresholds from T21 and T22 to both demos.

**Files.** The two demo directories, `examples/gallery.zip` (one `go generate` at the end), and `expect.*` as
needed.

**Do.**
1. Fix only the listed findings.
2. Re-run each demo's harness once (a test-agent runs it).
3. Thresholds may not be lowered. If one stays out of reach, report the numbers and stop.

**Tests.** `go generate ./internal/wasbas/examples`; `go test ./internal/wasbas/examples/... -count=1`; the two
harness commands of T21 and T22.
**Commit.** `Polish the WasBas AI demos after the screenshot review`.
**Depends.** T21, T22.

## S2-T24 — combined review (reader-agent, read-only)

**Goal.** One review of all stage-2 commits against this plan.

**Check.**
1. **K1:** indexes, flags and sigs in `registry_ai.go`, the `def` lines in `ai.js`, and the Go dispatch range.
2. **K2:** states, reasons and limits are identical in `ai.js` and `interp/ai.go`.
3. **K3–K5:** names, order, DocDE, intrinsic types, and the `ai.bas` behaviour.
4. **K6–K8:** set numbering, JSON key order, the escaping in `triggerPatterns`, the validation texts and the
   conversion bounds.
5. **K9:** texts in all six places.
6. **K10/K11:** message fields and validation on both sides; the restart; teardown.
7. **K12:** the API, the mirror test, and the permission checks of H14.
8. **K13:** the sidecar format is identical in Go and Node.
9. **K14:** keys in all 16 files.
10. **K15:** files.
11. H2/H3 line budgets hold.
12. Every file appears in exactly one task per batch, with no foreign edits.
13. `TestIRGoldens` changed only in T02; the red spans are closed.

**Output.** A findings list with file:line, severity and a fix suggestion. No edits.
**Depends.** T01–T23.

## S2-T25 — security review (security-agent, read-only)

**Scope.** `wasbas_models.go`, the models store, `wasbas-models.js`, the `wasbas-run.js` and `runner.js` message
paths, `ai.js`, `ai-worker.js`, the dispatcher (K8), `triggerPatterns`, and the export refusal.

**Check.**
1. **Server.**
   - Catalogue names only; no request text in a path or URL; fixed HTTPS URLs with pinned revisions.
   - SHA-256 is checked before rename; the size cap holds.
   - One download per model.
   - 403 without `AllowNetworkRequests` or desktop write; GETs need desktop read.
   - CSRF on the POST.
   - No model bytes or names from requests in logs.
2. **Parent.**
   - Bytes are verified before posting.
   - Messages go only to the current run's runner.
   - Ask once per model and session; Not now is respected for the run; no download without a trusted click.
3. **Runner and worker.**
   - `wb:ai-*` validation and size caps.
   - The worker has no network or storage; it never fetches.
   - A hostile program cannot reach the worker except through rows.
   - 64 jobs cap; a flood of `wait` calls cannot block the parent.
   - Teardown terminates the worker.
4. **Model output is data.**
   - Only `function_calls` run, through K8.
   - Every type and range is checked before any call; Enum by index.
   - Out-of-range conversions are refused, not raised mid-call.
   - Suppressed calls never run.
5. **Triggers.** No user-controlled regular expression, bounded lengths, and every metacharacter escaped. A test
   for the `\b`/negated-class forms exists.
6. **Privacy.** Prompts, vectors and results never reach command logs, console logs or server requests.

**Output.** Findings with severity and a concrete fix. No edits.
**Depends.** T01–T23.

## Open points for the coordinator

1. **H4/H5 deviate from §5.1.**
   - `__AiDispatch` and `__AiDecode` are replaced by BASIC validation against the tool JSON, plus `__AiRun`,
     `__AiResult` and generated converters.
   - Security is the same (nothing runs before every check passes), and the generated code is much smaller.
   - Accept, or ask for the spec's fully generated dispatcher.
2. **H11, narrowed inclusion rule.** It applies to the `ai` module only, so no existing program changes. Stage 3
   (`Describe`) needs exactly this. Accept, or widen it to all modules, which would change the IR of programs that
   shadow prelude names.
3. **H13, no Cache API in stage 2.** Host mode re-reads the 35 MB file from the local server once per session.
   Accept, or move the Cache API forward from stage 4.
4. **H16, two locale keys beyond §9:** `wasbas.models.declined` and `wasbas.export.ai_later`. Confirm the texts.
5. **H24, anchors.** The demo uses the probe's set-1 anchors verbatim. Two have four keywords, not the five §14
   asks for. Confirm, or ask for fifth keywords; those would be unmeasured.
6. **H26, acceptance thresholds** (validation level minus a margin of about two noise bands):
   - Adventure: EN ≥ 17/22 and DE ≥ 22/44 fully right, held-back ≥ 4/7.
   - Galaxy: anchor accuracy ≥ 55 %, P3 ≥ 60 %, k1 ≥ 35 %, parity ≥ 46/48.

   Confirm, or tighten.
7. **Demo 50 shape.** It uses the probe's two scenes, so that the bench fits, and the meta command `/lens` for
   measurement, which is also a visible feature. Confirm that a debug-like command in the help screen is fine for
   a showcase.
8. **H25.** The IDE Q1 check is semantic: the probe's `on` parameter is a BASIC keyword. Canonical bytes are
   checked in Node only (T12) and by the stage-4 Go test.
9. **H27.** If T10 reports BLOCKED on `Job(Of Single())`, generic `ByRef T` or Public class fields, the API needs a
   decision. Fallbacks:
   - an `EmbedJob` class without generics;
   - `Extract` limited to a `ByRef` record of a non-generic overload per call site, which sema rewrites.

## Coordinator decisions (2026-12-18)

1. **H4/H5 accepted.** BASIC validation against the tool JSON plus `__AiRun` and `__AiResult`. The rule that matters
   stays: no Tool Sub runs before every check of its call has passed.
2. **H11 accepted.** The narrowed inclusion rule applies to the module `ai` only.
3. **H13 accepted.** No Cache API in stage 2; the server store is the cache in `host` mode.
4. **H16 accepted** with the texts of the locale table.
5. **H24 accepted.** The measured anchors are used verbatim, also the two with four keywords.
6. **H26 accepted** with the thresholds as listed. A demo that misses one is reported, not tuned in a loop: one fix
   round (T23) at most, then the measured numbers go into the description and the final report.
7. **Demo 50.** The two probe scenes are fine. The meta command is named `/lens` (it switches to "lens only": the
   parser lens shows what was understood, nothing is executed), so that it reads as a feature of the demo. The
   transcript prefix stays `dry`. The German title of demo 51 is "Notizen-Galaxie" (the user's wording).
8. **H25 accepted.**
9. **H27.** If T10 reports BLOCKED, the coordinator decides then; the fallbacks listed are acceptable in that order.
10. **Batch ends.** The coordinator also checks `git diff --cached --name-status` after every batch: none of this
    plan's files may be listed (a stale shared index would let another session's commit revert them).
11. **Executing order against plan 1.** Batches 1–3 start while plan 1 finishes, within the gates of H28. Tasks of
    one batch that are gated start as soon as their anchor exists; the batch table is not reordered.
