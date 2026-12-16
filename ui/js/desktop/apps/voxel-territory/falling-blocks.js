import { clamp } from './maps.js';
import { floorImpacts } from './storeys.js';
import { trace } from './world.js';
import { event, suffer } from './rules.js';

// The worker uses solid sections and the view uses their detailed surfaces.
// Both sample the same velocity field, independent of mesh order and quality.
export const fallRate = 5.6;
export function fallingBlocks(world, e, pieces, limit = Infinity) {
    const blocks = [];
    const size = e.pitch || (e.whole ? 1.81 : 0.85);
    for (const [x0, y0, z0, x1, y1, z1, color] of pieces) {
        const nx = Math.ceil((x1 - x0) / size), ny = Math.ceil((y1 - y0) / size), nz = Math.ceil((z1 - z0) / size);
        const w = (x1 - x0) / nx, h = (y1 - y0) / ny, d = (z1 - z0) / nz;
        if (w * h * d < 0.00006) continue;
        for (let i = 0; i < nx; i++)
            for (let j = 0; j < ny; j++)
                for (let k = 0; k < nz; k++) {
                    if (blocks.length === limit) return blocks;
                    const x = x0 + (i + 0.5) * w, y = y0 + (j + 0.5) * h, z = z0 + (k + 0.5) * d;
                    const phase = x * 1.37 + z * 1.73 + y * 0.94;
                    const offset = e.whole ? clamp(e.n ? (z - e.z) / e.depth : (x - e.x) / e.width, -0.5, 0.5) : 0;
                    const lag = e.whole ? y / e.height * 0.095 + 0.08 * (0.5 - e.side * offset) : 0;
                    const speed = e.side * ((e.whole ? 0.52 + y * 0.037 : 1.12) + Math.sin(phase) * (e.whole ? 0.19 : 0.62));
                    const lateral = Math.cos(phase) * (e.whole ? 0.28 : 0.81);
                    const block = {
                        x, y, z, w, h, d, color, delay: lag + 0.03 * (1 + Math.cos(phase * 2)),
                        spin: Math.sin(phase * 3) * (e.whole ? 0.39 : 1.8),
                        vx: e.n ? lateral : speed, vz: e.n ? speed : lateral,
                    };
                    block.impact = landing(world, block);
                    block.floor = y - fallRate * block.impact ** 2;
                    blocks.push(block);
                }
    }
    return blocks;
}

// Trace the underside along the parabola once at release. A surviving
// storey, wall or beam stops the fragment before it can hit someone below.
function landing(world, b) {
    const bottom = b.y - b.h / 2;
    const end = Math.sqrt(Math.max(0, bottom) / fallRate);
    if (!world) return end;
    const contact = {};
    for (let t = 0; t < end;) {
        const next = Math.min(end, t + 0.18);
        const dx = (next - t) * b.vx, dz = (next - t) * b.vz, dy = fallRate * (t * t - next * next);
        const length = Math.hypot(dx, dy, dz);
        const hit = trace(world, b.x + b.vx * t, bottom - fallRate * t * t + 0.002, b.z + b.vz * t,
            dx / length, dy / length, dz / length, length, contact);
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

export function startFall(g, f, pieces) {
    const blocks = fallingBlocks(g.world, f, pieces);
    // Only structural material can injure an actor. A decorative chip, dust
    // or a stationary piece is harmless. No particle data goes over the wire.
    f.blocks = blocks.filter(b => b.impact > 0.23 && b.w * b.h * b.d >= (f.pitch ? 0.001 : 0.004));
    f.impacts = floorImpacts(f.blocks);
    f.contacts = new Set();
    f.started = f.checked = g.time;
    for (const b of f.blocks) f.land = Math.max(f.land, g.time + b.delay + b.impact);
}

export function fallingContacts(g, f) {
    if (g.time <= f.checked) return;
    const from = f.checked - f.started, to = g.time - f.started;
    f.checked = g.time;
    for (const a of g.actors) {
        if (!a.hp || a.shield > g.time || f.contacts.has(a.id)) continue;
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
            if (dx * dx + dz * dz > 0.34 ** 2) continue;
            const y = b.y - fallRate * t * t;
            const reach = Math.hypot(x - a.x, y - top, z - a.z);
            if (reach > 0.01 && trace(g.world, a.x, top, a.z, (x - a.x) / reach,
                (y - top) / reach, (z - a.z) / reach, reach) < reach - 0.01) continue;
            const damage = Math.min(180, 118 * Math.sqrt(b.w * b.h * b.d * fallRate) * t);
            if (damage > loss) {
                loss = damage;
                source = { x, z };
            }
        }
        if (!source) continue;
        f.contacts.add(a.id);
        suffer(g, a, null, loss, false, source);
        event(g, 'crush', a, '', { x: source.x, z: source.z, tx: a.x, ty: top, tz: a.z });
    }
}
