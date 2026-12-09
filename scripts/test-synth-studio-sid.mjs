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

async function main() {
    await p1Engines();
    console.log('synth-studio-sid: all checks passed');
}

main().catch((err) => { console.error(err); process.exit(1); });
