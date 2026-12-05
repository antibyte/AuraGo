/* AuraSaga audio-ambience: ambience beds with timed events and crossfades; filtered noise, never raw. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const FADE_S = 1.5;
    const NOISE_SECONDS = 4;
    const MIN_GAP = 0.5;        // at most 2 events per second
    const KINDS = ['drip', 'gust', 'creak'];
    const COLORS = ['white', 'pink', 'brown'];
    const FILTERS = ['lowpass', 'highpass', 'bandpass'];

    // The three built-in beds. level scales the whole bed, layer gains are relative to it.
    const BEDS = {
        water: { level: 0.5, layers: [
            { noise: 'brown', filter: { type: 'lowpass', hz: 500, q: 0.5 }, lfo: { hz: 0.11, depth: 0.5 }, gain: 0.5 },
            { noise: 'pink', filter: { type: 'bandpass', hz: 1400, q: 0.6 }, lfo: { hz: 0.19, depth: 0.6 }, gain: 0.1 }],
            events: { gap: [4, 11], kind: 'drip' } },
        wind: { level: 0.45, layers: [
            { noise: 'pink', filter: { type: 'bandpass', hz: 380, q: 0.7 }, lfo: { hz: 0.07, depth: 0.7 }, gain: 0.45 },
            { noise: 'brown', filter: { type: 'lowpass', hz: 250, q: 0.5 }, lfo: { hz: 0.05, depth: 0.4 }, gain: 0.4 }],
            events: { gap: [9, 20], kind: 'gust' } },
        room: { level: 0.3, layers: [
            { noise: 'brown', filter: { type: 'lowpass', hz: 180, q: 0.5 }, lfo: null, gain: 0.5 },
            { noise: 'pink', filter: { type: 'bandpass', hz: 700, q: 0.4 }, lfo: { hz: 0.03, depth: 0.3 }, gain: 0.05 }],
            events: { gap: [14, 34], kind: 'creak' } }
    };

    // Timed events, one table per kind. Levels are relative to the bed.
    const EVENTS = {
        drip:  { hz: [1100, 2200], fall: 0.72, level: 0.22, attack: 0.008, release: 0.16, lp: 2600 },
        gust:  { hz: [300, 520], to: 1.9, level: 0.5, attack: 1.7, hold: 0.5, release: 2.3, q: 0.7 },
        creak: { hz: [85, 125], fall: 0.78, level: 0.16, attack: 0.18, release: 0.55, lp: 280, spread: 6 }
    };

    function own(o, k) { return Object.prototype.hasOwnProperty.call(o, k); }
    function obj(v) { return v && typeof v === 'object' && !Array.isArray(v) ? v : {}; }
    function num(v, lo, hi, def) { return SG.audioSynth.num(v, lo, hi, def); }

    // Clamps a bed object that came from data. Gain 0..1, 20..12000 Hz, at most 2 events per second.
    function clean(raw) {
        const b = obj(raw);
        if (!Array.isArray(b.layers)) return null;
        const layers = b.layers.slice(0, 6).map(function (l) {
            const s = obj(l);
            const f = obj(s.filter);
            const lfo = s.lfo && typeof s.lfo === 'object' ? { hz: num(s.lfo.hz, 0.01, 4, 0.1), depth: num(s.lfo.depth, 0, 1, 0.3) } : null;
            return {
                noise: COLORS.indexOf(s.noise) >= 0 ? s.noise : 'pink',
                filter: { type: FILTERS.indexOf(f.type) >= 0 ? f.type : 'lowpass', hz: num(f.hz, 20, 12000, 800), q: num(f.q, 0.1, 12, 0.7) },
                lfo: lfo, gain: num(s.gain, 0, 1, 0.3)
            };
        });
        if (!layers.length) return null;
        const e = obj(b.events);
        let events = null;
        if (KINDS.indexOf(e.kind) >= 0 && Array.isArray(e.gap)) {
            const lo = num(e.gap[0], MIN_GAP, 120, 6);
            events = { gap: [lo, num(e.gap[1], lo, 120, lo * 2)], kind: e.kind };
        }
        return { level: num(b.level, 0, 1, 0.4), layers: layers, events: events };
    }

    // id -> bed or null. A story alias is a built-in id, { base, level } or a whole bed. Unknown ids give null (silence).
    function resolve(id, pack) {
        if (typeof id !== 'string') return null;
        const map = obj(pack && pack.story ? pack.story.ambiences : null);
        if (own(map, id)) {
            const v = map[id];
            if (typeof v === 'string') return own(BEDS, v) ? clean(BEDS[v]) : null;
            if (v && typeof v === 'object' && typeof v.base === 'string') {
                if (!own(BEDS, v.base)) return null;
                const c = clean(BEDS[v.base]);
                if (v.level !== undefined) c.level = num(v.level, 0, 1, c.level);
                return c;
            }
            return clean(v);
        }
        return own(BEDS, id) ? clean(BEDS[id]) : null;
    }

    function create(audio) {
        let wanted = null;       // { id, bed } kept until the context exists
        let current = null;      // { id, gain, sources, timer }
        let canRun = true;
        let disposed = false;
        const timers = [];

        function ctx() { return audio.ctx(); }
        function ready() { return !disposed && !!ctx() && !!audio.bus('ambience'); }
        function r() { return SG.kit.random(); }

        function later(ms, fn) {
            const cancel = SG.kit.clock.after(ms, function () {
                const i = timers.indexOf(cancel);
                if (i >= 0) timers.splice(i, 1);
                fn();
            });
            timers.push(cancel);
            return cancel;
        }

        function fireEvent(cur, kind) {
            const c = ctx();
            const spec = EVENTS[kind];
            if (!c || !spec) return;
            const t = c.currentTime + 0.03;
            const hz = spec.hz[0] + r() * (spec.hz[1] - spec.hz[0]);
            if (kind === 'gust') {
                const src = c.createBufferSource();
                src.buffer = SG.audioSynth.noise(c, NOISE_SECONDS, 'pink', 11);
                src.loop = true;
                const bq = c.createBiquadFilter();
                bq.type = 'bandpass';
                bq.Q.value = spec.q;
                const dur = spec.attack + spec.hold + spec.release;
                bq.frequency.setValueAtTime(hz, t);
                bq.frequency.exponentialRampToValueAtTime(hz * spec.to, t + dur * 0.55);
                bq.frequency.exponentialRampToValueAtTime(hz * 1.1, t + dur);
                const env = c.createGain();
                const end = SG.audioSynth.envelope(env.gain, t, spec.level * (0.7 + r() * 0.5), spec.attack, spec.hold, spec.release);
                src.connect(bq);
                bq.connect(env);
                env.connect(cur.gain);
                src.start(t, r() * 2);
                src.stop(end + 0.05);
                src.onended = function () { try { env.disconnect(); } catch (err) { /* gone */ } };
                return;
            }
            const lvl = spec.level * (0.7 + r() * 0.6);
            SG.audioSynth.note(c, cur.gain, t, { wave: kind === 'creak' ? 'triangle' : 'sine', hz: hz, to: hz * spec.fall, level: lvl,
                attack: spec.attack, release: spec.release * (0.8 + r() * 0.5), lp: spec.lp });
            if (spec.spread) {
                SG.audioSynth.note(c, cur.gain, t + 0.02, { wave: 'triangle', hz: hz * 1.5, to: hz * 1.5 * spec.fall, level: lvl * 0.5,
                    attack: spec.attack, release: spec.release * 0.7, lp: spec.lp });
            }
        }

        function armEvents(cur) {
            const ev = cur.bed.events;
            if (!ev || cur.dead) return;
            const gap = ev.gap[0] + r() * (ev.gap[1] - ev.gap[0]);
            cur.timer = later(gap * 1000, function () {
                cur.timer = null;
                if (cur.dead) return;
                if (canRun && ready() && audio.live()) fireEvent(cur, ev.kind);
                armEvents(cur);
            });
        }

        function build(id, bed) {
            const c = ctx();
            const t = c.currentTime;
            const g = c.createGain();
            g.gain.setValueAtTime(0, t);
            g.gain.linearRampToValueAtTime(bed.level, t + FADE_S);
            g.connect(audio.bus('ambience'));
            const sources = [];
            bed.layers.forEach(function (l, i) {
                const src = c.createBufferSource();
                src.buffer = SG.audioSynth.noise(c, NOISE_SECONDS, l.noise, 31 + i);
                src.loop = true;
                const bq = c.createBiquadFilter();
                bq.type = l.filter.type;
                bq.frequency.value = l.filter.hz;
                bq.Q.value = l.filter.q;
                const lg = c.createGain();
                const depth = l.lfo ? l.lfo.depth : 0;
                lg.gain.value = l.gain * (1 - depth / 2);
                src.connect(bq);
                bq.connect(lg);
                lg.connect(g);
                src.start(t, r() * 2);
                sources.push(src);
                if (l.lfo) {
                    const lfo = c.createOscillator();
                    lfo.type = 'sine';
                    lfo.frequency.value = l.lfo.hz * (0.9 + r() * 0.2);
                    const amt = c.createGain();
                    amt.gain.value = l.gain * depth / 2;
                    lfo.connect(amt);
                    amt.connect(lg.gain);
                    lfo.start(t);
                    sources.push(lfo);
                }
            });
            const cur = { id: id, bed: bed, gain: g, sources: sources, timer: null, dead: false };
            armEvents(cur);
            return cur;
        }

        // Old bed: falls over the crossfade, then its sources stop. The new bed has started before that.
        function retire(cur) {
            const c = ctx();
            cur.dead = true;
            if (cur.timer) { cur.timer(); cur.timer = null; }
            if (!c) return;
            const t = c.currentTime;
            cur.gain.gain.cancelScheduledValues(t);
            // Without the hold the value falls back to the last event left (0 early in the fade-in): a click.
            cur.gain.gain.setValueAtTime(cur.gain.gain.value, t);
            cur.gain.gain.setTargetAtTime(0, t, FADE_S / 5);
            const stopAt = t + FADE_S + 0.9;
            cur.sources.forEach(function (s) { try { s.stop(stopAt); } catch (err) { /* already stopped */ } });
            later((FADE_S + 1.1) * 1000, function () { try { cur.gain.disconnect(); } catch (err) { /* gone */ } });
        }

        function apply() {
            if (!ready()) return;
            if (!wanted || !wanted.bed) {
                if (current) { retire(current); current = null; }
                return;
            }
            if (current && current.id === wanted.id && !current.dead) return;
            const old = current;
            current = build(wanted.id, wanted.bed);
            if (old) retire(old);
        }

        return {
            set: function (id, pack) {
                const bed = id === null || id === undefined ? null : resolve(id, pack);
                wanted = bed ? { id: String(id), bed: bed } : null;
                apply();
            },
            setActive: function (b) { canRun = !!b; },
            // Called by audio after the context exists: starts the bed asked for before the unlock.
            ready: apply,
            current: function () { return current && !current.dead ? current.id : null; },
            dispose: function () {
                disposed = true;
                timers.splice(0).forEach(function (cancel) { cancel(); });
                if (current) {
                    current.dead = true;
                    current.sources.forEach(function (s) { try { s.stop(0); } catch (err) { /* stopped or closed */ } });
                }
                current = null;
                wanted = null;
            }
        };
    }

    SG.audioAmbience = { BEDS: BEDS, EVENTS: EVENTS, clean: clean, resolve: resolve, create: create };
})(typeof window !== 'undefined' ? window : globalThis);
