/* AuraSaga audio-voice: decodes and plays one speech clip at a time on the voice bus, asks for ducking. DOM. */
(function (root) {
    'use strict';
    const SG = root.AuraSaga = root.AuraSaga || {};

    const MAX_CLIP_S = 120;       // a longer clip is refused
    const UNDUCK_MS = 500;        // the duck ends this long after the last clip

    function isBytes(b) {
        return !!b && typeof b === 'object' && typeof b.byteLength === 'number' && b.byteLength > 0;
    }

    // A clip handle: done() tells whether it ended (played, refused, failed or stopped), onDone(fn) runs once.
    function makeHandle(onStop) {
        let done = false;
        const subs = [];
        const h = {
            done: function () { return done; },
            onDone: function (fn) {
                if (typeof fn !== 'function') return;
                if (done) fn(); else subs.push(fn);
            },
            stop: function () { onStop(); }
        };
        h.settle = function () {
            if (done) return false;
            done = true;
            subs.splice(0).forEach(function (fn) { fn(); });
            return true;
        };
        return h;
    }

    // `audio` is the audio object of audio.js: ctx(), bus(name), live(), duck(on).
    function create(audio) {
        let current = null;        // { handle, source, playing }
        let cancelUnduck = null;
        let ducking = false;
        let disposed = false;

        function stopUnduck() {
            if (cancelUnduck) cancelUnduck();
            cancelUnduck = null;
        }

        function duck(on) {
            if (ducking === on) return;
            ducking = on;
            try { audio.duck(on); } catch (err) { /* the audio object is gone */ }
        }

        function scheduleUnduck() {
            stopUnduck();
            cancelUnduck = SG.kit.clock.after(UNDUCK_MS, function () {
                cancelUnduck = null;
                if (!current) duck(false);
            });
        }

        function finish(clip) {
            if (clip.source) {
                clip.source.onended = null;
                try { clip.source.stop(); } catch (err) { /* not started or ended */ }
                try { clip.source.disconnect(); } catch (err) { /* already apart */ }
                clip.source = null;
            }
            if (current === clip) {
                current = null;
                if (ducking) scheduleUnduck();
            }
            clip.playing = false;
            clip.handle.settle();
        }

        function begin(clip, buffer) {
            if (disposed || clip.over || current !== clip) { finish(clip); return; }
            const ctx = audio.ctx();
            const bus = audio.bus('voice');
            if (!ctx || !bus || !audio.live() || !buffer || !(buffer.duration > 0) || buffer.duration > MAX_CLIP_S) {
                finish(clip);
                return;
            }
            let source = null;
            try {
                source = ctx.createBufferSource();
                source.buffer = buffer;
                source.connect(bus);
                source.onended = function () { finish(clip); };
                clip.source = source;
                clip.playing = true;
                source.start(0);
            } catch (err) {
                finish(clip);
                return;
            }
            stopUnduck();
            duck(true);
        }

        const voice = {
            // arrayBuffer: the encoded clip (decoding may detach it, so pass a copy you want to keep).
            play: function (arrayBuffer) {
                const clip = { handle: null, source: null, playing: false, over: false };
                clip.handle = makeHandle(function () { clip.over = true; finish(clip); });
                if (disposed || !isBytes(arrayBuffer) || !audio.live()) {
                    clip.over = true;
                    clip.handle.settle();
                    return clip.handle;
                }
                if (current) finish(current);
                current = clip;
                let decoding = null;
                try {
                    decoding = audio.ctx().decodeAudioData(arrayBuffer);
                } catch (err) {
                    decoding = null;
                }
                if (!decoding || typeof decoding.then !== 'function') {
                    finish(clip);
                    return clip.handle;
                }
                decoding.then(function (buffer) { begin(clip, buffer); }, function () { finish(clip); });
                return clip.handle;
            },
            speaking: function () { return !!current && current.playing; },
            stop: function () {
                if (current) {
                    current.over = true;
                    finish(current);
                }
            },
            dispose: function () {
                if (disposed) return;
                voice.stop();
                disposed = true;
                stopUnduck();
                duck(false);
            }
        };
        return voice;
    }

    SG.audioVoice = { MAX_CLIP_S: MAX_CLIP_S, UNDUCK_MS: UNDUCK_MS, create: create };
})(typeof window !== 'undefined' ? window : globalThis);
