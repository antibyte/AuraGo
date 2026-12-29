/* StarTrader sfx: WebAudio playback of every game effect (buses, polyphony, loops, settings) and the SimEvent to effect mapping. */
(function (root) {
    'use strict';
    const ST = root.StarTrader = root.StarTrader || {};

    const MIN = 0.0001;
    const MAX_VOICES = 24;
    const RATE_LIMIT_S = 0.03;
    const BUS_GAIN = Object.freeze({ weapons: 0.8, impacts: 1.0, engine: 0.55, ui: 0.6, alerts: 0.7 });
    const PRIORITY = Object.freeze({ alerts: 3, impacts: 2, weapons: 1, engine: 1, ui: 1 });
    const NAME_CAPS = Object.freeze({
        laser_pulse: 6, flak: 6, point_defence: 6, explosion_small: 5, explosion_large: 5, shield_hit: 6, hull_hit: 6,
        mining_hit: 4, mining_warn: 1, legend_appear: 1, whale_song: 1
    });
    const DEFAULT_CAP = 3;
    const LOOPS = Object.freeze(['engine', 'jump_charge', 'alarm', 'scan', 'beam']);
    const NAMES = Object.freeze([
        'laser_pulse', 'laser_beam', 'plasma', 'railgun', 'ion', 'flak', 'point_defence', 'missile_launch', 'mine_drop',
        'explosion_small', 'explosion_large', 'shield_hit', 'hull_hit', 'flyby', 'shield_pulse', 'pod_scoop', 'cruise_engage', 'cruise_disengage',
        'jump', 'jump_in', 'dock_clamp', 'launch', 'afterburner', 'alarm_once', 'siren', 'missile_lock', 'hail_chime',
        'scan_sweep', 'message', 'buy', 'sell', 'error', 'click', 'hover', 'tab', 'level_up', 'mission_accept',
        'mission_complete', 'mission_fail', 'signal_open', 'signal_good', 'signal_bad', 'mining_laser', 'mining_hit', 'mining_crack',
        'mining_warn', 'dice_roll', 'dice_win', 'dice_lose', 'crew_join', 'legend_appear', 'whale_song', 'autopilot_on', 'deal'
    ]);

    function clamp(v, lo, hi) {
        const n = Number(v);
        if (!Number.isFinite(n)) return lo;
        return n < lo ? lo : (n > hi ? hi : n);
    }

    function recipes() {
        return ST.sfxRecipes && ST.sfxRecipes.RECIPES ? ST.sfxRecipes.RECIPES : {};
    }

    // ---- SimEvent to effect ----

    const FIRE = Object.freeze({
        pulse_laser: ['laser_pulse', 1], beam_laser: ['laser_beam', 1], plasma_cannon: ['plasma', 1], railgun: ['railgun', 1],
        ion_disruptor: ['ion', 1], flak_cannon: ['flak', 1], seeker_missile: ['missile_launch', 1],
        torpedo: ['missile_launch', 0.7], emp_missile: ['missile_launch', 1.2], mine: ['mine_drop', 1],
        gun_turret: ['laser_pulse', 0.8], point_defence: ['point_defence', 1], mining_laser: ['mining_laser', 1]
    });
    const KIND_FALLBACK = Object.freeze({ bolt: 'laser_pulse', beam: 'laser_beam', missile: 'missile_launch', mine: 'mine_drop' });

    function involves(ev, id) {
        if (id === undefined || id === null) return false;
        return ev.owner === id || ev.id === id || ev.target === id || ev.by === id;
    }

    function fireCue(ev) {
        const item = typeof ev.item === 'string' ? ev.item : '';
        if (Object.prototype.hasOwnProperty.call(FIRE, item)) return FIRE[item];
        let kind = null;
        try {
            const def = ST.equipment && ST.equipment.get ? ST.equipment.get(item) : null;
            kind = def && def.weapon ? def.weapon.kind : null;
        } catch (e) { kind = null; }
        return kind && KIND_FALLBACK[kind] ? [KIND_FALLBACK[kind], 1] : null;
    }

    function explodeName(ev) {
        try {
            const hull = ST.hulls && ST.hulls.get ? ST.hulls.get(ev.hull) : null;
            if (hull && hull.size >= 3) return 'explosion_large';
        } catch (e) { /* unknown hull: small explosion */ }
        return 'explosion_small';
    }

    function cue(name, gain, pitch, pan, extra) {
        const c = { name: name, opts: { gain: gain, pitch: pitch, pan: pan } };
        if (extra) Object.keys(extra).forEach(function (k) { c[k] = extra[k]; });
        return c;
    }

    // The sim emits these without a position: they are addressed to the player and always heard.
    const ADDRESSED = Object.freeze({ msg: true, alarm: true, hail: true, signal: true });
    // The arrival of a legend is meant for the player however far away she turns up.
    const STAGED = Object.freeze({ legend: true });

    function eventSound(ev, view) {
        if (!ev || typeof ev.type !== 'string') return null;
        const v = view || {};
        const hasPos = Number.isFinite(ev.x) && Number.isFinite(ev.y);
        const addressed = ADDRESSED[ev.type] === true && !hasPos;
        const mine = involves(ev, v.playerId) || addressed || STAGED[ev.type] === true;
        let atten = 1;
        let pan = 0;
        if (!mine) {
            if (!hasPos) return null;
            if (Number.isFinite(v.x) && Number.isFinite(v.y)) {
                const dist = Math.hypot(ev.x - v.x, ev.y - v.y);
                atten = Math.pow(Math.max(0, 1 - dist / 2400), 1.6);
                if (atten < 0.03) return null;
                pan = clamp((ev.x - v.x) / 900, -1, 1);
            }
        }
        if (Number.isFinite(v.pan) && hasPos) pan = clamp(v.pan, -1, 1);
        switch (ev.type) {
            case 'fire': {
                const f = fireCue(ev);
                if (!f) return null;
                return cue(f[0], (mine ? 0.7 : 1) * atten, f[1], pan);
            }
            case 'hit': {
                const ownHull = v.playerId != null && ev.target === v.playerId;
                const outgoing = v.playerId != null && ev.by === v.playerId && !ownHull;
                const gain = atten * (ev.kind === 'beam' ? 0.36 : 1) * (outgoing ? 0.65 : 1);
                return cue(ev.shield ? 'shield_hit' : 'hull_hit', gain, ev.shield ? (ownHull ? 0.85 : 1.15) : 1, pan);
            }
            case 'shield': return cue('shield_hit', atten, ev.state === 'down' ? 0.58 : 1.25, pan);
            case 'pulse':
                if (ev.state === 'start') return cue('shield_pulse', 1, 1, 0);
                return ev.perfect ? [cue('shield_hit', 0.8, 1.4, pan), cue('pod_scoop', 0.46, 1.35, 0)] : cue('shield_hit', 0.74, 1.1, pan);
            // The player's own ship going up is always the big one, whatever its hull size.
            case 'explode': return cue(v.playerId !== undefined && v.playerId !== null && ev.id === v.playerId ? 'explosion_large' : explodeName(ev), atten, 1, pan);
            case 'jumpout': {
                const jump = cue('jump', atten, 1, pan);
                if (!mine) return jump;
                // Two cues; the array also carries the first cue's fields so that a caller that expects one cue still plays the jump.
                const both = [jump, cue('jump_charge', 1, 1, 0, { stop: true })];
                both.name = jump.name;
                both.opts = jump.opts;
                return both;
            }
            case 'jumpin': return cue('jump_in', atten, 1, pan);
            case 'travel':
                if (ev.state === 'travel') return cue('jump', 0.5, 1.3, 0);
                return ev.state === 'drop' ? cue('jump_in', 0.55, 1.2, 0) : null;
            case 'dock': return mine ? cue('dock_clamp', 1, 1, 0) : null;
            case 'launch': return mine ? cue('launch', 1, 1, 0) : null;
            case 'scoop': return mine ? cue('pod_scoop', 1, 1, 0) : null;
            case 'hail':
                // An NPC calling the player rings once; the later states belong to the comm screen, which has its own sound.
                if (addressed && ev.state !== 'incoming') return null;
                return cue('hail_chime', atten, 1, pan);
            case 'crime': return v.playerId !== undefined && v.playerId !== null && ev.by === v.playerId ? cue('siren', 1, 1, 0) : null;
            case 'msg':
                // Plain information is silent (the effect of the action already sounds); warnings and dangers beep.
                if (addressed && (!ev.level || ev.level === 'info')) return null;
                return cue('message', atten, 1, pan);
            case 'alarm':
                if (ev.reason === 'missile') return cue('missile_lock', atten, 1, pan);
                if (ev.reason === 'police') return cue('siren', 0.8 * atten, 1, pan);
                return cue('alarm_once', (ev.level === 'warn' ? 0.7 : 1) * atten, 1, pan);
            case 'blast': return ev.r > 0 ? cue('explosion_small', 0.8 * atten, 1, pan) : null;
            case 'collide': return cue('hull_hit', 0.8 * atten, 0.8, pan);
            case 'charge': return mine ? cue('jump_charge', 1, 1, 0, ev.state === 'cancel' ? { stop: true } : { loop: true }) : null;
            case 'cruise':
                return mine ? cue(ev.on ? 'cruise_engage' : 'cruise_disengage', 1, 1, 0) : null;
            case 'rock':
                // a beam on the vein rings brighter than one on plain stone: the ear finds the good side too
                if (ev.state === 'hit') return cue('mining_hit', (ev.vein ? 1 : 0.75) * atten, ev.vein ? 1.35 : 1, pan);
                if (ev.state === 'warn') return cue('mining_warn', atten, 1, pan);
                if (ev.state === 'break') return cue('mining_crack', atten, 1, pan);
                return ev.state === 'blast' ? cue('mining_crack', 1.3 * atten, 0.7, pan) : null;
            case 'signal': return ev.state === 'ready' ? cue('signal_open', atten, 1, pan) : null;
            case 'legend': return ev.state === 'spawn' ? cue('legend_appear', 1, 1, 0) : null;
            default: return null;
        }
    }

    // ---- WebAudio player ----

    function create(settings) {
        const cfg = settings || {};
        let volume = clamp(cfg.sfx === undefined ? 0.8 : cfg.sfx, 0, 1);
        let muted = cfg.muted === true;
        let ctx = null, master = null, limiter = null, noiseBuffer = null, shapeCurve = null, unlocking = null, bank = null;
        let disposed = false, suspendedByUs = false, nextId = 1, dropped = 0;
        const buses = {};
        const voices = [];          // live one-shot voices, oldest first
        const loops = {};           // name -> handle
        const lastStart = {};

        function masterLevel() { return muted ? 0 : volume * volume * 0.9; }

        function applyMaster() {
            if (!master || !ctx) return;
            try { master.gain.setTargetAtTime(masterLevel(), ctx.currentTime, 0.03); } catch (e) { /* context closing */ }
        }

        function buildGraph() {
            master = ctx.createGain();
            master.gain.value = masterLevel();
            limiter = ctx.createDynamicsCompressor();
            limiter.threshold.value = -6;
            limiter.knee.value = 0;
            limiter.ratio.value = 20;
            limiter.attack.value = 0.002;
            limiter.release.value = 0.12;
            master.connect(limiter);
            limiter.connect(ctx.destination);
            Object.keys(BUS_GAIN).forEach(function (name) {
                const bus = ctx.createGain();
                bus.gain.value = BUS_GAIN[name];
                bus.connect(master);
                buses[name] = bus;
            });
            const n = Math.max(1, Math.floor(ctx.sampleRate * 2));
            noiseBuffer = ctx.createBuffer(1, n, ctx.sampleRate);
            const data = noiseBuffer.getChannelData(0);
            for (let i = 0; i < n; i++) data[i] = Math.random() * 2 - 1;
            shapeCurve = new Float32Array(256);
            for (let i = 0; i < 256; i++) shapeCurve[i] = Math.tanh(3 * ((i / 255) * 2 - 1));
        }

        function unlock() {
            if (disposed) return Promise.resolve(false);
            if (unlocking) return unlocking;
            unlocking = new Promise(function (resolve) {
                try {
                    if (!ctx) {
                        const AC = root.AudioContext || root.webkitAudioContext;
                        if (!AC) { resolve(false); return; }
                        ctx = new AC({ latencyHint: 'interactive' });
                        buildGraph();
                        // the recordings; until one is there, and where there is none, its recipe plays
                        bank = ST.sfxSamples && ST.sfxSamples.open ? ST.sfxSamples.open(ctx) : null;
                    }
                    suspendedByUs = false;
                    const r = ctx.state === 'running' ? null : ctx.resume();
                    if (r && typeof r.then === 'function') {
                        r.then(function () { resolve(!disposed && ctx.state === 'running'); }, function () { resolve(false); });
                    } else {
                        resolve(!disposed && ctx.state === 'running');
                    }
                } catch (e) {
                    resolve(false);
                }
            }).then(function (ok) { unlocking = null; return ok; });
            return unlocking;
        }

        // The VoiceKit handed to the recipes. Every node it creates is released by finish().
        function makeVoice(name, recipe, opts, loop) {
            const o = opts || {};
            const when = loop ? 0 : clamp(o.when || 0, 0, 5);
            const v = {
                id: nextId++, name: name, bus: recipe.bus, priority: PRIORITY[recipe.bus] || 1, loop: loop, recipe: recipe,
                ctx: ctx, t0: ctx.currentTime + when, dur: recipe.dur, pitch: clamp(o.pitch === undefined ? 1 : o.pitch, 0.25, 4),
                params: { throttle: 0, boost: 0, cruise: 0 }, state: null, nodes: [], sources: [], pending: 0, built: false, done: false,
                fading: false, out: null, panner: null, anchor: null
            };
            const pitched = new Set();
            const primed = new Set();
            function keep(node) { v.nodes.push(node); return node; }
            v.out = keep(ctx.createGain());
            const gainValue = clamp(o.gain === undefined ? 1 : o.gain, 0, 2);
            if (loop) v.out.gain.value = MIN; else v.out.gain.value = gainValue;
            const panValue = clamp(o.pan || 0, -1, 1);
            if (Number.isFinite(o.endPan)) v.endPan = clamp(o.endPan, -1, 1);
            let sink = buses[v.bus] || master;
            if (typeof ctx.createStereoPanner === 'function') {
                v.panner = keep(ctx.createStereoPanner());
                v.panner.pan.value = panValue;
                v.out.connect(v.panner);
                v.panner.connect(sink);
            } else {
                v.out.connect(sink);
            }
            v.osc = function (type, freq, raw) {
                const node = keep(ctx.createOscillator());
                node.type = type;
                node.frequency.value = raw ? freq : freq * v.pitch;
                if (!raw) pitched.add(node.frequency);
                return node;
            };
            v.noise = function () {
                const node = keep(ctx.createBufferSource());
                node.buffer = noiseBuffer;
                node.loop = true;
                node.playbackRate.value = v.pitch;
                return node;
            };
            // A recording takes the place of the recipe: the same pitch, bus, pan and level rules apply to it.
            v.sample = function (s) {
                const node = keep(ctx.createBufferSource());
                const rate = v.pitch * (s.rate || 1);
                const full = s.buffer.duration / rate;
                node.buffer = s.buffer;
                node.playbackRate.value = rate;
                v.dur = s.shot > 0 ? Math.min(s.shot, full) : full;
                const g = v.gain(s.gain);
                if (v.dur < full) {
                    g.gain.setValueAtTime(s.gain, v.t0 + v.dur * 0.6);
                    g.gain.linearRampToValueAtTime(0, v.t0 + v.dur);
                }
                node.connect(g);
                g.connect(v.out);
                v.start(node, 0);
                return node;
            };
            // The stretch of a recording that repeats for as long as the voice is held.
            v.heldSample = function (s, raw) {
                const node = keep(ctx.createBufferSource());
                node.buffer = s.buffer;
                node.loop = true;
                node.loopStart = s.from;
                node.loopEnd = s.to;
                node.playbackRate.value = raw ? 1 : v.pitch;
                return node;
            };
            v.filter = function (type, freq, q) {
                const node = keep(ctx.createBiquadFilter());
                node.type = type;
                node.frequency.value = freq;
                node.Q.value = q === undefined ? 0.7 : q;
                return node;
            };
            v.gain = function (value) {
                const node = keep(ctx.createGain());
                node.gain.value = value === undefined ? 1 : value;
                return node;
            };
            v.shaper = function () {
                const node = keep(ctx.createWaveShaper());
                node.curve = shapeCurve;
                return node;
            };
            // a factor a little around 1, so that a sound that repeats all the time never repeats exactly
            v.vary = function (spread) { return 1 - spread + Math.random() * 2 * spread; };
            v.env = function (g, peak, attack, decay, at) {
                const p = g.gain, a = at || 0;
                if (!primed.has(g)) { primed.add(g); p.setValueAtTime(MIN, v.t0); }
                p.setValueAtTime(MIN, v.t0 + a);
                p.exponentialRampToValueAtTime(Math.max(peak, MIN), v.t0 + a + attack);
                p.exponentialRampToValueAtTime(MIN, v.t0 + a + attack + decay);
            };
            v.sweep = function (param, from, to, time, at, curve) {
                const k = pitched.has(param) ? v.pitch : 1, a = at || 0;
                param.setValueAtTime(from * k, v.t0 + a);
                if (curve === 'lin') param.linearRampToValueAtTime(to * k, v.t0 + a + time);
                else param.exponentialRampToValueAtTime(to * k, v.t0 + a + time);
            };
            v.start = function (src, at, stopAt) {
                const a = at || 0;
                const requested = stopAt === undefined ? v.dur : stopAt;
                let end = requested;
                if (Number.isFinite(v.dur)) end = Math.min(requested, v.dur + 0.05);
                src.start(v.t0 + a);
                if (Number.isFinite(end)) src.stop(v.t0 + Math.max(end, a + 0.001));
                v.sources.push(src);
                if (!v.anchor) v.anchor = src;
                v.pending++;
                src.onended = function () {
                    v.pending--;
                    if (v.built && v.pending <= 0) finish(v);
                };
            };
            return v;
        }

        function detach(v) {
            const i = voices.indexOf(v);
            if (i >= 0) voices.splice(i, 1);
            if (v.loop && loops[v.name] && loops[v.name].voice === v) delete loops[v.name];
        }

        function finish(v) {
            if (v.done) return;
            v.done = true;
            detach(v);
            v.nodes.forEach(function (n) { try { n.disconnect(); } catch (e) { /* already detached */ } });
        }

        function abort(v) {
            v.built = true;
            v.sources.forEach(function (s) { try { s.stop(); } catch (e) { /* not started */ } });
            finish(v);
        }

        function fade(v, seconds) {
            if (v.fading || v.done) return;
            v.fading = true;
            detach(v);
            const t = ctx.currentTime;
            try {
                const p = v.out.gain;
                p.cancelScheduledValues(t);
                p.setValueAtTime(Math.max(p.value, MIN), t);
                p.linearRampToValueAtTime(0, t + seconds);
            } catch (e) { /* context closing */ }
            v.sources.forEach(function (s) { try { s.stop(t + seconds + 0.005); } catch (e) { /* not started */ } });
            if (v.waiting) finish(v);
        }

        function oldest(filter) {
            for (let i = 0; i < voices.length; i++) if (filter(voices[i])) return voices[i];
            return null;
        }

        function playOne(name, opts) {
            if (disposed || !ctx || muted || volume <= 0 || suspendedByUs || ctx.state === 'closed') return 0;
            const recipe = recipes()[name];
            if (!recipe || recipe.loop) return 0;
            const now = ctx.currentTime;
            if (lastStart[name] !== undefined && now - lastStart[name] < RATE_LIMIT_S) return 0;
            const priority = PRIORITY[recipe.bus] || 1;
            const cap = NAME_CAPS[name] || DEFAULT_CAP;
            let same = voices.filter(function (x) { return x.name === name; });
            while (same.length >= cap) {
                fade(same[0], 0.015);
                same = voices.filter(function (x) { return x.name === name; });
            }
            if (voices.length >= MAX_VOICES) {
                const victim = oldest(function (x) { return x.priority <= priority; });
                if (!victim) { dropped++; return 0; }
                fade(victim, 0.015);
            }
            const v = makeVoice(name, recipe, opts, false);
            const rec = bank ? bank.take(name) : null;
            if (rec && rec.wait) {
                // The file is here and is being decoded: the voice takes its place now and sounds a few milliseconds later.
                v.waiting = true;
                v.built = true;
                lastStart[name] = now;
                voices.push(v);
                rec.wait.then(function (got) {
                    if (v.done || disposed || !ctx) return;
                    v.waiting = false;
                    v.t0 = Math.max(v.t0, ctx.currentTime);
                    try {
                        if (got) v.sample(got); else recipe.build(v);
                    } catch (e) {
                        abort(v);
                        return;
                    }
                    if (v.pending <= 0) finish(v);
                });
                return v.id;
            }
            try {
                if (rec) v.sample(rec); else recipe.build(v);
            } catch (e) {
                abort(v);
                return 0;
            }
            v.built = true;
            lastStart[name] = now;
            if (v.pending <= 0) { finish(v); return 0; }
            voices.push(v);
            return v.id;
        }

        // play(name, opts) plays one effect by name; play(cue) plays one cue ({ name, opts, loop?, stop? }) as returned
        // by eventSound; play([cue, ...]) plays every cue of a list. A one-shot cue is played, a loop cue starts that
        // loop (once), a stop cue fades the running loop out. Return value: the voice id (a number, 0 when nothing
        // started) for a name or a single cue, and an array with one such number per cue for an array. The array that
        // eventSound returns for the player's jumpout is such a list; its first-cue name/opts fields are not used here.
        function play(first, opts) {
            if (Array.isArray(first)) return first.map(function (c) { return playCue(c); });
            if (first && typeof first === 'object') return playCue(first);
            return playOne(first, opts);
        }

        function playCue(c) {
            if (!c || typeof c !== 'object' || typeof c.name !== 'string') return 0;
            if (c.stop) {
                const h = loops[c.name];
                if (h) h.stop();
                return 0;
            }
            if (c.loop) {
                const h = loop(c.name, c.opts);
                return h && h.voice ? h.voice.id : 0;
            }
            return playOne(c.name, c.opts);
        }

        function loop(name, opts) {
            if (disposed || !ctx || ctx.state === 'closed') return null;
            const row = recipes()[name];
            // a one-shot with a held form (the mining laser) can also sound for as long as it is held
            const recipe = row && !row.loop && row.held ? row.held : row;
            if (!recipe || !recipe.loop) return null;
            if (loops[name]) return loops[name];
            const o = opts || {};
            const v = makeVoice(name, recipe, o, true);
            // A held recording: some recipes lay it under themselves (attach), others step aside for it.
            const rec = bank && typeof recipe.attach === 'function' ? bank.hold(name) : null;
            const later = rec && typeof rec.then === 'function';
            try {
                recipe.build(v, rec && !later ? rec : null);
            } catch (e) {
                abort(v);
                if (bank && recipe.attach) bank.letGo(name);
                return null;
            }
            if (later) {
                rec.then(function (got) {
                    if (!got || stopped || v.done || disposed) return;
                    try { recipe.attach(v, got); } catch (e) { /* the recipe goes on alone */ }
                });
            }
            let stopped = false;
            v.built = true;
            const target = Math.max(clamp(o.gain === undefined ? 1 : o.gain, 0, 2), MIN);
            const t = ctx.currentTime;
            v.out.gain.setValueAtTime(MIN, t);
            v.out.gain.exponentialRampToValueAtTime(target, t + 0.05);
            const handle = {
                voice: v,
                set: function (p) {
                    if (stopped || v.done || !p) return;
                    const now = ctx.currentTime;
                    if (p.gain !== undefined) v.out.gain.setTargetAtTime(Math.max(clamp(p.gain, 0, 2), MIN), now, 0.05);
                    if (p.pan !== undefined && v.panner) v.panner.pan.setTargetAtTime(clamp(p.pan, -1, 1), now, 0.05);
                    if (p.pitch !== undefined) v.pitch = clamp(p.pitch, 0.25, 4);
                    if (p.throttle !== undefined) v.params.throttle = clamp(p.throttle, 0, 1);
                    if (p.boost !== undefined) v.params.boost = p.boost ? 1 : 0;
                    if (p.cruise !== undefined) v.params.cruise = p.cruise ? 1 : 0;
                    if (typeof recipe.update === 'function') {
                        try { recipe.update(v, v.params); } catch (e) { /* a bad update must not stop the game */ }
                    }
                },
                stop: function (fadeSec) {
                    if (stopped) return;
                    stopped = true;
                    if (loops[name] === handle) delete loops[name];
                    if (bank && recipe.attach) bank.letGo(name);
                    const f = Math.max(0.01, fadeSec === undefined ? 0.15 : Number(fadeSec) || 0);
                    const now = ctx.currentTime;
                    try {
                        const p = v.out.gain;
                        p.cancelScheduledValues(now);
                        p.setValueAtTime(Math.max(p.value, MIN), now);
                        p.exponentialRampToValueAtTime(MIN, now + f);
                    } catch (e) { /* context closing */ }
                    v.sources.forEach(function (s) { try { s.stop(now + f + 0.02); } catch (e) { /* not started */ } });
                }
            };
            loops[name] = handle;
            if (v.pending <= 0) finish(v);
            return handle;
        }

        function setVolume(value) {
            volume = clamp(value, 0, 1);
            applyMaster();
        }

        function setMuted(value) {
            muted = value === true;
            applyMaster();
        }

        function suspend() {
            if (disposed || !ctx || ctx.state !== 'running') return;
            suspendedByUs = true;
            try { const r = ctx.suspend(); if (r && r.catch) r.catch(function () {}); } catch (e) { /* ignore */ }
        }

        function resume() {
            if (disposed || !ctx) return;
            suspendedByUs = false;
            if (ctx.state !== 'suspended') return;
            try { const r = ctx.resume(); if (r && r.catch) r.catch(function () {}); } catch (e) { /* ignore */ }
        }

        function dispose() {
            if (disposed) return;
            disposed = true;
            const live = voices.slice();
            Object.keys(loops).forEach(function (n) { live.push(loops[n].voice); delete loops[n]; });
            live.forEach(function (v) {
                v.sources.forEach(function (s) { try { s.stop(); } catch (e) { /* not started or ended */ } });
                finish(v);
            });
            voices.length = 0;
            if (bank) bank.dispose();
            bank = null;
            if (ctx) {
                try { const r = ctx.close(); if (r && r.catch) r.catch(function () {}); } catch (e) { /* ignore */ }
            }
            buses.weapons = buses.impacts = buses.engine = buses.ui = buses.alerts = null;
            master = limiter = noiseBuffer = shapeCurve = null;
        }

        function stats() {
            return {
                state: disposed ? 'closed' : (ctx ? (suspendedByUs ? 'suspended' : ctx.state) : 'locked'),
                voices: voices.length, dropped: dropped, loops: Object.keys(loops).length, bank: bank ? bank.stats() : null
            };
        }

        return {
            unlock: unlock, play: play, loop: loop, setVolume: setVolume, setMuted: setMuted,
            suspend: suspend, resume: resume, dispose: dispose, stats: stats
        };
    }

    ST.sfx = { NAMES: NAMES, LOOPS: LOOPS, create: create, eventSound: eventSound };
})(typeof window !== 'undefined' ? window : globalThis);
