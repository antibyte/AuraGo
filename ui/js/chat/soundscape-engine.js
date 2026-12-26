// AuraGo Chat — soundscape engine (Web Audio), loaded only after the sound was switched on.
// A pack is a folder with manifest.json; nothing here knows any particular theme.
//
//   beds    -> lfo -> level -> [atmosphere] \
//   music   -> deck fade -> trim -> [music]  \
//   shots   -> lowpass -> gain -> pan -> [effects] -> mix -> duck -> presence -> output
//                                 \-> wet -> reverb /         -> limiter -> trim -> soft clip -> speakers
(function () {
    'use strict';

    const DUCK_DB = -18;
    const DUCK_DOWN_S = 0.4;
    const DUCK_UP_S = 1.2;
    const MAX_RANDOM_VOICES = 3;
    const MAX_EVENT_VOICES = 6;
    const MAX_SCENE_VOICES = 4; // of the event voices, so that chat sounds still find one
    const EVENT_GAP_S = { sent: 0.25, received: 0.25, start: 1, done: 1, error: 1 };
    const CHIME_WINDOW_S = 4;
    const LIMIT_THRESHOLD_DB = -3;
    const LIMIT_RATIO = 20;
    // DynamicsCompressorNode adds its own make-up gain of 0.6 x the reduction at full scale.
    const LIMIT_MAKEUP_DB = -LIMIT_THRESHOLD_DB * (1 - 1 / LIMIT_RATIO) * 0.6;

    const dbToGain = db => Math.pow(10, db / 20);

    // A manifest number or [min, max] range.
    function pick(value, rng, fallback) {
        if (Array.isArray(value)) return value[0] + (value[value.length - 1] - value[0]) * rng();
        return typeof value === 'number' ? value : fallback;
    }

    // Whether a clock time lies in [from, to) hours; the range may run over midnight. No range means always.
    function hourIn(hours, date) {
        if (!Array.isArray(hours)) return true;
        const hour = date.getHours() + date.getMinutes() / 60;
        return hours[0] <= hours[1] ? hour >= hours[0] && hour < hours[1] : hour >= hours[0] || hour < hours[1];
    }

    // Per shot changes from the detail of an activity event; anything that is not a finite number is ignored.
    function shotTweak(detail) {
        const clamp = (value, lo, hi, fallback) => (Number.isFinite(value) ? Math.min(hi, Math.max(lo, value)) : fallback);
        return {
            pan: clamp(detail?.pan, -1, 1),
            gainDb: clamp(detail?.gainDb, -24, 6, 0),
            rate: clamp(detail?.rate, 0.5, 2, 1)
        };
    }

    function seededRandom(seed) {
        let a = seed >>> 0;
        return function () {
            a = (a + 0x6D2B79F5) >>> 0;
            let t = a;
            t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    // Every index once per round, never the same one twice in a row (also across rounds).
    function shuffleBag(count, rng, order) {
        let bag = [];
        let last = -1;
        return function () {
            if (!bag.length) {
                bag = Array.from({ length: count }, (_, i) => i);
                if (order !== 'sequence') {
                    for (let i = bag.length - 1; i > 0; i--) {
                        const j = Math.floor(rng() * (i + 1));
                        [bag[i], bag[j]] = [bag[j], bag[i]];
                    }
                    if (bag.length > 1 && bag[0] === last) bag.push(bag.shift());
                }
            }
            last = bag.shift();
            return last;
        };
    }

    // Rate limit per event type; "received" and "done" share one answer chime, and all scene sounds
    // share the pack's sceneGapS unless they have priority.
    function eventGate() {
        const last = new Map();
        let chime = -Infinity;
        let lastScene = -Infinity;
        return function (type, now, minGapS, sceneGapS, priority) {
            const gap = minGapS > 0 ? minGapS : (EVENT_GAP_S[type] || 0.25);
            if (now - (last.has(type) ? last.get(type) : -Infinity) < gap) return false;
            const answer = type === 'received' || type === 'done';
            if (answer && now - chime < CHIME_WINDOW_S) return false;
            const scene = type.startsWith('scene:');
            if (scene && !priority && now - lastScene < sceneGapS) return false;
            if (scene) lastScene = now;
            last.set(type, now);
            if (answer || type === 'error') chime = now;
            return true;
        };
    }

    // reasons: Map(reason -> silence). Silence wins over ducking.
    function duckGain(reasons) {
        if (!reasons.size) return 1;
        return Array.from(reasons.values()).some(Boolean) ? 0 : dbToGain(DUCK_DB);
    }

    // Times of the random one shots, all in AudioContext seconds.
    function randomSchedule(entries, rng, now) {
        const items = entries.map(entry => {
            const lo = pick(entry.everyS && entry.everyS[0], rng, 30);
            const hi = pick(entry.everyS && entry.everyS[1], rng, lo * 2);
            return { entry, lo, hi, nextAt: now + lo * 0.3 + (hi * 0.6 - lo * 0.3) * rng(), playing: false, file: -1, bag: shuffleBag([].concat(entry.src || []).length, rng) };
        });
        return {
            items,
            // Draws the next time; "soon" is used when a slot was busy.
            plan(item, from, soon) {
                item.nextAt = from + (soon ? 3 + 5 * rng() : item.lo + (item.hi - item.lo) * rng());
                if (!soon) item.file = -1;
            },
            // True when this item may start now: one voice per kind, at most three together.
            free(item) {
                return !item.playing && items.filter(other => other.playing).length < MAX_RANDOM_VOICES;
            }
        };
    }

    // Stereo noise with a 60 dB decay and a one pole low pass, normalised to unit energy.
    // Computed in slices so the main thread is never blocked for long.
    async function impulse(sampleRate, decayS, lowpassHz, seed, create, pause) {
        const length = Math.max(1, Math.floor(sampleRate * decayS));
        const buffer = create(2, length, sampleRate);
        const rng = seededRandom(seed);
        const a = 1 - Math.exp(-2 * Math.PI * lowpassHz / sampleRate);
        const step = Math.pow(10, -3 / length);
        const slice = 4096;
        for (let channel = 0; channel < 2; channel++) {
            const data = buffer.getChannelData(channel);
            let low = 0;
            let envelope = 1;
            let energy = 0;
            for (let start = 0; start < length; start += slice) {
                for (let i = start, end = Math.min(length, start + slice); i < end; i++) {
                    low += a * ((rng() * 2 - 1) * envelope - low);
                    envelope *= step;
                    data[i] = low;
                    energy += low * low;
                }
                await pause();
            }
            const scale = 1 / Math.sqrt(energy || 1);
            for (let start = 0; start < length; start += slice) {
                for (let i = start, end = Math.min(length, start + slice); i < end; i++) data[i] *= scale;
                await pause();
            }
        }
        return buffer;
    }

    // Unity up to 0.7, then a soft knee that never exceeds -2 dBFS.
    function clipCurve() {
        const curve = new Float32Array(2049);
        const knee = 0.7;
        const ceiling = 0.794;
        for (let i = 0; i < curve.length; i++) {
            const x = i / 1024 - 1;
            const m = Math.abs(x);
            curve[i] = m <= knee ? x : Math.sign(x) * (knee + (ceiling - knee) * Math.tanh((m - knee) / (ceiling - knee)));
        }
        return curve;
    }

    // A gain whose current value is known without reading the AudioParam (cancelAndHoldAtTime and
    // .value during automation differ between browsers).
    function ramp(ctx, param, initial) {
        let from = initial;
        let to = initial;
        let t0 = 0;
        let t1 = 0;
        let exponential = false;
        param.value = initial;
        function at(t) {
            if (t >= t1) return to;
            if (t <= t0) return from;
            const k = (t - t0) / (t1 - t0);
            return exponential ? from * Math.pow(Math.max(to, 1e-4) / from, k) : from + (to - from) * k;
        }
        return {
            value: () => at(ctx.currentTime),
            to(target, seconds, exp) {
                if (target === to) return;
                const now = ctx.currentTime;
                const current = at(now);
                exponential = !!exp;
                from = exponential ? Math.max(current, 1e-4) : current;
                to = target;
                t0 = now;
                t1 = now + Math.max(0.005, seconds);
                param.cancelScheduledValues(now);
                param.setValueAtTime(from, now);
                if (exponential) {
                    param.exponentialRampToValueAtTime(Math.max(target, 1e-4), t1);
                    if (target < 1e-4) param.setValueAtTime(target, t1);
                } else {
                    param.linearRampToValueAtTime(target, t1);
                }
            }
        };
    }

    // Equal power fade on a music deck as short linear segments (cancellable everywhere).
    function powerFade(ctx, param, rising, seconds) {
        const now = ctx.currentTime;
        const curve = k => (rising ? Math.sin : Math.cos)(k * Math.PI / 2);
        param.cancelScheduledValues(now);
        param.setValueAtTime(Math.max(0, curve(0)), now);
        for (let i = 1; i <= 24; i++) param.linearRampToValueAtTime(Math.max(0, curve(i / 24)), now + seconds * i / 24);
    }

    const nextTask = () => new Promise(resolve => {
        const channel = new MessageChannel();
        channel.port1.onmessage = () => { channel.port1.close(); resolve(); };
        channel.port2.postMessage(0);
    });

    function create(options) {
        const manifestUrl = new URL(options.manifestUrl, document.baseURI);
        const onState = typeof options.onState === 'function' ? options.onState : function () {};
        const settings = Object.assign({ master: 0.6, atmosphere: 1, music: 0.7, effects: 0.8 }, options.settings);
        const rng = seededRandom((Date.now() ^ (Math.random() * 0x7fffffff)) >>> 0);
        const abort = new AbortController();
        const buffers = new Map();
        const reasons = new Map();
        const beds = [];
        const shots = new Set();
        const waiting = new Set(); // event sounds that hold a voice while their file loads
        const gate = eventGate();
        const bags = new Map();

        let ctx = null;
        let nodes = null;
        let manifest = null;
        let schedule = null;
        let music = null;
        let loading = null;
        let timer = 0;
        let suspendTimer = 0;
        let stopTimer = 0;
        let stopDone = null;
        let busy = false;
        let hidden = false;
        let stopped = false;
        let disposed = false;
        let failed = false;
        let ready = false;
        let entered = false;
        let bedsAt = 0;         // next look at the clock for beds with hours
        let loadedBytes = 0;
        let peak = 0;
        let samples = null;
        let lastReport = '';
        let capture = null;

        const running = () => !disposed && !!ctx && ctx.state === 'running';

        function url(src) {
            const full = new URL(src, manifestUrl);
            full.search = manifestUrl.search;
            return full.href;
        }

        // One decode per file; a file that fails only silences itself.
        function load(src) {
            if (!buffers.has(src)) {
                buffers.set(src, fetch(url(src), { signal: abort.signal })
                    .then(response => {
                        if (!response.ok) throw new Error('HTTP ' + response.status);
                        return response.arrayBuffer();
                    })
                    .then(data => {
                        loadedBytes += data.byteLength;
                        return ctx.decodeAudioData(data);
                    })
                    .catch(error => {
                        if (!disposed) console.warn('[soundscape] could not load', src, error);
                        return null;
                    }));
            }
            return buffers.get(src);
        }

        function report() {
            if (disposed) return;
            let status = 'starting';
            if (failed) status = 'error';
            else if (ready) status = running() || hidden ? 'playing' : 'waiting';
            else if (ctx && ctx.state !== 'running') status = 'waiting';
            let now = null;
            if (status === 'playing') {
                const sound = Array.from(shots).reverse().find(shot => shot.name && shot.audible);
                const deck = music && music.active;
                if (sound) now = { type: 'sound', id: sound.name };
                else if (deck && deck.playing && settings.music > 0) now = { type: 'music', index: deck.index, total: manifest.music.tracks.length };
                else now = { type: 'ambience' };
            }
            const state = { status, now };
            const key = JSON.stringify(state);
            if (key === lastReport) return;
            lastReport = key;
            onState(state);
        }

        function gainNode(value, target) {
            const node = ctx.createGain();
            node.gain.value = value;
            if (target) node.connect(target);
            return node;
        }

        function buildGraph() {
            const Context = window.AudioContext || window.webkitAudioContext;
            ctx = new Context({ latencyHint: 'balanced' });
            ctx.onstatechange = report;
            const clip = ctx.createWaveShaper();
            clip.curve = clipCurve();
            clip.connect(ctx.destination);
            const meter = ctx.createAnalyser();
            meter.fftSize = 32768;
            samples = new Float32Array(meter.fftSize);
            clip.connect(meter);
            const trim = gainNode(dbToGain(-LIMIT_MAKEUP_DB), clip);
            const limiter = ctx.createDynamicsCompressor();
            limiter.threshold.value = LIMIT_THRESHOLD_DB;
            limiter.ratio.value = LIMIT_RATIO;
            limiter.knee.value = 0;
            limiter.attack.value = 0.003;
            limiter.release.value = 0.25;
            limiter.connect(trim);
            const master = gainNode(0, limiter);
            const output = gainNode(1, master);
            const presence = gainNode(1, output);
            const duck = gainNode(1, presence);
            const atmosphere = gainNode(0, duck);
            const musicBus = gainNode(0, duck);
            const effects = gainNode(0, duck);
            const reverb = ctx.createConvolver();
            reverb.normalize = false;
            const wetReturn = gainNode(0.5, duck);
            reverb.connect(wetReturn);
            const wet = gainNode(0, reverb);
            nodes = {
                clip, meter, reverb, atmosphereIn: atmosphere, musicIn: musicBus, effectsIn: effects, wetIn: wet,
                master: ramp(ctx, master.gain, 0),
                output: ramp(ctx, output.gain, 1),
                presence: ramp(ctx, presence.gain, hidden ? 0 : 1),
                duck: ramp(ctx, duck.gain, duckGain(reasons)),
                atmosphere: ramp(ctx, atmosphere.gain, 0),
                music: ramp(ctx, musicBus.gain, 0),
                effects: ramp(ctx, effects.gain, 0),
                wet: ramp(ctx, wet.gain, 0)
            };
        }

        function applyLevels(seconds) {
            if (!nodes) return;
            const level = key => Math.min(1, Math.max(0, Number(settings[key]) || 0));
            nodes.master.to(level('master') * dbToGain((manifest && manifest.gainDb) || 0), seconds);
            nodes.atmosphere.to(level('atmosphere'), seconds);
            nodes.music.to(level('music'), seconds);
            nodes.effects.to(level('effects'), seconds);
            nodes.wet.to(level('effects'), seconds);
        }

        // Beds --------------------------------------------------------------------------------

        function bedGain(spec) {
            const only = spec.busyOnly || (manifest.busy && manifest.busy.bed === spec.id);
            if ((only && !busy) || !hourIn(spec.hours, new Date())) return 0;
            return dbToGain((spec.gainDb || 0) + (busy ? spec.busyDb || 0 : 0));
        }

        function startBed(spec) {
            const bed = { id: spec.id, spec, level: null, sources: [] };
            beds.push(bed);
            return load(spec.src).then(buffer => {
                if (!buffer || disposed) return false;
                const level = gainNode(0, nodes.atmosphereIn);
                const swell = gainNode(1, level);
                const source = ctx.createBufferSource();
                source.buffer = buffer;
                source.loop = true;
                source.connect(swell);
                source.start(0, rng() * buffer.duration);
                bed.sources.push(source);
                const lfo = spec.lfo;
                if (lfo && lfo.depthDb && lfo.periodS) {
                    const high = dbToGain(lfo.depthDb / 2);
                    const low = dbToGain(-lfo.depthDb / 2);
                    swell.gain.value = (high + low) / 2;
                    const osc = ctx.createOscillator();
                    osc.frequency.value = 1 / lfo.periodS;
                    const depth = gainNode((high - low) / 2);
                    osc.connect(depth);
                    depth.connect(swell.gain);
                    osc.start();
                    bed.sources.push(osc);
                }
                bed.level = ramp(ctx, level.gain, 0);
                bed.level.to(bedGain(spec), 1.2);
                return true;
            });
        }

        function setBusy(value) {
            if (busy === value) return;
            busy = value;
            if (!manifest) return;
            const times = manifest.busy || {};
            beds.forEach(bed => { if (bed.level) bed.level.to(bedGain(bed.spec), value ? times.attackS || 1.8 : times.releaseS || 5); });
        }

        // One shots ---------------------------------------------------------------------------

        function playShot(buffer, spec, kind, when, name, rate, tweak = shotTweak()) {
            const source = ctx.createBufferSource();
            source.buffer = buffer;
            source.playbackRate.value = pick(spec.rate, rng, rate || 1) * tweak.rate;
            const chain = [source];
            const cutoff = pick(spec.lowpassHz, rng, 0);
            if (cutoff) {
                const filter = ctx.createBiquadFilter();
                filter.type = 'lowpass';
                filter.frequency.value = cutoff;
                chain.push(filter);
            }
            chain.push(gainNode(dbToGain(pick(spec.gainDb, rng, -18) + tweak.gainDb)));
            const panner = ctx.createStereoPanner();
            panner.channelCount = 2;
            panner.channelCountMode = 'explicit';
            panner.pan.value = tweak.pan ?? pick(spec.pan, rng, 0);
            chain.push(panner);
            for (let i = 1; i < chain.length; i++) chain[i - 1].connect(chain[i]);
            panner.connect(nodes.effectsIn);
            const send = gainNode(pick(spec.wet, rng, (manifest.space && manifest.space.wet) || 0), nodes.wetIn);
            panner.connect(send);
            chain.push(send);
            const shot = { kind, name, source, audible: false, startAt: when, item: null };
            shots.add(shot);
            source.onended = () => {
                shots.delete(shot);
                chain.forEach(node => node.disconnect());
                if (shot.item) shot.item.playing = false;
                report();
            };
            source.start(when);
            return shot;
        }

        const nameOf = src => String(src).replace(/^.*\//, '').replace(/(-\d+)?\.[a-z0-9]+$/i, '');

        function playEvent(type, detail) {
            const spec = manifest && manifest.events && manifest.events[type];
            if (!spec || !running() || hidden || stopped || duckGain(reasons) === 0) return;
            const list = [].concat(spec.src || []);
            if (!list.length) return;
            const scene = type.startsWith('scene:');
            const voices = Array.from(shots).filter(shot => shot.kind === 'event').concat(Array.from(waiting));
            if (voices.length >= MAX_EVENT_VOICES || (scene && voices.filter(voice => voice.scene).length >= MAX_SCENE_VOICES)) return;
            if (!gate(type, ctx.currentTime, spec.minGapS, manifest.sceneGapS, spec.priority)) return;
            if (!bags.has(type)) bags.set(type, shuffleBag(list.length, rng));
            const src = list[bags.get(type)()];
            const asked = ctx.currentTime;
            const tweak = shotTweak(detail);
            const claim = { scene };
            waiting.add(claim);
            load(src).then(buffer => {
                waiting.delete(claim);
                // A sound that arrives late no longer belongs to what happened.
                if (!buffer || !running() || hidden || stopped || ctx.currentTime - asked > 1.5) return;
                const name = spec.name || (scene ? nameOf(src) : '');
                playShot(buffer, spec, 'event', ctx.currentTime + 0.01, name, 0.97 + 0.06 * rng(), tweak).scene = scene;
                report();
            });
        }

        function tickRandom(now) {
            if (!schedule) return;
            schedule.items.forEach(item => {
                const list = [].concat(item.entry.src || []);
                if (!list.length || item.nextAt - now > 4) return;
                if (item.file < 0) {
                    item.file = item.bag();
                    item.buffer = null;
                    load(list[item.file]).then(buffer => { item.buffer = buffer; });
                }
                if (item.nextAt - now > 1.5) return;
                if (hidden || duckGain(reasons) === 0 || !schedule.free(item)) {
                    schedule.plan(item, now, true);
                    return;
                }
                if (!item.buffer) {
                    if (now - item.nextAt > 5) schedule.plan(item, now, false);
                    return;
                }
                const when = Math.max(item.nextAt, now + 0.02);
                const shot = playShot(item.buffer, item.entry, 'random', when, item.entry.id || nameOf(list[item.file]));
                shot.item = item;
                item.playing = true;
                schedule.plan(item, when, false);
            });
        }

        // Music -------------------------------------------------------------------------------

        function setupMusic() {
            const spec = manifest.music;
            if (!spec || !spec.tracks || !spec.tracks.length) return;
            const trim = gainNode(dbToGain(spec.gainDb || 0), nodes.musicIn);
            music = { next: shuffleBag(spec.tracks.length, rng, spec.order), nextAt: 0, active: null, failures: 0, first: true };
            music.decks = [0, 1].map(() => {
                const el = new Audio();
                el.preload = 'auto';
                const source = ctx.createMediaElementSource(el);
                const fader = gainNode(0, trim);
                source.connect(fader);
                const deck = { el, source, fader, index: -1, playing: false, fading: false, handover: false, wanted: false };
                el.addEventListener('playing', () => {
                    if (disposed || !deck.wanted) return;
                    deck.wanted = false;
                    deck.playing = true;
                    music.failures = 0;
                    let fade = fadeSeconds(deck);
                    // A crossfade starts only now, so a slow load never leaves a hole.
                    const old = music.decks.find(other => other !== deck && other.handover);
                    if (old) {
                        old.handover = false;
                        fade = Math.max(0.05, Math.min(fade, secondsLeft(old)));
                        powerFade(ctx, old.fader.gain, false, fade);
                    }
                    powerFade(ctx, fader.gain, true, music.first ? Math.min(3, fade) : fade);
                    music.first = false;
                    ready = true;
                    report();
                });
                el.addEventListener('ended', () => {
                    deck.playing = false;
                    if (music.active === deck && !deck.fading) music.nextAt = ctx.currentTime + pick(spec.gapS, rng, 0);
                    report();
                });
                el.addEventListener('error', () => {
                    if (disposed || deck.index < 0) return;
                    console.warn('[soundscape] could not play', spec.tracks[deck.index].src);
                    deck.playing = false;
                    deck.wanted = false;
                    music.failures += 1;
                    if (music.failures < spec.tracks.length) music.nextAt = ctx.currentTime + 2;
                    checkFailed();
                    report();
                });
                return deck;
            });
        }

        const trackLength = deck => (isFinite(deck.el.duration) ? deck.el.duration : manifest.music.tracks[deck.index].seconds || 60);
        const secondsLeft = deck => trackLength(deck) - deck.el.currentTime;
        const fadeSeconds = deck => Math.min(manifest.music.fadeS || 10, trackLength(deck) / 3);

        function playDeck(deck) {
            const promise = deck.el.play();
            // Refused without a user gesture: start() tries again on the next one.
            if (promise) promise.catch(() => {});
        }

        function startTrack() {
            const deck = music.decks[music.active === music.decks[0] ? 1 : 0];
            deck.index = music.next();
            deck.fading = false;
            deck.handover = false;
            deck.playing = false;
            deck.wanted = true;
            deck.fader.gain.cancelScheduledValues(ctx.currentTime);
            deck.fader.gain.setValueAtTime(0, ctx.currentTime);
            deck.el.src = url(manifest.music.tracks[deck.index].src);
            music.active = deck;
            music.nextAt = null;
            playDeck(deck);
        }

        function tickMusic(now) {
            if (!music) return;
            const deck = music.active;
            const spec = manifest.music;
            if (deck && deck.playing && !deck.fading) {
                const left = secondsLeft(deck);
                // Early enough to load the next piece before the crossfade has to begin.
                if (left <= fadeSeconds(deck) + 1) {
                    deck.fading = true;
                    const gap = pick(spec.gapS, rng, 0);
                    if (gap > 0) {
                        powerFade(ctx, deck.fader.gain, false, Math.max(0.05, left));
                        music.nextAt = now + left + gap;
                    } else {
                        // No gap: equal power crossfade into the next piece.
                        deck.handover = true;
                        music.nextAt = now;
                    }
                }
            }
            if (music.nextAt !== null && now >= music.nextAt && !hidden) startTrack();
        }

        // Life cycle ----------------------------------------------------------------------------

        function checkFailed() {
            const bedsDead = beds.every(bed => bed.done && !bed.level);
            const musicDead = !music || music.failures >= manifest.music.tracks.length;
            if (bedsDead && musicDead && (beds.length || music)) failed = true;
        }

        function tick() {
            if (disposed || !ctx) return;
            nodes.meter.getFloatTimeDomainData(samples);
            for (let i = 0; i < samples.length; i++) if (Math.abs(samples[i]) > peak) peak = Math.abs(samples[i]);
            if (!running() || stopped || !manifest) return;
            if (ready && !entered && !hidden) {
                entered = true;
                playEvent('enter');
            }
            if (ctx.currentTime >= bedsAt) {
                bedsAt = ctx.currentTime + 20;
                beds.forEach(bed => { if (bed.level && bed.spec.hours) bed.level.to(bedGain(bed.spec), 8); });
            }
            tickRandom(ctx.currentTime);
            tickMusic(ctx.currentTime);
            shots.forEach(shot => { shot.audible = ctx.currentTime >= shot.startAt; });
            report();
        }

        function startTimer() {
            clearInterval(timer);
            timer = setInterval(tick, 200);
        }

        async function boot() {
            const response = await fetch(manifestUrl.href, { signal: abort.signal });
            if (!response.ok) throw new Error('HTTP ' + response.status);
            const data = await response.json();
            if (disposed) return false;
            if (!data || data.schema !== 1) throw new Error('unsupported soundscape manifest');
            manifest = data;
            applyLevels(0.05);
            const space = manifest.space || {};
            impulse(ctx.sampleRate, space.decayS || 2.5, space.lowpassHz || 3000, 20261221,
                (channels, length, rate) => ctx.createBuffer(channels, length, rate), nextTask)
                .then(buffer => { if (!disposed) nodes.reverb.buffer = buffer; });
            schedule = randomSchedule(manifest.random || [], rng, ctx.currentTime);
            setupMusic();
            (manifest.beds || []).forEach(spec => {
                const pending = startBed(spec);
                const bed = beds[beds.length - 1];
                pending.then(ok => {
                    bed.done = true;
                    if (ok) ready = true;
                    else if (!disposed) checkFailed();
                    report();
                });
            });
            if (music) startTrack();
            if (!beds.length && !music) ready = true;
            startTimer();
            report();
            return true;
        }

        function start() {
            if (disposed) return Promise.resolve(false);
            if (!ctx) buildGraph();
            if (stopped) {
                stopped = false;
                clearTimeout(stopTimer);
                if (stopDone) stopDone();
                nodes.output.to(1, 0.6);
                if (timer === 0 && manifest) startTimer();
            }
            if (!hidden) {
                const resumed = ctx.resume();
                if (resumed) resumed.then(report, () => {});
                if (music && music.active && (music.active.wanted || music.active.playing) && music.active.el.paused) playDeck(music.active);
            } else {
                // Created in a background tab: load, but stay suspended until it is shown.
                ctx.suspend().catch(() => {});
            }
            if (!loading) {
                failed = false;
                loading = boot().catch(error => {
                    if (disposed) return false;
                    console.warn('[soundscape]', error);
                    failed = true;
                    loading = null;
                    report();
                    return false;
                });
            }
            report();
            return loading;
        }

        function pauseDecks() {
            if (music) music.decks.forEach(deck => deck.el.pause());
        }

        function stop(args) {
            const fadeS = args && args.fadeS !== undefined ? args.fadeS : 1.2;
            if (disposed || !ctx) return Promise.resolve();
            stopped = true;
            nodes.output.to(0, fadeS);
            clearTimeout(stopTimer);
            if (stopDone) stopDone();
            return new Promise(resolve => {
                stopDone = resolve;
                stopTimer = setTimeout(() => {
                    stopDone = null;
                    clearInterval(timer);
                    timer = 0;
                    pauseDecks();
                    if (!disposed) ctx.suspend().catch(() => {});
                    resolve();
                }, fadeS * 1000 + 60);
            });
        }

        function dispose() {
            if (disposed) return;
            disposed = true;
            abort.abort();
            clearInterval(timer);
            clearTimeout(suspendTimer);
            clearTimeout(stopTimer);
            if (stopDone) stopDone();
            beds.forEach(bed => bed.sources.forEach(source => source.stop()));
            shots.forEach(shot => { shot.source.onended = null; shot.source.stop(); });
            shots.clear();
            if (music) music.decks.forEach(deck => {
                deck.el.pause();
                deck.el.removeAttribute('src');
                deck.el.load();
                deck.source.disconnect();
            });
            if (capture) capture.stream.getTracks().forEach(track => track.stop());
            beds.length = 0;
            buffers.clear();
            music = null;
            if (ctx) {
                ctx.onstatechange = null;
                ctx.close().catch(() => {});
            }
        }

        function setLevels(next) {
            Object.assign(settings, next);
            applyLevels(0.08);
            report();
        }

        function activity(type, detail) {
            if (type === 'busy') setBusy(true);
            else if (type === 'idle') setBusy(false);
            playEvent(String(type), detail);
        }

        function duck(reason, on, args) {
            const before = duckGain(reasons);
            if (on) reasons.set(reason, !!(args && args.silence));
            else reasons.delete(reason);
            const after = duckGain(reasons);
            // Down exponentially (even in dB), up linearly so the return is heard from the start.
            if (nodes && after !== before) nodes.duck.to(after, after < before ? DUCK_DOWN_S : DUCK_UP_S, after < before);
        }

        function setHidden(value) {
            value = !!value;
            if (hidden === value || disposed) return;
            hidden = value;
            clearTimeout(suspendTimer);
            if (!ctx) return;
            if (hidden) {
                nodes.presence.to(0, 1.5);
                suspendTimer = setTimeout(() => {
                    pauseDecks();
                    ctx.suspend().catch(() => {});
                }, 3000);
            } else if (!stopped) {
                start();
                nodes.presence.to(1, 2);
            }
            report();
        }

        function stats() {
            const deck = music && music.active;
            return {
                contextState: ctx ? ctx.state : 'none',
                playing: ready && running() && !hidden && !stopped,
                voices: shots.size,
                beds: beds.map(bed => ({ id: bed.id, gain: bed.level ? bed.level.value() : 0 })),
                music: { index: deck ? deck.index : -1, time: deck ? deck.el.currentTime : 0 },
                ducked: Array.from(reasons.keys()),
                peakDb: peak > 0 ? 20 * Math.log10(peak) : -Infinity,
                loadedBytes
            };
        }

        // The finished signal, for tests.
        function captureStream() {
            if (!ctx || disposed) return null;
            if (!capture) {
                capture = ctx.createMediaStreamDestination();
                nodes.clip.connect(capture);
            }
            return capture.stream;
        }

        return { start, stop, dispose, setLevels, activity, duck, setHidden, stats, captureStream };
    }

    if (typeof window !== 'undefined') window.AuraSoundscapeEngine = { create };
    // Node unit test of the scheduler and ducking rules.
    if (typeof module === 'object' && module.exports) {
        module.exports = { pick, hourIn, shotTweak, seededRandom, shuffleBag, eventGate, duckGain, randomSchedule, impulse, clipCurve, ramp, dbToGain };
    }
})();
