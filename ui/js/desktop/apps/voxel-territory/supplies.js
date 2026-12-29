import { resupply, hasFlame, tankCapacity } from './loadout.js';
import { hold } from './fieldwork.js';
import { rank, dist, clamp } from './maps.js';
import { floorAt, clear, visible, withinReach } from './world.js';
import { insideConvoy, separateConvoy } from './convoy.js';
import { intactPaving, PAVING, streetHeight } from './erosion.js';
import { event, points } from './rules.js';

// Each site has five supply racks, one radio post and two loose first-aid bags.
// Keep the two sides of a rack separate so either slot can refill independently.
const layouts = [
    [
        [-48, 1],
        [-36, -2],
        [-10, -3],
        [8, -1],
        [47, -2],
        [-10, 16],
        [-21, -9],
        [28, 2],
    ],
    [
        [-48, 1],
        [-33, 4],
        [-8, -5],
        [13, -5],
        [47, -2],
        [-11, -19],
        [-19, 12],
        [27, 6],
    ],
    [
        [-48, 1],
        [-32, -8],
        [-14, 5],
        [25, 4],
        [47, -2],
        [-8, -4],
        [-16, -16],
        [30, 4],
    ],
    [
        [-48, 1],
        [-36, 6],
        [-10, 7],
        [10, 9],
        [46, -3],
        [-11, -16],
        [-21, 13],
        [29, 5],
    ],
    [
        [-50, -1],
        [-32, -1],
        [-13, -10],
        [7, -8],
        [47, -2],
        [-8, 9],
        [-17, -6],
        [28, 2],
    ],
    [
        [-48, 1],
        [-38, -3],
        [-10, 9],
        [30, -4],
        [47, -2],
        [-11, -12],
        [-22, 5],
        [29, 5],
    ],
    [
        [-50, 0], [-34, 5], [-29, 14], [16, -7], [47, 10],
        [28, 11], [-32, 7], [32, 7],
    ],
];

export function provisions(index) {
    const sites = layouts[index],
        packs = [];
    const [x, z] = sites[5];
    for (const [i, [x, z]] of sites.entries()) {
        if (i === 5) continue;
        const rack = i < 5;
        for (const kind of rack ? ['health', 'ammo'] : ['health']) {
            packs.push({
                kind,
                x,
                z: rack ? z + (kind === 'health' ? -0.37 : 0.37) : z,
                y: 0,
                height: rack ? 0.82 : 0.24,
                rack,
                station: i,
                ready: 0,
                owner: -1,
            });
        }
    }
    return { packs, post: { x, z, y: 0, height: 1.3, owner: -1, progress: 0, team: -1 } };
}

// Search outwards from the original stand, preferring the side away from
// the impact. Require room to use both slots, not just a solid centre.
function replacement(g, blast, x, z) {
    const w = g.world, direction = Math.atan2(z - blast.z, x - blast.x);
    for (let r = 2.5; r <= 6; r += 0.5) for (let i = 0; i < 16; i++) {
        const angle = direction + (i % 2 ? i + 1 : -i) * Math.PI / 16;
        const u = x + r * Math.cos(angle), v = z + r * Math.sin(angle);
        if (!intactPaving(w, u, v, 0.46, 0.91) || !clear(w, u, v, 0, 0.95) ||
            insideConvoy(w.convoy, u, v, 0, 1, 0.96)) continue;
        const near = p => (p.x - u) ** 2 + (p.z - v) ** 2 < 1.65 ** 2;
        if (near(g.post) || near(g.objective) || Math.hypot(u - w.site.flag[0], v - w.site.flag[1]) < 1.65 ||
            g.packs.some(near) || g.devices.some(near) || w.ladders.some(near) ||
            g.actors.some(a => (a.hp || a.down > g.time) && Math.abs(a.y) < 1.8 && near(a)) ||
            w.site.route.some(([tx, tz]) => (tx - u) ** 2 + (tz - v) ** 2 < 4) ||
            w.debris.some(near) || w.burning.some(near)) continue;
        if (floorAt(w, u, v) === 0 && floorAt(w, u, v + 0.75) === 0 && floorAt(w, u, v - 0.75) === 0)
            return { x: u, z: v };
    }
}

export function settleSupplies(g, blast, first) {
    const w = g.world;
    if (!w.paving) return;
    while (first < w.cuts.length && w.cuts[first][7] !== PAVING) first++;
    if (first === w.cuts.length) return;
    // All cuts of this blast are now present. Move both slots exactly once,
    // retaining individual refill timers and any live bot references.
    for (const p of g.packs) {
        if (!p.rack) {
            if (p.y <= 0) p.y = Math.min(p.y, streetHeight(w, p.x, p.z));
            continue;
        }
        if (p.kind !== 'health') continue;
        const ammo = g.packs.find(q => q.rack && q.station === p.station && q.kind === 'ammo');
        const z = ammo ? (p.z + ammo.z) / 2 : p.z;
        if (intactPaving(w, p.x, z, 0.275, ammo ? 0.735 : 0.365)) continue;
        const spot = replacement(g, blast, p.x, z);
        if (!spot) {
            g.packs = g.packs.filter(q => q !== p && q !== ammo);
            continue;
        }
        p.x = spot.x;
        p.z = spot.z - (ammo ? 0.37 : 0);
        if (ammo) {
            ammo.x = spot.x;
            ammo.z = spot.z + 0.37;
        }
    }
}

export function wants(a, kind) {
    if (!a.hp) return false;
    return kind === 'health'
        ? a.hp < a.max
        : a.reserve < a.capacity ||
              a.syringes < a.limit ||
              a.spare < 24 ||
              (a.role === 0 && (a.shells < 3 || (hasFlame(a) ? a.fuel < tankCapacity : a.rockets < 3)));
}

export function packCost(a) {
    const level = rank(a.xp[a.role]);
    return level >= (a.role === 1 ? 2 : 1) ? 0.15 : 0.25;
}

function completeOrder(g, a, b, acknowledge = true) {
    if (!b.human || !g.order?.ids.includes(a.id)) return;
    if (g.order.code !== (a.role === 1 ? 'medic' : 'supply')) return;
    g.order = null;
    if (acknowledge) event(g, 'radio', b, 'thanks');
}

export function reviveTarget(g, a) {
    let best,
        reach = 2.25;
    const current = a.task?.kind === 'syringe' && a.task.target;
    for (const b of g.actors) {
        if (b.team !== a.team || b.hp || b.shock?.topple || b.down <= g.time || Math.abs(a.y - b.y) > 1) continue;
        // A route reservation alone must not block a nearby rescuer. Only
        // uninterrupted work on this life has priority, including human input.
        const owner = g.actors[b.owner];
        if (owner && owner !== a && owner.hp && !owner.shock?.topple && owner.task?.kind === 'syringe' &&
            owner.task.target === b && owner.task.life === b.life && g.time - owner.task.last <= 0.051) continue;
        const d = dist(a, b);
        if (d < (b === current ? 2.25 : reach) && visible(g.world, a, { ...b, height: 0.45 })) {
            if (b === current) return b;
            best = b;
            reach = d;
        }
    }
    return best;
}

export function revive(g, a) {
    const b = a.hp && a.role === 1 && a.syringes && !a.climbing && !a.vy &&
        a.skillAt <= g.time && reviveTarget(g, a);
    if (!b) {
        if (a.task?.kind === 'syringe') a.task = null;
        return false;
    }
    b.owner = a.id;
    b.reserved = g.time + 0.45;
    if (!hold(g, a, 'syringe', b)) return false;
    // The vehicle can move over a casualty between a fall and a revival.
    // Find room to rise before charging the medic or publishing the pose.
    if (g.world.convoy) {
        const at = { x: b.x, y: b.y, z: b.z, height: 1.18 };
        if (!separateConvoy(g.world, at, clear)) return false;
        b.x = at.x;
        b.z = at.z;
    }
    a.syringes--;
    a.skillAt = g.time + 0.75;
    a.revives++;
    a.assists++;
    g.revived++;
    b.hp = rank(a.xp[1]) >= 3 ? b.base : Math.ceil(b.base / 2);
    b.down = b.respawn = b.reserved = b.crawlAt = 0;
    b.fall = b.shock = null;
    b.hitAt = -5;
    b.headshot = false;
    b.shield = g.time + 2;
    if (!b.human) b.deviceAt = Math.max(b.deviceAt, b.shield);
    b.prone = false;
    b.height = clear(g.world, b.x, b.z, b.y) ? 1.75 : 1.18;
    b.goal = b.way = b.target = b.convoyPath = null;
    b.listen = b.escape = b.grenadeWatch = null;
    b.grenadeUntil = 0;
    b.listenAfter = b.alert = 0;
    b.footPhase = 0.5;
    b.plan = b.pair = b.shelter = b.memory = b.crateStop = null;
    b.peekUntil = b.stanceUntil = 0;
    b.response = b.pain = null;
    b.strideX = b.strideZ = b.headingX = b.headingZ = b.movingUntil = 0;
    b.lookUntil = 0;
    b.review = g.time + 30;
    b.dealt = b.taken = b.frag = false;
    // Never queue a team-wide voice line for bot-to-bot revivals.
    event(g, 'action', b, 'revive');
    if ((a.human || b.human) && !(g.reviveRadioAt > g.time)) {
        event(g, 'radio', a, 'revived');
        g.reviveRadioAt = g.time + 35;
    }
    points(g, a, 4);
    completeOrder(g, a, b, false);
    return true;
}

export function dropPack(g, a, recipient) {
    if (!a.hp || (a.role !== 1 && a.role !== 3) || a.charge < 0.5 || a.skillAt > g.time) return false;
    const kind = a.role === 1 ? 'health' : 'ammo';
    const self = recipient === a;
    const aim = recipient && !self ? Math.atan2(recipient.z - a.z, recipient.x - a.x) : a.yaw;
    const distance = recipient ? Math.min(3, dist(a, recipient)) : clamp(1.95 + 1.5 * a.pitch, 0.42, 3);
    const origin = { x: a.x, z: a.z, y: a.y + a.height * 0.64 };
    const pack = {
        kind,
        x: a.x,
        z: a.z,
        y: floorAt(g.world, a.x, a.z, a.y),
        height: 0.24,
        origin,
        owner: a.id,
        born: g.time,
        ready: g.time + 0.34,
        expires: g.time + 30,
        amount: kind === 'health' ? 20 : rank(a.xp[3]) >= 1 ? 72 : 36,
    };
    // Sweep from the carrier so a pack cannot appear behind a wall or on a roof.
    const steps = Math.ceil(distance / 0.18);
    for (let i = 1; i <= steps; i++) {
        const d = (i * distance) / steps,
            x = a.x + Math.cos(aim) * d,
            z = a.z + Math.sin(aim) * d;
        const y = floorAt(g.world, x, z, pack.y);
        if (!clear(g.world, x, z, y, 0.24, 0.46) || y > pack.y + 0.32) break;
        Object.assign(pack, { x, y, z });
    }
    g.packs.push(pack);
    a.charge -= packCost(a);
    a.skillAt = g.time + 0.85;
    event(g, 'skill', a, kind);
    return true;
}

export function supplyAlly(g, a) {
    if (a.role === 1 && (revive(g, a) || a.task)) return true;
    if (a.charge < 0.5 || a.skillAt > g.time) return false;
    const kind = a.role === 1 ? 'health' : 'ammo';
    let best,
        score = 0;
    for (const b of g.actors) {
        if (b.team !== a.team || !wants(b, kind) || Math.abs(a.y - b.y) > 1 || dist(a, b) > 3.1) continue;
        const requested = b.human && g.order?.ids.includes(a.id);
        const need = kind === 'health' ? b.max - b.hp : b.capacity - b.reserve;
        if (!requested && need < (kind === 'health' ? 18 : 32) && !(b.role === 1 && !b.syringes)) continue;
        const value = need + (requested ? 200 : 0) - (b === a ? 15 : 0);
        if (value > score && visible(g.world, a, b)) {
            score = value;
            best = b;
        }
    }
    if (!best || g.packs.some((p) => p.kind === kind && (p.owner >= 0 || p.ready <= g.time) && dist(p, best) < 1.1))
        return false;
    return dropPack(g, a, best);
}

export const pickupRange = 1.18, reachRange = 2.15;

export function reachablePack(world, a, p, range = reachRange) {
    return Math.abs(a.y - p.y) <= 0.88 && (a.x - p.x) ** 2 + (a.z - p.z) ** 2 < range ** 2 && withinReach(world, a, p);
}

export function collect(g) {
    for (let i = g.packs.length - 1; i >= 0; i--) {
        const p = g.packs[i];
        if (p.expires <= g.time) {
            g.packs.splice(i, 1);
            continue;
        }
        if (p.ready > g.time) continue;
        let found,
            best = reachRange ** 2;
        for (const a of g.actors) {
            const dx = a.x - p.x,
                dz = a.z - p.z,
                d = dx * dx + dz * dz;
            if (d >= best || !wants(a, p.kind) || a.pickupAt > g.time) continue;
            const reach = a.human && a.reachUntil >= g.time && !a.mounted && !a.task;
            if (p.owner === a.id && g.time - p.born < 0.6) continue;
            if (!reachablePack(g.world, a, p, reach ? reachRange : pickupRange)) continue;
            found = a;
            best = d;
        }
        if (!found) continue;
        const a = found,
            owner = p.formerOwner ?? g.actors[p.owner];
        const before = a.hp,
            stock = a.reserve,
            spare = a.spare,
            syringes = a.syringes;
        if (p.kind === 'health') a.hp = Math.min(a.max, a.hp + 20);
        else {
            resupply(a, p);
        }
        a.pickupAt = g.time + 0.18;
        const primaryGain = a.reserve - stock, pistolGain = a.spare - spare;
        const ammo = a.slot === 2 ? pistolGain || primaryGain : primaryGain || pistolGain;
        a.received = { time: g.time, hp: a.hp - before, ammo, syringes: a.syringes - syringes };
        event(g, 'pickup', a, p.kind);
        if (owner) {
            if (owner.team === a.team && owner !== a) {
                owner.assists++;
                points(g, owner, 1, p.kind === 'health' ? 1 : 3);
                completeOrder(g, owner, a);
            }
            g.packs.splice(i, 1);
        } else p.ready = g.time + (p.rack ? 8 : 18);
    }
}

export function postTick(g, dt) {
    const p = g.post;
    let team = -1,
        worker = null;
    for (const a of g.actors) {
        if (!a.hp || !a.using || Math.abs(a.y) > 1 || dist(a, p) > 2.6) continue;
        if (a.role !== 2 && !(p.owner !== -1 && a.role === 4)) continue;
        if (!withinReach(g.world, a, p)) continue;
        if (worker && a.team !== team) return;
        team = a.team;
        worker = a;
    }
    // Active defenders contest sabotage, but cannot dismantle their own post.
    if (!worker || team === p.owner || (p.team !== team && p.progress > 0)) {
        p.progress = Math.max(0, p.progress - dt * 0.25);
        return;
    }
    p.team = team;
    p.progress += dt / (p.owner < 0 ? 4 : 3);
    if (p.progress >= 1) {
        p.progress = 0;
        p.owner = p.owner === -1 ? team : -1;
        points(g, worker, 5);
        event(g, 'radio', worker, 'done');
    }
}
