(function (rootScope) {
    'use strict';

    // Playback engine of the music player. Two audio elements take turns, so the
    // next song is ready before it is needed: it joins without a gap or blends
    // over the running one. Everything runs through one Web Audio graph:
    //   deck -> fade -> 8-band EQ -> effects -> analyser -> volume -> output
    // The analyser sits after EQ and effects and before the volume, so pictures
    // follow the sound but never the volume knob.

    const TARGET_LOUDNESS = -14;
    const MAX_BOOST = 6;
    const TAP_FADE = 0.09;
    const PREPARE_SECONDS = 25;
    const TICK_MS = 200;
    const SLEEP_FADE = 25;
    const SPACES = Object.freeze({ room: [0.9, 0.62], club: [1.7, 0.5], hall: [3.0, 0.36], cathedral: [6.2, 0.24] });
    const DEFAULT_EFFECTS = Object.freeze({ bass: 0, air: 0, width: 100, space: 'room', wet: 0, night: false });

    const clamp = (value, min, max) => Math.max(min, Math.min(max, value));

    function normalizeEffects(input) {
        const from = input || {};
        const number = (value, min, max, fallback) => (Number.isFinite(Number(value)) && value !== null && value !== '' ? clamp(Number(value), min, max) : fallback);
        return {
            bass: number(from.bass, 0, 100, 0), air: number(from.air, 0, 100, 0), width: number(from.width, 0, 200, 100),
            space: SPACES[from.space] ? from.space : 'room', wet: number(from.wet, 0, 100, 0), night: from.night === true
        };
    }

    // Gain that brings a song to the common loudness. A ReplayGain tag wins; it
    // aims at -18 LUFS, four below the target used here.
    function loudnessGain(track, enabled) {
        if (!enabled || !track) return 1;
        const db = Number.isFinite(track.gain) && track.gain !== null ? track.gain + 4
            : track.analysis && track.analysis.loudness > -60 ? TARGET_LOUDNESS - track.analysis.loudness : 0;
        return Math.pow(10, clamp(db, -14, MAX_BOOST) / 20);
    }

    // A room made of fading noise; high tones die first, like in a real one.
    function impulse(context, space) {
        const [seconds, bright] = SPACES[space];
        const rate = context.sampleRate;
        const length = Math.floor(seconds * rate);
        const buffer = context.createBuffer(2, length, rate);
        for (let c = 0; c < 2; c++) {
            const data = buffer.getChannelData(c);
            let last = 0;
            let seed = 9187 + c * 7717;
            for (let i = 0; i < length; i++) {
                seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
                const t = i / length;
                const open = bright * (1 - t * 0.82);
                last += (seed / 2147483648 - last) * open;
                data[i] = last * Math.pow(10, -3 * t) * Math.min(1, i / (rate * 0.006));
            }
            // A few early echoes give the room its size.
            for (let e = 1; e < 7; e++) {
                const at = Math.floor(rate * (0.007 + seconds * 0.006 * e * (1 + 0.13 * c)));
                if (at < length) data[at] += 0.5 / e * (e % 2 ? 1 : -1);
            }
        }
        return buffer;
    }

    // options: { decks: [audio, audio], eq, onState(status), onTime(time, duration),
    //            onTrack(track), next(), advance(), onSleep(), canMix(track) }
    function create(options) {
        const [first, second] = options.decks;
        const eq = options.eq;
        const state = {
            live: 0, track: null, status: 'idle', wanted: false, disposed: false,
            volume: 0.8, muted: false, speed: 1, keepPitch: true, crossfade: 0, normalize: true, skipSilence: true,
            effects: Object.assign({}, DEFAULT_EFFECTS), loop: null, sleep: null, ready: null, asking: false, moving: 0, plain: false, errors: 0
        };
        const decks = [first, second].map(audio => ({ audio, track: null, source: null, fade: null, level: null, timer: 0 }));
        let graph = null;
        let ticker = 0;
        let handover = 0;

        const live = () => decks[state.live];
        const spare = () => decks[1 - state.live];

        // ---- graph

        function buildGraph() {
            if (graph || state.plain) return graph;
            const Ctor = rootScope.AudioContext || rootScope.webkitAudioContext;
            if (!Ctor) return null;
            try {
                const context = new Ctor({ latencyHint: 'balanced' });
                const bus = context.createGain();
                bus.channelCount = 2;
                bus.channelCountMode = 'explicit';
                bus.channelInterpretation = 'speakers';
                decks.forEach(deck => {
                    deck.source = context.createMediaElementSource(deck.audio);
                    deck.fade = context.createGain();
                    deck.level = context.createGain();
                    deck.source.connect(deck.level).connect(deck.fade).connect(bus);
                });
                const chain = eq ? eq.buildChain(context) : null;
                if (chain) bus.connect(chain.input);
                const analyser = context.createAnalyser();
                analyser.fftSize = 4096;
                analyser.smoothingTimeConstant = 0;
                const volume = context.createGain();
                analyser.connect(volume).connect(context.destination);

                const shelf = context.createBiquadFilter();
                shelf.type = 'lowshelf';
                shelf.frequency.value = 95;
                const punch = context.createBiquadFilter();
                punch.type = 'peaking';
                punch.frequency.value = 58;
                punch.Q.value = 0.9;
                const air = context.createBiquadFilter();
                air.type = 'highshelf';
                air.frequency.value = 9500;
                const splitter = context.createChannelSplitter(2);
                const merger = context.createChannelMerger(2);
                const matrix = [0, 1, 2, 3].map(() => context.createGain());
                splitter.connect(matrix[0], 0).connect(merger, 0, 0);
                splitter.connect(matrix[1], 1).connect(merger, 0, 0);
                splitter.connect(matrix[2], 0).connect(merger, 0, 1);
                splitter.connect(matrix[3], 1).connect(merger, 0, 1);
                shelf.connect(punch).connect(air).connect(splitter);
                const reverb = context.createConvolver();
                const send = context.createGain();
                send.gain.value = 0;
                merger.connect(send).connect(reverb);
                const night = context.createDynamicsCompressor();
                night.threshold.value = -34;
                night.knee.value = 18;
                night.ratio.value = 5;
                night.attack.value = 0.008;
                night.release.value = 0.28;
                const limiter = context.createDynamicsCompressor();
                limiter.threshold.value = -1.5;
                limiter.knee.value = 0;
                limiter.ratio.value = 20;
                limiter.attack.value = 0.002;
                limiter.release.value = 0.12;
                graph = { context, bus, chain, analyser, volume, out: chain ? chain.output : bus, shelf, punch, air, splitter, merger, matrix, reverb, send, night, limiter, route: '', space: '' };
                applyEffects(true);
                applyVolume(true);
                decks.forEach(deck => { deck.audio.volume = 1; });
                if (options.onGraph) options.onGraph();
            } catch (_) {
                state.plain = true;
                graph = null;
            }
            return graph;
        }

        function ramp(param, value, seconds) {
            const now = graph.context.currentTime;
            param.cancelScheduledValues(now);
            if (seconds) param.setTargetAtTime(value, now, seconds);
            else param.setValueAtTime(value, now);
        }

        function applyEffects(immediate) {
            if (!graph) return;
            const fx = state.effects;
            const glide = immediate ? 0 : 0.04;
            const bass = fx.bass / 100;
            const air = fx.air / 100;
            const width = fx.width / 100;
            ramp(graph.shelf.gain, bass * 7, glide);
            ramp(graph.punch.gain, bass * 5, glide);
            ramp(graph.air.gain, air * 9, glide);
            ramp(graph.matrix[0].gain, (1 + width) / 2, glide);
            ramp(graph.matrix[1].gain, (1 - width) / 2, glide);
            ramp(graph.matrix[2].gain, (1 - width) / 2, glide);
            ramp(graph.matrix[3].gain, (1 + width) / 2, glide);
            ramp(graph.send.gain, Math.pow(fx.wet / 100, 1.4) * 0.9, glide);
            if (fx.wet > 0 && graph.space !== fx.space) {
                graph.reverb.buffer = impulse(graph.context, fx.space);
                graph.space = fx.space;
            }
            // Untouched sound takes the direct way: no filter, no compressor.
            const shaped = bass > 0 || air > 0 || width !== 1 || fx.wet > 0;
            const route = (shaped ? 's' : '') + (fx.wet > 0 ? 'w' : '') + (fx.night ? 'n' : '');
            if (route === graph.route && !immediate) return;
            graph.route = route;
            [graph.out, graph.merger, graph.reverb, graph.night, graph.limiter].forEach(node => { try { node.disconnect(); } catch (_) { /* not connected yet */ } });
            let end = graph.out;
            if (shaped) { end.connect(graph.shelf); end = graph.merger; graph.merger.connect(graph.send); }
            const join = fx.night ? graph.night : shaped ? graph.limiter : graph.analyser;
            end.connect(join);
            if (fx.wet > 0) graph.reverb.connect(join);
            if (fx.night) graph.night.connect(graph.limiter);
            if (fx.night || shaped) graph.limiter.connect(graph.analyser);
        }

        function applyVolume(immediate) {
            const level = state.muted ? 0 : state.volume;
            if (graph) ramp(graph.volume.gain, level * level, immediate ? 0 : 0.03);
            else decks.forEach(deck => { deck.audio.volume = level * level; });
        }

        function applyLevel(deck, immediate) {
            if (graph && deck.track) ramp(deck.level.gain, loudnessGain(deck.track, state.normalize), immediate ? 0 : 0.6);
        }

        // Equal-power curve, so a blend never dips in the middle.
        function fadeDeck(deck, to, seconds) {
            clearTimeout(deck.timer);
            if (!graph) return;
            const now = graph.context.currentTime;
            const param = deck.fade.gain;
            const from = clamp(param.value, 0, 1);
            param.cancelScheduledValues(now);
            if (!seconds) { param.setValueAtTime(to, now); return; }
            const curve = new Float32Array(33);
            for (let i = 0; i < 33; i++) {
                const u = i / 32;
                curve[i] = to > from ? from + (to - from) * Math.sin(u * Math.PI / 2) : to + (from - to) * Math.cos(u * Math.PI / 2);
            }
            param.setValueAtTime(from, now);
            param.setValueCurveAtTime(curve, now + 0.001, seconds);
        }

        // ---- decks

        function setStatus(status) {
            if (state.disposed || state.status === status) return;
            state.status = status;
            const running = status === 'playing' || status === 'buffering';
            if (running && !ticker) ticker = setInterval(tick, TICK_MS);
            if (!running && ticker) { clearInterval(ticker); ticker = 0; }
            options.onState(status);
        }

        function clearDeck(deck) {
            clearTimeout(deck.timer);
            deck.track = null;
            deck.audio.pause();
            if (deck.audio.getAttribute('src')) {
                deck.audio.removeAttribute('src');
                deck.audio.load();
            }
        }

        function fillDeck(deck, track) {
            clearTimeout(deck.timer);
            deck.track = track;
            deck.audio.preload = 'auto';
            deck.audio.src = track.url;
            deck.audio.playbackRate = state.speed;
            deck.audio.defaultPlaybackRate = state.speed;
            deck.audio.preservesPitch = state.keepPitch;
            applyLevel(deck, true);
        }

        const startOf = track => (state.skipSilence && track.analysis && track.analysis.start > 0.25 ? track.analysis.start : 0);

        function endOf(deck) {
            const duration = deck.audio.duration;
            if (!Number.isFinite(duration)) return duration;
            const analysis = deck.track && deck.track.analysis;
            return state.skipSilence && analysis && analysis.end > duration * 0.5 && duration - analysis.end > 0.4 ? Math.min(duration, analysis.end) : duration;
        }

        async function start(deck) {
            if (graph && graph.context.state !== 'running') await graph.context.resume().catch(() => {});
            await deck.audio.play();
        }

        function dropNext() {
            clearTimeout(handover);
            handover = 0;
            if (state.ready) {
                state.ready = null;
                clearDeck(spare());
            }
        }

        async function askNext() {
            if (state.ready || state.asking) return;
            state.asking = true;
            const owner = state.track;
            try {
                const track = await options.next();
                if (!track || state.disposed || owner !== state.track || spare().timer) return;
                state.ready = track;
                fillDeck(spare(), track);
            } catch (_) { /* the ended event asks again */ } finally {
                state.asking = false;
            }
        }

        // The prepared deck becomes the running one.
        function takeOver(seconds) {
            clearTimeout(handover);
            handover = 0;
            const old = live();
            const deck = spare();
            const track = state.ready;
            if (!track) return false;
            state.ready = null;
            state.loop = null;
            state.live = 1 - state.live;
            state.track = track;
            markLive();
            const begin = startOf(track);
            if (begin && deck.audio.currentTime < begin) deck.audio.currentTime = begin;
            fadeDeck(deck, seconds > 0.2 ? 0 : 1, 0);
            if (seconds > 0.2) fadeDeck(deck, 1, seconds);
            fadeDeck(old, 0, Math.max(0.05, seconds));
            old.timer = setTimeout(() => { old.timer = 0; clearDeck(old); }, Math.max(0.12, seconds) * 1000 + 60);
            options.advance(track);
            options.onTrack(track);
            start(deck).then(() => setStatus('playing')).catch(() => fail(deck));
            return true;
        }

        function markLive() {
            decks.forEach((deck, i) => deck.audio.toggleAttribute('data-live', i === state.live));
        }

        function tick() {
            if (state.disposed) return;
            const deck = live();
            const audio = deck.audio;
            const time = audio.currentTime;
            const end = endOf(deck);
            options.onTime(time, audio.duration);
            tickSleep();
            if (state.loop && state.loop.b && time >= state.loop.b) { audio.currentTime = state.loop.a; return; }
            if (audio.paused || state.loop || !Number.isFinite(end)) return;
            const left = (end - time) / state.speed;
            const blend = Math.min(state.crossfade, (end - startOf(deck.track)) / state.speed / 3);
            if (left < PREPARE_SECONDS + blend && !(state.sleep && state.sleep.atEnd)) askNext();
            if (!state.ready || state.sleep && state.sleep.atEnd) return;
            if (blend > 0.2) {
                if (left <= blend) takeOver(Math.max(0.3, left));
            } else if (left < 0.6 && !handover) {
                // Close to the end a precise timer joins the songs.
                handover = setTimeout(() => { handover = 0; if (!live().audio.paused) takeOver(0.05); }, Math.max(0, left * 1000 - 45));
            }
        }

        function fail(deck) {
            if (state.disposed || deck !== live() || !deck.track) return;
            if (deck.audio.error || deck.audio.networkState === 3) {
                state.wanted = false;
                setStatus('error');
            } else setStatus('paused');
        }

        decks.forEach(deck => {
            const audio = deck.audio;
            const on = (name, handler) => audio.addEventListener(name, () => { if (!state.disposed && deck === live()) handler(); });
            on('playing', () => { state.errors = 0; setStatus('playing'); });
            on('waiting', () => { if (!audio.paused) setStatus('buffering'); });
            on('pause', () => { if (!audio.ended && deck.track && !state.moving) setStatus('paused'); });
            on('play', () => { state.wanted = true; if (state.status !== 'playing') setStatus('buffering'); });
            on('loadedmetadata', () => options.onTime(audio.currentTime, audio.duration));
            on('durationchange', () => options.onTime(audio.currentTime, audio.duration));
            on('seeked', () => options.onTime(audio.currentTime, audio.duration));
            on('error', () => { if (deck.track) { state.wanted = false; setStatus('error'); } });
            on('ended', async () => {
                if (state.loop && state.loop.b) { audio.currentTime = state.loop.a; start(deck).catch(() => fail(deck)); return; }
                if (state.sleep && state.sleep.atEnd) { finishSleep(); return; }
                if (state.ready) { takeOver(0); return; }
                setStatus('ended');
                const owner = state.track;
                await askNext();
                if (state.ready && owner === state.track && state.status === 'ended') takeOver(0);
                else if (state.status === 'ended') state.wanted = false;
            });
        });

        // ---- sleep timer

        function tickSleep() {
            const sleep = state.sleep;
            if (!sleep || sleep.atEnd) return;
            const left = (sleep.until - Date.now()) / 1000;
            if (graph && left < SLEEP_FADE) ramp(graph.volume.gain, Math.pow(clamp(left / SLEEP_FADE, 0, 1), 1.6) * (state.muted ? 0 : state.volume * state.volume), 0.1);
            if (left <= 0) finishSleep();
        }

        function finishSleep() {
            state.sleep = null;
            api.pause();
            setTimeout(() => { if (!state.disposed) applyVolume(true); }, 400);
            if (options.onSleep) options.onSleep();
        }

        const api = {
            get status() { return state.status; },
            get track() { return state.track; },
            get time() { return live().audio.currentTime || 0; },
            get duration() { const d = live().audio.duration; return Number.isFinite(d) ? d : (state.track && state.track.duration) || 0; },
            get playing() { return state.status === 'playing' || state.status === 'buffering'; },
            get analyser() { return graph ? graph.analyser : null; },
            get context() { return graph ? graph.context : null; },
            get chain() { return graph ? graph.chain : null; },
            get failed() { return !!live().audio.error; },
            get loop() { return state.loop; },
            get sleep() { return state.sleep; },
            get effects() { return Object.assign({}, state.effects); },
            get settings() { return { volume: state.volume, muted: state.muted, speed: state.speed, keepPitch: state.keepPitch, crossfade: state.crossfade, normalize: state.normalize, skipSilence: state.skipSilence }; },

            // Puts a song on air. at: start position, fade: blend in seconds.
            async load(track, autoplay, at) {
                const mixable = options.canMix(track);
                if (!mixable && !graph) state.plain = true;
                dropNext();
                state.loop = null;
                const running = api.playing && !live().audio.paused;
                const blend = running && graph ? clamp(state.crossfade * 0.35, 0.25, 2) : 0;
                state.moving += 1;
                try {
                    if (blend && !spare().timer) {
                        // Skipping blends briefly instead of cutting.
                        const old = live();
                        state.live = 1 - state.live;
                        fadeDeck(old, 0, blend);
                        old.timer = setTimeout(() => { old.timer = 0; clearDeck(old); }, blend * 1000 + 80);
                    } else {
                        clearDeck(spare());
                        clearDeck(live());
                    }
                    const deck = live();
                    markLive();
                    state.track = track;
                    state.wanted = !!autoplay;
                    fillDeck(deck, track);
                    if (graph) { fadeDeck(deck, 0, 0); fadeDeck(deck, 1, blend || 0.02); }
                    const begin = at || startOf(track);
                    if (begin) deck.audio.currentTime = begin;
                    options.onTrack(track);
                    options.onTime(begin, track.duration);
                    if (!autoplay) { setStatus('paused'); return; }
                    buildGraph();
                    applyLevel(deck, true);
                    setStatus('buffering');
                    await start(deck);
                } catch (error) {
                    // A newer song interrupts this one; that is no failure.
                    if (error && error.name === 'AbortError') return;
                    if (state.track === track) fail(live());
                } finally {
                    state.moving -= 1;
                }
            },
            async play() {
                const deck = live();
                if (!deck.track) return;
                buildGraph();
                applyLevel(deck, true);
                if (graph) { fadeDeck(deck, 0, 0); fadeDeck(deck, 1, TAP_FADE); }
                state.wanted = true;
                try {
                    if (state.status === 'error') { const at = deck.audio.currentTime; deck.audio.load(); if (at) deck.audio.currentTime = at; }
                    await start(deck);
                } catch (error) {
                    if (!error || error.name !== 'AbortError') fail(deck);
                }
            },
            pause() {
                const deck = live();
                state.wanted = false;
                clearTimeout(handover);
                handover = 0;
                if (spare().timer) clearDeck(spare());
                deck.audio.pause();
                if (deck.track) setStatus('paused');
            },
            toggle: () => (api.playing ? (api.pause(), Promise.resolve()) : api.play()),
            seek(seconds) {
                const deck = live();
                const limit = api.duration;
                if (!deck.track || !limit) return;
                if (handover) { clearTimeout(handover); handover = 0; }
                const time = clamp(seconds, 0, Math.max(0, limit - 0.15));
                deck.audio.currentTime = time;
                options.onTime(time, limit);
            },
            stop() {
                dropNext();
                decks.forEach(clearDeck);
                state.track = null;
                state.wanted = false;
                state.loop = null;
                setStatus('idle');
                options.onTrack(null);
                options.onTime(0, 0);
            },
            // The queue changed: whatever was prepared may be wrong now.
            refreshNext() { dropNext(); },
            // The analysis of a song arrived while it plays.
            refreshTrack(track) { decks.forEach(deck => { if (deck.track === track) applyLevel(deck, false); }); },
            setVolume(value) { state.volume = clamp(Number(value) || 0, 0, 1); if (state.volume > 0) state.muted = false; applyVolume(false); },
            setMuted(muted) { state.muted = !!muted; applyVolume(false); },
            setSpeed(speed) {
                state.speed = clamp(Number(speed) || 1, 0.25, 4);
                decks.forEach(deck => { deck.audio.playbackRate = deck.audio.defaultPlaybackRate = state.speed; });
            },
            setKeepPitch(keep) { state.keepPitch = !!keep; decks.forEach(deck => { deck.audio.preservesPitch = state.keepPitch; }); },
            setCrossfade(seconds) { state.crossfade = clamp(Number(seconds) || 0, 0, 12); },
            setNormalize(on) { state.normalize = !!on; decks.forEach(deck => applyLevel(deck, false)); },
            setSkipSilence(on) { state.skipSilence = !!on; },
            setEffects(next) { state.effects = normalizeEffects(Object.assign({}, state.effects, next)); applyEffects(false); },
            // First call marks A, the second B, the third ends the loop.
            cycleLoop() {
                const now = api.time;
                if (!state.loop) state.loop = { a: now, b: 0 };
                else if (!state.loop.b && now > state.loop.a + 0.3) { state.loop.b = now; dropNext(); live().audio.currentTime = state.loop.a; }
                else state.loop = null;
                return state.loop;
            },
            setSleep(minutes) {
                state.sleep = minutes === 'track' ? { atEnd: true } : minutes > 0 ? { until: Date.now() + minutes * 60000, minutes } : null;
                applyVolume(false);
                if (state.sleep && state.sleep.atEnd) dropNext();
            },
            dispose() {
                if (state.disposed) return;
                state.disposed = true;
                clearInterval(ticker);
                clearTimeout(handover);
                decks.forEach(clearDeck);
                if (graph) graph.context.close().catch(() => {});
                graph = null;
            }
        };
        return api;
    }

    const exported = Object.freeze({ create, loudnessGain, normalizeEffects, DEFAULT_EFFECTS, SPACES: Object.keys(SPACES) });
    rootScope.AudioPlayerEngine = exported;
    if (typeof module !== 'undefined' && module.exports) module.exports = exported;
})(typeof window !== 'undefined' ? window : globalThis);
