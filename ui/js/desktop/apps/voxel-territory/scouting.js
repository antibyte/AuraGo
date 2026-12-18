import { dist } from './maps.js';
import { inView } from './perception.js';
import { event, points } from './rules.js';
import { visible } from './world.js';

export const uniformSeconds = 1.8;
const revealRange = 2.5;

// Use the visible uniform for fire discipline and labels, never for damage.
export function looksFriendly(observer, actor, time) {
    return actor.team === observer.team || (actor.hp > 0 && actor.disguise > time);
}

// Keep the same body available during revival and until respawn.
export function uniformSource(world, actors, a, time, range = 1.9) {
    if (a.role !== 4 || !a.hp || a.climbing || a.disguise > time) return null;
    let nearest = null,
        best = range;
    for (const b of actors) {
        if (b.team === a.team || b.hp || b.uniformTaken || Math.abs(b.y - a.y) > 0.9) continue;
        if (!(b.down > time || b.respawn > time || (b.fall && !b.down && !b.respawn))) continue;
        const d = dist(a, b);
        if (d >= range || !visible(world, a, { x: b.x, y: b.y, z: b.z, height: 0.38 })) continue;
        if (a.uniformId === b.id && a.disguiseTime) return b;
        if (d < best) {
            nearest = b;
            best = d;
        }
    }
    return nearest;
}

export function changeUniform(g, a, dt, interacting) {
    const b = interacting && uniformSource(g.world, g.actors, a, g.time);
    if (!b || b.id !== a.uniformId || b.life !== a.uniformLife) a.disguiseTime = 0;
    if (!b) return;
    a.uniformId = b.id;
    a.uniformLife = b.life;
    a.disguiseTime += dt;
    if (a.disguiseTime + 1e-8 < uniformSeconds) return;
    b.uniformTaken = true;
    a.disguise = g.duration + 1;
    a.coverRole = b.role;
    a.coverName = b.name;
    a.disguiseTime = 0;
    a.mark = 0;
    a.exposedUntil = 0;
    a.concealedAt = g.time;
    a.seekAt = Math.max(a.seekAt, g.time + 8);
    a.target = null;
    for (const peer of g.actors) if (peer.target === a) peer.target = null;
    points(g, a, 5);
    event(g, 'uniform', a, 'disguise', { source: b.id });
}

// Only a scout can turn a visible disguise into a team contact.
export function expose(g, a, b) {
    if (a.role !== 4 || !a.hp || !b.hp || a.team === b.team || b.disguise <= g.time) return false;
    const d = dist(a, b);
    if (d * d + (b.y - a.y) ** 2 > revealRange ** 2) return false;
    const facing = (b.x - a.x) * Math.cos(a.yaw) + (b.z - a.z) * Math.sin(a.yaw);
    if (facing < d * 0.86 || !inView(g.world, a, b) || !visible(g.world, a, b)) return false;
    b.disguise = 0;
    b.exposedUntil = b.mark = g.time + 4;
    event(g, 'uniform', a, 'exposed', { source: b.id });
    return true;
}
