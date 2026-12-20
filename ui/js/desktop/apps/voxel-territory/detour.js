import { clear, floorAt, field, cell, nearest, onStreet, point, walkCosts } from './world.js';
import { streetHeight } from './erosion.js';
import { routesFor } from './depot.js';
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

// A walker can travel several metres between samples yet keep coming back
// to the same doorway. Measure progress over a longer window as well.
export function blockedLane(g, a, goal, stalled) {
    const w = g.world;
    if ((!w.paving && !w.rubble.length) || !onStreet(w, a) || a.perch || a.avoidFire ||
        a.plan?.waiting || a.plan?.settled || a.job === 'airCover' || a.job === 'uniform') {
        a.progress = null;
        return;
    }
    const p = a.progress;
    const d = dist(a, goal);
    if (!p || p.stage !== g.stage || dist(p.goal, goal) > 2.5 || dist(p, a) > 4.5 ||
        g.time - p.last > 2.2 || a.y > p.y + 0.3 || d < p.distance - 1.6) {
        a.progress = { x: a.x, z: a.z, y: a.y, goal, distance: d, stage: g.stage, since: g.time, last: g.time };
    } else p.last = g.time;
    for (const b of g.actors) {
        const lane = b.blockedLane;
        if (b.team !== a.team || !lane || lane.stage !== g.stage || lane.until <= g.time ||
            lane === a.diverted || dist(a, lane) > 6 || dist(goal, lane) < 2) continue;
        if (dist(lane, goal) < d || dist(a, lane) < 1.5) return lane;
    }
    if (!(stalled && (a.stuck > 0 || a.y <= -0.5)) && g.time - a.progress.since < 4) return;
    const toward = a.way && dist(a, a.way) > 0.2 ? a.way : goal;
    const offset = (a.y < -0.3 ? 0 : 1.25) / Math.max(0.1, dist(a, toward));
    return a.blockedLane = {
        x: a.x + (toward.x - a.x) * offset, z: a.z + (toward.z - a.z) * offset,
        stage: g.stage, until: g.time + 8,
    };
}

// Nearby followers often share the goal and warning. Retain at most the
// last calculation per graph, invalidating it even for paving-only cuts.
const lastBypass = new WeakMap();

// Exclude only the failed approach and nearby deep paving cuts. The
// temporary field may lead backwards out of a room. Never edit the team's
// shared shortest paths, the tunnel layer or the depot access rules.
function bypass(w, nav, goal, lane) {
    const end = nearest(nav, goal.x, goal.z, goal.y);
    const last = lastBypass.get(nav.links);
    if (last?.lane === lane && last.end === end && last.cuts === w.cuts.length) return last.costs;
    const links = nav.links.slice(), excluded = [];
    for (let z = Math.max(-37, Math.round(lane.z) - 7); z <= Math.min(w.maxZ, lane.z + 7); z++)
        for (let x = Math.max(-58, Math.round(lane.x) - 7); x <= Math.min(58, lane.x + 7); x++) {
            const i = cell(x, z);
            if (!nav.walk[i] || i === end || nav.level[i] !== 0) continue;
            if ((lane.x - x) ** 2 + (lane.z - z) ** 2 > 2.56 && streetHeight(w, x, z) > -0.5) continue;
            links[i] = [];
            excluded.push(i);
        }
    const costs = walkCosts({ links, walk: nav.walk }, end);
    for (const i of excluded) costs[i] = 0;
    lastBypass.set(nav.links, { lane, end, cuts: w.cuts.length, costs });
    return costs;
}

// A snapped cell may be across a solid corner. Search from the actual
// feet. Only a confirmed blockage expands the usual 85-position search.
export function detour(g, a, goal, lane) {
    const w = g.world;
    const nav = routesFor(g, a);
    const normal = field(nav, goal);
    const costs = lane ? bypass(w, nav, goal, lane) : normal;
    const depth = lane ? 14 : 6, pitch = lane ? 0.5 : 0.55, width = depth * 2 + 1;
    const origin = depth * (width + 1);
    const queue = [{ x: a.x, y: a.y, z: a.z, i: origin, depth: 0 }];
    const seen = new Uint8Array(width * width);
    seen[origin] = 1;
    const offsets = [1, -1, width, -width];
    let best, score = Infinity;
    const high = a.y >= 3 && Math.abs(w.level[cell(a.x, a.z)] - a.y) > 1;
    const turn = (a.id + a.stuck) % 4;
    const flame = a.avoidFire;
    const margin = flame && 0.68 + flame.size * 1.18;
    for (let j = 0; j < queue.length; j++) {
        const p = queue[j];
        if (p.depth === depth) continue;
        for (const offset of offsets) {
            const i = p.i + offset;
            if (seen[i]) continue;
            const x = p.x + (Math.abs(offset) === 1 ? offset * pitch : 0);
            const z = p.z + (Math.abs(offset) === width ? Math.sign(offset) * pitch : 0);
            const mx = (p.x + x) / 2, mz = (p.z + z) / 2;
            const mid = lane ? floorAt(w, mx, mz, p.y, false, 0.34) : p.y;
            const y = floorAt(w, x, z, mid, false, 0.34);
            if (flame && Math.hypot(x - flame.x, z - flame.z) < Math.min(margin, dist(p, flame))) continue;
            // Match the movement radius. Even a centimetre of extra
            // clearance can reject both ways out of an inside corner.
            if (Math.abs(mid - p.y) > 0.3 || Math.abs(y - mid) > 0.3 || Math.abs(y - p.y) > 0.3 ||
                (lane && Math.min(mid, y) < Math.min(-0.25, a.y)) || !clear(w, x, z, y, 0.34, a.height) ||
                !clear(w, mx, mz, mid, 0.34, a.height) ||
                (w.convoy && insideConvoy(w.convoy, x, z, y, a.height))) continue;
            seen[i] = 1;
            const q = { x, y, z, i, from: p, depth: p.depth + 1 };
            queue.push(q);
            if (dist(a, q) < 1) continue;
            const k = y < -0.8 && w.tunnel ? nearest(w, x, z, y) : cell(x, z);
            // With no safe exit, rotate between supported firing positions
            // instead of steering at a street waypoint through the parapet.
            const cost = high ? [x - a.x, z - a.z, a.x - x, a.z - z][turn] :
                (costs[k] && Math.abs(w.level[k] - y) < 0.42 ? costs[k] :
                    lane ? 1000 - 8 * Math.min(y, 0) - dist(q, lane) : 1000) + dist(q, goal) * 0.2;
            const value = cost + q.depth * 0.15 + (flame ? 3 * Math.max(0, margin + 1 - dist(q, flame)) : 0);
            if (value >= score || g.actors.some(b => b !== a && b.hp && Math.abs(b.y - y) < 1 && dist(q, b) < 0.85)) continue;
            score = value;
            best = q;
        }
    }
    // Keep walking round the obstruction until ordinary routing can take
    // over. Otherwise the first step through the rear exit can be undone.
    if (lane && best && best.y >= -0.25) {
        let i = cell(best.x, best.z);
        const past = normal[nearest(nav, lane.x, lane.z)];
        for (let n = 0; n < 17 && costs[i]; n++) {
            if (normal[i] === costs[i] && normal[i] < past && dist(best, lane) > 4) break;
            const j = n === 0 ? i : nav.links[i].find(k => costs[k] && costs[k] === costs[i] - 1 && nav.level[k] === 0);
            if (j === undefined) break;
            const q = point(j);
            const y = floorAt(w, q.x, q.z, best.y, false, 0.34);
            if (dist(best, q) > 1.5 || Math.abs(y - best.y) > 0.3 || y < -0.25 ||
                !clear(w, q.x, q.z, y, 0.34, a.height) ||
                !clear(w, (best.x + q.x) / 2, (best.z + q.z) / 2, best.y, 0.34, a.height) ||
                (w.convoy && insideConvoy(w.convoy, q.x, q.z, y, a.height))) break;
            if (dist(best, q) > 0.1) best = { ...q, y, from: best };
            i = j;
        }
    }
    let next = null;
    for (let p = best; p?.from; p = p.from) {
        next = { x: p.x, y: p.y, z: p.z, next, lane, until: g.time + (lane ? 8 : 2.2) };
    }
    return next;
}
