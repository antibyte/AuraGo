import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, Color, DoubleSide,
    Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, PerspectiveCamera, PlaneGeometry, Raycaster, Scene, ShaderLib, Vector3 } from 'three';
import { armory } from '../ui/js/desktop/apps/voxel-territory/units.js';
import { uniformInstances } from '../ui/js/desktop/apps/voxel-territory/webgl-units.js';
import { drawLists, meshCache } from '../ui/js/desktop/apps/voxel-territory/gpu-batches.js';
import { mapTextures, targets } from '../ui/js/desktop/apps/voxel-territory/gpu-targets.js';
import { cameraFrame } from '../ui/js/desktop/apps/voxel-territory/retention.js';
import { atmosphere } from '../ui/js/desktop/apps/voxel-territory/scene.js';
import { Finish, kitFinish } from '../ui/js/desktop/apps/voxel-territory/surface-materials.js';
import { bloodGeometry } from '../ui/js/desktop/apps/voxel-territory/surface-light.js';
import { heldItem } from '../ui/js/desktop/apps/voxel-territory/equipment.js';
import { Batch, masonry } from '../ui/js/desktop/apps/voxel-territory/scenery.js';
import { loadResources } from '../ui/js/desktop/apps/voxel-territory/game.js';
import { flameStreams } from '../ui/js/desktop/apps/voxel-territory/flame-stream.js';
import { blastVolumes } from '../ui/js/desktop/apps/voxel-territory/plumes.js';
import { turbulenceTexture } from '../ui/js/desktop/apps/voxel-territory/smoke.js';

function imageFiltering() {
    const uploads = [], passes = [], destroyed = [];
    const reducePrint = { getBindGroupLayout: () => 'mip' };
    const device = {
        createSampler: options => options,
        createBindGroup: ({ entries }) => entries.map(e => e.resource),
        createTexture: options => ({
            ...options,
            createView(range) { return { texture: this, ...range }; },
            destroy() { destroyed.push(this); },
        }),
        queue: {
            writeTexture() {},
            copyExternalImageToTexture(_, { texture }) { uploads.push(texture); },
            submit() {},
        },
        createCommandEncoder: () => ({
            beginRenderPass({ colorAttachments: [{ view }] }) {
                return {
                    setPipeline(pipe) { assert.equal(pipe, reducePrint); },
                    setBindGroup(_, [src]) {
                        assert.equal(src.texture, view.texture);
                        assert.equal(src.mipLevelCount, 1);
                        assert.equal(view.mipLevelCount, 1);
                        passes.push([src.baseMipLevel, view.baseMipLevel]);
                    },
                    draw(count) { assert.equal(count, 3); },
                    end() {},
                };
            },
            finish() {},
        }),
    };
    const sheet = { image: { width: 1536, height: 1024 } };
    const pixel = { image: { width: 1, height: 1, data: new Uint8Array(4) }, version: 0 };
    const previous = globalThis.GPUTextureUsage;
    globalThis.GPUTextureUsage ??= { TEXTURE_BINDING: 4, COPY_DST: 2, STORAGE_BINDING: 8, RENDER_ATTACHMENT: 16 };
    try {
        const filter = { getBindGroupLayout: () => 'filter' };
        const maps = mapTextures(device, pixel, null, null, { reducePrint, highlights: filter, glow: filter });
        const material = maps.bind({ traces: [] }).material;
        assert.equal(material(null)[0].maxAnisotropy, undefined);
        assert.equal(material(sheet)[0].maxAnisotropy, 4);
        assert.equal(material(sheet)[0].mipmapFilter, 'linear');
        assert.equal(maps.bind({ traces: [] }).material(sheet)[6], maps.print(sheet));
        assert.equal(maps.print(pixel).texture.mipLevelCount, 1);
        assert.deepEqual(uploads.map(t => t.mipLevelCount), [3, 1]);
        assert.deepEqual(passes, [[0, 1], [1, 2]]);
        for (const quality of [0, 1, 2, 3]) {
            const target = targets(device, 101, 63, quality, 1);
            const groups = maps.bind(target);
            if (quality >= 2) {
                assert.deepEqual(target.highlights.texture.size, [26, 16]);
                assert.deepEqual(target.halo.texture.size, [26, 16]);
                assert.equal(groups.highlights[0], target.lit);
                assert.equal(groups.glow[0], target.highlights);
            } else {
                assert.ok(!target.highlights && !target.halo);
            }
            for (const { resolve } of [...groups.groupsFor, ...groups.compactGroups]) {
                assert.equal(resolve[7], quality >= 2 ? target.halo : target.lit);
            }
            target.dispose();
            for (const view of [target.highlights, target.halo]) {
                if (view) assert.equal(destroyed.filter(t => t === view.texture).length, 1);
            }
        }
        maps.dispose();
        assert.deepEqual(destroyed.filter(t => uploads.includes(t)), uploads);
    } finally {
        if (previous === undefined) delete globalThis.GPUTextureUsage;
    }
}

function flameVolumes() {
    const field = turbulenceTexture();
    for (const ultra of [false, true]) {
        const scene = new Scene(), overlay = new Scene();
        const camera = new PerspectiveCamera(65, 1, 0.04, 100);
        camera.position.set(0, 1.575, 0);
        camera.updateMatrixWorld();
        const vp = new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        const gather = drawLists({ get: g => g }), stream = flameStreams(scene, field, ultra);
        const actor = { id: 0, hp: 100, x: 0, y: 0, z: 0, height: 1.75, yaw: -Math.PI / 2, pitch: 0,
            jet: { length: 5, until: 1.3 } };
        const state = { player: 0, actors: [actor], time: 1 };
        const held = new Group();
        held.position.set(0.16, -0.15, -0.1);
        function render(time, reduced = false) {
            state.time = time;
            stream(state, reduced, camera, camera, held, []);
            return gather(scene, overlay, { openings: [] }, null, vp, vp, camera.position, time).volumes;
        }
        const volumes = render(1);
        assert.equal(volumes.length, 1);
        const jet = volumes[0];
        assert.equal(jet[3], 6);
        assert.equal(jet[7], 2, 'solid hit should retain a full flame at the impact');
        assert.ok(Math.abs(jet[0] - jet[8] / 2 - 0.16) < 1e-5, 'jet starts at held muzzle');
        assert.ok(Math.abs(jet[2] + jet[10] / 2 + 5) < 1e-5, 'jet stops at the traced surface');
        const mesh = scene.getObjectByName('Flame jets');
        assert.equal(mesh.material.uniforms.field.value, field);
        assert.equal(mesh.count, mesh.material.defines.INTERVALS);
        assert.ok(render(1.2).some(c => c[3] === 5));
        const trail = render(1.4);
        assert.equal(trail.length, 1);
        assert.equal(trail[0][3], 5);
        const [, y, , , radius, , , opacity] = trail[0];
        const wisp = render(1.8)[0];
        assert.ok(wisp[1] > y && wisp[4] > radius && wisp[7] < opacity, 'smoke rises and thins after release');
        assert.equal(render(2.4).length, 0);
        actor.jet = { length: 8, until: 6 };
        state.player = -1;
        const phase = render(3, true)[0][11];
        assert.equal(render(4, true).length, 1);
        assert.equal(render(4, true)[0][11], phase);
        actor.jet.length = 0.1;
        assert.equal(render(4.1).length, 0, 'no reversed jet behind the nozzle');
        actor.jet.length = 8;
        state.actors = Array.from({ length: 32 }, (_, id) => ({ ...actor, id }));
        assert.equal(render(5).length, 32);
        const all = render(5.2);
        assert.equal(all.filter(c => c[3] === 6 && c[7] === 1).length, 32);
        assert.equal(all.filter(c => c[3] === 5).length, ultra ? 16 : 8);
        assert.ok(all.every(c => c.every(Number.isFinite)));
        stream(null, false, camera, camera, null, []);
        assert.ok(scene.children.every(child => !child.visible), 'no streams in menu');

        // The same mesh and GPU record can be reused for a different source next frame.
        const emit = blastVolumes(scene, { site: { fog: 0 } }, field, ultra);
        const fire = { x: 0, y: 0, z: -5, size: 1, born: 0, life: 8, fuel: true };
        function burn(time, reduced) {
            emit([], [fire], time, reduced);
            return gather(scene, overlay, { openings: [] }, null, vp, vp, camera.position, time).volumes[0];
        }
        const gas = burn(2, false);
        assert.equal(gas[3], 2);
        assert.equal(gas[11], 1, 'fuel produces heavier soot');
        const fireOpacity = gas[7], flash = gas[10];
        fire.fuel = false;
        const dying = burn(7, true);
        assert.equal(dying[11], 0, 'pooled wood fire must not inherit fuel');
        assert.ok(dying[7] > 0 && dying[7] < fireOpacity && dying[10] < flash);
        const debris = scene.getObjectByName('Debris fire');
        assert.equal(debris.material.uniforms.clock.value, 0);
        assert.equal(debris.material.uniforms.fuel.value, dying[11]);
        debris.geometry.dispose();
        scene.children.forEach(child => {
            child.dispose();
            child.material.dispose();
        });
        mesh.geometry.dispose();
    }
    field.dispose();
}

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
        const { solid, transparent, occluders } = draw(z);
        assert.equal(occluders.length, 0, 'alpha-tested signs must not occlude their holes');
        assert.equal(solid[0].record, decal.geometry);
        const expected = z > 0 ? [b, c, a] : [a, b, c];
        assert.deepEqual(transparent.map(i => i.record.id), [...expected, additive, layer].map(m => m.geometry.id));
    }
    const opaque = new Mesh(new BoxGeometry(), new MeshBasicMaterial());
    scene.add(opaque);
    const frame = draw();
    assert.equal(frame.occluders.length, 1);
    assert.equal(frame.occluders[0], frame.solid.find(item => item.record === opaque.geometry));
    opaque.visible = false;
    assert.equal(draw().occluders.length, 0);
    opaque.geometry.dispose();
    opaque.material.dispose();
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
    glassPair.frustumCulled = false;
    glassPair.setMatrixAt(0, new Matrix4().makeTranslation(12, 0, 0));
    assert.deepEqual(draw(3).transparent.map(i => i.start), [1], 'offscreen instance retained');
    glassPair.setMatrixAt(0, new Matrix4().makeTranslation(0, 0, -1));
    assert.deepEqual(draw(3).transparent.map(i => i.start), [0, 1], 'returning pane lost or reordered');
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

function weatherCulling() {
    const scene = new Scene(), camera = new PerspectiveCamera(65, 1, 0.04, 100), frame = cameraFrame();
    const cuts = [];
    let queries = 0, roof = 0;
    const exposure = { ceiling() { queries++; return roof; } };
    const draw = atmosphere({ site: { mood: 'rain' }, index: 3, exposure, cuts }, scene, null, frame.contains);
    const rain = scene.children.find(n => n.isLineSegments);
    camera.position.set(1, 9, -4);
    function sample(reduced = false) {
        frame.update(camera);
        draw(12, 0, camera, [], reduced, 0);
        const g = rain.geometry;
        return g.attributes.position.array.slice(0, g.drawRange.count * 3);
    }
    const front = sample();
    assert.ok(queries > 0 && queries < rain.geometry.attributes.position.count / 2);
    assert.equal(front.length, queries * 6, 'upload both ends of each visible streak');
    camera.rotation.y = Math.PI;
    const back = sample();
    assert.ok(back.length && back[2] > camera.position.z && front[2] < camera.position.z, 'stale rain on turn');
    camera.zoom = 3;
    camera.updateProjectionMatrix();
    const zoom = sample();
    assert.ok(zoom.length && zoom.length < back.length, 'stale rain on zoom');
    roof = 30;
    cuts.push({});
    assert.equal(sample().length, 0, 'rain crossed a roof');
    sample(true);
    assert.equal(rain.visible, false);
}

function shadowCulling() {
    const scene = new Scene(), overlay = new Scene(), gather = drawLists({ get: g => g });
    const eye = new Vector3(), vp = new Matrix4(), sun = new Matrix4().makeTranslation(-5, 0, 0);
    const draw = light => gather(scene, overlay, { openings: [] }, null, vp, light, eye, 0);
    const batch = new Batch();
    batch.box(5, 0, 0, 0.3, 1, 18, 0x805136);
    batch.finish(scene, new MeshBasicMaterial());
    const frame = draw(sun);
    assert.equal(frame.shade.length, 1, 'offscreen wall must still cast a shadow');
    assert.equal(frame.solid.length, 0, 'long wall outside camera submitted for shading');
    assert.equal(draw(null).data.length, 0, 'unused shadow-only transforms uploaded');
    scene.children[0].position.x = -5;
    assert.equal(draw(null).occluders.length, 1, 'moved wall culled at its original position');
    assert.equal(draw(vp).shade.length, 1, 'shadow pass did not resume');
}

function weaponFinishes() {
    const kit = armory(JSON.parse(readFileSync('ui/3d/voxel-territory/kit.json')));
    const vp = new Matrix4().makeScale(0.01, 0.01, 0.01), gather = drawLists({ get: g => g });
    for (const first of [true, false]) for (let role = 0; role < 5; role++) {
        const { prop } = kit.soldier(0, role, 0, first);
        const lens = prop.getObjectByName('Scope glass');
        assert.equal(!!lens, role === 4);
        const receiver = prop.isMesh ? prop : prop.children[0];
        const { vtSurface, color } = receiver.geometry.attributes;
        assert.ok(vtSurface.array.includes(Finish.blued));
        for (let i = 0; i < vtSurface.count; i++) if (vtSurface.getX(i) === Finish.blued)
            assert.ok(Math.max(color.getX(i), color.getY(i), color.getZ(i)) < 0.032, 'bright gunmetal');
        if (!lens) continue;
        const m = lens.material, tint = lens.geometry.attributes.color;
        assert.ok(m.transparent && !m.depthWrite && m.opacity > 0 && m.opacity < 1);
        assert.ok(tint.getZ(0) > tint.getX(0));
        const scene = new Scene(), overlay = new Scene();
        (first ? overlay : scene).add(prop);
        prop.position.set(0, 0, 0);
        prop.updateMatrixWorld(true);
        for (const sign of [-1, 1]) for (const x of [-0.017, 0.003, 0.017]) {
            const ray = new Raycaster(new Vector3(x, 0.08, sign < 0 ? 0 : -0.4), new Vector3(0, 0, sign), 0, 0.4);
            assert.deepEqual(ray.intersectObject(prop).map(hit => hit.object.name), [lens.name], 'blocked scope');
        }
        const lists = gather(scene, overlay, { openings: [] }, null, vp, vp, new Vector3(), 1);
        assert.ok((first ? lists.hands : lists.transparent).some(item => item.record === lens.geometry));
        if (!first) {
            const instances = uniformInstances(scene);
            instances.prepare();
            assert.ok(!receiver.visible && prop.visible && lens.visible);
            instances.restore();
            instances.dispose();
        }
    }
    kit.dispose();
}

function vehiclePaint() {
    // The Frostpass tank shares the terrain shader. Its paint must follow
    // the hull in both detail branches while the ground atlas stays put.
    const material = masonry(true, 6);
    try {
        const shader = { ...ShaderLib.lambert, uniforms: {} };
        material.onBeforeCompile(shader);
        assert.match(shader.vertexShader, /vtLocal\s*=\s*position\s*-/);
        const fragment = shader.fragmentShader.replace(/\s+/g, '');
        const grain = [...fragment.matchAll(/vec3q=floor\((\w+)\*/g)];
        assert.deepEqual(grain.map(m => m[1]), ['vtLocal', 'vtLocal']);
        assert.match(fragment, /vec2tile=vec2\(vtLocal\.x\+vtLocal\.z,vtLocal\.y\)/);
        assert.match(fragment, /texture\(vtGround,vtPoint\.xz/);
    } finally {
        material.dispose();
    }
}

function materialFaces() {
    weaponFinishes();
    vehiclePaint();
    const F = Finish;
    const knife = heldItem('knife'), blood = bloodGeometry();
    const tagsUsed = new Set(knife.geometry.attributes.vtSurface.array);
    for (const id of [F.leather, F.blued, F.brass, F.blade]) assert.ok(tagsUsed.has(id));
    assert.ok(!tagsUsed.has(F.blood));
    assert.ok(blood.attributes.vtSurface.array.every(id => id === F.blood));
    // Unrelated swatches, soles and facial details sharing a kit slot
    // must not take the finish of a rifle, a boot or a metal button.
    assert.equal(kitFinish('boot', 5), F.leather);
    assert.equal(kitFinish('boot', 8), F.plain);
    assert.equal(kitFinish('bare-boot', 6), F.plain);
    assert.equal(kitFinish('face0', 5), F.plain);
    assert.equal(kitFinish('prop2', 8), F.blued);
    assert.equal(kitFinish('prop2', 15), F.walnutZ);
    assert.equal(kitFinish('prop2', 4), F.brass);
    const root = new Group(), batch = new Batch(null, { register() {} });
    const plank = batch.box(3, 1, 2, 4, 1, 1, 0x805136);
    const rail = batch.box(3, 2, 2, 4, 1, 1, 0x47565a);
    batch.box(3, 3, 2, 1, 4, 1, 0x805136);
    batch.box(3, 4, 2, 1, 1, 4, 0x805136);
    batch.box(3, 5, 2, 1, 1, 1, 0x93806d);
    batch.box(3, 6, 2, 1, 1, 1, 0xe9cd9f);
    batch.box(3, 7, 2, 1, 1, 1, 0xdec197);
    batch.box(3, 8, 2, 1, 1, 1, 0x88503a);
    batch.box(3, 9, 2, 1, 1, 1, 0x123456);
    const material = new MeshBasicMaterial();
    batch.finish(root, material);
    assert.equal(root.children.length, 1, 'different finishes must still share a draw');
    const original = root.children[0].geometry;
    const ids = [F.timberX, F.iron, F.timberY, F.timberZ, F.granite, F.limestone, F.sandstone, F.brick, F.plain];
    assert.deepEqual([...original.attributes.vtSurface.array], ids.flatMap(id => Array(24).fill(id)));
    const patch = new Batch(null, null, 2);
    for (const box of [plank, rail]) {
        const remnant = box.slice(0, 6);
        remnant[3] = remnant[0] + 0.1;
        patch.cut(box, remnant, box[6], false);
    }
    patch.finish(root, material);
    const cut = root.children[1].geometry, tags = cut.attributes.vtSurface.array;
    assert.ok(tags.slice(0, 24).every(id => id === F.timberX), 'cut changed the grain direction');
    assert.ok(tags.slice(24).every((id, i) => id === (i >= 4 && i < 8 ? F.steel : F.iron)));
    const cache = meshCache({
        createBuffer({ size }) {
            const bytes = new ArrayBuffer(size);
            return { getMappedRange: () => bytes, unmap() {}, destroy() {} };
        },
    }, { VERTEX: 1, INDEX: 2, COPY_DST: 4 });
    for (const geometry of [original, cut, knife.geometry, blood, new BoxGeometry()]) {
        const data = new Uint8Array(cache.get(geometry).vertices.getMappedRange());
        assert.equal(data.length, geometry.attributes.position.count * 24);
        const packed = new Uint16Array(data.buffer);
        for (let i = 0; i < geometry.attributes.position.count; i++) {
            assert.equal(data[i * 24 + 19], geometry.attributes.vtSurface?.getX(i) ?? 0);
            if (geometry.attributes.uv) assert.equal(data[i * 24 + 15], 0);
        }
        if (geometry === original || geometry === cut) {
            const width = geometry === cut ? 100 : 4000;
            const corner = i => [data[i * 24 + 15], packed[i * 12 + 10] - 32768, packed[i * 12 + 11] - 32768];
            assert.deepEqual(corner(0), [1, -1000, -1000]);
            assert.deepEqual(corner(10), [2, 1000, width]);
            assert.deepEqual(corner(23), [3, -width, 1000]);
            if (geometry === original) assert.equal(corner(8 * 24)[0], 0, 'plain face');
        } else if (geometry.attributes.uv) {
            const uv = geometry.attributes.uv.array;
            for (let i = 0; i < uv.length; i++)
                assert.equal(packed[12 * (i >> 1) + 10 + i % 2], Math.round(uv[i] * 65535));
        }
        geometry.dispose();
    }
    cache.dispose();
    knife.material.dispose();
    material.dispose();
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
    const pane = new BoxGeometry();
    const tint = new BufferAttribute(new Float32Array(pane.attributes.position.count * 3), 3);
    pane.setAttribute('color', tint);
    cache.get(pane);
    tint.needsUpdate = true;
    cache.get(pane);
    cache.get(pane);
    assert.deepEqual(writes.slice(3), [[0, 0, 24 * 24]], 'one cold-glass upload with unchanged positions');
    pane.dispose();
    cache.dispose();
}

async function startup() {
    const saved = new Map();
    function mock(name, value) {
        saved.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
        Object.defineProperty(globalThis, name, { value, configurable: true });
    }
    let request, closed = 0, badImage, ok = true, delay, record;
    const db = {
        close() { closed++; },
        transaction() { return { objectStore: () => ({ get: () => {
            const r = { result: record };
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
        for (const [options, expected] of [
            [{ quality: 5 }, [3, true, false, false]],
            [{ quality: 5, comic: true }, [3, false, true, false]],
            [{ quality: 4, raytracing: 'yes' }, [4, false, false, false]],
            [{ quality: 1, raytracing: true, comic: true, smoothing: true }, [1, true, true, true]],
        ]) {
            record = { version: 1, options };
            const { store } = await open();
            const p = store.data.options;
            assert.deepEqual([p.quality, p.raytracing, p.comic, p.smoothing], expected);
            store.close();
        }
    } finally {
        for (const [name, descriptor] of saved) {
            if (descriptor) Object.defineProperty(globalThis, name, descriptor);
            else delete globalThis[name];
        }
    }
}

export async function checkRendering() {
    imageFiltering();
    flameVolumes();
    alphaOrder();
    shadowCulling();
    weatherCulling();
    uploads();
    materialFaces();
    await startup();
}
