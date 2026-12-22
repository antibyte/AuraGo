// SPDX-License-Identifier: GPL-3.0-only
// RB-338 mode tests. Sections are separate async functions called from main().
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';

// The package is "type": "module", so load the UMD file as a CommonJS function body.
const loadUmd = (file) => {
    const mod = { exports: {} };
    new Function('module', 'exports', fs.readFileSync(file, 'utf8'))(mod, mod.exports);
    return mod.exports;
};
const M = loadUmd('ui/js/desktop/apps/synth-studio-rb338-model.js');

async function modelSection() {
    // wire encodings
    assert.deepEqual(M.encodeGlobal(4, 140000), [35, 4, 0, 2, 34, 224]);
    assert.deepEqual(M.encodeGlobal(1, 1), [35, 1, 1]);
    assert.deepEqual(M.encodeDevice({ type: 'mixerChannel', ch: 2, k: 1, value: 100 }), [41, 0, 147, 2, 1, 100]);
    assert.deepEqual(M.encodeDevice({ type: 'mixerGlobal', id: 0, value: 90 }), [41, 0, 145, 0, 90]);
    assert.deepEqual(M.encodeDevice({ type: 'param', dev: M.DEV.TR808, ctrl: 3, value: 64 }), [41, 3, 57, 3, 64]);
    assert.deepEqual(M.encodeDevice({ type: 'patternField', dev: M.DEV.TR909, p: 5, field: 1, value: 12 }), [41, 4, 76, 5, 1, 12]);
    assert.deepEqual(M.encodeDevice({ type: 'step', dev: M.DEV.TR909, p: 0, step: 3, field: 1, value: 2 }), [41, 4, 79, 0, 3, 1, 2]);
    assert.equal(M.encodeDevice({ type: 'pattern', dev: M.DEV.TB303_2, p: 7, bytes: new Uint8Array(98) }).length, 4 + 98);
    assert.deepEqual(M.encodeControl('tb303_1.cutoff', 77), [41, 1, 40, 3, 77]);
    assert.deepEqual(M.encodeControl('pattern3.steps', 9, 4), [41, 3, 59, 4, 1, 9]);
    assert.deepEqual(Array.from(M.batch([[35, 1, 1], [41, 0, 147, 2, 1, 100]])), [3, 0, 35, 1, 1, 6, 0, 41, 0, 147, 2, 1, 100]);

    // controls table: unique ids, snapshot offsets inside the 192-byte block
    const ids = new Set(M.CONTROLS.map((c) => c.id));
    assert.equal(ids.size, M.CONTROLS.length);
    for (const c of M.CONTROLS) if (c.off !== null) assert.ok(c.off >= 0 && c.off < M.SNAPSHOT_SIZE, c.id);
    assert.equal(M.control('tr909.flam').off, 135 + 29);
    assert.equal(M.control('mixer3.level').off, 64 + 3 + 5 * 2 + 1);
    assert.equal(M.CONTROLS.filter((c) => /^tb303_[12]\.(tune|cutoff|reso|envmod|decay|accent|wave)$/.test(c.id)).length, 14);
    assert.equal(M.CONTROLS.filter((c) => /^tr808\./.test(c.id)).length, 27);
    assert.equal(M.ROW_LAYOUT.length, 4);

    // transport: stop-stop-stop reaches 0, loop start keeps the length
    let t = Object.assign(M.createTransport(), { playing: true, position: 3000, loopStart: 1536, loopEnd: 1536 + 4 * M.BAR });
    t = M.stopStep(t); assert.equal(t.playing, false); assert.equal(t.position, 3000);
    t = M.stopStep(t); assert.equal(t.position, 1536);
    t = M.stopStep(t); assert.equal(t.position, 0);
    const base = M.createTransport();
    const moved = M.loopStartStep(base, M.BAR);
    assert.equal(moved.loopStart, M.BAR);
    assert.equal(moved.loopEnd - moved.loopStart, base.loopEnd - base.loopStart);
    assert.equal(M.loopLengthStep(base, -10 * M.BAR).loopEnd, M.BAR);
    assert.equal(M.tempoStep(base, -10000000).tempo, M.TEMPO_MIN);
    // press rules: arrows idle in pattern mode, mode switch to pattern turns record off
    assert.deepEqual(M.transportPress(base, 'ff').messages, []);
    const song = Object.assign({}, base, { songMode: true, recording: true });
    assert.deepEqual(M.transportPress(song, 'mode').messages, [[35, 0, 0], [35, 2, 0]]);
    assert.deepEqual(M.transportPress(song, 'bar_up').messages, [[35, 8, 0, 0, 3, 0]]);
    assert.equal(M.transportPress(song, 'bar_up').transport.recording, true);
    assert.equal(M.transportPress(song, 'bar_down').transport.recording, false);
    assert.deepEqual(M.transportPress(base, 'record').messages, []);

    // 909 step values
    assert.deepEqual([0, 1, 2].map((c) => M.tr909StepValue(c, false, false, {})), [1, 2, 0]);
    assert.equal(M.tr909StepValue(0, false, false, { ctrl: true, alt: true }), 3);
    assert.equal(M.tr909StepValue(3, false, false, { ctrl: true, alt: true }), 0);
    assert.equal(M.tr909StepValue(0, false, true, {}), 3);
    assert.equal(M.tr909StepValue(0, true, false, {}), 2);
    assert.equal(M.tr909StepValue(2, true, false, {}), 0);
    assert.equal(M.tr909StepValue(0, false, false, { ctrl: true }), 1);
    assert.equal(M.tr909StepValue(0, false, false, { alt: true }), 2);
    assert.equal(M.otherHat909(8, 1), 9);
    assert.equal(M.otherHat909(8, 0), -1);

    // repeat, switch, meters
    assert.deepEqual([0, 399, 400, 499, 500, 2399, 2400, 2420].map(M.repeatExtraSteps), [0, 0, 0, 0, 1, 19, 20, 21]);
    assert.equal(M.switchPosition('pcf.mode', 2), 0);
    assert.equal(M.switchPosition('pcf.mode', 1), 1);
    assert.equal(M.switchPosition('tb303_1.wave', 127), 1);
    const states = [0, 1, 2, 3, 5, 7, 12, 19, 30, 49, 81, 127].map(M.meterState);
    assert.deepEqual(states, [0, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    assert.equal(M.headerMeterSegments(1), 1);
    assert.equal(M.headerMeterSegments(10), 4);
    assert.equal(M.grLit(0), 0);
    assert.equal(M.grLit(1), 0);
    assert.equal(M.grLit(18), 5);
    assert.equal(M.grLit(127), 9);

    // patterns: empty / emptied / next empty with wrap
    const plen = M.ROW_PATTERN[0].plen;
    const rowBuf = new Uint8Array(plen * 32);
    for (let p = 0; p < 32; p++) {
        rowBuf[plen * p + 1] = 16;
        M.emptiedPattern(0, rowBuf.subarray(plen * p, plen * p + plen)).forEach((b, i) => { rowBuf[plen * p + i] = b; });
    }
    assert.ok(M.isEmptyPattern(0, rowBuf.subarray(0, plen)));
    rowBuf[plen * 3 + 2] = 5; // a note in pattern 3
    assert.ok(!M.isEmptyPattern(0, rowBuf.subarray(plen * 3, plen * 4)));
    assert.equal(M.nextEmptyPattern(0, rowBuf, 2), 4);
    assert.equal(M.nextEmptyPattern(0, rowBuf, 31), 0);
    assert.equal(M.nextEmptyPattern(0, rowBuf, 3), 4);
    for (let p = 0; p < 32; p++) rowBuf[plen * p + 2] = 1;
    assert.equal(M.nextEmptyPattern(0, rowBuf, 0), null);
    const cleared = M.emptiedPattern(0, rowBuf.subarray(0, plen));
    assert.equal(cleared[1], 16);
    assert.deepEqual(Array.from(cleared.subarray(2, 8)), [0, 0, 0, 0, 0, 1]);
    assert.equal(M.PATTERNS_SIZE, 32 * 98 * 2 + 32 * 194 * 2);
    assert.equal(M.patternOffset(3, 31) + 194, M.PATTERNS_SIZE);
    assert.equal(M.patternIndex(2, 3), 18);

    // keyboard
    const k = M.keyAction;
    assert.deepEqual(k('Space', { playing: false }), { type: 'transport', name: 'play' });
    assert.deepEqual(k('Space', { playing: true }), { type: 'transport', name: 'stop' });
    assert.deepEqual(k('Numpad7', {}), { type: 'transport', name: 'bar_down' });
    assert.deepEqual(k('KeyC', { mode: 'synth', focusRow: 0 }), { type: 'note303', note: 0 });
    assert.deepEqual(k('Slash', { mode: 'synth', focusRow: 1 }), { type: 'note303', note: 12 });
    assert.deepEqual(k('KeyA', { mode: 'synth', focusRow: 3 }), { type: 'tapDrum', inst: 1 });
    assert.deepEqual(k('Minus', { mode: 'synth', focusRow: 2 }), { type: 'tapDrum', inst: 0 });
    assert.deepEqual(k('Minus', { mode: 'synth', focusRow: 0 }), { type: 'step303', name: 'note_pause' });
    assert.equal(k('Tab', { mode: 'synth', focusRow: 0, playing: false }), null);
    assert.deepEqual(k('Tab', { mode: 'synth', focusRow: 0, playing: true, shift: true, bare: true }), { type: 'tap303', rest: true });
    assert.equal(k('Tab', { mode: 'synth', focusRow: 0, playing: true, shift: true }), null, 'Tab on a focusable target moves the focus');
    assert.equal(k('Tab', { mode: 'synth', focusRow: 0, playing: true, bare: false }), null);
    assert.equal(k('Tab', { mode: 'synth', focusRow: 2, playing: true }), null);
    assert.deepEqual(k('KeyQ', { mode: 'patterns', focusRow: 0 }), { type: 'pattern', row: 1, button: 1 });
    assert.deepEqual(k('Comma', { mode: 'patterns', focusRow: 0 }), { type: 'pattern', row: 3, button: 8 });
    assert.equal(k('KeyP', { mode: 'patterns', focusRow: 0 }), null);
    assert.deepEqual(k('ArrowDown', {}), { type: 'focus', delta: 1 });
    assert.deepEqual(k('KeyV', { ctrl: true }), { type: 'edit', cmd: 'paste' });
    assert.equal(k('KeyF', { ctrl: true }), null);

    // snapshot decode of a hand-built buffer
    const buf = new ArrayBuffer(M.SNAPSHOT_SIZE);
    const b = new Uint8Array(buf);
    const dv = new DataView(buf);
    b[0] = 1; b[1] = 1 | 4 | 8; b[2] = 64;
    dv.setUint32(4, 77, true); dv.setFloat64(8, 123456, true); dv.setInt32(16, -5, true);
    dv.setUint32(20, 768, true); dv.setUint32(24, 3840, true); dv.setUint32(28, 140000, true);
    dv.setUint32(32, 2, true); dv.setUint32(36, 9, true); dv.setUint32(40, 1, true);
    b.set([255, 255, 255, 7], 44); b.set([0, 1, 2, 3], 48); b.set([10, 20, 30, 40], 52);
    b.set([50, 60], 56); b[58] = 18; b.set([1, 2, 3, 4], 59);
    b[64] = 100; b[65] = 3; b[66] = 2; b.set([1, 90, 64, 10, 0], 67 + 5);
    b[88 + 3] = 55; b[106 + 28] = 28; b[135 + 29] = 29; b[165 + 4] = 44; b[170 + 2] = 33; b[173 + 6] = 66; b[180 + 2] = 22;
    const s = M.decodeSnapshot(buf);
    assert.equal(s.version, 1);
    assert.deepEqual([s.playing, s.recording, s.songMode, s.loopOn, s.vintage], [true, false, true, true, false]);
    assert.equal(s.shuffle, 64);
    assert.deepEqual([s.appliedSeq, s.frames, s.tick, s.loopStart, s.loopEnd, s.tempo], [77, 123456, -5, 768, 3840, 140000]);
    assert.deepEqual([s.generation, s.tracksRev, s.merges], [2, 9, 1]);
    assert.deepEqual(s.playStep, [255, 255, 255, 7]);
    assert.deepEqual(s.playingPattern, [0, 1, 2, 3]);
    assert.deepEqual(s.channelMeters, [10, 20, 30, 40]);
    assert.deepEqual(s.masterMeters, [50, 60]);
    assert.equal(s.compGain, 18);
    assert.deepEqual(s.effectMeters, { delay: 1, dist: 2, pcf: 3, comp: 4 });
    assert.deepEqual([s.mixer.master, s.mixer.compId, s.mixer.pcfId], [100, 3, 2]);
    assert.deepEqual(s.mixer.channels[1], { mute: 1, level: 90, pan: 64, send: 10, dist: 0 });
    assert.equal(s.ctrl.tb303_1[3], 55);
    assert.equal(s.ctrl.tr808.length, 29);
    assert.equal(s.ctrl.tr808[28], 28);
    assert.equal(s.ctrl.tr909[29], 29);
    assert.equal(s.ctrl.delay[4], 44);
    assert.equal(s.ctrl.dist[2], 33);
    assert.equal(s.ctrl.pcf[6], 66);
    assert.equal(s.ctrl.comp[2], 22);
    // control offsets agree with the decoder
    assert.equal(b[M.control('tb303_1.cutoff').off], 55);
    assert.equal(b[M.control('mixer2.level').off], 90);
    assert.throws(() => M.decodeSnapshot(new ArrayBuffer(10)));
    console.log('rb338 model: ok');
}


async function wasmSection() {
    const dir = 'ui/js/vendor/rb338/';
    const module = await WebAssembly.compile(fs.readFileSync(dir + 'rb338-engine.wasm'));
    assert.equal(WebAssembly.Module.imports(module).length, 0);
    const x = (await WebAssembly.instantiate(module, {})).exports;
    assert.equal(x.orb_abi_version(), 1);
    // typed-array views are re-created on every access: any call may grow the memory
    const u8 = () => new Uint8Array(x.memory.buffer);
    const put = (bytes) => { const p = x.orb_alloc(bytes.length); u8().set(bytes, p); return p; };
    const kit = fs.readFileSync(dir + 'Standard.rbm');
    const kp = put(kit);
    const h = x.orb_create(kp, kit.length);
    assert.notEqual(h, 0, 'orb_create failed, error ' + x.orb_last_error());
    x.orb_free(kp, kit.length);

    // wasm == native, bit for bit: the song-mode export hashes the OpenRB-338 corpus WAV
    const readme = fs.readFileSync('tools/rb338-wasm/tests/data/README.md', 'utf8');
    for (const name of ['909_bass', '303_slide']) {
        const row = readme.split('\n').find((line) => line.includes('`' + name + '.rbs`'));
        const want = /`([0-9a-f]{64})`/.exec(row)[1];
        const song = fs.readFileSync('tools/rb338-wasm/tests/data/' + name + '.rbs');
        const sp = put(song);
        const r = x.orb_export_wav(h, sp, song.length, 0, 0, 9088);
        x.orb_free(sp, song.length);
        assert.ok(r >= 0, name + ' export failed: ' + r);
        const wav = Buffer.from(u8().slice(x.orb_io_ptr(h), x.orb_io_ptr(h) + x.orb_io_len(h)));
        assert.equal(wav.length, 44 + 176400 * 4);
        assert.equal(createHash('sha256').update(wav).digest('hex'), want, name + ' WAV hash');
    }

    // live path: load a song, push "play", render non-silent blocks
    const song = fs.readFileSync('tools/rb338-wasm/tests/data/909_bass.rbs');
    const sp = put(song);
    assert.ok(x.orb_load_song(h, sp, song.length) >= 0);
    x.orb_free(sp, song.length);
    const msg = Uint8Array.of(3, 0, 35, 1, 1);
    const mp = put(msg);
    assert.equal(x.orb_push(h, mp, msg.length, 1), 0);
    x.orb_free(mp, msg.length);
    let peak = 0;
    for (let i = 0; i < 40; i++) {
        const f = new Float32Array(x.memory.buffer, x.orb_render(h), 2048);
        assert.ok(f.every(Number.isFinite));
        for (const v of f) peak = Math.max(peak, Math.abs(v));
    }
    assert.ok(peak > 0.001, 'playback is silent, peak ' + peak);
    assert.equal(x.orb_snapshot(h) > 0, true);

    // cost of one 1024-frame engine call
    for (let i = 0; i < 20; i++) x.orb_render(h);
    const t0 = process.hrtime.bigint();
    let timedPeak = 0;
    for (let i = 0; i < 200; i++) { const f = new Float32Array(x.memory.buffer, x.orb_render(h), 2048); timedPeak = Math.max(timedPeak, Math.abs(f[100]), Math.abs(f[1124])); }
    const ms = Number(process.hrtime.bigint() - t0) / 1e6 / 200;
    console.log('rb338 wasm: orb_render ' + ms.toFixed(3) + ' ms/call (budget 1024 frames = 23.2 ms), peak sample ~' + timedPeak.toFixed(3) + '');
    if (ms > 1.5) console.warn('WARN: orb_render above 1.5 ms per call');
    assert.ok(ms <= 5, 'orb_render too slow: ' + ms + ' ms');
    x.orb_destroy(h);
    console.log('rb338 wasm: ok');
}

// The demo songs (scripts/rb338-demos, built by scripts/build-rb338-demos.mjs) load in the vendored
// engine, open in song mode with the loop over the whole song, and are what the build script makes.
async function demosSection() {
    const { buildAll, OUT_DIR, SONGS } = await import('./build-rb338-demos.mjs');
    const { openEngine } = await import('./rb338-demos/lib.mjs');
    const manifest = JSON.parse(fs.readFileSync(OUT_DIR + '/demos.json', 'utf8'));
    assert.deepEqual(manifest.map((d) => d.id), SONGS);
    assert.ok(manifest.length >= 6, 'six demo songs');
    assert.equal(new Set(manifest.map((d) => d.title)).size, manifest.length, 'unique titles');
    const engine = await openEngine();
    try {
        for (const d of manifest) {
            assert.deepEqual(Object.keys(d), ['id', 'title', 'style', 'bpm', 'bars', 'file', 'seconds']);
            assert.ok(d.bpm >= 90 && d.bpm <= 160, d.id + ' bpm');
            assert.ok(Math.abs(d.seconds - d.bars * 240 / d.bpm) < 0.1, d.id + ' seconds');
            assert.ok(d.seconds >= 90 && d.seconds <= 180, d.id + ' length ' + d.seconds);
            const bytes = fs.readFileSync(OUT_DIR + '/' + d.file);
            assert.equal(bytes.toString('latin1', 0, 4), 'CAT ', d.id + ' is an RBS file');
            assert.equal(engine.load(bytes), 0, d.id + ' loads');
            assert.equal(engine.info().title, d.title);
            const snap = M.decodeSnapshot(new Uint8Array(engine.x.memory.buffer.slice(engine.x.orb_snapshot(engine.h), engine.x.orb_snapshot(engine.h) + M.SNAPSHOT_SIZE)));
            assert.ok(snap.songMode && snap.loopOn, d.id + ' opens in song mode with the loop on');
            assert.deepEqual([snap.loopStart, snap.loopEnd, snap.tempo], [0, d.bars * M.BAR, d.bpm * 1000], d.id + ' loop range and tempo');
            assert.equal(Buffer.compare(engine.save(), bytes), 0, d.id + ' saves back to the same bytes');
        }
    } finally {
        engine.destroy();
    }
    // --check: rebuilding every song (which also renders each one, and checks length, headroom and
    // silence) gives the committed files
    const { files } = await buildAll();
    for (const [name, bytes] of files) {
        assert.equal(Buffer.compare(fs.readFileSync(OUT_DIR + '/' + name), bytes), 0, name + ' is up to date');
    }
    console.log('rb338 demos: ok (' + manifest.length + ' songs)');
}

// Source text with LF line ends (Windows checkouts may hold CRLF).
const readLf = (file) => fs.readFileSync(file, 'utf8').split(String.fromCharCode(13, 10)).join(String.fromCharCode(10));

// Replaces globals for one section; the returned function restores them.
function swapGlobals(values) {
    const saved = Object.keys(values).map((k) => [k, Object.getOwnPropertyDescriptor(globalThis, k)]);
    for (const [k, v] of Object.entries(values)) Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
    return () => { for (const [k, d] of saved) { if (d) Object.defineProperty(globalThis, k, d); else delete globalThis[k]; } };
}

// Clip cache pruning; the Tracker test runs the same checks on its host. `mk(i)` makes a distinct
// clip of the host's kind. Any object stands in for an AudioBuffer.
async function pruneChecks(clips, mk) {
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

// Arrange clip cache of the host: an export waits for clips still rendering; deleted clips are pruned.
async function clipsSection() {
    const Host = loadUmd('ui/js/desktop/apps/synth-studio-rb338-host.js');
    const song = Buffer.from('rb338-song').toString('base64');
    const clip = (start) => ({ id: 'c' + start, audio: { kind: 'rb338', song, mode: 'song', start, end: start + 768, frames: 10 } });
    let open;
    let gate = new Promise((res) => { open = res; });
    let renders = 0;
    class SlowWorker {
        postMessage(m) {
            const reply = (d) => setImmediate(() => this.onmessage && this.onmessage({ data: d }));
            if (m.type === 'init') reply({ type: 'ready' });
            else if (m.type === 'render') { renders++; gate.then(() => reply({ type: 'rendered', id: m.id, wav: new ArrayBuffer(44 + 16), frames: 4 })); }
        }
        terminate() {}
    }
    const restore = swapGlobals({
        Worker: SlowWorker,
        AudioBuffer: class { constructor(o) { this.length = o.length; this.ch = [new Float32Array(o.length), new Float32Array(o.length)]; } getChannelData(i) { return this.ch[i]; } },
        fetch: async () => ({ ok: true, arrayBuffer: async () => new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0]).buffer })
    });
    try {
        const a = clip(0);
        const proj = { tracks: [{ clips: [a] }] };
        const first = Host.clips.prepare(proj);
        // the export's prepare() finds nothing new while the clip is still pending
        let exported = false;
        const exportRun = Host.clips.prepare(proj).then(() => { exported = true; });
        await new Promise((res) => setTimeout(res, 30));
        assert.equal(exported, false, 'an export waits while a clip it uses is still rendering');
        open();
        await exportRun;
        assert.ok(Host.clips.buffer(a), 'the clip is in the cache when the export goes on');
        assert.equal(renders, 1, 'the clip renders once');
        await first;
        Host.clips.close();

        await pruneChecks(Host.clips, (i) => clip(i * 768));

        const release = Host.clips.retain('w');
        try {
            gate = new Promise((res) => { open = res; });
            const slow = clip(9000);
            const rendering = Host.clips.prepare({ tracks: [{ clips: [slow] }] }, null, 'w');
            for (let i = 0; i < 6; i++) Host.clips.put(clip(100 + i * 768), { n: i }, 'w');
            await Host.clips.prepare({ tracks: [] }, null, 'w');
            open();
            await rendering;
            assert.ok(Host.clips.buffer(slow), 'a clip deleted while it renders is not pruned');
            const gone = clip(100);
            assert.equal(Host.clips.buffer(gone), null, 'the oldest deleted clip was pruned');
            await Host.clips.prepare({ tracks: [{ clips: [gone] }] }, null, 'w');
            assert.ok(Host.clips.buffer(gone), 'undo brings the clip back: prepare renders it again');
        } finally {
            release();
        }
    } finally {
        Host.clips.close();
        restore();
    }
    // the app names each window as the owner of its clips and re-prepares after undo/redo
    const app = readLf('ui/js/desktop/apps/synth-studio-clips.js') + readLf('ui/js/desktop/apps/synth-studio.js');
    assert.ok(app.includes('clips?.retain?.(id)'), 'a window retains the clip cache as owner');
    assert.ok(app.includes('H.clips.prepare(p, () => clipProgress.progress(), id)'), 'prepare names the window');
    assert.ok(app.includes('H.clips.put(committed, payload.buffer, id)'), 'Send to Arrange names the window');
    assert.ok(app.includes('const kinds = new Set(clipRetained);'), 'kinds without clips left still prune');
    assert.ok(/function updatedHistory\(direction\) \{[^\n]*prepareClips\(currentProject\); \}/.test(app), 'undo/redo prepares again');
    console.log('rb338 clips: ok');
}

// Window close: RB-338 asks before unsaved edits are lost, drafts are keyed by the window's session.
async function closeGuardSection() {
    const seq = readLf('ui/js/desktop/apps/synth-studio-rb338-sequencer.js');
    // guardClose() runs against stubs of the closure it lives in
    const start = seq.indexOf('        let discardedAt = -1;');
    const end = seq.indexOf('\n        }\n', seq.indexOf('async function guardClose()', start));
    assert.ok(start > 0 && end > start, 'guardClose is found in the sequencer');
    const make = new Function('env', 'with (env) {\n' + seq.slice(start, end) + '\n        }\nreturn { guardClose, discarded: () => discardedAt }; }');
    const setup = (o) => {
        const log = [];
        const env = {
            modified: true, disposed: false, autoInflight: null, autoTimer: 0, editSeq: 7, NAMESPACE: 'synth-studio',
            ask: async (title, text) => { log.push(['ask', title, text]); return o.answer; },
            draftApi: () => ({ draft: (op, key, value, ns) => { log.push([op, key, ns]); return Promise.resolve(); } }),
            draftKey: () => 'draft-key',
            clearTimeout: (t) => log.push(['clearTimeout', t]),
            ...o.env
        };
        return { env, log, g: make(env) };
    };
    let t = setup({ answer: true, env: { modified: false } });
    assert.equal(await t.g.guardClose(), true, 'no unsaved edits: the window closes');
    assert.deepEqual(t.log, [], 'no unsaved edits: nothing is asked');
    t = setup({ answer: false });
    assert.equal(await t.g.guardClose(), false, 'a no keeps the window open');
    assert.deepEqual(t.log, [['ask', 'mode_rb338', 'rb_close_confirm']], 'the confirm is asked, the draft stays');
    assert.equal(t.g.discarded(), -1);
    let finish;
    t = setup({ answer: true, env: { autoTimer: 5, autoInflight: new Promise((res) => { finish = res; }) } });
    const closing = t.g.guardClose();
    await new Promise((res) => setTimeout(res, 10));
    assert.ok(!t.log.some((l) => l[0] === 'delete'), 'the draft is deleted only after the autosave in flight');
    t.log.push(['autosaved']);
    finish();
    assert.equal(await closing, true, 'a yes closes the window');
    assert.deepEqual(t.log, [['ask', 'mode_rb338', 'rb_close_confirm'], ['autosaved'], ['clearTimeout', 5], ['delete', 'draft-key', 'synth-studio']]);
    assert.equal(t.env.autoTimer, 0, 'the pending autosave is cancelled');
    assert.equal(t.g.discarded(), 7, 'the edits up to now are discarded');
    t.env.modified = false;
    await t.g.guardClose();
    assert.equal(t.g.discarded(), -1, 'a later close decides again');
    assert.ok(seq.includes('const discarded = discardedAt === editSeq;') && seq.includes('const last = !discarded && h && ready()'), 'dispose writes no last draft after a discard');
    assert.ok(/const api = \{[^\n]*guardClose[^\n]*dispose \};/.test(seq), 'the panel exposes guardClose');

    const app = readLf('ui/js/desktop/apps/synth-studio.js');
    assert.ok(app.includes('const sessionKey = () => ctx.sessionKey || ctx.state?.windows?.get(id)?.sessionKey || id;'), 'drafts use the session key');
    assert.ok(/SynthStudioRB338\.create\(workspace\.rb338, \{\n[^\n]*windowId: sessionKey\(\)/.test(app), 'RB-338 gets the session key as windowId');
    const guard = app.slice(app.indexOf('const guard = async () =>'), app.indexOf('ctx.setWindowBeforeClose?.(id, guard);'));
    assert.ok(guard.includes('if (rb338?.guardClose && !(await rb338.guardClose())) return false;'), 'the close guard consults RB-338');
    assert.ok(guard.indexOf('rb338.guardClose()') < guard.indexOf('storage.guard()'), 'RB-338 is asked before the project');

    const en = JSON.parse(fs.readFileSync('ui/lang/desktop/en.json', 'utf8'))['synthStudio.rb_close_confirm'];
    assert.ok(en, 'the close confirm has an English text');
    for (const lang of ['cs', 'da', 'de', 'el', 'es', 'fr', 'hi', 'it', 'ja', 'nl', 'no', 'pl', 'pt', 'sv', 'zh']) {
        const text = JSON.parse(fs.readFileSync('ui/lang/desktop/' + lang + '.json', 'utf8'))['synthStudio.rb_close_confirm'];
        assert.ok(text && text !== en && text.includes('RB-338'), lang + ' translates rb_close_confirm');
    }
    console.log('rb338 close guard: ok');
}

async function main() {
    await modelSection();
    await wasmSection();
    await demosSection();
    await clipsSection();
    await closeGuardSection();
}

main().catch((e) => { console.error(e); process.exit(1); });
