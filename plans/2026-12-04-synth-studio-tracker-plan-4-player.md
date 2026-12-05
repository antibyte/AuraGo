# Synth Studio Tracker — Plan 4: Player

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add the Tracker Player view. It opens every module the shipped engines read (libopenmpt, HivelyTracker; UADE comes in plan 5). It shows info, subsongs, a read-only pattern view, per-channel VU and an oscilloscope. It has transport, loop, Amiga filter and stereo separation, exports the current subsong as WAV, and offers Open in Editor and recent files.

**Architecture:**
- `SynthStudioTrackerHost.detectEngines(bytes, name)` returns the engine try order. It uses the libopenmpt probe (through the shared render Worker) and then the HVL/AHX magic. The pure part, `chooseEngines`, is where plan 5 adds `'uade'`.
- `synth-studio-tracker-player.js` is a UMD view module the panel creates through the ViewContext.
- Opening a file goes in two steps:
- it first checks the file in the Worker with `Renderer.info`, trying the engines in order. A failed open therefore leaves the live engine untouched, because `tk_load` empties the handle on failure;
- it then loads the file into the player's own LiveEngine with `ensureLive(engine, {owner: 'player'})`. Plan 2b keeps one LiveEngine per view owner (`editor`, `player`).
- Leaving the Player view stops the player's playback. The editor keeps its own engine and song, so nothing is reloaded. The player reloads its module only when its engine was lost (for example after a crash).

**Tech Stack:** Vanilla JS (UMD), AudioWorklet LiveEngine and AnalyserNode from plan 2a, classic render Worker, Canvas 2D, the desktop file API through `SynthStudioTrackerFiles`, Node `node:assert` tests, Go/rod browser test.

---

**Shared contracts:** This plan implements these plan 0 contracts:
- contract f: `detectEngines`;
- contract g: the `SynthStudioTrackerPlayer` view module;
- contract h: the player actions `pl-open`, `pl-play`, `pl-pause`, `pl-stop`, `pl-export` and `pl-open-editor`, and the `data-tk-peak` semantics on the player root;
- contract i: it reads `manifest.json` `engines.*.extensions`.

It adds `ViewContext.beforePlay`, `Host.chooseEngines` and the optional `{probe}` argument of `detectEngines` (see NOTES, Contract additions).

**Shell:** PowerShell 7. Start every command with `Set-Location C:\Users\Andi\Documents\repo\AuraGo\.worktrees\synth-tracker;`.

**Line numbers:** The files from plans 2a and 2b (`synth-studio-tracker-host.js`, `synth-studio-tracker.js`, the tracker bundle entry and the `// ---- Tracker end ----` marker) do not exist yet. Their insertion points are therefore given by search anchors from contract names, not line numbers.

## File structure

| Path | Action | Responsibility |
|---|---|---|
| `ui/js/desktop/apps/synth-studio-tracker-host.js` | Modify (new block above the final export; two names added to the export) | `chooseEngines`, `detectEngines` |
| `ui/js/desktop/apps/synth-studio-tracker-player.js` | Create | Player view: open, dispatch, info, subsongs, transport, seek, loop, filter, separation, pattern view, VU, scope, WAV export, Open in Editor, recent files, drag-and-drop |
| `ui/js/desktop/apps/synth-studio-tracker.js` | Modify (ViewContext literal) | `beforePlay` in the ViewContext; check the player wiring from contract g |
| `scripts/build-ui-bundles.js` | Modify (tracker bundle `parts`) | Player file directly before the panel entry |
| `ui/js/desktop/bundles/synth-studio-tracker.bundle.js` | Regenerate | `npm run build:ui` |
| `scripts/test-synth-studio-tracker.mjs` | Modify | Sections `p4DetectEngines`, `p4PlayerHelpers`, `p4PanelWiring`, `p4I18nKeys` |
| `ui/lang/desktop/{cs,da,de,el,en,es,fr,hi,it,ja,nl,no,pl,pt,sv,zh}.json` | Modify | 44 `synthStudio.tk_pl_*` keys |
| `ui/css/desktop-app-synth-studio-tracker.css` | Modify (append) | `/* ---- plan 4: player ---- */` |
| `ui/desktop_synth_studio_browser_test.go` | Modify (above `// ---- Tracker end ----`) | Open the self-built AHX in the Player, play it, wait for signal, check the info panel |
| `C:\disposable\tracker\p4\merge-i18n.mjs`, `C:\disposable\tracker\p4\tk-pl-i18n.json` | Create (outside the repo, not committed) | i18n merge helper and its data |

### Task 1: `detectEngines` in the host

**Files:**
- Modify: `ui/js/desktop/apps/synth-studio-tracker-host.js` (new block directly above the factory's final `return`; two names added to the returned API object)
- Modify: `scripts/test-synth-studio-tracker.mjs`
- Test: `scripts/test-synth-studio-tracker.mjs` (section `p4DetectEngines`)

- [ ] **Step 1: Write the failing test**

In `scripts/test-synth-studio-tracker.mjs`, insert this block directly above the line `async function main() {`. It reuses plan 1's `loadUmd`, `loadEngine`, `buildTestMod`, `buildTestAhx` and `NOT_A_MODULE`.

```js
// ---- plan 4: player ----
function p4LoadHost() {
  globalThis.SynthStudioTrackerAbi = Abi;
  globalThis.SynthStudioTrackerModel = loadUmd('ui/js/desktop/apps/synth-studio-tracker-model.js');
  const api = loadUmd('ui/js/desktop/apps/synth-studio-tracker-host.js');
  return Object.keys(api).length ? api : globalThis.SynthStudioTrackerHost;
}

async function p4DetectEngines() {
  const Host = p4LoadHost();
  const eng = await loadEngine('openmpt');
  const probe = (b) => eng.probe(b);
  const mod = buildTestMod();
  const ahx = buildTestAhx();
  assert.deepEqual(await Host.detectEngines(mod, 'smoke.mod', { probe }), ['openmpt'], 'MOD goes to libopenmpt');
  assert.deepEqual(await Host.detectEngines(ahx, 'tk.ahx', { probe }), ['hvl'], 'AHX goes to HivelyTracker');
  assert.deepEqual(await Host.detectEngines(NOT_A_MODULE, 'junk.bin', { probe }), [], 'junk has no engine');
  const down = () => { throw new Error('renderer down'); };
  assert.deepEqual(await Host.detectEngines(mod, 'smoke.mod', { probe: down }), ['openmpt'], 'a probe failure still tries libopenmpt');
  assert.deepEqual(await Host.detectEngines(ahx, 'tk.ahx', { probe: down }), ['hvl'], 'a probe failure keeps the HVL magic');
  assert.deepEqual(Host.chooseEngines(-1, ahx, 'tk.ahx'), ['hvl'], 'want-more-data counts as no libopenmpt match');
  await Host.detectEngines(mod, 'smoke.mod', { probe: (b) => { b.fill(0); return 1; } });
  assert.equal(mod[1080], 77, 'the probe gets a copy, the caller keeps its bytes');
}
```

Register it by inserting this line directly above `    console.log('synth-studio-tracker: all checks passed');`:

```js
  await p4DetectEngines();
```

- [ ] **Step 2: Run it and watch it fail**

Run: `Set-Location C:\Users\Andi\Documents\repo\AuraGo\.worktrees\synth-tracker; node scripts/test-synth-studio-tracker.mjs`
Expected: it fails with `TypeError: Host.detectEngines is not a function`.

- [ ] **Step 3: Impact analysis**

Run: `node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "renderer" --direction upstream --repo .`
Report the callers and the risk of the host's `renderer` entry. The new code calls `renderer` and sits in the same factory and export object. Warn on HIGH or CRITICAL.

Then confirm that the new names do not exist yet: `Select-String -Path ui\js\desktop\apps\*.js -Pattern 'detectEngines|chooseEngines'`
Expected: no matches.

- [ ] **Step 4: Implement**

In `ui/js/desktop/apps/synth-studio-tracker-host.js`, insert this block directly above the factory's final `return` statement, the one that returns the exported API object containing `renderer`:

```js
  // ---- engine detection (plan 4) --------------------------------------------------------------
  // Try order for a file: the libopenmpt probe first, then the HVL/AHX magic (spec 6). probeResult is
  // 1/0/-1 from tk_probe, or null when the probe itself failed (worker down): then libopenmpt is still
  // tried live. Plan 5 adds 'uade' here (after 'openmpt' as a fallback, and instead of the empty list).
  function chooseEngines(probeResult, bytes, name) {
      const TkAbi = globalThis.SynthStudioTrackerAbi;
      if (probeResult === 1) return ['openmpt'];
      if (TkAbi && TkAbi.isHvlBytes(bytes)) return ['hvl'];
      if (probeResult === null) return ['openmpt'];
      return [];
  }

  // detectEngines(bytes, name, {probe}?) -> Promise<string[]>. opts.probe replaces the Worker probe
  // (Node tests pass the openmpt engine's probe). The probe always gets a copy of the bytes.
  async function detectEngines(bytes, name, opts) {
      const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || 0);
      const probe = opts && typeof opts.probe === 'function'
          ? opts.probe
          : (b) => globalThis.SynthStudioTrackerHost.renderer().probe(b);
      let result = null;
      try { result = await probe(data.slice()); } catch (_err) { result = null; }
      return chooseEngines(typeof result === 'number' ? result : null, data, String(name || ''));
  }
```

Then add the two shorthand properties `chooseEngines` and `detectEngines` to that returned API object, next to `renderer`. For example, `renderer,` becomes `renderer, chooseEngines, detectEngines,`.

- [ ] **Step 5: Run the tests and watch them pass**

Run: `node scripts/test-synth-studio-tracker.mjs`
Expected: `synth-studio-tracker: all checks passed`.

- [ ] **Step 6: Graph check before commit**

Run: `git add ui/js/desktop/apps/synth-studio-tracker-host.js scripts/test-synth-studio-tracker.mjs; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .`
Expected: only these two files, with `partial` and `truncated` false. Re-run if either is true.

- [ ] **Step 7: Commit**

Run: `git commit -m "feat(tracker): detectEngines gives the player engine try order" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`

### Task 2: Player view module

**Files:**
- Create: `ui/js/desktop/apps/synth-studio-tracker-player.js`
- Modify: `scripts/test-synth-studio-tracker.mjs`
- Test: `scripts/test-synth-studio-tracker.mjs` (section `p4PlayerHelpers`)

- [ ] **Step 1: Write the failing test**

Insert directly above `async function main() {`:

```js
function p4LoadPlayer() {
  globalThis.SynthStudioTrackerAbi = Abi;
  const api = loadUmd('ui/js/desktop/apps/synth-studio-tracker-player.js');
  return Object.keys(api).length ? api : globalThis.SynthStudioTrackerPlayer;
}

function p4PlayerHelpers() {
  const P = p4LoadPlayer();
  const H = P.helpers;
  assert.equal(typeof P.create, 'function');
  assert.equal(P.MAX_SECONDS, 900);
  assert.equal(H.formatTime(0), '0:00');
  assert.equal(H.formatTime(75.4), '1:15');
  assert.equal(H.formatTime(3725), '62:05');
  assert.equal(H.formatTime(-1), '--:--');
  const manifest = { engines: { openmpt: { extensions: ['mod', 'XM', 'it'] }, hvl: { extensions: ['ahx', 'hvl', 'thx'] } } };
  assert.deepEqual(H.manifestExtensions(manifest), ['ahx', 'hvl', 'it', 'mod', 'thx', 'xm']);
  assert.equal(H.uploadAccept(manifest), '.ahx,.hvl,.it,.mod,.thx,.xm');
  assert.deepEqual(H.manifestExtensions(null), []);
  const sel = H.splitSelection([{ name: 'smpl.song' }, { name: 'Song.MOD' }, { name: 'notes.txt' }], ['mod']);
  assert.equal(sel.main.name, 'Song.MOD');
  assert.deepEqual(sel.companions.map((f) => f.name), ['smpl.song', 'notes.txt']);
  assert.equal(H.splitSelection([{ name: 'a.bin' }, { name: 'b.bin' }], ['mod']).main.name, 'a.bin');
  assert.equal(H.splitSelection([{ name: 'smpl.x' }, { name: 'mdat.x' }], ['mdat']).main.name, 'mdat.x');
  assert.equal(H.splitSelection([], ['mod']).main, null);
  const C = Abi.CTL;
  assert.deepEqual(H.ctlPairs('openmpt', { loop: false, filter: 2, separation: 150 }), [[C.AMIGA_FILTER, 2], [C.STEREO_SEPARATION, 150]]);
  assert.deepEqual(H.ctlPairs('hvl', { loop: true, filter: 2, separation: 150 }), [[C.STEREO_SEPARATION, 150]]);
  assert.equal(H.exportName('Song.MOD', 0, 1), 'Song.wav');
  assert.equal(H.exportName('mdat.tune', 2, 5), 'mdat-3.wav');
}
```

Register it directly above `    console.log('synth-studio-tracker: all checks passed');`:

```js
  await p4PlayerHelpers();
```

- [ ] **Step 2: Run it and watch it fail**

Run: `node scripts/test-synth-studio-tracker.mjs`
Expected: it fails with `ENOENT: no such file or directory, open 'ui/js/desktop/apps/synth-studio-tracker-player.js'`.

- [ ] **Step 3: Write the player module**

Create `ui/js/desktop/apps/synth-studio-tracker-player.js`:

```js
// SPDX-License-Identifier: MIT
// Synth Studio Tracker, Player view (plan 4). Opens every module the shipped engines read, shows its info,
// subsongs, a read-only pattern view (libopenmpt), per-channel VU and an oscilloscope, and exports the
// current subsong as WAV. Contract (plan 0, g): SynthStudioTrackerPlayer.create(viewCtx, container) ->
// {open(bytes, name, {path, files}), stop(), dispose()}.
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  else root.SynthStudioTrackerPlayer = api;
})(typeof globalThis !== 'undefined' ? globalThis : window, function (root) {
  'use strict';

  const MAX_SECONDS = 900; // spec 6: non-looping playback and WAV export stop after 15 minutes
  const MAX_FILE_BYTES = 32 * 1024 * 1024;
  const PEAK_LEVEL = 0.01;
  const PEAK_HOLD_MS = 100;
  const ORDER_MARKER = 65534; // tk_get_order_pattern: 65534 skip, 65535 stop
  const FILTER_KEYS = ['tk_pl_filter_off', 'tk_pl_filter_auto', 'tk_pl_filter_a500', 'tk_pl_filter_a1200', 'tk_pl_filter_unfiltered'];
  const FALLBACK_ENGINES = ['openmpt', 'hvl'];

  const abi = () => root.SynthStudioTrackerAbi;
  const copy = (b) => (b instanceof Uint8Array ? b.slice() : new Uint8Array(b || 0).slice());
  const pad = (n) => String(Math.max(0, n | 0)).padStart(2, '0');

  // ---- pure helpers (Node-tested: scripts/test-synth-studio-tracker.mjs, p4PlayerHelpers) ----------

  function formatTime(seconds) {
      if (typeof seconds !== 'number' || !isFinite(seconds) || seconds < 0) return '--:--';
      const s = Math.floor(seconds);
      return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  }

  function manifestExtensions(manifest) {
      const out = new Set();
      const engines = (manifest && manifest.engines) || {};
      for (const name of Object.keys(engines)) {
          for (const ext of (engines[name] && engines[name].extensions) || []) {
              const e = String(ext).toLowerCase().replace(/^\./, '');
              if (e) out.add(e);
          }
      }
      return Array.from(out).sort();
  }

  function uploadAccept(manifest) {
      return manifestExtensions(manifest).map((e) => '.' + e).join(',');
  }

  // A module name either ends in a known extension (song.mod) or starts with a known Amiga prefix (mdat.song).
  function isModuleName(name, extensions) {
      const n = String(name || '').toLowerCase();
      const last = n.lastIndexOf('.');
      const first = n.indexOf('.');
      return (last > 0 && extensions.includes(n.slice(last + 1))) || (first > 0 && extensions.includes(n.slice(0, first)));
  }

  // Several selected files: the first one that looks like a module is played, the rest are companions
  // (UADE multi-file formats, plan 5).
  function splitSelection(list, extensions) {
      const files = Array.isArray(list) ? list.filter(Boolean) : [];
      if (!files.length) return { main: null, companions: [] };
      const exts = (extensions || []).map((e) => String(e).toLowerCase());
      const main = files.find((f) => isModuleName(f.name, exts)) || files[0];
      return { main, companions: files.filter((f) => f !== main) };
  }

  // The control values the live engine and the WAV export share. LOOP is not included: the live engine
  // gets the toggle, the render Worker always renders once.
  function ctlPairs(engine, settings) {
      const CTL = abi().CTL;
      const pairs = [];
      if (engine !== 'hvl') pairs.push([CTL.AMIGA_FILTER, settings.filter | 0]);
      pairs.push([CTL.STEREO_SEPARATION, settings.separation | 0]);
      return pairs;
  }

  function exportName(name, subsong, subsongs) {
      const base = String(name || 'module').replace(/\.[^.]*$/, '') || 'module';
      return base + (subsongs > 1 ? '-' + (subsong + 1) : '') + '.wav';
  }

  let manifestPromise = null;
  function loadManifest(host) {
      if (!manifestPromise) {
          manifestPromise = Promise.resolve()
              .then(() => root.fetch(host.versioned(host.ASSETS.manifest)))
              .then((res) => (res.ok ? res.json() : null))
              .catch(() => null)
              .then((m) => { if (!m) manifestPromise = null; return m; });
      }
      return manifestPromise;
  }

  // ---- the view ---------------------------------------------------------------------------------------

  function create(viewCtx, container) {
      const v = viewCtx;
      const tr = v.tr;
      const esc = v.esc;
      const host = v.host;
      const files = v.files;
      const life = new AbortController();
      const sig = life.signal;
      const offs = [];
      const settings = { loop: false, filter: 1, separation: 100 };
      const patternCache = new Map();
      let disposed = false;
      let current = null;      // {bytes, name, path, files, engine, info}
      let owns = false;        // true while the panel's LiveEngine holds the player's module
      let playing = false;
      let busy = false;
      let exporting = false;
      let leaveAfterLoad = false;
      let snap = null;
      let seeking = false;
      let shownPattern = -1;
      let patternToken = 0;
      let rowEls = [];
      let markedRow = -1;
      let raf = 0;
      let lastLoud = 0;
      let scopeBuf = null;
      let scopeColor = '';

      const T = (key) => esc(tr(key));
      const on = (target, type, fn) => target.addEventListener(type, fn, { signal: sig });
      const el = document.createElement('div');
      el.className = 'ss-tk-player';
      el.dataset.tkPlState = 'empty';
      el.dataset.tkPeak = '0';
      el.innerHTML = `
          <div class="ss-tk-pl-bar">
              <button type="button" class="ss-tk-pl-key" data-tk-action="pl-open">${T('tk_pl_open')}</button>
              <button type="button" class="ss-tk-pl-key" data-tk-action="pl-upload">${T('tk_pl_upload')}</button>
              <select class="ss-tk-pl-recent" data-tk-pl="recent" aria-label="${T('tk_pl_recent')}"></select>
              <span class="ss-tk-pl-sep" aria-hidden="true"></span>
              <button type="button" class="ss-tk-pl-key" data-tk-action="pl-play" disabled><span class="ss-tk-pl-led" aria-hidden="true"></span>${T('tk_pl_play')}</button>
              <button type="button" class="ss-tk-pl-key" data-tk-action="pl-pause" disabled>${T('tk_pl_pause')}</button>
              <button type="button" class="ss-tk-pl-key" data-tk-action="pl-stop" disabled>${T('tk_pl_stop')}</button>
              <label class="ss-tk-pl-check"><input type="checkbox" data-tk-pl="loop">${T('tk_pl_loop')}</label>
              <span class="ss-tk-pl-sep" aria-hidden="true"></span>
              <button type="button" class="ss-tk-pl-key" data-tk-action="pl-export" disabled>${T('tk_pl_export')}</button>
              <button type="button" class="ss-tk-pl-key" data-tk-action="pl-open-editor" disabled>${T('tk_pl_open_editor')}</button>
          </div>
          <p class="ss-tk-pl-status" data-tk-pl="status" role="status" aria-live="polite">${T('tk_pl_drop')}</p>
          <div class="ss-tk-pl-main">
              <section class="ss-tk-pl-panel ss-tk-pl-info-panel">
                  <dl class="ss-tk-pl-info">
                      <dt>${T('tk_pl_title')}</dt><dd data-tk-pl-info="title">-</dd>
                      <dt>${T('tk_pl_format')}</dt><dd data-tk-pl-info="type">-</dd>
                      <dt>${T('tk_pl_tracker')}</dt><dd data-tk-pl-info="tracker">-</dd>
                      <dt>${T('tk_pl_artist')}</dt><dd data-tk-pl-info="artist">-</dd>
                      <dt>${T('tk_pl_engine')}</dt><dd data-tk-pl-info="engine">-</dd>
                      <dt>${T('tk_pl_channels')}</dt><dd data-tk-pl-info="channels">-</dd>
                      <dt>${T('tk_pl_duration')}</dt><dd data-tk-pl-info="duration">-</dd>
                  </dl>
                  <label class="ss-tk-pl-field">${T('tk_pl_subsong')}<select data-tk-pl="subsong" disabled></select></label>
                  <h4>${T('tk_pl_message')}</h4>
                  <pre class="ss-tk-pl-message" data-tk-pl-info="message"></pre>
                  <h4 data-tk-pl="names-title">${T('tk_pl_samples')}</h4>
                  <ol class="ss-tk-pl-names" data-tk-pl-info="names"></ol>
              </section>
              <section class="ss-tk-pl-panel ss-tk-pl-deck">
                  <div class="ss-tk-pl-readout"><span data-tk-pl="time">--:-- / --:--</span><span data-tk-pl="pos"></span></div>
                  <input type="range" class="ss-tk-pl-seek" data-tk-pl="seek" min="0" max="1" step="0.1" value="0" aria-label="${T('tk_pl_seek')}" hidden>
                  <div class="ss-tk-pl-settings">
                      <label class="ss-tk-pl-field">${T('tk_pl_filter')}<select data-tk-pl="filter">${FILTER_KEYS.map((k, i) => '<option value="' + i + '">' + T(k) + '</option>').join('')}</select></label>
                      <label class="ss-tk-pl-field">${T('tk_pl_separation')}<input type="range" data-tk-pl="separation" min="0" max="200" step="5" value="100"><output data-tk-pl="separation-out">100%</output></label>
                  </div>
                  <canvas class="ss-tk-pl-scope" data-tk-pl="scope" width="640" height="96" role="img" aria-label="${T('tk_pl_scope')}"></canvas>
                  <div class="ss-tk-pl-vu" data-tk-pl="vu" role="img" aria-label="${T('tk_pl_vu')}"></div>
                  <h4>${T('tk_pl_patterns')}</h4>
                  <div class="ss-tk-pl-pattern" data-tk-pl="pattern" tabindex="0"><p class="ss-tk-pl-empty">${T('tk_pl_no_patterns')}</p></div>
              </section>
          </div>`;
      container.appendChild(el);
      const pl = (name) => el.querySelector('[data-tk-pl="' + name + '"]');
      const infoEl = (name) => el.querySelector('[data-tk-pl-info="' + name + '"]');
      const act = (name) => el.querySelector('[data-tk-action="' + name + '"]');
      pl('filter').value = String(settings.filter);

      function say(text, tone) {
          const s = pl('status');
          s.textContent = text || '';
          if (tone) s.dataset.tone = tone;
          else delete s.dataset.tone;
      }

      function sync() {
          if (disposed) return;
          const has = !!current;
          el.dataset.tkPlState = busy ? 'loading' : !has ? 'empty' : playing ? 'playing' : 'ready';
          act('pl-open').disabled = busy;
          act('pl-upload').disabled = busy;
          act('pl-play').disabled = !has || busy || playing;
          act('pl-play').classList.toggle('is-on', playing);
          act('pl-pause').disabled = !has || busy || !playing;
          act('pl-stop').disabled = !has || busy;
          act('pl-export').disabled = !has || busy || exporting;
          act('pl-open-editor').disabled = !has || busy || !current.info.editable;
          pl('subsong').disabled = !has || busy || current.info.subsongs <= 1;
          pl('filter').disabled = has && current.engine === 'hvl';
      }

      function settle() {
          busy = false;
          sync();
          if (leaveAfterLoad && !disposed) {
              leaveAfterLoad = false;
              release();
          }
      }

      async function knownEngines() {
          const m = await loadManifest(host);
          return m && m.engines ? Object.keys(m.engines) : FALLBACK_ENGINES;
      }

      function applyCtls(live, engine) {
          const CTL = abi().CTL;
          live.setCtl(CTL.LOOP, settings.loop ? 1 : 0);
          live.setCtl(CTL.MAX_SECONDS, MAX_SECONDS);
          for (const [ctl, value] of ctlPairs(engine, settings)) live.setCtl(ctl, value);
      }

      // Loads entry into the panel's LiveEngine for entry.engine; resolves the live TrackerInfo.
      async function loadLive(entry) {
          owns = false;
          const live = await v.ensureLive(entry.engine, { owner: 'player' });
          await live.ready;
          if (disposed) return null;
          const info = await live.load(copy(entry.bytes), { flags: 0, name: entry.name, files: entry.files, play: false });
          applyCtls(live, entry.engine);
          owns = true;
          playing = false;
          snap = null;
          patternCache.clear();
          return info;
      }

      async function open(bytes, name, opts) {
          if (disposed || busy) return false;
          const o = opts || {};
          const data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || 0);
          const label = String(name || 'module');
          if (data.length > MAX_FILE_BYTES) { say(tr('tk_pl_err_too_large', { name: label }), 'error'); return false; }
          const companions = Array.isArray(o.files) ? o.files.filter((f) => f && f.name && f.bytes) : [];
          busy = true;
          sync();
          if (v.view() !== 'player') v.setView('player');
          say(tr('tk_pl_loading', { name: label }));
          let engine = '';
          try {
              const engines = await host.detectEngines(data, label);
              const rend = host.renderer();
              let engineFailures = 0;
              // Validate in the render Worker first: a failed tk_load empties the live handle, and spec 11
              // says nothing else changes when a file cannot be opened.
              for (const e of engines) {
                  try {
                      await rend.info({ engine: e, bytes: copy(data), flags: 0, files: companions, name: label });
                      engine = e;
                      break;
                  } catch (err) {
                      if (err && err.code === 10) engineFailures++;
                  }
              }
              if (disposed) return false;
              if (!engine) {
                  if (engines.length && engineFailures === engines.length) say(tr('tk_pl_err_engine', { engine: engines.join(', ') }), 'error');
                  else say(tr('tk_pl_err_unsupported', { name: label, engines: (engines.length ? engines : await knownEngines()).join(', ') }), 'error');
                  return false;
              }
              if (playing) stop();
              const entry = { bytes: data, name: label, path: String(o.path || ''), files: companions, engine, info: null };
              entry.info = await loadLive(entry);
              if (disposed || !entry.info) return false;
              current = entry;
              if (entry.path) files.recent.add(entry.path, entry.name);
              renderRecent();
              renderInfo();
              const missing = entry.info.missing || [];
              if (missing.length) say(tr('tk_pl_missing', { names: missing.join(', ') }), 'error');
              else say(entry.name);
              return true;
          } catch (_err) {
              if (!disposed) say(tr('tk_pl_err_engine', { engine: engine || '-' }), 'error');
              return false;
          } finally {
              settle();
          }
      }

      // Back in the Player view: reload the module only if the player's engine was lost (crash or engine switch).
      async function reclaim() {
          if (!current || owns || busy || disposed) return;
          busy = true;
          sync();
          try {
              const info = await loadLive(current);
              if (info && current) { current.info = info; renderInfo(); }
          } catch (_err) {
              if (!disposed && current) say(tr('tk_pl_err_engine', { engine: current.engine }), 'error');
          } finally {
              settle();
          }
      }

      // Leaving the Player view: stop the player's own LiveEngine. The editor has its own (plan 2b), so the
      // player keeps its module loaded and `owns` stays true.
      async function release() {
          if (!owns || disposed) return;
          playing = false;
          sync();
          const live = v.live('player');
          if (live) live.stop();
      }

      function onView() {
          if (v.view() === 'player') { leaveAfterLoad = false; if (!v.live('player')) owns = false; reclaim(); }
          else if (busy) leaveAfterLoad = true;
          else release();
      }

      async function play() {
          if (!current || busy) return;
          if (!v.live('player')) { owns = false; await reclaim(); }
          const live = owns ? v.live('player') : null;
          if (!live) return;
          if (typeof v.beforePlay === 'function') v.beforePlay();
          live.play();
          playing = true;
          sync();
          startScope();
      }

      function pause() {
          const live = owns ? v.live('player') : null;
          if (live) live.pause();
          playing = false;
          sync();
      }

      function stop() {
          const live = owns ? v.live('player') : null;
          if (live) live.stop();
          playing = false;
          sync();
      }

      // ---- info, position, VU, patterns -------------------------------------------------------------

      function renderDuration() {
          const info = current.info;
          infoEl('duration').textContent = formatTime(info.duration);
          pl('seek').max = String(info.duration > 0 ? info.duration : 1);
      }

      function renderInfo() {
          const info = current.info;
          const set = (k, val) => { infoEl(k).textContent = val === '' || val === undefined || val === null ? '-' : String(val); };
          set('title', info.title || current.name);
          set('type', info.typeLong || info.type);
          set('tracker', info.tracker);
          set('artist', info.artist);
          set('engine', info.engine);
          set('channels', info.channels);
          renderDuration();
          infoEl('message').textContent = info.message || '';
          const useInstruments = (info.instrumentNames || []).some(Boolean);
          pl('names-title').textContent = tr(useInstruments ? 'tk_pl_instruments' : 'tk_pl_samples');
          const names = useInstruments ? info.instrumentNames : (info.sampleNames || []);
          infoEl('names').innerHTML = names.map((n) => '<li>' + esc(n) + '</li>').join('');
          const subNames = info.subsongNames || [];
          pl('subsong').innerHTML = Array.from({ length: Math.max(1, info.subsongs) }, (_, i) =>
              '<option value="' + i + '">' + (i + 1) + (subNames[i] ? ' ' + esc(subNames[i]) : '') + '</option>').join('');
          pl('subsong').value = String(Math.max(0, info.subsong | 0));
          pl('seek').hidden = !info.seekable;
          pl('seek').value = '0';
          pl('vu').innerHTML = '<i></i>'.repeat(Math.min(64, Math.max(0, info.channels | 0)));
          pl('time').textContent = formatTime(0) + ' / ' + formatTime(info.duration);
          pl('pos').textContent = '';
          el.dataset.tkPlEngine = info.engine;
          shownPattern = -1;
          rowEls = [];
          markedRow = -1;
          const box = pl('pattern');
          box.innerHTML = info.engine === 'openmpt' ? '' : '<p class="ss-tk-pl-empty">' + T('tk_pl_no_patterns') + '</p>';
          const first = info.engine === 'openmpt' ? (info.orders || []).find((p) => p < ORDER_MARKER) : undefined;
          if (first !== undefined) showPattern(first);
          sync();
      }

      function renderPosition(s) {
          const info = current.info;
          if (!seeking) pl('time').textContent = formatTime(s.seconds) + ' / ' + formatTime(info.duration);
          pl('pos').textContent = 'POS ' + pad(s.order) + (s.pattern >= 0 ? ' PAT ' + pad(s.pattern) : '') + ' ROW ' + pad(s.row);
          if (!seeking && info.seekable) pl('seek').value = String(Math.max(0, s.seconds));
      }

      function renderVu(vu) {
          const bars = pl('vu').children;
          for (let c = 0; c < bars.length; c++) {
              const l = vu && vu.length > c * 2 ? vu[c * 2] : 0;
              const r = vu && vu.length > c * 2 + 1 ? vu[c * 2 + 1] : 0;
              bars[c].style.setProperty('--ss-tk-v', Math.min(1, Math.sqrt(Math.max(0, l, r))).toFixed(3));
          }
      }

      function markRow(row) {
          if (row === markedRow) return;
          if (rowEls[markedRow]) rowEls[markedRow].classList.remove('is-current');
          markedRow = row;
          const r = rowEls[row];
          if (!r) return;
          r.classList.add('is-current');
          const box = pl('pattern');
          box.scrollTop = Math.max(0, r.offsetTop - (box.clientHeight - r.offsetHeight) / 2);
      }

      async function showPattern(p) {
          shownPattern = p;
          const token = ++patternToken;
          let rows = patternCache.get(p);
          if (!rows) {
              const live = owns ? v.live('player') : null;
              if (!live) return;
              try { rows = await live.patternText(p); } catch (_err) { rows = []; }
              if (disposed || token !== patternToken) return;
              patternCache.set(p, rows);
          }
          const box = pl('pattern');
          box.innerHTML = rows.map((cells, r) => '<div class="ss-tk-pl-row" data-row="' + r + '"><span class="ss-tk-pl-rn">' + pad(r) + '</span>'
              + cells.map((c) => '<span>' + esc(c) + '</span>').join('') + '</div>').join('');
          rowEls = Array.from(box.children);
          markedRow = -1;
          markRow(snap ? snap.row : 0);
      }

      function followPattern(s) {
          if (!current || current.engine !== 'openmpt') return;
          const p = s.pattern >= 0 ? s.pattern : (current.info.orders || [])[s.order];
          if (typeof p !== 'number' || p < 0 || p >= ORDER_MARKER) return;
          if (p !== shownPattern) showPattern(p);
          else markRow(s.row);
      }

      function onSnap(s, owner) {
          if (owner !== 'player' || !owns || !s || !current || disposed) return;
          snap = s;
          const was = playing;
          playing = !!s.playing;
          if (was !== playing) { sync(); if (playing) startScope(); }
          renderPosition(s);
          renderVu(s.vu);
          followPattern(s);
      }

      // ---- oscilloscope and peak (the player's own data-tk-peak, plan 0 h semantics) -----------------

      function drawScope(analyser, now) {
          const n = analyser.fftSize;
          if (!scopeBuf || scopeBuf.length !== n) scopeBuf = new Float32Array(n);
          analyser.getFloatTimeDomainData(scopeBuf);
          let peak = 0;
          for (let i = 0; i < n; i++) { const a = Math.abs(scopeBuf[i]); if (a > peak) peak = a; }
          if (peak > PEAK_LEVEL) lastLoud = now;
          const cv = pl('scope');
          const g = cv.getContext('2d');
          if (!g) return;
          if (!scopeColor) scopeColor = root.getComputedStyle(cv).color || '#86f3df';
          const w = cv.width;
          const h = cv.height;
          g.clearRect(0, 0, w, h);
          g.strokeStyle = scopeColor;
          g.lineWidth = 1.5;
          g.beginPath();
          for (let x = 0; x < w; x++) {
              const y = h / 2 - scopeBuf[Math.floor((x / w) * n)] * (h / 2) * 0.9;
              if (x) g.lineTo(x, y);
              else g.moveTo(x, y);
          }
          g.stroke();
      }

      function startScope() {
          if (raf || disposed) return;
          const tick = () => {
              raf = 0;
              if (disposed) return;
              const live = owns ? v.live('player') : null;
              const now = root.performance.now();
              if (live && live.analyser) drawScope(live.analyser, now);
              const loud = now - lastLoud <= PEAK_HOLD_MS;
              el.dataset.tkPeak = loud ? '1' : '0';
              if (playing || loud) raf = root.requestAnimationFrame(tick);
          };
          raf = root.requestAnimationFrame(tick);
      }

      // ---- files: desktop dialog, upload, drop, recent ----------------------------------------------

      async function pickDesktop() {
          const exts = manifestExtensions(await loadManifest(host));
          let list = null;
          try {
              list = await files.pickOpen({ multiple: true, extensions: exts.length ? exts : undefined, filterLabel: tr('tk_pl_modules') });
          } catch (_err) {
              say(tr('tk_pl_err_read', { name: '-' }), 'error');
              return;
          }
          if (!list || !list.length || disposed) return;
          const { main, companions } = splitSelection(list, exts);
          await open(main.bytes, main.name, { path: main.path, files: companions.map((f) => ({ name: f.name, bytes: f.bytes })) });
      }

      async function pickUpload() {
          const m = await loadManifest(host);
          let list = null;
          try { list = await files.upload({ multiple: true, accept: uploadAccept(m) }); } catch (_err) { list = null; }
          if (!list || !list.length || disposed) return;
          const { main, companions } = splitSelection(list, manifestExtensions(m));
          await open(main.bytes, main.name, { files: companions });
      }

      function renderRecent() {
          const sel = pl('recent');
          const list = files.recent.list();
          sel.innerHTML = '<option value="">' + T('tk_pl_recent') + '</option>'
              + list.map((r, i) => '<option value="' + i + '">' + esc(r.name || r.path) + '</option>').join('')
              + (list.length ? '<option value="clear">' + T('tk_pl_recent_clear') + '</option>' : '');
          sel.value = '';
          sel.disabled = !list.length;
      }

      async function openRecent(value) {
          if (value === '') return;
          if (value === 'clear') { files.recent.clear(); renderRecent(); return; }
          const entry = files.recent.list()[Number(value)];
          if (!entry) return;
          const name = entry.name || String(entry.path).split('/').pop();
          let bytes;
          try { bytes = await files.read(entry.path); } catch (_err) { say(tr('tk_pl_err_read', { name }), 'error'); return; }
          await open(bytes, name, { path: entry.path });
      }

      // ---- export and hand-over -----------------------------------------------------------------------

      async function exportWav() {
          if (!current || exporting) return;
          const entry = current;
          const subsong = Math.max(0, snap && owns ? snap.subsong | 0 : entry.info.subsong | 0);
          exporting = true;
          sync();
          say(tr('tk_pl_exporting'));
          try {
              const out = await host.renderer().render({
                  engine: entry.engine, bytes: copy(entry.bytes), flags: 0, subsong, maxSeconds: MAX_SECONDS,
                  ctl: ctlPairs(entry.engine, settings), files: entry.files, name: entry.name
              });
              const wav = new Uint8Array(out.wav);
              const fileName = exportName(entry.name, subsong, entry.info.subsongs);
              if (v.readonly()) {
                  files.download(fileName, wav, 'audio/wav');
                  say(tr('tk_pl_exported', { name: fileName }));
              } else {
                  const target = await files.pickSave({ defaultName: fileName, extension: 'wav' });
                  if (!target) { say(''); return; }
                  await files.write(target, wav);
                  say(tr('tk_pl_exported', { name: String(target).split('/').pop() }));
              }
          } catch (_err) {
              if (!disposed) say(tr('tk_pl_err_export'), 'error');
          } finally {
              exporting = false;
              sync();
          }
      }

      async function openInEditor() {
          if (!current || !current.info.editable) return;
          const entry = current;
          stop();
          v.setView('editor');
          await v.openBytes(entry.bytes.slice(), entry.name, { view: 'editor' });
      }

      // ---- wiring ---------------------------------------------------------------------------------------

      on(el, 'click', (e) => {
          const b = e.target.closest('[data-tk-action]');
          if (!b || !el.contains(b) || b.disabled) return;
          const a = b.dataset.tkAction;
          if (a === 'pl-open') pickDesktop();
          else if (a === 'pl-upload') pickUpload();
          else if (a === 'pl-play') play();
          else if (a === 'pl-pause') pause();
          else if (a === 'pl-stop') stop();
          else if (a === 'pl-export') exportWav();
          else if (a === 'pl-open-editor') openInEditor();
      });
      on(pl('recent'), 'change', () => { const value = pl('recent').value; pl('recent').value = ''; openRecent(value); });
      on(pl('loop'), 'change', () => {
          settings.loop = pl('loop').checked;
          const live = owns ? v.live('player') : null;
          if (live) live.setCtl(abi().CTL.LOOP, settings.loop ? 1 : 0);
      });
      on(pl('filter'), 'change', () => {
          settings.filter = Number(pl('filter').value);
          const live = owns ? v.live('player') : null;
          if (live && current && current.engine !== 'hvl') live.setCtl(abi().CTL.AMIGA_FILTER, settings.filter);
      });
      on(pl('separation'), 'input', () => {
          settings.separation = Number(pl('separation').value);
          pl('separation-out').textContent = settings.separation + '%';
          const live = owns ? v.live('player') : null;
          if (live) live.setCtl(abi().CTL.STEREO_SEPARATION, settings.separation);
      });
      on(pl('seek'), 'input', () => {
          seeking = true;
          if (current) pl('time').textContent = formatTime(Number(pl('seek').value)) + ' / ' + formatTime(current.info.duration);
      });
      on(pl('seek'), 'change', () => {
          seeking = false;
          const live = owns ? v.live('player') : null;
          if (live) live.seek(Number(pl('seek').value));
      });
      on(pl('subsong'), 'change', async () => {
          const live = owns ? v.live('player') : null;
          if (!live || !current) return;
          live.selectSubsong(Number(pl('subsong').value));
          shownPattern = -1;
          try {
              const info = await live.info();
              if (current && owns) { current.info = info; renderDuration(); }
          } catch (_err) { /* keep the previous info */ }
      });
      // A drop on the player is the player's: the panel's own drop handler (editor) must not see it too.
      on(el, 'drop', (e) => e.stopPropagation());
      const offDrop = files.onDrop(el, async (list) => {
          if (!list || !list.length || disposed) return;
          const m = await loadManifest(host);
          const { main, companions } = splitSelection(list, manifestExtensions(m));
          await open(main.bytes, main.name, { files: companions });
      });
      offs.push(v.on('snapshot', onSnap));
      offs.push(v.on('view', onView));

      function dispose() {
          if (disposed) return;
          if (owns) { const live = v.live('player'); if (live) live.stop(); }
          disposed = true;
          if (raf) root.cancelAnimationFrame(raf);
          raf = 0;
          life.abort();
          for (const off of offs) if (typeof off === 'function') off();
          if (typeof offDrop === 'function') offDrop();
          owns = false;
          current = null;
          el.remove();
      }
      if (v.signal) v.signal.addEventListener('abort', dispose, { once: true });

      renderRecent();
      sync();
      loadManifest(host);
      return { open, stop, dispose };
  }

  return {
      create,
      MAX_SECONDS,
      helpers: { formatTime, manifestExtensions, uploadAccept, splitSelection, ctlPairs, exportName }
  };
});
```

- [ ] **Step 4: Run the tests and watch them pass**

Run: `node scripts/test-synth-studio-tracker.mjs`
Expected: `synth-studio-tracker: all checks passed`.

- [ ] **Step 5: Check the file size**

Run: `(Get-Content ui\js\desktop\apps\synth-studio-tracker-player.js).Count`
Expected: a number below 800 (about 560).

- [ ] **Step 6: Graph check before commit**

Run: `git add ui/js/desktop/apps/synth-studio-tracker-player.js scripts/test-synth-studio-tracker.mjs; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .`
Expected: only these two files, with `partial` and `truncated` false.

- [ ] **Step 7: Commit**

Run: `git commit -m "feat(tracker): player view module" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`

### Task 3: Panel wiring and bundle

**Files:**
- Modify: `ui/js/desktop/apps/synth-studio-tracker.js` (ViewContext object literal)
- Modify: `scripts/build-ui-bundles.js` (tracker bundle `parts`)
- Regenerate: `ui/js/desktop/bundles/synth-studio-tracker.bundle.js`
- Modify: `scripts/test-synth-studio-tracker.mjs`
- Test: `scripts/test-synth-studio-tracker.mjs` (section `p4PanelWiring`)

- [ ] **Step 1: Write the failing test**

Insert directly above `async function main() {`:

```js
function p4PanelWiring() {
  const read = (f) => fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
  const panel = read('ui/js/desktop/apps/synth-studio-tracker.js');
  assert.match(panel, /SynthStudioTrackerPlayer/, 'the panel creates the player when its global exists');
  assert.match(panel, /beforePlay\s*:/, 'the ViewContext exposes beforePlay');
  const bundles = read('scripts/build-ui-bundles.js');
  const player = bundles.indexOf("'ui/js/desktop/apps/synth-studio-tracker-player.js'");
  const panelAt = bundles.indexOf("'ui/js/desktop/apps/synth-studio-tracker.js'");
  assert.ok(player > 0 && panelAt > player, 'the player sits directly before the panel in the tracker bundle');
}
```

Register it directly above `    console.log('synth-studio-tracker: all checks passed');`:

```js
  await p4PanelWiring();
```

- [ ] **Step 2: Run it and watch it fail**

Run: `node scripts/test-synth-studio-tracker.mjs`
Expected: an `AssertionError`, either `the ViewContext exposes beforePlay` (plan 2b did not add it) or `the player sits directly before the panel in the tracker bundle`.

- [ ] **Step 3: Check the player wiring from plan 2b (contract g)**

Run: `Select-String -Path ui\js\desktop\apps\synth-studio-tracker.js -Pattern 'SynthStudioTrackerPlayer|player\??\.(open|stop|dispose)\('`
Expected: four kinds of match, because plan 2b implements contract g ("the panel calls a module only if its global exists"):
- the guarded `SynthStudioTrackerPlayer.create(<viewCtx>, <player container>)`;
- `.open(` inside `openBytes` for `view: 'player'`;
- `.stop()` inside the panel's `stop()`;
- `.dispose()` inside the panel's `dispose()`.

If one is missing, add it inside the named panel function. Use the panel's own variable names for the ViewContext object, the player-view container element and the `openBytes` arguments:

```js
// in create(), after the ViewContext object exists:
const player = root.SynthStudioTrackerPlayer ? root.SynthStudioTrackerPlayer.create(viewCtx, playerContainer) : null;
// in openBytes(bytes, name, o), for the player view:
if (o && o.view === 'player' && player) { setView('player'); return player.open(bytes, name, { path: o.path || '', files: o.files || [] }); }
// in stop():
if (player) player.stop();
// in dispose():
if (player) player.dispose();
```

- [ ] **Step 4: Impact analysis for the panel's `create`**

Run: `node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "create" --direction upstream --repo .`
Read the entry whose file is `ui/js/desktop/apps/synth-studio-tracker.js`. Report its callers (expected: `ensureTracker` in `synth-studio.js`) and the risk. Warn on HIGH or CRITICAL.

If the result is `UNKNOWN`, confirm with `Select-String -Path ui\js\desktop\apps\synth-studio.js -Pattern 'SynthStudioTracker\.create'`. Expected: one match.

- [ ] **Step 5: Add `beforePlay` to the ViewContext**

Skip this step if Step 2 failed only on the bundle assertion, because then `beforePlay:` already exists.

In `ui/js/desktop/apps/synth-studio-tracker.js`, inside the ViewContext object literal (the object with the `ensureLive:` member), insert this line directly above the `ensureLive:` member. `opts` is the second parameter of `create(section, opts)` from contract g; use the panel's own name for it if it differs.

```js
      beforePlay: () => { if (typeof opts.beforePlay === 'function') opts.beforePlay(); },
```

- [ ] **Step 6: Add the player to the tracker bundle**

In `scripts/build-ui-bundles.js`, in the `synth-studio-tracker.bundle.js` entry, insert this line directly above `      'ui/js/desktop/apps/synth-studio-tracker.js'` (the panel, always last):

```js
    'ui/js/desktop/apps/synth-studio-tracker-player.js',
```

- [ ] **Step 7: Build and check the bundles**

Run: `npm run build:ui; npm run check:ui`
Expected: `Built ui/js/desktop/bundles/synth-studio-tracker.bundle.js (9 parts)`. That is files, keys, lists, editor (plan 2b), sample-codecs, sample-browser, samples (plan 3), player and panel; it is `(6 parts)` if plan 3 is not landed. Then `check:ui` prints `Checked ui/js/desktop/bundles/synth-studio-tracker.bundle.js (9 parts)` and exits 0.

- [ ] **Step 8: Run the Node tests**

Run: `node scripts/test-synth-studio-tracker.mjs; node scripts/test-synth-studio-registration.mjs`
Expected: `synth-studio-tracker: all checks passed`, and the registration test exits 0.

- [ ] **Step 9: Graph check before commit**

Run: `git add ui/js/desktop/apps/synth-studio-tracker.js scripts/build-ui-bundles.js ui/js/desktop/bundles/synth-studio-tracker.bundle.js scripts/test-synth-studio-tracker.mjs; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .`
Expected: only these files, with `partial` and `truncated` false. The panel file appears only if Step 3 or Step 5 changed it.

- [ ] **Step 10: Commit**

Run: `git commit -m "feat(tracker): wire the player into the tracker panel and bundle" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`

### Task 4: Player i18n (`tk_pl_*`, 16 languages)

**Files:**
- Modify: `ui/lang/desktop/{cs,da,de,el,en,es,fr,hi,it,ja,nl,no,pl,pt,sv,zh}.json`
- Modify: `scripts/test-synth-studio-tracker.mjs`
- Create (outside the repo): `C:\disposable\tracker\p4\tk-pl-i18n.json`, `C:\disposable\tracker\p4\merge-i18n.mjs`
- Test: `scripts/test-synth-studio-tracker.mjs` (section `p4I18nKeys`)

- [ ] **Step 1: Write the failing test**

Insert directly above `async function main() {`:

```js
function p4I18nKeys() {
  const src = fs.readFileSync('ui/js/desktop/apps/synth-studio-tracker-player.js', 'utf8');
  const keys = [...new Set([...src.matchAll(/'(tk_pl_[a-z0-9_]+)'/g)].map((m) => m[1]))];
  assert.equal(keys.length, 44, 'player i18n keys: ' + keys.join(','));
  for (const lang of ['cs', 'da', 'de', 'el', 'en', 'es', 'fr', 'hi', 'it', 'ja', 'nl', 'no', 'pl', 'pt', 'sv', 'zh']) {
      const words = JSON.parse(fs.readFileSync('ui/lang/desktop/' + lang + '.json', 'utf8'));
      for (const k of keys) assert.ok(String(words['synthStudio.' + k] || '').trim(), lang + ' lacks synthStudio.' + k);
  }
}
```

Register it directly above `    console.log('synth-studio-tracker: all checks passed');`:

```js
  await p4I18nKeys();
```

- [ ] **Step 2: Run it and watch it fail**

Run: `node scripts/test-synth-studio-tracker.mjs`
Expected: `AssertionError [ERR_ASSERTION]: cs lacks synthStudio.tk_pl_open`.

- [ ] **Step 3: Write the translation data**

Run: `New-Item -ItemType Directory -Force C:\disposable\tracker\p4 | Out-Null`

Create `C:\disposable\tracker\p4\tk-pl-i18n.json` with one object per language. Keys are written without the `synthStudio.` prefix. Write literal characters such as `…` and `ö`, never `\u` escapes. The `en` and `de` objects are exactly:

```json
{
"en": {
  "tk_pl_open": "Open",
  "tk_pl_upload": "Upload",
  "tk_pl_recent": "Recent files",
  "tk_pl_recent_clear": "Clear list",
  "tk_pl_modules": "Tracker modules",
  "tk_pl_drop": "Drop a module here, or open or upload one.",
  "tk_pl_play": "Play",
  "tk_pl_pause": "Pause",
  "tk_pl_stop": "Stop",
  "tk_pl_loop": "Loop",
  "tk_pl_export": "Export WAV",
  "tk_pl_exporting": "Exporting WAV…",
  "tk_pl_exported": "Saved {name}.",
  "tk_pl_open_editor": "Open in Editor",
  "tk_pl_loading": "Opening {name}…",
  "tk_pl_title": "Title",
  "tk_pl_format": "Format",
  "tk_pl_tracker": "Tracker",
  "tk_pl_artist": "Artist",
  "tk_pl_engine": "Engine",
  "tk_pl_channels": "Channels",
  "tk_pl_duration": "Duration",
  "tk_pl_subsong": "Subsong",
  "tk_pl_message": "Message",
  "tk_pl_samples": "Samples",
  "tk_pl_instruments": "Instruments",
  "tk_pl_seek": "Song position",
  "tk_pl_filter": "Amiga filter",
  "tk_pl_filter_off": "Off",
  "tk_pl_filter_auto": "Auto",
  "tk_pl_filter_a500": "A500",
  "tk_pl_filter_a1200": "A1200",
  "tk_pl_filter_unfiltered": "Unfiltered",
  "tk_pl_separation": "Stereo separation",
  "tk_pl_scope": "Oscilloscope",
  "tk_pl_vu": "Channel levels",
  "tk_pl_patterns": "Patterns (read-only)",
  "tk_pl_no_patterns": "This format has no pattern view.",
  "tk_pl_missing": "Missing companion file: {names}",
  "tk_pl_err_unsupported": "{name} could not be opened. Engines tried: {engines}.",
  "tk_pl_err_engine": "The {engine} engine could not be loaded. The rest of Synth Studio keeps working.",
  "tk_pl_err_read": "{name} could not be read.",
  "tk_pl_err_too_large": "{name} is larger than 32 MiB.",
  "tk_pl_err_export": "The WAV export failed."
},
"de": {
  "tk_pl_open": "Öffnen",
  "tk_pl_upload": "Hochladen",
  "tk_pl_recent": "Zuletzt geöffnet",
  "tk_pl_recent_clear": "Liste leeren",
  "tk_pl_modules": "Tracker-Module",
  "tk_pl_drop": "Modul hier ablegen oder eines öffnen oder hochladen.",
  "tk_pl_play": "Abspielen",
  "tk_pl_pause": "Pause",
  "tk_pl_stop": "Stopp",
  "tk_pl_loop": "Wiederholen",
  "tk_pl_export": "WAV exportieren",
  "tk_pl_exporting": "WAV wird exportiert…",
  "tk_pl_exported": "{name} gespeichert.",
  "tk_pl_open_editor": "Im Editor öffnen",
  "tk_pl_loading": "{name} wird geöffnet…",
  "tk_pl_title": "Titel",
  "tk_pl_format": "Format",
  "tk_pl_tracker": "Tracker",
  "tk_pl_artist": "Künstler",
  "tk_pl_engine": "Engine",
  "tk_pl_channels": "Kanäle",
  "tk_pl_duration": "Dauer",
  "tk_pl_subsong": "Subsong",
  "tk_pl_message": "Nachricht",
  "tk_pl_samples": "Samples",
  "tk_pl_instruments": "Instrumente",
  "tk_pl_seek": "Songposition",
  "tk_pl_filter": "Amiga-Filter",
  "tk_pl_filter_off": "Aus",
  "tk_pl_filter_auto": "Automatisch",
  "tk_pl_filter_a500": "A500",
  "tk_pl_filter_a1200": "A1200",
  "tk_pl_filter_unfiltered": "Ungefiltert",
  "tk_pl_separation": "Stereotrennung",
  "tk_pl_scope": "Oszilloskop",
  "tk_pl_vu": "Kanalpegel",
  "tk_pl_patterns": "Patterns (schreibgeschützt)",
  "tk_pl_no_patterns": "Dieses Format hat keine Pattern-Ansicht.",
  "tk_pl_missing": "Fehlende Begleitdatei: {names}",
  "tk_pl_err_unsupported": "{name} konnte nicht geöffnet werden. Versuchte Engines: {engines}.",
  "tk_pl_err_engine": "Die Engine {engine} konnte nicht geladen werden. Der Rest von Synth Studio funktioniert weiter.",
  "tk_pl_err_read": "{name} konnte nicht gelesen werden.",
  "tk_pl_err_too_large": "{name} ist größer als 32 MiB.",
  "tk_pl_err_export": "Der WAV-Export ist fehlgeschlagen."
}
}
```

Then add the objects `cs`, `da`, `el`, `es`, `fr`, `hi`, `it`, `ja`, `nl`, `no`, `pl`, `pt`, `sv` and `zh`, each with exactly these 44 keys and real translations, never English copies. Rules for them:
- Keep the placeholders `{name}`, `{names}`, `{engine}` and `{engines}` unchanged.
- The model names `A500` and `A1200` stay as they are.
- `Tracker`, `Format`, `Samples`, `Subsong` and `Engine` may stay only where that language really uses the loanword.

- [ ] **Step 4: Write the merge script**

Create `C:\disposable\tracker\p4\merge-i18n.mjs`:

```js
// Merges {lang: {key: text}} (keys without the synthStudio. prefix) into ui/lang/desktop/<lang>.json.
// Refuses to touch a file that does not round-trip through JSON.stringify(…, null, 2), so the existing
// formatting is kept byte-for-byte apart from the added keys.
import fs from 'node:fs';
import path from 'node:path';

const [dataPath, langDir] = process.argv.slice(2);
if (!dataPath || !langDir) throw new Error('usage: node merge-i18n.mjs <data.json> <ui/lang/desktop>');
const data = JSON.parse(fs.readFileSync(dataPath, 'utf8'));
const LANGS = ['cs', 'da', 'de', 'el', 'en', 'es', 'fr', 'hi', 'it', 'ja', 'nl', 'no', 'pl', 'pt', 'sv', 'zh'];
const keys = Object.keys(data.en || {});
if (!keys.length) throw new Error('no English keys');
for (const lang of LANGS) {
  const add = data[lang];
  if (!add) throw new Error('missing language ' + lang);
  for (const k of keys) if (typeof add[k] !== 'string' || !add[k].trim()) throw new Error(lang + ' lacks ' + k);
  for (const k of Object.keys(add)) if (!keys.includes(k)) throw new Error(lang + ' has an extra key ' + k);
  const same = lang === 'en' ? [] : keys.filter((k) => add[k] === data.en[k]);
  if (same.length) console.log(lang + ' equals English for: ' + same.join(', '));
}
for (const lang of LANGS) {
  const file = path.join(langDir, lang + '.json');
  const raw = fs.readFileSync(file, 'utf8');
  const obj = JSON.parse(raw);
  const nl = raw.endsWith('\n') ? '\n' : '';
  if (JSON.stringify(obj, null, 2) + nl !== raw) throw new Error(file + ' does not round-trip; refusing to rewrite it');
  for (const k of keys) obj['synthStudio.' + k] = data[lang][k];
  fs.writeFileSync(file, JSON.stringify(obj, null, 2) + nl);
}
console.log('merged ' + keys.length + ' keys into ' + LANGS.length + ' files');
```

- [ ] **Step 5: Merge**

Run: `node C:\disposable\tracker\p4\merge-i18n.mjs C:\disposable\tracker\p4\tk-pl-i18n.json ui/lang/desktop`
Expected: possibly a few `<lang> equals English for: tk_pl_filter_a500, tk_pl_filter_a1200, …` review lines, then `merged 44 keys into 16 files`. Every key a review line names other than `A500`, `A1200` and a genuine loanword must be translated: fix it in the data file and re-run.

- [ ] **Step 6: Run the tests**

Run: `node scripts/test-synth-studio-tracker.mjs`
Expected: `synth-studio-tracker: all checks passed`.

Run: `$env:GOCACHE='D:\dev-cache\go-build'; go test ./ui -run '(?i)(TestTranslations_AllKeysPresentInAllLanguages|TestTranslations_AllJSONFilesParse|TestTranslations_NoNestedStructures|TestFrontend_JS_NoLiteralTranslationFallbacks|TestFrontend_JS_HardcodedUIToasts)' -count=1 -v`
Expected: 5 `--- PASS` lines and `ok`.

- [ ] **Step 7: Graph check before commit**

Run: `git add ui/lang/desktop/cs.json ui/lang/desktop/da.json ui/lang/desktop/de.json ui/lang/desktop/el.json ui/lang/desktop/en.json ui/lang/desktop/es.json ui/lang/desktop/fr.json ui/lang/desktop/hi.json ui/lang/desktop/it.json ui/lang/desktop/ja.json ui/lang/desktop/nl.json ui/lang/desktop/no.json ui/lang/desktop/pl.json ui/lang/desktop/pt.json ui/lang/desktop/sv.json ui/lang/desktop/zh.json scripts/test-synth-studio-tracker.mjs; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .`
Expected: only these 17 files, with `partial` and `truncated` false.

- [ ] **Step 8: Commit**

Run: `git commit -m "feat(tracker): player strings in all 16 languages" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`

### Task 5: Player styles

**Files:**
- Modify: `ui/css/desktop-app-synth-studio-tracker.css` (append at the end)

- [ ] **Step 1: Append the section**

Append to the end of `ui/css/desktop-app-synth-studio-tracker.css`:

```css
/* ---- plan 4: player ---- */
.ss-tk-player { display: flex; flex-direction: column; gap: 10px; flex: 1 1 auto; min-height: 0; height: 100%; padding: 10px 12px; color: var(--ss-ink); }
.ss-tk-pl-bar { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.ss-tk-pl-key {
  display: inline-flex; align-items: center; gap: 6px; min-height: 30px; padding: 0 12px; border: 0; border-radius: var(--ss-key-radius);
  color: var(--ss-ink); font: 600 11px/1 var(--ss-label-font); letter-spacing: .06em; text-transform: uppercase;
  background: var(--ss-key); box-shadow: var(--ss-key-shadow); cursor: pointer;
}
.ss-tk-pl-key:hover:not(:disabled) { background: var(--ss-key-hover); }
.ss-tk-pl-key:disabled { opacity: .45; cursor: default; }
.ss-tk-pl-key.is-on { background: var(--ss-key-sel); box-shadow: var(--ss-key-pressed); }
.ss-tk-pl-led { width: 7px; height: 7px; border-radius: 50%; background: #2a3036; box-shadow: inset 0 1px 1px rgba(0, 0, 0, .7); }
.ss-tk-pl-key.is-on .ss-tk-pl-led { background: var(--ss-phosphor); box-shadow: 0 0 6px var(--ss-phosphor-glow); }
.ss-tk-pl-sep { width: 1px; align-self: stretch; margin: 2px 4px; background: var(--ss-cut); box-shadow: 1px 0 0 var(--ss-rim); }
.ss-tk-pl-check, .ss-tk-pl-field {
  display: inline-flex; align-items: center; gap: 6px; color: var(--ss-ink-soft);
  font: 600 11px/1 var(--ss-label-font); letter-spacing: .05em; text-transform: uppercase;
}
.ss-tk-player select {
  min-height: 28px; max-width: 220px; padding: 0 8px; color: var(--ss-ink); background: var(--ss-well-bg);
  border: 1px solid #000; border-radius: 4px; box-shadow: var(--ss-well-in); font: 12px/1 var(--ss-mono-font); text-transform: none;
}
.ss-tk-player select:disabled { opacity: .5; }
.ss-tk-pl-status { min-height: 18px; margin: 0; font: 12px/1.4 var(--ss-mono-font); color: var(--ss-phosphor-dim); }
.ss-tk-pl-status[data-tone=error] { color: var(--ss-red); }
.ss-tk-pl-main { display: flex; flex-wrap: wrap; gap: 10px; flex: 1 1 0; min-height: 0; }
.ss-tk-pl-panel {
  display: flex; flex-direction: column; gap: 8px; min-width: 0; min-height: 0; padding: 10px; overflow: auto;
  border-radius: 8px; background: var(--ss-glass), var(--ss-panel); box-shadow: var(--ss-edge);
}
.ss-tk-pl-info-panel { flex: 1 1 240px; max-width: 360px; }
.ss-tk-pl-deck { flex: 3 1 380px; }
.ss-tk-pl-panel h4 { margin: 4px 0 0; color: var(--ss-ink-faint); font: 600 10.5px/1 var(--ss-label-font); letter-spacing: .09em; text-transform: uppercase; }
.ss-tk-pl-info { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 4px 10px; margin: 0; font-size: 12px; }
.ss-tk-pl-info dt { color: var(--ss-ink-faint); font: 600 10.5px/1.5 var(--ss-label-font); letter-spacing: .06em; text-transform: uppercase; }
.ss-tk-pl-info dd { margin: 0; overflow-wrap: anywhere; color: var(--ss-phosphor); font-family: var(--ss-mono-font); }
.ss-tk-pl-message { max-height: 120px; margin: 0; overflow: auto; white-space: pre-wrap; color: var(--ss-ink-soft); font: 11px/1.4 var(--ss-mono-font); }
.ss-tk-pl-names { max-height: 200px; margin: 0; padding-left: 28px; overflow: auto; color: var(--ss-ink-soft); font: 11px/1.5 var(--ss-mono-font); }
.ss-tk-pl-readout {
  display: flex; justify-content: space-between; gap: 12px; padding: 6px 10px; border-radius: 4px;
  color: var(--ss-phosphor); background: var(--ss-screen); box-shadow: var(--ss-well-in); font: 13px/1 var(--ss-mono-font);
}
.ss-tk-pl-seek { width: 100%; accent-color: var(--ss-phosphor); }
.ss-tk-pl-seek[hidden] { display: none; }
.ss-tk-pl-settings { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; }
.ss-tk-pl-settings input[type=range] { width: 120px; accent-color: var(--ss-phosphor); }
.ss-tk-pl-settings output { min-width: 3.5em; color: var(--ss-phosphor); font: 12px/1 var(--ss-mono-font); }
.ss-tk-pl-scope { display: block; width: 100%; height: 96px; border-radius: 4px; color: var(--ss-phosphor); background: var(--ss-scope-bg); box-shadow: var(--ss-well-in); }
.ss-tk-pl-vu { display: flex; align-items: flex-end; gap: 2px; height: 48px; padding: 4px; border-radius: 4px; background: var(--ss-well-bg); box-shadow: var(--ss-well-in); }
.ss-tk-pl-vu > i {
  flex: 1 1 0; min-width: 2px; max-width: 14px; height: 100%; transform: scaleY(var(--ss-tk-v, 0)); transform-origin: bottom;
  background: linear-gradient(0deg, var(--ss-phosphor) 0%, var(--ss-phosphor) 60%, var(--ss-amber) 85%, var(--ss-red) 100%);
  transition: transform 60ms linear;
}
.ss-tk-pl-pattern {
  position: relative; flex: 1 1 160px; min-height: 160px; padding: 4px 0; overflow: auto; white-space: pre;
  border-radius: 4px; color: var(--ss-ink-soft); background: var(--ss-well-bg); box-shadow: var(--ss-well-in); font: 11px/1.45 var(--ss-mono-font);
}
.ss-tk-pl-row { display: flex; gap: 10px; padding: 0 8px; }
.ss-tk-pl-row:nth-child(4n+1) { background: rgba(255, 255, 255, .03); }
.ss-tk-pl-row.is-current { color: var(--ss-well-bg); background: var(--ss-phosphor); }
.ss-tk-pl-rn { color: var(--ss-ink-faint); }
.ss-tk-pl-row.is-current .ss-tk-pl-rn { color: inherit; }
.ss-tk-pl-empty { margin: 8px; white-space: normal; color: var(--ss-ink-faint); }
@media (prefers-reduced-motion: reduce) { .ss-tk-pl-vu > i { transition: none; } }
```

- [ ] **Step 2: Check the section and the class rule**

Run: `(Select-String -Path ui\css\desktop-app-synth-studio-tracker.css -Pattern '/\* ---- plan 4: player ---- \*/').Count; (Select-String -Path ui\css\desktop-app-synth-studio-tracker.css -Pattern '\.cc-').Count`
Expected: `1`, then `0`.

- [ ] **Step 3: Graph check before commit**

Run: `git add ui/css/desktop-app-synth-studio-tracker.css; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .`
Expected: only this file, with `partial` and `truncated` false.

- [ ] **Step 4: Commit**

Run: `git commit -m "feat(tracker): player styles" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`

### Task 6: Browser test, the Player plays a self-built AHX

**Files:**
- Modify: `ui/desktop_synth_studio_browser_test.go` (directly above the line `// ---- Tracker end ----`)

The AHX bytes are plan 1's `buildTestAhx`, checked against `hvl2wav/replay.c` `hvl_load_ahx` (lines 373-580):
- header: `THX`, version 0, name offset 60;
- `buf[6]=0x80` means track 0 is not stored, with 1 position;
- track length 4, 1 track, 1 instrument, 0 subsongs;
- 8 position bytes, with channel 0 on track 1;
- 4 rows of note 25 with instrument 1;
- a 22-byte instrument with volume 64 and a 1-entry playlist;
- then the names `TK test` and `saw`.

That is 72 bytes in total, and they produce sound.

- [ ] **Step 1: Impact analysis**

Run: `node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs impact "TestDesktopSynthStudioBrowser" --direction upstream --repo .`
Expected: no callers, because it is a test entry point (risk LOW or UNKNOWN). Confirm UNKNOWN with `Select-String -Path ui\*.go -Pattern 'TestDesktopSynthStudioBrowser\('`. Expected: only the definition.

- [ ] **Step 2: Insert the check**

Insert directly above the line `	// ---- Tracker end ----`:

```go
	// Plan 4: the Player opens a self-built AHX (THX v0) module, HivelyTracker plays it, and the player's
	// own analyser peak proves the signal. The 72 bytes equal buildTestAhx in scripts/test-synth-studio-tracker.mjs.
	{
		plWait := func(name, cond string) {
			t.Helper()
			check(name, `async()=>{const ok=()=>{try{return !!(`+cond+`)}catch(e){return false}};const end=Date.now()+20000;while(Date.now()<end){if(ok())return true;await new Promise(r=>setTimeout(r,50))}return ok()}`)
		}
		check("the player module is in the tracker bundle", `()=>typeof SynthStudioTrackerPlayer==='object'&&typeof SynthStudioTrackerPlayer.create==='function'`)
		page.MustElement("[data-work-tab=tracker]").MustClick()
		plWait("the tracker panel is shown", `!document.querySelector('[data-tracker-panel]').hidden&&!!document.querySelector('.ss-tk')`)
		page.MustEval(`async()=>{
			const head=[84,72,88,0,0,60,128,1,0,0,4,1,1,0],pos=[1,0,0,0,0,0,0,0],trk=[100,16,0,100,16,0,100,16,0,100,16,0];
			const ins=[64,3,1,64,1,64,200,1,0,0,0,0,0,0,0,0,32,32,0,0,1,1,1,0,0,0],txt=s=>[...s].map(c=>c.charCodeAt(0)).concat([0]);
			const ahx=Uint8Array.from([...head,...pos,...trk,...ins,...txt('TK test'),...txt('saw')]);
			if(ahx.length!==72)throw new Error('AHX fixture is '+ahx.length+' bytes');
			await synthInstance().tracker().openBytes(ahx,'tk-test.ahx',{view:'player'});
		}`)
		plWait("the player opens the AHX module with the hvl engine", `document.querySelector('.ss-tk-player').dataset.tkPlState==='ready'&&document.querySelector('.ss-tk-player').dataset.tkPlEngine==='hvl'`)
		check("the info panel shows the AHX module", `()=>{const p=document.querySelector('.ss-tk-player'),q=k=>p.querySelector('[data-tk-pl-info='+k+']').textContent;return document.querySelector('.ss-tk').dataset.tkView==='player'&&q('engine')==='hvl'&&q('title')==='TK test'&&q('channels')==='4'&&q('duration')==='--:--'&&[...p.querySelectorAll('[data-tk-pl-info=names] li')].map(e=>e.textContent).join()==='saw'&&p.querySelector('[data-tk-pl=seek]').hidden&&p.querySelector('[data-tk-pl=filter]').disabled&&p.querySelector('[data-tk-action=pl-open-editor]').disabled}`)
		page.MustElement(".ss-tk-player [data-tk-pl=loop]").MustClick()
		page.MustElement(".ss-tk-player [data-tk-action=pl-play]").MustClick()
		plWait("the AHX module is audible in the player", `document.querySelector('.ss-tk-player').dataset.tkPeak==='1'&&document.querySelector('.ss-tk-player').dataset.tkPlState==='playing'`)
		page.MustElement(".ss-tk-player [data-tk-action=pl-stop]").MustClick()
		plWait("stop ends player playback", `document.querySelector('.ss-tk-player').dataset.tkPlState==='ready'`)
		page.MustElement("[data-tk-action=view-editor]").MustClick()
		plWait("the editor view is back", `document.querySelector('.ss-tk').dataset.tkView==='editor'`)
		check("the player check leaves no browser errors", `()=>fixtureErrors.length===0`)
	}
```

- [ ] **Step 3: Run the browser test**

Run: `$env:AURAGO_RUN_BROWSER_SMOKE='1'; $env:GOCACHE='D:\dev-cache\go-build'; go test ./ui -run '^TestDesktopSynthStudioBrowser$' -count=1 -timeout 30m -v`
Expected: `--- PASS: TestDesktopSynthStudioBrowser` and `ok` for the `ui` package.

If it fails with `context deadline exceeded`, the page budget at line 51 (`Timeout(300 * time.Second)`, raised by plan 2b) is used up by the added Tracker sections. Raise it to `Timeout(360 * time.Second)` and re-run.

- [ ] **Step 4: Run the guards and the Node suite**

Run: `$env:GOCACHE='D:\dev-cache\go-build'; go test ./ui -run '(?i)(TestShippedWebAssetsLoadNothingExternal|TestTranslations_AllKeysPresentInAllLanguages|TestFrontend_JS_NoLiteralTranslationFallbacks)' -count=1 -v`
Expected: 3 `--- PASS` lines and `ok`.

Run: `npm run test:synth-studio; npm run check:ui`
Expected: exit code 0, with `synth-studio-tracker: all checks passed`; `check:ui` exits 0.

- [ ] **Step 5: Graph check before commit**

Run: `git add ui/desktop_synth_studio_browser_test.go; node C:\Users\Andi\.gitnexus\maintenance\AuraGo\graph\run.cjs detect-changes --scope staged --repo .`
Expected: only this file, with `partial` and `truncated` false.

- [ ] **Step 6: Commit**

Run: `git commit -m "test(tracker): browser test plays a self-built AHX in the player" -m "Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>"`
