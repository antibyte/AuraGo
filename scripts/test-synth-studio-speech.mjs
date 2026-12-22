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
    assert.ok(plain.pending > 0, 'the plain run still has pending phones at the same point: ' + plain.pending);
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
        // -6 dB: a fricative is noise, so the f0 override may only lose its pulse-gated part, never most of the level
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

function p1Measure(M) {
    const eng = M.loadEngine(), roms = M.loadRoms();
    const want = JSON.parse(readText('tools/speech-wasm/measurements.json'));
    assert.equal(want.schema, 1);
    assert.equal(want.engineVersion, M.Abi.ENGINE_VERSION, 'measurements.json is for another engine version');
    assert.deepEqual(M.measureAll(eng, roms), want, 'measurements.json is stale: run node tools/speech-wasm/measure.mjs --write');
    const gate = M.leadGate(want);
    assert.ok(gate.ok, 'lead gate:\n' + gate.lines.join('\n'));

    // D4 at a fresh event time and f0: the onset lands within 5 ms of event time + lead on every chip
    for (const chip of M.CHIPS) {
        const t = 10007;
        const lead = M.leadAt(eng, roms, chip, M.vowelEvents(chip, 220, t), t);
        assert.ok(Math.abs(lead - want.leadSamples[chip]) <= 220, chip + ' at 220 Hz: onset ' + lead + ' samples after the event, lead ' + want.leadSamples[chip]);
    }

    // AuraGo utterance start (P5): a first phone at sample 0 or 882 starts like one at 100 ms, on the chips that can show it
    for (const chip of ['ti99', 'sc01']) {
        for (const t of [0, 882]) {
            const lead = M.leadAt(eng, roms, chip, M.vowelEvents(chip, 110, t), t);
            assert.ok(Math.abs(lead - want.leadSamples[chip]) <= 176, chip + ' first event at ' + t + ': lead ' + lead + ', want ' + want.leadSamples[chip]);
        }
    }
    assert.ok(want.leadErrorSamples.sc01 <= 176, 'sc01 largest lead error ' + want.leadErrorSamples.sc01);
    // sc01 after a rest: the second utterance starts from the idle formants
    for (const [first, f0, ms] of [['o', 110, 60], ['eh1', 440, 400]]) {
        const lead = M.restLead(eng, roms, M.REST_FIRST[first], f0, ms);
        assert.ok(Math.abs(lead - want.leadSamples.sc01) <= 176, 'sc01 after ' + first + ' and ' + ms + ' ms rest at ' + f0 + ' Hz: lead ' + lead);
    }
    for (const list of Object.values(want.leadRestSamples)) {
        assert.equal(list.length, 12);
        for (const v of list) assert.ok(Math.abs(v - want.leadSamples.sc01) <= 176, 'sc01 rest lead ' + v);
    }

    // probe numbers with stated tolerances
    assert.ok(Math.abs(want.native.al2Hz / 108.70 - 1) <= 0.005, 'al2 native ' + want.native.al2Hz);
    assert.ok(Math.abs(want.native.ti99Idx40Hz / 98.77 - 1) <= 0.005, 'ti99 native ' + want.native.ti99Idx40Hz);
    assert.equal(want.native.sc01Formula, true, 'sc01 native pitch follows the chip formula');
    // The +40 ms upper bound: the engine's lead is measured at the -20 dB onset, which comes later than the probe's first sample.
    // probe start latency at native pitch (first sample above 1e-3): al2 -0.5..4.9 ms, ti99 25.4..50.4 ms. The -20 dB
    // onset comes later than the first sample, so the window is -2 ms .. +40 ms. sc01 is not in this loop: the probe
    // measured event times 0..4000 without the P5 reset and with unsettled formants, so its 61.8..71.7 ms does not
    // apply to this engine; the lead gate and the early-start checks cover sc01.
    for (const [chip, lo, hi] of [['al2', -0.5, 4.9], ['ti99', 25.4, 50.4]]) {
        const ms = want.leadSamples[chip] / M.RATE * 1000;
        assert.ok(ms >= lo - 2 && ms <= hi + 40, chip + ' lead ' + ms.toFixed(2) + ' ms is outside ' + (lo - 2) + '..' + (hi + 40) + ' ms');
    }
    // gain tables: 113 Hz is next to the 110 Hz reference, low f0 is quieter (positive gain), high f0 louder
    // (plan 3, gain decision) the table is a semitone grid, 440 * 2^(n/12), and the mean over eight vowels per chip; every check is a lookup by f0
    const gf = want.gain.f0;
    assert.equal(gf.length, 58, 'gain grid size');
    const gi = (hz) => {
        const i = gf.findIndex((f) => Math.abs(f / hz - 1) < 1e-4);
        assert.ok(i >= 0, 'no gain grid point at ' + hz + ' Hz');
        return i;
    };
    for (const chip of M.CHIPS) {
        const g = want.gain[chip];
        assert.equal(g.length, gf.length, chip + ' gain table size');
        // the 110 Hz reference is a grid point and neutral
        assert.equal(g[gi(110)], 0, chip + ' gain at 110 Hz');
        // low f0 is quieter (positive gain), 440 Hz louder
        if (chip === 'ti99') {
            // the TI-99 model corrects the energy for the sung pitch itself, so its table is flat: every grid point 55..784 Hz within 2 dB of 110 Hz
            gf.forEach((f, i) => { if (f >= 54 && f <= 790) assert.ok(Math.abs(g[i]) <= 2, 'ti99 gain table is not flat: ' + g[i] + ' dB at ' + f.toFixed(1) + ' Hz'); });
        } else assert.ok(g[gi(55)] > 0 && g[gi(440)] < g[gi(55)] && g[gi(440)] < 0, chip + ' gain table slopes the wrong way: 55 Hz ' + g[gi(55)] + ', 440 Hz ' + g[gi(440)]);
    }
    // probe level against native pitch: al2 +6.7 dB at 1 kHz (+-4 dB), at the grid point 987.8 Hz. The ti99 probe level
    // (+12.7 dB at 650 Hz) belonged to the one probe vowel; the table is now the mean of eight vowels, so it no longer applies.
    assert.ok(Math.abs(-want.gain.al2[gi(987.7666)] - 6.7) <= 4, 'al2 level at 987.8 Hz ' + -want.gain.al2[gi(987.7666)] + ' dB');
    // durations: probe "hello" = 4999 native samples on al2 (499.9 ms), 25310 on sc01 (632.75 ms)
    const d = want.durMs;
    assert.equal(d.al2.length, 64);
    assert.equal(d.sc01.length, 64);
    const al2Hello = [M.AL2.HH1, M.AL2.EH, M.AL2.LL, M.AL2.OW, M.AL2.PA4].reduce((s, c) => s + d.al2[c], 0);
    assert.ok(Math.abs(al2Hello - 499.9) <= 2, 'al2 hello from durMs: ' + al2Hello.toFixed(2) + ' ms');
    const scHello = [M.SC01.H, M.SC01.EH1, M.SC01.L, M.SC01.O, M.SC01.U1, M.SC01.PA0].reduce((s, c) => s + d.sc01[c], 0);
    assert.ok(Math.abs(scHello - 632.75) <= 0.5, 'sc01 hello from durMs: ' + scHello.toFixed(2) + ' ms');
    assert.ok(want.lagSamples.sc01 > 0, 'sc01 lag ' + want.lagSamples.sc01);
}

// Plan 1 review fixes (2026-12-15): R1 event time range, R3 inflection with f0, R5 STOP drop, R12 FRAME on other chips.
function p1Review(M) {
    const A = M.Abi, E = A.EV, eng = M.loadEngine(), roms = M.loadRoms();
    const same = (p, q) => p.length === q.length && p.every((v, i) => v === q[i]);

    // R1: the longest event time (200 s) is accepted, one sample later is RANGE, nothing is queued, the handle still renders
    const MAX = 200 * 44100;
    const h = eng.create('sc01');
    try {
        eng.loadRom(h, roms.sc01);
        assert.equal(eng.play(h, [{ time: MAX, kind: E.PHONE, code: 24 }]), 1, 'an event at 200 s');
        throwsCode(() => eng.play(h, [{ time: MAX + 1, kind: E.PHONE, code: 24 }]), A.ERR.RANGE, 'an event one sample later');
        assert.equal(eng.get(h, A.GET.PENDING), 1, 'nothing queued after RANGE');
        assert.equal(eng.render(h, 64).length, 64, 'the handle still renders');
    } finally {
        eng.destroy(h);
    }
    const g = eng.create('sc01');
    try {
        eng.loadRom(g, roms.sc01);
        eng.setClock(g, 12);
        throwsCode(() => eng.play(g, [{ time: 2370000000, kind: E.PHONE, code: 24 }]), A.ERR.RANGE, 'T = 2370000000 at clock 12');
        throwsCode(() => eng.play(g, [{ time: 0, kind: E.F0, value: 110 }, { time: 2370000000, kind: E.PHONE, code: 24 }]), A.ERR.RANGE, 'a late event after a good one');
        assert.equal(eng.get(g, A.GET.PENDING), 0, 'the whole call was rejected');
        assert.equal(eng.render(g, 64).length, 64, 'the handle renders after RANGE');
    } finally {
        eng.destroy(g);
    }

    // R3: while a target f0 is set the inflection pins stay at 0; they come back with f0 = 0
    const base = M.vowelEvents('sc01', 220, 4410);
    const frames = 30000;
    const plainRender = M.renderVoice(eng, roms, 'sc01', base, frames).x;
    const inflected = M.renderVoice(eng, roms, 'sc01', [{ time: 0, kind: E.INFLECTION, code: 2 }, ...base, { time: 10000, kind: E.INFLECTION, code: 3 }], frames).x;
    assert.ok(same(plainRender, inflected), 'with f0 220 inflection events change nothing');
    const nativePlain = M.renderVoice(eng, roms, 'sc01', M.vowelEvents('sc01', 0, 4410), frames).x;
    const nativeInfl = M.renderVoice(eng, roms, 'sc01', [{ time: 0, kind: E.INFLECTION, code: 2 }, ...M.vowelEvents('sc01', 0, 4410)], frames).x;
    assert.ok(!same(nativePlain, nativeInfl), 'at native pitch inflection changes the output');
    const a = 20000, b = a + 8192;
    const pitch = (ev) => M.f0acf(M.renderVoice(eng, roms, 'sc01', ev, b + 64).x, a, b).f0;
    const phones = base.slice(1);
    const late = pitch([{ time: 0, kind: E.F0, value: 220 }, ...phones, { time: 8000, kind: E.INFLECTION, code: 2 }, { time: 15000, kind: E.F0, value: 0 }]);
    const ref = pitch([{ time: 0, kind: E.INFLECTION, code: 2 }, { time: 0, kind: E.F0, value: 0 }, ...phones]);
    const nat = pitch(M.vowelEvents('sc01', 0, 4410));
    assert.ok(Math.abs(late / ref - 1) <= 0.01, 'F0 220, INFLECTION 2, F0 0: ' + late.toFixed(2) + ' Hz against ' + ref.toFixed(2) + ' Hz at native pitch with inflection 2');
    assert.ok(Math.abs(ref / nat - 1) > 0.05, 'inflection 2 moves the native pitch: ' + ref.toFixed(2) + ' Hz against ' + nat.toFixed(2) + ' Hz');

    // R5: on sc01 a PHONE at its time drops a waiting STOP, so the utterance goes on without the P5 reset
    const T = 20000;
    const second = [{ time: T, kind: E.PHONE, code: M.SC01.AH1 }, ...Array.from({ length: 7 }, () => ({ time: T, kind: E.PHONE_WAIT, code: M.SC01.AH1 }))];
    const first = [{ time: 0, kind: E.F0, value: 110 }, { time: 0, kind: E.PHONE, code: M.SC01.AH1 }];
    const stop = { time: 100, kind: E.STOP }, cutIn = { time: 200, kind: E.PHONE, code: M.SC01.PA0 };
    const out = (ev) => M.renderVoice(eng, roms, 'sc01', ev, T + 40000).x;
    assert.ok(same(out([...first, stop, cutIn, ...second]), out([...first, cutIn, ...second])), 'a PHONE at 200 dropped the waiting STOP');
    assert.ok(!same(out([...first, stop, ...second]), out([...first, ...second])), 'a STOP with time to play makes the second phone start a new utterance');

    // R12: RS_EV_FRAME is ti99 only
    for (const chip of ['sc01', 'al2']) {
        const ev = M.vowelEvents(chip, 220, 4410);
        const withFrames = [...ev, ...Array.from({ length: 20 }, () => ({ time: 4410, kind: E.FRAME, p: M.TI99_VOWEL })), { time: 8000, kind: E.FRAME, p: M.TI99_VOWEL }];
        assert.ok(same(M.renderVoice(eng, roms, chip, ev, 30000).x, M.renderVoice(eng, roms, chip, withFrames, 30000).x), chip + ': RS_EV_FRAME changes nothing');
    }
}

// The Worker file in a fake classic-Worker scope; importScripts installs the ABI.
function p1WorkerScope(A) {
    const posted = [];
    const self = {
        postMessage: (m, transfer) => posted.push({ m, transfer }),
        importScripts: () => { self.SynthStudioSpeechAbi = A; },
        close: () => { self.closed = true; }
    };
    new Function('self', readText('ui/js/desktop/apps/synth-studio-speech-worker.js'))(self);
    const send = (m) => { posted.length = 0; self.onmessage({ data: m }); return posted.map((p) => p.m); };
    return { self, send, posted };
}

function p1Worker(M) {
    const A = M.Abi, E = A.EV, roms = M.loadRoms();
    const wasm = fs.readFileSync(path.join(VENDOR, 'speech.wasm'));
    const { self, send, posted } = p1WorkerScope(A);
    const W = self.SynthStudioSpeechWorker;
    assert.equal(W.RATE, 44100);

    // protocol
    assert.equal(send({ type: 'render', id: 1, chip: 'al2' })[0].code, 20, 'render before init');
    assert.deepEqual(send({ type: 'init', abiUrl: '/js/desktop/apps/synth-studio-speech-abi.js' })[0], { type: 'ready' });
    assert.equal(send({ type: 'tables', id: 2 })[0].code, 20, 'tables before engine');
    const broken = send({ type: 'engine', bytes: new Uint8Array([0, 97, 115, 109]), roms: {} })[0];
    assert.equal(broken.type, 'failed');
    assert.equal(broken.code, 10, 'a broken wasm');
    const ready = send({ type: 'engine', bytes: wasm, roms: { sc01: null, al2: new Uint8Array(roms.al2) } })[0];
    assert.deepEqual(ready, { type: 'engineReady', chips: { ti99: true, sc01: false, al2: true } });

    const hello = (f0) => A.packEvents([{ time: 0, kind: E.F0, value: f0 }, ...[27, 7, 45, 53, 3].map((code) => ({ time: 0, kind: E.PHONE, code }))]).buffer;
    const req = { type: 'render', id: 3, chip: 'al2', clock: 0, voices: [hello(220)], frames: 22050, trim: 441, limit: true };
    const r = send(req)[0];
    assert.equal(r.type, 'rendered');
    assert.equal(r.id, 3);
    assert.equal(r.frames, 22050);
    assert.ok(r.pcm instanceof ArrayBuffer && r.pcm.byteLength === 22050 * 4, 'pcm is a Float32 ArrayBuffer');
    assert.equal(posted[0].transfer[0], r.pcm, 'pcm is transferred');
    assert.ok(r.peak > 0.01 && r.peak <= 0.8912509, 'peak ' + r.peak);
    assert.equal(pcmHash(new Float32Array(send({ ...req, id: 4 })[0].pcm)), pcmHash(new Float32Array(r.pcm)), 'two renders are identical');

    // limits and failures
    const code = (m) => { const f = send(m)[0]; return [f.code, f.engineCode]; };
    assert.deepEqual(code({ ...req, id: 5, voices: [1, 2, 3, 4, 5].map(() => hello(110)) }), [31, A.ERR.RANGE], 'five voices');
    assert.deepEqual(code({ ...req, id: 6, frames: 0 }), [31, A.ERR.RANGE], 'zero frames');
    assert.deepEqual(code({ ...req, id: 7, trim: 44101 }), [31, A.ERR.RANGE], 'trim over one second');
    assert.deepEqual(code({ ...req, id: 8, chip: 'sc01' }), [31, A.ERR.STATE], 'a chip without its ROM');
    assert.deepEqual(code({ ...req, id: 9, clock: 13 }), [31, A.ERR.RANGE], 'clock 13');

    // R2: a voice that is not a byte buffer fails with code 31 and ARG; an empty ArrayBuffer still renders
    assert.deepEqual(code({ ...req, id: 11, voices: [[1, 2, 3]] }), [31, A.ERR.ARG], 'a plain array as voice');
    assert.deepEqual(code({ ...req, id: 12, voices: ['x'] }), [31, A.ERR.ARG], 'a string as voice');
    assert.equal(send({ ...req, id: 13, voices: [new ArrayBuffer(0)] })[0].type, 'rendered', 'an empty ArrayBuffer');

    // renderRequest: trim and mix equal direct renders; no limiter when limit is false
    const eng = M.loadEngine();
    const mixed = W.renderRequest(eng, { sc01: null, al2: new Uint8Array(roms.al2) },
        { chip: 'al2', clock: 0, voices: [hello(220), hello(330)], frames: 22050, trim: 441, limit: false });
    // (amended 2026-12-16) every voice goes through the 20 Hz DC block before the trim is cut off
    const a = W.dcBlock(Float32Array.from(M.renderVoice(eng, roms, 'al2', new Uint8Array(hello(220)), 22491).x)).subarray(441);
    const b = W.dcBlock(Float32Array.from(M.renderVoice(eng, roms, 'al2', new Uint8Array(hello(330)), 22491).x)).subarray(441);
    assert.equal(mixed.pcm.length, 22050);
    let peak = 0;
    for (let i = 0; i < 22050; i++) {
        assert.equal(mixed.pcm[i], Math.fround(a[i] + b[i]), 'mix at ' + i);
        peak = Math.max(peak, Math.abs(mixed.pcm[i]));
    }
    assert.equal(mixed.peak, peak, 'peak of the mix');

    // (amended 2026-12-16) DC block: a constant decays below 1 % within 50 ms, a 110 Hz sine keeps its level within 0.2 dB, and it is deterministic
    const dcIn = new Float32Array(44100).fill(0.5);
    const dcOut = W.dcBlock(Float32Array.from(dcIn));
    assert.ok(Math.abs(dcOut[Math.round(0.05 * 44100)]) < 0.005, 'DC decays below 1 % within 50 ms: ' + dcOut[2205]);
    const sine = Float32Array.from({ length: 44100 }, (_, i) => 0.5 * Math.sin(2 * Math.PI * 110 * i / 44100));
    const sineOut = W.dcBlock(Float32Array.from(sine));
    const rmsOf = (v) => { let q = 0; for (let i = 22050; i < 44100; i++) q += v[i] * v[i]; return Math.sqrt(q / 22050); };
    assert.ok(Math.abs(20 * Math.log10(rmsOf(sineOut) / rmsOf(sine))) <= 0.2, 'sine level kept');
    assert.equal(pcmHash(W.dcBlock(Float32Array.from(sine))), pcmHash(sineOut), 'two runs are identical');

    // P24 limiter: identity up to 0.75, tanh knee to the -1 dBFS ceiling
    const x = new Float32Array([0, 0.5, 0.75, 0.8, -1, 2, -3]);
    W.limit(x);
    const w = 0.8912509 - 0.75;
    const knee = (v) => Math.sign(v) * (0.75 + w * Math.tanh((Math.abs(v) - 0.75) / w));
    [0, 0.5, 0.75, knee(0.8), knee(-1), knee(2), knee(-3)].forEach((v, i) => assert.ok(Math.abs(x[i] - v) < 1e-6, 'limit[' + i + '] ' + x[i] + ' vs ' + v));
    for (const v of x) assert.ok(Math.abs(v) < 0.8912509 + 1e-7, 'limit stays under -1 dBFS');

    // tables as plain arrays
    const t = send({ type: 'tables', id: 10 })[0];
    assert.equal(t.type, 'tables');
    assert.equal(t.id, 10);
    assert.ok(Array.isArray(t.tables.k), 'plain arrays');
    assert.deepEqual([t.tables.energy.length, t.tables.pitch.length, t.tables.kbits.length, t.tables.k.length], [16, 64, 10, 320]);
    assert.equal(t.tables.pitch[40], 81);

    send({ type: 'close' });
    assert.equal(self.closed, true, 'close');
}

// D7 golden renders. The event lists are the fixtures; goldens.json holds the SHA-256 of the Float32 LE output.
function p1GoldenFixtures(A) {
    const E = A.EV;
    const seq = (time, codes, firstKind, restKind) => codes.map((code, i) => ({ time, kind: i ? restKind : firstKind, code }));
    const frames = (time, n) => Array.from({ length: n }, () => ({ time, kind: E.FRAME, p: [10, 0, 40, 16, 16, 8, 8, 8, 8, 8, 4, 4, 4] }));
    const HELLO_AL2 = [27, 7, 45, 53, 3];
    const HELLO_SC01 = [27, 2, 24, 38, 55, 3];
    return [
        { id: 'al2-hello', chip: 'al2', clock: 0, frames: 26460, events: seq(0, HELLO_AL2, E.PHONE, E.PHONE) },
        { id: 'al2-hello-f220-gain', chip: 'al2', clock: 0, frames: 30870,
            events: [{ time: 0, kind: E.F0, value: 220 }, ...seq(2205, HELLO_AL2, E.PHONE, E.PHONE), { time: 13230, kind: E.GAIN, value: 0.5 }] },
        { id: 'al2-cut-clock-5', chip: 'al2', clock: -5, frames: 22050,
            events: [{ time: 0, kind: E.F0, value: 110 }, ...seq(0, new Array(16).fill(24), E.PHONE, E.PHONE), { time: 13230, kind: E.PHONE, code: 0, p: [A.PHONE_CUT] }] },
        { id: 'sc01-hello', chip: 'sc01', clock: 0, frames: 52920,
            events: [...seq(0, HELLO_SC01, E.PHONE, E.PHONE_WAIT), { time: 0, kind: E.STOP }] },
        { id: 'sc01-hello-f220-inflection', chip: 'sc01', clock: 0, frames: 52920,
            events: [{ time: 0, kind: E.INFLECTION, code: 2 }, { time: 0, kind: E.F0, value: 220 }, ...seq(0, HELLO_SC01, E.PHONE, E.PHONE_WAIT), { time: 0, kind: E.STOP }] },
        { id: 'sc01-two-utterances-clock7', chip: 'sc01', clock: 7, frames: 52920,
            events: [{ time: 0, kind: E.F0, value: 150 }, ...seq(0, [21, 21], E.PHONE, E.PHONE_WAIT), { time: 0, kind: E.STOP },
                ...seq(30870, [21, 3], E.PHONE, E.PHONE_WAIT), { time: 30870, kind: E.STOP }] },
        { id: 'ti99-vowel', chip: 'ti99', clock: 0, frames: 44100, events: [...frames(0, 40), { time: 0, kind: E.STOP }] },
        { id: 'ti99-vowel-f220-clock-12', chip: 'ti99', clock: -12, frames: 44100,
            events: [{ time: 0, kind: E.F0, value: 220 }, ...frames(0, 20), { time: 0, kind: E.STOP }] },
        { id: 'ti99-two-utterances', chip: 'ti99', clock: 0, frames: 44100,
            events: [{ time: 0, kind: E.F0, value: 130 }, ...frames(0, 40), { time: 0, kind: E.STOP }, ...frames(11025, 10), { time: 11025, kind: E.STOP }] }
    ];
}

function p1GoldenRenders(M) {
    const eng = M.loadEngine(), roms = M.loadRoms();
    return p1GoldenFixtures(M.Abi).map((g) => ({
        id: g.id, chip: g.chip, clock: g.clock, frames: g.frames,
        sha256: pcmHash(M.renderVoice(eng, roms, g.chip, g.events, g.frames, g.clock).x)
    }));
}

async function p1PinGoldens() {
    const M = await p1Load();
    const doc = { schema: 1, engineVersion: M.Abi.ENGINE_VERSION, renders: p1GoldenRenders(M) };
    fs.writeFileSync(path.join(ROOT, 'tools', 'speech-wasm', 'goldens.json'), JSON.stringify(doc, null, 2) + '\n');
    console.log('synth-studio-speech: pinned ' + doc.renders.length + ' goldens');
}

function p1Goldens(M) {
    const want = JSON.parse(readText('tools/speech-wasm/goldens.json'));
    assert.equal(want.schema, 1);
    assert.equal(want.engineVersion, M.Abi.ENGINE_VERSION, 'goldens.json is for another engine version');
    assert.deepEqual(p1GoldenRenders(M), want.renders, 'golden renders differ: an output change needs an RS_ENGINE_VERSION bump, --pin-goldens and measure.mjs --write');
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
    p1Measure(M);
    p1Review(M);
    p1Worker(M);
    p1Goldens(M);
}

// ---- p2Text (plan 2): text front end -------------------------------------------------------------
import p2assert from 'node:assert/strict';
import p2fs from 'node:fs';
import p2path from 'node:path';
import { createHash as p2createHash } from 'node:crypto';
import { gunzipSync as p2gunzipSync } from 'node:zlib';
import { spawnSync as p2spawnSync } from 'node:child_process';
import { fileURLToPath as p2fileURLToPath, pathToFileURL as p2pathToFileURL } from 'node:url';

const P2_ROOT = p2path.resolve(p2path.dirname(p2fileURLToPath(import.meta.url)), '..');
const p2sha = (b) => p2createHash('sha256').update(b).digest('hex');
const p2read = (rel) => p2fs.readFileSync(p2path.join(P2_ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
function p2Load(rel) {
    const mod = { exports: {} };
    new Function('module', 'exports', p2fs.readFileSync(p2path.join(P2_ROOT, rel), 'utf8'))(mod, mod.exports);
    return mod.exports;
}
const p2Memo = new Map();
function p2Once(key, make) {
    if (!p2Memo.has(key)) p2Memo.set(key, make());
    return p2Memo.get(key);
}
const p2Build = () => p2Once('build', () => import(p2pathToFileURL(p2path.join(P2_ROOT, 'scripts', 'build-speech-content-text.mjs')).href));

async function p2BuildUnits() {
    const B = await p2Build();
    // CMUD v1 packing: 69 symbols (235 table bytes), sorted records, front coding, 0x80 + symbol index
    p2assert.equal(B.CMUD_SYMBOLS.length, 69);
    p2assert.equal(B.CMUD_SYMBOLS.join(' ').length, 235);
    const parsed = B.parseCmudict('hello HH AH0 L OW1\nhello(2) HH EH0 L OW1\nhellner HH EH1 L N ER0 # name\n');
    p2assert.deepEqual(parsed.entries, [['hello', 'HH AH0 L OW1'], ['hellner', 'HH EH1 L N ER0']]);
    const raw = B.packCmud(parsed.entries);
    p2assert.equal(raw.toString('latin1', 0, 4), 'CMUD');
    p2assert.deepEqual([raw[4], raw[5], raw.readUInt16LE(6), raw.readUInt32LE(8), raw.readUInt32LE(12)], [1, 0, 235, 2, 19]);
    p2assert.equal(raw.length, 16 + 235 + 19);
    p2assert.deepEqual([...raw.subarray(raw.length - 6)], [0x04, 0x6f, 0xa1, 0x86, 0xaa, 0xaf]);
    // Epitran rule files (rules.py at d917be7e): '#' -> ^ / $, '0' is empty, symbols pasted as text
    p2assert.deepEqual(B.compileEpitranRules('a -> b / # _ #'), [['(?<X>^)(?<a>a)(?<Y>$)', 'b']]);
    p2assert.deepEqual(B.compileEpitranRules('::v:: = a|e\n% comment\nh -> 0 / (::v::) _ (::v::)'),
        [['(?<X>(a|e))(?<a>h)(?<Y>(a|e))', '']]);
    p2assert.throws(() => B.compileEpitranRules('x -> y / (::nope::) _'), /undefined symbol/);
    p2assert.throws(() => B.compileEpitranRules('(?P<sw1>a)(?P<sw2>b) -> 0 / _'), /metathesis/);
    p2assert.deepEqual(B.parseEpitranMap('Orth,Phon\r\nsch,Dʃ\r\na,A'), [['sch', 'Dʃ'], ['a', 'A']]);
    p2assert.throws(() => B.parseEpitranMap('Orth,Phon\na,A\na,B\n'), /one-to-many/);
    // (amended 2026-12-16) R6: keys like constructor work; R12: every phone of a word-list entry is in the phone set
    p2assert.deepEqual(Object.entries(B.normaliseWords({ Constructor: 'K AO1 N', toString: 'T EH1 S T' })), [['constructor', 'K AO1 N'], ['tostring', 'T EH1 S T']]);
    p2assert.throws(() => B.normaliseWords({ foo: 'F QQ1' }), /bad phones/);
    p2assert.throws(() => B.normaliseWords({ foo: 'F AA1 K1' }), /bad phones/);
    p2assert.throws(() => B.normaliseWords({ Foo: 'F UW1', foo: 'F UW1' }), /listed twice/);
    // patches: whole lines, exactly once, in file order
    const doc = JSON.parse(p2read('tools/speech-content/de-patches.json'));
    p2assert.deepEqual(doc.patches.map((p) => p.id), ['P1', 'P2', 'P3a', 'P3b', 'P3c', 'P3d', 'P3e', 'P3f', 'P3g', 'P3h',
        'P4', 'P5a', 'P5b', 'P6', 'P7', 'P8', 'P9', 'P10', 'P11', 'P12a', 'P12b', 'P13', 'P14a', 'P15', 'P16', 'P17', 'P18', 'P19',
        'P20', 'P21', 'P22']);
    p2assert.deepEqual(doc.prefixSplit.prefixes, ['ver', 'zer', 'ent', 'emp', 'be', 'ge', 'er']);
    p2assert.throws(() => B.applyDePatches({ map: 'Orth,Phon\na,A\n', post: '' }, doc), /P1 matched 0 times/);
    const tiny = { schema: 1, patches: [{ id: 'T1', file: 'post', find: ['b -> p / _ #'], replace: ['b -> p / _ #', 'n{U+0261} -> ŋ / _ #'] }] };
    const out = B.applyDePatches({ map: 'Orth,Phon\r\na,A\r\n', post: '% x\nb -> p / _ #\n' }, tiny);
    p2assert.equal(out.post, '% x\nb -> p / _ #\nn' + String.fromCodePoint(0x261) + ' -> ŋ / _ #\n');
    p2assert.equal(out.map, 'Orth,Phon\na,A\n');
    p2assert.throws(() => B.applyDePatches({ map: '', post: 'b -> p / _ #\nb -> p / _ #\n' }, tiny), /T1 matched 2 times/);
}

async function p2Content() {
    await p2Build();   // importing the text module registers its groups in plan 1's GROUPS
    const S = await import(p2pathToFileURL(p2path.join(P2_ROOT, 'scripts', 'build-speech-content.mjs')).href);
    const src = JSON.parse(p2read('tools/speech-content/sources.json'));
    for (const g of ['cmudict', 'epitran', 'nrl']) {
        p2assert.ok(src[g], 'sources.json has the ' + g + ' group');
        for (const fn of ['build', 'check', 'pin']) p2assert.equal(typeof S.GROUPS[g][fn], 'function', g + '.' + fn);
    }
    p2assert.deepEqual(Object.keys(S.GROUPS), ['roms', 'cmudict', 'epitran', 'nrl']);
    p2assert.deepEqual(src.epitran.verify.map((f) => f.path), ['epitran/rules.py', 'epitran/simple.py', 'epitran/stripdiacritics.py']);
    const runChecks = (s) => {
        const found = [];
        const log = console.log;
        console.log = () => {};
        try { for (const g of ['cmudict', 'epitran', 'nrl']) S.GROUPS[g].check(s[g], found); } finally { console.log = log; }
        return found;
    };
    p2assert.deepEqual(runChecks(src), []);
    const bad = JSON.parse(JSON.stringify(src));
    bad.epitran.outSha256 = '0'.repeat(64);
    bad.cmudict.payloadSha256 = '0'.repeat(64);
    const problems = runChecks(bad);
    p2assert.ok(problems.some((p) => /de-rules\.json sha256/.test(p)), problems.join('\n'));
    p2assert.ok(problems.some((p) => /^cmudict: .*payload/.test(p)), problems.join('\n'));
    const r = p2spawnSync(process.execPath, ['scripts/build-speech-content.mjs', '--check'], { cwd: P2_ROOT, encoding: 'utf8' });
    p2assert.equal(r.status, 0, r.stdout + r.stderr);
    p2assert.match(r.stdout, /text: de-rules\.json and NOTICE\.txt sections 3-5 ok/);
    p2assert.match(r.stdout, /speech content check ok: roms, cmudict, epitran, nrl/);
    const notice = p2read('ui/js/vendor/speech/NOTICE.txt');
    p2assert.match(notice, /^3\. cmudict\.bin - CMU Pronouncing Dictionary$/m);
    p2assert.match(notice, /^4\. de-rules\.json - German rules adapted from Epitran$/m);
    p2assert.match(notice, /^5\. English letter-to-sound fallback$/m);
    p2assert.match(notice, /left-context first-character check fixed\./);
}

const p2Lex = () => p2Once('lex', () => {
    const Lex = p2Load('ui/js/desktop/apps/synth-studio-speech-lexicon.js');
    globalThis.SynthStudioSpeechLexicon = Lex;
    return Lex;
});
const p2Dict = () => p2Once('dict', () => p2Lex().openDictionary(
    p2fs.readFileSync(p2path.join(P2_ROOT, 'ui', 'js', 'vendor', 'speech', 'cmudict.bin')),
    { gunzip: (b) => Promise.resolve(p2gunzipSync(b)) }));

async function p2Dictionary() {
    const Lex = p2Lex();
    const gz = p2fs.readFileSync(p2path.join(P2_ROOT, 'ui', 'js', 'vendor', 'speech', 'cmudict.bin'));
    p2assert.deepEqual([gz[0], gz[1]], [0x1f, 0x8b]);
    p2assert.ok(gz.length <= 1048576, 'cmudict.bin is ' + gz.length + ' bytes');
    const raw = p2gunzipSync(gz);
    p2assert.equal(raw.length, 1225124);
    p2assert.equal(p2sha(raw), '48cb718ab0886dc2a5fd2470027ccb44e846f6dece3e35d959fe4a25385ac4eb');
    p2assert.equal(Lex.DICT_ID, 'cmud1-' + p2sha(raw).slice(0, 8));
    const { header, body } = Lex.CMUD.decode(raw);
    p2assert.deepEqual({ ...header, phones: header.phones.length },
        { magic: 'CMUD', version: 1, flags: 0, phoneCount: 235, words: 126052, bodyBytes: 1224873, phones: 69 });
    p2assert.deepEqual([header.phones[0], header.phones[68]], ['AA0', 'ZH']);
    p2assert.equal(body.length, 1224873);
    p2assert.throws(() => Lex.CMUD.decode(raw.subarray(0, raw.length - 1)), /length mismatch/);
    // (amended 2026-12-16) R13: decode rejects a bad magic, version and flags
    const patched = (at, value) => { const c = Buffer.from(raw); c[at] = value; return c; };
    p2assert.throws(() => Lex.CMUD.decode(patched(0, 0x58)), /bad magic/);
    p2assert.throws(() => Lex.CMUD.decode(patched(4, 2)), /unsupported version/);
    p2assert.throws(() => Lex.CMUD.decode(patched(5, 1)), /unsupported flags/);
    const dict = await p2Dict();
    p2assert.deepEqual([dict.count, dict.version], [126052, 'cmud1']);
    p2assert.deepEqual(dict.lookup('hello'), ['HH', 'AH0', 'L', 'OW1']);
    p2assert.deepEqual(dict.lookup('HELLO'), ['HH', 'AH0', 'L', 'OW1']);
    p2assert.deepEqual(dict.lookup("don't"), ['D', 'OW1', 'N', 'T']);
    p2assert.equal(dict.lookup('zzzz'), null);
    p2assert.equal(dict.lookup(''), null);
    const dense = Lex.CMUD.index(raw, 1);
    for (const w of ['a', "'bout", 'speech', 'zero', 'world']) p2assert.deepEqual(dense.lookup(w), dict.lookup(w), w);
    const viaStream = await Lex.openDictionary(gz);
    p2assert.deepEqual(viaStream.lookup('computer'), ['K', 'AH0', 'M', 'P', 'Y', 'UW1', 'T', 'ER0']);
    await p2assert.rejects(Lex.openDictionary(raw), /not gzip/);
}

async function p2Nrl() {
    const Lex = p2Lex();
    const dict = await p2Dict();
    const words = ['the', 'of', 'and', 'to', 'in', 'is', 'you', 'that', 'it', 'was', 'for', 'are', 'with', 'have', 'this',
        'hello', 'computer', 'robot', 'speech', 'music', 'voice', 'sing', 'song', 'world', 'number', 'time', 'people', 'water', 'night', 'dance'];
    const bare = (list) => list.map((p) => p.replace(/[0-2]$/, '')).join(' ');
    const exact = (opts) => words.filter((w) => bare(Lex.nrlWord(w, opts)) === bare(dict.lookup(w))).length;
    const fixed = exact({});
    const bug = exact({ wasserBug: true });
    p2assert.ok(fixed >= 22, 'NRL fixed form: ' + fixed + '/30 exact, floor 22');
    p2assert.ok(bug < fixed, 'NRL Wasser form ' + bug + ' must stay below the fixed form ' + fixed);
    p2assert.deepEqual(Lex.nrlWord('speech'), ['S', 'P', 'IY1', 'CH']);
    p2assert.equal(Lex.nrlWord('speech', { wasserBug: true }).slice(-1)[0], 'K');
    p2assert.deepEqual(Lex.nrlWord('phone', { wasserBug: true }), ['F', 'W', 'AH1', 'N']);
    p2assert.equal(Lex.NRL_RULE_COUNT, 356);
}

const p2De = () => p2Once('de', () => p2Lex().createGerman(p2read('ui/js/vendor/speech/de-rules.json')));

async function p2GermanWords() {
    const Lex = p2Lex();
    const de = p2De();
    const WORDS = [
        ['Computer', 'K AO0 M P Y UW1 T RX0'], ['Roboter', 'R AO1 B AO0 T RX0'], ['Maschine', 'M AA0 SH IY1 N AH0'],
        ['ich', 'IH1 XX'], ['acht', 'AA1 XX T'], ['schön', 'SH OE1 N'], ['über', 'UE1 B RX0'],
        ['Strasse', 'SH T R AA1 S AH0'], ['Sprache', 'SH P R AA1 XX AH0'], ['zwei', 'T S V AY1'], ['Zahl', 'T S AA1 L'],
        ['Pfeffer', 'P F EH1 F RX0'], ['singen', 'Z IH1 NG AH0 N'], ['Stimme', 'SH T IH1 M AH0'], ['Musik', 'M UW0 Z IY1 K'],
        ['Welt', 'V EH1 L T'], ['heute', 'HH OY1 T AH0'], ['Abend', 'AA1 B AH0 N T'], ['Hallo', 'HH AA1 L OW2'],
        ['Morgen', 'M AO1 R G AH0 N'], ['Nacht', 'N AA1 XX T'], ['Bahnhof', 'B AA1 N HH OW2 F'],
        ['verstehen', 'F RX0 SH T EY1 AH0 N'], ['gesagt', 'G AH0 Z AA1 K T'], ['Erde', 'EH1 R D AH0'],
        ['Bewegung', 'B AH0 V EY1 G UH0 NG'], ['Vater', 'F AA1 T RX0'], ['Häuser', 'HH OY1 Z RX0'],
        ['Wasser', 'V AA1 S RX0'], ['Mädchen', 'M EH1 T XX AH0 N'],
    ];
    p2assert.equal(WORDS.length, 30);
    for (const [w, want] of WORDS) {
        const got = de.word(w).phones;
        p2assert.equal(got.join(' '), want, w);
        p2assert.equal(got.filter((p) => p.endsWith('1')).length, 1, w + ': exactly one primary stress');
    }
    const EXTRA = [['gut', 'G UH1 T'], ['Ring', 'R IH1 NG'], ['sechs', 'Z EH1 K S'], ['Milch', 'M IH1 L XX'],
        ['zählen', 'T S EH1 L AH0 N'], ['Uhr', 'UW1 RX'], ['Bauer', 'B AW1 RX0'], ['vier', 'F IY1 RX'],
        ['hundert', 'HH UH1 N D RX0 T'], ['gestern', 'G EH1 S T RX0 N']];
    for (const [w, want] of EXTRA) p2assert.equal(de.word(w).phones.join(' '), want, w);
    // controller decision 2026-12-16: final z, be-/ge-, -en, -er, suffixes, stressed endings, loanwords
    const FIXES = `Herz|HH EH1 RX T S;Herzen|HH EH1 R T S AH0 N;Tanz|T AA1 N T S;tanzen|T AA1 N T S AH0 N;ganz|G AA1 N T S;Salz|Z AA1 L T S;
kurz|K UH1 RX T S;schwarz|SH V AA1 RX T S;Berg|B EH1 RX K;Geld|G EH1 L T;geben|G EY1 B AH0 N;gegen|G EY1 G AH0 N;
Bett|B EH1 T;besser|B EH1 S RX0;gern|G EH1 RX N;gestern|G EH1 S T RX0 N;Stern|SH T EH1 RX N;wandern|V AA1 N D RX0 N;
hundert|HH UH1 N D RX0 T;laufen|L AW1 F AH0 N;hoffen|HH AO1 F AH0 N;lesen|L EY1 Z AH0 N;Menschen|M EH1 N SH AH0 N;
Apfel|AA1 P F AH0 L;Teufel|T OY1 F AH0 L;Himmel|HH IH1 M AH0 L;Freiheit|F R AY1 HH AY2 T;
Vergangenheit|F RX0 G AA1 NG AH0 N HH AY2 T;Ewigkeit|EY1 V IH0 XX K AY2 T;Einsamkeit|AY1 N Z AA2 M K AY2 T;
Freundschaft|F R OY1 N T SH AA0 F T;Frühling|F R UE1 L IH0 NG;Schmetterling|SH M EH1 T RX0 L IH0 NG;
glücklich|G L UE1 K L IH0 XX;Mädchen|M EH1 T XX AH0 N;Verständnis|F RX0 SH T EH1 N T N IH0 S;
Straßenbahn|SH T R AA1 S AH0 N B AA2 N;Sonnenschein|Z AO1 N AH0 N SH AY2 N;Regenbogen|R EY1 G AH0 N B OW2 G AH0 N;
Kinderlied|K IH1 N D RX0 L IY2 T;andere|AA1 N D AH0 R AH0;Könige|K OE1 N IH0 G AH0;Handschuh|HH AA1 N T SH UW2;
Tschüss|CH UE1 S;deutsch|D OY1 CH;Reihe|R AY1 AH0;Chor|K OW1 RX;Christ|K R IH1 S T;Mond|M OW1 N T;
Musik|M UW0 Z IY1 K;Maschine|M AA0 SH IY1 N AH0;Computer|K AO0 M P Y UW1 T RX0;Roboter|R AO1 B AO0 T RX0;
Melodie|M EY0 L OW0 D IY1;Station|SH T AA0 T S Y OW1 N;Klavier|K L AA0 V IY1 RX`.split(';').map((s) => s.trim().split('|'));
    p2assert.equal(FIXES.length, 56);
    for (const [w, want] of FIXES) {
        const got = de.word(w).phones;
        p2assert.equal(got.join(' '), want, w);
        p2assert.equal(got.filter((p) => p.endsWith('1')).length, 1, w + ': exactly one primary stress');
    }
    const SAME = `ich|IH1 XX;acht|AA1 XX T;schön|SH OE1 N;über|UE1 B RX0;Sprache|SH P R AA1 XX AH0;zwei|T S V AY1;Zahl|T S AA1 L;
Pfeffer|P F EH1 F RX0;singen|Z IH1 NG AH0 N;Stimme|SH T IH1 M AH0;Welt|V EH1 L T;heute|HH OY1 T AH0;Abend|AA1 B AH0 N T;
Hallo|HH AA1 L OW2;Morgen|M AO1 R G AH0 N;Nacht|N AA1 XX T;Bahnhof|B AA1 N HH OW2 F;verstehen|F RX0 SH T EY1 AH0 N;
gesagt|G AH0 Z AA1 K T;Erde|EH1 R D AH0;Bewegung|B AH0 V EY1 G UH0 NG;Vater|F AA1 T RX0;Häuser|HH OY1 Z RX0;
Wasser|V AA1 S RX0;Strasse|SH T R AA1 S AH0;gut|G UH1 T;Ring|R IH1 NG;sechs|Z EH1 K S;Milch|M IH1 L XX;
zählen|T S EH1 L AH0 N;Uhr|UW1 RX;Bauer|B AW1 RX0;vier|F IY1 RX`.split(';').map((s) => s.trim().split('|'));
    for (const [w, want] of SAME) p2assert.equal(de.word(w).phones.join(' '), want, w + ' must not change');
    // the schwa rules: den/dem keep a stressed vowel, -es/-et/-eln are schwa after an earlier vowel
    for (const [w, want] of [['den', 'D EY1 N'], ['dem', 'D EY1 M'], ['alles', 'AA1 L AH0 S'], ['kleines', 'K L AY1 N AH0 S'], ['findet', 'F IH1 N D AH0 T'],
        ['wechseln', 'V EH1 K S AH0 L N'], ['Gegenstand', 'G EY1 G AH0 N S T AA0 N T'], ['Datum', 'D AA1 T UH0 M']]) p2assert.equal(de.word(w).phones.join(' '), want, w);
    // (amended 2026-12-16) chs before a vowel keeps a voiceless s; ch in nächste/höchste is the ich sound; sechs, wächst keep ks
    for (const [w, want] of [['wachsen', 'V AA1 K S AH0 N'], ['Sachsen', 'Z AA1 K S AH0 N'], ['Büchse', 'B UE1 K S AH0'], ['Wechsel', 'V EH1 K S AH0 L'],
        ['Rucksack', 'R UH1 K Z AA0 K'], ['sechs', 'Z EH1 K S'], ['sechste', 'Z EH1 K S T AH0'], ['wächst', 'V EH1 K S T'],
        ['nächste', 'N EH1 XX S T AH0'], ['nächsten', 'N EH1 XX S T AH0 N'], ['nächster', 'N EH1 XX S T RX0'],
        ['höchste', 'HH OE1 XX S T AH0'], ['höchsten', 'HH OE1 XX S T AH0 N']]) p2assert.equal(de.word(w).phones.join(' '), want, w);
    // (amended 2026-12-16) R2: a word-initial s before a consonant stays voiceless; st and sp stay SH
    for (const [w, want] of [['Smog', 'S M OW1 K'], ['Slalom', 'S L AA1 L OW2 M'], ['Snob', 'S N OW1 P'], ['Swing', 'S V IH1 NG'],
        ['Skelett', 'S K EY1 L EH0 T'], ['stehen', 'SH T EY1 AH0 N'], ['Sport', 'SH P AO1 RX T'], ['Sonne', 'Z AO1 N AH0'], ['sagen', 'Z AA1 G AH0 N']]) {
        p2assert.equal(de.word(w).phones.join(' '), want, w);
    }
    // R3: word-initial rh is r and sh is sh; inside words the h stays
    for (const [w, want] of [['Rhein', 'R AY1 N'], ['Rhythmus', 'R UE1 T M UH0 S'], ['Show', 'SH OW1'], ['Shop', 'SH OW1 P'], ['Shampoo', 'SH AA1 M P OW2'],
        ['vorher', 'F OW1 R HH RX0'], ['hierher', 'HH IY1 R HH RX0'], ['Vorhang', 'F OW1 R HH AA0 NG'], ['unterhalten', 'UH1 N T EY2 R HH AA0 L T AH0 N'],
        ['deshalb', 'D EY1 S HH AA0 L P'], ['Haushalt', 'HH AW1 S HH AA0 L T'], ['Gasherd', 'G AA1 S HH EH0 RX T']]) {
        p2assert.equal(de.word(w).phones.join(' '), want, w);
    }
    // R1: a word that is only a schwa still has its one primary stress; prefixes inside words stay AH0
    for (const w of ['ge', 'be', 'e']) p2assert.equal(de.word(w).phones.join(' ').split(' ').filter((p) => p.endsWith('1')).length, 1, w);
    p2assert.equal(de.word('gesagt').phones[1], 'AH0');
    p2assert.equal(de.word('Bewegung').phones[1], 'AH0');
    // song words: every word has exactly one primary stress
    for (const w of 'ge be e ich du er sie es wir ihr mich dich uns euch mein dein sein unser kein nicht ist sind war waren bist habe hast hat haben werde wird will kann muss soll darf möchte und oder aber denn weil wenn dass ob wie wo was warum wohin immer niemals nie noch schon nur auch jetzt heute morgen gestern für vor über unter zwischen gegen ohne durch bis zum zur dem den das die ein eine einen Liebe lieben geliebt Leben leben Traum träumen Nacht Nächte Tag Tage Sonne Mond Sterne Himmel Erde Feuer Wasser Wind Regen Schnee Sommer Winter Auge Augen Hand Hände Mund Kopf Seele Stimme Lied Lieder Musik tanzen singen sagen fragen hören sehen fühlen Gefühl Gefühle glauben wissen weiß allein zusammen Freund Freunde Freiheit Zukunft Vergangenheit Zeit Ewigkeit Welt Weg Wege Straße Stadt Haus Tür Fenster Licht Dunkelheit Schatten Schmerz Tränen weinen lachen Glück glücklich traurig einsam verloren gefunden vergessen vergiss Erinnerung erinnern verlassen gegangen gekommen gewesen natürlich wirklich plötzlich vielleicht endlich ziemlich eigentlich Maschine Maschinen Roboter Computer elektrisch Strom Signal System Programm Daten Datum Zentrale Raumschiff Weltraum Satellit Autobahn Geschwindigkeit Kraftwerk Elektronik digital Zahlen eins zwei drei vier fünf sechs sieben acht neun zehn elf zwölf zwanzig tausend Gegenstand beenden Anfang Ende neu alt groß klein schön schnell langsam laut leise rot blau grün gelb schwarz weiße Frühstück Mutter Vater Bruder Schwester Kinder Jungen Mädchen Herzschlag Sehnsucht Leidenschaft Wahrheit Lüge Geheimnis Wunder Zauber Engel Teufel niemand jemand alles nichts etwas viele wenig mehr wieder nieder hier dort oben unten hinter neben'.split(' ')) {
        p2assert.equal(de.word(w).phones.filter((p) => p.endsWith('1')).length, 1, w + ': exactly one primary stress');
    }
    // the suffix split and the exception list
    p2assert.equal(de.word('Freundlichkeit').phones.join(' '), 'F R OY1 N T L IH0 XX K AY2 T');
    p2assert.equal(de.word('Freiheiten').phones.join(' '), 'F R AY1 HH AY2 T AH0 N');
    // words that look split but are not: erklingen and gelingen split off the prefix (er|klingen, ge|lingen) but get no suffix split; the rest get neither
    const NOSPLIT = `erklingen|RX0 K L IH1 NG AH0 N;gelingen|G AH0 L IH1 NG AH0 N;Schaft|SH AA1 F T;feiern|F AY1 EH0 RX N;wünschen|V UE1 N SH AH0 N;
machen|M AA1 XX AH0 N;welchen|V EH1 L XX AH0 N;Bernstein|B EH1 R N S T AY2 N;Beere|B EY1 R AH0`.split(';').map((s) => s.trim().split('|'));
    for (const [w, want] of NOSPLIT) p2assert.equal(de.word(w).phones.join(' '), want, w);
    // the word list: lowercase keys, final phones, looked up first, at most 110 words
    const wordList = JSON.parse(p2read('ui/js/vendor/speech/de-rules.json')).words;
    p2assert.ok(Object.keys(wordList).length > 0 && Object.keys(wordList).length <= 110, 'word list size ' + Object.keys(wordList).length);
    for (const [w, ph] of Object.entries(wordList)) {
        p2assert.equal(w, w.normalize('NFC').toLowerCase());
        p2assert.equal(de.word(w.toUpperCase()).phones.join(' '), ph, w);
        p2assert.equal(ph.split(' ').filter((p) => p.endsWith('1')).length, 1, w + ': exactly one primary stress');
    }
    p2assert.equal(de.word('Strasse').ipa, 'ʃtrasə');
    p2assert.equal(de.word('Bewegung').ipa, 'bəveː' + String.fromCodePoint(0x261) + 'ʊŋ');
    const doc = JSON.parse(p2read('tools/speech-content/de-patches.json'));
    for (const p of doc.prefixSplit.prefixes) p2assert.equal(Lex.unstressedPrefix(p + 'stehen'), p, p);
    p2assert.equal(Lex.unstressedPrefix('gehen'), '');
    p2assert.equal(Lex.unstressedPrefix('Beispiel'), '');
    p2assert.deepEqual(Lex.ipaToPhones('t' + String.fromCodePoint(0x361) + 'saːl'), ['T', 'S', 'AA*', 'L']);
    p2assert.deepEqual(Lex.addStress(['G', 'AH', 'V', 'IH', 'XX', 'T'], 1), ['G', 'AH0', 'V', 'IH1', 'XX', 'T']);
    p2assert.throws(() => Lex.createGerman({ schema: 2, map: [], pre: [], post: [] }), /de-rules/);
}

async function p2EpitranSemantics() {
    const Lex = p2Lex();
    const B = await p2Build();
    const eng = (map, post) => Lex.createGerman({ schema: 1, source: 'test', normalize: 'test', map, pre: [], post: B.compileEpitranRules(post) });
    const ipa = (e, w) => e.word(w).ipa;
    // point 3: '#' is ^ in X and $ in Y
    const edge = eng([], 'a -> b / # _ #');
    p2assert.equal(ipa(edge, 'a'), 'b');
    p2assert.equal(ipa(edge, 'aa'), 'aa');
    // point 4: one left-to-right pass over non-overlapping matches; X and Y are consumed
    p2assert.equal(ipa(eng([], 'a -> b / a _'), 'aaaa'), 'abab');
    // point 5: every rule once, in file order, no fixpoint
    p2assert.equal(ipa(eng([], 'a -> b / _\nb -> c / _'), 'a'), 'c');
    p2assert.equal(ipa(eng([], 'b -> c / _\na -> b / _'), 'a'), 'b');
    // point 6: greedy map, longest key first; an unknown character passes through
    const greedy = eng([['s', 'S'], ['sc', 'X'], ['sch', 'ʃ']], '');
    p2assert.equal(ipa(greedy, 'schs'), 'ʃS');
    p2assert.equal(ipa(greedy, 'scq'), 'Xq');
    // points 1-2: lowercase + NFD in, NFC out, no diacritic stripping for deu-Latn
    p2assert.equal(ipa(eng([['ä', 'E']], ''), 'Ä'), 'E');
    p2assert.equal(ipa(eng([['x', 'a' + String.fromCodePoint(0x308)]], ''), 'x'), String.fromCodePoint(0xe4));
    p2assert.equal(ipa(eng([['e', 'E'], ['é', 'eː']], ''), 'é'), 'eː');
}

const p2TextMod = () => p2Once('text', () => { p2Lex(); return p2Load('ui/js/desktop/apps/synth-studio-speech-text.js'); });
const p2SylText = (syls) => syls.map((s) => [...s.onset, s.nucleus + s.stress, ...s.coda].join(' ')).join(' | ');

async function p2Phones() {
    const T = p2TextMod();
    p2assert.equal(T.PHONES.length, 43);
    p2assert.equal(T.VOWELS.length, 18);
    p2assert.deepEqual(T.PHONES.slice(-4), ['UE', 'OE', 'XX', 'RX']);
    for (const ok of ['AA1', 'RX0', 'RX', 'XX', 'UE2', 'ZH']) p2assert.ok(T.isPhone(ok), ok);
    for (const bad of ['K1', 'AA3', 'QQ', 'aa1', '']) p2assert.ok(!T.isPhone(bad), bad);
    p2assert.equal(Object.keys(T.LETTERS_EN).length, 26);
    p2assert.equal(Object.keys(T.LETTERS_DE).length, 29);
    for (const table of [T.LETTERS_EN, T.LETTERS_DE]) {
        for (const [letter, phones] of Object.entries(table)) {
            p2assert.ok(phones.every(T.isPhone), letter);
            p2assert.equal(phones.filter((p) => p.endsWith('1')).length, 1, letter);
        }
    }
}

async function p2Syllables() {
    const T = p2TextMod();
    const dict = await p2Dict();
    const de = p2De();
    const DE_ON = T.makeOnsets(T.ONSETS_EN, T.ONSETS_DE_EXTRA);
    const EN = [['hello', 'HH AH0 | L OW1'], ['computer', 'K AH0 M | P Y UW1 | T ER0'], ['robot', 'R OW1 | B AA2 T'],
        ['mister', 'M IH1 | S T ER0'], ['abstract', 'AE0 B | S T R AE1 K T'], ['instrument', 'IH1 N | S T R AH0 | M AH0 N T'],
        ['music', 'M Y UW1 | Z IH0 K'], ['beautiful', 'B Y UW1 | T AH0 | F AH0 L'], ['country', 'K AH1 N | T R IY0'],
        ['explain', 'IH0 K | S P L EY1 N'], ['hundred', 'HH AH1 N | D R AH0 D'], ['children', 'CH IH1 L | D R AH0 N'],
        ['singing', 'S IH1 NG | IH0 NG'], ['everything', 'EH1 V | R IY0 | TH IH2 NG'], ['monster', 'M AA1 N | S T ER0']];
    for (const [w, want] of EN) p2assert.equal(p2SylText(T.syllabify(dict.lookup(w))), want, w);
    const DE = [['Roboter', 'R AO1 | B AO0 | T RX0'], ['Sprache', 'SH P R AA1 | XX AH0'], ['Fenster', 'F EH1 N | S T RX0'],
        ['Bewegung', 'B AH0 | V EY1 | G UH0 NG'], ['vierzig', 'F IY1 R | T S IH0 XX']];
    for (const [w, want] of DE) p2assert.equal(p2SylText(T.syllabify(de.word(w).phones, DE_ON)), want, w);
    p2assert.equal(p2SylText(T.syllabify(de.word('vierzig').phones)), 'F IY1 R T | S IH0 XX');
    // RX: with a digit a nucleus, without one after a vowel a glide in the coda
    p2assert.equal(p2SylText(T.syllabify(['F', 'IY1', 'RX'])), 'F IY1 RX');
    p2assert.equal(p2SylText(T.syllabify(['B', 'AW1', 'RX0'])), 'B AW1 | RX0');
    p2assert.deepEqual(T.syllabify(['HH', 'M']), [{ onset: ['HH', 'M'], nucleus: '', coda: [], stress: 0 }]);
}

async function p2Numbers() {
    const T = p2TextMod();
    const EN = [['0', 'zero'], ['21', 'twenty-one'], ['101', 'one hundred one'], ['1105', 'eleven oh five'],
        ['1984', 'nineteen eighty-four'], ['2005', 'two thousand five'], ['2026', 'twenty twenty-six'], ['007', 'zero zero seven'],
        ['999999999', 'nine hundred ninety-nine million nine hundred ninety-nine thousand nine hundred ninety-nine']];
    for (const [n, want] of EN) p2assert.equal(T.enNumber(n), want, 'en ' + n);
    const DE = [['1', 'eins'], ['17', 'siebzehn'], ['101', 'hunderteins'], ['1984', 'neunzehnhundertvierundachtzig'],
        ['2026', 'zweitausendsechsundzwanzig'], ['3100', 'dreitausendeinhundert'], ['1001000', 'eine Million eintausend']];
    for (const [n, want] of DE) p2assert.equal(T.deNumber(n), want, 'de ' + n);
    p2assert.equal(T.enNumber('1984', { year: false }), 'one thousand nine hundred eighty-four');
    p2assert.deepEqual([T.isEnYear('2009'), T.isEnYear('2010'), T.isEnYear(1984)], [false, true, true]);
    p2assert.deepEqual([T.isDeYear('2026'), T.isDeYear('1100')], [false, true]);
}

async function p2Tokenize() {
    const T = p2TextMod();
    const rows = (s) => T.tokenize(s).map((t) => [t.kind, t.text, t.start, t.end]);
    p2assert.deepEqual(rows("Hel-lo, [HH AY1] you_2~ don't!?"), [
        ['word', 'Hel', 0, 3], ['break', '-', 3, 4], ['word', 'lo', 4, 6], ['mark', ',', 6, 7],
        ['phones', '[HH AY1]', 8, 16], ['word', 'you', 17, 20], ['join', '_', 20, 21], ['number', '2', 21, 22],
        ['melisma', '~', 22, 23], ['word', "don't", 24, 29], ['mark', '!', 29, 30], ['mark', '?', 30, 31],
    ]);
    p2assert.deepEqual(rows('[AA'), [['phones', '[AA', 0, 3]]);
    p2assert.deepEqual(rows('a "b" @'), [['word', 'a', 0, 1], ['word', 'b', 3, 4]]);
    // (amended 2026-12-16) line breaks make no token and keep the offsets exact, CRLF included
    p2assert.deepEqual(rows('a\r\nb\nc'), [['word', 'a', 0, 1], ['word', 'b', 3, 4], ['word', 'c', 5, 6]]);
}

async function p2Parse() {
    const T = p2TextMod();
    const Lex = p2Lex();
    const dict = await p2Dict();
    const german = p2De();
    const en = (s) => T.parse(s, 'en', { dict, german: null });
    const deP = (s) => T.parse(s, 'de', { dict: null, german });
    const phones2 = (r) => r.units.map((u) => u.phones.join(' ')).join(' | ');
    const FALLBACK = { unit: -1, onset: [], nucleus: 'AA', coda: [], stress: 1, melisma: false, wordStart: true, wordEnd: true, mark: null };
    // words, units and flat syllables
    const hw = en('hello world');
    p2assert.equal(hw.lang, 'en');
    p2assert.deepEqual(hw.units.map((u) => [u.text, u.start, u.end, u.source, u.error]), [['hello', 0, 5, 'dict', null], ['world', 6, 11, 'dict', null]]);
    p2assert.deepEqual(hw.units[0].syllables, [{ onset: ['HH'], nucleus: 'AH', coda: [], stress: 0 }, { onset: ['L'], nucleus: 'OW', coda: [], stress: 1 }]);
    p2assert.deepEqual(hw.syllables[0], { unit: 0, onset: ['HH'], nucleus: 'AH', coda: [], stress: 0, melisma: false, wordStart: true, wordEnd: false, mark: null });
    p2assert.deepEqual(hw.syllables.map((s) => [s.unit, s.wordStart, s.wordEnd]), [[0, true, false], [0, false, true], [1, true, true]]);
    // '-' overrides the split; between two '-' the phones form one syllable
    const mister = en('mis-ter');
    p2assert.deepEqual([mister.units[0].text, mister.units[0].end], ['mis-ter', 7]);
    p2assert.deepEqual(mister.units[0].syllables, [{ onset: ['M'], nucleus: 'IH', coda: ['S'], stress: 1 }, { onset: ['T'], nucleus: 'ER', coda: [], stress: 0 }]);
    p2assert.deepEqual(en('beau-tiful').units[0].syllables, [{ onset: ['B', 'Y'], nucleus: 'UW', coda: [], stress: 1 }, { onset: ['T', 'AH', 'F'], nucleus: 'AH', coda: ['L'], stress: 0 }]);
    // '_' joins words into one sung unit
    const joined = en('hello_world');
    p2assert.equal(joined.units.length, 1);
    p2assert.deepEqual([joined.units[0].text, joined.units[0].source], ['hello_world', 'dict']);
    p2assert.deepEqual(joined.units[0].phones, ['HH', 'AH0', 'L', 'OW1', 'W', 'ER1', 'L', 'D']);
    p2assert.deepEqual(joined.syllables, [{ unit: 0, onset: ['HH', 'AH', 'L', 'OW', 'W'], nucleus: 'ER', coda: ['L', 'D'], stress: 1, melisma: false, wordStart: true, wordEnd: true, mark: null }]);
    // '~' adds a melisma entry
    p2assert.deepEqual(en('la~ la').syllables.map((s) => [s.unit, s.melisma]), [[0, false], [0, true], [1, false]]);
    const love = en('lo~ve');
    p2assert.deepEqual([love.units[0].text, love.syllables.map((s) => s.melisma)], ['lo~ve', [false, true]]);
    // phrase marks
    p2assert.deepEqual(en('hello, world?').syllables.map((s) => s.mark), [null, ',', '?']);
    // inline phonemes, RX rules and errors
    p2assert.deepEqual(en('[F IY RX]').units[0].syllables, [{ onset: ['F'], nucleus: 'IY', coda: ['RX'], stress: 1 }]);
    const bauer = en('[B AW RX0]');
    p2assert.deepEqual([bauer.units[0].source, bauer.units[0].phones], ['inline', ['B', 'AW1', 'RX0']]);
    p2assert.equal(bauer.syllables.length, 2);
    p2assert.deepEqual(en('[hh ah0 - l ow1]').units[0].syllables, [{ onset: ['HH'], nucleus: 'AH', coda: [], stress: 0 }, { onset: ['L'], nucleus: 'OW', coda: [], stress: 1 }]);
    const err = en('[HH QQ AH1]');
    p2assert.deepEqual(err.units[0].error, { kind: 'phone', bad: ['QQ'] });
    p2assert.deepEqual(err.syllables, [FALLBACK]);
    p2assert.deepEqual(en('').syllables, [FALLBACK]);
    p2assert.deepEqual(en(' ... ').syllables, [FALLBACK]);
    // numbers
    const y = en('1984');
    p2assert.deepEqual([y.units[0].source, y.syllables.length], ['number', 5]);
    p2assert.deepEqual(y.syllables.map((s) => s.wordStart), [true, false, true, false, true]);
    const dy = deP('1984');
    p2assert.equal(dy.units[0].phones.join(' '), 'N OY1 N T S EY2 N HH UH1 N D RX0 T F IY1 RX UH1 N T AA1 XX T S IH0 XX');
    p2assert.deepEqual(dy.syllables.map((s) => s.wordStart), [true, false, true, false, true, true, true, false]);
    // spelling, dictionary, apostrophes, NRL fallback
    const qxz = en('QXZ');
    p2assert.deepEqual([qxz.units[0].source, qxz.units[0].phones.join(' '), qxz.syllables.length], ['spell', 'K Y UW1 EH1 K S Z IY1', 3]);
    p2assert.deepEqual([en('I').units[0].source, en('ABC').units[0].source], ['spell', 'dict']);
    p2assert.deepEqual(en("don't").units[0].phones, ['D', 'OW1', 'N', 'T']);
    p2assert.deepEqual(en('don' + String.fromCodePoint(0x2019) + 't').units[0].phones, ['D', 'OW1', 'N', 'T']);
    const nrl = en('blorptastic');
    p2assert.deepEqual([nrl.units[0].source, nrl.units[0].phones], ['nrl', Lex.nrlWord('blorptastic')]);
    p2assert.deepEqual(T.parse('hello', 'en', { dict: null, german: null }).units[0].phones, Lex.nrlWord('hello'));
    // German path, and German text through the English path when german is null
    const wasser = deP('Wasser');
    p2assert.deepEqual([wasser.lang, wasser.units[0].source, wasser.units[0].phones.join(' '), wasser.syllables.length], ['de', 'de', 'V AA1 S RX0', 2]);
    const zdf = deP('ZDF');
    p2assert.deepEqual([zdf.units[0].source, zdf.syllables.length], ['spell', 3]);
    const deNull = T.parse('hello', 'de', { dict, german: null });
    p2assert.deepEqual([deNull.lang, deNull.units[0].source], ['de', 'dict']);
    // (amended 2026-12-16) R4: a melisma before a join stays after the syllable it follows; R5: A_star is the article
    const mj = en('hello~_world');
    p2assert.deepEqual([mj.units.length, mj.units[0].text, mj.units[0].start, mj.units[0].end], [1, 'hello~_world', 0, 12]);
    p2assert.deepEqual(mj.syllables.map((x) => [x.melisma, x.unit]), [[false, 0], [true, 0]]);
    p2assert.deepEqual(en('la~_la~').syllables.map((x) => x.melisma), [false, true, true]);
    p2assert.equal(en('A_star').units.length, 1);
    p2assert.equal(en('A_star').units[0].phones[0], 'AH0');
    p2assert.equal(en('A_').units[0].source, 'spell');
    // R13: NFD text gives the same phones as NFC, with offsets of the text as given
    const nfd = (s) => s.normalize('NFD');
    const mad = 'M' + String.fromCodePoint(0xe4) + 'dchen sch' + String.fromCodePoint(0xf6) + 'n';
    p2assert.equal(phones2(deP(nfd(mad))), phones2(deP(mad)));
    p2assert.deepEqual(deP(nfd(mad)).units.map((u) => [u.start, u.end]), [[0, 8], [9, 15]]);
    const cafe = 'caf' + String.fromCodePoint(0xe9) + ' na' + String.fromCodePoint(0xef) + 've';
    p2assert.equal(phones2(en(nfd(cafe))), phones2(en(cafe)));
    p2assert.deepEqual(en(nfd(cafe)).units.map((u) => [u.start, u.end]), [[0, 5], [6, 12]]);
    // R13: every phone the fallbacks and the dictionary produce is in PHONES
    const known = (list, what) => { for (const p of list) p2assert.ok(T.isPhone(p), what + ': ' + p); };
    const sample = [];
    for (let i = 0, w = 7; sample.length < 2000; i++) { w = (w * 1103515245 + 12345) % 2147483648; sample.push(String.fromCodePoint(97 + (w >> 8) % 26) + String.fromCodePoint(97 + (w >> 13) % 26) + String.fromCodePoint(97 + (w >> 4) % 26) + 'e' + String.fromCodePoint(97 + (w >> 17) % 26)); }
    for (const w of sample) { known(Lex.nrlWord(w), 'nrl ' + w); known(german.word(w).phones, 'de ' + w); const d = dict.lookup(w); if (d) known(d, 'dict ' + w); }
    const dr = Lex.CMUD.decode(p2gunzipSync(p2fs.readFileSync(p2path.join(P2_ROOT, 'ui', 'js', 'vendor', 'speech', 'cmudict.bin'))));
    p2assert.ok(dr.header.phones.every((p) => T.isPhone(p)), 'every CMUD table symbol is a phone');
    // R13: a text of 2000 characters parses
    const long = 'hello world, la-la~ 1984! '.repeat(80).slice(0, 2000);
    const lp = en(long);
    p2assert.ok(lp.units.length > 300 && lp.syllables.length > 400);
    p2assert.ok(lp.units[lp.units.length - 1].end <= 2000);
    // (amended 2026-12-16) German words in capitals are words unless they have no vowel or are on the abbreviation list
    const phonesOf = (r) => r.units.map((u) => u.phones.join(' ')).join(' | ');
    p2assert.equal(phonesOf(deP('DAS IST DIE LIEBE')), phonesOf(deP('das ist die Liebe')));
    p2assert.deepEqual(deP('DAS IST DIE LIEBE').units.map((u) => u.source), ['de', 'de', 'de', 'de']);
    p2assert.deepEqual(['NASA', 'UFO', 'LIED', 'NACHT'].map((w) => deP(w).units[0].source), ['de', 'de', 'de', 'de']);
    p2assert.deepEqual(['ZDF', 'CD', 'TV', 'ABC', 'USA', 'EU', 'KI', 'LED', 'EDV', 'SOS', 'AEG'].map((w) => deP(w).units[0].source), new Array(11).fill('spell'));
    p2assert.equal(deP('Ö').units[0].source, 'spell');
    // (amended 2026-12-16) English single A: the article when a word follows on the same line, else the letter
    p2assert.deepEqual([en('A star is born').units[0].source, en('A star is born').units[0].phones.join(' ')], ['dict', 'AH0']);
    p2assert.deepEqual(['A, B', 'A\nstar', 'A', 'A 2', 'I am'].map((s) => en(s).units[0].source), ['spell', 'spell', 'spell', 'spell', 'spell']);
    p2assert.deepEqual([en('Vitamin A').units[1].source, en('Vitamin A').units[1].phones.join(' ')], ['spell', 'EY1']);
    p2assert.equal(deP('A star').units[0].source, 'spell');
    // A lone capital A next to another lone capital is the letter name; marks between the letters do not break it
    const aOf = (s, n) => [en(s).units[n].source, en(s).units[n].phones.join(' ')];
    p2assert.deepEqual(aOf('A B C', 0), ['spell', 'EY1']);
    p2assert.deepEqual(aOf('A, B, C', 0), ['spell', 'EY1']);
    p2assert.deepEqual(aOf('Plan A B', 1), ['spell', 'EY1']);
    p2assert.deepEqual(aOf('B, A cat', 1), ['spell', 'EY1']);
    p2assert.deepEqual(aOf('A cat', 0), ['dict', 'AH0']);
    p2assert.deepEqual(aOf('Plan A cat', 1), ['dict', 'AH0']);
    p2assert.deepEqual(aOf('Vitamin A', 1), ['spell', 'EY1']);
    p2assert.deepEqual(['U.S.A.', 'A.M.'].map((s) => en(s).units.map((u) => u.source).join(',')), ['spell,spell,spell', 'spell,spell']);
    // (amended 2026-12-16) a newline ends a phrase: ',' on the last syllable unless it has a mark; several count once
    const marks = (s) => en(s).syllables.map((x) => x.mark);
    p2assert.deepEqual(marks('hello\nworld'), [null, ',', null]);
    p2assert.deepEqual(marks('hello.\nworld'), [null, '.', null]);
    p2assert.deepEqual(marks('hello!\r\nworld?'), [null, '!', '?']);
    p2assert.deepEqual(marks('hello,\nworld'), [null, ',', null]);
    p2assert.deepEqual(marks('hello\n\n \r\n\nworld'), [null, ',', null]);
    p2assert.deepEqual(marks('\n\nhello'), [null, null]);
    p2assert.deepEqual(marks('hello\n'), [null, null]);
    p2assert.deepEqual(marks('hello\r\n\r\n'), [null, null]);
    p2assert.deepEqual(en('la~\nla').syllables.map((x) => (x.melisma ? 'm' : x.mark)), [',', 'm', null]);
    p2assert.deepEqual(en('la\n~ la').syllables.map((x) => (x.melisma ? 'm' : x.mark)), [',', 'm', null]);
    const crlf = en('one\r\ntwo');
    p2assert.deepEqual(crlf.units.map((u) => [u.text, u.start, u.end]), [['one', 0, 3], ['two', 5, 8]]);
    p2assert.deepEqual(crlf.syllables.map((x) => x.mark), [',', null]);
    const split = en('hello_\nworld mis-\nter');
    p2assert.deepEqual(split.units.map((u) => u.text), ['hello', 'world', 'mis', 'ter']);
    p2assert.deepEqual(en('hello\n_world').units.map((u) => u.text), ['hello', 'world']);
    // (amended 2026-12-16) a trailing r belongs to ER / RX0, so a '-' break does not leave the next consonants behind it
    p2assert.equal(p2SylText(en('under-stand').units[0].syllables), 'AH N D ER2 | S T AE1 N D');
    p2assert.equal(p2SylText(deP('wunder-bar').units[0].syllables), 'V UH N D RX1 | B AA2 RX');
    p2assert.equal(p2SylText(deP('Winter-sturm').units[0].syllables), 'V IH N T RX1 | S T UH0 RX M');
}

async function p2Notices() {
    const text = p2read('licences/THIRD_PARTY_NOTICES.md');
    const at = text.indexOf('\n## Synth Studio Retro Speech — text data (CMUdict, Epitran, NRL rules)\n');
    p2assert.ok(at > 0, 'THIRD_PARTY_NOTICES.md has the text-data section');
    const roms = text.indexOf('\n## Synth Studio Retro Speech — ROMs\n');
    p2assert.ok(roms >= 0 && roms < at, 'the text-data section follows the ROMs section');
    p2assert.ok(at < text.indexOf('\n## Browser Linux (unkernel)\n'), 'the text-data section sits before Browser Linux');
    const section = text.slice(at, text.indexOf('\n## ', at + 1));
    const notice = p2read('ui/js/vendor/speech/NOTICE.txt');
    for (const [name, bytes] of [['LICENSE', 1754], ['LICENSE.txt', 1082]]) {
        const m = new RegExp('Licence \\(' + name.replace('.', '\\.') + ', ' + bytes + ' bytes, sha256 [0-9a-f]{64}\\), verbatim:\n\n').exec(notice);
        p2assert.ok(m, 'NOTICE.txt has the ' + name + ' block');
        const licence = notice.slice(m.index + m[0].length, m.index + m[0].length + bytes).trimEnd();
        p2assert.ok(section.includes(licence), name + ' is verbatim in THIRD_PARTY_NOTICES.md');
    }
    p2assert.match(section, /left-context first-character check fixed/);
    p2assert.match(section, /NRL Report 7948/);
}

async function p2Text() {
    await p2BuildUnits();
    await p2Content();
    await p2Dictionary();
    await p2Nrl();
    await p2GermanWords();
    await p2EpitranSemantics();
    await p2Phones();
    await p2Syllables();
    await p2Numbers();
    await p2Tokenize();
    await p2Parse();
    await p2Notices();
    // ---- p2Text calls end ----
    console.log('p2Text: ok');
}

// L1 (review of plan 4): the three chips sound equally loud; LEVEL_DB is part of the score gain.
async function p3LevelCheck() {
    const { assert: A } = await p3Mods();
    const { Abi, engine, model } = await p3Stack();
    const Score = p3Load3();
    const Chips = globalThis.SynthStudioSpeechChips;
    const Pitch = globalThis.SynthStudioSpeechPitch;
    const Text = p3Global('SynthStudioSpeechText', 'ui/js/desktop/apps/synth-studio-speech-text.js');
    const dict = await p2Dict(), german = p2De();
    A.deepEqual({ ...Chips.LEVEL_DB }, { ti99: 1.5, sc01: 0, al2: 11 }, 'LEVEL_DB per chip');
    A.ok(Object.isFrozen(Chips.LEVEL_DB), 'LEVEL_DB is frozen');
    const syl = { unit: 0, onset: ['M'], nucleus: 'AA', coda: [], stress: 1, melisma: false, wordStart: true, wordEnd: true, mark: null };
    for (const chip of Chips.IDS) {
        const out = Score.sing({ chip, syllables: [syl], notes: [{ start: 0, duration: 960, pitch: p3Pitch(110), velocity: 0.8 }], controllers: [], voice: p3Voice(chip), timing: P3_TIMING, length: 960, ti99: model });
        const gain = out.voices[0].find((e) => e.kind === Abi.EV.GAIN);
        A.ok(gain, chip + ': a GAIN event');
        const want = Pitch.velocityGain(0.8) * Pitch.voiceGain(1) * Math.pow(10, Chips.gainDb(chip, 110) / 20) * Math.pow(10, Chips.LEVEL_DB[chip] / 20);
        A.ok(Math.abs(gain.value / want - 1) < 1e-9, chip + ': GAIN ' + gain.value + ' vs ' + want);
    }
    const fs = (await p3Mods()).fs, path = (await p3Mods()).path, root = (await p3Mods()).root;
    const roms = { sc01: new Uint8Array(fs.readFileSync(path.join(root, 'ui/js/vendor/speech/roms/sc01a.bin'))), al2: new Uint8Array(fs.readFileSync(path.join(root, 'ui/js/vendor/speech/roms/sp0256a-al2.bin'))) };
    const wk = p1WorkerScope(Abi);
    wk.send({ type: 'init', abiUrl: '/js/desktop/apps/synth-studio-speech-abi.js' });
    const parsed = Text.parse('Hello world, I can sing a silly song for you', 'en', { dict, german });
    const n = parsed.syllables.filter((x) => !x.melisma).length;
    A.ok(n >= 8, 'eight or more syllables: ' + n);
    const mel = [0, 2, 4, 5, 7, 7, 9, 7, 5, 4, 2, 0];
    const notes = Array.from({ length: n }, (_, i) => ({ start: i * 240, duration: 230, pitch: 57 + mel[i % 12], velocity: 0.8 }));
    const rmsDb = {};
    for (const chip of Chips.IDS) {
        const o = Score.sing({ chip, syllables: parsed.syllables, units: parsed.units, notes, controllers: [], voice: p3Voice(chip), timing: P3_TIMING, length: n * 240, ti99: model });
        const pcm = wk.self.SynthStudioSpeechWorker.renderRequest(engine, roms, { chip, clock: 0, voices: o.voices.map((v) => Abi.packEvents(v)), frames: o.frames, trim: o.trim, limit: false }).pcm;
        let sum = 0; for (let i = 0; i < pcm.length; i++) sum += pcm[i] * pcm[i];
        rmsDb[chip] = 10 * Math.log10(sum / pcm.length + 1e-20);
    }
    console.log('p3 L1 rms dBFS: ' + JSON.stringify(rmsDb));
    A.ok(Math.abs(rmsDb.ti99 - rmsDb.sc01) <= 4, 'ti99 and sc01 within 4 dB: ' + (rmsDb.ti99 - rmsDb.sc01).toFixed(1));
    A.ok(rmsDb.sc01 - rmsDb.al2 <= 5 && rmsDb.al2 <= rmsDb.sc01 + 1e-9 + 5, 'al2 at most 5 dB below sc01: ' + (rmsDb.sc01 - rmsDb.al2).toFixed(1));
}
// ---- p3Score (plan 3) ----
const p3 = {};
async function p3Mods() {
    if (p3.fs) return p3;
    p3.fs = await import('node:fs');
    p3.path = (await import('node:path')).default;
    p3.url = await import('node:url');
    p3.assert = (await import('node:assert/strict')).default;
    p3.root = p3.path.resolve(p3.path.dirname(p3.url.fileURLToPath(import.meta.url)), '..');
    return p3;
}
function p3Load(rel) {
    const src = p3.fs.readFileSync(p3.path.join(p3.root, rel), 'utf8');
    const mod = { exports: {} };
    new Function('module', 'exports', src)(mod, mod.exports);
    return mod.exports;
}
function p3Global(name, rel) {
    if (!globalThis[name]) globalThis[name] = p3Load(rel);
    return globalThis[name];
}
async function p3Stack() {
    await p3Mods();
    if (p3.stack) return p3.stack;
    const Abi = p3Load('ui/js/desktop/apps/synth-studio-speech-abi.js');
    const engine = await Abi.instantiate(p3.fs.readFileSync(p3.path.join(p3.root, 'ui/js/vendor/speech/speech.wasm')));
    const Ti99 = p3Global('SynthStudioSpeechTi99', 'ui/js/desktop/apps/synth-studio-speech-ti99.js');
    const tables = engine.tables();
    const json = JSON.parse(p3.fs.readFileSync(p3.path.join(p3.root, 'ui/js/vendor/speech/ti99-phones.json'), 'utf8'));
    const model = Ti99.prepare(json, tables);
    p3.stack = { Abi, engine, Ti99, tables, json, model };
    return p3.stack;
}
async function p3Ti99Data() {
    const { assert: A } = await p3Mods();
    const { Ti99, tables, json, model } = await p3Stack();
    A.equal(Object.keys(json.phones).length, 46, '43 phones, SIL and the dark L and R');
    A.throws(() => Ti99.validate(Object.assign({}, json, { phones: Object.assign({}, json.phones, { AA: undefined }) })), /AA/);
    A.throws(() => Ti99.validate(Object.assign({}, json, { schema: 1 })), /schema/);
    A.throws(() => Ti99.validate(Object.assign({}, json, { asp: { db: -16 } })), /asp/);
    A.throws(() => Ti99.validate(Object.assign({}, json, { phones: Object.assign({}, json.phones, { AA: { class: 'vowel', ms: 100, ms0: 50 } }) })), /AA/);
    A.equal(tables.kbits.length, 10);
    const fr = Ti99.frames(model, [
        { phone: 'SIL', ms: 50, voiced: false, hz: 110 },
        { phone: 'AA', ms: 100, voiced: true, hz: 110 },
        { phone: 'IY', ms: 100, voiced: true, hz: 110 },
        { phone: 'S', ms: 50, voiced: false, hz: 110 }], { clock: 0 });
    A.equal(fr.length, 2 + 4 + 4 + 2, 'frame count = round(ms / 25 ms)');
    fr.forEach((f) => A.equal(f.length, 13));
    A.deepEqual(fr[0], [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    A.ok(fr[2][2] > 0, 'voiced frame has a pitch index');
    A.deepEqual(fr[2].slice(3), fr[3].slice(3), 'no transition after silence: the first vowel frame is steady');
    A.notDeepEqual(fr[5].slice(3), fr[3].slice(3), 'the last AA frame moves towards IY');
    const iy = Ti99.frames(model, [{ phone: 'IY', ms: 100, voiced: true, hz: 110 }], { clock: 0 });
    const aiy = Ti99.frames(model, [{ phone: 'AA', ms: 100, voiced: true, hz: 110 }, { phone: 'IY', ms: 100, voiced: true, hz: 110 }, { phone: 'SIL', ms: 25, voiced: false, hz: 110 }], { clock: 0 });
    A.notDeepEqual(aiy[4].slice(3), iy[2].slice(3), 'the first IY frame still carries the transition');
    A.deepEqual(aiy[6].slice(3), iy[2].slice(3), 'IY is steady after the transition');
    A.equal(fr[11][2], 0, 'unvoiced frame has pitch 0');
    A.deepEqual(fr[11].slice(7), [0, 0, 0, 0, 0, 0], 'unvoiced frames carry K1-K4 only');
    A.equal(Ti99.frames(model, [{ phone: 'AA', ms: 100, voiced: true, hz: 110 }], { clock: 12 }).length, 8, 'clock +12 halves the frame period');
    const seg = Ti99.syllableSegments(model, { onset: ['T'], nucleus: 'AY', coda: [], stress: 1 });
    A.deepEqual(seg.onset.map((g) => g.phone), ['T.c', 'T'], 'a stop is closure + burst');
    A.deepEqual(seg.onset.map((g) => g.kind), ['closure', 'phone']);
    A.equal(seg.offglide[0].phone, 'AY.g');
    const total = seg.nucleus[0].ms + seg.offglide[0].ms;
    A.ok(total % 25 === 0 && Math.abs(total - json.phones.AY.ms * json.tune.durVowel) <= 12.5, 'the glide halves share the frame grid: ' + total + ' ms');
}
// New in the second TI-99 model: what a stop does to the frames around it.
async function p3Ti99Stops() {
    const { assert: A } = await p3Mods();
    const { Ti99, model } = await p3Stack();
    const run = (segs) => Ti99.frames(model, segs.map(([phone, ms]) => ({ phone, ms, voiced: !/\.c$/.test(phone) && !/^(P|T|K|B|D|G)$/.test(phone), hz: 110 })), { clock: 0 });
    // closure after a vowel: voiced stop = voice bar (voiced frames), voiceless = silence
    for (const [stop, voiced] of [['B', true], ['D', true], ['G', true], ['P', false], ['T', false], ['K', false]]) {
        const f = run([['AA', 100], [stop + '.c', 50], [stop, 25], ['AA', 100]]);
        const closure = f.slice(4, 6);
        if (voiced) closure.forEach((x) => A.ok(x[0] > 0 && x[2] > 0, stop + ' closure carries voice'));
        else closure.forEach((x) => A.deepEqual(x, [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], stop + ' closure is silent'));
        // the vowel after the burst: aspiration noise (unvoiced, energy) after P T K, voiced at once after B D G
        const v = f[7];
        A.ok(v[0] > 0, stop + ': the frame after the burst sounds');
        if (voiced) A.ok(v[2] > 0, stop + ': a vowel after a voiced stop starts voiced');
        else A.equal(v[2], 0, stop + ': a vowel after a voiceless stop starts with aspiration noise');
    }
    // the vowel after a stop starts away from its steady formants and reaches them
    const stopped = run([['B.c', 50], ['B', 25], ['AE', 200]]).slice(3), alone = run([['AE', 200]]);
    A.notDeepEqual(stopped[0].slice(3), alone[0].slice(3), 'first vowel frame after B is off the steady formants');
    A.deepEqual(stopped[stopped.length - 1].slice(3), alone[alone.length - 1].slice(3), 'the vowel reaches its steady formants');
}
// The same text gives the same frames on a fresh model and on one that has spoken other text before (the filter memo must not depend on the order).
async function p3Ti99Order() {
    const { assert: A } = await p3Mods();
    const { Ti99, tables, json } = await p3Stack();
    const texts = [['HH AH0 | L OW1 / W ER1 L D', 'G UH1 D / M AO1 R | N IH0 NG'], ['S P IY1 CH / K AH0 M | P Y UW1 | T ER0', 'AY1 / W UH1 D / L AY1 K'],
        ['IH1 N | S T R AH0 | M AH0 N T S', 'DH AH0 / B R AW1 N / F AA1 K S'], ['Y EH1 S / N OW1', 'TH AE1 NG K / Y UW1']];
    const frames = (model, spec, clock, hz) => p3Spec(spec).flatMap((syl) => { const s = Ti99.syllableSegments(model, syl); return Ti99.frames(model, [...s.onset, ...s.nucleus, ...s.offglide, ...s.coda].map((g) => ({ phone: g.phone, ms: g.ms, voiced: g.voiced, hz })), { clock }); });
    const warm = Ti99.prepare(json, tables);
    for (const group of texts) for (const spec of group) for (const clock of [0, 5]) frames(warm, spec, clock, 140);   // fill the memo in a different order
    for (const group of texts.slice().reverse()) for (const spec of group) for (const clock of [0, 7]) {
        const fresh = Ti99.prepare(json, tables);
        A.deepEqual(frames(warm, spec, clock, 110), frames(fresh, spec, clock, 110), 'order independent: ' + spec + ' clock ' + clock);
    }
}
function p3Spec(spec) { return spec.split('/').flatMap((w) => p3Word(w)); }
// Every phone in onset and coda, three vowels, two stresses, three clocks: valid chip indices and the frame count the score expects.
async function p3Ti99Indices() {
    const { assert: A } = await p3Mods();
    const { Ti99, tables, model } = await p3Stack();
    let frames = 0;
    for (const p of P3_PHONES) for (const where of ['onset', 'coda']) for (const v of ['AA', 'IY', 'UW']) for (const stress of [1, 0]) for (const clock of [-12, 0, 12]) {
        const syl = { onset: where === 'onset' ? [p] : [], nucleus: v, coda: where === 'coda' ? [p] : [], stress: stress };
        const s = Ti99.syllableSegments(model, syl), segs = [...s.onset, ...s.nucleus, ...s.offglide, ...s.coda].map((g) => ({ phone: g.phone, ms: g.ms, voiced: g.voiced, hz: 110 }));
        const f = Ti99.frames(model, segs, { clock });
        const want = segs.reduce((a, g) => a + Math.max(1, Math.round(g.ms / (25 * Math.pow(2, -clock / 12)))), 0);
        const tag = p + ' ' + where + ' ' + v + stress + ' clock ' + clock;
        A.equal(f.length, want, tag + ': frame count');
        for (const x of f) {
            A.equal(x.length, 13, tag);
            if (x[0] === 0) { A.deepEqual(x, new Array(13).fill(0), tag + ': silent frame'); continue; }
            const voiced = x[2] > 0, count = voiced ? 10 : 4;
            A.ok(x[0] >= 1 && x[0] <= 14, tag + ': energy ' + x[0]);
            A.ok(x[1] === 0 && x[2] >= 0 && x[2] <= 63, tag + ': repeat and pitch');
            for (let i = 0; i < 10; i++) A.ok(x[3 + i] >= 0 && x[3 + i] < (i < count ? 1 << tables.kbits[i] : 1), tag + ': k' + (i + 1) + ' ' + x[3 + i]);
        }
        frames += f.length;
    }
    console.log('p3 ti99 indices: ' + frames + ' frames valid');
}
const P3_VOWELS = new Set(['AA', 'AE', 'AH', 'AO', 'AW', 'AY', 'EH', 'ER', 'EY', 'IH', 'IY', 'OW', 'OY', 'UH', 'UW', 'UE', 'OE', 'RX']);
const P3_PHONES = 'AA AE AH AO AW AY B CH D DH EH ER EY F G HH IH IY JH K L M N NG OW OY P R S SH T TH UH UW V W Y Z ZH UE OE XX RX'.split(' ');
function p3Word(spec) {
    const parts = spec.split('|').map((p) => p.trim().split(/\s+/));
    return parts.map((ph, i) => {
        const v = ph.findIndex((x) => /[0-2]$/.test(x));
        return { unit: 0, onset: ph.slice(0, v), nucleus: ph[v].slice(0, -1), coda: ph.slice(v + 1), stress: Number(ph[v].slice(-1)),
            melisma: false, wordStart: i === 0, wordEnd: i === parts.length - 1, mark: null };
    });
}
async function p3ChipsCheck() {
    const { assert: A, fs, path, root } = await p3Mods();
    const { model } = await p3Stack();
    const Chips = p3Global('SynthStudioSpeechChips', 'ui/js/desktop/apps/synth-studio-speech-chips.js');
    const meas = JSON.parse(fs.readFileSync(path.join(root, 'tools/speech-wasm/measurements.json'), 'utf8'));
    // P27: measured data equals measurements.json
    A.deepEqual(Chips.LEAD, meas.leadSamples);
    A.deepEqual(Chips.LAG, meas.lagSamples);
    A.deepEqual(Chips.GAIN_TABLE, meas.gain);
    A.deepEqual(Chips.DUR, meas.durMs);
    A.deepEqual(Chips.IDS, ['ti99', 'sc01', 'al2']);
    A.equal(Chips.AL2_CODES.length, 64); A.equal(Chips.AL2_CODES[0], 'PA1'); A.equal(Chips.AL2_CODES[63], 'BB2');
    A.equal(Chips.SC01_CODES.length, 64); A.equal(Chips.SC01_CODES[3], 'PA0'); A.equal(Chips.SC01_CODES[63], 'STOP');
    // D5 octave folding at the range edges
    A.equal(Chips.foldF0('ti99', 800), 800); A.equal(Chips.foldF0('ti99', 801), 400.5);
    A.equal(Chips.foldF0('ti99', 39.9), 79.8); A.equal(Chips.foldF0('al2', 1000.1), 500.05);
    A.equal(Chips.foldF0('sc01', 50), 50); A.equal(Chips.foldF0('sc01', 49), 98);
    // P29 lead scaling, D6 gain interpolation and clamping
    // P29: lead(chip, clock) stays within 88 samples (2 ms) of the lead measured at that clock (leadByClock keys are String(clock), every step).
    // (amended 2026-12-15) The measured worst deviations are ti99 48, sc01 79 and al2 43 samples, so the limit of 88 holds.
    for (const chip of Chips.IDS) {
        for (let c = -12; c <= 12; c++) {
            const got = Chips.lead(chip, c), want = meas.leadByClock[chip][String(c)];
            A.ok(Math.abs(got - want) <= 88, 'lead ' + chip + ' clock ' + c + ': ' + got + ' vs measured ' + want);
        }
    }
    A.equal(Chips.lag('al2', 0), 0); A.equal(Chips.lag('sc01', 0), meas.lagSamples.sc01);
    // (gain decision) the table is a semitone grid: first and last grid point clamp, halfway in log f0 between two neighbours is their mean
    const gf = meas.gain.f0, last = gf.length - 1;
    A.equal(Chips.gainDb('al2', 20), meas.gain.al2[0]); A.equal(Chips.gainDb('al2', 5000), meas.gain.al2[last]);
    A.equal(Chips.gainDb('al2', gf[0]), meas.gain.al2[0]); A.equal(Chips.gainDb('al2', gf[last]), meas.gain.al2[last]);
    A.ok(Math.abs(Chips.gainDb('sc01', Math.sqrt(gf[20] * gf[21])) - (meas.gain.sc01[20] + meas.gain.sc01[21]) / 2) < 1e-6);
    A.ok(Math.abs(Chips.gainDb('ti99', Math.sqrt(gf[30] * gf[31])) - (meas.gain.ti99[30] + meas.gain.ti99[31]) / 2) < 1e-6);
    A.equal(Chips.gainDb('sc01', 110), 0);
    const ctxOf = (sylls, i) => ({ prev: sylls[i - 1] || null, next: sylls[i + 1] || null, stress: sylls[i].stress, wordStart: sylls[i].wordStart, wordEnd: sylls[i].wordEnd, ti99: model });
    const spell = (chip, spec) => {
        const sylls = p3Word(spec);
        return sylls.map((s, i) => {
            const m = Chips.map(chip, s, ctxOf(sylls, i));
            return [...m.onset, ...m.nucleus.filter((g) => !g.opt), ...m.offglide, ...m.coda].map((g) => g.name || g.phone).join(' ');
        }).join(' ');
    };
    // Every phone maps on every chip (onset and coda for consonants; RX only as a coda glide).
    for (const chip of Chips.IDS) {
        for (const p of P3_PHONES) {
            const specs = P3_VOWELS.has(p) ? [p + '1', 'AA1 RX'].slice(0, p === 'RX' ? 2 : 1) : (p === 'NG' ? ['AA1 NG'] : [p + ' AA1', 'AA1 ' + p]);
            for (const spec of specs) {
                const syl = p3Word(spec)[0];
                const m = Chips.map(chip, syl, ctxOf([syl], 0));
                const segs = [...m.onset, ...m.nucleus, ...m.offglide, ...m.coda];
                A.ok(segs.length > 0, chip + ' ' + spec);
                for (const g of segs) {
                    if (chip === 'ti99') A.ok(/^[A-Z]+(\.[a-z])?$/.test(g.phone) && model.phones[g.phone.split('.')[0]] && g.ms > 0, chip + ' ' + spec);
                    else A.ok(Number.isInteger(g.code) && g.code >= 0 && g.code < 64 && g.ms > 0, chip + ' ' + spec + ' ' + g.name);
                }
            }
        }
    }
    // AL2 datasheet rules (Table 5) on the datasheet's example words. "computer" gains PA3 before TT2 (closure after a vowel).
    const AL2 = [
        ['S IH1 K S', 'SS SS IH IH PA3 KK2 SS'], ['F AO1 R', 'FF FF OR'], ['T EH1 N', 'TT2 EH EH NN1'], ['T UW1', 'TT2 UW2'],
        ['EY1 T', 'EY PA3 TT2'], ['T AY1 M', 'TT2 AA AY MM'], ['N AY1 N', 'NN1 AA AY NN1'],
        ['K AH0 M | P Y UW1 | T ER0', 'KK1 AX MM PP YY1 UW1 PA3 TT2 ER1'], ['L EH1 | T ER0', 'LL EH EH PA3 TT2 ER1'],
        ['L IH1 | T AH0 L', 'LL IH IH PA3 TT2 EL'], ['R EH1 D', 'RR1 EH EH PA1 DD1'], ['B R EH1 D', 'BB1 RR2 EH EH PA1 DD1'],
        ['K L AA1 K', 'KK1 LL AA AA PA3 KK2'], ['K UW1 P', 'KK3 UW2 PA3 PP'], ['D EY1', 'DD2 EY'], ['AH0 | L AA1 R M', 'AX LL AR MM'],
        ['B IH1 R', 'BB2 YR'], ['B EY1 DH', 'BB2 EY DH2'], ['UE1', 'IY UW1'], ['XX AA1', 'HH2 AA AA'], ['AA1 RX', 'AA AA AX'],
    ];
    for (const [spec, want] of AL2) A.equal(spell('al2', spec), want, 'al2 ' + spec);
    A.equal(spell('al2', 'K UH1 | K IY0').split(' ').filter((n) => /^KK/.test(n)).join(' '), 'KK3 KK1', 'cookie: KK3 before UH, KK1 before IY');
    // SC-01: stressed = longest length variant, examples of spec 6.2
    for (const v of ['AA', 'AE', 'AH', 'AO', 'EH', 'IH', 'IY', 'UH', 'UW', 'EY', 'OW']) {
        const code = (stress) => Chips.map('sc01', p3Word(v + stress)[0], { stress: Number(stress), wordStart: true, wordEnd: true }).nucleus[0].code;
        A.ok(meas.durMs.sc01[code('1')] >= meas.durMs.sc01[code('0')], 'sc01 stressed ' + v + ' is the long form');
    }
    A.equal(spell('sc01', 'HH AY1').split(' ')[0], 'H');
    A.equal(spell('sc01', 'AY1').split(' ').pop(), 'I3');
    A.ok(spell('sc01', 'AA1 P').endsWith('PA0 P'));
    A.equal(spell('sc01', 'UE1'), 'IU'); A.equal(spell('sc01', 'XX AA1').split(' ')[0], 'SH');
    A.equal(spell('sc01', 'AA1 RX').split(' ').pop(), 'UH3'); A.equal(spell('sc01', 'DH AA1').split(' ')[0], 'THV');
    // ti99: stops become closure + burst, diphthongs split
    A.equal(spell('ti99', 'T AY1'), 'T.c T AY AY.g');
    // Plan 2 collapses several vowels into one syllable (beau-tiful, hello_world): vowel symbols sit in the onset. No chip throws;
    // each onset vowel becomes one vowel segment at native length (no glide, no offglide), in the right place.
    const COLLAPSED = [
        { onset: ['T', 'AH', 'F'], nucleus: 'AH', coda: ['L'], stress: 0, unit: 0, melisma: false, wordStart: false, wordEnd: true, mark: null },
        { onset: ['HH', 'AH', 'L', 'OW', 'W'], nucleus: 'ER', coda: ['L', 'D'], stress: 1, unit: 0, melisma: false, wordStart: true, wordEnd: true, mark: null },
        { onset: ['AH', 'L', 'OW'], nucleus: 'ER', coda: ['L', 'D'], stress: 1, unit: 0, melisma: false, wordStart: true, wordEnd: true, mark: null },
    ];
    for (const chip of Chips.IDS) {
        const lone = (nucleus) => Chips.map(chip, { onset: [], nucleus, coda: [], stress: 0, unit: 0, melisma: false, wordStart: false, wordEnd: false, mark: null },
            { stress: 0, wordStart: false, wordEnd: false, ti99: model }).nucleus[0];
        for (const syl of COLLAPSED) {
            const m = Chips.map(chip, syl, ctxOf([syl], 0));
            A.ok(m.onset.length >= syl.onset.length, chip + ' onset keeps every symbol');
            syl.onset.forEach((p) => {
                if (!P3_VOWELS.has(p)) return;
                const at = m.onset.findIndex((g) => (chip === 'ti99' ? g.phone === p : g.code === lone(p).code) && g.kind === 'phone');
                A.ok(at >= 0, chip + ' onset vowel ' + p + ' present');
                const g = m.onset[at];
                A.ok(g.ms > 0 && g.voiced !== false, chip + ' onset vowel ' + p + ' is a voiced segment of native length');
                if (chip === 'ti99') A.equal(g.ms, Math.max(25, Math.round(model.phones[p].ms / 25) * 25), 'ti99 onset vowel ' + p + ' keeps its table ms on the frame grid (no glide split)');
            });
        }
        // {onset:[AH, L, OW]}: vowel, then the L segment, then a vowel
        const hl = Chips.map(chip, COLLAPSED[2], ctxOf([COLLAPSED[2]], 0)).onset;
        const lName = chip === 'ti99' ? 'L' : chip === 'sc01' ? 'L' : 'LL';
        const key = (g) => (chip === 'ti99' ? g.phone : g.name);
        A.equal(key(hl[1]), lName, chip + ' L segment sits after the first onset vowel');
        A.equal(hl.length, 3, chip + ' AH L OW: three onset segments');
        A.equal(hl[0].code === undefined ? hl[0].phone : hl[0].code, chip === 'ti99' ? 'AH' : lone('AH').code, chip + ' first onset segment is the AH vowel');
        A.equal(hl[2].code === undefined ? hl[2].phone : hl[2].code, chip === 'ti99' ? 'OW' : lone('OW').code, chip + ' third onset segment is the OW vowel');
    }
}
async function p3Ti99Golden() {
    const { assert: A, fs, path, root, url } = await p3Mods();
    const mod = await import(url.pathToFileURL(path.join(root, 'scripts/build-speech-ti99.mjs')).href);
    const res = await mod.check();
    A.equal(res.ok, true, res.message);
    const notice = fs.readFileSync(path.join(root, 'ui/js/vendor/speech/NOTICE.txt'), 'utf8').replace(/\r\n/g, '\n');
    A.ok(notice.includes('6. ti99-phones.json, ti99-golden.json'), 'NOTICE section 6 heading');
    A.ok(notice.includes('Own data (MIT).'), 'NOTICE section 6 text');
}
async function p3PitchCheck() {
    const { assert: A } = await p3Mods();
    p3Global('SynthStudioSpeechChips', 'ui/js/desktop/apps/synth-studio-speech-chips.js');
    const P = p3Global('SynthStudioSpeechPitch', 'ui/js/desktop/apps/synth-studio-speech-pitch.js');
    const near = (a, b, eps, msg) => A.ok(Math.abs(a - b) <= eps, msg + ': ' + a + ' vs ' + b);
    A.equal(P.STEP, 220.5); A.equal(P.VIBRATO_DELAY_S, 0.15);
    near(P.noteHz(69), 440, 1e-9, 'A4'); near(P.noteHz(57), 220, 1e-9, 'A3'); near(P.noteHz(69, 1), 440 * Math.pow(2, 2 / 12), 1e-9, 'bend +1 = +2 semitones');
    A.equal(P.velocityGain(0.5), 0.25); A.equal(P.voiceGain(4), 0.5);
    near(P.glide(220, 440, 0.1, 0.05), 220 * Math.SQRT2, 1e-9, 'glide is exponential');
    A.equal(P.glide(220, 440, 0.1, 0.2), 440); A.equal(P.glide(220, 440, 0, 0), 440);
    A.equal(P.vibrato(1, 5, 0.149), 0, 'no vibrato before 150 ms');
    near(P.vibrato(0.5, 5, 0.15 + 0.05), 0.5, 1e-9, 'vibrato peak a quarter period after the delay');
    const syl = (stress, mark) => ({ unit: 0, onset: [], nucleus: 'AA', coda: [], stress, melisma: false, wordStart: true, wordEnd: true, mark });
    const q = P.contour([syl(0, null), syl(0, null), syl(0, '?')], {}, 'al2');
    A.ok(q[2] > q[0], 'question ends rising');
    const s = P.contour([syl(0, null), syl(1, null), syl(0, '.')], {}, 'al2');
    A.ok(s[2] < s[0], 'statement ends falling');
    A.ok(s[1] > s[0] * (1 - 0.2 * 0.5) * 1.1, 'stress rises 12%');
    near(s[0], 110, 1e-9, 'al2 speak base 110 Hz');
}
function p3Load3() {
    p3Global('SynthStudioSpeechChips', 'ui/js/desktop/apps/synth-studio-speech-chips.js');
    p3Global('SynthStudioSpeechPitch', 'ui/js/desktop/apps/synth-studio-speech-pitch.js');
    return p3Global('SynthStudioSpeechScore', 'ui/js/desktop/apps/synth-studio-speech-score.js');
}
const P3_TIMING = { tempo: 120, ppq: 480 };   // 960 ticks per second, 45.9375 samples per tick
const p3Voice = (chip) => ({ chip, speed: 1, glide: 0, vibratoDepth: 0, vibratoRate: 5.5, clock: 0 });
const p3Pitch = (hz) => 69 + 12 * Math.log2(hz / 440);
async function p3LayoutCheck() {
    const { assert: A } = await p3Mods();
    const { Abi, model } = await p3Stack();
    const Score = p3Load3();
    const Lexicon = p3Global('SynthStudioSpeechLexicon', 'ui/js/desktop/apps/synth-studio-speech-lexicon.js');
    const Text = p3Global('SynthStudioSpeechText', 'ui/js/desktop/apps/synth-studio-speech-text.js');
    A.ok(Lexicon);
    A.deepEqual(Score.EV, Abi.EV, 'score event kinds equal the ABI');
    const syl = (onset, nucleus, coda, extra) => Object.assign({ unit: 0, onset, nucleus, coda, stress: 1, melisma: false, wordStart: true, wordEnd: true, mark: null }, extra || {});
    const notes = (list) => list.map(([start, duration, pitch]) => ({ start, duration, pitch, velocity: 0.8 }));
    const lay = (syllables, list, extra) => Score.layout(Object.assign({ chip: 'al2', syllables, notes: notes(list), controllers: [], voice: p3Voice('al2'), timing: P3_TIMING, length: 7680, ti99: null }, extra || {}));
    const A1 = syl(['B'], 'AA', []), B1 = syl(['D'], 'IY', []), C1 = syl(['M'], 'OW', []);
    // one syllable per note, wrap
    let v = lay([A1, B1, C1], [[0, 480, 60], [480, 480, 62], [960, 480, 64], [1440, 480, 65]]).voices[0];
    A.deepEqual(v.map((n) => n.syl), [A1, B1, C1, A1]);
    // '~' continues the previous vowel; a leading '~' and an empty text sing "ah"
    v = lay([A1, { unit: 0, melisma: true }, B1], [[0, 480, 60], [480, 480, 62], [960, 480, 64]]).voices[0];
    A.deepEqual(v.map((n) => n.part), ['head', 'tail', 'full']); A.equal(v[1].syl, A1); A.equal(v[2].syl, B1);
    v = lay([{ unit: 0, melisma: true }, B1], [[0, 480, 60], [480, 480, 62]]).voices[0];
    A.equal(v[0].syl.nucleus, 'AA'); A.equal(v[0].part, 'full'); A.equal(v[1].syl, B1);
    v = lay([], [[0, 480, 60]]).voices[0];
    A.equal(v[0].syl.nucleus, 'AA'); A.equal(v[0].syl.stress, 1);
    const parsedEmpty = Text.parse('', 'en', { dict: null, german: null });
    A.equal(lay(parsedEmpty.syllables, [[0, 480, 60]]).voices[0][0].syl.nucleus, 'AA');
    // '-' (from the text front end) gives one syllable per note
    const parsed = Text.parse('hel-lo', 'en', { dict: null, german: null });
    const plain = parsed.syllables.filter((s) => !s.melisma);
    A.equal(plain.length, 2);
    v = lay(parsed.syllables, [[0, 480, 60], [480, 480, 62]], { units: parsed.units }).voices[0];
    A.deepEqual(v.map((n) => n.syl), plain);
    // '_' joins a unit onto one note (units[].text holds '_')
    // The trailing syllable has its own unit, so slotsOf cannot merge it into the joined slot.
    const G1 = syl(['G'], 'UH', ['D'], { wordEnd: true }), N1 = syl(['N'], 'AY', ['T'], { wordStart: true });
    const A2 = syl(['B'], 'AA', [], { unit: 1 });
    v = lay([G1, N1, A2], [[0, 960, 60], [960, 480, 62]], { units: [{ text: 'good_night' }, { text: 'ah' }] }).voices[0];
    A.equal(v.length, 3, 'two sub-notes on the joined note, then the next syllable');
    A.equal(v[0].syl, G1); A.equal(v[1].syl, N1); A.equal(v[0].t1, v[1].t0); A.equal(v[1].t1, Math.round(960 * 45.9375)); A.equal(v[2].syl, A2);
    // Plan 2's real shape: one collapsed syllable per '_' unit (earlier vowels sit in the onset). It sings on one note, and the next unit gets the next note.
    const GN = syl(['G', 'UH', 'D', 'N'], 'AY', ['T']), B2 = syl(['D'], 'IY', [], { unit: 1 });
    v = lay([GN, B2], [[0, 960, 60], [960, 480, 62]], { units: [{ text: 'good_night' }, { text: 'dee' }] }).voices[0];
    A.equal(v.length, 2, 'a collapsed joined unit is one note'); A.equal(v[0].syl, GN); A.equal(v[1].syl, B2);
    // chords: up to 4 voices, the highest kept, one syllable for the chord
    const ch = lay([A1, B1], [[0, 480, 60], [0, 480, 64], [0, 480, 67], [0, 480, 72], [0, 480, 76], [480, 480, 60]]);
    A.equal(ch.voices.length, 4); A.equal(ch.voices[0][0].pitch, 76); A.equal(ch.voices[3][0].pitch, 64);
    A.ok(ch.voices.every((vv) => vv[0].syl === A1)); A.equal(ch.voices[0][1].syl, B1); A.equal(ch.voices[1].length, 1);
    // legato: overlap ends the old note at the new note-on
    v = lay([A1, B1], [[0, 600, 60], [480, 480, 62]]).voices[0];
    A.equal(v[0].legatoOut, true); A.equal(v[1].legatoIn, true); A.equal(v[0].t1, v[1].t0);
    // shrinking: a 60 ms note keeps >= 25 ms of vowel and ends at the note end; a long note keeps native lengths
    const street = syl(['S', 'T', 'R'], 'IY', ['T', 'S']);
    const short = lay([street], [[0, 58, 60]]).voices[0][0];
    const nuc = short.segs.filter((x) => x.role === 'nucleus');
    A.ok(nuc.reduce((a, x) => a + x.len, 0) >= 44.1 * 25 - 1, 'vowel keeps 25 ms');
    const last = short.segs[short.segs.length - 1];
    A.ok(Math.abs(last.at + last.len - short.t1) <= 1, 'segments end at the note end');
    const long = lay([street], [[0, 1920, 60]]).voices[0][0];
    long.segs.filter((x) => x.role === 'onset').forEach((x) => A.ok(Math.abs(x.len - x.g.ms * 44.1) <= 1, 'native onset length'));
    // ti99 layout needs the model
    A.throws(() => Score.layout({ chip: 'ti99', syllables: [A1], notes: notes([[0, 480, 60]]), controllers: [], voice: p3Voice('ti99'), timing: P3_TIMING, length: 480, ti99: null }), /ti99/);
    A.ok(Score.layout({ chip: 'ti99', syllables: [A1], notes: notes([[0, 480, 60]]), controllers: [], voice: p3Voice('ti99'), timing: P3_TIMING, length: 480, ti99: model }).voices[0][0].segs.length > 0);
}
async function p3EngineCheck() {
    const { assert: A, fs, path, root } = await p3Mods();
    const { Abi, engine, model } = await p3Stack();
    const Score = p3Load3();
    const Chips = globalThis.SynthStudioSpeechChips;
    const Pitch = globalThis.SynthStudioSpeechPitch;
    const roms = { sc01: fs.readFileSync(path.join(root, 'ui/js/vendor/speech/roms/sc01a.bin')), al2: fs.readFileSync(path.join(root, 'ui/js/vendor/speech/roms/sp0256a-al2.bin')) };
    // (amended 2026-12-16) Every render goes through the Worker's renderRequest (DC block, trim, mix), as the user hears it.
    const wk = p1WorkerScope(Abi);
    wk.send({ type: 'init', abiUrl: '/js/desktop/apps/synth-studio-speech-abi.js' });
    const romSet = { sc01: new Uint8Array(roms.sc01), al2: new Uint8Array(roms.al2) };
    const renderWith = (out, trim, frames) => wk.self.SynthStudioSpeechWorker.renderRequest(engine, romSet,
        { chip: out.chip, clock: out.clock || 0, voices: out.voices.map((list) => Abi.packEvents(list)), frames, trim, limit: false }).pcm;
    const render = (out) => renderWith(out, out.trim, out.frames);
    // Onset checks render untrimmed (trim 0, frames = trim + frames): the real onset can lie a few hundred samples before the cut.
    const renderU = (out) => renderWith(out, 0, out.trim + out.frames);
    // Onset: first sample whose centred 2 ms RMS reaches -20 dB of the sustained RMS (200-700 ms after t0).
    const onsetOf = (pcm, from, t0) => {
        const cum = new Float64Array(pcm.length + 1);
        for (let i = 0; i < pcm.length; i++) cum[i + 1] = cum[i] + pcm[i] * pcm[i];
        const rms = (a, b) => Math.sqrt((cum[b] - cum[a]) / Math.max(1, b - a));
        const ref = rms(t0 + 8820, t0 + 30870);
        for (let i = Math.max(44, from); i < pcm.length - 44; i++) if (rms(i - 44, i + 44) >= ref * 0.1) return i;
        return -1;
    };
    const SPT = 45.9375;
    const sing = (chip, list, length, syllables) => Score.sing({ chip, syllables: syllables || [], notes: list.map(([start, duration, hz]) => ({ start, duration, pitch: p3Pitch(hz), velocity: 1 })),
        controllers: [], voice: p3Voice(chip), timing: P3_TIMING, length, ti99: model });
    const onsetErr = {}, d6Worst = {}, d6Single = {};
    for (const chip of Chips.IDS) {
        onsetErr[chip] = { start: 0, inUtt: 0, clock: 0 };
        // D4: utterance starts (tick 0 and after a 1 s rest) within +-5 ms, through the real engine
        for (const hz of [50, 110, 220, 440, 800]) {
            const out = sing(chip, [[0, 1440, hz], [2400, 1440, hz]], 4320);
            A.equal(out.trim, Math.max(0, Chips.lead(chip, 0)));
            out.voices.forEach((list) => A.equal(list[list.length - 1].kind, Abi.EV.STOP, 'every voice ends with STOP'));
            const pcm = renderU(out);
            for (const t0 of [0, Math.round(2400 * SPT)]) {
                const want = out.trim + t0;
                const on = onsetOf(pcm, Math.max(0, want - 882), want);
                onsetErr[chip].start = Math.max(onsetErr[chip].start, Math.abs(on - want));
                A.ok(Math.abs(on - want) <= 220.5, chip + ' ' + hz + ' Hz: onset ' + on + ' vs ' + want);
            }
        }
        // P29: the clock scales the lead; the trim equals Chips.lead(chip, clock) and the utterance start stays within +-5 ms at every clock step
        for (let c = -12; c <= 12; c++) {
            const outc = Score.sing({ chip, syllables: [], notes: [{ start: 0, duration: 1440, pitch: p3Pitch(110), velocity: 1 }], controllers: [],
                voice: Object.assign(p3Voice(chip), { clock: c }), timing: P3_TIMING, length: 1440, ti99: model });
            A.equal(outc.trim, Math.max(0, Chips.lead(chip, c)), chip + ' trim at clock ' + c);
            const onc = onsetOf(renderU(outc), Math.max(0, outc.trim - 882), outc.trim) - outc.trim;
            onsetErr[chip].clock = Math.max(onsetErr[chip].clock, Math.abs(onc));
            A.ok(Math.abs(onc) <= 220.5, chip + ' clock ' + c + ': onset error ' + onc);
        }
        // in-utterance onset after a 100 ms gap: al2 +-5 ms (cut), sc01 +-20 ms (commit grain), ti99 +-17.5 ms (frame grain)
        // (amended 2026-12-15) The measured sc01 lag is 1885 samples with a spread of 487 over f0; the 882-sample tolerance stays.
        const tol = { al2: 220.5, sc01: 882, ti99: 771.75 }[chip];
        const out = sing(chip, [[192, 480, 110], [768, 960, 110]], 1920);
        const t1 = Math.round(192 * SPT), t2 = Math.round(768 * SPT);
        const pcm = renderU(out);
        const w1 = out.trim + t1, w2 = out.trim + t2;
        A.ok(Math.abs(onsetOf(pcm, Math.max(0, w1 - 882), w1) - w1) <= 220.5, chip + ' first note onset');
        const on2 = onsetOf(pcm, w2 - 1323, w2);
        onsetErr[chip].inUtt = Math.abs(on2 - w2);
        A.ok(Math.abs(on2 - w2) <= tol, chip + ' in-utterance onset ' + on2 + ' vs ' + w2);
        // schedule: al2 cut at raw t - lead; sc01 PHONE at raw t - lag; ti99 frame on the grid within half a frame
        const ev = out.voices[0];
        if (chip === 'al2') A.ok(ev.some((e) => e.kind === Abi.EV.PHONE && e.p[0] === Abi.PHONE_CUT && e.time === Math.round(t2 + out.trim - Chips.lead('al2', 0))));
        if (chip === 'sc01') A.ok(ev.some((e) => e.kind === Abi.EV.PHONE && e.time === Math.round(t2 + out.trim - Chips.lag('sc01', 0))));
        if (chip === 'ti99') {
            const fr = ev.filter((e) => e.kind === Abi.EV.FRAME);
            const k = fr.findIndex((e, i) => i > 0 && e.p[0] > 0 && fr[i - 1].p[0] === 0);
            A.ok(k > 0 && Math.abs(k * 1102.5 - (t2 - t1)) <= 551.25, 'ti99 note frame ' + k);
        }
        // Every F0 event lies on the 5 ms grid or is the first F0 event of a note (within 2000 samples of that note's start).
        const offGrid = ev.filter((e) => e.kind === Abi.EV.F0 && Math.abs(e.time / Pitch.STEP - Math.round(e.time / Pitch.STEP)) >= 0.01);
        offGrid.forEach((e) => A.ok([t1, t2].some((t) => Math.abs(e.time - (t + out.trim)) <= 2000), chip + ' F0 event ' + e.time + ' is off the grid and not at a note start'));
        A.ok(offGrid.length <= 2, chip + ' at most one off-grid F0 event per note');
        // D6 (amended 2026-12-15/16, gain decision block after Task 2): the mean level over eight vowels, through the real score,
        // stays within +-3 dB of the mean at 110 Hz. Notes at both ends of the range, 80/160/320/640 Hz and two off-grid frequencies.
        const VOWELS = ['IY', 'EH', 'AE', 'AA', 'AO', 'UW', 'AH', 'ER'];
        const vsyl = (n) => ({ unit: 0, onset: [], nucleus: n, coda: [], stress: 1, melisma: false, wordStart: true, wordEnd: true, mark: null });
        const levels = (hz) => VOWELS.map((n) => {
            const p = render(sing(chip, [[0, 1000, hz]], 1000, [vsyl(n)]));
            let s = 0;
            for (let i = 8820; i < 30870; i++) s += p[i] * p[i];
            return 10 * Math.log10(s / 22050 + 1e-20);
        });
        const mean = (l) => l.reduce((a, b) => a + b, 0) / l.length;
        const refL = levels(110), ref = mean(refL);
        const r = Chips.CHIPS[chip].range;
        d6Worst[chip] = 0; d6Single[chip] = 0;
        for (const hz of [r[0], 80, 160, 320, 640, r[1], 133.7, 457.3]) {
            const l = levels(hz);
            const d = mean(l) - ref;
            d6Worst[chip] = Math.max(d6Worst[chip], Math.abs(d));
            l.forEach((x, i) => { d6Single[chip] = Math.max(d6Single[chip], Math.abs(x - refL[i])); });
            A.ok(Math.abs(d) <= 3, chip + ' mean level at ' + hz + ' Hz differs by ' + d.toFixed(2) + ' dB');
        }
    }
    console.log('p3 D4 worst onset error (samples; 220.5 = 5 ms): ' + JSON.stringify(onsetErr));
    console.log('p3 D6 worst mean deviation dB: ' + JSON.stringify(d6Worst) + ', worst single vowel dB: ' + JSON.stringify(d6Single));
    // speak, liveHead, liveTail: shapes and lengths
    const ah = { unit: 0, onset: ['HH'], nucleus: 'AY', coda: ['T'], stress: 1, melisma: false, wordStart: true, wordEnd: true, mark: '.' };
    for (const chip of Chips.IDS) {
        const sp = Score.speak({ chip, syllables: [ah], voice: p3Voice(chip), ti99: model });
        A.equal(sp.voices.length, 1); A.ok(sp.frames > 44100 * 0.2);
        const head = Score.liveHead({ chip, syllable: ah, pitch: 57, velocity: 0.8, voice: p3Voice(chip), ti99: model });
        A.equal(head.frames, 4 * 44100);
        const tail = Score.liveTail({ chip, syllable: ah, pitch: 57, velocity: 0.8, voice: p3Voice(chip), ti99: model });
        A.ok(tail.frames < 44100, 'tail is short');
        const peak = render(sp).reduce((a, x) => Math.max(a, Math.abs(x)), 0);
        A.ok(peak > 0.01, chip + ' speak is audible');
    }
    // Real parse output, sung and spoken, on all chips: no exception, sorted events, audible, expected note count.
    const Lex = p2Lex(), dict = await p2Dict(), german = p2De();
    const Text = p3Global('SynthStudioSpeechText', 'ui/js/desktop/apps/synth-studio-speech-text.js');
    A.ok(Lex);
    const lines = [['Ich bin ein Roboter', 'de'], ['Sing-ing in the rain~', 'en']];
    for (const [text, lang] of lines) {
        const parsed = Text.parse(text, lang, { dict, german });
        const nSyl = parsed.syllables.length;
        A.ok(nSyl >= 4, text + ': ' + nSyl + ' syllables');
        for (const chip of Chips.IDS) {
            const list = parsed.syllables.map((_, i) => [i * 480, 420, 57 + (i % 4)]).map(([s, d, p]) => ({ start: s, duration: d, pitch: p, velocity: 0.8 }));
            const input = { chip, syllables: parsed.syllables, units: parsed.units, notes: list, controllers: [], voice: p3Voice(chip), timing: P3_TIMING, length: nSyl * 480 + 480, ti99: model };
            const lay = Score.layout(input);
            A.equal(lay.voices.length, 1); A.equal(lay.voices[0].length, nSyl, chip + ' ' + text + ': one note per syllable entry');
            const sung = Score.sing(input);
            const spoken = Score.speak({ chip, syllables: parsed.syllables, voice: p3Voice(chip), ti99: model });
            for (const [kind, o] of [['sing', sung], ['speak', spoken]]) {
                A.equal(o.voices.length, 1, chip + ' ' + kind + ' voices');
                const e = o.voices[0];
                A.ok(e.length > 2 && e[e.length - 1].kind === Abi.EV.STOP, chip + ' ' + kind + ' ends with STOP');
                e.forEach((x, i) => { if (i) A.ok(e[i - 1].time <= x.time, chip + ' ' + kind + ' ' + text + ' events sorted at ' + i); });
                const pk = render(o).reduce((a, x) => Math.max(a, Math.abs(x)), 0);
                A.ok(pk > 0.01, chip + ' ' + kind + ' ' + text + ' audible, peak ' + pk);
            }
        }
    }
}
async function p3FixesCheck() {
    const { assert: A, fs, path, root } = await p3Mods();
    const { Abi, engine, model } = await p3Stack();
    const Score = p3Load3();
    const Chips = globalThis.SynthStudioSpeechChips;
    const Pitch = globalThis.SynthStudioSpeechPitch;
    const Text = p3Global('SynthStudioSpeechText', 'ui/js/desktop/apps/synth-studio-speech-text.js');
    const Lex = p2Lex(), dict = await p2Dict(), german = p2De();
    A.ok(Lex);
    const SPT = 45.9375;
    const roms = { sc01: new Uint8Array(fs.readFileSync(path.join(root, 'ui/js/vendor/speech/roms/sc01a.bin'))), al2: new Uint8Array(fs.readFileSync(path.join(root, 'ui/js/vendor/speech/roms/sp0256a-al2.bin'))) };
    const wk = p1WorkerScope(Abi);
    wk.send({ type: 'init', abiUrl: '/js/desktop/apps/synth-studio-speech-abi.js' });
    const renderOf = (out, extra) => wk.self.SynthStudioSpeechWorker.renderRequest(engine, roms,
        { chip: out.chip, clock: out.clock || 0, voices: out.voices.map((list) => Abi.packEvents(list)), frames: out.frames + (extra || 0), trim: out.trim, limit: false }).pcm;
    const dbfs = (pcm, a, b) => { let s = 0; for (let i = a; i < b; i++) s += pcm[i] * pcm[i]; return 10 * Math.log10(s / Math.max(1, b - a) + 1e-20); };
    const voiceAt = (chip, c) => Object.assign(p3Voice(chip), { clock: c });
    // F1: AL2 must not hum after the last phone (speak end, and the second half of a rest).
    let worstTail = -200, worstRest = -200;
    for (const text of ['Hallo, ich bin ein Roboter.', 'Hello world strengths']) {
        const parsed = Text.parse(text, text.startsWith('Hallo') ? 'de' : 'en', { dict, german });
        for (const c of [-12, 0, 6, 12]) {
            const out = Score.speak({ chip: 'al2', syllables: parsed.syllables, voice: voiceAt('al2', c), ti99: model });
            const pcm = renderOf(out, 44100);
            const d = dbfs(pcm, pcm.length - 44100, pcm.length);
            worstTail = Math.max(worstTail, d);
            A.ok(d < -80, 'al2 speak "' + text + '" clock ' + c + ': tail ' + d.toFixed(1) + ' dBFS');
        }
        for (const c of [-12, 0, 12]) {
            const n = parsed.syllables.filter((x) => !x.melisma).length;
            const list = []; for (let i = 0; i < n; i++) list.push({ start: i * 960, duration: 480, pitch: 57 + (i % 3), velocity: 1 });
            const out = Score.sing({ chip: 'al2', syllables: parsed.syllables, units: parsed.units, notes: list, controllers: [], voice: voiceAt('al2', c), timing: P3_TIMING, length: n * 960, ti99: model });
            const pcm = renderOf(out, 0);
            for (let i = 0; i < n - 1; i++) {
                const a = Math.round((i * 960 + 480) * SPT) + 22050, b = Math.round((i + 1) * 960 * SPT);
                const d = dbfs(pcm, a, b);
                worstRest = Math.max(worstRest, d);
                A.ok(d < -80, 'al2 sing "' + text + '" clock ' + c + ' rest ' + i + ': ' + d.toFixed(1) + ' dBFS');
            }
        }
    }
    // F2: on joined notes the pitch and gain change at t0 + trim, not one chip lag earlier.
    const syl = (onset, nucleus, coda) => ({ unit: 0, onset, nucleus, coda, stress: 1, melisma: false, wordStart: true, wordEnd: true, mark: null });
    const joinSyl = [syl(['M'], 'AA', []), { unit: 0, melisma: true }];
    const pitchErr = {};
    for (const chip of Chips.IDS) for (const c of [0, -12]) {
        const input = { chip, syllables: joinSyl, notes: [{ start: 0, duration: 480, pitch: 57, velocity: 1 }, { start: 480, duration: 480, pitch: 64, velocity: 1 }],
            controllers: [], voice: voiceAt(chip, c), timing: P3_TIMING, length: 960, ti99: model };
        const lay = Score.layout(input), out = Score.sing(input);
        const n2 = lay.voices[0][1], target = n2.t0 + out.trim;
        const f0 = out.voices[0].find((e) => e.kind === Abi.EV.F0 && Math.abs(e.value / n2.hzBase - 1) < 1e-6);
        A.ok(f0, chip + ' clock ' + c + ': second note F0 present');
        const gain = out.voices[0].find((e) => e.kind === Abi.EV.GAIN && e.time === f0.time);
        A.ok(gain, chip + ' clock ' + c + ': GAIN at the F0 time');
        pitchErr[chip + c] = f0.time - target;
        A.ok(Math.abs(f0.time - target) <= 100, chip + ' clock ' + c + ': pitch change ' + (f0.time - target) + ' samples from t0 + trim');
    }
    console.log('p3 F2 pitch change minus (t0 + trim), samples: ' + JSON.stringify(pitchErr));
    // Rendered check on sc01 (information only): the time the heard pitch crosses the midpoint between the two notes, minus (t0 + trim).
    {
        const hz = [110, 196], tNote = Math.round(480 * SPT);
        const out = Score.sing({ chip: 'sc01', syllables: joinSyl, notes: hz.map((h, i) => ({ start: i * 480, duration: 480, pitch: p3Pitch(h), velocity: 1 })),
            controllers: [], voice: p3Voice('sc01'), timing: P3_TIMING, length: 960, ti99: model });
        const pcm = renderOf(out, 0);
        const midLag = 44100 / Math.sqrt(hz[0] * hz[1]);
        const lagAt = (c) => { let best = 0, bl = 0; for (let L = 150; L <= 500; L++) { let a = 0; for (let k = c - 441; k < c + 441; k++) a += pcm[k] * pcm[k + L]; if (a > best) { best = a; bl = L; } } return bl; };
        let cross = -1;
        for (let c = tNote - 4410; c < tNote + 6615; c += 44) if (lagAt(c) < midLag) { cross = c; break; }
        console.log('p3 F2 sc01 rendered pitch crosses the midpoint ' + (cross < 0 ? 'n/a' : (cross - tNote) + ' samples from t0 (output is trimmed; analysis window centre, window +-441)'));
    }
    // F3: TI-99 short notes do not pile up.
    const strum = Text.parse('Strumpf pfropf trinkt schlecht', 'de', { dict, german });
    let ti99Over = 0;
    for (const dur of [30, 1]) {
        const list = []; for (let i = 0; i < 100; i++) list.push({ start: i * dur, duration: dur, pitch: 57 + (i % 5), velocity: 1 });
        const out = Score.sing({ chip: 'ti99', syllables: strum.syllables, units: strum.units, notes: list, controllers: [], voice: p3Voice('ti99'), timing: P3_TIMING, length: 100 * dur, ti99: model });
        const fr = out.voices[0].filter((e) => e.kind === Abi.EV.FRAME);
        const over = fr.length * 1102.5 - Math.round(100 * dur * SPT);
        ti99Over = Math.max(ti99Over, over);
        A.ok(over <= 1102.5 + 1, 'ti99 100 notes of ' + dur + ' ticks: frames end ' + over.toFixed(0) + ' samples after the last note');
    }
    console.log('p3 F3 ti99 worst frame overshoot (samples; 1102.5 = one frame): ' + ti99Over);
    // F4: pitch and start outside the sensible range.
    for (const chip of Chips.IDS) {
        A.ok(Number.isFinite(Chips.foldF0(chip, Infinity)) && Number.isFinite(Chips.foldF0(chip, -Infinity)) && Number.isFinite(Chips.foldF0(chip, NaN)), chip + ' foldF0 of non-finite input');
        const src = [{ start: -100, duration: 480, pitch: 20000, velocity: 1 }, { start: 400, duration: 480, pitch: -20000, velocity: 1 }, { start: 900, duration: 480, pitch: 60, velocity: 1 }];
        const copy = JSON.stringify(src);
        const out = Score.sing({ chip, syllables: [], notes: src, controllers: [], voice: p3Voice(chip), timing: P3_TIMING, length: 2000, ti99: model });
        A.equal(JSON.stringify(src), copy, chip + ' the caller notes stay unchanged');
        const live = [Score.liveHead({ chip, syllable: null, pitch: 20000, velocity: 1, voice: p3Voice(chip), ti99: model }), Score.liveTail({ chip, syllable: null, pitch: -20000, velocity: 1, voice: p3Voice(chip), ti99: model })];
        for (const o of [out].concat(live)) o.voices.forEach((list) => list.forEach((e) => {
            A.ok(e.time >= 0 && Number.isFinite(e.time) && Number.isFinite(e.value) && e.p.every(Number.isFinite), chip + ' event finite and at or after 0');
        }));
        // A note too short for any segment (138 samples of "OW" after a vowel) has no firstRaw; the F0 loop must still end.
        const aeiou = Text.parse('a e i o u', 'en', { dict, german });
        const tiny = Score.sing({ chip, syllables: aeiou.syllables, units: aeiou.units, timing: { tempo: 60, ppq: 960 }, length: 3840, controllers: [], voice: p3Voice(chip), ti99: model,
            notes: [[0, 422, 105], [981, 1920, 49], [0, 1920, 70], [720, 1920, 64], [0, 1, 41], [1200, 3, 63], [3168, 1, 53]].map(([start, duration, pitch]) => ({ start, duration, pitch, velocity: 1 })) });
        tiny.voices.forEach((list) => A.ok(list.length < 5000 && list.every((e, i) => Number.isFinite(e.time) && (!i || list[i - 1].time <= e.time)), chip + ' very short notes end and stay sorted'));
        const first = out.voices[0].filter((e) => e.time === 0 && e.kind === Abi.EV.PHONE);
        A.ok(first.length <= 2, chip + ' a negative start does not stack phones at sample 0 (' + first.length + ')');
    }
    // F5: controllers are looked up by binary search with the same result as a scan (last equal tick wins, before the first entry 0).
    {
        const ctl = [{ type: 'bend', tick: 100, value: 0.25 }, { type: 'bend', tick: 240, value: 0.5 }, { type: 'bend', tick: 240, value: 1 }, { type: 'bend', tick: 480, value: -1 }];
        const input = { chip: 'al2', syllables: [], notes: [{ start: 0, duration: 960, pitch: 57, velocity: 1 }], controllers: ctl, voice: p3Voice('al2'), timing: P3_TIMING, length: 960, ti99: model };
        const out = Score.sing(input), lay = Score.layout(input);
        const fold = lay.voices[0][0].fold, r = Chips.CHIPS.al2.range;
        const scan = (tick) => { let v = 0; for (const c of ctl) { if (c.tick > tick) break; v = c.value; } return v; };
        const f0 = out.voices[0].filter((e) => e.kind === Abi.EV.F0 && e.time % 1 === 0);
        let seen = new Set();
        f0.forEach((e) => {
            const bend = scan((e.time - out.trim) / SPT / 1);
            const want = Math.min(r[1], Math.max(r[0], Pitch.noteHz(57, bend) * fold));
            A.ok(Math.abs(e.value / want - 1) < 1e-9, 'bend lookup at ' + e.time);
            seen.add(bend);
        });
        A.ok(seen.has(0) && seen.has(1) && seen.has(-1) && seen.has(0.25), 'the bend lookup covers before-first, equal ticks and later entries: ' + [...seen]);
    }
    console.log('p3 F1 al2 worst tail / rest level dBFS: ' + worstTail.toFixed(1) + ' / ' + worstRest.toFixed(1));
}
async function p3Score() {
    await p3Ti99Data();
    await p3Ti99Stops();
    await p3Ti99Indices();
    await p3Ti99Order();
    await p3ChipsCheck();
    await p3Ti99Golden();
    await p3PitchCheck();
    await p3LayoutCheck();
    await p3EngineCheck();
    await p3FixesCheck();
    await p3LevelCheck();
    console.log('p3Score: ok');
}

// ---- p4Arrange: plan 4 (model v5, host, Arrange) ----
import p4assert from 'node:assert/strict';
import p4fs from 'node:fs';
import p4path from 'node:path';
import p4vm from 'node:vm';
import { fileURLToPath as p4FileURLToPath } from 'node:url';

const P4_ROOT = p4path.resolve(p4path.dirname(p4FileURLToPath(import.meta.url)), '..');
const P4_LANGS = ['cs', 'da', 'de', 'el', 'en', 'es', 'fr', 'hi', 'it', 'ja', 'nl', 'no', 'pl', 'pt', 'sv', 'zh'];
const P4_KEYS = ['rs_instrument', 'rs_track_label', 'rs_chip_ti99', 'rs_chip_sc01', 'rs_chip_al2', 'rs_clip_text', 'rs_clip_placeholder',
  'rs_lang', 'rs_lang_en', 'rs_lang_de', 'rs_clip_rendering', 'rs_clip_failed', 'rs_clip_too_long', 'rs_clip_empty',
  'rs_engine_failed', 'rs_dict_failed', 'rs_de_failed', 'rs_chip_unavailable'];

function p4Text(rel) { return p4fs.readFileSync(p4path.join(P4_ROOT, rel), 'utf8').replace(/\r\n/g, '\n'); }
// UMD loader: the file sees `module`, so it exports instead of touching globals.
function p4Load(rel) {
  const module = { exports: {} };
  new Function('module', 'exports', p4Text(rel))(module, module.exports);
  return module.exports;
}
// Temporarily replaces globals (Worker, fetch, AudioBuffer, SynthStudioModel, ...); returns the restore function.
function p4Swap(values) {
  const saved = Object.keys(values).map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
  for (const [k, v] of Object.entries(values)) Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
  return () => { for (const [k, d] of saved) { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; } };
}

// The 18 plan 4 strings exist in all 16 languages, keep {chip}, and are translated (only the chip names stay English).
function p4I18n() {
  const SAME_OK = new Set(['rs_chip_ti99', 'rs_chip_sc01', 'rs_chip_al2']);
  const en = JSON.parse(p4Text('ui/lang/desktop/en.json'));
  for (const lang of P4_LANGS) {
    const t = JSON.parse(p4Text('ui/lang/desktop/' + lang + '.json'));
    for (const k of P4_KEYS) {
      const v = t['synthStudio.' + k];
      p4assert.ok(typeof v === 'string' && v.trim() !== '', lang + ' has synthStudio.' + k);
      const e = en['synthStudio.' + k];
      for (const ph of e.match(/\{[a-z]+\}/g) || []) p4assert.ok(v.includes(ph), lang + ' synthStudio.' + k + ' keeps ' + ph);
      if (SAME_OK.has(k)) p4assert.equal(v, e, lang + ' keeps the chip name ' + k);
      else if (lang !== 'en') p4assert.notEqual(v, e, lang + ' translates synthStudio.' + k);
    }
  }
  p4assert.equal(en['synthStudio.rs_track_label'], 'Retro Speech ' + String.fromCodePoint(0xb7) + ' {chip}');
  p4assert.equal(en['synthStudio.rs_chip_al2'], 'SPO256-AL2');
  p4assert.equal(en['synthStudio.rs_chip_unavailable'], '{chip} is unavailable because its ROM could not be loaded.');
}

// Model v5: speech tracks and clips, ranges, errors, version handling (plan 0 model contract).
function p4Model() {
  const M = p4Load('ui/js/desktop/apps/synth-studio-model.js');
  const code = (fn) => { try { fn(); } catch (err) { return err.code || ('no code: ' + err.message); } return 'no error'; };
  const json = (x) => JSON.parse(JSON.stringify(x));
  p4assert.ok(Array.isArray(M.SPEECH_CHIPS), 'the model exports SPEECH_CHIPS');
  p4assert.deepEqual(Array.from(M.SPEECH_CHIPS), ['ti99', 'sc01', 'al2']);
  p4assert.deepEqual({ ...M.SPEECH_DEFAULTS }, { chip: 'al2', speed: 1, glide: 0.03, vibratoDepth: 0.15, vibratoRate: 5.5, clock: 0 });
  p4assert.equal(M.SPEECH_TEXT_MAX, 2000);
  p4assert.equal(M.isSpeechTrack({ instrument: 'speech' }), true);
  p4assert.equal(M.isSpeechTrack({ instrument: 'audio' }), false);
  p4assert.equal(M.isSpeechTrack(null), false);
  p4assert.equal(M.create('New').version, 3, 'create() stays v3');

  const base = () => {
    const p = M.create('Speech');
    const t = M.addTrack(p, 'speech');
    const c = M.createClip('speech', 0);
    c.speech = { text: 'hel-lo world', lang: 'en' };
    c.notes = [{ id: M.newID('note'), pitch: 57, start: 0, duration: 480, velocity: 0.9 }];
    t.clips.push(c);
    return { p, t, c };
  };
  const { p, t, c } = base();
  p4assert.equal(p.version, 5, 'addTrack(speech) lifts the project to v5');
  p4assert.deepEqual(t.speech, { chip: 'al2', speed: 1, glide: 0.03, vibratoDepth: 0.15, vibratoRate: 5.5, clock: 0 }, 'a new speech track gets the default voice');
  t.speech.speed = 1.5;
  p4assert.equal(M.SPEECH_DEFAULTS.speed, 1, 'the track voice is a copy of the defaults');
  t.speech.speed = 1;
  const valid = M.validate(p);
  p4assert.deepEqual(valid.tracks[0].clips[0].speech, { text: 'hel-lo world', lang: 'en' });
  p4assert.deepEqual(M.validate(json(valid)), valid, 'a v5 project round-trips');
  p4assert.equal(M.upgrade(valid).version, 5, 'upgrade keeps v5');
  p4assert.deepEqual(M.cloneClip(c, 960).speech, c.speech, 'cloneClip keeps the speech text');
  p4assert.equal(M.createClip('speech', 0).speech, undefined, 'a new speech clip has no text yet');

  const v2 = { version: 2, name: 'Old', tempo: 120, ppq: 480, beatsPerBar: 4, loop: { enabled: false, start: 0, end: 0 }, tracks: [], harmony: { root: 0, scale: 'major', snap: false }, scenes: [] };
  p4assert.equal(code(() => M.addTrack(v2, 'speech')), 'E_PROJECT_VERSION', 'speech needs at least a v3 project');
  const onV5 = base().p;
  M.addTrack(onV5, 'audio');
  p4assert.equal(onV5.version, 5, 'addTrack(audio) keeps a v5 project at v5');
  const onV3 = M.create('Audio');
  M.addTrack(onV3, 'audio');
  p4assert.equal(onV3.version, 4, 'addTrack(audio) still lifts v3 to v4');
  const v4 = M.validate(onV3);
  p4assert.deepEqual(M.validate(json(v4)), v4, 'a v4 project round-trips');
  p4assert.ok(!JSON.stringify(v4).includes('speech'), 'a v4 project carries no speech fields');

  const v6 = json(valid); v6.version = 6;
  p4assert.throws(() => M.validate(v6), /versions 1, 2, 3, 4 and 5/, 'version 6 is rejected');
  const v4speech = json(valid); v4speech.version = 4;
  p4assert.equal(code(() => M.validate(v4speech)), 'E_PROJECT_VERSION', 'a speech track needs v5');

  const voiceCases = [['speed', 0.49, 0.5], ['speed', 2.01, 2], ['glide', -0.01, 0], ['glide', 0.51, 0.5], ['vibratoDepth', 1.01, 1],
    ['vibratoDepth', -0.01, 0], ['vibratoRate', 0.99, 1], ['vibratoRate', 10.01, 10], ['clock', 13, 12], ['clock', -13, -12], ['clock', 1.5, 0]];
  for (const [key, bad, ok] of voiceCases) {
    const x = json(valid);
    x.tracks[0].speech[key] = bad;
    p4assert.equal(code(() => M.validate(x)), 'E_PROJECT_SPEECH', key + ' = ' + bad + ' is rejected');
    x.tracks[0].speech[key] = ok;
    p4assert.equal(M.validate(x).tracks[0].speech[key], ok, key + ' = ' + ok + ' is accepted');
  }
  const voiceBad = [['an unknown chip', (s) => { s.chip = 'c64'; }], ['a string speed', (s) => { s.speed = 'fast'; }],
    ['a missing glide', (s) => { delete s.glide; }], ['an extra key', (s) => { s.pitch = 1; }]];
  for (const [label, change] of voiceBad) {
    const x = json(valid);
    change(x.tracks[0].speech);
    p4assert.equal(code(() => M.validate(x)), 'E_PROJECT_SPEECH', 'track.speech with ' + label + ' is rejected');
  }
  const noVoice = json(valid); delete noVoice.tracks[0].speech;
  p4assert.equal(code(() => M.validate(noVoice)), 'E_PROJECT_SPEECH', 'a speech track needs track.speech');
  const nullVoice = json(valid); nullVoice.tracks[0].speech = null;
  p4assert.equal(code(() => M.validate(nullVoice)), 'E_PROJECT_SPEECH', 'track.speech must be an object');
  const misplaced = base().p;
  M.addTrack(misplaced, 'user-test').speech = { ...M.SPEECH_DEFAULTS };
  p4assert.equal(code(() => M.validate(misplaced)), 'E_PROJECT_SPEECH', 'only speech tracks carry track.speech');

  const clipCase = (speech) => { const x = json(valid); x.tracks[0].clips[0].speech = speech; return x; };
  const lf = String.fromCharCode(10);
  p4assert.deepEqual(M.validate(clipCase({ text: 'hallo' })).tracks[0].clips[0].speech, { text: 'hallo', lang: 'en' }, 'lang defaults to en');
  p4assert.equal(M.validate(clipCase({ text: 'a'.repeat(2000), lang: 'de' })).tracks[0].clips[0].speech.text.length, 2000, '2000 characters are allowed');
  p4assert.ok(M.validate(clipCase({ text: 'one' + lf + 'two' })).tracks[0].clips[0].speech.text.includes(lf), 'a line break is allowed');
  p4assert.equal(M.validate(clipCase({ text: '' })).tracks[0].clips[0].speech.text, '', 'empty text is allowed');
  const clipBad = [['2001 characters', { text: 'a'.repeat(2001) }], ['a tab', { text: 'a' + String.fromCharCode(9) + 'b' }],
    ['0x1F', { text: 'a' + String.fromCharCode(0x1f) }], ['0x7F', { text: 'a' + String.fromCharCode(0x7f) }], ['lang fr', { text: 'bonjour', lang: 'fr' }],
    ['no text', { lang: 'en' }], ['a number text', { text: 5 }], ['an extra key', { text: 'x', lang: 'en', voice: 'x' }], ['a string', 'hello']];
  for (const [label, speech] of clipBad) p4assert.equal(code(() => M.validate(clipCase(speech))), 'E_PROJECT_SPEECH', 'clip.speech with ' + label + ' is rejected');

  const onMelodic = base().p;
  const u = M.addTrack(onMelodic, 'user-test');
  const uc = M.createClip('user-test', 0); uc.speech = { text: 'x', lang: 'en' }; u.clips.push(uc);
  p4assert.equal(code(() => M.validate(onMelodic)), 'E_PROJECT_SPEECH', 'speech text lives only on speech tracks');
  const v4clip = M.create('V4'); M.addTrack(v4clip, 'audio');
  const v4u = M.addTrack(v4clip, 'user-test');
  const v4c = M.createClip('user-test', 0); v4c.speech = { text: 'x', lang: 'en' }; v4u.clips.push(v4c);
  p4assert.equal(code(() => M.validate(v4clip)), 'E_PROJECT_FIELD_UNKNOWN', 'clip.speech is unknown before v5');
  const both = base().p;
  M.addTrack(both, 'audio').clips.push({ id: M.newID('clip'), name: 'A', start: 0, length: 1920, notes: [], controllers: [],
    audio: { kind: 'rb338', song: Buffer.from('rb338-song').toString('base64'), mode: 'song', start: 0, end: 1920, frames: 88200 }, speech: { text: 'x', lang: 'en' } });
  p4assert.equal(code(() => M.validate(both)), 'E_PROJECT_SPEECH', 'an audio clip cannot carry speech text');

  const many = M.create('Many');
  for (let i = 0; i < 14; i++) M.addTrack(many, 'user-test');
  M.addTrack(many, 'speech');
  p4assert.equal(code(() => M.addTrack(many, 'speech')), 'E_PROJECT_LIMIT', 'speech tracks count toward the 15 melodic tracks');
}

// Audio engine: a speech clip with notes is one audio event fed by speechBuffer(track, clip, timing); stems pass the resolver.
async function p4Audio() {
  const M = p4Load('ui/js/desktop/apps/synth-studio-model.js');
  const created = [], timers = [], buses = new Map();
  class FakeParam { constructor(v = 0) { this.value = v; } cancelScheduledValues() {} setValueAtTime(v) { this.value = v; } setTargetAtTime(v) { this.value = v; } }
  class FakeNode {
    constructor() { this.gain = new FakeParam(); this.calls = []; }
    connect(target) { this.target = target; return this; }
    disconnect() {}
    start(...args) { this.calls.push(['start', ...args]); }
    stop(...args) { this.calls.push(['stop', ...args]); }
  }
  let sandbox = null;
  class FakeAudioContext {
    constructor() { this.currentTime = 0; this.state = 'suspended'; this.destination = new FakeNode(); sandbox.__ctx = this; }
    resume() { this.state = 'running'; return Promise.resolve(); }
    close() { return Promise.resolve(); }
    createBufferSource() { const node = new FakeNode(); created.push(node); return node; }
  }
  class FakeOfflineContext {
    constructor(_channels, _frames, rate) { this.currentTime = 0; this.rate = rate; this.destination = new FakeNode(); }
    createBufferSource() { const node = new FakeNode(); created.push(node); return node; }
    async startRendering() { return { length: 4, sampleRate: this.rate, getChannelData: () => new Float32Array(4) }; }
  }
  const voices = {
    DEFAULT_PARAMS: { tone: 0.5, reverb: 0, release: 0 },
    clamp(value, min, max, fallback) { const n = Number(value); return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback; },
    operatorsFor() { return []; },
    voiceReleaseSeconds() { return 0.008; },
    makeMix() { return { master: { gain: new FakeParam(0.78) } }; },
    createTrackBus(_c, _m, track) { const bus = { input: new FakeNode() }; buses.set(track.id, bus); return bus; },
    updateTrackBus() {},
    updateTrackParameter() {},
    scheduleMetronome() {},
    createVoice() { throw new Error('speech clips must not create voices'); },
    disposeVoice() {},
    releaseVoice() {},
    makeTrackState() { return { voices: new Set(), pending: [], sustain: false, bend: 0, mod: 0 }; },
    applyController() {},
    releaseTrackState() {}
  };
  sandbox = {
    console, Blob, AudioContext: FakeAudioContext, OfflineAudioContext: FakeOfflineContext,
    setInterval(callback, delay) { const timer = { callback, delay, cleared: false }; timers.push(timer); return timer; },
    clearInterval(timer) { if (timer) timer.cleared = true; }
  };
  sandbox.window = sandbox;
  sandbox.globalThis = sandbox;
  const ctx = p4vm.createContext(sandbox);
  ctx.SynthStudioVoices = voices;
  p4vm.runInContext(p4Text('ui/js/desktop/apps/synth-studio-audio.js'), ctx);
  const Audio = ctx.SynthStudioAudio;

  const p = M.create('Speech audio');
  p.tempo = 120;
  const t = M.addTrack(p, 'speech');
  const sung = M.createClip('speech', 1920);
  sung.speech = { text: 'hel-lo', lang: 'en' };
  sung.notes = [{ id: M.newID('note'), pitch: 60, start: 0, duration: 480, velocity: 0.8 }, { id: M.newID('note'), pitch: 62, start: 480, duration: 480, velocity: 0.8 }];
  const empty = M.createClip('speech', 3840);
  empty.speech = { text: 'nothing', lang: 'en' };
  t.clips.push(sung, empty);
  M.validate(p);

  const prep = Audio.prepareRender(p);
  const own = prep.events.filter((e) => e.track && e.track.id === t.id);
  p4assert.deepEqual([...own.map((e) => e.type)], ['audio'], 'a speech clip with notes is one audio event, without note events; an empty one is skipped');
  p4assert.equal(own[0].clip.id, sung.id);
  p4assert.equal(own[0].tick, 1920, 'the speech event sits at clip.start');
  p4assert.deepEqual(own[0].track.speech, t.speech, 'normalizeProject keeps track.speech');
  p4assert.deepEqual(own[0].clip.speech, sung.speech, 'normalizeProject keeps clip.speech');

  const calls = [];
  const buffer = { duration: 10 };
  const speechBuffer = (track, clip, timing) => { calls.push([track.id, clip.id, timing.tempo, timing.ppq]); return buffer; };
  const player = Audio.create({ audioBuffer: () => { throw new Error('speech clips must not use audioBuffer'); }, speechBuffer });
  player.setVolume(0);
  const before = timers.length;
  created.length = 0;
  const pending = player.play(p, 0);
  for (let i = 0; i < 12 && timers.length === before; i++) await Promise.resolve();
  const timer = timers.at(-1);
  p4assert.ok(timer, 'play installs its timer');
  sandbox.__ctx.currentTime = 4.5;
  timer.callback();
  p4assert.deepEqual(calls, [[t.id, sung.id, 120, 480]], 'play asks speechBuffer with the project timing');
  p4assert.equal(created.length, 1, 'one buffer source for the speech clip');
  p4assert.equal(created[0].target, buses.get(t.id).input, 'the speech clip feeds its track bus');
  player.stop();
  await pending;

  calls.length = 0;
  created.length = 0;
  await Audio.renderWav(p, { speechBuffer });
  p4assert.deepEqual(calls, [[t.id, sung.id, 120, 480]], 'renderWav asks speechBuffer with the project timing');
  p4assert.equal(created.length, 1, 'renderWav starts the speech buffer');

  const exportCtx = p4vm.createContext({ console, TextEncoder, Blob, Uint8Array, Date });
  exportCtx.window = exportCtx;
  exportCtx.globalThis = exportCtx;
  const opts = [];
  exportCtx.SynthStudioModel = M;
  exportCtx.SynthStudioAudio = { renderWav: async (_p, o) => { opts.push(o); return new Blob(['x']); } };
  p4vm.runInContext(p4Text('ui/js/desktop/apps/synth-studio-export.js'), exportCtx);
  const files = await exportCtx.SynthStudioExport.renderStems(p, { audioBuffer: () => null, speechBuffer });
  p4assert.equal(files.length, 1, 'the speech track is a stem');
  p4assert.equal(opts[0].speechBuffer, speechBuffer, 'the speech resolver reaches renderWav');
}

// MIDI export: a speech track exports its notes on GM program 54 (Synth Voice).
function p4Midi() {
  const M = p4Load('ui/js/desktop/apps/synth-studio-model.js');
  class FakeTrack {
    constructor() { this.instrument = { number: -1 }; this.notes = []; }
    addNote(n) { this.notes.push(n); }
    addPitchBend() {}
    addCC() {}
  }
  class FakeMidi {
    constructor() { this.header = { setTempo() {}, update() {} }; this.tracks = []; }
    addTrack() { const t = new FakeTrack(); this.tracks.push(t); return t; }
    toArray() { return this; }
  }
  const restore = p4Swap({ SynthStudioModel: M, SynthStudioMidiLib: { Midi: FakeMidi } });
  try {
    const MIDI = p4Load('ui/js/desktop/apps/synth-studio-midi.js');
    const p = M.create('Midi');
    M.addTrack(p, 'user-test');
    const s = M.addTrack(p, 'speech');
    const c = M.createClip('speech', 0);
    c.notes = [{ id: M.newID('note'), pitch: 64, start: 0, duration: 240, velocity: 0.7 }];
    s.clips.push(c);
    const out = MIDI.exportFile(p);
    p4assert.deepEqual(out.tracks.map((t) => t.instrument.number), [4, 54], 'speech exports as GM 54 (Synth Voice)');
    p4assert.equal(out.tracks[1].notes.length, 1, 'the speech notes are exported');
  } finally {
    restore();
  }
}

// Speech host: contract constants, P25 keys, the clip cache (ready, empty, too_long, retry, prune, retain) and
// the default render path through a FlakyWorker (first render traps with code 21, the retry renders).
async function p4Host() {
  for (const [name, file] of [['Abi', 'abi'], ['Lexicon', 'lexicon'], ['Text', 'text'], ['Chips', 'chips'], ['Ti99', 'ti99'], ['Pitch', 'pitch'], ['Score', 'score']]) {
    if (!globalThis['SynthStudioSpeech' + name]) globalThis['SynthStudioSpeech' + name] = p4Load('ui/js/desktop/apps/synth-studio-speech-' + file + '.js');
  }
  const Abi = globalThis.SynthStudioSpeechAbi;
  const Host = p4Load('ui/js/desktop/apps/synth-studio-speech-host.js');
  const M = p4Load('ui/js/desktop/apps/synth-studio-model.js');
  p4assert.equal(Host.RATE, 44100);
  p4assert.deepEqual({ ...Host.LIMITS }, { clipSeconds: 180, liveHeadSeconds: 4, voices: 4, debounceMs: 150, idleMs: 30000, cursorResetMs: 2000, crossfadeMs: 10, chordMs: 30, startMs: 30000, renderMs: 120000 });
  p4assert.ok(Object.isFrozen(Host.ASSETS), 'ASSETS is frozen');
  p4assert.equal(Host.ASSETS.wasm, '/js/vendor/speech/speech.wasm');
  p4assert.equal(Host.ASSETS.roms.al2, '/js/vendor/speech/roms/sp0256a-al2.bin');
  p4assert.equal(Host.ASSETS.worker, '/js/desktop/apps/synth-studio-speech-worker.js');
  p4assert.deepEqual({ ...Host.VOICE_DEFAULTS }, { ...M.SPEECH_DEFAULTS }, 'the host and model voice defaults agree');
  p4assert.ok(Host.versioned('/x.js').startsWith('/x.js?v='), 'versioned adds the build version');
  p4assert.equal(Host.VERSION().dict, 'pending', 'the dictionary is pending before it loads');
  p4assert.deepEqual(Object.keys(Host.VERSION()), ['engine', 'lexicon', 'text', 'chips', 'ti99', 'score', 'dict', 'de'], 'the clip key carries every module version, Lexicon.VERSION included');

  // P25 keys.
  const timing = { tempo: 120, ppq: 480 };
  const mk = () => {
    const p = M.create('Keys');
    const t = M.addTrack(p, 'speech');
    const c = M.createClip('speech', 0);
    c.speech = { text: 'hel-lo world', lang: 'en' };
    c.notes = [{ id: 'n1', pitch: 60, start: 0, duration: 480, velocity: 0.8 }, { id: 'n2', pitch: 64, start: 480, duration: 480, velocity: 0.8 }];
    t.clips.push(c);
    return { p, t, c };
  };
  const a = mk();
  const key = Host.clipKey(a.t, a.c, timing);
  p4assert.ok(key.startsWith('["speech",'), 'the P25 key starts with "speech"');
  const same = (change, label) => { const x = mk(); change(x); p4assert.equal(Host.clipKey(x.t, x.c, x.timing || timing), key, label + ' keeps the key'); };
  const differs = (change, label) => { const x = mk(); change(x); p4assert.notEqual(Host.clipKey(x.t, x.c, x.timing || timing), key, label + ' changes the key'); };
  same((x) => { x.c.start = 1920; x.c.name = 'Other'; x.c.id = 'c-other'; x.c.notes.forEach((n) => { n.id = 'z' + n.id; }); }, 'clip start, name and ids');
  same((x) => { x.c.notes.reverse(); }, 'the note order');
  same((x) => { x.t.name = 'Renamed'; x.t.volume = 0.2; x.t.mute = true; }, 'track name, volume and mute');
  differs((x) => { x.c.speech.text = 'good-bye'; }, 'the text');
  differs((x) => { x.c.speech.lang = 'de'; }, 'the language');
  differs((x) => { x.c.notes[0].pitch = 61; }, 'a pitch');
  differs((x) => { x.c.notes[0].duration = 240; }, 'a duration');
  differs((x) => { x.c.notes[0].velocity = 0.5; }, 'a velocity');
  differs((x) => { x.c.notes[1].start = 960; }, 'a note start');
  differs((x) => { x.c.controllers.push({ tick: 0, type: 'bend', value: 0.5 }); }, 'a controller');
  differs((x) => { x.c.length = 3840; }, 'the clip length');
  differs((x) => { x.timing = { tempo: 100, ppq: 480 }; }, 'the tempo');
  for (const k of ['chip', 'speed', 'glide', 'vibratoDepth', 'vibratoRate', 'clock']) {
    differs((x) => { x.t.speech[k] = k === 'chip' ? 'sc01' : x.t.speech[k] + (k === 'clock' ? 1 : 0.1); }, 'voice.' + k);
  }
  p4assert.equal(Host.clipKey({ instrument: 'user-test' }, a.c, timing), '', 'only speech tracks have keys');
  const r = Host.renderInputs(a.t, a.c, timing);
  p4assert.deepEqual(Object.keys(r.voice), ['chip', 'speed', 'glide', 'vibratoDepth', 'vibratoRate', 'clock'], 'the voice keeps the canonical key order');
  p4assert.deepEqual([r.text, r.lang, r.length, r.tempo, r.ppq], ['hel-lo world', 'en', 1920, 120, 480]);
  p4assert.deepEqual(r.notes.map((n) => [n.start, n.pitch]), [[0, 60], [480, 64]]);

  // The clip cache with injected deps.
  let renders = 0, failNext = 0;
  const deps = {
    settle: () => Promise.resolve(),
    prepareInputs: async (x) => ({ chip: x.voice.chip, clock: x.voice.clock, voices: [[{ time: 0, kind: Abi.EV.STOP }]], frames: Math.round(x.length * 60 / (x.tempo * x.ppq) * 44100), trim: 0 }),
    render: async (req) => {
      renders++;
      if (failNext > 0) { failNext--; throw Object.assign(new Error('render failed'), { code: 31 }); }
      return { pcm: new Float32Array(4), frames: req.frames, peak: 0.5 };
    },
    makeBuffer: (out) => ({ length: out.frames, numberOfChannels: 1, sampleRate: 44100 })
  };
  const clips = Host.createClips(deps);
  p4assert.equal(clips.KEEP_UNUSED, 4);
  const x1 = mk();
  p4assert.equal(clips.state(x1.t, x1.c, timing), 'none');
  const ready = [];
  await clips.prepare(x1.p, (c) => ready.push(c.id), 'w1');
  p4assert.equal(clips.state(x1.t, x1.c, timing), 'ready');
  p4assert.equal(clips.buffer(x1.t, x1.c, timing).length, 88200, 'a one-bar clip at 120 BPM is 2 s');
  p4assert.deepEqual(ready, [x1.c.id], 'onReady names the rendered clip');
  await clips.prepare(x1.p, null, 'w1');
  p4assert.equal(renders, 1, 'a cached clip is not rendered again');
  const e = mk();
  e.c.notes = [];
  await clips.prepare(e.p, null, 'w2');
  p4assert.equal(clips.state(e.t, e.c, timing), 'empty');
  p4assert.equal(renders, 1, 'an empty clip is never rendered (P11)');
  const L = mk();
  L.p.tempo = 40;
  L.c.length = 57920;
  await clips.prepare(L.p, null, 'w3');
  p4assert.equal(clips.state(L.t, L.c, { tempo: 40, ppq: 480 }), 'too_long', '57920 ticks at 40 BPM are 181 s');
  p4assert.equal(renders, 1, 'a clip over 180 s is not rendered');
  L.c.length = 57600;
  await clips.prepare(L.p, null, 'w3');
  p4assert.equal(clips.state(L.t, L.c, { tempo: 40, ppq: 480 }), 'ready', '180 s exactly still renders');
  failNext = 1;
  const f = mk();
  f.c.speech.text = 'retry me';
  await clips.prepare(f.p, null, 'w4');
  p4assert.equal(clips.state(f.t, f.c, timing), 'failed');
  p4assert.equal(clips.failed(f.t, f.c, timing), true);
  await clips.prepare(f.p, null, 'w4');
  p4assert.equal(clips.state(f.t, f.c, timing), 'ready', 'a failed clip is rendered again by the next prepare');
  clips.close();

  // F3.I4: no note starts inside the clip, so Score.sing returns no voices. The clip is 'empty', not 'failed', and nothing is rendered.
  const late = Host.createClips({ ...deps, prepareInputs: async (x) => ({ ...(await deps.prepareInputs(x)), voices: [] }) });
  const lateReady = [], rendersBefore = renders, em = mk();
  em.c.speech.text = 'late notes';
  await late.prepare(em.p, (c) => lateReady.push(c.id), 'w7');
  p4assert.equal(late.state(em.t, em.c, timing), 'empty', 'a clip without voices is empty, not failed');
  p4assert.equal(late.failed(em.t, em.c, timing), false);
  p4assert.equal(late.buffer(em.t, em.c, timing), null);
  p4assert.equal(renders, rendersBefore, 'no render is started for a clip without voices');
  p4assert.deepEqual(lateReady, [em.c.id], 'onReady still fires, so the clip bar shows the empty message');
  await late.prepare(em.p, null, 'w7');
  p4assert.equal(renders, rendersBefore, 'an empty clip is not prepared again');
  late.close();

  // Prune and retain: six versions of one clip; the oldest unused render goes, four stay (KEEP_UNUSED).
  const pr = Host.createClips(deps);
  const releaseA = pr.retain('a');
  const v = mk(), versions = [];
  for (let i = 1; i <= 6; i++) {
    v.c.speech.text = 'version ' + i;
    versions.push({ ...v.c, speech: { ...v.c.speech } });
    await pr.prepare(v.p, null, 'a');
  }
  const st = (c) => pr.state(v.t, c, timing);
  p4assert.equal(st(versions[0]), 'none', 'the oldest unused render is pruned');
  p4assert.deepEqual(versions.slice(1).map(st), ['ready', 'ready', 'ready', 'ready', 'ready'], 'four unused renders and the current one stay');
  const releaseB = pr.retain('b');
  releaseA();
  p4assert.equal(st(versions[5]), 'ready', 'another holder keeps the cache');
  releaseB();
  p4assert.equal(st(versions[5]), 'none', 'the last release clears the cache');

  // Default render path through the Worker protocol (FlakyWorker).
  const files = {
    '/js/vendor/speech/speech.wasm': new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]),
    '/js/vendor/speech/roms/sp0256a-al2.bin': new Uint8Array(2048)
  };
  const fakeFetch = async (url) => {
    const bytes = files[String(url).split('?')[0]];
    return bytes ? { ok: true, status: 200, arrayBuffer: async () => bytes.slice().buffer, json: async () => ({}) }
      : { ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0), json: async () => null };
  };
  class FakeAudioBuffer {
    constructor(o) { this.length = o.length; this.numberOfChannels = o.numberOfChannels; this.sampleRate = o.sampleRate; this.data = new Float32Array(o.length); }
    copyToChannel(src) { this.data.set(src); }
    getChannelData() { return this.data; }
  }
  // F3.I1 and F4.B1: the default prepare path hands the parsed units to Score.sing, so a `_` unit stays one slot.
  {
    let sung = null;
    const parsed = { syllables: [{ unit: 0 }, { unit: 0 }], units: [{ text: 'good_night' }] };
    const restoreUnits = p4Swap({ fetch: fakeFetch,
      SynthStudioSpeechText: { VERSION: 1, parse: () => parsed },
      SynthStudioSpeechScore: { VERSION: 1, sing: (a) => { sung = a; return { chip: a.chip, clock: 0, voices: [[{ time: 0, kind: Abi.EV.STOP }]], frames: 4410, trim: 0 }; } } });
    const HostUnits = p4Load('ui/js/desktop/apps/synth-studio-speech-host.js');
    const du = HostUnits.createClips({ // default settle: the dictionary (its failed fetch settles to 'none' before the key is built)
      render: async (req) => ({ pcm: new Float32Array(4), frames: req.frames, peak: 0.5 }),
      makeBuffer: (out) => ({ length: out.frames, numberOfChannels: 1, sampleRate: 44100 }) });
    try {
      const un = mk();
      un.c.speech.text = 'good_night';
      await du.prepare(un.p, null, 'w6');
      p4assert.equal(du.state(un.t, un.c, timing), 'ready');
      p4assert.equal(sung.units, parsed.units, 'Score.sing receives the units of the parse');
      p4assert.deepEqual([sung.units.length, sung.syllables.length], [1, 2], 'two syllables of one `_` unit stay one slot');
    } finally {
      du.close();
      HostUnits.renderer().close();
      restoreUnits();
    }
  }

  let workerRenders = 0;
  const engineMessages = [], renderMessages = [];
  class FlakyWorker {
    postMessage(m) {
      const reply = (d) => setImmediate(() => this.onmessage && this.onmessage({ data: d }));
      if (m.type === 'init') reply({ type: 'ready' });
      else if (m.type === 'engine') { engineMessages.push(m); reply({ type: 'engineReady', chips: { ti99: true, sc01: false, al2: true } }); }
      else if (m.type === 'render') {
        workerRenders++;
        renderMessages.push(m);
        if (workerRenders === 1) reply({ type: 'failed', id: m.id, code: 21, engineCode: -102 });
        else reply({ type: 'rendered', id: m.id, pcm: new Float32Array([0, 0.25, -0.5, 0]).buffer, frames: 4, peak: 0.5 });
      }
    }
    terminate() {}
  }
  const restore = p4Swap({ Worker: FlakyWorker, fetch: fakeFetch, AudioBuffer: FakeAudioBuffer });
  const dc = Host.createClips({ settle: () => Promise.resolve(), prepareInputs: deps.prepareInputs });
  try {
    const w = mk();
    w.c.speech.text = 'worker path';
    await dc.prepare(w.p, null, 'w5');
    p4assert.equal(dc.state(w.t, w.c, timing), 'failed', 'a trapped render fails the clip');
    await dc.prepare(w.p, null, 'w5');
    p4assert.equal(dc.state(w.t, w.c, timing), 'ready', 'the next prepare renders it again');
    p4assert.equal(workerRenders, 2, 'exactly one retry');
    const b = dc.buffer(w.t, w.c, timing);
    p4assert.deepEqual([b.sampleRate, b.numberOfChannels, Array.from(b.data)], [44100, 1, [0, 0.25, -0.5, 0]], 'the PCM becomes a mono 44.1 kHz AudioBuffer');
    p4assert.equal(engineMessages.length, 1, 'the engine is loaded once');
    p4assert.ok(engineMessages[0].module, 'the compiled module is posted');
    p4assert.equal(engineMessages[0].roms.sc01, null, 'a missing ROM is null');
    p4assert.equal(engineMessages[0].roms.al2.byteLength, 2048, 'the al2 ROM is posted');
    p4assert.ok(renderMessages.every((m) => m.limit === true && m.voices.length === 1 && m.voices[0] instanceof ArrayBuffer && m.voices[0].byteLength === 40), 'each voice is packed into its own 40-byte-per-event buffer');
    p4assert.deepEqual(Host.status().chips, { ti99: true, sc01: false, al2: true });
    p4assert.equal(Host.status().state, 'ready');
  } finally {
    dc.close();
    Host.renderer().close();
    restore();
  }

  // A wasm that does not compile fails the engine.
  const Host2 = p4Load('ui/js/desktop/apps/synth-studio-speech-host.js');
  files['/js/vendor/speech/speech.wasm'] = new Uint8Array(0);
  const restore2 = p4Swap({ Worker: FlakyWorker, fetch: fakeFetch, AudioBuffer: FakeAudioBuffer });
  try {
    const s2 = await Host2.ready();
    p4assert.equal(s2.state, 'failed', 'an engine that does not compile reports failed');
  } finally {
    Host2.renderer().close();
    restore2();
  }
}

// Editor: speech lane clips, the clip bar host and the move guard; line 9 (backslash-u audio label) untouched.
function p4Editor() {
  const src = p4Text('ui/js/desktop/apps/synth-studio-editor.js');
  const lines = src.split('\n');
  const bs = String.fromCharCode(92);
  p4assert.equal(lines[8], "    const audioLabel = c => 'RB-338 " + bs + "u00b7 ' + Math.max(1, Math.round(c.length / BAR));", 'line 9 (the audio label) is untouched');
  p4assert.equal(src.split(bs + 'u').length - 1, 1, 'the editor still has exactly one backslash-u escape');
  p4assert.ok(src.includes("const isSpeechTrack = t => !!t && t.instrument === 'speech';"), 'the editor has isSpeechTrack');
  p4assert.ok(src.includes("(c.audio ? 'ss-clip-audio ' : isSpeechTrack(t) ? 'ss-clip-speech ' : '')"), 'speech lane clips get ss-clip-speech');
  p4assert.ok(src.includes('esc(c.audio ? audioLabel(c) : isSpeechTrack(t) ? speechLabel(c) : c.name)'), 'speech lane clips show their text');
  p4assert.ok(src.includes(`(isSpeechTrack(track) ? '<div class="ss-rs-clipbar" data-rs-clipbar data-track-id="' + esc(track.id) + '" data-clip-id="' + esc(clip.id) + '"></div>' : '')`), 'the piano roll starts with the clip bar host');
  p4assert.ok(src.includes("if (isSpeechTrack(track)) options.onSpeechClip?.({ host: editor.querySelector('[data-rs-clipbar]'), trackId: track.id, clipId: clip.id, track, clip });"), 'the editor calls onSpeechClip');
  p4assert.ok(src.includes('isSpeechTrack(src) !== isSpeechTrack(dst)'), 'clips do not move between speech and other lanes');
  p4assert.ok(src.includes('aria-label="' + "' + esc(isSpeechTrack(t) ? speechLabel(c) : c.name) + '" + '"'), 'a speech clip on the lane has its text as aria-label (L6)');
  const labelLine = lines.find((l) => l.includes('const speechLabel = '));
  p4assert.ok(labelLine, 'the editor has speechLabel');
  const speechLabel = new Function(labelLine.trim() + ' return speechLabel;')();
  const lf = String.fromCharCode(10);
  p4assert.equal(speechLabel({ name: 'Clip', speech: { text: '  hel-lo ' + lf + '  world  ' } }), 'hel-lo world', 'whitespace collapses');
  p4assert.equal(speechLabel({ name: 'Clip', speech: { text: 'x'.repeat(45) } }), 'x'.repeat(40), 'the label keeps 40 characters');
  p4assert.equal(speechLabel({ name: 'Clip' }), 'Clip', 'an empty text shows the clip name');
}

// Registration: module-loader loads the eight speech scripts between SID and synth-studio.js, and the stylesheet.
function p4Registration() {
  const loader = p4Text('ui/js/desktop/core/module-loader.js');
  const speech = ['abi', 'lexicon', 'text', 'chips', 'ti99', 'pitch', 'score', 'host'].map((n) => "'/js/desktop/apps/synth-studio-speech-" + n + ".js'");
  const at = loader.indexOf(speech.join(', '));
  p4assert.ok(at > 0, 'module-loader lists the eight speech scripts in order');
  p4assert.ok(loader.indexOf("'/js/desktop/bundles/synth-studio-sid.bundle.js'") < at && at < loader.indexOf("'/js/desktop/apps/synth-studio.js'"), 'the speech scripts load after SID and before synth-studio.js');
  p4assert.ok(loader.includes("'/css/desktop-app-synth-studio-sid.css', '/css/desktop-app-synth-studio-speech.css'"), 'module-loader loads the speech stylesheet');
  const css = p4Text('ui/css/desktop-app-synth-studio-speech.css');
  p4assert.ok(css.startsWith('/* SPDX-License-Identifier: MIT */'), 'the stylesheet has the SPDX header');
  const section = css.slice(css.indexOf('/* ---- plan 4: Arrange ---- */'));
  p4assert.ok(section.startsWith('/* ---- plan 4: Arrange ---- */'), 'the plan 4 section marker');
  for (const sel of ['.ss-clip.ss-clip-speech', '.ss-rs-clipbar', '.ss-rs-cliptext', '.ss-rs-lang', '[data-rs-clipstate="ready"]', '.ss-rs-tag', '.ss-rs-lib-icon']) {
    p4assert.ok(section.includes(sel), 'plan 4 CSS has ' + sel);
  }
  p4assert.ok(!/url\(/.test(css), 'the stylesheet loads nothing');
}

// synth-studio.js wiring (static; the browser test runs the flow). The RB-338, Tracker and SID strings stay.
function p4App() {
  const app = p4Text('ui/js/desktop/apps/synth-studio-clips.js') + p4Text('ui/js/desktop/apps/synth-studio.js');
  for (const s of [
    "const isSpeechTrack = t => !!t && t.instrument === 'speech';",
    "const speechChipLabel = t => tr('rs_track_label', { chip: tr('rs_chip_' + (t.speech?.chip || 'al2')) });",
    "const instLabel = t => isAudioTrack(t) ? 'RB-338' : isSpeechTrack(t) ? speechChipLabel(t) : (P.get(t.instrument)?.name || t.instrument);",
    'window.SynthStudioAudio.create({ audioBuffer: clipBuffer, speechBuffer: speechClipBuffer })',
    'onSpeechClip: info => { renderSpeechClip(info); speechClipOpen(info); },',
    "'data-rs-cliptext'",
    'const spHost = () => window.SynthStudioSpeechHost?.clips ? window.SynthStudioSpeechHost : null;',
    'function speechClipBuffer(track, clip, timing) { return spHost()?.clips.buffer(track, clip, timing) || null; }',
    'if (spRelease || p.tracks.some(isSpeechTrack)) runs.push(prepareSpeech(p));',
    'if (!kinds.size && !runs.length) return Promise.resolve();',
    'if (currentProject.tracks.some(isSpeechTrack)) scheduleSpeechPrepare();',
    "if (data.type !== 'pattern' && String(data.id).startsWith('speech-')) {",
    "{ id: 'speech', name: tr('rs_instrument') }, { id: 'gm', name: 'General MIDI' }",
    "if (src.speech) copy.speech = { ...src.speech };",
    "note.release = t.instrument === 'speech' ? speechNoteOn(t, pitch, velocity, key) : audio.noteOn(sound.liveTrack(t), pitch, velocity);",
    '{ audioBuffer: clipBuffer, speechBuffer: speechClipBuffer, onProgress:',
    'renderWav(snapshot, { audioBuffer: clipBuffer, speechBuffer: speechClipBuffer })',
    "'<span class=\"ss-insp-audio-tag ss-rs-tag\">' + esc(speechChipLabel(t)) + '</span>'",
    'spRelease?.(); spRelease = null;'
  ]) p4assert.ok(app.includes(s), 'synth-studio.js has: ' + s);
  p4assert.equal((app.match(/\blet\b[^;\n]*\bspRelease\b/g) || []).length, 1, 'spRelease is declared once');
  // L2, L5 and L6 of the review: one flush function, called first by everything that reads or changes the project.
  for (const s of [
    'function flushSpeechText() {',
    'if (!clips.committing()) flushSpeechText();',
    'function updatedHistory(direction) { if (blocked()) return; flushSpeechText(); stop();',
    'async function play(at = cursor, override, onStarted) {' + String.fromCharCode(10) + '            flushSpeechText();',
    'async function replaceProject(p) { flushSpeechText(); stop();',
    "open: () => { flushSpeechText(); stop(); return storage.open(); },",
    "save: () => { flushSpeechText(); return storage.save(false); },",
    "saveAs: () => { flushSpeechText(); return storage.save(true); },",
    '{ e.preventDefault(); flushSpeechText(); storage.save(e.shiftKey).catch(fail); return; }',
    'flushSpeechText(); stop(); await stage?.guard();',
    'try { flushSpeechText(); } catch (_) { /* the window is going away */ }',
    "window.addEventListener('pointerdown', () => { spPointer = true; }, { capture: true, signal });",
    "input.addEventListener('keydown', e => {",
    "else if (spDraft.text !== spDraft.base && speechDraftClip(spDraft)) later(flushSpeechText, 0);",
    'function speechMessage(t, c, timing, state = speechState(t, c, timing)) {',
    'if (project().tracks.some(isSpeechTrack)) { await waitForSpeech(epoch);',
    'SPEECH_WAIT_MS = 10000',
    "const problem = speechProblem(project()); if (problem) notice(problem);",
    ": speechProblem(snapshot));",
    "else if (state === 'ready') spShown.delete(key);",
    "&& (x.speech?.chip || 'al2') === chip);"
  ]) p4assert.ok(app.includes(s), 'synth-studio.js has: ' + s);
  p4assert.ok(app.includes('const state = speechState(t, c, timing), message = speechMessage(t, c, timing, state);'), 'the clip bar takes its message from speechMessage');
  for (const s of ['const kinds = new Set(clipRetained);', 'let rbRelease = null, tkRelease = null, sdRelease = null;', 'sdRelease?.(); sdRelease = null;',
    'H.clips.prepare(p, () => clipProgress.progress(), id)']) p4assert.ok(app.includes(s), 'still intact: ' + s);
  const en = JSON.parse(p4Text('ui/lang/desktop/en.json'));
  const used = new Set([...app.matchAll(/'(rs_[a-z0-9_]*[a-z0-9])'/g)].map((m) => m[1]));
  for (const k of used) p4assert.equal(typeof en['synthStudio.' + k], 'string', 'en has synthStudio.' + k);
  for (const k of ['rs_instrument', 'rs_track_label', 'rs_clip_text', 'rs_clip_placeholder', 'rs_lang', 'rs_clip_rendering', 'rs_clip_failed',
    'rs_clip_too_long', 'rs_clip_empty', 'rs_engine_failed', 'rs_dict_failed', 'rs_de_failed', 'rs_chip_unavailable']) p4assert.ok(used.has(k), 'the app uses ' + k);
  const cleanLine = app.split('\n').find((l) => l.trim().startsWith('function cleanSpeechText(value)'));
  p4assert.ok(cleanLine, 'cleanSpeechText is a one-line function');
  const clean = new Function('M', cleanLine.trim() + ' return cleanSpeechText;')({ SPEECH_TEXT_MAX: 2000 });
  p4assert.equal(clean('a' + String.fromCharCode(9) + 'b' + String.fromCharCode(0x7f)), 'a b ', 'control characters become spaces');
  p4assert.equal(clean('x'.repeat(2100)).length, 2000, 'the text is cut at SPEECH_TEXT_MAX');
}

// L3, L4 and the prune part of L6 (review of plan 4): failed downloads are retried, a Worker that hangs is stopped.
async function p4HostRetry() {
  const Abi = globalThis.SynthStudioSpeechAbi;
  const M = p4Load('ui/js/desktop/apps/synth-studio-model.js');
  const timing = { tempo: 120, ppq: 480 };
  const mk = (text) => {
    const p = M.create('Retry');
    const t = M.addTrack(p, 'speech');
    const c = M.createClip('speech', 0);
    c.speech = { text: text || 'hel-lo world', lang: 'en' };
    c.notes = [{ id: 'n1', pitch: 60, start: 0, duration: 480, velocity: 0.8 }];
    t.clips.push(c);
    return { p, t, c };
  };
  const bytes = { wasm: new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]) };
  let down = new Set();
  const files = { '/js/vendor/speech/speech.wasm': () => bytes.wasm, '/js/vendor/speech/roms/sp0256a-al2.bin': () => new Uint8Array(2048),
    '/js/vendor/speech/roms/sc01a.bin': () => new Uint8Array(512), '/js/vendor/speech/cmudict.bin': () => new Uint8Array(8), '/js/vendor/speech/de-rules.json': () => new Uint8Array(8) };
  const fetches = {};
  const fakeFetch = async (url) => {
    const name = String(url).split('?')[0];
    fetches[name] = (fetches[name] || 0) + 1;
    if (down.has(name) || !files[name]) return { ok: false, status: down.has(name) ? 503 : 404, arrayBuffer: async () => new ArrayBuffer(0), json: async () => null };
    const b = files[name]();
    return { ok: true, status: 200, arrayBuffer: async () => b.slice().buffer, json: async () => ({}) };
  };
  class FakeAudioBuffer {
    constructor(o) { this.length = o.length; this.sampleRate = o.sampleRate; this.data = new Float32Array(o.length); }
    copyToChannel(src) { this.data.set(src); }
  }
  const Lex = { VERSION: 1, DICT_ID: 'dict-test', openDictionary: async () => ({ id: 'dict' }), createGerman: async () => ({ id: 'de' }) };
  const prepareInputs = async (x) => ({ chip: x.voice.chip, clock: 0, voices: [[{ time: 0, kind: Abi.EV.STOP }]], frames: 4410, trim: 0 });
  const buf = (out) => ({ length: out.frames });

  // Timers that are set and neither fired nor cleared (the Worker timers must not leak).
  const open = new Set();
  const realSet = globalThis.setTimeout, realClear = globalThis.clearTimeout;
  const wrapSet = (fn, ms, ...a) => { const t = realSet(() => { open.delete(t); fn(...a); }, ms); open.add(t); return t; };
  const wrapClear = (t) => { open.delete(t); realClear(t); };

  // L3: the dictionary and the German rules are fetched again after a failure; the state stays 'failed' during the retry.
  {
    const restore = p4Swap({ fetch: fakeFetch, SynthStudioSpeechLexicon: Lex, AudioBuffer: FakeAudioBuffer });
    try {
      const H = p4Load('ui/js/desktop/apps/synth-studio-speech-host.js');
      const x = mk();
      p4assert.deepEqual([H.VERSION().dict, H.VERSION().de], ['pending', 'pending'], 'both are pending before the first load');
      down = new Set(['/js/vendor/speech/cmudict.bin', '/js/vendor/speech/de-rules.json']);
      p4assert.equal(await H.dictionary(), null);
      p4assert.equal(await H.german(), null);
      p4assert.deepEqual([H.status().dict, H.status().german, H.VERSION().dict, H.VERSION().de], ['failed', 'failed', 'none', 'none'], 'a failed load is part of the key');
      const keyFailed = H.clipKey(x.t, x.c, timing);
      let renders = 0;
      const clips = H.createClips({ prepareInputs, makeBuffer: buf, render: async (req) => { renders++; return { pcm: new Float32Array(4), frames: req.frames, peak: 0.5 }; } });
      await clips.prepare(x.p, null, 'w');
      p4assert.equal(clips.state(x.t, x.c, timing), 'ready');
      p4assert.equal(renders, 1);
      down = new Set();
      const d1 = H.dictionary(), g1 = H.german();
      p4assert.deepEqual([H.status().dict, H.status().german], ['failed', 'failed'], 'a repeated load does not set the state back to loading');
      await Promise.all([d1, g1]);
      p4assert.deepEqual([H.status().dict, H.status().german, H.VERSION().dict, H.VERSION().de], ['ready', 'ready', 'dict-test', 'ready']);
      p4assert.notEqual(H.clipKey(x.t, x.c, timing), keyFailed, 'the key changes when the rules arrive');
      p4assert.equal(clips.state(x.t, x.c, timing), 'none', 'the render of the failed rules is not used for the new key');
      await clips.prepare(x.p, null, 'w');
      p4assert.equal(clips.state(x.t, x.c, timing), 'ready');
      p4assert.equal(renders, 2, 'a new render after the rules loaded');
      p4assert.equal(await H.dictionary(), await H.dictionary(), 'a loaded dictionary is kept');
      clips.close();
    } finally { restore(); }
  }

  // L3: a ROM that failed becomes available after the next prepare; the engine is posted again.
  {
    const engineMessages = [];
    class RomWorker {
      postMessage(m) {
        const reply = (d) => setImmediate(() => this.onmessage && this.onmessage({ data: d }));
        if (m.type === 'init') reply({ type: 'ready' });
        else if (m.type === 'engine') { engineMessages.push(m); this.al2 = !!m.roms.al2; reply({ type: 'engineReady', chips: { ti99: true, sc01: !!m.roms.sc01, al2: this.al2 } }); }
        else if (m.type === 'render') {
          if (!this.al2) reply({ type: 'failed', id: m.id, code: 22, engineCode: 0 });
          else reply({ type: 'rendered', id: m.id, pcm: new Float32Array([0, 0.5]).buffer, frames: 2, peak: 0.5 });
        }
      }
      terminate() {}
    }
    const restore = p4Swap({ fetch: fakeFetch, SynthStudioSpeechLexicon: Lex, AudioBuffer: FakeAudioBuffer, Worker: RomWorker });
    const H = p4Load('ui/js/desktop/apps/synth-studio-speech-host.js');
    const clips = H.createClips({ settle: () => Promise.resolve(), prepareInputs });
    try {
      const x = mk('rom retry');
      down = new Set(['/js/vendor/speech/roms/sp0256a-al2.bin']);
      await clips.prepare(x.p, null, 'w');
      p4assert.equal(clips.state(x.t, x.c, timing), 'failed', 'a chip without its ROM fails the clip');
      p4assert.equal(H.status().chips.al2, false);
      down = new Set();
      await clips.prepare(x.p, null, 'w');
      p4assert.equal(H.status().chips.al2, true, 'the chip is available after the ROM loaded');
      p4assert.equal(clips.state(x.t, x.c, timing), 'ready', 'the failed clip is ready after the next prepare');
      p4assert.equal(engineMessages.length, 2, 'the engine was posted a second time');
      await clips.prepare(x.p, null, 'w');
      p4assert.equal(engineMessages.length, 2, 'nothing is loaded again while all is fine');
    } finally { clips.close(); H.renderer().close(); restore(); down = new Set(); }
  }

  // L4: a Worker that never answers is stopped; the next request starts a new one.
  {
    const mode = { init: 'ok', engine: 'ok', render: 'ok' };
    const made = [];
    class SlowWorker {
      constructor() { made.push(this); this.terminated = false; }
      postMessage(m) {
        const reply = (d) => setImmediate(() => this.onmessage && !this.terminated && this.onmessage({ data: d }));
        if (m.type === 'init') { if (mode.init === 'ok') reply({ type: 'ready' }); }
        else if (m.type === 'engine') { if (mode.engine === 'ok') reply({ type: 'engineReady', chips: { ti99: true, sc01: false, al2: true } }); }
        else if (m.type === 'render') { if (mode.render === 'ok') reply({ type: 'rendered', id: m.id, pcm: new Float32Array([0, 0.5]).buffer, frames: 2, peak: 0.5 }); }
      }
      terminate() { this.terminated = true; }
    }
    const restore = p4Swap({ fetch: fakeFetch, SynthStudioSpeechLexicon: Lex, AudioBuffer: FakeAudioBuffer, Worker: SlowWorker, setTimeout: wrapSet, clearTimeout: wrapClear });
    const H = p4Load('ui/js/desktop/apps/synth-studio-speech-host.js');
    p4assert.deepEqual([H.LIMITS.startMs, H.LIMITS.renderMs], [30000, 120000]);
    const R = H.createRenderer({ startMs: 60, renderMs: 60 });
    const req = { chip: 'al2', clock: 0, voices: [[{ time: 0, kind: Abi.EV.STOP }]], frames: 100, trim: 0 };
    const code = async (p) => { try { await p; return 0; } catch (err) { return err.code; } };
    try {
      mode.init = 'never';
      p4assert.equal(await code(R.render(req)), 21, 'a Worker that never starts');
      p4assert.equal(made[0].terminated, true, 'it is terminated');
      mode.init = 'ok'; mode.engine = 'never';
      p4assert.equal(await code(R.render(req)), 21, 'an engine that never answers');
      mode.engine = 'ok'; mode.render = 'never';
      p4assert.equal(await code(R.render(req)), 21, 'a render that never answers');
      p4assert.equal(made.at(-1).terminated, true);
      const before = made.length;
      mode.render = 'ok';
      const out = await R.render(req);
      p4assert.equal(out.frames, 2, 'the next request starts a new Worker');
      p4assert.equal(made.length, before + 1);
      // A hanging render fails its clip; the next prepare renders it with the new Worker.
      const clips = H.createClips({ settle: () => Promise.resolve(), prepareInputs, makeBuffer: buf, render: (r) => R.render(r) });
      const x = mk('hang');
      mode.render = 'never';
      await clips.prepare(x.p, null, 'w');
      p4assert.equal(clips.state(x.t, x.c, timing), 'failed', 'a hanging render fails the clip');
      mode.render = 'ok';
      await clips.prepare(x.p, null, 'w');
      p4assert.equal(clips.state(x.t, x.c, timing), 'ready', 'and the next prepare renders it');
      clips.close();
      // A close during a render rejects it with code 20.
      mode.render = 'never';
      const R2 = H.createRenderer({ startMs: 5000, renderMs: 5000 });
      const pending = code(R2.render(req));
      await new Promise((r) => setImmediate(r));
      await new Promise((r) => setImmediate(r));
      R2.close();
      p4assert.equal(await pending, 20, 'close rejects a waiting render');
      R.close();
      p4assert.equal(open.size, 0, 'no timer is left after the renderers are closed (' + open.size + ')');
    } finally { R.close(); restore(); }
  }

  // L6: a window that closed while its clips were rendered does not leave them in the cache for good.
  {
    const x = mk('clip 0');
    for (let i = 1; i < 6; i++) { const c = M.createClip('speech', 0); c.speech = { text: 'clip ' + i, lang: 'en' }; c.notes = [{ id: 'n1', pitch: 60, start: 0, duration: 480, velocity: 0.8 }]; x.t.clips.push(c); }
    const gates = [];
    const clips = p4Load('ui/js/desktop/apps/synth-studio-speech-host.js').createClips({ settle: () => Promise.resolve(), prepareInputs, makeBuffer: buf,
      render: (req) => new Promise((resolve) => { gates.push(() => resolve({ pcm: new Float32Array(2), frames: req.frames, peak: 0.5 })); }) });
    const tick = () => new Promise((r) => setImmediate(r));
    const keep = clips.retain('b');
    const release = clips.retain('a');
    const run = clips.prepare(x.p, null, 'a');
    await tick();
    release();
    for (let i = 0; i < 6; i++) { while (gates.length <= i) await tick(); gates[i](); await tick(); }
    await run;
    const ready = x.t.clips.filter((c) => clips.state(x.t, c, timing) === 'ready').length;
    p4assert.equal(ready, clips.KEEP_UNUSED, 'six renders of a closed window leave only the KEEP_UNUSED newest (' + ready + ')');
    keep();
  }
}

async function p4Arrange() {
  p4I18n();
  p4Model();
  await p4Audio();
  p4Midi();
  await p4Host();
  p4Editor();
  p4Registration();
  p4App();
  const keepAlive = setInterval(() => {}, 1000); // the Worker timers are unref'ed; the test awaits them
  try { await p4HostRetry(); } finally { clearInterval(keepAlive); }
  // p4Arrange: later plan 4 tasks add their checks above this line.
}

// ---- p5Panel (plan 5): Speech tab ----
// Self-contained helpers (own imports), so this section does not depend on the helpers of other sections.
const P5_URL = import.meta.url;

async function p5Deps() {
  const [{ default: assert }, fs, vm, path, url, nodeModule] = await Promise.all([
    import('node:assert/strict'), import('node:fs'), import('node:vm'), import('node:path'), import('node:url'), import('node:module')
  ]);
  const root = path.resolve(path.dirname(url.fileURLToPath(P5_URL)), '..');
  const read = rel => fs.readFileSync(path.join(root, rel), 'utf8').replace(/\r\n/g, '\n');
  const nodeRequire = nodeModule.createRequire(P5_URL);
  // UMD loader: module/exports for the module, a require that resolves './x.js' next to the module.
  const umd = rel => {
    const mod = { exports: {} };
    const req = spec => (spec.startsWith('./') ? umd(path.posix.join(path.posix.dirname(rel), spec.slice(2))) : nodeRequire(spec));
    new Function('module', 'exports', 'require', read(rel))(mod, mod.exports, req);
    return mod.exports;
  };
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  const settle = () => new Promise(resolve => setImmediate(resolve));
  return { assert, fs, vm, path, root, read, umd, esc, settle };
}

async function p5PlayBuffer(d) {
  const { assert, vm, read } = d;
  class Param {
    constructor(v) { this.value = v; this.calls = []; }
    cancelScheduledValues(t) { this.calls.push(['cancel', t]); }
    setValueAtTime(v, t) { this.value = v; this.calls.push(['set', v, t]); }
    linearRampToValueAtTime(v, t) { this.value = v; this.calls.push(['ramp', v, t]); }
    setTargetAtTime(v) { this.value = v; }
  }
  class FakeNode {
    constructor(kind) { this.kind = kind; this.gain = new Param(1); this.calls = []; this.targets = []; this.buffer = null; this.onended = null; }
    connect(target) { this.targets.push(target); return target; }
    disconnect() { this.targets = []; }
    start(...args) { this.calls.push(['start', ...args]); }
    stop(...args) { this.calls.push(['stop', ...args]); }
  }
  const sources = [], gains = [], buses = [];
  let ctx = null;
  class FakeContext {
    constructor() { this.currentTime = 1; this.state = 'running'; this.destination = new FakeNode('destination'); ctx = this; }
    resume() { return Promise.resolve(); }
    close() { return Promise.resolve(); }
    createBufferSource() { const n = new FakeNode('source'); sources.push(n); return n; }
    createGain() { const n = new FakeNode('gain'); gains.push(n); return n; }
  }
  const voices = {
    DEFAULT_PARAMS: { tone: 0.5, resonance: 0, drive: 0, attack: 0.01, release: 0.3, reverb: 0.1, delay: 0 },
    clamp(value, min, max, fallback) { const n = Number(value); return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback; },
    operatorsFor() { return []; },
    voiceReleaseSeconds() { return 0.008; },
    makeMix() { return { master: { gain: new Param(0.78) } }; },
    createTrackBus(_context, _mix, track) { const bus = { input: new FakeNode('bus'), trackId: track.id, instrument: track.instrument }; buses.push(bus); return bus; },
    updateTrackBus() {},
    updateTrackParameter() {},
    scheduleMetronome() {},
    createVoice() { throw new Error('playBuffer must not create synth voices'); },
    disposeVoice() {},
    releaseVoice() {},
    makeTrackState() { return { voices: new Set(), pending: [], sustain: false, bend: 0, mod: 0 }; },
    applyController() {},
    releaseTrackState() {}
  };
  const sandbox = { console, AudioContext: FakeContext, SynthStudioVoices: voices, setInterval: () => 0, clearInterval() {}, setTimeout: () => 0, clearTimeout() {} };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(read('ui/js/desktop/apps/synth-studio-audio.js'), sandbox);
  const audio = sandbox.SynthStudioAudio.create({});
  assert.equal(typeof audio.playBuffer, 'function', 'the audio engine exposes playBuffer');
  const near = (a, b, what) => assert.ok(Math.abs(a - b) < 1e-9, what + ': ' + a + ' is not ' + b);
  const buffer = { duration: 0.5, length: 22050, numberOfChannels: 1, sampleRate: 44100 };
  assert.equal(audio.playBuffer(null, null), null, 'no buffer plays nothing');
  assert.equal(audio.playBuffer(null, { duration: 0 }), null, 'an empty buffer plays nothing');

  const preview = audio.playBuffer(null, buffer, { fadeIn: 0.01 });
  assert.ok(preview && typeof preview.stop === 'function', 'playBuffer returns a handle');
  assert.equal(buses.length, 1, 'one bus for the preview track');
  assert.equal(buses[0].trackId, 'speech-preview');
  assert.equal(buses[0].instrument, 'speech');
  const src = sources[0], amp = gains[0];
  assert.equal(src.buffer, buffer);
  assert.equal(src.targets[0], amp, 'the source feeds its own gain node');
  assert.equal(amp.targets[0], buses[0].input, 'the gain node feeds the track bus input');
  assert.equal(src.calls[0][0], 'start');
  near(src.calls[0][1], 1.004, 'start time');
  assert.deepEqual(amp.gain.calls.map(c => c[0]), ['set', 'ramp'], 'a fade-in ramps up from silence');
  assert.equal(amp.gain.calls[0][1], 0);
  assert.equal(amp.gain.calls[1][1], 1);
  near(amp.gain.calls[1][2], 1.014, 'fade-in end');
  near(preview.endTime, 1.504, 'end time');

  audio.stop();
  audio.panic();
  assert.ok(!src.calls.some(c => c[0] === 'stop'), 'engine stop() and panic() leave playBuffer sources alone');
  ctx.currentTime = 1.2;
  preview.stop(0.01);
  const stopCall = src.calls.find(c => c[0] === 'stop');
  assert.ok(stopCall, 'handle.stop stops the source');
  near(stopCall[1], 1.212, 'stop time after the fade');
  const ramp = amp.gain.calls[amp.gain.calls.length - 1];
  assert.equal(ramp[0], 'ramp');
  assert.equal(ramp[1], 0);
  near(ramp[2], 1.21, 'fade-out end');
  near(preview.endTime, 1.212, 'end time after stop');

  const track = { id: 'speech-track', name: 'Speech', instrument: 'speech', volume: 0.8, pan: 0, mute: false, solo: false, params: {}, clips: [] };
  assert.equal(audio.playBuffer({ ...track, id: 'muted', mute: true }, buffer), null, 'a muted track plays nothing');
  const loud = audio.playBuffer(track, buffer, { gain: 0.5 });
  assert.ok(loud, 'an audible track plays');
  const bus = buses.find(b => b.trackId === 'speech-track');
  assert.ok(bus, 'the track gets its own bus');
  const amp2 = gains[gains.length - 1];
  assert.deepEqual(amp2.gain.calls[0].slice(0, 2), ['set', 0.5], 'the gain option sets the level');
  assert.equal(amp2.targets[0], bus.input);
  sources[sources.length - 1].onended();
  console.log('    p5PlayBuffer ok');
}

async function p5Live(d) {
  const { assert, umd, settle } = d;
  const Host = umd('ui/js/desktop/apps/synth-studio-speech-host.js');
  for (const name of ['createLive', 'live', 'speak', 'encodeWavMono', 'liveRenderer']) assert.equal(typeof Host[name], 'function', 'SynthStudioSpeechHost.' + name);
  assert.equal(Host.LIVE_MIN_HEAD_MS, 120);
  const L = Host.LIMITS;
  const fade = L.crossfadeMs / 1000;
  let clock = 0;
  const timers = [], renders = [], plays = [], warnings = [];
  const runTimers = async () => {
    while (timers.length) {
      timers.sort((a, b) => a.at - b.at);
      const next = timers.shift();
      clock = Math.max(clock, next.at);
      next.fn();
      await settle();
    }
  };
  const syl = (onset, nucleus, stress = 1) => ({ onset, nucleus, coda: [], stress, melisma: false, wordStart: true, wordEnd: true, mark: null });
  const LISTS = {
    'hello world': [syl(['HH'], 'AH', 0), { unit: 0, melisma: true }, syl(['L'], 'OW'), syl(['W'], 'ER')],
    other: [syl([], 'IY')]
  };
  const model = { tag: 'ti99-model' };
  const live = Host.createLive({
    parse: async (text, lang) => ({ lang, units: [], syllables: LISTS[text] || [] }),
    ti99: async () => model,
    score: { liveHead: input => ({ part: 'head', input }), liveTail: input => ({ part: 'tail', input }) },
    render: async req => { renders.push(req); return { pcm: new Float32Array(111), peak: 0.5 }; },
    makeBuffer: pcm => ({ pcm, duration: pcm.length / 44100 }),
    now: () => clock,
    setTimer: (fn, ms) => { timers.push({ at: clock + ms, fn }); },
    warn: err => warnings.push(err)
  });
  const play = (buffer, opts) => { const rec = { buffer, opts, stops: [] }; plays.push(rec); return { stop: s => rec.stops.push(s) }; };
  const note = (key, extra = {}) => live.noteOn({ key, voice: { chip: 'al2' }, pitch: 60, velocity: 0.8, text: 'hello world', lang: 'en', play, ...extra });
  const heads = () => renders.filter(r => r.part === 'head');

  // A: cursor, head, tail after the minimum head time, crossfade.
  const release = note('a');
  assert.deepEqual(live.cursor(), { index: 1, count: 0 }, 'the cursor moves on note-on, before the text is parsed');
  await settle();
  assert.deepEqual(live.cursor(), { index: 1, count: 3 }, 'melisma entries are not live syllables');
  assert.deepEqual(renders.map(r => r.part), ['head', 'tail'], 'note-on renders the head, then pre-renders the tail');
  const h0 = renders[0].input;
  assert.equal(h0.syllable.nucleus, 'AH');
  assert.equal(h0.pitch, 60);
  assert.equal(h0.velocity, 0.8);
  assert.equal(h0.chip, 'al2');
  assert.equal(h0.ti99, null);
  assert.equal(plays.length, 1, 'the head plays as soon as it is rendered');
  assert.equal(plays[0].opts.fadeIn, 0);
  assert.equal(plays[0].buffer.pcm.length, 111, 'the rendered PCM is played unchanged');
  clock = 50;
  release();
  assert.equal(plays.length, 1, 'the tail waits for the minimum head time');
  assert.equal(timers.length, 1);
  assert.equal(timers[0].at, Host.LIVE_MIN_HEAD_MS);
  await runTimers();
  assert.equal(plays.length, 2, 'the tail plays after release');
  assert.equal(plays[1].opts.fadeIn, fade, 'the tail fades in');
  assert.deepEqual(plays[0].stops, [fade], 'the head fades out');
  assert.equal(live.sounding(), 0, 'the voice is dropped after its tail');

  // B: chords share a syllable, the cursor walks on and wraps, a fifth voice stops the oldest.
  live.allOff(); live.reset(); renders.length = 0; plays.length = 0;
  clock = 1000; note('b'); await settle();
  clock = 1010; note('c'); await settle();
  clock = 1100; note('d'); await settle();
  clock = 1200; note('e'); await settle();
  assert.equal(live.sounding(), 4);
  clock = 1300; note('f'); await settle();
  assert.deepEqual(heads().map(r => r.input.syllable.nucleus), ['AH', 'AH', 'OW', 'ER', 'AH'], 'notes within chordMs share a syllable; the cursor wraps');
  assert.deepEqual(plays[0].stops, [fade], 'a fifth voice stops the oldest with a crossfade');
  assert.equal(live.sounding(), L.voices);
  assert.deepEqual(live.cursor(), { index: 1, count: 3 });

  // C: the cursor resets after cursorResetMs without notes, and when the text changes.
  live.allOff(); renders.length = 0;
  clock = 1300 + L.cursorResetMs + 1; note('g'); await settle();
  assert.equal(heads()[0].input.syllable.nucleus, 'AH', 'a pause longer than cursorResetMs restarts the text');
  clock += 100; note('h', { text: 'other' }); await settle();
  assert.equal(heads()[1].input.syllable.nucleus, 'IY', 'a new text restarts the cursor');
  assert.deepEqual(live.cursor(), { index: 0, count: 1 });

  // D: TI-99 notes get the phone model.
  live.allOff(); renders.length = 0;
  clock += 100; note('i', { voice: { chip: 'ti99' } }); await settle();
  assert.equal(heads()[0].input.ti99, model, 'ti99 notes carry the phone model');
  assert.equal(heads()[0].input.chip, 'ti99');

  // E: a retriggered key stops its old note; allOff(prefix) only stops matching keys.
  live.allOff(); plays.length = 0;
  clock += 100; note('w1|k'); await settle();
  clock += 100; note('w1|k'); await settle();
  assert.deepEqual(plays[0].stops, [fade], 'the same key stops its previous note');
  clock += 100; note('w2|k'); await settle();
  live.allOff('w1|');
  assert.deepEqual(plays[1].stops, [0], 'allOff(prefix) hard-stops matching notes');
  assert.deepEqual(plays[2].stops, [], 'allOff(prefix) leaves other keys alone');
  assert.equal(live.sounding(), 1);
  live.allOff();
  assert.deepEqual(plays[2].stops, [0]);
  assert.equal(live.sounding(), 0);

  // F: a release before the head arrives still plays head and tail.
  plays.length = 0; live.reset();
  clock += 100;
  const quick = note('q');
  quick();
  await settle();
  assert.equal(plays.length, 1, 'the head still plays');
  await runTimers();
  assert.equal(plays.length, 2, 'the tail follows after the minimum head time');
  assert.deepEqual(warnings, [], 'no live note failed');
  console.log('    p5Live ok');
}

async function p5Wav(d) {
  const { assert, umd } = d;
  const Host = umd('ui/js/desktop/apps/synth-studio-speech-host.js');
  const bytes = Host.encodeWavMono(new Float32Array([0, 1, -1, 0.5, 2]), 22050);
  assert.ok(bytes instanceof Uint8Array);
  assert.equal(bytes.length, 54);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = at => String.fromCharCode(bytes[at], bytes[at + 1], bytes[at + 2], bytes[at + 3]);
  assert.deepEqual([tag(0), tag(8), tag(12), tag(36)], ['RIFF', 'WAVE', 'fmt ', 'data']);
  assert.deepEqual(
    [view.getUint32(4, true), view.getUint32(16, true), view.getUint16(20, true), view.getUint16(22, true), view.getUint32(24, true), view.getUint32(28, true), view.getUint16(32, true), view.getUint16(34, true), view.getUint32(40, true)],
    [46, 16, 1, 1, 22050, 44100, 2, 16, 10],
    'RIFF size, fmt chunk (PCM, mono, rate, byte rate, block align, 16 bit) and data size'
  );
  assert.deepEqual([0, 1, 2, 3, 4].map(i => view.getInt16(44 + i * 2, true)), [0, 32767, -32768, 16384, 32767], 'samples are clipped and scaled');
  const empty = Host.encodeWavMono(new Float32Array(0));
  assert.equal(empty.length, 44);
  assert.equal(new DataView(empty.buffer).getUint32(24, true), 44100, 'the default rate is 44100');
  console.log('    p5Wav ok');
}

// D1, D2 and D7 of the plan 5 brief: no second voice default, one reload rule for render() and warm(), warmLive().
async function p5HostWarm(d) {
  const { assert, umd, settle } = d;
  const files = { '/js/vendor/speech/speech.wasm': () => new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]), '/js/vendor/speech/roms/sp0256a-al2.bin': () => new Uint8Array(2048),
    '/js/vendor/speech/roms/sc01a.bin': () => new Uint8Array(512) };
  let down = new Set();
  const fakeFetch = async url => {
    const name = String(url).split('?')[0];
    if (down.has(name) || !files[name]) return { ok: false, status: down.has(name) ? 503 : 404, arrayBuffer: async () => new ArrayBuffer(0), json: async () => null };
    const b = files[name]();
    return { ok: true, status: 200, arrayBuffer: async () => b.slice().buffer, json: async () => ({}) };
  };
  const workers = [], engineMessages = [];
  class RomWorker {
    constructor() { workers.push(this); }
    postMessage(m) {
      const reply = x => setImmediate(() => this.onmessage && this.onmessage({ data: x }));
      if (m.type === 'init') reply({ type: 'ready' });
      else if (m.type === 'engine') { engineMessages.push(m); reply({ type: 'engineReady', chips: { ti99: true, sc01: !!m.roms.sc01, al2: !!m.roms.al2 } }); }
    }
    terminate() {}
  }
  const AL2 = '/js/vendor/speech/roms/sp0256a-al2.bin';
  const keep = setInterval(() => {}, 1000); // the Worker timers are unref'ed
  const restore = p4Swap({ fetch: fakeFetch, Worker: RomWorker });
  try {
    // D1: a live note without a voice uses VOICE_DEFAULTS, and the host holds no second copy.
    {
      const Host = umd('ui/js/desktop/apps/synth-studio-speech-host.js');
      const renders = [];
      const live = Host.createLive({
        parse: async () => ({ syllables: [] }), ti99: async () => null,
        score: { liveHead: input => ({ part: 'head', input }), liveTail: input => ({ part: 'tail', input }) },
        render: async req => { renders.push(req); return { pcm: new Float32Array(4), peak: 0.5 }; },
        makeBuffer: pcm => ({ pcm }), now: () => 0, setTimer: () => {}, warn: () => {}
      });
      live.noteOn({ key: 'x', pitch: 60, play: () => ({ stop() {} }) });
      await settle(); await settle();
      assert.deepEqual({ ...renders[0].input.voice }, { ...Host.VOICE_DEFAULTS }, 'a live note without a voice uses VOICE_DEFAULTS');
      assert.ok(!/const LIVE_VOICE = \{/.test(d.read('ui/js/desktop/apps/synth-studio-speech-host.js')), 'LIVE_VOICE is not a second literal');
    }
    // D2: warm() (ready()) brings a chip back whose ROM failed; it does not post again while all is fine or while a start runs.
    {
      const Host = umd('ui/js/desktop/apps/synth-studio-speech-host.js');
      try {
        down = new Set([AL2]);
        const s1 = await Host.ready();
        assert.equal(s1.chips.al2, false, 'the chip is missing after the first start');
        assert.equal(engineMessages.length, 1);
        down = new Set();
        // Two warm() calls at once: the second does not post the engine again (the first start is running).
        const [s2] = await Promise.all([Host.ready(), Host.ready()]);
        assert.equal(s2.chips.al2, true, 'a later ready() brings the chip back');
        assert.equal(engineMessages.length, 2, 'the engine was posted a second time, once for two calls');
        await Host.ready();
        assert.equal(engineMessages.length, 2, 'nothing is loaded again while all is fine');
        assert.equal(Host.status().chips.al2, true);
      } finally { Host.renderer().close(); Host.liveRenderer().close(); }
    }
    // D7: warmLive() starts the live Worker, not the clip Worker, and never rejects.
    {
      const Host = umd('ui/js/desktop/apps/synth-studio-speech-host.js');
      assert.equal(typeof Host.warmLive, 'function', 'SynthStudioSpeechHost.warmLive');
      const first = workers.length, msgs = engineMessages.length;
      try {
        const s = await Host.warmLive();
        assert.equal(workers.length, first + 1, 'one Worker is started');
        assert.equal(engineMessages.length, msgs + 1, 'with its engine');
        assert.equal(s.chips.al2, true, 'it answers with the status');
        assert.equal(Host.status().state, 'ready');
        down = new Set(['/js/vendor/speech/speech.wasm']);
        Host.liveRenderer().close();
        const failed = await Host.warmLive();
        assert.equal(typeof failed.state, 'string', 'a failed start is ignored and answers with the status');
      } finally { Host.liveRenderer().close(); Host.renderer().close(); down = new Set(); }
    }
  } finally { restore(); clearInterval(keep); }
  console.log('    p5HostWarm ok');
}

async function p5Keys(d) {
  const { assert, umd, esc } = d;
  const K = umd('ui/js/desktop/apps/synth-studio-speech-keys.js');
  const Sid = umd('ui/js/desktop/apps/synth-studio-sid-model.js');
  assert.equal(Object.keys(K.CODES).length, 29, '29 computer keys, as in SID');
  for (const [code, offset] of Object.entries(K.CODES)) {
    assert.equal(K.noteForCode(code), 48 + offset, code);
    assert.equal(Sid.noteForKey(code, 0) - Sid.noteForKey('KeyZ', 0), offset, code + ' matches the SID key map');
  }
  assert.equal(K.noteForCode('KeyA'), null);
  assert.equal(K.FIRST, 48);
  assert.equal(K.LAST, 72);
  assert.equal(K.isBlack(48), false);
  assert.equal(K.isBlack(49), true);
  assert.equal(K.isBlack(54), true);
  assert.equal(K.noteName(60), 'C4');
  assert.equal(K.noteName(61), 'C#4');
  assert.equal(K.noteName(48), 'C3');
  assert.equal(K.labelFor(48), 'Z');
  assert.equal(K.labelFor(61), '2');
  assert.equal(K.labelFor(71), 'U');
  assert.equal(K.labelFor(80), '');
  assert.equal(K.typing({ tagName: 'TEXTAREA' }), true);
  assert.equal(K.typing({ tagName: 'INPUT', type: 'text' }), true);
  assert.equal(K.typing({ tagName: 'INPUT', type: 'range' }), false);
  assert.equal(K.typing({ tagName: 'BUTTON' }), false);
  const html = K.keyboardMarkup(esc, key => key);
  assert.ok(html.includes('data-rs-keys'));
  assert.equal((html.match(/data-rs-key="/g) || []).length, 25, 'two octaves, C3 to C5');
  assert.equal((html.match(/ss-rs-key is-black/g) || []).length, 10);
  assert.ok(html.includes('data-rs-key="48"') && html.includes('data-rs-key="72"'));
  console.log('    p5Keys ok');
}

async function p5Voice(d) {
  const { assert, umd, esc } = d;
  const V = umd('ui/js/desktop/apps/synth-studio-speech-voice.js');
  const Model = umd('ui/js/desktop/apps/synth-studio-model.js');
  assert.deepEqual(V.CHIPS, Model.SPEECH_CHIPS);
  assert.deepEqual(V.DEFAULTS, Model.SPEECH_DEFAULTS);
  assert.deepEqual(V.KNOBS.map(k => k.key), ['speed', 'glide', 'vibratoDepth', 'vibratoRate', 'clock']);
  assert.deepEqual(
    V.normalizeVoice({ chip: 'zz', speed: 9, glide: -1, vibratoDepth: 'x', vibratoRate: 0, clock: 3.6, extra: 1 }),
    { chip: 'al2', speed: 2, glide: 0, vibratoDepth: 0.15, vibratoRate: 1, clock: 4 },
    'unknown keys are dropped, values clamped, clock rounded'
  );
  assert.deepEqual(V.normalizeVoice(null), Model.SPEECH_DEFAULTS);
  assert.equal(Object.is(V.normalizeVoice({ clock: -0.4 }).clock, 0), true, 'clock never becomes -0');
  const p = Model.create('Voice check');
  const t = Model.addTrack(p, 'speech');
  t.speech = V.normalizeVoice({ chip: 'sc01', speed: 1.5, clock: -12 });
  assert.doesNotThrow(() => Model.validate(p), 'a normalised voice is a valid track.speech');
  assert.equal(V.format('speed', 1), '1.00' + String.fromCodePoint(0xd7));
  assert.equal(V.format('clock', 3), '+3');
  assert.equal(V.format('clock', -2), '-2');
  assert.equal(V.format('vibratoRate', 5.5), '5.5 Hz');
  const label = (key, params) => key + (params ? JSON.stringify(params) : '');
  const cards = V.chipCards(esc, label, 'sc01', { ti99: true, sc01: true, al2: false });
  assert.equal((cards.match(/data-rs-chip-card="/g) || []).length, 3);
  assert.equal((cards.match(/aria-pressed="true"/g) || []).length, 1);
  assert.match(cards, /data-rs-chip-card="sc01" aria-pressed="true"/);
  assert.match(cards, /data-rs-chip-card="al2" aria-pressed="false" disabled title="rs_chip_unavailable/);
  const knobs = V.knobsMarkup(esc, label, null);
  assert.equal((knobs.match(/data-ss-kind="knob"/g) || []).length, 5);
  assert.match(knobs, /data-rs-knob="speed" min="0.5" max="2" step="0.01" value="1" data-ss-default="1"/);
  assert.ok(knobs.includes('data-rs-knob-value="clock"'));
  console.log('    p5Voice ok');
}

async function p5Strip(d) {
  const { assert, umd, esc } = d;
  const S = umd('ui/js/desktop/apps/synth-studio-speech-strip.js');
  const label = (key, params) => key + (params ? ':' + Object.values(params).join(',') : '');
  const syl = (onset, nucleus, coda, stress) => ({ onset, nucleus, coda, stress });
  const text = 'hello [W ER1 L D] [QQ1]';
  const units = [
    { text: 'hello', start: 0, end: 5, source: 'dict', phones: ['HH', 'AH0', 'L', 'OW1'], syllables: [syl(['HH'], 'AH', [], 0), syl(['L'], 'OW', [], 1)], error: null },
    { text: '[W ER1 L D]', start: 6, end: 17, source: 'inline', phones: ['W', 'ER1', 'L', 'D'], syllables: [syl(['W'], 'ER', ['L', 'D'], 1)], error: null },
    { text: '[QQ1]', start: 18, end: 23, source: 'inline', phones: ['QQ1'], syllables: [], error: { kind: 'phone', bad: ['QQ1'] } }
  ];
  const html = S.markup({ units, syllables: [] }, esc, label);
  assert.equal((html.match(/data-rs-unit="/g) || []).length, 3);
  assert.equal((html.match(/is-error/g) || []).length, 1);
  assert.match(html, /class="ss-rs-unit is-error" data-rs-unit="2" title="rs_phone_error:QQ1"/);
  assert.match(html, /<span class="ss-rs-syl">HH AH0<\/span><span class="ss-rs-syl">L OW1<\/span>/);
  assert.ok(!S.markup({ units: [{ text: '<b>', start: 0, end: 3, phones: [], syllables: [], error: null }] }, esc, label).includes('<b>'), 'unit text is escaped');
  assert.equal(S.phonesText(units[0]), 'HH AH0 - L OW1');
  assert.equal(S.phonesText(units[1]), 'W ER1 L D');
  assert.equal(S.phonesText(units[2]), 'QQ1');
  assert.deepEqual([3, 5, 6, 10, 23, 100].map(at => S.unitAt(units, at)), [0, 0, 1, 1, 2, -1]);
  assert.equal(S.replaceUnit(text, units[0], 'HH EH1 - L OW0'), '[HH EH1 - L OW0] [W ER1 L D] [QQ1]');
  assert.equal(S.replaceUnit(text, units[1], 'W ER0 L D'), 'hello [W ER0 L D] [QQ1]');
  assert.equal(S.replaceUnit(text, { ...units[1], start: 7, end: 16 }, 'W ER0 L D'), 'hello [W ER0 L D] [QQ1]', 'offsets inside the brackets replace the whole group');
  assert.equal(S.replaceUnit('a', { start: 0, end: 1 }, 'AA '.repeat(700).trim()), null, 'a result over 2000 characters is refused');
  assert.deepEqual(S.validatePhones('hh  ah0 - l ow1'), { ok: true, phones: 'HH AH0 - L OW1', bad: [] });
  assert.deepEqual(S.validatePhones('[W QQ1]', s => s !== 'QQ1'), { ok: false, phones: 'W QQ1', bad: ['QQ1'] });
  assert.deepEqual(S.validatePhones('AH7').bad, ['AH7']);
  assert.equal(S.validatePhones(' - ').ok, false);

  // The real text front end (plan 2): inline groups written back by the strip parse to the same text.
  const previous = globalThis.SynthStudioSpeechLexicon;
  globalThis.SynthStudioSpeechLexicon = umd('ui/js/desktop/apps/synth-studio-speech-lexicon.js');
  try {
    const T = umd('ui/js/desktop/apps/synth-studio-speech-text.js');
    const res = { dict: null, german: null };
    const source = '[HH AH0 - L OW1] [W ER1 L D]';
    const parsed = await T.parse(source, 'en', res);
    assert.equal(parsed.units.length, 2);
    for (const unit of parsed.units) assert.equal(S.replaceUnit(source, unit, S.phonesText(unit)), source, 'writing a unit back unchanged keeps the text');
    const edited = S.replaceUnit(source, parsed.units[0], 'HH EH1 - L OW0 - W ER0');
    const again = await T.parse(edited, 'en', res);
    assert.deepEqual(again.units[0].syllables.map(s => s.nucleus + s.stress), ['EH1', 'OW0', 'ER0']);
    assert.ok(edited.slice(again.units[1].start, again.units[1].end).includes('W ER1 L D'), 'later units move with the edit');
    const bad = await T.parse('[HH QQ1]', 'en', res);
    assert.ok(bad.units[0].error && bad.units[0].error.kind === 'phone');
    assert.match(S.markup(bad, esc, label), /is-error/);
  } finally {
    if (previous === undefined) delete globalThis.SynthStudioSpeechLexicon;
    else globalThis.SynthStudioSpeechLexicon = previous;
  }
  console.log('    p5Strip ok');
}

async function p5PanelModule(d) {
  const { assert, umd, read } = d;
  const P = umd('ui/js/desktop/apps/synth-studio-speech.js');
  const V = umd('ui/js/desktop/apps/synth-studio-speech-voice.js');
  const Model = umd('ui/js/desktop/apps/synth-studio-model.js');
  for (const name of ['create', 'readFree', 'sanitizeText']) assert.equal(typeof P[name], 'function', 'SynthStudioSpeech.' + name);
  assert.equal(P.FREE_KEY, 'aurago:synth-studio:speech:free');
  assert.equal(P.PRESETS[0].id, 'greeting');
  assert.equal(new Set(P.PRESETS.map(p => p.id)).size, P.PRESETS.length, 'preset ids are unique');
  for (const p of P.PRESETS) {
    assert.ok(p.lang === 'en' || p.lang === 'de', 'preset ' + p.id + ' has a language');
    assert.equal(P.sanitizeText(p.text), p.text, 'preset ' + p.id + ' is clean text');
  }
  const ch = n => String.fromCodePoint(n);
  assert.equal(P.sanitizeText('a' + ch(9) + 'b' + ch(13) + ch(10) + 'c' + ch(7) + 'd' + ch(127)), 'a b' + ch(10) + 'cd', 'tab to space, CR and control characters dropped, LF kept');
  assert.equal(P.sanitizeText('x'.repeat(2100)).length, 2000);
  assert.equal(P.sanitizeText('a'.repeat(1999) + ch(0x1f600)).length, 1999, 'C12: no half of a surrogate pair at the end');
  assert.equal(P.sanitizeText('a'.repeat(1998) + ch(0x1f600)).length, 2000, 'C12: a whole pair stays');
  const store = value => ({ data: value, getItem() { return this.data; }, setItem(_key, v) { this.data = v; } });
  assert.deepEqual(P.readFree(store(null)), { text: P.PRESETS[0].text, lang: 'en', voice: Model.SPEECH_DEFAULTS }, 'defaults: the greeting, English, the model voice');
  assert.deepEqual(P.readFree(store('{not json')), P.readFree(store(null)), 'a corrupt entry falls back to the defaults');
  globalThis.SynthStudioSpeechVoice = V;
  try {
    const saved = P.readFree(store(JSON.stringify({ text: 'hi' + ch(7), lang: 'xx', voice: { chip: 'ti99', speed: 7 } })));
    assert.deepEqual(saved, { text: 'hi', lang: 'en', voice: { ...Model.SPEECH_DEFAULTS, chip: 'ti99', speed: 2 } }, 'a stored entry is cleaned');
  } finally {
    delete globalThis.SynthStudioSpeechVoice;
  }
  const css = read('ui/css/desktop-app-synth-studio-speech.css');
  assert.ok(css.includes('/* ---- plan 5: Speech tab ---- */'), 'the CSS has the plan 5 section');
  for (const rule of [
    '.ss-app[data-mode=speech] :is(.ss-workspace, .ss-transport, .ss-master-panel, .ss-midi-panel) { display: none !important; }',
    '.ss-app .ss-rs-workbench { display: none; }',
    '.ss-app[data-mode=speech] .ss-rs-workbench:not([hidden]) { display: flex; flex-direction: column; flex: 1; min-height: 0; overflow: auto; }'
  ]) assert.ok(css.includes(rule), 'speech CSS has the mode rule ' + rule);
  console.log('    p5PanelModule ok');
}

// A small fake DOM for the panel: it parses the generated markup, knows tag, class and attribute selectors
// (no combinators), dispatches capture and bubble events and has a fake clock.
function p5FakeDom() {
  const unesc = s => s.replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
  const kebab = k => 'data-' + k.replace(/[A-Z]/g, c => '-' + c.toLowerCase());
  const VOID = new Set(['input', 'br', 'img']);
  const SEL = /^(?:([a-zA-Z][\w-]*)|\.([\w-]+)|\[([^\]=\s]+)(?:=(?:"([^"]*)"|([^\]]*)))?\])/;
  const parseSel = sel => sel.split(',').map(s => s.trim()).filter(Boolean).map(part => {
    const c = { tag: '', classes: [], attrs: [] };
    for (let rest = part; rest;) {
      const m = SEL.exec(rest);
      if (!m) throw new Error('fake DOM: selector ' + part);
      if (m[1]) c.tag = m[1].toLowerCase();
      else if (m[2]) c.classes.push(m[2]);
      else c.attrs.push([m[3], m[4] !== undefined ? m[4] : m[5] !== undefined ? m[5] : null]);
      rest = rest.slice(m[0].length);
    }
    return c;
  });
  const hits = (el, list) => el.nodeType === 1 && list.some(c => (!c.tag || el.localName === c.tag) && c.classes.every(x => el.classList.contains(x)) && c.attrs.every(([n, v]) => el.attrs.has(n) && (v === null || el.attrs.get(n) === v)));

  class Target {
    constructor() { this.listeners = []; this.parentNode = null; }
    addEventListener(type, fn, opts) {
      const entry = { type, fn, capture: opts === true || !!(opts && opts.capture) };
      this.listeners.push(entry);
      if (opts && opts.signal) opts.signal.addEventListener('abort', () => { this.listeners = this.listeners.filter(x => x !== entry); }, { once: true });
    }
    removeEventListener(type, fn) { this.listeners = this.listeners.filter(x => x.type !== type || x.fn !== fn); }
  }
  const win = new Target();
  const doc = new Target();
  doc.defaultView = win;
  doc.parentNode = win;

  const clock = { now: 0, id: 0, list: [] };
  const timers = {
    setTimeout(fn, ms) { const id = ++clock.id; clock.list.push({ id, fn, at: clock.now + (Number(ms) || 0) }); return id; },
    clearTimeout(id) { clock.list = clock.list.filter(t => t.id !== id); },
    advance(ms) {
      const end = clock.now + ms;
      for (;;) {
        const due = clock.list.filter(t => t.at <= end).sort((a, b) => a.at - b.at || a.id - b.id)[0];
        if (!due) break;
        clock.list = clock.list.filter(t => t !== due);
        clock.now = Math.max(clock.now, due.at);
        due.fn();
      }
      clock.now = end;
    },
    pending() { return clock.list.length; }
  };

  function dispatch(target, type, init = {}) {
    const path = [];
    for (let n = target; n; n = n.parentNode) path.push(n);
    const e = { type, target, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; }, stopPropagation() {}, detail: 0, button: 0, repeat: false, isComposing: false, ...init };
    const run = (node, capture) => { for (const l of [...node.listeners]) if (l.type === type && l.capture === capture) { e.currentTarget = node; l.fn.call(node, e); } };
    for (const n of [...path].reverse()) run(n, true);
    for (const n of path) run(n, false);
    return e;
  }

  class El extends Target {
    constructor(tag) {
      super();
      this.nodeType = 1;
      this.localName = tag;
      this.tagName = tag.toUpperCase();
      this.attrs = new Map();
      this.children = [];
      this.ownerDocument = doc;
      this._value = '';
      this.selectionStart = 0;
      this.selectionEnd = 0;
      const self = this;
      this.dataset = new Proxy({}, {
        get: (_, k) => (typeof k === 'string' && self.attrs.has(kebab(k)) ? self.attrs.get(kebab(k)) : undefined),
        set: (_, k, v) => { self.attrs.set(kebab(k), String(v)); return true; }
      });
      this.classList = {
        contains: c => (self.attrs.get('class') || '').split(/\s+/).includes(c),
        add: c => { if (!self.classList.contains(c)) self.attrs.set('class', ((self.attrs.get('class') || '') + ' ' + c).trim()); },
        remove: c => self.attrs.set('class', (self.attrs.get('class') || '').split(/\s+/).filter(x => x && x !== c).join(' ')),
        toggle: (c, force) => { const on = force === undefined ? !self.classList.contains(c) : !!force; if (on) self.classList.add(c); else self.classList.remove(c); return on; }
      };
    }
    get value() { return this._value; }
    set value(v) { this._value = String(v); }
    get isConnected() { let n = this; while (n.parentNode) n = n.parentNode; return n === win; }
    get className() { return this.attrs.get('class') || ''; }
    get type() { return this.attrs.get('type') || ''; }
    get isContentEditable() { return false; }
    get textContent() { return this.children.map(c => (c.nodeType === 3 ? c.text : c.textContent)).join(''); }
    set textContent(v) { this.children.forEach(c => { c.parentNode = null; }); this.children = v === '' ? [] : [{ nodeType: 3, text: String(v), parentNode: this }]; }
    set innerHTML(html) {
      this.children.forEach(c => { c.parentNode = null; });
      this.children = [];
      const stack = [this];
      const re = /<!--[\s\S]*?-->|<\/([a-zA-Z0-9]+)\s*>|<([a-zA-Z][a-zA-Z0-9]*)((?:\s+[^\s=>/]+(?:="[^"]*")?)*)\s*\/?>|([^<]+)/g;
      for (let m; (m = re.exec(String(html)));) {
        const top = stack[stack.length - 1];
        if (m[1]) { if (stack.length > 1) stack.pop(); continue; }
        if (m[4] !== undefined) { top.children.push({ nodeType: 3, text: unesc(m[4]), parentNode: top }); continue; }
        if (m[2] === undefined) continue;
        const el = new El(m[2].toLowerCase());
        for (const a of m[3].matchAll(/([^\s=]+)(?:="([^"]*)")?/g)) el.attrs.set(a[1], a[2] === undefined ? '' : unesc(a[2]));
        if (el.attrs.has('value')) el._value = el.attrs.get('value');
        el.parentNode = top;
        top.children.push(el);
        if (!VOID.has(el.localName) && !m[0].endsWith('/>')) stack.push(el);
      }
    }
    get innerHTML() { return ''; }
    setAttribute(n, v) { this.attrs.set(n, String(v)); }
    getAttribute(n) { return this.attrs.has(n) ? this.attrs.get(n) : null; }
    hasAttribute(n) { return this.attrs.has(n); }
    removeAttribute(n) { this.attrs.delete(n); }
    toggleAttribute(n, force) { const on = force === undefined ? !this.attrs.has(n) : !!force; if (on) this.attrs.set(n, ''); else this.attrs.delete(n); return on; }
    matches(sel) { return hits(this, parseSel(sel)); }
    closest(sel) { const list = parseSel(sel); for (let n = this; n && n.nodeType === 1; n = n.parentNode) if (hits(n, list)) return n; return null; }
    contains(other) { for (let n = other; n; n = n.parentNode) if (n === this) return true; return false; }
    querySelectorAll(sel) {
      const list = parseSel(sel), out = [];
      const walk = n => { for (const c of n.children) if (c.nodeType === 1) { if (hits(c, list)) out.push(c); walk(c); } };
      walk(this);
      return out;
    }
    querySelector(sel) { return this.querySelectorAll(sel)[0] || null; }
    appendChild(c) { c.parentNode = this; this.children.push(c); return c; }
    focus() {
      const old = doc.activeElement;
      if (old === this) return;
      doc.activeElement = doc.body;
      if (old && old !== doc.body) dispatch(old, 'focusout');
      doc.activeElement = this;
    }
    blur() { if (doc.activeElement === this) { doc.activeElement = doc.body; dispatch(this, 'focusout'); } }
    select() {}
    setSelectionRange(a, b) { this.selectionStart = a; this.selectionEnd = b; }
    setPointerCapture() {}
    click() { dispatch(this, 'click', { detail: 1 }); }
  }
  for (const [prop, attr] of [['disabled', 'disabled'], ['hidden', 'hidden'], ['readOnly', 'readonly']]) {
    Object.defineProperty(El.prototype, prop, { get() { return this.attrs.has(attr); }, set(v) { if (v) this.attrs.set(attr, ''); else this.attrs.delete(attr); } });
  }
  for (const [prop, attr] of [['title', 'title'], ['maxLength', 'maxlength']]) {
    Object.defineProperty(El.prototype, prop, { get() { return this.attrs.get(attr) || ''; }, set(v) { this.attrs.set(attr, String(v)); } });
  }
  doc.createElement = tag => new El(tag);
  doc.body = new El('body');
  doc.body.parentNode = doc;
  doc.activeElement = doc.body;
  return { doc, win, timers, dispatch, El };
}

async function p5PanelDom(d) {
  const { assert, umd, esc, read, vm, settle } = d;
  const Model = umd('ui/js/desktop/apps/synth-studio-model.js');
  const Voice = umd('ui/js/desktop/apps/synth-studio-speech-voice.js');
  const Strip = umd('ui/js/desktop/apps/synth-studio-speech-strip.js');
  const Keys = umd('ui/js/desktop/apps/synth-studio-speech-keys.js');
  const source = read('ui/js/desktop/apps/synth-studio-speech.js');
  const ALL = { ti99: true, sc01: true, al2: true };
  const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
  const unit = (text, start) => ({ text, start, end: start + text.length, source: 'dict', phones: ['AH0'], syllables: [{ onset: [], nucleus: 'AH', coda: [], stress: 0 }], error: null });
  const Demos = umd('ui/js/desktop/apps/synth-studio-speech-demos.js');
  // Three fake songs; 'c' cannot be built.
  const FAKE_SONGS = {
    list: () => [{ id: 'a', title: 'Song A', style: 'synth-pop', tempo: 100, seconds: 96 }, { id: 'b', title: 'Song B', style: 'ballad', tempo: 90, seconds: 120 }, { id: 'c', title: 'Song C', style: 'electro', tempo: 120, seconds: 61 }],
    build: id => { if (id === 'c') throw new Error('cannot build'); return { built: id }; }
  };

  // One panel in a fresh sandbox. mode 'clip' selects a speech clip, 'free' edits the free text.
  function make({ mode = 'free', statuses = [{ state: 'ready', chips: ALL }], play = () => ({ stop() {}, endTime: 1 }), songs = FAKE_SONGS, replace = () => true, ro = false } = {}) {
    const dom = p5FakeDom();
    const { doc, win, timers, dispatch } = dom;
    const track = { id: 't1', name: 'Voice', instrument: 'speech', speech: { ...Model.SPEECH_DEFAULTS }, clips: [{ id: 'c1', name: 'Clip', speech: { text: 'hello', lang: 'en' } }] };
    const st = { project: { tracks: [track] }, selection: mode === 'clip' ? { trackId: 't1', clipId: 'c1' } : {}, mutations: 0, saves: [], notices: [], plays: [], befores: 0, replaced: [], arranged: 0, played: [], readonly: ro, blocked: false, refuse: false, playWait: null };
    const host = { readyCalls: 0, warmCalls: 0, warm: () => Promise.resolve(), speakWait: null, speaks: 0, parses: [] };
    host.ready = () => { const status = statuses[Math.min(host.readyCalls, statuses.length - 1)]; host.readyCalls++; return status instanceof Error ? Promise.reject(status) : Promise.resolve(status); };
    host.warmLive = () => { host.warmCalls++; return host.warm(); };
    host.parse = (text, lang) => { host.parses.push([text, lang]); let at = 0; return Promise.resolve({ units: text.split(' ').filter(Boolean).map(w => { const i = text.indexOf(w, at); at = i + w.length; return unit(w, i); }), syllables: [] }); };
    host.speak = () => { host.speaks++; return (host.speakWait || Promise.resolve()).then(() => ({ samples: new Float32Array(8), rate: 44100, peak: 0.5, syllables: 1 })); };
    host.audioBufferOf = () => ({ duration: 0.5 });
    host.encodeWavMono = () => new Uint8Array(4);
    host.noteOns = [];
    host.releases = 0;
    host.live = () => ({ noteOn: args => { host.noteOns.push(args); return () => { host.releases++; }; }, allOff() {} });
    const store = { data: null, getItem() { return this.data; }, setItem(_k, v) { this.data = v; } };
    const sandbox = {
      console, AbortController, Blob, URL, queueMicrotask, Float32Array,
      setTimeout: timers.setTimeout, clearTimeout: timers.clearTimeout, localStorage: store,
      SynthStudioSpeechHost: host, SynthStudioSpeechVoice: Voice, SynthStudioSpeechStrip: Strip, SynthStudioSpeechKeys: Keys,
      SynthStudioSpeechDemos: Demos, SynthStudioSpeechSongs: songs
    };
    vm.createContext(sandbox);
    vm.runInContext(source, sandbox);
    const life = new AbortController();
    const root = doc.createElement('div');
    root.parentNode = doc.body;
    doc.body.children.push(root);
    const section = doc.createElement('section');
    section.parentNode = root;
    root.children.push(section);
    let panel = null;
    const o = {
      tr: (key, params) => key + (params ? ':' + Object.values(params).join(',') : ''),
      esc, signal: life.signal, root, windowId: 'w1',
      notice: text => st.notices.push(text), readonly: () => st.readonly, blocked: () => st.blocked,
      project: () => st.project, selection: () => st.selection,
      mutate: fn => { if (st.refuse) return false; const next = structuredClone(st.project); fn(next); st.project = next; st.mutations++; panel.refresh(); return true; },
      save: as => { st.saves.push(!!as); return Promise.resolve(true); },
      beforePlay: () => { st.befores++; },
      audio: { unlock: () => Promise.resolve(), playBuffer: (t, b, opts) => { st.plays.push([t && t.id, opts, t]); return play(); } },
      newSpeechTrack: () => Promise.resolve(null),
      replaceProject: p => { st.replaced.push(p); return Promise.resolve(replace(p)); },
      showArrange: () => { st.arranged++; },
      play: at => { st.played.push(at); return st.playWait || Promise.resolve(); }
    };
    sandbox.window = win;
    panel = sandbox.SynthStudioSpeech.create(section, o);
    const q = sel => section.querySelector(sel);
    const fire = (el, type, init) => dispatch(el, type, init);
    const clickLike = (el) => { fire(el, 'pointerdown', { pointerId: 1 }); if (el.focus && /^(button|textarea|input|select)$/.test(el.localName)) el.focus(); fire(win, 'pointerup', { pointerId: 1 }); return fire(el, 'click', { detail: 1 }); };
    const type = (text) => { const t = q('[data-rs-text]'); t.value = text; t.selectionStart = t.selectionEnd = text.length; fire(t, 'input'); };
    return { st, host, timers, panel, q, fire, clickLike, type, section, win, doc, o, store, life, sandbox };
  }
  const state = h => h.q('.ss-rs').dataset.rsState;

  // D3, D7: a failed start or a missing chip boots again on the next activate(true); the live Worker warms in the background.
  {
    const h = make({ statuses: [{ state: 'ready', chips: { ti99: true, sc01: false, al2: true } }, { state: 'ready', chips: ALL }] });
    h.panel.activate(true);
    h.panel.activate(true);
    assert.equal(state(h), 'loading');
    assert.equal(h.host.warmCalls, 2, 'D7: activate(true) warms the live Worker');
    await settle();
    assert.equal(h.host.readyCalls, 1, 'D3: no second boot while one is running');
    assert.equal(state(h), 'idle');
    assert.equal(h.q('[data-rs-chip-card=sc01]').disabled, true, 'a missing chip card is disabled');
    assert.equal(h.q('[data-rs-speak]').disabled, false);
    h.panel.activate(false);
    h.panel.activate(true);
    assert.equal(state(h), 'idle', 'D3: the tab stays usable during the chip retry');
    assert.equal(h.q('[data-rs-speak]').disabled, false, 'D3: Speak stays enabled during the chip retry');
    await settle();
    assert.equal(h.host.readyCalls, 2, 'D3: a missing chip boots again');
    assert.equal(h.q('[data-rs-chip-card=sc01]').disabled, false, 'D3: the chip comes back');
    h.panel.activate(false);
    h.panel.activate(true);
    await settle();
    assert.equal(h.host.readyCalls, 2, 'D3: nothing is missing, so no boot');
    h.life.abort();
  }
  {
    const h = make({ statuses: [{ state: 'failed', chips: {} }, { state: 'ready', chips: ALL }] });
    h.host.warmLive = () => { h.host.warmCalls++; throw new Error('no Worker'); };
    h.panel.activate(true);
    await settle();
    assert.equal(state(h), 'error', 'a failed start shows the error');
    assert.equal(h.host.warmCalls, 1, 'D7: a throwing warmLive is ignored');
    h.panel.activate(false);
    h.panel.activate(true);
    assert.equal(state(h), 'loading', 'D3: a failed start boots again');
    await settle();
    assert.equal(state(h), 'idle');
    assert.equal(h.host.readyCalls, 2);
    h.life.abort();
    const r = make({ statuses: [new Error('boom'), { state: 'ready', chips: ALL }] });
    r.panel.activate(true);
    await settle();
    assert.equal(state(r), 'error', 'a rejected ready() shows the error');
    r.panel.activate(false);
    r.panel.activate(true);
    await settle();
    assert.equal(state(r), 'idle');
    r.life.abort();
  }

  // D4, D5: typed text is committed by flush() and by Ctrl/Cmd+S; flush() says whether it committed something.
  {
    const h = make({ mode: 'clip' });
    h.panel.activate(true);
    await settle();
    assert.equal(h.panel.flush(), false, 'D4: nothing typed, nothing committed');
    h.type('typed once');
    assert.equal(h.st.mutations, 0, 'typing is a draft');
    assert.equal(h.panel.flush(), true, 'D4: flush commits the typed text');
    assert.equal(h.st.project.tracks[0].clips[0].speech.text, 'typed once');
    assert.equal(h.st.mutations, 1);
    assert.equal(h.panel.flush(), false, 'D4: a second flush has nothing to commit');
    h.type('typed twice');
    const e = h.fire(h.q('[data-rs-text]'), 'keydown', { key: 's', code: 'KeyS', ctrlKey: true });
    assert.equal(e.defaultPrevented, true, 'D5: Ctrl+S in the text area is handled');
    assert.equal(h.st.project.tracks[0].clips[0].speech.text, 'typed twice', 'D5: Ctrl+S commits the text first');
    assert.deepEqual([...h.st.saves], [false]);
    h.type('typed three');
    h.fire(h.q('[data-rs-text]'), 'keydown', { key: 'S', code: 'KeyS', metaKey: true, shiftKey: true });
    assert.deepEqual([...h.st.saves], [false, true], 'D5: Cmd+Shift+S saves as');
    assert.equal(h.st.project.tracks[0].clips[0].speech.text, 'typed three');
    h.fire(h.q('[data-rs-phones]'), 'keydown', { key: 's', code: 'KeyS', ctrlKey: true });
    assert.equal(h.st.saves.length, 3, 'D5: Ctrl+S in the phonemes field saves too');
    h.fire(h.q('[data-rs-speak]'), 'keydown', { key: 's', code: 'KeyS', ctrlKey: true, defaultPrevented: true });
    assert.equal(h.st.saves.length, 3, 'saves once: the global handler already handled the key');
    h.fire(h.q('[data-rs-speak]'), 'keydown', { key: 's', code: 'KeyS', ctrlKey: true });
    assert.equal(h.st.saves.length, 4, 'Ctrl+S on a button in the tab saves');
    // Undo: the text area follows the restored project, with the caret still in it and with the focus elsewhere.
    h.q('[data-rs-text]').focus();
    h.type('before undo');
    h.panel.flush();
    h.st.project = structuredClone(h.st.project);
    h.st.project.tracks[0].clips[0].speech.text = 'restored';
    h.panel.refresh();
    assert.equal(h.q('[data-rs-text]').value, 'restored', 'undo with the caret in the text area: the old text does not stay');
    h.type('typed after');
    h.panel.refresh();
    assert.equal(h.q('[data-rs-text]').value, 'typed after', 'a refresh keeps text that is being typed');
    h.q('[data-rs-speak]').focus();
    assert.equal(h.st.project.tracks[0].clips[0].speech.text, 'typed after', 'leaving the text area commits it');
    h.st.project = structuredClone(h.st.project);
    h.st.project.tracks[0].clips[0].speech.text = 'restored two';
    h.panel.refresh();
    assert.equal(h.q('[data-rs-text]').value, 'restored two', 'undo with the focus elsewhere shows the restored text');
    h.life.abort();
  }

  // D4, D6: the first click after typing works and the typed text is kept.
  {
    const h = make({ mode: 'clip' });
    h.panel.activate(true);
    await settle();
    const chip = h.q('[data-rs-chip-card=sc01]'), lang = h.q('[data-rs-lang=de]');
    h.q('[data-rs-text]').focus();
    h.type('typed text');
    h.clickLike(chip);
    assert.equal(h.st.project.tracks[0].clips[0].speech.text, 'typed text', 'the blur commit kept the text');
    assert.equal(h.st.project.tracks[0].speech.chip, 'sc01', 'the first click on a chip card took effect');
    assert.equal(h.q('[data-rs-chip-card=sc01]'), chip, 'D6: refresh did not replace the chip card');
    assert.equal(chip.isConnected, true);
    h.q('[data-rs-text]').focus();
    h.type('typed more');
    h.clickLike(lang);
    assert.deepEqual({ ...h.st.project.tracks[0].clips[0].speech }, { text: 'typed more', lang: 'de' }, 'the first click on a language button took effect, the text is kept');
    assert.equal(h.q('[data-rs-lang=de]'), lang);
    h.q('[data-rs-text]').focus();
    h.type('typed last');
    h.clickLike(h.q('[data-rs-speak]'));
    await settle();
    assert.equal(h.host.speaks, 1, 'the first click on Speak started a render');
    assert.equal(h.st.project.tracks[0].clips[0].speech.text, 'typed last');
    h.life.abort();
  }

  // D6: the syllable strip is not rebuilt while a pointer is pressed in the panel; it is rebuilt after the click.
  {
    const h = make();
    h.panel.activate(true);
    await settle();
    h.timers.advance(200);
    await settle();
    const first = h.q('[data-rs-unit="0"]');
    assert.ok(first, 'the strip shows the greeting');
    h.fire(first, 'pointerdown', { pointerId: 1 });
    h.type('good evening');
    h.timers.advance(200);
    await settle();
    assert.equal(h.q('[data-rs-unit="0"]'), first, 'D6: no rebuild while the pointer is pressed');
    assert.equal(h.host.parses[h.host.parses.length - 1][0], 'good evening', 'the new text was parsed');
    h.fire(h.win, 'pointerup', { pointerId: 1 });
    h.fire(first, 'click', { detail: 1 });
    assert.equal(h.q('[data-rs-phones-editor]').hidden, false, 'D6: the click on the old button opened the phonemes editor');
    h.timers.advance(0);
    assert.notEqual(h.q('[data-rs-unit="0"]'), first, 'D6: the strip is rebuilt after the click');
    assert.equal(h.q('[data-rs-unit="0"]').textContent.startsWith('good'), true);
    h.fire(h.q('[data-rs-unit="1"]'), 'pointerdown', { pointerId: 2 });
    h.type('good morning');
    h.timers.advance(200);
    await settle();
    const stale = h.q('[data-rs-unit="1"]');
    h.fire(h.win, 'pointercancel', { pointerId: 2 });
    h.timers.advance(0);
    assert.notEqual(h.q('[data-rs-unit="1"]'), stale, 'D6: pointercancel rebuilds too');
    h.life.abort();
  }

  // A Speak on a muted or silent track: no handle, so no "speaking".
  {
    let handle = null;
    const h = make({ mode: 'clip', play: () => handle });
    h.panel.activate(true);
    await settle();
    const wait = deferred();
    h.host.speakWait = wait.promise;
    const status = h.q('[data-rs-status]');
    h.clickLike(h.q('[data-rs-speak]'));
    assert.equal(state(h), 'rendering');
    assert.notEqual(status.textContent, 'rs_speaking', 'rendering does not say speaking');
    wait.resolve();
    await settle();
    assert.equal(h.st.plays.length, 1);
    assert.equal(h.st.plays[0][0], 't1', 'the clip track is the play target');
    assert.equal(state(h), 'idle', 'no handle (muted track): idle');
    assert.equal(status.textContent, '', 'no handle: no "speaking" text');
    assert.equal(h.q('[data-rs-speak]').getAttribute('aria-pressed'), 'false');
    handle = { stop() {}, endTime: 1 };
    h.host.speakWait = null;
    h.clickLike(h.q('[data-rs-speak]'));
    await settle();
    assert.equal(state(h), 'speaking', 'a real handle: speaking');
    assert.equal(status.textContent, 'rs_speaking');
    h.timers.advance(600);
    assert.equal(state(h), 'idle', 'the status ends with the buffer');
    assert.equal(status.textContent, '');
    h.life.abort();
  }

  // B3, B4: the demo menu. Open, keys, Esc, click outside, choose, cancel, a song that cannot be built, read-only.
  {
    const h = make();
    h.panel.activate(true);
    await settle();
    const btn = h.q('[data-rs-demos]'), menu = h.q('[data-rs-demo-menu]');
    const items = () => menu.querySelectorAll('[role=menuitem]');
    assert.equal(btn.getAttribute('aria-haspopup'), 'menu');
    assert.equal(btn.getAttribute('aria-expanded'), 'false');
    assert.equal(menu.hidden, true);
    assert.equal(btn.disabled, false, 'the button is enabled when songs exist');
    assert.equal(btn.textContent, 'rs_demos');
    assert.ok(h.q('.ss-rs-bar').querySelector('[data-rs-demos]'), 'the button sits in the device bar');
    h.clickLike(btn);
    assert.equal(btn.getAttribute('aria-expanded'), 'true');
    assert.equal(menu.hidden, false);
    assert.equal(items().length, 3);
    assert.deepEqual(items().map(i => i.querySelector('b').textContent), ['Song A', 'Song B', 'Song C']);
    assert.deepEqual(items().map(i => i.querySelector('small').textContent), ['synth-pop', 'ballad', 'electro'].map((x, i) => x + ' ' + String.fromCodePoint(0xb7) + ' ' + ['1:36', '2:00', '1:01'][i]), 'style and length as m:ss under the title');
    assert.equal(h.doc.activeElement, items()[0], 'the first item has the focus');
    const key = (el, k) => h.fire(el, 'keydown', { key: k, code: k });
    key(items()[0], 'ArrowDown');
    assert.equal(h.doc.activeElement, items()[1]);
    key(items()[1], 'End');
    assert.equal(h.doc.activeElement, items()[2]);
    key(items()[2], 'ArrowDown');
    assert.equal(h.doc.activeElement, items()[0], 'ArrowDown wraps');
    key(items()[0], 'ArrowUp');
    assert.equal(h.doc.activeElement, items()[2], 'ArrowUp wraps');
    key(items()[2], 'Home');
    assert.equal(h.doc.activeElement, items()[0]);
    key(items()[0], 'Escape');
    assert.equal(menu.hidden, true, 'Esc closes');
    assert.equal(btn.getAttribute('aria-expanded'), 'false');
    assert.equal(h.doc.activeElement, btn, 'focus goes back to the button');
    h.clickLike(btn);
    assert.equal(menu.hidden, false);
    h.clickLike(btn);
    assert.equal(menu.hidden, true, 'the button toggles');
    h.clickLike(btn);
    h.fire(h.doc.body, 'pointerdown', { pointerId: 1 });
    assert.equal(menu.hidden, true, 'a click outside closes');
    h.clickLike(btn);
    h.fire(items()[1], 'pointerdown', { pointerId: 1 });
    assert.equal(menu.hidden, false, 'a press inside the menu keeps it open');
    h.fire(h.win, 'pointerup', { pointerId: 1 });
    h.panel.activate(false);
    assert.equal(menu.hidden, true, 'leaving the tab closes the menu');
    h.panel.activate(true);
    await settle();
    // choose: replaceProject gets the built project, Arrange is shown, play starts at 0
    h.clickLike(btn);
    h.clickLike(items()[1]);
    await settle();
    assert.equal(menu.hidden, true);
    assert.deepEqual(h.st.replaced, [{ built: 'b' }]);
    assert.equal(h.st.arranged, 1);
    assert.deepEqual(h.st.played.slice(), [0]);
    assert.deepEqual(h.st.notices, []);
    assert.equal(btn.disabled, false, 'the button is free again');
    h.life.abort();
  }
  {
    // cancel: replaceProject resolves false (the user said No to the unsaved work): nothing else happens, no second question
    const h = make({ replace: () => false });
    h.panel.activate(true);
    await settle();
    h.clickLike(h.q('[data-rs-demos]'));
    h.clickLike(h.q('[data-rs-demo]'));
    await settle();
    assert.equal(h.st.replaced.length, 1);
    assert.equal(h.st.arranged, 0);
    assert.equal(h.st.played.length, 0);
    assert.deepEqual(h.st.notices, []);
    h.life.abort();
  }
  {
    // a song that cannot be built: a notice, no replaceProject, no exception
    const h = make();
    h.panel.activate(true);
    await settle();
    h.clickLike(h.q('[data-rs-demos]'));
    h.clickLike(h.q('[role=menuitem][data-rs-demo=c]'));
    await settle();
    assert.deepEqual(h.st.notices, ['rs_demo_failed']);
    assert.equal(h.st.replaced.length, 0);
    assert.equal(h.st.arranged, 0);
    h.life.abort();
  }
  {
    // read-only: the button is disabled, like the header's demo action; no songs: disabled too
    const h = make({ ro: true });
    h.panel.activate(true);
    await settle();
    assert.equal(h.q('[data-rs-demos]').disabled, true);
    h.life.abort();
    const none = make({ songs: { list: () => [], build: () => null } });
    none.panel.activate(true);
    await settle();
    assert.equal(none.q('[data-rs-demos]').disabled, true);
    none.life.abort();
  }
  // C2: free text and voice are written field by field on top of what another window stored; activate(true) re-reads it.
  {
    const h = make();
    h.panel.activate(true);
    await settle();
    h.store.data = JSON.stringify({ text: 'from the other window', lang: 'de', voice: { chip: 'ti99', speed: 1.5 } });
    h.clickLike(h.q('[data-rs-chip-card=sc01]'));
    let saved = JSON.parse(h.store.data);
    assert.deepEqual([saved.text, saved.lang, saved.voice.chip, saved.voice.speed], ['from the other window', 'de', 'sc01', 1.5], 'C2: a chip click changes only the chip');
    h.store.data = JSON.stringify({ text: 'x', lang: 'en', voice: { chip: 'al2', speed: 0.8 } });
    h.type('typed');
    saved = JSON.parse(h.store.data);
    assert.deepEqual([saved.text, saved.lang, saved.voice.chip, saved.voice.speed], ['typed', 'en', 'al2', 0.8], 'C2: typing changes only the text');
    h.store.data = JSON.stringify({ text: 'keep this', lang: 'en', voice: { chip: 'ti99', speed: 1 } });
    h.clickLike(h.q('[data-rs-lang=de]'));
    saved = JSON.parse(h.store.data);
    assert.deepEqual([saved.text, saved.lang, saved.voice.chip], ['keep this', 'de', 'ti99'], 'C2: the language button changes only the language');
    assert.equal(h.q('[data-rs-text]').value, 'keep this');
    h.panel.activate(false);
    h.store.data = JSON.stringify({ text: 'another one', lang: 'en', voice: { chip: 'sc01' } });
    h.panel.activate(true);
    assert.equal(h.q('[data-rs-text]').value, 'another one', 'C2: activate(true) reads the free text again');
    assert.equal(h.q('.ss-rs').dataset.rsChip, 'sc01');
    h.life.abort();
  }

  // C3: typed text survives a refusing project (recording, export, take, loading); the tab follows blocked().
  {
    const h = make({ mode: 'clip' });
    h.panel.activate(true);
    await settle();
    h.st.refuse = true;
    h.type('typed while blocked');
    h.timers.advance(600);
    assert.equal(h.st.project.tracks[0].clips[0].speech.text, 'hello', 'C3: the project refused, nothing changed');
    assert.equal(h.q('[data-rs-text]').value, 'typed while blocked', 'C3: the typed text is still there');
    assert.equal(h.panel.flush(), false, 'C3: flush says that nothing was committed');
    assert.ok(h.timers.pending() > 0, 'C3: a retry is scheduled');
    h.st.refuse = false;
    h.timers.advance(600);
    assert.equal(h.st.project.tracks[0].clips[0].speech.text, 'typed while blocked', 'C3: the retry commits the text');
    // the clip is gone: the draft is dropped and no retry stays behind
    h.st.refuse = true;
    h.type('draft of a deleted clip');
    h.st.project = { tracks: [{ ...h.st.project.tracks[0], clips: [] }] };
    h.timers.advance(600);
    h.st.refuse = false;
    assert.equal(h.timers.pending(), 0, 'C3: no retry for a clip that no longer exists');
    h.life.abort();
    // blocked(): the controls are locked in clip mode and unlock again
    const b = make({ mode: 'clip' });
    b.panel.activate(true);
    await settle();
    assert.equal(b.q('[data-rs-lang=de]').disabled, false);
    b.st.blocked = true;
    b.panel.refresh();
    assert.equal(b.q('[data-rs-lang=de]').disabled, true, 'C3: blocked locks the language buttons');
    assert.equal(b.q('[data-rs-chip-card=sc01]').disabled, true, 'C3: blocked locks the chip cards');
    assert.equal(b.q('[data-rs-text]').readOnly, true, 'C3: blocked locks the text area');
    assert.equal(b.q('[data-rs-new-track]').disabled, true);
    assert.equal(b.q('[data-rs-knob=speed]').disabled, true);
    b.st.blocked = false;
    b.panel.refresh();
    assert.equal(b.q('[data-rs-lang=de]').disabled, false, 'C3: the lock ends with the blocked state');
    b.life.abort();
    // the phonemes editor stays open when the project refuses the edit
    const p = make({ mode: 'clip' });
    p.panel.activate(true);
    await settle();
    p.timers.advance(300);
    await settle();
    p.clickLike(p.q('[data-rs-unit="0"]'));
    p.q('[data-rs-phones]').value = 'AH0';
    p.st.refuse = true;
    p.clickLike(p.q('[data-rs-phones-save]'));
    assert.equal(p.q('[data-rs-phones-editor]').hidden, false, 'C3: the editor stays open after a refused save');
    p.st.refuse = false;
    p.clickLike(p.q('[data-rs-phones-save]'));
    assert.equal(p.q('[data-rs-phones-editor]').hidden, true, 'C3: the editor closes after the save');
    p.life.abort();
  }

  // C10: a draft belongs to its clip; the phonemes editor to its target.
  {
    const h = make({ mode: 'clip' });
    h.st.project.tracks[0].clips.push({ id: 'c2', name: 'B', speech: { text: 'second one', lang: 'en' } });
    h.panel.activate(true);
    await settle();
    h.timers.advance(300);
    await settle();
    h.clickLike(h.q('[data-rs-unit="0"]'));
    assert.equal(h.q('[data-rs-phones-editor]').hidden, false);
    h.q('[data-rs-text]').focus();
    h.type('draft of clip one');
    h.st.selection = { trackId: 't1', clipId: 'c2' };
    h.panel.refresh();
    assert.equal(h.q('[data-rs-text]').value, 'second one', 'C10: the focused text area shows the new clip');
    assert.equal(h.q('[data-rs-phones-editor]').hidden, true, 'C10: the phonemes editor closes when the target changes');
    await settle();
    assert.equal(h.st.project.tracks[0].clips[0].speech.text, 'draft of clip one', 'C10: the draft is committed to its own clip');
    h.life.abort();
  }

  // C5, C11: the song is not awaited; cancel and failure give the focus back to the button.
  {
    let release;
    const h = make();
    h.st.playWait = new Promise(resolve => { release = resolve; });
    h.panel.activate(true);
    await settle();
    h.clickLike(h.q('[data-rs-demos]'));
    h.clickLike(h.q('[role=menuitem][data-rs-demo=a]'));
    await settle();
    assert.deepEqual(h.st.played.slice(), [0]);
    assert.equal(h.q('[data-rs-demos]').disabled, false, 'C5: the button is free while the song plays');
    release();
    h.life.abort();
    const c = make({ replace: () => false });
    c.panel.activate(true);
    await settle();
    c.clickLike(c.q('[data-rs-demos]'));
    c.clickLike(c.q('[role=menuitem][data-rs-demo=a]'));
    await settle();
    assert.equal(c.doc.activeElement, c.q('[data-rs-demos]'), 'C11: cancelling puts the focus back on the button');
    c.q('[data-rs-speak]').focus();
    c.clickLike(c.q('[data-rs-demos]'));
    c.clickLike(c.q('[role=menuitem][data-rs-demo=c]'));
    await settle();
    assert.equal(c.doc.activeElement, c.q('[data-rs-demos]'), 'C11: a failed song puts the focus back on the button');
    c.life.abort();
  }

  // C6: a failed retry keeps the engine that worked.
  for (const second of [{ state: 'failed', chips: {} }, new Error('boot failed')]) {
    const h = make({ statuses: [{ state: 'ready', chips: { ti99: true, sc01: false, al2: true } }, second] });
    h.panel.activate(true);
    await settle();
    assert.equal(h.q('[data-rs-speak]').disabled, false);
    h.panel.activate(false);
    h.panel.activate(true);
    await settle();
    assert.equal(h.host.readyCalls, 2, 'C6: the missing chip boots again');
    assert.equal(h.q('[data-rs-speak]').disabled, false, 'C6: Speak stays enabled after a failed retry');
    assert.equal(state(h), 'idle', 'C6: the state stays idle');
    assert.ok(h.q('.ss-rs').hasAttribute('data-rs-ready'), 'C6: still ready');
    assert.equal(h.q('[data-rs-chip-card=sc01]').disabled, true, 'C6: the missing chip stays missing');
    h.life.abort();
  }

  // C7, C8, C12: the track is looked up when the sound starts; nothing to say, no chip; the status while rendering.
  {
    const h = make({ mode: 'clip' });
    h.panel.activate(true);
    await settle();
    let go;
    h.host.speakWait = new Promise(resolve => { go = resolve; });
    h.clickLike(h.q('[data-rs-speak]'));
    assert.equal(h.q('[data-rs-status]').textContent, 'rs_clip_rendering', 'C12: the status says rendering while Speak renders');
    h.st.project = structuredClone(h.st.project);
    h.st.project.tracks[0].mute = true;
    go();
    await settle();
    assert.equal(h.st.plays[0][2].mute, true, 'C7: playBuffer gets the track as it is now');
    h.life.abort();
    const e = make();
    e.panel.activate(true);
    await settle();
    e.type('...  !?');
    assert.equal(e.q('[data-rs-speak]').disabled, true, 'C8: no letters, no Speak');
    assert.equal(e.q('[data-rs-export]').disabled, true, 'C8: no letters, no Export');
    e.fire(e.q('.ss-rs'), 'keydown', { key: ' ', code: 'Space' });
    await settle();
    assert.equal(e.host.speaks, 0, 'C8: Space does nothing');
    e.type('hello');
    assert.equal(e.q('[data-rs-speak]').disabled, false);
    e.life.abort();
    const c = make({ statuses: [{ state: 'ready', chips: { ti99: true, sc01: true, al2: false } }] });
    c.panel.activate(true);
    await settle();
    assert.equal(c.q('[data-rs-speak]').disabled, true, 'C8: the chip is unavailable, no Speak');
    assert.equal(c.q('[data-rs-speak]').title, 'rs_chip_unavailable:rs_chip_al2', 'C8: the title says why');
    assert.equal(c.q('[data-rs-key="60"]').disabled, true, 'C8: the test keyboard is locked too');
    assert.equal(typeof c.panel.isPlaying, 'undefined', 'C12: the unused isPlaying is gone');
    c.life.abort();
  }

  // C4: liveSource(trackId) answers only for the clip shown in the tab on that track, with typed text.
  {
    const h = make({ mode: 'clip' });
    h.panel.activate(true);
    await settle();
    h.type('typed but not committed');
    assert.deepEqual({ ...h.panel.liveSource('t1') }, { text: 'typed but not committed', lang: 'en' });
    assert.equal(h.panel.liveSource('other'), null, 'C4: another track is the app\'s business');
    assert.deepEqual({ ...h.panel.liveSource() }, { text: 'typed but not committed', lang: 'en' });
    h.life.abort();
    const f = make();
    f.panel.activate(true);
    await settle();
    assert.equal(f.panel.liveSource('t1'), null, 'C4: the free text does not answer for a track');
    f.life.abort();
  }

  // C13: the keyboard: letter keys sing and release, not in text fields or selects; Space; Esc; blur.
  {
    const h = make();
    h.panel.activate(true);
    await settle();
    const btn = h.q('[data-rs-stop]');
    h.fire(btn, 'keydown', { key: 'z', code: 'KeyZ' });
    assert.equal(h.host.noteOns.length, 1, 'a letter key sounds');
    assert.equal(h.host.noteOns[0].pitch, 48);
    assert.ok(h.q('[data-rs-key="48"]').classList.contains('is-down'), 'the key is drawn down');
    h.fire(btn, 'keydown', { key: 'z', code: 'KeyZ', repeat: true });
    assert.equal(h.host.noteOns.length, 1, 'auto-repeat does not sound again');
    h.fire(h.win, 'keyup', { key: 'z', code: 'KeyZ' });
    assert.equal(h.host.releases, 1, 'the key releases');
    assert.ok(!h.q('[data-rs-key="48"]').classList.contains('is-down'));
    h.fire(h.q('[data-rs-text]'), 'keydown', { key: 'z', code: 'KeyZ' });
    h.fire(h.q('[data-rs-presets]'), 'keydown', { key: 'z', code: 'KeyZ' });
    assert.equal(h.host.noteOns.length, 1, 'no note in the text area or a select');
    h.fire(btn, 'keydown', { key: 'x', code: 'KeyX' });
    h.fire(h.win, 'blur');
    assert.equal(h.host.releases, 2, 'blur releases the held key');
    h.fire(btn, 'keydown', { key: 'c', code: 'KeyC' });
    h.fire(btn, 'keydown', { key: 'Escape', code: 'Escape' });
    assert.equal(h.host.releases, 3, 'Esc releases the held key');
    h.fire(h.q('.ss-rs'), 'keydown', { key: ' ', code: 'Space' });
    await settle();
    assert.equal(h.host.speaks, 1, 'Space on the tab speaks');
    h.fire(btn, 'keydown', { key: ' ', code: 'Space' });
    await settle();
    assert.equal(h.host.speaks, 1, 'Space on a button is the button\'s own');
    h.life.abort();
  }

  // placement: below the button when there is room, above when there is not, inside the area at 420 px
  {
    const place = Demos.place;
    const area = { left: 0, top: 0, right: 420, bottom: 600 };
    const origin = { left: 0, top: -40 };
    let p = place({ left: 300, top: 100, right: 395, bottom: 128 }, area, origin, { width: 320, height: 200 });
    assert.equal(p.up, false);
    assert.equal(p.top, 132 + 40);
    assert.ok(p.left >= 8 && p.left + p.width <= 412, 'inside the area at the sides: ' + JSON.stringify(p));
    p = place({ left: 300, top: 560, right: 395, bottom: 588 }, area, origin, { width: 320, height: 200 });
    assert.equal(p.up, true, 'flips above at the lower edge');
    assert.equal(p.top, 560 - 4 - 200 + 40);
    p = place({ left: 300, top: 560, right: 395, bottom: 588 }, area, origin, { width: 320, height: 900 });
    assert.ok(p.maxHeight <= 560 - 4 - 8 && p.maxHeight >= 96, 'a tall menu scrolls inside the room: ' + p.maxHeight);
    p = place({ left: 10, top: 100, right: 60, bottom: 128 }, { left: 0, top: 0, right: 300, bottom: 600 }, { left: 0, top: 0 }, { width: 320, height: 100 });
    assert.ok(p.left >= 8 && p.width <= 284, 'a narrow area narrows the menu: ' + JSON.stringify(p));
    assert.equal(Demos.clock(96), '1:36');
    assert.equal(Demos.clock(61), '1:01');
  }
  console.log('    p5PanelDom ok');
}

async function p5Wiring(d) {
  const { assert, read } = d;
  const ws = read('ui/js/desktop/apps/synth-studio-workspace.js');
  assert.match(ws, /const MODES = \[[^\]]*'sid', 'speech'\];/, 'workspace MODES ends with speech');
  for (const s of ["sid: 'sid', speech: 'speech' };", "speech.className = 'ss-rs-workbench';", 'options.onSpeech(spOn)', 'isSpeech: () => spActive,']) assert.ok(ws.includes(s), 'workspace has ' + s);
  const app = read('ui/js/desktop/apps/synth-studio-clips.js') + read('ui/js/desktop/apps/synth-studio.js');
  for (const s of [
    "speech: 'shortcuts_speech' }",
    'let spLive = null;',
    'function ensureSpeech()',
    'onSpeech: active => { if (active) ensureSpeech(); speech?.activate?.(active); }',
    'if (workspace.isSpeech?.()) ensureSpeech()?.activate?.(true, { restored: true });',
    "'9': 'speech' }",
    'if (workspace.isSpeech?.() && !(e.ctrlKey || e.metaKey)) return;',
    'speech?.dispose?.();',
    "spLive?.allOff(sessionKey() + '|')",
    'function speechAudition(',
    'await speechAudition(pitch, instrument); return;',
    'speech: () => speech',
    'function speechNoteOn(',
    'function newSpeechTrack(',
    'function speechClipOpen(',
    'data-rs-clip-open',
    'speechClipOpen(info)',
    'playBuffer: (t, b, opts) => audio.playBuffer(t, b, opts)',
    "t.instrument === 'speech' ? speechNoteOn(t, pitch, velocity, key) : audio.noteOn(sound.liveTrack(t), pitch, velocity)",
    "key: sessionKey() + '|' + key",
    // D4: the typed text of the Speech tab is part of flushSpeechText; D5: the tab saves through the ViewContext.
    'const typed = speech?.flush?.() === true;',
    'save: as => { flushSpeechText(); return storage.save(!!as).catch(fail); }'
  ]) assert.ok(app.includes(s), 'synth-studio.js has ' + s);
  assert.ok(!app.includes("id + '|'"), 'live speech keys never use the bare window id');
  assert.equal(app.split("spLive?.allOff(sessionKey() + '|')").length - 1, 2, 'stop() and dispose() release by the session-key prefix');
  assert.equal(app.split('speech?.stop?.()').length - 1, 6, 'speech stops in the 4 other beforePlay hooks, in play() and in stop()');
  assert.ok(app.split('speech?.refresh?.()').length - 1 >= 2, 'refresh() and onSelect refresh the Speech tab');
  assert.equal(app.split('speech?.flush?.()').length - 1, 1, 'flushSpeechText is the one place that flushes the Speech tab');
  const audio = read('ui/js/desktop/apps/synth-studio-audio.js');
  assert.ok(audio.includes('scheduleNote, noteOn, playBuffer, addController'), 'the engine returns playBuffer');
  console.log('    p5Wiring ok');
}

async function p5Bundle(d) {
  const { assert, read, vm, fs, path, root } = d;
  // The menu lists the songs in the order of the bundle entry; the entry must name exactly the files of speech-songs/.
  const entrySource = read('scripts/build-ui-bundles.js');
  const entryAt = entrySource.indexOf("out: 'ui/js/desktop/bundles/synth-studio-speech.bundle.js'");
  const songParts = [...entrySource.slice(entryAt, entryAt + 1500).matchAll(/'(ui\/js\/desktop\/apps\/speech-songs\/[a-z0-9-]+\.js)'/g)].map(m => m[1]);
  assert.deepEqual(songParts.map(p => p.split('/').pop()).sort(), fs.readdirSync(path.join(root, 'ui/js/desktop/apps/speech-songs')).filter(f => f.endsWith('.js')).sort(), 'the bundle entry names every song file');
  const PARTS = [
    'ui/js/desktop/apps/synth-studio-speech-voice.js',
    'ui/js/desktop/apps/synth-studio-speech-strip.js',
    'ui/js/desktop/apps/synth-studio-speech-keys.js',
    'ui/js/desktop/apps/synth-studio-speech-songs.js',
    ...songParts,
    'ui/js/desktop/apps/synth-studio-speech-demos.js',
    'ui/js/desktop/apps/synth-studio-speech.js'
  ];
  const builder = read('scripts/build-ui-bundles.js');
  const entry = "out: 'ui/js/desktop/bundles/synth-studio-speech.bundle.js'";
  assert.ok(builder.includes(entry), 'build-ui-bundles.js has the speech bundle entry');
  let at = builder.indexOf(entry);
  for (const part of PARTS) {
    const next = builder.indexOf("'" + part + "'", at);
    assert.ok(next > at, 'bundle part in order: ' + part);
    at = next;
  }
  const bundle = read('ui/js/desktop/bundles/synth-studio-speech.bundle.js');
  assert.ok(bundle.startsWith('// Generated by scripts/build-ui-bundles.js. Do not edit by hand.'));
  let pos = 0;
  for (const part of PARTS) {
    const next = bundle.indexOf('/* ' + part + ' */', pos);
    assert.ok(next >= pos, 'the bundle holds ' + part + ' in order');
    pos = next + 1;
  }
  const loader = read('ui/js/desktop/core/module-loader.js');
  assert.match(loader, /'\/js\/desktop\/apps\/synth-studio-speech-host\.js',\s*'\/js\/desktop\/bundles\/synth-studio-speech\.bundle\.js',\s*'\/js\/desktop\/apps\/synth-studio\.js'/, 'module-loader loads the bundle after the host and before the app');
  const sandbox = { console };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(bundle, sandbox);
  for (const [name, fn] of [['SynthStudioSpeechVoice', 'normalizeVoice'], ['SynthStudioSpeechStrip', 'markup'], ['SynthStudioSpeechKeys', 'noteForCode'], ['SynthStudioSpeechSongs', 'build'], ['SynthStudioSpeechDemos', 'create'], ['SynthStudioSpeech', 'create']]) {
    assert.equal(typeof sandbox[name]?.[fn], 'function', 'the bundle defines ' + name + '.' + fn);
  }
  assert.equal(sandbox.SynthStudioSpeechSongs.list().length, PARTS.filter(p => p.includes('/speech-songs/')).length, 'every song file registers one song in the bundle');
  console.log('    p5Bundle ok');
}

async function p5I18n(d) {
  const { assert, read } = d;
  const KEYS = ['mode_speech', 'shortcuts_speech', 'rs_target_free', 'rs_target_clip', 'rs_new_track', 'rs_chip_pick', 'rs_text', 'rs_text_placeholder', 'rs_presets', 'rs_preset_greeting', 'rs_strip', 'rs_strip_edit', 'rs_phones_save', 'rs_phones_cancel', 'rs_phone_error', 'rs_speed', 'rs_glide', 'rs_vibrato_depth', 'rs_vibrato_rate', 'rs_clock', 'rs_speak', 'rs_stop', 'rs_export_wav', 'rs_exported', 'rs_keys', 'rs_clip_open', 'rs_loading', 'rs_speaking', 'rs_speak_failed', 'rs_demos', 'rs_demo_failed'];
  assert.equal(KEYS.length, 31);
  const DASH = String.fromCodePoint(0x2013);
  const alt = n => new RegExp('Alt\\s*\\+\\s*1\\s*[' + DASH + '-]\\s*' + n);
  const SHORTCUTS = ['shortcuts_mix', 'shortcuts_perform', 'shortcuts_sound', 'shortcuts_strudel', 'shortcuts_tracker', 'shortcuts_sid', 'shortcuts_speech'];
  const locales = ['cs', 'da', 'de', 'el', 'en', 'es', 'fr', 'hi', 'it', 'ja', 'nl', 'no', 'pl', 'pt', 'sv', 'zh'];
  const en = JSON.parse(read('ui/lang/desktop/en.json'));
  for (const loc of locales) {
    const dict = JSON.parse(read('ui/lang/desktop/' + loc + '.json'));
    for (const k of KEYS) {
      const v = dict['synthStudio.' + k];
      assert.equal(typeof v, 'string', loc + ' has synthStudio.' + k);
      assert.ok(v.trim().length > 0, loc + ' synthStudio.' + k + ' is not empty');
      for (const ph of ['{track}', '{clip}', '{word}', '{phone}']) {
        if (en['synthStudio.' + k].includes(ph)) assert.ok(v.includes(ph), loc + ' keeps ' + ph + ' in ' + k);
      }
      // A6: "Speech" is the tab's name in German too ("Sprache" reads like a language setting).
      if (loc !== 'en' && !(loc === 'de' && k === 'mode_speech')) assert.notEqual(v, en['synthStudio.' + k], loc + ' translates ' + k);
      if (loc === 'de' && k === 'mode_speech') assert.equal(v, 'Speech', 'de names the tab Speech');
    }
    for (const k of SHORTCUTS) assert.match(dict['synthStudio.' + k], alt(9), loc + ' ' + k + ' says Alt+1-9');
    for (const [k, v] of Object.entries(dict)) {
      if (k.startsWith('synthStudio.')) assert.ok(!alt(8).test(v), loc + ' ' + k + ' still says Alt+1-8');
    }
  }
  console.log('    p5I18n ok');
}

// C1: progress of clip renders is coalesced (the tracker is cut out of synth-studio.js between its markers).
async function p5Progress(d) {
  const { assert, read } = d;
  const app = read('ui/js/desktop/apps/synth-studio-clips.js') + read('ui/js/desktop/apps/synth-studio.js');
  const body = app.slice(app.indexOf('// clip-progress:begin'), app.indexOf('// clip-progress:end'));
  assert.ok(body.includes('function clipProgressTracker'), 'the tracker is in synth-studio.js');
  const make = new Function(body + '\nreturn clipProgressTracker;')();
  const rig = () => {
    const r = { t: 0, draws: [], timers: [] };
    r.now = () => r.t;
    r.later = (fn, ms) => r.timers.push({ at: r.t + ms, fn });
    r.advance = ms => { const end = r.t + ms; for (;;) { const due = r.timers.filter(x => x.at <= end).sort((a, b) => a.at - b.at)[0]; if (!due) break; r.timers.splice(r.timers.indexOf(due), 1); r.t = due.at; due.fn(); } r.t = end; };
    r.pressed = false;
    r.tracker = make(() => r.draws.push(r.t), r.later, r.now, 1000, () => r.pressed);
    return r;
  };
  // 30 progress calls in 500 ms: nothing is drawn before 1000 ms, then one draw; the end draws once more
  let r = rig();
  r.tracker.begin();
  for (let i = 0; i < 30; i++) { r.tracker.progress(); r.advance(500 / 30); }
  assert.equal(r.draws.length, 0, 'no redraw in the first second');
  r.advance(600);
  assert.deepEqual(r.draws.slice(), [1000], 'one redraw 1000 ms after the first progress');
  r.tracker.end();
  assert.equal(r.draws.length, 2, 'the end draws the end state once: one redraw more than a run without progress');
  // the end drops a pending redraw
  r = rig();
  r.tracker.begin();
  r.tracker.progress();
  r.advance(200);
  r.tracker.end();
  assert.deepEqual(r.draws.slice(), [200], 'the end draws the end state at once');
  r.advance(2000);
  assert.equal(r.draws.length, 1, 'the pending redraw was dropped');
  // a long run: at most one redraw per second
  r = rig();
  r.tracker.begin();
  for (let i = 0; i < 100; i++) { r.tracker.progress(); r.advance(100); }
  assert.ok(r.draws.length <= 10 && r.draws.length >= 8, 'about one per second over 10 s: ' + r.draws.length);
  r.draws.forEach((t, i) => { if (i) assert.ok(t - r.draws[i - 1] >= 999, 'draws are a second apart'); });
  r.tracker.end();
  // two overlapping runs draw once at the end; a later run without news does not draw again
  r = rig();
  r.tracker.begin();
  r.tracker.begin();
  r.tracker.progress();
  r.tracker.end();
  assert.equal(r.draws.length, 0, 'the first of two overlapping runs does not draw');
  r.tracker.end();
  assert.equal(r.draws.length, 1);
  r.tracker.begin();
  r.tracker.end();
  assert.equal(r.draws.length, 2, 'a run without progress after an earlier one draws once at its end (a failed clip reports no progress)');
  r.tracker.begin();
  r.tracker.begin();
  r.tracker.end();
  r.tracker.end();
  assert.equal(r.draws.length, 3, 'overlapping runs without progress draw once at the end');
  // F1: a redraw is held back while a pointer is pressed (it would replace the pressed button and lose the click):
  // none while pressed, exactly one after the release (after the click event), and two held redraws become one
  r = rig();
  r.tracker.begin();
  r.tracker.progress();
  r.advance(300);
  r.pressed = true;
  r.tracker.end();
  assert.equal(r.draws.length, 0, 'the end redraw waits while the pointer is pressed');
  r.advance(3000);
  assert.equal(r.draws.length, 0, 'no redraw while the pointer stays pressed');
  r.pressed = false;
  r.tracker.release();
  assert.equal(r.draws.length, 0, 'the held redraw comes after the click event, not inside the release');
  r.advance(1);
  assert.deepEqual(r.draws.slice(), [3300], 'exactly one redraw after the release');
  r.tracker.release();
  r.advance(100);
  assert.equal(r.draws.length, 1, 'a release without a held redraw draws nothing');
  r = rig();
  r.pressed = true;
  r.tracker.begin();
  r.tracker.progress();
  r.advance(1500);
  r.tracker.end();
  r.tracker.begin();
  r.tracker.end();
  r.pressed = false;
  r.tracker.release();
  r.tracker.release();
  r.advance(10);
  assert.equal(r.draws.length, 1, 'two held redraws become one');
  r = rig();
  r.pressed = true;
  r.tracker.begin();
  r.tracker.end();
  r.pressed = false;
  r.tracker.release();
  r.pressed = true;
  r.advance(10);
  assert.equal(r.draws.length, 0, 'a new press before the held redraw keeps it held');
  r.pressed = false;
  r.tracker.release();
  r.advance(10);
  assert.equal(r.draws.length, 1);
  assert.ok(app.includes('clipProgress.release()'), 'the pointer release feeds the tracker');
  // every kind uses the tracker
  assert.equal((app.match(/H\.clips\.prepare\(p, \(\) => clipProgress\.progress\(\), id\)/g) || []).length, 2, 'speech and the other kinds share the callback');
  assert.ok(!/H\.clips\.prepare\(p, \(\) => \{ if \(!disposed\) refresh\(\); \}/.test(app), 'no per-clip refresh is left');
  console.log('    p5Progress ok');
}

// ---- p5Songs: the demo songs (speech-songs/*.js and synth-studio-speech-songs.js) ----
async function p5Songs(d) {
  const { assert, vm, fs, path, root, read } = d;
  await p3Mods();
  const dir = path.join(root, 'ui/js/desktop/apps/speech-songs');
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.js')).sort();
  assert.ok(files.length >= 4, 'at least four songs: ' + files.join(', '));
  // The model needs the preset catalogue and the songs register on globalThis: one vm context, like the browser page.
  const sb = { console, TextEncoder, TextDecoder, crypto: globalThis.crypto, performance };
  vm.createContext(sb);
  for (const rel of ['ui/js/vendor/synth-studio/gm-data.js', 'ui/js/desktop/apps/synth-studio-presets.js', 'ui/js/desktop/apps/synth-studio-model.js', 'ui/js/desktop/apps/synth-studio-speech-songs.js',
    ...files.map(f => 'ui/js/desktop/apps/speech-songs/' + f)]) vm.runInContext(read(rel), sb, { filename: rel });
  const Model = sb.SynthStudioModel, Kit = sb.SynthStudioSpeechSongs;
  const list = [...Kit.list()];
  assert.equal(list.length, files.length, 'every file registers exactly one song');
  assert.deepEqual(list.map(s => s.id).sort(), files.map(f => f.replace(/\.js$/, '')), 'the file name is the song id');
  assert.equal(new Set(list.map(s => s.id)).size, list.length, 'ids are unique');
  assert.equal(new Set(list.map(s => s.title)).size, list.length, 'titles are unique');
  const Lex = p2Lex(), dict = await p2Dict(), german = p2De();
  const Text = p3Global('SynthStudioSpeechText', 'ui/js/desktop/apps/synth-studio-speech-text.js');
  for (const item of list) {
    const tag = item.id + ': ';
    assert.ok(item.title && item.style, tag + 'title and style');
    assert.ok(item.seconds >= 50 && item.seconds <= 120, tag + 'length 50 to 120 s, is ' + item.seconds);
    const project = Kit.build(item.id, { model: Model });
    assert.equal(project.version, 5, tag + 'a v5 project');
    assert.equal(project.name || project.title, item.title, tag + 'the project carries the title');
    assert.equal(Model.validate(JSON.parse(JSON.stringify(project))).tracks.length, project.tracks.length, tag + 'validates again');
    assert.ok(project.tracks.length <= 16);
    assert.ok(project.tracks.some(t => t.instrument === 'speech'), tag + 'has speech tracks');
    assert.equal(project.loop.enabled, true);
    let clips = 0;
    for (const t of project.tracks) {
      if (t.instrument !== 'speech') continue;
      for (const c of t.clips) {
        clips++;
        const where = tag + t.name + ' bar ' + c.start / Model.BAR + ': ';
        const parsed = Text.parse(c.speech.text, c.speech.lang, { dict, german });
        const slots = parsed.syllables.length;
        const starts = new Set(c.notes.map(n => n.start)).size;
        assert.deepEqual(parsed.units.filter(u => u.error).map(u => u.text), [], where + 'no phoneme errors');
        assert.equal(starts, slots, where + 'note starts (' + starts + ') = syllables (' + slots + ')');
        assert.ok(c.notes.every(n => n.start >= 0 && n.start + n.duration <= c.length), where + 'notes end inside the clip');
      }
    }
    assert.ok(clips >= 4, tag + 'speech clips: ' + clips);
  }
  assert.throws(() => Kit.build('no-such-song', { model: Model }), /Unknown demo song/);
  console.log('    p5Songs ok');
}

// Fixes A1 to A7 of the first look in the browser: CSS specificity, status in the target bar, pointer-events, part numbers, key layout.
async function p5Fixes(d) {
  const { assert, umd, esc, read } = d;
  const css = read('ui/css/desktop-app-synth-studio-speech.css').replace(/\/\*[\s\S]*?\*\//g, '');
  const rules = [...css.matchAll(/(^|\n|\})\s*([^{}@\/][^{}]*)\{/g)].map(m => m[2].trim());
  // A1: every rule of the Speech tab that styles a button class starts with .ss-app .ss-rs (beats .ss-app button and its hover rule).
  const BUTTON = /\.ss-rs-(btn|chip|unit|key|lang\s*>\s*button)(?![-\w])/;
  const plan5 = rules.slice(rules.findIndex(r => r.startsWith('.ss-app[data-mode=speech]')));
  const buttonRules = plan5.filter(r => BUTTON.test(r) && !r.includes('.ss-rs-clipbar'));
  assert.ok(buttonRules.length >= 15, 'the button rules are found (the kit keys bring the rest): ' + buttonRules.length);
  for (const r of buttonRules) {
    for (const part of r.split(/,(?![^(]*\))/)) {
      if (BUTTON.test(part.trim().split(/\s+(?![>])/).pop())) assert.match(part.trim(), /^\.ss-app(\[[^\]]*\]|:is\([^)]*\))* \.ss-rs/, 'button rule keeps its specificity: ' + part.trim().slice(0, 70));
    }
  }
  // A3: the decorations of the chip card are never the target of a click.
  for (const cls of ['.ss-rs-chip-art', '.ss-rs-led', '.ss-rs-chip-name', '.ss-rs-chip-part']) {
    const rule = rules.findIndex(r => r === cls);
    assert.ok(rule >= 0, cls + ' has a rule');
    assert.match(css.slice(css.indexOf(cls + ' {')).split('}')[0], /pointer-events:\s*none/, cls + ' has pointer-events: none');
  }
  // A2: the status sits inside the target display of the console, not in a row of its own.
  const source = read('ui/js/desktop/apps/synth-studio-speech.js');
  const header = source.slice(source.indexOf('<header class="ss-rs-target">'), source.indexOf('</header>'));
  assert.ok(header.includes('data-rs-status') && header.includes('role="status"'), 'the status is a role=status element in the target bar');
  assert.ok(header.indexOf('data-rs-target-text') < header.indexOf('data-rs-status'), 'status after the target text');
  assert.ok(!/<p class="ss-rs-status"/.test(source), 'no status row of its own');
  assert.ok(source.includes('class="ss-rs-chips" role="group"') && !source.includes('radiogroup'), 'C12: the chip cards are a group, not a radio group');
  assert.ok(!/audio: \{[^}]*meter/.test(read('ui/js/desktop/apps/synth-studio.js')), 'C12: the unused meter is gone from the ViewContext');
  const Strip = umd('ui/js/desktop/apps/synth-studio-speech-strip.js');
  const stripHtml = Strip.markup({ units: [{ text: 'Robot', start: 0, end: 5, phones: ['R', 'AO1'], syllables: [{ onset: ['R'], nucleus: 'AO', coda: [], stress: 1 }, { onset: ['B'], nucleus: 'AH', coda: [], stress: 0 }], error: null }] }, esc, k => k);
  assert.match(stripHtml, /aria-label="Robot: [^"]*,/, 'C12: the strip button name says the syllables');
  assert.match(css, /\.ss-rs-target \{[^}]*min-height: \d+px/, 'the target bar has a fixed minimum height');
  // A5: the printed part numbers.
  const Voice = umd('ui/js/desktop/apps/synth-studio-speech-voice.js');
  const cards = Voice.chipCards(esc, k => k, 'al2', null);
  for (const [chip, part] of [['ti99', 'CD2501E'], ['sc01', 'SC-01A'], ['al2', 'SP0256A-AL2']]) {
    assert.equal(Voice.PARTS[chip], part);
    assert.ok(cards.includes('<span class="ss-rs-chip-part">' + part + '</span>'), 'card prints ' + part);
  }
  assert.ok(/ss-rs-chip-art" aria-hidden="true"/.test(cards), 'the art is aria-hidden');
  // A7: labels of the real layout (QWERTZ: the physical KeyZ prints Y, KeyY prints Z); no entry keeps the label.
  const K = umd('ui/js/desktop/apps/synth-studio-speech-keys.js');
  const mk = (midi, text) => ({ dataset: { rsKey: String(midi) }, title: '', span: { textContent: text }, querySelector() { return this.span; } });
  const keys = [mk(48, 'Z'), mk(49, 'S'), mk(69, 'Y'), mk(61, '2')];
  const box = { querySelectorAll: () => keys };
  K.applyLayout(box, new Map([['KeyZ', 'y'], ['KeyY', 'z'], ['Digit2', '"']]));
  assert.deepEqual(keys.map(b => b.span.textContent), ['Y', 'S', 'Z', '"'], 'KeyS has no entry and keeps its label');
  assert.equal(keys[0].title, 'C3 (Y)');
  assert.equal(keys[1].title, '', 'an unchanged key keeps its title');
  K.applyLayout(box, null);
  K.applyLayout(null, new Map());
  assert.equal(K.layoutLabel({ get() { throw new Error('x'); } }, 'KeyZ'), '', 'a throwing map is ignored');
  assert.equal(K.layoutLabel(new Map([['KeyZ', 'ABC']]), 'KeyZ'), '', 'a long value is no key label');
  assert.match(source, /getLayoutMap/, 'the panel asks for the layout map');
  console.log('    p5Fixes ok');
}

async function p5Panel() {
  const d = await p5Deps();
  await p5PlayBuffer(d);
  await p5Live(d);
  await p5Wav(d);
  await p5HostWarm(d);
  await p5Keys(d);
  await p5Voice(d);
  await p5Strip(d);
  await p5PanelModule(d);
  await p5PanelDom(d);
  await p5Wiring(d);
  await p5Bundle(d);
  await p5I18n(d);
  await p5Songs(d);
  await p5Progress(d);
  await p5Fixes(d);
  console.log('  p5Panel ok');
}

// ---- p6Acceptance: plan 6 (strings, presets, i18n audit) ----
import p6assert from 'node:assert/strict';
import p6fs from 'node:fs';
import p6path from 'node:path';
import { fileURLToPath as p6FileURLToPath } from 'node:url';

const P6_ROOT = p6path.resolve(p6path.dirname(p6FileURLToPath(import.meta.url)), '..');
const P6_LANGS = ['cs', 'da', 'de', 'el', 'en', 'es', 'fr', 'hi', 'it', 'ja', 'nl', 'no', 'pl', 'pt', 'sv', 'zh'];
const P6_KEYS = ['rs_preset_countdown', 'rs_preset_alphabet', 'rs_preset_weather', 'rs_preset_computer_de',
  'rs_preset_robot_de', 'rs_preset_numbers', 'rs_preset_goodbye'];

function p6Text(rel) { return p6fs.readFileSync(p6path.join(P6_ROOT, rel), 'utf8').replace(/\r\n/g, '\n'); }

// The seven plan 6 strings exist and are not empty in all 16 languages.
function p6Keys() {
  const en = JSON.parse(p6Text('ui/lang/desktop/en.json'));
  for (const lang of P6_LANGS) {
    const t = JSON.parse(p6Text('ui/lang/desktop/' + lang + '.json'));
    for (const k of P6_KEYS) {
      const v = t['synthStudio.' + k];
      p6assert.ok(typeof v === 'string' && v.trim() !== '', lang + ' has synthStudio.' + k);
    }
  }
  p6assert.equal(en['synthStudio.rs_preset_computer_de'], 'Ich bin ein Computer');
  // E3: the German tab is called Speech, so the clip button names it.
  const de = JSON.parse(p6Text('ui/lang/desktop/de.json'));
  p6assert.equal(de['synthStudio.rs_clip_open'], 'Im Speech-Tab öffnen');
}

// The eight text presets: ids in order, each with a language and a text that parses without a unit error into at
// least four syllables; the German ones go through the German rules. The list lives in the voice part (E1); the
// panel re-exports it, in Node (require) and in the page (the bundle runs the voice part first).
async function p6Presets(d) {
  const ids = ['greeting', 'countdown', 'alphabet', 'weather', 'computer-de', 'robot-de', 'numbers', 'goodbye'];
  const V = d.umd('ui/js/desktop/apps/synth-studio-speech-voice.js');
  const P = d.umd('ui/js/desktop/apps/synth-studio-speech.js');
  p6assert.deepEqual(V.PRESETS.map((p) => p.id), ids, 'preset ids and order');
  p6assert.deepEqual(P.PRESETS, V.PRESETS, 'the panel re-exports the voice part list (Node)');
  const sb = { console };
  sb.window = sb;
  d.vm.createContext(sb);
  for (const rel of ['ui/js/desktop/apps/synth-studio-speech-voice.js', 'ui/js/desktop/apps/synth-studio-speech.js']) {
    d.vm.runInContext(d.read(rel), sb, { filename: rel });
  }
  p6assert.equal(sb.SynthStudioSpeech.PRESETS, sb.SynthStudioSpeechVoice.PRESETS, 'the panel re-exports the voice part list (page)');
  const Text = p3Global('SynthStudioSpeechText', 'ui/js/desktop/apps/synth-studio-speech-text.js');
  const dict = await p2Dict(), german = p2De();
  for (const p of V.PRESETS) {
    p6assert.ok(p.lang === 'en' || p.lang === 'de', p.id + ' has a language');
    p6assert.ok(typeof p.text === 'string' && p.text.trim() !== '' && p.text.length <= 2000, p.id + ' has a text');
    const parsed = Text.parse(p.text, p.lang, { dict, german });
    p6assert.deepEqual(parsed.units.filter((u) => u.error).map((u) => u.text), [], p.id + ' parses without errors');
    p6assert.ok(parsed.syllables.length >= 4, p.id + ' gives syllables (' + parsed.syllables.length + ')');
    if (p.id === 'alphabet') p6assert.equal(parsed.syllables[0].nucleus + parsed.syllables[0].stress, 'EY1', 'the alphabet starts with the letter name A');
    if (p.lang === 'de') p6assert.ok(parsed.units.some((u) => u.source === 'de'), p.id + ' uses the German rules');
  }
}

// Values that may equal the English text (the German preset title; the chip names have one word each, which the audit skips).
const P6_SAME_OK = new Set(['rs_preset_computer_de']);

// i18n audit: every rs_* key the speech UI code and synth-studio.js use exists in all 16 languages, keeps its
// placeholders and is translated; no synthStudio string still names Alt+1-8 (the tab bar has nine modes).
async function p6I18nAudit() {
  const apps = 'ui/js/desktop/apps/';
  const files = ['synth-studio.js', 'synth-studio-clips.js', 'synth-studio-editor.js',
    ...p6fs.readdirSync(p6path.join(P6_ROOT, apps)).filter((f) => /^synth-studio-speech(-[a-z0-9]+)?\.js$/.test(f))].map((f) => apps + f);
  const Abi = p3Global('SynthStudioSpeechAbi', apps + 'synth-studio-speech-abi.js');
  const Chips = p3Global('SynthStudioSpeechChips', apps + 'synth-studio-speech-chips.js');
  const notKeys = new Set(Abi.EXPORT_NAMES);
  p6assert.equal(notKeys.size, 12, 'the 12 rs_* wasm export names are excluded');
  const used = new Set();
  for (const f of files) {
    for (const m of p6Text(f).matchAll(/['"`](rs_[a-z0-9_]*[a-z0-9])['"`]/g)) if (!notKeys.has(m[1])) used.add(m[1]);
  }
  for (const chip of Chips.IDS) used.add('rs_chip_' + chip);
  const presets = p3Global('SynthStudioSpeechVoice', apps + 'synth-studio-speech-voice.js').PRESETS;
  for (const p of presets) used.add('rs_preset_' + p.id.replace(/-/g, '_'));
  for (const k of P6_KEYS) p6assert.ok(used.has(k), 'the code uses ' + k);
  const tables = Object.fromEntries(P6_LANGS.map((l) => [l, JSON.parse(p6Text('ui/lang/desktop/' + l + '.json'))]));
  const en = tables.en;
  const words = (s) => (s.match(/[A-Za-z]{3,}/g) || []).length;
  const problems = [];
  for (const k of [...used].sort()) {
    const name = 'synthStudio.' + k;
    if (typeof en[name] !== 'string' || !en[name].trim()) { problems.push('en misses ' + name); continue; }
    const ph = en[name].match(/\{[a-z]+\}/g) || [];
    for (const l of P6_LANGS) {
      const v = tables[l][name];
      if (typeof v !== 'string' || !v.trim()) { problems.push(l + ' misses ' + name); continue; }
      for (const p of ph) if (!v.includes(p)) problems.push(l + ' ' + name + ' lost ' + p);
      if (l !== 'en' && v === en[name] && words(en[name]) >= 2 && !P6_SAME_OK.has(k)) problems.push(l + ' copies the English text of ' + name);
    }
  }
  const alt8 = new RegExp('Alt\\s*\\+\\s*1\\s*[' + String.fromCodePoint(0x2013) + '-]\\s*8(?![0-9])');
  for (const l of P6_LANGS) {
    for (const [k, v] of Object.entries(tables[l])) {
      if (k.startsWith('synthStudio.') && typeof v === 'string' && alt8.test(v)) problems.push(l + ' ' + k + ' still names Alt+1-8');
    }
  }
  p6assert.deepEqual(problems, [], 'Retro Speech i18n audit (' + used.size + ' keys)');
  console.log('p6 i18n audit: ' + used.size + ' rs_* keys in 16 languages');
}

async function p6Acceptance() {
  const d = await p5Deps();
  p6Keys();
  await p6Presets(d);
  await p6I18nAudit();
}

async function main() {
    if (process.argv.includes('--pin-goldens')) { await p1PinGoldens(); return; }
    if (process.argv.includes('--fixes-only')) { await p3FixesCheck(); return; }
    await p1Engine();
    await p2Text();
    await p3Score();
    await p4Arrange();
    await p5Panel();
    await p6Acceptance();
    console.log('synth-studio-speech: all checks passed');
}

main().catch((err) => { console.error(err && err.stack ? err.stack : err); process.exit(1); });
