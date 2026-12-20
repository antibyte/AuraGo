import { ease } from './motion.js';
import { heartTint } from './heartbeat.js';

// Use the same contacts as the arms and boots. No free-running oscillator
// or accumulated camera angles, so stopping also settles the horizon.
export function stepView(gait) {
    const sprint = ease(gait.speed, 5, 8.4);
    const load = 1.15 * (1 - gait.air) * (1 - gait.prone) * (1 - gait.aid) * (1 - 0.5 * gait.crouch);
    return {
        side: gait.step * load * (0.0045 + 0.0045 * sprint),
        roll: -gait.support * load * (0.0019 + 0.0018 * sprint),
        pitch: gait.bob * load * (0.00072 + 0.00058 * sprint),
    };
}

export function damageOpacity(a, time, since, reduced) {
    const tint = heartTint(a, time, since, reduced);
    if (!a || !(a.hit > 0) || a.hit < since || a.hit > time) return tint;
    const pulse = 1 - Math.min(1, (time - a.hit) / 0.3);
    return Math.max(tint, pulse * pulse * (3 - 2 * pulse) * (reduced ? 0.2 : 0.82));
}

// Project the incoming ray into the current pelvis or camera frame. The
// actual contact side remains fixed even when the target turns afterwards.
function reaction(a, time, yaw, rise, end) {
    const b = a.bullet;
    if (!b || !a.hp || a.fall?.launch) return null;
    const t = time - b.at;
    if (t <= 0 || t >= end) return null;
    // Scale the visible response together, independent of the physics shove.
    const w = 1.1 * b.strength * ease(t, 0, rise) * (1 - ease(t, rise, end));
    const c = Math.cos(yaw), s = Math.sin(yaw);
    return {
        part: b.part, side: b.side, weight: w,
        forward: w * (c * b.dx + s * b.dz), right: w * (c * b.dz - s * b.dx), up: w * b.dy,
    };
}

export function bodyHit(a, time, pelvis) {
    return reaction(a, time, pelvis, 0.045, 0.22);
}

// Only affect the displayed view. A small counter-motion settles back to
// zero without feeding the displacement into aim or the next round.
export function viewHit(a, time) {
    const hit = reaction(a, time, a.yaw, 0.023, 0.19);
    if (!hit) return null;
    const k = 1.65 * Math.cos((time - a.bullet.at - 0.023) * 29);
    const lift = hit.part === 'head' ? 0.009 : hit.part === 'legs' ? 0.004 : 0.006;
    return {
        pitch: k * (0.003 * hit.up - lift * hit.forward + 0.002 * hit.weight),
        yaw: -k * 0.007 * hit.right,
        roll: -k * (0.004 * hit.right + 0.002 * hit.side * hit.weight),
    };
}
