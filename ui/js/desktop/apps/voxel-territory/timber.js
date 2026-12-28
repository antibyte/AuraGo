import { applyCut, bounds, CROWN, RUBBLE, TREE } from './erosion.js';
import { screenCrown } from './fallen-foliage.js';
import { random } from './maps.js';
import { event } from './rules.js';
import { trace } from './world.js';

// Integrate the angular acceleration of a uniform trunk about the stump.
// The break impulse starts the motion. The crown accelerates as it tips.
export function hinge(length) {
    const dt = 1 / 60, angles = [0];
    let speed = 0.39;
    while (angles.at(-1) < Math.PI / 2) {
        speed += dt * 1.5 * 9.81 / length * Math.sin(angles.at(-1));
        angles.push(Math.min(Math.PI / 2, angles.at(-1) + dt * speed));
    }
    return angles;
}

export function fell(g, a, dx, dz) {
    if (a.gone) return;
    const bearing = dx || dz ? Math.atan2(dz, dx) : a.serial * 2.4;
    // Independent of the bot random stream. The hinge and the landing are
    // recorded once, so changing graphics tiers cannot change a fracture.
    const roll = random(g.seed ^ Math.imul(a.serial, 0x9e3779b1) ^ Math.imul(g.tick, 65537));
    const height = roll() < 0.34 ? 0.18 + 0.16 * roll() : 0.46 + roll() * Math.min(1.16, a.h * 0.25);
    const length = a.h - height;
    const run = length + 0.56;
    let best = -Infinity, ux, uz, extent;
    // Sweep several trunk points through the arc. Prefer the impact direction
    // but deflect off a nearby building rather than falling through its wall.
    for (const turn of [0, 0.45, -0.45, 0.9, -0.9, 1.57, -1.57, 2.3, -2.3, Math.PI]) {
        const x = Math.cos(bearing + turn), z = Math.sin(bearing + turn);
        let reach = run;
        for (const angle of [0, 0.38, 0.76, 1.14]) {
            const c = Math.cos(angle), s = Math.sin(angle), offset = 0.48 / c;
            const d = trace(g.world, a.x + x * 0.48, 0.34 + s * (offset + height - 0.34), a.z + z * 0.48,
                x * c, s, z * c, run - offset);
            reach = Math.min(reach, offset + d);
        }
        const score = reach - Math.abs(turn) * 0.83;
        if (score <= best) continue;
        best = score;
        ux = x;
        uz = z;
        extent = reach;
        if (reach >= run - 0.01) break;
    }
    const duration = (hinge(length).length - 1) / 60;
    const f = { id: -1, team: -1, serial: a.serial, x: a.x, y: height, z: a.z, ux, uz,
        extent, duration, land: g.time + duration, timber: true, released: true };
    applyCut(g.world, [...bounds(a), a.serial, TREE, [g.time, ux, uz, extent, height]]);
    const r = 0.27 - height * 0.024;
    applyCut(g.world, [a.x - r, 0, a.z - r, a.x + r, height, a.z + r, a.serial, RUBBLE, [ux, uz, -1]]);
    g.world.falling.push(f);
    event(g, 'timber', f, '', { duration });
}

export function logPieces(g, f, vacant) {
    const logs = [];
    for (let d = 0.72; d < f.extent + 0.08; d += 0.51) {
        const r = 0.255 - d * 0.014;
        const x = f.x + f.ux * d, z = f.z + f.uz * d;
        const h = 2 * r + 0.04;
        if (!vacant(g, x, z, r, r, h)) continue;
        logs.push([x - r, 0, z - r, x + r, h, z + r, f.serial, RUBBLE, [f.ux, f.uz, d]]);
    }
    for (const c of logs) applyCut(g.world, c);
    // Transfer the crown to the cuttable scenery at this point in the log.
    // Earlier blasts must not damage foliage that wasn't on the ground yet.
    applyCut(g.world, [...bounds(g.world.walls[f.serial]), f.serial, CROWN]);
    screenCrown(g.world, g.world.walls[f.serial], f.screen);
    event(g, 'settle', f, 'timber', { x: f.x + f.ux * f.extent * 0.7, z: f.z + f.uz * f.extent * 0.7 });
}
