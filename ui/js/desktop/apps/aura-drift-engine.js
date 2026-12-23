/* Aura Drift - engine audio.
 *
 * Player: four looped rpm layers of the chosen car (idle 1000, low 2600, mid 4600, high 6600 rpm), recorded
 * engines. They are crossfaded with equal power and pitched by clamp(rpm / layerRpm, 0.7, 1.3). The crossfade
 * windows sit where both neighbours are inside that pitch range (or in the gap between them), so the pitch
 * never steps. Throttle opens a low-pass (muffled overrun, open under load) and the level follows a lagging
 * load; the idle breathes a little. The rev limiter bounces the level.
 * Rivals: all four layers of each rival's own car on five voices with distance gain, distance low-pass,
 * smoothed Doppler and stereo pan. When samples are missing or still loading the original oscillator stack
 * takes over, so the engine is never silent.
 * Drivetrain one-shots are recordings (engine.shift, engine.backfire, engine.blowoff) with the live recipes of
 * the sample bank as fallback; the turbo whistle and the gear whine stay live synthesis. */
(function () {
    'use strict';
    const AD = window.AuraDriftCore;
    const clamp = AD.clamp;
    const ORDER = ['idle', 'low', 'mid', 'high'];
    const LAYER_RPM = { idle: 1000, low: 2600, mid: 4600, high: 6600 };
    const RATE_LO = 0.7, RATE_HI = 1.3;
    const RIVAL_VOICES = 5;
    const RIVAL_RANGE = 80;
    /* turbo: whistle level, whine: gear whine, blowoff: dumps boost on lift-off, backfire: 0 none .. 1.2 loud (nitro cars),
       shiftPitch: > 0 when the car shifts audibly. Couch is a V-twin now (no electric branch left). */
    const DRIVETRAIN = {
        vektor:     { turbo: 1.0,  whine: 0.9,  whineBase: 620, blowoff: 1, backfire: 1.0, shiftPitch: 220 },
        kobalt:     { turbo: 0.95, whine: 0.85, whineBase: 640, blowoff: 1, backfire: 1.0, shiftPitch: 230 },
        lumen:      { turbo: 0,    whine: 1.15, whineBase: 760, blowoff: 0, backfire: 1.0, shiftPitch: 250 },
        tundra:     { turbo: 0.8,  whine: 0.65, whineBase: 560, blowoff: 1, backfire: 1.2, shiftPitch: 195 },
        bertha:     { turbo: 0.85, whine: 0,    whineBase: 480, blowoff: 1, backfire: 0.9, shiftPitch: 125 },
        couch:      { turbo: 0,    whine: 0,    whineBase: 320, blowoff: 0, backfire: 0.8, shiftPitch: 140 },
        maehkoenig: { turbo: 0,    whine: 0,    whineBase: 420, blowoff: 0, backfire: 0.5, shiftPitch: 165 },
        softeis:    { turbo: 0,    whine: 0.4,  whineBase: 480, blowoff: 0, backfire: 0,   shiftPitch: 170 }
    };
    const DEF_DRIVE = DRIVETRAIN.vektor;

    AD.ENGINE_LAYER_RPM = LAYER_RPM;
    /* The pitch of a layer for an rpm: follows the engine, inside the range that still sounds like the recording. */
    AD.engineRate = (rpm, layerRpm) => clamp(rpm / layerRpm, RATE_LO, RATE_HI);

    /* Equal-power weights over the four layers for an rpm. The fade between two neighbours spans the rpm where both are
       inside the pitch range (their overlap), at least 500 rpm wide and centred between the two ranges; when the ranges
       do not touch (idle to low) the fade bridges the gap. Outside a window one layer plays alone. */
    const WINDOWS = [];
    for (let i = 0; i < 3; i++) {
        const a = LAYER_RPM[ORDER[i]], b = LAYER_RPM[ORDER[i + 1]];
        const aHi = a * RATE_HI, bLo = b * RATE_LO, centre = (aHi + bLo) / 2, half = Math.max(250, Math.abs(aHi - bLo) / 2);
        WINDOWS.push([centre - half, centre + half]);
    }
    AD.engineWeights = function (rpm) {
        const w = [0, 0, 0, 0];
        for (let i = 0; i < 3; i++) {
            const lo = WINDOWS[i][0], hi = WINDOWS[i][1];
            if (rpm < lo) { w[i] = 1; return w; }
            if (rpm <= hi) {
                const f = (rpm - lo) / (hi - lo), sm = f * f * (3 - 2 * f);
                w[i] = Math.cos(sm * Math.PI / 2); w[i + 1] = Math.sin(sm * Math.PI / 2);
                return w;
            }
        }
        w[3] = 1;
        return w;
    };

    AD.createEngineAudio = function (ctx, bus, bank, options) {
        const opts = options || {};
        const send = opts.send || null;
        const rivalBus = opts.rivalBus || bus;       /* rivals stand in the world: your own engine's level moves leave them alone */
        const noise = bank.noise;
        let carId = null, disposed = false, checkAt = 0;
        let osc = null, layers = null;         // live stack / sample layers (each null while unused)
        let jitter = 0, jitterGoal = 0, jitterAt = 0, limiterPhase = 0, lastGear = 1, lastLoad = 0, wasBoost = false, shiftCutUntil = 0, load = 0, lastPopAt = -9, clock = 0;
        const rivalDistance = new Array(RIVAL_VOICES).fill(RIVAL_RANGE);
        const rivals = [];
        for (let i = 0; i < RIVAL_VOICES; i++) rivals.push({ carId: null, node: null, mode: 'none', asked: false, checkAt: 0, closing: 0 });

        function safe(fn) { try { fn(); } catch (_) { /* node already gone */ } }
        function pannerFor(node, out) {
            let pan = null;
            if (typeof ctx.createStereoPanner === 'function') { pan = ctx.createStereoPanner(); pan.pan.value = 0; node.connect(pan); pan.connect(out); }
            else node.connect(out);
            return pan;
        }

        /* ---- player: live stack ---- */
        function buildOsc() {
            if (osc) return;
            const out = ctx.createGain(); out.gain.value = 0; out.connect(bus);
            const filter = ctx.createBiquadFilter();
            filter.type = 'lowpass'; filter.frequency.value = 900; filter.Q.value = 0.9;
            filter.connect(out);
            const nodes = [];
            for (const spec of [
                { type: 'sawtooth', detune: 0, gain: 0.30, ratio: 1 },
                { type: 'sawtooth', detune: -9, gain: 0.18, ratio: 1 },
                { type: 'square', detune: 7, gain: 0.14, ratio: 0.5 },
                { type: 'sawtooth', detune: 3, gain: 0.07, ratio: 2 },
                { type: 'sawtooth', detune: -22, gain: 0.12, ratio: 0.5 }
            ]) {
                const o = ctx.createOscillator();
                o.type = spec.type; o.frequency.value = 60; o.detune.value = spec.detune;
                const g = ctx.createGain(); g.gain.value = spec.gain;
                o.connect(g).connect(filter); o.start();
                nodes.push({ o: o, gain: g, base: spec.gain, ratio: spec.ratio });
            }
            const hiss = [];
            for (const [f, level] of [[420, 0.12], [260, 0.05]]) {
                const src = ctx.createBufferSource(); src.buffer = noise; src.loop = true;
                const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = f;
                const g = ctx.createGain(); g.gain.value = level;
                src.connect(bp).connect(g).connect(out); src.start();
                hiss.push({ src: src, filter: bp, gain: g });
            }
            let rev = null;
            if (send) { rev = ctx.createGain(); rev.gain.value = 0.08; out.connect(rev); rev.connect(send); }
            osc = { out: out, filter: filter, nodes: nodes, hiss: hiss, rev: rev };
        }
        function killOsc(fade) {
            if (!osc) return;
            const o = osc; osc = null;
            const now = ctx.currentTime;
            safe(() => o.out.gain.setTargetAtTime(0, now, fade / 3));
            setTimeout(() => {
                for (const n of o.nodes) safe(() => n.o.stop());
                for (const h of o.hiss) safe(() => h.src.stop());
                if (o.rev) safe(() => o.rev.disconnect());
                safe(() => o.out.disconnect());
            }, fade * 1000 + 60);
        }

        /* ---- player: sample layers (a low shelf gives the player's own car its body) ---- */
        function buildLayers(set, id) {
            killLayers(0.15);
            const out = ctx.createGain(); out.gain.value = 0; out.connect(bus);
            const body = ctx.createBiquadFilter();
            body.type = 'lowshelf'; body.frequency.value = 220; body.gain.value = 1.5;
            body.connect(out);
            const shape = ctx.createBiquadFilter();
            shape.type = 'lowpass'; shape.frequency.value = 2400; shape.Q.value = 0.7;
            shape.connect(body);
            const list = ORDER.map(name => {
                const src = ctx.createBufferSource();
                src.buffer = set[name]; src.loop = true;
                const g = ctx.createGain(); g.gain.value = 0;
                src.connect(g).connect(shape);
                src.start(ctx.currentTime, Math.random() * 0.5);
                return { src: src, gain: g, rpm: LAYER_RPM[name] };
            });
            let rev = null;
            if (send) { rev = ctx.createGain(); rev.gain.value = 0.1; out.connect(rev); rev.connect(send); }
            layers = { id: id, out: out, shape: shape, body: body, list: list, rev: rev };
        }
        function killLayers(fade) {
            if (!layers) return;
            const l = layers; layers = null;
            safe(() => l.out.gain.setTargetAtTime(0, ctx.currentTime, Math.max(0.01, fade / 3)));
            setTimeout(() => { for (const n of l.list) safe(() => n.src.stop()); if (l.rev) safe(() => l.rev.disconnect()); safe(() => l.body.disconnect()); safe(() => l.out.disconnect()); }, fade * 1000 + 60);
        }

        /* ---- drivetrain extras: whistle and whine live, the one-shots are recordings ---- */
        const turbo = ctx.createOscillator(), turboGain = ctx.createGain();
        turbo.type = 'sine'; turbo.frequency.value = 2400; turboGain.gain.value = 0;
        turbo.connect(turboGain).connect(bus); turbo.start();
        const whine = ctx.createOscillator(), whineGain = ctx.createGain();
        whine.type = 'triangle'; whine.frequency.value = 900; whineGain.gain.value = 0;
        whine.connect(whineGain).connect(bus); whine.start();
        const boostNoise = ctx.createBufferSource(); boostNoise.buffer = noise; boostNoise.loop = true;
        const boostBp = ctx.createBiquadFilter(); boostBp.type = 'bandpass'; boostBp.frequency.value = 380; boostBp.Q.value = 1.2;
        const boostGain = ctx.createGain(); boostGain.gain.value = 0;
        boostNoise.connect(boostBp).connect(boostGain).connect(bus);
        boostNoise.start();

        const shot = (group, gain, rate, delay) => bank.play(group, { gain: gain, rate: rate || 1, vary: 0.05, delay: delay || 0, bus: 'engine', send: 0.08 });
        function gearShift(up, rpmN) { shot('engine.shift', (up ? 0.8 : 0.5) * (0.6 + rpmN * 0.4), up ? 1 : 1.12); }
        /* One pop of the exhaust on a lift-off or an upshift at high rpm; nitro cars bark louder and get a second one. */
        function backfire(amt, rpmN, nitro, weight) {
            if (!amt) return;
            const k = clamp(0.5 + rpmN * 0.5, 0.5, 1) * Math.min(1.25, amt) * (nitro ? 1.35 : 1) * (weight || 1);
            shot('engine.backfire', k, 1);
            if (amt >= 0.8 && (nitro || rpmN > 0.8)) shot('engine.backfire', k * 0.6, 1.06, 0.11 + Math.random() * 0.08);
        }
        /* The turbo dumps its pressure when the throttle closes. */
        function blowOff(turboK, rpmN) { shot('engine.blowoff', clamp(0.45 + turboK * 0.4 + rpmN * 0.25, 0.4, 1.1), 1); }

        /* ---- rivals: all four layers, the neighbours of the rpm audible ---- */
        function buildRival(r, id) {
            killRival(r);
            const set = bank.engineLayers(id);
            const gain = ctx.createGain(); gain.gain.value = 0;
            const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1100;
            const srcs = [], gains = [];
            if (set) {
                for (const name of ORDER) {
                    const src = ctx.createBufferSource(); src.buffer = set[name]; src.loop = true;
                    const g = ctx.createGain(); g.gain.value = 0;
                    src.connect(g).connect(lp);
                    src.start(ctx.currentTime, Math.random() * 0.5);
                    srcs.push(src); gains.push(g);
                }
            } else {
                const src = ctx.createOscillator(); src.type = 'sawtooth'; src.frequency.value = 70; src.start();
                src.connect(lp); srcs.push(src);
            }
            lp.connect(gain);
            const pan = pannerFor(gain, rivalBus);
            let rev = null;
            if (send) { rev = ctx.createGain(); rev.gain.value = 0.22; gain.connect(rev); rev.connect(send); }
            r.node = { srcs: srcs, gains: gains, lp: lp, gain: gain, pan: pan, rev: rev };
            r.mode = set ? 'sample' : 'osc'; r.carId = id;
        }
        function killRival(r) {
            const n = r.node;
            r.node = null; r.mode = 'none';
            if (!n) return;
            for (const src of n.srcs) safe(() => src.stop());
            for (const g of n.gains) safe(() => g.disconnect());
            safe(() => n.gain.disconnect()); safe(() => n.lp.disconnect()); if (n.pan) safe(() => n.pan.disconnect()); if (n.rev) safe(() => n.rev.disconnect());
        }

        function updatePlayer(v, active, now, tick) {
            const prof = DRIVETRAIN[carId] || DEF_DRIVE;
            const rpmN = clamp(v.rpm / 7200, 0, 1);
            const throttle = clamp(v.throttle, 0, 1);
            const speed = Math.max(0, v.vx);
            const boosting = !!(v.boost || v.burst > 0 || v.overdrive > 0);
            /* load lags the pedal: it builds quickly and lets go slowly, like the intake and the revs */
            load += (throttle - load) * (1 - Math.exp(-tick / (throttle > load ? 0.10 : 0.38)));
            clock += tick;
            if (v.gear !== lastGear && speed > 2) {
                const up = v.gear > lastGear;
                if (up && prof.shiftPitch) shiftCutUntil = now + 0.11;          /* the short cut of an upshift */
                if (prof.shiftPitch) gearShift(up, rpmN);
                /* a flat-out upshift can spit */
                if (up && rpmN > 0.8 && lastLoad > 0.6 && Math.random() < 0.5 && now - lastPopAt > 0.4) { lastPopAt = now; backfire(prof.backfire, rpmN, boosting, 0.6); }
                lastGear = v.gear;
            }
            if (lastLoad > 0.55 && throttle < 0.1 && rpmN > 0.55 && speed > 12) {
                if (now - lastPopAt > 0.35) { lastPopAt = now; backfire(prof.backfire, rpmN, boosting, 1); }
                if (rpmN > 0.7 && prof.blowoff) blowOff(prof.turbo, rpmN);
            }
            if (wasBoost && !v.boost && speed > 10 && prof.blowoff) blowOff(prof.turbo, rpmN);
            lastLoad = throttle;
            wasBoost = boosting;
            let limiter = now < shiftCutUntil ? 0.5 : 1;
            if (rpmN > 0.965) { limiterPhase += 0.35; limiter *= (limiterPhase % 1) > 0.5 ? 0.45 : 1; }

            /* Sample layers as soon as the four loops of this car are decoded; the live stack until then. */
            if (now >= checkAt && (!layers || layers.id !== carId)) {
                checkAt = now + 0.4;
                const set = carId && bank.engineLayers(carId);
                if (set) { buildLayers(set, carId); killOsc(0.25); }
            }
            if (!layers && !osc) buildOsc();
            const samples = !!layers;

            if (layers) {
                /* the idle breathes: small random swings of pitch and level (a smoothed random walk, never a regular wobble) that fade out above 2000 rpm */
                const idle = clamp(1 - (v.rpm - 1100) / 1100, 0, 1);
                if (now >= jitterAt) { jitterAt = now + 0.09 + Math.random() * 0.16; jitterGoal = Math.random() * 2 - 1; }
                jitter += (jitterGoal - jitter) * clamp(tick * 5, 0, 1);
                const wobble = 1 + idle * 0.0045 * jitter;
                const w = AD.engineWeights(v.rpm);
                for (let i = 0; i < 4; i++) {
                    const l = layers.list[i];
                    l.gain.gain.setTargetAtTime(w[i], now, 0.04);
                    if (w[i] > 0.001) l.src.playbackRate.setTargetAtTime(AD.engineRate(v.rpm, l.rpm) * wobble, now, 0.04);
                }
                /* overrun is muffled, load opens the sound up */
                layers.shape.frequency.setTargetAtTime(Math.min(20000, 5200 + rpmN * 3800 + load * (7000 + rpmN * 6000)), now, 0.06);
                layers.out.gain.setTargetAtTime(active ? (0.42 + load * 0.30 + idle * 0.03 * jitter) * limiter : 0.03, now, 0.06);
            }
            if (osc) {
                for (const n of osc.nodes) {
                    n.o.frequency.setTargetAtTime((48 + rpmN * 145) * n.ratio, now, 0.04);
                    n.gain.gain.setTargetAtTime(n.base * (0.55 + load * 0.6) * limiter, now, 0.05);
                }
                for (const h of osc.hiss) {
                    h.filter.frequency.setTargetAtTime(300 + rpmN * 1500, now, 0.05);
                    h.gain.gain.setTargetAtTime(0.03 + load * 0.12, now, 0.06);
                }
                osc.filter.frequency.setTargetAtTime(420 + rpmN * 2600 + load * 500, now, 0.05);
                osc.out.gain.setTargetAtTime(active ? (0.16 + load * 0.10) * limiter : 0.02, now, 0.06);
            }
            const share = samples ? 0 : 1;   /* the recorded engines carry their own whistle and whine: no oscillators next to them */
            turboGain.gain.setTargetAtTime(active ? clamp((rpmN - 0.42) * 0.5, 0, 1) * load * 0.028 * prof.turbo * share : 0, now, 0.08);
            turbo.frequency.setTargetAtTime((carId === 'bertha' ? 1100 : 1900) + rpmN * (carId === 'bertha' ? 1200 : 2400), now, 0.09);
            whineGain.gain.setTargetAtTime(active ? clamp(rpmN - 0.45, 0, 1) * 0.013 * (v.gear || 1) * prof.whine * share : 0, now, 0.06);
            whine.frequency.setTargetAtTime(prof.whineBase + rpmN * 2400, now, 0.06);
            boostGain.gain.setTargetAtTime(active && boosting ? (v.overdrive > 0 ? 0.095 : 0.07) * (samples ? 0.6 : 1) : 0, now, 0.06);
            boostBp.frequency.setTargetAtTime(320 + rpmN * 420 + (v.overdrive > 0 ? 180 : 0), now, 0.08);
        }

        function updateRivals(race, v, active, tick, heading, now) {
            const cos = Math.cos(heading), sin = Math.sin(heading);
            for (let i = 0; i < RIVAL_VOICES; i++) {
                const r = rivals[i], rival = race.cars[i + 1];
                if (!rival || !rival.v || !active) {
                    if (r.node) r.node.gain.gain.setTargetAtTime(0, now, 0.1);
                    rivalDistance[i] = RIVAL_RANGE;
                    continue;
                }
                const rv = rival.v;
                const id = rv.car ? rv.car.id : null;
                const dx = rv.x - v.x, dy = rv.y - v.y;
                const dist = Math.hypot(dx, dy);
                const level = clamp(1 - dist / RIVAL_RANGE, 0, 1);
                /* closing speed in m/s, smoothed: the sim steps are coarse and a raw difference would warble the pitch */
                r.closing += ((dist - rivalDistance[i]) / tick - r.closing) * 0.2;
                rivalDistance[i] = dist;
                if (level <= 0) { if (r.node) r.node.gain.gain.setTargetAtTime(0, now, 0.1); continue; }
                if (id && !r.asked) { r.asked = true; bank.loadEngine(id, null, 20); }
                if (!r.node || r.carId !== id || (r.mode === 'osc' && now >= r.checkAt && id && bank.engineLayers(id))) {
                    r.checkAt = now + 0.5;
                    buildRival(r, id);
                }
                const n = r.node;
                const rrpm = clamp(rv.rpm / 7200, 0, 1);
                /* a little stronger than life: the pass has to read through the music */
                const doppler = clamp(1 / (1 + r.closing / 240), 0.8, 1.25);
                /* what is behind sounds duller than what is ahead */
                const facing = 0.7 + 0.3 * clamp((dx * cos + dy * sin) / Math.max(1, dist) + 0.5, 0, 1);
                if (r.mode === 'sample') {
                    const w = AD.engineWeights(rv.rpm);
                    for (let k = 0; k < 4; k++) {
                        n.gains[k].gain.setTargetAtTime(w[k], now, 0.05);
                        if (w[k] > 0.001) n.srcs[k].playbackRate.setTargetAtTime(AD.engineRate(rv.rpm, LAYER_RPM[ORDER[k]]) * doppler, now, 0.06);
                    }
                    n.lp.frequency.setTargetAtTime((1200 + Math.pow(level, 2) * 11000 + rrpm * 2500) * facing, now, 0.08);
                    n.gain.gain.setTargetAtTime(Math.pow(level, 2) * 0.4, now, 0.1);
                } else {
                    n.srcs[0].frequency.setTargetAtTime((48 + rrpm * 145) * doppler, now, 0.05);
                    n.lp.frequency.setTargetAtTime(380 + level * 2200 + rrpm * 600, now, 0.08);
                    n.gain.gain.setTargetAtTime(level * level * 0.13, now, 0.1);
                }
                const lateral = (-dx * sin + dy * cos) / Math.max(1, dist);
                if (n.pan) n.pan.pan.setTargetAtTime(clamp(lateral * 1.4, -1, 1) * 0.95 * Math.min(1, dist / 4), now, 0.06);
            }
        }

        return {
            setCar(id) {
                if (disposed || !id || id === carId) return;
                carId = id; checkAt = 0;
                if (layers && layers.id !== id) { killLayers(0.2); }
                bank.loadEngine(id, null, 0);
            },
            update(race, active, tick, heading) {
                if (disposed) return;
                const now = ctx.currentTime;
                const v = race.cars[0].v;
                updatePlayer(v, active, now, tick || 0.016);
                updateRivals(race, v, active, tick || 0.016, heading === undefined ? v.psi : heading, now);
            },
            mode() { return layers ? 'sample' : (osc ? 'osc' : 'none'); },
            dispose() {
                disposed = true;
                killLayers(0); killOsc(0);
                for (const r of rivals) killRival(r);
                safe(() => turbo.stop()); safe(() => whine.stop());
                safe(() => boostNoise.stop());
                safe(() => turboGain.disconnect()); safe(() => whineGain.disconnect()); safe(() => boostGain.disconnect());
            }
        };
    };
})();
