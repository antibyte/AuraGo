import { clamp } from './maps.js';
import { trace, floorAt } from './world.js';
import { suffer } from './rules.js';
import { bed } from './passages.js';

// Track the visible core in the worker and the full plume in the renderer.
// The faint drifting fringe never hides an actor on its own.
export const blastCore = 0.47;
export function blastCloud(source, age, out) {
    const scale = (source.radius / 5.6) * (source.code === 'fuel' ? 1.19 : 1);
    const roll = 1 - Math.exp(-age * 10);
    const wind = age * age * scale;
    out.width = scale * (0.61 + 2.55 * roll + 0.73 * Math.sqrt(age));
    out.height = out.width * (0.83 + 0.28 * Math.min(1, age));
    out.x = source.x + wind * 0.22;
    out.y = source.y + out.height * 0.29 + age * scale * 1.64;
    if (source.ceiling !== undefined) {
        // The rising cloud spreads along the vault. Keep its core and the
        // rendered volume on the same side of the street as the blast.
        out.height = Math.min(out.height, (source.ceiling - bed) * 0.5);
        out.y = Math.min(out.y, source.ceiling - out.height);
    }
    out.z = source.z + wind * 0.069;
    out.radius = out.width * blastCore * clamp((2.35 - age) / 0.91, 0, 1);
    out.scale = scale;
    return out;
}

// Only broken pieces and burning windows emit heat. All positions, birth times
// and expiry times come from the simulation, including after a graphics change.
export const fireLimit = 5;
export function ignite(world, part, time) {
    const rubble = part.kind === 'rubble';
    const panel = part.kind === 'panel',
        side = part.id % 2 ? 1 : -1;
    const x = part.x + (panel || rubble ? 0 : part.w * 0.31 * side);
    const z = part.z + (panel ? (part.d * 0.5 - 0.19) * side : 0);
    world.debris.push({
        x,
        z,
        y: (rubble ? part.h : floorAt(world, x, z, part.y)) + 0.075,
        support: rubble ? part.serial : undefined,
        nx: panel ? side : 0,
        nz: 0,
        fuel: !!part.fuel,
        size: rubble ? 0.81 : part.fuel ? 0.73 : panel ? 0.55 : 0.41,
        born: time,
        life: rubble ? 18 : part.fuel ? 14 : panel ? 13 : 8,
    });
    if (world.debris.length > fireLimit) world.debris.shift();
}

export const intensity = (f, time) => (f.life ? clamp((f.born + f.life - time) / 3, 0, 1) : 1);

// Measure the gap between the actor and a vertical column of flame. Trace
// from the exposed part of the body so walls, ceilings and decks shield it.
function exposure(world, a, f, time, margin) {
    const dx = a.x - f.x,
        dz = a.z - f.z;
    if (Math.abs(dx) > 2.8 || Math.abs(dz) > 2.8) return 0;
    const heat = intensity(f, time);
    if (!heat) return 0;
    const size = f.size * (0.35 + 0.65 * heat);
    const reach = 0.46 + size * 1.18 + margin;
    const y = clamp(f.y + size * 0.8, a.y + 0.13, a.y + a.height - 0.06);
    const dy = y - clamp(y, f.y + 0.04, f.y + 2.1 * size);
    const near = dx * dx + dz * dz + dy * dy;
    if (near >= reach * reach) return 0;
    const d = Math.sqrt(near);
    if (d > 0.04 && trace(world, a.x, y, a.z, -dx / d, -dy / d, -dz / d, d) < d - 0.03) return 0;
    return heat * Math.min(1, 1.5 * (1 - d / reach));
}

export function heatTick(g) {
    const w = g.world;
    for (let i = w.debris.length - 1; i >= 0; i--) {
        const f = w.debris[i];
        const support = w.walls[f.support];
        if (support?.solids) {
            const top = support.solids.reduce((h, b) => f.x >= b[0] && f.x <= b[3] && f.z >= b[2] && f.z <= b[5]
                ? Math.max(h, b[4]) : h, 0);
            if (!top) f.life = -1;
            f.y = top + 0.075;
        }
        const host = w.walls[f.ignited];
        if (host?.gone || host?.solids?.length === 0 || !intensity(f, g.time)) w.debris.splice(i, 1);
    }
    // Overlapping flames count once. Bots also steer around the visible
    // perimeter before it can hurt them, including during spawn protection.
    for (const a of g.actors) {
        a.avoidFire = null;
        if (!a.hp) continue;
        let hottest = 0,
            source,
            danger = 0;
        for (const group of [w.burning, w.debris])
            for (const f of group) {
                if (Math.abs(a.x - f.x) > 2.8 || Math.abs(a.z - f.z) > 2.8) continue;
                const heat = exposure(w, a, f, g.time, 0);
                if (heat > hottest) {
                    hottest = heat;
                    source = f;
                }
                if (!a.human) {
                    const proximity = heat || exposure(w, a, f, g.time, 0.82) * 0.1;
                    if (proximity > danger) {
                        a.avoidFire = f;
                        danger = proximity;
                    }
                }
            }
        if (!a.avoidFire) a.fireDetour = null;
        if (!source || a.shield > g.time || a.burnAt > g.time) continue;
        const loss = Math.round(12 * hottest);
        if (!loss) continue;
        a.burnAt = g.time + 0.24;
        suffer(g, a, null, loss, false, source);
    }
}

export function sidestepFire(a, dx, dz) {
    const f = a.avoidFire;
    const d = Math.hypot(a.x - f.x, a.z - f.z);
    const x = d ? (a.x - f.x) / d : 1,
        z = d ? (a.z - f.z) / d : 0;
    const outward = dx * x + dz * z;
    const push = Math.max(0, Math.min(5, (0.68 + f.size * 1.18 - d) * 6) - outward);
    if (outward >= -0.3) return [dx + x * push, dz + z * push];
    if (a.fireDetour?.source !== f) {
        const goal = a.goal || a;
        const side = (goal.x - a.x) * z - (goal.z - a.z) * x > 0 ? 1 : -1;
        a.fireDetour = { source: f, side };
    }
    const turn = (a.fireDetour.side * 3.8 - (dx * z - dz * x)) * clamp(-outward * 0.6, 0, 1);
    a.way = null;
    return [dx + x * push + z * turn, dz + z * push - x * turn];
}
