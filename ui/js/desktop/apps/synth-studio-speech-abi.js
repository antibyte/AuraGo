// SPDX-License-Identifier: MIT
// Synth Studio Retro Speech: JavaScript side of the rs_* C ABI of speech.wasm (plan 0 contract 4b).
// One file for every realm: main thread, classic Worker, Node.
(function (root, factory) {
    const api = factory(root);
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    else root.SynthStudioSpeechAbi = api;
})(typeof globalThis !== 'undefined' ? globalThis : self, function (root) {
    'use strict';

    const ABI_VERSION = 1;
    const ENGINE_VERSION = 1;
    const RATE = 44100;
    const MAX_FRAMES = 4096;
    const EVENT_BYTES = 40;
    const CHIP = Object.freeze({ ti99: 1, sc01: 2, al2: 3 });
    const CHIP_NAME = Object.freeze({ 1: 'ti99', 2: 'sc01', 3: 'al2' });
    const EV = Object.freeze({ PHONE: 1, PHONE_WAIT: 2, FRAME: 3, F0: 4, GAIN: 5, STOP: 6, INFLECTION: 7 });
    const PHONE_CUT = 1;
    const GET = Object.freeze({ NATIVE_SAMPLES: 1, BUSY: 2, RATE_MILLIHZ: 3, BUSY_SAMPLES: 4, PENDING: 5, OUT_SAMPLES: 6, NATIVE_PERIOD: 7 });
    const ERR = Object.freeze({ OK: 0, ARG: -1, STATE: -2, RANGE: -3, NOMEM: -4, TRAP: -102, ABI: -103 });
    const ROM_BYTES = Object.freeze({ sc01: 512, al2: 2048 });
    const BASE_CLOCK = Object.freeze({ ti99: 640000, sc01: 720000, al2: 3120000 });
    const DIVIDER = Object.freeze({ ti99: 80, sc01: 18, al2: 312 });
    const KNOWN_IMPORTS = Object.freeze(['env.emscripten_notify_memory_growth']);
    const EXPORT_NAMES = Object.freeze(['rs_abi_version', 'rs_version', 'rs_alloc', 'rs_free', 'rs_create', 'rs_destroy',
        'rs_load_rom', 'rs_set_clock', 'rs_play', 'rs_render', 'rs_ti99_tables', 'rs_get']);
    const has = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);
    const wasm = root.WebAssembly;

    class RsError extends Error {
        constructor(code, op) {
            super('Retro Speech engine error ' + code + ' in ' + op);
            this.name = 'RsError';
            this.code = code;
            this.op = op;
        }
    }

    function imports() {
        return { env: { emscripten_notify_memory_growth() {} } };
    }

    function toU8(data, op) {
        if (data instanceof Uint8Array) return data;
        if (data instanceof ArrayBuffer) return new Uint8Array(data);
        if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
        throw new RsError(ERR.ARG, op);
    }

    // [{ time, kind, code = 0, value = 0, p = [] }] -> Uint8Array(40 * n), little-endian rs_event records
    function packEvents(list) {
        const items = Array.isArray(list) ? list : [];
        const out = new Uint8Array(EVENT_BYTES * items.length);
        const dv = new DataView(out.buffer);
        items.forEach((e, i) => {
            const o = i * EVENT_BYTES;
            const time = e ? e.time : undefined;
            const p = (e && e.p) || [];
            if (!Number.isInteger(time) || time < 0 || time > 4294967295) throw new RsError(ERR.ARG, 'packEvents');
            if (p.length > 14) throw new RsError(ERR.ARG, 'packEvents');
            dv.setUint32(o, time, true);
            dv.setUint16(o + 4, e.kind & 0xffff, true);
            dv.setUint16(o + 6, (e.code || 0) & 0xffff, true);
            dv.setFloat32(o + 8, Number(e.value) || 0, true);
            for (let k = 0; k < p.length; k++) dv.setInt16(o + 12 + 2 * k, p[k] | 0, true);
        });
        return out;
    }

    function nativeRate(chip, steps) {
        const name = typeof chip === 'number' ? CHIP_NAME[chip] : chip;
        if (!has(BASE_CLOCK, name)) throw new RsError(ERR.ARG, 'nativeRate');
        return Math.floor(BASE_CLOCK[name] * Math.pow(2, (steps || 0) / 12) + 0.5) / DIVIDER[name];
    }

    function checkImports(module) {
        for (const imp of wasm.Module.imports(module)) {
            if (imp.kind !== 'function' || !KNOWN_IMPORTS.includes(imp.module + '.' + imp.name)) throw new RsError(ERR.ABI, 'imports');
        }
    }

    function finish(instance) {
        const ex = instance.exports;
        for (const name of EXPORT_NAMES) if (typeof ex[name] !== 'function') throw new RsError(ERR.ABI, name);
        if (ex.rs_abi_version() !== ABI_VERSION) throw new RsError(ERR.ABI, 'rs_abi_version');
        if (typeof ex._initialize === 'function') ex._initialize();
        if (ex.rs_version() !== ENGINE_VERSION) throw new RsError(ERR.ABI, 'rs_version');
        return bind(ex);
    }

    async function instantiate(source) {
        const module = source instanceof wasm.Module ? source : await wasm.compile(toU8(source, 'instantiate'));
        checkImports(module);
        return finish(await wasm.instantiate(module, imports()));
    }

    function instantiateSync(source) {
        const module = source instanceof wasm.Module ? source : new wasm.Module(toU8(source, 'instantiateSync'));
        checkImports(module);
        return finish(new wasm.Instance(module, imports()));
    }

    function bind(ex) {
        let scratch = 0;
        const eng = { exports: ex, dead: false };
        const heap = () => ex.memory.buffer;
        const check = (code, op) => { if (code < 0) throw new RsError(code, op); return code; };
        // A wasm trap marks the engine dead; it must be discarded.
        const guard = (op, fn) => {
            if (eng.dead) throw new RsError(ERR.TRAP, op);
            try {
                return fn();
            } catch (err) {
                if (err instanceof RsError) throw err;
                if (typeof wasm.RuntimeError === 'function' && err instanceof wasm.RuntimeError) {
                    eng.dead = true;
                    throw new RsError(ERR.TRAP, op);
                }
                throw err;
            }
        };
        const withBytes = (bytes, op, fn) => {
            const p = ex.rs_alloc(Math.max(1, bytes.length));
            if (!p) throw new RsError(ERR.NOMEM, op);
            try {
                new Uint8Array(heap(), p, bytes.length).set(bytes);
                return fn(p, bytes.length);
            } finally {
                ex.rs_free(p);
            }
        };

        eng.create = (chipName) => guard('create', () => {
            if (!has(CHIP, chipName)) throw new RsError(ERR.ARG, 'create');
            return check(ex.rs_create(CHIP[chipName]), 'create');
        });
        eng.destroy = (h) => guard('destroy', () => { check(ex.rs_destroy(h | 0), 'destroy'); });
        eng.loadRom = (h, bytes) => guard('loadRom', () => {
            check(withBytes(toU8(bytes, 'loadRom'), 'loadRom', (p, n) => ex.rs_load_rom(h | 0, p, n)), 'loadRom');
        });
        eng.setClock = (h, steps) => guard('setClock', () => { check(ex.rs_set_clock(h | 0, steps | 0), 'setClock'); });
        eng.play = (h, packedOrList) => guard('play', () => {
            const b = Array.isArray(packedOrList) ? packEvents(packedOrList) : toU8(packedOrList, 'play');
            if (b.length % EVENT_BYTES) throw new RsError(ERR.ARG, 'play');
            const n = b.length / EVENT_BYTES;
            if (!n) return 0;
            return check(withBytes(b, 'play', (p) => ex.rs_play(h | 0, p, n)), 'play');
        });
        eng.render = (h, frames) => guard('render', () => {
            const total = Number(frames);
            if (!Number.isInteger(total) || total < 0) throw new RsError(ERR.ARG, 'render');
            if (!scratch) {
                scratch = ex.rs_alloc(MAX_FRAMES * 4);
                if (!scratch) throw new RsError(ERR.NOMEM, 'render');
            }
            const out = new Float32Array(total);
            if (!total) check(ex.rs_render(h | 0, scratch, 0), 'render');
            for (let at = 0; at < total; at += MAX_FRAMES) {
                const n = Math.min(MAX_FRAMES, total - at);
                check(ex.rs_render(h | 0, scratch, n), 'render');
                out.set(new Float32Array(heap(), scratch, n), at);
            }
            return out;
        });
        eng.tables = () => guard('tables', () => {
            const n = check(ex.rs_ti99_tables(0), 'tables');
            const p = ex.rs_alloc(n * 4);
            if (!p) throw new RsError(ERR.NOMEM, 'tables');
            try {
                check(ex.rs_ti99_tables(p), 'tables');
                const a = new Int32Array(heap(), p, n).slice();
                return { energy: a.slice(0, 16), pitch: a.slice(16, 80), kbits: a.slice(80, 90), k: a.slice(90, 410) };
            } finally {
                ex.rs_free(p);
            }
        });
        eng.get = (h, key) => guard('get', () => check(ex.rs_get(h | 0, key | 0), 'get'));
        return eng;
    }

    return {
        ABI_VERSION, ENGINE_VERSION, RATE, MAX_FRAMES, EVENT_BYTES, CHIP, CHIP_NAME, EV, PHONE_CUT, GET, ERR, ROM_BYTES,
        BASE_CLOCK, DIVIDER, KNOWN_IMPORTS, EXPORT_NAMES, RsError, imports, instantiate, instantiateSync, packEvents, nativeRate
    };
});
