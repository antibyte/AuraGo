import { clamp } from './maps.js';
import { canopy } from './vegetation.js';
import { streetHeight, overlaps, subtract, DECOR, PAVING, FALL } from './erosion.js';

// When a branch lands, rest the lowest pieces on the present street. Higher
// pieces keep their natural overlap with a lower bough, or drop to meet it.
// Bin only the landing footprint. No resting geometry needs a per-frame tick.
export function settleBranches(world, boxes) {
    const bins = new Map();
    boxes.sort((a, b) => a[1] - b[1]);
    for (const b of boxes) {
        const x0 = Math.floor(b[0] * 2), x1 = Math.floor(b[3] * 2);
        const z0 = Math.floor(b[2] * 2), z1 = Math.floor(b[5] * 2);
        let floor = streetHeight(world, (b[0] + b[3]) / 2, (b[2] + b[5]) / 2);
        for (let x = x0; x <= x1; x++) for (let z = z0; z <= z1; z++) {
            const id = x + 512 * z;
            let near = bins.get(id);
            if (!near) bins.set(id, near = []);
            for (const a of near) {
                if (a[4] > floor && a[0] < b[3] && a[3] > b[0] && a[2] < b[5] && a[5] > b[2])
                    floor = a[4];
            }
            near.push(b);
        }
        const drop = Math.max(0, b[1] - floor);
        b[1] -= drop;
        b[4] -= drop;
    }
}

export function fallenBranches(world, a, crown) {
    const [, ux, uz, extent, pivot] = a.fall;
    const length = a.h - pivot;
    const boxes = [];
    // Project the last quarter turn onto the ground. The underside bends
    // outwards on contact, while the upper boughs retain their volume.
    for (const [x, y, z, w, h, d, tone, shade] of crown) {
        const normal = x * ux + z * uz;
        const side = (z * ux - x * uz) * (1 + clamp(normal * 0.19, 0, 0.37));
        const along = extent + (y - a.h) * (extent - 0.56) / length + Math.max(0, normal) * 0.12;
        const px = a.x + ux * along - uz * side, pz = a.z + uz * along + ux * side;
        const thick = Math.hypot(w * ux, d * uz);
        const wide = Math.hypot(w * uz, d * ux);
        const base = 0.23 - normal * 0.88;
        const curled = Math.max(0.055, thick * clamp(1.05 - normal, 0.4, 1));
        const py = Math.max(base, curled * 0.5 + 0.022 + 0.044 * Math.abs(Math.sin(x * 13 + z)));
        const rx = Math.hypot(h * ux, wide * uz) / 2, rz = Math.hypot(h * uz, wide * ux) / 2;
        boxes.push([px - rx, py - curled / 2, pz - rz, px + rx, py + curled / 2, pz + rz,
            tone, (shade ?? 1) * (py < 0.23 ? 0.83 : 1)]);
    }
    settleBranches(world, boxes);
    return boxes;
}

// Use the same seeded tree as the renderer, independent of graphics quality.
// Generate the source shapes once per site, only when a tree actually falls.
const trees = new Map();
function branches(world, trunk) {
    if (!trees.has(world.index)) {
        const shapes = [];
        let active, layer;
        canopy(world, (x, y, z, w, h, d) => {
            if (layer === 'crown') active.boxes.push([x - active.x, y, z - active.z, w, h, d]);
        }, i => {
            const a = world.trees[i];
            active = shapes[i] = { x: a.x, z: a.z, boxes: [] };
        }, undefined, key => { layer = key; });
        trees.set(world.index, shapes);
    }
    return trees.get(world.index)[world.trees.indexOf(trunk)].boxes;
}

// Binary bounds keep the per-ray cost small even with many fallen trees.
function partition(boxes) {
    if (!boxes.length) return null;
    const b = boxes[0].slice(0, 6);
    for (const piece of boxes) for (let i = 0; i < 3; i++) {
        b[i] = Math.min(b[i], piece[i]);
        b[i + 3] = Math.max(b[i + 3], piece[i + 3]);
    }
    if (boxes.length <= 8) return { b, boxes };
    let k = 0;
    for (let i = 1; i < 3; i++) if (b[i + 3] - b[i] > b[k + 3] - b[k]) k = i;
    boxes.sort((p, q) => p[k] + p[k + 3] - q[k] - q[k + 3]);
    const half = boxes.length >> 1;
    return { b, left: partition(boxes.slice(0, half)), right: partition(boxes.slice(half)) };
}

export function screenCrown(w, trunk) {
    const boxes = fallenBranches(w, trunk, branches(w, trunk));
    (w.crowns ??= []).push({ boxes, root: partition(boxes), cursor: w.cuts.length });
}

function intersects(b, x, y, z, ax, ay, az, limit) {
    const l = (b[0] - x) * ax, r = (b[3] - x) * ax;
    const d = (b[1] - y) * ay, u = (b[4] - y) * ay;
    const n = (b[2] - z) * az, f = (b[5] - z) * az;
    return Math.max(0, Math.min(l, r), Math.min(d, u), Math.min(n, f)) <
        Math.min(limit, Math.max(l, r), Math.max(d, u), Math.max(n, f));
}

function blocked(node, x, y, z, ax, ay, az, limit) {
    if (!node || !intersects(node.b, x, y, z, ax, ay, az, limit)) return false;
    if (!node.boxes) return blocked(node.left, x, y, z, ax, ay, az, limit) ||
        blocked(node.right, x, y, z, ax, ay, az, limit);
    for (const box of node.boxes) if (intersects(box, x, y, z, ax, ay, az, limit)) return true;
    return false;
}

export function foliageBlocks(w, x, y, z, ax, ay, az, limit) {
    for (const crown of w.crowns) {
        if (!crown.root) continue;
        let dirty = false;
        for (; crown.cursor < w.cuts.length; crown.cursor++) {
            const c = w.cuts[crown.cursor];
            if (c[7] !== DECOR && c[7] !== PAVING && c[7] !== 2 && c[7] !== FALL) continue;
            if (!overlaps(c, crown.root.b)) continue;
            dirty = true;
            crown.boxes = subtract(crown.boxes, c);
        }
        if (dirty) {
            settleBranches(w, crown.boxes);
            crown.root = partition(crown.boxes);
        }
        if (blocked(crown.root, x, y, z, ax, ay, az, limit)) return true;
    }
    return false;
}
