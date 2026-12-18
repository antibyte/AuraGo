# WasBas AI models, microphone and camera — design

Paths are relative to the repository root. Package names without a folder are below `internal/wasbas/`. File:line
references were checked on 2026-12-18. The approved user-facing design is in section 1. Measured model quality
comes from `C:\disposable\wasbas\cactus\probe-quality\REPORT.md` ("quality probe", parts M1–M5). Changes to the
coordinator decisions, including the addendum of 2026-12-18, are listed at the end.

## 0 Summary, goals, non-goals

WasBas gets three small on-device AI models, the microphone and the camera as general language features.

- The Cactus runtime 4.2.2 (WebAssembly) runs needle3 (text), whistle (speech) and mirage (vision). In the
  browser it runs in a Blob Worker inside the sandboxed runner. In the Go interpreter it runs under wazero.
- Capture happens only in the trusted parent page, after a real click. The runner receives samples and frames by
  `postMessage`.
- Audio stays a sound handle and images stay image handles. Bulk data (pixels, samples) crosses the host table as
  String blobs in the threads codec format and is decoded by prelude code.
- Model output is data. Only `Tool Sub` procedures can be called, after a generated dispatcher has validated
  every argument.
- needle3 is used as what it measured to be: a tool caller and span extractor for small, distinct tool sets with
  trigger words. It is not a classifier and not a sentence embedder.

**Goals**
- The BASIC surface of section 2, the same on every host, with "not available" fallbacks that tests can drive.
- Programs that use none of the features compile byte-identically to today.
- The runner policy stays unchanged. Exports load nothing external unless the author chose remote models.

**Non-goals (v1)**
- Live (streaming) transcription, the fused speech-to-tool call, speech embeddings, mirage forms.
- `Embed`, `Similarity` and classification by meaning (quality probe M4, M5; section 11).
- `Tool Function`, tools with array, object or ByRef parameters, multi-turn tool conversations.
- Camera in native shells, camera device selection, AI in server actions and in thread code.
- Downloads by the Go interpreter.

## 1 User decisions

The user approved the user-facing design on 2026-12-18 ("Freigeben"):
1. Cactus 4.2.2 runs needle3, whistle and mirage. The runtime ships with AuraGo. The AuraGo server downloads the
   weights from huggingface.co on first use (pinned revision, SHA-256, data directory, only with network requests
   allowed) and serves them to the IDE. Without network the user places the files by hand. The IDE shows progress.
2. Compiler-supported language with no JSON in programs: `Tool Sub` with the comment above it as description,
   `Understand`, `Extract`, `Embed`, `Similarity`, `Transcribe`, `Describe`, each also as a background job.
   The addendum (D16) takes `Embed` and `Similarity` out of v1 after measurement (section 11).
3. Microphone and camera for all programs, capture only in the outer page after a real click, nothing leaves the
   device; clips, utterances, raw samples, live image, snapshot, pixel read/write; `Polygon` and `FillPolygon`.
4. Exports choose embedded models or a download from huggingface.co on first start (checksum, notice first).
5. The Go interpreter runs the real models through wazero when the files are in the server cache.
6. Six gallery demos with a fallback path without device and model. The replacement of "Note Galaxy" by
   "Inbox Sorter" (addendum D26) is pending user confirmation.
7. Four stages, one spec, four plans. 8. The stated limits of section 11.

## 2 Language

### 2.1 Microphone

| Name | Kind | Meaning |
|---|---|---|
| `MicRequest() As Boolean` | builtin, suspends | Asks for the microphone through the consent bar. True when on. |
| `MicOn() As Boolean` | builtin | True while the microphone delivers samples. A stream can end later. |
| `MicOff` | builtin statement | Stops capture for this run. |
| `MicRecord(seconds As Double) As Integer` | builtin, suspends | Records the next 0.1–30 s; 0 when off. |
| `MicStart` | builtin statement | Marks the start of a free recording. |
| `MicStop() As Integer` | builtin | Clip from the mark to now (at most the last 30 s). 0 without mark. |
| `MicUtterance() As Integer` | builtin | The next finished utterance as a clip, or 0. Never waits. |
| `MicSamples(count As Integer) As Single()` | prelude | The latest 1–16000 samples, 16 kHz, in −1..1. |
| `MicLevel(band)` | existing | Unchanged. |

- A clip is a normal sound handle: `PlaySound`, `LoopSound`, `SoundDuration`, `FreeSound`, `Transcribe` work.
- Without a microphone (off, denied, headless, Go interpreter) `MicRequest` is False, `MicRecord`, `MicStop` and
  `MicUtterance` give 0, and `MicSamples` gives `count` zeros.
- After the user declined once in a run, later `MicRequest` calls return False at once (no nagging loop).

### 2.2 Camera

| Name | Kind | Meaning |
|---|---|---|
| `CamRequest(Optional width = 640, Optional height = 480) As Boolean` | suspends | Asks for the camera. |
| `CamOn() As Boolean` | builtin | True while frames arrive. |
| `CamOff` | builtin statement | Stops capture for this run. |
| `CamImage() As Integer` | builtin | The live image handle. Same handle for the whole run. |
| `CamFrame() As Integer` | builtin | Frames received so far (0 before the first). |
| `CamSnapshot() As Integer` | builtin | A new normal image with a copy of the current frame. |
| `CamWidth() As Integer`, `CamHeight() As Integer` | builtin | Size of the live image. |

- Width and height (16..1280 × 16..960) are a box. Frames are scaled to fit it with their aspect ratio kept.
- The live image starts as a black 640×480 image. Its size follows the frames. It works everywhere an image works:
  `DrawImage`, `DrawSprite`, `GetPixel`, `ImagePixels`, `Describe`, `CreateTexture`.
- `CreateTexture(CamImage())` returns a live texture that follows the frames (all other images still give a copy).
- `FreeImage(CamImage())` is error 5. Without a camera `CamRequest` is False and the image stays black.

### 2.3 Images, pixels, polygons (all programs)

| Name | Kind | Meaning |
|---|---|---|
| `ImagePixels(img As Integer) As Integer(,)` | prelude | Array `(y, x)` from 0, `&HRRGGBB` or −1 (transparent). |
| `SetImagePixels img As Integer, pixels(,) As Integer` | prelude | Writes all pixels. Bounds must match. |
| `Polygon points() As Vec2, color As Integer` | prelude | Closed outline with the current `LineWidth`. |
| `FillPolygon points() As Vec2, color As Integer` | prelude | Filled area, non-zero rule. |
| `DrawImage img, x, y, width, height` | builtin overload | Scaled image into the rectangle. |

- Polygons take `Vec2` arrays because `Vec2` is the prelude point type (`prelude/vec.bas:2`) and mirage outlines
  arrive as `Vec2()`. Fewer than 3 points draw nothing. Camera, `SetAlpha` and `SetBlend` apply.
- `SetImagePixels` with other bounds than `(0 To h−1, 0 To w−1)` is error 5. Negative values become transparent.

### 2.4 Sound samples

`SoundSamples(sound As Integer) As Single()` (prelude) returns the 16 kHz mono samples of a recorded clip or of a
WAV sound. Any other sound (MP3, OGG, MOD, synth) is error 5. This is the same input that `Transcribe` uses.

### 2.5 Model readiness

| Name | Kind | Meaning |
|---|---|---|
| `AiWait() As Boolean` | builtin, suspends | Waits until every needed model is loaded (True) or failed. |
| `AiReady() As Boolean` | builtin | True when all needed models are loaded. |
| `AiProgress() As Double` | builtin | 0..1 over the bytes of all needed models. |
| `AiContext text As String` | builtin statement | System facts for text calls ("date: …"). "" = none. |
| `AiConfidence() As Double`, `AiReason() As String` | prelude | Of the last finished `Understand`/`Extract`. |

- The needed models follow from the program (section 4.2). Loading starts with the run.
- The first model call waits for its model. A call whose model is missing raises runtime error 92.
- The system text is absent (a null pointer to `cactus_init`) unless `AiContext` set one. The quality probe found
  the same calls with a dated text, with "" and with null (M1); only the confidence moved.

### 2.6 Jobs

Every model call has a waiting form and a `Start…` form that returns `Job(Of T)` (prelude generic class).

| Member | Meaning |
|---|---|
| `Done As Boolean` | True when finished, failed or cancelled. When pending it yields one event-loop turn. |
| `Wait()` | Waits until Done. Never raises. |
| `Result As T` | Waits, then returns the value. Raises 92, 93 or 94 for a failed or cancelled job. |
| `Success As Boolean` | After Done: a non-empty answer (a record, ≥ 1 executed call, a text, objects). |
| `Cancel()` | A queued job is removed. A running one finishes and is dropped. |

The waiting form is `Start…(…).Result`. Jobs run one at a time in start order.

### 2.7 Tool Sub and Understand

```basic
' Picks something up. Also: grab, get, pick up, nimm, schnapp dir, heb auf.
' item: the thing to pick up, in the player's words
Tool Sub Take(item As String) When "take", "grab", "pick up", "nimm", "schnapp", "heb"
    Carry item
End Sub

' Sets the ship's speed. Also: warp, speed, Geschwindigkeit.
' warp [0 To 9]: the warp factor the speaker names
Tool Sub Speed(warp As Integer) When "warp", "speed", "geschwindigkeit"
End Sub
```

- `Tool` is a contextual modifier before `Sub` at module level (`[Public|Private] Tool Sub`). A name `Tool`
  elsewhere stays a plain name.
- Parameters: String, Boolean, Byte, SByte, Short, UShort, Integer, Long, Single, Double, Enum. `Optional` with a
  default makes a parameter optional for the model. Not allowed: arrays, objects, ByRef, ParamArray, generics.
- Description: the block of `'` lines directly above the `Tool Sub` line (a blank line ends the block). A line
  `' name: text` or `' name [lo To hi]: text` whose name is a parameter becomes that parameter's description; the
  range (numeric parameters only) becomes `minimum`/`maximum` in the schema and a dispatcher check. All other lines
  form the tool description. It should list synonyms in every language the program expects (quality probe M2).
- Enum parameters list their member names; the model's value is matched to a member name ignoring case. The model
  copies enum values from words of the text. Members should be words users write; other-language words are mapped
  in the description ("Norden=north", as `m2.mjs` does).

**Trigger words.** An optional `When` list follows the parameter list (or the name when there is none): one or
more String literals separated by commas.
- `When` stays a contextual word. The parser tests it with `isWord` after the header, as `catchHeader` does for
  `Catch … When` (`parser/blocks.go:60-79`). Nothing may follow a Sub header today, so no program changes meaning.
- Literals only (no constants or expressions), 1 to 24 per Tool Sub, each 1 to 40 characters after trimming and
  not blank. A word is a plain word or phrase, never a regular expression. Violations are WB2618. `When` on a Sub
  without `Tool` is WB2619.
- Matching is case-insensitive and starts at a word start, with no end anchor, so a stem matches its forms ("hol"
  matches "hole" and "holst", and also "Holz"; the handbook says so).
- The compiler turns the words of one Tool Sub into at most two `triggers` entries beside `description`:
  - words that start with an ASCII letter, digit or `_`: `\b(w1|w2|…)`, the form that worked in `m2.mjs`;
  - all other words: `(^|[^A-Za-z0-9_])(w1|w2|…)`, because `\b` is not reliable before a non-ASCII letter.
- Inside a word: a run of white space becomes `\s+`. The characters `\ ^ $ . | ? * + ( ) [ ] { }` get a
  backslash. A non-ASCII letter with a different one-letter upper or lower case form (Go `unicode.ToUpper`,
  `ToLower`) becomes a group such as `(ä|Ä)`, because case folding is only shown for ASCII. All else is literal.
- Example: `"take", "pick up"` gives `\b(take|pick\s+up)`; `"öffne"` gives `(^|[^A-Za-z0-9_])((ö|Ö)ffne)`.
- Regex features relied on: alternation, groups, `^`, `\b`, `\s`, `+`, backslash escapes, the engine's
  case-insensitive matching (publisher guide "Triggers", `needle-python-docs`, `m2.mjs`), and one negated class
  with ASCII ranges, which is not in those examples and is checked against the real engine in stage 2 (section 13).
- Engine behaviour the handbook teaches (guide "Triggers", M2): a match narrows the turn to the tools whose triggers
  matched and requires a call, which ships even below the 0.1 confidence floor. Negated requests ("don't take it")
  are still withheld. So trigger words are verbs or phrases one tool owns, never nouns another tool needs. When
  several tools match (a compound command), the model chooses among all of them.

`Understand(text As String [, tool, tool …]) As Understanding` and `StartUnderstand(…) As Job(Of Understanding)`:
- The optional arguments name Tool Subs: the tool set of this call. Without them the set is every Tool Sub of the
  program. A program switches sets per scene by naming different tools at each call site. A set of more than
  five tools gives warning WB3206 (M3: three distinct tools 5/5 right; five with a generic `use` 1/5).
- The engine answers with `function_calls` and `suppressed_calls`. A call is withheld into `suppressed_calls` when
  a required argument is not evidenced in the text, its confidence is below 0.1, or it is doubted or negated.
- Only `function_calls` run. The generated dispatcher runs each valid call in model order, in the main program,
  when the result is decoded. A call is refused for an unknown name, a wrong JSON type, a whole-number parameter
  with a fraction or out of range, an Enum value that is no member, a missing required parameter, an unknown
  argument key or a range violation.
- `Understanding`: `Calls As List(Of ToolCall)` (the calls that ran), `Rejected As Integer` (suppressed calls plus
  refused calls), `Confidence As Double`, `Reason As String`. `ToolCall`: `Name As String`, `Arguments As String`
  (readable, `item = "lantern"`).
- `Confidence` is display information, not a filter. No threshold separates right from wrong answers (M2: right
  0.02–0.88, wrong up to 0.61). There is no threshold setting.
- Every call resets the engine's conversation first, so calls are independent. System text: section 2.5.
- Speech commands: `Understand(Transcribe(clip).Text)` (measured: same cost as the fused call).

### 2.8 Extract

`Extract(text As String, ByRef target As T) As Boolean`, `StartExtract(text As String, sample As T) As Job(Of T)`.
- T is a user `Type` whose fields are String, Boolean, whole numbers, Single, Double or Enum. Description and
  field lines follow the comment rule of 2.7, above the `Type` line. The record is one tool named after the Type,
  all fields optional, without trigger words.
- The rule is the publisher's `extract()` (`web/src/cactus_agent_text.py:369-398`) with its strict check
  `_validate_extraction` (`web/src/cactus_agent_grounding.py:31-49`):
  1. One call with only the record tool, after a reset.
  2. The candidate calls are `function_calls` when that list is not empty, else `suppressed_calls`.
  3. No candidate: no record.
  4. Only the first candidate is read.
  5. When the response's `validation.ungrounded` names any path, or `validation.negation` is set: no record. The
     publisher raises `ExtractionValidationError` here; WasBas returns False, because this is ordinary input.
  6. Otherwise each given field with a valid value replaces the field of `target` (`sample` for the job). Missing
     or invalid fields keep their value.
- `Extract` returns True when step 6 ran. Otherwise `target` is unchanged and `AiReason()` is "no record",
  "not grounded: day, time" or "negated request". `StartExtract(...).Result` is the copy, `.Success` the flag.
- An Enum field holds "a word from the text that matches one of the values". It is not a classification: the model
  does not infer a class the text does not name (M4: below the 25 % chance level even with a forcing trigger).
  Number fields are filled only when the text carries a number.
- The intended use is things literally in the text: names, numbers, amounts, dates and times as written. String
  fields keep the language of the text (M2: German input gave `"rostige Laterne"`).

### 2.9 Transcribe

`Transcribe(sound As Integer, Optional language As String = "", Optional keywords As String = "") As Transcript`,
`StartTranscribe(...) As Job(Of Transcript)`.
- `language` is "" (detect) or one of en de fr es it nl pl; anything else is error 5. `keywords` is a comma list
  passed as keyword biasing.
- The sound is a clip or a WAV sound (section 4.8), at most 120 s; else error 5. Word times are always on.
- `Transcript`: `Text`, `Language`, `Words As List(Of Word)`. `Word`: `Text`, `Start`, `End` (seconds, Double),
  `Probability`. Silence gives empty text and no words.

### 2.10 Describe

`Describe(image As Integer, Optional parts As String = "objects,text,scene", Optional language As String = "")
As Scene`, `StartDescribe(...) As Job(Of Scene)`.
- `parts` is a comma list of `objects`, `text`, `scene`; anything else is error 5. Fewer parts are faster.
- `Scene`: `Objects As List(Of SceneObject)`, `Texts As List(Of SceneText)`, `Background`, `Style` (Strings).
- `SceneObject`: `Name`, `X`, `Y`, `Width`, `Height` (Integer pixels of the original image), `Score` (Double),
  `Color` (the model's colour word), `Outline As Vec2()` (pixels). `SceneText`: `Text`, box, `Score`.
- The host scales images with a long side above 512 down (section 4.7); coordinates come back on the engine's
  0–1000 grid and are converted to pixels of the original image. Transparent pixels count as black.

### 2.11 Rules

- **Threads:** every `wb_mic`, `wb_cam` and `wb_ai` use is main-only (WB2603, `sema/threads.go:533`). When the use
  sits inside a prelude procedure, the message names the public procedure (for example `Transcribe`), not the
  hidden builtin. `ImagePixels`, `Polygon` and the other `wb_gfx`/`wb_snd` rows are main-only already.
- **Server actions:** `internal/wbapp/actions.go:117-138` rejects `wb_mic`, `wb_cam` and `wb_ai` with "the
  microphone, the camera and AI models are not available in server actions" (one message, like threads at :120).
- **QB files:** every name of this spec, `Tool` and a `When` list give WB4103 ("not supported in QB mode").
- **Names:** a user declaration shadows a builtin or prelude name of the same name (lookup order in
  `sema/symbols.go:118-142`; no diagnostic exists for it). Existing users of `Describe` keep working:
  `examples/adventure/main.bas:71` (Sub), `testdata/conformance/fn_overloads.bas:2-11`,
  `exc_virtual_rtlib.bas:22` and several class methods. No other name of this spec occurs in the gallery, the
  conformance programs or the handbook examples (`job` appears only as a variable in `45-host-data.md:14`).
  Such a program simply cannot call the AI `Describe`. See 5.1 for the inclusion rule that keeps them identical.

### 2.12 Examples

```basic
If MicRequest() Then
    Do
        Dim clip = MicUtterance()
        If clip <> 0 Then Understand(Transcribe(clip).Text, Take, Go, Look)
        DrawWave MicSamples(512)
        Flip
    Loop
End If
```

```basic
Dim job = StartDescribe(CamSnapshot(), "objects")
Do Until job.Done
    DrawImage CamImage(), 0, 0, 640, 480
    Flip
Loop
For Each o In job.Result.Objects
    Polygon o.Outline, &H00FF00
    DrawText o.X, o.Y - 16, o.Name, &HFFFFFF
Next
```

## 3 Semantics

**Determinism**
- The engine is deterministic for identical input bytes (probe: identical canonical output in Node, Chrome and
  wazero; timing keys `*_ms`, `*_tps`, `*_mb` vary and are dropped by the hosts). M3 repeated runs agreed too.
- Identical model input on every host: WAV to 16 kHz PCM (4.8) and image downscaling (4.7) are specified
  arithmetic, written twice (JS, Go) with a shared test vector. Tool JSON with triggers is a compile-time constant.
- Not deterministic: when a job finishes, which utterance boundaries the VAD finds in live audio, camera frames.

**Errors (runtime numbers after 91, `diag/runtime.go:51`)**
- 92 "AI model not available": the model is missing, declined, failed to load, or the host has no engine.
- 93 "AI request failed": the engine returned an error (detail carries its text), or the Go engine was busy.
- 94 "AI job was cancelled": `Result` of a cancelled job.
- Wrong arguments (text over 4,000 UTF-16 units, bad language, bad parts, unusable sound) are error 5 at the call.
- All are catchable with `Try`/`On Error`; `AiWait` lets programs branch before any error.

**Program end:** the engine worker is terminated, capture stops, queued jobs are dropped.

## 4 Architecture

### 4.1 Components

```
parent page (IDE, installed app, export page, portable server page)
  wasbas-run.js  createRunner ── wasbas-devices.js  mic capture, camera capture, consent bar
                               └ wasbas-models.js   catalogue mirror, model sourcing, Cache API, progress
        │ postMessage (transfer)
runner iframe (sandboxed, opaque, policy unchanged)
  core.js … mic.js (ring, VAD)  cam.js (live image)  ai.js (jobs) ── Blob Worker: cactus.js + ai-worker.js
AuraGo server
  internal/wasbas/models (catalogue, store, download)  internal/server/wasbas_models.go (API)
  internal/wasbas/cactus (wazero engine, interp.AI provider) ← internal/tools/wasbas.go, cmd/wasbas-dev
```

### 4.2 Host rows

New rows are appended from index 315 in stage order. Names and purposes:

- Stage 1, `wb_gfx`: `polygon` (blob, color, filled), `image_pixels` (img → blob), `set_image_pixels`
  (img, blob), `draw_image_rect` (img, x, y, w, h; ErrCode).
- Stage 1, `wb_snd`: `sound_samples` (snd → blob).
- Stage 1, `wb_mic`: `request` (suspends, res_i32), `state`, `off`, `record` (suspends, res_i32), `start`,
  `stop`, `utterance`, `samples` (count → blob).
- Stage 1, `wb_cam`: `request` (w, h; suspends, res_i32), `state`, `off`, `image`, `frame`, `snapshot`,
  `width`, `height`.
- Stage 2, `wb_ai`: `ready_wait` (suspends, res_i32), `ready`, `progress`, `context` (text), `complete`
  (text, tools JSON → job), `wait` (job, block; suspends), `state` (job), `result` (job → String),
  `error` (job → String), `cancel` (job), `free` (job).
- Stage 3, `wb_ai`: `transcribe` (snd, options JSON → job; Stmt), `describe` (img, options JSON → job; Stmt).

Static facts from the import list (D1):
- Any `wb_mic` import or `wb_snd.mic_level` shows the microphone button; any `wb_cam` import the camera button.
- Required models: `complete` → needle3 (Understand and Extract), `transcribe` → whistle, `describe` → mirage. The
  parent knows them from the build response, the runner and the Go provider from the module's imports.
- Codegen imports only rows that reachable code calls (`codegen/imports.go:25-46`), so a program that only
  mentions a prelude name imports nothing new.
- `wb_mic`, `wb_cam`, `wb_ai` never enter the command trace (`core.js:332` list) or the Go command log. Rows
  carrying a blob (`polygon`, `set_image_pixels`) log the element count instead of the blob in both hosts.

Hidden builtins: rows that only prelude code calls are builtins whose name starts with `__` (for example
`__GfxPolygon`, `__AiStart`). User code cannot name them (WB2001, `sema/prelude.go:117`). The reference, F1 and
manual coverage skip builtins whose name starts with `__`. All other rows are ordinary builtins.

### 4.3 Bulk data

The threads codec already turns any copyable value into a String blob and back: `__ParEncode` and `__ParDecode`
(`lower/threads.go:407-418`, layouts in `lower/codec.go:160-270`: rank, lb/len pairs, then elements; Single as
its 32-bit pattern in 2 units, Integer 2 units, Double 4 units). Prelude code in `media.bas` uses these two
intrinsics unchanged.

- Host → BASIC: the host builds the blob for `Integer(,)` (pixels) and `Single()` (samples) and returns it as a
  String result. `ImagePixels` is `__ParDecode(sample, __GfxImagePixels(img), 0)`.
- BASIC → host: `__ParEncode(points)` or `__ParEncode(pixels)` as a String argument.
- Writers and readers of these three shapes live in `core.js` (`R.blob`) and `host/blob.go`. A Go test encodes the
  same arrays with the compiled codec and compares unit by unit.
- JS builds blob strings with `String.fromCharCode` in chunks (never `TextDecoder`, which replaces lone
  surrogates). `defineImport` passes any unit sequence through (`core.js:615-632`).
- Size: a 640×480 frame is 614,400 units, under `rtlib.MaxLen` (16,777,216).

### 4.4 Device shell and where it lives

`wasbas-run.js` already is the parent of every kind: the IDE (`wasbas.js:186`), installed apps
(`wasbas-player.js:40`), single HTML and native pages (inlined as `bridge`, `wasbas-export.js:169`,
`standalone.js:18`), and the portable server page (the same export page, served by wbserver).

- New file `ui/js/desktop/apps/wasbas/wasbas-devices.js` exports `IDE.createDevices(options)`. It owns the
  microphone session (moved out of `microphone()`, `wasbas-run.js:162-250`), the camera session, the consent bar
  and the device messages. `createRunner` creates it and routes messages.
- New file `ui/js/desktop/apps/wasbas/wasbas-models.js` exports `IDE.createModelSource(options)` for models.
- Loading: the `wasbas` app script list, the `wasbas-player` entry in `ui/js/desktop/core/module-loader.js:34`,
  inlined after `bridge` in exports, and the registration test list (`ui/desktop_wasbas_registration_test.go:313`).
- Installed apps are **not** in an iframe: `menus-and-routing.js:1847-1853` renders `playInstalled` into the
  desktop window. Capture runs in the desktop document, where no Permissions-Policy limits camera or microphone
  (recon 5 §2). No `allow=` change is needed anywhere. The runner iframe keeps `allow="autoplay; gamepad"`
  (`wasbas-run.js:507`) and never gets a stream.
- Secure context: IDE and installed apps need https or localhost; single HTML works from `file://`; the portable
  server needs TLS, its https proxy or localhost. Elsewhere the request answers False.
- Native shells: the microphone works as `MicLevel` does today (`Player.java:63-74`); the camera answers
  "unavailable" (page flag `data.native`).

**Microphone capture:** one `AudioContext` and one `getUserMedia({audio})` per session feed the existing
`wb:levels` meter and a `ScriptProcessorNode` (4096 frames) whose output goes through a gain-0 node to the
destination. The parent resamples linearly to 16 kHz mono and posts 100 ms chunks. ScriptProcessor is chosen
because an AudioWorklet module needs `script-src 'self'` or `blob:`, which the export pages do not allow
(`wasbas-export.js:12-13`). One implementation then serves every kind.

**Camera capture:** `getUserMedia({video:{width:{ideal}, height:{ideal}}})` into a hidden muted `<video>`. A frame
pump uses `requestVideoFrameCallback` where present, else `requestAnimationFrame`, at most 30 frames per second,
and sends a frame only after the runner acknowledged the previous one. Each frame is
`createImageBitmap(video, {resizeWidth, resizeHeight})` fitted to the requested box.

**Consent bar:** a strip inside the runner pane with the request text and Allow/Deny buttons. Only a trusted click
on Allow (or on the toolbar button) calls `getUserMedia`. The bar answers a pending request; a stream that ends
(track `ended`, page hidden, `pagehide`, run end, toolbar click) reports `off`.

### 4.5 Parent ↔ runner protocol

Parent → runner (each carries `runId`; the runner validates as `checkMessage` does today, `runner.js:85-100`):

| Message | Content | Purpose |
|---|---|---|
| `wb:device` | kind `mic`/`cam`, state `on`/`off`/`denied`/`unavailable` | Answers a request, reports stream ends. |
| `wb:mic` | `samples` Float32Array, ≤ 4800 values (transfer) | 16 kHz audio chunks. |
| `wb:cam` | `frame` ImageBitmap ≤ 2048 per side, width, height (transfer) | One camera frame. |
| `wb:ai-engine` | `wasm` ArrayBuffer, `glue` String (exports only) | Engine bytes for the worker. |
| `wb:ai-model` | `name`, `bytes` ArrayBuffer or `error` | One model, or why it is missing. |
| `wb:ai-progress` | `loaded`, `total` bytes | Download progress for `AiProgress`. |

Runner → parent (validated in `checkIncoming`, `wasbas-run.js:98-134`):

| Message | Content | Purpose |
|---|---|---|
| `wb:device-request` | kind, width/height for `cam` | The program asks; the parent shows the consent bar. |
| `wb:device-release` | kind | `MicOff`/`CamOff`. |
| `wb:cam-ack` | — | Frame taken; the parent may send the next. |
| `wb:ai-status` | state `loading`/`ready`/`failed`, `busy` Boolean | Feeds the IDE model line. |

The parent sends `wb:ai-engine` and the model messages after `wb:run` when the imports contain `wb_ai`.
`wb:mic` and `wb:cam` are sent only while running, like `wb:levels` (`wasbas-run.js:487-489`).

### 4.6 Runner modules and the engine worker

New runtime files (on-demand entries in `core.js` `ON_DEMAND`, `core.js:399-443`; the runner page list in
`internal/server/wasbas_runner.go:35-48` does not change):

- `mic.js` (`wb_mic`): 30 s ring of 16 kHz samples, clips, `MicStart` mark, and the utterance detector: 20 ms
  frames, RMS against a self-calibrating noise floor, start after 100 ms above threshold with 200 ms pre-roll, end
  after 600 ms below, cut at 15 s, at most 4 pending utterances (oldest dropped).
- `cam.js` (`wb_cam`): the live image (4.7), frame counter, acks, snapshot.
- `ai.js` (`wb_ai`): job table (at most 64 live; a 65th start is error 7), model states, the worker, suspend
  performers for `ready_wait` and `wait`, options validation, image and PCM preparation.
- `ai-worker.js` (worker only): engine boot with `createCactus({wasmBinary})`, model loads (`_cactus_load` with a
  BigInt length), one job at a time, results with timing keys removed.

Worker script: in the runner a Blob with `importScripts(<origin>/js/vendor/wasbas/cactus.js,
<origin>/js/wasbas/runtime/ai-worker.js)`, both allowed by the runner `script-src` (probe part C, way 1). In
exports the Blob holds the two source texts from `WasBasRuntime.workerSources` (like `par.js`,
`wasbas-export.js:176-178`). The worker never fetches; all bytes arrive by transfer.

Worker messages: runner → worker `init` (wasm), `load` (name, bytes), `job` (id, kind, inputs), `cancel` (id);
worker → runner `ready`, `loaded` (name), `failed` (name, text), `done` (id, result), `error` (id, text).

- The tools JSON, triggers included, goes to `cactus_init` unchanged; an empty system text goes as a null pointer.
- The worker caches the active (system, tools) pair and calls `cactus_init` only when it changes. That costs about
  0.4 s per tool (M3: 3 tools about 2 s, 12 tools 6–7 s), so a scene change pays it once.
- Every `complete` calls `cactus_reset` first. `done` carries JSON text, which prelude code decodes with the pure
  JSON builtins, including `function_calls`, `suppressed_calls` and `validation`.
- A job whose model is still loading waits in the queue; a failed model fails it with 92.
- The worker is per run and terminated at run end, so no model is loaded twice (a second load leaks ~28 MiB).

### 4.7 Images and the live camera image

The image object (`gfx2d.js:80-84`) gains two optional fields: `bitmap` (the latest frame) and `stale`
(pixels not yet materialised).

- A frame replaces `bitmap` (the previous one is closed), sets the size, `stale` and `dirty`.
- Drawing: `sync` (`gfx2d.js:87-91`) calls a new device method `uploadBitmap(token, bitmap)` instead of `upload`
  when the image has a bitmap. Canvas2D draws it into the image canvas; WebGL calls `texImage2D` with the bitmap
  (`gfx-webgl.js:385-407` keeps its pixel mirror for context loss; the next frame restores a camera image).
- Pixels are materialised only on `GetPixel`, `SetPixel`, `ImagePixels`, `CamSnapshot`, `Describe` and
  `CreateTexture`: the bitmap is drawn into a scratch canvas read with `getImageData` (all pixels opaque).
- 3D: `create_texture` (`gfx3d.js:620-628`) makes a `THREE.CanvasTexture` over a runner canvas for the live image.
  `cam.js` redraws that canvas and sets `needsUpdate` once per new frame. Other images keep the copy path.
- Polygons: Canvas2D uses a path with the non-zero rule. WebGL triangulates by ear clipping. Self-crossing
  polygons are documented as renderer-dependent.
- Downscaling for `Describe`: an integer area-average (box) filter to fit 512 on the long side, written identically
  in JS and Go; images within the limit pass through. Then packed RGB.

### 4.8 Sound handles and 16 kHz PCM

A sound entry (`audio.js:89-93`, `{buffer}`) gains `pcm` (Float32Array, 16 kHz mono) or null.

- A clip is created from ring samples: `pcm` plus an `AudioBuffer` at 16000 Hz for playback.
- A loaded sound whose bytes are RIFF/WAVE gets `pcm` from the runtime's own parser before `decodeAudioData`
  (which detaches the buffer), and only when the module imports `wb_snd.sound_samples` or `wb_ai.transcribe`.
  The headless loader does the same with `host.assetBytes`, so Node has the same input.
- Parser: PCM 8/16/24/32-bit and float32, any channel count, any rate. Channels are averaged. 16 kHz mono 16-bit
  passes through as `sample / 32768`. Other rates use linear interpolation in double precision with one fixed
  formula, then rounding to float32. Go (`host/wav16k.go`) implements the same formula, so the model input is
  identical on every host. Other containers keep `pcm` null (error 5 for `Transcribe` and `SoundSamples`).

### 4.9 Model catalogue, store and server API

Package `internal/wasbas/models`:
- `catalog.go`: the engine pin (cactus.js, cactus.wasm: size, SHA-256) and three entries (name, repository
  `Cactus-Compute/<name>`, pinned revision, file `<name>.cact`, size, SHA-256) from
  `C:\disposable\wasbas\cactus\pins.json`. URL: `https://huggingface.co/<repo>/resolve/<revision>/<file>`.
- `store.go`: directory `<DataDir>/wasbas-models/`, files named `<name>.cact`. `Status` (missing, downloading
  with bytes, ready, failed with reason; a placed file is verified once by size and SHA-256, cached by mtime),
  `Open(name)`, `Ensure(ctx, name, progress)`. Downloads use `security.NewPublicHTTPClient`, write `.part`,
  verify, rename (the pattern of `internal/server/wasbas_export.go:74-99`). One download per model at a time.
- The JS mirror is the frozen `MODELS` table in `wasbas-models.js`; a Go test compares the two.

Server, new file `internal/server/wasbas_models.go` (desktop session, `wasbasHostAllowed`):
- `GET /api/wasbas/models` → status list plus `downloads: bool` (= `cfg.Agent.AllowNetworkRequests`).
- `POST /api/wasbas/models/download {name}` → 202, idempotent. 403 without network permission or without desktop
  write permission. The name must be a catalogue name; nothing from the request reaches a path or URL.
- `GET /api/wasbas/models/file?name=<name>` → the ready file, `application/octet-stream`, ETag = SHA-256.

### 4.10 Model sourcing in the parent

`IDE.createModelSource({mode, …})` resolves each required model and posts it:
- `host` (IDE, installed app, portable server with embedded models): status from the server; a missing model shows
  the ask in the model line once per model and session ("Download needle3, 35 MB, from huggingface.co?"); after
  Allow it POSTs the download and polls every 500 ms. Ready files are fetched from the same origin
  (`/api/wasbas/models/file` or `/wb/models/<name>`).
- `remote` (exports): a notice with a button before the first download; fetch from the pinned URL with progress.
- `embed` (exports): decode the page's base64 element natively (`Uint8Array.fromBase64`, else chunked `atob`).
- Fetched bytes are verified with `crypto.subtle.digest` and kept in the Cache API (cache `wasbas-models-v1`, key
  = SHA-256) where the origin has one. Each run posts a fresh copy (transfer detaches it).
- Failures post `wb:ai-model` with `error` (`missing`, `declined`, `offline`, `checksum`, `network`).

## 5 Compiler changes by package

| Package | Change |
|---|---|
| `ast`, `parser` | `SubDecl.Tool`, `SubDecl.Triggers` (literals with spans); `Tool` before `Sub`, `When` after it. |
| `format` | `skipMods` skips `Tool` before `Sub` (`format/layout.go:286`); the `When` list stays on the header. |
| `prelude` | New `media.bas` and `ai.bas` with their Names; messages 92–94 in `exceptions.bas:43-90`. |
| `sema` | New `sema/ai.go`: Tool Sub rules, descriptions, trigger words and patterns, tool sets. |
| `sema` | The Understand form, Extract targets, the new intrinsics, inclusion rule (5.1), WB2603 naming, WB4103. |
| `builtins` | Public builtins of 2.1–2.5, hidden `__` builtins, the `DrawImage` overload. |
| `lower` | New `lower/ai.go`: tool-set constants, dispatchers, schema constants and record decoders. |
| `host` | Rows of 4.2, `blob.go`, `wav16k.go`, image downscaling, `Media` sound paths. |
| `diag` | WB2610–WB2619, WB3205, WB3206; runtime 92–94. |
| `reference`, `manual` | Skip `__` builtins; entries for every public name, `Tool` and `When`. |

### 5.1 Details

- **Descriptions:** the lexer drops comments (`lexer/lexer.go:14-15, 115-123`), but `source.File` keeps the text
  and every declaration keeps its span. Sema reads the comment lines above the `Tool Sub` or `Type` line from the
  source text. No lexer or token change; the cost is one line scan per Tool Sub and Extract type.
- **Triggers:** `triggerPatterns(words []string) []string` in `sema/ai.go` implements the rule of 2.7, so its table
  test needs no lowering. The words of each Tool Sub are validated there (WB2618).
- **Tool JSON:** one constant per tool set, `[{name, description, parameters, triggers}]`: the name as written,
  per parameter type, `enum`, `minimum`, `maximum`, `description`, and `required` for non-Optional parameters.
  `triggers` is left out when a Tool Sub has no `When` list.
- **Understand:** sema recognises a call whose callee resolves to the prelude `Understand`/`StartUnderstand` (a
  user declaration of that name wins, 2.11). Extra arguments must name Tool Subs. Sema numbers each distinct tool
  set k, records it and gives WB3206 above five tools; the call is checked as `__AiUnderstand(text, k)`.
- **Intrinsics** (prelude-only, `sema/prelude.go:235-265` table): `__AiTools(k) As String` (tool-set JSON
  constant), `__AiDispatch(k, call As String) As Integer` (validate and run one call; 0 ran, else a refusal
  reason), `__AiSchema(sample As T) As String` (record schema for a Type), `__AiDecode(sample As T, args As
  String) As T` (copy of sample with valid fields replaced). The last two follow the `__ParDecode` pattern: typed
  by their sample, lowered per static type, errors reported at the user's site (as WB2605 is,
  `sema/prelude.go:385-400`).
- **Dispatcher:** lower generates one function per tool set. It reads the call's name and arguments with the
  `wb_data` JSON rows and calls the Sub with converted values. It runs in the main program only. Prelude code in
  `ai.bas` passes only `function_calls` to it, counts `suppressed_calls`, and applies the Extract rule of 2.8.
- **Inclusion:** `mentions` (`sema/prelude.go:137-147`) ignores a prelude Name that a user file declares itself.
  The gallery's `adventure` and the conformance programs with `Describe` then compile byte-identically.
  `TestIRGoldens` and the gallery prove it.
- **IR image:** no new op, no exported IR field; rows are appended. The format stays (`ir/image.go:14`).

## 6 Go interpreter and wazero

- `interp.Options.AI` is a new interface (nil = no engine): `Available(model) bool`,
  `Complete(ctx, system, tools, text)`, `Transcribe(ctx, pcm, options)`, `Describe(ctx, rgb, w, h, options)`,
  `Close()`. `Complete` passes an empty system text as null.
- New `interp/devices.go`: `wb_mic`/`wb_cam` stand-ins (request False, record 0, black 640×480 live image,
  snapshot copies it). New `interp/ai.go`: jobs finish synchronously at start; `ready_wait` answers whether the
  provider has every required model; nil provider → 92 on the first call.
- Pixels: `ImagePixels`/`SetImagePixels`/`CamSnapshot` work on `mediaImage.pix` (`host/media.go:30-36`),
  pixel-exact. `Polygon` and the scaled `DrawImage` validate and log only, as `Triangle` does.
- Sounds: `Media` keeps the asset path per sound; `SoundSamples` and `Transcribe` read and parse the WAV.
- Package `internal/wasbas/cactus` (wazero v1.12.0, already a direct dependency, `internal/forma/wasm.go`):
  compiler engine, `CoreFeaturesV2`, module `a` with the 16 imports as inert stubs (probe-wazero table), memory
  limit 8,192 pages (512 MiB), `WithCloseOnContextDone`. A process-wide compilation cache. `Provider` implements
  `interp.AI`: it starts the engine on the first call, loads only the required models from the store, closes at
  run end. A process-wide slot admits one engine; a run waits at most 10 s, then its calls fail with 93 "busy".
- The engine bytes come from `ui/js/vendor/wasbas/cactus.wasm` through `webassets.Namespace("ui")` (the pattern
  of `internal/server/server_routes_ui.go:56`), verified against the catalogue pin. One copy serves both.
- **Time:** AI calls do not count against `Options.Timeout`. The interpreter moves its deadline
  (`interp/interp.go:178, 259`) forward by the time spent in each AI call. Engine time has its own budget
  `Options.AIBudget` (default 120 s per run, 60 s per call), enforced by the call context; engine start, loads and
  `cactus_init` count toward it. Each AI row costs one step, like any host call. `VirtualMs` does not move.
- **Wiring:** `service.RunOptions.AI` passes through (`service/run.go:32-61`). `internal/tools/wasbas.go:321`
  sets a provider when the store holds at least one ready model. `cmd/wasbas-dev` gets `--models DIR` and
  `--engine FILE` (default `ui/js/vendor/wasbas/cactus.wasm`). The interpreter never downloads.
- Server actions (`internal/wbapp`) and thread instances never get a provider.

## 7 Exports

| Kind | Models | Camera | Notes |
|---|---|---|---|
| Single HTML | `embed` or `remote` | yes | Remote uses the Cache API only where the origin has one. |
| Native shell | `embed` | no | Whole page ≤ 128 MiB (`wbapp.MaxPage`, `wasbas_native.go:23`). |
| ZIP (portable server) | `embed` or `remote` | yes | Embedded models are pack entries at `/wb/models/<name>`. |
| Install in AuraGo | `host` | yes | Served by the AuraGo model store; nothing copied. |

- Page payload: `models: [{name, size, sha256, mode}]`; `mode` is `embed`, `remote` or `host`. The ZIP's embed
  choice becomes `host` in the page because the portable server serves the files.
- Engine: every AI export embeds `cactus.wasm` base64 in `<script type="application/octet-stream"
  id="wb-engine">`, and the glue and `ai-worker.js` texts in `workerSources`.
- Embedded models: one inert `<script type="application/octet-stream" id="wb-model-<name>">` per model, outside
  the JSON payload, so `JSON.parse` of the payload stays small.
- Budgets: models do not count toward the 16/64 MiB asset limits (`wasbas-export.js:230`). The export dialog shows
  the total. Native refuses a page over 128 MiB with `wasbas.export.limit`. `wbapp` accepts up to three model
  entries in a pack (catalogue names, SHA-256 equal to the pin, checked by `LoadPackage`,
  `internal/wbapp/package.go:128-178`); `MaxArchive` grows by the catalogue total (152 → 232 MiB).
- Policy: AI builds add `worker-src blob:` (`policyFor(threads || ai)`, `wasbas-export.js:15`). Remote builds add
  `https://huggingface.co https://*.hf.co` to `connect-src` in the meta policy (the ZIP's meta too; the wbserver
  header already allows `https:`, `internal/wbserver/server.go:89`). Microphone and camera need no policy change.
- The exporter (embed) fetches the model bytes from `/api/wasbas/models/file` and verifies them; a missing model
  offers the same ask and download as the IDE.
- `internal/wbserver`: route `GET /wb/models/<name>` (catalogue names only, same session as the page).
- `wasbas-export.js` family flags: `wb_mic` → `mic.js`, `wb_cam` → `cam.js`, `wb_ai` → `ai.js` plus the
  engine, worker sources and the model section; new toolbar button `cam` beside `mic` (hidden, as `mic` is at
  `wasbas-export.js:203`); new labels in `RUN_LABELS`/`TOOL_LABELS`.

## 8 Diagnostics and runtime errors

| Code | Template |
|---|---|
| WB2610 | 'Tool' must come before a module-level Sub |
| WB2611 | Tool Sub '{name}': parameter '{param}' cannot be '{type}'; use String, Boolean, a number or an Enum |
| WB2612 | '{name}' is not a Tool Sub |
| WB2613 | Understand needs a Tool Sub, but the program declares none |
| WB2614 | Extract needs a variable of a Type whose fields are String, Boolean, numbers or Enum values |
| WB2615 | Tool description of '{param}': a range needs a number parameter and lower ≤ upper |
| WB2616 | Two Tool Subs are named '{name}' |
| WB2617 | '{name}' needs a Tool Sub name here, not an expression |
| WB2618 | Trigger word {n}: use a String literal of 1 to 40 characters; at most 24 words per Tool Sub |
| WB2619 | 'When' trigger words need a Tool Sub |
| WB3205 | Tool Sub '{name}' has no description; write a comment line above it (warning) |
| WB3206 | Understand gets {n} tools; more than 5 lowers accuracy, pass the tools of this situation (warning) |

- All codes below WB3000 are errors from sema, so the live checker shows them. WB2610/2611/2615/2616/3205 sit at
  the declaration; WB2618/2619 at the word or at `When`; WB2612/2613/2617/3206 at the Understand argument or word;
  WB2614 at the Extract target (user site).
- Runtime: 92 "AI model not available", 93 "AI request failed", 94 "AI job was cancelled". They go into
  `diag/runtime.go`, `interp/interp.go:87`, the `core.js` table, `prelude/exceptions.bas` and
  `manual/manualdata/manualdata.go`. TestRuntimeMessages keeps them equal. Never renumber.
- Texts in the 16 locale files `ui/lang/wasbas/*.json` (`ui/desktop_wasbas_i18n_test.go`).

## 9 IDE

- **Camera button** beside the microphone button (`wasbas.js:251`), states off/pending/on like `data-mic`
  (`wasbas-run.js:164-169`). Same button in the installed player (`wasbas-player.js:11`) and in exports.
- **Consent bar** in the runner pane (4.4), keyboard reachable, focus returns to the runner after the answer.
- **Model line** in the status bar, built like the thread indicator (`wasbas-run.js:927-961`,
  `createModelStatus`): ask with size and Download/Not now; "Loading AI models … 45 %"; "AI ready"; "AI working"
  while a job runs; failed with the reason (no network: "place `<name>.cact` in the data directory under
  `wasbas-models`"). Fed by `wb:ai-status` and the model source.
- Exports show the model line in `#notice` (`standalone.js:9`); the remote notice has its own button.
- New locale keys (all 16 files): `wasbas.toolbar.cam`, `cam_off`, `cam_on`, `cam_pending`; `wasbas.run.cam_failed`;
  `wasbas.consent.mic`, `cam`, `allow`, `deny`; `wasbas.models.ask`, `download`, `not_now`, `progress`, `ready`,
  `working`, `failed`, `offline`, `remote_notice`; `wasbas.export.models`, `models_embed`, `models_remote`,
  `models_host`, `models_size`.
- `internal/server/wasbas_generate.go:184-194`: `wb_mic` and `wb_cam` join the review list.

## 10 Security

- **Capture** only in the parent, only after a trusted click; the runner never gets a stream, a device list or a
  permission API. Nothing leaves the device: samples and frames go only into the sandboxed runner.
- **Model output is data:** only Tool Subs can run, only from `function_calls`, through the generated dispatcher
  with typed, range- and Enum-checked arguments. Suppressed calls never run. Model text reaches programs only as
  String values. Tool sets and trigger patterns are compile-time constants; a program cannot build them at run time.
- **Trigger patterns** are built only by the compiler from escaped literals, so a program cannot inject a regular
  expression; their length is bounded (24 words of 40 characters).
- **Engine isolation:** the third-party wasm runs only inside the runner's Blob Worker (no DOM, no storage, no
  network under `connect-src blob: data:`) and inside wazero with inert imports (no file, network or environment).
  Memory is capped at 512 MiB in Go.
- **Server:** fixed catalogue names, never a path from the request; fixed HTTPS URLs with pinned revisions; the
  public HTTP client; SHA-256 before rename; downloads only with `AllowNetworkRequests` and desktop write rights.
- **Exports:** remote mode widens `connect-src` only to the two Hugging Face hosts; the srcdoc runner inherits the
  page policy, so it could reach those hosts too, which grants nothing beyond public model files.
- **Privacy:** prompts, transcripts, results and device data never enter command logs or server logs.

## 11 Limits

| Limit | Value |
|---|---|
| Microphone ring, `MicRecord`, `MicStop` clip | 30 s at 16 kHz |
| Utterance | 15 s, 4 pending |
| `MicSamples` count | 1..16000 |
| Camera box | 16..1280 × 16..960, ≤ 30 frames/s |
| Text input of Understand and Extract | 4,000 UTF-16 units |
| Tools per Understand call | 5 recommended (WB3206 above) |
| Trigger words | 24 per Tool Sub, 40 characters each |
| `Transcribe` input | 120 s |
| `Describe` input to the engine | long side ≤ 512 px |
| Live jobs | 64 |
| Engine output buffers | 64 KiB text, 256 KiB transcribe and describe |
| Go engine | 1 per server, 512 MiB, 120 s per run, 60 s per call |

- No live transcription: streaming falls behind real time after about 7 s (probe). Utterances after a pause.
- Microphone and camera need https or localhost in browsers. Camera in native shells: not available.
- The engine needs WebAssembly SIMD (no scalar build); a browser without SIMD reports models as failed.
- Browser memory: 144 MiB after loading all three models, about 250 MiB after the first vision call.
- JPEG pixels may differ between Go and browsers, as with `GetPixel` today; conformance uses PNG.

**Measured quality of needle3** (quality probe; wall times are noisy, compare only within one table):
- Adventure parser, five tools, 20 sentences: plain descriptions 55 % good in English, 25 % in German. With
  synonym descriptions and triggers: 90 % English, 70 % German (M2). Remaining misses: compounds such as
  "nimm X und geh Y", "benutze X an Y", "gehe nach oben". Hence trigger words (2.7) and fallbacks in demos.
- Tool count: three distinct tools 5/5 right; five, eight and twelve tools with a generic `use` 1/5, 1/5, 2/5
  (M3). Init about 0.4 s per tool; a query 0.66–0.98 s.
- Confidence: right answers 0.02–0.88, wrong ones up to 0.61; only ≥ 0.5 is clean, and it keeps 5 of 26 right
  answers (M2). Confidence is shown, never used as a filter.
- German tool names do not help (30 % against 25 %); German string arguments stay German, so programs match
  nouns in both languages themselves (M2).
- Classification by meaning is below chance: ticket category 0/16 plain and 4/16 with a forcing trigger, mood
  3/12, against 25 % chance (M4). Not offered; Enum fields are word matches (2.8).
- **Not in v1: `Embed` and `Similarity`.** `cactus_embed` is a tool-retrieval head, not a sentence embedding.
  Language and style dominate: same-theme nearest neighbour 42 % (chance 15 %), German search precision 22 %,
  within/between-theme distance ratio 0.98 (M5). A meaning map would show no clusters. The bulk float transfer is
  therefore only needed for samples and pixels.

## 12 Stages

**Stage 1 — microphone, camera, pixels, polygons.** Rows of stage 1, `media.bas`, builtins, `mic.js`, `cam.js`,
gfx2d/WebGL/gfx3d changes, WAV parser (JS, Go), `wasbas-devices.js`, consent bar, buttons, exports of mic/cam
programs, Go stand-ins, reference entries, F1, locale keys, demo 49 Hall of Mirrors.
Shippable: any program can record, use the camera, read and write pixels, draw polygons, in the IDE and exports.
Exit: conformance pixel/polygon/samples cases on every level and in Node; Chrome smoke with fake devices passes;
Hall of Mirrors passes the screenshot review.

**Stage 2 — engine, model store, jobs, text surface.** Vendored engine, `models` package, server API,
`wasbas-models.js` (`host` mode), model line, `ai.js`, `ai-worker.js`, rows of stage 2, `ai.bas`, Tool Sub with
trigger words, Understand, Extract, readiness, scripted engine, `scripts/wasbas/ai-reference.mjs`, demos 50 Text
Adventure with AI parser and 51 Inbox Sorter with typed lines (51 pending user confirmation). The export dialog
refuses AI programs with a message until stage 4.
Shippable: AI text features in the IDE. Exit: dispatcher/decoder cases pass everywhere; real needle3 answers Q1 in
the IDE; the trigger check of section 13 passes in Node; the model line shows ask, progress, ready and failed.

**Stage 3 — speech and vision.** Rows of stage 3, Transcribe, Describe, image downscaling (JS, Go), demos
52 Subtitle Studio, 53 Lens, 54 Command Bridge, and the spoken-line button of 51. Shippable: all AI functions in
the IDE. Exit: whistle on `en5.wav` and mirage on the synthetic picture give the probe's canonical output in the IDE.

**Stage 4 — exports, Go engine, handbook, close-out.** Export modes and the pack format, wbserver route,
installed apps, `internal/wasbas/cactus`, wiring, the opt-in real-model test, handbook chapters, documentation.
Exit: one export per mode runs; the opt-in test matches Node; the handbook rebuild and its tests pass.

Reference entries, F1 topics and locale texts land with the stage that adds the name, because manual coverage is
"complete" (`manual/run.go:359-398`) and the i18n test requires all 16 files.

## 13 Tests (lean)

**Go**
- `host_test` row count and the stage's last row index; `js_sync_test` pairs for `mic.js`, `cam.js`, `ai.js`.
- One parse golden for `Tool Sub … When`; one sema case file for WB2610–WB2619, WB3205, WB3206 and WB4103.
- `triggerPatterns` table test: phrase, stem, regex characters, `ö`, `ß`, `€`. One golden of a tool-set JSON
  constant with ranges, an Enum and triggers.
- `host/blob_test.go` against the codec; `host/wav16k_test.go` and the downscaler with shared vectors (also run in
  Node).
- `models` catalogue ↔ JS mirror sync; store verify/rename with a local test server; API handlers.
- wbapp: pack with a model entry, rejection of a wrong hash; the server-action message.

**Conformance** (Go L0, L1, L2 chaos, L2 release, Node):
- `media_pixels`, `media_polygon`, `media_samples` (WAV sidecar), `ai_unavailable` (error 92 path, AiWait False),
  `ai_understand`, `ai_extract`, `ai_transcribe`, `ai_describe`.
- `ai_understand` covers a run call, a refused call and a suppressed call (counted, not run). `ai_extract` covers
  the four branches of 2.8: from `function_calls`, from `suppressed_calls`, ungrounded, negated.
- Test-only entry: a sidecar `NAME.ai.json` holds canned engine answers in call order. The Go harness passes a
  scripted `interp.AI`; the Node host passes the same answers to `ai.js` (`aiScript`). Dispatcher, decoders,
  rejects and coordinates are thus driven by literal JSON without a model.

**Real models** (opt-in, `WASBAS_AI_MODELS=<dir>`):
- `scripts/wasbas/ai-reference.mjs` (Node, same glue) runs Q1, `en5.wav`, the synthetic picture and the trigger
  check: a tool with `When "öffne", "open"` must get a call for "Öffne die Tür", and the A+ set of `m2.mjs` must
  give `take` for "pick up the rusty lantern", with a null system text. If the negated class fails, the builder
  uses `(^|\s)` for non-ASCII words instead; the table test follows.
- One Go test in `internal/wasbas/cactus` runs the same inputs under wazero and compares the canonical JSON.

**JS / browser**
- Node units: `mic.js` ring and utterance detector on synthetic audio; `cam.js` live image; `ai.js` with a fake
  worker.
- One Chrome smoke (`AURAGO_RUN_BROWSER_SMOKE=1`) with `--use-fake-device-for-media-stream`: consent bar,
  `MicRecord`, `CamImage` drawn, `ImagePixels`.
- Vendor: `npm run check:wasbas-vendor` covers `cactus.js` and `cactus.wasm` pins.
- One export test per mode at the packaging boundary, with a small dummy catalogue entry injected by the test.
- No property, stress or fuzz suites.

## 14 Documentation and demos

**Documentation**
- Handbook chapters (advanced part, after `51-threads`): `52-microphone-camera.md` (consent, clips, utterances,
  samples, live image, pixels, polygons) and `53-ai-models.md`. Examples that need a model or a device are
  `no-run`; the "not available" paths run.
- `53-ai-models.md` teaches: models and loading; jobs; Tool Sub with descriptions that list synonyms and with
  trigger words; few, distinct tools per situation and switching sets per scene; Understand with `Calls` and
  `Rejected`, and why `Confidence` is not a filter; Extract for things literally in the text, Enum fields as word
  matches and no classification by meaning; Transcribe; Describe; the measured limits of section 11; privacy.
- Reference entries for every public name, the classes and their members, `Tool` and `When`; F1 topics in
  `reference/topics_lang.go`; `documentation/wasbas.md` (rows, protocol, export modes, CLI flags);
  `internal/wasbas/AGENTS.md` (rows from 315, the three modules, prelude files, demos 49–54, the inclusion rule);
  `scripts/AGENTS.md` (vendor build). Rebuild with `npm run build:wasbas-manual`.

**Demos** (orders 49–54, new IDE category "AI & devices", new tags `ai` and `devices`)
- 49 `mirrors` Hall of Mirrors (stage 1), 52 `subtitles` Subtitle Studio and 53 `lens` Lens (stage 3): unchanged.
- 50 `aiadventure` Text Adventure with AI parser (stage 2): each scene passes its own set of three or four Tool
  Subs (for example Go, Take, Look in the hall; Talk, Give, Go in the tavern) with synonym descriptions and
  English and German trigger words. Item names exist in both languages and the demo matches them itself. A small
  classic verb table (n, s, e, w, take, look, inventory, geh, nimm, schau) parses exact commands first and handles
  any sentence the model leaves without a call, so standard commands always work. Confidence is a small meter.
- 51 `inboxsorter` Inbox Sorter (stage 2, spoken lines stage 3; **pending user confirmation**, replaces Note
  Galaxy): free lines, typed or spoken, become cards that fly into three columns with totals. `Understand` with the
  record-like Tool Subs `Appointment(what, day, time, person)`, `Shopping(item, quantity, unit)` and
  `Expense(amount, what)` and trigger words ("meet", "Termin", "buy", "kaufen", "paid", "bezahlt", "€") makes the
  card. A follow-up line on a selected card ("at 4 pm with Ben") runs `Extract(line, card)`, which keeps the
  fields the line does not name. Values are copied from the text; a day stays as written ("Friday").
- 54 `cmdbridge` Command Bridge (stage 3): at most four distinct Tool Subs with trigger words and literal
  arguments: `Course(heading [0 To 359])`, `Speed(warp [0 To 9])`, `Shields(percent [0 To 100])`,
  `Hail(ship As String)`. Spoken (MicUtterance, Transcribe, Understand) or typed.
- Each `expect.out` covers the path without device and model, so the normal test run needs no model files.
  Fallbacks: typed input with the verb table, bundled photos, bundled clips with hand-written word timings.
- Gallery packaging (`examples/examples.go:67-74`, `wasbas-project.js:25-31`): add `png` and `jpg` to the asset
  pattern and raise the per-demo total from 1 MiB to 2 MiB; 512 KiB per file and 32 files stay.
- Media are produced later: small local PNG/JPEG/WAV files (WAV 16 kHz mono 16-bit) under a free licence (CC0 or
  CC BY). Sources and licences go into a `' Media:` comment block at the top of each `main.bas` and into the
  gallery list in `documentation/wasbas.md`. Then `go generate ./internal/wasbas/examples`.
- Gallery bookkeeping as for raycores: `examples_test.go` IDs and count 54, `wasbas-examples.js`,
  `wasbas_app_browser_test.go`, `internal/wasbas/AGENTS.md`, screenshot review per demo.

## 15 Risks and open points

- **Not verified:** Firefox and WebKit (ScriptProcessor timing, `requestVideoFrameCallback`, ImageBitmap transfer
  into a sandboxed iframe, `Uint8Array.fromBase64`); WKWebView, WebKitGTK and Android WebView for the engine
  worker; whether `sections:["scene"]` is accepted by mirage (if not, `scene` in `parts` sends the default
  sections); Hugging Face CORS from a `file://` page; the negated class and `(ö|Ö)` groups in the engine's regex
  dialect (stage 2 trigger check, fallback in section 13).
- **Model quality (measured, section 11):** even with triggers about 1 in 10 English and 3 in 10 German adventure
  sentences go wrong; nonsense can yield a suppressed junk call; OCR splits words; misheard speech gives suppressed
  calls; detections on screenshots are weak. Every demo keeps a path that works without the model's answer.
- **Trigger misuse:** a noun as trigger word forces its tool for every sentence that names the thing. The handbook
  and the demo code show verbs only; there is no compile-time check beyond WB3206.
- **Inbox Sorter** depends on the user's confirmation; if declined, order 51 gets the user's choice with the same
  stage and the same `Understand`/`Extract` coverage.
- **Pixel effects at 640×480** cost about one blob of 1.2 MB per direction per frame; Hall of Mirrors requests
  320×240. Measure in stage 1.
- **ScriptProcessorNode** is deprecated but shipped everywhere; it runs on the parent's main thread.
- **Scene changes** pay `cactus_init` again (about 0.4 s per tool); a program alternating large sets per sentence
  pays it every time. The handbook advises one small set per scene.
- **Memory** on small devices: 250 MiB+ in the worker plus the parent's copies during transfer.
- **wazero memory and CPU** on the server: one engine at a time; a long agent run can hold it for 120 s.

## Deviations from the brief

- **D2** — Bulk data crosses as String blobs in the threads codec format through the unchanged
  `__ParEncode`/`__ParDecode` intrinsics. Reason: the threads prelude uses no linear-memory stream; the IR has no
  memory ops and the codec works on strings (`lower/threads.go:407-418`, threads spec §16).
- **D3** — Two parent files, `wasbas-devices.js` (capture, consent, protocol) and `wasbas-models.js` (model
  sourcing), both driven by `createRunner`. Installed apps are not in an iframe (`menus-and-routing.js:1847-1853`),
  so no `allow=` change is needed anywhere.
- **D5** — ScriptProcessorNode, because an AudioWorklet needs a script source that export policies forbid.
- **D7** — `CamRequest` takes an optional size box; `CamList`/`CamSelect` are dropped (switching devices would open
  a device without a click). `FreeImage(CamImage())` is error 5. `CreateTexture` of the live image is live.
- **D8** — Function forms `ImagePixels(img) As Integer(,)` and `MicSamples(count) As Single()` (a decode allocates
  anyway); polygons take `Vec2()`; scaled drawing is a 5-argument `DrawImage` overload. `SoundSamples` added
  (new `wb_snd` row) so clips and WAV files can be drawn.
- **D9** — Go reads `cactus.wasm` through `webassets.Namespace("ui")`; the UI is not embedded in the binary.
- **D11** — `Job(Of T)` also has `Wait()` and `Success`.
- **D13** — Comments are read from the source text by line (no lexer change). Parameter descriptions use
  `' name [lo To hi]: text` lines in the same block; ranges become schema bounds.
- **D14** — `.Calls` is a `List(Of ToolCall)` of the calls that ran.
- **D15** — `Extract` is a prelude generic with two intrinsics; `StartExtract` returns `Job(Of T)`.
- **D19** — Plain names kept; added rule: a prelude name a user file declares does not include its prelude module,
  so programs with their own `Describe` compile byte-identically.
- **D20** — Engine time is excluded from `Timeout` and has its own budget (120 s per run, 60 s per call); a busy
  server engine gives error 93 after 10 s; wasm memory capped at 512 MiB.
- **D21** — Native shells: `embed` only. ZIP embed stores models as pack entries served by wbserver (page mode
  `host`); `MaxArchive` grows to 232 MiB. Installed apps: `host` only.
- **D23** — Two warning codes outside the WB26xx block: WB3205 (missing description), WB3206 (more than 5 tools).
- **D25** — The test-only entry is a scripted engine fed from a `NAME.ai.json` sidecar, not a language feature.
- **D26** — Gallery assets add `png` and `jpg`; the per-demo total rises to 2 MiB.
- **D6** — Clarified: "anything else" means other WAV encodings; non-WAV sounds have no PCM and give error 5.
- **A-D13** — `When` kept (contextual, like `Catch … When`); words become escaped `\b(…)` triggers; WB2618/2619.
- **A-D14** — Only `function_calls` run; `Rejected` adds suppressed calls; null system; my `AiThreshold` removed.
- **A-D14** — Added warning WB3206 for more than five tools per Understand call (measured collapse, M3).
- **A-D15** — Extract: `function_calls`, else `suppressed_calls`, first call; ungrounded or negated gives False.
- **A-D16** — `Embed`, `StartEmbed`, `Similarity`, the `wb_ai.embed` row and vector blobs removed; reason in §11.
- **A-D26** — Demo 51 is Inbox Sorter (pending user confirmation); demos 50 and 54 as in the addendum.
- **A-D26** — Inbox Sorter's typed lines land in stage 2, its spoken-line button with the speech rows in stage 3.
