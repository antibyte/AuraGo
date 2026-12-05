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

async function main() {
    abiUnit();
    console.log('synth-studio-tracker: all checks passed');
}

main().catch((err) => { console.error(err); process.exit(1); });
