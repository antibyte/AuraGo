import { ignite } from './heat.js';
import { chipAt, breach } from './erosion.js';
import { rank, clamp, dist } from './maps.js';
import { event, points, suffer, SENSE } from './rules.js';
import { gear } from './loadout.js';
import { floorAt, rebuild, visible, trace, clear, withinReach } from './world.js';

export const mineLimit = 10;
export const mineCount = (g, team) => g.devices.filter((m) => m.kind === 'mine' && m.team === team).length;
export const personal = (a, m) => rank(a.xp[SENSE]) >= 4 && dist(a, m) < 4 && Math.abs(a.y - m.y) < 1.25;
export const known = (a, m) => a.team === m.team || m.marked || personal(a, m);
const effects = {
    grenade: [4.8, 104],
    launcher: [6, 150],
    bomb: [7, 155],
    satchel: [5.6, 130],
    support: [5.2, 110],
    mine: [3.35, 126],
};
const costs = { mine: 0.5, bomb: 1, satchel: 0.75, launcher: 1, grenade: 0, smoke: 0.5, support: 1 };
export const costFor = (item, level) => costs[item] * (level >= 3 ? 0.75 : 1);
const pocket = (g, a, kind) => g.devices.find((m) => m.owner === a.id && m.kind === kind);
function endpoint(w, p, x, y, z) {
    const dx = x - p.x,
        dy = y - p.y,
        dz = z - p.z;
    const d = Math.hypot(dx, dy, dz);
    return d < 0.05 || trace(w, p.x, p.y, p.z, dx / d, dy / d, dz / d, d) >= d - 0.04;
}

// Resolve cover before changing connectivity. Every observer sees the same
// world revision, even when a single effect removes several voxel sections.
export function blast(g, p) {
    const w = g.world,
        owner = g.actors[p.owner];
    const [range, power] = effects[p.kind];
    // Resolve the event before casualties, then attach the actual cuts and hit positions.
    const masonry = p.kind === 'launcher' ? { first: w.cuts.length } : null;
    const strikes = [];
    event(g, 'blast', owner, p.kind, { x: p.x, y: p.y, z: p.z, radius: range, masonry, strikes });
    for (const b of g.actors) {
        if (!b.hp || b.shield > g.time || (b !== owner && !g.friendly && b.team === p.team)) continue;
        const y = b.y + b.height * 0.48;
        const d = Math.hypot(b.x - p.x, b.z - p.z, y - p.y);
        if (d > range || !endpoint(w, p, b.x, y, b.z)) continue;
        const loss = power * clamp((range - d) / (range - 1), 0, 1);
        const before = b.hp;
        suffer(g, b, owner, loss, false, p);
        if (b.hp < before) strikes.push({ x: b.x, y, z: b.z, id: b.id });
    }
    if (p.kind === 'mine') return;
    const destroyed = [];
    for (const b of w.fragile) {
        if (b.gone || (p.kind === 'grenade' && b.kind === 'panel')) continue;
        const x = clamp(p.x, b.x0, b.x1),
            z = clamp(p.z, b.z0, b.z1),
            y = clamp(p.y, b.y, b.y + b.h);
        if (Math.hypot(x - p.x, z - p.z, y - p.y) > range * 0.65 || !endpoint(w, p, x, y, z)) continue;
        destroyed.push(b);
    }
    const opened = breach(w, p);
    if (masonry) {
        masonry.end = w.cuts.length;
        masonry.panels = destroyed.filter((b) => b.kind === 'panel').map((b) => b.id);
    }
    breakCover(g, destroyed, opened);
}

function breakCover(g, destroyed, opened = false) {
    if (!destroyed.length && !opened) return;
    const w = g.world;
    for (const b of destroyed) {
        b.gone = true;
        w.broken.push(b.id);
        ignite(w, b, g.time);
    }
    rebuild(w);
    for (const b of g.actors) b.way = null;
}
// Only geometry that stopped the shot takes wear. The render event carries a
// surface normal and an optional cover ID so a later breach can erase its marks.
export function impactCover(g, hit, contact, dx, dy, dz, power) {
    const b = hit.box;
    const wall = b && hit.distance === hit.range;
    // A stationary decal would float in mid-air when the wagon moves.
    if (wall && b.kind === 'convoy') return contact;
    const axis = wall ? hit.axis : 1;
    const facing = -Math.sign([dx, dy, dz][axis]) || 1;
    const surface = wall ? b.kind : 'floor';
    const mark = { surface, axis, facing, cut: chipAt(g.world, wall ? b : null, contact, axis, facing) };
    if (wall && b.id !== undefined) {
        mark.cover = b.id;
        const strength = b.kind === 'panel' ? 530 : b.kind === 'crate' ? 215 : 125;
        b.wear += power;
        mark.wear = Math.min(1, b.wear / strength);
        if (b.wear >= strength) breakCover(g, [b]);
    }
    return Object.assign(contact, mark);
}
function takedown(g, a) {
    const device = pocket(g, a, 'satchel');
    if (!device) return false;
    device.until = g.time;
    a.releaseFire = true;
    a.next = g.time + 0.4;
    return true;
}
export function activate(g, a, item = gear(a)) {
    if (a.next > g.time || a.reload || a.hp <= 0 || a.lean || !Object.hasOwn(costs, item)) return false;
    if (item === 'satchel' && takedown(g, a)) return true;
    const cost = costFor(item, rank(a.xp[a.role]));
    if (a.charge < cost || (item === 'grenade' && !a.grenades) || (item === 'launcher' && !a.rockets)) return false;
    const w = g.world,
        dx = Math.cos(a.yaw),
        dz = Math.sin(a.yaw);
    const p = { owner: a.id, team: a.team, kind: item, x: a.x, z: a.z, y: a.y + 0.11, height: 0.21 };
    if (['mine', 'bomb', 'satchel'].includes(item)) {
        if (a.vy || (item === 'mine' && mineCount(g, a.team) >= mineLimit)) return false;
        const d = Math.min(0.94, trace(w, p.x, p.y, p.z, dx, 0, dz, 1.18) - 0.22);
        p.x += dx * Math.max(0, d);
        p.z += dz * Math.max(0, d);
        p.y = floorAt(w, p.x, p.z, a.y) + 0.11;
        if (
            Math.abs(p.y - a.y) > 0.39 ||
            !clear(w, p.x, p.z, p.y, 0.17, 0.1) ||
            g.devices.some((m) => m.team === a.team && dist(p, m) < 1 && Math.abs(p.y - m.y) < 0.7)
        )
            return false;
        p.live = g.time + 1.4;
        p.until = item === 'bomb' ? g.time + 5 : Infinity;
        p.marked = false;
        g.devices.push(p);
    } else {
        velocity(p, a, item, a.pitch, g.time);
        g.shells.push(p);
        if (item === 'grenade') a.grenades--;
        if (item === 'launcher') a.rockets--;
    }
    a.next = g.time + 0.72;
    a.releaseFire = true;
    a.shield = a.disguise = 0;
    a.charge = Math.max(0, a.charge - cost);
    event(g, item === 'launcher' ? 'launch' : 'skill', a, item);
    if (a.human && item !== 'satchel' && item !== 'mine') a.slot = 3;
    return true;
}
function velocity(p, a, item, pitch, time) {
    const speed = item === 'launcher' ? 46 : 16;
    p.y = a.y + a.height * 0.9;
    p.vx = Math.cos(a.yaw) * speed * Math.cos(pitch);
    p.vz = Math.sin(a.yaw) * speed * Math.cos(pitch);
    p.vy = Math.sin(pitch) * speed + (item === 'launcher' ? 0 : 3.1);
    p.until = time + 3;
}

// Test a proposed action on a private copy using the actual game collisions.
// Never create an effect, consume inventory or draw match randomness here.
export function previewLanding(g, a, kind, pitch) {
    const p = { x: a.x, z: a.z, kind, owner: a.id };
    velocity(p, a, kind, pitch, g.time);
    for (let i = 0; i < 90; i++) {
        if (advance(g, p, 1 / 30, true)) return p.landed ? p : null;
    }
    return null;
}
function land(g, p) {
    if (p.kind === 'smoke') {
        g.world.smoke.push({ x: p.x, y: p.y + 1.2, z: p.z, born: g.time, until: g.time + 10, radius: 0.4 });
    } else if (p.kind === 'support') {
        if (trace(g.world, p.x, p.y, p.z, 0, 1, 0, 30) < 30) return;
        for (const [i, x] of [-3, 0, 3].entries()) {
            const y = 25 - trace(g.world, p.x + x, 25, p.z, 0, -1, 0, 25) + 0.2;
            g.devices.push({
                x: p.x + x,
                y,
                z: p.z,
                owner: p.owner,
                kind: p.kind,
                team: p.team,
                until: g.time + 2 + i * 0.45,
            });
        }
    } else blast(g, p);
}
function advance(g, p, dt, preview = false) {
    if (p.kind !== 'launcher') p.vy -= 17 * dt;
    const v = Math.hypot(p.vx, p.vy, p.vz) || 0.001,
        dx = p.vx / v,
        dy = p.vy / v,
        dz = p.vz / v;
    let d = trace(g.world, p.x, p.y, p.z, dx, dy, dz, v * dt);
    if (p.kind === 'launcher') {
        for (const b of g.actors) {
            if (!b.hp || b.id === p.owner) continue;
            const x = b.x - p.x,
                z = b.z - p.z,
                y = b.y + b.height * 0.5 - p.y;
            const t = clamp(x * dx + z * dz + y * dy, 0, d);
            if ((x - dx * t) ** 2 + (z - dz * t) ** 2 + ((y - dy * t) * 0.55) ** 2 < 0.44 ** 2)
                d = Math.max(0, t - 0.05);
        }
    }
    const hit = d < v * dt;
    if (hit) d = Math.max(0, d - 0.07);
    p.x += dx * d;
    p.z += dz * d;
    p.y += dy * d;
    if (Math.abs(p.x) > 60 || Math.abs(p.z) > 40) return true;
    if (hit || p.until <= g.time) {
        if (preview) p.landed = true;
        else land(g, p);
        return true;
    }
    return false;
}

// Scan only what lies inside the binocular view. An unconfirmed contact
// never reaches another player's snapshot or the squad's route choices.
function inspect(g, a, dt) {
    const engineer = a.role === 2 && (a.human ? a.slot === 5 && a.using : !a.target);
    const scout = a.role === 4 && (a.human ? a.slot === 7 : !a.target);
    let at = null,
        score = Infinity;
    if (engineer || scout) {
        for (const m of g.devices) {
            if (m.team === a.team || m.kind === 'support') continue;
            const d = dist(m, a);
            if (engineer) {
                if (d > 1.8 || Math.abs(m.y - a.y) > 0.9 || (m.kind === 'mine' && !known(a, m))) continue;
            } else {
                if (m.marked || m.kind !== 'mine' || d > 42) continue;
                const f = (m.x - a.x) * Math.cos(a.yaw) + (m.z - a.z) * Math.sin(a.yaw);
                const y = m.y - a.y - a.height * 0.9;
                if (a.human ? f * Math.cos(a.pitch) + y * Math.sin(a.pitch) < Math.hypot(d, y) * 0.988 : f < d * 0.775)
                    continue;
            }
            if (d < score && visible(g.world, a, m)) {
                at = m;
                score = d;
            }
        }
    }
    if (!at || a.focusMine !== at) a.scan = 0;
    a.focusMine = at;
    if (!at) return;
    a.scan = Math.min(1, a.scan + dt / (engineer ? 1.05 : a.human ? 0.72 : 1.15));
    if (a.scan < 0.999) return;
    if (engineer) g.devices.splice(g.devices.indexOf(at), 1);
    else at.marked = true;
    a.focusMine = null;
    a.scan = 0;
    points(g, a, engineer ? 4 : 3);
    event(g, 'skill', a, engineer ? 'tool' : 'spot');
}
export function equipmentTick(g, dt) {
    for (let i = g.shells.length - 1; i >= 0; i--) if (advance(g, g.shells[i], dt)) g.shells.splice(i, 1);
    const clouds = g.world.smoke;
    for (let i = clouds.length - 1; i >= 0; i--) {
        const puff = clouds[i];
        if (puff.until <= g.time + 1e-8) clouds.splice(i, 1);
        else puff.radius = Math.min(3.8, 0.4 + (g.time - puff.born) * 2, 0.5 + (puff.until - g.time) * 2.5);
    }
    if (!g.devices.length) {
        for (const a of g.actors)
            if (a.focusMine) {
                a.focusMine = null;
                a.scan = 0;
            }
        return;
    }
    for (const a of g.actors) if (a.hp && (a.role === 2 || a.role === 4)) inspect(g, a, dt);
    for (let i = g.devices.length - 1; i >= 0; i--) {
        const m = g.devices[i];
        const contact =
            m.kind === 'mine' &&
            m.live <= g.time &&
            g.actors.some(
                (b) =>
                    b.hp &&
                    b.team !== m.team &&
                    b.shield <= g.time &&
                    Math.abs(b.y - m.y) < 0.58 &&
                    dist(b, m) < 1.07 &&
                    withinReach(g.world, b, m),
            );
        if (m.until > g.time && !contact) continue;
        g.devices.splice(i, 1);
        blast(g, m);
    }
}
export function equipmentView(g, a) {
    const devices = [];
    for (const m of g.devices) {
        if (g.botsOnly && m.kind === 'mine' && !m.marked) continue;
        const hidden = m.kind === 'mine' && m.team !== a.team && !m.marked;
        if (hidden && !personal(a, m) && !(a.hp && a.slot === 7 && a.role === 4 && m === a.focusMine)) continue;
        devices.push({ x: m.x, y: m.y, z: m.z, team: m.team, kind: m.kind, local: hidden, until: m.until });
    }
    return {
        devices,
        mineCount: mineCount(g, a.team),
        broken: g.world.broken.slice(),
        shells: g.shells.map(({ x, y, z, kind }) => ({ x, y, z, kind })),
        smoke: g.world.smoke.map((m) => ({ ...m })),
        remote: !!pocket(g, a, 'satchel'),
    };
}
