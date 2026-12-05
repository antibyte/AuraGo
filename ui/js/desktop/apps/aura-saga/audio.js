/* AuraSaga audio: audio context, unlock, bus graph, volumes and activity; the only file that names the context class. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    // Base level of each bus; the user volume is applied squared on top.
    const BASE = { music: 0.5, ambience: 0.6, sfx: 0.8, voice: 1 };
    const VOLUME_KEYS = ['music', 'ambience', 'sfx', 'voice'];
    const DUCK = { music: 0.355, ambience: 0.501 };   // -9 dB and -6 dB while a clip speaks
    const DUCK_DOWN_S = 0.08;    // time constants of the duck going down and coming back
    const DUCK_UP_S = 0.35;
    const SETTLE_S = 0.05;       // time constant of every volume change
    const SUSPEND_MS = 220;      // master fades over 200 ms before the context is suspended

    function noop() {}

    function volume(v, def) {
        const n = typeof v === 'number' && Number.isFinite(v) ? v : def;
        return Math.max(0, Math.min(1, n));
    }

    function create(session) {
        const defaults = SG.prefs && SG.prefs.SETTINGS ? SG.prefs.SETTINGS : { music: 0.6, ambience: 0.7, sfx: 0.8, muted: false };
        const settings = {
            music: defaults.music, ambience: defaults.ambience, sfx: defaults.sfx,
            voice: typeof defaults.voice === 'number' ? defaults.voice : 0.8, muted: !!defaults.muted
        };
        let ducked = false;
        let ctx = null;
        let master = null;
        let comp = null;
        const buses = Object.create(null);
        let active = true;
        let unavailable = false;
        let disposed = false;
        let suspendOff = null;
        const audio = {};

        function take(s) {
            if (!s || typeof s !== 'object') return;
            VOLUME_KEYS.forEach(function (k) { if (s[k] !== undefined) settings[k] = volume(s[k], settings[k]); });
            if (s.muted !== undefined) settings.muted = !!s.muted;
        }
        take(session && session.settings);

        function live() { return !!ctx && !disposed && active && !settings.muted && ctx.state !== 'closed'; }

        function targetOf(name) {
            if (settings.muted) return 0;
            const v = settings[name];
            return BASE[name] * v * v * (ducked && DUCK[name] ? DUCK[name] : 1);
        }

        // `only` limits the change to some buses (the duck touches music and ambience).
        function applyVolumes(immediate, timeConstant, only) {
            if (!ctx) return;
            Object.keys(BASE).forEach(function (name) {
                if (only && only.indexOf(name) < 0) return;
                const g = buses[name].gain;
                const target = targetOf(name);
                if (immediate) g.value = target;
                else g.setTargetAtTime(target, ctx.currentTime, timeConstant || SETTLE_S);
            });
        }

        function tell() {
            audio.music.setActive(live());
            audio.ambience.setActive(live());
        }

        function resume() {
            try {
                const p = ctx.resume();
                if (p && typeof p.catch === 'function') p.catch(noop);
            } catch (err) { /* closed */ }
        }

        function suspend() {
            try {
                const p = ctx.suspend();
                if (p && typeof p.catch === 'function') p.catch(noop);
            } catch (err) { /* closed */ }
        }

        function fadeMaster(to) {
            const t = ctx.currentTime;
            master.gain.cancelScheduledValues(t);
            master.gain.setTargetAtTime(to, t, SETTLE_S);
        }

        // Called from the first pointer or key event inside the app. Before it nothing exists and nothing sounds.
        audio.unlock = function () {
            if (ctx || disposed || unavailable) return;
            const Ctor = root.AudioContext || root.webkitAudioContext;
            try {
                ctx = new Ctor({ latencyHint: 'playback' });
            } catch (err) {
                ctx = null;
                unavailable = true;
                return;
            }
            master = ctx.createGain();
            master.gain.value = active ? 1 : 0;
            comp = ctx.createDynamicsCompressor();
            comp.threshold.value = -18;
            comp.ratio.value = 3;
            comp.knee.value = 12;
            master.connect(comp);
            comp.connect(ctx.destination);
            Object.keys(BASE).forEach(function (name) {
                const g = ctx.createGain();
                g.connect(master);
                buses[name] = g;
            });
            applyVolumes(true);
            if (active) { if (ctx.state === 'suspended') resume(); } else suspend();
            audio.music.ready();
            audio.ambience.ready();
            tell();
        };

        audio.ctx = function () { return ctx; };
        audio.bus = function (name) {
            if (!ctx) return null;
            if (name === 'master') return master;
            return typeof name === 'string' && buses[name] ? buses[name] : null;
        };
        audio.live = live;

        audio.setVolumes = function (s) {
            take(s);
            if (!ctx) return;
            applyVolumes(false);
            tell();
        };

        // While a speech clip plays the music and the ambience step back; the factor stays through volume changes.
        audio.duck = function (on) {
            const want = !!on;
            if (want === ducked) return;
            ducked = want;
            applyVolumes(false, want ? DUCK_DOWN_S : DUCK_UP_S, ['music', 'ambience']);
        };

        audio.setActive = function (b) {
            active = !!b;
            if (!ctx || disposed) return;
            if (suspendOff) { suspendOff(); suspendOff = null; }
            if (active) {
                resume();
                fadeMaster(1);
            } else {
                fadeMaster(0);
                suspendOff = SG.kit.clock.after(SUSPEND_MS, function () {
                    suspendOff = null;
                    if (!active && ctx) suspend();
                });
            }
            tell();
        };

        audio.sfx = function (id, opts) {
            if (!live() || settings.sfx <= 0) return null;
            return SG.audioSynth.play(ctx, buses.sfx, id, opts);
        };

        audio.state = function () {
            if (disposed || unavailable) return 'off';
            if (!ctx) return 'locked';
            if (ctx.state === 'running') return 'running';
            return ctx.state === 'closed' ? 'off' : 'suspended';
        };

        audio.dispose = function () {
            if (disposed) return;
            if (suspendOff) { suspendOff(); suspendOff = null; }
            audio.voice.dispose();
            audio.music.dispose();
            audio.ambience.dispose();
            disposed = true;
            if (ctx) {
                try {
                    const p = ctx.close();
                    if (p && typeof p.catch === 'function') p.catch(noop);
                } catch (err) { /* closed already */ }
            }
        };

        audio.music = SG.audioMusic.create(audio);
        audio.ambience = SG.audioAmbience.create(audio);
        audio.voice = SG.audioVoice.create(audio);
        return audio;
    }

    SG.audio = { BASE: BASE, create: create };
})(typeof window !== 'undefined' ? window : globalThis);
