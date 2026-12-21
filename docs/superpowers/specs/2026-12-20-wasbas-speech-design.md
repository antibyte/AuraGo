# WasBas speech module (Phonon) — design

Paths are relative to the repository root. Packages named without a folder are below `internal/wasbas/`. File:line
references were checked on 2026-12-20. Probe numbers come from `C:\disposable\wasbas\phonon\REPORT.md` ("probe").
Upstream source facts were read from `gradium-ai/xn-ptts` at tag `v0.10.0` (revision `c654722`, cargo checkout).
The approved user-facing design and decisions D0 to D19 are in the coordinator brief
(`C:\disposable\wasbas\phonon-coord\DESIGN-BRIEF.md`). Changes are listed at the end.

## 1 Summary

WasBas gets on-device text-to-speech with AuraGo's bundled Phonon model (`gradium/phonon-40m-multilingual`, q8
GGUF, en/fr/de/es/pt). A Rust crate of our own, `tools/wasbas-speech/`, builds a raw-ABI WebAssembly module from the
publisher's crates. Normalization, sentence splitting, tokenizing, the language model, the Mimi audio decoder, the
level envelope and the 16 kHz copy all run in that module. JavaScript only moves bytes and schedules audio. The
same module runs in a browser worker and under wazero. A program carries Phonon only when it imports `wb_tts`.
Inside AuraGo the bytes come from the installed Phonon package. Exports embed them with a licence notice.
`Speak` (browser voices) is unchanged. Speech-to-text is a parked build target with no shipped surface.

Non-goals for v1: voice cloning, speaking rate, pitch, threads, WebGPU, a second model, any download from the
Internet, a background form of `SpeechSound`.

## 2 Facts from the code that shape the design

- User names shadow builtins silently. `lookup` searches scopes, imported modules and the prelude before the
  builtins (`sema/symbols.go:118-143`). `declare` and `conflict` never look at builtins (`sema/symbols.go:41-66`).
  A program with its own `Sub Say` therefore compiles but can no longer reach a builtin `Say`, and F1 and the
  handbook then describe the wrong thing. New names must not be names that shipped programs declare.
- `TTSModel::load` always loads both the language model and Mimi (`ptts/src/tts_model.rs:253-254`). Its LM fields
  are private (`:185-192`) and `FlowLM::prompt_text_and_bos` is `pub(crate)` (`ptts/src/flow_lm.rs:346`). So a
  language-model-only instance cannot be built from the public API. A Mimi-only instance can be built:
  `MimiDecoder::load` and `decode_from_latent_step` are public (`ptts/src/mimi.rs:202`, `:280`).
- A generation can carry its own conditioner sum: `FlowLMState.conditions` overrides the loaded one
  (`flow_lm.rs:200`, `:316`), and `ptts::loader::load_conditions` is public (`loader.rs:301`). The chunk planner
  sets the frame budget from the text, not from a rate (`plan::chunks`, as used in the probe `tts.rs:57-66`).
- The registry ends with `aiImports`, last row `wb_ai.llm` at 350 (`host/registry.go:314`, `registry_ai.go:4`).
- `runner.js` has one line of room left in the 1,100-line budget (`internal/wasbas/AGENTS.md:55`). It routes
  `wb:ai-*` messages at `runner.js:96` and `:773-774`.
- `build-wasbas-vendor.mjs` rewrites `ui/js/vendor/wasbas/manifest.json` as a whole (`:261`) and pins vendored
  binaries in a block (CACTUS, `:25-32`). `check:wasbas-vendor` compares every output byte for byte (`:263-270`).
- `host.snd.pcmOf` is synchronous (`audio.js:100-103`), and `ai.js` reads it when a `Transcribe` job starts.
- The Cactus slot is per process and held from the first call until `Close` (`cactus/provider.go:36-38`).
- `phonon.Ready` also checks the native `ptts` binary (`internal/phonon/files.go:67-86`). `phonon.Root()` includes
  the native bundle ID (`files.go:22-31`). The probe read the model files from that bundle, so they work with
  `ptts` 0.10.0.
- Exports store a random storage key in every page (`wasbas-export.js:280`). Two exports are never byte-identical.

## 3 BASIC surface

All names are phase 7 builtins in category `sound`, with German doc strings. Collision check: I ran a whole-word,
case-insensitive search for `Narrat\w*` and `SpeechSound` in `builtins/`, `prelude/`, `examples/`, `testdata/`,
`documentation/wasbas-manual/en/` and `internal/server/wasbas_apps/`. The only hit is the variable `narrator` in
`examples/adventure/storyteller.bas:5`, which is not one of the chosen names. All eleven names are free.

| Name | Signature | Purpose |
|---|---|---|
| `Narrate` | `Sub Narrate(text As String, Optional voice As String = "", Optional language As String = "")` | queue speech; returns at once |
| `Narrating` | `Function Narrating() As Boolean` | speech is queued or audible |
| `NarrationLevel` | `Function NarrationLevel() As Double` | level 0 to 1 of what is heard now |
| `StopNarrating` | `Sub StopNarrating()` | stop now and clear the queue |
| `SpeechSound` | `Function SpeechSound(text As String, Optional voice As String = "", Optional language As String = "") As Integer` | synthesize into a sound handle; waits |
| `NarratorWait` | `Function NarratorWait() As Boolean` | wait for model and voices; False if not available |
| `NarratorReady` | `Function NarratorReady() As Boolean` | loaded |
| `NarratorProgress` | `Function NarratorProgress() As Double` | load progress 0 to 1 |
| `NarratorVoices` | `Function NarratorVoices() As Integer` | voices available to this run |
| `NarratorVoice` | `Function NarratorVoice(index As Integer) As String` | voice name by zero-based index, or "" |
| `NarratorLanguage` | `Function NarratorLanguage(index As Integer) As String` | its language code, or "" |

Arguments:
- `voice` can be a voice name from the run's list (case-insensitive, for example `"Nele"`). It can also be a
  language code (`"de"`), which picks the first voice of that language in the list. `""` picks the first voice of
  the list. The list is in catalogue order, so with the ten bundled voices the default is Zoey (English).
- `language` sets the text normalization and must be one of `en fr de es pt`. `""` means the voice's language.
- The text must be 1 to 2,000 characters (UTF-16 units, like `Len`).
- Temperature 0.3 and seed 4242424242424242 are fixed, so the same text, voice and engine always give the same
  audio.

Behaviour:
- `Narrate` checks the text (5), then whether speech is available (95), then the voice (96). The queue holds 16
  lines; one more gives error 7, as `wb_ai` does for 64 jobs. Playing starts with the first audio.
- The browser learns in the first moments of a run whether the model exists and which voices it has. A `Narrate`
  before then is queued and checked when the answer arrives. If the model is missing or the voice is unknown, the
  line is dropped without an error; every later call raises 95 or 96 at once. Programs that want the error for
  their first line call `NarratorWait` first. The Go interpreter knows the answer at the start and raises at once.
- `SpeechSound` waits for loading and makes the whole text. It returns a normal handle that works with
  `PlaySound`, `LoopSound`, `EmitSound`, `SoundDuration`, `SoundPlaying` and `Transcribe`. More than 120 s of audio
  gives error 5.
- A `SpeechSound` request runs before queued `Narrate` lines, but after the line that is already running.
- Without the model: `NarratorWait` and `NarratorReady` return False, progress 0, no voices, `Narrating` False,
  level 0, and `StopNarrating` does nothing. `Narrate` and `SpeechSound` raise 95, which a program can catch.

```basic
If NarratorWait() Then Narrate "Willkommen an Bord.", "Nele" Else Print "Willkommen an Bord."
Do While Narrating(): mouth = NarrationLevel(): Flip: Loop
Dim door = SpeechSound("Door open.", "Anton"): EmitSound door, hatch
```

## 4 Architecture

### 4.1 Components

| Component | Where | Role |
|---|---|---|
| Crate | `tools/wasbas-speech/` | Rust `cdylib`, raw C ABI, features `tts` (default) and `stt` |
| Modules | `ui/js/vendor/wasbas/wasbas-speech.wasm`, `wasbas-speech-relaxed.wasm` | plain SIMD; SIMD plus Relaxed SIMD |
| Notices | `ui/js/vendor/wasbas/wasbas-speech-LICENSES.txt` | model credit, CC BY-NC 4.0, voices Apache-2.0, crates |
| Build | `scripts/build-wasbas-speech.mjs` | reproducible build, `wasm-opt`, notices |
| Host rows | `host/registry_tts.go` | module `wb_tts`, appended after `wb_ai.llm` |
| Builtins | `builtins/tts.go` | the eleven names; `IsSpeech` |
| Interpreter | `interp/tts.go` | rows over the `interp.Speech` interface; nil means not available |
| wazero | `internal/wasbas/speech/` | engine pins, `CheckEngine`, the provider |
| Runtime | `ui/js/wasbas/runtime/tts.js` | rows, queue, playback, levels, worker control |
| Worker | `ui/js/wasbas/runtime/tts-worker.js` | runs the module; never fetches |
| Parent | `ui/js/desktop/apps/wasbas/wasbas-speech.js` | fetch, verify, cache and hand over bytes; export helpers |
| Server | `internal/server/wasbas_speech.go`, `internal/phonon` | status and file routes |
| Backend apps | `internal/wbapp`, `internal/wbserver` | `speech/` archive entries, route `/wb/speech/` |

Data flow in the IDE: the program imports `wb_tts`. `tts.js` sends `wb:tts-status` when it is installed. The parent
fetches the engine variant, the model files and the voices, verifies them and transfers them to the runner. `tts.js`
starts the worker. The worker loads the model and streams PCM batches with levels. `tts.js` schedules them on the
sound bus.

### 4.2 Crate and module ABI

- `Cargo.toml` follows `tools/rb338-wasm/`: `edition 2024`, licence `MIT OR Apache-2.0` (the binding it is derived
  from), `publish = false`. Release profile: `opt-level 3`, fat LTO, `codegen-units 1`, `panic abort`, `strip`.
- `Cargo.lock` is committed. `rust-toolchain.toml` pins 1.99.1, the same toolchain as rb338, with target
  `wasm32-unknown-unknown`.
- Dependencies: `ptts` and `graphon` as Git dependencies on `gradium-ai/xn-ptts` at the commit of tag `v0.10.0`,
  plus `xn = "0.2.16"`, `serde_json` and `getrandom 0.3`. No `wasm-bindgen`, no `js-sys`.
- Build flag `--cfg getrandom_backend="custom"` and one fill function, used only for hash seeds (D0).
- Exactly one import: `env.host_read(offset u32, dst ptr, len u32) -> u32`. It is the only way to load weights, so
  the GGUF never sits in linear memory (151 MB peak instead of 198 MB). The streamed reader of the probe becomes the
  normal path.
- Without the `stt` feature the module contains no speech-to-text code.

Exports (version 1; all pointers and lengths point into linear memory; text is UTF-8):

| Export | Purpose |
|---|---|
| `wb_abi_version` | returns 1 |
| `wb_alloc`, `wb_free` | buffers the host fills |
| `wb_last_error(ptr, cap)` | last error or panic text (the panic hook stores it before the trap) |
| `tts_load(part, weights_len, tok, cfg)` | part 0 loads the whole model, part 1 only Mimi and its latent scale; weights come through `host_read` |
| `tts_add_voice(bytes)` / `tts_free_voice(i)` | prompt a voice and return its index / drop its state |
| `tts_start(voice, text, lang, temperature, seed)` | normalize, split and tokenize; returns the chunk count. The language is per generation, so a language change never reloads |
| `tts_next_chunk()` | prompt the next chunk; returns its frame budget, -1 at the end, -2 on error |
| `tts_steps(n)` + `tts_pcm_len()` | up to n frames of 24 kHz PCM (1,920 samples per 80 ms frame) |
| `tts_levels()` + `tts_levels_len()` | level envelope of the last PCM, one value per 20 ms (RMS, −50 to −10 dBFS mapped to 0 to 1) |
| `tts_step_latents(n)` + `tts_latent_len()` | language-model half: latents of up to n frames (32 floats each) |
| `tts_decode_begin()` / `tts_decode(ptr, frames)` | decoder half: new Mimi state and fade-in per chunk / PCM plus levels |
| `tts_resample16(ptr, n)` | 16 kHz copy of a finished sound (fixed windowed-sinc 3:2) |
| `tts_stop`, `tts_sample_rate`, `tts_frame_len` | drop the generation; constants |

`tts_steps` is `tts_step_latents` followed by `tts_decode` inside one instance. The pipeline path therefore gives
the same bits as the one-instance path by construction. Text rules are `Rules::DEFAULT`, as in the publisher's
binding.

Pipeline mode (D2a, stage-1 gate):
- Worker A loads part 0 and posts latents through a `MessageChannel` port. Worker B loads part 1 and decodes.
  Both stages then run at the same time on two cores, without shared memory.
- Worker A still holds Mimi weights, because ptts offers no language-model-only load (section 2).
- Gate: keep the mode only if it is at least 25 % faster in Chrome and the two workers together need at most 40 %
  more memory than one. Audio must be bit-identical. Otherwise ship one worker and record the numbers in the
  crate README.
- wazero always runs one instance.

### 4.3 Build, vendoring and pins

`scripts/build-wasbas-speech.mjs` (needs Rust):
- `cargo vendor --versioned-dirs --locked`, then an offline build with `--remap-path-prefix` (the rb338 recipe),
  once with `+simd128` and once with `+simd128,+relaxed-simd`.
- `wasm-opt -O3` from the new devDependency `binaryen` (version 124 or later; 132 today).
- Writes both modules and `wasbas-speech-LICENSES.txt`. The notices are the licence files of every crate compiled
  for this target and feature set, plus the model credit, `licences/texts/CC-BY-NC-4.0.txt` and Apache-2.0 for the
  voices.
- Fails on a crate licence outside the allowlist: MIT, Apache-2.0, BSD-2/3-Clause, ISC, Zlib, Unicode-3.0.
- Prints the new pins.
- `--stt` builds the speech-to-text module into the git-ignored `tools/wasbas-speech/out/`, never into the vendor
  folder.
- `--check` rebuilds and compares with the committed files byte for byte. This is the maintainer's
  reproducibility check.

Pins (size and SHA-256 of the two modules and the notice file):
- Source: a `SPEECH` block in `scripts/build-wasbas-vendor.mjs`, beside `CACTUS`. That script copies the three
  files into `manifest.json`, so `npm run check:wasbas-vendor` checks them without Rust.
- Copies: `internal/wasbas/speech/catalog.go` (`EngineInfo`, for wazero) and the `SPEECH-BEGIN/END` block of
  `wasbas-speech.js` (page check and export check).
- `internal/wasbas/speech/mirror_test.go` keeps the Go pins, the JS block and `manifest.json` equal.
- There is no second copy of the model or voice pins. Go reads them from `internal/phonon/manifest.json`, and the
  page gets them from the server or from the export payload.

### 4.4 Host rows (`wb_tts`, appended after `wb_ai.llm`, `JSFile: "tts.js"`, phase 7)

| Row | Params → result | Marks | Builtin |
|---|---|---|---|
| `narrate` | s, s, s → i32 | ErrCode | `Narrate` |
| `narrating` | → i32 | | `Narrating` |
| `level` | → f64 | | `NarrationLevel` |
| `stop` | | | `StopNarrating` |
| `sound` | s, s, s, stmt → i32 | Suspends, Fetch `res_i32`, Stmt | `SpeechSound` |
| `ready_wait` | → i32 | Suspends, Fetch `res_i32` | `NarratorWait` |
| `ready` | → i32 | | `NarratorReady` |
| `progress` | → f64 | | `NarratorProgress` |
| `voices` | → i32 | | `NarratorVoices` |
| `voice_name` | i32 → s | | `NarratorVoice` |
| `voice_language` | i32 → s | | `NarratorLanguage` |

The `wb_tts.*` imports are the static fact "this program uses Phonon". The runner's `ON_DEMAND` table gets
`wb_tts: { runtime: ['tts.js'] }` (`core.js:618`). The exporter, the thread rule, the server-action check, the IDE
model line and the QB check all key on that module. `wb_speech` and `wb_ai` are not touched. `codegen.modules()` is
not extended, following the `wb_ai` precedent: consumers read import names.

### 4.5 Browser runtime and worker

`tts.js` (`R.modules.tts`):
- Engine choice:
  - with a parent, `Worker` and `Blob`: worker mode;
  - headless (Node): none, so model "missing";
  - no WebAssembly SIMD: reason `unsupported`.
- Starts one Blob worker per run, or two in pipeline mode, when the engine bytes arrive. In the IDE the blob body
  is `importScripts(<runtime>/tts-worker.js)`. In exports the worker text comes inline as
  `WasBasRuntime.ttsWorkerSource`. It is kept apart from `workerSources`, because `par.js` joins every value of
  that table into each thread worker.
- Keeps the queue and readiness state. Wakes `ready_wait` and `sound` awaiters. Disposes the worker and audio
  through the chained `host.parDispose`, as `ai.js:483-497` does.
- Rows the program calls while the runner is in a thread worker never reach `tts.js`: `par.js` refuses every
  non-core import there.

Protocol, runtime → worker:

| Message | Purpose |
|---|---|
| `init {wasm, part}` | instantiate from the transferred bytes |
| `model {weights, tokenizer, config}` | `tts_load`. `host_read` copies from the transferred `weights`, which is then dropped. Tokenizer and config are copied into linear memory |
| `voice {index, bytes}` | store the voice bytes. Prompting is lazy (about 0.5 s per voice, probe); the default voice is prompted after the load. At most 6 prompted voices stay; the oldest is freed |
| `speak {id, voice, lang, text, kind}` | `kind` is `stream` (Narrate) or `sound` |
| `stop {}` | drop the running generation and the worker's queue |
| `port {port}` | pipeline only: the latent channel |

Protocol, worker → runtime:

| Message | Purpose |
|---|---|
| `ready {rate, frame}` | module instantiated |
| `loaded` / `failed {reason}` | model and default voice ready / load failed |
| `chunk {id, budget}` | a chunk starts, with its frame budget |
| `pcm {id, pcm, levels, speed}` | one batch, transferred. The first batch of a chunk is 1 frame, later ones 2 frames |
| `sound {id, pcm, pcm16}` | a finished `SpeechSound` (24 kHz and 16 kHz) |
| `done {id}` | a line or sound is finished |
| `error {id, kind, text, restarted}` | `kind` is `text` (planning failed, error 5) or `engine` |

- The worker runs one generation at a time. It yields to its event loop between batches, so `stop` arrives
  without delay.
- A trap terminates the worker. The runtime starts a new one with the bytes it kept and retries the request once.
  After `MAX_ABORTS = 3`, the same constant as `ai-worker.js`, speech is unavailable for the run.
- The worker never logs text or voice names.

### 4.6 Streaming playback and levels (D6, D6a)

- Speech plays through scheduled `AudioBufferSourceNode`s. Each batch becomes a 24 kHz `AudioBuffer` that starts
  exactly at the end of the previous one, through a narration `GainNode` into the shared `bus`. The master
  compressor and `SoundLevel` therefore apply.
- This needs no new script, no worklet and no network. So it passes the runner CSP and the export POLICY. An
  `AudioWorklet` would need `addModule` from a URL, which the export policy (`script-src 'unsafe-inline'`) refuses.
- The narration voice is outside `VOICES_MAX`, and `StopNarrating` fades it out over 5 ms.

Lead rule:
- The worker reports its speed r, the seconds of audio per second of work, as a running mean over this run.
- A chunk whose frame budget is D seconds of audio starts playing once the buffered audio covers
  max(0.24 s, D × (1/r − 1) + 0.16 s), but never more than the whole chunk.
- If the scheduled audio runs dry, the gain fades out over 5 ms at the end of the last frame and playback pauses.
  It resumes with a 5 ms fade-in once the lead, computed with the new r, is buffered again.

`NarrationLevel` returns the envelope value at `ctx.currentTime` minus `ctx.outputLatency`, linearly interpolated.
It is 0 while paused or idle, so it follows what is heard, not what is generated.

Sounds: `sound` gives `s.addSound(ctx.createBuffer(1, n, 24000), pcm16)`. Node has no device and gets
`addSound(null, pcm16)`. `pcmOf` stays synchronous.

### 4.7 Parent page and model source (`wasbas-speech.js`, `wb:tts-*`)

The parent is a sibling of `wasbas-models.js` (792 lines). It starts on the runner's first `wb:tts-status`.

| Message | Direction | Purpose |
|---|---|---|
| `wb:tts-status {state, busy}` | runner → parent | `loading`, `ready` or `failed` (+ reason); drives the model line |
| `wb:tts-voices {voices, files}` | parent → runner | names, languages and voice bytes; sent first, because it is small |
| `wb:tts-engine {wasm, variant}` | parent → runner | the variant this browser runs |
| `wb:tts-model {weights, tokenizer, config}` or `{error}` | parent → runner | reasons: `missing`, `checksum`, `failed`, `unsupported` |
| `wb:tts-progress {loaded, total}` | parent → runner | bytes |

- Variant choice: `WebAssembly.validate` of a tiny module that uses one Relaxed SIMD opcode. Otherwise the plain
  module, which Safari and WebKit get.
- Every file is checked against its pinned size and SHA-256, with the pure-JS fallback of `wasbas-models.js` where
  `crypto.subtle` is missing.
- Where the origin has CacheStorage, the parent caches by SHA-256 and checks a hit again. It keeps no master copy
  in the IDE.
- An embedded export decodes base64 in 4 MiB steps and empties each element after decoding. It keeps one decoded
  master `ArrayBuffer` for restarts and transfers a `slice` per run.
- The model line of `createModelStatus` shows the name `phonon` with its existing states.
- `runner.js` keeps its budget: the `wb:ai-` prefix checks at `:96` and `:773-774` become one small prefix table
  (`wb:ai-` → `aiDev`, `wb:tts-` → `ttsDev`) with no net growth. The runner still cannot fetch, and its policy is
  unchanged. `worker-src blob:` already exists (`internal/server/wasbas_runner.go:26`).

### 4.8 Server (D7)

- `internal/phonon` gains `ModelFiles() []File` and `ModelReady(root)`, which checks the three files the module
  needs (`config.json`, `tokenizer.json`, `model.q8.gguf`) but not the native binary. It also gains `ModelPath`.
  `phonon.Ready` is unchanged.
- `GET /api/wasbas/speech` (admin only, as `/api/wasbas/models`, `wasbas_models.go:37-39`) returns state
  (`ready` or `missing`), the three files with size and SHA-256, and the installed voices (`phonon.Voices`,
  installed only, catalogue order: ID, name, language, gender, size, SHA-256, bundled).
- `GET /api/wasbas/speech/file?name=<model file>` or `?voice=<catalogue id>` serves files.
  - Model names come from the manifest only. Voice paths come from `phonon.VoicePath`.
  - The request never supplies a path. Anything else gives 404.
  - Headers: `ETag` = SHA-256, `Cache-Control: private, no-cache`, `http.ServeContent`.
- Default voices are the bundled and downloaded ones. The Cactus model store is not touched.

### 4.9 Go interpreter, wazero and agent tool (D14)

- `interp.Options.Speech` holds an `interp.Speech` interface: `Voices()`, `Synthesize(ctx, voice, lang, text)`
  returning 24 kHz and 16 kHz PCM, and `Close()`. nil means not available.
- `interp/tts.go` implements the rows:
  - `Narrate` checks the arguments and the voice but makes no audio, so `Narrating` is False and the level is 0.
    Headless runs gain nothing from hearing speech, and synthesis at about real time would slow every agent run.
  - `SpeechSound` calls the provider and creates a PCM-backed `Media` sound, so `SoundDuration` and `Transcribe`
    work.
  - `wb_tts` rows are never recorded in the command log. A later `PlaySound` is recorded like any sound.
- `internal/wasbas/speech` runs the plain module, because wazero cannot compile Relaxed SIMD (D0):
  - compiler engine with `CoreFeaturesV2`; one compiled module per process, about 3 s to compile once;
  - one instance per run, closed at the end; memory limit 4,096 pages (256 MiB);
  - `host_read` reads with `ReadAt` straight from the verified model file;
  - the Go side checks its context between step calls and stops the line there, which keeps the engine usable;
    the runtime also runs with `WithCloseOnContextDone`, so a context that ends inside one long call closes the
    module (the engine is then unusable and the next line starts a new one). `Synthesize` refuses empty text and
    text over 2,000 UTF-16 units before any call. Both came out of the stage-1 security review;
  - three aborts in a row make speech unavailable for the run.
- Its own one-slot channel, separate from Cactus: a run may use both, and a shared slot would stall that run.
- Bound: 150 s of synthesis time per run (`Options.SpeechBudget`). After that, `SpeechSound` raises 95.
- Wiring:
  - `internal/tools/wasbas.go` gets `WasBasNewSpeech(cfg)`. It returns nil unless the platform is supported,
    `phonon.ModelReady(phonon.Root())` passes and `js/vendor/wasbas/wasbas-speech.wasm` passes `CheckEngine`.
  - `no_ai` turns off speech as well.
  - `wasbas-dev run` gets `--speech DIR` (a Phonon bundle folder) and `--speech-engine FILE`.

## 5 Exports (D10)

`wasbas-export.js` derives `speech` from `wb_tts.*` imports. New code lives in `wasbas-speech.js` so that the export
file (916 lines) stays small. With `speech`, the export adds:
- `tts.js`, the worker text, both engine variants (checked against `SPEECH`), the voices chosen in the dialog,
  the notice file;
- the payload block `data.speech {mode, files, voices}` with size and SHA-256 of every file;
- `worker-src blob:` through `policyFor(threads || ai || speech)`.

| Kind | Model and voices | Engines |
|---|---|---|
| Single HTML | `<script type="application/octet-stream" id="wb-speech-…">` elements | elements |
| Native | elements | elements |
| Backend | stored archive entries `speech/<file>` and `speech/voices/<id>.safetensors`, served by `wbserver` at `/wb/speech/<name>` | elements |
| Installed AuraGo app | from `/api/wasbas/speech/file` (mode `host`) | `/js/vendor/wasbas/` |

- For backend exports, `wbapp` checks the speech entries against the Phonon manifest at pack and load, in the same
  way as `matchModels` (`internal/wbapp/package.go:142-163`). The archive's file limit
  (`package.go:220`) grows from 6 to 41: today's six entries, the three speech model files and up to 32 voices.
- The server packs from `phonon.Root()`: the page sends only the voice IDs, as it does for Cactus model names.
- Voice choice: a list in the dialog. The ten bundled voices are ticked; other installed voices can be ticked; at
  most 32.
- Programs without `wb_tts` imports get no speech file, element, payload key, credit or licence button. Their
  script list, payload and policy are the same as today. Only the random storage key differs, as it always does.

Budgets. One set is 77.4 MB (model, tokenizer, config, 10 voices) plus about 7.9 MB of engines. In base64 that is
about 108.5 MiB.
- Native: the estimate counts the set against `NATIVE_MAX` 128 MiB. Phonon alone fits with about 11 MiB of
  assets. Phonon with any Cactus model never fits. The dialog shows the existing `models_too_big` with the size,
  plus one new hint: "deselect voices, or choose Single HTML or Backend". The button stays blocked.
- Backend: the dialog checks speech, the Cactus models and the page estimate against the 232 MiB archive limit
  and blocks with the same texts. The server's 413 stays as a backstop.
- Single HTML: no new cap, so Cactus-only exports stay unchanged. The dialog shows the total.

## 6 Licence notice (D11)

- Dialog: whenever the export will contain the model, a notice reads "Phonon by Gradium, CC BY-NC 4.0,
  non-commercial use only. Model unmodified; voices Apache-2.0", with a link to the licence.
- Exported app (every kind), `standalone.js`, only when the payload has `data.speech`:
  - a short credit line in the header, or in the open details panel of a native app;
  - a `Licences` button in the nav that opens a `<dialog>` showing `data.licenses` as text.
  - This is the first reader of `data.licenses`. With speech it contains `wasbas-speech-LICENSES.txt`.
- Repository: `licences/THIRD_PARTY_LIBRARIES.md`, `THIRD_PARTY_NOTICES.md` and `UEBERSICHT.md` rows for the crate,
  its compiled crates and the model. `documentation/wasbas.md` and the handbook explain what non-commercial means
  for exported programs.

## 7 Restrictions, diagnostics, security

- Threads: `wb_tts` joins `refusedInThread` (`interp/par.go:406-412`), so a thread raises error 73. The browser
  already refuses non-core imports in thread workers (`par.js:297-300`).
- Server actions: `wbapp.safeModule` refuses `wb_tts` with "speech output is not available in server actions"
  (`internal/wbapp/actions.go:122`).
- QB files: `builtins.IsSpeech` joins the `WB4103` check (`sema/calls.go:406`), as `wb_ai` did. No new compiler
  codes.
- Install review: `wb_tts` is not added to `wasbasReviewImports` (`internal/server/wasbas_generate.go:188`).
  Speech stays on the device, unlike browser voices.
- Runtime errors (never renumbered; texts in `diag/runtime.go`, the `core.js` table and the 16
  `ui/lang/wasbas/*.json`):
  - 95 "Speech model not available" (model missing, load failed, engine stopped, no SIMD, budget used up);
  - 96 "Speech voice not available";
  - existing 5 for empty, too long or unplannable text, a bad language or a sound over 120 s;
  - existing 7 for a full queue.
- Security (D19):
  - Fixed names on the server: manifest file names and catalogue IDs only.
  - Third-party code runs only in a worker under the runner policy, or under wazero with no file system and no
    network.
  - The module's only import is `host_read`. Every pointer and length it returns is checked against the memory
    size, as `cactus` does.
  - Program text and embedded base64 are data, and the base64 alphabet cannot close an element.

## 8 Speech-to-text, parked (D15)

- The `stt` feature and `--stt` build a separate module (1.64 MB in the probe, no imports), which is not
  committed and not shipped. A README section says how to build it and that it is parked.
- No host rows, builtins, runtime file or tests beyond "it builds" in the maintainer build.
- To activate later:
  - a public Graphon or Graphlet model whose licence allows redistribution;
  - a pin and catalogue entry;
  - rows in a new module `wb_stt` or a second engine behind `Transcribe`;
  - a worker, export handling and a no-model conformance case;
  - a user decision on the BASIC surface.

## 9 Gallery demo 58 (D16)

Concept "Puppet Studio", id `puppets`, order 58, tags `sound`, `speech`:
- A lit miniature stage with two characters: a ship's captain and a parrot.
- The captain tells a short tale in German and English, then switches through French, Spanish and Portuguese
  (keys 1 to 5 or clicks on a language wheel).
- His mouth follows `NarrationLevel`, smoothed, with blinks and a head bob on loud syllables.
- Subtitles appear word by word as the level crosses syllable peaks.
- The parrot repeats key words with `SpeechSound` in a second voice, played at pitch 1.3 through `EmitSound`, so
  it flies around the listener in 3D.
- A voice picker lists `NarratorVoice` and `NarratorLanguage`. A credit line shows the Phonon licence.
- Fallback when `NarratorWait()` is False: a banner, subtitles with mouth timing from syllable counts, and
  Bfxr chirps for the parrot. `expect.out` records this path, so the test needs no model files.
- Built in stage 4 with a screenshot review.

## 10 Stages

1. **Module.** Crate, ABI, both variants, build script, notices, vendored modules, `SPEECH` pins, Go and JS
   copies, mirror test, opt-in references. Run the module in a Chrome worker early: the probe ran Node only.
   Measure the pipeline gate and the `host_read` path in the browser. Shippable: vendored files under
   `check:wasbas-vendor`; nothing visible yet.
2. **Statements, runtime, IDE.** Rows, builtins, sema/QB, interpreter no-engine path, errors 95/96, `tts.js`,
   `tts-worker.js`, runner routing, `wasbas-speech.js`, server routes, `phonon.ModelReady`, conformance case, worker
   test. Shippable: speech in the IDE.
3. **Export.** Dialog, voice list, budgets, the three embed paths, backend archive entries and `/wb/speech/`,
   installed apps, credits and licence dialog, export test. Shippable: speech in every export kind.
4. **wazero, demo, docs.** `internal/wasbas/speech` provider, agent tool, `wasbas-dev`, demo 58, handbook, F1,
   docs, final PDF. Shippable: complete.

## 11 Tests (lean; normal runs need neither the model nor Rust)

| Test | File | Proves |
|---|---|---|
| Conformance `speech_unavailable` | `testdata/conformance/speech_unavailable.bas` (Go L0, L1, L2 chaos, L2 release, Node) | defaults of all eleven names without a model; `Narrate ""` → 5; `Narrate`/`SpeechSound` → 95 caught |
| Worker protocol | `scripts/wasbas/test-tts-unit.mjs` | `tts.js` with a fake worker: queue order, `sound` priority, stop, lead and underrun pause, level timing, restart and 95 after three aborts |
| Export | `scripts/wasbas/test-speech-export-unit.mjs` | html and native assembly with and without `wb_tts`; without it, document, scripts, payload and policy equal today's |
| Export (backend) | case in `internal/wbapp/package_test.go` | pack and load with `speech/` entries; a wrong hash is refused |
| Pins | `internal/wasbas/speech/mirror_test.go` + `npm run check:wasbas-vendor` | Go, JS and manifest pins agree; files match their pins |
| Real model, Node + wazero (opt-in `WASBAS_SPEECH_DIR`) | `scripts/wasbas/speech-reference.mjs`, `internal/wasbas/speech/reference_test.go` | DE and EN PCM of the plain module bit-identical in Node and wazero; pipeline equals one instance |
| Real model, Chrome (opt-in, `AURAGO_RUN_BROWSER_SMOKE=1`) | `internal/server/wasbas_speech_browser_test.go` | IDE run: `NarratorWait` True, `Narrating` rises and falls, `SpeechSound` duration > 0; the file route answers 200 for a manifest name and 404 for others |

Existing tests are only updated: row count in `host_test`, pair `wb_tts`/`tts.js` in `js_sync_test`, the builtin
table test, `TestCoverage` and the gallery tests for 58. No property, stress, fuzz or duplicate checks.

## 12 Documentation

- Handbook: a section "On-device speech (Phonon)" in the sound chapter. A reference entry for each of the eleven
  names (coverage stays "complete"). Examples that need the model are `no-run`.
- F1 topic `speech` in `internal/wasbas/reference`. German doc strings in `builtins/tts.go`.
- `documentation/wasbas.md`: surface, limits, licence and `wasbas-dev --speech`. `documentation/phonon.md`:
  WasBas as a consumer of the model files.
- `internal/wasbas/AGENTS.md`: rows, the pin rule, `MAX_ABORTS`, the gallery count 58, the runner routing table.
- `tools/wasbas-speech/README.md`: build, pins, the gate result, STT parked.
- Licence files: section 6.

## 13 Limits

- Text 1 to 2,000 UTF-16 units per call. 16 queued lines. 120 s per sound. Five languages. Voices from the run's
  list. Go: 150 s of synthesis per run.
- No speaking rate, pitch, voice cloning or background `SpeechSound` in v1. A background form would need
  `Job(Of T)`, whose `wb_ai` rows would make the exporter treat the program as a Cactus user.
- Speed: about 1.5 to 2.2 times real time in V8 on a desktop, about real time in wazero. Weak devices pause
  between frames, at frame boundaries.
- First audio about 0.2 s plus the lead after loading. Each new voice costs about 0.5 s once.
- Memory per run: about 151 MB, plus about 5 MB per prompted voice. Pipeline mode adds a Mimi-only instance.
  Embedded exports keep a 74.5 MB master copy in the page.
- The Relaxed SIMD variant may give a different take than the plain one. Node, wazero and WebKit always use plain.
- The model is non-commercial (CC BY-NC 4.0). Exports carry the notice; the user is responsible for the use.

## 14 Open risks

- Browser worker and `host_read` are unmeasured (Node only). Stage 1 must confirm both before stage 2 starts.
- The pipeline gate may fail. Mimi f32 convolutions are about 40 % of the time. ptts has an opt-in q8 Mimi
  (`tts_model.rs:289`), but it changes audio and is not used in v1.
- Toolchain 1.99.1 differs from the probe's 1.96. Stage 1 repeats the bit-identity checks with the pinned
  toolchain.
- Hosts without the Phonon package (for example some container images) report error 95 everywhere.
- A single HTML file over 100 MB may fail to open on phones. The dialog shows the size.
- The voice-state estimate of about 5 MB is inferred from the voice file size (125 frames × 512 floats).

## Deviations from the brief

- **D2:** speaking rate is left out of v1 even though the sum can be recomputed per generation
  (`flow_lm.rs:200`, `:316`, `loader.rs:301`). The planner sets the frame budget from the text alone, so a slower
  rate can cut speech short. There is also no measured mapping from `duration_delta` to rate.
- **D2a:** the memory gate is at most +40 % instead of +20 %. Only the decoder instance can load its half.
  ptts cannot load the language model without Mimi (`tts_model.rs:253-254`, `flow_lm.rs:346`). Mimi is about
  10 M f32 parameters (≈ 42 MB, inferred from `config.json`), so +20 % cannot be reached.
- **D3:** the authoritative pins are a `SPEECH` block in `build-wasbas-vendor.mjs`. That script rewrites the whole
  `manifest.json` (`:261`), and `check:wasbas-vendor` then checks without Rust. `build-wasbas-speech.mjs --check`
  is the Rust rebuild comparison.
- **D6:** the 16 kHz copy is computed in the module at synthesis time, not on demand in JS. `pcmOf` is
  synchronous (`audio.js:100-103`), and one implementation then serves the browser and Go.
- **D9:** model bytes are not written into linear memory. With D1's `host_read` the worker serves reads from the
  transferred buffer and then drops it. Only the tokenizer, config and voices are copied in.
- **D10:** "byte-identical" means the same document, scripts, payload and policy. Every page has a random storage
  key (`wasbas-export.js:280`).
- **D14:** in Go, `Narrate` checks its arguments but makes no audio. Only `SpeechSound` runs the engine.
- **D18:** the export test has a Node half (page assembly) and a Go `wbapp` half (backend archive), because
  backend speech files go into the archive, not the page.
