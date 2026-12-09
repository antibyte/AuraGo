// SPDX-License-Identifier: MIT
// Synth Studio SID Studio: GoatTracker key map, cursor stops, cell, block and order-list edits.
// Pure functions only; the panel and the editor own the DOM. UMD, Node-testable.
// Adapted from synth-studio-tracker-keys.js
(function (root, factory) {
  'use strict';
  const api = factory(root);
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  if (root) root.SynthStudioSidKeys = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';
  // The model is read lazily: bundles load in order and the Node loader has no require().
  const M = () => root.SynthStudioSidModel;
  const VOICES = 3;
  const MAX_ROWS = 128;
  const ORDER_MAX = 254;
  const OCTAVES = { min: 0, max: 7 };
  const NOTE = { FIRST: 0x60, LAST: 0xBC, REST: 0xBD, KEYOFF: 0xBE, KEYON: 0xBF };
  const ORDER = { REPEAT: 0xD0, TRANSDOWN: 0xE0, TRANSUP: 0xF0, LAST: 0xFE };
  const FIELDS = ['note', 'instr', 'cmd', 'data'];
  const STOPS = [['note', 0], ['instr', 0], ['instr', 1], ['cmd', 0], ['data', 0], ['data', 1]];
  const NOTE_KEYS = new Set(['KeyZ', 'KeyS', 'KeyX', 'KeyD', 'KeyC', 'KeyV', 'KeyG', 'KeyB', 'KeyH', 'KeyN', 'KeyJ', 'KeyM',
      'KeyQ', 'Digit2', 'KeyW', 'Digit3', 'KeyE', 'KeyR', 'Digit5', 'KeyT', 'Digit6', 'KeyY', 'Digit7', 'KeyU',
      'KeyI', 'Digit9', 'KeyO', 'Digit0', 'KeyP']);
  const ERROR_KEYS = {
      unsupported_format: 'sd_err_format', bad_header: 'sd_err_format', file_too_large: 'sd_err_too_large',
      truncated: 'sd_err_truncated', bad_value: 'sd_err_bad_value', too_many_patterns: 'sd_err_too_many_patterns',
      too_many_subtunes: 'sd_err_too_many_subtunes', order_too_long: 'sd_err_order_too_long', pattern_too_long: 'sd_err_pattern_too_long',
      table_full: 'sd_err_table_full', no_free_pattern: 'sd_err_no_free_pattern', no_free_command: 'sd_err_no_free_command',
      last_subtune: 'sd_err_last_subtune'
  };
  const hex = (n, width) => (n >>> 0).toString(16).toUpperCase().padStart(width, '0');
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
  const isNote = n => n >= NOTE.FIRST && n <= NOTE.LAST;

  // ---- cells: [note, instr, cmd, data] ----
  function rowsOf(song, pattern) { const p = song && song.patterns[pattern]; return p ? p.length >> 2 : 0; }
  function cellAt(song, pattern, row) {
      const p = song.patterns[pattern], o = row * 4;
      if (!p || row < 0 || o + 3 >= p.length) return [NOTE.REST, 0, 0, 0];
      return [p[o], p[o + 1], p[o + 2], p[o + 3]];
  }
  function cellText(c) {
      const fx = c[2] !== 0 || c[3] !== 0;
      return { note: M().noteName(c[0]), instr: c[1] ? hex(c[1], 2) : '..', cmd: fx ? hex(c[2], 1) : '.', data: fx ? hex(c[3], 2) : '..' };
  }
  function hexForKey(code, key) {
      const m = /^(?:Digit|Numpad)([0-9])$/.exec(String(code || ''));
      if (m) return Number(m[1]);
      const k = String(key || '');
      return /^[a-f]$/i.test(k) ? parseInt(k, 16) : -1;
  }
  function writeNote(c, note, instr) { return [note & 0xFF, isNote(note) ? clamp(instr | 0, 0, 63) : c[1], c[2], c[3]]; }
  function writeHex(c, field, digit, value) {
      const v = value & 15, out = c.slice();
      if (field === 'instr') {
          const i = digit === 0 ? (v << 4) | (c[1] & 15) : (c[1] & 0xF0) | v;
          if (i > 63) return null;
          out[1] = i;
      } else if (field === 'cmd') out[2] = v;
      else if (field === 'data') out[3] = digit === 0 ? (v << 4) | (c[3] & 15) : (c[3] & 0xF0) | v;
      else return null;
      return out;
  }
  function clearField(c, field) {
      if (field === 'note') return [NOTE.REST, 0, c[2], c[3]];
      if (field === 'instr') return [c[0], 0, c[2], c[3]];
      return [c[0], c[1], 0, 0];
  }
  function transposeNote(note, semis) {
      if (!isNote(note)) return note;
      const n = note + semis;
      return isNote(n) ? n : note;
  }
  function stepCursor(field, digit, voice, dir) {
      let i = STOPS.findIndex(s => s[0] === field && s[1] === (digit | 0));
      if (i < 0) i = 0;
      let v = voice | 0;
      i += dir < 0 ? -1 : 1;
      if (i < 0) { if (v > 0) { v--; i = STOPS.length - 1; } else i = 0; }
      else if (i >= STOPS.length) { if (v < VOICES - 1) { v++; i = 0; } else i = STOPS.length - 1; }
      return { field: STOPS[i][0], digit: STOPS[i][1], voice: v };
  }

  // ---- blocks: {row0, voice0, row1, voice1}; patterns = the pattern shown per voice ----
  function normBlock(b) {
      if (!b) return null;
      return {
          row0: clamp(Math.min(b.row0, b.row1) | 0, 0, MAX_ROWS - 1), row1: clamp(Math.max(b.row0, b.row1) | 0, 0, MAX_ROWS - 1),
          voice0: clamp(Math.min(b.voice0, b.voice1) | 0, 0, VOICES - 1), voice1: clamp(Math.max(b.voice0, b.voice1) | 0, 0, VOICES - 1)
      };
  }
  const cellOf = (pattern, row, c) => ({ pattern, row, note: c[0], instr: c[1], cmd: c[2], data: c[3] });
  function copyBlock(song, patterns, block) {
      const b = normBlock(block), rows = b.row1 - b.row0 + 1, cols = b.voice1 - b.voice0 + 1, cells = [];
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) cells.push(cellAt(song, patterns[b.voice0 + c], b.row0 + r));
      return { rows, cols, cells };
  }
  function pasteCells(song, clip, patterns, row, voice) {
      const out = [];
      for (let c = 0; c < clip.cols && voice + c < VOICES; c++) {
          const p = patterns[voice + c], n = rowsOf(song, p);
          for (let r = 0; r < clip.rows && row + r < n; r++) out.push(cellOf(p, row + r, clip.cells[r * clip.cols + c]));
      }
      return out;
  }
  function clearCells(song, patterns, block) {
      const b = normBlock(block), out = [];
      for (let v = b.voice0; v <= b.voice1; v++) {
          const p = patterns[v], n = rowsOf(song, p);
          for (let r = b.row0; r <= b.row1 && r < n; r++) out.push(cellOf(p, r, [NOTE.REST, 0, 0, 0]));
      }
      return out;
  }
  function transposeCells(song, patterns, block, semis) {
      const b = normBlock(block), out = [];
      for (let v = b.voice0; v <= b.voice1; v++) {
          const p = patterns[v], n = rowsOf(song, p);
          for (let r = b.row0; r <= b.row1 && r < n; r++) {
              const c = cellAt(song, p, r), note = transposeNote(c[0], semis);
              if (note !== c[0]) out.push({ pattern: p, row: r, note });
          }
      }
      return out;
  }

  // ---- order lists (GoatTracker display: pattern "0A", repeat "R3" with R0 = 16 times, transpose "+2" / "-3") ----
  function orderKind(b) { return b < ORDER.REPEAT ? 'pattern' : b < ORDER.TRANSDOWN ? 'repeat' : b <= ORDER.LAST ? 'transpose' : 'invalid'; }
  function orderLabel(b) {
      const kind = orderKind(b);
      if (kind === 'pattern') return hex(b, 2);
      if (kind === 'repeat') return 'R' + hex((b - ORDER.REPEAT + 1) & 15, 1);
      if (kind === 'transpose') { const t = b - ORDER.TRANSUP; return (t < 0 ? '-' : '+') + Math.abs(t).toString(16).toUpperCase(); }
      return '??';
  }
  function parseOrderValue(text) {
      const s = String(text == null ? '' : text).trim().toUpperCase();
      let m = /^R([0-9A-F])$/.exec(s);
      if (m) return ORDER.REPEAT + (parseInt(m[1], 16) || 16) - 1;
      m = /^\+([0-9A-E])$/.exec(s);
      if (m) return ORDER.TRANSUP + parseInt(m[1], 16);
      m = /^-(10|[1-9A-F])$/.exec(s);
      if (m) return ORDER.TRANSUP - parseInt(m[1], 16);
      if (/^[0-9A-F]{1,2}$/.test(s)) { const b = parseInt(s, 16); return b <= ORDER.LAST ? b : -1; }
      return -1;
  }
  function bumpOrder(b, dir) {
      const kind = orderKind(b), d = dir < 0 ? -1 : 1;
      if (kind === 'pattern') return clamp(b + d, 0, ORDER.REPEAT - 1);
      if (kind === 'repeat') return clamp(b + d, ORDER.REPEAT, ORDER.TRANSDOWN - 1);
      if (kind === 'transpose') return clamp(b + d, ORDER.TRANSDOWN, ORDER.LAST);
      return b;
  }
  // The engine grammar the model enforces: every entry is [transpose E0..FE]? [repeat D0..DF]? pattern(<D0).
  // A list must not end on a bare prefix. The edit helpers below return null instead of building a list that breaks it.
  function orderValid(list) {
      let i = 0;
      while (i < list.length) {
          if (list[i] >= ORDER.TRANSDOWN && list[i] <= ORDER.LAST) i++;
          if (i < list.length && list[i] >= ORDER.REPEAT && list[i] < ORDER.TRANSDOWN) i++;
          if (i >= list.length || list[i] >= ORDER.REPEAT) return false;
          i++;
      }
      return true;
  }
  function insertEntry(list, restart, at, byte) {
      const src = Uint8Array.from(list);
      if (src.length >= ORDER_MAX || byte < 0 || byte > ORDER.LAST) return null;
      const i = clamp(at | 0, 0, src.length), out = new Uint8Array(src.length + 1);
      out.set(src.subarray(0, i), 0); out[i] = byte; out.set(src.subarray(i), i + 1);
      if (!orderValid(out)) return null;
      return { list: out, restart: src.length && i <= restart ? restart + 1 : restart };
  }
  function deleteEntry(list, restart, at) {
      const src = Uint8Array.from(list);
      if (src.length <= 1) return null;
      const i = clamp(at | 0, 0, src.length - 1), out = new Uint8Array(src.length - 1);
      out.set(src.subarray(0, i), 0); out.set(src.subarray(i + 1), i);
      if (!orderValid(out)) return null;
      let r = i < restart ? restart - 1 : restart;
      if (r >= out.length) r = out.length - 1;
      return { list: out, restart: r };
  }
  function setEntry(list, at, byte) {
      const out = Uint8Array.from(list);
      if (byte < 0 || byte > ORDER.LAST || at < 0 || at >= out.length) return null;
      out[at] = byte;
      return orderValid(out) ? out : null;
  }

  // Maps one keydown to an editor action (spec 5.4). The editor decides focus and edit-mode rules.
  function keyAction(code, key, mods, state) {
      const m = mods || {}, s = state || {};
      if (m.alt) return null;
      const ctrl = !!(m.ctrl || m.meta), shift = !!m.shift, k = String(key || '').toLowerCase();
      if (ctrl) {
          if (k === 'z') return { type: shift ? 'redo' : 'undo' };
          if (k === 'y') return { type: 'redo' };
          if (k === 'c') return { type: 'copy' };
          if (k === 'x') return { type: 'cut' };
          if (k === 'v') return { type: 'paste' };
          if (code === 'ArrowUp' || code === 'ArrowDown') return { type: 'transpose', semis: (code === 'ArrowUp' ? 1 : -1) * (shift ? 12 : 1) };
          return null;
      }
      switch (code) {
          case 'Escape': return { type: 'edit' };
          case 'Space': return { type: shift ? 'playPattern' : 'playStop' };
          case 'ArrowUp': return { type: 'move', rows: -1, select: shift };
          case 'ArrowDown': return { type: 'move', rows: 1, select: shift };
          case 'PageUp': return { type: 'move', rows: -16, select: shift };
          case 'PageDown': return { type: 'move', rows: 16, select: shift };
          case 'Home': return { type: 'row', row: 0, select: shift };
          case 'End': return { type: 'row', row: -1, select: shift };
          case 'ArrowLeft': return { type: 'cursor', dir: -1, select: shift };
          case 'ArrowRight': return { type: 'cursor', dir: 1, select: shift };
          case 'Tab': return { type: 'voice', dir: shift ? -1 : 1 };
          case 'Delete': return { type: 'clear' };
          case 'Insert': return { type: 'insertRow' };
          case 'Backspace': return { type: 'deleteRow' };
          case 'NumpadAdd': case 'NumpadMultiply': return { type: 'octave', dir: 1 };
          case 'NumpadSubtract': case 'NumpadDivide': return { type: 'octave', dir: -1 };
          case 'Enter': case 'NumpadEnter':
              return !s.field || s.field === 'note' ? { type: 'special', note: shift ? NOTE.KEYON : NOTE.KEYOFF } : null;
          default: break;
      }
      if (shift) return null;
      if (!s.field || s.field === 'note') return NOTE_KEYS.has(code) ? { type: 'note', key: code } : null;
      const v = hexForKey(code, key);
      return v >= 0 ? { type: 'hex', value: v } : null;
  }
  function errorKey(err) { const code = err && err.code; return (code && ERROR_KEYS[code]) || 'sd_err_edit'; }

  return {
      VOICES, MAX_ROWS, ORDER_MAX, OCTAVES, NOTE, ORDER, FIELDS, STOPS, NOTE_KEYS, hex, rowsOf, cellAt, cellText, hexForKey,
      writeNote, writeHex, clearField, transposeNote, stepCursor, normBlock, copyBlock, pasteCells, clearCells, transposeCells,
      orderKind, orderLabel, parseOrderValue, bumpOrder, orderValid, insertEntry, deleteEntry, setEntry, keyAction, errorKey
  };
});
