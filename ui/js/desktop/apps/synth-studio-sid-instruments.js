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
  // (gatetimer & 0x3f) > tick, and the tick reloads to tempo-1. With funktempo (tempo data below 3) gplay.c:330/334
  // compares against the funktable instead, so startTempoInfo() detects it and the warning is skipped.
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
  // The model's startTempo() returns 6 both for "no tempo command" and for F00/F01 (funktempo). This finds the first
  // tempo command of the subtune the same way (voice 1-3, row 0 of the first pattern) and reports funktempo separately.
  const CMD_SETTEMPO = 15;
  function startTempoInfo(model, song, subtune) {
    for (let vc = 0; vc < 3; vc++) {
      const at = model.patternAt(song, subtune, vc, 0);
      if (!at) continue;
      const p = song.patterns[at.pattern];
      if (p && p[2] === CMD_SETTEMPO) { const t = p[3] & 0x7f; return { tempo: t < 3 ? 6 : t, funk: t < 3 }; }
    }
    return { tempo: 6, funk: false };
  }
  function instrumentWarnings(song, slot, tempo, funk) {
    const ins = song.instruments[slot], out = [];
    for (let t = 0; t < 3; t++) {
      const ptr = ins[TABLES[t]] | 0;
      if (!ptr) continue;
      const w = walkTable(song.tables, t, ptr);
      if (w.error === 'jump') out.push({ key: 'sd_ins_warn_jump', table: t });
      else if (w.error === 'overflow') out.push({ key: 'sd_ins_warn_overflow', table: t });
    }
    if (!funk && gateTooHigh(ins.gateTimer, tempo)) out.push({ key: 'sd_ins_warn_gate', gate: hex2(ins.gateTimer & 0x3f), tempo: hex2(tempo & 0x7f) });
    return out;
  }

  // A GTI5 file is at most about 2.2 KB (header, name, 4 tables of 255 rows x 2 bytes at the very most), so 16 KiB is generous.
  const INS_MAX_BYTES = 16 * 1024;
  // ---- .ins files -----------------------------------------------------------------------------------
  // GoatTracker loadinstrument() (gsong.c:848-1228) runs as the model op importInstrument (plan 0 3e).
  async function loadIns(v, slot) {
    if (!v.editor() || v.readonly() || v.blocked()) return false;
    let list;
    try { list = await v.files.pickOpen({ multiple: false, extensions: ['ins'], filterLabel: v.tr('sd_ins_filter_label'), maxBytes: INS_MAX_BYTES }); }
    catch (err) {
      // A file over the limit is a load problem with a named file; only dialog failures say the dialog could not open.
      if (err && err.code === 'file_too_large') v.notice(v.fmt('sd_ins_err_load', { file: baseName(err.fileName || '') || '.ins' }));
      else v.notice(v.tr('sd_ins_err_open'));
      return false;
    }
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
  // "Sound" shows the envelope, the waveform, the pulse width and the filter as curves and hardware controls;
  // "Values" shows the nine bytes of the instrument. Waveform, pulse width and filter live in table rows, so
  // those controls edit the first matching row of the instrument's table program and name that row.
  const WAVE_KEYS = [[0x10, 'wave-triangle', 'sd_reg_tri'], [0x20, 'wave-saw', 'sd_reg_saw'], [0x40, 'wave-pulse', 'sd_reg_pulse'], [0x80, 'noise', 'sd_reg_noise']];
  const MODE_KEYS = [[0x10, 'sd_reg_lp', 'LP'], [0x20, 'sd_reg_bp', 'BP'], [0x40, 'sd_reg_hp', 'HP']];
  const ADSR_KNOBS = [['a', 'ad', 4, 'A', 'sd_ins_attack'], ['d', 'ad', 0, 'D', 'sd_ins_decay'], ['s', 'sr', 4, 'S', 'sd_ins_sustain'], ['r', 'sr', 0, 'R', 'sd_ins_release']];

  // The first row of the program that starts at ptr whose left and right byte pass the test, or -1.
  function programRow(tables, t, ptr, test) {
    if (!ptr) return -1;
    for (const i of walkTable(tables, t, ptr).rows) if (test(tables[t].left[i], tables[t].right[i])) return i;
    return -1;
  }
  const isWave = (l) => l >= 0x10 && l < 0xe0;
  const isPulseSet = (l) => l >= 0x80 && l < 0xff;
  const isFilterSet = (l) => l >= 0x80 && l < 0xff;

  // One period (two for the eye) of the chosen waveforms as a filled, connected line.
  function waveShape(bit, x, duty, noise) {
    const p = (x * 2) % 1;
    if (bit === 0x10) return p < 0.5 ? p * 4 - 1 : 3 - p * 4;
    if (bit === 0x20) return p * 2 - 1;
    if (bit === 0x40) return p < duty ? 1 : -1;
    return noise[Math.floor(x * noise.length) % noise.length];
  }
  const NOISE = Array.from({ length: 48 }, (_, i) => ((((i * 73 + 29) % 97) / 48) - 1));

  function canvasFrame(canvas) {
    const w = Math.max(1, canvas.clientWidth), h = Math.max(1, canvas.clientHeight), dpr = root.devicePixelRatio || 1;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    const g = canvas.getContext('2d');
    if (!g) return null;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const color = root.getComputedStyle(canvas).color || '#86f3df';
    g.strokeStyle = color;
    g.fillStyle = color;
    g.lineWidth = 1.5;
    g.lineJoin = 'round';
    return { g, w, h };
  }

  function createSide(v, side, hub) {
    if (!side || typeof document === 'undefined') return null;
    const { tr, esc, fmt } = v;
    const icon = (name, size) => (v.icon ? v.icon(name, size) : '');
    const offs = [];
    const keep = (off) => { if (typeof off === 'function') offs.push(off); };
    const life = new AbortController();
    const ls = { signal: life.signal };
    let listSig = '', warnHtml = '', testing = false, disposed = false, ro = null, page = 'sound', listSlot = 0;

    const named = (text) => ' title="' + esc(text) + '" aria-label="' + esc(text) + '"';
    const knob = (name, label, max, short) => '<label class="ss-sd-knob"><span class="ss-eng">' + esc(short || tr(label)) + '</span>'
      + '<input type="range" data-ss-kind="knob" data-ss-size="s" data-sd-knob="' + name + '" min="0" max="' + max + '" step="1" value="0" aria-label="' + esc(tr(label)) + '">'
      + '<output class="ss-val" data-sd-knob-out="' + name + '">0</output></label>';
    const flag = (name, label) => '<label class="ss-key is-small ss-check ss-sd-check"><input type="checkbox" data-sd-ins-flag="' + name + '"><i class="ss-led" data-tone="green" aria-hidden="true"></i><span>' + esc(tr(label)) + '</span></label>';

    function template() {
      let list = '';
      for (let n = 1; n <= 63; n++) {
        list += '<li><button type="button" class="ss-sd-ins-item" data-sd-instr="' + n + '" aria-pressed="false">'
          + '<span class="ss-sd-ins-num">' + hex2(n) + '</span><span class="ss-sd-ins-name" data-truncate></span></button></li>';
      }
      const hexField = (name) => '<div class="ss-sd-ins-f"><span>' + esc(tr(FIELD_KEYS[name])) + '</span>'
        + '<input type="text" class="ss-field ss-sd-hex" maxlength="3" spellcheck="false" autocomplete="off" aria-label="' + esc(tr(FIELD_KEYS[name]))
        + '" title="' + esc(tr('sd_ins_hex_hint')) + '" data-sd-ins-field="' + name + '">'
        + (TABLES.indexOf(name) >= 0
          ? '<button type="button" class="ss-key is-mini is-icon ss-sd-ins-goto" data-sd-ins-goto="' + name + '"' + named(tr('sd_ins_goto')) + '>' + icon('right', 12) + '</button>'
          : '<span></span>')
        + '</div>';
      const head = (action, label, symbol) => '<button type="button" class="ss-key is-small is-icon" data-sd-action="' + action + '"' + named(tr(label)) + '>' + icon(symbol) + '</button>';
      const tab = (name, label) => '<button type="button" data-sd-ins-tab="' + name + '" aria-pressed="' + (name === page) + '">' + esc(tr(label)) + '</button>';
      const group = (label, rowAttr) => '<div class="ss-sd-ins-cap"><span class="ss-eng">' + esc(tr(label)) + '</span><span class="ss-sd-ins-row" ' + rowAttr + '></span></div>';
      return '<div class="ss-plate-head ss-sd-ins-head"><h3 data-sd-ins-title></h3><span class="ss-sd-group">'
        + head('ins-load', 'sd_ins_load', 'open') + head('ins-save', 'sd_ins_save', 'save')
        + '<button type="button" class="ss-key is-small ss-sd-ins-btn" data-sd-ins-test>' + icon('play', 14) + '<span>' + esc(tr('sd_ins_test')) + '</span></button></span></div>'
        + '<ol class="ss-sd-ins-list" aria-label="' + esc(tr('sd_ins_list')) + '">' + list + '</ol>'
        + '<div class="ss-sd-ins-namerow"><input type="text" class="ss-field" maxlength="15" spellcheck="false" autocomplete="off" aria-label="' + esc(tr('sd_ins_name'))
        + '" placeholder="' + esc(tr('sd_ins_name')) + '" data-sd-ins-field="name">'
        + '<span class="ss-seg" role="group" aria-label="' + esc(tr('sd_ins_title')) + '">' + tab('sound', 'sd_ins_sound') + tab('values', 'sd_ins_values') + '</span></div>'
        + '<div class="ss-sd-ins-form" data-sd-ins-form>'
        + '<p class="ss-sd-ins-empty" data-sd-ins-empty hidden>' + esc(tr('sd_ins_none')) + '</p>'
        + '<div class="ss-sd-ins-page" data-sd-ins-page="sound">'
        + '<div class="ss-sd-curves"><canvas class="ss-sd-wavecurve" data-sd-wavecurve role="img" aria-label="' + esc(tr('sd_reg_wave')) + '"></canvas>'
        + '<canvas class="ss-sd-adsr" data-sd-adsr role="img" aria-label="' + esc(tr('sd_ins_adsr')) + '"></canvas></div>'
        + '<div class="ss-sd-knobs">' + ADSR_KNOBS.map((k) => knob(k[0], k[4], 15, k[3])).join('') + '</div>'
        + group('sd_reg_wave', 'data-sd-waverow')
        + '<div class="ss-sd-ins-controls"><span class="ss-sd-group">' + WAVE_KEYS.map((w) => '<button type="button" class="ss-key is-small is-icon" data-sd-wavebit="' + w[0] + '" aria-pressed="false"' + named(tr(w[2])) + '>' + icon(w[1]) + '</button>').join('')
        + '</span>' + knob('pw', 'sd_reg_pw', 4095, 'PW') + '</div>'
        + group('sd_reg_filter', 'data-sd-filterrow')
        + '<div class="ss-sd-ins-controls"><span class="ss-sd-group">' + MODE_KEYS.map((m) => '<button type="button" class="ss-key is-small" data-sd-filtermode="' + m[0] + '" aria-pressed="false"' + named(tr(m[1])) + '>' + m[2] + '</button>').join('')
        + '</span>' + knob('res', 'sd_reg_res', 15, 'RES') + knob('cut', 'sd_reg_cutoff', 255, 'CUT') + '</div>'
        + '</div>'
        + '<div class="ss-sd-ins-page" data-sd-ins-page="values" hidden>'
        + '<div class="ss-sd-ins-grid">' + FIELDS.map(hexField).join('') + '</div>'
        + '<div class="ss-sd-ins-flags">' + flag('hr', 'sd_ins_no_hr') + flag('gate', 'sd_ins_no_gateoff') + '</div>'
        + '<p class="ss-sd-ins-note" data-sd-ins-fw></p></div>'
        + '<ul class="ss-sd-ins-warn" data-sd-ins-warn></ul>'
        + '</div>';
    }

    const box = document.createElement('div');
    box.className = 'ss-plate ss-sd-plate ss-sd-ins';
    box.setAttribute('data-sd-ins', '');
    box.innerHTML = template();
    side.appendChild(box);
    const q = (sel) => box.querySelector(sel);
    const field = (name) => q('[data-sd-ins-field="' + name + '"]');
    const items = Array.from(box.querySelectorAll('[data-sd-instr]'));
    const adsr = q('[data-sd-adsr]'), wavecurve = q('[data-sd-wavecurve]'), testBtn = q('[data-sd-ins-test]');
    const song = () => { const ed = v.editor(); return ed ? ed.song : null; };
    const slot = () => curSlot(v);
    const current = () => { const s = song(); return s ? s.instruments[slot()] : null; };
    const canEdit = () => !!song() && !v.readonly() && !v.blocked();
    const setText = (sel, text) => { const el = q(sel); if (el.textContent !== text) el.textContent = text; };

    // The table rows behind the waveform, pulse width and filter controls of one instrument.
    function rowsFor(s, ins) {
      const t = s.tables;
      return {
        wave: programRow(t, 0, ins.wave, isWave),
        pulse: programRow(t, 1, ins.pulse, isPulseSet),
        filter: programRow(t, 2, ins.filter, isFilterSet),
        cutoff: programRow(t, 2, ins.filter, (l) => l === 0)
      };
    }
    function knobValues(s, ins) {
      const out = { a: 0, d: 0, s: 0, r: 0, pw: 0, res: 0, cut: 0 };
      if (!ins) return out;
      for (const k of ADSR_KNOBS) out[k[0]] = (ins[k[1]] >> k[2]) & 15;
      const at = rowsFor(s, ins);
      if (at.pulse >= 0) out.pw = ((s.tables[1].left[at.pulse] & 15) << 8) | s.tables[1].right[at.pulse];
      if (at.filter >= 0) out.res = s.tables[2].right[at.filter] >> 4;
      if (at.cutoff >= 0) out.cut = s.tables[2].right[at.cutoff];
      return out;
    }
    // Envelope knobs read in time, the others in their value.
    function knobText(name, value) {
      if (name === 's') return value + '/15';
      if (name === 'a' || name === 'd' || name === 'r') return formatTime((name === 'a' ? ATTACK_MS : DECAY_MS)[value & 15], fmt);
      return String(value);
    }
    function paintSound(s, ins) {
      const editable = canEdit() && !!ins, at = ins ? rowsFor(s, ins) : { wave: -1, pulse: -1, filter: -1, cutoff: -1 };
      const values = knobValues(s, ins);
      const usable = { a: true, d: true, s: true, r: true, pw: at.pulse >= 0, res: at.filter >= 0, cut: at.cutoff >= 0 };
      for (const el of box.querySelectorAll('[data-sd-knob]')) {
        const name = el.dataset.sdKnob;
        el.disabled = !editable || !usable[name];
        if (el !== document.activeElement && Number(el.value) !== values[name]) el.value = String(values[name]);
        setText('[data-sd-knob-out="' + name + '"]', usable[name] ? knobText(name, Number(el.value)) : '-');
      }
      const left = at.wave >= 0 ? s.tables[0].left[at.wave] : 0;
      for (const b of box.querySelectorAll('[data-sd-wavebit]')) {
        b.disabled = !editable || at.wave < 0;
        b.setAttribute('aria-pressed', String(!!(left & Number(b.dataset.sdWavebit))));
      }
      const mode = at.filter >= 0 ? s.tables[2].left[at.filter] : 0;
      for (const b of box.querySelectorAll('[data-sd-filtermode]')) {
        b.disabled = !editable || at.filter < 0;
        b.setAttribute('aria-pressed', String(!!(mode & Number(b.dataset.sdFiltermode))));
      }
      setText('[data-sd-waverow]', at.wave >= 0 ? fmt('sd_ins_table_row', { row: hex2(at.wave + 1) }) : tr('sd_ins_no_program'));
      setText('[data-sd-filterrow]', at.filter >= 0 ? fmt('sd_ins_table_row', { row: hex2(at.filter + 1) }) : tr('sd_ins_no_program'));
      if (v.sync) v.sync(box);
      drawWave(left, values.pw);
      drawAdsr(ins);
    }
    function drawWave(left, pw) {
      const f = canvasFrame(wavecurve);
      if (!f) return;
      const { g, w, h } = f, mid = h / 2, amp = h / 2 - 6, duty = pw ? pw / 4095 : 0.5;
      g.globalAlpha = 0.3;
      g.fillRect(0, Math.floor(mid), w, 1);
      for (const [bit] of WAVE_KEYS) {
        if (!(left & bit)) continue;
        g.globalAlpha = 1;
        g.beginPath();
        g.moveTo(4, mid);
        const span = w - 8;
        for (let x = 0; x <= span; x++) g.lineTo(4 + x, mid - waveShape(bit, x / (span + 1), duty, NOISE) * amp);
        g.lineTo(w - 4, mid);
        g.stroke();
        g.globalAlpha = 0.14;
        g.fill();
      }
      g.globalAlpha = 1;
    }
    function drawAdsr(ins) {
      const f = canvasFrame(adsr);
      if (!f || !ins) return;
      const { g, w, h } = f;
      const pts = adsrPoints(ins.ad, ins.sr), total = Math.max(1, pts[pts.length - 1][0]);
      const pad = 5, x = (ms) => pad + (ms / total) * (w - 2 * pad), y = (lv) => h - pad - lv * (h - 2 * pad);
      g.beginPath();
      pts.forEach((p, i) => { if (i) g.lineTo(x(p[0]), y(p[1])); else g.moveTo(x(p[0]), y(p[1])); });
      g.stroke();
      g.lineTo(x(total), y(0));
      g.lineTo(x(0), y(0));
      g.globalAlpha = 0.16;
      g.fill();
      g.globalAlpha = 0.45;
      g.fillRect(Math.round(x(pts[3][0])), pad, 1, h - 2 * pad);   // gate off
      g.globalAlpha = 1;
    }

    function refresh() {
      if (disposed) return;
      const s = song(), n = slot();
      const sig = (s ? s.instruments.map((ins, i) => (i ? (isUsed(ins) ? '1' : '0') + ins.name : '')).join('|') : 'none') + '#' + n;
      if (sig !== listSig) {
        listSig = sig;
        items.forEach((b, i) => {
          const ins = s ? s.instruments[i + 1] : null, name = b.querySelector('.ss-sd-ins-name');
          name.textContent = ins ? ins.name : '';
          name.title = ins ? ins.name : '';
          b.classList.toggle('is-empty', !isUsed(ins));
          b.setAttribute('aria-pressed', String(i + 1 === n));
          b.disabled = !s;
        });
        if (n !== listSlot && items[n - 1].offsetParent) {
          listSlot = n;
          const list = items[0].closest('ol'), row = items[n - 1].parentElement, top = row.offsetTop - list.offsetTop;
          if (top < list.scrollTop || top + row.offsetHeight > list.scrollTop + list.clientHeight) list.scrollTop = Math.max(0, top - row.offsetHeight);
        }
      }
      paintForm(s, n);
    }
    function paintForm(s, n) {
      const ins = s ? s.instruments[n] : null, editable = canEdit();
      const st = s ? startTempoInfo(v.model, s, Number(v.selection.get().subtune) | 0) : { tempo: 6, funk: false }, tempo = st.tempo;
      q('[data-sd-ins-empty]').hidden = !!s;
      setText('[data-sd-ins-title]', fmt('sd_ins_slot', { n: hex2(n) }));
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
      if (testBtn.disabled) stopTest();   // a disabled button gets no pointerup, so a held test note would hang
      q('[data-sd-action="ins-load"]').disabled = !editable;
      q('[data-sd-action="ins-save"]').disabled = !s;
      setText('[data-sd-ins-fw]', ins ? fwText(ins.firstWave, tr, fmt) : '');
      const warns = s && ins ? instrumentWarnings(s, n, tempo, st.funk) : [];
      const html = warns.map((w) => '<li>' + esc(w.key === 'sd_ins_warn_gate'
        ? fmt(w.key, { gate: w.gate, tempo: w.tempo })
        : fmt(w.key, { table: tr(TABLE_KEYS[w.table]) })) + '</li>').join('');
      if (html !== warnHtml) { warnHtml = html; q('[data-sd-ins-warn]').innerHTML = html; }
      paintSound(s, ins);
    }

    function applyOp(op) {
      let ok = false;
      try { ok = v.apply(op); }
      catch (_) { v.notice(tr('sd_ins_err_edit')); }
      refresh();
      if (ok && hub.tablesChanged) hub.tablesChanged();
      return ok;
    }
    const applyFields = (fields) => applyOp(Object.assign({ type: 'instrument', slot: slot() }, fields));
    const applyRow = (table, index, left, right) => applyOp({ type: 'table', table, entries: [{ index, left, right }] });

    // One knob gesture is one edit: the value is applied when the knob is let go.
    function commitKnob(el) {
      const s = song(), ins = current(), name = el.dataset.sdKnob, value = Number(el.value) | 0;
      if (!ins || !canEdit() || knobValues(s, ins)[name] === value) { refresh(); return; }
      const adsrKnob = ADSR_KNOBS.find((k) => k[0] === name);
      if (adsrKnob) {
        const [, key, shift] = adsrKnob;
        applyFields({ [key]: (ins[key] & ~(15 << shift) & 0xff) | (value << shift) });
        return;
      }
      const at = rowsFor(s, ins);
      if (name === 'pw') applyRow(1, at.pulse, 0x80 | (value >> 8), value & 0xff);
      else if (name === 'res') applyRow(2, at.filter, s.tables[2].left[at.filter], (value << 4) | (s.tables[2].right[at.filter] & 15));
      else applyRow(2, at.cutoff, 0, value);
    }
    function toggleBit(table, bit, valid) {
      const s = song(), ins = current();
      if (!ins || !canEdit()) return;
      const at = rowsFor(s, ins), index = table ? at.filter : at.wave;
      if (index < 0) return;
      const left = s.tables[table].left[index] ^ bit;
      if (valid(left)) applyRow(table, index, left, s.tables[table].right[index]); // the last waveform cannot be switched off
      else refresh();
    }
    function onChange(e) {
      const el = e.target, s = song();
      if (!s || !el || !el.dataset) return;
      if (el.dataset.sdKnob) { commitKnob(el); return; }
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
    // While a knob turns, its readout and the curves follow; the song changes when it is let go.
    function onInput(e) {
      const el = e.target;
      if (!el.dataset || !el.dataset.sdKnob) return;
      setText('[data-sd-knob-out="' + el.dataset.sdKnob + '"]', knobText(el.dataset.sdKnob, Number(el.value)));
      const ins = current();
      if (!ins) return;
      const val = (name) => Number(q('[data-sd-knob="' + name + '"]').value) | 0;
      drawAdsr(Object.assign({}, ins, { ad: (val('a') << 4) | val('d'), sr: (val('s') << 4) | val('r') }));
      const at = rowsFor(song(), ins);
      drawWave(at.wave >= 0 ? song().tables[0].left[at.wave] : 0, val('pw'));
    }
    // ginstr.c:139-167: Enter on a pointer goes to its table row. A zero pointer goes to the first free row,
    // and Shift also sets the pointer to that row.
    // Known difference: GoatTracker's Shift+Enter on a non-zero vibrato pointer converts the old-style vibrato
    // parameter into a speed table row (ginstr.c:152-156, makespeedtable). Here it only navigates; the conversion
    // is out of plan 3's scope (plan 3 note 5).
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
    function showPage(name) {
      page = name;
      for (const b of box.querySelectorAll('[data-sd-ins-tab]')) b.setAttribute('aria-pressed', String(b.dataset.sdInsTab === name));
      for (const el of box.querySelectorAll('[data-sd-ins-page]')) el.hidden = el.dataset.sdInsPage !== name;
      refresh();
    }
    function onClick(e) {
      const item = e.target.closest('[data-sd-instr]');
      if (item) { if (!item.disabled) v.selection.set({ instrument: Number(item.dataset.sdInstr) }); return; }
      const tab = e.target.closest('[data-sd-ins-tab]');
      if (tab) { showPage(tab.dataset.sdInsTab); return; }
      const bit = e.target.closest('[data-sd-wavebit]');
      if (bit) { if (!bit.disabled) toggleBit(0, Number(bit.dataset.sdWavebit), isWave); return; }
      const mode = e.target.closest('[data-sd-filtermode]');
      if (mode) { if (!mode.disabled) toggleBit(2, Number(mode.dataset.sdFiltermode), isFilterSet); return; }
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
      testBtn.setAttribute('aria-pressed', 'true');
      try {
        v.beforePlay();
        const live = v.live('editor') || await v.ensureLive('goat', { owner: 'editor' });
        if (!testing || disposed) return;
        live.noteOn(TEST_KEY, (Number(v.selection.get().voice) | 0) % 3, TEST_NOTE, slot());
      } catch (_) {
        testing = false;
        testBtn.classList.remove('is-on');
        testBtn.removeAttribute('aria-pressed');
        v.notice(tr('sd_ins_test_failed'));
      }
    }
    function stopTest() {
      if (!testing) return;
      testing = false;
      testBtn.classList.remove('is-on');
      testBtn.removeAttribute('aria-pressed');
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
    box.addEventListener('input', onInput, ls);
    testBtn.addEventListener('pointerdown', (e) => { if (e.button === 0) startTest(); }, ls);
    for (const ev of ['pointerup', 'pointerleave', 'pointercancel', 'blur']) testBtn.addEventListener(ev, stopTest, ls);
    testBtn.addEventListener('keydown', (e) => {
      if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) { e.preventDefault(); e.stopPropagation(); startTest(); }
    }, ls);
    testBtn.addEventListener('keyup', (e) => {
      if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); e.stopPropagation(); stopTest(); }
    }, ls);
    if (typeof ResizeObserver === 'function') {
      ro = new ResizeObserver(() => paintSound(song(), current()));
      ro.observe(adsr);
    }
    keep(v.selection.on((sel, changed) => { if (changedHas(changed, 'instrument') || changedHas(changed, 'subtune')) refresh(); }));
    keep(v.on('song', () => refresh()));
    keep(v.on('readonly', () => refresh()));
    keep(v.on('view', () => stopTest()));
    keep(v.on('finish', () => paintSound(song(), current())));
    hub.instrumentsChanged = refresh;
    refresh();
    return { dispose };
  }

  // ---- tables tab (spec 5.6) and command reference tab (spec 5.9) -----------------------------------
  const NAV_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'PageUp', 'PageDown', 'Home', 'End']);
  const FLAG_ICON = { loop: 'loop', jump: 'right', stop: 'stop' };
  const PAGE_ROWS = 8;            // PGUPDNREPEAT (goattrk2.h:43)
  const DOT = ' ' + String.fromCodePoint(0xb7) + ' ';
  const TABLE_OPS = [['insert', 'sd_tbl_insert', 'plus'], ['delete', 'sd_tbl_delete', 'trash'], ['clear', 'sd_tbl_clear', 'close']];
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
  // The model's noteName() maps bytes 0xBD-0xBF to REST/KEYOFF/KEYON, but absolute wave-table notes 0xDD-0xDF are
  // A-7, A#7 and B-7 (gplay.c:714-727), so the name is computed from the note number n = 0..95 here.
  const NOTE_NAMES = ['C-', 'C#', 'D-', 'D#', 'E-', 'F-', 'F#', 'G-', 'G#', 'A-', 'A#', 'B-'];
  const absNoteName = (n) => NOTE_NAMES[n % 12] + Math.floor(n / 12);
  function notePart(right, ctx) {
    if (right === 0x80) return ctx.tr('sd_tbl_n_keep');
    if (right < 0x80) return ctx.fmt('sd_tbl_n_rel', { n: plus(right < 0x60 ? right : right - 0x80) });
    return ctx.fmt('sd_tbl_n_abs', { note: absNoteName(right & 0x7f) });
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
      const ops = TABLE_OPS.map((o) => '<button type="button" class="ss-key is-small is-icon ss-sd-tbl-op" data-sd-tbl-op="' + o[0] + '" title="' + esc(tr(o[1])) + '" aria-label="' + esc(tr(o[1])) + '">'
        + (v.icon ? v.icon(o[2]) : '') + '</button>').join('');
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
        cells[3].innerHTML = flag && v.icon ? v.icon(FLAG_ICON[flag], 11) : '';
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
      const prev = cur;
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
      else { cur = prev; return; }   // an unhandled key must not leave the cursor on another table than the highlight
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
    keep(v.on('readonly', () => { if (box) refresh(); }));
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

  // ---- create ----
  function create(v, side) {
    const hub = {};
    const parts = [createSide(v, side, hub), createTables(v, hub), createCommands(v)];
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

  const helpers = { parseHex, latinName, waveLabel, fwText, adsrTimes, adsrPoints, formatTime, gateTooHigh, startTempoInfo, fixGateTimer, isUsed, tableLen, walkTable, instrumentWarnings, loadIns, saveIns,
    describeRow, nibbleEdit, moveCursor, advance, playMarks };
  root.SynthStudioSidInstruments = { create, helpers };
})(typeof window !== 'undefined' ? window : globalThis);
