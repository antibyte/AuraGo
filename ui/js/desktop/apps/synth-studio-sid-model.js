// SPDX-License-Identifier: MIT
// Synth Studio SID: GoatTracker 2.77 song model (plan 0 contract e). Pure data, Node-testable UMD.
// parse() ports gsong.c loadsong() (lines 177-846): GTS3/4/5 at 189-246, GTS2 at 249-328, GTS! at 330-806,
// post-load fixes at 809-845. serialize() follows savesong() (22-125) and countpatternlengths() (1320-1351).
// Table edits follow gtable.c (deletetable 543-623, inserttable 625-758, gettablelen 760-769,
// gettablepartlen 771-787, makespeedtable 857-913, deleteinstrtable 915-940). Plans 2a only: no engine here.
(function (root, factory) {
  const api = factory(root);
  if (typeof module === 'object' && module && module.exports) module.exports = api;
  else root.SynthStudioSidModel = api;
})(typeof globalThis !== 'undefined' ? globalThis : window, function (root) {
  'use strict';

  const LIMITS = Object.freeze({ voices: 3, subtunes: 32, orderEntries: 254, patterns: 208, rows: 128, defaultRows: 64, instruments: 63,
      tables: 4, tableLength: 255, nameBytes: 32, nameChars: 31, instrumentNameBytes: 16, instrumentNameChars: 15, notes: 96, fileBytes: 1048576 });
  const NOTE = Object.freeze({ FIRST: 0x60, LAST: 0xBC, REST: 0xBD, KEYOFF: 0xBE, KEYON: 0xBF, END: 0xFF });
  const ORDER = Object.freeze({ REPEAT: 0xD0, TRANSDOWN: 0xE0, TRANSUP: 0xF0, LOOP: 0xFF });
  const TABLE = Object.freeze({ WAVE: 0, PULSE: 1, FILTER: 2, SPEED: 3 });
  const CMD = Object.freeze(['none', 'portaUp', 'portaDown', 'tonePorta', 'vibrato', 'setAD', 'setSR', 'setWave', 'setWavePtr',
      'setPulsePtr', 'setFilterPtr', 'setFilterCtrl', 'setFilterCutoff', 'setMasterVol', 'funkTempo', 'setTempo']);
  const PLAYER_OPTIONS = Object.freeze({ BUFFERED: 8, SOUNDEFFECTS: 16, VOLUME: 32, AUTHORINFO: 64, ZPGHOSTREGS: 128, NOOPTIMIZATION: 256, FULLBUFFERED: 512 });
  const DEFAULT_SETTINGS = Object.freeze({ multiplier: 1, adparam: 0x0F00, clock: 1, model: 1, fineVibrato: 1, optimizePulse: 1, optimizeRealtime: 1,
      curve6581: 500, range6581: 500, curve8580: 500, playerAddr: 0x1000, zeroPage: 0xFC, playerOptions: 0 });
  const MST = { NOFINEVIB: 0, FINEVIB: 1, FUNKTEMPO: 2, PORTAMENTO: 3 }; // gtable.h
  const C = { PORTAUP: 1, PORTADOWN: 2, TONEPORTA: 3, VIBRATO: 4, SETWAVEPTR: 8, SETFILTERPTR: 10, SETMASTERVOL: 13, FUNKTEMPO: 14, SETTEMPO: 15 };
  const MEM_ROWS = LIMITS.rows + 1; // GoatTracker pattern memory: MAX_PATTROWS*4+4 bytes

  class SidModelError extends Error {
      constructor(code, detail) { super('sid model: ' + code + (detail ? ' (' + detail + ')' : '')); this.name = 'SidModelError'; this.code = code; this.detail = detail || ''; }
  }
  const fail = (code, detail) => { throw new SidModelError(code, detail); };

  // ---- song shape -----------------------------------------------------------------------------

  const blankInstrument = (slot, multiplier) => ({ ad: 0, sr: 0, wave: 0, pulse: 0, filter: 0, speed: 0, vibDelay: 0,
      gateTimer: slot ? (multiplier ? (2 * multiplier) & 255 : 1) : 0, firstWave: slot ? 9 : 0, name: '' });
  function defaultPattern(rows) { const p = new Uint8Array((rows || LIMITS.defaultRows) * 4); for (let i = 0; i < p.length; i += 4) p[i] = NOTE.REST; return p; }

  function emptySong(multiplier) {
      const m = multiplier === undefined ? 1 : multiplier;
      const subtunes = [];
      for (let s = 0; s < LIMITS.subtunes; s++) {
          const voices = [];
          for (let v = 0; v < 3; v++) voices.push({ list: s === 0 ? Uint8Array.of(v) : new Uint8Array(0), restart: 0 });
          subtunes.push(voices);
      }
      const instruments = [];
      for (let i = 0; i <= LIMITS.instruments; i++) instruments.push(blankInstrument(i, m));
      const tables = [];
      for (let t = 0; t < 4; t++) tables.push({ left: new Uint8Array(255), right: new Uint8Array(255) });
      const patterns = [];
      for (let p = 0; p < LIMITS.patterns; p++) patterns.push(defaultPattern());
      return { name: '', author: '', copyright: '', subtunes, instruments, tables, patterns };
  }

  const latin1 = (bytes) => { let s = ''; for (const b of bytes) { if (!b) break; s += String.fromCharCode(b); } return s; };
  function putLatin1(out, off, text, size) {
      const s = String(text || '');
      for (let i = 0; i < size; i++) { const c = i < s.length ? s.charCodeAt(i) : 0; out[off + i] = c > 255 ? 0x3F : c; }
  }
  const clampName = (s, n) => String(s == null ? '' : s).slice(0, n);

  // ---- loadsong() port --------------------------------------------------------------------------

  function reader(bytes) {
      let pos = 4;
      return {
          u8() { if (pos >= bytes.length) fail('truncated', 'at ' + pos); return bytes[pos++]; },
          take(n) { if (pos + n > bytes.length) fail('truncated', 'at ' + pos); const b = bytes.subarray(pos, pos + n); pos += n; return b; },
          get pos() { return pos; }
      };
  }

  // GoatTracker memory images: order lists of 256 bytes, patterns of 129 rows (clearpattern, gsong.c 1443-1450).
  function memory(multiplier) {
      const orders = [];
      for (let s = 0; s < LIMITS.subtunes; s++) {
          const v3 = [];
          for (let c = 0; c < 3; c++) { const a = new Uint8Array(256); if (s === 0) { a[0] = c; a[1] = 0xFF; } else a[0] = 0xFF; v3.push(a); }
          orders.push(v3);
      }
      const pats = [];
      for (let p = 0; p < LIMITS.patterns; p++) {
          const a = new Uint8Array(MEM_ROWS * 4);
          for (let r = 0; r < MEM_ROWS; r++) a[r * 4] = r < LIMITS.defaultRows ? NOTE.REST : NOTE.END;
          pats.push(a);
      }
      const instr = [];
      for (let i = 0; i <= LIMITS.instruments; i++) instr.push(Object.assign(blankInstrument(i, multiplier), { nameBytes: new Uint8Array(16) }));
      const lt = [], rt = [];
      for (let t = 0; t < 4; t++) { lt.push(new Uint8Array(255)); rt.push(new Uint8Array(255)); }
      return { orders, pats, instr, lt, rt, names: [new Uint8Array(32), new Uint8Array(32), new Uint8Array(32)] };
  }

  function readOrders(r, mem) {
      const amount = r.u8();
      if (amount > LIMITS.subtunes) fail('too_many_subtunes', String(amount));
      for (let d = 0; d < amount; d++) for (let c = 0; c < 3; c++) { const n = r.u8() + 1; mem.orders[d][c].set(r.take(n)); }
  }

  // makespeedtable(data, mode, makenew=0), gtable.c 857-913: reuse a matching row, else the first empty one.
  function makeSpeed(mem, data, mode) {
      if (!data) return -1;
      let l = 0, rr = 0;
      if (mode === MST.NOFINEVIB) { l = (data & 0xF0) >> 4; rr = (data & 0x0F) << 4; }
      else if (mode === MST.FINEVIB) { l = (data & 0x70) >> 4; rr = (((data & 0x0F) << 4) | ((data & 0x80) >> 4)) & 255; }
      else if (mode === MST.FUNKTEMPO) { l = (data & 0xF0) >> 4; rr = data & 0x0F; }
      else { l = (data << 2) >> 8; rr = (data << 2) & 0xFF; }
      const L = mem.lt[3], R = mem.rt[3];
      for (let c = 0; c < 255; c++) if (L[c] === l && R[c] === rr) return c;
      for (let c = 0; c < 255; c++) if (!L[c] && !R[c]) { L[c] = l; R[c] = rr; return c; }
      return -1;
  }

  function readInstrument(r, ins, gts2, mem) {
      ins.ad = r.u8(); ins.sr = r.u8(); ins.wave = r.u8(); ins.pulse = r.u8(); ins.filter = r.u8();
      if (gts2) { ins.vibDelay = r.u8(); ins.speed = (makeSpeed(mem, r.u8(), MST.FINEVIB) + 1) & 255; }
      else { ins.speed = r.u8(); ins.vibDelay = r.u8(); }
      ins.gateTimer = r.u8(); ins.firstWave = r.u8(); ins.nameBytes = Uint8Array.from(r.take(16));
  }

  function readV2(r, mem, ident) {
      const gts2 = ident === 'GTS2';
      readOrders(r, mem);
      const amount = r.u8();
      if (amount > LIMITS.instruments) fail('bad_value', 'instruments ' + amount);
      for (let c = 1; c <= amount; c++) readInstrument(r, mem.instr[c], gts2, mem);
      for (let t = 0; t < (gts2 ? 3 : 4); t++) { const n = r.u8(); mem.lt[t].set(r.take(n)); mem.rt[t].set(r.take(n)); }
      const pats = r.u8();
      if (pats > LIMITS.patterns) fail('too_many_patterns', String(pats));
      for (let c = 0; c < pats; c++) {
          const rows = r.u8();
          if (rows > MEM_ROWS) fail('pattern_too_long', 'pattern ' + c);
          const p = mem.pats[c];
          p.set(r.take(rows * 4));
          if (!gts2) continue;
          for (let d = 0; d < rows; d++) {
              const cmd = p[d * 4 + 2];
              if (cmd === C.FUNKTEMPO) p[d * 4 + 3] = (makeSpeed(mem, p[d * 4 + 3], MST.FUNKTEMPO) + 1) & 255;
              else if (cmd >= C.PORTAUP && cmd <= C.TONEPORTA) p[d * 4 + 3] = (makeSpeed(mem, p[d * 4 + 3], MST.PORTAMENTO) + 1) & 255;
              else if (cmd === C.VIBRATO) p[d * 4 + 3] = (makeSpeed(mem, p[d * 4 + 3], MST.FINEVIB) + 1) & 255;
          }
      }
  }

  // GTS! pulse conversion (gsong.c 434-538); writes into PTBL from fp, returns the new fp.
  function convertPulse(mem, ins, pulse, add, lo, hi, fp) {
      const L = mem.lt[1], R = mem.rt[1];
      const put = (l, r) => { if (fp >= 255) return false; L[fp] = l & 255; R[fp] = r & 255; fp++; return true; };
      const run = (time, speed) => { while (time) { const t = Math.min(time, 127); if (!put(t, speed)) return false; time -= t; } return true; };
      if (fp >= 255) return fp;
      ins.pulse = fp + 1;
      put(0x80 | (pulse >> 4), pulse << 4);
      if (!add) { put(0xFF, 0); return fp; }
      const start = pulse * 16;
      let cur = pulse * 16, dist = hi * 16 - cur, time;
      if (dist > 0) { time = Math.trunc(dist / add); cur += time * add; if (!run(time, add >> 1)) return fp; }
      const hlpos = fp;
      dist = cur - lo * 16;
      if (dist > 0) { time = Math.trunc(dist / add); cur -= time * add; if (!run(time, -(add >> 1))) return fp; }
      if (start < hi * 16 && start > cur) {
          dist = start - cur;
          if (dist > 0 && !run(Math.trunc(dist / add), add >> 1)) return fp;
          put(0xFF, ins.pulse + 1);
      } else {
          dist = hi * 16 - cur;
          if (dist > 0 && !run(Math.trunc(dist / add), add >> 1)) return fp;
          put(0xFF, hlpos + 1);
      }
      return fp;
  }

  function readV1(r, mem) {
      readOrders(r, mem);
      const WL = mem.lt[0], WR = mem.rt[0], FL = mem.lt[2], FR = mem.rt[2];
      let fw = 0, fp = 0, ff = 0, numfilter = 0;
      const pl = [], pa = [], plo = [], phi = [];
      for (let c = 1; c < 32; c++) {
          const ins = mem.instr[c];
          ins.ad = r.u8(); ins.sr = r.u8(); pl[c] = r.u8(); pa[c] = r.u8(); plo[c] = r.u8(); phi[c] = r.u8();
          ins.filter = r.u8();
          if (ins.filter > numfilter) numfilter = ins.filter;
          if (pl[c] & 1) ins.gateTimer |= 0x80;
          pl[c] &= 0xFE;
          const wavelen = r.u8() >> 1;
          ins.nameBytes = Uint8Array.from(r.take(16));
          ins.wave = (fw + 1) & 255;
          for (let d = 0; d < wavelen; d++) {
              const a = r.u8(), b = r.u8();
              if (fw >= 255) continue;
              WL[fw] = a; WR[fw] = b;
              if (a === 0xFF && b) WR[fw] = (b + ins.wave - 1) & 255;
              if (a >= 0x08 && a <= 0x0F) WL[fw] = a | 0xE0;
              fw++;
          }
          if (wavelen === 2 && fw >= 2 && !WL[fw - 2] && !WR[fw - 2]) { ins.wave = 0; fw -= 2; WL[fw] = WR[fw] = WL[fw + 1] = WR[fw + 1] = 0; }
          if (!pl[c]) continue;
          let dup = 0;
          for (let d = 1; d < c; d++) if (pl[d] === pl[c] && pa[d] === pa[c] && plo[d] === plo[c] && phi[d] === phi[c]) { dup = d; break; }
          if (dup) ins.pulse = mem.instr[dup].pulse;
          else fp = convertPulse(mem, ins, pl[c], pa[c], plo[c], phi[c], fp);
      }
      const amount = r.u8();
      if (amount > LIMITS.patterns) fail('too_many_patterns', String(amount));
      for (let c = 0; c < amount; c++) {
          const n = Math.trunc(r.u8() / 3);
          const p = mem.pats[c];
          for (let d = 0; d < n; d++) {
              let note = r.u8(), cmd = r.u8(), data = r.u8();
              const instr = cmd >> 3;
              cmd &= 7;
              if (note === 0x5E) note = NOTE.KEYOFF;
              else if (note === 0x5F) note = NOTE.REST;
              else if (note !== NOTE.END) { note = (note + NOTE.FIRST) & 255; if (note > NOTE.LAST) note = NOTE.REST; }
              if (cmd === 5) { cmd = C.SETFILTERPTR; if (data > numfilter) numfilter = data; }
              else if (cmd === 7) { if (data < 0xF0) cmd = C.SETTEMPO; else { cmd = C.SETMASTERVOL; data &= 0x0F; } }
              p[d * 4] = note; p[d * 4 + 1] = instr; p[d * 4 + 2] = cmd; p[d * 4 + 3] = data;
          }
      }
      let fi = 1;
      for (const p of mem.pats) for (let d = 0; d < MEM_ROWS && p[d * 4] !== NOTE.END; d++) if (p[d * 4 + 1] >= fi) fi = p[d * 4 + 1] + 1;
      const ft = r.take(256);
      const fmap = new Uint8Array(64), jump = new Int32Array(64).fill(-1);
      for (let c = 0; c < 64; c++) if (ft[c * 4 + 3] > numfilter) numfilter = ft[c * 4 + 3];
      if (numfilter > 63) numfilter = 63;
      for (let c = 1; c <= numfilter; c++) {
          fmap[c] = ff + 1;
          if (!(ft[c * 4] | ft[c * 4 + 1] | ft[c * 4 + 2] | ft[c * 4 + 3])) continue;
          if (ft[c * 4]) {
              FL[ff] = 0x80 + (ft[c * 4 + 1] & 0x70); FR[ff] = ft[c * 4]; ff++;
              if (ft[c * 4 + 2]) { FL[ff] = 0; FR[ff] = ft[c * 4 + 2]; ff++; }
          } else {
              let time = ft[c * 4 + 1];
              while (time) { const t = Math.min(time, 127); FL[ff] = t; FR[ff] = ft[c * 4 + 2]; ff++; time -= t; }
          }
          if (ft[c * 4 + 3] !== c + 1) { jump[c] = ff; FL[ff] = 0xFF; FR[ff] = ft[c * 4 + 3]; ff++; }
      }
      const fm = (x) => (x < 64 ? fmap[x] : 0); // C reads past filtermap[64] here; 0 is the safe value
      for (let c = 1; c <= numfilter; c++) if (jump[c] !== -1) FR[jump[c]] = fm(FR[jump[c]]);
      for (let c = 1; c < 32; c++) mem.instr[c].filter = fm(mem.instr[c].filter);
      const arp = new Map();
      for (const p of mem.pats) {
          let i = 0;
          for (let d = 0; d < MEM_ROWS; d++) {
              const o = d * 4;
              if (p[o + 1]) i = p[o + 1];
              const cmd = p[o + 2];
              if (cmd >= C.PORTAUP && cmd <= C.TONEPORTA) p[o + 3] = (makeSpeed(mem, p[o + 3], MST.PORTAMENTO) + 1) & 255;
              if (cmd === C.VIBRATO) p[o + 3] = (makeSpeed(mem, p[o + 3], MST.NOFINEVIB) + 1) & 255;
              if (cmd === C.SETFILTERPTR) p[o + 3] = fm(p[o + 3]);
              if (cmd === C.SETTEMPO && !p[o + 3]) { p[o + 2] = C.FUNKTEMPO; p[o + 3] = (makeSpeed(mem, (ft[2] << 4) | (ft[3] & 0x0F), MST.FUNKTEMPO) + 1) & 255; }
              if (p[o + 2] !== 0 || !p[o + 3]) continue;
              if (p[o] >= NOTE.FIRST && p[o] <= NOTE.LAST && i) {
                  const param = p[o + 3], key = i * 256 + param;
                  if (!arp.has(key)) {
                      const start = fw + 1;
                      if (mem.instr[i].wave) for (let e = mem.instr[i].wave - 1; e < 255 && WL[e] !== 0xFF; e++) if (fw < 255) WL[fw++] = WL[e];
                      const loop = fw + 1;
                      if (fw < 252) {
                          const hi = (param & 0x80) >> 7;
                          WL[fw] = hi; WR[fw++] = (param & 0x70) >> 4;
                          WL[fw] = hi; WR[fw++] = param & 0x0F;
                          WL[fw] = hi; WR[fw++] = 0;
                          WL[fw] = 0xFF; WR[fw++] = loop & 255;
                          if (fi <= LIMITS.instruments) {
                              arp.set(key, fi + 256);
                              const copy = Object.assign({}, mem.instr[i], { nameBytes: Uint8Array.from(mem.instr[i].nameBytes), wave: start & 255 });
                              const nm = latin1(copy.nameBytes);
                              if (nm.length < 13) { const t = nm + '0' + (param & 0x7F).toString(16).toUpperCase().padStart(2, '0'); copy.nameBytes.fill(0); putLatin1(copy.nameBytes, 0, t, 16); }
                              mem.instr[fi++] = copy;
                          } else arp.set(key, start & 255);
                      }
                  }
                  const m = arp.get(key) || 0;
                  if (m && m < 256) { p[o + 2] = C.SETWAVEPTR; p[o + 3] = m; }
                  else if (m) { p[o + 1] = m - 256; p[o + 3] = 0; }
              }
              if (!p[o + 2]) p[o + 3] = 0;
          }
      }
  }

  function parse(bytes, opts) {
      const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || 0);
      if (b.length > LIMITS.fileBytes) fail('file_too_large', String(b.length));
      const ident = detectSong(b);
      if (!ident) fail('unsupported_format');
      const mult = opts && opts.multiplier !== undefined ? opts.multiplier | 0 : 1;
      const mem = memory(mult);
      const r = reader(b);
      for (let i = 0; i < 3; i++) mem.names[i] = Uint8Array.from(r.take(32));
      if (ident === 'GTS!') readV1(r, mem); else readV2(r, mem, ident);
      const v = ident.charCodeAt(3);
      if (v < 0x34) {
          const L = mem.lt[1], R = mem.rt[1];
          for (let c = 0; c < 255; c++) if (L[c] < 0x80 && R[c]) { let s = (R[c] << 24 >> 24) * 2; s = Math.max(-128, Math.min(127, s)); R[c] = s & 255; }
      }
      if (v < 0x35) for (let c = 1; c <= LIMITS.instruments; c++) {
          const ins = mem.instr[c];
          if (ins.firstWave >= 0x80) { ins.gateTimer |= 0x80; ins.firstWave &= 0x7F; }
          if (!ins.firstWave) ins.gateTimer |= 0x40;
      }
      return fromMemory(mem, mult);
  }

  function fromMemory(mem, mult) {
      const song = emptySong(mult);
      song.name = latin1(mem.names[0]); song.author = latin1(mem.names[1]); song.copyright = latin1(mem.names[2]);
      for (let s = 0; s < LIMITS.subtunes; s++) for (let c = 0; c < 3; c++) {
          const a = mem.orders[s][c];
          let len = 0;
          while (len < LIMITS.orderEntries && a[len] !== ORDER.LOOP) len++;
          let restart = a[len + 1];
          if (!len || restart >= len) restart = 0; // GoatTracker treats restart >= length as "stop"; the model loops (plan 2a note)
          song.subtunes[s][c] = { list: Uint8Array.from(a.subarray(0, len)), restart };
      }
      for (let p = 0; p < LIMITS.patterns; p++) {
          const a = mem.pats[p];
          let rows = 0;
          while (rows < MEM_ROWS && a[rows * 4] !== NOTE.END) rows++;
          if (rows > LIMITS.rows) fail('pattern_too_long', 'pattern ' + p);
          // Deliberately stricter than goat_check.c, which accepts a pattern whose only row is ENDPATT (length 0).
          // GoatTracker's editor never writes such a pattern, and the model's cell ops need at least one row.
          if (!rows) fail('bad_value', 'pattern ' + p + ' has no rows');
          song.patterns[p] = Uint8Array.from(a.subarray(0, rows * 4));
      }
      for (let i = 1; i <= LIMITS.instruments; i++) {
          const m = mem.instr[i];
          song.instruments[i] = { ad: m.ad & 255, sr: m.sr & 255, wave: m.wave & 255, pulse: m.pulse & 255, filter: m.filter & 255, speed: m.speed & 255,
              vibDelay: m.vibDelay & 255, gateTimer: m.gateTimer & 255, firstWave: m.firstWave & 255, name: latin1(m.nameBytes) }; // all 16 bytes, the file limit
      }
      for (let t = 0; t < 4; t++) { song.tables[t].left.set(mem.lt[t]); song.tables[t].right.set(mem.rt[t]); }
      return song;
  }

  // ---- savesong() -------------------------------------------------------------------------------

  const instrUsed = (ins) => !!(ins.ad | ins.sr | ins.wave | ins.pulse | ins.filter | ins.speed | ins.vibDelay);
  function tableLen(t) { for (let c = 254; c >= 0; c--) if (t.left[c] | t.right[c]) return c + 1; return 0; }
  function subtuneCount(song) {
      for (let d = LIMITS.subtunes - 1; d > 0; d--) if (song.subtunes[d].every((v) => v.list.length > 0)) return d + 1;
      return 1;
  }
  function highestPattern(song) {
      let hi = 0;
      song.patterns.forEach((p, c) => {
          for (let o = 0; o < p.length; o += 4) if (p[o] !== NOTE.REST || p[o + 1] || p[o + 2] || p[o + 3]) { hi = c; break; }
      });
      for (const st of song.subtunes) for (const v of st) for (const x of v.list) if (x < ORDER.REPEAT && x > hi) hi = x;
      return hi;
  }
  function instrumentRecord(song, slot) {
      const ins = song.instruments[slot], rec = new Uint8Array(25);
      rec.set([ins.ad, ins.sr, ins.wave, ins.pulse, ins.filter, ins.speed, ins.vibDelay, ins.gateTimer, ins.firstWave]);
      putLatin1(rec, 9, clampName(ins.name, 16), 16);
      return rec;
  }

  function serialize(song) {
      const out = [];
      const push = (...v) => { for (const x of v) out.push(x & 255); };
      const str = (s) => { const a = new Uint8Array(32); putLatin1(a, 0, clampName(s, 32), 32); push(...a); };
      push(0x47, 0x54, 0x53, 0x35); str(song.name); str(song.author); str(song.copyright);
      const amount = subtuneCount(song);
      push(amount);
      for (let d = 0; d < amount; d++) for (let c = 0; c < 3; c++) {
          const v = song.subtunes[d][c];
          push(v.list.length + 1, ...v.list, ORDER.LOOP, v.restart);
      }
      let hiInstr = 0;
      for (const p of song.patterns) for (let o = 1; o < p.length; o += 4) if (p[o] > hiInstr) hiInstr = p[o];
      for (let i = 1; i <= LIMITS.instruments; i++) if (instrUsed(song.instruments[i]) && i > hiInstr) hiInstr = i;
      push(hiInstr);
      for (let i = 1; i <= hiInstr; i++) push(...instrumentRecord(song, i));
      for (const t of song.tables) { const n = tableLen(t); push(n, ...t.left.subarray(0, n), ...t.right.subarray(0, n)); }
      const pats = highestPattern(song) + 1;
      push(pats);
      for (let c = 0; c < pats; c++) { const p = song.patterns[c]; push(p.length / 4 + 1, ...p, NOTE.END, 0, 0, 0); }
      return Uint8Array.from(out);
  }

  function detectSong(bytes) {
      if (!bytes || bytes.length < 4 || bytes[0] !== 0x47 || bytes[1] !== 0x54 || bytes[2] !== 0x53) return null;
      const v = String.fromCharCode(bytes[3]);
      return '2345!'.indexOf(v) >= 0 ? 'GTS' + v : null;
  }

  // The engine's grammar (goat_check.c gt_order_check, from gplay.c): every entry is
  // [transpose 0xE0..0xFE]? [repeat 0xD0..0xDF]? pattern(<208). A prefix without a pattern after it is invalid.
  function orderGrammar(list, where) {
      let i = 0;
      while (i < list.length) {
          if (list[i] >= ORDER.TRANSDOWN && list[i] < ORDER.LOOP) i++;
          if (i < list.length && list[i] >= ORDER.REPEAT && list[i] < ORDER.TRANSDOWN) i++;
          if (i >= list.length || list[i] >= ORDER.REPEAT) fail('bad_value', where + ' order list grammar at ' + i);
          i++;
      }
  }

  function validate(song) {
      const latinLen = (s, n, what) => { const t = String(s || ''); if (t.length > n || /[^\x00-\xff]/.test(t)) fail('bad_value', what); };
      latinLen(song.name, LIMITS.nameBytes, 'name'); latinLen(song.author, LIMITS.nameBytes, 'author'); latinLen(song.copyright, LIMITS.nameBytes, 'copyright');
      song.subtunes.forEach((st, s) => st.forEach((v, c) => {
          const where = 'subtune ' + s + ' voice ' + c;
          if (v.list.length > LIMITS.orderEntries) fail('order_too_long', where);
          for (const x of v.list) if (x === ORDER.LOOP) fail('bad_value', where + ' end mark');
          orderGrammar(v.list, where);
          if (v.list.length ? v.restart >= v.list.length : v.restart !== 0) fail('bad_value', where + ' restart');
      }));
      song.patterns.forEach((p, c) => {
          const rows = p.length / 4;
          if (!Number.isInteger(rows) || rows < 1 || rows > LIMITS.rows) fail('pattern_too_long', 'pattern ' + c);
          for (let o = 0; o < p.length; o += 4) {
              if (p[o] < NOTE.FIRST || p[o] > NOTE.KEYON) fail('bad_value', 'note in pattern ' + c);
              if (p[o + 1] > LIMITS.instruments || p[o + 2] > 15) fail('bad_value', 'pattern ' + c);
          }
      });
      for (let i = 1; i <= LIMITS.instruments; i++) latinLen(song.instruments[i].name, LIMITS.instrumentNameBytes, 'instrument ' + i);
      return true;
  }

  // ---- order lists, notes, tempo ---------------------------------------------------------------

  function decodeOrder(byte) {
      const b = byte & 255;
      if (b < ORDER.REPEAT) return { type: 'pattern', value: b };
      if (b < ORDER.TRANSDOWN) return { type: 'repeat', value: b - ORDER.REPEAT };
      if (b < ORDER.LOOP) return { type: 'transpose', value: b - ORDER.TRANSUP };
      return { type: 'invalid', value: b };
  }
  function encodeOrder(e) {
      const v = e.value | 0;
      if (e.type === 'pattern' && v >= 0 && v < LIMITS.patterns) return v;
      if (e.type === 'repeat' && v >= 0 && v <= 15) return ORDER.REPEAT + v;
      if (e.type === 'transpose' && v >= -16 && v <= 14) return ORDER.TRANSUP + v;
      return fail('bad_value', 'order entry');
  }
  // Walks the list like the sequencer (gplay.c 959-1009): transposes are sticky, a repeat applies to the next pattern.
  function patternAt(song, subtune, voice, index) {
      const v = song.subtunes[subtune] && song.subtunes[subtune][voice];
      if (!v || index < 0 || index >= v.list.length) return null;
      let transpose = 0, repeat = 0;
      for (let i = 0; i < v.list.length; i++) {
          const e = decodeOrder(v.list[i]);
          if (e.type === 'transpose') transpose = e.value;
          else if (e.type === 'repeat') repeat = e.value;
          else if (e.type === 'pattern') { if (i >= index) return { pattern: e.value, transpose, repeat }; repeat = 0; }
      }
      return null;
  }
  function isDefaultPattern(p) {
      if (p.length !== LIMITS.defaultRows * 4) return false;
      for (let o = 0; o < p.length; o += 4) if (p[o] !== NOTE.REST || p[o + 1] || p[o + 2] || p[o + 3]) return false;
      return true;
  }
  function referenced(song) {
      const used = new Uint8Array(LIMITS.patterns);
      for (const st of song.subtunes) for (const v of st) for (const x of v.list) if (x < ORDER.REPEAT) used[x] = 1;
      return used;
  }
  function freePattern(song, skip) {
      const used = referenced(song);
      for (let p = 0; p < LIMITS.patterns; p++) if (!used[p] && !(skip && skip.has(p)) && isDefaultPattern(song.patterns[p])) return p;
      return -1;
  }

  const NAMES = ['C-', 'C#', 'D-', 'D#', 'E-', 'F-', 'F#', 'G-', 'G#', 'A-', 'A#', 'B-'];
  function noteName(byte) {
      if (byte >= NOTE.FIRST && byte <= NOTE.LAST) { const n = byte - NOTE.FIRST; return NAMES[n % 12] + Math.floor(n / 12); }
      if (byte === NOTE.REST) return '...';
      if (byte === NOTE.KEYOFF) return '---';
      if (byte === NOTE.KEYON) return '+++';
      return '???';
  }
  const KEYS = {};
  ['KeyZ', 'KeyS', 'KeyX', 'KeyD', 'KeyC', 'KeyV', 'KeyG', 'KeyB', 'KeyH', 'KeyN', 'KeyJ', 'KeyM'].forEach((k, i) => { KEYS[k] = i; });
  ['KeyQ', 'Digit2', 'KeyW', 'Digit3', 'KeyE', 'KeyR', 'Digit5', 'KeyT', 'Digit6', 'KeyY', 'Digit7', 'KeyU'].forEach((k, i) => { KEYS[k] = 12 + i; });
  ['KeyI', 'Digit9', 'KeyO', 'Digit0', 'KeyP'].forEach((k, i) => { KEYS[k] = 24 + i; });
  function noteForKey(code, octave) {
      if (!Object.prototype.hasOwnProperty.call(KEYS, code)) return null;
      const o = Math.max(0, Math.min(7, octave | 0));
      const n = NOTE.FIRST + o * 12 + KEYS[code];
      return n > NOTE.LAST ? null : n;
  }
  const midiToNote = (m) => (Number.isInteger(m) && m >= 12 && m <= 104 ? NOTE.FIRST + m - 12 : null);

  // Command F data: $03-$7F tempo on all voices, $83-$FF current voice only, $00-$01 funktempo (readme line 685).
  function startTempo(song, subtune) {
      for (let v = 0; v < 3; v++) {
          const at = patternAt(song, subtune, v, 0);
          if (!at) continue;
          const p = song.patterns[at.pattern];
          if (p[2] === C.SETTEMPO) { const t = p[3] & 0x7F; return t < 3 ? 6 : t; }
      }
      return 6;
  }
  function setStartTempo(song, subtune, tempo) {
      const t = tempo | 0;
      if (t < 3 || t > 127) fail('bad_value', 'tempo ' + tempo);
      const at = patternAt(song, subtune, 0, 0);
      if (!at) fail('bad_value', 'subtune ' + subtune + ' voice 1 has no pattern');
      const p = song.patterns[at.pattern];
      if (p[2] !== 0 && p[2] !== C.SETTEMPO) fail('no_free_command', 'pattern ' + at.pattern);
      return { type: 'cells', cells: [{ pattern: at.pattern, row: 0, cmd: C.SETTEMPO, data: t }] };
  }

  // ---- instrument files (saveinstrument gsong.c 127-175, loadinstrument 848-1228) ---------------

  function partLen(t, num, pos) { // gettablepartlen, gtable.c 771-787
      if (pos < 0) return 0;
      if (num === TABLE.SPEED) return 1;
      let c = pos;
      for (; c < 255; c++) if (t.left[c] === 0xFF) { c++; break; }
      return c - pos;
  }
  function serializeInstrument(song, slot) {
      const out = [0x47, 0x54, 0x49, 0x35, ...instrumentRecord(song, slot)];
      const ins = song.instruments[slot], ptrs = [ins.wave, ins.pulse, ins.filter, ins.speed];
      for (let c = 0; c < 4; c++) {
          if (!ptrs[c]) { out.push(0); continue; }
          const pos = ptrs[c] - 1, t = song.tables[c], n = partLen(t, c, pos);
          out.push(n, ...t.left.subarray(pos, pos + n), ...t.right.subarray(pos, pos + n));
      }
      return Uint8Array.from(out);
  }
  // Returns {instrument, parts:[{left,right}×4], ident, vibParam}. Table pointers keep the file values
  // (needed for jump relocation); GTI2 vibrato is converted by the importInstrument op (plan 2a).
  function parseInstrument(bytes) {
      const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || 0);
      const ident = b.length >= 4 ? String.fromCharCode(b[0], b[1], b[2], b[3]) : '';
      if (!/^GTI[2-5]$/.test(ident)) fail('unsupported_format');
      const r = reader(b);
      const ins = blankInstrument(1, 1);
      let vibParam = 0;
      ins.ad = r.u8(); ins.sr = r.u8(); ins.wave = r.u8(); ins.pulse = r.u8(); ins.filter = r.u8();
      if (ident === 'GTI2') { ins.vibDelay = r.u8(); vibParam = r.u8(); ins.speed = 0; } else { ins.speed = r.u8(); ins.vibDelay = r.u8(); }
      ins.gateTimer = r.u8(); ins.firstWave = r.u8(); ins.name = latin1(r.take(16)).slice(0, LIMITS.instrumentNameChars);
      const parts = [];
      for (let c = 0; c < 4; c++) {
          if (c === 3 && ident === 'GTI2') { parts.push({ left: new Uint8Array(0), right: new Uint8Array(0) }); continue; }
          const n = r.u8();
          parts.push({ left: Uint8Array.from(r.take(n)), right: Uint8Array.from(r.take(n)) });
      }
      const v = ident.charCodeAt(3);
      if (v < 0x34) { const p = parts[1]; for (let c = 0; c < p.left.length; c++) if (p.left[c] < 0x80 && p.right[c]) p.right[c] = Math.max(-128, Math.min(127, (p.right[c] << 24 >> 24) * 2)) & 255; }
      if (v < 0x35) { if (ins.firstWave >= 0x80) { ins.firstWave &= 0x7F; ins.gateTimer |= 0x80; } if (!ins.firstWave) ins.gateTimer |= 0x40; }
      return { instrument: ins, parts, ident, vibParam };
  }

  // ---- settings ---------------------------------------------------------------------------------

  function normalizeSettings(partial) {
      const p = partial || {}, d = DEFAULT_SETTINGS;
      const int = (v, lo, hi, dflt) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : dflt; };
      const pick = (k, lo, hi) => (p[k] === undefined || p[k] === null ? d[k] : int(p[k], lo, hi, d[k]));
      const out = { multiplier: pick('multiplier', 0, 16), adparam: pick('adparam', 0, 0xFFFF), clock: pick('clock', 1, 2), model: pick('model', 1, 2),
          fineVibrato: pick('fineVibrato', 0, 1), optimizePulse: pick('optimizePulse', 0, 1), optimizeRealtime: pick('optimizeRealtime', 0, 1),
          curve6581: pick('curve6581', 0, 1000), range6581: pick('range6581', 0, 1000), curve8580: pick('curve8580', 0, 1000),
          playerAddr: pick('playerAddr', 0, 0xFF00) & 0xFF00, zeroPage: pick('zeroPage', 2, 0xFE), playerOptions: pick('playerOptions', 0, 0xFFFF) & 0x3F8 };
      if (p.model !== undefined && (p.model | 0) !== 1 && (p.model | 0) !== 2) out.model = d.model;
      return out;
  }

  // ---- .sid header, Songlengths.md5, STIL.txt -----------------------------------------------------

  function parseSidHeader(bytes) {
      const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || 0);
      if (b.length < 4) return null;
      const magic = String.fromCharCode(b[0], b[1], b[2], b[3]);
      if (magic !== 'PSID' && magic !== 'RSID') return null;
      if (b.length < 0x76) fail('bad_header', 'truncated');
      const be16 = (o) => (b[o] << 8) | b[o + 1];
      const version = be16(4), dataOffset = be16(6);
      if (dataOffset > b.length || (version >= 2 && b.length < 0x7C)) fail('bad_header', 'truncated');
      let loadAddress = be16(8), dataStart = dataOffset;
      if (!loadAddress) { if (dataOffset + 2 > b.length) fail('bad_header', 'truncated'); loadAddress = b[dataOffset] | (b[dataOffset + 1] << 8); dataStart += 2; }
      const flags = version >= 2 ? be16(0x76) : 0;
      const addr = (x) => (x ? 0xD000 | (x << 4) : 0);
      return { magic, version, dataOffset, loadAddress, initAddress: be16(0x0A), playAddress: be16(0x0C), songs: be16(0x0E), startSong: be16(0x10),
          speed: ((b[0x12] << 24) | (b[0x13] << 16) | (b[0x14] << 8) | b[0x15]) >>> 0,
          title: latin1(b.subarray(0x16, 0x36)), author: latin1(b.subarray(0x36, 0x56)), released: latin1(b.subarray(0x56, 0x76)),
          flags, clock: (flags >> 2) & 3, models: [(flags >> 4) & 3, (flags >> 6) & 3, (flags >> 8) & 3],
          sid2Address: version >= 3 ? addr(b[0x7A]) : 0, sid3Address: version >= 4 ? addr(b[0x7B]) : 0,
          basic: magic === 'RSID' && !!(flags & 2), musPlayer: !!(flags & 1), dataBytes: b.length - dataStart };
  }
  const TEXT_MAX = 8 * 1024 * 1024; // input cap for Songlengths.md5 and STIL.txt
  const textInput = (text) => { const s = String(text || ''); if (s.length > TEXT_MAX) fail('file_too_large', String(s.length)); return s; };
  function parseSonglengths(text) {
      const out = new Map(); // a Map: a key such as __proto__ from the file cannot pollute anything
      for (const raw of textInput(text).replace(/\r\n/g, '\n').split('\n')) {
          const line = raw.trim();
          if (!line || line[0] === ';' || line[0] === '[') continue;
          const m = /^([0-9a-fA-F]{32})=(.*)$/.exec(line);
          if (!m) continue;
          const ms = [];
          for (const tok of m[2].trim().split(/\s+/)) {
              const t = /^(\d+):(\d{1,2})(?:\.(\d{1,3}))?/.exec(tok);
              if (t) ms.push((+t[1] * 60 + +t[2]) * 1000 + (t[3] ? +t[3].padEnd(3, '0') : 0));
          }
          out.set(m[1].toLowerCase(), ms);
      }
      return out;
  }
  function parseStil(text) {
      const input = textInput(text);
      const out = new Map();
      let key = null, body = [];
      const flush = () => { if (key) out.set(key, body.join('\n').trimEnd()); key = null; body = []; };
      for (const line of input.replace(/\r\n/g, '\n').split('\n')) {
          if (line[0] === '#') continue;
          if (line[0] === '/') { flush(); key = line.trim(); continue; }
          if (!line.trim()) { flush(); continue; }
          if (key) body.push(line);
      }
      flush();
      return out;
  }

  // ---- registers ---------------------------------------------------------------------------------

  function decodeRegs(regs96, sid, clock) {
      const r = regs96.subarray((sid | 0) * 32, (sid | 0) * 32 + 32);
      const clockHz = clock === 2 ? 1022727 : 985248;
      const voices = [];
      for (let v = 0; v < 3; v++) {
          const o = v * 7, freq = r[o] | (r[o + 1] << 8), ctrl = r[o + 4];
          const hz = freq * clockHz / 16777216;
          let note = null;
          if (hz > 0) { const n = Math.round(57 + 12 * Math.log2(hz / 440)); if (n >= 0 && n < LIMITS.notes - 3) note = NOTE.FIRST + n; }
          voices.push({ freq, hz, note, pulse: r[o + 2] | ((r[o + 3] & 0x0F) << 8),
              wave: { tri: !!(ctrl & 0x10), saw: !!(ctrl & 0x20), pulse: !!(ctrl & 0x40), noise: !!(ctrl & 0x80), test: !!(ctrl & 8), ring: !!(ctrl & 4), sync: !!(ctrl & 2), gate: !!(ctrl & 1) },
              attack: r[o + 5] >> 4, decay: r[o + 5] & 15, sustain: r[o + 6] >> 4, release: r[o + 6] & 15 });
      }
      return { voices, filter: { cutoff: (r[0x15] & 7) | (r[0x16] << 3), resonance: r[0x17] >> 4, route: [!!(r[0x17] & 1), !!(r[0x17] & 2), !!(r[0x17] & 4), !!(r[0x17] & 8)],
          lp: !!(r[0x18] & 0x10), bp: !!(r[0x18] & 0x20), hp: !!(r[0x18] & 0x40), voice3off: !!(r[0x18] & 0x80) }, volume: r[0x18] & 15 };
  }
  function formatMs(ms) { const s = Math.max(0, Math.floor((Number(ms) || 0) / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); }
  const hvscFileName = (path) => String(path || '').replace(/^\//, '').toLowerCase().split('/').join('__').replace(/[^a-z0-9._-]/g, '_');

  // ---- editor -------------------------------------------------------------------------------------

  const INSTR_KEYS = ['ad', 'sr', 'wave', 'pulse', 'filter', 'speed', 'vibDelay', 'gateTimer', 'firstWave'];
  const byte = (v, what) => { const n = Number(v); if (!Number.isInteger(n) || n < 0 || n > 255) fail('bad_value', what); return n; };
  const rangeInt = (v, lo, hi, what) => { const n = Number(v); if (!Number.isInteger(n) || n < lo || n > hi) fail('bad_value', what); return n; };
  const cellRec = (song, p, row) => { const a = song.patterns[p]; return [p, row, a[row * 4], a[row * 4 + 1], a[row * 4 + 2], a[row * 4 + 3]]; };
  const cellsSync = (recs) => ({ type: 'cells', list: Uint8Array.from([].concat(...recs)) });
  const tablesSync = (recs) => ({ type: 'tables', list: Uint8Array.from([].concat(...recs)) });
  const orderSync = (song, s, v) => ({ type: 'order', subtune: s, voice: v, list: Uint8Array.from(song.subtunes[s][v].list), restart: song.subtunes[s][v].restart });
  const RELOAD = () => [{ type: 'reload' }];

  // Copy-on-write snapshot of everything a structural op can touch; '_restore' puts it back (new in plan 2a).
  function snapshotAll(song) {
      return { patterns: song.patterns.slice(), instruments: song.instruments.map((i) => Object.assign({}, i)),
          tables: song.tables.map((t) => ({ left: t.left, right: t.right })), subtunes: song.subtunes.map((st) => st.slice()) };
  }
  function restoreAll(song, snap) {
      const prev = snapshotAll(song);
      song.patterns = snap.patterns.slice(); song.instruments = snap.instruments.map((i) => Object.assign({}, i));
      song.tables = snap.tables.map((t) => ({ left: t.left, right: t.right })); song.subtunes = snap.subtunes.map((st) => st.slice());
      return prev;
  }
  function cloneTables(song) { song.tables = song.tables.map((t) => ({ left: Uint8Array.from(t.left), right: Uint8Array.from(t.right) })); }
  function clonePatterns(song) { song.patterns = song.patterns.map((p) => Uint8Array.from(p)); }

  function checkPatternRow(song, p, row) {
      rangeInt(p, 0, LIMITS.patterns - 1, 'pattern');
      rangeInt(row, 0, song.patterns[p].length / 4 - 1, 'row ' + row + ' of pattern ' + p);
  }

  function opCells(song, cells) {
      const before = [], after = [];
      const list = Array.isArray(cells) ? cells : [];
      for (const c of list) {
          checkPatternRow(song, c.pattern, c.row);
          if (c.note !== undefined) rangeInt(c.note, NOTE.FIRST, NOTE.KEYON, 'note');
          if (c.instr !== undefined) rangeInt(c.instr, 0, LIMITS.instruments, 'instr');
          if (c.cmd !== undefined) rangeInt(c.cmd, 0, 15, 'cmd');
          if (c.data !== undefined) byte(c.data, 'data');
      }
      const touched = new Set();
      for (const c of list) {
          if (!touched.has(c.pattern)) { touched.add(c.pattern); song.patterns[c.pattern] = Uint8Array.from(song.patterns[c.pattern]); }
          before.push(cellRec(song, c.pattern, c.row));
          const a = song.patterns[c.pattern], o = c.row * 4;
          if (c.note !== undefined) a[o] = c.note;
          if (c.instr !== undefined) a[o + 1] = c.instr;
          if (c.cmd !== undefined) a[o + 2] = c.cmd;
          if (c.data !== undefined) a[o + 3] = c.data;
          after.push(cellRec(song, c.pattern, c.row));
      }
      const inverse = { type: 'cells', cells: before.reverse().map((r) => ({ pattern: r[0], row: r[1], note: r[2], instr: r[3], cmd: r[4], data: r[5] })) };
      return { inverse, syncs: list.length ? [cellsSync(after)] : [] };
  }

  function shiftRows(song, p, row, insert) {
      checkPatternRow(song, p, row);
      const a = song.patterns[p], rows = a.length / 4, cells = [];
      for (let r = row; r < rows; r++) {
          const from = insert ? r - 1 : r + 1;
          const src = insert ? (r === row ? null : from) : (from < rows ? from : null);
          const v = src === null ? [NOTE.REST, 0, 0, 0] : Array.from(a.subarray(src * 4, src * 4 + 4));
          cells.push({ pattern: p, row: r, note: v[0], instr: v[1], cmd: v[2], data: v[3] });
      }
      return opCells(song, cells);
  }

  function opOrder(song, op) {
      const s = rangeInt(op.subtune, 0, LIMITS.subtunes - 1, 'subtune'), v = rangeInt(op.voice, 0, 2, 'voice');
      const raw = Array.from(op.list || []);
      if (raw.length > LIMITS.orderEntries) fail('order_too_long', String(raw.length));
      for (const x of raw) byte(x, 'order byte'); // Uint8Array.from would wrap 256 to 0
      const list = Uint8Array.from(raw);
      for (const x of list) if (x === ORDER.LOOP || (x >= LIMITS.patterns && x < ORDER.REPEAT)) fail('bad_value', 'order byte ' + x);
      orderGrammar(list, 'subtune ' + s + ' voice ' + v); // deviation: engine order-list grammar (plan 1 review fixes)
      const restart = Number(op.restart) || 0;
      if (list.length ? !Number.isInteger(restart) || restart < 0 || restart >= list.length : restart !== 0) fail('bad_value', 'restart');
      const old = song.subtunes[s][v];
      song.subtunes[s] = song.subtunes[s].slice();
      song.subtunes[s][v] = { list, restart };
      return { inverse: { type: 'order', subtune: s, voice: v, list: Array.from(old.list), restart: old.restart }, syncs: [orderSync(song, s, v)] };
  }

  function opInstrument(song, op) {
      const slot = rangeInt(op.slot, 1, LIMITS.instruments, 'slot');
      const old = song.instruments[slot], next = Object.assign({}, old), inverse = { type: 'instrument', slot };
      for (const k of INSTR_KEYS) if (op[k] !== undefined) { next[k] = byte(op[k], k); inverse[k] = old[k]; }
      if (op.name !== undefined) {
          // New user input is clamped to 15 chars. A restore (the inverse, marked `restore`) writes the stored name
          // as is, up to 16 bytes (the file limit), so undo does not lose the 16th character of a parsed name.
          const n = clampName(op.name, op.restore ? LIMITS.instrumentNameBytes : LIMITS.instrumentNameChars);
          if (/[^\x00-\xff]/.test(n)) fail('bad_value', 'name');
          next.name = n; inverse.name = old.name; inverse.restore = true;
      }
      song.instruments = song.instruments.slice();
      song.instruments[slot] = next;
      return { inverse, syncs: [{ type: 'instrument', slot, record: instrumentRecord(song, slot) }] };
  }

  function opTable(song, op) {
      const t = rangeInt(op.table, 0, 3, 'table');
      const entries = Array.isArray(op.entries) ? op.entries : [];
      for (const e of entries) { rangeInt(e.index, 0, 254, 'index'); byte(e.left, 'left'); byte(e.right, 'right'); }
      const tb = song.tables[t], left = Uint8Array.from(tb.left), right = Uint8Array.from(tb.right), before = [], after = [];
      for (const e of entries) { before.push({ index: e.index, left: left[e.index], right: right[e.index] }); left[e.index] = e.left; right[e.index] = e.right; after.push([t, e.index, e.left, e.right]); }
      song.tables = song.tables.slice();
      song.tables[t] = { left, right };
      return { inverse: { type: 'table', table: t, entries: before.reverse() }, syncs: entries.length ? [tablesSync(after)] : [] };
  }

  // gtable.c pointer fixes shared by insert (mode 0: >= pos) and delete (> pos).
  function shiftPointers(song, num, pos, delta) {
      const hit = (ptr) => (delta > 0 ? ptr - 1 >= pos : ptr - 1 > pos);
      const isRef = (cmd) => (num < TABLE.SPEED ? cmd === C.SETWAVEPTR + num : cmd === C.FUNKTEMPO || (cmd >= C.PORTAUP && cmd <= C.VIBRATO));
      const ptrKey = ['wave', 'pulse', 'filter', 'speed'][num];
      song.instruments = song.instruments.map((ins, i) => (i && ins[ptrKey] && hit(ins[ptrKey]) ? Object.assign({}, ins, { [ptrKey]: (ins[ptrKey] + delta) & 255 }) : ins));
      const W = song.tables[TABLE.WAVE];
      for (let c = 0; c < 255; c++) if (W.left[c] >= 0xF0 && W.left[c] <= 0xFE && isRef(W.left[c] & 15) && hit(W.right[c])) W.right[c] = (W.right[c] + delta) & 255;
      for (const a of song.patterns) for (let o = 0; o < a.length; o += 4) if (isRef(a[o + 2]) && hit(a[o + 3])) a[o + 3] = (a[o + 3] + delta) & 255;
      if (num !== TABLE.SPEED) { const T = song.tables[num]; for (let c = 0; c < 255; c++) if (T.left[c] === 0xFF && hit(T.right[c])) T.right[c] = (T.right[c] + delta) & 255; }
  }
  function insertTable(song, num, pos) {
      const T = song.tables[num];
      if (T.left[254] | T.right[254]) fail('table_full', 'table ' + num);
      shiftPointers(song, num, pos, 1);
      T.left.copyWithin(pos + 1, pos, 254); T.right.copyWithin(pos + 1, pos, 254);
      T.left[pos] = 0; T.right[pos] = 0;
  }
  function deleteTable(song, num, pos) {
      const T = song.tables[num];
      shiftPointers(song, num, pos, -1);
      T.left.copyWithin(pos, pos + 1); T.right.copyWithin(pos, pos + 1);
      T.left[254] = 0; T.right[254] = 0;
  }
  // deleteinstrtable, gtable.c 915-940 (eraseok is never reset between tables, as upstream).
  function deleteInstrTable(song, slot) {
      let eraseOk = true;
      const keys = ['wave', 'pulse', 'filter', 'speed'];
      for (let c = 0; c < 4; c++) {
          const ptr = song.instruments[slot][keys[c]];
          if (!ptr) continue;
          const pos = ptr - 1;
          let len = partLen(song.tables[c], c, pos);
          for (let d = 1; d <= LIMITS.instruments; d++) {
              const q = song.instruments[d][keys[c]];
              if (d !== slot && q && q - 1 >= pos && q - 1 < pos + len) eraseOk = false;
          }
          if (eraseOk) while (len--) deleteTable(song, c, pos);
      }
  }
  // speed-table helper for GTI2 vibrato (makespeedtable with fine vibrato, gtable.c 857-913)
  function speedRow(song, data) {
      if (!data) return 0;
      const l = (data & 0x70) >> 4, r = (((data & 0x0F) << 4) | ((data & 0x80) >> 4)) & 255, S = song.tables[3];
      for (let c = 0; c < 255; c++) if (S.left[c] === l && S.right[c] === r) return c + 1;
      for (let c = 0; c < 255; c++) if (!S.left[c] && !S.right[c]) { S.left[c] = l; S.right[c] = r; return c + 1; }
      return fail('table_full', 'speed table');
  }
  function importInstrument(song, slot, bytes) {
      const gi = parseInstrument(bytes);
      const ins = Object.assign({}, gi.instrument);
      const optr = [ins.wave, ins.pulse, ins.filter, ins.speed];
      song.instruments = song.instruments.slice();
      song.instruments[slot] = Object.assign({}, song.instruments[slot]);
      deleteInstrTable(song, slot);
      const keys = ['wave', 'pulse', 'filter', 'speed'];
      for (let c = 0; c < 4; c++) {
          const part = gi.parts[c], n = part.left.length;
          if (gi.ident === 'GTI2' && c === 3) continue;
          if (!n) { ins[keys[c]] = 0; continue; }
          const start = tableLen(song.tables[c]);
          if (start + n > 255) fail('table_full', 'table ' + c);
          const T = song.tables[c];
          T.left.set(part.left, start); T.right.set(part.right, start);
          if (c !== TABLE.SPEED) for (let d = start; d < start + n; d++) if (T.left[d] === 0xFF && T.right[d]) T.right[d] = (T.right[d] - optr[c] + start + 1) & 255;
          ins[keys[c]] = start + 1;
      }
      if (gi.ident === 'GTI2') ins.speed = speedRow(song, gi.vibParam);
      song.instruments[slot] = ins;
  }

  function structural(song, fn) {
      const snap = snapshotAll(song);
      cloneTables(song); clonePatterns(song);
      try { fn(); } catch (err) { restoreAll(song, snap); throw err; }
      return { inverse: { type: '_restore', snap }, syncs: RELOAD() };
  }

  function run(song, op) {
      switch (op && op.type) {
          case 'cells': return opCells(song, op.cells);
          case 'insertRow': return shiftRows(song, op.pattern, op.row, true);
          case 'deleteRow': return shiftRows(song, op.pattern, op.row, false);
          case 'patternRows': {
              const p = rangeInt(op.pattern, 0, LIMITS.patterns - 1, 'pattern');
              const rows = Number(op.rows);
              if (!Number.isInteger(rows) || rows < 1 || rows > LIMITS.rows) fail('pattern_too_long', String(op.rows));
              const old = song.patterns[p], next = defaultPattern(rows);
              next.set(old.subarray(0, Math.min(old.length, next.length)));
              song.patterns = song.patterns.slice(); song.patterns[p] = next;
              return { inverse: { type: '_restore', snap: Object.assign(snapshotAll(song), { patterns: Object.assign(song.patterns.slice(), { [p]: old }) }) }, syncs: RELOAD() };
          }
          case 'order': return opOrder(song, op);
          case 'instrument': return opInstrument(song, op);
          case 'importInstrument': { const slot = rangeInt(op.slot, 1, LIMITS.instruments, 'slot'); return structural(song, () => importInstrument(song, slot, op.bytes)); }
          case 'table': return opTable(song, op);
          case 'insertTableRow': case 'deleteTableRow': {
              const t = rangeInt(op.table, 0, 3, 'table'), i = rangeInt(op.index, 0, 254, 'index');
              return structural(song, () => (op.type === 'insertTableRow' ? insertTable(song, t, i) : deleteTable(song, t, i)));
          }
          case 'copyPattern': {
              const from = rangeInt(op.from, 0, LIMITS.patterns - 1, 'from'), to = rangeInt(op.to, 0, LIMITS.patterns - 1, 'to');
              const snap = snapshotAll(song);
              song.patterns = song.patterns.slice(); song.patterns[to] = Uint8Array.from(song.patterns[from]);
              return { inverse: { type: '_restore', snap }, syncs: RELOAD() };
          }
          case 'clearPattern': {
              const p = rangeInt(op.pattern, 0, LIMITS.patterns - 1, 'pattern'), cells = [];
              for (let r = 0; r < song.patterns[p].length / 4; r++) cells.push({ pattern: p, row: r, note: NOTE.REST, instr: 0, cmd: 0, data: 0 });
              return opCells(song, cells);
          }
          case 'addSubtune': {
              const at = subtuneCount(song);
              if (at >= LIMITS.subtunes) fail('too_many_subtunes');
              const skip = new Set(), picks = [];
              for (let v = 0; v < 3; v++) { const p = freePattern(song, skip); if (p < 0) fail('no_free_pattern'); skip.add(p); picks.push(p); }
              const snap = snapshotAll(song);
              song.subtunes = song.subtunes.slice();
              song.subtunes[at] = picks.map((p) => ({ list: Uint8Array.of(p), restart: 0 }));
              return { inverse: { type: '_restore', snap }, syncs: RELOAD() };
          }
          case 'removeSubtune': {
              const count = subtuneCount(song), s = rangeInt(op.subtune, 0, LIMITS.subtunes - 1, 'subtune');
              if (count <= 1) fail('last_subtune');
              const snap = snapshotAll(song);
              const list = song.subtunes.slice();
              list.splice(s, 1);
              list.push([0, 1, 2].map(() => ({ list: new Uint8Array(0), restart: 0 })));
              song.subtunes = list;
              return { inverse: { type: '_restore', snap }, syncs: RELOAD() };
          }
          case 'names': {
              // No syncs (plan 0 3e: names | none) and the goat engine has no name setter, so a live engine keeps the old
              // title, author and copyright until the next reload. Nothing saves a file from the engine: save and export
              // use Model.serialize(editor.song); live.saveSong() is not a file-save path.
              const inverse = { type: 'names' }, next = {};
              for (const k of ['name', 'author', 'copyright']) if (op[k] !== undefined) {
                  const v = clampName(op[k], LIMITS.nameChars);
                  if (/[^\x00-\xff]/.test(v)) fail('bad_value', k);
                  next[k] = v;
              }
              for (const k of Object.keys(next)) { inverse[k] = song[k]; song[k] = next[k]; } // all keys validated first
              return { inverse, syncs: [] };
          }
          case '_restore': { const prev = restoreAll(song, op.snap); return { inverse: { type: '_restore', snap: prev }, syncs: RELOAD() }; }
          case 'batch': {
              const done = [];
              try { for (const sub of op.ops || []) done.push(run(song, sub)); } catch (err) { for (let i = done.length - 1; i >= 0; i--) run(song, done[i].inverse); throw err; }
              return { inverse: { type: 'batch', ops: done.map((d) => d.inverse).reverse() }, syncs: mergeSyncs([].concat(...done.map((d) => d.syncs))) };
          }
          default: return fail('bad_value', 'op ' + (op && op.type));
      }
  }

  // Any reload collapses to one reload; neighbouring cells/tables syncs merge into one message.
  function mergeSyncs(list) {
      if (list.some((s) => s.type === 'reload')) return RELOAD();
      const out = [];
      for (const s of list) {
          const last = out[out.length - 1];
          if (last && last.type === s.type && (s.type === 'cells' || s.type === 'tables')) {
              const m = new Uint8Array(last.list.length + s.list.length); m.set(last.list); m.set(s.list, last.list.length); last.list = m;
          } else out.push(s);
      }
      return out;
  }

  function createEditor(initial, opts) {
      const limit = Math.max(1, (opts && opts.historyLimit) || 200);
      let song = initial, undoStack = [], redoStack = [], counter = 0, current = 0, saved = 0;
      const step = (entry, from, to) => {
          const r = run(song, entry.inverse);
          to.push({ inverse: r.inverse, id: entry.id });
          current = from.length ? from[from.length - 1].id : 0;
          return r.syncs;
      };
      return {
          get song() { return song; },
          apply(op) {
              const r = run(song, op);
              const id = ++counter;
              undoStack.push({ inverse: r.inverse, id, prev: current });
              if (undoStack.length > limit) undoStack.shift();
              redoStack = [];
              current = id;
              return r.syncs;
          },
          undo() {
              const e = undoStack[undoStack.length - 1];
              if (!e) return null;
              const r = run(song, e.inverse); // may throw: both stacks stay as they were
              undoStack.pop();
              redoStack.push({ inverse: r.inverse, id: e.id, prev: e.prev });
              current = e.prev;
              return r.syncs;
          },
          redo() {
              const e = redoStack[redoStack.length - 1];
              if (!e) return null;
              const r = run(song, e.inverse); // may throw: both stacks stay as they were
              redoStack.pop();
              undoStack.push({ inverse: r.inverse, id: e.id, prev: e.prev });
              current = e.id;
              return r.syncs;
          },
          canUndo() { return undoStack.length > 0; },
          canRedo() { return redoStack.length > 0; },
          get modified() { return current !== saved; },
          markSaved() { saved = current; },
          replace(next) { song = next; undoStack = []; redoStack = []; current = saved = ++counter; return RELOAD(); },
          _step: step
      };
  }

  return { LIMITS, NOTE, ORDER, TABLE, CMD, PLAYER_OPTIONS, DEFAULT_SETTINGS, SidModelError, emptySong, parse, serialize, validate, detectSong,
      subtuneCount, decodeOrder, encodeOrder, patternAt, freePattern, noteName, noteForKey, midiToNote, startTempo, setStartTempo, instrumentRecord,
      parseInstrument, serializeInstrument, normalizeSettings, parseSidHeader, parseSonglengths, parseStil, decodeRegs, formatMs, hvscFileName, createEditor };
});
