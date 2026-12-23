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
      let vuEls = [];
      let scopeBuf = null;
      let scopeColor = '';

      const T = (key) => esc(tr(key));
      const on = (target, type, fn) => target.addEventListener(type, fn, { signal: sig });
      const el = document.createElement('div');
      el.className = 'ss-tk-player';
      el.dataset.tkPlState = 'empty';
      el.dataset.tkPeak = '0';
      const icon = (name, size) => (root.SynthStudioIcons ? root.SynthStudioIcons.svg(name, size || 16) : '');
      const tkey = (action, key, symbol, cls) => `<button type="button" class="ss-key ${cls}" data-tk-action="${action}" title="${T(key)}" aria-label="${T(key)}" disabled>${icon(symbol, 20)}</button>`;
      const bkey = (action, key, symbol, off) => `<button type="button" class="ss-key is-small ss-tk-pl-key" data-tk-action="${action}" title="${T(key)}"${off ? ' disabled' : ''}>${icon(symbol)}<span>${T(key)}</span></button>`;
      el.innerHTML = `
          <div class="ss-dev-console ss-tk-console" role="toolbar" aria-label="${T('tk_view_player')}">
              <div class="ss-tk-tbtns">${tkey('pl-play', 'tk_pl_play', 'play', 'is-primary ss-tk-play')}${tkey('pl-pause', 'tk_pl_pause', 'pause', '')}${tkey('pl-stop', 'tk_pl_stop', 'stop', '')}</div>
              <div class="ss-display ss-glass ss-tk-display">
                  <div class="ss-lcd-cell ss-tk-celltime"><span class="ss-lcd-cap">${T('tk_pl_duration')}</span><span class="ss-tk-big" data-tk-pl="time">--:-- / --:--</span></div>
                  <div class="ss-lcd-cell ss-tk-celltext"><span class="ss-lcd-cap">${T('tk_pos')}</span><span class="ss-tk-pl-pos" data-tk-pl="pos"></span></div>
                  <div class="ss-lcd-cell ss-tk-celltoggles"><label class="ss-tk-lcdtoggle"><input type="checkbox" data-tk-pl="loop"><span>${T('tk_pl_loop')}</span></label></div>
              </div>
          </div>
          <div class="ss-tk-tools ss-tk-pl-bar">
              ${bkey('pl-open', 'tk_pl_open', 'open')}${bkey('pl-upload', 'tk_pl_upload', 'upload')}
              <select class="ss-field ss-tk-pl-recent" data-tk-pl="recent" aria-label="${T('tk_pl_recent')}"></select>
              ${bkey('pl-export', 'tk_pl_export', 'audio', true)}${bkey('pl-open-editor', 'tk_pl_open_editor', 'pencil', true)}
              <span class="ss-tk-pl-sound">
                  <label class="ss-tk-pl-field"><span class="ss-eng">${T('tk_pl_filter')}</span><select class="ss-field" data-tk-pl="filter">${FILTER_KEYS.map((k, i) => '<option value="' + i + '">' + T(k) + '</option>').join('')}</select></label>
                  <label class="ss-tk-pl-field"><span class="ss-eng">${T('tk_pl_separation')}</span><input type="range" data-tk-pl="separation" data-ss-kind="hfader" min="0" max="200" step="5" value="100"><output class="ss-val" data-tk-pl="separation-out">100%</output></label>
              </span>
          </div>
          <div class="ss-tk-pl-main">
              <section class="ss-plate ss-tk-pl-info-panel">
                  <dl class="ss-tk-pl-glass ss-tk-pl-info">
                      <dt>${T('tk_pl_title')}</dt><dd data-tk-pl-info="title">-</dd>
                      <dt>${T('tk_pl_format')}</dt><dd data-tk-pl-info="type">-</dd>
                      <dt>${T('tk_pl_tracker')}</dt><dd data-tk-pl-info="tracker">-</dd>
                      <dt>${T('tk_pl_artist')}</dt><dd data-tk-pl-info="artist">-</dd>
                      <dt>${T('tk_pl_engine')}</dt><dd data-tk-pl-info="engine">-</dd>
                      <dt>${T('tk_pl_channels')}</dt><dd data-tk-pl-info="channels">-</dd>
                      <dt>${T('tk_pl_duration')}</dt><dd data-tk-pl-info="duration">-</dd>
                  </dl>
                  <label class="ss-tk-pl-field"><span class="ss-eng">${T('tk_pl_subsong')}</span><select class="ss-field" data-tk-pl="subsong" disabled></select></label>
                  <div class="ss-tk-pl-text" data-tk-pl="message-box" hidden>
                      <h4 class="ss-eng">${T('tk_pl_message')}</h4>
                      <pre class="ss-tk-pl-glass ss-tk-pl-message" data-tk-pl-info="message"></pre>
                  </div>
                  <h4 class="ss-eng" data-tk-pl="names-title">${T('tk_pl_samples')}</h4>
                  <ol class="ss-tk-pl-glass ss-tk-pl-names" data-tk-pl-info="names"></ol>
              </section>
              <section class="ss-plate ss-tk-pl-deck">
                  <div class="ss-tk-pl-glass ss-tk-pl-screen">
                      <span class="ss-tk-pl-drop" aria-hidden="true">${icon('tracker', 44)}</span>
                      <b class="ss-tk-pl-now" data-tk-pl="now" data-truncate></b>
                      <p class="ss-tk-pl-status" data-tk-pl="status" role="status" aria-live="polite">${T('tk_pl_drop')}</p>
                      <button type="button" class="ss-key is-primary ss-tk-pl-first" data-tk-action="pl-open">${icon('open')}<span>${T('tk_pl_open')}</span></button>
                      <canvas class="ss-tk-pl-scope" data-tk-pl="scope" role="img" aria-label="${T('tk_pl_scope')}"></canvas>
                  </div>
                  <input type="range" class="ss-tk-pl-seek" data-tk-pl="seek" data-ss-kind="hfader" min="0" max="1" step="0.1" value="0" aria-label="${T('tk_pl_seek')}" hidden>
                  <div class="ss-tk-gridwrap ss-tk-pl-grid" data-tk-pl="grid" tabindex="0" role="region" aria-label="${T('tk_pl_patterns')}">
                      <div class="ss-tk-gridhead" data-tk-pl="vu" role="img" aria-label="${T('tk_pl_vu')}"></div>
                      <div class="ss-tk-pl-pattern" data-tk-pl="pattern"></div>
                  </div>
              </section>
          </div>`;
      container.appendChild(el);
      const pl = (name) => el.querySelector('[data-tk-pl="' + name + '"]');
      const infoEl = (name) => el.querySelector('[data-tk-pl-info="' + name + '"]');
      const act = (name) => el.querySelector('[data-tk-action="' + name + '"]');
      pl('filter').value = String(settings.filter);
      const offFinish = v.on('finish', () => { scopeColor = ''; if (!raf) drawScope(null, 0); });
      if (typeof offFinish === 'function') offs.push(offFinish);

      function say(text, tone) {
          const s = pl('status');
          s.textContent = text || '';
          if (tone) s.dataset.tone = tone;
          else delete s.dataset.tone;
      }

      function sync() {
          if (disposed) return;
          if (playing && !(owns && v.live('player'))) playing = false;
          const has = !!current;
          el.dataset.tkPlState = busy ? 'loading' : !has ? 'empty' : playing ? 'playing' : 'ready';
          el.querySelectorAll('[data-tk-action="pl-open"]').forEach((b) => { b.disabled = busy; });
          act('pl-upload').disabled = busy;
          act('pl-play').disabled = !has || busy;
          act('pl-play').setAttribute('aria-pressed', String(playing));
          act('pl-pause').disabled = !has || busy || !playing;
          act('pl-stop').disabled = !has || busy;
          act('pl-export').disabled = !has || busy || exporting;
          act('pl-open-editor').disabled = !has || busy || !current.info.editable;
          pl('subsong').disabled = !has || busy || current.info.subsongs <= 1;
          pl('subsong').parentElement.hidden = !has || current.info.subsongs <= 1;
          pl('filter').disabled = has && current.engine === 'hvl';
      }

      function settle() {
          busy = false;
          sync();
          if (v.refresh) v.refresh(); // the device bar shows the name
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
          // Plan 6 (SID Studio): PSID/RSID files belong to the SID Player; offer the hand-off instead of failing.
          if (root.SynthStudioSidAbi?.isSidBytes?.(data)) {
              if (await v.confirm(tr('sd_handoff_title'), tr('sd_handoff_text'))) v.root.dispatchEvent(new CustomEvent('aurago:synth-studio-open-sid', { bubbles: true, detail: { bytes: data, name: label, path: String(o.path || '') } }));
              return false;
          }
          let companions = Array.isArray(o.files) ? o.files.filter((f) => f && f.name && f.bytes) : [];
          const companionBytes = companions.reduce((n, f) => n + (f.bytes.length || f.bytes.byteLength || 0), 0);
          if (companions.length > 64 || companionBytes > MAX_FILE_BYTES) { say(tr('tk_pl_err_too_large', { name: label }), 'error'); return false; }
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
                      if (e === 'uade' && root.SynthStudioTrackerUade) companions = (await root.SynthStudioTrackerUade.companions(v, { bytes: data, name: label, path: String(o.path || ''), files: companions })).files;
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
          if (!current || busy || playing) return;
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
          const useInstruments = (info.instrumentNames || []).some(Boolean);
          pl('names-title').textContent = tr(useInstruments ? 'tk_pl_instruments' : 'tk_pl_samples');
          const names = useInstruments ? info.instrumentNames : (info.sampleNames || []);
          infoEl('names').innerHTML = names.map((n) => '<li>' + esc(n) + '</li>').join('');
          // For a MOD the message is the list of sample names again: show it once.
          const lines = (list) => list.map((n) => String(n).trim()).filter(Boolean).join('\n');
          const message = info.message || '';
          infoEl('message').textContent = message;
          pl('message-box').hidden = !message.trim() || lines(message.split(/\r?\n/)) === lines(names);
          pl('now').textContent = info.title || current.name;
          const subNames = info.subsongNames || [];
          pl('subsong').innerHTML = Array.from({ length: Math.max(1, info.subsongs) }, (_, i) =>
              '<option value="' + i + '">' + (i + 1) + (subNames[i] ? ' ' + esc(subNames[i]) : '') + '</option>').join('');
          pl('subsong').value = String(Math.max(0, info.subsong | 0));
          pl('seek').hidden = !info.seekable;
          pl('seek').value = '0';
          const channels = Math.min(64, Math.max(0, info.channels | 0));
          pl('vu').innerHTML = '<span></span>' + Array.from({ length: channels }, (_, c) => '<span class="ss-tk-chead" style="--ss-tk-hue: var(--ss-color-' + (c % 8) + ')">'
              + '<span class="ss-tk-chnum">CH ' + (c + 1) + '</span><span class="ss-tk-vu"><i></i></span></span>').join('');
          vuEls = Array.from(pl('vu').querySelectorAll('.ss-tk-vu > i'));
          pl('grid').style.setProperty('--ss-tk-ch', String(Math.max(1, channels)));
          pl('grid').scrollTop = 0;
          drawScope(null, 0);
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
          for (let c = 0; c < vuEls.length; c++) {
              const l = vu && vu.length > c * 2 ? vu[c * 2] : 0;
              const r = vu && vu.length > c * 2 + 1 ? vu[c * 2 + 1] : 0;
              vuEls[c].style.transform = 'scaleX(' + Math.min(1, Math.sqrt(Math.max(0, l, r))).toFixed(3) + ')';
          }
      }

      function markRow(row) {
          if (row === markedRow) return;
          if (rowEls[markedRow]) rowEls[markedRow].classList.remove('is-play');
          markedRow = row;
          const r = rowEls[row];
          if (!r) return;
          r.classList.add('is-play');
          const box = pl('grid');
          box.scrollTop = Math.max(0, r.offsetTop - (box.clientHeight + pl('vu').offsetHeight - r.offsetHeight) / 2);
      }

      // libopenmpt writes a cell as "C-5 03 v64 C1B"; the columns get the tones of the editor. A MOD has no volume column.
      const FIELDS = ['note', 'sample', 'vol', 'effect'];
      function cellMarkup(text, mod) {
          const parts = String(text).trim().split(/\s+/);
          if (parts.length !== 4) return '<span class="ss-tk-cell">' + esc(text) + '</span>';
          return '<span class="ss-tk-cell">' + parts.map((part, i) => {
              if (mod && i === 2) return '';
              const none = /^\.+$/.test(part);
              return '<span class="ss-tk-f ss-tk-f-' + FIELDS[i] + (none ? ' is-dim' : '') + '">' + (none && !i ? '---' : esc(part)) + '</span>';
          }).join('') + '</span>';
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
          const mod = /^mod$/i.test(current && current.info.type);
          box.innerHTML = rows.map((cells, r) => '<div class="ss-tk-row' + (r % 16 === 0 ? ' is-bar' : r % 4 === 0 ? ' is-beat' : '') + '" data-row="' + r + '"><span class="ss-tk-rownum">' + pad(r) + '</span>'
              + cells.map((c) => cellMarkup(c, mod)).join('') + '</div>').join('');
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

      // Without an analyser it draws the resting beam.
      function drawScope(analyser, now) {
          const n = analyser ? analyser.fftSize : 0;
          if (analyser) {
              if (!scopeBuf || scopeBuf.length !== n) scopeBuf = new Float32Array(n);
              analyser.getFloatTimeDomainData(scopeBuf);
              let peak = 0;
              for (let i = 0; i < n; i++) { const a = Math.abs(scopeBuf[i]); if (a > peak) peak = a; }
              if (peak > PEAK_LEVEL) lastLoud = now;
          }
          const cv = pl('scope');
          const g = cv.getContext('2d');
          if (!g) return;
          if (!scopeColor) scopeColor = root.getComputedStyle(cv).color || '#86f3df';
          const ratio = root.devicePixelRatio || 1;
          const w = cv.clientWidth;
          const h = cv.clientHeight;
          if (!w || !h) return;
          if (cv.width !== Math.round(w * ratio) || cv.height !== Math.round(h * ratio)) { cv.width = Math.round(w * ratio); cv.height = Math.round(h * ratio); }
          g.setTransform(ratio, 0, 0, ratio, 0, 0);
          g.clearRect(0, 0, w, h);
          g.strokeStyle = scopeColor;
          g.lineJoin = 'round';
          g.beginPath();
          for (let x = 0; x <= w; x++) {
              const y = h / 2 - (n ? scopeBuf[Math.min(n - 1, Math.floor((x / w) * n))] : 0) * (h / 2) * 0.9;
              if (x) g.lineTo(x, y);
              else g.moveTo(x, y);
          }
          // a wide faint pass under the beam gives it the glow of the other displays
          g.globalAlpha = 0.16; g.lineWidth = 6; g.stroke();
          g.globalAlpha = 1; g.lineWidth = 1.5; g.stroke();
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
              if (playing && !(owns && v.live('player'))) { playing = false; sync(); }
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
      if (typeof root.ResizeObserver === 'function') {
          const watch = new root.ResizeObserver(() => { if (!raf) drawScope(null, 0); });
          watch.observe(pl('scope'));
          offs.push(() => watch.disconnect());
      }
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
      // Space starts and stops, as in the editor.
      function keydown(e) {
          if (e.key !== ' ' || e.repeat || e.ctrlKey || e.metaKey || !current) return false;
          if (playing) stop(); else play();
          return true;
      }
      return { open, stop, dispose, keydown, name: () => (current ? current.name : '') };
  }

  return {
      create,
      MAX_SECONDS,
      helpers: { formatTime, manifestExtensions, uploadAccept, splitSelection, ctlPairs, exportName }
  };
});
