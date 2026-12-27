// SPDX-License-Identifier: MIT
// Synth Studio Tracker tests. Sections are separate functions called from main(); later plans add sections.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';

// The package is "type": "module", so load the UMD files as CommonJS function bodies.
const loadUmd = (file) => {
    const mod = { exports: {} };
    new Function('module', 'exports', fs.readFileSync(file, 'utf8'))(mod, mod.exports);
    return mod.exports;
};
const Abi = loadUmd('ui/js/desktop/apps/synth-studio-tracker-abi.js');
const VENDOR = 'ui/js/vendor/tracker/';

const sha256 = (f32) => createHash('sha256').update(Buffer.from(f32.buffer, f32.byteOffset, f32.byteLength)).digest('hex');
const rms = (f) => { let s = 0; for (let i = 0; i < f.length; i++) s += f[i] * f[i]; return Math.sqrt(s / Math.max(1, f.length)); };

function abiUnit() {
    assert.equal(Abi.ABI_VERSION, 1);
    for (const n of ['fd_write', 'clock_time_get', 'random_get', 'proc_exit']) assert.ok(Abi.KNOWN_IMPORTS.wasi_snapshot_preview1.includes(n), n);
    assert.ok(Abi.KNOWN_IMPORTS.env.includes('emscripten_notify_memory_growth'));
    const memory = new WebAssembly.Memory({ initial: 1 });
    const logged = [];
    const imp = Abi.wasiImports(() => memory, { log: (t) => logged.push(t) });
    for (const [mod, names] of Object.entries(Abi.KNOWN_IMPORTS)) {
        for (const n of names) assert.equal(typeof imp[mod][n], 'function', mod + '.' + n);
    }
    const u8 = new Uint8Array(memory.buffer);
    const dv = new DataView(memory.buffer);
    u8.set([104, 105, 10], 100);
    dv.setUint32(16, 100, true);
    dv.setUint32(20, 3, true);
    assert.equal(imp.wasi_snapshot_preview1.fd_write(1, 16, 1, 32), 0);
    assert.equal(dv.getUint32(32, true), 3);
    assert.deepEqual(logged, ['hi\n']);
    const imp2 = Abi.wasiImports(() => memory);
    imp.wasi_snapshot_preview1.random_get(200, 16);
    const r1 = u8.slice(200, 216);
    imp2.wasi_snapshot_preview1.random_get(200, 16);
    const r2 = u8.slice(200, 216);
    assert.deepEqual(r1, r2);
    assert.ok(r1.some((b) => b !== 0));
    assert.equal(imp.wasi_snapshot_preview1.clock_time_get(0, 1000n, 300), 0);
    assert.equal(dv.getBigUint64(300, true), BigInt(Abi.FIXED_TIME_MS) * 1000000n);
    assert.throws(() => imp.wasi_snapshot_preview1.proc_exit(3), (e) => e instanceof Abi.TkError && e.code === Abi.ERR.EXIT);
    const s = 'Gr' + String.fromCodePoint(0xfc, 0xdf) + 'e ' + String.fromCodePoint(0x266a, 0x1f3b5);
    const enc = Abi.utf8.encodeFallback(s);
    assert.deepEqual(enc, new TextEncoder().encode(s));
    assert.equal(Abi.utf8.decodeFallback(enc), s);
    assert.equal(Abi.utf8.decode(enc), s);
    assert.ok(Abi.isHvlBytes(Uint8Array.of(84, 72, 88, 0, 0)));
    assert.ok(Abi.isHvlBytes(Uint8Array.of(72, 86, 76, 1)));
    assert.ok(!Abi.isHvlBytes(Uint8Array.of(72, 86, 76, 2)));
    assert.ok(!Abi.isHvlBytes(Uint8Array.of(77, 46, 75, 46)));
}

const engines = new Map();
async function loadEngine(name) {
    if (!engines.has(name)) engines.set(name, await Abi.instantiate(fs.readFileSync(VENDOR + name + '.wasm')));
    return engines.get(name);
}

function renderSeconds(eng, h, seconds, rate) {
    const total = Math.round(seconds * rate);
    const out = new Float32Array(total * 2);
    for (let done = 0; done < total;) {
        const n = Math.min(4096, total - done);
        out.set(eng.render(h, n).data, done * 2);
        done += n;
    }
    return out;
}

function latin1Into(b, off, text, max) { for (let i = 0; i < Math.min(text.length, max); i++) b[off + i] = text.charCodeAt(i) & 255; }
function putCell(b, off, word) { b[off] = word >>> 24; b[off + 1] = (word >>> 16) & 255; b[off + 2] = (word >>> 8) & 255; b[off + 3] = word & 255; }
function cellWord(period, sample, effect, param) {
    return (((sample & 0xf0) | ((period >> 8) & 0x0f)) * 0x1000000 + (period & 0xff) * 0x10000
        + (((sample & 0x0f) << 4) | (effect & 0x0f)) * 0x100 + (param & 0xff)) >>> 0;
}

// 4-channel M.K. module: one pattern, a looped 32-byte square in sample 1, C-2 (period 428) on rows 0/16/32/48 of channel 0.
function buildTestMod() {
    const PAT = 1084, SMP = PAT + 64 * 4 * 4;
    const b = new Uint8Array(SMP + 32);
    latin1Into(b, 0, 'tk smoke', 20);
    latin1Into(b, 20, 'square', 22);
    b[20 + 23] = 16;  // length 16 words
    b[20 + 25] = 64;  // volume
    b[20 + 29] = 16;  // loop length 16 words from 0
    for (let s = 2; s <= 31; s++) b[20 + (s - 1) * 30 + 29] = 1;
    b[950] = 1;       // song length
    b[951] = 0x7f;    // restart byte as written by ProTracker
    latin1Into(b, 1080, 'M.K.', 4);
    for (const row of [0, 16, 32, 48]) putCell(b, PAT + row * 16, cellWord(428, 1, 0, 0));
    for (let i = 0; i < 32; i++) b[SMP + i] = i < 16 ? 127 : 0x80;
    return b;
}

const NOT_A_MODULE = new Uint8Array(Buffer.from('this is not a module. '.repeat(100)));

async function openmptSmoke() {
    const eng = await loadEngine('openmpt');
    assert.equal(eng.name, 'openmpt');
    const mod = buildTestMod();
    assert.equal(eng.probe(mod), 1);
    assert.equal(eng.probe(NOT_A_MODULE), 0);
    const h = eng.create(48000);
    eng.load(h, mod, Abi.LOAD.PLAYER);
    const info = Abi.readInfo(eng, h);
    assert.equal(info.type, 'mod');
    assert.equal(info.title, 'tk smoke');
    assert.equal(info.channels, 4);
    assert.equal(info.orders[0], 0);
    assert.equal(info.patternRows[0], 64);
    assert.ok(info.seekable && info.editable);
    assert.ok(info.duration > 7 && info.duration < 8.5, 'duration ' + info.duration);
    eng.setPlaying(h, true);
    const pcm = renderSeconds(eng, h, 5, 48000);
    assert.ok(rms(pcm) > 0.01, 'rms ' + rms(pcm));
    assert.ok(eng.vu(h, 4).some((v) => v > 0), 'vu');
    const rows = eng.patternText(h, 0);
    assert.equal(rows.length, 64);
    assert.equal(rows[0].length, 4);
    assert.match(rows[0][0], /^C-5/);
    eng.seekSeconds(h, 2);
    assert.ok(Math.abs(eng.state(h).seconds - 2) < 0.2, 'seek');
    eng.setCtl(h, Abi.CTL.LOOP, 0);
    eng.setPosition(h, 0, 0);
    eng.setPlaying(h, true);
    let total = 0, frames;
    do { frames = eng.render(h, 4096).frames; total += frames; } while (frames === 4096 && total < 48000 * 12);
    assert.ok(eng.isEnded(h), 'ended');
    assert.ok(total > 48000 * 7 && total < 48000 * 8.5, 'once frames ' + total);
    const ext = eng.string(0, Abi.STR.EXTENSIONS).split(';');
    assert.ok(ext.includes('mod') && ext.includes('xm'));
    assert.throws(() => eng.load(h, NOT_A_MODULE, 0), (e) => e.code === Abi.ERR.FORMAT);
    eng.destroy(h);
}

async function openmptEdit() {
    const eng = await loadEngine('openmpt');
    const mod = buildTestMod();
    const h = eng.create(44100);
    const take = (edit) => {
        eng.load(h, mod, Abi.LOAD.EDITOR);
        if (edit) edit();
        eng.setPlaying(h, true);
        return sha256(renderSeconds(eng, h, 2, 44100));
    };
    const a = take();
    assert.equal(take(), a, 'deterministic render');
    assert.notEqual(take(() => eng.setCell(h, 0, 8, 1, cellWord(214, 1, 0, 0))), a, 'set cell changes the output');
    eng.load(h, mod, Abi.LOAD.EDITOR);
    assert.throws(() => eng.setOrders(h, Uint8Array.of(5), 1, 0), (e) => e.code === Abi.ERR.RANGE);
    eng.setPlaying(h, true);
    renderSeconds(eng, h, 0.5, 44100);
    eng.setSample(h, 1, new Int8Array(32), 0, 32, 64, 0, 'square');
    renderSeconds(eng, h, 0.05, 44100);
    assert.ok(rms(renderSeconds(eng, h, 1, 44100)) < 1e-4, 'silenced sample');
    eng.load(h, mod, Abi.LOAD.EDITOR);
    const voice = eng.playNote(h, 1, 13, 1.0);
    assert.ok(voice >= 4, 'jam voice ' + voice);
    assert.ok(rms(renderSeconds(eng, h, 0.5, 44100)) > 0.01, 'jam audible while stopped');
    eng.stopNote(h, voice);
    renderSeconds(eng, h, 0.1, 44100);
    assert.ok(rms(renderSeconds(eng, h, 0.5, 44100)) < 1e-4, 'jam stopped');
    eng.load(h, mod, Abi.LOAD.PLAYER);
    assert.throws(() => eng.setCell(h, 0, 0, 0, 0), (e) => e.code === Abi.ERR.STATE);
    eng.destroy(h);
}

// 72-byte AHX (THX v0) tune: 1 position, track 1 = four sawtooth notes on channel 0, 1 instrument.
function buildTestAhx() {
    const head = [84, 72, 88, 0, 0, 60, 0x80, 1, 0, 0, 4, 1, 1, 0];
    const positions = [1, 0, 0, 0, 0, 0, 0, 0];
    const track = [100, 0x10, 0, 100, 0x10, 0, 100, 0x10, 0, 100, 0x10, 0];
    const instrument = [64, 0x03, 1, 64, 1, 64, 200, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0x20, 0x20, 0, 0, 1, 1, 0x01, 0x00, 0, 0];
    const text = (s) => [...s].map((c) => c.charCodeAt(0)).concat([0]);
    return Uint8Array.from([...head, ...positions, ...track, ...instrument, ...text('TK test'), ...text('saw')]);
}

async function hvlSmoke() {
    const eng = await loadEngine('hvl');
    assert.equal(eng.name, 'hvl');
    const ahx = buildTestAhx();
    assert.equal(ahx.length, 72);
    assert.ok(Abi.isHvlBytes(ahx));
    const h = eng.create(44100);
    eng.load(h, ahx, Abi.LOAD.PLAYER);
    const info = Abi.readInfo(eng, h);
    assert.equal(info.type, 'ahx');
    assert.equal(info.title, 'TK test');
    assert.equal(info.channels, 4);
    assert.equal(info.subsongs, 1);
    assert.deepEqual(info.instrumentNames, ['saw']);
    assert.equal(info.seekable, false);
    assert.equal(info.duration, -1);
    eng.setPlaying(h, true);
    assert.ok(rms(renderSeconds(eng, h, 1, 44100)) > 0.01, 'hvl audible');
    assert.throws(() => eng.seekSeconds(h, 1), (e) => e.code === Abi.ERR.UNSUPPORTED);
    eng.setCtl(h, Abi.CTL.LOOP, 0);
    eng.selectSubsong(h, 0);
    eng.setPlaying(h, true);
    let total = 0, frames;
    do { frames = eng.render(h, 4096).frames; total += frames; } while (frames === 4096 && total < 44100 * 3);
    assert.ok(eng.isEnded(h) && total < 44100 * 3, 'hvl once mode ends, frames ' + total);
    assert.equal(eng.string(0, Abi.STR.EXTENSIONS), 'ahx;hvl;thx');
    assert.throws(() => eng.load(h, new Uint8Array(72), 0), (e) => e.code === Abi.ERR.FORMAT);
    eng.destroy(h);
}

// ---- plan 2a: model, editor, worker, worklet, files ----------------------------------------
const P2A_DIR = 'ui/js/desktop/apps/synth-studio-tracker-';
const p2aLoad = (name) => loadUmd(P2A_DIR + name + '.js');

// Replaces globals for one section; the returned function restores them.
function p2aSwap(values) {
  const saved = Object.keys(values).map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
  for (const [k, v] of Object.entries(values)) Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
  return () => { for (const [k, d] of saved) { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; } };
}

// Canonical MOD bytes built straight from a spec, independent of the model under test.
function p2aModBytes(o) {
  const ns = o.st15 ? 15 : 31, head = o.st15 ? 600 : 1084, fch = o.fileChannels || 4;
  const patBytes = 64 * fch * 4;
  const smp = o.samples || [];
  const b = new Uint8Array(head + o.filePatterns * patBytes + smp.reduce((n, s) => n + s.words * 2, 0));
  latin1Into(b, 0, o.title || '', 20);
  for (let s = 0; s < ns; s++) b[20 + s * 30 + 29] = 1;
  for (const s of smp) {
      const h = 20 + (s.slot - 1) * 30;
      latin1Into(b, h, s.name, 22);
      b[h + 22] = s.words >> 8; b[h + 23] = s.words & 255;
      b[h + 24] = s.finetune & 15; b[h + 25] = s.volume;
      b[h + 27] = s.loopStart; b[h + 29] = s.loopLength;
  }
  const oo = 20 + ns * 30;
  b[oo] = o.length; b[oo + 1] = o.restart;
  (o.orders || []).forEach((p, i) => { b[oo + 2 + i] = p; });
  if (!o.st15) latin1Into(b, 1080, o.tag, 4);
  for (const [fp, row, ch, word] of o.cells || []) putCell(b, head + fp * patBytes + (row * fch + ch) * 4, word);
  let off = head + o.filePatterns * patBytes;
  for (const s of smp) { for (let i = 0; i < s.words * 2; i++) b[off + i] = (i * 37 + s.slot) & 255; off += s.words * 2; }
  return b;
}

function p2aRichMod() {
  const orders = [0, 2, 1, 2];
  orders[100] = 1;
  return p2aModBytes({
      tag: 'M.K.', title: 'Tracker ' + String.fromCodePoint(0xe9) + 't', length: 4, restart: 0x7f, orders, filePatterns: 3,
      cells: [[0, 0, 0, cellWord(428, 1, 0xf, 0x03)], [2, 63, 3, cellWord(113, 2, 0xc, 0x20)], [1, 5, 2, cellWord(0, 0, 0xa, 0x0f)]],
      samples: [{ slot: 1, name: 'square', words: 16, finetune: -3, volume: 64, loopStart: 0, loopLength: 16 },
          { slot: 2, name: 'noise', words: 8, finetune: 0, volume: 40, loopStart: 0, loopLength: 1 }]
  });
}

async function p2aModel() {
  const M = p2aLoad('model');
  assert.deepEqual([M.PERIODS.length, M.PERIODS[12], M.LIMITS.fileBytes], [36, 428, 4194304]);
  const rich = p2aRichMod();
  const song = M.parse(rich);
  assert.equal(song.name, 'Tracker ' + String.fromCodePoint(0xe9) + 't');
  assert.deepEqual([song.channels, song.st15, song.length, song.restart, song.patterns.length, song.orders[100]], [4, false, 4, 0x7f, 3, 1]);
  assert.deepEqual([song.samples[0].finetune, song.samples[0].loopLength, song.samples[1].volume, song.samples[2].loopLength, song.samples[0].pcm.length], [-3, 32, 40, 2, 32]);
  assert.deepEqual(M.decodeCell(song.patterns[2][63 * 4 + 3]), { note: 36, period: 113, sample: 2, effect: 0xc, param: 0x20 });
  assert.deepEqual([M.signature(song), M.initialTempo(song).speed], ['M.K.', 3]);
  const st15 = p2aModBytes({ st15: true, title: 'st song', length: 1, restart: 0x78, orders: [0], filePatterns: 1, cells: [[0, 0, 0, cellWord(214, 1, 0, 0)]], samples: [{ slot: 1, name: 'st-01:bass', words: 8, finetune: 0, volume: 64, loopStart: 0, loopLength: 1 }] });
  const ch8 = p2aModBytes({ tag: '8CHN', fileChannels: 8, length: 2, restart: 0, orders: [0, 1], filePatterns: 2, cells: [[1, 10, 7, cellWord(214, 1, 0, 0)]] });
  const mk65 = p2aModBytes({ tag: 'M!K!', length: 65, restart: 0x7f, orders: Array.from({ length: 65 }, (_, i) => i), filePatterns: 65 });
  for (const [label, bytes] of [['M.K.', rich], ['buildTestMod', buildTestMod()], ['st15', st15], ['8CHN', ch8], ['M!K!', mk65]]) {
      assert.equal(Buffer.compare(Buffer.from(M.serialize(M.parse(bytes))), Buffer.from(bytes)), 0, label + ' round trip');
  }
  const s15 = M.parse(st15);
  assert.deepEqual([s15.st15, s15.channels, s15.samples[15].pcm.length, M.signature(s15)], [true, 4, 0, '']);
  const s8 = M.parse(ch8);
  assert.deepEqual([s8.channels, M.decodeCell(s8.patterns[1][10 * 8 + 7]).note, M.signature(s8)], [8, 25, '8CHN']);
  assert.equal(M.signature(M.parse(mk65)), 'M!K!');
  const fw = cellWord(320, 3, 0xc, 0x30);
  const flt = M.parse(p2aModBytes({ tag: 'FLT8', length: 2, restart: 0, orders: [0, 2], filePatterns: 4, cells: [[3, 4, 1, fw]] }));
  assert.deepEqual([flt.channels, flt.patterns.length, flt.orders[1], flt.patterns[1][4 * 8 + 5], M.signature(flt)], [8, 2, 1, fw, '8CHN']);
  assert.throws(() => M.parse(NOT_A_MODULE), (e) => e instanceof M.ModError && e.code === 'unsupported_format');
  const wide = rich.slice();
  latin1Into(wide, 1080, '12CH', 4);
  assert.throws(() => M.parse(wide), (e) => e.code === 'too_many_channels');
  assert.throws(() => M.parse(rich.subarray(0, 2000)), (e) => e.code === 'truncated');
  assert.equal(M.encodeCell({ note: 13, sample: 17, effect: 0xc, param: 0x40 }), cellWord(428, 17, 0xc, 0x40));
  assert.deepEqual(M.decodeCell(M.encodeCell({ note: -1, period: 1000, sample: 0, effect: 0, param: 0 })), { note: -1, period: 1000, sample: 0, effect: 0, param: 0 });
  assert.deepEqual([1, 13, 36, 0, -1].map(M.noteName), ['C-1', 'C-2', 'B-3', '---', '???']);
  const empty = M.emptySong();
  assert.deepEqual([empty.restart, empty.patterns.length, M.signature(empty), M.emptySong({ channels: 6 }).restart], [0x7f, 1, 'M.K.', 0]);
  assert.deepEqual(M.initialTempo(empty), { speed: 6, bpm: 125 });
  const tc = M.setInitialTempo(empty, 3, 140);
  assert.deepEqual(tc.map((c) => [c.pattern, c.row, c.channel, M.decodeCell(c.word).effect, M.decodeCell(c.word).param]), [[0, 0, 0, 15, 3], [0, 0, 1, 15, 140]]);
  assert.deepEqual(M.setInitialTempo(song, 4, 125).map((c) => [c.channel, M.decodeCell(c.word).param, M.decodeCell(c.word).period]), [[0, 4, 428]]);
  const busy = M.emptySong();
  for (let c = 0; c < 4; c++) busy.patterns[0][c] = cellWord(0, 0, 0xc, 0x10);
  assert.throws(() => M.setInitialTempo(busy, 3, 140), (e) => e.code === 'no_free_effect');
  const ps = M.patternSong(song, 2);
  assert.deepEqual([ps.song.orders[0], ps.song.length, ps.song.restart, ps.speed, ps.bpm], [2, 1, 0, 3, 125]);
  assert.equal(M.parse(M.serialize(ps.song)).patterns.length, 3);
}

async function p2aEditor() {
  const M = p2aLoad('model');
  const ed = M.createEditor(M.parse(p2aRichMod()), { historyLimit: 50 });
  const ser = () => Buffer.from(M.serialize(ed.song));
  const types = (syncs) => syncs.map((s) => s.type);
  // apply, undo, redo: syncs of the expected types each way, song bytes restored each way
  const step = (op, want) => {
      const a = ser();
      const syncs = ed.apply(op);
      assert.deepEqual(types(syncs), want, op.type + ' syncs');
      const b = ser();
      assert.notEqual(Buffer.compare(a, b), 0, op.type + ' changed the song');
      assert.deepEqual(types(ed.undo()), want, op.type + ' undo syncs');
      assert.equal(Buffer.compare(ser(), a), 0, op.type + ' undo');
      assert.deepEqual(types(ed.redo()), want, op.type + ' redo syncs');
      assert.equal(Buffer.compare(ser(), b), 0, op.type + ' redo');
      return syncs;
  };
  assert.equal(ed.modified, false);
  const w = M.encodeCell({ note: 25, sample: 1, effect: 0, param: 0 });
  assert.deepEqual(Array.from(step({ type: 'cells', cells: [{ pattern: 1, row: 8, channel: 1, word: w }] }, ['cells'])[0].list), [1, 8, 1, w]);
  step({ type: 'insertRow', pattern: 2, row: 60 }, ['cells']);
  step({ type: 'deleteRow', pattern: 0, row: 0, channel: 0 }, ['cells', 'tempo']);
  assert.throws(() => ed.apply({ type: 'removePattern', pattern: 1 }), (e) => e.code === 'pattern_in_use');
  const table = new Uint8Array(128);
  table[1] = 2;
  const os = step({ type: 'orders', orders: table, length: 2, restart: 0 }, ['orders'])[0];
  assert.deepEqual([os.table[1], os.length, os.restart], [2, 2, 0]);
  step({ type: 'removePattern', pattern: 1 }, ['reload']);
  assert.deepEqual([ed.song.patterns.length, ed.song.orders[1]], [2, 1]);
  step({ type: 'addPattern' }, ['reload']);
  step({ type: 'clonePattern', pattern: 0 }, ['reload']);
  assert.deepEqual([ed.song.patterns.length, Array.from(ed.song.patterns[3])], [4, Array.from(ed.song.patterns[0])]);
  step({ type: 'channels', channels: 8 }, ['reload']);
  assert.equal(ed.song.patterns[0].length, 512);
  step({ type: 'name', name: 'Renamed' }, []);
  const pcm = new Int8Array(64).fill(40);
  const ss = step({ type: 'sample', slot: 3, name: 'kick', pcm, volume: 50, finetune: 2, loopStart: 0, loopLength: 2 }, ['sample'])[0];
  assert.deepEqual([ss.slot, ss.pcm.length, ss.volume, ss.finetune, ss.name], [3, 64, 50, 2, 'kick']);
  assert.notEqual(ed.song.samples[2].pcm, pcm, 'the editor keeps its own copy');
  const sp = step({ type: 'sampleProps', slot: 1, volume: 20 }, ['sampleProps'])[0];
  assert.deepEqual([sp.volume, sp.loopLength, sp.finetune], [20, 32, -3]);
  step({ type: 'sampleProps', slot: 1, name: 'lead' }, []);
  const ts = step({ type: 'tempo', speed: 4, bpm: 150 }, ['cells', 'tempo']);
  assert.deepEqual([ts[1].speed, ts[1].bpm, M.initialTempo(ed.song).speed, M.initialTempo(ed.song).bpm], [4, 150, 4, 150]);
  const bs = step({ type: 'batch', ops: [{ type: 'cells', cells: [{ pattern: 0, row: 1, channel: 2, word: w }] }, { type: 'cells', cells: [{ pattern: 0, row: 2, channel: 3, word: w }] }] }, ['cells']);
  assert.equal(bs[0].list.length, 8);
  const before = ser();
  assert.throws(() => ed.apply({ type: 'batch', ops: [{ type: 'cells', cells: [{ pattern: 0, row: 3, channel: 0, word: w }] }, { type: 'removePattern', pattern: 0 }] }), (e) => e.code === 'pattern_in_use');
  assert.equal(Buffer.compare(ser(), before), 0, 'a failed batch leaves the song unchanged');
  assert.equal(ed.modified, true);
  ed.markSaved();
  assert.equal(ed.modified, false);
  ed.undo();
  assert.equal(ed.modified, true);
  ed.redo();
  assert.equal(ed.modified, false);
  const small = M.createEditor(M.emptySong(), { historyLimit: 2 });
  for (const n of ['a', 'b', 'c']) small.apply({ type: 'name', name: n });
  assert.ok(small.undo() && small.undo());
  assert.deepEqual([small.undo(), small.song.name], [null, 'a']);
  assert.deepEqual(small.replace(M.emptySong({ channels: 6 })), [{ type: 'reload' }]);
  assert.deepEqual([small.canUndo(), small.canRedo(), small.modified, small.song.channels], [false, false, false, 6]);
}

// A Worker stand-in that runs the real worker file in-process with a tiny `self` shim.
class P2aFakeWorker {
  constructor(url) {
      assert.match(String(url), /synth-studio-tracker-worker\.js/);
      this.onmessage = null;
      this.onerror = null;
      this.dead = false;
      const shim = {
          importScripts: (u) => { assert.match(String(u), /synth-studio-tracker-abi\.js/); shim.SynthStudioTrackerAbi = Abi; },
          postMessage: (msg) => { if (!this.dead) setImmediate(() => this.onmessage && this.onmessage({ data: msg })); },
          close: () => { this.dead = true; }
      };
      new Function('self', fs.readFileSync(P2A_DIR + 'worker.js', 'utf8'))(shim);
      this.shim = shim;
  }
  postMessage(msg) { if (!this.dead) setImmediate(() => this.shim.onmessage({ data: msg })); }
  terminate() { this.dead = true; }
}

async function p2aWorker() {
  const Host = p2aLoad('host');
  const M = p2aLoad('model');
  const restore = p2aSwap({
      fetch: async (url) => new Response(fs.readFileSync('ui' + String(url).split('?')[0])),
      Worker: P2aFakeWorker
  });
  const rend = Host.renderer();
  try {
      assert.equal(Host.renderer(), rend, 'one shared renderer');
      const mod = M.serialize(M.parse(buildTestMod()));
      const req = { engine: 'openmpt', bytes: mod, flags: Abi.LOAD.EDITOR, maxSeconds: 3 };
      const a = await rend.render(req);
      const b = await rend.render(req);
      const wa = Buffer.from(a.wav), wb = Buffer.from(b.wav);
      assert.deepEqual([a.rate, a.frames, wa.length], [44100, 3 * 44100, 44 + 3 * 44100 * 4]);
      assert.deepEqual([wa.toString('latin1', 0, 4), wa.toString('latin1', 8, 16), wa.readUInt16LE(22), wa.readUInt32LE(24), wa.readUInt16LE(34)], ['RIFF', 'WAVEfmt ', 2, 44100, 16]);
      assert.equal(Buffer.compare(wa, wb), 0, 'byte-identical WAV from the same input');
      assert.ok(wa.subarray(44).some((x) => x !== 0), 'WAV is not silent');
      assert.ok(a.info.editable);
      assert.equal(await rend.probe(mod), 1);
      await assert.rejects(rend.render({ engine: 'openmpt', bytes: NOT_A_MODULE }), (e) => e.code === 30 && e.engineCode === Abi.ERR.FORMAT);
      const ctx = { createBuffer: (n, len, rate) => { const d = [new Float32Array(len), new Float32Array(len)]; return { numberOfChannels: n, length: len, sampleRate: rate, getChannelData: (i) => d[i] }; } };
      const buf = Host.wavToBuffer(ctx, a.wav);
      assert.deepEqual([buf.length, buf.sampleRate, buf.getChannelData(0)[1000]], [a.frames, 44100, wa.readInt16LE(44 + 4000) / 32768]);
      assert.equal(Host.clipKey({ audio: { kind: 'tracker', mode: 'song', start: 0, end: 4, song: 'QUJD' } }), 'tracker|song|0|4|QUJD');
      assert.equal(Host.clipKey({ audio: { kind: 'rb338', mode: 'song' } }), '');
  } finally {
      rend.close();
      restore();
  }
}

// A worker that fails its boot without an engine: the renderer must drop it and start a fresh one.
async function p2aWorkerBootFail() {
  const Host = p2aLoad('host');
  let made = 0;
  class FailWorker {
      constructor() { made++; this.onmessage = null; this.onerror = null; }
      postMessage(msg) { if (msg.type === 'init') setImmediate(() => this.onmessage && this.onmessage({ data: { type: 'failed', code: 10, engineCode: 0 } })); }
      terminate() {}
  }
  const restore = p2aSwap({ fetch: async (url) => new Response(fs.readFileSync('ui' + String(url).split('?')[0])), Worker: FailWorker });
  const rend = Host.renderer();
  try {
      await assert.rejects(rend.probe(Uint8Array.of(1)), (e) => e.code === 10);
      await assert.rejects(rend.probe(Uint8Array.of(1)), (e) => e.code === 10);
      assert.equal(made, 2, 'a boot failure drops the worker; the next call starts a fresh one');
  } finally {
      rend.close();
      restore();
  }
}

async function p2aWorklet() {
  const M = p2aLoad('model');
  const posted = [];
  const registered = {};
  const restore = p2aSwap({
      AudioWorkletProcessor: class { constructor() { this.port = { onmessage: null, postMessage: (m) => posted.push(m) }; } },
      registerProcessor: (name, cls) => { registered[name] = cls; },
      sampleRate: 44100,
      SynthStudioTrackerAbi: Abi
  });
  try {
      new Function(fs.readFileSync(P2A_DIR + 'worklet.js', 'utf8'))();
      const Proc = registered['aurago-tracker'];
      assert.equal(typeof Proc, 'function');
      const p = new Proc({});
      const send = (d) => p.port.onmessage({ data: d });
      const reply = (type, id) => posted.filter((m) => m.type === type && (id === undefined || m.id === id));
      const L = new Float32Array(128), R = new Float32Array(128);
      const run = (quanta) => {
          let s = 0;
          for (let q = 0; q < quanta; q++) {
              L.fill(0); R.fill(0);
              assert.equal(p.process([], [[L, R]]), true);
              for (let i = 0; i < 128; i++) s += L[i] * L[i] + R[i] * R[i];
          }
          return Math.sqrt(s / (quanta * 256));
      };
      const ed = M.createEditor(M.parse(buildTestMod()));
      send({ type: 'load', id: 1, bytes: M.serialize(ed.song).buffer, flags: Abi.LOAD.EDITOR });
      assert.equal(reply('error', 1)[0].code, 20, 'command before ready');
      send({ type: 'init', bytes: fs.readFileSync(VENDOR + 'openmpt.wasm'), engine: 'openmpt' });
      assert.deepEqual(reply('ready')[0], { type: 'ready', engine: 'openmpt', abi: 1 });
      send({ type: 'load', id: 2, bytes: M.serialize(ed.song).buffer, flags: Abi.LOAD.EDITOR });
      const loaded = reply('loaded', 2)[0];
      assert.ok(loaded.ok && loaded.info.editable, 'editor load');
      assert.equal(run(20), 0, 'silent while stopped');
      send({ type: 'play' });
      assert.ok(run(200) > 0.01, 'play renders the song');
      const snap = reply('snap').at(-1);
      assert.deepEqual([snap.playing, snap.vu.length], [true, 8]);
      send({ type: 'stop' });
      run(10);
      assert.equal(run(20), 0, 'stop silences');
      send({ type: 'noteOn', key: 'kb:KeyZ', sample: 1, note: 13, volume: 1 });
      assert.ok(run(100) > 0.01, 'jam while stopped');
      send({ type: 'noteOff', key: 'kb:KeyZ' });
      run(40);
      assert.ok(run(100) < 1e-4, 'noteOff cuts the jam voice');
      send({ type: 'patternText', id: 3, pattern: 0 });
      const before = reply('patternText', 3)[0].rows;
      const syncs = ed.apply({ type: 'cells', cells: [{ pattern: 0, row: 8, channel: 1, word: M.encodeCell({ note: 25, sample: 1, effect: 0, param: 0 }) }] });
      send({ type: 'cells', list: syncs[0].list });
      send({ type: 'patternText', id: 4, pattern: 0 });
      const after = reply('patternText', 4)[0].rows;
      const c2 = before[0][0].slice(0, 3);
      assert.notEqual(after[8][1], before[8][1], 'cells sync reached the engine');
      assert.equal(after[8][1].slice(0, 3), c2.slice(0, 2) + (Number(c2[2]) + 1), 'C-3 is one octave above the C-2 in row 0');
      send({ type: 'load', id: 5, bytes: NOT_A_MODULE.slice().buffer, flags: 0 });
      assert.deepEqual(reply('loaded', 5)[0], { type: 'loaded', id: 5, ok: false, code: 30, engineCode: Abi.ERR.FORMAT });
      assert.equal(reply('error').length, 1, 'no other errors');
  } finally {
      restore();
  }
}

async function p2aFiles() {
  const Files = p2aLoad('files');
  const store = new Map();
  const etag = '"' + 'a'.repeat(64) + '"', next = '"' + 'b'.repeat(64) + '"';
  const fetched = [], posted = [];
  const restore = p2aSwap({
      localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => { store.set(k, String(v)); }, removeItem: (k) => { store.delete(k); } },
      fetch: async (url) => { fetched.push(String(url)); return new Response(Uint8Array.of(1, 2, 3), { headers: { ETag: etag } }); }
  });
  const api = async (url, opts) => { posted.push({ url, opts }); return { status: 'ok', path: opts.body.get('path') + '/' + opts.body.get('file').name, version: next }; };
  try {
      const files = Files.create({ ctx: { readonly: false, api } });
      const path = 'Documents/Synth Studio/song.mod';
      assert.deepEqual(Array.from(await files.read(path)), [1, 2, 3]);
      assert.equal(fetched[0], '/api/desktop/download?path=Documents%2FSynth%20Studio%2Fsong.mod');
      assert.deepEqual(await files.write(path, Uint8Array.of(9, 8)), { path, version: next });
      const up = posted[0];
      assert.deepEqual([up.url, up.opts.method, up.opts.body.get('path'), up.opts.headers['If-Match']], ['/api/desktop/upload', 'POST', 'Documents/Synth Studio', etag]);
      const part = up.opts.body.get('file');
      assert.equal(part.name, 'song.mod');
      assert.deepEqual(Array.from(new Uint8Array(await part.arrayBuffer())), [9, 8]);
      await files.write(path, Uint8Array.of(7));
      assert.equal(posted[1].opts.headers['If-Match'], next, 'the version of the last write is used next');
      await files.write('Documents/Synth Studio/new.mod', Uint8Array.of(1));
      assert.equal(posted[2].opts.headers, undefined, 'unknown file: the desktop api() adds If-None-Match: *');
      await assert.rejects(Files.create({ ctx: { readonly: true, api } }).write(path, Uint8Array.of(1)), (e) => e.code === 'readonly');
      files.recent.add(path);
      files.recent.add('Documents/b.mod', 'b.mod');
      files.recent.add(path, 'song.mod');
      assert.deepEqual(files.recent.list().map((e) => [e.path, e.name]), [[path, 'song.mod'], ['Documents/b.mod', 'b.mod']]);
      assert.ok(JSON.parse(store.get(Files.RECENT_KEY)).every((e) => !('bytes' in e)), 'paths only');
      files.recent.clear();
      assert.deepEqual(files.recent.list(), []);
      const listing = async () => ({ files: [{ name: 'a.mod', type: 'file' }, { name: 'a.txt', type: 'file' }] });
      const f2 = Files.create({ ctx: { readonly: false, api: listing } });
      const real = globalThis.fetch;
      globalThis.fetch = async (url) => (String(url).includes('a.mod') ? new Response('', { status: 500 }) : real(url));
      try {
          assert.deepEqual((await f2.siblings('Documents/a.mod', ['a.mod', 'a.txt'])).map((x) => x.name), ['a.txt'], 'an unreadable companion is skipped');
      } finally { globalThis.fetch = real; }
  } finally {
      restore();
  }
}

// ---- plan 2b: ProTracker keyboard and block logic ----
function p2bKeys() {
  const M = loadUmd('ui/js/desktop/apps/synth-studio-tracker-model.js');
  globalThis.SynthStudioTrackerModel = M;
  const K = loadUmd('ui/js/desktop/apps/synth-studio-tracker-keys.js');
  assert.equal(K.noteForCode('KeyZ', 2), 13);
  assert.equal(K.noteForCode('KeyQ', 1), 13);
  assert.equal(K.noteForCode('KeyU', 2), 36);
  assert.equal(K.noteForCode('KeyI', 1), 25);
  assert.equal(K.noteForCode('KeyP', 1), 29);
  assert.equal(K.noteForCode('KeyI', 2), 0, 'octave 2 plus the I row is past B-3');
  assert.equal(K.noteForCode('KeyA', 2), 0);
  assert.equal(K.hexForKey('Digit7', '/'), 7);
  assert.equal(K.hexForKey('KeyQ', 'a'), 10, 'hex letters follow the keyboard layout');
  assert.equal(K.hexForKey('KeyG', 'g'), -1);
  assert.equal(K.midiToNote(60), 13);
  assert.equal(K.midiToNote(47), 0);
  assert.equal(K.EFFECTS.length, 32);
  const base = M.encodeCell({ note: 0, sample: 0, effect: 0xC, param: 0x20 }) >>> 0;
  const noted = K.writeNote(base, 13, 1);
  assert.deepEqual(K.cellText(noted), { note: 'C-2', sample: '01', effect: 'C', param: '20' });
  assert.equal(M.decodeCell(K.writeHex(noted, 'sample', 0, 1)).sample, 0x11);
  assert.equal(K.writeHex(noted, 'sample', 0, 2), -1, 'sample numbers stop at 1F');
  assert.equal(M.decodeCell(K.writeHex(noted, 'param', 1, 0xF)).param, 0x2F);
  assert.deepEqual(K.cellText(K.clearField(noted, 'note')), { note: '---', sample: '..', effect: 'C', param: '20' });
  assert.equal(M.decodeCell(K.transposeWord(noted, 12)).note, 25);
  assert.equal(K.transposeWord(noted, 24), noted, 'out-of-range transposition keeps the cell');
  assert.deepEqual(K.stepCursor('param', 1, 0, 1, 4), { field: 'note', digit: 0, channel: 1 });
  assert.deepEqual(K.stepCursor('note', 0, 0, -1, 4), { field: 'note', digit: 0, channel: 0 });
  assert.deepEqual(K.keyAction('KeyZ', 'z', {}, { field: 'note' }), { type: 'note', key: 'KeyZ' });
  assert.deepEqual(K.keyAction('Digit5', '5', {}, { field: 'param' }), { type: 'hex', value: 5 });
  assert.equal(K.keyAction('KeyZ', 'z', {}, { field: 'effect' }), null);
  assert.deepEqual(K.keyAction('KeyZ', 'z', { ctrl: true, shift: true }, {}), { type: 'redo' });
  assert.deepEqual(K.keyAction('ArrowDown', 'ArrowDown', { ctrl: true, shift: true }, {}), { type: 'transpose', semis: -12 });
  assert.deepEqual(K.keyAction('Escape', 'Escape', {}, {}), { type: 'edit' });
  assert.deepEqual(K.keyAction('Space', ' ', { shift: true }, {}), { type: 'playPattern' });
  assert.deepEqual(K.keyAction('Backspace', 'Backspace', {}, {}), { type: 'deleteRow', all: false });
  assert.equal(K.keyAction('KeyZ', 'z', { alt: true }, { field: 'note' }), null);
  const words = new Uint32Array(64 * 4), w2 = M.encodeCell({ note: 30, sample: 2, effect: 0, param: 0 }) >>> 0;
  words[0] = noted; words[5] = w2;
  const clip = K.copyBlock(words, 4, { row0: 1, ch0: 1, row1: 0, ch1: 0 });
  assert.deepEqual([clip.rows, clip.cols, Array.from(clip.words)], [2, 2, [noted, 0, 0, w2]]);
  assert.deepEqual(K.pasteCells(clip, 3, 63, 3, 4), [{ pattern: 3, row: 63, channel: 3, word: noted }]);
  assert.equal(K.clearCells(3, { row0: 0, row1: 1, ch0: 0, ch1: 0 }, 4).length, 2);
  const up = K.transposeCells(words, 4, 0, { row0: 0, row1: 1, ch0: 0, ch1: 1 }, 12);
  assert.deepEqual(up.map(c => [c.row, c.channel, M.decodeCell(c.word).note]), [[0, 0, 25]]);
  console.log('p2b keys: ok');
}

// ---- plan 3: samples ------------------------------------------------------------------------
function p3Be32(n) { return [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]; }

// FORM 8SVX from [[id, bytes]]; odd chunks get their pad byte.
function p3Iff(chunks) {
  const parts = [];
  for (const [id, data] of chunks) parts.push(Buffer.from(id, 'latin1'), Buffer.from(p3Be32(data.length)), Buffer.from(data), Buffer.alloc(data.length & 1));
  const body = Buffer.concat(parts);
  return new Uint8Array(Buffer.concat([Buffer.from('FORM', 'latin1'), Buffer.from(p3Be32(body.length + 4)), Buffer.from('8SVX', 'latin1'), body]));
}

function p3Vhdr(oneShot, repeat, rate, octaves, compression, volume) {
  return Uint8Array.from([...p3Be32(oneShot), ...p3Be32(repeat), 0, 0, 0, 0, (rate >> 8) & 255, rate & 255, octaves, compression, ...p3Be32(volume)]);
}

// Stereo WAV, 4 bytes per frame; frames = [[left, right], ...] as int16.
function p3Wav16(rate, frames, format = 1, bits = 16) {
  const n = frames.length, buf = Buffer.alloc(44 + n * 4);
  buf.write('RIFF', 0, 'latin1'); buf.writeUInt32LE(36 + n * 4, 4); buf.write('WAVE', 8, 'latin1');
  buf.write('fmt ', 12, 'latin1'); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(format, 20); buf.writeUInt16LE(2, 22);
  buf.writeUInt32LE(rate, 24); buf.writeUInt32LE(rate * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(bits, 34);
  buf.write('data', 36, 'latin1'); buf.writeUInt32LE(n * 4, 40);
  frames.forEach(([l, r], i) => { buf.writeInt16LE(l, 44 + i * 4); buf.writeInt16LE(r, 46 + i * 4); });
  return new Uint8Array(buf.buffer, buf.byteOffset, buf.length);
}

async function p3Codecs() {
  const C = loadUmd('ui/js/desktop/apps/synth-studio-tracker-sample-codecs.js');
  const body = Int8Array.from({ length: 100 }, (_, i) => (i % 50) - 25);
  const iff = p3Iff([['NAME', Buffer.from('bass1', 'latin1')], ['VHDR', p3Vhdr(40, 60, 8363, 1, 0, 0x10000)], ['BODY', new Uint8Array(body.buffer)]]);
  const s = C.parse8svx(iff);
  assert.deepEqual([s.name, s.rate, s.volume, s.loopStart, s.loopLength], ['bass1', 8363, 64, 40, 60]);
  assert.deepEqual(Array.from(s.pcm), Array.from(body));
  // A copy whose BODY was cut short keeps what is there; the loop beyond the data is dropped.
  const cut = C.importSample(iff.subarray(0, iff.length - 69));
  assert.deepEqual([cut.kind, cut.pcm.length, cut.loopStart, cut.loopLength], ['8svx', 30, 0, 2]);
  assert.deepEqual(Array.from(cut.pcm), Array.from(body.subarray(0, 30)));
  // Fibonacci-delta BODY, export round trip, other IFF types, RAW
  const fib = C.parse8svx(p3Iff([['VHDR', p3Vhdr(2, 0, 8363, 1, 1, 0x10000)], ['BODY', Uint8Array.of(0, 10, 0x9a)]]));
  assert.deepEqual(Array.from(fib.pcm), [11, 13]);
  const back = C.parse8svx(C.encode8svx({ pcm: body, loopStart: 40, loopLength: 60, rate: 8363, volume: 32, name: 'bass1' }));
  assert.deepEqual([back.name, back.rate, back.volume, back.loopStart, back.loopLength, back.pcm.length], ['bass1', 8363, 32, 40, 60, 100]);
  assert.throws(() => C.importSample(Uint8Array.of(70, 79, 82, 77, 0, 0, 0, 4, 73, 76, 66, 77)), (e) => e.code === 'iff_format');
  const raw = C.importSample(Uint8Array.of(1, 255, 127, 128, 5));
  assert.deepEqual([raw.kind, ...raw.pcm], ['raw', 1, -1, 127, -128]);
  // WAV: 16-bit stereo at 16,574 Hz -> mono signed 8-bit with TPDF dither (exact silence stays 0)
  const w = C.importSample(p3Wav16(16574, [[16384, -16384], [16384, 16384], [-16384, -16384], [32767, 32767]]));
  assert.deepEqual([w.kind, w.rate, w.resampledFrom, w.pcm.length, w.pcm[0], w.pcm[3]], ['wav', 16574, 0, 4, 0, 127]);
  assert.ok(w.pcm instanceof Int8Array && Math.abs(w.pcm[1] - 64) <= 1 && Math.abs(w.pcm[2] + 64) <= 1, String(Array.from(w.pcm)));
  // 44.1 kHz is resampled to 16,574 Hz (C-3) and made even
  const sine = Array.from({ length: 4410 }, (_, i) => { const v = Math.round(Math.sin(2 * Math.PI * 441 * i / 44100) * 29000); return [v, v]; });
  const rs = C.importSample(p3Wav16(44100, sine));
  assert.deepEqual([rs.resampledFrom, rs.rate, rs.pcm.length], [44100, 16574, 1656]);
  assert.ok(Math.max(...rs.pcm) >= 100, 'the resampled sine keeps its level');
  assert.throws(() => C.importSample(p3Wav16(22050, [[0, 0]], 2, 4)), (e) => e.code === 'wav_encoding' && e.detail.includes('ADPCM'));
  // Tune to C-3: a 70-byte period (236.8 Hz at C-3) becomes 16574 / 261.63 = 63.35 bytes
  const tone = Int8Array.from({ length: 4000 }, (_, i) => Math.round(Math.sin(2 * Math.PI * i / 70) * 100));
  assert.ok(Math.abs(C.detectPeriod(tone, 0, tone.length) - 70) < 0.3);
  const tuned = C.tuneToC3({ pcm: tone, loopStart: 0, loopLength: 2 }, 0, tone.length);
  assert.ok(Math.abs(C.detectPeriod(tuned.pcm, 0, tuned.pcm.length) - 16574 / 261.6255653) < 0.5);
}

// LHA level-0 header + data (the crc is passed in, so a test can break it on purpose).
function p3Lha0(name, method, packed, original, crc) {
  const nm = Buffer.from(name, 'latin1');
  const h = Buffer.alloc(24 + nm.length);
  h.write(method, 2, 'latin1');
  h.writeUInt32LE(packed.length, 7);
  h.writeUInt32LE(original.length, 11);
  h[19] = 0x20; h[20] = 0; h[21] = nm.length;
  nm.copy(h, 22);
  h.writeUInt16LE(crc, 22 + nm.length);
  h[0] = h.length - 2;
  let sum = 0;
  for (let i = 2; i < h.length; i++) sum = (sum + h[i]) & 255;
  h[1] = sum;
  return Buffer.concat([h, packed]);
}

async function p3Lha() {
  const S = await import('./build-tracker-samples.mjs');
  assert.equal(S.crc16(Buffer.from('123456789', 'latin1')), 0xbb3d);
  // Hand-assembled -lh5- stream: T tree {2:'0', 4:'1'}, C tree a/b/c/262 at 2 bits, P tree single symbol 2;
  // codes a, b, c, then a match of length 9 at distance 3.
  const packed = Buffer.from('0004280530713791d021b0', 'hex');
  const text = Buffer.from('abcabcabcabc', 'latin1');
  assert.equal(Buffer.from(S.decodeLzh(packed, '-lh5-', text.length)).toString('latin1'), 'abcabcabcabc');
  const four = Buffer.from([1, 2, 3, 4]);
  const arc = Buffer.concat([p3Lha0('ST-01\\bass1', '-lh5-', packed, text, S.crc16(text)), p3Lha0('ST-01\\raw', '-lh0-', four, four, S.crc16(four)), Buffer.from([0])]);
  const members = S.readLha(arc);
  assert.deepEqual(members.map((m) => [m.path, m.dir, Buffer.from(m.data).toString('hex')]), [['ST-01/bass1', false, text.toString('hex')], ['ST-01/raw', false, '01020304']]);
  assert.throws(() => S.readLha(Buffer.concat([p3Lha0('x', '-lh5-', packed, text, S.crc16(text) ^ 1), Buffer.from([0])])), /CRC mismatch/);
  // Member conversion: folders and icons are skipped, IFF keeps its loop and rate, headerless files are RAW.
  const iff = p3Iff([['VHDR', p3Vhdr(4, 4, 8363, 1, 0, 0x10000)], ['BODY', Uint8Array.of(1, 2, 3, 4, 5, 6, 7, 8)]]);
  const conv = S.convertMembers([
      { path: 'ST-01/', dir: true, data: new Uint8Array(0) },
      { path: 'ST-01/disk.info', dir: false, data: Uint8Array.of(0xe3, 0x10, 0, 1) },
      { path: 'ST-01/Snare', dir: false, data: Uint8Array.of(9, 250, 3) },
      { path: 'ST-01/bass1', dir: false, data: iff }
  ]);
  assert.deepEqual(conv.map((s) => [s.name, s.pcm.length, s.loopStart, s.loopLength, s.rate]), [['bass1', 8, 4, 4, 8363], ['Snare', 3, 0, 2, 8287]]);
}

async function p3RenderRate() {
  const { createContext, runInContext } = await import('node:vm');
  const { webcrypto } = await import('node:crypto');
  const rates = [];
  class Stop extends Error {}
  class RecordingOffline { constructor(channels, frames, rate) { rates.push(rate); throw new Stop('stop'); } }
  const sb = { console, crypto: webcrypto, TextEncoder, performance, setTimeout, clearTimeout, AudioContext: class {}, OfflineAudioContext: RecordingOffline };
  sb.globalThis = sb; sb.window = sb; sb.self = sb;
  const cx = createContext(sb);
  for (const f of ['ui/js/vendor/synth-studio/gm-data.js', 'ui/js/desktop/apps/synth-studio-presets.js', 'ui/js/desktop/apps/synth-studio-voices.js',
    'ui/js/desktop/apps/synth-studio-fx.js', 'ui/js/desktop/apps/synth-studio-audio.js']) runInContext(fs.readFileSync(f, 'utf8'), cx, { filename: f });
  const project = { tempo: 120, ppq: 480, tracks: [{ id: 'r', instrument: 'lead-square', clips: [{ start: 0, length: 960, notes: [{ pitch: 60, start: 0, duration: 960, velocity: 0.9 }] }] }] };
  for (const opts of [{ sampleRate: 16574 }, undefined, { sampleRate: 5 }]) {
    await sb.SynthStudioAudio.renderWav(project, opts).then(() => assert.fail('renderWav should stop in the fake context'), (e) => assert.ok(e instanceof Stop, String(e)));
  }
  assert.deepEqual(rates, [16574, 44100, 44100]);
}

async function p3SamplesWiring() {
  const { createContext, runInContext } = await import('node:vm');
  const sb = { console, AbortController };
  sb.window = sb; sb.globalThis = sb;
  const cx = createContext(sb);
  for (const f of ['synth-studio-tracker-sample-codecs.js', 'synth-studio-tracker-sample-browser.js', 'synth-studio-tracker-samples.js']) {
      runInContext(fs.readFileSync('ui/js/desktop/apps/' + f, 'utf8'), cx, { filename: f });
  }
  const tabs = [], rootEvents = [], off = () => {};
  const viewCtx = {
      tr: (k) => k, esc: (s) => String(s), signal: new AbortController().signal, notice() {}, confirm: async () => true,
      readonly: () => false, blocked: () => false, root: { addEventListener: (type) => rootEvents.push(type), removeEventListener() {} },
      host: { ASSETS: { st: '/js/vendor/tracker/st/' }, versioned: (u) => u }, files: {},
      ensureLive: async () => null, live: () => null, editor: () => null, apply: () => false,
      selection: { get: () => ({ sample: 1 }), set() {}, on: () => off },
      drawer: { addTab: (t) => tabs.push(t) }, toolbar: { addAction() {} },
      view: () => 'editor', setView() {}, openBytes() {}, on: () => off
  };
  const inst = sb.SynthStudioTrackerSamples.create(viewCtx);
  assert.deepEqual(tabs.map((t) => t.id), ['samples-editor', 'samples-browser']);
  assert.ok(tabs.every((t) => typeof t.render === 'function' && t.label));
  assert.ok(rootEvents.includes('dragover') && rootEvents.includes('drop'));
  inst.dispose();
  const bundles = fs.readFileSync('scripts/build-ui-bundles.js', 'utf8');
  const order = ['synth-studio-tracker-sample-codecs.js', 'synth-studio-tracker-sample-browser.js', 'synth-studio-tracker-samples.js', 'synth-studio-tracker.js']
      .map((f) => bundles.indexOf("'ui/js/desktop/apps/" + f + "'"));
  assert.ok(order.every((v, i) => v > 0 && (i === 0 || v > order[i - 1])), 'tracker bundle order: codecs, browser, samples, then the panel');
  const bundle = fs.readFileSync('ui/js/desktop/bundles/synth-studio-tracker.bundle.js', 'utf8');
  assert.ok(bundle.includes('SynthStudioTrackerSampleCodecs') && bundle.includes('SynthStudioTrackerSamples ='), 'the bundle carries the sample modules');
}

// ---- plan 4: player ----
function p4LoadHost() {
  globalThis.SynthStudioTrackerAbi = Abi;
  globalThis.SynthStudioTrackerModel = loadUmd('ui/js/desktop/apps/synth-studio-tracker-model.js');
  const api = loadUmd('ui/js/desktop/apps/synth-studio-tracker-host.js');
  return Object.keys(api).length ? api : globalThis.SynthStudioTrackerHost;
}

async function p4DetectEngines() {
  const Host = p4LoadHost();
  const eng = await loadEngine('openmpt');
  const probe = (b) => eng.probe(b);
  const mod = buildTestMod();
  const ahx = buildTestAhx();
  assert.deepEqual(await Host.detectEngines(mod, 'smoke.mod', { probe }), ['openmpt', 'uade'], 'MOD goes to libopenmpt, UADE as the fallback');
  assert.deepEqual(await Host.detectEngines(ahx, 'tk.ahx', { probe }), ['hvl'], 'AHX goes to HivelyTracker');
  assert.deepEqual(await Host.detectEngines(NOT_A_MODULE, 'junk.bin', { probe }), ['uade'], 'everything else goes to UADE');
  const down = () => { throw new Error('renderer down'); };
  assert.deepEqual(await Host.detectEngines(mod, 'smoke.mod', { probe: down }), ['openmpt', 'uade'], 'a probe failure still tries libopenmpt, then UADE');
  assert.deepEqual(await Host.detectEngines(ahx, 'tk.ahx', { probe: down }), ['hvl'], 'a probe failure keeps the HVL magic');
  assert.deepEqual(Host.chooseEngines(-1, ahx, 'tk.ahx'), ['hvl'], 'want-more-data counts as no libopenmpt match');
  await Host.detectEngines(mod, 'smoke.mod', { probe: (b) => { b.fill(0); return 1; } });
  assert.equal(mod[1080], 77, 'the probe gets a copy, the caller keeps its bytes');
}

function p4LoadPlayer() {
  globalThis.SynthStudioTrackerAbi = Abi;
  const api = loadUmd('ui/js/desktop/apps/synth-studio-tracker-player.js');
  return Object.keys(api).length ? api : globalThis.SynthStudioTrackerPlayer;
}

function p4PlayerHelpers() {
  const P = p4LoadPlayer();
  const H = P.helpers;
  assert.equal(typeof P.create, 'function');
  assert.equal(P.MAX_SECONDS, 900);
  assert.equal(H.formatTime(0), '0:00');
  assert.equal(H.formatTime(75.4), '1:15');
  assert.equal(H.formatTime(3725), '62:05');
  assert.equal(H.formatTime(-1), '--:--');
  const manifest = { engines: { openmpt: { extensions: ['mod', 'XM', 'it'] }, hvl: { extensions: ['ahx', 'hvl', 'thx'] } } };
  assert.deepEqual(H.manifestExtensions(manifest), ['ahx', 'hvl', 'it', 'mod', 'thx', 'xm']);
  assert.equal(H.uploadAccept(manifest), '.ahx,.hvl,.it,.mod,.thx,.xm');
  assert.deepEqual(H.manifestExtensions(null), []);
  const sel = H.splitSelection([{ name: 'smpl.song' }, { name: 'Song.MOD' }, { name: 'notes.txt' }], ['mod']);
  assert.equal(sel.main.name, 'Song.MOD');
  assert.deepEqual(sel.companions.map((f) => f.name), ['smpl.song', 'notes.txt']);
  assert.equal(H.splitSelection([{ name: 'a.bin' }, { name: 'b.bin' }], ['mod']).main.name, 'a.bin');
  assert.equal(H.splitSelection([{ name: 'smpl.x' }, { name: 'mdat.x' }], ['mdat']).main.name, 'mdat.x');
  assert.equal(H.splitSelection([], ['mod']).main, null);
  const C = Abi.CTL;
  assert.deepEqual(H.ctlPairs('openmpt', { loop: false, filter: 2, separation: 150 }), [[C.AMIGA_FILTER, 2], [C.STEREO_SEPARATION, 150]]);
  assert.deepEqual(H.ctlPairs('hvl', { loop: true, filter: 2, separation: 150 }), [[C.STEREO_SEPARATION, 150]]);
  assert.equal(H.exportName('Song.MOD', 0, 1), 'Song.wav');
  assert.equal(H.exportName('mdat.tune', 2, 5), 'mdat-3.wav');
}

function p4PanelWiring() {
  const read = (f) => fs.readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
  const panel = read('ui/js/desktop/apps/synth-studio-tracker.js');
  assert.match(panel, /SynthStudioTrackerPlayer/, 'the panel creates the player when its global exists');
  assert.match(panel, /beforePlay\s*[:,]/, 'the ViewContext exposes beforePlay');
  const bundles = read('scripts/build-ui-bundles.js');
  const player = bundles.indexOf("'ui/js/desktop/apps/synth-studio-tracker-player.js'");
  const panelAt = bundles.indexOf("'ui/js/desktop/apps/synth-studio-tracker.js'");
  assert.ok(player > 0 && panelAt > player, 'the player sits directly before the panel in the tracker bundle');
}

function p4I18nKeys() {
  const src = fs.readFileSync('ui/js/desktop/apps/synth-studio-tracker-player.js', 'utf8');
  const keys = [...new Set([...src.matchAll(/'(tk_pl_[a-z0-9_]+)'/g)].map((m) => m[1]))];
  assert.equal(keys.length, 44, 'player i18n keys: ' + keys.join(','));
  for (const lang of ['cs', 'da', 'de', 'el', 'en', 'es', 'fr', 'hi', 'it', 'ja', 'nl', 'no', 'pl', 'pt', 'sv', 'zh']) {
    const words = JSON.parse(fs.readFileSync('ui/lang/desktop/' + lang + '.json', 'utf8'));
    for (const k of keys) assert.ok(String(words['synthStudio.' + k] || '').trim(), lang + ' lacks synthStudio.' + k);
  }
}

async function p3FitLoopBig() {
  const C = loadUmd('ui/js/desktop/apps/synth-studio-tracker-sample-codecs.js');
  const len = 2 ** 32;
  const r = C.fitLoop(2 ** 31 + 10, 20, len);
  assert.ok(r.loopStart >= 0 && r.loopStart <= len && r.loopStart % 2 === 0, 'fitLoop keeps a >= 2^31 loop start non-negative: ' + r.loopStart);
  const r2 = C.fitLoop(2 ** 31, 2 ** 31 + 4, 2 ** 31 + 100);
  assert.ok(r2.loopStart >= 0 && r2.loopStart + r2.loopLength <= 2 ** 31 + 100, 'fitLoop bounds a huge loop inside the sample');
}

// ---- plan 6: loudness meter, demo modules, Arrange clip helpers -----------------------------
async function p6Loudness() {
  const { integratedLoudness, truePeakDb } = await import('./tracker-demos/lib.mjs');
  const rate = 44100;
  const amp = Math.pow(10, -23 / 20);
  const tone = new Float64Array(rate * 10);
  for (let i = 0; i < tone.length; i++) tone[i] = amp * Math.sin(2 * Math.PI * 1000 * i / rate);
  const lufs = integratedLoudness([tone, tone], rate);
  assert.ok(Math.abs(lufs + 23) < 0.1, 'stereo 1 kHz sine at -23 dBFS reads ' + lufs.toFixed(3) + ' LUFS');
  const tp = truePeakDb([tone, tone]);
  assert.ok(Math.abs(tp + 23) < 0.1, 'true peak ' + tp.toFixed(3) + ' dBTP');
}

// ---- plan 5: uade ----
let p5Module = null;
// A fresh UADE instance with the eagleplayer bundle (one instance holds one libuade state).
function p5Fresh() {
  if (!p5Module) p5Module = new WebAssembly.Module(fs.readFileSync(VENDOR + 'uade.wasm'));
  const eng = Abi.instantiateSync(p5Module);
  const h = eng.create(44100);
  eng.addFile(h, 'uade-players.bin', fs.readFileSync(VENDOR + 'uade-players.bin'));
  return { eng, h };
}

// Plan 1's buildTestAhx with `positions` copies of its one position (about 0.5 s each).
function p5Ahx(positions) {
  const b = buildTestAhx();
  const head = Array.from(b.subarray(0, 14));
  const off = 52 + 8 * positions;
  head[4] = off >> 8; head[5] = off & 255; head[6] = 0x80 | (positions >> 8); head[7] = positions & 255;
  const pos = [];
  for (let i = 0; i < positions; i++) pos.push(...b.subarray(14, 22));
  return Uint8Array.from([...head, ...pos, ...b.subarray(22)]);
}

// TFMX song data (mdat.*) that UADE's magic detects as TFMX 1.5; the TFMX player then asks for smpl.*.
function p5TfmxMdat() {
  const b = new Uint8Array(2048);
  const head = 'TFMX-SONG by';
  for (let i = 0; i < head.length; i++) b[i] = head.charCodeAt(i);
  // Check2 of the TFMX player also wants even, positive track-step offsets at 1536 and 2044.
  b[1536 + 2] = 0x06; b[1536 + 3] = 0x08; // 1544
  b[2044 + 2] = 0x06; b[2044 + 3] = 0x10; // 1552
  return b;
}

async function p5UadeSmoke() {
  const { eng, h } = p5Fresh();
  assert.equal(eng.name, 'uade');
  const ext = eng.string(0, Abi.STR.EXTENSIONS).split(';');
  assert.ok(ext.includes('ahx') && ext.includes('mdat') && ext.includes('cust'), 'eagleplayer.conf prefixes: ' + ext.length);
  const song = p5Ahx(128);
  eng.setFilename(h, 'AHX.tktest');
  eng.load(h, song, 0);
  const info = Abi.readInfo(eng, h);
  assert.deepEqual([info.engine, info.channels, info.duration, info.seekable, info.editable], ['uade', 4, -1, false, false]);
  assert.ok(info.tracker && info.type, 'player ' + info.tracker + ', type ' + info.type);
  assert.deepEqual(info.missing, []);
  eng.setPlaying(h, true);
  const a = renderSeconds(eng, h, 2, 44100);
  assert.ok(rms(a) > 0.005, 'uade rms ' + rms(a));
  assert.ok(eng.vu(h, 4).some((v) => v > 0), 'uade vu');
  eng.load(h, song, 0);
  eng.setPlaying(h, true);
  assert.equal(sha256(renderSeconds(eng, h, 2, 44100)), sha256(a), 'reloading the same song renders the same samples');
  assert.throws(() => eng.seekSeconds(h, 1), (e) => e.code === Abi.ERR.UNSUPPORTED);
  assert.throws(() => eng.load(h, song, Abi.LOAD.EDITOR), (e) => e.code === Abi.ERR.NOT_EDITABLE);
  eng.setCtl(h, Abi.CTL.LOOP, 0);
  eng.setCtl(h, Abi.CTL.MAX_SECONDS, 3);
  eng.load(h, song, 0);
  eng.setPlaying(h, true);
  let total = 0, frames;
  do { frames = eng.render(h, 4096).frames; total += frames; } while (frames === 4096 && total < 44100 * 10);
  assert.ok(eng.isEnded(h) && total === 3 * 44100, 'LOOP=0 stops at MAX_SECONDS, frames ' + total);
  eng.setFilename(h, 'junk.bin');
  assert.throws(() => eng.load(h, NOT_A_MODULE, 0), (e) => e.code === Abi.ERR.FORMAT);
  eng.destroy(h);
}

async function p5CompanionFiles() {
  const { eng, h } = p5Fresh();
  const mdat = p5TfmxMdat();
  const missing = () => eng.string(h, Abi.STR.MISSING_FILES).split('\n');
  eng.setFilename(h, 'mdat.tktest');
  try { eng.load(h, mdat, 0); } catch (err) { assert.equal(err.code, Abi.ERR.FORMAT); }
  assert.ok(missing().includes('smpl.tktest'), 'the TFMX player asks for smpl.tktest: ' + missing().join(','));
  eng.clearFiles(h);
  eng.addFile(h, 'SMPL.TKTEST', new Uint8Array(1024));
  eng.setFilename(h, 'mdat.tktest');
  try { eng.load(h, mdat, 0); } catch (err) { assert.equal(err.code, Abi.ERR.FORMAT); }
  assert.ok(!missing().includes('smpl.tktest'), 'a companion added by name is found case-insensitively');
  eng.clearFiles(h);
  eng.setFilename(h, 'AHX.tktest');
  eng.load(h, p5Ahx(128), 0);
  assert.equal(Abi.readInfo(eng, h).engine, 'uade', 'clearFiles keeps the eagleplayer bundle');
  eng.destroy(h);
}

function p5Unzip(buf) {
  const out = new Map();
  const eocd = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  assert.ok(eocd > 0, 'zip end record');
  let p = buf.readUInt32LE(eocd + 16);
  for (let i = buf.readUInt16LE(eocd + 10); i > 0; i--) {
    const nl = buf.readUInt16LE(p + 28), size = buf.readUInt32LE(p + 20), lo = buf.readUInt32LE(p + 42);
    assert.equal(buf.readUInt16LE(p + 10), 0, 'stored entries only');
    const data = lo + 30 + buf.readUInt16LE(lo + 26) + buf.readUInt16LE(lo + 28);
    out.set(buf.toString('utf8', p + 46, p + 46 + nl), buf.subarray(data, data + size));
    p += 46 + nl + buf.readUInt16LE(p + 30) + buf.readUInt16LE(p + 32);
  }
  return out;
}

function p5SourcesZip() {
  const manifest = JSON.parse(fs.readFileSync(VENDOR + 'manifest.json', 'utf8'));
  assert.ok(manifest.engines.uade && manifest.files['uade-players.bin'] && manifest.files['sources.zip'], 'manifest lists the UADE artefacts');
  const zip = p5Unzip(fs.readFileSync(VENDOR + 'sources.zip'));
  for (const name of ['README-SOURCES.txt', 'uade/COPYING.GPL', 'uade/src/newcpu.c', 'uade/amigasrc/score/score', 'bencodetools/bencode.c',
    'aurago/scripts/build-tracker-vendor.mjs', 'aurago/tools/tracker-wasm/patches/uade-3.05.json', 'aurago/tools/tracker-wasm/glue/uade_glue.c']) {
    assert.ok(zip.has(name), 'sources.zip has ' + name);
  }
  assert.ok(!zip.get('uade/src/uade.c').toString('latin1').includes('tk_uade_request_file'), 'UADE ships unpatched; the patch file applies it');
  assert.ok(![...zip.keys()].some((k) => k.startsWith('uade/players/')), 'eagleplayer binaries ship once, in uade-players.bin');
}

async function p6Demos() {
  const { renderWav, sha256: hashOf } = await import('./tracker-demos/lib.mjs');
  const Model = loadUmd('ui/js/desktop/apps/synth-studio-tracker-model.js');
  const dir = 'ui/js/desktop/apps/tracker-demos/';
  const list = JSON.parse(fs.readFileSync(dir + 'demos.json', 'utf8'));
  assert.equal(list.length, 7, 'seven demos');
  assert.deepEqual(list.map((d) => d.channels).sort(), [4, 4, 4, 4, 4, 8, 8], 'five 4-channel songs and two 8-channel songs');
  const mods = fs.readdirSync(dir).filter((f) => f.endsWith('.mod')).sort();
  assert.deepEqual(mods, list.map((d) => d.file).sort(), 'demos.json lists exactly the shipped modules');
  const eng = await loadEngine('openmpt');
  for (const d of list) {
      const bytes = new Uint8Array(fs.readFileSync(dir + d.file));
      assert.ok(d.title && d.style, d.file + ' has a title and a style');
      assert.ok(bytes.length > 1084 && bytes.length <= 1024 * 1024, d.file + ' size ' + bytes.length);
      const song = Model.parse(bytes);
      assert.equal(song.channels, d.channels, d.file + ' channels');
      assert.equal(song.name, d.title, d.file + ' song name');
      assert.equal(Buffer.compare(Buffer.from(Model.serialize(song)), Buffer.from(bytes)), 0, d.file + ' parse/serialize round trip');
      assert.ok(Math.abs(d.lufs + 16) <= 1 && d.truePeak <= -1, d.file + ' loudness gate');
      assert.equal(hashOf(renderWav(eng, bytes).wav), d.sha256Render, d.file + ' render golden');
  }
}

async function p5WorkerDiscover() {
const Host = p2aLoad('host');
const restore = p2aSwap({
    fetch: async (url) => new Response(fs.readFileSync('ui' + String(url).split('?')[0])),
    Worker: P2aFakeWorker
});
const rend = Host.renderer();
try {
    assert.deepEqual(await rend.discover({ bytes: p5TfmxMdat(), name: 'mdat.tktest', files: [] }), ['smpl.tktest', 'SMPL.set'], 'TFMX names its alternatives too');
    assert.deepEqual(await rend.discover({ bytes: p5TfmxMdat(), name: 'mdat.tktest', files: [{ name: 'Smpl.TkTest', bytes: new Uint8Array(1024) }] }), []);
    const r = await rend.render({ engine: 'uade', bytes: p5Ahx(128), name: 'AHX.tktest', files: [], maxSeconds: 2 });
    assert.deepEqual([r.frames, r.rate, r.info.engine], [2 * 44100, 44100, 'uade']);
    assert.ok(Buffer.from(r.wav).subarray(44).some((x) => x !== 0), 'the UADE WAV is not silent');
} finally {
    rend.close();
    restore();
}
}

async function p5Worklet() {
const posted = [];
const registered = {};
const restore = p2aSwap({
    AudioWorkletProcessor: class { constructor() { this.port = { onmessage: null, postMessage: (m) => posted.push(m) }; } },
    registerProcessor: (name, cls) => { registered[name] = cls; },
    sampleRate: 44100,
    SynthStudioTrackerAbi: Abi
});
try {
    new Function(fs.readFileSync(P2A_DIR + 'worklet.js', 'utf8'))();
    const p = new registered['aurago-tracker']({});
    const send = (d) => p.port.onmessage({ data: d });
    send({ type: 'init', bytes: fs.readFileSync(VENDOR + 'uade.wasm'), engine: 'uade', extra: fs.readFileSync(VENDOR + 'uade-players.bin') });
    assert.equal((posted.find((m) => m.type === 'ready') || {}).engine, 'uade', 'worklet init with the eagleplayer bundle');
    send({ type: 'load', id: 1, bytes: p5Ahx(128).buffer, flags: 0, name: 'AHX.tktest', files: [], play: true });
    const loaded = posted.find((m) => m.type === 'loaded' && m.id === 1);
    assert.ok(loaded && loaded.ok && loaded.info.engine === 'uade', 'UADE loads in the worklet');
    const L = new Float32Array(128), R = new Float32Array(128);
    let s = 0;
    for (let q = 0; q < 400; q++) {
        L.fill(0); R.fill(0);
        p.process([], [[L, R]]);
        for (let i = 0; i < 128; i++) s += L[i] * L[i] + R[i] * R[i];
    }
    assert.ok(Math.sqrt(s / (400 * 256)) > 0.005, 'the worklet plays the UADE song');
} finally {
    restore();
}
}

async function p5Companions() {
const U = loadUmd('ui/js/desktop/apps/synth-studio-tracker-uade.js');
const api = Object.keys(U).length ? U : globalThis.SynthStudioTrackerUade;
const calls = [];
const smpl = { name: 'smpl.tktest', bytes: new Uint8Array(4) };
const ctx = (o) => ({
    tr: (k, p) => k + (p ? ':' + JSON.stringify(p) : ''),
    notice: (t) => calls.push(['notice', t]),
    confirm: async (title, text) => { calls.push(['confirm', title, text]); return o.confirm; },
    files: {
        siblings: async (path, names) => { calls.push(['siblings', path, names]); return o.siblings || []; },
        upload: async (q) => { calls.push(['upload', q]); return o.upload || null; }
    },
    host: { renderer: () => ({ discover: async (r) => (r.files.some((f) => f.name.toLowerCase() === 'smpl.tktest') ? [] : ['smpl.tktest']) }) }
});
const req = (path) => ({ bytes: new Uint8Array(8), name: 'mdat.tktest', path, files: [] });
let r = await api.companions(ctx({ siblings: [smpl] }), req('Documents/Synth Studio/mdat.tktest'));
assert.deepEqual([r.files.map((f) => f.name), r.missing], [['smpl.tktest'], []], 'dialog open: the sibling file is used');
assert.deepEqual(calls.find((c) => c[0] === 'siblings').slice(1), ['Documents/Synth Studio/mdat.tktest', ['smpl.tktest']]);
assert.ok(!calls.some((c) => c[0] === 'confirm'), 'no upload prompt when the folder has the file');
assert.ok(calls.some((c) => c[0] === 'notice' && c[1] === 'tk_uade_found:{"files":"smpl.tktest"}'));
calls.length = 0;
r = await api.companions(ctx({ confirm: true, upload: [{ name: 'SMPL.TKTEST', bytes: new Uint8Array(4) }, { name: 'notes.txt', bytes: new Uint8Array(1) }] }), req(''));
assert.deepEqual([r.files.map((f) => f.name), r.missing], [['smpl.tktest'], []], 'upload: the requested file is taken under its requested name');
assert.deepEqual(calls.find((c) => c[0] === 'confirm').slice(1), ['tk_uade_upload_title', 'tk_uade_upload_text:{"files":"smpl.tktest"}']);
calls.length = 0;
r = await api.companions(ctx({ confirm: false }), req(''));
assert.deepEqual([r.files, r.missing], [[], ['smpl.tktest']], 'declined: the name stays missing');
assert.ok(!calls.some((c) => c[0] === 'upload'), 'no upload after a decline');
r = await api.companions(ctx({ siblings: [{ name: 'smpl.tktest', bytes: new Uint8Array(api.MAX_COMPANION_BYTES + 1) }] }), req('Documents/Synth Studio/mdat.tktest'));
assert.deepEqual([r.files, r.missing], [[], ['smpl.tktest']], 'a found file over the byte budget is not merged');
}

function p5PlayerHook() {
const player = fs.readFileSync('ui/js/desktop/apps/synth-studio-tracker-player.js', 'utf8');
assert.ok(player.includes("if (e === 'uade' && root.SynthStudioTrackerUade) companions = (await root.SynthStudioTrackerUade.companions(v, {"), 'the player collects UADE companions before the Worker check');
const bundles = fs.readFileSync('scripts/build-ui-bundles.js', 'utf8');
const uade = bundles.indexOf("'ui/js/desktop/apps/synth-studio-tracker-uade.js'");
const playerAt = bundles.indexOf("'ui/js/desktop/apps/synth-studio-tracker-player.js'");
assert.ok(uade > 0 && playerAt > uade, 'the companion module sits before the player in the tracker bundle');
}

async function p6Clips() {
  const Model = loadUmd('ui/js/desktop/apps/synth-studio-tracker-model.js');
  globalThis.SynthStudioTrackerModel = Model;
  globalThis.SynthStudioTrackerAbi = Abi;
  const Host = loadUmd('ui/js/desktop/apps/synth-studio-tracker-host.js');
  const song = Model.emptySong({ channels: 4 });
  const bytes = Model.serialize(song);
  const b64 = Buffer.from(bytes).toString('base64');
  const clip = (audio) => ({ id: 'c1', audio });
  const tk = clip({ kind: 'tracker', song: b64, mode: 'song', start: 0, end: 1, frames: 10 });
  assert.equal(Host.clipKey(tk), 'tracker|song|0|1|' + b64, 'clipKey of a tracker clip');
  assert.equal(Host.clipKey(clip({ kind: 'rb338', song: b64, mode: 'song', start: 0, end: 768, frames: 10 })), '', 'clipKey ignores other kinds');
  const s = Host.arrangeRequest(bytes, 'song', 0);
  assert.equal(s.engine, 'openmpt');
  assert.equal(s.flags, Abi.LOAD.EDITOR, 'clips render like the editor');
  assert.equal(s.maxSeconds, 900);
  assert.equal(s.speed, undefined);
  assert.equal(Buffer.compare(Buffer.from(s.bytes), Buffer.from(bytes)), 0, 'song clips render the module itself');
  const p = Host.arrangeRequest(bytes, 'pattern', 0);
  const ps = Model.patternSong(song, 0);
  assert.equal(Buffer.compare(Buffer.from(p.bytes), Buffer.from(Model.serialize(ps.song))), 0, 'pattern clips render patternSong');
  assert.equal(p.speed, ps.speed);
  assert.equal(p.bpm, ps.bpm);
  assert.equal(typeof Host.audioBufferOfWav, 'function');
  assert.equal(Host.clips.buffer(tk), null, 'an empty cache has no buffer');
  assert.equal(Host.clips.failed(tk), false);
  // A second prepare() of a clip that is still rendering waits for that render.
  let release;
  const gate = new Promise((res) => { release = res; });
  class SlowWorker {
    postMessage(m) {
      const reply = (d) => setImmediate(() => this.onmessage && this.onmessage({ data: d }));
      if (m.type === 'init') reply({ type: 'ready' });
      else if (m.type === 'engine') reply({ type: 'engineReady', engine: m.engine });
      else if (m.type === 'render') gate.then(() => reply({ type: 'rendered', id: m.id, wav: new ArrayBuffer(44 + 16), frames: 4, rate: 44100 }));
    }
    terminate() {}
  }
  const restore = p2aSwap({
    Worker: SlowWorker,
    AudioBuffer: globalThis.AudioBuffer || class { constructor(o) { this.ch = [new Float32Array(o.length), new Float32Array(o.length)]; } getChannelData(i) { return this.ch[i]; } },
    fetch: async () => ({ ok: true, arrayBuffer: async () => new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]).buffer })
  });
  try {
    const proj = { tracks: [{ clips: [tk] }] };
    const first = Host.clips.prepare(proj);
    let secondDone = false;
    const second = Host.clips.prepare(proj).then(() => { secondDone = true; });
    await new Promise((res) => setTimeout(res, 30));
    assert.equal(secondDone, false, 'the second prepare waits while the render is in flight');
    release();
    await second;
    assert.ok(Host.clips.buffer(tk), 'the buffer is cached when the second prepare resolves');
    await first;
  } finally {
    Host.clips.close();
    restore();
  }
  // A failed render is retried by the next prepare() (undo/redo, export, window open).
  Host.renderer().close(); // the previous block's renderer still holds its worker
  let renders = 0;
  class FlakyWorker {
    postMessage(m) {
      const reply = (d) => setImmediate(() => this.onmessage && this.onmessage({ data: d }));
      if (m.type === 'init') reply({ type: 'ready' });
      else if (m.type === 'engine') reply({ type: 'engineReady', engine: m.engine });
      else if (m.type === 'render') {
        renders++;
        if (renders === 1) reply({ type: 'failed', id: m.id, code: 'render_failed' });
        else reply({ type: 'rendered', id: m.id, wav: new ArrayBuffer(44 + 16), frames: 4, rate: 44100 });
      }
    }
    terminate() {}
  }
  const restoreFlaky = p2aSwap({
    Worker: FlakyWorker,
    AudioBuffer: globalThis.AudioBuffer || class { constructor(o) { this.numberOfChannels = 2; this.length = o.length; this.ch = [new Float32Array(o.length), new Float32Array(o.length)]; } getChannelData(i) { return this.ch[i]; } },
    fetch: async () => ({ ok: true, status: 200, arrayBuffer: async () => new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]).buffer, json: async () => ({}), text: async () => '' })
  });
  try {
    const proj = { tracks: [{ clips: [tk] }] };
    await Host.clips.prepare(proj, null, 'w1');
    assert.equal(Host.clips.failed(tk), true, 'the first render failed');
    await Host.clips.prepare(proj, null, 'w1');
    assert.equal(Host.clips.failed(tk), false, 'a failed clip is not failed after the next prepare');
    assert.ok(Host.clips.buffer(tk), 'a failed clip is rendered again by the next prepare');
    assert.equal(renders, 2, 'exactly one retry');
  } finally {
    Host.clips.close();
    restoreFlaky();
  }
  // Deleted clips are pruned: same checks as scripts/test-synth-studio-rb338.mjs.
  await p6PruneChecks(Host.clips, (i) => clip({ kind: 'tracker', song: b64, mode: 'pattern', start: i, end: i + 1, frames: 10 }));
}

// Clip cache pruning; `mk(i)` makes a distinct clip, any object stands in for an AudioBuffer.
async function p6PruneChecks(clips, mk) {
  assert.equal(clips.KEEP_UNUSED, 4);
  const has = (x) => !!clips.buffer(x);
  const c = Array.from({ length: 7 }, (_, i) => mk(i));
  const e = [mk(20), mk(21)];
  const releaseA = clips.retain('a');
  const releaseB = clips.retain('b');
  c.forEach((x, i) => clips.put(x, { n: i }, 'a'));
  await clips.prepare({ tracks: [{ clips: [c[6]] }] }, null, 'a');
  assert.deepEqual(c.map(has), [false, false, true, true, true, true, true], 'deleted clips beyond the four most recently used are dropped');
  clips.put(c[2], { n: 2 }, 'b');
  await clips.prepare({ tracks: [] }, null, 'a');
  e.forEach((x, i) => clips.put(x, { n: 20 + i }, 'a'));
  await clips.prepare({ tracks: [] }, null, 'a');
  assert.deepEqual([...c, ...e].map(has), [false, false, true, false, false, true, true, true, true], 'a clip another window uses stays; the oldest unused ones go');
  releaseB();
  assert.deepEqual([...c, ...e].map(has), [false, false, true, false, false, false, true, true, true], 'closing a window forgets its clips');
  releaseA();
  assert.ok(![...c, ...e].some(has), 'the last release clears the cache');
}

function p5I18nKeys() {
const src = fs.readFileSync('ui/js/desktop/apps/synth-studio-tracker-uade.js', 'utf8');
const keys = [...new Set([...src.matchAll(/'(tk_uade_[a-z0-9_]+)'/g)].map((m) => m[1]))].sort();
assert.deepEqual(keys, ['tk_uade_found', 'tk_uade_upload_text', 'tk_uade_upload_title']);
for (const lang of ['cs', 'da', 'de', 'el', 'en', 'es', 'fr', 'hi', 'it', 'ja', 'nl', 'no', 'pl', 'pt', 'sv', 'zh']) {
    const words = JSON.parse(fs.readFileSync('ui/lang/desktop/' + lang + '.json', 'utf8'));
    for (const k of keys) {
        const text = String(words['synthStudio.' + k] || '');
        assert.ok(text.trim(), lang + ' lacks synthStudio.' + k);
        if (k !== 'tk_uade_upload_title') assert.ok(text.includes('{files}'), lang + ' synthStudio.' + k + ' keeps {files}');
    }
}
}

async function closeGuardWiring() {
  const norm = (f) => fs.readFileSync(f, 'utf8').split(String.fromCharCode(13, 10)).join(String.fromCharCode(10));
  const app = norm('ui/js/desktop/apps/synth-studio.js');
  assert.ok(app.includes('const sessionKey = () => ctx.sessionKey || ctx.state?.windows?.get(id)?.sessionKey || id;'), 'tracker drafts use the session key');
  assert.ok(/SynthStudioTracker\.create\(workspace\.tracker, \{\n[^\n]*windowId: sessionKey\(\)/.test(app), 'the tracker gets the session key as windowId');
  assert.ok(app.includes('tracker.guardClose()'), 'the close guard consults the tracker');
  assert.ok(norm('ui/js/desktop/apps/synth-studio-tracker.js').includes('tk_close_confirm'));
}

async function main() {
    abiUnit();
    await openmptSmoke();
    await openmptEdit();
    await hvlSmoke();
    await p2aModel();
    await p2aEditor();
    await p2aWorker();
    await p2aWorkerBootFail();
    await p2aWorklet();
    await p2aFiles();
    await p2bKeys();
    await p3Codecs();
    await p3Lha();
    await p3RenderRate();
  await p3SamplesWiring();
    await p4DetectEngines();
    await p4PlayerHelpers();
    await p4PanelWiring();
    await p4I18nKeys();
    await p3FitLoopBig();
    await p6Loudness();
    await p5UadeSmoke();
    await p5CompanionFiles();
    await p5SourcesZip();
    await p6Demos();
    await p5WorkerDiscover();
    await p5Worklet();
    await p5Companions();
    await p5PlayerHook();
    await p6Clips();
    await p5I18nKeys();
    await closeGuardWiring();
    console.log('synth-studio-tracker: all checks passed');
}

main().catch((err) => { console.error(err); process.exit(1); });
