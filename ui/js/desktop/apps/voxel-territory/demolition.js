import { arena, dist, rank } from './maps.js';
import { clear, field, floorAt, cell, visible } from './world.js';
import { costFor, groundContact } from './devices.js';
import { seconds } from './fieldwork.js';
import { chargeTimes } from './rules.js';
import { fuseSeconds } from './escort.js';
import { firingPosition } from './vantage.js';

// Keep the engineer's shared tool charge for the final demolition. Include
// the approach to the gate and a full recharge, arm and fuse cycle.
export function reserveCharge(g, a) {
    if (g.attack !== a.team || arena(g.mode)) return false;
    if (g.objective.kind === 'demolish') return true;
    const route = g.world.site.route;
    if (!route.slice(g.stage + 1).some(o => o[2] === 'demolish')) return false;
    return g.time >= g.duration * 2 / 3 || g.duration - g.time <= chargeTimes[2] + seconds.bomb + fuseSeconds ||
        (route[g.stage + 1][2] === 'demolish' && g.progress >= 0.65);
}

const inside = (s, p) => Math.abs(p.x - s.x) < s.w / 2 && Math.abs(p.z - s.z) < s.d / 2;
const intact = b => !b.gone && (!b.solids || b.solids.some(v => v[1] < 0.6));

function unsafe(g, a, s, spot) {
    return g.actors.some(b => b !== a && b.team === a.team && (b.hp || b.down > g.time) &&
        b.y >= -0.5 && (inside(s, b) || dist(b, spot) < 4.5)) ||
        g.devices.some(m => m.kind === 'bomb' && m.team === a.team && dist(m, s) < 11);
}

// Deny an overlook before a recently sighted enemy group takes it. Check
// the actual upper floor and firing lane, including smoke and broken walls.
function overlooks(g, s) {
    const o = g.objective, y = s.levels[0];
    if (s.lift.gaps || dist(s, o) > 30 || inside(s, o)) return false;
    for (const k of [-1, 1]) {
        const spot = firingPosition(g.world, s, o, y, k);
        if (spot && visible(g.world, spot, { x: o.x, z: o.z, y: o.y ?? 0, height: 1.7 })) return true;
    }
    return false;
}

// Select a navigable point just inside a load-bearing wall or between
// two legs of a watchtower. Cost fields include the actual entrances.
function footing(g, a, s, sight) {
    const w = g.world, costs = field(w, a);
    let best, score = Infinity;
    for (const part of s.parts) {
        if (part.kind !== (s.tower ? 'pillar' : 'lowerWall') || !intact(part)) continue;
        const side = part.d > part.w || (s.tower && part.z > s.z);
        const nx = side ? Math.sign(part.x - s.x) : 0;
        const nz = side ? 0 : Math.sign(part.z - s.z);
        const x = Math.round(s.tower ? s.x + nx : part.x - nx * 1.15);
        const z = Math.round(s.tower ? s.z + nz : part.z - nz * 1.15);
        const i = cell(x, z), cost = costs[i];
        if (!cost || cost > 27 || Math.abs(w.level[i]) > 0.3 || !inside(s, { x, z }) ||
            !clear(w, x, z) || Math.abs(floorAt(w, x, z)) > 0.26) continue;
        const value = cost + 0.45 * dist(part, sight);
        if (value >= score || unsafe(g, a, s, { x, z })) continue;
        score = value;
        best = { x, z, y: 0, aim: { x: x + nx * 2, z: z + nz * 2 }, part, s,
            until: g.time + 13, life: a.life, stage: g.stage };
    }
    return best;
}

// A frozen sighting must never be retargeted to a new life in the same slot.
const current = (g, c) => c && g.actors[c.id]?.life === c.life && c.life !== undefined;
const credible = (g, plan) => plan.reports.every(c => current(g, c));

export function demolitionGoal(g, a) {
    if (a.launcherOnly || a.perch || a.crossing || a.avoidFire || a.scan || a.shield > g.time ||
        Math.abs(a.y) > 0.5 || a.deviceAt > g.time || a.charge < costFor('bomb', rank(a.xp[2])) ||
        reserveCharge(g, a) || g.duration - g.time < seconds.bomb + fuseSeconds) return;
    const plan = a.demolition;
    if (plan && plan.life === a.life && plan.stage === g.stage && plan.until > g.time && intact(plan.part) &&
        credible(g, plan) && !unsafe(g, a, plan.s, plan)) return plan;
    if (plan && plan.s.claimUntil === plan.until + seconds.bomb) plan.s.claimUntil = 0;
    a.demolition = null;
    if (a.assessAt > g.time) return;
    a.assessAt = g.time + 1.1;
    const contacts = g.contacts?.[a.team];
    if (!contacts) return;
    let best, score = Infinity;
    for (const s of g.world.structures) {
        const d = dist(a, s);
        if (d > 21 || s.claimUntil > g.time) continue;
        // Use the team's last sighting only. A single passer-by on the
        // ground is not enough to justify abandoning the objective.
        let sight, threat, approach;
        const nearby = [];
        for (const c of contacts) {
            if (!current(g, c) || c.y < -0.5 || g.time - c.at > 10) continue;
            if (d <= 12 && dist(c, s) <= 11) {
                nearby.push(c);
                approach = c;
            }
            if (!inside(s, c)) continue;
            if (c.y >= 3 || (!s.tower && sight)) {
                threat = c;
                break;
            }
            sight = c;
        }
        if (!threat && (nearby.length < 2 || !overlooks(g, s))) continue;
        const value = d + (threat ? 0 : 6);
        if (value >= score) continue;
        const goal = footing(g, a, s, threat || approach);
        if (goal) {
            goal.reports = threat ? (threat.y >= 3 ? [threat] : [sight, threat]) : nearby.slice(-2);
            best = goal;
            score = value;
        }
    }
    if (best) {
        best.s.claimUntil = best.until + seconds.bomb;
        return a.demolition = best;
    }
}

export function canSabotage(g, a) {
    const plan = a.demolition;
    if (!plan || plan.life !== a.life || plan.stage !== g.stage || reserveCharge(g, a) ||
        !credible(g, plan) || !intact(plan.part) || dist(a, plan) > 1.1) return false;
    const at = groundContact(g, a);
    return at.clearSpot && inside(plan.s, at) && dist(at, plan.part) < 2.12 && !unsafe(g, a, plan.s, at);
}
