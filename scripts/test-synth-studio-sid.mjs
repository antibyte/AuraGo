#!/usr/bin/env node
// SPDX-License-Identifier: MIT
// Synth Studio SID Node tests (plan 0 section 4): one async section per plan, each called from main().
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const VENDOR = path.join(ROOT, 'ui', 'js', 'vendor', 'sid');
const RATE = 48000;
const lf = (s) => s.replace(/\r\n/g, '\n');
const readText = (rel) => lf(fs.readFileSync(path.isAbsolute(rel) ? rel : path.join(ROOT, rel), 'utf8'));
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex');

function loadUmd(file) {
    const mod = { exports: {} };
    new Function('module', 'exports', fs.readFileSync(path.isAbsolute(file) ? file : path.join(ROOT, file), 'utf8'))(mod, mod.exports);
    return mod.exports;
}

function rms(buf, from) {
    let s = 0, n = 0;
    for (let i = from || 0; i < buf.length; i++) { s += buf[i] * buf[i]; n++; }
    return Math.sqrt(s / Math.max(1, n));
}

function render(eng, h, seconds) {
    const total = Math.round(seconds * RATE), out = new Float32Array(total * 2);
    for (let done = 0; done < total;) {
        const n = Math.min(4096, total - done);
        out.set(eng.render(h, n).out, done * 2);
        done += n;
    }
    return out;
}

// Hand-built GTS5 song (same as tools/sid-wasm/goat-spike.mjs): one subtune, voice c plays pattern c,
// instrument 1 is a saw, patterns have 16 rows. Pattern 0 data starts at byte 149; voice 0's length byte is at 101.
function gts5(o) {
    const restart = o && typeof o.restart === 'number' ? o.restart : 0;
    const out = [];
    const str = (s) => { for (let i = 0; i < 32; i++) out.push(i < s.length ? s.charCodeAt(i) : 0); };
    out.push(71, 84, 83, 53);
    str('Spike Song'); str('AuraGo'); str('2026 Test');
    out.push(1);
    for (let c = 0; c < 3; c++) {
        if (c === 0 && o && o.order0) out.push(o.order0.length - 1, ...o.order0);   // raw: n, then n+1 bytes
        else out.push(2, c, 0xff, c === 1 ? restart : 0);
    }
    out.push(1, 0x00, 0xf0, 1, 0, 0, 0, 0, 0x02, 0x09);
    for (let i = 0; i < 16; i++) out.push(i < 3 ? 'Saw'.charCodeAt(i) : 0);
    out.push(2, 0x21, 0xff, 0x00, 0x00, 0, 0, 0);
    out.push(3);
    for (const note of [0x90, 0x94, 0x97]) {
        out.push(17);
        for (let r = 0; r < 16; r++) out.push(...(note === 0x90 && r === 1 && o && o.row ? o.row : r % 4 === 0 ? [note, 1, 0, 0] : [0xbd, 0, 0, 0]));
        out.push(0xff, 0, 0, 0);
    }
    return Uint8Array.from(out);
}

const throwsCode = (fn, code, label) => assert.throws(fn, (e) => e && e.code === code, label + ' should throw code ' + code);

// ---- plan 1: engines --------------------------------------------------------------------------

async function p1Abi(Abi) {
    assert.equal(Abi.ABI_VERSION, 1);
    assert.equal(Abi.ERR.EXPORT, -7);
    assert.equal(Abi.ERR.ABI, -103);
    assert.equal(Abi.INFO.EFF_MODEL, 18);
    assert.equal(Abi.STR.VERSION, 9);
    assert.ok(Abi.isSidBytes(Uint8Array.from([80, 83, 73, 68])) && Abi.isSidBytes(Uint8Array.from([82, 83, 73, 68])));
    assert.ok(!Abi.isSidBytes(Uint8Array.from([71, 84, 83, 53])));
    assert.ok(Abi.isGoatSong(Uint8Array.from([71, 84, 83, 53])) && Abi.isGoatSong(Uint8Array.from([71, 84, 83, 33])));
    assert.ok(!Abi.isGoatSong(Uint8Array.from([71, 84, 83, 54])));
    const ctl = Abi.goatCtl({ model: 2, fineVibrato: false });
    assert.deepEqual(ctl.map((x) => x[0]), [1, 2, 4, 5, 6, 9, 10, 11, 12, 13]);
    assert.equal(ctl[0][1], 2);
    assert.equal(ctl[7][1], 0);
    assert.equal(ctl[6][1], 0x0f00);
    const mem = new WebAssembly.Memory({ initial: 1 });
    const logs = [];
    const imp = Abi.wasiImports(() => mem, { log: (s) => logs.push(s) });
    const dv = new DataView(mem.buffer);
    new Uint8Array(mem.buffer).set([104, 105], 100);
    dv.setUint32(200, 100, true); dv.setUint32(204, 2, true);
    assert.equal(imp.wasi_snapshot_preview1.fd_write(1, 200, 1, 300), 0);
    assert.equal(dv.getUint32(300, true), 2);
    assert.deepEqual(logs, ['hi']);
    assert.equal(imp.wasi_snapshot_preview1.fd_read(0, 0, 0, 304), 0);
    assert.equal(dv.getUint32(304, true), 0);
    imp.wasi_snapshot_preview1.clock_time_get(0, 0n, 320);
    assert.equal(dv.getBigUint64(320, true), 946684800000n * 1000000n);
    const a = Abi.wasiImports(() => mem, {}), b = Abi.wasiImports(() => mem, {});
    a.wasi_snapshot_preview1.random_get(400, 8);
    const first = new Uint8Array(mem.buffer, 400, 8).slice();
    b.wasi_snapshot_preview1.random_get(400, 8);
    assert.deepEqual(new Uint8Array(mem.buffer, 400, 8).slice(), first);
    throwsCode(() => imp.wasi_snapshot_preview1.proc_exit(1), Abi.ERR.EXIT, 'proc_exit');
    throwsCode(() => imp.env._abort_js(), Abi.ERR.INTERNAL, '_abort_js');
}

async function p1Check() {
    const res = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'build-sid-vendor.mjs'), '--check'], { encoding: 'utf8', windowsHide: true });
    assert.equal(res.status, 0, 'vendor --check failed: ' + res.stderr + res.stdout);
    assert.match(res.stdout, /sid vendor check ok: \d+ files, engines sidplay, goat, goatexport/);
    const m = JSON.parse(fs.readFileSync(path.join(VENDOR, 'manifest.json'), 'utf8'));
    assert.equal(m.toolchain.emsdk, '7.0.1');
    assert.ok(!m.engines.goat.exports.includes('sd_gt_export'), 'L1: goat.wasm exports sd_gt_export');
    assert.ok(!m.engines.sidplay.exports.includes('sd_gt_export'), 'L1: sidplay.wasm exports sd_gt_export');
    assert.ok(m.engines.goatexport.exports.includes('sd_gt_export') && !m.engines.goatexport.exports.includes('sd_render'));
}

// Findings 1-3: songs the player cannot traverse safely are rejected before GoatTracker sees them.
async function p1Malformed(Abi) {
    const bad = {
        'instrument byte 0x40': gts5({ row: [0x90, 0x40, 0, 0] }),
        'order list [E0 E0 00 FF 00]': gts5({ order0: [0xe0, 0xe0, 0x00, 0xff, 0x00] }),
        'order list without 0xFF': gts5({ order0: [0x00, 0x01, 0x00, 0x00] }),
        'note byte 0x10': gts5({ row: [0x10, 1, 3, 4] }),
    };
    const good = {
        'transpose, repeat, pattern': gts5({ order0: [0xe2, 0xd3, 0x00, 0x01, 0xff, 0x01] }),
        'cell row with FX': gts5({ row: [0xbe, 63, 15, 255] }),
    };
    for (const name of ['goat', 'goatexport']) {
        const bytes = fs.readFileSync(path.join(VENDOR, name + '.wasm'));
        for (const [label, song] of Object.entries(bad)) {
            const eng = Abi.instantiateSync(bytes), h = eng.create(RATE);
            throwsCode(() => eng.loadSong(h, song), Abi.ERR.FORMAT, name + ' ' + label);
            eng.destroy(h);
        }
        for (const [label, song] of Object.entries(good)) {
            const eng = Abi.instantiateSync(bytes), h = eng.create(RATE);
            eng.loadSong(h, song);
            eng.destroy(h);
        }
    }
    const bytes = fs.readFileSync(path.join(VENDOR, 'goat.wasm'));
    const eng = Abi.instantiateSync(bytes), h = eng.create(RATE);
    assert.equal(eng.info(h, Abi.INFO.SUBTUNES), null, 'info() with no song loaded');
    eng.loadSong(h, gts5());
    throwsCode(() => eng.setOrder(h, 0, 0, Uint8Array.from([0xe0, 0xe0, 0x00]), 0), Abi.ERR.RANGE, 'setOrder with E0 E0');
    throwsCode(() => eng.setOrder(h, 0, 0, Uint8Array.from([0xd0]), 0), Abi.ERR.RANGE, 'setOrder with a bare REPEAT');
    throwsCode(() => eng.setOrder(h, 0, 0, Uint8Array.from([0, 1]), 2), Abi.ERR.RANGE, 'setOrder restart >= len');
    throwsCode(() => eng.setOrder(h, 0, 0, Uint8Array.from([208]), 0), Abi.ERR.RANGE, 'setOrder pattern 208');
    eng.setOrder(h, 0, 0, Uint8Array.from([0xe2, 0xd3, 0x00, 0x01]), 1);
    throwsCode(() => eng.setCell(h, 0, 1, 0x10, 1, 3, 4), Abi.ERR.RANGE, 'setCell note 0x10');
    throwsCode(() => eng.setCell(h, 0, 1, 0x90, 64, 0, 0), Abi.ERR.RANGE, 'setCell instrument 64');
    throwsCode(() => eng.setCell(h, 0, 1, 0xc0, 1, 0, 0), Abi.ERR.RANGE, 'setCell note 0xC0');
    // the async path of the ABI wrapper
    const async = await Abi.instantiate(bytes);
    const ah = async.create(RATE);
    assert.equal(async.id, 2);
    assert.equal(async.info(ah, Abi.INFO.SUBTUNES), null);
}

async function p1Goat(Abi) {
    const bytes = fs.readFileSync(path.join(VENDOR, 'goat.wasm'));
    const song = gts5();
    let eng = Abi.instantiateSync(bytes);
    let h = eng.create(RATE);
    assert.equal(eng.id, 2);
    throwsCode(() => eng.create(RATE), Abi.ERR.ARG, 'second goat handle');
    eng.loadSong(h, song);
    assert.deepEqual(Array.from(eng.saveSong(h)), Array.from(song), 'GTS5 save round-trip');
    eng.setCell(h, 0, 1, 0x95, 1, 0, 0);
    let saved = eng.saveSong(h);
    assert.equal(saved[153], 0x95);
    assert.equal(saved[154], 1);
    eng.setOrder(h, 0, 0, Uint8Array.from([0, 1]), 0);
    saved = eng.saveSong(h);
    assert.equal(saved.length, song.length + 1);
    assert.equal(saved[101], 3);
    eng.loadSong(h, song);
    assert.equal(eng.string(h, Abi.STR.TITLE), 'Spike Song');
    assert.equal(eng.string(h, Abi.STR.AUTHOR), 'AuraGo');
    assert.equal(eng.string(h, Abi.STR.RELEASED), '2026 Test');
    assert.equal(eng.string(h, Abi.STR.FORMAT), 'GTS5');
    assert.equal(eng.string(0, Abi.STR.EXTENSIONS), 'sng');
    assert.equal(eng.string(0, Abi.STR.VERSION), 'GoatTracker 2.77, libresidfp 1.3.0');
    assert.equal(eng.md5(h), null);
    assert.equal(eng.info(h, Abi.INFO.SUBTUNES), 1);
    assert.equal(eng.info(h, Abi.INFO.SIDS), 1);
    assert.equal(eng.info(h, 99), null);
    assert.equal(eng.getCtl(h, Abi.CTL.MODEL), 1);
    assert.equal(eng.getCtl(h, Abi.CTL.GT_ADPARAM), 0x0f00);
    assert.equal(eng.getCtl(h, Abi.CTL.DIGI_BOOST), null);
    throwsCode(() => eng.setCtl(h, Abi.CTL.DIGI_BOOST, 1), Abi.ERR.UNSUPPORTED, 'goat DIGI_BOOST');
    throwsCode(() => eng.setCtl(h, Abi.CTL.MODEL, 0), Abi.ERR.RANGE, 'goat MODEL 0');
    throwsCode(() => eng.setCell(h, 0, 16, 0x90, 1, 0, 0), Abi.ERR.RANGE, 'row past the pattern');
    throwsCode(() => eng.setInstrument(h, 1, new Uint8Array(24)), Abi.ERR.ARG, 'short instrument');
    throwsCode(() => eng.setOrder(h, 0, 0, Uint8Array.from([0, 0xff]), 0), Abi.ERR.ARG, 'order with 0xFF');
    throwsCode(() => eng.loadSong(h, Uint8Array.from([1, 2, 3, 4, 5])), Abi.ERR.FORMAT, 'garbage song');
    assert.match(eng.string(h, Abi.STR.ERROR), /GoatTracker/);
    throwsCode(() => eng.exportSong(h, 'sid'), Abi.ERR.NO_EXPORT, 'exportSong on goat');
    eng.playSong(h, 0, -1, 0);
    const out = render(eng, h, 1);
    assert.ok(rms(out) > 0.01, 'goat playback is silent');
    const st = eng.state(h);
    assert.equal(st.playing, true);
    assert.deepEqual(st.voices.map((v) => v.pattern), [0, 1, 2]);
    assert.equal(st.tempo, 6);
    eng.setVoiceMute(h, 0, 0, true);
    render(eng, h, 0.05);
    assert.ok(eng.regs(h)[4] & 0x20, 'register view keeps the unmasked saw bit');
    throwsCode(() => eng.setVoiceMute(h, 1, 0, true), Abi.ERR.RANGE, 'goat SID 2');
    eng.setVoiceMute(h, 0, 0, false);
    eng.setCtl(h, Abi.CTL.LENGTH_MS, 100);
    assert.equal(eng.render(h, 4096).frames, 4096);
    assert.equal(eng.render(h, 4096).frames, 704);
    assert.equal(eng.render(h, 4096).frames, 0);
    assert.equal(eng.isEnded(h), true);
    eng.destroy(h);

    eng = Abi.instantiateSync(bytes);
    h = eng.create(RATE);
    eng.loadSong(h, song);
    render(eng, h, 0.5);
    const base = rms(render(eng, h, 0.25));
    eng.jam(h, 0, 0x90, 1);
    const jam = rms(render(eng, h, 0.25));
    assert.ok(jam > 0.01 && jam > base * 10, 'jam while stopped: ' + jam + ' vs ' + base);

    eng = Abi.instantiateSync(bytes);
    h = eng.create(RATE);
    eng.loadSong(h, song);
    throwsCode(() => eng.passMs(h, 5), Abi.ERR.STATE, 'passMs on an empty subtune');
    const ms = eng.passMs(h, 0);
    assert.ok(ms >= 1800 && ms <= 2100, 'passMs ' + ms);

    const digest = () => {
        const e = Abi.instantiateSync(bytes), hh = e.create(RATE);
        e.loadSong(hh, song); e.playSong(hh, 0, -1, 0);
        return sha256(Buffer.from(render(e, hh, 0.5).buffer));
    };
    assert.equal(digest(), digest(), 'goat output is not deterministic');
}

async function p1GoatExport(Abi) {
    const bytes = fs.readFileSync(path.join(VENDOR, 'goatexport.wasm'));
    let eng = Abi.instantiateSync(bytes);
    let h = eng.create(RATE);
    assert.equal(eng.id, 3);
    throwsCode(() => eng.render(h, 128), Abi.ERR.NO_EXPORT, 'render on goatexport');
    throwsCode(() => eng.exportSong(h, 'sid'), Abi.ERR.STATE, 'export without a song');
    assert.equal(eng.string(0, Abi.STR.VERSION), 'GoatTracker 2.77 relocator');
    eng.loadSong(h, gts5());
    assert.equal(eng.info(h, Abi.INFO.SUBTUNES), 1);
    throwsCode(() => eng.setCtl(h, Abi.CTL.LENGTH_MS, 10), Abi.ERR.UNSUPPORTED, 'goatexport LENGTH_MS');
    eng.setCtls(h, Abi.goatCtl({}));
    const sid = eng.exportSong(h, 'sid');
    assert.ok(Abi.isSidBytes(sid));
    assert.equal(Buffer.from(sid.subarray(0x16, 0x16 + 10)).toString('latin1'), 'Spike Song');
    const prg = eng.exportSong(h, 'prg');
    assert.deepEqual([prg[0], prg[1]], [0x00, 0x10]);
    throwsCode(() => eng.exportSong(h, 'bin'), Abi.ERR.RANGE, 'format bin');
    throwsCode(() => eng.exportSong(h, 'sid', { playerAddr: 0x1001 }), Abi.ERR.RANGE, 'unaligned player address');
    throwsCode(() => eng.exportSong(h, 'sid', { zeroPage: 1 }), Abi.ERR.RANGE, 'zero page 1');
    throwsCode(() => eng.exportSong(h, 'sid', { options: 1 }), Abi.ERR.RANGE, 'option bit 0');

    // a restart position past the list is now rejected at load; the relocator exit trap is reached through the player address
    eng = Abi.instantiateSync(bytes);
    h = eng.create(RATE);
    throwsCode(() => eng.loadSong(h, gts5({ restart: 1 })), Abi.ERR.FORMAT, 'illegal restart position');
    assert.match(eng.string(h, Abi.STR.ERROR), /order list/);
    eng.loadSong(h, gts5());
    throwsCode(() => eng.exportSong(h, 'sid', { playerAddr: 0xff00 }), Abi.ERR.EXPORT, 'relocator exit trap');
    throwsCode(() => eng.exportSong(h, 'sid'), Abi.ERR.STATE, 'export after an exit trap');
    throwsCode(() => eng.loadSong(h, gts5()), Abi.ERR.STATE, 'load after an exit trap');
    eng.destroy(h);
    h = eng.create(RATE);
    eng.loadSong(h, gts5());
    assert.deepEqual(Array.from(eng.exportSong(h, 'sid')), Array.from(sid), 'export on a new handle after a trap');
    return sid;
}

async function p1Sidplay(Abi, sid) {
    const bytes = fs.readFileSync(path.join(VENDOR, 'sidplay.wasm'));
    const eng = Abi.instantiateSync(bytes);
    const h = eng.create(RATE);
    assert.equal(eng.id, 1);
    assert.equal(eng.string(0, Abi.STR.EXTENSIONS), 'sid,psid,rsid,mus,str,prg,p00');
    throwsCode(() => eng.setRoms(h, new Uint8Array(100), null), Abi.ERR.ARG, 'short KERNAL');
    eng.setRoms(h, null, null);
    throwsCode(() => eng.load(h, Uint8Array.from([1, 2, 3, 4, 5, 6, 7, 8]), { name: 'junk.sid' }), Abi.ERR.FORMAT, 'garbage SID');
    assert.ok(eng.string(h, Abi.STR.ERROR).length > 0);
    eng.load(h, sid, { name: 'song.sid' });
    const info = Abi.readInfo(eng, h);
    assert.match(info.format, /PSID/);
    assert.match(info.md5, /^[0-9a-f]{32}$/);
    assert.equal(info.title, 'Spike Song');
    assert.equal(info.subtunes, 1);
    assert.equal(info.sids, 1);
    const paused = eng.render(h, 512);
    assert.equal(paused.frames, 512);
    assert.equal(rms(paused.out), 0);
    eng.setPlaying(h, true);
    const loud = rms(render(eng, h, 1), Math.round(0.75 * RATE) * 2);
    assert.ok(loud > 0.01, 'sidplay playback is silent');
    for (let v = 0; v < 3; v++) eng.setVoiceMute(h, 0, v, true);
    const quiet = rms(render(eng, h, 0.5), Math.round(0.25 * RATE) * 2);
    assert.ok(quiet < loud * 0.25, 'mute: ' + quiet + ' vs ' + loud);
    for (let v = 0; v < 3; v++) eng.setVoiceMute(h, 0, v, false);
    throwsCode(() => eng.setCtl(h, Abi.CTL.GT_MULTIPLIER, 1), Abi.ERR.UNSUPPORTED, 'sidplay GT ctl');
    eng.setCtl(h, Abi.CTL.MODEL, 2);
    assert.equal(eng.info(h, Abi.INFO.EFF_MODEL), 2);
    assert.equal(eng.info(h, Abi.INFO.POSITION_MS), 0);
    eng.setCtl(h, Abi.CTL.LENGTH_MS, 50);
    assert.equal(eng.render(h, 4096).frames, 2400);
    assert.equal(eng.isEnded(h), true);
}

async function p1Readme() {
    assert.match(readText('tools/sid-wasm/README.md'), /## GoatTracker spike \(plan 1\)\n\nVerdict: GO/);
}

async function p1Notices() {
    const notices = readText('licences/THIRD_PARTY_NOTICES.md');
    const head = notices.indexOf('## Synth Studio — SID engines (libsidplayfp, libresidfp, GoatTracker 2)');
    assert.ok(head >= 0, 'NOTICES lacks the SID engines section');
    assert.ok(head < notices.indexOf('## Browser Linux (unkernel)'), 'SID engines section must come before Browser Linux');
    const section = notices.slice(head, notices.indexOf('\n## ', head + 10));
    assert.match(section, /goatexport\.wasm/);
    assert.match(section, /--verify-sources/);
    for (const line of readText('ui/js/vendor/sid/licenses/exomizer-asm-MagnusLind.txt').split('\n').map((l) => l.trim()).filter(Boolean)) {
        assert.ok(section.includes(line), 'NOTICES lacks the Magnus Lind line: ' + line);
    }
}

async function p1Measurements() {
    const readme = readText('tools/sid-wasm/README.md');
    const at = readme.indexOf('## Measurements (plan 1)');
    assert.ok(at >= 0, 'README lacks the measurements section');
    const section = readme.slice(at, (readme.indexOf('\n## ', at + 5) + 1 || readme.length + 1) - 1);
    assert.ok(!/Not measured yet/.test(section), 'measurements not recorded');
    for (const name of ['sidplay.wasm', 'goat.wasm', 'goatexport.wasm']) assert.ok(section.includes('| ' + name + ' |'), 'measurements lack ' + name);
}

async function p1Engines() {
    const Abi = loadUmd('ui/js/desktop/apps/synth-studio-sid-abi.js');
    await p1Abi(Abi);
    await p1Check();
    await p1Malformed(Abi);
    await p1Goat(Abi);
    const sid = await p1GoatExport(Abi);
    await p1Sidplay(Abi, sid);
    await p1Readme();
    await p1Notices();
    await p1Measurements();
    console.log('  p1Engines ok');
}

// ==== p2aRuntime (plan 2a) ====
const P2A_MODEL = 'ui/js/desktop/apps/synth-studio-sid-model.js';
const p2aM = () => loadUmd(P2A_MODEL);
const p2aBytes = (...parts) => {
    const out = [];
    for (const p of parts) {
        if (typeof p === 'number') out.push(p & 255);
        else if (typeof p === 'string') for (let i = 0; i < p.length; i++) out.push(p.charCodeAt(i) & 255);
        else for (const b of p) out.push(b & 255);
    }
    return Uint8Array.from(out);
};
const p2aStr = (s, n) => { const a = new Array(n).fill(0); for (let i = 0; i < Math.min(n, s.length); i++) a[i] = s.charCodeAt(i); return a; };
const p2aRow = (note, instr = 0, cmd = 0, data = 0) => [note, instr, cmd, data];
const p2aRows = (n, fill) => { const out = []; for (let i = 0; i < n; i++) out.push(...(fill ? fill(i) : p2aRow(0xBD))); return out; };
const p2aExpectCode = (fn, code) => assert.throws(fn, (e) => e && e.code === code, 'expected ' + code);

// A GTS5 song at the limits: 31-char name, 128-row pattern, pattern 207, instrument 63, full wave table.
function p2aEdgeSong(M) {
    const s = M.emptySong();
    s.name = 'N'.repeat(31); s.author = 'Author'; s.copyright = '2026 Test';
    s.subtunes[0][0] = { list: Uint8Array.from([0xF3, 0xD2, 3, 0xEE, 207]), restart: 1 };
    s.subtunes[0][1] = { list: Uint8Array.from([1]), restart: 0 };
    s.subtunes[0][2] = { list: Uint8Array.from([2, 4]), restart: 1 };
    s.subtunes[1][0] = { list: Uint8Array.from([5]), restart: 0 };
    s.subtunes[1][1] = { list: Uint8Array.from([5]), restart: 0 };
    s.subtunes[1][2] = { list: Uint8Array.from([5]), restart: 0 };
    s.patterns[3] = Uint8Array.from(p2aRows(128, (i) => (i === 0 ? p2aRow(0x90, 63, 15, 5) : i === 127 ? p2aRow(0xBE) : p2aRow(0xBD))));
    s.patterns[4] = Uint8Array.from(p2aRow(0xBF, 0, 4, 2));
    s.patterns[207] = Uint8Array.from(p2aRows(16, (i) => p2aRow(i % 2 ? 0xBD : 0x60 + i, 1, 0, 0)));
    s.instruments[1] = Object.assign(s.instruments[1], { ad: 0x09, sr: 0xA0, wave: 1, pulse: 1, name: 'Lead' });
    s.instruments[63] = Object.assign(s.instruments[63], { ad: 0x11, sr: 0x22, wave: 3, speed: 1, vibDelay: 4, gateTimer: 0x82, firstWave: 0x41, name: 'F'.repeat(15) });
    for (let i = 0; i < 255; i++) { s.tables[0].left[i] = 0x10 + (i % 0xC0); s.tables[0].right[i] = i; }
    s.tables[1].left.set([0x88, 0x20, 0xFF]); s.tables[1].right.set([0x00, 0x10, 0x02]);
    s.tables[3].left[0] = 0x01; s.tables[3].right[0] = 0x30;
    return s;
}

// GTS4: legato flags move into gateTimer; pulse speeds are NOT doubled.
function p2aGts(ident, { pulseRow = [0x10, 0x20], firstWave = 0x89, tables = 4 } = {}) {
    // Deviation: the plan fixture had a malformed order section; one subtune, three voices of [pattern 0, end, restart 0].
    const order = [1, 2, 0x00, 0xFF, 0x00, 2, 0x00, 0xFF, 0x00, 2, 0x00, 0xFF, 0x00];
    const instr = [2, 0x09, 0x00, 0, 1, 0, 0, 0, 0x02, firstWave, ...p2aStr('A', 16),
                      0x0A, 0x00, 0, 0, 0, 0, 0, 0x02, 0x00, ...p2aStr('B', 16)];
    const tbl = [];
    for (let t = 0; t < tables; t++) tbl.push(...(t === 1 ? [1, pulseRow[0], pulseRow[1]] : [0]));
    const pat = [1, 3, ...p2aRow(0x90, 1, 0, 0), ...p2aRow(0xBD), ...p2aRow(0xFF)];
    return p2aBytes(ident, p2aStr('S', 32), p2aStr('', 32), p2aStr('', 32), order, instr, tbl, pat);
}

// GTS2: 3 tables; vibrato and portamento parameters become speed-table pointers (gsong.c 249-328).
function p2aGts2() {
    const order = [1, 2, 0x00, 0xFF, 0x00, 2, 0x00, 0xFF, 0x00, 2, 0x00, 0xFF, 0x00];
    const instr = [1, 0x09, 0x00, 0, 0, 0, 0x00, 0x23, 0x02, 0x09, ...p2aStr('V', 16)];
    const tbl = [0, 0, 0];
    const pat = [1, 4, ...p2aRow(0x90, 1, 1, 0x40), ...p2aRow(0xBD, 0, 4, 0x23), ...p2aRow(0xBD, 0, 14, 0x65), ...p2aRow(0xFF)];
    return p2aBytes('GTS2', p2aStr('', 32), p2aStr('', 32), p2aStr('', 32), order, instr, tbl, pat);
}

// GTS!: GoatTracker 1 song (gsong.c 330-806), values worked out by hand in plan 2a.
function p2aGts1() {
    const order = [1, 2, 0x00, 0xFF, 0x00, 2, 0x00, 0xFF, 0x00, 2, 0x00, 0xFF, 0x00];
    const instr = [0x09, 0x00, 0x80, 0x00, 0x00, 0x00, 0x00, 4, ...p2aStr('Lead', 16), 0x41, 0x00, 0xFF, 0x00];
    for (let c = 2; c < 32; c++) instr.push(...new Array(8 + 16).fill(0));
    const rows = [0x18, 0x0F, 0x06, 0x18, 0x0D, 0x01, 0x1A, 0x00, 0x47, 0x5E, 0x00, 0x00, 0x5F, 0x07, 0xF8, 0xFF, 0x00, 0x00];
    const filt = new Array(256).fill(0); filt[4] = 0x40; filt[5] = 0x31; filt[6] = 0x00; filt[7] = 0x01;
    return p2aBytes('GTS!', p2aStr('Old', 32), p2aStr('', 32), p2aStr('', 32), order, instr, [1, rows.length], rows, filt);
}

function p2aModelCore() {
    const M = p2aM();
    assert.equal(M.LIMITS.patterns, 208); assert.equal(M.LIMITS.rows, 128); assert.equal(M.NOTE.REST, 0xBD);
    assert.equal(M.CMD.length, 16); assert.equal(M.CMD[15], 'setTempo'); assert.equal(M.ORDER.TRANSUP, 0xF0);
    assert.ok(Object.isFrozen(M.LIMITS) && Object.isFrozen(M.DEFAULT_SETTINGS));

    const e = M.emptySong();
    assert.deepEqual(Array.from(e.subtunes[0][2].list), [2]); assert.equal(e.subtunes[1][0].list.length, 0);
    assert.equal(e.patterns.length, 208); assert.equal(e.patterns[100].length, 64 * 4); assert.equal(e.patterns[100][0], 0xBD);
    assert.equal(e.instruments[5].gateTimer, 2); assert.equal(e.instruments[5].firstWave, 9); assert.equal(e.instruments[0].firstWave, 0);
    const eb = M.serialize(e);
    assert.equal(eb.length, 902);
    assert.equal(String.fromCharCode(...eb.subarray(0, 4)), 'GTS5');
    assert.deepEqual(Array.from(eb.subarray(100, 113)), [1, 2, 0, 0xFF, 0, 2, 1, 0xFF, 0, 2, 2, 0xFF, 0]);
    assert.deepEqual(Array.from(eb.subarray(113, 120)), [0, 0, 0, 0, 0, 3, 65]);
    assert.equal(M.detectSong(eb), 'GTS5'); assert.equal(M.detectSong(p2aBytes('XXXX')), null);

    const edge = p2aEdgeSong(M);
    M.validate(edge);
    const b = M.serialize(edge);
    assert.deepEqual(Array.from(M.serialize(M.parse(b))), Array.from(b), 'GTS5 round trip');
    const back = M.parse(b);
    assert.equal(back.name, 'N'.repeat(31)); assert.equal(back.patterns[3].length, 128 * 4); assert.equal(back.patterns[4].length, 4);
    assert.equal(back.instruments[63].name, 'F'.repeat(15)); assert.equal(back.tables[0].right[254], 254);
    assert.equal(back.subtunes[0][0].restart, 1); assert.equal(M.subtuneCount(back), 2);

    p2aExpectCode(() => M.parse(p2aBytes('ABCD', new Array(200).fill(0))), 'unsupported_format');
    p2aExpectCode(() => M.parse(b.subarray(0, 150)), 'truncated');
    p2aExpectCode(() => M.parse(new Uint8Array(1048577)), 'file_too_large');
    const many = Uint8Array.from(b); many[100] = 33;
    p2aExpectCode(() => M.parse(many), 'too_many_subtunes');
    // Deviation: the plan only cleared the END mark, which leaves a legal 65-row pattern; make it 129 rows without an END so it is really too long.
    const noEnd0 = M.serialize(e); noEnd0[noEnd0.length - 4] = 0xBD; noEnd0[noEnd0.length - 261] = 129;
    const noEnd = p2aBytes(noEnd0, p2aRows(64));
    p2aExpectCode(() => M.parse(noEnd), 'pattern_too_long');

    const g4 = M.parse(p2aGts('GTS4'));
    assert.equal(g4.instruments[1].firstWave, 0x09); assert.equal(g4.instruments[1].gateTimer, 0x82);
    assert.equal(g4.instruments[2].gateTimer, 0x42); assert.equal(g4.tables[1].right[0], 0x20);
    assert.equal(g4.instruments[3].gateTimer, 2);
    const g3 = M.parse(p2aGts('GTS3', { pulseRow: [0x10, 0xF0] }));
    assert.equal(g3.tables[1].right[0], 0xE0, 'GTS3 pulse speed doubled');
    assert.equal(M.parse(p2aGts('GTS3', { pulseRow: [0x10, 0x50] })).tables[1].right[0], 0x7F, 'clamped');
    assert.equal(M.parse(p2aGts('GTS4'), { multiplier: 0 }).instruments[3].gateTimer, 1);

    const g2 = M.parse(p2aGts2());
    assert.equal(g2.instruments[1].speed, 1); assert.equal(g2.instruments[1].vibDelay, 0);
    assert.deepEqual([g2.tables[3].left[0], g2.tables[3].right[0]], [2, 0x30]);
    assert.deepEqual(Array.from(g2.patterns[0].subarray(0, 12)), [0x90, 1, 1, 2, 0xBD, 0, 4, 1, 0xBD, 0, 14, 3]);
    assert.deepEqual([g2.tables[3].left[1], g2.tables[3].right[1], g2.tables[3].left[2], g2.tables[3].right[2]], [1, 0, 6, 5]);

    const g1 = M.parse(p2aGts1());
    assert.equal(g1.name, 'Old');
    assert.deepEqual(Array.from(g1.patterns[0]), [0x78, 1, 15, 6, 0x78, 1, 10, 1, 0x7A, 2, 0, 0, 0xBE, 0, 0, 0, 0xBD, 0, 13, 8]);
    assert.deepEqual(Array.from(g1.tables[0].left.subarray(0, 7)), [0x41, 0xFF, 0x41, 0, 0, 0, 0xFF]);
    assert.deepEqual(Array.from(g1.tables[0].right.subarray(0, 7)), [0, 0, 0, 4, 7, 0, 4]);
    assert.deepEqual([g1.tables[1].left[0], g1.tables[1].left[1], g1.tables[2].left[0], g1.tables[2].right[0], g1.tables[2].right[1]], [0x88, 0xFF, 0xB0, 0x40, 1]);
    assert.equal(g1.instruments[2].name, 'Lead047'); assert.equal(g1.instruments[2].wave, 3); assert.equal(g1.instruments[1].pulse, 1);
    assert.equal(g1.instruments[31].wave, 3); assert.equal(g1.instruments[32].wave, 0);

    assert.deepEqual(M.decodeOrder(5), { type: 'pattern', value: 5 });
    assert.deepEqual(M.decodeOrder(0xD3), { type: 'repeat', value: 3 });
    assert.deepEqual(M.decodeOrder(0xE1), { type: 'transpose', value: -15 });
    assert.equal(M.decodeOrder(0xFF).type, 'invalid');
    for (const v of [0, 207, 0xD0, 0xDF, 0xE0, 0xF0, 0xFE]) assert.equal(M.encodeOrder(M.decodeOrder(v)), v);
    assert.deepEqual(M.patternAt(edge, 0, 0, 0), { pattern: 3, transpose: 3, repeat: 2 });
    assert.deepEqual(M.patternAt(edge, 0, 0, 3), { pattern: 207, transpose: -2, repeat: 0 });
    assert.equal(M.patternAt(edge, 0, 0, 9), null);
    assert.equal(M.freePattern(e), 3); assert.equal(M.freePattern(edge), 0); assert.equal(M.freePattern(edge, new Set([0])), 6); // deviation: pattern 0 is unreferenced and default in the edge song

    assert.equal(M.noteName(0x60), 'C-0'); assert.equal(M.noteName(0xBC), 'G#7'); assert.equal(M.noteName(0xBD), '...');
    assert.equal(M.noteName(0xBE), '---'); assert.equal(M.noteName(0xBF), '+++'); assert.equal(M.noteName(0x10), '???');
    assert.equal(M.noteForKey('KeyZ', 4), 0x90); assert.equal(M.noteForKey('Digit2', 0), 0x6D); assert.equal(M.noteForKey('KeyP', 7), null);
    assert.equal(M.noteForKey('KeyA', 3), null); assert.equal(M.midiToNote(60), 0x90); assert.equal(M.midiToNote(105), null);

    assert.equal(M.startTempo(e, 0), 6); assert.equal(M.startTempo(edge, 0), 5);
    const op = M.setStartTempo(e, 0, 8);
    assert.deepEqual(op, { type: 'cells', cells: [{ pattern: 0, row: 0, cmd: 15, data: 8 }] });
    const busy = M.emptySong(); busy.patterns[0][2] = 3;
    p2aExpectCode(() => M.setStartTempo(busy, 0, 8), 'no_free_command');
    p2aExpectCode(() => M.setStartTempo(e, 0, 2), 'bad_value');

    const bad = M.emptySong(); bad.subtunes[0][0] = { list: Uint8Array.from([0, 1]), restart: 2 };
    p2aExpectCode(() => M.validate(bad), 'bad_value');
    bad.subtunes[0][0] = { list: new Uint8Array(255), restart: 0 };
    p2aExpectCode(() => M.validate(bad), 'order_too_long');

    // Deviation 1 (plan 1 review fixes): validate mirrors the engine's order-list grammar.
    const grammar = (list, restart = 0) => { const s = M.emptySong(); s.subtunes[0][0] = { list: Uint8Array.from(list), restart }; return s; };
    M.validate(grammar([0xE5, 0xD2, 1, 2]));
    for (const list of [[1, 0xE5], [1, 0xD2], [0xE5, 0xE6, 1], [0xD2, 0xE5, 1], [0xE5, 0xD2]]) {
        assert.throws(() => M.validate(grammar(list)), (x) => x && x.code === 'bad_value' && /subtune 0 voice 0/.test(x.detail), 'grammar ' + list);
    }
    // Deviation 2: a GTS5 voice list with restart >= length parses to restart 0 and the result validates.
    const playOnce = M.serialize(M.emptySong()); playOnce[104] = 5;
    const po = M.parse(playOnce);
    assert.equal(po.subtunes[0][0].restart, 0); M.validate(po);
}

function p2aModelExtras() {
    const M = p2aM();
    const s = p2aEdgeSong(M);
    assert.deepEqual(Array.from(M.instrumentRecord(s, 1).subarray(0, 13)), [0x09, 0xA0, 1, 1, 0, 0, 0, 2, 9, 0x4C, 0x65, 0x61, 0x64]);

    const gti = M.serializeInstrument(s, 63);
    assert.equal(String.fromCharCode(...gti.subarray(0, 4)), 'GTI5');
    const parsed = M.parseInstrument(gti);
    assert.equal(parsed.instrument.name, 'F'.repeat(15)); assert.equal(parsed.instrument.gateTimer, 0x82);
    assert.equal(parsed.parts[0].left.length, 253, 'wave part runs to the end of the table (pos 2 to 255, gettablepartlen)'); // deviation: plan said 252
    assert.equal(parsed.parts[3].left.length, 1, 'speed part is one row');
    assert.equal(parsed.parts[1].left.length, 0); assert.equal(parsed.ident, 'GTI5'); assert.equal(parsed.vibParam, 0);

    const gti3 = p2aBytes('GTI3', 0x09, 0x00, 0, 1, 0, 0, 0, 0x02, 0x80, p2aStr('P', 16), 0, 2, 0x88, 0x10, 0x00, 0x30, 0, 0);
    const p3 = M.parseInstrument(gti3);
    assert.equal(p3.instrument.gateTimer, 0xC2); assert.equal(p3.instrument.firstWave, 0);
    assert.deepEqual(Array.from(p3.parts[1].right), [0x00, 0x60], 'GTI3 pulse speed doubled');
    const gti2 = p2aBytes('GTI2', 0x09, 0x00, 0, 0, 0, 0x05, 0x23, 0x02, 0x09, p2aStr('V', 16), 0, 0, 0);
    const p2 = M.parseInstrument(gti2);
    assert.equal(p2.ident, 'GTI2'); assert.equal(p2.vibParam, 0x23); assert.equal(p2.instrument.vibDelay, 5); assert.equal(p2.parts.length, 4);
    p2aExpectCode(() => M.parseInstrument(p2aBytes('GTI9', 0)), 'unsupported_format');
    p2aExpectCode(() => M.parseInstrument(p2aBytes('GTI5', 1, 2)), 'truncated');

    const st = M.normalizeSettings({ multiplier: 40, adparam: -3, model: 7, playerAddr: 0x1234, zeroPage: 1, playerOptions: 0xFFFF, curve6581: 2000 });
    assert.deepEqual([st.multiplier, st.adparam, st.model, st.playerAddr, st.zeroPage, st.playerOptions, st.curve6581], [16, 0, 1, 0x1200, 2, 0x3F8, 1000]);
    assert.deepEqual(M.normalizeSettings(null), Object.assign({}, M.DEFAULT_SETTINGS));

    // deviation: version 3, because the second SID address at 0x7A only exists from PSID v3
    const hdr = new Uint8Array(0x7C + 4);
    hdr.set(p2aBytes('PSID', 0x00, 0x03, 0x00, 0x7C, 0x00, 0x00, 0x10, 0x00, 0x10, 0x03, 0x00, 0x03, 0x00, 0x02, 0, 0, 0, 0));
    hdr.set(p2aStr('Tune', 32), 0x16); hdr.set(p2aStr('Me', 32), 0x36); hdr.set(p2aStr('1987 X', 32), 0x56);
    hdr[0x76] = 0x00; hdr[0x77] = 0x24; hdr[0x7A] = 0x42; hdr.set([0x00, 0x10, 0xEA, 0x60], 0x7C);
    const h = M.parseSidHeader(hdr);
    assert.deepEqual([h.magic, h.version, h.dataOffset, h.loadAddress, h.initAddress, h.playAddress, h.songs, h.startSong],
        ['PSID', 3, 0x7C, 0x1000, 0x1000, 0x1003, 3, 2]);
    assert.deepEqual([h.title, h.author, h.released, h.clock, h.models[0], h.sid2Address, h.sid3Address, h.basic, h.musPlayer, h.dataBytes],
        ['Tune', 'Me', '1987 X', 1, 2, 0xD420, 0, false, false, 2]); // deviation: load address 0 means the first two data bytes are the address, so 2 payload bytes remain
    assert.equal(M.parseSidHeader(p2aBytes('ABCD', new Array(130).fill(0))), null);
    p2aExpectCode(() => M.parseSidHeader(hdr.subarray(0, 40)), 'bad_header');

    const sl = M.parseSonglengths('; comment\r\n[Database]\r\n0123456789ABCDEF0123456789abcdef=1:05 0:30.500(G) 12:00\r\n');
    assert.deepEqual(sl.get('0123456789abcdef0123456789abcdef'), [65000, 30500, 720000]);
    const stil = M.parseStil('### header\r\n/MUSICIANS/H/Hubbard_Rob/\r\n  COMMENT: dir\r\n\r\n/MUSICIANS/H/Hubbard_Rob/Commando.sid\r\n  TITLE: Commando\r\n\r\n');
    assert.equal(stil.get('/MUSICIANS/H/Hubbard_Rob/Commando.sid'), '  TITLE: Commando');
    assert.equal(stil.get('/MUSICIANS/H/Hubbard_Rob/'), '  COMMENT: dir');

    const regs = new Uint8Array(96);
    const f = Math.round(440 * 16777216 / 985248);
    regs[0] = f & 255; regs[1] = f >> 8; regs[2] = 0x00; regs[3] = 0x08; regs[4] = 0x41; regs[5] = 0x1A; regs[6] = 0xF3;
    regs[0x15] = 0x05; regs[0x16] = 0x20; regs[0x17] = 0xF3; regs[0x18] = 0x1F;
    const d = M.decodeRegs(regs, 0, 1);
    assert.equal(d.voices[0].note, 0x60 + 57); assert.equal(d.voices[0].pulse, 0x800);
    assert.ok(d.voices[0].wave.pulse && d.voices[0].wave.gate && !d.voices[0].wave.saw);
    assert.deepEqual([d.voices[0].attack, d.voices[0].decay, d.voices[0].sustain, d.voices[0].release], [1, 10, 15, 3]);
    assert.deepEqual([d.filter.cutoff, d.filter.resonance, d.filter.lp, d.filter.voice3off, d.volume], [0x105, 15, true, false, 15]);
    assert.deepEqual(d.filter.route, [true, true, false, false]);
    assert.equal(M.decodeRegs(regs, 0, 2).voices[0].note, 0x60 + 58); // deviation: the NTSC clock is faster, so the same register value sounds higher (plan said 56)

    assert.equal(M.formatMs(65000), '1:05'); assert.equal(M.formatMs(0), '0:00'); assert.equal(M.formatMs(-5), '0:00');
    assert.equal(M.hvscFileName('/MUSICIANS/H/Hubbard_Rob/Commando (v2).sid'), 'musicians__h__hubbard_rob__commando__v2_.sid');
}

function p2aEditor() {
    const M = p2aM();
    const ed = M.createEditor(M.emptySong());
    assert.equal(ed.modified, false); assert.equal(ed.canUndo(), false);

    let syncs = ed.apply({ type: 'cells', cells: [{ pattern: 0, row: 2, note: 0x90, instr: 1 }, { pattern: 0, row: 3, cmd: 15, data: 6 }] });
    assert.equal(syncs.length, 1); assert.equal(syncs[0].type, 'cells');
    assert.deepEqual(Array.from(syncs[0].list), [0, 2, 0x90, 1, 0, 0, 0, 3, 0xBD, 0, 15, 6]);
    assert.equal(ed.modified, true);
    const undo = ed.undo();
    assert.deepEqual(Array.from(undo[0].list), [0, 3, 0xBD, 0, 0, 0, 0, 2, 0xBD, 0, 0, 0]); // deviation: undo replays the cells in reverse order (plan listed ascending)
    assert.equal(ed.song.patterns[0][8], 0xBD); assert.equal(ed.modified, false);
    assert.deepEqual(Array.from(ed.redo()[0].list.subarray(0, 6)), [0, 2, 0x90, 1, 0, 0]);
    p2aExpectCode(() => ed.apply({ type: 'cells', cells: [{ pattern: 0, row: 64, note: 0x90 }] }), 'bad_value');
    p2aExpectCode(() => ed.apply({ type: 'cells', cells: [{ pattern: 0, row: 0, note: 0x10 }] }), 'bad_value');

    syncs = ed.apply({ type: 'insertRow', pattern: 0, row: 1 });
    assert.equal(ed.song.patterns[0][12], 0x90, 'row 2 moved to 3'); assert.equal(ed.song.patterns[0].length, 256);
    assert.equal(syncs[0].list.length, 63 * 6);
    ed.apply({ type: 'deleteRow', pattern: 0, row: 1 });
    assert.equal(ed.song.patterns[0][8], 0x90); assert.equal(ed.song.patterns[0][252], 0xBD);

    const before = ed.song.patterns[0];
    assert.deepEqual(ed.apply({ type: 'patternRows', pattern: 0, rows: 32 }), [{ type: 'reload' }]);
    assert.equal(ed.song.patterns[0].length, 128); assert.notEqual(ed.song.patterns[0], before);
    assert.deepEqual(ed.undo(), [{ type: 'reload' }]); assert.equal(ed.song.patterns[0], before);
    p2aExpectCode(() => ed.apply({ type: 'patternRows', pattern: 0, rows: 129 }), 'pattern_too_long');

    syncs = ed.apply({ type: 'order', subtune: 0, voice: 1, list: [1, 0xD1, 3], restart: 2 });
    assert.deepEqual([syncs[0].type, syncs[0].subtune, syncs[0].voice, Array.from(syncs[0].list), syncs[0].restart], ['order', 0, 1, [1, 0xD1, 3], 2]);
    p2aExpectCode(() => ed.apply({ type: 'order', subtune: 0, voice: 1, list: [208], restart: 0 }), 'bad_value');
    p2aExpectCode(() => ed.apply({ type: 'order', subtune: 0, voice: 1, list: new Array(255).fill(0), restart: 0 }), 'order_too_long');
    p2aExpectCode(() => ed.apply({ type: 'order', subtune: 0, voice: 1, list: [1], restart: 1 }), 'bad_value');
    // Deviation 1: order ops leave a list the engine grammar accepts, or throw bad_value and change nothing.
    for (const bad of [[1, 0xE5], [0xE5, 0xE6, 1], [0xD2, 0xE5, 1], [0xD2]]) {
        p2aExpectCode(() => ed.apply({ type: 'order', subtune: 0, voice: 1, list: bad, restart: 0 }), 'bad_value');
    }
    assert.deepEqual(Array.from(ed.song.subtunes[0][1].list), [1, 0xD1, 3]);
    M.validate(ed.song);

    syncs = ed.apply({ type: 'instrument', slot: 2, ad: 0x33, wave: 1, name: 'A very long instrument name' });
    assert.equal(ed.song.instruments[2].name, 'A very long ins'); assert.equal(syncs[0].slot, 2); assert.equal(syncs[0].record[0], 0x33);
    syncs = ed.apply({ type: 'table', table: 0, entries: [{ index: 0, left: 0x41, right: 0 }, { index: 1, left: 0xFF, right: 0 }] });
    assert.deepEqual(Array.from(syncs[0].list), [0, 0, 0x41, 0, 0, 1, 0xFF, 0]);

    // insertTableRow / deleteTableRow move pointers like gtable.c inserttable(mode 0) / deletetable.
    const t = M.createEditor(M.emptySong());
    t.apply({ type: 'table', table: 0, entries: [{ index: 0, left: 0x41, right: 0 }, { index: 1, left: 0x21, right: 0 }, { index: 2, left: 0xFF, right: 2 }] });
    t.apply({ type: 'instrument', slot: 1, wave: 2 }); t.apply({ type: 'instrument', slot: 2, wave: 1 });
    t.apply({ type: 'cells', cells: [{ pattern: 0, row: 0, cmd: 8, data: 3 }] });
    assert.deepEqual(t.apply({ type: 'insertTableRow', table: 0, index: 1 }), [{ type: 'reload' }]);
    assert.deepEqual([t.song.instruments[1].wave, t.song.instruments[2].wave, t.song.tables[0].right[3], t.song.patterns[0][3]], [3, 1, 3, 4]);
    assert.deepEqual(Array.from(t.song.tables[0].left.subarray(0, 4)), [0x41, 0, 0x21, 0xFF]);
    t.apply({ type: 'deleteTableRow', table: 0, index: 1 });
    assert.deepEqual([t.song.instruments[1].wave, t.song.tables[0].right[2], t.song.patterns[0][3]], [2, 2, 3]);
    const full = M.createEditor(M.emptySong());
    full.apply({ type: 'table', table: 1, entries: [{ index: 254, left: 1, right: 1 }] });
    p2aExpectCode(() => full.apply({ type: 'insertTableRow', table: 1, index: 0 }), 'table_full');

    // importInstrument appends the parts at the table ends and relocates jumps (loadinstrument).
    const src = M.emptySong();
    src.tables[0].left.set([0x11, 0x41, 0xFF]); src.tables[0].right.set([0, 0, 2]);
    src.instruments[1] = Object.assign(src.instruments[1], { ad: 0x0A, wave: 2, name: 'Imp' });
    const gti = M.serializeInstrument(src, 1);
    const im = M.createEditor(M.emptySong());
    im.apply({ type: 'table', table: 0, entries: [{ index: 0, left: 0x81, right: 0 }, { index: 1, left: 0xFF, right: 0 }] });
    assert.deepEqual(im.apply({ type: 'importInstrument', slot: 5, bytes: gti }), [{ type: 'reload' }]);
    assert.equal(im.song.instruments[5].wave, 3); assert.equal(im.song.instruments[5].name, 'Imp');
    assert.deepEqual(Array.from(im.song.tables[0].left.subarray(2, 4)), [0x41, 0xFF]); assert.equal(im.song.tables[0].right[3], 3);
    im.undo(); assert.equal(im.song.instruments[5].wave, 0); assert.equal(im.song.tables[0].left[2], 0);

    const cp = M.createEditor(M.emptySong());
    cp.apply({ type: 'cells', cells: [{ pattern: 1, row: 0, note: 0x70 }] });
    cp.apply({ type: 'copyPattern', from: 1, to: 9 });
    assert.equal(cp.song.patterns[9][0], 0x70); assert.notEqual(cp.song.patterns[9], cp.song.patterns[1]);
    syncs = cp.apply({ type: 'clearPattern', pattern: 9 });
    assert.equal(syncs[0].type, 'cells'); assert.equal(cp.song.patterns[9][0], 0xBD);

    const sub = M.createEditor(M.emptySong());
    assert.deepEqual(sub.apply({ type: 'addSubtune' }), [{ type: 'reload' }]);
    assert.equal(M.subtuneCount(sub.song), 2);
    assert.deepEqual(sub.song.subtunes[1].map((v) => v.list[0]), [3, 4, 5]);
    sub.apply({ type: 'addSubtune' });
    sub.apply({ type: 'removeSubtune', subtune: 0 });
    assert.deepEqual(sub.song.subtunes[0].map((v) => v.list[0]), [3, 4, 5]); assert.equal(M.subtuneCount(sub.song), 2);
    sub.apply({ type: 'removeSubtune', subtune: 0 });
    p2aExpectCode(() => sub.apply({ type: 'removeSubtune', subtune: 0 }), 'last_subtune');

    const nm = M.createEditor(M.emptySong());
    assert.deepEqual(nm.apply({ type: 'names', name: 'X'.repeat(40), author: 'Me' }), []);
    assert.equal(nm.song.name.length, 31); assert.equal(nm.modified, true);
    nm.markSaved(); assert.equal(nm.modified, false);
    const b = nm.apply({ type: 'batch', ops: [{ type: 'cells', cells: [{ pattern: 0, row: 0, note: 0x61 }] }, { type: 'cells', cells: [{ pattern: 0, row: 1, note: 0x62 }] }] });
    assert.equal(b.length, 1); assert.equal(b[0].list.length, 12);
    assert.deepEqual(nm.apply({ type: 'batch', ops: [{ type: 'cells', cells: [{ pattern: 0, row: 0, note: 0x63 }] }, { type: 'patternRows', pattern: 5, rows: 8 }] }), [{ type: 'reload' }]);
    assert.throws(() => nm.apply({ type: 'batch', ops: [{ type: 'cells', cells: [{ pattern: 0, row: 0, note: 0x64 }] }, { type: 'patternRows', pattern: 5, rows: 0 }] }), (e) => e && e.code === 'pattern_too_long');
    assert.equal(nm.song.patterns[0][0], 0x63, 'failed batch rolled back');
    assert.deepEqual(nm.replace(M.emptySong()), [{ type: 'reload' }]); assert.equal(nm.canUndo(), false); assert.equal(nm.modified, false);

    const lim = M.createEditor(M.emptySong(), { historyLimit: 2 });
    for (let i = 0; i < 4; i++) lim.apply({ type: 'cells', cells: [{ pattern: 0, row: i, note: 0x70 }] });
    assert.ok(lim.undo() && lim.undo()); assert.equal(lim.undo(), null);

    // names is atomic: a rejected key leaves every key and the modified flag alone.
    const na = M.createEditor(M.emptySong());
    na.song.name = 'Old';
    p2aExpectCode(() => na.apply({ type: 'names', name: 'New', author: String.fromCodePoint(0x100) }), 'bad_value');
    assert.equal(na.song.name, 'Old'); assert.equal(na.modified, false);

    // a throwing inverse leaves song and both stacks alone (list [1, 0xE5] has a bare transpose; createEditor does not validate)
    const bareSong = M.emptySong(); bareSong.subtunes[0][0] = { list: Uint8Array.from([1, 0xE5]), restart: 0 };
    const ub = M.createEditor(bareSong);
    ub.apply({ type: 'order', subtune: 0, voice: 0, list: [1], restart: 0 });
    p2aExpectCode(() => ub.undo(), 'bad_value');
    assert.equal(ub.canUndo(), true); assert.equal(ub.canRedo(), false); assert.deepEqual(Array.from(ub.song.subtunes[0][0].list), [1]);
    p2aExpectCode(() => ub.undo(), 'bad_value'); // still the same entry

    // order entries are checked before they are converted to bytes (256 must not wrap to 0)
    p2aExpectCode(() => M.createEditor(M.emptySong()).apply({ type: 'order', subtune: 0, voice: 0, list: [256], restart: 0 }), 'bad_value');
    p2aExpectCode(() => M.createEditor(M.emptySong()).apply({ type: 'order', subtune: 0, voice: 0, list: [-1], restart: 0 }), 'bad_value');

    // a parsed 16-character instrument name survives an op and its undo; new input is clamped to 15
    const longName = M.emptySong(); longName.instruments[1].ad = 0x11; longName.instruments[1].name = 'ABCDEFGHIJKLMNOP';
    const ln = M.createEditor(M.parse(M.serialize(longName)));
    assert.equal(ln.song.instruments[1].name.length, 16);
    ln.apply({ type: 'instrument', slot: 1, name: 'Short' });
    assert.equal(ln.song.instruments[1].name, 'Short');
    ln.undo(); assert.equal(ln.song.instruments[1].name, 'ABCDEFGHIJKLMNOP');
    ln.redo(); assert.equal(ln.song.instruments[1].name, 'Short');
    ln.apply({ type: 'instrument', slot: 2, name: 'X'.repeat(20) }); assert.equal(ln.song.instruments[2].name.length, 15);

    // STIL and Songlengths: input cap, trimEnd, no prototype pollution
    const big = 'x'.repeat(8 * 1024 * 1024 + 1);
    p2aExpectCode(() => M.parseStil(big), 'file_too_large'); p2aExpectCode(() => M.parseSonglengths(big), 'file_too_large');
    assert.equal(M.parseStil('/a/b.sid\nCOMMENT: hi  \n  \n\n/__proto__\nx\n').get('/a/b.sid'), 'COMMENT: hi');
    const pol = M.parseSonglengths('00000000000000000000000000000000=0:10\n');
    assert.deepEqual(pol.get('00000000000000000000000000000000'), [10000]); assert.equal(({}).x, undefined);
    assert.ok(M.parseStil('/__proto__\nfoo\n') instanceof Map); assert.equal(({}).foo, undefined);
}

const P2A_ABI_FILE = 'ui/js/desktop/apps/synth-studio-sid-abi.js';
const p2aAbi = () => { if (!fs.existsSync(P2A_ABI_FILE)) throw new Error('missing ' + P2A_ABI_FILE); return loadUmd(P2A_ABI_FILE); };
const p2aWasm = (name) => { const f = 'ui/js/vendor/sid/' + name + '.wasm'; if (!fs.existsSync(f)) throw new Error('missing ' + f); return new Uint8Array(fs.readFileSync(f)); };
// Only the optional GoatTracker examples cache may be skipped; the vendored engines and the ABI are in the repo.
let p2aSkipped = 0;
const p2aSkip = (what) => { p2aSkipped++; console.log('synth-studio-sid: skip ' + what); };

// A non-silent song: instrument 1 = sawtooth, C-4 on voice 1 at row 0.
function p2aToneSong(M) {
    const s = M.emptySong();
    s.instruments[1] = Object.assign(s.instruments[1], { ad: 0x00, sr: 0xF0, wave: 1, name: 'Saw' });
    s.tables[0].left.set([0x21, 0xFF]); s.tables[0].right.set([0x00, 0x00]);
    s.patterns[0][0] = 0x90; s.patterns[0][1] = 1;
    return s;
}

function p2aOracle() {
    const M = p2aM(), A = p2aAbi(), goat = p2aWasm('goat');
    const mod = new WebAssembly.Module(goat);
    const fresh = () => { const eng = A.instantiateSync(mod); return { eng, h: eng.create(44100) }; };
    const fixtures = { empty: M.serialize(M.emptySong()), edge: M.serialize(p2aEdgeSong(M)), tone: M.serialize(p2aToneSong(M)),
        gts4: p2aGts('GTS4'), gts3: p2aGts('GTS3', { pulseRow: [0x10, 0xF0] }), gts2: p2aGts2(), gts1: p2aGts1() };
    for (const [name, bytes] of Object.entries(fixtures)) {
        // Deviation 2: only serialize(parse(bytes)) reaches the engine (it rejects play-once order lists and strict grammar breaks).
        const norm = M.serialize(M.parse(bytes));
        const { eng, h } = fresh();
        eng.loadSong(h, norm);
        assert.deepEqual(Array.from(eng.saveSong(h)), Array.from(norm), 'oracle ' + name);
        eng.destroy(h);
    }
    // Sync oracle: every editor sync applied to a live engine leaves it equal to the model.
    const { eng, h } = fresh();
    const ed = M.createEditor(M.parse(fixtures.edge));
    eng.loadSong(h, fixtures.edge);
    const applySyncs = (syncs) => {
        for (const s of syncs || []) {
            if (s.type === 'cells') for (let i = 0; i < s.list.length; i += 6) eng.setCell(h, ...s.list.subarray(i, i + 6));
            else if (s.type === 'tables') for (let i = 0; i < s.list.length; i += 4) eng.setTable(h, ...s.list.subarray(i, i + 4));
            else if (s.type === 'order') eng.setOrder(h, s.subtune, s.voice, s.list, s.restart);
            else if (s.type === 'instrument') eng.setInstrument(h, s.slot, s.record);
            else if (s.type === 'reload') eng.loadSong(h, M.serialize(ed.song));
        }
    };
    const ops = [
        { type: 'cells', cells: [{ pattern: 3, row: 5, note: 0x95, instr: 2, cmd: 1, data: 3 }] },
        { type: 'insertRow', pattern: 207, row: 2 }, { type: 'deleteRow', pattern: 3, row: 0 },
        { type: 'order', subtune: 0, voice: 1, list: [1, 0xD3, 6, 0xF1, 1], restart: 4 },
        { type: 'instrument', slot: 7, ad: 0x12, sr: 0x34, wave: 2, name: 'Seven' },
        { type: 'table', table: 2, entries: [{ index: 0, left: 0x90, right: 0x40 }, { index: 1, left: 0xFF, right: 0 }] },
        { type: 'patternRows', pattern: 4, rows: 20 }, { type: 'insertTableRow', table: 1, index: 1 },
        { type: 'clearPattern', pattern: 207 }, { type: 'addSubtune' }, { type: 'names', name: 'Renamed' }
    ];
    for (const op of ops) {
        applySyncs(ed.apply(op));
        // names returns no syncs and the goat engine has no name setter, so the engine keeps the old title until a reload;
        // files are written from Model.serialize(editor.song), never from the engine. The reload makes the oracle comparable.
        if (op.type === 'names') eng.loadSong(h, M.serialize(ed.song));
        assert.deepEqual(Array.from(eng.saveSong(h)), Array.from(M.serialize(ed.song)), 'sync oracle ' + op.type);
    }
    while (ed.canUndo()) applySyncs(ed.undo());
    eng.loadSong(h, M.serialize(ed.song));
    assert.deepEqual(Array.from(eng.saveSong(h)), Array.from(fixtures.edge), 'undo back to the start');
    eng.destroy(h);

    // Deviation 2: a GTS5 voice list with restart >= length parses to restart 0; the normalised bytes load, the raw ones do not.
    {
        const raw = M.serialize(M.emptySong()); raw[104] = 5;
        const norm = M.serialize(M.parse(raw));
        const { eng: e2, h: h2 } = fresh();
        e2.loadSong(h2, norm); assert.deepEqual(Array.from(e2.saveSong(h2)), Array.from(norm), 'play-once list normalised');
        assert.throws(() => e2.loadSong(h2, raw), 'engine rejects a restart past the list end');
        e2.destroy(h2);
        // the engine grammar and validate agree on a bare transpose at the list end
        const bare = M.emptySong(); bare.subtunes[0][0] = { list: Uint8Array.from([1, 0xE5]), restart: 0 };
        assert.throws(() => M.validate(bare), (e) => e && e.code === 'bad_value');
        const { eng: e3, h: h3 } = fresh();
        assert.throws(() => e3.loadSong(h3, M.serialize(bare)), 'engine rejects a bare transpose at the list end');
        e3.destroy(h3);
    }

    const zip = process.env.AURAGO_SID_CACHE || ((process.env.USERPROFILE || process.env.HOME || '') + '/.cache/aurago-sid-wasm/dl');
    const examples = fs.existsSync(zip + '/examples') ? fs.readdirSync(zip + '/examples').filter((f) => /\.sng$/i.test(f)) : [];
    if (!examples.length) p2aSkip('GoatTracker examples (unpacked cache examples/ missing)');
    for (const f of examples) {
        const once = M.serialize(M.parse(new Uint8Array(fs.readFileSync(zip + '/examples/' + f))));
        { const { eng: ee, h: hh } = fresh(); ee.loadSong(hh, once); assert.deepEqual(Array.from(ee.saveSong(hh)), Array.from(once), 'engine round trip ' + f); ee.destroy(hh); }
        assert.deepEqual(Array.from(M.serialize(M.parse(once))), Array.from(once), 'stable re-parse ' + f);
    }
}

function p2aWorkerScope(A) {
    const posted = [];
    const self = { postMessage: (m, t) => posted.push(m), importScripts: () => { self.SynthStudioSidAbi = A; }, close: () => { self.closed = true; } };
    new Function('self', fs.readFileSync('ui/js/desktop/apps/synth-studio-sid-worker.js', 'utf8'))(self);
    const send = (m) => { posted.length = 0; self.onmessage({ data: m }); return posted.slice(); };
    return { self, send };
}

function p2aWorker() {
    const M = p2aM(), A = p2aAbi(), goat = p2aWasm('goat'), gx = p2aWasm('goatexport'), sp = p2aWasm('sidplay');
    const { self, send } = p2aWorkerScope(A);
    assert.equal(self.SynthStudioSidWorker.RATE, 44100);
    assert.equal(send({ type: 'render', id: 1, engine: 'goat', bytes: new Uint8Array(4), lengthMs: 10 })[0].code, 20, 'before init');
    assert.equal(send({ type: 'init', abiUrl: '/x.js' })[0].type, 'ready');
    assert.equal(send({ type: 'render', id: 2, engine: 'goat', bytes: new Uint8Array(4), lengthMs: 10 })[0].code, 20, 'engine not sent');
    assert.equal(send({ type: 'export', id: 3, bytes: new Uint8Array(4), format: 'sid' })[0].code, 10, 'goatexport never sent');
    const bad = send({ type: 'engine', engine: 'goat', bytes: new Uint8Array([0, 97, 115, 109]) })[0];
    assert.deepEqual([bad.type, bad.id, bad.code, bad.engine], ['failed', null, 10, 'goat']);
    assert.deepEqual(send({ type: 'engine', engine: 'goat', bytes: goat })[0], { type: 'engineReady', engine: 'goat' });
    const tone = M.serialize(p2aToneSong(M));
    const r1 = send({ type: 'render', id: 4, engine: 'goat', bytes: tone, subtune: 0, lengthMs: 500 })[0];
    assert.equal(r1.type, 'rendered'); assert.equal(r1.frames, 22050); assert.equal(r1.rate, 44100);
    const wav = new Uint8Array(r1.wav), dv = new DataView(r1.wav);
    assert.equal(String.fromCharCode(...wav.subarray(0, 4)), 'RIFF'); assert.equal(dv.getUint32(24, true), 44100); assert.equal(dv.getUint32(40, true), 22050 * 4);
    let loud = 0; for (let i = 44; i < wav.length; i += 2) loud = Math.max(loud, Math.abs(dv.getInt16(i, true)));
    assert.ok(loud > 100, 'goat render is not silent');
    const r2 = send({ type: 'render', id: 5, engine: 'goat', bytes: tone, subtune: 0, lengthMs: 500 })[0];
    assert.deepEqual(new Uint8Array(r2.wav), wav, 'fresh instance per request is deterministic');
    const r3 = send({ type: 'render', id: 6, engine: 'goat', bytes: tone, lengthMs: 500, skipMs: 100 })[0];
    assert.equal(r3.frames, 17640);
    assert.deepEqual(new Uint8Array(r3.wav).subarray(44), wav.subarray(44 + 4410 * 4), 'skip renders the same tail');
    assert.equal(send({ type: 'render', id: 7, engine: 'goat', bytes: new Uint8Array(40), lengthMs: 100 })[0].code, 30);
    assert.equal(send({ type: 'render', id: 8, engine: 'goat', bytes: tone, lengthMs: 0 })[0].code, 31);
    const len1 = send({ type: 'songLength', id: 9, bytes: tone, subtune: 0, ctl: A.goatCtl(M.DEFAULT_SETTINGS) })[0];
    assert.equal(len1.type, 'songLength'); assert.ok(len1.ms > 0 && len1.ms <= 900000);
    assert.equal(send({ type: 'songLength', id: 10, bytes: tone, subtune: 0, ctl: [] })[0].ms, len1.ms);
    assert.equal(send({ type: 'engine', engine: 'goatexport', bytes: gx })[0].type, 'engineReady');
    const ex = send({ type: 'export', id: 11, bytes: tone, format: 'sid', ctl: A.goatCtl(M.DEFAULT_SETTINGS), playerAddr: 0x1000, zeroPage: 0xFC, playerOptions: 0 })[0];
    assert.equal(ex.type, 'exported');
    const sid = new Uint8Array(ex.bytes);
    assert.equal(String.fromCharCode(...sid.subarray(0, 4)), 'PSID');
    const exBad = send({ type: 'export', id: 12, bytes: new Uint8Array(40), format: 'sid', ctl: [] })[0];
    assert.deepEqual([exBad.type, exBad.code, exBad.engineCode], ['failed', 31, -7]); assert.equal(typeof exBad.message, 'string');
    assert.equal(send({ type: 'engine', engine: 'sidplay', bytes: sp, roms: null })[0].type, 'engineReady');
    const info = send({ type: 'info', id: 13, engine: 'sidplay', bytes: sid, name: 'song.sid' })[0];
    assert.equal(info.type, 'info'); assert.ok(info.info.subtunes >= 1); assert.match(String(info.info.md5), /^[0-9a-f]{32}$/);
    const rs = send({ type: 'render', id: 14, engine: 'sidplay', bytes: sid, name: 'song.sid', lengthMs: 500 })[0];
    const rdv = new DataView(rs.wav); let peak = 0; for (let i = 44; i < rs.wav.byteLength; i += 2) peak = Math.max(peak, Math.abs(rdv.getInt16(i, true)));
    assert.ok(peak > 100, 'exported .sid plays in sidplay');
    send({ type: 'close' }); assert.equal(self.closed, true);
}

// Fake engine: records calls; render ends at `endAt` frames when LENGTH_MS is set.
function p2aFakeEngine(name, calls, fullEnd) {
    let playing = false, pos = 0, ended = false, length = 0, sub = 0;
    const log = (...a) => calls.push(a.join(' '));
    return { name,
        create: () => 1, destroy: () => log('destroy'), setRoms: () => log('roms'),
        load: () => { if (calls.failLoad) throw calls.failLoad; log('load'); pos = 0; ended = false; playing = false; },
        loadSong: () => { if (calls.failLoad) throw calls.failLoad; log('loadSong'); pos = 0; ended = false; playing = false; },
        selectSubtune: (h, n) => { log('select', n); sub = n; pos = 0; ended = false; if (name === 'goat') playing = false; },
        setPlaying: (h, on) => { log('playing', on ? 1 : 0); playing = !!on; },
        playSong: (h, s, o, r) => { log('playSong', s, o, r); sub = s; playing = true; pos = 0; ended = false; },
        playPatterns: (h, s, p, r) => { log('playPatterns', s, p.join(','), r); playing = true; },
        isEnded: () => ended,
        render: (h, n) => { log('render', n); let f = n; if (playing && length && pos + n >= length) { if (!fullEnd) f = Math.max(0, length - pos); ended = true; } if (playing) pos += f; const out = new Float32Array(2 * n).fill(0.5, 0, 2 * f); return { frames: f, out }; },
        setCtls: (h, list) => { for (const [c, v] of list) { log('ctl', c, v); if (c === 8) { length = v; pos = 0; ended = false; } } },
        setCtl: (h, c, v) => log('ctl', c, v),
        setVoiceMute: (h, s, v, m) => log('mute', s, v, m ? 1 : 0),
        setCell: (h, ...a) => log('cell', a.join(',')), setOrder: (h, s, v, l, r) => log('order', s, v, Array.from(l).join(','), r),
        setInstrument: (h, s, rec) => log('instr', s, rec.length), setTable: (h, ...a) => log('table', a.join(',')),
        jam: (h, v, n, i) => log('jam', v, n, i), release: (h, v) => log('release', v),
        saveSong: () => Uint8Array.of(1, 2, 3), regs: () => new Uint8Array(96),
        state: () => (calls.stateReads++, { playing: playing ? 1 : 0, subtune: sub, filterPos: 0, tempo: 6, voices: [0, 1, 2].map(() => ({ order: 0, pattern: 0, row: 0, wavePos: 0, pulsePos: 0, instr: 0 })) }),
        info: (h, k) => (k === 2 ? 1 : k === 3 ? sub : k === 4 ? 1 : k === 16 ? pos : null) };
}

function p2aWorkletRig(A, engineName, fullEnd) {
    const calls = [], out = [];
    let proc = null;
    const fakeAbi = Object.assign({}, A, { instantiateSync: () => p2aFakeEngine(engineName, calls, fullEnd),
        readInfo: () => ({ engine: engineName, subtunes: 2, startSubtune: 1 }) });
    const saved = {};
    const g = { AudioWorkletProcessor: class { constructor() { this.port = { postMessage: (m) => out.push(m), onmessage: null }; } },
        registerProcessor: (n, C) => { assert.equal(n, 'aurago-sid'); proc = new C(); }, SynthStudioSidAbi: fakeAbi };
    globalThis.sampleRate = 44100; // a real AudioWorkletGlobalScope always has it; init() and process() read it at run time
    for (const k of Object.keys(g)) { saved[k] = Object.getOwnPropertyDescriptor(globalThis, k); globalThis[k] = g[k]; }
    try { new Function(fs.readFileSync('ui/js/desktop/apps/synth-studio-sid-worklet.js', 'utf8'))(); }
    finally { for (const k of Object.keys(g)) { if (saved[k]) Object.defineProperty(globalThis, k, saved[k]); else delete globalThis[k]; } }
    const send = (m) => { out.length = 0; proc.port.onmessage({ data: m }); return out.slice(); };
    const pump = (quanta) => { const L = new Float32Array(128), R = new Float32Array(128); for (let i = 0; i < quanta; i++) proc.process([], [[L, R]]); return L; };
    return { calls, out, send, pump };
}

function p2aWorklet() {
    const A = p2aAbi();
    const sp = p2aWorkletRig(A, 'sidplay');
    assert.equal(sp.send({ type: 'play' })[0].code, 20, 'before init');
    assert.deepEqual(sp.send({ type: 'init', bytes: new Uint8Array(1), engine: 'sidplay', roms: null })[0], { type: 'ready', engine: 'sidplay', abi: 1 });
    assert.deepEqual(sp.send({ type: 'stop' }), [], 'stop before load does nothing');
    sp.send({ type: 'mute', sid: 0, voice: 2, mute: true });
    sp.calls.length = 0;
    const loaded = sp.send({ type: 'load', id: 1, bytes: new Uint8Array(8), ctl: [[8, 1000]], play: true });
    assert.deepEqual(sp.calls.slice(0, 5), ['ctl 8 1000', 'load', 'select 1', 'mute 0 2 1', 'playing 1']);
    assert.deepEqual([loaded[0].type, loaded[0].ok, loaded[0].id], ['loaded', true, 1]); assert.equal(loaded[1].type, 'snap');
    sp.calls.length = 0; sp.out.length = 0;
    sp.pump(400);
    const ended = sp.out.filter((m) => m.type === 'ended');
    assert.equal(ended.length, 1, 'ended once with loop off');
    assert.ok(sp.calls.includes('playing 0'));
    sp.calls.length = 0; sp.pump(8);
    assert.ok(!sp.calls.some((c) => c.startsWith('render')), 'sidplay is idle after the end');
    sp.send({ type: 'loop', on: true }); sp.send({ type: 'play' });
    sp.out.length = 0; sp.calls.length = 0; sp.pump(400);
    assert.equal(sp.out.filter((m) => m.type === 'ended').length, 0, 'loop on never ends');
    assert.ok(sp.calls.filter((c) => c === 'select 1').length >= 1, 'gapless re-select');
    sp.send({ type: 'stop' });
    assert.ok(sp.calls.includes('playing 0'));

    // After a failed load edits answer error 20; a good load clears it. Before the first load they stay silent.
    const lf = p2aWorkletRig(A, 'goat');
    lf.send({ type: 'init', bytes: new Uint8Array(1), engine: 'goat' });
    assert.deepEqual(lf.send({ type: 'cells', list: Uint8Array.of(0, 0, 0x90, 1, 0, 0) }), [], 'edit before the first load is dropped silently');
    lf.calls.failLoad = new A.SdError(A.ERR.ARG, 'bad song');
    const bad = lf.send({ type: 'load', id: 7, bytes: new Uint8Array(8) })[0];
    assert.deepEqual([bad.type, bad.ok, bad.code], ['loaded', false, 30]);
    for (const type of ['cells', 'order', 'tables', 'instrument', 'play', 'noteOn']) {
        const r = lf.send({ type, id: 5, list: Uint8Array.of(0, 0, 0, 0), record: new Uint8Array(4), key: 'k' });
        assert.deepEqual([r.length, r[0] && r[0].type, r[0] && r[0].code, r[0] && r[0].op], [1, 'error', 20, type], 'after a failed load: ' + type);
    }
    assert.ok(!lf.calls.some((c) => c.startsWith('cell ')), 'the dropped edit never reaches the engine');
    lf.calls.failLoad = null;
    assert.equal(lf.send({ type: 'load', id: 8, bytes: new Uint8Array(8) })[0].ok, true);
    assert.ok(!lf.send({ type: 'cells', list: Uint8Array.of(0, 0, 0x90, 1, 0, 0) }).some((m) => m.type === 'error'), 'a good load clears the flag');

    // Plan 1 engines return the full frame count at a natural end and only flag isEnded(); that must still end or loop.
    const fe = p2aWorkletRig(A, 'sidplay', true);
    fe.send({ type: 'init', bytes: new Uint8Array(1), engine: 'sidplay', roms: null });
    fe.send({ type: 'load', id: 1, bytes: new Uint8Array(8), ctl: [[8, 1000]], play: true });
    fe.out.length = 0; fe.pump(400);
    assert.equal(fe.out.filter((m) => m.type === 'ended').length, 1, 'full-frame natural end ends once with loop off');
    fe.send({ type: 'loop', on: true }); fe.send({ type: 'play' });
    fe.out.length = 0; fe.calls.length = 0; fe.pump(400);
    assert.equal(fe.out.filter((m) => m.type === 'ended').length, 0, 'full-frame end loops with loop on');
    assert.ok(fe.calls.filter((c) => c === 'select 1').length >= 1, 'full-frame end re-selects gaplessly');

    const gt = p2aWorkletRig(A, 'goat');
    gt.calls.stateReads = 0;
    gt.send({ type: 'init', bytes: new Uint8Array(1), engine: 'goat' });
    assert.deepEqual(gt.send({ type: 'noteOn', key: 'kb:KeyZ', voice: 0, note: 0x90, instr: 1 }), [], 'jam before load ignored');
    gt.send({ type: 'load', id: 2, bytes: new Uint8Array(8), subtune: 1, position: { order: 3, row: 4 }, play: true });
    assert.ok(gt.calls.includes('loadSong') && gt.calls.includes('select 1') && gt.calls.includes('playSong 1 3 4'));
    gt.send({ type: 'cells', list: Uint8Array.of(0, 1, 0x90, 1, 0, 0, 2, 3, 0xBD, 0, 15, 6) });
    assert.ok(gt.calls.includes('cell 0,1,144,1,0,0') && gt.calls.includes('cell 2,3,189,0,15,6'));
    gt.send({ type: 'tables', list: Uint8Array.of(0, 0, 0x41, 0) }); assert.ok(gt.calls.includes('table 0,0,65,0'));
    gt.send({ type: 'order', subtune: 0, voice: 1, list: Uint8Array.of(1, 2), restart: 1 }); assert.ok(gt.calls.includes('order 0 1 1,2 1'));
    gt.send({ type: 'stop' }); gt.calls.length = 0;
    gt.send({ type: 'noteOn', key: 'kb:KeyZ', voice: 0, note: 0x90, instr: 1 });
    gt.send({ type: 'noteOn', key: 'midi:60', voice: 0, note: 0x91, instr: 1 });
    gt.send({ type: 'noteOff', key: 'kb:KeyZ' });
    assert.ok(!gt.calls.includes('release 0'), 'a replaced key does not release the voice');
    gt.send({ type: 'noteOff', key: 'midi:60' }); assert.ok(gt.calls.includes('release 0'));
    gt.calls.length = 0; gt.pump(Math.ceil(44100 * 3 / 128) + 20);
    const renders = gt.calls.filter((c) => c.startsWith('render')).length;
    assert.ok(gt.calls.stateReads < renders * 0.6, 'goat state is read about every second chunk, not every chunk: ' + gt.calls.stateReads + '/' + renders);
    assert.ok(renders >= 258 && renders <= 262, 'about 3 s tail then silence: ' + renders);
    const saved = gt.send({ type: 'save', id: 9 })[0];
    assert.deepEqual([saved.type, saved.id, Array.from(new Uint8Array(saved.bytes))], ['saved', 9, [1, 2, 3]]);
    const snap = gt.send({ type: 'playSong', subtune: 0, order: 0, row: 0 })[0];
    assert.deepEqual([snap.type, snap.playing, snap.clock, snap.sids, snap.regs.length, snap.goat.tempo], ['snap', true, 1, 1, 96, 6]);
    {
        const orig = Float32Array.prototype.subarray; let views = 0;
        Float32Array.prototype.subarray = function (...a) { views++; return orig.apply(this, a); };
        try { gt.pump(40); } finally { Float32Array.prototype.subarray = orig; }
        assert.equal(views, 0, 'process() creates no typed-array views');
    }
    gt.send({ type: 'close' }); assert.ok(gt.calls.includes('destroy'));
}

async function p2aHost() {
    const M = p2aM(), A = p2aAbi();
    const fetched = [], posted = [];
    let node = null;
    const files = { '/js/vendor/sid/goat.wasm': p2aWasm('goat') };
    class FakeNode { constructor(ctx, name, opts) { assert.equal(name, 'aurago-sid'); assert.deepEqual(opts.outputChannelCount, [2]); node = this;
        this.port = { postMessage: (m) => posted.push(m), onmessage: null }; } connect() {} disconnect() {} }
    const audioParam = { value: 1 };
    const ctx = { createGain: () => ({ gain: audioParam, connect() {}, disconnect() {} }), createAnalyser: () => ({ fftSize: 0, connect() {}, disconnect() {} }),
        destination: {}, audioWorklet: { addModule: async (u) => { fetched.push('module ' + u); } },
        createBuffer: (ch, len, rate) => { const d = [new Float32Array(len), new Float32Array(len)]; return { length: len, sampleRate: rate, getChannelData: (i) => d[i] }; } };
    const wposted = [];
    const workers = []; let hold = false; // hold: a render request is never answered
    class FakeWorker { constructor(u) { this.url = u; workers.push(this); }
        postMessage(m) { wposted.push(m); setImmediate(() => { const r = (d) => this.onmessage && this.onmessage({ data: d });
            if (hold && m.type === 'render') return;
            if (m.type === 'init') r({ type: 'ready' }); else if (m.type === 'engine') r({ type: 'engineReady', engine: m.engine });
            else if (m.type === 'render') r({ type: 'rendered', id: m.id, wav: new ArrayBuffer(44), frames: 0, rate: 44100, info: {} }); }); }
        terminate() {} }
    const saved = {};
    const g = { Worker: FakeWorker, AuraLazyAssets: { versionedURL: (u) => u + '?v=t' }, AudioWorkletNode: FakeNode, SynthStudioSidAbi: A, SynthStudioSidModel: M,
        fetch: async (u) => { const path = u.replace(/\?v=t$/, ''); fetched.push(path);
            if (path.endsWith('index.json')) return { ok: false, status: 404 };
            if (path.endsWith('demos.json')) return { ok: true, json: async () => [{ id: 'jingle' }] };
            const b = files[path]; return b ? { ok: true, arrayBuffer: async () => b.slice().buffer } : { ok: false, status: 404 }; } };
    for (const k of Object.keys(g)) { saved[k] = Object.getOwnPropertyDescriptor(globalThis, k); globalThis[k] = g[k]; }
    try {
        const H = loadUmd('ui/js/desktop/apps/synth-studio-sid-host.js');
        assert.equal(H.RATE, 44100); assert.equal(H.ASSETS.engines.goatexport, '/js/vendor/sid/goatexport.wasm');
        assert.equal(H.versioned('/a.js'), '/a.js?v=t');
        assert.equal(await H.hvscIndex(), null); assert.deepEqual(await H.demos(), [{ id: 'jingle' }]);
        assert.deepEqual(Array.from(await H.fetchBytes('/js/vendor/sid/goat.wasm')).slice(0, 4), [0, 97, 115, 109]);
        const errors = [];
        const live = H.live(ctx, { engine: 'goat', onError: (c) => errors.push(c) });
        const loadP = live.load(M.serialize(M.emptySong()), { play: false, subtune: 0 });
        await new Promise((r) => setTimeout(r, 50));
        assert.ok(node, 'worklet node created');
        assert.deepEqual(fetched.filter((f) => f.startsWith('module')), ['module /js/desktop/apps/synth-studio-sid-abi.js?v=t', 'module /js/desktop/apps/synth-studio-sid-worklet.js?v=t']);
        assert.equal(posted[0].type, 'init'); assert.equal(posted[0].engine, 'goat'); assert.equal(posted[0].roms, null);
        assert.ok(!fetched.some((f) => f.includes('goatexport')), 'goatexport is not fetched for a live engine');
        assert.equal(posted[1].type, 'load');
        node.port.onmessage({ data: { type: 'ready', engine: 'goat', abi: 1 } });
        await live.ready;
        node.port.onmessage({ data: { type: 'loaded', id: posted[1].id, ok: true, info: { subtunes: 1 } } });
        assert.deepEqual(await loadP, { subtunes: 1 });
        node.port.onmessage({ data: { type: 'snap', playing: true, subtune: 0, goat: { voices: [{ order: 2, row: 7 }, {}, {}] } } });
        const ed = M.createEditor(M.emptySong());
        posted.length = 0;
        live.applySync(ed.apply({ type: 'cells', cells: [{ pattern: 0, row: 1, note: 0x90 }] })[0], ed);
        assert.equal(posted[0].type, 'cells'); assert.ok(posted[0].list instanceof Uint8Array);
        const reloadP = live.applySync({ type: 'reload' }, ed);
        assert.deepEqual([posted[1].type, posted[1].subtune, posted[1].position.order, posted[1].position.row, posted[1].play], ['load', 0, 2, 7, true]);
        node.port.onmessage({ data: { type: 'loaded', id: posted[1].id, ok: false, code: 30, engineCode: -3, message: 'bad' } });
        await assert.rejects(reloadP, (e) => e.code === 30 && e.engineCode === -3);
        const saveP = live.saveSong();
        node.port.onmessage({ data: { type: 'saved', id: posted[posted.length - 1].id, bytes: Uint8Array.of(7).buffer } });
        assert.deepEqual(Array.from(await saveP), [7]);
        live.noteOn('kb:KeyZ', 0, 0x90, 1); live.noteOff('kb:KeyZ'); live.mute(0, 1, true); live.setLoop(true); live.setVolume(2);
        assert.deepEqual(posted.slice(-4).map((m) => m.type), ['noteOn', 'noteOff', 'mute', 'loop']); assert.equal(audioParam.value, 1);
        // Deviation: the host normalises GoatTracker songs (legacy GTS2-4/GTS!) to GTS5 before they reach the engine.
        posted.length = 0;
        const legacyP = live.load(p2aGts2(), { play: false });
        assert.equal(posted.length, 1); assert.equal(posted[0].type, 'load');
        assert.equal(String.fromCharCode(...new Uint8Array(posted[0].bytes, 0, 4)), 'GTS5');
        node.port.onmessage({ data: { type: 'loaded', id: posted[0].id, ok: true, info: { subtunes: 1 } } });
        await legacyP;
        posted.length = 0;
        await assert.rejects(live.load(p2aBytes('GTS4', [1, 2, 3]), { play: false }), (e) => e && e.name === 'SidModelError');
        assert.equal(posted.length, 0, 'nothing is posted for a rejected song');

        // a rejected load must not leave playing set: a later reload would auto-play
        posted.length = 0;
        const badLoad = live.load(M.serialize(M.emptySong()), { play: true });
        node.port.onmessage({ data: { type: 'loaded', id: posted[0].id, ok: false, code: 30, engineCode: -3, message: 'bad' } });
        await assert.rejects(badLoad, (e) => e.code === 30 && e.engineCode === -3 && e.op === 'load');
        posted.length = 0;
        const reload2 = live.applySync({ type: 'reload' }, ed);
        assert.equal(posted[0].play, false, 'reload after a rejected load does not auto-play');
        node.port.onmessage({ data: { type: 'loaded', id: posted[0].id, ok: true, info: {} } });
        await reload2;

        // the goat multiplier reaches Model.parse: from options.ctl, then from the last ctl list given to the engine
        const gts1 = p2aGts1(), by = (m) => Array.from(M.serialize(m === undefined ? M.parse(gts1) : M.parse(gts1, { multiplier: m })));
        assert.notDeepEqual(by(3), by(), 'the fixture depends on the multiplier');
        posted.length = 0;
        const mp = live.load(gts1, { play: false, ctl: [[9, 3]] });
        assert.deepEqual(Array.from(new Uint8Array(posted[0].bytes)), by(3));
        node.port.onmessage({ data: { type: 'loaded', id: posted[0].id, ok: true, info: {} } }); await mp;
        live.setCtls([[9, 2]]); posted.length = 0;
        const mp2 = live.load(gts1, { play: false });
        assert.deepEqual(Array.from(new Uint8Array(posted[0].bytes)), by(2), 'the remembered multiplier is used');
        node.port.onmessage({ data: { type: 'loaded', id: posted[0].id, ok: true, info: {} } }); await mp2;

        live.close();
        await assert.rejects(live.info(), (e) => e.code === 20 && e.engineCode === 0 && e.op === 'info');

        // a crash rejects pending requests with code 21
        const live2 = H.live(ctx, { engine: 'goat', onCrash: () => {} });
        await new Promise((r) => setTimeout(r, 50));
        node.port.onmessage({ data: { type: 'ready', engine: 'goat', abi: 1 } });
        const pend = live2.info();
        node.port.onmessage({ data: { type: 'crash', message: 'trap' } });
        await assert.rejects(pend, (e) => e.code === 21 && e.engineCode === 0 && e.op === 'crash');
        live2.close();

        const rend = H.renderer();
        await rend.render({ engine: 'goat', bytes: p2aGts1(), lengthMs: 100 });
        const rmsg = wposted.find((m) => m.type === 'render');
        assert.equal(String.fromCharCode(...new Uint8Array(rmsg.bytes, 0, 4)), 'GTS5');
        wposted.length = 0;
        await assert.rejects(rend.render({ engine: 'goat', bytes: p2aBytes('GTS3', [9]), lengthMs: 100 }), (e) => e && e.name === 'SidModelError');
        await assert.rejects(rend.songLength({ bytes: p2aBytes('GTS5', [9]), subtune: 0, settings: {} }), (e) => e && e.name === 'SidModelError');
        assert.deepEqual(wposted.filter((m) => m.type !== 'engine'), [], 'nothing is posted for a rejected song');
        // teardown errors carry code, engineCode and op (worker error and onmessageerror 21; closed 20)
        const goatReq = { engine: 'goat', bytes: M.serialize(M.emptySong()), lengthMs: 100 };
        const shaped = (code, op) => (e) => e && e.code === code && e.engineCode === 0 && e.op === op;
        hold = true;
        const t1 = rend.render(goatReq); await new Promise((r) => setTimeout(r, 30));
        workers[workers.length - 1].onerror({ message: 'boom' });
        await assert.rejects(t1, shaped(21, 'worker'));
        const t2 = rend.render(goatReq); await new Promise((r) => setTimeout(r, 30));
        assert.equal(typeof workers[workers.length - 1].onmessageerror, 'function', 'onmessageerror is set');
        workers[workers.length - 1].onmessageerror({});
        await assert.rejects(t2, shaped(21, 'worker'));
        const t3 = rend.render(goatReq); await new Promise((r) => setTimeout(r, 30));
        rend.close();
        await assert.rejects(t3, shaped(20, 'close'));
        hold = false;
        rend.close();

        const wav = new Uint8Array(44 + 8); const dv = new DataView(wav.buffer);
        dv.setUint32(24, 44100, true); dv.setInt16(44, 16384, true); dv.setInt16(46, -32768, true);
        const buf = H.wavToBuffer(ctx, wav);
        assert.equal(buf.length, 2); assert.equal(buf.getChannelData(0)[0], 0.5); assert.equal(buf.getChannelData(1)[0], -1);
    } finally {
        for (const k of Object.keys(g)) { if (saved[k]) Object.defineProperty(globalThis, k, saved[k]); else delete globalThis[k]; }
    }
}

function p2aFakeIdb() {
    const stores = new Map();
    const req = (fn) => { const r = {}; setImmediate(() => { r.result = fn(); if (r.onsuccess) r.onsuccess(); }); return r; };
    const dbs = [];
    return { dbs, open: () => { const r = {}; setImmediate(() => {
        r.result = { close() { this.closed = true; }, objectStoreNames: { contains: (n) => stores.has(n) }, createObjectStore: (n) => stores.set(n, new Map()),
            transaction: (n) => { const s = stores.get(n); const tx = {}; const store = {
                put: (v, k) => req(() => { s.set(k, v); setImmediate(() => tx.oncomplete && tx.oncomplete()); }),
                get: (k) => { const r2 = { result: s.get(k) }; setImmediate(() => tx.oncomplete && tx.oncomplete()); return r2; },
                delete: (k) => { s.delete(k); setImmediate(() => tx.oncomplete && tx.oncomplete()); return { result: undefined }; } };
                tx.objectStore = () => store; return tx; } };
        dbs.push(r.result);
        if (r.onupgradeneeded) r.onupgradeneeded(); if (r.onsuccess) r.onsuccess(); }); return r; } };
}

async function p2aFiles() {
    const calls = [], storage = new Map(), dialogs = [], apis = [];
    const trackerInstance = { pickOpen: async (q) => { calls.push(['pickOpen', q]); return null; }, pickSave: async () => 'Documents/x.sng',
        read: async (p) => Uint8Array.of(1), write: async (p) => ({ path: p, version: 'v1' }), upload: async () => null, download: () => calls.push(['download']),
        siblings: () => { throw new Error('not reused'); } };
    const saved = {};
    const g = { SynthStudioTrackerFiles: { create: (o) => { calls.push(['trackerCreate', o]); return trackerInstance; } },
        localStorage: { getItem: (k) => (storage.has(k) ? storage.get(k) : null), setItem: (k, v) => storage.set(k, String(v)), removeItem: (k) => storage.delete(k) },
        indexedDB: p2aFakeIdb() };
    for (const k of Object.keys(g)) { saved[k] = Object.getOwnPropertyDescriptor(globalThis, k); globalThis[k] = g[k]; }
    try {
        const F = loadUmd('ui/js/desktop/apps/synth-studio-sid-files.js');
        assert.deepEqual([F.DB_NAME, F.STORE, F.DRAFT_MAX, F.RECENT_KEY, F.RECENT_MAX, F.READ_MAX, F.FOLDER],
            ['aurago-synth-sid', 'drafts', 1048576, 'aurago:synth-studio:sid-recent', 20, 1048576, 'Documents/Synth Studio']);
        const ctx = { openFileDialog: async (o) => { dialogs.push(o); return { canceled: false, path: 'Documents/Synth Studio/HVSC', folder: { path: 'Documents/Synth Studio/HVSC', name: 'HVSC' } }; },
            api: async (u) => { apis.push(u); return { status: 'ok', files: [{ name: 'A.sid', path: 'D/A.sid', type: 'file' }, { name: 'Sub', path: 'D/Sub', type: 'directory' }, { name: 'B', path: 'D/B', is_dir: true }] }; } };
        const files = F.create({ ctx, signal: null });
        assert.equal(calls[0][0], 'trackerCreate'); assert.equal(calls[0][1].ctx, ctx);
        await files.pickOpen({ extensions: ['sng'] }); assert.deepEqual(calls[1], ['pickOpen', { extensions: ['sng'] }]);
        assert.deepEqual(await files.write('Documents/x.sng', Uint8Array.of(1)), { path: 'Documents/x.sng', version: 'v1' });
        assert.equal(await files.pickFolder({ title: 'HVSC' }), 'Documents/Synth Studio/HVSC');
        assert.deepEqual(dialogs[0], { mode: 'select-folder', initialPath: 'Documents/Synth Studio', title: 'HVSC' });
        assert.deepEqual(await files.list('D'), [{ name: 'A.sid', path: 'D/A.sid', isDir: false }, { name: 'Sub', path: 'D/Sub', isDir: true }, { name: 'B', path: 'D/B', isDir: true }]);
        assert.equal(apis[0], '/api/desktop/files?path=D');
        assert.equal(typeof files.siblings, 'undefined', 'only the six reused methods');

        assert.equal(await files.drafts.save('w1', { bytes: new Uint8Array(1048577), name: 'big', settings: {} }), false);
        assert.equal(await files.drafts.save('w1', { bytes: new ArrayBuffer(2 * 1048576), name: 'big', settings: {} }), false, 'a 2 MiB ArrayBuffer is too big');
        assert.equal(await files.drafts.save('w1', { bytes: Uint8Array.of(9, 8).buffer, name: 'ab', settings: {} }), true, 'a small ArrayBuffer is stored');
        assert.equal(await files.drafts.save('w1', { bytes: Uint8Array.of(9, 8), name: 'song.sng', settings: { model: 2 } }), true);
        const d = await files.drafts.load('w1');
        assert.deepEqual([Array.from(d.bytes), d.name, d.settings.model, typeof d.savedAt], [[9, 8], 'song.sng', 2, 'number']);
        assert.equal(await files.drafts.load('none'), null);
        await files.drafts.clear('w1'); assert.equal(await files.drafts.load('w1'), null);

        for (let i = 0; i < 22; i++) files.recent.add('D/' + i + '.sid');
        files.recent.add('D/3.sid', 'Three');
        const rec = files.recent.list();
        assert.equal(rec.length, 20); assert.deepEqual([rec[0].path, rec[0].name], ['D/3.sid', 'Three']);
        files.recent.clear(); assert.deepEqual(files.recent.list(), []);

        const listeners = {}, ds = {};
        const el = { dataset: ds, addEventListener: (t, fn) => { listeners[t] = fn; }, contains: () => false };
        const off = files.onDrop(el, () => {});
        listeners.dragover({ dataTransfer: { types: ['Files'] }, preventDefault() {} });
        assert.equal(ds.sdDrop, '1');
        off(); assert.equal(ds.sdDrop, undefined);

        // onDrop adds one abort listener to the caller's signal and off() removes that same listener
        const sig = { added: [], removed: [], addEventListener(t, fn) { this.added.push([t, fn]); }, removeEventListener(t, fn) { this.removed.push([t, fn]); } };
        const files2 = F.create({ ctx, signal: sig });
        files2.onDrop({ dataset: {}, addEventListener() {}, contains: () => false }, () => {})();
        assert.equal(sig.added.length, 1); assert.deepEqual(sig.removed, sig.added);

        // IndexedDB: onversionchange closes the handle and forgets it; a late open after onblocked is closed
        const idb = globalThis.indexedDB;
        assert.equal(typeof idb.dbs[0].onversionchange, 'function');
        idb.dbs[0].onversionchange(); assert.equal(idb.dbs[0].closed, true);
        const before = idb.dbs.length;
        assert.equal(await files.drafts.save('w2', { bytes: Uint8Array.of(1), name: 'n', settings: {} }), true);
        assert.equal(idb.dbs.length, before + 1, 'a later open reopens the database');
        idb.dbs[idb.dbs.length - 1].onversionchange();
        let late = null;
        globalThis.indexedDB = { open: () => { const r = {}; setImmediate(() => { r.onblocked(); setImmediate(() => { late = { close() { this.closed = true; } }; r.result = late; r.onsuccess(); }); }); return r; } };
        assert.equal(await files.drafts.load('x'), null);
        await new Promise((r) => setTimeout(r, 20));
        assert.equal(late && late.closed, true, 'a handle that arrives after onblocked is closed');
    } finally {
        for (const k of Object.keys(g)) { if (saved[k]) Object.defineProperty(globalThis, k, saved[k]); else delete globalThis[k]; }
    }
}

async function p2aRuntime() {
    p2aModelCore();
    p2aModelExtras();
    p2aEditor();
    p2aOracle();
    p2aWorker();
    p2aWorklet();
    await p2aHost();
    await p2aFiles();
    // p2aRuntime: end of calls
}
// ==== end p2aRuntime ====

// ---- plan 2b: editor UI (p2bWiring) ----
// Own helpers: modules load through new Function in this realm, with a sandbox as globalThis/window/self.
async function p2bHelpers() {
  const assert = (await import('node:assert/strict')).default;
  const fs = await import('node:fs');
  const base = new URL('../', import.meta.url);
  const rd = p => fs.readFileSync(new URL(p, base), 'utf8').replace(/\r\n/g, '\n');
  const exists = p => fs.existsSync(new URL(p, base));
  const load = (p, sandbox) => {
    new Function('globalThis', 'window', 'self', 'module', rd(p)).call(sandbox, sandbox, sandbox, sandbox, undefined);
    return sandbox;
  };
  const plain = x => JSON.parse(JSON.stringify(x));
  return { assert, fs, rd, exists, load, plain };
}

function p2bKeys(h) {
  const { assert, plain } = h;
  const g = {};
  h.load('ui/js/desktop/apps/synth-studio-sid-model.js', g);
  h.load('ui/js/desktop/apps/synth-studio-sid-keys.js', g);
  const M = g.SynthStudioSidModel, K = g.SynthStudioSidKeys;
  assert.ok(M && K, 'model and keys load');
  for (const k of ['FIRST', 'LAST', 'REST', 'KEYOFF', 'KEYON']) assert.equal(K.NOTE[k], M.NOTE[k], 'NOTE.' + k + ' mirrors the model');
  for (const k of ['REPEAT', 'TRANSDOWN', 'TRANSUP']) assert.equal(K.ORDER[k], M.ORDER[k], 'ORDER.' + k + ' mirrors the model');
  assert.equal(K.MAX_ROWS, M.LIMITS.rows);
  assert.equal(K.ORDER_MAX, M.LIMITS.orderEntries);
  for (const code of K.NOTE_KEYS) assert.notEqual(M.noteForKey(code, 3), null, code + ' is a note key in the model');
  // Cells.
  assert.deepEqual(plain(K.cellText([0xBD, 0, 0, 0])), { note: M.noteName(0xBD), instr: '..', cmd: '.', data: '..' });
  assert.deepEqual(plain(K.cellText([0x84, 1, 0xF, 6])), { note: M.noteName(0x84), instr: '01', cmd: 'F', data: '06' });
  assert.deepEqual(K.writeNote([0xBD, 0, 3, 4], 0x84, 7), [0x84, 7, 3, 4], 'a real note takes the current instrument');
  assert.deepEqual(K.writeNote([0x84, 7, 0, 0], 0xBE, 2), [0xBE, 7, 0, 0], 'key off keeps the instrument');
  assert.deepEqual(K.writeHex([0x84, 0, 0, 0], 'instr', 0, 3), [0x84, 0x30, 0, 0]);
  assert.deepEqual(K.writeHex([0x84, 0x30, 0, 0], 'instr', 1, 15), [0x84, 0x3F, 0, 0]);
  assert.equal(K.writeHex([0x84, 0x3F, 0, 0], 'instr', 0, 4), null, 'instrument 4F does not exist');
  assert.deepEqual(K.writeHex([0x84, 1, 0, 0x12], 'data', 1, 0xA), [0x84, 1, 0, 0x1A]);
  assert.deepEqual(K.writeHex([0x84, 1, 0, 0], 'cmd', 0, 0xF), [0x84, 1, 0xF, 0]);
  assert.deepEqual(K.clearField([0x84, 1, 0xF, 6], 'note'), [0xBD, 0, 0xF, 6]);
  assert.deepEqual(K.clearField([0x84, 1, 0xF, 6], 'data'), [0x84, 1, 0, 0]);
  assert.equal(K.transposeNote(0xBC, 1), 0xBC, 'G#7 cannot go higher');
  assert.equal(K.transposeNote(0xBE, 1), 0xBE, 'key off is not transposed');
  assert.deepEqual(plain(K.stepCursor('data', 1, 0, 1)), { field: 'note', digit: 0, voice: 1 });
  assert.deepEqual(plain(K.stepCursor('note', 0, 0, -1)), { field: 'note', digit: 0, voice: 0 });
  // Order lists.
  for (const [b, label] of [[0x0A, '0A'], [0xD0, 'R1'], [0xDF, 'R0'], [0xF0, '+0'], [0xF2, '+2'], [0xEF, '-1'], [0xE0, '-10']]) {
    assert.equal(K.orderLabel(b), label, 'label of ' + b);
    assert.equal(K.parseOrderValue(label), b, 'parse of ' + label);
  }
  assert.equal(K.parseOrderValue('ff'), -1);
  assert.equal(K.parseOrderValue('zz'), -1);
  assert.equal(K.bumpOrder(0xCF, 1), 0xCF);
  assert.equal(K.bumpOrder(0xDF, 1), 0xDF);
  assert.equal(K.bumpOrder(0xE0, -1), 0xE0);
  const ins = K.insertEntry(Uint8Array.from([1, 2, 3]), 1, 1, 9);
  assert.deepEqual([...ins.list], [1, 9, 2, 3]);
  assert.equal(ins.restart, 2, 'restart keeps pointing at its entry');
  assert.equal(K.insertEntry(new Uint8Array(254), 0, 0, 1), null, 'order lists hold 254 entries');
  const del = K.deleteEntry(Uint8Array.from([1, 9, 2, 3]), 3, 1);
  assert.deepEqual([...del.list], [1, 2, 3]);
  assert.equal(del.restart, 2);
  assert.equal(K.deleteEntry(Uint8Array.from([5]), 0, 0), null, 'the last entry stays');
  // Deviation (plan 2a model grammar): helpers never build a list the model rejects.
  assert.equal(K.orderValid(Uint8Array.from([0xF2, 0xD3, 7, 0xE5, 8])), true);
  assert.equal(K.orderValid(Uint8Array.from([7, 0xF2])), false, 'a list must not end on a bare prefix');
  assert.equal(K.orderValid(Uint8Array.from([0xF2, 0xE5, 7])), false, 'two transposes in a row');
  assert.equal(K.insertEntry(Uint8Array.from([0xF1, 3]), 0, 1, 0xF2), null, 'a second transpose before the pattern is invalid');
  assert.equal(K.insertEntry(Uint8Array.from([3, 4]), 0, 2, 0xF2), null, 'a trailing bare prefix is invalid');
  assert.deepEqual([...K.insertEntry(Uint8Array.from([3, 4]), 1, 1, 0xF2).list], [3, 0xF2, 4]);
  assert.equal(K.deleteEntry(Uint8Array.from([3, 0xF2, 4]), 0, 2), null, 'deleting the pattern behind a prefix is invalid');
  assert.deepEqual([...K.deleteEntry(Uint8Array.from([3, 0xF2, 4]), 0, 1).list], [3, 4]);
  assert.equal(K.setEntry(Uint8Array.from([3, 4]), 1, 0xF2), null, 'a bare prefix at the end is invalid');
  assert.deepEqual([...K.setEntry(Uint8Array.from([3, 4]), 1, 9)], [3, 9]);
  // Keys.
  const ka = (code, key, mods, field) => plain(K.keyAction(code, key, mods || {}, { field: field || 'note' }));
  assert.deepEqual(ka('KeyZ', 'z'), { type: 'note', key: 'KeyZ' });
  assert.deepEqual(ka('Enter', 'Enter'), { type: 'special', note: 0xBE });
  assert.deepEqual(ka('Enter', 'Enter', { shift: true }), { type: 'special', note: 0xBF });
  assert.deepEqual(ka('KeyA', 'a', {}, 'instr'), { type: 'hex', value: 10 });
  assert.deepEqual(ka('KeyZ', 'z', { ctrl: true }), { type: 'undo' });
  assert.equal(K.keyAction('Digit8', '8', { alt: true }, { field: 'note' }), null, 'Alt+digit belongs to Synth Studio');
  assert.deepEqual(ka('End', 'End'), { type: 'row', row: -1, select: false });
  // Blocks on an empty song.
  const s = M.emptySong();
  s.patterns[0].set([0x84, 1, 0, 0], 0);
  s.patterns[1].set([0x90, 2, 0, 0], 0);
  const clip = K.copyBlock(s, [0, 1, 2], { row0: 0, voice0: 0, row1: 0, voice1: 1 });
  assert.deepEqual(plain(clip), { rows: 1, cols: 2, cells: [[0x84, 1, 0, 0], [0x90, 2, 0, 0]] });
  assert.deepEqual(plain(K.pasteCells(s, clip, [0, 1, 2], 4, 1)), [
    { pattern: 1, row: 4, note: 0x84, instr: 1, cmd: 0, data: 0 }, { pattern: 2, row: 4, note: 0x90, instr: 2, cmd: 0, data: 0 }]);
  assert.deepEqual(plain(K.transposeCells(s, [0, 1, 2], { row0: 0, voice0: 0, row1: 0, voice1: 2 }, 12)), [
    { pattern: 0, row: 0, note: 0x90 }, { pattern: 1, row: 0, note: 0x9C }]);
  assert.equal(K.errorKey({ code: 'no_free_command' }), 'sd_err_no_free_command');
  assert.equal(K.errorKey(new Error('x')), 'sd_err_edit');
}

function p2bEditor(h) {
  const { assert, rd } = h;
  const src = rd('ui/js/desktop/apps/synth-studio-sid-editor.js');
  assert.ok(src.split('\n').length < 800, 'the editor stays under 800 lines');
  const sandbox = {};
  h.load('ui/js/desktop/apps/synth-studio-sid-editor.js', sandbox);
  assert.equal(typeof (sandbox.SynthStudioSidEditor && sandbox.SynthStudioSidEditor.create), 'function', 'SynthStudioSidEditor.create');
  for (const a of ['play-song', 'play-pattern', 'play-cursor', 'stop', 'record', 'octave-up', 'octave-down', 'undo', 'redo', 'follow', 'midi']) {
    assert.ok(src.includes("'" + a + "'"), 'transport action ' + a);
  }
  for (const attr of ['data-sd-subtune', 'data-sd-pos="', 'data-sd-tempo', 'data-sd-octave', 'data-sd-step', 'data-sd-clock', 'data-sd-model',
    'data-sd-volume', 'data-sd-curinstr', 'data-sd-orders="', 'data-sd-order="', 'data-sd-cell', 'data-sd-mute="', 'data-sd-solo="',
    'data-sd-gate="', 'data-sd-side', 'data-sd-popover']) {
    assert.ok(src.includes(attr), 'editor DOM contract ' + attr);
  }
  assert.ok(src.includes("'aurago:synth-studio:sid-editor:1'"), 'editor prefs key');
}

function p2bPanel(h) {
  const { assert, rd } = h;
  const src = rd('ui/js/desktop/apps/synth-studio-sid.js');
  assert.ok(src.split('\n').length < 800, 'the panel stays under 800 lines');
  const sandbox = {};
  h.load('ui/js/desktop/apps/synth-studio-sid.js', sandbox);
  assert.equal(typeof (sandbox.SynthStudioSid && sandbox.SynthStudioSid.create), 'function', 'SynthStudioSid.create');
  for (const a of ['new', 'open', 'save', 'save-as', 'upload', 'download', 'export-sid', 'export-prg', 'export-wav', 'view-editor', 'view-player']) {
    assert.ok(src.includes("'" + a + "'"), 'toolbar action ' + a);
  }
  for (const attr of ['data-sd-ready', 'data-sd-state="', 'data-sd-view="', 'data-sd-peak="', 'data-sd-banner', 'data-sd-retry', 'data-sd-actions',
    'data-sd-dirty', 'data-sd-docstate', 'data-sd-viewhost="', 'data-sd-drawer', 'data-sd-drawertabs', 'data-sd-drawerbody']) {
    assert.ok(src.includes(attr), 'panel DOM contract ' + attr);
  }
  assert.ok(src.includes("ask(tr('mode_sid'), tr('sd_close_confirm'))"), 'guardClose asks with mode_sid and sd_close_confirm');
  assert.ok(src.includes("'aurago:synth-studio:sid-ui:1'"), 'panel prefs key');
  assert.ok(src.includes("ensureLive('goat', { owner: 'editor' })"), 'the editor owns one goat engine');
  assert.ok(src.includes('setTimeout(saveDraftNow, 1500)'), 'drafts are debounced by 1500 ms');
}

function p2bCss(h) {
  const { assert, rd } = h;
  const css = rd('ui/css/desktop-app-synth-studio-sid.css');
  // one :has() rule in here made every text change on the desktop restyle all elements (175 ms)
  assert.ok(!css.includes(':has('), 'SID CSS uses state classes instead of :has()');
  const heads = ['/* ---- plan 2b: editor ---- */', '/* ---- plan 3: instruments, tables, registers ---- */', '/* ---- plan 4: player ---- */', '/* ---- plan 6: menus ---- */'];
  let last = -1;
  for (const s of heads) { const i = css.indexOf(s); assert.ok(i > last, 'CSS section in order: ' + s); last = i; }
  assert.ok(!/url\(|@import|https?:/i.test(css), 'the SID stylesheet loads nothing');
  const selectors = css.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\{[^{}]*\}/g, '{}');
  const classes = [...new Set(selectors.match(/\.[a-zA-Z][\w-]*/g) || [])];
  assert.deepEqual(classes.filter(c => !/^\.(ss-sd(-[a-z0-9-]+)?|is-[a-z-]+)$/.test(c)), [], 'the SID stylesheet styles only ss-sd-* classes');
}

function p2bBundle(h) {
  const { assert, rd } = h;
  const parts = ['files', 'regs', 'keys', 'editor', 'instruments', 'library', 'player', 'arrange'].map(n => 'ui/js/desktop/apps/synth-studio-sid-' + n + '.js')
    .concat(['ui/js/desktop/apps/synth-studio-sid.js']);
  const build = rd('scripts/build-ui-bundles.js');
  const at = build.indexOf("out: 'ui/js/desktop/bundles/synth-studio-sid.bundle.js'");
  assert.ok(at > 0, 'build-ui-bundles.js has the SID bundle');
  const block = build.slice(at, build.indexOf(']', at));
  assert.deepEqual([...block.matchAll(/'([^']+\.js)'/g)].map(m => m[1]).filter(p => !p.includes('/bundles/')), parts, 'SID bundle parts and order');
  for (const [name, plan] of [['regs', 3], ['instruments', 3], ['library', 4], ['player', 4], ['arrange', 6]]) {
    const file = 'ui/js/desktop/apps/synth-studio-sid-' + name + '.js', src = rd(file);
    if (!src.includes('// placeholder, replaced by plan ' + plan)) continue; // the owning plan has replaced it
    assert.equal(src.trimEnd().split('\n').length, 3, name + ' placeholder is three lines');
    const sandbox = {};
    h.load(file, sandbox);
    assert.deepEqual(Object.keys(sandbox), [], name + ' placeholder defines no global');
  }
  const bundle = rd('ui/js/desktop/bundles/synth-studio-sid.bundle.js');
  let last = -1;
  for (const p of parts) { const i = bundle.indexOf('/* ' + p + ' */'); assert.ok(i > last, 'the bundle holds ' + p + ' in order'); last = i; }
  const loader = rd('ui/js/desktop/core/module-loader.js');
  // Retro Speech (plan 4) loads its scripts between the SID bundle and synth-studio.js, and its stylesheet after SID's.
  assert.ok(loader.includes("'/js/desktop/bundles/synth-studio-tracker.bundle.js', '/js/desktop/apps/synth-studio-sid-abi.js', '/js/desktop/apps/synth-studio-sid-model.js', '/js/desktop/apps/synth-studio-sid-host.js', '/js/desktop/bundles/synth-studio-sid.bundle.js'")
    && loader.indexOf("'/js/desktop/bundles/synth-studio-sid.bundle.js'") < loader.indexOf("'/js/desktop/apps/synth-studio.js'"),
    'module-loader loads SID after the Tracker and before synth-studio.js');
  assert.ok(loader.includes("'/css/desktop-app-synth-studio-tracker.css', '/css/desktop-app-synth-studio-sid.css'"), 'module-loader loads the SID stylesheet');
}

function p2bShell(h) {
  const { assert, rd } = h;
  const ws = rd('ui/js/desktop/apps/synth-studio-workspace.js');
  assert.ok(ws.includes("const MODES = ['notes', 'sound', 'performance', 'mix', 'strudel', 'rb338', 'tracker', 'sid', 'speech'];"), 'sid is the eighth workspace mode (speech is the ninth, plan 5)');
  assert.ok(ws.includes("tracker: 'tracker', sid: 'sid', speech: 'speech' };"), 'the tab label key is mode_sid');
  assert.ok(ws.includes("sid.className = 'ss-sd-workbench';") && ws.includes("sid.dataset.sidPanel = '';"), 'section.ss-sd-workbench[data-sid-panel]');
  assert.ok(ws.includes('options.onSid(sdOn)') && ws.includes('isSid: () => sdActive,'), 'the workspace reports SID activation');
  const app = rd('ui/js/desktop/apps/synth-studio-clips.js') + rd('ui/js/desktop/apps/synth-studio.js');
  for (const s of ["sid: 'shortcuts_sid'", "'7': 'tracker', '8': 'sid'", 'onSid: active => { if (active) ensureSid(); sid?.activate?.(active); }',
    'function ensureSid()', 'if (workspace.isSid?.()) ensureSid()?.activate?.(true, { restored: true });', 'if (workspace.isSid?.()) return;',
    'sid?.isModified?.()', 'if (sid?.guardClose && !(await sid.guardClose())) return false;', 'sid?.dispose?.();', 'sdRelease?.(); sdRelease = null;',
    'let rbRelease = null, tkRelease = null, sdRelease = null;', 'sid: () => sid']) {
    assert.ok(app.includes(s), 'synth-studio.js wires SID Studio: ' + s);
  }
  assert.ok((app.match(/sid\?\.stop\?\.\(\)/g) || []).length >= 5, 'Strudel, RB-338, Tracker, play and stop stop SID Studio');
  assert.ok(/SynthStudioSid\.create\(workspace\.sid, \{\n[^\n]*windowId: sessionKey\(\)/.test(app), 'SID drafts are keyed by the window session');
  const css = rd('ui/css/desktop-app-synth-studio-frame.css');
  for (const s of ['.ss-app[data-mode=sid] :is(.ss-workspace, .ss-transport, .ss-master-panel, .ss-midi-panel) { display: none !important; }',
    '.ss-app .ss-sd-workbench { display: none; }',
    '.ss-app[data-mode=sid] .ss-sd-workbench:not([hidden]) { display: flex; flex-direction: column; flex: 1; min-height: 0; overflow: auto; }']) {
    assert.ok(css.includes(s), 'modern skin rule: ' + s);
  }
}

function p2bI18n(h) {
  const { assert, rd } = h;
  const LANGS = ['cs', 'da', 'de', 'el', 'en', 'es', 'fr', 'hi', 'it', 'ja', 'nl', 'no', 'pl', 'pt', 'sv', 'zh'];
  const DASH = String.fromCodePoint(0x2013);
  const used = new Set(['mode_sid', 'shortcuts_sid']);
  for (const f of ['synth-studio-sid.js', 'synth-studio-sid-editor.js', 'synth-studio-sid-keys.js']) {
    for (const m of rd('ui/js/desktop/apps/' + f).matchAll(/'(sd_[a-z0-9_]+)'/g)) used.add(m[1]);
  }
  for (const lang of LANGS) {
    const dict = JSON.parse(rd('ui/lang/desktop/' + lang + '.json'));
    for (const k of used) assert.ok(typeof dict['synthStudio.' + k] === 'string' && dict['synthStudio.' + k].trim(), lang + ' translates synthStudio.' + k);
    for (const k of ['shortcuts_mix', 'shortcuts_perform', 'shortcuts_sound', 'shortcuts_strudel', 'shortcuts_tracker', 'shortcuts_sid']) {
      assert.ok(dict['synthStudio.' + k].includes('Alt+1' + DASH + '9'), lang + ' ' + k + ' names Alt+1-9');
    }
    assert.ok(!Object.keys(dict).some(k => k.startsWith('synthStudio.') && dict[k].includes('Alt+1' + DASH + '8')), lang + ' has no Alt+1-8 left');
  }
}

async function p2bWiring() {
  const h = await p2bHelpers();
  p2bKeys(h);
  p2bEditor(h);
  p2bPanel(h);
  p2bCss(h);
  p2bBundle(h);
  p2bShell(h);
  p2bI18n(h);
}

// ---- plan 3: instruments, tables, registers ----------------------------------------------------------
// Loads the ABI, the model and the two plan 3 bundle parts into one vm context, so the parts see
// SynthStudioSidModel as the browser bundle does. Typed arrays come from this realm, so bytes compare by identity.
async function p3Sandbox() {
  const { readFileSync } = await import('node:fs');
  const { createContext, runInContext } = await import('node:vm');
  const sb = { console, AbortController, TextDecoder, TextEncoder, ArrayBuffer, DataView, Uint8Array, Int8Array, Uint16Array, Int16Array, Uint32Array, Int32Array, Float32Array };
  sb.window = sb;
  sb.globalThis = sb;
  const cx = createContext(sb);
  for (const f of ['synth-studio-sid-abi.js', 'synth-studio-sid-model.js', 'synth-studio-sid-regs.js', 'synth-studio-sid-instruments.js']) {
    runInContext(readFileSync('ui/js/desktop/apps/' + f, 'utf8'), cx, { filename: f });
  }
  return sb;
}

async function p3Regs(sb) {
  const assert = (await import('node:assert/strict')).default;
  const R = sb.SynthStudioSidRegs, M = sb.SynthStudioSidModel;
  assert.ok(R && typeof R.create === 'function' && typeof R.editorTab === 'function', 'SynthStudioSidRegs global');
  const H = R.helpers;
  // Note names: 'C-0' is 16.35 Hz, as in the model's noteName (0x60 = C-0).
  assert.equal(H.noteOf(440), 'A-4');
  assert.equal(H.noteOf(261.63), 'C-4');
  assert.equal(H.noteOf(16.35), 'C-0');
  assert.equal(H.noteOf(0), '');
  assert.equal(H.noteOf(10), '');
  // Raw registers, SID 1 voice 1: freq $1D45 (440 Hz on PAL), pulse $800, control $41, AD $09, SR $A0.
  // Filter: cutoff high byte $80, resonance F with voice 1 routed, low-pass and volume F. SID 2 voice 1: saw, no gate.
  const regs = new Uint8Array(96);
  regs.set([0x45, 0x1d, 0x00, 0x08, 0x41, 0x09, 0xa0], 0);
  regs[0x16] = 0x80;
  regs[0x17] = 0xf1;
  regs[0x18] = 0x1f;
  regs[32 + 4] = 0x20;
  const a = H.viewModel(regs, 0, 1), v0 = a.voices[0];
  assert.equal(v0.note, 'A-4');
  assert.equal(v0.freq, '$1D45');
  assert.equal(v0.hz, '440.0');
  assert.equal(v0.pw, '$800');
  assert.equal(v0.pwPct, '50');
  assert.equal(v0.gate, true);
  assert.equal(JSON.stringify(v0.bits), '["pulse","gate"]');
  assert.equal(v0.adsr, '0 9 A 0');
  assert.equal(a.filter.cutoff, '$400');
  assert.equal(a.filter.res, 'F');
  assert.equal(JSON.stringify(a.filter.route), '[true,false,false,false]');
  assert.equal(JSON.stringify(a.filter.modes), '["lp"]');
  assert.equal(a.filter.v3off, false);
  assert.equal(a.volume, 'F');
  assert.equal(H.viewModel(regs, 0, 2).voices[0].hz, '456.8');   // NTSC clock 1022727 Hz
  const b = H.viewModel(regs, 1, 1).voices[0];
  assert.equal(b.gate, false);
  assert.equal(JSON.stringify(b.bits), '["saw"]');
  // The model's decoder agrees on the unambiguous fields.
  const d = M.decodeRegs(regs, 0, 1);
  assert.equal(d.voices[0].freq, 0x1d45);
  assert.equal(d.voices[0].wave.gate, true);
  // Scope trigger: the first rising zero crossing in the first half of the buffer.
  assert.equal(H.trigger(Float32Array.from([-0.5, -0.1, 0.2, 0.4, 0.1, -0.2, -0.3, 0.5])), 2);
  assert.equal(H.trigger(Float32Array.from([0.1, 0.2, 0.3, 0.4])), 0);
  // editorTab: tab "regs" at order 20 (plan 0 3g), only editor snapshots reach the view, the panel signal disposes it.
  const tabs = [], handlers = {}, created = [];
  const ac = new AbortController();
  const v = {
    tr: (k) => k, esc: (s) => String(s), signal: ac.signal,
    drawer: { addTab: (t) => tabs.push(t) },
    on: (ev, fn) => { (handlers[ev] = handlers[ev] || []).push(fn); return () => { handlers[ev] = handlers[ev].filter((f) => f !== fn); }; },
    live: (owner) => (owner === 'editor' ? { analyser: 'A' } : null)
  };
  const realCreate = R.create;
  R.create = (container, opts) => {
    const inst = { container, opts, updates: [], sids: [], disposed: false,
      update(r, c) { this.updates.push([r[4], c]); }, setSid() {}, setSidCount(n) { this.sids.push(n); }, dispose() { this.disposed = true; } };
    created.push(inst);
    return inst;
  };
  try {
    R.editorTab(v);
    assert.equal(tabs.length, 1);
    assert.equal(tabs[0].id, 'regs');
    assert.equal(tabs[0].order, 20);
    assert.equal(tabs[0].label, 'sd_reg_tab');
    const snap = (byte) => { const r = new Uint8Array(96); r[4] = byte; return { regs: r, clock: 1 }; };
    handlers.snapshot.forEach((fn) => fn(snap(0x11), 'editor'));   // before the first render: kept
    tabs[0].render({ tag: 'panel' });
    assert.equal(created.length, 1);
    assert.equal(created[0].opts.analyser(), 'A');
    assert.equal(JSON.stringify(created[0].sids), '[1]');
    handlers.snapshot.forEach((fn) => fn(snap(0x21), 'player'));
    handlers.snapshot.forEach((fn) => fn(snap(0x41), 'editor'));
    assert.equal(JSON.stringify(created[0].updates), '[[17,1],[65,1]]');
    ac.abort();
    assert.equal(created[0].disposed, true);
    assert.equal((handlers.snapshot || []).length, 0);
  } finally {
    R.create = realCreate;
  }
}

async function p3InstrumentsSide(sb) {
  const assert = (await import('node:assert/strict')).default;
  const I = sb.SynthStudioSidInstruments, M = sb.SynthStudioSidModel;
  assert.ok(I && typeof I.create === 'function', 'SynthStudioSidInstruments global');
  const H = I.helpers;
  const tr = (k) => k, fmt = (k, vars) => k + (vars ? JSON.stringify(vars) : '');
  // Hex fields: GoatTracker edits instrument bytes as two hex digits (ginstr.c:176-201).
  assert.equal(H.parseHex('0f'), 15);
  assert.equal(H.parseHex('$A0'), 160);
  assert.equal(H.parseHex(' 7 '), 7);
  assert.equal(H.parseHex('100'), null);
  assert.equal(H.parseHex('g1'), null);
  assert.equal(H.parseHex(''), null);
  // Names: Latin-1, at most 15 characters (MAX_INSTRNAMELEN 16 includes the NUL).
  const ae = String.fromCodePoint(0xe4), star = String.fromCodePoint(0x2605);
  assert.equal(H.latinName('B' + ae + 'ss ' + star + ' lead long name!'), 'B' + ae + 'ss ? lead lon');
  // Envelope times from the SID data sheet; readme 3.3 examples A/D 09 S/R 00 and A/D CC S/R AF.
  const t1 = H.adsrTimes(0x09, 0x00), t2 = H.adsrTimes(0xcc, 0xaf);
  assert.equal(JSON.stringify([t1.attack, t1.decay, t1.sustain, t1.release]), '[2,750,0,6]');
  assert.equal(JSON.stringify([t2.attack, t2.decay, t2.sustain, t2.release]), '[1000,3000,10,24000]');
  assert.equal(JSON.stringify(H.adsrPoints(0x09, 0x00)), '[[0,0],[2,1],[752,0],[940,0],[940,0]]');
  const tf = (k, vars) => k + ':' + vars.n;
  assert.equal(H.formatTime(750, tf), 'sd_ins_ms:750');
  assert.equal(H.formatTime(1500, tf), 'sd_ins_s:1.5');
  assert.equal(H.formatTime(24000, tf), 'sd_ins_s:24');
  // First-frame wave (readme 3.3): 00, FE and FF are special values.
  assert.equal(H.fwText(0x00, tr, fmt), 'sd_ins_fw_00');
  assert.equal(H.fwText(0xfe, tr, fmt), 'sd_ins_fw_fe');
  assert.equal(H.fwText(0x09, tr, fmt), 'sd_ins_fw_wave{"bits":"$09 sd_reg_test+sd_reg_gate"}');
  // Gate timer: its low 6 bits must stay below the tempo (readme 3.3; gplay.c:333-335). A 0 becomes 1 (ginstr.c:205).
  assert.equal(H.gateTooHigh(0x02, 6), false);
  assert.equal(H.gateTooHigh(0x06, 6), true);
  assert.equal(H.gateTooHigh(0x85, 0x86), false);
  assert.equal(H.gateTooHigh(0x46, 0x86), true);
  assert.equal(H.gateTooHigh(0x3f, 0), false);
  // Funktempo: F00/F01 is tempo data below 3, where gplay.c:330/334 compares against the funktable, so no gate warning.
  assert.equal(typeof H.startTempoInfo, 'function', 'startTempoInfo helper');
  const fsong = M.emptySong();
  assert.equal(JSON.stringify(H.startTempoInfo(M, fsong, 0)), JSON.stringify({ tempo: 6, funk: false }));
  fsong.patterns[0][2] = 15; fsong.patterns[0][3] = 8;
  assert.equal(JSON.stringify(H.startTempoInfo(M, fsong, 0)), JSON.stringify({ tempo: 8, funk: false }));
  fsong.patterns[0][3] = 0;
  assert.equal(JSON.stringify(H.startTempoInfo(M, fsong, 0)), JSON.stringify({ tempo: 6, funk: true }));
  fsong.instruments[1].gateTimer = 0x09;
  assert.equal(H.instrumentWarnings(fsong, 1, 6, false).some((w) => w.key === 'sd_ins_warn_gate'), true);
  assert.equal(H.instrumentWarnings(fsong, 1, 6, true).some((w) => w.key === 'sd_ins_warn_gate'), false, 'funktempo gives no gate warning');
  assert.equal(H.fixGateTimer(0x80), 0x81);
  assert.equal(H.fixGateTimer(0x40), 0x41);
  assert.equal(H.fixGateTimer(0x02), 0x02);
  // Table walk = gtable.c exectable(): it follows jumps, stops on a revisit, and flags jump-onto-jump and overflow.
  const song = M.emptySong();
  song.tables[0].left.set([0x41, 0x00, 0x00, 0xff]);
  song.tables[0].right.set([0x00, 0x04, 0x07, 0x02]);
  song.tables[1].left[254] = 0x88;
  song.tables[3].left[4] = 0x03;
  song.tables[3].right[4] = 0x40;
  const w1 = H.walkTable(song.tables, 0, 1);
  assert.equal(JSON.stringify([Array.from(w1.rows), w1.error]), '[[0,1,2,3],null]');
  assert.equal(H.walkTable(song.tables, 0, 4).error, 'jump');
  assert.equal(JSON.stringify(Array.from(H.walkTable(song.tables, 3, 5).rows)), '[4]');
  const w4 = H.walkTable(song.tables, 1, 255);
  assert.equal(JSON.stringify([Array.from(w4.rows), w4.error]), '[[254],"overflow"]');
  assert.equal(H.tableLen(song.tables, 0), 4);
  assert.equal(H.tableLen(song.tables, 1), 255);
  assert.equal(H.tableLen(song.tables, 2), 0);
  // Inspector warnings: the wave pointer is on a jump row, and the gate timer equals the start tempo.
  Object.assign(song.instruments[2], { wave: 4, gateTimer: 0x06 });
  assert.equal(JSON.stringify(H.instrumentWarnings(song, 2, 6).map((w) => w.key)), '["sd_ins_warn_jump","sd_ins_warn_gate"]');
  assert.equal(H.isUsed(song.instruments[2]), true);
  assert.equal(H.isUsed(song.instruments[9]), false);
  // .ins save and load through the Files API and the importInstrument op (gsong.c saveinstrument/loadinstrument).
  Object.assign(song.instruments[3], { ad: 0x09, sr: 0xa0, wave: 1, name: 'Lead' });
  const calls = [], notices = [], applied = [];
  let picked = null;
  const v = {
    tr, fmt, model: M, readonly: () => false, blocked: () => false, editor: () => ({ song }),
    notice: (s) => notices.push(s), apply: (op) => { applied.push(op); return true; },
    files: {
      pickSave: async (o) => { calls.push(['pickSave', o.defaultName, o.extension]); return 'Documents/Synth Studio/' + o.defaultName; },
      write: async (path, bytes) => { calls.push(['write', path]); picked = bytes; return { path, version: 1 }; },
      pickOpen: async (o) => { calls.push(['pickOpen', JSON.stringify(o.extensions), o.multiple, o.maxBytes]); return [{ name: 'Lead.ins', path: 'x/Lead.ins', bytes: picked }]; }
    }
  };
  assert.equal(await H.saveIns(v, 5), true);
  assert.equal(calls[0][1], 'instrument-05.ins');
  assert.equal(await H.saveIns(v, 3), true);
  assert.equal(JSON.stringify(calls[2]), '["pickSave","Lead.ins","ins"]');
  assert.equal(String.fromCharCode(...picked.slice(0, 4)), 'GTI5');
  assert.equal(notices[notices.length - 1], 'sd_ins_saved{"file":"Lead.ins"}');
  assert.equal(await H.loadIns(v, 7), true);
  assert.equal(calls[4][0], 'pickOpen');
  assert.equal(calls[4][1], '["ins"]');
  assert.equal(calls[4][2], false);
  assert.equal(calls[4][3], 16384, 'pickOpen gets the 16 KiB .ins limit');
  assert.equal(applied.length, 1);
  assert.equal(applied[0].type, 'importInstrument');
  assert.equal(applied[0].slot, 7);
  assert.equal(applied[0].bytes, picked);
  assert.equal(notices[notices.length - 1], 'sd_ins_loaded{"file":"Lead.ins","n":"07"}');
  // A file that is not GTI2-GTI5 is refused before any op.
  v.files.pickOpen = async () => [{ name: 'bad.ins', bytes: new Uint8Array([1, 2, 3, 4, 5]) }];
  assert.equal(await H.loadIns(v, 7), false);
  assert.equal(applied.length, 1);
  assert.ok(notices[notices.length - 1].startsWith('sd_ins_err_format'), notices[notices.length - 1]);
  // A read over the limit is a load error naming the file, not a dialog failure.
  v.files.pickOpen = async () => { const e = new Error('too big'); e.code = 'file_too_large'; e.fileName = 'huge.ins'; throw e; };
  assert.equal(await H.loadIns(v, 7), false);
  assert.equal(notices[notices.length - 1], 'sd_ins_err_load{"file":"huge.ins"}');
  v.files.pickOpen = async () => { throw new Error('dialog'); };
  assert.equal(await H.loadIns(v, 7), false);
  assert.equal(notices[notices.length - 1], 'sd_ins_err_open');
  // A refused op (plan 2b's apply reports it, e.g. sd_err_table_full, and returns false) gives no second notice.
  v.files.pickOpen = async () => [{ name: 'Lead.ins', bytes: picked }];
  const noticesBefore = notices.length;
  v.apply = () => false;
  assert.equal(await H.loadIns(v, 7), false);
  assert.equal(notices.length, noticesBefore, 'no second notice after a refused apply');
  // A read-only document never opens the picker.
  let opened = 0;
  v.readonly = () => true;
  v.files.pickOpen = async () => { opened++; return null; };
  assert.equal(await H.loadIns(v, 7), false);
  assert.equal(opened, 0);
  // Without a side container, create() needs no DOM.
  const ac = new AbortController();
  const inst = I.create(Object.assign({}, v, {
    signal: ac.signal, esc: (s) => String(s), drawer: { addTab() {} }, on: () => () => {},
    selection: { get: () => ({ instrument: 1, table: 0, tableIndex: 0, voice: 0, subtune: 0 }), set() {}, on: () => () => {} }
  }), null);
  assert.equal(typeof inst.dispose, 'function');
  ac.abort();
}

async function p3Tables(sb) {
  const assert = (await import('node:assert/strict')).default;
  const I = sb.SynthStudioSidInstruments, M = sb.SynthStudioSidModel, H = I.helpers;
  assert.equal(typeof H.describeRow, 'function', 'describeRow helper');
  const DOT = ' ' + String.fromCodePoint(0xb7) + ' ';
  const tr = (k) => k, fmt = (k, vars) => k + (vars ? JSON.stringify(vars) : '');
  const ctx = { tr, fmt, noteName: M.noteName };
  const song = M.emptySong(), T = song.tables;
  T[0].left.set([0x41, 0x00, 0x05, 0xff, 0x00, 0xff, 0xff, 0x81, 0xe1, 0xf6, 0xf8, 0xff]);
  T[0].right.set([0x00, 0x04, 0x80, 0x02, 0x7f, 0x09, 0x04, 0xbc, 0x00, 0x2a, 0x01, 0x00]);
  T[1].left.set([0x88, 0x20, 0x40, 0x00, 0xff]);
  T[1].right.set([0x00, 0x40, 0xe0, 0x00, 0x02]);
  T[2].left.set([0x90, 0x00, 0xa0, 0x7f, 0x80]);
  T[2].right.set([0xf1, 0x40, 0x87, 0xff, 0x00]);
  T[3].left.set([0x83, 0x03, 0x00]);
  T[3].right.set([0x04, 0x40, 0x00]);
  const d = (t, i) => H.describeRow(t, i, T, ctx);
  const chk = (r, text, flag, target, warn) => {
    assert.equal(r.text, text);
    assert.equal(r.flag, flag);
    assert.equal(r.target, target);
    assert.equal(r.warn, warn);
  };
  // Wave table (readme 3.4.1; gplay.c:516-727).
  assert.equal(d(0, 0).text, 'sd_tbl_w_wave{"bits":"$41 sd_reg_pulse+sd_reg_gate"}' + DOT + 'sd_tbl_n_rel{"n":"+0"}');
  assert.equal(d(0, 1).text, 'sd_tbl_w_keep' + DOT + 'sd_tbl_n_rel{"n":"+4"}');
  assert.equal(d(0, 2).text, 'sd_tbl_w_delay{"n":5}' + DOT + 'sd_tbl_n_keep');
  chk(d(0, 3), 'sd_tbl_loop{"pos":"02"}', 'loop', 1, false);
  assert.equal(d(0, 4).text, 'sd_tbl_w_keep' + DOT + 'sd_tbl_n_rel{"n":"-1"}');
  chk(d(0, 5), 'sd_tbl_jump{"pos":"09"}', 'jump', 8, false);
  chk(d(0, 6), 'sd_tbl_loop{"pos":"04"}' + DOT + 'sd_tbl_warn_jumpjump', 'loop', 3, true);
  assert.equal(d(0, 7).text, 'sd_tbl_w_wave{"bits":"$81 sd_reg_noise+sd_reg_gate"}' + DOT + 'sd_tbl_n_abs{"note":"C-5"}');
  assert.equal(d(0, 8).text, 'sd_tbl_w_silent{"bits":"$01 sd_reg_gate"}' + DOT + 'sd_tbl_n_rel{"n":"+0"}');
  chk(d(0, 9), 'sd_tbl_w_cmd{"cmd":"6","param":"2A"}', '', -1, false);
  chk(d(0, 10), 'sd_tbl_w_badcmd{"cmd":"8"}', '', -1, true);
  chk(d(0, 11), 'sd_tbl_stop', 'stop', -1, false);
  // Absolute notes 0xDD-0xDF are A-7, A#7 and B-7; the model's noteName would show them as REST/KEYOFF/KEYON.
  T[0].left[12] = 0x41; T[0].right[12] = 0xdf;
  T[0].left[13] = 0x41; T[0].right[13] = 0xdd;
  T[0].left[14] = 0x41; T[0].right[14] = 0xde;
  assert.ok(d(0, 12).text.endsWith('sd_tbl_n_abs{"note":"B-7"}'), d(0, 12).text);
  assert.ok(d(0, 13).text.endsWith('sd_tbl_n_abs{"note":"A-7"}'), d(0, 13).text);
  assert.ok(d(0, 14).text.endsWith('sd_tbl_n_abs{"note":"A#7"}'), d(0, 14).text);
  // Pulse table (readme 3.4.2; gplay.c:851-904).
  assert.equal(d(1, 0).text, 'sd_tbl_p_set{"value":"$800"}');
  assert.equal(d(1, 1).text, 'sd_tbl_p_mod{"time":32,"speed":"+64"}');
  assert.equal(d(1, 2).text, 'sd_tbl_p_mod{"time":64,"speed":"-32"}');
  chk(d(1, 3), 'sd_tbl_p_halt', '', -1, true);
  chk(d(1, 4), 'sd_tbl_loop{"pos":"02"}', 'loop', 1, false);
  // Filter table (readme 3.4.3; gplay.c:253-302).
  assert.equal(d(2, 0).text, 'sd_tbl_f_set{"mode":"sd_reg_lp","res":"F","voices":"1"}');
  assert.equal(d(2, 1).text, 'sd_tbl_f_cutoff{"value":"$40"}');
  assert.equal(d(2, 2).text, 'sd_tbl_f_set{"mode":"sd_reg_bp","res":"8","voices":"1+2+3"}');
  assert.equal(d(2, 3).text, 'sd_tbl_f_mod{"time":127,"speed":"-1"}');
  assert.equal(d(2, 4).text, 'sd_tbl_f_set{"mode":"sd_tbl_f_nomode","res":"0","voices":"-"}');
  // Speed table (readme 3.4.4): no jumps; bit $80 = note-independent.
  assert.equal(d(3, 0).text, 'sd_tbl_s_ni{"vspeed":"03","shift":4}');
  assert.equal(d(3, 1).text, 'sd_tbl_s_desc{"vspeed":"03","vdepth":"40","porta":"$0340","fa":"03","fb":"40"}');
  assert.equal(d(3, 2).text, 'sd_tbl_s_empty');
  // Nibble entry and cursor moves (gtable.c:99-147 and 510-537; PGUPDNREPEAT 8 in goattrk2.h:43).
  assert.equal(JSON.stringify(H.nibbleEdit(0x41, 0x00, 0, 2)), '{"left":33,"right":0}');
  assert.equal(JSON.stringify(H.nibbleEdit(0x41, 0x00, 3, 12)), '{"left":65,"right":12}');
  const mv = (cur, key) => JSON.stringify(H.moveCursor(cur, key));
  assert.equal(mv({ table: 0, index: 5, col: 3 }, 'ArrowRight'), '{"table":1,"index":5,"col":0}');
  assert.equal(mv({ table: 0, index: 5, col: 0 }, 'ArrowLeft'), '{"table":3,"index":5,"col":3}');
  assert.equal(mv({ table: 2, index: 3, col: 1 }, 'PageUp'), '{"table":2,"index":0,"col":1}');
  assert.equal(mv({ table: 2, index: 9, col: 1 }, 'PageDown'), '{"table":2,"index":17,"col":1}');
  assert.equal(mv({ table: 2, index: 250, col: 1 }, 'PageDown'), '{"table":2,"index":254,"col":1}');
  assert.equal(mv({ table: 1, index: 40, col: 2 }, 'Home'), '{"table":1,"index":0,"col":2}');
  assert.equal(mv({ table: 1, index: 40, col: 2 }, 'End'), '{"table":1,"index":254,"col":2}');
  assert.equal(JSON.stringify(H.advance({ table: 2, index: 7, col: 3 })), '{"table":2,"index":8,"col":0}');
  assert.equal(JSON.stringify(H.advance({ table: 2, index: 7, col: 1 })), '{"table":2,"index":7,"col":2}');
  // Playback markers from the goat snapshot: positions are 1-based, 0 means inactive (plan 0 3a).
  const marks = H.playMarks({ filterPos: 3, voices: [{ wavePos: 1, pulsePos: 0 }, { wavePos: 1, pulsePos: 2 }, { wavePos: 5, pulsePos: 0 }] });
  assert.equal(JSON.stringify(marks.map((m) => Array.from(m))), '[[[0,"12"],[4,"3"]],[[1,"2"]],[[2,"F"]]]');
  assert.equal(JSON.stringify(H.playMarks(null).map((m) => m.size)), '[0,0,0]');
  // create(v, null) registers the tables (10) and commands (30) tabs; the reference lists 0XY..FXY.
  const tabs = [];
  const ac = new AbortController();
  const v = {
    tr, fmt, esc: (s) => String(s), signal: ac.signal, model: M, editor: () => ({ song }), readonly: () => false, blocked: () => false,
    notice() {}, apply: () => true, drawer: { addTab: (t) => tabs.push(t) }, on: () => () => {},
    selection: { get: () => ({ instrument: 1, table: 0, tableIndex: 0, voice: 0, subtune: 0 }), set() {}, on: () => () => {} }
  };
  const inst = I.create(v, null);
  assert.equal(JSON.stringify(tabs.map((t) => [t.id, t.order])), '[["tables",10],["commands",30]]');
  const box = { innerHTML: '' };
  tabs[1].render(box);
  assert.equal((box.innerHTML.match(/<dt>/g) || []).length, 16);
  assert.ok(box.innerHTML.includes('<code>FXY</code>') && box.innerHTML.includes('sd_cmd_f') && box.innerHTML.includes('sd_cmd_wave_note'));
  inst.dispose();
  ac.abort();
}

// Every plan 3 key that the two modules use exists, non-empty, in all 16 languages, with the English placeholders.
async function p3I18n() {
  const { readFileSync } = await import('node:fs');
  const assert = (await import('node:assert/strict')).default;
  const src = ['synth-studio-sid-regs.js', 'synth-studio-sid-instruments.js'].map((f) => readFileSync('ui/js/desktop/apps/' + f, 'utf8')).join('\n');
  const keys = new Set((src.match(/['"]sd_(?:ins|tbl|reg|cmd)_[a-z0-9_]+['"]/g) || []).map((s) => s.slice(1, -1)));
  for (const c of '0123456789abcdef') keys.add('sd_cmd_' + c);
  assert.ok(keys.size >= 100, 'plan 3 keys found: ' + keys.size);
  const holes = (s) => (String(s).match(/\{\w+\}/g) || []).sort().join(',');
  const en = JSON.parse(readFileSync('ui/lang/desktop/en.json', 'utf8'));
  for (const lang of ['cs', 'da', 'de', 'el', 'en', 'es', 'fr', 'hi', 'it', 'ja', 'nl', 'no', 'pl', 'pt', 'sv', 'zh']) {
    const dict = JSON.parse(readFileSync('ui/lang/desktop/' + lang + '.json', 'utf8'));
    for (const k of keys) {
      const val = dict['synthStudio.' + k];
      assert.ok(typeof val === 'string' && val.trim(), lang + ' misses synthStudio.' + k);
      assert.equal(holes(val), holes(en['synthStudio.' + k]), lang + ' placeholders of ' + k);
    }
  }
}

// The plan 3 parts are in the bundle in plan 0 order, the panel registers the regs tab, and the CSS section exists.
async function p3Wiring() {
  const { readFileSync } = await import('node:fs');
  const assert = (await import('node:assert/strict')).default;
  const BOM = new RegExp('^' + String.fromCodePoint(0xfeff));
  const norm = (s) => s.replace(BOM, '').replace(/\r\n?/g, '\n').replace(/[ \t]+$/gm, '').trimEnd();
  const read = (f) => readFileSync(f, 'utf8').replace(/\r\n/g, '\n');
  const bundle = read('ui/js/desktop/bundles/synth-studio-sid.bundle.js');
  const at = {};
  for (const f of ['synth-studio-sid-regs.js', 'synth-studio-sid-editor.js', 'synth-studio-sid-instruments.js']) {
    at[f] = bundle.indexOf('/* ui/js/desktop/apps/' + f + ' */\n' + norm(readFileSync('ui/js/desktop/apps/' + f, 'utf8')));
    assert.ok(at[f] >= 0, f + ' is in the bundle (run npm run build:ui)');
  }
  assert.ok(at['synth-studio-sid-regs.js'] < at['synth-studio-sid-editor.js'] && at['synth-studio-sid-editor.js'] < at['synth-studio-sid-instruments.js'],
    'bundle order files, regs, editor, instruments (plan 0 3g)');
  const panel = read('ui/js/desktop/apps/synth-studio-sid.js');
  assert.ok(panel.includes("if (window.SynthStudioSidRegs && typeof window.SynthStudioSidRegs.editorTab === 'function') window.SynthStudioSidRegs.editorTab(viewCtx);"),
    'the panel registers the regs tab (plan 0 3g)');
  assert.ok(panel.includes('SynthStudioSidInstruments.create('), 'the panel creates the instruments module');
  const css = read('ui/css/desktop-app-synth-studio-sid.css');
  const a = css.indexOf('/* ---- plan 3: instruments, tables, registers ---- */'), b = css.indexOf('/* ---- plan 4: player ---- */');
  assert.ok(a >= 0 && b > a, 'plan 3 CSS section markers');
  const section = css.slice(a, b);
  for (const sel of ['.ss-sd-ins-btn', '.ss-sd-ins-list', '.ss-sd-adsr', '.ss-sd-tbl-rows', '.ss-sd-trow', '.ss-sd-regs-card', '.ss-sd-regs-scope', '.ss-sd-cmdref']) {
    assert.ok(section.includes(sel), 'plan 3 CSS has ' + sel);
  }
  assert.ok(!/\.cc-/.test(section), 'plan 3 CSS uses ss-sd-* only');
}

async function p3Instruments() {
  const sb = await p3Sandbox();
  await p3Regs(sb);
  await p3InstrumentsSide(sb);
  await p3Tables(sb);
  await p3I18n();
  await p3Wiring();
  console.log('sid p3: instruments, tables, registers ok');
}

// ---- plan 4: player ----
import p4Assert from 'node:assert/strict';
import * as p4Fs from 'node:fs';
import * as p4Crypto from 'node:crypto';

// UMD files are loaded as CommonJS function bodies (plan 0 b: never require()).
function p4Load(file) {
    const mod = { exports: {} };
    new Function('module', 'exports', p4Fs.readFileSync(file, 'utf8'))(mod, mod.exports);
    return mod.exports;
}

// PSID v2, 0x7C-byte header (big-endian), load address in the first two data bytes ($1000).
// init $1000: LDA #$0F, STA $D418, RTS; play $1006: RTS.
function p4Psid(title, songs) {
    const head = new Uint8Array(0x7c);
    const dv = new DataView(head.buffer);
    head.set([0x50, 0x53, 0x49, 0x44]);
    dv.setUint16(4, 2);
    dv.setUint16(6, 0x7c);
    dv.setUint16(8, 0);
    dv.setUint16(10, 0x1000);
    dv.setUint16(12, 0x1006);
    dv.setUint16(14, songs);
    dv.setUint16(16, 1);
    dv.setUint32(18, 0);
    for (let i = 0; i < title.length; i++) head[0x16 + i] = title.charCodeAt(i);
    for (let i = 0; i < 4; i++) head[0x36 + i] = 'AURA'.charCodeAt(i);
    dv.setUint16(0x76, 0x0014);
    const data = [0x00, 0x10, 0xa9, 0x0f, 0x8d, 0x18, 0xd4, 0x60, 0x60];
    const out = new Uint8Array(head.length + data.length);
    out.set(head);
    out.set(data, head.length);
    return out;
}

async function p4LibraryHelpers() {
    const L = p4Load('ui/js/desktop/apps/synth-studio-sid-library.js');
    const H = L.helpers;
    const db = [
        '[Database]',
        '; /MUSICIANS/H/Hubbard_Rob/Commando.sid',
        '0123456789abcdef0123456789abcdef=3:31',
        '; /MUSICIANS/G/Galway_Martin/Ocean_Loader_2.sid',
        'FEDCBA9876543210FEDCBA9876543210=5:58 0:12.500',
        'stray=1:00',
        '; not a path',
        'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa=0:10'
    ].join('\r\n');
    const idx = H.parseSonglengthIndex(db);
    p4Assert.deepEqual(idx.paths, ['/MUSICIANS/H/Hubbard_Rob/Commando.sid', '/MUSICIANS/G/Galway_Martin/Ocean_Loader_2.sid']);
    p4Assert.equal(idx.pathByMd5.get('fedcba9876543210fedcba9876543210'), '/MUSICIANS/G/Galway_Martin/Ocean_Loader_2.sid');
    p4Assert.equal(idx.pathByMd5.has('aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa'), false, 'a comment that is not a path names nothing');

    p4Assert.deepEqual(H.searchPaths(idx.paths, 'ocean loader', 10), { items: ['/MUSICIANS/G/Galway_Martin/Ocean_Loader_2.sid'], total: 1 });
    p4Assert.deepEqual(H.searchPaths(idx.paths, 'musicians', 1), { items: ['/MUSICIANS/H/Hubbard_Rob/Commando.sid'], total: 2 });
    p4Assert.deepEqual(H.searchPaths(idx.paths, '   ', 10), { items: [], total: 0 });
    p4Assert.equal(H.matchText('Ocean_Loader_2 Martin Galway', 'galway loader'), true);
    p4Assert.equal(H.matchText('Commando', 'galway'), false);

    p4Assert.equal(H.hvscRootOf('Music/C64Music', []), 'Music/C64Music');
    p4Assert.equal(H.hvscRootOf('Music/HVSC', [{ name: 'c64music', path: 'Music/HVSC/c64music', isDir: true }]), 'Music/HVSC/c64music');
    p4Assert.equal(H.hvscRootOf('Music/HVSC', [{ name: 'C64Music', path: 'Music/HVSC/C64Music', isDir: false }]), null);
    p4Assert.equal(H.hvscPathOf('Music/HVSC/C64Music', 'Music/HVSC/C64Music/MUSICIANS/H/Hubbard_Rob/Commando.sid'), '/MUSICIANS/H/Hubbard_Rob/Commando.sid');
    p4Assert.equal(H.hvscPathOf('Music/HVSC/C64Music', 'Music/Other/x.sid'), null);
    p4Assert.equal(H.hvscPathOf(null, 'Music/x.sid'), null);

    const f = (name) => ({ name, bytes: new Uint8Array([1]) });
    const exts = ['sid', 'psid', 'rsid', 'mus', 'str', 'prg', 'p00'];
    let p = H.pairMusStr([f('Tune.STR'), f('other.str'), f('tune.mus')], exts);
    p4Assert.deepEqual([p.main.name, p.companion.name], ['tune.mus', 'Tune.STR']);
    p = H.pairMusStr([f('a.mus'), f('b.str')], exts);
    p4Assert.deepEqual([p.main.name, p.companion.name], ['a.mus', 'b.str']);
    p = H.pairMusStr([f('readme.txt'), f('x.prg')], exts);
    p4Assert.deepEqual([p.main.name, p.companion], ['x.prg', null]);
    p4Assert.deepEqual(H.pairMusStr([], exts), { main: null, companion: null });
    p4Assert.equal(H.isPlayable('A.SID', exts), true);
    p4Assert.equal(H.isPlayable('song.sng', exts), false);
    p4Assert.equal(H.extOf('dir.v2/tune'), '');

    const stil = H.lowerKeys(new Map([
        ['/MUSICIANS/H/Hubbard_Rob/', 'Rob Hubbard directory'],
        ['/MUSICIANS/H/Hubbard_Rob/Commando.sid', 'COMMENT: Arcade conversion']
    ]));
    p4Assert.equal(H.stilText(stil, '/musicians/h/hubbard_rob/Commando.sid'), 'COMMENT: Arcade conversion\n\nRob Hubbard directory');
    p4Assert.equal(H.stilText(stil, '/MUSICIANS/H/Hubbard_Rob/Other.sid'), 'Rob Hubbard directory');
    p4Assert.equal(H.stilText(stil, '/GAMES/x.sid'), null);
    p4Assert.equal(H.stilText(null, '/GAMES/x.sid'), null);

    // Lookup order: shipped HVSC entry > shipped demo > user Songlengths.md5 > nothing.
    const shipped = { path: '/MUSICIANS/H/Hubbard_Rob/Commando.sid', md5: 'AB'.repeat(16), lengths: [211000], stil: 'shipped STIL', startSubtune: 0 };
    const demo = { id: 'jingle', sid: 'jingle.sid', sng: 'jingle.sng', subtune: 0, lengthMs: 12000, sha256Sid: 'CD'.repeat(32) };
    const tables = H.indexTables({ tunes: [shipped] }, [demo]);
    tables.songDb = new Map([['ab'.repeat(16), [1000]], ['ef'.repeat(16), [5000, 6000]]]);
    tables.pathByMd5 = new Map([['ef'.repeat(16), '/MUSICIANS/H/Hubbard_Rob/Commando.sid']]);
    tables.stil = stil;
    let r = H.resolveTune(tables, { md5: 'ab'.repeat(16), sha256: 'cd'.repeat(32) });
    p4Assert.deepEqual([r.source, r.lengths, r.stil, r.hvscPath, r.demo && r.demo.id], ['shipped', [211000], 'shipped STIL', '/MUSICIANS/H/Hubbard_Rob/Commando.sid', 'jingle']);
    r = H.resolveTune(tables, { md5: '00'.repeat(16), sha256: 'cd'.repeat(32) });
    p4Assert.deepEqual([r.source, r.lengths[0], r.demo.id], ['demo', 12000, 'jingle']);
    r = H.resolveTune(tables, { md5: 'ef'.repeat(16), sha256: '11'.repeat(32) });
    p4Assert.deepEqual([r.source, r.lengths, r.hvscPath, r.stil, r.demo], ['hvsc', [5000, 6000], '/MUSICIANS/H/Hubbard_Rob/Commando.sid', 'COMMENT: Arcade conversion\n\nRob Hubbard directory', null]);
    r = H.resolveTune(tables, { md5: '22'.repeat(16), sha256: '', hvscPath: '/MUSICIANS/H/Hubbard_Rob/New.sid' });
    p4Assert.deepEqual([r.source, r.lengths, r.stil], ['none', [], 'Rob Hubbard directory']);
    r = H.resolveTune(tables, { md5: 'ef'.repeat(16), shipped });
    p4Assert.equal(r.source, 'shipped', 'an explicit shipped entry (Classics list) wins over the user database');
    r = H.resolveTune(H.indexTables(null, []), { md5: 'ab'.repeat(16), sha256: 'cd'.repeat(32) });
    p4Assert.deepEqual([r.source, r.lengths, r.stil, r.demo], ['none', [], null, null], 'before plan 5 nothing is shipped');
}

// The 2a files module must read the real desktop listing ({files:[{name, path, type:'directory'|'file'}]},
// internal/desktop/types.go FileEntry) and the folder dialog result (file-dialog-runtime.js 426-430).
async function p4FilesContract() {
    const saved = globalThis.SynthStudioTrackerFiles;
    globalThis.SynthStudioTrackerFiles = { create: () => ({ pickOpen: async () => [], pickSave: async () => null, read: async () => new Uint8Array(0), write: async () => ({}), upload: async () => [], download: () => {} }) };
    try {
        const Files = p4Load('ui/js/desktop/apps/synth-studio-sid-files.js');
        const calls = [];
        let dialog = { canceled: false, path: 'Music/HVSC', folder: { path: 'Music/HVSC', name: 'HVSC' } };
        const ctx = {
            api: async (url) => {
                calls.push(url);
                return { files: [
                    { name: 'C64Music', path: 'Music/HVSC/C64Music', type: 'directory', size: 0 },
                    { name: 'Commando.sid', path: 'Music/HVSC/Commando.sid', type: 'file', size: 4400 }
                ] };
            },
            openFileDialog: async (o) => { calls.push(o); return dialog; }
        };
        const files = Files.create({ ctx, signal: new AbortController().signal });
        const list = await files.list('Music/HVSC');
        p4Assert.equal(calls[0], '/api/desktop/files?path=' + encodeURIComponent('Music/HVSC'));
        p4Assert.deepEqual(list.map((e) => [e.name, e.path, e.isDir]), [['C64Music', 'Music/HVSC/C64Music', true], ['Commando.sid', 'Music/HVSC/Commando.sid', false]]);
        p4Assert.equal(await files.pickFolder({ title: 'x' }), 'Music/HVSC');
        p4Assert.equal(calls[1].mode, 'select-folder');
        p4Assert.ok(!calls[1].multiple, 'a folder pick must not set multiple (file-dialog-runtime.js 184-188 turns it into open-files)');
        dialog = { canceled: true };
        p4Assert.equal(await files.pickFolder({}), null);
    } finally {
        if (saved === undefined) delete globalThis.SynthStudioTrackerFiles;
        else globalThis.SynthStudioTrackerFiles = saved;
    }
}

// SD_STR_MD5 is libsidplayfp's full-file MD5 (PSID.cpp 423-440 createMD5New), the key of the HVSC
// Songlengths.md5 database (SidDatabase.cpp 155-217). The comment line above an entry names the HVSC path.
async function p4EngineMd5() {
    const Abi = p4Load('ui/js/desktop/apps/synth-studio-sid-abi.js');
    const Model = p4Load('ui/js/desktop/apps/synth-studio-sid-model.js');
    const L = p4Load('ui/js/desktop/apps/synth-studio-sid-library.js');
    const file = p4Psid('P4 md5', 2);
    const md5 = p4Crypto.createHash('md5').update(file).digest('hex');
    const eng = await Abi.instantiate(new Uint8Array(p4Fs.readFileSync('ui/js/vendor/sid/sidplay.wasm')));
    const h = eng.create(44100);
    let info;
    try {
        eng.load(h, file, { name: 'p4.sid' });
        info = Abi.readInfo(eng, h);
    } finally {
        eng.destroy(h);
    }
    p4Assert.equal(info.md5, md5, 'SD_STR_MD5 is the full-file MD5');
    p4Assert.deepEqual([info.title, info.author, info.subtunes, info.startSubtune], ['P4 md5', 'AURA', 2, 0]);
    const text = ['[Database]', '; /MUSICIANS/X/p4.sid', md5 + '=0:03 1:02'].join('\r\n') + '\r\n';
    const tables = L.helpers.indexTables(null, []);
    tables.songDb = Model.parseSonglengths(text);
    tables.pathByMd5 = L.helpers.parseSonglengthIndex(text).pathByMd5;
    const r = L.helpers.resolveTune(tables, { md5: info.md5, sha256: '' });
    p4Assert.deepEqual([r.source, r.lengths, r.hvscPath], ['hvsc', [3000, 62000], '/MUSICIANS/X/p4.sid']);
}

async function p4PlayerHelpers() {
    const Player = p4Load('ui/js/desktop/apps/synth-studio-sid-player.js');
    const Abi = p4Load('ui/js/desktop/apps/synth-studio-sid-abi.js');
    p4Assert.equal(Player.MAX_SECONDS, 900);
    p4Assert.equal(Player.DEFAULT_SECONDS, 180);
    const H = Player.helpers;
    p4Assert.deepEqual(H.normalizePrefs(null), { model: 0, clock: 0, filter: 1, curve6581: 500, range6581: 500, curve8580: 500, digiboost: 0, loop: false, seconds: 180, folder: '', tab: 'classics' });
    const n = H.normalizePrefs({ model: '2', clock: 7, filter: 0, curve6581: -5, range6581: 2000, curve8580: '', digiboost: 1, loop: true, seconds: 5000, folder: 'Music/HVSC', tab: 'nope' });
    p4Assert.deepEqual(n, { model: 2, clock: 2, filter: 0, curve6581: 0, range6581: 1000, curve8580: 500, digiboost: 1, loop: true, seconds: 900, folder: 'Music/HVSC', tab: 'classics' });
    const C = Abi.CTL;
    p4Assert.deepEqual(H.settingsCtl(n, C), [[C.MODEL, 2], [C.CLOCK, 2], [C.FILTER, 0], [C.CURVE_6581, 0], [C.RANGE_6581, 1000], [C.CURVE_8580, 500], [C.DIGI_BOOST, 1]]);
    p4Assert.equal(H.lengthMsFor([3000, 0], 0, 180), 3000);
    p4Assert.equal(H.lengthMsFor([3000, 0], 1, 180), 180000);
    p4Assert.equal(H.lengthMsFor([], 0, 30), 30000);
    p4Assert.equal(H.lengthMsFor([2000000], 0, 30), 900000, 'capped at SD_MAX_MS');
    p4Assert.equal(H.lengthKnown([3000], 0), true);
    p4Assert.equal(H.lengthKnown([3000], 1), false);
    p4Assert.equal(H.exportName('Commando.sid', 0, 1), 'Commando.wav');
    p4Assert.equal(H.exportName('Commando.sid', 2, 3), 'Commando-3.wav');
    p4Assert.equal(H.exportName('', 0, 1), 'tune.wav');
    p4Assert.equal(H.exportName('a/b\\c:d*e?f"g<h>i|j.sid', 0, 1), 'a_b_c_d_e_f_g_h_i_j.wav', 'reserved characters become _');
    p4Assert.equal(H.exportName('Tu\x01ne\x1f.sid', 1, 2), 'Tu_ne_-2.wav', 'control characters become _');
    p4Assert.equal(H.exportName('  Spaced  .sid', 0, 1), 'Spaced.wav', 'the stem is trimmed');
    p4Assert.equal(H.exportName('.sid', 0, 1), 'tune.wav', 'an empty stem falls back');
    p4Assert.equal(H.exportName('///.sid', 0, 1), 'tune.wav', 'a stem of only separators falls back');
    p4Assert.equal(H.exportName('a.sid', 0, 1).includes('..'), false);
    // The pure-JS SHA-256 fallback (crypto.subtle only exists on secure origins): remove subtle, compare with node:crypto.
    {
        const saved = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
        const probe = new Uint8Array(200).map((_, i) => (i * 7 + 3) & 255);
        try {
            Object.defineProperty(globalThis, 'crypto', { value: {}, configurable: true, writable: true });
            for (const len of [0, 1, 55, 56, 63, 64, 65, 119, 120, 200]) {
                const bytes = probe.subarray(0, len);
                p4Assert.equal(await H.sha256Hex(bytes), p4Crypto.createHash('sha256').update(bytes).digest('hex'), 'fallback sha256 of ' + len + ' bytes');
            }
        } finally {
            if (saved) Object.defineProperty(globalThis, 'crypto', saved);
            else delete globalThis.crypto;
        }
        p4Assert.ok(globalThis.crypto && globalThis.crypto.subtle, 'crypto.subtle restored');
    }
    // The library reads documents up to the model's text limit, no further (a bigger read would only fail in the parser).
    {
        const Lib = p4Load('ui/js/desktop/apps/synth-studio-sid-library.js');
        const Mod = p4Load('ui/js/desktop/apps/synth-studio-sid-model.js');
        p4Assert.equal(Lib.DOC_MAX, 8 * 1024 * 1024);
        Mod.parseSonglengths(' '.repeat(Lib.DOC_MAX));
        p4Assert.throws(() => Mod.parseSonglengths(' '.repeat(Lib.DOC_MAX + 1)), (e) => e.code === 'file_too_large');
    }
    // Skipped: the latest-wins pending logic lives inside create() and needs a DOM; the browser test covers the view.
    p4Assert.equal(H.stateOf({ busy: true, loaded: true, phase: 'playing' }), 'loading');
    p4Assert.equal(H.stateOf({ loaded: false, failed: false }), 'idle');
    p4Assert.equal(H.stateOf({ loaded: false, failed: true }), 'error');
    p4Assert.equal(H.stateOf({ loaded: true, phase: 'playing' }), 'playing');
    p4Assert.equal(H.stateOf({ loaded: true, phase: 'ended' }), 'ended');
    p4Assert.equal(H.stateOf({ loaded: true, phase: 'stopped' }), 'paused');
    p4Assert.equal(H.addresses({ loadAddr: 0x1000, initAddr: 0x1000, playAddr: 0x1003 }), '$1000 / $1000 / $1003');
    // Open in Editor matches demos by SHA-256; crypto.subtle is missing on insecure origins, so the
    // script version must agree with node:crypto across the padding edges.
    for (const len of [0, 55, 56, 64, 1000]) {
        const b = new Uint8Array(len);
        for (let i = 0; i < len; i++) b[i] = (i * 31 + 7) & 255;
        p4Assert.equal(H.sha256Js(b), p4Crypto.createHash('sha256').update(b).digest('hex'), 'sha256Js length ' + len);
    }
    const small = new Uint8Array([1, 2, 3]);
    p4Assert.equal(await H.sha256Hex(small), p4Crypto.createHash('sha256').update(small).digest('hex'));
}

async function p4Wiring() {
    const build = p4Fs.readFileSync('scripts/build-ui-bundles.js', 'utf8').replace(/\r\n/g, '\n');
    const at = (f) => build.indexOf("'ui/js/desktop/apps/" + f + "'");
    for (const f of ['synth-studio-sid-instruments.js', 'synth-studio-sid-library.js', 'synth-studio-sid-player.js', 'synth-studio-sid.js']) {
        p4Assert.ok(at(f) > 0, f + ' is not a bundle part');
    }
    p4Assert.ok(at('synth-studio-sid-instruments.js') < at('synth-studio-sid-library.js')
        && at('synth-studio-sid-library.js') < at('synth-studio-sid-player.js')
        && at('synth-studio-sid-player.js') < at('synth-studio-sid.js'), 'bundle order: instruments, library, player, panel');
    const bundle = p4Fs.readFileSync('ui/js/desktop/bundles/synth-studio-sid.bundle.js', 'utf8');
    const libAt = bundle.indexOf('root.SynthStudioSidLibrary = api');
    const playerAt = bundle.indexOf('root.SynthStudioSidPlayer = api');
    p4Assert.ok(libAt > 0 && playerAt > libAt, 'the bundle carries the library before the player (npm run build:ui)');
    const panel = p4Fs.readFileSync('ui/js/desktop/apps/synth-studio-sid.js', 'utf8');
    p4Assert.ok(panel.includes('SynthStudioSidPlayer'), 'the panel creates the Player (plan 2b hook, plan 0 g)');
}

async function p4I18nKeys() {
    const src = ['ui/js/desktop/apps/synth-studio-sid-library.js', 'ui/js/desktop/apps/synth-studio-sid-player.js']
        .map((f) => p4Fs.readFileSync(f, 'utf8')).join('\n');
    const keys = [...new Set([...src.matchAll(/'(sd_pl_[a-z0-9_]+)'/g)].map((m) => m[1]))].sort();
    p4Assert.equal(keys.length, 66, 'player i18n keys: ' + keys.join(','));
    const holes = (s) => (String(s).match(/\{[a-z]+\}/g) || []).sort().join();
    const en = JSON.parse(p4Fs.readFileSync('ui/lang/desktop/en.json', 'utf8'));
    for (const lang of ['cs', 'da', 'de', 'el', 'en', 'es', 'fr', 'hi', 'it', 'ja', 'nl', 'no', 'pl', 'pt', 'sv', 'zh']) {
        const words = JSON.parse(p4Fs.readFileSync('ui/lang/desktop/' + lang + '.json', 'utf8'));
        for (const k of keys) {
            const text = String(words['synthStudio.' + k] || '');
            p4Assert.ok(text.trim(), lang + ' lacks synthStudio.' + k);
            p4Assert.equal(holes(text), holes(en['synthStudio.' + k]), lang + ' placeholders of ' + k);
        }
    }
}

async function p4Css() {
    const css = p4Fs.readFileSync('ui/css/desktop-app-synth-studio-sid.css', 'utf8').replace(/\r\n/g, '\n');
    const start = css.indexOf('/* ---- plan 4: player ---- */');
    const end = css.indexOf('/* ---- plan 6: menus ---- */');
    p4Assert.ok(start >= 0 && end > start, 'plan 2b section headers');
    const part = css.slice(start, end);
    for (const sel of ['.ss-sd-player {', '.ss-sd-pl-main {', '.ss-sd-pl-item {', '.ss-sd-pl-mute[aria-pressed="true"]', '.ss-sd-pl-list[hidden]', '.ss-sd-pl-key[hidden]', '.ss-sd-pl-note[hidden]', '.ss-sd-player[data-sd-drop="1"]']) {
        p4Assert.ok(part.includes(sel), 'plan 4 CSS lacks ' + sel);
    }
    p4Assert.ok(!/\.cc-/.test(part), 'plan 4 CSS uses ss-sd-* classes only');
}

async function p4Player() {
    await p4LibraryHelpers();
    await p4FilesContract();
    await p4EngineMd5();
    await p4PlayerHelpers();
    await p4Wiring();
    await p4I18nKeys();
    await p4Css();
    // p4 checks end
}

// ---- plan 5: content (ROMs, HVSC selection, demo songs) -------------------------------------
let p5EnvCache = null;
async function p5Env() {
  if (!p5EnvCache) {
      p5EnvCache = {
          lib: await import(new URL('./sid-demos/lib.mjs', import.meta.url).href),
          assert: (await import('node:assert/strict')).default,
          fs: (await import('node:fs')).default,
          path: (await import('node:path')).default
      };
  }
  return p5EnvCache;
}

// One pulse instrument, C-4 on row 0 of pattern 0, default tempo 6, 64 rows: 7.68 s.
function p5TinySong(M) {
  const song = M.emptySong();
  song.name = 'p5 tiny';
  Object.assign(song.instruments[1], { ad: 0x09, sr: 0xA9, wave: 1, pulse: 1, gateTimer: 2, firstWave: 0x09, name: 'tiny' });
  const [wave, pulse] = song.tables;
  wave.left[0] = 0x41; wave.right[0] = 0x00; wave.left[1] = 0xff; wave.right[1] = 0x00;
  pulse.left[0] = 0x88; pulse.right[0] = 0x00; pulse.left[1] = 0xff; pulse.right[1] = 0x00;
  song.patterns[0][0] = 0x60 + 48;
  song.patterns[0][1] = 1;
  return song;
}

async function p5Pipeline() {
  const { lib, assert } = await p5Env();
  const sng = lib.Model.serialize(p5TinySong(lib.Model));
  const sid = lib.exportSid(sng, {});
  const header = lib.Model.parseSidHeader(sid);
  assert.equal(header.magic, 'PSID');
  assert.equal(header.songs, 1);
  assert.equal(header.title, 'p5 tiny');
  const ms = lib.songLength(sng, {}, 0);
  assert.ok(Math.abs(ms - 7680) <= 100, 'tiny song length ' + ms);
  const a = lib.renderSid(sid, 1000, { name: 'tiny.sid' });
  const b = lib.renderSid(sid, 1000, { name: 'tiny.sid' });
  assert.equal(a.frames, 44100);
  assert.equal(a.wav.length, 44 + 44100 * 4);
  assert.ok(lib.peakOfWav(a.wav) > 300, 'tiny render is silent');
  assert.equal(lib.sha256(a.wav), lib.sha256(b.wav), 'renders are not deterministic');
  console.log('p5 pipeline ok');
}

async function p5Roms() {
  const { lib, assert, fs, path } = await p5Env();
  const src = JSON.parse(fs.readFileSync(path.join(lib.ROOT, 'tools/sid-content/sources.json'), 'utf8'));
  const pins = Object.fromEntries(src.roms.files.map((f) => [f.out, f]));
  const roms = lib.loadRoms();
  assert.equal(lib.sha256(roms.kernal), pins['kernal-901227-03.bin'].sha256);
  assert.equal(lib.sha256(roms.basic), pins['basic-901226-01.bin'].sha256);
  assert.equal(Buffer.from(roms.basic.subarray(4, 12)).toString('latin1'), 'CBMBASIC');
  assert.deepEqual([roms.kernal[0x1ffc], roms.kernal[0x1ffd]], [0xe2, 0xfc]);
  const eng = lib.freshEngine('sidplay');
  const h = eng.create(lib.RATE);
  try { eng.setRoms(h, roms.kernal, roms.basic); } finally { eng.destroy(h); }
  const sid = lib.exportSid(lib.Model.serialize(p5TinySong(lib.Model)), {});
  const r = lib.renderSid(sid, 1000, { name: 'tiny.sid', roms });
  assert.ok(lib.peakOfWav(r.wav) > 300, 'render with ROMs is silent');
  console.log('p5 roms ok');
}

async function p5Hvsc() {
  const { lib, assert, fs, path } = await p5Env();
  const { createHash } = await import('node:crypto');
  const M = lib.Model;
  const dir = path.join(lib.ROOT, lib.VENDOR, 'hvsc');
  const index = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8'));
  const src = JSON.parse(fs.readFileSync(path.join(lib.ROOT, 'tools/sid-content/sources.json'), 'utf8'));
  assert.equal(index.schema, 1);
  assert.equal(index.hvsc, '#85');
  assert.equal(index.tunes.length, 50);
  assert.deepEqual(index.tunes.map((t) => t.path), src.hvsc.tunes.map((t) => t.path));
  for (const t of index.tunes) {
      const buf = fs.readFileSync(path.join(dir, t.file));
      assert.equal(t.file, M.hvscFileName(t.path));
      assert.equal(buf.length, t.bytes, t.path);
      assert.ok(buf.length <= 65536, t.path + ' is over 64 KiB');
      assert.equal(lib.sha256(buf), t.sha256, t.path);
      assert.equal(createHash('md5').update(buf).digest('hex'), t.md5, t.path);
      const h = M.parseSidHeader(buf);
      assert.equal(h.magic, t.format, t.path);
      assert.equal(h.songs, t.subtunes, t.path);
      assert.equal(h.title, t.title, t.path);
      assert.equal(t.lengths.length, t.subtunes, t.path);
      assert.ok(t.startSubtune >= 0 && t.startSubtune < t.subtunes, t.path);
  }
  const rsid = index.tunes.filter((t) => t.format === 'RSID' && !t.basic);
  const basic = index.tunes.filter((t) => t.basic);
  const two = index.tunes.filter((t) => t.sids === 2);
  assert.ok(rsid.length >= 2 && basic.length >= 1 && two.length >= 1, 'role tunes missing');
  const notice = fs.readFileSync(path.join(dir, 'NOTICE.txt'), 'utf8').replace(/\r\n/g, '\n');
  for (const t of index.tunes) assert.ok(notice.includes(t.author) && notice.includes(t.path), 'NOTICE misses ' + t.path);
  // The Player paths: RSID, BASIC and 2SID tunes play with the ROMs (5 s; BASIC 15 s, it types RUN first).
  const roms = lib.loadRoms();
  for (const t of [rsid[0], rsid[1], basic[0], two[0]]) {
      const r = lib.renderSid(fs.readFileSync(path.join(dir, t.file)), t.basic ? 15000 : 5000, { subtune: t.startSubtune, name: t.file, roms });
      assert.ok(lib.peakOfWav(r.wav) > 300, t.path + ' renders silence');
      assert.equal(r.info.subtunes, t.subtunes, t.path);
      assert.equal(r.info.sids, t.sids, t.path);
  }
  console.log('p5 hvsc ok');
}

// The content script is importable without running: its offline index check and path rules.
async function p5ContentScript() {
  const { lib, assert, fs, path } = await p5Env();
  const mod = await import(new URL('./build-sid-content.mjs', import.meta.url).href);
  const src = mod.readSources();
  const bytes = fs.readFileSync(path.join(lib.ROOT, lib.VENDOR, 'hvsc', 'index.json'));
  assert.equal(mod.indexHashProblem(src.hvsc, bytes), null);
  const tampered = Buffer.from(bytes.toString('utf8').replace('"lengths":[', '"lengths":[1,'));
  assert.notDeepEqual(tampered, bytes);
  assert.match(mod.indexHashProblem(src.hvsc, tampered), /does not match/);
  assert.match(mod.indexHashProblem({ ...src.hvsc, indexSha256: undefined }, bytes), /run node scripts\/build-sid-content\.mjs/);
  for (const bad of ['MUSICIANS/x.sid', '/MUSICIANS//x.sid', '/MUSICIANS/./x.sid', '/MUSICIANS/../x.sid', '/MUSICIANS\\x.sid', '/MUSICIANS/x/']) {
      assert.ok(mod.pathProblem(bad), bad);
  }
  assert.equal(mod.pathProblem('/MUSICIANS/H/Hubbard_Rob/Commando.sid'), null);
  console.log('p5 content script ok');
}

async function p5DemoLib() {
  const { lib, assert } = await p5Env();
  // Meter: a 1 kHz sine at -23 dBFS peak on both channels reads -23 LUFS and -23 dBTP.
  const n = 3 * lib.RATE;
  const wav = Buffer.alloc(44 + n * 4);
  const amp = Math.pow(10, -23 / 20);
  for (let i = 0; i < n; i++) {
      const v = Math.round(amp * Math.sin(2 * Math.PI * 1000 * i / lib.RATE) * 32767);
      wav.writeInt16LE(v, 44 + 4 * i);
      wav.writeInt16LE(v, 46 + 4 * i);
  }
  const m = lib.measureWav(wav);
  assert.ok(Math.abs(m.lufs + 23) <= 0.2, 'sine loudness ' + m.lufs);
  assert.ok(Math.abs(m.truePeak + 23) <= 0.2, 'sine true peak ' + m.truePeak);
  // Gating: a loud burst, a quiet tail above the absolute gate but over 10 LU below the burst, and
  // near-silence below -70 LUFS must read like the burst alone (absolute and relative gate).
  const tone = (db, seconds) => {
      const count = seconds * lib.RATE;
      const w = Buffer.alloc(44 + count * 4);
      const a = Math.pow(10, db / 20);
      for (let i = 0; i < count; i++) {
          const v = Math.round(a * Math.sin(2 * Math.PI * 1000 * i / lib.RATE) * 32767);
          w.writeInt16LE(v, 44 + 4 * i);
          w.writeInt16LE(v, 46 + 4 * i);
      }
      return w;
  };
  const burst = tone(-20, 20);
  const mixed = Buffer.concat([burst, tone(-55, 10).subarray(44), tone(-85, 20).subarray(44)]);
  const burstOnly = lib.measureWav(burst).lufs;
  const gated = lib.measureWav(mixed).lufs;
  assert.ok(burstOnly > -70 && burstOnly < -10, 'burst loudness ' + burstOnly);
  assert.ok(Math.abs(gated - burstOnly) <= 0.1, 'gated loudness ' + gated + ' vs burst ' + burstOnly);
  // True peak: fs/4 at a 45 degree phase has sample peak -3 dBFS but its waveform reaches 0 dBFS.
  const quarter = Buffer.alloc(44 + 4096 * 4);
  for (let i = 0; i < 4096; i++) {
      const v = Math.round(Math.sin(Math.PI / 2 * i + Math.PI / 4) * 32767);
      quarter.writeInt16LE(v, 44 + 4 * i);
      quarter.writeInt16LE(v, 46 + 4 * i);
  }
  const samplePeakDb = 20 * Math.log10(lib.peakOfWav(quarter) / 32768);
  const q = lib.measureWav(quarter);
  assert.ok(Math.abs(samplePeakDb + 3) <= 0.1, 'fs/4 sample peak ' + samplePeakDb);
  assert.ok(Math.abs(q.truePeak) <= 0.5, 'fs/4 true peak ' + q.truePeak);
  assert.ok(q.truePeak > samplePeakDb + 2, 'true peak ' + q.truePeak + ' not above sample peak ' + samplePeakDb);
  // Notation.
  assert.equal(lib.noteByte('C-0'), 0x60);
  assert.equal(lib.noteByte('A-4'), 0x60 + 57);
  assert.equal(lib.noteByte('G#7'), 0xbc);
  assert.throws(() => lib.noteByte('A-7'));
  assert.equal(lib.absNote('B-7'), 0xdf);
  const p = lib.parsePattern('C-4:1/F05@2 =*2 ./A{sw} +', { filter: { sw: 3 } });
  assert.deepEqual(Array.from(p), [0x90, 1, 0x0f, 0x05, 0xbd, 0, 0, 0, 0xbe, 0, 0, 0, 0xbe, 0, 0, 0, 0xbd, 0, 0x0a, 3, 0xbf, 0, 0, 0]);
  assert.throws(() => lib.parsePattern('.:1'));
  // Tables: jumps are relative to the program start.
  const t = lib.layoutTable({ a: [[0x41, 0], 'stop'], b: [[0x41, 0], [0x41, 4], ['jump', 0]] });
  assert.deepEqual(t.pointers, { a: 1, b: 3 });
  assert.deepEqual(Array.from(t.left.subarray(0, 5)), [0x41, 0xff, 0x41, 0x41, 0xff]);
  assert.deepEqual(Array.from(t.right.subarray(0, 5)), [0, 0, 0, 4, 3]);
  assert.throws(() => lib.layoutTable({ a: [['jump', 0]] }));
  // Builder: a tiny spec builds, validates, round-trips and sets the volume on voice 3.
  const spec = {
      id: 'p5-tiny', title: 'Tiny', style: 'test', feature: 'test', settings: {}, framesPerRow: 6,
      instruments: [{ name: 'Lead', ad: 0x09, sr: 0xa9, wave: 'plain', pulse: 'half' }],
      tables: { wave: { plain: [[lib.WAVE.PULSE, 0], 'stop'] }, pulse: { half: [lib.pw(0x800), 'stop'] }, filter: {}, speed: {} },
      patterns: { one: 'C-4:1/F06@8 =@8', two: '.@16' },
      orders: [['one'], ['two'], [{ t: 2 }, 'two', { t: 0 }]],
      lift: [1]
  };
  const built = lib.buildSong(spec, { volume: 12, lift: 2 });
  assert.equal(built.rows, 16);
  assert.equal(built.song.instruments[1].sr, 0xc9);
  assert.deepEqual(Array.from(built.song.subtunes[0][2].list), [0xf2, 1]);
  assert.deepEqual(Array.from(built.song.patterns[1].subarray(0, 4)), [0xbd, 0, 0x0d, 12]);
  const sng = lib.Model.serialize(built.song);
  assert.deepEqual(lib.Model.serialize(lib.Model.parse(sng)), sng);
  assert.equal(lib.nominalSeconds(spec, built.rows), 16 * 6 / 50);
  assert.throws(() => lib.buildSong({ ...spec, orders: [['one'], ['two'], ['two', 'two']] }), /voice rows differ/);
  assert.throws(() => lib.buildSong({ ...spec, orders: [['one'], ['two'], [{ t: 2 }, 'two']] }), /transpose 0/);
  console.log('p5 demo lib ok');
}

const P5_SPEC_IDS = ['title-theme', 'demo-intro', 'chip-ballad', 'filter-groove', 'jingle', 'orbital-boss', 'cyber-loader'];
const p5UsesCmd = (song, cmd) => song.patterns.some((p) => { for (let i = 2; i < p.length; i += 4) if (p[i] === cmd) return true; return false; });
const p5Jumps = (table) => { let n = 0; for (let i = 0; i < 255; i++) if (table.left[i] === 0xff && table.right[i] !== 0) n++; return n; };
// Each demo shows its own SID feature; these checks prove the data really uses it.
const P5_FEATURES = {
  'title-theme': (s) => s.tables[1].left.some((l) => l >= 1 && l <= 0x7f) && s.instruments.some((i) => i.vibDelay > 0),
  'demo-intro': (s) => s.tables[0].left.includes(0x23),
  'chip-ballad': (s) => p5Jumps(s.tables[0]) >= 3,
  'filter-groove': (s) => s.tables[2].left.some((l) => l >= 0x80 && l !== 0xff) && p5UsesCmd(s, 0x0a),
  jingle: (s) => p5UsesCmd(s, 0x03) && p5UsesCmd(s, 0x0e),
  'orbital-boss': (s) => s.tables[0].left.includes(0x15),
  'cyber-loader': (s) => p5UsesCmd(s, 0x03) && p5UsesCmd(s, 0x0e) && p5UsesCmd(s, 0x0a)
};

async function p5DemoSpecs() {
  const { lib, assert } = await p5Env();
  const features = new Set();
  for (const id of P5_SPEC_IDS) {
      const spec = (await import(new URL('./sid-demos/' + id + '.mjs', import.meta.url).href)).default;
      assert.equal(spec.id, id);
      assert.ok(spec.title && spec.style && spec.feature, id + ' needs title, style and feature');
      assert.ok(!features.has(spec.feature), id + ' repeats a feature');
      features.add(spec.feature);
      const built = lib.buildSong(spec);
      assert.ok(P5_FEATURES[id](built.song), id + ' does not use its feature');
      const seconds = lib.nominalSeconds(spec, built.rows);
      assert.ok(seconds >= 20 && seconds <= 60, id + ' nominal ' + seconds + ' s');
      const sng = lib.Model.serialize(built.song);
      assert.deepEqual(lib.Model.serialize(lib.Model.parse(sng)), sng, id + ' round trip');
      const ms = lib.songLength(sng, spec.settings, 0);
      assert.ok(Math.abs(ms - seconds * 1000) <= 2000, id + ': goat.wasm measures ' + ms + ' ms, nominal ' + seconds + ' s');
  }
  console.log('p5 demo specs ok');
}

async function p5Demos() {
  const { lib, assert, fs, path } = await p5Env();
  const M = lib.Model;
  const dir = path.join(lib.ROOT, 'ui/js/desktop/apps/sid-demos');
  const demos = JSON.parse(fs.readFileSync(path.join(dir, 'demos.json'), 'utf8'));
  const ids = ['title-theme', 'demo-intro', 'chip-ballad', 'filter-groove', 'jingle', 'orbital-boss', 'cyber-loader'];
  assert.deepEqual(demos.map((d) => d.id), ids);
  assert.deepEqual(fs.readdirSync(dir).sort(), ['demos.json', ...ids.flatMap((id) => [id + '.sid', id + '.sng'])].sort());
  const roms = lib.loadRoms();
  for (const d of demos) {
      assert.equal(d.sng, d.id + '.sng');
      assert.equal(d.sid, d.id + '.sid');
      assert.equal(d.subtune, 0);
      const sng = new Uint8Array(fs.readFileSync(path.join(dir, d.sng)));
      const sid = new Uint8Array(fs.readFileSync(path.join(dir, d.sid)));
      assert.deepEqual(M.serialize(M.parse(sng)), sng, d.id + ' model round trip');
      const eng = lib.freshEngine('goat');
      const h = eng.create(lib.RATE);
      let saved;
      try { eng.loadSong(h, sng); saved = eng.saveSong(h); } finally { eng.destroy(h); }
      assert.deepEqual(new Uint8Array(saved), sng, d.id + ' goat.wasm save oracle');
      assert.equal(lib.sha256(sid), d.sha256Sid, d.id + ' sid hash');
      const header = M.parseSidHeader(sid);
      assert.equal(header.magic, 'PSID');
      assert.equal(header.title, d.title);
      assert.equal(header.songs, 1);
      assert.ok(d.lengthMs >= 20000 && d.lengthMs <= 60000, d.id + ' length ' + d.lengthMs);
      assert.ok(Math.abs(d.lufs + 16) <= 1 && d.truePeak <= -1, d.id + ' gate ' + d.lufs + ' / ' + d.truePeak);
  }
  // Lean suite: the render golden of the shortest demo only. `build-sid-demos.mjs --check` re-renders all five.
  const short = demos.reduce((a, b) => (b.lengthMs < a.lengthMs ? b : a));
  const r = lib.renderSid(new Uint8Array(fs.readFileSync(path.join(dir, short.sid))), short.lengthMs, { subtune: short.subtune, name: short.sid, roms });
  assert.equal(lib.sha256(r.wav), short.sha256Render, short.id + ' render golden');
  console.log('p5 demos ok');
}

async function p5Notices() {
  const { lib, assert, fs, path } = await p5Env();
  const read = (f) => fs.readFileSync(path.join(lib.ROOT, f), 'utf8').replace(/\r\n/g, '\n');
  const web = JSON.parse(read('assets/web-assets.json'));
  const ui = web.roots.find((r) => r.source === 'ui');
  for (const ext of ['.sid', '.sng', '.bin', '.json', '.txt']) assert.ok(ui.extensions.includes(ext), 'web-assets.json misses ' + ext);
  const notices = read('licences/THIRD_PARTY_NOTICES.md');
  const at = notices.indexOf('## Synth Studio SID — C64 ROMs and HVSC selection');
  assert.ok(at >= 0, 'THIRD_PARTY_NOTICES.md misses the ROM and HVSC section');
  assert.ok(at < notices.indexOf('## Browser Linux (unkernel)'), 'the section must sit above Browser Linux');
  const section = notices.slice(at, notices.indexOf('\n## ', at + 1));
  for (const s of ['901227-03', '901226-01', 'ef0debabd190f1f29892fad624dfd16f55755950', 'Commodore', 'Cloanto', 'HVSC', '#85',
      'tools/sid-content/sources.json', 'hvsc/NOTICE.txt', 'player.s']) assert.ok(section.includes(s), 'the section misses ' + s);
  console.log('p5 notices ok');
}

async function p5Content() {
  await p5Pipeline();
  await p5Roms();
  await p5Hvsc();
  await p5ContentScript();
  await p5DemoLib();
  await p5DemoSpecs();
  await p5Demos();
  await p5Notices();
  // ---- p5Content end ----
}

// ---- p6Arrange: plan 6 (Arrange clips, Demos, Tracker hand-off, i18n audit) ----
import p6assert from 'node:assert/strict';
import p6fs from 'node:fs';
import p6path from 'node:path';
import { fileURLToPath as p6FileURLToPath } from 'node:url';

const P6_ROOT = p6path.resolve(p6path.dirname(p6FileURLToPath(import.meta.url)), '..');
const P6_LANGS = ['cs', 'da', 'de', 'el', 'en', 'es', 'fr', 'hi', 'it', 'ja', 'nl', 'no', 'pl', 'pt', 'sv', 'zh'];
const P6_KEYS = ['sd_demo_menu', 'sd_demo_failed', 'sd_demo_loaded', 'sd_arr_send', 'sd_arr_rendering', 'sd_arr_failed',
  'sd_arr_empty', 'sd_arr_too_large', 'sd_arr_not_sid', 'sd_arr_no_song', 'sd_arr_sent', 'sd_arr_edit', 'sd_arr_subtune',
  'sd_handoff_title', 'sd_handoff_text'];

function p6Text(rel) { return p6fs.readFileSync(p6path.join(P6_ROOT, rel), 'utf8').replace(/\r\n/g, '\n'); }
function p6Bytes(rel) { return new Uint8Array(p6fs.readFileSync(p6path.join(P6_ROOT, rel))); }
// UMD loader: the file sees `module`, so it exports instead of touching globals.
function p6Load(rel) {
  const module = { exports: {} };
  new Function('module', 'exports', p6Text(rel))(module, module.exports);
  return module.exports;
}
// Temporarily replaces globals (Worker, AudioBuffer, fetch); returns the restore function.
function p6Swap(values) {
  const saved = Object.keys(values).map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
  for (const [k, v] of Object.entries(values)) Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
  return () => { for (const [k, d] of saved) { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; } };
}

// The 15 plan 6 strings exist in all 16 languages and keep their placeholders.
function p6Keys() {
  const en = JSON.parse(p6Text('ui/lang/desktop/en.json'));
  for (const lang of P6_LANGS) {
    const t = JSON.parse(p6Text('ui/lang/desktop/' + lang + '.json'));
    for (const k of P6_KEYS) {
      const v = t['synthStudio.' + k];
      p6assert.ok(typeof v === 'string' && v.trim() !== '', lang + ' has synthStudio.' + k);
      for (const ph of (en['synthStudio.' + k] || '').match(/\{[a-z]+\}/g) || []) p6assert.ok(v.includes(ph), lang + ' synthStudio.' + k + ' keeps ' + ph);
    }
  }
  p6assert.equal(en['synthStudio.sd_arr_subtune'], 'Subtune {n}');
  p6assert.equal(en['synthStudio.sd_demo_loaded'], 'Demo loaded: {title}');
}

// Clip cache pruning (adapted from scripts/test-synth-studio-tracker.mjs p6PruneChecks); `mk(i)` makes a
// distinct clip, and any object stands in for an AudioBuffer.
async function p6PruneChecks(clips, mk) {
  p6assert.equal(clips.KEEP_UNUSED, 4);
  const has = (x) => !!clips.buffer(x);
  const c = Array.from({ length: 7 }, (_, i) => mk(i));
  const e = [mk(20), mk(21)];
  const releaseA = clips.retain('a');
  const releaseB = clips.retain('b');
  c.forEach((x, i) => clips.put(x, { n: i }, 'a'));
  await clips.prepare({ tracks: [{ clips: [c[6]] }] }, null, 'a');
  p6assert.deepEqual(c.map(has), [false, false, true, true, true, true, true], 'deleted clips beyond the four most recently used are dropped');
  clips.put(c[2], { n: 2 }, 'b');
  await clips.prepare({ tracks: [] }, null, 'a');
  e.forEach((x, i) => clips.put(x, { n: 20 + i }, 'a'));
  await clips.prepare({ tracks: [] }, null, 'a');
  p6assert.deepEqual([...c, ...e].map(has), [false, false, true, false, false, true, true, true, true], 'a clip another window uses stays; the oldest unused ones go');
  releaseB();
  p6assert.deepEqual([...c, ...e].map(has), [false, false, true, false, false, false, true, true, true], 'closing a window forgets its clips');
  releaseA();
  p6assert.ok(![...c, ...e].some(has), 'the last release clears the cache');
}

// Plan 6 host contract: clipKey, arrangeRequest, the shared clip cache, and a Worker-equivalent clip render.
async function p6Host() {
  const Abi = p6Load('ui/js/desktop/apps/synth-studio-sid-abi.js');
  globalThis.SynthStudioSidAbi = Abi;
  globalThis.SynthStudioSidModel = globalThis.SynthStudioSidModel || p6Load('ui/js/desktop/apps/synth-studio-sid-model.js');
  const Host = p6Load('ui/js/desktop/apps/synth-studio-sid-host.js');
  const b64 = Buffer.from('PSID clip bytes').toString('base64');
  const clip = (audio) => ({ id: 'c1', audio });
  const sd = clip({ kind: 'sid', song: b64, subtune: 2, start: 0, end: 61000, frames: 2690100 });
  p6assert.equal(typeof Host.clipKey, 'function', 'the host exports clipKey');
  p6assert.equal(Host.clipKey(sd), 'sid|2|0|61000|' + b64, 'clipKey of a sid clip');
  p6assert.equal(Host.clipKey(clip({ kind: 'tracker', song: b64, mode: 'song', start: 0, end: 1, frames: 10 })), '', 'clipKey ignores other kinds');
  const bytes = Uint8Array.from([80, 83, 73, 68]);
  p6assert.deepEqual(Host.arrangeRequest(bytes, 2, 1000, 3000),
    { engine: 'sidplay', bytes, name: 'clip.sid', subtune: 2, lengthMs: 3000, skipMs: 1000, ctl: [] },
    'clips render on sidplay with engine defaults: skipMs = start, lengthMs = end');
  p6assert.equal(Host.clips.buffer(sd), null, 'an empty cache has no buffer');
  p6assert.equal(Host.clips.failed(sd), false);

  // A second prepare() of a clip that is still rendering waits for that render.
  let release;
  const gate = new Promise((res) => { release = res; });
  class SlowWorker {
    postMessage(m) {
      const reply = (d) => setImmediate(() => this.onmessage && this.onmessage({ data: d }));
      if (m.type === 'init') reply({ type: 'ready' });
      else if (m.type === 'engine') reply({ type: 'engineReady', engine: m.engine });
      else if (m.type === 'render') gate.then(() => reply({ type: 'rendered', id: m.id, wav: new ArrayBuffer(44 + 16), frames: 4, rate: 44100, info: {} }));
    }
    addEventListener(type, fn) { if (type === 'message') this.onmessage = fn; }
    terminate() {}
  }
  const restore = p6Swap({
    Worker: SlowWorker,
    AudioBuffer: globalThis.AudioBuffer || class { constructor(o) { this.numberOfChannels = 2; this.length = o.length; this.ch = [new Float32Array(o.length), new Float32Array(o.length)]; } getChannelData(i) { return this.ch[i]; } },
    fetch: async () => ({ ok: true, status: 200, arrayBuffer: async () => new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]).buffer, json: async () => ({}), text: async () => '' })
  });
  try {
    const proj = { tracks: [{ clips: [sd] }] };
    const first = Host.clips.prepare(proj, null, 'w1');
    let secondDone = false;
    const second = Host.clips.prepare(proj, null, 'w1').then(() => { secondDone = true; });
    await new Promise((res) => setTimeout(res, 30));
    p6assert.equal(secondDone, false, 'the second prepare waits while the render is in flight');
    release();
    await second;
    p6assert.ok(Host.clips.buffer(sd), 'the buffer is cached when the second prepare resolves');
    await first;
  } finally {
    Host.clips.close();
    Host.renderer().close();
    restore();
  }
  // A failed render is retried by the next prepare() (undo/redo, export, window open).
  let renders = 0;
  class FlakyWorker {
    postMessage(m) {
      const reply = (d) => setImmediate(() => this.onmessage && this.onmessage({ data: d }));
      if (m.type === 'init') reply({ type: 'ready' });
      else if (m.type === 'engine') reply({ type: 'engineReady', engine: m.engine });
      else if (m.type === 'render') {
        renders++;
        if (renders === 1) reply({ type: 'failed', id: m.id, code: 'render_failed' });
        else reply({ type: 'rendered', id: m.id, wav: new ArrayBuffer(44 + 16), frames: 4, rate: 44100, info: {} });
      }
    }
    addEventListener(type, fn) { if (type === 'message') this.onmessage = fn; }
    terminate() {}
  }
  const restoreFlaky = p6Swap({
    Worker: FlakyWorker,
    AudioBuffer: globalThis.AudioBuffer || class { constructor(o) { this.numberOfChannels = 2; this.length = o.length; this.ch = [new Float32Array(o.length), new Float32Array(o.length)]; } getChannelData(i) { return this.ch[i]; } },
    fetch: async () => ({ ok: true, status: 200, arrayBuffer: async () => new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]).buffer, json: async () => ({}), text: async () => '' })
  });
  try {
    const proj = { tracks: [{ clips: [sd] }] };
    await Host.clips.prepare(proj, null, 'w1');
    p6assert.equal(Host.clips.failed(sd), true, 'the first render failed');
    await Host.clips.prepare(proj, null, 'w1');
    p6assert.equal(Host.clips.failed(sd), false, 'a failed clip is not failed after the next prepare');
    p6assert.ok(Host.clips.buffer(sd), 'a failed clip is rendered again by the next prepare');
    p6assert.equal(renders, 2, 'exactly one retry');
  } finally {
    Host.clips.close();
    Host.renderer().close();
    restoreFlaky();
  }
  // Deleted clips are pruned per owner (window id), KEEP_UNUSED = 4.
  await p6PruneChecks(Host.clips, (i) => clip({ kind: 'sid', song: b64, subtune: 0, start: i, end: i + 1, frames: 10 }));

  // Worker-equivalent render of a shipped demo .sid: frames = floor(3000*44.1) - floor(1000*44.1).
  const demos = JSON.parse(p6Text('ui/js/desktop/apps/sid-demos/demos.json'));
  const d = demos.slice().sort((a, b) => a.lengthMs - b.lengthMs)[0];
  const sid = p6Bytes('ui/js/desktop/apps/sid-demos/' + d.sid);
  const shim = { postMessage() {}, close() {}, importScripts() {}, addEventListener() {}, SynthStudioSidAbi: Abi };
  new Function('self', 'importScripts', p6Text('ui/js/desktop/apps/synth-studio-sid-worker.js'))(shim, () => {});
  const W = shim.SynthStudioSidWorker;
  p6assert.ok(W && typeof W.renderRequest === 'function', 'the worker exposes renderRequest for Node');
  // The worker's module-level Abi is set only by handlers.init (plan 2a); the shim's importScripts is a no-op.
  W.handlers.init({ type: 'init', abiUrl: '' });
  const rom = (n) => { const f = p6path.join(P6_ROOT, 'ui/js/vendor/sid/roms', n); return p6fs.existsSync(f) ? new Uint8Array(p6fs.readFileSync(f)) : null; };
  const kernal = rom('kernal-901227-03.bin');
  const basic = rom('basic-901226-01.bin');
  const eng = await Abi.instantiate(p6Bytes('ui/js/vendor/sid/sidplay.wasm'));
  const out = await W.renderRequest(eng, Host.arrangeRequest(sid, d.subtune, 1000, 3000), kernal && basic ? { kernal, basic } : null);
  const wav = out.wav instanceof ArrayBuffer ? new Uint8Array(out.wav) : new Uint8Array(out.wav.buffer, out.wav.byteOffset, out.wav.byteLength);
  p6assert.equal(out.frames, 88200, 'a 1000..3000 ms clip renders 88200 frames');
  p6assert.equal(wav.byteLength, 44 + 88200 * 4, 'the clip WAV is a 44-byte header plus PCM16 stereo');
  const dv = new DataView(wav.buffer, wav.byteOffset, wav.byteLength);
  let loud = false;
  for (let o = 44; o + 1 < wav.byteLength && !loud; o += 2) loud = dv.getInt16(o, true) !== 0;
  p6assert.ok(loud, 'the demo clip is not silent');
}

// Plan 6: synth-studio.js dispatches sid clips through CLIP_KINDS (static; the browser test covers the flow).
function p6AppClips() {
  const app = p6Text('ui/js/desktop/apps/synth-studio-clips.js') + p6Text('ui/js/desktop/apps/synth-studio.js');
  p6assert.ok(app.includes('const sdHost = () => window.SynthStudioSidHost?.clips ? window.SynthStudioSidHost : null;'), 'sdHost is declared');
  p6assert.ok(app.includes("sid: { host: sdHost, track: 'SID', failed: 'sd_arr_failed', sent: 'sd_arr_sent', tooLarge: 'sd_arr_too_large', limit: 128 * 1024 }"), 'CLIP_KINDS.sid per plan 0');
  p6assert.ok(app.includes("tooLarge: 'tk_arr_too_large'"), 'the tracker kind names its size message');
  p6assert.equal((app.match(/\blet\b[^;\n]*\bsdRelease\b/g) || []).length, 1, 'sdRelease is declared once');
  p6assert.ok(app.includes('let rbRelease = null, tkRelease = null, sdRelease = null;'), 'the release handles share one declaration');
  p6assert.ok(app.includes("else if (kind === 'sid') sdRelease = release;"), 'retainClips keeps the SID release');
  p6assert.ok(app.includes('sdRelease?.(); sdRelease = null;'), 'dispose releases the SID clips');
  const send = app.slice(app.indexOf('async function sendToArrange(payload)'), app.indexOf('function renderAudioClip(info)'));
  p6assert.ok(send.includes("payload?.kind === 'tracker' || payload?.kind === 'sid' ? payload.kind : 'rb338'"), 'sendToArrange knows the sid kind');
  p6assert.ok(send.includes('if (k.tooLarge && payload.song.length > k.limit)'), 'the size check is per kind');
  p6assert.ok(send.includes('if (k.tempo && Number.isFinite(want)'), 'SID clips skip the tempo question');
  p6assert.ok(send.includes('subtune: payload.subtune'), 'sid audio carries the subtune');
  const render = app.slice(app.indexOf('function renderAudioClip(info)'), app.indexOf('function loadProject(p)'));
  p6assert.ok(render.includes("'SID · ' + tr('sd_arr_subtune', { n: a.subtune + 1 }) + ' · ' + sdTime(a.end - a.start)"), 'the sid clip label');
  p6assert.ok(render.includes("'sd_arr_rendering'") && render.includes("'sd_arr_edit'"), 'sid pending and edit strings');
  p6assert.ok(render.includes('[data-work-tab="sid"]'), 'Edit opens the SID tab');
  p6assert.ok(render.includes("ensureSid()?.openBytes(bytes, info.clip.name, { view: 'player', subtune: a.subtune })"), 'Edit opens the file in the Player');
}

// Plan 6: the Send to Arrange payloads, built without DOM by synth-studio-sid-arrange.js.
async function p6Payloads() {
  globalThis.SynthStudioSidAbi = globalThis.SynthStudioSidAbi || p6Load('ui/js/desktop/apps/synth-studio-sid-abi.js');
  const Abi = globalThis.SynthStudioSidAbi;
  const Arr = p6Load('ui/js/desktop/apps/synth-studio-sid-arrange.js');
  p6assert.equal(Arr.LIMIT, 128 * 1024, 'the clip file limit is 128 KiB');
  p6assert.equal(Arr.MAX_MS, 900000, 'clips end at 15 minutes at most');
  p6assert.equal(Arr.clipLength(900000, 180000, true), 180000, 'a capped editor length falls back to the default');
  p6assert.equal(Arr.clipLength(900000, 180000, false), 900000, 'the Player keeps a full 15 minutes');
  p6assert.equal(Arr.clipLength(0, 180000, false), 180000, 'an unknown length uses the default');
  p6assert.equal(Arr.clipLength(61234.4, 180000, true), 61234, 'a measured length is rounded to ms');
  p6assert.equal(Arr.clipName('Tune', 2, 5), 'Tune #3', 'several subtunes name the subtune');
  p6assert.equal(Arr.clipName('Tune', 0, 1), 'Tune', 'a single subtune keeps the plain name');
  p6assert.equal(Arr.clipName('  ', 0, 1), 'SID', 'an empty name becomes SID');

  const calls = [];
  const state = { sid: Uint8Array.from([80, 83, 73, 68, 0, 2]), lengthMs: 900000, peak: 0.5, exportError: null };
  const host = {
    renderer: () => ({
      exportSong: async (r) => { calls.push('export:' + r.format + ':' + r.settings.model); if (state.exportError) throw state.exportError; return state.sid; },
      songLength: async (r) => { calls.push('length:' + r.subtune); return state.lengthMs; },
      render: async (req) => { calls.push('render:' + req.subtune + ':' + req.skipMs + ':' + req.lengthMs + ':' + req.bytes.length); return { wav: new ArrayBuffer(52), frames: 4410 }; }
    }),
    arrangeRequest: (bytes, subtune, start, end) => ({ engine: 'sidplay', bytes, subtune, skipMs: start, lengthMs: end }),
    audioBufferOfWav: () => ({ numberOfChannels: 2, getChannelData: () => Float32Array.from([0, -state.peak, 0]) })
  };
  const model = { serialize: () => Uint8Array.from([71, 84, 83, 53]), subtuneCount: () => 2 };
  const editor = (extra) => Arr.editorPayload({ host, model, song: { name: 'My Song' }, subtune: 1, settings: { model: 2 }, name: 'My Song', defaultMs: 180000, ...extra });

  let r = await editor();
  p6assert.deepEqual(calls, ['export:sid:2', 'length:1', 'render:1:0:180000:6'], 'export with the editor settings, measure, then render the exported .sid');
  p6assert.equal(r.payload.kind, 'sid');
  p6assert.equal(r.payload.song, state.sid, 'the clip carries the exported .sid');
  p6assert.deepEqual([r.payload.subtune, r.payload.start, r.payload.end, r.payload.frames, r.payload.name], [1, 0, 180000, 4410, 'My Song #2'], 'subtune, span, frames and name');
  p6assert.ok(r.payload.buffer, 'the rendered buffer travels with the payload');

  state.lengthMs = 61234;
  r = await editor({ subtune: 7 });
  p6assert.deepEqual([r.payload.subtune, r.payload.end], [1, 61234], 'the subtune is clamped and a measured length is kept');

  calls.length = 0;
  state.sid = new Uint8Array(128 * 1024 + 1);
  r = await editor();
  p6assert.deepEqual(r, { error: 'sd_arr_too_large' }, 'a .sid above 128 KiB is refused');
  p6assert.ok(!calls.some((c) => c.startsWith('render')), 'nothing renders for a refused file');
  state.sid = Uint8Array.from([80, 83, 73, 68, 0, 2]);

  state.exportError = Object.assign(new Error('relocation failed'), { code: 31, engineCode: -7 });
  r = await editor();
  p6assert.deepEqual(r, { error: 'sd_arr_failed', detail: 'relocation failed' }, 'an export failure keeps the relocator message');
  state.exportError = null;

  state.peak = 0;
  r = await editor();
  p6assert.deepEqual(r, { error: 'sd_arr_empty' }, 'silence is not sent');
  state.peak = 0.5;

  r = await editor({ song: null });
  p6assert.deepEqual(r, { error: 'sd_arr_no_song' }, 'no song, nothing to send');

  // Player: PSID/RSID only, the known length, the title and subtune in the name.
  const psid = new Uint8Array(0x7c + 64);
  psid.set([80, 83, 73, 68, 0, 2]);
  p6assert.equal(Abi.isSidBytes(psid), true, 'the fixture is a PSID file');
  const player = (current) => Arr.playerPayload({ host, abi: Abi, current, defaultMs: 180000 });
  calls.length = 0;
  r = await player({ bytes: psid, name: 'Folder/Cool Tune.sid', subtune: 2, info: { title: 'Cool Tune', subtunes: 5 }, lengthMs: 61000 });
  p6assert.deepEqual(calls, ['render:2:0:61000:' + psid.length], 'the Player renders the open file with its length');
  p6assert.deepEqual([r.payload.kind, r.payload.subtune, r.payload.start, r.payload.end, r.payload.name], ['sid', 2, 0, 61000, 'Cool Tune #3']);
  p6assert.deepEqual([...r.payload.song], [...psid], 'the clip carries the file bytes');
  r = await player({ bytes: psid, name: 'x/Untitled Tune.sid', subtune: 0, info: { title: '', subtunes: 1 }, lengthMs: 900000 });
  p6assert.deepEqual([r.payload.end, r.payload.name], [900000, 'Untitled Tune'], 'a 15-minute length stays; the file stem names a tune without title');
  r = await player({ bytes: psid, name: 't.sid', subtune: 0, info: { subtunes: 1 }, lengthMs: 0 });
  p6assert.equal(r.payload.end, 180000, 'an unknown length uses the default');
  r = await player({ bytes: Uint8Array.from([77, 46, 75, 46]), name: 'a.mod', subtune: 0, info: {}, lengthMs: 1000 });
  p6assert.deepEqual(r, { error: 'sd_arr_not_sid' }, 'only PSID and RSID files go to Arrange');
  const big = new Uint8Array(128 * 1024 + 1);
  big.set([82, 83, 73, 68, 0, 2]);
  r = await player({ bytes: big, name: 'big.sid', subtune: 0, info: {}, lengthMs: 1000 });
  p6assert.deepEqual(r, { error: 'sd_arr_too_large' }, 'a file above 128 KiB is refused');
  r = await player(null);
  p6assert.deepEqual(r, { error: 'sd_arr_no_song' }, 'no open file, nothing to send');
}

// Plan 6: the Arrange module is wired into the panel, the bundle and the CSS.
function p6Wiring() {
  const panel = p6Text('ui/js/desktop/apps/synth-studio-sid.js');
  p6assert.ok(panel.includes('SynthStudioSidArrange.create('), 'the panel creates the Arrange module');
  const bundles = p6Text('scripts/build-ui-bundles.js');
  const pl = bundles.indexOf("'ui/js/desktop/apps/synth-studio-sid-player.js'");
  const ar = bundles.indexOf("'ui/js/desktop/apps/synth-studio-sid-arrange.js'");
  const pn = bundles.indexOf("'ui/js/desktop/apps/synth-studio-sid.js'");
  p6assert.ok(pl > 0 && ar > pl && pn > ar, 'the Arrange module sits between the Player and the panel in the SID bundle');
  p6assert.ok(p6Text('ui/js/desktop/bundles/synth-studio-sid.bundle.js').includes('root.SynthStudioSidArrange = api'), 'the SID bundle carries the Arrange module');
  const css = p6Text('ui/css/desktop-app-synth-studio-sid.css');
  const at = css.indexOf('/* ---- plan 6: menus ---- */');
  p6assert.ok(at >= 0 && css.indexOf('.ss-sd .ss-sd-menu {', at) > at, 'the menu CSS lives in the plan 6 section');
  const src = p6Text('ui/js/desktop/apps/synth-studio-sid-arrange.js');
  for (const id of ['demos', 'send-arrange', 'pl-send-arrange']) p6assert.ok(src.includes("id: '" + id + "'"), 'toolbar action ' + id);
  p6assert.ok(src.split('\n').length < 800, 'the Arrange module stays under 800 lines');
}

// Plan 6: PSID/RSID files dropped or opened in the Tracker Player go to the SID Player (static checks of
// both ends of the aurago:synth-studio-open-sid event; the browser test runs the real flow).
function p6Handoff() {
  const tp = p6Text('ui/js/desktop/apps/synth-studio-tracker-player.js');
  const size = tp.indexOf('if (data.length > MAX_FILE_BYTES)');
  const hand = tp.indexOf('root.SynthStudioSidAbi?.isSidBytes?.(data)');
  const comp = tp.indexOf('let companions = ');
  p6assert.ok(size > 0 && hand > size && comp > hand, 'the SID hand-off sits between the size check and the companion files');
  const block = tp.slice(hand, comp);
  p6assert.ok(block.includes("await v.confirm(tr('sd_handoff_title'), tr('sd_handoff_text'))"), 'the hand-off asks first');
  p6assert.ok(block.includes("new CustomEvent('aurago:synth-studio-open-sid', { bubbles: true, detail: { bytes: data, name: label, path: String(o.path || '') } })"), 'the hand-off event carries bytes, name and path');
  p6assert.ok(block.includes('return false;'), 'the Tracker Player does not load the file');
  const app = p6Text('ui/js/desktop/apps/synth-studio.js');
  const after = app.indexOf('if (workspace.isSid?.()) ensureSid()?.activate?.(true, { restored: true });');
  const at = app.indexOf("root.addEventListener('aurago:synth-studio-open-sid'");
  p6assert.ok(after > 0 && at > after, 'synth-studio.js listens after ensureSid is set up');
  const listener = app.slice(at, app.indexOf('}, { signal });', at));
  p6assert.ok(listener.includes('[data-work-tab="sid"]'), 'the listener opens the SID tab');
  p6assert.ok(listener.includes("ensureSid()?.openBytes(d.bytes, d.name || 'tune.sid', { view: 'player', path: d.path || '' })"), 'the listener opens the file in the SID Player');
  p6assert.ok(p6Text('ui/js/desktop/bundles/synth-studio-tracker.bundle.js').includes('aurago:synth-studio-open-sid'), 'the tracker bundle carries the hand-off');
}

// Keys whose text may equal the English text in some languages (the usual word there).
// Technical terms that synth and C64 users keep in English in several languages (audit 2026-12-10):
// the ADSR stage names, "Digi boost" (libsidplayfp's feature name), "Envelope" and the 6502 "Zero page".
const P6_SAME_OK = new Set(['sd_demo_menu', 'sd_arr_subtune', 'sd_ins_ad', 'sd_ins_sr', 'sd_pl_digiboost', 'sd_reg_adsr', 'sd_zero_page']);

// Plan 6 i18n audit: every sd_* key the SID UI code uses exists in all 16 languages, keeps its
// placeholders and is translated; no synthStudio string still names Alt+1-7 (plan 2b moved it to 1-8).
function p6I18nAudit() {
  const dir = 'ui/js/desktop/apps/';
  const files = ['synth-studio.js', 'synth-studio-clips.js', 'synth-studio-tracker-player.js', 'synth-studio-sid.js',
    ...p6fs.readdirSync(p6path.join(P6_ROOT, dir)).filter((f) => /^synth-studio-sid-(files|regs|keys|editor|instruments|library|player|arrange)\.js$/.test(f))]
    .map((f) => dir + f);
  const notKeys = new Set([...p6Text(dir + 'synth-studio-sid-abi.js').matchAll(/['"](sd_[a-z0-9_]+)['"]/g)].map((m) => m[1]));
  const used = new Set();
  for (const f of files) for (const m of p6Text(f).matchAll(/'(sd_[a-z0-9_]*[a-z0-9])'/g)) if (!notKeys.has(m[1])) used.add(m[1]);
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
  const alt7 = new RegExp('Alt\\+1[' + String.fromCodePoint(0x2013) + '-]7(?![0-9])');
  for (const l of P6_LANGS) {
    for (const [k, v] of Object.entries(tables[l])) {
      if (k.startsWith('synthStudio.') && typeof v === 'string' && alt7.test(v)) problems.push(l + ' ' + k + ' still names Alt+1-7');
    }
  }
  p6assert.deepEqual(problems, [], 'SID i18n audit (' + used.size + ' keys)');
}

async function p6Arrange() {
  p6Keys();
  await p6Host();
  p6AppClips();
  await p6Payloads();
  p6Wiring();
  p6Handoff();
  p6I18nAudit();
}

async function main() {
    await p1Engines();
    await p2aRuntime();
    await p2bWiring();
    if (p2aSkipped) console.log('synth-studio-sid: ' + p2aSkipped + ' section(s) skipped');
    await p3Instruments();
    await p4Player();
    await p5Content();
    await p6Arrange();
    console.log('synth-studio-sid: all checks passed');
}

main().catch((err) => { console.error(err); process.exit(1); });
