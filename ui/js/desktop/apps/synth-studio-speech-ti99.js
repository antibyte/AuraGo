// SPDX-License-Identifier: MIT
// synth-studio-speech-ti99.js - own TI-99 (CD2501E) allophone data to LPC frame parameters (plan 0 contract 4f).
(function (root, factory) {
    const api = factory(root);
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    else root.SynthStudioSpeechTi99 = api;
})(typeof globalThis !== 'undefined' ? globalThis : self, function () {
    'use strict';

    const VERSION = 1;
    const FRAME_NATIVE = 200;
    const NATIVE_HZ = 8000;
    const PHONES = 'AA AE AH AO AW AY B CH D DH EH ER EY F G HH IH IY JH K L M N NG OW OY P R S SH T TH UH UW V W Y Z ZH UE OE XX RX'.split(' ');
    const CLASSES = ['voiced', 'unvoiced', 'mixed', 'stop'];
    const GLIDES = Object.freeze({ AY: 'IH', OY: 'IH', EY: 'IH', AW: 'UH', OW: 'UH' });
    const GLIDE_SPLIT = 0.6;
    const UNSTRESSED = 0.6;
    const LEVEL = 200;               // target RMS for amp 1, in 14-bit output units
    const F4 = [3300, 300];          // fixed fourth formant (Hz, bandwidth)
    const BURST_BW = 400;
    const P_REF = NATIVE_HZ / 110;   // reference pitch period for voiced energy
    const IR_LEN = 512;

    function validate(json) {
        const fail = (m) => { throw new Error('ti99-phones.json: ' + m); };
        if (!json || json.schema !== 1) fail('schema must be 1');
        const t = json.tilt;
        if (!t || !(t.hz >= 0 && t.hz < 1000) || !(t.bw > 0 && t.bw <= 4000)) fail('bad tilt');
        const ph = json.phones || {};
        const names = PHONES.concat(['SIL']);
        for (const n of names) if (!ph[n]) fail('missing ' + n);
        for (const n of Object.keys(ph)) {
            if (!names.includes(n)) fail('unknown entry ' + n);
            const e = ph[n];
            if (!CLASSES.includes(e.class)) fail(n + ': bad class');
            if (!Array.isArray(e.f) || e.f.length !== 3 || e.f.some((x) => !(x > 50 && x < 3950))) fail(n + ': bad f');
            if (!Array.isArray(e.bw) || e.bw.length !== 3 || e.bw.some((x) => !(x >= 30 && x <= 2000))) fail(n + ': bad bw');
            if (!(e.amp >= 0 && e.amp <= 1)) fail(n + ': bad amp');
            if (!(e.ms >= 10 && e.ms <= 400)) fail(n + ': bad ms');
            if (e.class === 'stop') {
                if (!(e.closureMs >= 0 && e.closureMs <= 200) || !(e.burstMs >= 5 && e.burstMs <= 200) || !(e.burstHz > 100 && e.burstHz < 3950)) fail(n + ': bad stop fields');
                if (Math.abs(e.closureMs + e.burstMs - e.ms) > 0.5) fail(n + ': ms must equal closureMs + burstMs');
            }
        }
        return json;
    }

    function polyMul(a, b) {
        const out = new Array(a.length + b.length - 1).fill(0);
        for (let i = 0; i < a.length; i++) for (let j = 0; j < b.length; j++) out[i + j] += a[i] * b[j];
        return out;
    }
    // Conjugate pole pair at hz with bandwidth bw; at hz 0 this is a double real pole (the tilt).
    function resonator(hz, bw) {
        const r = Math.exp(-Math.PI * bw / NATIVE_HZ);
        const th = 2 * Math.PI * hz / NATIVE_HZ;
        return [1, -2 * r * Math.cos(th), r * r];
    }
    // A(z) = 1 + sum a_i z^-i to reflection coefficients; k_m = a_m[m] matches the TMS lattice sign.
    function stepDown(poly) {
        let a = poly.slice(1);
        const k = new Array(a.length);
        for (let m = a.length; m >= 1; m--) {
            const km = a[m - 1];
            if (!(Math.abs(km) < 1)) throw new Error('ti99: unstable filter');
            k[m - 1] = km;
            const d = 1 - km * km;
            const b = new Array(m - 1);
            for (let i = 1; i <= m - 1; i++) b[i - 1] = (a[i - 1] - km * a[m - i - 1]) / d;
            a = b;
        }
        return k;
    }
    function stepUp(k) {
        let a = [];
        for (let m = 1; m <= k.length; m++) {
            const km = k[m - 1];
            const b = new Array(m);
            for (let i = 1; i < m; i++) b[i - 1] = a[i - 1] + km * a[m - i - 1];
            b[m - 1] = km;
            a = b;
        }
        return a;
    }
    function powerGain(a) {
        const y = new Float64Array(IR_LEN);
        let g = 0;
        for (let n = 0; n < IR_LEN; n++) {
            let v = n === 0 ? 1 : 0;
            for (let i = 1; i <= a.length && i <= n; i++) v -= a[i - 1] * y[n - i];
            y[n] = v;
            g += v * v;
        }
        return g;
    }
    function quantK(tables, k, count) {
        const q = new Array(10).fill(0);
        for (let i = 0; i < count; i++) {
            const n = 1 << tables.kbits[i];
            let best = 0, bd = Infinity;
            for (let j = 0; j < n; j++) {
                const d = Math.abs(tables.k[i * 32 + j] / 512 - (k[i] || 0));
                if (d < bd) { bd = d; best = j; }
            }
            q[i] = best;
        }
        return q;
    }
    function dequantK(tables, q, count) {
        return q.slice(0, count).map((j, i) => tables.k[i * 32 + j] / 512);
    }
    function energyIndex(tables, e) {
        if (!(e > 0)) return 0;
        let best = 1, bd = Infinity;
        for (let i = 1; i <= 14; i++) {
            const d = Math.abs(Math.log(tables.energy[i]) - Math.log(e));
            if (d < bd) { bd = d; best = i; }
        }
        return best;
    }
    function pitchIndex(tables, hz, clock) {
        const period = NATIVE_HZ * Math.pow(2, clock / 12) / Math.max(1, hz);
        let best = 1, bd = Infinity;
        for (let i = 1; i < 64; i++) {
            if (!(tables.pitch[i] > 0)) continue;
            const d = Math.abs(Math.log(tables.pitch[i]) - Math.log(period));
            if (d < bd) { bd = d; best = i; }
        }
        return best;
    }
    function target(json, tables, e, burst) {
        const voiced = !burst && (e.class === 'voiced' || e.class === 'mixed');
        let poly;
        if (voiced) {
            poly = [resonator(json.tilt.hz, json.tilt.bw), resonator(e.f[0], e.bw[0]), resonator(e.f[1], e.bw[1]),
                resonator(e.f[2], e.bw[2]), resonator(F4[0], F4[1])].reduce(polyMul, [1]);
        } else if (burst) {
            poly = polyMul(resonator(e.burstHz, BURST_BW), resonator(e.f[2], e.bw[2]));
        } else {
            poly = polyMul(resonator(e.f[1], e.bw[1]), resonator(e.f[2], e.bw[2]));
        }
        const count = voiced ? 10 : 4;
        const k = stepDown(poly);
        const full = k.concat(new Array(10 - k.length).fill(0));
        const kq = quantK(tables, full, count);
        const g = powerGain(stepUp(dequantK(tables, kq, count)));
        const amp = e.amp * LEVEL;
        const energy = voiced ? amp / (32 * Math.sqrt(g / P_REF)) : amp / (8 * Math.sqrt(g));
        return { voiced, k: full, kq, energy, eq: energyIndex(tables, energy) };
    }

    function prepare(json, tables) {
        validate(json);
        if (!tables || !tables.k || !tables.energy || !tables.pitch || !tables.kbits) throw new Error('ti99: tables missing');
        const t = { energy: Array.from(tables.energy), pitch: Array.from(tables.pitch), kbits: Array.from(tables.kbits), k: Array.from(tables.k) };
        const phones = {};
        for (const name of PHONES.concat(['SIL'])) {
            const e = json.phones[name];
            const main = target(json, t, e, e.class === 'stop');
            const silent = name === 'SIL' || e.amp === 0;
            phones[name] = { class: e.class, voiced: main.voiced, ms: e.ms, closureMs: e.closureMs || 0, burstMs: e.burstMs || 0,
                k: main.k, kq: main.kq, energy: silent ? 0 : main.energy, eq: silent ? 0 : main.eq };
        }
        return { version: VERSION, tables: t, phones };
    }

    // Native ms at clock 0 and speed 1; the score scales them.
    function phoneSegments(model, phone) {
        const p = model.phones[phone];
        if (!p) throw new Error('ti99: unknown phone ' + phone);
        if (p.class === 'stop') {
            return [{ phone: 'SIL', ms: p.closureMs, voiced: false, kind: 'closure' },
                { phone, ms: p.burstMs, voiced: false, kind: 'phone' }];
        }
        return [{ phone, ms: p.ms, voiced: p.voiced, kind: 'phone' }];
    }
    function syllableSegments(model, syl) {
        const strip = (x) => String(x).replace(/[0-2]$/, '');
        const raw = Array.isArray(syl.nucleus) ? syl.nucleus[0] : syl.nucleus;
        const digit = /([0-2])$/.exec(String(raw));
        const stress = syl.stress != null ? syl.stress : digit ? Number(digit[1]) : 1;
        const nucleus = strip(raw);
        const vowel = model.phones[nucleus];
        if (!vowel) throw new Error('ti99: unknown vowel ' + nucleus);
        const vms = vowel.ms * (stress === 0 ? UNSTRESSED : 1);
        const glide = GLIDES[nucleus];
        const cons = (list) => (list || []).map(strip).flatMap((p) => phoneSegments(model, p));
        return {
            onset: cons(syl.onset),
            nucleus: [{ phone: nucleus, ms: glide ? vms * GLIDE_SPLIT : vms, voiced: true, kind: 'phone' }],
            offglide: glide ? [{ phone: glide, ms: vms * (1 - GLIDE_SPLIT), voiced: true, kind: 'phone' }] : [],
            coda: cons(syl.coda),
        };
    }

    function frames(model, segments, opts) {
        const clock = (opts && opts.clock) || 0;
        const periodMs = 25 * Math.pow(2, -clock / 12);
        const out = [];
        let prev = null;
        for (const s of segments) {
            const t = model.phones[s.phone];
            if (!t) throw new Error('ti99: unknown phone ' + s.phone);
            const n = s.ms > 0 ? Math.max(1, Math.round(s.ms / periodMs)) : 0;
            if (!n) continue;
            const voiced = t.voiced && s.voiced !== false;
            const silent = t.eq === 0;
            const p = voiced && !silent ? pitchIndex(model.tables, s.hz || 100, clock) : 0;
            const frame = (kq, eq) => {
                if (eq === 0) return [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
                return [eq, 0, p].concat(voiced ? kq : kq.slice(0, 4).concat([0, 0, 0, 0, 0, 0]));
            };
            for (let i = 0; i < n; i++) {
                if (i === 0 && n >= 2 && prev && prev.eq !== 0 && !silent) {
                    const k = t.k.map((x, j) => (x + prev.k[j]) / 2);
                    const kq = quantK(model.tables, k, voiced ? 10 : 4);
                    out.push(frame(kq, energyIndex(model.tables, Math.sqrt(t.energy * prev.energy))));
                } else {
                    out.push(frame(t.kq, t.eq));
                }
            }
            prev = t;
        }
        return out;
    }

    return Object.freeze({ VERSION, FRAME_NATIVE, PHONES, GLIDES, LEVEL, validate, prepare, frames, phoneSegments, syllableSegments });
});
