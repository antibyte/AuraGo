import { bounds, overlaps, FALL, FRACTURE, PAVING, streetHeight } from './erosion.js';
import { finishBuild } from './maps.js';
import { materialGrid, solveGrid } from './lattice.js';

// Active bodies use the same 1/8 m pitch as the ray cutter. Intact spans
// sleep as analytic boxes. Separating at authored joints lets a very large
// building reuse one small grid for every floor, wall and furnishing.
const pitch = 0.125;
const wood = new Set(['crate', 'furniture', 'trim', 'rail', 'stairs', 'support']);
const exempt = new Set(['gate', 'raisedGate', 'hill', 'tree', 'rock', 'reservoir', 'tunnel']);
const eligible = a => a && !a.gone && !a.parent?.gone && !a.lining && !exempt.has(a.kind) &&
    (a.member !== undefined || a.assembly || a.kind === 'crate' || a.kind === 'rubble');

const stone = [790, 6500], timber = [620, 4800], metal = [990, 8800], core = [2520, 20800];

function contact(a, b) {
    // Mortar can bridge one seam. An edge or a corner has no bearing area,
    // even if rounding both boxes would map it to the same lattice cell.
    let seam = false;
    for (let k = 0; k < 3; k++) {
        const overlap = Math.min(a[k + 3], b[k + 3]) - Math.max(a[k], b[k]);
        if (overlap > 1e-7) continue;
        if (seam || overlap < -0.021) return false;
        seam = true;
    }
    return true;
}

// A lattice never holds a double-counted overlap. Scope a vehicle or
// market stall as one body, including separate roof and post colliders.
function body(w, a) {
    const parts = a.assembly ? a.assembly.sections.map(i => w.walls[i]) : [a];
    const box = bounds(a), solid = [];
    for (const p of parts) {
        if (p.gone) continue;
        const b = bounds(p);
        for (let i = 0; i < 3; i++) {
            box[i] = Math.min(box[i], b[i]);
            box[i + 3] = Math.max(box[i + 3], b[i + 3]);
        }
        solid.push(...(p.solids || [b]));
    }
    return { box, solid };
}

// Coalesce only adjacent failed cells. Preserve the exact outside faces,
// including cuts which cross a fraction of a cell, in the collision log.
function fragments(cells, row, layer, box, solid, a, raster) {
    const loose = [];
    // Preserve unsnapped edges of fully detached pieces. A 9 cm post, for
    // example, must not leave a 3 cm strip along the side of its last cell.
    solid = solid.filter(b => {
        const [x, y, z, right, top, far] = raster(b);
        for (let j = y; j < top; j++) for (let k = z; k < far; k++) {
            const i = layer * (j + 1) + row * (k + 1) + x + 1;
            for (let at = i; at < i + right - x; at++) if (cells[at] !== 3) return true;
        }
        loose.push({ a, b, voxel: true });
        return false;
    });
    if (!solid.length) return loose;
    for (let i = layer; i < cells.length - layer; i++) {
        if (cells[i] !== 3) continue;
        const x = i % row - 1, y = Math.floor(i / layer) - 1, z = Math.floor(i % layer / row) - 1;
        let width = 1, depth = 1, height = 1;
        while (cells[i + width] === 3) width++;
        outer: for (;; depth++) {
            for (let u = 0; u < width; u++) if (cells[i + depth * row + u] !== 3) break outer;
        }
        outer: for (;; height++) {
            for (let v = 0; v < depth; v++)
                for (let u = 0; u < width; u++) if (cells[i + height * layer + v * row + u] !== 3) break outer;
        }
        for (let k = 0; k < height; k++) for (let v = 0; v < depth; v++) {
            const j = i + k * layer + v * row;
            cells.fill(0, j, j + width);
        }
        const cut = [box[0] + x * pitch, box[1] + y * pitch, box[2] + z * pitch,
            box[0] + (x + width) * pitch, box[1] + (y + height) * pitch, box[2] + (z + depth) * pitch];
        for (const s of solid) {
            if (!overlaps(s, cut)) continue;
            const b = [Math.max(s[0], cut[0]), Math.max(s[1], cut[1]), Math.max(s[2], cut[2]),
                Math.min(s[3], cut[3]), Math.min(s[4], cut[4]), Math.min(s[5], cut[5])];
            if (b[3] - b[0] > 1e-5 && b[4] - b[1] > 1e-5 && b[5] - b[2] > 1e-5)
                loose.push({ a, b, voxel: true });
        }
    }
    return loose;
}

export function voxelFailure(w, a, backend) {
    return finishBuild(solveBody(w, a, backend));
}

// Other rooms or a replay can reuse the WASM or fallback buffer between slices.
function* pauseGrid(cells) {
    const saved = cells.slice();
    yield;
    cells.set(saved);
}

function* solveBody(w, a, backend, staged = false) {
    const { box, solid } = body(w, a);
    if (!solid.length) return [];
    const size = [0, 1, 2].map(k => Math.ceil((box[k + 3] - box[k]) / pitch - 1e-7));
    const row = size[0] + 2, layer = (size[2] + 2) * row;
    const cells = materialGrid((size[1] + 2) * layer, backend);
    const coord = (value, axis) => Math.round((value - box[axis]) / pitch);
    function raster(b) {
        // A thin post still occupies one cell. A contact, however, can
        // anchor existing material only. Never fill a hole with a support.
        const x = Math.max(0, Math.min(size[0] - 1, coord(b[0], 0)));
        const y = Math.max(0, Math.min(size[1] - 1, coord(b[1], 1)));
        const z = Math.max(0, Math.min(size[2] - 1, coord(b[2], 2)));
        const right = Math.min(size[0], Math.max(x + 1, coord(b[3], 0)));
        const top = Math.min(size[1], Math.max(y + 1, coord(b[4], 1)));
        const far = Math.min(size[2], Math.max(z + 1, coord(b[5], 2)));
        return [x, y, z, right, top, far];
    }
    function paint([x, y, z, right, top, far], pad) {
        for (let j = y; j < top; j++) for (let k = z; k < far; k++) {
            const i = layer * (j + 1) + row * (k + 1) + x + 1;
            if (pad) {
                for (let at = i; at < i + right - x; at++) if (cells[at]) cells[at] = 2;
            } else cells.fill(1, i, i + right - x);
        }
    }
    for (const b of solid) paint(raster(b), false);
    if (box[1] < 0.021) {
        // Street props have no buried foundation. Only pin occupied cells
        // still touching paving, even when the blast missed the prop itself.
        const exposed = w.paving && (a.assembly || a.kind === 'crate');
        for (let i = layer; i < 2 * layer; i++) {
            if (!cells[i]) continue;
            if (exposed) {
                const x = box[0] + (i % row - 0.5) * pitch;
                const z = box[2] + (Math.floor(i % layer / row) - 0.5) * pitch;
                if (streetHeight(w, x, z) < box[1] - 0.021) continue;
            }
            cells[i] = 2;
        }
    }
    const frame = w.frames[a.member];
    if (frame) for (const p of frame.parts) {
        if (p === a || !eligible(p) || (p.kind === 'furniture' && a.kind !== 'furniture')) continue;
        for (const b of p.solids || [bounds(p)]) {
            if (b[1] >= box[4] - 0.02 || !contact(b, box)) continue;
            if (a.kind === 'furniture' && b[1] >= box[1]) continue;
            // Test the surviving solids, not the pre-cut envelope. Project
            // only the shared face onto occupied cells of that particular solid.
            const face = raster(b);
            for (const piece of solid) {
                if (!contact(b, piece) || b[1] >= piece[4] - 1e-7) continue;
                const span = raster(piece);
                for (let k = 0; k < 3; k++) {
                    span[k] = Math.min(span[k + 3] - 1, Math.max(span[k], face[k]));
                    span[k + 3] = Math.max(span[k] + 1, Math.min(span[k + 3], face[k + 3]));
                }
                paint(span, true);
            }
        }
    }
    const [compression, bending] = a.assembly ? (a.assembly.wood ? timber : metal) :
        a.kind === 'spire' ? core : a.kind === 'arch' || a.kind === 'roof' ? [1580, 13000] : wood.has(a.kind) ? timber : stone;
    const split = staged && cells.length >= 18000;
    if (split) yield* pauseGrid(cells);
    const failed = solveGrid(cells, row, layer, compression * 16, bending * 16, backend);
    // A wide floor can shed one cell every tick for seconds. If the
    // redistributed load breaks a second bond, shear the cracked half-metre
    // panels together. Existing holes and anchored cells stay untouched.
    if (!failed) return [];
    if (!a.assembly && (a.kind === 'loft' || a.kind === 'landing' || a.kind === 'roof')) {
        if (split) yield* pauseGrid(cells);
        if (solveGrid(cells, row, layer, compression * 16, bending * 16, backend)) {
            if (split) yield* pauseGrid(cells);
            const panels = Math.ceil(size[0] / 4);
            const cracked = new Uint8Array(panels * Math.ceil(size[2] / 4));
            const panel = i => ((i % row - 1) >> 2) + ((Math.floor(i % layer / row) - 1) >> 2) * panels;
            for (let i = layer; i < cells.length - layer; i++) if (cells[i] === 3) cracked[panel(i)] = 1;
            for (let i = layer; i < cells.length - layer; i++) if (cells[i] === 1 && cracked[panel(i)]) cells[i] = 3;
        }
    }
    return fragments(cells, row, layer, box, solid, a, raster);
}

// A cut through a bearing also wakes every piece resting on that contact.
// Set insertion order is deterministic across worker, replay and fallback.
export function wakeVoxels(w, first) {
    const pending = w.voxelQueue ??= new Set();
    // A single collapse can contain thousands of cuts on the same frame.
    // Test only neighbours still asleep, in their original insertion order.
    const sleeping = new Map();
    for (let i = first; i < w.cuts.length; i++) {
        const c = w.cuts[i], kind = c[7], a = w.walls[c[6]];
        if (kind === PAVING) {
            for (const list of [w.street, w.yards]) for (const obj of list || []) {
                if (!obj.sections || Math.abs(obj.x - c[0]) > 4 + c[3] - c[0] ||
                    Math.abs(obj.z - c[2]) > 4 + c[5] - c[2]) continue;
                const root = w.walls[obj.owner];
                if (eligible(root) && !pending.has(root) &&
                    obj.sections.some(id => overlaps(bounds(w.walls[id]), c))) pending.add(root);
            }
            for (const b of w.fragile || [])
                if (b.kind === 'crate' && eligible(b) && overlaps(bounds(b), c)) pending.add(b);
            continue;
        }
        if (kind !== 0 && kind !== 2 && kind !== 3 && kind !== FALL && kind !== FRACTURE) continue;
        if (eligible(a)) pending.add(a.assembly ? w.walls[a.assembly.owner] : a);
        if (!a || a.member === undefined) continue;
        const frame = w.frames[a.member];
        if (frame.gone || frame.failing) continue;
        let parts = sleeping.get(frame);
        if (!parts) {
            parts = [];
            for (const p of frame.parts) if (eligible(p) && !pending.has(p)) parts.push({ p, box: bounds(p) });
            sleeping.set(frame, parts);
        }
        let write = 0;
        for (const part of parts) {
            if (part.p === a && !a.assembly) continue;
            const b = part.box;
            if (b[0] - c[3] <= .021 && c[0] - b[3] <= .021 &&
                b[2] - c[5] <= .021 && c[2] - b[5] <= .021 && contact(b, c)) pending.add(part.p);
            else parts[write++] = part;
        }
        parts.length = write;
    }
}

function processable(w, a) {
    const frame = w.frames[a.member];
    return eligible(a) && !frame?.gone && !frame?.failing &&
        !w.falling.some(f => !f.released && f.serial === a.serial);
}

// Reserve one body per room. Only the normal damage pass can commit a break.
export function prepareFracture(w, staged = true) {
    const pending = w.voxelQueue;
    if (w.fracture?.loose || (!w.fracture && !pending?.size)) return;
    let budget = staged ? 19000 : 65000;
    while (budget > 0) {
        if (!w.fracture) {
            const a = pending.values().next().value;
            if (!a) return;
            pending.delete(a);
            if (!processable(w, a)) continue;
            w.fracture = { a, solids: a.solids, steps: solveBody(w, a, undefined, staged) };
        }
        const { a, steps } = w.fracture;
        const part = steps.next();
        if (!part.done) return;
        if (part.value.length) {
            w.fracture.loose = part.value;
            return;
        }
        w.fracture = null;
        budget -= Math.max(2500, Math.ceil(a.w * 8) * Math.ceil(a.h * 8) * Math.ceil(a.d * 8));
    }
}

export function fractureTick(g, release) {
    const w = g.world;
    if (w.serverTick == null) prepareFracture(w, false);
    const job = w.fracture;
    if (!job) return false;
    const a = job.a;
    // A changed bearing also wakes its neighbours. Reject stale solutions
    // even when the candidate's own list of solids is unchanged.
    if (w.voxelQueue.has(a) || a.solids !== job.solids || !processable(w, a)) {
        w.fracture = null;
        if (processable(w, a)) w.voxelQueue.add(a);
        return false;
    }
    if (!job.loose) return false;
    w.fracture = null;
    release(g, w.frames[a.member] || a, job.loose);
    return true;
}
