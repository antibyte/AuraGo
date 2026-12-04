# Synth Studio Tracker — Plan 1: Toolchain and engines

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build libopenmpt 0.8.10 (with the AuraGo ProTracker edit glue) and the HivelyTracker replayer as standalone WebAssembly engines behind one `tk_*` C ABI. Ship them with a JS ABI module, Node engine tests, a reproducible vendor build script with `--check`/`--rebuild-check`, and licence notices.

**Architecture:**
- `scripts/build-tracker-vendor.mjs` downloads the pinned sources into a cache outside the repository, verifies their SHA-256 and applies one JSON find/replace patch.
- It then compiles libopenmpt plus `tools/tracker-wasm/glue/*` with `emcc.py` (via the emsdk Python) into `openmpt.wasm` and `hvl.wasm`, built `-sSTANDALONE_WASM --no-entry` with wasm exceptions.
- It checks imports, exports and sizes, and writes `manifest.json`, `LICENSES.md` and the licence texts.
- `synth-studio-tracker-abi.js` supplies the WASI/env shim and a typed binding used by the Node tests now and by the worklet and worker in plan 2.

**Tech Stack:** emsdk 7.0.1, C++20/C17, libopenmpt 0.8.10 internals (`module_ext_impl`, `CSoundFile`), HivelyTracker `replay.c`, Node ≥ 22 (`node:assert`, `WebAssembly`), PowerShell 7.

---

**Shared contracts:** This plan implements plan 0 contract a (C ABI) and contract b (JS ABI module), and the plan-1 parts of contract i (vendor layout and manifest).

**Impact analysis:** This plan edits no existing function or method. Its changes to existing files touch only `package.json` scripts, `.gitattributes`, `.gitignore` and `licences/THIRD_PARTY_NOTICES.md`, so no `impact` run is required. `detect-changes` still runs before every commit.

**Shell:** PowerShell 7. Run every command from the worktree root. Start each command with `Set-Location C:\Users\Andi\Documents\repo\AuraGo\.worktrees\synth-tracker;` when your shell does not keep the directory.

## File structure

| Path | Action | Responsibility |
|---|---|---|
| `tools/tracker-wasm/emsdk-version.txt` | Create | Pinned emsdk version |
| `tools/tracker-wasm/README.md` | Create | Toolchain and command notes |
| `tools/tracker-wasm/sources.json` | Create | Pinned sources (libopenmpt tarball; HivelyTracker files by commit) |
| `tools/tracker-wasm/patches/libopenmpt-0.8.10.json` | Create | Export-macro patch |
| `tools/tracker-wasm/glue/tk_abi.h` | Create | C ABI header (contract a) |
| `tools/tracker-wasm/glue/openmpt_glue.hpp` | Create | `tk_module` subclass, `tk_engine`, `layout`, shared helpers |
| `tools/tracker-wasm/glue/openmpt_glue.cpp` | Create | Common ABI over libopenmpt, pattern reads, probe |
| `tools/tracker-wasm/glue/openmpt_edit.cpp` | Create | Editor load, cell/order/sample/tempo edits, jam module |
| `tools/tracker-wasm/glue/hvl_glue.c` | Create | ABI over HivelyTracker `replay.c` |
| `tools/tracker-wasm/exports-common.txt` | Create | Common export names |
| `tools/tracker-wasm/exports-openmpt.txt` | Create | openmpt-only export names |
| `scripts/build-tracker-vendor.mjs` | Create | Download, patch, build, check, manifest, licences |
| `ui/js/desktop/apps/synth-studio-tracker-abi.js` | Create | JS ABI module (contract b) |
| `scripts/test-synth-studio-tracker.mjs` | Create | Node tests: ABI unit, openmpt smoke, edit glue, HVL smoke |
| `ui/js/vendor/tracker/openmpt.wasm`, `hvl.wasm` | Create (generated) | Engines |
| `ui/js/vendor/tracker/manifest.json`, `LICENSES.md`, `licenses/*.txt` (5) | Create (generated) | Vendor records |
| `package.json` | Modify line 16 | Append the tracker test to `test:synth-studio` |
| `.gitattributes` | Modify after line 66 | LF and binary rules for tracker files |
| `.gitignore` | Modify after line 119 | Re-include `ui/js/vendor/tracker/**/*.bin` |
| `licences/THIRD_PARTY_NOTICES.md` | Modify before line 51 | Tracker engines notice |

### Task 0: Worktree and node_modules

**Files:** none. This task creates the worktree and makes no commit.

- [ ] **Step 1: Confirm `.worktrees/` is ignored**

Run: `git -C C:\Users\Andi\Documents\repo\AuraGo check-ignore -v .worktrees/synth-tracker`
Expected: one line such as `.gitignore:<n>:.worktrees/	.worktrees/synth-tracker`. If it prints nothing, stop and report it, because the worktree would show up as untracked files in main.

- [ ] **Step 2: Create the worktree and branch**

Run: `git -C C:\Users\Andi\Documents\repo\AuraGo worktree add C:\Users\Andi\Documents\repo\AuraGo\.worktrees\synth-tracker -b feature/synth-studio-tracker main`
Expected: `Preparing worktree (new branch 'feature/synth-studio-tracker')` followed by `HEAD is now at <sha> …`.

- [ ] **Step 3: Copy node_modules (a real copy, not a junction)**

Run: `robocopy C:\Users\Andi\Documents\repo\AuraGo\node_modules C:\Users\Andi\Documents\repo\AuraGo\.worktrees\synth-tracker\node_modules /E /MT:16 /NFL /NDL /NJH /NP; $LASTEXITCODE`
Expected: exit code `1` (files copied). Codes 0-7 mean success; 8 or higher means failure, in which case rerun the command.

- [ ] **Step 4: Check Node**

Run: `node --version`
Expected: `v22.` or newer. Legacy wasm exception handling must be available, which it is from Node 17 on.

- [ ] **Step 5: Baseline Synth Studio tests**

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo\.worktrees\synth-tracker; npm run test:synth-studio`
Expected: exit code 0.

- [ ] **Step 6: Check that GitNexus works from the worktree**

Run: `node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .`
Expected: a report with no changed symbols and no error. If it fails with "not indexed", run `node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs analyze --index-only` from the worktree, which takes several minutes, then run detect-changes again.

### Task 1: emsdk 7.0.1 and repository scaffolding

**Files:**
- Create: `tools/tracker-wasm/emsdk-version.txt`, `tools/tracker-wasm/README.md`
- Modify: `.gitattributes` (after line 66), `.gitignore` (after line 119)

- [ ] **Step 1: Clone emsdk outside the repository**

Run: `if (Test-Path C:\dev\emsdk) { git -C C:\dev\emsdk pull } else { git clone https://github.com/emscripten-core/emsdk C:\dev\emsdk }`
Expected: `Cloning into 'C:\dev\emsdk'...`, or `Already up to date.`

- [ ] **Step 2: Install and activate 7.0.1**

Run: `C:\dev\emsdk\emsdk.bat install 7.0.1; C:\dev\emsdk\emsdk.bat activate 7.0.1`
Expected: the install ends with `Done installing SDK 'sdk-releases-…-64bit'.` and the activate prints `Setting the following tools as active:` followed by `node-…`, `python-…` and `releases-…`.

Fallback: if the install reports `Error: No tool or SDK found by name '7.0.1'`, run `C:\dev\emsdk\emsdk.bat install latest; C:\dev\emsdk\emsdk.bat activate latest`. Use the version from Step 3 in Step 4.

- [ ] **Step 3: Verify the emcc version through the emsdk Python**

Run: `$py = (Get-ChildItem C:\dev\emsdk\python\*\python.exe | Select-Object -First 1).FullName; & $py C:\dev\emsdk\upstream\emscripten\emcc.py --version | Select-Object -First 1`
Expected: `emcc (Emscripten gcc/clang-like replacement + linker emulating GNU ld) 7.0.1 (<hash>)`.

- [ ] **Step 4: Pin the version**

Create `tools/tracker-wasm/emsdk-version.txt` containing exactly one line:

```
7.0.1
```

- [ ] **Step 5: Write the README**

Create `tools/tracker-wasm/README.md`:

```markdown
# tools/tracker-wasm

Inputs of `scripts/build-tracker-vendor.mjs`. It builds the Synth Studio Tracker engines as
standalone WebAssembly with a raw `tk_*` C ABI (no emscripten JavaScript), see
`plans/2026-12-04-synth-studio-tracker-plan-0-overview.md` contract a.

| File | Purpose |
|---|---|
| `emsdk-version.txt` | Pinned emsdk version. The build refuses any other active emcc. |
| `sources.json` | Pinned upstream sources (URL or commit, SHA-256). |
| `patches/libopenmpt-0.8.10.json` | Find/replace patches applied after extraction, with exact match counts. |
| `glue/tk_abi.h` | The C ABI shared by every engine. |
| `glue/openmpt_glue.hpp`, `glue/openmpt_glue.cpp`, `glue/openmpt_edit.cpp` | libopenmpt glue: common ABI, pattern reads, ProTracker edit glue, jam module. |
| `glue/hvl_glue.c` | HivelyTracker glue (AHX/THX and HVL). |
| `exports-*.txt` | Exported function names (`exports-common.txt` plus engine extras). |

## Toolchain (Windows)

    git clone https://github.com/emscripten-core/emsdk C:\dev\emsdk
    C:\dev\emsdk\emsdk.bat install 7.0.1
    C:\dev\emsdk\emsdk.bat activate 7.0.1

The script finds emsdk via `EMSDK` (default `C:/dev/emsdk`). It runs `emcc.py` with the emsdk Python
(`EMSDK_PYTHON` overrides that) and caches downloads, extracted sources and objects in
`AURAGO_TRACKER_CACHE` (default `~/.cache/aurago-tracker-wasm`), never in the repository.
`AURAGO_TRACKER_JOBS` caps the number of parallel compiles.

## Commands

    node scripts/build-tracker-vendor.mjs --toolchain       # verify emsdk and the wasm exception mode
    node scripts/build-tracker-vendor.mjs --prepare         # download, verify, extract, patch
    node scripts/build-tracker-vendor.mjs --engine openmpt  # build one engine only
    node scripts/build-tracker-vendor.mjs                   # full build, writes ui/js/vendor/tracker/
    node scripts/build-tracker-vendor.mjs --check           # fast check against manifest.json
    node scripts/build-tracker-vendor.mjs --rebuild-check   # clean rebuild and byte compare

Measured artefact sizes are recorded in `ui/js/vendor/tracker/manifest.json` (`files.*.bytes`).
```

- [ ] **Step 6: Add the tracker rules to `.gitattributes`**

Insert these lines directly after line 66 (`ui/js/desktop/apps/rb338-demos/*.rbs binary`):

```
tools/tracker-wasm/** text eol=lf
ui/js/vendor/tracker/*.wasm binary
ui/js/vendor/tracker/*.bin binary
ui/js/vendor/tracker/*.zip binary
ui/js/vendor/tracker/st/*.bin binary
ui/js/desktop/apps/tracker-demos/*.mod binary
```

- [ ] **Step 7: Re-include the tracker `.bin` assets in `.gitignore`**

Insert these lines directly after line 119 (`!internal/cyd/firmware/**/*.bin`):

```
!ui/js/vendor/tracker/
!ui/js/vendor/tracker/**/
!ui/js/vendor/tracker/**/*.bin
```

- [ ] **Step 8: Verify the attributes and the ignore rules**

Run: `git check-attr binary -- ui/js/vendor/tracker/openmpt.wasm ui/js/vendor/tracker/st/st-01.bin; git check-ignore -q ui/js/vendor/tracker/st/st-01.bin; $LASTEXITCODE`
Expected: two lines ending in `binary: set`, then `1` (the path is not ignored).

- [ ] **Step 9: Graph check before commit**

Run: `git add tools/tracker-wasm/emsdk-version.txt tools/tracker-wasm/README.md .gitattributes .gitignore; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .`
Expected: only the four staged files, with `partial` and `truncated` false. Re-run if either is true.

- [ ] **Step 10: Commit**

Run: `git commit -m "build(tracker): pin emsdk 7.0.1 and add tracker vendor git rules" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`

### Task 2: JS ABI module and ABI unit test

**Files:**
- Create: `ui/js/desktop/apps/synth-studio-tracker-abi.js`, `scripts/test-synth-studio-tracker.mjs`
- Modify: `package.json:16`

- [ ] **Step 1: Write the failing test**

Create `scripts/test-synth-studio-tracker.mjs`:

```js
// SPDX-License-Identifier: MIT
// Synth Studio Tracker tests. Sections are separate functions called from main(); later plans add sections.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';

// The package is "type": "module", so load the UMD files as CommonJS function bodies.
const loadUmd = (file) => {
    const mod = { exports: {} };
    new Function('module', 'exports', fs.readFileSync(file, 'utf8'))(mod, mod.exports);
    return mod.exports;
};
const Abi = loadUmd('ui/js/desktop/apps/synth-studio-tracker-abi.js');
const VENDOR = 'ui/js/vendor/tracker/';

const sha256 = (f32) => createHash('sha256').update(Buffer.from(f32.buffer, f32.byteOffset, f32.byteLength)).digest('hex');
const rms = (f) => { let s = 0; for (let i = 0; i < f.length; i++) s += f[i] * f[i]; return Math.sqrt(s / Math.max(1, f.length)); };

function abiUnit() {
    assert.equal(Abi.ABI_VERSION, 1);
    for (const n of ['fd_write', 'clock_time_get', 'random_get', 'proc_exit']) assert.ok(Abi.KNOWN_IMPORTS.wasi_snapshot_preview1.includes(n), n);
    assert.ok(Abi.KNOWN_IMPORTS.env.includes('emscripten_notify_memory_growth'));
    const memory = new WebAssembly.Memory({ initial: 1 });
    const logged = [];
    const imp = Abi.wasiImports(() => memory, { log: (t) => logged.push(t) });
    for (const [mod, names] of Object.entries(Abi.KNOWN_IMPORTS)) {
        for (const n of names) assert.equal(typeof imp[mod][n], 'function', mod + '.' + n);
    }
    const u8 = new Uint8Array(memory.buffer);
    const dv = new DataView(memory.buffer);
    u8.set([104, 105, 10], 100);
    dv.setUint32(16, 100, true);
    dv.setUint32(20, 3, true);
    assert.equal(imp.wasi_snapshot_preview1.fd_write(1, 16, 1, 32), 0);
    assert.equal(dv.getUint32(32, true), 3);
    assert.deepEqual(logged, ['hi\n']);
    const imp2 = Abi.wasiImports(() => memory);
    imp.wasi_snapshot_preview1.random_get(200, 16);
    const r1 = u8.slice(200, 216);
    imp2.wasi_snapshot_preview1.random_get(200, 16);
    const r2 = u8.slice(200, 216);
    assert.deepEqual(r1, r2);
    assert.ok(r1.some((b) => b !== 0));
    assert.equal(imp.wasi_snapshot_preview1.clock_time_get(0, 1000n, 300), 0);
    assert.equal(dv.getBigUint64(300, true), BigInt(Abi.FIXED_TIME_MS) * 1000000n);
    assert.throws(() => imp.wasi_snapshot_preview1.proc_exit(3), (e) => e instanceof Abi.TkError && e.code === Abi.ERR.EXIT);
    const s = 'Gr' + String.fromCodePoint(0xfc, 0xdf) + 'e ' + String.fromCodePoint(0x266a, 0x1f3b5);
    const enc = Abi.utf8.encodeFallback(s);
    assert.deepEqual(enc, new TextEncoder().encode(s));
    assert.equal(Abi.utf8.decodeFallback(enc), s);
    assert.equal(Abi.utf8.decode(enc), s);
    assert.ok(Abi.isHvlBytes(Uint8Array.of(84, 72, 88, 0, 0)));
    assert.ok(Abi.isHvlBytes(Uint8Array.of(72, 86, 76, 1)));
    assert.ok(!Abi.isHvlBytes(Uint8Array.of(72, 86, 76, 2)));
    assert.ok(!Abi.isHvlBytes(Uint8Array.of(77, 46, 75, 46)));
}

async function main() {
    abiUnit();
    console.log('synth-studio-tracker: all checks passed');
}

main().catch((err) => { console.error(err); process.exit(1); });
```

- [ ] **Step 2: Run it and watch it fail**

Run: `node scripts/test-synth-studio-tracker.mjs`
Expected: it fails with `ENOENT: no such file or directory, open 'ui/js/desktop/apps/synth-studio-tracker-abi.js'`.

- [ ] **Step 3: Write the ABI module**

Create `ui/js/desktop/apps/synth-studio-tracker-abi.js`:

```js
// SPDX-License-Identifier: MIT
// Synth Studio Tracker: JavaScript side of the tk_* C ABI shared by the tracker engines
// (openmpt.wasm, hvl.wasm, later uade.wasm). One file for every realm: main thread,
// AudioWorkletGlobalScope (added with audioWorklet.addModule before the worklet), the classic
// render Worker (importScripts) and Node tests. No DOM, no fetch, no emscripten glue.
(function (root, factory) {
    const api = factory(root);
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    else root.SynthStudioTrackerAbi = api;
})(typeof globalThis !== 'undefined' ? globalThis : self, function (root) {
    'use strict';

    const ABI_VERSION = 1;
    const ENGINE = Object.freeze({ openmpt: 1, hvl: 2, uade: 3 });
    const ENGINE_NAME = Object.freeze({ 1: 'openmpt', 2: 'hvl', 3: 'uade' });
    const ERR = Object.freeze({
        ARG: -1, NOMEM: -2, FORMAT: -3, STATE: -4, RANGE: -5, UNSUPPORTED: -6, NOT_EDITABLE: -7, INTERNAL: -8,
        ABI: -100, NO_EXPORT: -101, EXIT: -102
    });
    const LOAD = Object.freeze({ PLAYER: 0, EDITOR: 1 });
    const STR = Object.freeze({
        TITLE: 1, TYPE: 2, TYPE_LONG: 3, TRACKER: 4, ARTIST: 5, MESSAGE: 6, SAMPLE_NAMES: 7,
        INSTRUMENT_NAMES: 8, SUBSONG_NAMES: 9, EXTENSIONS: 10, WARNINGS: 11, MISSING_FILES: 12
    });
    const CTL = Object.freeze({ LOOP: 1, AMIGA_FILTER: 2, STEREO_SEPARATION: 3, MAX_SECONDS: 4, GAIN_MB: 5 });
    const CTL_INVALID = -2147483648;
    const MAX_FRAMES = 4096;
    const MAX_VU_CHANNELS = 64;
    const FIXED_TIME_MS = 946684800000; // 2000-01-01T00:00:00Z keeps engine output deterministic
    const KNOWN_IMPORTS = Object.freeze({
        wasi_snapshot_preview1: Object.freeze([
            'fd_write', 'fd_read', 'fd_close', 'fd_seek', 'fd_fdstat_get', 'fd_prestat_get', 'fd_prestat_dir_name',
            'path_open', 'environ_sizes_get', 'environ_get', 'args_sizes_get', 'args_get', 'clock_time_get',
            'clock_res_get', 'random_get', 'sched_yield', 'proc_exit'
        ]),
        env: Object.freeze([
            'emscripten_notify_memory_growth', 'emscripten_resize_heap', 'emscripten_date_now', 'emscripten_get_now',
            '_emscripten_get_now_is_monotonic', '_abort_js', '_tzset_js', '_localtime_js', '_gmtime_js',
            '_mktime_js', '_timegm_js'
        ])
    });

    class TkError extends Error {
        constructor(code, op) {
            super('tracker engine error ' + code + ' in ' + op);
            this.name = 'TkError';
            this.code = code;
            this.op = op;
        }
    }

    // ---- UTF-8 (the AudioWorkletGlobalScope may lack TextEncoder/TextDecoder) ----------------

    function encodeFallback(str) {
        const out = [];
        for (const ch of String(str)) {
            let c = ch.codePointAt(0);
            if (c >= 0xd800 && c <= 0xdfff) c = 0xfffd;
            if (c < 0x80) out.push(c);
            else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
            else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
            else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
        }
        return Uint8Array.from(out);
    }

    function decodeFallback(bytes) {
        let s = '';
        for (let i = 0; i < bytes.length;) {
            const b = bytes[i];
            let c = 0xfffd, n = 1;
            if (b < 0x80) c = b;
            else if (b >= 0xc2 && b < 0xe0 && i + 1 < bytes.length) { c = ((b & 31) << 6) | (bytes[i + 1] & 63); n = 2; }
            else if (b >= 0xe0 && b < 0xf0 && i + 2 < bytes.length) { c = ((b & 15) << 12) | ((bytes[i + 1] & 63) << 6) | (bytes[i + 2] & 63); n = 3; }
            else if (b >= 0xf0 && b < 0xf5 && i + 3 < bytes.length) { c = ((b & 7) << 18) | ((bytes[i + 1] & 63) << 12) | ((bytes[i + 2] & 63) << 6) | (bytes[i + 3] & 63); n = 4; }
            s += String.fromCodePoint(c);
            i += n;
        }
        return s;
    }

    const utf8 = {
        encode(str) { return typeof root.TextEncoder === 'function' ? new root.TextEncoder().encode(String(str)) : encodeFallback(str); },
        decode(bytes) { return typeof root.TextDecoder === 'function' ? new root.TextDecoder('utf-8').decode(bytes) : decodeFallback(bytes); },
        encodeFallback,
        decodeFallback
    };

    function toU8(data) {
        if (data instanceof Uint8Array) return data;
        if (data instanceof ArrayBuffer) return new Uint8Array(data);
        if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
        throw new TkError(ERR.ARG, 'bytes');
    }

    function latin1(text, max) {
        const s = String(text || '');
        const out = new Uint8Array(Math.min(s.length, max));
        for (let i = 0; i < out.length; i++) { const c = s.charCodeAt(i); out[i] = c < 256 ? c : 63; }
        return out;
    }

    // ---- WASI and env imports -----------------------------------------------------------------

    function wasiImports(getMemory, opts) {
        const log = opts && typeof opts.log === 'function' ? opts.log : null;
        let seed = 0x9e3779b9 | 0;
        const view = () => new DataView(getMemory().buffer);
        const bytes = () => new Uint8Array(getMemory().buffer);
        const zeroTm = (tm) => { if (typeof tm === 'number') bytes().fill(0, tm, tm + 44); };
        const wasi = {
            fd_write(fd, iovs, iovsLen, nwritten) {
                const dv = view();
                let total = 0;
                const parts = log ? [] : null;
                for (let i = 0; i < iovsLen; i++) {
                    const p = dv.getUint32(iovs + i * 8, true);
                    const n = dv.getUint32(iovs + i * 8 + 4, true);
                    total += n;
                    if (parts) parts.push(bytes().slice(p, p + n));
                }
                dv.setUint32(nwritten, total, true);
                if (parts && (fd === 1 || fd === 2) && total) {
                    const all = new Uint8Array(total);
                    let o = 0;
                    for (const x of parts) { all.set(x, o); o += x.length; }
                    log(utf8.decode(all));
                }
                return 0;
            },
            fd_read(fd, iovs, iovsLen, nread) { view().setUint32(nread, 0, true); return 8; },
            fd_close() { return 0; },
            fd_seek() { return 70; },
            fd_fdstat_get(fd, ptr) {
                if (fd > 2) return 8;
                bytes().fill(0, ptr, ptr + 24);
                view().setUint8(ptr, 2);
                return 0;
            },
            fd_prestat_get() { return 8; },
            fd_prestat_dir_name() { return 8; },
            path_open() { return 52; },
            environ_sizes_get(countPtr, sizePtr) { const dv = view(); dv.setUint32(countPtr, 0, true); dv.setUint32(sizePtr, 0, true); return 0; },
            environ_get() { return 0; },
            args_sizes_get(countPtr, sizePtr) { const dv = view(); dv.setUint32(countPtr, 0, true); dv.setUint32(sizePtr, 0, true); return 0; },
            args_get() { return 0; },
            clock_time_get(id, precision, timePtr) { view().setBigUint64(timePtr, BigInt(FIXED_TIME_MS) * 1000000n, true); return 0; },
            clock_res_get(id, resPtr) { view().setBigUint64(resPtr, 1000n, true); return 0; },
            random_get(ptr, len) {
                const b = bytes();
                for (let i = 0; i < len; i++) {
                    seed ^= seed << 13;
                    seed ^= seed >>> 17;
                    seed ^= seed << 5;
                    b[ptr + i] = seed & 255;
                }
                return 0;
            },
            sched_yield() { return 0; },
            proc_exit(code) { throw new TkError(ERR.EXIT, 'proc_exit ' + code); }
        };
        const env = {
            emscripten_notify_memory_growth() {},
            emscripten_resize_heap() { return 0; },
            emscripten_date_now() { return FIXED_TIME_MS; },
            emscripten_get_now() { return 0; },
            _emscripten_get_now_is_monotonic() { return 1; },
            _abort_js() { throw new TkError(ERR.INTERNAL, 'abort'); },
            _tzset_js() {},
            _localtime_js(time, tm) { zeroTm(tm); },
            _gmtime_js(time, tm) { zeroTm(tm); },
            _mktime_js() { return FIXED_TIME_MS / 1000; },
            _timegm_js() { return FIXED_TIME_MS / 1000; }
        };
        return { wasi_snapshot_preview1: wasi, env };
    }

    // ---- instantiation and binding -----------------------------------------------------------

    function finish(instance) {
        const ex = instance.exports;
        if (typeof ex._initialize === 'function') ex._initialize();
        else if (typeof ex.__wasm_call_ctors === 'function') ex.__wasm_call_ctors();
        if (typeof ex.tk_abi_version !== 'function' || ex.tk_abi_version() !== ABI_VERSION) throw new TkError(ERR.ABI, 'tk_abi_version');
        return bind(ex);
    }

    async function instantiate(source, opts) {
        const module = source instanceof WebAssembly.Module ? source : await WebAssembly.compile(toU8(source));
        const ref = { memory: null };
        const instance = await WebAssembly.instantiate(module, wasiImports(() => ref.memory, opts));
        ref.memory = instance.exports.memory;
        return finish(instance);
    }

    function instantiateSync(source, opts) {
        const module = source instanceof WebAssembly.Module ? source : new WebAssembly.Module(toU8(source));
        const ref = { memory: null };
        const instance = new WebAssembly.Instance(module, wasiImports(() => ref.memory, opts));
        ref.memory = instance.exports.memory;
        return finish(instance);
    }

    function bind(ex) {
        const need = (name) => {
            const f = ex[name];
            if (typeof f !== 'function') throw new TkError(ERR.NO_EXPORT, name);
            return f;
        };
        const check = (code, op) => { if (typeof code === 'number' && code < 0) throw new TkError(code, op); return code; };
        const buf = () => ex.memory.buffer;
        const withBytes = (data, fn) => {
            const src = toU8(data);
            const n = src.length;
            const p = need('tk_alloc')(Math.max(1, n));
            if (!p) throw new TkError(ERR.NOMEM, 'tk_alloc');
            try {
                new Uint8Array(buf(), p, n).set(src);
                return fn(p, n);
            } finally {
                ex.tk_free(p);
            }
        };
        const io = (len) => utf8.decode(new Uint8Array(buf(), ex.tk_io_ptr(), len).slice());
        const id = ex.tk_engine_id();
        return {
            exports: ex,
            id,
            name: ENGINE_NAME[id] || 'unknown',
            has(name) { return typeof ex[name] === 'function'; },
            create(rate) { const h = ex.tk_create(rate | 0); if (!h) throw new TkError(ERR.ARG, 'create'); return h; },
            destroy(h) { if (h) ex.tk_destroy(h); },
            load(h, bytes, flags) { return check(withBytes(bytes, (p, n) => ex.tk_load(h, p, n, flags | 0)), 'load'); },
            render(h, frames) {
                const n = frames | 0;
                const got = check(ex.tk_render(h, n), 'render');
                return { frames: got, data: new Float32Array(buf(), ex.tk_out_ptr(h), n * 2) };
            },
            setPlaying(h, on) { return check(ex.tk_set_playing(h, on ? 1 : 0), 'setPlaying'); },
            isEnded(h) { return check(ex.tk_is_ended(h), 'isEnded') === 1; },
            state(h) {
                const order = check(ex.tk_get_order(h), 'state');
                const pattern = ex.tk_get_pattern(h);
                return {
                    order,
                    row: check(ex.tk_get_row(h), 'state'),
                    pattern: pattern >= 0 ? pattern : -1,
                    speed: check(ex.tk_get_speed(h), 'state'),
                    tempo: ex.tk_get_tempo(h),
                    seconds: ex.tk_get_position_seconds(h),
                    subsong: check(ex.tk_get_subsong(h), 'state'),
                    ended: ex.tk_is_ended(h) === 1
                };
            },
            channels(h) { return check(ex.tk_get_num_channels(h), 'channels'); },
            duration(h) {
                const d = ex.tk_get_duration_seconds(h);
                if (d === ERR.STATE || d === ERR.ARG || d === ERR.INTERNAL) throw new TkError(d, 'duration');
                return d < 0 ? -1 : d;
            },
            subsongs(h) { return check(ex.tk_get_num_subsongs(h), 'subsongs'); },
            subsong(h) { return check(ex.tk_get_subsong(h), 'subsong'); },
            selectSubsong(h, n) { return check(ex.tk_select_subsong(h, n | 0), 'selectSubsong'); },
            seekSeconds(h, seconds) { return check(ex.tk_seek_seconds(h, Number(seconds)), 'seekSeconds'); },
            setPosition(h, order, row) { return check(ex.tk_set_position(h, order | 0, row | 0), 'setPosition'); },
            string(h, key) { return io(check(ex.tk_get_string(h, key | 0), 'string')); },
            vu(h, channels) {
                const c = Math.max(0, Math.min(MAX_VU_CHANNELS, channels | 0));
                return new Float32Array(buf(), ex.tk_vu_ptr(h), c * 2).slice();
            },
            setCtl(h, ctl, value) { return check(ex.tk_set_ctl(h, ctl | 0, value | 0), 'setCtl'); },
            getCtl(h, ctl) {
                const v = ex.tk_get_ctl(h, ctl | 0);
                if (v === CTL_INVALID) throw new TkError(ERR.UNSUPPORTED, 'getCtl');
                return v;
            },
            setChannelMute(h, channel, mute) { return check(ex.tk_set_channel_mute(h, channel | 0, mute ? 1 : 0), 'setChannelMute'); },
            probe(bytes) { return withBytes(bytes, (p, n) => need('tk_probe')(p, n)); },
            orders(h) {
                const n = check(need('tk_get_num_orders')(h), 'orders');
                const out = [];
                for (let i = 0; i < n; i++) out.push(check(ex.tk_get_order_pattern(h, i), 'orders'));
                return out;
            },
            numPatterns(h) { return check(need('tk_get_num_patterns')(h), 'numPatterns'); },
            patternRows(h, p) { return check(need('tk_get_pattern_rows')(h, p | 0), 'patternRows'); },
            patternText(h, p) {
                const len = check(need('tk_format_pattern')(h, p | 0), 'patternText');
                if (!len) return [];
                return io(len).split('\n').map((r) => r.split('|'));
            },
            setCell(h, p, r, c, word) { return check(need('tk_mod_set_cell')(h, p | 0, r | 0, c | 0, word | 0), 'setCell'); },
            setOrders(h, table, length, restart) {
                const t = new Uint8Array(128);
                t.set(toU8(table).subarray(0, 128));
                return check(withBytes(t, (p) => need('tk_mod_set_orders')(h, p, length | 0, restart | 0)), 'setOrders');
            },
            setSample(h, slot, pcm, loopStart, loopLength, volume, finetune, name) {
                const nm = latin1(name, 22);
                return check(withBytes(pcm, (pp, n) => withBytes(nm, (np) => need('tk_mod_set_sample')(
                    h, slot | 0, pp, n, loopStart | 0, loopLength | 0, volume | 0, finetune | 0, np, nm.length))), 'setSample');
            },
            setSampleProps(h, slot, loopStart, loopLength, volume, finetune) {
                return check(need('tk_mod_set_sample_props')(h, slot | 0, loopStart | 0, loopLength | 0, volume | 0, finetune | 0), 'setSampleProps');
            },
            setInitialTempo(h, speed, bpm) { return check(need('tk_mod_set_initial_tempo')(h, speed | 0, bpm | 0), 'setInitialTempo'); },
            playPattern(h, pattern, row) { return check(need('tk_mod_play_pattern')(h, pattern | 0, row | 0), 'playPattern'); },
            playNote(h, sample, note, volume) { return check(need('tk_mod_play_note')(h, sample | 0, note | 0, Number(volume)), 'playNote'); },
            stopNote(h, voice) { return check(need('tk_mod_stop_note')(h, voice | 0), 'stopNote'); },
            setFilename(h, name) { return check(withBytes(utf8.encode(name), (p, n) => need('tk_set_filename')(h, p, n)), 'setFilename'); },
            addFile(h, name, bytes) {
                const nm = utf8.encode(name);
                return check(withBytes(bytes, (dp, dn) => withBytes(nm, (np, nn) => need('tk_add_file')(h, np, nn, dp, dn))), 'addFile');
            },
            clearFiles(h) { return check(need('tk_clear_files')(h), 'clearFiles'); }
        };
    }

    function readInfo(eng, h) {
        const list = (key) => { const s = eng.string(h, key); return s ? s.split('\n') : []; };
        const openmpt = eng.name === 'openmpt';
        const type = eng.string(h, STR.TYPE);
        const channels = eng.channels(h);
        const patternRows = [];
        if (openmpt) {
            const n = eng.numPatterns(h);
            for (let p = 0; p < n; p++) patternRows.push(eng.patternRows(h, p));
        }
        return {
            engine: eng.name,
            title: eng.string(h, STR.TITLE),
            type,
            typeLong: eng.string(h, STR.TYPE_LONG),
            tracker: eng.string(h, STR.TRACKER),
            artist: eng.string(h, STR.ARTIST),
            message: eng.string(h, STR.MESSAGE),
            warnings: eng.string(h, STR.WARNINGS),
            channels,
            subsongs: eng.subsongs(h),
            subsong: eng.subsong(h),
            subsongNames: list(STR.SUBSONG_NAMES),
            duration: eng.duration(h),
            sampleNames: list(STR.SAMPLE_NAMES),
            instrumentNames: list(STR.INSTRUMENT_NAMES),
            orders: openmpt ? eng.orders(h) : [],
            patternRows,
            seekable: openmpt,
            editable: openmpt && (type === 'mod' || type === 'stk') && (channels === 4 || channels === 6 || channels === 8),
            missing: list(STR.MISSING_FILES)
        };
    }

    function isHvlBytes(bytes) {
        const b = toU8(bytes);
        if (b.length < 4) return false;
        if (b[0] === 84 && b[1] === 72 && b[2] === 88 && b[3] < 3) return true;
        return b[0] === 72 && b[1] === 86 && b[2] === 76 && b[3] <= 1;
    }

    return {
        ABI_VERSION, ENGINE, ENGINE_NAME, ERR, LOAD, STR, CTL, CTL_INVALID, MAX_FRAMES, MAX_VU_CHANNELS, FIXED_TIME_MS,
        KNOWN_IMPORTS, TkError, utf8, wasiImports, instantiate, instantiateSync, bind, readInfo, isHvlBytes
    };
});
```

- [ ] **Step 4: Run the test and watch it pass**

Run: `node scripts/test-synth-studio-tracker.mjs`
Expected: `synth-studio-tracker: all checks passed`.

- [ ] **Step 5: Wire the test into `test:synth-studio`**

In `package.json` line 16, replace

```
"test:synth-studio": "node scripts/test-synth-studio-audio.mjs && node scripts/test-synth-studio-designer.mjs && node scripts/test-synth-studio-controls.mjs && node scripts/test-synth-studio-curves.mjs && node scripts/test-synth-studio-audio-clips.mjs && node scripts/test-synth-studio-rb338.mjs",
```

with

```
"test:synth-studio": "node scripts/test-synth-studio-audio.mjs && node scripts/test-synth-studio-designer.mjs && node scripts/test-synth-studio-controls.mjs && node scripts/test-synth-studio-curves.mjs && node scripts/test-synth-studio-audio-clips.mjs && node scripts/test-synth-studio-rb338.mjs && node scripts/test-synth-studio-tracker.mjs",
```

- [ ] **Step 6: Run the whole suite**

Run: `npm run test:synth-studio`
Expected: exit code 0, with `synth-studio-tracker: all checks passed` as the last line.

- [ ] **Step 7: Graph check before commit**

Run: `git add ui/js/desktop/apps/synth-studio-tracker-abi.js scripts/test-synth-studio-tracker.mjs package.json; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .`
Expected: only these three files, with `partial` and `truncated` false.

- [ ] **Step 8: Commit**

Run: `git commit -m "feat(tracker): add the tk ABI JavaScript module and its unit test" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`

### Task 3: Pinned sources, patch and build script

**Files:**
- Create: `tools/tracker-wasm/sources.json`, `tools/tracker-wasm/patches/libopenmpt-0.8.10.json`, `scripts/build-tracker-vendor.mjs`

- [ ] **Step 1: Write `sources.json` (HivelyTracker hashes are filled by `--pin` in Step 5)**

Create `tools/tracker-wasm/sources.json`:

```json
{
  "libopenmpt": {
    "version": "0.8.10",
    "url": "https://lib.openmpt.org/files/libopenmpt/src/libopenmpt-0.8.10+release.makefile.tar.gz",
    "sha256": "95073a10d33d0ed4352f41b68edccb9636002d2626f9fd2e00b191fcaabdd876",
    "dir": "libopenmpt-0.8.10+release",
    "license": "BSD-3-Clause",
    "patches": "patches/libopenmpt-0.8.10.json"
  },
  "hivelytracker": {
    "repo": "https://github.com/pete-gordon/hivelytracker",
    "commit": "f393ca7c6416f00bcb574b334a7e8b57dcb19eb2",
    "raw": "https://raw.githubusercontent.com/pete-gordon/hivelytracker/",
    "license": "BSD-3-Clause",
    "files": [
      { "path": "hvl2wav/replay.c", "sha256": null },
      { "path": "hvl2wav/replay.h", "sha256": null },
      { "path": "hvl2wav/types.h", "sha256": null },
      { "path": "LICENSE", "sha256": null }
    ]
  }
}
```

- [ ] **Step 2: Write the export-macro patch**

Create `tools/tracker-wasm/patches/libopenmpt-0.8.10.json`:

```json
{
  "patches": [
    {
      "why": "Under emscripten LIBOPENMPT_API adds __attribute__((used)), which would export every C++ API symbol; AURAGO_TRACKER_WASM falls through to the plain GCC/clang visibility branch so only the tk_* ABI is exported.",
      "file": "libopenmpt/libopenmpt_config.h",
      "find": "#elif defined(__EMSCRIPTEN__)\n",
      "replace": "#elif defined(__EMSCRIPTEN__) && !defined(AURAGO_TRACKER_WASM)\n",
      "count": 1
    }
  ]
}
```

- [ ] **Step 3: Write the build script**

Create `scripts/build-tracker-vendor.mjs`:

```js
#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Synth Studio Tracker vendor build. Builds the tracker engines as standalone WebAssembly with the
// raw tk_* C ABI (plan 0 contract a; no emscripten JavaScript):
//   openmpt.wasm  libopenmpt 0.8.10 + AuraGo edit glue      (BSD-3-Clause + MIT)
//   hvl.wasm      HivelyTracker replayer + AuraGo glue       (BSD-3-Clause + MIT)
// and writes ui/js/vendor/tracker/{*.wasm, manifest.json, LICENSES.md, licenses/}.
//
// Modes:
//   (none)                        full build of every engine, then all artefacts and the manifest
//   --engine <name>               build one engine's .wasm into ui/js/vendor/tracker (no manifest)
//   --check                       fast: artefacts vs manifest.json (hashes, imports, exports, sizes)
//   --rebuild-check               clean rebuild into a temp dir, byte-compare with the committed files
//   --prepare                     download, verify, extract and patch the sources, then exit
//   --toolchain                   verify the pinned emsdk and probe the wasm exception flags
//   --pin --reference-hvl <dir>   fill the HivelyTracker hashes in sources.json after comparing the
//                                 downloads with a local checkout of the pinned commit
// Env: EMSDK (default C:/dev/emsdk on Windows), EMSDK_PYTHON, AURAGO_TRACKER_CACHE, AURAGO_TRACKER_JOBS.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { createHash } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TOOLS = path.join(ROOT, 'tools', 'tracker-wasm');
const GLUE = path.join(TOOLS, 'glue');
const OUT = path.join(ROOT, 'ui', 'js', 'vendor', 'tracker');
const SOURCES_FILE = path.join(TOOLS, 'sources.json');
const ABI_FILE = path.join(ROOT, 'ui', 'js', 'desktop', 'apps', 'synth-studio-tracker-abi.js');
const CACHE = process.env.AURAGO_TRACKER_CACHE || path.join(os.homedir(), '.cache', 'aurago-tracker-wasm');
const EMSDK = process.env.EMSDK || (process.platform === 'win32' ? 'C:/dev/emsdk' : '');
const OPT = '-O3';

const ENGINES = {
    openmpt: { id: 1, file: 'openmpt.wasm', exports: ['exports-common.txt', 'exports-openmpt.txt'], maxBytes: 4 * 1024 * 1024, initialMemory: 33554432, exceptions: true },
    hvl: { id: 2, file: 'hvl.wasm', exports: ['exports-common.txt'], maxBytes: 256 * 1024, initialMemory: 16777216, exceptions: false }
};

const lf = (s) => s.replace(/\r\n/g, '\n');
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
const readText = (file) => lf(fs.readFileSync(file, 'utf8'));
const mkdirp = (dir) => fs.mkdirSync(dir, { recursive: true });
const fwd = (p) => p.replace(/\\/g, '/');

function loadUmd(file) {
    const mod = { exports: {} };
    new Function('module', 'exports', fs.readFileSync(file, 'utf8'))(mod, mod.exports);
    return mod.exports;
}

const Abi = loadUmd(ABI_FILE);
const SOURCES = JSON.parse(readText(SOURCES_FILE));
const EMSDK_VERSION = readText(path.join(TOOLS, 'emsdk-version.txt')).trim();

function parseArgs(argv) {
    const o = { mode: 'build', engine: null, referenceHvl: null };
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i];
        if (a === '--check') o.mode = 'check';
        else if (a === '--rebuild-check') o.mode = 'rebuild-check';
        else if (a === '--prepare') o.mode = 'prepare';
        else if (a === '--toolchain') o.mode = 'toolchain';
        else if (a === '--pin') o.mode = 'pin';
        else if (a === '--engine') o.engine = argv[++i];
        else if (a === '--reference-hvl') o.referenceHvl = argv[++i];
        else throw new Error('unknown argument: ' + a);
    }
    if (o.engine && !ENGINES[o.engine]) throw new Error('unknown engine: ' + o.engine);
    return o;
}

// ---- toolchain ---------------------------------------------------------------------------------

let toolchainCache = null;
function toolchain() {
    if (toolchainCache) return toolchainCache;
    if (!EMSDK || !fs.existsSync(EMSDK)) throw new Error('emsdk not found; set EMSDK (expected C:/dev/emsdk)');
    const emccPy = path.join(EMSDK, 'upstream', 'emscripten', 'emcc.py');
    if (!fs.existsSync(emccPy)) throw new Error('emcc.py missing: ' + emccPy + ' (run emsdk install/activate ' + EMSDK_VERSION + ')');
    let python = process.env.EMSDK_PYTHON || '';
    if (!python) {
        const pyRoot = path.join(EMSDK, 'python');
        if (fs.existsSync(pyRoot)) {
            const exe = process.platform === 'win32' ? 'python.exe' : path.join('bin', 'python3');
            const found = fs.readdirSync(pyRoot).sort().reverse().map((d) => path.join(pyRoot, d, exe)).find((p) => fs.existsSync(p));
            if (found) python = found;
        }
    }
    if (!python) python = process.platform === 'win32' ? 'python' : 'python3';
    const env = { ...process.env, EMSDK };
    const config = path.join(EMSDK, '.emscripten');
    if (fs.existsSync(config)) env.EM_CONFIG = config;
    const res = spawnSync(python, [emccPy, '--version'], { env, encoding: 'utf8', windowsHide: true });
    if (res.status !== 0) throw new Error('emcc --version failed: ' + (res.stderr || res.error));
    const m = /\) (\d+\.\d+\.\d+)/.exec(res.stdout);
    if (!m) throw new Error('cannot parse emcc --version: ' + res.stdout.split('\n')[0]);
    if (m[1] !== EMSDK_VERSION) throw new Error('emcc ' + m[1] + ' is active, but tools/tracker-wasm/emsdk-version.txt pins ' + EMSDK_VERSION);
    toolchainCache = { python, emccPy, env, version: m[1], eh: null };
    return toolchainCache;
}

function runEmcc(args, cwd) {
    const tc = toolchain();
    return new Promise((resolve, reject) => {
        const child = spawn(tc.python, [tc.emccPy, ...args], { cwd, env: tc.env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
        let log = '';
        child.stdout.on('data', (d) => { log += d; });
        child.stderr.on('data', (d) => { log += d; });
        child.on('error', reject);
        child.on('close', (code) => {
            if (code === 0) resolve(log);
            else reject(new Error('emcc exited ' + code + ' (cwd ' + cwd + '): ' + args.join(' ') + '\n' + log.slice(-6000)));
        });
    });
}

const EH_PROBE = [
    'extern "C" int tk_probe_eh(int x) {',
    '    try { if (x) throw x; } catch (int y) { return y + 1; }',
    '    return 0;',
    '}',
    ''
].join('\n');

async function exceptionFlags() {
    const tc = toolchain();
    if (tc.eh) return tc.eh;
    const dir = path.join(CACHE, 'probe');
    mkdirp(dir);
    fs.writeFileSync(path.join(dir, 'eh.cpp'), EH_PROBE);
    const base = ['-O2', 'eh.cpp', '-o', 'eh.wasm', '--no-entry', '-sSTANDALONE_WASM=1', '-sEXPORTED_FUNCTIONS=_tk_probe_eh'];
    const tries = [
        { mode: 'legacy', flags: ['-fwasm-exceptions', '-sWASM_LEGACY_EXCEPTIONS=1'] },
        { mode: 'exnref', flags: ['-fwasm-exceptions'] }
    ];
    let last = null;
    for (const t of tries) {
        try {
            await runEmcc([...t.flags, ...base], dir);
            const mod = new WebAssembly.Module(fs.readFileSync(path.join(dir, 'eh.wasm')));
            const imports = {};
            for (const imp of WebAssembly.Module.imports(mod)) (imports[imp.module] ||= {})[imp.name] = () => 0;
            const inst = new WebAssembly.Instance(mod, imports);
            if (inst.exports._initialize) inst.exports._initialize();
            if (inst.exports.tk_probe_eh(6) !== 7) throw new Error('exception probe returned a wrong value');
            tc.eh = t;
            return t;
        } catch (err) {
            last = err;
        }
    }
    throw new Error('no working wasm exception mode: ' + (last && last.message));
}

// ---- sources -----------------------------------------------------------------------------------

async function fetchVerified(url, expected, dest) {
    if (fs.existsSync(dest)) {
        const have = fs.readFileSync(dest);
        if (!expected || sha256(have) === expected) return have;
    }
    const res = await fetch(url);
    if (!res.ok) throw new Error('download failed ' + res.status + ': ' + url);
    const buf = Buffer.from(await res.arrayBuffer());
    const got = sha256(buf);
    if (expected && got !== expected) throw new Error('SHA-256 mismatch for ' + url + ': got ' + got + ', want ' + expected);
    mkdirp(path.dirname(dest));
    fs.writeFileSync(dest + '.part', buf);
    fs.renameSync(dest + '.part', dest);
    return buf;
}

function safeRel(name) {
    const norm = fwd(name).replace(/^\.\//, '');
    if (!norm || norm.startsWith('/') || /^[A-Za-z]:/.test(norm) || norm.split('/').some((p) => p === '..')) throw new Error('unsafe path in archive: ' + name);
    return norm;
}

function untar(buf, dest) {
    const field = (h, a, b) => { const s = h.subarray(a, b); const z = s.indexOf(0); return s.subarray(0, z < 0 ? s.length : z).toString('utf8'); };
    let off = 0, longName = null, paxPath = null, count = 0;
    while (off + 512 <= buf.length) {
        const h = buf.subarray(off, off + 512);
        if (h.every((b) => b === 0)) break;
        let name = field(h, 0, 100);
        const size = parseInt(field(h, 124, 136).trim() || '0', 8);
        const type = h[156] === 0 ? '0' : String.fromCharCode(h[156]);
        if (h.subarray(257, 263).toString('latin1') === 'ustar\0') {
            const prefix = field(h, 345, 500);
            if (prefix) name = prefix + '/' + name;
        }
        off += 512;
        const data = buf.subarray(off, off + size);
        off += Math.ceil(size / 512) * 512;
        if (type === 'L') { longName = data.toString('utf8').replace(/\0+$/, ''); continue; }
        if (type === 'x') { const m = /(?:^|\n)\d+ path=([^\n]*)\n/.exec(data.toString('utf8')); paxPath = m ? m[1] : null; continue; }
        if (type === 'g') continue;
        if (longName !== null) { name = longName; longName = null; }
        if (paxPath !== null) { name = paxPath; paxPath = null; }
        const rel = safeRel(name);
        const target = path.join(dest, ...rel.split('/').filter(Boolean));
        if (type === '5') { mkdirp(target); continue; }
        if (type !== '0' && type !== '7') continue; // links and devices are skipped
        mkdirp(path.dirname(target));
        fs.writeFileSync(target, data);
        count++;
    }
    return count;
}

function applyPatches(root, spec) {
    for (const p of spec.patches) {
        const file = path.join(root, ...p.file.split('/'));
        const text = fs.readFileSync(file, 'utf8');
        const crlf = text.includes('\r\n');
        const find = crlf ? p.find.replace(/\n/g, '\r\n') : p.find;
        const repl = crlf ? p.replace.replace(/\n/g, '\r\n') : p.replace;
        const count = text.split(find).length - 1;
        if (count !== p.count) throw new Error('patch for ' + p.file + ' expected ' + p.count + ' match(es), found ' + count);
        fs.writeFileSync(file, text.split(find).join(repl));
    }
}

async function prepareOpenmpt() {
    const s = SOURCES.libopenmpt;
    const patchText = readText(path.join(TOOLS, s.patches));
    const dir = path.join(CACHE, 'src', 'libopenmpt-' + s.version + '-' + sha256(Buffer.from(s.sha256 + patchText)).slice(0, 12));
    const root = path.join(dir, s.dir);
    if (fs.existsSync(path.join(dir, '.complete'))) return root;
    const tgz = await fetchVerified(s.url, s.sha256, path.join(CACHE, 'dl', path.basename(new URL(s.url).pathname)));
    fs.rmSync(dir, { recursive: true, force: true });
    mkdirp(dir);
    const files = untar(zlib.gunzipSync(tgz), dir);
    if (!fs.existsSync(root)) throw new Error('archive has no top directory ' + s.dir);
    applyPatches(root, JSON.parse(patchText));
    fs.writeFileSync(path.join(dir, '.complete'), String(files) + '\n');
    return root;
}

async function prepareHvl(opts) {
    const allowUnpinned = !!(opts && opts.allowUnpinned);
    const s = SOURCES.hivelytracker;
    const dir = path.join(CACHE, 'src', 'hivelytracker-' + s.commit.slice(0, 12));
    for (const f of s.files) {
        if (!f.sha256 && !allowUnpinned) throw new Error('sources.json: ' + f.path + ' has no sha256; run --pin --reference-hvl <checkout> first');
        await fetchVerified(s.raw + s.commit + '/' + f.path, f.sha256, path.join(dir, ...f.path.split('/')));
    }
    return dir;
}

async function pin(referenceDir) {
    if (!referenceDir || !fs.existsSync(referenceDir)) throw new Error('--pin needs --reference-hvl <local checkout of ' + SOURCES.hivelytracker.commit + '>');
    const dir = await prepareHvl({ allowUnpinned: true });
    for (const f of SOURCES.hivelytracker.files) {
        const got = fs.readFileSync(path.join(dir, ...f.path.split('/')));
        const ref = fs.readFileSync(path.join(referenceDir, ...f.path.split('/')));
        if (lf(got.toString('latin1')) !== lf(ref.toString('latin1'))) throw new Error('download differs from the reference checkout: ' + f.path);
        f.sha256 = sha256(got);
    }
    fs.writeFileSync(SOURCES_FILE, JSON.stringify(SOURCES, null, 2) + '\n');
    console.log('pinned ' + SOURCES.hivelytracker.files.length + ' HivelyTracker files in tools/tracker-wasm/sources.json');
}

// ---- compile and link --------------------------------------------------------------------------

const OPENMPT_DIRS = ['src/openmpt/all', 'src/openmpt/base', 'src/openmpt/logging', 'src/openmpt/random', 'src/openmpt/fileformat_base',
    'src/openmpt/soundbase', 'src/openmpt/soundfile_data', 'common', 'soundlib', 'soundlib/plugins', 'soundlib/plugins/dmo', 'sounddsp'];
const OPENMPT_EXTRA = ['libopenmpt/libopenmpt_impl.cpp', 'libopenmpt/libopenmpt_ext_impl.cpp', 'libopenmpt/libopenmpt_cxx.cpp'];
const OPENMPT_C = ['include/miniz/miniz.c', 'include/minimp3/minimp3.c', 'include/stb_vorbis/stb_vorbis.c'];

function prefixMaps(pairs) {
    const out = [];
    for (const [abs, alias] of pairs) {
        out.push('-ffile-prefix-map=' + abs + '=' + alias);
        if (fwd(abs) !== abs) out.push('-ffile-prefix-map=' + fwd(abs) + '=' + alias);
    }
    return out;
}

function openmptUnits(src, eh) {
    const maps = prefixMaps([[src, '/src/libopenmpt'], [GLUE, '/src/glue']]);
    const defs = ['-DNDEBUG', '-DLIBOPENMPT_BUILD', '-DMPT_WITH_MINIZ', '-DMPT_WITH_MINIMP3', '-DMPT_WITH_STBVORBIS',
        '-DSTB_VORBIS_NO_PULLDATA_API', '-DSTB_VORBIS_NO_STDIO', '-DAURAGO_TRACKER_WASM'];
    const incs = ['-I' + src, '-I' + path.join(src, 'src'), '-I' + path.join(src, 'common'), '-I' + path.join(src, 'include'), '-I' + GLUE];
    const cxx = [OPT, ...eh.flags, '-std=c++20', ...defs, ...incs, ...maps];
    const cc = [OPT, ...eh.flags, '-std=c17', '-fno-strict-aliasing', ...defs, ...incs, ...maps];
    const units = [];
    for (const d of OPENMPT_DIRS) {
        const abs = path.join(src, ...d.split('/'));
        if (!fs.existsSync(abs)) continue;
        for (const f of fs.readdirSync(abs).filter((n) => n.endsWith('.cpp')).sort()) units.push({ file: path.join(abs, f), key: d + '/' + f, flags: cxx });
    }
    for (const f of OPENMPT_EXTRA) units.push({ file: path.join(src, ...f.split('/')), key: f, flags: cxx });
    for (const f of OPENMPT_C) units.push({ file: path.join(src, ...f.split('/')), key: f, flags: cc });
    for (const f of ['openmpt_glue.cpp', 'openmpt_edit.cpp']) units.push({ file: path.join(GLUE, f), key: 'glue/' + f, flags: cxx });
    return units;
}

function hvlUnits(src) {
    const flags = [OPT, '-std=c17', '-fno-strict-aliasing', '-DNDEBUG', '-I' + path.join(src, 'hvl2wav'), '-I' + GLUE,
        '-Wno-error=incompatible-pointer-types', '-Wno-error=int-conversion', '-Wno-error=implicit-function-declaration',
        ...prefixMaps([[src, '/src/hivelytracker'], [GLUE, '/src/glue']])];
    return [{ file: path.join(GLUE, 'hvl_glue.c'), key: 'glue/hvl_glue.c', flags }];
}

function salt(srcDir, ehMode) {
    const h = createHash('sha256');
    h.update(readText(SOURCES_FILE));
    h.update(EMSDK_VERSION);
    h.update(fwd(srcDir));
    h.update(ehMode);
    h.update(readText(path.join(TOOLS, SOURCES.libopenmpt.patches)));
    for (const f of fs.readdirSync(GLUE).filter((n) => n.endsWith('.h') || n.endsWith('.hpp')).sort()) h.update(f + '\n' + readText(path.join(GLUE, f)));
    return h.digest('hex');
}

async function compileAll(units, objDir, saltHex) {
    mkdirp(objDir);
    const cpus = os.availableParallelism ? os.availableParallelism() : os.cpus().length;
    const jobs = Math.max(1, Number(process.env.AURAGO_TRACKER_JOBS) || cpus - 1);
    const objs = new Array(units.length);
    let next = 0, done = 0, built = 0;
    const worker = async () => {
        while (next < units.length) {
            const i = next++;
            const u = units[i];
            const key = sha256(Buffer.from(JSON.stringify([u.key, sha256(fs.readFileSync(u.file)), u.flags.map(fwd), saltHex]))).slice(0, 40);
            const obj = path.join(objDir, key + '.o');
            if (!fs.existsSync(obj)) {
                const tmp = path.join(objDir, key + '.part.o');
                await runEmcc(['-c', u.file, '-o', tmp, ...u.flags], path.dirname(u.file));
                fs.renameSync(tmp, obj);
                built++;
            }
            objs[i] = obj;
            done++;
            if (done % 25 === 0 || done === units.length) console.log('  compiled ' + done + '/' + units.length + ' (' + built + ' new)');
        }
    };
    await Promise.all(Array.from({ length: jobs }, worker));
    return objs;
}

function exportList(engine) {
    const names = [];
    for (const f of ENGINES[engine].exports) {
        for (const line of readText(path.join(TOOLS, f)).split('\n')) {
            const t = line.trim();
            if (t && !t.startsWith('#')) names.push(t);
        }
    }
    return names;
}

async function linkEngine(engine, objs, outFile, eh) {
    const e = ENGINES[engine];
    const args = [OPT, ...(e.exceptions ? eh.flags : []), '-sSTANDALONE_WASM=1', '--no-entry', '-sALLOW_MEMORY_GROWTH=1',
        '-sINITIAL_MEMORY=' + e.initialMemory, '-sMAXIMUM_MEMORY=536870912', '-sSTACK_SIZE=1048576', '-sERROR_ON_UNDEFINED_SYMBOLS=1',
        '-sEXPORTED_FUNCTIONS=' + exportList(engine).map((n) => '_' + n).join(','), ...objs, '-o', outFile];
    mkdirp(path.dirname(outFile));
    await runEmcc(args, path.dirname(outFile));
}

function checkWasm(engine, bytes) {
    const e = ENGINES[engine];
    if (bytes.length > e.maxBytes) throw new Error(e.file + ' is ' + bytes.length + ' bytes, limit ' + e.maxBytes);
    const mod = new WebAssembly.Module(bytes);
    const imports = WebAssembly.Module.imports(mod);
    for (const imp of imports) {
        const known = Abi.KNOWN_IMPORTS[imp.module];
        if (imp.kind !== 'function' || !known || !known.includes(imp.name)) throw new Error(e.file + ' has an unsupported import ' + imp.module + '.' + imp.name + ' (' + imp.kind + ')');
    }
    const exports = WebAssembly.Module.exports(mod).map((x) => x.name);
    const missing = ['memory', ...exportList(engine)].filter((n) => !exports.includes(n));
    if (missing.length) throw new Error(e.file + ' lacks exports: ' + missing.join(', '));
    const leaked = exports.filter((n) => n.startsWith('_Z') || n.startsWith('openmpt_'));
    if (leaked.length) throw new Error(e.file + ' leaks library symbols: ' + leaked.slice(0, 8).join(', '));
    const eng = Abi.instantiateSync(mod);
    if (eng.id !== e.id) throw new Error(e.file + ' reports engine id ' + eng.id + ', want ' + e.id);
    const extensions = eng.string(0, Abi.STR.EXTENSIONS).split(';').filter(Boolean);
    return { file: e.file, id: e.id, imports: imports.map((i) => i.module + '.' + i.name).sort(), exports: exports.slice().sort(), extensions };
}

async function buildEngine(engine, outDir, objRoot) {
    const e = ENGINES[engine];
    const eh = e.exceptions ? await exceptionFlags() : { mode: 'none', flags: [] };
    const src = engine === 'openmpt' ? await prepareOpenmpt() : await prepareHvl();
    const units = engine === 'openmpt' ? openmptUnits(src, eh) : hvlUnits(src);
    console.log('building ' + engine + ' (' + units.length + ' units)');
    const objs = await compileAll(units, path.join(objRoot, engine), salt(src, eh.mode));
    const outFile = path.join(outDir, e.file);
    await linkEngine(engine, objs, outFile, eh);
    const bytes = fs.readFileSync(outFile);
    const info = checkWasm(engine, bytes);
    console.log('  ' + e.file + ': ' + bytes.length + ' bytes, imports: ' + info.imports.join(' '));
    return { src, info, eh };
}

// ---- licences and manifest ---------------------------------------------------------------------

function stbVorbisLicense(src) {
    const lines = readText(path.join(src, 'include', 'stb_vorbis', 'stb_vorbis.c')).split('\n');
    const start = lines.findIndex((l) => l.includes('This software is available under 2 licenses'));
    if (start < 0) throw new Error('stb_vorbis licence block not found');
    let end = start;
    while (end < lines.length && lines[end].trim() !== '*/') end++;
    return lines.slice(start, end).join('\n').trimEnd() + '\n';
}

function licenseFiles(openmptSrc, hvlSrc) {
    return {
        'licenses/libopenmpt-BSD-3-Clause.txt': readText(path.join(openmptSrc, 'LICENSE')),
        'licenses/miniz-MIT.txt': readText(path.join(openmptSrc, 'include', 'miniz', 'LICENSE')),
        'licenses/minimp3-CC0-1.0.txt': readText(path.join(openmptSrc, 'include', 'minimp3', 'LICENSE')),
        'licenses/stb_vorbis-MIT-or-Unlicense.txt': stbVorbisLicense(openmptSrc),
        'licenses/hivelytracker-BSD-3-Clause.txt': readText(path.join(hvlSrc, 'LICENSE'))
    };
}

function licensesMd() {
    const o = SOURCES.libopenmpt, h = SOURCES.hivelytracker;
    return [
        '# Synth Studio Tracker engines: licences',
        '',
        'Generated by `scripts/build-tracker-vendor.mjs`; do not edit by hand.',
        '',
        '| Artefact | Component | Version | Licence | Text |',
        '|---|---|---|---|---|',
        '| openmpt.wasm | libopenmpt (' + o.url + ') | ' + o.version + ' | BSD-3-Clause | licenses/libopenmpt-BSD-3-Clause.txt |',
        '| openmpt.wasm | miniz, bundled with libopenmpt ' + o.version + ' | bundled | MIT | licenses/miniz-MIT.txt |',
        '| openmpt.wasm | minimp3, bundled with libopenmpt ' + o.version + ' | bundled | CC0-1.0 | licenses/minimp3-CC0-1.0.txt |',
        '| openmpt.wasm | stb_vorbis, bundled with libopenmpt ' + o.version + ' | bundled | MIT OR Unlicense | licenses/stb_vorbis-MIT-or-Unlicense.txt |',
        '| hvl.wasm | HivelyTracker replayer hvl2wav/replay.c (' + h.repo + ') | commit ' + h.commit + ' | BSD-3-Clause | licenses/hivelytracker-BSD-3-Clause.txt |',
        '| openmpt.wasm, hvl.wasm | AuraGo tracker glue (tools/tracker-wasm/glue) | this repository | MIT | SPDX headers in the glue sources |',
        '',
        'libopenmpt: Copyright (c) 2004-2026 OpenMPT Project Developers and Contributors, Copyright (c) 1997-2003 Olivier Lapicque.',
        'HivelyTracker: Copyright (c) 2006-2018 Pete Gordon. The full licence texts are in `licenses/`.',
        ''
    ].join('\n');
}

function writeArtefacts(outDir, built) {
    const texts = { ...licenseFiles(built.openmpt.src, built.hvl.src), 'LICENSES.md': licensesMd() };
    for (const [name, text] of Object.entries(texts)) {
        const f = path.join(outDir, ...name.split('/'));
        mkdirp(path.dirname(f));
        fs.writeFileSync(f, lf(text));
    }
    const manifest = {
        schema: 1,
        abi: Abi.ABI_VERSION,
        toolchain: { emsdk: EMSDK_VERSION, exceptions: built.openmpt.eh.mode },
        sources: SOURCES,
        engines: {},
        files: {}
    };
    for (const engine of Object.keys(ENGINES)) manifest.engines[engine] = built[engine].info;
    const names = [...Object.values(ENGINES).map((e) => e.file), ...Object.keys(texts)].sort();
    for (const name of names) {
        const b = fs.readFileSync(path.join(outDir, ...name.split('/')));
        manifest.files[name] = { bytes: b.length, sha256: sha256(b) };
    }
    fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
    return manifest;
}

async function buildAll(outDir, objRoot) {
    const built = {};
    for (const engine of Object.keys(ENGINES)) built[engine] = await buildEngine(engine, outDir, objRoot);
    return writeArtefacts(outDir, built);
}

// ---- checks ------------------------------------------------------------------------------------

function check(outDir) {
    const mf = path.join(outDir, 'manifest.json');
    if (!fs.existsSync(mf)) throw new Error('missing ' + mf + '; run node scripts/build-tracker-vendor.mjs');
    const manifest = JSON.parse(fs.readFileSync(mf, 'utf8'));
    if (manifest.abi !== Abi.ABI_VERSION) throw new Error('manifest ABI ' + manifest.abi + ' != ' + Abi.ABI_VERSION);
    if (manifest.toolchain.emsdk !== EMSDK_VERSION) throw new Error('manifest emsdk ' + manifest.toolchain.emsdk + ' != pinned ' + EMSDK_VERSION);
    if (JSON.stringify(manifest.sources) !== JSON.stringify(SOURCES)) throw new Error('manifest sources differ from tools/tracker-wasm/sources.json; rebuild');
    for (const [name, rec] of Object.entries(manifest.files)) {
        const f = path.join(outDir, ...name.split('/'));
        if (!fs.existsSync(f)) throw new Error('Missing tracker asset: ' + name);
        const b = fs.readFileSync(f);
        if (b.length !== rec.bytes || sha256(b) !== rec.sha256) throw new Error('Stale tracker asset: ' + name);
    }
    const listed = new Set(Object.keys(manifest.files));
    for (const dir of ['', 'licenses']) {
        const abs = path.join(outDir, dir);
        if (!fs.existsSync(abs)) continue;
        for (const ent of fs.readdirSync(abs, { withFileTypes: true })) {
            if (!ent.isFile() || (dir === '' && ent.name === 'manifest.json')) continue;
            const rel = dir ? dir + '/' + ent.name : ent.name;
            if (!listed.has(rel)) throw new Error('Unlisted tracker asset: ' + rel);
        }
    }
    for (const [engine, rec] of Object.entries(manifest.engines)) {
        if (!ENGINES[engine]) throw new Error('manifest names unknown engine ' + engine);
        const info = checkWasm(engine, fs.readFileSync(path.join(outDir, rec.file)));
        if (JSON.stringify(info) !== JSON.stringify(rec)) throw new Error('manifest entry for ' + engine + ' does not match ' + rec.file);
    }
    console.log('tracker vendor check ok: ' + listed.size + ' files, engines ' + Object.keys(manifest.engines).join(', '));
}

async function rebuildCheck() {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'aurago-tracker-'));
    try {
        const manifest = await buildAll(path.join(tmp, 'out'), path.join(tmp, 'obj'));
        for (const name of [...Object.keys(manifest.files), 'manifest.json']) {
            const fresh = fs.readFileSync(path.join(tmp, 'out', ...name.split('/')));
            const committed = path.join(OUT, ...name.split('/'));
            if (!fs.existsSync(committed) || !fresh.equals(fs.readFileSync(committed))) throw new Error('Rebuild differs: ' + name);
        }
        console.log('tracker rebuild check ok: ' + Object.keys(manifest.files).length + ' files byte-identical');
    } finally {
        fs.rmSync(tmp, { recursive: true, force: true });
    }
}

async function main() {
    const opt = parseArgs(process.argv.slice(2));
    if (opt.mode === 'check') return check(OUT);
    if (opt.mode === 'toolchain') {
        const tc = toolchain();
        const eh = await exceptionFlags();
        console.log('emsdk ' + tc.version + ' ok; exceptions: ' + eh.mode + ' (' + eh.flags.join(' ') + ')');
        return;
    }
    if (opt.mode === 'pin') return pin(opt.referenceHvl);
    if (opt.mode === 'prepare') {
        const a = await prepareOpenmpt();
        const b = await prepareHvl();
        console.log('sources ready:\n  ' + a + '\n  ' + b);
        return;
    }
    if (opt.mode === 'rebuild-check') return rebuildCheck();
    if (opt.engine) { await buildEngine(opt.engine, OUT, path.join(CACHE, 'obj')); return; }
    const manifest = await buildAll(OUT, path.join(CACHE, 'obj'));
    console.log('tracker vendor written: ' + Object.keys(manifest.files).length + ' files to ui/js/vendor/tracker');
}

main().catch((err) => { console.error(err && err.stack ? err.stack : err); process.exit(1); });
```

- [ ] **Step 4: Verify the toolchain and the exception mode**

Run: `node scripts/build-tracker-vendor.mjs --toolchain`
Expected: `emsdk 7.0.1 ok; exceptions: legacy (-fwasm-exceptions -sWASM_LEGACY_EXCEPTIONS=1)`.

The first emcc run builds system libraries and can take several minutes.

If it prints `exceptions: exnref (-fwasm-exceptions)`:
- emcc 7.0.1 no longer accepts the legacy setting, so the engines need exnref support.
- Node passed the probe, so the tests will work. Record this in the task's commit message, because browsers need exnref (Chrome 137+, Firefox 131+, Safari 18.4+).

If it fails with `no working wasm exception mode`:
- Run `node --version`. Install a Node release whose V8 supports exnref (Node 24 or newer) and repeat the step.

- [ ] **Step 5: Pin the HivelyTracker files against the local reference checkout**

Run: `node scripts/build-tracker-vendor.mjs --pin --reference-hvl C:\disposable\tracker\src\hivelytracker`
Expected: `pinned 4 HivelyTracker files in tools/tracker-wasm/sources.json`.

Then run `git diff --stat tools/tracker-wasm/sources.json`. This file is still untracked, so instead run `Select-String -Path tools/tracker-wasm/sources.json -Pattern '"sha256": null'`. Expected: no output.

- [ ] **Step 6: Download, verify, extract and patch**

Run: `node scripts/build-tracker-vendor.mjs --prepare`
Expected: `sources ready:` followed by two paths:
- `…\.cache\aurago-tracker-wasm\src\libopenmpt-0.8.10-<12 hex>\libopenmpt-0.8.10+release`
- `…\.cache\aurago-tracker-wasm\src\hivelytracker-f393ca7c6416`

- [ ] **Step 7: Verify the patch landed**

Run: `Select-String -Path "$env:USERPROFILE\.cache\aurago-tracker-wasm\src\libopenmpt-0.8.10-*\libopenmpt-0.8.10+release\libopenmpt\libopenmpt_config.h" -Pattern 'AURAGO_TRACKER_WASM'`
Expected: exactly one match, `#elif defined(__EMSCRIPTEN__) && !defined(AURAGO_TRACKER_WASM)`.

- [ ] **Step 8: Graph check before commit**

Run: `git add tools/tracker-wasm/sources.json tools/tracker-wasm/patches/libopenmpt-0.8.10.json scripts/build-tracker-vendor.mjs; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .`
Expected: only these three files, with `partial` and `truncated` false.

- [ ] **Step 9: Commit**

Run: `git commit -m "build(tracker): pinned sources, libopenmpt export patch and the tracker vendor build script" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`

### Task 4: libopenmpt engine with the edit glue

**Files:**
- Create: `tools/tracker-wasm/glue/tk_abi.h`, `tools/tracker-wasm/glue/openmpt_glue.hpp`, `tools/tracker-wasm/glue/openmpt_glue.cpp`, `tools/tracker-wasm/glue/openmpt_edit.cpp`, `tools/tracker-wasm/exports-common.txt`, `tools/tracker-wasm/exports-openmpt.txt`, `ui/js/vendor/tracker/openmpt.wasm` (generated)
- Modify: `scripts/test-synth-studio-tracker.mjs`
- Test: `scripts/test-synth-studio-tracker.mjs` (sections `openmptSmoke` and `openmptEdit`)

- [ ] **Step 1: Add the failing engine tests**

In `scripts/test-synth-studio-tracker.mjs`, insert this block directly above `async function main() {`:

```js
const engines = new Map();
async function loadEngine(name) {
    if (!engines.has(name)) engines.set(name, await Abi.instantiate(fs.readFileSync(VENDOR + name + '.wasm')));
    return engines.get(name);
}

function renderSeconds(eng, h, seconds, rate) {
    const total = Math.round(seconds * rate);
    const out = new Float32Array(total * 2);
    for (let done = 0; done < total;) {
        const n = Math.min(4096, total - done);
        out.set(eng.render(h, n).data, done * 2);
        done += n;
    }
    return out;
}

function latin1Into(b, off, text, max) { for (let i = 0; i < Math.min(text.length, max); i++) b[off + i] = text.charCodeAt(i) & 255; }
function putCell(b, off, word) { b[off] = word >>> 24; b[off + 1] = (word >>> 16) & 255; b[off + 2] = (word >>> 8) & 255; b[off + 3] = word & 255; }
function cellWord(period, sample, effect, param) {
    return (((sample & 0xf0) | ((period >> 8) & 0x0f)) * 0x1000000 + (period & 0xff) * 0x10000
        + (((sample & 0x0f) << 4) | (effect & 0x0f)) * 0x100 + (param & 0xff)) >>> 0;
}

// 4-channel M.K. module: one pattern, a looped 32-byte square in sample 1, C-2 (period 428) on rows 0/16/32/48 of channel 0.
function buildTestMod() {
    const PAT = 1084, SMP = PAT + 64 * 4 * 4;
    const b = new Uint8Array(SMP + 32);
    latin1Into(b, 0, 'tk smoke', 20);
    latin1Into(b, 20, 'square', 22);
    b[20 + 23] = 16;  // length 16 words
    b[20 + 25] = 64;  // volume
    b[20 + 29] = 16;  // loop length 16 words from 0
    for (let s = 2; s <= 31; s++) b[20 + (s - 1) * 30 + 29] = 1;
    b[950] = 1;       // song length
    b[951] = 0x7f;    // restart byte as written by ProTracker
    latin1Into(b, 1080, 'M.K.', 4);
    for (const row of [0, 16, 32, 48]) putCell(b, PAT + row * 16, cellWord(428, 1, 0, 0));
    for (let i = 0; i < 32; i++) b[SMP + i] = i < 16 ? 127 : 0x80;
    return b;
}

const NOT_A_MODULE = new Uint8Array(Buffer.from('this is not a module. '.repeat(100)));

async function openmptSmoke() {
    const eng = await loadEngine('openmpt');
    assert.equal(eng.name, 'openmpt');
    const mod = buildTestMod();
    assert.equal(eng.probe(mod), 1);
    assert.equal(eng.probe(NOT_A_MODULE), 0);
    const h = eng.create(48000);
    eng.load(h, mod, Abi.LOAD.PLAYER);
    const info = Abi.readInfo(eng, h);
    assert.equal(info.type, 'mod');
    assert.equal(info.title, 'tk smoke');
    assert.equal(info.channels, 4);
    assert.equal(info.orders[0], 0);
    assert.equal(info.patternRows[0], 64);
    assert.ok(info.seekable && info.editable);
    assert.ok(info.duration > 7 && info.duration < 8.5, 'duration ' + info.duration);
    eng.setPlaying(h, true);
    const pcm = renderSeconds(eng, h, 5, 48000);
    assert.ok(rms(pcm) > 0.01, 'rms ' + rms(pcm));
    assert.ok(eng.vu(h, 4).some((v) => v > 0), 'vu');
    const rows = eng.patternText(h, 0);
    assert.equal(rows.length, 64);
    assert.equal(rows[0].length, 4);
    assert.match(rows[0][0], /^C-5/);
    eng.seekSeconds(h, 2);
    assert.ok(Math.abs(eng.state(h).seconds - 2) < 0.2, 'seek');
    eng.setCtl(h, Abi.CTL.LOOP, 0);
    eng.setPosition(h, 0, 0);
    eng.setPlaying(h, true);
    let total = 0, frames;
    do { frames = eng.render(h, 4096).frames; total += frames; } while (frames === 4096 && total < 48000 * 12);
    assert.ok(eng.isEnded(h), 'ended');
    assert.ok(total > 48000 * 7 && total < 48000 * 8.5, 'once frames ' + total);
    const ext = eng.string(0, Abi.STR.EXTENSIONS).split(';');
    assert.ok(ext.includes('mod') && ext.includes('xm'));
    assert.throws(() => eng.load(h, NOT_A_MODULE, 0), (e) => e.code === Abi.ERR.FORMAT);
    eng.destroy(h);
}

async function openmptEdit() {
    const eng = await loadEngine('openmpt');
    const mod = buildTestMod();
    const h = eng.create(44100);
    const take = (edit) => {
        eng.load(h, mod, Abi.LOAD.EDITOR);
        if (edit) edit();
        eng.setPlaying(h, true);
        return sha256(renderSeconds(eng, h, 2, 44100));
    };
    const a = take();
    assert.equal(take(), a, 'deterministic render');
    assert.notEqual(take(() => eng.setCell(h, 0, 8, 1, cellWord(214, 1, 0, 0))), a, 'set cell changes the output');
    eng.load(h, mod, Abi.LOAD.EDITOR);
    assert.throws(() => eng.setOrders(h, Uint8Array.of(5), 1, 0), (e) => e.code === Abi.ERR.RANGE);
    eng.setPlaying(h, true);
    renderSeconds(eng, h, 0.5, 44100);
    eng.setSample(h, 1, new Int8Array(32), 0, 32, 64, 0, 'square');
    renderSeconds(eng, h, 0.05, 44100);
    assert.ok(rms(renderSeconds(eng, h, 1, 44100)) < 1e-4, 'silenced sample');
    eng.load(h, mod, Abi.LOAD.EDITOR);
    const voice = eng.playNote(h, 1, 13, 1.0);
    assert.ok(voice >= 4, 'jam voice ' + voice);
    assert.ok(rms(renderSeconds(eng, h, 0.5, 44100)) > 0.01, 'jam audible while stopped');
    eng.stopNote(h, voice);
    renderSeconds(eng, h, 0.1, 44100);
    assert.ok(rms(renderSeconds(eng, h, 0.5, 44100)) < 1e-4, 'jam stopped');
    eng.load(h, mod, Abi.LOAD.PLAYER);
    assert.throws(() => eng.setCell(h, 0, 0, 0, 0), (e) => e.code === Abi.ERR.STATE);
    eng.destroy(h);
}
```

Then replace `main()` with:

```js
async function main() {
    abiUnit();
    await openmptSmoke();
    await openmptEdit();
    console.log('synth-studio-tracker: all checks passed');
}
```

- [ ] **Step 2: Run the tests and watch them fail**

Run: `node scripts/test-synth-studio-tracker.mjs`
Expected: it fails with `ENOENT: no such file or directory, open 'ui/js/vendor/tracker/openmpt.wasm'`.

- [ ] **Step 3: Write the ABI header**

Create `tools/tracker-wasm/glue/tk_abi.h`:

```c
/* SPDX-License-Identifier: MIT */
/* AuraGo Synth Studio tracker: the raw C ABI exported by every tracker engine
   (openmpt.wasm, hvl.wasm, uade.wasm). Plan 0 contract a; ABI version 1. */
#ifndef AURAGO_TK_ABI_H
#define AURAGO_TK_ABI_H

#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif

#define TK_ABI_VERSION 1

#define TK_ENGINE_OPENMPT 1
#define TK_ENGINE_HVL 2
#define TK_ENGINE_UADE 3

#define TK_MAX_FRAMES 4096
#define TK_MAX_VU_CHANNELS 64
#define TK_IO_BYTES 1048576
#define TK_MIN_RATE 8000
#define TK_MAX_RATE 192000

#define TK_OK 0
#define TK_E_ARG (-1)
#define TK_E_NOMEM (-2)
#define TK_E_FORMAT (-3)
#define TK_E_STATE (-4)
#define TK_E_RANGE (-5)
#define TK_E_UNSUPPORTED (-6)
#define TK_E_NOT_EDITABLE (-7)
#define TK_E_INTERNAL (-8)

#define TK_LOAD_EDITOR 1

#define TK_STR_TITLE 1
#define TK_STR_TYPE 2
#define TK_STR_TYPE_LONG 3
#define TK_STR_TRACKER 4
#define TK_STR_ARTIST 5
#define TK_STR_MESSAGE 6
#define TK_STR_SAMPLE_NAMES 7
#define TK_STR_INSTRUMENT_NAMES 8
#define TK_STR_SUBSONG_NAMES 9
#define TK_STR_EXTENSIONS 10
#define TK_STR_WARNINGS 11
#define TK_STR_MISSING_FILES 12

#define TK_CTL_LOOP 1
#define TK_CTL_AMIGA_FILTER 2
#define TK_CTL_STEREO_SEPARATION 3
#define TK_CTL_MAX_SECONDS 4
#define TK_CTL_GAIN_MB 5
#define TK_CTL_INVALID (-2147483647 - 1)

#define TK_EXPORT __attribute__((visibility("default")))

typedef struct tk_engine tk_engine;

/* common: every engine */
int32_t tk_abi_version(void);
int32_t tk_engine_id(void);
void *tk_alloc(int32_t size);
void tk_free(void *p);
uint8_t *tk_io_ptr(void);
tk_engine *tk_create(int32_t rate);
void tk_destroy(tk_engine *h);
int32_t tk_load(tk_engine *h, const uint8_t *data, int32_t len, int32_t flags);
int32_t tk_render(tk_engine *h, int32_t frames);
float *tk_out_ptr(tk_engine *h);
float *tk_vu_ptr(tk_engine *h);
int32_t tk_set_playing(tk_engine *h, int32_t playing);
int32_t tk_is_ended(tk_engine *h);
int32_t tk_get_order(tk_engine *h);
int32_t tk_get_row(tk_engine *h);
int32_t tk_get_pattern(tk_engine *h);
int32_t tk_get_speed(tk_engine *h);
double tk_get_tempo(tk_engine *h);
int32_t tk_get_num_channels(tk_engine *h);
double tk_get_position_seconds(tk_engine *h);
double tk_get_duration_seconds(tk_engine *h);
int32_t tk_get_num_subsongs(tk_engine *h);
int32_t tk_select_subsong(tk_engine *h, int32_t subsong);
int32_t tk_get_subsong(tk_engine *h);
int32_t tk_seek_seconds(tk_engine *h, double seconds);
int32_t tk_set_position(tk_engine *h, int32_t order, int32_t row);
int32_t tk_get_string(tk_engine *h, int32_t key);
int32_t tk_set_ctl(tk_engine *h, int32_t ctl, int32_t value);
int32_t tk_get_ctl(tk_engine *h, int32_t ctl);
int32_t tk_set_channel_mute(tk_engine *h, int32_t channel, int32_t mute);

/* openmpt only */
int32_t tk_probe(const uint8_t *data, int32_t len);
int32_t tk_get_num_orders(tk_engine *h);
int32_t tk_get_order_pattern(tk_engine *h, int32_t order);
int32_t tk_get_num_patterns(tk_engine *h);
int32_t tk_get_pattern_rows(tk_engine *h, int32_t pattern);
int32_t tk_format_pattern(tk_engine *h, int32_t pattern);
int32_t tk_mod_set_cell(tk_engine *h, int32_t pattern, int32_t row, int32_t channel, uint32_t word);
int32_t tk_mod_set_orders(tk_engine *h, const uint8_t *table, int32_t length, int32_t restart);
int32_t tk_mod_set_sample(tk_engine *h, int32_t slot, const int8_t *pcm, int32_t len, int32_t loop_start, int32_t loop_length, int32_t volume, int32_t finetune, const uint8_t *name, int32_t name_len);
int32_t tk_mod_set_sample_props(tk_engine *h, int32_t slot, int32_t loop_start, int32_t loop_length, int32_t volume, int32_t finetune);
int32_t tk_mod_set_initial_tempo(tk_engine *h, int32_t speed, int32_t bpm);
int32_t tk_mod_play_pattern(tk_engine *h, int32_t pattern, int32_t row);
int32_t tk_mod_play_note(tk_engine *h, int32_t sample, int32_t note, float volume);
int32_t tk_mod_stop_note(tk_engine *h, int32_t voice);

/* uade only (plan 5) */
int32_t tk_set_filename(tk_engine *h, const uint8_t *name, int32_t len);
int32_t tk_add_file(tk_engine *h, const uint8_t *name, int32_t name_len, const uint8_t *data, int32_t len);
int32_t tk_clear_files(tk_engine *h);

#ifdef __cplusplus
}
#endif

#endif /* AURAGO_TK_ABI_H */
```

- [ ] **Step 4: Write the export lists**

Create `tools/tracker-wasm/exports-common.txt`:

```
# Exported by every tracker engine (plan 0 contract a, common set).
tk_abi_version
tk_engine_id
tk_alloc
tk_free
tk_io_ptr
tk_create
tk_destroy
tk_load
tk_render
tk_out_ptr
tk_vu_ptr
tk_set_playing
tk_is_ended
tk_get_order
tk_get_row
tk_get_pattern
tk_get_speed
tk_get_tempo
tk_get_num_channels
tk_get_position_seconds
tk_get_duration_seconds
tk_get_num_subsongs
tk_select_subsong
tk_get_subsong
tk_seek_seconds
tk_set_position
tk_get_string
tk_set_ctl
tk_get_ctl
tk_set_channel_mute
```

Create `tools/tracker-wasm/exports-openmpt.txt`:

```
# openmpt.wasm only (plan 0 contract a, openmpt set).
tk_probe
tk_get_num_orders
tk_get_order_pattern
tk_get_num_patterns
tk_get_pattern_rows
tk_format_pattern
tk_mod_set_cell
tk_mod_set_orders
tk_mod_set_sample
tk_mod_set_sample_props
tk_mod_set_initial_tempo
tk_mod_play_pattern
tk_mod_play_note
tk_mod_stop_note
```

- [ ] **Step 5: Write the shared glue header**

Create `tools/tracker-wasm/glue/openmpt_glue.hpp`:

```cpp
// SPDX-License-Identifier: MIT
// AuraGo Synth Studio tracker: shared declarations of the libopenmpt engine glue.
#pragma once

#include "common/stdafx.h"

#include "libopenmpt/libopenmpt_internal.h"
#include "libopenmpt/libopenmpt.hpp"
#include "libopenmpt/libopenmpt_impl.hpp"
#include "libopenmpt/libopenmpt_ext_impl.hpp"

#include "soundlib/Sndfile.h"
#include "soundlib/Loaders.h"
#include "soundlib/MODTools.h"

#include "tk_abi.h"

#include <cstdint>
#include <map>
#include <memory>
#include <string>
#include <vector>

namespace aurago_tk {

class silent_log final : public openmpt::log_interface {
public:
    void log(const std::string &) const override {}
};

// Exposes the protected CSoundFile of a loaded module to the edit glue (module_ext_impl is the
// pinned libopenmpt 0.8.10 implementation class; see plan 0 risk "internal API").
class tk_module final : public openmpt::module_ext_impl {
public:
    using openmpt::module_ext_impl::module_ext_impl;
    OpenMPT::CSoundFile &snd() { return *m_sndFile; }
};

struct layout {
    uint32_t channels = 0;
    uint32_t samples = 0;
    uint32_t orders_at = 0;
    uint32_t patterns_at = 0;
};

std::unique_ptr<tk_module> make_module(const std::vector<std::uint8_t> &bytes);
int32_t prepare_editor(tk_module &mod, const std::vector<std::uint8_t> &bytes, layout &lay, std::unique_ptr<tk_module> &jam);

} // namespace aurago_tk

struct tk_engine {
    int32_t rate = 44100;
    std::unique_ptr<aurago_tk::tk_module> mod;
    std::unique_ptr<aurago_tk::tk_module> jam;
    aurago_tk::layout lay;
    bool editor = false;
    bool playing = false;
    bool ended = false;
    int32_t loop = 1;
    int32_t filter = 1;
    int32_t separation = 100;
    int32_t max_seconds = 900;
    int32_t gain_mb = 0;
    uint64_t frames_played = 0;
    uint32_t jam_frames_left = 0;
    float out[TK_MAX_FRAMES * 2] = {};
    float tmp[TK_MAX_FRAMES * 2] = {};
    float vu[TK_MAX_VU_CHANNELS * 2] = {};
};

namespace aurago_tk {
void apply_settings(const tk_engine &eng, tk_module &mod, bool jam);
}

#define TK_NEED_MOD(h) do { if (!(h)) return TK_E_ARG; if (!(h)->mod) return TK_E_STATE; } while (0)
#define TK_NEED_EDITOR(h) do { if (!(h)) return TK_E_ARG; if (!(h)->mod || !(h)->editor) return TK_E_STATE; } while (0)
```

- [ ] **Step 6: Write the common ABI over libopenmpt**

Create `tools/tracker-wasm/glue/openmpt_glue.cpp`:

```cpp
// SPDX-License-Identifier: MIT
// AuraGo Synth Studio tracker: tk_* C ABI over libopenmpt (common part, pattern reads, probe).
#include "openmpt_glue.hpp"

#include <algorithm>
#include <cmath>
#include <cstdlib>
#include <cstring>
#include <new>

using aurago_tk::tk_module;

namespace {

std::uint8_t g_io[TK_IO_BYTES];

int32_t put_string(const std::string &s) {
    const std::size_t n = std::min<std::size_t>(s.size(), TK_IO_BYTES);
    if (n) std::memcpy(g_io, s.data(), n);
    return static_cast<int32_t>(n);
}

std::string join(const std::vector<std::string> &items, char sep) {
    std::string out;
    for (std::size_t i = 0; i < items.size(); ++i) {
        if (i) out += sep;
        out += items[i];
    }
    return out;
}

template <typename F>
int32_t guarded(F &&f) {
    try { return f(); }
    catch (const std::bad_alloc &) { return TK_E_NOMEM; }
    catch (const openmpt::exception &) { return TK_E_ARG; }
    catch (...) { return TK_E_INTERNAL; }
}

template <typename F>
double guarded_d(F &&f) {
    try { return f(); }
    catch (...) { return static_cast<double>(TK_E_INTERNAL); }
}

bool valid_ctl(int32_t ctl, int32_t v) {
    switch (ctl) {
    case TK_CTL_LOOP: return v == 0 || v == 1;
    case TK_CTL_AMIGA_FILTER: return v >= 0 && v <= 4;
    case TK_CTL_STEREO_SEPARATION: return v >= 0 && v <= 200;
    case TK_CTL_MAX_SECONDS: return v >= 1 && v <= 86400;
    case TK_CTL_GAIN_MB: return v >= -2000 && v <= 1000;
    default: return false;
    }
}

void fill_vu(tk_engine &h) {
    std::fill(std::begin(h.vu), std::end(h.vu), 0.0f);
    if (!h.mod || !h.playing) return;
    const int32_t n = std::min<int32_t>(h.mod->get_num_channels(), TK_MAX_VU_CHANNELS);
    for (int32_t c = 0; c < n; ++c) {
        h.vu[c * 2] = h.mod->get_current_channel_vu_left(c);
        h.vu[c * 2 + 1] = h.mod->get_current_channel_vu_right(c);
    }
}

} // namespace

namespace aurago_tk {

std::unique_ptr<tk_module> make_module(const std::vector<std::uint8_t> &bytes) {
    const std::map<std::string, std::string> ctls;
    return std::make_unique<tk_module>(bytes, std::make_unique<silent_log>(), ctls);
}

void apply_settings(const tk_engine &eng, tk_module &mod, bool jam) {
    static const char *const kAmiga[] = {"auto", "auto", "a500", "a1200", "unfiltered"};
    const bool forever = eng.loop != 0 || jam;
    mod.set_repeat_count(forever ? -1 : 0);
    mod.ctl_set_text("play.at_end", forever ? "continue" : "stop");
    mod.ctl_set_boolean("render.resampler.emulate_amiga", eng.filter != 0);
    mod.ctl_set_text("render.resampler.emulate_amiga_type", kAmiga[eng.filter]);
    mod.set_render_param(openmpt::module::RENDER_STEREOSEPARATION_PERCENT, eng.separation);
    mod.set_render_param(openmpt::module::RENDER_MASTERGAIN_MILLIBEL, eng.gain_mb);
}

} // namespace aurago_tk

extern "C" {

TK_EXPORT int32_t tk_abi_version(void) { return TK_ABI_VERSION; }
TK_EXPORT int32_t tk_engine_id(void) { return TK_ENGINE_OPENMPT; }
TK_EXPORT void *tk_alloc(int32_t size) { return std::malloc(size > 0 ? static_cast<std::size_t>(size) : 1u); }
TK_EXPORT void tk_free(void *p) { std::free(p); }
TK_EXPORT uint8_t *tk_io_ptr(void) { return g_io; }

TK_EXPORT tk_engine *tk_create(int32_t rate) {
    if (rate < TK_MIN_RATE || rate > TK_MAX_RATE) return nullptr;
    tk_engine *h = new (std::nothrow) tk_engine();
    if (h) h->rate = rate;
    return h;
}

TK_EXPORT void tk_destroy(tk_engine *h) { delete h; }

TK_EXPORT int32_t tk_load(tk_engine *h, const uint8_t *data, int32_t len, int32_t flags) {
    if (!h || !data || len <= 0 || (flags & ~TK_LOAD_EDITOR)) return TK_E_ARG;
    h->mod.reset();
    h->jam.reset();
    h->lay = aurago_tk::layout{};
    h->editor = false;
    h->playing = false;
    h->ended = false;
    h->frames_played = 0;
    h->jam_frames_left = 0;
    std::fill(std::begin(h->vu), std::end(h->vu), 0.0f);
    try {
        const std::vector<std::uint8_t> bytes(data, data + len);
        auto mod = aurago_tk::make_module(bytes);
        std::unique_ptr<tk_module> jam;
        aurago_tk::layout lay;
        if (flags & TK_LOAD_EDITOR) {
            const int32_t rc = aurago_tk::prepare_editor(*mod, bytes, lay, jam);
            if (rc != TK_OK) return rc;
        }
        aurago_tk::apply_settings(*h, *mod, false);
        if (jam) aurago_tk::apply_settings(*h, *jam, true);
        h->mod = std::move(mod);
        h->jam = std::move(jam);
        h->lay = lay;
        h->editor = (flags & TK_LOAD_EDITOR) != 0;
        return TK_OK;
    } catch (const std::bad_alloc &) {
        return TK_E_NOMEM;
    } catch (const std::exception &) {
        return TK_E_FORMAT;
    } catch (...) {
        return TK_E_INTERNAL;
    }
}

TK_EXPORT int32_t tk_render(tk_engine *h, int32_t frames) {
    if (!h || frames < 0 || frames > TK_MAX_FRAMES) return TK_E_ARG;
    return guarded([&]() -> int32_t {
        const std::size_t n = static_cast<std::size_t>(frames);
        std::fill(h->out, h->out + n * 2, 0.0f);
        int32_t produced = 0;
        if (h->mod && h->playing && !h->ended) {
            std::size_t want = n;
            if (!h->loop) {
                const uint64_t cap = static_cast<uint64_t>(h->max_seconds) * static_cast<uint64_t>(h->rate);
                const uint64_t left = cap > h->frames_played ? cap - h->frames_played : 0;
                want = static_cast<std::size_t>(std::min<uint64_t>(want, left));
            }
            if (want) produced = static_cast<int32_t>(h->mod->read_interleaved_stereo(h->rate, want, h->out));
            h->frames_played += static_cast<uint64_t>(produced);
            fill_vu(*h);
            if (static_cast<std::size_t>(produced) < n) {
                h->ended = true;
                h->playing = false;
            }
        } else {
            fill_vu(*h);
        }
        if (h->jam && h->jam_frames_left > 0) {
            const std::size_t got = h->jam->read_interleaved_stereo(h->rate, n, h->tmp);
            for (std::size_t i = 0; i < got * 2; ++i) h->out[i] += h->tmp[i];
            h->jam_frames_left = h->jam_frames_left > n ? h->jam_frames_left - static_cast<uint32_t>(n) : 0u;
        }
        return produced;
    });
}

TK_EXPORT float *tk_out_ptr(tk_engine *h) { return h ? h->out : nullptr; }
TK_EXPORT float *tk_vu_ptr(tk_engine *h) { return h ? h->vu : nullptr; }

TK_EXPORT int32_t tk_set_playing(tk_engine *h, int32_t playing) {
    TK_NEED_MOD(h);
    if (playing && h->ended) return TK_E_STATE;
    h->playing = playing != 0;
    return TK_OK;
}

TK_EXPORT int32_t tk_is_ended(tk_engine *h) { TK_NEED_MOD(h); return h->ended ? 1 : 0; }
TK_EXPORT int32_t tk_get_order(tk_engine *h) { TK_NEED_MOD(h); return guarded([&] { return h->mod->get_current_order(); }); }
TK_EXPORT int32_t tk_get_row(tk_engine *h) { TK_NEED_MOD(h); return guarded([&] { return h->mod->get_current_row(); }); }
TK_EXPORT int32_t tk_get_pattern(tk_engine *h) { TK_NEED_MOD(h); return guarded([&] { return h->mod->get_current_pattern(); }); }
TK_EXPORT int32_t tk_get_speed(tk_engine *h) { TK_NEED_MOD(h); return guarded([&] { return h->mod->get_current_speed(); }); }

TK_EXPORT double tk_get_tempo(tk_engine *h) {
    if (!h) return TK_E_ARG;
    if (!h->mod) return TK_E_STATE;
    return guarded_d([&] { return h->mod->get_current_tempo2(); });
}

TK_EXPORT int32_t tk_get_num_channels(tk_engine *h) { TK_NEED_MOD(h); return guarded([&] { return h->mod->get_num_channels(); }); }

TK_EXPORT double tk_get_position_seconds(tk_engine *h) {
    if (!h) return TK_E_ARG;
    if (!h->mod) return TK_E_STATE;
    return guarded_d([&] { return h->mod->get_position_seconds(); });
}

TK_EXPORT double tk_get_duration_seconds(tk_engine *h) {
    if (!h) return TK_E_ARG;
    if (!h->mod) return TK_E_STATE;
    return guarded_d([&] { const double d = h->mod->get_duration_seconds(); return std::isfinite(d) && d >= 0 ? d : -1.0; });
}

TK_EXPORT int32_t tk_get_num_subsongs(tk_engine *h) { TK_NEED_MOD(h); return guarded([&] { return h->mod->get_num_subsongs(); }); }

TK_EXPORT int32_t tk_select_subsong(tk_engine *h, int32_t subsong) {
    TK_NEED_MOD(h);
    return guarded([&]() -> int32_t {
        if (subsong < -1 || subsong >= h->mod->get_num_subsongs()) return TK_E_RANGE;
        h->mod->select_subsong(subsong);
        h->mod->snd().LoopPattern(OpenMPT::PATTERNINDEX_INVALID);
        h->ended = false;
        h->frames_played = 0;
        return TK_OK;
    });
}

TK_EXPORT int32_t tk_get_subsong(tk_engine *h) { TK_NEED_MOD(h); return guarded([&] { return h->mod->get_selected_subsong(); }); }

TK_EXPORT int32_t tk_seek_seconds(tk_engine *h, double seconds) {
    TK_NEED_MOD(h);
    if (!(seconds >= 0.0)) return TK_E_ARG;
    return guarded([&]() -> int32_t {
        const double at = h->mod->set_position_seconds(seconds);
        h->ended = false;
        h->frames_played = static_cast<uint64_t>(at * h->rate);
        return TK_OK;
    });
}

TK_EXPORT int32_t tk_set_position(tk_engine *h, int32_t order, int32_t row) {
    TK_NEED_MOD(h);
    return guarded([&]() -> int32_t {
        if (order < 0 || order >= h->mod->get_num_orders() || row < 0) return TK_E_RANGE;
        const int32_t pattern = h->mod->get_order_pattern(order);
        if (pattern < 0 || pattern >= h->mod->get_num_patterns() || row >= h->mod->get_pattern_num_rows(pattern)) return TK_E_RANGE;
        const double at = h->mod->set_position_order_row(order, row);
        h->ended = false;
        h->frames_played = static_cast<uint64_t>(at * h->rate);
        return TK_OK;
    });
}

TK_EXPORT int32_t tk_get_string(tk_engine *h, int32_t key) {
    if (key == TK_STR_EXTENSIONS) return guarded([&] { return put_string(join(openmpt::module_impl::get_supported_extensions(), ';')); });
    TK_NEED_MOD(h);
    return guarded([&]() -> int32_t {
        tk_module &m = *h->mod;
        switch (key) {
        case TK_STR_TITLE: return put_string(m.get_metadata("title"));
        case TK_STR_TYPE: return put_string(m.get_metadata("type"));
        case TK_STR_TYPE_LONG: return put_string(m.get_metadata("type_long"));
        case TK_STR_TRACKER: return put_string(m.get_metadata("tracker"));
        case TK_STR_ARTIST: return put_string(m.get_metadata("artist"));
        case TK_STR_MESSAGE: return put_string(m.get_metadata("message"));
        case TK_STR_SAMPLE_NAMES: return put_string(join(m.get_sample_names(), '\n'));
        case TK_STR_INSTRUMENT_NAMES: return put_string(join(m.get_instrument_names(), '\n'));
        case TK_STR_SUBSONG_NAMES: return put_string(join(m.get_subsong_names(), '\n'));
        case TK_STR_WARNINGS: return put_string(m.get_metadata("warnings"));
        case TK_STR_MISSING_FILES: return put_string(std::string());
        default: return TK_E_ARG;
        }
    });
}

TK_EXPORT int32_t tk_set_ctl(tk_engine *h, int32_t ctl, int32_t value) {
    if (!h || ctl < TK_CTL_LOOP || ctl > TK_CTL_GAIN_MB) return TK_E_ARG;
    if (!valid_ctl(ctl, value)) return TK_E_RANGE;
    switch (ctl) {
    case TK_CTL_LOOP: h->loop = value; break;
    case TK_CTL_AMIGA_FILTER: h->filter = value; break;
    case TK_CTL_STEREO_SEPARATION: h->separation = value; break;
    case TK_CTL_MAX_SECONDS: h->max_seconds = value; break;
    default: h->gain_mb = value; break;
    }
    return guarded([&]() -> int32_t {
        if (h->mod) aurago_tk::apply_settings(*h, *h->mod, false);
        if (h->jam) aurago_tk::apply_settings(*h, *h->jam, true);
        return TK_OK;
    });
}

TK_EXPORT int32_t tk_get_ctl(tk_engine *h, int32_t ctl) {
    if (!h) return TK_CTL_INVALID;
    switch (ctl) {
    case TK_CTL_LOOP: return h->loop;
    case TK_CTL_AMIGA_FILTER: return h->filter;
    case TK_CTL_STEREO_SEPARATION: return h->separation;
    case TK_CTL_MAX_SECONDS: return h->max_seconds;
    case TK_CTL_GAIN_MB: return h->gain_mb;
    default: return TK_CTL_INVALID;
    }
}

TK_EXPORT int32_t tk_set_channel_mute(tk_engine *h, int32_t channel, int32_t mute) {
    TK_NEED_MOD(h);
    return guarded([&]() -> int32_t {
        if (channel < 0 || channel >= h->mod->get_num_channels()) return TK_E_RANGE;
        h->mod->set_channel_mute_status(channel, mute != 0);
        return TK_OK;
    });
}

TK_EXPORT int32_t tk_probe(const uint8_t *data, int32_t len) {
    if (!data || len <= 0) return TK_E_ARG;
    return guarded([&] {
        return openmpt::module_impl::probe_file_header(openmpt::probe_file_header_flags_default2, data,
            static_cast<std::size_t>(len), static_cast<std::uint64_t>(len));
    });
}

TK_EXPORT int32_t tk_get_num_orders(tk_engine *h) { TK_NEED_MOD(h); return guarded([&] { return h->mod->get_num_orders(); }); }

TK_EXPORT int32_t tk_get_order_pattern(tk_engine *h, int32_t order) {
    TK_NEED_MOD(h);
    return guarded([&]() -> int32_t {
        if (order < 0 || order >= h->mod->get_num_orders()) return TK_E_RANGE;
        return h->mod->get_order_pattern(order);
    });
}

TK_EXPORT int32_t tk_get_num_patterns(tk_engine *h) { TK_NEED_MOD(h); return guarded([&] { return h->mod->get_num_patterns(); }); }

TK_EXPORT int32_t tk_get_pattern_rows(tk_engine *h, int32_t pattern) {
    TK_NEED_MOD(h);
    return guarded([&]() -> int32_t {
        if (pattern < 0 || pattern >= h->mod->get_num_patterns()) return TK_E_RANGE;
        return h->mod->get_pattern_num_rows(pattern);
    });
}

TK_EXPORT int32_t tk_format_pattern(tk_engine *h, int32_t pattern) {
    TK_NEED_MOD(h);
    return guarded([&]() -> int32_t {
        tk_module &m = *h->mod;
        if (pattern < 0 || pattern >= m.get_num_patterns()) return TK_E_RANGE;
        const int32_t rows = m.get_pattern_num_rows(pattern);
        const int32_t chans = m.get_num_channels();
        std::string out;
        for (int32_t r = 0; r < rows; ++r) {
            if (r) out += '\n';
            for (int32_t c = 0; c < chans; ++c) {
                if (c) out += '|';
                out += m.format_pattern_row_channel(pattern, r, c, 0, true);
            }
        }
        return put_string(out);
    });
}

} // extern "C"
```

- [ ] **Step 7: Write the edit glue and the jam module**

Create `tools/tracker-wasm/glue/openmpt_edit.cpp`:

```cpp
// SPDX-License-Identifier: MIT
// AuraGo Synth Studio tracker: the ProTracker edit glue. Mirrors the JS MOD model into the loaded
// CSoundFile (cells, orders, samples, initial tempo) and runs the jam module for note preview.
#include "openmpt_glue.hpp"

#include <algorithm>
#include <array>
#include <cstring>
#include <initializer_list>

using aurago_tk::tk_module;
using OpenMPT::CSoundFile;
using OpenMPT::ModCommand;
using OpenMPT::ModSample;

namespace {

ModCommand cell_from(const std::array<std::uint8_t, 4> &data) {
    ModCommand m;
    const auto [command, param] = CSoundFile::ReadMODPatternEntry(data, m);
    if (command || param) CSoundFile::ConvertModCommand(m, command, param);
    return m;
}

// Re-decodes every pattern up to the highest order byte with plain ProTracker semantics, so the
// engine matches the JS model regardless of libopenmpt's load heuristics.
void reconvert(CSoundFile &s, const std::vector<std::uint8_t> &b, const aurago_tk::layout &lay) {
    uint32_t maxp = 0;
    for (uint32_t i = 0; i < 128; ++i) maxp = std::max<uint32_t>(maxp, b[lay.orders_at + i]);
    const std::size_t pat_bytes = std::size_t(64) * 4 * lay.channels;
    for (uint32_t p = 0; p <= maxp; ++p) {
        const std::size_t base = lay.patterns_at + p * pat_bytes;
        if (base + pat_bytes > b.size()) break;
        const auto pi = static_cast<OpenMPT::PATTERNINDEX>(p);
        if (!s.Patterns.IsValidPat(pi)) continue;
        auto &pat = s.Patterns[pi];
        if (pat.GetNumRows() != 64 || pat.GetNumChannels() != lay.channels) continue;
        for (uint32_t r = 0; r < 64; ++r) {
            for (uint32_t c = 0; c < lay.channels; ++c) {
                const std::size_t o = base + (std::size_t(r) * lay.channels + c) * 4;
                *pat.GetpModCommand(static_cast<OpenMPT::ROWINDEX>(r), static_cast<OpenMPT::CHANNELINDEX>(c)) = cell_from({b[o], b[o + 1], b[o + 2], b[o + 3]});
            }
        }
    }
}

void normalize(CSoundFile &s, const aurago_tk::layout &lay) {
    s.m_playBehaviour.reset(OpenMPT::kMODVBlankTiming);
    if (lay.channels == 4 && lay.samples == 31) {
        s.m_SongFlags.set(OpenMPT::SONG_AMIGALIMITS);
        s.m_SongFlags.set(OpenMPT::SONG_PT_MODE);
        s.m_SongFlags.set(OpenMPT::SONG_ISAMIGA);
        s.m_playBehaviour.set(OpenMPT::kMODSampleSwap);
        s.m_playBehaviour.set(OpenMPT::kMODOutOfRangeNoteDelay);
        s.m_playBehaviour.set(OpenMPT::kMODTempoOnSecondTick);
        s.m_playBehaviour.set(OpenMPT::kMODIgnorePanning);
        s.m_playBehaviour.set(OpenMPT::kMODOneShotLoops);
    }
}

void stop_sample_voices(CSoundFile &s, const ModSample *target) {
    for (auto &chn : s.m_PlayState.Chn) {
        if (chn.pModSample == target) {
            chn.nLength = 0;
            chn.pCurrentSample = nullptr;
        }
    }
}

void fill_header(OpenMPT::MODSampleHeader &hd, const std::uint8_t *name, int32_t name_len, int32_t len,
                 int32_t loop_start, int32_t loop_length, int32_t volume, int32_t finetune) {
    std::memset(&hd, 0, sizeof(hd));
    if (name && name_len > 0) std::memcpy(hd.name, name, static_cast<std::size_t>(std::min<int32_t>(name_len, 22)));
    hd.length = static_cast<std::uint16_t>(len / 2);
    hd.finetune = static_cast<std::uint8_t>(finetune & 0x0F);
    hd.volume = static_cast<std::uint8_t>(volume);
    hd.loopStart = static_cast<std::uint16_t>(loop_start / 2);
    hd.loopLength = static_cast<std::uint16_t>(loop_length > 2 ? loop_length / 2 : 1);
}

int32_t check_slot(const tk_engine &h, int32_t slot) {
    if (slot < 1 || slot > static_cast<int32_t>(h.mod->snd().GetNumSamples())) return TK_E_RANGE;
    return TK_OK;
}

int32_t check_sample_args(int32_t len, int32_t loop_start, int32_t loop_length, int32_t volume, int32_t finetune) {
    if (len < 0 || len > 131070 || (len & 1)) return TK_E_ARG;
    if (loop_start < 0 || loop_length < 0 || (loop_start & 1) || (loop_length & 1) || loop_start > 131070 || loop_length > 131070) return TK_E_ARG;
    if (volume < 0 || volume > 64 || finetune < -8 || finetune > 7) return TK_E_RANGE;
    return TK_OK;
}

int32_t set_sample_in(CSoundFile &s, int32_t slot, const std::int8_t *pcm, const OpenMPT::MODSampleHeader &hd) {
    ModSample &smp = s.GetSample(static_cast<OpenMPT::SAMPLEINDEX>(slot));
    stop_sample_voices(s, &smp);
    OpenMPT::ReadMODSample(hd, smp, s.m_szNames[slot], s.GetNumChannels() == 4);
    smp.uFlags.reset(OpenMPT::CHN_16BIT | OpenMPT::CHN_STEREO);
    if (smp.nLength) {
        if (!smp.AllocateSample()) {
            smp.nLength = 0;
            return TK_E_NOMEM;
        }
        std::memcpy(smp.sample8(), pcm, smp.nLength);
        smp.PrecomputeLoops(s, false);
    }
    return TK_OK;
}

void set_props_in(CSoundFile &s, int32_t slot, const OpenMPT::MODSampleHeader &hd) {
    ModSample &smp = s.GetSample(static_cast<OpenMPT::SAMPLEINDEX>(slot));
    ModSample probe(OpenMPT::MOD_TYPE_MOD);
    hd.ConvertToMPT(probe, s.GetNumChannels() == 4);
    smp.nVolume = probe.nVolume;
    smp.nFineTune = probe.nFineTune;
    smp.SetLoop(probe.nLoopStart, probe.nLoopEnd, probe.uFlags[OpenMPT::CHN_LOOP], false, s);
}

} // namespace

namespace aurago_tk {

int32_t prepare_editor(tk_module &mod, const std::vector<std::uint8_t> &b, layout &lay, std::unique_ptr<tk_module> &jam) {
    layout l;
    const std::string type = mod.get_metadata("type");
    if (type == "mod" && b.size() >= 1084) {
        const char *tag = reinterpret_cast<const char *>(b.data() + 1080);
        if (!std::memcmp(tag, "M.K.", 4) || !std::memcmp(tag, "M!K!", 4)) l = layout{4, 31, 952, 1084};
        else if (!std::memcmp(tag, "6CHN", 4)) l = layout{6, 31, 952, 1084};
        else if (!std::memcmp(tag, "8CHN", 4)) l = layout{8, 31, 952, 1084};
        else return TK_E_NOT_EDITABLE;
    } else if (type == "stk" && b.size() >= 600) {
        l = layout{4, 15, 472, 600};
    } else {
        return TK_E_NOT_EDITABLE;
    }
    CSoundFile &s = mod.snd();
    if (s.GetNumChannels() != l.channels) return TK_E_NOT_EDITABLE;
    reconvert(s, b, l);
    normalize(s, l);
    jam = make_module(b);
    CSoundFile &j = jam->snd();
    normalize(j, l);
    const auto idx = static_cast<OpenMPT::PATTERNINDEX>(j.Patterns.Size());
    if (!j.Patterns.Insert(idx, 64)) return TK_E_NOMEM;
    j.LoopPattern(idx, 0);
    lay = l;
    return TK_OK;
}

} // namespace aurago_tk

namespace {

template <typename F>
int32_t guarded_edit(F &&f) {
    try { return f(); }
    catch (const std::bad_alloc &) { return TK_E_NOMEM; }
    catch (const openmpt::exception &) { return TK_E_ARG; }
    catch (...) { return TK_E_INTERNAL; }
}

} // namespace

extern "C" {

TK_EXPORT int32_t tk_mod_set_cell(tk_engine *h, int32_t pattern, int32_t row, int32_t channel, uint32_t word) {
    TK_NEED_EDITOR(h);
    CSoundFile &s = h->mod->snd();
    if (pattern < 0 || pattern >= static_cast<int32_t>(s.Patterns.Size())) return TK_E_RANGE;
    const auto pi = static_cast<OpenMPT::PATTERNINDEX>(pattern);
    if (!s.Patterns.IsValidPat(pi) || row < 0 || row >= static_cast<int32_t>(s.Patterns[pi].GetNumRows())
        || channel < 0 || channel >= static_cast<int32_t>(s.GetNumChannels())) return TK_E_RANGE;
    *s.Patterns[pi].GetpModCommand(static_cast<OpenMPT::ROWINDEX>(row), static_cast<OpenMPT::CHANNELINDEX>(channel)) = cell_from({
        static_cast<std::uint8_t>(word >> 24), static_cast<std::uint8_t>(word >> 16),
        static_cast<std::uint8_t>(word >> 8), static_cast<std::uint8_t>(word)});
    return TK_OK;
}

TK_EXPORT int32_t tk_mod_set_orders(tk_engine *h, const uint8_t *table, int32_t length, int32_t restart) {
    TK_NEED_EDITOR(h);
    if (!table || length < 1 || length > 128 || restart < 0 || restart > 255) return TK_E_ARG;
    CSoundFile &s = h->mod->snd();
    for (int32_t i = 0; i < length; ++i) {
        if (!s.Patterns.IsValidPat(static_cast<OpenMPT::PATTERNINDEX>(table[i]))) return TK_E_RANGE;
    }
    return guarded_edit([&]() -> int32_t {
        auto &seq = s.Order();
        seq.resize(static_cast<OpenMPT::ORDERINDEX>(length));
        for (int32_t i = 0; i < length; ++i) seq[static_cast<std::size_t>(i)] = table[i];
        const bool keep = restart < length && !(restart == 0x78 && s.GetNumChannels() == 4);
        seq.SetRestartPos(static_cast<OpenMPT::ORDERINDEX>(keep ? restart : 0));
        if (h->mod->get_current_order() >= length) {
            h->mod->set_position_order_row(0, 0);
            h->frames_played = 0;
        }
        return TK_OK;
    });
}

TK_EXPORT int32_t tk_mod_set_sample(tk_engine *h, int32_t slot, const int8_t *pcm, int32_t len, int32_t loop_start,
                                    int32_t loop_length, int32_t volume, int32_t finetune, const uint8_t *name, int32_t name_len) {
    TK_NEED_EDITOR(h);
    int32_t rc = check_slot(*h, slot);
    if (rc == TK_OK) rc = check_sample_args(len, loop_start, loop_length, volume, finetune);
    if (rc != TK_OK) return rc;
    if (len > 0 && !pcm) return TK_E_ARG;
    OpenMPT::MODSampleHeader hd;
    fill_header(hd, name, name_len, len, loop_start, loop_length, volume, finetune);
    return guarded_edit([&]() -> int32_t {
        int32_t r = set_sample_in(h->mod->snd(), slot, pcm, hd);
        if (r == TK_OK && h->jam) r = set_sample_in(h->jam->snd(), slot, pcm, hd);
        return r;
    });
}

TK_EXPORT int32_t tk_mod_set_sample_props(tk_engine *h, int32_t slot, int32_t loop_start, int32_t loop_length, int32_t volume, int32_t finetune) {
    TK_NEED_EDITOR(h);
    int32_t rc = check_slot(*h, slot);
    if (rc != TK_OK) return rc;
    const int32_t len = static_cast<int32_t>(h->mod->snd().GetSample(static_cast<OpenMPT::SAMPLEINDEX>(slot)).nLength);
    rc = check_sample_args(len & ~1, loop_start, loop_length, volume, finetune);
    if (rc != TK_OK) return rc;
    OpenMPT::MODSampleHeader hd;
    fill_header(hd, nullptr, 0, len & ~1, loop_start, loop_length, volume, finetune);
    return guarded_edit([&]() -> int32_t {
        set_props_in(h->mod->snd(), slot, hd);
        if (h->jam) set_props_in(h->jam->snd(), slot, hd);
        return TK_OK;
    });
}

TK_EXPORT int32_t tk_mod_set_initial_tempo(tk_engine *h, int32_t speed, int32_t bpm) {
    TK_NEED_EDITOR(h);
    if (speed < 1 || speed > 31 || bpm < 32 || bpm > 255) return TK_E_RANGE;
    return guarded_edit([&]() -> int32_t {
        for (tk_module *m : {h->mod.get(), h->jam.get()}) {
            if (!m) continue;
            m->snd().Order().SetDefaultSpeed(static_cast<uint32_t>(speed));
            m->snd().Order().SetDefaultTempoInt(static_cast<uint32_t>(bpm));
        }
        h->mod->set_current_speed(speed);
        h->mod->set_current_tempo(bpm);
        return TK_OK;
    });
}

TK_EXPORT int32_t tk_mod_play_pattern(tk_engine *h, int32_t pattern, int32_t row) {
    TK_NEED_EDITOR(h);
    CSoundFile &s = h->mod->snd();
    if (pattern < 0) return guarded_edit([&]() -> int32_t { s.LoopPattern(OpenMPT::PATTERNINDEX_INVALID); return TK_OK; });
    if (pattern >= static_cast<int32_t>(s.Patterns.Size())) return TK_E_RANGE;
    const auto pi = static_cast<OpenMPT::PATTERNINDEX>(pattern);
    if (!s.Patterns.IsValidPat(pi) || row < 0 || row >= static_cast<int32_t>(s.Patterns[pi].GetNumRows())) return TK_E_RANGE;
    return guarded_edit([&]() -> int32_t {
        if (h->ended) {
            h->mod->set_position_order_row(0, 0);
            h->ended = false;
            h->frames_played = 0;
        }
        s.LoopPattern(pi, static_cast<OpenMPT::ROWINDEX>(row));
        return TK_OK;
    });
}

TK_EXPORT int32_t tk_mod_play_note(tk_engine *h, int32_t sample, int32_t note, float volume) {
    TK_NEED_EDITOR(h);
    if (!h->jam) return TK_E_STATE;
    if (sample < 1 || sample > static_cast<int32_t>(h->jam->snd().GetNumSamples()) || note < 1 || note > 36) return TK_E_RANGE;
    const double vol = volume >= 0.0f ? std::min(1.0, static_cast<double>(volume)) : 0.0;
    return guarded_edit([&]() -> int32_t {
        const int32_t voice = h->jam->play_note(sample - 1, 47 + note, vol, 0.0);
        h->jam_frames_left = static_cast<uint32_t>(h->rate) * 10u;
        return voice;
    });
}

TK_EXPORT int32_t tk_mod_stop_note(tk_engine *h, int32_t voice) {
    TK_NEED_EDITOR(h);
    if (!h->jam) return TK_E_STATE;
    if (voice < 0 || voice >= static_cast<int32_t>(OpenMPT::MAX_CHANNELS)) return TK_E_RANGE;
    return guarded_edit([&]() -> int32_t { h->jam->stop_note(voice); return TK_OK; });
}

} // extern "C"
```

- [ ] **Step 8: Build the openmpt engine**

Run: `node scripts/build-tracker-vendor.mjs --engine openmpt`
Expected:
- `building openmpt (<n> units)`, where n is roughly 150;
- progress lines `  compiled 25/<n> (25 new)` … `  compiled <n>/<n> (<n> new)`;
- finally `  openmpt.wasm: <bytes> bytes, imports: env.emscripten_notify_memory_growth wasi_snapshot_preview1.…`.

The first build takes 10-30 minutes.

If it fails, apply the matching fix:
- **Error in `tk_module` about inheriting constructors.** In `openmpt_glue.hpp`, replace the `using` line with `tk_module(const std::vector<std::uint8_t> &data, std::unique_ptr<openmpt::log_interface> log, const std::map<std::string, std::string> &ctls) : openmpt::module_ext_impl(data, std::move(log), ctls) {}` and rebuild.
- **`unsupported import <module>.<name>`.**
  - Add `'<name>'` to that module's array in `KNOWN_IMPORTS` in `synth-studio-tracker-abi.js`.
  - Add a stub `<name>() { return 0; }` to the matching object (`wasi` or `env`) in `wasiImports`.
  - Rebuild, then re-run `node scripts/test-synth-studio-tracker.mjs` (`abiUnit` checks every listed import has a stub).
- **`leaks library symbols: _Z…`.** The patch is missing. Delete the cache directory `$env:USERPROFILE\.cache\aurago-tracker-wasm\src\libopenmpt-0.8.10-*`, run `--prepare`, check with Task 3 Step 7, and rebuild.
- **`openmpt.wasm is <n> bytes, limit 4194304`.** Change `const OPT = '-O3';` to `const OPT = '-Os';` in the build script and rebuild. The object cache key includes the flags.

- [ ] **Step 9: Run the tests and watch them pass**

Run: `node scripts/test-synth-studio-tracker.mjs`
Expected: `synth-studio-tracker: all checks passed`.

- [ ] **Step 10: Graph check before commit**

Run: `git add tools/tracker-wasm/glue/tk_abi.h tools/tracker-wasm/glue/openmpt_glue.hpp tools/tracker-wasm/glue/openmpt_glue.cpp tools/tracker-wasm/glue/openmpt_edit.cpp tools/tracker-wasm/exports-common.txt tools/tracker-wasm/exports-openmpt.txt ui/js/vendor/tracker/openmpt.wasm scripts/test-synth-studio-tracker.mjs; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .`
Expected: only these files, with `partial` and `truncated` false.

If `scripts/build-tracker-vendor.mjs` or `synth-studio-tracker-abi.js` changed because of a fallback in Step 8, add them to the `git add` too.

- [ ] **Step 11: Commit**

Run: `git commit -m "feat(tracker): libopenmpt engine with ProTracker edit glue and jam module" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`

### Task 5: HivelyTracker engine

**Files:**
- Create: `tools/tracker-wasm/glue/hvl_glue.c`, `ui/js/vendor/tracker/hvl.wasm` (generated)
- Modify: `scripts/test-synth-studio-tracker.mjs`
- Test: `scripts/test-synth-studio-tracker.mjs` (section `hvlSmoke`)

- [ ] **Step 1: Add the failing HVL test**

In `scripts/test-synth-studio-tracker.mjs`, insert directly above `async function main() {`:

```js
// 72-byte AHX (THX v0) tune: 1 position, track 1 = four sawtooth notes on channel 0, 1 instrument.
function buildTestAhx() {
    const head = [84, 72, 88, 0, 0, 60, 0x80, 1, 0, 0, 4, 1, 1, 0];
    const positions = [1, 0, 0, 0, 0, 0, 0, 0];
    const track = [100, 0x10, 0, 100, 0x10, 0, 100, 0x10, 0, 100, 0x10, 0];
    const instrument = [64, 0x03, 1, 64, 1, 64, 200, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0x20, 0x20, 0, 0, 1, 1, 0x01, 0x00, 0, 0];
    const text = (s) => [...s].map((c) => c.charCodeAt(0)).concat([0]);
    return Uint8Array.from([...head, ...positions, ...track, ...instrument, ...text('TK test'), ...text('saw')]);
}

async function hvlSmoke() {
    const eng = await loadEngine('hvl');
    assert.equal(eng.name, 'hvl');
    const ahx = buildTestAhx();
    assert.equal(ahx.length, 72);
    assert.ok(Abi.isHvlBytes(ahx));
    const h = eng.create(44100);
    eng.load(h, ahx, Abi.LOAD.PLAYER);
    const info = Abi.readInfo(eng, h);
    assert.equal(info.type, 'ahx');
    assert.equal(info.title, 'TK test');
    assert.equal(info.channels, 4);
    assert.equal(info.subsongs, 1);
    assert.deepEqual(info.instrumentNames, ['saw']);
    assert.equal(info.seekable, false);
    assert.equal(info.duration, -1);
    eng.setPlaying(h, true);
    assert.ok(rms(renderSeconds(eng, h, 1, 44100)) > 0.01, 'hvl audible');
    assert.throws(() => eng.seekSeconds(h, 1), (e) => e.code === Abi.ERR.UNSUPPORTED);
    eng.setCtl(h, Abi.CTL.LOOP, 0);
    eng.selectSubsong(h, 0);
    eng.setPlaying(h, true);
    let total = 0, frames;
    do { frames = eng.render(h, 4096).frames; total += frames; } while (frames === 4096 && total < 44100 * 3);
    assert.ok(eng.isEnded(h) && total < 44100 * 3, 'hvl once mode ends, frames ' + total);
    assert.equal(eng.string(0, Abi.STR.EXTENSIONS), 'ahx;hvl;thx');
    assert.throws(() => eng.load(h, new Uint8Array(72), 0), (e) => e.code === Abi.ERR.FORMAT);
    eng.destroy(h);
}
```

Then replace `main()` with:

```js
async function main() {
    abiUnit();
    await openmptSmoke();
    await openmptEdit();
    await hvlSmoke();
    console.log('synth-studio-tracker: all checks passed');
}
```

- [ ] **Step 2: Run the tests and watch them fail**

Run: `node scripts/test-synth-studio-tracker.mjs`
Expected: it fails with `ENOENT: no such file or directory, open 'ui/js/vendor/tracker/hvl.wasm'`.

- [ ] **Step 3: Write the HVL glue**

Create `tools/tracker-wasm/glue/hvl_glue.c`:

```c
/* SPDX-License-Identifier: MIT */
/* AuraGo Synth Studio tracker: tk_* C ABI over the unchanged HivelyTracker replayer
   (hvl2wav/replay.c, BSD-3-Clause), playing AHX (THX) and HVL modules. */
#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

/* The replayer prints diagnostics; the engine has no console. stdio.h is included first so the
   macro only affects the calls inside replay.c. */
#define printf(...) ((void)0)
#include "replay.c"
#undef printf

#include "tk_abi.h"

#define HVL_PAD (256 * 1024)
#define HVL_FRAME_MAX 3840

struct tk_engine {
    int32_t rate;
    struct hvl_tune *ht;
    int32_t is_ahx;
    int32_t playing;
    int32_t ended;
    int32_t loop;
    int32_t separation;
    int32_t max_seconds;
    int32_t gain_mb;
    uint32_t mute_mask;
    uint64_t frames_played;
    int32_t frame_len;
    int32_t frame_pos;
    int16_t frame[HVL_FRAME_MAX * 2];
    float out[TK_MAX_FRAMES * 2];
    float vu[TK_MAX_VU_CHANNELS * 2];
};

static uint8_t g_io[TK_IO_BYTES];
static int g_replayer_ready;

#define TK_NEED_TUNE(h) do { if (!(h)) return TK_E_ARG; if (!(h)->ht) return TK_E_STATE; } while (0)

static int32_t put_bytes(const char *s, size_t n) {
    if (n > TK_IO_BYTES) n = TK_IO_BYTES;
    if (n) memcpy(g_io, s, n);
    return (int32_t)n;
}

/* Latin-1 to UTF-8, stopping at NUL, after max input bytes or when cap is reached. */
static size_t latin1_to_utf8(const char *src, size_t max, uint8_t *dst, size_t cap) {
    size_t o = 0;
    for (size_t i = 0; i < max && src[i]; ++i) {
        const uint8_t c = (uint8_t)src[i];
        if (c < 0x80) {
            if (o + 1 > cap) break;
            dst[o++] = c;
        } else {
            if (o + 2 > cap) break;
            dst[o++] = (uint8_t)(0xC0 | (c >> 6));
            dst[o++] = (uint8_t)(0x80 | (c & 0x3F));
        }
    }
    return o;
}

/* hvl_reset/hvl_load_ahx read without bounds checks; reject headers that would index past the
   256 KiB zero pad or into the stereo tables. */
static int hvl_valid(const uint8_t *b, int32_t len) {
    if (len < 16) return 0;
    const uint32_t posn = ((uint32_t)(b[6] & 0x0f) << 8) | b[7];
    const uint32_t name = ((uint32_t)b[4] << 8) | b[5];
    if (posn < 1 || posn > 1000 || b[10] < 1 || b[10] > 64 || b[12] > 64 || name >= (uint32_t)len) return 0;
    if (b[0] == 'T' && b[1] == 'H' && b[2] == 'X' && b[3] < 3) return 1;
    if (b[0] == 'H' && b[1] == 'V' && b[2] == 'L' && b[3] <= 1) return ((b[8] >> 2) + 4) <= 16 && b[15] <= 4;
    return 0;
}

static void reset_state(tk_engine *h) {
    h->playing = 0;
    h->ended = 0;
    h->frames_played = 0;
    h->frame_len = 0;
    h->frame_pos = 0;
    h->mute_mask = 0;
    memset(h->vu, 0, sizeof(h->vu));
}

/* hvl_DecodeFrame with per-channel mutes applied between the replay tick and the mix, so a muted
   channel still runs its song commands. */
static void decode_frame(tk_engine *h) {
    struct hvl_tune *ht = h->ht;
    const uint32 samples = ht->ht_Frequency / 50 / ht->ht_SpeedMultiplier;
    int8 *b1 = (int8 *)&h->frame[0];
    int8 *b2 = (int8 *)&h->frame[1];
    for (int k = 0; k < ht->ht_SpeedMultiplier; ++k) {
        hvl_play_irq(ht);
        for (int c = 0; c < ht->ht_Channels; ++c) {
            if (h->mute_mask & (1u << c)) ht->ht_Voices[c].vc_VoiceVolume = 0;
        }
        hvl_mixchunk(ht, samples, b1, b2, 4);
        b1 += samples * 4;
        b2 += samples * 4;
    }
    h->frame_len = (int32_t)(samples * ht->ht_SpeedMultiplier);
    h->frame_pos = 0;
}

static void fill_vu(tk_engine *h) {
    memset(h->vu, 0, sizeof(h->vu));
    if (!h->ht || !h->playing) return;
    const int n = h->ht->ht_Channels < TK_MAX_VU_CHANNELS ? h->ht->ht_Channels : TK_MAX_VU_CHANNELS;
    for (int c = 0; c < n; ++c) {
        const struct hvl_voice *v = &h->ht->ht_Voices[c];
        const float level = (float)v->vc_VoiceVolume / 64.0f;
        h->vu[c * 2] = level * (float)v->vc_PanMultLeft / 255.0f;
        h->vu[c * 2 + 1] = level * (float)v->vc_PanMultRight / 255.0f;
    }
}

TK_EXPORT int32_t tk_abi_version(void) { return TK_ABI_VERSION; }
TK_EXPORT int32_t tk_engine_id(void) { return TK_ENGINE_HVL; }
TK_EXPORT void *tk_alloc(int32_t size) { return malloc(size > 0 ? (size_t)size : 1u); }
TK_EXPORT void tk_free(void *p) { free(p); }
TK_EXPORT uint8_t *tk_io_ptr(void) { return g_io; }

TK_EXPORT tk_engine *tk_create(int32_t rate) {
    if (rate < TK_MIN_RATE || rate > TK_MAX_RATE) return NULL;
    tk_engine *h = (tk_engine *)calloc(1, sizeof(tk_engine));
    if (!h) return NULL;
    if (!g_replayer_ready) {
        hvl_InitReplayer();
        g_replayer_ready = 1;
    }
    h->rate = rate;
    h->loop = 1;
    h->separation = 100;
    h->max_seconds = 900;
    return h;
}

TK_EXPORT void tk_destroy(tk_engine *h) {
    if (!h) return;
    if (h->ht) hvl_FreeTune(h->ht);
    free(h);
}

TK_EXPORT int32_t tk_load(tk_engine *h, const uint8_t *data, int32_t len, int32_t flags) {
    if (!h || !data || len <= 0) return TK_E_ARG;
    if (flags & TK_LOAD_EDITOR) return TK_E_NOT_EDITABLE;
    if (flags) return TK_E_ARG;
    if (h->ht) {
        hvl_FreeTune(h->ht);
        h->ht = NULL;
    }
    reset_state(h);
    if (!hvl_valid(data, len)) return TK_E_FORMAT;
    uint8_t *copy = (uint8_t *)calloc((size_t)len + HVL_PAD, 1);
    if (!copy) return TK_E_NOMEM;
    memcpy(copy, data, (size_t)len);
    h->ht = hvl_reset(copy, (uint32)len, 4, (uint32)h->rate, FALSE);
    free(copy);
    if (!h->ht) return TK_E_FORMAT;
    h->is_ahx = data[0] == 'T';
    return TK_OK;
}

TK_EXPORT int32_t tk_render(tk_engine *h, int32_t frames) {
    if (!h || frames < 0 || frames > TK_MAX_FRAMES) return TK_E_ARG;
    memset(h->out, 0, sizeof(float) * 2 * (size_t)frames);
    int32_t produced = 0;
    if (h->ht && h->playing && !h->ended) {
        const float gain = (float)(pow(10.0, h->gain_mb / 2000.0) / 32768.0);
        const float width = (float)h->separation / 100.0f;
        const uint64_t cap = (uint64_t)h->max_seconds * (uint64_t)h->rate;
        while (produced < frames) {
            if (h->frame_pos >= h->frame_len) {
                if (!h->loop && (h->ht->ht_SongEndReached || h->frames_played >= cap)) {
                    h->ended = 1;
                    break;
                }
                decode_frame(h);
            }
            int32_t n = h->frame_len - h->frame_pos;
            if (n > frames - produced) n = frames - produced;
            for (int32_t i = 0; i < n; ++i) {
                const float l = (float)h->frame[(h->frame_pos + i) * 2] * gain;
                const float r = (float)h->frame[(h->frame_pos + i) * 2 + 1] * gain;
                const float m = (l + r) * 0.5f;
                const float s = (l - r) * 0.5f * width;
                h->out[(produced + i) * 2] = m + s;
                h->out[(produced + i) * 2 + 1] = m - s;
            }
            h->frame_pos += n;
            produced += n;
            h->frames_played += (uint64_t)n;
        }
        fill_vu(h);
        if (h->ended) h->playing = 0;
    } else {
        fill_vu(h);
    }
    return produced;
}

TK_EXPORT float *tk_out_ptr(tk_engine *h) { return h ? h->out : NULL; }
TK_EXPORT float *tk_vu_ptr(tk_engine *h) { return h ? h->vu : NULL; }

TK_EXPORT int32_t tk_set_playing(tk_engine *h, int32_t playing) {
    TK_NEED_TUNE(h);
    if (playing && h->ended) return TK_E_STATE;
    h->playing = playing != 0;
    return TK_OK;
}

TK_EXPORT int32_t tk_is_ended(tk_engine *h) { TK_NEED_TUNE(h); return h->ended ? 1 : 0; }
TK_EXPORT int32_t tk_get_order(tk_engine *h) { TK_NEED_TUNE(h); return h->ht->ht_PosNr; }
TK_EXPORT int32_t tk_get_row(tk_engine *h) { TK_NEED_TUNE(h); return h->ht->ht_NoteNr; }
TK_EXPORT int32_t tk_get_pattern(tk_engine *h) { TK_NEED_TUNE(h); return -1; }
TK_EXPORT int32_t tk_get_speed(tk_engine *h) { TK_NEED_TUNE(h); return h->ht->ht_Tempo; }

TK_EXPORT double tk_get_tempo(tk_engine *h) {
    if (!h) return TK_E_ARG;
    if (!h->ht) return TK_E_STATE;
    return 125.0 * h->ht->ht_SpeedMultiplier;
}

TK_EXPORT int32_t tk_get_num_channels(tk_engine *h) { TK_NEED_TUNE(h); return h->ht->ht_Channels; }

TK_EXPORT double tk_get_position_seconds(tk_engine *h) {
    if (!h) return TK_E_ARG;
    if (!h->ht) return TK_E_STATE;
    return (double)h->frames_played / (double)h->rate;
}

TK_EXPORT double tk_get_duration_seconds(tk_engine *h) {
    if (!h) return TK_E_ARG;
    if (!h->ht) return TK_E_STATE;
    return -1.0;
}

TK_EXPORT int32_t tk_get_num_subsongs(tk_engine *h) { TK_NEED_TUNE(h); return h->ht->ht_SubsongNr + 1; }

TK_EXPORT int32_t tk_select_subsong(tk_engine *h, int32_t subsong) {
    TK_NEED_TUNE(h);
    if (subsong < 0 || subsong > h->ht->ht_SubsongNr) return TK_E_RANGE;
    if (!hvl_InitSubsong(h->ht, (uint32)subsong)) return TK_E_RANGE;
    h->ended = 0;
    h->frames_played = 0;
    h->frame_len = 0;
    h->frame_pos = 0;
    return TK_OK;
}

TK_EXPORT int32_t tk_get_subsong(tk_engine *h) { TK_NEED_TUNE(h); return h->ht->ht_SongNum; }
TK_EXPORT int32_t tk_seek_seconds(tk_engine *h, double seconds) { (void)seconds; TK_NEED_TUNE(h); return TK_E_UNSUPPORTED; }
TK_EXPORT int32_t tk_set_position(tk_engine *h, int32_t order, int32_t row) { (void)order; (void)row; TK_NEED_TUNE(h); return TK_E_UNSUPPORTED; }

TK_EXPORT int32_t tk_get_string(tk_engine *h, int32_t key) {
    if (key == TK_STR_EXTENSIONS) return put_bytes("ahx;hvl;thx", 11);
    TK_NEED_TUNE(h);
    switch (key) {
    case TK_STR_TITLE:
        return (int32_t)latin1_to_utf8(h->ht->ht_Name, 128, g_io, TK_IO_BYTES);
    case TK_STR_TYPE:
        return h->is_ahx ? put_bytes("ahx", 3) : put_bytes("hvl", 3);
    case TK_STR_TYPE_LONG:
    case TK_STR_TRACKER:
        return h->is_ahx ? put_bytes("AHX", 3) : put_bytes("HivelyTracker", 13);
    case TK_STR_INSTRUMENT_NAMES: {
        size_t o = 0;
        for (int i = 1; i <= h->ht->ht_InstrumentNr; ++i) {
            if (i > 1) {
                if (o >= TK_IO_BYTES) break;
                g_io[o++] = '\n';
            }
            o += latin1_to_utf8(h->ht->ht_Instruments[i].ins_Name, 128, g_io + o, TK_IO_BYTES - o);
        }
        return (int32_t)o;
    }
    case TK_STR_ARTIST:
    case TK_STR_MESSAGE:
    case TK_STR_SAMPLE_NAMES:
    case TK_STR_SUBSONG_NAMES:
    case TK_STR_WARNINGS:
    case TK_STR_MISSING_FILES:
        return 0;
    default:
        return TK_E_ARG;
    }
}

TK_EXPORT int32_t tk_set_ctl(tk_engine *h, int32_t ctl, int32_t value) {
    if (!h) return TK_E_ARG;
    switch (ctl) {
    case TK_CTL_LOOP:
        if (value != 0 && value != 1) return TK_E_RANGE;
        h->loop = value;
        return TK_OK;
    case TK_CTL_AMIGA_FILTER:
        return TK_E_UNSUPPORTED;
    case TK_CTL_STEREO_SEPARATION:
        if (value < 0 || value > 200) return TK_E_RANGE;
        h->separation = value;
        return TK_OK;
    case TK_CTL_MAX_SECONDS:
        if (value < 1 || value > 86400) return TK_E_RANGE;
        h->max_seconds = value;
        return TK_OK;
    case TK_CTL_GAIN_MB:
        if (value < -2000 || value > 1000) return TK_E_RANGE;
        h->gain_mb = value;
        return TK_OK;
    default:
        return TK_E_ARG;
    }
}

TK_EXPORT int32_t tk_get_ctl(tk_engine *h, int32_t ctl) {
    if (!h) return TK_CTL_INVALID;
    switch (ctl) {
    case TK_CTL_LOOP: return h->loop;
    case TK_CTL_STEREO_SEPARATION: return h->separation;
    case TK_CTL_MAX_SECONDS: return h->max_seconds;
    case TK_CTL_GAIN_MB: return h->gain_mb;
    default: return TK_CTL_INVALID;
    }
}

TK_EXPORT int32_t tk_set_channel_mute(tk_engine *h, int32_t channel, int32_t mute) {
    TK_NEED_TUNE(h);
    if (channel < 0 || channel >= h->ht->ht_Channels) return TK_E_RANGE;
    if (mute) h->mute_mask |= 1u << channel;
    else h->mute_mask &= ~(1u << channel);
    return TK_OK;
}
```

- [ ] **Step 4: Build the HVL engine**

Run: `node scripts/build-tracker-vendor.mjs --engine hvl`
Expected: `building hvl (1 units)`, `  compiled 1/1 (1 new)`, `  hvl.wasm: <bytes> bytes, imports: …`, with fewer than 262144 bytes.

If clang stops with an error in `replay.c` that the existing `-Wno-error=` flags do not cover, append the flag it names, as `-Wno-error=<name>`, to the `flags` array in `hvlUnits` and rebuild.

- [ ] **Step 5: Run the tests and watch them pass**

Run: `node scripts/test-synth-studio-tracker.mjs`
Expected: `synth-studio-tracker: all checks passed`.

- [ ] **Step 6: Graph check before commit**

Run: `git add tools/tracker-wasm/glue/hvl_glue.c ui/js/vendor/tracker/hvl.wasm scripts/test-synth-studio-tracker.mjs; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .`
Expected: only these files, plus `scripts/build-tracker-vendor.mjs` if Step 4 changed it (add it in that case). `partial` and `truncated` must be false.

- [ ] **Step 7: Commit**

Run: `git commit -m "feat(tracker): HivelyTracker engine for AHX and HVL" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`

### Task 6: Full vendor build, manifest and licences

**Files:**
- Create (generated): `ui/js/vendor/tracker/manifest.json`, `ui/js/vendor/tracker/LICENSES.md`, `ui/js/vendor/tracker/licenses/libopenmpt-BSD-3-Clause.txt`, `licenses/miniz-MIT.txt`, `licenses/minimp3-CC0-1.0.txt`, `licenses/stb_vorbis-MIT-or-Unlicense.txt`, `licenses/hivelytracker-BSD-3-Clause.txt`
- Modify (regenerated, byte-identical expected): `ui/js/vendor/tracker/openmpt.wasm`, `hvl.wasm`

- [ ] **Step 1: Run the full build (cached objects make it fast)**

Run: `node scripts/build-tracker-vendor.mjs`
Expected: the two `building …` blocks, then `tracker vendor written: 8 files to ui/js/vendor/tracker`.

- [ ] **Step 2: The engines did not change**

Run: `git status --short ui/js/vendor/tracker`
Expected: `??` entries for `manifest.json`, `LICENSES.md` and `licenses/`, and no ` M` lines for the `.wasm` files. A modified wasm means the build is not deterministic. In that case, run Step 4 to locate the cause before committing.

- [ ] **Step 3: Fast check**

Run: `node scripts/build-tracker-vendor.mjs --check`
Expected: `tracker vendor check ok: 8 files, engines openmpt, hvl`.

- [ ] **Step 4: Clean rebuild check (long; it compiles everything into a temp object directory)**

Run: `node scripts/build-tracker-vendor.mjs --rebuild-check`
Expected: `tracker rebuild check ok: 8 files byte-identical`.

If it reports `Rebuild differs: openmpt.wasm`, run `git diff --no-index --stat` between the two files. The usual cause is an absolute path baked into a source-location string. In `prefixMaps`, add the missing path form (for example the lower-case drive letter variant `abs.replace(/^[A-Z]:/, (d) => d.toLowerCase())`) and rerun Steps 1-4.

- [ ] **Step 5: Record the measured sizes**

Run: `Get-Item ui/js/vendor/tracker/*.wasm | Select-Object Name, Length`
Expected: `openmpt.wasm` around 1.5-4 MB and `hvl.wasm` under 0.25 MB. Quote both numbers in the commit message body.

- [ ] **Step 6: Graph check before commit**

Run: `git add ui/js/vendor/tracker/manifest.json ui/js/vendor/tracker/LICENSES.md ui/js/vendor/tracker/licenses ui/js/vendor/tracker/openmpt.wasm ui/js/vendor/tracker/hvl.wasm; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .`
Expected: the manifest, `LICENSES.md` and five licence texts, with no wasm change. `partial` and `truncated` must be false.

- [ ] **Step 7: Commit**

Run: `git commit -m "build(tracker): vendor manifest and licence texts for the tracker engines" -m "openmpt.wasm <bytes> bytes, hvl.wasm <bytes> bytes (numbers from Step 5)." -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`

Replace the two `<bytes>` with the numbers from Step 5 before running.

### Task 7: Third-party notices and final verification

**Files:**
- Modify: `licences/THIRD_PARTY_NOTICES.md` (insert before line 51, `## Browser Linux (unkernel)`)

- [ ] **Step 1: Add the notice section**

In `licences/THIRD_PARTY_NOTICES.md`, insert this text directly before the line `## Browser Linux (unkernel)`, followed by one blank line:

```markdown
## Synth Studio — Tracker engines (libopenmpt, HivelyTracker)

The Tracker mode plays and edits modules with two WebAssembly engines that
`scripts/build-tracker-vendor.mjs` builds from pinned sources:

- `ui/js/vendor/tracker/openmpt.wasm`: libopenmpt 0.8.10 (BSD-3-Clause, Copyright
  (c) 2004-2026 OpenMPT Project Developers and Contributors, Copyright (c)
  1997-2003 Olivier Lapicque; https://lib.openmpt.org/, source archive SHA-256
  95073a10d33d0ed4352f41b68edccb9636002d2626f9fd2e00b191fcaabdd876) with its
  bundled miniz (MIT), minimp3 (CC0-1.0) and stb_vorbis (MIT or Unlicense).
  AuraGo patches one export macro (`tools/tracker-wasm/patches/`) and adds an MIT
  edit glue.
- `ui/js/vendor/tracker/hvl.wasm`: the HivelyTracker replayer `hvl2wav/replay.c`
  (BSD-3-Clause, Copyright (c) 2006-2018 Pete Gordon;
  https://github.com/pete-gordon/hivelytracker at commit
  f393ca7c6416f00bcb574b334a7e8b57dcb19eb2), unchanged, with an MIT glue.

AuraGo's tracker glue (`tools/tracker-wasm/glue/`), the JavaScript ABI module and
the build script are MIT. The licence texts, the component table and the
version and hash records ship in `ui/js/vendor/tracker/LICENSES.md`, `licenses/`
and `manifest.json`. Nothing of it is linked into the Go binaries.
```

- [ ] **Step 2: Run the Synth Studio test suite**

Run: `npm run test:synth-studio`
Expected: exit code 0, with `synth-studio-tracker: all checks passed` as the last line.

- [ ] **Step 3: Vendor check**

Run: `node scripts/build-tracker-vendor.mjs --check`
Expected: `tracker vendor check ok: 8 files, engines openmpt, hvl`.

- [ ] **Step 4: UI bundles are unaffected**

Run: `npm run check:ui`
Expected: exit code 0. Plan 1 adds no bundle input.

- [ ] **Step 5: The external-asset guard stays green**

Run: `$env:GOCACHE='D:\dev-cache\go-build'; go test ./ui -run '^TestShippedWebAssetsLoadNothingExternal$' -count=1`
Expected: `ok  	<module>/ui`.

- [ ] **Step 6: Graph check before commit**

Run: `git add licences/THIRD_PARTY_NOTICES.md; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .`
Expected: only `licences/THIRD_PARTY_NOTICES.md`, with `partial` and `truncated` false.

- [ ] **Step 7: Commit**

Run: `git commit -m "docs(tracker): third-party notice for the libopenmpt and HivelyTracker engines" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`

- [ ] **Step 8: Confirm the plan's commits**

Run: `git log --oneline -7`
Expected, newest first, seven commits:
1. `docs(tracker): third-party notice …`
2. `build(tracker): vendor manifest …`
3. `feat(tracker): HivelyTracker engine …`
4. `feat(tracker): libopenmpt engine …`
5. `build(tracker): pinned sources …`
6. `feat(tracker): add the tk ABI …`
7. `build(tracker): pin emsdk …`

