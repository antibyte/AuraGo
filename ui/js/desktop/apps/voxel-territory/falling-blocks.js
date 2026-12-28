import { clamp } from './maps.js';
import { streetHeight } from './erosion.js';
import { floorImpacts } from './storeys.js';
import { cell, trace } from './world.js';
import { event, suffer } from './rules.js';

// The worker uses solid sections and the view uses their detailed surfaces.
// Both sample the same velocity field, independent of mesh order and quality.
export const fallRate = 5.6;
export function fallingBlocks(world, e, pieces, limit = Infinity, structural = false, defer = false) {
    const blocks = [];
    // The view still draws every chip. The simulation only needs trajectories
    // of pieces heavy enough to cause damage or to become permanent cover.
    const minVolume = structural ? (e.pitch ? 0.001 : 0.004) : 0.00006;
    // The overturning moment picks the leading edge. A frame losing all
    // feet together pancakes inward, a one-sided failure topples outwards.
    const ux = e.ux ?? (e.n ? 0 : e.side), uz = e.uz ?? (e.n ? e.side : 0);
    const lean = e.lean ?? 0.6;
    const span = Math.max(1, Math.abs(ux) * e.width + Math.abs(uz) * e.depth);
    const rise = Math.max(1, e.height || e.y || 1);
    const size = e.pitch || (e.whole ? 1.81 : 0.85);
    for (const [x0, y0, z0, x1, y1, z1, color] of pieces) {
        const nx = Math.ceil((x1 - x0) / size), ny = Math.ceil((y1 - y0) / size), nz = Math.ceil((z1 - z0) / size);
        const w = (x1 - x0) / nx, h = (y1 - y0) / ny, d = (z1 - z0) / nz;
        if (w * h * d < minVolume) continue;
        for (let i = 0; i < nx; i++)
            for (let j = 0; j < ny; j++)
                for (let k = 0; k < nz; k++) {
                    if (blocks.length === limit) return blocks;
                    const x = x0 + (i + 0.5) * w, y = y0 + (j + 0.5) * h, z = z0 + (k + 0.5) * d;
                    const phase = x * 1.37 + z * 1.73 + y * 0.94;
                    const along = (x - e.x) * ux + (z - e.z) * uz;
                    const cross = (z - e.z) * ux - (x - e.x) * uz;
                    const tier = Math.floor(y / 3.2);
                    const bay = Math.sin(Math.floor(cross / 2.8) * 4.7 + tier * 0.74 + e.x);
                    const stress = e.whole ? clamp(0.5 - along / span, 0, 1) : 0;
                    const wave = e.whole ? stress * (0.18 + 0.28 * lean) + y / rise * 0.125 +
                        0.04 * (1 + bay) : Math.min(0.13, Math.abs(cross) * 0.023 + y * 0.004);
                    // Neighbouring courses share the same shear. Upper courses
                    // travel further from the hinge. Mortar joints separate late.
                    const speed = e.whole ? lean * (0.32 + y * 0.16) - (1 - lean) * along * 0.12 +
                        bay * 0.15 + Math.sin(phase) * 0.11 : 1.12 + Math.sin(phase) * 0.62;
                    const lateral = e.whole ? bay * 0.3 - cross * (1 - lean) * 0.09 +
                        Math.cos(phase) * 0.12 : Math.cos(phase) * 0.81;
                    const block = {
                        x, y, z, w, h, d, color, delay: wave + 0.013 * (1 + Math.cos(phase * 2)),
                        spin: Math.sin(phase * 3) * (e.whole ? 0.54 : 1.8),
                        vx: e.whole ? ux * speed - uz * lateral : e.n ? lateral : speed,
                        vz: e.whole ? uz * speed + ux * lateral : e.n ? speed : lateral,
                    };
                    if (structural && !world.paving && y - h / 2 <= fallRate * 0.23 ** 2) continue;
                    // Resolve the blast impulse before testing the curved path against surviving floors.
                    if (e.blastOrigin) {
                        const factor = 1.65 / Math.max(0.65, Math.hypot(x - e.x, z - e.z));
                        block.vx = (x - e.x) * factor;
                        block.vz = (z - e.z) * factor;
                    }
                    block.impact = landing(world, block, null, defer);
                    if (structural && block.impact <= 0.23) continue;
                    block.floor = y - fallRate * block.impact ** 2;
                    blocks.push(block);
                }
    }
    return blocks;
}

// Trace the underside along the parabola once at release. A surviving
// storey, wall or beam stops the fragment before it can hit someone below.
function landing(world, b, past = null, estimate = false) {
    const bottom = b.y - b.h / 2;
    const ground = Math.sqrt(Math.max(0, bottom) / fallRate);
    if (!world) return ground;
    // The projected ground height is fixed at release, even over a crater.
    let end = ground;
    if (past) end = b.impact;
    else if (bottom < 0 || world.paving) {
        const street = streetHeight(world, b.x + b.vx * end, b.z + b.vz * end);
        if (street < 0) end = Math.sqrt(Math.max(0, bottom - street) / fallRate);
    }
    if (estimate) return end;
    // Each bin covers an extra metre on all sides. Filter the path once
    // instead of scanning the same dense pile for every 180 ms segment.
    const spanX = b.vx * end, spanZ = b.vz * end;
    const steps = Math.max(1, Math.ceil(Math.max(Math.abs(spanX), Math.abs(spanZ)) / 0.9));
    const x0 = b.x + Math.min(spanX, 0), x1 = b.x + Math.max(spanX, 0);
    const z0 = b.z + Math.min(spanZ, 0), z1 = b.z + Math.max(spanZ, 0);
    const boxes = [];
    const stamp = (world.stamp = (world.stamp || 0) + 1);
    let last;
    for (let i = 0; i <= steps; i++) {
        const x = b.x + spanX * i / steps, z = b.z + spanZ * i / steps;
        if (Math.abs(x) > 60 || Math.abs(z) > 40) continue;
        const bin = world.bins[cell(x, z)];
        if (!bin || last === bin) continue;
        last = bin;
        for (const a of bin) {
            if (a.stamp === stamp) continue;
            a.stamp = stamp;
            if (!past && (a.gone || a.parent?.gone)) continue;
            const face = past?.door && a === world.pass.door ? past.door : a;
            if (face.y > bottom + 0.002 || face.x1 < x0 || face.x0 > x1 || face.z1 < z0 || face.z0 > z1) continue;
            boxes.push(a);
        }
    }
    if (!boxes.length && !(past ? past.convoy : world.convoy) && end <= ground) return end;
    const contact = {};
    for (let t = 0; t < end;) {
        const next = Math.min(end, t + 0.18);
        const dx = (next - t) * b.vx, dz = (next - t) * b.vz, dy = fallRate * (t * t - next * next);
        const length = Math.hypot(dx, dy, dz);
        const hit = trace(world, b.x + b.vx * t, bottom - fallRate * t * t + 0.002, b.z + b.vz * t,
            dx / length, dy / length, dz / length, length, contact, false, past, boxes);
        if (hit < length) {
            const a = contact.box;
            if (contact.axis === 1 && (a?.kind === 'landing' || a?.kind === 'loft' || a?.kind === 'roof'))
                b.deck = a;
            return t + (next - t) * hit / length;
        }
        t = next;
    }
    return end;
}

// Accumulate the mass, centroid and arrival time of each landing patch.
// The worker uses this for cover and the renderer for impact plumes.
export function landingPatches(blocks, pitch = 2.15) {
    const patches = new Map();
    for (const b of blocks) {
        const y = b.floor - b.h / 2;
        if (b.impact < 0.2 || y > 0.02) continue;
        const x = b.x + b.vx * b.impact, z = b.z + b.vz * b.impact;
        const key = Math.floor(x / pitch) * 512 + Math.floor(z / pitch);
        const p = patches.get(key) || { x: 0, y: 0, z: 0, at: 0, mass: 0, energy: 0 };
        const mass = b.w * b.h * b.d;
        p.x += x * mass;
        p.y += y * mass;
        p.z += z * mass;
        p.at += (b.impact + b.delay) * mass;
        p.mass += mass;
        p.energy += mass * b.impact ** 2;
        patches.set(key, p);
    }
    for (const p of patches.values()) {
        p.x /= p.mass;
        p.y /= p.mass;
        p.z /= p.mass;
        p.at /= p.mass;
    }
    return [...patches.values()].sort((a, b) => b.mass - a.mass);
}

export function startFall(g, f, pieces) {
    const w = g.world;
    const staged = w.serverTick != null && f.land - g.time >= 0.23 && (pieces.length > 32 || f.pitch || f.whole);
    f.blocks = fallingBlocks(w, f, pieces, Infinity, true, staged);
    f.contacts = new Map();
    f.started = f.checked = g.time;
    if (staged && f.blocks.length) {
        const d = w.pass?.door;
        f.paths = { tick: w.serverTick, open: w.open, convoy: w.convoy,
            door: d && { x0: d.x0, x1: d.x1, z0: d.z0, z1: d.z1, y: d.y, h: d.h, kind: d.kind },
            next: 0, batch: Math.max(32, Math.ceil(f.blocks.length / 24)) };
        if (f.blocks.length <= f.paths.batch) resolvePaths(w, f);
        return;
    }
    finishFall(f);
}

// Use the existing 230 ms contact grace period. Resolve the whole path
// against the release tick before any piece can hit a floor or character.
export function resolvePaths(w, f) {
    const p = f.paths;
    const end = Math.min(f.blocks.length, p.next + p.batch);
    for (; p.next < end; p.next++) {
        const b = f.blocks[p.next];
        b.impact = landing(w, b, p);
        b.floor = b.y - fallRate * b.impact ** 2;
    }
    if (end < f.blocks.length) return;
    f.blocks = f.blocks.filter(b => b.impact > 0.23);
    f.paths = f.warning = null;
    finishFall(f);
}

function finishFall(f) {
    f.impacts = floorImpacts(f.blocks);
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const b of f.blocks) {
        f.land = Math.max(f.land, f.started + b.delay + b.impact);
        const x = b.x + b.vx * b.impact, z = b.z + b.vz * b.impact;
        x0 = Math.min(x0, Math.min(b.x, x) - b.w / 2);
        x1 = Math.max(x1, Math.max(b.x, x) + b.w / 2);
        z0 = Math.min(z0, Math.min(b.z, z) - b.d / 2);
        z1 = Math.max(z1, Math.max(b.z, z) + b.d / 2);
    }
    if (f.blocks.length) f.sweep = { x0: x0 - 0.34, x1: x1 + 0.34, z0: z0 - 0.34, z1: z1 + 0.34 };
}

export function fallingContacts(g, f) {
    if (g.time <= f.checked) return;
    const from = f.checked - f.started, to = g.time - f.started;
    f.checked = g.time;
    if (to <= 0.23) return;
    const area = f.sweep;
    for (const a of g.actors) {
        if (!a.hp || a.shield > g.time) continue;
        if (area && (a.x < area.x0 || a.x > area.x1 || a.z < area.z0 || a.z > area.z1)) continue;
        let hit = f.contacts.get(a.id);
        if (hit && hit.life !== a.life) hit = null;
        if (hit?.paid === 180) continue;
        let loss = 0, source;
        const top = a.y + a.height;
        for (const b of f.blocks) {
            const t0 = Math.max(0.23, from - b.delay), t1 = Math.min(b.impact, to - b.delay);
            if (t0 >= t1 || b.y - b.h / 2 - fallRate * t1 ** 2 > top ||
                b.y + b.h / 2 - fallRate * t0 ** 2 < a.y + 0.05) continue;
            // Sweep through the tick so a fast slab cannot skip a prone actor.
            const t = clamp(Math.sqrt(Math.max(0, b.y - b.h / 2 - top) / fallRate), t0, t1);
            const x = b.x + b.vx * t, z = b.z + b.vz * t;
            const dx = Math.max(0, Math.abs(x - a.x) - b.w / 2);
            const dz = Math.max(0, Math.abs(z - a.z) - b.d / 2);
            if (dx * dx + dz * dz > 0.34 ** 2 || hit?.pieces.has(b)) continue;
            const y = b.y - fallRate * t * t;
            const reach = Math.hypot(x - a.x, y - top, z - a.z);
            if (reach > 0.01 && trace(g.world, a.x, top, a.z, (x - a.x) / reach,
                (y - top) / reach, (z - a.z) / reach, reach) < reach - 0.01) continue;
            if (!hit) {
                hit = { life: a.life, paid: 0, pieces: new Set() };
                f.contacts.set(a.id, hit);
            }
            hit.pieces.add(b);
            const damage = Math.min(180, 118 * Math.sqrt(b.w * b.h * b.d * fallRate) * t);
            if (damage > loss) {
                loss = damage;
                source = { x, z };
            }
        }
        if (!source) continue;
        // One impact cue per wave. A later slab can still raise the total
        // to its own damage, even when a much smaller chip arrived first.
        const paid = hit.paid;
        hit.paid = suffer(g, a, null, loss, false, source, false, paid);
        if (!paid && hit.paid) event(g, 'crush', a, '', { x: source.x, z: source.z, tx: a.x, ty: top, tz: a.z });
    }
}
