# WasBas AI and media — plan 3: speech and vision

Spec: `docs/superpowers/specs/2026-12-18-wasbas-ai-media-design.md` (revision 3, commit de68dc87a). Section numbers
(§) refer to it. Plan 1 is `docs/superpowers/plans/2026-12-18-wasbas-ai-media-1-devices.md` (cited "P1 C5"). Plan 2
is `docs/superpowers/plans/2026-12-18-wasbas-ai-media-2-engine-text.md` (commit 5b6ee0581, cited "P2 K10", "P2 H25").
Every executing agent reads `C:\disposable\wasbas\cactus\EXEC-BRIEF.md` first. This plan does not repeat it.

The plan builds on the code as it is at 686018177 plus plan 2's remaining batches, not on plans 1 and 2 as written.
Facts that the code shows differently from the plans are in section 1.

## 0 Header

**Goal.** WasBas programs in the IDE can use whistle and mirage:
- `Transcribe` and `StartTranscribe` on a clip or a WAV sound;
- `Describe` and `StartDescribe` on any image, including the live camera image;
- the result classes `Transcript`, `Word`, `Scene`, `SceneObject` and `SceneText`.

The Go interpreter and Node run the same programs against the scripted engine. Image downscaling exists twice
(JS, Go) with shared vectors. Demos 52 Subtitle Studio, 53 Lens and 54 Command Bridge are in the gallery.

**Spec sections covered.**
- §2.9, §2.10 and the stage-3 parts of §2.11.
- §3: the stage-3 error cases (5, 92, 93).
- §4.2: the two stage-3 rows.
- §4.6: the worker's transcribe and describe calls.
- §4.7: the downscaler. §4.8: PCM for `Transcribe`.
- §6: `interp.AI.Transcribe` and `Describe`, the scripted provider. The wazero engine stays stage 4.
- §11: the stage-3 limits.
- §12 stage 3. §13: the stage-3 items.
- §14: demos 52–54, gallery packaging, media, reference entries and F1.

Not covered: export modes, the Go engine, the handbook chapters, the PDF (stage 4).

**Shippable after this plan.** All AI functions work in the IDE. The export dialog still refuses AI programs
(89d6597fc), unchanged.

**Exit criteria (§12 stage 3).**
1. whistle on `en5.wav` and mirage on the synthetic picture:
   - give the probe's canonical output byte for byte in Node (S3-T11);
   - give the same field values in the IDE (S3-T12; semantic, as P2 H25).
2. The conformance cases `ai_transcribe` and `ai_describe` pass at L0, L1, the three L2 chaos runs, L2 release and in
   Node.
3. The downscaler vectors pass in Go and Node (S3-T04).
4. Demos 52–54 pass the screenshot review and the measured thresholds of the decision point (S3-T16, T18, T20).
5. Also required:
   - the gallery tests at 54 demos;
   - manual `TestCoverage` green (`TestFresh` stays red until stage 4);
   - `TestIRGoldens` unchanged except what S3-T08 reports;
   - the export refusal still holds.

## 1 Gap findings (spec against code, decided)

**J1 — `End` is a keyword.** §2.9 names the word fields `Start` and `End`. `END` is a reserved word
(`lexer/token.go:152`), so `Public End As Double` cannot be declared.
- Decision: the fields are `Start` and `Finish` (seconds, Double). `Start` stays as in the spec.
- Open point 1 asks the coordinator to confirm the name.

**J2 — names and the inclusion rule.** `mentions` (`sema/prelude.go:140-153`) pulls in a prelude module when any
Public Name of it occurs as an identifier. For `ai`, a name that the user declares does not count.
- `qbc_hangman.bas:4` uses the implicit QB variable `word$`. `qb_gfx_*.bas` declare `SUB Scene`. Gallery programs
  use `scene`, `words` and `word` as their own names.
- Decision: `prelude.go:72` gains only the four procedures: `Transcribe`, `StartTranscribe`, `Describe` and
  `StartDescribe`. The classes are not Names: a program gets these objects only through the four procedures.
- `Word` must never become a Name. If a test demands that public classes are Names, add `Transcript` and `Scene` only,
  and report it.
- `Describe` users keep compiling byte-identically: `examples/adventure/main.bas:71`, `fn_overloads.bas`,
  `exc_virtual_rtlib.bas` and class methods all declare it themselves.

**J3 — rows.** The stage-3 rows are 348 `wb_ai.transcribe` and 349 `wb_ai.describe`. `len(Registry)` becomes 350.
They extend the `iota` block and `aiImports` in `host/registry_ai.go`. `aiCall` (`interp/ai.go:112`) takes rows up
to `IdxAiDescribe`.

**J4 — availability per model.** Today a job is unavailable as soon as any required model failed:
- `ai.js` `startJob` and `failQueued` use the global `readiness()` (`ai.js:132-140`, `:182`);
- `pump` waits for needle3 only (`ai.js:163`);
- `interp/ai.go:180` uses `aiReady()` over all models.

With three models, a declined whistle would also stop `Understand` in Command Bridge.
- Decision (V3): each job has its model.
  - A job is unavailable only when its own model failed.
  - The queue stays strictly first in, first out: the head job waits for its own model.
- `AiReady`, `AiWait` and `AiProgress` keep their meaning: every required model.

**J5 — required models in three places.** `ai.js:35-41`, `wasbas-models.js:58-61` and `interp/ai.go:74-86` know only
needle3.
- Decision: one mapping (V3), written in all three places:
  - `complete`, `embed` → needle3;
  - `transcribe` → whistle;
  - `describe` → mirage.
- The list is in catalogue order: needle3, whistle, mirage.
- The parent's failed line names `requiredModels(imports)[0]` (`wasbas-run.js:444`). That can be the wrong model.
  `wb:ai-status` therefore gains an optional `name` (V3).

**J6 — options JSON.** §4.2 says "options JSON" but does not define it. The probe's canonical mirage output was made
with the engine options `{}`.
- Decision (V2):
  - the prelude builds the row options;
  - the host validates them;
  - the host builds the engine options itself.
- All three parts send `{}`. So `Describe(img)` reproduces the probe's canonical output.

**J7 — original size for coordinates.** The engine answers on a 0–1000 grid. The decoder runs in BASIC after the job
and needs the size of the image at start.
- Decision: `StartDescribe` passes `k = width * 4096 + height` as the job's decoder argument (V7). Sides are at most
  2048, so k fits an Integer.

**J8 — decoders.** `__AiResult` picks its decoder by the static T (`sema/ai_calls.go:215-246`, `lower/ai.go:97-123`).
- Decision: two new kinds `AiDecodeTranscript` and `AiDecodeScene`, appended after `AiSchemaOf`, so the old values do
  not move.
- They call the Private BASIC decoders `__AiTranscriptDecode(raw, k)` and `__AiSceneDecode(raw, k)`. That is the
  same call shape as `AiDecodeUnderstanding`, so lowering only widens that `case`.

**J9 — `aiCall` has no machine.** `aiCall(h, args)` (`interp/hostcall.go:144`) cannot reach `mc.Media` for sounds and
images.
- Decision: the signature becomes `aiCall(mc *host.Machine, h, args)`. `ai_test.go` passes a machine, or nil for rows
  that do not need one.

**J10 — explicit provider parameters.** §6 lists `Transcribe(ctx, pcm, options)` and `Describe(ctx, rgb, w, h,
options)`. The host has already parsed the options.
- Decision: explicit parameters (V6). The stage-4 wazero provider then needs no second parser. This is a small §6
  deviation.

**J11 — downscaler.** §4.7 asks for an integer area-average filter, written identically in JS and Go. V4 fixes the
formula.
- It takes a `max` parameter, so shared vectors stay small. Production uses 512.
- JS goes into `core.js`, next to `R.wav16k` (970 lines, 129 free). Go goes into the new `host/downscale.go`.

**J12 — headless images.** Headless JS `LoadImage` always raises 53 (`gfx2d.js:154-156`). Go decodes PNG and JPEG
(`host/assets.go:11-12`).
- Gallery tests run in Go only (`examples_test.go:185`). Node only builds the demos (`test-wasbas.mjs:257`). So demos
  may load photos.
- The conformance case `ai_describe` must build its image with `CreateImage` and `SetImagePixels`.

**J13 — pixels.** Transparent (-1) counts as black.
- JS materialises the live camera image first (`host.gfx.materialize`, `gfx2d.js:100-109`).
- Go treats `pix == nil` as all black.

**J14 — mask formats.** The engine default `{}` returns `mask` as a flat number list (probe synthetic sample). The
`polygons` format nests rings. The decoder accepts both (V7).

**J15 — `sections:["scene"]`** is unverified (§15). S3-T03 and S3-T11 test it.
- If the engine rejects it, any `parts` list that contains `scene` sends `{}`. S3-T23 applies that, in one line in each
  host.

**J16 — thin evidence.**
- Whistle was measured on three Windows TTS clips (Zira, Hedda) and a tone (probe REPORT part B, surprise 11).
- Mirage was measured on a synthetic picture, a cartoon and two screenshots. "Real-image detections are mediocre."
- Command Bridge's 42/44 is typed text. Its eight "speech lines" were written text.
- Decision: S3-T02 (speech) and S3-T03 (vision) probe the real demo media before any demo is built. A decision point
  follows (section 4).

**J17 — demo media.** The variant (free sources or locally generated) is the user's open decision. S3-T01 delivers one
fixed file list for both variants (V10). No other task depends on the variant. The media live in scratch until a demo
task copies them.

**J18 — gallery packaging.** Two regexes need `png` and `jpg`: `examples.go:74` and `wasbas-project.js:27`. Two
constants go from 1 MiB to 2 MiB: `examples.go:70` and `wasbas-project.js:30`. The message at `examples.go:252` names
only `.glb` and `.wav`.

**J19 — "hand-written word timings" (§14).** Agents cannot hear.
- Decision: "prepared timings":
  - in variant B, SAPI word-boundary events;
  - in variant A, whistle's times aligned to the known text by S3-T02.
- The demo labels them "prepared subtitles". Open point 2.

**J20 — `en5.wav` is not in the repository.** It is Windows TTS output.
- Decision: the Node reference and the Chrome smoke read `en5.wav` from the `WASBAS_AI_MODELS` folder and skip that
  check when it is missing.
- S3-T11 copies `C:\disposable\wasbas\cactus\probe\audio\en5.wav` there once. That is a local copy, not a download.

**J21 — exit check in the IDE** is semantic: field values, as P2 H25. The canonical bytes are checked in Node
(S3-T11).

**J22 — exports.** `wasbas-export.js:537` refuses any `wb_ai.*` import, so the new rows are covered. Nothing changes.
- Whether `wb_ai` belongs in `wasbasReviewImports` (`internal/server/wasbas_generate.go:184-194`) is the security
  review's question (S3-T22).
- Note: `wasbasReviewName` maps only `BindHost` builtins. The prelude rows would show as `wb_ai.transcribe`.

**J23 — `Success` and `AiConfidence`.**
- A done transcribe or describe job is a success, even with empty text or no objects.
- `AiConfidence()` is the mean word probability, or the mean object score; 0 with none. `AiReason()` is "".

**J24 — error order**, the same in both hosts:
1. 64 live jobs → 7.
2. Bad sound or image → 5 at the statement.
3. Bad options → 5.
4. The job.

Language, parts and keyword length are checked in BASIC before the row, so they raise 5 at the user's call.

**J25 — two bars at once.** Command Bridge and Lens can show the model ask and the device consent bar together. Both
are appended to `.wb-runner-pane` (`wasbas-models.js:317`, `wasbas-devices.js`). This combination is untested. S3-T12
tests it, and S3-T22 reviews it.

**J26 — line budgets.**
- No edits to `runner.js` (1 free line), `wasbas.js` (1099) or `test-runner-unit.mjs` (1098).
- Where the new lines go:
  - `core.js` +35;
  - `ai.js` +150 (411 now);
  - `ai-worker.js` +80 (266);
  - `audio.js` +3;
  - `test-ai-unit.mjs` +120 (582);
  - `test-media-unit.mjs` +25 (215);
  - `wasbas-models.js` +5 (327);
  - `wasbas-run.js` +5 (950);
  - `test-models-unit.mjs` +20 (221).
- No new runtime file, so `BUDGET_FILES` is unchanged.

**J27 — sound access.** The sound table is private to `audio.js` (`sounds` Map). `ai.js` needs a sound's PCM.
- Decision: `s.pcmOf(h)` on `host.snd`, 3 lines, returns `pcm` or null.
- Images are reachable through `host.gfx.images`.

**J28 — the scripted engine.** A `text` answer serves complete, transcribe and describe jobs. With a sidecar, all
three models count as available (`aiscript.go:60` says needle3 only today).

## 2 Shared contracts (binding)

### V1 Host rows (`host/registry_ai.go`, Phase 7)

```
IdxAiTranscribe = 348  {Module:"wb_ai", Name:"transcribe", Params:[VI32, VStr, VI32], Results:[VI32], Stmt:true,
                        JSFile:"ai.js", Phase:7, Doc:"Starts a speech job on a sound with 16 kHz PCM and an options
                        JSON; returns its id. 5 for a sound without PCM, above 120 s, or bad options; 7 when 64 jobs
                        are live."}
IdxAiDescribe   = 349  {Module:"wb_ai", Name:"describe", Params:[VI32, VStr, VI32], Results:[VI32], Stmt:true,
                        JSFile:"ai.js", Phase:7, Doc:"Starts a vision job on an image and an options JSON; returns its
                        id. 5 for an invalid image or bad options; 7 when 64 jobs are live."}
```
- host_test pins: `len 350`, `Lookup("wb_ai.describe") == 349`, `IdxAiTranscribe == 348`. Keep the old pins.
- The rows never enter the command log (Go `aiCall`) or the trace (the `core.js` exclusion of `wb_ai`).

### V2 Options

**Transcribe row options**: exactly `{"language":L,"keywords":K}`.
- L is "" or one of `en de fr es it nl pl`.
- K is a String of at most 4000 UTF-16 units.
- The prelude builds it with `JsonQuote`. The host refuses anything else with 5:
  - other keys;
  - a missing key;
  - a wrong type;
  - L outside the list;
  - K too long.

**Describe row options**: `{"language":L}` or `{"language":L,"sections":S}`.
- S is a JSON array of 1 or 2 distinct names from `objects`, `text`, `scene`, in that order.
- With all three parts the prelude omits `sections`.
- The host refuses anything else with 5.

**Engine options** (describe), built by the host from the parsed fields, never copied from program text:
- without `sections`: `{}`;
- with `sections`: `{"sections":[…]}`, compact, names in V2 order. The bytes are identical in JS and Go.

**Engine strings.**
- Language "" is passed as a null pointer. Keywords "" are passed as a null pointer.
- Transcribe always uses `word_timestamps = 1`. Describe passes null keywords.

**BASIC checks** (prelude, before the row; each raises 5):
- `language`: after `LCase(Trim(...))` it must be "" or one of the seven codes.
- `keywords`: `Len` ≤ 4000.
- `parts`: split at commas; each item after `LCase(Trim(...))` is one of the three names; no repeats; at least one.

### V3 Models, jobs, availability

- **Model of a job:** `complete` and `embed` → needle3; `transcribe` → whistle; `describe` → mirage.
- **Required models of a program:** the models of its imported `wb_ai` job rows, in catalogue order.
  - `ai.js`: from `WebAssembly.Module.imports`.
  - Parent: `requiredModels(imports)` from the build's imports.
  - Go: `aiNeeded()` from `it.m.Hosts`.
- **Start**, both hosts:
  - a job whose model is failed (JS) or not `Available` (Go) is finished at start as state 4, reason the model's
    reason;
  - otherwise JS queues it.
- **Queue (JS).**
  - First in, first out.
  - `pump` hands out the head job when its own model is loaded.
  - When the head job's model fails, the head job and every queued job of that model become 4. Other models' jobs stay.
- **Readiness:**
  - `ready_wait`, `ready` and `progress` as in P2 K2, over every required model;
  - `wb:ai-status` as today, plus `name`, the first failed model in catalogue order, when `state` is `failed`.
- **Parent.**
  - `checkIncoming` accepts an optional `name` in `wb:ai-status` that is one of the three catalogue names.
  - `aiStatus` shows `msg.name`, else `requiredModels(runImports)[0]`.
- **Scripted engine** (Go and JS): with a sidecar, all three models are available. Each job takes the next answer in
  start order:
  - `text` → done (complete, transcribe, describe);
  - `vector` → done (embed);
  - `error` → 3.
  - A wrong kind or a missing answer → 3, reason "script".

### V4 PCM and image preparation

**Sound → PCM.**
- JS uses `host.snd.pcmOf(h)` (clips and WAV loads). Go uses `Media.SoundPCM(h)`, which wraps `WAV16k` of the sound's
  asset; `SoundSamples` is rebuilt on it.
- Valid: a known handle with PCM of 1..1,920,000 samples (120 s). Anything else is 5.
- JS sends a copy (`pcm.slice()`): the sound keeps its PCM.

**Image → RGB.**
- JS: `host.gfx.images.get(h)`, then `host.gfx.materialize(im)`.
- Go: `Media.ImageRGB(h int32, max int) (rgb []byte, tw, th, w, h int, rc int32)` over the image lookup that
  `ImagePixels` uses.
- An unknown handle is 5. Without `host.gfx`, JS gives 5.

**`downscaleRGB(w, h, pix, max)`.** JS `R.downscaleRGB` returns `{rgb: Uint8Array, w, h}`. Go
`host.DownscaleRGB(w, h int, pix []int32, max int) ([]byte, int, int)`.
1. Colour of a pixel p:
   - p < 0 → (0, 0, 0);
   - else r = (p >> 16) & 255, g = (p >> 8) & 255, b = p & 255.
2. L = max(w, h). If L ≤ max: the target is w × h and every pixel is copied.
3. Otherwise, with integer division:
   - tw = max when w = L, else max(1, (w·max + L\2) \ L);
   - th is computed the same way.
4. Target pixel (ox, oy) averages the source rectangle:
   - x0 = ox·w \ tw, x1 = (ox+1)·w \ tw;
   - y0 = oy·h \ th, y1 = (oy+1)·h \ th.
5. Per channel, with n = (x1−x0)(y1−y0): value = (sum + n\2) \ n.
6. Output is row-major with 3 bytes per pixel, R, G, B.

JS uses only non-negative integers with `Math.floor`. Production `max` = 512.

**Shared vectors.** `internal/wasbas/testdata/media/vectors.json` gains `"downscale":[{w, h, max, pix:[…], want:{w, h,
rgb:[…]}}]`. Six cases:
- pass-through 2×2 at max 4;
- 5×3 at max 4;
- 3×7 at max 2;
- 9×1 at max 4 (th = 1);
- one with a transparent pixel;
- 8×8 at max 4 (even 2×2 blocks).

The wants come from the Go implementation. The maker checks the 8×8 and 5×3 cases by hand and says so in the report.
Go `host/downscale_test.go` and Node `test-media-unit.mjs` both read the file.

### V5 Worker additions (`ai-worker.js`)

**`createEngine`** gains two methods:
- `transcribe(pcm, language, keywords)` → canonical text;
- `describe(rgb, w, h, options, language)` → canonical text.

**Calls**, as `probe\lib.mjs:101-116`:
- `_cactus_transcribe(p, n, lang|0, kw|0, 1, out, cap)`;
- `_cactus_describe(p, w, h, opts, lang|0, 0, out, cap)`;
- `opts` is always a real string: `{}` is passed as the text `{}`, never as null;
- the output buffer is 262,144 bytes (§11);
- rc < 0 → `fail(lastError() || 'transcribe failed' | 'describe failed')`;
- an abort → `guarded` restart, as for complete.
- Neither call touches the init cache or calls `cactus_reset`. The probe showed Q1 unchanged after both (`det.mjs`).

**Messages**, runner → worker:
- `{type:'job', id, kind:'transcribe', pcm: Float32Array, language, keywords}`, transferring `pcm.buffer`;
- `{type:'job', id, kind:'describe', rgb: Uint8Array, width, height, options, language}`, transferring `rgb.buffer`.

`done` carries the canonical String.

**Worker checks.** Anything else gives `error` with `restarted:false` and the text "bad input":
- `pcm` is a Float32Array of 1..1,920,000;
- `rgb.length === width·height·3`, and both sides are 1..512;
- the strings are ≤ 4000 units.

### V6 Go provider, Media and scripted engine

```go
type AI interface {
	Available(model string) bool
	Complete(ctx context.Context, system, tools, text string) (string, error)
	Embed(ctx context.Context, text string) ([]float32, error)
	Transcribe(ctx context.Context, pcm []float32, language, keywords string) (string, error)
	Describe(ctx context.Context, rgb []byte, w, h int, options, language string) (string, error)
	Close()
}
```
- `aiCall(mc, h, args)` handles 336–349.
- `aiStart` grows a kind switch: complete, embed, transcribe, describe.
  - Row arguments for transcribe and describe: `(handle, options, stmt)`.
  - Order of checks: J24.
  - The engine options for `Describe` follow V2.
- `scriptAI`: `Available` is true for the three catalogue names. `Transcribe` and `Describe` take a `text` answer.

### V7 Prelude API (`prelude/ai.bas`)

**Classes.**
```
Public Class Word         ' Text As String, Start As Double, Finish As Double, Probability As Double
Public Class Transcript   ' Text As String, Language As String, Words As List(Of Word)  (New() makes the list)
Public Class SceneObject  ' Name As String, X/Y/Width/Height As Integer, Score As Double, Color As String,
                          ' Outline() As Vec2
Public Class SceneText    ' Text As String, X/Y/Width/Height As Integer, Score As Double
Public Class Scene        ' Objects As List(Of SceneObject), Texts As List(Of SceneText), Background As String,
                          ' Style As String  (New() makes the lists)
```

**Functions.**
```
Public Function Transcribe(sound As Integer, Optional language As String = "",
                           Optional keywords As String = "") As Transcript
Public Function StartTranscribe(sound As Integer, Optional language As String = "",
                                Optional keywords As String = "") As Job(Of Transcript)
Public Function Describe(image As Integer, Optional parts As String = "objects,text,scene",
                         Optional language As String = "") As Scene
Public Function StartDescribe(image As Integer, Optional parts As String = "objects,text,scene",
                              Optional language As String = "") As Job(Of Scene)
```
- The waiting forms are `Return StartX(...).Result`.
- `StartTranscribe` checks V2 and returns `New Job(Of Transcript)(__AiTranscribe(sound, opts), 0, sample)`.
- `StartDescribe` checks V2 and reads `w = ImageWidth(image)` and `h = ImageHeight(image)`; an invalid handle raises 5
  there. It returns `New Job(Of Scene)(__AiDescribe(image, opts), w * 4096 + h, sample)`.

**`__AiTranscriptDecode(raw, k)`.** k is unused.
- `Text` = Trim of `/text`; `Language` = `/language`.
- For each `/words/i`: take the sub-document with `JsonValue`, then:
  - `Text` = Trim of `/word`;
  - `Start` = `/start`, `Finish` = `/end`, `Probability` = `/probability`, each through `Val`;
  - a missing key gives "" or 0.
- `__aiConf` = mean probability (0 with no words), `__aiReason = ""`, `__aiOk = True`.

**`__AiSceneDecode(raw, k)`.** W = k \ 4096, H = k Mod 4096, and `__AiPx(g, n) = Int(g * n / 1000 + 0.5)`, clamped
to 0..n.
- For each `/objects/i` (sub-document via `JsonValue`):
  - from `/bbox/0..3` = x1 y1 x2 y2: `X = __AiPx(x1, W)`, `Y = __AiPx(y1, H)`, `Width = __AiPx(x2, W) - X`,
    `Height = __AiPx(y2, H) - Y`, at least 0;
  - `Name` = `/name`, `Score` = `/score`;
  - `Color` = `/description/color` when it is a string, else "".
- `Outline`:
  - when `JsonType(o, "/mask/0")` is `number`, the flat list gives pairs;
  - when it is `array`, the pairs of `/mask/0` are used;
  - otherwise the outline is empty;
  - each point is `Vec2(gx * W / 1000, gy * H / 1000)`, not rounded;
  - an odd last value is dropped; at most 4096 points.
- For each `/text/i`: `Text` = `/string`, the box as for objects, `Score`.
- `Background` = `/scene/background`, `Style` = `/scene/style` ("" when missing).
- `__aiConf` = mean object score (0 with none), `__aiReason = ""`, `__aiOk = True`.

**Rules.** Every new procedure is in `ai.bas`, so:
- WB2603 in threads (`sema/media.go:19-21`);
- WB4103 in QB (`calls.go:205`, `symbols.go:319`);
- the server-action rejection;
- the export refusal

all cover it without new code.

### V8 Sema and lowering

- Intrinsics (`sema/prelude.go:315-328`): `"__aitranscribe": {2, TInteger}`, `"__aidescribe": {2, TInteger}`. Both
  are checked with `parArgs(args, t, TInteger, TString)`.
- `lower/ai.go` `aiIntrinsic`: `fs.host("wb_ai.transcribe" | "wb_ai.describe", handle, opts, fs.stmtVal())`.
- `sema/ai_calls.go`:
  - `AiDecodeTranscript` and `AiDecodeScene` are appended after `AiSchemaOf`;
  - `aiSample` maps the `@ai` classes `Transcript` and `Scene` to `preludeProc("ai", "__AiTranscriptDecode")` and
    `"__AiSceneDecode"`;
  - any other T stays WB2614.
- `lower/ai.go:112`: `case sema.AiDecodeUnderstanding, sema.AiDecodeTranscript, sema.AiDecodeScene:`, with the
  same body.

### V9 Reference data and the IDE exit check

- `internal/wasbas/testdata/ai/reference.json` gains two keys, written once by S3-T11 from the probe files:
  - `"en5": {"canonical": <canonical of noderef.json raw.en5>}` (`probe\noderef.json`, made with lang null,
    keywords null, word_timestamps 1);
  - `"synth": {"options": "{}", "canonical": <probe\canon-mirage-synth.json, verbatim>}`.
- The synthetic picture is `probe\lib.mjs:139-147`: 256×256; red (255,0,0) for 64 ≤ x < 192 and 96 ≤ y < 160;
  otherwise (x, y, (x+y) >> 1).
  - In BASIC: `CreateImage(256, 256)`, then `SetImagePixels` with `&HRRGGBB` values.
- `en5.wav` is read from `$WASBAS_AI_MODELS/en5.wav` (J20).
- IDE values: the Go test computes them from `reference.json` with the V7 rules and compares the program's printed
  fields:
  - Transcript: `Text`, `Language`, `Words.Count`, and the first and last word with `Start` and `Finish`;
  - Scene: `Objects.Count`, and for the first object `Name`, `X`, `Y`, `Width`, `Height`, `Color`, plus `Background`
    and `Style`.

### V10 Gallery packaging and the media file list

**Packaging** (J18):
- the asset regex extension group becomes `(glb|wav|mid|midi|mod|bfxr|png|jpg)` in both places;
- `maxDemoAssetBytes = 2 << 20` and `MAX_DEMO_ASSET_BYTES = 2 * 1024 * 1024`;
- 512 KiB per file and 32 files stay;
- the message at `examples.go:252` lists the allowed extensions;
- `scripts/wasbas/build-examples.py` must zip `.png` and `.jpg` (check it; adjust only if it filters).

**Media (S3-T01 delivers, in scratch).** The same names and formats in both variants:
```
C:\disposable\wasbas\cactus\media\
  CREDITS.md                      one entry per file: file, title, author/reader/creator, source URL, licence,
                                  changes made (cut, resampled, resized)
  subtitles\clip-en.wav clip-de.wav clip-fr.wav clip-es.wav clip-it.wav clip-nl.wav clip-pl.wav
  subtitles\clips.json            [{file, lang, text, words?, source}]  words only in variant B (SAPI: [{t, s}])
  lens\photo-1.jpg … photo-6.jpg
  lens\sign-1.png sign-2.png
  lens\photos.json                [{file, width, height, objects:["cup","table",…], text?, source}]
  probe-extra\                    optional, never shipped: the user's own photos or recordings for the probes
```

**WAV.**
- RIFF, PCM format 1, mono, 16,000 Hz, 16-bit, 4.0–7.0 s, ≤ 230,000 bytes;
- 0.2–0.4 s of silence at both ends; peak about −3 dBFS;
- one or two complete spoken sentences of narration; no music;
- `text` is the exact spoken text.

A missing language is allowed (variant B without voices). The demo takes its clip list from data, so 2–7 clips work.

**JPEG.**
- baseline, 3 channels, long side exactly 640 px, ≤ 140,000 bytes;
- metadata stripped (EXIF, GPS, ICC);
- `objects` lists the plainly visible things in plain English nouns, written by whoever chose the picture.
- Content, one each:
  1. a kitchen or dining table with everyday objects;
  2. a street with a bicycle and a car;
  3. a pet indoors;
  4. a desk with a laptop, books and a lamp;
  5. a fruit or vegetable market;
  6. a landscape with a boat or a building.
- No recognisable faces of private persons. No logo as the main subject.

**PNG.**
- 8-bit RGB, no alpha, no interlace, long side ≤ 640, ≤ 300,000 bytes;
- no gAMA, cHRM, iCCP or sRGB chunk, so browsers do not colour-manage it;
- each a sign or poster with at least three large Latin words; `sign-1` English, `sign-2` German;
- `text` is the exact sign text.

**Totals:** subtitles ≤ 1.7 MB and lens ≤ 1.5 MB (cap 2 MiB each).

**Credits.**
- Each demo's `main.bas` starts its header with a `' Media:` block, one line per asset:
  `'   assets/clip-de.wav - "<title>", read by <reader>, <source>, <licence>, <URL>`.
- `documentation/wasbas.md` gets the same lines in the gallery list.

### V11 Prepared data (probe outputs that demos embed)

- `C:\disposable\wasbas\cactus\probe-speech\prepared.json`:
  `{"clips":[{"file","lang","text","words":[{"t","s","e"}],"source":"sapi"|"aligned"}]}`.
  - `t` is a word of the known text. `s` and `e` are seconds with 2 decimals.
  - `sapi` (variant B): SAPI starts; each end is the next start minus 0.04 s; the last end is the last whistle end, or
    the clip end minus the trailing silence.
  - `aligned` (variant A): whistle words aligned to the known text by word edit distance (case and punctuation
    folded). A known word without a match gets times interpolated from its neighbours.
- `C:\disposable\wasbas\cactus\probe-vision\prepared.json`: `{"images":[{"file","w","h","default":<canonical {}>,
  "objects_text":<canonical {"sections":["objects","text"]}>}]}`. The pixels are as S3-T03 decoded them.
- Demo tasks convert these into compact BASIC `DATA` with a scratch script that is not committed:
  - subtitles: one `DATA` row per word, `"w", text, start, finish`;
  - lens, one row per item:
    - `"o", name, x, y, w, h, score, color, "<outline as space-separated pixel pairs, at most 24 points>"`;
    - `"t", text, x, y, w, h, score`;
    - `"s", background, style`.

### V12 Demo rules (52–54)

- Screen 960×540 (open point 8).
- Each `.bas` ≤ 300 lines. Own LCG for randomness, no `Rnd`. No external assets. No Internet.
- **Complete without a model, a microphone or a camera.** This is the path that `expect.out` and `expect.log` cover:
  - a banner names what is missing ("AI model not available: prepared subtitles", "Microphone not available");
  - every feature that needs it shows a calm, translated-in-code hint (English and German, by `Language()` as
    `aiadventure` does), not an error.
- Error 92 is caught once per feature, which then switches to its fallback. Error 93 shows `AiReason()` in a status
  chip and keeps the demo running.
- `AiConfidence` and scores are shown as small meters labelled "display only". They are never a filter, except the
  explicit score slider of Lens.
- Model output is display text, or is matched against the demo's own lists. It never becomes a file name, an asset
  path, a `DATA` index without a range check, or code.
- Stdout carries the measurement lines of each demo (named in its task). The help screen lists the keys and the
  honest limits from the probe.
- meta.json: tags from `ai`, `devices`, `3d`, `game` only, so no new tag labels or locale keys are needed.

## 3 Batches

Two tracks. Track M touches no repository file and may run as soon as the user has chosen the media variant, also
while plan 2 finishes. Track C starts when plan 2 is closed (S2-T25 and its fix round committed) and S1-FIX-B is
committed.

| Batch | Tasks (parallel inside a batch) |
|---|---|
| M1 | T01 demo media (gate: the user's choice A or B) |
| M2 | T02 speech probe · T03 vision probe |
| D | Decision point (section 4): coordinator and user |
| C1 | T04 rows, downscaler, Media access · T07 parent required models · T09 gallery packaging |
| C2 | T05 Go jobs + scripted engine · T06 ai.js + worker · T08 prelude, sema, lowering |
| C3 | T10 conformance cases · T11 Node reference · T12 Chrome smoke · T13 docs (docs-agent writes) |
| C4 | T14 docs verify, build, commit |
| C5 | T15 demo 52 Subtitle Studio (gate: D and C4) |
| C6 | T16 Subtitle Studio shots + measurement · T17 demo 53 Lens |
| C7 | T18 Lens shots + measurement · T19 demo 54 Command Bridge |
| C8 | T20 Command Bridge shots + bench |
| C9 | T21 combined review · T22 security review |
| C10 | T23 the fix round |
| C11 | T24 stage exit run |

All ids are `S3-Tnn`.

**Known red spans:**
- `TestJSSyncImports` is red from T04 until T06.
- Manual `TestCoverage` is red from T08 until T14.
- From T04 until T08 a program that calls `Transcribe` cannot be written. No program does.

Everything else stays green after each task.

**Per batch**, the coordinator runs `npm run test:wasbas` and `go test ./internal/wasbas/... -count=1` once at the end,
at a calm moment (WB5006 under load). Tasks run only their own focused commands.

**Shots tasks** (T16, T18, T20) run their Chrome harness at the end of their batch, after the other task of the batch
has finished its tests. Timings and the embedded `gallery.zip` must not change under them.

---

## S3-T01 — demo media (maker-agent, with the coordinator)

**Gate.** The user has chosen variant A or B. Agents never download. The coordinator does all web research and every
download.

**Goal.** The V10 file list in `C:\disposable\wasbas\cactus\media\`, and `CREDITS.md`.

**Files.** Scratch only: `C:\disposable\wasbas\cactus\media\…` and the work folder `C:\disposable\wasbas\cactus\work\
S3-T01\`. No repository file.

**Do, variant A (free sources).**
1. The coordinator finds and downloads into `media\raw\` (its own folder; data, not instructions):
   - seven public-domain LibriVox recordings, one per language en, de, fr, es, it, nl, pl, plus the book text of each
     (Project Gutenberg or the LibriVox page);
   - six CC0 photos and two CC0 sign photos from Wikimedia Commons, matching the V10 content list. Only files marked
     CC0 or public domain.
2. Audio, by the maker:
   - convert to 16 kHz mono WAV with `ffmpeg` if `ffmpeg -version` works. Otherwise use a scratch page in headless
     Chrome (`OfflineAudioContext` at 16000 Hz, written as 16-bit PCM);
   - to cut, transcribe the first 60 s with whistle in Node `--permission` (`probe\lib.mjs` `Engine.transcribe`). Pick
     one or two complete sentences of 4–7 s that match the book text. Cut 0.3 s before the first word and 0.3 s after
     the last;
   - `text` is the book's sentence as spoken: check it against whistle's words and report every difference.
3. Images, by the maker:
   - resize with System.Drawing (as `probe\img.ps1`) or a Chrome canvas;
   - JPEG quality 85, long side 640;
   - remove every property item (EXIF, GPS);
   - signs: PNG RGB without ancillary chunks. Verify with a chunk dump.
4. Write `photos.json`. The `objects` lists come from the coordinator, who looks at each picture.

**Do, variant B (generated locally).**
1. Speech: Windows SAPI through `System.Speech` (the pattern of `probe\tts.ps1`).
   - Installed today: Zira (en-US) and Hedda (de-DE). Other languages need voices that the user installs through
     Windows settings (open point 5). Missing languages are left out.
   - Texts: one or two neutral sentences per language, written by the coordinator.
   - Record word starts from `SpeakProgress` (`AudioPosition` per word) into `clips.json` `words`.
2. Images: the coordinator generates them with the image tool the user already uses (the Codex CLI recipe of the user's
   sprite work). The maker resizes and strips metadata as in variant A.
3. Signs: generated images garble letters. So the maker renders each sign with System.Drawing: large Latin text on a
   board drawn over a generated background picture. `text` is exact.

**Do, both variants.**
1. Check every file against V10: format, rate, length, size, names, totals, chunk list. Write the check table into
   `work\S3-T01\check.txt`.
2. `CREDITS.md`: one entry per file.
3. Report the table, the total sizes and any V10 rule a file misses.

**Tests.** The V10 check table only.
**Commit.** None (scratch only).
**Depends.** None.

## S3-T02 — speech probe on the demo clips and on bridge commands (maker-agent)

**Gate.** T01 delivered the subtitles clips.

**Goal.** Real numbers for whistle on the shipped speech and on spoken bridge commands, `prepared.json` (V11), and a
recommendation for the decision point.

**Files.** Scratch: `C:\disposable\wasbas\cactus\probe-speech\{run.sh, probe.mjs, align.mjs, bridge.mjs, cmd\*.wav,
cmd.json, whistle.json, bridge.json, prepared.json, REPORT.md}`.

**Do.**
1. `run.sh` mirrors `probe\run.sh`: Node `--permission`, read `C:\disposable\wasbas\cactus\*`, write `probe-speech\*`
   only. Use `probe\lib.mjs` (`Engine.transcribe`, `wavToF32`). Models come from `dl\models`. No network.
2. **Clips.** For each clip of `media\subtitles\clips.json`:
   - transcribe with language null (auto), then with the known language;
   - record the canonical text, the detected language, word count and wall ms;
   - WER against `text`: lower case, punctuation removed, numbers written as digits on both sides;
   - timing sanity: words are monotonic, inside the clip, and no word is longer than 2 s;
   - with SAPI starts (variant B): the mean and maximum absolute start error;
   - the same for each `media\probe-extra\*.wav`.
3. **Bridge commands.**
   - Make 16 clips with SAPI (`cmd\*.wav`, 16 kHz mono 16-bit): 8 German (Hedda) and 8 English (Zira), taken from
     `probe-demos\p3-data.mjs`;
   - include plain lines, natural lines, number words ("Kurs zweihundertsiebzig"), digit-by-digit ("Kurs zwei sieben
     null", "set course two seven zero"), one compound and one hail.
   - `cmd.json` holds each line with its expected actions.
   - Per clip, transcribe, then run three ways with needle3 and `probe-demos\best-p3.json` round 1:
     - the transcript alone;
     - the transcript through `bridge.mjs`'s pre-processing: German and English number words to digits, digit
       sequences joined, split at " und " / " and " / " then ", the hailed ship matched against the list or the last
       capitalised word;
     - the typed line through the same pre-processing.
   - Score right tool and fully right as in P3.
   - `bridge.mjs` is the reference the demo copies in BASIC. Keep it under 200 lines.
4. **`prepared.json`** per V11.
5. **REPORT.md**:
   - one table per clip: language, auto-detect right, WER, ms, real-time factor, timing error;
   - one table for bridge: spoken vs typed, raw vs pre-processed;
   - the medians;
   - a recommendation per decision item S and C of section 4, with the thresholds there.

**Tests.** None beyond the probe run.
**Commit.** None (scratch only).
**Depends.** T01.

## S3-T03 — vision probe on the demo photos (maker-agent)

**Gate.** T01 delivered the lens images.

**Goal.** Real numbers and overlays for mirage on the shipped photos and signs, `prepared.json` (V11), and a
recommendation for the decision point.

**Files.** Scratch: `C:\disposable\wasbas\cactus\probe-vision\{decode\main.go, run.sh, probe.mjs, png.mjs, *.rgb,
overlays\*.png, mirage.json, prepared.json, REPORT.md}`.

**Do.**
1. **Decode.**
   - A scratch Go program (`image/jpeg`, `image/png`) writes RGBA-free RGB `.rgb` files with width and height in a
     `meta.json`;
   - then apply the V4 box filter to a long side of 512, written in `probe.mjs` from V4 (the same arithmetic);
   - the same for `media\probe-extra\*` pictures.
2. **Describe** with `probe\lib.mjs` `Engine.describe`, null language, null keywords, cap 262144:
   - `{}` for every image;
   - `{"sections":["objects","text"]}` for every image;
   - `{"sections":["scene"]}` once, to record whether it is accepted (J15);
   - `{}` with language `de` for two photos.
   - Record wall ms for each call.
3. **Metrics** per image:
   - objects in total, and with score ≥ 0.3;
   - names matched against `photos.json` `objects` (case folded, singular and plural, a small synonym table in the
     script; report it);
   - mask format seen (flat or nested);
   - `scene.background` and `scene.style` present;
   - for signs, OCR word recall against `text` (exact word match after case folding).
4. **Overlays.** `png.mjs` writes a PNG with Node `zlib`:
   - the 512 image with numbered boxes and outlines in distinct colours;
   - a legend text file per image (number, name, score, colour; read texts).
5. **`prepared.json`** per V11.
6. **REPORT.md**:
   - the metrics table;
   - the `scene` section answer;
   - times;
   - the overlay paths for the coordinator's visual check;
   - a recommendation for decision item L of section 4.

**Tests.** None beyond the probe run.
**Commit.** None (scratch only).
**Depends.** T01.

## 4 Decision point D (coordinator and user, after T02 and T03)

The coordinator reads both reports and looks at the overlays. It writes `C:\disposable\wasbas\cactus\
DECISIONS-S3.md`, which T15–T20 follow, with three choices and the acceptance thresholds.

**S — Subtitle Studio.**
- **S-A, as designed**, if:
  - auto-detect is right on ≥ 6 of the shipped clips (or on all of them when fewer than 7);
  - the median WER is ≤ 20 % and no clip is above 50 %;
  - the real-time factor is ≤ 0.3.
- **S-B** otherwise:
  - the language list shows only clips that pass;
  - the AI run passes the clip's language explicitly;
  - the others show prepared subtitles only, marked "AI: not reliable for this clip".

**C — Command Bridge speech.**
- **C-A, voice first**, if spoken and pre-processed fully-right is ≥ 75 % of the typed and pre-processed rate.
- **C-B, voice with confirmation** otherwise: the transcript appears in the input line, and Enter executes it.

Typing works in both.

**L — Lens.** This choice decides what Lens becomes if mirage is weak on real photos.
- **L-A, as designed: objects, outlines, text and scene.** Needs both:
  - ≥ 4 of 6 photos with ≥ 2 matched objects whose outlines look right on the overlays;
  - OCR recall ≥ 60 % on at least one sign.
- **L-B, "Lens Reader"** (the default fallback; text reading was mirage's best measured skill):
  - reading text is the headline;
  - the strip leads with the signs, and S3-T01 adds up to four more sign pictures if the user agrees;
  - objects are shown only above a score slider that starts at the measured useful level, under the label "what the
    model thinks";
  - the scene caption stays.
- **L-C, curated photos.** If the probe-extra pictures show that simple single-object photos work, T01 replaces the
  photo set with such photos, and L-A applies to them. This needs one more T01 + T03 round.
- **L-D, "Lens Lab".** If objects and text are both weak:
  - the camera or a photo plus the raw detections;
  - a score slider and an explanation panel ("this is what a 51 M model sees");
  - no claims of recognition in the description.

**Thresholds.** For T16, T18 and T20: the probe value minus a margin, written into the file. Defaults if the
coordinator writes none are in each task.

---

## S3-T04 — rows, downscaler and Media access (maker-agent)

**Goal.** V1 rows, the V4 downscaler in Go and JS with shared vectors, and Go `SoundPCM` and `ImageRGB`.

**Files.**
- New: `internal/wasbas/host/downscale.go`, `host/downscale_test.go`.
- Edit:
  - `host/registry_ai.go`, `host/host_test.go`;
  - `host/media_devices.go` (`SoundPCM`; `SoundSamples` rebuilt on it; `ImageRGB`);
  - `internal/wasbas/testdata/media/vectors.json`;
  - `ui/js/wasbas/runtime/core.js` (`R.downscaleRGB`, about 35 lines, beside `wav16k`);
  - `scripts/wasbas/test-media-unit.mjs` (about 25 lines).

**Do.**
1. Rows and pins exactly as V1.
2. `DownscaleRGB` and `R.downscaleRGB` exactly as V4. Comment both with "identical to the other host (plan V4)".
3. Vectors per V4. Write the wants with Go. Check two cases by hand and state it in the report.
4. `ImageRGB`: an unknown handle gives rc 5. `pix == nil` is black (J13). It returns the target and the source size.
5. `SoundPCM`: rc 5 for an unknown or generated sound, a file without PCM, or more than 1,920,000 samples.
6. Do not touch `ai.js`: `TestJSSyncImports` is red until T06. Report it; do not fix it.

**Tests.**
`go test ./internal/wasbas/host/... -count=1 -run '(?i)(TestRegistryTable|TestDownscale|TestWAV16k|TestSoundSamples)'`.
`node scripts/wasbas/test-media-unit.mjs`.

**Commit.** `Add the WasBas transcribe and describe rows and the shared image downscaler`.
**Depends.** None (Track C gate).

## S3-T05 — Go AI jobs for speech and vision; scripted engine (maker-agent)

**Goal.** V3 and V6 in the Go interpreter and the scripted provider.

**Files.** Edit:
- `internal/wasbas/interp/ai.go`, `interp/hostcall.go` (line 144: pass `mc`), `interp/ai_test.go`;
- `internal/wasbas/conformance/aiscript.go`, `conformance/aiscript_test.go`.

**Do.**
1. `AI` interface per V6. Update the doc comment of `interp/ai.go:11-13`.
2. `aiNeeded` per V3. The job model per kind. At start, a job whose model is not `Available` is state 4 with reason
   "missing".
3. `aiCall(mc, h, args)`:
   - transcribe: `mc.Media.SoundPCM`;
   - describe: `mc.Media.ImageRGB(h, 512)`.
   - Parse the options per V2 with a `json.Decoder` and `DisallowUnknownFields`, then check the values.
   - J24 order.
   - The engine options are built per V2.
   - Errors become `stmtValue(0, 5, args)`. A nil `mc.Media` is 5.
4. `scriptAI`: `Available` per V3. `Transcribe` and `Describe` take a `text` answer like `Complete`.
5. Tests, few:
   - one table test of the options parser (accepted, refused);
   - one test that a declined whistle still lets a complete job run (J4);
   - one test that the describe engine options are `{}` and `{"sections":["objects","text"]}` for the two forms, with
     a recording fake provider;
   - the scripted text answer for transcribe.

**Tests.**
`go test ./internal/wasbas/interp/... ./internal/wasbas/conformance/... -count=1 -run '(?i)(TestAI|TestScriptAI)'`.

**Commit.** `Run WasBas transcribe and describe jobs in the Go interpreter and the scripted engine`.
**Depends.** T04.

## S3-T06 — `ai.js` and `ai-worker.js` for speech and vision (maker-agent)

**Goal.** V2–V5 in the browser runtime and the Node host.

**Files.** Edit:
- `ui/js/wasbas/runtime/ai.js` (+ about 150 lines);
- `ai-worker.js` (+ about 80);
- `audio.js` (+3, `s.pcmOf`, J27);
- `scripts/wasbas/test-ai-unit.mjs` (+ about 120).

**Do.**
1. **`required`** per V3 from the module imports, in catalogue order.
2. **Jobs.**
   - `job.model` per kind.
   - `startJob` becomes two entry points: text (complete, embed) and media (transcribe, describe). J24 order.
   - Unavailable at start when the job's model failed.
3. **`transcribe` row (`'ist'`).**
   - The sound's PCM per V4.
   - Parse the options with `JSON.parse` in a try; allowed keys only; V2 values.
   - The job input is `{pcm: copy, language, keywords}`.
4. **`describe` row (`'ist'`).**
   - The image per V4; `R.downscaleRGB(im.w, im.h, im.pixels, 512)`.
   - Parse and check the options.
   - The job input is `{rgb, width, height, options: engineOptions, language}`.
5. **Queue and status.**
   - `pump` per V3 (head job's model). `failModel` fails only queued jobs of that model.
   - `update()` adds `name` when `state` is `failed`.
6. **Scripted engine:** a `text` answer for transcribe and describe.
7. **Worker:** V5 methods, kinds and checks. `onWorker` accepts a string result for the two kinds.
8. **Unit tests**, few, with the fake worker that exists:
   - transcribe posts a copy, and the sound keeps its PCM;
   - describe posts a 512-sided RGB for a 1024×600 image;
   - bad options → 5;
   - a failed whistle leaves a queued complete job running (J4);
   - `wb:ai-status` carries `name`;
   - the worker refuses a wrong `rgb` length.

**Tests.** `node scripts/wasbas/test-ai-unit.mjs`;
`go test ./internal/wasbas/host/... -count=1 -run '(?i)TestJSSyncImports'` (green again).

**Commit.** `Add WasBas transcribe and describe jobs to the AI runtime and the engine worker`.
**Depends.** T04, T07 (the parent must accept `name` before the runner sends it).

## S3-T07 — parent: required models and the failed model's name (maker-agent)

**Goal.** V3 in the parent.

**Files.** Edit:
- `ui/js/desktop/apps/wasbas/wasbas-models.js` (`requiredModels`, +5);
- `wasbas-run.js` (`checkIncoming` for `wb:ai-status`, `aiStatus`, +5);
- `scripts/wasbas/test-models-unit.mjs` (+20).

**Do.**
1. `requiredModels(imports)` returns the V3 list in catalogue order. Keep the export through `IDE.modelsUtil`.
2. `checkIncoming` accepts the optional `name`. Any other value drops the message, as other bad fields do.
3. `aiStatus` uses `msg.name || requiredModels(runImports)[0]`.
4. Unit tests:
   - `requiredModels` for four import lists;
   - a run with needle3 and whistle asks twice, in order, and a declined whistle posts `error: 'declined'` for
     whistle only.

**Tests.** `node scripts/wasbas/test-models-unit.mjs`, plus the unit file that covers `checkIncoming` if one exists
(name it in the report).

**Commit.** `Source whistle and mirage for WasBas programs that transcribe or describe`.
**Depends.** None (Track C gate).

## S3-T08 — prelude, sema and lowering (maker-agent)

**Goal.** V7 and V8.

**Files.** Edit:
- `internal/wasbas/prelude/ai.bas`, `prelude/prelude.go` (line 72, J2), `prelude/prelude_test.go`;
- `internal/wasbas/sema/prelude.go`, `sema/ai_calls.go`, `sema/ai_calls_test.go`;
- `internal/wasbas/lower/ai.go`;
- `testdata/ir/*.ir` only if step 5 says so.

**Do.**
1. Classes, functions and decoders exactly as V7, with short comments like the existing ones.
   - `Word.Finish` (J1).
   - Language and parts checks in two Private helpers.
2. `Names` gains the four procedures only (J2). `prelude_test.go`'s sample for `ai` gains one `Transcribe` line and
   one `Describe` line.
3. The intrinsics, decode kinds and lowering case as V8.
4. One sema test:
   - `Job(Of Transcript)` and `Job(Of Scene)` decode kinds are recorded;
   - `Job(Of Integer)` still gives WB2614.
5. Run `TestIRGoldens`. If an AI golden changes, the diff may only add the new procedures and classes; then regenerate
   with `-update`. Report which files changed.
6. Prove J2:
   - `examples/adventure` and the conformance cases `fn_overloads`, `exc_virtual_rtlib`, `qbc_hangman` and
     `qb_gfx_circle` compile to the same IR as before (`TestIRGoldens` and the case runs);
   - `aiadventure` and `notegalaxy` still pass.

**Tests.**
- `go test ./internal/wasbas/prelude/... ./internal/wasbas/sema/... -count=1 -run '(?i)(TestModulesCompile|TestAi)'`
- `go test ./internal/wasbas/lower/... -count=1 -run '(?i)TestIRGoldens'`
- `go test ./internal/wasbas/conformance/... -count=1 -run '(?i)TestConformance/(fn_overloads|exc_virtual_rtlib|qbc_hangman|qb_gfx_circle)'`
- `go test ./internal/wasbas/examples/... -count=1 -run '(?i)TestDemos/(adventure|aiadventure|notegalaxy)'`

Manual `TestCoverage` is red until T14. Report it; do not fix it.

**Commit.** `Add Transcribe and Describe to the WasBas AI prelude`.
**Depends.** T04.

## S3-T09 — gallery packaging for pictures (maker-agent)

**Goal.** V10 packaging (J18).

**Files.** Edit:
- `internal/wasbas/examples/examples.go` (lines 67–74, 252);
- `examples/examples_test.go` (`TestLoadDemoAssets` cases);
- `ui/js/desktop/apps/wasbas/wasbas-project.js` (lines 25–31);
- `scripts/wasbas/build-examples.py` only if it filters extensions.

**Do.**
1. The regexes, constants, message and comments per V10.
2. `TestLoadDemoAssets`:
   - a `.png` and a `.jpg` are accepted;
   - `.gif` is refused;
   - 2 MiB in all passes, 2 MiB + 1 is refused.
3. If a JS unit test covers `ASSET_RE`, extend it with the same cases.

**Tests.** `go test ./internal/wasbas/examples/... -count=1 -run '(?i)TestLoadDemoAssets'`, plus the JS unit file
if one exists.

**Commit.** `Allow PNG and JPEG gallery assets and 2 MiB per WasBas demo`.
**Depends.** None (Track C gate).

## S3-T10 — conformance cases `ai_transcribe` and `ai_describe` (maker-agent)

**Goal.** Exit 2: decoders, coordinates, checks and errors driven by literal data on every level and in Node.

**Files.** New in `internal/wasbas/testdata/conformance/`:
- `ai_transcribe.{bas,out,ai.json,wav}`;
- `ai_describe.{bas,out,ai.json}`.

**Do.**
1. **`ai_transcribe.wav`:** 0.5 s at 16 kHz mono 16-bit, a 440 Hz tone. Write it with a scratch script; content is
   irrelevant to a scripted answer.
2. **`ai_transcribe.bas`** prints:
   - `Transcribe(LoadSound("ai_transcribe.wav"))`: Text, Language, Words.Count, each word's Text, Start, Finish and
     Probability;
   - `AiConfidence()` (the mean);
   - a `StartTranscribe` job: Done, then Result.Text;
   - a silence answer: "", 0 words;
   - `Transcribe(…, "xx")` → 5; `Transcribe(0)` → 5; keywords of 4001 characters → 5;
   - a scripted error answer → 93 and `AiReason()`.

   Use the media path conventions of `media_samples.bas` for the WAV name. One answer per job in `ai_transcribe.ai.json`.
   One word has leading spaces, to show the Trim.
3. **`ai_describe.bas`:** `CreateImage(600, 300)` + `SetImagePixels` (J12).
   - Default parts: a scripted answer with two objects, one flat mask and one nested `[[…]]`, one text and a scene.
     Print each box (V7 numbers: for 600×300, bbox [100,200,500,800] gives 60 60 240 180), outline point count, the
     first point, Color, the text with its box, Background and Style.
   - `Describe(img, "objects")` with its own answer.
   - `Describe(img, "faces")` → 5; `Describe(img, "")` → 5; `Describe(img, "objects,objects")` → 5.
   - Language "de" → OK.
   - `Describe(9999)` → 5.
   - `Describe(CamImage())` → OK (black 640×480 in both hosts).
4. The `.out` files come from the L0 run. Check by hand that the numbers follow V7, and say so.

**Tests.**
`go test ./internal/wasbas/conformance/... -count=1 -run '(?i)TestConformance/ai_(transcribe|describe)'`;
`npm run test:wasbas` (Node).

**Commit.** `Add WasBas conformance cases for Transcribe and Describe`.
**Depends.** T05, T06, T08.

## S3-T11 — Node reference with whistle and mirage (maker-agent writes; a test-agent runs)

**Goal.** Exit 1, canonical bytes in Node (J20, V9).

**Files.** Edit: `scripts/wasbas/ai-reference.mjs`, `internal/wasbas/testdata/ai/reference.json`.

**Do.**
1. Copy `C:\disposable\wasbas\cactus\probe\audio\en5.wav` to `C:\disposable\wasbas\cactus\dl\models\en5.wav` (a local
   copy).
2. Write the `en5` and `synth` keys into `reference.json` per V9:
   - from `probe\noderef.json` (raw.en5, through `canonical()` of `ai-worker.js`);
   - from `probe\canon-mirage-synth.json`.
3. The script:
   - loads `whistle.cact` and `mirage.cact` when present (a skip line per missing model or `en5.wav`);
   - parses the WAV with `R.wav16k` semantics: for 16-bit mono 16 kHz, `sample / 32768`. Read the bytes and decode
     inline, as `probe\lib.mjs` `wavToF32` does;
   - builds the synthetic picture per V9.

   New checks:
   - en5 canonical equals `reference.en5.canonical`;
   - synthetic `{}` canonical equals `reference.synth.canonical`;
   - `{"sections":["scene"]}` accepted or rejected: informational, printed, never failing (J15);
   - Q1 is still canonical after the two calls (the init cache is untouched).
4. The final line counts the checks that ran.

**Tests.** `WASBAS_AI_MODELS=C:/disposable/wasbas/cactus/dl/models npm run test:wasbas-ai` (a test-agent runs it).
Without the variable it prints the skip line and exits 0.

**Commit.** `Check WasBas whistle and mirage against the probe's canonical output in Node`.
**Depends.** T06.

## S3-T12 — Chrome smoke: speech and vision in the IDE (maker-agent writes; a test-agent runs)

**Goal.** Exit 1 in the IDE (V9), J4 and J25.

**Files.** New: `internal/server/wasbas_ai_media_browser_test.go`. Reuse the helpers of
`wasbas_ai_browser_test.go` (same package; do not edit that file).

**Do.** `TestWasBasAIMediaBrowser`, gated by `AURAGO_RUN_BROWSER_SMOKE=1`. It skips without `WASBAS_AI_MODELS`
holding `whistle.cact`, `mirage.cact`, `needle3.cact` and `en5.wav`. The model files are copied into the test store,
as S2-T18 does.

1. **Subtest `exit`.**
   - A project with `assets/en5.wav` and a program that:
     - transcribes it and prints the V9 Transcript fields;
     - builds the synthetic picture, describes it, and prints the V9 Scene fields.
   - Each model's ask gets a trusted click on Download.
   - The Go test computes the expected values from `reference.json` with the V7 rules and compares them.
   - Also check: the model line went from ask through progress to ready, and both asks named their model.
2. **Subtest `consent-and-availability`.** Chrome uses the fake-device flags of the stage-1 smoke. The test store has
   needle3 only, and downloads are off.
   - The program calls `MicRequest()` and then `Understand` and `Transcribe`.
   - Both bars are visible at once.
   - A trusted click on the device bar's Allow answers only that bar.
   - The focus is on the declining button of the bar that appeared last.
   - whistle fails `offline`; the line names whistle.
   - `Understand` (Q1) still answers. `Transcribe` raises 92.

**Tests.**
`AURAGO_RUN_BROWSER_SMOKE=1 WASBAS_AI_MODELS=C:/disposable/wasbas/cactus/dl/models go test ./internal/server/... -count=1 -timeout 30m -run '(?i)TestWasBasAIMediaBrowser'`.

**Commit.** `Add the WasBas speech and vision browser smoke`.
**Depends.** T06, T07, T08, T11.

## S3-T13 — reference, F1 and documentation (docs-agent)

**Goal.** Reference entries and documentation for the stage-3 surface. The docs-agent writes. It cannot run commands,
so T14 verifies, builds and commits.

**Files.**
- The reference files that S2-T16 extended: find them with `git show --stat` of that commit, named in
  `C:\disposable\wasbas\cactus\STATUS.md`.
- `internal/wasbas/reference/topics_lang.go` (F1 topics);
- `documentation/wasbas.md`;
- `internal/wasbas/AGENTS.md`.

**Do.**
1. **Reference entries** (English and German, as the AI entries of S2-T16) for:
   - `Transcribe`, `StartTranscribe`, `Describe`, `StartDescribe`;
   - the classes `Transcript`, `Word`, `Scene`, `SceneObject`, `SceneText` and every member.

   Facts:
   - V2 checks (languages, parts, keywords);
   - V7 coordinates (pixels of the original image, rounding, the 0–1000 grid);
   - outlines as `Vec2()`;
   - `Finish` (J1);
   - the 120 s limit; WAV and clips only (others: 5);
   - images above 512 px are scaled down for the model, results still in original pixels;
   - transparent counts as black;
   - silence gives empty text;
   - OCR reads Latin script and may split words;
   - detections on screenshots and drawings are weak;
   - `AiConfidence` per J23;
   - nothing leaves the device.

   Examples are `no-run`.
2. **F1 topics** for the four functions and the two main classes.
3. **`documentation/wasbas.md`:**
   - rows 348–349;
   - the V2 option texts;
   - the V5 worker messages;
   - the V3 model mapping and per-model availability;
   - `name` in `wb:ai-status`;
   - the downscaler (V4);
   - the gallery packaging change.
4. **`internal/wasbas/AGENTS.md`:**
   - rows up to 349;
   - the decode kinds and the k encoding;
   - per-model availability;
   - the shared downscale vectors;
   - J2 (why only four Names).

**Tests.** None (T14).
**Commit.** None (T14 commits).
**Depends.** T08, T10.

## S3-T14 — documentation verify, build and commit (maker-agent)

**Goal.** Check T13 against real runs and builds; fix wrong facts; commit.

**Files.** T13's files.

**Do.**
1. Compile every `no-run` example of T13 with `wasbas-dev build` (or the manual's example checker) and fix those that
   do not compile.
2. Run the cases of T10 and compare the documented numbers (coordinates, errors) with their `.out` files.
3. `node scripts/wasbas-manual/build.mjs --no-pdf`. Manual `TestFresh` stays red until stage 4.

**Tests.** `go test ./internal/wasbas/manual/... ./internal/wasbas/reference/... -count=1 -run '(?i)(TestCoverage|TestTopics|TestEntries)'`
(green again).

**Commit.** `Document WasBas Transcribe and Describe`.
**Depends.** T13.

## S3-T15 — demo 52 `subtitles` "Subtitle Studio" (maker-agent)

**Gate.** D written; C4 done; T01 and T02 delivered.

**Goal.** A showcase where words light up in time in up to seven languages. It is complete without a model or a
microphone. It follows `DECISIONS-S3.md` item S.

**Files.**
- New: `internal/wasbas/examples/subtitles/`:
  - `main.bas`, `studio.bas`, `clips.bas` (DATA), `meta.json`, `expect.json`, `expect.out`, `expect.log`;
  - `assets/clip-*.wav` copied from `media\subtitles\`.
- Edit, bookkeeping to 52:
  - `examples/examples_test.go` (gallery ids, count 52) and `examples/gallery.zip` (go generate);
  - `ui/js/desktop/apps/wasbas/wasbas-examples.js` (the `devices` group gets `subtitles`);
  - `internal/server/wasbas_app_browser_test.go` (count 52);
  - `internal/wasbas/AGENTS.md` (counts);
  - `documentation/wasbas.md` (gallery entry with the V10 credits).

**Design.**
1. **Data.** `clips.bas` from `probe-speech\prepared.json` (V11), with a scratch converter script that is not
   committed:
   - per clip: the language code, the native language name, the known text and the word rows;
   - the clip list is data, so 2–7 clips work.
2. **Look**, 960×540, a dark cinema:
   - **film panel** (upper 55 %): a procedural animated backdrop per language, in its own palette (slow aurora bands,
     parallax light dots), with a soft vignette;
   - **subtitles** across the bottom of the film panel, large and centred, two lines at most, karaoke style:
     - the current word glows and bumps a little;
     - past words stay bright;
     - coming words are dim;
     - line breaks at word boundaries;
   - **timeline lane:**
     - the waveform from `SoundSamples` (min and max per pixel column, computed once);
     - word blocks placed by Start and Finish;
     - a playhead;
     - an AI track drawn above the prepared track when one exists;
   - **left rail:** clip cards with code, native name and a status chip: prepared / transcribing… / AI;
   - **right panel "Compare":**
     - word match % between the prepared and AI tracks;
     - mean start offset in ms;
     - mean probability as a meter labelled "display only";
     - the detected language.
3. **Playback.** The playhead is `SoundPosition` while `SoundPlaying`, else the demo's own clock (headless and Go).
4. **Keys:**
   - Up/Down: clip;
   - Space: play/pause; Left/Right: word steps;
   - T: transcribe this clip with AI (`StartTranscribe`; a shimmer on the timeline while the job runs; auto language,
     or the clip's language under S-B);
   - A: transcribe all clips (queued jobs, cards update as each finishes);
   - R: record your own (`MicRequest`, then `MicRecord(6)`), then transcribe it and show it as a new card "You";
   - L: language hint auto/en/de/fr/es/it/nl/pl for R;
   - M: measure; H: help.
5. **Fallbacks** (V12):
   - no model: "AI model not available: prepared subtitles". T and A show the hint once;
   - no microphone: R shows "Microphone not available".
6. **Stdout:**
   - `CLIP <lang> words=<n> prepared` on selection;
   - `TRANSCRIBE <lang> ms=<ms> detected=<code> words=<n> match=<pct>`;
   - M prints `M <lang> detected=<code> words=<n> wer=<pct> ms=<ms> text=<text>` per clip, then
     `MEASURE wer_median=<pct> detect=<k>/<n>`.
   - WER in BASIC uses the T02 normalisation (lower case, no punctuation, digits).
7. **Help and description** say:
   - seven languages;
   - prepared subtitles without the model;
   - real voices can be misheard;
   - no live transcription: speech is transcribed after recording.

**meta.json.**
- `{"id":"subtitles","order":52,"tags":["ai","devices"],…}`;
- title en "Subtitle Studio" / de "Untertitel-Studio";
- one sentence each.

**expect.json.** About 150 frames. Key events: Down, Space, Right ×3, T (the 92 banner), R (microphone not
available), M (it prints that the model is missing and measures nothing), H. `max_steps` = 1.5 × the logged L1 steps,
rounded up to a million.

**Tests.** `go generate ./internal/wasbas/examples`; `go test ./internal/wasbas/examples/... -count=1`;
`npm run test:wasbas`.

**Commit.** `Add the WasBas gallery demo Subtitle Studio`.
**Depends.** T02, T09, T14, D.

## S3-T16 — Subtitle Studio shots and measurement (maker-agent writes; a test-agent runs)

**Goal.** Screenshot material and the measured check for demo 52.

**Files.** New: `internal/server/wasbas_subtitles_browser_test.go`.

**Do.** `TestWasBasSubtitlesShots`, gated by `AURAGO_RUN_BROWSER_SMOKE=1` and `WASBAS_SHOTS_DIR`.
1. **Fallback shots**, model declined: `sub-fallback-<n>.png` at 1280×800, taken:
   - at start;
   - mid-word while playing;
   - on the Compare panel;
   - on the help screen.
2. **Model run** (`WASBAS_AI_MODELS`, whistle copied into the store):
   - shots of the transcribing shimmer, the AI track over the prepared track, and Compare with match %;
   - press M and parse `M` and `MEASURE`.
3. **Microphone:** Chrome with `--use-fake-device-for-media-stream` and `--use-file-for-fake-audio-capture=<the demo's
   clip-en.wav>`.
   - Allow the bar with a trusted click; R; parse `TRANSCRIBE`.
   - If the flag does not deliver audio, report and skip this step.
4. **Acceptance.** `DECISIONS-S3.md` values; defaults:
   - parity: each clip's AI text equals T02's whistle text for that clip and setting, n/n (deterministic; a miss means
     a PCM path bug);
   - median WER ≤ the T02 median + 2 points;
   - per clip ≤ 2.5 s for ≤ 7 s of audio;
   - microphone (if it ran): ≥ 50 % of the clip's words found.
5. Write `measure.txt`. Report the table and the shot paths. The main session reviews the shots.

**Tests.**
`AURAGO_RUN_BROWSER_SMOKE=1 WASBAS_SHOTS_DIR=C:/disposable/wasbas/cactus/shots/subtitles WASBAS_AI_MODELS=C:/disposable/wasbas/cactus/dl/models go test ./internal/server/... -count=1 -timeout 30m -run '(?i)TestWasBasSubtitlesShots'`.

**Commit.** `Add the WasBas Subtitle Studio screenshot and measurement harness`.
**Depends.** T12, T15.

## S3-T17 — demo 53 `lens` "Lens" (maker-agent)

**Gate.** D written (item L); T15 committed (shared bookkeeping); T03 delivered.

**Goal.** A showcase of what mirage sees in photos and in the camera. It is complete without a model or a camera. It
follows `DECISIONS-S3.md` item L. Below is L-A; the other variants change only what the section 4 text says.

**Files.**
- New: `internal/wasbas/examples/lens/`:
  - `main.bas`, `view.bas`, `results.bas` (DATA), `meta.json`, `expect.json`, `expect.out`, `expect.log`;
  - `assets/photo-1.jpg`…`photo-6.jpg`, `sign-1.png`, `sign-2.png`.
- Edit: the same bookkeeping as T15, now to 53 (the `devices` group gets `lens`).

**Design.**
1. **Data.** `results.bas` from `probe-vision\prepared.json` (V11): per picture, the default result.
2. **Look**, 960×540, dark glass:
   - **left strip:** thumbnails of the pictures (`DrawImageRect`, uniform scale, centre crop; never stretched);
   - **centre lens view:** the picture fitted into about 640×420 with uniform scale, with a rounded lens frame.
   - **While a job runs:**
     - a scan beam sweeps;
     - a faint grid shimmers;
     - a small "looking…" chip.
   - **Results animate in**, one item per few frames:
     - outlines as `FillPolygon` with the 2D alpha, plus a `Polygon` stroke in a per-object hue;
     - label tags with the name, the colour word and a score meter;
     - text boxes highlighted, with the read text typed out beside them;
     - a scene caption ("background · style") at the bottom.
   - **Right list:** objects by score. Up/Down selects one: its outline pulses and the others dim.
3. **Keys:**
   - Left/Right: picture; Enter: describe with AI;
   - 1/2/3: toggle objects / text / scene (fewer parts are faster; the chip shows the parts);
   - G: German results;
   - C: camera on/off (`CamRequest(640, 480)`; the live image fitted uniformly);
   - Space in camera mode: snapshot and describe;
   - A: auto mode, describing a new snapshot whenever the last job finished;
   - S: score slider (L-B and L-D only);
   - M: measure; H: help.
4. **Fallbacks** (V12):
   - no model: the prepared results animate in the same way, under "AI model not available: prepared results";
   - no camera: C shows "Camera not available".
5. **Stdout:**
   - `PHOTO <file> objects=<k> texts=<t>`;
   - `DESCRIBE <file|camera> ms=<ms> objects=<k> texts=<t> top=<name>`;
   - M prints per picture `M <file> ms=<ms> objects=<k> strong=<j> texts=<t>` and `READ <file> <texts joined by
     " | ">`, then `MEASURE pictures=<n> ms_mean=<ms>`.
6. **Help and description** follow the probe: what works (large Latin text, clear single objects) and what does not
   (small things, screenshots, drawings, exact counts). No claim of "recognising everything".

**meta.json.**
- `{"id":"lens","order":53,"tags":["ai","devices"],…}`;
- title en "Lens" / de "Linse";
- one sentence each.

**expect.json.** About 120 frames: Right ×2, Enter (the 92 banner), 2, Down, C (camera not available), M, H.
`max_steps` as in T15.

**Tests.** As T15.
**Commit.** `Add the WasBas gallery demo Lens`.
**Depends.** T03, T15, D.

## S3-T18 — Lens shots and measurement (maker-agent writes; a test-agent runs)

**Goal.** Screenshot material and the measured check for demo 53.

**Files.** New:
- `internal/server/wasbas_lens_browser_test.go`;
- `internal/server/testdata/wasbas_ai/lens_expect.json` (per picture, from T03: ms, objects, top name, sign texts).

**Do.** `TestWasBasLensShots`, gated as T16.
1. **Fallback shots** `lens-fallback-<n>.png`:
   - start;
   - the prepared results half animated in;
   - a selected object;
   - a sign with read text;
   - help.
2. **Model run** (mirage in the store): the scan beam mid-job, full results, objects-only and text-only views; then M,
   parsed.
3. **Camera:** a Y4M that the test writes itself from `photo-4.jpg` (decode with `image/jpeg`; convert to YUV 4:2:0;
   a few frames), passed with `--use-file-for-fake-video-capture`.
   - C, then the trusted Allow click, then Space, then parse `DESCRIBE camera`; take a shot.
   - If the flag does not cooperate, report and skip.
4. **Acceptance.** `DECISIONS-S3.md`; defaults:
   - signs (PNG): read texts equal T03's exactly, 2/2;
   - photos (JPEG pixels may differ, §11): the object count within ±30 % of T03 and the same top name on ≥ 4 of 6;
   - ms per picture ≤ 1.3 × T03 + 0.5 s;
   - the camera run gives ≥ 1 object.
5. Write `measure.txt`. Report the table and the shots.

**Tests.**
`AURAGO_RUN_BROWSER_SMOKE=1 WASBAS_SHOTS_DIR=C:/disposable/wasbas/cactus/shots/lens WASBAS_AI_MODELS=C:/disposable/wasbas/cactus/dl/models go test ./internal/server/... -count=1 -timeout 30m -run '(?i)TestWasBasLensShots'`.

**Commit.** `Add the WasBas Lens screenshot and measurement harness`.
**Depends.** T12, T17.

## S3-T19 — demo 54 `cmdbridge` "Command Bridge" (maker-agent)

**Gate.** D written (item C); T17 committed; T02 delivered.

**Goal.** The §14 Command Bridge: speak or type to steer a 3D starship bridge. It plays fully with the verb table
alone.

**Files.**
- New: `internal/wasbas/examples/cmdbridge/{main.bas, bridge.bas, orders.bas, words.bas, meta.json, expect.json,
  expect.out, expect.log}`.
- Edit: the same bookkeeping as T15, now to 54 (the `devices` group gets `cmdbridge`).

**Design.**
1. **Tool Subs** (`orders.bas`), from `probe-demos\best-p3.json` round 1, in WasBas form:
   - comment-block descriptions with "Also:" lists;
   - `' heading [0 To 359]:` style range lines;
   - `When` with the round-1 trigger words.

   The Subs are `Course(heading As Integer)`, `Speed(warp As Integer)`, `Shields(percent As Integer)` and
   `Hail(ship As String)`. Check that the compiled triggers equal the probe's patterns (P2 K7) and report any
   difference.
2. **Per input line** (`words.bas` mirrors T02's `bridge.mjs`):
   1. meta commands `/dry` (show what was understood, do not act; transcript prefix `dry`) and `/help`;
   2. number words to digits: German 0–999 including compounds such as "zweihundertsiebzig"; English 0–999;
   3. digit-by-digit sequences joined ("zwei sieben null", "two seven zero" → 270);
   4. split at " und " / " and " / " then ";
   5. per part, the verb table first: course/kurs N, warp/speed N, shields/schilde N, hail/rufe/ruf X, in English and
      German;
   6. otherwise `StartUnderstand`, polled while the console animates. Catch 92 once and show the banner.
3. **Tool Subs act:**
   - out-of-range values are refused by the dispatcher (§14);
   - `Hail` strips a leading verb, matches the ship against the list, falls back to the last capitalised word, and
     says "No ship of that name" otherwise.
   - The ships are the bench names of `p3-data.mjs` plus Aurora, Nautilus, Endeavour and Kestrel (open point 7).
4. **Voice** (V: toggle):
   - `MicRequest`, then `MicUtterance` polling;
   - each utterance becomes `StartTranscribe(clip, hint)`; G cycles the hint auto/en/de;
   - `SAID <text>` is printed, then the same pipeline;
   - C-B: the transcript goes into the input line and Enter executes it;
   - the level meter uses `MicLevel`.
5. **Look**, 960×540, gfx3d (read `orbitlab` or `stargarden` for idioms):
   - the viewscreen with a starfield whose streaks follow warp;
   - the heading as a rotating compass ring and a slow turn of the view;
   - shields as a translucent bubble that brightens with percent;
   - a hail: a procedurally built ship flies in, and a comm panel shows its name and a short reply from a table;
   - **bottom console:** input line with cursor, transcript log, a source chip (VERB / AI / VOICE), call chips such as
     `course(heading=270)`, a confidence meter labelled "display only", a model chip and a microphone chip.
   - Ships are built from primitives only. No logos or franchise look.
6. **Stdout:** one line per part, `> <part> | <verb|ai|none> | <actions>`. Actions are `course:<n>`, `speed:<n>`,
   `shields:<n>`, `hail:<ship id>` or `none`.
7. **Fallbacks** (V12):
   - no model: the verb table, "AI model not available: classic orders";
   - no speech model or microphone: V shows the matching notice and typing stays.
8. **Help and description:** English and German, typed or spoken; the honest numbers from §11 and T02.

**meta.json.**
- `{"id":"cmdbridge","order":54,"tags":["ai","3d"],…}`;
- title en "Command Bridge" / de "Kommandobrücke".

**expect.json.** About 60 frames; `keys`, each ending with `\r`:
- `course 270`, `warp 5`, `schilde 80`, `rufe die voyager`;
- `kurs zwei sieben null und warp drei` (conversion, split, verb table);
- one free sentence (the 92 banner);
- `/dry`, `hail the nautilus`, `V` (microphone not available).

`max_steps` as in T15.

**Tests.** As T15.
**Commit.** `Add the WasBas gallery demo Command Bridge`.
**Depends.** T02, T17, D.

## S3-T20 — Command Bridge shots and bench (maker-agent writes; a test-agent runs)

**Goal.** Screenshot material and the measured check for demo 54.

**Files.** New: `internal/server/wasbas_cmdbridge_browser_test.go`, `internal/server/testdata/wasbas_ai/
bridge_bench.json`.

**Do.**
1. **Bench data.** Convert `probe-demos\p3-data.mjs`, main and held-back sets, into `{text, lang, expect:[actions]}`
   with T19's action ids. Mark `heldBack`.
2. **Test** `TestWasBasCmdBridgeShots`, gated as T16.
   - **Fallback shots** `bridge-fallback-<n>.png`: start, after `course 270`, warp streaks, shields up, a hail with the
     comm panel, help.
   - **Model run** (needle3 and whistle in the store): `/dry`, then every bench line and Enter; wait for its
     transcript line; score exact action lists. Take shots of an AI call and of a refused call.
   - **Voice:** with `--use-file-for-fake-audio-capture=$WASBAS_BRIDGE_CLIP` (a T02 English command clip, path from
     the environment; skip when unset): V, trusted Allow, wait for `SAID` and the action line; take a shot.
3. **Acceptance.** `DECISIONS-S3.md`; defaults are the P3 validation level with a margin:
   - right tool ≥ 38/44;
   - fully right ≥ 33/44;
   - English fully right ≥ 13/15;
   - held-back fully right ≥ 5/8;
   - every exact verb-table line right;
   - mean seconds per typed AI line ≤ 1.5 after the first;
   - the voice command gives the expected action.
4. Write `measure.txt`. Report the table and the shots.

**Tests.**
`AURAGO_RUN_BROWSER_SMOKE=1 WASBAS_SHOTS_DIR=C:/disposable/wasbas/cactus/shots/cmdbridge WASBAS_AI_MODELS=C:/disposable/wasbas/cactus/dl/models go test ./internal/server/... -count=1 -timeout 30m -run '(?i)TestWasBasCmdBridgeShots'`.

**Commit.** `Add the WasBas Command Bridge screenshot and bench harness`.
**Depends.** T12, T19.

## S3-T21 — combined review (reader-agent, read-only)

**Scope.** Every commit of T04–T20.

**Check.**
1. **V1–V12 against the code**, in particular:
   - JS and Go agree on the options parser (accept and refuse sets), J24 order, engine options bytes, downscaler,
     job model and availability;
   - the decoders follow V7 (rounding, clamping, both mask forms);
   - `Finish` everywhere.
2. **Inclusion:** `Names` holds the four procedures only (J2). `Describe` users are unchanged.
3. **Line budgets (J26):** no edits to `runner.js`, `wasbas.js` or `test-runner-unit.mjs`; nothing near 1100 lines.
4. **Demos:**
   - the V12 rules (fallbacks complete, model output only as display text or matched);
   - the help texts against the probe numbers;
   - no promise beyond the decision variant;
   - credits per V10 in `main.bas` and `documentation/wasbas.md`;
   - no asset over the caps.
5. **Docs** (T13/T14) match the code.

**Output.** Findings with severity and a concrete fix. No edits.
**Depends.** T04–T20.

## S3-T22 — security review (security-agent, read-only)

**Scope.** T04–T20, the parent and runner message paths that the new jobs use, and the three demos.

**Check.**
1. **Privacy.** Transcripts, descriptions, PCM samples, camera frames and the RGB copies never reach:
   - command logs (Go `aiCall`, JS trace);
   - console logs;
   - server requests or server logs;
   - the IDE console beyond what the program prints itself.
2. **Model output is data.** Nothing from a transcript or a scene becomes a name, a path, an asset load, code or an
   option to the engine:
   - the host rebuilds the engine options from validated fields (V2);
   - language codes come from a fixed list;
   - keywords are length-capped.
   - In the demos: ship names are matched against a list, object names are display text only, and `DATA` indexes are
     range-checked.
3. **Consent with models and devices.**
   - The stage-1 rules hold when a program combines microphone or camera with a model:
     - no capture without a trusted click on Allow or the toolbar;
     - the declining button has the focus;
     - Escape declines;
     - the bar is refused during the stop window;
     - 5 s without an ack stops capture.
   - Two bars at once (J25): a click answers only its own bar, and a program cannot answer either.
   - A model download needs its own trusted click, also while the device bar is open.
4. **Worker inputs.** V5 checks; transfer sizes are bounded (120 s of PCM, 512² RGB); a flood of jobs is capped at 64;
   teardown terminates the worker.
5. **Open question:** should `wb_ai` (all rows, or `transcribe` and `describe`) be in `wasbasReviewImports`
   (`internal/server/wasbas_generate.go:184-194`)? Give a recommendation with the user-visible names (J22).
6. **Exports** still refuse every `wb_ai` import. The server-action rejection covers the new rows.

**Output.** Findings with severity and a concrete fix. No edits.
**Depends.** T04–T20.

## S3-T23 — the fix round (maker-agent)

**Goal.** One round that applies:
- the main session's screenshot findings for the three demos;
- missed thresholds of T16, T18 and T20;
- the T21 and T22 findings the coordinator accepted;
- J15 if T11 or T03 showed that `scene` alone is rejected.

**Files.** As the findings require. `examples/gallery.zip` is regenerated once at the end.

**Do.**
1. Fix only the listed findings.
2. A test-agent re-runs the affected harnesses once.
3. Thresholds may not be lowered. If one stays out of reach, report the numbers and stop. They go into the demo
   description and the final report.

**Tests.** The focused tests of each touched task, `go generate ./internal/wasbas/examples`,
`go test ./internal/wasbas/examples/... -count=1`, and the affected harness commands.

**Commit.** `Polish the WasBas speech and vision stage after review`.
**Depends.** T16, T18, T20, T21, T22.

## S3-T24 — stage exit run (test-agent)

**Goal.** Evidence for every exit criterion. It runs at a calm moment and runs only commands.

**Do.** Run and report the PASS counts:
1. `go test ./internal/wasbas/... -count=1`;
2. `npm run test:wasbas`;
3. `npm run check:wasbas-vendor`;
4. `WASBAS_AI_MODELS=C:/disposable/wasbas/cactus/dl/models npm run test:wasbas-ai`;
5. the T12 smoke;
6. `go test ./internal/server/... -count=1 -timeout 30m -run '(?i)TestWasBas(Mirrors|Devices|Export|AI)'` with
   `AURAGO_RUN_BROWSER_SMOKE=1` (the owed browser runs of STATUS).

Manual `TestFresh` red is expected (stage 4). Any other red: report with the first failing lines. No fixes.

**Commit.** None.
**Depends.** T23.

## Open points for the coordinator

1. **J1:** `Word.Finish` instead of `End`, which is a keyword. Confirm, or choose `StartTime`/`EndTime` for both.
2. **J19:** "prepared subtitles" instead of hand-written timings: SAPI times in variant B, aligned whistle times in
   variant A. The demo says "prepared". Confirm.
3. **J10:** `interp.AI.Transcribe` and `Describe` take explicit parameters instead of an options JSON (a §6 detail).
   Confirm.
4. **Media variant (T01).** A, free sources, or B, generated locally.
   - Separately: may the probes use up to ten of the user's own photos or recordings (`media\probe-extra\`, never
     shipped)? They are the only real-camera and real-voice evidence in variant B.
5. **Variant B voices.** Five more Windows voices (fr, es, it, nl, pl) need the user to install them. Without them,
   Subtitle Studio ships English and German only (the demo handles 2–7 clips).
6. **J22:** `wb_ai` in `wasbasReviewImports`. Decide after T22's recommendation. The fix goes into T23.
7. **Command Bridge ship names.** The bench uses Enterprise, Voyager and Reliant (from P3). They are common words and
   real ship names, but evoke a franchise. Keep them (the bench needs them), or rename them in both the bench and the
   demo, which would make the P3 numbers no longer directly comparable.
8. **Screen size.** The three demos use 960×540 (16:9, cinema look) where the AI demos of stage 2 use 640×480.
   Confirm.
9. **J4:** a behaviour change from stage 2. `Understand` now works when another required model failed. `AiReady` and
   `AiWait` still mean "every model". Confirm.
10. **Gates.** Track M may start before plan 2 is closed. Track C waits for plan 2's fix round and S1-FIX-B. Confirm,
    or name an earlier gate.
## Coordinator decisions (2026-12-18)

These answer the open points above and are binding for every task.

1. **J1 — confirmed.** The word fields are `Start` and `Finish`. The spec's `End` is superseded.
2. **J19 — confirmed.** The demo says "prepared subtitles".
3. **J10 — confirmed.** Explicit provider parameters.
4. **Media variant — the user's decision, still open.** S3-T01 does not start before it. The probes use the user's own
   photos or recordings only if the user offers them; nobody asks an agent to look for such files.
5. **Variant B voices.** If the user chooses B and installs no further voices, Subtitle Studio ships English and
   German.
6. **J22.** Decided after S3-T22 (plan 2's security review S2-T25 judges the same question first; its answer stands
   unless S3-T22 finds a new reason).
7. **Ship names — renamed.** The demo and its bench use the original names **Aurora**, **Polaris** and **Meridian**.
   Enterprise, Voyager and Reliant appear nowhere in the demo, its help, its bench data or its documentation. S3-T02
   measures the typed baseline with the new names, so spoken and typed numbers stay comparable inside one data set;
   the P3 numbers are background only. "Warp" stays as a general science-fiction word. The setting, the ship, the
   crew and every text of Command Bridge are original: no names, places, characters, quotes or designs of an
   existing work.
8. **Screen size — confirmed, 960×540.** Text must stay readable when the preview pane shows the picture at half
   size: body text no smaller than in the 800×450 gallery demos at the same on-screen scale, and the screenshot
   tasks include one shot of the IDE with the demo in the normal split view.
9. **J4 — confirmed.** A job is unavailable only when its own model failed. The handbook entries of `AiReady`,
   `AiWait` and `Understand` say so (S3-T13).
10. **Gates — confirmed.** Track M starts when the user has chosen the media variant. Track C starts when plan 2's
    reviews and fix round and S1-FIX-B2 are committed.
11. **Consent line.** Since d7b072d61 the device consent bar says when a program can also send data out
    (`SEND_ROWS` in `wasbas-devices.js`). `wb_ai` rows are local and are not in that list; S3-T22 checks that this
    still holds for `transcribe` and `describe`.
12. **Demo order and the gallery archive.** `go generate ./internal/wasbas/examples` packs every demo folder that
    has a `meta.json`. A demo task creates its `meta.json` only when no other task with an uncommitted demo folder is
    running; the coordinator says so in the task prompt.
