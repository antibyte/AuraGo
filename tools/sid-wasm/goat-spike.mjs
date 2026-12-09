#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// SID Studio plan 1 Task 1: GoatTracker go/no-go spike. Loads a hand-built GTS5 song into goat.wasm and renders 5 s,
// exports it with goatexport.wasm, and plays the export with sidplay.wasm.
//   --dir <folder>  folder with the three .wasm files (default ui/js/vendor/sid)
//   --record        write the verdict into tools/sid-wasm/README.md
//   --measure       also measure sizes and render times into the README (with --record)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const README = path.join(ROOT, 'tools', 'sid-wasm', 'README.md');
const ABI_FILE = path.join(ROOT, 'ui', 'js', 'desktop', 'apps', 'synth-studio-sid-abi.js');
const BUILD = path.join(ROOT, 'scripts', 'build-sid-vendor.mjs');
const RATE = 48000;

const args = process.argv.slice(2);
const opt = { dir: path.join(ROOT, 'ui', 'js', 'vendor', 'sid'), record: false, measure: false };
for (let i = 0; i < args.length; i++) {
    if (args[i] === '--dir') opt.dir = path.resolve(args[++i]);
    else if (args[i] === '--record') opt.record = true;
    else if (args[i] === '--measure') opt.measure = true;
    else throw new Error('unknown argument: ' + args[i]);
}

function loadUmd(file) {
    const mod = { exports: {} };
    new Function('module', 'exports', fs.readFileSync(file, 'utf8'))(mod, mod.exports);
    return mod.exports;
}

export function gts5(o) {
    const restart = o && typeof o.restart === 'number' ? o.restart : 0;
    const out = [];
    const str = (s) => { for (let i = 0; i < 32; i++) out.push(i < s.length ? s.charCodeAt(i) : 0); };
    out.push(71, 84, 83, 53);
    str('Spike Song'); str('AuraGo'); str('2026 Test');
    out.push(1);
    for (let c = 0; c < 3; c++) out.push(2, c, 0xff, c === 1 ? restart : 0);
    out.push(1, 0x00, 0xf0, 1, 0, 0, 0, 0, 0x02, 0x09);
    for (let i = 0; i < 16; i++) out.push(i < 3 ? 'Saw'.charCodeAt(i) : 0);
    out.push(2, 0x21, 0xff, 0x00, 0x00, 0, 0, 0);
    out.push(3);
    for (const note of [0x90, 0x94, 0x97]) {
        out.push(17);
        for (let r = 0; r < 16; r++) out.push(...(r % 4 === 0 ? [note, 1, 0, 0] : [0xbd, 0, 0, 0]));
        out.push(0xff, 0, 0, 0);
    }
    return Uint8Array.from(out);
}

function rms(buf) { let s = 0; for (let i = 0; i < buf.length; i++) s += buf[i] * buf[i]; return Math.sqrt(s / Math.max(1, buf.length)); }

function renderSeconds(eng, h, seconds) {
    const total = Math.round(seconds * RATE), out = new Float32Array(total * 2);
    for (let done = 0; done < total;) {
        const n = Math.min(4096, total - done);
        out.set(eng.render(h, n).out, done * 2);
        done += n;
    }
    return out;
}

function sjljLine() {
    const m = /const GOAT_SJLJ = (true|false);/.exec(fs.readFileSync(BUILD, 'utf8'));
    return 'exit trap: ' + (m && m[1] === 'true' ? 'setjmp/longjmp (GOAT_SJLJ=true)' : 'proc_exit to SdError(EXIT) (GOAT_SJLJ=false)');
}

function replaceSection(text, heading, body) {
    const t = text.replace(/\r\n/g, '\n');
    const start = t.indexOf(heading + '\n');
    if (start < 0) throw new Error('README lacks ' + heading);
    const next = t.indexOf('\n## ', start + heading.length);
    return t.slice(0, start) + heading + '\n\n' + body.trimEnd() + '\n' + (next < 0 ? '' : t.slice(next));
}

function measure(Abi, files, song) {
    const rows = [];
    const time = (fn) => { const t0 = process.hrtime.bigint(); fn(); return Number(process.hrtime.bigint() - t0) / 1e6; };
    const goat = Abi.instantiateSync(files.goat), gh = goat.create(RATE);
    goat.loadSong(gh, song); goat.playSong(gh, 0, -1, 0);
    const gms = time(() => renderSeconds(goat, gh, 1));
    const gx = Abi.instantiateSync(files.goatexport), xh = gx.create(RATE);
    gx.loadSong(xh, song);
    let sid = null;
    const xms = time(() => { sid = gx.exportSong(xh, 'sid'); });
    const sp = Abi.instantiateSync(files.sidplay), sh = sp.create(RATE);
    sp.load(sh, sid, { name: 'spike.sid' }); sp.setPlaying(sh, true);
    const sms = time(() => renderSeconds(sp, sh, 1));
    rows.push('| sidplay.wasm | ' + files.sidplay.length + ' | render 1 s at 48 kHz: ' + sms.toFixed(1) + ' ms |');
    rows.push('| goat.wasm | ' + files.goat.length + ' | render 1 s at 48 kHz: ' + gms.toFixed(1) + ' ms |');
    rows.push('| goatexport.wasm | ' + files.goatexport.length + ' | export of the spike song: ' + xms.toFixed(1) + ' ms |');
    const slow = Math.max(sms, gms) > 500;
    return ['Measured ' + new Date().toISOString().slice(0, 10) + ' with Node ' + process.version + '.', '',
        '| Engine | Bytes | Time |', '|---|---|---|', ...rows, '',
        'Sampling method: RESAMPLE_INTERPOLATE (reSIDfp RESAMPLE) in both engines' + (slow ? '; a render took more than 500 ms per second of audio: report to the controller (plan 0 allows INTERPOLATE).' : '.')].join('\n');
}

function main() {
    const names = ['sidplay.wasm', 'goat.wasm', 'goatexport.wasm'];
    const missing = [ABI_FILE, ...names.map((n) => path.join(opt.dir, n))].filter((f) => !fs.existsSync(f));
    if (missing.length) { console.log('goat spike: NOT READY, missing ' + missing.join(', ')); process.exit(1); }
    const Abi = loadUmd(ABI_FILE);
    const files = { sidplay: fs.readFileSync(path.join(opt.dir, names[0])), goat: fs.readFileSync(path.join(opt.dir, names[1])), goatexport: fs.readFileSync(path.join(opt.dir, names[2])) };
    const song = gts5();
    const lines = [];
    let go = true;
    const step = (label, fn) => {
        try { const msg = fn(); lines.push('ok   ' + label + (msg ? ': ' + msg : '')); }
        catch (err) { go = false; lines.push('FAIL ' + label + ': ' + (err && err.message ? err.message : err)); }
    };
    let sid = null;
    step('goat.wasm renders the GTS5 song (5 s)', () => {
        const eng = Abi.instantiateSync(files.goat), h = eng.create(RATE);
        eng.loadSong(h, song); eng.playSong(h, 0, -1, 0);
        const r = rms(renderSeconds(eng, h, 5));
        if (!(r > 0.005)) throw new Error('silent, rms ' + r.toFixed(5));
        return 'rms ' + r.toFixed(4);
    });
    step('goatexport.wasm exports a .sid', () => {
        const eng = Abi.instantiateSync(files.goatexport), h = eng.create(RATE);
        eng.loadSong(h, song);
        sid = eng.exportSong(h, 'sid');
        if (!Abi.isSidBytes(sid)) throw new Error('no PSID header');
        return sid.length + ' bytes';
    });
    step('sidplay.wasm plays the export (5 s)', () => {
        if (!sid) throw new Error('no export');
        const eng = Abi.instantiateSync(files.sidplay), h = eng.create(RATE);
        eng.load(h, sid, { name: 'spike.sid' }); eng.setPlaying(h, true);
        const r = rms(renderSeconds(eng, h, 5));
        if (!(r > 0.005)) throw new Error('silent, rms ' + r.toFixed(5));
        return 'rms ' + r.toFixed(4);
    });
    lines.push(sjljLine());
    const verdict = go ? 'GO' : 'NO-GO';
    console.log('goat spike: ' + verdict);
    for (const l of lines) console.log('  ' + l);
    if (opt.record) {
        let text = fs.readFileSync(README, 'utf8');
        text = replaceSection(text, '## GoatTracker spike (plan 1)', 'Verdict: ' + verdict + ' (' + new Date().toISOString().slice(0, 10) + ')\n\n' + lines.map((l) => '- ' + l).join('\n'));
        if (opt.measure && go) text = replaceSection(text, '## Measurements (plan 1)', measure(Abi, files, song));
        fs.writeFileSync(README, text);
        console.log('recorded in tools/sid-wasm/README.md');
    }
    process.exit(go ? 0 : 1);
}

main();
