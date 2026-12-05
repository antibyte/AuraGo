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

async function main() {
    abiUnit();
    await openmptSmoke();
    await openmptEdit();
    await hvlSmoke();
    console.log('synth-studio-tracker: all checks passed');
}

main().catch((err) => { console.error(err); process.exit(1); });
