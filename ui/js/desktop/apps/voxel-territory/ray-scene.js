// CPU side of the ray-traced Ultra level: reads the boxes of the Three scene,
// keeps the static half-metre grid and the grid of moving boxes up to date and
// uploads both with the lamps. gpu-trace.js holds the matching WGSL.
import { boxTree, shapeBoxes, treeBuilder } from './ray-shapes.js';

const IGNORED = 0, STATIC = 1, MOVING_BOXES = 2, HULL = 3, INSTANCED = 4;
const GATHER = 12288;
// A box face on a cell boundary does not reach into the next cell.
const EDGE = 0.001;

// Dirty ranges, tracked in pages so that neighbouring writes merge.
function pages(shift, size) {
    let flags = new Uint8Array((size >> shift) + 4), low = Infinity, high = -1;
    return {
        mark(i) {
            const p = i >> shift;
            flags[p] = 1;
            if (p < low) low = p;
            if (p > high) high = p;
        },
        all() {
            low = 0;
            high = (size - 1) >> shift;
            flags.fill(1, 0, high + 1);
        },
        reset(length) {
            size = length;
            flags = new Uint8Array((size >> shift) + 4);
            low = Infinity;
            high = -1;
        },
        flush(write) {
            for (let p = low; p <= high; p++) {
                if (!flags[p]) continue;
                let end = p;
                while (end < high && (flags[end + 1] || flags[end + 2] || flags[end + 3])) end++;
                write(p << shift, Math.min(size, (end + 1) << shift));
                flags.fill(0, p, end + 1);
                p = end;
            }
            low = Infinity;
            high = -1;
        },
    };
}

const encode = v => Math.round(255 * Math.sqrt(Math.max(0, Math.min(2, v)) / 2));
const colourWord = (r, g, b, finish) => (encode(r) | (encode(g) << 8) | (encode(b) << 16) | ((finish & 255) << 24)) >>> 0;
const linear = hex => [16, 8, 0].map(s => {
    const c = ((hex >> s) & 255) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});

function axisAligned(e) {
    let rows = 0;
    for (let c = 0; c < 12; c += 4) {
        const x = Math.abs(e[c]) > 1e-5, y = Math.abs(e[c + 1]) > 1e-5, z = Math.abs(e[c + 2]) > 1e-5;
        if (x + y + z > 1) return false;
        rows |= (x ? 1 : 0) | (y ? 2 : 0) | (z ? 4 : 0);
    }
    return rows === 7;
}

export function rayScene(device, layouts, layout, noise) {
    const [OX, OY, OZ] = layout.origin, [SX, SY, SZ] = layout.size;
    const PER = 1 / layout.cell, CELLS = SX * SY * SZ, MOVERS = layout.movers, LAMPS = layout.lights;
    const STATIC_AT = MOVERS * 4;
    // The trees of the movers and of the far boxes: a header of eight words with
    // the node count, then eight words per node. The far one sits behind the
    // near cells.
    const FAR = layout.far, FAR_WORDS = 8 + FAR * 16, MOVER_WORDS = 8 + MOVERS * 16;
    const HANDS = layout.hands, WORLD = MOVERS - HANDS;
    const usage = GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST | GPUBufferUsage.COPY_SRC;
    const buffer = (label, size) => device.createBuffer({ label, size, usage });

    // Static grid. An occupied cell word is count << 24 | offset, an empty one
    // the level of the largest empty aligned block around it.
    const cells = new Uint32Array(CELLS), ordinals = new Int32Array(CELLS);
    const levels = [null];
    for (let l = 1; l <= 4; l++) {
        const x = Math.ceil(SX / (1 << l)), y = Math.ceil(SY / (1 << l)), z = Math.ceil(SZ / (1 << l));
        levels.push({ x, z, used: new Uint16Array(x * y * z) });
    }
    let refs, tail, ordCount, ordCell, ordOffset, ordSize;
    let boxData, boxWords, boxCap, boxTop, freeIds, freeCount, liveBoxes, dropped, alive;
    const cellPages = pages(8, CELLS), refPages = pages(8, 0), boxPages = pages(5, 0);

    const gpu = {};
    let generation = 0, cacheSlots = 0;
    const tiles = layout.tiles, TILE_LAYERS = tiles.layers.length + 1;
    const masks = new Uint32Array(tiles.across[0] * tiles.across[1] * TILE_LAYERS * 4);
    gpu.cells = buffer('Ray cells', (CELLS + FAR_WORDS + masks.length) * 4);
    gpu.lights = buffer('Ray lights', (LAMPS * 2 + layout.noise * layout.noise / 4) * 16);
    const farData = new Float32Array(FAR_WORDS), farWords = new Uint32Array(farData.buffer);
    const farIds = new Int32Array(FAR), farTree = treeBuilder(FAR);
    let farDirty = true, farBoxes = 0;
    {
        const bytes = atob(noise), mask = new Float32Array(bytes.length);
        for (let i = 0; i < bytes.length; i++) mask[i] = (bytes.charCodeAt(i) + 0.5) / 256;
        device.queue.writeBuffer(gpu.lights, LAMPS * 32, mask);
    }
    function replace(name, label, size) {
        gpu[name]?.destroy();
        gpu[name] = buffer(label, size);
        generation++;
    }
    const moverData = new Float32Array(MOVER_WORDS), moverWords = new Uint32Array(moverData.buffer);
    const handData = new Float32Array(8 + HANDS * 16), handWords = new Uint32Array(handData.buffer);
    replace('movers', 'Ray movers', moverData.byteLength + handData.byteLength);

    let records, present, sceneSeen = null, stamp = 0;

    let dirtyGrid = false;
    const fittings = [], clusters = [], joined = new Map(), glowing = new Set(), wired = [], noted = new Set();
    let glowDirty = false;
    function reset(boxes = 1024) {
        clusters.length = fittings.length = wired.length = 0;
        joined.clear();
        glowing.clear();
        noted.clear();
        glowDirty = true;
        records = new WeakMap();
        present = [];
        if (dirtyGrid) {
            cells.fill(0);
            ordinals.fill(0);
            for (let l = 1; l <= 4; l++) levels[l].used.fill(0);
            dirtyGrid = false;
        }
        boxCap = boxes;
        boxData = new Float32Array(boxCap * 8);
        boxWords = new Uint32Array(boxData.buffer);
        freeIds = new Int32Array(boxCap);
        boxTop = freeCount = liveBoxes = dropped = tail = ordCount = 0;
        refs = new Uint32Array(1024);
        ordCell = new Int32Array(1024);
        ordOffset = new Uint32Array(1024);
        ordSize = new Uint8Array(1024);
        boxPages.reset(boxCap);
        refPages.reset(refs.length);
        cellPages.reset(CELLS);
        alive = new Uint8Array(boxCap);
        farDirty = true;
        shapes = new WeakMap();
        unit = null;
        replace('boxes', 'Ray boxes', (STATIC_AT + boxCap * 2) * 16);
        replace('refs', 'Ray refs', refs.byteLength);
        cacheSlots = 1024 * 6;
        replace('cache', 'Ray radiance cache', cacheSlots * 8);
        cellPages.all();
    }
    // Box trees of moving parts, one per geometry. They live among the static
    // boxes, listed in no grid.
    var shapes, unit;
    reset();

    // ---- static boxes -------------------------------------------------------

    // Cell range of the box at 'data[at]': x0, x1, y0, y1, z0, z1.
    const range = new Int32Array(6);
    function cellRange(data, at) {
        for (let a = 0; a < 3; a++) {
            const o = a === 0 ? OX : a === 1 ? OY : OZ, n = a === 0 ? SX : a === 1 ? SY : SZ;
            const lo = data[at + a], hi = data[at + 4 + a];
            let from = Math.floor((lo - o) * PER + EDGE), to = Math.floor((hi - o) * PER - EDGE);
            if (to < from) to = from;
            if (from >= n || to < 0 || !(hi >= lo)) return false;
            range[2 * a] = from < 0 ? 0 : from;
            range[2 * a + 1] = to >= n ? n - 1 : to;
        }
        return true;
    }

    function levelAt(x, y, z) {
        let l = 4;
        for (; l > 0; l--) {
            const m = levels[l];
            if (!m.used[(x >> l) + m.x * ((z >> l) + m.z * (y >> l))]) break;
        }
        return l;
    }
    // A first box in a cell shrinks the empty blocks around it.
    function occupy(x, y, z) {
        let top = 0;
        for (let l = 1; l <= 4; l++) {
            const m = levels[l];
            if (m.used[(x >> l) + m.x * ((z >> l) + m.z * (y >> l))]++ === 0) top = l;
        }
        if (!top) return;
        const size = 1 << top, x0 = x & -size, y0 = y & -size, z0 = z & -size;
        for (let j = y0; j < Math.min(SY, y0 + size); j++)
            for (let k = z0; k < Math.min(SZ, z0 + size); k++)
                for (let i = x0; i < Math.min(SX, x0 + size); i++) {
                    const c = i + SX * (k + SZ * j);
                    if (cells[c] >= 0x1000000) continue;
                    const level = levelAt(i, j, k);
                    if (cells[c] === level) continue;
                    cells[c] = level;
                    cellPages.mark(c);
                }
    }
    function release(x, y, z) {
        for (let l = 1; l <= 4; l++) {
            const m = levels[l];
            m.used[(x >> l) + m.x * ((z >> l) + m.z * (y >> l))]--;
        }
    }

    function ordinalRoom(count) {
        if (count <= ordCell.length) return;
        const length = Math.max(count, ordCell.length * 2);
        const grow = (old, Type) => {
            const next = new Type(length);
            next.set(old);
            return next;
        };
        ordCell = grow(ordCell, Int32Array);
        ordOffset = grow(ordOffset, Uint32Array);
        ordSize = grow(ordSize, Uint8Array);
    }
    // Rewrite all lists back to back with a little room each.
    function compact() {
        let need = 0;
        for (let o = 0; o < ordCount; o++) need += 3 + (cells[ordCell[o]] >>> 24);
        const next = new Uint32Array(Math.max(refs.length, Math.ceil(need * 1.5) + 65536));
        let at = 0;
        for (let o = 0; o < ordCount; o++) {
            const c = ordCell[o], word = cells[c], count = word >>> 24;
            next[at] = o;
            if (count) {
                const from = (word & 0xffffff) + 1;
                for (let i = 0; i < count; i++) next[at + 1 + i] = refs[from + i];
                cells[c] = ((count << 24) | at) >>> 0;
                cellPages.mark(c);
            }
            ordOffset[o] = at;
            ordSize[o] = Math.min(255, count + 2);
            at += 1 + ordSize[o];
        }
        const grown = next.length !== refs.length;
        refs = next;
        tail = at;
        refPages.reset(refs.length);
        if (grown) replace('refs', 'Ray refs', refs.byteLength);
        for (let i = 0; i < tail; i += 256) refPages.mark(i);
    }

    function addRef(x, y, z, id) {
        const c = x + SX * (z + SZ * y);
        let word = cells[c], count = word >= 0x1000000 ? word >>> 24 : 0, o = ordinals[c] - 1;
        if (count === 255) {
            dropped++;
            return;
        }
        if (o < 0) {
            ordinalRoom(ordCount + 1);
            o = ordCount++;
            ordinals[c] = o + 1;
            ordCell[o] = c;
            ordSize[o] = 0;
        }
        if (!count) occupy(x, y, z);
        if (count >= ordSize[o]) {
            const size = Math.min(255, count + 3 + (count >> 2));
            if (tail + 1 + size > refs.length) compact();
            word = cells[c];
            const old = count ? (word & 0xffffff) + 1 : 0;
            for (let i = 0; i < count; i++) refs[tail + 1 + i] = refs[old + i];
            refs[tail] = o;
            ordOffset[o] = tail;
            ordSize[o] = size;
            for (let i = tail; i < tail + 1 + size; i += 256) refPages.mark(i);
            refPages.mark(tail + size);
            tail += 1 + size;
        }
        const offset = ordOffset[o];
        refs[offset + 1 + count] = id;
        refPages.mark(offset + 1 + count);
        cells[c] = (((count + 1) << 24) | offset) >>> 0;
        cellPages.mark(c);
    }
    function removeRef(x, y, z, id) {
        const c = x + SX * (z + SZ * y), word = cells[c];
        if (word < 0x1000000) return;
        const offset = word & 0xffffff;
        let count = word >>> 24, i = offset + 1;
        const end = i + count;
        while (i < end && refs[i] !== id) i++;
        if (i === end) return;
        refs[i] = refs[offset + count];
        refPages.mark(i);
        count--;
        cellPages.mark(c);
        if (count) cells[c] = ((count << 24) | offset) >>> 0;
        else {
            // The cell keeps level 0 and its ordinal. That is always safe.
            cells[c] = 0;
            release(x, y, z);
        }
    }
    function visitCells(id, fn) {
        if (!cellRange(boxData, id * 8)) return;
        const x0 = range[0], x1 = range[1], y0 = range[2], y1 = range[3], z0 = range[4], z1 = range[5];
        for (let y = y0; y <= y1; y++)
            for (let z = z0; z <= z1; z++)
                for (let x = x0; x <= x1; x++) fn(x, y, z, id);
    }

    // Does the box reach outside the near grid?
    function outside(id) {
        const k = id * 8;
        return boxData[k] < OX || boxData[k + 1] < OY || boxData[k + 2] < OZ ||
            boxData[k + 4] > OX + SX / PER || boxData[k + 5] > OY + SY / PER || boxData[k + 6] > OZ + SZ / PER;
    }
    const farLeaf = (id, words, node) => {
        words[node + 3] = 0x80000000;
        words[node + 7] = id;
    };
    // A few thousand boxes that hardly ever change: built anew when they do.
    function buildFar() {
        let n = 0;
        for (let id = 0; id < boxTop; id++) {
            if (!alive[id] || !outside(id)) continue;
            if (n === FAR) dropped++;
            else farIds[n++] = id;
        }
        const nodes = farTree(boxData, farIds, n, farData, farWords, 8, farLeaf);
        farWords[0] = nodes;
        farBoxes = n;
        device.queue.writeBuffer(gpu.cells, CELLS * 4, farData, 0, 8 + nodes * 8);
        farDirty = false;
    }

    function grow(needed) {
            boxCap = Math.max(needed, Math.ceil(boxCap * 1.5));
            const living = new Uint8Array(boxCap);
            living.set(alive);
            alive = living;
            const next = new Float32Array(boxCap * 8);
            next.set(boxData);
            boxData = next;
            boxWords = new Uint32Array(next.buffer);
            const ids = new Int32Array(boxCap);
            ids.set(freeIds);
            freeIds = ids;
            replace('boxes', 'Ray boxes', (STATIC_AT + boxCap * 2) * 16);
            boxPages.reset(boxCap);
            for (let i = 0; i < boxTop; i += 32) boxPages.mark(i);
    }
    function allocate() {
        if (freeCount) return freeIds[--freeCount];
        if (boxTop === boxCap) grow(boxTop + 1);
        return boxTop++;
    }
    function writeBox(id) {
        boxData.set(scratch, id * 8);
        boxWords[id * 8 + 3] = scratchWords[3];
        boxPages.mark(id);
        // Boxes that glow, for the fittings among them.
        if (scratch[7] > 0) glowing.add(id);
        else if (!glowing.delete(id)) return;
        glowDirty = true;
    }
    function insertBox() {
        const id = allocate();
        writeBox(id);
        liveBoxes++;
        alive[id] = 1;
        if (outside(id)) farDirty = true;
        visitCells(id, addRef);
        return id;
    }
    function removeBox(id) {
        if (glowing.delete(id)) glowDirty = true;
        visitCells(id, removeRef);
        alive[id] = 0;
        if (outside(id)) farDirty = true;
        freeIds[freeCount++] = id;
        liveBoxes--;
    }

    // ---- reading meshes -----------------------------------------------------

    const scratch = new Float32Array(8), scratchWords = new Uint32Array(scratch.buffer);
    const live = (rec, k) => !rec.index || rec.index[k * 36 + 1] !== 0;

    // Bounds of box k of a box mesh in its own space: lo xyz, hi xyz.
    const local = new Float64Array(6);
    function localBox(rec, k) {
        const p = rec.position;
        if (rec.batch) {
            const at = k * 72;
            for (let a = 0; a < 3; a++) {
                const u = p[at + a], v = p[at + 18 + a];
                local[a] = u < v ? u : v;
                local[a + 3] = u < v ? v : u;
            }
            return;
        }
        for (let a = 0; a < 3; a++) {
            local[a] = Infinity;
            local[a + 3] = -Infinity;
        }
        for (let i = 0; i < 72; i++) {
            const a = i % 3;
            if (p[i] < local[a]) local[a] = p[i];
            if (p[i] > local[a + 3]) local[a + 3] = p[i];
        }
    }
    // Colour word and emission scale of box k, from the +Y face.
    let word = 0, emission = 0;
    function paint(rec, k, tr = 1, tg = 1, tb = 1) {
        const m = rec.material, c = m.color, v = k * 24 + (rec.batch ? 12 : 8);
        let r = (c ? c.r : 1) * tr, g = (c ? c.g : 1) * tg, b = (c ? c.b : 1) * tb;
        const tint = rec.colour;
        if (tint) {
            r *= tint.getX(v);
            g *= tint.getY(v);
            b *= tint.getZ(v);
        }
        emission = 0;
        if (m.isMeshBasicMaterial) {
            emission = Math.max(1, r, g, b);
            r /= emission;
            g /= emission;
            b /= emission;
        }
        word = colourWord(r, g, b, rec.finish ? rec.finish[v] : 0);
    }
    // Box k of a static record as eight words in 'scratch'.
    function read(rec, k) {
        localBox(rec, k);
        const e = rec.matrix;
        for (let a = 0; a < 3; a++) {
            const u = e[a] * local[0] + e[4 + a] * local[1] + e[8 + a] * local[2] + e[12 + a];
            const v = e[a] * local[3] + e[4 + a] * local[4] + e[8 + a] * local[5] + e[12 + a];
            scratch[a] = u < v ? u : v;
            scratch[4 + a] = u < v ? v : u;
        }
        paint(rec, k);
        scratchWords[3] = word;
        scratch[7] = emission;
    }

    function remember(rec) {
        const g = rec.mesh.geometry, c = rec.material.color;
        rec.position = g.attributes.position.array;
        rec.index = g.type === 'BoxGeometry' ? null : g.index?.array ?? null;
        rec.indexVersion = g.index?.version ?? 0;
        rec.colour = g.attributes.color ?? null;
        rec.colourVersion = rec.colour?.version ?? 0;
        rec.finish = g.attributes.vtSurface?.array ?? null;
        rec.r = c?.r ?? 1;
        rec.g = c?.g ?? 1;
        rec.b = c?.b ?? 1;
    }
    const stale = rec => {
        const g = rec.mesh.geometry, c = rec.material.color;
        return rec.indexVersion !== (g.index?.version ?? 0) || rec.colourVersion !== (rec.colour?.version ?? 0) ||
            (c !== undefined && (c.r !== rec.r || c.g !== rec.g || c.b !== rec.b));
    };

    // ---- moving parts -------------------------------------------------------

    // Store a box tree in one run of box ids.
    function plant(boxes, paintOf) {
        const nodes = boxTree(boxes), root = boxTop;
        if (boxTop + nodes.length > boxCap) grow(boxTop + nodes.length);
        boxTop += nodes.length;
        nodes.forEach((node, i) => {
            const k = (root + i) * 8;
            for (let a = 0; a < 3; a++) {
                boxData[k + a] = node.lo[a];
                boxData[k + 4 + a] = node.hi[a];
            }
            boxWords[k + 3] = node.box ? paintOf(node.box) : 0;
            boxWords[k + 7] = node.box ? 0x80000000 : node.skip;
            boxPages.mark(root + i);
        });
        const { lo, hi } = nodes[0];
        return { root, count: nodes.length, exact: true, nodes,
            cx: (lo[0] + hi[0]) / 2, cy: (lo[1] + hi[1]) / 2, cz: (lo[2] + hi[2]) / 2,
            ex: (hi[0] - lo[0]) / 2, ey: (hi[1] - lo[1]) / 2, ez: (hi[2] - lo[2]) / 2 };
    }
    const WHITE = colourWord(1, 1, 1, 0);
    const cube = () => unit ??= plant([[-1, -1, -1, 1, 1, 1]], () => WHITE);
    // The shape of a geometry: its own tree where it is a voxel model, else its
    // bounding box in the mean vertex colour.
    function shape(g) {
        let held = shapes.get(g);
        const version = g.attributes.color?.version ?? 0;
        if (held && held.version === version) return held;
        const colour = g.attributes.color, finish = g.attributes.vtSurface;
        const paintOf = box => {
            const v = box[6];
            return colourWord(colour ? colour.getX(v) : 1, colour ? colour.getY(v) : 1, colour ? colour.getZ(v) : 1,
                finish ? finish.getX(v) : 0);
        };
        const places = g.attributes.position.version, order = g.index?.version ?? 0;
        // New paint on the same boxes, like a lamp that goes out, keeps the tree.
        if (held?.exact && held.places === places && held.order === order) {
            held.nodes.forEach((node, i) => {
                if (!node.box) return;
                boxWords[(held.root + i) * 8 + 3] = paintOf(node.box);
                boxPages.mark(held.root + i);
            });
            held.version = version;
            return held;
        }
        // A dynamic mesh would plant a new tree every frame.
        const boxes = held ? null : shapeBoxes(g);
        if (boxes && boxes.length <= 2048) {
            held = plant(boxes, paintOf);
            held.paint = WHITE;
            held.places = places;
            held.order = order;
        } else {
            if (!g.boundingBox) g.computeBoundingBox();
            const { min, max } = g.boundingBox;
            let r = 1, gr = 1, b = 1;
            if (colour?.count) {
                r = gr = b = 0;
                for (let i = 0; i < colour.count; i++) {
                    r += colour.getX(i);
                    gr += colour.getY(i);
                    b += colour.getZ(i);
                }
                r /= colour.count;
                gr /= colour.count;
                b /= colour.count;
            }
            // A large irregular mesh would be a solid block in the rays.
            const usable = Math.max(max.x - min.x, max.y - min.y, max.z - min.z) <= 8;
            held = { ...cube(), exact: false, usable, paint: colourWord(r, gr, b, 0), mean: [r, gr, b],
                box: [(min.x + max.x) / 2, (min.y + max.y) / 2, (min.z + max.z) / 2,
                    (max.x - min.x) / 2, (max.y - min.y) / 2, (max.z - min.z) / 2] };
        }
        held.version = version;
        shapes.set(g, held);
        return held;
    }

    function classify(node) {
        const g = node.geometry;
        const material = Array.isArray(node.material) ? node.material[0] : node.material;
        const rec = { mesh: node, geometry: g, material, kind: IGNORED, present: false, stamp: 0, viewer: false };
        const pos = g?.attributes.position;
        if (!node.isMesh || !pos || !material || material.transparent) return rec;
        if (node.isInstancedMesh) {
            if (node.castShadow) rec.kind = INSTANCED;
            return rec;
        }
        const batch = !!g.userData.boxes && !!g.index && pos.count % 24 === 0 && g.index.count * 2 === pos.count * 3;
        const cube = !batch && g.type === 'BoxGeometry' && pos.count === 24;
        if ((batch || cube) && !node.userData.uniformPart && !material.map) {
            node.updateWorldMatrix(true, false);
            rec.batch = batch;
            rec.count = pos.count / 24;
            rec.matrix = Float64Array.from(node.matrixWorld.elements);
            rec.kind = axisAligned(rec.matrix) ? STATIC : MOVING_BOXES;
            remember(rec);
            if (rec.kind === STATIC) rec.ids = new Int32Array(rec.count).fill(-1);
        } else if (node.castShadow) rec.kind = HULL;
        return rec;
    }

    const fresh = [], changed = [], movingBoxes = [], movingHulls = [], movingInstances = [];
    function consider(node) {
        let rec = records.get(node);
        if (!rec || rec.geometry !== node.geometry) {
            rec = classify(node);
            records.set(node, rec);
        }
        if (rec.kind === IGNORED || !rec.material.visible) return;
        if (rec.kind === STATIC) {
            const e = node.matrixWorld.elements, m = rec.matrix;
            let moved = false;
            for (let i = 0; i < 15; i++) if (Math.abs(e[i] - m[i]) > 1e-6) moved = true;
            if (!moved) {
                rec.stamp = stamp;
                if (!rec.present) fresh.push(rec);
                else if (stale(rec)) changed.push(rec);
                return;
            }
            // It leaves the static grid for good: the sweep removes its boxes.
            rec.kind = MOVING_BOXES;
        }
        rec.viewer = own;
        if (rec.kind === MOVING_BOXES) movingBoxes.push(rec);
        else if (rec.kind === HULL) movingHulls.push(rec);
        else movingInstances.push(rec);
    }
    // Hidden branches do not count, except below a node marked as traced. Below
    // one marked as the viewer is the player's own body: hand rays pass it.
    let own = false;
    function visit(node, forced) {
        if (!forced) {
            if (node.userData.traced === true) forced = true;
            else if (!node.visible) return;
        }
        const outer = own;
        if (node.userData.viewer === true) own = true;
        if (node.isMesh) consider(node);
        const children = node.children;
        for (let i = 0; i < children.length; i++) visit(children[i], forced);
        own = outer;
    }

    // ---- static changes -----------------------------------------------------

    // Cut or recoloured boxes of meshes already in the grid.
    function update(rec) {
        remember(rec);
        for (let k = 0; k < rec.count; k++) {
            let id = rec.ids[k];
            if (!live(rec, k)) {
                if (id >= 0) removeBox(id);
                rec.ids[k] = -1;
                continue;
            }
            read(rec, k);
            if (id < 0) rec.ids[k] = insertBox();
            else if (boxWords[id * 8 + 3] !== scratchWords[3] || boxData[id * 8 + 7] !== scratch[7]) writeBox(id);
        }
    }

    const hashOf = (words, at) => {
        let h = 0;
        for (let i = 0; i < 8; i++) h = Math.imul(h ^ words[at + i], 0x9e3779b1) ^ (h >>> 15);
        return h;
    };
    // A disposed patch mesh usually returns with most pieces unchanged. Those
    // keep their box, so only real differences touch the grid.
    // 'pool' holds the first retired box of each content, 'chain' the rest.
    const pool = new Map(), queue = [];
    let chain = new Int32Array(1024);
    function exchange(retired) {
        pool.clear();
        queue.length = 0;
        if (chain.length < boxCap) chain = new Int32Array(boxCap);
        if (fresh.length) for (const rec of retired) for (const id of rec.ids) {
            if (id < 0) continue;
            const key = hashOf(boxWords, id * 8);
            chain[id] = pool.get(key) ?? -1;
            pool.set(key, id);
        }
        for (const rec of fresh) {
            remember(rec);
            rec.present = true;
            present.push(rec);
            for (let k = 0; k < rec.count; k++) {
                if (!live(rec, k)) {
                    rec.ids[k] = -1;
                    continue;
                }
                let found = -1;
                if (pool.size) {
                    read(rec, k);
                    const key = hashOf(scratchWords, 0);
                    for (let id = pool.get(key) ?? -1, before = -1; id >= 0; before = id, id = chain[id]) {
                        let same = true;
                        for (let w = 0; w < 8; w++) if (boxWords[id * 8 + w] !== scratchWords[w]) same = false;
                        if (!same) continue;
                        found = id;
                        if (before >= 0) chain[before] = chain[id];
                        else pool.set(key, chain[id]);
                        break;
                    }
                }
                rec.ids[k] = found;
                if (found < 0) queue.push(rec, k);
            }
        }
        // Retire before inserting, so that crowded cells do not overflow.
        if (fresh.length) for (let id of pool.values()) for (; id >= 0; id = chain[id]) removeBox(id);
        else for (const rec of retired) for (const id of rec.ids) if (id >= 0) removeBox(id);
        for (const rec of retired) rec.ids.fill(-1);
        for (let i = 0; i < queue.length; i += 2) {
            const rec = queue[i], k = queue[i + 1];
            read(rec, k);
            rec.ids[k] = insertBox();
        }
        queue.length = 0;
    }

    // The first build counts before it fills, which is several times faster.
    function build() {
        let total = 0;
        for (const rec of fresh) total += rec.count;
        reset(Math.ceil(total * 1.4) + 24576);
        // reset() cleared the records: put these back.
        for (const rec of fresh) records.set(rec.mesh, rec);
        for (const rec of fresh) {
            remember(rec);
            rec.present = true;
            present.push(rec);
            for (let k = 0; k < rec.count; k++) {
                if (!live(rec, k)) continue;
                read(rec, k);
                const id = boxTop++;
                rec.ids[k] = id;
                writeBox(id);
                alive[id] = 1;
            }
        }
        liveBoxes = boxTop;
        dirtyGrid = true;
        // Each box's cell box: first cell, then its extent along x, z and y.
        const spans = new Int32Array(boxTop * 4), count = ordinals, word = cells, row = SX, slab = SX * SZ;
        // Counts per cell live in 'ordinals' for a moment.
        for (let id = 0; id < boxTop; id++) {
            if (!cellRange(boxData, id * 8)) continue;
            const first = range[0] + row * range[4] + slab * range[2];
            const wide = range[1] - range[0] + 1, deep = range[5] - range[4] + 1, high = range[3] - range[2] + 1;
            spans[id * 4] = first;
            spans[id * 4 + 1] = wide;
            spans[id * 4 + 2] = deep;
            spans[id * 4 + 3] = high;
            for (let j = 0, layer = first; j < high; j++, layer += slab)
                for (let k = 0, at = layer; k < deep; k++, at += row)
                    for (let c = at, end = at + wide; c < end; c++) count[c]++;
        }
        let occupied = 0, size = 0;
        for (let c = 0; c < CELLS; c++) if (count[c]) {
            occupied++;
            size += 1 + Math.min(255, count[c] + 2);
        }
        ordinalRoom(Math.ceil(occupied * 1.2) + 16384);
        refs = new Uint32Array(Math.ceil(size * 1.4) + 131072);
        const list = refs, one = levels[1], two = levels[2], three = levels[3], four = levels[4];
        for (let y = 0, c = 0; y < SY; y++)
            for (let z = 0; z < SZ; z++)
                for (let x = 0; x < SX; x++, c++) {
                    const n = count[c];
                    if (!n) continue;
                    // Room for a rubble piece or two before a list has to move.
                    const o = ordCount++, held = n < 253 ? n + 2 : 255;
                    count[c] = o + 1;
                    ordCell[o] = c;
                    ordOffset[o] = tail;
                    ordSize[o] = held;
                    list[tail] = o;
                    // The word counts up again while the lists fill.
                    word[c] = tail;
                    tail += 1 + held;
                    one.used[(x >> 1) + one.x * ((z >> 1) + one.z * (y >> 1))]++;
                    two.used[(x >> 2) + two.x * ((z >> 2) + two.z * (y >> 2))]++;
                    three.used[(x >> 3) + three.x * ((z >> 3) + three.z * (y >> 3))]++;
                    four.used[(x >> 4) + four.x * ((z >> 4) + four.z * (y >> 4))]++;
                }
        for (let id = 0; id < boxTop; id++) {
            const first = spans[id * 4], wide = spans[id * 4 + 1], deep = spans[id * 4 + 2], high = spans[id * 4 + 3];
            for (let j = 0, layer = first; j < high; j++, layer += slab)
                for (let k = 0, at = layer; k < deep; k++, at += row)
                    for (let c = at, end = at + wide; c < end; c++) {
                        const w = word[c], n = w >>> 24;
                        if (n === 255) {
                            dropped++;
                            continue;
                        }
                        list[(w & 0xffffff) + 1 + n] = id;
                        word[c] = w + 0x1000000;
                    }
        }
        emptyLevels(0, 0, 0, 4);
        refPages.reset(refs.length);
        for (let i = 0; i < tail; i += 256) refPages.mark(i);
        replace('refs', 'Ray refs', refs.byteLength);
    }
    // Empty levels for the whole grid, from blocks of sixteen downwards.
    function emptyLevels(x0, y0, z0, l) {
        if (l === 4) {
            for (let y = 0; y < SY; y += 16)
                for (let z = 0; z < SZ; z += 16)
                    for (let x = 0; x < SX; x += 16) block(x, y, z, 4);
            return;
        }
        const half = 1 << l;
        for (let j = 0; j < 8; j++) block(x0 + (j & 1) * half, y0 + ((j >> 1) & 1) * half, z0 + (j >> 2) * half, l);
    }
    function block(x, y, z, l) {
        if (x >= SX || y >= SY || z >= SZ) return;
        if (l === 0) return;
        const m = levels[l];
        if (m.used[(x >> l) + m.x * ((z >> l) + m.z * (y >> l))]) return emptyLevels(x, y, z, l - 1);
        const size = 1 << l;
        for (let j = y; j < Math.min(SY, y + size); j++)
            for (let k = z; k < Math.min(SZ, z + size); k++) {
                const c = SX * (k + SZ * j);
                for (let i = c + x, end = c + Math.min(SX, x + size); i < end; i++) cells[i] = l;
            }
    }

    // ---- moving boxes -------------------------------------------------------

    const gathered = new Float32Array(GATHER * 16), gatheredWords = new Uint32Array(gathered.buffer);
    const bounds = new Float32Array(GATHER * 6), far = new Float32Array(GATHER);
    const bins = new Uint32Array(256);
    const subs = new Float32Array(MOVERS * 8), subWords = new Uint32Array(subs.buffer);
    const moverTree = treeBuilder(MOVERS);
    const moverLeaf = (i, words, node) => {
        words[node + 3] = (0x80000000 | subWords[i * 8 + 7]) >>> 0;
        words[node + 7] = subWords[i * 8 + 3];
    };
    let viewer = false, movers = 0, hands = 0, seen = 0, eyeX = 0, eyeY = 0, eyeZ = 0;

    // One part: the tree of 'part', placed by the matrix 'e' after moving its
    // space to (x, y, z) and scaling it by (hx, hy, hz).
    function emit(e, x, y, z, hx, hy, hz, part, tint, glow) {
        if (seen === GATHER) return;
        const ax = e[0] * hx, ay = e[1] * hx, az = e[2] * hx;
        const bx = e[4] * hy, by = e[5] * hy, bz = e[6] * hy;
        const cx = e[8] * hz, cy = e[9] * hz, cz = e[10] * hz;
        const ux = by * cz - bz * cy, uy = bz * cx - bx * cz, uz = bx * cy - by * cx;
        const det = ax * ux + ay * uy + az * uz;
        // Hidden instances are scaled to nothing.
        if (!(Math.abs(det) > 1e-10)) return;
        const ox = e[0] * x + e[4] * y + e[8] * z + e[12];
        const oy = e[1] * x + e[5] * y + e[9] * z + e[13];
        const oz = e[2] * x + e[6] * y + e[10] * z + e[14];
        const px = ox + ax * part.cx + bx * part.cy + cx * part.cz;
        const py = oy + ay * part.cx + by * part.cy + cy * part.cz;
        const pz = oz + az * part.cx + bz * part.cy + cz * part.cz;
        const rx = Math.abs(ax) * part.ex + Math.abs(bx) * part.ey + Math.abs(cx) * part.ez;
        const ry = Math.abs(ay) * part.ex + Math.abs(by) * part.ey + Math.abs(cy) * part.ez;
        const rz = Math.abs(az) * part.ex + Math.abs(bz) * part.ey + Math.abs(cz) * part.ez;
        if (px + rx < OX || px - rx > OX + SX / PER || py + ry < OY || py - ry > OY + SY / PER ||
            pz + rz < OZ || pz - rz > OZ + SZ / PER) return;
        let k = seen * 16;
        const inv = 1 / det;
        const vx = cy * az - cz * ay, vy = cz * ax - cx * az, vz = cx * ay - cy * ax;
        const wx = ay * bz - az * by, wy = az * bx - ax * bz, wz = ax * by - ay * bx;
        for (let row = 0; row < 3; row++, k += 4) {
            const qx = (row === 0 ? ux : row === 1 ? vx : wx) * inv;
            const qy = (row === 0 ? uy : row === 1 ? vy : wy) * inv;
            const qz = (row === 0 ? uz : row === 1 ? vz : wz) * inv;
            gathered[k] = qx;
            gathered[k + 1] = qy;
            gathered[k + 2] = qz;
            gathered[k + 3] = -(qx * ox + qy * oy + qz * oz);
        }
        gatheredWords[k] = part.root;
        gatheredWords[k + 1] = (part.count | (part.exact ? 0 : 0x80000000) | (viewer ? 0x40000000 : 0)) >>> 0;
        gatheredWords[k + 2] = tint;
        gathered[k + 3] = glow;
        const b = seen * 6;
        bounds[b] = px - rx;
        bounds[b + 1] = py - ry;
        bounds[b + 2] = pz - rz;
        bounds[b + 3] = px + rx;
        bounds[b + 4] = py + ry;
        bounds[b + 5] = pz + rz;
        far[seen] = Math.hypot(px - eyeX, py - eyeY, pz - eyeZ);
        seen++;
    }
    const world = new Float64Array(16);
    function emitShape(e, part, c, glow, tr = 1, tg = 1, tb = 1) {
        const r = (c?.r ?? 1) * tr, g = (c?.g ?? 1) * tg, b = (c?.b ?? 1) * tb;
        if (part.exact) {
            emit(e, 0, 0, 0, 1, 1, 1, part, colourWord(r, g, b, 0), glow);
        } else if (part.usable) {
            const box = part.box, mean = part.mean;
            emit(e, box[0], box[1], box[2], box[3], box[4], box[5], part,
                colourWord(mean[0] * r, mean[1] * g, mean[2] * b, 0), glow);
        }
    }
    function collectMoving() {
        seen = 0;
        for (const rec of movingBoxes) {
            viewer = rec.viewer;
            if (stale(rec)) remember(rec);
            const e = rec.mesh.matrixWorld.elements;
            for (let k = 0; k < rec.count; k++) {
                if (!live(rec, k)) continue;
                localBox(rec, k);
                paint(rec, k);
                emit(e, (local[0] + local[3]) / 2, (local[1] + local[4]) / 2, (local[2] + local[5]) / 2,
                    (local[3] - local[0]) / 2, (local[4] - local[1]) / 2, (local[5] - local[2]) / 2,
                    cube(), word, emission);
            }
        }
        for (const rec of movingHulls) {
            viewer = rec.viewer;
            const glow = rec.material.isMeshBasicMaterial ? 1 : 0;
            emitShape(rec.mesh.matrixWorld.elements, shape(rec.geometry), rec.material.color, glow);
        }
        for (const rec of movingInstances) {
            viewer = rec.viewer;
            const node = rec.mesh, part = shape(rec.geometry), c = rec.material.color;
            const m = node.matrixWorld.elements, list = node.instanceMatrix.array, tint = node.instanceColor?.array;
            const glow = rec.material.isMeshBasicMaterial ? 1 : 0;
            for (let j = 0; j < node.count; j++) {
                const at = j * 16;
                for (let col = 0; col < 16; col += 4)
                    for (let row = 0; row < 4; row++)
                        world[col + row] = m[row] * list[at + col] + m[4 + row] * list[at + col + 1] +
                            m[8 + row] * list[at + col + 2] + m[12 + row] * list[at + col + 3];
                emitShape(world, part, c, glow, tint ? tint[3 * j] : 1, tint ? tint[3 * j + 1] : 1,
                    tint ? tint[3 * j + 2] : 1);
            }
        }
    }
    // The bounds of mover i, at bounds[b], against a group record at list[at].
    function start(list, at, b) {
        for (let a = 0; a < 3; a++) {
            list[at + a] = bounds[b + a];
            list[at + 4 + a] = bounds[b + 3 + a];
        }
    }
    function join(list, at, b) {
        for (let a = 0; a < 3; a++) {
            list[at + a] = Math.min(list[at + a], bounds[b + a]);
            list[at + 4 + a] = Math.max(list[at + 4 + a], bounds[b + 3 + a]);
        }
    }
    const fits = (list, at, b, wide, high) =>
        Math.max(list[at + 4], bounds[b + 3]) - Math.min(list[at], bounds[b]) <= wide &&
        Math.max(list[at + 5], bounds[b + 4]) - Math.min(list[at + 1], bounds[b + 1]) <= high &&
        Math.max(list[at + 6], bounds[b + 5]) - Math.min(list[at + 2], bounds[b + 2]) <= wide;

    // Keep the nearest ones when there are too many, then build the tree.
    function fillMovers() {
        let limit = Infinity;
        if (seen > WORLD) {
            bins.fill(0);
            for (let i = 0; i < seen; i++) bins[Math.min(255, far[i] * 2 | 0)]++;
            let total = 0, bin = 0;
            while (total + bins[bin] <= WORLD) total += bins[bin++];
            limit = bin / 2;
        }
        movers = 0;
        for (let i = 0; i < seen; i++) {
            if (far[i] >= limit) continue;
            if (movers !== i) {
                gathered.copyWithin(movers * 16, i * 16, i * 16 + 16);
                bounds.copyWithin(movers * 6, i * 6, i * 6 + 6);
            }
            movers++;
        }
        // Parts arrive body by body: group a few close neighbours, and let the
        // tree over the groups find bodies and streets.
        let groups = 0;
        for (let i = 0; i < movers; i++) {
            const b = i * 6, at = (groups - 1) * 8;
            if (groups && subWords[at + 7] < 5 && fits(subs, at, b, 0.6, 0.75)) {
                join(subs, at, b);
                subWords[at + 7]++;
                continue;
            }
            const next = groups++ * 8;
            start(subs, next, b);
            subWords[next + 3] = i;
            subWords[next + 7] = 1;
        }
        const nodes = moverTree(subs, null, groups, moverData, moverWords, 8, moverLeaf);
        moverWords[0] = nodes;
        device.queue.writeBuffer(gpu.movers, 0, moverData, 0, 8 + nodes * 8);
    }

    // What the player holds is drawn in the camera's own space: place it in the
    // world, behind the other movers, with a tree only hand rays walk.
    const handItems = new Float32Array(HANDS * 8), handTree = treeBuilder(HANDS), eyeSpace = new Float64Array(16);
    const handLeaf = (i, words, node) => {
        words[node + 3] = 0x80000001;
        words[node + 7] = movers + i;
    };
    function hold(node) {
        if (!node.visible) return;
        const material = Array.isArray(node.material) ? node.material[0] : node.material;
        // Flashes and flames are particles, not things that shade.
        if (node.isMesh && !node.isInstancedMesh && material?.visible && !material.transparent &&
            node.geometry.attributes.position?.count && seen < movers + HANDS) {
            const m = node.matrixWorld.elements;
            for (let col = 0; col < 16; col += 4)
                for (let row = 0; row < 4; row++)
                    world[col + row] = eyeSpace[row] * m[col] + eyeSpace[4 + row] * m[col + 1] +
                        eyeSpace[8 + row] * m[col + 2] + eyeSpace[12 + row] * m[col + 3];
            emitShape(world, shape(node.geometry), material.color, material.isMeshBasicMaterial ? 1 : 0);
        }
        const children = node.children;
        for (let i = 0; i < children.length; i++) hold(children[i]);
    }
    function collectHands(overlay, camera) {
        seen = movers;
        viewer = false;
        if (overlay && camera) {
            eyeSpace.set(camera.matrixWorld.elements);
            eyeSpace[12] = eyeX;
            eyeSpace[13] = eyeY;
            eyeSpace[14] = eyeZ;
            hold(overlay);
        }
        hands = seen - movers;
        for (let i = 0; i < hands; i++) {
            const b = (movers + i) * 6, at = i * 8;
            for (let a = 0; a < 3; a++) {
                handItems[at + a] = bounds[b + a];
                handItems[at + 4 + a] = bounds[b + 3 + a];
            }
        }
        const nodes = handTree(handItems, null, hands, handData, handWords, 8, handLeaf);
        handWords[0] = nodes;
        device.queue.writeBuffer(gpu.movers, MOVER_WORDS * 4, handData, 0, 8 + nodes * 8);
    }

    // ---- lamps --------------------------------------------------------------

    const candidates = new Float32Array(512 * 8), order = new Float32Array(512);
    const lightData = new Float32Array(LAMPS * 8), taken = new Uint8Array(512), chosen = new Uint16Array(LAMPS);
    const FITTING_REACH = 40;
    let lightCount = 0, lampCount = 0;
    // Warm stone multiplies a lamp's hue with every bounce: the rays' lamps are
    // paler than the ones the raster levels draw.
    const street = [1, 0.6, 0.3], flame = [1, 0.5, 0.2], tube = linear(0x9bdffc);
    const PALE = [0xffaf58, 0xffaf4f, 0xffae51], tint = [0, 0, 0];
    const luminance = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
    // A warm colour a quarter of the way to white, as bright as before.
    function paler(r, g, b) {
        const white = r > b ? Math.max(r, g) * 0.25 : 0, keep = white ? 0.75 : 1;
        tint[0] = r * keep + white;
        tint[1] = g * keep + white;
        tint[2] = b * keep + white;
        const scale = white ? luminance(r, g, b) / luminance(tint[0], tint[1], tint[2]) : 1;
        tint[0] *= scale;
        tint[1] *= scale;
        tint[2] *= scale;
        return tint;
    }
    // Sources between 0.11 and 0.8 have a housing that rays can hit. All others
    // are flames and flashes, which mirrors draw as a sphere of this radius.
    function lamp(x, y, z, reach, r, g, b, radius, priority) {
        if (lampCount === 512) return;
        const k = lampCount * 8;
        candidates[k] = x;
        candidates[k + 1] = y;
        candidates[k + 2] = z;
        candidates[k + 3] = reach;
        candidates[k + 4] = r;
        candidates[k + 5] = g;
        candidates[k + 6] = b;
        candidates[k + 7] = radius;
        order[lampCount++] = priority;
    }
    // Lit fittings the game gives no lamp of its own: desk and ceiling lamps,
    // lanterns, strips in doorways. They are the small solid boxes that glow
    // brightly, away from every lamp. Neighbours share a light, placed and sized
    // by those still there. Who belongs to whom is decided once, so that losing
    // one box never regroups, moves or brightens another light. A broken fitting
    // is cut from the grid and an unpowered one darkened: both drop out.
    function gatherFittings() {
        fittings.length = 0;
        for (const cluster of clusters) cluster.area = cluster.x = cluster.y = cluster.z = cluster.r = cluster.g = cluster.b = cluster.size = 0;
        for (const id of glowing) {
            const k = id * 8, w = boxData[k + 4] - boxData[k], h = boxData[k + 5] - boxData[k + 1], d = boxData[k + 6] - boxData[k + 2];
            const size = Math.max(w, h, d), face = 2 * (w * h + h * d + d * w);
            // Flecks, flat markers and long glazing are no lamps.
            if (face < 0.15 || size > 1.3 || Math.min(w, h, d) < 0.05) continue;
            const word = boxWords[k + 3], glow = boxData[k + 7];
            const red = 2 * ((word & 255) / 255) ** 2, green = 2 * ((word >>> 8 & 255) / 255) ** 2;
            const blue = 2 * ((word >>> 16 & 255) / 255) ** 2;
            if (luminance(red, green, blue) * glow < 1) continue;
            const x = boxData[k] + w / 2, y = boxData[k + 1] + h / 2, z = boxData[k + 2] + d / 2;
            let lamped = false;
            for (let i = 0; i < wired.length && !lamped; i += 3)
                lamped = (wired[i] - x) ** 2 + (wired[i + 1] - y) ** 2 + (wired[i + 2] - z) ** 2 < 1.44;
            if (lamped) continue;
            const key = x.toFixed(2) + ',' + y.toFixed(2) + ',' + z.toFixed(2);
            let cluster = joined.get(key);
            if (!cluster) {
                cluster = clusters.find(c => (c.cx - x) ** 2 + (c.cy - y) ** 2 + (c.cz - z) ** 2 < 2.56);
                if (!cluster) clusters.push(cluster = { cx: x, cy: y, cz: z, area: 0, x: 0, y: 0, z: 0, r: 0, g: 0, b: 0, size: 0 });
                joined.set(key, cluster);
            }
            const most = Math.max(red, green, blue);
            cluster.area += face;
            cluster.x += x * face;
            cluster.y += y * face;
            cluster.z += z * face;
            cluster.r += red / most * face;
            cluster.g += green / most * face;
            cluster.b += blue / most * face;
            cluster.size = Math.max(cluster.size, size);
        }
        for (const c of clusters) {
            if (!c.area) continue;
            const colour = paler(c.r / c.area, c.g / c.area, c.b / c.area);
            fittings.push({ x: c.x / c.area, y: c.y / c.area, z: c.z / c.area, r: colour[0], g: colour[1], b: colour[2],
                area: c.area, size: c.size });
        }
    }
    // Every place the game has ever had a lamp: its glass stays without a light
    // of its own, also after the lamp is gone.
    function noteLamps(world) {
        let grown = false;
        for (const list of [world.lights, world.tunnelLamps]) for (const p of list ?? []) {
            if (noted.has(p)) continue;
            noted.add(p);
            wired.push(p.x ?? p[0], p.y ?? p[1], p.z ?? p[2]);
            grown = true;
        }
        return grown;
    }

    function collectLights(lamps, world) {
        lampCount = 0;
        const night = world?.index === 0 || world?.index === 4;
        const power = (night ? 24 : 9.3) * 0.38;
        for (const p of world?.lights ?? []) {
            const x = p.x ?? p[0], y = p.y ?? p[1], z = p.z ?? p[2];
            const d = Math.hypot(x - eyeX, y - eyeY, z - eyeZ);
            if (d < 60) lamp(x, y, z, 12, street[0] * power, street[1] * power, street[2] * power, 0.16, d);
        }
        const tunnel = world?.tunnelLamps;
        if (tunnel) {
            const crypt = world.tunnel?.ports?.[0]?.well, colour = crypt ? flame : tube;
            for (const p of tunnel) {
                const d = Math.hypot(p.x - eyeX, p.y - eyeY, p.z - eyeZ);
                if (d < 40) lamp(p.x, p.y, p.z, 10, colour[0] * 3.6, colour[1] * 3.6, colour[2] * 3.6,
                    crypt ? 0.1 : 0.12, d);
            }
        }
        if (world) {
            if (noteLamps(world) || glowDirty) gatherFittings();
            glowDirty = false;
            for (const f of fittings) {
                const d = Math.hypot(f.x - eyeX, f.y - eyeY, f.z - eyeZ);
                if (d >= FITTING_REACH) continue;
                // Fade out towards the reach: no light may pop as the eye moves.
                const root = Math.sqrt(f.area), strength = Math.min(2.6, 3 * root) * (night ? 1.5 : 1) *
                    Math.min(1, (FITTING_REACH - d) / 8);
                lamp(f.x, f.y, f.z, Math.min(8, 3.5 + 5 * root), f.r * strength, f.g * strength, f.b * strength,
                    Math.max(0.12, Math.min(0.5, f.size / 2)), d * 1.25);
            }
        }
        const fixed = lampCount;
        for (const source of lamps ?? []) {
            if (!(source.intensity > 0.001) || !source.visible) continue;
            const m = source.matrixWorld.elements, x = m[12], y = m[13], z = m[14];
            // The classic path places its four point lights on the nearest
            // lamps, which are in the list already.
            let twin = false;
            for (let i = 0; i < fixed && !twin; i++) {
                const k = i * 8;
                twin = Math.abs(candidates[k] - x) < 0.05 && Math.abs(candidates[k + 1] - y) < 0.05 &&
                    Math.abs(candidates[k + 2] - z) < 0.05;
            }
            if (twin) continue;
            const blast = !!source.userData.blast, reach = source.distance || 9;
            const d = Math.hypot(x - eyeX, y - eyeY, z - eyeZ);
            if (d > 60 + reach) continue;
            const scale = source.intensity * (blast ? 0.61 : 0.38), c = source.color;
            // Fire and muzzle flashes keep their colour, the warm lamps do not.
            const shade = !blast && PALE.includes(c.getHex()) ? paler(c.r, c.g, c.b) : null;
            lamp(x, y, z, reach, (shade ? shade[0] : c.r) * scale, (shade ? shade[1] : c.g) * scale,
                (shade ? shade[2] : c.b) * scale,
                blast ? 0.9 : reach < 4 ? 0.05 : 0.3, blast ? -1 : d * 0.5);
        }
        lightCount = Math.min(LAMPS, lampCount);
        taken.fill(0, 0, lampCount);
        let full = Infinity;
        for (let n = 0; n < lightCount; n++) {
            let best = -1;
            if (lampCount <= LAMPS) best = n;
            else for (let i = 0; i < lampCount; i++)
                if (!taken[i] && (best < 0 || order[i] < order[best])) best = i;
            taken[best] = 1;
            for (let j = 0; j < 8; j++) lightData[n * 8 + j] = candidates[best * 8 + j];
            chosen[n] = best;
        }
        // With more lights than places, those next in line to drop out are dim
        // already.
        if (lampCount > LAMPS) {
            for (let i = 0; i < lampCount; i++) if (!taken[i] && order[i] < full) full = order[i];
            for (let n = 0; n < lightCount; n++) {
                const keep = Math.min(1, Math.max(0, (full - order[chosen[n]]) / 6));
                for (let j = 4; j < 7; j++) lightData[n * 8 + j] *= keep;
            }
        }
        if (lightCount) device.queue.writeBuffer(gpu.lights, 0, lightData, 0, lightCount * 8);
        maskLights();
    }

    // Mark each light in the tiles its range reaches into.
    function maskLights() {
        masks.fill(0);
        const [across, deep] = tiles.across, span = tiles.span;
        const left = layout.origin[0], front = layout.origin[2];
        const tile = (value, most) => Math.max(0, Math.min(most - 1, Math.floor(value / span)));
        for (let n = 0; n < lightCount; n++) {
            const k = n * 8, x = lightData[k], y = lightData[k + 1], z = lightData[k + 2];
            // A little more than the range: the shader rounds in single precision.
            const reach = lightData[k + 3] + 0.05;
            for (let layer = 0; layer < TILE_LAYERS; layer++) {
                const dy = Math.max(0, (layer ? tiles.layers[layer - 1] : -Infinity) - y,
                    y - (layer < tiles.layers.length ? tiles.layers[layer] : Infinity));
                if (dy >= reach) continue;
                const flat = Math.sqrt(reach * reach - dy * dy);
                for (let j = tile(z - flat - front, deep); j <= tile(z + flat - front, deep); j++) {
                    const dz = Math.max(0, front + j * span - z, z - front - (j + 1) * span);
                    for (let i = tile(x - flat - left, across); i <= tile(x + flat - left, across); i++) {
                        const dx = Math.max(0, left + i * span - x, x - left - (i + 1) * span);
                        if (dx * dx + dz * dz >= flat * flat) continue;
                        masks[4 * (i + across * (j + deep * layer)) + (n >> 5)] |= 1 << (n & 31);
                    }
                }
            }
        }
        device.queue.writeBuffer(gpu.cells, (CELLS + FAR_WORDS) * 4, masks);
    }

    // ---- frame --------------------------------------------------------------

    function upload() {
        if (farDirty) buildFar();
        cellPages.flush((from, to) => device.queue.writeBuffer(gpu.cells, from * 4, cells, from, to - from));
        refPages.flush((from, to) => device.queue.writeBuffer(gpu.refs, from * 4, refs, from, to - from));
        boxPages.flush((from, to) =>
            device.queue.writeBuffer(gpu.boxes, (STATIC_AT + from * 2) * 16, boxData, from * 8, (to - from) * 8));
        if (ordCount * 6 > cacheSlots) {
            const next = Math.ceil(Math.max(ordCount * 1.25 + 16384, 1024)) * 6;
            const old = gpu.cache;
            gpu.cache = buffer('Ray radiance cache', next * 8);
            const encoder = device.createCommandEncoder();
            encoder.copyBufferToBuffer(old, 0, gpu.cache, 0, cacheSlots * 8);
            device.queue.submit([encoder.finish()]);
            old.destroy();
            cacheSlots = next;
            generation++;
        }
    }

    const retired = [];
    let buildMillis = 0, syncMillis = 0;
    function sync(scene, eye, lamps, map, time, overlay, camera) {
        const started = performance.now();
        const first = scene !== sceneSeen;
        if (first) {
            sceneSeen = scene;
            reset();
        }
        stamp++;
        fresh.length = changed.length = movingBoxes.length = movingHulls.length = movingInstances.length = 0;
        visit(scene, false);
        if (first && fresh.length) build();
        else {
            for (const rec of changed) update(rec);
            retired.length = 0;
            let kept = 0;
            for (const rec of present) {
                if (rec.stamp === stamp) present[kept++] = rec;
                else {
                    rec.present = false;
                    retired.push(rec);
                }
            }
            present.length = kept;
            if (retired.length || fresh.length) exchange(retired);
        }
        fresh.length = changed.length = 0;
        eyeX = eye.x;
        eyeY = eye.y;
        eyeZ = eye.z;
        collectMoving();
        fillMovers();
        collectHands(overlay, camera);
        // Both may have planted new shapes: the box pages go up after them.
        upload();
        if (seen) device.queue.writeBuffer(gpu.boxes, 0, gathered, 0, seen * 16);
        collectLights(lamps, map);
        syncMillis = performance.now() - started;
        if (first) buildMillis = syncMillis;
    }

    const groups = {};
    function group(kind, skyView, sampler) {
        let held = groups[kind];
        if (!held || held.generation !== generation || held.sky !== skyView || held.sampler !== sampler) {
            const entries = [gpu.cells, gpu.refs, gpu.boxes, gpu.movers, gpu.lights, gpu.cache]
                .map((b, binding) => ({ binding, resource: { buffer: b } }));
            entries.push({ binding: 6, resource: skyView }, { binding: 7, resource: sampler });
            held = groups[kind] = { generation, sky: skyView, sampler,
                group: device.createBindGroup({ label: 'Ray scene ' + kind, layout: layouts[kind], entries }) };
        }
        return held.group;
    }

    return {
        sync,
        group,
        isStatic(mesh) {
            const rec = records.get(mesh);
            return !!rec && rec.kind === STATIC && rec.present;
        },
        get lightCount() { return lightCount; },
        stats() {
            return { boxes: liveBoxes, cells: ordCount, refs: tail, farBoxes, moving: movers, hands, lights: lightCount, dropped,
                buildMillis, syncMillis };
        },
        dispose() {
            for (const b of Object.values(gpu)) b.destroy();
            records = new WeakMap();
            present = [];
            sceneSeen = null;
        },
    };
}
