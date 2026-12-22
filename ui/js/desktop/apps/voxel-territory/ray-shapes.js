// The real shape of a moving part for the ray scene. Uniforms, weapons and gear
// are drawn as the outer faces of small voxel models: this turns those faces
// back into a few axis-aligned boxes that enclose exactly the same volume.

// Coordinates closer than this are the same grid line.
const SNAP = 1e-5;
const MOST_CELLS = 1 << 18;

function lines(position, axis) {
    const values = [];
    for (let i = 0; i < position.count; i++) values.push(position.array[i * 3 + axis]);
    values.sort((a, b) => a - b);
    const out = [values[0]];
    for (const v of values) if (v - out[out.length - 1] > SNAP) out.push(v);
    return out;
}
const lineAt = (list, v) => {
    let low = 0, high = list.length - 1;
    while (low < high) {
        const mid = (low + high) >> 1;
        if (list[mid] < v - SNAP) low = mid + 1;
        else high = mid;
    }
    return low;
};

// Boxes as [lo x, y, z, hi x, y, z, face vertex]; the vertex gives colour and
// finish. Null when the geometry is not a closed set of axis-aligned faces.
export function shapeBoxes(geometry) {
    const position = geometry.attributes.position, index = geometry.index?.array;
    if (!position || position.itemSize !== 3 || position.isInterleavedBufferAttribute || !position.count) return null;
    const triangles = (index ? index.length : position.count) / 3;
    const grid = [0, 1, 2].map(a => lines(position, a));
    const [nx, ny, nz] = grid.map(list => list.length - 1);
    if (!(nx > 0 && ny > 0 && nz > 0) || nx * ny * nz > MOST_CELLS) return null;
    const size = [nx, ny, nz], step = [1, nx, nx * ny];
    // Faces across x decide what is inside, by parity along each column.
    const flips = new Uint8Array((nx + 1) * ny * nz);
    // The vertex of the face that touches a cell from outside, plus one.
    const skin = new Int32Array(nx * ny * nz);
    const p = position.array, corner = [0, 0, 0], low = [0, 0, 0], high = [0, 0, 0];
    for (let t = 0; t < triangles; t++) {
        for (let c = 0; c < 3; c++) corner[c] = index ? index[t * 3 + c] : t * 3 + c;
        for (let a = 0; a < 3; a++) {
            const u = p[corner[0] * 3 + a], v = p[corner[1] * 3 + a], w = p[corner[2] * 3 + a];
            low[a] = lineAt(grid[a], Math.min(u, v, w));
            high[a] = lineAt(grid[a], Math.max(u, v, w));
        }
        const flat = low[0] === high[0] ? 0 : low[1] === high[1] ? 1 : low[2] === high[2] ? 2 : -1;
        if (flat < 0) return null;
        const b = (flat + 1) % 3, c = (flat + 2) % 3;
        // The two triangles of a rectangle share its cells: take the one
        // whose right angle lies on the lower corner of its first edge.
        let atLow = 0;
        for (const v of corner) {
            const onB = lineAt(grid[b], p[v * 3 + b]), onC = lineAt(grid[c], p[v * 3 + c]);
            if ((onB === low[b] || onB === high[b]) && (onC === low[c] || onC === high[c])) atLow++;
        }
        if (atLow !== 3) return null;
        const first = corner[0], cell = [0, 0, 0];
        for (let i = low[b]; i < high[b]; i++) for (let j = low[c]; j < high[c]; j++) {
            cell[b] = i;
            cell[c] = j;
            for (const side of [low[flat] - 1, low[flat]]) {
                if (side < 0 || side >= size[flat]) continue;
                cell[flat] = side;
                skin[cell[0] + nx * (cell[1] + ny * cell[2])] = first + 1;
            }
        }
        if (flat !== 0) continue;
        // A rectangle arrives as two triangles: each counts for half.
        for (let j = low[1]; j < high[1]; j++)
            for (let k = low[2]; k < high[2]; k++) flips[low[0] + (nx + 1) * (j + ny * k)]++;
    }
    const solid = new Uint8Array(nx * ny * nz);
    let filled = 0;
    for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) {
        let within = 0;
        for (let i = 0; i <= nx; i++) {
            const faces = flips[i + (nx + 1) * (j + ny * k)];
            // Two triangles make one crossing; an odd count means a slanted cut.
            if (faces & 1) return null;
            within ^= (faces >> 1) & 1;
            if (i < nx && within) {
                solid[i + nx * (j + ny * k)] = 1;
                filled++;
            }
        }
        if (within) return null;
    }
    if (!filled) return null;

    // Colours that look alike share a box; cells without a face match any.
    const colour = geometry.attributes.color, finish = geometry.attributes.vtSurface;
    const shade = v => {
        if (!colour) return 1;
        const q = x => Math.round(Math.sqrt(Math.max(0, x)) * 10);
        return 1 + q(colour.getX(v)) + 32 * (q(colour.getY(v)) + 32 * (q(colour.getZ(v)) + 32 * (finish?.getX(v) ?? 0)));
    };
    const shades = new Int32Array(solid.length);
    for (let c = 0; c < solid.length; c++) if (skin[c]) shades[c] = shade(skin[c] - 1);
    const done = new Uint8Array(solid.length), boxes = [], from = [0, 0, 0], to = [0, 0, 0];
    for (let c = 0; c < solid.length; c++) {
        // Hidden cells need no box of their own.
        if (!solid[c] || done[c] || !shades[c]) continue;
        const own = shades[c];
        from[0] = c % nx;
        from[1] = Math.floor(c / nx) % ny;
        from[2] = Math.floor(c / (nx * ny));
        for (let a = 0; a < 3; a++) to[a] = from[a] + 1;
        const fits = (axis, at) => {
            const b = (axis + 1) % 3, d = (axis + 2) % 3;
            for (let i = from[b]; i < to[b]; i++) for (let j = from[d]; j < to[d]; j++) {
                const q = at * step[axis] + i * step[b] + j * step[d];
                if (!solid[q] || (shades[q] && shades[q] !== own)) return false;
            }
            return true;
        };
        // Grow both ways, over cells another box already covers as well.
        for (let a = 0; a < 3; a++) {
            while (to[a] < size[a] && fits(a, to[a])) to[a]++;
            while (from[a] > 0 && fits(a, from[a] - 1)) from[a]--;
        }
        for (let k = from[2]; k < to[2]; k++) for (let j = from[1]; j < to[1]; j++)
            done.fill(1, from[0] + nx * (j + ny * k), to[0] + nx * (j + ny * k));
        boxes.push([grid[0][from[0]], grid[1][from[1]], grid[2][from[2]],
            grid[0][to[0]], grid[1][to[1]], grid[2][to[2]], skin[c] - 1]);
    }
    return boxes;
}

// A threaded box tree over 'boxes' (arrays that start with lo and hi), in depth
// first order: 'skip' is the index behind a node's subtree, a leaf has 'box'.
export function boxTree(boxes) {
    const nodes = [];
    (function split(list) {
        const node = { lo: [Infinity, Infinity, Infinity], hi: [-Infinity, -Infinity, -Infinity], box: null, skip: 0 };
        for (const box of list) for (let a = 0; a < 3; a++) {
            node.lo[a] = Math.min(node.lo[a], box[a]);
            node.hi[a] = Math.max(node.hi[a], box[a + 3]);
        }
        nodes.push(node);
        if (list.length === 1) node.box = list[0];
        else {
            const wide = [0, 1, 2].map(a => node.hi[a] - node.lo[a]), axis = wide.indexOf(Math.max(...wide));
            list.sort((p, q) => p[axis] + p[axis + 3] - q[axis] - q[axis + 3]);
            split(list.slice(0, list.length >> 1));
            split(list.slice(list.length >> 1));
        }
        node.skip = nodes.length;
    })(boxes.slice());
    return nodes;
}

// The same threaded tree for bounds that change every frame, without a single
// allocation. Items are records of eight floats with lo at 0 and hi at 4; a
// node is written as lo, link, hi, data. A leaf has the top bit of its link set
// by 'leaf', an inner node links to the index behind its subtree.
export function treeBuilder(most) {
    const order = new Int32Array(most);
    let mid = new Float32Array(most);
    let items, out, words, base, leaf, count;
    function split(from, to) {
        const node = base + count++ * 8;
        let lx = Infinity, ly = Infinity, lz = Infinity, hx = -Infinity, hy = -Infinity, hz = -Infinity;
        for (let i = from; i < to; i++) {
            const k = order[i] * 8;
            if (items[k] < lx) lx = items[k];
            if (items[k + 1] < ly) ly = items[k + 1];
            if (items[k + 2] < lz) lz = items[k + 2];
            if (items[k + 4] > hx) hx = items[k + 4];
            if (items[k + 5] > hy) hy = items[k + 5];
            if (items[k + 6] > hz) hz = items[k + 6];
        }
        out[node] = lx;
        out[node + 1] = ly;
        out[node + 2] = lz;
        out[node + 4] = hx;
        out[node + 5] = hy;
        out[node + 6] = hz;
        if (to - from === 1) {
            leaf(order[from], words, node);
            return;
        }
        const x = hx - lx, y = hy - ly, z = hz - lz;
        const axis = x >= y && x >= z ? 0 : y >= z ? 1 : 2;
        for (let i = from; i < to; i++) {
            const k = order[i] * 8;
            mid[order[i]] = items[k + axis] + items[k + 4 + axis];
        }
        // Quickselect: the lower half of the centres goes left.
        const half = (from + to) >> 1;
        for (let low = from, high = to - 1; low < high;) {
            const pivot = mid[order[(low + high) >> 1]];
            let i = low, j = high;
            while (i <= j) {
                while (mid[order[i]] < pivot) i++;
                while (mid[order[j]] > pivot) j--;
                if (i <= j) {
                    const held = order[i];
                    order[i++] = order[j];
                    order[j--] = held;
                }
            }
            if (half <= j) high = j;
            else if (half >= i) low = i;
            else break;
        }
        split(from, half);
        split(half, to);
        words[node + 3] = count;
    }
    // Build over ids[0..n) (or the first n items) into 'target' from word
    // 'start' on. Returns the number of nodes.
    return function build(list, ids, n, target, targetWords, start, mark) {
        items = list;
        out = target;
        words = targetWords;
        base = start;
        leaf = mark;
        count = 0;
        for (let i = 0; i < n; i++) order[i] = ids ? ids[i] : i;
        if (ids) {
            // 'mid' is indexed by item: it must reach the largest id.
            let top = 0;
            for (let i = 0; i < n; i++) if (ids[i] > top) top = ids[i];
            if (top >= mid.length) mid = new Float32Array(Math.ceil((top + 1) * 1.5));
        }
        if (n) split(0, n);
        return count;
    };
}
