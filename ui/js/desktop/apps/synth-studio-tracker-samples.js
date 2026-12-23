// SPDX-License-Identifier: MIT
// Synth Studio Tracker, plan 3: the "Sample editor" drawer tab (spec 5.6, 5.7). Waveform canvas with
// zoom, selection and draggable loop markers; crop, cut/copy/paste, silence, normalize, reverse, fades,
// gain, halve rate and tune to C-3; WAV / IFF 8SVX / RAW import; WAV and IFF 8SVX export; preview through
// the engine's jam voice; "record instrument as sample" via SynthStudioAudio.renderWav at 16,574 Hz.
// The "Sample browser" tab is synth-studio-tracker-sample-browser.js; codecs and maths live in
// synth-studio-tracker-sample-codecs.js. Every edit is one viewCtx.apply (one undo step).
(function (root) {
  'use strict';

  const PREVIEW_KEY = 'smp:preview';
  const PREVIEW_NOTE = 25;   // ProTracker C-3 (period 214)
  const MARKER_PX = 6;
  const NOTE_NAMES = ['C-', 'C#', 'D-', 'D#', 'E-', 'F-', 'F#', 'G-', 'G#', 'A-', 'A#', 'B-'];
  const IMPORT_ACCEPT = '.wav,.iff,.8svx,.svx,.raw,.smp,.snd,audio/wav,audio/x-wav';
  // Key groups of the one tool row: [action, text key, icon or null, printed text].
  const ZOOM = [['zoom-in', 'tk_smp_zoom_in', 'zoom-in'], ['zoom-out', 'tk_smp_zoom_out', 'zoom-out'], ['zoom-sel', 'tk_smp_zoom_sel', 'zoom-sel'], ['zoom-all', 'tk_smp_zoom_all', 'fit']];
  const PICK = [['select-all', 'tk_smp_select_all', 'select-all'], ['crop', 'tk_smp_crop', 'crop'], ['cut', 'tk_smp_cut', 'cut'], ['copy', 'tk_smp_copy', 'copy'], ['paste', 'tk_smp_paste', 'paste']];
  const SHAPE = [['silence', 'tk_smp_silence', 'silence'], ['normalize', 'tk_smp_normalize', 'normalize'], ['reverse', 'tk_smp_reverse', 'reverse'],
      ['fade-in', 'tk_smp_fade_in', 'fade-in'], ['fade-out', 'tk_smp_fade_out', 'fade-out'], ['tune', 'tk_smp_tune', 'tune'], ['halve', 'tk_smp_halve', null, '\u00bd']];
  const FILE = [['import', 'tk_smp_import', 'folder'], ['upload', 'tk_smp_upload', 'upload'], ['export-wav', 'tk_smp_export_wav', null, 'WAV'], ['export-8svx', 'tk_smp_export_8svx', null, '8SVX']];
  const NEEDS_SEL = new Set(['crop', 'cut', 'silence']);
  const NEEDS_DATA = new Set(['normalize', 'reverse', 'fade-in', 'fade-out', 'gain', 'halve', 'tune']);
  const VIEW_ONLY = new Set(['export-wav', 'export-8svx', 'preview', 'zoom-in', 'zoom-out', 'zoom-all', 'select-all']);
  const midiName = (p) => NOTE_NAMES[p % 12] + (Math.floor(p / 12) - 1);
  const clampInt = (v, lo, hi, dflt) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : dflt; };
  const baseName = (name) => String(name || '').replace(/^.*[\\/]/, '');

  function create(viewCtx) {
      const C = root.SynthStudioTrackerSampleCodecs;
      const { tr, esc } = viewCtx;
      const offs = [], rates = new Map();   // rates: slot -> source rate of the last import (WAV export header, halve rate)
      let box = null, els = null, renderLife = null, disposed = false, shown = false, busy = false;
      let previewing = false, recordOpen = false, clipboard = null, lastSlot = 0;
      let view = { start: 0, span: 0 }, sel = { a: 0, b: 0 }, drag = null, dragLoop = null;

      const slot = () => { const n = Number(viewCtx.selection.get().sample) | 0; return n >= 1 && n <= 31 ? n : 1; };
      const song = () => { const ed = viewCtx.editor(); return ed ? ed.song : null; };
      const current = () => { const s = song(); return s ? s.samples[slot() - 1] || null : null; };
      const pcmOf = () => { const s = current(); return s && s.pcm ? s.pcm : new Int8Array(0); };
      const canEdit = () => !!song() && !viewCtx.readonly() && !viewCtx.blocked() && !busy;
      const hasSel = () => sel.b > sel.a;
      const field = (name) => (box ? box.querySelector('[data-tk-smp-field="' + name + '"]') : null);
      const sampleLabel = (s, n) => (s && s.name) || tr('tk_smp_slot', { slot: n });

      // ---- writes -------------------------------------------------------------------------------
      // Whole sample through op `sample`. Returns null when refused, else {truncated}.
      function putSample(n, s) {
          const sg = song();
          if (!sg) { viewCtx.notice(tr('tk_smp_no_song')); return null; }
          if (viewCtx.readonly()) { viewCtx.notice(tr('readonly')); return null; }
          if (sg.st15 && n > 15) { viewCtx.notice(tr('tk_smp_st15')); return null; }
          const old = sg.samples[n - 1];
          const fit = C.fitSample(s.pcm, s.loopStart, s.loopLength);
          const ok = viewCtx.apply({
              type: 'sample', slot: n, name: C.latinName(s.name !== undefined ? s.name : old.name), pcm: fit.pcm,
              volume: s.volume !== undefined ? s.volume : old.volume, finetune: s.finetune !== undefined ? s.finetune : old.finetune,
              loopStart: fit.loopStart, loopLength: fit.loopLength
          });
          if (!ok) return null;
          if (s.rate) rates.set(n, s.rate);
          refresh();
          return { truncated: fit.truncated };
      }
      function putProps(props) {
          if (!canEdit() || !current()) return false;
          const ok = viewCtx.apply(Object.assign({ type: 'sampleProps', slot: slot() }, props));
          if (ok) refresh();
          return ok;
      }
      function spliceSample(s, a, b, insert) {
          const pcm = C.splice(s.pcm, a, b, insert);
          return { pcm, loop: C.spliceLoop(s.loopStart, s.loopLength, a, b, insert.length, pcm.length), sel: { a, b: a + insert.length } };
      }
      function gainFactor() { const el = field('gain'); return clampInt(el ? el.value : 100, 0, 400, 100) / 100; }

      function edit(action) {
          const s = current();
          if (!s || !canEdit()) return;
          const pcm = s.pcm, n = slot(), whole = !hasSel();
          const a = whole ? 0 : sel.a, b = whole ? pcm.length : sel.b;
          let r = null;
          if (action === 'crop' && !whole) r = { pcm: pcm.slice(a, b), loop: C.cropLoop(s.loopStart, s.loopLength, a, b), sel: { a: 0, b: b - a } };
          else if (action === 'cut' && !whole) { clipboard = pcm.slice(a, b); r = spliceSample(s, a, b, new Int8Array(0)); }
          else if (action === 'copy' && !whole) { clipboard = pcm.slice(a, b); syncButtons(); return; }
          else if (action === 'paste' && clipboard) r = whole ? spliceSample(s, sel.a, sel.a, clipboard) : spliceSample(s, a, b, clipboard);
          else if (action === 'silence' && !whole) r = { pcm: C.silence(pcm, a, b) };
          else if (action === 'normalize') r = { pcm: C.normalize(pcm, a, b) };
          else if (action === 'reverse') r = { pcm: C.reverse(pcm, a, b) };
          else if (action === 'fade-in') r = { pcm: C.fade(pcm, a, b, true) };
          else if (action === 'fade-out') r = { pcm: C.fade(pcm, a, b, false) };
          else if (action === 'gain') r = { pcm: C.gain(pcm, a, b, gainFactor()) };
          else if (action === 'halve') { const h = C.halveRate(s); r = { pcm: h.pcm, loop: h, sel: { a: 0, b: 0 }, rate: Math.round((rates.get(n) || C.C3_RATE) / 2) }; }
          else if (action === 'tune') {
              const range = s.loopLength > 2 ? [s.loopStart, s.loopStart + s.loopLength] : !whole ? [a, b] : [Math.floor(pcm.length / 10), pcm.length];
              const t = C.tuneToC3(s, range[0], range[1]);
              if (!t) { viewCtx.notice(tr('tk_smp_tune_failed')); return; }
              r = { pcm: t.pcm, loop: t, sel: { a: 0, b: 0 }, rate: C.C3_RATE };
          }
          if (!r) return;
          const loop = r.loop || { loopStart: s.loopStart, loopLength: s.loopLength };
          const put = putSample(n, { pcm: r.pcm, loopStart: loop.loopStart, loopLength: loop.loopLength, rate: r.rate });
          if (!put) return;
          if (r.sel) sel = r.sel;
          if (put.truncated) viewCtx.notice(tr('tk_smp_truncated', { file: sampleLabel(s, n) }));
          refresh();
      }

      // ---- view, selection, loop markers ----------------------------------------------------------
      function fitView() {
          const len = pcmOf().length;
          if (view.span <= 0 || view.span > len) view = { start: 0, span: Math.max(1, len) };
          view.start = Math.max(0, Math.min(view.start, Math.max(0, len - view.span)));
      }
      function clampSel() { const len = pcmOf().length; sel.a = Math.max(0, Math.min(sel.a, len)); sel.b = Math.max(sel.a, Math.min(sel.b, len)); }
      function zoom(factor, centre) {
          const len = pcmOf().length;
          if (!len) return;
          fitView();
          const c = centre === undefined ? view.start + view.span / 2 : centre;
          const span = Math.max(Math.min(len, 32), Math.min(len, Math.round(view.span * factor)));
          view = { start: Math.round(c - (c - view.start) * span / view.span), span };
          fitView();
          draw();
      }
      const xOf = (byte, w) => (byte - view.start) / view.span * w;
      function byteAt(e) {
          const r = els.canvas.getBoundingClientRect();
          const x = Math.max(0, Math.min(r.width, e.clientX - r.left));
          return Math.round(view.start + x / Math.max(1, r.width) * view.span);
      }
      function nearMarker(e, s) {
          if (!s || s.loopLength <= 2 || !canEdit()) return '';
          const w = els.canvas.clientWidth, x = e.clientX - els.canvas.getBoundingClientRect().left;
          if (Math.abs(x - xOf(s.loopStart, w)) <= MARKER_PX) return 'start';
          if (Math.abs(x - xOf(s.loopStart + s.loopLength, w)) <= MARKER_PX) return 'end';
          return '';
      }
      function onDown(e) {
          const s = current();
          if (!s || !s.pcm.length || e.button !== 0) return;
          fitView();
          const marker = nearMarker(e, s);
          if (marker) { drag = { kind: marker }; dragLoop = { loopStart: s.loopStart, loopLength: s.loopLength }; }
          else { const at = byteAt(e); drag = { kind: 'sel', anchor: at }; sel = { a: at, b: at }; }
          els.canvas.setPointerCapture(e.pointerId);
          e.preventDefault();
          draw();
      }
      function onMove(e) {
          const s = current();
          if (!drag) { els.canvas.style.cursor = nearMarker(e, s) ? 'ew-resize' : 'crosshair'; return; }
          if (!s) return;
          const at = byteAt(e), top = s.pcm.length & ~1, even = (v) => Math.max(0, Math.min(top, v & ~1));
          if (drag.kind === 'sel') sel = { a: Math.min(drag.anchor, at), b: Math.max(drag.anchor, at) };
          else if (drag.kind === 'start') {
              const end = dragLoop.loopStart + dragLoop.loopLength, st = Math.min(even(at), end - 4);
              dragLoop = { loopStart: st, loopLength: end - st };
          } else dragLoop = { loopStart: dragLoop.loopStart, loopLength: Math.max(even(at), dragLoop.loopStart + 4) - dragLoop.loopStart };
          draw();
      }
      function onUp() {
          if (!drag) return;
          const kind = drag.kind, l = dragLoop;
          drag = null; dragLoop = null;
          const s = current();
          if (kind !== 'sel' && l && s && (l.loopStart !== s.loopStart || l.loopLength !== s.loopLength)) putProps({ loopStart: l.loopStart, loopLength: l.loopLength });
          syncButtons();
          draw();
      }
      function onWheel(e) {
          if (!pcmOf().length) return;
          e.preventDefault();
          if (e.shiftKey) { fitView(); view.start += Math.round(Math.sign(e.deltaY || e.deltaX) * view.span / 8); fitView(); draw(); return; }
          zoom(e.deltaY < 0 ? 0.8 : 1.25, byteAt(e));
      }

      // ---- drawing --------------------------------------------------------------------------------
      function draw() {
          if (!els || !shown) return;
          const cv = els.canvas, w = Math.max(1, cv.clientWidth), h = Math.max(1, cv.clientHeight), dpr = root.devicePixelRatio || 1;
          if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) { cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); }
          const g = cv.getContext('2d');
          if (!g) return;
          g.setTransform(dpr, 0, 0, dpr, 0, 0);
          const css = getComputedStyle(cv), col = (name, dflt) => css.getPropertyValue(name).trim() || dflt;
          g.clearRect(0, 0, w, h); // the ground is see-through
          g.fillStyle = col('--ss-tk-smp-bg', '#101317');
          g.fillRect(0, 0, w, h);
          g.fillStyle = col('--ss-tk-smp-grid', '#232a31');
          g.fillRect(0, Math.floor(h / 2), w, 1);
          const s = current(), pcm = s && s.pcm ? s.pcm : new Int8Array(0), len = pcm.length;
          fitView();
          if (len) {
              if (hasSel()) { const x0 = xOf(sel.a, w); g.fillStyle = col('--ss-tk-smp-sel', 'rgba(89,227,143,0.18)'); g.fillRect(x0, 0, Math.max(1, xOf(sel.b, w) - x0), h); }
              const loop = dragLoop || (s.loopLength > 2 ? s : null);
              if (loop) {
                  const x0 = xOf(loop.loopStart, w), x1 = xOf(loop.loopStart + loop.loopLength, w), lc = col('--ss-tk-smp-loop', '#f0b648');
                  g.globalAlpha = 0.12; g.fillStyle = lc; g.fillRect(x0, 0, x1 - x0, h); g.globalAlpha = 1;
                  for (const x of [x0, x1]) {
                      g.fillRect(Math.round(x) - 1, 0, 2, h);
                      g.beginPath(); g.moveTo(x - MARKER_PX, 0); g.lineTo(x + MARKER_PX, 0); g.lineTo(x, MARKER_PX + 2); g.fill();
                  }
              }
              g.strokeStyle = g.fillStyle = col('--ss-tk-smp-wave', '#59e38f');
              g.lineJoin = 'round';
              const mid = h / 2, scale = (h / 2 - 3) / 128, yOf = (v) => mid - v * scale;
              if (view.span <= w * 2) {
                  // Few bytes per pixel: one line from byte to byte over a tinted body.
                  const b0 = Math.max(0, view.start - 1), b1 = Math.min(len - 1, view.start + view.span + 1);
                  g.beginPath();
                  g.moveTo(xOf(b0, w), yOf(pcm[b0]));
                  for (let i = b0 + 1; i <= b1; i++) g.lineTo(xOf(i, w), yOf(pcm[i]));
                  g.lineWidth = 1.5; g.stroke();
                  g.lineTo(xOf(b1, w), mid); g.lineTo(xOf(b0, w), mid); g.closePath();
                  g.globalAlpha = 0.14; g.fill(); g.globalAlpha = 1;
              } else {
                  // Many: the range of every pixel, joined to the byte before it.
                  g.lineWidth = 1;
                  g.beginPath();
                  for (let px = 0; px < w; px++) {
                      const b0 = Math.floor(view.start + px / w * view.span);
                      const b1 = Math.min(len, Math.max(b0 + 1, Math.floor(view.start + (px + 1) / w * view.span)));
                      let lo = 127, hi = -128;
                      for (let i = Math.max(0, b0 - 1); i < b1; i++) { const v = pcm[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
                      if (lo > hi) continue;
                      g.moveTo(px + 0.5, yOf(hi) - 0.5);
                      g.lineTo(px + 0.5, yOf(lo) + 0.5);
                  }
                  g.stroke();
              }
          }
          els.scroll.max = String(Math.max(0, len - view.span));
          els.scroll.value = String(view.start);
          els.scroll.disabled = len <= view.span;
          els.scroll.style.setProperty('--ss-tk-smp-thumb', Math.max(4, len ? Math.min(100, view.span / len * 100) : 100).toFixed(2) + '%');
          const parts = [tr('tk_smp_length', { bytes: len, max: C.MAX_BYTES })];
          parts.push(s && s.loopLength > 2 ? tr('tk_smp_loop_info', { start: s.loopStart, length: s.loopLength }) : tr('tk_smp_loop_off'));
          if (hasSel()) parts.push(tr('tk_smp_sel', { start: sel.a, end: sel.b }));
          els.info.textContent = parts.join(' · ');
      }

      // ---- DOM ----------------------------------------------------------------------------------
      function template() {
          const icon = (name) => (root.SynthStudioIcons ? root.SynthStudioIcons.svg(name, 16) : '');
          const btn = ([act, key, symbol, text]) => '<button type="button" class="ss-key is-small' + (symbol ? ' is-icon' : '') + '" data-tk-smp="' + act + '" title="' + esc(tr(key)) + '" aria-label="' + esc(tr(key)) + '">' + (symbol ? icon(symbol) : '<span>' + text + '</span>') + '</button>';
          const group = (key, body) => '<div class="ss-tk-smp-group" role="group" aria-label="' + esc(tr(key)) + '"><span class="ss-eng" aria-hidden="true">' + esc(tr(key)) + '</span><span class="ss-tk-smp-keys">' + body + '</span></div>';
          const label = (key, body) => '<label><span class="ss-eng">' + esc(tr(key)) + '</span>' + body + '</label>';
          let notes = '';
          for (let p = 24; p <= 96; p++) notes += '<option value="' + p + '"' + (p === 60 ? ' selected' : '') + '>' + midiName(p) + '</option>';
          return '<div class="ss-tk-smp">'
              + '<div class="ss-tk-smp-head"><strong class="ss-tk-smp-title" data-tk-smp-title></strong>'
              + label('tk_smp_name', '<input class="ss-field" type="text" maxlength="22" spellcheck="false" data-tk-smp-field="name">')
              + label('tk_smp_volume', '<input class="ss-field" type="number" min="0" max="64" step="1" data-tk-smp-field="volume">')
              + label('tk_smp_finetune', '<input class="ss-field" type="number" min="-8" max="7" step="1" data-tk-smp-field="finetune">')
              + '<label class="ss-tk-smp-loop"><input type="checkbox" data-tk-smp-field="loop"><span class="ss-key is-small"><i class="ss-led is-lit" aria-hidden="true"></i><span>' + esc(tr('tk_smp_loop')) + '</span></span></label>'
              + '<span class="ss-tk-smp-info" data-tk-smp-info></span></div>'
              + '<div class="ss-tk-smp-wave" data-tk-smp-wave title="' + esc(tr('tk_smp_drop')) + '"><canvas class="ss-tk-smp-canvas" data-tk-smp-canvas></canvas>'
              + '<p class="ss-tk-smp-empty" data-tk-smp-empty hidden></p></div>'
              + '<input type="range" class="ss-tk-smp-scroll" data-ss-plain min="0" max="0" step="1" value="0" aria-label="' + esc(tr('tk_smp_scroll')) + '" data-tk-smp-field="scroll">'
              + '<div class="ss-tk-smp-bar">'
              + group('play', btn(['preview', 'tk_smp_preview', 'play']) + btn(['stop', 'tk_smp_stop', 'stop']))
              + group('zoom', ZOOM.map(btn).join('')) + group('tk_smp_selection', PICK.map(btn).join('')) + group('auto_edit', SHAPE.map(btn).join(''))
              + group('tk_smp_gain', '<input class="ss-field" type="number" min="0" max="400" step="5" value="100" aria-label="' + esc(tr('tk_smp_gain_pct')) + '" data-tk-smp-field="gain"><span class="ss-tk-smp-unit" aria-hidden="true">%</span>' + btn(['gain', 'tk_smp_gain', 'check']))
              + group('tk_file_menu', FILE.map(btn).join(''))
              + '<button type="button" class="ss-key is-small ss-tk-smp-record" data-tk-smp="record" aria-expanded="false">' + icon('record') + '<span>' + esc(tr('tk_smp_record')) + '</span></button></div>'
              + '<div class="ss-tk-smp-rec" data-tk-smp-rec hidden>'
              + label('tk_smp_rec_preset', '<select class="ss-field" data-tk-smp-field="preset"></select>')
              + label('tk_smp_rec_note', '<select class="ss-field" data-tk-smp-field="note">' + notes + '</select>')
              + label('tk_smp_rec_length', '<input class="ss-field" type="number" min="0.1" max="7.9" step="0.1" value="1" data-tk-smp-field="seconds">')
              + '<button type="button" class="ss-key is-small is-primary" data-tk-smp="rec-go"></button></div>'
              + '</div>';
      }
      function fillPresets() {
          const P = root.SynthStudioPresets, list = field('preset');
          if (!P || !list) return;
          const groups = [...P.categories.map((c) => ({ id: c.id, name: tr(c.id) })), { id: 'user', name: tr('user') }];
          list.innerHTML = groups.map((g) => {
              const items = P.presets.filter((p) => p.category === g.id);
              return items.length ? '<optgroup label="' + esc(g.name) + '">' + items.map((p) => '<option value="' + esc(p.id) + '">' + esc(p.name) + '</option>').join('') + '</optgroup>' : '';
          }).join('');
          if (P.get('lead-square')) list.value = 'lead-square';
      }
      function render(container) {
          if (renderLife) renderLife.abort();
          renderLife = new AbortController();
          const rs = { signal: renderLife.signal };
          box = container;
          box.innerHTML = template();
          els = {
              canvas: box.querySelector('[data-tk-smp-canvas]'), wave: box.querySelector('[data-tk-smp-wave]'), info: box.querySelector('[data-tk-smp-info]'),
              scroll: field('scroll'), title: box.querySelector('[data-tk-smp-title]'), empty: box.querySelector('[data-tk-smp-empty]'),
              rec: box.querySelector('[data-tk-smp-rec]'), recGo: box.querySelector('[data-tk-smp="rec-go"]')
          };
          box.addEventListener('click', onClick, rs);
          box.addEventListener('change', onChange, rs);
          els.scroll.addEventListener('input', () => { view.start = Number(els.scroll.value) | 0; fitView(); draw(); }, rs);
          els.canvas.addEventListener('pointerdown', onDown, rs);
          els.canvas.addEventListener('pointermove', onMove, rs);
          els.canvas.addEventListener('pointerup', onUp, rs);
          els.canvas.addEventListener('pointercancel', onUp, rs);
          els.canvas.addEventListener('wheel', onWheel, { signal: renderLife.signal, passive: false });
          const off = viewCtx.files.onDrop(els.wave, (list) => importFiles(list));
          if (typeof off === 'function') renderLife.signal.addEventListener('abort', off, { once: true });
          if (typeof ResizeObserver === 'function') {
              const ro = new ResizeObserver(() => draw());
              ro.observe(els.wave);
              renderLife.signal.addEventListener('abort', () => ro.disconnect(), { once: true });
          }
          fillPresets();
          shown = true;
          lastSlot = 0;
          refresh();
      }
      function refresh() {
          if (!els) return;
          const n = slot(), s = current();
          if (n !== lastSlot) { lastSlot = n; sel = { a: 0, b: 0 }; view = { start: 0, span: 0 }; stopPreview(); }
          clampSel();
          els.title.textContent = tr('tk_smp_slot', { slot: n });
          const put = (name, v) => {
              const el = field(name);
              if (!el || el === document.activeElement) return;
              if (el.type === 'checkbox') el.checked = !!v; else el.value = String(v);
          };
          put('name', s ? s.name : '');
          put('volume', s ? s.volume : 64);
          put('finetune', s ? s.finetune : 0);
          put('loop', !!(s && s.loopLength > 2));
          const empty = !song() ? tr('tk_smp_no_song') : !s || !s.pcm || !s.pcm.length ? tr('tk_smp_empty') : '';
          els.empty.textContent = empty;
          els.empty.hidden = !empty;
          if (!busy) els.recGo.textContent = tr('tk_smp_rec_go', { slot: n });
          syncButtons();
          draw();
      }
      function syncButtons() {
          if (!box) return;
          const s = current(), len = s && s.pcm ? s.pcm.length : 0, editable = canEdit(), selected = hasSel();
          for (const b of box.querySelectorAll('[data-tk-smp]')) {
              const a = b.dataset.tkSmp;
              let off;
              if (a === 'copy' || a === 'zoom-sel') off = !selected;
              else if (a === 'stop') off = !previewing;
              else if (a === 'paste') off = !editable || !clipboard;
              else if (NEEDS_SEL.has(a)) off = !editable || !selected;
              else if (NEEDS_DATA.has(a)) off = !editable || !len;
              else if (VIEW_ONLY.has(a)) off = !len;
              else off = !editable;   // import, upload, record, rec-go
              b.disabled = off;
          }
          for (const name of ['name', 'volume', 'finetune']) { const el = field(name); if (el) el.disabled = !editable || !s; }
          const loop = field('loop');
          if (loop) loop.disabled = !editable || len < 4;
      }
      function onClick(e) {
          const b = e.target.closest('[data-tk-smp]');
          if (!b || b.disabled) return;
          const a = b.dataset.tkSmp;
          if (a === 'zoom-in') zoom(0.5);
          else if (a === 'zoom-out') zoom(2);
          else if (a === 'zoom-all') { view = { start: 0, span: 0 }; fitView(); draw(); }
          else if (a === 'zoom-sel') { if (hasSel()) { view = { start: sel.a, span: Math.max(32, sel.b - sel.a) }; fitView(); draw(); } }
          else if (a === 'select-all') { sel = { a: 0, b: pcmOf().length }; syncButtons(); draw(); }
          else if (a === 'preview') preview();
          else if (a === 'stop') stopPreview();
          else if (a === 'import') pick(false);
          else if (a === 'upload') pick(true);
          else if (a === 'export-wav') exportAs('wav');
          else if (a === 'export-8svx') exportAs('8svx');
          else if (a === 'record') { recordOpen = !recordOpen; els.rec.hidden = !recordOpen; b.setAttribute('aria-expanded', String(recordOpen)); }
          else if (a === 'rec-go') record();
          else edit(a);
      }
      function onChange(e) {
          const f = e.target.dataset && e.target.dataset.tkSmpField, s = current();
          if (!f || f === 'scroll' || !s || !canEdit()) return;
          if (f === 'name') putProps({ name: C.latinName(e.target.value) });
          else if (f === 'volume') putProps({ volume: clampInt(e.target.value, 0, 64, s.volume) });
          else if (f === 'finetune') putProps({ finetune: clampInt(e.target.value, -8, 7, s.finetune) });
          else if (f === 'loop') {
              const len = s.pcm.length & ~1;
              putProps(e.target.checked ? (hasSel() ? C.fitLoop(sel.a, sel.b - sel.a, len) : C.fitLoop(0, len, len)) : { loopStart: 0, loopLength: 2 });
          }
      }

      // ---- preview, import, export, record --------------------------------------------------------
      async function preview() {
          const s = current();
          if (!s || !s.pcm.length) return;
          try {
              const live = viewCtx.live('editor') || await viewCtx.ensureLive('openmpt', { owner: 'editor' });
              live.noteOn(PREVIEW_KEY, slot(), PREVIEW_NOTE, 1);
              previewing = true;
          } catch (_) { viewCtx.notice(tr('tk_smp_preview_failed')); }
          syncButtons();
      }
      function stopPreview() {
          if (previewing) { try { const live = viewCtx.live('editor'); if (live) live.noteOff(PREVIEW_KEY); } catch (_) { /* engine gone */ } }
          previewing = false;
          syncButtons();
      }
      async function pick(upload) {
          if (!canEdit()) return;
          let list = null;
          try { list = upload ? await viewCtx.files.upload({ multiple: false, accept: IMPORT_ACCEPT }) : await viewCtx.files.pickOpen({ multiple: false }); }
          catch (_) { viewCtx.notice(tr('tk_smp_err_open')); return; }
          if (list && list.length) importFiles(list);
      }
      function importError(file, err) {
          const code = err && err.code;
          if (code === 'wav_encoding') return tr('tk_smp_err_encoding', { file, encoding: err.detail });
          if (code === 'empty') return tr('tk_smp_err_empty', { file });
          return tr('tk_smp_err_file', { file, reason: (err && (err.detail || err.message)) || '' });
      }
      // Spec 11: a failed import names the file and the cause; the slot stays unchanged.
      function importFiles(list) {
          const f = list && list[0];
          if (!f || !canEdit()) return;
          const file = baseName(f.name);
          let r;
          try { r = C.importSample(f.bytes); } catch (err) { viewCtx.notice(importError(file, err)); return; }
          const n = slot();
          const put = putSample(n, { name: r.name || file.replace(/\.[^.]+$/, ''), pcm: r.pcm, loopStart: r.loopStart, loopLength: r.loopLength, volume: r.volume, finetune: 0, rate: r.rate });
          if (!put) return;
          sel = { a: 0, b: 0 };
          view = { start: 0, span: 0 };
          const parts = [tr('tk_smp_imported', { file, slot: n })];
          if (r.resampledFrom) parts.push(tr('tk_smp_resampled', { from: r.resampledFrom }));
          if (r.truncated || put.truncated) parts.push(tr('tk_smp_truncated', { file }));
          viewCtx.notice(parts.join(' '));
          draw();
      }
      async function exportAs(kind) {
          const s = current();
          if (!s || !s.pcm.length) return;
          const n = slot(), rate = rates.get(n) || C.C3_RATE, ext = kind === 'wav' ? 'wav' : '8svx';
          const bytes = kind === 'wav' ? C.encodeWav(s.pcm, rate)
              : C.encode8svx({ pcm: s.pcm, loopStart: s.loopStart, loopLength: s.loopLength, rate, volume: s.volume, name: s.name });
          const base = (s.name || 'sample-' + n).replace(/[^\w.-]+/g, '_');
          try {
              const target = await viewCtx.files.pickSave({ defaultName: base + '.' + ext, extension: ext });
              if (!target) return;
              await viewCtx.files.write(target, bytes);
              viewCtx.notice(tr('tk_smp_exported', { file: baseName(target) }));
          } catch (_) { viewCtx.notice(tr('tk_smp_export_failed')); }
      }
      // Spec 5.7: one note of a Synth Studio preset, rendered offline at 16,574 Hz (C-3 plays it at the
      // original pitch), release tail trimmed, normalised, dithered to 8 bit.
      async function renderPreset(A, instrument, pitch, seconds) {
          const ticks = Math.max(1, Math.round(seconds * 960));   // 120 BPM at 480 PPQ = 960 ticks per second
          const project = { tempo: 120, ppq: 480, tracks: [{ id: 'tk-record', name: 'tk-record', instrument, volume: 1, pan: 0,
              clips: [{ id: 'tk-record-clip', start: 0, length: ticks, notes: [{ pitch, start: 0, duration: ticks, velocity: 0.9 }] }] }] };
          let blob;
          try { blob = await A.renderWav(project, { sampleRate: C.C3_RATE }); }
          catch (err) { if (err && err.code) throw err; blob = await A.renderWav(project); }   // no 16,574 Hz offline context: render at 44,100 Hz and resample
          const wav = C.parseWav(new Uint8Array(await blob.arrayBuffer()));
          return C.finishRecording(wav.rate === C.C3_RATE ? wav.samples : C.resample(wav.samples, wav.rate, C.C3_RATE));
      }
      async function record() {
          if (!canEdit() || !box) return;
          const A = root.SynthStudioAudio, P = root.SynthStudioPresets;
          const id = field('preset').value, preset = P && P.get(id);
          if (!A || !preset) return;
          const pitch = clampInt(field('note').value, 24, 96, 60);
          const seconds = Math.max(0.1, Math.min(7.9, Number(field('seconds').value) || 1));
          const n = slot();
          busy = true;
          els.recGo.textContent = tr('tk_smp_rec_busy');
          syncButtons();
          try {
              const pcm = await renderPreset(A, id, pitch, seconds);
              if (disposed) return;
              if (!pcm) { viewCtx.notice(tr('tk_smp_rec_silent')); return; }
              const name = C.latinName(preset.name + ' ' + midiName(pitch));
              if (putSample(n, { name, pcm, loopStart: 0, loopLength: 2, volume: 64, finetune: 0, rate: C.C3_RATE })) viewCtx.notice(tr('tk_smp_rec_done', { name, slot: n }));
          } catch (err) {
              if (!disposed) viewCtx.notice(tr('tk_smp_rec_failed', { error: (err && err.message) || String(err) }));
          } finally {
              busy = false;
              if (!disposed) refresh();
          }
      }
      // Called by the sample browser ("Use" and drag-and-drop).
      function assign(s, n, name) {
          const put = putSample(n, s);
          if (!put) return false;
          viewCtx.notice(tr('tk_smp_br_used', { name, slot: n }) + (put.truncated ? ' ' + tr('tk_smp_truncated', { file: name }) : ''));
          return true;
      }

      function dispose() {
          if (disposed) return;
          stopPreview();
          disposed = true;
          if (renderLife) renderLife.abort();
          for (const off of offs.splice(0)) { try { off(); } catch (_) { /* already removed */ } }
          if (browser) browser.dispose();
          box = null;
          els = null;
      }

      viewCtx.drawer.addTab({
          id: 'samples-editor', label: tr('tk_smp_tab_editor'), order: 10, render,
          onShow: () => { shown = true; refresh(); },
          onHide: () => { shown = false; stopPreview(); }
      });
      const browser = root.SynthStudioTrackerSampleBrowser ? root.SynthStudioTrackerSampleBrowser.create(viewCtx, { assign }) : null;
      const keep = (off) => { if (typeof off === 'function') offs.push(off); };
      keep(viewCtx.selection.on(() => { if (shown && slot() !== lastSlot) refresh(); }));
      keep(viewCtx.on('song', () => { if (shown) refresh(); }));
      keep(viewCtx.on('view', () => stopPreview()));
      keep(viewCtx.on('finish', () => { if (shown) draw(); }));
      if (viewCtx.signal) viewCtx.signal.addEventListener('abort', dispose, { once: true });
      return { dispose };
  }

  root.SynthStudioTrackerSamples = { create };
})(typeof window !== 'undefined' ? window : globalThis);
