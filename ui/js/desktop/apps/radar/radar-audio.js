/* radar-audio.js - optional muted-by-default Web Audio sonar pings */
(function () {
    'use strict';

    function createAudio() {
        let enabled = false;
        let ctx = null;
        let lastPingAt = 0;

        function ensureContext() {
            if (ctx) {
                if (ctx.state === 'suspended') ctx.resume().catch(() => {});
                return ctx;
            }
            const AC = window.AudioContext || window.webkitAudioContext;
            if (!AC) return null;
            try { ctx = new AC(); } catch (_) { return null; }
            return ctx;
        }

        function setEnabled(next) {
            enabled = !!next;
            if (enabled) ensureContext();
        }

        function isEnabled() {
            return enabled;
        }

        function playTone(freq, duration, peak, delay) {
            if (!enabled) return;
            const c = ensureContext();
            if (!c) return;
            const now = c.currentTime + (delay || 0);
            const osc = c.createOscillator();
            const gain = c.createGain();
            osc.type = 'sine';
            osc.frequency.setValueAtTime(freq, now);
            gain.gain.setValueAtTime(0.0001, now);
            gain.gain.exponentialRampToValueAtTime(peak, now + 0.015);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
            osc.connect(gain);
            gain.connect(c.destination);
            osc.start(now);
            osc.stop(now + duration + 0.02);
        }

        function pingSweep() {
            playTone(880, 0.28, 0.035, 0);
        }

        function pingDiscovery(isNew) {
            const now = Date.now();
            if (now - lastPingAt < 90) return;
            lastPingAt = now;
            if (isNew) {
                playTone(1320, 0.14, 0.04, 0);
                playTone(1760, 0.18, 0.028, 0.06);
            } else {
                playTone(1046, 0.12, 0.026, 0);
            }
        }

        function pingComplete() {
            playTone(784, 0.14, 0.035, 0);
            playTone(1046, 0.22, 0.04, 0.11);
        }

        function dispose() {
            enabled = false;
            if (ctx) {
                try { ctx.close().catch(() => {}); } catch (_) {}
                ctx = null;
            }
        }

        return { setEnabled, isEnabled, pingSweep, pingDiscovery, pingComplete, dispose };
    }

    window.RadarAudio = { createAudio };
})();
