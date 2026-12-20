import { random } from './maps.js';
import { cell, clear, floorAt } from './world.js';

// Only simulated openings on a walkable storey count. A facade texture,
// window post, corner or a blasted-away rail cannot catch a falling body.
function supported(w, e) {
    const wall = w.walls[e.serial];
    if (!wall || wall.gone) return false;
    if (!wall.solids) return true;
    return [-0.12, 0, 0.12].every(d => {
        const x = e.x - e.nx * 0.05 + e.nz * d, z = e.z - e.nz * 0.05 - e.nx * d;
        return wall.solids.some(b => x >= b[0] && z >= b[2] && x <= b[3] && z <= b[5] &&
            b[1] < e.lip && b[4] >= e.lip - 0.02);
    });
}

export function tryLedgeFall(g, a, attacker, shoveYaw) {
    const forced = shoveYaw !== undefined, yaw = shoveYaw ?? a.yaw;
    if ((!forced && a.hp > 10) || a.y < 2 || a.height < (forced ? 1.05 : 1.45) || a.prone || a.climbing || a.shock ||
        Math.abs(a.vy) > 0.1) return;
    const w = g.world;
    for (const b of w.bins[cell(a.x, a.z)] || []) {
        if ((b.kind !== 'sill' && b.kind !== 'rail') || b.gone || Math.abs(b.y - a.y) > 0.13) continue;
        const axis = b.w < b.d;
        const nx = axis ? Math.sign(b.x - a.x) : 0, nz = axis ? 0 : Math.sign(b.z - a.z);
        const half = (axis ? b.w : b.d) / 2;
        const reach = (b.x - a.x) * nx + (b.z - a.z) * nz;
        if (reach < half || reach > half + 0.65 || nx * Math.cos(yaw) + nz * Math.sin(yaw) < (forced ? 0.78 : 0.54))
            continue;
        const along = axis ? Math.abs(a.z - b.z) : Math.abs(a.x - b.x);
        if (along > (axis ? b.d : b.w) / 2 - 0.39) continue;
        const x = a.x + nx * (reach + half), z = a.z + nz * (reach + half), lip = b.y + b.h;
        const edge = { x, z, nx, nz, lip, serial: b.serial, at: g.time, owner: attacker.id };
        if (!supported(w, edge) || !clear(w, b.w < b.d ? b.x : x, axis ? z : b.z, lip + 0.02, 0.4, 1.17) ||
            !clear(w, x + nx * 0.46, z + nz * 0.46, lip - 0.51, 0.36, 1.45) ||
            floorAt(w, x + nx * 0.5, z + nz * 0.5, lip) > a.y - 1.65) continue;
        // Never consume the bot's decision stream. For a survivor only a
        // real drop can cause further damage, using the normal landing rule.
        const roll = random(g.seed ^ Math.imul(g.tick + 1, 0x85ebca6b) ^ Math.imul(a.id + 1, 0x27d4eb2d));
        if (!forced && roll() >= 0.43) return;
        const speed = a.fall?.speed ?? a.speed;
        if (a.hp || roll() < 0.42 + Math.min(0.25, speed * 0.05)) edge.drop = g.time + 0.58;
        const launch = { at: g.time, x: a.x, y: a.y, z: a.z, height: a.height, vx: 0, vy: 0, vz: 0 };
        a.fall = { from: Math.atan2(-nz, -nx), speed, launch, ledge: edge };
        a.shock = { topple: true, owner: attacker.id, vx: 0, vz: 0 };
        a.speed = a.vy = a.lean = a.crawlAt = a.strideX = a.strideZ = 0;
        a.using = a.zoom = false;
        a.task = a.rungs = a.crossing = a.way = null;
        return true;
    }
}

export function ledgeStep(g, a) {
    const e = a.fall.ledge;
    if (e.released) return false;
    if (!e.drop && !supported(g.world, e)) e.drop = Math.max(e.at + 0.58, g.time);
    if (!e.drop || g.time < e.drop) {
        // Leave the rescue point on the accessible side of the opening.
        if (!e.drop && g.time > e.at + 0.85) a.shock = null;
        return true;
    }
    e.released = true;
    a.x = e.x + e.nx * 0.39;
    a.z = e.z + e.nz * 0.39;
    a.y = a.apex = e.lip;
    a.vy = -0.5;
    a.shock = { topple: true, owner: e.owner, vx: e.nx * 0.94, vz: e.nz * 0.94 };
    return false;
}
