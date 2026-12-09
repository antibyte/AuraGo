# tools/sid-wasm

Build inputs of the Synth Studio SID engines (plan 0 sections 3a and 3i). Only `scripts/build-sid-vendor.mjs` calls emcc.

## Toolchain (Windows)

- emsdk 7.0.1 at `C:\dev\emsdk` (`emsdk install 7.0.1`, `emsdk activate 7.0.1`). The script runs `emcc.py` through the emsdk Python with `EM_CONFIG` set. It refuses any version other than `emsdk-version.txt`.
- Node 22 or newer.
- Caches: `AURAGO_SID_CACHE` (default `%USERPROFILE%\.cache\aurago-sid-wasm`): downloads in `dl\`, patched trees in `src\`, objects in `obj\`. Parallel jobs come from `AURAGO_SID_JOBS`.
- If a host refuses Node's fetch, download by hand: `curl -L --create-dirs -o "<cache>\dl\<file>" "<url>"`. The pinned SHA-256 is checked either way.

## Layout

- `sources.json`: pinned archives.
- `patches/`: find/replace patches.
- `exports-*.txt`: export sets.
- `glue/`: the AuraGo C/C++ glue, `sd_abi.h`, `gen/` (hand-written configure output) and `shim/thread` (synchronous std::thread stand-in, used only for libresidfp's FilterModelConfig6581/8580 units: wasm has no threads).
- `goat-spike.mjs`: the Task 1 spike.

## Commands

```
node scripts/build-sid-vendor.mjs --toolchain
node scripts/build-sid-vendor.mjs                      # full build into ui/js/vendor/sid
node scripts/build-sid-vendor.mjs --engine all --out <dir>
node scripts/build-sid-vendor.mjs --check
node scripts/build-sid-vendor.mjs --rebuild-check
node scripts/build-sid-vendor.mjs --verify-sources
node tools/sid-wasm/goat-spike.mjs --dir <dir> [--record] [--measure]
```

Any change to `glue/`, `patches/`, the export lists, `sources.json`, `emsdk-version.txt`, the build script or `ui/js/desktop/apps/synth-studio-sid-abi.js` needs a full vendor build. Otherwise `--check` reports `Stale sources.zip`.

## L1

`src/asm/` (Exomizer 2 assembler, Magnus Lind licence) and `greloc.c` are compiled only into `goatexport.wasm`. `--check` asserts that `goat.wasm` and `sidplay.wasm` export no `sd_gt_export`.

## GoatTracker spike (plan 1)

Verdict: GO (2026-12-09)

- ok   goat.wasm renders the GTS5 song (5 s): rms 0.1435
- ok   goatexport.wasm exports a .sid: 619 bytes
- ok   sidplay.wasm plays the export (5 s): rms 0.1407
- exit trap: setjmp/longjmp (GOAT_SJLJ=true)

## Measurements (plan 1)

Measured 2026-12-09 with Node v24.11.1.

| Engine | Bytes | Time |
|---|---|---|
| sidplay.wasm | 322637 | render 1 s at 48 kHz: 285.4 ms |
| goat.wasm | 107836 | render 1 s at 48 kHz: 231.3 ms |
| goatexport.wasm | 202513 | export of the spike song: 9.5 ms |

Sampling method: RESAMPLE_INTERPOLATE (reSIDfp RESAMPLE) in both engines.
