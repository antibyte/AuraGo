// Synth Studio Tracker: ProTracker key map, cursor stops, cell and block edits.
// Pure functions only; the panel and the editor own the DOM. UMD, Node-testable.
(function (root, factory) {
  'use strict';
  const api = factory(root);
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  if (root) root.SynthStudioTrackerKeys = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function (root) {
  'use strict';
  // The model is read lazily: bundles load in order and the Node loader has no require().
  const M = () => root.SynthStudioTrackerModel;
  const ROWS = 64;
  const OCTAVES = { min: 1, max: 2 };
  const KEY_NOTES = {
      KeyZ: 0, KeyS: 1, KeyX: 2, KeyD: 3, KeyC: 4, KeyV: 5, KeyG: 6, KeyB: 7, KeyH: 8, KeyN: 9, KeyJ: 10, KeyM: 11,
      KeyQ: 12, Digit2: 13, KeyW: 14, Digit3: 15, KeyE: 16, KeyR: 17, Digit5: 18, KeyT: 19, Digit6: 20, KeyY: 21, Digit7: 22, KeyU: 23,
      KeyI: 24, Digit9: 25, KeyO: 26, Digit0: 27, KeyP: 28
  };
  const FIELDS = ['note', 'sample', 'effect', 'param'];
  const STOPS = [['note', 0], ['sample', 0], ['sample', 1], ['effect', 0], ['param', 0], ['param', 1]];
  const EFFECTS = [['0xy', '0'], ['1xx', '1'], ['2xx', '2'], ['3xx', '3'], ['4xy', '4'], ['5xy', '5'], ['6xy', '6'], ['7xy', '7'],
      ['8xx', '8'], ['9xx', '9'], ['Axy', 'a'], ['Bxx', 'b'], ['Cxx', 'c'], ['Dxy', 'd'], ['Exy', 'e'], ['Fxx', 'f']];
  for (let i = 0; i < 16; i++) EFFECTS.push(['E' + i.toString(16).toUpperCase() + 'x', 'e' + i.toString(16)]);
  const hex = (n, width) => (n >>> 0).toString(16).toUpperCase().padStart(width, '0');
  const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
  const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

  function noteForCode(code, octave) {
      if (!has(KEY_NOTES, code)) return 0;
      const n = (clamp(octave | 0, OCTAVES.min, OCTAVES.max) - 1) * 12 + KEY_NOTES[code] + 1;
      return n >= 1 && n <= 36 ? n : 0;
  }
  function hexForKey(code, key) {
      const m = /^(?:Digit|Numpad)([0-9])$/.exec(String(code || ''));
      if (m) return Number(m[1]);
      const k = String(key || '');
      return /^[a-f]$/i.test(k) ? parseInt(k, 16) : -1;
  }
  function midiToNote(pitch) { const n = (pitch | 0) - 47; return n >= 1 && n <= 36 ? n : 0; }
  function cell(word) { return M().decodeCell(word >>> 0); }
  function encode(c) { return M().encodeCell({ note: c.note, period: c.period, sample: c.sample, effect: c.effect, param: c.param }) >>> 0; }
  function cellText(word) {
      const c = cell(word), fx = c.effect !== 0 || c.param !== 0;
      return { note: M().noteName(c.note), sample: c.sample ? hex(c.sample, 2) : '..', effect: fx ? hex(c.effect, 1) : '.', param: fx ? hex(c.param, 2) : '..' };
  }
  function writeNote(word, note, sample) {
      const c = cell(word);
      c.note = note; c.period = 0;
      if (note > 0) c.sample = clamp(sample | 0, 0, 31);
      return encode(c);
  }
  function writeHex(word, field, digit, value) {
      const c = cell(word), v = value & 15;
      if (field === 'sample') {
          const s = digit === 0 ? (v << 4) | (c.sample & 15) : (c.sample & 0xF0) | v;
          if (s > 31) return -1;
          c.sample = s;
      } else if (field === 'effect') c.effect = v;
      else if (field === 'param') c.param = digit === 0 ? (v << 4) | (c.param & 15) : (c.param & 0xF0) | v;
      else return -1;
      return encode(c);
  }
  function clearField(word, field) {
      const c = cell(word);
      if (field === 'note') { c.note = 0; c.period = 0; c.sample = 0; }
      else if (field === 'sample') c.sample = 0;
      else { c.effect = 0; c.param = 0; }
      return encode(c);
  }
  function transposeWord(word, semis) {
      const c = cell(word);
      if (c.note < 1) return word >>> 0;
      const n = c.note + semis;
      if (n < 1 || n > 36) return word >>> 0;
      c.note = n; c.period = 0;
      return encode(c);
  }
  function stepCursor(field, digit, channel, dir, channels) {
      let i = STOPS.findIndex(s => s[0] === field && s[1] === (digit | 0));
      if (i < 0) i = 0;
      let ch = channel | 0;
      i += dir < 0 ? -1 : 1;
      if (i < 0) { if (ch > 0) { ch--; i = STOPS.length - 1; } else i = 0; }
      else if (i >= STOPS.length) { if (ch < channels - 1) { ch++; i = 0; } else i = STOPS.length - 1; }
      return { field: STOPS[i][0], digit: STOPS[i][1], channel: ch };
  }
  function normBlock(b, channels) {
      if (!b) return null;
      return {
          row0: clamp(Math.min(b.row0, b.row1) | 0, 0, ROWS - 1), row1: clamp(Math.max(b.row0, b.row1) | 0, 0, ROWS - 1),
          ch0: clamp(Math.min(b.ch0, b.ch1) | 0, 0, channels - 1), ch1: clamp(Math.max(b.ch0, b.ch1) | 0, 0, channels - 1)
      };
  }
  function copyBlock(words, channels, block) {
      const b = normBlock(block, channels), rows = b.row1 - b.row0 + 1, cols = b.ch1 - b.ch0 + 1, out = new Uint32Array(rows * cols);
      for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) out[r * cols + c] = words[(b.row0 + r) * channels + b.ch0 + c];
      return { rows, cols, words: out };
  }
  function pasteCells(clip, pattern, row, channel, channels) {
      const cells = [];
      for (let r = 0; r < clip.rows && row + r < ROWS; r++) {
          for (let c = 0; c < clip.cols && channel + c < channels; c++) cells.push({ pattern, row: row + r, channel: channel + c, word: clip.words[r * clip.cols + c] >>> 0 });
      }
      return cells;
  }
  function clearCells(pattern, block, channels) {
      const b = normBlock(block, channels), cells = [];
      for (let r = b.row0; r <= b.row1; r++) for (let c = b.ch0; c <= b.ch1; c++) cells.push({ pattern, row: r, channel: c, word: 0 });
      return cells;
  }
  function transposeCells(words, channels, pattern, block, semis) {
      const b = normBlock(block, channels), cells = [];
      for (let r = b.row0; r <= b.row1; r++) {
          for (let c = b.ch0; c <= b.ch1; c++) {
              const old = words[r * channels + c] >>> 0, word = transposeWord(old, semis);
              if (word !== old) cells.push({ pattern, row: r, channel: c, word });
          }
      }
      return cells;
  }
  // Maps one keydown to an editor action (spec 5.3). The editor decides focus and edit-mode rules.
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
          case 'End': return { type: 'row', row: ROWS - 1, select: shift };
          case 'ArrowLeft': return { type: 'cursor', dir: -1, select: shift };
          case 'ArrowRight': return { type: 'cursor', dir: 1, select: shift };
          case 'Tab': return { type: 'channel', dir: shift ? -1 : 1 };
          case 'Delete': return { type: 'clear' };
          case 'Insert': return { type: 'insertRow', all: shift };
          case 'Backspace': return { type: 'deleteRow', all: shift };
          case 'NumpadAdd': return { type: 'octave', dir: 1 };
          case 'NumpadSubtract': return { type: 'octave', dir: -1 };
          default: break;
      }
      if (shift) return null;
      if (!s.field || s.field === 'note') return has(KEY_NOTES, code) ? { type: 'note', key: code } : null;
      const v = hexForKey(code, key);
      return v >= 0 ? { type: 'hex', value: v } : null;
  }

  return {
      ROWS, OCTAVES, KEY_NOTES, FIELDS, STOPS, EFFECTS, hex, noteForCode, hexForKey, midiToNote, cellText, writeNote, writeHex,
      clearField, transposeWord, stepCursor, normBlock, copyBlock, pasteCells, clearCells, transposeCells, keyAction
  };
});
