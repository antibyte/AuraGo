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
