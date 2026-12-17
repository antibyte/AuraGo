// SPDX-License-Identifier: MIT
// synth-studio-speech-chips.js - chip tables, measured data and phone-to-allophone mapping (plan 0 contract 4e).
// AL2 variant rules are encoded as data from the SP0256-AL2 datasheet (Table 5); SC-01 names follow MAME votrax.cpp.
(function (root, factory) {
    const api = factory(root);
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    else root.SynthStudioSpeechChips = api;
})(typeof globalThis !== 'undefined' ? globalThis : self, function (root) {
    'use strict';

    const VERSION = 1;
    const CHIPS = Object.freeze({
        ti99: Object.freeze({ id: 1, range: Object.freeze([40, 800]), speakHz: 100, rom: null }),
        sc01: Object.freeze({ id: 2, range: Object.freeze([50, 800]), speakHz: 100, rom: 'roms/sc01a.bin' }),
        al2: Object.freeze({ id: 3, range: Object.freeze([40, 1000]), speakHz: 110, rom: 'roms/sp0256a-al2.bin' }),
    });
    const IDS = Object.freeze(['ti99', 'sc01', 'al2']);
    const AL2_CODES = Object.freeze('PA1 PA2 PA3 PA4 PA5 OY AY EH KK3 PP JH NN1 IH TT2 RR1 AX MM TT1 DH1 IY EY DD1 UW1 AO AA YY2 AE HH1 BB1 TH UH UW2 AW DD2 GG3 VV GG1 SH ZH RR2 FF KK2 KK1 ZZ NG LL WW XR WH YY1 CH ER1 ER2 OW DH2 SS NN2 HH2 OR AR YR GG2 EL BB2'.split(' '));
    const SC01_CODES = Object.freeze('EH3 EH2 EH1 PA0 DT A1 A2 ZH AH2 I3 I2 I1 M N B V CH SH Z AW1 NG AH1 OO1 OO L K J H G F D S A AY Y1 UH3 AH P O I U Y T R E W AE AE1 AW2 UH2 UH1 UH O2 O1 IU U1 THV TH ER EH E1 AW PA1 STOP'.split(' '));

    // BEGIN MEASURED (written from tools/speech-wasm/measurements.json by `node tools/speech-wasm/measure.mjs --write`; --check and p3Score check equality)
    const MEASURED = {
        engineVersion: 1,
        leadSamples: {"ti99":2198,"sc01":1785,"al2":-48},
        lagSamples: {"sc01":1885},
        gain: {
            f0: [38.8909, 41.2034, 43.6535, 46.2493, 48.9994, 51.9131, 55, 58.2705, 61.7354, 65.4064, 69.2957, 73.4162, 77.7817, 82.4069, 87.3071, 92.4986, 97.9989, 103.8262, 110, 116.5409,
                123.4708, 130.8128, 138.5913, 146.8324, 155.5635, 164.8138, 174.6141, 184.9972, 195.9977, 207.6523, 220, 233.0819, 246.9417, 261.6256, 277.1826, 293.6648, 311.127, 329.6276,
                349.2282, 369.9944, 391.9954, 415.3047, 440, 466.1638, 493.8833, 523.2511, 554.3653, 587.3295, 622.254, 659.2551, 698.4565, 739.9888, 783.9909, 830.6094, 880, 932.3275,
                987.7666, 1046.5023],
            ti99: [-0.53, -0.53, -0.59, -0.26, -0.11, -0.19, -0.27, -0.56, -0.43, -0.82, -0.82, -0.11, -0.26, -0.45, -0.18, -0.24, -0.3, -0.37, 0, -0.12, -0.39, -0.06, -0.06, 0.07, -0.73,
                -0.35, -0.01, -0.3, -0.18, -0.34, -0.04, -0.23, -0.19, 0.28, -0.07, -0.18, 0.16, -0.36, 0.26, 0.46, 0.09, -0.89, -1.25, -1.37, -1.25, 0.08, 0.55, 0.01, -0.34, 0.51, 0.51,
                0.44, -0.78, -0.26, 0.14, -1.35, -1.21, -1.86],
            sc01: [4.49, 4.24, 4, 3.72, 3.45, 3.26, 3.06, 2.81, 2.37, 2.37, 2.01, 1.77, 1.52, 1.15, 1.41, 0.76, 0.18, 0.71, 0, -0.37, 0.16, -0.08, -1.51, -0.93, -0.94, -1.55, -2.05, -1.9,
                -0.92, -0.88, -2.2, -3.09, -2.77, -2.45, -3.6, -3.27, -4.07, -5.25, -6, -5.02, -2.98, -2.41, -2.46, -3.42, -4.5, -5.19, -6.71, -7.1, -7.46, -8.48, -9.26, -6.67, -4.4, -1.84,
                -0.81, -1.23, 0.27, 1.79],
            al2: [4.28, 4.37, 3.81, 3.77, 3.4, 3.22, 2.85, 2.7, 2.98, 2.26, 1.97, 1.75, 1.47, 1.24, 0.98, 0.8, 0.5, 0.29, 0, -0.24, 0, -0.73, -0.93, -1.17, -1.45, -1.73, -1.94, -2.17,
                -2.42, -2.63, -2.89, -3.08, -3.24, -3.49, -3.66, -3.9, -4.13, -4.36, -4.56, -4.7, -4.96, -5.15, -5.42, -5.59, -5.8, -5.96, -6.07, -6.2, -6.36, -6.47, -6.6, -6.74, -6.84,
                -6.88, -7, -7.1, -7.21, -7.32],
        },
        durMs: {
            al2: [6.5, 26, 45.5, 97.5, 201.5, 294.4, 174.8, 55.2, 77.2, 148.5, 99.2, 174.8, 46, 96.5, 128.8, 55.2, 184, 77.4, 138, 174.8, 202.4, 46, 64.4, 73.6, 64.4, 128.8, 82.8, 89.6,
                36.8, 128, 73.6, 174.8, 257.6, 72.8, 111.6, 128.8, 72.8, 198.4, 134.8, 82.8, 108.8, 136.2, 115.9, 149.6, 202.4, 82.8, 147.2, 248.4, 145.6, 92, 147.7, 110.4, 211.6, 174.8,
                184, 64, 138, 126.4, 239.2, 202.4, 248.4, 70, 138, 50.8],
            sc01: [61.73, 74.52, 122.53, 48.93, 48.93, 74.52, 106.53, 93.73, 74.52, 58.53, 84.13, 122.53, 106.53, 84.13, 74.52, 74.52, 74.52, 122.53, 74.52, 148.13, 122.53, 148.13, 106.53,
                186.53, 106.53, 84.13, 48.93, 74.52, 74.52, 106.53, 58.53, 93.73, 186.53, 68.13, 84.13, 48.93, 244.13, 106.53, 186.53, 186.53, 186.53, 106.53, 74.52, 93.73, 186.53, 84.13,
                186.53, 106.53, 93.73, 74.52, 106.53, 186.53, 84.13, 122.53, 61.73, 93.73, 84.13, 74.52, 148.13, 186.53, 122.53, 244.13, 186.53, 48.93],
        },
    };
    // END MEASURED

    // Levels so that the chips sound equally loud (about -20.5 LUFS at velocity 0.8).
    const LEVEL_DB = Object.freeze({ ti99: 1.5, sc01: 0, al2: 11 });

    const DUR = MEASURED.durMs;
    const LEAD = MEASURED.leadSamples;
    const LAG = MEASURED.lagSamples;
    const GAIN_TABLE = MEASURED.gain;

    function lead(chip, clock) { return Math.round((LEAD[chip] || 0) * Math.pow(2, -(clock || 0) / 12)); }
    function lag(chip, clock) { return chip === 'sc01' ? Math.round((LAG.sc01 || 0) * Math.pow(2, -(clock || 0) / 12)) : 0; }
    function foldF0(chip, hz) {
        const r = CHIPS[chip].range;
        let f = Number(hz);
        if (!(f > 0) || !Number.isFinite(f)) return r[0];
        while (f > r[1] * (1 + 1e-9)) f /= 2;
        while (f < r[0] * (1 - 1e-9)) f *= 2;
        return f;
    }
    function gainDb(chip, hz) {
        const f = GAIN_TABLE.f0, d = GAIN_TABLE[chip];
        if (!d || !d.length || !f || f.length !== d.length) return 0;
        const x = Math.log2(Math.max(1e-6, hz));
        const last = f.length - 1;
        if (x <= Math.log2(f[0])) return d[0];
        if (x >= Math.log2(f[last])) return d[last];
        for (let i = 0; i < last; i++) {
            const a = Math.log2(f[i]), b = Math.log2(f[i + 1]);
            if (x <= b) return d[i] + (d[i + 1] - d[i]) * (x - a) / (b - a);
        }
        return d[last];
    }

    // ---- syllable normalisation (plan 2 form: nucleus without digit; probe form: nucleus [phone with digit]) ----
    const strip = (p) => String(p).replace(/[0-2]$/, '');
    function norm(syl, ctx) {
        const c = ctx || {};
        const raw = Array.isArray(syl.nucleus) ? syl.nucleus[0] : syl.nucleus;
        const digit = /([0-2])$/.exec(String(raw || ''));
        const stress = c.stress != null ? c.stress : syl.stress != null ? syl.stress : digit ? Number(digit[1]) : 1;
        return {
            onset: (syl.onset || []).map(strip), nucleus: strip(raw || 'AA'), coda: (syl.coda || []).map(strip), stress,
            wordStart: c.wordStart != null ? !!c.wordStart : syl.wordStart !== false,
            wordEnd: c.wordEnd != null ? !!c.wordEnd : syl.wordEnd !== false,
        };
    }
    const STOP_UNVOICED = ['P', 'T', 'K', 'CH'];
    const STOP_VOICED = ['B', 'D', 'G', 'JH'];
    // A stop gets a closure when the phone before it in the same word is a vowel.
    function closureBefore(s, where, i, prev) {
        if (where === 'coda') return i === 0;
        if (i !== 0 || s.wordStart || !prev) return false;
        return prev.coda.length === 0;
    }

    // ---- SP0256-AL2 (datasheet Table 5 as data) ----
    const AL2_UNVOICED = new Set(['PA1', 'PA2', 'PA3', 'PA4', 'PA5', 'KK1', 'KK2', 'KK3', 'PP', 'TT1', 'TT2', 'TH', 'FF', 'SS', 'SH', 'HH1', 'HH2', 'WH', 'CH']);
    const AL2_SHORT = ['IH', 'EH', 'AE', 'UH', 'AO', 'AX', 'AA'];
    const AL2_MERGE_R = { AA: 'AR', AO: 'OR', OW: 'OR', UH: 'OR', IY: 'YR', IH: 'YR', EH: 'XR', EY: 'XR', AE: 'XR', AH: 'ER', ER: 'ER' };
    const AL2_VOWEL = { AA: 'AA', AE: 'AE', AH: 'AX', AO: 'AO', AW: 'AW', AY: 'AY', EH: 'EH', ER: 'ER', EY: 'EY', IH: 'IH', IY: 'IY', OW: 'OW', OY: 'OY', UH: 'UH', UW: 'UW', UE: 'IY', OE: 'ER', RX: 'AX' };
    const AL2_RULES = {
        HH1: ['YR', 'IY', 'IH', 'EY', 'EH', 'XR', 'AE'],
        HH2: ['UW', 'UH', 'OW', 'OY', 'AO', 'OR', 'AR'],
        GG1: ['YR', 'IY', 'IH', 'EY', 'EH', 'XR'],
        GG2: ['UW', 'UH', 'OW', 'OY', 'AX'],
        GG3: ['AE', 'AW', 'AY', 'AR', 'AA', 'AO', 'OR', 'ER'],
        KK1: ['YR', 'IY', 'IH', 'EY', 'EH', 'XR', 'AY', 'AE', 'ER', 'AX'],
        KK3: ['UW', 'UH', 'OW', 'OY', 'OR', 'AR', 'AO'],
        NN1: ['YR', 'IY', 'IH', 'EY', 'EH', 'XR', 'AE', 'ER', 'AX', 'AW', 'AY', 'UW'],
        NN2: ['UH', 'OW', 'OY', 'OR', 'AR', 'AA'],
    };
    // Vowels Table 5 does not list for a variant (decided in plan 3); otherwise the first variant is used (spec 6.1).
    const AL2_UNLISTED = { HH: { AA: 'HH2', AW: 'HH2', AY: 'HH2', AX: 'HH2', ER: 'HH2', EL: 'HH2' }, GG: { EL: 'GG2' }, KK: { AA: 'KK3', AW: 'KK3', EL: 'KK1' }, NN: { AO: 'NN2', EL: 'NN1' } };
    const AL2_DIRECT = { L: 'LL', M: 'MM', NG: 'NG', P: 'PP', CH: 'CH', JH: 'JH', SH: 'SH', V: 'VV', W: 'WW', Z: 'ZZ', ZH: 'ZH' };
    const BEFORE_R2 = ['B', 'D', 'G', 'K', 'P', 'T'];

    function al2Seg(name, kind, opt) {
        const code = AL2_CODES.indexOf(name);
        if (code < 0) throw new Error('speech chips: no AL2 allophone ' + name);
        const seg = { code, name, ms: DUR.al2[code], voiced: !AL2_UNVOICED.has(name), kind: kind || 'phone' };
        if (opt) seg.opt = true;
        return seg;
    }
    function al2ByVowel(base, vowel) {
        for (const n of ['1', '2', '3']) if (AL2_RULES[base + n] && AL2_RULES[base + n].includes(vowel)) return base + n;
        return (AL2_UNLISTED[base] && AL2_UNLISTED[base][vowel]) || base + '1';
    }
    function al2Vowel(s) {
        if (s.coda[0] === 'R' && AL2_MERGE_R[s.nucleus]) return { name: AL2_MERGE_R[s.nucleus], coda: s.coda.slice(1) };
        if (s.nucleus === 'AH' && s.stress === 0 && s.wordEnd && s.coda.length === 1 && s.coda[0] === 'L') return { name: 'EL', coda: [] };
        return { name: AL2_VOWEL[s.nucleus] || 'AX', coda: s.coda.slice() };
    }
    function al2Nucleus(name, s) {
        const mono = s.wordStart && s.wordEnd;
        if (s.nucleus === 'UE') return { nucleus: [al2Seg('IY')], offglide: [al2Seg('UW1')] };
        if (s.nucleus === 'OE') return { nucleus: [al2Seg('ER1')], offglide: [] };
        switch (name) {
            case 'AY': return { nucleus: [al2Seg('AA')], offglide: [al2Seg('AY')] };
            case 'AW': return { nucleus: [al2Seg('AA', 'phone', true)], offglide: [al2Seg('AW')] };
            case 'EY': return { nucleus: [al2Seg('EH', 'phone', true)], offglide: [al2Seg('EY')] };
            case 'OW': return { nucleus: [al2Seg('AO', 'phone', true)], offglide: [al2Seg('OW')] };
            case 'OY': return { nucleus: [al2Seg('AO', 'phone', true)], offglide: [al2Seg('OY')] };
            case 'UW': {
                const afterY = s.onset[s.onset.length - 1] === 'Y';
                return { nucleus: [al2Seg(mono ? 'UW2' : afterY ? 'UW1' : s.stress === 1 ? 'UW2' : 'UW1')], offglide: [] };
            }
            case 'ER': return { nucleus: [al2Seg(mono ? 'ER2' : 'ER1')], offglide: [] };
            default:
                if (AL2_SHORT.includes(name) && s.stress === 1) return { nucleus: [al2Seg(name), al2Seg(name)], offglide: [] };
                return { nucleus: [al2Seg(name)], offglide: [] };
        }
    }
    function al2Consonant(p, where, i, list, s, vowel) {
        const next = list[i + 1], prev = list[i - 1];
        const first = where === 'onset' && i === 0 && s.wordStart;
        const cluster = where === 'onset' && list.length > 1;
        switch (p) {
            case 'B': return [where === 'onset' && s.wordStart && list.length === 1 ? 'BB2' : 'BB1'];
            case 'D': return [where === 'onset' ? 'DD2' : 'DD1'];
            case 'G': return [where === 'coda' ? 'GG3' : cluster ? 'GG2' : al2ByVowel('GG', vowel)];
            case 'K':
                if (where === 'coda' || prev === 'S') return ['KK2'];
                if (next === 'L' || next === 'Y') return ['KK1'];
                if (next === 'R' || next === 'W') return ['KK3'];
                return [al2ByVowel('KK', vowel)];
            case 'N': return [where === 'coda' ? 'NN1' : al2ByVowel('NN', vowel)];
            case 'HH': return [al2ByVowel('HH', vowel)];
            case 'R': return [where === 'onset' && BEFORE_R2.includes(prev) ? 'RR2' : 'RR1'];
            case 'Y': return [first ? 'YY2' : 'YY1'];
            case 'DH': return [first ? 'DH1' : 'DH2'];
            case 'F': return first ? ['FF', 'FF'] : ['FF'];
            case 'TH': return first ? ['TH', 'TH'] : ['TH'];
            case 'S': return first ? ['SS', 'SS'] : ['SS'];
            case 'T': return [where === 'coda' && next === 'S' ? 'TT1' : 'TT2'];
            case 'XX': return ['HH2'];
            case 'RX': return ['AX'];
            default:
                if (!AL2_DIRECT[p]) throw new Error('speech chips: no AL2 mapping for ' + p);
                return [AL2_DIRECT[p]];
        }
    }
    function al2Closure(p, where) {
        if (STOP_UNVOICED.includes(p)) return 'PA3';
        if (STOP_VOICED.includes(p)) return where === 'coda' ? 'PA1' : 'PA2';
        return null;
    }
    // A vowel symbol outside the nucleus: the first element of the vowel's AL2 allophone (no offglide, never doubled), fallback AX.
    function al2PlainVowel(p, s) {
        const seg = Object.assign({}, al2Nucleus(AL2_VOWEL[p] || 'AX', Object.assign({}, s, { nucleus: p, stress: 0, wordStart: false, wordEnd: false })).nucleus[0]);
        delete seg.opt;
        return seg;
    }
    function mapAl2(syl, ctx) {
        const s = norm(syl, ctx);
        const prev = ctx && ctx.prev && !ctx.prev.melisma ? norm(ctx.prev) : null;
        const v = al2Vowel(s);
        let coda = v.coda;
        const glide = coda[0] === 'RX';
        if (glide) coda = coda.slice(1);
        const vn = al2Nucleus(v.name, s);
        const out = { onset: [], nucleus: vn.nucleus, offglide: vn.offglide.concat(glide ? [al2Seg('AX')] : []), coda: [] };
        const sc = Object.assign({}, s, { coda });
        const put = (list, where, dest) => list.forEach((p, i) => {
            // Plan 2 collapses several vowels into one syllable, so a vowel symbol can sit in an onset: native length, no offglide.
            if (AL2_VOWEL[p]) { dest.push(al2PlainVowel(p, sc)); return; }
            const cl = al2Closure(p, where);
            if (cl && closureBefore(sc, where, i, prev)) dest.push(al2Seg(cl, 'closure'));
            for (const n of al2Consonant(p, where, i, list, sc, v.name)) dest.push(al2Seg(n));
        });
        put(s.onset, 'onset', out.onset);
        put(coda, 'coda', out.coda);
        return out;
    }

    // ---- Votrax SC-01A (stressed -> the longest length variant by measured DUR) ----
    const SC01_UNVOICED = new Set(['PA0', 'PA1', 'STOP', 'F', 'S', 'SH', 'H', 'K', 'P', 'T', 'TH', 'CH']);
    const SC01_VOWEL = {
        AA: ['AH1', 'AH2'], AE: ['AE', 'AE1'], AH: ['UH1', 'UH2', 'UH3'], AO: ['AW', 'AW1', 'AW2'], EH: ['EH1', 'EH2', 'EH3'],
        ER: ['ER'], IH: ['I1', 'I2', 'I3'], IY: ['E', 'E1'], UH: ['OO', 'OO1'], UW: ['U', 'U1'], UE: ['IU'], OE: ['ER'], RX: ['UH3'],
        AW: ['AH1', 'AH2'], AY: ['AH1', 'AH2'], EY: ['A', 'A1', 'A2'], OW: ['O', 'O1', 'O2'], OY: ['O', 'O1', 'O2'],
    };
    const SC01_GLIDE = { AW: 'U1', AY: 'I3', EY: 'AY', OW: 'U1', OY: 'I3' };
    const SC01_CONS = { B: 'B', CH: 'CH', D: 'D', DH: 'THV', F: 'F', G: 'G', HH: 'H', JH: 'J', K: 'K', L: 'L', M: 'M', N: 'N', NG: 'NG',
        P: 'P', R: 'R', S: 'S', SH: 'SH', T: 'T', TH: 'TH', V: 'V', W: 'W', Y: 'Y1', Z: 'Z', ZH: 'ZH', XX: 'SH', RX: 'UH3' };

    function scSeg(name, kind) {
        const code = SC01_CODES.indexOf(name);
        if (code < 0) throw new Error('speech chips: no SC-01 phoneme ' + name);
        return { code, name, ms: DUR.sc01[code], voiced: !SC01_UNVOICED.has(name), kind: kind || 'phone' };
    }
    function scVariant(list, stress) {
        const d = (n) => DUR.sc01[SC01_CODES.indexOf(n)] || 0;
        const sorted = list.slice().sort((a, b) => (d(b) - d(a)) || (list.indexOf(a) - list.indexOf(b)));
        if (stress === 1) return sorted[0];
        if (stress === 2) return sorted[Math.floor((sorted.length - 1) / 2)];
        return sorted[sorted.length - 1];
    }
    function mapSc01(syl, ctx) {
        const s = norm(syl, ctx);
        const prev = ctx && ctx.prev && !ctx.prev.melisma ? norm(ctx.prev) : null;
        let coda = s.coda.slice();
        const glide = coda[0] === 'RX';
        if (glide) coda = coda.slice(1);
        const set = SC01_VOWEL[s.nucleus] || SC01_VOWEL.AH;
        const out = { onset: [], nucleus: [scSeg(scVariant(set, s.stress))], offglide: [], coda: [] };
        if (SC01_GLIDE[s.nucleus]) out.offglide.push(scSeg(SC01_GLIDE[s.nucleus]));
        if (glide) out.offglide.push(scSeg('UH3'));
        const sc = Object.assign({}, s, { coda });
        const put = (list, where, dest) => list.forEach((p, i) => {
            // A vowel symbol outside the nucleus (plan 2 collapse, RX included): the short variant, native length, no glide.
            if (SC01_VOWEL[p]) { dest.push(scSeg(scVariant(SC01_VOWEL[p], 0))); return; }
            if ((STOP_UNVOICED.includes(p) || STOP_VOICED.includes(p)) && closureBefore(sc, where, i, prev)) dest.push(scSeg('PA0', 'closure'));
            if (!SC01_CONS[p]) throw new Error('speech chips: no SC-01 mapping for ' + p);
            dest.push(scSeg(SC01_CONS[p]));
        });
        put(s.onset, 'onset', out.onset);
        put(coda, 'coda', out.coda);
        return out;
    }

    // ---- TI-99: own allophones (SynthStudioSpeechTi99) ----
    function mapTi99(syl, ctx) {
        const Ti99 = root.SynthStudioSpeechTi99;
        if (!Ti99 || !ctx || !ctx.ti99) throw new Error('speech chips: ti99 mapping needs SynthStudioSpeechTi99 and ctx.ti99');
        const s = norm(syl, ctx);
        return Ti99.syllableSegments(ctx.ti99, s);
    }

    function map(chip, syllable, ctx) {
        if (chip === 'al2') return mapAl2(syllable, ctx);
        if (chip === 'sc01') return mapSc01(syllable, ctx);
        if (chip === 'ti99') return mapTi99(syllable, ctx);
        throw new Error('speech chips: unknown chip ' + chip);
    }

    return Object.freeze({ VERSION, CHIPS, IDS, AL2_CODES, SC01_CODES, DUR, LEAD, LAG, GAIN_TABLE, LEVEL_DB, AL2_RULES,
        lead, lag, foldF0, gainDb, map });
});
