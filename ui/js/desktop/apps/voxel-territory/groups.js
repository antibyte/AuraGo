import { dist } from './maps.js';
import { onStreet } from './world.js';
import { REVIVE_TIME } from './rules.js';

// Compare only equally short next steps. A new lane cannot turn a route
// around, interrupt a rescue or make a bot oscillate at a narrow exit.
export function routePreference(g, a) {
    if (a.plan || a.recover || !onStreet(g.world, a) ||
        !['work', 'guard', 'patrol', 'flag'].includes(a.job)) return;
    let nearby;
    for (const b of g.actors) {
        if (b === a || b.team !== a.team || Math.abs(b.y - a.y) > 0.6 ||
            Math.abs(b.x - a.x) > 5 || Math.abs(b.z - a.z) > 5) continue;
        if (b.hp) {
            if (dist(a, b) > 2.8) continue;
            const p = b.way || b;
            (nearby ??= []).push({ x: p.x, z: p.z, range: 2.6, weight: 0.66 });
        } else if (b.down > g.time + REVIVE_TIME - 5) {
            (nearby ??= []).push({ x: b.x, z: b.z, range: 18, weight: 0.24 });
        }
    }
    if (!nearby) return;
    // Keep an individual preference for close alternatives for a whole
    // life. No extra random draws, even on a crowded 32-actor simulation tick.
    const bias = Math.sin(a.seed * 53 + a.life * 2.4) * 0.26;
    return p => {
        let cost = (p.z - a.z) * bias;
        for (const b of nearby) {
            const d2 = (p.x - b.x) ** 2 + (p.z - b.z) ** 2;
            if (d2 < b.range) cost += (b.range - d2) * b.weight;
        }
        return cost;
    };
}

// Small, temporary groups share a movement turn and observations, never a
// target. Membership lives on the actors, so simultaneous groups can work
// on different parts of the map without a global team controller.
function available(g, a) {
    const op = g.flanks[a.team];
    return a.hp > 0 && !a.human && !a.prone && !a.perch && !a.passageTrip &&
        !a.escape && !a.avoidFire && !a.recover && !a.crossing && !a.shock &&
        !a.response && !a.climbing && !a.using && a.disguise <= g.time &&
        op?.support !== a.id && op?.runner !== a.id && !g.order?.ids.includes(a.id) &&
        a.plan?.kind !== 'sentry' && onStreet(g.world, a);
}

function recruit(g, a, focus, other) {
    let best, cost = Infinity;
    for (const b of g.actors) {
        if (b.team !== a.team || b === a || b.pair || !b.hp || b.hp < b.max * 0.42 ||
            !['work', 'guard', 'patrol', 'flag'].includes(b.job) ||
            Math.abs(b.y - a.y) > 0.5 || !available(g, b)) continue;
        const d = dist(a, b);
        if (d >= (other ? 8 : 10) || (other && dist(b, other) > 11)) continue;
        // Don't pull someone away from a separate encounter. Character
        // preferences are seeded once per match and stay stable between ticks.
        const watching = b.memory?.seen && b.lookUntil > g.time;
        if (watching && dist(focus, b.memory) > 10) continue;
        const price = d + (b.reload ? 3 : 0) + (g.time - b.hitAt < 1 ? 2 : 0) +
            (b.role === a.role ? 0.9 : 0) + (b.plan?.settled ? 1 : 0) - b.tempo - b.prefer;
        if (price < cost) {
            cost = price;
            best = b;
        }
    }
    return best;
}

function dissolve(g, group) {
    for (const id of group.ids) {
        const b = g.actors[id];
        if (b.pair === group) b.pair = null;
    }
}

function startTurn(group, next, time) {
    group.lead = next.id;
    group.since = time;
    // Keep a turn long enough for the walk animation to finish. Timing
    // varies between actors, not from one decision tick to the next.
    group.settle = 1.4 + (1 - next.tempo) * 0.5;
    group.timeout = 2.85 + next.prefer * 0.55;
}

function passTurn(g, group) {
    const ids = group.ids, index = ids.indexOf(group.lead);
    let next, score = -Infinity;
    for (let i = 1; i <= ids.length; i++) {
        const b = g.actors[ids[(index + i) % ids.length]];
        if (b.id === group.lead) continue;
        const value = b.hp / b.max + b.tempo * 0.45 + (b.plan?.settled ? 0.6 : 0)
            - (b.reload ? 3 : 0) - (g.time - b.hitAt < 0.85 ? 1.4 : 0) - i * 0.75;
        if (value > score) {
            next = b;
            score = value;
        }
    }
    startTurn(group, next, g.time);
}

function regroup(g, a, group, focus) {
    const other = g.actors[group.ids[0] === a.id ? group.ids[1] : group.ids[0]];
    const pressure = g.time - Math.max(a.hitAt, other.hitAt) < 1.8 ||
        (g.objective.contested && dist(a, g.objective) < 10) ||
        (other.lookUntil > g.time && other.memory?.seen && other.memory.id !== focus.id) ||
        g.actors.some(b => b.team === a.team && b.down > g.time && Math.abs(a.y - b.y) < 1 && dist(a, b) < 7);
    if (!pressure) return;
    const third = recruit(g, a, focus, other);
    if (!third) return;
    group.ids.push(third.id);
    third.pair = group;
}

export function coordinate(g, a, sighting) {
    let group = a.pair;
    if (!available(g, a)) {
        a.pair = null;
        return sighting;
    }
    if (group) {
        // A missing third member must not erase the other two's work.
        for (let i = group.ids.length - 1; i >= 0; i--) {
            const b = g.actors[group.ids[i]];
            if (b === a || (b.pair === group && available(g, b) &&
                dist(a, b) < 14 && Math.abs(a.y - b.y) < 1)) continue;
            if (b.pair === group) b.pair = null;
            group.ids.splice(i, 1);
            group.check = g.time + 0.8;
        }
        if (group.stage !== g.stage || group.ids.length < 2) {
            dissolve(g, group);
            group = null;
        }
    }
    if (!group && sighting) {
        const b = recruit(g, a, sighting);
        if (!b) return sighting;
        group = a.pair = b.pair = { ids: [a.id, b.id], stage: g.stage, check: g.time };
        startTurn(group, b, g.time);
    }
    if (!group) return sighting;
    let report;
    for (const id of group.ids) {
        const b = g.actors[id];
        if (b.lookUntil > g.time && b.memory?.seen && (!report || b.memory.at > report.at)) report = b.memory;
        // Record where the team ran into trouble, never the hidden source.
        if (g.time - b.hitAt < 0.5 && b.hitAt > (group.danger?.at ?? -Infinity))
            group.danger = { x: b.x, z: b.z, at: b.hitAt };
    }
    const focus = sighting || report;
    if (!focus) {
        dissolve(g, group);
        return;
    }
    if (group.ids.length === 2 && g.time >= group.check) {
        group.check = g.time + 0.42;
        regroup(g, a, group, focus);
    }
    const lead = g.actors[group.lead];
    const elapsed = g.time - group.since;
    if (lead.pair !== group || elapsed > group.timeout ||
        (elapsed > group.settle && lead.plan?.settled) ||
        (elapsed > 0.75 && (lead.reload || lead.hp < lead.max * 0.42 || lead.stuck)))
        passTurn(g, group);
    return focus;
}

export function partnerReady(g, a) {
    return a.pair.ids.some(id => {
        const b = g.actors[id];
        return b !== a && b.hp && b.pair === a.pair && b.plan?.settled && !b.reload;
    });
}
