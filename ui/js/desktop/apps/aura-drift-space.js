/* Aura Drift - audio space: the stage between the sound sources and the master.
 *
 * AD.createAudioSpace(ctx, nodes) takes the master, the limiter and the level buses of aura-drift-audio.js and gives back
 * one input per kind of sound:
 *   engine, sfx, amb, world, music - level moves, moments (countdown, air, vacuum), air shelf and stereo width
 *   ui, hit                        - straight to the master: cues stay in the centre, explosions survive the vacuum
 *   send                           - the shared reverb: an open space per biome and a short dense one under bridges
 * It also plays the pass-by air of everything that stands beside the road (AD.passPoints, one list sorted by arc length,
 * walked with an index). Every module is optional: without this one the sounds go to the level buses dry. */
(function () {
    'use strict';
    const AD = window.AuraDriftCore;
    const clamp = AD.clamp;

    /* sec: length, rt: decay time to -60 dB, pre: pre-delay, bright: 0 dull .. 1 open, level: return gain,
       attack: fade-in of the diffuse tail, taps: [seconds, gain, pan] discrete echoes,
       trim: dB that brings a normal race on this biome to -16..-17 LUFS (fast open tracks run hotter than tight ones). */
    const SPACES = {
        /* street canyon: a slap between two house fronts and its flutter */
        metro:    { trim: 0.2, sec: 1.2, rt: 1.0, pre: 0.012, bright: 0.6, level: 0.75, attack: 0.02, taps: [[0.055, 0.9, -0.8], [0.108, 0.7, 0.8], [0.163, 0.45, -0.6], [0.22, 0.3, 0.6]] },
        /* wide halls of steel */
        industry: { trim: -1.7, sec: 2.2, rt: 2.0, pre: 0.025, bright: 0.62, level: 0.6, attack: 0.03, taps: [[0.031, 0.5, -0.5], [0.047, 0.45, 0.6], [0.083, 0.35, -0.7], [0.129, 0.3, 0.3]] },
        harbour:  { trim: 1.0, sec: 2.0, rt: 1.8, pre: 0.03, bright: 0.55, level: 0.55, attack: 0.035, taps: [[0.064, 0.5, 0.7], [0.142, 0.35, -0.8], [0.29, 0.2, 0.4]] },
        /* mountains: little tail, clear late echoes */
        alpine:   { trim: -3.2, sec: 2.2, rt: 1.5, pre: 0.05, bright: 0.45, level: 0.5, attack: 0.09, taps: [[0.27, 1.0, -0.7], [0.55, 0.6, 0.75], [0.86, 0.35, -0.4], [1.31, 0.18, 0.5]] },
        glacier:  { trim: -0.7, sec: 2.4, rt: 1.8, pre: 0.045, bright: 0.68, level: 0.5, attack: 0.08, taps: [[0.22, 0.9, 0.7], [0.47, 0.55, -0.75], [0.78, 0.3, 0.3], [1.18, 0.16, -0.4]] },
        /* dry and open */
        desert:   { trim: -1.5, sec: 0.4, rt: 0.35, pre: 0.008, bright: 0.55, level: 0.18, attack: 0.004, taps: [[0.018, 0.4, 0.2]] },
        salt:     { trim: -3.5, sec: 0.35, rt: 0.3, pre: 0.008, bright: 0.62, level: 0.14, attack: 0.004, taps: [[0.012, 0.4, -0.2]] },
        /* soft and diffuse */
        forest:   { trim: -0.6, sec: 1.0, rt: 0.9, pre: 0.018, bright: 0.28, level: 0.42, attack: 0.07, taps: [] },
        /* under a deck: short, dense and close */
        covered:  { sec: 1.2, rt: 1.05, pre: 0.003, bright: 0.5, level: 1.15, attack: 0.002, taps: [[0.006, 1.0, -0.6], [0.011, 0.9, 0.7], [0.017, 0.7, -0.3], [0.023, 0.6, 0.4], [0.034, 0.45, -0.7], [0.047, 0.35, 0.6]] }
    };
    AD.AUDIO_SPACES = SPACES;

    /* Seeded, so a biome always sounds the same. */
    function impulse(ctx, spec, seed) {
        const rate = ctx.sampleRate, length = Math.max(1, Math.floor(rate * spec.sec));
        const buffer = ctx.createBuffer(2, length, rate);
        const start = Math.floor(rate * spec.pre);
        let state = seed >>> 0 || 1;
        const random = () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 2147483648 - 1; };
        for (let ch = 0; ch < 2; ch++) {
            const data = buffer.getChannelData(ch), len = data.length;
            let lp = 0;
            for (let i = start; i < len; i++) {
                const t = (i - start) / rate;
                /* the highs die faster than the lows: the low-pass closes along the tail */
                const open = clamp(spec.bright * (1 - 0.75 * t / spec.sec), 0.06, 1);
                lp += open * (random() - lp);
                const rise = spec.attack > 0 ? Math.min(1, t / spec.attack) : 1;
                data[i] = lp * rise * Math.pow(10, -3 * t / spec.rt) * Math.min(1, (len - i) / (rate * 0.05));
            }
            for (const tap of spec.taps) {
                const at = start + Math.floor(rate * (tap[0] + (ch ? 0.0013 : 0)));
                const side = 0.5 + (ch ? 0.5 : -0.5) * tap[2];
                /* a wall gives back a short smear, not a click */
                for (let j = 0; j < 90 && at + j < len; j++) data[at + j] += tap[1] * side * random() * (1 - j / 90) * 1.6;
            }
        }
        return buffer;
    }

    /* ---- what stands beside the road ------------------------------------------------------------ */
    const PASS = {
        grandstand: ['pass.stand', 1], hoarding: ['pass.post', 0.7], camper_van: ['pass.post', 0.75], hotdog_stand: ['pass.post', 0.6], rain_shelter: ['pass.post', 0.7],
        marshal_post: ['pass.post', 0.85], photo_tower: ['pass.post', 0.9], road_sign: ['pass.post', 0.75], windsock: ['pass.post', 0.55], balloon_bunch: ['pass.post', 0.4],
        gnome_statue: ['pass.post', 0.5], fan_camp: ['pass.post', 0.45]
    };
    const passCache = new WeakMap();

    /* { points: [{ s, x, y, group, k }] sorted by s, cover: [{ s, half, k }] } for a track. Scenery only: it reads the
       placements of the renderer, it never changes them. */
    AD.passPoints = function (track, scatterMeta) {
        const known = passCache.get(track);
        if (known && (known.scatter || !scatterMeta)) return known;
        const points = [], cover = [];
        const add = (s, x, y, group, k) => points.push({ s: s, x: x, y: y, group: group, k: k });
        let furniture = [], scatter = [];
        try { if (typeof AD.furnitureProps === 'function') furniture = AD.furnitureProps(track) || []; } catch (_) { furniture = []; }
        for (const p of furniture) {
            if (p.bridge) {
                add(p.s, p.x, p.y, 'pass.bridge', 1);
                cover.push({ s: p.s, half: 16, k: 1 });
            } else if (p.name === 'gantry' || p.name === 'inflatable_arch') {
                add(p.s, p.x, p.y, 'pass.bridge', p.name === 'gantry' ? 0.6 : 0.45);
                cover.push({ s: p.s, half: 7, k: 0.45 });
            } else if (PASS[p.name]) add(p.s, p.x, p.y, PASS[p.name][0], PASS[p.name][1]);
        }
        /* Tall scatter close to the asphalt (trunks, masts, rocks): the fence posts of the landscape. */
        try { if (scatterMeta && typeof AD.scatterProps === 'function') scatter = AD.scatterProps(track, track.biomeId, scatterMeta) || []; } catch (_) { scatter = []; }
        for (const p of scatter) {
            if (!(p.h >= 2.5)) continue;
            const near = AD.sampleTrack(track, p.x, p.y);
            const gap = Math.hypot(p.x - near.x, p.y - near.y) - near.halfWidth;
            if (gap < 9) add(near.s, p.x, p.y, 'pass.post', clamp(0.75 - gap * 0.05, 0.25, 0.75) * clamp(p.h / 7, 0.5, 1));
        }
        points.sort((a, b) => a.s - b.s);
        const out = { points: points, cover: cover, scatter: !!scatterMeta };
        passCache.set(track, out);
        return out;
    };

    AD.createAudioSpace = function (ctx, nodes) {
        const master = nodes.master;
        const made = [];
        const node = n => { made.push(n); return n; };
        const gain = v => { const g = node(ctx.createGain()); g.gain.value = v; return g; };
        const filter = (type, f, g, q) => {
            const b = node(ctx.createBiquadFilter());
            b.type = type; b.frequency.value = f;
            if (g !== undefined) b.gain.value = g;
            if (q !== undefined) b.Q.value = q;
            return b;
        };
        const canWiden = typeof ctx.createDelay === 'function' && typeof ctx.createChannelMerger === 'function';

        /* Mid stays, a late high-passed copy goes to the sides with opposite sign: wide in stereo, gone without trace in mono. */
        function widen(from, to, amount, delay, highpass) {
            from.connect(to);
            if (!canWiden) return;
            const d = node(ctx.createDelay(0.05));
            d.delayTime.value = delay; d.channelCount = 1; d.channelCountMode = 'explicit';
            const hp = filter('highpass', highpass, undefined, 0.6);
            const left = gain(amount), right = gain(-amount), merge = node(ctx.createChannelMerger(2));
            from.connect(d).connect(hp);
            hp.connect(left); hp.connect(right);
            left.connect(merge, 0, 0); right.connect(merge, 0, 1);
            merge.connect(to);
        }

        /* in -> level (moves with the race) -> low-pass (moments) -> air shelf -> width -> bus */
        function chain(out, o) {
            const base = o.level === undefined ? 1 : o.level;
            const input = gain(1), level = gain(base), lp = filter('lowpass', 20000, undefined, 0.5);
            let tail = input.connect(level).connect(lp);
            let eq = null;
            if (o.eq) { eq = filter('peaking', 210, 0, 0.8); tail = tail.connect(eq); }
            if (o.presence) tail = tail.connect(filter('peaking', 4800, o.presence, 0.8));
            if (o.air) tail = tail.connect(filter('highshelf', 7000, o.air));
            widen(tail, out, o.width || 0, o.delay || 0.011, o.hp || 250);
            return { input: input, level: level, lp: lp, eq: eq, base: base, at: 1, hz: 20000, cut: 0 };
        }

        const chains = {
            /* the recorded engines carry most of the 4..8 kHz of a race: dipped there, the air above stays */
            engine: chain(nodes.engine, { width: 0.43, delay: 0.0073, hp: 180, presence: -4.5, air: 3 }),
            sfx: chain(nodes.sfx, { width: 0.68, delay: 0.0127, hp: 300, air: 3 }),
            amb: chain(nodes.amb, { width: 0.95, delay: 0.019, hp: 180, air: 2, level: 0.8 }),
            world: chain(master, { width: 0.25, delay: 0.009, hp: 500, air: 2 }),
            music: chain(nodes.music, { width: 0.3, delay: 0.0155, hp: 450, air: 1.5, eq: true })
        };
        const ui = gain(0.85), hit = gain(0.9);
        ui.connect(master); hit.connect(master);

        /* The compressors are not brick walls: a soft ceiling behind them keeps the true peak under -1.5 dBTP.
           It is straight up to -5 dB and bends only the last overshoots. */
        let last;
        if (typeof ctx.createWaveShaper === 'function') {
            const curve = new Float32Array(2049), knee = 0.55, ceil = 0.74;
            for (let i = 0; i < curve.length; i++) {
                const x = i / 1024 - 1, a = Math.abs(x);
                curve[i] = Math.sign(x) * (a <= knee ? a : knee + (ceil - knee) * Math.tanh((a - knee) / (ceil - knee)));
            }
            last = node(ctx.createWaveShaper());
            last.curve = curve; last.oversample = '2x';
        } else last = gain(0.85);
        nodes.limiter.connect(last); last.connect(ctx.destination);

        /* ---- reverb: an open one for the biome and a tight one under bridges, crossfaded on the send side ---- */
        const send = gain(1);
        const irCache = new Map();
        const irOf = id => {
            let b = irCache.get(id);
            if (!b) { b = impulse(ctx, SPACES[id], 1009 + Object.keys(SPACES).indexOf(id) * 7919); irCache.set(id, b); }
            return b;
        };
        let open = null, tight = null, comb = null, openIn = null, tightIn = null, tightHead = null, tightOut = null, openOut = null, boom = null;
        let lite = null;
        if (typeof ctx.createConvolver === 'function') {
            const hp = filter('highpass', 180, undefined, 0.6);
            send.connect(hp);
            openIn = gain(1); tightIn = gain(0);
            open = node(ctx.createConvolver()); tightHead = gain(1);
            openOut = gain(0.5); tightOut = gain(SPACES.covered.level);
            hp.connect(openIn).connect(open).connect(openOut).connect(master);
            hp.connect(tightIn).connect(tightHead);
            tightOut.connect(master);
            /* under a deck the whole car rings: engine and tyres go into the tight space, only there */
            boom = gain(0);
            chains.engine.lp.connect(boom); chains.sfx.lp.connect(boom); boom.connect(tightHead);
            setLite(!!nodes.lite);
        }

        /* The tight space is a second convolver; the low tier gets a short feedback delay in its place. */
        function setLite(next) {
            if (!tightHead || next === lite) return;
            lite = next;
            tightHead.disconnect();
            if (lite && typeof ctx.createDelay === 'function') {
                if (!comb) {
                    const input = gain(0.45), line = node(ctx.createDelay(0.05)), damp = filter('lowpass', 2600, undefined, 0.5), back = gain(0.62);
                    line.delayTime.value = 0.017;
                    input.connect(line).connect(damp).connect(tightOut);
                    damp.connect(back).connect(line);
                    comb = input;
                }
                tightHead.connect(comb);
            } else {
                if (!tight) { tight = node(ctx.createConvolver()); tight.buffer = irOf('covered'); tight.connect(tightOut); }
                tightHead.connect(tight);
            }
        }

        let bank = null, biome = null, view = 'race', passData = null, track = null;
        let cursor = 0, lastS = -1, lastPassAt = -9, coverSet = 0, wasSide = 0, barrierS = -999;
        let lastThrottle = 0, lastGear = 1, wasBoost = false, excite = 0, steady = 0, engineLoud = 0, airTime = 0;
        let duckUntil = 0, duckAt = 1, vacuumUntil = 0, heat = 0.5, pace = 0.35, lastSpeed = 0, braking = 0, trim = 1;

        function level(c, v, tc) {
            if (Math.abs(v - c.at) < 0.012) return;
            c.at = v; c.level.gain.setTargetAtTime(v * c.base, ctx.currentTime, tc);
        }
        function lowpass(c, hz, tc) {
            if (Math.abs(hz - c.hz) < c.hz * 0.04) return;
            c.hz = hz; c.lp.frequency.setTargetAtTime(hz, ctx.currentTime, tc);
        }

        function setBiome(id) {
            const spec = SPACES[id] && id !== 'covered' ? id : 'alpine';
            trim = Math.pow(10, SPACES[spec].trim / 20);
            if (spec === biome || !open) return;
            biome = spec;
            open.buffer = irOf(spec);
            openOut.gain.value = SPACES[spec].level;
        }

        function setTrack(next) {
            if (next === track) return;
            track = next; lastS = -1; cursor = 0; passData = null;
            if (!next || !next.samples || typeof AD.sampleTrack !== 'function') return;
            const m = AD.assets && typeof AD.assets.manifest === 'function' ? AD.assets.manifest() : null;
            passData = AD.passPoints(next, (m && m.props && m.props[next.biomeId]) || null);
        }

        /* One rush of air: panned to the side of the thing, louder and higher the faster and the closer. */
        function rush(group, k, side, speed, now) {
            if (!bank || k < 0.04 || now - lastPassAt < 0.085) return;
            lastPassAt = now;
            const pan = group === 'pass.bridge' ? 0 : side;
            const h = bank.play(group, { gain: k, rate: clamp(0.72 + speed / 120, 0.75, 1.45), pan: pan * 0.45 || 0.001, vary: 0.07, send: group === 'pass.post' ? 0.2 : 0.45, bus: 'world', lowpass: 2500 + speed * 160 });
            if (h && pan) h.setPan(pan * 0.95);        /* it starts ahead and sweeps past */
        }

        function seek(s) {
            const points = passData.points;
            let lo = 0, hi = points.length;
            while (lo < hi) { const mid = (lo + hi) >> 1; if (points[mid].s <= s) lo = mid + 1; else hi = mid; }
            return lo;
        }
        function fire(p, sm, v, heading, speed, now) {
            const fast = clamp((speed - 12) / 36, 0, 1);
            if (fast <= 0) return;
            const lateral = -(p.x - v.x) * Math.sin(heading) + (p.y - v.y) * Math.cos(heading);
            const near = p.group === 'pass.bridge' ? 1 : clamp(1 - (Math.abs(lateral) - sm.halfWidth * 0.6) / 22, 0, 1);
            rush(p.group, Math.min(1.4, p.k * near * (0.9 + 1.6 * fast)), lateral >= 0 ? 1 : -1, speed, now);
        }
        /* The index walks the sorted list as the car drives: no search over everything per frame. */
        function passBy(sm, v, heading, speed, now) {
            const points = passData.points, length = track.length;
            const look = (sm.s + clamp(speed * 0.13, 2, 12)) % length;      /* the recordings need a moment to peak */
            let step = look - lastS;
            if (step < -length / 2) step += length;
            /* start, rescue or restart: find the place again instead of firing everything in between */
            if (lastS < 0 || step > 60 || step < -8) { lastS = look; cursor = seek(look); return; }
            if (step <= 0) return;
            if (look < lastS) { while (cursor < points.length) fire(points[cursor++], sm, v, heading, speed, now); cursor = 0; }
            while (cursor < points.length && points[cursor].s <= look) fire(points[cursor++], sm, v, heading, speed, now);
            lastS = look;
        }

        function coverAt(s) {
            const list = passData.cover, length = track.length;
            let k = 0;
            for (let i = 0; i < list.length; i++) {
                let d = Math.abs(list[i].s - s);
                if (d > length / 2) d = length - d;
                if (d < list[i].half) k = Math.max(k, list[i].k * Math.min(1, (list[i].half - d) / (list[i].half * 0.4)));
            }
            return k;
        }

        /* Once a frame. f: { dt, race, v, sm (track sample of the player), heading, active, countdown, finalLap } */
        function update(f) {
            const now = ctx.currentTime, v = f.v, dt = f.dt;
            const speed = Math.max(0, v.vx), sm = f.sm;
            const racing = f.active && view === 'race';
            if (racing && f.race.track !== track) setTrack(f.race.track);

            /* what the car passes under and by */
            let cover = 0;
            if (racing && passData && sm) {
                cover = coverAt(sm.s);
                if (!f.countdown) {
                    passBy(sm, v, f.heading, speed, now);
                    /* the barrier close by: its posts hiss past one after the other */
                    const gap = sm.halfWidth - Math.abs(sm.offset);
                    if (gap < 3.2 && speed > 22 && !v.airborne) {
                        const side = -(v.x - sm.x) * Math.sin(f.heading) + (v.y - sm.y) * Math.cos(f.heading) >= 0 ? 1 : -1;
                        if (Math.abs(sm.s - barrierS) > 11 || side !== wasSide) {
                            barrierS = sm.s; wasSide = side;
                            rush('pass.post', 1.0 * clamp((3.2 - gap) / 2, 0.25, 1) * clamp((speed - 15) / 45, 0.2, 1), side, speed, now);
                        }
                    }
                }
            }
            if (open && Math.abs(cover - coverSet) > 0.04) {
                const rising = cover > coverSet;
                coverSet = cover;
                tightIn.gain.setTargetAtTime(cover * 4, now, rising ? 0.025 : 0.14);
                boom.gain.setTargetAtTime(cover * 2.8, now, rising ? 0.025 : 0.14);
                openIn.gain.setTargetAtTime(1 - cover * 0.6, now, rising ? 0.04 : 0.2);
            }

            /* movement in level: the engine steps forward on every change and settles back at a steady top speed */
            const throttle = clamp(v.throttle || 0, 0, 1), boost = !!(v.boost || v.burst > 0 || v.overdrive > 0);
            if (Math.abs(throttle - lastThrottle) > 0.35 || (v.gear !== lastGear && speed > 4)) excite = 1;
            if (boost && !wasBoost) excite = 1.3;
            lastThrottle = throttle; lastGear = v.gear; wasBoost = boost;
            excite *= Math.exp(-dt / 0.9);
            steady = excite < 0.25 && throttle > 0.75 && speed > 38 && !boost ? steady + dt : 0;
            let db = 0;
            if (racing) db = 1.8 * Math.min(1.2, excite) + (boost ? 1 : 0) - 5 * clamp((steady - 0.8) / 2.2, 0, 1) - (throttle < 0.2 && speed > 8 ? 2.5 : 0);
            engineLoud = clamp((0.35 + 0.65 * throttle) * (0.4 + 0.6 * clamp((v.rpm || 0) / 7200, 0, 1)) + db / 12, 0, 1);

            /* The arc of the race: slow corners and braking are quiet, a fast straight with a boost is big. */
            braking += ((speed < lastSpeed - dt * 9 ? 1 : 0) - braking) * Math.min(1, dt * 4);
            lastSpeed = speed;
            const want = clamp((speed - 24) / 20, 0, 1) * 0.8 + (boost ? 0.45 : 0) + 0.25 * Math.min(1, excite) - 0.35 * braking + (f.finalLap ? 0.2 : 0);
            heat += (clamp(want, 0, 1) - heat) * (1 - Math.exp(-dt / (want > heat ? 0.45 : 1.3)));
            /* A fast track is not a louder film: the long run of the pace is taken back, the moments stay. */
            pace += (heat - pace) * Math.min(1, dt / 7);
            const settle = racing ? trim * Math.pow(10, clamp(5.2 * (heat - pace) - 6.5 * (pace - 0.3), -6, 1) / 20) : 1;
            const arc = racing ? Math.pow(10, (-7.5 + 7 * heat) / 20) : 1;
            const scoreArc = racing ? Math.pow(10, (-7 + 7 * heat) / 20) : 1;

            /* moments */
            airTime = v.airborne ? airTime + dt : 0;
            const flying = racing && airTime > 0.38;
            const counting = racing && !!f.countdown;
            const hz = counting ? 900 : (flying ? 1500 : 20000);
            const hush = counting ? 0.34 : (flying ? 0.5 : 1);
            const vac = now < vacuumUntil ? 0.14 : 1;
            const tc = vac < 1 ? 0.012 : (counting || flying ? 0.14 : 0.06);
            const eng = Math.pow(10, db / 20);
            /* a cruise is calmer than a fight: the road breathes with the engine */
            const bed = racing ? Math.pow(10, (0.5 * db - 2.5 * clamp((steady - 1) / 3, 0, 1)) / 20) : 1;
            level(chains.engine, settle * eng * (counting ? 0.5 : hush * arc) * vac, vac < 1 ? tc : 0.12);
            level(chains.sfx, settle * bed * arc * hush * vac, vac < 1 ? tc : 0.15);
            level(chains.world, settle * (counting ? hush : hush * arc) * vac, vac < 1 ? tc : 0.2);
            level(chains.amb, (racing ? 1 - 0.45 * clamp(speed / 70, 0, 1) : 1) * hush * vac, vac < 1 ? tc : 0.4);
            const ducked = now < duckUntil ? duckAt : 1;
            const lift = settle * scoreArc * (racing && f.finalLap ? 1.33 : (racing && boost ? 1.12 : 1));
            level(chains.music, ducked * lift * (counting ? 0.45 : (flying ? 0.7 : 1)) * (vac < 1 ? 0.3 : 1), ducked < 1 || vac < 1 ? 0.015 : 0.32);
            lowpass(chains.engine, hz, tc); lowpass(chains.sfx, hz, tc); lowpass(chains.world, hz, tc); lowpass(chains.amb, hz, tc);
            lowpass(chains.music, counting ? 3200 : (flying ? 3800 : 20000), tc);
            /* the engine and the score share 100..350 Hz: the score makes room while the engine is loud */
            const dip = racing ? -5.5 * engineLoud : 0;
            if (Math.abs(dip - chains.music.cut) > 0.4) { chains.music.cut = dip; chains.music.eq.gain.setTargetAtTime(dip, now, 0.18); }
        }

        /* Out of the race nothing calls update(): the menu and the results get an open, level stage back. */
        function reset() {
            if (!chains.music.eq) return;
            heat = 0.5; excite = 0; steady = 0; airTime = 0; lastS = -1; pace = 0.35; duckUntil = 0; vacuumUntil = 0;
            for (const key in chains) { chains[key].at = -1; chains[key].hz = 1; level(chains[key], 1, 0.2); lowpass(chains[key], 20000, 0.1); }
            chains.music.cut = 0; chains.music.eq.gain.setTargetAtTime(0, ctx.currentTime, 0.2);
            coverSet = 0;
            if (open) { tightIn.gain.setTargetAtTime(0, ctx.currentTime, 0.1); boom.gain.setTargetAtTime(0, ctx.currentTime, 0.1); openIn.gain.setTargetAtTime(1, ctx.currentTime, 0.1); }
        }

        return {
            engine: chains.engine.input, sfx: chains.sfx.input, amb: chains.amb.input, world: chains.world.input, music: chains.music.input,
            ui: ui, hit: hit, send: send,
            setBank(next) { bank = next; },
            setBiome: setBiome,
            setLite: setLite,
            setTrack: setTrack,
            setView(next) { if (next !== view) { view = next; if (view !== 'race') reset(); if (view === 'results') level(chains.world, 0.35, 0.3); } },
            update: update,
            /* Explosions, hits, the countdown: the score steps back fast and returns slowly. */
            duck(dbDown, seconds) {
                const now = ctx.currentTime;
                duckAt = Math.pow(10, -dbDown / 20); duckUntil = now + seconds;
                chains.music.at = duckAt;
                chains.music.level.gain.setTargetAtTime(duckAt, now, 0.012);
            },
            /* The short hole before a big bang. Returns the delay for the bang, in seconds. */
            vacuum() {
                const now = ctx.currentTime, hold = 0.09;
                if (now < vacuumUntil) return Math.max(0, vacuumUntil - now);
                vacuumUntil = now + hold;
                for (const key in chains) {
                    const c = chains[key], p = c.level.gain;
                    p.setTargetAtTime(0.14 * c.base, now, 0.012);
                    p.setTargetAtTime(c.base, now + hold + 0.05, key === 'music' ? 0.4 : 0.09);
                    c.at = 1;
                }
                return hold;
            },
            dispose() {
                for (const n of made) { try { n.disconnect(); } catch (_) { /* gone */ } }
                made.length = 0; irCache.clear(); bank = null; track = null; passData = null;
            }
        };
    };

    AD.spaceReady = true;
})();
