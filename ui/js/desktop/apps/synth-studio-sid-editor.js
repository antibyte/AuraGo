// SPDX-License-Identifier: MIT
// Synth Studio SID Studio: the GoatTracker editor view (transport, order lists, pattern grid, keyboard, MIDI, jam,
// song settings). Plan 3 fills [data-sd-side] and the drawer.
// Adapted from synth-studio-tracker-editor.js
(function () {
  'use strict';
  const PREF_KEY = 'aurago:synth-studio:sid-editor:1';
  const FIELDS = ['note', 'instr', 'cmd', 'data'];
  const VOICES = [0, 1, 2];
  const HEX_SET = { adparam: 4, playerAddr: 4, zeroPage: 2 };
  const POPT = [['BUFFERED', 'sd_popt_buffered'], ['SOUNDEFFECTS', 'sd_popt_soundeffects'], ['VOLUME', 'sd_popt_volume'], ['AUTHORINFO', 'sd_popt_authorinfo'],
      ['ZPGHOSTREGS', 'sd_popt_zpghost'], ['NOOPTIMIZATION', 'sd_popt_noopt'], ['FULLBUFFERED', 'sd_popt_fullbuffered']];
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
  const int = (x, def) => (Number.isFinite(x) ? x | 0 : def);
  function readPrefs() { try { return JSON.parse(localStorage.getItem(PREF_KEY) || '{}') || {}; } catch (_) { return {}; } }
  // The panel keeps `settings` in the same key, so every write merges into what is stored.
  function writePrefs(patch) { try { localStorage.setItem(PREF_KEY, JSON.stringify(Object.assign(readPrefs(), patch))); } catch (_) { /* private mode */ } }

  function create(v, container) {
      const M = window.SynthStudioSidModel, K = window.SynthStudioSidKeys;
      const tr = v.tr, esc = v.esc, fmt = v.fmt;
      const stored = readPrefs();
      const prefs = {
          octave: clamp(int(stored.octave, 3), K.OCTAVES.min, K.OCTAVES.max), step: clamp(int(stored.step, 1), 0, 16),
          follow: stored.follow !== false, highlight: stored.highlight === 16 ? 16 : 4, volume: clamp(int(stored.volume, 80), 0, 100)
      };
      const savePrefs = () => writePrefs({ octave: prefs.octave, step: prefs.step, follow: prefs.follow, highlight: prefs.highlight, volume: prefs.volume });
      const ac = new AbortController(), sig = ac.signal;
      v.signal.addEventListener('abort', () => ac.abort(), { once: true });
      let edit = false, disposed = false, midi = null, midiOn = false, lastSnap = null, clip = null, drag = null, solo = -1, playSig = '', playLead = -1;
      let playMode = '', shownRows = -1, rowEls = [], cellEls = [], cursorEl = null, cursorRow = null, blockEls = [], playEls = [];
      const shownPat = [-1, -1, -1], shown = [null, null, null], voiceOrder = [0, 0, 0], orderHtml = ['', '', ''], gateOn = [false, false, false];
      const held = new Set(), mutes = new Set();

      const icon = (name, size) => (v.icon ? v.icon(name, size) : '');
      const titled = (text, note) => ' title="' + esc(note ? text + ' (' + (window.SynthStudioCurves?.keys?.(note) ?? note) + ')' : text) + '" aria-label="' + esc(text) + '"';
      const tkey = (action, label, symbol, cls, note) => '<button type="button" class="ss-key ' + cls + '" data-sd-action="' + action + '"' + titled(tr(label), note) + '>' + icon(symbol, 20) + '</button>';
      const iconKey = (attr, label, symbol, note) => '<button type="button" class="ss-key is-small is-icon" ' + attr + titled(tr(label), note) + '>' + icon(symbol) + '</button>';
      const action = (id, label, symbol, note) => iconKey('data-sd-action="' + id + '"', label, symbol, note);
      const orderKey = (op, label, symbol) => iconKey('data-sd-order-op="' + op + '"', label, symbol);
      const cap = label => '<span class="ss-lcd-cap">' + esc(tr(label)) + '</span>';
      const eng = label => '<span class="ss-eng">' + esc(tr(label)) + '</span>';
      const toggle = (id, label, on) => '<button type="button" class="ss-sd-lcdtoggle" data-sd-action="' + id + '" aria-pressed="' + on + '"' + titled(tr(label)) + '>' + esc(tr(label)) + '</button>';
      const field = (label, inner) => '<label class="ss-sd-field">' + eng(label) + inner + '</label>';
      const check = (attr, label) => '<label class="ss-key is-small ss-check ss-sd-check"><input type="checkbox" ' + attr + '><i class="ss-led" data-tone="green" aria-hidden="true"></i><span>' + esc(tr(label)) + '</span></label>';
      const hexInput = (attr, width) => '<input type="text" class="ss-field ss-sd-hex" ' + attr + ' maxlength="' + width + '" size="' + width + '" spellcheck="false" autocomplete="off">';
      const choice = (attr, label, pairs) => '<span class="ss-sd-group" title="' + esc(tr(label)) + '"><span class="ss-seg" role="group" ' + attr + ' aria-label="' + esc(tr(label)) + '">' +
          pairs.map(p => '<button type="button" data-value="' + p[0] + '" aria-pressed="false">' + p[1] + '</button>').join('') + '</span></span>';
      const pane = (name, label) => '<button type="button" data-sd-pane="' + name + '" aria-pressed="' + (name === 'grid') + '">' + esc(tr(label)) + '</button>';
      const lcd = VOICES.map(vo => '<div class="ss-lcd-cell ss-sd-cellpos"><span class="ss-lcd-cap">' + esc(fmt('sd_voice_n', { n: vo + 1 })) + '</span><output data-sd-pos="' + vo + '">00 00 00</output></div>').join('');
      const cols = VOICES.map(vo => '<div class="ss-sd-ocol"><span class="ss-sd-oname" aria-hidden="true">' + (vo + 1) + '</span>' +
          '<ol class="ss-sd-olist" data-sd-orders="' + vo + '" aria-label="' + esc(fmt('sd_voice_n', { n: vo + 1 })) + '"></ol></div>').join('');
      container.innerHTML = '<div class="ss-sd-editor" data-sd-showpane="grid">' +
          '<div class="ss-dev-console ss-sd-console" role="toolbar" aria-label="' + esc(tr('sd_transport')) + '">' +
              '<div class="ss-sd-tbtns">' + tkey('play-song', 'sd_song_play', 'play', 'is-primary ss-sd-play', 'F1') + tkey('play-pattern', 'sd_pattern_play', 'loop', 'ss-sd-tkey') +
                  tkey('play-cursor', 'sd_cursor_play', 'pointer', 'ss-sd-tkey') + tkey('stop', 'sd_stop', 'stop', 'ss-sd-tkey') +
                  '<button type="button" class="ss-key is-danger ss-sd-tkey ss-sd-rec" data-sd-action="record" aria-pressed="false" title="' + esc(tr('sd_record_hint')) + '" aria-label="' + esc(tr('sd_edit_mode')) + '">' + icon('record', 20) + '</button></div>' +
              '<div class="ss-display ss-glass ss-sd-display" title="' + esc(tr('sd_pos') + ' / ' + tr('sd_pat') + ' / ' + tr('sd_row')) + '">' + lcd +
                  '<label class="ss-lcd-cell ss-sd-cellnum">' + cap('sd_subtune') + '<select data-sd-subtune></select></label>' +
                  '<label class="ss-lcd-cell ss-sd-cellnum">' + cap('sd_tempo') + '<input type="number" data-sd-tempo min="3" max="127" step="1" inputmode="numeric"></label>' +
                  '<div class="ss-lcd-cell ss-sd-celltoggles">' + toggle('follow', 'sd_follow', !!prefs.follow) + toggle('midi', 'sd_midi', false) + '</div>' +
              '</div>' +
          '</div>' +
          '<div class="ss-sd-tools" role="toolbar" aria-label="' + esc(tr('tk_tools_bar')) + '">' +
              '<span class="ss-sd-group">' + action('undo', 'sd_undo', 'undo', 'Ctrl+Z') + action('redo', 'sd_redo', 'redo', 'Ctrl+Y') + action('settings', 'sd_settings', 'settings') + '</span>' +
              '<span class="ss-sd-group">' + eng('sd_octave') + action('octave-down', 'sd_octave_down', 'minus') +
                  '<output class="ss-lcd ss-sd-out" data-sd-octave>' + prefs.octave + '</output>' + action('octave-up', 'sd_octave_up', 'plus') + '</span>' +
              '<label class="ss-sd-group">' + eng('sd_step') + '<input class="ss-lcd ss-sd-num" type="number" data-sd-step min="0" max="16" step="1" inputmode="numeric"></label>' +
              '<label class="ss-sd-group">' + eng('sd_cur_instr') + '<input class="ss-lcd ss-sd-num" type="text" data-sd-curinstr maxlength="2" spellcheck="false" autocomplete="off"></label>' +
              choice('data-sd-model', 'sd_model', [[1, '6581'], [2, '8580']]) + choice('data-sd-clock', 'sd_clock', [[1, 'PAL'], [2, 'NTSC']]) +
              '<label class="ss-sd-group ss-sd-fader">' + eng('sd_volume') + '<input type="range" data-ss-kind="hfader" data-sd-volume min="0" max="100" step="1" value="' + prefs.volume + '" data-ss-default="80"><output class="ss-val" data-sd-volume-out>' + prefs.volume + '</output></label>' +
              '<span class="ss-seg ss-sd-panes" role="group" aria-label="' + esc(tr('sd_view')) + '">' + pane('grid', 'sd_pattern') + pane('orders', 'sd_orders') + pane('instr', 'sd_ins_title') + '</span>' +
              '<span class="ss-sd-drawerslot" data-sd-drawerslot></span>' +
          '</div>' +
          '<div class="ss-sd-body">' +
              '<aside class="ss-sd-orders" aria-label="' + esc(tr('sd_orders')) + '"><div class="ss-plate ss-sd-plate"><div class="ss-plate-head"><h3>' + esc(tr('sd_orders')) + '</h3></div>' +
                  '<div class="ss-sd-ocols">' + cols + '</div>' +
                  '<div class="ss-sd-order-tools">' + orderKey('insert', 'sd_order_insert', 'plus') + orderKey('delete', 'sd_order_delete', 'trash') +
                      orderKey('duplicate', 'sd_order_duplicate', 'duplicate') + orderKey('loop', 'sd_order_loop', 'loop') +
                      orderKey('down', 'sd_order_down', 'chevron-down') + orderKey('up', 'sd_order_up', 'chevron-up') +
                      iconKey('data-sd-order-more', 'sd_order_more', 'more') +
                      '<div class="ss-menu ss-sd-ordermenu" data-sd-ordermenu role="menu" aria-label="' + esc(tr('sd_order_more')) + '">' +
                          '<button type="button" role="menuitem" data-sd-order-op="transpose">' + icon('transpose') + '<span>' + esc(tr('sd_order_transpose')) + '</span></button>' +
                          '<button type="button" role="menuitem" data-sd-order-op="repeat">' + icon('loop') + '<span>' + esc(tr('sd_order_repeat')) + '</span></button></div></div>' +
                  '<div class="ss-sd-order-edit">' + field('sd_order_value', hexInput('data-sd-order-value', 3)) +
                      field('sd_rows', '<input class="ss-field ss-sd-hex" type="number" data-sd-prows min="1" max="128" step="1" inputmode="numeric">') + '</div>' +
              '</div></aside>' +
              '<section class="ss-sd-gridwrap" data-sd-gridwrap><div class="ss-sd-gridhead" data-sd-gridhead></div>' +
                  '<div class="ss-sd-grid" data-sd-grid tabindex="0" role="grid" aria-label="' + esc(tr('sd_pattern')) + '"></div></section>' +
              '<aside class="ss-sd-side" data-sd-side></aside>' +
          '</div></div>';
      const $ = s => container.querySelector(s);
      const root = $('.ss-sd-editor'), grid = $('[data-sd-grid]'), head = $('[data-sd-gridhead]'), wrap = $('[data-sd-gridwrap]');
      const subtuneEl = $('[data-sd-subtune]'), tempoEl = $('[data-sd-tempo]'), stepEl = $('[data-sd-step]'), octaveEl = $('[data-sd-octave]'), instrEl = $('[data-sd-curinstr]');
      const clockEl = $('[data-sd-clock]'), modelEl = $('[data-sd-model]'), volumeOut = $('[data-sd-volume-out]'), valueEl = $('[data-sd-order-value]'), rowsEl = $('[data-sd-prows]');
      const posEls = VOICES.map(vo => $('[data-sd-pos="' + vo + '"]')), ordersEl = VOICES.map(vo => $('[data-sd-orders="' + vo + '"]'));
      const btn = action => container.querySelector('[data-sd-action="' + action + '"]');
      const song = () => v.editor().song;
      const sel = () => v.selection.get();
      const playing = () => !!(lastSnap && lastSnap.playing);
      const editLive = () => (v.root.hasAttribute('data-sd-ready') && v.view() === 'editor' ? v.live('editor') : null);
      const setText = (el, text) => { if (el && el.textContent !== text) el.textContent = text; };
      const setValue = (el, text, force) => { if (el && (force || document.activeElement !== el) && el.value !== text) el.value = text; };
      const subtuneOf = (s, at) => s.subtunes[at.subtune] || s.subtunes[0];
      const curPattern = at => at.patterns[at.voice];
      const rowsHere = at => K.rowsOf(song(), curPattern(at));

      // ---- grid ----
      function buildHead() {
          let hh = '<span class="ss-sd-rownum"></span>';
          for (const vo of VOICES) {
              const vkey = (attr, text, label, tone) => '<button type="button" class="ss-key is-mini ss-sd-vkey"' + tone + ' ' + attr + ' aria-pressed="false"' + titled(fmt(label, { n: vo + 1 })) + '>' + text + '</button>';
              hh += '<span class="ss-sd-vhead" data-sd-vhead="' + vo + '"><span class="ss-sd-vnum">' + esc(fmt('sd_voice_n', { n: vo + 1 })) + '</span>' +
                  '<span class="ss-sd-vpat" data-sd-vpat="' + vo + '" title="' + esc(tr('sd_pattern')) + '">00</span>' +
                  vkey('data-sd-mute="' + vo + '"', 'M', 'sd_mute_voice', ' data-tone="amber"') + vkey('data-sd-solo="' + vo + '"', 'S', 'sd_solo_voice', '') +
                  '<span class="ss-sd-gate" data-sd-gate="' + vo + '" role="img" aria-label="' + esc(fmt('sd_gate_voice', { n: vo + 1 })) + '"></span></span>';
          }
          head.innerHTML = hh;
          gateOn.fill(false);
      }
      function build(rows) {
          const h = prefs.highlight;
          let html = '';
          for (let r = 0; r < rows; r++) {
              html += '<div class="ss-sd-row' + (r % (h * 4) === 0 ? ' is-bar' : r % h === 0 ? ' is-beat' : '') + '" data-row="' + r + '" role="row"><span class="ss-sd-rownum" role="rowheader">' + K.hex(r, 2) + '</span>';
              for (const vo of VOICES) {
                  html += '<span class="ss-sd-cell" role="gridcell">';
                  for (const f of FIELDS) html += '<span class="ss-sd-f ss-sd-f-' + f + '" data-sd-cell data-voice="' + vo + '" data-row="' + r + '" data-field="' + f + '"></span>';
                  html += '</span>';
              }
              html += '</div>';
          }
          grid.innerHTML = html;
          rowEls = Array.from(grid.children);
          cellEls = Array.from(grid.querySelectorAll('[data-sd-cell]'));
          shownRows = rows; shownPat.fill(-1); shown.fill(null);
          cursorEl = null; cursorRow = null; blockEls = []; playEls = []; playLead = -1;
      }
      function paintField(el, text, dim) { if (!el) return; if (el.textContent !== text) el.textContent = text; el.classList.toggle('is-dim', dim); }
      function paintVoice(vo, rows) {
          const p = sel().patterns[vo], data = song().patterns[p] || new Uint8Array(0), len = data.length >> 2;
          const prev = shownPat[vo] === p ? shown[vo] : null;
          for (let r = 0; r < rows; r++) {
              const b = (r * 3 + vo) * 4, box = cellEls[b].parentElement, o = r * 4;
              if (r >= len) {
                  if (!box.classList.contains('is-void')) { box.classList.add('is-void'); for (let f = 0; f < 4; f++) paintField(cellEls[b + f], '', true); }
                  continue;
              }
              if (prev && !box.classList.contains('is-void') && o + 3 < prev.length && prev[o] === data[o] && prev[o + 1] === data[o + 1] && prev[o + 2] === data[o + 2] && prev[o + 3] === data[o + 3]) continue;
              box.classList.remove('is-void');
              const t = K.cellText([data[o], data[o + 1], data[o + 2], data[o + 3]]), noFx = !data[o + 2] && !data[o + 3];
              paintField(cellEls[b], t.note, data[o] === K.NOTE.REST);
              paintField(cellEls[b + 1], t.instr, !data[o + 1]);
              paintField(cellEls[b + 2], t.cmd, noFx);
              paintField(cellEls[b + 3], t.data, noFx);
          }
          shownPat[vo] = p; shown[vo] = data.slice();
          setText(head.querySelector('[data-sd-vpat="' + vo + '"]'), K.hex(p, 2));
      }
      function paintGrid() {
          const s = song(), at = sel();
          const rows = Math.max(1, ...at.patterns.map(p => K.rowsOf(s, p)));
          if (rows !== shownRows) build(rows);
          for (const vo of VOICES) paintVoice(vo, rows);
          paintCursor(); paintBlock(); paintPlay(lastSnap);
      }
      function paintCursor() {
          const at = sel(), el = cellEls[(at.row * 3 + at.voice) * 4 + Math.max(0, FIELDS.indexOf(at.field))] || null;
          if (cursorEl !== el) { if (cursorEl) cursorEl.classList.remove('is-cursor'); cursorEl = el; if (el) el.classList.add('is-cursor'); }
          if (el) el.dataset.digit = String(at.digit | 0);
          const row = rowEls[at.row] || null;
          if (cursorRow !== row) { if (cursorRow) cursorRow.classList.remove('is-cursor-row'); cursorRow = row; if (row) row.classList.add('is-cursor-row'); }
      }
      function paintBlock() {
          blockEls.forEach(el => el.classList.remove('is-sel'));
          blockEls = [];
          const b = K.normBlock(sel().block);
          if (!b) return;
          for (let r = b.row0; r <= b.row1 && r < shownRows; r++) {
              for (let vo = b.voice0; vo <= b.voice1; vo++) { const el = cellEls[(r * 3 + vo) * 4]; if (el) { el.parentElement.classList.add('is-sel'); blockEls.push(el.parentElement); } }
          }
      }
      function paintPlay(snap) {
          playEls.forEach(el => el.classList.remove('is-play'));
          playEls = [];
          const g = snap && snap.playing && snap.goat, at = sel();
          let lead = -1;
          if (g) {
              for (const vo of VOICES) {
                  const st = g.voices[vo];
                  if (!st || st.pattern !== at.patterns[vo]) continue;
                  const el = cellEls[(st.row * 3 + vo) * 4];
                  if (el) { el.parentElement.classList.add('is-play'); playEls.push(el.parentElement); if (lead < 0) lead = st.row; }
              }
          }
          if (lead !== playLead) { playLead = lead; if (lead >= 0 && prefs.follow) reveal(lead, true); }
      }
      // The header is sticky inside the scroller, so the visible rows start below it.
      function reveal(row, centre) {
          const el = rowEls[row];
          if (!el) return;
          const top = el.offsetTop, h = el.offsetHeight, headH = head.offsetHeight, view = wrap.clientHeight - headH;
          if (centre) wrap.scrollTop = Math.max(0, top - headH - (view - h) / 2);
          else if (top - headH < wrap.scrollTop) wrap.scrollTop = top - headH;
          else if (top + h > wrap.scrollTop + wrap.clientHeight) wrap.scrollTop = top + h - wrap.clientHeight;
      }
      function paintGates(snap) {
          const regs = snap && snap.regs;
          for (const vo of VOICES) {
              const on = !!(regs && (regs[vo * 7 + 4] & 1));
              if (on === gateOn[vo]) continue;
              gateOn[vo] = on;
              const el = head.querySelector('[data-sd-gate="' + vo + '"]');
              if (el) el.classList.toggle('is-on', on);
          }
      }
      function paintLcd() {
          const at = sel(), g = playing() && lastSnap.goat;
          for (const vo of VOICES) {
              const st = g && g.voices[vo];
              setText(posEls[vo], K.hex(st ? st.order : voiceOrder[vo], 2) + ' ' + K.hex(st ? st.pattern : at.patterns[vo], 2) + ' ' + K.hex(st ? st.row : at.row, 2));
          }
      }

      // ---- order lists, subtunes and settings ----
      function renderOrders() {
          const s = song(), at = sel(), sub = subtuneOf(s, at), g = playing() && lastSnap.goat;
          for (const vo of VOICES) {
              const ord = sub[vo], list = ord.list;
              let html = '';
              for (let i = 0; i < list.length; i++) {
                  const cls = 'ss-sd-oentry is-' + K.orderKind(list[i]) + (i === ord.restart ? ' is-loop' : '') + (vo === at.voice && i === at.order ? ' is-current' : '') +
                      (g && g.voices[vo] && g.voices[vo].order === i ? ' is-play' : '');
                  html += '<li><button type="button" class="' + cls + '" data-sd-order="' + i + '" data-voice="' + vo + '"><span class="ss-sd-onum">' + K.hex(i, 2) + '</span>' + esc(K.orderLabel(list[i])) + '</button></li>';
              }
              html += '<li class="ss-sd-oend" data-sd-order-end="' + vo + '">RST ' + K.hex(ord.restart, 2) + '</li>';
              if (html !== orderHtml[vo]) { orderHtml[vo] = html; ordersEl[vo].innerHTML = html; }
          }
          paintOrderEdit();
      }
      function paintOrderEdit(force) {
          const s = song(), at = sel(), b = subtuneOf(s, at)[at.voice].list[at.order];
          setValue(valueEl, b == null ? '' : K.orderLabel(b), force);
          setValue(rowsEl, String(K.rowsOf(s, curPattern(at))), force);
      }
      function paintSubtunes() {
          const count = Math.max(1, M.subtuneCount(song())), at = sel();
          if (subtuneEl.options.length !== count) {
              let html = '';
              for (let i = 0; i < count; i++) html += '<option value="' + i + '">' + (i + 1) + '</option>';
              subtuneEl.innerHTML = html;
          }
          subtuneEl.value = String(Math.min(at.subtune, count - 1));
          btn('subtune-add').disabled = v.readonly() || count >= M.LIMITS.subtunes;
          btn('subtune-remove').disabled = v.readonly() || count <= 1;
      }
      function paintSettings(force) {
          const at = sel(), st = v.settings.get();
          setValue(tempoEl, String(M.startTempo(song(), at.subtune)), force);
          setValue(stepEl, String(prefs.step), force);
          setText(octaveEl, String(prefs.octave));
          setValue(instrEl, K.hex(at.instrument, 2), force);
          for (const b of clockEl.children) b.setAttribute('aria-pressed', String(Number(b.dataset.value) === st.clock));
          for (const b of modelEl.children) b.setAttribute('aria-pressed', String(Number(b.dataset.value) === st.model));
      }
      function paintTransport() {
          const ed = v.editor(), ro = v.readonly();
          root.classList.toggle('is-edit', edit);
          const set = (id, fn) => { const b = btn(id); if (b) fn(b); }; // null after dispose
          set('record', b => { b.setAttribute('aria-pressed', String(edit)); b.disabled = ro; });
          // The key that started the sound stays lit while it plays.
          if (!playing()) playMode = '';
          else if (!playMode) playMode = 'play-song';
          for (const id of ['play-song', 'play-pattern', 'play-cursor']) set(id, b => b.setAttribute('aria-pressed', String(playMode === id)));
          set('follow', b => b.setAttribute('aria-pressed', String(!!prefs.follow)));
          set('midi', b => b.setAttribute('aria-pressed', String(midiOn)));
          set('undo', b => { b.disabled = ro || !ed.canUndo(); });
          set('redo', b => { b.disabled = ro || !ed.canRedo(); });
          container.querySelectorAll('[data-sd-order-op], [data-sd-order-more]').forEach(b => { b.disabled = ro; });
      }
      function render() { paintGrid(); renderOrders(); paintSubtunes(); paintSettings(true); paintTransport(); paintLcd(); applyMutes(); }

      // ---- engine output, play and jam ----
      function applyMutes() {
          const live = v.live('editor');
          for (const vo of VOICES) {
              const muted = solo >= 0 ? vo !== solo : mutes.has(vo);
              if (live) { try { live.mute(0, vo, muted); } catch (err) { console.error(err); } }
              const m = head.querySelector('[data-sd-mute="' + vo + '"]'), s = head.querySelector('[data-sd-solo="' + vo + '"]'), h = head.querySelector('[data-sd-vhead="' + vo + '"]');
              if (m) m.setAttribute('aria-pressed', String(solo < 0 && mutes.has(vo)));
              if (s) s.setAttribute('aria-pressed', String(solo === vo));
              if (h) h.classList.toggle('is-muted', muted);
          }
      }
      function applyOutput() {
          const live = v.live('editor');
          if (live) { try { live.setVolume(prefs.volume / 100); } catch (err) { console.error(err); } }
          applyMutes();
      }
      function withLive(fn) {
          const live = editLive();
          if (!live) { v.notice(tr('sd_loading')); return; }
          v.beforePlay();
          try { fn(live, sel()); } catch (err) { console.error(err); }
      }
      const start = (mode, fn) => withLive((live, at) => { fn(live, at); playMode = mode; paintTransport(); });
      const playSong = () => start('play-song', (live, at) => live.playSong(at.subtune, -1, 0));
      const playPattern = () => start('play-pattern', (live, at) => live.playPatterns(at.subtune, at.patterns.slice(), 0));
      const playCursor = () => start('play-cursor', (live, at) => live.playSong(at.subtune, at.order, at.row));
      function stop() { const live = v.live('editor'); if (live) { try { live.stop(); } catch (_) { /* closed */ } } releaseAll(); }
      function jam(id, note) {
          const live = editLive();
          if (!live) return;
          const at = sel();
          try { live.noteOn(id, at.voice, note, at.instrument); } catch (err) { console.error(err); return; }
          held.add(id);
      }
      function release(id) { if (!held.has(id)) return; held.delete(id); const live = v.live('editor'); if (live) { try { live.noteOff(id); } catch (_) { /* closed */ } } }
      function releaseAll() { for (const id of [...held]) release(id); }

      // ---- editing ----
      const cellOp = (at, c) => ({ type: 'cells', cells: [{ pattern: curPattern(at), row: at.row, note: c[0], instr: c[1], cmd: c[2], data: c[3] }] });
      const blockOrCell = at => at.block || { row0: at.row, row1: at.row, voice0: at.voice, voice1: at.voice };
      function extend(at, row, voice) { const b = at.block || { row0: at.row, voice0: at.voice, row1: at.row, voice1: at.voice }; return { row0: b.row0, voice0: b.voice0, row1: row, voice1: voice }; }
      function setEdit(on) { edit = !!on && !v.readonly(); paintTransport(); }
      function advance() { const at = sel(), n = rowsHere(at); if (prefs.step && n) v.selection.set({ row: (at.row + prefs.step) % n }); }
      function moveTo(row, select) {
          const at = sel(), r = clamp(row, 0, Math.max(0, rowsHere(at) - 1)), patch = { row: r };
          if (select) patch.block = extend(at, r, at.block ? at.block.voice1 : at.voice);
          else if (at.block) patch.block = null;
          v.selection.set(patch);
      }
      function writeNote(note) {
          const at = sel();
          if (at.row >= rowsHere(at)) return;
          const old = K.cellAt(song(), curPattern(at), at.row), c = K.writeNote(old, note, at.instrument);
          if (c.every((x, i) => x === old[i]) || v.apply(cellOp(at, c))) advance();
      }
      function noteKey(code, repeat) {
          const note = M.noteForKey(code, prefs.octave);
          if (note == null || repeat) return true;
          jam('kb:' + code, note);
          if (edit && sel().field === 'note' && !v.readonly()) writeNote(note);
          return true;
      }
      function hexKey(value) {
          const at = sel();
          if (at.row >= rowsHere(at)) return;
          const c = K.writeHex(K.cellAt(song(), curPattern(at), at.row), at.field, at.digit, value);
          if (c && v.apply(cellOp(at, c))) advance();
      }
      function clear() {
          const at = sel();
          if (at.block) { const cells = K.clearCells(song(), at.patterns, at.block); if (cells.length) v.apply({ type: 'cells', cells }); return; }
          if (at.row >= rowsHere(at)) return;
          if (v.apply(cellOp(at, K.clearField(K.cellAt(song(), curPattern(at), at.row), at.field)))) advance();
      }
      function insertRow() { const at = sel(); if (at.row < rowsHere(at)) v.apply({ type: 'insertRow', pattern: curPattern(at), row: at.row }); }
      function deleteRow() {
          const at = sel(), row = at.row - 1;
          if (at.row === 0 || row >= rowsHere(at)) return; // Backspace deletes the row above the cursor; on row 0 there is none
          if (v.apply({ type: 'deleteRow', pattern: curPattern(at), row })) v.selection.set({ row });
      }
      function copy() { const at = sel(); clip = K.copyBlock(song(), at.patterns, blockOrCell(at)); }
      function cut() { const at = sel(); copy(); const cells = K.clearCells(song(), at.patterns, blockOrCell(at)); if (cells.length) v.apply({ type: 'cells', cells }); }
      function paste() { if (!clip) return; const at = sel(), cells = K.pasteCells(song(), clip, at.patterns, at.row, at.voice); if (cells.length) v.apply({ type: 'cells', cells }); }
      function transpose(semis) { const at = sel(), cells = K.transposeCells(song(), at.patterns, blockOrCell(at), semis); if (cells.length) v.apply({ type: 'cells', cells }); }
      function octave(dir) { prefs.octave = clamp(prefs.octave + dir, K.OCTAVES.min, K.OCTAVES.max); savePrefs(); paintSettings(); }
      function cursor(dir, select) {
          const at = sel();
          if (select) { const vo = clamp((at.block ? at.block.voice1 : at.voice) + dir, 0, 2); v.selection.set({ block: extend(at, at.block ? at.block.row1 : at.row, vo) }); return true; }
          const next = K.stepCursor(at.field, at.digit, at.voice, dir);
          v.selection.set(Object.assign(next, { order: voiceOrder[next.voice], block: null }));
          return true;
      }
      function voice(dir) {
          const vo = sel().voice + dir;
          if (vo < 0 || vo > 2) return false;
          v.selection.set({ voice: vo, order: voiceOrder[vo], field: 'note', digit: 0, block: null });
          return true;
      }
      // Clicking an order entry shows its pattern in that voice; Shift+click does it for all three voices.
      function pick(vo, index, all) {
          const s = song(), at = sel(), patterns = at.patterns.slice();
          for (const t of all ? VOICES : [vo]) {
              const hit = M.patternAt(s, at.subtune, t, index);
              if (hit) { patterns[t] = hit.pattern; voiceOrder[t] = index; }
          }
          v.selection.set({ voice: vo, order: index, patterns, block: null });
          paintLcd();
      }
      function orderOp(op) {
          const s = song(), at = sel(), ord = subtuneOf(s, at)[at.voice], i = at.order, cur = ord.list[i];
          let r = null, focus = i;
          switch (op) {
              case 'insert': r = K.insertEntry(ord.list, ord.restart, i + 1, cur == null ? curPattern(at) : cur); focus = Math.min(i + 1, ord.list.length); break;
              case 'delete': r = K.deleteEntry(ord.list, ord.restart, i); if (r) focus = Math.min(i, r.list.length - 1); break;
              case 'loop': if (cur != null) r = { list: Uint8Array.from(ord.list), restart: i }; break;
              case 'transpose': r = K.insertEntry(ord.list, ord.restart, i, K.ORDER.TRANSUP); break;
              case 'repeat': r = K.insertEntry(ord.list, ord.restart, i, K.ORDER.REPEAT + 1); break;
              case 'down': case 'up': if (cur != null) { const list = K.setEntry(ord.list, i, K.bumpOrder(cur, op === 'up' ? 1 : -1)); if (list) r = { list, restart: ord.restart }; } break;
              case 'duplicate': {
                  const free = M.freePattern(s);
                  if (free < 0) { v.notice(tr('sd_err_no_free_pattern')); return; }
                  const ins = K.insertEntry(ord.list, ord.restart, i + 1, free);
                  if (!ins) { v.notice(tr(ord.list.length >= K.ORDER_MAX ? 'sd_err_order_too_long' : 'sd_err_order_value')); return; }
                  const ops = [{ type: 'copyPattern', from: curPattern(at), to: free }, { type: 'order', subtune: at.subtune, voice: at.voice, list: ins.list, restart: ins.restart }];
                  if (v.apply({ type: 'batch', ops })) pick(at.voice, Math.min(i + 1, ins.list.length - 1), false);
                  return;
              }
              default: return;
          }
          // null = full list, or an edit the order grammar rejects (a prefix next to a prefix, a bare prefix at the end)
          if (!r) { if (op !== 'loop' && op !== 'down' && op !== 'up' && !(op === 'delete' && ord.list.length <= 1)) v.notice(tr(ord.list.length >= K.ORDER_MAX && op !== 'delete' ? 'sd_err_order_too_long' : 'sd_err_order_value')); return; }
          if (v.apply({ type: 'order', subtune: at.subtune, voice: at.voice, list: r.list, restart: r.restart })) pick(at.voice, Math.max(0, focus), false);
      }
      function orderValueChanged() {
          const at = sel(), ord = subtuneOf(song(), at)[at.voice], b = K.parseOrderValue(valueEl.value);
          const list = b < 0 ? null : K.setEntry(ord.list, at.order, b);
          if (!list) { v.notice(tr('sd_err_order_value')); paintOrderEdit(true); return; }
          if (v.apply({ type: 'order', subtune: at.subtune, voice: at.voice, list, restart: ord.restart })) pick(at.voice, at.order, false);
          else paintOrderEdit(true);
      }
      function rowsChanged() {
          const at = sel(), n = Math.round(Number(rowsEl.value));
          if (!Number.isFinite(n) || n < 1 || n > M.LIMITS.rows || !v.apply({ type: 'patternRows', pattern: curPattern(at), rows: n })) paintOrderEdit(true);
      }
      function selectSubtune(n) {
          const s = song(), count = Math.max(1, M.subtuneCount(s)), sub = clamp(n | 0, 0, count - 1), at = sel();
          voiceOrder.fill(0);
          const patterns = VOICES.map(vo => { const hit = M.patternAt(s, sub, vo, 0); return hit ? hit.pattern : at.patterns[vo]; });
          v.selection.set({ subtune: sub, order: 0, patterns, row: 0, block: null });
          const live = v.live('editor');
          if (live) { try { live.selectSubtune(sub); } catch (err) { console.error(err); } }
          paintSubtunes(); paintSettings(true);
      }
      function addSubtune() { if (v.apply({ type: 'addSubtune' })) selectSubtune(M.subtuneCount(song()) - 1); }
      function removeSubtune() { const at = sel(); if (v.apply({ type: 'removeSubtune', subtune: at.subtune })) selectSubtune(Math.min(at.subtune, M.subtuneCount(song()) - 1)); }
      function tempoChanged() {
          const n = Math.round(Number(tempoEl.value));
          if (!Number.isFinite(n)) { paintSettings(true); return; }
          let op;
          try { op = M.setStartTempo(song(), sel().subtune, clamp(n, 3, 127)); } catch (err) { v.notice(tr(K.errorKey(err))); paintSettings(true); return; }
          if (!v.apply(op)) paintSettings(true);
      }
      function instrChanged() {
          const n = parseInt(String(instrEl.value).trim(), 16);
          if (n >= 1 && n <= M.LIMITS.instruments) v.selection.set({ instrument: n });
          paintSettings(true);
      }

      // ---- keyboard (called by the panel; true = handled) ----
      function keydown(e) {
          const at = sel();
          const a = K.keyAction(e.code, e.key, { ctrl: e.ctrlKey, meta: e.metaKey, shift: e.shiftKey, alt: e.altKey }, { field: at.field });
          if (!a) return false;
          switch (a.type) {
              case 'undo': v.undo(); return true;
              case 'redo': v.redo(); return true;
              case 'edit': setEdit(!edit); return true;
              case 'playStop': if (!e.repeat) { if (playing()) stop(); else playSong(); } return true;
              case 'playPattern': if (!e.repeat) playPattern(); return true;
              case 'octave': octave(a.dir); return true;
              case 'note': return noteKey(a.key, e.repeat);
              default: break;
          }
          if (!(document.activeElement === grid || grid.contains(document.activeElement))) return false;
          const n = Math.max(1, rowsHere(at));
          switch (a.type) {
              case 'move': moveTo(Math.abs(a.rows) === 1 && !a.select ? (at.row + a.rows + n) % n : at.row + a.rows, a.select); return true;
              case 'row': moveTo(a.row < 0 ? n - 1 : a.row, a.select); return true;
              case 'cursor': return cursor(a.dir, a.select);
              case 'voice': return voice(a.dir);
              case 'copy': copy(); return true;
              default: break;
          }
          if (!edit || v.readonly()) return false;
          switch (a.type) {
              case 'special': writeNote(a.note); return true;
              case 'hex': hexKey(a.value); return true;
              case 'clear': clear(); return true;
              case 'insertRow': insertRow(); return true;
              case 'deleteRow': deleteRow(); return true;
              case 'cut': cut(); return true;
              case 'paste': paste(); return true;
              case 'transpose': transpose(a.semis); return true;
              default: return false;
          }
      }
      function keyup(e) { if (e && e.code) release('kb:' + e.code); }

      // ---- MIDI ----
      function midiNote(pitch, on) {
          const id = 'midi:' + pitch;
          if (!on) { release(id); return; }
          if (!v.active()) return;
          const note = M.midiToNote(pitch);
          if (note == null) return;
          jam(id, note);
          if (edit && sel().field === 'note' && !v.readonly()) writeNote(note);
      }
      async function toggleMidi() {
          if (midiOn) { try { midi.disconnect(); } catch (_) { /* already gone */ } midiOn = false; paintTransport(); return; }
          if (!window.SynthStudioMIDI) { v.notice(tr('sd_midi_unsupported')); return; }
          if (!midi) midi = window.SynthStudioMIDI.create({ onNoteOn: ev => midiNote(ev.pitch, true), onNoteOff: ev => midiNote(ev.pitch, false), onState: () => {} });
          const m = midi;
          try {
              const inputs = await m.connect();
              if (disposed) return;
              if (!inputs || !inputs.length) { v.notice(tr('sd_midi_none')); return; }
              await m.select(inputs[0].id);
              if (disposed) { try { m.dispose(); } catch (_) { /* already closed */ } return; }
              midiOn = true;
              v.notice(fmt('sd_midi_connected', { name: inputs[0].name || inputs[0].id }));
          } catch (err) {
              if (!disposed) v.notice(tr(err && err.code === 'E_MIDI_DENIED' ? 'sd_midi_denied' : 'sd_midi_unsupported'));
          } finally { if (!disposed) paintTransport(); }
      }

      // ---- song settings popover (names, playback controls, export options) ----
      const pop = document.createElement('div');
      pop.className = 'ss-menu ss-sd-settings';
      pop.setAttribute('data-sd-popover', '');
      pop.setAttribute('data-sd-settings', '');
      pop.setAttribute('role', 'dialog');
      pop.setAttribute('aria-label', tr('sd_settings'));
      pop.innerHTML = '<fieldset class="ss-sd-fieldset"><legend>' + esc(tr('sd_song')) + '</legend>' +
              field('sd_song_name', '<input type="text" data-sd-song="name" maxlength="31" spellcheck="false">') +
              field('sd_song_author', '<input type="text" data-sd-song="author" maxlength="31" spellcheck="false">') +
              field('sd_song_copyright', '<input type="text" data-sd-song="copyright" maxlength="31" spellcheck="false">') + '</fieldset>' +
          '<fieldset class="ss-sd-fieldset"><legend>' + esc(tr('sd_subtune')) + '</legend><span class="ss-sd-group">' +
              action('subtune-add', 'sd_subtune_add', 'plus') + action('subtune-remove', 'sd_subtune_remove', 'minus') + '</span></fieldset>' +
          '<fieldset class="ss-sd-fieldset"><legend>' + esc(tr('sd_playback')) + '</legend>' +
              field('sd_multiplier', '<input type="number" data-sd-set="multiplier" min="0" max="16" step="1" inputmode="numeric">') +
              field('sd_hardrestart', hexInput('data-sd-set="adparam"', 4)) +
              check('data-sd-set="fineVibrato"', 'sd_fine_vibrato') + check('data-sd-set="optimizePulse"', 'sd_opt_pulse') + check('data-sd-set="optimizeRealtime"', 'sd_opt_realtime') +
              field('sd_highlight', '<select data-sd-highlight><option value="4">4</option><option value="16">16</option></select>') + '</fieldset>' +
          '<fieldset class="ss-sd-fieldset"><legend>' + esc(tr('sd_export_options')) + '</legend>' +
              field('sd_player_addr', hexInput('data-sd-set="playerAddr"', 4)) + field('sd_zero_page', hexInput('data-sd-set="zeroPage"', 2)) +
              POPT.map(p => check('data-sd-popt="' + M.PLAYER_OPTIONS[p[0]] + '"', p[1])).join('') + '</fieldset>';
      root.appendChild(pop);
      function paintPopover() {
          const s = song(), st = v.settings.get(), ro = v.readonly();
          pop.querySelectorAll('[data-sd-song]').forEach(el => { setValue(el, String(s[el.dataset.sdSong] || '')); el.disabled = ro; });
          pop.querySelectorAll('[data-sd-set]').forEach(el => {
              const k = el.dataset.sdSet;
              if (el.type === 'checkbox') el.checked = !!st[k];
              else setValue(el, HEX_SET[k] ? K.hex(st[k], HEX_SET[k]) : String(st[k]));
          });
          pop.querySelectorAll('[data-sd-popt]').forEach(el => { el.checked = !!(st.playerOptions & Number(el.dataset.sdPopt)); });
          setValue(pop.querySelector('[data-sd-highlight]'), String(prefs.highlight));
      }
      // Its keys belong to the editor, so their clicks run through the editor's handler.
      pop.hidden = true;
      if (window.SynthStudioShell && window.SynthStudioShell.menu) {
          window.SynthStudioShell.menu(btn('settings'), pop, { signal: sig, kind: 'dialog', onOpen: paintPopover });
          window.SynthStudioShell.menu($('[data-sd-order-more]'), $('[data-sd-ordermenu]'), { signal: sig });
      }
      pop.addEventListener('change', e => {
          e.stopPropagation();
          const t = e.target;
          if (t.matches('[data-sd-song]')) {
              const op = { type: 'names' };
              op[t.dataset.sdSong] = String(t.value).slice(0, M.LIMITS.nameChars);
              if (!v.apply(op)) paintPopover();
              return;
          }
          if (t.matches('[data-sd-highlight]')) { prefs.highlight = Number(t.value) === 16 ? 16 : 4; savePrefs(); shownRows = -1; paintGrid(); return; }
          if (t.matches('[data-sd-popt]')) {
              const bit = Number(t.dataset.sdPopt), cur = v.settings.get().playerOptions;
              v.settings.set({ playerOptions: t.checked ? cur | bit : cur & ~bit });
              return;
          }
          if (!t.matches('[data-sd-set]')) return;
          const k = t.dataset.sdSet, text = String(t.value).trim();
          let value;
          if (t.type === 'checkbox') value = t.checked ? 1 : 0;
          else if (HEX_SET[k]) value = /^[0-9a-f]{1,4}$/i.test(text) ? parseInt(text, 16) : NaN;
          else value = Math.round(Number(text));
          if (!Number.isFinite(value)) { paintPopover(); return; }
          const patch = {};
          patch[k] = value;
          v.settings.set(patch);
      }, { signal: sig });
      // ---- events ----
      function run(id) {
          switch (id) {
              case 'play-song': playSong(); break;
              case 'play-pattern': playPattern(); break;
              case 'play-cursor': playCursor(); break;
              case 'stop': stop(); break;
              case 'record': setEdit(!edit); grid.focus({ preventScroll: true }); break;
              case 'octave-up': octave(1); break;
              case 'octave-down': octave(-1); break;
              case 'follow': prefs.follow = !prefs.follow; savePrefs(); paintTransport(); break;
              case 'midi': toggleMidi(); break;
              case 'undo': v.undo(); break;
              case 'redo': v.redo(); break;
              case 'subtune-add': addSubtune(); break;
              case 'subtune-remove': removeSubtune(); break;
              default: break;
          }
      }
      container.addEventListener('click', e => {
          const set = e.target.closest('[data-sd-clock] > button, [data-sd-model] > button');
          if (set) { v.settings.set({ [set.parentElement.hasAttribute('data-sd-clock') ? 'clock' : 'model']: Number(set.dataset.value) }); return; }
          const tab = e.target.closest('[data-sd-pane]');
          if (tab) {
              root.dataset.sdShowpane = tab.dataset.sdPane;
              container.querySelectorAll('[data-sd-pane]').forEach(el => el.setAttribute('aria-pressed', String(el === tab)));
              return;
          }
          const b = e.target.closest('[data-sd-action]');
          if (b && container.contains(b)) { if (!b.disabled) run(b.dataset.sdAction); return; }
          const o = e.target.closest('[data-sd-order]');
          if (o) { pick(+o.dataset.voice, +o.dataset.sdOrder, e.shiftKey); return; }
          const op = e.target.closest('[data-sd-order-op]');
          if (op) { if (!op.disabled && !v.readonly()) orderOp(op.dataset.sdOrderOp); return; }
          const m = e.target.closest('[data-sd-mute]');
          if (m) { const vo = +m.dataset.sdMute; if (mutes.has(vo)) mutes.delete(vo); else mutes.add(vo); solo = -1; applyMutes(); return; }
          const s = e.target.closest('[data-sd-solo]');
          if (s) { const vo = +s.dataset.sdSolo; solo = solo === vo ? -1 : vo; applyMutes(); }
      }, { signal: sig });
      container.addEventListener('change', e => {
          const t = e.target;
          if (t === subtuneEl) selectSubtune(Number(t.value));
          else if (t === tempoEl) tempoChanged();
          else if (t === stepEl) { const n = Math.round(Number(t.value)); if (Number.isFinite(n)) { prefs.step = clamp(n, 0, 16); savePrefs(); } paintSettings(true); }
          else if (t === instrEl) instrChanged();
          else if (t === valueEl) orderValueChanged();
          else if (t === rowsEl) rowsChanged();
      }, { signal: sig });
      container.addEventListener('input', e => {
          if (e.target.matches('[data-sd-volume]')) { prefs.volume = clamp(Number(e.target.value) | 0, 0, 100); setText(volumeOut, String(prefs.volume)); savePrefs(); applyOutput(); }
      }, { signal: sig });
      grid.addEventListener('pointerdown', e => {
          const f = e.button === 0 && e.target.closest('[data-sd-cell]');
          if (!f) return;
          const row = +f.dataset.row, vo = +f.dataset.voice, at = sel();
          if (e.shiftKey) { v.selection.set({ block: extend(at, row, vo) }); return; }
          const r = f.getBoundingClientRect(), two = f.dataset.field === 'instr' || f.dataset.field === 'data';
          const patch = { row, voice: vo, field: f.dataset.field, digit: two && e.clientX > r.left + r.width / 2 ? 1 : 0, block: null };
          if (vo !== at.voice) patch.order = voiceOrder[vo];
          v.selection.set(patch);
          drag = { row, vo };
      }, { signal: sig });
      grid.addEventListener('pointermove', e => {
          if (!drag || !(e.buttons & 1)) return;
          const f = e.target.closest('[data-sd-cell]');
          if (!f) return;
          const row = +f.dataset.row, vo = +f.dataset.voice;
          if (row !== drag.row || vo !== drag.vo || sel().block) v.selection.set({ block: { row0: drag.row, voice0: drag.vo, row1: row, voice1: vo } });
      }, { signal: sig });
      window.addEventListener('pointerup', () => { drag = null; }, { signal: sig });
      window.addEventListener('blur', releaseAll, { signal: sig });
      v.on('song', (syncs, meta) => {
          if (meta && meta.document) voiceOrder.fill(0);
          const s = song(), at = sel();
          for (const vo of VOICES) voiceOrder[vo] = Math.min(voiceOrder[vo], Math.max(0, subtuneOf(s, at)[vo].list.length - 1));
          paintGrid(); renderOrders(); paintSubtunes(); paintSettings(); paintTransport(); paintLcd(); paintPopover();
      });
      v.on('snapshot', (snap, owner) => {
          if (owner !== 'editor') return;
          lastSnap = snap;
          // A hidden editor paints nothing while the song runs; the stopping snapshot still lands.
          if (snap.playing && root.getClientRects && !root.getClientRects().length) return;
          const g = snap.playing && snap.goat;
          if (g && prefs.follow) {
              const at = sel(), pats = VOICES.map(vo => (g.voices[vo] && g.voices[vo].pattern < M.LIMITS.patterns ? g.voices[vo].pattern : at.patterns[vo]));
              VOICES.forEach(vo => { if (g.voices[vo]) voiceOrder[vo] = g.voices[vo].order; });
              if (pats.some((p, i) => p !== at.patterns[i]) || voiceOrder[at.voice] !== at.order) v.selection.set({ patterns: pats, order: voiceOrder[at.voice] });
          }
          paintPlay(snap); paintGates(snap); paintLcd();
          if (!!playMode !== !!snap.playing) paintTransport();
          const nextSig = g ? VOICES.map(vo => (g.voices[vo] ? g.voices[vo].order : -1)).join(',') : '';
          if (nextSig !== playSig) { playSig = nextSig; renderOrders(); }
      });
      v.on('live', info => { if (info && info.owner === 'editor') applyOutput(); });
      v.on('settings', () => { paintSettings(); paintPopover(); });
      v.on('readonly', () => { setEdit(edit); paintSettings(); paintPopover(); });
      v.selection.on((s, keys) => {
          const has = k => keys.indexOf(k) >= 0;
          if (has('patterns')) paintGrid();
          else {
              if (has('row') || has('voice') || has('field') || has('digit')) paintCursor();
              if (has('block')) paintBlock();
          }
          if (has('subtune')) { paintSubtunes(); paintSettings(true); }
          if (has('subtune') || has('voice') || has('order') || has('patterns')) renderOrders();
          if (has('instrument')) setValue(instrEl, K.hex(s.instrument, 2));
          if (has('row') || has('voice')) reveal(s.row, false);
          paintLcd();
      });

      buildHead();
      render();
      return {
          render,
          focus() { grid.focus({ preventScroll: true }); },
          keydown,
          keyup,
          dispose() {
              disposed = true;
              releaseAll();
              if (midi) { try { midi.dispose(); } catch (_) { /* already closed */ } midi = null; }
                  ac.abort();
              container.innerHTML = '';
          }
      };
  }

  window.SynthStudioSidEditor = { create };
})();
