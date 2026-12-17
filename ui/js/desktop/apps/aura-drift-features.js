/* Aura Drift - ramps, pads, crates, destructibles, animals, set pieces (section 2.4).
   Deterministic from hash(track.id + '/features/' + seed). The ghost owns its own
   instance and runs through the same code; race.muteEvents silences its events and it
   never scores (style and tally are null). */
(function () {
    'use strict';
    const AD = window.AuraDriftCore;
    const clamp = AD.clamp;

    const BUCKETS = 64;
    const RAMP = { length: 9, height: 1.6 };
    const PAD = { width: 6, length: 10, power: 2.15, duration: 1.2, cooldown: 1.5, kick: 4.5 };
    const SUPER_PAD = { width: 4.2, length: 12, power: 3.6, duration: 1.15 };
    const SUPER_KICK = 15;
    const CRATE = { radius: 4.2, respawn: 8, maxZ: 3.5 };
    const DESTRUCT = {
        cone: { r: 0.4, speed: 0.995, lift: 7, push: 7 },
        hay: { r: 1.1, speed: 0.96, lift: 4.5, push: 5 },
        barrel: { r: 0.7, speed: 0.97, lift: 6, push: 6 },
        tyres: { r: 1.0, speed: 0.94, lift: 5, push: 5.5 }
    };
    const DESTRUCT_KINDS = ['cone', 'hay', 'barrel', 'tyres'];
    const DESTRUCT_RESPAWN = 20;
    const GRAVITY = 18;
    const ANIMAL_HIT_Z = 2.2;
    const TROT_TIME = 2.5;
    /* The giant spider: walks across the road, waits at the verge, turns around and walks back. */
    const SPIDER = { speed: 6, loop: 55, warn: 250, bodyLength: 15.86, bodyRadius: 2.93, cooldown: 1.6, jump: 3.2 };
    const SPIDER_WEB = {
        range: 32,          /* max distance (m) from spider body to shoot a passing car */
        minSpeed: 1.5,      /* parked/crawling cars under 1.5 m/s are not "passing" */
        maxSpeed: 26,       /* passing slower than 26 m/s (~94 km/h) triggers the web */
        maxZ: 3.2,          /* jumping clears the web */
        cooldown: 6.0,      /* seconds before the same car can be webbed again */
        breakDist: 44,      /* thread snaps when stretched beyond 44 m */
        maxTime: 3.4,       /* max tether duration before snapping (s) */
        attachKeep: 0.72,   /* immediate speed multiplier on latch */
        dragRate: 1.25,     /* exponential braking rate (1/s) while attached */
        heavyDrag: 0.80,    /* heavy cars (Big Bertha) resist 20% better */
        strainRate: 0.36,   /* base strain/s while applying throttle */
        stretchRate: 0.045, /* extra strain/s per metre stretched beyond attach distance */
        boostMul: 2.4,      /* nitro/overdrive multiplies strain gain to snap free faster */
        ambienceRange: 90   /* proximity range (m) for spider_ambient sound */
    };
    AD.SPIDER_WEB = SPIDER_WEB;
    /* Legs. The eight feet are the rest tips of the rig (assets/aura-drift/landmarks/spider/rig.json, moved so the
       body centre is the origin): x ahead of the body, y to the rig's left. The GLB is exported with +Y up, so rig
       +y is model -z and stays on the left of the heading. The walk clip plants a foot for 56 % of the cycle and
       slides it back by 2.8 m; the simulation repeats that gait, so the pillars stand where the legs are drawn.
       `a` marks gait group A (leg1.L, leg2.R, leg3.L, leg4.R). A leg stops a car dead; `half` is the share of the
       car's radius it keeps clear. The rear clip lasts `rear` seconds and lifts the two front leg pairs by
       `rearLift`; a foot that is `clear` metres up or more stops nothing. */
    const LEG = { radius: 0.35, half: 0.5, rear: 2.0, gaitSpeed: 5.0, duty: 0.56, step: 2.8, lift: 1.1, gap: 0.6, clear: 1.6, rearLift: [6.2, 3.3] };
    const FEET = [
        { x: 11.942, y: 2.799, a: true }, { x: 11.942, y: -2.799, a: false },
        { x: 9.346, y: 6.462, a: false }, { x: 9.617, y: -6.619, a: true },
        { x: 3.307, y: 9.383, a: true }, { x: 3.285, y: -9.429, a: false },
        { x: -2.080, y: 8.114, a: false }, { x: -2.739, y: -8.602, a: true }
    ];
    /* How far from the body axis the legs reach while the spider walks along the road: the widest foot and the leg
       radius; a car adds its own reach (`LEG.half` of its radius). The AI aims at the middle of the strip between
       that reach and the far wall, so `SPIDER_CLEAR` - the least distance it settles for - is half a metre more
       than a reference car needs. The gap between body and second leg is much narrower. */
    const LEG_REACH = FEET.reduce((widest, f) => Math.max(widest, Math.abs(f.y)), 0) + LEG.radius;
    const SPIDER_CLEAR = LEG_REACH + 2.05 * LEG.half + 0.5;
    const SMALL_ANIMALS = { sheep: true, penguin: true, crab: true };
    const ANIMALS = AD.ANIMAL_FOR_BIOME || {
        alpine: 'cow', desert: 'llama', harbour: 'crab', salt: 'cow',
        forest: 'sheep', industry: 'sheep', glacier: 'penguin', metro: 'llama'
    };

    function wrapDist(a, b, length) {
        const d = Math.abs(a - b) % length;
        return Math.min(d, length - d);
    }
    function bucketOf(track, s) {
        const f = ((s % track.length) + track.length) % track.length;
        return Math.min(BUCKETS - 1, Math.floor(f / track.length * BUCKETS));
    }
    function place(track, s, offset) {
        const p = AD.pointAt(track, s);
        return { x: p.x + p.nx * offset, y: p.y + p.ny * offset, psi: Math.atan2(p.ty, p.tx), p: p };
    }
    function worldVel(v) {
        if (v.airborne) return [v.wx || 0, v.wy || 0];
        const c = Math.cos(v.psi), s = Math.sin(v.psi);
        return [v.vx * c - v.vy * s, v.vx * s + v.vy * c];
    }
    function scale(v, k) { v.vx *= k; v.vy *= k; }

    AD.createFeatures = function (track, seed, rules) {
        rules = rules || {};
        const base = track.id + '/features/' + seed;
        const length = track.length;
        const fs = {
            rng: AD.rng(AD.hashString(base)),
            rules: rules,
            crates: [], ramps: [], pads: [], destructibles: [], animals: [], crossings: [], setpieces: [], spiders: [], zombies: [],
            buckets: [], stamp: -1, padAt: {}, herdHits: {}, lastT: 0
        };
        for (let i = 0; i < BUCKETS; i++) fs.buckets.push([]);
        const add = f => { fs.buckets[bucketOf(track, f.s)].push(f); return f; };
        const nearLine = s => wrapDist(s, 0, length) < 48;
        const windows = AD.straightWindows(track, 330);

        if (rules.crates !== false) {
            const giftSide = AD.hashString(base + '/gifts') % 2 ? 1 : -1;
            track.pads.forEach((pad, i) => {
                const q = place(track, pad.s, pad.offset);
                const gift = !Array.isArray(rules.weapons) && pad.row % 2 === 1 &&
                    Math.sign(pad.offset) === (pad.row % 4 === 1 ? giftSide : -giftSide);
                fs.crates.push(add({
                    id: i, kind: 'crate', s: pad.s, offset: pad.offset, row: pad.row, gift,
                    x: q.x, y: q.y, taken: -99          /* race time of the last pickup */
                }));
            });
        }

        if (rules.ramps !== false && windows.length) {
            const count = clamp(1 + Math.floor(length / 1400), 2, 5);
            const rng = AD.rng(AD.hashString(base + '/ramps'));
            const rampFlat = s => {
                if (!track.maxZ || !AD.roadProfileAt) return true;
                for (let d = -20; d <= 40; d += 10) {
                    const prof = AD.roadProfileAt(track, s + d);
                    if (Math.abs(prof.curveZ) > 0.004 || Math.abs(prof.slope) > 0.08) return false;
                }
                return true;
            };
            const slots = [];
            for (let k = 0; k < 8 && slots.length < count * 3; k++) {
                for (const w of windows) {
                    const s = w.to - 150 - k * 75;
                    if (s >= w.from + 24 && s >= 48 && s + RAMP.length <= length - 48 && rampFlat(s)) slots.push(s);
                }
            }
            for (let i = 0; i < count && i < slots.length; i++) {
                const s = slots[i];
                const offset = (rng() < 0.5 ? -1 : 1) * 0.24 * track.width;
                const q = place(track, s, offset);
                fs.ramps.push(add({
                    id: fs.ramps.length, kind: 'ramp', s: s, offset: offset, x: q.x, y: q.y, psi: q.psi,
                    width: 0.42 * track.width, length: RAMP.length, height: RAMP.height
                }));
            }
        }

        if (rules.pads !== false) {
            /* The field is still bunched for the first 450 m after the grid: a pad there pulls the whole pack into one
               line and the contacts push cars into the walls. */
            const GRID_CLEAR = 450;
            const count = Math.floor(length / 700);
            const spots = [];
            const exits = AD.straightWindows(track, 200);
            for (const w of exits) spots.push(w.from + 40);
            for (const w of exits) spots.push((w.from + w.to) / 2);
            for (let k = 0; k < count; k++) spots.push(length * (k + 0.5) / Math.max(1, count));
            let sign = 1;
            for (const s of spots) {
                if (fs.pads.length >= count) break;
                if (nearLine(s) || nearLine(s + PAD.length) || s < GRID_CLEAR) continue;
                if (fs.ramps.some(r => wrapDist(r.s, s, length) < 40)) continue;
                if (fs.pads.some(p => wrapDist(p.s, s, length) < 120)) continue;
                const offset = sign * 0.12 * track.width;
                sign = -sign;
                const q = place(track, s, offset);
                fs.pads.push(add({
                    id: fs.pads.length, kind: 'pad', s: s, offset: offset, x: q.x, y: q.y, psi: q.psi,
                    width: PAD.width, length: PAD.length, power: PAD.power, duration: PAD.duration
                }));
            }
            // Only offer the inside line when the road still turns beyond the pad.
            let sharpest = 0.008, apex = null;
            for (let i = 0; i < track.samples.length; i++) {
                const p = track.samples[i];
                if (track.curvature[i] <= sharpest || nearLine(p.s) || p.s < GRID_CLEAR) continue;
                const ahead = track.samples[(i + 6) % track.samples.length];
                const turn = p.tx * ahead.ty - p.ty * ahead.tx;
                if (Math.abs(turn) < 0.17 || fs.ramps.some(r => wrapDist(r.s, p.s, length) < 45) ||
                    fs.pads.some(r => wrapDist(r.s, p.s, length) < 80) ||
                    track.pads.some(r => wrapDist(r.s, p.s, length) < 20)) continue;
                const offset = Math.sign(turn) * p.halfWidth * 0.62;
                apex = { s: p.s, offset, x: p.x + p.nx * offset, y: p.y + p.ny * offset, psi: Math.atan2(p.ty, p.tx) };
                sharpest = track.curvature[i];
            }
            if (apex) fs.pads.push(add({ ...apex, ...SUPER_PAD, kind: 'pad', superTurbo: true, id: fs.pads.length }));
        }

        if (rules.animals !== false) {
            const animalKind = ANIMALS[track.biomeId] || 'cow';
            const count = clamp(Math.floor(length / 1800), 1, 3);
            const spots = [];
            const wide = AD.straightWindows(track, 330).concat(AD.straightWindows(track, 240));
            for (const w of wide) {
                for (let s = w.from + 30; s <= w.to - 30; s += 10) spots.push(s);
            }
            for (let c = 0; c < count; c++) {
                /* Prefer the middle of long straights; rotate through candidates so crossings spread out. */
                let chosen = -1;
                const start = spots.length ? Math.floor(spots.length * (c + 0.5) / count) : 0;
                for (let n = 0; n < spots.length; n++) {
                    const s = spots[(start + n) % spots.length];
                    if (nearLine(s) || nearLine(s - 125) || nearLine(s + 12)) continue;
                    if (fs.ramps.some(r => wrapDist(r.s, s, length) < 130)) continue;
                    if (fs.pads.some(p => wrapDist(p.s, s, length) < 60)) continue;
                    if (fs.crossings.some(x => wrapDist(x.s, s, length) < 150)) continue;
                    chosen = s; break;
                }
                if (chosen < 0) continue;
                const q = place(track, chosen, 0);
                const n = 3 + Math.floor(fs.rng() * 3);
                const walk = 6 + fs.rng() * 2;
                const period = Math.max(14 + fs.rng() * 8, 2 * walk + 2);
                const crossing = {
                    id: fs.crossings.length, kind: animalKind, type: 'crossing', s: chosen, x: q.x, y: q.y,
                    signS: chosen - 120, barsS: chosen - 60, n: n, walk: walk, period: period,
                    phase: fs.rng() * period, half: (track.width + 8) / 2, segment: -1
                };
                fs.crossings.push(crossing);
                for (let i = 0; i < n; i++) {
                    const along = (i - (n - 1) / 2) * 3.2;
                    fs.animals.push(add({
                        id: fs.animals.length, type: 'animal', kind: animalKind, crossing: crossing.id, herd: crossing.id, index: i,
                        s: chosen, along: along, x: q.x, y: q.y, psi: 0, state: 'idle', z: 0, vz: 0, vx: 0, vy: 0, t: 0,
                        trotX: 0, trotY: 0
                    }));
                    poseAnimal(track, crossing, fs.animals[fs.animals.length - 1], 0);
                }
            }
        }

        if (rules.spider !== undefined ? rules.spider : rules.animals !== false) {
            const spot = AD.spiderSpot(track);
            if (spot !== null) {
                const loop = spiderLoop(track, spot);
                const len = 4 * loop.Lh + 2 * Math.PI * loop.o;
                const arng = AD.rng(AD.hashString(base + '/spider-amb'));
                const sp = {
                    id: 0, type: 'spider', kind: 'spider', s: spot, Lh: loop.Lh, o: loop.o, len: len, period: len / SPIDER.speed,
                    phase: fs.rng() * len / SPIDER.speed, armed: true, lastT: -1, x: 0, y: 0, psi: 0, lateral: 0, dir: 1, onHalf: 1,
                    state: 'walk', speed: SPIDER.speed, hitAt: -99, hitBy: {}, legBy: {},
                    webBy: {}, webs: {}, arng: arng, nextAmb: 2 + 3 * arng()
                };
                poseSpider(track, sp, 0);
                fs.spiders.push(sp);
            }
        }

        if (rules.zombie !== undefined ? rules.zombie : rules.animals !== false) {
            const zombieAt = typeof AD.zombieSpot === 'function' ? AD.zombieSpot(track) : null;
            if (zombieAt !== null) fs.zombies.push(AD.createZombie(track, zombieAt, base + '/zombie'));
        }

        if (rules.destructibles !== false) {
            const rng = AD.rng(AD.hashString(base + '/destructibles'));
            const clusters = Math.max(1, Math.round(6 * length / 1000));
            const spots = [];
            for (const w of AD.straightWindows(track, 150)) spots.push(w.from + 25);
            for (let k = 0; k < clusters * 3; k++) spots.push(length * (k + 0.5) / (clusters * 3));
            const placed = [];
            for (const s of spots) {
                if (placed.length >= clusters) break;
                if (nearLine(s) || nearLine(s + 14)) continue;
                if (fs.ramps.some(r => wrapDist(r.s, s, length) < 70)) continue;
                if (fs.pads.some(p => wrapDist(p.s, s, length) < 40)) continue;
                if (fs.crossings.some(x => wrapDist(x.s, s, length) < 60)) continue;
                if (fs.spiders.some(x => wrapDist(x.s, s, length) < x.Lh + x.o + 15)) continue;
                if (fs.zombies.some(x => wrapDist(x.s, s, length) < 60)) continue;
                if (placed.some(p => wrapDist(p, s, length) < 40)) continue;
                placed.push(s);
                const kind = DESTRUCT_KINDS[Math.floor(rng() * DESTRUCT_KINDS.length)];
                const side = rng() < 0.5 ? -1 : 1;
                const r = DESTRUCT[kind].r;
                const items = 3 + Math.floor(rng() * 3);
                const gap = Math.max(2.6, 2 * r + 0.8);
                for (let i = 0; i < items; i++) {
                    const is = s + i * gap;
                    const half = AD.pointAt(track, is).halfWidth;
                    const offset = side * (half - 1.2 - r);
                    const q = place(track, is, offset);
                    fs.destructibles.push(add({
                        id: fs.destructibles.length, type: 'destructible', kind: kind, s: is, offset: offset, x: q.x, y: q.y, hx: q.x, hy: q.y,
                        r: r, state: 'idle', vx: 0, vy: 0, vz: 0, z: 0, spin: 0, t: 0
                    }));
                }
            }
        }

        if (track.biomeId === 'salt') {
            /* A UFO hovers 300 m off the road on the inner side. */
            let cx = 0, cy = 0;
            for (const smp of track.samples) { cx += smp.x; cy += smp.y; }
            cx /= track.samples.length; cy /= track.samples.length;
            const q = place(track, length * 0.3, 0);
            const inward = Math.sign((cx - q.x) * q.p.nx + (cy - q.y) * q.p.ny) || 1;
            fs.setpieces.push({
                id: 0, kind: 'ufo', s: length * 0.3, x: q.x + q.p.nx * inward * 300, y: q.y + q.p.ny * inward * 300, period: 45
            });
        }
        return fs;
    };

    /* Where the spider lives: the middle of a straight of 240 m or more, clear of the line and of
       every crossing, ramp and pad. Track-only (no seed); null when the track has no such straight. */
    /* The loop's half length Lh and lateral offset o at s0 (the body stays on the road, so never over the harbour sea), shrunk to fit inside the straight window; null if it cannot. */
    function spiderLoop(track, s) {
        const road = AD.pointAt(track, s).halfWidth, o = clamp(0.55 * road, 4, road - 2);
        const w = AD.straightWindows(track, 240).find(win => s > win.from && s < win.to);
        const Lh = w ? Math.min(SPIDER.loop, Math.min(s - w.from, w.to - s) - 8 - o) : 0;
        return Lh >= 20 ? { Lh: Lh, o: o, road: road } : null;
    }
    AD.spiderLoop = spiderLoop;
    /* Pose on the loop at race time t, written into out (x, y, psi, lateral, dir, onHalf, pu, dl). */
    function poseSpider(track, sp, t, out) {
        out = out || sp;
        const Lh = sp.Lh, o = sp.o, a = Lh * 2, u = Math.PI * o;
        let d = (((t + sp.phase) % sp.period) + sp.period) % sp.period * SPIDER.speed;
        let pu, pl, du, dl;
        if (d < a) { pu = -Lh + d; pl = o; du = 1; dl = 0; }
        else if ((d -= a) < u) { const f = d / o; pu = Lh + o * Math.sin(f); pl = o * Math.cos(f); du = Math.cos(f); dl = -Math.sin(f); }
        else if ((d -= u) < a) { pu = Lh - d; pl = -o; du = -1; dl = 0; }
        else { const f = (d - a) / o; pu = -Lh - o * Math.sin(f); pl = -o * Math.cos(f); du = -Math.cos(f); dl = Math.sin(f); }
        const p = AD.pointAt(track, sp.s + pu);
        out.x = p.x + p.nx * pl; out.y = p.y + p.ny * pl;
        out.psi = Math.atan2(du * p.ty + dl * p.ny, du * p.tx + dl * p.nx);
        out.lateral = pl; out.dir = du >= 0 ? 1 : -1; out.onHalf = pl >= 0 ? 1 : -1;
        out.pu = pu; out.dl = dl;          /* place along the loop, side it is walking towards */
        return out;
    }
    AD.poseSpider = poseSpider;
    /* Clip phase of the walk cycle at race time t, in cycles: the clip's ground speed is 5 m/s, the spider walks 6. */
    AD.spiderGaitPhase = function (sp, t) {
        const cycles = t * sp.speed / LEG.gaitSpeed;
        return cycles - Math.floor(cycles);
    };
    /* How far a foot is ahead of (+) or behind (-) its rest place along the body at clip phase u (0..1). */
    function stride(u) {
        if (u < LEG.duty) return LEG.step / 2 - LEG.step * (u / LEG.duty);
        const s = (u - LEG.duty) / (1 - LEG.duty);
        return -LEG.step / 2 + LEG.step * (s * s * (3 - 2 * s));
    }
    /* How far the foot of a front leg is up while the spider rears after a body hit: the rear clip's own curve,
       up in 0.55 s, held, down in the last half second. The rear four legs stay on the road. */
    function rearLift(i, age) {
        if (i > 3 || !(age > 0 && age < LEG.rear)) return 0;
        const u = Math.min(1, age / 0.55, (LEG.rear - age) / 0.5);
        return LEG.rearLift[i >> 1] * u * u * (3 - 2 * u);
    }
    /* Feet in the body frame at race time t: x ahead, y to the rig's left, z the height of the foot above its
       planted place. The renderer poses its legs on these, so the drawn feet and the pillars are the same points. */
    const scratchLocal = [];
    AD.spiderFeetLocal = function (sp, t, out) {
        out = out || [];
        const phase = AD.spiderGaitPhase(sp, t), age = t - sp.hitAt;
        for (let i = 0; i < FEET.length; i++) {
            const f = FEET[i], u = (phase + (f.a ? 0 : 0.5)) % 1;
            const o = out[i] || (out[i] = { x: 0, y: 0, z: 0 });
            o.x = f.x + stride(u);
            o.y = f.y;
            o.z = Math.max(u < LEG.duty ? 0 : LEG.lift * Math.sin(Math.PI * (u - LEG.duty) / (1 - LEG.duty)), rearLift(i, age));
        }
        return out;
    };
    /* World positions of the eight feet at race time t, written into out (an array of {x, y, z}). */
    AD.spiderFeet = function (sp, t, out) {
        out = out || [];
        const local = AD.spiderFeetLocal(sp, t, scratchLocal), c = Math.cos(sp.psi), s = Math.sin(sp.psi);
        for (let i = 0; i < local.length; i++) {
            const o = out[i] || (out[i] = { x: 0, y: 0, z: 0 });
            o.x = sp.x + c * local[i].x + s * local[i].y;
            o.y = sp.y + s * local[i].x - c * local[i].y;
            o.z = local[i].z;
        }
        return out;
    };
    AD.SPIDER_LEGS = { feet: FEET, leg: LEG, clear: SPIDER_CLEAR };
    AD.SPIDER_SIM = { SPIDER: SPIDER, LEG: LEG, LEG_REACH: LEG_REACH, SPIDER_CLEAR: SPIDER_CLEAR, wrapDist: wrapDist };
    const spotCache = new WeakMap();
    let spotBusy = false;
    AD.spiderSpot = function (track) {
        if (spotCache.has(track)) return spotCache.get(track);
        /* Re-entered through furnitureProps -> createFeatures: that fs needs no spider. */
        if (spotBusy) return null;
        spotBusy = true;
        try { return findSpiderSpot(track); } finally { spotBusy = false; }
    };
    function findSpiderSpot(track) {
        const length = track.length;
        const fs = AD.createFeatures(track, track.seed, { spider: false, zombie: false, crates: false, destructibles: false });
        /* The bridges are placed once the spot is known and keep clear of it, so the spider does not see them here. */
        const furniture = typeof AD.furnitureProps === 'function' ? AD.furnitureProps(track, { bridges: false }) : [];
        /* The loop corridor needs room. Tier 0 wants no trackside furniture (arches, signs, stands) anywhere along it.
           A circuit with a short lap and many corners has few straights and every one of them is lined with signs
           and stands, so from tier 1 on only furniture that stands within the spider's leg reach (the body offset plus
           the leg reach, with half of the furniture's own radius added) keeps a spot out. */
        const loopClear = (s, tier) => {
            const loop = spiderLoop(track, s);
            if (loop === null) return false;
            const reach = loop.o + LEG_REACH + 1;
            return furniture.every(f => {
                if (wrapDist(f.s, s, length) >= loop.Lh + loop.o + 12) return true;
                if (tier === 0) return false;
                const p = AD.pointAt(track, f.s);
                return Math.hypot(f.x - p.x, f.y - p.y) >= reach + (f.r || 0) * 0.5;
            });
        };
        /* The loop is walked at a steady pace only where the road is nearly dead straight under it. */
        const calm = s => {
            const loop = spiderLoop(track, s);
            if (loop === null) return false;
            const n = track.curvature.length, per = length / n, reach = loop.Lh + loop.o + 6;
            for (let d = -reach; d <= reach; d += per) if (track.curvature[(Math.round((s + d) / per) % n + n) % n] > 0.0075) return false;
            return true;
        };
        const clear = (s, tier) => wrapDist(s, 0, length) >= 150 && calm(s) &&
            fs.crossings.every(c => wrapDist(c.s, s, length) >= 200) &&
            fs.ramps.every(r => wrapDist(r.s, s, length) >= 150) &&
            fs.pads.every(p => wrapDist(p.s, s, length) >= 80) && loopClear(s, tier);
        const windows = AD.straightWindows(track, 240).sort((a, b) => (b.to - b.from) - (a.to - a.from));
        let spot = null;
        for (let tier = 0; tier < 2 && spot === null; tier++) {
            for (const w of windows) {
                const mid = (w.from + w.to) / 2, reach = (w.to - w.from) / 2 - 40;
                for (let k = 0; k <= reach && spot === null; k += 10) {
                    for (const d of k ? [k, -k] : [0]) if (spot === null && clear(mid + d, tier)) spot = mid + d;
                }
                if (spot !== null) break;
            }
        }
        spotCache.set(track, spot);
        return spot;
    }

    /* The spider walks a closed loop along the road at its spot: leg A forward on one road half, a U-turn across
       the road centre, leg B back on the other half, a U-turn back. The pose is a pure function of race time. */
    function warnSpider(race, sp, car) {
        if (race.time === sp.lastT) return;
        sp.lastT = race.time;
        const v = car.v, length = race.track.length, reach = sp.Lh + sp.o;
        const ds = ((sp.s - reach - AD.sampleTrack(race.track, v.x, v.y).s) % length + length) % length;
        if (!sp.armed) {
            if (ds > length * 0.5 && ds < length - 2 * reach) sp.armed = true;
            return;
        }
        if (!v.out && v.vx > 1 && ds > 0 && ds < SPIDER.warn) {
            sp.armed = false;
            AD.emit(race, 'spider_cross', { x: sp.x, y: sp.y, feature: sp.id });
        }
    }
    /* Positional spider ambience: skittering legs & mandible clicks every 5.5 to 8.5 s within 90 m. */
    function spiderAmbience(race, sp, car) {
        const v = car.v;
        if (v.out || race.time < sp.nextAmb || Math.hypot(v.x - sp.x, v.y - sp.y) > SPIDER_WEB.ambienceRange) return;
        sp.nextAmb = race.time + 5.5 + 3 * sp.arng();
        AD.emit(race, 'spider_ambient', { x: sp.x, y: sp.y, feature: sp.id });
    }
    function isTrigger(race, actor, fs) {
        if (fs !== race.features) return !!actor.ghost;
        if (actor.ghost) return false;
        const human = race.cars && race.cars.find(c => c.isPlayer);
        return actor === (human || (race.cars && race.cars[0]));
    }

    /* Animal pose before any hit: a pure function of race time. */
    function poseAnimal(track, crossing, a, t) {
        const P = crossing.period, W = crossing.walk, half = crossing.half;
        const tt = (((t + crossing.phase + a.index * 0.3) % P) + P) % P;
        let lateral, dir, walking = false;
        if (tt < W) { lateral = -half + 2 * half * (tt / W); dir = 1; walking = true; }
        else if (tt < P / 2) { lateral = half; dir = 1; }
        else if (tt < P / 2 + W) { lateral = half - 2 * half * ((tt - P / 2) / W); dir = -1; walking = true; }
        else { lateral = -half; dir = -1; }
        const p = AD.pointAt(track, crossing.s + a.along);
        a.baseX = p.x + p.nx * lateral;
        a.baseY = p.y + p.ny * lateral;
        a.basePsi = Math.atan2(p.ny * dir, p.nx * dir);
        a.baseWalking = walking;
        if (a.state === 'idle' || a.state === 'walk') {
            a.x = a.baseX; a.y = a.baseY; a.psi = a.basePsi;
            a.state = walking ? 'walk' : 'idle';
        }
    }

    /* Bring the world state (destructibles, animals, set pieces) up to race.time exactly once per step. */
    function advance(race, fs) {
        if (fs.stamp === race.time) return;
        const dt = fs.stamp < 0 ? AD.STEP : clamp(race.time - fs.stamp, 0, 0.1);
        fs.stamp = race.time;
        const t = race.time, track = race.track;

        for (const sp of fs.spiders) poseSpider(track, sp, t);
        for (const z of fs.zombies) AD.stepZombie(race, z, t, dt);

        for (const d of fs.destructibles) {
            if (d.state !== 'flying') continue;
            if (t - d.t >= DESTRUCT_RESPAWN) {
                d.state = 'idle'; d.x = d.hx; d.y = d.hy; d.z = 0; d.vx = d.vy = d.vz = 0; d.spin = 0;
            } else if (d.z > 0 || d.vz > 0) {
                d.x += d.vx * dt; d.y += d.vy * dt; d.z += d.vz * dt; d.vz -= GRAVITY * dt;
                if (d.z <= 0) { d.z = 0; d.vz = 0; d.vx = d.vy = 0; }
            }
        }

        for (const a of fs.animals) {
            const c = fs.crossings[a.crossing];
            if (a.state === 'flying') {
                a.x += a.vx * dt; a.y += a.vy * dt; a.z += a.vz * dt; a.vz -= GRAVITY * dt;
                if (a.z <= 0) { a.z = 0; a.vz = 0; a.state = 'trot'; a.t = t; a.trotX = a.x; a.trotY = a.y; }
                poseAnimal(track, c, a, t);
            } else if (a.state === 'trot') {
                poseAnimal(track, c, a, t);
                const k = clamp((t - a.t) / TROT_TIME, 0, 1), e = k * k * (3 - 2 * k);
                a.x = a.trotX + (a.baseX - a.trotX) * e;
                a.y = a.trotY + (a.baseY - a.trotY) * e;
                a.psi = Math.atan2(a.baseY - a.y, a.baseX - a.x) || a.basePsi;
                if (k >= 1) {
                    a.state = a.baseWalking ? 'walk' : 'idle';
                    a.x = a.baseX; a.y = a.baseY; a.psi = a.basePsi;
                }
            } else {
                poseAnimal(track, c, a, t);
            }
        }

        /* Warn three seconds before each walking phase. */
        for (const c of fs.crossings) {
            const segment = Math.floor((t + c.phase + 3) / (c.period / 2));
            if (c.segment >= 0 && segment !== c.segment) {
                AD.emit(race, 'animal_cross', { kind: c.kind, x: c.x, y: c.y, crossing: c.id });
            }
            c.segment = segment;
        }

        for (const sp of fs.setpieces) {
            const prev = ((fs.lastT % sp.period) + sp.period) % sp.period;
            const cur = ((t % sp.period) + sp.period) % sp.period;
            if (prev < 20 && cur >= 20) {
                AD.emit(race, 'ufo_abduct', { x: sp.x, y: sp.y, feature: sp.id });
            }
        }
        fs.lastT = t;
    }

    function inRect(f, v, halfLength, halfWidth, centred) {
        const c = Math.cos(f.psi), s = Math.sin(f.psi);
        const dx = v.x - f.x, dy = v.y - f.y;
        const along = dx * c + dy * s, lateral = -dx * s + dy * c;
        return { along: along, lateral: lateral, inside: (centred ? Math.abs(along) <= halfLength : along >= 0 && along <= halfLength) && Math.abs(lateral) <= halfWidth };
    }

    function clearRamp(race, v) {
        const p = race && race.track && race.track.maxZ ? AD.sampleTrack(race.track, v.x, v.y) : null;
        const slope = p && p.slope ? p.slope * (Math.cos(v.psi) * p.tx + Math.sin(v.psi) * p.ty) : 0;
        v.onRamp = -1; v.pitch = Math.atan(slope); if (!v.airborne) v.z = 0;
    }

    function rampStep(race, actor, ramp) {
        const v = actor.v;
        const r = inRect(ramp, v, ramp.length, ramp.width / 2, false);
        const aligned = Math.cos(AD.wrapAngle(v.psi - ramp.psi)) > 0.35 && v.vx > 1;
        const rp = race && race.track && race.track.maxZ ? AD.roadProfileAt(race.track, ramp.s + clamp(r.along, 0, ramp.length)) : null;
        const roadPitch = rp ? Math.atan(rp.slope) : 0;
        if (v.onRamp === ramp.id) {
            if (r.inside && aligned) {
                v.z = ramp.height * r.along / ramp.length;
                v.pitch = roadPitch + Math.atan2(ramp.height, ramp.length);
            } else if (r.along >= ramp.length && Math.abs(r.lateral) <= ramp.width / 2 + 0.5 && aligned) {
                const vz = v.vx < 12 ? 2 : clamp(0.2 * Math.max(v.vx, 0), 6, 14);
                v.onRamp = -1;
                AD.launch(race, actor, vz, 'ramp');
                if (!v.airborne) { v.z = 0; v.pitch = roadPitch; }
            } else {
                clearRamp(race, v);      /* left over the side, stopped short or reversed off */
            }
        } else if (r.inside && aligned && r.along <= ramp.length * 0.6 && !v.airborne) {
            v.onRamp = ramp.id;
            v.z = ramp.height * r.along / ramp.length;
            v.pitch = roadPitch + Math.atan2(ramp.height, ramp.length);
        }
    }

    function padStep(race, actor, pad, fs) {
        const v = actor.v;
        if (v.airborne || v.z > 0.5) return;
        if (pad.superTurbo && (v.vx < 8 || v.disabled > 0 || Math.cos(v.psi - pad.psi) < 0.6)) return;
        const key = actor.index;
        if (race.time - (fs.padAt[key] === undefined ? -99 : fs.padAt[key]) < PAD.cooldown) return;
        if (!inRect(pad, v, pad.length / 2, pad.width / 2, true).inside) return;
        fs.padAt[key] = race.time;
        if (v.vx > 0 && v.disabled <= 0) v.vx += clamp(95 - v.vx, 0, pad.superTurbo ? SUPER_KICK : PAD.kick);
        v.burst = pad.duration * (v.car.quirk === 'pad_time' ? v.car.quirkK : 1);
        v.burstPower = pad.power;
        let points = 0;
        const lap = actor.lap || 0;
        if (pad.superTurbo && !actor.ghost && actor.superPadLap !== lap) {
            points = AD.addStylePoints(actor, 500, false);
            actor.superPadLap = lap;
        }
        AD.emit(race, 'boost_pad', { car: actor.index, x: pad.x, y: pad.y, superTurbo: !!pad.superTurbo, points });
    }

    function crateStep(race, actor, crate) {
        const v = actor.v;
        if (actor.ghost || !race.weapons || v.z >= CRATE.maxZ) return;
        if (race.time - crate.taken < CRATE.respawn) return;
        if (AD.distance(crate.x, crate.y, v.x, v.y) >= CRATE.radius) return;
        crate.taken = race.time;
        if (crate.gift) {
            const choices = v.damage >= 1 ? ['nitro', 'shield', 'repair'] : ['nitro', 'shield'];
            const bonus = choices[Math.floor(race.rng() * choices.length)];
            if (bonus === 'nitro') { v.nitro = 1; v.overdrive = Math.max(v.overdrive, 1.2); }
            else if (bonus === 'shield') v.shield = Math.max(v.shield, 3.5);
            else v.damage = Math.max(0, v.damage - 45);
            AD.emit(race, 'gift', { x: crate.x, y: crate.y, car: actor.index, bonus });
            return;
        }
        if (actor.weapon) return;
        const field = race.cars.length;
        const rank = Math.max(1, race.standings.indexOf(actor) + 1);
        const fraction = field > 1 ? (rank - 1) / (field - 1) : 0;
        const pool = Array.isArray(race.rules && race.rules.weapons) ? race.rules.weapons : null;
        const id = AD.rollWeapon(race.rng, fraction, pool);
        AD.giveWeapon(race, actor, id);
        AD.emit(race, 'pickup', { x: crate.x, y: crate.y, car: actor.index, id: id, lock: actor.weaponLock });
    }

    function smashStep(race, actor, d) {
        const v = actor.v;
        if (d.state !== 'idle' || v.z > 0.8) return;
        const dx = d.x - v.x, dy = d.y - v.y;
        const dist = Math.hypot(dx, dy);
        if (dist >= d.r + v.car.radius * 0.7) return;
        const spec = DESTRUCT[d.kind];
        const w = worldVel(v);
        const nx = dist > 0.01 ? dx / dist : Math.cos(v.psi), ny = dist > 0.01 ? dy / dist : Math.sin(v.psi);
        /* Deterministic impulse: shoved along the line of impact plus half the car's velocity. */
        d.state = 'flying'; d.t = race.time;
        d.vx = nx * spec.push + w[0] * 0.5; d.vy = ny * spec.push + w[1] * 0.5;
        d.vz = spec.lift; d.z = 0.05; d.spin = (d.id % 2 ? 1 : -1) * (6 + (d.id % 3));
        const free = v.car.quirk === 'sturdy' || v.car.quirk === 'heavy' || (race.rules && race.rules.noSmashPenalty);
        if (!free) scale(v, spec.speed);
        if (actor.tally) actor.tally.smashed++;
        AD.emit(race, 'smash', { car: actor.index, x: d.x, y: d.y, kind: d.kind, feature: d.id });
    }

    function animalStep(race, actor, fs, a) {
        const v = actor.v;
        if (a.state !== 'idle' && a.state !== 'walk') return;
        const dx = a.x - v.x, dy = a.y - v.y;
        const dist = Math.hypot(dx, dy);
        if (v.z >= ANIMAL_HIT_Z) {
            /* Sailing over the herd is not a hit. The cow_vault trick is awarded by
               detectTricks in aura-drift-tricks.js (one path, reading fs.animals). */
            return;
        }
        if (dist >= v.car.radius * 0.6 + 1.1) return;
        const w = worldVel(v);
        const nx = dist > 0.01 ? dx / dist : Math.cos(v.psi), ny = dist > 0.01 ? dy / dist : Math.sin(v.psi);
        a.state = 'flying'; a.t = race.time;
        a.vz = 7; a.z = 0.05;
        a.vx = nx * 3 + w[0] * 0.45; a.vy = ny * 3 + w[1] * 0.45;
        if (!(v.car.quirk === 'heavy' && SMALL_ANIMALS[a.kind])) scale(v, 0.92);
        let points = 0;
        if (!actor.ghost) {
            if (actor.tally) actor.tally.animalHits++;
            points = 150;
            AD.addStylePoints(actor, points, false);
        }
        AD.emit(race, 'animal_hit', { car: actor.index, x: a.x, y: a.y, kind: a.kind, feature: a.id, points: points });
        if (actor.ghost) return;
        const key = a.herd + ':' + actor.index;
        const list = (fs.herdHits[key] || (fs.herdHits[key] = [])).filter(h => race.time - h < 4);
        list.push(race.time);
        fs.herdHits[key] = list;
        if (list.length >= 3) {
            fs.herdHits[key] = [];
            AD.addStylePoints(actor, 1000, false);
            AD.emit(race, 'strike', { car: actor.index, count: list.length, x: a.x, y: a.y });
        }
    }

    function spiderStep(race, actor, sp) {
        const v = actor.v;
        if (v.z >= SPIDER.jump || race.time - (sp.hitBy[actor.index] === undefined ? -99 : sp.hitBy[actor.index]) < SPIDER.cooldown) return;
        /* A capsule along the heading: the body, not the legs, hurts. */
        const hs = Math.max(0, SPIDER.bodyLength / 2 - SPIDER.bodyRadius), c = Math.cos(sp.psi), si = Math.sin(sp.psi);
        const along = clamp((v.x - sp.x) * c + (v.y - sp.y) * si, -hs, hs);
        const px = sp.x + c * along, py = sp.y + si * along;
        const dx = v.x - px, dy = v.y - py, dist = Math.hypot(dx, dy);
        const reach = SPIDER.bodyRadius + v.car.radius * 0.6;
        if (dist >= reach) return;
        sp.hitBy[actor.index] = race.time;
        const nx = dist > 0.01 ? dx / dist : -si, ny = dist > 0.01 ? dy / dist : c;
        const heavy = v.car.quirk === 'heavy';
        const side = Math.cos(v.psi) * (sp.y - v.y) - Math.sin(v.psi) * (sp.x - v.x) > 0 ? -1 : 1;
        /* The ghost replays the recorded inputs, so it must be braked exactly like the player: applyHit
           refuses ghosts, hence the flag is lifted for this one call (events are muted by the race). */
        const wasGhost = actor.ghost;
        actor.ghost = false;
        const landed = AD.applyHit(race, actor, {
            by: -1, x: px, y: py, weapon: 'spider', speed: heavy ? 0.55 : 0.35, disable: 1.0, spin: side * 1.2,
            push: { x: nx, y: ny, m: 6 }, quiet: true
        });
        actor.ghost = wasGhost;
        if (!landed) return;
        /* Move the car out of the body, but never out of the road corridor. */
        let ox = px + nx * (reach + 0.4), oy = py + ny * (reach + 0.4);
        const at = AD.sampleTrack(race.track, ox, oy), limit = at.halfWidth - v.car.radius;
        if (Math.abs(at.offset) > limit) {
            const p = AD.pointAt(race.track, at.s), shift = Math.sign(at.offset) * limit - at.offset;
            ox += p.nx * shift; oy += p.ny * shift;
        }
        v.x = ox; v.y = oy;
        /* A hit while the spider is still rearing does not restart the rear: the legs stay where the model has them. */
        if (race.time - sp.hitAt >= LEG.rear) sp.hitAt = race.time;
        if (actor.tally) actor.tally.spiderHits++;
        AD.emit(race, 'spider_hit', { car: actor.index, x: px, y: py, feature: sp.id, heavy: heavy });
    }

    const scratchFeet = [];
    /* A leg is a pillar at its foot. A car that touches one is put beside it and stopped dead: no damage, no
       disable, it simply cannot drive through. Cloaked cars and cars above the jump height pass, and so does a
       foot that the spider has lifted clear of a car roof: the two front leg pairs while it rears after a body
       hit. The ghost runs through the same code. */
    function spiderLegs(race, actor, sp) {
        const v = actor.v;
        if (v.z >= SPIDER.jump || v.cloak > 0) return;
        const reach = LEG.radius + v.car.radius * LEG.half;
        const feet = AD.spiderFeet(sp, race.time, scratchFeet);
        for (let i = 0; i < feet.length; i++) {
            const f = feet[i], dx = v.x - f.x, dy = v.y - f.y, dist = Math.hypot(dx, dy);
            if (f.z >= LEG.clear || dist >= reach) continue;
            const nx = dist > 0.01 ? dx / dist : -Math.sin(sp.psi), ny = dist > 0.01 ? dy / dist : Math.cos(sp.psi);
            /* Beside the pillar, but never out of the road corridor. */
            let ox = f.x + nx * (reach + 0.05), oy = f.y + ny * (reach + 0.05);
            const at = AD.sampleTrack(race.track, ox, oy), limit = at.halfWidth - v.car.radius;
            if (Math.abs(at.offset) > limit) {
                const p = AD.pointAt(race.track, at.s), shift = Math.sign(at.offset) * limit - at.offset;
                ox += p.nx * shift; oy += p.ny * shift;
            }
            v.x = ox; v.y = oy;
            if (v.airborne) { v.wx = 0; v.wy = 0; if (v.vz > 0) v.vz = 0; }
            else { v.vx = 0; v.vy = 0; }
            v.r = 0; v.burst = 0;
            if (actor.ai) actor.ai.legStop = 0.3;
            const last = sp.legBy[actor.index];
            if (last === undefined || race.time - last >= LEG.gap) {
                sp.legBy[actor.index] = race.time;
                AD.emit(race, 'spider_leg', { car: actor.index, x: f.x, y: f.y, leg: i, feature: sp.id });
            }
        }
    }

    /* Web thread: the spider shoots silk at passing cars that are too slow, strongly braking them until
       strain, distance or time snaps the thread. The ghost runs identical physics without events. */
    function spiderWebStep(race, actor, sp, dt) {
        const v = actor.v;
        const dist = Math.hypot(v.x - sp.x, v.y - sp.y);
        function snapWeb(reason) {
            delete sp.webs[actor.index];
            v.webbed = 0;
            sp.webBy[actor.index] = race.time;
            AD.emit(race, 'spider_web_snap', {
                car: actor.index, x: (sp.x + v.x) / 2, y: (sp.y + v.y) / 2, feature: sp.id, reason: reason
            });
        }
        const web = sp.webs[actor.index];
        if (web) {
            if (v.out) { snapWeb('out'); return; }
            if (v.cloak > 0) { snapWeb('cloak'); return; }
            if (v.shield > 0) { snapWeb('shield'); return; }
            if (v.z >= SPIDER_WEB.maxZ) { snapWeb('air'); return; }
            if (dist >= SPIDER_WEB.breakDist) { snapWeb('dist'); return; }
            web.age += dt;
            const heavy = v.car.quirk === 'heavy';
            const boosting = !!(v.boost || v.overdrive > 0);
            const rate = SPIDER_WEB.dragRate * (heavy ? SPIDER_WEB.heavyDrag : 1) * (boosting ? 0.55 : 1);
            const keep = Math.exp(-rate * dt);
            if (v.vx > 0) v.vx *= keep;
            if (v.airborne) { v.wx *= keep; v.wy *= keep; }
            v.burst = 0;
            const pull = (v.throttle > 0.15 ? SPIDER_WEB.strainRate : 0.14) +
                Math.max(0, dist - web.attachDist) * SPIDER_WEB.stretchRate +
                Math.max(0, v.vx) * 0.012;
            web.strain = clamp(web.strain + pull * (boosting ? SPIDER_WEB.boostMul : 1) * dt, 0, 1);
            v.webbed = Math.max(0.05, web.strain);
            if (web.strain >= 1) { snapWeb('strain'); return; }
            if (web.age >= SPIDER_WEB.maxTime) { snapWeb('time'); return; }
            return;
        }
        v.webbed = 0;
        if (v.z >= SPIDER_WEB.maxZ || v.cloak > 0 || race.time - sp.hitAt < LEG.rear) return;
        const lastWeb = sp.webBy[actor.index] === undefined ? -99 : sp.webBy[actor.index];
        if (race.time - lastWeb < SPIDER_WEB.cooldown) return;
        if (v.vx < SPIDER_WEB.minSpeed || v.vx >= SPIDER_WEB.maxSpeed) return;
        if (dist > SPIDER_WEB.range || dist < SPIDER.bodyRadius + 1.5) return;
        if (v.shield > 0) {
            sp.webBy[actor.index] = race.time;
            AD.emit(race, 'shield_block', { x: v.x, y: v.y, car: actor.index, by: -1 });
            return;
        }
        sp.webs[actor.index] = { car: actor.index, age: 0, strain: 0, attachDist: dist };
        v.vx *= SPIDER_WEB.attachKeep;
        v.burst = 0;
        if (v.airborne) { v.wx *= SPIDER_WEB.attachKeep; v.wy *= SPIDER_WEB.attachKeep; }
        v.webbed = 0.05;
        AD.emit(race, 'spider_web', {
            car: actor.index, x: v.x, y: v.y, sx: sp.x, sy: sp.y, feature: sp.id, speed: v.vx
        });
    }

    AD.updateActorFeatures = function (race, actor, fs, dt) {
        if (!fs) return;
        advance(race, fs);
        const v = actor.v;
        if ((fs.spiders.length || fs.zombies.length) && isTrigger(race, actor, fs)) {
            for (const sp of fs.spiders) { warnSpider(race, sp, actor); spiderAmbience(race, sp, actor); }
            for (const z of fs.zombies) AD.zombieAmbience(race, z, actor);
        }
        if (v.out) return;
        if (v.airborne && v.onRamp >= 0) v.onRamp = -1;
        if (v.onRamp >= 0) {
            const ramp = fs.ramps[v.onRamp];
            if (ramp) rampStep(race, actor, ramp); else clearRamp(v);
        }
        const track = race.track;
        for (const sp of fs.spiders) { spiderStep(race, actor, sp); spiderLegs(race, actor, sp); spiderWebStep(race, actor, sp, dt); }
        for (const z of fs.zombies) AD.zombieHit(race, actor, z);
        const sample = AD.sampleTrack(track, v.x, v.y);
        const centre = bucketOf(track, sample.s);
        for (let n = -1; n <= 1; n++) {
            const list = fs.buckets[(centre + n + BUCKETS) % BUCKETS];
            for (let i = 0; i < list.length; i++) {
                const f = list[i];
                switch (f.type || f.kind) {
                    case 'ramp': if (v.onRamp !== f.id) rampStep(race, actor, f); break;
                    case 'pad': padStep(race, actor, f, fs); break;
                    case 'crate': crateStep(race, actor, f); break;
                    case 'animal': animalStep(race, actor, fs, f); break;
                    case 'destructible': smashStep(race, actor, f); break;
                }
            }
        }
    };

    AD.updateFeatures = function (race, fs, dt) {
        if (fs) advance(race, fs);
    };

    /* Lateral nudge for the AI in metres (positive = left): towards pads, crates and
       ramps ahead, away from standing obstacles the car would pay for. */
    function padCrowded(race, car, v) {
        for (const other of race.cars) {
            if (other === car || other.v.out) continue;
            if (Math.abs(other.v.x - v.x) < 12 && Math.abs(other.v.y - v.y) < 12 && Math.hypot(other.v.x - v.x, other.v.y - v.y) < 12) return true;
        }
        return false;
    }

    AD.featureLaneBias = function (race, car, sample) {
        const fs = race.features;
        const v = car.v;
        if (!fs || !sample || v.airborne) return 0;
        const length = race.track.length;
        const first = bucketOf(race.track, sample.s);
        let pull = 0, pullAt = Infinity, push = 0;
        const free = v.car.quirk === 'sturdy' || v.car.quirk === 'heavy';
        if (!free) for (const z of fs.zombies) push += AD.zombieLaneBias(race, z, sample, length);
        for (let n = 0; n <= 3; n++) {
            const list = fs.buckets[(first + n) % BUCKETS];
            for (const f of list) {
                const ds = ((f.s - sample.s) % length + length) % length;
                if (ds < 8 || ds > 80) continue;
                const gap = f.offset === undefined ? 0 : f.offset - sample.offset;
                if (f.kind === 'pad' && ds < pullAt) {
                    if (f.superTurbo && v.vx + SUPER_KICK > (car.ai?.targetSpeed || 0) + 5) continue;
                    /* Six cars turning for the same pad at once end in a heap: a rival with company beside him
                       leaves the pad to the next car. */
                    if (padCrowded(race, car, v)) continue;
                    pullAt = ds; pull = clamp(gap, -3.5, 3.5);
                }
                else if (f.kind === 'crate' && race.weapons && (!car.weapon || f.gift) && race.time - f.taken >= CRATE.respawn && ds < pullAt) {
                    pullAt = ds; pull = clamp(gap, -3.5, 3.5) * 0.8;
                } else if (f.kind === 'ramp' && v.vx > 20 && ds < pullAt) { pullAt = ds; pull = clamp(gap, -3.5, 3.5) * 0.5; }
                else if (!free && f.state === 'idle' && f.r !== undefined && ds < 45 && Math.abs(gap) < 2.8) {
                    push += (gap >= 0 ? -1 : 1) * 1.2;
                }
            }
        }
        return clamp(pull + push, -4, 4);
    };

    AD.validateFeatures = function (track, fs) {
        const reasons = [];
        const length = track.length;
        const all = [].concat(fs.crates, fs.ramps, fs.pads, fs.destructibles, fs.crossings, fs.setpieces, fs.spiders, fs.zombies);
        for (const f of all) {
            if (!isFinite(f.x) || !isFinite(f.y)) reasons.push(f.kind + ' ' + f.id + ' has no position');
            if (f.kind !== 'ufo' && wrapDist(f.s, 0, length) < 40) reasons.push(f.kind + ' ' + f.id + ' within 40 m of the line');
        }
        for (const r of fs.ramps) {
            const end = Math.min(r.s + 150, length - 1);
            for (let i = 0; i < track.samples.length; i++) {
                const smp = track.samples[i];
                if (smp.s >= r.s && smp.s <= end && track.curvature[i] >= 0.01) {
                    reasons.push('ramp ' + r.id + ' has a bend inside its runout'); break;
                }
            }
        }
        for (const c of fs.crates) {
            const smp = AD.sampleTrack(track, c.x, c.y);
            if (Math.abs(smp.offset) >= smp.halfWidth) reasons.push('crate ' + c.id + ' outside the corridor');
        }
        return { ok: reasons.length === 0, reasons: reasons };
    };
})();
