import assert from 'node:assert/strict';
import { AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, Color, DoubleSide,
    Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, PerspectiveCamera, PlaneGeometry, Scene } from 'three';
import { drawLists, meshCache } from '../ui/js/desktop/apps/voxel-territory/gpu-batches.js';
import { Batch } from '../ui/js/desktop/apps/voxel-territory/scenery.js';
import { loadResources } from '../ui/js/desktop/apps/voxel-territory/game.js';

function alphaOrder() {
    const scene = new Scene(), overlay = new Scene(), camera = new PerspectiveCamera(65, 1, 0.1, 100);
    const gather = drawLists({ get: g => g });
    const pane = (x, z) => {
        const mesh = new Mesh(new PlaneGeometry(), new MeshBasicMaterial({
            side: DoubleSide, transparent: true, depthWrite: false, opacity: 0.4,
        }));
        mesh.position.set(x, 0, z);
        scene.add(mesh);
        return mesh;
    };
    const a = pane(0, 1), b = pane(0, -1), c = pane(0, -1);
    const additive = pane(0, 0), decal = pane(0, 0), layer = pane(0, 2);
    additive.material.blending = AdditiveBlending;
    Object.assign(decal.material, { opacity: 1, depthWrite: true, alphaTest: 0.5 });
    layer.renderOrder = 20;
    function draw(z = 3) {
        camera.position.z = z;
        camera.lookAt(0, 0, 0);
        camera.updateMatrixWorld();
        const vp = new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        return gather(scene, overlay, { openings: [] }, null, vp, vp, camera.position, 0);
    }
    for (const z of [-3, 3, -3]) {
        const { solid, transparent } = draw(z);
        assert.equal(solid[0].record, decal.geometry);
        const expected = z > 0 ? [b, c, a] : [a, b, c];
        assert.deepEqual(transparent.map(i => i.record.id), [...expected, additive, layer].map(m => m.geometry.id));
    }
    scene.clear();
    const batch = new Batch();
    const glass = a.material;
    glass.userData.windowGlass = true;
    for (const z of [3, 5, 4]) batch.box(0, 0, z, 1, 1, 0.08, 0xf0f0f0);
    batch.finish(scene, glass, false);
    assert.deepEqual(draw(8).transparent.map(i => i.offset), [0, 72, 36]);
    assert.deepEqual(draw(-8).transparent.map(i => i.offset), [36, 72, 0]);
    scene.children[0].geometry.index.array.fill(0, 36, 72);
    assert.deepEqual(draw(-8).transparent.map(i => i.offset), [72, 0]);
    scene.clear();
    const glassPair = new InstancedMesh(new BoxGeometry(), glass, 2);
    for (const j of [0, 1]) {
        glassPair.setMatrixAt(j, new Matrix4().makeTranslation(0, 0, j * 2 - 1));
        glassPair.setColorAt(j, new Color(j ? 0x00ff00 : 0xff0000));
    }
    scene.add(glassPair);
    assert.deepEqual(draw(-3).transparent.map(i => i.start), [1, 0]);
    assert.deepEqual(draw(3).transparent.map(i => i.start), [0, 1]);
    scene.clear();
    const parent = new Group();
    scene.add(parent);
    parent.add(b);
    let updates = 0;
    const update = b.updateWorldMatrix.bind(b);
    b.updateWorldMatrix = (...args) => { updates++; update(...args); };
    for (let i = 0; i < 6; i++) draw();
    const stable = updates;
    draw();
    assert.equal(updates, stable, 'static child recomposed every frame');
    parent.position.y = -1;
    draw();
    assert.equal(b.matrixWorld.elements[13], -1, 'falling parent');
    parent.visible = false;
    assert.equal(draw().transparent.length, 0);
    parent.position.y = 0.5;
    draw();
    parent.visible = true;
    draw();
    assert.equal(b.matrixWorld.elements[13], 0.5, 'hidden branch lost a movement');
    b.position.y = -0.5;
    b.scale.x = 0.4;
    draw();
    assert.equal(b.matrixWorld.elements[13], 0);
    assert.equal(b.matrixWorld.elements[0], 0.4);
}

function uploads() {
    const writes = [];
    const cache = meshCache({
        createBuffer({ size }) {
            const bytes = new ArrayBuffer(size);
            return { getMappedRange: () => bytes, unmap() {}, destroy() {} };
        },
        queue: { writeBuffer(buffer, offset, data, start, size) { writes.push([offset, start, size]); } },
    }, { VERTEX: 1, INDEX: 2, COPY_DST: 4 });
    const g = new BufferGeometry(), attr = new BufferAttribute(new Float32Array(4400 * 3), 3);
    g.setAttribute('position', attr);
    g.setDrawRange(0, 2200);
    cache.get(g);
    attr.needsUpdate = true;
    cache.get(g);
    cache.get(g);
    g.setDrawRange(24, 200);
    cache.get(g);
    attr.needsUpdate = true;
    cache.get(g);
    g.setDrawRange(0, 0);
    attr.needsUpdate = true;
    cache.get(g);
    g.setDrawRange(0, 4400);
    cache.get(g);
    assert.deepEqual(writes, [[0, 0, 52800], [576, 576, 4800], [0, 0, 105600]]);
    cache.dispose();
}

async function startup() {
    const saved = new Map();
    function mock(name, value) {
        saved.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
        Object.defineProperty(globalThis, name, { value, configurable: true });
    }
    let request, closed = 0, badImage, ok = true, delay;
    const db = {
        close() { closed++; },
        transaction() { return { objectStore: () => ({ get: () => {
            const r = {};
            queueMicrotask(() => r.onsuccess());
            return r;
        } }) }; },
    };
    const open = signal => loadResources(path => path, signal ?? new AbortController().signal);
    const settle = () => new Promise(resolve => setImmediate(resolve));
    try {
        mock('matchMedia', () => ({ matches: false }));
        mock('navigator', {});
        mock('Image', class {
            async decode() {
                if (badImage === this.src) throw Error('image');
            }
        });
        mock('fetch', async () => ({ ok, json: async () => ({}) }));
        mock('indexedDB', { open() {
            const r = request = { result: db };
            if (!delay) queueMicrotask(() => r.onsuccess());
            return r;
        } });
        ok = false;
        await assert.rejects(open(), /Missing figure kit/);
        await settle();
        assert.equal(closed, 1);
        ok = true;
        delay = true;
        badImage = 'newspapers.webp';
        await assert.rejects(open(), /image/);
        request.onsuccess();
        await settle();
        assert.equal(closed, 2, 'late open after failed decode');
        badImage = '';
        const controller = new AbortController();
        const pending = open(controller.signal);
        controller.abort();
        request.onsuccess();
        assert.equal(await pending, undefined);
        assert.equal(closed, 3, 'abort and completion double-closed a profile');
        const blocked = open();
        request.onblocked(new Error('blocked'));
        const fallback = await blocked;
        assert.equal(fallback.store.available, false);
        request.onsuccess();
        fallback.store.close();
        assert.equal(closed, 4);
        delay = false;
        const success = await open();
        assert.ok(success.store.available);
        assert.equal(closed, 4);
        success.store.close();
        success.store.close();
        assert.equal(closed, 5);
    } finally {
        for (const [name, descriptor] of saved) {
            if (descriptor) Object.defineProperty(globalThis, name, descriptor);
            else delete globalThis[name];
        }
    }
}

export async function checkRendering() {
    alphaOrder();
    uploads();
    await startup();
}
