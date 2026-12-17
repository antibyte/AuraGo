// Weapon sounds: readable at a glance and a little silly (air horn, rubber duck, boing, slide-whistle cow).
import {
    SR, TAU, mk, secs, filter, svf, add, addWrap, scale, sum, white, pink, brown, formantVoice, clamp, softClip, monoReverb, echo, modal, pluck,
    loopify, loopHz, thump, noiseBurst, whoosh, tone, sparkle, clicks, mixVowel, SAW_H, SQUARE_H, chime, pulseEnv, expDecay, fadeEdges
} from './kit.mjs';
import { mooVoice } from './sfx-world.mjs';

const R = [];
const def = (group, variants, render, extra = {}) => R.push({ group, kind: 'sfx', variants, channels: 1, render, ...extra });

// A raspy, noise-driven "wak": falling pitch, turbulent source (high jitter and breath), nasal formants and a rough amplitude flutter.
export function duckQuack(r, pitch = 1, len = 0.24) {
    const n = secs(len), f0 = i => ((480 - 340) * Math.exp(-i / SR / 0.08) + 340) * pitch;
    const voice = formantVoice(n, f0, i => { const t = i / n; return [[(1000 - 250 * t) * Math.sqrt(pitch), 5, 1], [2100, 7, 0.9], [3100, 9, 0.4]]; }, r,
        { jitter: 0.2, shimmer: 0.12, breath: 1.2, tilt: 5000, pulse: 'saw', amp: i => { const t = i / n; return Math.min(1, t / 0.02) * Math.pow(Math.min(1, (1 - t) / 0.3), 0.9) * (0.3 + 0.7 * Math.sin(TAU * 45 * i / SR)); } });
    const squeak = tone(0.05, t => (2300 - 700 * t / 0.05) * pitch, { harmonics: [[1, 1], [2, 0.3]], env: t => Math.sin(Math.PI * Math.min(1, t / 0.05)) * 0.1 });
    return add(voice, squeak, 0, 1);
}
const quackScaled = (r, pitch, len, gain) => scale(duckQuack(r, pitch, len), gain);

function airHorn(r, notes, len, sink = 0.9) {
    const n = secs(len), out = mk(n);
    notes.forEach(([f, g], k) => {
        const x = tone(len, t => f * (t < 0.045 ? 0.88 + 0.12 * (t / 0.045) : 1) * (1 + 0.003 * Math.sin(TAU * (5.5 + k) * t)), { harmonics: SAW_H.concat(Array.from({ length: 6 }, (_, q) => [15 + q, 0.04])), phase: k });
        add(out, x, 0, g);
    });
    const bell = svf(out, 'bp', 1150, 0.7), bell2 = svf(out, 'bp', 2400, 1.2);
    for (let i = 0; i < n; i++) {
        const t = i / SR, env = Math.min(1, t / 0.018) * (t > len - 0.16 ? Math.max(0, (len - t) / 0.16) : 1) * (1 - 0.1 * sink * (t / len)) * (t < 0.07 ? 1 : 0.5 + 0.5 * Math.exp(-(t - 0.07) / 0.08));
        out[i] = (out[i] * 0.35 + bell[i] * 1.1 + bell2[i] * 0.5) * env;
    }
    const rasp = filter(white(n, r), 'bp', 1800, 0.8); for (let i = 0; i < n; i++) out[i] += rasp[i] * 0.05 * Math.min(1, i / 1500);
    return softClip(out, 1.15);
}

def('weapon.rocket_lock', 1, (v, r) => {
    const n = secs(1.3), o = mk(n); let t = 0, gap = 0.26;
    while (t < 1.0) { add(o, tone(0.045, () => 1900, { harmonics: SQUARE_H.slice(0, 3), env: x => Math.min(1, x / 0.004) * Math.min(1, (0.045 - x) / 0.008) * 0.5 }), t); t += gap; gap = Math.max(0.06, gap * 0.8); }
    add(o, tone(0.28, () => 1900, { harmonics: SQUARE_H.slice(0, 3), env: x => Math.min(1, x / 0.004) * Math.min(1, (0.28 - x) / 0.02) * 0.5 }), t + 0.02);
    return [o];
});
def('weapon.disco_on', 1, (v, r) => {
    const n = secs(1.5), o = mk(n), chord = [165, 196, 247, 294, 392];
    [0, 0.19].forEach((at, k) => {
        const len = 0.22, st = mk(secs(len));
        chord.forEach(f => add(st, tone(len, () => f * 2, { harmonics: SAW_H.slice(0, 9) }), 0, 0.3));
        const wah = svf(st, 'lp', i => (k ? 2600 : 450) * Math.pow(k ? 0.25 : 5.5, i / st.length), 3);
        for (let i = 0; i < wah.length; i++) wah[i] *= Math.min(1, i / 200) * Math.exp(-i / (0.09 * SR));
        add(o, wah, at, 0.9);
    });
    add(o, noiseBurst(r, 0.2, 0.05, { hp: 7000 }), 0.38, 0.4);
    add(o, sparkle(r, 1.0, 22, 2500, 9500, 0.2), 0.4, 0.4);
    return [monoReverb(softClip(o, 1.3), { size: 0.45, wet: 0.12 })];
});





export const WEAPON_RECIPES = R;
export { airHorn };
