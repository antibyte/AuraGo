/* StarTrader sfx-recipes: node-graph recipes for every effect. Data and builder functions only; creates no audio context. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const MIN = 0.0001;

    // ---- small builders; every node is created through the VoiceKit v so that ST.sfx can release it ----

    /* Oscillator through an exponential envelope into o.dest (default: the voice output). */
    function tone(v, o) {
        const at = o.at || 0;
        const osc = v.osc(o.type, o.f0);
        if (o.f1 !== undefined && o.f1 !== null) v.sweep(osc.frequency, o.f0, o.f1, o.sw, at);
        const g = v.gain(1);
        v.env(g, o.peak, o.a, o.d, at);
        osc.connect(g);
        g.connect(o.dest || v.out);
        v.start(osc, at, at + o.a + o.d + 0.03);
        return osc;
    }

    /* Looped noise through a filter (optionally swept) and an exponential envelope. */
    function noise(v, o) {
        const at = o.at || 0;
        const src = v.noise();
        const f = v.filter(o.type, o.f0, o.q);
        if (o.f1 !== undefined && o.f1 !== null) v.sweep(f.frequency, o.f0, o.f1, o.sw, at);
        const g = v.gain(1);
        v.env(g, o.peak, o.a, o.d, at);
        src.connect(f);
        f.connect(g);
        g.connect(o.dest || v.out);
        v.start(src, at, at + o.a + o.d + 0.03);
        return f;
    }

    /* Gain with attack, a hold and a release, for sounds that sustain. */
    function hold(v, g, peak, attack, until, release) {
        const p = g.gain;
        p.setValueAtTime(MIN, v.t0);
        p.exponentialRampToValueAtTime(peak, v.t0 + attack);
        p.setValueAtTime(peak, v.t0 + until);
        p.exponentialRampToValueAtTime(MIN, v.t0 + until + release);
    }

    /* A low-frequency oscillator driving an AudioParam; its frequency is not shifted by the voice pitch. */
    function lfo(v, type, hz, depth, param) {
        const o = v.osc(type, hz, true);
        const d = v.gain(depth);
        o.connect(d);
        d.connect(param);
        v.start(o, 0);
        return o;
    }

    function lowpass(v, freq, q) {
        const f = v.filter('lowpass', freq, q === undefined ? 0.7 : q);
        f.connect(v.out);
        return f;
    }

    function ramp(v, param, value, slow) {
        param.setTargetAtTime(value, v.ctx.currentTime, slow || 0.05);
    }

    function unit(x) {
        return x > 1 ? 1 : (x > 0 ? x : 0);
    }

    // ---- weapons ----

    function laserPulse(v, fm, pm) {
        const lp = lowpass(v, 5000);
        tone(v, { type: 'square', f0: 1400 * fm, f1: 420 * fm, sw: 0.12, peak: 0.26 * pm, a: 0.002, d: 0.138, dest: lp });
        tone(v, { type: 'sine', f0: 2800 * fm, f1: 900 * fm, sw: 0.12, peak: 0.26 * 0.4 * pm, a: 0.002, d: 0.138, dest: lp });
    }

    function laserBeamTimbre(v) {
        const state = {};
        const o1 = v.osc('sawtooth', 220);
        const o2 = v.osc('sawtooth', 223);
        const bp = v.filter('bandpass', 1800, 4);
        const g = v.gain(1);
        const mix = v.gain(0.5);
        o1.connect(mix);
        o2.connect(mix);
        mix.connect(bp);
        bp.connect(g);
        g.connect(v.out);
        lfo(v, 'sine', 18, 400, bp.frequency);
        v.start(o1, 0);
        v.start(o2, 0);
        state.bp = bp;
        state.gain = g;
        return state;
    }

    function laserBeam(v) {
        const s = laserBeamTimbre(v);
        hold(v, s.gain, 0.3, 0.015, 0.25, 0.1);
    }

    function beamLoop(v) {
        const s = laserBeamTimbre(v);
        v.state = s;
        const p = s.gain.gain;
        p.setValueAtTime(MIN, v.t0);
        p.exponentialRampToValueAtTime(0.5, v.t0 + 0.03);
    }

    function plasma(v) {
        const shape = v.shaper();
        shape.connect(v.out);
        tone(v, { type: 'sine', f0: 180, f1: 60, sw: 0.25, peak: 0.5, a: 0.004, d: 0.28, dest: shape });
        noise(v, { type: 'bandpass', f0: 900, q: 1, peak: 0.25, a: 0.004, d: 0.2, dest: v.out });
    }

    function railgun(v) {
        noise(v, { type: 'highpass', f0: 2000, q: 0.7, peak: 0.34, a: 0.002, d: 0.048 });
        tone(v, { type: 'sine', f0: 90, peak: 0.5, a: 0.003, d: 0.18 });
        tone(v, { type: 'sawtooth', f0: 3000, f1: 200, sw: 0.09, peak: 0.3 * 0.4, a: 0.002, d: 0.09 });
    }

    function ion(v) {
        const bp = v.filter('bandpass', 1200, 6);
        const g = v.gain(1);
        v.env(g, 0.5, 0.004, 0.22);
        const osc = v.osc('square', 600);
        lfo(v, 'sine', 37, 300 * v.pitch, osc.frequency);
        osc.connect(bp);
        bp.connect(g);
        g.connect(v.out);
        v.start(osc, 0, 0.24);
    }

    function flak(v) {
        noise(v, { type: 'lowpass', f0: 1200, q: 0.7, peak: 0.4, a: 0.002, d: 0.098 });
        tone(v, { type: 'triangle', f0: 140, f1: 70, sw: 0.12, peak: 0.4, a: 0.002, d: 0.118 });
    }

    function missileLaunch(v) {
        noise(v, { type: 'bandpass', f0: 400, f1: 2500, sw: 0.6, q: 1, peak: 0.34, a: 0.03, d: 0.7 });
        tone(v, { type: 'sine', f0: 70, peak: 0.45, a: 0.004, d: 0.1 });
    }

    function mineDrop(v) {
        tone(v, { type: 'triangle', f0: 300, f1: 150, sw: 0.08, peak: 0.4, a: 0.002, d: 0.1 });
        noise(v, { type: 'highpass', f0: 3000, q: 0.7, peak: 0.3, a: 0.001, d: 0.01 });
    }

    // ---- impacts ----

    function explosionSmall(v) {
        noise(v, { type: 'lowpass', f0: 2400, f1: 300, sw: 0.5, q: 0.7, peak: 0.6, a: 0.003, d: 0.6 });
        tone(v, { type: 'sine', f0: 110, f1: 40, sw: 0.3, peak: 0.55, a: 0.004, d: 0.35 });
    }

    function explosionLarge(v) {
        noise(v, { type: 'lowpass', f0: 1200, f1: 150, sw: 1.6, q: 0.7, peak: 0.7, a: 0.004, d: 1.8 });
        // crackle: high-passed noise whose amplitude is chopped by a 12 Hz square
        const src = v.noise();
        const hp = v.filter('highpass', 3500, 0.7);
        const am = v.gain(0.5);
        const env = v.gain(1);
        v.env(env, 0.28, 0.01, 0.78);
        src.connect(hp);
        hp.connect(am);
        am.connect(env);
        env.connect(v.out);
        lfo(v, 'square', 12, 0.5, am.gain);
        v.start(src, 0, 0.8);
        const shape = v.shaper();
        shape.connect(v.out);
        tone(v, { type: 'sine', f0: 60, f1: 28, sw: 1.2, peak: 0.6, a: 0.01, d: 1.0, dest: shape });
    }

    function flyby(v) {
        noise(v, { type: 'bandpass', f0: 6100, f1: 360, sw: 0.21, q: 1.1, peak: 0.68, a: 0.065, d: 0.24 });
        tone(v, { type: 'sine', f0: 1020, f1: 135, sw: 0.19, peak: 0.12, a: 0.07, d: 0.18 });
        if (v.panner && Number.isFinite(v.endPan)) v.sweep(v.panner.pan, v.panner.pan.value, v.endPan, 0.18, 0, 'lin');
    }

    function shieldPulse(v) {
        tone(v, { type: 'sine', f0: 185, f1: 48, sw: 0.23, peak: 0.62, a: 0.008, d: 0.62 });
        tone(v, { type: 'triangle', f0: 140, f1: 1050, sw: 0.28, peak: 0.22, a: 0.045, d: 0.56 });
        noise(v, { type: 'bandpass', f0: 390, f1: 4200, sw: 0.31, q: 0.95, peak: 0.49, a: 0.028, d: 0.64 });
    }

    function shieldHit(v) {
        const mix = v.gain(0.5);
        const ring = v.gain(0);
        const bp = v.filter('bandpass', 1100, 3);
        const env = v.gain(1);
        v.env(env, 0.5, 0.003, 0.25);
        const a = v.osc('sine', 900);
        const b = v.osc('sine', 1350);
        a.connect(mix);
        b.connect(mix);
        mix.connect(ring);
        ring.connect(bp);
        bp.connect(env);
        env.connect(v.out);
        lfo(v, 'sine', 63, 1, ring.gain);
        v.start(a, 0, 0.3);
        v.start(b, 0, 0.3);
        noise(v, { type: 'highpass', f0: 4000, q: 0.7, peak: 0.3, a: 0.001, d: 0.04 });
    }

    function hullHit(v) {
        noise(v, { type: 'bandpass', f0: 700, q: 1.2, peak: 0.5, a: 0.002, d: 0.12 });
        tone(v, { type: 'square', f0: 85, peak: 0.3, a: 0.002, d: 0.08 });
        [523, 1187, 1739].forEach(function (f) {
            tone(v, { type: 'sine', f0: f, peak: 0.08, a: 0.002, d: 0.35 });
        });
    }

    function podScoop(v) {
        tone(v, { type: 'sine', f0: 500, f1: 1000, sw: 0.12, peak: 0.34, a: 0.005, d: 0.12 });
        tone(v, { type: 'triangle', f0: 1500, peak: 0.28, a: 0.004, d: 0.056, at: 0.08 });
    }

    function cruiseEngage(v) {
        const lp = lowpass(v, 400, 0.9);
        v.sweep(lp.frequency, 400, 3000, 0.8);
        const o = v.osc('sawtooth', 80);
        v.sweep(o.frequency, 80, 320, 0.8);
        const g = v.gain(1);
        v.env(g, 0.34, 0.5, 0.6);
        o.connect(g);
        g.connect(lp);
        v.start(o, 0, 1.1);
        noise(v, { type: 'bandpass', f0: 600, f1: 3000, sw: 1.0, q: 1, peak: 0.2, a: 0.5, d: 0.6 });
    }

    function cruiseDisengage(v) {
        const lp = lowpass(v, 3000, 0.9);
        v.sweep(lp.frequency, 3000, 400, 0.6);
        tone(v, { type: 'sawtooth', f0: 320, f1: 80, sw: 0.6, peak: 0.34, a: 0.02, d: 0.65, dest: lp });
    }

    function dockClamp(v) {
        [0, 0.18].forEach(function (at) {
            noise(v, { type: 'bandpass', f0: 1600, q: 8, peak: 0.5, a: 0.002, d: 0.088, at: at });
            tone(v, { type: 'square', f0: 120, peak: 0.3, a: 0.002, d: 0.048, at: at });
        });
        noise(v, { type: 'highpass', f0: 3000, q: 0.7, peak: 0.12, a: 0.05, d: 0.45, at: 0.25 });
    }

    function launch(v) {
        noise(v, { type: 'highpass', f0: 2000, q: 0.7, peak: 0.25, a: 0.02, d: 0.28 });
        const lp = lowpass(v, 600);
        tone(v, { type: 'sawtooth', f0: 60, f1: 160, sw: 0.9, peak: 0.4, a: 0.1, d: 0.85, dest: lp });
    }

    function afterburner(v) {
        noise(v, { type: 'bandpass', f0: 300, f1: 900, sw: 0.5, q: 0.9, peak: 0.45, a: 0.08, d: 0.4 });
    }

    // ---- engine and travel loops ----

    /* What the engine does at a throttle: a soft hum at rest, a steady push under way, a roar with the boost. In cruise it runs for
       minutes, so it steps back there. gain, cut, rate: level, low-pass and speed of the recording; syn: how much of the synthesised
       hum stays; hiss: the burning air of the boost. */
    function engineShape(p, recorded) {
        const t = unit(p.throttle), boost = !!p.boost, cruise = !boost && !!p.cruise;
        const w = Math.pow(t, 1.4);
        return {
            t: cruise ? 0.6 * t : t,
            boost: boost,
            syn: recorded ? 0.12 : (cruise ? 0.4 : 0.55),
            hiss: boost ? (recorded ? 0.11 : 0.18) : 0,
            gain: boost ? 1.35 : (cruise ? 0.22 + 0.08 * w : 0.22 + 0.27 * w),
            cut: boost ? 4800 : (cruise ? 240 + 380 * w : 240 + 760 * w),
            rate: boost ? 1.24 : (cruise ? 0.74 + 0.16 * t : 0.74 + 0.26 * t)
        };
    }

    function engineApply(v, p, instant) {
        const s = v.state, e = engineShape(p, !!s.rec), rate = 1 + 0.4 * e.t;
        // called every frame: nothing is scheduled while nothing changes
        const key = [Math.round(e.t * 50), e.boost, e.cut | 0, v.pitch, !!s.rec].join();
        if (key === s.key) return;
        s.key = key;
        const slow = e.boost ? 0.07 : 0.16;
        const set = instant ? function (param, value) { param.value = value; } : function (param, value) { ramp(v, param, value, slow); };
        set(s.o1.frequency, 46 * v.pitch * rate);
        set(s.o2.frequency, 46.7 * v.pitch * rate);
        set(s.lp.frequency, 300 + 900 * e.t);
        set(s.level.gain, 0.3 * e.syn);
        set(s.noiseGain.gain, 0.3 * e.t * e.syn);
        set(s.boostGain.gain, e.hiss);
        if (!s.rec) return;
        set(s.rec.gain.gain, e.gain * s.rec.level);
        set(s.rec.lp.frequency, e.cut);
        set(s.rec.src.playbackRate, e.rate * v.pitch);
    }

    /* The recorded engine under the hum. It fades in from nothing, whether it is there at the start or arrives later. */
    function engineAttach(v, rec) {
        const s = v.state;
        if (!s || s.rec) return;
        s.rec = { src: v.heldSample(rec), lp: v.filter('lowpass', 240, 0.5), gain: v.gain(MIN), level: rec.gain };
        s.rec.src.connect(s.rec.lp);
        s.rec.lp.connect(s.rec.gain);
        s.rec.gain.connect(v.out);
        v.start(s.rec.src, 0);
        engineApply(v, v.params, false);
    }

    function engineBuild(v, rec) {
        const s = v.state = {};
        s.o1 = v.osc('sawtooth', 46);
        s.o2 = v.osc('sawtooth', 46.7);
        s.lp = v.filter('lowpass', 300, 2);
        s.level = v.gain(0.3);
        s.o1.connect(s.level);
        s.o2.connect(s.level);
        s.level.connect(s.lp);
        s.lp.connect(v.out);
        const src = v.noise();
        const bp = v.filter('bandpass', 180, 0.7);
        s.noiseGain = v.gain(0);
        src.connect(bp);
        bp.connect(s.noiseGain);
        s.noiseGain.connect(v.out);
        const hp = v.filter('highpass', 900, 0.7);
        s.boostGain = v.gain(0);
        src.connect(hp);
        hp.connect(s.boostGain);
        s.boostGain.connect(v.out);
        engineApply(v, { throttle: 0, boost: 0 }, true);
        v.start(s.o1, 0);
        v.start(s.o2, 0);
        v.start(src, 0);
        if (rec) engineAttach(v, rec);
    }

    function engineUpdate(v, p) {
        if (v.state) engineApply(v, p || {}, false);
    }

    function jumpChargeBuild(v) {
        const lp = v.filter('lowpass', 440, 1);
        v.sweep(lp.frequency, 440, 3520, 3.0);
        const trem = v.gain(0.6);
        const out = v.gain(1);
        lp.connect(trem);
        trem.connect(out);
        out.connect(v.out);
        const tremOsc = lfo(v, 'sine', 6, 0.4, trem.gain);
        v.sweep(tremOsc.frequency, 6, 24, 3.0);
        const a = v.osc('sine', 110);
        v.sweep(a.frequency, 110, 880, 3.0);
        const ag = v.gain(0.4);
        a.connect(ag);
        ag.connect(lp);
        const b = v.osc('square', 55);
        v.sweep(b.frequency, 55, 440, 3.0, 0.15);
        const bg = v.gain(0.12);
        b.connect(bg);
        bg.connect(lp);
        v.start(a, 0);
        v.start(b, 0);
    }

    function noopUpdate() { /* this loop has no live parameters */ }

    function jump(v) {
        const lp = v.filter('lowpass', 8000, 0.8);
        v.sweep(lp.frequency, 8000, 200, 1.4);
        const ng = v.gain(1);
        v.env(ng, 0.6, 0.15, 1.3);
        const src = v.noise();
        src.connect(lp);
        lp.connect(ng);
        ng.connect(v.out);
        v.start(src, 0, 1.5);
        tone(v, { type: 'sine', f0: 880, f1: 40, sw: 1.2, peak: 0.5, a: 0.02, d: 1.3 });
        // reversed swell: rises for 0.3 s and is cut off
        const swell = v.osc('sawtooth', 150);
        v.sweep(swell.frequency, 150, 600, 0.3);
        const sg = v.gain(1);
        sg.gain.setValueAtTime(MIN, v.t0);
        sg.gain.exponentialRampToValueAtTime(0.3, v.t0 + 0.3);
        sg.gain.setValueAtTime(MIN, v.t0 + 0.305);
        swell.connect(sg);
        sg.connect(v.out);
        v.start(swell, 0, 0.32);
    }

    function jumpIn(v) {
        tone(v, { type: 'sine', f0: 40, f1: 400, sw: 0.5, peak: 0.55, a: 0.01, d: 0.6 });
        const lp = lowpass(v, 3000);
        noise(v, { type: 'lowpass', f0: 3000, q: 0.7, peak: 0.4, a: 0.003, d: 0.147, dest: lp });
    }

    // ---- alerts ----

    function alarmLoop(v) {
        const osc = v.osc('square', 770);
        lfo(v, 'square', 2, 110 * v.pitch, osc.frequency);
        const lp = lowpass(v, 3000);
        const g = v.gain(0.25);
        osc.connect(g);
        g.connect(lp);
        v.start(osc, 0);
    }

    function alarmOnce(v) {
        const osc = v.osc('square', 880);
        [660, 880, 660].forEach(function (f, i) {
            osc.frequency.setValueAtTime(f * v.pitch, v.t0 + 0.125 * (i + 1));
        });
        const lp = lowpass(v, 3000);
        const g = v.gain(1);
        hold(v, g, 0.25, 0.01, 0.46, 0.04);
        osc.connect(g);
        g.connect(lp);
        v.start(osc, 0, 0.5);
    }

    function siren(v) {
        const osc = v.osc('sine', 850);
        lfo(v, 'triangle', 2, 150 * v.pitch, osc.frequency);
        const g = v.gain(1);
        hold(v, g, 0.3, 0.05, 1.1, 0.1);
        osc.connect(g);
        g.connect(v.out);
        v.start(osc, 0, 1.2);
    }

    function missileLock(v) {
        const osc = v.osc('square', 1200);
        const g = v.gain(1);
        g.gain.setValueAtTime(MIN, v.t0);
        for (let i = 0; i < 3; i++) {
            g.gain.setValueAtTime(0.22, v.t0 + i * 0.1);
            g.gain.setValueAtTime(MIN, v.t0 + i * 0.1 + 0.05);
        }
        osc.connect(g);
        g.connect(v.out);
        v.start(osc, 0, 0.3);
    }

    function hailChime(v) {
        [[1046.5, 0, 0.12], [1318.5, 0.12, 0.12], [1568, 0.24, 0.26]].forEach(function (n) {
            tone(v, { type: 'sine', f0: n[0], peak: 0.36, a: 0.005, d: n[2] - 0.005, at: n[1] });
        });
    }

    // ---- interface ----

    function scanSweep(v) {
        const lp = lowpass(v, 4000);
        tone(v, { type: 'sine', f0: 400, f1: 2400, sw: 0.9, peak: 0.24, a: 0.05, d: 0.85, dest: lp });
        const osc = v.osc('triangle', 3000);
        const g = v.gain(1);
        g.gain.setValueAtTime(MIN, v.t0);
        for (let i = 0; i < 7; i++) {
            g.gain.setValueAtTime(0.1, v.t0 + i * 0.15);
            g.gain.setValueAtTime(MIN, v.t0 + i * 0.15 + 0.01);
        }
        osc.connect(g);
        g.connect(v.out);
        v.start(osc, 0, 1.0);
    }

    function scanLoop(v) {
        const osc = v.osc('sine', 1200);
        const am = v.gain(0.5);
        const g = v.gain(0.08);
        osc.connect(am);
        am.connect(g);
        g.connect(v.out);
        lfo(v, 'sine', 3, 0.5, am.gain);
        v.start(osc, 0);
    }

    function message(v) {
        tone(v, { type: 'sine', f0: 1500, peak: 0.3, a: 0.004, d: 0.056 });
        tone(v, { type: 'sine', f0: 2000, peak: 0.3, a: 0.004, d: 0.056, at: 0.07 });
    }

    function buy(v) {
        tone(v, { type: 'sine', f0: 660, f1: 990, sw: 0.08, peak: 0.34, a: 0.004, d: 0.1 });
        tone(v, { type: 'triangle', f0: 1320, peak: 0.26, a: 0.004, d: 0.076, at: 0.05 });
    }

    function sell(v) {
        tone(v, { type: 'triangle', f0: 990, peak: 0.34, a: 0.004, d: 0.066 });
        tone(v, { type: 'triangle', f0: 1480, peak: 0.34, a: 0.004, d: 0.066, at: 0.07 });
        noise(v, { type: 'highpass', f0: 5000, q: 0.7, peak: 0.12, a: 0.001, d: 0.015, at: 0.07 });
    }

    function error(v) {
        const lp = lowpass(v, 1500);
        tone(v, { type: 'square', f0: 220, peak: 0.3, a: 0.004, d: 0.096, dest: lp });
        tone(v, { type: 'square', f0: 165, peak: 0.3, a: 0.004, d: 0.096, at: 0.1, dest: lp });
    }

    function click(v) {
        noise(v, { type: 'highpass', f0: 3000, q: 0.7, peak: 0.4, a: 0.001, d: 0.011 });
        tone(v, { type: 'sine', f0: 1800, peak: 0.3, a: 0.001, d: 0.009 });
    }

    function hover(v) {
        tone(v, { type: 'sine', f0: 2400, peak: 0.15, a: 0.004, d: 0.016 });
    }

    function tab(v) {
        tone(v, { type: 'triangle', f0: 1200, f1: 1500, sw: 0.05, peak: 0.3, a: 0.003, d: 0.05 });
    }

    function levelUp(v) {
        [523, 659, 784, 1046].forEach(function (f, i) {
            const last = i === 3;
            tone(v, { type: 'triangle', f0: f, peak: 0.34, a: 0.005, d: (last ? 0.4 : 0.09) - 0.005, at: i * 0.07 });
        });
        // the 0.25 s delay echo of the last note, scheduled as a second quieter note
        tone(v, { type: 'triangle', f0: 1046, peak: 0.12, a: 0.005, d: 0.3, at: 3 * 0.07 + 0.25 });
    }

    function missionAccept(v) {
        tone(v, { type: 'sine', f0: 784, peak: 0.32, a: 0.004, d: 0.096 });
        tone(v, { type: 'sine', f0: 1175, peak: 0.32, a: 0.004, d: 0.096, at: 0.1 });
    }

    function missionComplete(v) {
        const lp = lowpass(v, 2500);
        [523, 659, 784, 1046].forEach(function (f, i) {
            tone(v, { type: 'square', f0: f, peak: 0.2, a: 0.004, d: 0.24, at: i * 0.1, dest: lp });
        });
        tone(v, { type: 'sine', f0: 2093, peak: 0.12, a: 0.01, d: 0.4, at: 0.3 });
    }

    function missionFail(v) {
        [392, 311, 262].forEach(function (f, i) {
            tone(v, { type: 'triangle', f0: f, peak: 0.34, a: 0.01, d: 0.14, at: i * 0.15 });
        });
    }

    // ---- signals, mining, dice, crew, legends ----

    /* Struck metal or glass: a root and two partials that die sooner, as in a real bell. */
    function bell(v, f, peak, d, at, dest) {
        tone(v, { type: 'sine', f0: f, peak: peak, a: 0.003, d: d, at: at, dest: dest });
        tone(v, { type: 'sine', f0: f * 2.76, peak: peak * 0.34, a: 0.002, d: d * 0.45, at: at, dest: dest });
        tone(v, { type: 'sine', f0: f * 5.4, peak: peak * 0.12, a: 0.001, d: d * 0.2, at: at, dest: dest });
    }

    /* Something calls out of the dark: a pad that opens, air over it, and three far bells that leave the question open. */
    function signalOpen(v) {
        const lp = lowpass(v, 260, 1.2);
        v.sweep(lp.frequency, 260, 1700, 0.75);
        v.sweep(lp.frequency, 1700, 420, 0.7, 0.8);
        tone(v, { type: 'triangle', f0: 146.8, peak: 0.34, a: 0.55, d: 0.95, dest: lp });
        tone(v, { type: 'sawtooth', f0: 220.6, peak: 0.12, a: 0.6, d: 0.85, dest: lp });
        noise(v, { type: 'bandpass', f0: 900, f1: 3400, sw: 0.9, q: 2.2, peak: 0.1, a: 0.5, d: 0.7 });
        bell(v, 587.3, 0.3, 0.7, 0.12);
        bell(v, 880, 0.26, 0.7, 0.36);
        bell(v, 1318.5, 0.2, 0.85, 0.62);
    }

    /* Luck: a warm chord strummed upwards that keeps ringing, with a little light on top. */
    function signalGood(v) {
        [392, 493.9, 587.3, 784].forEach(function (f, i) {
            const at = i * 0.055;
            tone(v, { type: 'triangle', f0: f, peak: 0.2, a: 0.004, d: 0.55 + i * 0.09, at: at });
            tone(v, { type: 'sine', f0: f * 2, peak: 0.07, a: 0.003, d: 0.28, at: at });
        });
        tone(v, { type: 'sine', f0: 196, peak: 0.2, a: 0.02, d: 0.7 });
        bell(v, 1568, 0.13, 0.6, 0.3);
        noise(v, { type: 'highpass', f0: 6500, q: 0.7, peak: 0.045, a: 0.12, d: 0.4, at: 0.2 });
    }

    /* Trouble: two low steps down with a tritone between them, the floor drops away and rumbles. */
    function signalBad(v) {
        const lp = lowpass(v, 1400, 1);
        v.sweep(lp.frequency, 1400, 320, 0.9);
        tone(v, { type: 'sawtooth', f0: 311.1, f1: 293.7, sw: 0.26, peak: 0.2, a: 0.006, d: 0.3, dest: lp });
        tone(v, { type: 'triangle', f0: 220, f1: 207.7, sw: 0.26, peak: 0.24, a: 0.006, d: 0.3, dest: lp });
        tone(v, { type: 'sawtooth', f0: 220, f1: 196, sw: 0.5, peak: 0.22, a: 0.01, d: 0.62, at: 0.27, dest: lp });
        tone(v, { type: 'triangle', f0: 155.6, f1: 138.6, sw: 0.5, peak: 0.26, a: 0.01, d: 0.62, at: 0.27, dest: lp });
        tone(v, { type: 'sine', f0: 105, f1: 46, sw: 0.5, peak: 0.46, a: 0.008, d: 0.6, at: 0.27 });
        noise(v, { type: 'lowpass', f0: 520, f1: 130, sw: 0.6, q: 0.8, peak: 0.3, a: 0.02, d: 0.6, at: 0.27 });
    }

    /* The cutting beam: it strikes, then grinds with a slow heavy beat, lower and rougher than a combat laser. */
    function miningLaser(v) {
        tone(v, { type: 'sine', f0: 1900, f1: 420, sw: 0.07, peak: 0.26, a: 0.002, d: 0.09 });
        const bp = v.filter('bandpass', 760, 2.4);
        v.sweep(bp.frequency, 1500, 700, 0.12);
        const am = v.gain(0.62);
        const g = v.gain(1);
        hold(v, g, 0.5, 0.02, 0.36, 0.18);
        const a = v.osc('sawtooth', 110);
        const b = v.osc('sawtooth', 164.2);
        a.connect(bp);
        b.connect(bp);
        bp.connect(am);
        am.connect(g);
        g.connect(v.out);
        lfo(v, 'triangle', 27, 0.36, am.gain);
        v.start(a, 0);
        v.start(b, 0);
        noise(v, { type: 'bandpass', f0: 3200, q: 1.8, peak: 0.13, a: 0.03, d: 0.45 });
    }

    /* The same beam for as long as the trigger is held: it strikes once and then grinds on. */
    function miningGrind(v) {
        const s = v.state = {};
        tone(v, { type: 'sine', f0: 1900, f1: 420, sw: 0.07, peak: 0.26, a: 0.002, d: 0.09 });
        const bp = v.filter('bandpass', 760, 2.4);
        const am = v.gain(0.62);
        s.synth = v.gain(0.42);
        const a = v.osc('sawtooth', 110);
        const b = v.osc('sawtooth', 164.2);
        a.connect(bp);
        b.connect(bp);
        bp.connect(am);
        am.connect(s.synth);
        s.synth.connect(v.out);
        lfo(v, 'triangle', 27, 0.36, am.gain);
        lfo(v, 'sine', 0.7, 60, bp.frequency);
        v.start(a, 0);
        v.start(b, 0);
    }

    /* The recorded beam. A slow drift of a percent keeps the repeated stretch from being heard as one. */
    function miningRecorded(v, rec, late) {
        const src = v.heldSample(rec), g = v.gain(rec.gain);
        lfo(v, 'sine', 0.31, 0.012, src.playbackRate);
        src.connect(g);
        g.connect(v.out);
        if (late) {
            const t = v.ctx.currentTime;
            g.gain.setValueAtTime(MIN, t);
            g.gain.exponentialRampToValueAtTime(rec.gain, t + 0.25);
            v.state.synth.gain.setTargetAtTime(0, t, 0.08);
        }
        v.start(src, 0);
    }

    function miningHold(v, rec) {
        if (rec) miningRecorded(v, rec, false); else miningGrind(v);
    }

    function miningAttach(v, rec) {
        if (v.state && v.state.synth) miningRecorded(v, rec, true);
    }

    /* A splinter off the rock, ten times a second while the beam works: short, dry and never twice the same. */
    function miningHit(v) {
        const k = v.vary(0.14);
        noise(v, { type: 'bandpass', f0: 2300 * k * v.pitch, q: 1.6, peak: 0.36, a: 0.001, d: 0.05 });
        tone(v, { type: 'triangle', f0: 540 * k, f1: 300 * k, sw: 0.04, peak: 0.2, a: 0.001, d: 0.055 });
        tone(v, { type: 'sine', f0: 1860 * k, peak: 0.05, a: 0.001, d: 0.09 });
        noise(v, { type: 'highpass', f0: 5200, q: 0.7, peak: 0.08, a: 0.001, d: 0.03, at: 0.035 * v.vary(0.43) });
    }

    /* The rock gives way: a dry snap, the body of it breaking, and the pieces that come loose after it. */
    function miningCrack(v) {
        noise(v, { type: 'highpass', f0: 2600, q: 0.7, peak: 0.5, a: 0.001, d: 0.03 });
        noise(v, { type: 'lowpass', f0: 3400 * v.pitch, f1: 260 * v.pitch, sw: 0.4, q: 0.9, peak: 0.55, a: 0.003, d: 0.46, at: 0.012 });
        tone(v, { type: 'sine', f0: 138, f1: 44, sw: 0.28, peak: 0.55, a: 0.003, d: 0.36, at: 0.01 });
        tone(v, { type: 'square', f0: 92, f1: 60, sw: 0.1, peak: 0.14, a: 0.002, d: 0.12, at: 0.01 });
        [[0.16, 1900, 0.26], [0.25, 2700, 0.2], [0.31, 1450, 0.22], [0.43, 2300, 0.15], [0.52, 1700, 0.13], [0.67, 2500, 0.08], [0.78, 1500, 0.06]].forEach(function (p) {
            const k = v.vary(0.12);
            const at = p[0] * v.vary(0.08);
            noise(v, { type: 'bandpass', f0: p[1] * k * v.pitch, q: 3, peak: p[2], a: 0.001, d: 0.045, at: at });
            tone(v, { type: 'triangle', f0: p[1] * 0.24 * k, f1: p[1] * 0.15 * k, sw: 0.04, peak: p[2] * 0.55, a: 0.001, d: 0.05, at: at });
        });
    }

    /* The fuse of a rock that will blow (1.6 s): ticks that come faster and climb, so that nobody has to read the warning. */
    function miningWarn(v) {
        const lp = lowpass(v, 3600);
        [0, 0.3, 0.56, 0.78, 0.96, 1.1, 1.21, 1.3, 1.37, 1.43].forEach(function (at, i) {
            const f = 740 * Math.pow(1.055, i);
            tone(v, { type: 'square', f0: f, peak: 0.34, a: 0.002, d: 0.085, at: at, dest: lp });
            tone(v, { type: 'sine', f0: f * 2, peak: 0.16, a: 0.002, d: 0.06, at: at });
        });
        noise(v, { type: 'bandpass', f0: 1200, f1: 5200, sw: 1.45, q: 1.4, peak: 0.11, a: 1.3, d: 0.2 });
    }

    /* Six bones on wood: a rattle in the cup, the throw, and bounces that shorten until the last die lies still. */
    function diceRoll(v) {
        function knock(at, level, body) {
            const k = v.vary(0.16);
            noise(v, { type: 'bandpass', f0: 2500 * k, q: 4, peak: level, a: 0.001, d: 0.016, at: at });
            tone(v, { type: 'triangle', f0: 980 * k, f1: 640 * k, sw: 0.015, peak: level * 0.75, a: 0.001, d: 0.024, at: at });
            if (body) tone(v, { type: 'sine', f0: 190 * k, f1: 120 * k, sw: 0.04, peak: level * 0.7, a: 0.002, d: 0.06, at: at });
        }
        [0, 0.045, 0.082, 0.13, 0.168, 0.215, 0.25].forEach(function (at, i) { knock(at * v.vary(0.04), 0.2 + (i % 3) * 0.05, false); });
        [[0.36, 0.44], [0.4, 0.3], [0.455, 0.36], [0.52, 0.28], [0.56, 0.2], [0.63, 0.22], [0.68, 0.14], [0.745, 0.15], [0.79, 0.1], [0.825, 0.07], [0.85, 0.05]].forEach(function (p) {
            knock(p[0] * v.vary(0.015), p[1], true);
        });
    }

    /* Coins across the table: a handful of small rings that tumble over each other, and a short happy rise under them. */
    function diceWin(v) {
        [[0, 2093], [0.07, 2637], [0.11, 2349], [0.19, 3136], [0.24, 2794], [0.33, 3520], [0.41, 3136]].forEach(function (n, i) {
            bell(v, n[1] * v.vary(0.02), i === 5 ? 0.16 : 0.12, 0.2 + (i === 5 ? 0.22 : 0), n[0]);
        });
        [523.3, 659.3, 1046.5].forEach(function (f, i) {
            tone(v, { type: 'triangle', f0: f, peak: 0.24, a: 0.004, d: i === 2 ? 0.45 : 0.11, at: i * 0.11 });
        });
    }

    /* The table shrugs: three muted steps down, the last one sagging. Meant to make the player grin, not to scold. */
    function diceLose(v) {
        const lp = lowpass(v, 900, 3);
        [[0, 293.7, 288, 0.15], [0.17, 277.2, 271, 0.15], [0.34, 261.6, 208, 0.38]].forEach(function (n) {
            v.sweep(lp.frequency, 420, 1300, 0.05, n[0]);
            v.sweep(lp.frequency, 1300, 420, n[3] - 0.06, n[0] + 0.055);
            tone(v, { type: 'sawtooth', f0: n[1], f1: n[2], sw: n[3], peak: 0.22, a: 0.012, d: n[3], at: n[0], dest: lp });
            tone(v, { type: 'triangle', f0: n[1] / 2, f1: n[2] / 2, sw: n[3], peak: 0.2, a: 0.012, d: n[3], at: n[0] });
        });
    }

    /* Piped aboard: the low, the high and the falling note of a bosun's whistle over a warm open fifth. */
    function crewJoin(v) {
        const osc = v.osc('sine', 1480);
        const over = v.osc('sine', 2960);
        [osc, over].forEach(function (o, i) {
            const m = i + 1;
            v.sweep(o.frequency, 1480 * m, 1500 * m, 0.2);
            v.sweep(o.frequency, 1500 * m, 2090 * m, 0.05, 0.2);
            v.sweep(o.frequency, 2090 * m, 2110 * m, 0.36, 0.25);
            v.sweep(o.frequency, 2110 * m, 1400 * m, 0.2, 0.61);
        });
        lfo(v, 'sine', 26, 16 * v.pitch, osc.frequency);
        const g = v.gain(1);
        hold(v, g, 0.13, 0.03, 0.62, 0.22);
        const soft = v.gain(0.16);
        osc.connect(g);
        over.connect(soft);
        soft.connect(g);
        g.connect(v.out);
        v.start(osc, 0, 0.88);
        v.start(over, 0, 0.88);
        noise(v, { type: 'bandpass', f0: 2100, q: 5, peak: 0.05, a: 0.03, d: 0.75 });
        [196, 293.7, 392].forEach(function (f, i) {
            tone(v, { type: 'triangle', f0: f, peak: 0.16, a: 0.03, d: 0.75, at: 0.22 + i * 0.03 });
        });
    }

    /* She is here: a blow, a horn out of the depths that opens and closes, and two thin notes that do not belong together. */
    function legendAppear(v) {
        tone(v, { type: 'sine', f0: 84, f1: 30, sw: 0.9, peak: 0.6, a: 0.004, d: 1.3 });
        noise(v, { type: 'lowpass', f0: 900, f1: 90, sw: 1.1, q: 0.8, peak: 0.42, a: 0.004, d: 1.2 });
        const lp = v.filter('lowpass', 110, 2.6);
        v.sweep(lp.frequency, 110, 1150, 1.15, 0.12);
        v.sweep(lp.frequency, 1150, 140, 1.5, 1.3);
        const shape = v.shaper();
        const horn = v.gain(1);
        hold(v, horn, 0.34, 0.5, 1.7, 1.1);
        lp.connect(shape);
        shape.connect(horn);
        horn.connect(v.out);
        [[55, 0.3], [55.5, 0.3], [82.6, 0.2], [110.3, 0.12]].forEach(function (p) {
            const o = v.osc('sawtooth', p[0]);
            v.sweep(o.frequency, p[0] * 0.94, p[0], 0.5);
            const g = v.gain(p[1]);
            o.connect(g);
            g.connect(lp);
            v.start(o, 0, 2.85);
        });
        const trem = v.gain(0.6);
        trem.connect(v.out);
        lfo(v, 'sine', 5.5, 0.4, trem.gain);
        tone(v, { type: 'sine', f0: 622.3, peak: 0.075, a: 0.9, d: 1.5, at: 0.35, dest: trem });
        tone(v, { type: 'sine', f0: 659.3, peak: 0.065, a: 1.0, d: 1.35, at: 0.4, dest: trem });
        noise(v, { type: 'bandpass', f0: 240, q: 7, peak: 0.3, a: 0.003, d: 0.5, at: 0.01 });
    }

    /* Two long phrases of something very large and in no hurry; each comes back once, softer, from far away. */
    function whaleSong(v) {
        const lp = lowpass(v, 1500);
        function phrase(at, level, bend) {
            const d = bend.reduce(function (sum, b) { return sum + b[2]; }, 0);
            const g = v.gain(1);
            v.env(g, level, d * 0.35, d * 0.65, at);
            [1, 2, 3.02].forEach(function (m, i) {
                const o = v.osc(i ? 'sine' : 'triangle', bend[0][0] * m);
                let t = at;
                bend.forEach(function (b) { v.sweep(o.frequency, b[0] * m, b[1] * m, b[2] - 0.001, t); t += b[2]; });
                lfo(v, 'sine', 4.6, 3.4 * m * v.pitch, o.frequency);
                const k = v.gain([0.7, 0.3, 0.13][i]);
                o.connect(k);
                k.connect(g);
                v.start(o, at, at + d + 0.03);
            });
            g.connect(lp);
        }
        const first = [[165, 392, 0.55], [392, 330, 0.5]];
        const second = [[330, 247, 0.4], [247, 494, 0.35], [494, 196, 0.6]];
        phrase(0, 0.5, first);
        phrase(0.42, 0.14, first);
        phrase(1.25, 0.46, second);
        phrase(1.72, 0.12, second);
        noise(v, { type: 'bandpass', f0: 420, f1: 180, sw: 2.8, q: 1.1, peak: 0.07, a: 1.2, d: 1.9 });
    }

    /* The ship takes the helm: two calm steps up and a hum that settles in under them. */
    function autopilotOn(v) {
        const lp = lowpass(v, 300, 0.9);
        v.sweep(lp.frequency, 300, 1100, 0.3);
        tone(v, { type: 'sawtooth', f0: 110, f1: 165, sw: 0.28, peak: 0.16, a: 0.12, d: 0.4, dest: lp });
        tone(v, { type: 'sine', f0: 587.3, peak: 0.26, a: 0.006, d: 0.14 });
        tone(v, { type: 'sine', f0: 880, peak: 0.28, a: 0.006, d: 0.34, at: 0.13 });
        tone(v, { type: 'triangle', f0: 1760, peak: 0.05, a: 0.006, d: 0.2, at: 0.13 });
    }

    /* Done: the stamp comes down on the papers and the till rings once. */
    function deal(v) {
        tone(v, { type: 'triangle', f0: 210, f1: 96, sw: 0.06, peak: 0.46, a: 0.002, d: 0.1 });
        noise(v, { type: 'lowpass', f0: 1500, q: 0.8, peak: 0.34, a: 0.001, d: 0.045 });
        noise(v, { type: 'highpass', f0: 4200, q: 0.7, peak: 0.1, a: 0.015, d: 0.05, at: 0.08 });
        bell(v, 1318.5, 0.18, 0.2, 0.15);
        bell(v, 1975.5, 0.22, 0.4, 0.21);
    }

    // ---- table ----

    // held: the form of a one-shot that sounds for as long as it is held. attach(v, recording): puts the recorded sound under a running loop.
    function one(bus, dur, build, held) {
        const row = { bus: bus, dur: dur, loop: false, build: build };
        if (held) row.held = held;
        return Object.freeze(row);
    }
    function loop(bus, build, update, attach) {
        return Object.freeze({ bus: bus, dur: Infinity, loop: true, build: build, update: update, attach: attach });
    }

    const RECIPES = Object.freeze({
        laser_pulse: one('weapons', 0.15, function (v) { laserPulse(v, 1, 1); }),
        laser_beam: one('weapons', 0.35, laserBeam),
        plasma: one('weapons', 0.30, plasma),
        railgun: one('weapons', 0.25, railgun),
        ion: one('weapons', 0.24, ion),
        flak: one('weapons', 0.15, flak),
        point_defence: one('weapons', 0.10, function (v) { laserPulse(v, 1.6, 0.5); }),
        flyby: one('weapons', 0.32, flyby),
        shield_pulse: one('impacts', 0.72, shieldPulse),
        missile_launch: one('weapons', 0.75, missileLaunch),
        mine_drop: one('weapons', 0.12, mineDrop),
        explosion_small: one('impacts', 0.70, explosionSmall),
        explosion_large: one('impacts', 2.00, explosionLarge),
        shield_hit: one('impacts', 0.30, shieldHit),
        hull_hit: one('impacts', 0.40, hullHit),
        pod_scoop: one('impacts', 0.22, podScoop),
        engine: loop('engine', engineBuild, engineUpdate, engineAttach),
        cruise_engage: one('impacts', 1.10, cruiseEngage),
        cruise_disengage: one('impacts', 0.70, cruiseDisengage),
        jump_charge: loop('alerts', jumpChargeBuild, noopUpdate),
        jump: one('alerts', 1.60, jump),
        jump_in: one('alerts', 0.70, jumpIn),
        dock_clamp: one('impacts', 0.80, dockClamp),
        launch: one('impacts', 1.00, launch),
        afterburner: one('engine', 0.50, afterburner),
        alarm: loop('alerts', alarmLoop, noopUpdate),
        alarm_once: one('alerts', 0.50, alarmOnce),
        siren: one('alerts', 1.20, siren),
        missile_lock: one('alerts', 0.30, missileLock),
        hail_chime: one('alerts', 0.55, hailChime),
        scan_sweep: one('ui', 1.00, scanSweep),
        scan: loop('ui', scanLoop, noopUpdate),
        beam: loop('weapons', beamLoop, function (v, p) {
            if (v.state) ramp(v, v.state.bp.frequency, 1800 + 600 * unit((p || {}).throttle));
        }),
        message: one('ui', 0.14, message),
        buy: one('ui', 0.18, buy),
        sell: one('ui', 0.20, sell),
        error: one('ui', 0.25, error),
        click: one('ui', 0.03, click),
        hover: one('ui', 0.03, hover),
        tab: one('ui', 0.06, tab),
        level_up: one('ui', 0.80, levelUp),
        mission_accept: one('ui', 0.22, missionAccept),
        mission_complete: one('ui', 0.70, missionComplete),
        mission_fail: one('ui', 0.50, missionFail),
        signal_open: one('alerts', 1.55, signalOpen),
        signal_good: one('alerts', 1.05, signalGood),
        signal_bad: one('alerts', 0.95, signalBad),
        mining_laser: one('weapons', 0.55, miningLaser, loop('weapons', miningHold, noopUpdate, miningAttach)),
        mining_hit: one('impacts', 0.12, miningHit),
        mining_crack: one('impacts', 0.95, miningCrack),
        mining_warn: one('alerts', 1.55, miningWarn),
        dice_roll: one('ui', 0.95, diceRoll),
        dice_win: one('ui', 0.80, diceWin),
        dice_lose: one('ui', 0.80, diceLose),
        crew_join: one('ui', 1.10, crewJoin),
        legend_appear: one('alerts', 3.00, legendAppear),
        whale_song: one('ui', 3.20, whaleSong),
        autopilot_on: one('ui', 0.55, autopilotOn),
        deal: one('ui', 0.65, deal)
    });

    ST.sfxRecipes = { RECIPES: RECIPES };
})(typeof window !== 'undefined' ? window : globalThis);
