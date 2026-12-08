/* Aura Drift - spider approach planner (AI look-ahead and timing around the spider loop).
   Separated from aura-drift-features.js; consumes AD.SPIDER_SIM and exposes
   AD.spiderWallBand / AD.spiderApproach. */
(function () {
    'use strict';
    const AD = window.AuraDriftCore;
    const clamp = AD.clamp;
    const SIM = AD.SPIDER_SIM;
    if (!SIM) return;

    const SPIDER = SIM.SPIDER;
    const LEG = SIM.LEG;
    const FEET = AD.SPIDER_LEGS.feet;
    const LEG_REACH = SIM.LEG_REACH;
    const SPIDER_CLEAR = SIM.SPIDER_CLEAR;
    const wrapDist = SIM.wrapDist;
    const poseSpider = AD.poseSpider;
    void wrapDist;

    const scratchPose = {}, scratchLater = {}, scratchProbe = {};

    /* How far ahead a driver plans around the spider: far enough to brake from top speed and to change lanes
       before a U-turn. */
    const SPIDER_AHEAD = 500;
    /* The speed a driver carries through the strip beside the spider. */
    const SPIDER_PASS = 30;
    /* The ways past, fastest first: the strip beside the spider at speed, then the same strip slower. The first
       one that gets him past without touching the spider is the one he takes, so he times his arrival, not a stop. */
    const SPIDER_CAPS = [45, 38, SPIDER_PASS, 24, 18, 13, 9];
    /* Where a driver stands who has to wait for the spider, how far past the loop he must be to be out of it, and
       within what distance of the spider the car is beside it: that is where its side is settled. */
    const SPIDER_HALT = 40, SPIDER_EXIT = 40, SPIDER_MEET = 29;
    /* How far short of the wall contact line a driver keeps the car while he passes the spider. The planner and
       the driver use the same band, so the lane he is given is one he may hold. */
    const SPIDER_WALL = 0.7;
    /* A crest steep enough to throw a car that crosses it at 34 m/s or more (aura-drift-tricks.js): a driver who
       still has to pass the spider after it is down to HILL_SPEED before it. A car in the air can neither brake
       nor steer, so a flight between him and the spider would leave him at full speed in the wrong lane. */
    const HILL_SPEED = 32, HILL_RANGE = 700;

    /* Where the spider will stand when the car gets there: its place along the road first (the loop is up to 61 m
       long), then its pose at that moment. `speed` is the speed the driver expects to carry, so the same question
       can be asked for a slower arrival; the pose is written into `out`. Returns null when no spider is in reach. */
    function spiderArrival(race, car, sample, speed, out) {
        const fs = race.features, v = car.v, length = race.track.length, pace = speed || Math.max(12, v.vx);
        let best = null, bestAt = Infinity;
        for (const sp of fs.spiders) {
            let dsC = ((sp.s - sample.s) % length + length) % length;
            if (dsC > length / 2) dsC -= length;                 /* inside the loop or already past it */
            const reach = sp.Lh + sp.o;
            if (dsC > SPIDER_AHEAD + reach || dsC < -reach - 30) continue;
            const pu = poseSpider(race.track, sp, race.time + Math.max(0, dsC - reach) / pace, scratchProbe).pu;
            const ds = dsC + pu;                                 /* metres from the car to the spider along the road */
            if (ds < -25 || ds > SPIDER_AHEAD || ds >= bestAt) continue;
            best = poseSpider(race.track, sp, race.time + Math.max(0, ds) / pace, out); bestAt = ds;
            best.ds = ds; best.sp = sp; best.t = race.time + Math.max(0, ds) / pace; best.speed = pace;
        }
        return best;
    }

    /* The lane beside a spider in this pose: the middle of the strip between its legs and the far wall on the side
       it is not on - or, while it turns, the side its body is leaving. The strip starts where the slack the touch
       test adds to every foot ends (less on a road too narrow for it), so a lane it gives is one the test clears. */
    function spiderLane(pose, radius, lim) {
        const need = LEG_REACH + radius * LEG.half + planPad, strip = Math.min(lim, need - Math.abs(pose.lateral));
        return (pose.dl !== 0 ? -Math.sign(pose.dl) : (pose.lateral > 0 ? -1 : 1)) * (strip + lim) / 2;
    }
    /* How far from the road's centre line a car of this radius may be while it passes the spider. */
    AD.spiderWallBand = function (sample, radius) { return sample.halfWidth - radius - SPIDER_WALL; };
    /* A plan's own copy of a spider pose: the look-ahead table is reused by the next evaluation. */
    function spiderPoseCopy(P, sp, t, speed, ds) {
        return { x: P.x, y: P.y, psi: P.psi, lateral: P.lateral, dir: P.dir, onHalf: P.onHalf, pu: P.pu, dl: P.dl, ds: ds, sp: sp, t: t, speed: speed };
    }

    const crestCache = new WeakMap();
    /* The parts of the hills where the road falls away faster than 0.0045 per metre: a car that crosses them at
       34 m/s or more takes off. Cached per track. */
    function spiderCrests(track) {
        let list = crestCache.get(track);
        if (!list) {
            list = [];
            for (const h of (track.hills || [])) {
                const span = h.length, steep = 0.0045 * span * span / (2 * Math.PI * Math.PI * h.height);
                if (!(steep < 1)) continue;
                const half = Math.acos(steep) / (2 * Math.PI) * span;
                list.push({ from: h.center - half, to: h.center + half });
            }
            crestCache.set(track, list);
        }
        return list;
    }
    /* The speed the next crest allows at s: HILL_SPEED by the time the car reaches it, and held while it is on it;
       only the stretch up to `reach` ahead is the plan's business, a crest beyond the spider is crossed as it is. */
    function crestCap(track, s, decel, reach) {
        const length = track.length;
        let cap = Infinity;
        for (const c of spiderCrests(track)) {
            const ahead = ((c.to - s) % length + length) % length, width = c.to - c.from;
            if (ahead - width > reach) continue;                 /* behind the car, or beyond the stretch this plan covers */
            cap = Math.min(cap, Math.sqrt(HILL_SPEED * HILL_SPEED + 2 * decel * Math.max(0, ahead - width)));
        }
        return cap;
    }

    const PLAN_DT = 0.2, PLAN_STEPS = 150, PLAN_EVERY = 0.2;
    const PLAN_CLAMP = 0.8, PLAN_PAD = 0.8;      /* seconds of slack on the spider's timing, metres on every foot and the body */
    const PLAN_LAG = 0.35;                       /* seconds the car takes to answer a lane change */
    const FOOT_AHEAD = FEET.reduce((far, f) => Math.max(far, f.x), 0) + LEG.step / 2 + LEG.radius;
    const planPoses = [], planFeet = [], planStamp = new Int32Array((PLAN_STEPS + 1) * 3);
    const planS = new Float64Array(PLAN_STEPS + 1), planV = new Float64Array(PLAN_STEPS + 1);
    const paceAt = new Float64Array(1024), paceStamp = new Int32Array(1024);
    let planSerial = 0;
    let planDecel = 5.5, planPad = PLAN_PAD, planHold = 0;

    function planPose(track, sp, t0, k, e) {
        const key = k * 3 + e;
        const P = planPoses[key] || (planPoses[key] = {});
        if (planStamp[key] === planSerial) return P;
        planStamp[key] = planSerial;
        const t = t0 + (k + (e - 1) * PLAN_CLAMP / PLAN_DT) * PLAN_DT;
        poseSpider(track, sp, t, P);
        P.hitAt = sp.hitAt; P.speed = sp.speed;
        AD.spiderFeet(P, t, planFeet[key] || (planFeet[key] = []));
        return P;
    }
    function planPace(model, k) {
        if (k < 0) k = 0;
        if (k > 1023) return model.pace(k);
        if (paceStamp[k] !== planSerial) { paceStamp[k] = planSerial; paceAt[k] = model.pace(k); }
        return paceAt[k];
    }
    function segDist(px, py, x0, y0, x1, y1) {
        const sx = x1 - x0, sy = y1 - y0, l2 = sx * sx + sy * sy;
        const u = l2 > 1e-9 ? clamp(((px - x0) * sx + (py - y0) * sy) / l2, 0, 1) : 0;
        return Math.hypot(px - x0 - sx * u, py - y0 - sy * u);
    }
    function spiderTouch(track, sp, t0, k, e, x0, y0, x1, y1, legReach, bodyReach) {
        const Q = planPose(track, sp, t0, k, e), feet = planFeet[k * 3 + e];
        for (let i = 0; i < feet.length; i++) {
            const f = feet[i];
            if (f.z < LEG.clear && Math.abs(f.x - x1) < 40 && Math.abs(f.y - y1) < 40 && segDist(f.x, f.y, x0, y0, x1, y1) < legReach) return true;
        }
        const c = Math.cos(Q.psi), si = Math.sin(Q.psi), hs = Math.max(0, SPIDER.bodyLength / 2 - SPIDER.bodyRadius);
        for (let i = -2; i <= 2; i++) {
            const bx = Q.x + c * hs * i / 2, by = Q.y + si * hs * i / 2;
            if (Math.abs(bx - x1) < 40 && Math.abs(by - y1) < 40 && segDist(bx, by, x0, y0, x1, y1) < bodyReach) return true;
        }
        return false;
    }
    function spiderGuess(car) {
        const speed = Math.max(12, car.v.vx);
        return { pace: function () { return speed; }, accel: function (v, coasting) { return coasting ? -0.5 : 3; }, brake: 9, boost: false, nitro: 0, lateral: 11 };
    }
    const drive = { hit: Infinity, done: false, stopped: false, ok: false, lane: 0, meet: null, meetT: 0, meetSpeed: 0, meetDist: 0 };
    function spiderDrive(race, car, sample, model, sp, c, wait, decel, t0, forced) {
        const track = race.track, v = car.v, radius = v.car.radius, length = track.length;
        const n = track.curvature.length, spacing = length / n, s0 = sample.s;
        const lim = AD.spiderWallBand(sample, radius);
        let rel = ((sp.s - s0) % length + length) % length;
        if (rel > length / 2) rel -= length;
        const near = rel - sp.Lh - sp.o, far = rel + sp.Lh + sp.o;
        let s = s0, speed = Math.max(0, v.vx), closest = Infinity, meet = null, meetT = 0, meetSpeed = 0, steps = PLAN_STEPS, done = false, held = true;
        for (let k = 0; k <= PLAN_STEPS; k++) {
            planS[k] = s; planV[k] = speed;
            const t = t0 + k * PLAN_DT, P = planPose(track, sp, t0, k, 1);
            const ds = ((sp.s + P.pu - s) % length + length) % length, dist = ds > length / 2 ? ds - length : ds;
            if (Math.abs(dist) < closest) { closest = Math.abs(dist); meet = P; meetT = t; meetSpeed = speed; }
            if (s - s0 > far + SPIDER_EXIT) { steps = k; done = true; break; }
            const kk = Math.round((s - s0) / spacing), kap = track.curvature[(sample.index + kk) % n] || 0;
            if (model.boost) { if (model.nitro <= 0.02 || kap * (12 + speed * 0.5) >= 0.02) model.boost = false; }
            else if (model.nitro > 0.55 && speed > 46 && kap * (12 + speed * 0.5) < 0.02) model.boost = true;
            if (model.boost) model.nitro = Math.max(0, model.nitro - 0.32 * PLAN_DT);
            const target = Math.min(planPace(model, kk), crestCap(track, s, decel, far + SPIDER_EXIT - (s - s0)), wait === null
                ? Math.sqrt(c * c + 2 * planDecel * Math.max(0, dist - 40))
                : Math.sqrt(2 * 0.65 * decel * Math.max(0, wait - (s - s0))));
            const excess = speed - target, tight = wait !== null || c < SPIDER_PASS, throttle = speed < target ? 1 : 0;
            const brake = excess > 5 ? Math.min(1, excess / 14) : (tight && excess > 0.5 ? Math.min(1, excess / 6) : 0);
            const next = Math.max(0, speed + ((throttle ? model.accel(speed, false) : model.accel(speed, true)) -
                brake * model.brake * clamp(speed / 1.2, 0, 1)) * PLAN_DT);
            s += (speed + next) * 0.5 * PLAN_DT; speed = next; if (s - s0 > near && s - s0 < far && speed * speed * Math.abs(kap) > planHold) held = false;
        }
        const lane = forced !== undefined && forced !== null ? forced : spiderLane(meet || planPose(track, sp, t0, 0, 1), radius, lim);
        const legReach = LEG.radius + radius * LEG.half + planPad, bodyReach = SPIDER.bodyRadius + radius * 0.6 + planPad;
        let off = clamp(sample.offset, -lim, lim), vLat = 0, x0 = 0, y0 = 0, hit = Infinity;
        for (let k = 0; k <= steps && hit === Infinity; k++) {
            const p = AD.pointAt(track, planS[k]), x = p.x + p.nx * off, y = p.y + p.ny * off;
            if (k > 0 && planS[k] - s0 > near - 60 && planS[k] - s0 < far + 60) {
                for (let e = 0; e < 3; e++) if (spiderTouch(track, sp, t0, k, e, x0, y0, x, y, legReach, bodyReach)) { hit = k * PLAN_DT; break; }
            }
            x0 = x; y0 = y;
            const gap = lane - off, at = planV[k];
            const kk = Math.round((planS[k] - s0) / spacing), kap = Math.abs(track.curvature[(sample.index + kk) % n] || 0);
            const bend = model.lateral ? Math.sqrt(clamp(1 - Math.pow(at * at * kap / model.lateral, 2), 0.2, 1)) : 1;
            const want = Math.sign(gap) * Math.min(Math.abs(gap) / PLAN_DT,
                clamp(1.25 - 0.011 * at, 0.7, 1) * bend * Math.sqrt(1.5 * Math.abs(gap)) * Math.min(1, at / 6));
            vLat += (want - vLat) * Math.min(1, PLAN_DT / PLAN_LAG);
            off = clamp(off + vLat * PLAN_DT, -lim, lim);
        }
        drive.hit = hit; drive.done = done; drive.stopped = planV[steps] < 0.5; drive.lane = lane;
        drive.meet = meet; drive.meetT = meetT; drive.meetSpeed = meetSpeed; drive.meetDist = closest;
        drive.ok = meet !== null && closest < SPIDER_MEET && meet.dl === 0 && Math.abs(lane - meet.lateral) >= SPIDER_CLEAR && held;
        return drive;
    }
    function spiderPlanOut(out, plan, sp, sample, decel, track, t0) {
        const length = track.length, ds = ((sp.s + poseSpider(track, sp, t0, scratchProbe).pu - sample.s) % length + length) % length;
        const dist = ds > length / 2 ? ds - length : ds;
        out.lane = plan.lane; out.there = plan.there; out.turn = plan.turn; out.wait = plan.wait;
        out.cap = Math.min(crestCap(track, sample.s, decel, dist + sp.Lh + sp.o + SPIDER_EXIT), plan.wait ? Math.sqrt(2 * 0.65 * decel * Math.max(0, plan.haltS - sample.s))
            : Math.sqrt(plan.c * plan.c + 2 * plan.decel * Math.max(0, dist - 40)));
        return out;
    }
    AD.spiderApproach = function (race, car, sample, lane, braking, model) {
        const out = { lane: null, cap: Infinity, there: null, turn: null, wait: false };
        if (!race.features || !sample) return out;
        const ai = car.ai, v = car.v, track = race.track, length = track.length, t0 = race.time, decel = braking || 5.5;
        const kept = ai && ai.spiderPlan;
        if (v.airborne) return kept && kept.sp ? spiderPlanOut(out, kept, kept.sp, sample, decel, track, t0) : out;
        const there = spiderArrival(race, car, sample, 0, scratchPose);
        if (!there) {
            for (const sp of race.features.spiders) {
                const dsC = ((sp.s - sample.s) % length + length) % length;
                if (dsC > 0 && dsC < HILL_RANGE) { out.cap = crestCap(track, sample.s, decel, dsC + sp.Lh + sp.o + SPIDER_EXIT); break; }
            }
            return out;
        }
        if (there.ds < -20) return out;
        const sp = there.sp, lim = AD.spiderWallBand(sample, v.car.radius);
        out.there = there;
        const m = model || spiderGuess(car), lat = m.lateral, n = track.curvature.length, spacing = length / n;
        const slack = lim - (LEG_REACH + v.car.radius * LEG.half - sp.o);
        planPad = Math.min(PLAN_PAD, Math.max(0, slack / 2)); planHold = clamp(0.5 + 0.2 * slack, 0.5, 1.2) * lat;
        let kMax = 0; for (let k = 0; k * spacing < there.ds; k++) kMax = Math.max(kMax, Math.abs(track.curvature[(sample.index + k) % n] || 0));
        planDecel = decel * clamp(1.4 - v.vx * v.vx * kMax / lat, 0.25, 1);
        if (typeof AD.aiOverrates === 'function' && AD.aiOverrates(race, car, 'spider', ai && ai.weak ? 0.3 : 0.12)) {
            const p = poseSpider(track, sp, there.t - 14 / there.speed, scratchLater);
            out.lane = spiderLane(p, v.car.radius, lim);
            out.cap = Math.min(crestCap(track, sample.s, decel, there.ds + sp.Lh + sp.o + SPIDER_EXIT), Math.sqrt(SPIDER_PASS * SPIDER_PASS + 2 * decel * Math.max(0, there.ds - 40)));
            return out;
        }
        if (kept && kept.sp === sp && t0 >= kept.at && t0 - kept.at < PLAN_EVERY) return spiderPlanOut(out, kept, sp, sample, decel, track, t0);
        planSerial++;
        let rel = ((sp.s - sample.s) % length + length) % length;
        if (rel > length / 2) rel -= length;
        const sweep = FOOT_AHEAD + v.car.radius * LEG.half + 1;
        let wait = null;
        if (rel - sp.Lh - sp.o - sweep - 2 >= 0) wait = Math.max(0, rel - sp.Lh - sp.o - SPIDER_HALT);
        else if (rel - sp.Lh + sweep + 6 <= 0 && rel + sp.Lh - sweep - 6 > 0) wait = rel + sp.Lh - sweep - 6;
        const plan = { at: t0, sp: sp, c: SPIDER_PASS, wait: false, haltS: 0, lane: 0, there: null, turn: null, decel: planDecel };
        let lastHit = -1, lastC = SPIDER_PASS, lastLane = 0, lastMeet = null, lastT = 0, lastSpeed = 0;
        for (let i = 0; i < SPIDER_CAPS.length; i++) {
            const c = SPIDER_CAPS[i];
            spiderDrive(race, car, sample, m, sp, c, null, decel, t0);
            if (drive.done && drive.hit === Infinity && drive.ok) {
                plan.c = c; plan.lane = drive.lane;
                plan.there = spiderPoseCopy(drive.meet, sp, drive.meetT, drive.meetSpeed, drive.meetDist);
                plan.turn = c < SPIDER_PASS ? plan.there : null;
                break;
            }
            if (drive.hit > lastHit) { lastHit = drive.hit; lastC = c; lastLane = drive.lane; lastMeet = drive.meet; lastT = drive.meetT; lastSpeed = drive.meetSpeed; }
        }
        if (plan.there === null && wait !== null) {
            spiderDrive(race, car, sample, m, sp, 0, wait, decel, t0, lastLane);
            if (drive.hit === Infinity && drive.stopped) {
                plan.wait = true; plan.haltS = sample.s + wait; plan.lane = lastLane;
                plan.there = spiderPoseCopy(lastMeet, sp, lastT, lastSpeed, 0);
                plan.turn = plan.there;
            }
        }
        if (plan.there === null) {
            const now = planPose(track, sp, t0, 0, 1), reach = LEG.radius + v.car.radius * LEG.half + 1.5;
            const bodyReach = SPIDER.bodyRadius + v.car.radius * 0.6 + 1.5;
            let inside = false;
            for (let e = 0; e < 3 && !inside; e++) inside = spiderTouch(track, sp, t0, 0, e, v.x, v.y, v.x, v.y, reach, bodyReach);
            if (inside) {
                const ds = ((sp.s + now.pu - sample.s) % length + length) % length;
                plan.lane = spiderLane(now, v.car.radius, lim);
                plan.there = spiderPoseCopy(now, sp, t0, Math.max(0, v.vx), ds > length / 2 ? ds - length : ds);
            } else {
                plan.c = lastC; plan.lane = lastLane;
                plan.there = spiderPoseCopy(lastMeet, sp, lastT, lastSpeed, 0);
                plan.turn = plan.there;
            }
        }
        if (ai) ai.spiderPlan = plan;
        return spiderPlanOut(out, plan, sp, sample, decel, track, t0);
    };
})();
