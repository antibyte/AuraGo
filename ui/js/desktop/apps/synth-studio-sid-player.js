// SPDX-License-Identifier: MIT
// SID Studio Player view (plan 4). Adapted from synth-studio-tracker-player.js.
// Plays every file libsidplayfp reads (PSID, RSID, MUS/STR, PRG, P00) on the panel's 'player' LiveEngine
// (sidplay.wasm): tune info, subtunes, settings, voice mutes, the register view (plan 3, when loaded),
// STIL text, WAV export of the current subtune through the render Worker, and Open in Editor for the
// shipped demos. Lists and song-length lookups: synth-studio-sid-library.js (the bundle part before this one).
// Contract (plan 0, g): SynthStudioSidPlayer.create(viewCtx, container) -> {open(bytes, name, {path, subtune}?),
// stop(), current(), render(), keydown, dispose()}; statics MAX_SECONDS = 900, DEFAULT_SECONDS = 180.
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  else root.SynthStudioSidPlayer = api;
})(typeof globalThis !== 'undefined' ? globalThis : window, function (root) {
  'use strict';

  const MAX_SECONDS = 900;           // SD_MAX_MS / 1000
  const DEFAULT_SECONDS = 180;       // spec 6: duration field default
  const MAX_FILE_BYTES = 1048576;    // SD_IO_BYTES
  const PEAK_LEVEL = 0.01;           // plan 0 h: data-sd-peak semantics
  const PEAK_HOLD_MS = 100;
  const SILENCE_MS = 4000;           // an RSID/BASIC tune silent this long gets the C64 note (spec 11)
  const PREFS_KEY = 'aurago:synth-studio:sid-player:1';
  const TABS = ['classics', 'demos', 'folder', 'recent'];
  const FALLBACK_EXTENSIONS = ['sid', 'psid', 'rsid', 'mus', 'str', 'prg', 'p00'];
  const SLIDERS = [['curve6581', 'CURVE_6581'], ['range6581', 'RANGE_6581'], ['curve8580', 'CURVE_8580']];
  const DOT = ' ' + String.fromCodePoint(0xb7) + ' ';
  
  
  const INFO = [['title', 'sd_pl_title'], ['author', 'sd_pl_author'], ['released', 'sd_pl_released'], ['format', 'sd_pl_format'],
      ['addresses', 'sd_pl_addresses'], ['model', 'sd_pl_model'], ['clock', 'sd_pl_clock'], ['sids', 'sd_pl_sids'],
      ['subtunes', 'sd_pl_subtunes'], ['duration', 'sd_pl_duration']];

  const abi = () => root.SynthStudioSidAbi;
  const Library = () => root.SynthStudioSidLibrary;
  const copy = (b) => (b instanceof Uint8Array ? b.slice() : new Uint8Array(b || 0).slice());
  const baseName = (p) => String(p || '').split('/').pop() || '';
  const extOf = (name) => { const n = baseName(name).toLowerCase(); const i = n.lastIndexOf('.'); return i > 0 ? n.slice(i + 1) : ''; };

  // ---- SHA-256 (adapted from pixel-ora.js; crypto.subtle only exists on secure origins) ---------------

  const SHA_K = new Uint32Array([
      0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
      0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
      0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
      0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
      0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
      0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
      0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
      0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2
  ]);

  function sha256Js(input) {
      const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
      const state = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
      const w = new Uint32Array(64);
      const block = (view, at) => {
          for (let i = 0; i < 16; i++) w[i] = view.getUint32(at + i * 4);
          for (let i = 16; i < 64; i++) {
              const a = w[i - 15], b = w[i - 2];
              const s0 = ((a >>> 7) | (a << 25)) ^ ((a >>> 18) | (a << 14)) ^ (a >>> 3);
              const s1 = ((b >>> 17) | (b << 15)) ^ ((b >>> 19) | (b << 13)) ^ (b >>> 10);
              w[i] = w[i - 16] + s0 + w[i - 7] + s1;
          }
          let a = state[0], b = state[1], c = state[2], d = state[3], e = state[4], f = state[5], g = state[6], h = state[7];
          for (let i = 0; i < 64; i++) {
              const big1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
              const choose = (e & f) ^ (~e & g);
              const t1 = (h + big1 + choose + SHA_K[i] + w[i]) | 0;
              const big0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
              const majority = (a & b) ^ (a & c) ^ (b & c);
              const t2 = (big0 + majority) | 0;
              h = g; g = f; f = e; e = (d + t1) | 0; d = c; c = b; b = a; a = (t1 + t2) | 0;
          }
          state[0] += a; state[1] += b; state[2] += c; state[3] += d; state[4] += e; state[5] += f; state[6] += g; state[7] += h;
      };
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      const full = Math.floor(bytes.length / 64);
      for (let i = 0; i < full; i++) block(view, i * 64);
      const rest = bytes.length - full * 64;
      const tail = new Uint8Array(rest < 56 ? 64 : 128);
      tail.set(bytes.subarray(full * 64));
      tail[rest] = 0x80;
      const tv = new DataView(tail.buffer);
      tv.setUint32(tail.length - 8, Math.floor(bytes.length / 0x20000000));
      tv.setUint32(tail.length - 4, (bytes.length * 8) % 0x100000000);
      for (let i = 0; i < tail.length; i += 64) block(tv, i);
      return Array.from(state, (word) => word.toString(16).padStart(8, '0')).join('');
  }

  async function sha256Hex(input) {
      const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
      const subtle = root.crypto && root.crypto.subtle;
      if (subtle && typeof subtle.digest === 'function') {
          try {
              const digest = new Uint8Array(await subtle.digest('SHA-256', bytes));
              return Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('');
          } catch (_err) { /* fall back to the script version */ }
      }
      return sha256Js(bytes);
  }

  // ---- pure helpers (Node-tested: scripts/test-synth-studio-sid.mjs, p4PlayerHelpers) ------------------

  function clampInt(value, lo, hi, fallback) {
      if (value === null || value === undefined || value === '') return fallback;
      const n = Math.round(Number(value));
      if (!isFinite(n)) return fallback;
      return Math.min(hi, Math.max(lo, n));
  }

  // Player prefs (storage key aurago:synth-studio:sid-player:1, plan 0 h). Engine control ranges: plan 0 a.
  function normalizePrefs(p) {
      const s = p && typeof p === 'object' ? p : {};
      return {
          model: clampInt(s.model, 0, 2, 0),
          clock: clampInt(s.clock, 0, 2, 0),
          filter: clampInt(s.filter, 0, 1, 1),
          curve6581: clampInt(s.curve6581, 0, 1000, 500),
          range6581: clampInt(s.range6581, 0, 1000, 500),
          curve8580: clampInt(s.curve8580, 0, 1000, 500),
          digiboost: clampInt(s.digiboost, 0, 1, 0),
          loop: s.loop === true,
          seconds: clampInt(s.seconds, 1, MAX_SECONDS, DEFAULT_SECONDS),
          folder: typeof s.folder === 'string' ? s.folder.slice(0, 1024) : '',
          tab: TABS.includes(s.tab) ? s.tab : 'classics'
      };
  }

  // The controls the live engine and the WAV export share. LENGTH_MS is sent on its own: the Worker sets it
  // after the load (plan 0 d step 5), the live engine gets it after every load and subtune change.
  function settingsCtl(p, CTL) {
      const C = CTL || abi().CTL;
      return [[C.MODEL, p.model], [C.CLOCK, p.clock], [C.FILTER, p.filter], [C.CURVE_6581, p.curve6581],
          [C.RANGE_6581, p.range6581], [C.CURVE_8580, p.curve8580], [C.DIGI_BOOST, p.digiboost]];
  }

  function lengthKnown(lengths, subtune) {
      return Array.isArray(lengths) && Number(lengths[subtune]) > 0;
  }

  function lengthMsFor(lengths, subtune, seconds) {
      const ms = lengthKnown(lengths, subtune) ? Math.round(Number(lengths[subtune])) : clampInt(seconds, 1, MAX_SECONDS, DEFAULT_SECONDS) * 1000;
      return Math.min(MAX_SECONDS * 1000, Math.max(1, ms));
  }

  function exportName(name, subtune, subtunes) {
      // The extension goes; path separators, reserved and control characters (0x00-0x1f) become "_".
      const stem = String(name || '').replace(/\.[^.]*$/, '').replace(/[\\/:*?"<>|\x00-\x1f]/g, '_').trim();
      const base = stem && stem.replace(/[_.\s]/g, '') ? stem : 'tune';
      return base + (subtunes > 1 ? '-' + (subtune + 1) : '') + '.wav';
  }

  // data-sd-pl-state (plan 0 h). A loaded tune that is stopped shows as 'paused'.
  function stateOf(s) {
      if (s.busy) return 'loading';
      if (!s.loaded) return s.failed ? 'error' : 'idle';
      if (s.phase === 'playing' || s.phase === 'ended') return s.phase;
      return 'paused';
  }

  // STIL lines are right-aligned to nine columns; deeper indents continue the line above.
  function stilText(text) {
      return String(text || '').replace(/\r/g, '').replace(/\n {9,}/g, ' ').split('\n').map((line) => line.trim()).join('\n').trim();
  }

  const hex4 = (n) => '$' + ((Number(n) >>> 0) & 0xffff).toString(16).toUpperCase().padStart(4, '0');

  function addresses(info) {
      return [info.loadAddr, info.initAddr, info.playAddr].map(hex4).join(' / ');
  }

  function loadPrefs() {
      try { return normalizePrefs(JSON.parse(root.localStorage.getItem(PREFS_KEY) || 'null')); } catch (_err) { return normalizePrefs(null); }
  }

  function storePrefs(p) {
      try { root.localStorage.setItem(PREFS_KEY, JSON.stringify(normalizePrefs(p))); } catch (_err) { /* private mode or quota: keep in memory */ }
  }

  // Used only if the library part is missing (a bundle built between plan 4 Tasks 2 and 3).
  function noLibrary() {
      return {
          el: null, ready: Promise.resolve(), render() {},
          resolve: () => ({ lengths: [], source: 'none', stil: null, hvscPath: null, demo: null }),
          extensions: () => FALLBACK_EXTENSIONS.slice(),
          uploadAccept: () => FALLBACK_EXTENSIONS.map((e) => '.' + e).join(','),
          hvscPathFor: () => null, partnerFor: async () => null, openFolder: async () => false,
          pickFolder: async () => {}, recentChanged() {}, dispose() {}
      };
  }

  // ---- the view ----------------------------------------------------------------------------------------

  function create(viewCtx, container) {
      const v = viewCtx;
      const tr = v.tr;
      const esc = v.esc;
      const fmt = (key, vars) => (typeof v.fmt === 'function' ? v.fmt(key, vars) : tr(key, vars));
      const host = v.host;
      const files = v.files;
      const Model = () => v.model || root.SynthStudioSidModel;
      const CTL = () => abi().CTL;
      const life = new AbortController();
      const offs = [];
      const prefs = loadPrefs();
      const muted = new Set();          // "<sid>:<voice>"
      let disposed = false;
      let current = null;               // {bytes, name, path, companion, info, version, sha256, shipped, lookup, demo, subtune, lengthMs}
      let owns = false;                 // the panel's 'player' LiveEngine holds current
      let phase = 'stopped';            // 'stopped' | 'playing' | 'paused' | 'ended'
      let busy = false;
      let pending = null;               // latest open() asked for while busy: {bytes, name, opts, resolve}
      let wantSubtune = null;           // subtune just requested; snapshots may still report the old one
      let wantSince = 0;
      let failed = false;
      let exporting = false;
      let leaveAfterLoad = false;
      let lengthDirty = false;
      let romsMissing = false;
      let silent = false;
      let heard = false;
      let playStart = 0;
      let raf = 0;
      let lastLoud = 0;
      let peakBuf = null;
      let regs = null;
      let regsAnalyser = null;

      const T = (key) => esc(tr(key));
      const on = (target, type, fn) => target.addEventListener(type, fn, { signal: life.signal });
      const icon = (name, size) => (v.icon ? v.icon(name, size) : '');
      const titled = (key) => ' title="' + T(key) + '" aria-label="' + T(key) + '"';
      const tkey = (action, key, symbol, cls) => '<button type="button" class="ss-key ' + (cls || 'ss-sd-tkey') + '" data-sd-action="' + action + '"' + titled(key) + '>' + icon(symbol, 20) + '</button>';
      const iconKey = (action, key, symbol) => '<button type="button" class="ss-key is-small is-icon" data-sd-action="' + action + '"' + titled(key) + '>' + icon(symbol) + '</button>';
      const slider = (name, key) => '<label class="ss-sd-pl-row">' + '<span class="ss-eng">' + T(key) + '</span>'
          + '<span class="ss-sd-pl-fader"><input type="range" data-ss-kind="hfader" data-sd-pl="' + name + '" data-ss-default="500" min="0" max="1000" step="10"></span><output class="ss-val" data-sd-pl-out="' + name + '"></output></label>';
      const choice = (name, key, values) => '<label class="ss-sd-pl-row is-field"><span class="ss-eng">' + T(key) + '</span><select class="ss-field" data-sd-pl="' + name + '"><option value="0">' + T('sd_pl_auto')
          + '</option><option value="1">' + values[0] + '</option><option value="2">' + values[1] + '</option></select></label>';
      const check = (name, key) => '<label class="ss-key is-small ss-check ss-sd-check"><input type="checkbox" data-sd-pl="' + name + '"><i class="ss-led" data-tone="green" aria-hidden="true"></i><span>' + T(key) + '</span></label>';
      const el = document.createElement('div');
      el.className = 'ss-sd-player';
      el.dataset.sdPlState = 'idle';
      el.dataset.sdPeak = '0';
      el.innerHTML = `
          <div class="ss-dev-console ss-sd-console" role="toolbar" aria-label="${T('sd_transport')}">
              <div class="ss-sd-tbtns">${tkey('pl-prev', 'sd_pl_prev', 'left')}${tkey('pl-play', 'sd_pl_play', 'play', 'is-primary ss-sd-play')}${tkey('pl-pause', 'sd_pl_pause', 'pause')}${tkey('pl-stop', 'sd_pl_stop', 'stop')}${tkey('pl-next', 'sd_pl_next', 'right')}</div>
              <div class="ss-display ss-glass ss-sd-display">
                  <div class="ss-lcd-cell ss-sd-celltime"><span class="ss-lcd-cap">${T('sd_pos')}</span><output data-sd-pl="time">--:-- / --:--</output></div>
                  <label class="ss-lcd-cell ss-sd-cellsub"><span class="ss-lcd-cap">${T('sd_pl_subtune')}</span><select data-sd-pl="subtune"></select></label>
                  <div class="ss-lcd-cell ss-sd-celltoggles"><button type="button" class="ss-sd-lcdtoggle" data-sd-action="pl-loop" aria-pressed="false">${T('sd_pl_loop')}</button></div>
              </div>
          </div>
          <div class="ss-sd-tools ss-sd-pl-bar" role="toolbar" aria-label="${T('tk_tools_bar')}">
              <span class="ss-sd-group">${iconKey('pl-open', 'sd_pl_open', 'open')}${iconKey('pl-upload', 'sd_pl_upload', 'upload')}${iconKey('pl-folder', 'sd_pl_folder', 'folder')}${iconKey('pl-export', 'sd_pl_export', 'export')}</span>
              <span class="ss-sd-group"><span class="ss-eng">${T('sd_pl_voices')}</span><span class="ss-sd-pl-mutes" data-sd-pl-mutes role="group" aria-label="${T('sd_pl_voices')}"></span></span>
              <button type="button" class="ss-key is-small ss-sd-pl-open-editor" data-sd-action="pl-open-editor" hidden>${icon('pencil')}<span>${T('sd_pl_open_editor')}</span></button>
              <p class="ss-sd-pl-status" data-sd-pl="status" data-quiet role="status" aria-live="polite">${T('sd_pl_drop')}</p>
              <span class="ss-sd-drawerslot" data-sd-drawerslot></span>
          </div>
          <div class="ss-sd-pl-main">
              <aside class="ss-plate ss-sd-plate ss-sd-pl-side" data-sd-pl-side></aside>
              <section class="ss-plate ss-sd-plate ss-sd-pl-panel ss-sd-pl-deck">
                  <div class="ss-sd-pl-regs" data-sd-pl-regs></div>
                  <div class="ss-glass ss-sd-pl-idle"><p>${T('sd_pl_drop')}</p></div>
                  <div class="ss-sd-pl-settings">
                      ${choice('model', 'sd_pl_model', ['6581', '8580'])}
                      ${choice('clock', 'sd_pl_clock', ['PAL', 'NTSC'])}
                      <label class="ss-sd-pl-row is-field"><span class="ss-eng">${T('sd_pl_seconds')}</span><input class="ss-field" type="number" data-sd-pl="seconds" min="1" max="${MAX_SECONDS}" step="1"></label>
                      <span class="ss-sd-group ss-sd-pl-checks">${check('filter', 'sd_pl_filter')}${check('digiboost', 'sd_pl_digiboost')}</span>
                      ${slider('curve6581', 'sd_pl_curve6581')}
                      ${slider('range6581', 'sd_pl_range6581')}
                      ${slider('curve8580', 'sd_pl_curve8580')}
                  </div>
              </section>
              <section class="ss-plate ss-sd-plate ss-sd-pl-panel ss-sd-pl-infopanel">
                  <div class="ss-glass ss-sd-pl-infoglass">
                  <dl class="ss-sd-pl-info">${INFO.map(([k, key]) => '<dt>' + T(key) + '</dt><dd data-sd-pl-info="' + k + '">-</dd>').join('')}</dl>
                  <p class="ss-sd-pl-note" data-sd-pl-note hidden>${T('sd_pl_needs_c64')}</p>
                  <h4 data-sd-pl-stil-title hidden>${T('sd_pl_stil')}</h4>
                  <pre class="ss-sd-pl-stil" data-sd-pl-info="stil" hidden></pre>
                  </div>
              </section>
          </div>`;
      container.appendChild(el);
      const pl = (name) => el.querySelector('[data-sd-pl="' + name + '"]');
      const infoEl = (name) => el.querySelector('[data-sd-pl-info="' + name + '"]');
      const act = (name) => el.querySelector('[data-sd-action="' + name + '"]');
      const outEl = (name) => el.querySelector('[data-sd-pl-out="' + name + '"]');
      const noteEl = el.querySelector('[data-sd-pl-note]');
      // Title, author and progress lie on the oscilloscope glass of the register view.
      const nowEl = document.createElement('div');
      nowEl.className = 'ss-sd-pl-now';
      nowEl.innerHTML = '<b></b><small></small><i aria-hidden="true"></i>';
      const [nowTitle, nowBy, nowBeam] = nowEl.children;
      const lib = Library() && typeof Library().create === 'function'
          ? Library().create(v, el.querySelector('[data-sd-pl-side]'), { open: (b, n, o) => open(b, n, o), say, prefs, savePrefs: () => storePrefs(prefs), changed: () => relookup() })
          : noLibrary();
      const pair = (list, exts) => (Library() ? Library().helpers.pairMusStr(list, exts) : { main: (list || [])[0] || null, companion: null });

      function say(text, tone) {
          const s = el.querySelector('[data-sd-pl="status"]');
          if (!s) return;
          s.textContent = text || '';
          // The device bar already names the loaded file: only real messages show.
          s.toggleAttribute('data-quiet', !tone && (!text || (!!current && text === current.name)));
          if (tone) s.dataset.tone = tone;
          else delete s.dataset.tone;
      }

      function liveIfOwned() {
          return owns ? v.live('player') : null;
      }

      function applyCtl(pairs) {
          const live = liveIfOwned();
          if (live) live.setCtls(pairs);
      }

      function sync() {
          if (disposed) return;
          if (phase === 'playing' && !liveIfOwned()) phase = 'stopped';
          const has = !!current;
          const count = has ? Math.max(1, current.info.subtunes | 0) : 0;
          el.dataset.sdPlState = stateOf({ busy, loaded: has, failed, phase });
          act('pl-open').disabled = busy;
          act('pl-upload').disabled = busy;
          act('pl-folder').disabled = busy;
          act('pl-play').disabled = !has || busy;
          act('pl-play').setAttribute('aria-pressed', phase === 'playing' ? 'true' : 'false');
          act('pl-pause').disabled = !has || busy || phase !== 'playing';
          act('pl-stop').disabled = !has || busy;
          act('pl-prev').disabled = !has || busy || current.subtune <= 0;
          act('pl-next').disabled = !has || busy || current.subtune >= count - 1;
          act('pl-export').disabled = !has || busy || exporting;
          act('pl-open-editor').hidden = !(has && current.demo);
          act('pl-open-editor').disabled = busy;
          act('pl-loop').setAttribute('aria-pressed', prefs.loop ? 'true' : 'false');
          pl('subtune').disabled = !has || busy || count <= 1;
          for (const b of el.querySelectorAll('[data-sd-pl-mute]')) b.disabled = !has || busy;
      }

      function settle() {
          busy = false;
          sync();
          if (leaveAfterLoad && !disposed) {
              leaveAfterLoad = false;
              release();
          }
          if (pending && !disposed) {
              const p = pending;
              pending = null;
              runOpen(p.bytes, p.name, p.opts).then(p.resolve, () => p.resolve(false));
          }
      }

      // The register view and oscilloscope are plan 3's module; the Player has its own instance (plan 0 g).
      function attachRegs(live) {
          const Regs = root.SynthStudioSidRegs;
          if (!Regs || typeof Regs.create !== 'function' || !live) return;
          if (regs && regsAnalyser === live.analyser) return;
          if (regs) { try { regs.dispose(); } catch (_err) { /* already gone */ } }
          regs = Regs.create(el.querySelector('[data-sd-pl-regs]'), { tr: v.tr, esc: v.esc, analyser: live.analyser });
          regsAnalyser = live.analyser;
          const glass = el.querySelector('.ss-sd-regs-scopebox');
          if (glass) glass.appendChild(nowEl);
      }

      // Loads entry into the panel's 'player' LiveEngine; resolves the live SidInfo.
      async function loadLive(entry) {
          owns = false;
          const live = await v.ensureLive('sidplay', { owner: 'player' });
          await live.ready;
          if (disposed) return null;
          const info = await live.load(copy(entry.bytes), {
              name: entry.name, companion: entry.companion ? copy(entry.companion) : undefined,
              subtune: entry.subtune, play: false, ctl: settingsCtl(prefs, CTL())
          });
          live.setCtls([[CTL().LENGTH_MS, entry.lengthMs]]);
          live.setLoop(prefs.loop);
          for (const key of muted) { const [s, vo] = key.split(':').map(Number); live.mute(s, vo, true); }
          owns = true;
          lengthDirty = false;
          phase = 'stopped';
          attachRegs(live);
          try { const a = await host.assets('sidplay'); romsMissing = !a || !a.roms; } catch (_err) { romsMissing = true; }
          return info;
      }

      function clearMutes() {
          const live = v.live('player');
          if (live) for (const key of muted) { const [s, vo] = key.split(':').map(Number); live.mute(s, vo, false); }
          muted.clear();
      }

      // Latest wins: while a load runs, only the newest request is kept and runs when the load settles.
      function open(bytes, name, opts) {
          if (disposed) return Promise.resolve(false);
          if (!busy) return runOpen(bytes, name, opts);
          if (pending) pending.resolve(false);
          return new Promise((resolve) => { pending = { bytes, name, opts, resolve }; });
      }

      async function runOpen(bytes, name, opts) {
          if (disposed || busy) return false;
          const o = opts || {};
          let data = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || 0);
          let label = String(name || 'tune.sid');
          let path = String(o.path || '');
          if (data.length > MAX_FILE_BYTES) { say(fmt('sd_pl_err_too_large', { name: label }), 'error'); return false; }
          if (!data.length) { say(fmt('sd_pl_err_read', { name: label }), 'error'); return false; }
          if (abi().isGoatSong(data)) return v.openBytes(data, label, { view: 'editor', path: path || undefined });
          busy = true;
          sync();
          if (v.view() !== 'player') v.setView('player');
          say(fmt('sd_pl_loading', { name: label }));
          try {
              let companion = o.companion && o.companion.bytes ? o.companion : null;
              if (!companion && path) companion = await lib.partnerFor(path);
              if (companion && extOf(label) === 'str' && extOf(companion.name) === 'mus') {
                  const str = { name: label, bytes: data, path };
                  data = companion.bytes;
                  label = companion.name;
                  path = String(companion.path || '');
                  companion = str;
              }
              if (companion && extOf(label) !== 'mus') companion = null;
              const companionBytes = companion ? companion.bytes : null;
              // Validate in the render Worker first: a failed load must leave the playing tune alone (spec 11).
              let info;
              try {
                  info = await host.renderer().info({ engine: 'sidplay', bytes: copy(data), name: label, companion: companionBytes ? copy(companionBytes) : undefined });
              } catch (err) {
                  if (!disposed) say(err && err.code === 10 ? tr('sd_pl_err_engine') : fmt('sd_pl_err_format', { name: label, reason: String((err && err.message) || '-') }), 'error');
                  failed = !current;
                  return false;
              }
              if (disposed) return false;
              let version = 0;
              if (abi().isSidBytes(data)) {
                  try { const head = Model().parseSidHeader(data); version = head ? head.version | 0 : 0; } catch (_err) { version = 0; }
              }
              const sha256 = await sha256Hex(data);
              const lookup = lib.resolve({ md5: info.md5, sha256, path, shipped: o.shipped || null });
              const count = Math.max(1, info.subtunes | 0);
              const wanted = o.subtune === undefined || o.subtune === null ? info.startSubtune | 0 : o.subtune | 0;
              const subtune = Math.min(count - 1, Math.max(0, wanted));
              if (phase === 'playing') stop();
              clearMutes();
              const entry = {
                  bytes: data, name: label, path, companion: companionBytes, info, version, sha256,
                  shipped: o.shipped || null, lookup, demo: lookup.demo, subtune,
                  lengthMs: lengthMsFor(lookup.lengths, subtune, prefs.seconds)
              };
              const liveInfo = await loadLive(entry);
              if (disposed || !liveInfo) return false;
              entry.info = Object.assign({}, info, liveInfo, { md5: liveInfo.md5 || info.md5 });
              current = entry;
              wantSubtune = null;
              failed = false;
              silent = false;
              if (path) files.recent.add(path, label);
              if (lib.opened) lib.opened();
              if (path) lib.recentChanged();
              renderAll();
              say(label);
              return true;
          } catch (_err) {
              if (!disposed) { say(tr('sd_pl_err_engine'), 'error'); renderMutes(); }
              failed = !current;
              return false;
          } finally {
              settle();
          }
      }

      // Back in the Player view: reload the tune only if the player's engine was lost (crash or close).
      async function reclaim() {
          if (!current || owns || busy || disposed) return;
          busy = true;
          sync();
          try {
              const info = await loadLive(current);
              if (info && current) { current.info = Object.assign({}, current.info, info); renderAll(); }
          } catch (_err) {
              if (!disposed && current) say(tr('sd_pl_err_engine'), 'error');
          } finally {
              settle();
          }
      }

      // Leaving the Player view stops the player's engine (as the Tracker does); the tune stays loaded.
      function release() {
          if (!owns || disposed) return;
          const live = v.live('player');
          if (live) live.stop();
          phase = 'stopped';
          if (current) renderTime(0);
          sync();
      }

      function onView() {
          if (v.view() === 'player') {
              if (regs && typeof regs.refresh === 'function') regs.refresh();
              leaveAfterLoad = false;
              if (!v.live('player')) owns = false;
              reclaim();
          } else if (busy) leaveAfterLoad = true;
          else release();
      }

      async function play() {
          if (!current || busy || phase === 'playing') return;
          if (!v.live('player')) { owns = false; await reclaim(); }
          const live = liveIfOwned();
          if (!live || !current) return;
          if (typeof v.beforePlay === 'function') v.beforePlay();
          if (lengthDirty) { live.setCtls([[CTL().LENGTH_MS, current.lengthMs]]); lengthDirty = false; }
          live.play();
          phase = 'playing';
          playStart = root.performance.now();
          heard = false;
          sync();
          startPeak();
      }

      function pause() {
          const live = liveIfOwned();
          if (live) live.pause();
          if (phase === 'playing') phase = 'paused';
          sync();
      }

      function stop() {
          const live = liveIfOwned();
          if (live) {
              live.stop();
              if (current) live.setCtls([[CTL().LENGTH_MS, current.lengthMs]]);
          }
          lengthDirty = false;
          phase = 'stopped';
          if (current) renderTime(0);
          sync();
      }

      function selectSubtune(n) {
          if (!current || busy) return;
          const count = Math.max(1, current.info.subtunes | 0);
          const target = Math.min(count - 1, Math.max(0, n | 0));
          if (target === current.subtune) return;
          current.subtune = target;
          wantSubtune = target;
          wantSince = root.performance.now();
          current.lengthMs = lengthMsFor(current.lookup.lengths, target, prefs.seconds);
          lengthDirty = false;
          const live = liveIfOwned();
          if (live) {
              live.setCtls([[CTL().LENGTH_MS, current.lengthMs]]);
              live.selectSubtune(target);
          }
          if (phase === 'ended') phase = 'stopped';
          pl('subtune').value = String(target);
          renderDuration();
          renderTime(0);
          sync();
      }

      function setLoop(onOff) {
          prefs.loop = !!onOff;
          storePrefs(prefs);
          const live = liveIfOwned();
          if (live) live.setLoop(prefs.loop);
          sync();
      }

      // The worklet posts a snapshot with ended:true before 'ended' when the loop is off (plan 0 c).
      function onSnap(s, owner) {
          if (owner !== 'player' || !owns || !s || !current || disposed) return;
          const was = phase;
          if (s.playing) phase = 'playing';
          else if (s.ended) phase = 'ended';
          else if (phase === 'playing') phase = 'paused';
          const n = s.subtune | 0;
          // A snapshot already in flight still reports the old subtune: wait for the requested one (or 500 ms).
          if (wantSubtune !== null && (n === wantSubtune || root.performance.now() - wantSince > 500)) wantSubtune = null;
          if (wantSubtune === null && n !== current.subtune && n >= 0 && n < Math.max(1, current.info.subtunes | 0)) {
              current.subtune = n;
              current.lengthMs = lengthMsFor(current.lookup.lengths, n, prefs.seconds);
              pl('subtune').value = String(n);
              renderDuration();
          }
          renderTime(s.ms);
          if (regs && s.regs) regs.update(s.regs, s.clock);
          if (was !== phase) {
              sync();
              if (phase === 'playing') startPeak();
          }
      }

      // The player's own peak (plan 0 h data-sd-peak), plus the silence watch for RSID/BASIC tunes.
      function startPeak() {
          if (raf || disposed) return;
          const tick = () => {
              raf = 0;
              if (disposed) return;
              const live = liveIfOwned();
              const now = root.performance.now();
              if (live && live.analyser) {
                  const a = live.analyser;
                  if (!peakBuf || peakBuf.length !== a.fftSize) peakBuf = new Float32Array(a.fftSize);
                  a.getFloatTimeDomainData(peakBuf);
                  let peak = 0;
                  for (let i = 0; i < peakBuf.length; i++) { const x = Math.abs(peakBuf[i]); if (x > peak) peak = x; }
                  if (peak > PEAK_LEVEL) { lastLoud = now; heard = true; }
              }
              const loud = now - lastLoud <= PEAK_HOLD_MS;
              el.dataset.sdPeak = loud ? '1' : '0';
              if (phase === 'playing' && !live) { phase = 'stopped'; sync(); }
              if (phase === 'playing' && !heard && !silent && now - playStart > SILENCE_MS) { silent = true; renderNote(); }
              if (phase === 'playing' || loud) raf = root.requestAnimationFrame(tick);
          };
          raf = root.requestAnimationFrame(tick);
      }

      // ---- rendering ------------------------------------------------------------------------------------

      function modelText(m) { return m === 1 ? '6581' : m === 2 ? '8580' : m === 3 ? tr('sd_pl_any') : tr('sd_pl_unknown'); }
      function clockText(c) { return c === 1 ? 'PAL' : c === 2 ? 'NTSC' : c === 3 ? tr('sd_pl_any') : tr('sd_pl_unknown'); }

      function renderTime(ms) {
          const M = Model();
          pl('time').textContent = current ? M.formatMs(Math.max(0, ms | 0)) + ' / ' + M.formatMs(current.lengthMs) : '--:-- / --:--';
          if (nowBeam) nowBeam.style.transform = 'scaleX(' + (current ? Math.min(1, Math.max(0, ms | 0) / current.lengthMs).toFixed(4) : 0) + ')';
      }

      function renderDuration() {
          if (!current) { infoEl('duration').textContent = '-'; return; }
          const text = Model().formatMs(current.lengthMs);
          infoEl('duration').textContent = lengthKnown(current.lookup.lengths, current.subtune) ? text : fmt('sd_pl_len_default', { time: text });
      }

      function renderSubtunes() {
          const sel = pl('subtune');
          sel.textContent = '';
          if (!current) return;
          const count = Math.max(1, current.info.subtunes | 0);
          for (let i = 0; i < count; i++) {
              const opt = document.createElement('option');
              opt.value = String(i);
              opt.textContent = String(i + 1) + (lengthKnown(current.lookup.lengths, i) ? DOT + Model().formatMs(current.lookup.lengths[i]) : '');
              sel.appendChild(opt);
          }
          sel.value = String(current.subtune);
      }

      function renderMutes() {
          const box = el.querySelector('[data-sd-pl-mutes]');
          box.textContent = '';
          const sids = current ? Math.max(1, Math.min(3, current.info.sids | 0)) : 1;
          for (let s = 0; s < sids; s++) {
              for (let vo = 0; vo < 3; vo++) {
                  const key = s + ':' + vo;
                  const b = document.createElement('button');
                  b.type = 'button';
                  b.className = 'ss-key is-mini ss-sd-pl-mute';
                  b.setAttribute('data-tone', 'amber');
                  b.setAttribute('data-sd-pl-mute', key);
                  b.setAttribute('aria-pressed', muted.has(key) ? 'true' : 'false');
                  b.title = fmt('sd_pl_mute_voice', { sid: s + 1, voice: vo + 1 });
                  b.setAttribute('aria-label', b.title);
                  b.textContent = sids > 1 ? (s + 1) + '.' + (vo + 1) : String(vo + 1);
                  box.appendChild(b);
              }
          }
      }

      function renderNote() {
          const info = current && current.info;
          noteEl.hidden = !(info && (info.compat | 0) >= 2 && (romsMissing || silent));
      }

      function renderInfo() {
          const set = (k, text) => { infoEl(k).textContent = text; };
          const stilTitle = el.querySelector('[data-sd-pl-stil-title]');
          const stilEl = infoEl('stil');
          if (!current) {
              for (const [k] of INFO) set(k, '-');
              stilTitle.hidden = true;
              stilEl.hidden = true;
              stilEl.textContent = '';
              return;
          }
          const info = current.info;
          set('title', info.title || current.name);
          set('author', info.author || '-');
          set('released', info.released || '-');
          set('format', (info.format || '-') + (current.version ? ', v' + current.version : ''));
          set('addresses', addresses(info));
          set('model', fmt('sd_pl_file_used', { file: modelText((info.models || [])[0] | 0), used: modelText(info.effModel | 0) }));
          set('clock', fmt('sd_pl_file_used', { file: clockText(info.clock | 0), used: clockText(info.effClock | 0) }));
          set('sids', String(Math.max(1, info.sids | 0)));
          set('subtunes', String(Math.max(1, info.subtunes | 0)));
          renderDuration();
          const stil = current.lookup.stil;
          stilTitle.hidden = !stil;
          stilEl.hidden = !stil;
          stilEl.textContent = stilText(stil);
      }

      function renderAll() {
          renderInfo();
          if (nowTitle) {
              nowTitle.textContent = current ? current.info.title || current.name : '';
              nowBy.textContent = current ? [current.info.author, current.info.released].filter(Boolean).join(DOT) : '';
          }
          if (v.toolbar && v.toolbar.setDoc) v.toolbar.setDoc(current ? current.info.title || current.name : '');
          renderSubtunes();
          renderMutes();
          renderTime(0);
          renderNote();
          if (regs && current && typeof regs.setSidCount === 'function') regs.setSidCount(Math.max(1, current.info.sids | 0));
          sync();
      }

      // The library found new lookups (index/demos loaded, HVSC documents read): refresh lengths and STIL.
      function relookup() {
          if (!current || disposed) return;
          current.lookup = lib.resolve({ md5: current.info.md5, sha256: current.sha256, path: current.path, shipped: current.shipped });
          current.demo = current.lookup.demo;
          refreshLength();
          renderInfo();
          renderSubtunes();
          sync();
      }

      // LENGTH_MS restarts the position (plan 0 a), so a playing tune gets it at the next stop or play.
      function refreshLength() {
          if (!current) return;
          const ms = lengthMsFor(current.lookup.lengths, current.subtune, prefs.seconds);
          if (ms === current.lengthMs) return;
          current.lengthMs = ms;
          if (phase === 'playing') lengthDirty = true;
          else { applyCtl([[CTL().LENGTH_MS, ms]]); renderTime(0); }
          renderDuration();
      }

      // MODEL and CLOCK change the effective values the info panel shows.
      async function refreshInfo() {
          const live = liveIfOwned();
          if (!live || !current) return;
          try {
              const info = await live.info();
              if (current && owns) { current.info = Object.assign({}, current.info, info); renderInfo(); }
          } catch (_err) { /* keep the shown info */ }
      }

      function toggleMute(key) {
          if (!current) return;
          const [s, vo] = key.split(':').map(Number);
          const mute = !muted.has(key);
          if (mute) muted.add(key);
          else muted.delete(key);
          const live = liveIfOwned();
          if (live) live.mute(s, vo, mute);
          const b = el.querySelector('[data-sd-pl-mute="' + key + '"]');
          if (b) b.setAttribute('aria-pressed', mute ? 'true' : 'false');
      }

      function showPrefs() {
          pl('model').value = String(prefs.model);
          pl('clock').value = String(prefs.clock);
          pl('filter').checked = prefs.filter === 1;
          pl('digiboost').checked = prefs.digiboost === 1;
          for (const [name] of SLIDERS) { pl(name).value = String(prefs[name]); outEl(name).textContent = String(prefs[name]); }
          pl('seconds').value = String(prefs.seconds);
          if (v.sync) v.sync(el);
      }

      // ---- files, export, editor hand-over ---------------------------------------------------------------

      function sayReadError(err, name) {
          const shown = (err && err.fileName) || name || '-';
          say(fmt(err && err.code === 'file_too_large' ? 'sd_pl_err_too_large' : 'sd_pl_err_read', { name: shown }), 'error');
      }

      async function pickDesktop() {
          const exts = lib.extensions();
          let list = null;
          try {
              list = await files.pickOpen({ multiple: true, extensions: exts, filterLabel: tr('sd_pl_tunes'), maxBytes: MAX_FILE_BYTES });
          } catch (err) {
              sayReadError(err, '-');
              return;
          }
          if (!list || !list.length || disposed) return;
          const { main, companion } = pair(list, exts);
          if (main) await open(main.bytes, main.name, { path: main.path, companion: companion ? { name: companion.name, bytes: companion.bytes, path: companion.path } : null });
      }

      async function pickUpload() {
          let list = null;
          try { list = await files.upload({ multiple: true, accept: lib.uploadAccept(), maxBytes: MAX_FILE_BYTES }); } catch (err) { sayReadError(err, '-'); return; }
          if (!list || !list.length || disposed) return;
          const { main, companion } = pair(list, lib.extensions());
          if (main) await open(main.bytes, main.name, { companion });
      }

      async function exportWav() {
          if (!current || exporting || busy) return;
          const entry = current;
          const subtune = entry.subtune;
          exporting = true;
          sync();
          say(tr('sd_pl_exporting'));
          try {
              const out = await host.renderer().render({
                  engine: 'sidplay', bytes: copy(entry.bytes), name: entry.name,
                  companion: entry.companion ? copy(entry.companion) : undefined,
                  subtune, lengthMs: entry.lengthMs, skipMs: 0, ctl: settingsCtl(prefs, CTL())
              });
              const wav = new Uint8Array(out.wav);
              const fileName = exportName(entry.name, subtune, entry.info.subtunes | 0);
              if (v.readonly()) {
                  files.download(fileName, wav, 'audio/wav');
                  say(fmt('sd_pl_exported', { name: fileName }));
              } else {
                  const target = await files.pickSave({ defaultName: fileName, extension: 'wav' });
                  if (!target) { say(entry.name); return; }
                  await files.write(target, wav);
                  say(fmt('sd_pl_exported', { name: baseName(target) }));
              }
          } catch (_err) {
              if (!disposed) say(tr('sd_pl_err_export'), 'error');
          } finally {
              exporting = false;
              sync();
          }
      }

      // Only the shipped demos have their .sng (spec 6); the match is the file's SHA-256 (plan 0 i).
      async function openInEditor() {
          if (!current || !current.demo || busy) return;
          const d = current.demo;
          let bytes;
          try { bytes = await host.fetchBytes(host.ASSETS.demos + d.sng); } catch (_err) { say(fmt('sd_pl_err_read', { name: d.sng }), 'error'); return; }
          if (disposed) return;
          const ok = await v.openBytes(bytes, d.sng, { view: 'editor' });
          if (ok && !disposed) stop();
          if (ok && d.settings && typeof d.settings === 'object') v.settings.set(d.settings);
      }

      function keydown(e) {
          if (!current || busy || disposed || e.ctrlKey || e.metaKey || e.altKey) return false;
          const t = e.target;
          if (t && typeof t.closest === 'function' && t.closest('input, select, textarea, [contenteditable="true"]')) return false;
          if (e.code === 'Space' || e.key === ' ') {
              e.preventDefault();
              if (phase === 'playing') pause();
              else play();
              return true;
          }
          if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
              e.preventDefault();
              selectSubtune(current.subtune + (e.key === 'ArrowLeft' ? -1 : 1));
              return true;
          }
          return false;
      }

      // ---- wiring ------------------------------------------------------------------------------------------

      on(el, 'click', (e) => {
          const mute = e.target.closest('[data-sd-pl-mute]');
          if (mute && el.contains(mute)) { if (!mute.disabled) toggleMute(mute.getAttribute('data-sd-pl-mute')); return; }
          const b = e.target.closest('[data-sd-action]');
          if (!b || !el.contains(b) || b.disabled) return;
          const a = b.dataset.sdAction;
          if (a === 'pl-open') pickDesktop();
          else if (a === 'pl-upload') pickUpload();
          else if (a === 'pl-folder') lib.pickFolder();
          else if (a === 'pl-play') play();
          else if (a === 'pl-pause') pause();
          else if (a === 'pl-stop') stop();
          else if (a === 'pl-prev') { if (current) selectSubtune(current.subtune - 1); }
          else if (a === 'pl-next') { if (current) selectSubtune(current.subtune + 1); }
          else if (a === 'pl-loop') setLoop(!prefs.loop);
          else if (a === 'pl-export') exportWav();
          else if (a === 'pl-open-editor') openInEditor();
      });
      on(pl('subtune'), 'change', () => selectSubtune(Number(pl('subtune').value)));
      on(pl('model'), 'change', () => {
          prefs.model = clampInt(pl('model').value, 0, 2, 0);
          storePrefs(prefs);
          applyCtl([[CTL().MODEL, prefs.model]]);
          refreshInfo();
      });
      on(pl('clock'), 'change', () => {
          prefs.clock = clampInt(pl('clock').value, 0, 2, 0);
          storePrefs(prefs);
          applyCtl([[CTL().CLOCK, prefs.clock]]);
          refreshInfo();
      });
      on(pl('filter'), 'change', () => {
          prefs.filter = pl('filter').checked ? 1 : 0;
          storePrefs(prefs);
          applyCtl([[CTL().FILTER, prefs.filter]]);
      });
      on(pl('digiboost'), 'change', () => {
          prefs.digiboost = pl('digiboost').checked ? 1 : 0;
          storePrefs(prefs);
          applyCtl([[CTL().DIGI_BOOST, prefs.digiboost]]);
      });
      for (const [name, ctl] of SLIDERS) {
          on(pl(name), 'input', () => {
              prefs[name] = clampInt(pl(name).value, 0, 1000, 500);
              outEl(name).textContent = String(prefs[name]);
              applyCtl([[CTL()[ctl], prefs[name]]]);
          });
          on(pl(name), 'change', () => storePrefs(prefs));
      }
      on(pl('seconds'), 'change', () => {
          prefs.seconds = clampInt(pl('seconds').value, 1, MAX_SECONDS, DEFAULT_SECONDS);
          pl('seconds').value = String(prefs.seconds);
          storePrefs(prefs);
          refreshLength();
      });
      // A drop on the Player is the Player's: the panel's own drop handler (editor) must not see it too.
      on(el, 'drop', (e) => e.stopPropagation());
      const offDrop = files.onDrop(el, (list) => {
          if (!list || !list.length || disposed) return;
          const { main, companion } = pair(list, lib.extensions());
          if (main) open(main.bytes, main.name, { companion });
      }, (names) => { if (!disposed) for (const name of names) say(fmt('sd_pl_err_too_large', { name }), 'error'); });
      offs.push(v.on('snapshot', onSnap));
      offs.push(v.on('view', onView));

      function currentInfo() {
          if (!current) return null;
          return { bytes: current.bytes.slice(), name: current.name, subtune: current.subtune, info: current.info, lengthMs: current.lengthMs };
      }

      function dispose() {
          if (disposed) return;
          if (owns) { const live = v.live('player'); if (live) live.stop(); }
          disposed = true;
          if (pending) { pending.resolve(false); pending = null; }
          if (raf) root.cancelAnimationFrame(raf);
          raf = 0;
          life.abort();
          for (const off of offs) if (typeof off === 'function') off();
          if (typeof offDrop === 'function') offDrop();
          if (regs) { try { regs.dispose(); } catch (_err) { /* already gone */ } regs = null; }
          lib.dispose();
          owns = false;
          current = null;
          el.remove();
      }
      if (v.signal) v.signal.addEventListener('abort', dispose, { once: true });

      showPrefs();
      renderAll();
      return { open, stop, current: currentInfo, render: () => { renderAll(); lib.render(); }, keydown, dispose };
  }

  return {
      create,
      MAX_SECONDS,
      DEFAULT_SECONDS,
      PREFS_KEY,
      helpers: { normalizePrefs, settingsCtl, lengthMsFor, lengthKnown, exportName, stateOf, addresses, sha256Js, sha256Hex }
  };
});
