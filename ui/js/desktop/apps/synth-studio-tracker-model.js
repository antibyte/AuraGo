// SPDX-License-Identifier: MIT
// Synth Studio Tracker: ProTracker MOD model (plan 0 contract e). Parse (M.K., M!K!, FLT4, 4CHN,
// 6CHN, 8CHN, FLT8, 15-sample SoundTracker), canonical serialize, validate, cell codec and
// initial tempo; createEditor adds the undoable edit ops that return engine syncs.
// No DOM, no audio. UMD: module.exports in Node, globalThis.SynthStudioTrackerModel elsewhere.
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  else root.SynthStudioTrackerModel = api;
})(typeof globalThis !== 'undefined' ? globalThis : window, function () {
  'use strict';

  const LIMITS = Object.freeze({
      samples: 31, sampleBytes: 131070, orders: 128, rows: 64, patternsMK: 64, patterns: 100,
      nameChars: 20, sampleNameChars: 22, fileBytes: 4194304
  });
  const PERIODS = Uint16Array.from([
      856, 808, 762, 720, 678, 640, 604, 570, 538, 508, 480, 453,
      428, 404, 381, 360, 339, 320, 302, 285, 269, 254, 240, 226,
      214, 202, 190, 180, 170, 160, 151, 143, 135, 127, 120, 113
  ]);
  const PERIOD_NOTE = new Map(Array.from(PERIODS, (p, i) => [p, i + 1]));
  const NOTE_NAMES = ['C-', 'C#', 'D-', 'D#', 'E-', 'F-', 'F#', 'G-', 'G#', 'A-', 'A#', 'B-'];
  const TAG_CHANNELS = Object.freeze({ 'M.K.': 4, 'M!K!': 4, FLT4: 4, '4CHN': 4, '6CHN': 6, '8CHN': 8, FLT8: 8 });

  class ModError extends Error {
      constructor(code, detail) {
          super('mod ' + code + (detail ? ': ' + detail : ''));
          this.name = 'ModError';
          this.code = code;
          this.detail = detail || '';
      }
  }
  function fail(code, detail) { throw new ModError(code, detail); }

  const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
  const isEven = (v, hi) => isInt(v, 0, hi) && (v & 1) === 0;
  const u16 = (b, o) => (b[o] << 8) | b[o + 1];
  const put16 = (b, o, v) => { b[o] = (v >> 8) & 255; b[o + 1] = v & 255; };
  const tagAt = (b, o) => String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);

  function toBytes(data) {
      if (data instanceof Uint8Array) return data;
      if (data instanceof ArrayBuffer) return new Uint8Array(data);
      if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
      return fail('bad_value', 'bytes');
  }
  function readName(b, off, len) {
      let s = '';
      for (let i = 0; i < len; i++) { const c = b[off + i]; if (!c) break; s += String.fromCharCode(c); }
      return s;
  }
  function writeName(b, off, text, len) {
      const s = String(text || '');
      for (let i = 0; i < Math.min(s.length, len); i++) { const c = s.charCodeAt(i); b[off + i] = c < 256 ? c : 63; }
  }
  function emptySample() { return { name: '', pcm: new Int8Array(0), volume: 0, finetune: 0, loopStart: 0, loopLength: 2 }; }

  // ---- parse --------------------------------------------------------------------------------

  function looksLikeSt15(b) {
      if (b.length < 600 || b[470] < 1 || b[470] > 128) return false;
      for (let i = 0; i < 20; i++) if (b[i] && b[i] < 32) return false;
      for (let s = 0; s < 15; s++) {
          const h = 20 + s * 30;
          if (b[h + 25] > 64) return false;
          for (let i = 0; i < 22; i++) if (b[h + i] && b[h + i] < 32) return false;
      }
      return true;
  }

  function detect(b) {
      if (b.length >= 1084) {
          const tag = tagAt(b, 1080);
          if (TAG_CHANNELS[tag]) return { channels: TAG_CHANNELS[tag], samples: 31, header: 1084, flt8: tag === 'FLT8' };
          const m = /^(\d)CHN$/.exec(tag) || /^(\d\d)C[HN]$/.exec(tag);
          if (m) fail(Number(m[1]) > 8 ? 'too_many_channels' : 'unsupported_format', tag);
      }
      if (looksLikeSt15(b)) return { channels: 4, samples: 15, header: 600, flt8: false };
      return fail('unsupported_format');
  }

  function parse(input) {
      const b = toBytes(input);
      if (b.length > LIMITS.fileBytes) fail('file_too_large', String(b.length));
      if (b.length < 600) fail('unsupported_format');
      const f = detect(b);
      const ns = f.samples;
      const oo = 20 + ns * 30;
      const length = Math.min(128, Math.max(1, b[oo]));
      const restart = b[oo + 1];
      const orders = b.slice(oo + 2, oo + 130);
      if (f.flt8) for (let i = 0; i < 128; i++) orders[i] >>= 1;
      let top = 0;
      for (let i = 0; i < 128; i++) if (orders[i] > top) top = orders[i];
      const count = top + 1;
      if (count > (ns === 15 ? LIMITS.patternsMK : LIMITS.patterns)) fail('too_many_patterns', String(count));
      const fch = f.flt8 ? 4 : f.channels;
      const filePatterns = f.flt8 ? count * 2 : count;
      const patBytes = 64 * fch * 4;
      let off = f.header;
      if (b.length < off + filePatterns * patBytes) fail('truncated', 'patterns');
      const patterns = [];
      for (let p = 0; p < count; p++) patterns.push(new Uint32Array(64 * f.channels));
      for (let fp = 0; fp < filePatterns; fp++) {
          const pat = patterns[f.flt8 ? fp >> 1 : fp];
          const chOff = f.flt8 && (fp & 1) ? 4 : 0;
          for (let r = 0; r < 64; r++) {
              for (let c = 0; c < fch; c++) {
                  const o = off + (r * fch + c) * 4;
                  pat[r * f.channels + c + chOff] = ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
              }
          }
          off += patBytes;
      }
      const samples = [];
      for (let s = 0; s < 31; s++) {
          if (s >= ns) { samples.push(emptySample()); continue; }
          const h = 20 + s * 30;
          const len = u16(b, h + 22) * 2;
          const nib = b[h + 24] & 15;
          const pcm = new Int8Array(len);
          const avail = Math.max(0, Math.min(len, b.length - off));
          if (avail > 0) pcm.set(new Int8Array(b.buffer, b.byteOffset + off, avail));
          off += len;
          samples.push({
              name: readName(b, h, 22), pcm, volume: Math.min(64, b[h + 25]), finetune: nib >= 8 ? nib - 16 : nib,
              loopStart: u16(b, h + 26) * 2, loopLength: u16(b, h + 28) * 2
          });
      }
      return { name: readName(b, 0, 20), channels: f.channels, st15: ns === 15, samples, orders, length, restart, patterns };
  }

  // ---- validate and serialize -------------------------------------------------------------

  function validateSample(s, slot, st15) {
      const where = 'sample ' + slot;
      if (!s || typeof s.name !== 'string' || s.name.length > LIMITS.sampleNameChars) fail('bad_value', where + ' name');
      if (!(s.pcm instanceof Int8Array)) fail('bad_value', where + ' pcm');
      if (s.pcm.length > LIMITS.sampleBytes) fail('sample_too_long', where);
      if (s.pcm.length & 1) fail('bad_value', where + ' odd length');
      if (!isInt(s.volume, 0, 64) || !isInt(s.finetune, -8, 7)) fail('bad_value', where + ' volume or finetune');
      if (!isEven(s.loopStart, LIMITS.sampleBytes) || !isEven(s.loopLength, LIMITS.sampleBytes)) fail('bad_value', where + ' loop');
      if (st15 && slot > 15 && (s.pcm.length || s.name)) fail('bad_value', where + ' beyond 15 samples');
  }

  function validate(song) {
      if (!song || typeof song !== 'object') fail('bad_value', 'song');
      if (typeof song.name !== 'string' || song.name.length > LIMITS.nameChars) fail('bad_value', 'name');
      if (song.channels !== 4 && song.channels !== 6 && song.channels !== 8) fail('too_many_channels', String(song.channels));
      if (typeof song.st15 !== 'boolean' || (song.st15 && song.channels !== 4)) fail('bad_value', 'st15');
      if (!Array.isArray(song.samples) || song.samples.length !== LIMITS.samples) fail('bad_value', 'samples');
      song.samples.forEach((s, i) => validateSample(s, i + 1, song.st15));
      if (!(song.orders instanceof Uint8Array) || song.orders.length !== LIMITS.orders) fail('bad_value', 'orders');
      if (!isInt(song.length, 1, 128)) fail('bad_value', 'length');
      if (!isInt(song.restart, 0, 255)) fail('bad_value', 'restart');
      if (!Array.isArray(song.patterns) || song.patterns.length < 1) fail('bad_value', 'patterns');
      if (song.patterns.length > (song.st15 ? LIMITS.patternsMK : LIMITS.patterns)) fail('too_many_patterns', String(song.patterns.length));
      const cells = 64 * song.channels;
      for (const p of song.patterns) if (!(p instanceof Uint32Array) || p.length !== cells) fail('bad_value', 'pattern size');
      let top = 0;
      for (let i = 0; i < 128; i++) {
          if (song.orders[i] >= song.patterns.length) fail('order_pattern_missing', String(i));
          if (song.orders[i] > top) top = song.orders[i];
      }
      if (top < song.patterns.length - 1 && song.length === 128) fail('unreferenced_pattern', String(song.patterns.length - 1));
      return song;
  }

  function signature(song) {
      if (song.st15) return '';
      if (song.channels === 6) return '6CHN';
      if (song.channels === 8) return '8CHN';
      return song.patterns.length > LIMITS.patternsMK ? 'M!K!' : 'M.K.';
  }

  // Orders as written: a pattern beyond max(orders) survives through orders[127] (length < 128).
  function writtenOrders(song) {
      const out = Uint8Array.from(song.orders);
      let top = 0;
      for (let i = 0; i < 128; i++) if (out[i] > top) top = out[i];
      if (top < song.patterns.length - 1) out[127] = song.patterns.length - 1;
      return out;
  }

  function serialize(song) {
      validate(song);
      const ns = song.st15 ? 15 : 31;
      const header = song.st15 ? 600 : 1084;
      let pcmBytes = 0;
      for (let s = 0; s < ns; s++) pcmBytes += song.samples[s].pcm.length;
      const total = header + song.patterns.length * 64 * song.channels * 4 + pcmBytes;
      if (total > LIMITS.fileBytes) fail('file_too_large', String(total));
      const b = new Uint8Array(total);
      writeName(b, 0, song.name, 20);
      for (let s = 0; s < ns; s++) {
          const smp = song.samples[s], h = 20 + s * 30;
          writeName(b, h, smp.name, 22);
          put16(b, h + 22, smp.pcm.length >> 1);
          b[h + 24] = smp.finetune & 15;
          b[h + 25] = smp.volume;
          put16(b, h + 26, smp.loopStart >> 1);
          put16(b, h + 28, smp.loopLength >> 1);
      }
      const oo = 20 + ns * 30;
      b[oo] = song.length;
      b[oo + 1] = song.restart;
      b.set(writtenOrders(song), oo + 2);
      if (!song.st15) writeName(b, 1080, signature(song), 4);
      let off = header;
      for (const pat of song.patterns) {
          for (let i = 0; i < pat.length; i++, off += 4) {
              const w = pat[i];
              b[off] = w >>> 24; b[off + 1] = (w >>> 16) & 255; b[off + 2] = (w >>> 8) & 255; b[off + 3] = w & 255;
          }
      }
      for (let s = 0; s < ns; s++) {
          const pcm = song.samples[s].pcm;
          b.set(new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.length), off);
          off += pcm.length;
      }
      return b;
  }

  function emptySong(opts) {
      const channels = (opts && opts.channels) || 4;
      if (channels !== 4 && channels !== 6 && channels !== 8) fail('too_many_channels', String(channels));
      const samples = [];
      for (let i = 0; i < 31; i++) samples.push(emptySample());
      return {
          name: '', channels, st15: false, samples, orders: new Uint8Array(128), length: 1,
          restart: channels === 4 ? 0x7f : 0, patterns: [new Uint32Array(64 * channels)]
      };
  }

  // ---- cells, notes, tempo ----------------------------------------------------------------

  function encodeCell(cell) {
      const c = cell || {};
      const note = c.note | 0;
      const period = note > 0 && note <= 36 ? PERIODS[note - 1] : note === -1 ? (c.period | 0) & 0xfff : 0;
      const sample = (c.sample | 0) & 255;
      return (((sample & 0xf0) | ((period >> 8) & 0x0f)) * 0x1000000 + (period & 0xff) * 0x10000
          + (((sample & 0x0f) << 4) | ((c.effect | 0) & 0x0f)) * 0x100 + ((c.param | 0) & 0xff)) >>> 0;
  }

  function decodeCell(word) {
      const w = word >>> 0;
      const b0 = w >>> 24, b1 = (w >>> 16) & 255, b2 = (w >>> 8) & 255;
      const period = ((b0 & 0x0f) << 8) | b1;
      return {
          note: period === 0 ? 0 : (PERIOD_NOTE.get(period) || -1), period,
          sample: (b0 & 0xf0) | (b2 >> 4), effect: b2 & 0x0f, param: w & 255
      };
  }

  function noteName(note) {
      if (note === 0) return '---';
      if (!isInt(note, 1, 36)) return '???';
      return NOTE_NAMES[(note - 1) % 12] + (1 + Math.floor((note - 1) / 12));
  }

  const fxOf = (w) => (w >>> 8) & 15;
  const withFx = (w, x) => ((w & 0xfffff000) | 0xf00 | (x & 255)) >>> 0;

  function initialTempo(song) {
      let speed = 6, bpm = 125;
      const pat = song.patterns[song.orders[0]];
      if (!pat) return { speed, bpm };
      for (let c = 0; c < song.channels; c++) {
          const w = pat[c];
          if (fxOf(w) !== 15) continue;
          const x = w & 255;
          if (x >= 1 && x <= 31) speed = x;
          else if (x >= 32) bpm = x;
      }
      return { speed, bpm };
  }

  // Pure: returns the row-0 cells of pattern orders[0] that realise speed/bpm; the song is unchanged.
  function setInitialTempo(song, speed, bpm) {
      if (!isInt(speed, 1, 31) || !isInt(bpm, 32, 255)) fail('bad_value', 'tempo');
      const p = song.orders[0];
      const pat = song.patterns[p];
      if (!pat) fail('order_pattern_missing', '0');
      const words = Array.from(pat.subarray(0, song.channels));
      let speedDone = false, bpmDone = false;
      for (let c = 0; c < words.length; c++) {
          if (fxOf(words[c]) !== 15) continue;
          const x = words[c] & 255;
          if (x >= 1 && x <= 31) { words[c] = withFx(words[c], speed); speedDone = true; }
          else if (x >= 32) { words[c] = withFx(words[c], bpm); bpmDone = true; }
      }
      const need = [];
      if (!speedDone && speed !== 6) need.push(speed);
      if (!bpmDone && bpm !== 125) need.push(bpm);
      for (const x of need) {
          const c = words.findIndex((w) => fxOf(w) === 0 && (w & 255) === 0);
          if (c < 0) fail('no_free_effect');
          words[c] = withFx(words[c], x);
      }
      const out = [];
      for (let c = 0; c < words.length; c++) if (words[c] !== pat[c]) out.push({ pattern: p, row: 0, channel: c, word: words[c] });
      return out;
  }

  // Shallow copy that plays only pattern p (patterns and samples are shared, never mutate them).
  function patternSong(song, p) {
      if (!isInt(p, 0, song.patterns.length - 1)) fail('bad_value', 'pattern');
      const t = initialTempo(song);
      const orders = new Uint8Array(128);
      orders[0] = p;
      return { song: Object.assign({}, song, { orders, length: 1, restart: 0 }), speed: t.speed, bpm: t.bpm };
  }

  // ---- editor -------------------------------------------------------------------------------
  // Each apply(op) is one undo step and returns the syncs the host mirrors into the engine.
  // Ops validate before they mutate; a failing batch is rolled back. The internal ops
  // _tempoCells, _insertPattern and _layout only appear as undo inverses.

  const reloadSync = () => ({ type: 'reload' });

  function coalesce(syncs) {
      if (syncs.some((s) => s.type === 'reload')) return [reloadSync()];
      const out = [];
      for (const s of syncs) {
          const prev = out[out.length - 1];
          if (s.type === 'cells' && prev && prev.type === 'cells') {
              const list = new Uint32Array(prev.list.length + s.list.length);
              list.set(prev.list);
              list.set(s.list, prev.list.length);
              out[out.length - 1] = { type: 'cells', list };
          } else {
              out.push(s);
          }
      }
      return out;
  }

  function createEditor(initial, opts) {
      let song = validate(initial);
      const limit = Math.max(1, (opts && opts.historyLimit) || 200);
      let undoStack = [], redoStack = [], counter = 0, current = 0, saved = 0;

      const patternLimit = () => (song.st15 ? LIMITS.patternsMK : LIMITS.patterns);
      const checkPattern = (p) => { if (!isInt(p, 0, song.patterns.length - 1)) fail('bad_value', 'pattern'); };
      const checkSlot = (slot) => { if (!isInt(slot, 1, song.st15 ? 15 : 31)) fail('bad_value', 'slot'); };
      const sampleSync = (slot, s) => ({ type: 'sample', slot, pcm: s.pcm, loopStart: s.loopStart, loopLength: s.loopLength, volume: s.volume, finetune: s.finetune, name: s.name });

      function opCells(cells) {
          if (!Array.isArray(cells)) fail('bad_value', 'cells');
          for (const c of cells) {
              if (!c) fail('bad_value', 'cell');
              checkPattern(c.pattern);
              if (!isInt(c.row, 0, 63) || !isInt(c.channel, 0, song.channels - 1) || !isInt(c.word, 0, 0xffffffff)) fail('bad_value', 'cell');
          }
          const old = cells.map((c) => ({ pattern: c.pattern, row: c.row, channel: c.channel, word: song.patterns[c.pattern][c.row * song.channels + c.channel] }));
          const list = new Uint32Array(cells.length * 4);
          cells.forEach((c, i) => {
              const w = c.word >>> 0;
              song.patterns[c.pattern][c.row * song.channels + c.channel] = w;
              list[i * 4] = c.pattern; list[i * 4 + 1] = c.row; list[i * 4 + 2] = c.channel; list[i * 4 + 3] = w;
          });
          return { syncs: cells.length ? [{ type: 'cells', list }] : [], inverse: { type: 'cells', cells: old.reverse() } };
      }

      function opShift(op, dir) {
          checkPattern(op.pattern);
          if (!isInt(op.row, 0, 63)) fail('bad_value', 'row');
          if (op.channel != null && !isInt(op.channel, 0, song.channels - 1)) fail('bad_value', 'channel');
          const ch = song.channels, pat = song.patterns[op.pattern], cells = [];
          const chans = op.channel == null ? Array.from({ length: ch }, (_, i) => i) : [op.channel];
          for (const c of chans) {
              for (let r = op.row; r < 64; r++) {
                  let w;
                  if (dir > 0) w = r === op.row ? 0 : pat[(r - 1) * ch + c];
                  else w = r === 63 ? 0 : pat[(r + 1) * ch + c];
                  if (w !== pat[r * ch + c]) cells.push({ pattern: op.pattern, row: r, channel: c, word: w });
              }
          }
          return opCells(cells);
      }

      function opOrders(op) {
          const t = op.orders;
          if (!(t instanceof Uint8Array) || t.length !== 128) fail('bad_value', 'orders');
          if (!isInt(op.length, 1, 128) || !isInt(op.restart, 0, 255)) fail('bad_value', 'length or restart');
          let top = 0;
          for (let i = 0; i < 128; i++) {
              if (t[i] >= song.patterns.length) fail('order_pattern_missing', String(i));
              if (t[i] > top) top = t[i];
          }
          if (op.length === 128 && top < song.patterns.length - 1) fail('unreferenced_pattern');
          const inverse = { type: 'orders', orders: Uint8Array.from(song.orders), length: song.length, restart: song.restart };
          song.orders = Uint8Array.from(t);
          song.length = op.length;
          song.restart = op.restart;
          return { syncs: [{ type: 'orders', table: Uint8Array.from(t), length: op.length, restart: op.restart }], inverse };
      }

      function opAppend(words) {
          if (song.patterns.length >= patternLimit()) fail('too_many_patterns');
          if (song.length === 128) fail('unreferenced_pattern');
          song.patterns.push(words);
          return { syncs: [reloadSync()], inverse: { type: 'removePattern', pattern: song.patterns.length - 1 } };
      }

      function opRemove(p) {
          checkPattern(p);
          if (song.patterns.length < 2) fail('bad_value', 'last pattern');
          for (let i = 0; i < song.length; i++) if (song.orders[i] === p) fail('pattern_in_use', String(i));
          const inverse = { type: '_insertPattern', pattern: p, words: song.patterns[p], orders: Uint8Array.from(song.orders) };
          song.patterns.splice(p, 1);
          for (let i = 0; i < 128; i++) {
              if (song.orders[i] > p) song.orders[i]--;
              else if (song.orders[i] === p) song.orders[i] = 0;
          }
          return { syncs: [reloadSync()], inverse };
      }

      function opInsert(op) {
          song.patterns.splice(op.pattern, 0, op.words);
          song.orders = Uint8Array.from(op.orders);
          return { syncs: [reloadSync()], inverse: { type: 'removePattern', pattern: op.pattern } };
      }

      function opChannels(n) {
          if (n !== 4 && n !== 6 && n !== 8) fail('too_many_channels', String(n));
          if (n === song.channels) return { syncs: [], inverse: { type: 'channels', channels: n } };
          const inverse = { type: '_layout', channels: song.channels, st15: song.st15, patterns: song.patterns };
          const old = song.channels, keep = Math.min(old, n);
          song.patterns = song.patterns.map((pat) => {
              const out = new Uint32Array(64 * n);
              for (let r = 0; r < 64; r++) for (let c = 0; c < keep; c++) out[r * n + c] = pat[r * old + c];
              return out;
          });
          song.channels = n;
          if (n !== 4) song.st15 = false;
          return { syncs: [reloadSync()], inverse };
      }

      function opLayout(op) {
          const inverse = { type: '_layout', channels: song.channels, st15: song.st15, patterns: song.patterns };
          song.channels = op.channels;
          song.st15 = op.st15;
          song.patterns = op.patterns;
          return { syncs: [reloadSync()], inverse };
      }

      function opName(name) {
          if (typeof name !== 'string' || name.length > LIMITS.nameChars) fail('bad_value', 'name');
          const inverse = { type: 'name', name: song.name };
          song.name = name;
          return { syncs: [], inverse };
      }

      function opSample(op) {
          checkSlot(op.slot);
          const next = {
              name: op.name == null ? '' : op.name, pcm: op.pcm instanceof Int8Array ? new Int8Array(op.pcm) : op.pcm,
              volume: op.volume, finetune: op.finetune, loopStart: op.loopStart, loopLength: op.loopLength
          };
          validateSample(next, op.slot, song.st15);
          const prev = song.samples[op.slot - 1];
          song.samples[op.slot - 1] = next;
          return { syncs: [sampleSync(op.slot, next)], inverse: Object.assign({ type: 'sample', slot: op.slot }, prev) };
      }

      function opSampleProps(op) {
          checkSlot(op.slot);
          const prev = song.samples[op.slot - 1];
          const keys = ['name', 'volume', 'finetune', 'loopStart', 'loopLength'].filter((k) => op[k] !== undefined);
          const next = Object.assign({}, prev);
          for (const k of keys) next[k] = op[k];
          validateSample(next, op.slot, song.st15);
          const inverse = { type: 'sampleProps', slot: op.slot };
          for (const k of keys) inverse[k] = prev[k];
          song.samples[op.slot - 1] = next;
          const audible = keys.some((k) => k !== 'name');
          return {
              syncs: audible ? [{ type: 'sampleProps', slot: op.slot, loopStart: next.loopStart, loopLength: next.loopLength, volume: next.volume, finetune: next.finetune }] : [],
              inverse
          };
      }

      function opTempoCells(cells, speed, bpm) {
          if (!isInt(speed, 1, 31) || !isInt(bpm, 32, 255)) fail('bad_value', 'tempo');
          const before = initialTempo(song);
          const r = opCells(cells);
          return { syncs: r.syncs.concat([{ type: 'tempo', speed, bpm }]), inverse: { type: '_tempoCells', cells: r.inverse.cells, speed: before.speed, bpm: before.bpm } };
      }

      function opBatch(ops) {
          if (!Array.isArray(ops)) fail('bad_value', 'batch');
          const done = [];
          let syncs = [];
          try {
              for (const o of ops) {
                  const r = run(o);
                  done.push(r.inverse);
                  syncs = syncs.concat(r.syncs);
              }
          } catch (err) {
              for (let i = done.length - 1; i >= 0; i--) run(done[i]);
              throw err;
          }
          return { syncs: coalesce(syncs), inverse: { type: 'batch', ops: done.reverse() } };
      }

      function run(op) {
          if (!op || typeof op.type !== 'string') fail('bad_value', 'op');
          switch (op.type) {
              case 'cells': return opCells(op.cells);
              case 'insertRow': return opShift(op, 1);
              case 'deleteRow': return opShift(op, -1);
              case 'orders': return opOrders(op);
              case 'addPattern': return opAppend(new Uint32Array(64 * song.channels));
              case 'clonePattern': checkPattern(op.pattern); return opAppend(Uint32Array.from(song.patterns[op.pattern]));
              case 'removePattern': return opRemove(op.pattern);
              case 'channels': return opChannels(op.channels);
              case 'name': return opName(op.name);
              case 'sample': return opSample(op);
              case 'sampleProps': return opSampleProps(op);
              case 'tempo': return opTempoCells(setInitialTempo(song, op.speed, op.bpm), op.speed, op.bpm);
              case 'batch': return opBatch(op.ops);
              case '_tempoCells': return opTempoCells(op.cells, op.speed, op.bpm);
              case '_insertPattern': return opInsert(op);
              case '_layout': return opLayout(op);
              default: return fail('bad_value', 'op ' + op.type);
          }
      }

      // Keeps the engine's default speed/BPM equal to initialTempo(song) after any op.
      function step(op) {
          const t0 = initialTempo(song);
          const r = run(op);
          const syncs = coalesce(r.syncs);
          if (!(syncs.length === 1 && syncs[0].type === 'reload')) {
              const t1 = initialTempo(song);
              if ((t0.speed !== t1.speed || t0.bpm !== t1.bpm) && !syncs.some((s) => s.type === 'tempo')) syncs.push({ type: 'tempo', speed: t1.speed, bpm: t1.bpm });
          }
          return { syncs, inverse: r.inverse };
      }

      return {
          get song() { return song; },
          apply(op) {
              const r = step(op);
              undoStack.push({ inverse: r.inverse, prev: current });
              if (undoStack.length > limit) undoStack.shift();
              redoStack = [];
              current = ++counter;
              return r.syncs;
          },
          undo() {
              const e = undoStack.pop();
              if (!e) return null;
              const r = step(e.inverse);
              redoStack.push({ inverse: r.inverse, next: current });
              current = e.prev;
              return r.syncs;
          },
          redo() {
              const e = redoStack.pop();
              if (!e) return null;
              const r = step(e.inverse);
              undoStack.push({ inverse: r.inverse, prev: current });
              current = e.next;
              return r.syncs;
          },
          canUndo() { return undoStack.length > 0; },
          canRedo() { return redoStack.length > 0; },
          get modified() { return current !== saved; },
          markSaved() { saved = current; },
          replace(next) {
              song = validate(next);
              undoStack = [];
              redoStack = [];
              current = ++counter;
              saved = current;
              return [reloadSync()];
          }
      };
  }


  return { LIMITS, PERIODS, ModError, parse, serialize, validate, signature, emptySong, encodeCell, decodeCell, noteName, initialTempo, setInitialTempo, patternSong, createEditor };
});
