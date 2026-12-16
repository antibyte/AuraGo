// SPDX-License-Identifier: MIT
// synth-studio-speech-ti99.js - own TI-99 (CD2501E) allophone data to LPC frame parameters.
//
// A phone is a set of formants (or noise bands) with a level in dB. Neighbouring phones pull the formants of a vowel
// towards a consonant locus (Klatt 1980; Sussman 1991), the filter is quantised to the chip's k tables and the energy
// index comes from the measured spectra of the engine (json.pulse, json.res), not from a fixed gain.
// Sources of numbers: Peterson/Barney 1952, Hillenbrand 1995, Klatt 1976 and 1980, Peterson/Lehiste 1960, Stevens/Blumstein 1978,
// Lisker/Abramson 1964, Sussman 1991, Fletcher 1953 and own measurements of the engine. No TI data, no GPL data.
(function (root, factory) {
    const api = factory(root);
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    else root.SynthStudioSpeechTi99 = api;
})(typeof globalThis !== 'undefined' ? globalThis : self, function () {
    'use strict';

    const VERSION = 2;
    const FRAME_NATIVE = 200;
    const NATIVE_HZ = 8000;
    const FRAME_MS = 25;
    const PHONES = 'AA AE AH AO AW AY B CH D DH EH ER EY F G HH IH IY JH K L M N NG OW OY P R S SH T TH UH UW V W Y Z ZH UE OE XX RX'.split(' ');
    const GLIDES = Object.freeze({ AY: 'IH', OY: 'IH', EY: 'IH', AW: 'UH', OW: 'UH' });
    const GLIDE_SPLIT = 0.6;
    const LEVEL = 300;               // target rms of a 0 dB phone for energy value 1, in 14-bit output units
    const SILENT = Object.freeze([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    // json.tune: p5bw Hz bandwidth of the pole that carries the spectral tilt of a voiced frame; trScale factor on all transition times;
    // trSon ms default transition time into a vowel or sonorant; uBurstDb dB added to an unaspirated burst; burstVoicedScale linear factor
    // on the energy of a burst that a voiced frame follows; durVowel factor on vowel length; reduceMix share (0..1) of the way to the schwa;
    // reduceLo, reduceHi ms (a vowel at reduceLo or shorter is fully reduced, at reduceHi or longer not at all);
    // pitchLevelLimitDb dB limit of the level correction for the sung pitch.
    const TUNE = ['p5bw', 'trScale', 'trSon', 'uBurstDb', 'burstVoicedScale', 'durVowel', 'reduceMix', 'reduceLo', 'reduceHi', 'pitchLevelLimitDb'];
    const CODA = { vlStop: 'P T K CH', vdStop: 'B D G JH', vlFric: 'F TH S SH HH XX', vdFric: 'V DH Z ZH' };

    // ------------------------------------------------------------------ validation
    function validate(json) {
        const fail = (m) => { throw new Error('ti99-phones.json: ' + m); };
        if (!json || json.schema !== 2) fail('schema must be 2');
        const num = (x) => Number.isFinite(x);
        const list = (x, n, ok) => Array.isArray(x) && x.length === n && x.every(ok);
        const pairs = (x) => Array.isArray(x) && x.length > 0 && x.every((p) => list(p, 2, (v) => v > 0 && v < 4000));
        for (const k of TUNE) if (!num((json.tune || {})[k])) fail('tune.' + k);
        for (const k of ['vlStop', 'vdStop', 'vlFric', 'vdFric', 'son']) if (!(json.coda && json.coda[k] > 0)) fail('coda.' + k);
        for (const k of ['pulse', 'res']) {
            const x = json[k];
            if (!x || !Array.isArray(x.hz) || !Array.isArray(x.db) || x.hz.length !== x.db.length || x.hz.length < 2) fail('bad ' + k);
        }
        if (!list(json.f4, 2, (x) => x > 0) || !list(json.schwa, 3, (x) => x > 0)) fail('bad f4 or schwa');
        if (!json.bar || !num(json.bar.f) || !num(json.bar.bw) || !num(json.bar.db)) fail('bad bar');
        if (!json.asp || !list(json.asp.bw, 2, (x) => x > 0) || !num(json.asp.db)) fail('bad asp');
        for (const [n, L] of Object.entries(json.loci || {})) {
            if (!L || !Array.isArray(L.f) || L.f.length !== 3 || !L.f.every((p) => Array.isArray(p) && num(p[1])) || !list(L.ms, 3, num)) fail('bad locus ' + n);
            if (!L.f.slice(0, 2).every((p) => num(p[0])) || !(num(L.f[2][0]) || (num(L.f3Offset) && list(L.f3Range, 2, num)))) fail('bad locus ' + n);
        }
        const ph = json.phones || {};
        for (const n of PHONES.concat(['SIL', 'L.d', 'R.d'])) if (!ph[n]) fail('missing ' + n);
        for (const [n, e] of Object.entries(ph)) {
            if (!['vowel', 'son', 'nasal', 'fric', 'hh', 'stop', 'affr', 'sil'].includes(e.class)) fail(n + ': bad class');
            if (e.class === 'sil') continue;
            if (!(e.ms >= 10 && e.ms <= 400)) fail(n + ': bad ms');
            const formants = e.class === 'vowel' || e.class === 'son' || e.class === 'nasal';
            for (const k of ['f', 'bw', 'to']) if (e[k] ? !list(e[k], 3, (x) => x > 30 && x < 3950) : k !== 'to' && formants) fail(n + ': bad ' + k);
            if (formants && !num(e.db)) fail(n + ': bad db');
            if (e.class === 'vowel' && !(e.ms0 >= 10)) fail(n + ': bad ms0');
            if (e.class === 'nasal' && !(e.p5bw > 0)) fail(n + ': bad p5bw');
            if ((e.class === 'fric' || e.class === 'hh') && !num(e.ndb)) fail(n + ': bad ndb');
            if (e.class === 'fric' && !pairs(e.n)) fail(n + ': bad n');
            if (e.nHigh && !pairs(e.nHigh)) fail(n + ': bad nHigh');
            if (e.class === 'stop' || e.class === 'affr') {
                if (!num(e.db) || !(e.closureMs >= 0) || !(e.burstMs > 0) || typeof e.voiced !== 'boolean') fail(n + ': bad stop fields');
                if (!pairs(e.n) && e.nrule !== 'vel') fail(n + ': bad n');
            }
            if (e.loc && !(json.loci || {})[e.loc]) fail(n + ': unknown locus ' + e.loc);
        }
        return json;
    }

    // ------------------------------------------------------------------ filter maths
    const db20 = (x) => 20 * Math.log10(Math.max(x, 1e-12));
    const lin20 = (d) => Math.pow(10, d / 20);
    function polyMul(a, b) {
        const out = new Array(a.length + b.length - 1).fill(0);
        for (let i = 0; i < a.length; i++) for (let j = 0; j < b.length; j++) out[i + j] += a[i] * b[j];
        return out;
    }
    // Conjugate pole pair at hz with bandwidth bw; at hz 0 this is a double real pole (the spectral tilt).
    function resonator(hz, bw) {
        const r = Math.exp(-Math.PI * bw / NATIVE_HZ), th = 2 * Math.PI * hz / NATIVE_HZ;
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
            const d = 1 - km * km, b = new Array(m - 1);
            for (let i = 1; i <= m - 1; i++) b[i - 1] = (a[i - 1] - km * a[m - i - 1]) / d;
            a = b;
        }
        return k;
    }
    function stepUp(k) {
        let a = [];
        for (let m = 1; m <= k.length; m++) {
            const b = new Array(m);
            for (let i = 1; i < m; i++) b[i - 1] = a[i - 1] + k[m - 1] * a[m - i - 1];
            b[m - 1] = k[m - 1];
            a = b;
        }
        return a;
    }
    const nearest = (n, value, target) => { let best = 0, bd = Infinity; for (let j = 0; j < n; j++) { const d = Math.abs(value(j) - target); if (d < bd) { bd = d; best = j; } } return best; };
    function quantK(tables, k, count) {
        const q = new Array(10).fill(0);
        for (let i = 0; i < count; i++) q[i] = nearest(1 << tables.kbits[i], (j) => tables.k[i * 32 + j] / 512, k[i] || 0);
        return q;
    }
    const dequantK = (tables, q, count) => q.slice(0, count).map((j, i) => tables.k[i * 32 + j] / 512);
    function energyIndex(tables, e) {
        return e > 0 ? 1 + nearest(14, (j) => Math.log(tables.energy[j + 1]), Math.log(e)) : 0;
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

    // ------------------------------------------------------------------ energy from the measured spectra
    function interp(xs, ys, x) {
        const last = xs.length - 1;
        if (x <= xs[0]) return ys[0];
        if (x >= xs[last]) return ys[last];
        let lo = 0, hi = last;
        while (hi - lo > 1) { const mid = (lo + hi) >> 1; if (xs[mid] <= x) lo = mid; else hi = mid; }
        return ys[lo] + (ys[hi] - ys[lo]) * (x - xs[lo]) / (xs[hi] - xs[lo]);
    }
    // |1/A(e^jw)| at f Hz (native 8 kHz domain)
    function magA(a, f) {
        const w = 2 * Math.PI * f / NATIVE_HZ;
        let re = 1, im = 0;
        for (let i = 0; i < a.length; i++) { re += a[i] * Math.cos(w * (i + 1)); im -= a[i] * Math.sin(w * (i + 1)); }
        return 1 / Math.hypot(re, im);
    }
    // Rms of the chip output (14-bit units) for energy value 1 and a voiced frame at f0: the 986-count chirp has the
    // measured spectrum json.pulse; (1/8)(1/P) sqrt(2 sum_h (|C(h f)| |Hq(h f)|)^2), P = 8000/f. Within 0.5 dB of the engine at 100 Hz.
    function pulseRms(model, a, f0) {
        const pz = model.json.pulse;
        let s = 0;
        for (let h = 1; h * f0 < 4000; h++) {
            const c = 986 * lin20(interp(pz.hz, pz.db, h * f0)) * magA(a, h * f0);
            s += c * c;
        }
        return Math.sqrt(2 * s) / (8 * NATIVE_HZ / f0);
    }
    // The same for an unvoiced frame: 8 sqrt(mean |Hq|^2 R), R = measured power response of the output resampler.
    function noiseRms(model, a) {
        let s = 0;
        for (let j = 0; j < 64; j++) { const m = magA(a, (j + 0.5) * 4000 / 64); s += m * m * model.resLin[j]; }
        return 8 * Math.sqrt(s / 64) * model.noiseTrim;
    }

    function prepare(json, tables) {
        validate(json);
        if (!tables || !tables.k || !tables.energy || !tables.pitch || !tables.kbits) throw new Error('ti99: tables missing');
        const t = { energy: Array.from(tables.energy), pitch: Array.from(tables.pitch), kbits: Array.from(tables.kbits), k: Array.from(tables.k) };
        const model = { version: VERSION, tables: t, tune: json.tune, json, phones: json.phones, resLin: new Float64Array(64),
            noiseTrim: lin20(json.res.trimDb || 0), zeroIdx: [], cache: { spec: new Map(), memo: new Map() } };
        for (let j = 0; j < 64; j++) model.resLin[j] = Math.pow(10, interp(json.res.hz, json.res.db, (j + 0.5) * 4000 / 64) / 10);
        // the k index nearest to zero: the chip zeroes k5..k10 in front of a noise frame
        for (let i = 0; i < 10; i++) model.zeroIdx.push(nearest(1 << t.kbits[i], (j) => Math.abs(t.k[i * 32 + j]), 0));
        return model;
    }

    // ------------------------------------------------------------------ segments (native ms; the score scales them)
    const strip = (x) => String(x).replace(/[0-2]$/, '');
    const grid = (ms, min) => Math.max(min, Math.round(ms / FRAME_MS) * FRAME_MS);
    const isStop = (N) => N.class === 'stop' || N.class === 'affr';
    // ctx (optional): { pos: 'onset' | 'coda', prev: phone before in the cluster }
    function phoneSegments(model, phone, ctx) {
        const N = model.phones[phone];
        if (!N || N.class === 'sil') throw new Error('ti99: unknown phone ' + phone);
        const c = ctx || {};
        if (isStop(N)) {
            // closure with the place of the stop; unaspirated burst in a coda and after S (Lisker/Abramson 1964)
            const unasp = c.pos === 'coda' || (c.prev === 'S' && (phone === 'P' || phone === 'T' || phone === 'K'));
            return [{ phone: phone + '.c', ms: grid(N.closureMs, FRAME_MS), voiced: false, kind: 'closure' },
                { phone: N.class === 'stop' && unasp ? phone + '.u' : phone, ms: grid(N.burstMs, FRAME_MS), voiced: false, kind: 'phone' }];
        }
        const key = c.pos === 'coda' && (phone === 'L' || phone === 'R') ? phone + '.d' : phone;   // dark L and R
        return [{ phone: key, ms: grid(N.ms, FRAME_MS), voiced: N.class === 'vowel' || N.class === 'son' || N.class === 'nasal', kind: 'phone' }];
    }
    // Vowels are shorter before voiceless and longer before voiced consonants (Klatt 1976, Peterson/Lehiste 1960).
    function codaFactor(model, ph) {
        for (const k of Object.keys(CODA)) if (CODA[k].split(' ').includes(ph)) return model.json.coda[k];
        return model.json.coda.son;
    }
    function syllableSegments(model, syl) {
        const raw = Array.isArray(syl.nucleus) ? syl.nucleus[0] : syl.nucleus;
        const digit = /([0-2])$/.exec(String(raw));
        const stress = syl.stress != null ? syl.stress : digit ? Number(digit[1]) : 1;
        const nucleus = strip(raw), V = model.phones[nucleus];
        if (!V || V.class !== 'vowel') throw new Error('ti99: unknown vowel ' + nucleus);
        const glide = GLIDES[nucleus];
        const onset = (syl.onset || []).map(strip), coda = (syl.coda || []).map(strip);
        let vms = (stress === 0 ? V.ms0 : V.ms) * model.tune.durVowel;
        if (coda.length) vms *= codaFactor(model, coda[0]);
        const total = grid(vms, 2 * FRAME_MS);
        let nucMs = total, offMs = 0;
        if (glide) { nucMs = grid(total * GLIDE_SPLIT, FRAME_MS); offMs = Math.max(FRAME_MS, total - nucMs); }
        const cons = (list, pos) => list.flatMap((p, i) => phoneSegments(model, p, { pos, prev: i > 0 ? list[i - 1] : null }));
        return {
            onset: cons(onset, 'onset'),
            nucleus: [{ phone: stress === 0 && !glide ? nucleus + '.r' : nucleus, ms: nucMs, voiced: true, kind: 'phone' }],   // unstressed: reduced vowel
            offglide: glide ? [{ phone: nucleus + '.g', ms: offMs, voiced: true, kind: 'phone' }] : [],
            coda: cons(coda, 'coda'),
        };
    }

    // ------------------------------------------------------------------ specs: one per phone key (X, X.c, X.u, X.g, X.d, X.r)
    function specOf(model, key) {
        let sp = model.cache.spec.get(key);
        if (sp) return sp;
        const m = /^([A-Z]+)(?:\.([a-z]))?$/.exec(key);
        const N = m && model.phones[m[2] === 'd' ? key : m[1]];
        if (!N) throw new Error('ti99: unknown phone ' + key);
        const suf = m[2] || '';
        sp = { base: m[1], suf, kind: N.class, loc: N.loc || null, f: N.f, bw: N.bw, db: N.db, tr: N.tr, to: N.to || null };
        if (N.class === 'fric' || N.class === 'hh') { sp.db = N.ndb; sp.n = N.n; sp.nHigh = N.nHigh; }
        if (N.class === 'nasal') sp.p5bw = N.p5bw;
        if (isStop(N)) {
            sp.kind = suf === 'c' ? 'closure' : 'burst';
            sp.voicedStop = N.voiced; sp.affr = N.class === 'affr'; sp.n = N.n; sp.nrule = N.nrule; sp.adv = N.adv || 0;
            sp.vot = suf === 'u' ? 0 : N.vot || 0;
            if (suf === 'u') sp.db += model.tune.uBurstDb;   // dB
        }
        if (suf === 'r') {   // reduced vowel: formants move towards the schwa, the more the shorter the vowel (applied in targetAt)
            sp.reduce = true;
            if (sp.base === 'AH') sp.f = model.json.schwa;
        }
        model.cache.spec.set(key, sp);
        return sp;
    }

    // ------------------------------------------------------------------ formant tracks
    const isSon = (sp) => sp.kind === 'vowel' || sp.kind === 'son';
    // Formants of frame i of item it, before the neighbours' influence.
    function targetAt(model, it, i) {
        const sp = it.sp, tu = model.tune;
        let t = sp.f;
        if (sp.to) {   // diphthongs: steady for 40 %, then the glide; the offglide segment moves from the start
            let u;
            if (sp.suf === 'g') u = (i + 1) / it.n;
            else if (it.next && it.next.sp.base === sp.base && it.next.sp.suf === 'g') u = 0;
            else u = it.n < 2 ? 0 : Math.max(0, Math.min(1, (i / (it.n - 1) - 0.4) / 0.6));
            t = t.map((x, j) => x + (sp.to[j] - x) * u);
        }
        if (sp.reduce) {
            const fade = Math.max(0, Math.min(1, (tu.reduceHi - it.n * FRAME_MS) / Math.max(1, tu.reduceHi - tu.reduceLo)));
            t = t.map((x, j) => x + tu.reduceMix * fade * (model.json.schwa[j] - x));
        }
        return t;
    }
    // Boundary formants towards the neighbour on one side with the transition times (ms) and the burst advance (ms).
    function boundary(model, it, T, side) {
        const nb = side < 0 ? it.prev : it.next;
        if (!nb) return null;
        const sp = nb.sp, tu = model.tune;
        if (isSon(sp)) {
            if (sp.base === it.sp.base) return null;
            const E = targetAt(model, nb, side < 0 ? nb.n - 1 : 0), tr = (sp.tr || tu.trSon) * tu.trScale;   // ms
            return { Fb: T.map((x, j) => (x + E[j]) / 2), tr: [tr, tr, tr], adv: 0 };
        }
        if (!sp.loc || !['closure', 'burst', 'fric', 'nasal'].includes(sp.kind)) return null;
        return locusBoundary(model, sp.loc, T, sp.kind === 'nasal' || sp.kind === 'fric', side < 0 && sp.kind === 'burst' ? sp.adv : 0);
    }
    // Locus equation F = L + m (T - L) per formant (Sussman 1991); F3 follows F2 where the locus has an offset (velars).
    function locusBoundary(model, loc, T, softF1, adv) {
        const L = model.json.loci[loc], Fb = [0, 0, 0];
        for (let j = 0; j < 2; j++) Fb[j] = L.f[j][0] + (j === 0 && softF1 ? 0.6 : L.f[j][1]) * (T[j] - L.f[j][0]);
        const l3 = L.f3Offset != null ? Math.max(L.f3Range[0], Math.min(L.f3Range[1], Fb[1] + L.f3Offset)) : L.f[2][0];
        Fb[2] = l3 + L.f[2][1] * (T[2] - l3);
        return { Fb, tr: L.ms.map((x) => x * model.tune.trScale), adv: adv || 0 };
    }
    // A frame is a point in time (the chip moves on towards the next frame); held = the next frame is not interpolated.
    function formantsAt(model, it, i, held) {
        const T = targetAt(model, it, i), segMs = it.n * FRAME_MS, tc = FRAME_MS * i + (held ? FRAME_MS / 2 : 0);
        const Lb = boundary(model, it, T, -1), Rb = boundary(model, it, T, 1), out = T.slice();
        for (let j = 0; j < 3; j++) {
            let wl = 0, wr = 0;
            if (Lb) wl = Math.max(0, 1 - (Lb.adv + tc) / Math.max(1, Math.min(Lb.tr[j], 0.6 * segMs)));
            if (Rb) wr = Math.max(0, 1 - (segMs - tc - FRAME_MS / 2) / Math.max(1, Math.min(Rb.tr[j], 0.6 * segMs)));
            if (wl + wr > 1) { const s = wl + wr; wl /= s; wr /= s; }
            if (wl) out[j] += wl * (Lb.Fb[j] - T[j]);
            if (wr) out[j] += wr * (Rb.Fb[j] - T[j]);
        }
        return out;
    }

    // ------------------------------------------------------------------ filters and energy
    // d: { src 'V' | 'U', poles [[hz, bw]] | pairs [[hz, bw]], p5 [hz, bw], noF4 }. Memoised by the shape rounded to 5 Hz.
    function compileFilter(model, d, zeroTail) {
        const f = (x) => Math.round(x / 5) * 5, list = d.src === 'V' ? d.poles : d.pairs;
        const key = d.src + (d.src === 'V' && zeroTail ? 'z' : '') + (d.noF4 ? 'n' : '') + (d.src === 'V' ? '|' + d.p5.join(':') : '') + '|' + list.map((p) => f(p[0]) + ':' + f(p[1])).join(',');
        let m = model.cache.memo.get(key);
        if (m) return m;
        const t = model.tables, count = d.src === 'V' ? 10 : 4;
        const rs = (d.src === 'V' ? [resonator(d.p5[0], d.p5[1])] : []).concat(list.map((p) => resonator(p[0], p[1])));
        if (d.src === 'V' && !d.noF4) rs.push(resonator(model.json.f4[0], model.json.f4[1]));
        const k = stepDown(rs.reduce(polyMul, [1]));
        const idx = quantK(t, k.concat(new Array(10 - k.length).fill(0)), zeroTail ? 4 : count);
        if (d.src === 'V' && zeroTail) for (let i = 4; i < 10; i++) idx[i] = model.zeroIdx[i];
        if (d.src === 'U') for (let i = 4; i < 10; i++) idx[i] = 0;
        const kv = dequantK(t, idx, count).map((v, i) => (zeroTail && i >= 4 ? 0 : v));
        m = { kq: idx, aq: stepUp(kv), rms: new Map() };
        model.cache.memo.set(key, m);
        return m;
    }
    // Rms at energy value 1. A voiced frame is measured at the pitch it is sung at (clock-corrected), relative to 100 Hz and
    // limited to +-pitchLevelLimitDb dB, so that sung vowels keep their level over the pitch and do not clip.
    function rmsOf(model, m, src, hz, clock) {
        if (src === 'U') {
            if (!m.rms.has('u')) m.rms.set('u', noiseRms(model, m.aq));
            return m.rms.get('u');
        }
        if (!m.rms.has(100)) m.rms.set(100, pulseRms(model, m.aq, 100));
        const base = m.rms.get(100), fk = Math.round(Math.max(10, hz * Math.pow(2, -clock / 12)));
        if (!m.rms.has(fk)) m.rms.set(fk, pulseRms(model, m.aq, fk));
        const lim = model.tune.pitchLevelLimitDb;
        return base * lin20(Math.max(-lim, Math.min(lim, db20(m.rms.get(fk) / base))));
    }

    // ------------------------------------------------------------------ frames
    function frames(model, segments, opts) {
        const tune = model.tune, tables = model.tables, clock = (opts && opts.clock) || 0, json = model.json;
        const periodMs = FRAME_MS * Math.pow(2, -clock / 12), items = [];
        for (const s of segments) {
            const n = s.ms > 0 ? Math.max(1, Math.round(s.ms / periodMs)) : 0;
            if (n) items.push({ n, hz: s.hz || 100, sp: specOf(model, s.phone), prev: items[items.length - 1] || null, next: null });
        }
        items.forEach((it) => { if (it.prev) it.prev.next = it; });
        const p5 = [0, tune.p5bw];   // [Hz, bandwidth in Hz]

        // pass 1: the source (V voiced, U noise, S silent) and the role of every frame
        const fr = [];
        for (const it of items) {
            const sp = it.sp, n = it.n, first = fr.length;
            const push = (src, role) => fr.push({ it, i: fr.length - first, src, role });
            const lastV = () => fr.length > 0 && fr[fr.length - 1].src === 'V';
            if (sp.kind === 'sil') for (let i = 0; i < n; i++) push('S', 'sil');
            else if (sp.kind === 'closure') {   // a voiced stop after a vowel keeps a voice bar
                const bar = sp.voicedStop && lastV();
                for (let i = 0; i < n; i++) push(bar ? 'V' : 'S', bar ? 'bar' : 'sil');
            } else if (sp.kind === 'burst') {
                for (let i = 0; i < n; i++) {
                    if (i === 0 || sp.affr) push('U', 'burst');
                    else if (sp.vot > 0) push('U', 'aspx');
                    else if (sp.voicedStop) push('V', 'onsetV');
                    else push('U', 'burst');
                }
            } else if (isSon(sp)) {   // aspiration: noise in the formants of the vowel after a voiceless stop
                const pb = it.prev && it.prev.sp.kind === 'burst' ? it.prev.sp : null;
                const asp = pb && pb.vot > 0 ? Math.min(pb.vot, Math.floor(n / 3)) : 0;
                for (let i = 0; i < n; i++) push(i < asp ? 'U' : 'V', i < asp ? 'asp' : 'vow');
            } else for (let i = 0; i < n; i++) push(sp.kind === 'nasal' ? 'V' : 'U', sp.kind);
        }

        // pass 2: parameters, quantisation, energy
        const out = [], aspPairs = (F) => [[F[1], json.asp.bw[0]], [F[2], json.asp.bw[1]]];
        for (let k = 0; k < fr.length; k++) {
            const d = fr[k], it = d.it, sp = it.sp;
            if (d.src === 'S') { out.push(SILENT.slice()); continue; }
            const nxt = fr[k + 1] || null, prv = fr[k - 1] || null;
            const held = !!nxt && nxt.src !== d.src && !(d.src === 'V' && nxt.src === 'S');
            const zeroTail = d.src === 'V' && !!nxt && nxt.src === 'U';
            const nextSon = it.next && isSon(it.next.sp) ? it.next : null;
            const nextF = () => (nextSon ? formantsAt(model, nextSon, 0, false) : json.schwa);
            const voiced = (F, bw) => ({ src: 'V', poles: [[F[0], bw[0]], [F[1], bw[1]], [F[2], bw[2]]], p5 });
            let prm, db = sp.db;
            switch (d.role) {
                case 'vow': {
                    const bw = sp.bw.slice();   // a nasal next to the vowel widens F1 (Klatt 1980)
                    if ((d.i === 0 && it.prev && it.prev.sp.kind === 'nasal') || (d.i === it.n - 1 && it.next && it.next.sp.kind === 'nasal')) bw[0] *= 2;
                    prm = voiced(formantsAt(model, it, d.i, held), bw);
                    break;
                }
                case 'asp': prm = { src: 'U', pairs: aspPairs(formantsAt(model, it, d.i, held)) }; db = json.asp.db; break;
                case 'aspx': prm = { src: 'U', pairs: aspPairs(nextF()) }; db = json.asp.db; break;
                case 'hh': prm = { src: 'U', pairs: aspPairs(nextF()) }; break;
                case 'onsetV':   // voiced stop: the burst continues as a voiced frame in the formants of the next vowel
                    prm = voiced(nextF(), nextSon ? nextSon.sp.bw : [80, 100, 150]);
                    db = nextSon ? nextSon.sp.db : 0;
                    break;
                case 'burst': {
                    let pairs = sp.n;
                    if (sp.nrule === 'vel') {   // velar burst: peak at F2 onset of the next vowel (Stevens/Blumstein 1978)
                        const F2on = locusBoundary(model, 'vel', nextSon ? targetAt(model, nextSon, 0) : [500, 1800, 2500], false, 0).Fb[1];
                        pairs = [[F2on, 250], [Math.min(3600, F2on + 1500), 900]];
                    }
                    prm = { src: 'U', pairs };
                    if (nxt && nxt.src === 'V') db += db20(tune.burstVoicedScale);   // 10 ms of energy in a 25 ms frame
                    break;
                }
                case 'fric': {
                    const pe = it.prev && isSon(it.prev.sp) ? targetAt(model, it.prev, it.prev.n - 1) : [0, 1500, 0];
                    prm = { src: 'U', pairs: sp.nHigh && pe[1] >= 1700 ? sp.nHigh : sp.n };
                    break;
                }
                case 'nasal': prm = Object.assign(voiced(sp.f, sp.bw), { p5: [0, sp.p5bw] }); break;
                case 'bar': prm = { src: 'V', poles: [[json.bar.f, json.bar.bw]], p5, noF4: true }; db = json.bar.db; break;
                default: throw new Error('ti99: bad role ' + d.role);
            }
            const m = compileFilter(model, prm, zeroTail);
            const eq = energyIndex(tables, LEVEL * lin20(db) / rmsOf(model, m, d.src, it.hz, clock));
            const p = d.src === 'V' ? pitchIndex(tables, it.hz, clock) : 0;
            out.push([eq, 0, p].concat(d.src === 'V' ? m.kq : m.kq.slice(0, 4).concat([0, 0, 0, 0, 0, 0])));
        }
        return out;
    }

    // Rms (14-bit output units) that the energy formulas predict for a finished frame; used by the checks.
    function predictRms(model, frame, hz, clock) {
        if (!frame[0]) return 0;
        const voiced = frame[2] > 0, aq = stepUp(dequantK(model.tables, frame.slice(3, 13), voiced ? 10 : 4));
        return model.tables.energy[frame[0]] * rmsOf(model, { aq, rms: new Map() }, voiced ? 'V' : 'U', hz || 100, clock || 0);
    }

    return Object.freeze({ VERSION, FRAME_NATIVE, PHONES, GLIDES, LEVEL, validate, prepare, frames, phoneSegments, syllableSegments, predictRms });
});
