// The box grid behind the ray-traced Ultra level: completeness after the first
// build and after real cuts, valid empty blocks, and the traversal of
// gpu-trace.js (ported below) against brute force over every box of the scene.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import * as T from 'three';
import { blast } from '../ui/js/desktop/apps/voxel-territory/devices.js';
import { excavation } from '../ui/js/desktop/apps/voxel-territory/excavation.js';
import { fixtureGrid } from '../ui/js/desktop/apps/voxel-territory/fixture-grid.js';
import { createRayScene, layout } from '../ui/js/desktop/apps/voxel-territory/gpu-trace.js';
import { boxTree, shapeBoxes } from '../ui/js/desktop/apps/voxel-territory/ray-shapes.js';
import { armory } from '../ui/js/desktop/apps/voxel-territory/units.js';
import { highGround } from '../ui/js/desktop/apps/voxel-territory/landview.js';
import { lightField } from '../ui/js/desktop/apps/voxel-territory/lighting.js';
import { createMatch } from '../ui/js/desktop/apps/voxel-territory/match.js';
import { exposure } from '../ui/js/desktop/apps/voxel-territory/precipitation.js';
import { Batch, machinery, masonry, town } from '../ui/js/desktop/apps/voxel-territory/scenery.js';
import { undergroundView } from '../ui/js/desktop/apps/voxel-territory/underground.js';
import { makeWorld } from '../ui/js/desktop/apps/voxel-territory/world.js';

const [OX, OY, OZ] = layout.origin, [SX, SY, SZ] = layout.size;
const STATIC = layout.movers * 4, NONE = 0xffffffff;
const CELLS = SX * SY * SZ;

// A device that mirrors buffer contents, so the checks read what the GPU would.
export function mirrorDevice() {
    globalThis.GPUBufferUsage ??= { STORAGE: 128, COPY_DST: 8, COPY_SRC: 4 };
    globalThis.GPUShaderStage ??= { COMPUTE: 4, FRAGMENT: 2 };
    return {
        createBuffer: ({ size }) => ({ data: new ArrayBuffer(size), destroy() {} }),
        createBindGroupLayout: x => x,
        createBindGroup: x => x,
        createCommandEncoder: () => ({
            copyBufferToBuffer(a, from, b, to, n) { new Uint8Array(b.data, to, n).set(new Uint8Array(a.data, from, n)); },
            finish: () => null,
        }),
        queue: {
            submit() {},
            writeBuffer(buffer, offset, data, from = 0, size = data.length - from) {
                const per = data.BYTES_PER_ELEMENT;
                assert.ok(from + size <= data.length && offset + size * per <= buffer.data.byteLength, 'upload out of range');
                new Uint8Array(buffer.data, offset, size * per)
                    .set(new Uint8Array(data.buffer, data.byteOffset + from * per, size * per));
            },
        },
    };
}

export function buffers(rays) {
    const group = rays.group('compute', 'sky', 'sampler');
    const data = i => group.entries[i].resource.buffer.data;
    return { cells: new Uint32Array(data(0)), refs: new Uint32Array(data(1)), boxes: new Float32Array(data(2)),
        words: new Uint32Array(data(2)), movers: new Uint32Array(data(3)), moverBounds: new Float32Array(data(3)),
        lights: new Float32Array(data(4)) };
}

// The town of a map as scene.js builds it, without browser-only decoration.
export function buildMap(index) {
    const scene = new T.Scene(), world = makeWorld(index), field = lightField();
    world.exposure = exposure(world);
    const mat = masonry(true, index, world.exposure.texture), light = new T.MeshBasicMaterial({ vertexColors: true });
    world.carving = excavation(world, Batch, scene, mat);
    const lights = town(world, scene, mat, light, field, world.openings = []);
    highGround(world, scene, mat, light, lights, field, {}, null);
    machinery(world, scene, mat, light);
    if (world.tunnel) {
        const before = scene.children.length;
        world.fixtureGrid = fixtureGrid();
        undergroundView(world, scene, mat, light, Batch, null);
        for (const node of scene.children.slice(before)) if (node.isGroup) node.userData.traced = true;
    }
    world.lights = lights;
    scene.updateMatrixWorld(true);
    return { scene, world };
}

// Read the scene a second way: every opaque box, whatever its grid cell.
export function sceneBoxes(scene) {
    const found = [], v = new T.Vector3();
    (function visit(node, forced) {
        if (!forced) {
            if (node.userData.traced === true) forced = true;
            else if (!node.visible) return;
        }
        const g = node.geometry, m = node.material;
        if (node.isMesh && !node.isInstancedMesh && m.visible && !m.transparent && !m.map &&
            !node.userData.uniformPart && (g.userData.boxes || g.type === 'BoxGeometry')) {
            const position = g.attributes.position;
            // Turned meshes belong to the moving boxes.
            const e = node.matrixWorld.elements;
            const turned = [0, 4, 8].some(c => [0, 1, 2].filter(r => Math.abs(e[c + r]) > 1e-5).length > 1);
            for (let k = 0; k < (turned ? 0 : position.count / 24); k++) {
                if (g.userData.boxes && g.index.array[k * 36 + 1] === 0) continue;
                const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
                for (let i = k * 24; i < k * 24 + 24; i++) {
                    v.fromBufferAttribute(position, i).applyMatrix4(node.matrixWorld);
                    for (let a = 0; a < 3; a++) {
                        box[a] = Math.min(box[a], Math.fround(v.getComponent(a)));
                        box[a + 3] = Math.max(box[a + 3], Math.fround(v.getComponent(a)));
                    }
                }
                found.push(box);
            }
        }
        for (const child of node.children) visit(child, forced);
    })(scene, false);
    return found;
}

const guard = d => Math.abs(d) < 1e-9 ? 1e-9 : d;

// Slab test: the entry distance, or Infinity when missed or started inside.
function slab(box, at, hi, o, inv) {
    let near = -Infinity, far = Infinity;
    for (let a = 0; a < 3; a++) {
        const u = (box[at + a] - o[a]) * inv[a], v = (box[hi + a] - o[a]) * inv[a];
        near = Math.max(near, Math.min(u, v));
        far = Math.min(far, Math.max(u, v));
    }
    return near >= 0 && near <= far ? near : Infinity;
}

// Walk a threaded box tree as gpu-trace.js does. 'leaf' gets the word of a
// leaf's node, 'reach' returns how far a hit may still lie.
function walk(floats, words, base, o, inv, start, reach, leaf) {
    for (let i = 0, end = words[base]; i < end;) {
        const at = base + 8 + 8 * i;
        let tn = -Infinity, tf = Infinity;
        for (let a = 0; a < 3; a++) {
            const u = (floats[at + a] - o[a]) * inv[a], v = (floats[at + 4 + a] - o[a]) * inv[a];
            tn = Math.max(tn, Math.min(u, v));
            tf = Math.min(tf, Math.max(u, v));
        }
        const link = words[at + 3], isLeaf = link >= 0x80000000;
        if (tn <= tf && tf >= start && tn < reach()) {
            if (isLeaf) leaf(at, tn, link & 0x7fffffff);
            i++;
        } else i = isLeaf ? i + 1 : link;
    }
}

// Port of rayFar(): what lies outside the near grid, from 'start' on.
function farTrace(data, o, inv, start, best) {
    const floats = new Float32Array(data.cells.buffer);
    walk(floats, data.cells, CELLS, o, inv, start, () => best.t, (at, tn) => {
        if (tn < 0) return;
        best.t = tn;
        best.id = data.cells[at + 7];
    });
    return best;
}

// Port of rayStatic() in gpu-trace.js: the near grid, then the far one.
export function gridTrace(data, o, dir, reach = 1000) {
    const best = nearTrace(data, o, dir, reach);
    const d = dir.map(guard), inv = d.map(v => 1 / v);
    const high = layout.size.map((n, a) => layout.origin[a] + n * 0.5);
    let start = 0;
    if (o.every((v, a) => v > layout.origin[a] && v < high[a])) {
        start = Math.min(...o.map((v, a) => ((d[a] > 0 ? high[a] : layout.origin[a]) - v) / d[a]));
        if (best.t <= start) return best;
    }
    return farTrace(data, o, inv, start, best);
}

// Port of rayNear().
function nearTrace(data, o, dir, reach) {
    const best = { t: reach, id: NONE, steps: 0 };
    const d = dir.map(guard), inv = d.map(v => 1 / v), size = layout.size;
    let t = 0, far = reach;
    for (let a = 0; a < 3; a++) {
        const u = (layout.origin[a] - o[a]) * inv[a], v = (layout.origin[a] + size[a] * 0.5 - o[a]) * inv[a];
        t = Math.max(t, Math.min(u, v));
        far = Math.min(far, Math.max(u, v));
    }
    if (!(t < far)) return best;
    const cell = [0, 1, 2].map(a =>
        Math.min(size[a] - 1, Math.max(0, Math.floor((o[a] + d[a] * t - layout.origin[a]) * 2))));
    const low = [0, 0, 0], tb = [0, 0, 0];
    for (; best.steps < 320; best.steps++) {
        const word = data.cells[cell[0] + SX * (cell[2] + SZ * cell[1])];
        let span = 1;
        if (word < 0x1000000) {
            span = 1 << word;
            for (let a = 0; a < 3; a++) low[a] = cell[a] & -span;
        } else {
            for (let a = 0; a < 3; a++) low[a] = cell[a];
            let at = (word & 0xffffff) + 1;
            for (const end = at + (word >>> 24); at < end; at++) {
                const id = data.refs[at], base = (STATIC + 2 * id) * 4;
                const tn = slab(data.boxes, base, base + 4, o, inv);
                if (tn < best.t) {
                    best.t = tn;
                    best.id = id;
                }
            }
        }
        for (let a = 0; a < 3; a++) tb[a] = (layout.origin[a] + (low[a] + (d[a] > 0 ? span : 0)) * 0.5 - o[a]) * inv[a];
        const exit = Math.min(...tb);
        if (best.t <= exit || exit >= far) break;
        const axis = tb[0] <= exit ? 0 : tb[1] <= exit ? 1 : 2;
        for (let a = 0; a < 3; a++) {
            if (a === axis) cell[a] = d[a] > 0 ? low[a] + span : low[a] - 1;
            else cell[a] = Math.min(low[a] + span - 1, Math.max(low[a], Math.floor((o[a] + d[a] * exit - layout.origin[a]) * 2)));
        }
        if (cell[axis] < 0 || cell[axis] >= size[axis]) break;
    }
    return best;
}

// Port of rayPart(): a moving part's box tree in its own space.
function partTrace(data, id, o, d, near, reach) {
    const m = data.boxes.subarray(id * 16, id * 16 + 12), info = data.words.subarray(id * 16 + 12, id * 16 + 16);
    const lo = [0, 4, 8].map(r => m[r] * o[0] + m[r + 1] * o[1] + m[r + 2] * o[2] + m[r + 3]);
    const inv = [0, 4, 8].map(r => 1 / guard(m[r] * d[0] + m[r + 1] * d[1] + m[r + 2] * d[2]));
    const from = info[1] >= 0x80000000 && near > 0 ? Math.max(near, 0.35) : near;
    let best = reach;
    for (let at = info[0], end = at + (info[1] & 0x7fffffff); at < end;) {
        const base = (STATIC + 2 * at) * 4;
        let tn = -Infinity, tf = Infinity;
        for (let a = 0; a < 3; a++) {
            const u = (data.boxes[base + a] - lo[a]) * inv[a], v = (data.boxes[base + 4 + a] - lo[a]) * inv[a];
            tn = Math.max(tn, Math.min(u, v));
            tf = Math.min(tf, Math.max(u, v));
        }
        const link = data.words[base + 7], leaf = link >= 0x80000000;
        if (tn <= tf && tf >= from && tn < best) {
            if (leaf && tn >= from) best = tn;
            at++;
        } else at = leaf ? at + 1 : info[0] + link;
    }
    return best;
}

// Port of rayMoving(). Every moving box is in the first 'count' slots.
function moverTrace(data, o, dir, near = 0, reach = 1000, tree = 0) {
    let best = { t: reach, id: NONE };
    const d = dir.map(guard), inv = d.map(v => 1 / v);
    walk(data.moverBounds, data.movers, tree, o, inv, near, () => best.t, (at, tn, count) => {
        for (let id = data.movers[at + 7], end = id + count; id < end; id++) {
            const t = partTrace(data, id, o, d, near, best.t);
            if (t < best.t) best = { t, id };
        }
    });
    return best;
}

const inGrid = b => b[3] > OX && b[0] < OX + SX / 2 && b[4] > OY && b[1] < OY + SY / 2 && b[5] > OZ && b[2] < OZ + SZ / 2;
const cellsOf = (lo, hi, o, n) => {
    const from = Math.floor((lo - o) * 2 + 0.001);
    return [Math.max(0, from), Math.min(n - 1, Math.max(from, Math.floor((hi - o) * 2 - 0.001)))];
};

// Every box of the scene is listed in every cell it covers, nothing else is,
// and no empty block claims space that holds a box.
export function checkGrid(data, expected, label) {
    const wanted = new Map();
    for (const b of expected) if (inGrid(b)) wanted.set(b.join(), (wanted.get(b.join()) || 0) + 1);
    const listed = new Map(), ranges = new Map(), occupied = [];
    for (let c = 0; c < SX * SY * SZ; c++) {
        const word = data.cells[c];
        if (word < 0x1000000) continue;
        occupied.push(c);
        const x = c % SX, z = Math.floor(c / SX) % SZ, y = Math.floor(c / (SX * SZ));
        const at = word & 0xffffff;
        for (let i = 1; i <= word >>> 24; i++) {
            const id = data.refs[at + i];
            let r = ranges.get(id);
            if (!r) {
                const b = data.boxes.subarray((STATIC + 2 * id) * 4, (STATIC + 2 * id) * 4 + 8);
                r = [cellsOf(b[0], b[4], OX, SX), cellsOf(b[1], b[5], OY, SY), cellsOf(b[2], b[6], OZ, SZ)];
                ranges.set(id, r);
                const key = [b[0], b[1], b[2], b[4], b[5], b[6]].join();
                listed.set(key, (listed.get(key) || 0) + 1);
                r.seen = 0;
            }
            assert.ok(x >= r[0][0] && x <= r[0][1] && y >= r[1][0] && y <= r[1][1] && z >= r[2][0] && z <= r[2][1],
                label + ': box listed outside its cells');
            r.seen++;
        }
    }
    let missing = 0, extra = 0;
    for (const [key, n] of wanted) missing += Math.max(0, n - (listed.get(key) || 0));
    for (const [key, n] of listed) extra += Math.max(0, n - (wanted.get(key) || 0));
    assert.equal(missing, 0, label + ': boxes missing from the grid');
    assert.equal(extra, 0, label + ': stale boxes in the grid');
    for (const r of ranges.values())
        assert.equal(r.seen, r.reduce((n, [a, b]) => n * (b - a + 1), 1), label + ': box missing from a cell');
    // An empty word n claims that the aligned block of 2^n cells is empty.
    const used = [null];
    for (let l = 1; l <= 4; l++) {
        const mark = new Uint8Array(SX * SY * SZ);
        for (const c of occupied) {
            const x = c % SX & -(1 << l), z = Math.floor(c / SX) % SZ & -(1 << l), y = Math.floor(c / (SX * SZ)) & -(1 << l);
            mark[x + SX * (z + SZ * y)] = 1;
        }
        used.push(mark);
    }
    let covered = 0;
    for (let y = 0, c = 0; y < SY; y++)
        for (let z = 0; z < SZ; z++)
            for (let x = 0; x < SX; x++, c++) {
                const word = data.cells[c];
                if (word >= 0x1000000 || !word) continue;
                if (word > 4 || used[word][(x & -(1 << word)) + SX * ((z & -(1 << word)) + SZ * (y & -(1 << word)))]) covered++;
            }
    assert.equal(covered, 0, label + ': empty block covers a box');
    return { boxes: ranges.size, cells: occupied.length };
}

const beyond = b => [0, 1, 2].some(a => b[a] < layout.origin[a] || b[a + 3] > layout.origin[a] + layout.size[a] / 2);

// Every box that reaches outside the near grid is in the far tree.
export function checkFar(data, expected, label) {
    const wanted = new Map(), listed = new Map(), seen = new Set();
    for (const b of expected) if (beyond(b)) wanted.set(b.join(), (wanted.get(b.join()) || 0) + 1);
    // Walk every node of the far tree: each leaf names one box, and each node
    // encloses what follows until the node it links to.
    const floats = new Float32Array(data.cells.buffer), open = [];
    for (let i = 0, end = data.cells[CELLS]; i < end; i++) {
        const at = CELLS + 8 + 8 * i, link = data.cells[at + 3];
        while (open.length && open.at(-1).end <= i) open.pop();
        for (const up of open) for (let a = 0; a < 3; a++)
            assert.ok(floats[at + a] >= floats[up.at + a] && floats[at + 4 + a] <= floats[up.at + 4 + a],
                label + ': far node reaches out of its parent');
        if (link < 0x80000000) {
            open.push({ at, end: link });
            continue;
        }
        const id = data.cells[at + 7];
        assert.ok(!seen.has(id), label + ': box twice in the far tree');
        seen.add(id);
        const b = data.boxes.subarray((STATIC + 2 * id) * 4, (STATIC + 2 * id) * 4 + 8);
        const key = [b[0], b[1], b[2], b[4], b[5], b[6]].join();
        listed.set(key, (listed.get(key) || 0) + 1);
    }
    let wrong = 0;
    for (const [key, n] of wanted) wrong += Math.abs(n - (listed.get(key) || 0));
    for (const [key, n] of listed) if (!wanted.has(key)) wrong += n;
    assert.equal(wrong, 0, label + ': far grid differs from the scene');
    return seen.size;
}

// Every light that reaches a point must be marked in the point's tile.
export function checkTiles(data, group, count) {
    const lights = new Float32Array(group.entries[4].resource.buffer.data), { span, across, layers } = layout.tiles;
    const at = layout.size[0] * layout.size[1] * layout.size[2] + 8 + layout.far * 16;
    const random = seeded(11);
    let reached = 0;
    for (let n = 0; n < 4000; n++) {
        const k = 8 * (n % count);
        const p = [0, 1, 2].map(a => lights[k + a] + (random() * 2 - 1) * lights[k + 3]);
        const i = Math.floor((p[0] - layout.origin[0]) / span), j = Math.floor((p[2] - layout.origin[2]) / span);
        if (i < 0 || j < 0 || i >= across[0] || j >= across[1]) continue;
        const layer = layers.filter(y => p[1] >= y).length;
        for (let l = 0; l < count; l++) {
            if (Math.hypot(p[0] - lights[8 * l], p[1] - lights[8 * l + 1], p[2] - lights[8 * l + 2]) >= lights[8 * l + 3]) continue;
            reached++;
            const word = data.cells[at + 4 * (i + across[0] * (j + across[1] * layer)) + (l >> 5)];
            assert.ok(word & (1 << (l & 31)), `light ${l} missing in the tile of ${p}`);
        }
    }
    assert.ok(reached > 100);
}

export function seeded(seed) {
    return () => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 4294967296;
    };
}

// Random rays: any direction, along the axes, from faces and near the cuts.
export function makeRays(count, boxes, random, near = []) {
    const rays = [];
    for (let i = 0; i < count; i++) {
        let o = [random() * 120 - 60, random() < 0.8 ? random() * 4 : random() * 25 - 4, random() * 80 - 40];
        const z = random() * 2 - 1, a = random() * Math.PI * 2, s = Math.sqrt(1 - z * z);
        let d = [s * Math.cos(a), z, s * Math.sin(a)];
        const kind = i % 4;
        if (kind === 1) {
            d = [0, 0, 0];
            d[Math.floor(random() * 3)] = random() < 0.5 ? -1 : 1;
        } else if (kind === 2) {
            const box = boxes[Math.floor(random() * boxes.length)], axis = Math.floor(random() * 3), side = random() < 0.5;
            o = [0, 1, 2].map(k => box[k] + random() * (box[k + 3] - box[k]));
            o[axis] = box[axis + (side ? 3 : 0)] + (side ? 0.002 : -0.002);
            if (d[axis] > 0 !== side) d[axis] = -d[axis];
        } else if (kind === 3 && near.length) {
            const p = near[Math.floor(random() * near.length)];
            o = [p[0] + random() * 8 - 4, Math.max(0.05, p[1] + random() * 4 - 1), p[2] + random() * 8 - 4];
        }
        // Every eighth ray looks at scenery far off, every sixteenth from out there.
        if (i % 8 === 4) {
            const box = boxes[Math.floor(random() * boxes.length)];
            const to = [0, 1, 2].map(k => box[k] + random() * (box[k + 3] - box[k]) - o[k]);
            d = to.map(v => v / Math.hypot(...to));
            if (i % 16 === 4) {
                o = o.map((v, k) => v + d[k] * Math.hypot(...to) * 1.6);
                d = d.map(v => -v);
            }
        }
        rays.push({ o, d });
    }
    return rays;
}

export function compare(data, boxes, rays, label) {
    let hits = 0, worst = 0, deepest = 0;
    const flat = new Float64Array(boxes.length * 6);
    boxes.forEach((box, i) => flat.set(box, i * 6));
    for (const { o, d } of rays) {
        const inv = d.map(v => 1 / guard(v));
        let expected = Infinity;
        for (let at = 0; at < flat.length; at += 6) {
            const tn = slab(flat, at, at + 3, o, inv);
            if (tn < expected) expected = tn;
        }
        const got = gridTrace(data, o, d);
        deepest = Math.max(deepest, got.steps);
        const t = got.id === NONE ? Infinity : got.t;
        if (expected === Infinity && t === Infinity) continue;
        hits++;
        if (!(Math.abs(t - expected) <= 2e-3)) worst++;
    }
    assert.ok(worst <= rays.length * 0.0005, `${label}: ${worst} of ${rays.length} rays differ from brute force`);
    return { hits, differ: worst, steps: deepest };
}

// Bomb strikes through the real damage rules, applied to the drawn town.
export function strike(match, points) {
    const at = match.world.cuts.length;
    for (const [x, y, z] of points) blast(match, { kind: 'support', owner: 0, team: match.actors[0].team, x, y, z });
    return match.world.cuts.slice(at);
}

// Moving parts keep their real shape: rays against the boxes made from a
// soldier's voxel meshes must meet them where they meet the triangles.
export function checkShapes(rays = 120) {
    const kit = JSON.parse(readFileSync(new URL('../ui/3d/voxel-territory/kit.json', import.meta.url), 'utf8'));
    globalThis.document ??= { createElement: () => ({ getContext: () => null }) };
    const soldiers = armory(kit), random = seeded(5), seen = new Set(), v = new T.Vector3();
    let parts = 0, total = 0;
    for (let role = 0; role < 5; role++) soldiers.soldier(role % 2, role, role % 3).root.traverse(node => {
        if (!node.isMesh || !node.userData.uniformPart || node.material.transparent || seen.has(node.geometry)) return;
        const geometry = node.geometry;
        seen.add(geometry);
        const boxes = shapeBoxes(geometry);
        if (!boxes) return;
        parts++;
        total += boxes.length;
        assert.equal(boxTree(boxes).length, boxes.length * 2 - 1);
        geometry.computeBoundingBox();
        const { min, max } = geometry.boundingBox, centre = min.clone().add(max).multiplyScalar(0.5);
        const reach = max.distanceTo(min), position = geometry.attributes.position, index = geometry.index.array;
        const corners = Array.from(index, i => v.fromBufferAttribute(position, i).clone());
        const ray = new T.Ray(), hit = new T.Vector3();
        for (let n = 0; n < rays; n++) {
            const z = random() * 2 - 1, a = random() * Math.PI * 2, s = Math.sqrt(1 - z * z);
            ray.origin.set(s * Math.cos(a), z, s * Math.sin(a)).multiplyScalar(reach).add(centre);
            ray.direction.set(min.x + random() * (max.x - min.x), min.y + random() * (max.y - min.y),
                min.z + random() * (max.z - min.z)).sub(ray.origin).normalize();
            let expected = Infinity;
            for (let i = 0; i < corners.length; i += 3)
                if (ray.intersectTriangle(corners[i], corners[i + 1], corners[i + 2], false, hit))
                    expected = Math.min(expected, hit.distanceTo(ray.origin));
            const o = ray.origin.toArray(), inv = ray.direction.toArray().map(d => 1 / guard(d));
            let got = Infinity;
            for (const box of boxes) got = Math.min(got, slab(box, 0, 3, o, inv));
            // Rays through an edge may slip between two triangles.
            if (expected !== Infinity) assert.ok(Math.abs(got - expected) < 1e-4, `part shape differs: ${got} ${expected}`);
        }
    });
    assert.ok(parts > 15, 'soldier parts lost their shape');
    return { parts, boxes: total };
}

export function checkRays({ maps = [0], rays = 400 } = {}) {
    checkShapes();
    for (const index of maps) {
        const { scene, world } = buildMap(index);
        const device = mirrorDevice(), tracer = createRayScene(device);
        const eye = new T.Vector3(0, 1.7, 0), random = seeded(71 + index);
        tracer.sync(scene, eye, [], world, 1);
        let boxes = sceneBoxes(scene);
        checkGrid(buffers(tracer), boxes, 'first build');
        assert.ok(checkFar(buffers(tracer), boxes, 'first build') > 100, 'no far scenery');
        compare(buffers(tracer), boxes, makeRays(rays, boxes, random), 'first build');
        assert.equal(tracer.stats().dropped, 0);
        assert.ok(tracer.isStatic(scene.getObjectByProperty('isMesh', true)));
        assert.ok(tracer.lightCount > 0 && tracer.lightCount <= layout.lights);

        const match = createMatch({ index, botsOnly: true, teamSize: 4, seed: 713 });
        const log = [], near = [];
        for (const salvo of [[[-18, 1, -6], [-12, 3, 9]], [[-16, 1, -6], [8, 0.3, 4], [20, 2, -12]], [[-14, 0.4, -6]]]) {
            log.push(...strike(match, salvo));
            near.push(...salvo);
            world.carving.sync(log, []);
            scene.updateMatrixWorld(true);
            tracer.sync(scene, eye, [], world, 1);
            boxes = sceneBoxes(scene);
            // Errors of earlier salvos persist, so one full sweep at the end covers them.
            if (salvo.length === 1) checkGrid(buffers(tracer), boxes, 'after cuts');
            checkFar(buffers(tracer), boxes, 'after cuts');
            compare(buffers(tracer), boxes, makeRays(rays, boxes, random, near), 'after cuts');
        }
        assert.ok(log.length > 20, 'the strikes cut nothing');

        // Moving boxes: a turned cube, then the same cube gone again.
        const cube = new T.Mesh(new T.BoxGeometry(1, 2, 1), new T.MeshLambertMaterial({ color: 0x884422 }));
        cube.position.set(2, 40 - 30, 3);
        cube.castShadow = true;
        scene.add(cube);
        scene.updateMatrixWorld(true);
        tracer.sync(scene, eye, [], world, 1);
        assert.ok(tracer.isStatic(cube));
        cube.rotation.y = 0.7;
        scene.updateMatrixWorld(true);
        tracer.sync(scene, eye, [], world, 1);
        assert.ok(!tracer.isStatic(cube));
        const moving = tracer.stats().moving;
        assert.ok(moving > 0);
        const hit = moverTrace(buffers(tracer), [2, 10.3, 9], [0, 0, -1]);
        assert.ok(hit.id !== NONE && hit.t > 5 && hit.t < 6, 'moving box missed');
        boxes = sceneBoxes(scene).filter(b => !(b[1] === 9 && b[4] === 11));
        checkGrid(buffers(tracer), boxes, 'moved mesh left the grid');
        scene.remove(cube);
        tracer.sync(scene, eye, [], world, 1);
        assert.equal(tracer.stats().moving, moving - 1);

        // What the player holds lives in camera space and in its own tree.
        const overlay = new T.Scene(), camera = new T.PerspectiveCamera();
        const held = new T.Mesh(new T.BoxGeometry(0.1, 0.1, 0.1), new T.MeshLambertMaterial({ color: 0x333333 }));
        held.position.set(0, 0, -0.5);
        overlay.add(held);
        overlay.updateMatrixWorld(true);
        camera.position.set(2, 12, 3);
        camera.rotation.y = Math.PI / 2;
        camera.updateMatrixWorld(true);
        tracer.sync(scene, camera.position, [], world, 1, overlay, camera);
        assert.equal(tracer.stats().hands, 1);
        const grip = moverTrace(buffers(tracer), [1, 12, 3], [1, 0, 0], 0.001, 1000, 8 + layout.movers * 16);
        assert.ok(grip.id !== NONE && Math.abs(grip.t - 0.45) < 1e-4, 'hand part misplaced');
        const others = moverTrace(buffers(tracer), [1, 12, 3], [1, 0, 0]);
        assert.ok(others.id === NONE || others.t > 1, 'world rays see the hand');

        // A glowing fitting without a lamp of its own lights until it is gone.
        const dark = { lights: [], tunnelLamps: [] };
        tracer.sync(scene, camera.position, [], dark, 1);
        const before = tracer.lightCount;
        const fitting = new T.Mesh(new T.BoxGeometry(0.4, 0.14, 0.3), new T.MeshBasicMaterial({ color: new T.Color(2.55, 2.38, 1.9) }));
        fitting.geometry.userData.boxes = true;
        fitting.position.set(2, 13, 3);
        scene.add(fitting);
        scene.updateMatrixWorld(true);
        tracer.sync(scene, camera.position, [], dark, 1);
        assert.equal(tracer.lightCount, before + 1);
        checkTiles(buffers(tracer), tracer.group('compute', 'sky', 'sampler'), tracer.lightCount);
        scene.remove(fitting);
        tracer.sync(scene, camera.position, [], dark, 1);
        assert.equal(tracer.lightCount, before);
        tracer.dispose();
    }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
    const started = performance.now();
    checkRays();
    console.log(`voxel territory rays ok (${((performance.now() - started) / 1000).toFixed(1)} s)`);
}
