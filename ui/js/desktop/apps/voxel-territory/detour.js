import { clear, floorAt, field, cell, nearest } from './world.js';
import { insideConvoy } from './convoy.js';
import { dist } from './maps.js';

// Rubble can settle around the feet after an explosion. A normal sweep
// rejects every tiny step from inside a solid. Resolve only the overlap,
// on the nearest free side and never through a second obstruction.
export function freeFeet(g, a) {
    const w = g.world;
    if (clear(w, a.x, a.z, a.y, 0.34, a.height)) return false;
    if (a.height > 1.15 && clear(w, a.x, a.z, a.y, 0.34, 1.15)) {
        a.height = 1.15;
        return true;
    }
    let open = clear(w, a.x, a.z, a.y, 0, 1.15) ? 0xffff : 0;
    let blocked = 0;
    for (let step = 1; step <= 14; step++) {
        for (let i = 0; i < 16; i++) {
            if (blocked & (1 << i)) continue;
            const x = a.x + Math.cos(i * Math.PI / 8) * step * 0.08;
            const z = a.z + Math.sin(i * Math.PI / 8) * step * 0.08;
            const y = floorAt(w, x, z, a.y, false, 0.34);
            const centreClear = clear(w, x, z, y, 0, 1.15);
            if (Math.abs(y - a.y) > 0.36 || ((open & (1 << i)) && !centreClear) ||
                (w.convoy && insideConvoy(w.convoy, x, z, y, a.height))) {
                blocked |= 1 << i;
                continue;
            }
            if (centreClear) open |= 1 << i;
            if (!clear(w, x, z, y, 0.34, 1.15) ||
                g.actors.some(b => b !== a && b.hp && Math.abs(y - b.y) < 1 && Math.hypot(x - b.x, z - b.z) < 0.68)) continue;
            a.x = x;
            a.z = z;
            a.y = a.apex = y;
            if (!clear(w, x, z, y, 0.34, a.height)) a.height = 1.15;
            a.strideX = a.strideZ = 0;
            a.way = a.recover = null;
            return true;
        }
    }
    return false;
}

// A blast, a revive or losing the ladder can leave a bot on a level
// which has no street graph. Rejoin a surviving descent on this floor.
export function descent(w, a) {
    if (a.y < 3 || a.vy || a.crossing || a.perch) return;
    for (const s of w.structures) {
        if (Math.abs(s.x - a.x) > s.w / 2 || Math.abs(s.z - a.z) > s.d / 2) continue;
        const lift = [s.lift, s.roof].find(l => l && !l.gaps && w.access.includes(l) &&
            l.levels.some(y => Math.abs(y - a.y) < 0.1));
        if (lift) {
            a.perch = { lift, y: a.y, returning: true };
            a.way = a.recover = null;
        }
        return;
    }
}

// A snapped cell may be across a solid corner. Search from the actual
// feet, using short cardinal steps with physical clearance at both ends.
// Only stalled walkers pay for this search (at most 85 positions).
export function detour(g, a, goal) {
    const w = g.world;
    const costs = field(w, goal);
    const queue = [{ x: a.x, y: a.y, z: a.z, i: 84, depth: 0 }];
    const seen = new Uint8Array(169);
    seen[84] = 1;
    let best, score = Infinity;
    const high = a.y >= 3 && Math.abs(w.level[cell(a.x, a.z)] - a.y) > 1;
    const turn = (a.id + a.stuck) % 4;
    const flame = a.avoidFire;
    const margin = flame && 0.68 + flame.size * 1.18;
    for (let j = 0; j < queue.length; j++) {
        const p = queue[j];
        if (p.depth === 6) continue;
        for (const offset of [1, -1, 13, -13]) {
            const i = p.i + offset;
            if (seen[i]) continue;
            const x = p.x + (Math.abs(offset) === 1 ? offset * 0.55 : 0);
            const z = p.z + (Math.abs(offset) === 13 ? Math.sign(offset) * 0.55 : 0);
            const y = floorAt(w, x, z, p.y);
            if (flame && Math.hypot(x - flame.x, z - flame.z) < Math.min(margin, dist(p, flame))) continue;
            // Match the movement radius. Even a centimetre of extra
            // clearance can reject both ways out of an inside corner.
            if (Math.abs(y - p.y) > 0.3 || !clear(w, x, z, y, 0.34, a.height) ||
                !clear(w, (p.x + x) / 2, (p.z + z) / 2, p.y, 0.34, a.height) ||
                (w.convoy && insideConvoy(w.convoy, x, z, y, a.height))) continue;
            seen[i] = 1;
            const q = { x, y, z, i, from: p, depth: p.depth + 1 };
            queue.push(q);
            if (dist(a, q) < 1) continue;
            const k = y < -0.8 && w.tunnel ? nearest(w, x, z, y) : cell(x, z);
            // With no safe exit, rotate between supported firing positions
            // instead of steering at a street waypoint through the parapet.
            const cost = high ? [x - a.x, z - a.z, a.x - x, a.z - z][turn] :
                (costs[k] && Math.abs(w.level[k] - y) < 0.42 ? costs[k] : 1000) + dist(q, goal) * 0.2;
            const value = cost + q.depth * 0.15 + (flame ? 3 * Math.max(0, margin + 1 - dist(q, flame)) : 0);
            if (value >= score || g.actors.some(b => b !== a && b.hp && Math.abs(b.y - y) < 1 && dist(q, b) < 0.85)) continue;
            score = value;
            best = q;
        }
    }
    let next = null;
    for (let p = best; p?.from; p = p.from) {
        next = { x: p.x, y: p.y, z: p.z, next, until: g.time + 2.2 };
    }
    return next;
}
