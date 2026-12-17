// World sounds: impacts, scrapes, tyres, explosions, props, crowd, animals and biome ambience (own synthesis).
import {
    SR, TAU, mk, secs, filter, svf, add, addWrap, expDecay, mul, scale, sum, peak, white, pink, brown, formantVoice, clamp, softClip, monoReverb,
    fadeEdges, modal, loopify, loopHz, thump, noiseBurst, whoosh, tone, sparkle, clicks, crowd, mixVowel, SAW_H, SQUARE_H, echo, lerp
} from './kit.mjs';

const R = [];
const def = (group, variants, render, extra = {}) => R.push({ group, kind: 'sfx', variants, channels: 1, render, ...extra });
const slowRand = (r, hz, count = 5) => { const p = Array.from({ length: count }, () => [hz * (0.5 + r()), r() * TAU, 0.4 + 0.6 * r()]); const tot = p.reduce((a, b) => a + b[2], 0); return t => p.reduce((a, [f, ph, g]) => a + g * Math.sin(TAU * f * t + ph), 0) / tot; };

// ---- impacts ----
def('impact.light', 3, (v, r) => {
    const n = secs(0.3), o = sum(n, [scale(noiseBurst(r, 0.12, 0.022, { lp: 1800 + v * 300 }), 1), scale(modal(300 + v * 70, [[1, 1, 0.05], [2.1, 0.5, 0.035], [3.3, 0.3, 0.025]], n), 0.8), scale(thump(0.11, 155 + v * 15, 68, 0.015, 0.03), 0.45)]);
    for (let k = 0; k < 4; k++) add(o, noiseBurst(r, 0.02, 0.005, { bp: 900 + 600 * r(), q: 3 }), 0.025 + 0.06 * k + 0.02 * r(), 0.3 / (k + 1));
    return [o];
});


def('prop.hay', 2, (v, r) => {
    const n = secs(0.7), rustle = mk(n); for (let k = 0; k < 40; k++) addWrap(rustle, noiseBurst(r, 0.03, 0.01, { bp: 3200 + 2000 * r(), q: 1 }), secs(0.02 + 0.45 * r() * r()), 0.2 * r());
    return [sum(n, [noiseBurst(r, 0.5, 0.07, { kind: 'pink', lp: 900 + v * 150 }), scale(rustle, 1), scale(thump(0.2, 130, 70, 0.04, 0.05), 0.5)])];
});
def('prop.barrel', 2, (v, r) => {
    const n = secs(0.9);
    return [sum(n, [thump(0.5, 150 - v * 15, 78, 0.03, 0.16, 1.3), scale(modal(380 + v * 50, [[1, 1, 0.3], [2.1, 0.5, 0.22], [3.3, 0.3, 0.15]], n), 0.5), scale(noiseBurst(r, 0.1, 0.015, { bp: 1100, q: 1 }), 0.7)])];
});

// ---- crowd ----
def('crowd.cheer', 2, (v, r) => {
    const dur = 2.8, n = secs(dur), voices = crowd(r, dur, 40, { f0Lo: 150, f0Hi: 420, vowel: ['u', 'a'], glide: 1.12, onset: 0.9, length: [0.5, 1.3], breath: 0.06, claps: 36 });
    const p = Math.max(1e-9, peak(voices)), roar = filter(white(n, r), 'bp', 700, 0.5), x = mk(n);
    for (let i = 0; i < n; i++) { const t = i / SR; x[i] = (voices[i] / p * 0.9 + roar[i] * 0.07 * Math.min(1, t / 0.5)) * Math.min(1, t / 0.12) * Math.min(1, (dur - t) / 0.8); }
    return [monoReverb(x, { size: 0.5, wet: 0.12 })];
});
// ---- animals ----
export function mooVoice(r, { len = 1.4, lo = 95, hi = 150, end = 80, shift = 1, rise = 0.28 }) {
    const n = secs(len);
    const f0 = i => { const t = i / SR; const up = t < rise ? lo + (hi - lo) * Math.pow(t / rise, 0.8) : hi + (end - hi) * Math.pow((t - rise) / (len - rise), 1.3); return up * (1 + 0.012 * Math.sin(TAU * 5.4 * t)); };
    const x = formantVoice(n, f0, i => { const t = i / n; return mixVowel('o', 'u', Math.min(1, t * 1.4), shift).map(([f, q, g]) => [f * (t < 0.1 ? 0.7 + 3 * t : 1), q, g]); }, r,
        { jitter: 0.014, shimmer: 0.06, breath: 0.07, tilt: 1800, amp: i => { const t = i / n; return Math.min(1, t / 0.07) * Math.pow(Math.min(1, (1 - t) / 0.25), 0.8) * (0.85 + 0.15 * Math.sin(TAU * 5 * t * len)); } });
    return x;
}
def('animal.cow', 2, (v, r) => [monoReverb(mooVoice(r, { len: 1.5 + v * 0.2, lo: 80 + v * 14, hi: 138 + v * 10, end: 70 + v * 9, shift: 1 - v * 0.06 }), { size: 0.3, wet: 0.08 })]);
def('animal.sheep', 2, (v, r) => {
    const len = 0.95 + v * 0.1, n = secs(len), f0b = 400 + v * 70, trem = 28 + v * 4;
    const x = formantVoice(n, i => { const t = i / n; return f0b * (1 + 0.12 * (1 - t) - 0.1 * t) * (1 + 0.04 * Math.sin(TAU * trem * i / SR)); },
        i => [[900, 5, 1], [1500 - 150 * (i / n), 6, 0.8], [2600, 8, 0.4]], r,
        { jitter: 0.09, shimmer: 0.25, breath: 0.4, tilt: 3400, pulse: 'saw', amp: i => { const t = i / n; return Math.min(1, t / 0.05) * Math.min(1, (1 - t) / 0.2) * (0.6 + 0.4 * Math.abs(Math.sin(Math.PI * trem * i / SR))); } });
    return [x];
});
// ---- giant spider ----
const hissNoise = (r, n, lo, hi, q = 0.8) => filter(filter(white(n, r), 'bp', (lo + hi) / 2, q), 'hp', lo * 0.6);
// ---- ambience (seamless loops) ----
const finishLoop = (x, xf) => [loopify(x, xf)];
export function birdCall(r, kind) {
    if (kind === 0) { const o = mk(secs(0.4)); [0, 0.14].forEach(at => add(o, tone(0.1, t => 3300 + 1100 * Math.sin(Math.PI * t / 0.1) ** 0.6, { harmonics: [[1, 1], [2, 0.18]], env: t => Math.sin(Math.PI * Math.min(1, t / 0.1)) * 0.7 }), at)); return o; }
    if (kind === 1) return tone(0.55, t => 2700 + 80 * Math.sin(TAU * 38 * t), { harmonics: [[1, 1], [2, 0.12]], env: t => Math.sin(Math.PI * Math.min(1, t / 0.55)) * (0.5 + 0.5 * Math.sin(TAU * 17 * t)) ** 2 * 0.6 });
    if (kind === 2) return tone(0.6, t => 1900 + 700 * Math.min(1, t / 0.4) - 150 * Math.max(0, t - 0.4) / 0.2, { harmonics: [[1, 1], [2, 0.3], [3, 0.06]], env: t => Math.sin(Math.PI * Math.min(1, t / 0.6)) * 0.7, vib: 0.01, vibHz: 9 });
    return tone(0.3, t => 4200 - 2300 * (t / 0.3) ** 0.7, { harmonics: [[1, 1], [2, 0.1]], env: t => Math.sin(Math.PI * Math.min(1, t / 0.3)) * 0.6 });
}
def('amb.forest', 1, (v, r) => {
    const n = secs(10), leaves = filter(filter(pink(n, r), 'hp', 900), 'lp', 5200), gust = slowRand(r, 0.15), x = mk(n);
    for (let i = 0; i < n; i++) x[i] = leaves[i] * (0.05 + 0.04 * gust(i / SR)) * 2;
    for (let k = 0; k < 11; k++) add(x, birdCall(r, k % 4), 0.8 + 7.4 * r(), 0.45 + 0.4 * r());
    return [monoReverb(loopify(x, 1.5), { size: 0.5, wet: 0.1 })];
}, { loop: true });
def('amb.machinery', 1, (v, r) => {
    const n = secs(6), x = mk(n);
    for (let i = 0; i < n; i++) { const t = i / SR; x[i] = 0.5 * Math.sin(TAU * 50 * t) + 0.33 * Math.sin(TAU * 100.3 * t) + 0.2 * Math.sin(TAU * 150.1 * t) + 0.1 * Math.sin(TAU * 200 * t); }
    const whirr = svf(white(n, r), 'bp', 1800, 2), thumps = mk(n);
    for (let i = 0; i < n; i++) whirr[i] *= 0.12 + 0.1 * Math.sin(TAU * 11 * i / SR);
    for (let k = 0; k * 0.5 < 5.6; k++) { add(thumps, thump(0.2, 90, 50, 0.025, 0.06, 1.2), k * 0.5, 0.7); add(thumps, noiseBurst(r, 0.03, 0.006, { bp: 2400, q: 2 }), k * 0.5, 0.25); }
    add(thumps, modal(520, [[1, 1, 0.5], [2.6, 0.5, 0.3], [4.1, 0.3, 0.2]], secs(0.6)), 1.7, 0.18); add(thumps, modal(380, [[1, 1, 0.5], [2.4, 0.5, 0.3]], secs(0.6)), 4.2, 0.15);
    return finishLoop(sum(n, [scale(x, 0.5), scale(whirr, 1.6), scale(thumps, 0.18)]), 0.5);
}, { loop: true });
def('amb.desert', 1, (v, r) => {
    const n = secs(8), body = svf(pink(n, r), 'bp', 420, 0.5), sand = filter(white(n, r), 'hp', 5200), lfo = slowRand(r, 0.13), x = mk(n);
    for (let i = 0; i < n; i++) { const g = 0.4 + 0.6 * (0.5 + 0.5 * lfo(i / SR)); x[i] = body[i] * g * 2 + sand[i] * 0.05 * g * g; }
    const cic = mk(n); let ph = 0;
    for (let i = 0; i < n; i++) { const t = i / SR, gate = Math.max(0, Math.sin(TAU * 0.62 * t - 0.5)) ** 0.5, am = 0.5 + 0.5 * Math.sin(TAU * 46 * t); ph += TAU * (4700 + 60 * Math.sin(TAU * 3 * t)) / SR; cic[i] = Math.sin(ph) * am * gate * 0.05; }
    add(x, cic, 0, 1);
    return [monoReverb(loopify(x, 1.2), { size: 0.35, wet: 0.06 })];
}, { loop: true });

export const WORLD_RECIPES = R;
