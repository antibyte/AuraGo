import { dist } from './maps.js';
import { streetHeight } from './erosion.js';
import { clear, floorAt, nearest, onStreet, point, trace, visible } from './world.js';

// Partners share a turn and a last sighting, never a live enemy reference.
// Arrival hands the next move to the other bot. A blocked route has a deadline.
function partner(g, a) {
    const pair = a.pair;
    if (!pair) return;
    const b = g.actors[pair.ids[0] === a.id ? pair.ids[1] : pair.ids[0]];
    if (b.pair === pair && b.hp && pair.stage === g.stage && dist(a, b) < 14 && Math.abs(a.y - b.y) < 1)
        return b;
    a.pair = null;
}

function coordinate(g, a, contact) {
    let b = partner(g, a);
    if (!b && contact) {
        let range = 10;
        for (const peer of g.actors) {
            if (peer === a || peer.team !== a.team || !peer.hp || peer.human || peer.pair ||
                peer.plan?.kind === 'sentry' || peer.crossing || peer.perch || peer.avoidFire ||
                g.flanks?.[a.team]?.support === peer.id || g.flanks?.[a.team]?.runner === peer.id ||
                Math.abs(peer.y - a.y) > 0.5 || !['work', 'guard', 'patrol', 'flag'].includes(peer.job)) continue;
            const d = dist(a, peer);
            if (d < range) {
                range = d;
                b = peer;
            }
        }
        if (b) {
            // The first observer covers the other bot's approach.
            a.pair = b.pair = { ids: [a.id, b.id], lead: b.id, since: g.time, stage: g.stage };
        }
    }
    if (!b) return contact;
    const pair = a.pair;
    if (!contact && b.lookUntil > g.time && b.memory?.seen) contact = b.memory;
    if (!contact) {
        b.pair = a.pair = null;
        return;
    }
    const lead = g.actors[pair.lead];
    const elapsed = g.time - pair.since;
    if (elapsed > 3.2 || (elapsed > 1.65 && lead.plan?.settled)) {
        pair.lead = lead === a ? b.id : a.id;
        pair.since = g.time;
    }
    return contact;
}

// Test the actual geometry towards the remembered position. A nearby wall
// counts only if it still screens a lower body or a reachable crouching spot.
function blocks(w, p, focus, h) {
    const x = focus.x - p.x, z = focus.z - p.z, y = focus.y + 0.9 * focus.height - p.y - h;
    const d = Math.sqrt(x * x + y * y + z * z) || 1;
    const reach = Math.min(d, 2.25);
    return trace(w, p.x, p.y + h, p.z, x / d, y / d, z / d, reach) < reach;
}

export function cover(w, p, focus) {
    if (blocks(w, p, focus, 1)) return p;
    const low = blocks(w, p, focus, 0.48);
    for (const cell of w.links[p.cell]) {
        if (w.level[cell] !== w.level[p.cell]) continue;
        const side = { ...point(cell), y: w.level[cell], cell };
        if (w.paving && !side.y) side.y = streetHeight(w, side.x, side.z);
        if (blocks(w, side, focus, 1)) return side;
    }
    return low ? p : null;
}

function canLie(w, p, focus) {
    const d = dist(focus, p);
    if (d < 5 || !visible(w, { ...p, height: 0.68 }, focus)) return false;
    for (const step of [-0.88, 0.72]) {
        const x = p.x + (focus.x - p.x) * step / d, z = p.z + (focus.z - p.z) * step / d;
        if (!clear(w, x, z, p.y, 0.32, 0.68) || Math.abs(floorAt(w, x, z, p.y) - p.y) > 0.15) return false;
    }
    return true;
}

// Walk a bounded neighbourhood on the current floor. Reserve different
// positions, favour nearby cover and keep the next move on the mission route.
function position(g, a, goal, focus, kind, work) {
    const w = g.world;
    const sentry = kind === 'sentry', advance = kind === 'advance';
    const start = nearest(w, a.x, a.z, a.y);
    const cells = new Map([[start, null]]);
    const reserved = [];
    for (const b of g.actors)
        if (b !== a && b.team === a.team && b.hp && b.plan && b.plan.until > g.time)
            reserved.push(b.plan.spot);
    const range = dist(a, goal), gap = dist(a, focus);
    const capture = work && dist(a, g.objective) < 9;
    const leave = advance && range > 4 && a.plan?.settled && a.plan.hide;
    let depth = advance ? 7 : 6;
    let best = -Infinity, choice;
    let layer = 0, end = 1, index = 0;
    for (const cell of cells.keys()) {
        if (index++ === end) {
            layer++;
            end = cells.size;
            // A missing corner can leave the whole neighbourhood exposed.
            if (layer === 6 && kind === 'hold' && !choice?.hide && (w.paving || w.rubble.length)) depth = 9;
        }
        if (layer < depth)
            for (const to of w.links[cell]) if (w.level[to] === 0 && !cells.has(to)) cells.set(to, cell);
        const p = { ...point(cell), cell, y: 0, height: 1.15 };
        // Cross a crater but choose a stable position outside its lip.
        if (w.paving && streetHeight(w, p.x, p.z) < 0) continue;
        const distance = dist(p, focus);
        const gain = range - dist(p, goal);
        if (sentry && (distance < 5 || distance > 14)) continue;
        if (!sentry && (distance < Math.min(5, gap) - 0.2 || gain < -4)) continue;
        let score = (advance ? 1.1 : 0.28) * gain - (advance ? 0.25 : 0.72) * layer;
        // A safe corner wins ties, but repeatedly choosing the same corner
        // on the moving turn can strand both partners for an entire round.
        if (advance && range > 4 && gain < 1.3) score -= leave ? 13 : 3;
        if (capture && dist(p, g.objective) < 4.1) score += advance || dist(a, g.objective) < 4.5 ? 6 : 2;
        if (!sentry && gap < 6) score += Math.min(3, distance - gap);
        if (score + 12 <= best || reserved.some(other => (p.x - other.x) ** 2 + (p.z - other.z) ** 2 < 2)) continue;
        // Interior cells in open streets have no neighbouring wall edge.
        const edge = w.links[cell].length < 8 || w.links[cell].some(i => w.links[i].length < 8);
        if (!edge && (sentry || score <= best)) continue;
        if (!sentry && !visible(w, p, focus)) {
            p.height = 1.75;
            if (!visible(w, p, focus)) continue;
            score -= 0.45;
        }
        const hide = edge ? cover(w, p, focus) : null;
        if (sentry && (!hide || !canLie(w, p, focus))) continue;
        if (hide) score += 12;
        if (score > best) {
            best = score;
            choice = { spot: p, hide };
        }
    }
    if (!choice) return;
    // Reuse the short path found above instead of building a full map field
    // for every temporary position. Fall back to the navigator after a detour.
    const path = [];
    for (let i = choice.spot.cell; i !== start; i = cells.get(i)) path.push(i);
    return { ...choice, path };
}

export function approachStep(w, a, goal) {
    const p = a.plan;
    if (!p || goal !== a.goal || p.spot.x !== goal.x || p.spot.z !== goal.z) return;
    const here = nearest(w, a.x, a.z, a.y);
    if (here === p.spot.cell) return p.spot;
    if (p.path.at(-1) === here) p.path.pop();
    const next = p.path.at(-1);
    if (w.links[here].includes(next)) return { ...point(next), y: w.level[next] };
    if (p.kind === 'flank') {
        p.blocked = true;
        return { ...point(here), y: w.level[here] };
    }
}

function sentryPost(g, a, job, contact) {
    const old = a.plan;
    const o = g.objective;
    if (old?.kind === 'sentry') {
        const aim = contact || old.focus;
        const at = a.prone ? a : old.spot;
        if (old.stage === g.stage && old.until > g.time && dist(o, old.spot) < 15 &&
            dist(a, aim) >= 5 && canLie(g.world, at, aim) && cover(g.world, old.spot, aim)) {
            old.focus = aim;
            return old;
        }
        a.postAfter = g.time + 8;
    }
    if (a.postAfter > g.time || a.role !== 0 || !['guard', 'work', 'patrol'].includes(job) ||
        dist(a, o) > 14 || (job === 'work' && dist(a, o) < 4.5) || (contact && dist(a, contact) < 7)) return;
    if (g.actors.some(b => b !== a && b.hp && b.team === a.team && (b.plan?.kind === 'sentry' || (!b.human && b.prone)))) return;
    a.postAfter = g.time + 2;
    const focus = contact || { x: o.x, z: o.z, y: 0, height: 1.65 };
    const post = position(g, a, o, focus, 'sentry');
    if (post) return { ...post, kind: 'sentry', focus, stage: g.stage, until: g.time + 9 + a.prefer * 3 };
}

export function teamGoal(g, a, job, goal) {
    // Urgent tasks, rescues, ladders and hazard avoidance always take priority.
    const urgent = job === 'assist' && (goal.down || dist(a, goal) < 5);
    if (urgent || !['work', 'guard', 'patrol', 'flag', 'assist', 'pickup'].includes(job) ||
        !onStreet(g.world, a) || (a.vy && a.y >= 0) || a.crossing || a.perch || a.avoidFire || a.recover ||
        a.disguise > g.time || (job === 'pickup' && (dist(a, goal) < 4 || a.hp < 32)) ||
        (job === 'work' && a.role === 2 && g.objective.kind === 'build')) {
        a.plan = a.pair = null;
        return goal;
    }
    const sighting = a.lookUntil > g.time && a.memory?.seen ? a.memory : null;
    const sentry = a.hp > a.max * 0.55 && !a.reload && sentryPost(g, a, job, sighting);
    if (sentry) {
        a.pair = null;
        a.plan = sentry;
        return sentry.spot;
    }
    const op = g.flanks?.[a.team];
    const covering = op?.support === a.id;
    const focus = covering ? sighting || (g.time - op.seen < 3.5 && op.focus) : coordinate(g, a, sighting);
    if (!focus) {
        a.plan = null;
        return goal;
    }
    let plan = a.plan;
    if (covering && plan?.hide && plan.settled) {
        plan.kind = 'hold';
        plan.turn = undefined;
        plan.until = g.time + 0.6;
    }
    const turn = a.pair?.since;
    if (!plan || plan.kind === 'flank' || plan.kind === 'sentry' || plan.turn !== turn || plan.stage !== g.stage ||
        plan.until <= g.time || !g.world.walk[plan.spot.cell] || streetHeight(g.world, plan.spot.x, plan.spot.z) < 0 ||
        (plan.settled && plan.hide && !blocks(g.world, plan.hide, focus, plan.spot === plan.hide ? 0.48 : 1))) {
        const move = a.pair ? a.pair.lead === a.id : plan?.kind === 'hold';
        const kind = !covering && move && !a.reload && a.hp > a.max * 0.4 ? 'advance' : 'hold';
        const next = position(g, a, goal, focus, kind, job === 'work');
        if (!next) {
            a.plan = null;
            return goal;
        }
        plan = a.plan = { ...next, kind, turn, stage: g.stage, until: g.time + (a.pair ? 3.5 : 2 + a.tempo * 0.6) };
    }
    plan.focus = focus;
    if (dist(a, plan.spot) < 0.55) plan.settled = true;
    if (plan.hide && (a.reload || g.time - a.hitAt < 0.8)) {
        plan.duckUntil = g.time + 0.4;
    }
    // Let the partner get set before leaving an existing position. Never
    // wait out in the open or block the pair indefinitely on a failed path.
    if (plan.kind === 'advance' && a.pair && g.time - turn < 1.1 && !partner(g, a)?.plan?.settled &&
        cover(g.world, { x: a.x, y: a.y, z: a.z, cell: nearest(g.world, a.x, a.z) }, focus)) {
        plan.waiting = true;
        return a;
    }
    plan.waiting = false;
    return plan.duckUntil > g.time ? plan.hide : plan.spot;
}

export function posture(g, a) {
    const p = a.plan;
    // Use a wider exit radius so a neighbour's separation step cannot
    // repeatedly take a settled crouching bot out of cover and back.
    const margin = a.height === 1.15 && p?.settled ? 0.96 : 0.65;
    if (!p || a.recover || a.crossing || a.avoidFire || !onStreet(g.world, a) || a.vy || dist(a, a.goal) > margin) return 1.75;
    if (p.kind === 'sentry') {
        if (a.prone || (a.speed === 0 && canLie(g.world, a, p.focus))) return 0.68;
        return 1.15;
    }
    return p.waiting || p.duckUntil > g.time ? 1.15 : p.spot.height;
}
