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

## Pipeline gate (stage 1)

Measured 2026-12-21T00:34:36.359Z in headless Chrome/159.0.8154.113 on 11th Gen Intel(R) Core(TM) i7-11700B @ 3.20GHz, 16 cores. Machine load
before the run: 100 % CPU, 19 Chrome or Go processes running. Text: case `de` of
`internal/wasbas/testdata/speech/reference.json` (12.8 s of audio). Speed is audio seconds per wall second
(median of 3 runs after one warm-up). Memory is the linear memory of the worker or workers after the runs.

| Variant | One worker | Pipeline | Gain | Memory one | Memory pipeline (A+B) | Ratio | Audio identical |
|---|---|---|---|---|---|---|---|
| plain | 0.42 | 0.68 | +64 % | 152.2 MiB | 196.0 MiB | 1.29 | true |
| relaxed | 1.14 | 1.46 | +28 % | 152.2 MiB | 196.0 MiB | 1.29 | true |

Rule (spec 4.2): keep the pipeline only if it is at least 25 % faster, needs at most 40 % more memory than one
worker, and gives bit-identical audio, for both variants. Decision: **pipeline kept**.
The plain one-worker audio equals the Node and wazero reference (SHA-256 8966aec8dfe8b550).
Reproduce: `AURAGO_RUN_BROWSER_SMOKE=1 WASBAS_SPEECH_DIR=<bundle> go test ./internal/wasbas/speech -run PipelineGate -v -timeout 30m`.
