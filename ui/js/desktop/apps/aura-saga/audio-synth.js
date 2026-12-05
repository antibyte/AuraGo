/* AuraSaga audio-synth: noise buffers, voices and sound effect definitions; every sound is soft, dull and ramped. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const MAX_VOICES = 16;
    const FLOOR = 0.0001;       // exponential ramps cannot reach 0
    const MIN_ATTACK = 0.008;   // no start is faster than this: no click
    const NOISE_SECONDS = 2;
    const NOISE_SEED = 7351;

    // ---- one table per sound -----------------------------------------------------------------
    // A sound is { gain, parts }. A part is a tone { wave, hz, to?, at, attack, hold, release, gain, lp? }
    // or a noise { noise: color, at, attack, hold, release, gain, filter: { type, hz, to?, q } }.
    // Times are seconds, gains are linear before the sfx bus, hz are before the pitch jitter. Tune numbers here only.
    const SFX = {
        step:        { gain: 1, parts: [
            { noise: 'brown', at: 0, attack: 0.012, hold: 0.01, release: 0.13, gain: 0.5, filter: { type: 'lowpass', hz: 420, to: 220, q: 0.6 } },
            { wave: 'sine', hz: 96, to: 62, at: 0, attack: 0.01, hold: 0, release: 0.12, gain: 0.26 }] },
        take:        { gain: 1, parts: [
            { wave: 'triangle', hz: 330, to: 440, at: 0, attack: 0.02, hold: 0.02, release: 0.2, gain: 0.2, lp: 1500 },
            { noise: 'pink', at: 0, attack: 0.02, hold: 0, release: 0.12, gain: 0.07, filter: { type: 'bandpass', hz: 1800, q: 0.8 } }] },
        drop:        { gain: 1, parts: [
            { wave: 'triangle', hz: 300, to: 190, at: 0, attack: 0.015, hold: 0, release: 0.2, gain: 0.2, lp: 1000 },
            { noise: 'brown', at: 0.08, attack: 0.01, hold: 0, release: 0.12, gain: 0.3, filter: { type: 'lowpass', hz: 300, q: 0.5 } }] },
        learn:       { gain: 1, parts: [
            { wave: 'sine', hz: 659, at: 0, attack: 0.03, hold: 0.05, release: 0.55, gain: 0.14, lp: 2400 },
            { wave: 'sine', hz: 784, at: 0.11, attack: 0.03, hold: 0.05, release: 0.55, gain: 0.12, lp: 2400 },
            { wave: 'sine', hz: 988, at: 0.22, attack: 0.03, hold: 0.05, release: 0.8, gain: 0.1, lp: 2400 }] },
        slot_put:    { gain: 1, parts: [
            { wave: 'sine', hz: 190, to: 150, at: 0, attack: 0.01, hold: 0, release: 0.16, gain: 0.26 },
            { wave: 'triangle', hz: 420, at: 0.02, attack: 0.01, hold: 0, release: 0.09, gain: 0.1, lp: 900 }] },
        slot_remove: { gain: 1, parts: [
            { wave: 'sine', hz: 150, to: 210, at: 0, attack: 0.012, hold: 0, release: 0.14, gain: 0.22 },
            { wave: 'triangle', hz: 330, at: 0.02, attack: 0.01, hold: 0, release: 0.08, gain: 0.08, lp: 800 }] },
        quill:       { gain: 1, parts: [
            { noise: 'pink', at: 0, attack: 0.03, hold: 0.04, release: 0.1, gain: 0.1, filter: { type: 'bandpass', hz: 2600, to: 1900, q: 1.1 } },
            { noise: 'pink', at: 0.16, attack: 0.03, hold: 0.02, release: 0.1, gain: 0.08, filter: { type: 'bandpass', hz: 2200, to: 2800, q: 1.1 } },
            { noise: 'pink', at: 0.3, attack: 0.03, hold: 0.05, release: 0.14, gain: 0.07, filter: { type: 'bandpass', hz: 2500, to: 1700, q: 1.1 } }] },
        pen:         { gain: 1, parts: [
            { noise: 'pink', at: 0, attack: 0.06, hold: 0.2, release: 0.2, gain: 0.09, filter: { type: 'bandpass', hz: 2200, to: 1500, q: 0.9 } }] },
        meter_down:  { gain: 1, parts: [
            { wave: 'sine', hz: 330, to: 220, at: 0, attack: 0.03, hold: 0.08, release: 0.3, gain: 0.2, lp: 1200 }] },
        meter_up:    { gain: 1, parts: [
            { wave: 'sine', hz: 262, to: 392, at: 0, attack: 0.03, hold: 0.08, release: 0.3, gain: 0.18, lp: 1500 }] },
        phase:       { gain: 1, parts: [
            { wave: 'sine', hz: 196, at: 0, attack: 0.03, hold: 0.1, release: 2.4, gain: 0.26 },
            { wave: 'sine', hz: 541, at: 0, attack: 0.03, hold: 0, release: 1.4, gain: 0.05 },
            { wave: 'sine', hz: 392, at: 0.01, attack: 0.04, hold: 0, release: 1.8, gain: 0.07 }] },
        page:        { gain: 1, parts: [
            { noise: 'pink', at: 0, attack: 0.07, hold: 0.04, release: 0.22, gain: 0.16, filter: { type: 'bandpass', hz: 900, to: 2600, q: 0.7 } },
            { noise: 'brown', at: 0.05, attack: 0.05, hold: 0, release: 0.2, gain: 0.1, filter: { type: 'lowpass', hz: 700, q: 0.5 } }] },
        pick:        { gain: 1, parts: [
            { wave: 'sine', hz: 440, to: 400, at: 0, attack: 0.012, hold: 0, release: 0.11, gain: 0.17, lp: 1200 }] },
        talk_on:     { gain: 1, parts: [
            { wave: 'triangle', hz: 262, at: 0, attack: 0.03, hold: 0.03, release: 0.2, gain: 0.18, lp: 1000 },
            { wave: 'triangle', hz: 330, at: 0.1, attack: 0.03, hold: 0.03, release: 0.3, gain: 0.16, lp: 1000 }] },
        talk_off:    { gain: 1, parts: [
            { wave: 'triangle', hz: 330, at: 0, attack: 0.03, hold: 0.03, release: 0.2, gain: 0.16, lp: 1000 },
            { wave: 'triangle', hz: 247, at: 0.1, attack: 0.03, hold: 0.03, release: 0.3, gain: 0.14, lp: 1000 }] },
        window:      { gain: 1, parts: [
            { wave: 'sine', hz: 523, at: 0, attack: 0.45, hold: 0.1, release: 1.6, gain: 0.09 },
            { wave: 'sine', hz: 527, at: 0.05, attack: 0.5, hold: 0.1, release: 1.6, gain: 0.07 },
            { wave: 'sine', hz: 784, at: 0.15, attack: 0.5, hold: 0, release: 1.4, gain: 0.05 },
            { noise: 'pink', at: 0, attack: 0.5, hold: 0.1, release: 1.2, gain: 0.025, filter: { type: 'bandpass', hz: 3800, q: 1.4 } }] },
        refuse:      { gain: 1, parts: [
            { wave: 'triangle', hz: 150, to: 125, at: 0, attack: 0.012, hold: 0.02, release: 0.14, gain: 0.3, lp: 420 },
            { wave: 'triangle', hz: 140, to: 115, at: 0.15, attack: 0.012, hold: 0.02, release: 0.2, gain: 0.26, lp: 420 }] },
        unknown:     { gain: 1, parts: [
            { wave: 'sine', hz: 230, to: 205, at: 0, attack: 0.02, hold: 0.04, release: 0.2, gain: 0.2, lp: 520 }] },
        ending:      { gain: 1, parts: [
            { wave: 'sine', hz: 196, at: 0, attack: 0.06, hold: 0.3, release: 4.2, gain: 0.2 },
            { wave: 'sine', hz: 294, at: 0.05, attack: 0.08, hold: 0.2, release: 3.8, gain: 0.13 },
            { wave: 'sine', hz: 392, at: 0.1, attack: 0.08, hold: 0.1, release: 3.6, gain: 0.1 },
            { wave: 'sine', hz: 541, at: 0.02, attack: 0.05, hold: 0, release: 2.2, gain: 0.04 }] },
        menu_open:   { gain: 1, parts: [
            { noise: 'pink', at: 0, attack: 0.025, hold: 0, release: 0.12, gain: 0.08, filter: { type: 'bandpass', hz: 1200, to: 1700, q: 0.8 } },
            { wave: 'sine', hz: 330, at: 0.02, attack: 0.02, hold: 0, release: 0.16, gain: 0.09, lp: 1100 }] },
        menu_close:  { gain: 1, parts: [
            { noise: 'pink', at: 0, attack: 0.025, hold: 0, release: 0.12, gain: 0.07, filter: { type: 'bandpass', hz: 1500, to: 1000, q: 0.8 } },
            { wave: 'sine', hz: 262, at: 0.02, attack: 0.02, hold: 0, release: 0.16, gain: 0.08, lp: 1000 }] },
        save:        { gain: 1, parts: [
            { wave: 'sine', hz: 392, at: 0, attack: 0.02, hold: 0.04, release: 0.4, gain: 0.15, lp: 2000 },
            { wave: 'sine', hz: 523, at: 0.12, attack: 0.02, hold: 0.04, release: 0.6, gain: 0.13, lp: 2000 }] },
        cue:         { gain: 1, parts: [
            { wave: 'sine', hz: 587, at: 0, attack: 0.1, hold: 0.05, release: 1, gain: 0.09 },
            { wave: 'sine', hz: 880, at: 0.04, attack: 0.12, hold: 0, release: 0.8, gain: 0.04 }] }
    };

    // ---- small helpers ---------------------------------------------------------------------

    function num(v, lo, hi, def) {
        const n = typeof v === 'number' && Number.isFinite(v) ? v : def;
        return Math.max(lo, Math.min(hi, n));
    }

    function rand() {
        return SG.kit && typeof SG.kit.random === 'function' ? SG.kit.random() : 0.5;
    }

    // Value in [1 - spread, 1 + spread]; used for pitch and level, so a repeated sound is never identical.
    function jitter(spread) {
        return 1 + (rand() * 2 - 1) * spread;
    }

    // Noise buffers are cached per context. The loop seam is a cross-fade, so a looped bed does not click.
    const noiseCache = new WeakMap();

    function noise(ctx, seconds, color, seed) {
        const sec = num(seconds, 0.05, 20, NOISE_SECONDS);
        const kind = color === 'white' || color === 'brown' ? color : 'pink';
        const sd = Number.isFinite(seed) ? seed : NOISE_SEED;
        let map = noiseCache.get(ctx);
        if (!map) { map = Object.create(null); noiseCache.set(ctx, map); }
        const key = kind + '|' + sec + '|' + sd;
        if (map[key]) return map[key];
        const rate = ctx.sampleRate || 44100;
        const len = Math.max(2, Math.floor(sec * rate));
        const xf = Math.min(Math.floor(len / 4), Math.floor(rate * 0.25));
        const stream = SG.rng.fromSeed('noise:' + kind + ':' + sd);
        const raw = new Float32Array(len + xf);
        let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, brown = 0;
        for (let i = 0; i < raw.length; i++) {
            const w = stream.next() * 2 - 1;
            if (kind === 'white') raw[i] = w;
            else if (kind === 'brown') {
                brown = (brown + 0.02 * w) / 1.02;
                raw[i] = brown * 3.5;
            } else {
                b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759;
                b2 = 0.96900 * b2 + w * 0.1538520; b3 = 0.86650 * b3 + w * 0.3104856;
                b4 = 0.55000 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.0168980;
                raw[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11;
                b6 = w * 0.115926;
            }
        }
        const buf = ctx.createBuffer(1, len, rate);
        const out = buf.getChannelData(0);
        let peak = 0.0001;
        for (let i = 0; i < len; i++) {
            const k = i < xf ? i / xf : 1;
            out[i] = k < 1 ? raw[i] * k + raw[len + i] * (1 - k) : raw[i];
            if (Math.abs(out[i]) > peak) peak = Math.abs(out[i]);
        }
        const scale = 0.9 / peak;
        for (let i = 0; i < len; i++) out[i] *= scale;
        map[key] = buf;
        return buf;
    }

    // Envelope: ramp up from 0, hold, exponential fall. Never a jump, and the last event leaves the gain at 0.
    function envelope(param, t, peak, attack, hold, release) {
        const a = Math.max(MIN_ATTACK, attack);
        const p = Math.max(FLOOR * 10, peak);
        const end = t + a + hold + Math.max(0.03, release);
        param.setValueAtTime(0, t);
        param.linearRampToValueAtTime(p, t + a);
        if (hold > 0) param.setValueAtTime(p, t + a + hold);
        param.exponentialRampToValueAtTime(FLOOR, end);
        param.setValueAtTime(0, end);
        return end;
    }

    function sweep(param, t, from, to, dur) {
        param.setValueAtTime(from, t);
        if (to && to !== from) param.exponentialRampToValueAtTime(Math.max(1, to), t + dur);
    }

    // A handle over a list of sources: stop(when) ramps the group to silence and stops every source.
    function group(ctx, sources, gainNode, end) {
        const h = { end: end, sources: sources, stopped: false };
        h.stop = function (when) {
            if (h.stopped) return;
            h.stopped = true;
            const t = Math.max(ctx.currentTime, Number(when) || 0);
            gainNode.gain.cancelScheduledValues(t);
            gainNode.gain.setValueAtTime(gainNode.gain.value, t);
            gainNode.gain.linearRampToValueAtTime(0, t + 0.05);
            sources.forEach(function (s) {
                try { s.stop(t + 0.06); } catch (err) { /* already stopped */ }
            });
            h.end = Math.min(h.end, t + 0.06);
        };
        let left = sources.length;
        sources.forEach(function (s) {
            s.onended = function () {
                left -= 1;
                if (left <= 0) try { gainNode.disconnect(); } catch (err) { /* gone */ }
            };
        });
        return h;
    }

    // Builds one part into `dest` starting at absolute time t0. Returns { sources, end }.
    function buildPart(ctx, dest, p, t0, opts) {
        const rate = opts.rate;
        const at = t0 + num(p.at, 0, 30, 0);
        const level = num(p.gain, 0, 1, 0.1) * opts.gain;
        const attack = num(p.attack, 0, 20, 0.02);
        const hold = num(p.hold, 0, 60, 0);
        const release = num(p.release, 0.03, 30, 0.2);
        const dur = Math.max(MIN_ATTACK, attack) + hold + release;
        const env = ctx.createGain();
        const end = envelope(env.gain, at, level, attack, hold, release);
        env.connect(dest);
        const src = p.noise ? ctx.createBufferSource() : ctx.createOscillator();
        if (p.noise) {
            src.buffer = noise(ctx, NOISE_SECONDS, p.noise, NOISE_SEED);
            src.loop = true;
            const f = p.filter || {};
            const bq = ctx.createBiquadFilter();
            bq.type = f.type === 'bandpass' || f.type === 'highpass' ? f.type : 'lowpass';
            bq.Q.value = num(f.q, 0.1, 12, 0.7);
            sweep(bq.frequency, at, num(f.hz, 20, 12000, 800) * rate, f.to ? num(f.to, 20, 12000, 800) * rate : 0, dur);
            src.connect(bq);
            bq.connect(env);
        } else {
            src.type = p.wave === 'triangle' ? 'triangle' : 'sine';
            sweep(src.frequency, at, num(p.hz, 20, 12000, 220) * rate, p.to ? num(p.to, 20, 12000, 220) * rate : 0, Math.max(0.05, dur * 0.6));
            if (p.lp) {
                const lp = ctx.createBiquadFilter();
                lp.type = 'lowpass';
                lp.frequency.value = num(p.lp, 20, 12000, 2000);
                lp.Q.value = 0.5;
                src.connect(lp);
                lp.connect(env);
            } else src.connect(env);
        }
        // Noise starts at a random offset, so two plays differ.
        if (p.noise) src.start(at, rand() * 0.6); else src.start(at);
        src.stop(end + 0.03);
        return { source: src, end: end + 0.03 };
    }

    // voice(ctx, out, spec, opts): builds a whole sound. opts: { gain, rate, at } (all optional).
    function voice(ctx, out, spec, opts) {
        const o = opts || {};
        const o2 = { gain: num(o.gain, 0, 2, 1) * jitter(0.08), rate: num(o.rate, 0.25, 4, 1) * jitter(0.03) };
        const t0 = ctx.currentTime + 0.01 + num(o.at, 0, 30, 0);
        const vg = ctx.createGain();
        vg.gain.value = num(spec && spec.gain, 0, 2, 1);
        vg.connect(out);
        const sources = [];
        let end = t0;
        (spec && Array.isArray(spec.parts) ? spec.parts : []).slice(0, 8).forEach(function (p) {
            const built = buildPart(ctx, vg, p, t0, o2);
            sources.push(built.source);
            end = Math.max(end, built.end);
        });
        return group(ctx, sources, vg, end);
    }

    // One sustained or plucked note for music and ambience events.
    // p: { wave, hz, level, attack, hold, release, lp, detune }
    function note(ctx, out, t, p) {
        const env = ctx.createGain();
        const end = envelope(env.gain, t, num(p.level, 0, 1, 0.05), num(p.attack, 0, 20, 0.5), num(p.hold, 0, 60, 0), num(p.release, 0.05, 30, 1));
        env.connect(out);
        const o = ctx.createOscillator();
        o.type = p.wave === 'triangle' ? 'triangle' : 'sine';
        if (p.to) sweep(o.frequency, t, num(p.hz, 20, 12000, 220), num(p.to, 20, 12000, 220), Math.max(0.05, end - t));
        else o.frequency.value = num(p.hz, 20, 12000, 220);
        if (p.detune) o.detune.value = num(p.detune, -100, 100, 0);
        if (p.lp) {
            const lp = ctx.createBiquadFilter();
            lp.type = 'lowpass';
            lp.frequency.value = num(p.lp, 20, 12000, 1200);
            lp.Q.value = 0.4;
            o.connect(lp);
            lp.connect(env);
        } else o.connect(env);
        o.start(t);
        o.stop(end + 0.03);
        return group(ctx, [o], env, end + 0.03);
    }

    // ---- action sounds: at most 16 at once, the oldest stops first --------------------------------

    const active = new WeakMap();

    function live(ctx) {
        const now = ctx.currentTime;
        const kept = (active.get(ctx) || []).filter(function (h) { return !h.stopped && h.end > now; });
        active.set(ctx, kept);
        return kept;
    }

    function play(ctx, out, id, opts) {
        if (!ctx || !out || typeof id !== 'string' || !Object.prototype.hasOwnProperty.call(SFX, id)) return null;
        const list = live(ctx);
        while (list.length >= MAX_VOICES) list.shift().stop(ctx.currentTime);
        const h = voice(ctx, out, SFX[id], opts);
        list.push(h);
        return h;
    }

    function voices(ctx) {
        return ctx ? live(ctx).length : 0;
    }

    SG.audioSynth = {
        SFX: SFX, MAX_VOICES: MAX_VOICES, noise: noise, voice: voice, note: note, play: play, voices: voices,
        envelope: envelope, jitter: jitter, num: num
    };
})(typeof window !== 'undefined' ? window : globalThis);
