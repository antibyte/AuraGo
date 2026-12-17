/* Aura Drift - the zombie hazard (simulation). One zombie per track shuffles back and forth over a short
   stretch of a straight on ONE road half, through a seeded schedule of gaits and pauses. Its pose is a pure
   function of race time; a car that runs it down flings it (flight, lying, get-up, shuffle back to the
   schedule) and is braked. Everything here is deterministic; the ghost's own fs replays it identically. */
(function () {
    'use strict';
    const AD = window.AuraDriftCore;
    const clamp = AD.clamp;

    /* Ground speed (m/s at the model's 1.75 m, in place clips) comes from the clip pack zombert.json; the game
       scales the zombie to about 3.25 m and moves it at speed * scale so no foot slides. */
    const ZOMBIE = {
        height: 3.25, modelHeight: 1.75, stretch: 20, radius: 1.125, jump: 1.6, minSpeed: 5, brake: 0.6, brakeHeavy: 0.8,
        turn: 1.4, flightUp: 7, gravity: 18, down: 1.0, getUpClip: 5.46, getUpRate: 1.5, trot: 2.0, groan: 80,
        gaits: { 'zombie-walk': 0.22, 'zombie-slow-walk': 0.347, 'zombie-twitch-walk': 0.662, 'zombie-drag-run': 1.339 },
        weights: [['zombie-walk', 0.2], ['zombie-slow-walk', 0.25], ['zombie-twitch-walk', 0.3], ['zombie-drag-run', 0.25]]
    };
    ZOMBIE.scale = ZOMBIE.height / ZOMBIE.modelHeight;
    AD.ZOMBIE = ZOMBIE;

    const smooth = k => k * k * (3 - 2 * k);
    function wrapDist(a, b, length) {
        const d = Math.abs(a - b) % length;
        return Math.min(d, length - d);
    }

    /* The spot: the middle of a straight, away from the spider loop, crossings, ramps, pads, the line and furniture. */
    const spotCache = new WeakMap();
    AD.zombieSpot = function (track) {
        if (spotCache.has(track)) return spotCache.get(track);
        const length = track.length, reach = ZOMBIE.stretch + 12;
        const fs = AD.createFeatures(track, track.seed, { spider: false, zombie: false, crates: false, destructibles: false });
        const furniture = typeof AD.furnitureProps === 'function' ? AD.furnitureProps(track) : [];
        const spider = typeof AD.spiderSpot === 'function' ? AD.spiderSpot(track) : null;
        const loop = spider !== null && AD.spiderLoop ? AD.spiderLoop(track, spider) : null;
        /* Its walk is a pure function of the road under it (pointAt keeps the normal of the sample behind it, so on a bend the offset jumps at every 4 m): it keeps to a stretch that is nearly dead straight. */
        const calm = s => {
            const n = track.curvature.length, per = length / n;
            for (let d = -reach; d <= reach; d += per) if (track.curvature[(Math.round((s + d) / per) % n + n) % n] > 0.0035) return false;
            return true;
        };
        const clear = s => wrapDist(s, 0, length) >= 150 && calm(s) &&
            (spider === null || wrapDist(s, spider, length) >= (loop ? loop.Lh + loop.o : 70) + 120 + ZOMBIE.stretch) &&
            fs.crossings.every(c => wrapDist(c.s, s, length) >= 150) &&
            fs.ramps.every(r => wrapDist(r.s, s, length) >= 150) &&
            fs.pads.every(p => wrapDist(p.s, s, length) >= 80) &&
            furniture.every(f => wrapDist(f.s, s, length) >= reach + 12);
        const windows = AD.straightWindows(track, 240).sort((a, b) => (b.to - b.from) - (a.to - a.from));
        let spot = null;
        for (const w of windows) {
            const mid = (w.from + w.to) / 2, room = (w.to - w.from) / 2 - reach - 8;
            for (let k = 0; k <= room && spot === null; k += 10) {
                for (const d of k ? [k, -k] : [0]) if (spot === null && clear(mid + d)) spot = mid + d;
            }
            if (spot !== null) break;
        }
        spotCache.set(track, spot);
        return spot;
    };

    /* The seeded schedule is generated on demand, always in the same order, so any query time gives the same answer. */
    function extend(z, upTo) {
        const segs = z.segs, L = ZOMBIE.stretch;
        while (segs.length === 0 || segs[segs.length - 1].t1 <= upTo) {
            const last = segs[segs.length - 1], t0 = last ? last.t1 : 0, u = last ? last.uEnd : z.u0, dir = last ? last.dirAfter : z.dir0;
            if (last && last.atEnd) {
                segs.push({ t0, t1: t0 + ZOMBIE.turn, kind: 'turn', gait: 'zombie-idle', u0: u, uEnd: u, dir, dirAfter: -dir, atEnd: false, v: 0 });
                continue;
            }
            const r = z.rng();
            if (r < 0.22) {
                const dur = 2 + 4 * z.rng();
                segs.push({ t0, t1: t0 + dur, kind: 'idle', gait: 'zombie-idle', u0: u, uEnd: u, dir, dirAfter: dir, atEnd: false, v: 0 });
                continue;
            }
            let pick = z.rng(), gait = ZOMBIE.weights[ZOMBIE.weights.length - 1][0];
            for (const w of ZOMBIE.weights) { if (pick < w[1]) { gait = w[0]; break; } pick -= w[1]; }
            const v = ZOMBIE.gaits[gait] * ZOMBIE.scale, room = dir > 0 ? L - u : u + L;
            let dur = 5 + 10 * z.rng(), atEnd = false;
            if (v * dur >= room) { dur = room / v; atEnd = true; }
            if (dur < 0.05) { segs.push({ t0, t1: t0 + 0.05, kind: 'idle', gait: 'zombie-idle', u0: u, uEnd: u, dir, dirAfter: dir, atEnd: true, v: 0 }); continue; }
            segs.push({ t0, t1: t0 + dur, kind: 'walk', gait, u0: u, uEnd: u + dir * v * dur, dir, dirAfter: dir, atEnd, v });
        }
    }
    function segmentAt(z, t) {
        extend(z, t);
        const segs = z.segs;
        let lo = 0, hi = segs.length - 1;
        while (lo < hi) { const mid = (lo + hi) >> 1; if (segs[mid].t1 <= t) lo = mid + 1; else hi = mid; }
        return segs[lo];
    }

    /* The scheduled pose at race time t (pure): x, y, psi, state ('idle'|'walk'|'turn'), gait (clip id), speed, u, dir. */
    function schedulePose(track, z, t, out) {
        t = Math.max(0, t);
        const sg = segmentAt(z, t), k = clamp((t - sg.t0) / Math.max(1e-6, sg.t1 - sg.t0), 0, 1);
        const u = sg.u0 + (sg.uEnd - sg.u0) * k, p = AD.pointAt(track, z.s + u);
        out.x = p.x + p.nx * z.lat; out.y = p.y + p.ny * z.lat;
        const head = Math.atan2(sg.dir * p.ty, sg.dir * p.tx);
        out.psi = sg.kind === 'turn' ? AD.wrapAngle(head + Math.PI * smooth(k)) : head;
        out.state = sg.kind; out.gait = sg.gait; out.speed = sg.v; out.u = u; out.dir = sg.dir;
        return out;
    }
    AD.zombieSchedulePose = schedulePose;

    function setClip(z, phase) {
        z.clip = phase === 'flying' || phase === 'down' ? 'zombie-fall' : phase === 'getup' ? 'zombie-get-up' : phase === 'return' ? 'zombie-drag-run' : z.sched.gait;
        z.clipSpeed = phase === 'flying' || phase === 'down' ? 3.5 : phase === 'getup' ? ZOMBIE.getUpRate : 1;
    }

    AD.createZombie = function (track, spot, seedKey) {
        const p = AD.pointAt(track, spot), rng = AD.rng(AD.hashString(seedKey));
        const z = {
            id: 0, type: 'zombie', kind: 'zombie', s: spot, side: rng() < 0.5 ? -1 : 1, rng: rng, grng: AD.rng(AD.hashString(seedKey + '/groan')), segs: [],
            lat: 0, u0: 0, dir0: rng() < 0.5 ? -1 : 1, x: 0, y: 0, psi: 0, z: 0, tumble: 0, spin: 0, vx: 0, vy: 0, vz: 0,
            phase: 'none', phaseT: 0, rx: 0, ry: 0, returnFor: 1, state: 'idle', gait: 'zombie-idle', speed: 0, clip: 'zombie-idle', clipSpeed: 1,
            sched: {}, lastT: -1, hitAt: -99, nextGroan: 0
        };
        z.lat = z.side * 0.5 * p.halfWidth;
        z.u0 = (rng() * 2 - 1) * ZOMBIE.stretch * 0.5;
        z.nextGroan = 2 + 4 * z.grng();
        schedulePose(track, z, 0, z.sched);
        AD.stepZombie({ track: track, time: 0 }, z, 0, AD.STEP);
        return z;
    };

    /* Brings the zombie up to race time t (once per step per fs, from advance). */
    AD.stepZombie = function (race, z, t, dt) {
        const track = race.track, base = schedulePose(track, z, t, z.sched);
        if (z.phase === 'none') {
            z.x = base.x; z.y = base.y; z.psi = base.psi; z.state = base.state; z.gait = base.gait; z.speed = base.speed; z.z = 0; z.tumble = 0;
        } else if (z.phase === 'flying') {
            z.x += z.vx * dt; z.y += z.vy * dt; z.z += z.vz * dt; z.vz -= ZOMBIE.gravity * dt; z.tumble += z.spin * dt;
            if (z.z <= 0) { z.z = 0; z.vz = 0; z.tumble = 0; z.phase = 'down'; z.phaseT = t; }
        } else if (z.phase === 'down') {
            if (t - z.phaseT >= ZOMBIE.down) { z.phase = 'getup'; z.phaseT = t; }
        } else if (z.phase === 'getup') {
            if (t - z.phaseT >= ZOMBIE.getUpClip / ZOMBIE.getUpRate) {
                z.phase = 'return'; z.phaseT = t; z.rx = z.x; z.ry = z.y;
                z.returnFor = clamp(Math.hypot(base.x - z.x, base.y - z.y) / ZOMBIE.trot, 2.5, 8);
            }
        } else {
            const k = clamp((t - z.phaseT) / z.returnFor, 0, 1), e = smooth(k);
            const nx = z.rx + (base.x - z.rx) * e, ny = z.ry + (base.y - z.ry) * e;
            if (Math.hypot(nx - z.x, ny - z.y) > 1e-4) z.psi = Math.atan2(ny - z.y, nx - z.x);
            z.x = nx; z.y = ny; z.state = 'walk';
            if (k >= 1) { z.phase = 'none'; z.x = base.x; z.y = base.y; z.psi = base.psi; z.state = base.state; z.gait = base.gait; z.speed = base.speed; }
        }
        setClip(z, z.phase);
        z.lastT = t;
    };

    function worldVel(v) {
        if (v.airborne) return [v.wx || 0, v.wy || 0];
        const c = Math.cos(v.psi), s = Math.sin(v.psi);
        return [v.vx * c - v.vy * s, v.vx * s + v.vy * c];
    }

    /* A car runs the zombie down: it is flung, the car is braked (the ghost's physics are identical; only events and tally are not). */
    AD.zombieHit = function (race, actor, z) {
        if (z.phase !== 'none' && z.phase !== 'return') return;
        const v = actor.v;
        if (v.z >= ZOMBIE.jump) return;
        const dx = z.x - v.x, dy = z.y - v.y, dist = Math.hypot(dx, dy);
        if (dist >= v.car.radius * 0.6 + ZOMBIE.radius) return;
        const w = worldVel(v);
        /* A parked or crawling car does not fling it: the car must close in on the zombie at 5 m/s or more. */
        const zs = z.phase === 'none' ? z.speed : 0;
        if (Math.hypot(w[0] - zs * Math.cos(z.psi), w[1] - zs * Math.sin(z.psi)) < ZOMBIE.minSpeed) return;
        const nx = dist > 0.01 ? dx / dist : Math.cos(v.psi), ny = dist > 0.01 ? dy / dist : Math.sin(v.psi);
        z.phase = 'flying'; z.phaseT = race.time; z.z = 0.05; z.vz = ZOMBIE.flightUp; z.tumble = 0;
        z.vx = w[0] * 0.8 + nx * 4; z.vy = w[1] * 0.8 + ny * 4; z.spin = (z.side > 0 ? 1 : -1) * 8;
        z.hitAt = race.time; setClip(z, 'flying');
        const heavy = v.car.quirk === 'heavy', k = heavy ? ZOMBIE.brakeHeavy : ZOMBIE.brake;
        v.vx *= k; v.vy *= k;
        if (v.airborne) { v.wx *= k; v.wy *= k; }
        let points = 0;
        if (!actor.ghost) {
            if (actor.tally) actor.tally.zombieHits++;
            points = 150;
            AD.addStylePoints(actor, points, false);
        }
        AD.emit(race, 'zombie_hit', { car: actor.index, x: z.x, y: z.y, feature: z.id, heavy: heavy, points: points });
    };

    /* Positional ambience: a groan every 6 to 9 s (seeded) while the trigger car is within 80 m. */
    AD.zombieAmbience = function (race, z, car) {
        const v = car.v;
        if (v.out || race.time < z.nextGroan || Math.hypot(v.x - z.x, v.y - z.y) > ZOMBIE.groan) return;
        z.nextGroan = race.time + 6 + 3 * z.grng();
        AD.emit(race, 'zombie_groan', { x: z.x, y: z.y, feature: z.id });
    };

    /* AI: steer clear of a standing zombie 15 to 70 m ahead (like destructibles). Returns the lateral nudge in metres. */
    AD.zombieLaneBias = function (race, z, sample, length) {
        if (z.phase !== 'none') return 0;
        const ds = ((z.s - sample.s) % length + length) % length;
        if (ds < 15 - ZOMBIE.stretch || ds > 70 + ZOMBIE.stretch) return 0;
        const gap = z.lat - sample.offset;
        return Math.abs(gap) < 3.2 ? (gap >= 0 ? -1 : 1) * 2.4 : 0;
    };
})();
