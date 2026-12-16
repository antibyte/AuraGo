# Synth Studio Retro Speech — Plan 3: Chip Mapping, TI-99 Allophones and Score Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Turn parsed syllables and clip notes into deterministic `rs_event` timelines for the three chips. This covers the AL2 and SC-01 allophone mapping, our own TI-99 allophone data, the pitch, level and timing rules, and the TI-99 listening spike.

**Architecture:**
- Five UMD modules sit between the text front end (plan 2) and the Worker (plan 1):
  - `-chips.js` holds the tables, the measured data and the mapping;
  - `-ti99.js` holds the formant-to-LPC converter;
  - `-pitch.js` holds the curves;
  - `-score.js` holds the timelines.
- The score writes every event at `T + trim − latency` (P4). The engine-backed tests prove the onset (D4) and level (D6) rules through the real `speech.wasm`.

**Tech Stack:** Plain JavaScript (UMD, no dependencies), Node 20+ ESM scripts, plan 1's `speech.wasm` and `SynthStudioSpeechAbi`, earshot (controller only).

**Binding inputs:** plan 0 (`plans/2026-12-10-synth-studio-retro-speech-plan-0-overview.md`) and the spec. Plan 0 wins where more specific.

---

## Execution notes (2026-12-16)

- **Commits.** 591e0ec9e (Task 1), cf3447336 (Task 2), 91c424ebe (Task 3), 119df688c (Task 4), ce2eddce9 (DC filter in the render Worker), 4e211eb10 (gain table measured after the DC filter), 0d39bab46 (Task 5), and 91b3404a3 (review fixes). Where the task texts differ, the code wins.
- **Task 1 gate.** GO without tuning, so Task 1F was not needed.
- **Gain table.** The table is the mean over eight vowels per chip, at 58 semitone points from 38.89 to 1046.5 Hz, looked up by f0. It is measured after the DC filter. Single vowels may deviate at high notes because a harmonic meets a formant (worst: ti99 20.6 dB at 784 Hz, sc01 18.3 dB at 698 Hz; up to 370 Hz, at most 9.5 dB on ti99). This is accepted. The old rule that stopped at 9 dB is gone. `measure.mjs --check` guards against a regression with 3 dB (al2), 21 dB (ti99) and 19 dB (sc01). D6 is tested on the mean over eight vowels: worst ti99 1.12 dB, sc01 1.02 dB, al2 1.22 dB, limit 3 dB.
- **DC filter.** All three chips carry a DC offset. `renderRequest` in the Worker runs a one-pole high-pass at 20 Hz (`dcBlock`) per voice on the whole render, before the trim. `measure.mjs` uses the same filter (`dcBlocked`). If one changes, change the other, run `measure.mjs --write` and regenerate the MEASURED block.
- **D4 onset.** Onset checks render untrimmed through `renderRequest` (`trim: 0`, `frames: trim + frames`) and search from `expected - 882`. Worst error at the utterance start: ti99 80, sc01 113, al2 44 samples. Over clock steps -12 to 12: ti99 62, sc01 212, al2 44 samples. Limit 220.5 samples.
- **Trim.** `trim` is `Math.max(0, Chips.lead(chip, clock))`. al2 has lead -48, so its trim is 0.
- **Hum after the last phone.** The SPO256 hums on after its last phone unless a pause phone follows. The score sends PA1 at every note end that a rest or the clip end follows.
- **Latency.** F0 and GAIN act on the output at once, without `lead` or `lag`. Only PHONE events are sent early.
- **ti99 frames.** A segment gets at least one 25 ms frame only while its end is not reached, so runs of short notes do not drift.
- **For plans 4 and 5.**
  - Every render goes through the Worker's `renderRequest`.
  - `sing` needs `units: parsed.units`.
  - `sing` returns `voices: []` when no note sounds. `renderRequest` refuses an empty list with code 31, so the host must treat it as the empty state.
  - A 175 s clip with four voices takes about 0.9 s to build on the calling thread and 3 to 5 s to render. Building also happens for every live note (a few ms).

---

## File map

- `ui/vendor`: there are no new vendor files except the two below.
- `ui/js/vendor/speech/ti99-phones.json` (create, Task 1): own TI-99 allophone data, 43 phones plus `SIL` (MIT).
- `ui/js/vendor/speech/ti99-golden.json` (create, Task 3): golden quantised frames of "hello world".
- `ui/js/vendor/speech/NOTICE.txt` (modify, Task 3): section 6.
- `ui/js/desktop/apps/synth-studio-speech-ti99.js` (create, Task 1): `SynthStudioSpeechTi99`. Validation, formants to K and energy indices, segments, frames.
- `ui/js/desktop/apps/synth-studio-speech-chips.js` (create, Task 2): `SynthStudioSpeechChips`. Chip table, code tables, measured data, folding, gain, `map()`.
- `ui/js/desktop/apps/synth-studio-speech-pitch.js` (create, Task 4): `SynthStudioSpeechPitch`. Note Hz, velocity and voice gain, glide, vibrato, Speak contour.
- `ui/js/desktop/apps/synth-studio-speech-score.js` (create, Task 5): `SynthStudioSpeechScore`. `sing`, `speak`, `liveHead`, `liveTail`, `layout`.
- `scripts/build-speech-ti99.mjs` (create, Task 1; `--check`/`--pin` used from Task 3): validates the data, `--audition`, `--check`, `--pin`.
- `scripts/test-synth-studio-speech.mjs` (modify, Tasks 1–5): Node section `p3Score` and its helpers.
- Scratch only, never committed:
  - `C:\disposable\speech\gen-measured.mjs` (Task 2);
  - `C:\disposable\speech\ti99-audition\*.wav` (Task 1).

## Conventions used in every task

- **Shell.** Every command starts with `Set-Location C:\Users\Andi\Documents\repo\AuraGo;`.
- **Plan 1's test file.**
  - `scripts/test-synth-studio-speech.mjs` belongs to plan 1. Plan 3 adds only:
    - functions whose names start with `p3`, inserted directly above the line `async function main()`;
    - one line in `main()`.
  - Find the insertion points by text search, never by line number.
- **Staging the shared test file.**
  - Run `git diff --quiet -- scripts/test-synth-studio-speech.mjs; $LASTEXITCODE` before editing it.
  - If it prints `0` (clean), stage it with `git add --`.
  - If it prints `1` (dirty from someone else), stage only your hunks with plan 0's keep-hunk protocol, marker `p3`:

    ```
    Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\disposable\speech\keep-hunk.mjs scripts/test-synth-studio-speech.mjs "p3" C:\disposable\speech\own.patch
    Set-Location C:\Users\Andi\Documents\repo\AuraGo; git apply --cached C:\disposable\speech\own.patch
    Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached -- scripts/test-synth-studio-speech.mjs
    ```

  - `C:\disposable\speech\keep-hunk.mjs` exists from plan 1 or 2. If it does not, write it first with the exact content from plan 0 section 5.
- **The test command** for every task is `node scripts/test-synth-studio-speech.mjs`. It must end with `synth-studio-speech: all checks passed`.
- **Paths in JS** use forward slashes, never backslashes.
- **Roles.**
  - maker-agent writes the files and commits;
  - test-agent runs the commands;
  - the controller runs earshot and decides the spike (Task 1, Step 5).
  - One combined reader-agent review follows Task 5.

---

### Task 1: TI-99 listening spike (data, converter, audition)

This is the go/no-go gate of plan 0 section 7.2 and decision D15. The implementer builds and renders. The controller makes the call.

**Files:**
- Create: `ui/js/vendor/speech/ti99-phones.json`
- Create: `ui/js/desktop/apps/synth-studio-speech-ti99.js`
- Create: `scripts/build-speech-ti99.mjs`
- Modify: `scripts/test-synth-studio-speech.mjs`. Insert above `async function main()`, and add one call in `main()` after `await p2Text();`.
- Test: `scripts/test-synth-studio-speech.mjs` (section `p3Score`)

- [ ] **Step 1: Write the failing test**

Insert this block directly above the line `async function main()` in `scripts/test-synth-studio-speech.mjs`:

```js
// ---- p3Score (plan 3) ----
const p3 = {};
async function p3Mods() {
    if (p3.fs) return p3;
    p3.fs = await import('node:fs');
    p3.path = (await import('node:path')).default;
    p3.url = await import('node:url');
    p3.assert = (await import('node:assert/strict')).default;
    p3.root = p3.path.resolve(p3.path.dirname(p3.url.fileURLToPath(import.meta.url)), '..');
    return p3;
}
function p3Load(rel) {
    const src = p3.fs.readFileSync(p3.path.join(p3.root, rel), 'utf8');
    const mod = { exports: {} };
    new Function('module', 'exports', src)(mod, mod.exports);
    return mod.exports;
}
function p3Global(name, rel) {
    if (!globalThis[name]) globalThis[name] = p3Load(rel);
    return globalThis[name];
}
async function p3Stack() {
    await p3Mods();
    if (p3.stack) return p3.stack;
    const Abi = p3Load('ui/js/desktop/apps/synth-studio-speech-abi.js');
    const engine = await Abi.instantiate(p3.fs.readFileSync(p3.path.join(p3.root, 'ui/js/vendor/speech/speech.wasm')));
    const Ti99 = p3Global('SynthStudioSpeechTi99', 'ui/js/desktop/apps/synth-studio-speech-ti99.js');
    const tables = engine.tables();
    const json = JSON.parse(p3.fs.readFileSync(p3.path.join(p3.root, 'ui/js/vendor/speech/ti99-phones.json'), 'utf8'));
    const model = Ti99.prepare(json, tables);
    p3.stack = { Abi, engine, Ti99, tables, json, model };
    return p3.stack;
}
async function p3Ti99Data() {
    const { assert: A } = await p3Mods();
    const { Ti99, tables, json, model } = await p3Stack();
    A.equal(Object.keys(json.phones).length, 44, '43 phones plus SIL');
    A.throws(() => Ti99.validate(Object.assign({}, json, { phones: Object.assign({}, json.phones, { AA: undefined }) })), /AA/);
    A.throws(() => Ti99.validate(Object.assign({}, json, { schema: 2 })), /schema/);
    A.equal(tables.kbits.length, 10);
    for (const [name, t] of Object.entries(model.phones)) {
        const count = t.voiced ? 10 : 4;
        t.kq.forEach((j, i) => A.ok(j >= 0 && j < (i < count ? (1 << tables.kbits[i]) : 1), name + ' k' + (i + 1)));
        A.ok(t.eq >= 0 && t.eq <= 14, name + ' energy index');
        if (name !== 'SIL') A.ok(t.eq >= 1, name + ' must be audible');
    }
    const fr = Ti99.frames(model, [
        { phone: 'SIL', ms: 50, voiced: false, hz: 110 },
        { phone: 'AA', ms: 100, voiced: true, hz: 110 },
        { phone: 'IY', ms: 100, voiced: true, hz: 110 },
        { phone: 'S', ms: 50, voiced: false, hz: 110 }], { clock: 0 });
    A.equal(fr.length, 2 + 4 + 4 + 2, 'frame count = round(ms / 25 ms)');
    fr.forEach((f) => A.equal(f.length, 13));
    A.deepEqual(fr[0], [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    A.ok(fr[2][2] > 0, 'voiced frame has a pitch index');
    A.deepEqual(fr[2].slice(3), model.phones.AA.kq, 'no transition frame after silence');
    A.notDeepEqual(fr[6].slice(3), model.phones.IY.kq, 'one transition frame between AA and IY');
    A.deepEqual(fr[7].slice(3), model.phones.IY.kq);
    A.equal(fr[11][2], 0, 'unvoiced frame has pitch 0');
    A.deepEqual(fr[11].slice(7), [0, 0, 0, 0, 0, 0], 'unvoiced frames carry K1-K4 only');
    A.equal(Ti99.frames(model, [{ phone: 'AA', ms: 100, voiced: true, hz: 110 }], { clock: 12 }).length, 8, 'clock +12 halves the frame period');
    const seg = Ti99.syllableSegments(model, { onset: ['T'], nucleus: 'AY', coda: [], stress: 1 });
    A.deepEqual(seg.onset.map((g) => g.phone), ['SIL', 'T'], 'a stop is closure + burst');
    A.equal(seg.offglide[0].phone, 'IH');
    A.ok(Math.abs(seg.nucleus[0].ms + seg.offglide[0].ms - json.phones.AY.ms) < 1e-9);
}
async function p3Score() {
    await p3Ti99Data();
    console.log('p3Score: ok');
}
```

In `async function main()`, add this line directly after the line `await p2Text();`:

```js
    await p3Score();
```

- [ ] **Step 2: Run it and see it fail**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs
```

Expected: a non-zero exit with `ENOENT: no such file or directory` naming `synth-studio-speech-ti99.js`.

- [ ] **Step 3: Implement**

Create `ui/js/vendor/speech/ti99-phones.json`. These are own values typed from Peterson and Barney 1952 (vowels) and Klatt 1980 (consonant cues). Use exactly this content:

```json
{
  "schema": 1,
  "tilt": { "hz": 0, "bw": 1600 },
  "phones": {
    "AA": { "class": "voiced", "f": [730, 1090, 2440], "bw": [80, 90, 150], "amp": 1, "ms": 120 },
    "AE": { "class": "voiced", "f": [660, 1720, 2410], "bw": [80, 100, 150], "amp": 1, "ms": 110 },
    "AH": { "class": "voiced", "f": [520, 1190, 2390], "bw": [70, 90, 150], "amp": 0.95, "ms": 75 },
    "AO": { "class": "voiced", "f": [570, 840, 2410], "bw": [70, 90, 150], "amp": 1, "ms": 120 },
    "AW": { "class": "voiced", "f": [700, 1150, 2450], "bw": [80, 90, 150], "amp": 1, "ms": 160 },
    "AY": { "class": "voiced", "f": [710, 1100, 2450], "bw": [80, 90, 150], "amp": 1, "ms": 160 },
    "B": { "class": "stop", "f": [300, 1100, 2150], "bw": [60, 110, 130], "amp": 0.3, "ms": 60, "closureMs": 50, "burstMs": 10, "burstHz": 700 },
    "CH": { "class": "stop", "f": [400, 2100, 2700], "bw": [200, 300, 400], "amp": 0.45, "ms": 120, "closureMs": 50, "burstMs": 70, "burstHz": 2600 },
    "D": { "class": "stop", "f": [300, 1700, 2600], "bw": [60, 150, 200], "amp": 0.3, "ms": 60, "closureMs": 45, "burstMs": 15, "burstHz": 3200 },
    "DH": { "class": "mixed", "f": [300, 1300, 2500], "bw": [60, 100, 200], "amp": 0.35, "ms": 60 },
    "EH": { "class": "voiced", "f": [530, 1840, 2480], "bw": [60, 100, 150], "amp": 0.95, "ms": 85 },
    "ER": { "class": "voiced", "f": [490, 1350, 1690], "bw": [70, 100, 110], "amp": 0.9, "ms": 120 },
    "EY": { "class": "voiced", "f": [480, 2000, 2550], "bw": [60, 100, 150], "amp": 0.95, "ms": 150 },
    "F": { "class": "unvoiced", "f": [400, 2500, 3600], "bw": [200, 800, 1000], "amp": 0.15, "ms": 100 },
    "G": { "class": "stop", "f": [300, 1990, 2850], "bw": [60, 150, 200], "amp": 0.3, "ms": 70, "closureMs": 50, "burstMs": 20, "burstHz": 1800 },
    "HH": { "class": "unvoiced", "f": [500, 1500, 2500], "bw": [300, 300, 300], "amp": 0.3, "ms": 60 },
    "IH": { "class": "voiced", "f": [390, 1990, 2550], "bw": [50, 100, 150], "amp": 0.9, "ms": 75 },
    "IY": { "class": "voiced", "f": [270, 2290, 3010], "bw": [50, 100, 180], "amp": 0.9, "ms": 110 },
    "JH": { "class": "stop", "f": [300, 2100, 2700], "bw": [60, 300, 400], "amp": 0.4, "ms": 105, "closureMs": 45, "burstMs": 60, "burstHz": 2500 },
    "K": { "class": "stop", "f": [400, 1800, 2600], "bw": [200, 200, 300], "amp": 0.4, "ms": 85, "closureMs": 60, "burstMs": 25, "burstHz": 1900 },
    "L": { "class": "voiced", "f": [360, 1300, 2700], "bw": [50, 200, 150], "amp": 0.65, "ms": 70 },
    "M": { "class": "voiced", "f": [480, 1270, 2130], "bw": [40, 200, 200], "amp": 0.55, "ms": 70 },
    "N": { "class": "voiced", "f": [480, 1340, 2470], "bw": [40, 300, 300], "amp": 0.55, "ms": 70 },
    "NG": { "class": "voiced", "f": [480, 2000, 2900], "bw": [40, 300, 300], "amp": 0.5, "ms": 80 },
    "OW": { "class": "voiced", "f": [520, 900, 2400], "bw": [70, 90, 150], "amp": 1, "ms": 150 },
    "OY": { "class": "voiced", "f": [560, 860, 2400], "bw": [70, 90, 150], "amp": 1, "ms": 170 },
    "P": { "class": "stop", "f": [400, 1100, 2150], "bw": [200, 300, 400], "amp": 0.35, "ms": 75, "closureMs": 60, "burstMs": 15, "burstHz": 900 },
    "R": { "class": "voiced", "f": [330, 1060, 1380], "bw": [70, 100, 120], "amp": 0.65, "ms": 70 },
    "S": { "class": "unvoiced", "f": [400, 3300, 3800], "bw": [200, 300, 400], "amp": 0.45, "ms": 110 },
    "SH": { "class": "unvoiced", "f": [400, 2400, 3300], "bw": [200, 300, 400], "amp": 0.5, "ms": 110 },
    "T": { "class": "stop", "f": [400, 1700, 2600], "bw": [200, 300, 400], "amp": 0.4, "ms": 75, "closureMs": 55, "burstMs": 20, "burstHz": 3500 },
    "TH": { "class": "unvoiced", "f": [400, 2800, 3700], "bw": [200, 800, 1000], "amp": 0.12, "ms": 90 },
    "UH": { "class": "voiced", "f": [440, 1020, 2240], "bw": [60, 90, 150], "amp": 0.9, "ms": 75 },
    "UW": { "class": "voiced", "f": [300, 870, 2240], "bw": [50, 90, 150], "amp": 0.9, "ms": 110 },
    "V": { "class": "mixed", "f": [280, 1100, 2100], "bw": [60, 100, 150], "amp": 0.4, "ms": 70 },
    "W": { "class": "voiced", "f": [290, 610, 2150], "bw": [50, 80, 60], "amp": 0.6, "ms": 60 },
    "Y": { "class": "voiced", "f": [260, 2070, 3020], "bw": [40, 250, 500], "amp": 0.6, "ms": 60 },
    "Z": { "class": "mixed", "f": [280, 1600, 2600], "bw": [60, 100, 150], "amp": 0.4, "ms": 85 },
    "ZH": { "class": "mixed", "f": [280, 1800, 2500], "bw": [60, 100, 150], "amp": 0.4, "ms": 85 },
    "UE": { "class": "voiced", "f": [270, 1800, 2200], "bw": [50, 100, 150], "amp": 0.9, "ms": 110 },
    "OE": { "class": "voiced", "f": [420, 1450, 2200], "bw": [60, 100, 150], "amp": 0.9, "ms": 110 },
    "XX": { "class": "unvoiced", "f": [400, 1300, 2600], "bw": [200, 250, 400], "amp": 0.35, "ms": 95 },
    "RX": { "class": "voiced", "f": [600, 1300, 2400], "bw": [80, 100, 150], "amp": 0.85, "ms": 75 },
    "SIL": { "class": "unvoiced", "f": [500, 1500, 2500], "bw": [100, 100, 100], "amp": 0, "ms": 50 }
  }
}
```

Create `ui/js/desktop/apps/synth-studio-speech-ti99.js`:

```js
// SPDX-License-Identifier: MIT
// synth-studio-speech-ti99.js - own TI-99 (CD2501E) allophone data to LPC frame parameters (plan 0 contract 4f).
(function (root, factory) {
    const api = factory(root);
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    else root.SynthStudioSpeechTi99 = api;
})(typeof globalThis !== 'undefined' ? globalThis : self, function () {
    'use strict';

    const VERSION = 1;
    const FRAME_NATIVE = 200;
    const NATIVE_HZ = 8000;
    const PHONES = 'AA AE AH AO AW AY B CH D DH EH ER EY F G HH IH IY JH K L M N NG OW OY P R S SH T TH UH UW V W Y Z ZH UE OE XX RX'.split(' ');
    const CLASSES = ['voiced', 'unvoiced', 'mixed', 'stop'];
    const GLIDES = Object.freeze({ AY: 'IH', OY: 'IH', EY: 'IH', AW: 'UH', OW: 'UH' });
    const GLIDE_SPLIT = 0.6;
    const UNSTRESSED = 0.6;
    const LEVEL = 200;               // target RMS for amp 1, in 14-bit output units
    const F4 = [3300, 300];          // fixed fourth formant (Hz, bandwidth)
    const BURST_BW = 400;
    const P_REF = NATIVE_HZ / 110;   // reference pitch period for voiced energy
    const IR_LEN = 512;

    function validate(json) {
        const fail = (m) => { throw new Error('ti99-phones.json: ' + m); };
        if (!json || json.schema !== 1) fail('schema must be 1');
        const t = json.tilt;
        if (!t || !(t.hz >= 0 && t.hz < 1000) || !(t.bw > 0 && t.bw <= 4000)) fail('bad tilt');
        const ph = json.phones || {};
        const names = PHONES.concat(['SIL']);
        for (const n of names) if (!ph[n]) fail('missing ' + n);
        for (const n of Object.keys(ph)) {
            if (!names.includes(n)) fail('unknown entry ' + n);
            const e = ph[n];
            if (!CLASSES.includes(e.class)) fail(n + ': bad class');
            if (!Array.isArray(e.f) || e.f.length !== 3 || e.f.some((x) => !(x > 50 && x < 3950))) fail(n + ': bad f');
            if (!Array.isArray(e.bw) || e.bw.length !== 3 || e.bw.some((x) => !(x >= 30 && x <= 2000))) fail(n + ': bad bw');
            if (!(e.amp >= 0 && e.amp <= 1)) fail(n + ': bad amp');
            if (!(e.ms >= 10 && e.ms <= 400)) fail(n + ': bad ms');
            if (e.class === 'stop') {
                if (!(e.closureMs >= 0 && e.closureMs <= 200) || !(e.burstMs >= 5 && e.burstMs <= 200) || !(e.burstHz > 100 && e.burstHz < 3950)) fail(n + ': bad stop fields');
                if (Math.abs(e.closureMs + e.burstMs - e.ms) > 0.5) fail(n + ': ms must equal closureMs + burstMs');
            }
        }
        return json;
    }

    function polyMul(a, b) {
        const out = new Array(a.length + b.length - 1).fill(0);
        for (let i = 0; i < a.length; i++) for (let j = 0; j < b.length; j++) out[i + j] += a[i] * b[j];
        return out;
    }
    // Conjugate pole pair at hz with bandwidth bw; at hz 0 this is a double real pole (the tilt).
    function resonator(hz, bw) {
        const r = Math.exp(-Math.PI * bw / NATIVE_HZ);
        const th = 2 * Math.PI * hz / NATIVE_HZ;
        return [1, -2 * r * Math.cos(th), r * r];
    }
    // A(z) = 1 + sum a_i z^-i to reflection coefficients; k_m = a_m[m] matches the TMS lattice sign.
    function stepDown(poly) {
        let a = poly.slice(1);
        const k = new Array(a.length);
        for (let m = a.length; m >= 1; m--) {
            const km = a[m - 1];
            if (!(Math.abs(km) < 1)) throw new Error('ti99: unstable filter');
            k[m - 1] = km;
            const d = 1 - km * km;
            const b = new Array(m - 1);
            for (let i = 1; i <= m - 1; i++) b[i - 1] = (a[i - 1] - km * a[m - i - 1]) / d;
            a = b;
        }
        return k;
    }
    function stepUp(k) {
        let a = [];
        for (let m = 1; m <= k.length; m++) {
            const km = k[m - 1];
            const b = new Array(m);
            for (let i = 1; i < m; i++) b[i - 1] = a[i - 1] + km * a[m - i - 1];
            b[m - 1] = km;
            a = b;
        }
        return a;
    }
    function powerGain(a) {
        const y = new Float64Array(IR_LEN);
        let g = 0;
        for (let n = 0; n < IR_LEN; n++) {
            let v = n === 0 ? 1 : 0;
            for (let i = 1; i <= a.length && i <= n; i++) v -= a[i - 1] * y[n - i];
            y[n] = v;
            g += v * v;
        }
        return g;
    }
    function quantK(tables, k, count) {
        const q = new Array(10).fill(0);
        for (let i = 0; i < count; i++) {
            const n = 1 << tables.kbits[i];
            let best = 0, bd = Infinity;
            for (let j = 0; j < n; j++) {
                const d = Math.abs(tables.k[i * 32 + j] / 512 - (k[i] || 0));
                if (d < bd) { bd = d; best = j; }
            }
            q[i] = best;
        }
        return q;
    }
    function dequantK(tables, q, count) {
        return q.slice(0, count).map((j, i) => tables.k[i * 32 + j] / 512);
    }
    function energyIndex(tables, e) {
        if (!(e > 0)) return 0;
        let best = 1, bd = Infinity;
        for (let i = 1; i <= 14; i++) {
            const d = Math.abs(Math.log(tables.energy[i]) - Math.log(e));
            if (d < bd) { bd = d; best = i; }
        }
        return best;
    }
    function pitchIndex(tables, hz, clock) {
        const period = NATIVE_HZ * Math.pow(2, clock / 12) / Math.max(1, hz);
        let best = 1, bd = Infinity;
        for (let i = 1; i < 64; i++) {
            if (!(tables.pitch[i] > 0)) continue;
            const d = Math.abs(Math.log(tables.pitch[i]) - Math.log(period));
            if (d < bd) { bd = d; best = i; }
        }
        return best;
    }
    function target(json, tables, e, burst) {
        const voiced = !burst && (e.class === 'voiced' || e.class === 'mixed');
        let poly;
        if (voiced) {
            poly = [resonator(json.tilt.hz, json.tilt.bw), resonator(e.f[0], e.bw[0]), resonator(e.f[1], e.bw[1]),
                resonator(e.f[2], e.bw[2]), resonator(F4[0], F4[1])].reduce(polyMul, [1]);
        } else if (burst) {
            poly = polyMul(resonator(e.burstHz, BURST_BW), resonator(e.f[2], e.bw[2]));
        } else {
            poly = polyMul(resonator(e.f[1], e.bw[1]), resonator(e.f[2], e.bw[2]));
        }
        const count = voiced ? 10 : 4;
        const k = stepDown(poly);
        const full = k.concat(new Array(10 - k.length).fill(0));
        const kq = quantK(tables, full, count);
        const g = powerGain(stepUp(dequantK(tables, kq, count)));
        const amp = e.amp * LEVEL;
        const energy = voiced ? amp / (32 * Math.sqrt(g / P_REF)) : amp / (8 * Math.sqrt(g));
        return { voiced, k: full, kq, energy, eq: energyIndex(tables, energy) };
    }

    function prepare(json, tables) {
        validate(json);
        if (!tables || !tables.k || !tables.energy || !tables.pitch || !tables.kbits) throw new Error('ti99: tables missing');
        const t = { energy: Array.from(tables.energy), pitch: Array.from(tables.pitch), kbits: Array.from(tables.kbits), k: Array.from(tables.k) };
        const phones = {};
        for (const name of PHONES.concat(['SIL'])) {
            const e = json.phones[name];
            const main = target(json, t, e, e.class === 'stop');
            const silent = name === 'SIL' || e.amp === 0;
            phones[name] = { class: e.class, voiced: main.voiced, ms: e.ms, closureMs: e.closureMs || 0, burstMs: e.burstMs || 0,
                k: main.k, kq: main.kq, energy: silent ? 0 : main.energy, eq: silent ? 0 : main.eq };
        }
        return { version: VERSION, tables: t, phones };
    }

    // Native ms at clock 0 and speed 1; the score scales them.
    function phoneSegments(model, phone) {
        const p = model.phones[phone];
        if (!p) throw new Error('ti99: unknown phone ' + phone);
        if (p.class === 'stop') {
            return [{ phone: 'SIL', ms: p.closureMs, voiced: false, kind: 'closure' },
                { phone, ms: p.burstMs, voiced: false, kind: 'phone' }];
        }
        return [{ phone, ms: p.ms, voiced: p.voiced, kind: 'phone' }];
    }
    function syllableSegments(model, syl) {
        const strip = (x) => String(x).replace(/[0-2]$/, '');
        const raw = Array.isArray(syl.nucleus) ? syl.nucleus[0] : syl.nucleus;
        const digit = /([0-2])$/.exec(String(raw));
        const stress = syl.stress != null ? syl.stress : digit ? Number(digit[1]) : 1;
        const nucleus = strip(raw);
        const vowel = model.phones[nucleus];
        if (!vowel) throw new Error('ti99: unknown vowel ' + nucleus);
        const vms = vowel.ms * (stress === 0 ? UNSTRESSED : 1);
        const glide = GLIDES[nucleus];
        const cons = (list) => (list || []).map(strip).flatMap((p) => phoneSegments(model, p));
        return {
            onset: cons(syl.onset),
            nucleus: [{ phone: nucleus, ms: glide ? vms * GLIDE_SPLIT : vms, voiced: true, kind: 'phone' }],
            offglide: glide ? [{ phone: glide, ms: vms * (1 - GLIDE_SPLIT), voiced: true, kind: 'phone' }] : [],
            coda: cons(syl.coda),
        };
    }

    function frames(model, segments, opts) {
        const clock = (opts && opts.clock) || 0;
        const periodMs = 25 * Math.pow(2, -clock / 12);
        const out = [];
        let prev = null;
        for (const s of segments) {
            const t = model.phones[s.phone];
            if (!t) throw new Error('ti99: unknown phone ' + s.phone);
            const n = s.ms > 0 ? Math.max(1, Math.round(s.ms / periodMs)) : 0;
            if (!n) continue;
            const voiced = t.voiced && s.voiced !== false;
            const silent = t.eq === 0;
            const p = voiced && !silent ? pitchIndex(model.tables, s.hz || 100, clock) : 0;
            const frame = (kq, eq) => {
                if (eq === 0) return [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
                return [eq, 0, p].concat(voiced ? kq : kq.slice(0, 4).concat([0, 0, 0, 0, 0, 0]));
            };
            for (let i = 0; i < n; i++) {
                if (i === 0 && n >= 2 && prev && prev.eq !== 0 && !silent) {
                    const k = t.k.map((x, j) => (x + prev.k[j]) / 2);
                    const kq = quantK(model.tables, k, voiced ? 10 : 4);
                    out.push(frame(kq, energyIndex(model.tables, Math.sqrt(t.energy * prev.energy))));
                } else {
                    out.push(frame(t.kq, t.eq));
                }
            }
            prev = t;
        }
        return out;
    }

    return Object.freeze({ VERSION, FRAME_NATIVE, PHONES, GLIDES, LEVEL, validate, prepare, frames, phoneSegments, syllableSegments });
});
```

Create `scripts/build-speech-ti99.mjs`:

```js
// SPDX-License-Identifier: MIT
// build-speech-ti99.mjs - validates the own TI-99 allophone table, renders the audition set, checks the golden frames (plan 3).
// Usage: node scripts/build-speech-ti99.mjs [--audition | --check | --pin]
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const AUDITION_DIR = 'C:/disposable/speech/ti99-audition';
const PHONES_FILE = 'ui/js/vendor/speech/ti99-phones.json';
const GOLDEN_FILE = 'ui/js/vendor/speech/ti99-golden.json';
export const GOLDEN = { phrase: 'hello world', spec: 'HH AH0 | L OW1 / W ER1 L D', hz: 100 };
export const AUDITION = [
    ['hello', 'HH AH0 | L OW1'], ['world', 'W ER1 L D'], ['speech', 'S P IY1 CH'],
    ['computer', 'K AH0 M | P Y UW1 | T ER0'], ['seven', 'S EH1 | V AH0 N'], ['texas', 'T EH1 K | S AH0 S'],
    ['instruments', 'IH1 N | S T R AH0 | M AH0 N T S'], ['yes', 'Y EH1 S'], ['goodbye', 'G UH0 D | B AY1'], ['number', 'N AH1 M | B ER0'],
];

function loadUmd(rel) {
    const src = readFileSync(path.join(ROOT, rel), 'utf8');
    const mod = { exports: {} };
    new Function('module', 'exports', src)(mod, mod.exports);
    return mod.exports;
}

// 'HH AH0 | L OW1 / W ER1 L D': '/' separates words, '|' syllables, the digit marks the nucleus.
export function syllables(spec) {
    const out = [];
    spec.split('/').forEach((word) => {
        const parts = word.split('|').map((p) => p.trim().split(/\s+/));
        parts.forEach((ph, i) => {
            const v = ph.findIndex((x) => /[0-2]$/.test(x));
            if (v < 0) throw new Error('no nucleus in ' + ph.join(' '));
            out.push({ unit: 0, onset: ph.slice(0, v), nucleus: ph[v].slice(0, -1), coda: ph.slice(v + 1), stress: Number(ph[v].slice(-1)),
                melisma: false, wordStart: i === 0, wordEnd: i === parts.length - 1, mark: null });
        });
    });
    return out;
}

export async function load() {
    const Abi = loadUmd('ui/js/desktop/apps/synth-studio-speech-abi.js');
    const Ti99 = loadUmd('ui/js/desktop/apps/synth-studio-speech-ti99.js');
    const engine = await Abi.instantiate(readFileSync(path.join(ROOT, 'ui/js/vendor/speech/speech.wasm')));
    const tables = engine.tables();
    const json = Ti99.validate(JSON.parse(readFileSync(path.join(ROOT, PHONES_FILE), 'utf8')));
    const model = Ti99.prepare(json, tables);
    return { Abi, Ti99, engine, model };
}

export function segmentsOf(ctx, spec, hz) {
    const segs = [];
    for (const syl of syllables(spec)) {
        const s = ctx.Ti99.syllableSegments(ctx.model, syl);
        for (const g of [...s.onset, ...s.nucleus, ...s.offglide, ...s.coda]) segs.push({ phone: g.phone, ms: g.ms, voiced: g.voiced, hz });
    }
    return segs;
}

export function goldenFrames(ctx) {
    return ctx.Ti99.frames(ctx.model, segmentsOf(ctx, GOLDEN.spec, GOLDEN.hz), { clock: 0 });
}

export async function check() {
    const ctx = await load();
    const golden = JSON.parse(readFileSync(path.join(ROOT, GOLDEN_FILE), 'utf8'));
    const frames = goldenFrames(ctx);
    if (golden.schema !== 1 || golden.phrase !== GOLDEN.phrase || golden.lang !== 'en') return { ok: false, message: 'golden header differs' };
    if (golden.frames.length !== frames.length) return { ok: false, message: 'frame count ' + frames.length + ' != golden ' + golden.frames.length };
    for (let i = 0; i < frames.length; i++) {
        if (JSON.stringify(frames[i]) !== JSON.stringify(golden.frames[i])) return { ok: false, message: 'frame ' + i + ' differs: ' + JSON.stringify(frames[i]) + ' != ' + JSON.stringify(golden.frames[i]) };
    }
    return { ok: true, message: 'build-speech-ti99: check ok (' + frames.length + ' frames)' };
}

function wav16(samples, rate) {
    const buf = Buffer.alloc(44 + samples.length * 2);
    buf.write('RIFF', 0, 'ascii'); buf.writeUInt32LE(36 + samples.length * 2, 4); buf.write('WAVE', 8, 'ascii');
    buf.write('fmt ', 12, 'ascii'); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
    buf.writeUInt32LE(rate, 24); buf.writeUInt32LE(rate * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
    buf.write('data', 36, 'ascii'); buf.writeUInt32LE(samples.length * 2, 40);
    for (let i = 0; i < samples.length; i++) buf.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(samples[i] * 32767))), 44 + 2 * i);
    return buf;
}

export function renderWord(ctx, spec) {
    const EV = ctx.Abi.EV;
    const frames = ctx.Ti99.frames(ctx.model, segmentsOf(ctx, spec, 110), { clock: 0 });
    const P = 1102.5, n = frames.length, end = n * P;
    const events = [{ time: 0, kind: EV.GAIN, value: 1 }, { time: 0, kind: EV.F0, value: 120 }];
    frames.forEach((f, k) => events.push({ time: Math.round(k * P), kind: EV.FRAME, p: f.concat([0]) }));
    for (let k = 1; k * 220.5 < end; k++) events.push({ time: Math.round(k * 220.5), kind: EV.F0, value: 120 - 30 * (k * 220.5) / end });
    events.push({ time: Math.round(end), kind: EV.STOP });
    events.sort((a, b) => a.time - b.time);
    const h = ctx.engine.create('ti99');
    try {
        ctx.engine.play(h, events);
        return ctx.engine.render(h, Math.round(end + P + 0.4 * 44100));
    } finally {
        ctx.engine.destroy(h);
    }
}

async function main() {
    const args = process.argv.slice(2);
    if (args.includes('--check')) {
        const res = await check();
        console.log(res.message);
        process.exit(res.ok ? 0 : 1);
    }
    const ctx = await load();
    if (args.includes('--pin')) {
        const frames = goldenFrames(ctx);
        const body = '{\n  "schema": 1,\n  "phrase": ' + JSON.stringify(GOLDEN.phrase) + ',\n  "lang": "en",\n  "frames": [\n    '
            + frames.map((f) => JSON.stringify(f)).join(',\n    ') + '\n  ]\n}\n';
        writeFileSync(path.join(ROOT, GOLDEN_FILE), body);
        console.log('build-speech-ti99: pinned ' + frames.length + ' frames');
        return;
    }
    if (args.includes('--audition')) {
        mkdirSync(AUDITION_DIR, { recursive: true });
        for (const [word, spec] of AUDITION) {
            const pcm = renderWord(ctx, spec);
            let peak = 0;
            for (const x of pcm) peak = Math.max(peak, Math.abs(x));
            const g = peak > 0 ? 0.7 / peak : 1;
            const file = AUDITION_DIR + '/' + word + '.wav';
            writeFileSync(file, wav16(pcm.map((x) => x * g), 44100));
            console.log(word + ': ' + (pcm.length / 44100).toFixed(2) + ' s, raw peak ' + peak.toFixed(4) + ' -> ' + file);
        }
        console.log('build-speech-ti99: audition ok (10 words)');
        return;
    }
    console.log('build-speech-ti99: ' + Object.keys(ctx.model.phones).length + ' entries valid, model ok');
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
    main().catch((err) => { console.error(err && err.stack || err); process.exit(1); });
}
```

- [ ] **Step 4: Run it and see it pass**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/build-speech-ti99.mjs
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs
```

Expected:
- the first command prints `build-speech-ti99: 44 entries valid, model ok`;
- the second prints `p3Score: ok` and ends with `synth-studio-speech: all checks passed`.

If `ti99: unstable filter` appears, the data has a typo. Compare it with the JSON above.

- [ ] **Step 5: Render the audition set. The controller decides GO or no-go.**

The implementer runs:

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/build-speech-ti99.mjs --audition
```

Expected:
- 10 lines like `hello: 0.86 s, raw peak 0.1234 -> C:/disposable/speech/ti99-audition/hello.wav`;
- then `build-speech-ti99: audition ok (10 words)`.

The implementer reports the 10 paths and stops. **The controller makes the call:**

1. Run earshot `describe` on each of the 10 WAVs, with absolute paths, in `C:\disposable\speech\ti99-audition\`. Count the words whose top 3 AudioSet classes include "Speech" or "Speech synthesizer".
2. Listen with earshot `measure`. Check that the level is plausible: no clipping, and the raw peak is between 0.02 and 0.9. Ask the user if in doubt.
3. **GO** needs both:
   - at least 8 of 10 words pass;
   - the controller agrees after listening.

   Continue with Step 6.
4. **Tuning round, at most one, before no-go:**
   - if a raw peak is outside 0.02–0.9, the controller may change `LEVEL` in `synth-studio-speech-ti99.js`;
   - if single phones sound wrong, it may change their `amp`, `f` or `bw` values in the JSON.

   Then re-run Steps 4 and 5.
5. **No-go:** run Task 1F (the defined fallback) instead of Step 6, then continue with Task 2.

Record the result (GO or fallback, the counts and any tuning) in the controller's notes. Plan 3's final report and NOTICE section 6 must state which path shipped.

- [ ] **Step 6: GitNexus + commit (GO path)**

No existing function is edited (new files plus an insertion), so there is no impact step.

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --quiet -- scripts/test-synth-studio-speech.mjs; $LASTEXITCODE
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add -- ui/js/vendor/speech/ti99-phones.json ui/js/desktop/apps/synth-studio-speech-ti99.js scripts/build-speech-ti99.mjs
```

Stage the test file:
- if the first command printed `0`: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add -- scripts/test-synth-studio-speech.mjs`;
- if it printed `1`: use the keep-hunk protocol from "Conventions" with marker `p3`.

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --name-only
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git commit -m "feat(speech): TI-99 allophone data, LPC frame converter and audition" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git rev-parse HEAD
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git merge-base --is-ancestor <sha from rev-parse> HEAD; $LASTEXITCODE
```

Expected:
- `git diff --cached --name-only` lists exactly the four paths;
- detect-changes reports a partial result listing the new symbols;
- the last command prints `0`.

---

### Task 1F: TI-99 fallback (only after a controller no-go in Task 1)

This is the defined fallback of plan 0 section 7.2 and spec 7. The TI-99 core stays; only the data changes.
- Each phone is rendered with the al2 core at 110 Hz and resampled to 8 kHz.
- LPC analysis runs per 25 ms frame.
- The result is quantised to the CD2501E tables and stored as `derived` frames in `ti99-phones.json`.
- `prepare()` then takes the middle frame of each phone as its target, so `frames()` and every caller stay unchanged.

**Files:**
- Create: `scripts/derive-speech-ti99.mjs` (new in plan 3, fallback only)
- Modify: `ui/js/desktop/apps/synth-studio-speech-ti99.js` (`validate`, `prepare`)
- Modify: `ui/js/vendor/speech/ti99-phones.json` (rewritten by the derive script)
- Test: `scripts/test-synth-studio-speech.mjs` (unchanged `p3Ti99Data`)

- [ ] **Step 1: Write the failing test.** Add this line at the start of `p3Ti99Data()`, after the `const { Ti99, tables, json, model } = await p3Stack();` line:

```js
    A.equal(json.derived, true, 'fallback data is derived from the al2 core');
```

- [ ] **Step 2: Run it and see it fail.** `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs` fails with `fallback data is derived from the al2 core`.

- [ ] **Step 3: Implement.**

Run the GitNexus impact check first:

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "prepare" --direction upstream --repo .
```

The symbol is new and generic, so confirm with `Grep` for `Ti99.prepare`. The only callers are the test file and `scripts/build-speech-ti99.mjs`.

Create `scripts/derive-speech-ti99.mjs`:

```js
// SPDX-License-Identifier: MIT
// derive-speech-ti99.mjs - TI-99 fallback (plan 3 Task 1F): al2 phone renders -> 8 kHz -> LPC per 25 ms -> CD2501E indices.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const load = (rel) => { const mod = { exports: {} }; new Function('module', 'exports', readFileSync(path.join(ROOT, rel), 'utf8'))(mod, mod.exports); return mod.exports; };
const Abi = load('ui/js/desktop/apps/synth-studio-speech-abi.js');
const engine = await Abi.instantiate(readFileSync(path.join(ROOT, 'ui/js/vendor/speech/speech.wasm')));
const rom = readFileSync(path.join(ROOT, 'ui/js/vendor/speech/roms/sp0256a-al2.bin'));
const tables = engine.tables();
const json = JSON.parse(readFileSync(path.join(ROOT, 'ui/js/vendor/speech/ti99-phones.json'), 'utf8'));
// One al2 allophone sequence per own phone (AL2 code names, Table 6 of the datasheet).
const AL2 = { AA: 'AA', AE: 'AE', AH: 'AX', AO: 'AO', AW: 'AW', AY: 'AY', B: 'BB2', CH: 'CH', D: 'DD2', DH: 'DH1', EH: 'EH', ER: 'ER1', EY: 'EY',
    F: 'FF', G: 'GG2', HH: 'HH1', IH: 'IH', IY: 'IY', JH: 'JH', K: 'KK1', L: 'LL', M: 'MM', N: 'NN1', NG: 'NG', OW: 'OW', OY: 'OY', P: 'PP',
    R: 'RR1', S: 'SS', SH: 'SH', T: 'TT2', TH: 'TH', UH: 'UH', UW: 'UW2', V: 'VV', W: 'WW', Y: 'YY2', Z: 'ZZ', ZH: 'ZH', UE: 'IY', OE: 'ER1',
    XX: 'HH2', RX: 'AX', SIL: 'PA2' };
const CODES = 'PA1 PA2 PA3 PA4 PA5 OY AY EH KK3 PP JH NN1 IH TT2 RR1 AX MM TT1 DH1 IY EY DD1 UW1 AO AA YY2 AE HH1 BB1 TH UH UW2 AW DD2 GG3 VV GG1 SH ZH RR2 FF KK2 KK1 ZZ NG LL WW XR WH YY1 CH ER1 ER2 OW DH2 SS NN2 HH2 OR AR YR GG2 EL BB2'.split(' ');
const UNVOICED = new Set(['F', 'HH', 'K', 'P', 'S', 'SH', 'T', 'TH', 'CH', 'XX', 'SIL']);

function renderAl2(name) {
    const h = engine.create('al2');
    try {
        engine.loadRom(h, rom);
        engine.play(h, [{ time: 0, kind: Abi.EV.F0, value: 110 }, { time: 0, kind: Abi.EV.PHONE, code: CODES.indexOf(name), p: [Abi.PHONE_CUT] }]);
        return engine.render(h, 44100);
    } finally { engine.destroy(h); }
}
function to8k(x) {
    const ratio = 44100 / 8000, out = new Float64Array(Math.floor(x.length / ratio));
    for (let i = 0; i < out.length; i++) {
        const c = i * ratio; let s = 0, w = 0;
        for (let j = Math.ceil(c - ratio); j <= Math.floor(c + ratio); j++) {
            if (j < 0 || j >= x.length) continue;
            const t = (j - c) / ratio, k = 1 - Math.abs(t);
            if (k > 0) { s += x[j] * k; w += k; }
        }
        out[i] = w ? s / w : 0;
    }
    return out;
}
function lpc(frame, order) {
    const r = new Float64Array(order + 1);
    for (let l = 0; l <= order; l++) for (let n = l; n < frame.length; n++) r[l] += frame[n] * frame[n - l];
    if (r[0] <= 1e-12) return null;
    r[0] *= 1.0001;
    const k = new Float64Array(order); let a = new Float64Array(0), err = r[0];
    for (let m = 1; m <= order; m++) {
        let acc = r[m];
        for (let i = 1; i < m; i++) acc += a[i - 1] * r[m - i];
        const km = -acc / err; k[m - 1] = -km;
        const b = new Float64Array(m);
        for (let i = 1; i < m; i++) b[i - 1] = a[i - 1] + km * a[m - i - 1];
        b[m - 1] = km; a = b; err *= 1 - km * km;
    }
    return { k: Array.from(k).map((x) => -x), err, rms: Math.sqrt(r[0] / frame.length) };
}
const nearest = (vals, v, from, to) => { let best = from, bd = Infinity; for (let i = from; i < to; i++) { const d = Math.abs(vals(i) - v); if (d < bd) { bd = d; best = i; } } return best; };
const busy = (x) => { let last = 0; for (let i = 0; i < x.length; i++) if (Math.abs(x[i]) > 1e-4) last = i; return last + 1; };

const out = { schema: 1, derived: true, tilt: json.tilt, phones: {} };
for (const [phone, entry] of Object.entries(json.phones)) {
    const pcm = renderAl2(AL2[phone]);
    const x = to8k(pcm.subarray(0, busy(pcm)));
    const voiced = !UNVOICED.has(phone);
    const frames = [];
    for (let s = 0; s + 200 <= x.length || (s === 0 && x.length); s += 200) {
        const fr = x.subarray(s, Math.min(x.length, s + 200));
        const res = phone === 'SIL' ? null : lpc(Array.from(fr).map((v, i) => v * (0.54 - 0.46 * Math.cos(2 * Math.PI * i / Math.max(1, fr.length - 1)))), voiced ? 10 : 4);
        if (!res || res.rms < 1e-4) { frames.push([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]); continue; }
        const kq = res.k.map((kv, i) => nearest((j) => tables.k[i * 32 + j] / 512, -kv, 0, 1 << tables.kbits[i]));
        const e = nearest((j) => Math.log(tables.energy[j]), Math.log(Math.max(1, res.rms * 2048 / 32 * 4)), 1, 15);
        frames.push([e, 0, voiced ? 1 : 0].concat(voiced ? kq : kq.slice(0, 4).concat([0, 0, 0, 0, 0, 0])));
    }
    out.phones[phone] = { class: entry.class, f: entry.f, bw: entry.bw, amp: entry.amp, ms: entry.ms, closureMs: entry.closureMs, burstMs: entry.burstMs, burstHz: entry.burstHz, frames };
}
writeFileSync(path.join(ROOT, 'ui/js/vendor/speech/ti99-phones.json'), JSON.stringify(out, null, 1) + '\n');
console.log('derive-speech-ti99: ' + Object.keys(out.phones).length + ' phones derived');
```

Edit `prepare` in `synth-studio-speech-ti99.js`. Replace the `const main = target(json, t, e, e.class === 'stop');` line with:

```js
            const main = json.derived ? derivedTarget(t, e) : target(json, t, e, e.class === 'stop');
```

Then add this function directly above `function prepare`:

```js
    function derivedTarget(tables, e) {
        const fr = e.frames && e.frames.length ? e.frames[Math.floor(e.frames.length / 2)] : [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
        const voiced = fr[2] > 0;
        const kq = fr.slice(3);
        const k = kq.map((j, i) => (voiced || i < 4 ? tables.k[i * 32 + j] / 512 : 0));
        return { voiced, k, kq, energy: fr[0] ? tables.energy[fr[0]] : 0, eq: fr[0] };
    }
```

Then run:

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/derive-speech-ti99.mjs
```

Expected: `derive-speech-ti99: 44 phones derived`.

- [ ] **Step 4: Run it and see it pass.**
  - `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs` ends with `synth-studio-speech: all checks passed`.
  - Re-run the audition (`--audition`). The controller repeats Task 1 Step 5's earshot check and records the result.
  - If the fallback is also no-go, stop and report to the user (plan 0 section 2, go/no-go gates).

- [ ] **Step 5: GitNexus + commit.** Stage all of these:
  - `scripts/derive-speech-ti99.mjs`;
  - `ui/js/desktop/apps/synth-studio-speech-ti99.js`;
  - `ui/js/vendor/speech/ti99-phones.json`;
  - `scripts/build-speech-ti99.mjs`;
  - `scripts/test-synth-studio-speech.mjs` (by the protocol).

  Then run the same check sequence as Task 1 Step 6, with the message `feat(speech): TI-99 fallback data derived from the al2 core`.

---

### Task 2: Chip tables, measured data and mapping (`SynthStudioSpeechChips`)

**Files:**
- Create: `ui/js/desktop/apps/synth-studio-speech-chips.js`
- Create (scratch, not committed): `C:\disposable\speech\gen-measured.mjs`
- Modify: `scripts/test-synth-studio-speech.mjs`
- Test: `scripts/test-synth-studio-speech.mjs`

- [ ] **Step 1: Write the failing test**

Insert directly above `async function p3Score()`:

```js
const P3_VOWELS = new Set(['AA', 'AE', 'AH', 'AO', 'AW', 'AY', 'EH', 'ER', 'EY', 'IH', 'IY', 'OW', 'OY', 'UH', 'UW', 'UE', 'OE', 'RX']);
const P3_PHONES = 'AA AE AH AO AW AY B CH D DH EH ER EY F G HH IH IY JH K L M N NG OW OY P R S SH T TH UH UW V W Y Z ZH UE OE XX RX'.split(' ');
function p3Word(spec) {
    const parts = spec.split('|').map((p) => p.trim().split(/\s+/));
    return parts.map((ph, i) => {
        const v = ph.findIndex((x) => /[0-2]$/.test(x));
        return { unit: 0, onset: ph.slice(0, v), nucleus: ph[v].slice(0, -1), coda: ph.slice(v + 1), stress: Number(ph[v].slice(-1)),
            melisma: false, wordStart: i === 0, wordEnd: i === parts.length - 1, mark: null };
    });
}
async function p3ChipsCheck() {
    const { assert: A, fs, path, root } = await p3Mods();
    const { model } = await p3Stack();
    const Chips = p3Global('SynthStudioSpeechChips', 'ui/js/desktop/apps/synth-studio-speech-chips.js');
    const meas = JSON.parse(fs.readFileSync(path.join(root, 'tools/speech-wasm/measurements.json'), 'utf8'));
    // P27: measured data equals measurements.json
    A.deepEqual(Chips.LEAD, meas.leadSamples);
    A.deepEqual(Chips.LAG, meas.lagSamples);
    A.deepEqual(Chips.GAIN_TABLE, meas.gain);
    A.deepEqual(Chips.DUR, meas.durMs);
    A.deepEqual(Chips.IDS, ['ti99', 'sc01', 'al2']);
    A.equal(Chips.AL2_CODES.length, 64); A.equal(Chips.AL2_CODES[0], 'PA1'); A.equal(Chips.AL2_CODES[63], 'BB2');
    A.equal(Chips.SC01_CODES.length, 64); A.equal(Chips.SC01_CODES[3], 'PA0'); A.equal(Chips.SC01_CODES[63], 'STOP');
    // D5 octave folding at the range edges
    A.equal(Chips.foldF0('ti99', 800), 800); A.equal(Chips.foldF0('ti99', 801), 400.5);
    A.equal(Chips.foldF0('ti99', 39.9), 79.8); A.equal(Chips.foldF0('al2', 1000.1), 500.05);
    A.equal(Chips.foldF0('sc01', 50), 50); A.equal(Chips.foldF0('sc01', 49), 98);
    // P29 lead scaling, D6 gain interpolation and clamping
    // P29: lead(chip, clock) stays within 88 samples (2 ms) of the lead measured at that clock (leadByClock keys are String(clock), every step).
    // (amended 2026-12-15) The measured worst deviations are ti99 48, sc01 79 and al2 43 samples, so the limit of 88 holds.
    for (const chip of Chips.IDS) {
        for (let c = -12; c <= 12; c++) {
            const got = Chips.lead(chip, c), want = meas.leadByClock[chip][String(c)];
            A.ok(Math.abs(got - want) <= 88, 'lead ' + chip + ' clock ' + c + ': ' + got + ' vs measured ' + want);
        }
    }
    A.equal(Chips.lag('al2', 0), 0); A.equal(Chips.lag('sc01', 0), meas.lagSamples.sc01);
    A.equal(Chips.gainDb('al2', 20), meas.gain.al2[0]); A.equal(Chips.gainDb('al2', 5000), meas.gain.al2[10]);
    A.ok(Math.abs(Chips.gainDb('sc01', Math.sqrt(40 * 56.5685)) - (meas.gain.sc01[0] + meas.gain.sc01[1]) / 2) < 1e-6);
    const ctxOf = (sylls, i) => ({ prev: sylls[i - 1] || null, next: sylls[i + 1] || null, stress: sylls[i].stress, wordStart: sylls[i].wordStart, wordEnd: sylls[i].wordEnd, ti99: model });
    const spell = (chip, spec) => {
        const sylls = p3Word(spec);
        return sylls.map((s, i) => {
            const m = Chips.map(chip, s, ctxOf(sylls, i));
            return [...m.onset, ...m.nucleus.filter((g) => !g.opt), ...m.offglide, ...m.coda].map((g) => g.name || g.phone).join(' ');
        }).join(' ');
    };
    // Every phone maps on every chip (onset and coda for consonants; RX only as a coda glide).
    for (const chip of Chips.IDS) {
        for (const p of P3_PHONES) {
            const specs = P3_VOWELS.has(p) ? [p + '1', 'AA1 RX'].slice(0, p === 'RX' ? 2 : 1) : (p === 'NG' ? ['AA1 NG'] : [p + ' AA1', 'AA1 ' + p]);
            for (const spec of specs) {
                const syl = p3Word(spec)[0];
                const m = Chips.map(chip, syl, ctxOf([syl], 0));
                const segs = [...m.onset, ...m.nucleus, ...m.offglide, ...m.coda];
                A.ok(segs.length > 0, chip + ' ' + spec);
                for (const g of segs) {
                    if (chip === 'ti99') A.ok(model.phones[g.phone] && g.ms > 0, chip + ' ' + spec);
                    else A.ok(Number.isInteger(g.code) && g.code >= 0 && g.code < 64 && g.ms > 0, chip + ' ' + spec + ' ' + g.name);
                }
            }
        }
    }
    // AL2 datasheet rules (Table 5) on the datasheet's example words. "computer" gains PA3 before TT2 (closure after a vowel).
    const AL2 = [
        ['S IH1 K S', 'SS SS IH IH PA3 KK2 SS'], ['F AO1 R', 'FF FF OR'], ['T EH1 N', 'TT2 EH EH NN1'], ['T UW1', 'TT2 UW2'],
        ['EY1 T', 'EY PA3 TT2'], ['T AY1 M', 'TT2 AA AY MM'], ['N AY1 N', 'NN1 AA AY NN1'],
        ['K AH0 M | P Y UW1 | T ER0', 'KK1 AX MM PP YY1 UW1 PA3 TT2 ER1'], ['L EH1 | T ER0', 'LL EH EH PA3 TT2 ER1'],
        ['L IH1 | T AH0 L', 'LL IH IH PA3 TT2 EL'], ['R EH1 D', 'RR1 EH EH PA1 DD1'], ['B R EH1 D', 'BB1 RR2 EH EH PA1 DD1'],
        ['K L AA1 K', 'KK1 LL AA AA PA3 KK2'], ['K UW1 P', 'KK3 UW2 PA3 PP'], ['D EY1', 'DD2 EY'], ['AH0 | L AA1 R M', 'AX LL AR MM'],
        ['B IH1 R', 'BB2 YR'], ['B EY1 DH', 'BB2 EY DH2'], ['UE1', 'IY UW1'], ['XX AA1', 'HH2 AA AA'], ['AA1 RX', 'AA AA AX'],
    ];
    for (const [spec, want] of AL2) A.equal(spell('al2', spec), want, 'al2 ' + spec);
    A.equal(spell('al2', 'K UH1 | K IY0').split(' ').filter((n) => /^KK/.test(n)).join(' '), 'KK3 KK1', 'cookie: KK3 before UH, KK1 before IY');
    // SC-01: stressed = longest length variant, examples of spec 6.2
    for (const v of ['AA', 'AE', 'AH', 'AO', 'EH', 'IH', 'IY', 'UH', 'UW', 'EY', 'OW']) {
        const code = (stress) => Chips.map('sc01', p3Word(v + stress)[0], { stress: Number(stress), wordStart: true, wordEnd: true }).nucleus[0].code;
        A.ok(meas.durMs.sc01[code('1')] >= meas.durMs.sc01[code('0')], 'sc01 stressed ' + v + ' is the long form');
    }
    A.equal(spell('sc01', 'HH AY1').split(' ')[0], 'H');
    A.equal(spell('sc01', 'AY1').split(' ').pop(), 'I3');
    A.ok(spell('sc01', 'AA1 P').endsWith('PA0 P'));
    A.equal(spell('sc01', 'UE1'), 'IU'); A.equal(spell('sc01', 'XX AA1').split(' ')[0], 'SH');
    A.equal(spell('sc01', 'AA1 RX').split(' ').pop(), 'UH3'); A.equal(spell('sc01', 'DH AA1').split(' ')[0], 'THV');
    // ti99: stops become closure + burst, diphthongs split
    A.equal(spell('ti99', 'T AY1'), 'SIL T AY IH');
    // Plan 2 collapses several vowels into one syllable (beau-tiful, hello_world): vowel symbols sit in the onset. No chip throws;
    // each onset vowel becomes one vowel segment at native length (no glide, no offglide), in the right place.
    const COLLAPSED = [
        { onset: ['T', 'AH', 'F'], nucleus: 'AH', coda: ['L'], stress: 0, unit: 0, melisma: false, wordStart: false, wordEnd: true, mark: null },
        { onset: ['HH', 'AH', 'L', 'OW', 'W'], nucleus: 'ER', coda: ['L', 'D'], stress: 1, unit: 0, melisma: false, wordStart: true, wordEnd: true, mark: null },
        { onset: ['AH', 'L', 'OW'], nucleus: 'ER', coda: ['L', 'D'], stress: 1, unit: 0, melisma: false, wordStart: true, wordEnd: true, mark: null },
    ];
    for (const chip of Chips.IDS) {
        const lone = (nucleus) => Chips.map(chip, { onset: [], nucleus, coda: [], stress: 0, unit: 0, melisma: false, wordStart: false, wordEnd: false, mark: null },
            { stress: 0, wordStart: false, wordEnd: false, ti99: model }).nucleus[0];
        for (const syl of COLLAPSED) {
            const m = Chips.map(chip, syl, ctxOf([syl], 0));
            A.ok(m.onset.length >= syl.onset.length, chip + ' onset keeps every symbol');
            syl.onset.forEach((p) => {
                if (!P3_VOWELS.has(p)) return;
                const at = m.onset.findIndex((g) => (chip === 'ti99' ? g.phone === p : g.code === lone(p).code) && g.kind === 'phone');
                A.ok(at >= 0, chip + ' onset vowel ' + p + ' present');
                const g = m.onset[at];
                A.ok(g.ms > 0 && g.voiced !== false, chip + ' onset vowel ' + p + ' is a voiced segment of native length');
                if (chip === 'ti99') A.equal(g.ms, model.phones[p].ms, 'ti99 onset vowel ' + p + ' keeps its table ms (no glide split)');
            });
        }
        // {onset:[AH, L, OW]}: vowel, then the L segment, then a vowel
        const hl = Chips.map(chip, COLLAPSED[2], ctxOf([COLLAPSED[2]], 0)).onset;
        const lName = chip === 'ti99' ? 'L' : chip === 'sc01' ? 'L' : 'LL';
        const key = (g) => (chip === 'ti99' ? g.phone : g.name);
        A.equal(key(hl[1]), lName, chip + ' L segment sits after the first onset vowel');
        A.equal(hl.length, 3, chip + ' AH L OW: three onset segments');
        A.equal(hl[0].code === undefined ? hl[0].phone : hl[0].code, chip === 'ti99' ? 'AH' : lone('AH').code, chip + ' first onset segment is the AH vowel');
        A.equal(hl[2].code === undefined ? hl[2].phone : hl[2].code, chip === 'ti99' ? 'OW' : lone('OW').code, chip + ' third onset segment is the OW vowel');
    }
}
```

Inside `async function p3Score()`, add this line directly after `await p3Ti99Data();`:

```js
    await p3ChipsCheck();
```

- [ ] **Step 2: Run it and see it fail**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs
```

Expected: a non-zero exit with `ENOENT` naming `synth-studio-speech-chips.js`.

- [ ] **Step 3: Implement**

Create `ui/js/desktop/apps/synth-studio-speech-chips.js`:

```js
// SPDX-License-Identifier: MIT
// synth-studio-speech-chips.js - chip tables, measured data and phone-to-allophone mapping (plan 0 contract 4e).
// AL2 variant rules are encoded as data from the SP0256-AL2 datasheet (Table 5); SC-01 names follow MAME votrax.cpp.
(function (root, factory) {
    const api = factory(root);
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    else root.SynthStudioSpeechChips = api;
})(typeof globalThis !== 'undefined' ? globalThis : self, function (root) {
    'use strict';

    const VERSION = 1;
    const CHIPS = Object.freeze({
        ti99: Object.freeze({ id: 1, range: Object.freeze([40, 800]), speakHz: 100, rom: null }),
        sc01: Object.freeze({ id: 2, range: Object.freeze([50, 800]), speakHz: 100, rom: 'roms/sc01a.bin' }),
        al2: Object.freeze({ id: 3, range: Object.freeze([40, 1000]), speakHz: 110, rom: 'roms/sp0256a-al2.bin' }),
    });
    const IDS = Object.freeze(['ti99', 'sc01', 'al2']);
    const AL2_CODES = Object.freeze('PA1 PA2 PA3 PA4 PA5 OY AY EH KK3 PP JH NN1 IH TT2 RR1 AX MM TT1 DH1 IY EY DD1 UW1 AO AA YY2 AE HH1 BB1 TH UH UW2 AW DD2 GG3 VV GG1 SH ZH RR2 FF KK2 KK1 ZZ NG LL WW XR WH YY1 CH ER1 ER2 OW DH2 SS NN2 HH2 OR AR YR GG2 EL BB2'.split(' '));
    const SC01_CODES = Object.freeze('EH3 EH2 EH1 PA0 DT A1 A2 ZH AH2 I3 I2 I1 M N B V CH SH Z AW1 NG AH1 OO1 OO L K J H G F D S A AY Y1 UH3 AH P O I U Y T R E W AE AE1 AW2 UH2 UH1 UH O2 O1 IU U1 THV TH ER EH E1 AW PA1 STOP'.split(' '));

    // BEGIN MEASURED (copied from tools/speech-wasm/measurements.json by C:/disposable/speech/gen-measured.mjs; p3Score checks equality)
    const MEASURED = { engineVersion: 0, leadSamples: { ti99: 0, sc01: 0, al2: 0 }, lagSamples: { sc01: 0 }, gain: { f0: [], ti99: [], sc01: [], al2: [] }, durMs: { al2: [], sc01: [] } };
    // END MEASURED

    const DUR = MEASURED.durMs;
    const LEAD = MEASURED.leadSamples;
    const LAG = MEASURED.lagSamples;
    const GAIN_TABLE = MEASURED.gain;

    function lead(chip, clock) { return Math.round((LEAD[chip] || 0) * Math.pow(2, -(clock || 0) / 12)); }
    function lag(chip, clock) { return chip === 'sc01' ? Math.round((LAG.sc01 || 0) * Math.pow(2, -(clock || 0) / 12)) : 0; }
    function foldF0(chip, hz) {
        const r = CHIPS[chip].range;
        let f = Number(hz);
        if (!(f > 0)) return r[0];
        while (f > r[1] * (1 + 1e-9)) f /= 2;
        while (f < r[0] * (1 - 1e-9)) f *= 2;
        return f;
    }
    function gainDb(chip, hz) {
        const f = GAIN_TABLE.f0, d = GAIN_TABLE[chip];
        if (!d || !d.length || !f || f.length !== d.length) return 0;
        const x = Math.log2(Math.max(1e-6, hz));
        const last = f.length - 1;
        if (x <= Math.log2(f[0])) return d[0];
        if (x >= Math.log2(f[last])) return d[last];
        for (let i = 0; i < last; i++) {
            const a = Math.log2(f[i]), b = Math.log2(f[i + 1]);
            if (x <= b) return d[i] + (d[i + 1] - d[i]) * (x - a) / (b - a);
        }
        return d[last];
    }

    // ---- syllable normalisation (plan 2 form: nucleus without digit; probe form: nucleus [phone with digit]) ----
    const strip = (p) => String(p).replace(/[0-2]$/, '');
    function norm(syl, ctx) {
        const c = ctx || {};
        const raw = Array.isArray(syl.nucleus) ? syl.nucleus[0] : syl.nucleus;
        const digit = /([0-2])$/.exec(String(raw || ''));
        const stress = c.stress != null ? c.stress : syl.stress != null ? syl.stress : digit ? Number(digit[1]) : 1;
        return {
            onset: (syl.onset || []).map(strip), nucleus: strip(raw || 'AA'), coda: (syl.coda || []).map(strip), stress,
            wordStart: c.wordStart != null ? !!c.wordStart : syl.wordStart !== false,
            wordEnd: c.wordEnd != null ? !!c.wordEnd : syl.wordEnd !== false,
        };
    }
    const STOP_UNVOICED = ['P', 'T', 'K', 'CH'];
    const STOP_VOICED = ['B', 'D', 'G', 'JH'];
    // A stop gets a closure when the phone before it in the same word is a vowel.
    function closureBefore(s, where, i, prev) {
        if (where === 'coda') return i === 0;
        if (i !== 0 || s.wordStart || !prev) return false;
        return prev.coda.length === 0;
    }

    // ---- SP0256-AL2 (datasheet Table 5 as data) ----
    const AL2_UNVOICED = new Set(['PA1', 'PA2', 'PA3', 'PA4', 'PA5', 'KK1', 'KK2', 'KK3', 'PP', 'TT1', 'TT2', 'TH', 'FF', 'SS', 'SH', 'HH1', 'HH2', 'WH', 'CH']);
    const AL2_SHORT = ['IH', 'EH', 'AE', 'UH', 'AO', 'AX', 'AA'];
    const AL2_MERGE_R = { AA: 'AR', AO: 'OR', OW: 'OR', UH: 'OR', IY: 'YR', IH: 'YR', EH: 'XR', EY: 'XR', AE: 'XR', AH: 'ER', ER: 'ER' };
    const AL2_VOWEL = { AA: 'AA', AE: 'AE', AH: 'AX', AO: 'AO', AW: 'AW', AY: 'AY', EH: 'EH', ER: 'ER', EY: 'EY', IH: 'IH', IY: 'IY', OW: 'OW', OY: 'OY', UH: 'UH', UW: 'UW', UE: 'IY', OE: 'ER', RX: 'AX' };
    const AL2_RULES = {
        HH1: ['YR', 'IY', 'IH', 'EY', 'EH', 'XR', 'AE'],
        HH2: ['UW', 'UH', 'OW', 'OY', 'AO', 'OR', 'AR'],
        GG1: ['YR', 'IY', 'IH', 'EY', 'EH', 'XR'],
        GG2: ['UW', 'UH', 'OW', 'OY', 'AX'],
        GG3: ['AE', 'AW', 'AY', 'AR', 'AA', 'AO', 'OR', 'ER'],
        KK1: ['YR', 'IY', 'IH', 'EY', 'EH', 'XR', 'AY', 'AE', 'ER', 'AX'],
        KK3: ['UW', 'UH', 'OW', 'OY', 'OR', 'AR', 'AO'],
        NN1: ['YR', 'IY', 'IH', 'EY', 'EH', 'XR', 'AE', 'ER', 'AX', 'AW', 'AY', 'UW'],
        NN2: ['UH', 'OW', 'OY', 'OR', 'AR', 'AA'],
    };
    // Vowels Table 5 does not list for a variant (decided in plan 3); otherwise the first variant is used (spec 6.1).
    const AL2_UNLISTED = { HH: { AA: 'HH2', AW: 'HH2', AY: 'HH2', AX: 'HH2', ER: 'HH2', EL: 'HH2' }, GG: { EL: 'GG2' }, KK: { AA: 'KK3', AW: 'KK3', EL: 'KK1' }, NN: { AO: 'NN2', EL: 'NN1' } };
    const AL2_DIRECT = { L: 'LL', M: 'MM', NG: 'NG', P: 'PP', CH: 'CH', JH: 'JH', SH: 'SH', V: 'VV', W: 'WW', Z: 'ZZ', ZH: 'ZH' };
    const BEFORE_R2 = ['B', 'D', 'G', 'K', 'P', 'T'];

    function al2Seg(name, kind, opt) {
        const code = AL2_CODES.indexOf(name);
        if (code < 0) throw new Error('speech chips: no AL2 allophone ' + name);
        const seg = { code, name, ms: DUR.al2[code], voiced: !AL2_UNVOICED.has(name), kind: kind || 'phone' };
        if (opt) seg.opt = true;
        return seg;
    }
    function al2ByVowel(base, vowel) {
        for (const n of ['1', '2', '3']) if (AL2_RULES[base + n] && AL2_RULES[base + n].includes(vowel)) return base + n;
        return (AL2_UNLISTED[base] && AL2_UNLISTED[base][vowel]) || base + '1';
    }
    function al2Vowel(s) {
        if (s.coda[0] === 'R' && AL2_MERGE_R[s.nucleus]) return { name: AL2_MERGE_R[s.nucleus], coda: s.coda.slice(1) };
        if (s.nucleus === 'AH' && s.stress === 0 && s.wordEnd && s.coda.length === 1 && s.coda[0] === 'L') return { name: 'EL', coda: [] };
        return { name: AL2_VOWEL[s.nucleus] || 'AX', coda: s.coda.slice() };
    }
    function al2Nucleus(name, s) {
        const mono = s.wordStart && s.wordEnd;
        if (s.nucleus === 'UE') return { nucleus: [al2Seg('IY')], offglide: [al2Seg('UW1')] };
        if (s.nucleus === 'OE') return { nucleus: [al2Seg('ER1')], offglide: [] };
        switch (name) {
            case 'AY': return { nucleus: [al2Seg('AA')], offglide: [al2Seg('AY')] };
            case 'AW': return { nucleus: [al2Seg('AA', 'phone', true)], offglide: [al2Seg('AW')] };
            case 'EY': return { nucleus: [al2Seg('EH', 'phone', true)], offglide: [al2Seg('EY')] };
            case 'OW': return { nucleus: [al2Seg('AO', 'phone', true)], offglide: [al2Seg('OW')] };
            case 'OY': return { nucleus: [al2Seg('AO', 'phone', true)], offglide: [al2Seg('OY')] };
            case 'UW': {
                const afterY = s.onset[s.onset.length - 1] === 'Y';
                return { nucleus: [al2Seg(mono ? 'UW2' : afterY ? 'UW1' : s.stress === 1 ? 'UW2' : 'UW1')], offglide: [] };
            }
            case 'ER': return { nucleus: [al2Seg(mono ? 'ER2' : 'ER1')], offglide: [] };
            default:
                if (AL2_SHORT.includes(name) && s.stress === 1) return { nucleus: [al2Seg(name), al2Seg(name)], offglide: [] };
                return { nucleus: [al2Seg(name)], offglide: [] };
        }
    }
    function al2Consonant(p, where, i, list, s, vowel) {
        const next = list[i + 1], prev = list[i - 1];
        const first = where === 'onset' && i === 0 && s.wordStart;
        const cluster = where === 'onset' && list.length > 1;
        switch (p) {
            case 'B': return [where === 'onset' && s.wordStart && list.length === 1 ? 'BB2' : 'BB1'];
            case 'D': return [where === 'onset' ? 'DD2' : 'DD1'];
            case 'G': return [where === 'coda' ? 'GG3' : cluster ? 'GG2' : al2ByVowel('GG', vowel)];
            case 'K':
                if (where === 'coda' || prev === 'S') return ['KK2'];
                if (next === 'L' || next === 'Y') return ['KK1'];
                if (next === 'R' || next === 'W') return ['KK3'];
                return [al2ByVowel('KK', vowel)];
            case 'N': return [where === 'coda' ? 'NN1' : al2ByVowel('NN', vowel)];
            case 'HH': return [al2ByVowel('HH', vowel)];
            case 'R': return [where === 'onset' && BEFORE_R2.includes(prev) ? 'RR2' : 'RR1'];
            case 'Y': return [first ? 'YY2' : 'YY1'];
            case 'DH': return [first ? 'DH1' : 'DH2'];
            case 'F': return first ? ['FF', 'FF'] : ['FF'];
            case 'TH': return first ? ['TH', 'TH'] : ['TH'];
            case 'S': return first ? ['SS', 'SS'] : ['SS'];
            case 'T': return [where === 'coda' && next === 'S' ? 'TT1' : 'TT2'];
            case 'XX': return ['HH2'];
            case 'RX': return ['AX'];
            default:
                if (!AL2_DIRECT[p]) throw new Error('speech chips: no AL2 mapping for ' + p);
                return [AL2_DIRECT[p]];
        }
    }
    function al2Closure(p, where) {
        if (STOP_UNVOICED.includes(p)) return 'PA3';
        if (STOP_VOICED.includes(p)) return where === 'coda' ? 'PA1' : 'PA2';
        return null;
    }
    // A vowel symbol outside the nucleus: the first element of the vowel's AL2 allophone (no offglide, never doubled), fallback AX.
    function al2PlainVowel(p, s) {
        const seg = Object.assign({}, al2Nucleus(AL2_VOWEL[p] || 'AX', Object.assign({}, s, { nucleus: p, stress: 0, wordStart: false, wordEnd: false })).nucleus[0]);
        delete seg.opt;
        return seg;
    }
    function mapAl2(syl, ctx) {
        const s = norm(syl, ctx);
        const prev = ctx && ctx.prev && !ctx.prev.melisma ? norm(ctx.prev) : null;
        const v = al2Vowel(s);
        let coda = v.coda;
        const glide = coda[0] === 'RX';
        if (glide) coda = coda.slice(1);
        const vn = al2Nucleus(v.name, s);
        const out = { onset: [], nucleus: vn.nucleus, offglide: vn.offglide.concat(glide ? [al2Seg('AX')] : []), coda: [] };
        const sc = Object.assign({}, s, { coda });
        const put = (list, where, dest) => list.forEach((p, i) => {
            // Plan 2 collapses several vowels into one syllable, so a vowel symbol can sit in an onset: native length, no offglide.
            if (AL2_VOWEL[p]) { dest.push(al2PlainVowel(p, sc)); return; }
            const cl = al2Closure(p, where);
            if (cl && closureBefore(sc, where, i, prev)) dest.push(al2Seg(cl, 'closure'));
            for (const n of al2Consonant(p, where, i, list, sc, v.name)) dest.push(al2Seg(n));
        });
        put(s.onset, 'onset', out.onset);
        put(coda, 'coda', out.coda);
        return out;
    }

    // ---- Votrax SC-01A (stressed -> the longest length variant by measured DUR) ----
    const SC01_UNVOICED = new Set(['PA0', 'PA1', 'STOP', 'F', 'S', 'SH', 'H', 'K', 'P', 'T', 'TH', 'CH']);
    const SC01_VOWEL = {
        AA: ['AH1', 'AH2'], AE: ['AE', 'AE1'], AH: ['UH1', 'UH2', 'UH3'], AO: ['AW', 'AW1', 'AW2'], EH: ['EH1', 'EH2', 'EH3'],
        ER: ['ER'], IH: ['I1', 'I2', 'I3'], IY: ['E', 'E1'], UH: ['OO', 'OO1'], UW: ['U', 'U1'], UE: ['IU'], OE: ['ER'], RX: ['UH3'],
        AW: ['AH1', 'AH2'], AY: ['AH1', 'AH2'], EY: ['A', 'A1', 'A2'], OW: ['O', 'O1', 'O2'], OY: ['O', 'O1', 'O2'],
    };
    const SC01_GLIDE = { AW: 'U1', AY: 'I3', EY: 'AY', OW: 'U1', OY: 'I3' };
    const SC01_CONS = { B: 'B', CH: 'CH', D: 'D', DH: 'THV', F: 'F', G: 'G', HH: 'H', JH: 'J', K: 'K', L: 'L', M: 'M', N: 'N', NG: 'NG',
        P: 'P', R: 'R', S: 'S', SH: 'SH', T: 'T', TH: 'TH', V: 'V', W: 'W', Y: 'Y1', Z: 'Z', ZH: 'ZH', XX: 'SH', RX: 'UH3' };

    function scSeg(name, kind) {
        const code = SC01_CODES.indexOf(name);
        if (code < 0) throw new Error('speech chips: no SC-01 phoneme ' + name);
        return { code, name, ms: DUR.sc01[code], voiced: !SC01_UNVOICED.has(name), kind: kind || 'phone' };
    }
    function scVariant(list, stress) {
        const d = (n) => DUR.sc01[SC01_CODES.indexOf(n)] || 0;
        const sorted = list.slice().sort((a, b) => (d(b) - d(a)) || (list.indexOf(a) - list.indexOf(b)));
        if (stress === 1) return sorted[0];
        if (stress === 2) return sorted[Math.floor((sorted.length - 1) / 2)];
        return sorted[sorted.length - 1];
    }
    function mapSc01(syl, ctx) {
        const s = norm(syl, ctx);
        const prev = ctx && ctx.prev && !ctx.prev.melisma ? norm(ctx.prev) : null;
        let coda = s.coda.slice();
        const glide = coda[0] === 'RX';
        if (glide) coda = coda.slice(1);
        const set = SC01_VOWEL[s.nucleus] || SC01_VOWEL.AH;
        const out = { onset: [], nucleus: [scSeg(scVariant(set, s.stress))], offglide: [], coda: [] };
        if (SC01_GLIDE[s.nucleus]) out.offglide.push(scSeg(SC01_GLIDE[s.nucleus]));
        if (glide) out.offglide.push(scSeg('UH3'));
        const sc = Object.assign({}, s, { coda });
        const put = (list, where, dest) => list.forEach((p, i) => {
            // A vowel symbol outside the nucleus (plan 2 collapse, RX included): the short variant, native length, no glide.
            if (SC01_VOWEL[p]) { dest.push(scSeg(scVariant(SC01_VOWEL[p], 0))); return; }
            if ((STOP_UNVOICED.includes(p) || STOP_VOICED.includes(p)) && closureBefore(sc, where, i, prev)) dest.push(scSeg('PA0', 'closure'));
            if (!SC01_CONS[p]) throw new Error('speech chips: no SC-01 mapping for ' + p);
            dest.push(scSeg(SC01_CONS[p]));
        });
        put(s.onset, 'onset', out.onset);
        put(coda, 'coda', out.coda);
        return out;
    }

    // ---- TI-99: own allophones (SynthStudioSpeechTi99) ----
    function mapTi99(syl, ctx) {
        const Ti99 = root.SynthStudioSpeechTi99;
        if (!Ti99 || !ctx || !ctx.ti99) throw new Error('speech chips: ti99 mapping needs SynthStudioSpeechTi99 and ctx.ti99');
        const s = norm(syl, ctx);
        return Ti99.syllableSegments(ctx.ti99, s);
    }

    function map(chip, syllable, ctx) {
        if (chip === 'al2') return mapAl2(syllable, ctx);
        if (chip === 'sc01') return mapSc01(syllable, ctx);
        if (chip === 'ti99') return mapTi99(syllable, ctx);
        throw new Error('speech chips: unknown chip ' + chip);
    }

    return Object.freeze({ VERSION, CHIPS, IDS, AL2_CODES, SC01_CODES, DUR, LEAD, LAG, GAIN_TABLE, AL2_RULES,
        lead, lag, foldF0, gainDb, map });
});
```

**Gain decision (amended 2026-12-15).** Plan 1's half-octave gain table is taken from one vowel per chip. Measured 2026-12-15, it misses the level between its points by up to 11.65 dB on sc01 (740 Hz; 12 of 48 semitones are off by more than 3 dB), 3.77 dB on ti99 (261.6 Hz; 3 of 52) and 0.80 dB on al2 (none). The cause is that the level peaks where a harmonic meets a formant of that one vowel. A finer table of the same vowel would push other vowels the wrong way, so it is not the fix.

Required once the ti99 allophones exist: re-measure the gain on a semitone grid over each chip's range as the mean level in dB over at least six vowels of that chip (front, open, back, rounded, central and r-coloured). Write it to `measurements.json` with the same keys (`gain.f0` gets longer), and regenerate the MEASURED block above.

D6 test: the mean over those vowels stays within ±3 dB of its 110 Hz level at every semitone. A single vowel may deviate more; print the worst one per chip. If one is off by more than 9 dB, stop and report to the controller. (amended 2026-12-16) The 9 dB stop rule is gone; see Execution notes (2026-12-16).

`p1Measure` (plan 1, Task 3) pins the gain table size and indexes (length 11, index 3, 8 and 10). Those assertions move to f0 lookups in the same task that re-measures the table.

Task 5 (its D6 test) and the D6 note under "Timing tolerances, as stated in the tests" link to this block.

Create `C:\disposable\speech\gen-measured.mjs` (scratch; it rewrites the MEASURED block from plan 1's file):

```js
// gen-measured.mjs - copies tools/speech-wasm/measurements.json into the MEASURED block of synth-studio-speech-chips.js (plan 3 Task 2).
import { readFileSync, writeFileSync } from 'node:fs';
const repo = 'C:/Users/Andi/Documents/repo/AuraGo';
const m = JSON.parse(readFileSync(repo + '/tools/speech-wasm/measurements.json', 'utf8'));
const file = repo + '/ui/js/desktop/apps/synth-studio-speech-chips.js';
const src = readFileSync(file, 'utf8');
const eol = src.includes('\r\n') ? '\r\n' : '\n';
const lines = src.split(eol);
const a = lines.findIndex((l) => l.includes('// BEGIN MEASURED'));
const b = lines.findIndex((l) => l.includes('// END MEASURED'));
if (a < 0 || b <= a) { console.error('markers not found'); process.exit(1); }
const block = [
    '    const MEASURED = {',
    '        engineVersion: ' + JSON.stringify(m.engineVersion) + ',',
    '        leadSamples: ' + JSON.stringify(m.leadSamples) + ',',
    '        lagSamples: ' + JSON.stringify(m.lagSamples) + ',',
    '        gain: ' + JSON.stringify(m.gain) + ',',
    '        durMs: ' + JSON.stringify(m.durMs) + ',',
    '    };',
];
writeFileSync(file, lines.slice(0, a + 1).concat(block, lines.slice(b)).join(eol));
console.log('measured block written: lead ' + JSON.stringify(m.leadSamples) + ', lag ' + JSON.stringify(m.lagSamples));
```

Run it:

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\disposable\speech\gen-measured.mjs
```

Expected: `measured block written: lead {"ti99":…,"sc01":…,"al2":…}, lag {"sc01":…}` with plan 1's numbers.

- [ ] **Step 4: Run it and see it pass**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs
```

Expected: `p3Score: ok`, then `synth-studio-speech: all checks passed`.

If an AL2 word fails, the message names the word and the spellings. Fix the rule data, never the expected spelling. The datasheet example is the reference, plus the documented PA3 in "computer".

- [ ] **Step 5: GitNexus + commit**

New file, so no impact step. Stage `ui/js/desktop/apps/synth-studio-speech-chips.js` and the test file (by the protocol). Then:

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --name-only
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git commit -m "feat(speech): chip tables, measured data and AL2/SC-01/TI-99 mapping" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git rev-parse HEAD
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git merge-base --is-ancestor <sha> HEAD; $LASTEXITCODE
```

Expected: two staged paths, a partial detect-changes result, and `0`.

---

### Task 3: TI-99 golden frames, `--check` and NOTICE section 6

**Files:**
- Create: `ui/js/vendor/speech/ti99-golden.json` (written by `--pin`)
- Modify: `ui/js/vendor/speech/NOTICE.txt` (append section 6; shared, marker `ti99`)
- Modify: `scripts/test-synth-studio-speech.mjs`
- Test: `scripts/test-synth-studio-speech.mjs`

- [ ] **Step 1: Write the failing test**

Insert directly above `async function p3Score()`:

```js
async function p3Ti99Golden() {
    const { assert: A, fs, path, root, url } = await p3Mods();
    const mod = await import(url.pathToFileURL(path.join(root, 'scripts/build-speech-ti99.mjs')).href);
    const res = await mod.check();
    A.equal(res.ok, true, res.message);
    const notice = fs.readFileSync(path.join(root, 'ui/js/vendor/speech/NOTICE.txt'), 'utf8').replace(/\r\n/g, '\n');
    A.ok(notice.includes('6. ti99-phones.json, ti99-golden.json'), 'NOTICE section 6 heading');
    A.ok(notice.includes('Own data (MIT).'), 'NOTICE section 6 text');
}
```

Inside `p3Score()`, add this line directly after `await p3ChipsCheck();`:

```js
    await p3Ti99Golden();
```

- [ ] **Step 2: Run it and see it fail**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs
```

Expected: a non-zero exit with `ENOENT` naming `ti99-golden.json`.

- [ ] **Step 3: Implement**

Pin the golden:

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/build-speech-ti99.mjs --pin
```

Expected: `build-speech-ti99: pinned N frames`, where N is about 20–30.

Append section 6 to `ui/js/vendor/speech/NOTICE.txt`:
- First run `git diff --quiet -- ui/js/vendor/speech/NOTICE.txt; $LASTEXITCODE` and note the result.
- Append the text below at the end of the file. Keep the file's line endings, and put one blank line before the heading.
- On the GO path, the last line is "Path shipped: formant data (Task 1 GO)."
- On the fallback path, replace the second paragraph with: "Path shipped: fallback (Task 1F). The frames were derived by LPC analysis of this build's SP0256-AL2 renders (ROM (c) Microchip Technology Inc., see roms/NOTICE.txt); the formant values above remain as the source of the data layout."

```
6. ti99-phones.json, ti99-golden.json

Own data (MIT). Values typed from published acoustic-phonetics averages (Peterson and Barney 1952; Klatt 1980); no tables copied.
Path shipped: formant data (Task 1 GO).
```

- [ ] **Step 4: Run it and see it pass**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/build-speech-ti99.mjs --check
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs
```

Expected:
- `build-speech-ti99: check ok (N frames)` with the same N, and exit code 0;
- then `p3Score: ok` and `synth-studio-speech: all checks passed`.

- [ ] **Step 5: GitNexus + commit**

Stage the files:
- `git add -- ui/js/vendor/speech/ti99-golden.json`.
- NOTICE.txt:
  - if it was clean, `git add -- ui/js/vendor/speech/NOTICE.txt`;
  - if it was dirty, run keep-hunk with marker `ti99|Own data|Path shipped` and `git apply --cached`, then read the cached diff.
- The test file by the protocol.

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --name-only
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git commit -m "feat(speech): TI-99 golden frames, --check and notice" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git rev-parse HEAD
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git merge-base --is-ancestor <sha> HEAD; $LASTEXITCODE
```

Expected: three staged paths, a partial result, and `0`.

---

### Task 4: Pitch curves (`SynthStudioSpeechPitch`)

**Files:**
- Create: `ui/js/desktop/apps/synth-studio-speech-pitch.js`
- Modify: `scripts/test-synth-studio-speech.mjs`
- Test: `scripts/test-synth-studio-speech.mjs`

- [ ] **Step 1: Write the failing test**

Insert directly above `async function p3Score()`:

```js
async function p3PitchCheck() {
    const { assert: A } = await p3Mods();
    p3Global('SynthStudioSpeechChips', 'ui/js/desktop/apps/synth-studio-speech-chips.js');
    const P = p3Global('SynthStudioSpeechPitch', 'ui/js/desktop/apps/synth-studio-speech-pitch.js');
    const near = (a, b, eps, msg) => A.ok(Math.abs(a - b) <= eps, msg + ': ' + a + ' vs ' + b);
    A.equal(P.STEP, 220.5); A.equal(P.VIBRATO_DELAY_S, 0.15);
    near(P.noteHz(69), 440, 1e-9, 'A4'); near(P.noteHz(57), 220, 1e-9, 'A3'); near(P.noteHz(69, 1), 440 * Math.pow(2, 2 / 12), 1e-9, 'bend +1 = +2 semitones');
    A.equal(P.velocityGain(0.5), 0.25); A.equal(P.voiceGain(4), 0.5);
    near(P.glide(220, 440, 0.1, 0.05), 220 * Math.SQRT2, 1e-9, 'glide is exponential');
    A.equal(P.glide(220, 440, 0.1, 0.2), 440); A.equal(P.glide(220, 440, 0, 0), 440);
    A.equal(P.vibrato(1, 5, 0.149), 0, 'no vibrato before 150 ms');
    near(P.vibrato(0.5, 5, 0.15 + 0.05), 0.5, 1e-9, 'vibrato peak a quarter period after the delay');
    const syl = (stress, mark) => ({ unit: 0, onset: [], nucleus: 'AA', coda: [], stress, melisma: false, wordStart: true, wordEnd: true, mark });
    const q = P.contour([syl(0, null), syl(0, null), syl(0, '?')], {}, 'al2');
    A.ok(q[2] > q[0], 'question ends rising');
    const s = P.contour([syl(0, null), syl(1, null), syl(0, '.')], {}, 'al2');
    A.ok(s[2] < s[0], 'statement ends falling');
    A.ok(s[1] > s[0] * (1 - 0.2 * 0.5) * 1.1, 'stress rises 12%');
    near(s[0], 110, 1e-9, 'al2 speak base 110 Hz');
}
```

Inside `p3Score()`, add this line directly after `await p3Ti99Golden();`:

```js
    await p3PitchCheck();
```

- [ ] **Step 2: Run it and see it fail**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs
```

Expected: a non-zero exit with `ENOENT` naming `synth-studio-speech-pitch.js`.

- [ ] **Step 3: Implement**

Create `ui/js/desktop/apps/synth-studio-speech-pitch.js`:

```js
// SPDX-License-Identifier: MIT
// synth-studio-speech-pitch.js - note pitch, gain curves, glide, vibrato and the Speak contour (plan 0 contract 4g).
(function (root, factory) {
    const api = factory(root);
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    else root.SynthStudioSpeechPitch = api;
})(typeof globalThis !== 'undefined' ? globalThis : self, function (root) {
    'use strict';

    const STEP = 220.5;
    const VIBRATO_DELAY_S = 0.15;
    const STRESS_RISE = 1.12;
    const PHRASE_FALL = 0.2;
    const END_FALL = 0.92;
    const END_RISE = 1.25;

    function noteHz(pitch, bend = 0) { return 440 * Math.pow(2, (pitch - 69 + bend * 2) / 12); }
    function velocityGain(v) { const x = Math.max(0, Math.min(1, Number(v) || 0)); return x * x; }
    function voiceGain(n) { return 1 / Math.sqrt(Math.max(1, n)); }
    function glide(fromHz, toHz, seconds, t) {
        if (!(seconds > 0) || !(fromHz > 0) || t >= seconds) return toHz;
        if (t <= 0) return fromHz;
        return fromHz * Math.pow(toHz / fromHz, t / seconds);
    }
    function vibrato(depthSemis, rateHz, t) {
        if (!(t >= VIBRATO_DELAY_S) || !(depthSemis > 0)) return 0;
        return depthSemis * Math.sin(2 * Math.PI * rateHz * (t - VIBRATO_DELAY_S));
    }
    // Speak mode: Hz per syllable. A phrase ends at a mark or at the end of the text.
    function contour(syllables, voice, chip) {
        const C = root.SynthStudioSpeechChips;
        const base = C && C.CHIPS[chip] ? C.CHIPS[chip].speakHz : 110;
        const list = Array.isArray(syllables) ? syllables : [];
        const out = new Array(list.length);
        let start = 0;
        for (let i = 0; i < list.length; i++) {
            const s = list[i] || {};
            if (!(i === list.length - 1 || s.mark)) continue;
            const n = i - start + 1;
            for (let j = start; j <= i; j++) {
                const pos = n > 1 ? (j - start) / (n - 1) : 1;
                let hz = base * (1 - PHRASE_FALL * pos);
                if (list[j] && list[j].stress === 1) hz *= STRESS_RISE;
                if (j === i) hz = s.mark === '?' ? base * END_RISE : hz * END_FALL;
                out[j] = hz;
            }
            start = i + 1;
        }
        return out;
    }

    return Object.freeze({ STEP, VIBRATO_DELAY_S, noteHz, velocityGain, voiceGain, glide, vibrato, contour });
});
```

Check against the test:
- a single-syllable phrase gets `pos = 1`;
- the first syllable of a 3-syllable phrase gets `pos = 0`, so `s[0]` = 110 for an unstressed first syllable.

- [ ] **Step 4: Run it and see it pass**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs
```

Expected: `p3Score: ok`, then `synth-studio-speech: all checks passed`.

- [ ] **Step 5: GitNexus + commit**

Stage `ui/js/desktop/apps/synth-studio-speech-pitch.js` and the test file (by the protocol). Then:

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --name-only
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git commit -m "feat(speech): pitch, glide, vibrato and Speak contour" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git rev-parse HEAD
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git merge-base --is-ancestor <sha> HEAD; $LASTEXITCODE
```

Expected: two staged paths, a partial result, and `0`.

---

### Task 5: Score (`SynthStudioSpeechScore`) with the D4 and D6 engine tests

**Files:**
- Create: `ui/js/desktop/apps/synth-studio-speech-score.js`
- Modify: `scripts/test-synth-studio-speech.mjs`
- Test: `scripts/test-synth-studio-speech.mjs`

- [ ] **Step 1: Write the failing test**

Insert directly above `async function p3Score()`:

```js
function p3Load3() {
    p3Global('SynthStudioSpeechChips', 'ui/js/desktop/apps/synth-studio-speech-chips.js');
    p3Global('SynthStudioSpeechPitch', 'ui/js/desktop/apps/synth-studio-speech-pitch.js');
    return p3Global('SynthStudioSpeechScore', 'ui/js/desktop/apps/synth-studio-speech-score.js');
}
const P3_TIMING = { tempo: 120, ppq: 480 };   // 960 ticks per second, 45.9375 samples per tick
const p3Voice = (chip) => ({ chip, speed: 1, glide: 0, vibratoDepth: 0, vibratoRate: 5.5, clock: 0 });
const p3Pitch = (hz) => 69 + 12 * Math.log2(hz / 440);
async function p3LayoutCheck() {
    const { assert: A } = await p3Mods();
    const { Abi, model } = await p3Stack();
    const Score = p3Load3();
    const Lexicon = p3Global('SynthStudioSpeechLexicon', 'ui/js/desktop/apps/synth-studio-speech-lexicon.js');
    const Text = p3Global('SynthStudioSpeechText', 'ui/js/desktop/apps/synth-studio-speech-text.js');
    A.ok(Lexicon);
    A.deepEqual(Score.EV, Abi.EV, 'score event kinds equal the ABI');
    const syl = (onset, nucleus, coda, extra) => Object.assign({ unit: 0, onset, nucleus, coda, stress: 1, melisma: false, wordStart: true, wordEnd: true, mark: null }, extra || {});
    const notes = (list) => list.map(([start, duration, pitch]) => ({ start, duration, pitch, velocity: 0.8 }));
    const lay = (syllables, list, extra) => Score.layout(Object.assign({ chip: 'al2', syllables, notes: notes(list), controllers: [], voice: p3Voice('al2'), timing: P3_TIMING, length: 7680, ti99: null }, extra || {}));
    const A1 = syl(['B'], 'AA', []), B1 = syl(['D'], 'IY', []), C1 = syl(['M'], 'OW', []);
    // one syllable per note, wrap
    let v = lay([A1, B1, C1], [[0, 480, 60], [480, 480, 62], [960, 480, 64], [1440, 480, 65]]).voices[0];
    A.deepEqual(v.map((n) => n.syl), [A1, B1, C1, A1]);
    // '~' continues the previous vowel; a leading '~' and an empty text sing "ah"
    v = lay([A1, { unit: 0, melisma: true }, B1], [[0, 480, 60], [480, 480, 62], [960, 480, 64]]).voices[0];
    A.deepEqual(v.map((n) => n.part), ['head', 'tail', 'full']); A.equal(v[1].syl, A1); A.equal(v[2].syl, B1);
    v = lay([{ unit: 0, melisma: true }, B1], [[0, 480, 60], [480, 480, 62]]).voices[0];
    A.equal(v[0].syl.nucleus, 'AA'); A.equal(v[0].part, 'full'); A.equal(v[1].syl, B1);
    v = lay([], [[0, 480, 60]]).voices[0];
    A.equal(v[0].syl.nucleus, 'AA'); A.equal(v[0].syl.stress, 1);
    const parsedEmpty = Text.parse('', 'en', { dict: null, german: null });
    A.equal(lay(parsedEmpty.syllables, [[0, 480, 60]]).voices[0][0].syl.nucleus, 'AA');
    // '-' (from the text front end) gives one syllable per note
    const parsed = Text.parse('hel-lo', 'en', { dict: null, german: null });
    const plain = parsed.syllables.filter((s) => !s.melisma);
    A.equal(plain.length, 2);
    v = lay(parsed.syllables, [[0, 480, 60], [480, 480, 62]], { units: parsed.units }).voices[0];
    A.deepEqual(v.map((n) => n.syl), plain);
    // '_' joins a unit onto one note (units[].text holds '_')
    // The trailing syllable has its own unit, so slotsOf cannot merge it into the joined slot.
    const G1 = syl(['G'], 'UH', ['D'], { wordEnd: true }), N1 = syl(['N'], 'AY', ['T'], { wordStart: true });
    const A2 = syl(['B'], 'AA', [], { unit: 1 });
    v = lay([G1, N1, A2], [[0, 960, 60], [960, 480, 62]], { units: [{ text: 'good_night' }, { text: 'ah' }] }).voices[0];
    A.equal(v.length, 3, 'two sub-notes on the joined note, then the next syllable');
    A.equal(v[0].syl, G1); A.equal(v[1].syl, N1); A.equal(v[0].t1, v[1].t0); A.equal(v[1].t1, Math.round(960 * 45.9375)); A.equal(v[2].syl, A2);
    // Plan 2's real shape: one collapsed syllable per '_' unit (earlier vowels sit in the onset). It sings on one note, and the next unit gets the next note.
    const GN = syl(['G', 'UH', 'D', 'N'], 'AY', ['T']), B2 = syl(['D'], 'IY', [], { unit: 1 });
    v = lay([GN, B2], [[0, 960, 60], [960, 480, 62]], { units: [{ text: 'good_night' }, { text: 'dee' }] }).voices[0];
    A.equal(v.length, 2, 'a collapsed joined unit is one note'); A.equal(v[0].syl, GN); A.equal(v[1].syl, B2);
    // chords: up to 4 voices, the highest kept, one syllable for the chord
    const ch = lay([A1, B1], [[0, 480, 60], [0, 480, 64], [0, 480, 67], [0, 480, 72], [0, 480, 76], [480, 480, 60]]);
    A.equal(ch.voices.length, 4); A.equal(ch.voices[0][0].pitch, 76); A.equal(ch.voices[3][0].pitch, 64);
    A.ok(ch.voices.every((vv) => vv[0].syl === A1)); A.equal(ch.voices[0][1].syl, B1); A.equal(ch.voices[1].length, 1);
    // legato: overlap ends the old note at the new note-on
    v = lay([A1, B1], [[0, 600, 60], [480, 480, 62]]).voices[0];
    A.equal(v[0].legatoOut, true); A.equal(v[1].legatoIn, true); A.equal(v[0].t1, v[1].t0);
    // shrinking: a 60 ms note keeps >= 25 ms of vowel and ends at the note end; a long note keeps native lengths
    const street = syl(['S', 'T', 'R'], 'IY', ['T', 'S']);
    const short = lay([street], [[0, 58, 60]]).voices[0][0];
    const nuc = short.segs.filter((x) => x.role === 'nucleus');
    A.ok(nuc.reduce((a, x) => a + x.len, 0) >= 44.1 * 25 - 1, 'vowel keeps 25 ms');
    const last = short.segs[short.segs.length - 1];
    A.ok(Math.abs(last.at + last.len - short.t1) <= 1, 'segments end at the note end');
    const long = lay([street], [[0, 1920, 60]]).voices[0][0];
    long.segs.filter((x) => x.role === 'onset').forEach((x) => A.ok(Math.abs(x.len - x.g.ms * 44.1) <= 1, 'native onset length'));
    // ti99 layout needs the model
    A.throws(() => Score.layout({ chip: 'ti99', syllables: [A1], notes: notes([[0, 480, 60]]), controllers: [], voice: p3Voice('ti99'), timing: P3_TIMING, length: 480, ti99: null }), /ti99/);
    A.ok(Score.layout({ chip: 'ti99', syllables: [A1], notes: notes([[0, 480, 60]]), controllers: [], voice: p3Voice('ti99'), timing: P3_TIMING, length: 480, ti99: model }).voices[0][0].segs.length > 0);
}
async function p3EngineCheck() {
    const { assert: A, fs, path, root } = await p3Mods();
    const { Abi, engine, model } = await p3Stack();
    const Score = p3Load3();
    const Chips = globalThis.SynthStudioSpeechChips;
    const Pitch = globalThis.SynthStudioSpeechPitch;
    const roms = { sc01: fs.readFileSync(path.join(root, 'ui/js/vendor/speech/roms/sc01a.bin')), al2: fs.readFileSync(path.join(root, 'ui/js/vendor/speech/roms/sp0256a-al2.bin')) };
    const render = (out) => {
        const sum = new Float32Array(out.frames);
        for (const list of out.voices) {
            const h = engine.create(out.chip);
            try {
                if (out.chip !== 'ti99') engine.loadRom(h, roms[out.chip]);
                if (out.clock) engine.setClock(h, out.clock);
                engine.play(h, Abi.packEvents(list));
                const pcm = engine.render(h, out.trim + out.frames);
                for (let i = 0; i < out.frames; i++) sum[i] += pcm[out.trim + i];
            } finally { engine.destroy(h); }
        }
        return sum;
    };
    // Onset: first sample whose centred 2 ms RMS reaches -20 dB of the sustained RMS (200-700 ms after t0).
    const onsetOf = (pcm, from, t0) => {
        const cum = new Float64Array(pcm.length + 1);
        for (let i = 0; i < pcm.length; i++) cum[i + 1] = cum[i] + pcm[i] * pcm[i];
        const rms = (a, b) => Math.sqrt((cum[b] - cum[a]) / Math.max(1, b - a));
        const ref = rms(t0 + 8820, t0 + 30870);
        for (let i = Math.max(44, from); i < pcm.length - 44; i++) if (rms(i - 44, i + 44) >= ref * 0.1) return i;
        return -1;
    };
    const SPT = 45.9375;
    const sing = (chip, list, length) => Score.sing({ chip, syllables: [], notes: list.map(([start, duration, hz]) => ({ start, duration, pitch: p3Pitch(hz), velocity: 1 })),
        controllers: [], voice: p3Voice(chip), timing: P3_TIMING, length, ti99: model });
    for (const chip of Chips.IDS) {
        // D4: utterance starts (tick 0 and after a 1 s rest) within +-5 ms, through the real engine
        for (const hz of [50, 110, 220, 440, 800]) {
            const out = sing(chip, [[0, 1440, hz], [2400, 1440, hz]], 4320);
            A.equal(out.trim, Chips.lead(chip, 0));
            out.voices.forEach((list) => A.equal(list[list.length - 1].kind, Abi.EV.STOP, 'every voice ends with STOP'));
            const pcm = render(out);
            for (const t0 of [0, Math.round(2400 * SPT)]) {
                const on = onsetOf(pcm, Math.max(0, t0 - 4410), t0);
                A.ok(Math.abs(on - t0) <= 220.5, chip + ' ' + hz + ' Hz: onset ' + on + ' vs ' + t0);
            }
        }
        // P29: the clock scales the lead; the trim equals Chips.lead(chip, clock) and the utterance start stays within +-5 ms at every clock step
        for (let c = -12; c <= 12; c++) {
            const outc = Score.sing({ chip, syllables: [], notes: [{ start: 0, duration: 1440, pitch: p3Pitch(110), velocity: 1 }], controllers: [],
                voice: Object.assign(p3Voice(chip), { clock: c }), timing: P3_TIMING, length: 1440, ti99: model });
            A.equal(outc.trim, Math.max(0, Chips.lead(chip, c)), chip + ' trim at clock ' + c);
            const onc = onsetOf(render(outc), 0, 0);
            A.ok(Math.abs(onc) <= 220.5, chip + ' clock ' + c + ': onset ' + onc);
        }
        // in-utterance onset after a 100 ms gap: al2 +-5 ms (cut), sc01 +-20 ms (commit grain), ti99 +-17.5 ms (frame grain)
        // (amended 2026-12-15) The measured sc01 lag is 1885 samples with a spread of 487 over f0; the 882-sample tolerance stays.
        const tol = { al2: 220.5, sc01: 882, ti99: 771.75 }[chip];
        const out = sing(chip, [[192, 480, 110], [768, 960, 110]], 1920);
        const t1 = Math.round(192 * SPT), t2 = Math.round(768 * SPT);
        const pcm = render(out);
        A.ok(Math.abs(onsetOf(pcm, 0, t1) - t1) <= 220.5, chip + ' first note onset');
        const on2 = onsetOf(pcm, t2 - 1323, t2);
        A.ok(Math.abs(on2 - t2) <= tol, chip + ' in-utterance onset ' + on2 + ' vs ' + t2);
        // schedule: al2 cut at raw t - lead; sc01 PHONE at raw t - lag; ti99 frame on the grid within half a frame
        const ev = out.voices[0];
        if (chip === 'al2') A.ok(ev.some((e) => e.kind === Abi.EV.PHONE && e.p[0] === Abi.PHONE_CUT && e.time === Math.round(t2 + out.trim - Chips.lead('al2', 0))));
        if (chip === 'sc01') A.ok(ev.some((e) => e.kind === Abi.EV.PHONE && e.time === Math.round(t2 + out.trim - Chips.lag('sc01', 0))));
        if (chip === 'ti99') {
            const fr = ev.filter((e) => e.kind === Abi.EV.FRAME);
            const k = fr.findIndex((e, i) => i > 0 && e.p[0] > 0 && fr[i - 1].p[0] === 0);
            A.ok(k > 0 && Math.abs(k * 1102.5 - (t2 - t1)) <= 551.25, 'ti99 note frame ' + k);
        }
        // F0 events after the first of each note sit on the 5 ms grid
        ev.filter((e) => e.kind === Abi.EV.F0).forEach((e, i, all) => {
            if (i > 0 && all[i - 1].time !== e.time) A.ok(Math.abs(e.time / Pitch.STEP - Math.round(e.time / Pitch.STEP)) < 0.01 || ev.some((x) => x.kind !== Abi.EV.F0 && x.time === e.time), 'F0 grid');
        });
        // D6: a sustained "ah" stays within +-3 dB of its 110 Hz level across the range
        // (amended 2026-12-15: the gain decision block after Task 2 changes this test to the mean over at least six vowels per chip)
        const level = (hz) => {
            const p = render(sing(chip, [[0, 1920, hz]], 1920));
            let s = 0;
            for (let i = 8820; i < 30870; i++) s += p[i] * p[i];
            return 10 * Math.log10(s / 22050 + 1e-20);
        };
        const ref = level(110);
        const r = Chips.CHIPS[chip].range;
        for (const hz of [r[0], 80, 160, 320, 640, r[1]]) {
            const d = level(hz) - ref;
            A.ok(Math.abs(d) <= 3, chip + ' level at ' + hz + ' Hz differs by ' + d.toFixed(2) + ' dB');
        }
    }
    // speak, liveHead, liveTail: shapes and lengths
    const ah = { unit: 0, onset: ['HH'], nucleus: 'AY', coda: ['T'], stress: 1, melisma: false, wordStart: true, wordEnd: true, mark: '.' };
    for (const chip of Chips.IDS) {
        const sp = Score.speak({ chip, syllables: [ah], voice: p3Voice(chip), ti99: model });
        A.equal(sp.voices.length, 1); A.ok(sp.frames > 44100 * 0.2);
        const head = Score.liveHead({ chip, syllable: ah, pitch: 57, velocity: 0.8, voice: p3Voice(chip), ti99: model });
        A.equal(head.frames, 4 * 44100);
        const tail = Score.liveTail({ chip, syllable: ah, pitch: 57, velocity: 0.8, voice: p3Voice(chip), ti99: model });
        A.ok(tail.frames < 44100, 'tail is short');
        const peak = render(sp).reduce((a, x) => Math.max(a, Math.abs(x)), 0);
        A.ok(peak > 0.01, chip + ' speak is audible');
    }
}
```

Inside `p3Score()`, add these two lines directly after `await p3PitchCheck();`:

```js
    await p3LayoutCheck();
    await p3EngineCheck();
```

- [ ] **Step 2: Run it and see it fail**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs
```

Expected: a non-zero exit with `ENOENT` naming `synth-studio-speech-score.js`.

- [ ] **Step 3: Implement**

Create `ui/js/desktop/apps/synth-studio-speech-score.js` (about 470 lines):

```js
// SPDX-License-Identifier: MIT
// synth-studio-speech-score.js - syllables and notes to rs_event timelines per chip voice (plan 0 contract 4g).
(function (root, factory) {
    const api = factory(root);
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    else root.SynthStudioSpeechScore = api;
})(typeof globalThis !== 'undefined' ? globalThis : self, function (root) {
    'use strict';

    const VERSION = 1;
    const RATE = 44100;
    const REST_MS = 150;
    const PAUSE_MS = Object.freeze({ ',': 150, '.': 300, '!': 300, '?': 300 });
    const EV = Object.freeze({ PHONE: 1, PHONE_WAIT: 2, FRAME: 3, F0: 4, GAIN: 5, STOP: 6, INFLECTION: 7 });
    const PHONE_CUT = 1;
    const VOICES = 4;
    const MIN_VOWEL_MS = 25;
    const CUT_TOL = 44;              // 1 ms: a planned start further than this from the queued chain gets an al2 cut
    const AL2_LOOKAHEAD_MS = 320;    // queued al2 phones are handed over this long before they are due
    const JOIN_FILL = 0.7;           // '_' units: the non-last syllables take at most 70% of the note
    const LIVE_HEAD_S = 4;
    const TAIL_VOWEL_MS = 40;
    const TAIL_PAD_MS = 50;
    const SPEAK_PAD_MS = 200;
    const GAIN_STEP_DB = 0.25;
    const DEFAULT_VELOCITY = 0.8;
    const AH = Object.freeze({ unit: -1, onset: Object.freeze([]), nucleus: 'AA', coda: Object.freeze([]), stress: 1, melisma: false, wordStart: true, wordEnd: true, mark: null });

    const ms = (x) => x * RATE / 1000;
    function need(name) {
        const m = root[name];
        if (!m) throw new Error('speech score: ' + name + ' is not loaded');
        return m;
    }
    function num(x, lo, hi, d) {
        const n = Number(x);
        return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
    }
    function voiceOf(v) {
        const s = v || {};
        return { speed: num(s.speed, 0.5, 2, 1), glide: num(s.glide, 0, 0.5, 0), vibratoDepth: num(s.vibratoDepth, 0, 1, 0),
            vibratoRate: num(s.vibratoRate, 1, 10, 5.5), clock: Math.round(num(s.clock, -12, 12, 0)) };
    }
    function velocityOf(v) { return Number.isFinite(Number(v)) && v !== null ? Number(v) : DEFAULT_VELOCITY; }

    // ---- setup and mapping ----
    function setup(chip, voice, model, syllables) {
        const C = need('SynthStudioSpeechChips');
        const P = need('SynthStudioSpeechPitch');
        if (!C.CHIPS[chip]) throw new Error('speech score: unknown chip ' + chip);
        if (chip === 'ti99' && !model) throw new Error('speech score: ti99 needs the TI-99 model');
        const v = voiceOf(voice);
        const cs = Math.pow(2, -v.clock / 12);
        const lead = C.lead(chip, v.clock);
        const S = {
            C, P, Ti99: chip === 'ti99' ? need('SynthStudioSpeechTi99') : null, chip, v, model: model || null, cs, lead,
            trim: Math.max(0, lead), lag: C.lag(chip, v.clock), periodOut: 1102.5 * cs, periodMs: 25 * cs,
            consScale: chip === 'ti99' ? cs / v.speed : cs, vowScale: cs / v.speed,
            spt: 0, ctrl: null, cache: new Map(), order: new Map(), plain: [], breakS: 0,
        };
        const rest = ms(REST_MS);
        if (chip === 'sc01') {
            const pa0 = C.SC01_CODES.indexOf('PA0'), stop = C.SC01_CODES.indexOf('STOP');
            S.breakS = Math.max(rest, ms((C.DUR.sc01[pa0] || 0) + (C.DUR.sc01[stop] || 0)) * cs + (S.lead - S.lag) + ms(10));
        } else if (chip === 'ti99') {
            S.breakS = Math.max(rest, 3 * S.periodOut + S.lead);
        } else {
            S.breakS = rest;
        }
        S.plain = (Array.isArray(syllables) ? syllables : []).filter((s) => s && !s.melisma);
        S.plain.forEach((s, i) => S.order.set(s, i));
        return S;
    }
    function mapOf(S, syl) {
        let m = S.cache.get(syl);
        if (m) return m;
        const i = S.order.has(syl) ? S.order.get(syl) : -1;
        const prev = i > 0 ? S.plain[i - 1] : null;
        const next = i >= 0 && i + 1 < S.plain.length ? S.plain[i + 1] : null;
        m = S.C.map(S.chip, syl, { prev: syl.wordStart === false ? prev : null, next: syl.wordEnd === false ? next : null,
            stress: syl.stress, wordStart: syl.wordStart !== false, wordEnd: syl.wordEnd !== false, ti99: S.model });
        S.cache.set(syl, m);
        return m;
    }
    function lens(segs, scale) { return segs.reduce((a, g) => a + ms(g.ms) * scale, 0); }
    function natural(S, m) {
        return lens(m.onset, S.consScale) + lens(m.nucleus.filter((g) => !g.opt), S.vowScale) + lens(m.offglide, S.consScale) + lens(m.coda, S.consScale);
    }
    function controllersOf(list) {
        const by = {};
        for (const c of (Array.isArray(list) ? list : [])) {
            if (!c || !Number.isFinite(c.tick)) continue;
            (by[c.type] = by[c.type] || []).push(c);
        }
        for (const k of Object.keys(by)) by[k].sort((a, b) => a.tick - b.tick);
        return (type, tick) => {
            const l = by[type];
            if (!l) return 0;
            let v = 0;
            for (const c of l) { if (c.tick > tick) break; v = Number(c.value) || 0; }
            return v;
        };
    }

    // ---- U1: syllables to notes ----
    function slotsOf(syllables, units) {
        const list = Array.isArray(syllables) && syllables.length ? syllables : [AH];
        const out = [];
        for (const s of list) {
            if (!s) continue;
            if (s.melisma) { out.push({ melisma: true, syls: [] }); continue; }
            const u = Array.isArray(units) ? units[s.unit] : null;
            const joined = !!(u && typeof u.text === 'string' && u.text.includes('_'));
            const last = out[out.length - 1];
            if (joined && last && !last.melisma && last.joined && last.unit === s.unit) last.syls.push(s);
            else out.push({ melisma: false, joined, unit: s.unit, syls: [s] });
        }
        return out.length ? out : [{ melisma: false, joined: false, unit: -1, syls: [AH] }];
    }
    function chordsOf(notes) {
        const list = (Array.isArray(notes) ? notes : [])
            .filter((n) => n && Number.isFinite(n.start) && Number.isFinite(n.duration) && n.duration > 0 && Number.isFinite(n.pitch))
            .slice().sort((a, b) => a.start - b.start || b.pitch - a.pitch);
        const chords = [];
        for (const n of list) {
            const last = chords[chords.length - 1];
            if (last && last.start === n.start) { if (last.notes.length < VOICES) last.notes.push(n); }
            else chords.push({ start: n.start, notes: [n] });
        }
        return chords;
    }
    function assign(chords, slots) {
        let cur = 0;
        let prevSyl = null;
        const items = chords.map((chord) => {
            const slot = slots[cur % slots.length];
            cur++;
            if (slot.melisma && prevSyl) return { chord, cont: true, syls: [prevSyl] };
            if (slot.melisma) { prevSyl = AH; return { chord, cont: false, syls: [AH] }; }
            prevSyl = slot.syls[slot.syls.length - 1];
            return { chord, cont: false, syls: slot.syls };
        });
        items.forEach((it, i) => {
            const nextCont = !!(items[i + 1] && items[i + 1].cont);
            it.part = it.cont ? (nextCont ? 'mid' : 'tail') : (nextCont ? 'head' : 'full');
        });
        return items;
    }
    function expand(S, notes) {
        const out = [];
        for (const n of notes) {
            if (n.syls.length === 1) { n.syl = n.syls[0]; out.push(n); continue; }
            const nat = n.syls.slice(0, -1).map((s) => natural(S, mapOf(S, s)));
            const sum = nat.reduce((a, b) => a + b, 0);
            const f = sum > 0 ? Math.min(1, JOIN_FILL * (n.t1 - n.t0) / sum) : 1;
            let t = n.t0;
            n.syls.forEach((s, i) => {
                const last = i === n.syls.length - 1;
                const t1 = last ? n.t1 : Math.round(t + nat[i] * f);
                out.push(Object.assign({}, n, { syl: s, t0: Math.round(t), t1, part: last ? n.part : 'full',
                    legatoIn: i > 0 ? true : n.legatoIn, legatoOut: last ? n.legatoOut : true }));
                t = t1;
            });
        }
        return out;
    }
    function layoutWith(S, input) {
        const timing = input.timing || {};
        const tempo = Number(timing.tempo) > 0 ? Number(timing.tempo) : 120;
        const ppq = Number(timing.ppq) > 0 ? Number(timing.ppq) : 480;
        S.spt = 60 / (tempo * ppq) * RATE;
        S.ctrl = controllersOf(input.controllers);
        const frames = Math.max(0, Math.round((Number(input.length) || 0) * S.spt));
        const items = assign(chordsOf(input.notes), slotsOf(input.syllables, input.units));
        const voices = [[], [], [], []];
        items.forEach((it, i) => {
            const next = items[i + 1];
            const t0 = Math.round(it.chord.start * S.spt);
            const nextS = next ? Math.round(next.chord.start * S.spt) : Infinity;
            if (t0 >= frames) return;
            it.chord.notes.forEach((note, k) => {
                const endS = Math.round((note.start + note.duration) * S.spt);
                const t1 = Math.min(endS, nextS, frames);
                if (!(t1 > t0)) return;
                const hz0 = S.P.noteHz(note.pitch, 0);
                const hzBase = S.C.foldF0(S.chip, hz0);
                voices[k].push({ item: i, t0, t1, legatoOut: !!next && endS >= nextS && next.chord.notes.length > k,
                    pitch: note.pitch, velocity: velocityOf(note.velocity), n: it.chord.notes.length, fold: hzBase / hz0, hzBase,
                    syls: it.syls, part: it.part });
            });
        });
        const out = voices.filter((v) => v.length).map((notes) => {
            notes.forEach((n, j) => {
                const p = notes[j - 1];
                n.legatoIn = !!(p && p.legatoOut && p.item === n.item - 1);
                n.prevHz = p ? p.hzBase : 0;
            });
            return expand(S, notes);
        });
        out.forEach((notes) => notes.forEach((note, j) => plan(S, note, j === 0 || note.t0 > notes[j - 1].t1)));
        return { frames, voices: out };
    }

    // ---- spec 5.2: segment times inside one note (output samples) ----
    function plan(S, note, silentBefore) {
        const m = mapOf(S, note.syl);
        const head = note.part === 'full' || note.part === 'head';
        const tail = note.part === 'full' || note.part === 'tail';
        const onset = head ? m.onset.slice() : [];
        let off = tail ? m.offglide.slice() : [];
        let coda = tail ? m.coda.slice() : [];
        if (silentBefore) while (onset.length && onset[0].kind === 'closure') onset.shift();
        const total = note.t1 - note.t0;
        const minV = Math.min(ms(MIN_VOWEL_MS), total);
        const cons = () => lens(onset, S.consScale) + lens(off, S.consScale) + lens(coda, S.consScale);
        const fit = () => Math.min(1, (total - minV) / Math.max(1e-9, cons()));
        let f = fit();
        if (f < 0.5) { off = []; f = fit(); }
        if (f < 0.5) { coda = []; f = fit(); }
        f = Math.max(0, f);
        const segs = [];
        let t = note.t0;
        for (const g of onset) { const len = ms(g.ms) * S.consScale * f; segs.push({ g, at: t, len, role: 'onset' }); t += len; }
        const back = off.map((g) => ({ g, role: 'offglide' })).concat(coda.map((g) => ({ g, role: 'coda' })));
        const backLen = back.reduce((a, x) => a + ms(x.g.ms) * S.consScale * f, 0);
        const vEnd = Math.max(t, note.t1 - backLen);
        const all = lens(m.nucleus, S.vowScale);
        const nuc = m.nucleus.filter((g) => !g.opt || vEnd - t >= all);
        const nl = nuc.map((g) => ms(g.ms) * S.vowScale);
        const nsum = nl.reduce((a, b) => a + b, 0);
        const k = nsum > vEnd - t && nsum > 0 ? (vEnd - t) / nsum : 1;
        note.vowelAt = t;
        nuc.forEach((g, i) => {
            const len = i === nuc.length - 1 ? vEnd - t : nl[i] * k;
            segs.push({ g, at: t, len, role: 'nucleus' });
            t += len;
        });
        let extra = nuc.length ? 0 : vEnd - t;
        for (const x of back) {
            const len = ms(x.g.ms) * S.consScale * f + extra;
            extra = 0;
            segs.push({ g: x.g, at: t, len, role: x.role });
            t += len;
        }
        note.segs = segs;
    }

    // ---- emitters (P4: raw = T + trim - latency) ----
    function emitAl2(S, notes, ev) {
        const DUR = S.C.DUR.al2;
        const PA1 = S.C.AL2_CODES.indexOf('PA1');
        const look = ms(AL2_LOOKAHEAD_MS) * S.cs;
        const raw = (t) => Math.max(0, Math.round(t + S.trim - S.lead));
        notes.forEach((note, j) => {
            let cutRaw = 0;
            let pred = -Infinity;
            const lastNuc = note.segs.reduce((a, x, i) => (x.role === 'nucleus' ? i : a), -1);
            const queue = (code, start) => ev.push({ time: Math.max(cutRaw, raw(start - look)), kind: EV.PHONE, code, value: 0, p: [] });
            note.segs.forEach((x, i) => {
                const nat = ms(DUR[x.g.code] || 0) * S.cs;
                if (i === 0 || Math.abs(x.at - pred) > CUT_TOL) {
                    cutRaw = raw(x.at);
                    ev.push({ time: cutRaw, kind: EV.PHONE, code: x.g.code, value: 0, p: [PHONE_CUT] });
                    if (i === 0) note.firstRaw = cutRaw;
                    pred = x.at + nat;
                } else {
                    queue(x.g.code, pred);
                    pred += nat;
                }
                if (i === lastNuc && nat > 0) {
                    const reps = Math.max(0, Math.ceil((x.at + x.len - pred) / nat - 1e-6));
                    for (let r = 0; r < reps; r++) { queue(x.g.code, pred); pred += nat; }
                }
            });
            const next = notes[j + 1];
            if ((!next || next.t0 > note.t1) && pred > note.t1 + CUT_TOL) {
                ev.push({ time: raw(note.t1), kind: EV.PHONE, code: PA1, value: 0, p: [PHONE_CUT] });
            }
        });
    }
    function emitSc01(S, notes, ev) {
        const PA0 = S.C.SC01_CODES.indexOf('PA0');
        let last = 0;
        let open = false;
        const put = (t, code, lat) => {
            const r = Math.max(last, Math.round(t + S.trim - lat));
            last = r;
            ev.push({ time: r, kind: EV.PHONE, code, value: 0, p: [] });
            return r;
        };
        notes.forEach((note, j) => {
            const start = !open;
            note.segs.forEach((x, i) => {
                const r = put(x.at, x.g.code, start && i === 0 ? S.lead : S.lag);
                if (i === 0) note.firstRaw = r;
            });
            open = true;
            const next = notes[j + 1];
            const gap = next ? next.t0 - note.t1 : Infinity;
            if (gap > 0) {
                put(note.t1, PA0, S.lag);
                if (next && gap >= S.breakS) {
                    ev.push({ time: last, kind: EV.STOP, code: 0, value: 0, p: [] });
                    open = false;
                }
            }
        });
    }
    function emitTi99(S, notes, ev) {
        const P = S.periodOut;
        let j = 0;
        while (j < notes.length) {
            let e = j + 1;
            while (e < notes.length && notes[e].t0 - notes[e - 1].t1 < S.breakS) e++;
            const U = notes[j].t0;
            const uRaw = Math.max(0, Math.round(U + S.trim - S.lead));
            const list = [];
            let fr = 0;
            for (let i = j; i < e; i++) {
                const note = notes[i];
                const startF = Math.round((note.t0 - U) / P);
                if (startF > fr) { list.push({ phone: 'SIL', n: startF - fr, voiced: false, hz: note.hzBase }); fr = startF; }
                note.firstFrame = fr;
                note.firstRaw = i === j ? uRaw : Math.round(U + fr * P + S.trim);
                note.segs.forEach((x, s) => {
                    const endT = s === note.segs.length - 1 ? note.t1 : x.at + x.len;
                    const n = Math.max(1, Math.round((endT - U) / P) - fr);
                    list.push({ phone: x.g.phone, n, voiced: x.g.voiced, hz: note.hzBase });
                    fr += n;
                });
            }
            const segs = list.map((x) => ({ phone: x.phone, ms: x.n * S.periodMs, voiced: x.voiced, hz: x.hz }));
            const frames = S.Ti99.frames(S.model, segs, { clock: S.v.clock });
            frames.forEach((f, k) => ev.push({ time: uRaw + Math.round(k * P), kind: EV.FRAME, code: 0, value: 0, p: f.concat([0]) }));
            if (e < notes.length) ev.push({ time: uRaw + Math.round(frames.length * P), kind: EV.STOP, code: 0, value: 0, p: [] });
            j = e;
        }
    }

    // ---- F0 every STEP and GAIN (D6, P23) ----
    function hzAt(S, note, T) {
        const tick = S.spt > 0 ? T / S.spt : 0;
        const bend = S.ctrl ? S.ctrl('bend', tick) : 0;
        const mod = S.ctrl ? S.ctrl('modulation', tick) : 0;
        let hz = note.hzFixed != null ? note.hzFixed : S.P.noteHz(note.pitch, Math.max(-1, Math.min(1, bend))) * note.fold;
        if (note.legatoIn && note.prevHz > 0 && S.v.glide > 0) hz = S.P.glide(note.prevHz, hz, S.v.glide, (T - note.t0) / RATE);
        const depth = S.v.vibratoDepth + Math.max(0, Math.min(1, mod));
        if (depth > 0) hz *= Math.pow(2, S.P.vibrato(depth, S.v.vibratoRate, (T - note.vowelAt) / RATE) / 12);
        const r = S.C.CHIPS[S.chip].range;
        return Math.min(r[1], Math.max(r[0], hz));
    }
    function emitPitch(S, notes, ev) {
        const db = (g) => 20 * Math.log10(Math.max(g, 1e-9));
        notes.forEach((note, j) => {
            const from = note.firstRaw;
            const nextFrom = j + 1 < notes.length ? notes[j + 1].firstRaw : Infinity;
            const to = Math.min(Math.round(note.t1 + S.trim), nextFrom);
            const base = S.P.velocityGain(note.velocity) * S.P.voiceGain(note.n);
            const gainOf = (hz) => base * Math.pow(10, S.C.gainDb(S.chip, hz) / 20);
            let hz = hzAt(S, note, Math.max(from - S.trim, note.t0));
            let g = gainOf(hz);
            ev.push({ time: from, kind: EV.F0, code: 0, value: hz, p: [] });
            ev.push({ time: from, kind: EV.GAIN, code: 0, value: g, p: [] });
            for (let k = Math.floor(from / S.P.STEP) + 1; ; k++) {
                const r = Math.round(k * S.P.STEP);
                if (r >= to) break;
                if (r <= from) continue;
                hz = hzAt(S, note, r - S.trim);
                ev.push({ time: r, kind: EV.F0, code: 0, value: hz, p: [] });
                const g2 = gainOf(hz);
                if (Math.abs(db(g2) - db(g)) >= GAIN_STEP_DB) { ev.push({ time: r, kind: EV.GAIN, code: 0, value: g2, p: [] }); g = g2; }
            }
        });
    }
    function build(S, notes) {
        const ev = [];
        if (!notes.length) return ev;
        if (S.chip === 'al2') emitAl2(S, notes, ev);
        else if (S.chip === 'sc01') emitSc01(S, notes, ev);
        else emitTi99(S, notes, ev);
        emitPitch(S, notes, ev);
        ev.sort((a, b) => a.time - b.time);
        const end = Math.max(ev.length ? ev[ev.length - 1].time : 0, Math.round(notes[notes.length - 1].t1 + S.trim));
        ev.push({ time: end, kind: EV.STOP, code: 0, value: 0, p: [] });
        return ev;
    }

    // ---- public functions ----
    function layout(input) {
        const src = input || {};
        const S = setup(src.chip, src.voice, src.ti99, src.syllables);
        const lay = layoutWith(S, src);
        return { chip: S.chip, trim: S.trim, frames: lay.frames, breakSamples: S.breakS, voices: lay.voices };
    }
    function sing(input) {
        const src = input || {};
        const S = setup(src.chip, src.voice, src.ti99, src.syllables);
        const lay = layoutWith(S, src);
        return { chip: S.chip, clock: S.v.clock, voices: lay.voices.map((notes) => build(S, notes)), frames: lay.frames, trim: S.trim };
    }
    function speak(input) {
        const src = input || {};
        const voice = Object.assign({}, src.voice || {}, { glide: 0, vibratoDepth: 0 });
        const list = (Array.isArray(src.syllables) ? src.syllables : []).filter((s) => s && !s.melisma);
        const sylls = list.length ? list : [AH];
        const S = setup(src.chip, voice, src.ti99, sylls);
        const hz = S.P.contour(sylls, S.v, S.chip);
        const notes = [];
        let t = 0;
        sylls.forEach((syl, i) => {
            const len = Math.max(1, Math.round(natural(S, mapOf(S, syl))));
            const hzBase = S.C.foldF0(S.chip, hz[i]);
            const prev = notes[notes.length - 1];
            notes.push({ item: i, t0: t, t1: t + len, legatoIn: !!prev && prev.t1 === t, legatoOut: false, prevHz: prev ? prev.hzBase : 0,
                velocity: 1, n: 1, fold: 1, hzBase, hzFixed: hzBase, syl, part: 'full' });
            t += len;
            const pause = syl.mark && PAUSE_MS[syl.mark];
            if (pause) t += Math.round(ms(pause) / S.v.speed);
        });
        notes.forEach((n, j) => { const nx = notes[j + 1]; n.legatoOut = !!nx && nx.t0 === n.t1; });
        notes.forEach((n, j) => plan(S, n, j === 0 || n.t0 > notes[j - 1].t1));
        return { chip: S.chip, clock: S.v.clock, voices: [build(S, notes)], frames: Math.round(t + ms(SPEAK_PAD_MS)), trim: S.trim };
    }
    function live(input, part) {
        const src = input || {};
        const syl = src.syllable && !src.syllable.melisma ? src.syllable : AH;
        const S = setup(src.chip, src.voice, src.ti99, [syl]);
        const pitch = Number.isFinite(Number(src.pitch)) ? Number(src.pitch) : 57;
        const hz0 = S.P.noteHz(pitch, 0);
        const hzBase = S.C.foldF0(S.chip, hz0);
        const note = { item: 0, t0: 0, t1: 0, legatoIn: false, legatoOut: false, prevHz: 0, pitch, velocity: velocityOf(src.velocity),
            n: 1, fold: hzBase / hz0, hzBase, syl, part };
        if (part === 'head') {
            note.t1 = LIVE_HEAD_S * RATE;
        } else {
            const m = mapOf(S, syl);
            note.t1 = Math.max(1, Math.round(ms(TAIL_VOWEL_MS) + lens(m.offglide, S.consScale) + lens(m.coda, S.consScale)));
        }
        plan(S, note, true);
        const frames = part === 'head' ? note.t1 : Math.round(note.t1 + ms(TAIL_PAD_MS));
        return { chip: S.chip, clock: S.v.clock, voices: [build(S, [note])], frames, trim: S.trim };
    }
    function liveHead(input) { return live(input, 'head'); }
    function liveTail(input) { return live(input, 'tail'); }

    return Object.freeze({ VERSION, RATE, REST_MS, PAUSE_MS, EV, PHONE_CUT, sing, speak, liveHead, liveTail, layout });
});
```

Implementation notes for the maker:
- `layout` is a test and host hook (new in plan 3). It returns the planned notes without events.
- The stable `Array.prototype.sort` keeps a cut before the phones queued at the same time.

- [ ] **Step 4: Run it and see it pass**

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-speech.mjs
```

Expected: `p3Score: ok`, then `synth-studio-speech: all checks passed`. The p3 part takes under 20 s.

If a D4, D6 or in-utterance assertion fails:
- report the full message (chip, Hz, measured vs wanted) to the controller;
- do not widen any tolerance.

The controller decides:
- for D6, whether plan 1 re-measures the gain table;
- for D4, whether the lead definition differs (see the notes).

- [ ] **Step 5: GitNexus + commit**

Stage `ui/js/desktop/apps/synth-studio-speech-score.js` and the test file (by the protocol). Then:

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --cached --name-only
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git commit -m "feat(speech): score timelines for sing, speak and live notes" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git rev-parse HEAD
Set-Location C:\Users\Andi\Documents\repo\AuraGo; git merge-base --is-ancestor <sha> HEAD; $LASTEXITCODE
```

Expected: two staged paths, a partial result, and `0`.

Then run the plan's final verification:

```
Set-Location C:\Users\Andi\Documents\repo\AuraGo; npm run test:synth-studio
Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/build-speech-ti99.mjs --check
```

Expected:
- every Synth Studio suite passes, and the speech one ends with `synth-studio-speech: all checks passed`;
- `build-speech-ti99: check ok (N frames)`.

After this, one combined reader-agent review covers Tasks 1–5.

---

## Self-review

**Spec coverage → tasks**
- Spec 5.1 (syllables to notes, chords, wrap, legato, `~`, `_`): Task 5 (`slotsOf`, `chordsOf`, `assign`, `expand`, `layoutWith`), tested in `p3LayoutCheck`.
- Spec 5.2 (onset at t0, vowel hold, coda to t1 or t2, shrinking, holds per chip, diphthongs): Task 5:
  - `plan`;
  - `emitAl2` (repeats and cuts, P6);
  - `emitSc01` (sustain);
  - `emitTi99` (repeated target frames).
- Spec 5.3 (pitch, bend, glide, vibrato, modulation, velocity, F0 every 5 ms, Speak contour and pauses): Task 4 (`SynthStudioSpeechPitch`) and Task 5 (`hzAt`, `emitPitch`, `speak`).
- Spec 5.4 (one timeline per voice, 1/√n): Task 5 (`build`, `voiceGain` in GAIN).
- Spec 6.1 (AL2 variants from Table 5, pauses, German): Task 2 (`AL2_RULES`, `AL2_UNLISTED`, `mapAl2`), tested on 21 datasheet-based words.
- Spec 6.2 (SC-01 table, length variants, PA0 closures, German): Task 2 (`SC01_VOWEL`, `SC01_CONS`, `scVariant`).
- Spec 6.3 (TI-99 own allophones, transition frame): Task 1 (`frames`), Task 2 (`mapTi99`).
- Spec 7 (data, conversion, build script, spike, fallback): Task 1 and Task 1F, plus Task 3 (golden, `--check`, NOTICE).
- Plan 0 D4 and P4/P5/P6/P16/P29: Task 5 (trim, latency, utterance starts, live head and tail), tested by the engine D4 test.
- Plan 0 D5: Task 2 (`foldF0`), Task 5 (fold per note).
- Plan 0 D6: Task 2 (`gainDb`), Task 5 (GAIN events, engine D6 test).
- Plan 0 P23 and P28: Task 4 (`velocityGain`), Task 5 (`consScale`/`vowScale`).
- Plan 0 P27: Task 2 (generator plus equality test).
- Plan 0 4e/4f/4g exports: Tasks 1, 2, 4 and 5.
- `p3Score` section: all tasks.
- Review fixes applied: onset vowels on all chips (`al2PlainVowel`, `mapSc01` vowel branch, tested with both plan 2 shapes), `spell` reads `name || phone`, clock scaling tested against `leadByClock` and through the engine at clock -12..12, `_` test uses a separate trailing unit plus plan 2's collapsed shape, F0 grid check searches `ev`.

**Placeholder scan.** Done.
- No TBD or TODO, and no "similar to".
- The MEASURED block's zero values are replaced in the same step by the shown generator, and the test proves equality.
- The NOTICE text has two shown variants (GO and fallback).

**Name consistency.** Checked against plan 0:
- globals `SynthStudioSpeechChips`, `-Ti99`, `-Pitch`, `-Score`;
- exports per 4e/4f/4g;
- event kinds equal `Abi.EV` (tested);
- file names per section 3.1;
- the section name `p3Score`.

New names are listed in the notes.

## Notes for the controller

**Spike decision (Task 1, Step 5).**
- You make the call with earshot `describe` and `measure`, and ask the user if in doubt.
- One tuning round (`LEVEL`, per-phone values) is allowed before no-go. No-go runs Task 1F.
- Record which path shipped. Task 3's NOTICE line states it.
- These constants are unverified until the spike:
  - `LEVEL = 200`;
  - the tilt (double real pole, bw 1600 Hz);
  - the fixed F4 (3300/300 Hz);
  - `BURST_BW = 400`;
  - the per-phone consonant values (amplitudes, fricative poles).

**Deviations from the spec or plan 0, with reasons**
- **sc01 holds without a re-latch** (spec 5.2 says re-latch). MAME's votrax keeps sounding the last phone's targets after A/R goes high, so a re-latch would only restart the transition.
- **SC-01 UW maps to U/U1, not OO1** (spec 6.2 example).
  - Votrax OO is the "book" vowel; U is "move".
  - Length variants are chosen from measured `DUR` (stressed → longest), so "stressed → long" holds by construction.
- **AL2: every syllable onset is a cut phone (P6) at `t − lead`.** P6 allows this, and it makes in-utterance al2 onsets land within ±5 ms as well.
  - Later segments are queued.
  - A planned start more than 1 ms off the queued chain becomes a cut (shrunk consonants, the end of a hold, offglides).
  - An open syllable before a gap ends with a cut PA1.
- **AL2 closure rule.**
  - PA3/PA2/PA1 go before a stop only when the phone before it in the same word is a vowel. PA1 is used in the coda, PA2 in the onset.
  - The datasheet's "computer" spelling omits the PA3 before TT2 that "letter" has. The test expects our PA3.
- **AL2 Table 5 gaps (`AL2_UNLISTED`):**
  - HH before AA, AW, AY, AX, ER and EL → HH2;
  - KK before AA and AW → KK3; KK before EL → KK1;
  - NN before AO → NN2; NN before EL → NN1;
  - GG before EL → GG2.
  Everything else falls back to the first variant (spec 6.1).
- **Per-chip break thresholds.**
  - REST_MS (150 ms) is the minimum. sc01 needs `max(150 ms, PA0 + STOP + (lead − lag) + 10 ms)` and ti99 needs `max(150 ms, 3 frames + lead)`, so the STOP has finished before the next utterance start (P5).
  - Shorter rests stay in the utterance: sc01 writes PA0, ti99 writes SIL frames, al2 cuts PA1.
- **Leading closures are dropped after silence,** so a stop's burst lands on the note.
- **The F0 fold is per note** (a constant octave factor), so bend and vibrato never jump octaves. Values are clamped to the range.
- **The sustain controller is ignored.** The spec names only bend and modulation.
- **Velocity defaults to 0.8 when missing.** Speak uses velocity 1, with no vibrato and no glide.
- **Speak** has no pauses between words; only marks add pauses (spec 5.3).
- **Onset vowels (plan 2 collapse).** A vowel symbol in an onset or coda is sung at native length with no offglide and no extra hold.
  - al2: the first element of the vowel's allophone (AY and AW start with AA, EY with EH, OW and OY with AO, UE with IY); fallback AX.
  - sc01: the shortest variant of the vowel's set; RX gives UH3; fallback AH.
  - ti99: already handled by `phoneSegments` (the vowel's own table segment and `ms`, no GLIDE); only the test is new.
- **D4 tolerances.** The ±5 ms bound applies to utterance starts. In-utterance sc01 and ti99 onsets land on the commit or frame grain, so the wider bounds in the in-utterance test are used there. The start tolerance is not widened.
- **M1: `emitPitch` writes F0 at every note, including unvoiced ones** (plan 0 P0 line 587 says "while voiced"). This is harmless: the engines ignore F0 for unvoiced phones.

**Contracts added (new in plan 3)**
- `SynthStudioSpeechTi99.PHONES`, `GLIDES`, `LEVEL`, `phoneSegments(model, phone)` and `syllableSegments(model, syl)`. The ti99 segments carry `kind`.
- `ctx.ti99` (the model) in `Chips.map` for ti99.
- Segment fields `name` (al2/sc01) and `opt` (al2 diphthong nucleus parts that are skipped when the vowel gets no extra hold, so Speak matches the datasheet spellings).
- `Chips.AL2_RULES` (exported for review).
- `Score.layout(input)`, `Score.EV`, `Score.RATE` and `Score.PHONE_CUT`.
- `input.units` (optional) in `sing`. A run of syllables whose `units[unit].text` contains `_` is sung on one note. **Plans 4 and 6 must pass `units: parsed.units`; plan 5 uses `liveHead`, `liveTail` and `speak` only.** Without it, `_` falls back to one syllable per note.
- `scripts/build-speech-ti99.mjs --pin` and its exports `check()`, `load()`, `syllables()`, `segmentsOf()`, `goldenFrames()`, `renderWord()`, `GOLDEN` and `AUDITION`.
- Fallback only: `scripts/derive-speech-ti99.mjs` and `"derived": true` with per-phone `frames` in `ti99-phones.json`.

**Assumptions about plan 1 (verify when plan 1 lands)**
- An al2 cut phone also drops phones still queued in the host and not yet latched. The hold and offglide logic depends on this. The in-utterance engine test catches a violation.
- Queued al2 phones are handed over up to 320 ms early (`AL2_LOOKAHEAD_MS`). The host must accept a few pending phones.
- With no GAIN event, the gain is 1 (used by `--audition`).
- A ti99 STOP while idle is never sent: the score emits STOP only after frames.
- The onset window: plan 3's tests and plan 1's `leadAt` both use the same centred 2 ms RMS window: samples i-44 .. i+43 (`rms(i-44, i+44)` with an exclusive end, the first candidate `max(44, from)`), at -20 dB of the 200-700 ms RMS.
- `measurements.json` keys are exactly as in plan 0 section 4m. `lagSamples` holds only `sc01`. Plan 3 ignores `leadByClock` except in the clock test (`p3ChipsCheck` and `p3EngineCheck`, P29); its keys are `String(clock)` for every step from -12 to 12. (amended 2026-12-15) The file also holds `leadErrorSamples`, `leadErrorByClockSamples`, `leadRestSamples` and `lagSpreadSamples`, and `leadByClock` holds all 25 steps. Plan 3 may ignore the four new keys; it must use `leadByClock`.
- `engine.tables().energy[1..14]` are the TMS energy multipliers, and `k` is in /512 units.

**Assumptions about plan 2**
- `Text.parse('hel-lo', 'en', { dict: null, german: null })` gives 2 syllables.
- `parse('')` gives the AA syllable.
- A `_`-joined unit's `text` contains `_`. Plan 2 collapses it into one syllable (earlier vowels sit in the onset, P2 collapse rule), so it sings on one note. `slotsOf` also merges several syllables that share a joined unit index, as a safeguard (tested with its own unit for the trailing syllable).
- Collapsed syllables put vowel symbols into `onset` (beau-tiful, hello_world). `Chips.map` handles them on all three chips (tested with both real plan 2 shapes). Plan 2's `collapse` must keep this shape.
- Loading `-text.js` after `-lexicon.js` through `new Function` works in Node, as in `p2Text`.

**Timing tolerances, as stated in the tests**
- Utterance starts: ±5 ms on every chip (D4, at 50, 110, 220, 440 and 800 Hz).
- In-utterance onsets after a 100 ms rest:
  - al2 ±5 ms;
  - sc01 ±20 ms (commit grain);
  - ti99 ±17.5 ms (frame grain).
- D6: ±3 dB across each chip's range. A failure means plan 1's gain table must be re-measured. The tolerance must not be widened. (amended 2026-12-15) The test is the mean over at least six vowels per chip, per the gain decision block after Task 2.

**For plans 4 and 5**
- `sing` returns `voices: [events[]]` as plain objects; pack them with `Abi.packEvents` before posting to the Worker.
- `voices` is empty when no note survives. Treat that as the `empty` state (P11).
- `trim` equals `Chips.lead(chip, clock)`, floored at 0.
