# Synth Studio SID Studio — Plan 1: Engines Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the three SID WebAssembly engines (`sidplay.wasm`, `goat.wasm`, `goatexport.wasm`) behind the frozen `sd_*` C ABI and the `SynthStudioSidAbi` JS module, after a GoatTracker go/no-go spike, and ship them with a manifest, licences, a corresponding-source zip and Node tests.

**Architecture:**
- One build script (`scripts/build-sid-vendor.mjs`) downloads the pinned sources and verifies them. It writes one patched work tree into the cache, compiles every unit with emsdk 7.0.1 into a shared, content-keyed object cache, and links three standalone wasm modules with no emscripten JavaScript.
- `goat.wasm` steps GoatTracker's `playroutine()` and feeds `sidreg[]` into a thin reSIDfp wrapper.
- `goatexport.wasm` runs `relocator()` (`-DGT2RELOC`) on in-memory stdio. A setjmp/longjmp trap stops `exit()` from ending the export.
- `sidplay.wasm` wraps libsidplayfp with a VFS loader callback.

**Tech Stack:** emsdk 7.0.1 (`C:\dev\emsdk`, wasm exceptions, wasm SjLj), libsidplayfp 3.1.2, libresidfp 1.3.0, GoatTracker 2.77, C/C++17, Node 22 (ESM scripts, UMD module), deterministic STORE zip.

**Binding inputs:** plan 0 (`plans/2026-12-05-synth-studio-sid-plan-0-overview.md`) and the spec. Plan 0 wins where more specific.

---

## File map

**Create:**

| Path | Responsibility |
|---|---|
| `tools/sid-wasm/README.md` | toolchain, layout, commands, spike verdict, measurements |
| `tools/sid-wasm/emsdk-version.txt` | `7.0.1` |
| `tools/sid-wasm/sources.json` | pinned upstream archives (plan 0 3i, verbatim) |
| `tools/sid-wasm/patches/goattracker-2.77.json` | lets `greloc.c` use our `STDOUT`/`STDERR` streams |
| `tools/sid-wasm/exports-common.txt`, `exports-sidplay.txt`, `exports-goat.txt`, `exports-goatexport.txt` | export sets (plan 0 3a) |
| `tools/sid-wasm/goat-spike.mjs` | Task 1 spike runner; `--record` and `--measure` write the README |
| `tools/sid-wasm/glue/sd_abi.h` | contract a, verbatim |
| `tools/sid-wasm/glue/sd_common.h` (new in plan 1), `sd_common.c` | io buffer, alloc, error text, Latin-1 to UTF-8 |
| `tools/sid-wasm/glue/sd_vfs.h`, `sd_vfs.c` | in-memory files (`fmemopen` / `open_memstream`) |
| `tools/sid-wasm/glue/sd_residfp.h`, `sd_residfp.cpp` | reSIDfp wrapper for goat |
| `tools/sid-wasm/glue/goat_check.h`, `goat_check.c` (new in plan 1) | `.sng` bounds check, VFS load, subtune count |
| `tools/sid-wasm/glue/goat_stubs.c` | inert UI symbols (probe 5.2) plus the `SD_GOATEXPORT` extras |
| `tools/sid-wasm/glue/goat_glue.c` | `goat.wasm` ABI |
| `tools/sid-wasm/glue/goatexport_glue.c` | `goatexport.wasm` ABI and the exit trap |
| `tools/sid-wasm/glue/sidplay_glue.cpp` | `sidplay.wasm` ABI |
| `tools/sid-wasm/glue/gen/config.h`, `gen/siddefs-fp.h`, `gen/residfp/sidversion.h`, `gen/sidplayfp/sidversion.h` | configure output (probe 2.5) |
| `scripts/build-sid-vendor.mjs` | build, check, manifest, `sources.zip`, `--verify-sources` |
| `ui/js/desktop/apps/synth-studio-sid-abi.js` | contract b (UMD) |
| `scripts/test-synth-studio-sid.mjs` | Node tests, section `p1Engines` |
| `ui/js/vendor/sid/{sidplay,goat,goatexport}.wasm`, `sources.zip`, `manifest.json`, `LICENSES.md`, `licenses/*.txt` | generated vendor files |

**Modify:**

| Path | Change |
|---|---|
| `.gitattributes:72` | insert 8 SID rules after line 72 |
| `.gitignore:122` | insert 3 re-includes after line 122 |
| `package.json:17` | append the SID test to `test:synth-studio` |
| `licences/THIRD_PARTY_NOTICES.md:113-114` | insert the SID engines section before `## Browser Linux (unkernel)` |

---

### Task 1: GoatTracker go/no-go spike (sources, glue, build script, JS ABI)

**Files:**
- Create: everything under `tools/sid-wasm/`, `scripts/build-sid-vendor.mjs`, `ui/js/desktop/apps/synth-studio-sid-abi.js`
- Test: `tools/sid-wasm/goat-spike.mjs`

- [ ] **Step 1: Write the failing test** — `tools/sid-wasm/goat-spike.mjs`:

```js
#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// SID Studio plan 1 Task 1: GoatTracker go/no-go spike. Loads a hand-built GTS5 song into goat.wasm and renders 5 s,
// exports it with goatexport.wasm, and plays the export with sidplay.wasm.
//   --dir <folder>  folder with the three .wasm files (default ui/js/vendor/sid)
//   --record        write the verdict into tools/sid-wasm/README.md
//   --measure       also measure sizes and render times into the README (with --record)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const README = path.join(ROOT, 'tools', 'sid-wasm', 'README.md');
const ABI_FILE = path.join(ROOT, 'ui', 'js', 'desktop', 'apps', 'synth-studio-sid-abi.js');
const BUILD = path.join(ROOT, 'scripts', 'build-sid-vendor.mjs');
const RATE = 48000;

const args = process.argv.slice(2);
const opt = { dir: path.join(ROOT, 'ui', 'js', 'vendor', 'sid'), record: false, measure: false };
for (let i = 0; i < args.length; i++) {
    if (args[i] === '--dir') opt.dir = path.resolve(args[++i]);
    else if (args[i] === '--record') opt.record = true;
    else if (args[i] === '--measure') opt.measure = true;
    else throw new Error('unknown argument: ' + args[i]);
}

function loadUmd(file) {
    const mod = { exports: {} };
    new Function('module', 'exports', fs.readFileSync(file, 'utf8'))(mod, mod.exports);
    return mod.exports;
}

export function gts5(o) {
    const restart = o && typeof o.restart === 'number' ? o.restart : 0;
    const out = [];
    const str = (s) => { for (let i = 0; i < 32; i++) out.push(i < s.length ? s.charCodeAt(i) : 0); };
    out.push(71, 84, 83, 53);
    str('Spike Song'); str('AuraGo'); str('2026 Test');
    out.push(1);
    for (let c = 0; c < 3; c++) out.push(2, c, 0xff, c === 1 ? restart : 0);
    out.push(1, 0x00, 0xf0, 1, 0, 0, 0, 0, 0x02, 0x09);
    for (let i = 0; i < 16; i++) out.push(i < 3 ? 'Saw'.charCodeAt(i) : 0);
    out.push(2, 0x21, 0xff, 0x00, 0x00, 0, 0, 0);
    out.push(3);
    for (const note of [0x90, 0x94, 0x97]) {
        out.push(17);
        for (let r = 0; r < 16; r++) out.push(...(r % 4 === 0 ? [note, 1, 0, 0] : [0xbd, 0, 0, 0]));
        out.push(0xff, 0, 0, 0);
    }
    return Uint8Array.from(out);
}

function rms(buf) { let s = 0; for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i]; return Math.sqrt(s / Math.max(1, buf.length)); }

function renderSeconds(eng, h, seconds) {
    const total = Math.round(seconds * RATE), out = new Float32Array(total * 2);
    for (let done = 0; done < total;) {
        const n = Math.min(4096, total - done);
        out.set(eng.render(h, n).out, done * 2);
        done += n;
    }
    return out;
}

function sjljLine() {
    const m = /const GOAT_SJLJ = (true|false);/.exec(fs.readFileSync(BUILD, 'utf8'));
    return 'exit trap: ' + (m && m[1] === 'true' ? 'setjmp/longjmp (GOAT_SJLJ=true)' : 'proc_exit to SdError(EXIT) (GOAT_SJLJ=false)');
}

function replaceSection(text, heading, body) {
    const t = text.replace(/\r\n/g, '\n');
    const start = t.indexOf(heading + '\n');
    if (start < 0) throw new Error('README lacks ' + heading);
    const next = t.indexOf('\n## ', start + heading.length);
    return t.slice(0, start) + heading + '\n\n' + body.trimEnd() + '\n' + (next < 0 ? '' : t.slice(next));
}

function measure(Abi, files, song) {
    const rows = [];
    const time = (fn) => { const t0 = process.hrtime.bigint(); fn(); return Number(process.hrtime.bigint() - t0) / 1e6; };
    const goat = Abi.instantiateSync(files.goat), gh = goat.create(RATE);
    goat.loadSong(gh, song); goat.playSong(gh, 0, -1, 0);
    const gms = time(() => renderSeconds(goat, gh, 1));
    const gx = Abi.instantiateSync(files.goatexport), xh = gx.create(RATE);
    gx.loadSong(xh, song);
    let sid = null;
    const xms = time(() => { sid = gx.exportSong(xh, 'sid'); });
    const sp = Abi.instantiateSync(files.sidplay), sh = sp.create(RATE);
    sp.load(sh, sid, { name: 'spike.sid' }); sp.setPlaying(sh, true);
    const sms = time(() => renderSeconds(sp, sh, 1));
    rows.push('| sidplay.wasm | ' + files.sidplay.length + ' | render 1 s at 48 kHz: ' + sms.toFixed(1) + ' ms |');
    rows.push('| goat.wasm | ' + files.goat.length + ' | render 1 s at 48 kHz: ' + gms.toFixed(1) + ' ms |');
    rows.push('| goatexport.wasm | ' + files.goatexport.length + ' | export of the spike song: ' + xms.toFixed(1) + ' ms |');
    const slow = Math.max(sms, gms) > 500;
    return ['Measured ' + new Date().toISOString().slice(0, 10) + ' with Node ' + process.version + '.', '',
        '| Engine | Bytes | Time |', '|---|---|---|', ...rows, '',
        'Sampling method: RESAMPLE_INTERPOLATE (reSIDfp RESAMPLE) in both engines' + (slow ? '; a render took more than 500 ms per second of audio: report to the controller (plan 0 allows INTERPOLATE).' : '.')].join('\n');
}

function main() {
    const names = ['sidplay.wasm', 'goat.wasm', 'goatexport.wasm'];
    const missing = [ABI_FILE, ...names.map((n) => path.join(opt.dir, n))].filter((f) => !fs.existsSync(f));
    if (missing.length) { console.log('goat spike: NOT READY, missing ' + missing.join(', ')); process.exit(1); }
    const Abi = loadUmd(ABI_FILE);
    const files = { sidplay: fs.readFileSync(path.join(opt.dir, names[0])), goat: fs.readFileSync(path.join(opt.dir, names[1])), goatexport: fs.readFileSync(path.join(opt.dir, names[2])) };
    const song = gts5();
    const lines = [];
    let go = true;
    const step = (label, fn) => {
        try { const msg = fn(); lines.push('ok   ' + label + (msg ? ': ' + msg : '')); }
        catch (err) { go = false; lines.push('FAIL ' + label + ': ' + (err && err.message ? err.message : err)); }
    };
    let sid = null;
    step('goat.wasm renders the GTS5 song (5 s)', () => {
        const eng = Abi.instantiateSync(files.goat), h = eng.create(RATE);
        eng.loadSong(h, song); eng.playSong(h, 0, -1, 0);
        const r = rms(renderSeconds(eng, h, 5));
        if (!(r > 0.005)) throw new Error('silent, rms ' + r.toFixed(5));
        return 'rms ' + r.toFixed(4);
    });
    step('goatexport.wasm exports a .sid', () => {
        const eng = Abi.instantiateSync(files.goatexport), h = eng.create(RATE);
        eng.loadSong(h, song);
        sid = eng.exportSong(h, 'sid');
        if (!Abi.isSidBytes(sid)) throw new Error('no PSID header');
        return sid.length + ' bytes';
    });
    step('sidplay.wasm plays the export (5 s)', () => {
        if (!sid) throw new Error('no export');
        const eng = Abi.instantiateSync(files.sidplay), h = eng.create(RATE);
        eng.load(h, sid, { name: 'spike.sid' }); eng.setPlaying(h, true);
        const r = rms(renderSeconds(eng, h, 5));
        if (!(r > 0.005)) throw new Error('silent, rms ' + r.toFixed(5));
        return 'rms ' + r.toFixed(4);
    });
    lines.push(sjljLine());
    const verdict = go ? 'GO' : 'NO-GO';
    console.log('goat spike: ' + verdict);
    for (const l of lines) console.log('  ' + l);
    if (opt.record) {
        let text = fs.readFileSync(README, 'utf8');
        text = replaceSection(text, '## GoatTracker spike (plan 1)', 'Verdict: ' + verdict + ' (' + new Date().toISOString().slice(0, 10) + ')\n\n' + lines.map((l) => '- ' + l).join('\n'));
        if (opt.measure && go) text = replaceSection(text, '## Measurements (plan 1)', measure(Abi, files, song));
        fs.writeFileSync(README, text);
        console.log('recorded in tools/sid-wasm/README.md');
    }
    process.exit(go ? 0 : 1);
}

main();
```

- [ ] **Step 2: Run it and see it fail**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node tools/sid-wasm/goat-spike.mjs --dir C:\disposable\sid-studio\spike
```

Expected: `goat spike: NOT READY, missing C:\Users\Andi\Documents\repo\AuraGo\ui\js\desktop\apps\synth-studio-sid-abi.js, ...`, exit code 1.

- [ ] **Step 3: Implement**

**3.1 `tools/sid-wasm/emsdk-version.txt`:**

```
7.0.1
```

**3.2 `tools/sid-wasm/sources.json`** (plan 0 3i, verbatim values):

```json
{
  "libsidplayfp": {
    "version": "3.1.2",
    "url": "https://github.com/libsidplayfp/libsidplayfp/releases/download/v3.1.2/libsidplayfp-3.1.2.tar.gz",
    "sha256": "6d16c20e523ac4d3e385531dafe247a830b59bcb4eb73a557f15cf4e7ae6da84",
    "dir": "libsidplayfp-3.1.2",
    "license": "GPL-2.0-or-later"
  },
  "libresidfp": {
    "version": "1.3.0",
    "url": "https://github.com/libsidplayfp/libresidfp/releases/download/v1.3.0/libresidfp-1.3.0.tar.gz",
    "sha256": "6de8880dcfc11b993107f71b538262f08ae07fd0e595297ce776f641b5435b38",
    "dir": "libresidfp-1.3.0",
    "license": "GPL-2.0-or-later"
  },
  "goattracker": {
    "version": "2.77",
    "url": "https://downloads.sourceforge.net/project/goattracker2/GoatTracker%202/2.77/GoatTracker_2.77.zip",
    "sha256": "96c2bd6a6ab3aca2f5bb18b1c764ac6ea69ac245cae14002a72cd87c554561ef",
    "dir": "",
    "license": "GPL-2.0-only; src/asm: Magnus Lind licence",
    "patches": "patches/goattracker-2.77.json"
  }
}
```

**3.3 `tools/sid-wasm/patches/goattracker-2.77.json`:**

```json
{
  "patches": [
    {
      "why": "goatexport.wasm captures the relocator's messages: with SD_GOATEXPORT, STDOUT and STDERR are FILE* variables defined in goat_stubs.c and set by goatexport_glue.c",
      "file": "src/greloc.c",
      "find": "#ifdef __WIN32__\nextern FILE *STDOUT, *STDERR;\n#else",
      "replace": "#if defined(__WIN32__) || defined(SD_GOATEXPORT)\nextern FILE *STDOUT, *STDERR;\n#else",
      "count": 1
    }
  ]
}
```

**3.4 Export lists.**

`tools/sid-wasm/exports-common.txt`:

```
# common sd_* exports of sidplay.wasm and goat.wasm (plan 0 section 3a)
sd_abi_version
sd_engine_id
sd_alloc
sd_free
sd_io_ptr
sd_create
sd_destroy
sd_render
sd_out_ptr
sd_regs_ptr
sd_set_playing
sd_is_ended
sd_select_subtune
sd_get_info
sd_get_string
sd_set_ctl
sd_get_ctl
sd_set_voice_mute
```

`tools/sid-wasm/exports-sidplay.txt`:

```
sd_sp_set_roms
sd_sp_load
```

`tools/sid-wasm/exports-goat.txt`:

```
# every sd_gt_* except sd_gt_export (licence decision L1)
sd_gt_load
sd_gt_save
sd_gt_set_cell
sd_gt_set_order
sd_gt_set_instr
sd_gt_set_table
sd_gt_play_song
sd_gt_play_patterns
sd_gt_jam
sd_gt_release
sd_gt_state_ptr
sd_gt_pass_ms
```

`tools/sid-wasm/exports-goatexport.txt`:

```
# complete list; not combined with exports-common.txt
sd_abi_version
sd_engine_id
sd_alloc
sd_free
sd_io_ptr
sd_create
sd_destroy
sd_get_info
sd_get_string
sd_set_ctl
sd_get_ctl
sd_gt_load
sd_gt_export
```

**3.5 `tools/sid-wasm/README.md`:**

````markdown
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
- `glue/`: the AuraGo C/C++ glue, `sd_abi.h` and `gen/` (hand-written configure output).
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

Not run yet.

## Measurements (plan 1)

Not measured yet.
````

**3.6 `tools/sid-wasm/glue/sd_abi.h`:** copy the code block of plan 0 section 3a ("Engine C ABI") byte for byte, from `/* SPDX-License-Identifier: MIT */` to the final `#endif`. Change nothing.

**3.7 `tools/sid-wasm/glue/sd_common.h`** (new in plan 1):

```c
/* SPDX-License-Identifier: MIT */
/* sd_common.h - helpers shared by the three SID engines (plan 1): io buffer, last error text. */
#ifndef SD_COMMON_H
#define SD_COMMON_H
#include <stdint.h>
#ifdef __cplusplus
extern "C" {
#endif
/* 1 = RESAMPLE_INTERPOLATE (reSIDfp RESAMPLE) in both engines; 0 = INTERPOLATE (DECIMATE). Plan 0 section 3a. */
#define SD_SAMPLING_RESAMPLE 1
int32_t     sd_io_set(const void* data, int32_t len);
int32_t     sd_io_str(const char* s);
int32_t     sd_io_latin1(const char* s, int32_t max);
void        sd_error_set(const char* text);
const char* sd_error_get(void);
#ifdef __cplusplus
}
#endif
#endif
```

**3.8 `tools/sid-wasm/glue/sd_common.c`:**

```c
/* SPDX-License-Identifier: MIT */
/* sd_common.c - io buffer, allocation and error text shared by sidplay.wasm, goat.wasm and goatexport.wasm. */
#include <stdlib.h>
#include <string.h>
#include "sd_abi.h"
#include "sd_common.h"

static uint8_t g_io[SD_IO_BYTES];
static char g_error[4096];

int32_t sd_abi_version(void) { return SD_ABI_VERSION; }

void* sd_alloc(int32_t bytes)
{
    if (bytes < 0) return NULL;
    return malloc(bytes > 0 ? (size_t)bytes : 1);
}

void sd_free(void* p) { free(p); }

uint8_t* sd_io_ptr(void) { return g_io; }

int32_t sd_io_set(const void* data, int32_t len)
{
    if (len < 0 || len > SD_IO_BYTES) return SD_E_RANGE;
    if (len > 0) memcpy(g_io, data, (size_t)len);
    return len;
}

int32_t sd_io_str(const char* s)
{
    size_t n = s ? strlen(s) : 0;
    if (n >= SD_IO_BYTES) n = SD_IO_BYTES - 1;
    if (n) memcpy(g_io, s, n);
    g_io[n] = 0;
    return (int32_t)n;
}

/* Latin-1 to UTF-8, up to the first NUL or max input bytes. */
int32_t sd_io_latin1(const char* s, int32_t max)
{
    int32_t n = 0, i;
    for (i = 0; s && i < max && s[i]; i++) {
        unsigned char c = (unsigned char)s[i];
        if (c < 0x80) {
            if (n + 1 >= SD_IO_BYTES) break;
            g_io[n++] = c;
        } else {
            if (n + 2 >= SD_IO_BYTES) break;
            g_io[n++] = (uint8_t)(0xC0 | (c >> 6));
            g_io[n++] = (uint8_t)(0x80 | (c & 0x3F));
        }
    }
    g_io[n] = 0;
    return n;
}

void sd_error_set(const char* text)
{
    size_t n = text ? strlen(text) : 0;
    if (n >= sizeof g_error) n = sizeof g_error - 1;
    if (n) memcpy(g_error, text, n);
    g_error[n] = 0;
}

const char* sd_error_get(void) { return g_error; }
```

**3.9 `tools/sid-wasm/glue/sd_vfs.h`:**

```c
/* SPDX-License-Identifier: GPL-2.0-or-later */
/* sd_vfs.h - in-memory files (STANDALONE_WASM has no path_open). GoatTracker sources are compiled with
 * -Dfopen=sd_vfs_fopen -Dfclose=sd_vfs_fclose. Reads use fmemopen and writes use open_memstream, so
 * fread/fwrite/fseek/ftell/fgetc stay the libc ones. Names are base names, compared case-insensitively. */
#ifndef SD_VFS_H
#define SD_VFS_H
#include <stdio.h>
#include <stdint.h>
#ifdef __cplusplus
extern "C" {
#endif
#define SD_VFS_MAX_FILES 8
#define SD_VFS_MAX_NAME  64
int32_t        sd_vfs_put(const char* name, const uint8_t* data, int32_t len);
const uint8_t* sd_vfs_get(const char* name, int32_t* len);
void           sd_vfs_remove(const char* name);
void           sd_vfs_clear(void);
FILE*          sd_vfs_fopen(const char* name, const char* mode);
int            sd_vfs_fclose(FILE* f);
#ifdef __cplusplus
}
#endif
#endif
```

**3.10 `tools/sid-wasm/glue/sd_vfs.c`:**

```c
/* SPDX-License-Identifier: GPL-2.0-or-later */
/* sd_vfs.c - in-memory file table for the GoatTracker core and libsidplayfp's loader callback. */
#define _GNU_SOURCE
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <strings.h>
#include "sd_abi.h"
#include "sd_vfs.h"
#undef fopen
#undef fclose

typedef struct { char name[SD_VFS_MAX_NAME]; uint8_t* data; int32_t len; } sd_vfs_file;
typedef struct { FILE* f; char name[SD_VFS_MAX_NAME]; char* buf; size_t len; } sd_vfs_writer;

static sd_vfs_file g_files[SD_VFS_MAX_FILES];
static sd_vfs_writer g_writers[SD_VFS_MAX_FILES];

static const char* base_name(const char* name)
{
    const char* b = name;
    const char* p;
    for (p = name; *p; p++) if (*p == '/' || *p == '\\') b = p + 1;
    return b;
}

static sd_vfs_file* find(const char* name)
{
    const char* b = base_name(name);
    int i;
    for (i = 0; i < SD_VFS_MAX_FILES; i++)
        if (g_files[i].data && strcasecmp(g_files[i].name, b) == 0) return &g_files[i];
    return NULL;
}

int32_t sd_vfs_put(const char* name, const uint8_t* data, int32_t len)
{
    const char* b;
    sd_vfs_file* f;
    uint8_t* copy;
    int i;
    if (!name || len < 0 || (len > 0 && !data)) return SD_E_ARG;
    b = base_name(name);
    if (!*b || strlen(b) >= SD_VFS_MAX_NAME) return SD_E_ARG;
    copy = (uint8_t*)malloc(len > 0 ? (size_t)len : 1);
    if (!copy) return SD_E_NOMEM;
    if (len > 0) memcpy(copy, data, (size_t)len);
    f = find(b);
    if (f) free(f->data);
    else {
        for (i = 0; i < SD_VFS_MAX_FILES && !f; i++) if (!g_files[i].data) f = &g_files[i];
        if (!f) { free(copy); return SD_E_NOMEM; }
    }
    strcpy(f->name, b);
    f->data = copy;
    f->len = len;
    return SD_OK;
}

const uint8_t* sd_vfs_get(const char* name, int32_t* len)
{
    sd_vfs_file* f = name ? find(name) : NULL;
    if (len) *len = f ? f->len : 0;
    return f ? f->data : NULL;
}

void sd_vfs_remove(const char* name)
{
    sd_vfs_file* f = name ? find(name) : NULL;
    if (!f) return;
    free(f->data);
    memset(f, 0, sizeof *f);
}

void sd_vfs_clear(void)
{
    int i;
    for (i = 0; i < SD_VFS_MAX_FILES; i++) {
        free(g_files[i].data);
        memset(&g_files[i], 0, sizeof g_files[i]);
    }
}

FILE* sd_vfs_fopen(const char* name, const char* mode)
{
    int i;
    if (!name || !mode) return NULL;
    if (mode[0] == 'r') {
        sd_vfs_file* f = find(name);
        if (!f || f->len <= 0) return NULL;
        return fmemopen(f->data, (size_t)f->len, "rb");
    }
    if (mode[0] == 'w') {
        const char* b = base_name(name);
        if (!*b || strlen(b) >= SD_VFS_MAX_NAME) return NULL;
        for (i = 0; i < SD_VFS_MAX_FILES; i++) {
            sd_vfs_writer* w = &g_writers[i];
            if (w->f) continue;
            w->buf = NULL;
            w->len = 0;
            w->f = open_memstream(&w->buf, &w->len);
            if (!w->f) return NULL;
            strcpy(w->name, b);
            return w->f;
        }
    }
    return NULL;
}

int sd_vfs_fclose(FILE* f)
{
    int i, rc;
    if (!f) return EOF;
    for (i = 0; i < SD_VFS_MAX_FILES; i++) {
        sd_vfs_writer* w = &g_writers[i];
        if (w->f != f) continue;
        rc = fclose(f);
        if (rc == 0 && sd_vfs_put(w->name, (const uint8_t*)w->buf, (int32_t)w->len) != SD_OK) rc = EOF;
        free(w->buf);
        memset(w, 0, sizeof *w);
        return rc;
    }
    return fclose(f);
}
```

**3.11 `tools/sid-wasm/glue/sd_residfp.h`:**

```c
/* SPDX-License-Identifier: GPL-2.0-or-later */
/* sd_residfp.h - thin C wrapper over reSIDfp::residfp for goat.wasm. */
#ifndef SD_RESIDFP_H
#define SD_RESIDFP_H
#include <stdint.h>
#ifdef __cplusplus
extern "C" {
#endif
typedef struct sd_rf sd_rf;
sd_rf*  sd_rf_create(int32_t clock_hz, int32_t rate);
void    sd_rf_destroy(sd_rf* rf);
int32_t sd_rf_set_clock(sd_rf* rf, int32_t clock_hz);
int32_t sd_rf_set_model(sd_rf* rf, int32_t model8580);
void    sd_rf_set_curves(sd_rf* rf, int32_t curve6581, int32_t range6581, int32_t curve8580);
void    sd_rf_write(sd_rf* rf, int32_t reg, int32_t value);
int32_t sd_rf_clock(sd_rf* rf, int32_t cycles, short* out);
#ifdef __cplusplus
}
#endif
#endif
```

**3.12 `tools/sid-wasm/glue/sd_residfp.cpp`:**

```cpp
// SPDX-License-Identifier: GPL-2.0-or-later
// sd_residfp.cpp - reSIDfp for goat.wasm with the same settings as libsidplayfp's residfp builder:
// AVERAGE combined waveforms, RESAMPLE (= RESAMPLE_INTERPOLATE) sampling, filter curves value/1000.0.
#include "residfp/residfp.h"
#include "sd_common.h"
#include "sd_residfp.h"

#define SD_RF_METHOD (SD_SAMPLING_RESAMPLE ? reSIDfp::RESAMPLE : reSIDfp::DECIMATE)

struct sd_rf {
    reSIDfp::residfp sid;
    int32_t rate;
};

extern "C" sd_rf* sd_rf_create(int32_t clock_hz, int32_t rate)
{
    sd_rf* rf = nullptr;
    try {
        rf = new sd_rf();
        rf->rate = rate;
        rf->sid.setCombinedWaveforms(reSIDfp::AVERAGE);
        rf->sid.setChipModel(reSIDfp::MOS6581);
        rf->sid.input(0);
        if (!rf->sid.setSamplingParameters((double)clock_hz, SD_RF_METHOD, (double)rate)) { delete rf; return nullptr; }
        rf->sid.reset();
        return rf;
    } catch (...) {
        delete rf;
        return nullptr;
    }
}

extern "C" void sd_rf_destroy(sd_rf* rf) { delete rf; }

extern "C" int32_t sd_rf_set_clock(sd_rf* rf, int32_t clock_hz)
{
    try { return rf->sid.setSamplingParameters((double)clock_hz, SD_RF_METHOD, (double)rf->rate) ? 0 : -1; }
    catch (...) { return -1; }
}

extern "C" int32_t sd_rf_set_model(sd_rf* rf, int32_t model8580)
{
    try { return rf->sid.setChipModel(model8580 ? reSIDfp::CSG8580 : reSIDfp::MOS6581) ? 0 : -1; }
    catch (...) { return -1; }
}

extern "C" void sd_rf_set_curves(sd_rf* rf, int32_t curve6581, int32_t range6581, int32_t curve8580)
{
    try {
        rf->sid.setFilter6581Curve(curve6581 / 1000.0);
        rf->sid.setFilter6581Range(range6581 / 1000.0);
        rf->sid.setFilter8580Curve(curve8580 / 1000.0);
    } catch (...) {}
}

extern "C" void sd_rf_write(sd_rf* rf, int32_t reg, int32_t value)
{
    try { rf->sid.write(reg & 0x1f, (unsigned char)value); } catch (...) {}
}

extern "C" int32_t sd_rf_clock(sd_rf* rf, int32_t cycles, short* out)
{
    try { return cycles > 0 ? rf->sid.clock((unsigned int)cycles, out) : 0; }
    catch (...) { return 0; }
}
```

**3.13 `tools/sid-wasm/glue/goat_check.h`** (new in plan 1):

```c
/* SPDX-License-Identifier: GPL-2.0-only */
/* goat_check.h - .sng bounds check, VFS load and subtune count (goat.wasm and goatexport.wasm). */
#ifndef GOAT_CHECK_H
#define GOAT_CHECK_H
#include <stdint.h>
const char* gt_check_song(const uint8_t* data, int32_t len);
int32_t     gt_load_bytes(const uint8_t* data, int32_t len, char ident[5]);
int         gt_subtune_count(void);
#endif
```

**3.14 `tools/sid-wasm/glue/goat_check.c`** (new in plan 1):

```c
/* SPDX-License-Identifier: GPL-2.0-only */
/* goat_check.c - loadsong() trusts every count in a .sng file. This walks the file first and rejects
 * counts that would write outside the song arrays (gcommon.h limits), then loads through the VFS. */
#include "goattrk2.h"
#include "sd_abi.h"
#include "sd_common.h"
#include "sd_vfs.h"
#include "goat_check.h"

typedef struct { const uint8_t* p; int32_t len; int32_t pos; } gt_rd;

static int rd_byte(gt_rd* r, int* out) { if (r->pos >= r->len) return 0; *out = r->p[r->pos++]; return 1; }
static int rd_skip(gt_rd* r, int32_t n) { if (n < 0 || r->len - r->pos < n) return 0; r->pos += n; return 1; }

/* GTS!: 31 instruments (24 header bytes, then the wave table), patterns of 3-byte rows, 256 filter bytes. */
static const char* gt_check_v1(gt_rd* r)
{
    int i, d, n, amount;
    for (i = 1; i < 32; i++) {
        if (r->len - r->pos < 24) return "truncated instruments";
        if (r->p[r->pos + 6] > 63) return "bad filter step";
        n = r->p[r->pos + 7] / 2;
        r->pos += 24;
        if (!rd_skip(r, n * 2)) return "truncated wave table";
    }
    if (!rd_byte(r, &amount)) return "truncated patterns";
    if (amount > MAX_PATT) return "too many patterns";
    for (i = 0; i < amount; i++) {
        if (!rd_byte(r, &n)) return "truncated patterns";
        for (d = 0; d < n / 3; d++) {
            if (r->len - r->pos < 3) return "truncated patterns";
            if ((r->p[r->pos + 1] & 7) == 5 && r->p[r->pos + 2] > 63) return "bad filter step";
            r->pos += 3;
        }
    }
    if (r->len - r->pos < 256) return "truncated filter table";
    for (i = 0; i < 64; i++) if (r->p[r->pos + i * 4 + 3] > 63) return "bad filter step";
    return NULL;
}

const char* gt_check_song(const uint8_t* data, int32_t len)
{
    gt_rd r = { data, len, 4 };
    int ver, amount, i, c, n, t;
    if (!data || len < 4 || memcmp(data, "GTS", 3) != 0) return "not a GoatTracker song";
    ver = data[3];
    if (ver != '!' && (ver < '2' || ver > '5')) return "unsupported GoatTracker song version";
    if (!rd_skip(&r, 3 * MAX_STR) || !rd_byte(&r, &amount)) return "truncated song header";
    if (amount > MAX_SONGS) return "too many subtunes";
    for (i = 0; i < amount; i++)
        for (c = 0; c < MAX_CHN; c++)
            if (!rd_byte(&r, &n) || !rd_skip(&r, n + 1)) return "truncated order list";
    if (ver == '!') return gt_check_v1(&r);
    if (!rd_byte(&r, &amount)) return "truncated instruments";
    if (amount > MAX_INSTR - 1) return "too many instruments";
    if (!rd_skip(&r, amount * 25)) return "truncated instruments";
    for (t = 0; t < (ver == '2' ? MAX_TABLES - 1 : MAX_TABLES); t++)
        if (!rd_byte(&r, &n) || !rd_skip(&r, 2 * n)) return "truncated tables";
    if (!rd_byte(&r, &amount)) return "truncated patterns";
    if (amount > MAX_PATT) return "too many patterns";
    for (i = 0; i < amount; i++) {
        if (!rd_byte(&r, &n)) return "truncated patterns";
        if (n > MAX_PATTROWS + 1) return "pattern too long";
        /* GTS2 converts commands over n*4 rows of 4 bytes, i.e. up to 16*n bytes from the pattern start */
        if (ver == '2' && i * (MAX_PATTROWS * 4 + 4) + n * 16 > MAX_PATT * (MAX_PATTROWS * 4 + 4)) return "pattern too long";
        if (r.len - r.pos < n * 4) return "truncated patterns";
        if (n > 0 && r.p[r.pos + (n - 1) * 4] != ENDPATT) return "pattern without end mark";
        r.pos += n * 4;
    }
    return NULL;
}

int32_t gt_load_bytes(const uint8_t* data, int32_t len, char ident[5])
{
    const char* err;
    int32_t rc;
    if (!data || len < 0) return SD_E_ARG;
    if (len > SD_IO_BYTES) return SD_E_RANGE;
    err = gt_check_song(data, len);
    if (err) { sd_error_set(err); return SD_E_FORMAT; }
    rc = sd_vfs_put("song.sng", data, len);
    if (rc != SD_OK) return rc;
    strcpy(songfilename, "song.sng");
    loadedsongfilename[0] = 0;
    loadsong();
    sd_vfs_remove("song.sng");
    if (strcmp(loadedsongfilename, "song.sng") != 0) { sd_error_set("loadsong failed"); return SD_E_FORMAT; }
    memcpy(ident, data, 4);
    ident[4] = 0;
    sd_error_set("");
    return SD_OK;
}

/* savesong(): the highest subtune whose three order lists are non-empty, plus 1 (at least 1) */
int gt_subtune_count(void)
{
    int c;
    countpatternlengths();
    for (c = MAX_SONGS - 1; c > 0; c--)
        if (songlen[c][0] && songlen[c][1] && songlen[c][2]) break;
    return c + 1;
}
```

**3.15 `tools/sid-wasm/glue/goat_stubs.c`:**

```c
/* SPDX-License-Identifier: GPL-2.0-only */
/* goat_stubs.c - inert definitions of the GoatTracker UI and sound symbols that gsong.c, gplay.c, gtable.c,
 * ginstr.c and greloc.c expect (probe 5.2 without the link probe). Signatures are copied from gorder.h
 * gpattern.h ginstr.h gtable.h gdisplay.h gconsole.h gfile.h goattrk2.h gsound.h gsid.h.
 * Compiled with -DSD_GOATEXPORT for goatexport.wasm. */
#define GOATTRK2_C /* we define the goattrk2.c globals ourselves: suppresses the extern block in goattrk2.h */
#include "goattrk2.h"

/* ---- bme_io.c needs this (bme_err.h) ---- */
int bme_error = 0;

/* ---- goattrk2.c globals ---- */
int defaultpatternlength = 64;
int followplay = 0;
int exitprogram = 0;
int fileformat = FORMAT_SID;
int zeropageadr = 0xfc;
int playeradr = 0x1000;
unsigned sidmodel = 0;
unsigned multiplier = 1;
unsigned adparam = 0x0f00;
unsigned ntsc = 0;
unsigned sidaddress = 0xd400;
unsigned finevibrato = 1;
unsigned optimizepulse = 1;
unsigned optimizerealtime = 1;
unsigned playerversion = 0;
char loadedsongfilename[MAX_FILENAME];
char songfilename[MAX_FILENAME];
char instrfilename[MAX_FILENAME];
char packedpath[MAX_PATHNAME];
char textbuffer[MAX_PATHNAME];
char *programname = "AuraGo SID Studio";

/* ---- gconsole.c globals ---- */
int key = 0, rawkey = 0;

/* ---- gorder.c globals / function ---- */
int espos[MAX_CHN];
int esend[MAX_CHN];
int eseditpos, esview, escolumn, eschn, esnum, esmarkchn, esmarkstart, esmarkend, enpos;
void songchange(void) {}

/* ---- gpattern.c globals ---- */
int epnum[MAX_CHN];
int eppos, epview, epcolumn, epchn, epoctave, epmarkchn, epmarkstart, epmarkend;

/* ---- UI globals used by the real ginstr.c and gtable.c ---- */
int editmode = 0;         /* goattrk2.c */
int hexnybble = -1;       /* goattrk2.c */
int shiftpressed = 0;     /* gconsole.c */

/* ---- gdisplay.c ---- */
void printmainscreen(void) {}
void resettime(void) {}
void incrementtime(void) {}

/* ---- gconsole.c ---- */
void clearscreen(void) {}
void fliptoscreen(void) {}
void printtext(int x, int y, int color, const char *text) {}
void printtextc(int y, int color, const char *text) {}
void printblankc(int x, int y, int color, int length) {}

/* ---- goattrk2.c ---- */
void waitkeynoupdate(void) {}

/* ---- gfile.c ---- */
int fileselector(char *name, char *path, char *filter, char *title, int filemode) { return 0; }

/* ---- gsound.c / gsid.cpp ---- */
unsigned char sidreg[NUMSIDREGS];
void sound_flush(void) {}
void sound_suspend(void) {}

/* ---- bme_win.c (only referenced from greloc via bme headers) ---- */
int win_quitted = 0;

#ifdef SD_GOATEXPORT
/* greloc.c built with -DGT2RELOC -DSD_GOATEXPORT (patch patches/goattracker-2.77.json) */
char packedsongname[MAX_PATHNAME];
FILE *STDOUT = NULL;
FILE *STDERR = NULL;
#else
/* greloc.c is not part of goat.wasm (licence decision L1); gsong.c and gtable.c still use these tables */
unsigned char pattused[MAX_PATT];
unsigned char instrused[MAX_INSTR];
unsigned char tableused[MAX_TABLES][MAX_TABLELEN+1];
int tableerror = 0;
#endif
```

**3.16 `tools/sid-wasm/glue/goat_glue.c`:**

```c
/* SPDX-License-Identifier: GPL-2.0-only */
/* goat_glue.c - goat.wasm: the common and sd_gt_* ABI (except sd_gt_export) over the GoatTracker 2.77 core.
 * playroutine() runs every clock/framerate cycles; after each call all 25 sidreg[] bytes are written in
 * sid_getorder() order with SIDWRITEDELAY cycles after each write (gsid.cpp), then the rest is clocked. */
#include "goattrk2.h"
#include "sd_abi.h"
#include "sd_common.h"
#include "sd_vfs.h"
#include "sd_residfp.h"
#include "goat_check.h"

#define GT_PAL_CLOCK  985248
#define GT_NTSC_CLOCK 1022727
#define GT_CHUNK      2000
#define GT_FIFO       (SD_MAX_FRAMES + 2048)
#define GT_SCRATCH    1024
#define GT_VERSION    "GoatTracker 2.77, libresidfp 1.3.0"

extern int songinit;
extern int psnum;
extern int startpattpos;
extern unsigned char filterptr;

static const unsigned char sidorder[NUMSIDREGS] = {
    0x15,0x16,0x18,0x17, 0x05,0x06,0x02,0x03,0x00,0x01,0x04,
    0x0c,0x0d,0x09,0x0a,0x07,0x08,0x0b, 0x13,0x14,0x10,0x11,0x0e,0x0f,0x12 };
static const unsigned char altsidorder[NUMSIDREGS] = {
    0x15,0x16,0x18,0x17, 0x04,0x00,0x01,0x02,0x03,0x05,0x06,
    0x0b,0x07,0x08,0x09,0x0a,0x0c,0x0d, 0x12,0x0e,0x0f,0x10,0x11,0x13,0x14 };

struct sd_handle {
    int32_t rate;
    sd_rf* rf;
    float out[SD_MAX_FRAMES * 2];
    uint8_t regs[SD_MAX_SIDS * SD_REG_BYTES];
    int32_t state[SD_GT_STATE_INTS];
    short fifo[GT_FIFO];
    int32_t fifo_len;
    short scratch[GT_SCRATCH];
    int64_t until_frame;   /* cycles left before the next playroutine() */
    int64_t frame_acc;     /* fractional cycle accumulator, units of 1/framerate cycles */
    int32_t subtune;
    int32_t ended;
    int64_t pos;           /* frames rendered while playing, since the play start */
    int64_t end_frame;     /* 0 = endless */
    int32_t mute[3];
    char ident[5];
    int32_t model, clock, filter, curve6581, range6581, curve8580, length_ms;
};

static sd_handle* g_live = NULL;

static int32_t gt_clock_hz(sd_handle* h) { return h->clock == 2 ? GT_NTSC_CLOCK : GT_PAL_CLOCK; }
static int32_t gt_framerate(sd_handle* h) { int32_t base = h->clock == 2 ? 60 : 50; return multiplier ? base * (int32_t)multiplier : base / 2; }
static int gt_playing(void) { return songinit != PLAY_STOPPED && songinit != PLAY_STOP; }
static int gt_empty(int sub) { return !songlen[sub][0] || !songlen[sub][1] || !songlen[sub][2]; }

static void gt_write_reg(sd_handle* h, int reg, unsigned char value)
{
    unsigned char v = value;
    h->regs[reg] = value;
    if ((reg == 0x04 || reg == 0x0b || reg == 0x12) && h->mute[reg / 7]) v &= 0x0e;
    if (reg == 0x17 && !h->filter) v &= 0xf0;
    sd_rf_write(h->rf, reg, v);
}

static void gt_clock(sd_handle* h, int32_t cycles)
{
    int32_t n = sd_rf_clock(h->rf, cycles, h->scratch);
    if (n > GT_FIFO - h->fifo_len) n = GT_FIFO - h->fifo_len;
    if (n > 0) { memcpy(h->fifo + h->fifo_len, h->scratch, sizeof(short) * (size_t)n); h->fifo_len += n; }
}

static void gt_frame(sd_handle* h)
{
    const unsigned char* order = adparam >= 0xf000 ? altsidorder : sidorder;
    int32_t fr = gt_framerate(h);
    int64_t fc;
    int i;
    playroutine();
    for (i = 0; i < NUMSIDREGS; i++) {
        gt_write_reg(h, order[i], sidreg[order[i]]);
        gt_clock(h, SIDWRITEDELAY);
    }
    h->frame_acc += gt_clock_hz(h);
    fc = h->frame_acc / fr;
    h->frame_acc -= fc * fr;
    h->until_frame += fc - NUMSIDREGS * SIDWRITEDELAY;
}

static void gt_fill(sd_handle* h, int32_t frames)
{
    while (h->fifo_len < frames) {
        int32_t step;
        if (h->until_frame <= 0) { gt_frame(h); continue; }
        step = h->until_frame > GT_CHUNK ? GT_CHUNK : (int32_t)h->until_frame;
        gt_clock(h, step);
        h->until_frame -= step;
    }
}

/* writes n of the next frames as stereo floats, zero-fills the rest, drops frames samples from the fifo */
static void gt_take(sd_handle* h, int32_t frames, int32_t n)
{
    int32_t i;
    for (i = 0; i < frames; i++) {
        float v = i < n ? h->fifo[i] / 32768.0f : 0.0f;
        h->out[2 * i] = v;
        h->out[2 * i + 1] = v;
    }
    memmove(h->fifo, h->fifo + frames, sizeof(short) * (size_t)(h->fifo_len - frames));
    h->fifo_len -= frames;
}

static void gt_state(sd_handle* h)
{
    int32_t* s = h->state;
    unsigned t = chn[0].tempo;
    int c;
    s[0] = gt_playing();
    s[1] = h->subtune;
    s[2] = filterptr;
    s[3] = t >= 2 ? (int32_t)t + 1 : (int32_t)t;
    for (c = 0; c < MAX_CHN; c++) {
        CHN* cp = &chn[c];
        int32_t* v = s + 4 + 6 * c;
        int len = songlen[psnum][c];
        int sp = cp->songptr;
        int plen = pattlen[cp->pattnum];
        int order = sp > 0 ? sp - 1 : 0;
        int row;
        if (sp > 0 && songorder[psnum][c][sp - 1] >= REPEAT && songorder[psnum][c][sp - 1] < TRANSDOWN) order = sp;
        if (order >= len) order = len > 0 ? len - 1 : 0;
        row = cp->pattptr == 0x7fffffff ? plen - 1 : (int)(cp->pattptr / 4) - 1;
        if (row >= plen) row = plen - 1;
        if (row < 0) row = 0;
        v[0] = order; v[1] = cp->pattnum; v[2] = row;
        v[3] = cp->ptr[WTBL]; v[4] = cp->ptr[PTBL]; v[5] = cp->instr;
    }
}

static void gt_reset_play(void) { initchannels(); songinit = PLAY_STOP; playroutine(); }
static void gt_reset_counters(sd_handle* h) { h->pos = 0; h->ended = 0; }
static void gt_start(sd_handle* h) { gt_reset_counters(h); h->until_frame = 0; h->frame_acc = 0; }

int32_t sd_engine_id(void) { return SD_ENGINE_GOAT; }

sd_handle* sd_create(int32_t rate)
{
    sd_handle* h;
    if (rate < SD_MIN_RATE || rate > SD_MAX_RATE || g_live) return NULL;
    h = (sd_handle*)calloc(1, sizeof *h);
    if (!h) return NULL;
    h->rate = rate;
    h->model = 1; h->clock = 1; h->filter = 1;
    h->curve6581 = 500; h->range6581 = 500; h->curve8580 = 500;
    multiplier = 1; adparam = 0x0f00; finevibrato = 1; optimizepulse = 1; optimizerealtime = 1; sidmodel = 0; ntsc = 0;
    h->rf = sd_rf_create(GT_PAL_CLOCK, rate);
    if (!h->rf) { free(h); return NULL; }
    sd_rf_set_curves(h->rf, 500, 500, 500);
    memset(sidreg, 0, sizeof sidreg);
    clearsong(1, 1, 1, 1, 1);
    gt_reset_play();
    memcpy(h->ident, "GTS5", 5);
    gt_state(h);
    g_live = h;
    return h;
}

void sd_destroy(sd_handle* h)
{
    if (!h) return;
    if (h == g_live) g_live = NULL;
    sd_rf_destroy(h->rf);
    sd_vfs_clear();
    free(h);
}

int32_t sd_render(sd_handle* h, int32_t frames)
{
    int32_t n = frames;
    if (!h || frames < 1 || frames > SD_MAX_FRAMES) return SD_E_ARG;
    if (h->ended) {
        memset(h->out, 0, sizeof(float) * 2 * (size_t)frames);
        gt_state(h);
        return 0;
    }
    gt_fill(h, frames);
    if (gt_playing() && h->end_frame > 0) {
        int64_t left = h->end_frame - h->pos;
        if (left < n) n = left < 0 ? 0 : (int32_t)left;
    }
    gt_take(h, frames, n);
    if (gt_playing()) {
        h->pos += n;
        if (h->end_frame > 0 && h->pos >= h->end_frame) { h->ended = 1; stopsong(); }
    }
    gt_state(h);
    return n;
}

float* sd_out_ptr(sd_handle* h) { return h ? h->out : NULL; }
uint8_t* sd_regs_ptr(sd_handle* h) { return h ? h->regs : NULL; }
const int32_t* sd_gt_state_ptr(sd_handle* h) { return h ? h->state : NULL; }
int32_t sd_is_ended(sd_handle* h) { return h ? h->ended : SD_E_ARG; }

int32_t sd_gt_play_song(sd_handle* h, int32_t subtune, int32_t order, int32_t row)
{
    int c;
    if (!h) return SD_E_ARG;
    if (subtune < 0 || subtune >= MAX_SONGS || order < -1 || order >= MAX_SONGLEN || row < 0 || row >= MAX_PATTROWS) return SD_E_RANGE;
    countpatternlengths();
    if (gt_empty(subtune)) return SD_E_STATE;
    h->subtune = subtune;
    for (c = 0; c < MAX_CHN; c++) {
        esend[c] = 0;
        espos[c] = order < 0 ? 0 : (order < songlen[subtune][c] ? order : songlen[subtune][c] - 1);
    }
    if (order < 0) initsong(subtune, PLAY_BEGINNING);
    else initsongpos(subtune, PLAY_POS, row);
    gt_start(h);
    return SD_OK;
}

int32_t sd_gt_play_patterns(sd_handle* h, int32_t subtune, int32_t p0, int32_t p1, int32_t p2, int32_t row)
{
    int c;
    if (!h) return SD_E_ARG;
    if (subtune < 0 || subtune >= MAX_SONGS || p0 < 0 || p0 >= MAX_PATT || p1 < 0 || p1 >= MAX_PATT || p2 < 0 || p2 >= MAX_PATT
        || row < 0 || row >= MAX_PATTROWS) return SD_E_RANGE;
    countpatternlengths();
    if (gt_empty(subtune)) return SD_E_STATE;
    for (c = 0; c < MAX_CHN; c++) { esend[c] = 0; espos[c] = 0; }
    epnum[0] = p0; epnum[1] = p1; epnum[2] = p2;
    h->subtune = subtune;
    initsongpos(subtune, PLAY_PATTERN, row);
    gt_start(h);
    return SD_OK;
}

int32_t sd_set_playing(sd_handle* h, int32_t playing)
{
    if (!h) return SD_E_ARG;
    if (!playing) { stopsong(); return SD_OK; }
    if (!gt_playing() || h->ended) return sd_gt_play_song(h, h->subtune, -1, 0);
    return SD_OK;
}

int32_t sd_select_subtune(sd_handle* h, int32_t subtune)
{
    if (!h) return SD_E_ARG;
    if (subtune < 0 || subtune >= MAX_SONGS) return SD_E_RANGE;
    stopsong();
    h->subtune = subtune;
    gt_reset_counters(h);
    gt_state(h);
    return SD_OK;
}

int32_t sd_gt_jam(sd_handle* h, int32_t voice, int32_t note, int32_t ins)
{
    if (!h) return SD_E_ARG;
    if (voice < 0 || voice >= MAX_CHN || note < FIRSTNOTE || note > LASTNOTE || ins < 0 || ins >= MAX_INSTR) return SD_E_RANGE;
    playtestnote(note, ins, voice);
    return SD_OK;
}

int32_t sd_gt_release(sd_handle* h, int32_t voice)
{
    if (!h) return SD_E_ARG;
    if (voice < 0 || voice >= MAX_CHN) return SD_E_RANGE;
    releasenote(voice);
    return SD_OK;
}

/* Steps playroutine() without audio until every voice has taken its LOOPSONG jump once. */
int32_t sd_gt_pass_ms(sd_handle* h, int32_t subtune)
{
    int wrapped[MAX_CHN] = { 0, 0, 0 }, pending[MAX_CHN];
    int64_t frames = 0, cap, ms;
    int32_t fr;
    int c;
    if (!h) return SD_E_ARG;
    if (subtune < 0 || subtune >= MAX_SONGS) return SD_E_RANGE;
    countpatternlengths();
    if (gt_empty(subtune)) return SD_E_STATE;
    fr = gt_framerate(h);
    cap = (int64_t)fr * (SD_MAX_MS / 1000);
    for (c = 0; c < MAX_CHN; c++) { espos[c] = 0; esend[c] = 0; }
    h->subtune = subtune;
    initsong(subtune, PLAY_BEGINNING);
    playroutine();                                   /* frame 0: song init */
    while (frames < cap && gt_playing()) {
        for (c = 0; c < MAX_CHN; c++)
            pending[c] = chn[c].pattptr == 0x7fffffff && songorder[subtune][c][chn[c].songptr] == LOOPSONG;
        playroutine();
        frames++;
        for (c = 0; c < MAX_CHN; c++) if (pending[c] && chn[c].pattptr != 0x7fffffff) wrapped[c] = 1;
        if (wrapped[0] && wrapped[1] && wrapped[2]) break;
    }
    stopsong();
    playroutine();
    gt_reset_counters(h);
    ms = frames * 1000 / fr;
    return (int32_t)(ms > SD_MAX_MS ? SD_MAX_MS : ms);
}

int32_t sd_get_info(sd_handle* h, int32_t key)
{
    if (!h) return SD_CTL_INVALID;
    switch (key) {
    case SD_INFO_SUBTUNES: return gt_subtune_count();
    case SD_INFO_START_SUBTUNE: return 0;
    case SD_INFO_SUBTUNE: return h->subtune;
    case SD_INFO_SIDS: return 1;
    case SD_INFO_LOAD_ADDR: case SD_INFO_INIT_ADDR: case SD_INFO_PLAY_ADDR: case SD_INFO_MODEL2: case SD_INFO_MODEL3:
    case SD_INFO_SID2_ADDR: case SD_INFO_SID3_ADDR: case SD_INFO_COMPAT: case SD_INFO_SPEED: return 0;
    case SD_INFO_CLOCK: case SD_INFO_EFF_CLOCK: return h->clock;
    case SD_INFO_MODEL1: case SD_INFO_EFF_MODEL: return h->model;
    case SD_INFO_POSITION_MS: return (int32_t)(h->pos * 1000 / h->rate);
    default: return SD_CTL_INVALID;
    }
}

int32_t sd_get_string(sd_handle* h, int32_t key)
{
    if (key == SD_STR_EXTENSIONS) return sd_io_str("sng");
    if (key == SD_STR_VERSION) return sd_io_str(GT_VERSION);
    if (!h) return SD_E_ARG;
    switch (key) {
    case SD_STR_TITLE: return sd_io_latin1(songname, MAX_STR);
    case SD_STR_AUTHOR: return sd_io_latin1(authorname, MAX_STR);
    case SD_STR_RELEASED: return sd_io_latin1(copyrightname, MAX_STR);
    case SD_STR_FORMAT: return sd_io_str(h->ident);
    case SD_STR_ERROR: return sd_io_str(sd_error_get());
    case SD_STR_MD5: case SD_STR_COMMENT: return SD_E_UNSUPPORTED;
    default: return SD_E_ARG;
    }
}

int32_t sd_set_ctl(sd_handle* h, int32_t ctl, int32_t value)
{
    if (!h) return SD_E_ARG;
    switch (ctl) {
    case SD_CTL_MODEL:
        if (value < 1 || value > 2) return SD_E_RANGE;
        h->model = value; sidmodel = value == 2;
        sd_rf_set_model(h->rf, value == 2);
        return SD_OK;
    case SD_CTL_CLOCK:
        if (value < 1 || value > 2) return SD_E_RANGE;
        h->clock = value; ntsc = value == 2; h->frame_acc = 0;
        sd_rf_set_clock(h->rf, gt_clock_hz(h));
        return SD_OK;
    case SD_CTL_FILTER:
        if (value < 0 || value > 1) return SD_E_RANGE;
        h->filter = value;
        gt_write_reg(h, 0x17, h->regs[0x17]);
        return SD_OK;
    case SD_CTL_CURVE_6581: case SD_CTL_RANGE_6581: case SD_CTL_CURVE_8580:
        if (value < 0 || value > 1000) return SD_E_RANGE;
        if (ctl == SD_CTL_CURVE_6581) h->curve6581 = value;
        else if (ctl == SD_CTL_RANGE_6581) h->range6581 = value;
        else h->curve8580 = value;
        sd_rf_set_curves(h->rf, h->curve6581, h->range6581, h->curve8580);
        return SD_OK;
    case SD_CTL_LENGTH_MS:
        if (value < 0 || value > SD_MAX_MS) return SD_E_RANGE;
        h->length_ms = value;
        h->end_frame = (int64_t)value * h->rate / 1000;
        gt_reset_counters(h);
        return SD_OK;
    case SD_CTL_GT_MULTIPLIER:
        if (value < 0 || value > 16) return SD_E_RANGE;
        multiplier = (unsigned)value; h->frame_acc = 0;
        return SD_OK;
    case SD_CTL_GT_ADPARAM:
        if (value < 0 || value > 0xffff) return SD_E_RANGE;
        adparam = (unsigned)value;
        return SD_OK;
    case SD_CTL_GT_FINEVIB: case SD_CTL_GT_OPT_PULSE: case SD_CTL_GT_OPT_REALTIME:
        if (value < 0 || value > 1) return SD_E_RANGE;
        if (ctl == SD_CTL_GT_FINEVIB) finevibrato = (unsigned)value;
        else if (ctl == SD_CTL_GT_OPT_PULSE) optimizepulse = (unsigned)value;
        else optimizerealtime = (unsigned)value;
        return SD_OK;
    default: return SD_E_UNSUPPORTED;
    }
}

int32_t sd_get_ctl(sd_handle* h, int32_t ctl)
{
    if (!h) return SD_CTL_INVALID;
    switch (ctl) {
    case SD_CTL_MODEL: return h->model;
    case SD_CTL_CLOCK: return h->clock;
    case SD_CTL_FILTER: return h->filter;
    case SD_CTL_CURVE_6581: return h->curve6581;
    case SD_CTL_RANGE_6581: return h->range6581;
    case SD_CTL_CURVE_8580: return h->curve8580;
    case SD_CTL_LENGTH_MS: return h->length_ms;
    case SD_CTL_GT_MULTIPLIER: return (int32_t)multiplier;
    case SD_CTL_GT_ADPARAM: return (int32_t)adparam;
    case SD_CTL_GT_FINEVIB: return (int32_t)finevibrato;
    case SD_CTL_GT_OPT_PULSE: return (int32_t)optimizepulse;
    case SD_CTL_GT_OPT_REALTIME: return (int32_t)optimizerealtime;
    default: return SD_CTL_INVALID;
    }
}

int32_t sd_set_voice_mute(sd_handle* h, int32_t sid, int32_t voice, int32_t mute)
{
    if (!h) return SD_E_ARG;
    if (sid != 0 || voice < 0 || voice > 2) return SD_E_RANGE;
    h->mute[voice] = mute ? 1 : 0;
    gt_write_reg(h, 4 + 7 * voice, h->regs[4 + 7 * voice]);
    return SD_OK;
}

int32_t sd_gt_load(sd_handle* h, const uint8_t* data, int32_t len)
{
    int32_t rc;
    if (!h) return SD_E_ARG;
    stopsong();
    rc = gt_load_bytes(data, len, h->ident);
    gt_reset_play();
    gt_reset_counters(h);
    if (rc == SD_OK) h->subtune = 0;
    gt_state(h);
    return rc;
}

int32_t sd_gt_save(sd_handle* h)
{
    const uint8_t* data;
    int32_t len = 0;
    if (!h) return SD_E_ARG;
    sd_vfs_remove("song.sng");
    strcpy(songfilename, "song.sng");
    if (!savesong()) return SD_E_INTERNAL;
    data = sd_vfs_get("song.sng", &len);
    if (!data) return SD_E_INTERNAL;
    len = sd_io_set(data, len);
    sd_vfs_remove("song.sng");
    return len;
}

int32_t sd_gt_set_cell(sd_handle* h, int32_t pat, int32_t row, int32_t note, int32_t ins, int32_t cmd, int32_t data)
{
    if (!h) return SD_E_ARG;
    if (pat < 0 || pat >= MAX_PATT || row < 0 || row >= pattlen[pat] || note < FIRSTNOTE || note > KEYON
        || ins < 0 || ins >= MAX_INSTR || cmd < 0 || cmd > 15 || data < 0 || data > 255) return SD_E_RANGE;
    pattern[pat][row * 4] = (unsigned char)note;
    pattern[pat][row * 4 + 1] = (unsigned char)ins;
    pattern[pat][row * 4 + 2] = (unsigned char)cmd;
    pattern[pat][row * 4 + 3] = (unsigned char)data;
    return SD_OK;
}

int32_t sd_gt_set_order(sd_handle* h, int32_t subtune, int32_t voice, const uint8_t* list, int32_t len, int32_t restart)
{
    int32_t i;
    if (!h || (len > 0 && !list)) return SD_E_ARG;
    if (subtune < 0 || subtune >= MAX_SONGS || voice < 0 || voice >= MAX_CHN || len < 0 || len > MAX_SONGLEN) return SD_E_RANGE;
    if (len == 0 ? restart != 0 : (restart < 0 || restart >= len)) return SD_E_RANGE;
    for (i = 0; i < len; i++) if (list[i] == LOOPSONG) return SD_E_ARG;
    memset(songorder[subtune][voice], 0, MAX_SONGLEN + 2);
    if (len) memcpy(songorder[subtune][voice], list, (size_t)len);
    songorder[subtune][voice][len] = LOOPSONG;
    songorder[subtune][voice][len + 1] = (unsigned char)restart;
    countpatternlengths();
    return SD_OK;
}

int32_t sd_gt_set_instr(sd_handle* h, int32_t slot, const uint8_t* rec, int32_t len)
{
    if (!h || !rec) return SD_E_ARG;
    if (slot < 1 || slot >= MAX_INSTR) return SD_E_RANGE;
    if (len != 25) return SD_E_ARG;
    instr[slot].ad = rec[0]; instr[slot].sr = rec[1];
    instr[slot].ptr[WTBL] = rec[2]; instr[slot].ptr[PTBL] = rec[3]; instr[slot].ptr[FTBL] = rec[4]; instr[slot].ptr[STBL] = rec[5];
    instr[slot].vibdelay = rec[6]; instr[slot].gatetimer = rec[7]; instr[slot].firstwave = rec[8];
    memcpy(instr[slot].name, rec + 9, MAX_INSTRNAMELEN);
    return SD_OK;
}

int32_t sd_gt_set_table(sd_handle* h, int32_t table, int32_t index, int32_t left, int32_t right)
{
    if (!h) return SD_E_ARG;
    if (table < 0 || table >= MAX_TABLES || index < 0 || index >= MAX_TABLELEN || left < 0 || left > 255 || right < 0 || right > 255) return SD_E_RANGE;
    ltable[table][index] = (unsigned char)left;
    rtable[table][index] = (unsigned char)right;
    return SD_OK;
}
```

**3.17 `tools/sid-wasm/glue/goatexport_glue.c`:**

```c
/* SPDX-License-Identifier: GPL-2.0-only */
/* goatexport_glue.c - goatexport.wasm (licence decision L1): handle, load, controls, strings and sd_gt_export
 * over relocator() (greloc.c with -DGT2RELOC). greloc.c and src/asm/*.c are compiled with -Dexit=sd_gt_exit;
 * sd_gt_exit longjmps back into sd_gt_export (-sSUPPORT_LONGJMP=wasm). With SD_GT_SJLJ=0 it calls exit(),
 * which reaches proc_exit and the JS shim's SdError(EXIT). */
#include <setjmp.h>
#include "goattrk2.h"
#include "sd_abi.h"
#include "sd_common.h"
#include "sd_vfs.h"
#include "goat_check.h"
#include "sd_players.h"

#ifndef SD_GT_SJLJ
#define SD_GT_SJLJ 1
#endif
#define GX_VERSION "GoatTracker 2.77 relocator"

extern char packedsongname[MAX_PATHNAME];
extern FILE *STDOUT, *STDERR;

struct sd_handle { int32_t model; int32_t clock; int32_t loaded; char ident[5]; };

static sd_handle* g_live = NULL;
static volatile int g_exited = 0;
static volatile int g_exit_code = 0;
#if SD_GT_SJLJ
static jmp_buf g_jmp;
static volatile int g_jmp_armed = 0;
#endif

_Noreturn void sd_gt_exit(int code)
{
    g_exited = 1;
    g_exit_code = code;
#if SD_GT_SJLJ
    if (g_jmp_armed) longjmp(g_jmp, 1);
#endif
    exit(code);
}

int32_t sd_engine_id(void) { return SD_ENGINE_GOATEXPORT; }

sd_handle* sd_create(int32_t rate)
{
    sd_handle* h;
    if (rate < SD_MIN_RATE || rate > SD_MAX_RATE || g_live) return NULL;
    h = (sd_handle*)calloc(1, sizeof *h);
    if (!h) return NULL;
    h->model = 1; h->clock = 1;
    multiplier = 1; adparam = 0x0f00; finevibrato = 1; optimizepulse = 1; optimizerealtime = 1; sidmodel = 0; ntsc = 0;
    clearsong(1, 1, 1, 1, 1);
    memcpy(h->ident, "GTS5", 5);
    g_live = h;
    return h;
}

void sd_destroy(sd_handle* h)
{
    if (!h) return;
    if (h == g_live) g_live = NULL;
    sd_vfs_clear();
    free(h);
}

int32_t sd_gt_load(sd_handle* h, const uint8_t* data, int32_t len)
{
    int32_t rc;
    if (!h) return SD_E_ARG;
    rc = gt_load_bytes(data, len, h->ident);
    if (rc == SD_OK) h->loaded = 1;
    return rc;
}

int32_t sd_gt_export(sd_handle* h, int32_t format, int32_t player_addr, int32_t zero_page, int32_t options)
{
    const uint8_t* out;
    int32_t len = 0, rc;
    char* errbuf = NULL;
    size_t errlen = 0;
    if (!h) return SD_E_ARG;
    if (format != SD_GT_FORMAT_SID && format != SD_GT_FORMAT_PRG) return SD_E_RANGE;
    if (player_addr < 0 || player_addr > 0xff00 || (player_addr & 0xff)) return SD_E_RANGE;
    if (zero_page < 0x02 || zero_page > 0xfe) return SD_E_RANGE;
    if (options & ~0x3f8) return SD_E_RANGE;
    if (!h->loaded) return SD_E_STATE;
    fileformat = format == SD_GT_FORMAT_PRG ? FORMAT_PRG : FORMAT_SID;
    playeradr = player_addr;
    zeropageadr = zero_page;
    playerversion = (unsigned)options;
    sidmodel = h->model == 2;
    ntsc = h->clock == 2;
    strcpy(loadedsongfilename, "song.sng");
    strcpy(packedsongname, format == SD_GT_FORMAT_PRG ? "song.prg" : "song.sid");
    sd_vfs_remove(packedsongname);
    if (sd_vfs_put("player.s", sd_player_s, (int32_t)sd_player_s_len) != SD_OK
        || sd_vfs_put("altplayer.s", sd_altplayer_s, (int32_t)sd_altplayer_s_len) != SD_OK) return SD_E_NOMEM;
    STDERR = open_memstream(&errbuf, &errlen);
    if (!STDERR) return SD_E_NOMEM;
    STDOUT = stdout;
    g_exited = 0;
    g_exit_code = 0;
#if SD_GT_SJLJ
    if (setjmp(g_jmp) == 0) {
        g_jmp_armed = 1;
        relocator();
    }
    g_jmp_armed = 0;
#else
    relocator();
#endif
    fclose(STDERR);
    STDERR = NULL;
    out = sd_vfs_get(packedsongname, &len);
    if (g_exited || !out || len <= 0) {
        char msg[512];
        if (errbuf && errlen) snprintf(msg, sizeof msg, "%.*s", (int)(errlen < 500 ? errlen : 500), errbuf);
        else if (g_exited) snprintf(msg, sizeof msg, "relocator exit %d", g_exit_code);
        else snprintf(msg, sizeof msg, "relocator wrote no output");
        free(errbuf);
        sd_error_set(msg);
        sd_vfs_remove(packedsongname);
        return SD_E_EXPORT;
    }
    free(errbuf);
    rc = sd_io_set(out, len);
    sd_vfs_remove(packedsongname);
    if (rc >= 0) sd_error_set("");
    return rc;
}

int32_t sd_get_info(sd_handle* h, int32_t key)
{
    if (!h || !h->loaded) return SD_CTL_INVALID;
    switch (key) {
    case SD_INFO_SUBTUNES: return gt_subtune_count();
    case SD_INFO_SIDS: return 1;
    case SD_INFO_CLOCK: return h->clock;
    case SD_INFO_MODEL1: return h->model;
    default: return SD_CTL_INVALID;
    }
}

int32_t sd_get_string(sd_handle* h, int32_t key)
{
    if (key == SD_STR_EXTENSIONS) return sd_io_str("sng");
    if (key == SD_STR_VERSION) return sd_io_str(GX_VERSION);
    if (!h) return SD_E_ARG;
    switch (key) {
    case SD_STR_ERROR: return sd_io_str(sd_error_get());
    case SD_STR_MD5: case SD_STR_COMMENT: return SD_E_UNSUPPORTED;
    case SD_STR_TITLE: case SD_STR_AUTHOR: case SD_STR_RELEASED: case SD_STR_FORMAT:
        if (!h->loaded) return SD_E_STATE;
        if (key == SD_STR_TITLE) return sd_io_latin1(songname, MAX_STR);
        if (key == SD_STR_AUTHOR) return sd_io_latin1(authorname, MAX_STR);
        if (key == SD_STR_RELEASED) return sd_io_latin1(copyrightname, MAX_STR);
        return sd_io_str(h->ident);
    default: return SD_E_ARG;
    }
}

int32_t sd_set_ctl(sd_handle* h, int32_t ctl, int32_t value)
{
    if (!h) return SD_E_ARG;
    switch (ctl) {
    case SD_CTL_MODEL: case SD_CTL_CLOCK:
        if (value < 1 || value > 2) return SD_E_RANGE;
        if (ctl == SD_CTL_MODEL) h->model = value; else h->clock = value;
        return SD_OK;
    case SD_CTL_GT_MULTIPLIER:
        if (value < 0 || value > 16) return SD_E_RANGE;
        multiplier = (unsigned)value;
        return SD_OK;
    case SD_CTL_GT_ADPARAM:
        if (value < 0 || value > 0xffff) return SD_E_RANGE;
        adparam = (unsigned)value;
        return SD_OK;
    case SD_CTL_GT_FINEVIB: case SD_CTL_GT_OPT_PULSE: case SD_CTL_GT_OPT_REALTIME:
        if (value < 0 || value > 1) return SD_E_RANGE;
        if (ctl == SD_CTL_GT_FINEVIB) finevibrato = (unsigned)value;
        else if (ctl == SD_CTL_GT_OPT_PULSE) optimizepulse = (unsigned)value;
        else optimizerealtime = (unsigned)value;
        return SD_OK;
    default: return SD_E_UNSUPPORTED;
    }
}

int32_t sd_get_ctl(sd_handle* h, int32_t ctl)
{
    if (!h) return SD_CTL_INVALID;
    switch (ctl) {
    case SD_CTL_MODEL: return h->model;
    case SD_CTL_CLOCK: return h->clock;
    case SD_CTL_GT_MULTIPLIER: return (int32_t)multiplier;
    case SD_CTL_GT_ADPARAM: return (int32_t)adparam;
    case SD_CTL_GT_FINEVIB: return (int32_t)finevibrato;
    case SD_CTL_GT_OPT_PULSE: return (int32_t)optimizepulse;
    case SD_CTL_GT_OPT_REALTIME: return (int32_t)optimizerealtime;
    default: return SD_CTL_INVALID;
    }
}
```

**3.18 `tools/sid-wasm/glue/sidplay_glue.cpp`:**

```cpp
// SPDX-License-Identifier: GPL-2.0-or-later
// sidplay_glue.cpp - sidplay.wasm: the common and sd_sp_* ABI over libsidplayfp 3.1.2 with the reSIDfp builder.
// C++ exceptions never cross the ABI: every export catches (...).
#include <new>
#include <cstring>
#include <cstdio>
#include <string>
#include <vector>
#include "sidplayfp/sidplayfp.h"
#include "sidplayfp/SidTune.h"
#include "sidplayfp/SidTuneInfo.h"
#include "sidplayfp/SidConfig.h"
#include "sidplayfp/SidInfo.h"
#include "builders/residfp-builder/residfp.h"
#include "sidtune/SidTuneBase.h"
#include "sd_abi.h"
#include "sd_common.h"
#include "sd_vfs.h"

#define SP_CYCLES 3000                     // events per sidplayfp::play() call
#define SP_FIFO (SD_MAX_FRAMES + 4096)     // stereo frames
#define SP_MIX 4096
#define SP_IDLE_LIMIT 10000                // play() calls without samples before the song counts as over
#define SP_EXTENSIONS "sid,psid,rsid,mus,str,prg,p00"
#define SP_VERSION "libsidplayfp 3.1.2, libresidfp 1.3.0"

struct sd_handle {
    int32_t rate;
    sidplayfp* engine;
    ReSIDfpBuilder* builder;
    SidTune* tune;
    bool loaded, playing, ended, is_psid, has_kernal, has_basic;
    int32_t subtune;
    int64_t pos, end_frame;
    int32_t model, clock, filter, curve6581, range6581, curve8580, digi, length_ms;
    int32_t mute[SD_MAX_SIDS][3];
    uint8_t kernal[8192];
    uint8_t basic[8192];
    float out[SD_MAX_FRAMES * 2];
    uint8_t regs[SD_MAX_SIDS * SD_REG_BYTES];
    short fifo[SP_FIFO * 2];
    int32_t fifo_len;
    short mix[SP_MIX * 2];
};

static void sp_fill_config(sd_handle* h, SidConfig& cfg)
{
    cfg.frequency = (uint_least32_t)h->rate;
    cfg.samplingMethod = SD_SAMPLING_RESAMPLE ? SidConfig::RESAMPLE_INTERPOLATE : SidConfig::INTERPOLATE;
    cfg.powerOnDelay = 0;
    cfg.sidEmulation = h->builder;
    cfg.defaultC64Model = h->clock == 2 ? SidConfig::NTSC : SidConfig::PAL;
    cfg.forceC64Model = h->clock != 0;
    cfg.defaultSidModel = h->model == 2 ? SidConfig::MOS8580 : SidConfig::MOS6581;
    cfg.forceSidModel = h->model != 0;
    cfg.digiBoost = h->digi != 0;
}

static void sp_apply_curves(sd_handle* h)
{
    h->builder->filter6581Curve(h->curve6581 / 1000.0);
    h->builder->filter6581Range(h->range6581 / 1000.0);
    h->builder->filter8580Curve(h->curve8580 / 1000.0);
}

static void sp_after_start(sd_handle* h)
{
    unsigned int n = h->engine->installedSIDs();
    h->engine->initMixer(true);
    for (unsigned int s = 0; s < n && s < SD_MAX_SIDS; s++) {
        h->engine->filter(s, h->filter != 0);
        for (unsigned int v = 0; v < 3; v++) h->engine->mute(s, v, h->mute[s][v] != 0);   // true mutes (sidemu::voice)
    }
    h->fifo_len = 0;
    h->pos = 0;
    h->ended = false;
    memset(h->regs, 0, sizeof h->regs);
}

static int32_t sp_restart(sd_handle* h)
{
    h->tune->selectSong((unsigned int)h->subtune + 1);
    if (!h->engine->load(h->tune)) { sd_error_set(h->engine->error()); return SD_E_FORMAT; }
    sp_after_start(h);
    return SD_OK;
}

static int32_t sp_reconfigure(sd_handle* h)
{
    SidConfig cfg;
    sp_fill_config(h, cfg);
    if (!h->engine->config(cfg)) { sd_error_set(h->engine->error()); return SD_E_INTERNAL; }
    return h->loaded ? sp_restart(h) : SD_OK;
}

static void sp_unload(sd_handle* h)
{
    if (h->engine) h->engine->load(nullptr);
    delete h->tune;
    h->tune = nullptr;
    h->loaded = false;
    h->playing = false;
}

static void sp_free(sd_handle* h)
{
    sp_unload(h);
    delete h->engine;
    delete h->builder;
    delete h;
}

static void sp_loader(const char* fileName, std::vector<uint8_t>& buffer)
{
    int32_t len = 0;
    const uint8_t* data = sd_vfs_get(fileName, &len);
    if (!data || len <= 0) throw libsidplayfp::loadError("SID file not found");
    buffer.assign(data, data + len);
}

// lowercase base name; tune.sid when empty; .sid appended when there is no dot (SidTuneBase::createNewFileName needs one)
static void sp_name(const char* name, char* out, size_t cap)
{
    const char* b = name ? name : "";
    for (const char* p = b; *p; p++) if (*p == '/' || *p == '\\') b = p + 1;
    size_t n = strlen(b);
    const char* dot = strrchr(b, '.');
    if (n == 0) snprintf(out, cap, "tune.sid");
    else if (n + (dot ? 0 : 4) >= cap) snprintf(out, cap, "tune%s", dot && strlen(dot) + 5 < cap ? dot : ".sid");
    else snprintf(out, cap, dot ? "%s" : "%s.sid", b);
    for (char* p = out; *p; p++) if (*p >= 'A' && *p <= 'Z') *p = (char)(*p - 'A' + 'a');
}

static void sp_companion(const char* fname, char* out, size_t cap)
{
    const char* dot = strrchr(fname, '.');
    int stem = dot ? (int)(dot - fname) : (int)strlen(fname);
    snprintf(out, cap, "%.*s.str", stem, fname);
}

static int32_t sp_fill(sd_handle* h, int32_t want)
{
    int idle = 0;
    while (h->fifo_len < want) {
        int n = h->engine->play(SP_CYCLES);
        if (n < 0) break;                                    // CPU halt or no tune: the song is over
        if (n == 0) { if (++idle > SP_IDLE_LIMIT) break; continue; }
        idle = 0;
        if (n > SP_MIX) n = SP_MIX;
        unsigned int m = h->engine->mix(h->mix, (unsigned int)n);
        int32_t fr = (int32_t)(m / 2);
        if (fr > SP_FIFO - h->fifo_len) fr = SP_FIFO - h->fifo_len;
        memcpy(h->fifo + h->fifo_len * 2, h->mix, sizeof(short) * 2 * (size_t)fr);
        h->fifo_len += fr;
    }
    return h->fifo_len < want ? h->fifo_len : want;
}

static void sp_regs(sd_handle* h)
{
    unsigned int n = h->engine->installedSIDs();
    for (unsigned int s = 0; s < SD_MAX_SIDS; s++) {
        uint8_t* r = h->regs + s * SD_REG_BYTES;
        uint8_t tmp[32];
        if (s < n && h->engine->getSidStatus(s, tmp)) memcpy(r, tmp, 32);
        else memset(r, 0, 32);
        memset(r + 0x19, 0, SD_REG_BYTES - 0x19);
    }
}

extern "C" int32_t sd_engine_id(void) { return SD_ENGINE_SIDPLAY; }

extern "C" sd_handle* sd_create(int32_t rate)
{
    if (rate < SD_MIN_RATE || rate > SD_MAX_RATE) return nullptr;
    sd_handle* h = nullptr;
    try {
        h = new (std::nothrow) sd_handle();
        if (!h) return nullptr;
        h->rate = rate;
        h->filter = 1; h->curve6581 = 500; h->range6581 = 500; h->curve8580 = 500;
        h->engine = new sidplayfp();
        h->builder = new ReSIDfpBuilder("AuraGo");
        h->builder->combinedWaveformsStrength(SidConfig::AVERAGE);
        sp_apply_curves(h);
        SidConfig cfg;
        sp_fill_config(h, cfg);
        if (!h->engine->config(cfg)) { sp_free(h); return nullptr; }
        return h;
    } catch (...) {
        if (h) sp_free(h);
        return nullptr;
    }
}

extern "C" void sd_destroy(sd_handle* h)
{
    if (!h) return;
    try { sp_free(h); } catch (...) {}
}

extern "C" int32_t sd_sp_set_roms(sd_handle* h, const uint8_t* kernal, int32_t kernal_len, const uint8_t* basic, int32_t basic_len)
{
    if (!h) return SD_E_ARG;
    if ((kernal_len != 0 && kernal_len != 8192) || (basic_len != 0 && basic_len != 8192)) return SD_E_ARG;
    if ((kernal_len && !kernal) || (basic_len && !basic)) return SD_E_ARG;
    h->has_kernal = kernal_len == 8192;
    if (h->has_kernal) memcpy(h->kernal, kernal, 8192);
    h->has_basic = basic_len == 8192;
    if (h->has_basic) memcpy(h->basic, basic, 8192);
    return SD_OK;
}

extern "C" int32_t sd_sp_load(sd_handle* h, const uint8_t* data, int32_t len, const uint8_t* companion, int32_t companion_len, const char* name)
{
    if (!h || !data || len <= 0 || companion_len < 0 || (companion_len > 0 && !companion)) return SD_E_ARG;
    if (len > SD_IO_BYTES || companion_len > SD_IO_BYTES) return SD_E_RANGE;
    try {
        char fname[SD_VFS_MAX_NAME], cname[SD_VFS_MAX_NAME];
        sp_unload(h);
        sp_name(name, fname, sizeof fname);
        sd_vfs_clear();
        if (sd_vfs_put(fname, data, len) != SD_OK) return SD_E_NOMEM;
        if (companion_len > 0) {
            sp_companion(fname, cname, sizeof cname);
            if (sd_vfs_put(cname, companion, companion_len) != SD_OK) { sd_vfs_clear(); return SD_E_NOMEM; }
        }
        SidTune* tune = new SidTune(sp_loader, fname, nullptr, true);
        sd_vfs_clear();
        if (!tune->getStatus()) {
            sd_error_set(tune->statusString());
            delete tune;
            return SD_E_FORMAT;
        }
        h->tune = tune;
        h->is_psid = len >= 4 && (memcmp(data, "PSID", 4) == 0 || memcmp(data, "RSID", 4) == 0);
        h->engine->setRoms(h->has_kernal ? h->kernal : nullptr, h->has_basic ? h->basic : nullptr, nullptr);
        const SidTuneInfo* info = tune->getInfo();
        h->subtune = info && info->startSong() > 0 ? (int32_t)info->startSong() - 1 : 0;
        h->loaded = true;
        if (sp_restart(h) != SD_OK) { sp_unload(h); return SD_E_FORMAT; }
        h->playing = false;
        sd_error_set("");
        return SD_OK;
    } catch (...) {
        sd_vfs_clear();
        return SD_E_INTERNAL;
    }
}

extern "C" int32_t sd_render(sd_handle* h, int32_t frames)
{
    if (!h || frames < 1 || frames > SD_MAX_FRAMES) return SD_E_ARG;
    try {
        if (!h->loaded || !h->playing || h->ended) {
            memset(h->out, 0, sizeof(float) * 2 * (size_t)frames);
            if (h->loaded) sp_regs(h);
            return h->ended ? 0 : frames;
        }
        int32_t want = frames;
        if (h->end_frame > 0) {
            int64_t left = h->end_frame - h->pos;
            if (left < want) want = left < 0 ? 0 : (int32_t)left;
        }
        int32_t got = sp_fill(h, want);
        for (int32_t i = 0; i < got * 2; i++) h->out[i] = h->fifo[i] / 32768.0f;
        if (got < frames) memset(h->out + got * 2, 0, sizeof(float) * 2 * (size_t)(frames - got));
        memmove(h->fifo, h->fifo + got * 2, sizeof(short) * 2 * (size_t)(h->fifo_len - got));
        h->fifo_len -= got;
        h->pos += got;
        if ((h->end_frame > 0 && h->pos >= h->end_frame) || got < want) h->ended = true;
        sp_regs(h);
        return got;
    } catch (...) {
        return SD_E_INTERNAL;
    }
}

extern "C" float* sd_out_ptr(sd_handle* h) { return h ? h->out : nullptr; }
extern "C" uint8_t* sd_regs_ptr(sd_handle* h) { return h ? h->regs : nullptr; }
extern "C" int32_t sd_is_ended(sd_handle* h) { return h ? (h->ended ? 1 : 0) : SD_E_ARG; }

extern "C" int32_t sd_set_playing(sd_handle* h, int32_t playing)
{
    if (!h) return SD_E_ARG;
    try {
        if (!playing) { h->playing = false; return SD_OK; }
        if (!h->loaded) return SD_E_STATE;
        if (h->ended) { int32_t rc = sp_restart(h); if (rc != SD_OK) return rc; }
        h->playing = true;
        return SD_OK;
    } catch (...) { return SD_E_INTERNAL; }
}

extern "C" int32_t sd_select_subtune(sd_handle* h, int32_t subtune)
{
    if (!h) return SD_E_ARG;
    try {
        if (!h->loaded) return SD_E_STATE;
        if (subtune < 0 || subtune >= (int32_t)h->tune->getInfo()->songs()) return SD_E_RANGE;
        h->subtune = subtune;
        return sp_restart(h);
    } catch (...) { return SD_E_INTERNAL; }
}

extern "C" int32_t sd_get_info(sd_handle* h, int32_t key)
{
    if (!h || !h->loaded) return SD_CTL_INVALID;
    try {
        const SidTuneInfo* ti = h->tune->getInfo();
        if (!ti) return SD_CTL_INVALID;
        switch (key) {
        case SD_INFO_SUBTUNES: return (int32_t)ti->songs();
        case SD_INFO_START_SUBTUNE: return ti->startSong() > 0 ? (int32_t)ti->startSong() - 1 : 0;
        case SD_INFO_SUBTUNE: return h->subtune;
        case SD_INFO_SIDS: return ti->sidChips();
        case SD_INFO_LOAD_ADDR: return ti->loadAddr();
        case SD_INFO_INIT_ADDR: return ti->initAddr();
        case SD_INFO_PLAY_ADDR: return ti->playAddr();
        case SD_INFO_CLOCK: return (int32_t)ti->clockSpeed();
        case SD_INFO_MODEL1: return (int32_t)ti->sidModel(0);
        case SD_INFO_MODEL2: return (int32_t)ti->sidModel(1);
        case SD_INFO_MODEL3: return (int32_t)ti->sidModel(2);
        case SD_INFO_SID2_ADDR: return ti->sidChipBase(1);
        case SD_INFO_SID3_ADDR: return ti->sidChipBase(2);
        case SD_INFO_COMPAT: return (int32_t)ti->compatibility();
        case SD_INFO_SPEED: return ti->songSpeed();
        case SD_INFO_POSITION_MS: return (int32_t)(h->pos * 1000 / h->rate);
        case SD_INFO_EFF_CLOCK: return h->clock ? h->clock : (ti->clockSpeed() == SidTuneInfo::CLOCK_NTSC ? 2 : 1);
        case SD_INFO_EFF_MODEL: return h->engine->info().sidModel(0) == SidTuneInfo::SIDMODEL_8580 ? 2 : 1;
        default: return SD_CTL_INVALID;
        }
    } catch (...) { return SD_CTL_INVALID; }
}

extern "C" int32_t sd_get_string(sd_handle* h, int32_t key)
{
    try {
        if (key == SD_STR_EXTENSIONS) return sd_io_str(SP_EXTENSIONS);
        if (key == SD_STR_VERSION) return sd_io_str(SP_VERSION);
        if (!h || key < SD_STR_TITLE || key > SD_STR_VERSION) return SD_E_ARG;
        if (key == SD_STR_ERROR) return sd_io_str(sd_error_get());
        if (!h->loaded) return SD_E_STATE;
        const SidTuneInfo* ti = h->tune->getInfo();
        switch (key) {
        case SD_STR_TITLE: case SD_STR_AUTHOR: case SD_STR_RELEASED: {
            unsigned int i = (unsigned int)(key - SD_STR_TITLE);
            return sd_io_latin1(i < ti->numberOfInfoStrings() ? ti->infoString(i) : "", SD_IO_BYTES);
        }
        case SD_STR_FORMAT: return sd_io_str(ti->formatString());
        case SD_STR_MD5: {
            if (!h->is_psid) return SD_E_UNSUPPORTED;
            char md5[SidTune::MD5_LENGTH + 1];
            const char* m = h->tune->createMD5New(md5);
            return m ? sd_io_str(m) : SD_E_INTERNAL;
        }
        case SD_STR_COMMENT: {
            std::string all;
            for (unsigned int i = 0; i < ti->numberOfCommentStrings(); i++) { if (i) all += '\n'; all += ti->commentString(i); }
            return sd_io_latin1(all.c_str(), SD_IO_BYTES);
        }
        default: return SD_E_ARG;
        }
    } catch (...) { return SD_E_INTERNAL; }
}

extern "C" int32_t sd_set_ctl(sd_handle* h, int32_t ctl, int32_t value)
{
    if (!h) return SD_E_ARG;
    try {
        switch (ctl) {
        case SD_CTL_MODEL: case SD_CTL_CLOCK: {
            if (value < 0 || value > 2) return SD_E_RANGE;
            int32_t* slot = ctl == SD_CTL_MODEL ? &h->model : &h->clock;
            if (*slot == value) return SD_OK;
            *slot = value;
            return sp_reconfigure(h);
        }
        case SD_CTL_DIGI_BOOST:
            if (value < 0 || value > 1) return SD_E_RANGE;
            if (h->digi == value) return SD_OK;
            h->digi = value;
            return sp_reconfigure(h);
        case SD_CTL_FILTER:
            if (value < 0 || value > 1) return SD_E_RANGE;
            h->filter = value;
            if (h->loaded)
                for (unsigned int s = 0; s < h->engine->installedSIDs() && s < SD_MAX_SIDS; s++) h->engine->filter(s, value != 0);
            return SD_OK;
        case SD_CTL_CURVE_6581: case SD_CTL_RANGE_6581: case SD_CTL_CURVE_8580:
            if (value < 0 || value > 1000) return SD_E_RANGE;
            if (ctl == SD_CTL_CURVE_6581) h->curve6581 = value;
            else if (ctl == SD_CTL_RANGE_6581) h->range6581 = value;
            else h->curve8580 = value;
            sp_apply_curves(h);
            return SD_OK;
        case SD_CTL_LENGTH_MS:
            if (value < 0 || value > SD_MAX_MS) return SD_E_RANGE;
            h->length_ms = value;
            h->end_frame = (int64_t)value * h->rate / 1000;
            h->pos = 0;
            h->ended = false;
            return SD_OK;
        default: return SD_E_UNSUPPORTED;
        }
    } catch (...) { return SD_E_INTERNAL; }
}

extern "C" int32_t sd_get_ctl(sd_handle* h, int32_t ctl)
{
    if (!h) return SD_CTL_INVALID;
    switch (ctl) {
    case SD_CTL_MODEL: return h->model;
    case SD_CTL_CLOCK: return h->clock;
    case SD_CTL_FILTER: return h->filter;
    case SD_CTL_CURVE_6581: return h->curve6581;
    case SD_CTL_RANGE_6581: return h->range6581;
    case SD_CTL_CURVE_8580: return h->curve8580;
    case SD_CTL_DIGI_BOOST: return h->digi;
    case SD_CTL_LENGTH_MS: return h->length_ms;
    default: return SD_CTL_INVALID;
    }
}

extern "C" int32_t sd_set_voice_mute(sd_handle* h, int32_t sid, int32_t voice, int32_t mute)
{
    if (!h) return SD_E_ARG;
    if (sid < 0 || sid >= SD_MAX_SIDS || voice < 0 || voice > 2) return SD_E_RANGE;
    try {
        h->mute[sid][voice] = mute ? 1 : 0;
        if (h->loaded && (unsigned int)sid < h->engine->installedSIDs()) h->engine->mute((unsigned int)sid, (unsigned int)voice, mute != 0);
        return SD_OK;
    } catch (...) { return SD_E_INTERNAL; }
}
```

**3.19 `tools/sid-wasm/glue/gen/`.** Copy the four probe files byte for byte from `C:\disposable\sid-plan\gen\`:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; New-Item -ItemType Directory -Force tools/sid-wasm/glue/gen/residfp, tools/sid-wasm/glue/gen/sidplayfp | Out-Null; Copy-Item C:\disposable\sid-plan\gen\config.h tools/sid-wasm/glue/gen/config.h; Copy-Item C:\disposable\sid-plan\gen\siddefs-fp.h tools/sid-wasm/glue/gen/siddefs-fp.h; Copy-Item C:\disposable\sid-plan\gen\residfp\sidversion.h tools/sid-wasm/glue/gen/residfp/sidversion.h; Copy-Item C:\disposable\sid-plan\gen\sidplayfp\sidversion.h tools/sid-wasm/glue/gen/sidplayfp/sidversion.h
```

Then check the files:
- each must match the code block in `C:\disposable\sid-plan\probe.md` section 2.5 (`gen/config.h`, `gen/siddefs-fp.h`, `gen/residfp/sidversion.h`, `gen/sidplayfp/sidversion.h`);
- `siddefs-fp.h` keeps its upstream GPL-2.0-or-later notice;
- prepend `/* SPDX-License-Identifier: GPL-2.0-or-later */` as line 1 of `siddefs-fp.h` only.

**3.20 `ui/js/desktop/apps/synth-studio-sid-abi.js`:**

```js
// SPDX-License-Identifier: MIT
// Adapted from synth-studio-tracker-abi.js
// Synth Studio SID: JavaScript side of the sd_* C ABI shared by sidplay.wasm, goat.wasm and goatexport.wasm
// (plan 0 contract b). One file for every realm: main thread, AudioWorkletGlobalScope, classic Worker, Node.
(function (root, factory) {
    const api = factory(root);
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    else root.SynthStudioSidAbi = api;
})(typeof globalThis !== 'undefined' ? globalThis : self, function (root) {
    'use strict';

    const ABI_VERSION = 1;
    const ENGINE = Object.freeze({ sidplay: 1, goat: 2, goatexport: 3 });
    const ENGINE_NAME = Object.freeze({ 1: 'sidplay', 2: 'goat', 3: 'goatexport' });
    const MAX_FRAMES = 4096;
    const IO_BYTES = 1048576;
    const MAX_MS = 900000;
    const CTL_INVALID = -2147483648;
    const ERR = Object.freeze({ OK: 0, ARG: -1, NOMEM: -2, FORMAT: -3, STATE: -4, RANGE: -5, UNSUPPORTED: -6, EXPORT: -7, INTERNAL: -8, NO_EXPORT: -101, EXIT: -102, ABI: -103 });
    const INFO = Object.freeze({ SUBTUNES: 1, START_SUBTUNE: 2, SUBTUNE: 3, SIDS: 4, LOAD_ADDR: 5, INIT_ADDR: 6, PLAY_ADDR: 7, CLOCK: 8, MODEL1: 9, MODEL2: 10, MODEL3: 11,
        SID2_ADDR: 12, SID3_ADDR: 13, COMPAT: 14, SPEED: 15, POSITION_MS: 16, EFF_CLOCK: 17, EFF_MODEL: 18 });
    const STR = Object.freeze({ TITLE: 1, AUTHOR: 2, RELEASED: 3, FORMAT: 4, ERROR: 5, MD5: 6, COMMENT: 7, EXTENSIONS: 8, VERSION: 9 });
    const CTL = Object.freeze({ MODEL: 1, CLOCK: 2, FILTER: 3, CURVE_6581: 4, RANGE_6581: 5, CURVE_8580: 6, DIGI_BOOST: 7, LENGTH_MS: 8, GT_MULTIPLIER: 9,
        GT_ADPARAM: 10, GT_FINEVIB: 11, GT_OPT_PULSE: 12, GT_OPT_REALTIME: 13 });
    const GT_FORMAT = Object.freeze({ sid: 0, prg: 1 });
    const GT_STATE_INTS = 22;
    const REG_BYTES = 96;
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

    class SdError extends Error {
        constructor(code, op) {
            super('SID engine error ' + code + ' in ' + op);
            this.name = 'SdError';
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
        throw new SdError(ERR.ARG, 'bytes');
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
            fd_read(fd, iovs, iovsLen, nread) { view().setUint32(nread, 0, true); return 0; },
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
            proc_exit() { throw new SdError(ERR.EXIT, 'proc_exit'); }
        };
        const env = {
            emscripten_notify_memory_growth() {},
            emscripten_resize_heap() { return 0; },
            emscripten_date_now() { return FIXED_TIME_MS; },
            emscripten_get_now() { return 0; },
            _emscripten_get_now_is_monotonic() { return 1; },
            _abort_js() { throw new SdError(ERR.INTERNAL, 'abort'); },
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
        if (typeof ex.sd_abi_version !== 'function' || ex.sd_abi_version() !== ABI_VERSION) throw new SdError(ERR.ABI, 'sd_abi_version');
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
        const need = (name, op) => {
            const f = ex[name];
            if (typeof f !== 'function') throw new SdError(ERR.NO_EXPORT, op);
            return f;
        };
        const check = (code, op) => { if (typeof code === 'number' && code < 0) throw new SdError(code, op); return code; };
        const buf = () => ex.memory.buffer;
        const withBytes = (data, fn) => {
            const src = toU8(data);
            const n = src.length;
            const p = need('sd_alloc', 'alloc')(Math.max(1, n));
            if (!p) throw new SdError(ERR.NOMEM, 'alloc');
            try {
                new Uint8Array(buf(), p, n).set(src);
                return fn(p, n);
            } finally {
                ex.sd_free(p);
            }
        };
        const withOptional = (data, fn) => (data === null || data === undefined ? fn(0, 0) : withBytes(data, fn));
        const ioBytes = (len) => new Uint8Array(buf(), ex.sd_io_ptr(), len).slice();
        const id = ex.sd_engine_id();
        const eng = {
            exports: ex,
            id,
            name: ENGINE_NAME[id] || 'unknown',
            has(name) { return typeof ex[name] === 'function'; },
            create(rate) { const h = need('sd_create', 'create')(rate | 0); if (!h) throw new SdError(ERR.ARG, 'create'); return h; },
            destroy(h) { if (h) need('sd_destroy', 'destroy')(h); },
            render(h, frames) {
                const n = frames | 0;
                const got = check(need('sd_render', 'render')(h, n), 'render');
                return { frames: got, out: new Float32Array(buf(), ex.sd_out_ptr(h), n * 2).slice() };
            },
            setPlaying(h, on) { return check(need('sd_set_playing', 'setPlaying')(h, on ? 1 : 0), 'setPlaying'); },
            isEnded(h) { return check(need('sd_is_ended', 'isEnded')(h), 'isEnded') === 1; },
            selectSubtune(h, n) { return check(need('sd_select_subtune', 'selectSubtune')(h, n | 0), 'selectSubtune'); },
            info(h, key) { const v = need('sd_get_info', 'info')(h, key | 0); return v === CTL_INVALID ? null : v; },
            string(h, key) {
                const n = need('sd_get_string', 'string')(h, key | 0);
                if (n === ERR.UNSUPPORTED || n === ERR.STATE) return null; // STATE: no song loaded (like sd_get_info)
                return utf8.decode(ioBytes(check(n, 'string')));
            },
            setCtl(h, ctl, value) { return check(need('sd_set_ctl', 'setCtl')(h, ctl | 0, value | 0), 'setCtl'); },
            getCtl(h, ctl) { const v = need('sd_get_ctl', 'getCtl')(h, ctl | 0); return v === CTL_INVALID ? null : v; },
            // UNSUPPORTED controls are skipped, so goatCtl() also suits goatexport (no curves there)
            setCtls(h, list) {
                for (const [ctl, value] of list || []) {
                    const rc = need('sd_set_ctl', 'setCtls')(h, ctl | 0, value | 0);
                    if (rc !== ERR.UNSUPPORTED) check(rc, 'setCtls');
                }
            },
            setVoiceMute(h, sid, voice, mute) { return check(need('sd_set_voice_mute', 'setVoiceMute')(h, sid | 0, voice | 0, mute ? 1 : 0), 'setVoiceMute'); },
            regs(h) {
                const p = need('sd_regs_ptr', 'regs')(h);
                if (!p) throw new SdError(ERR.STATE, 'regs');
                return new Uint8Array(buf(), p, REG_BYTES).slice();
            },
            // sidplay
            setRoms(h, kernal, basic) {
                const f = need('sd_sp_set_roms', 'setRoms');
                return check(withOptional(kernal, (kp, kn) => withOptional(basic, (bp, bn) => f(h, kp, kn, bp, bn))), 'setRoms');
            },
            load(h, bytes, opts) {
                const o = opts || {};
                const f = need('sd_sp_load', 'load');
                let name = null;
                if (o.name) { const e = utf8.encode(String(o.name)); name = new Uint8Array(e.length + 1); name.set(e); }
                return check(withBytes(bytes, (dp, dn) => withOptional(o.companion, (cp, cn) => withOptional(name, (np) => f(h, dp, dn, cp, cn, np)))), 'load');
            },
            md5(h) { return eng.string(h, STR.MD5); },
            // goat (loadSong also on goatexport)
            loadSong(h, bytes) { const f = need('sd_gt_load', 'loadSong'); return check(withBytes(bytes, (p, n) => f(h, p, n)), 'loadSong'); },
            saveSong(h) { return ioBytes(check(need('sd_gt_save', 'saveSong')(h), 'saveSong')); },
            setCell(h, p, row, note, instr, cmd, data) { return check(need('sd_gt_set_cell', 'setCell')(h, p | 0, row | 0, note | 0, instr | 0, cmd | 0, data | 0), 'setCell'); },
            setOrder(h, subtune, voice, list, restart) {
                const f = need('sd_gt_set_order', 'setOrder');
                return check(withBytes(list, (p, n) => f(h, subtune | 0, voice | 0, p, n, restart | 0)), 'setOrder');
            },
            setInstrument(h, slot, record) { const f = need('sd_gt_set_instr', 'setInstrument'); return check(withBytes(record, (p, n) => f(h, slot | 0, p, n)), 'setInstrument'); },
            setTable(h, table, index, left, right) { return check(need('sd_gt_set_table', 'setTable')(h, table | 0, index | 0, left | 0, right | 0), 'setTable'); },
            playSong(h, subtune, order, row) { return check(need('sd_gt_play_song', 'playSong')(h, subtune | 0, order | 0, row | 0), 'playSong'); },
            playPatterns(h, subtune, pats, row) {
                const p = pats || [];
                return check(need('sd_gt_play_patterns', 'playPatterns')(h, subtune | 0, p[0] | 0, p[1] | 0, p[2] | 0, row | 0), 'playPatterns');
            },
            jam(h, voice, note, instr) { return check(need('sd_gt_jam', 'jam')(h, voice | 0, note | 0, instr | 0), 'jam'); },
            release(h, voice) { return check(need('sd_gt_release', 'release')(h, voice | 0), 'release'); },
            state(h) {
                const p = need('sd_gt_state_ptr', 'state')(h);
                if (!p) throw new SdError(ERR.STATE, 'state');
                const s = new Int32Array(buf(), p, GT_STATE_INTS).slice();
                const voices = [];
                for (let v = 0; v < 3; v++) {
                    const b = 4 + 6 * v;
                    voices.push({ order: s[b], pattern: s[b + 1], row: s[b + 2], wavePos: s[b + 3], pulsePos: s[b + 4], instr: s[b + 5] });
                }
                return { playing: s[0] !== 0, subtune: s[1], filterPos: s[2], tempo: s[3], voices };
            },
            passMs(h, subtune) { return check(need('sd_gt_pass_ms', 'passMs')(h, subtune | 0), 'passMs'); },
            // goatexport
            exportSong(h, format, opts) {
                const o = opts || {};
                const f = typeof format === 'number' ? format | 0 : (Object.prototype.hasOwnProperty.call(GT_FORMAT, format) ? GT_FORMAT[format] : -1);
                const playerAddr = o.playerAddr === undefined ? 0x1000 : o.playerAddr | 0;
                const zeroPage = o.zeroPage === undefined ? 0xfc : o.zeroPage | 0;
                const options = o.options === undefined ? 0 : o.options | 0;
                return ioBytes(check(need('sd_gt_export', 'exportSong')(h, f, playerAddr, zeroPage, options), 'exportSong'));
            }
        };
        return eng;
    }

    function readInfo(eng, h) {
        const num = (key, dflt) => { const v = eng.info(h, key); return v === null ? dflt : v; };
        const str = (key) => { const s = eng.string(h, key); return s === null ? '' : s; };
        const comment = eng.string(h, STR.COMMENT);
        return {
            engine: eng.name,
            title: str(STR.TITLE), author: str(STR.AUTHOR), released: str(STR.RELEASED), format: str(STR.FORMAT),
            comment: comment ? comment.split('\n') : [],
            subtunes: num(INFO.SUBTUNES, 0), startSubtune: num(INFO.START_SUBTUNE, 0), subtune: num(INFO.SUBTUNE, 0), sids: num(INFO.SIDS, 1),
            loadAddr: num(INFO.LOAD_ADDR, 0), initAddr: num(INFO.INIT_ADDR, 0), playAddr: num(INFO.PLAY_ADDR, 0),
            clock: num(INFO.CLOCK, 0), models: [num(INFO.MODEL1, 0), num(INFO.MODEL2, 0), num(INFO.MODEL3, 0)],
            sid2Addr: num(INFO.SID2_ADDR, 0), sid3Addr: num(INFO.SID3_ADDR, 0), compat: num(INFO.COMPAT, 0), speed: num(INFO.SPEED, 0),
            md5: eng.md5(h), effClock: num(INFO.EFF_CLOCK, 1), effModel: num(INFO.EFF_MODEL, 1)
        };
    }

    function isSidBytes(bytes) {
        const b = toU8(bytes);
        return b.length >= 4 && (b[0] === 80 || b[0] === 82) && b[1] === 83 && b[2] === 73 && b[3] === 68;
    }

    function isGoatSong(bytes) {
        const b = toU8(bytes);
        return b.length >= 4 && b[0] === 71 && b[1] === 84 && b[2] === 83 && ((b[3] >= 50 && b[3] <= 53) || b[3] === 33);
    }

    function goatCtl(settings) {
        const s = settings || {};
        const v = (x, d) => (x === true ? 1 : x === false ? 0 : typeof x === 'number' ? x | 0 : d);
        return [
            [CTL.MODEL, v(s.model, 1)], [CTL.CLOCK, v(s.clock, 1)], [CTL.CURVE_6581, v(s.curve6581, 500)], [CTL.RANGE_6581, v(s.range6581, 500)],
            [CTL.CURVE_8580, v(s.curve8580, 500)], [CTL.GT_MULTIPLIER, v(s.multiplier, 1)], [CTL.GT_ADPARAM, v(s.adparam, 0x0f00)],
            [CTL.GT_FINEVIB, v(s.fineVibrato, 1)], [CTL.GT_OPT_PULSE, v(s.optimizePulse, 1)], [CTL.GT_OPT_REALTIME, v(s.optimizeRealtime, 1)]
        ];
    }

    return {
        ABI_VERSION, ENGINE, ENGINE_NAME, MAX_FRAMES, IO_BYTES, MAX_MS, CTL_INVALID, ERR, INFO, STR, CTL, GT_FORMAT, GT_STATE_INTS,
        KNOWN_IMPORTS, SdError, utf8, wasiImports, instantiate, instantiateSync, bind, readInfo, isSidBytes, isGoatSong, goatCtl
    };
});
```

**3.21 `scripts/build-sid-vendor.mjs`:**

```js
#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Synth Studio SID vendor build (plan 0 sections 3a and 3i). Three standalone WebAssembly engines with the raw
// sd_* C ABI (no emscripten JavaScript):
//   sidplay.wasm     libsidplayfp 3.1.2 + libresidfp 1.3.0 + AuraGo glue            GPL-2.0-or-later
//   goat.wasm        GoatTracker 2.77 core + libresidfp 1.3.0 + AuraGo glue          GPL-2.0-only
//   goatexport.wasm  GoatTracker 2.77 song model, relocator, Exomizer asm + glue      GPL-2.0-only; src/asm: Magnus Lind licence
// Writes ui/js/vendor/sid/{*.wasm, sources.zip, manifest.json, LICENSES.md, licenses/}.
// Modes:
//   (none)                   full build, then all artefacts and the manifest
//   --engine <name>|all      build engine .wasm files only (no manifest); --out <dir> picks the folder
//   --check                  artefacts vs manifest.json, licence decision L1, stale sources.zip
//   --rebuild-check          clean rebuild into a temp dir, byte-compare with the committed files
//   --verify-sources         rebuild the engines from sources.zip and compare with the manifest
//   --toolchain              verify the pinned emsdk and probe the wasm exception flags
//   --sources-dir <dir>      read libsidplayfp/, libresidfp/, goattracker/ from <dir> (the sources.zip layout)
// Env: EMSDK (default C:/dev/emsdk on Windows), EMSDK_PYTHON, AURAGO_SID_CACHE, AURAGO_SID_JOBS.
// A host that refuses Node's fetch: download with plain `curl -L --create-dirs -o <cache>/dl/<file> <url>`; the
// pinned SHA-256 is checked either way.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { createHash } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const TOOLS = path.join(ROOT, 'tools', 'sid-wasm');
const GLUE = path.join(TOOLS, 'glue');
const GEN = path.join(GLUE, 'gen');
const OUT = path.join(ROOT, 'ui', 'js', 'vendor', 'sid');
const SOURCES_FILE = path.join(TOOLS, 'sources.json');
const ABI_FILE = path.join(ROOT, 'ui', 'js', 'desktop', 'apps', 'synth-studio-sid-abi.js');
const CACHE = process.env.AURAGO_SID_CACHE || path.join(os.homedir(), '.cache', 'aurago-sid-wasm');
const EMSDK = process.env.EMSDK || (process.platform === 'win32' ? 'C:/dev/emsdk' : '');
const OPT = '-O2';
const SOURCES_ZIP = 'sources.zip';
const GOAT_SJLJ = true;   // false: goatexport lets exit() reach proc_exit (plan 0 section 3a fallback)
const PLAYERS_GEN = 1;    // bump when playersHeader() output changes

const ENGINES = {
  sidplay: { id: 1, file: 'sidplay.wasm', exports: ['exports-common.txt', 'exports-sidplay.txt'], maxBytes: 1024 * 1024, cxx: true,
    version: 'libsidplayfp 3.1.2, libresidfp 1.3.0', license: 'GPL-2.0-or-later' },
  goat: { id: 2, file: 'goat.wasm', exports: ['exports-common.txt', 'exports-goat.txt'], maxBytes: 768 * 1024, cxx: true,
    version: 'GoatTracker 2.77, libresidfp 1.3.0', license: 'GPL-2.0-only' },
  goatexport: { id: 3, file: 'goatexport.wasm', exports: ['exports-goatexport.txt'], maxBytes: 512 * 1024, cxx: false,
    version: 'GoatTracker 2.77 relocator', license: 'GPL-2.0-only; src/asm: Magnus Lind licence (non-commercial, non-profit)' }
};

const RESIDFP_SRC = ['Dac.cpp', 'EnvelopeGenerator.cpp', 'ExternalFilter.cpp', 'Filter.cpp', 'Filter6581.cpp', 'Filter8580.cpp',
  'FilterModelConfig.cpp', 'FilterModelConfig6581.cpp', 'FilterModelConfig8580.cpp', 'Integrator6581.cpp', 'Integrator8580.cpp',
  'OpAmp.cpp', 'SID.cpp', 'Spline.cpp', 'State.cpp', 'WaveformCalculator.cpp', 'WaveformGenerator.cpp',
  'resample/SincResampler.cpp', 'residfp/residfp.cpp', 'version.cc'];
const SIDPLAYFP_SRC = ['EventScheduler.cpp', 'player.cpp', 'psiddrv.cpp', 'reloc65.cpp', 'simpleMixer.cpp', 'sidemu.cpp',
  'c64/c64.cpp', 'c64/mmu.cpp', 'c64/VIC_II/mos656x.cpp', 'c64/CPU/mos6510.cpp', 'c64/CPU/mos6510debug.cpp',
  'c64/CIA/interrupt.cpp', 'c64/CIA/mos652x.cpp', 'c64/CIA/SerialPort.cpp', 'c64/CIA/timer.cpp', 'c64/CIA/tod.cpp',
  'sidplayfp/sidplayfp.cpp', 'sidplayfp/sidbuilder.cpp', 'sidplayfp/SidConfig.cpp', 'sidplayfp/SidInfo.cpp',
  'sidplayfp/SidTune.cpp', 'sidplayfp/SidTuneInfo.cpp', 'sidtune/MUS.cpp', 'sidtune/p00.cpp', 'sidtune/prg.cpp',
  'sidtune/PSID.cpp', 'sidtune/SidTuneBase.cpp', 'sidtune/SidTuneTools.cpp', 'utils/iniParser.cpp', 'utils/SidDatabase.cpp',
  'builders/residfp-builder/residfp-builder.cpp', 'builders/residfp-builder/residfp-emu.cpp'];
const GT_CORE = ['src/gsong.c', 'src/gplay.c', 'src/gtable.c', 'src/ginstr.c', 'src/bme/bme_end.c', 'src/bme/bme_io.c'];
const GT_ASM = ['asmtab', 'chnkpool', 'expr', 'lexyy', 'log', 'membuf', 'membufio', 'namedbuf', 'parse', 'pc', 'vec'].map((n) => 'src/asm/' + n + '.c');

const lf = (s) => s.replace(/\r\n/g, '\n');
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
const readText = (file) => lf(fs.readFileSync(file, 'utf8'));
const mkdirp = (dir) => fs.mkdirSync(dir, { recursive: true });
const fwd = (p) => p.replace(/\\/g, '/');
const byName = (a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0);
const isText = (buf) => !buf.subarray(0, 8000).includes(0);
const normalise = (buf) => (isText(buf) && buf.includes(13) ? Buffer.from(buf.toString('latin1').replace(/\r\n/g, '\n'), 'latin1') : buf);

function loadUmd(file) {
  const mod = { exports: {} };
  new Function('module', 'exports', fs.readFileSync(file, 'utf8'))(mod, mod.exports);
  return mod.exports;
}

const Abi = loadUmd(ABI_FILE);
const SOURCES = JSON.parse(readText(SOURCES_FILE));
const EMSDK_VERSION = readText(path.join(TOOLS, 'emsdk-version.txt')).trim();
let ARGS = { mode: 'build', engine: null, out: null, sourcesDir: null };

function parseArgs(argv) {
  const o = { mode: 'build', engine: null, out: null, sourcesDir: null };
  const val = (i) => { if (i >= argv.length) throw new Error('missing value after ' + argv[i - 1]); return argv[i]; };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--check') o.mode = 'check';
    else if (a === '--rebuild-check') o.mode = 'rebuild-check';
    else if (a === '--verify-sources') o.mode = 'verify-sources';
    else if (a === '--toolchain') o.mode = 'toolchain';
    else if (a === '--engine') o.engine = val(++i);
    else if (a === '--out') o.out = path.resolve(val(++i));
    else if (a === '--sources-dir') o.sourcesDir = path.resolve(val(++i));
    else throw new Error('unknown argument: ' + a);
  }
  if (o.engine && o.engine !== 'all' && !ENGINES[o.engine]) throw new Error('unknown engine: ' + o.engine);
  return o;
}

// ---- toolchain (copied from build-tracker-vendor.mjs) ------------------------------------------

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
  if (m[1] !== EMSDK_VERSION) throw new Error('emcc ' + m[1] + ' is active, but tools/sid-wasm/emsdk-version.txt pins ' + EMSDK_VERSION);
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
      else {
        const errs = log.split('\n').filter((l) => /error|undefined symbol|duplicate symbol|unsupported/i.test(l) && l.length < 600).slice(0, 40).join('\n');
        reject(new Error('emcc exited ' + code + ' (cwd ' + cwd + '): ' + args.join(' ') + '\n' + (errs ? errs + '\n' : '') + log.slice(-6000)));
      }
    });
  });
}

const EH_PROBE = [
  'extern "C" int sd_probe_eh(int x) {',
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
  const base = ['-O2', 'eh.cpp', '-o', 'eh.wasm', '--no-entry', '-sSTANDALONE_WASM=1', '-sDEFAULT_TO_CXX=1', '-sEXPORTED_FUNCTIONS=_sd_probe_eh'];
  const tries = [{ mode: 'legacy', flags: ['-fwasm-exceptions', '-sWASM_LEGACY_EXCEPTIONS=1'] }, { mode: 'exnref', flags: ['-fwasm-exceptions'] }];
  let last = null;
  for (const t of tries) {
    try {
      await runEmcc([...t.flags, ...base], dir);
      const mod = new WebAssembly.Module(fs.readFileSync(path.join(dir, 'eh.wasm')));
      const imports = {};
      for (const imp of WebAssembly.Module.imports(mod)) (imports[imp.module] ||= {})[imp.name] = () => 0;
      const inst = new WebAssembly.Instance(mod, imports);
      if (inst.exports._initialize) inst.exports._initialize();
      if (inst.exports.sd_probe_eh(6) !== 7) throw new Error('exception probe returned a wrong value');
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
    if (sha256(have) === expected) return have;
  }
  mkdirp(path.dirname(dest));
  let res = null, why = '';
  try { res = await fetch(url); } catch (err) { why = String(err && err.message ? err.message : err); }
  if (!res || !res.ok) {
    throw new Error('download failed (' + (res ? res.status : why) + '): ' + url
      + '\nFetch it by hand, then run again (the SHA-256 is checked):\n  curl -L --create-dirs -o "' + dest + '" "' + url + '"');
  }
  const buf = Buffer.from(await res.arrayBuffer());
  const got = sha256(buf);
  if (got !== expected) throw new Error('SHA-256 mismatch for ' + url + ': got ' + got + ', want ' + expected);
  fs.writeFileSync(dest + '.part', buf);
  fs.renameSync(dest + '.part', dest);
  return buf;
}

function safeRel(name) {
  const norm = fwd(name).replace(/^\.\//, '');
  if (!norm || norm.startsWith('/') || /^[A-Za-z]:/.test(norm) || norm.split('/').some((p) => p === '..')) throw new Error('unsafe path in archive: ' + name);
  return norm;
}

function untarMap(buf, top, wanted) {
  const field = (h, a, b) => { const s = h.subarray(a, b); const z = s.indexOf(0); return s.subarray(0, z < 0 ? s.length : z).toString('utf8'); };
  const map = new Map();
  let off = 0, longName = null, paxPath = null;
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
    if (type !== '0' && type !== '7') continue;
    const rel = safeRel(name);
    if (!rel.startsWith(top + '/')) continue;
    const sub = rel.slice(top.length + 1);
    if (sub && wanted(sub)) map.set(sub, normalise(Buffer.from(data)));
  }
  return map;
}

function unzipMap(buf, wanted, norm = true) {
  const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (eocd < 0) throw new Error('zip has no end record');
  const map = new Map();
  let p = buf.readUInt32LE(eocd + 16);
  for (let i = buf.readUInt16LE(eocd + 10); i > 0; i--) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error('zip: bad central header');
    const method = buf.readUInt16LE(p + 10), crc = buf.readUInt32LE(p + 16), csize = buf.readUInt32LE(p + 20), size = buf.readUInt32LE(p + 24);
    const nl = buf.readUInt16LE(p + 28), xl = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), lo = buf.readUInt32LE(p + 42);
    const name = buf.toString('utf8', p + 46, p + 46 + nl);
    p += 46 + nl + xl + cl;
    if (name.endsWith('/')) continue;
    const rel = safeRel(name);
    if (!wanted(rel)) continue;
    const start = lo + 30 + buf.readUInt16LE(lo + 26) + buf.readUInt16LE(lo + 28);
    const raw = buf.subarray(start, start + csize);
    let data;
    if (method === 0) data = Buffer.from(raw);
    else if (method === 8) data = zlib.inflateRawSync(raw);
    else throw new Error('zip: ' + name + ' uses method ' + method);
    if (data.length !== size || crc32(data) !== crc) throw new Error('zip: bad data for ' + name);
    map.set(rel, norm ? normalise(data) : data);
  }
  return map;
}

function listFiles(dir, base) {
  const out = [];
  const at = base ? path.join(dir, ...base.split('/')) : dir;
  for (const ent of fs.readdirSync(at, { withFileTypes: true })) {
    if (ent.name === '.git') continue;
    const rel = base ? base + '/' + ent.name : ent.name;
    if (ent.isDirectory()) out.push(...listFiles(dir, rel));
    else if (ent.isFile()) out.push(rel);
  }
  return out.sort();
}

function dirMap(dir, wanted) {
  if (!fs.existsSync(dir)) throw new Error('missing source folder ' + dir);
  const map = new Map();
  for (const rel of listFiles(dir)) if (wanted(rel)) map.set(rel, normalise(fs.readFileSync(path.join(dir, ...rel.split('/')))));
  return map;
}

function treeDigest(map) {
  const h = createHash('sha256');
  for (const rel of [...map.keys()].sort()) h.update(rel + '\0' + sha256(map.get(rel)) + '\n');
  return h.digest('hex');
}

function writeTree(map, dir) {
  for (const [rel, buf] of map) {
    const f = path.join(dir, ...rel.split('/'));
    mkdirp(path.dirname(f));
    fs.writeFileSync(f, buf);
  }
}

function applyPatches(root, spec) {
  for (const p of spec.patches) {
    const file = path.join(root, ...p.file.split('/'));
    const text = fs.readFileSync(file, 'utf8');
    const count = text.split(p.find).length - 1;
    if (count !== p.count) throw new Error('patch for ' + p.file + ' expected ' + p.count + ' match(es), found ' + count);
    fs.writeFileSync(file, text.split(p.find).join(p.replace));
  }
}

const SP_SKIP = /^src\/(builders\/(exsid|usbsid|sidlite)-builder|utils\/STILview)\//;
const libWanted = (rel) => ['COPYING', 'AUTHORS', 'AUTHORS.md', 'README.md'].includes(rel) || (rel.startsWith('src/') && !SP_SKIP.test(rel));
const gtWanted = (rel) => ['copying', 'readme.txt', 'src/player.s', 'src/altplayer.s'].includes(rel)
  || /^src\/(gsong|gplay|gtable|ginstr|greloc)\.c$/.test(rel) || /^src\/[^/]+\.h$/.test(rel)
  || /^src\/bme\/(bme_end|bme_io)\.c$/.test(rel) || /^src\/bme\/[^/]+\.h$/.test(rel) || /^src\/asm\/[^/]+\.[ch]$/.test(rel);

function requireFiles(inp) {
  const need = [
    ...SIDPLAYFP_SRC.map((f) => ['libsidplayfp', 'src/' + f]), ...RESIDFP_SRC.map((f) => ['libresidfp', 'src/' + f]),
    ...[...GT_CORE, 'src/greloc.c', ...GT_ASM, 'src/player.s', 'src/altplayer.s', 'copying'].map((f) => ['goattracker', f]),
    ['libsidplayfp', 'COPYING'], ['libresidfp', 'COPYING'], ['libsidplayfp', 'src/libs/hashlib/LICENSE']
  ];
  for (const [k, rel] of need) if (!inp[k].has(rel)) throw new Error(k + ' tree lacks ' + rel);
}

async function inputs() {
  let out;
  if (ARGS.sourcesDir) {
    const d = ARGS.sourcesDir;
    out = { libsidplayfp: dirMap(path.join(d, 'libsidplayfp'), libWanted), libresidfp: dirMap(path.join(d, 'libresidfp'), libWanted),
      goattracker: dirMap(path.join(d, 'goattracker'), gtWanted), origin: 'dir' };
  } else {
    out = { origin: 'pinned' };
    for (const key of ['libsidplayfp', 'libresidfp', 'goattracker']) {
      const s = SOURCES[key];
      const dest = path.join(CACHE, 'dl', path.basename(decodeURIComponent(new URL(s.url).pathname)));
      const buf = await fetchVerified(s.url, s.sha256, dest);
      out[key] = key === 'goattracker' ? unzipMap(buf, gtWanted) : untarMap(zlib.gunzipSync(buf), s.dir, libWanted);
    }
  }
  requireFiles(out);
  return out;
}

function cArray(name, buf) {
  const lines = [];
  for (let i = 0; i < buf.length; i += 16) lines.push('  ' + Array.from(buf.subarray(i, i + 16), (x) => '0x' + x.toString(16).padStart(2, '0')).join(',') + ',');
  return 'static const unsigned char ' + name + '[] = {\n' + lines.join('\n') + '\n};\nstatic const size_t ' + name + '_len = ' + buf.length + ';\n';
}

function playersHeader(player, alt) {
  return '/* Generated by scripts/build-sid-vendor.mjs from GoatTracker 2.77 src/player.s and src/altplayer.s; do not edit. */\n'
    + '#include <stddef.h>\n' + cArray('sd_player_s', player) + cArray('sd_altplayer_s', alt);
}

let prepared = null;
async function prepare() {
  if (prepared) return prepared;
  const inp = await inputs();
  const patchText = readText(path.join(TOOLS, SOURCES.goattracker.patches));
  const key = sha256(Buffer.from([treeDigest(inp.libsidplayfp), treeDigest(inp.libresidfp), treeDigest(inp.goattracker), patchText, String(PLAYERS_GEN)].join('\n'))).slice(0, 16);
  const dir = path.join(CACHE, 'src', 'sid-' + key);
  const p = { dir, key, sp: path.join(dir, 'libsidplayfp'), rf: path.join(dir, 'libresidfp'), gt: path.join(dir, 'goattracker'), players: path.join(dir, 'players'), inputs: inp };
  if (!fs.existsSync(path.join(dir, '.complete'))) {
    fs.rmSync(dir, { recursive: true, force: true });
    writeTree(inp.libsidplayfp, p.sp);
    writeTree(inp.libresidfp, p.rf);
    writeTree(inp.goattracker, p.gt);
    applyPatches(p.gt, JSON.parse(patchText));
    mkdirp(p.players);
    fs.writeFileSync(path.join(p.players, 'sd_players.h'), playersHeader(inp.goattracker.get('src/player.s'), inp.goattracker.get('src/altplayer.s')));
    fs.writeFileSync(path.join(dir, '.complete'), inp.origin + '\n');
  }
  prepared = p;
  return p;
}

// ---- compile and link --------------------------------------------------------------------------

function prefixMaps(pairs) {
  const out = [];
  for (const [abs, alias] of pairs) {
    out.push('-ffile-prefix-map=' + abs + '=' + alias);
    if (fwd(abs) !== abs) out.push('-ffile-prefix-map=' + fwd(abs) + '=' + alias);
  }
  return out;
}

function sjljFlags(eh) {
  return GOAT_SJLJ ? [...eh.flags.filter((f) => f !== '-fwasm-exceptions'), '-sSUPPORT_LONGJMP=wasm'] : ['-DSD_GT_SJLJ=0'];
}

function engineUnits(engine, p, eh) {
  const maps = prefixMaps([[p.sp, '/src/libsidplayfp'], [p.rf, '/src/libresidfp'], [p.gt, '/src/goattracker'], [p.players, '/src/players'], [GLUE, '/src/glue']]);
  const spSrc = path.join(p.sp, 'src'), rfSrc = path.join(p.rf, 'src'), gtSrc = path.join(p.gt, 'src');
  const rfInc = ['-I' + GEN, '-I' + path.join(GEN, 'residfp'), '-I' + rfSrc, '-I' + path.join(rfSrc, 'residfp')];
  const rfFlags = [OPT, ...eh.flags, '-std=c++17', '-DNDEBUG', '-ffast-math', '-fno-unsafe-math-optimizations', ...rfInc, ...maps];
  const spFlags = [OPT, ...eh.flags, '-std=c++17', '-DHAVE_CONFIG_H', '-DNDEBUG', '-I' + GEN, '-I' + path.join(GEN, 'residfp'), '-I' + spSrc,
    '-I' + path.join(spSrc, 'builders', 'residfp-builder'), '-I' + path.join(spSrc, 'libs', 'hashlib'), '-I' + rfSrc, '-I' + path.join(rfSrc, 'residfp'), '-I' + GLUE, ...maps];
  const gtInc = ['-I' + gtSrc, '-I' + path.join(gtSrc, 'bme'), '-I' + path.join(gtSrc, 'asm')];
  const gtFlags = [OPT, '-std=gnu11', '-w', ...gtInc, '-Dfopen=sd_vfs_fopen', '-Dfclose=sd_vfs_fclose', ...maps];
  const glueC = [OPT, '-std=gnu11', '-w', '-I' + GLUE, ...gtInc, ...maps];
  const glueCxx = [OPT, ...eh.flags, '-std=c++17', '-DNDEBUG', ...rfInc, '-I' + GLUE, ...maps];
  const units = [];
  const add = (file, key, flags) => units.push({ file, key, flags });
  const gt = (rel, flags) => add(path.join(p.gt, ...rel.split('/')), 'goattracker/' + rel, flags);
  const glue = (name, flags) => add(path.join(GLUE, name), 'glue/' + name, flags);
  const residfp = () => RESIDFP_SRC.forEach((f) => add(path.join(rfSrc, ...f.split('/')), 'libresidfp/src/' + f, rfFlags));
  if (engine === 'sidplay') {
    SIDPLAYFP_SRC.forEach((f) => add(path.join(spSrc, ...f.split('/')), 'libsidplayfp/src/' + f, spFlags));
    residfp();
    glue('sidplay_glue.cpp', spFlags);
  } else if (engine === 'goat') {
    GT_CORE.forEach((f) => gt(f, gtFlags));
    residfp();
    glue('sd_residfp.cpp', glueCxx);
    for (const f of ['goat_glue.c', 'goat_check.c', 'goat_stubs.c']) glue(f, glueC);
  } else {
    GT_CORE.forEach((f) => gt(f, gtFlags));
    gt('src/greloc.c', [...gtFlags, '-DSD_GOATEXPORT', '-DGT2RELOC', '-Dexit=sd_gt_exit']);
    GT_ASM.forEach((f) => gt(f, [...gtFlags, '-Dexit=sd_gt_exit']));
    glue('goatexport_glue.c', [...glueC, '-I' + p.players, ...sjljFlags(eh)]);
    glue('goat_check.c', glueC);
    glue('goat_stubs.c', [...glueC, '-DSD_GOATEXPORT']);
  }
  glue('sd_common.c', glueC);
  glue('sd_vfs.c', glueC);
  return units;
}

function salt(ehMode, key) {
  const h = createHash('sha256');
  h.update(readText(SOURCES_FILE));
  h.update(EMSDK_VERSION);
  h.update(ehMode);
  h.update(key);
  h.update(String(GOAT_SJLJ));
  for (const rel of listFiles(GLUE).filter((r) => r.endsWith('.h'))) h.update(rel + '\n' + readText(path.join(GLUE, ...rel.split('/'))));
  return h.digest('hex');
}

async function compileAll(units, objDir, saltHex) {
  mkdirp(objDir);
  const cpus = os.availableParallelism ? os.availableParallelism() : os.cpus().length;
  const jobs = Math.max(1, Number(process.env.AURAGO_SID_JOBS) || cpus - 1);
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
  const mode = e.cxx ? [...eh.flags, '-sDEFAULT_TO_CXX=1'] : sjljFlags(eh).filter((f) => f.startsWith('-s'));
  const args = [OPT, ...mode, '-sSTANDALONE_WASM=1', '--no-entry', '-sALLOW_MEMORY_GROWTH=1', '-sMAXIMUM_MEMORY=536870912',
    '-sSTACK_SIZE=1048576', '-sERROR_ON_UNDEFINED_SYMBOLS=1', '-sEXPORTED_FUNCTIONS=' + exportList(engine).map((n) => '_' + n).join(','), ...objs, '-o', outFile];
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
  if (!exports.includes('memory')) throw new Error(e.file + ' exports no memory');
  const have = exports.filter((n) => n.startsWith('sd_')).sort();
  const want = exportList(engine).slice().sort();
  if (engine !== 'goatexport' && have.includes('sd_gt_export')) throw new Error('licence decision L1: ' + e.file + ' must not export sd_gt_export');
  if (JSON.stringify(have) !== JSON.stringify(want)) throw new Error(e.file + ' exports ' + have.join(',') + '; want exactly ' + want.join(','));
  const leaked = exports.filter((n) => n.startsWith('_Z'));
  if (leaked.length) throw new Error(e.file + ' leaks C++ symbols: ' + leaked.slice(0, 8).join(', '));
  const eng = Abi.instantiateSync(mod);
  if (eng.id !== e.id) throw new Error(e.file + ' reports engine id ' + eng.id + ', want ' + e.id);
  const version = eng.string(0, Abi.STR.VERSION);
  if (version !== e.version) throw new Error(e.file + ' reports version "' + version + '", want "' + e.version + '"');
  const extensions = eng.string(0, Abi.STR.EXTENSIONS).split(',').filter(Boolean);
  return { file: e.file, id: e.id, version: e.version, license: e.license, imports: imports.map((i) => i.module + '.' + i.name).sort(), exports: exports.slice().sort(), extensions };
}

async function buildEngine(engine, outDir, objRoot) {
  const e = ENGINES[engine];
  const eh = await exceptionFlags();
  const p = await prepare();
  const units = engineUnits(engine, p, eh);
  console.log('building ' + engine + ' (' + units.length + ' units)');
  const objs = await compileAll(units, objRoot, salt(eh.mode, p.key));
  const outFile = path.join(outDir, e.file);
  await linkEngine(engine, objs, outFile, eh);
  const bytes = fs.readFileSync(outFile);
  const info = checkWasm(engine, bytes);
  console.log('  ' + e.file + ': ' + bytes.length + ' bytes, imports: ' + info.imports.join(' '));
  return { info, eh, p };
}

// ---- GPL corresponding source ------------------------------------------------------------------

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

// Deterministic STORE zip: sorted entries, fixed date 2000-01-01, UTF-8 flag.
function zipStore(files) {
  const DOS_DATE = ((2000 - 1980) << 9) | (1 << 5) | 1;
  const parts = [], central = [];
  let off = 0;
  for (const [name, data] of files) {
    const nb = Buffer.from(name, 'utf8');
    const crc = crc32(data);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(0x0800, 6); lh.writeUInt16LE(0, 8);
    lh.writeUInt16LE(0, 10); lh.writeUInt16LE(DOS_DATE, 12); lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(data.length, 18); lh.writeUInt32LE(data.length, 22); lh.writeUInt16LE(nb.length, 26); lh.writeUInt16LE(0, 28);
    parts.push(lh, nb, data);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE(20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(0x0800, 8); ch.writeUInt16LE(0, 10);
    ch.writeUInt16LE(0, 12); ch.writeUInt16LE(DOS_DATE, 14); ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(data.length, 20); ch.writeUInt32LE(data.length, 24); ch.writeUInt16LE(nb.length, 28);
    ch.writeUInt32LE(off, 42);
    central.push(ch, nb);
    off += 30 + nb.length + data.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10); end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(off, 16);
  return Buffer.concat([...parts, cd, end]);
}

function auragoSourceFiles() {
  return [...new Set([
    ...listFiles(GLUE).map((r) => 'tools/sid-wasm/glue/' + r),
    ...listFiles(path.join(TOOLS, 'patches')).map((r) => 'tools/sid-wasm/patches/' + r),
    ...fs.readdirSync(TOOLS).filter((n) => /^exports-[a-z]+\.txt$/.test(n)).map((n) => 'tools/sid-wasm/' + n),
    'tools/sid-wasm/sources.json', 'tools/sid-wasm/emsdk-version.txt', 'scripts/build-sid-vendor.mjs', 'ui/js/desktop/apps/synth-studio-sid-abi.js'
  ])].sort();
}

function sourcesReadme() {
  const sp = SOURCES.libsidplayfp, rf = SOURCES.libresidfp, gt = SOURCES.goattracker;
  return [
    'Corresponding source of ui/js/vendor/sid/sidplay.wasm, goat.wasm and goatexport.wasm (AuraGo Synth Studio SID).',
    '',
    'sidplay.wasm     libsidplayfp ' + sp.version + ' and libresidfp ' + rf.version + ' with the AuraGo glue; GPL-2.0-or-later.',
    'goat.wasm        GoatTracker ' + gt.version + ' song model and playroutine, libresidfp ' + rf.version + ', AuraGo glue; GPL-2.0-only.',
    'goatexport.wasm  GoatTracker ' + gt.version + ' song model, relocator (greloc.c) and Exomizer assembler (src/asm/) with the',
    '                 AuraGo glue; GPL-2.0-only. goattracker/src/asm/ carries Magnus Lind\'s licence (non-commercial,',
    '                 non-profit); see LICENSES.md next to the engines. src/asm/ is compiled into goatexport.wasm only.',
    '',
    'Downloads (SHA-256 pinned in aurago/tools/sid-wasm/sources.json):',
    '  ' + sp.url, '  ' + rf.url, '  ' + gt.url,
    '',
    'Layout (text files normalised to LF line ends, upstream files unpatched):',
    '  libsidplayfp/  libsidplayfp src/ (without the unused exsid, usbsid, sidlite builders and STILview)',
    '  libresidfp/    libresidfp src/',
    '  goattracker/   the GoatTracker files the build uses',
    '  aurago/        build script, patches, glue, generated config headers, ABI header and module, export lists, sources.json, emsdk version',
    '',
    'Rebuild with Node 22 or newer and emsdk ' + EMSDK_VERSION + ' (EMSDK points to it), from this folder:',
    '  node aurago/scripts/build-sid-vendor.mjs --engine all --sources-dir . --out out',
    'out/sidplay.wasm, out/goat.wasm and out/goatexport.wasm then equal the shipped files byte for byte.',
    ''
  ].join('\n');
}

function sourcesZip(p) {
  const files = [];
  for (const key of ['libsidplayfp', 'libresidfp', 'goattracker']) for (const [rel, buf] of p.inputs[key]) files.push([key + '/' + rel, buf]);
  for (const rel of auragoSourceFiles()) files.push(['aurago/' + rel, Buffer.from(readText(path.join(ROOT, ...rel.split('/'))), 'utf8')]);
  files.push(['README-SOURCES.txt', Buffer.from(sourcesReadme(), 'utf8')]);
  return zipStore(files.sort(byName));
}

function checkSourcesZip(outDir) {
  const zip = unzipMap(fs.readFileSync(path.join(outDir, SOURCES_ZIP)), () => true, false);
  for (const rel of auragoSourceFiles()) {
    const have = zip.get('aurago/' + rel);
    const want = Buffer.from(readText(path.join(ROOT, ...rel.split('/'))), 'utf8');
    if (!have || !have.equals(want)) throw new Error('Stale sources.zip: aurago/' + rel + ' differs from the working tree; run node scripts/build-sid-vendor.mjs');
  }
}

async function verifySources() {
  const manifest = JSON.parse(fs.readFileSync(path.join(OUT, 'manifest.json'), 'utf8'));
  const zip = unzipMap(fs.readFileSync(path.join(OUT, SOURCES_ZIP)), () => true, false);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'aurago-sid-src-'));
  try {
    writeTree(zip, tmp);
    const res = spawnSync(process.execPath, [path.join(tmp, 'aurago', 'scripts', 'build-sid-vendor.mjs'), '--engine', 'all', '--sources-dir', tmp, '--out', path.join(tmp, 'out')],
      { cwd: tmp, env: { ...process.env, AURAGO_SID_CACHE: path.join(tmp, 'cache') }, stdio: 'inherit', windowsHide: true });
    if (res.status !== 0) throw new Error('rebuild from sources.zip failed with exit code ' + res.status);
    const lines = [];
    for (const e of Object.values(ENGINES)) {
      const want = manifest.files[e.file];
      if (!want) throw new Error('manifest.json lists no ' + e.file + '; build the vendor first');
      const got = fs.readFileSync(path.join(tmp, 'out', e.file));
      if (sha256(got) !== want.sha256) throw new Error(e.file + ' rebuilt from sources.zip differs: ' + sha256(got) + ' != ' + want.sha256);
      lines.push(e.file + ' ' + got.length + ' bytes');
    }
    console.log('sid sources check ok: rebuilt from sources.zip byte-identical (' + lines.join(', ') + ')');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

// ---- licences and manifest ---------------------------------------------------------------------

function magnusLindLicense(gt) {
  const lines = lf(gt.get('src/asm/membuf.c').toString('latin1')).split('\n');
  const start = lines.findIndex((l) => /Copyright \(c\).*Magnus Lind/.test(l));
  if (start < 0) throw new Error('Magnus Lind licence block not found in src/asm/membuf.c');
  let end = start;
  while (end < lines.length && lines[end].trim() !== '*/') end++;
  return lines.slice(start, end).map((l) => l.replace(/^ \*( |$)/, '')).join('\n').trimEnd() + '\n';
}

function playroutineNotice(gt) {
  const lines = lf(gt.get('src/player.s').toString('latin1')).split('\n');
  const end = lines.findIndex((l, i) => i > 0 && /^;-{10,}/.test(l));
  if (end < 2) throw new Error('playroutine header not found in src/player.s');
  return lines.slice(1, end).map((l) => l.replace(/^; ?/, '')).join('\n').trimEnd() + '\n';
}

function licenseFiles(p) {
  const t = (key, rel) => lf(p.inputs[key].get(rel).toString('utf8'));
  return {
    'licenses/libsidplayfp-GPL-2.0.txt': t('libsidplayfp', 'COPYING'),
    'licenses/libresidfp-GPL-2.0.txt': t('libresidfp', 'COPYING'),
    'licenses/hashlib-MIT.txt': t('libsidplayfp', 'src/libs/hashlib/LICENSE'),
    'licenses/goattracker-GPL-2.0.txt': t('goattracker', 'copying'),
    'licenses/exomizer-asm-MagnusLind.txt': magnusLindLicense(p.inputs.goattracker),
    'licenses/goattracker-playroutine.txt': playroutineNotice(p.inputs.goattracker)
  };
}

function licensesMd(p) {
  const sp = SOURCES.libsidplayfp, rf = SOURCES.libresidfp, gt = SOURCES.goattracker;
  return [
    '# Synth Studio SID engines: licences',
    '',
    'Generated by `scripts/build-sid-vendor.mjs`; do not edit by hand.',
    '',
    '| Artefact | Component | Version | Licence | Text |',
    '|---|---|---|---|---|',
    '| sidplay.wasm | libsidplayfp (' + sp.url + ') | ' + sp.version + ' | GPL-2.0-or-later | licenses/libsidplayfp-GPL-2.0.txt |',
    '| sidplay.wasm | hashlib md5, bundled with libsidplayfp ' + sp.version + ' | bundled | MIT | licenses/hashlib-MIT.txt |',
    '| sidplay.wasm, goat.wasm | libresidfp (' + rf.url + ') | ' + rf.version + ' | GPL-2.0-or-later | licenses/libresidfp-GPL-2.0.txt |',
    '| sidplay.wasm | AuraGo glue (tools/sid-wasm/glue: sidplay_glue.cpp, sd_vfs.*, gen/) | this repository | GPL-2.0-or-later | licenses/libsidplayfp-GPL-2.0.txt |',
    '| goat.wasm, goatexport.wasm | GoatTracker 2 song model and playroutine (' + gt.url + ') | ' + gt.version + ' | GPL-2.0-only | licenses/goattracker-GPL-2.0.txt |',
    '| goat.wasm | AuraGo glue (goat_glue.c, goat_check.c, goat_stubs.c; sd_residfp.*, sd_vfs.* are GPL-2.0-or-later) | this repository | GPL-2.0-only | licenses/goattracker-GPL-2.0.txt |',
    '| goatexport.wasm | GoatTracker 2 relocator greloc.c | ' + gt.version + ' | GPL-2.0-only | licenses/goattracker-GPL-2.0.txt |',
    '| goatexport.wasm | Exomizer 2 assembler, GoatTracker src/asm/ (Magnus Lind) | ' + gt.version + ' | Magnus Lind licence (non-commercial, non-profit) | licenses/exomizer-asm-MagnusLind.txt |',
    '| goatexport.wasm | src/asm/asmtab.c (Bison output), src/asm/lexyy.c (flex output) | ' + gt.version + ' | GPL with the Bison exception; flex output has no licence header | licenses/goattracker-GPL-2.0.txt |',
    '| goatexport.wasm | AuraGo glue (goatexport_glue.c, goat_check.c, goat_stubs.c, sd_vfs.*) | this repository | GPL-2.0-only | licenses/goattracker-GPL-2.0.txt |',
    '| all three | sd_abi.h, sd_common.c, sd_common.h | this repository | MIT | SPDX headers |',
    '| exported .sid/.prg files | GoatTracker playroutine player.s, altplayer.s (embedded by goatexport.wasm) | ' + gt.version + ' | free for any purpose (its own header) | licenses/goattracker-playroutine.txt |',
    '| sources.zip | Corresponding source of the three engines | this build | as its contents | README-SOURCES.txt inside |',
    '',
    'Licence decision L1 (2026-12-05): GoatTracker\'s src/asm/ (the Exomizer 2 assembler that .sid/.prg export needs) carries',
    'Magnus Lind\'s licence, which allows redistribution for any non-commercial, non-profit purpose. It is compiled only into',
    'goatexport.wasm, which contains GoatTracker code only. goat.wasm and sidplay.wasm contain no src/asm/ and no greloc.c.',
    'The licence applies to goatexport.wasm and to sources.zip\'s goattracker/src/asm/. Its full text:',
    '',
    '```text',
    magnusLindLicense(p.inputs.goattracker).trimEnd(),
    '```',
    '',
    'libsidplayfp and libresidfp: Copyright Leandro Nini, Antti Lankila, Dag Lem and contributors. GoatTracker 2: Copyright',
    'Lasse Oorni and contributors. The browser combinations containing the engines follow GPL terms; sources.zip holds their',
    'corresponding source. The full licence texts are in `licenses/`.',
    ''
  ].join('\n');
}

function writeArtefacts(outDir, built) {
  const p = built.sidplay.p;
  const texts = { ...licenseFiles(p), 'LICENSES.md': licensesMd(p) };
  for (const [name, text] of Object.entries(texts)) {
    const f = path.join(outDir, ...name.split('/'));
    mkdirp(path.dirname(f));
    fs.writeFileSync(f, lf(text));
  }
  fs.writeFileSync(path.join(outDir, SOURCES_ZIP), sourcesZip(p));
  const manifest = { schema: 1, abi: Abi.ABI_VERSION, toolchain: { emsdk: EMSDK_VERSION, exceptions: built.sidplay.eh.mode }, sources: SOURCES, engines: {}, files: {} };
  for (const engine of Object.keys(ENGINES)) manifest.engines[engine] = built[engine].info;
  const names = [...Object.values(ENGINES).map((e) => e.file), SOURCES_ZIP, ...Object.keys(texts)].sort();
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
  if (!fs.existsSync(mf)) throw new Error('missing ' + mf + '; run node scripts/build-sid-vendor.mjs');
  const manifest = JSON.parse(fs.readFileSync(mf, 'utf8'));
  if (manifest.abi !== Abi.ABI_VERSION) throw new Error('manifest ABI ' + manifest.abi + ' != ' + Abi.ABI_VERSION);
  if (manifest.toolchain.emsdk !== EMSDK_VERSION) throw new Error('manifest emsdk ' + manifest.toolchain.emsdk + ' != pinned ' + EMSDK_VERSION);
  if (JSON.stringify(manifest.sources) !== JSON.stringify(SOURCES)) throw new Error('manifest sources differ from tools/sid-wasm/sources.json; rebuild');
  for (const [name, rec] of Object.entries(manifest.files)) {
    const f = path.join(outDir, ...name.split('/'));
    if (!fs.existsSync(f)) throw new Error('Missing sid asset: ' + name);
    const b = fs.readFileSync(f);
    if (b.length !== rec.bytes || sha256(b) !== rec.sha256) throw new Error('Stale sid asset: ' + name);
  }
  const listed = new Set(Object.keys(manifest.files));
  for (const dir of ['', 'licenses']) {
    const abs = path.join(outDir, dir);
    if (!fs.existsSync(abs)) continue;
    for (const ent of fs.readdirSync(abs, { withFileTypes: true })) {
      if (!ent.isFile() || (dir === '' && ent.name === 'manifest.json')) continue;
      const rel = dir ? dir + '/' + ent.name : ent.name;
      if (!listed.has(rel)) throw new Error('Unlisted sid asset: ' + rel);
    }
  }
  for (const engine of Object.keys(ENGINES)) if (!manifest.engines[engine]) throw new Error('manifest lacks engine ' + engine);
  for (const [engine, rec] of Object.entries(manifest.engines)) {
    if (!ENGINES[engine]) throw new Error('manifest names unknown engine ' + engine);
    const info = checkWasm(engine, fs.readFileSync(path.join(outDir, rec.file)));
    if (JSON.stringify(info) !== JSON.stringify(rec)) throw new Error('manifest entry for ' + engine + ' does not match ' + rec.file);
  }
  checkSourcesZip(outDir);
  console.log('sid vendor check ok: ' + listed.size + ' files, engines ' + Object.keys(manifest.engines).join(', '));
}

async function rebuildCheck() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'aurago-sid-'));
  try {
    const manifest = await buildAll(path.join(tmp, 'out'), path.join(tmp, 'obj'));
    for (const name of [...Object.keys(manifest.files), 'manifest.json']) {
      const fresh = fs.readFileSync(path.join(tmp, 'out', ...name.split('/')));
      const committed = path.join(OUT, ...name.split('/'));
      if (!fs.existsSync(committed) || !fresh.equals(fs.readFileSync(committed))) throw new Error('Rebuild differs: ' + name);
    }
    console.log('sid rebuild check ok: ' + Object.keys(manifest.files).length + ' files byte-identical');
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

async function main() {
  ARGS = parseArgs(process.argv.slice(2));
  const outDir = ARGS.out || OUT;
  if (ARGS.mode === 'check') return check(outDir);
  if (ARGS.mode === 'toolchain') {
    const tc = toolchain();
    const eh = await exceptionFlags();
    console.log('emsdk ' + tc.version + ' ok; exceptions: ' + eh.mode + ' (' + eh.flags.join(' ') + ')');
    return;
  }
  if (ARGS.mode === 'rebuild-check') return rebuildCheck();
  if (ARGS.mode === 'verify-sources') return verifySources();
  const objRoot = path.join(CACHE, 'obj');
  if (ARGS.engine) {
    for (const engine of ARGS.engine === 'all' ? Object.keys(ENGINES) : [ARGS.engine]) await buildEngine(engine, outDir, objRoot);
    return;
  }
  const manifest = await buildAll(outDir, objRoot);
  console.log('sid vendor written: ' + Object.keys(manifest.files).length + ' files to ' + (fwd(path.relative(ROOT, outDir)) || '.'));
}

main().catch((err) => { console.error(err && err.stack ? err.stack : err); process.exit(1); });
```

**3.22 Toolchain and spike build:**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/build-sid-vendor.mjs --toolchain
```

Expected: `emsdk 7.0.1 ok; exceptions: legacy (-fwasm-exceptions -sWASM_LEGACY_EXCEPTIONS=1)`. `exnref` is also fine.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; New-Item -ItemType Directory -Force C:\disposable\sid-studio\spike | Out-Null; node scripts/build-sid-vendor.mjs --engine all --out C:\disposable\sid-studio\spike
```

Expected output:
- `building sidplay (55 units)`, `building goat (32 units)` and `building goatexport (23 units)`;
- for each engine, a line `<file>: N bytes, imports: ...`.

If a download fails, run the printed `curl -L --create-dirs -o ...` command and repeat. Never add headers.

If goatexport fails on an unsupported import (for example a `tag` import for `__c_longjmp`) or on a SjLj link error:
1. Set `const GOAT_SJLJ = false;` in `scripts/build-sid-vendor.mjs` and rebuild.
2. The exit trap then is `proc_exit`. Plan 0 allows this; report it to the controller.

- [ ] **Step 4: Run it and see it pass**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node tools/sid-wasm/goat-spike.mjs --dir C:\disposable\sid-studio\spike; node tools/sid-wasm/goat-spike.mjs --dir C:\disposable\sid-studio\spike --record
```

Expected output:
- `goat spike: GO`;
- three `ok` lines (goat rms, export bytes, sidplay rms) and `exit trap: setjmp/longjmp (GOAT_SJLJ=true)`;
- then `recorded in tools/sid-wasm/README.md`.

**Report the verdict to the controller.** On `NO-GO`:
- keep going only far enough to commit;
- the controller stops plan 1 here and asks the user how the editor continues (spec 13);
- `sidplay.wasm` can still ship.

- [ ] **Step 5: GitNexus + commit**

This task creates only new files, so no impact step is needed.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add tools/sid-wasm scripts/build-sid-vendor.mjs ui/js/desktop/apps/synth-studio-sid-abi.js; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
```

The result must not be `partial` or `truncated`; if it is, run it again.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git commit -m "build(sid): GoatTracker spike, SID engine glue, build script and JS ABI" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tools/sid-wasm scripts/build-sid-vendor.mjs ui/js/desktop/apps/synth-studio-sid-abi.js
```

---

### Task 2: Node tests, repository wiring and the full vendor build

**Files:**
- Create: `scripts/test-synth-studio-sid.mjs`, `ui/js/vendor/sid/*` (generated)
- Modify: `.gitattributes:72`, `.gitignore:122`, `package.json:17`
- Test: `scripts/test-synth-studio-sid.mjs`

- [ ] **Step 1: Write the failing test** — `scripts/test-synth-studio-sid.mjs`:

```js
#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Synth Studio SID Node tests (plan 0 section 4): one async section per plan, each called from main().
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const VENDOR = path.join(ROOT, 'ui', 'js', 'vendor', 'sid');
const RATE = 48000;
const lf = (s) => s.replace(/\r\n/g, '\n');
const readText = (rel) => lf(fs.readFileSync(path.isAbsolute(rel) ? rel : path.join(ROOT, rel), 'utf8'));
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

function loadUmd(file) {
    const mod = { exports: {} };
    new Function('module', 'exports', fs.readFileSync(path.isAbsolute(file) ? file : path.join(ROOT, file), 'utf8'))(mod, mod.exports);
    return mod.exports;
}

function rms(buf, from) {
    let s = 0, n = 0;
    for (let i = from || 0; i < buf.length; i++) { s += buf[i] * buf[i]; n++; }
    return Math.sqrt(s / Math.max(1, n));
}

function render(eng, h, seconds) {
    const total = Math.round(seconds * RATE), out = new Float32Array(total * 2);
    for (let done = 0; done < total;) {
        const n = Math.min(4096, total - done);
        out.set(eng.render(h, n).out, done * 2);
        done += n;
    }
    return out;
}

// Hand-built GTS5 song (same as tools/sid-wasm/goat-spike.mjs): one subtune, voice c plays pattern c,
// instrument 1 is a saw, patterns have 16 rows. Pattern 0 data starts at byte 149; voice 0's length byte is at 101.
function gts5(o) {
    const restart = o && typeof o.restart === 'number' ? o.restart : 0;
    const out = [];
    const str = (s) => { for (let i = 0; i < 32; i++) out.push(i < s.length ? s.charCodeAt(i) : 0); };
    out.push(71, 84, 83, 53);
    str('Spike Song'); str('AuraGo'); str('2026 Test');
    out.push(1);
    for (let c = 0; c < 3; c++) out.push(2, c, 0xff, c === 1 ? restart : 0);
    out.push(1, 0x00, 0xf0, 1, 0, 0, 0, 0, 0x02, 0x09);
    for (let i = 0; i < 16; i++) out.push(i < 3 ? 'Saw'.charCodeAt(i) : 0);
    out.push(2, 0x21, 0xff, 0x00, 0x00, 0, 0, 0);
    out.push(3);
    for (const note of [0x90, 0x94, 0x97]) {
        out.push(17);
        for (let r = 0; r < 16; r++) out.push(...(r % 4 === 0 ? [note, 1, 0, 0] : [0xbd, 0, 0, 0]));
        out.push(0xff, 0, 0, 0);
    }
    return Uint8Array.from(out);
}

const throwsCode = (fn, code, label) => assert.throws(fn, (e) => e && e.code === code, label + ' should throw code ' + code);

// ---- plan 1: engines --------------------------------------------------------------------------

async function p1Abi(Abi) {
    assert.equal(Abi.ABI_VERSION, 1);
    assert.equal(Abi.ERR.EXPORT, -7);
    assert.equal(Abi.ERR.ABI, -103);
    assert.equal(Abi.INFO.EFF_MODEL, 18);
    assert.equal(Abi.STR.VERSION, 9);
    assert.ok(Abi.isSidBytes(Uint8Array.from([80, 83, 73, 68])) && Abi.isSidBytes(Uint8Array.from([82, 83, 73, 68])));
    assert.ok(!Abi.isSidBytes(Uint8Array.from([71, 84, 83, 53])));
    assert.ok(Abi.isGoatSong(Uint8Array.from([71, 84, 83, 53])) && Abi.isGoatSong(Uint8Array.from([71, 84, 83, 33])));
    assert.ok(!Abi.isGoatSong(Uint8Array.from([71, 84, 83, 54])));
    const ctl = Abi.goatCtl({ model: 2, fineVibrato: false });
    assert.deepEqual(ctl.map((x) => x[0]), [1, 2, 4, 5, 6, 9, 10, 11, 12, 13]);
    assert.equal(ctl[0][1], 2);
    assert.equal(ctl[7][1], 0);
    assert.equal(ctl[6][1], 0x0f00);
    const mem = new WebAssembly.Memory({ initial: 1 });
    const logs = [];
    const imp = Abi.wasiImports(() => mem, { log: (s) => logs.push(s) });
    const dv = new DataView(mem.buffer);
    new Uint8Array(mem.buffer).set([104, 105], 100);
    dv.setUint32(200, 100, true); dv.setUint32(204, 2, true);
    assert.equal(imp.wasi_snapshot_preview1.fd_write(1, 200, 1, 300), 0);
    assert.equal(dv.getUint32(300, true), 2);
    assert.deepEqual(logs, ['hi']);
    assert.equal(imp.wasi_snapshot_preview1.fd_read(0, 0, 0, 304), 0);
    assert.equal(dv.getUint32(304, true), 0);
    imp.wasi_snapshot_preview1.clock_time_get(0, 0n, 320);
    assert.equal(dv.getBigUint64(320, true), 946684800000n * 1000000n);
    const a = Abi.wasiImports(() => mem, {}), b = Abi.wasiImports(() => mem, {});
    a.wasi_snapshot_preview1.random_get(400, 8);
    const first = new Uint8Array(mem.buffer, 400, 8).slice();
    b.wasi_snapshot_preview1.random_get(400, 8);
    assert.deepEqual(new Uint8Array(mem.buffer, 400, 8).slice(), first);
    throwsCode(() => imp.wasi_snapshot_preview1.proc_exit(1), Abi.ERR.EXIT, 'proc_exit');
    throwsCode(() => imp.env._abort_js(), Abi.ERR.INTERNAL, '_abort_js');
}

async function p1Check() {
    const res = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'build-sid-vendor.mjs'), '--check'], { encoding: 'utf8', windowsHide: true });
    assert.equal(res.status, 0, 'vendor --check failed: ' + res.stderr + res.stdout);
    assert.match(res.stdout, /sid vendor check ok: \d+ files, engines sidplay, goat, goatexport/);
    const m = JSON.parse(fs.readFileSync(path.join(VENDOR, 'manifest.json'), 'utf8'));
    assert.equal(m.toolchain.emsdk, '7.0.1');
    assert.ok(!m.engines.goat.exports.includes('sd_gt_export'), 'L1: goat.wasm exports sd_gt_export');
    assert.ok(!m.engines.sidplay.exports.includes('sd_gt_export'), 'L1: sidplay.wasm exports sd_gt_export');
    assert.ok(m.engines.goatexport.exports.includes('sd_gt_export') && !m.engines.goatexport.exports.includes('sd_render'));
}

async function p1Goat(Abi) {
    const bytes = fs.readFileSync(path.join(VENDOR, 'goat.wasm'));
    const song = gts5();
    let eng = Abi.instantiateSync(bytes);
    let h = eng.create(RATE);
    assert.equal(eng.id, 2);
    throwsCode(() => eng.create(RATE), Abi.ERR.ARG, 'second goat handle');
    eng.loadSong(h, song);
    assert.deepEqual(Array.from(eng.saveSong(h)), Array.from(song), 'GTS5 save round-trip');
    eng.setCell(h, 0, 1, 0x95, 1, 0, 0);
    let saved = eng.saveSong(h);
    assert.equal(saved[153], 0x95);
    assert.equal(saved[154], 1);
    eng.setOrder(h, 0, 0, Uint8Array.from([0, 1]), 0);
    saved = eng.saveSong(h);
    assert.equal(saved.length, song.length + 1);
    assert.equal(saved[101], 3);
    eng.loadSong(h, song);
    assert.equal(eng.string(h, Abi.STR.TITLE), 'Spike Song');
    assert.equal(eng.string(h, Abi.STR.AUTHOR), 'AuraGo');
    assert.equal(eng.string(h, Abi.STR.RELEASED), '2026 Test');
    assert.equal(eng.string(h, Abi.STR.FORMAT), 'GTS5');
    assert.equal(eng.string(0, Abi.STR.EXTENSIONS), 'sng');
    assert.equal(eng.string(0, Abi.STR.VERSION), 'GoatTracker 2.77, libresidfp 1.3.0');
    assert.equal(eng.md5(h), null);
    assert.equal(eng.info(h, Abi.INFO.SUBTUNES), 1);
    assert.equal(eng.info(h, Abi.INFO.SIDS), 1);
    assert.equal(eng.info(h, 99), null);
    assert.equal(eng.getCtl(h, Abi.CTL.MODEL), 1);
    assert.equal(eng.getCtl(h, Abi.CTL.GT_ADPARAM), 0x0f00);
    assert.equal(eng.getCtl(h, Abi.CTL.DIGI_BOOST), null);
    throwsCode(() => eng.setCtl(h, Abi.CTL.DIGI_BOOST, 1), Abi.ERR.UNSUPPORTED, 'goat DIGI_BOOST');
    throwsCode(() => eng.setCtl(h, Abi.CTL.MODEL, 0), Abi.ERR.RANGE, 'goat MODEL 0');
    throwsCode(() => eng.setCell(h, 0, 16, 0x90, 1, 0, 0), Abi.ERR.RANGE, 'row past the pattern');
    throwsCode(() => eng.setInstrument(h, 1, new Uint8Array(24)), Abi.ERR.ARG, 'short instrument');
    throwsCode(() => eng.setOrder(h, 0, 0, Uint8Array.from([0, 0xff]), 0), Abi.ERR.ARG, 'order with 0xFF');
    throwsCode(() => eng.loadSong(h, Uint8Array.from([1, 2, 3, 4, 5])), Abi.ERR.FORMAT, 'garbage song');
    assert.match(eng.string(h, Abi.STR.ERROR), /GoatTracker/);
    throwsCode(() => eng.exportSong(h, 'sid'), Abi.ERR.NO_EXPORT, 'exportSong on goat');
    eng.playSong(h, 0, -1, 0);
    const out = render(eng, h, 1);
    assert.ok(rms(out) > 0.01, 'goat playback is silent');
    const st = eng.state(h);
    assert.equal(st.playing, true);
    assert.deepEqual(st.voices.map((v) => v.pattern), [0, 1, 2]);
    assert.equal(st.tempo, 6);
    eng.setVoiceMute(h, 0, 0, true);
    render(eng, h, 0.05);
    assert.ok(eng.regs(h)[4] & 0x20, 'register view keeps the unmasked saw bit');
    throwsCode(() => eng.setVoiceMute(h, 1, 0, true), Abi.ERR.RANGE, 'goat SID 2');
    eng.setVoiceMute(h, 0, 0, false);
    eng.setCtl(h, Abi.CTL.LENGTH_MS, 100);
    assert.equal(eng.render(h, 4096).frames, 4096);
    assert.equal(eng.render(h, 4096).frames, 704);
    assert.equal(eng.render(h, 4096).frames, 0);
    assert.equal(eng.isEnded(h), true);
    eng.destroy(h);

    eng = Abi.instantiateSync(bytes);
    h = eng.create(RATE);
    eng.loadSong(h, song);
    render(eng, h, 0.5);
    const base = rms(render(eng, h, 0.25));
    eng.jam(h, 0, 0x90, 1);
    const jam = rms(render(eng, h, 0.25));
    assert.ok(jam > 0.01 && jam > base * 10, 'jam while stopped: ' + jam + ' vs ' + base);

    eng = Abi.instantiateSync(bytes);
    h = eng.create(RATE);
    eng.loadSong(h, song);
    throwsCode(() => eng.passMs(h, 5), Abi.ERR.STATE, 'passMs on an empty subtune');
    const ms = eng.passMs(h, 0);
    assert.ok(ms >= 1800 && ms <= 2100, 'passMs ' + ms);

    const digest = () => {
        const e = Abi.instantiateSync(bytes), hh = e.create(RATE);
        e.loadSong(hh, song); e.playSong(hh, 0, -1, 0);
        return sha256(Buffer.from(render(e, hh, 0.5).buffer));
    };
    assert.equal(digest(), digest(), 'goat output is not deterministic');
}

async function p1GoatExport(Abi) {
    const bytes = fs.readFileSync(path.join(VENDOR, 'goatexport.wasm'));
    let eng = Abi.instantiateSync(bytes);
    let h = eng.create(RATE);
    assert.equal(eng.id, 3);
    throwsCode(() => eng.render(h, 128), Abi.ERR.NO_EXPORT, 'render on goatexport');
    throwsCode(() => eng.exportSong(h, 'sid'), Abi.ERR.STATE, 'export without a song');
    assert.equal(eng.string(0, Abi.STR.VERSION), 'GoatTracker 2.77 relocator');
    eng.loadSong(h, gts5());
    assert.equal(eng.info(h, Abi.INFO.SUBTUNES), 1);
    throwsCode(() => eng.setCtl(h, Abi.CTL.LENGTH_MS, 10), Abi.ERR.UNSUPPORTED, 'goatexport LENGTH_MS');
    eng.setCtls(h, Abi.goatCtl({}));
    const sid = eng.exportSong(h, 'sid');
    assert.ok(Abi.isSidBytes(sid));
    assert.equal(Buffer.from(sid.subarray(0x16, 0x16 + 10)).toString('latin1'), 'Spike Song');
    const prg = eng.exportSong(h, 'prg');
    assert.deepEqual([prg[0], prg[1]], [0x00, 0x10]);
    throwsCode(() => eng.exportSong(h, 'bin'), Abi.ERR.RANGE, 'format bin');
    throwsCode(() => eng.exportSong(h, 'sid', { playerAddr: 0x1001 }), Abi.ERR.RANGE, 'unaligned player address');
    throwsCode(() => eng.exportSong(h, 'sid', { zeroPage: 1 }), Abi.ERR.RANGE, 'zero page 1');
    throwsCode(() => eng.exportSong(h, 'sid', { options: 1 }), Abi.ERR.RANGE, 'option bit 0');

    eng = Abi.instantiateSync(bytes);
    h = eng.create(RATE);
    eng.loadSong(h, gts5({ restart: 1 }));
    throwsCode(() => eng.exportSong(h, 'sid'), Abi.ERR.EXPORT, 'illegal restart position');
    assert.match(eng.string(h, Abi.STR.ERROR), /RESTART/);
    return sid;
}

async function p1Sidplay(Abi, sid) {
    const bytes = fs.readFileSync(path.join(VENDOR, 'sidplay.wasm'));
    const eng = Abi.instantiateSync(bytes);
    const h = eng.create(RATE);
    assert.equal(eng.id, 1);
    assert.equal(eng.string(0, Abi.STR.EXTENSIONS), 'sid,psid,rsid,mus,str,prg,p00');
    throwsCode(() => eng.setRoms(h, new Uint8Array(100), null), Abi.ERR.ARG, 'short KERNAL');
    eng.setRoms(h, null, null);
    throwsCode(() => eng.load(h, Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8]), { name: 'junk.sid' }), Abi.ERR.FORMAT, 'garbage SID');
    assert.ok(eng.string(h, Abi.STR.ERROR).length > 0);
    eng.load(h, sid, { name: 'song.sid' });
    const info = Abi.readInfo(eng, h);
    assert.match(info.format, /PSID/);
    assert.match(info.md5, /^[0-9a-f]{32}$/);
    assert.equal(info.title, 'Spike Song');
    assert.equal(info.subtunes, 1);
    assert.equal(info.sids, 1);
    const paused = eng.render(h, 512);
    assert.equal(paused.frames, 512);
    assert.equal(rms(paused.out), 0);
    eng.setPlaying(h, true);
    const loud = rms(render(eng, h, 1), Math.round(0.75 * RATE) * 2);
    assert.ok(loud > 0.01, 'sidplay playback is silent');
    for (let v = 0; v < 3; v++) eng.setVoiceMute(h, 0, v, true);
    const quiet = rms(render(eng, h, 0.5), Math.round(0.25 * RATE) * 2);
    assert.ok(quiet < loud * 0.25, 'mute: ' + quiet + ' vs ' + loud);
    for (let v = 0; v < 3; v++) eng.setVoiceMute(h, 0, v, false);
    throwsCode(() => eng.setCtl(h, Abi.CTL.GT_MULTIPLIER, 1), Abi.ERR.UNSUPPORTED, 'sidplay GT ctl');
    eng.setCtl(h, Abi.CTL.MODEL, 2);
    assert.equal(eng.info(h, Abi.INFO.EFF_MODEL), 2);
    assert.equal(eng.info(h, Abi.INFO.POSITION_MS), 0);
    eng.setCtl(h, Abi.CTL.LENGTH_MS, 50);
    assert.equal(eng.render(h, 4096).frames, 2400);
    assert.equal(eng.isEnded(h), true);
}

async function p1Readme() {
    assert.match(readText('tools/sid-wasm/README.md'), /## GoatTracker spike \(plan 1\)\n\nVerdict: GO/);
}

async function p1Engines() {
    const Abi = loadUmd('ui/js/desktop/apps/synth-studio-sid-abi.js');
    await p1Abi(Abi);
    await p1Check();
    await p1Goat(Abi);
    const sid = await p1GoatExport(Abi);
    await p1Sidplay(Abi, sid);
    await p1Readme();
    console.log('  p1Engines ok');
}

async function main() {
    await p1Engines();
    console.log('synth-studio-sid: all checks passed');
}

main().catch((err) => { console.error(err); process.exit(1); });
```

- [ ] **Step 2: Run it and see it fail**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs
```

Expected: an `AssertionError` from `p1Check` with `vendor --check failed: ... missing ...manifest.json; run node scripts/build-sid-vendor.mjs`, exit code 1.

- [ ] **Step 3: Implement**

3.1 Make sure the three shared files are clean. Each command must print nothing and exit 0. If one is dirty, do not edit it; report to the controller.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --quiet -- .gitattributes; $LASTEXITCODE; git diff --quiet -- .gitignore; $LASTEXITCODE; git diff --quiet -- package.json; $LASTEXITCODE
```

Expected: `0` three times.

3.2 `.gitattributes`: insert after line 72 (`ui/js/desktop/apps/tracker-demos/*.mod binary`), before `internal/desktop/bundled_apps/nasscad/** text=auto eol=lf -whitespace`:

```
tools/sid-wasm/** text eol=lf
tools/sid-content/** text eol=lf
ui/js/vendor/sid/*.wasm binary
ui/js/vendor/sid/*.zip binary
ui/js/vendor/sid/roms/*.bin binary
ui/js/vendor/sid/hvsc/*.sid binary
ui/js/desktop/apps/sid-demos/*.sng binary
ui/js/desktop/apps/sid-demos/*.sid binary
```

3.3 `.gitignore`: insert after line 122 (`!ui/js/vendor/tracker/**/*.bin`), before the blank line and `# Audit reports`:

```
!ui/js/vendor/sid/
!ui/js/vendor/sid/**/
!ui/js/vendor/sid/**/*.bin
```

3.4 `package.json` line 17 becomes:

```json
    "test:synth-studio": "node scripts/test-synth-studio-audio.mjs && node scripts/test-synth-studio-designer.mjs && node scripts/test-synth-studio-controls.mjs && node scripts/test-synth-studio-curves.mjs && node scripts/test-synth-studio-audio-clips.mjs && node scripts/test-synth-studio-rb338.mjs && node scripts/test-synth-studio-tracker.mjs && node scripts/test-synth-studio-sid.mjs",
```

3.5 Full vendor build:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/build-sid-vendor.mjs
```

Expected: the three `building ...` blocks (objects come from the cache), then `sid vendor written: 11 files to ui/js/vendor/sid`.

- [ ] **Step 4: Run it and see it pass**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs; npm run test:synth-studio
```

Expected:
- the SID script prints `  p1Engines ok` and `synth-studio-sid: all checks passed`;
- the npm run ends with that same line and exit code 0.

- [ ] **Step 5: GitNexus + commit**

No existing function is edited (config files and new files only), so no impact step is needed.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add ui/js/vendor/sid scripts/test-synth-studio-sid.mjs .gitattributes .gitignore package.json; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
```

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff -- .gitattributes .gitignore package.json && git commit -m "build(sid): SID engines vendor build, manifest, licences and Node tests" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- ui/js/vendor/sid scripts/test-synth-studio-sid.mjs .gitattributes .gitignore package.json
```

---

### Task 3: THIRD_PARTY_NOTICES engines entry

**Files:**
- Modify: `licences/THIRD_PARTY_NOTICES.md:113-114` (insert after the blank line 113, before `## Browser Linux (unkernel)`), `scripts/test-synth-studio-sid.mjs` (`p1Engines`, new `p1Notices`)
- Test: `scripts/test-synth-studio-sid.mjs`

- [ ] **Step 1: Write the failing test**

1. Impact check before editing `p1Engines`:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "p1Engines" --direction upstream --repo .
```

   - Report the callers and the risk. The expected caller is only `main` in the same file.
   - `UNKNOWN` is unresolved. Confirm it with `Select-String -Path scripts\*.mjs -Pattern 'p1Engines'`; only `scripts/test-synth-studio-sid.mjs` may match.
   - Warn on HIGH or CRITICAL.

2. Check the shared files are clean (both print `0`):

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --quiet -- scripts/test-synth-studio-sid.mjs; $LASTEXITCODE; git diff --quiet -- licences/THIRD_PARTY_NOTICES.md; $LASTEXITCODE
```

3. Add this function above `async function p1Engines()`:

```js
async function p1Notices() {
    const notices = readText('licences/THIRD_PARTY_NOTICES.md');
    const head = notices.indexOf('## Synth Studio — SID engines (libsidplayfp, libresidfp, GoatTracker 2)');
    assert.ok(head >= 0, 'NOTICES lacks the SID engines section');
    assert.ok(head < notices.indexOf('## Browser Linux (unkernel)'), 'SID engines section must come before Browser Linux');
    const section = notices.slice(head, notices.indexOf('\n## ', head + 10));
    assert.match(section, /goatexport\.wasm/);
    assert.match(section, /--verify-sources/);
    for (const line of readText('ui/js/vendor/sid/licenses/exomizer-asm-MagnusLind.txt').split('\n').map((l) => l.trim()).filter(Boolean)) {
        assert.ok(section.includes(line), 'NOTICES lacks the Magnus Lind line: ' + line);
    }
}
```

4. In `p1Engines`, add `    await p1Notices();` after `    await p1Readme();`.

- [ ] **Step 2: Run it and see it fail**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs
```

Expected: `AssertionError [ERR_ASSERTION]: NOTICES lacks the SID engines section`, exit code 1.

- [ ] **Step 3: Implement** — insert this block into `licences/THIRD_PARTY_NOTICES.md`. It goes after line 113 (the blank line after the UADE section) and before `## Browser Linux (unkernel)`, and ends with one blank line:

````markdown
## Synth Studio — SID engines (libsidplayfp, libresidfp, GoatTracker 2)

Synth Studio's SID mode plays and edits C64 SID music with three WebAssembly
engines that `scripts/build-sid-vendor.mjs` builds from pinned sources
(`tools/sid-wasm/sources.json`, SHA-256 checked):

- `ui/js/vendor/sid/sidplay.wasm`: libsidplayfp 3.1.2
  (https://github.com/libsidplayfp/libsidplayfp) with libresidfp 1.3.0
  (https://github.com/libsidplayfp/libresidfp), both GNU GPL version 2 or
  later, Copyright Leandro Nini, Antti Lankila, Dag Lem and contributors. It
  includes libsidplayfp's bundled hashlib md5 (MIT).
- `ui/js/vendor/sid/goat.wasm`: the song model and playroutine of GoatTracker
  2.77 (https://sourceforge.net/projects/goattracker2/, Copyright Lasse Oorni
  and contributors, GNU GPL version 2) with libresidfp 1.3.0. It contains no
  relocator and no assembler.
- `ui/js/vendor/sid/goatexport.wasm`: only GoatTracker 2.77 code (song model,
  relocator `greloc.c`, the Exomizer 2 assembler `src/asm/`), no SID emulation.
  It does the `.sid`/`.prg` export.

AuraGo's glue (`tools/sid-wasm/glue/`) uses the licence of the code it is linked
with: GPL-2.0-or-later for `sidplay_glue.cpp`, `sd_vfs.*`, `sd_residfp.*` and
`gen/`; GPL-2.0-only for `goat_glue.c`, `goatexport_glue.c`, `goat_check.c` and
`goat_stubs.c`. `sd_abi.h`, `sd_common.*`, the JavaScript ABI module and the
build script are MIT. The browser combinations containing the engines follow
GPL terms. The corresponding source ships as `ui/js/vendor/sid/sources.zip`
(upstream sources, patch, glue, export lists, build script);
`node scripts/build-sid-vendor.mjs --verify-sources` rebuilds the three engines
from it byte for byte. The licence texts are in `ui/js/vendor/sid/LICENSES.md`
and `ui/js/vendor/sid/licenses/`. Nothing of it is linked into the Go binaries.

Licence decision L1 (2026-12-05): GoatTracker's `src/asm/` carries Magnus Lind's
licence below. It allows redistribution only for non-commercial, non-profit
purposes. It applies to `goatexport.wasm` and to `sources.zip`'s
`goattracker/src/asm/` only; `goat.wasm` and `sidplay.wasm` contain no
`src/asm/` and no `greloc.c`. `src/asm/asmtab.c` is Bison output (GPL with the
Bison exception) and `src/asm/lexyy.c` is flex output.

```text
Copyright (c) 2002 2005 Magnus Lind.

This software is provided 'as-is', without any express or implied warranty.
In no event will the authors be held liable for any damages arising from
the use of this software.

Permission is granted to anyone to use this software, alter it and re-
distribute it freely for any non-commercial, non-profit purpose subject to
the following restrictions:

  1. The origin of this software must not be misrepresented; you must not
  claim that you wrote the original software. If you use this software in a
  product, an acknowledgment in the product documentation would be
  appreciated but is not required.

  2. Altered source versions must be plainly marked as such, and must not
  be misrepresented as being the original software.

  3. This notice may not be removed or altered from any distribution.

  4. The names of this software and/or it's copyright holders may not be
  used to endorse or promote products derived from this software without
  specific prior written permission.
```

Exported `.sid`/`.prg` files embed GoatTracker's playroutine (`player.s`,
`altplayer.s`). Its header says: "This playroutine source code does not fall
under the GPL license! Use it, or song binaries created from it freely for any
purpose, commercial or noncommercial."

````

- [ ] **Step 4: Run it and see it pass**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs
```

Expected: `  p1Engines ok`, then `synth-studio-sid: all checks passed`.

- [ ] **Step 5: GitNexus + commit**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add licences/THIRD_PARTY_NOTICES.md scripts/test-synth-studio-sid.mjs; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
```

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff -- licences/THIRD_PARTY_NOTICES.md scripts/test-synth-studio-sid.mjs && git commit -m "docs(sid): third-party notices for the SID engines and licence decision L1" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- licences/THIRD_PARTY_NOTICES.md scripts/test-synth-studio-sid.mjs
```

---

### Task 4: Final verification and measurements

**Files:**
- Modify: `tools/sid-wasm/README.md` (section `## Measurements (plan 1)`, written by the spike script), `scripts/test-synth-studio-sid.mjs` (`p1Engines`, new `p1Measurements`)
- Test: `scripts/test-synth-studio-sid.mjs`

- [ ] **Step 1: Write the failing test**

1. Impact check before editing `p1Engines`. Report as in Task 3; confirm `UNKNOWN` with `Select-String`.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "p1Engines" --direction upstream --repo .
```

2. Check `scripts/test-synth-studio-sid.mjs` is clean: `git diff --quiet -- scripts/test-synth-studio-sid.mjs; $LASTEXITCODE` prints `0`.

3. Add above `async function p1Engines()`:

```js
async function p1Measurements() {
    const readme = readText('tools/sid-wasm/README.md');
    const at = readme.indexOf('## Measurements (plan 1)');
    assert.ok(at >= 0, 'README lacks the measurements section');
    const section = readme.slice(at, (readme.indexOf('\n## ', at + 5) + 1 || readme.length + 1) - 1);
    assert.ok(!/Not measured yet/.test(section), 'measurements not recorded');
    for (const name of ['sidplay.wasm', 'goat.wasm', 'goatexport.wasm']) assert.ok(section.includes('| ' + name + ' |'), 'measurements lack ' + name);
}
```

4. In `p1Engines`, add `    await p1Measurements();` after `    await p1Notices();`.

- [ ] **Step 2: Run it and see it fail**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs
```

Expected: `AssertionError [ERR_ASSERTION]: measurements not recorded`, exit code 1.

- [ ] **Step 3: Implement** — run the verifications and record the measurements:

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/build-sid-vendor.mjs --check; node scripts/build-sid-vendor.mjs --rebuild-check; node scripts/build-sid-vendor.mjs --verify-sources
```

Expected:
- `sid vendor check ok: 11 files, engines sidplay, goat, goatexport`;
- `sid rebuild check ok: 11 files byte-identical`;
- `sid sources check ok: rebuilt from sources.zip byte-identical (sidplay.wasm N bytes, goat.wasm N bytes, goatexport.wasm N bytes)`.

A failure is a plan 1 bug. Use the debug-agent, fix it, rebuild with `node scripts/build-sid-vendor.mjs`, and repeat.

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node tools/sid-wasm/goat-spike.mjs --dir ui/js/vendor/sid --record --measure
```

Expected: `goat spike: GO`, then `recorded in tools/sid-wasm/README.md`. The README now has a table with the three engines.

If the table note says a render took more than 500 ms per second of audio, tell the controller. The fix is outside this plan's tasks:
- set `SD_SAMPLING_RESAMPLE` to 0 in `glue/sd_common.h`;
- do a full rebuild;
- re-run Tasks 2 and 4.

- [ ] **Step 4: Run it and see it pass**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; npm run test:synth-studio
```

Expected: ends with `synth-studio-sid: all checks passed`, exit code 0.

- [ ] **Step 5: GitNexus + commit**

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add tools/sid-wasm/README.md scripts/test-synth-studio-sid.mjs; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
```

```powershell
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff -- scripts/test-synth-studio-sid.mjs && git commit -m "test(sid): record engine sizes and render times, verify sources" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- tools/sid-wasm/README.md scripts/test-synth-studio-sid.mjs
```

---

## Self-review

**Spec coverage**

| Spec section | Covered by |
|---|---|
| 3.1-3.6 (engines, C ABI, wasm EH, JS ABI, determinism, sizes) | Task 1 (glue, script, ABI); Task 2 (build, tests); Task 4 (measurements, rebuild) |
| 4 (GoatTracker integration, export, stubs) | Task 1 |
| 9.2 / 10.12 (licences, `THIRD_PARTY_NOTICES`, `sources.zip`) | Tasks 2 and 3 |
| 10.6 (`.gitattributes`) and 10.10 (vendor layout, `--check`) | Task 2 |
| 11 (corrupt input, export failure) | Task 1: `goat_check.c`, the FORMAT and EXPORT paths. Task 2 tests garbage songs, garbage SIDs and a bad restart |
| 12 (engine smoke tests) | Task 2 |
| 13 (slice 1, no-go) | Task 1, Step 4 |
| 14 (spike risk, autotools, CPU measurement) | Task 1: hand-written `gen/`, spike. Task 4: render times |

Plan 0 section 3i is covered as follows:
- `--check` with L1, `--rebuild-check`, `--verify-sources` and `--toolchain`;
- `--engine`, which also accepts `all`;
- the `sources.zip` layout.

**Placeholder scan:** no TBD, TODO or "similar to" text. Every file is shown in full. The only exceptions are copied verbatim artefacts with exact sources: `sd_abi.h` is plan 0 3a, and `gen/*` are the probe files.

**Name consistency:**
- These match plan 0: ABI names and values, `SynthStudioSidAbi` exports, `ERR` codes, `INFO`/`STR`/`CTL`, the manifest shape, `AURAGO_SID_CACHE` / `AURAGO_SID_JOBS`, file names, the test section `p1Engines`, and the closing line.
- New names are marked below.

## Notes for the controller

1. **Gen header path.** It is `tools/sid-wasm/glue/gen/`, following plan 0. The slice note said `tools/sid-wasm/gen/`.

2. **New files (new in plan 1):**
   - `glue/sd_common.h`: io, error and `SD_SAMPLING_RESAMPLE` switch;
   - `glue/goat_check.h` / `goat_check.c`: `.sng` bounds check before `loadsong()`, which trusts every count, plus the VFS load wrapper and the subtune count;
   - the test helpers `p1Abi`, `p1Check`, `p1Goat`, `p1GoatExport`, `p1Sidplay`, `p1Readme`, `p1Notices`, `p1Measurements`.

3. **VFS redirects only `fopen` and `fclose`.** Plan 0 said "and its siblings". Reads use `fmemopen` and writes use `open_memstream`, so `fread`/`fwrite`/`fseek`/`ftell` stay libc. Not verified at runtime in this environment.

4. **Patch.** `greloc.c` gets one patch, so `STDOUT`/`STDERR` are variables. Export errors (`printtextc` goes to `fputs(STDERR)`) are captured into `SD_STR_ERROR`.

5. **`gplay.c` is compiled into `goatexport.wasm`.** It is needed by `stopsong` in greloc/`clearsong` and by `playtestnote` in ginstr/gtable. The relocator-only greloc arrays (`pattused`, `instrused`, `tableused`, `tableerror`) are stubbed in `goat.wasm`.

6. **Residual GTS! risk.** The arpeggio conversion in `loadsong()` can still read past a wave table that has no jump. That is a read-only out-of-bounds read, which may trap; the engine is then discarded.

7. **State definitions** (plan 0 left them open):
   - `order` is `songptr-1`, or `songptr` when the previous entry is a repeat;
   - `row` is `pattptr/4-1`, or the last row at the end mark;
   - `tempo` is GoatTracker's stored `tempo+1`, so 6 means 6 ticks;
   - `GoatState.playing` is a boolean.

8. **Muting and filter.** In goat, FILTER and mute are register masks (`$17 & 0xF0`, control `& 0x0E`), which mirrors libsidplayfp's `sidemu`. libsidplayfp's `mute(sid, voice, true)` mutes; its doc comment says the opposite. sidplay mutes take effect at the tune's next control-register write.

9. **Glue behaviour details:**
   - `play_song`, `play_patterns` and `pass_ms` return `SD_E_STATE` when any voice of the subtune has an empty order list;
   - goat `set_playing(1)` after the end restarts the subtune;
   - sidplay skips unchanged MODEL/CLOCK/DIGI values;
   - goat info also reports START_SUBTUNE 0, SUBTUNE, EFF_* (the control values) and POSITION_MS;
   - EXTENSIONS and VERSION work with a NULL handle in all engines;
   - the ERROR string is cleared on success;
   - `goatexport.wasm` also allows only one live handle (GoatTracker globals);
   - `pass_ms` counts frames after the init frame until all three voices took their LOOPSONG jump. It returns early if the song stops.

10. **JS `setCtls` skips `SD_E_UNSUPPORTED` results.** Other errors still throw. This lets `goatCtl(settings)` be sent to goatexport, which rejects the curves. Plans 2a and 5 can rely on it.

11. **Build script:**
    - exact `sd_*` export-set check per engine;
    - `--engine all`, plus `--sources-dir` (used by `--verify-sources`);
    - no `INITIAL_MEMORY` flag;
    - libsidplayfp's unused builders and STILview are left out of the work tree and `sources.zip`;
    - all source text is normalised to LF so archive builds and zip builds match;
    - the Magnus Lind text is extracted from `src/asm/membuf.c`, and the playroutine notice from `player.s`;
    - `gen/siddefs-fp.h` keeps its upstream GPL notice, with an SPDX line added.

12. **The libresidfp list has 20 files.** Plan 0 and the probe say 19 but list 20, including `version.cc`.

13. **Spike scope.** The spike uses the full sidplay glue, not a minimal one. The optional GoatTracker `examples/` tests from the cached zip are not added (lean testing).

14. **Not verified (no build was run while writing this plan):**
    - whether wasm SjLj adds a tag import (fallback `GOAT_SJLJ = false` is in Task 1);
    - musl `fmemopen` / `open_memstream` behaviour in STANDALONE_WASM;
    - sidplay determinism at 3000 events per `play()` call;
    - the exact `pass_ms` value, which the test accepts in 1800..2100;
    - the exact exported PSID bytes;
    - whether greloc's `printtextc` output ends up in the error text. The test expects `RESTART`.

15. **Plans 2a, 2b, 4 and 5 depend on these contracts:** the ABI module above, the manifest `engines` entries, the `goatexport` rules, and the `README` measurement section.
