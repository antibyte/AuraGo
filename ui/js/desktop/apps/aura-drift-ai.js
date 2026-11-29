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
    const CORNER_G = 1.35;         /* matches AD.ARCADE_GRIP */
    const BRAKE_A = 5.5;           /* conservative deceleration, below BRAKE_FORCE/M: brake early, stay clean */
    const BRAKE_POINTS = [0, 16, 32, 52, 76, 104, 138, 178, 220];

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

    /* Marshal: puts a pinned or wrecked car back on the racing line. */
    AD.respawnCar = function (race, car) {
        const v = car.v;
        const current = AD.sampleTrack(race.track, v.x, v.y);
        const point = AD.pointAt(race.track, current.s + 10);
        v.x = point.x; v.y = point.y;
        v.psi = Math.atan2(point.ty, point.tx);
        v.vx = 10; v.vy = 0; v.r = 0;
        v.z = 0; v.roadZ = point.z || 0; v.vz = 0; v.airborne = false; v.roll = 0; v.pitch = Math.atan(point.slope || 0);
        v.planing = 0; v.oilFilm = 0; v.oilSide = 0;
        v.disabled = 0; v.impact = 0.4;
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
        if (v.wallContacts > ai.wallSeen) {
            ai.wallSeen = v.wallContacts;
            if (v.impact > 0.08) {
                ai.wallJolt = Math.max(ai.wallJolt || 0, 0.14 + clamp(v.impact, 0, 1) * 0.24);
            }
        } else if (v.wallContacts < ai.wallSeen) {
            ai.wallSeen = v.wallContacts;
        }
        if (ai.wallJolt > 0) ai.wallJolt = Math.max(0, ai.wallJolt - AD.STEP);

        const sample = AD.sampleTrack(track, v.x, v.y);
        const speed = Math.max(0, v.vx);
        const skill = clamp(ai.skill || 1, 0.6, 1.05);
        const imperfection = clamp(1.05 - skill, 0.04, 0.25);
        const t = race.time || 0;
        const lineWave = Math.sin(t * 0.63 + ai.phaseA) * 0.6 + Math.sin(t * 0.39 + ai.phaseB) * 0.4;
        const paceWave = Math.sin(t * 0.51 + ai.phaseC);

        /* Pure pursuit aims at a fixed window, not one that grows to 85 m at
           top speed: a long aim point cuts tight corners and scrapes the wall.
           The smaller window also keeps `curvature` a local reading for lane,
           handbrake and nitro decisions. Corner speeds use the track radius
           below, so they no longer depend on this look-ahead at all. */
        const ahead = AD.pointAt(track, sample.s + 12 + speed * 0.5);
        const curvature = Math.abs(ahead.tx * sample.ty - ahead.ty * sample.tx);
        /* Obstacles and crates nudge the line (metres, positive = left of travel). */
        const featBias = AD.featureLaneBias(race, car, sample);
        let lane = ai.lane * (1 - clamp(curvature * 3.4, 0, 0.70));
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
        lane = clamp(lane, -track.width * 0.38, track.width * 0.38);
        const tx = ahead.x + ahead.nx * lane, ty = ahead.y + ahead.ny * lane;
        const wanted = Math.atan2(ty - v.y, tx - v.x);
        const error = AD.wrapAngle(wanted - v.psi);
        const input = car.input;
        let desiredSteer = clamp(error * 2.25 - v.r * 0.18, -1, 1);

        /* Grip and corridor position cap the achievable corner speed, not the
           straight: the solver scales lateral tyre force with grip only, so a
           player at full throttle reaches the same terminal speed on mud as on
           asphalt. The old single target multiplied that ceiling by both grip
           and a speed-scaled look-ahead angle, which kept every rival near
           58 m/s while the player reached about 71. */
        const surface = AD.drivingSurface(track, sample, v, race.conditions && race.conditions.state);
        const grip = clamp(surface.grip, 0.12, 1.3);
        const corridor = Math.abs(sample.offset) / Math.max(1, sample.halfWidth);
        const corridorFactor = 1 - 0.38 * clamp((corridor - 0.58) / 0.42, 0, 1);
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
        const lateral = 9.81 * grip * AD.frontWaterGrip(v.planing) * CORNER_G * handling * pace;
        const braking = BRAKE_A * AD.wetBrakeGrip(surface.water, v.planing);
        /* Nitro is a shared resource: rivals spend it exactly like the player,
           and their straight-line ceiling accounts for the extra thrust. */
        const boost = (v.nitro > 0.55 && curvature < 0.02 && speed > 46 && ai.wallJolt <= 0) ? 1 : 0;
        const driveK = (v.hasBomb && race.rules && race.rules.driveK) || 1;
        const thrustMul = Math.max(boost ? 2.1 : 1, v.overdrive > 0 ? 2.4 : 1, v.burst > 0 ? (v.burstPower || 1) : 1);
        const slopeAlong = sample.slope ? sample.slope * (Math.cos(v.psi) * sample.tx + Math.sin(v.psi) * sample.ty) : 0;
        const slopeForceK = clamp(Math.min(0, slopeAlong), -0.35, 0) * 0.42;
        const straight = AD.aiTerminalSpeed(v, surface, driveK * thrustMul, slopeForceK) * catchup;
        /* Braking envelope: at each fixed distance ahead, the speed the local
           radius allows plus what the brakes can shed on the way there. Fixed
           metres, not a speed-scaled tangent sweep, keep the braking point
           honest on fast straights; the envelope only ever slows a car down. */
        const kappas = track.curvature;
        const n = kappas.length;
        const spacing = track.length / n;
        let target = straight;
        for (let i = 0; i < BRAKE_POINTS.length; i++) {
            const d = BRAKE_POINTS[i];
            const index = (sample.index + Math.round(d / spacing)) % n;
            const kappa = Math.max(kappas[index] || 0,
                kappas[(index + 1) % n] || 0,
                kappas[(index - 1 + n) % n] || 0);
            const corner = Math.sqrt(lateral / Math.max(kappa, 0.0003)) * corridorFactor * catchup;
            const allowed = Math.sqrt(corner * corner + 2 * braking * d);
            if (allowed < target) target = allowed;
        }
        target = clamp(target, 10, 95);
        ai.targetSpeed = target;
        ai.straightSpeed = straight;
        input.throttle = speed < target ? 1 : 0;
        input.brake = speed > target + 5 ? clamp((speed - target) / 14, 0, 1) : 0;
        /* Rivals throw the car into the corner: the handbrake makes them
           slide, which reads on screen and feeds the style score. It is only
           safe where there is grip left - on mud or ice it would be a
           wall-scraping convoy. */
        input.handbrake = (curvature > 0.22 && speed > 24 && surface.grip > 0.6 && Math.abs(v.vy) < speed * HB_SLIP && ai.wallJolt <= 0) ? 1 : 0;
        /* Same nitro resource as the player: burn it on clean straights only. */
        input.boost = boost;
        input.fire = 0;

        if (corridor > 0.62) {
            desiredSteer = clamp(desiredSteer - Math.sign(sample.offset) * clamp((corridor - 0.62) * 1.4, 0, 0.74), -1, 1);
        }
        const steerRate = (ai.wallJolt > 0 ? 10 : 14) + skill * 5;
        ai.steerCmd = AD.smooth(ai.steerCmd || 0, desiredSteer, steerRate, AD.STEP);
        input.steer = clamp(ai.steerCmd, -1, 1);

        if (ai.wallJolt > 0) {
            const ease = clamp(1 - ai.wallJolt * 2.0, 0.35, 1);
            input.throttle = Math.min(input.throttle, ease);
        }

        /* Two-stage recovery: hold the brake so the new reverse gear backs the
           car out straight, then let a marshal put it back on the racing line
           if it stays pinned. This keeps weapon spins from parking an opponent
           against a wall forever. */
        ai.recover = Math.max(0, ai.recover - AD.STEP);
        const pinned = speed < 4 && corridor > 0.65 && !v.airborne;
        ai.stuckTime = pinned ? ai.stuckTime + AD.STEP : 0;
        /* The recovery below resets stuckTime every 0.5 s, so the marshal needs
           its own continuous count (the original 4 s rule could never fire). */
        ai.pinnedTime = pinned ? (ai.pinnedTime || 0) + AD.STEP : 0;
        if (ai.pinnedTime > 4) AD.respawnCar(race, car);
        else if (ai.stuckTime > 0.5 && ai.recover <= 0) {
            ai.recover = 1.1;
            ai.stuckTime = 0;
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
