import { streetHeight, rubbleSeat } from './erosion.js';

// Decorative voxels have no collision volume of their own. Seed the search
// with surviving structure, then follow face contacts through trim, shingles,
// furniture and light fixtures. A disconnected cluster cannot support itself.
export function looseTrim(frame, entries, world, prop = false) {
    const loose = new Map();
    if (!entries || frame?.gone) return loose;
    const grid = new Map(), queue = [], pieces = [];
    // Allow the small seams between adjacent planks. The tolerance stays
    // below half the width of one missing voxel.
    // Loose rubble is rooted only at ground level. It has no separate
    // frame to anchor it, and mortar gaps must not bridge a missing layer.
    const gap = frame ? 0.045 : prop ? 0.035 : 0.003;
    function cells(b, pad, visit) {
        for (let x = Math.floor((b[0] - pad) / 2); x <= (b[3] + pad) / 2; x++)
            for (let y = Math.floor((b[1] - pad) / 2); y <= (b[4] + pad) / 2; y++)
                for (let z = Math.floor((b[2] - pad) / 2); z <= (b[5] + pad) / 2; z++)
                    visit(x + z * 128 + y * 16384);
    }
    // Do not seed the search with elevated collision proxies. A previous
    // cut can leave one of them alive until the next simulation tick.
    function index(e, b) {
        if (b[1] <= gap) {
            const x = (b[0] + b[3]) / 2, z = (b[2] + b[5]) / 2;
            const floor = !world ? 0 : prop ? rubbleSeat(world, x, z, (b[3] - b[0]) / 2, (b[5] - b[2]) / 2)
                : streetHeight(world, x, z);
            if (b[1] <= floor + gap) {
                queue.push(b);
                return;
            }
        }
        const p = { e, b, fixed: false };
        pieces.push(p);
        cells(b, 0, id => {
            if (!grid.has(id)) grid.set(id, []);
            grid.get(id).push(p);
        });
    }
    for (const a of frame?.parts || []) {
        if (a.gone || a.kind === 'gate' || a.kind === 'raisedGate') continue;
        if (a.solids) for (const b of a.solids) index(null, b);
        else index(null, [a.x0, a.y, a.z0, a.x1, a.y + a.h, a.z1]);
    }
    for (const e of entries) {
        if (frame && (e.box[8] !== undefined || e.box.cable)) continue; // Separate ladder and cable anchors.
        for (const b of e.group.changed.get(e) || [e.box]) index(e, b);
    }
    for (const a of queue) cells(a, gap, id => {
        const bucket = grid.get(id);
        if (!bucket?.length) return;
        // Only neighbours still seeking support need another visit.
        let live = 0;
        for (const p of bucket) {
            if (p.fixed) continue;
            bucket[live++] = p;
            const b = p.b;
            if (a[0] > b[3] + gap || b[0] > a[3] + gap || a[1] > b[4] + gap ||
                b[1] > a[4] + gap || a[2] > b[5] + gap || b[2] > a[5] + gap) continue;
            const x = Math.min(a[3], b[3]) - Math.max(a[0], b[0]);
            const y = Math.min(a[4], b[4]) - Math.max(a[1], b[1]);
            const z = Math.min(a[5], b[5]) - Math.max(a[2], b[2]);
            if ((x > 0.003) + (y > 0.003) + (z > 0.003) < 2) continue;
            p.fixed = true;
            live--;
            queue.push(b);
        }
        bucket.length = live;
    });
    for (const { e, b, fixed } of pieces) {
        if (fixed || !e) continue;
        if (!loose.has(e)) loose.set(e, new Set());
        loose.get(e).add(b);
    }
    return loose;
}
