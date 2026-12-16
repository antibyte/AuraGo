// SPDX-License-Identifier: MIT
// synth-studio-speech-pitch.js - note pitch, gain curves, glide, vibrato and the Speak contour (plan 0 contract 4g).
(function (root, factory) {
    const api = factory(root);
    if (typeof module === 'object' && module && module.exports) module.exports = api;
    else root.SynthStudioSpeechPitch = api;
})(typeof globalThis !== 'undefined' ? globalThis : self, function (root) {
    'use strict';

    const STEP = 220.5;
    const VIBRATO_DELAY_S = 0.15;
    const STRESS_RISE = 1.12;
    const PHRASE_FALL = 0.2;
    const END_FALL = 0.92;
    const END_RISE = 1.25;

    function noteHz(pitch, bend = 0) { return 440 * Math.pow(2, (pitch - 69 + bend * 2) / 12); }
    function velocityGain(v) { const x = Math.max(0, Math.min(1, Number(v) || 0)); return x * x; }
    function voiceGain(n) { return 1 / Math.sqrt(Math.max(1, n)); }
    function glide(fromHz, toHz, seconds, t) {
        if (!(seconds > 0) || !(fromHz > 0) || t >= seconds) return toHz;
        if (t <= 0) return fromHz;
        return fromHz * Math.pow(toHz / fromHz, t / seconds);
    }
    function vibrato(depthSemis, rateHz, t) {
        if (!(t >= VIBRATO_DELAY_S) || !(depthSemis > 0)) return 0;
        return depthSemis * Math.sin(2 * Math.PI * rateHz * (t - VIBRATO_DELAY_S));
    }
    // Speak mode: Hz per syllable. A phrase ends at a mark or at the end of the text.
    function contour(syllables, voice, chip) {
        const C = root.SynthStudioSpeechChips;
        const base = C && C.CHIPS[chip] ? C.CHIPS[chip].speakHz : 110;
        const list = Array.isArray(syllables) ? syllables : [];
        const out = new Array(list.length);
        let start = 0;
        for (let i = 0; i < list.length; i++) {
            const s = list[i] || {};
            if (!(i === list.length - 1 || s.mark)) continue;
            const n = i - start + 1;
            for (let j = start; j <= i; j++) {
                const pos = n > 1 ? (j - start) / (n - 1) : 1;
                let hz = base * (1 - PHRASE_FALL * pos);
                if (list[j] && list[j].stress === 1) hz *= STRESS_RISE;
                if (j === i) hz = s.mark === '?' ? base * END_RISE : hz * END_FALL;
                out[j] = hz;
            }
            start = i + 1;
        }
        return out;
    }

    return Object.freeze({ STEP, VIBRATO_DELAY_S, noteHz, velocityGain, voiceGain, glide, vibrato, contour });
});
