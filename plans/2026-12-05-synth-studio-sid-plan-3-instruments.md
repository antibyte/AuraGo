# Synth Studio SID Studio — Plan 3: Instruments, tables, registers Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fill SID Studio's right-hand instrument panel and its three drawer tabs (tables, registers, commands) with GoatTracker 2.77 behaviour. Also ship the reusable register view and oscilloscope that the Player uses too.

**Architecture:** Two bundle parts replace plan 2b's placeholders:
- `synth-studio-sid-regs.js` (`SynthStudioSidRegs`) holds the register view and master scope, plus `editorTab(v)`, which hooks the editor's `regs` tab.
- `synth-studio-sid-instruments.js` (`SynthStudioSidInstruments`) holds the instrument list and inspector, the `tables` tab and the `commands` tab.

Both read the song through the plan 0 ViewContext. They change it only through `v.apply` ops (`instrument`, `importInstrument`, `table`, `insertTableRow`, `deleteTableRow`). Live data comes from `snapshot` events (`regs`, `GoatState`) and from the editor LiveEngine's `analyser`. The pure helpers are exported as `helpers` and tested in Node through `node:vm`.

**Tech Stack:** Vanilla JS IIFE bundle parts, Canvas 2D, Web Audio `AnalyserNode`, Node test script (`node:vm`, `node:assert/strict`), a scratch Node i18n merge script, Go guard tests.

**Binding inputs:** plan 0 (`plans/2026-12-05-synth-studio-sid-plan-0-overview.md`) and the spec. Plan 0 wins where more specific.

---

## File map

Created or changed by this plan:
- `ui/js/desktop/apps/synth-studio-sid-regs.js`: replaces the 2b placeholder. Register view (three voice cards and one filter card), master oscilloscope, and `editorTab(v)` for the editor's `regs` tab (order 20). About 230 lines.
- `ui/js/desktop/apps/synth-studio-sid-instruments.js`: replaces the 2b placeholder. It holds:
  - the pure helpers and `.ins` load and save;
  - the instrument list and inspector with the ADSR preview, in `[data-sd-side]`;
  - the `tables` tab (order 10) and the `commands` tab (order 30).
  About 720 lines.
- `scripts/test-synth-studio-sid.mjs` (shared): section `p3Instruments` with the helpers `p3Sandbox`, `p3Regs`, `p3InstrumentsSide`, `p3Tables`, `p3I18n` and `p3Wiring`.
- `ui/lang/desktop/{cs,da,de,el,en,es,fr,hi,it,ja,nl,no,pl,pt,sv,zh}.json` (shared): 126 `synthStudio.sd_reg_*`, `sd_ins_*`, `sd_tbl_*` and `sd_cmd_*` keys.
- `ui/js/desktop/apps/synth-studio-sid.js` (shared, created by 2b): one guarded line that calls `SynthStudioSidRegs.editorTab(<ViewContext>)`.
- `ui/css/desktop-app-synth-studio-sid.css` (shared, created by 2b): the rules between `/* ---- plan 3: instruments, tables, registers ---- */` and `/* ---- plan 4: player ---- */`.
- `ui/js/desktop/bundles/synth-studio-sid.bundle.js` (shared, generated): rebuilt once, in Task 5.
- Scratch, not committed: `C:\disposable\sid-studio\p3-i18n.mjs` and `C:\disposable\sid-studio\p3-i18n.json`.

Not touched: `scripts/build-ui-bundles.js`, `ui/js/desktop/core/module-loader.js`, `scripts/test-synth-studio-registration.mjs`, `synth-studio-sid-editor.js`, plan 4's `synth-studio-sid-player.js`, and the browser test.

Plan 0 contracts this plan relies on (section 3e, 3g, 3h):
- ViewContext `v`: `tr`, `esc`, `fmt`, `signal`, `notice`, `readonly()`, `blocked()`, `root`, `model`, `files`, `ensureLive`, `live`, `editor()`, `apply(op)`, `beforePlay()`, `selection`, `drawer.addTab`, `on(event, fn)`.
- Events: `song`, `snapshot (snap, owner)`, `view`.
- Selection fields: `instrument` (1..63), `voice`, `subtune`, `table`, `tableIndex`.
- Model: `emptySong`, `parseInstrument`, `serializeInstrument`, `startTempo`, `noteName`, `decodeRegs`.
- Ops: `instrument`, `importInstrument`, `table`, `insertTableRow`, `deleteTableRow`.
- Snapshot: `snap.regs` (Uint8Array(96), 32 bytes per SID), `snap.clock` (1 PAL, 2 NTSC), and `snap.goat` (`filterPos`, `voices[v].wavePos/pulsePos`, 1-based, 0 = inactive).

GoatTracker sources cited below live under `C:\disposable\sid-plan\src\goat\`: `src\ginstr.c`, `src\gtable.c`, `src\gplay.c`, `src\gsong.c`, `src\goattrk2.h` and `readme.txt`.

Line numbers of the files created by plans 1 and 2b cannot be known when this plan is written. Each step finds its insertion point with `Select-String`, as shown.

---

### Task 1: Register view and master oscilloscope

**Files:**
- Modify: `ui/js/desktop/apps/synth-studio-sid-regs.js`: replace the whole 3-line placeholder from plan 2b.
- Modify: `scripts/test-synth-studio-sid.mjs`: add the section above `async function main(`, plus one `await` line in `main()`.
- Test: `scripts/test-synth-studio-sid.mjs`

- [ ] **Step 1: Write the failing test**

Preconditions (shared-file protocol, plan 0 section 4):

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --quiet -- scripts/test-synth-studio-sid.mjs; $LASTEXITCODE`
Expected: `0`. If it prints `1`, another session has uncommitted changes there. Do not edit; report to the controller.

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; Get-Content ui\js\desktop\apps\synth-studio-sid-regs.js`
Expected: the 3-line placeholder, with `// SPDX-License-Identifier: MIT`, `// placeholder, replaced by plan 3` and an empty IIFE. If the file has real content, stop and report.

Impact before editing `main()` in the test file:

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "main" --direction upstream --repo .`
Expected: `UNKNOWN` or an ambiguous list, because many files define `main`. That is unresolved, so confirm with:

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; Select-String -Path scripts\test-synth-studio-sid.mjs -Pattern '^main\(\)|^async function main\(|p3Instruments|all checks passed'`
Expected:
- one `async function main(` line;
- one `main().catch(` call at the end of the file;
- one `console.log('synth-studio-sid: all checks passed')` line.

Risk is LOW: the file is test-only and its only caller is itself. If `p3Instruments` already exists as a stub from plan 1 (`async function p3Instruments() {}` plus `await p3Instruments();` in `main`), replace that stub with the block below and do not add a second `await` line.

Insert this block directly above the line that starts with `async function main(`:

```js
// ---- plan 3: instruments, tables, registers ----------------------------------------------------------
// Loads the ABI, the model and the two plan 3 bundle parts into one vm context, so the parts see
// SynthStudioSidModel as the browser bundle does. Typed arrays come from this realm, so bytes compare by identity.
async function p3Sandbox() {
  const { readFileSync } = await import('node:fs');
  const { createContext, runInContext } = await import('node:vm');
  const sb = { console, AbortController, TextDecoder, TextEncoder, ArrayBuffer, DataView, Uint8Array, Int8Array, Uint16Array, Int16Array, Uint32Array, Int32Array, Float32Array };
  sb.window = sb;
  sb.globalThis = sb;
  const cx = createContext(sb);
  for (const f of ['synth-studio-sid-abi.js', 'synth-studio-sid-model.js', 'synth-studio-sid-regs.js', 'synth-studio-sid-instruments.js']) {
    runInContext(readFileSync('ui/js/desktop/apps/' + f, 'utf8'), cx, { filename: f });
  }
  return sb;
}

async function p3Regs(sb) {
  const assert = (await import('node:assert/strict')).default;
  const R = sb.SynthStudioSidRegs, M = sb.SynthStudioSidModel;
  assert.ok(R && typeof R.create === 'function' && typeof R.editorTab === 'function', 'SynthStudioSidRegs global');
  const H = R.helpers;
  // Note names: 'C-0' is 16.35 Hz, as in the model's noteName (0x60 = C-0).
  assert.equal(H.noteOf(440), 'A-4');
  assert.equal(H.noteOf(261.63), 'C-4');
  assert.equal(H.noteOf(16.35), 'C-0');
  assert.equal(H.noteOf(0), '');
  assert.equal(H.noteOf(10), '');
  // Raw registers, SID 1 voice 1: freq $1D45 (440 Hz on PAL), pulse $800, control $41, AD $09, SR $A0.
  // Filter: cutoff high byte $80, resonance F with voice 1 routed, low-pass and volume F. SID 2 voice 1: saw, no gate.
  const regs = new Uint8Array(96);
  regs.set([0x45, 0x1d, 0x00, 0x08, 0x41, 0x09, 0xa0], 0);
  regs[0x16] = 0x80;
  regs[0x17] = 0xf1;
  regs[0x18] = 0x1f;
  regs[32 + 4] = 0x20;
  const a = H.viewModel(regs, 0, 1), v0 = a.voices[0];
  assert.equal(v0.note, 'A-4');
  assert.equal(v0.freq, '$1D45');
  assert.equal(v0.hz, '440.0');
  assert.equal(v0.pw, '$800');
  assert.equal(v0.pwPct, '50');
  assert.equal(v0.gate, true);
  assert.equal(JSON.stringify(v0.bits), '["pulse","gate"]');
  assert.equal(v0.adsr, '0 9 A 0');
  assert.equal(a.filter.cutoff, '$400');
  assert.equal(a.filter.res, 'F');
  assert.equal(JSON.stringify(a.filter.route), '[true,false,false,false]');
  assert.equal(JSON.stringify(a.filter.modes), '["lp"]');
  assert.equal(a.filter.v3off, false);
  assert.equal(a.volume, 'F');
  assert.equal(H.viewModel(regs, 0, 2).voices[0].hz, '456.8');   // NTSC clock 1022727 Hz
  const b = H.viewModel(regs, 1, 1).voices[0];
  assert.equal(b.gate, false);
  assert.equal(JSON.stringify(b.bits), '["saw"]');
  // The model's decoder agrees on the unambiguous fields.
  const d = M.decodeRegs(regs, 0, 1);
  assert.equal(d.voices[0].freq, 0x1d45);
  assert.equal(d.voices[0].wave.gate, true);
  // Scope trigger: the first rising zero crossing in the first half of the buffer.
  assert.equal(H.trigger(Float32Array.from([-0.5, -0.1, 0.2, 0.4, 0.1, -0.2, -0.3, 0.5])), 2);
  assert.equal(H.trigger(Float32Array.from([0.1, 0.2, 0.3, 0.4])), 0);
  // editorTab: tab "regs" at order 20 (plan 0 3g), only editor snapshots reach the view, the panel signal disposes it.
  const tabs = [], handlers = {}, created = [];
  const ac = new AbortController();
  const v = {
    tr: (k) => k, esc: (s) => String(s), signal: ac.signal,
    drawer: { addTab: (t) => tabs.push(t) },
    on: (ev, fn) => { (handlers[ev] = handlers[ev] || []).push(fn); return () => { handlers[ev] = handlers[ev].filter((f) => f !== fn); }; },
    live: (owner) => (owner === 'editor' ? { analyser: 'A' } : null)
  };
  const realCreate = R.create;
  R.create = (container, opts) => {
    const inst = { container, opts, updates: [], sids: [], disposed: false,
      update(r, c) { this.updates.push([r[4], c]); }, setSid() {}, setSidCount(n) { this.sids.push(n); }, dispose() { this.disposed = true; } };
    created.push(inst);
    return inst;
  };
  try {
    R.editorTab(v);
    assert.equal(tabs.length, 1);
    assert.equal(tabs[0].id, 'regs');
    assert.equal(tabs[0].order, 20);
    assert.equal(tabs[0].label, 'sd_reg_tab');
    const snap = (byte) => { const r = new Uint8Array(96); r[4] = byte; return { regs: r, clock: 1 }; };
    handlers.snapshot.forEach((fn) => fn(snap(0x11), 'editor'));   // before the first render: kept
    tabs[0].render({ tag: 'panel' });
    assert.equal(created.length, 1);
    assert.equal(created[0].opts.analyser(), 'A');
    assert.equal(JSON.stringify(created[0].sids), '[1]');
    handlers.snapshot.forEach((fn) => fn(snap(0x21), 'player'));
    handlers.snapshot.forEach((fn) => fn(snap(0x41), 'editor'));
    assert.equal(JSON.stringify(created[0].updates), '[[17,1],[65,1]]');
    ac.abort();
    assert.equal(created[0].disposed, true);
    assert.equal((handlers.snapshot || []).length, 0);
  } finally {
    R.create = realCreate;
  }
}

async function p3Instruments() {
  const sb = await p3Sandbox();
  await p3Regs(sb);
  console.log('sid p3: instruments, tables, registers ok');
}

```

In `main()`, add this line directly above the line that holds `console.log('synth-studio-sid: all checks passed')`, using the same indentation as the other `await` lines there:

```js
    await p3Instruments();
```

- [ ] **Step 2: Run it and see it fail**

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs`
Expected: the earlier sections print their lines. Then the run exits with code 1 and prints `AssertionError [ERR_ASSERTION]: SynthStudioSidRegs global`.

- [ ] **Step 3: Implement**

Replace the whole content of `ui/js/desktop/apps/synth-studio-sid-regs.js` with:

```js
// SPDX-License-Identifier: MIT
// SID Studio, plan 3: register view and master oscilloscope (spec 5.8; plan 0 section 3g).
// One instance shows one SID chip:
// - three voice cards: note, frequency, pulse width, waveform bits, ADSR and a gate LED;
// - a filter card: cutoff, resonance, mode, routing and volume;
// - one oscilloscope fed by the host's AnalyserNode (fftSize 2048).
// Values come from the snapshot's regs (32 bytes per SID, SID 1 at offset 0; plan 0 3a). There are no
// per-voice scopes (spec 15). editorTab(v) registers the editor's "regs" drawer tab; the Player
// (plan 4) creates its own instance in [data-sd-pl-regs].
(function (root) {
  'use strict';

  const NOTE_NAMES = ['C-', 'C#', 'D-', 'D#', 'E-', 'F-', 'F#', 'G-', 'G#', 'A-', 'A#', 'B-'];
  const CLOCK_HZ = { 1: 985248, 2: 1022727 };   // PAL / NTSC (plan 0 3a, goat frame stepping)
  const BITS = [['tri', 0x10, 'sd_reg_tri'], ['saw', 0x20, 'sd_reg_saw'], ['pulse', 0x40, 'sd_reg_pulse'], ['noise', 0x80, 'sd_reg_noise'],
    ['test', 0x08, 'sd_reg_test'], ['ring', 0x04, 'sd_reg_ring'], ['sync', 0x02, 'sd_reg_sync'], ['gate', 0x01, 'sd_reg_gate']];
  const MODES = [['lp', 0x10, 'sd_reg_lp'], ['bp', 0x20, 'sd_reg_bp'], ['hp', 0x40, 'sd_reg_hp'], ['v3off', 0x80, 'sd_reg_v3off']];
  const IDLE_MS = 1500;
  const PEAK_LEVEL = 0.01;
  const hex = (n, width) => (n >>> 0).toString(16).toUpperCase().padStart(width, '0');
  const escHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  // Note name of a frequency in Hz, GoatTracker style: 'C-0' is 16.35 Hz, as in the model's noteName.
  function noteOf(hz) {
    if (!(hz > 0)) return '';
    const n = Math.round(69 + 12 * Math.log2(hz / 440));
    if (n < 12 || n > 127) return '';
    return NOTE_NAMES[n % 12] + (Math.floor(n / 12) - 1);
  }

  // Display values of one SID. regs is the snapshot's Uint8Array(96); sid is 0-based; clock is 1 (PAL) or 2 (NTSC).
  // Voice v starts at 7v: freq lo, freq hi, pulse lo, pulse hi (low nibble), control, AD, SR. Filter: $15-$18.
  function viewModel(regs, sid, clock) {
    const base = (sid | 0) * 32, r = (i) => regs[base + i] | 0;
    const clockHz = CLOCK_HZ[clock] || CLOCK_HZ[1];
    const voices = [0, 1, 2].map((v) => {
      const o = 7 * v, freq = r(o) | (r(o + 1) << 8), pw = r(o + 2) | ((r(o + 3) & 0x0f) << 8), ctl = r(o + 4);
      const hz = freq * clockHz / 16777216;
      return {
        note: noteOf(hz), hz: hz.toFixed(1), freq: '$' + hex(freq, 4), pw: '$' + hex(pw, 3), pwPct: String(Math.round(pw * 100 / 4095)),
        bits: BITS.filter((b) => ctl & b[1]).map((b) => b[0]), gate: !!(ctl & 1),
        adsr: [r(o + 5) >> 4, r(o + 5) & 15, r(o + 6) >> 4, r(o + 6) & 15].map((n) => hex(n, 1)).join(' ')
      };
    });
    const cutoff = (r(0x15) & 7) | (r(0x16) << 3), resFilt = r(0x17), modeVol = r(0x18);
    return {
      voices,
      filter: {
        cutoff: '$' + hex(cutoff, 3), res: hex(resFilt >> 4, 1), route: [1, 2, 4, 8].map((m) => !!(resFilt & m)),
        modes: MODES.filter((m) => m[0] !== 'v3off' && (modeVol & m[1])).map((m) => m[0]), v3off: !!(modeVol & 0x80)
      },
      volume: hex(modeVol & 15, 1)
    };
  }

  // The first rising zero crossing in the first half of the buffer, so the trace stands still.
  function trigger(buf) {
    const half = buf.length >> 1;
    for (let i = 1; i < half; i++) if (buf[i - 1] < 0 && buf[i] >= 0) return i;
    return 0;
  }

  function template(tr, esc, fmt) {
    let sids = '';
    for (let n = 0; n < 3; n++) {
      sids += '<button type="button" class="ss-sd-ins-btn" data-sd-reg-sid="' + n + '" aria-pressed="' + (n === 0) + '">' + esc(fmt('sd_reg_sid', { n: n + 1 })) + '</button>';
    }
    const dd = (name, key) => '<dt>' + esc(tr(key)) + '</dt><dd data-sd-reg-v="' + name + '">-</dd>';
    const bits = BITS.map((b) => '<span class="ss-sd-regs-bit" data-sd-reg-bit="' + b[0] + '">' + esc(tr(b[2])) + '</span>').join('');
    let cards = '';
    for (let v = 0; v < 3; v++) {
      cards += '<section class="ss-sd-regs-card" data-sd-reg-voice="' + v + '">'
        + '<h4><span class="ss-sd-regs-led" data-sd-reg-gate aria-hidden="true"></span>' + esc(fmt('sd_reg_voice', { n: v + 1 })) + '</h4><dl>'
        + dd('note', 'sd_reg_note') + dd('freq', 'sd_reg_freq') + dd('pw', 'sd_reg_pw')
        + '<dt>' + esc(tr('sd_reg_wave')) + '</dt><dd class="ss-sd-regs-bits">' + bits + '</dd>'
        + dd('adsr', 'sd_reg_adsr') + '</dl></section>';
    }
    const modes = MODES.map((m) => '<span class="ss-sd-regs-bit" data-sd-reg-mode="' + m[0] + '">' + esc(tr(m[2])) + '</span>').join('');
    const route = ['1', '2', '3', tr('sd_reg_ext')].map((label, i) => '<span class="ss-sd-regs-bit" data-sd-reg-route="' + i + '">' + esc(label) + '</span>').join('');
    cards += '<section class="ss-sd-regs-card is-filter" data-sd-reg-filter><h4>' + esc(tr('sd_reg_filter')) + '</h4><dl>'
      + dd('cutoff', 'sd_reg_cutoff') + dd('res', 'sd_reg_res')
      + '<dt>' + esc(tr('sd_reg_mode')) + '</dt><dd class="ss-sd-regs-bits">' + modes + '</dd>'
      + '<dt>' + esc(tr('sd_reg_route')) + '</dt><dd class="ss-sd-regs-bits">' + route + '</dd>'
      + dd('volume', 'sd_reg_volume') + '</dl></section>';
    return '<div class="ss-sd-regs-sids" role="group" aria-label="' + esc(tr('sd_reg_sids')) + '" data-sd-reg-sids hidden>' + sids + '</div>'
      + '<div class="ss-sd-regs-grid">' + cards + '</div>'
      + '<div class="ss-sd-regs-scopebox"><canvas class="ss-sd-regs-scope" data-sd-scope role="img" aria-label="' + esc(tr('sd_reg_scope')) + '"></canvas>'
      + '<span class="ss-sd-regs-idle" data-sd-reg-idle>' + esc(tr('sd_reg_idle')) + '</span></div>';
  }

  // create(container, {tr, esc, analyser}) -> {update, setSid, setSidCount, setAnalyser, refresh, dispose}.
  // analyser may be an AnalyserNode or a function returning one (or null).
  function create(container, opts) {
    const o = opts || {};
    const tr = typeof o.tr === 'function' ? o.tr : (k) => k;
    const esc = typeof o.esc === 'function' ? o.esc : escHtml;
    const fmt = (key, vars) => String(tr(key)).replace(/\{(\w+)\}/g, (m, k) => (vars && vars[k] != null ? vars[k] : m));
    const life = new AbortController();
    const texts = new Map();
    let source = o.analyser || null, regs = null, clock = 1, sid = 0, sidCount = 1;
    let dirty = false, raf = 0, lastActive = 0, disposed = false, scopeBuf = null, scopeColor = '', ro = null;

    const el = document.createElement('div');
    el.className = 'ss-sd-regs';
    el.setAttribute('data-sd-regs', '');
    el.innerHTML = template(tr, esc, fmt);
    container.appendChild(el);
    const q = (sel) => el.querySelector(sel);
    const scope = q('[data-sd-scope]'), idle = q('[data-sd-reg-idle]'), sidBox = q('[data-sd-reg-sids]');
    const cards = [0, 1, 2].map((v) => {
      const card = q('[data-sd-reg-voice="' + v + '"]'), bits = {};
      for (const b of BITS) bits[b[0]] = card.querySelector('[data-sd-reg-bit="' + b[0] + '"]');
      const val = (name) => card.querySelector('[data-sd-reg-v="' + name + '"]');
      return { gate: card.querySelector('[data-sd-reg-gate]'), note: val('note'), freq: val('freq'), pw: val('pw'), adsr: val('adsr'), bits };
    });
    const filter = { cutoff: q('[data-sd-reg-v="cutoff"]'), res: q('[data-sd-reg-v="res"]'), volume: q('[data-sd-reg-v="volume"]'), modes: {}, route: [] };
    for (const m of MODES) filter.modes[m[0]] = q('[data-sd-reg-mode="' + m[0] + '"]');
    for (let i = 0; i < 4; i++) filter.route.push(q('[data-sd-reg-route="' + i + '"]'));
    const put = (node, text) => { if (node && texts.get(node) !== text) { texts.set(node, text); node.textContent = text; } };
    const lit = (node, on) => { if (node) node.classList.toggle('is-on', !!on); };

    function paint() {
      dirty = false;
      if (!regs) return;
      const m = viewModel(regs, sid, clock);
      m.voices.forEach((vm, v) => {
        const c = cards[v];
        put(c.note, vm.note || '-');
        put(c.freq, fmt('sd_reg_freq_value', { freq: vm.freq, hz: vm.hz }));
        put(c.pw, fmt('sd_reg_pw_value', { pw: vm.pw, pct: vm.pwPct }));
        put(c.adsr, vm.adsr);
        lit(c.gate, vm.gate);
        for (const b of BITS) lit(c.bits[b[0]], vm.bits.indexOf(b[0]) >= 0);
      });
      put(filter.cutoff, m.filter.cutoff);
      put(filter.res, m.filter.res);
      put(filter.volume, m.volume);
      for (const mo of MODES) lit(filter.modes[mo[0]], mo[0] === 'v3off' ? m.filter.v3off : m.filter.modes.indexOf(mo[0]) >= 0);
      m.filter.route.forEach((on, i) => lit(filter.route[i], on));
    }

    function analyserNode() {
      try { return typeof source === 'function' ? source() : source; } catch (_) { return null; }
    }
    function drawScope(now) {
      const w = Math.max(1, scope.clientWidth), h = Math.max(1, scope.clientHeight), dpr = root.devicePixelRatio || 1;
      if (scope.width !== Math.round(w * dpr) || scope.height !== Math.round(h * dpr)) { scope.width = Math.round(w * dpr); scope.height = Math.round(h * dpr); }
      const g = scope.getContext('2d');
      if (!g) return;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      if (!scopeColor) scopeColor = root.getComputedStyle(scope).color || '#86f3df';
      g.globalAlpha = 0.35;
      g.fillStyle = scopeColor;
      g.fillRect(0, Math.floor(h / 2), w, 1);
      g.globalAlpha = 1;
      const an = analyserNode();
      if (!an || typeof an.getFloatTimeDomainData !== 'function') return;
      const n = an.fftSize || 2048;
      if (!scopeBuf || scopeBuf.length !== n) scopeBuf = new Float32Array(n);
      an.getFloatTimeDomainData(scopeBuf);
      const start = trigger(scopeBuf), span = Math.min(n - start, n >> 1);
      let peak = 0;
      g.strokeStyle = scopeColor;
      g.lineWidth = 1.5;
      g.beginPath();
      for (let x = 0; x < w; x++) {
        const s = scopeBuf[start + Math.floor((x / w) * span)] || 0;
        if (Math.abs(s) > peak) peak = Math.abs(s);
        const y = h / 2 - s * (h / 2) * 0.9;
        if (x) g.lineTo(x, y); else g.moveTo(x, y);
      }
      g.stroke();
      if (peak > PEAK_LEVEL) lastActive = now;
    }
    function visible() { return el.isConnected && !el.closest('[hidden]'); }
    // One animation frame paints the values and the scope. The loop runs while snapshots or sound arrive
    // and stops when the view is hidden; update() and refresh() restart it.
    function tick() {
      raf = 0;
      if (disposed || !visible()) return;
      const now = root.performance.now();
      if (dirty) paint();
      drawScope(now);
      if (now - lastActive < IDLE_MS) raf = root.requestAnimationFrame(tick);
    }
    function kick() { if (!raf && !disposed) raf = root.requestAnimationFrame(tick); }

    function update(r, c) {
      if (disposed || !r || r.length < 32) return;
      regs = new Uint8Array(96);
      for (let i = 0; i < 96 && i < r.length; i++) regs[i] = r[i];
      clock = c === 2 ? 2 : 1;
      dirty = true;
      lastActive = root.performance.now();
      idle.hidden = true;
      kick();
    }
    function setSid(n) {
      sid = Math.max(0, Math.min(sidCount - 1, Number(n) | 0));
      for (const b of el.querySelectorAll('[data-sd-reg-sid]')) b.setAttribute('aria-pressed', String(Number(b.dataset.sdRegSid) === sid));
      dirty = !!regs;
      kick();
    }
    function setSidCount(n) {
      sidCount = Math.max(1, Math.min(3, (Number(n) | 0) || 1));
      sidBox.hidden = sidCount < 2;
      for (const b of el.querySelectorAll('[data-sd-reg-sid]')) b.hidden = Number(b.dataset.sdRegSid) >= sidCount;
      if (sid >= sidCount) setSid(0);
    }
    function refresh() { dirty = !!regs; kick(); }
    function dispose() {
      if (disposed) return;
      disposed = true;
      if (raf) root.cancelAnimationFrame(raf);
      raf = 0;
      life.abort();
      if (ro) ro.disconnect();
      el.remove();
    }

    el.addEventListener('click', (e) => {
      const b = e.target.closest('[data-sd-reg-sid]');
      if (b && !b.hidden) setSid(Number(b.dataset.sdRegSid));
    }, { signal: life.signal });
    if (typeof ResizeObserver === 'function') {
      ro = new ResizeObserver(() => kick());
      ro.observe(scope);
    }
    kick();
    return { update, setSid, setSidCount, setAnalyser(a) { source = a || null; kick(); }, refresh, dispose };
  }

  // The editor's "regs" drawer tab: order 20 (plan 0 3g). The panel calls this hook once.
  function editorTab(v) {
    let inst = null, last = null, disposed = false;
    const offs = [];
    const analyser = () => { const live = v.live ? v.live('editor') : null; return live && live.analyser ? live.analyser : null; };
    v.drawer.addTab({
      id: 'regs', label: v.tr('sd_reg_tab'), order: 20,
      render(container) {
        if (inst) inst.dispose();
        inst = api.create(container, { tr: v.tr, esc: v.esc, analyser });
        inst.setSidCount(1);
        if (last) inst.update(last.regs, last.clock);
      },
      onShow() { if (inst && typeof inst.refresh === 'function') inst.refresh(); }
    });
    const off = v.on('snapshot', (snap, owner) => {
      if (owner !== 'editor' || !snap || !snap.regs) return;
      last = { regs: snap.regs, clock: snap.clock };
      if (inst) inst.update(snap.regs, snap.clock);
    });
    if (typeof off === 'function') offs.push(off);
    function dispose() {
      if (disposed) return;
      disposed = true;
      for (const f of offs.splice(0)) { try { f(); } catch (_) { /* already removed */ } }
      if (inst) inst.dispose();
      inst = null;
    }
    if (v.signal) v.signal.addEventListener('abort', dispose, { once: true });
    return { dispose };
  }

  const api = { create, editorTab, helpers: { noteOf, viewModel, trigger } };
  root.SynthStudioSidRegs = api;
})(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 4: Run it and see it pass**

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs`
Expected: exit code 0, a line `sid p3: instruments, tables, registers ok`, and the final line `synth-studio-sid: all checks passed`.

- [ ] **Step 5: GitNexus + commit**

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add scripts/test-synth-studio-sid.mjs ui/js/desktop/apps/synth-studio-sid-regs.js; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .`
Expected: changes only in these two files, and `partial` and `truncated` are false. If either is true, run it again.

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff -- scripts/test-synth-studio-sid.mjs && git commit -m "feat(sid): register view and master oscilloscope" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- scripts/test-synth-studio-sid.mjs ui/js/desktop/apps/synth-studio-sid-regs.js`
Expected: one commit, `2 files changed`.

---

### Task 2: Instrument helpers, `.ins` files, instrument list and inspector

**Files:**
- Modify: `ui/js/desktop/apps/synth-studio-sid-instruments.js`: replace the whole 3-line placeholder from plan 2b.
- Modify: `scripts/test-synth-studio-sid.mjs`: add `p3InstrumentsSide` above `async function p3Instruments(`, and one line inside `p3Instruments`.
- Test: `scripts/test-synth-studio-sid.mjs`

- [ ] **Step 1: Write the failing test**

Preconditions:

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --quiet -- scripts/test-synth-studio-sid.mjs; $LASTEXITCODE`
Expected: `0`. Otherwise stop and report.

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; Get-Content ui\js\desktop\apps\synth-studio-sid-instruments.js`
Expected: the 3-line placeholder (`// placeholder, replaced by plan 3`). It defines no symbol, so it needs no impact run.

Impact before editing `p3Instruments`:

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "p3Instruments" --direction upstream --repo .`
Expected: `UNKNOWN`, because the index does not yet know the new symbol, or one caller, `main`. Confirm with `Select-String -Path scripts\test-synth-studio-sid.mjs -Pattern 'p3Instruments\('`. Expected: the definition and one `await p3Instruments();`. Risk is LOW.

Insert this function directly above the line `async function p3Instruments() {`:

```js
async function p3InstrumentsSide(sb) {
  const assert = (await import('node:assert/strict')).default;
  const I = sb.SynthStudioSidInstruments, M = sb.SynthStudioSidModel;
  assert.ok(I && typeof I.create === 'function', 'SynthStudioSidInstruments global');
  const H = I.helpers;
  const tr = (k) => k, fmt = (k, vars) => k + (vars ? JSON.stringify(vars) : '');
  // Hex fields: GoatTracker edits instrument bytes as two hex digits (ginstr.c:176-201).
  assert.equal(H.parseHex('0f'), 15);
  assert.equal(H.parseHex('$A0'), 160);
  assert.equal(H.parseHex(' 7 '), 7);
  assert.equal(H.parseHex('100'), null);
  assert.equal(H.parseHex('g1'), null);
  assert.equal(H.parseHex(''), null);
  // Names: Latin-1, at most 15 characters (MAX_INSTRNAMELEN 16 includes the NUL).
  const ae = String.fromCodePoint(0xe4), star = String.fromCodePoint(0x2605);
  assert.equal(H.latinName('B' + ae + 'ss ' + star + ' lead long name!'), 'B' + ae + 'ss ? lead lon');
  // Envelope times from the SID data sheet; readme 3.3 examples A/D 09 S/R 00 and A/D CC S/R AF.
  const t1 = H.adsrTimes(0x09, 0x00), t2 = H.adsrTimes(0xcc, 0xaf);
  assert.equal(JSON.stringify([t1.attack, t1.decay, t1.sustain, t1.release]), '[2,750,0,6]');
  assert.equal(JSON.stringify([t2.attack, t2.decay, t2.sustain, t2.release]), '[1000,3000,10,24000]');
  assert.equal(JSON.stringify(H.adsrPoints(0x09, 0x00)), '[[0,0],[2,1],[752,0],[940,0],[940,0]]');
  const tf = (k, vars) => k + ':' + vars.n;
  assert.equal(H.formatTime(750, tf), 'sd_ins_ms:750');
  assert.equal(H.formatTime(1500, tf), 'sd_ins_s:1.5');
  assert.equal(H.formatTime(24000, tf), 'sd_ins_s:24');
  // First-frame wave (readme 3.3): 00, FE and FF are special values.
  assert.equal(H.fwText(0x00, tr, fmt), 'sd_ins_fw_00');
  assert.equal(H.fwText(0xfe, tr, fmt), 'sd_ins_fw_fe');
  assert.equal(H.fwText(0x09, tr, fmt), 'sd_ins_fw_wave{"bits":"$09 sd_reg_test+sd_reg_gate"}');
  // Gate timer: its low 6 bits must stay below the tempo (readme 3.3; gplay.c:333-335). A 0 becomes 1 (ginstr.c:205).
  assert.equal(H.gateTooHigh(0x02, 6), false);
  assert.equal(H.gateTooHigh(0x06, 6), true);
  assert.equal(H.gateTooHigh(0x85, 0x86), false);
  assert.equal(H.gateTooHigh(0x46, 0x86), true);
  assert.equal(H.gateTooHigh(0x3f, 0), false);
  assert.equal(H.fixGateTimer(0x80), 0x81);
  assert.equal(H.fixGateTimer(0x40), 0x41);
  assert.equal(H.fixGateTimer(0x02), 0x02);
  // Table walk = gtable.c exectable(): it follows jumps, stops on a revisit, and flags jump-onto-jump and overflow.
  const song = M.emptySong();
  song.tables[0].left.set([0x41, 0x00, 0x00, 0xff]);
  song.tables[0].right.set([0x00, 0x04, 0x07, 0x02]);
  song.tables[1].left[254] = 0x88;
  song.tables[3].left[4] = 0x03;
  song.tables[3].right[4] = 0x40;
  const w1 = H.walkTable(song.tables, 0, 1);
  assert.equal(JSON.stringify([Array.from(w1.rows), w1.error]), '[[0,1,2,3],null]');
  assert.equal(H.walkTable(song.tables, 0, 4).error, 'jump');
  assert.equal(JSON.stringify(Array.from(H.walkTable(song.tables, 3, 5).rows)), '[4]');
  const w4 = H.walkTable(song.tables, 1, 255);
  assert.equal(JSON.stringify([Array.from(w4.rows), w4.error]), '[[254],"overflow"]');
  assert.equal(H.tableLen(song.tables, 0), 4);
  assert.equal(H.tableLen(song.tables, 1), 255);
  assert.equal(H.tableLen(song.tables, 2), 0);
  // Inspector warnings: the wave pointer is on a jump row, and the gate timer equals the start tempo.
  Object.assign(song.instruments[2], { wave: 4, gateTimer: 0x06 });
  assert.equal(JSON.stringify(H.instrumentWarnings(song, 2, 6).map((w) => w.key)), '["sd_ins_warn_jump","sd_ins_warn_gate"]');
  assert.equal(H.isUsed(song.instruments[2]), true);
  assert.equal(H.isUsed(song.instruments[9]), false);
  // .ins save and load through the Files API and the importInstrument op (gsong.c saveinstrument/loadinstrument).
  Object.assign(song.instruments[3], { ad: 0x09, sr: 0xa0, wave: 1, name: 'Lead' });
  const calls = [], notices = [], applied = [];
  let picked = null;
  const v = {
    tr, fmt, model: M, readonly: () => false, blocked: () => false, editor: () => ({ song }),
    notice: (s) => notices.push(s), apply: (op) => { applied.push(op); return true; },
    files: {
      pickSave: async (o) => { calls.push(['pickSave', o.defaultName, o.extension]); return 'Documents/Synth Studio/' + o.defaultName; },
      write: async (path, bytes) => { calls.push(['write', path]); picked = bytes; return { path, version: 1 }; },
      pickOpen: async (o) => { calls.push(['pickOpen', JSON.stringify(o.extensions), o.multiple]); return [{ name: 'Lead.ins', path: 'x/Lead.ins', bytes: picked }]; }
    }
  };
  assert.equal(await H.saveIns(v, 5), true);
  assert.equal(calls[0][1], 'instrument-05.ins');
  assert.equal(await H.saveIns(v, 3), true);
  assert.equal(JSON.stringify(calls[2]), '["pickSave","Lead.ins","ins"]');
  assert.equal(String.fromCharCode(...picked.slice(0, 4)), 'GTI5');
  assert.equal(notices[notices.length - 1], 'sd_ins_saved{"file":"Lead.ins"}');
  assert.equal(await H.loadIns(v, 7), true);
  assert.equal(calls[4][0], 'pickOpen');
  assert.equal(calls[4][1], '["ins"]');
  assert.equal(calls[4][2], false);
  assert.equal(applied.length, 1);
  assert.equal(applied[0].type, 'importInstrument');
  assert.equal(applied[0].slot, 7);
  assert.equal(applied[0].bytes, picked);
  assert.equal(notices[notices.length - 1], 'sd_ins_loaded{"file":"Lead.ins","n":"07"}');
  // A file that is not GTI2-GTI5 is refused before any op.
  v.files.pickOpen = async () => [{ name: 'bad.ins', bytes: new Uint8Array([1, 2, 3, 4, 5]) }];
  assert.equal(await H.loadIns(v, 7), false);
  assert.equal(applied.length, 1);
  assert.ok(notices[notices.length - 1].startsWith('sd_ins_err_format'), notices[notices.length - 1]);
  // A refused op (plan 2b's apply reports it, e.g. sd_err_table_full, and returns false) gives no second notice.
  v.files.pickOpen = async () => [{ name: 'Lead.ins', bytes: picked }];
  const noticesBefore = notices.length;
  v.apply = () => false;
  assert.equal(await H.loadIns(v, 7), false);
  assert.equal(notices.length, noticesBefore, 'no second notice after a refused apply');
  // A read-only document never opens the picker.
  let opened = 0;
  v.readonly = () => true;
  v.files.pickOpen = async () => { opened++; return null; };
  assert.equal(await H.loadIns(v, 7), false);
  assert.equal(opened, 0);
  // Without a side container, create() needs no DOM.
  const ac = new AbortController();
  const inst = I.create(Object.assign({}, v, {
    signal: ac.signal, esc: (s) => String(s), drawer: { addTab() {} }, on: () => () => {},
    selection: { get: () => ({ instrument: 1, table: 0, tableIndex: 0, voice: 0, subtune: 0 }), set() {}, on: () => () => {} }
  }), null);
  assert.equal(typeof inst.dispose, 'function');
  ac.abort();
}

```

Inside `p3Instruments`, add this line directly below `  await p3Regs(sb);`:

```js
  await p3InstrumentsSide(sb);
```

- [ ] **Step 2: Run it and see it fail**

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs`
Expected: exit code 1 with `AssertionError [ERR_ASSERTION]: SynthStudioSidInstruments global`.

- [ ] **Step 3: Implement**

Replace the whole content of `ui/js/desktop/apps/synth-studio-sid-instruments.js` with:

```js
// SPDX-License-Identifier: MIT
// SID Studio, plan 3: instrument list and inspector (spec 5.5), the "tables" drawer tab (spec 5.6) and the
// "commands" drawer tab (spec 5.9). GoatTracker 2.77 is the reference:
// - ginstr.c: instrument editor;
// - gtable.c: table editor, exectable, gettablelen;
// - gplay.c: how the player reads the tables;
// - gsong.c: .ins files;
// - readme.txt sections 2.3.4, 2.3.5 and 3.2-3.4.
// Song data and ops come from the model (plan 0 3e). Every edit is one v.apply, so one undo step. The panel
// calls create(v, sideContainer) when this global exists (plan 0 3g).
(function (root) {
  'use strict';

  const TABLES = ['wave', 'pulse', 'filter', 'speed'];   // INSTR.ptr[WTBL..STBL] (gcommon.h)
  const TABLE_KEYS = ['sd_tbl_wave', 'sd_tbl_pulse', 'sd_tbl_filter', 'sd_tbl_speed'];
  const FIELDS = ['ad', 'sr', 'wave', 'pulse', 'filter', 'speed', 'vibDelay', 'gateTimer', 'firstWave'];   // INSTR byte order
  const FIELD_KEYS = {
    ad: 'sd_ins_ad', sr: 'sd_ins_sr', wave: 'sd_ins_wave', pulse: 'sd_ins_pulse', filter: 'sd_ins_filter',
    speed: 'sd_ins_speed', vibDelay: 'sd_ins_vibdelay', gateTimer: 'sd_ins_gatetimer', firstWave: 'sd_ins_firstwave'
  };
  const WAVE_BITS = [[0x80, 'sd_reg_noise'], [0x40, 'sd_reg_pulse'], [0x20, 'sd_reg_saw'], [0x10, 'sd_reg_tri'],
    [0x08, 'sd_reg_test'], [0x04, 'sd_reg_ring'], [0x02, 'sd_reg_sync'], [0x01, 'sd_reg_gate']];
  const TABLE_LEN = 255;          // MAX_TABLELEN (gcommon.h)
  const TEST_KEY = 'ins:test';
  const TEST_NOTE = 0x90;         // C-4 (0x60 = C-0); GoatTracker plays FIRSTNOTE + octave*12 (ginstr.c:133)
  // SID data sheet envelope times in ms, per nibble value.
  const ATTACK_MS = [2, 8, 16, 24, 38, 56, 68, 80, 100, 250, 500, 800, 1000, 3000, 5000, 8000];
  const DECAY_MS = [6, 24, 48, 72, 114, 168, 204, 240, 300, 750, 1500, 2400, 3000, 9000, 15000, 24000];
  const FORMAT_CODES = new Set(['unsupported_format', 'truncated', 'bad_value']);
  const GOTO_GLYPH = String.fromCodePoint(0x2192);

  const hex2 = (n) => ((n | 0) & 0xff).toString(16).toUpperCase().padStart(2, '0');
  const baseName = (name) => String(name || '').replace(/^.*[\\/]/, '');
  const curSlot = (v) => { const n = Number(v.selection.get().instrument) | 0; return n >= 1 && n <= 63 ? n : 1; };
  // selection.on passes the changed keys; accept an array, a Set or an object. A missing value means "all".
  function changedHas(changed, key) {
    if (!changed) return true;
    if (typeof changed.has === 'function') return changed.has(key);
    if (Array.isArray(changed)) return changed.indexOf(key) >= 0;
    return Object.prototype.hasOwnProperty.call(changed, key);
  }

  // ---- pure helpers ---------------------------------------------------------------------------------
  // "0F", "$a0" or " 7 " gives a number; anything outside 00..FF gives null.
  function parseHex(text) {
    const s = String(text == null ? '' : text).trim().replace(/^\$/, '');
    return /^[0-9a-f]{1,2}$/i.test(s) ? parseInt(s, 16) : null;
  }
  // Instrument names are Latin-1, at most 15 characters (MAX_INSTRNAMELEN 16 with the NUL; ginstr.c:175).
  function latinName(text) {
    return Array.from(String(text == null ? '' : text)).map((ch) => {
      const c = ch.codePointAt(0);
      return c >= 0x20 && c <= 0xff && c !== 0x7f ? ch : '?';
    }).join('').slice(0, 15);
  }
  // "$41 Pulse+Gate": waveform bit names as in readme 3.4.1.
  function waveLabel(w, tr) {
    const names = WAVE_BITS.filter((b) => w & b[0]).map((b) => tr(b[1]));
    return '$' + hex2(w) + (names.length ? ' ' + names.join('+') : '');
  }
  // readme 3.3 "1stFrame Wave"; gplay.c:356-364 (00 leaves wave and gate, FE/FF set only the gate).
  function fwText(fw, tr, fmt) {
    if (fw === 0x00) return tr('sd_ins_fw_00');
    if (fw === 0xfe) return tr('sd_ins_fw_fe');
    if (fw === 0xff) return tr('sd_ins_fw_ff');
    return fmt('sd_ins_fw_wave', { bits: waveLabel(fw, tr) });
  }
  function adsrTimes(ad, sr) {
    return { attack: ATTACK_MS[(ad >> 4) & 15], decay: DECAY_MS[ad & 15], sustain: (sr >> 4) & 15, release: DECAY_MS[sr & 15] };
  }
  // Preview polyline [[ms, level 0..1]]: attack to 1, decay to the sustain level, a hold, then release to 0.
  function adsrPoints(ad, sr) {
    const t = adsrTimes(ad, sr), s = t.sustain / 15;
    const a = t.attack, d = a + Math.round(t.decay * (1 - s)), rel = Math.round(t.release * s);
    const hold = Math.max(100, Math.round((d + rel) * 0.25));
    return [[0, 0], [a, 1], [d, s], [d + hold, s], [d + hold + rel, 0]];
  }
  function formatTime(ms, fmt) {
    if (ms < 1000) return fmt('sd_ins_ms', { n: ms });
    return fmt('sd_ins_s', { n: String(Math.round(ms / 100) / 10) });
  }
  // readme 3.3: the HR/gate timer "can be at most tempo-1"; gplay.c:333-335 stops the song when
  // (gatetimer & 0x3f) > tick, and the tick reloads to tempo-1. Funktempo (tempo below 3) is not checked here.
  function gateTooHigh(gateTimer, tempo) {
    const t = (Number(tempo) | 0) & 0x7f;
    if (t < 3) return false;
    return (gateTimer & 0x3f) >= t;
  }
  // ginstr.c:205: a gate timer whose low 6 bits are 0 becomes 1; the flags $80 and $40 stay.
  function fixGateTimer(v) { return (v & 0x3f) ? v & 0xff : (v | 1) & 0xff; }
  // gsong.c savesong counts a slot as used when ad|sr|wave|pulse|filter|speed|vibDelay is non-zero; a name also counts here.
  function isUsed(ins) { return !!(ins && ((ins.ad | ins.sr | ins.wave | ins.pulse | ins.filter | ins.speed | ins.vibDelay) || ins.name)); }
  // gtable.c gettablelen() (line 760): the last row with left|right non-zero, plus 1.
  function tableLen(tables, t) {
    const L = tables[t].left, R = tables[t].right;
    for (let i = TABLE_LEN - 1; i >= 0; i--) if (L[i] | R[i]) return i + 1;
    return 0;
  }
  // Port of gtable.c exectable() (lines 1008-1045). ptr is 1-based; rows are 0-based indices.
  // error 'jump': the pointer itself is on an FF row (gplay.c:369-395 stops the song there).
  // error 'overflow': the program runs past row FF without a jump.
  function walkTable(tables, t, ptr) {
    const rows = [];
    if (!ptr) return { rows, error: null };
    const L = tables[t].left, R = tables[t].right;
    if (t !== 3 && ptr <= TABLE_LEN && L[ptr - 1] === 0xff) return { rows, error: 'jump' };
    const seen = new Set();
    let p = ptr;
    for (;;) {
      if (!p) break;
      if (t !== 3 && p > TABLE_LEN) return { rows, error: 'overflow' };
      if (seen.has(p)) break;
      seen.add(p);
      rows.push(p - 1);
      if (t === 3) break;
      p = L[p - 1] === 0xff ? R[p - 1] : p + 1;
    }
    return { rows, error: null };
  }
  function instrumentWarnings(song, slot, tempo) {
    const ins = song.instruments[slot], out = [];
    for (let t = 0; t < 3; t++) {
      const ptr = ins[TABLES[t]] | 0;
      if (!ptr) continue;
      const w = walkTable(song.tables, t, ptr);
      if (w.error === 'jump') out.push({ key: 'sd_ins_warn_jump', table: t });
      else if (w.error === 'overflow') out.push({ key: 'sd_ins_warn_overflow', table: t });
    }
    if (gateTooHigh(ins.gateTimer, tempo)) out.push({ key: 'sd_ins_warn_gate', gate: hex2(ins.gateTimer & 0x3f), tempo: hex2(tempo & 0x7f) });
    return out;
  }

  // ---- .ins files -----------------------------------------------------------------------------------
  // GoatTracker loadinstrument() (gsong.c:848-1228) runs as the model op importInstrument (plan 0 3e).
  async function loadIns(v, slot) {
    if (!v.editor() || v.readonly() || v.blocked()) return false;
    let list;
    try { list = await v.files.pickOpen({ multiple: false, extensions: ['ins'], filterLabel: v.tr('sd_ins_filter_label') }); }
    catch (_) { v.notice(v.tr('sd_ins_err_open')); return false; }
    const f = list && list[0];
    if (!f) return false;
    const file = baseName(f.name);
    const bytes = ArrayBuffer.isView(f.bytes) ? f.bytes : new Uint8Array(f.bytes || 0);
    try { v.model.parseInstrument(bytes); }
    catch (err) { v.notice(FORMAT_CODES.has(err && err.code) ? v.fmt('sd_ins_err_format', { file }) : v.fmt('sd_ins_err_load', { file })); return false; }
    let ok = false;
    try { ok = v.apply({ type: 'importInstrument', slot, bytes }); }
    catch (_err) { v.notice(v.fmt('sd_ins_err_load', { file })); return false; }
    // A false return was already reported by the panel (plan 2b apply → report, e.g. sd_err_table_full).
    if (ok) v.notice(v.fmt('sd_ins_loaded', { file, n: hex2(slot) }));
    return !!ok;
  }
  // GoatTracker saveinstrument() (gsong.c:127-175) is the model's serializeInstrument (GTI5).
  async function saveIns(v, slot) {
    const ed = v.editor();
    if (!ed) return false;
    const ins = ed.song.instruments[slot];
    const base = String(ins.name || '').replace(/[^\w.-]+/g, '_').replace(/^_+|_+$/g, '') || 'instrument-' + hex2(slot);
    let bytes;
    try { bytes = v.model.serializeInstrument(ed.song, slot); } catch (_) { v.notice(v.tr('sd_ins_err_save')); return false; }
    try {
      const target = await v.files.pickSave({ defaultName: base + '.ins', extension: 'ins' });
      if (!target) return false;
      await v.files.write(target, bytes);
      v.notice(v.fmt('sd_ins_saved', { file: baseName(target) }));
      return true;
    } catch (_) {
      v.notice(v.tr('sd_ins_err_save'));
      return false;
    }
  }

  // ---- instrument list and inspector (spec 5.5) -----------------------------------------------------
  function createSide(v, side, hub) {
    if (!side || typeof document === 'undefined') return null;
    const { tr, esc, fmt } = v;
    const offs = [];
    const keep = (off) => { if (typeof off === 'function') offs.push(off); };
    const life = new AbortController();
    const ls = { signal: life.signal };
    let listSig = '', warnHtml = '', testing = false, disposed = false, ro = null;

    function template() {
      let list = '';
      for (let n = 1; n <= 63; n++) {
        list += '<li><button type="button" class="ss-sd-ins-item" data-sd-instr="' + n + '" aria-pressed="false">'
          + '<span class="ss-sd-ins-num">' + hex2(n) + '</span><span class="ss-sd-ins-name"></span></button></li>';
      }
      const hexField = (name) => '<div class="ss-sd-ins-f"><span>' + esc(tr(FIELD_KEYS[name])) + '</span>'
        + '<input type="text" class="ss-sd-hex" maxlength="3" spellcheck="false" autocomplete="off" aria-label="' + esc(tr(FIELD_KEYS[name]))
        + '" title="' + esc(tr('sd_ins_hex_hint')) + '" data-sd-ins-field="' + name + '">'
        + (TABLES.indexOf(name) >= 0
          ? '<button type="button" class="ss-sd-ins-goto" data-sd-ins-goto="' + name + '" title="' + esc(tr('sd_ins_goto')) + '" aria-label="' + esc(tr('sd_ins_goto')) + '">' + GOTO_GLYPH + '</button>'
          : '<span></span>')
        + '</div>';
      return '<div class="ss-sd-ins-head"><strong>' + esc(tr('sd_ins_title')) + '</strong>'
        + '<button type="button" class="ss-sd-ins-btn" data-sd-action="ins-load">' + esc(tr('sd_ins_load')) + '</button>'
        + '<button type="button" class="ss-sd-ins-btn" data-sd-action="ins-save">' + esc(tr('sd_ins_save')) + '</button></div>'
        + '<ol class="ss-sd-ins-list" aria-label="' + esc(tr('sd_ins_list')) + '">' + list + '</ol>'
        + '<div class="ss-sd-ins-form" data-sd-ins-form>'
        + '<p class="ss-sd-ins-empty" data-sd-ins-empty hidden>' + esc(tr('sd_ins_none')) + '</p>'
        + '<div class="ss-sd-ins-title"><strong data-sd-ins-title></strong>'
        + '<button type="button" class="ss-sd-ins-btn" data-sd-ins-test>' + esc(tr('sd_ins_test')) + '</button></div>'
        + '<div class="ss-sd-ins-f is-name"><span>' + esc(tr('sd_ins_name')) + '</span>'
        + '<input type="text" maxlength="15" spellcheck="false" autocomplete="off" aria-label="' + esc(tr('sd_ins_name')) + '" data-sd-ins-field="name"></div>'
        + '<div class="ss-sd-ins-grid">' + FIELDS.map(hexField).join('') + '</div>'
        + '<div class="ss-sd-ins-flags">'
        + '<label><input type="checkbox" data-sd-ins-flag="hr"> ' + esc(tr('sd_ins_no_hr')) + '</label>'
        + '<label><input type="checkbox" data-sd-ins-flag="gate"> ' + esc(tr('sd_ins_no_gateoff')) + '</label></div>'
        + '<p class="ss-sd-ins-note" data-sd-ins-fw></p>'
        + '<canvas class="ss-sd-adsr" data-sd-adsr role="img" aria-label="' + esc(tr('sd_ins_adsr')) + '"></canvas>'
        + '<p class="ss-sd-ins-note" data-sd-adsr-times></p>'
        + '<ul class="ss-sd-ins-warn" data-sd-ins-warn></ul>'
        + '</div>';
    }

    const box = document.createElement('div');
    box.className = 'ss-sd-ins';
    box.setAttribute('data-sd-ins', '');
    box.innerHTML = template();
    side.appendChild(box);
    const q = (sel) => box.querySelector(sel);
    const field = (name) => q('[data-sd-ins-field="' + name + '"]');
    const items = Array.from(box.querySelectorAll('[data-sd-instr]'));
    const adsr = q('[data-sd-adsr]'), testBtn = q('[data-sd-ins-test]');
    const song = () => { const ed = v.editor(); return ed ? ed.song : null; };
    const slot = () => curSlot(v);
    const current = () => { const s = song(); return s ? s.instruments[slot()] : null; };
    const canEdit = () => !!song() && !v.readonly() && !v.blocked();

    function refresh() {
      if (disposed) return;
      const s = song(), n = slot();
      const sig = (s ? s.instruments.map((ins, i) => (i ? (isUsed(ins) ? '1' : '0') + ins.name : '')).join('|') : 'none') + '#' + n;
      if (sig !== listSig) {
        listSig = sig;
        items.forEach((b, i) => {
          const ins = s ? s.instruments[i + 1] : null;
          b.querySelector('.ss-sd-ins-name').textContent = ins ? ins.name : '';
          b.classList.toggle('is-empty', !isUsed(ins));
          b.setAttribute('aria-pressed', String(i + 1 === n));
          b.disabled = !s;
        });
      }
      paintForm(s, n);
    }
    function paintForm(s, n) {
      const ins = s ? s.instruments[n] : null, editable = canEdit();
      const tempo = s ? v.model.startTempo(s, Number(v.selection.get().subtune) | 0) : 6;
      q('[data-sd-ins-empty]').hidden = !!s;
      q('[data-sd-ins-title]').textContent = fmt('sd_ins_slot', { n: hex2(n) });
      for (const f of FIELDS) {
        const el = field(f), text = ins ? hex2(ins[f]) : '';
        el.disabled = !editable;
        if (el !== document.activeElement && el.value !== text) el.value = text;
      }
      const nameEl = field('name'), name = ins ? ins.name : '';
      nameEl.disabled = !editable;
      if (nameEl !== document.activeElement && nameEl.value !== name) nameEl.value = name;
      const gt = ins ? ins.gateTimer : 0, hr = q('[data-sd-ins-flag="hr"]'), gate = q('[data-sd-ins-flag="gate"]');
      hr.checked = !!(gt & 0x80);
      gate.checked = !!(gt & 0x40);
      hr.disabled = !editable;
      gate.disabled = !editable;
      for (const b of box.querySelectorAll('[data-sd-ins-goto]')) b.disabled = !s;
      testBtn.disabled = !s || v.blocked();
      q('[data-sd-action="ins-load"]').disabled = !editable;
      q('[data-sd-action="ins-save"]').disabled = !s;
      q('[data-sd-ins-fw]').textContent = ins ? fwText(ins.firstWave, tr, fmt) : '';
      const t = ins ? adsrTimes(ins.ad, ins.sr) : null;
      q('[data-sd-adsr-times]').textContent = t
        ? fmt('sd_ins_adsr_times', { a: formatTime(t.attack, fmt), d: formatTime(t.decay, fmt), s: t.sustain, r: formatTime(t.release, fmt) }) : '';
      const warns = s && ins ? instrumentWarnings(s, n, tempo) : [];
      const html = warns.map((w) => '<li>' + esc(w.key === 'sd_ins_warn_gate'
        ? fmt(w.key, { gate: w.gate, tempo: w.tempo })
        : fmt(w.key, { table: tr(TABLE_KEYS[w.table]) })) + '</li>').join('');
      if (html !== warnHtml) { warnHtml = html; q('[data-sd-ins-warn]').innerHTML = html; }
      drawAdsr(ins);
    }
    function drawAdsr(ins) {
      const w = Math.max(1, adsr.clientWidth), h = Math.max(1, adsr.clientHeight), dpr = root.devicePixelRatio || 1;
      if (adsr.width !== Math.round(w * dpr) || adsr.height !== Math.round(h * dpr)) { adsr.width = Math.round(w * dpr); adsr.height = Math.round(h * dpr); }
      const g = adsr.getContext('2d');
      if (!g) return;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      g.clearRect(0, 0, w, h);
      if (!ins) return;
      const pts = adsrPoints(ins.ad, ins.sr), total = Math.max(1, pts[pts.length - 1][0]);
      const color = root.getComputedStyle(adsr).color || '#86f3df';
      const pad = 4, x = (ms) => pad + (ms / total) * (w - 2 * pad), y = (lv) => h - pad - lv * (h - 2 * pad);
      g.strokeStyle = color;
      g.lineWidth = 1.5;
      g.beginPath();
      pts.forEach((p, i) => { if (i) g.lineTo(x(p[0]), y(p[1])); else g.moveTo(x(p[0]), y(p[1])); });
      g.stroke();
      g.lineTo(x(total), y(0));
      g.lineTo(x(0), y(0));
      g.globalAlpha = 0.15;
      g.fillStyle = color;
      g.fill();
      g.globalAlpha = 0.5;
      g.fillRect(Math.round(x(pts[3][0])), pad, 1, h - 2 * pad);   // gate off
      g.globalAlpha = 1;
    }

    function applyFields(fields) {
      let ok = false;
      try { ok = v.apply(Object.assign({ type: 'instrument', slot: slot() }, fields)); }
      catch (_) { v.notice(tr('sd_ins_err_edit')); }
      refresh();
      if (ok && hub.tablesChanged) hub.tablesChanged();
      return ok;
    }
    function onChange(e) {
      const el = e.target, s = song();
      if (!s || !el || !el.dataset) return;
      const ins = s.instruments[slot()];
      if (el.dataset.sdInsFlag) {
        if (!canEdit()) { refresh(); return; }
        const gt = (ins.gateTimer & 0x3f) | (q('[data-sd-ins-flag="hr"]').checked ? 0x80 : 0) | (q('[data-sd-ins-flag="gate"]').checked ? 0x40 : 0);
        applyFields({ gateTimer: fixGateTimer(gt) });
        return;
      }
      const f = el.dataset.sdInsField;
      if (!f) return;
      if (!canEdit()) { refresh(); return; }
      if (f === 'name') {
        const name = latinName(el.value);
        el.value = name;
        if (name !== ins.name) applyFields({ name });
        return;
      }
      const val = parseHex(el.value);
      if (val === null) { v.notice(tr('sd_ins_hex_hint')); el.value = hex2(ins[f]); return; }
      const next = f === 'gateTimer' ? fixGateTimer(val) : val;
      el.value = hex2(next);
      if (next !== ins[f]) applyFields({ [f]: next });
    }
    // ginstr.c:139-167: Enter on a pointer goes to its table row. A zero pointer goes to the first free row,
    // and Shift also sets the pointer to that row.
    function gotoTable(t, shift) {
      const s = song();
      if (!s || t < 0) return;
      const ptr = s.instruments[slot()][TABLES[t]] | 0;
      let index;
      if (ptr) index = ptr - 1;
      else {
        index = Math.min(tableLen(s.tables, t), TABLE_LEN - 1);
        if (shift && canEdit()) applyFields({ [TABLES[t]]: index + 1 });
      }
      v.selection.set({ table: t, tableIndex: index });
      const btn = v.root ? v.root.querySelector('[data-sd-tab-btn="tables"]') : null;
      if (btn && btn.getAttribute('aria-selected') !== 'true') btn.click();
      if (hub.revealTable) hub.revealTable(true);
    }
    function onClick(e) {
      const item = e.target.closest('[data-sd-instr]');
      if (item) { if (!item.disabled) v.selection.set({ instrument: Number(item.dataset.sdInstr) }); return; }
      const go = e.target.closest('[data-sd-ins-goto]');
      if (go) { if (!go.disabled) gotoTable(TABLES.indexOf(go.dataset.sdInsGoto), e.shiftKey); return; }
      const act = e.target.closest('[data-sd-action]');
      if (!act || act.disabled) return;
      if (act.dataset.sdAction === 'ins-load') {
        loadIns(v, slot()).then((ok) => { if (ok) { refresh(); if (hub.tablesChanged) hub.tablesChanged(); } }).catch((err) => console.error(err));
      } else if (act.dataset.sdAction === 'ins-save') {
        saveIns(v, slot()).catch((err) => console.error(err));
      }
    }
    // Test note: held while the button is pressed; it plays on the voice last used in the pattern
    // editor (readme 2.3.4), with the editor engine (owner 'editor', plan 0 3g).
    async function startTest() {
      if (!song() || testing || v.blocked()) return;
      testing = true;
      testBtn.classList.add('is-on');
      try {
        v.beforePlay();
        const live = v.live('editor') || await v.ensureLive('goat', { owner: 'editor' });
        if (!testing || disposed) return;
        live.noteOn(TEST_KEY, (Number(v.selection.get().voice) | 0) % 3, TEST_NOTE, slot());
      } catch (_) {
        testing = false;
        testBtn.classList.remove('is-on');
        v.notice(tr('sd_ins_test_failed'));
      }
    }
    function stopTest() {
      if (!testing) return;
      testing = false;
      testBtn.classList.remove('is-on');
      try { const live = v.live('editor'); if (live) live.noteOff(TEST_KEY); } catch (_) { /* engine gone */ }
    }
    function dispose() {
      if (disposed) return;
      stopTest();
      disposed = true;
      life.abort();
      for (const off of offs.splice(0)) { try { off(); } catch (_) { /* already removed */ } }
      if (ro) ro.disconnect();
      if (hub.instrumentsChanged === refresh) hub.instrumentsChanged = null;
      box.remove();
    }

    box.addEventListener('click', onClick, ls);
    box.addEventListener('change', onChange, ls);
    testBtn.addEventListener('pointerdown', (e) => { if (e.button === 0) startTest(); }, ls);
    for (const ev of ['pointerup', 'pointerleave', 'pointercancel', 'blur']) testBtn.addEventListener(ev, stopTest, ls);
    testBtn.addEventListener('keydown', (e) => {
      if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); e.stopPropagation(); startTest(); }
    }, ls);
    testBtn.addEventListener('keyup', (e) => {
      if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); stopTest(); }
    }, ls);
    if (typeof ResizeObserver === 'function') {
      ro = new ResizeObserver(() => drawAdsr(current()));
      ro.observe(adsr);
    }
    keep(v.selection.on((sel, changed) => { if (changedHas(changed, 'instrument') || changedHas(changed, 'subtune')) refresh(); }));
    keep(v.on('song', () => refresh()));
    keep(v.on('view', () => stopTest()));
    hub.instrumentsChanged = refresh;
    refresh();
    return { dispose };
  }

  // ---- create ----
  function create(v, side) {
    const hub = {};
    const parts = [createSide(v, side, hub)];
    let disposed = false;
    function dispose() {
      if (disposed) return;
      disposed = true;
      for (const p of parts) {
        if (!p) continue;
        try { p.dispose(); } catch (err) { console.error(err); }
      }
    }
    if (v.signal) v.signal.addEventListener('abort', dispose, { once: true });
    return { dispose };
  }

  const helpers = { parseHex, latinName, waveLabel, fwText, adsrTimes, adsrPoints, formatTime, gateTooHigh, fixGateTimer, isUsed, tableLen, walkTable, instrumentWarnings, loadIns, saveIns };
  root.SynthStudioSidInstruments = { create, helpers };
})(typeof window !== 'undefined' ? window : globalThis);
```

- [ ] **Step 4: Run it and see it pass**

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs`
Expected: exit code 0, `sid p3: instruments, tables, registers ok`, and the final `synth-studio-sid: all checks passed`.

- [ ] **Step 5: GitNexus + commit**

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add scripts/test-synth-studio-sid.mjs ui/js/desktop/apps/synth-studio-sid-instruments.js; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .`
Expected: changes only in these two files; `partial` and `truncated` are false.

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff -- scripts/test-synth-studio-sid.mjs && git commit -m "feat(sid): instrument list, inspector and .ins files" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- scripts/test-synth-studio-sid.mjs ui/js/desktop/apps/synth-studio-sid-instruments.js`
Expected: one commit, `2 files changed`.

---

### Task 3: Tables tab and command reference tab

**Files:**
- Modify: `ui/js/desktop/apps/synth-studio-sid-instruments.js`:
  - insert a block above the line `  // ---- create ----`;
  - replace the `const parts = …` line in `create`;
  - replace the `const helpers = …` line.
- Modify: `scripts/test-synth-studio-sid.mjs`: add `p3Tables` above `async function p3Instruments(`, and one line inside it.
- Test: `scripts/test-synth-studio-sid.mjs`

- [ ] **Step 1: Write the failing test**

Preconditions:

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --quiet -- scripts/test-synth-studio-sid.mjs; $LASTEXITCODE`
Expected: `0`.

Impact before editing `p3Instruments`: run `node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "p3Instruments" --direction upstream --repo .` from the repo root. Expected: `UNKNOWN` or the single caller `main`. Confirm it as in Task 2. Risk is LOW.

Insert this function directly above the line `async function p3Instruments() {`:

```js
async function p3Tables(sb) {
  const assert = (await import('node:assert/strict')).default;
  const I = sb.SynthStudioSidInstruments, M = sb.SynthStudioSidModel, H = I.helpers;
  assert.equal(typeof H.describeRow, 'function', 'describeRow helper');
  const DOT = ' ' + String.fromCodePoint(0xb7) + ' ';
  const tr = (k) => k, fmt = (k, vars) => k + (vars ? JSON.stringify(vars) : '');
  const ctx = { tr, fmt, noteName: M.noteName };
  const song = M.emptySong(), T = song.tables;
  T[0].left.set([0x41, 0x00, 0x05, 0xff, 0x00, 0xff, 0xff, 0x81, 0xe1, 0xf6, 0xf8, 0xff]);
  T[0].right.set([0x00, 0x04, 0x80, 0x02, 0x7f, 0x09, 0x04, 0xbc, 0x00, 0x2a, 0x01, 0x00]);
  T[1].left.set([0x88, 0x20, 0x40, 0x00, 0xff]);
  T[1].right.set([0x00, 0x40, 0xe0, 0x00, 0x02]);
  T[2].left.set([0x90, 0x00, 0xa0, 0x7f, 0x80]);
  T[2].right.set([0xf1, 0x40, 0x87, 0xff, 0x00]);
  T[3].left.set([0x83, 0x03, 0x00]);
  T[3].right.set([0x04, 0x40, 0x00]);
  const d = (t, i) => H.describeRow(t, i, T, ctx);
  const chk = (r, text, flag, target, warn) => {
    assert.equal(r.text, text);
    assert.equal(r.flag, flag);
    assert.equal(r.target, target);
    assert.equal(r.warn, warn);
  };
  // Wave table (readme 3.4.1; gplay.c:516-727).
  assert.equal(d(0, 0).text, 'sd_tbl_w_wave{"bits":"$41 sd_reg_pulse+sd_reg_gate"}' + DOT + 'sd_tbl_n_rel{"n":"+0"}');
  assert.equal(d(0, 1).text, 'sd_tbl_w_keep' + DOT + 'sd_tbl_n_rel{"n":"+4"}');
  assert.equal(d(0, 2).text, 'sd_tbl_w_delay{"n":5}' + DOT + 'sd_tbl_n_keep');
  chk(d(0, 3), 'sd_tbl_loop{"pos":"02"}', 'loop', 1, false);
  assert.equal(d(0, 4).text, 'sd_tbl_w_keep' + DOT + 'sd_tbl_n_rel{"n":"-1"}');
  chk(d(0, 5), 'sd_tbl_jump{"pos":"09"}', 'jump', 8, false);
  chk(d(0, 6), 'sd_tbl_loop{"pos":"04"}' + DOT + 'sd_tbl_warn_jumpjump', 'loop', 3, true);
  assert.equal(d(0, 7).text, 'sd_tbl_w_wave{"bits":"$81 sd_reg_noise+sd_reg_gate"}' + DOT + 'sd_tbl_n_abs{"note":"C-5"}');
  assert.equal(d(0, 8).text, 'sd_tbl_w_silent{"bits":"$01 sd_reg_gate"}' + DOT + 'sd_tbl_n_rel{"n":"+0"}');
  chk(d(0, 9), 'sd_tbl_w_cmd{"cmd":"6","param":"2A"}', '', -1, false);
  chk(d(0, 10), 'sd_tbl_w_badcmd{"cmd":"8"}', '', -1, true);
  chk(d(0, 11), 'sd_tbl_stop', 'stop', -1, false);
  // Pulse table (readme 3.4.2; gplay.c:851-904).
  assert.equal(d(1, 0).text, 'sd_tbl_p_set{"value":"$800"}');
  assert.equal(d(1, 1).text, 'sd_tbl_p_mod{"time":32,"speed":"+64"}');
  assert.equal(d(1, 2).text, 'sd_tbl_p_mod{"time":64,"speed":"-32"}');
  chk(d(1, 3), 'sd_tbl_p_halt', '', -1, true);
  chk(d(1, 4), 'sd_tbl_loop{"pos":"02"}', 'loop', 1, false);
  // Filter table (readme 3.4.3; gplay.c:253-302).
  assert.equal(d(2, 0).text, 'sd_tbl_f_set{"mode":"sd_reg_lp","res":"F","voices":"1"}');
  assert.equal(d(2, 1).text, 'sd_tbl_f_cutoff{"value":"$40"}');
  assert.equal(d(2, 2).text, 'sd_tbl_f_set{"mode":"sd_reg_bp","res":"8","voices":"1+2+3"}');
  assert.equal(d(2, 3).text, 'sd_tbl_f_mod{"time":127,"speed":"-1"}');
  assert.equal(d(2, 4).text, 'sd_tbl_f_set{"mode":"sd_tbl_f_nomode","res":"0","voices":"-"}');
  // Speed table (readme 3.4.4): no jumps; bit $80 = note-independent.
  assert.equal(d(3, 0).text, 'sd_tbl_s_ni{"vspeed":"03","shift":4}');
  assert.equal(d(3, 1).text, 'sd_tbl_s_desc{"vspeed":"03","vdepth":"40","porta":"$0340","fa":"03","fb":"40"}');
  assert.equal(d(3, 2).text, 'sd_tbl_s_empty');
  // Nibble entry and cursor moves (gtable.c:99-147 and 510-537; PGUPDNREPEAT 8 in goattrk2.h:43).
  assert.equal(JSON.stringify(H.nibbleEdit(0x41, 0x00, 0, 2)), '{"left":33,"right":0}');
  assert.equal(JSON.stringify(H.nibbleEdit(0x41, 0x00, 3, 12)), '{"left":65,"right":12}');
  const mv = (cur, key) => JSON.stringify(H.moveCursor(cur, key));
  assert.equal(mv({ table: 0, index: 5, col: 3 }, 'ArrowRight'), '{"table":1,"index":5,"col":0}');
  assert.equal(mv({ table: 0, index: 5, col: 0 }, 'ArrowLeft'), '{"table":3,"index":5,"col":3}');
  assert.equal(mv({ table: 2, index: 3, col: 1 }, 'PageUp'), '{"table":2,"index":0,"col":1}');
  assert.equal(mv({ table: 2, index: 9, col: 1 }, 'PageDown'), '{"table":2,"index":17,"col":1}');
  assert.equal(mv({ table: 2, index: 250, col: 1 }, 'PageDown'), '{"table":2,"index":254,"col":1}');
  assert.equal(mv({ table: 1, index: 40, col: 2 }, 'Home'), '{"table":1,"index":0,"col":2}');
  assert.equal(mv({ table: 1, index: 40, col: 2 }, 'End'), '{"table":1,"index":254,"col":2}');
  assert.equal(JSON.stringify(H.advance({ table: 2, index: 7, col: 3 })), '{"table":2,"index":8,"col":0}');
  assert.equal(JSON.stringify(H.advance({ table: 2, index: 7, col: 1 })), '{"table":2,"index":7,"col":2}');
  // Playback markers from the goat snapshot: positions are 1-based, 0 means inactive (plan 0 3a).
  const marks = H.playMarks({ filterPos: 3, voices: [{ wavePos: 1, pulsePos: 0 }, { wavePos: 1, pulsePos: 2 }, { wavePos: 5, pulsePos: 0 }] });
  assert.equal(JSON.stringify(marks.map((m) => Array.from(m))), '[[[0,"12"],[4,"3"]],[[1,"2"]],[[2,"F"]]]');
  assert.equal(JSON.stringify(H.playMarks(null).map((m) => m.size)), '[0,0,0]');
  // create(v, null) registers the tables (10) and commands (30) tabs; the reference lists 0XY..FXY.
  const tabs = [];
  const ac = new AbortController();
  const v = {
    tr, fmt, esc: (s) => String(s), signal: ac.signal, model: M, editor: () => ({ song }), readonly: () => false, blocked: () => false,
    notice() {}, apply: () => true, drawer: { addTab: (t) => tabs.push(t) }, on: () => () => {},
    selection: { get: () => ({ instrument: 1, table: 0, tableIndex: 0, voice: 0, subtune: 0 }), set() {}, on: () => () => {} }
  };
  const inst = I.create(v, null);
  assert.equal(JSON.stringify(tabs.map((t) => [t.id, t.order])), '[["tables",10],["commands",30]]');
  const box = { innerHTML: '' };
  tabs[1].render(box);
  assert.equal((box.innerHTML.match(/<dt>/g) || []).length, 16);
  assert.ok(box.innerHTML.includes('<code>FXY</code>') && box.innerHTML.includes('sd_cmd_f') && box.innerHTML.includes('sd_cmd_wave_note'));
  inst.dispose();
  ac.abort();
}

```

Inside `p3Instruments`, add this line directly below `  await p3InstrumentsSide(sb);`:

```js
  await p3Tables(sb);
```

- [ ] **Step 2: Run it and see it fail**

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs`
Expected: exit code 1 with `AssertionError [ERR_ASSERTION]: describeRow helper`.

- [ ] **Step 3: Implement**

Impact before editing `create` in `synth-studio-sid-instruments.js`:

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "create" --direction upstream --repo .`
Expected: an ambiguous list or `UNKNOWN`, because many modules name a function `create`. Confirm this one with `Select-String -Path ui\js\desktop\apps\*.js -Pattern 'SynthStudioSidInstruments\.create'`. Expected: hits only in `synth-studio-sid.js`, which is plan 2b's guarded call. Risk is LOW: the signature is unchanged, and two more parts are created.

1. Insert this block directly above the line `  // ---- create ----`:

```js
  // ---- tables tab (spec 5.6) and command reference tab (spec 5.9) -----------------------------------
  const NAV_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', 'Home', 'End']);
  const FLAG_GLYPH = { loop: String.fromCodePoint(0x21ba), jump: String.fromCodePoint(0x2192), stop: String.fromCodePoint(0x25a0) };
  const PAGE_ROWS = 8;            // PGUPDNREPEAT (goattrk2.h:43)
  const DOT = ' ' + String.fromCodePoint(0xb7) + ' ';
  const TABLE_OPS = [['insert', 'sd_tbl_insert'], ['delete', 'sd_tbl_delete'], ['clear', 'sd_tbl_clear']];
  const COMMAND_KEYS = ['sd_cmd_0', 'sd_cmd_1', 'sd_cmd_2', 'sd_cmd_3', 'sd_cmd_4', 'sd_cmd_5', 'sd_cmd_6', 'sd_cmd_7',
    'sd_cmd_8', 'sd_cmd_9', 'sd_cmd_a', 'sd_cmd_b', 'sd_cmd_c', 'sd_cmd_d', 'sd_cmd_e', 'sd_cmd_f'];
  const plus = (n) => (n >= 0 ? '+' : '') + n;
  const sbyte = (b) => (b < 0x80 ? b : b - 0x100);

  // FF rows (wave, pulse, filter): right = 1-based target, 00 = stop. A target at or before the row is a loop.
  // readme 3.4: never jump onto another FF row.
  function jumpRow(t, index, right, tables, ctx) {
    if (!right) return { text: ctx.tr('sd_tbl_stop'), flag: 'stop', target: -1, warn: false };
    const loop = right <= index + 1, warn = tables[t].left[right - 1] === 0xff;
    let text = ctx.fmt(loop ? 'sd_tbl_loop' : 'sd_tbl_jump', { pos: hex2(right) });
    if (warn) text += DOT + ctx.tr('sd_tbl_warn_jumpjump');
    return { text, flag: loop ? 'loop' : 'jump', target: right - 1, warn };
  }
  // Wave table right side (readme 3.4.1; gplay.c:717-726): 00-5F up, 60-7F down (added and masked with
  // 0x7F), 80 keeps the pitch, 81-DF are absolute notes C#0-B-7.
  function notePart(right, ctx) {
    if (right === 0x80) return ctx.tr('sd_tbl_n_keep');
    if (right < 0x80) return ctx.fmt('sd_tbl_n_rel', { n: plus(right < 0x60 ? right : right - 0x80) });
    return ctx.fmt('sd_tbl_n_abs', { note: ctx.noteName(0x60 + (right & 0x7f)) });
  }
  // One line per row: {text, flag: ''|'jump'|'loop'|'stop', target: row index or -1, warn}.
  function describeRow(t, index, tables, ctx) {
    const left = tables[t].left[index], right = tables[t].right[index];
    const row = (text, warn) => ({ text, flag: '', target: -1, warn: !!warn });
    if (t !== 3 && left === 0xff) return jumpRow(t, index, right, tables, ctx);
    if (t === 0) {
      // Wave table: readme 3.4.1; gplay.c:516-727.
      if (left >= 0xf0) {
        const cmd = (left & 0x0f).toString(16).toUpperCase();
        if (left === 0xf0 || left === 0xf8 || left === 0xfe) return row(ctx.fmt('sd_tbl_w_badcmd', { cmd }), true);   // gplay.c:534-538
        return row(ctx.fmt('sd_tbl_w_cmd', { cmd, param: hex2(right) }));   // a command row changes no note (gplay.c:714-715)
      }
      let first;
      if (left === 0) first = ctx.tr('sd_tbl_w_keep');
      else if (left < 0x10) first = ctx.fmt('sd_tbl_w_delay', { n: left });
      else if (left < 0xe0) first = ctx.fmt('sd_tbl_w_wave', { bits: waveLabel(left, ctx.tr) });
      else first = ctx.fmt('sd_tbl_w_silent', { bits: waveLabel(left & 0x0f, ctx.tr) });
      return row(first + DOT + notePart(right, ctx));
    }
    if (t === 1) {
      // Pulse table: readme 3.4.2; gplay.c:851-904. A left side of 00 never advances.
      if (left >= 0x80) return row(ctx.fmt('sd_tbl_p_set', { value: '$' + (((left & 0x0f) << 8) | right).toString(16).toUpperCase().padStart(3, '0') }));
      if (left === 0) return row(ctx.tr('sd_tbl_p_halt'), true);
      return row(ctx.fmt('sd_tbl_p_mod', { time: left, speed: plus(sbyte(right)) }));
    }
    if (t === 2) {
      // Filter table: readme 3.4.3; gplay.c:253-302 (type = left & 0x70, control = right).
      if (left >= 0x80) {
        const modes = [[0x10, 'sd_reg_lp'], [0x20, 'sd_reg_bp'], [0x40, 'sd_reg_hp']].filter((m) => left & m[0]).map((m) => ctx.tr(m[1]));
        const voices = ['1', '2', '3', ctx.tr('sd_reg_ext')].filter((_, i) => right & (1 << i));
        return row(ctx.fmt('sd_tbl_f_set', {
          mode: modes.length ? modes.join('+') : ctx.tr('sd_tbl_f_nomode'),
          res: (right >> 4).toString(16).toUpperCase(),
          voices: voices.length ? voices.join('+') : '-'
        }));
      }
      if (left === 0) return row(ctx.fmt('sd_tbl_f_cutoff', { value: '$' + hex2(right) }));
      return row(ctx.fmt('sd_tbl_f_mod', { time: left, speed: plus(sbyte(right)) }));
    }
    // Speed table: readme 3.4.4. It is shared by vibrato, portamento and funktempo.
    if (!left && !right) return row(ctx.tr('sd_tbl_s_empty'));
    if (left & 0x80) return row(ctx.fmt('sd_tbl_s_ni', { vspeed: hex2(left & 0x7f), shift: right }));
    return row(ctx.fmt('sd_tbl_s_desc', { vspeed: hex2(left), vdepth: hex2(right), porta: '$' + hex2(left) + hex2(right), fa: hex2(left), fb: hex2(right) }));
  }
  // gtable.c:510-530: columns 0-3 are left high, left low, right high and right low nibble.
  function nibbleEdit(left, right, col, digit) {
    const d = digit & 15;
    if (col === 0) left = (left & 0x0f) | (d << 4);
    else if (col === 1) left = (left & 0xf0) | d;
    else if (col === 2) right = (right & 0x0f) | (d << 4);
    else right = (right & 0xf0) | d;
    return { left, right };
  }
  // gtable.c:99-147: left and right move by nibble and wrap into the neighbouring table; the other keys move rows.
  function moveCursor(cur, key) {
    let table = cur.table, index = cur.index, col = cur.col;
    if (key === 'ArrowRight') { col++; if (col > 3) { col = 0; table = (table + 1) % 4; } }
    else if (key === 'ArrowLeft') { col--; if (col < 0) { col = 3; table = (table + 3) % 4; } }
    else if (key === 'ArrowUp') index--;
    else if (key === 'ArrowDown') index++;
    else if (key === 'PageUp') index -= PAGE_ROWS;
    else if (key === 'PageDown') index += PAGE_ROWS;
    else if (key === 'Home') index = 0;
    else if (key === 'End') index = TABLE_LEN - 1;
    return { table, index: Math.max(0, Math.min(TABLE_LEN - 1, index)), col };
  }
  // gtable.c:531-537: after a nibble, the next column; after the fourth, the next row.
  function advance(cur) {
    return cur.col < 3 ? { table: cur.table, index: cur.index, col: cur.col + 1 }
      : { table: cur.table, index: Math.min(TABLE_LEN - 1, cur.index + 1), col: 0 };
  }
  // GoatState (plan 0 3a): per voice, wavePos and pulsePos; one filterPos. 1-based, 0 = inactive.
  // Result: [wave, pulse, filter] Maps of row index -> label ("12" = voices 1 and 2, "F" = filter).
  function playMarks(goat) {
    const out = [new Map(), new Map(), new Map()];
    if (!goat || !goat.voices) return out;
    const add = (m, pos, label) => { if (pos >= 1 && pos <= TABLE_LEN) m.set(pos - 1, (m.get(pos - 1) || '') + label); };
    goat.voices.forEach((vc, n) => {
      if (!vc) return;
      add(out[0], vc.wavePos | 0, String(n + 1));
      add(out[1], vc.pulsePos | 0, String(n + 1));
    });
    add(out[2], goat.filterPos | 0, 'F');
    return out;
  }
  function ensureVisible(scroller, row) {
    const top = row.offsetTop, bottom = top + row.offsetHeight;
    if (top < scroller.scrollTop) scroller.scrollTop = top;
    else if (bottom > scroller.scrollTop + scroller.clientHeight) scroller.scrollTop = bottom - scroller.clientHeight;
  }

  function createTables(v, hub) {
    const { tr, esc, fmt } = v;
    const offs = [];
    const keep = (off) => { if (typeof off === 'function') offs.push(off); };
    const rowsOf = [[], [], [], []], tableEls = [], usedEls = [], descEls = [];
    const last = [0, 1, 2, 3].map(() => ({ left: new Int16Array(TABLE_LEN), right: new Int16Array(TABLE_LEN) }));
    let box = null, life = null, shown = false, disposed = false, raf = 0, pendingGoat = null;
    let cur = { table: 0, index: 0, col: 0 }, cursorAt = null, targetAt = null;
    let instrRows = [new Set(), new Set(), new Set(), new Set()], instrStart = [-1, -1, -1, -1];
    let playMarked = [new Map(), new Map(), new Map()];
    const song = () => { const ed = v.editor(); return ed ? ed.song : null; };
    const canEdit = () => !!song() && !v.readonly() && !v.blocked();
    const ctx = () => ({ tr, fmt, noteName: (b) => v.model.noteName(b) });
    function fromSelection() {
      const s = v.selection.get(), t = Number(s.table) | 0, i = Number(s.tableIndex) | 0;
      return { table: t >= 0 && t <= 3 ? t : 0, index: i >= 0 && i < TABLE_LEN ? i : 0 };
    }

    function template() {
      const ops = TABLE_OPS.map((o) => '<button type="button" class="ss-sd-ins-btn" data-sd-tbl-op="' + o[0] + '">' + esc(tr(o[1])) + '</button>').join('');
      let cols = '';
      for (let t = 0; t < 4; t++) {
        let rows = '';
        for (let i = 0; i < TABLE_LEN; i++) {
          rows += '<div class="ss-sd-trow is-empty" data-sd-tline="' + i + '"><span class="ss-sd-tpos">' + hex2(i + 1) + '</span>'
            + '<span class="ss-sd-tcell" data-sd-trow="' + i + '" data-side="left">00</span>'
            + '<span class="ss-sd-tcell" data-sd-trow="' + i + '" data-side="right">00</span>'
            + '<span class="ss-sd-tflag"></span></div>';
        }
        cols += '<section class="ss-sd-tbl-col">'
          + '<header class="ss-sd-tbl-head"><strong>' + esc(tr(TABLE_KEYS[t])) + '</strong><span class="ss-sd-tbl-used" data-sd-tbl-used="' + t + '"></span></header>'
          + '<div class="ss-sd-tbl-rows" data-sd-table="' + t + '" tabindex="0" role="grid" aria-label="' + esc(tr(TABLE_KEYS[t])) + '">' + rows + '</div>'
          + '<p class="ss-sd-tbl-desc" data-sd-tbl-desc="' + t + '" aria-live="polite"></p></section>';
      }
      return '<div class="ss-sd-tbl"><div class="ss-sd-tbl-bar">' + ops + '<span class="ss-sd-tbl-help">' + esc(tr('sd_tbl_help')) + '</span></div>'
        + '<div class="ss-sd-tbl-grid">' + cols + '</div></div>';
    }
    function render(container) {
      if (life) life.abort();
      life = new AbortController();
      const rs = { signal: life.signal };
      box = container;
      box.innerHTML = template();
      for (let t = 0; t < 4; t++) {
        tableEls[t] = box.querySelector('[data-sd-table="' + t + '"]');
        rowsOf[t] = Array.from(tableEls[t].querySelectorAll('[data-sd-tline]'));
        usedEls[t] = box.querySelector('[data-sd-tbl-used="' + t + '"]');
        descEls[t] = box.querySelector('[data-sd-tbl-desc="' + t + '"]');
        last[t].left.fill(-1);
        last[t].right.fill(-1);
      }
      instrRows = [new Set(), new Set(), new Set(), new Set()];
      instrStart = [-1, -1, -1, -1];
      playMarked = [new Map(), new Map(), new Map()];
      cursorAt = null;
      targetAt = null;
      const sel = fromSelection();
      cur = { table: sel.table, index: sel.index, col: 0 };
      box.addEventListener('click', onClick, rs);
      box.addEventListener('keydown', onKey, rs);
      box.addEventListener('mouseover', onHover, rs);
      shown = true;
      refresh();
      paintCursor(true);
    }
    function refresh() {
      if (!box) return;
      const s = song();
      for (let t = 0; t < 4; t++) paintTable(t, s);
      paintInstr(s);
      paintCursor(false);
      for (const b of box.querySelectorAll('[data-sd-tbl-op]')) b.disabled = !canEdit();
    }
    function paintTable(t, s) {
      const L = s ? s.tables[t].left : null, R = s ? s.tables[t].right : null, lt = last[t], rows = rowsOf[t];
      for (let i = 0; i < TABLE_LEN; i++) {
        const l = L ? L[i] : 0, r = R ? R[i] : 0;
        if (lt.left[i] === l && lt.right[i] === r) continue;
        lt.left[i] = l;
        lt.right[i] = r;
        const row = rows[i], cells = row.children;
        cells[1].textContent = hex2(l);
        cells[2].textContent = hex2(r);
        const flag = t !== 3 && l === 0xff ? (r === 0 ? 'stop' : r <= i + 1 ? 'loop' : 'jump') : '';
        cells[3].textContent = flag ? FLAG_GLYPH[flag] : '';
        if (flag) row.dataset.flag = flag; else delete row.dataset.flag;
        row.classList.toggle('is-empty', !(l | r));
      }
      usedEls[t].textContent = fmt('sd_tbl_used', { n: s ? tableLen(s.tables, t) : 0 });
    }
    // Spec 5.6: highlight the rows the selected instrument's program reads (exectable walk).
    function paintInstr(s) {
      if (!box) return;
      const ins = s ? s.instruments[curSlot(v)] : null;
      for (let t = 0; t < 4; t++) {
        const ptr = ins ? ins[TABLES[t]] | 0 : 0;
        const list = !ptr ? [] : t === 3 ? [ptr - 1] : Array.from(walkTable(s.tables, t, ptr).rows);
        const next = new Set(list), start = ptr ? ptr - 1 : -1, rows = rowsOf[t];
        for (const i of instrRows[t]) if (!next.has(i)) rows[i].classList.remove('is-instr');
        for (const i of next) rows[i].classList.add('is-instr');
        if (instrStart[t] >= 0 && instrStart[t] !== start) rows[instrStart[t]].classList.remove('is-instr-start');
        if (start >= 0) rows[start].classList.add('is-instr-start');
        instrRows[t] = next;
        instrStart[t] = start;
      }
    }
    function paintCursor(reveal) {
      if (!box) return;
      if (cursorAt) {
        const old = rowsOf[cursorAt.t][cursorAt.i];
        old.classList.remove('is-cursor');
        old.children[1].textContent = hex2(last[cursorAt.t].left[cursorAt.i]);
        old.children[2].textContent = hex2(last[cursorAt.t].right[cursorAt.i]);
      }
      if (targetAt) rowsOf[targetAt.t][targetAt.i].classList.remove('is-target');
      targetAt = null;
      const t = cur.table, i = cur.index, row = rowsOf[t][i];
      row.classList.add('is-cursor');
      const cell = row.children[cur.col < 2 ? 1 : 2], text = cell.textContent;
      cell.innerHTML = cur.col & 1
        ? esc(text[0]) + '<b class="ss-sd-nib">' + esc(text[1]) + '</b>'
        : '<b class="ss-sd-nib">' + esc(text[0]) + '</b>' + esc(text[1]);
      cursorAt = { t, i };
      for (let k = 0; k < 4; k++) tableEls[k].classList.toggle('is-active', k === t);
      const s = song(), info = s ? describeRow(t, i, s.tables, ctx()) : null;
      if (info && info.target >= 0) {
        rowsOf[t][info.target].classList.add('is-target');
        targetAt = { t, i: info.target };
      }
      for (let k = 0; k < 4; k++) descEls[k].textContent = k === t && info ? hex2(i + 1) + ': ' + info.text : '';
      if (reveal) ensureVisible(tableEls[t], row);
    }
    // Spec 5.6: during playback each table shows the row each voice reads (the filter has one position).
    function paintPlay(goat) {
      if (!box) return;
      const marks = playMarks(goat);
      for (let t = 0; t < 3; t++) {
        const prev = playMarked[t], next = marks[t], rows = rowsOf[t];
        for (const i of prev.keys()) if (!next.has(i)) delete rows[i].dataset.play;
        for (const [i, label] of next) if (prev.get(i) !== label) rows[i].dataset.play = label;
        playMarked[t] = next;
      }
    }
    function syncSelection() { v.selection.set({ table: cur.table, tableIndex: cur.index }); }
    function safeApply(op) {
      let ok = false;
      try { ok = v.apply(op); }
      catch (_err) { v.notice(tr('sd_tbl_err_edit')); return false; } // a false return was already reported by the panel
      if (ok) {
        refresh();
        if (hub.instrumentsChanged) hub.instrumentsChanged();
      }
      return !!ok;
    }
    function enterNibble(d) {
      const s = song();
      if (!s || !canEdit()) return;
      const L = s.tables[cur.table].left[cur.index], R = s.tables[cur.table].right[cur.index];
      const n = nibbleEdit(L, R, cur.col, d);
      if ((n.left !== L || n.right !== R) && !safeApply({ type: 'table', table: cur.table, entries: [{ index: cur.index, left: n.left, right: n.right }] })) return;
      cur = advance(cur);
      paintCursor(true);
      syncSelection();
    }
    // Insert and Delete shift rows and fix jumps and instrument pointers, as gtable.c inserttable and
    // deletetable do (lines 543-758). Clear zeroes the row.
    function tableOp(kind) {
      if (!canEdit()) return;
      const at = { table: cur.table, index: cur.index };
      const op = kind === 'insert' ? Object.assign({ type: 'insertTableRow' }, at)
        : kind === 'delete' ? Object.assign({ type: 'deleteTableRow' }, at)
          : { type: 'table', table: at.table, entries: [{ index: at.index, left: 0, right: 0 }] };
      safeApply(op);
    }
    // Enter (gtable.c:394-491):
    // - wave rows F1-F4 and FE go to their speed table row; F9 and FA go to the pulse and filter rows;
    // - a jump row goes to its target (new in plan 3);
    // - any other row goes back to the instrument's pointer field.
    function follow() {
      const s = song();
      if (!s) return;
      const L = s.tables[cur.table].left[cur.index], R = s.tables[cur.table].right[cur.index];
      let to = -1;
      if (cur.table === 0 && R) {
        if (L === 0xf1 || L === 0xf2 || L === 0xf3 || L === 0xf4 || L === 0xfe) to = 3;
        else if (L === 0xf9) to = 1;
        else if (L === 0xfa) to = 2;
      }
      if (to < 0 && cur.table !== 3 && L === 0xff && R) to = cur.table;
      if (to >= 0) {
        cur = { table: to, index: R - 1, col: 0 };
        paintCursor(true);
        syncSelection();
        tableEls[to].focus({ preventScroll: true });
        return;
      }
      const input = v.root ? v.root.querySelector('[data-sd-ins-field="' + TABLES[cur.table] + '"]') : null;
      if (input) input.focus();
    }
    function onKey(e) {
      const tableEl = e.target && e.target.closest ? e.target.closest('[data-sd-table]') : null;
      if (!tableEl || e.altKey || e.ctrlKey || e.metaKey) return;
      const t = Number(tableEl.dataset.sdTable), key = e.key;
      if (t !== cur.table) cur = { table: t, index: cur.index, col: 0 };
      if (NAV_KEYS.has(key)) {
        const from = cur.table;
        cur = moveCursor(cur, key);
        paintCursor(true);
        syncSelection();
        if (cur.table !== from) tableEls[cur.table].focus({ preventScroll: true });
      } else if (/^[0-9a-f]$/i.test(key)) enterNibble(parseInt(key, 16));
      else if (key === 'Insert') tableOp('insert');
      else if (key === 'Delete') tableOp('delete');
      else if (key === 'Backspace') tableOp('clear');
      else if (key === 'Enter') follow();
      else return;
      e.preventDefault();
      e.stopPropagation();   // hex letters must not jam notes in the panel's key handler
    }
    function onClick(e) {
      const opBtn = e.target.closest('[data-sd-tbl-op]');
      if (opBtn) { if (!opBtn.disabled) tableOp(opBtn.dataset.sdTblOp); return; }
      const tableEl = e.target.closest('[data-sd-table]'), line = e.target.closest('[data-sd-tline]');
      if (!tableEl || !line) return;
      const cell = e.target.closest('[data-sd-trow]');
      cur = { table: Number(tableEl.dataset.sdTable), index: Number(line.dataset.sdTline), col: cell ? (cell.dataset.side === 'right' ? 2 : 0) : cur.col };
      paintCursor(false);
      syncSelection();
      tableEl.focus({ preventScroll: true });
    }
    function onHover(e) {
      const line = e.target && e.target.closest ? e.target.closest('[data-sd-tline]') : null;
      const tableEl = line ? line.closest('[data-sd-table]') : null, s = song();
      if (!line || !tableEl || !s) return;
      line.title = describeRow(Number(tableEl.dataset.sdTable), Number(line.dataset.sdTline), s.tables, ctx()).text;
    }
    function dispose() {
      if (disposed) return;
      disposed = true;
      if (raf && typeof root.cancelAnimationFrame === 'function') root.cancelAnimationFrame(raf);
      raf = 0;
      if (life) life.abort();
      for (const off of offs.splice(0)) { try { off(); } catch (_) { /* already removed */ } }
      hub.tablesChanged = null;
      hub.revealTable = null;
      box = null;
    }

    v.drawer.addTab({
      id: 'tables', label: tr('sd_tbl_tab'), order: 10, render,
      onShow: () => { shown = true; refresh(); paintCursor(true); },
      onHide: () => { shown = false; }
    });
    keep(v.on('song', () => { if (box) refresh(); }));
    keep(v.on('snapshot', (snap, owner) => {
      if (owner !== 'editor' || !box || !shown) return;
      pendingGoat = snap && snap.goat ? snap.goat : null;
      if (!raf && typeof root.requestAnimationFrame === 'function') raf = root.requestAnimationFrame(() => { raf = 0; paintPlay(pendingGoat); });
    }));
    keep(v.selection.on((sel, changed) => {
      if (!box) return;
      if (changedHas(changed, 'instrument')) paintInstr(song());
      if (changedHas(changed, 'table') || changedHas(changed, 'tableIndex')) {
        const s = fromSelection();
        if (s.table !== cur.table || s.index !== cur.index) {
          cur = { table: s.table, index: s.index, col: 0 };
          paintCursor(true);
        }
      }
    }));
    hub.tablesChanged = () => { if (box) refresh(); };
    hub.revealTable = (focus) => {
      if (!box) return;
      const s = fromSelection();
      cur = { table: s.table, index: s.index, col: 0 };
      refresh();
      paintCursor(true);
      if (focus) tableEls[cur.table].focus({ preventScroll: true });
    };
    return { dispose };
  }

  // Spec 5.9: GoatTracker pattern commands 0-F with one line each (readme 3.2, lines 639-687).
  function createCommands(v) {
    const { tr, esc } = v;
    v.drawer.addTab({
      id: 'commands', label: tr('sd_cmd_tab'), order: 30,
      render(container) {
        container.innerHTML = '<div class="ss-sd-cmdref"><dl>'
          + COMMAND_KEYS.map((key, n) => '<dt><code>' + n.toString(16).toUpperCase() + 'XY</code></dt><dd>' + esc(tr(key)) + '</dd>').join('')
          + '</dl><p class="ss-sd-cmdref-note">' + esc(tr('sd_cmd_wave_note')) + '</p></div>';
      }
    });
    return null;
  }

```

2. In `create`, replace the line

```js
    const parts = [createSide(v, side, hub)];
```

with

```js
    const parts = [createSide(v, side, hub), createTables(v, hub), createCommands(v)];
```

3. Replace the line that starts with `  const helpers = {` with:

```js
  const helpers = { parseHex, latinName, waveLabel, fwText, adsrTimes, adsrPoints, formatTime, gateTooHigh, fixGateTimer, isUsed, tableLen, walkTable, instrumentWarnings, loadIns, saveIns,
    describeRow, nibbleEdit, moveCursor, advance, playMarks };
```

Check the length: `(Get-Content ui\js\desktop\apps\synth-studio-sid-instruments.js).Count` should print a number below 800.

- [ ] **Step 4: Run it and see it pass**

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs`
Expected: exit code 0, `sid p3: instruments, tables, registers ok`, and `synth-studio-sid: all checks passed`.

- [ ] **Step 5: GitNexus + commit**

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add scripts/test-synth-studio-sid.mjs ui/js/desktop/apps/synth-studio-sid-instruments.js; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .`
Expected: changes only in these two files; `partial` and `truncated` are false.

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff -- scripts/test-synth-studio-sid.mjs && git commit -m "feat(sid): table editors and command reference tabs" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- scripts/test-synth-studio-sid.mjs ui/js/desktop/apps/synth-studio-sid-instruments.js`
Expected: one commit, `2 files changed`.

---

### Task 4: i18n keys `sd_reg_*`, `sd_ins_*`, `sd_tbl_*`, `sd_cmd_*`

**Files:**
- Modify: `ui/lang/desktop/{cs,da,de,el,en,es,fr,hi,it,ja,nl,no,pl,pt,sv,zh}.json`: 125 keys each, inserted after the last `synthStudio.` key.
- Modify: `scripts/test-synth-studio-sid.mjs`: add `p3I18n` and one line in `p3Instruments`.
- Scratch, not committed: `C:\disposable\sid-studio\p3-i18n.mjs` and `C:\disposable\sid-studio\p3-i18n.json`.
- Test: `scripts/test-synth-studio-sid.mjs`

The lang files are flat, with a 2-space indent and lines of the form `"synthStudio.<key>": "<text>"`. Placeholders use `{name}`.

- [ ] **Step 1: Write the failing test**

Preconditions (all 17 files must be clean):

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --quiet -- ui/lang/desktop/ scripts/test-synth-studio-sid.mjs; $LASTEXITCODE`
Expected: `0`.

If it prints `1`, run `git status --porcelain -- ui/lang/desktop/ scripts/test-synth-studio-sid.mjs`. Plan 0 notes that all 16 lang files carry another session's uncommitted changes. If any of these files is dirty from someone else:
- stop this task and edit nothing;
- report "Task 4 blocked: ui/lang/desktop/*.json (or the test file) carry uncommitted changes from another session";
- continue with Task 5.

The controller runs Task 4 again once the files are clean.

Impact before editing `p3Instruments`: run `node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "p3Instruments" --direction upstream --repo .`. Expected: `UNKNOWN` or the single caller `main`. Confirm as in Task 2. Risk is LOW.

Insert this function directly above the line `async function p3Instruments() {`:

```js
// Every plan 3 key that the two modules use exists, non-empty, in all 16 languages, with the English placeholders.
async function p3I18n() {
  const { readFileSync } = await import('node:fs');
  const assert = (await import('node:assert/strict')).default;
  const src = ['synth-studio-sid-regs.js', 'synth-studio-sid-instruments.js'].map((f) => readFileSync('ui/js/desktop/apps/' + f, 'utf8')).join('\n');
  const keys = new Set((src.match(/['"]sd_(?:ins|tbl|reg|cmd)_[a-z0-9_]+['"]/g) || []).map((s) => s.slice(1, -1)));
  for (const c of '0123456789abcdef') keys.add('sd_cmd_' + c);
  assert.ok(keys.size >= 100, 'plan 3 keys found: ' + keys.size);
  const holes = (s) => (String(s).match(/\{\w+\}/g) || []).sort().join(',');
  const en = JSON.parse(readFileSync('ui/lang/desktop/en.json', 'utf8'));
  for (const lang of ['cs', 'da', 'de', 'el', 'en', 'es', 'fr', 'hi', 'it', 'ja', 'nl', 'no', 'pl', 'pt', 'sv', 'zh']) {
    const dict = JSON.parse(readFileSync('ui/lang/desktop/' + lang + '.json', 'utf8'));
    for (const k of keys) {
      const val = dict['synthStudio.' + k];
      assert.ok(typeof val === 'string' && val.trim(), lang + ' misses synthStudio.' + k);
      assert.equal(holes(val), holes(en['synthStudio.' + k]), lang + ' placeholders of ' + k);
    }
  }
}

```

Inside `p3Instruments`, add this line directly below `  await p3Tables(sb);`:

```js
  await p3I18n();
```

- [ ] **Step 2: Run it and see it fail**

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs`
Expected: exit code 1 with `AssertionError [ERR_ASSERTION]: cs misses synthStudio.sd_reg_` followed by a key name, such as `sd_reg_tri`.

- [ ] **Step 3: Implement**

Create `C:\disposable\sid-studio\p3-i18n.mjs`:

```js
// SPDX-License-Identifier: MIT
// Insert the SID Studio plan 3 keys after the last "synthStudio." key of each ui/lang/desktop/<lang>.json
// (plan 0 section 4), keeping each file's indent and line endings.
// Usage: node C:\disposable\sid-studio\p3-i18n.mjs <repo root> <keys json {lang: {key: text}}>
import fs from 'node:fs';
import path from 'node:path';

const [root, src] = process.argv.slice(2);
if (!root || !src) throw new Error('usage: node p3-i18n.mjs <repo root> <keys json>');
const all = JSON.parse(fs.readFileSync(src, 'utf8'));
const LANGS = ['cs', 'da', 'de', 'el', 'en', 'es', 'fr', 'hi', 'it', 'ja', 'nl', 'no', 'pl', 'pt', 'sv', 'zh'];
const keys = Object.keys(all.en || {});
const holes = (s) => (String(s).match(/\{\w+\}/g) || []).sort().join(',');
for (const lang of LANGS) {
  const add = all[lang];
  if (!add) throw new Error('missing language ' + lang);
  for (const k of keys) {
    if (typeof add[k] !== 'string' || !add[k].trim()) throw new Error(lang + ': missing ' + k);
    if (holes(add[k]) !== holes(all.en[k])) throw new Error(lang + ': placeholders differ in ' + k);
  }
  const extra = Object.keys(add).filter((k) => !keys.includes(k));
  if (extra.length) throw new Error(lang + ': unknown keys ' + extra.join(', '));
  if (lang !== 'en') {
    const same = keys.filter((k) => add[k] === all.en[k]);
    if (same.length) console.log(lang + ': identical to English, check: ' + same.join(', '));
  }
  const file = path.join(root, 'ui', 'lang', 'desktop', lang + '.json');
  const text = fs.readFileSync(file, 'utf8');
  const existing = JSON.parse(text);
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  const fresh = keys.filter((k) => !Object.prototype.hasOwnProperty.call(existing, 'synthStudio.' + k));
  if (!fresh.length) { console.log(lang + ': nothing to add'); continue; }
  const lines = text.split(eol);
  let at = -1;
  for (let i = 0; i < lines.length; i++) if (/^\s*"synthStudio\./.test(lines[i])) at = i;
  if (at < 0) throw new Error(lang + ': no synthStudio. key found');
  const indent = lines[at].match(/^\s*/)[0];
  const hadComma = /,\s*$/.test(lines[at]);
  if (!hadComma) lines[at] = lines[at].replace(/\s*$/, ',');
  const block = fresh.map((k, i) => indent + JSON.stringify('synthStudio.' + k) + ': ' + JSON.stringify(add[k]) + (i < fresh.length - 1 || hadComma ? ',' : ''));
  lines.splice(at + 1, 0, ...block);
  const out = lines.join(eol);
  JSON.parse(out);
  fs.writeFileSync(file, out);
  console.log(lang + ': +' + fresh.length);
}
```

Create `C:\disposable\sid-studio\p3-i18n.json`. The complete `en` and `de` objects are below. Add 14 more top-level objects, `cs`, `da`, `el`, `es`, `fr`, `hi`, `it`, `ja`, `nl`, `no`, `pl`, `pt`, `sv` and `zh`, with the same 125 keys. Rules for those objects:
- Each value is a real translation, never an English copy.
- These tokens stay as they are: `SID`, `ADSR`, `GoatTracker`, `GTI2`, `GTI5`, `.ins`, `Hz`, `ms`, `s`, `%`, hex values (`$80`, `$40`, `$3F`, `00`, `FF`, `80`, `03–7F`, `83–FF`, `00–01`, `F0–FE`, `0–E`), and `XY`.
- Keep every `{placeholder}` unchanged.
- Words that are the same in a language (such as German "Filter" and "Name") may stay equal to English.

```json
{
"en": {
  "sd_reg_tab": "Registers",
  "sd_reg_voice": "Voice {n}",
  "sd_reg_note": "Note",
  "sd_reg_freq": "Frequency",
  "sd_reg_freq_value": "{freq} · {hz} Hz",
  "sd_reg_pw": "Pulse width",
  "sd_reg_pw_value": "{pw} · {pct} %",
  "sd_reg_wave": "Waveform",
  "sd_reg_adsr": "Envelope (ADSR)",
  "sd_reg_filter": "Filter",
  "sd_reg_cutoff": "Cutoff",
  "sd_reg_res": "Resonance",
  "sd_reg_mode": "Mode",
  "sd_reg_route": "Filtered voices",
  "sd_reg_ext": "Ext. in",
  "sd_reg_volume": "Volume",
  "sd_reg_scope": "Oscilloscope",
  "sd_reg_sid": "SID {n}",
  "sd_reg_sids": "SID chip",
  "sd_reg_idle": "No register data yet. Play the song or a note.",
  "sd_reg_tri": "Triangle",
  "sd_reg_saw": "Saw",
  "sd_reg_pulse": "Pulse",
  "sd_reg_noise": "Noise",
  "sd_reg_test": "Test",
  "sd_reg_ring": "Ring",
  "sd_reg_sync": "Sync",
  "sd_reg_gate": "Gate",
  "sd_reg_lp": "Low-pass",
  "sd_reg_bp": "Band-pass",
  "sd_reg_hp": "High-pass",
  "sd_reg_v3off": "Voice 3 off",
  "sd_ins_title": "Instruments",
  "sd_ins_list": "Instrument list",
  "sd_ins_slot": "Instrument {n}",
  "sd_ins_name": "Name",
  "sd_ins_ad": "Attack/Decay",
  "sd_ins_sr": "Sustain/Release",
  "sd_ins_wave": "Wave pointer",
  "sd_ins_pulse": "Pulse pointer",
  "sd_ins_filter": "Filter pointer",
  "sd_ins_speed": "Vibrato (speed table)",
  "sd_ins_vibdelay": "Vibrato delay",
  "sd_ins_gatetimer": "HR/gate timer",
  "sd_ins_firstwave": "First frame wave",
  "sd_ins_no_hr": "No hard restart ($80)",
  "sd_ins_no_gateoff": "No gate-off ($40)",
  "sd_ins_goto": "Open in the table editor (Shift: use the first free row)",
  "sd_ins_hex_hint": "Enter a hex value from 00 to FF.",
  "sd_ins_fw_00": "First frame: waveform and gate unchanged (legato).",
  "sd_ins_fw_fe": "First frame: waveform unchanged, gate off.",
  "sd_ins_fw_ff": "First frame: waveform unchanged, gate on.",
  "sd_ins_fw_wave": "First frame: {bits}",
  "sd_ins_adsr": "Envelope preview",
  "sd_ins_adsr_times": "Attack {a} · Decay {d} · Sustain {s}/15 · Release {r}",
  "sd_ins_ms": "{n} ms",
  "sd_ins_s": "{n} s",
  "sd_ins_load": "Load .ins…",
  "sd_ins_save": "Save .ins…",
  "sd_ins_test": "Test note",
  "sd_ins_test_failed": "The test note could not start.",
  "sd_ins_filter_label": "GoatTracker instrument",
  "sd_ins_loaded": "{file} loaded into instrument {n}.",
  "sd_ins_saved": "{file} was saved.",
  "sd_ins_err_format": "{file} is not a GoatTracker instrument (GTI2 to GTI5).",
  "sd_ins_err_load": "{file} could not be loaded.",
  "sd_ins_err_save": "The instrument could not be saved.",
  "sd_ins_err_open": "The file dialog could not open.",
  "sd_ins_err_edit": "The instrument could not be changed.",
  "sd_ins_warn_jump": "The {table} pointer points at a jump row (FF). GoatTracker stops the song there.",
  "sd_ins_warn_overflow": "The {table} program runs past the last row without a jump.",
  "sd_ins_warn_gate": "Gate timer {gate} is not below the start tempo {tempo}. GoatTracker stops the song.",
  "sd_ins_none": "Open or create a song first.",
  "sd_tbl_tab": "Tables",
  "sd_tbl_wave": "Wave table",
  "sd_tbl_pulse": "Pulse table",
  "sd_tbl_filter": "Filter table",
  "sd_tbl_speed": "Speed table",
  "sd_tbl_used": "{n}/255 rows",
  "sd_tbl_insert": "Insert row",
  "sd_tbl_delete": "Delete row",
  "sd_tbl_clear": "Clear row",
  "sd_tbl_help": "Type hex digits to edit. Arrows, Page Up/Down, Home and End move the cursor. Insert adds a row, Delete removes it, Backspace clears it. Enter follows a jump or a table command. 1-3 and F mark the rows the voices and the filter read now.",
  "sd_tbl_w_keep": "Waveform unchanged",
  "sd_tbl_w_delay": "Wait {n} frames",
  "sd_tbl_w_wave": "Waveform {bits}",
  "sd_tbl_w_silent": "Silent waveform {bits}",
  "sd_tbl_w_cmd": "Run command {cmd}{param}",
  "sd_tbl_w_badcmd": "Command {cmd} is not allowed here and stops the song",
  "sd_tbl_n_rel": "{n} semitones",
  "sd_tbl_n_keep": "pitch unchanged",
  "sd_tbl_n_abs": "fixed note {note}",
  "sd_tbl_jump": "Jump to {pos}",
  "sd_tbl_loop": "Loop back to {pos}",
  "sd_tbl_stop": "Stop",
  "sd_tbl_warn_jumpjump": "the target is a jump row",
  "sd_tbl_p_set": "Pulse width {value}",
  "sd_tbl_p_mod": "{time} frames, speed {speed}",
  "sd_tbl_p_halt": "Left side 00: the pulse program halts here",
  "sd_tbl_f_cutoff": "Cutoff {value}",
  "sd_tbl_f_mod": "{time} frames, cutoff speed {speed}",
  "sd_tbl_f_set": "{mode}, resonance {res}, voices {voices}",
  "sd_tbl_f_nomode": "no passband",
  "sd_tbl_s_desc": "Vibrato speed {vspeed} depth {vdepth} · Portamento {porta} · Funktempo {fa}/{fb}",
  "sd_tbl_s_ni": "Note-independent: vibrato speed {vspeed}, divisor shift {shift}",
  "sd_tbl_s_empty": "Unused (00 00)",
  "sd_tbl_err_edit": "The table could not be changed.",
  "sd_cmd_tab": "Commands",
  "sd_cmd_0": "Do nothing. The data byte is always 00.",
  "sd_cmd_1": "Portamento up. XY points to a 16-bit speed in the speed table.",
  "sd_cmd_2": "Portamento down. XY points to a 16-bit speed in the speed table.",
  "sd_cmd_3": "Tone portamento: slide to the new note. XY points to a speed in the speed table; 00 ties the note at once.",
  "sd_cmd_4": "Vibrato. XY points to the speed table: left = speed (frames until the direction changes), right = depth.",
  "sd_cmd_5": "Set the attack/decay register to XY.",
  "sd_cmd_6": "Set the sustain/release register to XY.",
  "sd_cmd_7": "Set the waveform register to XY. No effect while the wave table changes the waveform.",
  "sd_cmd_8": "Set the wave table pointer. 00 stops the wave table.",
  "sd_cmd_9": "Set the pulse table pointer. 00 stops the pulse table.",
  "sd_cmd_a": "Set the filter table pointer. 00 stops the filter table.",
  "sd_cmd_b": "Set filter control: X = resonance, Y = voice bit mask. 00 turns the filter off and stops the filter table.",
  "sd_cmd_c": "Set the filter cutoff to XY. The filter table can override it.",
  "sd_cmd_d": "X = 0: set the master volume to Y. Otherwise XY is written to the timing mark (player address + $3F).",
  "sd_cmd_e": "Funktempo. XY points to the speed table; the tempo alternates between the left and right value on each row, on all voices.",
  "sd_cmd_f": "Set tempo. 03–7F set all voices, 83–FF only this voice (minus 80). 00–01 recall the funktempo values.",
  "sd_cmd_wave_note": "Wave table rows F0–FE run commands 0–E with the right column as XY. Commands 0, 8 and E are not allowed there and stop the song."
},
"de": {
  "sd_reg_tab": "Register",
  "sd_reg_voice": "Stimme {n}",
  "sd_reg_note": "Note",
  "sd_reg_freq": "Frequenz",
  "sd_reg_freq_value": "{freq} · {hz} Hz",
  "sd_reg_pw": "Pulsbreite",
  "sd_reg_pw_value": "{pw} · {pct} %",
  "sd_reg_wave": "Wellenform",
  "sd_reg_adsr": "Hüllkurve (ADSR)",
  "sd_reg_filter": "Filter",
  "sd_reg_cutoff": "Grenzfrequenz",
  "sd_reg_res": "Resonanz",
  "sd_reg_mode": "Modus",
  "sd_reg_route": "Gefilterte Stimmen",
  "sd_reg_ext": "Ext. Eingang",
  "sd_reg_volume": "Lautstärke",
  "sd_reg_scope": "Oszilloskop",
  "sd_reg_sid": "SID {n}",
  "sd_reg_sids": "SID-Chip",
  "sd_reg_idle": "Noch keine Registerdaten. Spiele den Song oder eine Note.",
  "sd_reg_tri": "Dreieck",
  "sd_reg_saw": "Sägezahn",
  "sd_reg_pulse": "Puls",
  "sd_reg_noise": "Rauschen",
  "sd_reg_test": "Testbit",
  "sd_reg_ring": "Ringmod.",
  "sd_reg_sync": "Synchr.",
  "sd_reg_gate": "Gate-Bit",
  "sd_reg_lp": "Tiefpass",
  "sd_reg_bp": "Bandpass",
  "sd_reg_hp": "Hochpass",
  "sd_reg_v3off": "Stimme 3 aus",
  "sd_ins_title": "Instrumente",
  "sd_ins_list": "Instrumentliste",
  "sd_ins_slot": "Instrument {n}",
  "sd_ins_name": "Name",
  "sd_ins_ad": "Anstieg/Abfall",
  "sd_ins_sr": "Halten/Ausklang",
  "sd_ins_wave": "Wellen-Zeiger",
  "sd_ins_pulse": "Puls-Zeiger",
  "sd_ins_filter": "Filter-Zeiger",
  "sd_ins_speed": "Vibrato (Geschwindigkeitstabelle)",
  "sd_ins_vibdelay": "Vibrato-Verzögerung",
  "sd_ins_gatetimer": "HR/Gate-Timer",
  "sd_ins_firstwave": "Welle im ersten Frame",
  "sd_ins_no_hr": "Kein Hard Restart ($80)",
  "sd_ins_no_gateoff": "Kein Gate-Off ($40)",
  "sd_ins_goto": "Im Tabelleneditor öffnen (Umschalt: erste freie Zeile verwenden)",
  "sd_ins_hex_hint": "Gib einen Hex-Wert von 00 bis FF ein.",
  "sd_ins_fw_00": "Erster Frame: Wellenform und Gate unverändert (Legato).",
  "sd_ins_fw_fe": "Erster Frame: Wellenform unverändert, Gate aus.",
  "sd_ins_fw_ff": "Erster Frame: Wellenform unverändert, Gate an.",
  "sd_ins_fw_wave": "Erster Frame: {bits}",
  "sd_ins_adsr": "Hüllkurven-Vorschau",
  "sd_ins_adsr_times": "Anstieg {a} · Abfall {d} · Halten {s}/15 · Ausklang {r}",
  "sd_ins_ms": "{n} ms",
  "sd_ins_s": "{n} s",
  "sd_ins_load": ".ins laden…",
  "sd_ins_save": ".ins speichern…",
  "sd_ins_test": "Testnote",
  "sd_ins_test_failed": "Die Testnote konnte nicht starten.",
  "sd_ins_filter_label": "GoatTracker-Instrument",
  "sd_ins_loaded": "{file} in Instrument {n} geladen.",
  "sd_ins_saved": "{file} wurde gespeichert.",
  "sd_ins_err_format": "{file} ist kein GoatTracker-Instrument (GTI2 bis GTI5).",
  "sd_ins_err_load": "{file} konnte nicht geladen werden.",
  "sd_ins_err_save": "Das Instrument konnte nicht gespeichert werden.",
  "sd_ins_err_open": "Der Dateidialog konnte nicht geöffnet werden.",
  "sd_ins_err_edit": "Das Instrument konnte nicht geändert werden.",
  "sd_ins_warn_jump": "Der Zeiger für {table} zeigt auf eine Sprungzeile (FF). GoatTracker stoppt dort den Song.",
  "sd_ins_warn_overflow": "Das Programm in {table} läuft ohne Sprung über die letzte Zeile hinaus.",
  "sd_ins_warn_gate": "Gate-Timer {gate} liegt nicht unter dem Starttempo {tempo}. GoatTracker stoppt den Song.",
  "sd_ins_none": "Öffne oder erstelle zuerst einen Song.",
  "sd_tbl_tab": "Tabellen",
  "sd_tbl_wave": "Wellentabelle",
  "sd_tbl_pulse": "Pulstabelle",
  "sd_tbl_filter": "Filtertabelle",
  "sd_tbl_speed": "Geschwindigkeitstabelle",
  "sd_tbl_used": "{n}/255 Zeilen",
  "sd_tbl_insert": "Zeile einfügen",
  "sd_tbl_delete": "Zeile löschen",
  "sd_tbl_clear": "Zeile leeren",
  "sd_tbl_help": "Hex-Ziffern tippen zum Bearbeiten. Pfeile, Bild auf/ab, Pos1 und Ende bewegen den Cursor. Einfg fügt eine Zeile ein, Entf entfernt sie, die Rücktaste leert sie. Enter folgt einem Sprung oder Tabellenbefehl. 1-3 und F markieren die Zeilen, die die Stimmen und der Filter gerade lesen.",
  "sd_tbl_w_keep": "Wellenform unverändert",
  "sd_tbl_w_delay": "{n} Frames warten",
  "sd_tbl_w_wave": "Wellenform {bits}",
  "sd_tbl_w_silent": "Stumme Wellenform {bits}",
  "sd_tbl_w_cmd": "Befehl {cmd}{param} ausführen",
  "sd_tbl_w_badcmd": "Befehl {cmd} ist hier nicht erlaubt und stoppt den Song",
  "sd_tbl_n_rel": "{n} Halbtöne",
  "sd_tbl_n_keep": "Tonhöhe unverändert",
  "sd_tbl_n_abs": "feste Note {note}",
  "sd_tbl_jump": "Sprung zu {pos}",
  "sd_tbl_loop": "Schleife zurück zu {pos}",
  "sd_tbl_stop": "Stopp",
  "sd_tbl_warn_jumpjump": "das Ziel ist eine Sprungzeile",
  "sd_tbl_p_set": "Pulsbreite {value}",
  "sd_tbl_p_mod": "{time} Frames, Geschwindigkeit {speed}",
  "sd_tbl_p_halt": "Linke Seite 00: das Pulsprogramm hält hier an",
  "sd_tbl_f_cutoff": "Grenzfrequenz {value}",
  "sd_tbl_f_mod": "{time} Frames, Grenzfrequenz-Tempo {speed}",
  "sd_tbl_f_set": "{mode}, Resonanz {res}, Stimmen {voices}",
  "sd_tbl_f_nomode": "kein Durchlassbereich",
  "sd_tbl_s_desc": "Vibrato Tempo {vspeed} Tiefe {vdepth} · Portamento {porta} · Funktempo {fa}/{fb}",
  "sd_tbl_s_ni": "Notenunabhängig: Vibrato-Tempo {vspeed}, Teiler-Shift {shift}",
  "sd_tbl_s_empty": "Unbenutzt (00 00)",
  "sd_tbl_err_edit": "Die Tabelle konnte nicht geändert werden.",
  "sd_cmd_tab": "Befehle",
  "sd_cmd_0": "Nichts tun. Das Datenbyte ist immer 00.",
  "sd_cmd_1": "Portamento aufwärts. XY zeigt auf einen 16-Bit-Wert in der Geschwindigkeitstabelle.",
  "sd_cmd_2": "Portamento abwärts. XY zeigt auf einen 16-Bit-Wert in der Geschwindigkeitstabelle.",
  "sd_cmd_3": "Tonportamento: zur neuen Note gleiten. XY zeigt auf ein Tempo in der Geschwindigkeitstabelle; 00 bindet die Note sofort.",
  "sd_cmd_4": "Vibrato. XY zeigt auf die Geschwindigkeitstabelle: links Tempo (Frames bis zum Richtungswechsel), rechts Tiefe.",
  "sd_cmd_5": "Attack/Decay-Register auf XY setzen.",
  "sd_cmd_6": "Sustain/Release-Register auf XY setzen.",
  "sd_cmd_7": "Wellenform-Register auf XY setzen. Wirkt nicht, solange die Wellentabelle die Wellenform ändert.",
  "sd_cmd_8": "Zeiger der Wellentabelle setzen. 00 stoppt die Wellentabelle.",
  "sd_cmd_9": "Zeiger der Pulstabelle setzen. 00 stoppt die Pulstabelle.",
  "sd_cmd_a": "Zeiger der Filtertabelle setzen. 00 stoppt die Filtertabelle.",
  "sd_cmd_b": "Filtersteuerung setzen: X = Resonanz, Y = Stimmen-Bitmaske. 00 schaltet den Filter aus und stoppt die Filtertabelle.",
  "sd_cmd_c": "Grenzfrequenz des Filters auf XY setzen. Die Filtertabelle kann sie überschreiben.",
  "sd_cmd_d": "X = 0: Gesamtlautstärke auf Y setzen. Sonst wird XY in die Timing-Marke (Player-Adresse + $3F) geschrieben.",
  "sd_cmd_e": "Funktempo. XY zeigt auf die Geschwindigkeitstabelle; das Tempo wechselt pro Zeile zwischen linkem und rechtem Wert, auf allen Stimmen.",
  "sd_cmd_f": "Tempo setzen. 03–7F gilt für alle Stimmen, 83–FF nur für diese Stimme (minus 80). 00–01 rufen die Funktempo-Werte ab.",
  "sd_cmd_wave_note": "Zeilen F0–FE der Wellentabelle führen die Befehle 0–E mit der rechten Spalte als XY aus. Die Befehle 0, 8 und E sind dort nicht erlaubt und stoppen den Song."
}
}
```

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\disposable\sid-studio\p3-i18n.mjs C:\Users\Andi\Documents\repo\AuraGo C:\disposable\sid-studio\p3-i18n.json`
Expected: one `<lang>: +126` line per language, 16 in total. Some languages also print "identical to English" notes. For `de` the expected ones are `sd_reg_note`, `sd_reg_freq_value`, `sd_reg_pw_value`, `sd_reg_filter`, `sd_reg_sid`, `sd_ins_slot`, `sd_ins_name`, `sd_ins_ms` and `sd_ins_s`. Review every note in every language, and fix any value that is an untranslated English sentence or label.

- [ ] **Step 4: Run it and see it pass**

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs`
Expected: exit code 0, `sid p3: instruments, tables, registers ok`, and `synth-studio-sid: all checks passed`.

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-registration.mjs`
Expected: `Synth Studio registration: lazy assets, dependency order, i18n section, and .aurasynth routes pass`.

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; $env:GOCACHE='D:\dev-cache\go-build'; $env:GOTMPDIR='D:\tmp\go-build'; go test ./ui -run '(?i)^(TestTranslations_AllKeysPresentInAllLanguages|TestTranslations_AllJSONFilesParse|TestTranslations_NoNestedStructures|TestDesktopDynamicI18nPrefixKeysExistInAllLanguages)$' -count=1 -v | Select-String -Pattern '^(--- |ok|FAIL)'`
Expected: four `--- PASS` lines and `ok`.

- [ ] **Step 5: GitNexus + commit**

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add scripts/test-synth-studio-sid.mjs ui/lang/desktop/cs.json ui/lang/desktop/da.json ui/lang/desktop/de.json ui/lang/desktop/el.json ui/lang/desktop/en.json ui/lang/desktop/es.json ui/lang/desktop/fr.json ui/lang/desktop/hi.json ui/lang/desktop/it.json ui/lang/desktop/ja.json ui/lang/desktop/nl.json ui/lang/desktop/no.json ui/lang/desktop/pl.json ui/lang/desktop/pt.json ui/lang/desktop/sv.json ui/lang/desktop/zh.json; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .`
Expected: only the test file and the 16 language files; `partial` and `truncated` are false.

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff -- scripts/test-synth-studio-sid.mjs ui/lang/desktop/ && git commit -m "feat(sid): instrument, table and register translations" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- scripts/test-synth-studio-sid.mjs ui/lang/desktop/cs.json ui/lang/desktop/da.json ui/lang/desktop/de.json ui/lang/desktop/el.json ui/lang/desktop/en.json ui/lang/desktop/es.json ui/lang/desktop/fr.json ui/lang/desktop/hi.json ui/lang/desktop/it.json ui/lang/desktop/ja.json ui/lang/desktop/nl.json ui/lang/desktop/no.json ui/lang/desktop/pl.json ui/lang/desktop/pt.json ui/lang/desktop/sv.json ui/lang/desktop/zh.json`
Expected: one commit, `17 files changed`.

---

### Task 5: Panel hook for the `regs` tab, plan 3 CSS, bundle and guards

**Files:**
- Modify: `ui/js/desktop/apps/synth-studio-sid.js`: one line after the statement that calls `SynthStudioSidInstruments.create(`. The line is found in Step 3.
- Modify: `ui/css/desktop-app-synth-studio-sid.css`: add the rules after the line `/* ---- plan 3: instruments, tables, registers ---- */`.
- Modify (generated): `ui/js/desktop/bundles/synth-studio-sid.bundle.js`
- Modify: `scripts/test-synth-studio-sid.mjs`: add `p3Wiring` and one line in `p3Instruments`.
- Test: `scripts/test-synth-studio-sid.mjs`

- [ ] **Step 1: Write the failing test**

Preconditions:

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff --quiet -- scripts/test-synth-studio-sid.mjs ui/css/desktop-app-synth-studio-sid.css ui/js/desktop/apps/synth-studio-sid.js ui/js/desktop/bundles/synth-studio-sid.bundle.js; $LASTEXITCODE`
Expected: `0`. Otherwise stop and report which file is dirty.

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git status --porcelain -- ui/js/desktop/apps/ ui/js/desktop/bundles/ | Select-String 'synth-studio-sid'`
Expected: no output, meaning no other agent has uncommitted `synth-studio-sid*` files. Otherwise wait, or report, before the bundle step.

Impact before editing `p3Instruments`: run `node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "p3Instruments" --direction upstream --repo .`. Expected: `UNKNOWN` or the single caller `main`. Confirm as in Task 2. Risk is LOW.

Insert this function directly above the line `async function p3Instruments() {`:

```js
// The plan 3 parts are in the bundle in plan 0 order, the panel registers the regs tab, and the CSS section exists.
async function p3Wiring() {
  const { readFileSync } = await import('node:fs');
  const assert = (await import('node:assert/strict')).default;
  const BOM = new RegExp('^' + String.fromCodePoint(0xfeff));
  const norm = (s) => s.replace(BOM, '').replace(/\r\n?/g, '\n').replace(/[ \t]+$/gm, '').trimEnd();
  const read = (f) => readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
  const bundle = read('ui/js/desktop/bundles/synth-studio-sid.bundle.js');
  const at = {};
  for (const f of ['synth-studio-sid-regs.js', 'synth-studio-sid-editor.js', 'synth-studio-sid-instruments.js']) {
    at[f] = bundle.indexOf('/* ui/js/desktop/apps/' + f + ' */\n' + norm(readFileSync('ui/js/desktop/apps/' + f, 'utf8')));
    assert.ok(at[f] >= 0, f + ' is in the bundle (run npm run build:ui)');
  }
  assert.ok(at['synth-studio-sid-regs.js'] < at['synth-studio-sid-editor.js'] && at['synth-studio-sid-editor.js'] < at['synth-studio-sid-instruments.js'],
    'bundle order files, regs, editor, instruments (plan 0 3g)');
  const panel = read('ui/js/desktop/apps/synth-studio-sid.js');
  assert.ok(panel.includes('SynthStudioSidRegs.editorTab(') || (panel.includes("'regs'") && panel.includes('SynthStudioSidRegs.create(')),
    'the panel registers the regs tab (plan 0 3g)');
  assert.ok(panel.includes('SynthStudioSidInstruments.create('), 'the panel creates the instruments module');
  const css = read('ui/css/desktop-app-synth-studio-sid.css');
  const a = css.indexOf('/* ---- plan 3: instruments, tables, registers ---- */'), b = css.indexOf('/* ---- plan 4: player ---- */');
  assert.ok(a >= 0 && b > a, 'plan 3 CSS section markers');
  const section = css.slice(a, b);
  for (const sel of ['.ss-sd-ins-btn', '.ss-sd-ins-list', '.ss-sd-adsr', '.ss-sd-tbl-rows', '.ss-sd-trow', '.ss-sd-regs-card', '.ss-sd-regs-scope', '.ss-sd-cmdref']) {
    assert.ok(section.includes(sel), 'plan 3 CSS has ' + sel);
  }
  assert.ok(!/\.cc-/.test(section), 'plan 3 CSS uses ss-sd-* only');
}

```

Inside `p3Instruments`, add this line directly above the line `  console.log('sid p3: instruments, tables, registers ok');`:

```js
  await p3Wiring();
```

- [ ] **Step 2: Run it and see it fail**

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs`
Expected: exit code 1 with `AssertionError [ERR_ASSERTION]: synth-studio-sid-regs.js is in the bundle (run npm run build:ui)`, because the bundle still holds the placeholders.

- [ ] **Step 3: Implement**

**3a. Panel hook.** Find the instruments call and check that no `regs` tab exists yet:

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; Select-String -Path ui\js\desktop\apps\synth-studio-sid.js -Pattern 'SynthStudioSidInstruments\.create\(|SynthStudioSidRegs|''regs''' | ForEach-Object { $_.LineNumber.ToString() + ': ' + $_.Line.Trim() }`
Expected: exactly one line with `SynthStudioSidInstruments.create(`, and no line with `SynthStudioSidRegs` or `'regs'`. Possible outcomes:
- Plan 2b already registers a `regs` tab that calls `SynthStudioSidRegs.create(`: skip 3a. The wiring test accepts that form. Report it in the task summary.
- The instruments call is missing: stop and report, because plan 2b deviated from plan 0 3g.

Impact before editing the function that holds that line (plan 2b's panel `create`):

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "create" --direction upstream --repo .`
Expected: an ambiguous list or `UNKNOWN`, because `create` is a common name. Confirm with `Select-String -Path ui\js\desktop\apps\synth-studio.js -Pattern 'SynthStudioSid\.create'`. Expected: one hit, in `ensureSid`. Risk is LOW: one guarded line, with no change to a signature or a return value. Warn the controller if the graph reports HIGH or CRITICAL for this symbol.

The first argument of the `SynthStudioSidInstruments.create(` call is the ViewContext variable, for example `viewCtx` or `v`. Directly after the statement that contains the call, at the same indentation, insert this line with `<ctx>` replaced by that variable name. If the statement spans several lines, insert after the line that ends it with `;`.

```js
      if (window.SynthStudioSidRegs && typeof window.SynthStudioSidRegs.editorTab === 'function') window.SynthStudioSidRegs.editorTab(<ctx>);   // plan 3: the "regs" drawer tab (plan 0 3g)
```

**3b. CSS.** In `ui/css/desktop-app-synth-studio-sid.css`, insert this block directly below the line `/* ---- plan 3: instruments, tables, registers ---- */` and above `/* ---- plan 4: player ---- */`:

```css
:is(.ss-sd-ins, .ss-sd-tbl, .ss-sd-regs) [hidden] { display: none !important; }
.ss-sd-ins-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 24px; padding: 0 8px; font: 600 10px/1 var(--ss-label-font); letter-spacing: .06em; text-transform: uppercase; color: var(--ss-ink); border: 1px solid var(--ss-rim); border-radius: var(--ss-key-radius); background: var(--ss-key); box-shadow: var(--ss-key-shadow); cursor: pointer; }
.ss-sd-ins-btn:hover:not(:disabled) { background: var(--ss-key-hover); }
.ss-sd-ins-btn:active:not(:disabled), .ss-sd-ins-btn.is-on, .ss-sd-ins-btn[aria-pressed="true"] { background: var(--ss-key-sel); box-shadow: var(--ss-key-pressed); color: var(--ss-phosphor); }
.ss-sd-ins-btn:disabled { opacity: .45; cursor: default; }
:is(.ss-sd-ins, .ss-sd-tbl, .ss-sd-regs) :is(button, input, [tabindex]):focus-visible { outline: 2px solid var(--ss-phosphor); outline-offset: 2px; }

/* instrument list and inspector (spec 5.5) */
.ss-sd-ins { display: flex; flex-direction: column; gap: 8px; flex: 1; min-height: 0; color: var(--ss-ink); font-family: var(--ss-label-font); }
.ss-sd-ins-head, .ss-sd-ins-title { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.ss-sd-ins-head > strong, .ss-sd-ins-title > strong { margin-right: auto; font: 600 11px/1 var(--ss-label-font); letter-spacing: .14em; text-transform: uppercase; color: var(--ss-phosphor); }
.ss-sd-ins-list { list-style: none; margin: 0; padding: 4px; max-height: 220px; overflow-y: auto; border-radius: 6px; border: 1px solid var(--ss-cut); background: var(--ss-well-bg); }
.ss-sd-ins-item { display: flex; gap: 8px; width: 100%; padding: 2px 6px; border: 0; border-radius: 4px; background: transparent; color: var(--ss-ink); font: 12px/1.5 var(--ss-mono-font); text-align: left; cursor: pointer; }
.ss-sd-ins-item:hover:not(:disabled) { background: var(--ss-ghost); }
.ss-sd-ins-item.is-empty { color: var(--ss-ink-faint); }
.ss-sd-ins-item[aria-pressed="true"] { background: var(--ss-key-sel); color: var(--ss-phosphor); }
.ss-sd-ins-item:disabled { opacity: .45; cursor: default; }
.ss-sd-ins-num { flex: none; color: var(--ss-phosphor-dim); }
.ss-sd-ins-name { min-width: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
.ss-sd-ins-form { display: grid; gap: 6px; }
.ss-sd-ins-grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 4px 10px; }
.ss-sd-ins-f { display: grid; grid-template-columns: minmax(0, 1fr) 4.5ch 22px; align-items: center; gap: 4px; font: 600 10px/1.2 var(--ss-label-font); letter-spacing: .06em; text-transform: uppercase; color: var(--ss-ink-soft); }
.ss-sd-ins-f.is-name { grid-template-columns: auto minmax(0, 1fr); }
.ss-sd-ins-f input { min-width: 0; height: 24px; padding: 0 6px; border-radius: 5px; border: 1px solid var(--ss-cut); background: var(--ss-well-bg); color: var(--ss-phosphor); font: 13px var(--ss-mono-font); text-transform: none; letter-spacing: 0; }
.ss-sd-hex { text-align: center; text-transform: uppercase; }
.ss-sd-ins-f input:disabled { opacity: .55; }
.ss-sd-ins-goto { width: 22px; height: 22px; padding: 0; border: 1px solid var(--ss-rim); border-radius: 4px; background: var(--ss-key); color: var(--ss-ink); font: 12px/1 var(--ss-mono-font); cursor: pointer; }
.ss-sd-ins-goto:hover:not(:disabled) { background: var(--ss-key-hover); color: var(--ss-phosphor); }
.ss-sd-ins-goto:disabled { opacity: .45; cursor: default; }
.ss-sd-ins-flags { display: flex; flex-wrap: wrap; gap: 4px 12px; font-size: 11px; color: var(--ss-ink-soft); }
.ss-sd-ins-flags label { display: inline-flex; align-items: center; gap: 4px; }
.ss-sd-ins-note { margin: 0; font: 11px/1.4 var(--ss-mono-font); color: var(--ss-ink-soft); }
.ss-sd-adsr { display: block; width: 100%; height: 70px; border-radius: 6px; border: 1px solid var(--ss-cut); background: var(--ss-screen); color: var(--ss-phosphor); }
.ss-sd-ins-warn { margin: 0; padding-left: 16px; font-size: 11px; line-height: 1.4; color: var(--ss-amber); }
.ss-sd-ins-warn:empty { display: none; }
.ss-sd-ins-empty { margin: 0; font-size: 12px; color: var(--ss-ink-faint); }

/* tables tab (spec 5.6) */
.ss-sd-tbl { display: flex; flex-direction: column; gap: 6px; min-height: 0; color: var(--ss-ink); font-family: var(--ss-label-font); }
.ss-sd-tbl-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.ss-sd-tbl-help { flex: 1 1 260px; font-size: 11px; line-height: 1.35; color: var(--ss-ink-faint); }
.ss-sd-tbl-grid { display: grid; grid-template-columns: repeat(4, minmax(150px, 1fr)); gap: 8px; min-height: 0; }
.ss-sd-tbl-col { display: flex; flex-direction: column; gap: 4px; min-width: 0; min-height: 0; }
.ss-sd-tbl-head { display: flex; align-items: baseline; justify-content: space-between; gap: 6px; font: 600 10px/1.2 var(--ss-label-font); letter-spacing: .1em; text-transform: uppercase; color: var(--ss-phosphor); }
.ss-sd-tbl-used { color: var(--ss-ink-faint); letter-spacing: 0; text-transform: none; }
.ss-sd-tbl-rows { position: relative; height: 260px; overflow-y: auto; padding: 2px 0; border-radius: 6px; border: 1px solid var(--ss-cut); background: var(--ss-screen); font: 12px/1.45 var(--ss-mono-font); color: var(--ss-phosphor-dim); }
.ss-sd-tbl-rows.is-active { border-color: color-mix(in srgb, var(--ss-phosphor) 45%, transparent); }
.ss-sd-trow { display: grid; grid-template-columns: 3ch 3ch 3ch 2ch minmax(0, 1fr); gap: 4px; padding: 0 6px; cursor: text; }
.ss-sd-tpos { color: var(--ss-ink-faint); }
.ss-sd-trow:not(.is-empty) .ss-sd-tcell { color: var(--ss-phosphor); }
.ss-sd-trow.is-instr { background: color-mix(in srgb, var(--ss-phosphor) 10%, transparent); }
.ss-sd-trow.is-instr-start .ss-sd-tpos { color: var(--ss-phosphor); text-decoration: underline; }
.ss-sd-trow.is-target { box-shadow: inset 2px 0 0 var(--ss-amber); }
.ss-sd-trow.is-cursor { background: var(--ss-key-sel); }
.ss-sd-nib { font-weight: 400; text-decoration: underline; }
.ss-sd-tbl-rows:focus-visible .ss-sd-trow.is-cursor .ss-sd-nib { text-decoration: none; background: var(--ss-phosphor); color: #04110e; }
.ss-sd-tflag { color: var(--ss-amber); }
.ss-sd-trow[data-flag="stop"] .ss-sd-tflag { color: var(--ss-red); }
.ss-sd-trow[data-play]::after { content: attr(data-play); justify-self: end; padding: 0 3px; border-radius: 3px; background: var(--ss-green); color: #04110e; font-size: 10px; }
.ss-sd-tbl-desc { min-height: 2.8em; margin: 0; font: 11px/1.4 var(--ss-mono-font); color: var(--ss-ink-soft); }
@media (max-width: 900px) { .ss-sd-tbl-grid { grid-template-columns: repeat(2, minmax(150px, 1fr)); } }

/* register view and master oscilloscope (spec 5.8) */
.ss-sd-regs { display: flex; flex-direction: column; gap: 8px; min-height: 0; color: var(--ss-ink); font-family: var(--ss-label-font); }
.ss-sd-regs-sids { display: inline-flex; gap: 4px; }
.ss-sd-regs-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 8px; }
.ss-sd-regs-card { padding: 8px 10px; border-radius: 7px; border: 1px solid var(--ss-cut); background: var(--ss-screen); }
.ss-sd-regs-card h4 { display: flex; align-items: center; gap: 6px; margin: 0 0 6px; font: 600 10px/1 var(--ss-label-font); letter-spacing: .14em; text-transform: uppercase; color: var(--ss-phosphor); }
.ss-sd-regs-card dl { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 3px 10px; margin: 0; }
.ss-sd-regs-card dt { font: 600 10px/1.5 var(--ss-label-font); letter-spacing: .06em; text-transform: uppercase; color: var(--ss-ink-faint); }
.ss-sd-regs-card dd { margin: 0; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; font: 12px/1.5 var(--ss-mono-font); color: var(--ss-phosphor); }
.ss-sd-regs-card dd.ss-sd-regs-bits { display: flex; flex-wrap: wrap; gap: 3px; white-space: normal; }
.ss-sd-regs-bit { padding: 0 4px; border-radius: 3px; border: 1px solid var(--ss-rim); font: 10px/1.5 var(--ss-mono-font); color: var(--ss-ink-faint); }
.ss-sd-regs-bit.is-on { border-color: transparent; background: var(--ss-phosphor); color: #04110e; }
.ss-sd-regs-led { flex: none; width: 8px; height: 8px; border-radius: 50%; background: #13301d; box-shadow: inset 0 1px 1px rgba(0, 0, 0, .6); }
.ss-sd-regs-led.is-on { background: var(--ss-green); box-shadow: 0 0 8px var(--ss-green); }
.ss-sd-regs-scopebox { position: relative; }
.ss-sd-regs-scope { display: block; width: 100%; height: 110px; border-radius: 7px; border: 1px solid var(--ss-cut); background: var(--ss-scope-bg, var(--ss-screen)); color: var(--ss-phosphor); }
.ss-sd-regs-idle { position: absolute; inset: 0; display: grid; place-items: center; padding: 0 12px; text-align: center; font-size: 12px; color: var(--ss-ink-faint); pointer-events: none; }

/* command reference tab (spec 5.9) */
.ss-sd-cmdref { display: grid; gap: 8px; color: var(--ss-ink); }
.ss-sd-cmdref dl { display: grid; grid-template-columns: 5ch minmax(0, 1fr); gap: 4px 12px; margin: 0; }
.ss-sd-cmdref dt { font: 13px/1.45 var(--ss-mono-font); color: var(--ss-phosphor); }
.ss-sd-cmdref dd { margin: 0; font-size: 12px; line-height: 1.45; }
.ss-sd-cmdref-note { margin: 0; font-size: 11px; line-height: 1.4; color: var(--ss-ink-soft); }
```

**3c. Bundle.**

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; npm run build:ui`
Expected: a line `Built ui/js/desktop/bundles/synth-studio-sid.bundle.js (6 parts)`. Other bundles the build rewrites stay unstaged and are not committed.

- [ ] **Step 4: Run it and see it pass**

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-sid.mjs`
Expected: exit code 0, `sid p3: instruments, tables, registers ok`, and `synth-studio-sid: all checks passed`.

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; npm run test:synth-studio`
Expected: exit code 0. The output ends with `synth-studio-sid: all checks passed`.

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; node scripts/test-synth-studio-registration.mjs`
Expected: `Synth Studio registration: lazy assets, dependency order, i18n section, and .aurasynth routes pass`.

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; npm run check:ui`
Expected: it includes `Checked ui/js/desktop/bundles/synth-studio-sid.bundle.js (6 parts)`. If it fails only on a bundle that is not SID (another session's sources), note that bundle in the task summary and continue (plan 0 section 4).

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; $env:GOCACHE='D:\dev-cache\go-build'; $env:GOTMPDIR='D:\tmp\go-build'; go test ./ui -run '(?i)^(TestShippedWebAssetsLoadNothingExternal|TestFrontend_JS_NoLiteralTranslationFallbacks|TestFrontend_JS_HardcodedUIToasts|TestTranslations_AllKeysPresentInAllLanguages|TestTranslations_AllJSONFilesParse|TestTranslations_NoNestedStructures|TestDesktopDynamicI18nPrefixKeysExistInAllLanguages)$' -count=1 -v | Select-String -Pattern '^(--- |ok|FAIL)'`
Expected: seven `--- PASS` lines and `ok`.

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; $env:GOCACHE='D:\dev-cache\go-build'; $env:GOTMPDIR='D:\tmp\go-build'; go vet ./ui`
Expected: no output, exit code 0.

There is no browser-test change in this plan. The controller may run the plan 0 browser command (`$env:AURAGO_RUN_BROWSER_SMOKE='1'; $env:GOCACHE='D:\dev-cache\go-build'; $env:GOTMPDIR='D:\tmp\go-build'; go test ./ui -run '^TestDesktopSynthStudioBrowser$' -count=1 -timeout 30m`) to confirm that plan 2b's SID section still passes with the real parts. Controller runs it; subagents do not.

- [ ] **Step 5: GitNexus + commit**

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git add scripts/test-synth-studio-sid.mjs ui/css/desktop-app-synth-studio-sid.css ui/js/desktop/apps/synth-studio-sid.js ui/js/desktop/bundles/synth-studio-sid.bundle.js; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .`
Expected: changes only in these four files. If 3a was skipped, the panel is absent. `partial` and `truncated` are false.

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo; git diff -- scripts/test-synth-studio-sid.mjs ui/css/desktop-app-synth-studio-sid.css ui/js/desktop/apps/synth-studio-sid.js ui/js/desktop/bundles/synth-studio-sid.bundle.js && git commit -m "feat(sid): wire the register tab, plan 3 styles and bundle" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>" -- scripts/test-synth-studio-sid.mjs ui/css/desktop-app-synth-studio-sid.css ui/js/desktop/apps/synth-studio-sid.js ui/js/desktop/bundles/synth-studio-sid.bundle.js`
Expected: one commit, `4 files changed`, or 3 if 3a was skipped. Afterwards, `git status --porcelain` may still list other rewritten bundles. They belong to other sessions; leave them unstaged.

---

## Self-review

Spec coverage:
- 5.1 "Right: instrument list and instrument inspector": Task 2 (`createSide` in `[data-sd-side]`); styles in Task 5.
- 5.1 "Bottom: Tables | Register view | Command reference":
  - `tables` (order 10) and `commands` (order 30): Task 3;
  - `regs` (order 20): Task 1 (`editorTab`) and Task 5 (panel hook);
  - the orders are those of plan 0 3g.
- 5.5 Instruments:
  - every GoatTracker 2.77 field (AD, SR, the wave, pulse and filter pointers, the vibrato parameter as speed table pointer, vibrato delay, gate timer with the $80/$40 flags, first-frame wave, name): Task 2;
  - `.ins` load (GTI2–GTI5 through `parseInstrument` and `importInstrument`) and save (GTI5 through `serializeInstrument`): Task 2;
  - ADSR preview: Task 2;
  - extras: test note, jump to table, warnings for pointer-onto-jump and gate timer.
- 5.6 Tables:
  - four editors with GoatTracker nibble entry, the jump, loop and stop semantics, and Insert/Delete through the model ops: Task 3;
  - the selected instrument's rows highlighted through the `exectable` walk: Task 3;
  - per-voice read positions from `snap.goat`: Task 3.
- 5.7 Limits: 63 instruments, 255 table rows and 15-character names, in Tasks 2 and 3. Every other limit is enforced by the model.
- 5.8 Register view:
  - note and frequency, waveform bits, pulse width, ADSR, filter cutoff, resonance, routing and mode, volume, and a gate LED per voice: Task 1;
  - one master oscilloscope, with no per-voice scopes (spec 15): Task 1;
  - reusable by the Player through `create(container, {tr, esc, analyser})`: Task 1.
- 5.9 Command reference: commands 0–F with one i18n line each, plus the wave table note. Task 3 renders them; Task 4 holds the texts.
- Plan 0 3h i18n (`sd_ins_*`, `sd_tbl_*`, `sd_reg_*`, `sd_cmd_0` … `sd_cmd_f`): Task 4.
- Plan 0 CSS section rule: Task 5.

Placeholder scan: done. Every code step shows complete code. The only adaptive values are the ViewContext variable name in Task 5 step 3a and the insertion points in files created by plans 1 and 2b. Each comes with an exact `Select-String` command and expected output.

Name consistency, checked against plan 0:
- globals `SynthStudioSidRegs` and `SynthStudioSidInstruments`;
- DOM `[data-sd-instr]`, `[data-sd-ins-field=…]`, `[data-sd-adsr]`, `[data-sd-table]` with `[data-sd-trow][data-side]`, `[data-sd-regs]`, `[data-sd-scope]` and `[data-sd-reg-sid]`;
- actions `ins-load` and `ins-save`;
- tab ids and orders;
- ops and their fields, and the snapshot fields;
- the CSS prefix `ss-sd-*` and the Node section name `p3Instruments`.

The test names `p3Sandbox`, `p3Regs`, `p3InstrumentsSide`, `p3Tables`, `p3I18n` and `p3Wiring` are used the same way in every task.

## Notes for the controller

1. **Names new in plan 3** (not in plan 0):
   - `SynthStudioSidRegs.editorTab(v)` and `SynthStudioSidRegs.helpers`.
   - Instance methods `setAnalyser(a)` and `refresh()`.
   - The `analyser` option of `create` may be an AnalyserNode or a function that returns one.
   - `setSid(n)` is 0-based.
   - `SynthStudioSidInstruments.helpers`.
   - Selection `tableIndex` is a 0-based row index (GoatTracker position − 1), the same as the model's table arrays.
   - DOM:
     - `[data-sd-ins]`, `[data-sd-ins-form]`, `[data-sd-ins-empty]`, `[data-sd-ins-title]`, `[data-sd-ins-test]`;
     - `[data-sd-ins-flag=hr|gate]`, `[data-sd-ins-goto=wave|pulse|filter|speed]`, `[data-sd-ins-fw]`, `[data-sd-adsr-times]`, `[data-sd-ins-warn]`;
     - `[data-sd-tbl-op=insert|delete|clear]`, `[data-sd-tline]`, `[data-sd-tbl-used]`, `[data-sd-tbl-desc]`, `[data-flag]`, `[data-play]`;
     - `[data-sd-reg-sids]`, `[data-sd-reg-voice]`, `[data-sd-reg-filter]`, `[data-sd-reg-v]`, `[data-sd-reg-bit]`, `[data-sd-reg-mode]`, `[data-sd-reg-route]`, `[data-sd-reg-gate]`, `[data-sd-reg-idle]`.
   - i18n keys `sd_cmd_tab` and `sd_cmd_wave_note`, which sit outside plan 0's `sd_cmd_0 … sd_cmd_f` range but inside the plan 3 `sd_cmd_*` family.
   - CSS classes: `ss-sd-ins-btn` (the button style shared by the plan 3 views), plus `ss-sd-ins-*`, `ss-sd-tbl-*`, `ss-sd-trow`, `ss-sd-tpos`, `ss-sd-tcell`, `ss-sd-tflag`, `ss-sd-nib`, `ss-sd-regs-*`, `ss-sd-adsr`, `ss-sd-hex` and `ss-sd-cmdref*`.

2. **What plan 3 needs from plan 2b:**
   - The panel calls `SynthStudioSidInstruments.create(v, [data-sd-side])` when the global exists.
   - Drawer tab buttons are `[data-sd-tab-btn="<id>"]`, with `aria-selected="true"` only while that tab is shown. Clicking an already open tab closes the drawer, as in the Tracker. "Go to table" clicks the button only when it is not selected.
   - The panel's root keydown handler runs in the bubble phase and honours `defaultPrevented`. The table grids call `preventDefault()` and `stopPropagation()` for the keys they handle.
   - Root-level `[data-sd-action]` click delegation ignores `ins-load` and `ins-save`.
   - The panel emits `song` after `apply`, undo, redo and loads. Plan 3 views refresh on it, and on each other's edits through an internal hub.
   - `selection.on` passes the changed keys. An array, Set or object is accepted; a missing value is treated as "all changed".
   - If 2b already registers `regs` itself, Task 5 step 3a is skipped and the wiring test accepts that form.

3. **Register decoding:** the register view decodes the raw bytes itself and does not use `model.decodeRegs`, because plan 0 leaves decodeRegs' units open (cutoff scale, and whether the clock argument is 1/2 or Hz). The Node test cross-checks `freq` and `wave.gate` with `decodeRegs`. PAL and NTSC clocks are 985248 and 1022727 Hz (plan 0 3a).

4. **Model behaviour the tests assume:**
   - `parseInstrument` throws `SidModelError` with code `unsupported_format` or `truncated` for non-GTI bytes (`bad_value` stays in `FORMAT_CODES` but plan 2a raises it only in `readInstrument`);
   - the panel's `v.apply` (plan 2b) catches model errors such as `table_full`, reports them itself (`sd_err_table_full`) and returns `false`, so the views add no second notice;
   - `v.apply` may throw or return `false`, and both are handled;
   - `noteName(0x9C)` is `'C-5'`;
   - `emptySong()` instruments and tables have the plan 0 shapes.

   If plan 2a differs, the Task 2 and Task 3 assertions show where.

5. **GoatTracker features not in this slice:**
   - Shift+Insert (`inserttable` mode 1), because the `insertTableRow` op has no mode;
   - table transposes and conversions (Shift+Q/A/W/S/L/N/O/R);
   - copy and paste of table rows;
   - instrument cut, copy, paste and smart paste;
   - Shift+Del (delete an instrument with its tabledata);
   - old-style vibrato parameter conversion (Shift+Enter on the vibrato field).

   These are candidates for a later round.

6. **Additions beyond GoatTracker:**
   - Backspace clears a table row.
   - Enter on a jump row follows the jump. GoatTracker's Enter goes back to the instrument for such rows; command rows F1–F4, FE, F9 and FA follow GoatTracker.
   - Rows that loop, jump or stop carry a glyph, and hovering a row shows its description.

7. **Test note:** it plays C-4 (0x90) on `selection.voice`. GoatTracker plays `FIRSTNOTE + octave*12`, but the ViewContext exposes no octave.

8. **Gate timer warning:** it uses `startTempo` of the selected subtune. It skips funktempo (F00/F01) and ignores the multiplier setting.

9. **i18n:** only `en` and `de` are written out in this plan; the maker translates the other 14 languages. All 16 lang files currently carry another session's uncommitted changes, so Task 4 may be blocked. Tasks 1–3 and 5 do not depend on it, and `p3I18n` is added only together with the keys. Run Task 4 when the files are clean.

10. **Bundle:** `synth-studio-sid.bundle.js` is rebuilt only in Task 5. Between Task 1 and Task 5, `npm run check:ui` reports it as outdated. That is expected.

11. **What plan 4 must do to reuse the register view:**
    - create it with `SynthStudioSidRegs.create(container, {tr, esc, analyser})` in `[data-sd-pl-regs]`;
    - call `setSidCount(info.sids)` after each load;
    - call `update(snap.regs, snap.clock)` for `player` snapshots;
    - call `refresh()` when the Player view becomes visible, and `dispose()` on teardown.

    The SID buttons appear only when `setSidCount` is above 1.

12. **No browser-test additions:** plan 0 assigns none to plan 3. A manual check for the controller:
    - open the SID tab and select instrument 01;
    - edit AD and watch the ADSR curve change;
    - "go to" the wave table, type `21 00`, and see the description;
    - play the pattern, and see the read markers and the moving register cards and scope;
    - save and load an `.ins`.

13. **Line numbers:** files created by plans 1 and 2b (the test file, the panel, the CSS) have no known line numbers at writing time. Every insertion point is found by an exact `Select-String` or anchor line given in the step.
