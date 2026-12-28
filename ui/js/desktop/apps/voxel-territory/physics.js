import { binary } from './physics-data.js';

// Each worker / window gets its own instance. One crossing per path field,
// damaged structure or complete constraint pass. No shared-memory headers,
// network request, dynamic memory growth or per-node calls into JavaScript.
function instantiate() {
    if (typeof WebAssembly !== 'object') return null;
    try {
        const bytes = Uint8Array.from(atob(binary), ch => ch.charCodeAt(0));
        const api = new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports;
        const view = (Type, key, size) => new Type(api.memory.buffer, api.area(key), size);
        return {
            cells: view(Uint8Array, 7, 327680),
            api, graph: view(Uint16Array, 0, 19602 * 11), costs: view(Uint16Array, 1, 19602),
            boxes: view(Float64Array, 2, 16384 * 7), held: view(Uint8Array, 3, 16384),
            points: view(Float64Array, 4, 32 * 10), links: view(Float64Array, 5, 128 * 5),
            hinges: view(Float64Array, 6, 16 * 6),
        };
    } catch (error) {
        // Embedded WebViews and restrictive CSPs can disallow compilation.
        if (error instanceof WebAssembly.CompileError || error.name === 'SecurityError') return null;
        throw error;
    }
}
export const kernel = instantiate();

// Only the server pack defines this binding. Browsers use the same Rust via WASM.
const motion = typeof VT_NATIVE !== 'undefined' ? VT_NATIVE : kernel?.api;
export const stride = motion?.stride ?? ((height, prone, sprint, diagonal) =>
    (prone ? 1.85 : height < 1.5 ? 3 : sprint ? 8.6 : 5.8) / (diagonal ? Math.SQRT2 : 1));
export const bodyEntry = motion?.body_entry ?? ((forward, origin, side, top, u, v, radius, height) => {
    const length = u * u + v * v, dot = side * u + top * v;
    const d = dot * dot - length * (side * side + top * top - radius * radius);
    if (d < 0) return Infinity;
    const root = Math.sqrt(d);
    let lo = length ? (dot - root) / length : -Infinity;
    let hi = length ? (dot + root) / length : Infinity;
    if (Math.abs(forward) > 1e-8) {
        const start = origin / forward, end = (origin + height) / forward;
        lo = Math.max(lo, Math.min(start, end));
        hi = Math.min(hi, Math.max(start, end));
    } else if (-origin < 0 || -origin > height) return Infinity;
    return hi > 0 && lo <= hi ? Math.max(0, lo) : Infinity;
});

function uploadRow(k, links, i) {
    const row = links[i], base = i * 11;
    if (row.length > 10) return false;
    k.graph[base] = row.length;
    for (let j = 0; j < row.length; j++) k.graph[base + j + 1] = row[j];
    return true;
}

// Patch only the graph actually resident in WASM. A different match,
// oversized row or unavailable kernel falls back to the full load below.
export function updateRoutes(previous, links, changed, k = kernel) {
    if (!k || k.loaded !== previous || links.length !== previous.length) return;
    k.loaded = null;
    for (const i of changed) if (!uploadRow(k, links, i)) return;
    k.loaded = links;
}

// Rebuild replaces the graph, including both tunnel layers and ladder edges.
// Never alias a cached result to the next query's scratch buffer.
export function routeField(links, goal, k = kernel) {
    if (!k || links.length > k.costs.length) return null;
    if (k.loaded !== links) {
        k.loaded = null;
        for (let i = 0; i < links.length; i++) if (!uploadRow(k, links, i)) return null;
        k.loaded = links;
    }
    k.api.routes(links.length, goal);
    return k.costs.slice(0, links.length);
}

export function connections(cells, k = kernel) {
    if (!k || cells.length > k.held.length) return null;
    for (let i = 0; i < cells.length; i++) {
        const { a, b } = cells[i];
        for (let j = 0; j < 6; j++) k.boxes[i * 7 + j] = b[j];
        k.boxes[i * 7 + 6] = +(a.kind === 'furniture');
    }
    k.api.attached(cells.length);
    return cells.filter((cell, i) => !k.held[i]);
}

// Point layout: xyz, inverse mass, floor, X and Z limits, ceiling.
// The oriented torso axis and the line between the two extremities
// define the preferred bend direction even when the actor rolls over.
// Project along that normal and distribute the correction by inverse
// mass. The cone allows limbs to turn outward without folding backwards.
function hinge(p, links, k) {
    const a = 10 * links[k], b = 10 * links[k + 1], c = 10 * links[k + 2];
    const l = 10 * links[k + 3], r = 10 * links[k + 4];
    const ux = p[r] - p[l], uy = p[r + 1] - p[l + 1], uz = p[r + 2] - p[l + 2];
    const x = p[c] - p[a], y = p[c + 1] - p[a + 1], z = p[c + 2] - p[a + 2];
    const nx = uy * z - uz * y, ny = uz * x - ux * z, nz = ux * y - uy * x;
    const length = Math.sqrt(nx * nx + ny * ny + nz * nz);
    if (length < 1e-6) return;
    const hx = p[b] - p[a], hy = p[b + 1] - p[a + 1], hz = p[b + 2] - p[a + 2];
    const t = Math.min(1, Math.max(0, (hx * x + hy * y + hz * z) / (x * x + y * y + z * z)));
    const dx = hx - t * x, dy = hy - t * y, dz = hz - t * z;
    const bend = (dx * nx + dy * ny + dz * nz) / length;
    const limit = 0.008 + links[k + 5] * Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (bend >= limit) return;
    const u = (1 - t) * p[a + 3], v = p[b + 3], w = t * p[c + 3];
    const divisor = ((1 - t) * u + v + t * w) * length;
    if (divisor < 1e-9) return;
    const scale = 0.52 * (limit - bend) / divisor;
    for (let axis = 0; axis < 3; axis++) {
        const correction = (axis === 0 ? nx : axis === 1 ? ny : nz) * scale;
        p[a + axis] -= correction * u;
        p[b + axis] += correction * v;
        p[c + axis] -= correction * w;
    }
}

const free = new Float64Array();
// A bond carries two indices, minimum and maximum length and stiffness.
export function relax(points, bonds, passes, k = kernel, hinges = free) {
    if (k && points.length <= k.points.length && bonds.length <= k.links.length &&
        hinges.length <= k.hinges.length && passes <= 32) {
        k.points.set(points);
        k.links.set(bonds);
        if (hinges.length) k.hinges.set(hinges);
        k.api.relax(points.length / 10, bonds.length / 5, passes, hinges.length / 6);
        points.set(k.points.subarray(0, points.length));
        return;
    }
    for (let step = 0; step < passes; step++) {
        for (let b = 0; b < bonds.length; b += 5) {
            const i = 10 * bonds[b], j = 10 * bonds[b + 1];
            const x = points[j] - points[i], y = points[j + 1] - points[i + 1], z = points[j + 2] - points[i + 2];
            const d = Math.sqrt(x * x + y * y + z * z);
            const min = bonds[b + 2], max = bonds[b + 3];
            const a = points[i + 3], c = points[j + 3];
            if ((d >= min && d <= max) || d < 1e-8 || a + c === 0) continue;
            const scale = (d - (d < min ? min : max)) * bonds[b + 4] / (d * (a + c));
            for (let axis = 0; axis < 3; axis++) {
                const delta = (points[j + axis] - points[i + axis]) * scale;
                points[i + axis] += delta * a;
                points[j + axis] -= delta * c;
            }
        }
        for (let i = 0; i < hinges.length; i += 6) hinge(points, hinges, i);
        for (let i = 0; i < points.length; i += 10) {
            points[i] = Math.min(points[i + 6], Math.max(points[i + 5], points[i]));
            points[i + 1] = Math.min(points[i + 9], Math.max(points[i + 4], points[i + 1]));
            points[i + 2] = Math.min(points[i + 8], Math.max(points[i + 7], points[i + 2]));
        }
    }
}
