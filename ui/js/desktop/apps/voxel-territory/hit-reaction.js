import { ease } from './motion.js';

// Project the incoming ray into the current pelvis or camera frame. The
// actual contact side remains fixed even when the target turns afterwards.
function reaction(a, time, yaw, rise, end) {
    const b = a.bullet;
    if (!b || !a.hp || a.fall?.launch) return null;
    const t = time - b.at;
    if (t <= 0 || t >= end) return null;
    const w = b.strength * ease(t, 0, rise) * (1 - ease(t, rise, end));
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
    const hit = reaction(a, time, a.yaw, 0.023, 0.155);
    if (!hit) return null;
    const k = Math.cos((time - a.bullet.at - 0.023) * 22);
    const lift = hit.part === 'head' ? 0.009 : hit.part === 'legs' ? 0.004 : 0.006;
    return {
        pitch: k * (0.003 * hit.up - lift * hit.forward + 0.002 * hit.weight),
        yaw: -k * 0.007 * hit.right,
        roll: -k * (0.004 * hit.right + 0.002 * hit.side * hit.weight),
    };
}
