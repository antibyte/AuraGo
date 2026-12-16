// SPDX-License-Identifier: MIT
// build-speech-ti99.mjs - validates the own TI-99 allophone table, renders the audition set, checks the golden frames (plan 3).
// Usage: node scripts/build-speech-ti99.mjs [--audition | --check | --pin]
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const AUDITION_DIR = path.join(os.tmpdir(), 'aurago-ti99-audition');
const PHONES_FILE = 'ui/js/vendor/speech/ti99-phones.json';
const GOLDEN_FILE = 'ui/js/vendor/speech/ti99-golden.json';
export const GOLDEN = { phrase: 'hello world', spec: 'HH AH0 | L OW1 / W ER1 L D', hz: 100 };
export const AUDITION = [
    ['hello', 'HH AH0 | L OW1'], ['world', 'W ER1 L D'], ['speech', 'S P IY1 CH'],
    ['computer', 'K AH0 M | P Y UW1 | T ER0'], ['seven', 'S EH1 | V AH0 N'], ['texas', 'T EH1 K | S AH0 S'],
    ['instruments', 'IH1 N | S T R AH0 | M AH0 N T S'], ['yes', 'Y EH1 S'], ['goodbye', 'G UH0 D | B AY1'], ['number', 'N AH1 M | B ER0'],
];

function loadUmd(rel) {
    const src = readFileSync(path.join(ROOT, rel), 'utf8');
    const mod = { exports: {} };
    new Function('module', 'exports', src)(mod, mod.exports);
    return mod.exports;
}

// 'HH AH0 | L OW1 / W ER1 L D': '/' separates words, '|' syllables, the digit marks the nucleus.
export function syllables(spec) {
    const out = [];
    spec.split('/').forEach((word) => {
        const parts = word.split('|').map((p) => p.trim().split(/\s+/));
        parts.forEach((ph, i) => {
            const v = ph.findIndex((x) => /[0-2]$/.test(x));
            if (v < 0) throw new Error('no nucleus in ' + ph.join(' '));
            out.push({ unit: 0, onset: ph.slice(0, v), nucleus: ph[v].slice(0, -1), coda: ph.slice(v + 1), stress: Number(ph[v].slice(-1)),
                melisma: false, wordStart: i === 0, wordEnd: i === parts.length - 1, mark: null });
        });
    });
    return out;
}

export async function load() {
    const Abi = loadUmd('ui/js/desktop/apps/synth-studio-speech-abi.js');
    const Ti99 = loadUmd('ui/js/desktop/apps/synth-studio-speech-ti99.js');
    const engine = await Abi.instantiate(readFileSync(path.join(ROOT, 'ui/js/vendor/speech/speech.wasm')));
    const tables = engine.tables();
    const json = Ti99.validate(JSON.parse(readFileSync(path.join(ROOT, PHONES_FILE), 'utf8')));
    const model = Ti99.prepare(json, tables);
    return { Abi, Ti99, engine, model };
}

export function segmentsOf(ctx, spec, hz) {
    const segs = [];
    for (const syl of syllables(spec)) {
        const s = ctx.Ti99.syllableSegments(ctx.model, syl);
        for (const g of [...s.onset, ...s.nucleus, ...s.offglide, ...s.coda]) segs.push({ phone: g.phone, ms: g.ms, voiced: g.voiced, hz });
    }
    return segs;
}

export function goldenFrames(ctx) {
    return ctx.Ti99.frames(ctx.model, segmentsOf(ctx, GOLDEN.spec, GOLDEN.hz), { clock: 0 });
}

export async function check() {
    const ctx = await load();
    const golden = JSON.parse(readFileSync(path.join(ROOT, GOLDEN_FILE), 'utf8'));
    const frames = goldenFrames(ctx);
    if (golden.schema !== 1 || golden.phrase !== GOLDEN.phrase || golden.lang !== 'en') return { ok: false, message: 'golden header differs' };
    if (golden.frames.length !== frames.length) return { ok: false, message: 'frame count ' + frames.length + ' != golden ' + golden.frames.length };
    for (let i = 0; i < frames.length; i++) {
        if (JSON.stringify(frames[i]) !== JSON.stringify(golden.frames[i])) return { ok: false, message: 'frame ' + i + ' differs: ' + JSON.stringify(frames[i]) + ' != ' + JSON.stringify(golden.frames[i]) };
    }
    return { ok: true, message: 'build-speech-ti99: check ok (' + frames.length + ' frames)' };
}

function wav16(samples, rate) {
    const buf = Buffer.alloc(44 + samples.length * 2);
    buf.write('RIFF', 0, 'ascii'); buf.writeUInt32LE(36 + samples.length * 2, 4); buf.write('WAVE', 8, 'ascii');
    buf.write('fmt ', 12, 'ascii'); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
    buf.writeUInt32LE(rate, 24); buf.writeUInt32LE(rate * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
    buf.write('data', 36, 'ascii'); buf.writeUInt32LE(samples.length * 2, 40);
    for (let i = 0; i < samples.length; i++) buf.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(samples[i] * 32767))), 44 + 2 * i);
    return buf;
}

export function renderWord(ctx, spec) {
    const EV = ctx.Abi.EV;
    const frames = ctx.Ti99.frames(ctx.model, segmentsOf(ctx, spec, 110), { clock: 0 });
    const P = 1102.5, n = frames.length, end = n * P;
    const events = [{ time: 0, kind: EV.GAIN, value: 1 }, { time: 0, kind: EV.F0, value: 120 }];
    frames.forEach((f, k) => events.push({ time: Math.round(k * P), kind: EV.FRAME, p: f.concat([0]) }));
    for (let k = 1; k * 220.5 < end; k++) events.push({ time: Math.round(k * 220.5), kind: EV.F0, value: 120 - 30 * (k * 220.5) / end });
    events.push({ time: Math.round(end), kind: EV.STOP });
    events.sort((a, b) => a.time - b.time);
    const h = ctx.engine.create('ti99');
    try {
        ctx.engine.play(h, events);
        return ctx.engine.render(h, Math.round(end + P + 0.4 * 44100));
    } finally {
        ctx.engine.destroy(h);
    }
}

async function main() {
    const args = process.argv.slice(2);
    if (args.includes('--check')) {
        const res = await check();
        console.log(res.message);
        process.exit(res.ok ? 0 : 1);
    }
    const ctx = await load();
    if (args.includes('--pin')) {
        const frames = goldenFrames(ctx);
        const body = '{\n  "schema": 1,\n  "phrase": ' + JSON.stringify(GOLDEN.phrase) + ',\n  "lang": "en",\n  "frames": [\n    '
            + frames.map((f) => JSON.stringify(f)).join(',\n    ') + '\n  ]\n}\n';
        writeFileSync(path.join(ROOT, GOLDEN_FILE), body);
        console.log('build-speech-ti99: pinned ' + frames.length + ' frames');
        return;
    }
    if (args.includes('--audition')) {
        mkdirSync(AUDITION_DIR, { recursive: true });
        for (const [word, spec] of AUDITION) {
            const pcm = renderWord(ctx, spec);
            let peak = 0;
            for (const x of pcm) peak = Math.max(peak, Math.abs(x));
            const g = peak > 0 ? 0.7 / peak : 1;
            const file = AUDITION_DIR + '/' + word + '.wav';
            writeFileSync(file, wav16(pcm.map((x) => x * g), 44100));
            console.log(word + ': ' + (pcm.length / 44100).toFixed(2) + ' s, raw peak ' + peak.toFixed(4) + ' -> ' + file);
        }
        console.log('build-speech-ti99: audition ok (10 words) in ' + AUDITION_DIR);
        return;
    }
    console.log('build-speech-ti99: ' + Object.keys(ctx.model.phones).length + ' entries valid, model ok');
}

if (import.meta.url === pathToFileURL(process.argv[1] || '').href) {
    main().catch((err) => { console.error(err && err.stack || err); process.exit(1); });
}
