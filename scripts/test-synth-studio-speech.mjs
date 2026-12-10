// SPDX-License-Identifier: MIT
// Synth Studio Retro Speech Node tests (plan 0 section 5): one async section per plan, each called from main().
//   node scripts/test-synth-studio-speech.mjs                 run every section
//   node scripts/test-synth-studio-speech.mjs --pin-goldens   rewrite tools/speech-wasm/goldens.json (plan 1, or after an RS_ENGINE_VERSION bump)
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const VENDOR = path.join(ROOT, 'ui', 'js', 'vendor', 'speech');
const lf = (s) => s.replace(/\r\n/g, '\n');
const readText = (rel) => lf(fs.readFileSync(path.isAbsolute(rel) ? rel : path.join(ROOT, rel), 'utf8'));
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');
const sha1 = (buf) => createHash('sha1').update(buf).digest('hex');
const pcmHash = (f32) => sha256(Buffer.from(f32.buffer, f32.byteOffset, f32.byteLength));

// Loads a UMD file as synth-studio-sid-abi.js is loaded; extraGlobals become parameters of the wrapper.
function loadUmd(relPath, extraGlobals) {
    const names = Object.keys(extraGlobals || {});
    const mod = { exports: {} };
    new Function('module', 'exports', ...names, readText(relPath))(mod, mod.exports, ...names.map((n) => extraGlobals[n]));
    return mod.exports;
}

const throwsCode = (fn, code, label) => assert.throws(fn, (e) => e && e.name === 'RsError' && e.code === code, label + ': want RsError ' + code);

// ---- plan 1: engines --------------------------------------------------------------------------

const P1_ABI = 'ui/js/desktop/apps/synth-studio-speech-abi.js';
let p1Mod = null;

// tools/speech-wasm/measure.mjs: the render and analysis helpers shared with the measurements
async function p1Load() {
    if (!p1Mod) p1Mod = await import(pathToFileURL(path.join(ROOT, 'tools', 'speech-wasm', 'measure.mjs')).href);
    return p1Mod;
}

function p1Vendor(M) {
    for (const [script, ok] of [['scripts/build-speech-vendor.mjs', 'speech vendor check ok'], ['scripts/build-speech-content.mjs', 'speech content check ok']]) {
        const r = spawnSync(process.execPath, [path.join(ROOT, script), '--check'], { cwd: ROOT, encoding: 'utf8', windowsHide: true });
        assert.equal(r.status, 0, script + ' --check failed:\n' + r.stdout + r.stderr);
        assert.ok(r.stdout.includes(ok), script + ' --check printed: ' + r.stdout);
    }
    const m = JSON.parse(readText('ui/js/vendor/speech/manifest.json'));
    assert.equal(m.abiVersion, M.Abi.ABI_VERSION, 'manifest ABI version');
    assert.equal(m.engineVersion, M.Abi.ENGINE_VERSION, 'manifest engine version = SynthStudioSpeechAbi.ENGINE_VERSION');
}

function p1Roms() {
    const sc01 = fs.readFileSync(path.join(VENDOR, 'roms', 'sc01a.bin'));
    const al2 = fs.readFileSync(path.join(VENDOR, 'roms', 'sp0256a-al2.bin'));
    assert.equal(sc01.length, 512, 'sc01a.bin size');
    assert.equal(sha1(sc01), '1d6da90b1807a01b5e186ef08476119a862b5e6d', 'sc01a.bin SHA-1');
    assert.equal(al2.length, 2048, 'sp0256a-al2.bin size');
    assert.equal(sha1(al2), 'e60fcb5fa16ff3f3b69d36c7a6e955744d3feafc', 'sp0256a-al2.bin SHA-1');
}

function p1Abi(M) {
    const A = M.Abi;
    const umd = loadUmd(P1_ABI);
    assert.equal(umd.ABI_VERSION, 1, 'the UMD wrapper exports through module.exports');
    assert.equal(A.ABI_VERSION, 1);
    assert.equal(A.ENGINE_VERSION, 1);
    assert.equal(A.EVENT_BYTES, 40);
    assert.deepEqual({ ...A.CHIP }, { ti99: 1, sc01: 2, al2: 3 });
    assert.equal(A.nativeRate('al2', 0), 10000);
    assert.equal(A.nativeRate('sc01', 12), 80000);
    assert.equal(A.nativeRate('ti99', -12), 4000);

    // packEvents round trip (40-byte records, little-endian)
    const list = [
        { time: 0, kind: A.EV.F0, value: 220.5 },
        { time: 4294967295, kind: A.EV.FRAME, code: 7, p: [10, 0, 40, 16, 16, 8, 8, 8, 8, 8, 4, 4, 4, -3] }
    ];
    const b = A.packEvents(list);
    assert.equal(b.length, 80);
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    assert.equal(dv.getUint32(0, true), 0);
    assert.equal(dv.getUint16(4, true), A.EV.F0);
    assert.equal(dv.getFloat32(8, true), 220.5);
    assert.equal(dv.getUint32(40, true), 4294967295);
    assert.equal(dv.getUint16(44, true), A.EV.FRAME);
    assert.equal(dv.getUint16(46, true), 7);
    for (let k = 0; k < 14; k++) assert.equal(dv.getInt16(52 + 2 * k, true), list[1].p[k], 'p[' + k + ']');
    throwsCode(() => A.packEvents([{ time: -1, kind: 1 }]), A.ERR.ARG, 'time -1');
    throwsCode(() => A.packEvents([{ time: 1.5, kind: 1 }]), A.ERR.ARG, 'time 1.5');
    throwsCode(() => A.packEvents([{ time: 4294967296, kind: 1 }]), A.ERR.ARG, 'time 2^32');
    throwsCode(() => A.packEvents([{ time: 0, kind: 1, p: new Array(15).fill(0) }]), A.ERR.ARG, 'p.length 15');

    // engine errors (ARG, STATE, RANGE)
    const eng = M.loadEngine(), roms = M.loadRoms();
    const err = new A.RsError(A.ERR.STATE, 'x');
    assert.equal(err.name, 'RsError');
    assert.equal(err.code, A.ERR.STATE);
    assert.equal(err.op, 'x');
    throwsCode(() => eng.create('nope'), A.ERR.ARG, 'create nope');
    assert.equal(eng.exports.rs_create(9), A.ERR.ARG, 'rs_create(9)');
    const ti = eng.create('ti99'), sc = eng.create('sc01'), al = eng.create('al2');
    throwsCode(() => eng.loadRom(ti, roms.sc01), A.ERR.STATE, 'a ROM on ti99');
    throwsCode(() => eng.loadRom(al, roms.sc01), A.ERR.ARG, 'a 512-byte ROM on al2');
    throwsCode(() => eng.render(sc, 16), A.ERR.STATE, 'render before the ROM');
    throwsCode(() => eng.setClock(ti, 13), A.ERR.RANGE, 'clock 13');
    eng.loadRom(sc, roms.sc01);
    throwsCode(() => eng.loadRom(sc, roms.sc01), A.ERR.STATE, 'a second ROM');
    assert.equal(eng.play(al, [{ time: 100, kind: A.EV.PHONE, code: 24 }, { time: 200, kind: A.EV.PHONE, code: 0 }]), 2, 'play count');
    assert.equal(eng.get(al, A.GET.PENDING), 2, 'two queued events');
    throwsCode(() => eng.play(al, [{ time: 150, kind: A.EV.PHONE, code: 24 }]), A.ERR.RANGE, 'a time before the last');
    assert.equal(eng.get(al, A.GET.PENDING), 2, 'nothing queued after RANGE');
    throwsCode(() => eng.setClock(al, 2), A.ERR.STATE, 'clock after events');
    throwsCode(() => eng.get(al, 99), A.ERR.ARG, 'unknown key');
    for (const h of [ti, sc, al]) eng.destroy(h);
    throwsCode(() => eng.destroy(al), A.ERR.ARG, 'destroy twice');
    const many = [];
    for (let i = 0; i < 64; i++) many.push(eng.create('ti99'));
    throwsCode(() => eng.create('ti99'), A.ERR.STATE, 'a 65th handle');
    for (const h of many) eng.destroy(h);

    const t = eng.tables();
    assert.deepEqual([t.energy.length, t.pitch.length, t.kbits.length, t.k.length], [16, 64, 10, 320], 'table sizes');
    assert.equal(t.pitch[40], 81, 'CD2501E pitch index 40 (8000 / 81 = 98.77 Hz)');
    assert.deepEqual(Array.from(t.kbits), [5, 5, 4, 4, 4, 4, 4, 3, 3, 3], 'k bit widths');
}

function p1Pitch(M) {
    const eng = M.loadEngine(), roms = M.loadRoms();
    // native pitch (probe: al2 period 92 gives 108.70 Hz, ti99 index 40 gives 98.77 Hz)
    const al2 = M.pitchOf(eng, roms, 'al2', 0), ti99 = M.pitchOf(eng, roms, 'ti99', 0);
    assert.ok(Math.abs(al2 / 108.70 - 1) <= 0.005, 'al2 native f0 ' + al2.toFixed(2) + ' Hz, want 108.70 +-0.5%');
    assert.ok(Math.abs(ti99 / 98.77 - 1) <= 0.005, 'ti99 native f0 ' + ti99.toFixed(2) + ' Hz, want 98.77 +-0.5%');
    // sc01: the native f0 follows the chip formula cclock / ((0xe0 ^ infl << 5 ^ f1 << 1) + 2)
    const sc = M.sc01Native(eng, roms);
    assert.ok(sc.formulaHz > 0 && Math.abs(sc.f0 / sc.formulaHz - 1) <= 0.01, 'sc01 native f0 ' + sc.f0.toFixed(2) + ' Hz vs formula ' + sc.formulaHz.toFixed(2));
    // D5 ranges and A3: the target f0 within 3% at both range ends and at 220 Hz on every chip
    for (const [chip, list] of [['ti99', [40, 220, 800]], ['sc01', [50, 220, 800]], ['al2', [40, 220, 1000]]]) {
        for (const f0 of list) {
            const got = M.pitchOf(eng, roms, chip, f0);
            assert.ok(Math.abs(got / f0 - 1) <= 0.03, chip + ' at ' + f0 + ' Hz measures ' + got.toFixed(2) + ' Hz');
        }
    }
}

function p1Durations(M) {
    const A = M.Abi, eng = M.loadEngine(), roms = M.loadRoms();
    const hello = [M.AL2.HH1, M.AL2.EH, M.AL2.LL, M.AL2.OW, M.AL2.PA4];
    for (const f0 of [0, 220]) {
        const ev = [{ time: 0, kind: A.EV.F0, value: f0 }, ...hello.map((code) => ({ time: 0, kind: A.EV.PHONE, code }))];
        assert.equal(M.renderVoice(eng, roms, 'al2', ev, M.RATE).busy, 4999, 'al2 "hello" native samples at f0 ' + f0);
    }
}

function p1Cut(M) {
    const A = M.Abi, E = A.EV, eng = M.loadEngine(), roms = M.loadRoms();
    const T = 13230;
    const held = [{ time: 0, kind: E.F0, value: 110 }, ...Array.from({ length: 16 }, () => ({ time: 0, kind: E.PHONE, code: M.AL2.AA }))];
    const run = (last) => {
        const h = eng.create('al2');
        try {
            eng.loadRom(h, roms.al2);
            eng.play(h, held.concat([last]));
            const x = eng.render(h, 22050);
            return { x, pending: eng.get(h, A.GET.PENDING) };
        } finally {
            eng.destroy(h);
        }
    };
    const cut = run({ time: T, kind: E.PHONE, code: M.AL2.PA1, p: [A.PHONE_CUT] });
    const plain = run({ time: T, kind: E.PHONE, code: M.AL2.PA1 });
    const before = M.rms(cut.x, T - 441, T - 88);
    assert.ok(before > 0.01, 'the held vowel sounds before the cut: rms ' + before);
    assert.ok(M.rms(cut.x, T + 132, T + 882) < 1e-4, 'silent from 3 ms after the cut');
    assert.equal(cut.pending, 0, 'the cut dropped the queued phones');
    assert.ok(M.rms(plain.x, T + 132, T + 882) > before / 4, 'without RS_PHONE_CUT the vowel goes on');
}

function p1Fricatives(M) {
    const A = M.Abi, E = A.EV, eng = M.loadEngine(), roms = M.loadRoms();
    const hf = (x, a, b) => { let s = 0; for (let i = a + 2; i < b; i++) { const d = x[i] - 2 * x[i - 1] + x[i - 2]; s += d * d; } return Math.sqrt(s / (b - a - 2)); };
    const a = 4410, b = a + 16384;
    for (const name of ['S', 'SH', 'F']) {
        const ev = (f0) => [{ time: 0, kind: E.F0, value: f0 }, { time: 0, kind: E.PHONE, code: M.SC01[name] },
            ...Array.from({ length: 7 }, () => ({ time: 0, kind: E.PHONE_WAIT, code: M.SC01[name] })), { time: 0, kind: E.PHONE_WAIT, code: M.SC01.PA0 }];
        const nat = hf(M.renderVoice(eng, roms, 'sc01', ev(0), b + 64).x, a, b);
        const high = hf(M.renderVoice(eng, roms, 'sc01', ev(400), b + 64).x, a, b);
        assert.ok(nat > 1e-4, name + ' is audible at native pitch');
        assert.ok(high >= nat * 0.5, name + ' at 400 Hz: ' + (20 * Math.log10(high / nat)).toFixed(1) + ' dB against native (want >= -6 dB)');
    }
}

function p1Determinism(M) {
    const A = M.Abi, E = A.EV, roms = M.loadRoms();
    const gain = { time: 11025, kind: E.GAIN, value: 0.5 };
    const fx = {
        al2: [{ time: 0, kind: E.F0, value: 220 }, ...[27, 7, 45, 53, 3].map((code) => ({ time: 441, kind: E.PHONE, code })), gain],
        sc01: [{ time: 0, kind: E.F0, value: 220 }, { time: 441, kind: E.PHONE, code: 27 },
            ...[2, 24, 38, 55, 3].map((code) => ({ time: 441, kind: E.PHONE_WAIT, code })), gain],
        ti99: [{ time: 0, kind: E.F0, value: 220 }, ...Array.from({ length: 30 }, () => ({ time: 441, kind: E.FRAME, p: M.TI99_VOWEL })),
            { time: 441, kind: E.STOP }, gain]
    };
    const one = M.loadEngine(), two = M.loadEngine();
    for (const chip of M.CHIPS) {
        const a = pcmHash(M.renderVoice(one, roms, chip, fx[chip], 26460).x);
        const b = pcmHash(M.renderVoice(one, roms, chip, fx[chip], 26460).x);
        const c = pcmHash(M.renderVoice(two, roms, chip, fx[chip], 26460).x);
        assert.equal(a, b, chip + ': the same instance, a second handle');
        assert.equal(a, c, chip + ': a fresh instance');
    }
}

async function p1Engine() {
    const M = await p1Load();
    p1Vendor(M);
    p1Roms();
    p1Abi(M);
    p1Pitch(M);
    p1Durations(M);
    p1Cut(M);
    p1Fricatives(M);
    p1Determinism(M);
}

async function main() {
    await p1Engine();
    console.log('synth-studio-speech: all checks passed');
}

main().catch((err) => { console.error(err && err.stack ? err.stack : err); process.exit(1); });
