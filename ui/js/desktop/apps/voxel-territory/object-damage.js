import { applyCut, bounds, FRACTURE, overlaps } from './erosion.js';
import { clamp } from './maps.js';

// Resolve everything against the same pre-impact world. Check the surviving
// sections, not the original outline or a point behind a neighbouring wall.
export function exposedProps(w, p, radius, exposed) {
    const hits = [];
    if (p.y > 3 + radius) return hits;
    for (const obj of w.street) {
        if (!obj.sections || Math.abs(obj.x - p.x) > radius + 3 || Math.abs(obj.z - p.z) > radius + 3) continue;
        const root = w.walls[obj.owner];
        if (root.gone || root.pending) continue;
        let gap = radius, hit;
        for (const id of obj.sections) {
            const b = w.walls[id];
            for (const s of b.solids || [bounds(b)]) {
                const x = clamp(p.x, s[0], s[3]);
                const y = clamp(p.y, s[1], s[4]);
                const z = clamp(p.z, s[2], s[5]);
                const d = Math.hypot(x - p.x, y - p.y, z - p.z);
                if (d >= gap || !exposed(w, p, x, y, z)) continue;
                hit = { obj, root, x, y, z, distance: d };
                gap = d;
            }
        }
        if (hit) hits.push(hit);
    }
    return hits;
}

const strength = { tank: 240, lorry: 164, car: 130, stall: 97, cart: 82 };

// Tear columns downwards from the roof. A local bite comes first, then the
// remaining roof loses support and the chassis buckles. The last fragments
// still block low rays until a new contact actually knocks them out.
export function fractureProp(w, hit, force) {
    const { obj, root, x, z } = hit;
    const stress = force / strength[obj.model];
    if (stress < 0.12) return false;
    const before = obj.stress || 0;
    const total = obj.stress = before + stress;
    const tank = obj.model === 'tank';
    const u = obj.turn ? 2 : 0, v = 2 - u;
    const mid = obj.turn ? obj.z : obj.x, side = obj.turn ? obj.x : obj.z;
    const du = (obj.turn ? z : x) - mid, dv = (obj.turn ? x : z) - side;
    const length = obj.turn ? root.d : root.w, width = obj.turn ? root.w : root.d;
    const span = obj.wood ? 5 : 8;
    const reach = 0.8 + Math.min(1.55, stress * 1.53);
    const failed = total >= 1.45;
    let opened = false;
    for (let i = 0; i < span; i++) {
        const a = length * (i / span - 0.5), b = length * ((i + 1) / span - 0.5);
        for (let j = 0; j < 3; j++) {
            const c = width * (j / 3 - 0.5), d = width * ((j + 1) / 3 - 0.5);
            const distance = Math.hypot((a + b) / 2 - du, (c + d) / 2 - dv);
            const local = Math.max(0, 1 - distance / reach);
            if (!local && !obj.wood && !failed && !(tank && total >= 0.55)) continue;
            const edge = ((i * 13 + j * 7 + obj.i * 3) % 5) * 0.065;
            let top = root.h + 0.46 - local * (0.74 + stress * 0.8) + edge;
            if (obj.wood) top = Math.min(top, 0.94 - local * 0.52 + edge);
            if (tank && total >= 0.55) top = Math.min(top, 1.42 + edge * 0.45);
            if (failed) top = (tank ? 0.67 : 0.4) + edge;
            if (before >= 1.45 && local > 0) top = -0.02;
            top = Math.round(top * 16) / 16;
            // Include the mesh overhang only on the outermost cells.
            const cut = [0, top, 0, 0, 3.25, 0, obj.owner, FRACTURE];
            cut[u] = mid + a - (i ? 0 : 0.95);
            cut[u + 3] = mid + b + (i === span - 1 ? 0.95 : 0);
            cut[v] = side + c - (j ? 0 : 0.4);
            cut[v + 3] = side + d + (j === 2 ? 0.4 : 0);
            // Never stamp an already missing course. Some thin projections
            // are visible beyond the collision boxes, so track column tops.
            const key = i * 3 + j;
            const columns = obj.tops ??= [];
            if (columns[key] <= top) continue;
            columns[key] = top;
            if (top <= 0 && (root.solids || [bounds(root)]).some(s => overlaps(s, cut))) opened = true;
            applyCut(w, cut);
        }
    }
    return opened;
}
