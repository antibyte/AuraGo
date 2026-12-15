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
            api, graph: view(Uint16Array, 0, 19602 * 11), costs: view(Uint16Array, 1, 19602),
            boxes: view(Float64Array, 2, 2048 * 7), held: view(Uint8Array, 3, 2048),
            points: view(Float64Array, 4, 32 * 10), links: view(Float64Array, 5, 128 * 5),
        };
    } catch (error) {
        // Embedded WebViews and restrictive CSPs can disallow compilation.
        if (error instanceof WebAssembly.CompileError || error.name === 'SecurityError') return null;
        throw error;
    }
}
export const kernel = instantiate();

// Rebuild replaces the graph, including both tunnel layers and ladder edges.
// Never alias a cached result to the next query's scratch buffer.
export function routeField(links, goal, k = kernel) {
    if (!k || links.length > k.costs.length) return null;
    if (k.loaded !== links) {
        k.loaded = null;
        for (let i = 0; i < links.length; i++) {
            const row = links[i], base = i * 11;
            if (row.length > 10) return null;
            k.graph[base] = row.length;
            for (let j = 0; j < row.length; j++) k.graph[base + j + 1] = row[j];
        }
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
// A bond carries two indices, minimum and maximum length and stiffness.
export function relax(points, bonds, passes, k = kernel) {
    if (k && points.length <= k.points.length && bonds.length <= k.links.length && passes <= 32) {
        k.points.set(points);
        k.links.set(bonds);
        k.api.relax(points.length / 10, bonds.length / 5, passes);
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
        for (let i = 0; i < points.length; i += 10) {
            points[i] = Math.min(points[i + 6], Math.max(points[i + 5], points[i]));
            points[i + 1] = Math.min(points[i + 9], Math.max(points[i + 4], points[i + 1]));
            points[i + 2] = Math.min(points[i + 8], Math.max(points[i + 7], points[i + 2]));
        }
    }
}
