// SPDX-License-Identifier: MIT
// Adapted from synth-studio-tracker-abi.js
// Synth Studio SID: JavaScript side of the sd_* C ABI shared by sidplay.wasm, goat.wasm and goatexport.wasm
// (plan 0 contract b). One file for every realm: main thread, AudioWorkletGlobalScope, classic Worker, Node.
(function (root, factory) {
    const api = factory(root);
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    else root.SynthStudioSidAbi = api;
})(typeof globalThis !== 'undefined' ? globalThis : self, function (root) {
    'use strict';

    const ABI_VERSION = 1;
    const ENGINE = Object.freeze({ sidplay: 1, goat: 2, goatexport: 3 });
    const ENGINE_NAME = Object.freeze({ 1: 'sidplay', 2: 'goat', 3: 'goatexport' });
    const MAX_FRAMES = 4096;
    const IO_BYTES = 1048576;
    const MAX_MS = 900000;
    const CTL_INVALID = -2147483648;
    const ERR = Object.freeze({ OK: 0, ARG: -1, NOMEM: -2, FORMAT: -3, STATE: -4, RANGE: -5, UNSUPPORTED: -6, EXPORT: -7, INTERNAL: -8, NO_EXPORT: -101, EXIT: -102, ABI: -103 });
    const INFO = Object.freeze({ SUBTUNES: 1, START_SUBTUNE: 2, SUBTUNE: 3, SIDS: 4, LOAD_ADDR: 5, INIT_ADDR: 6, PLAY_ADDR: 7, CLOCK: 8, MODEL1: 9, MODEL2: 10, MODEL3: 11,
        SID2_ADDR: 12, SID3_ADDR: 13, COMPAT: 14, SPEED: 15, POSITION_MS: 16, EFF_CLOCK: 17, EFF_MODEL: 18 });
    const STR = Object.freeze({ TITLE: 1, AUTHOR: 2, RELEASED: 3, FORMAT: 4, ERROR: 5, MD5: 6, COMMENT: 7, EXTENSIONS: 8, VERSION: 9 });
    const CTL = Object.freeze({ MODEL: 1, CLOCK: 2, FILTER: 3, CURVE_6581: 4, RANGE_6581: 5, CURVE_8580: 6, DIGI_BOOST: 7, LENGTH_MS: 8, GT_MULTIPLIER: 9,
        GT_ADPARAM: 10, GT_FINEVIB: 11, GT_OPT_PULSE: 12, GT_OPT_REALTIME: 13 });
    const GT_FORMAT = Object.freeze({ sid: 0, prg: 1 });
    const GT_STATE_INTS = 22;
    const REG_BYTES = 96;
    const FIXED_TIME_MS = 946684800000; // 2000-01-01T00:00:00Z keeps engine output deterministic
    const KNOWN_IMPORTS = Object.freeze({
        wasi_snapshot_preview1: Object.freeze([
            'fd_write', 'fd_read', 'fd_close', 'fd_seek', 'fd_fdstat_get', 'fd_prestat_get', 'fd_prestat_dir_name',
            'path_open', 'environ_sizes_get', 'environ_get', 'args_sizes_get', 'args_get', 'clock_time_get',
            'clock_res_get', 'random_get', 'sched_yield', 'proc_exit'
        ]),
        env: Object.freeze([
            'emscripten_notify_memory_growth', 'emscripten_resize_heap', 'emscripten_date_now', 'emscripten_get_now',
            '_emscripten_get_now_is_monotonic', '_abort_js', '_tzset_js', '_localtime_js', '_gmtime_js',
            '_mktime_js', '_timegm_js'
        ])
    });

    class SdError extends Error {
        constructor(code, op) {
            super('SID engine error ' + code + ' in ' + op);
            this.name = 'SdError';
            this.code = code;
            this.op = op;
        }
    }

    // ---- UTF-8 (the AudioWorkletGlobalScope may lack TextEncoder/TextDecoder) ----------------

    function encodeFallback(str) {
        const out = [];
        for (const ch of String(str)) {
            let c = ch.codePointAt(0);
            if (c >= 0xd800 && c <= 0xdfff) c = 0xfffd;
            if (c < 0x80) out.push(c);
            else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
            else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
            else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
        }
        return Uint8Array.from(out);
    }

    function decodeFallback(bytes) {
        let s = '';
        for (let i = 0; i < bytes.length;) {
            const b = bytes[i];
            let c = 0xfffd, n = 1;
            if (b < 0x80) c = b;
            else if (b >= 0xc2 && b < 0xe0 && i + 1 < bytes.length) { c = ((b & 31) << 6) | (bytes[i + 1] & 63); n = 2; }
            else if (b >= 0xe0 && b < 0xf0 && i + 2 < bytes.length) { c = ((b & 15) << 12) | ((bytes[i + 1] & 63) << 6) | (bytes[i + 2] & 63); n = 3; }
            else if (b >= 0xf0 && b < 0xf5 && i + 3 < bytes.length) { c = ((b & 7) << 18) | ((bytes[i + 1] & 63) << 12) | ((bytes[i + 2] & 63) << 6) | (bytes[i + 3] & 63); n = 4; }
            s += String.fromCodePoint(c);
            i += n;
        }
        return s;
    }

    const utf8 = {
        encode(str) { return typeof root.TextEncoder === 'function' ? new root.TextEncoder().encode(String(str)) : encodeFallback(str); },
        decode(bytes) { return typeof root.TextDecoder === 'function' ? new root.TextDecoder('utf-8').decode(bytes) : decodeFallback(bytes); },
        encodeFallback,
        decodeFallback
    };

    function toU8(data) {
        if (data instanceof Uint8Array) return data;
        if (data instanceof ArrayBuffer) return new Uint8Array(data);
        if (ArrayBuffer.isView(data)) return new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
        throw new SdError(ERR.ARG, 'bytes');
    }

    // ---- WASI and env imports -----------------------------------------------------------------

    function wasiImports(getMemory, opts) {
        const log = opts && typeof opts.log === 'function' ? opts.log : null;
        let seed = 0x9e3779b9 | 0;
        const view = () => new DataView(getMemory().buffer);
        const bytes = () => new Uint8Array(getMemory().buffer);
        const zeroTm = (tm) => { if (typeof tm === 'number') bytes().fill(0, tm, tm + 44); };
        const wasi = {
            fd_write(fd, iovs, iovsLen, nwritten) {
                const dv = view();
                let total = 0;
                const parts = log ? [] : null;
                for (let i = 0; i < iovsLen; i++) {
                    const p = dv.getUint32(iovs + i * 8, true);
                    const n = dv.getUint32(iovs + i * 8 + 4, true);
                    total += n;
                    if (parts) parts.push(bytes().slice(p, p + n));
                }
                dv.setUint32(nwritten, total, true);
                if (parts && (fd === 1 || fd === 2) && total) {
                    const all = new Uint8Array(total);
                    let o = 0;
                    for (const x of parts) { all.set(x, o); o += x.length; }
                    log(utf8.decode(all));
                }
                return 0;
            },
            fd_read(fd, iovs, iovsLen, nread) { view().setUint32(nread, 0, true); return 0; },
            fd_close() { return 0; },
            fd_seek() { return 70; },
            fd_fdstat_get(fd, ptr) {
                if (fd > 2) return 8;
                bytes().fill(0, ptr, ptr + 24);
                view().setUint8(ptr, 2);
                return 0;
            },
            fd_prestat_get() { return 8; },
            fd_prestat_dir_name() { return 8; },
            path_open() { return 52; },
            environ_sizes_get(countPtr, sizePtr) { const dv = view(); dv.setUint32(countPtr, 0, true); dv.setUint32(sizePtr, 0, true); return 0; },
            environ_get() { return 0; },
            args_sizes_get(countPtr, sizePtr) { const dv = view(); dv.setUint32(countPtr, 0, true); dv.setUint32(sizePtr, 0, true); return 0; },
            args_get() { return 0; },
            clock_time_get(id, precision, timePtr) { view().setBigUint64(timePtr, BigInt(FIXED_TIME_MS) * 1000000n, true); return 0; },
            clock_res_get(id, resPtr) { view().setBigUint64(resPtr, 1000n, true); return 0; },
            random_get(ptr, len) {
                const b = bytes();
                for (let i = 0; i < len; i++) {
                    seed ^= seed << 13;
                    seed ^= seed >>> 17;
                    seed ^= seed << 5;
                    b[ptr + i] = seed & 255;
                }
                return 0;
            },
            sched_yield() { return 0; },
            proc_exit() { throw new SdError(ERR.EXIT, 'proc_exit'); }
        };
        const env = {
            emscripten_notify_memory_growth() {},
            emscripten_resize_heap() { return 0; },
            emscripten_date_now() { return FIXED_TIME_MS; },
            emscripten_get_now() { return 0; },
            _emscripten_get_now_is_monotonic() { return 1; },
            _abort_js() { throw new SdError(ERR.INTERNAL, 'abort'); },
            _tzset_js() {},
            _localtime_js(time, tm) { zeroTm(tm); },
            _gmtime_js(time, tm) { zeroTm(tm); },
            _mktime_js() { return FIXED_TIME_MS / 1000; },
            _timegm_js() { return FIXED_TIME_MS / 1000; }
        };
        return { wasi_snapshot_preview1: wasi, env };
    }

    // ---- instantiation and binding -----------------------------------------------------------

    function finish(instance) {
        const ex = instance.exports;
        if (typeof ex._initialize === 'function') ex._initialize();
        if (typeof ex.sd_abi_version !== 'function' || ex.sd_abi_version() !== ABI_VERSION) throw new SdError(ERR.ABI, 'sd_abi_version');
        return bind(ex);
    }

    async function instantiate(source, opts) {
        const module = source instanceof WebAssembly.Module ? source : await WebAssembly.compile(toU8(source));
        const ref = { memory: null };
        const instance = await WebAssembly.instantiate(module, wasiImports(() => ref.memory, opts));
        ref.memory = instance.exports.memory;
        return finish(instance);
    }

    function instantiateSync(source, opts) {
        const module = source instanceof WebAssembly.Module ? source : new WebAssembly.Module(toU8(source));
        const ref = { memory: null };
        const instance = new WebAssembly.Instance(module, wasiImports(() => ref.memory, opts));
        ref.memory = instance.exports.memory;
        return finish(instance);
    }

    function bind(ex) {
        const need = (name, op) => {
            const f = ex[name];
            if (typeof f !== 'function') throw new SdError(ERR.NO_EXPORT, op);
            return f;
        };
        const check = (code, op) => { if (typeof code === 'number' && code < 0) throw new SdError(code, op); return code; };
        const buf = () => ex.memory.buffer;
        const withBytes = (data, fn) => {
            const src = toU8(data);
            const n = src.length;
            const p = need('sd_alloc', 'alloc')(Math.max(1, n));
            if (!p) throw new SdError(ERR.NOMEM, 'alloc');
            try {
                new Uint8Array(buf(), p, n).set(src);
                return fn(p, n);
            } finally {
                ex.sd_free(p);
            }
        };
        const withOptional = (data, fn) => (data === null || data === undefined ? fn(0, 0) : withBytes(data, fn));
        const ioBytes = (len) => new Uint8Array(buf(), ex.sd_io_ptr(), len).slice();
        const id = ex.sd_engine_id();
        const eng = {
            exports: ex,
            id,
            name: ENGINE_NAME[id] || 'unknown',
            has(name) { return typeof ex[name] === 'function'; },
            create(rate) { const h = need('sd_create', 'create')(rate | 0); if (!h) throw new SdError(ERR.ARG, 'create'); return h; },
            destroy(h) { if (h) need('sd_destroy', 'destroy')(h); },
            render(h, frames) {
                const n = frames | 0;
                const got = check(need('sd_render', 'render')(h, n), 'render');
                return { frames: got, out: new Float32Array(buf(), ex.sd_out_ptr(h), n * 2).slice() };
            },
            setPlaying(h, on) { return check(need('sd_set_playing', 'setPlaying')(h, on ? 1 : 0), 'setPlaying'); },
            isEnded(h) { return check(need('sd_is_ended', 'isEnded')(h), 'isEnded') === 1; },
            selectSubtune(h, n) { return check(need('sd_select_subtune', 'selectSubtune')(h, n | 0), 'selectSubtune'); },
            info(h, key) { const v = need('sd_get_info', 'info')(h, key | 0); return v === CTL_INVALID ? null : v; },
            string(h, key) {
                const n = need('sd_get_string', 'string')(h, key | 0);
                if (n === ERR.UNSUPPORTED || n === ERR.STATE) return null; // STATE: no song loaded (like sd_get_info)
                return utf8.decode(ioBytes(check(n, 'string')));
            },
            setCtl(h, ctl, value) { return check(need('sd_set_ctl', 'setCtl')(h, ctl | 0, value | 0), 'setCtl'); },
            getCtl(h, ctl) { const v = need('sd_get_ctl', 'getCtl')(h, ctl | 0); return v === CTL_INVALID ? null : v; },
            // UNSUPPORTED controls are skipped, so goatCtl() also suits goatexport (no curves there)
            setCtls(h, list) {
                for (const [ctl, value] of list || []) {
                    const rc = need('sd_set_ctl', 'setCtls')(h, ctl | 0, value | 0);
                    if (rc !== ERR.UNSUPPORTED) check(rc, 'setCtls');
                }
            },
            setVoiceMute(h, sid, voice, mute) { return check(need('sd_set_voice_mute', 'setVoiceMute')(h, sid | 0, voice | 0, mute ? 1 : 0), 'setVoiceMute'); },
            regs(h) {
                const p = need('sd_regs_ptr', 'regs')(h);
                if (!p) throw new SdError(ERR.STATE, 'regs');
                return new Uint8Array(buf(), p, REG_BYTES).slice();
            },
            // sidplay
            setRoms(h, kernal, basic) {
                const f = need('sd_sp_set_roms', 'setRoms');
                return check(withOptional(kernal, (kp, kn) => withOptional(basic, (bp, bn) => f(h, kp, kn, bp, bn))), 'setRoms');
            },
            load(h, bytes, opts) {
                const o = opts || {};
                const f = need('sd_sp_load', 'load');
                let name = null;
                if (o.name) { const e = utf8.encode(String(o.name)); name = new Uint8Array(e.length + 1); name.set(e); }
                return check(withBytes(bytes, (dp, dn) => withOptional(o.companion, (cp, cn) => withOptional(name, (np) => f(h, dp, dn, cp, cn, np)))), 'load');
            },
            md5(h) { return eng.string(h, STR.MD5); },
            // goat (loadSong also on goatexport)
            loadSong(h, bytes) { const f = need('sd_gt_load', 'loadSong'); return check(withBytes(bytes, (p, n) => f(h, p, n)), 'loadSong'); },
            saveSong(h) { return ioBytes(check(need('sd_gt_save', 'saveSong')(h), 'saveSong')); },
            setCell(h, p, row, note, instr, cmd, data) { return check(need('sd_gt_set_cell', 'setCell')(h, p | 0, row | 0, note | 0, instr | 0, cmd | 0, data | 0), 'setCell'); },
            setOrder(h, subtune, voice, list, restart) {
                const f = need('sd_gt_set_order', 'setOrder');
                return check(withBytes(list, (p, n) => f(h, subtune | 0, voice | 0, p, n, restart | 0)), 'setOrder');
            },
            setInstrument(h, slot, record) { const f = need('sd_gt_set_instr', 'setInstrument'); return check(withBytes(record, (p, n) => f(h, slot | 0, p, n)), 'setInstrument'); },
            setTable(h, table, index, left, right) { return check(need('sd_gt_set_table', 'setTable')(h, table | 0, index | 0, left | 0, right | 0), 'setTable'); },
            playSong(h, subtune, order, row) { return check(need('sd_gt_play_song', 'playSong')(h, subtune | 0, order | 0, row | 0), 'playSong'); },
            playPatterns(h, subtune, pats, row) {
                const p = pats || [];
                return check(need('sd_gt_play_patterns', 'playPatterns')(h, subtune | 0, p[0] | 0, p[1] | 0, p[2] | 0, row | 0), 'playPatterns');
            },
            jam(h, voice, note, instr) { return check(need('sd_gt_jam', 'jam')(h, voice | 0, note | 0, instr | 0), 'jam'); },
            release(h, voice) { return check(need('sd_gt_release', 'release')(h, voice | 0), 'release'); },
            state(h) {
                const p = need('sd_gt_state_ptr', 'state')(h);
                if (!p) throw new SdError(ERR.STATE, 'state');
                const s = new Int32Array(buf(), p, GT_STATE_INTS).slice();
                const voices = [];
                for (let v = 0; v < 3; v++) {
                    const b = 4 + 6 * v;
                    voices.push({ order: s[b], pattern: s[b + 1], row: s[b + 2], wavePos: s[b + 3], pulsePos: s[b + 4], instr: s[b + 5] });
                }
                return { playing: s[0] !== 0, subtune: s[1], filterPos: s[2], tempo: s[3], voices };
            },
            passMs(h, subtune) { return check(need('sd_gt_pass_ms', 'passMs')(h, subtune | 0), 'passMs'); },
            // goatexport
            exportSong(h, format, opts) {
                const o = opts || {};
                const f = typeof format === 'number' ? format | 0 : (Object.prototype.hasOwnProperty.call(GT_FORMAT, format) ? GT_FORMAT[format] : -1);
                const playerAddr = o.playerAddr === undefined ? 0x1000 : o.playerAddr | 0;
                const zeroPage = o.zeroPage === undefined ? 0xfc : o.zeroPage | 0;
                const options = o.options === undefined ? 0 : o.options | 0;
                return ioBytes(check(need('sd_gt_export', 'exportSong')(h, f, playerAddr, zeroPage, options), 'exportSong'));
            }
        };
        return eng;
    }

    function readInfo(eng, h) {
        const num = (key, dflt) => { const v = eng.info(h, key); return v === null ? dflt : v; };
        const str = (key) => { const s = eng.string(h, key); return s === null ? '' : s; };
        const comment = eng.string(h, STR.COMMENT);
        return {
            engine: eng.name,
            title: str(STR.TITLE), author: str(STR.AUTHOR), released: str(STR.RELEASED), format: str(STR.FORMAT),
            comment: comment ? comment.split('\n') : [],
            subtunes: num(INFO.SUBTUNES, 0), startSubtune: num(INFO.START_SUBTUNE, 0), subtune: num(INFO.SUBTUNE, 0), sids: num(INFO.SIDS, 1),
            loadAddr: num(INFO.LOAD_ADDR, 0), initAddr: num(INFO.INIT_ADDR, 0), playAddr: num(INFO.PLAY_ADDR, 0),
            clock: num(INFO.CLOCK, 0), models: [num(INFO.MODEL1, 0), num(INFO.MODEL2, 0), num(INFO.MODEL3, 0)],
            sid2Addr: num(INFO.SID2_ADDR, 0), sid3Addr: num(INFO.SID3_ADDR, 0), compat: num(INFO.COMPAT, 0), speed: num(INFO.SPEED, 0),
            md5: eng.md5(h), effClock: num(INFO.EFF_CLOCK, 1), effModel: num(INFO.EFF_MODEL, 1)
        };
    }

    function isSidBytes(bytes) {
        const b = toU8(bytes);
        return b.length >= 4 && (b[0] === 80 || b[0] === 82) && b[1] === 83 && b[2] === 73 && b[3] === 68;
    }

    function isGoatSong(bytes) {
        const b = toU8(bytes);
        return b.length >= 4 && b[0] === 71 && b[1] === 84 && b[2] === 83 && ((b[3] >= 50 && b[3] <= 53) || b[3] === 33);
    }

    function goatCtl(settings) {
        const s = settings || {};
        const v = (x, d) => (x === true ? 1 : x === false ? 0 : typeof x === 'number' ? x | 0 : d);
        return [
            [CTL.MODEL, v(s.model, 1)], [CTL.CLOCK, v(s.clock, 1)], [CTL.CURVE_6581, v(s.curve6581, 500)], [CTL.RANGE_6581, v(s.range6581, 500)],
            [CTL.CURVE_8580, v(s.curve8580, 500)], [CTL.GT_MULTIPLIER, v(s.multiplier, 1)], [CTL.GT_ADPARAM, v(s.adparam, 0x0f00)],
            [CTL.GT_FINEVIB, v(s.fineVibrato, 1)], [CTL.GT_OPT_PULSE, v(s.optimizePulse, 1)], [CTL.GT_OPT_REALTIME, v(s.optimizeRealtime, 1)]
        ];
    }

    return {
        ABI_VERSION, ENGINE, ENGINE_NAME, MAX_FRAMES, IO_BYTES, MAX_MS, CTL_INVALID, ERR, INFO, STR, CTL, GT_FORMAT, GT_STATE_INTS,
        KNOWN_IMPORTS, SdError, utf8, wasiImports, instantiate, instantiateSync, bind, readInfo, isSidBytes, isGoatSong, goatCtl
    };
});
