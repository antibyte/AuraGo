import { dist, clamp } from './maps.js';
import { visible, clear, floorAt } from './world.js';
import { known, activate, mineCount, mineLimit } from './devices.js';

// Choose an actual platform edge or window with a view onto this stage.
// Returning to the ground also goes through the ladder, without teleporting.
function outlook(g, a) {
    const o = g.objective;
    let best = null,
        price = 60;
    for (const s of g.world.structures) {
        const travel = dist(a, s.lift);
        if (travel > 29 || dist(o, s) > 32) continue;
        const axis = Math.abs(o.x - s.x) > Math.abs(o.z - s.z);
        for (const y of s.levels.slice().reverse())
            for (const k of [-1, 1]) {
                const x = s.x + (axis ? Math.sign(o.x - s.x) * (s.w / 2 - 0.62) : k * s.w * 0.22);
                const z = s.z + (axis ? k * s.d * 0.22 : Math.sign(o.z - s.z) * (s.d / 2 - 0.62));
                const target = { x, y, z, height: 1.75 };
                if (floorAt(g.world, x, z, y) < y - 0.1 || !clear(g.world, x, z, y)) continue;
                const score = travel + Math.abs(dist(o, target) - 18) - y * 0.55;
                if (score < price && visible(g.world, target, { ...o, y: 0, height: 1.7 })) {
                    best = { ...target, lift: s.lift };
                    price = score;
                }
            }
    }
    return best;
}
export function station(g, a, job, goal) {
    if (
        a.perch &&
        (g.time > a.perchUntil ||
            a.perch.stage !== g.stage ||
            (job === 'order' && !a.perch.rescue) ||
            a.hp < 32 ||
            (!a.ammo && !a.reserve))
    )
        a.perch.returning = true;
    if (a.perch?.returning && a.y < 0.03) {
        a.perch = null;
        a.seekAt = g.time + 20;
    }
    if (!a.perch && a.y < 0.05) {
        let next;
        if ((job === 'assist' || job === 'order') && goal.y >= 3.2) {
            const s = g.world.structures.find((s) =>
                !s.tower ? Math.abs(s.x - goal.x) < s.w / 2 && Math.abs(s.z - goal.z) < s.d / 2 : dist(s, goal) < 3,
            );
            if (s)
                next = {
                    x: goal.x,
                    z: goal.z,
                    y: s.levels.find((y) => y >= goal.y - 0.05) || s.levels.at(-1),
                    lift: s.lift,
                    rescue: true,
                };
        } else if (a.role === 4 && g.mode !== 'survival' && g.time >= a.seekAt && ['guard', 'work'].includes(job)) {
            a.seekAt = g.time + 6;
            next = outlook(g, a);
        }
        if (next) {
            a.perch = { ...next, stage: g.stage };
            a.perchUntil = g.time + (next.rescue ? 15 : 31);
        }
    }
    const p = a.perch;
    if (!p) return null;
    if (p.rescue && a.y >= p.y - 0.01 && !['assist', 'order'].includes(job)) p.returning = true;
    const ladder = p.lift;
    if (!p.returning && a.y >= p.y - 0.01) return p;
    return ladder;
}
export function platformStep(a, dt) {
    const p = a.perch,
        l = p.lift;
    if (a.y < 0.02 && dist(l, a) > 1.1) return null;
    if (dist(l, a) <= 1.365 && Math.abs(l.z - a.z) < 0.87 && (p.returning || a.y < p.y - 0.01))
        return [0, 0, p.returning ? -1 : 1];
    let { x, z } = p.returning || a.y < p.y - 0.01 ? l : p;
    // Leave the open corner by its solid edge before crossing the floor.
    if (a.y > 0 && z > l.z - 0.88 && x > l.x - 0.88 && Math.abs(a.z - l.z) > 0.85) x = l.x - 1.28;
    if (a.y > 0 && a.z > l.z - 0.88 && x > l.x - 0.88 && z < l.z - 0.88) x = l.x - 1.28;
    const speed = Math.min(4 / Math.max(0.05, Math.hypot(x - a.x, z - a.z)), 1 / dt);
    return [(x - a.x) * speed, (z - a.z) * speed, 0];
}
export function botGear(g, a) {
    if (a.deviceAt > g.time || a.y > 2.6 || a.using || a.shield > g.time) return;
    const o = g.objective;
    if (
        a.role === 2 &&
        a.charge >= 0.5 &&
        dist(a, o) < 9 &&
        !a.target &&
        mineCount(g, a.team) < mineLimit &&
        !g.devices.some((m) => m.team === a.team && dist(m, a) < 4)
    ) {
        if (activate(g, a, 'mine')) a.deviceAt = g.time + 29;
    }
    if (
        a.role === 0 &&
        a.charge === 1 &&
        a.target &&
        dist(a, a.target) > 10 &&
        a.id % 8 === 5 &&
        !g.actors.some((b) => b.hp && b.team === a.team && dist(b, a.target) < 6)
    ) {
        const d = Math.atan2(a.target.z - a.z, a.target.x - a.x);
        if (Math.cos(a.yaw - d) > 0.999 && activate(g, a, 'launcher')) a.deviceAt = g.time + 32;
    }
}
export function avoid(g, a, dx, dz) {
    for (const m of g.devices) {
        if (m.kind !== 'mine' || m.team === a.team || Math.abs(m.y - a.y) > 0.62 || !known(a, m)) continue;
        const d = dist(m, a);
        if (d > 2.5) continue;
        const x = (a.x - m.x) / (d || 1),
            z = (a.z - m.z) / (d || 1);
        const inward = dx * x + dz * z;
        if (a.role === 2 && !a.target && d < 1.78) return [0, 0];
        if (inward >= 0) continue;
        const side = dx * z - dz * x > 0 ? 1 : -1;
        const push = clamp(2 - d, 0, 1) * 5 - inward;
        dx += x * push + side * z * 3;
        dz += z * push - side * x * 3;
    }
    return [dx, dz];
}
