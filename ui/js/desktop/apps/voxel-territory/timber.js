import { applyCut, bounds, RUBBLE, TREE } from './erosion.js';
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
    const length = a.h - 0.25;
    let best = -Infinity, ux, uz, extent;
    // Sweep several trunk points through the arc. Prefer the impact direction
    // but deflect off a nearby building rather than falling through its wall.
    for (const turn of [0, 0.45, -0.45, 0.9, -0.9, 1.57, -1.57, 2.3, -2.3, Math.PI]) {
        const x = Math.cos(bearing + turn), z = Math.sin(bearing + turn);
        let reach = length;
        for (const angle of [0, 0.38, 0.76, 1.14]) {
            const c = Math.cos(angle), s = Math.sin(angle), offset = 0.48 / c;
            const d = trace(g.world, a.x + x * 0.48, 0.34 + s * offset, a.z + z * 0.48,
                x * c, s, z * c, length - offset);
            reach = Math.min(reach, offset + d);
        }
        const score = reach - Math.abs(turn) * 0.83;
        if (score <= best) continue;
        best = score;
        ux = x;
        uz = z;
        extent = reach;
        if (reach >= length - 0.01) break;
    }
    const duration = (hinge(length).length - 1) / 60;
    const f = { id: -1, team: -1, serial: a.serial, x: a.x, y: 0.25, z: a.z, ux, uz,
        extent, duration, land: g.time + duration, timber: true, released: true };
    applyCut(g.world, [...bounds(a), a.serial, TREE, [g.time, ux, uz, extent]]);
    g.world.falling.push(f);
    event(g, 'timber', f, '', { duration });
}

export function logPieces(g, f, vacant) {
    const logs = [];
    for (let d = 0; d < f.extent - 0.16; d += 0.51) {
        const r = 0.255 - d * 0.014;
        const x = f.x + f.ux * d, z = f.z + f.uz * d;
        const h = 2 * r + 0.04;
        if (!vacant(g, x, z, r, r, h)) continue;
        logs.push([x - r, 0, z - r, x + r, h, z + r, f.serial, RUBBLE, [f.ux, f.uz, d]]);
    }
    for (const c of logs) applyCut(g.world, c);
    event(g, 'settle', f, 'timber', { x: f.x + f.ux * f.extent * 0.7, z: f.z + f.uz * f.extent * 0.7 });
}
