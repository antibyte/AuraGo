import { bearingPads, bearingPressure, deadLoad } from './bearing-load.js';
import { bounds, overlaps } from './erosion.js';

// The ground frame can still be sound when a row of piers between two
// windows fails. Only vertical material crossing a damaged course carries
// its load. In particular a horizontal slab cannot act as its own column.
const pier = new Set(['upperWall', 'sill', 'pillar', 'wall', 'arch']);
export function failedCourse(frame) {
    if (frame.kind !== 'building') return null;
    const rows = new Set(), walls = [];
    for (const a of frame.parts) {
        if (!pier.has(a.kind)) continue;
        walls.push(a);
        if (!a.solids || a.y + a.h <= 3.2) continue;
        rows.add(Math.max(3.2, a.y));
        for (const b of a.solids)
            if (b[4] >= 3.2 && b[4] < a.y + a.h - 1e-5) rows.add(b[4]);
    }
    for (const y of [...rows].sort((a, b) => a - b)) {
        const pads = [];
        let full = 0, area = 0, cx = 0, cz = 0;
        for (const a of walls) {
            if (a.y > y + 1e-5 || a.y + a.h <= y + 1e-5) continue;
            full += a.w * a.d;
            if (a.gone) continue;
            for (const b of a.solids || [bounds(a)]) {
                if (b[1] > y + 1e-5 || b[4] <= y + 1e-5) continue;
                bearingPads(pads, b[0], b[2], b[3], b[5]);
                const m = (b[3] - b[0]) * (b[5] - b[2]);
                area += m;
                cx += m * (b[0] + b[3]) / 2;
                cz += m * (b[2] + b[5]) / 2;
            }
        }
        if (!full || area >= full - 1e-5) continue;
        const load = deadLoad(frame, y);
        if (load.mass < 0.03 || bearingPressure(load, pads, full) <= 4.2) continue;
        const dx = load.x - (area ? cx / area : frame.x);
        const dz = load.z - (area ? cz / area : frame.z);
        const n = Math.abs(dx) >= Math.abs(dz) ? 0 : 2;
        return { y, n, side: Math.sign(n ? dz : dx) || 1 };
    }
    return null;
}

// Integrate the energy arriving in a small patch of decking. Keep only
// the strongest contacts, with their actual arrival times. Each subsequent
// fracture must be on a lower floor, never on a neighbouring wall.
export function floorImpacts(blocks) {
    const patches = new Map();
    for (const b of blocks) {
        const a = b.deck;
        if (!a || b.impact < 0.42) continue;
        const x = b.x + b.vx * b.impact, z = b.z + b.vz * b.impact;
        const key = a.serial + '/' + Math.floor(x / 2) + '/' + Math.floor(z / 2);
        let patch = patches.get(key);
        if (!patch) {
            patch = { a, x: 0, z: 0, work: 0, time: 0 };
            patches.set(key, patch);
        }
        const work = b.w * b.h * b.d * (b.y - b.floor);
        patch.work += work;
        patch.x += x * work;
        patch.z += z * work;
        patch.time = Math.max(patch.time, b.delay + b.impact);
    }
    const impacts = [];
    for (const p of patches.values()) {
        p.x /= p.work;
        p.z /= p.work;
        if (p.work >= 1.6) impacts.push(p);
    }
    return impacts.sort((a, b) => b.work - a.work).slice(0, 4).sort((a, b) => b.time - a.time);
}

// Recheck the surviving volume at impact. A previous cut can have taken
// the material away or reduced the energy needed to break the remaining lip.
export function punchedFloor({ a, x, z, work }) {
    if (a.gone) return [];
    const radius = Math.min(1.35, 0.36 + 0.23 * Math.sqrt(work));
    const patch = [x - radius, a.y, z - radius, x + radius, a.y + a.h, z + radius];
    const pieces = [];
    let mass = 0;
    for (const b of a.solids || [bounds(a)]) {
        if (!overlaps(patch, b)) continue;
        const cut = [Math.max(b[0], patch[0]), b[1], Math.max(b[2], patch[2]),
            Math.min(b[3], patch[3]), b[4], Math.min(b[5], patch[5])];
        mass += (cut[3] - cut[0]) * (cut[4] - cut[1]) * (cut[5] - cut[2]);
        pieces.push({ a, b: cut });
    }
    return work > mass * 6.5 ? pieces : [];
}
