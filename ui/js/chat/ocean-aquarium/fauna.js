// Ocean aquarium: loads the animals, draws them instanced and lets behaviour.js move them.

import { createSimulation, buildPlateGrid, clamp } from './behaviour.js';
import { createAnimalMaterial } from './rig.js';

// eye centre in model space (|x|, y, z) and radius, read off the baked meshes
const EYES = {
    'tang-blue': [0, 0.083, 0.391, 0.036], clownfish: [0, 0.056, 0.432, 0.025], 'moorish-idol': [0, -0.021, 0.379, 0.028],
    butterflyfish: [0, 0.009, 0.396, 0.032], anthias: [0, 0.005, 0.428, 0.026], 'tang-yellow': [0, 0.06, 0.36, 0.03],
    scad: [0, 0.023, 0.418, 0.034], 'scad-lod': [0, 0.023, 0.418, 0.034], 'shark-reef': [0, -0.01, 0.419, 0.011],
    'shark-hammer': [0, -0.033, 0.476, 0.013], manta: [0, 0.003, 0.431, 0.01], turtle: [0, 0.115, 0.458, 0.018],
    'whale-shark': [0, -0.006, 0.47, 0.009]
};

const COMPONENTS = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const SIZES = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

/** The baked GLB files are plain: one mesh, one primitive, no node transforms. */
export function parseGlb(buffer) {
    const view = new DataView(buffer);
    if (view.getUint32(0, true) !== 0x46546C67) throw new Error('not a GLB file');
    const jsonLength = view.getUint32(12, true);
    const json = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, jsonLength)));
    const binStart = 20 + jsonLength + 8;
    const read = (index) => {
        const acc = json.accessors[index];
        const bv = json.bufferViews[acc.bufferView];
        const Type = COMPONENTS[acc.componentType];
        const size = SIZES[acc.type];
        const stride = bv.byteStride || size * Type.BYTES_PER_ELEMENT;
        const start = binStart + (bv.byteOffset || 0) + (acc.byteOffset || 0);
        const out = new Type(acc.count * size);
        const step = stride / Type.BYTES_PER_ELEMENT;
        const src = new Type(buffer.slice(start, start + stride * (acc.count - 1) + size * Type.BYTES_PER_ELEMENT));
        for (let i = 0; i < acc.count; i++) for (let c = 0; c < size; c++) out[i * size + c] = src[i * step + c];
        return { array: out, size, normalized: !!acc.normalized, count: acc.count };
    };
    const prim = json.meshes[0].primitives[0];
    const a = prim.attributes;
    return {
        position: read(a.POSITION),
        normal: read(a.NORMAL),
        uv: read(a.TEXCOORD_0),
        part: read(a.COLOR_0),
        index: read(prim.indices)
    };
}

/**
 * Repairs the baked part weights so that nothing tears: vertices split at texture seams get the same weight.
 * With `shoulders` (turtle) the front flipper weights are rebuilt, because the baked mask smears them along
 * the rim of the shell: the weight is 1 at the flipper tip and runs out, measured along the surface, at the
 * shoulder.
 */
export function mendWeights(glb, shoulders) {
    const { position, part, index } = glb;
    const scale = part.array instanceof Uint16Array ? 65535 : part.array instanceof Float32Array ? 1 : 255;
    const node = new Int32Array(position.count);
    const seen = new Map();
    const flex = [];
    const code = [];
    const at = [];
    for (let i = 0; i < position.count; i++) {
        const x = position.array[i * 3], y = position.array[i * 3 + 1], z = position.array[i * 3 + 2];
        const key = Math.round(x * 4000) + ',' + Math.round(y * 4000) + ',' + Math.round(z * 4000);
        const g = part.array[i * part.size + 1], b = part.array[i * part.size + 2];
        let n = seen.get(key);
        if (n === undefined) {
            n = flex.length;
            seen.set(key, n);
            flex.push(g); code.push(b); at.push(x, y, z);
        } else if (g > flex[n] || (g === flex[n] && b > code[n])) {
            flex[n] = g; code[n] = b;
        }
        node[i] = n;
    }
    if (shoulders) {
        const links = flex.map(() => []);
        for (let t = 0; t < index.array.length; t += 3) {
            for (let e = 0; e < 3; e++) {
                const a = node[index.array[t + e]], b = node[index.array[t + ((e + 1) % 3)]];
                if (a !== b) { links[a].push(b); links[b].push(a); }
            }
        }
        const span = (a, x, y, z) => Math.hypot(at[a * 3] - x, at[a * 3 + 1] - y, at[a * 3 + 2] - z);
        const front = code.map((c) => c > 0.89 * scale);
        for (let n = 0; n < flex.length; n++) if (front[n]) { flex[n] = 0; code[n] = 0; }
        for (const [sx, sz] of shoulders) {
            // the outermost point of the front flipper (the rear flippers reach just as far out)
            let tip = -1;
            for (let n = 0; n < flex.length; n++) {
                if (front[n] && (tip < 0 || at[n * 3] * Math.sign(sx) > at[tip * 3] * Math.sign(sx))) tip = n;
            }
            if (tip < 0) continue;
            // distance along the surface from the tip
            const far = new Float64Array(flex.length).fill(Infinity);
            far[tip] = 0;
            const queue = [tip];
            const queued = new Uint8Array(flex.length);
            for (let head = 0; head < queue.length; head++) {
                const a = queue[head];
                queued[a] = 0;
                for (const b of links[a]) {
                    const d = far[a] + span(b, at[a * 3], at[a * 3 + 1], at[a * 3 + 2]);
                    if (d < far[b] - 1e-6 && d < 0.8) { far[b] = d; if (!queued[b]) { queued[b] = 1; queue.push(b); } }
                }
            }
            let root = tip, best = Infinity;
            for (let n = 0; n < flex.length; n++) {
                const d = Math.hypot(at[n * 3] - sx, at[n * 3 + 2] - sz);
                if (far[n] < Infinity && d < best) { best = d; root = n; }
            }
            const reach = far[root];
            for (let n = 0; n < flex.length; n++) {
                if (far[n] >= reach) continue;
                flex[n] = Math.round(scale * Math.min(1, (reach - far[n]) / (reach * 0.92)));
                code[n] = scale;
            }
        }
    }
    for (let i = 0; i < position.count; i++) {
        part.array[i * part.size + 1] = flex[node[i]];
        part.array[i * part.size + 2] = code[node[i]];
    }
}

/** Fin and flipper roots: the average of the vertices of one part that barely flex. */
function findPivots(glb) {
    const { position, part } = glb;
    const scale = part.array instanceof Uint16Array ? 65535 : part.array instanceof Float32Array ? 1 : 255;
    const find = (match, side) => {
        const sum = [0, 0, 0];
        let n = 0;
        for (let limit = 0.12; limit < 0.9 && !n; limit *= 2) {
            for (let i = 0; i < position.count; i++) {
                const g = part.array[i * part.size + 1] / scale;
                const b = part.array[i * part.size + 2] / scale;
                const x = position.array[i * 3];
                if (!match(b) || g > limit || (side && Math.sign(x) !== side)) continue;
                for (let c = 0; c < 3; c++) sum[c] += position.array[i * 3 + c];
                n++;
            }
        }
        return n ? sum.map((v) => v / n) : [0, 0, 0];
    };
    const wing = (b) => b > 0.89;
    const rear = (b) => Math.abs(b - 0.75) < 0.11;
    const left = find((b) => Math.abs(b - 0.25) < 0.08, 0);
    const right = find((b) => Math.abs(b - 0.5) < 0.08, 0);
    return {
        left, right,
        wingLeft: find(wing, -1), wingRight: find(wing, 1),
        rearLeft: find(rear, -1), rearRight: find(rear, 1)
    };
}

export async function createFauna({ THREE, renderer, manifest, base, versionedURL, water, rng, tier, view, emit, firstWhaleDelay }) {
    const root = String(base || '').replace(/\/?$/, base ? '/' : '');
    const url = (name) => (versionedURL ? versionedURL(root + name) : root + name);
    const disposables = [];
    const bitmaps = [];

    async function fetchFile(name) {
        const response = await fetch(url(name));
        if (!response.ok) throw new Error('ocean fauna: ' + name + ' ' + response.status);
        return response;
    }
    async function bitmap(name, options) {
        const blob = await (await fetchFile(name)).blob();
        return createImageBitmap(blob, Object.assign({ premultiplyAlpha: 'none', colorSpaceConversion: 'none' }, options));
    }
    async function texture(name, srgb) {
        const image = await bitmap(name);
        bitmaps.push(image);
        const t = new THREE.Texture(image);
        t.flipY = false;
        t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        t.minFilter = THREE.LinearMipmapLinearFilter;
        t.generateMipmaps = true;
        t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
        t.needsUpdate = true;
        disposables.push(t);
        return t;
    }

    function pixels(image) {
        const canvas = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(image.width, image.height)
            : Object.assign(document.createElement('canvas'), { width: image.width, height: image.height });
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(image, 0, 0);
        const data = ctx.getImageData(0, 0, image.width, image.height).data;
        image.close();
        return data;
    }

    // coarse depth of the reef plates, so that nobody swims through a coral
    async function plateGrid(plate) {
        const [data, alpha] = await Promise.all([
            bitmap(plate.data),
            bitmap(plate.ambient, { resizeWidth: 256, resizeHeight: Math.max(1, Math.round(256 * plate.size[1] / plate.size[0])) })
        ]);
        const dw = data.width, dh = data.height, aw = alpha.width, ah = alpha.height;
        return buildPlateGrid(plate, pixels(data), dw, dh, pixels(alpha), aw, ah);
    }

    async function model(entry, meshFile, colorFile, normalFile) {
        const [buffer, map, normalMap] = await Promise.all([
            fetchFile(meshFile).then((r) => r.arrayBuffer()),
            texture(colorFile, true),
            normalFile ? texture(normalFile, false) : null
        ]);
        return { entry, glb: parseGlb(buffer), map, normalMap };
    }

    const jobs = [];
    for (const entry of manifest.fauna) {
        jobs.push(model(entry, entry.mesh, entry.color, entry.normal).then((m) => Object.assign(m, { id: entry.id })));
        if (entry.lod) jobs.push(model(entry, entry.lod.mesh, entry.lod.color, null).then((m) => Object.assign(m, { id: entry.id + '-lod' })));
    }
    const results = await Promise.all([Promise.all(jobs), Promise.all((manifest.plates || []).map(plateGrid))]);
    const [models, grids] = results;

    const species = {};
    for (const entry of manifest.fauna) species[entry.id] = entry;
    const options = (typeof window !== 'undefined' && window.__auraOceanAquariumDebug) || {};
    const leftPlate = (manifest.plates || []).find((p) => p.id === 'reef-left');
    const viewState = (v) => ({ aspect: v.aspect, reefScale: v.reefScale, anchors: v.anchors });
    const random = typeof rng === 'function' ? rng : Math.random;
    const seed = Number.isFinite(options.seed) ? options.seed : (random() * 4294967296) >>> 0;
    const sim = createSimulation(Object.assign({
        seed, tier, species, plates: grids, emit,
        anemone: leftPlate && leftPlate.anemone,
        firstWhaleDelay: Number.isFinite(firstWhaleDelay) ? firstWhaleDelay
            : Number.isFinite(options.firstWhaleDelay) ? options.firstWhaleDelay : 70
    }, viewState(view)));

    const group = new THREE.Group();
    group.name = 'ocean-fauna';
    const meshes = [];
    for (const m of models) {
        const id = m.id;
        const data = sim.groups[id];
        if (!data) continue;
        const { glb, entry } = m;
        const geometry = new THREE.InstancedBufferGeometry();
        geometry.setAttribute('position', new THREE.BufferAttribute(glb.position.array, 3));
        geometry.setAttribute('normal', new THREE.BufferAttribute(glb.normal.array, glb.normal.size, glb.normal.normalized));
        geometry.setAttribute('uv', new THREE.BufferAttribute(glb.uv.array, 2, glb.uv.normalized));
        geometry.setAttribute('aPart', new THREE.BufferAttribute(glb.part.array, glb.part.size, glb.part.normalized));
        geometry.setIndex(new THREE.BufferAttribute(glb.index.array, 1));
        const instanced = [];
        for (const [name, array, size] of [['aPos', data.pos, 3], ['aQuat', data.quat, 4], ['aAnim', data.anim, 4], ['aAnim2', data.anim2, 4]]) {
            const attribute = new THREE.InstancedBufferAttribute(array, size);
            attribute.setUsage(THREE.DynamicDrawUsage);
            geometry.setAttribute(name, attribute);
            instanced.push(attribute);
        }
        mendWeights(glb, entry.rig === 'turtle' ? [[-0.165, 0.2], [0.165, 0.2]] : null);
        const pivots = findPivots(glb);
        if (entry.rig === 'turtle') { pivots.left = pivots.wingLeft; pivots.right = pivots.wingRight; }
        const material = createAnimalMaterial(THREE, {
            water, rig: entry.rig, id: entry.id, map: m.map, normalMap: m.normalMap,
            roughness: entry.roughness, pivots, eye: EYES[m.id]
        });
        const mesh = new THREE.Mesh(geometry, material);
        mesh.name = id;
        mesh.frustumCulled = false;
        mesh.matrixAutoUpdate = false;
        geometry.instanceCount = data.count;
        mesh.visible = data.count > 0;
        group.add(mesh);
        meshes.push({ mesh, data, instanced });
        disposables.push(geometry, material);
    }

    function upload() {
        for (const { mesh, data, instanced } of meshes) {
            mesh.visible = data.count > 0;
            mesh.geometry.instanceCount = data.count;
            if (!data.count) continue;
            for (let i = 0; i < instanced.length; i++) instanced[i].needsUpdate = true;
        }
    }
    upload();

    let disposed = false;
    return {
        group,
        update(timeS, dt, input = {}) {
            if (disposed) return;
            sim.advance(clamp(dt || 0, 0, 0.25), input);
            upload();
        },
        resize(next) {
            if (disposed || !next) return;
            sim.setView(viewState(next));
            upload();
        },
        setTier(next) {
            if (disposed) return;
            sim.setTier(next);
            upload();
        },
        stats() {
            let creatures = 0, species_ = 0, drawCalls = 0, triangles = 0;
            for (const { mesh, data } of meshes) {
                if (!data.count) continue;
                creatures += data.count;
                drawCalls++;
                if (data.id !== 'scad-lod') species_++;
                triangles += data.count * mesh.geometry.index.count / 3;
            }
            return { creatures, species: species_, drawCalls, triangles, whaleVisible: sim.groups['whale-shark'].count > 0, tier: sim.tier, seed };
        },
        dispose() {
            if (disposed) return;
            disposed = true;
            if (group.parent) group.parent.remove(group);
            group.clear();
            for (const d of disposables) d.dispose();
            for (const image of bitmaps) image.close();
            disposables.length = 0;
            bitmaps.length = 0;
            meshes.length = 0;
        },
        /** for test harnesses only */
        debug: { sim, meshes: () => meshes, upload }
    };
}
