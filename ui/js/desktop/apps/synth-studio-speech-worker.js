// SPDX-License-Identifier: MIT
// Synth Studio Retro Speech: classic render Worker (plan 0 contract 4c). One engine instance from the cached Module;
// every request uses fresh handles and destroys them, so renders are byte-identical.
//   main -> worker: init{abiUrl} engine{module|bytes, roms{sc01, al2}} render{id, chip, clock, voices, frames, trim, limit}
//                   tables{id} close
//   worker -> main: ready{} engineReady{chips} rendered{id, pcm, frames, peak} tables{id, tables}
//                   failed{id, code, engineCode, message?}
// Codes: 10 engine or ABI load, 20 not ready, 21 trap or unexpected error, 30 ROM load failed, 31 rs_* error.
(function (self) {
    'use strict';

    const RATE = 44100;
    const MAX_VOICES = 4;
    const MAX_RENDER_FRAMES = 180 * RATE;
    const MAX_TRIM = RATE;
    const KNEE = 0.75;
    const CEILING = 0.8912509;          // -1 dBFS (P24)
    const DC_HZ = 20;                   // (amended 2026-12-16) the chips are AC-coupled at the output
    let Abi = null;
    let module = null;                  // cached WebAssembly.Module
    let engine = null;                  // live instance; dropped after a trap or an unexpected error
    let roms = { sc01: null, al2: null };
    let chips = null;

    class Failure {
        constructor(code, engineCode, message) {
            this.code = code;
            this.engineCode = engineCode || 0;
            this.message = message;
        }
    }

    const post = (msg, transfer) => self.postMessage(msg, transfer || []);
    const u8Loose = (data) => (data instanceof Uint8Array ? data : data instanceof ArrayBuffer ? new Uint8Array(data)
        : ArrayBuffer.isView(data) ? new Uint8Array(data.buffer, data.byteOffset, data.byteLength) : new Uint8Array(0));
    // R2: a voice is an ArrayBuffer or a typed array / DataView; anything else is an ARG error (code 31), like the rs_* argument errors
    const u8 = (data) => {
        if (!(data instanceof ArrayBuffer) && !ArrayBuffer.isView(data)) throw new Failure(31, Abi.ERR.ARG, 'voice is not a byte buffer');
        return u8Loose(data);
    };
    const isRs = (err) => !!(Abi && err instanceof Abi.RsError);

    // P24: y = x up to 0.75; above, sign(x) * (0.75 + w * tanh((|x| - 0.75) / w)) with w = ceiling - 0.75. In place.
    function limit(samples) {
        const w = CEILING - KNEE;
        for (let i = 0; i < samples.length; i++) {
            const v = samples[i], a = Math.abs(v);
            if (a > KNEE) samples[i] = Math.sign(v) * (KNEE + w * Math.tanh((a - KNEE) / w));
        }
        return samples;
    }

    // (amended 2026-12-16) One-pole high-pass at 20 Hz, y[n] = x[n] - x[n-1] + r * y[n-1], double precision, from zero. In place.
    // The chips keep a DC offset after zero-energy frames and rests; hardware is AC-coupled, and the steps would thump.
    function dcBlock(samples) {
        const r = 1 - 2 * Math.PI * DC_HZ / RATE;
        let x1 = 0, y1 = 0;
        for (let i = 0; i < samples.length; i++) {
            const x = samples[i];
            y1 = x - x1 + r * y1;
            x1 = x;
            samples[i] = y1;
        }
        return samples;
    }

    // Sum of equal-length Float32Arrays; the score has already put 1/sqrt(n) into the GAIN events.
    function mixVoices(list) {
        const out = new Float32Array(list.length ? list[0].length : 0);
        for (const pcm of list) for (let i = 0; i < out.length; i++) out[i] += pcm[i];
        return out;
    }

    // Pure: also used by the Node tests. romSet = { sc01: bytes|null, al2: bytes|null }.
    function renderRequest(eng, romSet, req) {
        const chip = String(req.chip || '');
        const voices = Array.isArray(req.voices) ? req.voices : [];
        const frames = Number(req.frames), trim = req.trim === undefined ? 0 : Number(req.trim), clock = req.clock === undefined ? 0 : Number(req.clock);
        if (!Object.prototype.hasOwnProperty.call(Abi.CHIP, chip)) throw new Failure(31, Abi.ERR.RANGE, 'unknown chip');
        if (voices.length < 1 || voices.length > MAX_VOICES || !Number.isInteger(frames) || frames < 1 || frames > MAX_RENDER_FRAMES
            || !Number.isInteger(trim) || trim < 0 || trim > MAX_TRIM || !Number.isInteger(clock)) throw new Failure(31, Abi.ERR.RANGE, 'request out of range');
        const rom = chip === 'ti99' ? null : (romSet && romSet[chip]) || null;
        if (chip !== 'ti99' && !rom) throw new Failure(31, Abi.ERR.STATE, 'chip not ready');
        const pcms = [];
        for (const bytes of voices) {
            const h = eng.create(chip);
            try {
                if (rom) {
                    try {
                        eng.loadRom(h, rom);
                    } catch (err) {
                        if (isRs(err) && err.code !== Abi.ERR.TRAP) throw new Failure(30, err.code);
                        throw err;
                    }
                }
                eng.setClock(h, clock);
                eng.play(h, u8(bytes));
                pcms.push(dcBlock(eng.render(h, trim + frames)).subarray(trim));
            } finally {
                if (!eng.dead) { try { eng.destroy(h); } catch (_err) { /* the handle goes with the instance */ } }
            }
        }
        const pcm = mixVoices(pcms);
        if (req.limit) limit(pcm);
        let peak = 0;
        for (let i = 0; i < pcm.length; i++) { const a = Math.abs(pcm[i]); if (a > peak) peak = a; }
        return { pcm, peak };
    }

    function tablesRequest(eng) {
        const t = eng.tables();
        return { energy: Array.from(t.energy), pitch: Array.from(t.pitch), kbits: Array.from(t.kbits), k: Array.from(t.k) };
    }

    function live() {
        if (!module || !chips) throw new Failure(20, 0);
        if (!engine || engine.dead) engine = Abi.instantiateSync(module);
        return engine;
    }

    const handlers = {
        init(d) {
            try {
                self.importScripts(String(d.abiUrl || ''));
                Abi = self.SynthStudioSpeechAbi || null;
                if (!Abi) throw new Error('SynthStudioSpeechAbi missing');
                post({ type: 'ready' });
            } catch (_err) {
                Abi = null;
                post({ type: 'failed', id: null, code: 10, engineCode: 0 });
            }
        },
        engine(d) {
            try {
                const mod = d.module || new WebAssembly.Module(u8Loose(d.bytes));
                const eng = Abi.instantiateSync(mod);
                const nextRoms = { sc01: null, al2: null };
                const ready = { ti99: true, sc01: false, al2: false };
                for (const chip of ['sc01', 'al2']) {
                    const raw = d.roms && d.roms[chip];
                    if (!raw) continue;
                    const bytes = u8Loose(raw).slice();
                    let h = 0;
                    try {
                        h = eng.create(chip);
                        eng.loadRom(h, bytes);
                        nextRoms[chip] = bytes;
                        ready[chip] = true;
                    } catch (err) {
                        if (!isRs(err) || eng.dead) throw err;
                    } finally {
                        if (h && !eng.dead) eng.destroy(h);
                    }
                }
                module = mod;
                engine = eng;
                roms = nextRoms;
                chips = ready;
                post({ type: 'engineReady', chips: ready });
            } catch (err) {
                module = null;
                engine = null;
                chips = null;
                post({ type: 'failed', id: null, code: 10, engineCode: err && typeof err.code === 'number' ? err.code : 0 });
            }
        },
        render(d) {
            const r = renderRequest(live(), roms, d);
            const buf = r.pcm.buffer;
            post({ type: 'rendered', id: d.id, pcm: buf, frames: r.pcm.length, peak: r.peak }, [buf]);
        },
        tables(d) {
            post({ type: 'tables', id: d.id, tables: tablesRequest(live()) });
        },
        close() { self.close(); }
    };

    function fail(d, err) {
        const id = d && d.id !== undefined ? d.id : null;
        if (err instanceof Failure) {
            const msg = { type: 'failed', id, code: err.code, engineCode: err.engineCode };
            if (err.message) msg.message = err.message;
            post(msg);
        } else if (isRs(err) && err.code !== Abi.ERR.TRAP) {
            post({ type: 'failed', id, code: 31, engineCode: err.code });
        } else {
            engine = null;     // re-instantiated from the cached Module on the next request
            post({ type: 'failed', id, code: 21, engineCode: isRs(err) ? err.code : 0, message: String((err && err.message) || err) });
        }
    }

    self.SynthStudioSpeechWorker = { RATE, handlers, renderRequest, tablesRequest, mixVoices, limit, dcBlock };
    self.onmessage = (e) => {
        const d = e && e.data;
        if (!d || typeof d.type !== 'string' || !Object.prototype.hasOwnProperty.call(handlers, d.type)) return;
        if (d.type !== 'init' && d.type !== 'close' && !Abi) { fail(d, new Failure(20, 0)); return; }
        try { handlers[d.type](d); } catch (err) { fail(d, err); }
    };
})(self);
