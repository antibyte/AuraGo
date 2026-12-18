import { clamp, wrap } from './maps.js';

const tau = Math.PI * 2;
const mix = (a, b, t) => a + (b - a) * t;
export function ease(x, lo, hi) {
    const t = clamp((x - lo) / (hi - lo), 0, 1);
    return t * t * (3 - 2 * t);
}

// One small presentation history per figure, including the observer's hands.
// Use the interpolated clock for remote bodies and the live clock for local
// input. Never advance on a repeated sample, e.g. while the window is paused.
export function movement() {
    let m;
    return (a, now, floor, reduced, aim, patient) => {
        const time = a.poseTime ?? now;
        let dt = m ? time - m.time : 0;
        const reset =
            !m ||
            m.id !== a.id ||
            m.life !== a.life ||
            dt < -1e-6 ||
            dt > 0.22 ||
            Math.hypot(m.x - a.x, m.y - a.y, m.z - a.z) > 1.95 ||
            a.climbing !== m.climbing;
        if (reset) {
            dt = 0;
            const seed = ((a.id ?? 7) * 0.618034 + (a.life ?? 0) * 0.2718) % 1;
            m = {
                id: a.id,
                life: a.life,
                seed,
                climbing: a.climbing,
                time,
                x: a.x,
                y: a.y,
                z: a.z,
                yaw: a.yaw,
                pitch: a.pitch,
                pelvis: a.yaw,
                vx: 0,
                vz: 0,
                speed: 0,
                turn: 0,
                attention: 0,
                gaze: 0,
                nod: 0,
                brake: 0,
                curve: 0,
                crouch: 0,
                prone: 0,
                air: 0,
                flight: 0,
                land: 0,
                impact: 0,
                sinceLand: 1,
                phase: seed < 0.5 ? 0.18 : 0.68,
                loading: 0,
                reload: 0,
                duration: 0,
                work: 0,
                facing: a.yaw,
                bend: 0,
                aim: 0,
                breath: 0,
                effort: 0,
                step: 0,
            };
        } else if (dt <= 0) {
            m.dt = 0;
            m.contactSide = m.slope = 0;
            m.reset = false;
            return m;
        }
        m.dt = dt;
        m.reset = reset;
        const relax = (rate) => (reset ? 1 : 1 - Math.exp(-rate * dt));
        const dx = a.x - m.x,
            dz = a.z - m.z;
        const inv = dt > 0 && !a.climbing ? 1 / dt : 0;
        const vx = clamp(dx * inv, -10, 10),
            vz = clamp(dz * inv, -10, 10);
        // Follow the rendered chest, including small shifts on uneven ground.
        // Turn on the pose clock before transferring weight onto bent knees.
        const treating = patient && !a.climbing && a.hp && !a.fall?.launch;
        if (treating) {
            const follow = m.bend ? relax(12) : 1;
            m.px = mix(m.px ?? patient.x, patient.x, follow);
            m.py = mix(m.py ?? patient.y, patient.y, follow);
            m.pz = mix(m.pz ?? patient.z, patient.z, follow);
        }
        m.bend = reset || reduced ? Number(!!treating) : clamp(m.bend + dt * (treating ? 2.2 : -2.7), 0, 1);
        m.aid = ease(m.bend, 0, 1);
        if (treating || m.aid) {
            const heading = treating && Math.hypot(m.px - a.x, m.pz - a.z) > 0.08
                ? Math.atan2(m.pz - a.z, m.px - a.x) : treating ? m.facing : a.yaw;
            const limit = 9 * dt;
            m.facing = reset || reduced ? heading :
                wrap(m.facing + clamp(wrap(heading - m.facing) * relax(16), -limit, limit));
        } else m.facing = a.yaw;
        const cos = Math.cos(m.facing),
            sin = Math.sin(m.facing);
        const forward = cos * vx + sin * vz,
            lateral = cos * vz - sin * vx;
        const accel = clamp((forward - m.vx * cos - m.vz * sin) * 0.29, -1, 1);
        m.brake = mix(m.brake, accel, relax(12));
        m.curve = mix(m.curve, clamp((lateral + m.vx * sin - m.vz * cos) * 0.34, -1, 1), relax(11));
        m.turn = mix(m.turn, clamp(wrap(a.yaw - m.yaw) * inv, -6, 6), relax(15));
        m.nod = mix(m.nod, clamp((a.pitch - m.pitch) * inv, -4, 4), relax(15));
        // A brief glance leads the turn. Use the same signed short arc as
        // steering, even for a footstep directly behind the listener.
        const listening = a.listenYaw != null && !a.climbing && !a.using && !a.mounted;
        m.attention = reduced ? 0 : mix(m.attention, listening ? 1 : 0, relax(listening ? 18 : 6));
        const leadYaw = listening ? -clamp(wrap(a.listenYaw - a.yaw), -0.62, 0.62) : -0.024 * m.turn;
        m.gaze = reduced ? 0 : mix(m.gaze, leadYaw, relax(listening ? 18 : 11));
        m.vx = mix(m.vx, vx, relax(24));
        m.vz = mix(m.vz, vz, relax(24));
        m.speed = Math.hypot(m.vx, m.vz);
        const crouch = ease(1.75 - a.height, 0.02, 0.58);
        m.crouch = mix(m.crouch, Math.max(crouch, m.aid), relax(15));
        m.prone = mix(m.prone, a.height < 1 ? 1 : 0, relax(11));
        m.work = mix(m.work, a.using ? 1 : 0, relax(14));
        m.aim = mix(m.aim, aim ? 1 : 0, relax(24));
        if (a.reload > m.reload + 0.001) m.duration = a.reload;
        m.reload = a.reload;
        const cycle = m.duration > 0 ? 1 - m.reload / m.duration : 1;
        m.loading = mix(m.loading, ease(cycle, 0, 0.24) * (1 - ease(cycle, 0.72, 0.99)), relax(32));

        // A step down is not a jump. Detect actual air under the centre,
        // then let both knees take the impulse before returning to stride.
        const gap = floor && !a.climbing ? a.y - floor(a.x, a.z, a.y) : 0;
        if (gap > 0.055) {
            m.flight += dt;
            m.impact = 0;
        } else if (m.flight > 0) {
            m.impact = clamp(m.flight * 1.95, 0, 1);
            m.sinceLand = 0;
            m.flight = 0;
        }
        m.air = mix(m.air, gap > 0.055 ? 1 : 0, relax(19));
        m.sinceLand += dt;
        m.land = m.impact * ease(m.sinceLand, 0, 0.065) * (1 - ease(m.sinceLand, 0.065, 0.34));
        m.move = ease(m.speed, 0.12, 1.28);
        m.run = ease(m.speed, 1.95, 5.85);
        m.effort = mix(m.effort, m.run, relax(m.effort < m.run ? 1.4 : 0.52));
        m.breath += dt * (1.45 + m.seed * 0.49 + m.effort * 1.65);
        m.inhale = reduced
            ? 0
            : (Math.sin(m.breath + m.seed * tau) + 0.17 * Math.sin(2 * m.breath + m.seed * tau * 2)) *
              (1 + m.effort * 0.58);
        m.forward = (cos * m.vx + sin * m.vz) / Math.max(1, m.speed);
        m.side = (cos * m.vz - sin * m.vx) / Math.max(1, m.speed);
        // Keep the hips forward when backing up. Let them open towards a
        // sidestep without flipping through 180 degrees at the cross-over.
        const lead = m.side * (0.7 + 0.17 * m.forward) * m.move * (1 - m.prone);
        const turn = wrap(m.facing + lead - m.pelvis);
        const follow = Math.abs(turn) > 0.28 || m.move > 0.08 || m.prone > 0.1 || m.aid > 0;
        if (follow) m.pelvis += turn * relax(8 + 5 * m.run);
        m.pelvis = wrap(m.facing - clamp(wrap(m.facing - m.pelvis), -0.92, 0.92));
        m.twist = wrap(m.pelvis - m.facing);

        // A full cycle is two steps. The contact patch is shorter for a
        // runner, leaving a flight interval between opposite foot strikes.
        const stride =
            (0.95 + 0.34 * Math.min(m.speed, 8.6)) *
            (1 - 0.14 * Math.abs(m.side) - 0.09 * Math.max(0, -m.forward) - 0.15 * m.crouch) *
            (0.97 + 0.06 * m.seed);
        m.stride = mix(stride, 1.12, m.prone);
        m.contact = Math.min(0.61, (0.74 - 0.16 * m.crouch - 0.39 * Math.abs(m.side)) / m.stride);
        const previous = m.phase;
        const distance = Math.hypot(dx, dz);
        m.slope = clamp(a.y - m.y, -0.6 * distance, 0.6 * distance);
        m.phase = (previous + (distance * (1 - m.air)) / m.stride) % 1;
        const contact = m.phase < previous ? 1 : previous < 0.5 && m.phase >= 0.5 ? 2 : 0;
        m.contactSide = a.hp && !a.climbing && m.air < 0.1 && m.prone < 0.2 && m.move > 0.12 ? contact : 0;
        m.step = Math.sin(m.phase * tau) * m.move;
        m.support = Math.cos((m.phase - m.contact * 0.5) * tau) * m.move;
        m.bob = -Math.cos((m.phase - m.contact * 0.42) * 2 * tau) * m.move;
        m.kick = reduced ? 0 : Math.exp(-Math.max(0, now - (a.shot ?? -10)) * 21);
        const age = now - (a.hit ?? -10);
        m.flinch = reduced ? 0 : ease(age, 0, 0.05) * (1 - ease(age, 0.05, 0.28));
        m.x = a.x;
        m.y = a.y;
        m.z = a.z;
        m.yaw = a.yaw;
        m.pitch = a.pitch;
        m.time = time;
        return m;
    };
}
