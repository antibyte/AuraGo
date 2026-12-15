import { dist } from './maps.js';
import { bed } from './passages.js';
import { field, nearest, onStreet, point, visible } from './world.js';
import { cover } from './teamplay.js';

// Only an actual sighting can extend the team's observation of one spot.
// Several observers can confirm it without sharing live target references.
export function sighting(g, b) {
    const reports = g.reports ??= [];
    const old = reports[b.id];
    const steady = old?.life === b.life && g.time - old.at < 0.9 &&
        Math.hypot(b.x - old.originX, b.z - old.originZ) < 2.2;
    return reports[b.id] = {
        x: b.x, z: b.z, y: b.y, height: b.height, seen: true,
        id: b.id, life: b.life, at: g.time,
        since: steady ? old.since : g.time,
        originX: steady ? old.originX : b.x, originZ: steady ? old.originZ : b.z,
    };
}

export function crossingRoute(tunnel, entry) {
    const landing = p => ({ x: p.x + p.side * (Math.ceil(p.half) - 1), z: p.z, y: bed });
    const exit = tunnel.ports[1 - entry];
    return [
        landing(tunnel.ports[entry]), tunnel.via, landing(exit),
        { x: exit.x + exit.side * (Math.ceil(exit.half) + 1), z: exit.z, y: 0 },
    ];
}

// All angles refer to a fixed observation, never to the hidden actor's current pose.
function depth(op, p) {
    return (p.x - op.focus.x) * op.dx + (p.z - op.focus.z) * op.dz;
}

function lateral(op, p) {
    return Math.abs((p.x - op.focus.x) * op.dz - (p.z - op.focus.z) * op.dx);
}

// Search only the street layer. Keep the actual chain of links so the ordinary
// shortest path cannot send the runner straight through the observed position.
function detour(w, start, op) {
    const root = nearest(w, start.x, start.z);
    const cells = new Map([[root, null]]);
    const limit = Math.max(-9, depth(op, start) + 1);
    let best, score = Infinity;
    let steps = 0, index = 0, end = 1;
    for (const cell of cells.keys()) {
        if (index++ === end) {
            if (++steps > 34 || steps > score + 8) break;
            end = cells.size;
        }
        const p = point(cell);
        const behind = depth(op, p);
        if (cell !== root && behind > limit && behind < 2 && lateral(op, p) < 5) continue;
        const range = dist(p, op.focus);
        if (cell !== root && range < 5) continue;
        for (const to of w.links[cell])
            if (w.level[to] === 0 && !cells.has(to)) cells.set(to, cell);
        if (behind < 2.5 || range < 5 || range > 11 || behind / range < 0.43) continue;
        const spot = { ...p, cell, y: 0, height: 1.15 };
        if (!visible(w, spot, op.focus)) {
            spot.height = 1.75;
            if (!visible(w, spot, op.focus)) continue;
        }
        const hide = cover(w, spot, op.focus);
        const price = steps + 0.4 * Math.abs(range - 7) + (hide ? -8 : 0);
        if (price < score) {
            score = price;
            best = { spot, hide };
        }
    }
    if (!best) return;
    const path = [];
    for (let i = best.spot.cell; i !== root; i = cells.get(i)) path.push(i);
    return { ...best, path, kind: 'flank', focus: op.focus, until: op.until };
}

function available(g, a, job) {
    return !a.human && a.hp > a.max * 0.55 && (a.launcherOnly || a.ammo) && !a.reload && !a.crossing && !a.perch &&
        !a.avoidFire && a.disguise <= g.time && onStreet(g.world, a) && (!a.vy || a.y < 0) &&
        !g.order?.ids.includes(a.id) &&
        ['guard', 'work', 'patrol', 'flank'].includes(job) &&
        !(job === 'work' && (a.using || (g.objective.kind === 'build' && a.role === 2)));
}

function selectRoute(g, a, op) {
    const w = g.world;
    const allies = g.actors.filter(b => b.team === a.team && b.hp);
    const free = allies.filter(b => b !== a && available(g, b, b.job) && b.plan?.kind !== 'sentry' &&
        b.hp > b.max * 0.72 && !b.passageTrip && !b.recover && dist(b, op.focus) > 6 && depth(op, b) < 1);

    // A long route is worthwhile when the exit already overlooks the far side.
    // Check both directions and share the tunnel with the regular map runner.
    if (w.tunnel) {
        const crossing = allies.find(b => b.passageTrip);
        for (const entry of [0, 1]) {
            const trip = crossingRoute(w.tunnel, entry);
            const end = trip.at(-1), port = w.tunnel.ports[entry];
            if (depth(op, end) < 3 || dist(end, op.focus) > 38 || depth(op, port) > -5) continue;
            if (crossing) {
                if (crossing.passageTrip.at(-1).x !== end.x || crossing.passageTrip.length >= 4 ||
                    !detour(w, end, op)) continue;
                op.tunnel = op.committed = true;
                op.until = g.time + 39;
                return crossing;
            }
            const candidate = free.filter(b => !(b.passageAfter > g.time) && dist(b, port) < 30)
                .sort((b, c) => dist(b, port) - dist(c, port))
                .find(b => {
                    const steps = field(w, trip[0])[nearest(w, b.x, b.z)];
                    return steps && steps <= 36;
                });
            if (!candidate || !detour(w, end, op)) continue;
            candidate.passageTrip = trip;
            op.tunnel = true;
            op.until = g.time + 39;
            return candidate;
        }
    }
    // Prefer someone already off to the side who can leave without
    // abandoning a current contact or immediately needing a health pack.
    const cost = b => dist(b, op.focus) * 0.4 - depth(op, b) * 0.6 +
        (b.target ? 8 : 0) + (g.time - b.hitAt < 1.5 ? 7 : 0) + Math.max(0, 6 - lateral(op, b));
    const nearby = free.filter(b => dist(b, a) < 24 && dist(b, op.focus) < 25);
    nearby.sort((b, c) => cost(b) - cost(c));
    for (const b of nearby.slice(0, 2)) {
        op.route = detour(w, b, op);
        if (op.route) return b;
    }
}

function assign(g, a, job) {
    const focus = a.memory;
    if (!a.target || !focus?.seen || g.time - focus.since < (focus.height < 1.6 ? 1.8 : 3.2) || !available(g, a, job) ||
        !a.plan?.hide || (!a.plan.settled && !a.prone) || a.passageTrip || a.target.speed > 1.2) return;
    const d = dist(a, focus);
    if (d < 8 || d > 32 || Math.abs(focus.y) > 0.4) return;
    const op = {
        // Include the observed health so visibility uses the same character
        // centre as perception. No subsequent movement is read from the actor.
        focus: { ...focus, hp: a.target.hp }, dx: (focus.x - a.x) / d, dz: (focus.z - a.z) / d,
        support: a.id, stage: g.stage, seen: g.time, until: g.time + 16,
    };
    const b = selectRoute(g, a, op);
    if (!b) return { after: g.time + 1.6 };
    op.runner = b.id;
    op.life = b.life;
    a.pair = b.pair = null;
    return op;
}

// One diversion per side. Other bots retain their normal jobs and individual
// sight checks. Even a fresh report never grants a target to the runner.
export function flankOrder(g, a, job) {
    const orders = g.flanks ??= [];
    const op = orders[a.team];
    if (op?.after > g.time) return;
    if (op?.runner == null) {
        orders[a.team] = assign(g, a, job);
        return;
    }
    const b = g.actors[op.runner], support = g.actors[op.support];
    const inside = b.passageTrip && ((b.y < 0 && !onStreet(g.world, b)) || b.crossing || b.passageTrip.length < 4);
    if (a.target?.id === op.focus.id) {
        if (a.target.life !== op.focus.life || dist(a.memory, op.focus) > 3.5) op.until = g.time;
        else op.seen = g.time;
    }
    function finish() {
        // Once below street level, finish the physical crossing even if the
        // original assignment ends. Never reverse a ladder halfway through.
        if (op.tunnel && !inside && b.life === op.life) b.passageTrip = null;
        orders[a.team] = { after: g.time + 8 };
    }
    if (op.stage !== g.stage || op.until <= g.time || !b.hp || b.life !== op.life ||
        (!op.committed && g.time - op.seen > 6)) return finish();
    if (!support?.hp || (a === support && (!available(g, a, job) || !a.plan?.hide))) {
        op.support = undefined;
        if (a !== b && a.target?.id === op.focus.id && a.plan?.hide && available(g, a, job)) {
            op.support = a.id;
            a.pair = null;
        }
    }
    if (a !== b) return;
    if (inside) {
        op.committed = true;
        return;
    }
    // Skip optional stops while on the route. Orders, aid and escape still win.
    const optional = job === 'verge' || job === 'post' || (job === 'pickup' && b.hp > b.max * 0.72);
    if (!available(g, b, optional ? 'flank' : job) || b.recover || (b.target && dist(b, b.target) < 4)) return finish();
    if (b.passageTrip) return;
    if (!op.route || op.route.blocked || !g.world.walk[op.route.spot.cell]) {
        if (op.retried) return finish();
        op.retried = !!op.route;
        op.route = detour(g.world, b, op);
        if (!op.route) return finish();
    }
    const plan = op.route;
    if (!plan.settled && dist(b, plan.spot) < 0.65) {
        plan.settled = true;
        op.until = Math.min(op.until, g.time + 3.5);
    }
    // At a cut wall the actual stopping position can have a narrower view
    // than the cell centre. Rise once if the remembered spot is visible high.
    if (plan.settled && !b.target && plan.spot.height < 1.6 &&
        visible(g.world, { x: b.x, y: b.y, z: b.z, height: 1.75 }, op.focus)) plan.spot.height = 1.75;
    return plan;
}
