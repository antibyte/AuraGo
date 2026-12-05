// SPDX-License-Identifier: MIT
// Synth Studio Tracker: JavaScript side of the tk_* C ABI shared by the tracker engines
// (openmpt.wasm, hvl.wasm, later uade.wasm). One file for every realm: main thread,
// AudioWorkletGlobalScope (added with audioWorklet.addModule before the worklet), the classic
// render Worker (importScripts) and Node tests. No DOM, no fetch, no emscripten glue.
(function (root, factory) {
    const api = factory(root);
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    else root.SynthStudioTrackerAbi = api;
})(typeof globalThis !== 'undefined' ? globalThis : self, function (root) {
    'use strict';

    const ABI_VERSION = 1;
    const ENGINE = Object.freeze({ openmpt: 1, hvl: 2, uade: 3 });
    const ENGINE_NAME = Object.freeze({ 1: 'openmpt', 2: 'hvl', 3: 'uade' });
    const ERR = Object.freeze({
        ARG: -1, NOMEM: -2, FORMAT: -3, STATE: -4, RANGE: -5, UNSUPPORTED: -6, NOT_EDITABLE: -7, INTERNAL: -8,
        ABI: -100, NO_EXPORT: -101, EXIT: -102
    });
    const LOAD = Object.freeze({ PLAYER: 0, EDITOR: 1 });
    const STR = Object.freeze({
        TITLE: 1, TYPE: 2, TYPE_LONG: 3, TRACKER: 4, ARTIST: 5, MESSAGE: 6, SAMPLE_NAMES: 7,
        INSTRUMENT_NAMES: 8, SUBSONG_NAMES: 9, EXTENSIONS: 10, WARNINGS: 11, MISSING_FILES: 12
    });
    const CTL = Object.freeze({ LOOP: 1, AMIGA_FILTER: 2, STEREO_SEPARATION: 3, MAX_SECONDS: 4, GAIN_MB: 5 });
    const CTL_INVALID = -2147483648;
    const MAX_FRAMES = 4096;
    const MAX_VU_CHANNELS = 64;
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

    class TkError extends Error {
        constructor(code, op) {
            super('tracker engine error ' + code + ' in ' + op);
            this.name = 'TkError';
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
        throw new TkError(ERR.ARG, 'bytes');
    }

    function latin1(text, max) {
        const s = String(text || '');
        const out = new Uint8Array(Math.min(s.length, max));
        for (let i = 0; i < out.length; i++) { const c = s.charCodeAt(i); out[i] = c < 256 ? c : 63; }
        return out;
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
            fd_read(fd, iovs, iovsLen, nread) { view().setUint32(nread, 0, true); return 8; },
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
            proc_exit(code) { throw new TkError(ERR.EXIT, 'proc_exit ' + code); }
        };
        const env = {
            emscripten_notify_memory_growth() {},
            emscripten_resize_heap() { return 0; },
            emscripten_date_now() { return FIXED_TIME_MS; },
            emscripten_get_now() { return 0; },
            _emscripten_get_now_is_monotonic() { return 1; },
            _abort_js() { throw new TkError(ERR.INTERNAL, 'abort'); },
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
        else if (typeof ex.__wasm_call_ctors === 'function') ex.__wasm_call_ctors();
        if (typeof ex.tk_abi_version !== 'function' || ex.tk_abi_version() !== ABI_VERSION) throw new TkError(ERR.ABI, 'tk_abi_version');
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
        const need = (name) => {
            const f = ex[name];
            if (typeof f !== 'function') throw new TkError(ERR.NO_EXPORT, name);
            return f;
        };
        const check = (code, op) => { if (typeof code === 'number' && code < 0) throw new TkError(code, op); return code; };
        const buf = () => ex.memory.buffer;
        const withBytes = (data, fn) => {
            const src = toU8(data);
            const n = src.length;
            const p = need('tk_alloc')(Math.max(1, n));
            if (!p) throw new TkError(ERR.NOMEM, 'tk_alloc');
            try {
                new Uint8Array(buf(), p, n).set(src);
                return fn(p, n);
            } finally {
                ex.tk_free(p);
            }
        };
        const io = (len) => utf8.decode(new Uint8Array(buf(), ex.tk_io_ptr(), len).slice());
        const id = ex.tk_engine_id();
        return {
            exports: ex,
            id,
            name: ENGINE_NAME[id] || 'unknown',
            has(name) { return typeof ex[name] === 'function'; },
            create(rate) { const h = ex.tk_create(rate | 0); if (!h) throw new TkError(ERR.ARG, 'create'); return h; },
            destroy(h) { if (h) ex.tk_destroy(h); },
            load(h, bytes, flags) { return check(withBytes(bytes, (p, n) => ex.tk_load(h, p, n, flags | 0)), 'load'); },
            render(h, frames) {
                const n = frames | 0;
                const got = check(ex.tk_render(h, n), 'render');
                return { frames: got, data: new Float32Array(buf(), ex.tk_out_ptr(h), n * 2) };
            },
            setPlaying(h, on) { return check(ex.tk_set_playing(h, on ? 1 : 0), 'setPlaying'); },
            isEnded(h) { return check(ex.tk_is_ended(h), 'isEnded') === 1; },
            state(h) {
                const order = check(ex.tk_get_order(h), 'state');
                const pattern = ex.tk_get_pattern(h);
                return {
                    order,
                    row: check(ex.tk_get_row(h), 'state'),
                    pattern: pattern >= 0 ? pattern : -1,
                    speed: check(ex.tk_get_speed(h), 'state'),
                    tempo: ex.tk_get_tempo(h),
                    seconds: ex.tk_get_position_seconds(h),
                    subsong: check(ex.tk_get_subsong(h), 'state'),
                    ended: ex.tk_is_ended(h) === 1
                };
            },
            channels(h) { return check(ex.tk_get_num_channels(h), 'channels'); },
            duration(h) {
                const d = ex.tk_get_duration_seconds(h);
                if (d === ERR.STATE || d === ERR.ARG || d === ERR.INTERNAL) throw new TkError(d, 'duration');
                return d < 0 ? -1 : d;
            },
            subsongs(h) { return check(ex.tk_get_num_subsongs(h), 'subsongs'); },
            subsong(h) { return check(ex.tk_get_subsong(h), 'subsong'); },
            selectSubsong(h, n) { return check(ex.tk_select_subsong(h, n | 0), 'selectSubsong'); },
            seekSeconds(h, seconds) { return check(ex.tk_seek_seconds(h, Number(seconds)), 'seekSeconds'); },
            setPosition(h, order, row) { return check(ex.tk_set_position(h, order | 0, row | 0), 'setPosition'); },
            string(h, key) { return io(check(ex.tk_get_string(h, key | 0), 'string')); },
            vu(h, channels) {
                const c = Math.max(0, Math.min(MAX_VU_CHANNELS, channels | 0));
                return new Float32Array(buf(), ex.tk_vu_ptr(h), c * 2).slice();
            },
            setCtl(h, ctl, value) { return check(ex.tk_set_ctl(h, ctl | 0, value | 0), 'setCtl'); },
            getCtl(h, ctl) {
                const v = ex.tk_get_ctl(h, ctl | 0);
                if (v === CTL_INVALID) throw new TkError(ERR.UNSUPPORTED, 'getCtl');
                return v;
            },
            setChannelMute(h, channel, mute) { return check(ex.tk_set_channel_mute(h, channel | 0, mute ? 1 : 0), 'setChannelMute'); },
            probe(bytes) { return withBytes(bytes, (p, n) => need('tk_probe')(p, n)); },
            orders(h) {
                const n = check(need('tk_get_num_orders')(h), 'orders');
                const out = [];
                for (let i = 0; i < n; i++) out.push(check(ex.tk_get_order_pattern(h, i), 'orders'));
                return out;
            },
            numPatterns(h) { return check(need('tk_get_num_patterns')(h), 'numPatterns'); },
            patternRows(h, p) { return check(need('tk_get_pattern_rows')(h, p | 0), 'patternRows'); },
            patternText(h, p) {
                const len = check(need('tk_format_pattern')(h, p | 0), 'patternText');
                if (!len) return [];
                return io(len).split('\n').map((r) => r.split('|'));
            },
            setCell(h, p, r, c, word) { return check(need('tk_mod_set_cell')(h, p | 0, r | 0, c | 0, word | 0), 'setCell'); },
            setOrders(h, table, length, restart) {
                const t = new Uint8Array(128);
                t.set(toU8(table).subarray(0, 128));
                return check(withBytes(t, (p) => need('tk_mod_set_orders')(h, p, length | 0, restart | 0)), 'setOrders');
            },
            setSample(h, slot, pcm, loopStart, loopLength, volume, finetune, name) {
                const nm = latin1(name, 22);
                return check(withBytes(pcm, (pp, n) => withBytes(nm, (np) => need('tk_mod_set_sample')(
                    h, slot | 0, pp, n, loopStart | 0, loopLength | 0, volume | 0, finetune | 0, np, nm.length))), 'setSample');
            },
            setSampleProps(h, slot, loopStart, loopLength, volume, finetune) {
                return check(need('tk_mod_set_sample_props')(h, slot | 0, loopStart | 0, loopLength | 0, volume | 0, finetune | 0), 'setSampleProps');
            },
            setInitialTempo(h, speed, bpm) { return check(need('tk_mod_set_initial_tempo')(h, speed | 0, bpm | 0), 'setInitialTempo'); },
            playPattern(h, pattern, row) { return check(need('tk_mod_play_pattern')(h, pattern | 0, row | 0), 'playPattern'); },
            playNote(h, sample, note, volume) { return check(need('tk_mod_play_note')(h, sample | 0, note | 0, Number(volume)), 'playNote'); },
            stopNote(h, voice) { return check(need('tk_mod_stop_note')(h, voice | 0), 'stopNote'); },
            setFilename(h, name) { return check(withBytes(utf8.encode(name), (p, n) => need('tk_set_filename')(h, p, n)), 'setFilename'); },
            addFile(h, name, bytes) {
                const nm = utf8.encode(name);
                return check(withBytes(bytes, (dp, dn) => withBytes(nm, (np, nn) => need('tk_add_file')(h, np, nn, dp, dn))), 'addFile');
            },
            clearFiles(h) { return check(need('tk_clear_files')(h), 'clearFiles'); }
        };
    }

    function readInfo(eng, h) {
        const list = (key) => { const s = eng.string(h, key); return s ? s.split('\n') : []; };
        const openmpt = eng.name === 'openmpt';
        const type = eng.string(h, STR.TYPE);
        const channels = eng.channels(h);
        const patternRows = [];
        if (openmpt) {
            const n = eng.numPatterns(h);
            for (let p = 0; p < n; p++) patternRows.push(eng.patternRows(h, p));
        }
        return {
            engine: eng.name,
            title: eng.string(h, STR.TITLE),
            type,
            typeLong: eng.string(h, STR.TYPE_LONG),
            tracker: eng.string(h, STR.TRACKER),
            artist: eng.string(h, STR.ARTIST),
            message: eng.string(h, STR.MESSAGE),
            warnings: eng.string(h, STR.WARNINGS),
            channels,
            subsongs: eng.subsongs(h),
            subsong: eng.subsong(h),
            subsongNames: list(STR.SUBSONG_NAMES),
            duration: eng.duration(h),
            sampleNames: list(STR.SAMPLE_NAMES),
            instrumentNames: list(STR.INSTRUMENT_NAMES),
            orders: openmpt ? eng.orders(h) : [],
            patternRows,
            seekable: openmpt,
            editable: openmpt && (type === 'mod' || type === 'stk') && (channels === 4 || channels === 6 || channels === 8),
            missing: list(STR.MISSING_FILES)
        };
    }

    function isHvlBytes(bytes) {
        const b = toU8(bytes);
        if (b.length < 4) return false;
        if (b[0] === 84 && b[1] === 72 && b[2] === 88 && b[3] < 3) return true;
        return b[0] === 72 && b[1] === 86 && b[2] === 76 && b[3] <= 1;
    }

    return {
        ABI_VERSION, ENGINE, ENGINE_NAME, ERR, LOAD, STR, CTL, CTL_INVALID, MAX_FRAMES, MAX_VU_CHANNELS, FIXED_TIME_MS,
        KNOWN_IMPORTS, TkError, utf8, wasiImports, instantiate, instantiateSync, bind, readInfo, isHvlBytes
    };
});
