# WasBas speech P1 — module, build and pins — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or
> superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Stage 1 of the WasBas speech design: build our own Phonon module and vendor it with pins, run it under wazero
and in Chrome, prove that its audio is bit-identical across Node, wazero and the two-half path, and settle the
pipeline gate with measured numbers.

**Architecture:** The Rust crate `tools/wasbas-speech` wraps the ptts crate (tag v0.10.0) in a raw C ABI. Its single
import is `env.host_read`, through which the weights are streamed. Part 0 holds the whole model; part 1 holds only
Mimi. A Node build script builds the module reproducibly in two variants (plain and relaxed SIMD), runs `wasm-opt`
on both, and writes the crate notices. `build-wasbas-vendor.mjs` pins the outputs, and a Go catalogue mirrors those
pins. A minimal wazero engine and a Node script check the audio against a committed digest file. The real runtime
worker `tts-worker.js` runs under a rod-driven Chrome harness that measures the gate.

**Tech Stack:** Rust 1.99.1 (`wasm32-unknown-unknown`, edition 2024), ptts/xn 0.2.16, binaryen 132 (`wasm-opt`),
Node 24, Go with wazero 1.12 and go-rod, headless Chrome.

---

## Spec and inputs

- Spec: `docs/superpowers/specs/2026-12-20-wasbas-speech-design.md`, sections 4.2, 4.3 and 4.5, plus section 11
  rows for stage 1. Probe: `C:\disposable\wasbas\phonon\` (`REPORT.md`, `speech\`).
- Publisher sources are cited as `ptts <file>:<line>`. They live in
  `C:\Users\Andi\.cargo\git\checkouts\xn-ptts-b144f56b5533c08b\c654722\ptts\src\`. xn 0.2.16 is cited as `xn <file>:<line>`.
- Model bundle on this machine: `C:/Users/Andi/Documents/repo/AuraGo/deploy/phonon`. This is the layout below
  `phonon.Root()`: model files at `<root>/model/<name>` (`internal/phonon/files.go:81`) and voices at
  `<root>/voices/<id>.safetensors` (`files.go:94`). Voices used: Nele `voices/2A2fFf8SkDEJ8nzx.safetensors` (de,
  `internal/phonon/manifest.json:567-573`) and Zoey `voices/NbpkqMVS3CJeq2j8.safetensors` (en, `manifest.json:39-47`).

## Rules for every task

- Run all commands from the repository root: in Git Bash, `cd /c/Users/Andi/Documents/repo/AuraGo &&` first, because
  every Bash call starts in a fresh directory.
- Model files (`*.gguf`, `*.safetensors`, `tokenizer.json`, `config.json` of the bundle) never go into a commit or
  into a tracked folder. No network except `cargo` fetching the locked crates and `npm install` of binaryen. No
  Hugging Face requests.
- No task edits an existing function, class or method. The edits to `scripts/build-wasbas-vendor.mjs` touch only
  top-level statements and data, and Task 5 still runs the impact check on that file. If an implementer finds that
  it must change a function body, it first runs
  `node .gitnexus/run.cjs impact "<symbol>" --direction upstream --repo .` and reports the risk. HIGH or CRITICAL
  stops the task and goes to the coordinator. UNKNOWN is confirmed with a scoped text search.
- Before every commit, run `node .gitnexus/run.cjs detect-changes --scope all --repo .`. Check that the files of this
  work it lists are exactly the task's files; other sessions' files are expected and are ignored.
- Commits go only through `bash /c/disposable/wasbas/cactus/tools/commit-paths.sh -m "<subject>" -- <files>`, with
  repository-relative file paths and never directories. If it reports `index.lock`, wait 10 s and retry, up to six
  times. Never delete the lock; if it stays, report to the coordinator. Nothing is pushed.
- Stop only processes you started, by process id.
- Go commands are scoped to packages. Long scripts are written to files, never passed as heredocs.

## File structure

| Path | New/changed | Purpose |
|---|---|---|
| `.gitattributes` | changed | LF for the crate, binary for the two modules |
| `tools/wasbas-speech/.gitignore` | new | `/target/`, `/out/`, `!Cargo.lock` |
| `tools/wasbas-speech/Cargo.toml`, `Cargo.lock`, `rust-toolchain.toml` | new | crate, locked graph, toolchain 1.99.1 |
| `tools/wasbas-speech/README.md` | new | ABI, build, references, gate result |
| `tools/wasbas-speech/src/lib.rs` | new | allocator, errors, panic hook, getrandom fill, `wb_abi_version` |
| `tools/wasbas-speech/src/tts.rs` | new | text to speech: parts 0 and 1, streamed weights, levels, 3:2 resampler |
| `tools/wasbas-speech/src/stt.rs` | new | copy of the probe, feature `stt` (parked) |
| `scripts/build-wasbas-speech.mjs` | new | reproducible build, `wasm-opt`, notices, `--check`, `--stt` |
| `package.json`, `package-lock.json` | changed | devDependency `binaryen` 132.0.0, two npm scripts |
| `ui/js/vendor/wasbas/wasbas-speech.wasm`, `wasbas-speech-relaxed.wasm`, `wasbas-speech-LICENSES.txt` | new | vendored outputs |
| `scripts/build-wasbas-vendor.mjs` | changed | `SPEECH` block; checks the three files, adds them to the manifest |
| `ui/js/vendor/wasbas/manifest.json`, `ui/js/vendor/wasbas/LICENSES.txt` | changed (generated) | pins, pointer section |
| `internal/wasbas/speech/catalog.go` | new | `EngineInfo`, `CheckEngine` |
| `internal/wasbas/speech/mirror_test.go` | new | Go pins against `manifest.json`; stage 2 adds the JS block |
| `internal/wasbas/AGENTS.md` | changed | pin rule for the speech files |
| `licences/THIRD_PARTY_LIBRARIES.md`, `THIRD_PARTY_NOTICES.md`, `UEBERSICHT.md` | changed | inventory rows |
| `internal/wasbas/speech/engine.go` | new | minimal wazero engine |
| `scripts/wasbas/speech-reference.mjs` | new | error smoke (always) and reference cases (opt-in) |
| `internal/wasbas/testdata/speech/reference.json` | new | SHA-256 digests of the reference sounds |
| `internal/wasbas/speech/reference_test.go` | new | wazero side of the reference (opt-in) |
| `ui/js/wasbas/runtime/tts-worker.js` | new | real speech worker, spec 4.5 protocol |
| `internal/wasbas/speech/gate_browser_test.go`, `testdata/gate.html`, `testdata/gate.js` | new | Chrome gate harness |

`licences/texts/CC-BY-NC-4.0.txt` already exists, and so does `licences/texts/Apache-2.0.txt`, so nothing is copied
from `deploy/phonon/licences/`.

## Batches

| Batch | Tasks | Needs | Parallel with |
|---|---|---|---|
| 1 Crate | 1–2 | — | — |
| 2 Build, vendored files, pins | 3–5 | 1 | — |
| 3 Licence files | 6 | 2 | 4, 5 |
| 4 wazero engine and references | 7–9 | 2 | 3 |
| 5 Worker and gate | 10–11 | 4 | 3 |

Batch 3 shares no file with batch 4 or batch 5. Batch 5 adds files to the Go package of batch 4, so it starts only
after batch 4.

---

## Batch 1 — Crate

### Task 1: Crate scaffold, toolchain check and lock file

**Files:** create `tools/wasbas-speech/.gitignore`, `Cargo.toml`, `rust-toolchain.toml`, `README.md` and
`Cargo.lock` (copied, then updated offline); modify `.gitattributes`. Task 1 has no commit of its own; Task 2 commits
the crate.

- [ ] **Step 1: Check the toolchain and target.** Run
  `rustup target list --installed --toolchain 1.99.1 && cargo +1.99.1 --version`. The output must list
  `wasm32-unknown-unknown` and print `cargo 1.99.1`. If the target or the toolchain is missing, stop and report to
  the coordinator; installing either is a download the coordinator must clear.
- [ ] **Step 2: Check that the shared files are clean.** Run `git status --short -- .gitattributes tools/wasbas-speech`.
  It must print nothing. If `.gitattributes` shows changes by another session, stop and report.
- [ ] **Step 3: Write `tools/wasbas-speech/.gitignore`.**

```gitignore
/target/
/out/
# The pinned build (cargo --locked) needs the lock file; the root .gitignore ignores *.lock.
!Cargo.lock
```

- [ ] **Step 4: Write `tools/wasbas-speech/rust-toolchain.toml`.**

```toml
[toolchain]
channel = "1.99.1"
targets = ["wasm32-unknown-unknown"]
profile = "minimal"
```

- [ ] **Step 5: Write `tools/wasbas-speech/Cargo.toml`.** The ptts dependency stays on the tag, as in the probe. The
  lock file pins the commit (`c654722920dc1e1d5f54e5a68baca2ac063c8de3`, probe `Cargo.lock:629`).

```toml
[package]
name = "aurago-wasbas-speech"
version = "0.1.0"
edition = "2024"
license = "MIT OR Apache-2.0"
publish = false
description = "WasBas speech engine: Phonon text to speech as a raw-ABI WebAssembly module"

[lib]
crate-type = ["cdylib"]
path = "src/lib.rs"

[features]
default = []
# Parked speech-to-text (Graphon); built only into tools/wasbas-speech/out/.
stt = ["dep:graphon"]

[dependencies]
ptts = { git = "https://github.com/gradium-ai/xn-ptts", tag = "v0.10.0", features = ["hf"] }
graphon = { git = "https://github.com/gradium-ai/xn-ptts", tag = "v0.10.0", features = ["audio"], optional = true }
xn = "0.2.16"
serde_json = "1"
getrandom = "0.3"

[profile.release]
opt-level = 3
lto = "fat"
codegen-units = 1
panic = "abort"
strip = true
```

- [ ] **Step 6: Copy the lock and let cargo rename the root offline.** Run
  `cp /c/disposable/wasbas/phonon/speech/Cargo.lock tools/wasbas-speech/Cargo.lock` and then
  `cargo +1.99.1 metadata --format-version 1 --offline --manifest-path tools/wasbas-speech/Cargo.toml > /dev/null`.
  It must exit 0 without network access. Then check the result:
  `grep -c '^name = ' /c/disposable/wasbas/phonon/speech/Cargo.lock tools/wasbas-speech/Cargo.lock` must print the
  same count for both files. `grep -A2 '^name = "ptts"' tools/wasbas-speech/Cargo.lock` must show `version = "0.10.0"`
  and a source ending in `#c654722920dc1e1d5f54e5a68baca2ac063c8de3`. `grep -n '"speech"' tools/wasbas-speech/Cargo.lock`
  must print nothing. If cargo wants to fetch or changes any version, stop and report.
- [ ] **Step 7: Append these lines to the end of `.gitattributes`.**

```gitattributes

# WasBas speech engine: own crate; the built modules are pinned by SHA-256.
tools/wasbas-speech/** text eol=lf
ui/js/vendor/wasbas/wasbas-speech*.wasm binary
```

- [ ] **Step 8: Write `tools/wasbas-speech/README.md`.** Task 11 appends the gate section.

````markdown
# wasbas-speech

The WasBas speech engine: Phonon text to speech (gradium-ai/xn-ptts, tag v0.10.0, crate `ptts`) as a WebAssembly
module with a raw C ABI. It runs in a browser worker of the WasBas runner (`ui/js/wasbas/runtime/tts-worker.js`) and
under wazero (`internal/wasbas/speech`). Design: section 4.2 of
`docs/superpowers/specs/2026-12-20-wasbas-speech-design.md`.

- No wasm-bindgen and no JavaScript glue. The only import is `env.host_read(offset u32, dst ptr, len u32) -> u32`.
  `tts_load` streams the GGUF weights through it, so they never sit in linear memory.
- Part 0 loads the whole model. Part 1 loads only the Mimi decoder and the latent scale, for pipeline stage B.
- Feature `stt` adds Graphon speech to text. It is parked: `--stt` builds it into `out/`, never into the vendor folder.
- Licence: MIT OR Apache-2.0, like the publisher's ptts-wasm binding it is derived from.

## Exports (ABI version 1)

Pointers and lengths point into linear memory. Text is UTF-8. Every export that can fail clears the last error first.
A null pointer or a negative result means failure when `wb_last_error` is not empty, and the normal end otherwise.

| Export | Result |
|---|---|
| `wb_abi_version()` | 1 |
| `wb_alloc(len)`, `wb_free(ptr, len)` | buffers the host fills |
| `wb_last_error(ptr, cap)` | copies the last error or panic text, returns its full length |
| `tts_load(part, weights_len, tok_ptr, tok_len, cfg_ptr, cfg_len)` | 0 or -1; the weights come through `host_read` |
| `tts_add_voice(ptr, len)` / `tts_free_voice(i)` | voice index or -1 / 0 or -1 (part 0) |
| `tts_start(voice, text_ptr, text_len, lang_ptr, lang_len, temperature, seed)` | chunk count or -1; voice < 0 means none |
| `tts_next_chunk()` | frame budget of the next chunk, -1 at the end, -2 on error |
| `tts_steps(n)` + `tts_pcm_len()` | up to n frames of 24 kHz PCM, null at the end of the chunk |
| `tts_levels()` + `tts_levels_len()` | one level per 20 ms of the last PCM (RMS, -50..-10 dBFS mapped to 0..1) |
| `tts_step_latents(n)` + `tts_latent_len()` | language-model half: up to n latents of 32 floats |
| `tts_decode_begin()` / `tts_decode(ptr, frames)` | decoder half: new Mimi state and fade-in / PCM and levels |
| `tts_resample16(ptr, n)` | 16 kHz copy of n samples; the result has `floor(2n/3)` samples |
| `tts_stop()`, `tts_sample_rate()`, `tts_frame_len()` | drop the generation; 24000; 1920 |

`tts_steps` runs the language-model step and the decoder step inside one instance. `tts_decode` decodes latents
rebuilt from their 32 floats, so part 0 + part 1 gives the same bits as `tts_steps`.
`scripts/wasbas/speech-reference.mjs` checks this.

## Build

```
npm ci
npm run build:wasbas-speech     # both modules and wasbas-speech-LICENSES.txt into ui/js/vendor/wasbas/, prints pins
npm run check:wasbas-speech     # rebuilds and compares with the committed files byte for byte
node scripts/build-wasbas-speech.mjs --stt   # parked speech-to-text module into out/
```

Requires Rust 1.99.1 with the target `wasm32-unknown-unknown`. The script vendors the locked crates into a temporary
folder and builds offline with remapped paths, so any checkout produces the same bytes. Paste the printed pins into
the `SPEECH` block of `scripts/build-wasbas-vendor.mjs` and into `internal/wasbas/speech/catalog.go`, then run
`npm run build:wasbas-vendor`.

- `wasbas-speech.wasm` (`+simd128`) gives the same bits in V8 and in wazero.
- `wasbas-speech-relaxed.wasm` (`+simd128,+relaxed-simd`) is for browsers only. It is faster in V8 and gives
  different samples.

## References

- `node scripts/wasbas/speech-reference.mjs` always smoke-tests the vendored modules without a model. With
  `WASBAS_SPEECH_DIR` set to a Phonon bundle folder (`model/`, `voices/`), it also compares the reference cases with
  `internal/wasbas/testdata/speech/reference.json`; `--write` rewrites that file.
- `go test ./internal/wasbas/speech -run SpeechReference` repeats the cases under wazero (with `WASBAS_SPEECH_DIR`).
````

### Task 2: Rust sources, developer build, commit

**Files:** create `tools/wasbas-speech/src/lib.rs`, `src/tts.rs` and `src/stt.rs`.

What the code must do. Use this list to repair a compile error without changing the intent:
- `lib.rs` exports `wb_abi_version` (always 1), `wb_alloc`, `wb_free` and `wb_last_error` (the probe's
  `last_error`, renamed). It installs a panic hook once that stores `panic: <info>` before the abort trap. `enter()`
  clears the last error at the top of every export that can fail. It defines the getrandom 0.3 custom fill (xorshift,
  used only for hash seeds).
- `tts.rs` streams the weights through `HostReader`, which implements `Read`, `Seek` and the xn `Reader` marker trait.
  There is no owned-buffer load.
- Part 0: `TTSModel::load`, exactly as the probe.
- Part 1:
  - Loads `MimiDecoder` with the gelu-filled `MimiConfig` (as `mimi_with_gelu`, which is pub(crate)).
  - Loads the quantizer output projection itself, from `mimi.quantizer.output_proj.{weight,bias}`, because
    `MimiDecoder::quantizer` is pub(crate).
  - Loads `flow_lm.emb_std` and `flow_lm.emb_mean`.
  - Its decode is `TTSModel::decode_latent` with the `DummyQuantizer` conv1d inlined.
- The language-model step is the probe's `Engine::step` without the decode. `tts_steps` decodes the latent tensor
  in-instance with `TTSModel::decode_latent`; `tts_decode` decodes latents rebuilt by `Tensor::from_vec`.
- The language is parsed per `tts_start` (`Normalize` with `Rules::DEFAULT`; `none`/`off` refused).
- Voices live in `Vec<Option<state>>`, so freed indices stay stable.
- Levels are computed per `sample_rate/50` samples. `tts_resample16` uses a fixed Blackman-windowed sinc: 7.2 kHz
  cutoff, 24 taps per side, two phases, each normalized to sum 1. The arithmetic is f64 and the output is f32.

- [ ] **Step 1: Write `tools/wasbas-speech/src/lib.rs`.**

```rust
//! WasBas speech engine: a plain C ABI around Phonon text to speech and, behind the `stt` feature, Graphon speech to
//! text. No wasm-bindgen and no JavaScript glue: all data crosses as (pointer, length) pairs in linear memory, and the
//! only import is `env.host_read`, through which `tts_load` streams the model weights.
//! Derived from the publisher's ptts-wasm binding (MIT OR Apache-2.0).

use std::cell::RefCell;
use std::sync::Once;

#[cfg(feature = "stt")]
mod stt;
mod tts;

/// ABI version of the exports; hosts refuse a module with another one.
pub const ABI_VERSION: u32 = 1;

thread_local! {
    static ERR: RefCell<String> = const { RefCell::new(String::new()) };
}

static HOOK: Once = Once::new();

pub(crate) fn set_err(msg: impl std::fmt::Display) {
    ERR.with(|e| *e.borrow_mut() = msg.to_string());
}

/// Installs the panic hook once. With panic = abort the hook stores the message before the trap, so the host can
/// still read it through `wb_last_error`.
pub(crate) fn install_panic_hook() {
    HOOK.call_once(|| std::panic::set_hook(Box::new(|info| set_err(format!("panic: {info}")))));
}

/// Entry of every export that can fail: hook installed, previous error cleared. A null or negative result with an
/// empty `wb_last_error` is then a normal end, one with a message is a failure.
pub(crate) fn enter() {
    install_panic_hook();
    ERR.with(|e| e.borrow_mut().clear());
}

#[unsafe(no_mangle)]
pub extern "C" fn wb_abi_version() -> u32 {
    ABI_VERSION
}

/// Allocates `len` bytes the host may fill; give them back with `wb_free(ptr, len)`.
#[unsafe(no_mangle)]
pub extern "C" fn wb_alloc(len: usize) -> *mut u8 {
    let mut v: Vec<u8> = Vec::with_capacity(len.max(1));
    let p = v.as_mut_ptr();
    std::mem::forget(v);
    p
}

/// # Safety
/// `ptr`/`len` must come from `wb_alloc(len)`.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn wb_free(ptr: *mut u8, len: usize) {
    if !ptr.is_null() {
        drop(unsafe { Vec::from_raw_parts(ptr, 0, len.max(1)) });
    }
}

/// Copies the last error message into `ptr[..cap]` and returns its full length in bytes (0: no error).
///
/// # Safety
/// `ptr` must be valid for `cap` bytes, or `cap` must be 0.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn wb_last_error(ptr: *mut u8, cap: usize) -> usize {
    ERR.with(|e| {
        let e = e.borrow();
        let n = e.len().min(cap);
        if n > 0 && !ptr.is_null() {
            unsafe { std::ptr::copy_nonoverlapping(e.as_ptr(), ptr, n) };
        }
        e.len()
    })
}

/// Takes back a buffer from `wb_alloc` as a Vec (zero copy); the host has filled all of it.
#[cfg(feature = "stt")]
pub(crate) unsafe fn take_buf(ptr: *mut u8, len: usize) -> Vec<u8> {
    unsafe { Vec::from_raw_parts(ptr, len, len.max(1)) }
}

pub(crate) unsafe fn view<'a>(ptr: *const u8, len: usize) -> &'a [u8] {
    if len == 0 { &[] } else { unsafe { std::slice::from_raw_parts(ptr, len) } }
}

/// Reads `n` little-endian f32 values at `ptr`, at any alignment. None when `4 * n` overflows.
pub(crate) unsafe fn read_f32s(ptr: *const u8, n: usize) -> Option<Vec<f32>> {
    let len = n.checked_mul(4)?;
    let bytes = unsafe { view(ptr, len) };
    Some(bytes.chunks_exact(4).map(|b| f32::from_le_bytes([b[0], b[1], b[2], b[3]])).collect())
}

/// getrandom 0.3 "custom" backend: hash-map seeding only. The model never asks for randomness; its noise source is
/// seeded by the caller of `tts_start`.
#[cfg(getrandom_backend = "custom")]
#[unsafe(no_mangle)]
unsafe extern "Rust" fn __getrandom_v03_custom(dest: *mut u8, len: usize) -> Result<(), getrandom::Error> {
    let mut s: u64 = 0x9E37_79B9_7F4A_7C15 ^ (len as u64);
    for i in 0..len {
        s ^= s << 13;
        s ^= s >> 7;
        s ^= s << 17;
        unsafe { *dest.add(i) = s as u8 };
    }
    Ok(())
}
```

- [ ] **Step 2: Write `tools/wasbas-speech/src/tts.rs`.**

```rust
//! Text to speech: Phonon q8 on the CPU, weights streamed through `env.host_read`.
//!
//! Part 0 holds the whole model (language model and Mimi). Part 1 holds only the Mimi decoder and the latent scale:
//! the decoding stage of the browser pipeline. Derived from the publisher's ptts-wasm binding (MIT OR Apache-2.0).
//! Line references point into ptts at tag v0.10.0 (commit c654722) and xn 0.2.16.

use std::cell::RefCell;
use std::collections::HashMap;
use std::io::{Read, Seek, SeekFrom};

use ptts::flow_lm::{FlowLMState, NormalRng, StepInput};
use ptts::loader::{load_voice_emb_from_bytes, remap_key};
use ptts::mimi::{MimiConfig, MimiDecoder, MimiDecoderState};
use ptts::plan::{self, EosPolicy};
use ptts::preprocess::{Normalize, Rules};
use ptts::tok::Tok;
use ptts::transformer::{LayerAttentionState, StreamingMHAState, StreamingTransformerState};
use ptts::tts_model::{MAX_TOKENS_PER_CHUNK, TTSConfig, TTSModel, TTSState};
use xn::nn::{Path, VB};
use xn::quantized::Q80F32;
use xn::{Backend, BackendQ, CPU, Result, Tensor, TypedTensor, Unquantized};

use crate::{enter, read_f32s, set_err, view};

type Q = Q80F32;
/// The CPU backend of Q (xn quantized/mod.rs:414-415).
type Dev = <Q as BackendQ>::B;
type RawState<B> = StreamingTransformerState<f32, B>;

const MIMI_ONLY: &str = "this instance holds only the Mimi decoder (part 1)";
/// Level values per second: one per 20 ms.
const LEVELS_PER_SECOND: usize = 50;
/// Half width of the 3:2 resampler kernel in input samples, and its cutoff in cycles per input sample (7.2 kHz at
/// 24 kHz, below the 8 kHz Nyquist frequency of the 16 kHz copy).
const RS_HALF: usize = 24;
const RS_CUTOFF: f64 = 0.3;

// ---------------------------------------------------------------- streamed weights

#[link(wasm_import_module = "env")]
unsafe extern "C" {
    /// The host copies up to `len` bytes of the weights file from `offset` to `dst` and returns the count.
    fn host_read(offset: u32, dst: *mut u8, len: u32) -> u32;
}

/// The weights file as the host serves it; the GGUF loader keeps it until the model is built.
struct HostReader {
    pos: u64,
    len: u64,
}

impl Read for HostReader {
    fn read(&mut self, buf: &mut [u8]) -> std::io::Result<usize> {
        let n = (buf.len() as u64).min(self.len.saturating_sub(self.pos)) as usize;
        if n == 0 {
            return Ok(0);
        }
        let got = unsafe { host_read(self.pos as u32, buf.as_mut_ptr(), n as u32) } as usize;
        self.pos += got.min(n) as u64;
        Ok(got.min(n))
    }
}

impl Seek for HostReader {
    fn seek(&mut self, p: SeekFrom) -> std::io::Result<u64> {
        let next = match p {
            SeekFrom::Start(o) => o as i64,
            SeekFrom::End(o) => self.len as i64 + o,
            SeekFrom::Current(o) => self.pos as i64 + o,
        };
        if next < 0 {
            return Err(std::io::Error::new(std::io::ErrorKind::InvalidInput, "seek before the start"));
        }
        self.pos = next as u64;
        Ok(self.pos)
    }
}

// xn var_builder.rs:158: the marker trait the GGUF loader needs (Seek + Read).
impl xn::nn::var_builder::Reader for HostReader {}

// ---------------------------------------------------------------- configuration and text

/// config.json as the publisher's binding reads it (its Settings::parse), without the language.
fn parse_config(config_json: &[u8]) -> Result<(TTSConfig, HashMap<String, String>)> {
    let cfg: TTSConfig = serde_json::from_slice(config_json)
        .map_err(|e| xn::Error::msg(format!("cannot parse config.json: {e}")))?;
    if !cfg.voices.is_empty() {
        xn::bail!("this checkpoint has baked-in voices, which are not supported")
    }
    let mut conditions = HashMap::new();
    // ptts tts_model.rs:133: the first table voice gives the default conditions.
    if let Some(voice) = cfg.table_voices().into_iter().next() {
        conditions.extend(voice.conditions);
    }
    Ok((cfg, conditions))
}

/// The normalization of one generation: `lang` as ptts parses it (preprocess.rs:930-938) with Rules::DEFAULT
/// (preprocess.rs:876). "none" and "off" are refused, so text is always normalized.
fn normalize_for(lang: &str) -> Result<Normalize> {
    let normalize = lang.parse::<Normalize>()?.with_rules(Rules::DEFAULT);
    if normalize == Normalize::OFF {
        xn::bail!("unsupported language {lang:?}")
    }
    Ok(normalize)
}

fn plan_chunks(
    tokenizer: &dyn ptts::Tokenizer,
    text: &str,
    normalize: Normalize,
    cfg: &TTSConfig,
) -> Result<Vec<plan::Chunk>> {
    let frame_rate = cfg.mimi.frame_rate;
    // ptts plan.rs:183 and plan.rs:273
    let chunks = plan::chunks(tokenizer, text, normalize, MAX_TOKENS_PER_CHUNK, frame_rate)?;
    Ok(plan::fit_or_error(chunks, plan::MAX_FIT_TOKENS, tokenizer, frame_rate)?)
}

// ---------------------------------------------------------------- voices (unchanged from the probe)

fn raw_len<B: Backend>(state: &RawState<B>) -> usize {
    state
        .layer_states
        .iter()
        .find_map(|layer| match layer {
            LayerAttentionState::FlowLm(mha) => Some(mha.current_end),
            _ => None,
        })
        .unwrap_or(0)
}

fn voice_from_kv_cache<B: Backend>(
    tensors: &HashMap<String, TypedTensor<B>>,
    cfg: &TTSConfig,
) -> Result<RawState<B>> {
    let num_layers = cfg.flow_lm.num_layers;
    let mut layer_states = Vec::with_capacity(num_layers);
    for i in 0..num_layers {
        let cache_name = kv_cache_name(i);
        let cache = match tensors.get(&cache_name) {
            Some(TypedTensor::F32(t)) => t,
            _ => xn::bail!("expected f32 tensor: {cache_name}"),
        };
        let (two, batch, seq_len, num_heads, head_dim) = cache.dims5()?;
        if two != 2 {
            xn::bail!("{cache_name}: expected a first dim of size 2, got {two}");
        }
        let kv = |i: usize| -> Result<Tensor<f32, B>> {
            cache.narrow(0, i..i + 1)?.contiguous()?.reshape((batch, seq_len, num_heads, head_dim))
        };
        layer_states.push(LayerAttentionState::FlowLm(StreamingMHAState {
            k_cache: kv(0)?,
            v_cache: kv(1)?,
            current_end: seq_len,
            ring: None,
        }));
    }
    Ok(StreamingTransformerState { layer_states })
}

fn kv_cache_name(layer: usize) -> String {
    format!("transformer.layers.{layer}.self_attn/cache")
}

// ---------------------------------------------------------------- part 0: language model

struct LmChunk {
    tts_state: TTSState<Q>,
    prev_latent: Option<Tensor<f32, Dev>>,
    frame_budget: usize,
    eos: EosPolicy,
    step: usize,
    done: bool,
}

struct GenState {
    base: RawState<Dev>,
    chunks: std::vec::IntoIter<plan::Chunk>,
    current: Option<LmChunk>,
    rng: NormalRng,
}

struct Lm {
    model: TTSModel<Q>,
    /// Prompted voice states; a freed voice leaves None, so indices stay stable.
    voices: Vec<Option<RawState<Dev>>>,
    gen: Option<GenState>,
}

impl Lm {
    fn add_voice(&mut self, bytes: &[u8], cfg: &TTSConfig) -> Result<usize> {
        let tensors = xn::safetensors::load_from_buffer(bytes, &CPU)?;
        let raw = if tensors.contains_key(&kv_cache_name(0)) {
            voice_from_kv_cache(&tensors, cfg)?
        } else {
            // ptts loader.rs:238, with the checkpoint's speaker projection (tts_model.rs:344).
            let emb = load_voice_emb_from_bytes(bytes, cfg.embeddings_ext.as_deref(), self.model.speaker_proj(), &CPU)?;
            let frames = emb.dim(1usize)?;
            let mut state = self.model.init_flow_lm_state(1, frames)?; // tts_model.rs:349
            self.model.prompt_audio(&mut state, &emb)?; // tts_model.rs:432
            state.flow_lm_state.transformer_state
        };
        self.voices.push(Some(raw));
        Ok(self.voices.len() - 1)
    }

    fn free_voice(&mut self, index: usize) -> Result<()> {
        match self.voices.get_mut(index) {
            Some(slot) if slot.is_some() => {
                *slot = None;
                Ok(())
            }
            _ => xn::bail!("invalid voice index: {index}"),
        }
    }

    fn start(
        &mut self,
        voice: Option<usize>,
        text: &str,
        normalize: Normalize,
        temperature: f32,
        seed: u64,
        cfg: &TTSConfig,
    ) -> Result<usize> {
        self.gen = None;
        let rng = NormalRng::new(temperature, seed)?; // flow_lm.rs:32
        let unprompted;
        let voice = match voice {
            Some(i) => match self.voices.get(i) {
                Some(Some(voice)) => voice,
                _ => xn::bail!("invalid voice index: {i}"),
            },
            None => {
                // tts_model.rs:349, :419, :424
                let mut state = self.model.init_flow_lm_state(1, self.model.voice_prompt_len(0).max(1))?;
                self.model.prompt_no_voice(&mut state)?;
                unprompted = state.flow_lm_state.transformer_state;
                &unprompted
            }
        };
        let Some(tokenizer) = self.model.flow_lm.conditioner.tokenizer.as_deref() else {
            xn::bail!("this model was loaded without a tokenizer")
        };
        let chunks = plan_chunks(tokenizer, text, normalize, cfg)?;
        let voice_len = raw_len(voice);
        let seq_budget = chunks.iter().map(|c| voice_len + c.tokens.len() + c.frame_budget).max().unwrap_or(0);
        let base = voice.with_seq_budget(seq_budget)?;
        let count = chunks.len();
        self.gen = Some(GenState { base, chunks: chunks.into_iter(), current: None, rng });
        Ok(count)
    }

    /// Prompts the next chunk (tts_model.rs:373) and returns its frame budget, or None at the end.
    fn next_chunk(&mut self) -> Result<Option<usize>> {
        let Some(gen) = self.gen.as_mut() else { return Ok(None) };
        gen.current = None;
        let Some(chunk) = gen.chunks.next() else {
            self.gen = None;
            return Ok(None);
        };
        // flow_lm.rs:207
        let mut tts_state = TTSState { flow_lm_state: FlowLMState::new(gen.base.clone(), None) };
        self.model.prompt_text_and_bos(&mut tts_state, &chunk.tokens)?;
        gen.current = Some(LmChunk {
            tts_state,
            prev_latent: None,
            frame_budget: chunk.frame_budget,
            eos: EosPolicy::new(chunk.frames_after_eos), // plan.rs:68
            step: 0,
            done: false,
        });
        Ok(Some(chunk.frame_budget))
    }

    /// One language-model step of the current chunk: the next latent [1, 1, ldim] (flow_lm.rs:416), or None at the
    /// end of the chunk. The probe's Engine::step without the decode.
    fn step_latent(&mut self) -> Result<Option<Tensor<f32, Dev>>> {
        let Self { model, gen, .. } = self;
        let Some(GenState { current, rng, .. }) = gen.as_mut() else { return Ok(None) };
        let Some(chunk) = current.as_mut() else { return Ok(None) };
        if chunk.done || chunk.step >= chunk.frame_budget {
            *current = None;
            return Ok(None);
        }
        let input = match &chunk.prev_latent {
            None => StepInput::Bos { batch: 1 },
            Some(t) => StepInput::Latent(t),
        };
        let (latent, eos_logit) = model.generate_step_parts(&mut chunk.tts_state, input, rng)?; // tts_model.rs:453
        chunk.step += 1;
        if chunk.eos.should_stop(model.eos_from_logit(&eos_logit.to_vec()?)) {
            // plan.rs:77, tts_model.rs:482
            chunk.done = true;
        }
        chunk.prev_latent = Some(latent.clone());
        Ok(Some(latent))
    }
}

// ---------------------------------------------------------------- part 1: Mimi only

/// The Mimi decoder with its latent scale, loaded without the language model.
struct OwnMimi {
    mimi: MimiDecoder<Unquantized<f32, Dev>>,
    out_weight: Tensor<f32, Dev>,
    out_bias: Option<Tensor<f32, Dev>>,
    emb_std: Tensor<f32, Dev>,
    emb_mean: Tensor<f32, Dev>,
}

impl OwnMimi {
    fn load(root: &Path<Dev>, cfg: &TTSConfig) -> Result<Self> {
        // As TTSConfig::mimi_with_gelu (tts_model.rs:103-105), which is pub(crate); default_gelu is pub (:98).
        let mimi_cfg = MimiConfig { gelu: Some(cfg.mimi.gelu.unwrap_or_else(|| cfg.default_gelu())), ..cfg.mimi.clone() };
        // As TTSModel::load (tts_model.rs:254); MimiDecoder::load is pub (mimi.rs:202).
        let mimi: MimiDecoder<Unquantized<f32, Dev>> = MimiDecoder::load(&root.pp("mimi"), &mimi_cfg)?;
        // As DummyQuantizer::load (dummy_quantizer.rs:11-17) under MimiDecoder::load (mimi.rs:221-225): the
        // quantizer field is pub(crate) (mimi.rs:73), so the output projection is loaded here.
        let proj = root.pp("mimi").pp("quantizer").pp("output_proj");
        let (out_dim, dim) = (mimi_cfg.quantizer_output_dimension, mimi_cfg.quantizer_dimension);
        let out_weight = proj.tensor("weight", (out_dim, dim, 1))?;
        let out_bias = if proj.contains("bias") { Some(proj.tensor("bias", (out_dim,))?) } else { None };
        // As TTSModel::move_mimi_to (tts_model.rs:301-303).
        let ldim = cfg.flow_lm.ldim;
        let emb_std = root.tensor("flow_lm.emb_std", (ldim,))?;
        let emb_mean = root.tensor("flow_lm.emb_mean", (ldim,))?;
        Ok(Self { mimi, out_weight, out_bias, emb_std, emb_mean })
    }

    /// TTSModel::decode_latent (tts_model.rs:513-530) with DummyQuantizer::forward (dummy_quantizer.rs:21-23)
    /// inlined. The model's T is f32, so the `.to()` of tts_model.rs:527 is the identity and left out.
    fn decode(&self, latent: &Tensor<f32, Dev>, state: &mut MimiDecoderState<f32, Dev>) -> Result<Tensor<f32, Dev>> {
        let denorm = latent.broadcast_mul(&self.emb_std)?.broadcast_add(&self.emb_mean)?;
        let transposed = denorm.transpose(1, 2)?.contiguous()?;
        let quantized = transposed.conv1d(&self.out_weight, self.out_bias.as_ref(), 1, 0, 1, 1)?; // xn ops.rs:600
        self.mimi.decode_from_latent_step(&quantized, state) // mimi.rs:280
    }
}

// ---------------------------------------------------------------- loaded instance

struct DecodeState {
    mimi_state: MimiDecoderState<f32, Dev>,
    fade: plan::FadeIn,
}

struct Loaded {
    cfg: TTSConfig,
    lm: Option<Lm>,
    own: Option<OwnMimi>,
    dec: Option<DecodeState>,
    ldim: usize,
    sample_rate: usize,
    frame_len: usize,
    /// Results of the last call; the host reads them through the returned pointers until the next call.
    pcm: Vec<f32>,
    levels: Vec<f32>,
    latents: Vec<f32>,
}

impl Loaded {
    fn lm(&mut self) -> Result<&mut Lm> {
        match self.lm.as_mut() {
            Some(lm) => Ok(lm),
            None => xn::bail!("{MIMI_ONLY}"),
        }
    }

    /// New Mimi state and fade-in for a chunk (tts_model.rs:537-540, plan.rs:127).
    fn decode_begin(&mut self) -> Result<()> {
        let mimi_state = match (&self.lm, &self.own) {
            (Some(lm), _) => lm.model.init_mimi_state(1)?,
            (None, Some(own)) => own.mimi.init_state(1, 0)?, // mimi.rs:260, as init_mimi_state does
            (None, None) => xn::bail!("no model loaded"),
        };
        self.dec = Some(DecodeState { mimi_state, fade: plan::FadeIn::new(self.sample_rate) });
        Ok(())
    }

    /// Decodes one latent [1, 1, ldim] into one frame of PCM with the chunk's fade-in (probe tts.rs:192-195).
    fn decode_frame(&mut self, latent: &Tensor<f32, Dev>) -> Result<Vec<f32>> {
        let Self { lm, own, dec, .. } = self;
        let Some(dec) = dec.as_mut() else { xn::bail!("no chunk to decode: call tts_next_chunk or tts_decode_begin") };
        let pcm = match (lm.as_ref(), own.as_ref()) {
            (Some(lm), _) => lm.model.decode_latent(latent, &mut dec.mimi_state)?, // tts_model.rs:513
            (None, Some(own)) => own.decode(latent, &mut dec.mimi_state)?,
            (None, None) => xn::bail!("no model loaded"),
        };
        let pcm = pcm.narrow(0, ..1)?.contiguous()?;
        let mut pcm = pcm.reshape(pcm.elem_count())?.to_vec()?;
        dec.fade.apply(&mut pcm); // plan.rs:137
        Ok(pcm)
    }

    fn steps(&mut self, n: u32) -> Result<()> {
        self.pcm.clear();
        for _ in 0..n {
            let Some(latent) = self.lm()?.step_latent()? else { break };
            let frame = self.decode_frame(&latent)?;
            self.pcm.extend_from_slice(&frame);
        }
        self.levels = levels(&self.pcm, self.sample_rate / LEVELS_PER_SECOND);
        Ok(())
    }

    fn step_latents(&mut self, n: u32) -> Result<()> {
        self.latents.clear();
        let ldim = self.ldim;
        for _ in 0..n {
            let Some(latent) = self.lm()?.step_latent()? else { break };
            let v = latent.to_vec()?; // xn tensor.rs:129
            if v.len() != ldim {
                xn::bail!("a latent has {} values, want {ldim}", v.len())
            }
            self.latents.extend_from_slice(&v);
        }
        Ok(())
    }

    fn decode(&mut self, flat: &[f32]) -> Result<()> {
        self.pcm.clear();
        let ldim = self.ldim;
        for frame in flat.chunks_exact(ldim) {
            let latent = Tensor::from_vec(frame.to_vec(), (1, 1, ldim), &CPU)?; // xn tensor.rs:302
            let pcm = self.decode_frame(&latent)?;
            self.pcm.extend_from_slice(&pcm);
        }
        self.levels = levels(&self.pcm, self.sample_rate / LEVELS_PER_SECOND);
        Ok(())
    }

    fn drop_generation(&mut self) {
        if let Some(lm) = self.lm.as_mut() {
            lm.gen = None;
        }
        self.dec = None;
        self.pcm.clear();
        self.levels.clear();
        self.latents.clear();
    }
}

fn load(part: u32, weights_len: u32, tok: &[u8], cfg_json: &[u8]) -> Result<Loaded> {
    let (cfg, conditions) = parse_config(cfg_json)?;
    if part > 1 {
        xn::bail!("part must be 0 (whole model) or 1 (Mimi only)")
    }
    if weights_len == 0 {
        xn::bail!("the weights are empty")
    }
    let ldim = cfg.flow_lm.ldim;
    if ldim == 0 {
        xn::bail!("config.json gives a latent width of 0")
    }
    // xn var_builder.rs:235-246: the GGUF header is read now, every tensor when the model asks for it.
    let vb = VB::load_gguf_with_key_map(HostReader { pos: 0, len: u64::from(weights_len) }, CPU, remap_key)?;
    let root: Path<_> = vb.root();
    let (lm, own, sample_rate) = if part == 0 {
        let tokenizer: Box<dyn ptts::Tokenizer + Send + Sync> = Box::new(Tok::from_bytes(tok)?); // tok.rs:21
        let model = TTSModel::<Q>::load(&root, tokenizer, &cfg, &conditions)?; // tts_model.rs:247
        let rate = model.sample_rate(); // tts_model.rs:338
        (Some(Lm { model, voices: Vec::new(), gen: None }), None, rate)
    } else {
        let own = OwnMimi::load(&root, &cfg)?;
        let rate = own.mimi.sample_rate; // mimi.rs:74
        (None, Some(own), rate)
    };
    let frame_len = (sample_rate as f64 / cfg.mimi.frame_rate).round() as usize;
    Ok(Loaded { cfg, lm, own, dec: None, ldim, sample_rate, frame_len, pcm: Vec::new(), levels: Vec::new(), latents: Vec::new() })
}

// ---------------------------------------------------------------- levels and 16 kHz copy (own code)

/// One level per block of `block` samples: the RMS in dBFS, -50 dB mapped to 0 and -10 dB to 1, clamped.
fn levels(pcm: &[f32], block: usize) -> Vec<f32> {
    pcm.chunks(block.max(1))
        .map(|b| {
            let power = b.iter().map(|&x| f64::from(x) * f64::from(x)).sum::<f64>() / b.len() as f64;
            let db = 10.0 * power.max(1e-12).log10();
            ((db + 50.0) / 40.0).clamp(0.0, 1.0) as f32
        })
        .collect()
}

/// 24 kHz to 16 kHz: output sample k sits at input position 1.5 k. Even k uses the integer-phase kernel, odd k the
/// half-sample one; samples outside the input count as 0. Output length floor(2n/3).
fn resample16(input: &[f32]) -> Vec<f32> {
    let (even, odd) = resample_taps();
    let at = |j: isize| -> f64 {
        if j < 0 || j as usize >= input.len() { 0.0 } else { f64::from(input[j as usize]) }
    };
    let half = RS_HALF as isize;
    (0..input.len() * 2 / 3)
        .map(|k| {
            let acc: f64 = if k % 2 == 0 {
                let c = (3 * k / 2) as isize;
                even.iter().enumerate().map(|(i, h)| h * at(c - half + i as isize)).sum()
            } else {
                let m = ((3 * k - 1) / 2) as isize;
                odd.iter().enumerate().map(|(i, h)| h * at(m - half + 1 + i as isize)).sum()
            };
            acc as f32
        })
        .collect()
}

/// Blackman-windowed sinc taps of both phases, each normalized to a sum of 1.
fn resample_taps() -> (Vec<f64>, Vec<f64>) {
    use std::f64::consts::PI;
    let half = RS_HALF as f64;
    let tap = |t: f64| -> f64 {
        let x = 2.0 * RS_CUTOFF * t;
        let sinc = if x == 0.0 { 1.0 } else { (PI * x).sin() / (PI * x) };
        let window = 0.42 + 0.5 * (PI * t / half).cos() + 0.08 * (2.0 * PI * t / half).cos();
        2.0 * RS_CUTOFF * sinc * window
    };
    let normalized = |v: Vec<f64>| -> Vec<f64> {
        let sum: f64 = v.iter().sum();
        v.into_iter().map(|h| h / sum).collect()
    };
    let even = normalized((0..=2 * RS_HALF).map(|i| tap(i as f64 - half)).collect());
    let odd = normalized((0..2 * RS_HALF).map(|i| tap(i as f64 - half + 0.5)).collect());
    (even, odd)
}

// ---------------------------------------------------------------- ABI

thread_local! {
    static MODEL: RefCell<Option<Loaded>> = const { RefCell::new(None) };
    static PCM16: RefCell<Vec<f32>> = const { RefCell::new(Vec::new()) };
}

fn with<T>(f: impl FnOnce(&mut Loaded) -> Result<T>) -> Result<T> {
    MODEL.with(|m| match m.borrow_mut().as_mut() {
        Some(l) => f(l),
        None => xn::bail!("no model loaded"),
    })
}

fn fail(e: impl std::fmt::Display) -> i32 {
    set_err(e);
    -1
}

fn ptr_or_null(v: &[f32]) -> *const f32 {
    if v.is_empty() { std::ptr::null() } else { v.as_ptr() }
}

/// Runs a generation call; on an error the generation is dropped and the result is null with the error set.
fn guarded(f: impl FnOnce(&mut Loaded) -> Result<*const f32>) -> *const f32 {
    match with(f) {
        Ok(p) => p,
        Err(e) => {
            set_err(e);
            let _ = with(|l| {
                l.drop_generation();
                Ok(())
            });
            std::ptr::null()
        }
    }
}

/// Loads part 0 (whole model) or 1 (Mimi only); the weights come through `env.host_read`. Returns 0 or -1.
///
/// # Safety
/// The pointers must be valid for their lengths.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn tts_load(
    part: u32,
    weights_len: u32,
    tok_ptr: *const u8,
    tok_len: usize,
    cfg_ptr: *const u8,
    cfg_len: usize,
) -> i32 {
    enter();
    let (tok, cfg) = unsafe { (view(tok_ptr, tok_len), view(cfg_ptr, cfg_len)) };
    MODEL.with(|m| *m.borrow_mut() = None);
    match load(part, weights_len, tok, cfg) {
        Ok(l) => {
            MODEL.with(|m| *m.borrow_mut() = Some(l));
            0
        }
        Err(e) => fail(e),
    }
}

/// Prompts a voice; returns its index (>= 0) or -1.
///
/// # Safety
/// `ptr` must be valid for `len` bytes.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn tts_add_voice(ptr: *const u8, len: usize) -> i32 {
    enter();
    let bytes = unsafe { view(ptr, len) };
    match with(|l| {
        let Loaded { lm, cfg, .. } = l;
        let Some(lm) = lm.as_mut() else { xn::bail!("{MIMI_ONLY}") };
        lm.add_voice(bytes, cfg)
    }) {
        Ok(i) => i as i32,
        Err(e) => fail(e),
    }
}

/// Drops the state of a prompted voice; the index is not reused. Returns 0 or -1.
#[unsafe(no_mangle)]
pub extern "C" fn tts_free_voice(index: i32) -> i32 {
    enter();
    if index < 0 {
        return fail("invalid voice index");
    }
    match with(|l| l.lm()?.free_voice(index as usize)) {
        Ok(()) => 0,
        Err(e) => fail(e),
    }
}

/// Normalizes, splits and tokenizes; returns the chunk count or -1. `voice < 0` means no voice prompt.
///
/// # Safety
/// The pointers must be valid for their lengths.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn tts_start(
    voice: i32,
    text_ptr: *const u8,
    text_len: usize,
    lang_ptr: *const u8,
    lang_len: usize,
    temperature: f32,
    seed: u64,
) -> i32 {
    enter();
    let (text, lang) = unsafe { (view(text_ptr, text_len), view(lang_ptr, lang_len)) };
    let (Ok(text), Ok(lang)) = (std::str::from_utf8(text), std::str::from_utf8(lang)) else {
        return fail("text or language is not UTF-8");
    };
    let voice = if voice < 0 { None } else { Some(voice as usize) };
    match with(|l| {
        let normalize = normalize_for(lang)?;
        l.dec = None;
        let Loaded { lm, cfg, .. } = l;
        let Some(lm) = lm.as_mut() else { xn::bail!("{MIMI_ONLY}") };
        lm.start(voice, text, normalize, temperature, seed, cfg)
    }) {
        Ok(n) => n as i32,
        Err(e) => fail(e),
    }
}

/// Prompts the next chunk and resets the in-instance decoder; returns the frame budget, -1 at the end, -2 on error.
#[unsafe(no_mangle)]
pub extern "C" fn tts_next_chunk() -> i32 {
    enter();
    match with(|l| {
        let budget = l.lm()?.next_chunk()?;
        if budget.is_some() {
            l.decode_begin()?;
        }
        Ok(budget)
    }) {
        Ok(Some(b)) => b as i32,
        Ok(None) => -1,
        Err(e) => {
            set_err(e);
            let _ = with(|l| {
                l.drop_generation();
                Ok(())
            });
            -2
        }
    }
}

/// Up to `n` frames of PCM (language-model step and decode in this instance); null at the end of the chunk.
#[unsafe(no_mangle)]
pub extern "C" fn tts_steps(n: u32) -> *const f32 {
    enter();
    guarded(|l| {
        l.steps(n.max(1))?;
        Ok(ptr_or_null(&l.pcm))
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn tts_pcm_len() -> usize {
    with(|l| Ok(l.pcm.len())).unwrap_or(0)
}

#[unsafe(no_mangle)]
pub extern "C" fn tts_levels() -> *const f32 {
    with(|l| Ok(ptr_or_null(&l.levels))).unwrap_or(std::ptr::null())
}

#[unsafe(no_mangle)]
pub extern "C" fn tts_levels_len() -> usize {
    with(|l| Ok(l.levels.len())).unwrap_or(0)
}

/// Up to `n` latents (ldim floats each) of the language-model half; null at the end of the chunk.
#[unsafe(no_mangle)]
pub extern "C" fn tts_step_latents(n: u32) -> *const f32 {
    enter();
    guarded(|l| {
        l.step_latents(n.max(1))?;
        Ok(ptr_or_null(&l.latents))
    })
}

#[unsafe(no_mangle)]
pub extern "C" fn tts_latent_len() -> usize {
    with(|l| Ok(l.latents.len())).unwrap_or(0)
}

/// New Mimi state and fade-in for the next chunk of the decoder half. Returns 0 or -1.
#[unsafe(no_mangle)]
pub extern "C" fn tts_decode_begin() -> i32 {
    enter();
    match with(|l| l.decode_begin()) {
        Ok(()) => 0,
        Err(e) => fail(e),
    }
}

/// Decodes `frames` latents (ldim little-endian f32 each) at `ptr`; returns the PCM, null with an error on failure.
///
/// # Safety
/// `ptr` must be valid for `frames * ldim * 4` bytes.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn tts_decode(ptr: *const u8, frames: u32) -> *const f32 {
    enter();
    guarded(|l| {
        let Some(n) = (frames as usize).checked_mul(l.ldim) else { xn::bail!("too many frames") };
        let Some(flat) = (unsafe { read_f32s(ptr, n) }) else { xn::bail!("too many frames") };
        l.decode(&flat)?;
        Ok(ptr_or_null(&l.pcm))
    })
}

/// 16 kHz copy of `n` samples at `ptr` (24 kHz); floor(2n/3) samples, valid until the next call. Needs no model.
///
/// # Safety
/// `ptr` must be valid for `n * 4` bytes.
#[unsafe(no_mangle)]
pub unsafe extern "C" fn tts_resample16(ptr: *const u8, n: usize) -> *const f32 {
    enter();
    let Some(input) = (unsafe { read_f32s(ptr, n) }) else {
        set_err("too many samples");
        return std::ptr::null();
    };
    PCM16.with(|cell| {
        let mut out = cell.borrow_mut();
        *out = resample16(&input);
        ptr_or_null(&out)
    })
}

/// Drops the generation in progress.
#[unsafe(no_mangle)]
pub extern "C" fn tts_stop() {
    let _ = with(|l| {
        l.drop_generation();
        Ok(())
    });
}

#[unsafe(no_mangle)]
pub extern "C" fn tts_sample_rate() -> usize {
    with(|l| Ok(l.sample_rate)).unwrap_or(0)
}

#[unsafe(no_mangle)]
pub extern "C" fn tts_frame_len() -> usize {
    with(|l| Ok(l.frame_len)).unwrap_or(0)
}
```

- [ ] **Step 3: Copy the parked speech-to-text module.** Run
  `cp /c/disposable/wasbas/phonon/speech/src/stt.rs tools/wasbas-speech/src/stt.rs`. Its imports
  (`crate::{install_panic_hook, set_err, take_buf, view}`, probe `stt.rs:8`) exist in `lib.rs`, and `take_buf` is
  compiled only with `stt`. No other change is needed.
- [ ] **Step 4: Build in developer mode, plain variant.** Run:
  `cd /c/Users/Andi/Documents/repo/AuraGo/tools/wasbas-speech && CARGO_TARGET_DIR=target/dev RUSTFLAGS='-C target-feature=+simd128 --cfg getrandom_backend="custom"' cargo +1.99.1 build --release --locked --offline --target wasm32-unknown-unknown`
  It must end with `Finished` (about two minutes cold). If it fails, repair it by following the list at the top of
  this task, and record each repair for the coordinator. Expected repair spots are listed in the plan notes.
- [ ] **Step 5: Check imports and exports.** In the same folder run
  `node -e "const m=new WebAssembly.Module(require('fs').readFileSync('target/dev/wasm32-unknown-unknown/release/aurago_wasbas_speech.wasm'));console.log(JSON.stringify(WebAssembly.Module.imports(m)));console.log(WebAssembly.Module.exports(m).map(e=>e.name).sort().join(' '))"`.
  The first line must be `[{"module":"env","name":"host_read","kind":"function"}]`. The second line must contain all
  22 names of `TTS_EXPORTS` in Task 3; extra names such as `__data_end`, `__heap_base` and `__getrandom_v03_custom`
  are allowed.
- [ ] **Step 6: Build the speech-to-text variant.** Run the Step 4 command with `CARGO_TARGET_DIR=target/dev-stt` and
  `--features stt` appended. It must end with `Finished`.
- [ ] **Step 7: Check the change set.** Run `node .gitnexus/run.cjs detect-changes --scope all --repo .` and confirm
  that the only files of this work are the Task 1 and Task 2 files. `git status --short tools/wasbas-speech` must not
  list `target/`.
- [ ] **Step 8: Commit.** On `index.lock`, wait 10 s and retry up to six times; never delete it.

```
bash /c/disposable/wasbas/cactus/tools/commit-paths.sh -m "feat(wasbas): add the Phonon speech engine crate" -- .gitattributes tools/wasbas-speech/.gitignore tools/wasbas-speech/Cargo.toml tools/wasbas-speech/Cargo.lock tools/wasbas-speech/rust-toolchain.toml tools/wasbas-speech/README.md tools/wasbas-speech/src/lib.rs tools/wasbas-speech/src/tts.rs tools/wasbas-speech/src/stt.rs
```

**Checkpoint batch 1:** `git log -1 --stat` lists the nine files. The Step 5 output matches.

---

## Batch 2 — Build, vendored files, pins

### Task 3: binaryen, build script, npm scripts

**Files:** create `scripts/build-wasbas-speech.mjs`; modify `package.json` and `package-lock.json`.

- [ ] **Step 1: Check that the shared files are clean.** `git status --short -- package.json package-lock.json` must
  print nothing. If it does, stop and report; the commit helper would commit another session's lines.
- [ ] **Step 2: Install binaryen.** Run `npm install --save-dev --save-exact binaryen@132.0.0`. Afterwards
  `git diff --stat -- package.json package-lock.json` must show only small changes, and
  `node node_modules/binaryen/bin/wasm-opt --version` must print `wasm-opt version 132`.
- [ ] **Step 3: Add the npm scripts in `package.json`.** Replace this text:

```
    "check:wasbas-vendor": "node scripts/build-wasbas-vendor.mjs --check",
```

  with this text:

```
    "check:wasbas-vendor": "node scripts/build-wasbas-vendor.mjs --check",
    "build:wasbas-speech": "node scripts/build-wasbas-speech.mjs",
    "check:wasbas-speech": "node scripts/build-wasbas-speech.mjs --check",
```

- [ ] **Step 4: Write `scripts/build-wasbas-speech.mjs`.**

```js
// Builds the WasBas speech engine (tools/wasbas-speech: Phonon text to speech as raw-ABI WebAssembly).
//   node scripts/build-wasbas-speech.mjs          build the plain and the relaxed module, write them and
//                                                 wasbas-speech-LICENSES.txt into ui/js/vendor/wasbas/, print the pins
//   node scripts/build-wasbas-speech.mjs --check  rebuild and compare with the committed files byte for byte
//   node scripts/build-wasbas-speech.mjs --stt    build the parked speech-to-text module into tools/wasbas-speech/out/
// Needs Rust 1.99.1 with the wasm32-unknown-unknown target and the binaryen devDependency (npm ci). cargo fetches the
// crates locked in Cargo.lock once; the build runs offline against a vendored copy with remapped paths, so it gives
// the same bytes in any checkout. The printed pins go into the SPEECH block of scripts/build-wasbas-vendor.mjs and
// into internal/wasbas/speech/catalog.go.
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const crate = path.join(root, 'tools', 'wasbas-speech');
const manifestPath = path.join(crate, 'Cargo.toml');
const vendorOut = path.join(root, 'ui', 'js', 'vendor', 'wasbas');
const sttOut = path.join(crate, 'out');
const check = process.argv.includes('--check');
const stt = process.argv.includes('--stt');
if (check && stt) throw new Error('--check and --stt cannot be combined');

const UPSTREAM = 'https://github.com/gradium-ai/xn-ptts';
const TAG = 'v0.10.0';
const TOOLCHAIN = '1.99.1';
const TARGET = 'wasm32-unknown-unknown';
const WASM_OPT = path.join(root, 'node_modules', 'binaryen', 'bin', 'wasm-opt');
const OPT_FLAGS = ['-O3', '--enable-simd', '--enable-bulk-memory', '--enable-nontrapping-float-to-int', '--enable-sign-ext', '--enable-mutable-globals'];
const MAX_WASM_BYTES = 6 * 1024 * 1024;
const ALLOWED = new Set(['MIT', 'Apache-2.0', 'BSD-2-Clause', 'BSD-3-Clause', 'ISC', 'Zlib', 'Unicode-3.0']);
const IMPORTS = JSON.stringify([{ module: 'env', name: 'host_read', kind: 'function' }]);
const TTS_EXPORTS = ['memory', 'wb_abi_version', 'wb_alloc', 'wb_free', 'wb_last_error', 'tts_load', 'tts_add_voice', 'tts_free_voice', 'tts_start', 'tts_next_chunk', 'tts_steps', 'tts_pcm_len', 'tts_levels', 'tts_levels_len', 'tts_step_latents', 'tts_latent_len', 'tts_decode_begin', 'tts_decode', 'tts_resample16', 'tts_stop', 'tts_sample_rate', 'tts_frame_len'];
const STT_EXPORTS = ['stt_load', 'stt_sample_rate', 'stt_delay_s', 'stt_session', 'stt_push', 'stt_flush', 'stt_result_ptr', 'stt_result_len', 'stt_inactivity_ptr', 'stt_inactivity_len'];
const VARIANTS = stt
  ? [{ key: 'stt', file: 'wasbas-speech-stt.wasm', features: '+simd128', cargo: ['--features', 'stt'], opt: [] }]
  : [
      { key: 'plain', file: 'wasbas-speech.wasm', features: '+simd128', cargo: [], opt: [] },
      { key: 'relaxed', file: 'wasbas-speech-relaxed.wasm', features: '+simd128,+relaxed-simd', cargo: [], opt: ['--enable-relaxed-simd'] },
    ];
const NOTICES = stt ? 'wasbas-speech-stt-LICENSES.txt' : 'wasbas-speech-LICENSES.txt';
const FENCE = '`'.repeat(3);
const LICENCE_FILE = /^(licen[cs]e|copying|notice|copyright|unlicense)([-._].*)?$/i;

const sha256 = (data) => createHash('sha256').update(data).digest('hex');
const lf = (text) => text.replaceAll('\r\n', '\n');
const fwd = (p) => p.replaceAll('\x5c', '/');
const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);

function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { cwd: root, encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, stdio: ['ignore', 'pipe', opts.quiet ? 'pipe' : 'inherit'], ...opts });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(' ')} failed (${r.status}) ${r.error || ''}\n${r.stderr || ''}`);
  return r.stdout;
}

// licenceAllowed evaluates an SPDX expression (AND, OR, WITH, parentheses, and the old "/" for OR) on the allowlist.
function licenceAllowed(expr) {
  const toks = expr.replaceAll('/', ' OR ').replaceAll('(', ' ( ').replaceAll(')', ' ) ').trim().split(/\s+/);
  let i = 0;
  function atom() {
    const t = toks[i++];
    if (t === '(') {
      const v = any();
      i++;
      return v;
    }
    if (toks[i] === 'WITH') i += 2; // an exception only adds permissions
    return ALLOWED.has(t);
  }
  function all() {
    let v = atom();
    while (toks[i] === 'AND') {
      i++;
      const w = atom();
      v = v && w;
    }
    return v;
  }
  function any() {
    let v = all();
    while (toks[i] === 'OR') {
      i++;
      const w = all();
      v = v || w;
    }
    return v;
  }
  const ok = any();
  return ok && i === toks.length;
}

// shippedPackages walks the normal dependencies of the crate for the target and feature set; proc-macro crates run in
// the compiler and are not part of the module, so the walk does not enter them.
function shippedPackages(meta) {
  const byId = new Map(meta.packages.map((p) => [p.id, p]));
  const nodes = new Map(meta.resolve.nodes.map((n) => [n.id, n]));
  const seen = new Set();
  const todo = [meta.resolve.root];
  while (todo.length) {
    const id = todo.pop();
    if (seen.has(id)) continue;
    seen.add(id);
    for (const d of nodes.get(id).deps) {
      if (!d.dep_kinds.some((k) => k.kind === null)) continue;
      const pkg = byId.get(d.pkg);
      if (pkg.targets.some((t) => t.kind.includes('proc-macro'))) continue;
      todo.push(d.pkg);
    }
  }
  seen.delete(meta.resolve.root);
  return [...seen].map((id) => byId.get(id)).sort((a, b) => cmp(a.name, b.name) || cmp(a.version, b.version));
}

// licenceTexts returns the licence files of a package; a package without one gets the repository's SPDX texts.
async function licenceTexts(pkg) {
  const dir = path.dirname(pkg.manifest_path);
  const names = new Set((await fs.readdir(dir, { withFileTypes: true })).filter((e) => e.isFile() && LICENCE_FILE.test(e.name)).map((e) => e.name));
  if (pkg.license_file) names.add(fwd(pkg.license_file));
  const texts = [];
  for (const name of [...names].sort(cmp)) texts.push({ name, text: lf(await fs.readFile(path.join(dir, name), 'utf8')) });
  if (!texts.length && pkg.license) {
    for (const id of pkg.license.split(/[\s()/]+/).filter((t) => t && !['AND', 'OR', 'WITH'].includes(t))) {
      const text = await fs.readFile(path.join(root, 'licences', 'texts', `${id}.txt`), 'utf8').catch(() => null);
      if (text) texts.push({ name: `licences/texts/${id}.txt (the package ships no licence file)`, text: lf(text) });
    }
  }
  if (!texts.length) throw new Error(`${pkg.name} ${pkg.version} ships no licence file and no SPDX text exists for ${pkg.license}`);
  return texts;
}

async function notices(cfgPath, cargoArgs) {
  const meta = JSON.parse(run('cargo', [`+${TOOLCHAIN}`, 'metadata', '--format-version', '1', '--locked', '--offline', '--config', cfgPath, '--filter-platform', TARGET, '--manifest-path', manifestPath, ...cargoArgs], { quiet: true }));
  const pkgs = shippedPackages(meta);
  const bad = pkgs.filter((p) => !p.license || !licenceAllowed(p.license)).map((p) => `${p.name} ${p.version} (${p.license || 'no licence field'})`);
  if (bad.length) throw new Error('crate licences outside the allowlist: ' + bad.join(', '));
  const files = VARIANTS.map((v) => '`' + v.file + '`').join(' and ');
  const lines = [
    '# WasBas speech engine: licences',
    '',
    `${files} ${VARIANTS.length > 1 ? 'are' : 'is'} AuraGo's crate \`tools/wasbas-speech\` (MIT OR Apache-2.0, derived from`,
    `the ptts-wasm binding of ${UPSTREAM}), compiled to WebAssembly with Rust ${TOOLCHAIN} together with the`,
    `${pkgs.length} crates below (${UPSTREAM} tag ${TAG} and its dependencies). Generated by`,
    '`scripts/build-wasbas-speech.mjs`.',
    '',
    '## Phonon model and voices',
    '',
    'The modules contain no model weights. They run the separate Phonon speech package: the unchanged q8 weights of',
    '`gradium/phonon-40m-multilingual` (CC BY-NC 4.0, noncommercial use only; commercial use needs permission from',
    'Gradium) and the voices of `gradium/phonon-voices` (Apache-2.0). Provenance and attribution:',
    '`documentation/phonon.md` in the AuraGo repository. Both licence texts follow at the end of this file.',
    '',
    '## Crates',
    '',
  ];
  const seen = new Map();
  for (const p of pkgs) {
    lines.push(`### ${p.name} ${p.version} (${p.license})`, '');
    for (const { name, text } of await licenceTexts(p)) {
      const key = sha256(text);
      if (seen.has(key)) {
        lines.push(`${name}: same text as ${seen.get(key)}.`, '');
        continue;
      }
      seen.set(key, `${p.name} ${p.version} ${name}`);
      lines.push(`${name}:`, '', FENCE + 'text', text.trimEnd(), FENCE, '');
    }
  }
  for (const [title, file] of [['Creative Commons Attribution-NonCommercial 4.0 International (model weights)', 'CC-BY-NC-4.0.txt'], ['Apache License 2.0 (voices)', 'Apache-2.0.txt']]) {
    lines.push(`## ${title}`, '', FENCE + 'text', lf(await fs.readFile(path.join(root, 'licences', 'texts', file), 'utf8')).trimEnd(), FENCE, '');
  }
  return lines.join('\n');
}

async function checkModule(name, wasm, required) {
  if (wasm.length > MAX_WASM_BYTES) throw new Error(`${name} has ${wasm.length} bytes, more than ${MAX_WASM_BYTES}`);
  const mod = await WebAssembly.compile(wasm);
  const imports = JSON.stringify(WebAssembly.Module.imports(mod));
  if (imports !== IMPORTS) throw new Error(`${name} must import only env.host_read: ${imports}`);
  const exported = new Set(WebAssembly.Module.exports(mod).map((e) => e.name));
  const missing = required.filter((n) => !exported.has(n));
  if (missing.length) throw new Error(`${name} lacks exports: ${missing.join(', ')}`);
}

const installed = run('rustup', ['target', 'list', '--installed', '--toolchain', TOOLCHAIN], { quiet: true });
if (!installed.split(/\r?\n/).includes(TARGET)) throw new Error(`Rust ${TOOLCHAIN} lacks the ${TARGET} target; this script does not download it`);
if (!existsSync(WASM_OPT)) throw new Error('binaryen is missing: run npm ci');

const cargoHome = process.env.CARGO_HOME || path.join(os.homedir(), '.cargo');
// rustc applies the last matching --remap-path-prefix, so a folder nested in another comes after it.
const rustflags = (features, targetDir, vendorDir) => [
  `-Ctarget-feature=${features}`,
  '--cfg',
  'getrandom_backend="custom"',
  `--remap-path-prefix=${cargoHome}=/cargo`,
  `--remap-path-prefix=${crate}=/aurago-wasbas-speech`,
  `--remap-path-prefix=${targetDir}=/target`,
  `--remap-path-prefix=${vendorDir}=/vendor`,
];
const vendorConfig = (dir) => `[source.crates-io]
replace-with = "vendored-sources"

[source."git+${UPSTREAM}?tag=${TAG}"]
git = "${UPSTREAM}"
tag = "${TAG}"
replace-with = "vendored-sources"

[source.vendored-sources]
directory = "${dir}"
`;

const outputs = new Map();
const tmp = await fs.mkdtemp(path.join(os.tmpdir(), 'wasbas-speech-'));
try {
  const vendorDir = path.join(tmp, 'vendor');
  run('cargo', [`+${TOOLCHAIN}`, 'vendor', '--versioned-dirs', '--locked', '--manifest-path', manifestPath, vendorDir], { quiet: true });
  const cfgPath = path.join(tmp, 'vendor-config.toml');
  await fs.writeFile(cfgPath, vendorConfig(fwd(vendorDir)));
  for (const v of VARIANTS) {
    const targetDir = path.join(crate, 'target', v.key);
    run('cargo', [`+${TOOLCHAIN}`, 'build', '--release', '--locked', '--offline', '--config', cfgPath, '--target', TARGET, '--manifest-path', manifestPath, ...v.cargo], {
      env: { ...process.env, RUSTFLAGS: '', CARGO_TARGET_DIR: targetDir, CARGO_ENCODED_RUSTFLAGS: rustflags(v.features, targetDir, vendorDir).join(String.fromCharCode(31)) },
    });
    const raw = path.join(targetDir, TARGET, 'release', 'aurago_wasbas_speech.wasm');
    const opt = path.join(tmp, v.file);
    run(process.execPath, [WASM_OPT, raw, ...OPT_FLAGS, ...v.opt, '-o', opt]);
    const wasm = await fs.readFile(opt);
    await checkModule(v.file, wasm, stt ? [...TTS_EXPORTS, ...STT_EXPORTS] : TTS_EXPORTS);
    outputs.set(v.file, wasm);
  }
  outputs.set(NOTICES, Buffer.from(await notices(cfgPath, stt ? ['--features', 'stt'] : [])));
} finally {
  await fs.rm(tmp, { recursive: true, force: true, maxRetries: 3 });
}

const outDir = stt ? sttOut : vendorOut;
if (check) {
  const stale = [];
  for (const [name, data] of outputs) {
    const current = await fs.readFile(path.join(outDir, name)).catch(() => null);
    if (!current || !current.equals(data)) stale.push(name);
  }
  if (stale.length) {
    console.error(`wasbas speech: differs from the committed files: ${stale.join(', ')}`);
    process.exit(1);
  }
  console.log(`wasbas speech: ${[...outputs.keys()].join(', ')} reproduced byte for byte`);
} else {
  await fs.mkdir(outDir, { recursive: true });
  for (const [name, data] of outputs) await fs.writeFile(path.join(outDir, name), data);
  console.log(`wasbas speech: ${[...outputs].map(([n, d]) => `${n} ${d.length}`).join(', ')} written to ${fwd(path.relative(root, outDir))}`);
  if (!stt) {
    console.log('SPEECH files for scripts/build-wasbas-vendor.mjs:');
    for (const [name, data] of outputs) console.log(`    '${name}': { bytes: ${data.length}, sha256: '${sha256(data)}' },`);
    console.log('EngineInfo.Files for internal/wasbas/speech/catalog.go:');
    for (const [name, data] of outputs) console.log(`\t\t"${name}": {Size: ${data.length}, SHA256: "${sha256(data)}"},`);
  }
}
```

- [ ] **Step 5: Syntax check.** `node --check scripts/build-wasbas-speech.mjs` must print nothing.

### Task 4: Build and vendor the modules

**Files:** create `ui/js/vendor/wasbas/wasbas-speech.wasm`, `wasbas-speech-relaxed.wasm` and
`wasbas-speech-LICENSES.txt` (generated).

- [ ] **Step 1: Build.** Run `npm run build:wasbas-speech`. This takes 6–8 minutes: vendoring, two fat-LTO builds and
  two `wasm-opt` runs. It needs network access only if `cargo vendor` lacks a locked crate in the cargo cache.
  - The line `wasbas speech: wasbas-speech.wasm <n>, wasbas-speech-relaxed.wasm <n>, wasbas-speech-LICENSES.txt <n>
    written to ui/js/vendor/wasbas` must appear, followed by the two pin blocks. Each module is about 4.0 MB; the
    probe gave 3,965,155 and 3,984,500 bytes.
  - Keep the printed pin lines; Task 5 needs them.
  - If the script fails with `crate licences outside the allowlist`, stop and report the listed crates. Widening the
    allowlist is a coordinator decision.
  - If `wasm-opt` reports a feature error such as `reference-types` or `multivalue`, add the named
    `--enable-<feature>` flag to `OPT_FLAGS`, rerun, and record it for the coordinator. wazero `CoreFeaturesV2`
    accepts both.
- [ ] **Step 2: Look at the notices.** `head -20 ui/js/vendor/wasbas/wasbas-speech-LICENSES.txt` shows the header
  and the model paragraph. `grep -c '^### ' ui/js/vendor/wasbas/wasbas-speech-LICENSES.txt` prints the crate count,
  which must equal the number in the header. `grep -n 'ptts 0.10.0' ui/js/vendor/wasbas/wasbas-speech-LICENSES.txt`
  finds one section.
- [ ] **Step 3: Check the change set.** Run `node .gitnexus/run.cjs detect-changes --scope all --repo .`. Also
  `git status --short ui/js/vendor/wasbas tools/wasbas-speech` must list exactly the three new vendor files, with
  nothing under `tools/wasbas-speech/target` or `out`.
- [ ] **Step 4: Commit.** On `index.lock`, wait 10 s and retry up to six times; never delete it.

```
bash /c/disposable/wasbas/cactus/tools/commit-paths.sh -m "build(wasbas): build and vendor the speech engine modules" -- scripts/build-wasbas-speech.mjs package.json package-lock.json ui/js/vendor/wasbas/wasbas-speech.wasm ui/js/vendor/wasbas/wasbas-speech-relaxed.wasm ui/js/vendor/wasbas/wasbas-speech-LICENSES.txt
```

`npm run check:wasbas-speech` (the maintainer's reproducibility check, 6–8 minutes) is not part of this plan's test
set.

### Task 5: SPEECH pins, Go catalogue, mirror test, AGENTS rule

**Files:** modify `scripts/build-wasbas-vendor.mjs` and `internal/wasbas/AGENTS.md`; regenerate
`ui/js/vendor/wasbas/manifest.json` and `ui/js/vendor/wasbas/LICENSES.txt`; create
`internal/wasbas/speech/catalog.go` and `internal/wasbas/speech/mirror_test.go`.

- [ ] **Step 1: Impact check.** Run `node .gitnexus/run.cjs impact "build-wasbas-vendor.mjs" --direction upstream --repo .`
  and report the risk. HIGH or CRITICAL stops the task. For UNKNOWN or an empty result, confirm with
  `git grep -n "build-wasbas-vendor" -- package.json scripts .github`: the expected users are the two npm scripts and
  CI.
- [ ] **Step 2: Add the SPEECH block.** In `scripts/build-wasbas-vendor.mjs`, insert the following directly after the
  `CACTUS` block (after line 32, `};`). Fill in the three `bytes`/`sha256` pairs from the lines that Task 4 printed
  under `SPEECH files`.

```js
// WasBas speech engine (tools/wasbas-speech), built by scripts/build-wasbas-speech.mjs, which needs Rust. Size and
// SHA-256 are the pins that script prints; internal/wasbas/speech/catalog.go repeats them (speech/mirror_test.go).
const SPEECH = {
  abi: 1,
  ptts: 'v0.10.0',
  files: {
    'wasbas-speech.wasm': { bytes: 0, sha256: '' },
    'wasbas-speech-relaxed.wasm': { bytes: 0, sha256: '' },
    'wasbas-speech-LICENSES.txt': { bytes: 0, sha256: '' },
  },
};
```

  The zeros and empty strings above are placeholders for the printed values. The script fails on them by design.
- [ ] **Step 3: Read and check the speech files.** Replace this text:

```js
const cactusLicense = await localText('ui/js/vendor/wasbas/cactus-LICENSE.txt');
```

  with this text:

```js
const speechFiles = new Map();
for (const [name, pin] of Object.entries(SPEECH.files)) {
  const data = await readFile(path.join(OUT_DIR, name)).catch(() => null);
  if (!data) fail(`${name} is missing in ${OUT_DIR}; run npm run build:wasbas-speech`);
  if (data.length !== pin.bytes) fail(`${name} has ${data.length} bytes, pinned ${pin.bytes}`);
  const sum = createHash('sha256').update(data).digest('hex');
  if (sum !== pin.sha256) fail(`${name} has SHA-256 ${sum}, pinned ${pin.sha256}`);
  speechFiles.set(name, data);
}
const cactusLicense = await localText('ui/js/vendor/wasbas/cactus-LICENSE.txt');
```

- [ ] **Step 4: Add the pointer section to LICENSES.txt.** Replace this text:

```js
  FENCE + 'text',
  cactusLicense,
  FENCE,
  '',
].join('\n');
```

  with this text:

```js
  FENCE + 'text',
  cactusLicense,
  FENCE,
  '',
  `## WasBas speech engine (ptts ${SPEECH.ptts}, MIT OR Apache-2.0)`,
  '',
  'In `wasbas-speech.wasm` and `wasbas-speech-relaxed.wasm`, built from `tools/wasbas-speech` by `scripts/build-wasbas-speech.mjs`. The licence of every crate compiled into them, the Phonon model credit and the CC BY-NC 4.0 and Apache-2.0 texts are in `wasbas-speech-LICENSES.txt`.',
  '',
].join('\n');
```

- [ ] **Step 5: Add the files to the outputs and the manifest.** Replace `  ...cactusFiles,` with:

```js
  ...cactusFiles,
  ...speechFiles,
```

  Replace this line:

```js
outputs.set('manifest.json', Buffer.from(JSON.stringify({ ...PINS, cactus: CACTUS.version, files }, null, 2) + '\n'));
```

  with this line:

```js
outputs.set('manifest.json', Buffer.from(JSON.stringify({ ...PINS, cactus: CACTUS.version, speech: SPEECH.ptts, files }, null, 2) + '\n'));
```

- [ ] **Step 6: Update the header comment.** Replace this text:

```js
// - cactus.js and cactus.wasm: the pinned Cactus 4.2.2 WebAssembly engine, copied byte for byte and checked here;
```

  with this text:

```js
// - cactus.js and cactus.wasm: the pinned Cactus 4.2.2 WebAssembly engine, copied byte for byte and checked here;
// - wasbas-speech.wasm, wasbas-speech-relaxed.wasm and wasbas-speech-LICENSES.txt: the speech engine, built by
//   scripts/build-wasbas-speech.mjs (needs Rust) and checked here against the SPEECH pins;
```

- [ ] **Step 7: Regenerate the vendor outputs.** Run `npm run build:wasbas-vendor`, then `npm run check:wasbas-vendor`.
  The second command must print `wasbas vendor: <n> files current (three 0.187.0, rapier 0.21.0, esbuild 0.28.2)`.
  `git status --short ui/js/vendor/wasbas` must show only `manifest.json` and `LICENSES.txt` changed. If any other
  bundle changed, the local `node_modules` differs from the pins: restore those files with `git checkout -- <file>`,
  run `npm ci`, and repeat.
- [ ] **Step 8: Write `internal/wasbas/speech/catalog.go`.** Fill in the `Files` map from the lines that Task 4
  printed under `EngineInfo.Files`.

```go
// Package speech holds the pins of the WasBas speech engine (wasbas-speech.wasm, Phonon text to speech, built from
// tools/wasbas-speech) and runs the plain module under wazero.
package speech

import (
	"crypto/sha256"
	"encoding/hex"
	"errors"
)

// File is one pinned file: its exact size and SHA-256 (lower-case hex).
type File struct {
	Size   int64
	SHA256 string
}

// Build describes the vendored speech engine build.
type Build struct {
	ABI   int             // wb_abi_version of the modules
	Ptts  string          // gradium-ai/xn-ptts tag the modules are built from
	Files map[string]File // "wasbas-speech.wasm", "wasbas-speech-relaxed.wasm", "wasbas-speech-LICENSES.txt"
}

// EngineInfo is the pinned build: the SPEECH block of scripts/build-wasbas-vendor.mjs, repeated here. mirror_test.go
// compares it with every other copy.
var EngineInfo = Build{
	ABI:  1,
	Ptts: "v0.10.0",
	Files: map[string]File{
		"wasbas-speech.wasm":         {Size: 0, SHA256: ""},
		"wasbas-speech-relaxed.wasm": {Size: 0, SHA256: ""},
		"wasbas-speech-LICENSES.txt": {Size: 0, SHA256: ""},
	},
}

// CheckEngine verifies a module against its pin. It must pass before any byte of the module is compiled.
func CheckEngine(name string, wasm []byte) error {
	pin, ok := EngineInfo.Files[name]
	if !ok || int64(len(wasm)) != pin.Size {
		return errors.New("speech: engine size differs")
	}
	sum := sha256.Sum256(wasm)
	if hex.EncodeToString(sum[:]) != pin.SHA256 {
		return errors.New("speech: engine checksum differs")
	}
	return nil
}
```

- [ ] **Step 9: Write `internal/wasbas/speech/mirror_test.go`.**

```go
package speech

import (
	"encoding/json"
	"os"
	"path/filepath"
	"testing"
)

var vendorDir = filepath.Join("..", "..", "..", "ui", "js", "vendor", "wasbas")

// pinSources lists every copy of EngineInfo.Files outside this package. Stage 2 adds the SPEECH-BEGIN/END block of
// ui/js/desktop/apps/wasbas/wasbas-speech.js here as one more entry.
var pinSources = []struct {
	name string
	read func() (map[string]File, error)
}{
	{"ui/js/vendor/wasbas/manifest.json", manifestPins},
}

func manifestPins() (map[string]File, error) {
	raw, err := os.ReadFile(filepath.Join(vendorDir, "manifest.json"))
	if err != nil {
		return nil, err
	}
	var m struct {
		Files map[string]struct {
			Bytes  int64  `json:"bytes"`
			SHA256 string `json:"sha256"`
		} `json:"files"`
	}
	if err := json.Unmarshal(raw, &m); err != nil {
		return nil, err
	}
	out := make(map[string]File, len(m.Files))
	for name, f := range m.Files {
		out[name] = File{Size: f.Bytes, SHA256: f.SHA256}
	}
	return out, nil
}

// TestSpeechPinsMirror checks that every copy of the speech engine pins equals EngineInfo. The manifest is written
// from the SPEECH block of scripts/build-wasbas-vendor.mjs, which npm run check:wasbas-vendor keeps current.
func TestSpeechPinsMirror(t *testing.T) {
	if len(EngineInfo.Files) != 3 {
		t.Fatalf("EngineInfo pins %d files, want 3", len(EngineInfo.Files))
	}
	for _, src := range pinSources {
		got, err := src.read()
		if err != nil {
			t.Fatalf("%s: %v", src.name, err)
		}
		for name, want := range EngineInfo.Files {
			if g, ok := got[name]; !ok || g != want {
				t.Errorf("%s: %s = %+v (present %v), want %+v", src.name, name, g, ok, want)
			}
		}
	}
}
```

- [ ] **Step 10: Run the mirror test.** `go test ./internal/wasbas/speech -run '(?i)SpeechPinsMirror' -count=1 -v` must
  print `--- PASS: TestSpeechPinsMirror` and `ok`.
- [ ] **Step 11: Add the AGENTS rule.** In `internal/wasbas/AGENTS.md`, insert this new line directly after line 53
  (the line that starts `- The \`MODELS\` block of`):

```markdown
- Speech engine pins: `wasbas-speech.wasm`, `wasbas-speech-relaxed.wasm` and `wasbas-speech-LICENSES.txt` in `ui/js/vendor/wasbas/` are pinned by the `SPEECH` block of `scripts/build-wasbas-vendor.mjs` and by `speech/catalog.go`; `speech/mirror_test.go` compares them with `manifest.json`. `npm run build:wasbas-speech` (Rust 1.99.1) rebuilds the three files and prints the new pins. Change the files and both pin copies together, then run `npm run build:wasbas-vendor`.
```

- [ ] **Step 12: Check the change set.** Run `node .gitnexus/run.cjs detect-changes --scope all --repo .`.
- [ ] **Step 13: Commit.** On `index.lock`, wait 10 s and retry up to six times; never delete it.

```
bash /c/disposable/wasbas/cactus/tools/commit-paths.sh -m "feat(wasbas): pin the speech engine in the vendor manifest and Go" -- scripts/build-wasbas-vendor.mjs ui/js/vendor/wasbas/manifest.json ui/js/vendor/wasbas/LICENSES.txt internal/wasbas/speech/catalog.go internal/wasbas/speech/mirror_test.go internal/wasbas/AGENTS.md
```

**Checkpoint batch 2:** `npm run check:wasbas-vendor` prints `... files current ...`.
`go test ./internal/wasbas/speech -count=1` prints `ok`.

---

## Batch 3 — Licence files (can run in parallel with batch 4)

### Task 6: Inventory rows

**Files:** modify `licences/THIRD_PARTY_LIBRARIES.md`, `licences/THIRD_PARTY_NOTICES.md` and `licences/UEBERSICHT.md`.
The existing Phonon paragraphs, the RB-338 module and the WasBas engines appear in all three files, so the speech
engine goes into all three. `UEBERSICHT.md` is the German listing (`licences/AGENTS.md:43`), so its rows are German.

- [ ] **Step 1: Check that the files are clean.** `git status --short -- licences` must print nothing for the three
  files.
- [ ] **Step 2: THIRD_PARTY_LIBRARIES.md.** After line 35 (`as separate local speech resources. See [provenance and
  attribution](../documentation/phonon.md).`), insert an empty line and this paragraph:

```markdown
The WasBas speech engine (`ui/js/vendor/wasbas/wasbas-speech.wasm` and `wasbas-speech-relaxed.wasm`) is AuraGo's crate
`tools/wasbas-speech` (MIT OR Apache-2.0) compiled to WebAssembly with Gradium's `ptts` 0.10.0 (MIT OR Apache-2.0,
gradium-ai/xn-ptts tag v0.10.0) and its Rust dependencies. The licence of every compiled-in crate ships in
`wasbas-speech-LICENSES.txt`. The modules contain no weights; they load the Phonon speech resources above. Binaryen
132.0.0 (Apache-2.0) optimizes them at build time and is not shipped.
```

- [ ] **Step 3: THIRD_PARTY_NOTICES.md.** After line 101 (the paragraph that starts `[LiquidAI LFM3 1.7B Q4_K_M]`),
  insert an empty line and this section:

```markdown
## WasBas speech engine

`ui/js/vendor/wasbas/wasbas-speech.wasm` and `wasbas-speech-relaxed.wasm` are AuraGo's crate `tools/wasbas-speech`,
derived from the ptts-wasm binding of [gradium-ai/xn-ptts](https://github.com/gradium-ai/xn-ptts) and licensed MIT OR
Apache-2.0. They are compiled with Gradium's `ptts` 0.10.0 (tag v0.10.0, commit
`c654722920dc1e1d5f54e5a68baca2ac063c8de3`, MIT OR Apache-2.0) and its Rust dependencies, under MIT, Apache-2.0,
BSD-2-Clause, BSD-3-Clause, ISC, Zlib and Unicode-3.0. `scripts/build-wasbas-speech.mjs` writes every crate's licence
text, the Phonon model credit and the CC BY-NC 4.0 and Apache-2.0 texts into
`ui/js/vendor/wasbas/wasbas-speech-LICENSES.txt`. The modules contain no model weights. The Phonon weights stay CC
BY-NC 4.0, noncommercial only (see [Gradium Phonon speech resources](#gradium-phonon-speech-resources)). Binaryen
132.0.0 (Apache-2.0) runs `wasm-opt` at build time and is not distributed.
```

- [ ] **Step 4: UEBERSICHT.md, desktop table.** After line 143 (the row `| WasBas GGUF | ...`), insert this row:

```markdown
| WasBas-Sprachausgabe | Gradium Phonon `ptts` 0.10.0 mit seinen Rust-Abhängigkeiten (Rust→WebAssembly, `tools/wasbas-speech`) | MIT OR Apache-2.0; Abhängigkeiten MIT, Apache-2.0, BSD, ISC, Zlib, Unicode-3.0, Texte in `ui/js/vendor/wasbas/wasbas-speech-LICENSES.txt`. Die Gewichte stehen unter CC BY-NC 4.0 (nur nichtkommerziell) und liegen nicht in den Modulen; siehe Abschnitt Phonon-Sprachausgabe. |
```

- [ ] **Step 5: UEBERSICHT.md, build packages.** Replace this text:

```markdown
`headroom-ai` 0.39.1 (Apache-2.0), `stats.js` 0.17.0 (MIT), `rollup` (MIT, nur Build).
```

  with this text:

```markdown
`headroom-ai` 0.39.1 (Apache-2.0), `stats.js` 0.17.0 (MIT), `rollup` (MIT, nur Build),
`binaryen` 132.0.0 (Apache-2.0, nur Build der WasBas-Sprachausgabe).
```

- [ ] **Step 6: Check the change set.** Run `node .gitnexus/run.cjs detect-changes --scope all --repo .`.
- [ ] **Step 7: Commit.** On `index.lock`, wait 10 s and retry up to six times; never delete it.

```
bash /c/disposable/wasbas/cactus/tools/commit-paths.sh -m "docs(licences): list the WasBas speech engine and binaryen" -- licences/THIRD_PARTY_LIBRARIES.md licences/THIRD_PARTY_NOTICES.md licences/UEBERSICHT.md
```

**Checkpoint batch 3:** `git grep -n "wasbas-speech-LICENSES.txt" -- licences` lists all three files.

---

## Batch 4 — wazero engine and references

### Task 7: Minimal wazero engine

**Files:** create `internal/wasbas/speech/engine.go`.

- [ ] **Step 1: Write `internal/wasbas/speech/engine.go`.**

```go
package speech

import (
	"context"
	"encoding/binary"
	"errors"
	"fmt"
	"io"
	"math"
	"runtime"

	"github.com/tetratelabs/wazero"
	"github.com/tetratelabs/wazero/api"
)

// Limits and the fixed generation settings of spec 4.1.
const (
	MemoryPages = 4096         // 256 MiB; the plain module peaked at 152 MB in the probe
	MaxSamples  = 24000 * 600  // ten minutes of 24 kHz audio
	Temperature = float32(0.3) // spec 4.1: fixed, so the same text, voice and engine give the same audio
	Seed        = uint64(4242424242424242)

	stepFrames   = 2
	lastErrorCap = 4096
)

var exportNames = []string{"wb_abi_version", "wb_alloc", "wb_free", "wb_last_error", "tts_load", "tts_add_voice", "tts_start", "tts_next_chunk", "tts_steps", "tts_pcm_len", "tts_levels", "tts_levels_len", "tts_resample16", "tts_stop", "tts_frame_len"}

// cache shares compiled code between engines of one process.
var cache = wazero.NewCompilationCache()

// Supported reports whether the module can run: wazero's compiler exists only on amd64 and arm64.
func Supported() bool { return runtime.GOARCH == "amd64" || runtime.GOARCH == "arm64" }

// Sound is one synthesized text.
type Sound struct {
	PCM24  []float32 // 24 kHz mono
	PCM16  []float32 // the 16 kHz copy (tts_resample16)
	Levels []float32 // one value per 20 ms
	Chunks int
}

// Engine is one instance of the plain module with its own runtime. Everything the module returns is checked: every
// pointer and length is compared with the memory size before a read, and no call can panic into the caller.
type Engine struct {
	rt      wazero.Runtime
	mod     api.Module
	fns     map[string]api.Function
	weights io.ReaderAt // set only while tts_load runs
	size    int64
	readErr error
	dead    bool
}

// New checks the module against its pin, compiles and instantiates it.
func New(ctx context.Context, wasm []byte) (*Engine, error) {
	if !Supported() {
		return nil, errors.New("speech: the wazero compiler does not run on " + runtime.GOARCH)
	}
	if err := CheckEngine("wasbas-speech.wasm", wasm); err != nil {
		return nil, err
	}
	e := &Engine{fns: make(map[string]api.Function, len(exportNames))}
	cfg := wazero.NewRuntimeConfigCompiler().WithCoreFeatures(api.CoreFeaturesV2).WithMemoryLimitPages(MemoryPages).WithCompilationCache(cache)
	e.rt = wazero.NewRuntimeWithConfig(ctx, cfg)
	vt := api.ValueTypeI32
	if _, err := e.rt.NewHostModuleBuilder("env").NewFunctionBuilder().
		WithGoModuleFunction(api.GoModuleFunc(e.hostRead), []api.ValueType{vt, vt, vt}, []api.ValueType{vt}).
		Export("host_read").Instantiate(ctx); err != nil {
		e.Close()
		return nil, fmt.Errorf("speech: host module: %w", err)
	}
	cm, err := e.rt.CompileModule(ctx, wasm)
	if err != nil {
		e.Close()
		return nil, fmt.Errorf("speech: compile: %w", err)
	}
	mod, err := e.rt.InstantiateModule(ctx, cm, wazero.NewModuleConfig().WithName("").WithStartFunctions())
	if err != nil {
		e.Close()
		return nil, fmt.Errorf("speech: instantiate: %w", err)
	}
	e.mod = mod
	for _, name := range exportNames {
		f := mod.ExportedFunction(name)
		if f == nil {
			e.Close()
			return nil, fmt.Errorf("speech: export %s missing", name)
		}
		e.fns[name] = f
	}
	v, err := e.call(ctx, "wb_abi_version")
	if err != nil || uint32(v) != uint32(EngineInfo.ABI) {
		e.Close()
		return nil, fmt.Errorf("speech: module ABI %d, want %d (%v)", uint32(v), EngineInfo.ABI, err)
	}
	return e, nil
}

// Close releases the runtime. It is safe to call more than once.
func (e *Engine) Close() error {
	if e == nil || e.rt == nil {
		return nil
	}
	e.dead = true
	err := e.rt.Close(context.Background())
	e.rt, e.mod = nil, nil
	return err
}

// hostRead is env.host_read: it copies up to len bytes of the weights at offset to dst and returns the count.
func (e *Engine) hostRead(_ context.Context, m api.Module, stack []uint64) {
	off, dst, n := int64(uint32(stack[0])), uint32(stack[1]), uint32(stack[2])
	stack[0] = 0
	if e.weights == nil || n == 0 || off >= e.size {
		return
	}
	if rest := e.size - off; int64(n) > rest {
		n = uint32(rest)
	}
	buf, ok := m.Memory().Read(dst, n)
	if !ok {
		e.readErr = errors.New("speech: host_read target outside the memory")
		return
	}
	got, err := e.weights.ReadAt(buf, off)
	if err != nil && got < len(buf) && e.readErr == nil {
		e.readErr = fmt.Errorf("speech: read weights at %d: %w", off, err)
	}
	stack[0] = uint64(uint32(got))
}

// call runs one export; it returns errors and never panics. A failed call kills the instance.
func (e *Engine) call(ctx context.Context, name string, args ...uint64) (res uint64, err error) {
	defer func() {
		if r := recover(); r != nil {
			e.dead = true
			res, err = 0, fmt.Errorf("speech: %s: panic: %v", name, r)
		}
	}()
	if e.dead || e.mod == nil || e.mod.IsClosed() {
		e.dead = true
		return 0, fmt.Errorf("speech: %s: engine closed", name)
	}
	r, cerr := e.fns[name].Call(ctx, args...)
	if cerr != nil {
		e.dead = true
		return 0, fmt.Errorf("speech: %s: %w", name, cerr)
	}
	if len(r) > 0 {
		return r[0], nil
	}
	return 0, nil
}

func signed(v uint64) int32 { return int32(uint32(v)) }

// view returns n bytes at ptr, aliasing the memory, after checking them against the memory size.
func (e *Engine) view(ptr, n uint32) ([]byte, error) {
	mem := e.mod.Memory()
	if mem == nil || uint64(ptr)+uint64(n) > uint64(mem.Size()) {
		e.dead = true
		return nil, errors.New("speech: pointer outside the memory")
	}
	b, ok := mem.Read(ptr, n)
	if !ok {
		e.dead = true
		return nil, errors.New("speech: pointer outside the memory")
	}
	return b, nil
}

type block struct{ ptr, n uint32 }

// put copies b into a wb_alloc block.
func (e *Engine) put(ctx context.Context, b []byte) (block, error) {
	if uint64(len(b)) >= uint64(MemoryPages)*65536 {
		return block{}, errors.New("speech: input larger than the memory")
	}
	r, err := e.call(ctx, "wb_alloc", uint64(len(b)))
	if err != nil {
		return block{}, err
	}
	blk := block{uint32(r), uint32(len(b))}
	if blk.ptr == 0 {
		return block{}, errors.New("speech: out of memory")
	}
	dst, err := e.view(blk.ptr, blk.n)
	if err != nil {
		return block{}, err
	}
	copy(dst, b)
	return blk, nil
}

// free gives a block back; a dead instance is left alone. The context cannot end the call.
func (e *Engine) free(ctx context.Context, blk block) {
	if blk.ptr != 0 && !e.dead {
		_, _ = e.call(context.WithoutCancel(ctx), "wb_free", uint64(blk.ptr), uint64(blk.n))
	}
}

// errorText reads wb_last_error, bounded; "" when there is none or it cannot be read.
func (e *Engine) errorText(ctx context.Context) string {
	r, err := e.call(context.WithoutCancel(ctx), "wb_last_error", 0, 0)
	n := uint32(r)
	if err != nil || n == 0 {
		return ""
	}
	n = min(n, lastErrorCap)
	blk, err := e.put(ctx, make([]byte, n))
	if err != nil {
		return ""
	}
	defer e.free(ctx, blk)
	if _, err := e.call(context.WithoutCancel(ctx), "wb_last_error", uint64(blk.ptr), uint64(n)); err != nil {
		return ""
	}
	b, err := e.view(blk.ptr, n)
	if err != nil {
		return ""
	}
	return string(b)
}

func (e *Engine) moduleError(ctx context.Context, what string) error {
	if msg := e.errorText(ctx); msg != "" {
		return fmt.Errorf("speech: %s: %s", what, msg)
	}
	return fmt.Errorf("speech: %s failed", what)
}

// readFloats copies n little-endian float32 values at p out of the memory.
func (e *Engine) readFloats(p uint32, n int) ([]float32, error) {
	if n < 0 || uint64(n)*4 > uint64(math.MaxUint32) {
		return nil, errors.New("speech: length out of range")
	}
	b, err := e.view(p, uint32(n)*4)
	if err != nil {
		return nil, err
	}
	out := make([]float32, n)
	for i := range out {
		out[i] = math.Float32frombits(binary.LittleEndian.Uint32(b[i*4:]))
	}
	return out, nil
}

// result reads the float array at p whose length the export lenFn reports; more than max values is a fault.
func (e *Engine) result(ctx context.Context, p uint32, lenFn string, max int) ([]float32, error) {
	r, err := e.call(ctx, lenFn)
	if err != nil {
		return nil, err
	}
	n := int(uint32(r))
	if n > max {
		e.dead = true
		return nil, fmt.Errorf("speech: %s = %d, more than %d", lenFn, n, max)
	}
	if n == 0 {
		return nil, nil
	}
	return e.readFloats(p, n)
}

// Load loads the whole model (part 0). The module reads the weights through host_read only while this call runs.
func (e *Engine) Load(ctx context.Context, weights io.ReaderAt, size int64, tokenizer, config []byte) error {
	if size <= 0 || size > math.MaxUint32 {
		return fmt.Errorf("speech: weights of %d bytes", size)
	}
	tok, err := e.put(ctx, tokenizer)
	if err != nil {
		return err
	}
	defer e.free(ctx, tok)
	cfg, err := e.put(ctx, config)
	if err != nil {
		return err
	}
	defer e.free(ctx, cfg)
	e.weights, e.size, e.readErr = weights, size, nil
	r, err := e.call(ctx, "tts_load", 0, uint64(size), uint64(tok.ptr), uint64(tok.n), uint64(cfg.ptr), uint64(cfg.n))
	e.weights = nil
	if err != nil {
		return err
	}
	if e.readErr != nil {
		return e.readErr
	}
	if signed(r) != 0 {
		return e.moduleError(ctx, "load")
	}
	return nil
}

// AddVoice prompts a voice from its safetensors bytes and returns its index.
func (e *Engine) AddVoice(ctx context.Context, voice []byte) (int32, error) {
	blk, err := e.put(ctx, voice)
	if err != nil {
		return 0, err
	}
	defer e.free(ctx, blk)
	r, err := e.call(ctx, "tts_add_voice", uint64(blk.ptr), uint64(blk.n))
	if err != nil {
		return 0, err
	}
	if signed(r) < 0 {
		return 0, e.moduleError(ctx, "voice")
	}
	return signed(r), nil
}

// Synthesize speaks one text with a prompted voice (or none when voice < 0) at the fixed temperature and seed.
func (e *Engine) Synthesize(ctx context.Context, voice int32, lang, text string) (*Sound, error) {
	tb, err := e.put(ctx, []byte(text))
	if err != nil {
		return nil, err
	}
	defer e.free(ctx, tb)
	lb, err := e.put(ctx, []byte(lang))
	if err != nil {
		return nil, err
	}
	defer e.free(ctx, lb)
	r, err := e.call(ctx, "tts_start", uint64(uint32(voice)), uint64(tb.ptr), uint64(tb.n), uint64(lb.ptr), uint64(lb.n), api.EncodeF32(Temperature), Seed)
	if err != nil {
		return nil, err
	}
	if signed(r) < 0 {
		return nil, e.moduleError(ctx, "text")
	}
	fl, err := e.call(ctx, "tts_frame_len")
	if err != nil {
		return nil, err
	}
	frame := int(uint32(fl))
	if frame <= 0 || frame > 48000 {
		return nil, fmt.Errorf("speech: frame length %d", frame)
	}
	s := &Sound{}
chunks:
	for {
		b, err := e.call(ctx, "tts_next_chunk")
		if err != nil {
			return nil, err
		}
		switch budget := signed(b); {
		case budget == -1:
			break chunks
		case budget < 0:
			return nil, e.moduleError(ctx, "chunk")
		}
		s.Chunks++
		for {
			p, err := e.call(ctx, "tts_steps", stepFrames)
			if err != nil {
				return nil, err
			}
			if uint32(p) == 0 {
				if msg := e.errorText(ctx); msg != "" {
					return nil, fmt.Errorf("speech: steps: %s", msg)
				}
				break
			}
			pcm, err := e.result(ctx, uint32(p), "tts_pcm_len", stepFrames*frame)
			if err != nil {
				return nil, err
			}
			lp, err := e.call(ctx, "tts_levels")
			if err != nil {
				return nil, err
			}
			levels, err := e.result(ctx, uint32(lp), "tts_levels_len", len(pcm))
			if err != nil {
				return nil, err
			}
			s.PCM24 = append(s.PCM24, pcm...)
			s.Levels = append(s.Levels, levels...)
			if len(s.PCM24) > MaxSamples {
				_, _ = e.call(ctx, "tts_stop")
				return nil, errors.New("speech: the text gives more than ten minutes of audio")
			}
		}
	}
	pcm16, err := e.resample16(ctx, s.PCM24)
	if err != nil {
		return nil, err
	}
	s.PCM16 = pcm16
	return s, nil
}

// resample16 returns the module's 16 kHz copy: floor(2n/3) samples.
func (e *Engine) resample16(ctx context.Context, pcm []float32) ([]float32, error) {
	want := len(pcm) * 2 / 3
	if want == 0 {
		return nil, nil
	}
	raw := make([]byte, 4*len(pcm))
	for i, v := range pcm {
		binary.LittleEndian.PutUint32(raw[i*4:], math.Float32bits(v))
	}
	blk, err := e.put(ctx, raw)
	if err != nil {
		return nil, err
	}
	defer e.free(ctx, blk)
	p, err := e.call(ctx, "tts_resample16", uint64(blk.ptr), uint64(len(pcm)))
	if err != nil {
		return nil, err
	}
	if uint32(p) == 0 {
		return nil, e.moduleError(ctx, "resample")
	}
	return e.readFloats(uint32(p), want)
}
```

- [ ] **Step 2: Vet.** `go vet ./internal/wasbas/speech` must print nothing, and
  `go test ./internal/wasbas/speech -count=1` must print `ok`.
- [ ] **Step 3: Check the change set.** Run `node .gitnexus/run.cjs detect-changes --scope all --repo .`.
- [ ] **Step 4: Commit.** On `index.lock`, wait 10 s and retry up to six times; never delete it.

```
bash /c/disposable/wasbas/cactus/tools/commit-paths.sh -m "feat(wasbas): run the speech engine under wazero" -- internal/wasbas/speech/engine.go
```

### Task 8: Node reference script, error smoke and digest file

**Files:** create `scripts/wasbas/speech-reference.mjs` and `internal/wasbas/testdata/speech/reference.json`
(generated).

How the two sides compare: `reference.json` holds the SHA-256 of the little-endian float32 bytes of every sound. A
one-bit difference therefore fails, no audio is committed, and the Go test recomputes the same digests under wazero.

- [ ] **Step 1: Write `scripts/wasbas/speech-reference.mjs`.**

```js
// Speech engine references (spec section 11, "Real model, Node + wazero").
//   node scripts/wasbas/speech-reference.mjs          error smoke of the vendored modules (always, no model); with
//                                                     WASBAS_SPEECH_DIR set to a Phonon bundle folder (model/, voices/)
//                                                     the reference cases, compared with reference.json
//   node scripts/wasbas/speech-reference.mjs --write  the same, but (re)writes reference.json
// reference.json holds the SHA-256 of the little-endian float32 bytes of every sound, so a one-bit difference fails
// and no audio is committed; internal/wasbas/speech/reference_test.go recomputes the digests under wazero. Each case
// also checks that the two-half path (tts_step_latents + tts_decode) gives the bits of tts_steps, in one instance and
// across a part-0 and a part-1 instance.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const VENDOR = path.join(ROOT, 'ui', 'js', 'vendor', 'wasbas');
const REF = path.join(ROOT, 'internal', 'wasbas', 'testdata', 'speech', 'reference.json');
const WRITE = process.argv.includes('--write');
const TEMPERATURE = 0.3;
const SEED = 4242424242424242n;
const LDIM = 32;
const CASES = [
  {
    name: 'de',
    voice: 'voices/2A2fFf8SkDEJ8nzx.safetensors',
    lang: 'de',
    text: 'Guten Morgen. Heute bauen wir ein kleines Spiel in BASIC. Zuerst zeichnen wir einen Raumgleiter, dann lassen wir Sterne vorbeiziehen, und am Ende zählt der Bildschirm die Punkte. Wer zehn Sterne fängt, gewinnt die Runde.',
  },
  { name: 'en', voice: 'voices/NbpkqMVS3CJeq2j8.safetensors', lang: 'en', text: 'Hello there. Today we build a small game in BASIC.' },
];

const sha = (b) => createHash('sha256').update(b).digest('hex');
const f32sha = (a) => sha(Buffer.from(a.buffer, a.byteOffset, a.byteLength));
const fail = (msg) => {
  console.error('speech reference: ' + msg);
  process.exit(1);
};
const assert = (ok, msg) => {
  if (!ok) fail(msg);
};

function concat(parts) {
  const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

// instantiate gives the ABI helpers of one module instance whose host_read serves `weights` (or nothing).
async function instantiate(wasm, weights) {
  let x = null;
  const env = {
    host_read(off, dst, len) {
      off >>>= 0;
      dst >>>= 0;
      len >>>= 0;
      if (!weights || off >= weights.length) return 0;
      const n = Math.min(len, weights.length - off);
      new Uint8Array(x.memory.buffer, dst, n).set(weights.subarray(off, off + n));
      return n;
    },
  };
  const { instance } = await WebAssembly.instantiate(wasm, { env });
  x = instance.exports;
  const put = (bytes) => {
    const p = x.wb_alloc(bytes.length) >>> 0;
    new Uint8Array(x.memory.buffer).set(bytes, p);
    return [p, bytes.length];
  };
  const free = (b) => x.wb_free(b[0], b[1]);
  const error = () => {
    const n = x.wb_last_error(0, 0) >>> 0;
    if (!n) return '';
    const b = put(new Uint8Array(n));
    x.wb_last_error(b[0], n);
    const text = Buffer.from(new Uint8Array(x.memory.buffer, b[0], n)).toString('utf8');
    free(b);
    return text;
  };
  const floats = (p, n) => new Float32Array(x.memory.buffer.slice(p, p + n * 4));
  return { x, put, free, error, floats };
}

function load(e, part, tok, cfg, weightsLen) {
  const t = e.put(tok);
  const c = e.put(cfg);
  const r = e.x.tts_load(part, weightsLen, t[0], t[1], c[0], c[1]);
  e.free(t);
  e.free(c);
  assert(r === 0, `tts_load part ${part}: ${e.error()}`);
}

function addVoice(e, bytes) {
  const b = e.put(bytes);
  const i = e.x.tts_add_voice(b[0], b[1]);
  e.free(b);
  assert(i >= 0, 'tts_add_voice: ' + e.error());
  return i;
}

// synth speaks one case on e. mode 'steps' uses tts_steps; 'halves' runs tts_step_latents on e and tts_decode on dec.
function synth(e, voice, c, mode, dec) {
  const text = e.put(Buffer.from(c.text, 'utf8'));
  const lang = e.put(Buffer.from(c.lang, 'utf8'));
  const n = e.x.tts_start(voice, text[0], text[1], lang[0], lang[1], TEMPERATURE, SEED);
  e.free(text);
  e.free(lang);
  assert(n >= 0, 'tts_start: ' + e.error());
  const pcm = [];
  const levels = [];
  let chunks = 0;
  for (;;) {
    const budget = e.x.tts_next_chunk();
    if (budget === -1) break;
    assert(budget >= 0, 'tts_next_chunk: ' + e.error());
    chunks++;
    if (mode === 'halves') assert(dec.x.tts_decode_begin() === 0, 'tts_decode_begin: ' + dec.error());
    for (;;) {
      if (mode === 'steps') {
        const p = e.x.tts_steps(2) >>> 0;
        if (!p) {
          assert(!e.error(), 'tts_steps: ' + e.error());
          break;
        }
        pcm.push(e.floats(p, e.x.tts_pcm_len() >>> 0));
        levels.push(e.floats(e.x.tts_levels() >>> 0, e.x.tts_levels_len() >>> 0));
      } else {
        const p = e.x.tts_step_latents(2) >>> 0;
        if (!p) {
          assert(!e.error(), 'tts_step_latents: ' + e.error());
          break;
        }
        const lat = e.floats(p, e.x.tts_latent_len() >>> 0);
        const b = dec.put(new Uint8Array(lat.buffer));
        const q = dec.x.tts_decode(b[0], lat.length / LDIM) >>> 0;
        dec.free(b);
        assert(q, 'tts_decode: ' + dec.error());
        pcm.push(dec.floats(q, dec.x.tts_pcm_len() >>> 0));
        levels.push(dec.floats(dec.x.tts_levels() >>> 0, dec.x.tts_levels_len() >>> 0));
      }
    }
  }
  return { pcm: concat(pcm), levels: concat(levels), chunks };
}

function resample16(e, pcm) {
  const want = Math.floor((pcm.length * 2) / 3);
  const b = e.put(new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength));
  const p = e.x.tts_resample16(b[0], pcm.length) >>> 0;
  e.free(b);
  assert(p || !want, 'tts_resample16: ' + e.error());
  return e.floats(p, want);
}

// smoke needs no model: both modules import only env.host_read, and garbage gives readable errors.
async function smoke(plain) {
  for (const name of ['wasbas-speech.wasm', 'wasbas-speech-relaxed.wasm']) {
    const mod = await WebAssembly.compile(readFileSync(path.join(VENDOR, name)));
    const imports = JSON.stringify(WebAssembly.Module.imports(mod));
    assert(imports === JSON.stringify([{ module: 'env', name: 'host_read', kind: 'function' }]), `${name} imports ${imports}`);
  }
  const e = await instantiate(plain, null);
  assert(e.x.wb_abi_version() === 1, 'ABI version ' + e.x.wb_abi_version());
  const t = e.put(Buffer.from('Hallo'));
  const l = e.put(Buffer.from('de'));
  assert(e.x.tts_start(-1, t[0], t[1], l[0], l[1], TEMPERATURE, SEED) === -1, 'tts_start without a model must fail');
  assert(e.error() === 'no model loaded', 'tts_start error: ' + e.error());
  const c = e.put(Buffer.from('{}'));
  assert(e.x.tts_load(0, 0, 0, 0, c[0], c[1]) === -1, 'tts_load with an empty config must fail');
  assert(/cannot parse config\.json/.test(e.error()), 'tts_load error: ' + e.error());
  console.log('speech smoke: ok (imports, ABI version, no model, bad config.json)');
}

const plain = readFileSync(path.join(VENDOR, 'wasbas-speech.wasm'));
await smoke(plain);
const dir = process.env.WASBAS_SPEECH_DIR;
if (!dir) {
  console.log('speech reference: skipped (set WASBAS_SPEECH_DIR to a Phonon bundle folder)');
  process.exit(0);
}
const weights = readFileSync(path.join(dir, 'model', 'model.q8.gguf'));
const tok = readFileSync(path.join(dir, 'model', 'tokenizer.json'));
const cfg = readFileSync(path.join(dir, 'model', 'config.json'));
const full = await instantiate(plain, weights);
load(full, 0, tok, cfg, weights.length);
const mimi = await instantiate(plain, weights);
load(mimi, 1, new Uint8Array(0), cfg, weights.length);
const voices = new Map();
const out = { engine: { file: 'wasbas-speech.wasm', sha256: sha(plain) }, model: { sha256: sha(weights) }, temperature: TEMPERATURE, seed: SEED.toString(), cases: [] };
for (const c of CASES) {
  if (!voices.has(c.voice)) voices.set(c.voice, addVoice(full, readFileSync(path.join(dir, c.voice))));
  const v = voices.get(c.voice);
  const a = synth(full, v, c, 'steps');
  const b = synth(full, v, c, 'halves', full);
  const d = synth(full, v, c, 'halves', mimi);
  for (const [what, r] of [['two halves in one instance', b], ['part 0 + part 1', d]]) {
    assert(f32sha(r.pcm) === f32sha(a.pcm) && f32sha(r.levels) === f32sha(a.levels), `${c.name}: ${what} differ from tts_steps`);
  }
  if (c.name === 'de') assert(a.chunks >= 2, 'case de has one chunk; lengthen its text so that chunk changes are covered');
  const pcm16 = resample16(full, a.pcm);
  out.cases.push({ ...c, chunks: a.chunks, samples: a.pcm.length, pcm_sha256: f32sha(a.pcm), levels: a.levels.length, levels_sha256: f32sha(a.levels), samples16: pcm16.length, pcm16_sha256: f32sha(pcm16) });
}
if (WRITE) {
  mkdirSync(path.dirname(REF), { recursive: true });
  writeFileSync(REF, JSON.stringify(out, null, 2) + '\n');
  console.log(`speech reference: wrote ${path.relative(ROOT, REF)} (${out.cases.map((c) => `${c.name} ${c.samples} samples, ${c.chunks} chunks`).join('; ')})`);
} else {
  const want = JSON.parse(readFileSync(REF, 'utf8'));
  assert(want.engine.sha256 === out.engine.sha256, 'reference.json was written for another engine build; rerun with --write');
  assert(want.model.sha256 === out.model.sha256, 'the model differs from the one reference.json was written with');
  assert(JSON.stringify(want.cases) === JSON.stringify(out.cases), 'the cases differ from reference.json');
  console.log(`speech reference: ${out.cases.map((c) => c.name).join(', ')} match reference.json; two halves and part 0 + part 1 equal tts_steps`);
}
```

- [ ] **Step 2: Smoke without a model.** Run `node scripts/wasbas/speech-reference.mjs`. It must print
  `speech smoke: ok (imports, ABI version, no model, bad config.json)` and then
  `speech reference: skipped (set WASBAS_SPEECH_DIR to a Phonon bundle folder)`.
- [ ] **Step 3: Write the digests.** Run
  `WASBAS_SPEECH_DIR=C:/Users/Andi/Documents/repo/AuraGo/deploy/phonon node scripts/wasbas/speech-reference.mjs --write`.
  It must print `speech reference: wrote internal/wasbas/testdata/speech/reference.json (de <n> samples, <k> chunks; en ...)`
  with k ≥ 2 for de.
  - If a halves check fails, the bit-identity claim of spec 4.2 does not hold. Stop and report the failing case with
    the first differing sample index. No workaround in this plan.
  - If `de` has one chunk, append the sentence `Danach beginnt die nächste Runde mit neuen Sternen.` to its text and
    rerun.
- [ ] **Step 4: Compare once.** Run the Step 3 command without `--write`. It must print
  `speech reference: de, en match reference.json; two halves and part 0 + part 1 equal tts_steps`.
- [ ] **Step 5: Check the change set.** Run `node .gitnexus/run.cjs detect-changes --scope all --repo .`. Also
  `git status --short deploy/phonon` must show nothing new from this task.
- [ ] **Step 6: Commit.** On `index.lock`, wait 10 s and retry up to six times; never delete it.

```
bash /c/disposable/wasbas/cactus/tools/commit-paths.sh -m "test(wasbas): add the speech engine smoke and Node references" -- scripts/wasbas/speech-reference.mjs internal/wasbas/testdata/speech/reference.json
```

### Task 9: wazero reference test

**Files:** create `internal/wasbas/speech/reference_test.go`.

- [ ] **Step 1: Write `internal/wasbas/speech/reference_test.go`.**

```go
package speech

import (
	"context"
	"crypto/sha256"
	"encoding/binary"
	"encoding/hex"
	"encoding/json"
	"io"
	"math"
	"os"
	"path/filepath"
	"testing"
)

// referenceFile is internal/wasbas/testdata/speech/reference.json, written by scripts/wasbas/speech-reference.mjs.
type referenceFile struct {
	Engine struct {
		File   string `json:"file"`
		SHA256 string `json:"sha256"`
	} `json:"engine"`
	Model struct {
		SHA256 string `json:"sha256"`
	} `json:"model"`
	Cases []referenceCase `json:"cases"`
}

type referenceCase struct {
	Name         string `json:"name"`
	Voice        string `json:"voice"`
	Lang         string `json:"lang"`
	Text         string `json:"text"`
	Chunks       int    `json:"chunks"`
	Samples      int    `json:"samples"`
	PCMSHA256    string `json:"pcm_sha256"`
	Levels       int    `json:"levels"`
	LevelsSHA256 string `json:"levels_sha256"`
	Samples16    int    `json:"samples16"`
	PCM16SHA256  string `json:"pcm16_sha256"`
}

// floatSHA is the SHA-256 of the little-endian float32 bytes, as f32sha of speech-reference.mjs computes it.
func floatSHA(v []float32) string {
	b := make([]byte, 4*len(v))
	for i, f := range v {
		binary.LittleEndian.PutUint32(b[i*4:], math.Float32bits(f))
	}
	s := sha256.Sum256(b)
	return hex.EncodeToString(s[:])
}

func fileSHA(t *testing.T, path string) string {
	t.Helper()
	f, err := os.Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	h := sha256.New()
	if _, err := io.Copy(h, f); err != nil {
		t.Fatal(err)
	}
	return hex.EncodeToString(h.Sum(nil))
}

// TestSpeechReference proves that the plain module gives under wazero the same samples, levels and 16 kHz copy as in
// Node for every reference case. WASBAS_SPEECH_DIR names a Phonon bundle folder (model/, voices/).
func TestSpeechReference(t *testing.T) {
	dir := os.Getenv("WASBAS_SPEECH_DIR")
	if dir == "" {
		t.Skip("set WASBAS_SPEECH_DIR to a Phonon bundle folder")
	}
	if !Supported() {
		t.Skip("the wazero compiler does not run on this platform")
	}
	raw, err := os.ReadFile(filepath.Join("..", "testdata", "speech", "reference.json"))
	if err != nil {
		t.Fatal(err)
	}
	var ref referenceFile
	if err := json.Unmarshal(raw, &ref); err != nil {
		t.Fatal(err)
	}
	wasm, err := os.ReadFile(filepath.Join(vendorDir, "wasbas-speech.wasm"))
	if err != nil {
		t.Fatal(err)
	}
	if sum := sha256.Sum256(wasm); hex.EncodeToString(sum[:]) != ref.Engine.SHA256 {
		t.Fatal("reference.json was written for another engine build; run node scripts/wasbas/speech-reference.mjs --write")
	}
	modelPath := filepath.Join(dir, "model", "model.q8.gguf")
	if got := fileSHA(t, modelPath); got != ref.Model.SHA256 {
		t.Fatalf("model %s has SHA-256 %s; the reference was written with %s", modelPath, got, ref.Model.SHA256)
	}
	tok, err := os.ReadFile(filepath.Join(dir, "model", "tokenizer.json"))
	if err != nil {
		t.Fatal(err)
	}
	cfg, err := os.ReadFile(filepath.Join(dir, "model", "config.json"))
	if err != nil {
		t.Fatal(err)
	}
	f, err := os.Open(modelPath)
	if err != nil {
		t.Fatal(err)
	}
	defer f.Close()
	st, err := f.Stat()
	if err != nil {
		t.Fatal(err)
	}
	ctx := context.Background()
	e, err := New(ctx, wasm)
	if err != nil {
		t.Fatal(err)
	}
	defer e.Close()
	if err := e.Load(ctx, f, st.Size(), tok, cfg); err != nil {
		t.Fatal(err)
	}
	voices := map[string]int32{}
	for _, c := range ref.Cases {
		v, ok := voices[c.Voice]
		if !ok {
			b, err := os.ReadFile(filepath.Join(dir, filepath.FromSlash(c.Voice)))
			if err != nil {
				t.Fatal(err)
			}
			if v, err = e.AddVoice(ctx, b); err != nil {
				t.Fatal(err)
			}
			voices[c.Voice] = v
		}
		s, err := e.Synthesize(ctx, v, c.Lang, c.Text)
		if err != nil {
			t.Fatalf("%s: %v", c.Name, err)
		}
		got := referenceCase{Name: c.Name, Voice: c.Voice, Lang: c.Lang, Text: c.Text, Chunks: s.Chunks,
			Samples: len(s.PCM24), PCMSHA256: floatSHA(s.PCM24), Levels: len(s.Levels), LevelsSHA256: floatSHA(s.Levels),
			Samples16: len(s.PCM16), PCM16SHA256: floatSHA(s.PCM16)}
		if got != c {
			t.Errorf("%s:\n got %+v\nwant %+v", c.Name, got, c)
		}
	}
}
```

- [ ] **Step 2: Run without the model.** `go test ./internal/wasbas/speech -count=1 -v -run '(?i)SpeechReference'` must
  print `--- SKIP: TestSpeechReference`.
- [ ] **Step 3: Run with the model.** Run
  `WASBAS_SPEECH_DIR=C:/Users/Andi/Documents/repo/AuraGo/deploy/phonon go test ./internal/wasbas/speech -count=1 -v -run '(?i)(SpeechReference|SpeechPinsMirror)' -timeout 20m`.
  It must print `--- PASS: TestSpeechReference` and `--- PASS: TestSpeechPinsMirror`. A digest mismatch means that
  Node and wazero differ under 1.99.1 (spec section 14). Stop and report the case and both sample counts.
- [ ] **Step 4: Check the change set.** Run `node .gitnexus/run.cjs detect-changes --scope all --repo .`.
- [ ] **Step 5: Commit.** On `index.lock`, wait 10 s and retry up to six times; never delete it.

```
bash /c/disposable/wasbas/cactus/tools/commit-paths.sh -m "test(wasbas): compare the speech engine under wazero with the Node references" -- internal/wasbas/speech/reference_test.go
```

**Checkpoint batch 4:** `node scripts/wasbas/speech-reference.mjs` prints the smoke line. With `WASBAS_SPEECH_DIR` set,
it prints `... match reference.json ...`, and the Go command of Task 9 Step 3 prints both PASS lines.

---

## Batch 5 — Worker and gate

Where the harness lives and why:
- The worker is the real `ui/js/wasbas/runtime/tts-worker.js`. No check forces a runtime file to be registered:
  - `scripts/wasbas/node-host.mjs:16` lists `RUNTIME_FILES` explicitly;
  - `scripts/test-wasbas.mjs:19-47` lists `BUDGET_FILES` explicitly;
  - `ui/desktop_js_line_budget_test.go:51` walks only `js/desktop` and `js/homedash`;
  - `ui/desktop_wasbas_registration_test.go:324` names files one by one.
- The harness is a Go test in `internal/wasbas/speech` with its page under `testdata/`. Go test binaries may start
  Chrome through rod. This small package keeps the 25-minute maintainer run away from the large `internal/server`
  test binary, and needs no server route.

### Task 10: Speech worker

**Files:** create `ui/js/wasbas/runtime/tts-worker.js`.

- [ ] **Step 1: Write `ui/js/wasbas/runtime/tts-worker.js`.**

```js
// The WasBas speech worker (spec 4.5). It runs wasbas-speech.wasm: part 0 is the whole model (one worker, or pipeline
// stage A), part 1 only the Mimi decoder (pipeline stage B). The runner starts it as a Blob worker that imports this
// file; every byte arrives by postMessage and the worker never fetches. The weights reach the module only through
// env.host_read, which copies from the transferred buffer while tts_load runs; the buffer is dropped afterwards.
//
// Runtime -> worker: init {wasm, part}, model {weights, tokenizer, config}, voice {index, bytes},
//   speak {id, voice, lang, text, kind}, stop {}, port {port}, stats {}.
// Worker -> runtime: ready {rate, frame}, loaded, failed {reason}, chunk {id, budget}, pcm {id, pcm, levels, speed},
//   sound {id, pcm, pcm16}, done {id}, error {id, kind, text, restarted}, stats {mem}.
// stats reports the size of the linear memory (the stage-1 gate reads it). In pipeline mode stage A sends
// line/chunk/latents/end/abort through the port, and stage B posts everything the runtime sees for the line. A trap
// (WebAssembly.RuntimeError) posts an engine error and closes the worker; the runtime starts a new one.
(function (root) {
  'use strict';
  const RATE = 24000;
  const FRAME = 1920;
  const LDIM = 32;
  const TEMPERATURE = 0.3; // spec 4.1: fixed temperature and seed
  const SEED = 4242424242424242n;
  const MAX_VOICES = 6;

  const message = (err) => String((err && err.message) || err);

  function concat(parts) {
    const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of parts) {
      out.set(p, at);
      at += p.length;
    }
    return out;
  }

  // createSpeech instantiates the module and wraps its ABI. Methods throw on failure; an Error with kind 'text'
  // means the text could not be planned.
  async function createSpeech(wasm, part) {
    let weights = null;
    let x = null;
    const env = {
      host_read(off, dst, len) {
        off >>>= 0;
        dst >>>= 0;
        len >>>= 0;
        if (!weights || off >= weights.length) return 0;
        const n = Math.min(len, weights.length - off);
        new Uint8Array(x.memory.buffer, dst, n).set(weights.subarray(off, off + n));
        return n;
      },
    };
    const { instance } = await WebAssembly.instantiate(wasm, { env });
    x = instance.exports;
    if (x.wb_abi_version() !== 1) throw new Error('speech engine ABI ' + x.wb_abi_version() + ', want 1');
    const enc = new TextEncoder();
    const put = (bytes) => {
      const p = x.wb_alloc(bytes.length) >>> 0;
      new Uint8Array(x.memory.buffer).set(bytes, p);
      return [p, bytes.length];
    };
    const free = (b) => x.wb_free(b[0], b[1]);
    const floats = (p, n) => new Float32Array(x.memory.buffer.slice(p, p + n * 4));
    function lastError() {
      const n = x.wb_last_error(0, 0) >>> 0;
      if (!n) return '';
      const b = put(new Uint8Array(n));
      x.wb_last_error(b[0], n);
      const text = new TextDecoder().decode(new Uint8Array(x.memory.buffer, b[0], n));
      free(b);
      return text;
    }
    const fail = (what, kind) => Object.assign(new Error(lastError() || what + ' failed'), { kind: kind || 'engine' });
    const out = (p) => ({ pcm: floats(p, x.tts_pcm_len() >>> 0), levels: floats(x.tts_levels() >>> 0, x.tts_levels_len() >>> 0) });
    return {
      load(buffer, tokenizer, config) {
        weights = new Uint8Array(buffer);
        const t = put(new Uint8Array(tokenizer || 0));
        const c = put(new Uint8Array(config || 0));
        try {
          if (x.tts_load(part, weights.length, t[0], t[1], c[0], c[1]) !== 0) throw fail('load');
        } finally {
          weights = null;
          free(t);
          free(c);
        }
        if ((x.tts_sample_rate() >>> 0) !== RATE || (x.tts_frame_len() >>> 0) !== FRAME) throw new Error('unexpected sample rate or frame length');
      },
      addVoice(bytes) {
        const b = put(new Uint8Array(bytes));
        try {
          const i = x.tts_add_voice(b[0], b[1]);
          if (i < 0) throw fail('voice');
          return i;
        } finally {
          free(b);
        }
      },
      freeVoice(i) {
        x.tts_free_voice(i);
      },
      start(voice, lang, text) {
        const t = put(enc.encode(text));
        const l = put(enc.encode(lang));
        try {
          const n = x.tts_start(voice, t[0], t[1], l[0], l[1], TEMPERATURE, SEED);
          if (n < 0) throw fail('text', 'text');
          return n;
        } finally {
          free(t);
          free(l);
        }
      },
      // nextChunk prompts the next chunk and returns its frame budget, or -1 at the end.
      nextChunk() {
        const b = x.tts_next_chunk();
        if (b < -1) throw fail('chunk');
        return b;
      },
      // steps runs up to n frames in this instance; null at the end of the chunk.
      steps(n) {
        const p = x.tts_steps(n) >>> 0;
        if (!p) {
          if (x.wb_last_error(0, 0)) throw fail('steps');
          return null;
        }
        return out(p);
      },
      latents(n) {
        const p = x.tts_step_latents(n) >>> 0;
        if (!p) {
          if (x.wb_last_error(0, 0)) throw fail('latents');
          return null;
        }
        return floats(p, x.tts_latent_len() >>> 0);
      },
      decodeBegin() {
        if (x.tts_decode_begin() !== 0) throw fail('decode');
      },
      decode(latents) {
        const b = put(new Uint8Array(latents.buffer, latents.byteOffset, latents.byteLength));
        try {
          const p = x.tts_decode(b[0], latents.length / LDIM) >>> 0;
          if (!p) throw fail('decode');
          return out(p);
        } finally {
          free(b);
        }
      },
      resample16(pcm) {
        const want = Math.floor((pcm.length * 2) / 3);
        if (!want) return new Float32Array(0);
        const b = put(new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength));
        try {
          const p = x.tts_resample16(b[0], pcm.length) >>> 0;
          if (!p) throw fail('resample');
          return floats(p, want);
        } finally {
          free(b);
        }
      },
      stop() {
        x.tts_stop();
      },
      memory: () => x.memory.buffer.byteLength,
    };
  }

  function boot(self) {
    let engine = null;
    let part = 0;
    let port = null;
    let chain = Promise.resolve();
    let queue = [];
    let running = false;
    let generation = 0; // bumped by stop: a running line ends before its next batch
    let lineB = null; // stage B: {id, sound} of the line being decoded
    const voiceBytes = new Map(); // runtime voice index -> bytes
    const prompted = new Map(); // runtime voice index -> module voice index, least recently used first
    const post = (m, transfer) => self.postMessage(m, transfer || []);
    const yielder = new MessageChannel();
    const wakers = [];
    yielder.port1.onmessage = () => {
      const w = wakers.shift();
      if (w) w();
    };
    const tick = () => new Promise((resolve) => {
      wakers.push(resolve);
      yielder.port2.postMessage(0);
    });

    // failLine reports a failed line; after a trap the instance is unusable and the worker ends.
    function failLine(id, err) {
      post({ type: 'error', id, kind: err && err.kind === 'text' ? 'text' : 'engine', text: message(err), restarted: false });
      if (err instanceof WebAssembly.RuntimeError) self.close();
    }

    function voiceFor(index) {
      if (typeof index !== 'number' || index < 0 || !voiceBytes.has(index)) return -1;
      if (prompted.has(index)) {
        const v = prompted.get(index);
        prompted.delete(index);
        prompted.set(index, v);
        return v;
      }
      if (prompted.size >= MAX_VOICES) {
        const [oldest, v] = prompted.entries().next().value;
        engine.freeVoice(v);
        prompted.delete(oldest);
      }
      const v = engine.addVoice(voiceBytes.get(index));
      prompted.set(index, v);
      return v;
    }

    function finish(id, sound) {
      if (sound) {
        const pcm = concat(sound);
        const pcm16 = engine.resample16(pcm);
        post({ type: 'sound', id, pcm, pcm16 }, [pcm.buffer, pcm16.buffer]);
      }
      post({ type: 'done', id });
    }

    function postPcm(id, out, t0) {
      const speed = out.pcm.length / RATE / Math.max(1e-6, (performance.now() - t0) / 1000);
      post({ type: 'pcm', id, pcm: out.pcm, levels: out.levels, speed }, [out.pcm.buffer, out.levels.buffer]);
    }

    // speakLine runs one line in part 0: alone (tts_steps) or as pipeline stage A (latents to the port).
    async function speakLine(m) {
      const gen = generation;
      const sound = m.kind === 'sound' ? [] : null;
      engine.start(voiceFor(m.voice), String(m.lang || ''), String(m.text || ''));
      if (port) port.postMessage({ type: 'line', id: m.id, kind: m.kind });
      for (;;) {
        if (gen !== generation) break;
        const budget = engine.nextChunk();
        if (budget === -1) break;
        if (port) port.postMessage({ type: 'chunk', id: m.id, budget });
        else if (!sound) post({ type: 'chunk', id: m.id, budget });
        for (let frames = 1; ; frames = 2) {
          await tick();
          if (gen !== generation) break;
          const t0 = performance.now();
          if (port) {
            const latents = engine.latents(frames);
            if (!latents) break;
            port.postMessage({ type: 'latents', id: m.id, latents }, [latents.buffer]);
          } else {
            const out = engine.steps(frames);
            if (!out) break;
            if (sound) sound.push(out.pcm);
            else postPcm(m.id, out, t0);
          }
        }
      }
      if (gen !== generation) {
        engine.stop();
        if (port) port.postMessage({ type: 'abort', id: m.id });
        return;
      }
      if (port) port.postMessage({ type: 'end', id: m.id });
      else finish(m.id, sound);
    }

    async function pump() {
      if (running) return;
      running = true;
      try {
        while (queue.length) {
          const m = queue.shift();
          try {
            await speakLine(m);
          } catch (err) {
            if (port) port.postMessage({ type: 'abort', id: m.id });
            failLine(m.id, err);
            if (err instanceof WebAssembly.RuntimeError) return;
          }
        }
      } finally {
        running = false;
      }
    }

    // decodeMessage is pipeline stage B: it decodes what stage A sends and posts the line to the runtime.
    function decodeMessage(m) {
      if (m.type === 'line') {
        lineB = { id: m.id, sound: m.kind === 'sound' ? [] : null };
        return;
      }
      if (!lineB || m.id !== lineB.id) return;
      const line = lineB;
      try {
        if (m.type === 'chunk') {
          engine.decodeBegin();
          if (!line.sound) post({ type: 'chunk', id: m.id, budget: m.budget });
        } else if (m.type === 'latents') {
          const t0 = performance.now();
          const out = engine.decode(m.latents);
          if (line.sound) line.sound.push(out.pcm);
          else postPcm(m.id, out, t0);
        } else if (m.type === 'end') {
          lineB = null;
          finish(m.id, line.sound);
        } else if (m.type === 'abort') {
          lineB = null;
        }
      } catch (err) {
        lineB = null;
        failLine(m.id, err);
      }
    }

    async function handle(m) {
      if (m.type === 'init') {
        part = m.part === 1 ? 1 : 0;
        try {
          engine = await createSpeech(m.wasm, part);
          post({ type: 'ready', rate: RATE, frame: FRAME });
        } catch (err) {
          post({ type: 'failed', reason: message(err) });
        }
        return;
      }
      if (m.type === 'voice') {
        voiceBytes.set(m.index, m.bytes);
        if (engine && prompted.has(m.index)) {
          engine.freeVoice(prompted.get(m.index));
          prompted.delete(m.index);
        }
        return;
      }
      if (m.type === 'port') {
        port = m.port;
        if (part === 1) port.onmessage = (ev) => decodeMessage(ev.data || {});
        return;
      }
      if (m.type === 'stats') {
        post({ type: 'stats', mem: engine ? engine.memory() : 0 });
        return;
      }
      if (!engine) {
        if (m.type === 'model') post({ type: 'failed', reason: 'no engine' });
        if (m.type === 'speak') post({ type: 'error', id: m.id, kind: 'engine', text: 'no engine', restarted: false });
        return;
      }
      if (m.type === 'model') {
        try {
          engine.load(m.weights, m.tokenizer, m.config);
          if (part === 0 && voiceBytes.has(0)) voiceFor(0); // the default voice is prompted after the load
          post({ type: 'loaded' });
        } catch (err) {
          post({ type: 'failed', reason: message(err) });
          if (err instanceof WebAssembly.RuntimeError) self.close();
        }
        return;
      }
      if (m.type === 'speak') {
        queue.push(m);
        pump();
      }
    }

    self.onmessage = (ev) => {
      const m = ev.data;
      if (!m || typeof m.type !== 'string') return;
      if (m.type === 'stop') {
        generation++;
        queue = [];
        lineB = null;
        return;
      }
      chain = chain.then(() => handle(m)).catch((err) => post({ type: 'error', id: m.id | 0, kind: 'engine', text: message(err), restarted: false }));
    };
  }

  if (typeof module === 'object' && module && module.exports) {
    module.exports = { createSpeech };
  } else if (typeof importScripts === 'function' && typeof root.postMessage === 'function') {
    boot(root);
  }
})(typeof self !== 'undefined' ? self : globalThis);
```

- [ ] **Step 2: Syntax check.** `node --check ui/js/wasbas/runtime/tts-worker.js` must print nothing. The worker is
  exercised by the gate in Task 11; there is no separate test.
- [ ] **Step 3: Check the change set.** Run `node .gitnexus/run.cjs detect-changes --scope all --repo .`.
- [ ] **Step 4: Commit.** On `index.lock`, wait 10 s and retry up to six times; never delete it.

```
bash /c/disposable/wasbas/cactus/tools/commit-paths.sh -m "feat(wasbas): add the speech worker for one worker and the pipeline" -- ui/js/wasbas/runtime/tts-worker.js
```

### Task 11: Gate harness, measurement and README result

**Files:** create `internal/wasbas/speech/gate_browser_test.go`, `internal/wasbas/speech/testdata/gate.html` and
`internal/wasbas/speech/testdata/gate.js`; modify `tools/wasbas-speech/README.md`.

- [ ] **Step 1: Write `internal/wasbas/speech/testdata/gate.html`.**

```html
<!doctype html>
<meta charset="utf-8">
<title>WasBas speech gate</title>
<script src="/gate.js"></script>
```

- [ ] **Step 2: Write `internal/wasbas/speech/testdata/gate.js`.**

```js
// Stage-1 gate of the WasBas speech engine (tools/wasbas-speech/README.md). It runs tts-worker.js as one worker and as
// the two-worker pipeline, for the plain and the relaxed module, on case "de" of reference.json, and leaves the
// numbers in window.gateResult. Speed is audio seconds per wall second (median of RUNS after one warm-up).
(async function () {
  const RUNS = 3;
  let failure = '';
  const get = async (p) => {
    const r = await fetch(p);
    if (!r.ok) throw new Error(p + ': HTTP ' + r.status);
    return r.arrayBuffer();
  };
  const hex = async (f32) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', f32.buffer))].map((b) => b.toString(16).padStart(2, '0')).join('');
  const concat = (parts) => {
    const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of parts) {
      out.set(p, at);
      at += p.length;
    }
    return out;
  };
  const next = (w, test) => new Promise((resolve) => {
    const f = (m) => {
      if (test(m)) {
        w.listeners.delete(f);
        resolve(m);
      }
    };
    w.listeners.add(f);
  });
  const must = (m, want) => {
    if (m.type !== want) throw new Error(want + ' failed: ' + (m.reason || m.text || m.type));
    return m;
  };
  let ref, tok, cfg, voice;

  async function boot(wasm, part) {
    const w = new Worker('/tts-worker.js');
    w.listeners = new Set();
    w.onmessage = (ev) => {
      for (const f of [...w.listeners]) f(ev.data);
    };
    w.onerror = (e) => {
      failure = failure || 'worker error: ' + e.message;
    };
    const ready = next(w, (m) => m.type === 'ready' || m.type === 'failed');
    w.postMessage({ type: 'init', wasm: wasm.slice(0), part });
    must(await ready, 'ready');
    if (part === 0) w.postMessage({ type: 'voice', index: 0, bytes: voice.slice(0) });
    const loaded = next(w, (m) => m.type === 'loaded' || m.type === 'failed');
    const weights = await get('/model/model.q8.gguf');
    w.postMessage({ type: 'model', weights, tokenizer: tok.slice(0), config: cfg.slice(0) }, [weights]);
    must(await loaded, 'loaded');
    return w;
  }

  function line(sender, receiver, id) {
    return new Promise((resolve, reject) => {
      const parts = [];
      const t0 = performance.now();
      const cleanup = () => {
        receiver.listeners.delete(onB);
        sender.listeners.delete(onA);
      };
      const onB = (m) => {
        if (m.id !== id) return;
        if (m.type === 'pcm') parts.push(m.pcm);
        else if (m.type === 'done') {
          cleanup();
          resolve({ wall: (performance.now() - t0) / 1000, pcm: concat(parts) });
        } else if (m.type === 'error') {
          cleanup();
          reject(new Error('line ' + id + ': ' + m.text));
        }
      };
      const onA = (m) => {
        if (m.id === id && m.type === 'error') {
          cleanup();
          reject(new Error('line ' + id + ': ' + m.text));
        }
      };
      receiver.listeners.add(onB);
      if (sender !== receiver) sender.listeners.add(onA);
      sender.postMessage({ type: 'speak', id, voice: 0, lang: ref.lang, text: ref.text, kind: 'stream' });
    });
  }

  async function mem(w) {
    const r = next(w, (m) => m.type === 'stats');
    w.postMessage({ type: 'stats' });
    return (await r).mem;
  }

  async function measure(wasm, pipeline) {
    const a = await boot(wasm, 0);
    let b = a;
    if (pipeline) {
      b = await boot(wasm, 1);
      const ch = new MessageChannel();
      a.postMessage({ type: 'port', port: ch.port1 }, [ch.port1]);
      b.postMessage({ type: 'port', port: ch.port2 }, [ch.port2]);
    }
    const runs = [];
    for (let id = 1; id <= RUNS + 1; id++) runs.push(await line(a, b, id)); // id 1 is the warm-up
    const shas = new Set(await Promise.all(runs.map((r) => hex(r.pcm))));
    if (shas.size !== 1) throw new Error('runs of one configuration differ');
    const speeds = runs.slice(1).map((r) => r.pcm.length / 24000 / r.wall).sort((x, y) => x - y);
    const out = { speed: speeds[Math.floor(RUNS / 2)], seconds: runs[0].pcm.length / 24000, sha: [...shas][0], memA: await mem(a), memB: pipeline ? await mem(b) : 0 };
    a.terminate();
    if (pipeline) b.terminate();
    return out;
  }

  try {
    const reference = JSON.parse(new TextDecoder().decode(await get('/reference.json')));
    ref = reference.cases.find((c) => c.name === 'de');
    tok = await get('/model/tokenizer.json');
    cfg = await get('/model/config.json');
    voice = await get('/' + ref.voice);
    const result = { date: new Date().toISOString(), userAgent: navigator.userAgent, cores: navigator.hardwareConcurrency, text: ref.text, referenceSha: ref.pcm_sha256 };
    for (const variant of ['plain', 'relaxed']) {
      const wasm = await get(variant === 'plain' ? '/wasbas-speech.wasm' : '/wasbas-speech-relaxed.wasm');
      result[variant] = { one: await measure(wasm, false), pipe: await measure(wasm, true) };
    }
    if (failure) throw new Error(failure);
    window.gateResult = result;
  } catch (err) {
    window.gateResult = { error: String((err && err.stack) || err) };
  }
  window.gateDone = true;
})();
```

- [ ] **Step 3: Write `internal/wasbas/speech/gate_browser_test.go`.**

```go
package speech

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"os"
	"path/filepath"
	"testing"
	"time"

	"github.com/go-rod/rod"
	"github.com/go-rod/rod/lib/launcher"
)

type gateRun struct {
	Speed   float64 `json:"speed"`
	Seconds float64 `json:"seconds"`
	Sha     string  `json:"sha"`
	MemA    int64   `json:"memA"`
	MemB    int64   `json:"memB"`
}

type gateVariant struct {
	One  gateRun `json:"one"`
	Pipe gateRun `json:"pipe"`
}

type gateResult struct {
	Error        string      `json:"error,omitempty"`
	Date         string      `json:"date"`
	UserAgent    string      `json:"userAgent"`
	Cores        int         `json:"cores"`
	Text         string      `json:"text"`
	ReferenceSha string      `json:"referenceSha"`
	Plain        gateVariant `json:"plain"`
	Relaxed      gateVariant `json:"relaxed"`
}

// gatePass is the rule of spec 4.2: the pipeline is at least 25 % faster, needs at most 40 % more linear memory than
// one worker, and its audio is bit-identical.
func gatePass(v gateVariant) bool {
	return v.Pipe.Speed >= 1.25*v.One.Speed && float64(v.Pipe.MemA+v.Pipe.MemB) <= 1.4*float64(v.One.MemA) && v.Pipe.Sha == v.One.Sha
}

func mib(n int64) float64 { return float64(n) / (1 << 20) }

// TestSpeechPipelineGate is the stage-1 gate (tools/wasbas-speech/README.md). It runs
// ui/js/wasbas/runtime/tts-worker.js in headless Chrome, as one worker and as the two-worker pipeline, for the plain
// and the relaxed module, and logs speed, linear memory and the decision. It is a maintainer tool:
// AURAGO_RUN_BROWSER_SMOKE=1 and WASBAS_SPEECH_DIR switch it on. It fails only when the pipeline audio differs from
// the one-worker audio, or the plain audio differs from the Node and wazero reference.
func TestSpeechPipelineGate(t *testing.T) {
	if os.Getenv("AURAGO_RUN_BROWSER_SMOKE") != "1" {
		t.Skip("set AURAGO_RUN_BROWSER_SMOKE=1 to run the speech pipeline gate")
	}
	dir := os.Getenv("WASBAS_SPEECH_DIR")
	if dir == "" {
		t.Skip("set WASBAS_SPEECH_DIR to a Phonon bundle folder")
	}
	chrome, ok := launcher.LookPath()
	if !ok {
		t.Skip("Chrome not found")
	}
	repo := filepath.Join("..", "..", "..")
	files := map[string]string{
		"/gate.html":                  filepath.Join("testdata", "gate.html"),
		"/gate.js":                    filepath.Join("testdata", "gate.js"),
		"/tts-worker.js":              filepath.Join(repo, "ui", "js", "wasbas", "runtime", "tts-worker.js"),
		"/wasbas-speech.wasm":         filepath.Join(vendorDir, "wasbas-speech.wasm"),
		"/wasbas-speech-relaxed.wasm": filepath.Join(vendorDir, "wasbas-speech-relaxed.wasm"),
		"/reference.json":             filepath.Join("..", "testdata", "speech", "reference.json"),
		"/model/model.q8.gguf":        filepath.Join(dir, "model", "model.q8.gguf"),
		"/model/tokenizer.json":       filepath.Join(dir, "model", "tokenizer.json"),
		"/model/config.json":          filepath.Join(dir, "model", "config.json"),
	}
	mux := http.NewServeMux()
	for route, file := range files {
		mux.HandleFunc(route, func(w http.ResponseWriter, r *http.Request) { http.ServeFile(w, r, file) })
	}
	mux.Handle("/voices/", http.StripPrefix("/voices/", http.FileServer(http.Dir(filepath.Join(dir, "voices")))))
	srv := httptest.NewServer(mux)
	defer srv.Close()

	ctx, cancel := context.WithTimeout(context.Background(), 25*time.Minute)
	defer cancel()
	l := launcher.New().Context(ctx).Bin(chrome).Headless(true).NoSandbox(true).Set("disable-gpu").Set("disable-dev-shm-usage")
	defer l.Kill()
	browser := rod.New().Context(ctx).ControlURL(l.MustLaunch()).MustConnect()
	defer browser.MustClose()
	version := browser.MustVersion().Product
	page := browser.MustPage(srv.URL + "/gate.html")
	page.MustWait(`() => window.gateDone === true`)
	var res gateResult
	if err := json.Unmarshal([]byte(page.MustEval(`() => JSON.stringify(window.gateResult)`).String()), &res); err != nil {
		t.Fatal(err)
	}
	if res.Error != "" {
		t.Fatalf("gate page: %s", res.Error)
	}
	decision := "one worker"
	if gatePass(res.Plain) && gatePass(res.Relaxed) {
		decision = "pipeline kept"
	}
	t.Logf("| Variant | One worker | Pipeline | Gain | Memory one | Memory pipeline (A+B) | Ratio | Audio identical |")
	t.Logf("|---|---|---|---|---|---|---|---|")
	for _, v := range []struct {
		name string
		g    gateVariant
	}{{"plain", res.Plain}, {"relaxed", res.Relaxed}} {
		same := v.g.Pipe.Sha == v.g.One.Sha
		if !same {
			t.Errorf("%s: pipeline audio %s differs from one-worker audio %s", v.name, v.g.Pipe.Sha, v.g.One.Sha)
		}
		total := v.g.Pipe.MemA + v.g.Pipe.MemB
		t.Logf("| %s | %.2f | %.2f | %+.0f %% | %.1f MiB | %.1f MiB | %.2f | %v |", v.name, v.g.One.Speed, v.g.Pipe.Speed,
			(v.g.Pipe.Speed/v.g.One.Speed-1)*100, mib(v.g.One.MemA), mib(total), float64(total)/float64(v.g.One.MemA), same)
	}
	if res.Plain.One.Sha != res.ReferenceSha {
		t.Errorf("plain one-worker audio %s differs from the Node and wazero reference %s", res.Plain.One.Sha, res.ReferenceSha)
	}
	line, _ := json.Marshal(struct {
		gateResult
		Chrome   string `json:"chrome"`
		Decision string `json:"decision"`
	}{res, version, decision})
	t.Logf("GATE %s", line)
	t.Logf("decision: %s (Chrome %s, %d cores, %.1f s of audio, %s)", decision, version, res.Cores, res.Plain.One.Seconds, res.Date)
}
```

- [ ] **Step 4: Run without the switch.** `go test ./internal/wasbas/speech -count=1 -v -run '(?i)PipelineGate'` must
  print `--- SKIP: TestSpeechPipelineGate`.
- [ ] **Step 5: Note the machine load.** In PowerShell, run
  `(Get-CimInstance Win32_Processor | Measure-Object -Property LoadPercentage -Average).Average`. Also run
  `Get-Process chrome,go -ErrorAction SilentlyContinue | Measure-Object | Select-Object -ExpandProperty Count`. Write
  both numbers down for the README. If the load is above 20 %, wait for a quieter moment if one comes within
  15 minutes, and otherwise record the value as it is.
- [ ] **Step 6: Run the gate.** Run
  `AURAGO_RUN_BROWSER_SMOKE=1 WASBAS_SPEECH_DIR=C:/Users/Andi/Documents/repo/AuraGo/deploy/phonon go test ./internal/wasbas/speech -count=1 -v -run '(?i)PipelineGate' -timeout 30m`.
  It must end with `--- PASS: TestSpeechPipelineGate`. Keep the logged table rows, the `GATE {...}` line and the
  `decision:` line.
  - A failure on audio identity means the pipeline breaks spec 4.2. Stop and report both SHA-256 values.
  - A failure on the reference SHA means Chrome differs from Node and wazero. Stop and report.
  - The launcher started Chrome itself, and `l.Kill()` stops it. If a Chrome of this run remains, stop only the PID
    that `launcher` reported.
- [ ] **Step 7: Append the gate result to `tools/wasbas-speech/README.md`.** Use this template and fill every angle
  bracket from Steps 5 and 6. The two table rows are the logged rows, copied as they are.

```markdown
## Pipeline gate (stage 1)

Measured <date from the decision line> in headless <Chrome version> on <CPU model>, <cores> cores. Machine load
before the run: <load> % CPU, <count> Chrome or Go processes running. Text: case `de` of
`internal/wasbas/testdata/speech/reference.json` (<seconds> s of audio). Speed is audio seconds per wall second
(median of 3 runs after one warm-up). Memory is the linear memory of the worker or workers after the runs.

| Variant | One worker | Pipeline | Gain | Memory one | Memory pipeline (A+B) | Ratio | Audio identical |
|---|---|---|---|---|---|---|---|
<plain row>
<relaxed row>

Rule (spec 4.2): keep the pipeline only if it is at least 25 % faster, needs at most 40 % more memory than one
worker, and gives bit-identical audio, for both variants. Decision: **<pipeline kept | one worker>**.
The plain one-worker audio equals the Node and wazero reference (SHA-256 <first 16 hex digits of referenceSha>).
Reproduce: `AURAGO_RUN_BROWSER_SMOKE=1 WASBAS_SPEECH_DIR=<bundle> go test ./internal/wasbas/speech -run PipelineGate -v -timeout 30m`.
```

- [ ] **Step 8: Check the change set.** Run `node .gitnexus/run.cjs detect-changes --scope all --repo .`.
- [ ] **Step 9: Commit.** On `index.lock`, wait 10 s and retry up to six times; never delete it.

```
bash /c/disposable/wasbas/cactus/tools/commit-paths.sh -m "test(wasbas): measure the speech pipeline gate in Chrome" -- internal/wasbas/speech/gate_browser_test.go internal/wasbas/speech/testdata/gate.html internal/wasbas/speech/testdata/gate.js tools/wasbas-speech/README.md
```

**Checkpoint batch 5:** `go test ./internal/wasbas/speech -count=1` prints `ok`, with the reference and gate tests
skipped. The README has the gate section with a decision. Report the `GATE {...}` line and the decision to the
coordinator.

---

## Plan notes for the coordinator

- P1-1 (part 1):
  - Part 1 loads Mimi with the public `MimiDecoder::load` (ptts `mimi.rs:202`).
  - The quantizer's output projection is loaded and applied by our own code, because `MimiDecoder::quantizer`
    (`mimi.rs:73`) and `mimi_with_gelu` (`tts_model.rs:103`) are pub(crate).
  - So "same bits by construction" holds only inside part 0. For part 1 the Task 8 cross-instance check proves it.
- P1-1 (ABI semantics):
  - `tts_next_chunk` returns the frame budget, as the spec says; the probe returned the token count (`tts.rs:176`).
  - Every export that can fail clears the error, so null plus an empty `wb_last_error` means a normal end.
  - `tts_resample16` returns `floor(2n/3)` samples; there is no length export.
  - The languages `none` and `off` are refused.
- P1-5: comparison through the committed digest file `internal/wasbas/testdata/speech/reference.json` (SHA-256 of
  the float32 bytes), following the `ai/reference.json` precedent.
- P1-6: the harness is a rod Go test in `internal/wasbas/speech` and the worker is the real `tts-worker.js`. No check
  forces a runtime file to be registered (`node-host.mjs:16`, `test-wasbas.mjs:19-47`,
  `desktop_js_line_budget_test.go:51`). The worker adds `stats {}`/`stats {mem}` and the port messages
  `line/chunk/latents/end/abort`. `ready` carries the constants 24000/1920, which the load verifies. The gate
  decides "pipeline kept" only if both variants pass.
- P1-7: `licences/texts/CC-BY-NC-4.0.txt` already exists, so nothing is copied. binaryen is listed as a build package
  in `UEBERSICHT.md:181-182` and in the notices.
- Not run: `npm run check:wasbas-speech` (6–8 minutes). It stays the maintainer's reproducibility check, kept out of
  the lean test set.
- Expected compile repairs in `tts.rs`:
  - `OwnMimi` (type inference of `MimiDecoder<Unquantized<f32,Dev>>`, `transpose(..)?.contiguous()?`);
  - `lang.parse::<Normalize>()?` (ptts error to xn error; it compiled in the probe);
  - visibility of `cfg.flow_lm.ldim`;
  - the tuple shape in `Tensor::from_vec`;
  - the borrows in `Lm::next_chunk` and `step_latent` (both follow the probe's pattern);
  - the `'static` bound on `HostReader`.
- Also expect `wasm-opt` to need `--enable-reference-types` or `--enable-multivalue` under Rust 1.99.1.
- Stage 2 needs to know:
  - Add the JS `SPEECH-BEGIN/END` block as one entry in `pinSources` (`speech/mirror_test.go`).
  - `tts.js` must send `voice` messages before `model`, so that voice 0 is prompted at load.
  - In pipeline mode, `speak` and `stop` go to stage A; `stop` and `port` also go to stage B.
  - The README gate decision says whether `tts.js` starts two workers.
  - Go `MemoryPages` is 4096; the worker keeps at most 6 prompted voices (least recently used freed first).
