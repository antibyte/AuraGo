// Retro Games sounds: eight tiny arcade blips from oscillators. They follow the
// desktop sound setting (off means silent) and the hall's own mute switch.
(function () {
    'use strict';

    const STORE_KEY = 'aurago.retroGames.sfxMuted';
    const MASTER = 0.2;
    const ATTACK = 0.005;
    // Square and sawtooth are loud for their gain, so they get a lower peak.
    const PEAK = { square: 0.5, sawtooth: 0.5, triangle: 1, sine: 1 };

    // Each step: [wave, start Hz, end Hz (same = steady), seconds, level].
    // Steps of one sound play one after the other.
    const SOUNDS = {
        coin: [['square', 988, 988, 0.07, 1], ['square', 1319, 1319, 0.38, 1]],
        tab: [['triangle', 523, 523, 0.035, 1], ['triangle', 784, 784, 0.035, 1]],
        blip: [['square', 740, 740, 0.045, 1]],
        fav_on: [['square', 659, 659, 0.06, 1], ['square', 988, 988, 0.06, 1]],
        fav_off: [['square', 988, 988, 0.06, 1], ['square', 659, 659, 0.06, 1]],
        back: [['triangle', 440, 440, 0.07, 1], ['triangle', 294, 294, 0.07, 1]],
        power: [['sine', 60, 180, 0.26, 0.6]],
        deny: [['sawtooth', 140, 140, 0.16, 1]]
    };

    function create() {
        let ctx = null;
        let master = null;
        let disposed = false;
        let memoryMuted = false;

        function muted() {
            try {
                const stored = window.localStorage.getItem(STORE_KEY);
                if (stored !== null) return stored === '1';
            } catch (_) { /* storage can be blocked */ }
            return memoryMuted;
        }

        function setMuted(on) {
            memoryMuted = !!on;
            try {
                window.localStorage.setItem(STORE_KEY, on ? '1' : '0');
            } catch (_) { /* the choice stays in memory */ }
        }

        function desktopState() {
            try {
                const sounds = window.DesktopSounds;
                if (!sounds || typeof sounds.inspect !== 'function') return null;
                const state = sounds.inspect();
                return state && state.enabled === true ? state : null;
            } catch (_) {
                return null;
            }
        }

        function available() {
            return desktopState() !== null;
        }

        function volume() {
            const state = desktopState();
            const v = state ? Number(state.volume) : NaN;
            return Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 1;
        }

        function step(start, [wave, from, to, seconds, level]) {
            const osc = ctx.createOscillator();
            const env = ctx.createGain();
            const peak = (PEAK[wave] || 1) * level;
            const end = start + seconds;
            osc.type = wave;
            osc.frequency.setValueAtTime(from, start);
            if (to !== from) osc.frequency.linearRampToValueAtTime(to, end);
            env.gain.setValueAtTime(0.0001, start);
            env.gain.linearRampToValueAtTime(peak, start + Math.min(ATTACK, seconds / 2));
            env.gain.exponentialRampToValueAtTime(0.0001, end);
            osc.connect(env);
            env.connect(master);
            osc.start(start);
            osc.stop(end + 0.02);
            return end;
        }

        function play(name) {
            try {
                const steps = Object.prototype.hasOwnProperty.call(SOUNDS, name) ? SOUNDS[name] : null;
                if (!steps || disposed || document.hidden || muted() || !available()) return;
                if (!ctx) {
                    // A context made outside a user gesture cannot sound and only logs a warning.
                    const activation = window.navigator && window.navigator.userActivation;
                    if (activation && activation.hasBeenActive === false) return;
                    const Ctor = window.AudioContext || window.webkitAudioContext;
                    if (!Ctor) return;
                    ctx = new Ctor();
                    // One master per context, connected once; play() only sets its level.
                    master = ctx.createGain();
                    master.connect(ctx.destination);
                }
                if (ctx.state === 'suspended') {
                    const resumed = ctx.resume();
                    if (resumed && typeof resumed.catch === 'function') resumed.catch(() => {});
                }
                master.gain.value = MASTER * volume();
                let at = ctx.currentTime;
                for (const s of steps) at = step(at, s);
            } catch (_) { /* sound is a bonus, never an error */ }
        }

        function dispose() {
            disposed = true;
            const old = ctx;
            ctx = null;
            master = null;
            if (!old) return;
            try {
                const closed = old.close();
                if (closed && typeof closed.catch === 'function') closed.catch(() => {});
            } catch (_) { /* already closed */ }
        }

        return { play, muted, setMuted, available, dispose };
    }

    window.RetroGamesSfx = { create };
})();
