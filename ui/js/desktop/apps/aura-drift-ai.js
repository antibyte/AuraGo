/* Aura Drift - opponent driving: racing line, corner speed, recovery and hooks. */
(function () {
    'use strict';
    const AD = window.AuraDriftCore;
    const clamp = AD.clamp;
    /* The handbrake starts a slide but is released once the car is sideways
       beyond this slip ratio (vy/speed), so a slide never turns into a spin. */
    const HB_SLIP = 0.16;

    /* Pace model. The solver's own force balance gives every driver the same
       full-throttle ceiling as a player in the same car; corners are limited
       by the radius in rad/m and the brakes. All distances are metres. */
    const CORNER_G = 1.32;         /* matches AD.ARCADE_GRIP */
    const BRAKE_A = 7.0;           /* conservative deceleration, below BRAKE_FORCE/M: brake early, stay clean */
    const BRAKE_POINTS = [0, 16, 32, 52, 76, 104, 138, 178, 220];

    /* Corners are the unit of a misjudgement: a run of samples that turn tighter than a 500 m radius, merged
       across gaps of up to 30 m and kept only if it tightens to a 330 m radius somewhere. The scan starts on a
       straight, so a corner that runs across the start line stays one corner. `turnIn` is the first sample of a
       corner that is at least half as tight as its tightest point. Cached on the track. */
    const CORNER_KAPPA = 0.002, CORNER_PEAK = 0.003, CORNER_GAP = 30;
    function cornerZones(track) {
        if (track.cornerZones) return track.cornerZones;
        const kappas = track.curvature, n = kappas.length, gapMax = Math.max(1, Math.round(CORNER_GAP / (track.length / n)));
        const ids = new Int16Array(n).fill(-1);
        let start = 0;
        while (start < n && kappas[start] >= CORNER_KAPPA) start++;
        if (start === n) start = 0;                               /* a track that never straightens is one corner */
        let count = 0, run = -1, gap = 0;
        for (let k = 0; k < n; k++) {
            const i = (start + k) % n;
            if (kappas[i] >= CORNER_KAPPA) {
                if (run < 0) { run = i; count++; }
                gap = 0;
                ids[i] = count - 1;
            } else if (run >= 0 && ++gap <= gapMax) ids[i] = count - 1;
            else run = -1;
        }
        const peak = new Float64Array(count);
        for (let i = 0; i < n; i++) if (ids[i] >= 0 && kappas[i] > peak[ids[i]]) peak[ids[i]] = kappas[i];
        const kept = new Uint8Array(count);
        for (let z = 0; z < count; z++) kept[z] = peak[z] >= CORNER_PEAK ? 1 : 0;
        const turnIn = new Int32Array(count).fill(-1);
        for (let k = 0; k < n; k++) {
            const i = (start + k) % n, z = ids[i];
            if (z >= 0 && turnIn[z] < 0 && kappas[i] >= 0.5 * peak[z]) turnIn[z] = i;
        }
        for (let i = 0; i < n; i++) if (ids[i] >= 0 && !kept[ids[i]]) ids[i] = -1;
        return (track.cornerZones = { ids: ids, count: count, kept: kept, turnIn: turnIn });
    }
    /* The corner a track sample belongs to, or -1 on a straight. */
    AD.cornerAt = function (track, index) {
        return cornerZones(track).ids[index];
    };

    /* The racing line, computed once per track: for every sample a lateral offset (metres, the sign of
       sampleTrack's offset) that takes a corner wide-in, apex, wide-out. Every point is pulled towards the middle
       of the chord between points a few samples either side of it (this straightens the path, which is what a
       minimum-curvature line does) and then held inside the road less the width of a car and a reserve. The
       curvature of the finished line replaces the centre line's in the corner speeds. Deterministic: no random
       input, the same track gives the same line. */
    const LINE_RESERVE = 4.6, LINE_CAR = 1.3;
    AD.racingLine = function (track) {
        if (track.racingLine) return track.racingLine;
        const n = track.samples.length, smp = track.samples, spacing = track.length / n;
        const limit = new Float64Array(n), off = new Float64Array(n), lo = new Float64Array(n), hi = new Float64Array(n);
        for (let i = 0; i < n; i++) { limit[i] = Math.max(0, smp[i].halfWidth - LINE_CAR - LINE_RESERVE); lo[i] = -limit[i]; hi[i] = limit[i]; }
        /* A gravel, sand or ice strip along one side of the road is a trap, not a line: where one half of the road
           grips clearly worse than the other, the line keeps to the good half, a car's width off the middle. The
           ban starts and ends a little early so the line has room to move over. */
        const bad = new Int8Array(n), pad = Math.max(1, Math.round(35 / spacing));
        for (let i = 0; i < n; i++) {
            const sl = AD.surfaceAt(track, smp[i].s, 3, smp[i]), sr = AD.surfaceAt(track, smp[i].s, -3, smp[i]);
            if (sl.type === sr.type || Math.abs(sl.grip - sr.grip) < 0.02) continue;
            const side = sl.grip < sr.grip ? 1 : -1;
            for (let k = -pad; k <= pad; k++) bad[(i + k + n) % n] = side;
        }
        for (let i = 0; i < n; i++) {
            if (bad[i] === 1) hi[i] = Math.min(hi[i], -1.2);
            else if (bad[i] === -1) lo[i] = Math.max(lo[i], 1.2);
            if (lo[i] > hi[i]) lo[i] = hi[i] = (lo[i] + hi[i]) * 0.5;
        }
        const px = new Float64Array(n), py = new Float64Array(n);
        const hop = Math.max(1, Math.round(10 / spacing));
        for (let it = 0; it < 220; it++) {
            for (let i = 0; i < n; i++) { px[i] = smp[i].x + smp[i].nx * off[i]; py[i] = smp[i].y + smp[i].ny * off[i]; }
            for (let i = 0; i < n; i++) {
                const a = (i - hop + n) % n, b = (i + hop) % n, c = smp[i];
                const mx = (px[a] + px[b]) * 0.5, my = (py[a] + py[b]) * 0.5;
                const target = (mx - c.x) * c.nx + (my - c.y) * c.ny;
                off[i] = clamp(off[i] + (target - off[i]) * 0.5, lo[i], hi[i]);
            }
        }
        /* One smoothing pass over the finished offsets keeps the wall-held stretches from kinking. */
        const smooth = new Float64Array(n);
        for (let p = 0; p < 6; p++) {
            for (let i = 0; i < n; i++) smooth[i] = clamp((off[(i - 1 + n) % n] + 2 * off[i] + off[(i + 1) % n]) * 0.25, lo[i], hi[i]);
            off.set(smooth);
        }
        for (let i = 0; i < n; i++) { px[i] = smp[i].x + smp[i].nx * off[i]; py[i] = smp[i].y + smp[i].ny * off[i]; }
        const kappa = new Float64Array(n), k2 = Math.max(1, Math.round(6 / spacing));
        for (let i = 0; i < n; i++) {
            const a = (i - k2 + n) % n, b = (i + k2) % n;
            const ax = px[i] - px[a], ay = py[i] - py[a], bx = px[b] - px[i], by = py[b] - py[i];
            const la = Math.hypot(ax, ay) || 1, lb = Math.hypot(bx, by) || 1;
            const turn = Math.abs(Math.atan2(ax * by - ay * bx, ax * bx + ay * by));
            kappa[i] = turn / ((la + lb) * 0.5);
        }
        /* The fastest a car can cross each crest and stay on the road: above this the vertical curve throws it
           into the air. */
        const crest = new Float64Array(n);
        for (let i = 0; i < n; i++) crest[i] = smp[i].curveZ < -0.0004 ? Math.sqrt(9.81 * 0.85 / -smp[i].curveZ) : 999;
        return (track.racingLine = { offset: off, kappa: kappa, limit: limit, lo: lo, hi: hi, crest: crest });
    };

    /* A pad whose kick would reach a tight bend (radius under about 80 m inside 130 m after it) is no gift. */
    AD.aiPadIsTrap = function (track, pad) {
        if (pad.aiTrap !== undefined) return pad.aiTrap;
        const n = track.curvature.length, spacing = track.length / n;
        const from = Math.floor(pad.s / spacing), to = from + Math.round(130 / spacing);
        let sharp = 0;
        for (let i = from; i <= to; i++) sharp = Math.max(sharp, track.curvature[i % n]);
        return (pad.aiTrap = !!pad.superTurbo || sharp > 0.0125);
    };

    /* Full-throttle equilibrium speed of the car on this surface: solve
       9500*power*driveMul*(1-0.55*v/75) = 0.85*dragK*v^2 + roll*M*mass*g.
       Damage, toast, Hot Potato driveK and nitro thrust are included, so the
       AI never sets itself a slower ceiling than the identical player car. */
    AD.aiTerminalSpeed = function (v, surface, driveMul, slopeForceK) {
        const c = v.car;
        const power = c.power * (1 - 0.32 * clamp(v.damage / 100, 0, 1)) *
            (v.toast > 0 ? 0.6 : 1) * (driveMul || 1);
        const a = 0.85 * c.dragK;
        const b = 9500 * power * 0.55 / 75;
        const c0 = (surface.roll + (slopeForceK || 0)) * 1250 * c.mass * 9.81 - 9500 * power;
        return clamp((-b + Math.sqrt(Math.max(0, b * b - 4 * a * c0))) / (2 * a), 10, 95);
    };

    /* The car's longitudinal acceleration at `speed` on this surface, full throttle or coasting: the same
       force balance as AD.aiTerminalSpeed, so a planner can step a speed forward instead of only reading its
       ceiling. */
    AD.aiAccel = function (v, surface, driveMul, slopeForceK, speed, coasting) {
        const c = v.car, mm = 1250 * c.mass;
        const power = c.power * (1 - 0.32 * clamp(v.damage / 100, 0, 1)) * (v.toast > 0 ? 0.6 : 1) * (driveMul || 1);
        const drive = coasting ? 0 : 9500 * power * (1 - 0.55 * clamp(speed / 75, 0, 1));
        return (drive - 0.85 * c.dragK * speed * speed - (surface.roll + (slopeForceK || 0)) * mm * 9.81) / mm;
    };
    /* The speed this driver would carry at track sample `index` with nothing in the way: the straight-line
       ceiling and the braking envelope for the corners ahead of it. `tune` is the driver's own cornering
       limit and catch-up factor, so the same question can be asked for a point further down the road. */
    AD.aiPace = function (race, car, index, braking, tune) {
        const track = race.track, rline = AD.racingLine(track), kappas = rline.kappa, n = kappas.length, spacing = track.length / n;
        let target = tune.straight;
        for (let i = 0; i < BRAKE_POINTS.length; i++) {
            const d = BRAKE_POINTS[i], at = (index + Math.round(d / spacing)) % n;
            const kappa = Math.max(kappas[at] || 0, kappas[(at + 1) % n] || 0, kappas[(at - 1 + n) % n] || 0);
            const hubris = AD.aiHubris(race, car, at);
            const corner = Math.sqrt(tune.lateral / Math.max(kappa, 0.0003)) * (hubris > 1 ? 1 : tune.corridor) * tune.catchup * hubris;
            const allowed = Math.sqrt(corner * corner + 2 * braking * d * hubris * hubris);
            if (allowed < target) target = allowed;
            const top = Math.sqrt(rline.crest[at] * rline.crest[at] + 2 * braking * d);
            if (top < target) target = top;
        }
        return clamp(target, 10, 95);
    };
    /* How far a driver overrates the corner at track sample `index` on this lap: 1 = judged right, above 1 = too
       fast into it, too late on the brakes and too late on the wheel. Only a driver with a personality misjudges;
       the car without one is the reference. At most one corner per lap goes wrong: one draw picks the lap's
       corner and how far the driver overrates it. Weak drivers (a bad day, see AD.assignDriverForms) misjudge
       on half of their laps, everybody else on one in five. A corner that has cost this driver a wall touch is
       judged right from then on, for that lap. */
    const HUBRIS_LAP = 0.2, HUBRIS_SLOPE = 0.4, HUBRIS_WEAK_LAP = 0.5, HUBRIS_MIN = 1.4, HUBRIS_MAX = 1.7;
    /* A misjudged corner is also turned into late: the wheel stays almost still for (level - 1) * LATE_METRES
       past the turn-in point, and the driver lifts for HUBRIS_JOLT seconds once the wall has spoken. */
    const LATE_METRES = 120, LATE_HOLD = 0.3, HUBRIS_JOLT = 1.8;
    AD.aiHubris = function (race, car, index) {
        if (!car.driver || !car.ai) return 1;
        const zones = cornerZones(race.track);
        const zone = zones.ids[index];
        if (zone < 0) return 1;
        const lap = car.lap || 0;
        if (car.ai.hubrisPaid === lap * 4096 + zone) return 1;
        /* The draw of the lap is kept on the car, so a step does not hash nine times. */
        let drawn = car.ai.hubrisDrawn;
        if (!drawn || drawn.lap !== lap) {
            const rng = AD.rng(AD.hashString((race.seed || 0) + '/hubris/' + car.driver.id + '/' + lap));
            const levels = new Array(zones.count).fill(1);
            const chance = car.ai.weak ? HUBRIS_WEAK_LAP : HUBRIS_LAP + (1 - clamp(car.ai.skill || 1, 0, 1)) * HUBRIS_SLOPE;
            if (rng() < chance) {
                /* A corner that survives the peak filter, counted on from a random one. */
                const from = Math.floor(rng() * zones.count);
                for (let k = 0; k < zones.count; k++) {
                    const z = (from + k) % zones.count;
                    if (zones.kept[z]) { levels[z] = HUBRIS_MIN + (HUBRIS_MAX - HUBRIS_MIN) * rng(); break; }
                }
            }
            drawn = car.ai.hubrisDrawn = { lap: lap, levels: levels };
        }
        return drawn.levels[zone];
    };
    /* A seeded yes/no per driver, lap and subject: does this driver overestimate it on this lap? */
    AD.aiOverrates = function (race, car, subject, rate) {
        if (!car.driver || !car.ai) return false;
        return AD.rng(AD.hashString((race.seed || 0) + '/hubris/' + car.driver.id + '/' + (car.lap || 0) + '/' + subject))() < rate;
    };

    /* Marshal: puts a pinned or wrecked car back on the racing line. */
    AD.respawnCar = function (race, car) {
        const v = car.v;
        const current = AD.sampleTrack(race.track, v.x, v.y);
        let s = current.s + 10;
        /* Never drop a car into the spider: if its loop is in the way, put the car just outside the loop, on the
           side it is already on. */
        const sp = race.features && race.features.spiders && race.features.spiders[0];
        if (sp) {
            const length = race.track.length, clear = sp.Lh + sp.o + 14;
            let rel = ((s - sp.s) % length + length) % length;
            if (rel > length / 2) rel -= length;
            if (Math.abs(rel) < clear) s = sp.s + (rel < 0 ? -clear : clear);
        }
        const point = AD.pointAt(race.track, s);
        v.x = point.x; v.y = point.y;
        v.psi = Math.atan2(point.ty, point.tx);
        v.vx = 10; v.vy = 0; v.r = 0;
        v.z = 0; v.roadZ = point.z || 0; v.vz = 0; v.airborne = false; v.roll = 0; v.pitch = Math.atan(point.slope || 0);
        v.planing = 0; v.oilFilm = 0; v.oilSide = 0;
        v.disabled = 0; v.impact = 0.4; v.webbed = 0;
        if (race.features && race.features.spiders) {
            for (const s of race.features.spiders) if (s.webs) delete s.webs[car.index];
        }
        car.lastS = current.s;
        car.ai.stuckTime = 0;
        car.ai.pinnedTime = 0;
        car.ai.recover = 0;
        car.ai.wallJolt = 0;
        car.ai.steerCmd = 0;
        car.ai.wallSeen = v.wallContacts;
        car.ai.respawns++;
        if (car.tally) car.tally.respawns++;
        AD.emit(race, 'respawn', { x: v.x, y: v.y, car: car.index });
    };

    AD.aiInput = function (race, car) {
        const v = car.v, track = race.track, ai = car.ai;
        if (ai.phaseA === undefined) {
            const base = (race.seed || 0) + '/ai/' + car.index + '/' + (car.driver ? car.driver.id : 'p');
            ai.phaseA = (AD.hashString(base + '/a') % 6283) / 1000;
            ai.phaseB = (AD.hashString(base + '/b') % 6283) / 1000;
            ai.phaseC = (AD.hashString(base + '/c') % 6283) / 1000;
            ai.steerCmd = 0;
            ai.wallSeen = v.wallContacts;
            ai.wallJolt = 0;
        }
        const sample = AD.sampleTrack(track, v.x, v.y);
        const n = track.curvature.length, spacing = track.length / n;
        /* Above 1 while the car is in a corner this driver misjudges on this lap and has not paid for yet. */
        const over = AD.aiHubris(race, car, sample.index);
        if (v.wallContacts > ai.wallSeen) {
            ai.wallSeen = v.wallContacts;
            /* A wall touch in a misjudged corner ends the misjudgement: the driver has learned, and one corner
               costs one mistake. It also rattles him: he lifts for a moment. */
            if (over > 1) {
                ai.hubrisPaid = (car.lap || 0) * 4096 + AD.cornerAt(track, sample.index);
                ai.wallJolt = Math.max(ai.wallJolt || 0, HUBRIS_JOLT);
            }
            if (v.impact > 0.08) {
                ai.wallJolt = Math.max(ai.wallJolt || 0, 0.14 + clamp(v.impact, 0, 1) * 0.24);
            }
        } else if (v.wallContacts < ai.wallSeen) {
            ai.wallSeen = v.wallContacts;
        }
        if (ai.wallJolt > 0) ai.wallJolt = Math.max(0, ai.wallJolt - AD.STEP);

        const speed = Math.max(0, v.vx);
        const skill = clamp(ai.skill || 1, 0.6, 1.05);
        const imperfection = clamp(1.05 - skill, 0.04, 0.25);
        const t = race.time || 0;
        const lineWave = Math.sin(t * 0.63 + ai.phaseA) * 0.6 + Math.sin(t * 0.39 + ai.phaseB) * 0.4;
        const paceWave = Math.sin(t * 0.51 + ai.phaseC);

        const surface = AD.drivingSurface(track, sample, v, race.conditions && race.conditions.state);
        const grip = clamp(surface.grip, 0.12, 1.3);
        let braking = BRAKE_A * AD.wetBrakeGrip(surface.water, v.planing);
        /* Pure pursuit aims at a fixed window, not one that grows to 85 m at
           top speed: a long aim point cuts tight corners and scrapes the wall.
           The smaller window also keeps `curvature` a local reading for lane,
           handbrake and nitro decisions. Corner speeds use the track radius
           below, so they no longer depend on this look-ahead at all. */
        const ahead = AD.pointAt(track, sample.s + 12 + speed * 0.5);
        /* The racing line: its offset under the car and at the aim point, and how far the car is from it. */
        const rl = AD.racingLine(track), lineHere = rl.offset[sample.index];
        const aheadIndex = Math.floor((((sample.s + 12 + speed * 0.5) % track.length) + track.length) % track.length / spacing) % n;
        const lineAhead = rl.offset[aheadIndex];
        const curvature = Math.abs(ahead.tx * sample.ty - ahead.ty * sample.tx);

        /* Grip and corridor position cap the achievable corner speed, not the
           straight: the solver scales lateral tyre force with grip only, so a
           player at full throttle reaches the same terminal speed on mud as on
           asphalt. The old single target multiplied that ceiling by both grip
           and a speed-scaled look-ahead angle, which kept every rival near
           58 m/s while the player reached about 71. */
        const corridor = Math.abs(sample.offset) / Math.max(1, sample.halfWidth);
        const lineDev = Math.abs(sample.offset - lineHere) / Math.max(1, sample.halfWidth);
        const corridorFactor = 1 - 0.38 * clamp((lineDev - 0.3) / 0.5, 0, 1);
        let leader = car.progress;
        for (const other of race.cars) leader = Math.max(leader, other.progress);
        const gap = Math.max(0, leader - car.progress);
        /* Bounded, disclosed catch-up: at most +6% target speed, never extra grip. */
        const catchup = 1 + clamp((gap - 150) / 900, 0, 1) * 0.06;
        ai.catchup = catchup > 1.001;
        ai.catchupFactor = catchup;

        /* Drivers know their car: tyre grip and steering bite set how hard it
           can be thrown at a corner; skill separates the personalities. */
        const cd = v.car;
        const handling = Math.sqrt(Math.pow(clamp(cd.grip, 0.6, 1.4), 0.7) * Math.pow(clamp(cd.steerK, 0.6, 1.4), 0.3));
        const paceNoise = 1 + paceWave * (0.02 + imperfection * 0.15);
        const pace = clamp(ai.aggression * skill * paceNoise, 0.68, 1.22);
        const lateral = 9.81 * grip * AD.frontWaterGrip(v.planing) * CORNER_G * (AD.GRIP_BOOST || 1) * handling * pace;
        /* Nitro is a shared resource: rivals spend it exactly like the player,
           and their straight-line ceiling accounts for the extra thrust. */
        const boost = (v.nitro > 0.55 && curvature < 0.02 && speed > 46 && ai.wallJolt <= 0) ? 1 : 0;
        const driveK = (v.hasBomb && race.rules && race.rules.driveK) || 1;
        const thrustMul = Math.max(boost ? 2.1 : 1, v.overdrive > 0 ? 2.4 : 1, v.burst > 0 ? (v.burstPower || 1) : 1);
        const slopeAlong = sample.slope ? sample.slope * (Math.cos(v.psi) * sample.tx + Math.sin(v.psi) * sample.ty) : 0;
        const slopeForceK = clamp(Math.min(0, slopeAlong), -0.35, 0) * 0.42;
        /* Downhill the brakes have the car's own weight to fight: plan for a longer stop. */
        braking *= clamp(1 + 3 * Math.min(0, slopeAlong), 0.6, 1);
        const straight = AD.aiTerminalSpeed(v, surface, driveK * thrustMul, slopeForceK) * catchup;
        const tune = { straight: straight, lateral: lateral, catchup: catchup, corridor: corridorFactor };
        /* The driver as the spider planner sees him: his pace at any point of the road ahead, his acceleration,
           what his brakes give and how much of the tyre he has left in a bend. The planner drives that forward to
           see when a slower arrival would be a clear one. */
        const model = {
            pace: function (k) { return AD.aiPace(race, car, (sample.index + k) % n, braking, tune); },
            accel: function (at, coasting) {
                const thrust = Math.max(model.boost ? 2.1 : 1, v.overdrive > 0 ? 2.4 : 1, v.burst > 0 ? (v.burstPower || 1) : 1);
                return AD.aiAccel(v, surface, driveK * thrust, slopeForceK, at, coasting);
            },
            brake: braking / BRAKE_A * 11.2, boost: boost > 0, nitro: v.nitro, lateral: lateral / (AD.GRIP_BOOST || 1)
        };
        /* Obstacles and crates nudge the line (metres, positive = left of travel); the spider sets it outright,
           because its legs stop a car dead. */
        const approach = AD.spiderApproach(race, car, sample, ai.lane, braking, model);
        const baseLane = ai.lane * 0.5 * (1 - clamp(curvature * 3.4, 0, 0.70));
        const featBias = AD.featureLaneBias(race, car, sample);
        let lane = baseLane;
        if (approach.lane !== null) lane = approach.lane;
        else {
            /* Subtle human line wander, scaled down while lining up a pad, crate or ramp. */
            lane += lineWave * track.width * 0.075 * (0.45 + imperfection * 3.0) * (featBias !== 0 ? 0.3 : 1);
            /* Overtaking line: a rival just ahead is worth moving around, but
               only if there is room on one side of the corridor. */
            for (const other of race.cars) {
                if (other === car || other.v.out) continue;
                const dx = other.v.x - v.x, dy = other.v.y - v.y;
                const dist = Math.hypot(dx, dy);
                if (dist > 16 || dist < 3) continue;
                const aheadDot = (dx * Math.cos(v.psi) + dy * Math.sin(v.psi)) / Math.max(0.001, dist);
                if (aheadDot < 0.7) continue;
                const side = Math.sign(-dx * Math.sin(v.psi) + dy * Math.cos(v.psi)) || 1;
                lane += side * track.width * 0.26 * (1 - dist / 16);
            }
            lane += featBias;
        }
        if (approach.lane === null) lane = clamp(lane, -track.width * 0.3, track.width * 0.3);
        /* Beside the spider: aim past the lane, away from the spider, while the car is still short of it, so that
           a bend cannot leave it inside the legs - but never past the wall, or the car is steered into it and
           bounces into the legs from the far side. And a lane change is a diagonal, not a swerve: 6 m/s² of grip
           for it, so the angle it may take falls with the speed and the car does not swing across the road. */
        let aim = lane;
        /* Off the spider's lane the aim is the racing line plus the driver's own offset, held inside the road band. */
        if (approach.lane === null) aim = clamp(lineAhead + lane, rl.lo[aheadIndex], rl.hi[aheadIndex]);
        if (approach.lane !== null) {
            const away = Math.sign(lane - approach.there.lateral) || 1, lead = clamp(lane - sample.offset, -1.5, 1.5);
            const wall = AD.spiderWallBand(sample, v.car.radius);
            const reach = (12 + speed * 0.5) * Math.sqrt(1.5 * Math.abs(lane - sample.offset)) / Math.max(6, speed);
            aim = clamp(clamp(lane + (lead * away > 0 ? lead : 0), -wall, wall), sample.offset - reach, sample.offset + reach);
        }
        /* A ramp at racing speed ends in a spin and a wall: a rival keeps clear of its width, on the side where he
           already is, from well before it. Slow cars (and the sturdy ones) may still take it. */
        if (approach.lane === null && race.features && speed > 16 && !(v.car.quirk === 'sturdy' || v.car.quirk === 'heavy')) {
            /* A speed pad just before a tight bend is a trap too: the kick arrives at the turn-in. */
            const fsx = race.features;
            const hazards = fsx.aiHazards || (fsx.aiHazards = fsx.ramps.concat(fsx.pads.filter(function (pad) { return AD.aiPadIsTrap(track, pad); })));
            for (const ramp of hazards) {
                const ds = ((ramp.s - sample.s) % track.length + track.length) % track.length;
                if (ds > 120 + speed || ds < -4) continue;
                const clear = ramp.width * 0.5 + 2.6;
                if (Math.abs(aim - ramp.offset) >= clear) continue;
                const side = -Math.sign(ramp.offset) || 1;
                aim = clamp(ramp.offset + side * clear, rl.lo[aheadIndex], rl.hi[aheadIndex]);
            }
        }
        const tx = ahead.x + ahead.nx * aim, ty = ahead.y + ahead.ny * aim;
        const wanted = Math.atan2(ty - v.y, tx - v.x);
        const error = AD.wrapAngle(wanted - v.psi);
        const input = car.input;
        /* The faster the car, the gentler the wheel: a full-gain pursuit snakes down a wet straight at 40 m/s. */
        const calmWheel = approach.lane === null;
        const steerGain = 2.25 * (calmWheel ? 1 - 0.55 * clamp((speed - 24) / 30, 0, 1) * (1.15 - grip * 0.4) : 1);
        let desiredSteer = clamp(error * steerGain - v.r * (0.18 + (calmWheel ? 0.008 * speed : 0)), -1, 1);

        /* Braking envelope: at each fixed distance ahead, the speed the local
           radius allows plus what the brakes can shed on the way there. Fixed
           metres, not a speed-scaled tangent sweep, keep the braking point
           honest on fast straights; the envelope only ever slows a car down.
           A driver who overestimates a corner brakes too late for it and carries it too fast. Every brake point is
           scaled by the judgement of the corner it looks at, so the mistake lasts through the whole approach, and
           the corridor cap is dropped with it: the car runs wide until it touches the wall. The straight-line
           ceiling is never lifted. */
        let target = AD.aiPace(race, car, sample.index, braking, tune);
        /* A spider that will be turning when the car gets there blocks every lane: stop short and wait. This cap
           may be 0, so it is applied after the clamp. */
        if (grip < 0.8) target = Math.min(target, 22 + 50 * grip);
        if (approach.cap < target) target = approach.cap;
        ai.targetSpeed = target;
        ai.straightSpeed = straight;
        input.throttle = speed < target ? 1 : 0;
        /* A spider that is in the way is a stop, not a pace: the driver who has to stop for it brakes as soon as he
           is over the cap, and all the way to a standstill. A pass is not - hard on the brakes in a bend at speed
           takes a third of the grip off the rear axle and the car swaps ends. */
        const excess = speed - target;
        /* The allowed overshoot scales with the pace: 5 m/s over a 60 m/s corner is nothing, but over a 16 m/s hairpin
           it is a third too fast and the car runs into the outside wall. */
        const overshoot = Math.min(5, 1.2 + target * 0.1);
        input.brake = excess > overshoot ? clamp(excess / 14, 0, 1) : (approach.turn && excess > 0.5 ? clamp(excess / 6, 0, 1) : 0);
        /* Wet and loose ground: full pedal locks the rear and swaps the ends, so the pedal is capped by the grip. */
        if (!approach.turn) input.brake = Math.min(input.brake, clamp((grip - 0.3) * 1.35 + 0.1, 0.4, 1)) * (grip < 0.95 ? 1 - 0.5 * Math.min(1, Math.abs(ai.steerCmd || 0) * 1.5) : 1);
        /* Rivals throw the car into the corner: the handbrake makes them
           slide, which reads on screen and feeds the style score. It is only
           safe where there is grip left - on mud or ice it would be a
           wall-scraping convoy - and a driver who misjudges a corner is too
           sure of the line to reach for it. */
        input.handbrake = (over <= 1 && curvature > 0.22 && speed > 24 && speed < 40 && excess < 2 && input.brake === 0 && surface.grip > 0.95 && Math.abs(v.vy) < speed * HB_SLIP && ai.wallJolt <= 0) ? 1 : 0;
        /* Same nitro resource as the player: burn it on clean straights, or to tear out of a spider web. */
        input.boost = boost || (v.webbed > 0 && v.nitro > 0.15 && ai.wallJolt <= 0 ? 1 : 0);
        input.fire = 0;

        /* Past the band the line allows, steer back in. */
        const overHi = sample.offset - rl.hi[sample.index] - 0.8, overLo = rl.lo[sample.index] - 0.8 - sample.offset;
        if ((overHi > 0 || overLo > 0) && approach.lane === null) {
            desiredSteer = clamp(desiredSteer - (overHi > 0 ? 1 : -1) * clamp(Math.max(overHi, overLo) * 0.35, 0, 0.74), -1, 1);
        }
        const steerRate = (ai.wallJolt > 0 ? 10 : 14) + skill * 5;
        ai.steerCmd = AD.smooth(ai.steerCmd || 0, desiredSteer, steerRate, AD.STEP);
        /* A driver who misjudges a corner turns in late: the wheel stays almost still for the first metres past
           the turn-in point, the further he overrates the corner the later. */
        let late = 1;
        if (over > 1) {
            const zones = cornerZones(track);
            const past = ((sample.index - zones.turnIn[zones.ids[sample.index]]) % n + n) % n * spacing;
            if (past < (over - 1) * LATE_METRES) late = LATE_HOLD;
        }
        /* On a slippery surface the wheel has less to bite on: a full lock at speed only makes a spinning top. */
        const authority = clamp(0.3 + grip * 0.85, 0.45, 1);
        input.steer = clamp(ai.steerCmd, -authority, authority) * late;
        /* Brakes and wheel: the weight transfer moves load off the rear axle, and a front that turns in harder
           than the rear can balance swaps the car round. Beside the spider the driver brakes and changes lanes
           at once, so there the wheel is turned by the share the rear still has. The tyres' extra bite (AD.GRIP_BOOST)
           keeps the rear planted, so the cut is softened by the same factor. */
        if (approach.lane !== null && input.brake > 0) {
            const shift = Math.min(0.22 * input.brake, 0.15);
            input.steer *= Math.pow((0.463 - shift) / (0.537 + shift), 0.6 / (AD.GRIP_BOOST || 1));
        }

        if (ai.wallJolt > 0) {
            const ease = clamp(1 - ai.wallJolt * 2.0, 0.35, 1);
            input.throttle = Math.min(input.throttle, ease);
        }

        /* Two-stage recovery: hold the brake so the new reverse gear backs the
           car out straight, then let a marshal put it back on the racing line
           if it stays pinned. This keeps weapon spins from parking an opponent
           against a wall forever. */
        ai.recover = Math.max(0, ai.recover - AD.STEP);
        /* Wall contact time: steps with a fresh contact keep the clock running, a short gap resets it. */
        if (v.wallContacts > (ai.lastWalls || 0)) { ai.wallClock = 0.12; ai.wallTime = (ai.wallTime || 0) + AD.STEP; }
        else { ai.wallClock = Math.max(0, (ai.wallClock || 0) - AD.STEP); if (ai.wallClock <= 0) ai.wallTime = 0; else ai.wallTime += AD.STEP; }
        ai.lastWalls = v.wallContacts;
        /* General un-stick: crawling beside a wall or grinding along one both count as pinned. */
        const pinned = !v.airborne && !approach.wait && !v.webbed
            && ((speed < 4 && corridor > 0.78) || (speed < 6 && ai.wallClock > 0) || (ai.wallTime > 0.7 && speed < 10));
        ai.stuckTime = pinned ? ai.stuckTime + AD.STEP : 0;
        /* The recovery below resets stuckTime every 0.5 s, so the marshal needs
           its own continuous count (the original 4 s rule could never fire). */
        ai.pinnedTime = pinned || (ai.recover > 0 && (ai.pinnedTime || 0) > 0) ? (ai.pinnedTime || 0) + AD.STEP : 0;
        if (ai.pinnedTime > 2.2) AD.respawnCar(race, car);
        else if (ai.stuckTime > 0.45 && ai.recover <= 0) {
            ai.recover = 1.1;
            ai.stuckTime = 0;
        }
        /* A spider leg stops a car dead beside the pillar: back out for a moment, then the spider lane leads
           around it. */
        if (ai.legStop > 0) {
            ai.legStop = Math.max(0, ai.legStop - AD.STEP);
            if (ai.recover <= 0) ai.recover = 0.7;
        }
        if (ai.recover > 0) {
            input.throttle = 0;
            input.brake = 1;
            input.handbrake = 0;
            input.fire = 0;
            input.boost = 0;
            input.steer = 0;
            ai.steerCmd = 0;
            return input;
        }
        if (race.weapons && car.weapon && car.cooldown <= 0 && AD.aiWantsFire(race, car)) input.fire = 1;
        /* Mode rules (hot potato chase and flee), then the air plan if in flight. */
        AD.modeAiOverride(race, car, input);
        if (v.airborne) AD.aiAirInput(race, car, input);
        return input;
    };
})();
