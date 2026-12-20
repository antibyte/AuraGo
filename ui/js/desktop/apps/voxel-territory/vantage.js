import { dist, clamp } from './maps.js';
import { visible, clear, floorAt } from './world.js';
import { seconds } from './fieldwork.js';
import { known } from './devices.js';

// Scouts and engineers evaluate the same two shooting positions per floor.
export function firingPosition(w, s, o, y, side) {
    const axis = Math.abs(o.x - s.x) > Math.abs(o.z - s.z);
    const x = s.x + (axis ? Math.sign(o.x - s.x) * (s.w / 2 - 0.62) : side * s.w * 0.22);
    const z = s.z + (axis ? side * s.d * 0.22 : Math.sign(o.z - s.z) * (s.d / 2 - 0.62));
    if (floorAt(w, x, z, y) < y - 0.1 || !clear(w, x, z, y)) return;
    return { x, y, z, height: 1.75 };
}

// Choose an actual platform edge or window with a view onto this stage.
// Returning to the ground also goes through the ladder, without teleporting.
function outlook(g, a) {
    const o = g.objective;
    let best = null,
        price = 60;
    for (const s of g.world.structures) {
        if (s.lift.gaps || dist(o, s) > 32) continue;
        for (const lift of s.roof && !s.roof.gaps ? [s.lift, s.roof] : [s.lift]) {
            const travel = dist(a, lift);
            if (travel > 29) continue;
            for (const y of lift.levels.slice().reverse())
                for (const k of [-1, 1]) {
                    const target = firingPosition(g.world, s, o, y, k);
                    if (!target) continue;
                    const score = travel + Math.abs(dist(o, target) - 18) - y * 0.55;
                    if (score < price && visible(g.world, target, { ...o, y: o.y ?? 0, height: 1.7 })) {
                        best = { ...target, lift };
                        price = score;
                    }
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
            (!a.launcherOnly && !a.ammo && !a.reserve))
    )
        a.perch.returning = true;
    if (a.perch?.returning && !a.crossing && a.y < 0.03) {
        a.perch = null;
        a.seekAt = g.time + 20;
    }
    if (!a.perch && !a.crossing && a.y < 0.05 && a.hp >= 32 && (a.launcherOnly || a.ammo || a.reserve)) {
        let next;
        if ((job === 'assist' || job === 'order') && goal.y >= 3.2) {
            const s = g.world.structures.find((s) =>
                !s.tower ? Math.abs(s.x - goal.x) < s.w / 2 && Math.abs(s.z - goal.z) < s.d / 2 : dist(s, goal) < 3,
            );
            if (s) {
                const lift = s.roof && goal.y > s.levels.at(-1) + 0.15 ? s.roof : s.lift;
                if (lift.gaps) return null;
                next = {
                    x: goal.x,
                    z: goal.z,
                    y: lift.levels.find((y) => y >= goal.y - 0.05) || lift.levels.at(-1),
                    lift,
                    rescue: true,
                };
            }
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
    // A one-tick lapse in a request must not send a responder straight
    // back down the shaft. Give them time to reach the waiting teammate.
    if (p.rescue && !a.crossing && a.y >= p.y - 0.01) {
        if (job === 'assist' || job === 'order') p.leaveAt = null;
        else {
            p.leaveAt ??= g.time + 2.5;
            if (g.time >= p.leaveAt) p.returning = true;
        }
    }
    const ladder = p.lift;
    if (!p.returning && a.y >= p.y - 0.01) return p;
    return ladder;
}
function cross(a, ladder, level) {
    a.crossing = { ladder, level };
    return [0, 0, Math.sign(level - a.y)];
}

export function deckStep(w, a, waypoint) {
    if (Math.abs(waypoint.y - a.y) < 1) return null;
    const lift = w.pass?.lift;
    if (lift && !lift.gaps && waypoint.z === lift.z && Math.abs(a.z - lift.z) < 0.75) {
        if (waypoint.x === lift.wall && Math.abs(a.x - lift.x) < 1.32 && a.x < lift.wall - 0.3)
            return cross(a, lift, lift.levels[0]);
        if (waypoint.x === Math.round(lift.x) && Math.abs(a.x - lift.wall) < 1.3 && a.y >= lift.levels[0] - 0.1)
            return cross(a, lift, 0);
    }
    // A height discontinuity at the end of a walkway is a ladder edge
    // in the route graph. Resolve it in either direction, even on half cells.
    for (const l of w.ladders) {
        if (waypoint.z !== l.z || Math.abs(a.z - l.z) >= 0.88 || Math.abs(a.x - l.x) >= 1.36) continue;
        if (waypoint.x === l.foot && a.y > 0) return cross(a, l, 0);
        if (waypoint.x < l.foot && waypoint.y > a.y) return cross(a, l, l.levels[0]);
    }
    return null;
}

export function platformStep(a, dt) {
    const p = a.perch,
        l = p.lift;
    const climbing = p.returning || a.y < p.y - 0.01;
    if ((a.y < 3 || a.landingAt !== l) && dist(l, a) > 1.25) return null;
    const atRoof = l.side && a.y >= l.levels[0] - 0.01;
    const edgeX = atRoof ? l.exitX : l.x;
    if (l.side && !atRoof && (a.x - l.wall) * l.side <= 0.3) return null;
    if (climbing && Math.abs(a.x - edgeX) < (atRoof ? 0.35 : 1.35) && Math.abs(l.z - a.z) < (l.side ? 0.74 : 0.87)) {
        if (p.returning && a.y < 0.01) return [0, 0, 0];
        return cross(a, l, p.returning ? 0 : p.y);
    }
    let { x, z } = climbing ? { x: edgeX, z: l.z } : p;
    // Both routes around the open shaft travel via the same solid corner.
    // Keep a margin for the actor radius, including the walk back to the ladder.
    if (a.y >= 3 && !atRoof) {
        const east = l.x - 1.05,
            south = l.z - 1.05;
        if ((a.z > south && x > east && z <= south) || (a.x > east && z > south && a.z <= south)) {
            x = l.x - 1.29;
            z = l.z - 1.29;
        } else if (climbing || (x > east && z > south)) x = l.x - 1.24;
    }
    const distance = Math.hypot(x - a.x, z - a.z);
    const speed = Math.min(4 / Math.max(0.55, distance), 1 / dt);
    return [(x - a.x) * speed, (z - a.z) * speed, 0];
}
export function avoid(g, a, dx, dz) {
    for (const m of g.devices) {
        if (m.kind === 'bomb' && Math.abs(m.y - a.y) < 2.5) {
            const d = dist(m, a);
            if (m.team !== a.team && a.role === 2 && a.job === 'disarm' &&
                m.until - g.time > (1 - a.scan) * seconds.defuse + d / 4) continue;
            if (
                d > 0.01 &&
                d < 7.3 &&
                (m.team === a.team || visible(g.world, a, { ...m, height: 0.24 }))
            ) {
                const x = (a.x - m.x) / d,
                    z = (a.z - m.z) / d;
                const edge = 7.3;
                const change = Math.max(0, Math.min(5, (edge - 0.55 - d) * 9) - dx * x - dz * z);
                dx += x * change;
                dz += z * change;
            }
            continue;
        }
        if (m.kind !== 'mine' || Math.abs(m.y - a.y) > 0.62 || !known(a, m)) continue;
        const d = dist(m, a);
        const own = m.team === a.team;
        // A friendly mine cannot trigger on us. In a narrow pocket the
        // ordinary avoidance tangent may be the very wall we are escaping.
        if (own && a.recover) continue;
        if (d > (own ? 2.15 : 2.75)) continue;
        const x = (a.x - m.x) / (d || 1),
            z = (a.z - m.z) / (d || 1);
        const inward = dx * x + dz * z;
        if (!own && a.role === 2 && !a.target) {
            if (d < 1.78) return [0, 0];
            continue;
        }
        // Slow the inward component continuously and commit to one side.
        // Re-evaluating the tangent against a waypoint inside the hazard
        // changes its sign every time the bot crosses the waypoint's bearing.
        const push = clamp(((own ? 1.08 : 1.8) - d) * 7 - inward, 0, 10);
        if (!push) continue;
        const goal = a.recover || a.goal;
        if (a.detour?.obstacle !== m || a.detour.until < g.time) {
            const side = (goal.x - a.x) * z - (goal.z - a.z) * x > 0 ? 1 : -1;
            a.detour = { obstacle: m, side };
        }
        a.detour.until = g.time + 1;
        const side = a.detour.side;
        const lateral = dx * z - dz * x;
        const speed = dist(goal, m) > (own ? 1 : 1.65) ? side * (own ? 3.2 : 4) : 0;
        const turn = (speed - lateral) * clamp(((own ? 2.15 : 2.75) - d) * 1.7, 0, 1);
        dx += x * push + z * turn;
        dz += z * push - x * turn;
        a.way = null;
    }
    return [dx, dz];
}
