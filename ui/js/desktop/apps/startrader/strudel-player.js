// SPDX-License-Identifier: AGPL-3.0-or-later
// StarTrader music: Strudel runs only in this opaque-origin, network-disabled frame.
(async function () {
    'use strict';
    const origin = document.querySelector('meta[name="startrader-parent"]').content;
    const send = (type, extra = {}) => parent.postMessage({ startrader: 1, type, ...extra }, origin);
    // The page's origin comes from the Host header of the request. Behind a proxy that rewrites it, it is not the parent's
    // origin: the checks below would drop every message and the host would wait for ever. The parent's real origin is
    // known to the browser (ancestorOrigins); the report carries no data and so may go to any target.
    const parentOrigin = location.ancestorOrigins && location.ancestorOrigins.length ? location.ancestorOrigins[0] : '';
    if (parentOrigin && parentOrigin !== origin) {
        parent.postMessage({ startrader: 1, type: 'origin', request: 0 }, '*');
        return;
    }
    if (typeof strudel === 'undefined') {
        send('failed', { request: 0 });
        return;
    }
    const sound = document.getElementById('sound');
    const noiseBuffers = new WeakMap();
    const MAX_CODE_BYTES = 65536;
    let request = 0, pending = false, queued = null, stopRequested = false;
    let level = 0.306; // 0.6 squared times 0.85: the host's default level until it says otherwise
    // Switching keeps the clock running. A new track starts on the next bar (at once when the host says quick) and its arrangement
    // begins there. A track that was left a short while ago carries on where it would be by now, so flipping back and forth never
    // plays an intro again. The start is handed to the code as late(n), n being the cycle the arrangement began on.
    const RESUME_CYCLES = 48, MAX_BAR_WAIT_MS = 3500;
    const memory = new Map();
    let current = null;

    const decayOf = (value, fallback) => {
        const d = Number(value?.decay);
        return d > 0 ? Math.max(0.015, d) : fallback;
    };

    function getNoise(ac) {
        let buffer = noiseBuffers.get(ac);
        if (buffer) return buffer;
        buffer = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
        const data = buffer.getChannelData(0);
        for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
        noiseBuffers.set(ac, buffer);
        return buffer;
    }

    function makeNoise(ac, time) {
        const src = ac.createBufferSource();
        src.buffer = getNoise(ac);
        src.loop = true;
        src.start(time);
        return src;
    }

    // Disconnects every node when the anchor source ends, then tells Strudel the voice is over.
    function voice(out, anchor, sources, nodes, ended) {
        let done = false;
        anchor.onended = () => {
            if (done) return;
            done = true;
            for (const n of nodes) { try { n.disconnect(); } catch (_) { /* already detached */ } }
            ended?.();
        };
        return {
            node: out,
            nodes: { source: sources },
            stop(endTime) { for (const s of sources) { try { s.stop(endTime); } catch (_) { /* already stopped */ } } }
        };
    }

    function registerDrums() {
        const sbd = strudel.getSound('sbd');
        strudel.registerSound('bd', (time, value, ended) => sbd.onTrigger(time, {
            attack: .001, sustain: 0, release: .02, ...value,
            decay: value.decay ?? .26, pdecay: value.pdecay ?? .06, penv: value.penv ?? 30
        }, ended), { type: 'synth' });

        strudel.registerSound('sd', (time, value, ended) => {
            const ac = strudel.getAudioContext(), t = Math.max(time, ac.currentTime), d = decayOf(value, .15), end = t + Math.max(d, .09) + .02;
            const out = ac.createGain(); out.gain.value = .6;
            const body = ac.createOscillator(), bodyGain = ac.createGain();
            body.type = 'triangle';
            body.frequency.setValueAtTime(320, t);
            body.frequency.exponentialRampToValueAtTime(165, t + .04);
            bodyGain.gain.setValueAtTime(.55, t);
            bodyGain.gain.exponentialRampToValueAtTime(.0001, t + .09);
            body.connect(bodyGain).connect(out);
            body.start(t); body.stop(end);
            const noise = makeNoise(ac, t);
            const hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.setValueAtTime(350, t);
            const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.setValueAtTime(1800, t); bp.Q.value = .7;
            const wire = ac.createGain();
            wire.gain.setValueAtTime(.75, t);
            wire.gain.exponentialRampToValueAtTime(.0001, t + d);
            noise.connect(hp).connect(bp).connect(wire).connect(out);
            noise.stop(end);
            return voice(out, noise, [body, noise], [out, body, bodyGain, noise, hp, bp, wire], ended);
        }, { type: 'synth' });

        const hat = (name, fallback) => strudel.registerSound(name, (time, value, ended) => {
            const ac = strudel.getAudioContext(), t = Math.max(time, ac.currentTime), d = decayOf(value, fallback), end = t + d + .02;
            const out = ac.createGain(); out.gain.value = .55;
            const hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.setValueAtTime(7500, t); hp.Q.value = .9;
            const env = ac.createGain();
            env.gain.setValueAtTime(1, t);
            env.gain.exponentialRampToValueAtTime(.0001, t + d);
            hp.connect(env).connect(out);
            const noise = makeNoise(ac, t), noiseGain = ac.createGain();
            noiseGain.gain.value = .65;
            noise.connect(noiseGain).connect(hp);
            noise.stop(end);
            const o1 = ac.createOscillator(), o2 = ac.createOscillator(), g1 = ac.createGain(), g2 = ac.createGain();
            o1.type = o2.type = 'square';
            o1.frequency.setValueAtTime(5400, t); o2.frequency.setValueAtTime(7900, t);
            g1.gain.value = g2.gain.value = .12;
            o1.connect(g1).connect(hp); o2.connect(g2).connect(hp);
            o1.start(t); o2.start(t); o1.stop(end); o2.stop(end);
            return voice(out, noise, [noise, o1, o2], [out, hp, env, noise, noiseGain, o1, o2, g1, g2], ended);
        }, { type: 'synth' });
        hat('hh', .045);
        hat('oh', .28);

        strudel.registerSound('cp', (time, value, ended) => {
            const ac = strudel.getAudioContext(), t = Math.max(time, ac.currentTime), d = decayOf(value, .16), end = t + .022 + d + .02;
            const out = ac.createGain(); out.gain.value = .62;
            const noise = makeNoise(ac, t);
            const bp = ac.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.setValueAtTime(1250, t); bp.Q.value = 1.5;
            const env = ac.createGain();
            env.gain.setValueAtTime(.95, t);
            env.gain.exponentialRampToValueAtTime(.18, t + .0105);
            env.gain.setValueAtTime(.95, t + .011);
            env.gain.exponentialRampToValueAtTime(.22, t + .0215);
            env.gain.setValueAtTime(1, t + .022);
            env.gain.exponentialRampToValueAtTime(.0001, t + .022 + d);
            noise.connect(bp).connect(env).connect(out);
            noise.stop(end);
            return voice(out, noise, [noise], [out, noise, bp, env], ended);
        }, { type: 'synth' });
    }

    // The master level lives on the controller's destination gain, which output.reset() replaces, so it is looked up every time.
    function masterNode() {
        const node = strudel.getSuperdoughAudioController?.()?.output?.destinationGain;
        return node && typeof node.gain?.setTargetAtTime === 'function' ? node : null;
    }

    function applyLevel(instant) {
        const node = masterNode();
        if (!node) return;
        const now = strudel.getAudioContext().currentTime;
        try {
            node.gain.cancelScheduledValues(now);
            if (instant) node.gain.setValueAtTime(level, now);
            else node.gain.setTargetAtTime(level, now, .08);
        } catch (_) { /* the controller was torn down meanwhile */ }
    }

    document.addEventListener(strudel.logKey, event => {
        const detail = event.detail;
        if (request && typeof detail?.message === 'string' && (detail.type === 'error' || /^\[[^\]]+\] error:/.test(detail.message))) {
            // Only a failed evaluation is a failure of the code; any other log line (scheduler, synth) is a runtime note the host only logs.
            send(detail.message.startsWith('[eval] error') ? 'error' : 'runtime', { request, message: detail.message.slice(0, 500) });
        }
    });

    try {
        // Pass a fresh context. Strudel 1.4 closes the previous context when installing one.
        const ctx = new AudioContext();
        const repl = await strudel.initStrudel({ audioContext: ctx, onEvalError: error => send('error', { request, message: String(error.message).slice(0, 500) }) });
        registerDrums();
        const original = ctx.audioWorklet?.addModule?.bind(ctx.audioWorklet);
        if (original) {
            // Strudel loads its worklets from base64 data URLs, which the frame policy forbids; hand them over as temporary blob URLs.
            ctx.audioWorklet.addModule = async (url, options) => {
                if (typeof url !== 'string' || !url.startsWith('data:text/javascript;base64,')) return original(url, options);
                const blobUrl = URL.createObjectURL(new Blob([atob(url.slice(28))], { type: 'text/javascript' }));
                try { return await original(blobUrl, options); }
                finally { URL.revokeObjectURL(blobUrl); }
            };
        }
        try {
            await strudel.initAudio({ maxPolyphony: 64 });
        } finally {
            if (original && ctx.audioWorklet) ctx.audioWorklet.addModule = original;
        }
        applyLevel(true);

        // The cycle the running scheduler is in, or null while nothing plays.
        function cycleNow() {
            const sch = repl.scheduler;
            try { return sch && sch.started ? Number(sch.now()) : null; } catch (_) { return null; }
        }

        // Milliseconds to the next bar line, 0 where the track starts at once.
        function barWait(data) {
            const at = cycleNow(), cps = Number(repl.scheduler?.cps);
            if (data.quick === true || at === null || !(cps > 0)) return 0;
            const ms = (Math.ceil(at) - at) / cps * 1000;
            return ms > 40 && ms <= MAX_BAR_WAIT_MS ? ms : 0;
        }

        async function play(data) {
            request = data.request;
            pending = true;
            stopRequested = false;
            if (typeof data.label === 'string') sound.textContent = data.label.slice(0, 160);
            try {
                // A blocked context never resumes without a click, so do not wait for it for long.
                await Promise.race([ctx.resume().catch(() => {}), new Promise(done => setTimeout(done, 250))]);
                const wait = barWait(data);
                if (wait > 0) {
                    await new Promise(done => setTimeout(done, wait));
                    if (queued) { data = queued; queued = null; request = data.request; }
                    if (stopRequested) return;
                }
                const at = cycleNow(), quick = data.quick === true;
                const start = at === null ? 0 : (quick ? Math.round(at * 100) / 100 : Math.round(at));
                const kept = memory.get(data.code);
                const offset = kept && at !== null && start - kept.left <= RESUME_CYCLES ? kept.offset : start;
                await repl.evaluate(offset === 0 ? data.code : data.code + '.late(' + offset + ')');
                if (repl.state.error) return;
                if (current && current.code !== data.code) memory.set(current.code, { offset: current.offset, left: start });
                current = { code: data.code, offset };
                if (stopRequested) { repl.stop(); memory.clear(); current = null; return; }
                applyLevel(true);
                sound.hidden = ctx.state === 'running';
                send(sound.hidden ? 'playing' : 'sound', { request });
            } catch (error) {
                send('error', { request, message: String(error?.message ?? error).slice(0, 500) });
            } finally {
                pending = false;
                const next = queued;
                queued = null;
                if (next) play(next);
            }
        }

        sound.onclick = async () => {
            await ctx.resume().catch(() => {});
            sound.hidden = ctx.state === 'running';
            if (sound.hidden) send('playing', { request });
        };

        addEventListener('message', event => {
            const data = event.data;
            if (event.source !== parent || event.origin !== origin || data?.startrader !== 1) return;
            if (!['play', 'volume', 'stop'].includes(data.type) || !Number.isSafeInteger(data.request)) return;
            if (data.type === 'play') {
                if (typeof data.code !== 'string' || new TextEncoder().encode(data.code).byteLength > MAX_CODE_BYTES) return;
                if (pending) queued = data; else play(data);
            } else if (data.type === 'volume') {
                if (!Number.isFinite(data.value) || data.value < 0 || data.value > 1) return;
                level = data.value;
                applyLevel(false);
            } else {
                queued = null;
                stopRequested = pending;
                memory.clear();
                current = null;
                try { repl.stop(); } catch (_) { /* nothing is playing */ }
            }
        });
        send('ready', { request: 0, message: 'gain:' + (masterNode() ? 'native' : 'code') });
    } catch (error) {
        send('error', { request, message: String(error?.message ?? error).slice(0, 500) });
    }
})();
