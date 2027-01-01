import { completeRevive } from './test-voxel-territory-fieldwork.mjs';
import assert from 'node:assert/strict';
import { checkClosingScene } from './test-voxel-territory-outro.mjs';
import { checkScars } from './test-voxel-territory-scars.mjs';
import { checkInstruments } from './test-voxel-territory-instruments.mjs';
import { checkCollapse } from './test-voxel-territory-collapse.mjs';
import { checkContact } from './test-voxel-territory-contact.mjs';
import { checkCrawling } from './test-voxel-territory-crawl.mjs';
import { checkCasualties } from './test-voxel-territory-casualties.mjs';
import { checkBullets } from './test-voxel-territory-bullets.mjs';
import { checkRetention } from './test-voxel-territory-retention.mjs';
import { readFileSync } from 'node:fs';
import { Matrix4, PerspectiveCamera, PointLight, Box3, Raycaster, Vector3, Scene, MeshBasicMaterial, MeshStandardMaterial } from 'three';
import { fixtureGrid } from '../ui/js/desktop/apps/voxel-territory/fixture-grid.js';
import { undergroundView } from '../ui/js/desktop/apps/voxel-territory/underground.js';
import { bed, vaultBottom } from '../ui/js/desktop/apps/voxel-territory/passages.js';
import { highGround } from '../ui/js/desktop/apps/voxel-territory/landview.js';
import { lightField } from '../ui/js/desktop/apps/voxel-territory/lighting.js';
import { drawLists, meshCache } from '../ui/js/desktop/apps/voxel-territory/gpu-batches.js';
import { windDrift } from '../ui/js/desktop/apps/voxel-territory/wind.js';
import { exposure } from '../ui/js/desktop/apps/voxel-territory/precipitation.js';
import { turbulenceTexture } from '../ui/js/desktop/apps/voxel-territory/smoke.js';
import { gpuLight, prepareWebGPU, rayKit, readyRayKit, reverseCameraDepth } from '../ui/js/desktop/apps/voxel-territory/webgpu.js';
import { lens } from '../ui/js/desktop/apps/voxel-territory/postprocess.js';
import { cutBounce } from '../ui/js/desktop/apps/voxel-territory/radiance.js';
import { burnedWindow, damagedFront, fracture } from '../ui/js/desktop/apps/voxel-territory/ruins.js';
import { conflagration } from '../ui/js/desktop/apps/voxel-territory/fires.js';
import { blastCloud, heatTick, ignite } from '../ui/js/desktop/apps/voxel-territory/heat.js';
import { sites } from '../ui/js/desktop/apps/voxel-territory/maps.js';
import { AUTO, ULTRA, RAYTRACING, graphicsControl, smokeBudget } from '../ui/js/desktop/apps/voxel-territory/graphics.js';
import { rayQuality } from '../ui/js/desktop/apps/voxel-territory/ray-quality.js';
import { frontage, ridges } from '../ui/js/desktop/apps/voxel-territory/district.js';
import { landmarkDetail } from '../ui/js/desktop/apps/voxel-territory/landmarks.js';
import { observerControls } from '../ui/js/desktop/apps/voxel-territory/observer.js';
import { playback, follow } from '../ui/js/desktop/apps/voxel-territory/playback.js';
import { blast, equipmentTick } from '../ui/js/desktop/apps/voxel-territory/devices.js';
import { streetscape } from '../ui/js/desktop/apps/voxel-territory/streetview.js';
import { breach, overlaps, streetHeight, FRACTURE } from '../ui/js/desktop/apps/voxel-territory/erosion.js';
import { excavation } from '../ui/js/desktop/apps/voxel-territory/excavation.js';
import { markRegion, textureUpload } from '../ui/js/desktop/apps/voxel-territory/texture-region.js';
import { sootField } from '../ui/js/desktop/apps/voxel-territory/soot.js';
import { Batch, machinery, masonry, town, windowRows } from '../ui/js/desktop/apps/voxel-territory/scenery.js';
import { clear, trace } from '../ui/js/desktop/apps/voxel-territory/world.js';
import { cathedralView } from '../ui/js/desktop/apps/voxel-territory/cathedral-view.js';
import { newspaperSheets } from '../ui/js/desktop/apps/voxel-territory/inscriptions.js';
import { chipAt, throughWindow } from '../ui/js/desktop/apps/voxel-territory/erosion.js';
import { civilian } from '../ui/js/desktop/apps/voxel-territory/civilian.js';
import { outskirts } from '../ui/js/desktop/apps/voxel-territory/outskirts.js';
import { looseTrim } from '../ui/js/desktop/apps/voxel-territory/trim-support.js';
import { furnishings } from '../ui/js/desktop/apps/voxel-territory/furnishings.js';
import { muzzleEffects } from '../ui/js/desktop/apps/voxel-territory/muzzle.js';
import { handTools } from '../ui/js/desktop/apps/voxel-territory/equipment.js';
import { armory } from '../ui/js/desktop/apps/voxel-territory/units.js';
import { mechanicalCues } from '../ui/js/desktop/apps/voxel-territory/mechanical.js';
import { createAudio } from '../ui/js/desktop/apps/voxel-territory/audio.js';
import { programme, filmShot, runningTime } from '../ui/js/desktop/apps/voxel-territory/briefing.js';
import { stagedSquad } from '../ui/js/desktop/apps/voxel-territory/film-squad.js';
import { radioClips, radioPadding } from '../ui/js/desktop/apps/voxel-territory/receiver.js';
import { chatterCodes } from '../ui/js/desktop/apps/voxel-territory/radio-chatter.js';
import { distantLayers } from '../ui/js/desktop/apps/voxel-territory/horizon.js';
import { heartbeat } from '../ui/js/desktop/apps/voxel-territory/heartbeat.js';
import { fieldVoices } from '../ui/js/desktop/apps/voxel-territory/field-voices.js';
import { painFiles, painName, painTakes, woundedVoices } from '../ui/js/desktop/apps/voxel-territory/wounded-voices.js';
import { cameraPulse, fallingPlaster } from '../ui/js/desktop/apps/voxel-territory/concussion.js';
import { createMatch, fire, snapshot, ability, step as matchStep } from '../ui/js/desktop/apps/voxel-territory/match.js';
import { shove } from '../ui/js/desktop/apps/voxel-territory/shove.js';

function cameraDepth() {
    // Match the world and first-person cameras, including a rotated, off-centre view.
    for (const [fov, near, far] of [[70, 0.04, 250], [48, 0.03, 10]]) {
        const camera = new PerspectiveCamera(fov, 16 / 9, near, far);
        camera.position.set(44, 8, -27);
        camera.lookAt(-5, 2, 19);
        camera.updateMatrixWorld();
        const vp = new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
        const reversed = reverseCameraDepth(vp.clone());
        const inverse = reversed.clone().invert();
        const gpu = new Matrix4().fromArray(reversed.elements.map(Math.fround));
        for (const distance of [near, far * 0.2, far * 0.64, far]) {
            const point = new Vector3(0.13 * distance, -0.07 * distance, -distance).applyMatrix4(camera.matrixWorld);
            const gl = point.clone().applyMatrix4(vp);
            const clip = point.clone().applyMatrix4(reversed);
            assert.ok(Math.abs(clip.x - gl.x) + Math.abs(clip.y - gl.y) < 1e-10);
            assert.ok(Math.abs(clip.z - (1 - gl.z) / 2) < 1e-10);
            assert.ok(clip.applyMatrix4(inverse).distanceTo(point) < 1e-8, 'depth unprojection changed the surface');
            // A millimetre of relief must survive the 32-bit upload and depth buffer.
            const front = new Vector3(0, 0, -distance).applyMatrix4(camera.matrixWorld);
            const back = new Vector3(0, 0, -distance - 0.001).applyMatrix4(camera.matrixWorld);
            assert.ok(Math.fround(front.applyMatrix4(gpu).z) > Math.fround(back.applyMatrix4(gpu).z));
        }
    }
}

async function adapters() {
    cameraDepth();
    const controller = new AbortController();
    const { signal } = controller;
    const kit = {};
    let runs = 0;
    const cold = rayKit(() => { runs++; return kit; }, signal);
    assert.ok(cold.available && cold.idle && !cold.kit);
    assert.equal(runs, 0, 'a capability query started ray tracing');
    const requested = cold.prepare();
    assert.equal(cold.idle, false);
    assert.equal(cold.prepare(), requested, 'changing settings during compilation duplicated the request');
    await requested;
    assert.equal(cold.kit, kit);
    await cold.prepare();
    assert.equal(runs, 1, 'a second selection compiled the shaders again');
    const failed = rayKit(() => { runs++; return null; }, signal);
    await failed.prepare();
    await failed.prepare();
    assert.ok(!failed.available && !failed.idle);
    assert.equal(runs, 2, 'a failed device kept retrying');
    const stopped = new AbortController();
    const closing = rayKit(() => { runs++; return kit; }, stopped.signal);
    const cancelled = closing.prepare();
    stopped.abort();
    await cancelled;
    assert.ok(!closing.available && !closing.kit);
    assert.equal(runs, 2, 'compilation started after shutdown');
    assert.equal(await readyRayKit(Promise.resolve(kit), signal), kit);
    assert.equal(await readyRayKit(Promise.resolve(null), signal), null);
    let complete;
    const compiling = new Promise(resolve => { complete = resolve; });
    const late = readyRayKit(compiling, signal, 1);
    assert.equal(await late, null, 'a slow compiler blocked the classic renderer');
    const window = new AbortController();
    const interrupted = readyRayKit(compiling, window.signal);
    window.abort();
    assert.equal(await interrupted, null);
    complete(kit);
    assert.equal(await late, null, 'a late pipeline changed the selected renderer');
    assert.equal(await prepareWebGPU(signal, null), null);
    assert.equal(await prepareWebGPU(signal, { requestAdapter: async () => null }), null);
    let requests = 0, destroyed = 0;
    const adapter = {
        info: { isFallbackAdapter: true },
        async requestDevice() {
            requests++;
            controller.abort();
            return { destroy: () => destroyed++ };
        },
    };
    const api = { requestAdapter: async () => adapter };
    assert.equal(await prepareWebGPU(signal, api), null);
    assert.equal(requests, 0, 'selected software WebGPU over WebGL');
    adapter.info.isFallbackAdapter = false;
    assert.equal(await prepareWebGPU(signal, api), null);
    assert.equal(destroyed, 1, 'closed game retained a late GPU device');
    assert.equal(await prepareWebGPU(signal, api), null);
    assert.equal(requests, 1, 'requested new device after shutdown');
}

function indirectLight(view) {
    const field = lightField();
    field.matter(0, 3, 0, 2, 4, 1, 0x375cb2);
    field.emission(0, 3, 0, 1, 1, 0.06, 0xffac44);
    field.matter(0, 3, 0, 1, 0.13, 0.12, 0x554331);
    const material = new MeshStandardMaterial();
    field.bake(0, material, view.uniforms);
    const shader = { uniforms: {}, fragmentShader: '#include <lights_fragment_begin>\n#include <opaque_fragment>' };
    material.onBeforeCompile(shader);
    assert.ok(shader.fragmentShader.includes('directLight.color*=vtVisibility'), 'missing point light occlusion');
    assert.equal(shader.uniforms.lightBounce, view.uniforms.bounce);
    material.dispose();
    const texture = view.uniforms.bounce.value;
    assert.ok(texture.isData3DTexture && texture.generateMipmaps);
    const { data, width, height, depth } = texture.image;
    assert.deepEqual([width, height, depth], [192, 128, 33]);
    const sample = (y) => {
        const offset = ((Math.floor(y * 1.5) * height + height / 2) * width + width / 2) * 4;
        return Array.from(data.subarray(offset, offset + 4));
    };
    const lit = sample(3), stone = sample(4.5);
    assert.ok(lit[0] > 170 && lit[0] > lit[1] && lit[1] > lit[2], 'window lost its glow behind a mullion');
    assert.ok(stone[2] > stone[0] && stone[3] === 255, 'wall colour missing');
    assert.deepEqual(sample(9), [0, 0, 0, 0]);
    const version = texture.version;
    const aperture = [-0.62, 2.45, -0.57, 0.62, 3.55, 0.57, 1];
    cutBounce(texture, [[...aperture, 0]], 0);
    assert.equal(texture.version, version, 'small chip triggered a volume upload');
    cutBounce(texture, [[...aperture, 1]], 0);
    assert.deepEqual(sample(3), [0, 0, 0, 0]);
    assert.deepEqual(sample(4.5), stone);
    assert.equal(texture.version, version + 1);
    cutBounce(texture, [[...aperture, 1]], 0);
    assert.equal(texture.version, version + 1, 're-uploaded empty cells');
    cutBounce(texture, [[-1, 4.2, -1, 1, 4.4, 1, 1, 2]], 0);
    assert.deepEqual(sample(4.5), [0, 0, 0, 0], 'breach retained a reflective wall');
    let disposed = 0;
    texture.addEventListener('dispose', () => disposed++);
    field.bake(1, new MeshStandardMaterial(), view.uniforms);
    assert.equal(disposed, 1, 'retained previous map');
    const next = view.uniforms.bounce.value;
    const windowOffset = ((4 * height + height / 2) * width + width / 2) * 4;
    assert.deepEqual(Array.from(next.image.data.slice(windowOffset, windowOffset + 4)), lit, 'cuts survived rebaking');
    next.addEventListener('dispose', () => disposed++);
    view.dispose();
    assert.equal(disposed, 2, 'retained volume after downgrade');
}

function graphics() {
    const controller = graphicsControl(true);
    let time = 0;
    function run(seconds, fps, selected = AUTO, menu = false, device = controller, dpr = 1, renderMs) {
        for (let i = 0; i < seconds * fps; i++) device.frame(selected, (time += 1 / fps), 1600, 900, dpr, menu, renderMs);
        return device.status();
    }
    const best = { choice: AUTO, level: ULTRA, scale: 1, fps: 0, ultraAvailable: true };
    const manual = graphicsControl(false);
    run(3, 37, 1, false, manual);
    assert.equal(manual.frameRate(), 37, 'manual frame counter reported the automatic target');
    assert.equal(manual.frameRate(), manual.status().fps);
    assert.deepEqual(run(12, 3, AUTO, true), best, 'menu timing affected play');
    assert.deepEqual(run(8, 60), { ...best, fps: 60 });
    time += 1.4;
    assert.equal(run(3, 60).scale, 1, 'one isolated stall lowered detail');
    assert.equal(run(14, 50).scale, 1, '50 FPS did not retain full detail');
    assert.equal(run(1.05, 29).scale, 1, 'short slow section lowered detail');
    controller.suspend();
    time += 50;
    assert.equal(run(0.5, 25).scale, 1, 'pause or warm-up affected quality');
    const trimmed = run(4.2, 43);
    assert.equal(trimmed.level, ULTRA);
    assert.ok(trimmed.scale < 1, 'resolution did not respond to sustained load');
    assert.equal(run(3, 60).scale, trimmed.scale, 'quality oscillated');
    assert.equal(run(11, 60).scale, 1, 'no recovery at 60 Hz');
    const floor = run(16, 22);
    assert.equal(floor.level, 0);
    assert.equal(floor.scale, 0.5);
    assert.equal(floor.choice, AUTO);
    assert.equal(run(120, 90).level, ULTRA, 'no recovery after load cleared');
    assert.equal(run(9, 90, AUTO, false, controller, 1.5).scale, 1.5, 'unused high-DPI headroom');
    assert.equal(run(1, 90).scale, 1, 'stale density after display change');
    for (const [level, scale] of [0.73, 1, 1.6, 1.6].entries()) {
        const fixed = run(10, 20, level, false, controller, 2);
        assert.equal(fixed.level, level, 'manual level was overridden');
        assert.equal(fixed.scale, scale);
    }
    const cpu = graphicsControl(true, true);
    assert.deepEqual(run(3, 3, AUTO, true, cpu), { ...best, scale: 0.5 }, 'automatic startup on software');
    assert.equal(run(3, 12, AUTO, false, cpu).level, 0, 'sustained overload on software');
    assert.equal(run(12, 90, AUTO, false, cpu).scale, 0.73, 'software hint blocks recovery');
    assert.equal(run(1, 60, AUTO, true, graphicsControl(true), 1.5).scale, 1.5, 'initial Ultra density');
    assert.equal(run(2, 20, ULTRA, false, cpu).level, ULTRA, 'software hint overrides a manual choice');
    const capped = graphicsControl(true);
    assert.deepEqual(run(12, 30, AUTO, false, capped, 1, 8), { ...best, fps: 30 }, 'refresh cap reduced WebGPU quality');
    assert.ok(run(6, 30, AUTO, false, capped, 1, 25).level < ULTRA, 'slow GPU treated as display cap');
    assert.deepEqual(run(110, 30, AUTO, false, capped, 1, 9), { ...best, fps: 30 }, 'no recovery on a slow display');
    const fallback = graphicsControl(false);
    assert.equal(run(12, 90, AUTO, false, fallback).level, 2);
    assert.equal(run(2, 60, ULTRA, false, fallback).level, 2);
    assert.equal(run(2, 60, RAYTRACING, false, fallback).level, 2);
    assert.equal(controller.status().level, ULTRA, 'controllers shared state');

    // No implicit ray tracing, even on a fast adapter with a warm shader cache.
    const device = graphicsControl(true);
    function sample(preset, enabled, fps, seconds, menu = false) {
        let frame;
        for (let i = 0; i < fps * seconds; i++) {
            frame = device.frame(preset, time += 1 / fps, 1600, 900, 1, menu, 4, enabled);
            assert.equal(frame.tier, enabled ? 4 : 0);
            assert.equal(frame.rays, enabled);
        }
        return frame;
    }
    const full = { level: ULTRA, scale: 1, rays: true, tier: 4 };
    for (const preset of [AUTO, 0, 1, 2, ULTRA]) {
        sample(preset, false, 120, 4, true);
        sample(preset, false, 120, 30);
        assert.deepEqual(sample(preset, true, 60, 2, true), full);
        assert.deepEqual(sample(preset, true, 14, 12), full, 'fixed RT4 downgraded under load');
        assert.equal(device.status().choice, RAYTRACING);
        assert.equal(sample(preset, false, 60, 3).level, preset === AUTO ? ULTRA : preset);
        assert.equal(device.status().choice, preset, 'fixed RT4 replaced the classic preference');
    }
    assert.equal(fallback.frame(1, time, 800, 600, 1, false, 4, true).tier, 0);
    assert.ok(sample(AUTO, false, 14, 12).level < ULTRA, 'sustained stalls did not lower automatic quality');
    assert.equal(sample(AUTO, false, 60, 120).level, ULTRA, 'automatic did not recover');

    let ceiling = 0;
    const world = { exposure: { ceiling: () => ceiling } }, eye = { x: 0, y: 1.7, z: 0 };
    const lighting = rayQuality();
    const at = (tier, ms, wet = 0, sun = 0.6, reset = false) =>
        [...lighting(tier, world, eye, wet, sun, false, ms, reset, false).weights];
    assert.deepEqual(at(1, 0), [0, 0, 0, 0]);
    assert.deepEqual(at(2, 225), [0, 0.5, 0, 2], 'mirror did not fade or clear stale history');
    assert.deepEqual(at(2, 450), [0, 1, 0, 0]);
    assert.deepEqual(at(3, 900), [1, 1, 0, 1]);
    assert.deepEqual(at(4, 1350), [1, 1, 1, 4]);
    ceiling = 8;
    assert.deepEqual(at(2, 1800), [0, 1, 0, 0], 'flickered below doorway');
    assert.deepEqual(at(2, 2600), [1, 0, 0, 1], 'no indirect light indoors');
    ceiling = 0;
    assert.deepEqual(at(2, 3000, 0.8, 0.42, true), [0, 1, 0, 2], 'rain needs mirrors');
    assert.deepEqual(at(2, 3200, 0, 0.42, true), [0, 0, 1, 4], 'low sunlight needs shafts');
    assert.deepEqual([...lighting(4, world, eye, 0, 0.42, false, 3201, false, true).weights],
        [1, 1, 1, 3], 'fixed Ultra waited for an automatic fade');
}

function architecture() {
    for (const [index, site] of sites.entries()) {
        const { world } = createMatch({ index });
        const checkBox = (x, y, z, w, h, d, color) => {
            assert.ok([x, y, z, w, h, d, color].every(Number.isFinite));
            assert.ok(Math.min(w, h, d) > 0);
        };
        const stacks = [];
        landmarkDetail(world, checkBox, checkBox, stacks);
        for (const f of stacks) assert.ok(f.steam && f.y > 3 && f.size > 0);
        let signs = 0;
        for (const [i, [, , width, depth, height]] of site.blocks.entries()) {
            if (world.homes.includes(i) || site.cathedral === i) continue;
            const face = (u, y, v, w, h, d, color, glow) => {
                checkBox(u, y, v, w, h, d, color);
                assert.ok(y + h / 2 <= height + 0.001);
                if (y - h / 2 < 2.2) assert.ok(Math.abs(u) - w / 2 >= 1.49, site.name + ' blocked archway');
                if (glow) signs++;
            };
            const scar = damagedFront(world, i, windowRows(height));
            for (const axis of [0, 1]) for (const side of [-1, 1]) {
                const marked = scar?.axis === axis && scar.side === side;
                frontage(face, index, i, axis, side, axis ? depth : width, height, marked, true);
            }
        }
        assert.ok(signs, site.name + ' missing district sign');
        const scene = new Scene(), mat = new MeshBasicMaterial();
        const update = machinery(world, scene, mat, mat);
        const snapshot = { stage: 0, flag: -1, progress: 0, objective: {} };
        const frame = (t, reduced) => {
            update(snapshot, t, reduced);
            scene.updateMatrixWorld(true);
            return scene.children.flatMap(n => n.matrixWorld.toArray());
        };
        assert.deepEqual(frame(1, true), frame(3, true));
        if (site.landmark[2] === 'cable') {
            const [x, z] = site.landmark;
            const car = scene.children.find(n => n.position.x === x && n.position.z === z + 2);
            assert.ok(car);
            snapshot.stage = 2;
            snapshot.progress = 0.6;
            frame(3, true);
            assert.equal(car.position.x, x + 24);
            assert.ok(car.position.y > 12.4);
        } else if (site.landmark[2] !== 'forge') assert.notDeepEqual(frame(1, false), frame(3, false));
        scene.traverse(n => {
            n.geometry?.dispose();
            n.material?.dispose();
        });
    }
}

function districtFires() {
    for (const [index, site] of sites.entries()) {
        const { world } = createMatch({ index });
        const sources = [];
        for (const [i, block] of site.blocks.entries()) {
            const damage = damagedFront(world, i, windowRows(block[4]));
            if (!damage) continue;
            assert.ok(!world.homes.includes(i), 'fire covers a playable window');
            assert.ok(Math.abs(damage.u) > 2.2 && damage.y - damage.half > 0.9);
            assert.ok(damage.y + damage.half < block[4]);
            burnedWindow((...face) => assert.ok(!face[7], 'burned window has a permanent light'), damage, i, true);
            sources.push(damage.source);
        }
        assert.ok(sources.length >= 3);
        assert.deepEqual(world.burning, sources);
        const scene = new Scene();
        const render = conflagration(scene, world, sources, true);
        const eye = new Vector3(sources[0].x, 1.6, sources[0].z);
        const [smoke, fire, sparks] = scene.children;
        render(1, eye, false, false);
        assert.ok(smoke.count && fire.count && sparks.count);
        const before = fire.instanceMatrix.array.slice();
        render(1.3, eye, false, false);
        assert.notDeepEqual(fire.instanceMatrix.array, before);
        render(2, eye, false, true);
        const steady = fire.instanceMatrix.array.slice();
        const plume = smoke.instanceMatrix.array.slice();
        render(3, eye, false, true);
        assert.equal(sparks.count, 0);
        assert.deepEqual(fire.instanceMatrix.array, steady);
        assert.deepEqual(smoke.instanceMatrix.array, plume);
        for (const part of world.fragile) ignite(world,part,6);
        render(6, eye, false, false);
        assert.equal(world.debris.length, 5);
        for (const m of [smoke, fire, sparks]) {
            assert.ok(m.count <= m.instanceMatrix.count);
            m.geometry.dispose();
            m.material.dispose();
            m.dispose();
        }
        const rebuilt = createMatch({ index }).world;
        const tick = time => heatTick({world, actors:[], time});
        assert.equal(rebuilt.debris.length, 0);
        tick(7);
        assert.equal(world.debris[0].born, 6);
        tick(24);
        assert.equal(world.debris.length, 0);
        const panel = world.fragile.find(b => b.kind === 'panel');
        fracture(panel, (x, y, z, w, h, d) => {
            if (y - h / 2 < 2.2) assert.ok(Math.abs(z - panel.z) - d / 2 >= panel.d / 2 - 0.55);
        });
        ignite(world,panel,25);
        const [edge] = world.debris;
        assert.ok(Math.abs(edge.z - panel.z) > panel.d / 2 - 0.25);
        ignite(world,world.fragile.find(b => b.kind !== 'panel'),26);
        assert.equal(world.debris.length,2);
        tick(34);
        assert.deepEqual(world.debris,[edge]);
        tick(38);
        assert.equal(world.debris.length,0);
    }
}

function newsprint() {
    const editions = new Set();
    for (const index of sites.keys()) {
        const { world: w } = createMatch({ index });
        const scene = new Scene(), sheets = newspaperSheets(w, scene, {}, () => {});
        const mesh = scene.children[0], log = [];
        for (const p of w.facadeGlass.values()) {
            if (!p.paper) continue;
            const x = p.axis ? p.mid + 0.25 : p.wall.x;
            const z = p.axis ? p.wall.z : p.mid + 0.25;
            const see = y => throughWindow(p.wall, 0, 0, x, y, z, 0, 0, 0);
            assert.ok(!see(p.y));
            assert.equal(see(p.y + p.half * 0.66), !p.paper.full);
            editions.add(p.paper.id);
            log.push([...p.bounds, p.wall.serial, 1]);
        }
        assert.ok(log.length && log.length < w.facadeGlass.size / 2);
        assert.ok(mesh.geometry.index.count >= log.length * 12);
        sheets.sync(log, 0);
        assert.equal(mesh.geometry.index.count, 0, 'paper survived shattered panes');
        mesh.geometry.dispose();
        mesh.material.map.dispose();
        mesh.material.dispose();
    }
    assert.equal(editions.size, 4);
}

function facades() {
    // Check the actual boxes submitted to the light field, including plaster,
    // grout, individual bricks and cracks. Paper may be torn off any pane.
    const masonryColours = new Set([0x948578, 0x463c36, 0x88503a, 0xaa674d, 0x463931]);
    for (const [index, site] of sites.entries()) {
        const { world } = createMatch({ index });
        const scene = new Scene(), material = new MeshBasicMaterial();
        const panes = [...world.facadeGlass.values()].map(({ bounds, axis, mid, y, half }) => {
            const box = bounds.slice(), across = 2 - axis;
            box[across] = mid - 0.67 + 1e-6;
            box[across + 3] = mid + 0.67 - 1e-6;
            box[1] = y - half - 0.125 + 1e-6;
            box[4] = y + half + 0.125 - 1e-6;
            return box;
        });
        let detail = 0;
        const boxes = [];
        world.carving = { register(mesh, batch) { boxes.push(...batch); } };
        town(world, scene, material, material, {
            matter(x, y, z, width, height, depth, colour) {
                if (!masonryColours.has(colour)) return;
                detail++;
                const box = [x - width / 2, y - height / 2, z - depth / 2,
                    x + width / 2, y + height / 2, z + depth / 2];
                assert.ok(!panes.some(b => overlaps(box, b)), site.name + ' masonry inside glass at ' + [x, y, z]);
            },
        });
        delete world.carving;
        districtDetails(world, boxes);
        assert.ok(detail > 100 && panes.length, site.name);
        scene.traverse(m => {
            m.geometry?.dispose();
            m.material?.dispose();
            if (m.isInstancedMesh) m.dispose();
        });
        for (const [, , , , height] of site.blocks) {
            const rows = windowRows(height);
            assert.ok(rows.length && (height < 6 || rows.length > 1));
            let previous = 0;
            for (const { y, half } of rows) {
                const sill = y - half - 0.07;
                const lintel = y + half + 0.145;
                assert.ok(sill > previous && half > 0.5);
                assert.ok(sill > 3.75 || lintel < 3.09, 'window crosses ledge');
                assert.ok(lintel <= height - 0.62, site.name + ' window crosses cornice');
                previous = lintel;
            }
        }
    }
}

function treatmentPose() {
    const kit = armory(JSON.parse(readFileSync('ui/3d/voxel-territory/kit.json')));
    const actor = snapshot(createMatch({ index: 0, role: 1 })).actors[0];
    const medic = { ...actor, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, lean: 0, using: false, slot: 5 };
    const position = node => node.getWorldPosition(new Vector3());
    for (const side of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
        const { root, body, prop, update } = kit.soldier(0, 1, 0);
        const head = body.children[2];
        const point = new Vector3(Math.cos(side) * 0.72, 0.29, Math.sin(side) * 0.72);
        function pose(t, target, reduced = false) {
            update(medic, t, false, () => 0, undefined, reduced, null, [], target);
            root.updateMatrixWorld(true);
            return position(head);
        }
        const start = pose(0);
        for (let i = 1; i <= 54; i++) pose(i / 60, point);
        const held = position(head);
        assert.ok(start.y - held.y > 0.5 && body.rotation.x < -0.9 && !prop.visible);
        assert.ok(held.distanceTo(pose(0.9, point)) < 1e-6, 'paused treatment drifted');
        const gaze = () => head.getWorldDirection(new Vector3()).negate()
            .dot(point.clone().sub(position(head)).normalize());
        assert.ok(gaze() > 0.98, 'medic looked away');
        for (const upper of body.children.slice(3, 5)) {
            const hand = upper.children[0].children[0];
            assert.ok(position(hand).distanceTo(point) < 0.25, 'hand missed patient');
        }
        point.z += 0.37;
        point.y += 0.12;
        for (let i = 55; i <= 100; i++) pose(i / 60, point);
        assert.ok(gaze() > 0.98, 'medic lost moving patient');
        const low = position(head);
        assert.ok(pose(101 / 60).distanceTo(low) < 0.08, 'snapped out of treatment');
        for (let i = 102; i <= 150; i++) pose(i / 60);
        assert.ok(prop.visible && position(head).y > start.y - 0.05, 'held after cancellation');
        const reduced = pose(4, point, true);
        assert.ok(gaze() > 0.98 && !prop.visible);
        assert.ok(pose(4.05, point, true).distanceTo(reduced) < 1e-6);
    }
    assert.equal(medic.yaw, 0);
    assert.equal(medic.pitch, 0);
    kit.dispose();
}

function falls() {
    const game = createMatch({ index: 0, team: 0, role: 1 });
    const [medic, mate] = game.actors;
    Object.assign(medic, { x: -56, z: 0, yaw: 0, pitch: 0 });
    Object.assign(mate, { x: -55, z: 0, yaw: Math.PI, shield: 0, hp: 1, speed: 4 });
    fire(game, medic);
    const down = snapshot(game).actors[1];
    assert.equal(down.hp, 0);
    assert.equal(down.fall.speed, 4);
    assert.equal(down.fall.from, Math.PI);
    const rig = armory(JSON.parse(readFileSync('ui/3d/voxel-territory/kit.json')));
    const { root, update } = rig.soldier(0, mate.role, 1);
    const body = root.children[0], thigh = root.children[1], head = body.children[2];
    const sample = (a, age, floor = () => 0) => {
        update(a, a.hit + age, false, floor);
        root.updateMatrixWorld(true);
        const box = new Box3().setFromObject(root, true);
        assert.ok(Number.isFinite(box.min.y) && Number.isFinite(box.max.y));
        return { box, head: head.getWorldPosition(new Vector3()), knee: thigh.children[0].rotation.x };
    };
    for (const from of [Math.PI, 0, Math.PI / 2]) {
        const a = { ...down, fall: { ...down.fall, from } };
        const before = sample(a, 0), middle = sample(a, 0.36), end = sample(a, 1.4);
        assert.ok(before.head.y > middle.head.y && middle.head.y > end.head.y + 0.3);
        assert.ok(Math.abs(before.knee - middle.knee) > 0.25, 'knees must articulate');
        assert.ok(end.box.max.y < 0.85 && end.box.min.y > -0.035);
        const dead = { ...a, down: 0 };
        assert.ok(sample(dead, 1.4).head.distanceTo(sample(dead, 7).head) < 1e-6, 'resting body moves');
        assert.ok(middle.head.distanceTo(sample(a, 0.36).head) < 1e-6, 'pose depends on frame history');
    }
    for (const height of [0.68, 1.18, 1.75]) {
        const a = { ...down, height, y: 3.2 };
        for (let frame = 0; frame <= 36; frame++) {
            const { box } = sample(a, frame / 30, () => 3.2);
            assert.ok(box.min.y > 3.165, 'body penetrated the deck at ' + height + '/' + frame);
            if (height < 1) assert.ok(box.max.y < 4.1, 'prone body stood up');
        }
    }
    assert.ok(ability(game, medic));
    assert.ok(completeRevive(game, medic));
    const revived = snapshot(game).actors[1];
    assert.equal(revived.fall, null);
    assert.ok(sample(revived, 2).head.y > 1.35);
    assert.equal(root.rotation.x, 0);
    rig.dispose();
}

// Sample the rendered joints in both orientations. Revive mid-reach so the
// very first frame must retain the exact pose the viewer saw on the ground.
function recoveries() {
    const kit = armory(JSON.parse(readFileSync('ui/3d/voxel-territory/kit.json')));
    const actor = snapshot(createMatch({ index: 1 })).actors[1];
    const pose = { ...actor, life: 8, deaths: 1, x: 0, y: 0, z: 0, pitch: 0, yaw: -Math.PI / 2, speed: 0, pace: 0 };
    const plane = () => 0;
    const styles = new Set(), gestures = new Set(), prone = new Set(), releases = [];
    for (const id of [0, 1, 2, 3]) for (const side of [0, Math.PI]) {
        const { root, prop, update } = kit.soldier(0, 1, 1);
        const live = { ...pose, id };
        const down = { ...live, hp: 0, hit: 0, down: 30, fall: { speed: 0, from: live.yaw + side } };
        const [body, left, right] = root.children;
        const joints = [
            body, body.children[2], ...body.children.slice(3, 5).map(a => a.children[0].children[0]),
            ...[left, right].flatMap(a => [a.children[0], a.children[0].children[0]]), prop,
        ];
        const sample = (a, t, reduced = false) => {
            update(a, t, false, plane, undefined, reduced);
            root.updateMatrixWorld(true);
            return joints.map(j => j.getWorldPosition(new Vector3()));
        };
        const same = (a, b, label) => a.forEach((v, i) => assert.ok(v.distanceTo(b[i]) < 1e-6, label + ' joint ' + i));
        const dead = { ...down, down: 0 };
        same(sample(down, 0.47), sample(dead, 0.47), 'gesture during fall');
        same(sample(dead, 2), sample(dead, 7), 'dead actor gestured');
        same(sample(down, 2, true), sample(down, 4, true), 'reduced motion');
        const rest = sample(down, 1.8);
        let peak = 0, time = 0, reached, last = rest;
        for (let frame = 55; frame <= 174; frame++) {
            const t = frame / 30;
            const points = sample(down, t);
            for (const j of [1, 2, 3]) assert.ok(points[j].distanceTo(last[j]) < 0.17, 'gesture jumped');
            last = points;
            const hand = Math.max(points[2].y, points[3].y);
            if (peak < hand) {
                peak = hand;
                time = t;
                reached = points;
            }
            assert.ok(Math.min(points[2].y, points[3].y) < 0.32, 'both hands raised');
            assert.ok(Math.min(points[2].y, points[3].y) > 0.06, 'glove through floor');
            same(points.slice(4), rest.slice(4), 'gesture displaced knees, boots or equipment');
        }
        assert.ok(peak > 0.46 && time > 2);
        const atRest = sample(down, 5.9);
        assert.ok(Math.max(atRest[2].y, atRest[3].y) < 0.22, 'hand never lowered');
        const after = sample(down, time + 0.7);
        releases.push(Math.max(after[2].y, after[3].y) / peak);
        let previous = sample(down, time);
        same(previous, reached, 'gesture changed on replay');
        assert.ok(previous[1].y > rest[1].y + 0.045, 'head stayed down');
        same(sample(down, time), previous, 'held gesture');
        if (!side) gestures.add([time, peak.toFixed(2), previous[2].y > previous[3].y].join('/'));
        else {
            // Measure along the fallen body, independent of the original facing.
            const axis = previous[1].clone().sub(previous[0]).setY(0).normalize();
            const hand = previous[2].y > previous[3].y ? 2 : 3;
            const reach = previous[hand].clone().sub(previous[1]).dot(axis);
            assert.ok(reach > 0.22 || reach < -0.12, 'indistinct prone gesture');
            prone.add(hand + '/' + Math.sign(reach));
        }
        for (let frame = 0; frame <= 114; frame++) {
            const now = time + (1 + frame) / 60;
            const points = sample(live, now);
            if (frame === 0) same(points, previous, 'revival snapped');
            points.forEach((v, j) => {
                assert.ok(v.distanceTo(previous[j]) < 0.18, 'discontinuity ' + [id, side, frame, j]);
                assert.ok(v.y > -0.02, 'joint under the floor');
            });
            if (frame === 25) {
                assert.ok(points[0].y < 0.55 && points[1].y > rest[1].y + 0.22, 'skipped bracing phase');
                same(sample(live, now), points, 'held recovery');
            }
            if (frame === 47 && !side) {
                styles.add(Math.round(points[0].y * 100) + '/' + Math.round(points[4].y * 100));
            }
            previous = points;
        }
        assert.ok(previous[0].y > 0.8 && previous[1].y > 1.32, 'never regained stance');
        sample(down, 8);
        sample(live, 8.016);
        const fresh = sample({ ...live, life: 9, x: 12 }, 8.032);
        assert.ok(fresh[0].y > 0.8 && Math.abs(fresh[0].x - 12) < 0.08, 'rise leaked across lives');
    }
    // On a slope a folding shin can pass straight down. A change in the
    // horizontal projection must not throw the heel across the planted knee.
    const slope = (x, z) => Math.min(0.2, Math.max(-0.2, 0.09 * x + 0.062 * z));
    const live = { ...pose, id: 2, height: 1.75 };
    const fallen = { ...live, hp: 0, down: 30, hit: 0, height: 1.18, fall: { from: live.yaw, speed: 0.96 } };
    for (const hz of [30, 60, 144]) {
        const { root, update } = kit.soldier(0, 1, 1);
        const boot = root.children[1].children[0].children[0];
        let last;
        for (let frame = -1; frame < 2 * hz; frame++) {
            update(frame < 0 ? fallen : live, 3.4 + frame / hz, false, slope);
            const p = boot.getWorldPosition(new Vector3());
            if (!frame) assert.ok(p.distanceTo(last) < 1e-6);
            if (last) assert.ok(p.distanceTo(last) < 11 / hz, 'heel flipped at ' + hz + ' Hz');
            last = p;
        }
    }
    assert.equal(styles.size, 4);
    assert.equal(gestures.size, 4);
    assert.ok(Math.min(...releases) < 0.4 && Math.max(...releases) > 0.7, 'missing rapid or sustained reach');
    assert.equal(prone.size, 4, 'each free hand should reach both ahead and back');
    kit.dispose();
}

function sampleSoot(field, x, y, z) {
    const { data, width, height, depth } = field.image;
    const row = Math.floor(y * 2) + depth - 38;
    return data[Math.floor(x * 2 + width / 2) + width * (Math.floor(z * 2 + height / 2) + height * row)];
}

function tunnelDamage() {
    // Strike the crypt niches and the painted service corridor in the actual game batches.
    for (const [index, x, z] of [[0, -3.18, -16], [4, 2.18, -3]]) {
        const g = createMatch({ index }), w = g.world;
        const view = createMatch({ index }).world, scene = new Scene();
        const material = masonry(), light = new MeshBasicMaterial(), history = {};
        const soot = sootField(view, material, history);
        const carving = view.carving = excavation(view, Batch, scene);
        view.fixtureGrid = fixtureGrid();
        const draw = undergroundView(view, scene, material, light, Batch, soot.texture);
        const eye = new Vector3(x, bed + 1.53, z);
        assert.ok(draw(eye, 0, true));
        const forward = new Vector3(0, 0, 1);
        function renderedDepth(y) {
            scene.updateMatrixWorld(true);
            const ray = new Raycaster(new Vector3(x, y, z), forward, 0, 5);
            const hit = ray.intersectObjects(scene.children).find(h => h.object.material.uniforms?.vtSoot);
            assert.ok(hit, 'visible gap behind tunnel lining');
            assert.equal(hit.object.material.uniforms.vtSoot.value, soot.texture);
            return hit.distance;
        }
        const player = g.actors[0];
        Object.assign(player, { x, y: bed, z, yaw: Math.PI / 2, pitch: 0, slot: 2 });
        const depth = (world, y) => trace(world, x, y, z, 0, 0, 1, 5);
        const y = bed + player.height * 0.9;
        const before = depth(w, y);
        const initial = renderedDepth(y);
        fire(g, player);
        assert.equal(g.events.at(-1).cut, 'chip');
        carving.sync(w.cuts);
        assert.ok(Math.abs(depth(w, y) - before - 0.125) < 1e-6);
        assert.ok(Math.abs(renderedDepth(y) - depth(w, y)) < 1e-5 && renderedDepth(y) > initial);
        for (const dy of [-1, 1]) {
            const ray = hit => trace(w, x, y, z, 0, dy, 0, 8, hit);
            const start = ray();
            for (let i = 0; i < 6; i++) {
                const hit = {}, distance = ray(hit);
                chipAt(w, hit.box, { tx: x, ty: y + dy * distance, tz: z }, hit.axis, -dy);
            }
            assert.ok(Math.abs(ray() - start - (dy < 0 ? 0.125 : 0.375)) < 1e-6);
        }
        const event = { owner: 0, team: player.team, kind: 'launcher', x, y: eye.y, z: z + 1.32 };
        blast(g, event);
        const hit = snapshot(g);
        carving.sync(hit.cuts, hit.events);
        draw(eye, 1, false);
        soot(hit.events, false);
        const burst = hit.events.find(e => e.type === 'blast');
        assert.ok(burst.masonry.pieces.some(b => b[4] < -1), 'no underground masonry fragments');
        assert.ok(Math.abs(depth(w, y) - before - 0.375) < 1e-6);
        assert.equal(depth(w, y), depth(view, y));
        assert.ok(Math.abs(renderedDepth(y) - depth(w, y)) < 1e-5, 'rendered crater disagrees with ray');
        assert.ok(renderedDepth(bed + 0.035) < 2, 'floor cuts exposed the sky under the wall');
        assert.ok(sampleSoot(soot.texture, x, y, z + 1.55) > 90);
        assert.equal(sampleSoot(soot.texture, x, 0.1, z), 0, 'soot reached the street');
        assert.equal(trace(w, x, 1, z, 0, -1, 0, 9), 1, 'pavement breached from below');
        assert.ok(clear(w, x, z, bed) && !clear(w, x, z + 1.9, bed));
        assert.ok(w.cuts.every(c => c[4] < 0 && c[0] < c[3] && c[1] < c[4] && c[2] < c[5]));
        const cloud = blastCloud(burst, 1.4, {});
        assert.ok(cloud.y + cloud.height <= vaultBottom + 1e-6, 'cloud leaked through the vault');
        // A lamp lost while the camera was outside must not light the damaged wall on return.
        const lamp = new Vector3().copy(view.tunnelLamps.reduce((a, b) =>
            eye.distanceToSquared(a) < eye.distanceToSquared(b) ? a : b));
        draw(new Vector3(0, 3, 35), 2, false);
        blast(g, { ...event, kind: 'grenade', x: lamp.x, y: lamp.y, z: lamp.z });
        const next = snapshot(g);
        carving.sync(next.cuts, next.events);
        draw(lamp, 3, true);
        assert.ok(view.tunnelLamps.every(p => lamp.distanceTo(p) > 0.1), 'detached tunnel light');
        if (index === 4) {
            const port = w.tunnel.ports[0];
            const sx = port.x + port.side / 6;
            const stair = () => trace(w, sx, 1, port.z, 0, -1, 0, 8);
            const top = stair();
            blast(g, { ...event, kind: 'grenade', x: sx, z: port.z, y: 1 - top + 0.07 });
            assert.ok(Math.abs(stair() - top - 0.125) < 1e-6, 'stair tread did not chip');
        }
        const other = masonry(true);
        const replay = sootField(view, other, history);
        assert.equal(replay.texture.image.data, soot.texture.image.data);
        replay([], true);
        assert.ok(!history.soot.some(Boolean));
        scene.traverse(m => { m.geometry?.dispose(); m.material?.dispose(); });
        material.dispose();
        other.dispose();
        light.dispose();
    }
}

function textureTransfers() {
    // Exercise both the two-dimensional RGBA atlas and the X/Z/Y volumes.
    for (const [depth, channels] of [[1, 4], [4, 1], [4, 4]]) {
        const width = 8, height = 6;
        const data = Uint8Array.from({ length: width * height * depth * channels }, (_, i) => i % 251);
        const source = { version: 1, image: { width, height, data }, set needsUpdate(value) { if (value) this.version++; } };
        if (depth > 1) source.image.depth = depth;
        const writes = [];
        const queue = { writeTexture({ origin }, bytes, layout, size) {
            writes.push({ origin, bytes: bytes.slice(), ...layout, size });
        } };
        const target = {};
        const sync = textureUpload(queue, target, source, channels);
        sync();
        sync();
        assert.equal(writes.length, 1);
        assert.deepEqual(writes[0].bytes, data);
        const z = depth > 1 ? 1 : 0;
        markRegion(source, 2, 1, z, 3, 3, z + 1);
        markRegion(source, 4, 2, depth - 1, 5, 4, depth);
        sync();
        sync();
        assert.equal(writes.length, 2);
        const expected = [];
        for (let k = z; k < depth; k++) for (let j = 1; j < 4; j++) {
            const offset = (2 + width * (j + k * height)) * channels;
            expected.push(...data.slice(offset, offset + 3 * channels));
        }
        assert.deepEqual(writes[1], { origin: [2, 1, z], bytes: Uint8Array.from(expected),
            bytesPerRow: 3 * channels, rowsPerImage: 3, size: [3, 3, depth - z] });
        markRegion(source, 1, 1, 0, 3, 3, 1);
        source.needsUpdate = true;
        sync();
        assert.deepEqual(writes[2].bytes, data, 'a full reset lost texels outside the pending patch');
        markRegion(source, 1, 1, 0, 3, 3, 1);
        textureUpload(queue, {}, source, channels)();
        assert.deepEqual(writes[3].bytes, data, 'new device missed unchanged texels');
    }
}

function smokeStains() {
    const w = createMatch({ index: 0 }).world;
    const c = w.fragile.find((b) => b.kind === 'crate');
    const history = {},
        material = masonry();
    const draw = sootField(w, material, history);
    const shader = { uniforms: {}, vertexShader: '', fragmentShader: '#include <opaque_fragment>' };
    material.onBeforeCompile(shader);
    const field = shader.uniforms.vtSoot.value;
    const paper = new MeshStandardMaterial();
    draw.coat(paper);
    const print = {
        uniforms: {},
        vertexShader: '#include <begin_vertex>',
        fragmentShader: '#include <opaque_fragment>',
    };
    paper.onBeforeCompile(print);
    assert.equal(print.uniforms.vtSoot.value, field, 'separate texture would drift after cuts');
    assert.match(print.vertexShader, /vtPoint=.*modelMatrix/);
    assert.match(print.fragmentShader, /texture\(vtSoot/);
    assert.doesNotMatch(print.fragmentShader, /vtGround/);
    assert.ok(shader.uniforms.vtGround.value.isDataTexture);
    const { data } = field.image;
    const sample = (x, y, z) => sampleSoot(field, x, y, z);
    const e = { type: 'blast', x: c.x0 - 0.48, y: 0.68, z: c.z, radius: 5.5 };
    draw([e], false);
    assert.ok(sample(c.x0 - 0.25, 0.65, c.z) > 160, 'no surface deposit');
    assert.equal(sample(c.x1 + 0.1, 0.65, c.z), 0, 'soot through solid cover');
    assert.ok(sample(c.x0 - 0.25, 4, c.z) > 0, 'missing rising streak');
    const version = field.version;
    draw([], false);
    assert.equal(version, field.version, 'static soot re-uploaded');
    const upgraded = masonry(true);
    const replay = sootField(w, upgraded, history);
    assert.equal(history.soot, data);
    assert.ok(data.some(Boolean));
    replay([], true);
    assert.ok(!data.some(Boolean), 'soot survived reset');
    const blasts = [e, { ...e, x: e.x - 0.3, radius: 4.2, code: 'fuel' }];
    draw(blasts, false);
    const expected = data.slice();
    draw(blasts, true, 0);
    assert.equal(history.sootJobs.length, 2, 'one row must not finish the whole salvo');
    for (let i = 0; i < 2500 && history.sootJobs.length; i++) replay([], false, 0);
    assert.equal(history.sootJobs.length, 0);
    assert.deepEqual(data, expected, 'deferred stains changed after renderer recreation');
    replay(blasts, true, 0);
    replay([], true);
    replay([], false);
    assert.ok(!data.some(Boolean) && !history.sootJobs.length, 'old plumes leaked into a new round');
    let freed = false;
    field.addEventListener('dispose', () => {
        freed = true;
    });
    paper.dispose();
    assert.equal(freed, false, 'paper freed the shared soot field');
    material.dispose();
    upgraded.dispose();
    assert.ok(freed);
}

function effects() {
    // Exercise the real world batches and instance pools without a WebGL context.
    const g = createMatch({ index: 1 }),
        scene = new Scene(),
        material = new MeshBasicMaterial();
    const history = {};
    const render = highGround(g.world, scene, material, material, [], null, history);
    const pools = () => scene.children.filter((m) => m.isInstancedMesh);
    const count = () => pools().reduce((n, m) => n + m.count, 0);
    const s = snapshot(g);
    const b = g.world.fragile[0];
    const hit = { type: 'shot', surface: b.kind, axis: 0, facing: -1, tx: b.x0, ty: 1, tz: b.z, cover: b.id };
    render(s, 1, [], false);
    const baseline = count();
    const marker = { kind: 'mine', team: 1, x: -32, z: 10, y: 0.11, local: true };
    render({ ...s, devices: [marker] }, 1, [], false);
    const local = count();
    assert.equal(local, baseline + 4, 'private outline leaked a flag');
    marker.local = false;
    render({ ...s, devices: [marker] }, 1, [], false);
    assert.ok(count() > local + 8, 'missing public pennant');
    render(s, 2, [hit], false);
    assert.ok(count() > baseline, 'missing mark');
    render(s, 3, Array(610).fill(hit), false);
    const capped = count();
    render(s, 4, [hit], false);
    assert.equal(count(), capped, 'unbounded impact instances');
    render({ ...s, broken: [b.id] }, 5, [], false);
    assert.equal(count(), baseline, 'floating marks after breach');
    const blast = { type: 'blast', time: 6, x: b.x, y: 0, z: b.z, radius: 5.6 };
    render(s, 6.21, [blast], false);
    const volume = scene.getObjectByName('Blast volume');
    const dust = scene.getObjectByName('Dust jets');
    assert.ok(volume?.visible && volume.geometry.type === 'BoxGeometry');
    assert.ok(volume.material.transparent && volume.material.depthTest && !volume.material.depthWrite);
    assert.equal(volume.count, volume.material.defines.INTERVALS);
    assert.ok(volume.count * volume.material.defines.SAMPLES >= 15);
    assert.ok(volume.material.uniforms.field.value.isData3DTexture);
    assert.ok(dust.visible && dust.count > 6);
    const firstHeight = volume.position.y;
    const glow = scene.children.find((m) => m.isPointLight && m.intensity > 0);
    assert.ok(glow);
    const peak = glow.intensity;
    render(s, 6.21, [], false, true);
    assert.ok(glow.intensity < peak, 'reduced effects still at full intensity');
    assert.ok(!dust.visible && !dust.count);
    assert.equal(volume.material.uniforms.clock.value, 0);
    render(s, 7.6, [], false);
    assert.ok(count() > baseline && volume.position.y > firstHeight, 'missing rising smoke');
    const upgraded = new Scene();
    const field = { matter() {} };
    const redraw = highGround(g.world, upgraded, material, material, [], field, history);
    redraw(s, 7.61, [], false);
    const replay = upgraded.getObjectByName('Blast volume');
    assert.ok(replay?.visible && replay.count > volume.count, 'lost active smoke on quality change');
    assert.ok(Math.abs(replay.position.y - volume.position.y) < 0.1);
    assert.equal(replay.material.uniforms.age.value, 7.61 - blast.time);
    upgraded.traverse((m) => {
        m.geometry?.dispose();
        if (m.isInstancedMesh) {
            m.material.dispose();
            m.dispose();
        }
    });
    render(s, 10, [], false);
    assert.equal(count(), baseline);
    assert.equal(glow.intensity, 0);
    const active = () => scene.children.filter(m => m.userData.blast && m.intensity > 0);
    for (const [i, code] of ['mine', 'grenade', 'launcher', 'satchel', 'mortar', 'bomb', 'fuel'].entries()) {
        const time = 11 + i * 4;
        render(s, time, [{ ...blast, time, code }], false);
        const [lamp] = active();
        assert.ok(lamp?.distance > 20 && lamp.intensity > 400, 'no flash for ' + code);
        const firstGreen = lamp.color.g;
        render(s, time + 0.4, [], false);
        assert.ok(lamp.color.g < firstGreen && lamp.intensity > 0 && lamp.intensity < 160);
        assert.equal(scene.userData.blastBounce, 0);
    }
    const bombs = [-16, 16].map(x => ({ ...blast, time: 40, code: 'support', x, radius: 10 }));
    render(s, 40.06, bombs, false);
    assert.deepEqual(active().map(m => m.position.x).sort((a,b) => a - b), [-16, 16]);
    assert.ok(active().every(m => m.distance > 100 && m.intensity > 1500));
    assert.ok(scene.userData.blastBounce > 1 && scene.userData.blastBounce < 3);
    assert.ok(volume.material.uniforms.flash.value > 2.2);
    render(s, 40.36, [], false);
    assert.ok(active().every(m => m.intensity > 650), 'missing reflection after the first flash');
    const jets = dust.instanceMatrix.array, stride = dust.material.defines.INTERVALS * 16;
    assert.ok(jets[13] > 1.8 && jets[stride + 13] < 0.4, 'airstrike needs rising jets and low dust');
    assert.ok(volume.material.uniforms.flash.value > 1.3);
    render(s, 40.36, [], false, true);
    assert.equal(scene.userData.blastBounce, 0);
    assert.ok(active().every(m => m.intensity <= 42));
    render(s, 41.5, [], false);
    assert.equal(active().length, 0);
    assert.equal(scene.userData.blastBounce, 0);
    render(s, 42, Array(16).fill({ ...bombs[0], time: 42 }), false);
    assert.equal(active().length, 2, 'unbounded light count on low');
    render(s, 42.1, [], true);
    assert.equal(active().length, 0);
    assert.equal(scene.userData.blastBounce, 0);
    scene.traverse((m) => m.geometry?.dispose());
    material.dispose();
    for (const pool of pools()) {
        pool.dispose();
        pool.material.dispose();
    }
}

function groundDrift() {
    const vp = new Matrix4().makeScale(0.01, 0.01, 0.01), gather = drawLists({});
    const field = turbulenceTexture(), overlay = new Scene();
    for (const index of [1, 3, 5, 6]) {
        const w = createMatch({ index }).world, scene = new Scene(), camera = new PerspectiveCamera();
        w.exposure = exposure(w);
        camera.position.set(0, 1.6, 12);
        const update = windDrift(w, scene, field, index % 2 === 0);
        const bank = scene.getObjectByName('Wind drift');
        assert.ok(!bank.visible && bank.material.transparent && !bank.material.depthWrite);
        assert.equal(bank.material.uniforms.field.value, field);
        let visible = 0, peak = 0;
        for (let t = 0; t < 45; t += 0.125) {
            update(t, camera, false);
            if (!bank.visible) continue;
            const lists = gather(scene, overlay, { openings: [] }, null, vp, vp, camera.position, t);
            assert.equal(lists.solid.length + lists.transparent.length + lists.sprites, 0);
            assert.equal(lists.volumes.length, bank.count / bank.material.defines.INTERVALS);
            for (const v of lists.volumes) {
                assert.ok(v[3] === 5 && v[5] < 0.5 && v[4] > v[5] * 2 && v[7] <= 0.30);
                assert.ok(index === 1 ? v[8] > v[10] : v[8] < v[10]);
                peak = Math.max(peak, v[7]);
            }
            visible++;
        }
        assert.ok(visible > 5 && visible < 150 && peak > 0.08, 'missing or persistent gust on ' + index);
        for (const condition of ['underground', 'covered', 'reduced']) {
            camera.position.y = condition === 'underground' ? -2 : 1.6;
            w.exposure.ceiling = () => condition === 'covered' ? 8 : 0;
            for (let t = 0; t < 20; t += 0.25) {
                update(t, camera, condition === 'reduced');
                assert.ok(!bank.visible && !bank.count);
            }
        }
        w.exposure.texture.dispose();
        bank.geometry.dispose();
        bank.material.dispose();
        bank.dispose();
    }
    field.dispose();
}

function smokeScreens() {
    groundDrift();
    const g = createMatch({ index: 0 });
    const snapshotWithClouds = snapshot(g);
    const cloud = { x: -40, y: 1.2, z: 2, born: 4, until: 14, radius: 3.8 };
    snapshotWithClouds.smoke = [cloud, { ...cloud, x: -31, density: 0.17 }];
    for (const ultra of [false, true]) {
        const mat = new MeshBasicMaterial(),
            scene = new Scene();
        const render = highGround(g.world, scene, mat, mat, [], ultra ? { matter() {} } : null);
        const meshes = () => scene.children.filter((m) => m.visible && m.name === 'smoke-screen');
        const cubes = () => scene.children.reduce((sum, m) => sum + (m.isInstancedMesh ? m.count : 0), 0);
        render(snapshot(g), 6, [], false);
        const baseline = cubes();
        render(snapshotWithClouds, 7, [], false);
        const [first, second] = meshes();
        assert.equal(cubes(), baseline, 'smoke added voxel geometry');
        assert.equal(meshes().length, 2);
        assert.equal(first.material, second.material);
        second.onBeforeRender();
        assert.equal(second.material.uniforms.strength.value, 0.17);
        first.onBeforeRender();
        assert.equal(first.material.uniforms.strength.value, 1);
        assert.ok(first.geometry.isInstancedBufferGeometry && first.geometry.instanceCount >= 10);
        assert.ok(first.material.transparent && first.material.depthTest && !first.material.depthWrite);
        assert.ok(first.material.uniforms.field.value.isData3DTexture);
        assert.equal(first.scale.x, cloud.radius);
        assert.equal(first.position.y, cloud.y);
        assert.equal(first.material.uniforms.clock.value, 7);
        render(snapshotWithClouds, 9, [], false, true);
        assert.equal(first.material.uniforms.clock.value, 0);
        render(snapshotWithClouds, 10, [], true);
        assert.equal(meshes().length, 0);
        render(snapshotWithClouds, 13.99, [], false);
        assert.equal(meshes()[0], first, 'did not reuse the smoke pool');
        render(snapshotWithClouds, 14, [], false);
        assert.equal(meshes().length, 0, 'expired cloud still displayed');
        let freed = false;
        first.material.uniforms.field.value.addEventListener('dispose', () => {
            freed = true;
        });
        first.material.dispose();
        assert.ok(freed, 'leaked smoke volume');
        scene.traverse((m) => {
            m.geometry?.dispose();
            if (m.isInstancedMesh) {
                m.material.dispose();
                m.dispose();
            }
        });
        mat.dispose();
    }
}

// Sample the rendered joints, not just the input path. A foot in stance
// has to stay at a world point even when the figure travels or twists.
function locomotion() {
    const kit = armory(JSON.parse(readFileSync('ui/3d/voxel-territory/kit.json')));
    const actor = snapshot(createMatch({ index: 1 })).actors[1];
    const pose = { ...actor, x: 0, y: 0, z: 0, pitch: 0, yaw: 0, speed: 0, pace: 0 };
    const position = (node) => node.getWorldPosition(new Vector3());
    const plane = () => 0;
    for (const [vx, vz, height] of [
        [1.45, 0, 1.75],
        [6.2, 0, 1.75],
        [-3.4, 0, 1.75],
        [0, 2.4, 1.75],
        [1.5, 0, 1.15],
    ]) {
        const { root, update } = kit.soldier(0, 1, 1);
        const feet = root.children.slice(1).map((l) => l.children[0].children[0]);
        const hands = kit.soldier(0, 1, 1, true);
        const last = [],
            fixed = [0, 0],
            beats = [];
        const speed = Math.hypot(vx, vz);
        for (let i = 0; i < 152; i++) {
            const t = i / 60;
            const a = { ...pose, x: vx * t, z: vz * t, height, speed, pace: t * speed };
            const gait = update(a, t, false, plane);
            assert.equal(hands.update(a, t, false, plane).contactSide, gait.contactSide);
            root.updateMatrixWorld(true);
            const points = feet.map(position);
            if (i > 22) {
                if (gait.contactSide) {
                    const foot = points[2 - gait.contactSide];
                    assert.ok(Math.abs(foot.y - 0.02) < 0.004, 'sound outside contact');
                    beats.push(gait.contactSide);
                }
                points.forEach((v, j) => {
                    if (v.distanceTo(last[j]) < 1e-5 && Math.abs(v.y - 0.02) < 0.004) fixed[j]++;
                    assert.ok(v.distanceTo(last[j]) < 0.24, 'foot discontinuity');
                });
                assert.ok(points[0].distanceTo(points[1]) > 0.17, 'boots overlapped');
                if (i % 5 === 0) assert.ok(new Box3().setFromObject(root, true).min.y > -0.018, 'floor penetration');
            }
            last.splice(0, 2, ...points);
        }
        assert.ok(
            fixed.every((n) => n > 10),
            'sliding support foot',
        );
        assert.ok(beats.length >= 3 && beats.every((v, i) => !i || v !== beats[i - 1]), 'steps failed to alternate');
    }
    const { root, update } = kit.soldier(1, 2, 0);
    const [body, left, right] = root.children,
        head = body.children[2];
    const feet = [left, right].map((n) => n.children[0].children[0]);
    const sample = (t, values = {}, floor = plane, reduced = false) => {
        const gait = update({ ...pose, ...values }, t, false, floor, undefined, reduced);
        root.updateMatrixWorld(true);
        return gait;
    };
    sample(0);
    const initial = feet.map(position);
    const rest = position(head);
    for (let i = 1; i <= 90; i++) sample(i / 60);
    assert.ok(rest.distanceTo(position(head)) > 0.005, 'idle pose frozen');
    feet.forEach((n, j) => assert.ok(position(n).distanceTo(initial[j]) < 1e-6, 'idle drift'));
    let pivoted = false;
    for (let i = 1; i <= 60; i++) {
        const yaw = Math.min(1.48, i / 11);
        const gait = sample(1.5 + i / 60, { yaw });
        if (i === 7) assert.ok(yaw - gait.pelvis > 0.14, 'instant full-body turn');
        const raised = feet.filter((f) => position(f).y > 0.04);
        assert.ok(raised.length < 2, 'both feet lifted at rest');
        pivoted ||= !!raised.length;
    }
    assert.ok(pivoted);
    for (const sign of [-1, 1]) {
        const model = kit.soldier(0, 0, 0);
        const neck = model.body.children[2];
        const yaw = sign * (Math.PI - 0.1);
        const listenYaw = -sign * (Math.PI - 0.52);
        const hold = t => model.update({ ...pose, yaw, listenYaw }, t, false, plane);
        model.update({ ...pose, yaw }, 0, false, plane);
        for (let i = 1; i <= 7; i++) hold(i / 60);
        const angle = neck.rotation.y;
        assert.ok(angle * sign < -0.4 && Math.abs(angle) < 0.88, 'turn neck toward footstep across yaw seam');
        assert.equal(hold(7 / 60).dt, 0);
        assert.equal(neck.rotation.y, angle);
        for (let i = 8; i <= 32; i++) model.update({ ...pose, yaw }, i / 60, false, plane);
        assert.ok(Math.abs(neck.rotation.y) < 0.25, 'release sound bearing');
        model.update({ ...pose, yaw, listenYaw }, 0.55, false, plane, undefined, true);
        assert.ok(Math.abs(neck.rotation.y) < 0.001, 'reduced motion');
    }
    sample(3, {}, plane, true);
    const still = position(head);
    for (let i = 1; i <= 60; i++) sample(3 + i / 60, {}, plane, true);
    assert.ok(position(head).distanceTo(still) < 1e-6, 'idle motion under reduced motion');
    const before = position(body).y;
    let compressed = false;
    for (let i = 1; i <= 72; i++) {
        const t = i / 60,
            y = Math.max(0, 5.8 * t - 9.5 * t * t);
        const gait = sample(4 + t, { y });
        if (i === 17)
            assert.ok(
                feet.every((f) => position(f).y > y + 0.12),
                'jump without leg tuck',
            );
        if (y > 0.1) assert.equal(gait.contactSide, 0);
        if (t > 0.61 && position(body).y < before - 0.07) compressed = true;
    }
    assert.ok(compressed && Math.abs(position(body).y - before) < 0.025, 'landing compression and release');
    const ramp = (x) => Math.min(3.2, (x * 3.2) / 6);
    for (let i = 0; i <= 105; i++) {
        const x = (i * 4.11) / 60;
        sample(6 + i / 60, { x, y: ramp(x) }, ramp);
        assert.ok(position(body).y - ramp(x) > 0.42, 'hips lagged behind ramp');
    }
    // A turn, a hard stop, and an immediate reversal can all change the
    // support interval. Never re-use a swing origin from an older stride.
    let x = 0,
        previous;
    for (let i = 0; i < 216; i++) {
        const t = i / 60;
        x += Math.sin(t * 7.4) * 0.094;
        sample(9 + t, { x, yaw: Math.sin(t * 5) * 0.87 });
        const points = [...feet, left.children[0], right.children[0]].map(position);
        if (previous) points.forEach((v, j) => assert.ok(v.distanceTo(previous[j]) < 0.31, 'reversal snap'));
        previous = points;
    }
    const respawn = sample(13, { x: 24, life: pose.life + 1 });
    assert.ok(respawn.reset && respawn.contactSide === 0 && feet.every((f) => Math.abs(position(f).x - 24) < 0.23));
    // A held pose just after revival must not end the transition on the
    // next worker message. The sample time can be fractionally older.
    const down = { hp: 0, hit: 12, fall: { speed: 0, from: 0 }, down: 42, life: 8 };
    sample(14, down);
    sample(14.1, down);
    const prone = position(body).y;
    sample(14.116, { life: 8, poseTime: 14.11 });
    sample(14.132, { life: 8, poseTime: 14.11 - 1e-12 });
    assert.ok(Math.abs(position(body).y - prone) < 0.04, 'instant recovery from a held frame');
    for (let i = 1; i <= 30; i++) sample(14.132 + i / 60, { life: 8 });
    assert.ok(position(body).y > prone && position(body).y < 0.62, 'skipped gathering the feet');
    for (let i = 31; i <= 110; i++) sample(14.132 + i / 60, { life: 8 });
    assert.ok(position(body).y > 0.8);
    sample(16, { height: 0.68 });
    const start = position(feet[0]);
    for (let i = 1; i <= 16; i++) sample(16 + i / 60, { height: 0.68, x: i / 48 });
    assert.ok(position(head).y < 0.44 && position(feet[0]).distanceTo(start) > 0.1);
    assert.ok(new Box3().setFromObject(root, true).max.y < 0.73, 'crawl stood upright');
    // Leave a raised tread at speed. The front foot crosses the lip first.
    const tread = (x) => (x < 0 ? 0.38 : 0);
    previous = null;
    for (let i = 0; i < 55; i++) {
        const t = (i - 26) / 60;
        const y = Math.max(0, 0.38 - 9.5 * Math.max(0, t) ** 2);
        sample(17 + i / 60, { x: t * 5.8, y }, tread);
        const points = feet.map(position);
        if (previous) points.forEach((v, j) => assert.ok(v.distanceTo(previous[j]) < 0.3, 'step off a ledge'));
        previous = points;
    }
    // A turn through half a circle while getting up used to flip a knee
    // because a live stride could cross the antipode of the fallen pose.
    const recovering = { id: 13, life: 9, deaths: 1 };
    sample(19, { ...down, ...recovering, fall: { from: -3.11, speed: 3.74 }, yaw: Math.PI / 2 });
    previous = feet.map(position);
    for (let i = 0; i < 30; i++) {
        const t = Math.max(0, i - 2.5) / 60;
        sample(19 + (i + 1) / 60, { ...recovering, poseTime: 19.01 + t, z: -5.6 * t, yaw: Math.PI / 2 + 5.2 * t });
        const points = feet.map(position);
        points.forEach((v, j) => {
            assert.ok(v.distanceTo(previous[j]) < 0.3, 'turn during recovery');
            assert.ok(v.y > -0.02, 'boot below ground during recovery');
        });
        previous = points;
    }
    kit.dispose();
}

function climbing() {
    const game = createMatch({ index: 1, role: 2 });
    const p = snapshot(game).actors[0];
    const kit = armory(JSON.parse(readFileSync('ui/3d/voxel-territory/kit.json')));
    for (const first of [false, true]) {
        const { root, update } = kit.soldier(0, p.role, 0, first);
        const body = root.children[0];
        const prop = first ? body.children[0] : body.children.at(-1);
        const hand = first ? body.children[2] : body.children[3].children[0].children[0];
        const leg = first ? null : root.children[1].children[0];
        const sample = (y, time) => {
            update({ ...p, y, climbing: true, ladderYaw: 0 }, time, false);
            root.updateMatrixWorld(true);
            assert.ok(!prop.visible);
            return { hand: hand.getWorldPosition(new Vector3()).sub(root.position), knee: leg?.rotation.x };
        };
        const before = sample(1.04, 3),
            after = sample(1.32, 3.2);
        assert.ok(before.hand.distanceTo(after.hand) > 0.08, 'hands did not change rungs');
        if (!first) assert.ok(Math.abs(before.knee - after.knee) > 0.2, 'knee did not flex on the next rung');
        assert.ok(before.hand.distanceTo(sample(1.04, 8).hand) < 1e-6, 'idle climb or reverse changed pose');
        if (first) {
            const eye = new PerspectiveCamera();
            const grip = (yaw, pitch) => {
                eye.rotation.set(pitch, -yaw - Math.PI / 2, 0, 'YXZ');
                update({ ...p, yaw, pitch, y: 1.04, climbing: true, ladderYaw: Math.PI }, 8.5, false);
                return hand.getWorldPosition(new Vector3()).applyQuaternion(eye.quaternion);
            };
            const fixed = grip(Math.PI, 0);
            assert.ok(fixed.distanceTo(grip(-2.76, 0.32)) < 1e-6, 'looking around moved the grip off the rung');
        }
        update(p, 9, false);
        assert.ok(prop.visible, 'item missing after dismount');
    }
    kit.dispose();
}

function checkMechanical() {
    const cues = mechanicalCues(), heard = [];
    const ear = { id: 0, life: 1, role: 2, hp: 100, x: 0, y: 0, z: 0, yaw: 0, reload: 0 };
    const near = { x: 0, y: 0, z: -2, kind: 'bomb', until: 10 };
    const far = { ...near, z: 6 };
    const tick = (time, devices = []) => cues.update({ time, devices, actors: [ear] }, ear, (...args) => heard.push(args));
    tick(0, [far, near]);
    tick(0.1, [near]);
    tick(0.51, [near]);
    tick(1.02, [{ ...near, kind: 'mine' }]);
    tick(1.52);
    assert.deepEqual(heard.map(a => a[0]), ['mechanical/tick', 'mechanical/tock']);
    assert.ok(heard.every(a => a[1] > 0 && a[1] < 0.1 && a[2] < 0));
    heard.length = 0;
    for (const [i, t] of [1.5, 1.4, 0.6, 0.25, 0.01, 0, 1.5, 0, 0].entries()) {
        ear.reload = t;
        tick(2 + i * 0.2);
    }
    assert.deepEqual(heard.map(a => a[0].offset), [0, 0.36, 0.94, 0], 'late phase after cancellation');
    assert.ok(heard.every(a => a[0].path === 'foley/reload-carbine' && a[7]));
    for (const [role, key] of ['heavy', 'compact', 'carbine', 'compact', 'scope', 'pistol'].entries()) {
        heard.length = 0;
        const total = (role === 5 ? 0.96 : role === 0 ? 2 : 1.45) * 0.65;
        Object.assign(ear, { role: role % 5, slot: 5, reloadSidearm: role === 5, reloadTotal: total });
        for (const left of [1, 0.99, 0.55, 0.1, 0]) {
            ear.reload = left * total;
            tick(6 + role + (1 - left) * total);
        }
        assert.equal(heard.length, 3);
        assert.ok(heard.every(([clip, , , , , rate]) =>
            clip.path === 'foley/reload-' + key && rate > 1 && rate <= 1.4 && clip.duration > 0));
        assert.ok(heard[2][0].offset > heard[1][0].offset && heard[1][0].offset > 0);
    }
}

async function checkWoundedAudio(played) {
    const settings = { volume: 0.7 };
    let audio = createAudio(path => path, settings);
    const world = { site: { blocks: [] } };
    const actors = [0, 1, 2].map(id => ({ id, x: 0, y: 0, z: id * 3, yaw: 0, hp: 100, down: 0 }));
    const [self, bot, other] = actors;
    const frame = { actors, player: 0, index: 0, leg: 0 };
    const start = played.length;
    const voices = () => played.slice(start).filter(n => n.buffer.path?.startsWith('pain/'));
    const tick = time => audio.consume([], { ...frame, time }, world);
    const listen = async time => {
        tick(time);
        await new Promise(resolve => setImmediate(resolve));
        tick(time);
    };
    const down = (a, time) => Object.assign(a, { hp: 0, hit: time, down: time + 30, painAt: time + 6 });
    audio.start(0);
    self.height = 0.56;
    self.fall = { launch: { at: 0 } }; // Temporary knockdown while alive.
    bot.hp = 0; // Waiting to respawn.
    down(other, 0);
    other.z = 25;
    tick(0);
    await listen(7);
    assert.equal(voices().length, 0, 'healthy, dead or distant actors made a sound');

    down(bot, 8);
    tick(8);
    await listen(10);
    assert.equal(voices().length, 0, 'voice during the initial fall');
    bot.fall = { slide: { at: 14 } };
    bot.painAt = 14;
    await listen(14);
    assert.equal(voices().length, 0, 'voice during a new impact');
    bot.painAt = 16;
    await listen(16);
    const first = voices()[0];
    assert.ok(first && first.next.pan.value > 0 && first.next.next.gain.value > 0);
    assert.ok(Math.abs(first.next.next.gain.value - 0.72 * (1 - 3 / 18) / (1 + 3 * 0.13)) < 1e-5);
    frame.camera = { x: 0, z: 12, y: 0, yaw: 0 };
    tick(16.1);
    assert.ok(first.next.pan.target < 0 && first.next.next.gain.target < first.next.next.gain.value);
    other.z = 10;
    other.painAt = 16.2;
    await listen(16.2);
    assert.equal(voices().length, 1, 'overlapping voices');
    Object.assign(bot, { hp: 50, down: 0 });
    tick(16.3);
    assert.ok(first.stopped && first.next.next.gain.target === 0, 'revive did not fade out the voice');
    await listen(17);
    assert.equal(voices().length, 1, 'no quiet interval between casualties');

    delete frame.camera;
    other.down = 0;
    down(self, 18);
    tick(18);
    await listen(25);
    const second = voices()[1];
    assert.ok(second && second.buffer.path !== first.buffer.path);
    assert.equal(second.next.pan.value, 0);
    assert.ok(Math.abs(second.next.next.gain.value - 0.72 * 0.76) < 1e-5);
    frame.camera = { x: 1.5, y: 0, z: 0, yaw: 0 };
    tick(25.1);
    assert.ok(Math.abs(second.next.next.gain.target - 0.72 * 0.88 * (1 - 1.5 / 18) / (1 + 1.5 * 0.13)) < 1e-5);
    delete frame.camera;
    self.down = 0;
    tick(26);
    assert.ok(second.stopped, 'voice continued after death');
    down(self, 28);
    tick(28);
    tick(35);
    self.down = 0;
    await listen(35.1);
    assert.equal(voices().length, 2, 'late decode started after the casualty left');

    // A real source can finish between two snapshots. Exercise a full shuffle,
    // a second call for the same casualty, and a reset with the same outdoor loop.
    down(self, 40);
    tick(40);
    await listen(47);
    const third = voices().at(-1);
    third.onended();
    await listen(53);
    assert.equal(voices().length, 3);
    self.painAt = 67;
    const radio = { type: 'radio', code: 'start', id: 0, time: 67, x: 0, y: 0, z: 0 };
    const times = globalThis.VT_RADIO_SECONDS;
    try {
        globalThis.VT_RADIO_SECONDS = Object.fromEntries(radioClips('en-start').map(id => [id, 2])); // Injected by the production build.
        audio.consume([radio], { ...frame, time: 67 }, world, () => {});
    } finally {
        if (times === undefined) delete globalThis.VT_RADIO_SECONDS;
        else globalThis.VT_RADIO_SECONDS = times;
    }
    await listen(67);
    assert.equal(voices().length, 4);
    assert.ok(Math.abs(voices().at(-1).next.next.gain.value - 0.72 * 0.76 * 0.45) < 1e-5);
    assert.ok(!voices().at(-1).stopped);
    tick(70);
    assert.ok(voices().at(-1).stopped, 'revive deadline ignored');
    audio.dispose();
    audio = createAudio(path => path, settings);
    audio.start(0);
    assert.equal(painTakes, 20);
    assert.equal(new Set(painFiles).size, 24);
    for (const team of [0, 1]) for (let n = 17; n <= 20; n++)
        assert.equal(painName(n, team), (team ? 'de-' : 'en-') + n);
    for (let i = 0; i <= painTakes; i++) {
        const time = 80 + i * 31;
        down(self, time);
        tick(time);
        await listen(time + 7);
        const current = voices().at(-1);
        assert.equal(voices().length, 5 + i);
        if (i === 0) {
            audio.start(0);
            assert.ok(current.stopped);
        } else if (i === 1) {
            settings.volume = 0;
            audio.volume();
            assert.ok(current.stopped);
            settings.volume = 0.7;
            audio.volume();
        } else if (i === 2) {
            frame.leg++;
            tick(time + 8);
            assert.ok(current.stopped);
        } else if (i < painTakes) current.onended();
    }
    const names = voices().map(n => n.buffer.path);
    assert.deepEqual(new Set(names.slice(4, 4 + painTakes)),
        new Set(Array.from({ length: painTakes }, (_, i) => 'pain/' + painName(i + 1, 0) + '.ogg')));
    assert.ok(names.slice(4).every((file, i, run) => file !== run[i - 1]));
    audio.dispose();
    assert.ok(voices().at(-1).stopped);
}

// Exercise the real async buffer queue with silent nodes. The game must retain
// personal playback slots even if bot events arrive first in a worker snapshot.
async function background(context, played) {
    const s = { time: 0, index: 4, leg: 0 }, listener = { yaw: 0.9 };
    const buffer = async path => ({ path, duration: 8 });
    const layers = distantLayers(context, context.destination, buffer, () => 0.3);
    const update = (time, inside = false, indoor = inside) => {
        s.time = time;
        layers.update(s, listener, inside, indoor, 0);
    };
    const initial = played.length, clips = [];
    update(0);
    update(7);
    s.flights = [{}];
    update(30);
    await Promise.resolve();
    assert.equal(played.length, initial);
    s.flights = [];
    for (let i = 0; i < 6; i++) {
        const time = i * 70 + 31;
        update(time);
        update(time);
        await Promise.resolve();
        const take = played.at(-1), pan = take.next.pan, level = take.next.next.gain;
        clips.push(take.buffer.path);
        assert.equal(played.length, initial + i + 1);
        assert.ok(!take.loop && level.value > 0.15 && level.value < 0.45);
        listener.yaw += Math.PI;
        update(time + 0.1, false, true);
        assert.ok(level.target < level.value * 0.4 && pan.value * pan.target < 0);
        update(time + 3, true);
        assert.ok(level.target < level.value * 0.1);
        take.onended();
        update(time + 12);
        await Promise.resolve();
        assert.equal(played.at(-1), take);
    }
    assert.deepEqual(clips.sort(), ['booms', 'bursts', 'echo', 'flight', 'formation', 'rumble'].map(k => 'foley/far-' + k));
    update(500);
    layers.clear();
    await Promise.resolve();
    assert.equal(played.length, initial + 6, 'stale background decode');
    update(0);
    update(30);
    await Promise.resolve();
    s.leg++;
    update(0);
    assert.ok(played.at(-1).stopped);
    layers.clear();
}

async function audiblePleas(context, played) {
    for (const [take, phrase] of [[17, 'pain-help'], [18, 'pain-die']]) {
        const a = { id: 0, team: 0, hp: 0, painAt: 4, down: 30, x: 0, y: 0, z: 0 };
        const frame = { time: 4, actors: [a], leg: 0 };
        const voices = woundedVoices(context, context.destination, async () => ({ duration: 3 }),
            () => (take - 0.5) / painTakes);
        let text, remaining;
        const caption = e => {
            text = e.path;
            remaining = e.duration;
            return () => { text = null; };
        };
        async function hear(distance, volume = 0.7, y = 0) {
            frame.time += 0.1;
            voices.update(frame, { x: distance, z: 0, y, yaw: 0 }, true, 0, caption, volume);
            await Promise.resolve();
            return text;
        }
        assert.ok(!await hear(16));
        assert.ok(!await hear(16), 'barely audible source produced a distant caption');
        assert.equal(await hear(4), phrase);
        assert.ok(remaining < 3);
        assert.ok(!await hear(13), 'caption stayed after the viewer moved away');
        assert.ok(!await hear(1, 0.7, -3), 'caption passed through tunnel ceiling');
        assert.ok(!await hear(1, 0.01), 'inaudible master level');
        assert.equal(await hear(2), phrase);
        voices.reset();
        assert.ok(!text);
    }
}

async function voiceRaces(context, played) {
    await audiblePleas(context, played);
    const sources = played.length, clips = [];
    const lead = { id: 0, x: 0, y: 0, z: 0, yaw: 0, hp: 100 };
    const remote = { id: 1, x: 12, y: 0, z: 0, hp: 0, down: 30, painAt: 6 };
    const frame = { actors: [lead, remote], leg: 0 };
    const voices = woundedVoices(context, context.destination, async path => {
        clips.push(path);
        if (clips.length === 1) throw Error('temporary decode failure');
        return { path, duration: 8.5 };
    }, () => 0);
    async function tick(time) {
        voices.update({ ...frame, time }, lead, false, 0);
        await Promise.resolve();
    }
    await tick(6);
    await tick(6.1);
    await tick(6.2);
    assert.equal(played.length, sources + 1, 'missed alternate take after decode failure');
    assert.notEqual(clips[0], clips[1]);
    const first = played.at(-1);
    Object.assign(lead, { hp: 0, painAt: 7.2, down: 11 });
    await tick(7.2);
    assert.ok(first.stopped);
    await tick(7.3);
    await tick(7.4);
    assert.equal(played.length, sources + 2, 'own cue with a long sample was lost');
    first.onended();
    const local = played.at(-1);
    await tick(7.5);
    assert.equal(played.at(-1), local, 'delayed onended stole the slot');
    await tick(11);
    assert.ok(local.stopped);
    remote.painAt = 12;
    await tick(12);
    await tick(12.1);
    assert.equal(played.length, sources + 2, 'distant voice crowded out a nearby slot');
    remote.painAt = 16;
    await tick(16);
    await tick(19);
    assert.equal(played.length, sources + 2, 'stale decode');
    voices.reset();
}

async function actionSounds(played) {
    const audio = createAudio(path => path, { volume: 0.75 });
    const world = { site: { blocks: [] } };
    const p = { id: 0, x: 0, y: 0, z: 0, yaw: 0, hp: 100, life: 0, slot: 3, team: 0, energy: 1, height: 1.75 };
    const other = { ...p, team: 1, id: 1, z: -2 };
    const s = { actors: [p, other], player: 0, index: 1, time: 1, leg: 0, stage: 0 };
    const startOfTest = played.length;
    const hear = async (...events) => {
        const start = played.length;
        s.time += 0.3;
        // This fake context has no running Web Audio clock. Release completed
        // one-shots, but leave the currently speaking actor and beds playing.
        for (const n of played.slice(startOfTest)) {
            if (!n.loop && !String(n.buffer).startsWith('tunnel/')) n.onended?.();
        }
        audio.consume(events, s, world);
        await new Promise(resolve => setImmediate(resolve));
        return played.slice(start).map(n => n.buffer.path ?? n.buffer);
    };
    try {
        audio.start(1);
        await hear();
        p.slot = 2;
        p.energy = 0.21;
        assert.deepEqual((await hear()).sort(), ['foley/draw.ogg', 'foley/winded.ogg']);
        assert.deepEqual(await hear(), []);
        p.climbing = true;
        assert.deepEqual(await hear(), ['foley/rung.ogg']);
        assert.deepEqual(await hear(), []);
        p.y = 0.47;
        assert.deepEqual(await hear(), ['foley/rung.ogg']);
        p.climbing = false;
        assert.deepEqual(await hear(), ['foley/kit.ogg']);
        const shot = { ...p, type: 'shot', tx: 1, ty: 1, tz: 2, surface: 'wall' };
        p.human = true;
        const incoming = { ...shot, id: 1, victim: 0, surface: null, slot: 0 };
        const flyby = 'foley/bullet-pass.ogg';
        const isBody = clip => clip.startsWith('foley/body-hit-');
        let last;
        for (let cycle = 0; cycle < 2; cycle++) {
            const hits = [];
            for (let i = 0; i < 5; i++) {
                const clips = await hear({ ...incoming, pass: 0.1 }, incoming);
                assert.ok(!clips.includes(flyby), 'direct hit doubled the baked-in air lead');
                const body = clips.filter(isBody);
                assert.equal(body.length, 1, 'coincident hits should share a cue');
                assert.notEqual(body[0], last, 'repeated body hit across shuffles');
                hits.push(last = body[0]);
            }
            assert.deepEqual(hits.sort(), [1, 2, 3, 4, 5].map(i => 'foley/body-hit-' + i + '.ogg'));
        }
        const helmet = await hear({ ...incoming, helmetHit: true });
        assert.ok(helmet.includes('foley/helmet.ogg') && !helmet.some(isBody));
        assert.ok(!(await hear({ ...incoming, victim: other.id })).some(isBody));
        const near = { ...incoming, victim: undefined, pass: 0.4 };
        assert.equal((await hear(near, near)).filter(c => c === flyby).length, 1);
        const head = { ...near, headPass: true };
        const zip = 'foley/near-head.ogg';
        const rotation = async (event, path, count = 5) => {
            let previous;
            for (let cycle = 0; cycle < 2; cycle++) {
                const offsets = [];
                for (let i = 0; i < count; i++) {
                    const start = played.length;
                    const clips = await hear(event, event);
                    assert.equal(clips.filter(c => c === path).length, 1, 'overlapping ' + path);
                    assert.ok(!clips.includes(flyby) && !clips.includes('foley/crack.ogg'));
                    const n = played[start + clips.indexOf(path)];
                    assert.notEqual(n.offset, previous, 'repeated excerpt ' + path);
                    assert.equal(n.duration, 0.48);
                    offsets.push(previous = n.offset);
                }
                assert.deepEqual(offsets.sort(), Array.from({ length: count }, (_, i) => i * 0.5));
            }
        };
        await rotation(head, zip);
        for (const skip of [{ id: p.id }, { victim: p.id }])
            assert.ok(!(await hear({ ...head, ...skip })).includes(zip));
        assert.ok(!(await hear({ ...near, id: 0 })).includes(flyby));
        p.human = false;
        assert.ok(!(await hear(near)).includes(flyby), 'spectator heard private near miss');
        assert.ok(!(await hear(head)).includes(zip));
        const voices = async (target, extra = {}) => {
            const event = { ...incoming, victim: target.id, id: 1 - target.id, x: -72, time: s.time + 0.3,
                hit: true, code: 'body', ...extra };
            const clips = await hear(event, event);
            return clips.filter(path => typeof path === 'string' && path.startsWith('pain/hit-'));
        };
        let previous;
        for (const human of [true, false]) {
            p.human = human;
            const rotation = new Set();
            for (let i = 0; i < 8; i++) {
                s.time += 0.12;
                const clips = await voices(p);
                assert.equal(clips.length, 1, 'one reflex from the player or followed bot');
                assert.notEqual(clips[0], previous);
                rotation.add(previous = clips[0]);
            }
            assert.equal(rotation.size, 8);
        }
        assert.deepEqual(await voices(p), [], 'overlapping burst');
        assert.deepEqual(await voices(p, { hit: false }), [], 'protected teammate');
        assert.deepEqual(await voices(p, { code: 'down' }), [], 'already down');
        assert.deepEqual(await voices(p, { time: s.time - 1 }), [], 'stale event');
        other.y = p.y;
        assert.deepEqual(await voices(other), [], 'audible at two metres');
        other.z = -1.5;
        s.time += 0.12;
        assert.equal((await voices(other)).length, 1, 'nearby hit from a distant shooter');
        const close = played.findLast(n => n.buffer.path?.startsWith('pain/hit-'));
        assert.ok(close.next.gain.value > 0.2 && close.next.gain.value < 0.3);
        other.z = -2;
        other.y = 0;
        s.camera = { x: 0, y: 1.5, z: 0, yaw: 0 };
        assert.deepEqual(await voices(other), [], 'free flight inherited the previous subject');
        delete s.camera;
        for (const [material, contact] of Object.entries({
            stone: { surface: 'wall' }, wood: { surface: 'crate' }, metal: { metal: true },
            glass: { cut: 'cracked' }, dirt: { surface: 'hill' }, snow: { surface: 'floor' }, water: { surface: 'floor', tz: 4 },
        })) {
            world.index = material === 'snow' ? 6 : 0;
            world.site.water = 4;
            const path = 'foley/strike-' + material + '.ogg';
            const hard = ['wood', 'metal', 'stone'].includes(material);
            await rotation({ ...shot, ...contact, ty: 0 }, path, hard ? 6 : 5);
            if (hard) {
                const levels = [];
                for (const tx of [0.5, 2.5, 3, 6, 9, 10]) {
                    const start = played.length;
                    const hits = await hear({ ...shot, ...contact, x: -55, tx, ty: p.y, tz: 0 });
                    levels.push(hits.includes(path) ? played[start + hits.indexOf(path)].next.next.gain.ramps[0][0] : 0);
                }
                assert.equal(levels[0], levels[1], material + ' should stay at full gain nearby');
                assert.ok(levels.slice(2).every((v, i) => v < levels[i + 1]), material + ' distance fade');
                assert.equal(levels.at(-1), 0);
            }
        }
        assert.ok((await hear({ ...shot, surface: 'landing' })).includes('foley/strike-wood.ogg'));
        const cracked = { ...shot, cut: 'cracked' }, shattered = { ...shot, cut: 'shattered' };
        const chip = await hear(cracked, cracked);
        assert.equal(chip.filter(x => x === 'foley/glass-chip.ogg').length, 1);
        assert.ok(!chip.includes('foley/glass.ogg'));
        const broken = await hear(shattered, shattered);
        assert.ok(broken.includes('foley/strike-glass.ogg') && !broken.includes('foley/glass-chip.ogg'));
        assert.equal(broken.filter(x => x === 'foley/glass.ogg').length, 1);
        assert.ok(!(await hear({ ...shattered, tx: 22 })).includes('foley/glass.ogg'));
        delete world.site.water;
        delete world.index;
        const impact = await hear(shot, shot);
        for (const id of ['brass', 'strike-stone']) assert.equal(impact.filter(path => path === 'foley/' + id + '.ogg').length, 1);
        const stone = 'foley/strike-stone.ogg';
        assert.ok((await hear({ ...shot, x: -72, id: 1 })).includes(stone), 'distant shooter, nearby contact');
        assert.ok(!(await hear({ ...shot, tx: 10, ty: p.y, tz: 0 })).includes(stone));
        assert.ok(!(await hear({ ...shot, ty: p.y + 10 })).includes(stone));
        assert.ok(!(await hear({ ...shot, victim: other.id })).includes(stone));
        p.work = { kind: 'syringe', left: 3.5 };
        assert.ok((await hear()).includes('foley/first-aid.ogg'));
        assert.deepEqual(await hear(), []);
        p.work = null;
        assert.ok((await hear({ ...p, type: 'action', code: 'revive' })).includes('foley/syringe.ogg'));
        assert.ok((await hear({ ...p, type: 'skill', code: 'tool' })).includes('foley/pliers.ogg'));
        assert.deepEqual(await hear({ ...other, type: 'skill', code: 'mine' }), []);
        assert.ok((await hear({ ...p, type: 'skill', code: 'bomb' })).includes('foley/latch.ogg'));
        assert.ok((await hear({ ...p, type: 'skill', code: 'smoke' })).includes('foley/pin.ogg'));
        const cloud = { x: 0, y: 1.2, z: 2, born: s.time - 1, until: s.time + 9 };
        s.smoke = [cloud];
        assert.deepEqual(await hear({ ...p, type: 'action', code: 'vent' }), ['foley/gas-grenade.ogg']);
        const hiss = played.at(-1), pan = hiss.next.next.pan;
        assert.ok(!hiss.loop && Math.abs(hiss.offset - 1.3) < 1e-6 && pan.target > 0);
        const loud = hiss.next.gain.target;
        p.z = 12;
        s.smoke = [{ ...cloud }];
        assert.deepEqual(await hear(), []);
        assert.ok(pan.target < 0 && hiss.next.gain.target < loud / 3);
        p.z = 0;
        s.smoke = [];
        assert.deepEqual((await hear({ ...p, type: 'action', code: 'overheat' })).sort(),
            ['foley/latch.ogg', 'foley/vent.ogg']);
        assert.ok(hiss.stopped, 'hiss survived a removed smoke cloud');
        assert.deepEqual(await hear({ ...other, type: 'down' }), ['foley/body.ogg']);
        s.shells = [{ ...other, kind: 'launcher', owner: 1, born: s.time }];
        assert.deepEqual(await hear(), ['foley/flyby.ogg']);
        assert.deepEqual(await hear(), []);
        assert.ok((await hear({ ...p, type: 'blast', code: 'mortar', plaster: { ...p, drop: 2 } })).includes('foley/plaster.ogg'));
        s.objective = { x: 1, z: 3, path: [[1,3],[2,3]] };
        await hear();
        s.objective.x += 0.025;
        assert.ok((await hear()).includes('foley/wheels.ogg'));
        const rail = played.findLast(n => n.buffer === 'foley/wheels.ogg');
        await hear();
        assert.equal(rail.next.gain.target, 0);
        world.pass = true;
        Object.assign(other, { x: -18, y: 1.4, z: 13, fighting: true });
        Object.assign(p, { x: -17, y: 1.4, z: 13, human: true });
        const shout = (await hear()).find(name => name.startsWith('tunnel/de-fight-'));
        assert.ok(shout);
        const first = played.findLast(n => n.buffer === shout);
        other.fighting = false;
        other.z += 23;
        s.time += 6;
        await hear();
        assert.ok(!first.stopped, 'loss of sight, range or a stale simulation deadline cut a sentence');
        other.fighting = true;
        other.z -= 23;
        assert.ok(!(await hear()).some(n => n.startsWith('tunnel/')), 'overlapping lines');
        first.onended();
        const reply = (await hear()).find(name => name.startsWith('tunnel/de-fight-'));
        assert.ok(reply, 'natural completion did not free the voice');
        other.hp = 0;
        await hear();
        assert.ok(played.findLast(n => n.buffer === reply).stopped);
    } finally {
        audio.dispose();
    }
}

function criticalAudio(context, played) {
    const start = played.length, heart = heartbeat(context, context.destination);
    const a = { hp: 6, id: 2, life: 3, hit: 8 };
    heart.update(a, 8);
    assert.equal(played.length, start);
    a.hp = 5;
    heart.update(a, 8);
    heart.update(a, 8.04);
    assert.equal(played.length, start + 1);
    const first = played.at(-1), samples = first.buffer.getChannelData(0);
    assert.ok(first.loop && samples.some(v => v > 0.15) && samples.every(v => Math.abs(v) < 1));
    assert.equal(samples.at(-1), 0);
    a.hp = 6;
    heart.update(a, 8.1);
    assert.ok(first.stopped);
    a.hp = 1;
    heart.update(a, 8.15);
    heart.update(null, 8.2);
    assert.ok(played.at(-1).stopped);
    heart.update(a, 8.25);
    a.hp = 0;
    heart.update(a, 8.3);
    assert.ok(played.at(-1).stopped);
    played.length = start;
}

// Feed the audio layer real simulation frames. A manually set plunge flag
// alone cannot catch a missing cue during a physics-driven fall.
async function fallCries(context, played) {
    const field = fieldVoices(context, context.destination, async path => ({ path, duration: 2 }));
    const offset = played.length, takes = new Set();
    const g = createMatch({ index: 0, teamSize: 8 });
    const p = g.actors[g.player], bot = g.actors[8];
    for (const actor of g.actors) actor.hp = 0;
    for (const kind of ['rail', 'sill', 'storey', 'short', 'level', 'dead']) {
        const wall = g.world.walls.find(b => b.kind === (kind === 'dead' ? 'rail' : kind) &&
            b.y > 2 && b.w > b.d && b.z === (kind === 'sill' ? -16 : -3.9));
        const x = wall ? wall.x + (kind === 'sill' ? wall.w * 0.34 : 0) : -56;
        const y = wall?.y ?? (kind === 'storey' ? 3.2 : kind === 'short' ? 1.5 : 0);
        const z = wall ? wall.z - wall.d / 2 - 0.38 : 0;
        const pose = { x, y, z, apex: y, vy: 0, hp: 100, height: 1.75, shield: 0, down: 0,
            shock: null, fall: null, respawn: 0, next: 0, climbing: false, prone: false };
        Object.assign(bot, pose, { yaw: -Math.PI / 2 });
        Object.assign(p, pose, { z: z - 1.1, yaw: Math.PI / 2 });
        if (wall || kind === 'level') assert.ok(shove(g, p) && bot.shock);
        p.hp = 0;
        if (kind === 'sill' || kind === 'dead') {
            bot.hp = 0;
            bot.down = kind === 'sill' ? g.time + 30 : 0;
        }
        const start = played.length;
        for (let i = 0; i < 215; i++) {
            matchStep(g);
            if (i % 4) continue;
            const s = snapshot(g), b = s.actors[bot.id];
            if (kind === 'sill') s.camera = { x, y, z: z + 4, yaw: 0 };
            const ear = s.camera ?? (kind === 'rail' ? b : s.actors[p.id]);
            field.update(s, ear);
            await Promise.resolve();
            const voice = played.at(-1);
            if (played.length > start && voice.buffer.path.startsWith('pain/fall-') && !voice.stopped)
                assert.ok(b.y > 0 && b.y < y + 1.5);
        }
        const cries = played.slice(start).filter(n => n.buffer.path.startsWith('pain/fall-'));
        assert.equal(cries.length, +['rail', 'sill', 'storey'].includes(kind), kind);
        if (cries.length) {
            assert.ok(cries[0].stopped && cries[0].next.gain.value > 0, kind + ' landing');
            takes.add(cries[0].buffer.path);
        }
    }
    assert.equal(takes.size, 3);
    field.reset();
    played.length = offset;
}

async function localVoices(context, played) {
    await fallCries(context, played);
    criticalAudio(context, played);
    const a = { id: 0, hp: 100, life: 3, team: 1, x: 0, y: 0, z: 0 };
    const ear = { x: 1.5, y: 0, z: 0, yaw: 0 }, s = { actors: [a], time: 0 };
    const offset = played.length, lines = [];
    let roll = 0.30;
    const field = fieldVoices(context, context.destination, async path => ({ path, duration: 1 }), () => roll);
    const step = async () => {
        s.time += 0.05;
        field.update(s, ear, e => { lines.push(e.path); });
        await Promise.resolve();
    };
    a.work = { kind: 'syringe', left: 3.5, patient: 5 };
    await step();
    roll = 0.29;
    await step();
    assert.equal(played.length, offset, 'no repeat rolls within the same treatment');
    a.work.patient = 6;
    await step();
    await step();
    assert.equal(lines.length, 1);
    assert.match(lines[0], /^medic\/de-/);
    const level = played.at(-1).next.gain;
    assert.ok(Math.abs(level.value - 1.32 / 1.15) < 1e-6, 'medic level at treatment distance');
    ear.x = 2;
    await step();
    assert.ok(Math.abs(level.target - 0.83417) < 1e-5, 'medic level at two metres');
    ear.x = 2.75;
    await step();
    assert.ok(level.target < 0.025 && level.target > 0);
    ear.x = 2.85;
    await step();
    assert.ok(played.at(-1).stopped);
    a.team = 0;
    a.work.patient = 7;
    await step();
    assert.equal(lines.length, 1);
    ear.x = 1;
    a.work.patient = 8;
    await step();
    assert.match(lines.at(-1), /^medic\/en-/);
    assert.ok(Math.abs(played.at(-1).next.gain.value - 1.2) < 1e-6);
    a.work = null;
    a.plunge = true;
    await step();
    await step();
    assert.match(played.at(-1).buffer.path, /^pain\/fall-/);
    a.plunge = false;
    await step();
    assert.ok(played.at(-1).stopped);
    const takes = new Set();
    for (let i = 0; i < 10; i++) {
        a.fall = { launch: { riseAt: s.time } };
        await step();
        await step();
        takes.add(played.at(-1).buffer.path);
    }
    assert.equal(takes.size, 10);
    assert.equal(played.length, offset + 13);
    field.reset();
    const shot = { type: 'shot', hit: true, victim: a.id, time: s.time, code: 'head' };
    field.update(s, a, null, [shot]);
    await Promise.resolve();
    const local = played.at(-1);
    assert.match(local.buffer.path, /^pain\/hit-/);
    assert.equal(local.next.gain.value, 0.82);
    ear.x = 2;
    await step();
    assert.ok(local.stopped, 'switching away must silence a close voice');
    field.reset();
    played.length = offset;
}

async function physicalAudio(played) {
    const audio = createAudio(path => path, { volume: 0.7 });
    const fetched = [], original = globalThis.fetch;
    const flush = () => new Promise(resolve => setImmediate(resolve));
    const world = { site: { blocks: [] } };
    const actors = [0, 1].map(id => ({ id, x: 0, y: 0, z: id * 3, hp: 100, yaw: 0 }));
    const s = { actors, player: 0, index: 2, time: 4, leg: 0 };
    const blast = { type: 'blast', code: 'mortar', x: 2, y: 1, z: 0, strikes: [actors[0]] };
    const names = () => played.slice(offset).map(n => n.buffer.path ?? n.buffer);
    let offset = played.length;
    try {
        globalThis.fetch = async path => {
            fetched.push(path);
            if (path === 'foley/pack-medical.ogg' && fetched.filter(id => id === path).length === 1) return { ok: false };
            return original(path);
        };
        audio.start(2);
        await flush();
        assert.deepEqual(new Set(fetched.filter(path => path.startsWith('pain/'))),
            new Set([...painFiles, 'fall-1', 'fall-2', 'fall-3', 'burn-1', 'burn-2',
                ...Array.from({ length: 8 }, (_, i) => 'hit-' + (i + 1))].map(name => 'pain/' + name + '.ogg')));
        audio.consume([blast, blast, { type: 'timber', x: 3, y: 0, z: 2 },
            ...['ammo', 'health'].map(code => ({ ...actors[1], type: 'skill', code }))], s, world);
        await flush();
        for (const id of ['pressure', 'trunk-snap', 'pack-medical', 'pack-ammo'])
            assert.equal(names().filter(path => path === 'foley/' + id + '.ogg').length, 1, id);
        offset = played.length;
        audio.consume([{ ...blast, strikes: [actors[1]] }, { ...actors[1], type: 'skill', code: 'ammo', z: 13 }], s, world);
        audio.consume([blast], { ...s, camera: { ...actors[0] } }, world);
        await flush();
        assert.ok(!names().includes('foley/pressure.ogg') && !names().includes('foley/pack-ammo.ogg'));
    } finally {
        globalThis.fetch = original;
        audio.dispose();
    }
}

function checkTrainingCast() {
    const models = armory(JSON.parse(readFileSync('ui/3d/voxel-territory/kit.json')));
    const scene = new Scene(), box = new Box3(), world = createMatch({ index: 1 }).world;
    const cast = stagedSquad(scene, models, () => 0, (x, z, y) => clear(world, x, z, y, 0.28, 0.55));
    for (const language of ['de', 'en']) for (const reduced of [false, true]) {
        const reel = programme(6, 'training', language);
        let low, high;
        for (let frame = 0; frame < reel.duration * 24; frame++) {
            const time = frame / 24;
            const shot = filmShot({}, reel, time, reduced);
            cast(shot, world, time, reduced);
            scene.updateMatrixWorld(true);
            scene.traverseVisible(node => {
                if (!node.matrixWorld.elements.every(Number.isFinite)) assert.fail('invalid pose at ' + time);
            });
            if (shot.shot === 2) {
                const y = box.setFromObject(scene.children[2]).max.y;
                if (shot.age < 1) low = y;
                high = y;
            }
        }
        assert.ok(low < 0.8 && high > 1.5, 'the patient must stand before the cut, reduced=' + reduced);
    }
    cast.dispose(props => props.traverse(mesh => { mesh.geometry?.dispose(); mesh.material?.dispose(); }));
    models.dispose();
}

async function filmAudio(context, played) {
    checkTrainingCast();
    const audio = createAudio(path => path, { volume: 0.75 });
    const reel = programme(6, 'objective', 'de');
    const offset = played.length, now = context.currentTime;
    const clock = audio.film(reel);
    assert.equal(clock(), 0);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(clock(), 0);
    const sources = played.slice(offset);
    assert.equal(sources.length, 5);
    const channel = name => sources.find(s => (s.buffer.path ?? s.buffer) === name + '.ogg');
    const voice = channel('briefing/de-6'), music = channel('music/briefing');
    const projector = channel('foley/projector'), tracks = channel('foley/tracks'), cannon = channel('foley/blast-metal');
    assert.ok(voice && music && projector && tracks && cannon);
    assert.ok(projector.loop && Math.abs(projector.until - music.at - runningTime) < 1e-6);
    assert.ok(Math.abs(voice.at - music.at - reel.lead) < 1e-6);
    const print = voice.next.next;
    assert.equal(print.channelCountMode, 'explicit');
    assert.equal(print.channelCount, 1);
    for (const track of [music, tracks, cannon]) assert.equal(track.next.next, print);
    assert.notEqual(projector.next.next, print);
    assert.ok(projector.next.gain.ramps[2][0] >= 0.45, 'projector lost behind the voice');
    context.currentTime = music.at + 4;
    assert.ok(Math.abs(clock() - 4) < 1e-6);
    audio.start(6);
    assert.equal(clock(), null);
    assert.ok(sources.every(s => s.stopped && s.until === undefined), 'film leaked into deployment');
    const training = programme(6, 'training', 'en');
    const mark = played.length, exercise = audio.film(training);
    assert.equal(exercise(), 0);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(exercise(), 0);
    const scheduled = played.slice(mark);
    assert.equal(scheduled.length, 3 + training.effects.length);
    const [booth, score, voiceOver] = scheduled;
    assert.equal(voiceOver.buffer.path, 'briefing/en-9.ogg');
    assert.equal(score.buffer.path ?? score.buffer, 'music/training.ogg');
    assert.ok(Math.abs(booth.until - score.at - training.duration) < 1e-6);
    for (const [i, [name, cue]] of training.effects.entries()) {
        const fx = scheduled[i + 3];
        assert.equal(fx.buffer.path ?? fx.buffer, 'foley/' + name + '.ogg');
        assert.ok(Math.abs(fx.at - score.at - cue) < 1e-6 && fx.next.next === voiceOver.next.next);
    }
    audio.menu(false, false);
    assert.equal(exercise(), null);
    assert.ok(scheduled.every(s => s.stopped), 'training leaked into the menu');
    audio.dispose();
    context.currentTime = now;
}

async function sound() {
    const played = [], tones = [];
    const param = () => ({
        setTargetAtTime(value, at) { this.target = value; (this.moves ??= []).push([value, at]); },
        setValueAtTime(value) { this.value = value; },
        linearRampToValueAtTime(value, at) { this.value = value; (this.ramps ??= []).push([value, at]); },
        cancelScheduledValues() { this.moves = []; },
    });
    const node = () => ({
        gain: param(), delayTime: { setValueCurveAtTime(curve) {
            assert.ok(Math.min(...curve) > 0 && Math.max(...curve) < 0.01);
        } }, Q: {}, frequency: param(), pan: param(), playbackRate: param(), threshold: {}, ratio: {},
        connect(n) { this.next = n; return n; },
        disconnect() {},
        start(at = 0, offset = 0, duration) { this.at = at; this.offset = offset; this.duration = duration; played.push(this); },
        stop(at) { this.stopped = true; this.until = at; },
    });
    const context = {
        createBuffer: (_, length, sampleRate) => {
            const samples = new Float32Array(length);
            return { getChannelData: () => samples, sampleRate };
        },
        createGain: node, createWaveShaper: node, createBiquadFilter: node,
        createDelay: node,
        createDynamicsCompressor: node, createBufferSource: node, createStereoPanner: node,
        createOscillator: () => ({ ...node(), start(at) { this.at = at; tones.push(this); } }),
        currentTime: 0, destination: {}, state: 'running', async close() {},
        decodeAudioData(data) {
            if (data.startsWith('briefing/')) return { path: data, duration: 15.43 };
            if (data.startsWith('pain/')) return { path: data, duration: 3 };
            if (data.startsWith('radio/en-aside-')) return { path: data, duration: 6 };
            if (data.startsWith('radio/en-tank-repair')) return { path: data, duration: 0.7 };
            if (data.startsWith('radio/') || data === 'foley/static.ogg') return { path: data, duration: 1.5 };
            if (!/^foley\/(stone|sand|wood|snow|mud)/.test(data)) return data;
            const buffer = context.createBuffer(1, 24000, 48000);
            buffer.getChannelData(0).fill(data.endsWith('1.ogg') ? 0.18 : 0.045);
            // Preserve the label for non-footstep uses of the same recordings.
            return { ...buffer, path: data };
        },
    };
    const previousWindow = globalThis.window, previousFetch = globalThis.fetch, previousAudio = globalThis.AudioContext;
    try {
        globalThis.window = globalThis;
        globalThis.AudioContext = function () { return context; };
        globalThis.fetch = async (path) => ({ ok: true, arrayBuffer: () => path });
        const audio = createAudio((path) => path, { volume: 0.7 });
        audio.start(0);
        const world = { site: { blocks: [] } };
        const actors = [0, 1].map((id) => ({ id, x: 0, z: 0, yaw: 0, role: 0 }));
        const contacts = Array.from({ length: 14 }, (_, i) => ({ type: 'foot', side: 1 + i % 2, id: 1, x: 0, y: 0, z: 0 }));
        for (const contact of contacts) {
            audio.consume([contact], { actors, player: 1, index: 1 }, world);
            await new Promise((resolve) => setImmediate(resolve));
        }
        const boots = played.filter(n => n.buffer.getChannelData);
        assert.equal(boots.length, contacts.length);
        for (const side of [0, 1]) {
            const same = boots.filter((_, i) => i % 2 === side);
            assert.equal(new Set(same.map(n => n.buffer)).size, 4);
            assert.equal(new Set(same.map(n => n.playbackRate.value)).size, 5);
        }
        for (const n of boots) {
            const samples = n.buffer.getChannelData(0);
            assert.equal(samples[0], 0);
            assert.equal(samples.at(-1), 0);
            const rms = Math.sqrt(samples.reduce((sum, v) => sum + v * v, 0) / n.buffer.sampleRate);
            assert.ok(Math.abs(rms - 0.033) < 0.0001);
        }
        const debris = [
            { type: 'splinter', x: 2, z: 1, stage: 1, cover: 3 },
            { type: 'blast', x: 2, z: 1, code: 'fuel' },
            { type: 'splinter', x: 40, z: 1, stage: 2, cover: 3 },
        ];
        audio.consume(debris, { actors, player: 1 }, world);
        await new Promise((resolve) => setImmediate(resolve));
        const label = n => n.buffer.path ?? n.buffer;
        const blast = played.filter(n => /foley\/(shot|blast-)/.test(label(n)));
        const layers = list => list.map(n => [label(n), n.at, n.playbackRate.value]);
        const pitch = 1 + 0.048 * Math.sin(2 * 2.71 + 1.36);
        assert.deepEqual(layers(blast), [
            ['foley/blast-heavy.ogg', 0, pitch],
        ]);
        assert.ok(blast.every(n => n.next.pan.value > 0));
        assert.notEqual(blast[0].next.next.next.delayTime?.value, 0.092, 'duplicated the natural blast tail');
        assert.equal(played.filter(n => label(n) === 'foley/smash.ogg').length, 1);
        const firstShot = played.length;
        const shot = (id) => ({ type: 'shot', id, x: 0, z: 0.42, tx: 20, tz: 2 });
        const events = [
            ...Array.from({ length: 60 }, () => shot(0)),
            ...Array.from({ length: 45 }, () => ({ type: 'skill', x: 1, z: 1 })),
            { ...shot(0), z: 45 }, shot(1),
        ];
        audio.consume(events, { actors, player: 1 }, world);
        await new Promise((resolve) => setImmediate(resolve));
        const shots = played.slice(firstShot).filter(n => label(n) === 'foley/shot-mg42.ogg');
        assert.ok(shots.length > 2);
        assert.ok(shots.at(-2).next.pan.value > 0.95, 'distant shot lost under load');
        const own = shots.at(-1).next;
        assert.equal(own.pan.value, 0);
        assert.ok(shots[0].next.pan.value > 0);
        const curve = own.next.next.curve;
        const middle = (curve.length - 1) / 2;
        const localGain = own.next.gain.value * curve[middle + 1] * middle;
        assert.ok(localGain > 2 * shots[0].next.next.gain.value);

        // Clear the deliberate 60-source overload before checking quiet debris.
        audio.start(0);
        await new Promise(resolve => setImmediate(resolve));
        const scene = { actors, player: 1, index: 0 };
        const hear = async (events, snapshot = scene) => {
            const start = played.length;
            audio.consume(events, snapshot, world);
            await new Promise(resolve => setImmediate(resolve));
            return played.slice(start);
        };
        const dry = { type: 'action', code: 'dry-fire', id: 1 };
        const promoted = { type: 'promotion', code: 0, id: 1, team: 0, stars: 1, grade: 1 };
        assert.deepEqual((await hear([dry, promoted, promoted])).map(label),
            ['foley/dry-fire.ogg', 'music/promotion.ogg']);
        assert.deepEqual(await hear([{ ...dry, id: 0 }, { ...promoted, id: 0 }]), []);
        scene.botsOnly = true;
        assert.deepEqual(await hear([dry, promoted]), []);
        scene.botsOnly = false;
        const stab = { type: 'swing', id: 1, x: 0, y: 0, z: 0, victim: 0, tx: 0, ty: 1, tz: 1, hit: true };
        const cries = async e => (await hear([e])).filter(n => n.buffer.path?.startsWith('pain/'));
        assert.deepEqual(await cries({ ...stab, hit: false }), [], 'blocked swing');
        assert.deepEqual(await cries({ ...stab, z: 12, tz: 13 }), [], 'distant knife');
        const grunts = [];
        for (let i = 0; i < 8; i++) {
            const local = i % 2;
            const voices = await cries(local ? { ...stab, id: 0, victim: 1, z: 1, tz: 0 } : stab);
            assert.equal(voices.length, 1);
            const [n] = voices;
            assert.ok(n.offset > 0 && n.duration >= 0.35 && n.duration < 0.53);
            assert.ok(n.at > 0.065 && n.at < 0.12);
            assert.ok(local ? n.next.pan.value === 0 : n.next.pan.value > 0.6);
            assert.equal(n.next.next.gain.ramps.at(-1)[0], 0);
            assert.notEqual(label(n), grunts.at(-1));
            grunts.push(label(n));
            n.stop();
            n.onended();
        }
        assert.equal(new Set(grunts.slice(0, 4)).size, 4);
        assert.deepEqual(new Set(grunts.slice(4)), new Set(grunts.slice(0, 4)));
        const spawn = { type: 'action', code: 'deploy', id: 1, x: 0, y: 0, z: 0 };
        assert.deepEqual((await hear([spawn])).map(label), ['foley/draw.ogg', 'foley/latch.ogg']);
        assert.deepEqual(await hear([{ ...spawn, id: 0 }]), []);
        // A batched swap must sound like two different guns even if the actor
        // is already holding a third item when the snapshot arrives.
        for (const team of [0, 1]) {
            const compact = team ? 'mp40' : 'thompson';
            const names = ['mg42', compact, 'k43', compact, 'k43'];
            for (const [role, name] of names.entries()) {
                const shooter = { ...actors[1], role, team, slot: 4 };
                const pair = await hear([{ ...shot(1), slot: 2, team }, { ...shot(1), slot: 3, team }],
                    { ...scene, actors: [actors[0], shooter] });
                assert.deepEqual(pair.map(label), ['foley/shot-luger.ogg', 'foley/shot-' + name + '.ogg']);
                assert.ok(pair.every(n => n.playbackRate.value === 0.991 && !n.loop));
                assert.ok(pair[1].next.next.gain.value > pair[0].next.next.gain.value);
                for (const n of pair) { n.stop(); n.onended(); }
            }
        }
        actors[1].role = 4;
        const [mounted] = await hear([{ ...shot(1), slot: 2, mounted: true, time: 3.2 }],
            { ...scene, botsOnly: true, watching: 1 });
        assert.equal(label(mounted), 'foley/shot-mg42.ogg');
        assert.equal(mounted.next.pan.value, 0);
        assert.ok(mounted.playbackRate.value > .95 && mounted.playbackRate.value < 1.02);
        world.site.water = 1;
        const hit = await hear([{ ...shot(1), hit: true, tx: 1, ty: 0, tz: 2 }]);
        const click = hit.find(n => n.buffer.sampleRate === 24000);
        assert.deepEqual(hit.filter(n => n !== click).map(label), ['foley/shot-k43.ogg', 'foley/shot-hit.ogg']);
        assert.ok(click.at < .05 && click.next.pan.value === 0 && click.next.next.gain.value <= .4);
        const flesh = hit.find(n => label(n) === 'foley/shot-hit.ogg');
        assert.equal(flesh.offset, .07);
        assert.ok(flesh.duration < .2);
        delete world.site.water;
        const head = { ...shot(1), hit: true, code: 'head', helmetHit: true };
        const helmet = await hear([head]);
        const ping = helmet.find(n => n.buffer.sampleRate === 24000);
        assert.notDeepEqual(ping.buffer.getChannelData(0), click.buffer.getChannelData(0));
        assert.ok(helmet.find(n => label(n) === 'foley/helmet.ogg').next.next.gain.value < 0.3);
        assert.ok((await hear([{ ...head, helmetHit: false }])).some(n => n.buffer === ping.buffer));
        const team = { ...scene, actors: actors.map(a => ({ ...a, team: 0 })) };
        const warning = await hear([{ ...head, victim: 0, helmetHit: false }], team);
        assert.ok(warning.some(n => n.buffer.sampleRate === 24000 && n.buffer.getChannelData(0).length === 3360));
        for (const event of [{ ...head, id: 0 }, { ...head, code: 'down' }, { ...head, hit: false }])
            assert.equal((await hear([event])).length, 1, 'gun report only');
        assert.equal((await hear([head], { ...scene, botsOnly: true })).length, 1);
        for (const role of [0, 1, 2]) {
            actors[0].role = role;
            const reports = await hear([3, 10, 20, 50, 70, 89, 90].map(z => ({ ...shot(0), z })));
            const levels = reports.map(n => n.next.next.gain.value);
            assert.equal(levels.length, 6);
            const [close, mid, street, far, beyond, edge] = levels;
            assert.ok(levels.every((v, i) => v > 0 && (!i || v < levels[i - 1])));
            assert.ok(close > 0.42 && mid > close * 0.65 && street > close * 0.4);
            assert.ok(far > 0.085 && far > close * 0.18 && far < close * 0.25);
            assert.ok(beyond > far * 0.4 && edge < far * 0.03);
        }
        world.tunnel = true;
        const [street, below] = await hear([0, -3].map(y => ({ ...shot(0), z: 40, y })));
        assert.ok(Math.abs(below.next.next.gain.value / street.next.next.gain.value - 0.16) < 1e-6);
        delete world.tunnel;
        const [distantLaunch] = await hear([{ ...shot(0), type: 'load', code: 'mortar', z: 50 }]);
        assert.equal(label(distantLaunch), 'foley/mortar-launch.ogg');
        assert.equal(distantLaunch.next.type, 'lowpass');
        assert.ok(distantLaunch.next.next.next.gain.value > 0.29);
        const touch = { type: 'action', code: 'grenade-land', x: 0, y: 0, z: 5, groundImpact: true };
        const landing = await hear([touch]);
        assert.deepEqual(layers(landing), [['foley/grenade-impact.ogg', 0, 1]]);
        assert.ok(landing[0].next.pan.value > 0);
        assert.deepEqual(layers(await hear([{ ...touch, soft: true }])), [['foley/grenade-soft.ogg', 0, 1]]);
        assert.deepEqual(layers(await hear([{ ...touch, code: 'vent' }])), layers(landing));
        const engineer = actors[0];
        Object.assign(engineer, { role: 2, hp: 100, life: 4, y: 0, z: 2, work: { kind: 'repair', left: 3 } });
        const otherWorker = { ...engineer, id: 2, z: 25 };
        scene.actors = [otherWorker, actors[1], engineer];
        const tools = await hear([]);
        scene.actors = actors;
        assert.deepEqual(tools.map(label), ['foley/ratchet.ogg', 'foley/handsaw.ogg', 'foley/hammer.ogg']);
        assert.ok(tools.every(n => n.loop && n.at === tools[0].at && n.next.gain.value >= 0.24 && n.next.gain.value <= 0.4));
        const level = tools[0].next.next.gain, loud = level.target;
        engineer.z = 9;
        assert.deepEqual(await hear([]), []);
        assert.ok(level.target > 0 && level.target < loud / 3);
        engineer.work = null;
        await hear([]);
        assert.ok(tools.every(n => n.stopped) && level.target === 0);
        engineer.work = { kind: 'repair', left: 4 };
        const beforeStop = played.length;
        audio.consume([], scene, world);
        engineer.hp = 0;
        await hear([]);
        assert.equal(played.length, beforeStop, 'late decode started an interrupted repair');
        delete engineer.work;
        Object.assign(engineer, { role: 0, z: 0 });
        const boomAt = (code, x) => ({ type: 'blast', code, x, y: 0, z: 0 });
        // A ground hit and subsequent air bursts share a single rotation, even in a batch.
        const grenades = await hear([boomAt('grenade', 3)]);
        assert.equal(grenades.length, 1);
        const variants = ['', '-2', '-3', '-4'].map(take => 'foley/hand-grenade' + take + '.ogg');
        for (const count of [3, 1, 3, 4]) {
            const reports = await hear(Array.from({ length: count }, () => boomAt('grenade', 3)));
            assert.equal(reports.length, count);
            grenades.push(...reports);
        }
        for (let i = 0; i < grenades.length; i += 4) {
            assert.deepEqual(new Set(grenades.slice(i, i + 4).map(label)), new Set(variants));
            if (i) assert.notEqual(label(grenades[i]), label(grenades[i - 1]), 'grenade repeated across cycles');
        }
        for (const n of grenades) {
            assert.equal(n.at, 0, 'grenade report delayed');
            assert.ok(Math.abs(n.next.next.gain.value - 0.94 * 0.8 / Math.hypot(1, 3 / 13)) < 1e-6);
            assert.equal(n.playbackRate.value, 1, 'grenade pitch changed');
        }
        const nearBlast = blast.map(label);
        const rates = [];
        for (const code of ['mine', 'bomb']) {
            const report = await hear([boomAt(code, 3)]);
            const expected = code === 'mine' ? ['foley/blast-dry.ogg'] : nearBlast;
            assert.deepEqual(report.map(label), expected);
            rates.push(report[0].playbackRate.value);
        }
        assert.ok(rates[0] > rates[1]);
        assert.deepEqual((await hear([boomAt('bomb', 24), boomAt('bomb', 62)])).map(label), nearBlast);
        for (const [code, prefix] of [['launcher', 'rocket'], ['mortar', 'mortar']]) {
            const takes = ['', '-2', '-3', '-4', '-5'].map(t => 'foley/' + prefix + '-impact' + t + '.ogg');
            let previous;
            for (let cycle = 0; cycle < 2; cycle++) {
                const hits = await hear([4, 35, 3, 5, 2, 80].map(x => boomAt(code, x)));
                assert.equal(hits.length, 5);
                assert.deepEqual(new Set(hits.map(label)), new Set(takes));
                assert.notEqual(label(hits[0]), previous, 'repeated at shuffle boundary');
                assert.ok(hits.every(n => n.at === 0 && n.playbackRate.value === 1));
                assert.ok(hits[1].next.frequency.value < 6100, 'distant impact missing air absorption');
                previous = label(hits[4]);
                for (const node of hits) { node.stop(); node.onended(); }
            }
        }
        const launch = (code, type = 'launch') => ({ type, code, id: 1, x: 0, y: 0, z: 0 });
        const out = await hear([launch('launcher'), launch('mortar', 'load'), launch('tank')]);
        assert.deepEqual(layers(out), [
            ['foley/rocket-launch.ogg', 0, 1], ['foley/mortar-launch.ogg', 0, 1], ['foley/shot2.ogg', 0, 0.73],
        ]);
        assert.deepEqual(await hear([launch('mortar')]), [], 'ignition doubled the recorded launch');
        const loader = { ...actors[1], hp: 100, life: 3, y: 0, reload: 0.624, reloadTotal: 0.624, reloadSidearm: true };
        const reloadScene = { ...scene, actors: [actors[0], loader] };
        const [release] = await hear([], reloadScene);
        assert.equal(label(release), 'foley/reload-pistol.ogg');
        assert.equal(release.offset, 0);
        assert.equal(release.duration, 0.2);
        assert.equal(release.next.next.gain.ramps.at(-1)[1], release.duration / release.playbackRate.value);
        loader.reload = 0.31;
        const [insert] = await hear([], reloadScene);
        assert.equal(insert.offset, release.duration);
        loader.reload = 0;
        assert.deepEqual(await hear([], reloadScene), [], 'played the bolt after interruption');
        for (const n of [release, insert]) { n.stop(); n.onended(); }
        // A distant failure must not consume a take. Check both kinds of
        // collapse, including the boundary between two shuffle cycles.
        const fracture = { type: 'collapse', x: 3, z: 2, duration: 0.9, panes: [] };
        const expectedFalls = ['', '-2', '-3', '-4', '-5'].map(t => 'foley/fall' + t + '.ogg');
        const failures = [];
        for (let i = 0; i < 10; i++) {
            const parts = await hear([{ ...fracture, x: 100 }, { ...fracture, whole: i % 2 === 0 }]);
            assert.equal(parts.length, 1, 'one audible collapse, no extra timed debris');
            assert.equal(parts[0].at, context.currentTime);
            failures.push(label(parts[0]));
            parts[0].stop();
            parts[0].onended();
        }
        for (const i of [0, 5]) assert.deepEqual(new Set(failures.slice(i, i + 5)), new Set(expectedFalls));
        assert.notEqual(failures[4], failures[5], 'repeated collapse across cycles');
        // Saturate the explosion pool, then deliver a close fracture and landing.
        const busy = await hear([...Array.from({ length: 10 }, () => boomAt('bomb', 4)),
            { type: 'spall', x: 2, z: 1, duration: 0.4 },
            fracture,
            { type: 'settle', x: 3, z: 2 }]);
        assert.equal(busy.filter(n => expectedFalls.includes(label(n))).length, 1, 'silent collapse during blasts');
        for (const name of ['stone2', 'rubble', 'impact'])
            assert.ok(busy.some(n => label(n) === 'foley/' + name + '.ogg'), 'silent collapse ' + name);
        const far = await hear([boomAt('support', 145)]);
        assert.deepEqual(far.map(label), nearBlast, 'map-wide report lost under load');
        assert.ok(far[0].next.frequency.value <= 3000);
        assert.ok(Math.abs(far[0].next.next.next.gain.value - 2 * (0.32 + 0.81 / Math.hypot(1, 145 / 37))) < 0.01);
        const outside = await hear([boomAt('support', 55)]);
        assert.deepEqual(outside.map(label), nearBlast, 'missing report beyond the ringing radius');
        await hear([{ ...boomAt('support', 45), y: 1 }]);
        assert.equal(tones.length, 0, 'hearing effect outside the 3D radius');
        const strike = await hear([boomAt('support', 45)]);
        assert.equal(tones.length, 1);
        assert.equal(tones[0].until, 10);
        assert.ok(strike[0].next.next.next.gain.value > far[0].next.next.next.gain.value);
        // Panner, per-voice gain, effects, world filter.
        const worldFilter = shots[0].next.next.next.next;
        assert.deepEqual(worldFilter.frequency.ramps[0], [640, 0.125]);
        context.currentTime = 0.35;
        await hear(Array.from({ length: 5 }, (_, i) => boomAt('support', 3 + i)));
        assert.equal(tones.length, 1, 'stacked tinnitus tones');
        assert.equal(tones[0].until, 10.35);
        assert.deepEqual(tones[0].next.gain.ramps.at(-1), [0, 10.35]);
        assert.deepEqual(worldFilter.frequency.ramps.at(-1), [20000, 10.35]);
        assert.deepEqual(worldFilter.next.gain.ramps.at(-1), [1, 10.35]);
        audio.consume([], { ...scene, player: 0 }, world);
        assert.equal(tones[0].until, 0.35, 'hearing followed the spectator');
        context.currentTime = 0;
        await hear([boomAt('support', 5)]);
        audio.start(0);
        assert.equal(tones.at(-1).until, 0, 'ringing leaked into the next round');
        await new Promise(resolve => setImmediate(resolve));
        // Enter with an active tone. Neither a later bomb nor the exit may
        // reactivate it. The explosion must still reach the world mix.
        world.tunnel = true;
        await hear([boomAt('support', 5)]);
        const ringing = tones.at(-1), beforeTunnel = tones.length;
        assert.equal(ringing.until, 10);
        context.currentTime = 0.6;
        const frame = { actors, player: 1, index: 0 };
        actors[1].y = -4.8;
        audio.consume([], frame, world);
        await new Promise(resolve => setImmediate(resolve));
        const ambience = played.at(-1);
        assert.equal(label(ambience), 'foley/crypt.ogg');
        assert.ok(ambience.loop && ambience.next.gain.target > 0);
        const air = played.findLast(n => label(n) === 'foley/sea.ogg');
        assert.ok(air.next.gain.target < 0.1);
        assert.equal(ringing.until, 0.6);
        assert.equal(ringing.next.gain.value, 0);
        assert.equal(worldFilter.frequency.value, 20000);
        const tunnelBlast = await hear([boomAt('support', 4)]);
        assert.ok(tunnelBlast.some(n => label(n) === 'foley/blast-heavy.ogg'));
        assert.equal(tones.length, beforeTunnel);
        actors[1].y = 0;
        audio.consume([], frame, world);
        assert.equal(ambience.next.gain.target, 0);
        assert.equal(tones.length, beforeTunnel, 'old ringing resumed outside');
        await hear([boomAt('support', 5)]);
        assert.equal(tones.length, beforeTunnel + 1, 'new outdoor blast lost');
        world.tunnel = false;
        world.pass = true;
        context.currentTime = 1;
        for (const z of [-4, 6, 13]) {
            Object.assign(actors[1], { x: -17, y: 1, z });
            await hear([boomAt('support', 5)]);
            assert.equal(tones.length, beforeTunnel + 1, 'ringing inside mountain passage');
            assert.equal(tones.at(-1).until, 1);
        }
        Object.assign(actors[1], { x: 0, y: 0, z: 0 });
        context.currentTime = 0;
        audio.start(1);
        assert.ok(ambience.stopped);
        audio.start(6);
        world.tunnel = false;
        world.pass = true;
        frame.index = 6;
        frame.objective = { tank: true, x: -1, z: -4 };
        audio.consume([], frame, world);
        await new Promise(resolve => setImmediate(resolve));
        const motor = played.at(-1), idle = motor.playbackRate.target;
        assert.ok(motor.loop && label(motor) === 'foley/motor.ogg');
        assert.ok(motor.next.next.pan.target < 0);
        frame.objective.moving = true;
        frame.objective.z = 2;
        audio.consume([], frame, world);
        assert.equal(played.at(-1), motor, 'motion restarted the engine loop');
        assert.ok(motor.playbackRate.target > idle && motor.next.next.pan.target > 0);
        await new Promise(resolve => setImmediate(resolve));
        const tracks = played.at(-1);
        assert.ok(tracks.loop && label(tracks) === 'foley/tracks.ogg' && tracks.next.gain.target > 0);
        frame.objective.moving = false;
        const near = motor.next.gain.target;
        actors[1].x = -46;
        audio.consume([], frame, world);
        assert.ok(near > 0 && motor.next.gain.target < near / 10);
        assert.equal(tracks.next.gain.target, 0);
        const contact = { type: 'overrun', id: 1, x: -45, y: 0, z: 0, time: 2, alive: true };
        const beforeContact = played.length;
        audio.consume([contact], { ...frame, time: 2 }, world);
        await new Promise(resolve => setImmediate(resolve));
        assert.deepEqual(played.slice(beforeContact).map(label).sort(), ['foley/impact.ogg', 'pain/11.ogg']);
        const nextContact = played.length;
        audio.consume([{ ...contact, alive: false }, { ...contact, time: 1 }], { ...frame, time: 2.1 }, world);
        await new Promise(resolve => setImmediate(resolve));
        assert.deepEqual(played.slice(nextContact).map(label), ['foley/impact.ogg']);
        frame.objective.broken = true;
        audio.consume([], frame, world);
        assert.equal(motor.next.gain.target, 0);
        audio.start(5);
        assert.ok(motor.stopped);
        const flush = () => new Promise(resolve => setImmediate(resolve));
        const previousDurations = globalThis.VT_RADIO_SECONDS;
        const previousSpeech = globalThis.VT_SPEECH_SECONDS;
        try {
            const clips = ['en-medic', 'en-contact', 'de-medic', 'en-tank-repair', 'de-tank-stop',
                'en-thirty', 'de-thirty', 'en-airstrike', 'de-airstrike'].flatMap(radioClips);
            globalThis.VT_RADIO_SECONDS = Object.fromEntries(clips.map((id, i) => [id, 1.1 + (i % 4) * 0.21]));
            const captions = [];
            const message = (code, time) => ({ type: 'radio', code, time });
            // A report speaks over chatter, then HQ takes the foreground over both.
            for (const code of chatterCodes[0]) VT_RADIO_SECONDS['en-aside-' + code] = 6;
            const overlap = createAudio(path => path, { volume: 0.7 });
            overlap.start(0);
            const squad = actors.map(a => ({ ...a, team: 0, hp: 100, y: 0, hit: 0, disguise: 0, human: a.id === 1 }));
            const frame = { ...scene, actors: squad, time: 100, winner: -1, remaining: 90 };
            const offset = played.length, now = context.currentTime;
            overlap.consume([], frame, world);
            await flush();
            const request = { ...message('medic', 100.5), team: 0 };
            context.currentTime = now + 0.5;
            overlap.consume([request, request], { ...frame, time: request.time }, world);
            await flush();
            context.currentTime = now + 1;
            overlap.consume([{ ...message('tank-repair', 101), team: 0, command: true }], { ...frame, time: 101 }, world);
            await flush();
            const transmissions = played.slice(offset);
            const [aside, reportVoice, pending, order] = transmissions.filter(n => /^radio\//.test(label(n)));
            assert.match(label(aside), /en-aside-/);
            assert.match(label(order), /en-tank-repair/);
            assert.ok(!aside.stopped && !reportVoice.stopped && pending.stopped && !order.stopped);
            assert.ok(Math.abs(reportVoice.at - aside.at - 0.5) < 1e-6 && Math.abs(order.at - aside.at - 1) < 1e-6);
            const [carrier, reportCarrier, , lastCarrier] = transmissions.filter(n => label(n) === 'foley/static.ogg');
            assert.equal(aside.next.next, carrier.next.next);
            assert.equal(order.next.next, lastCarrier.next.next);
            for (const voice of [aside, reportVoice]) {
                const [gain, at] = voice.next.next.gain.moves[0];
                assert.ok(gain > 0 && gain < 0.5 && at === lastCarrier.at);
            }
            assert.ok(carrier.until > reportCarrier.until && reportCarrier.until > lastCarrier.until);
            for (const [voice, until] of [[aside, reportCarrier.until], [reportVoice, lastCarrier.until]]) {
                const [gain, at] = voice.next.next.gain.moves.at(-1);
                assert.ok(gain === 1 && Math.abs(at - until) < 1e-6);
            }
            overlap.consume([], { ...frame, time: 101.1, camera: { ...squad[1], team: 1 } }, world);
            assert.ok(aside.stopped && reportVoice.stopped && order.stopped);
            overlap.dispose();
            context.currentTime = now;
            const listen = leg => audio.consume([message('medic', 1), message('contact', 2)],
                { ...scene, leg }, world, e => captions.push(e.code));
            listen(0);
            listen(1);
            assert.deepEqual(captions, ['medic', 'medic'], 'stale contact delayed a fresh-leg request');
            // Use an independent mixer to check two complete cycles in each language.
            const calls = createAudio(path => path, { volume: 0.7 });
            calls.start(0);
            await flush();
            const heard = [[], []];
            for (let i = 0; i < 8; i++) for (const team of [0, 1]) {
                const start = played.length, waits = [];
                const time = 10 + i * 12 + team * 6;
                const line = { ...message('medic', time), team };
                calls.consume([line, line], { ...scene, camera: { ...actors[1], team } }, world,
                    (_, delay) => waits.push(delay));
                await flush();
                const notes = played.slice(start).map(label).filter(id => id.startsWith('radio/'));
                assert.equal(notes.length, 2);
                const first = notes[0].slice(6, -4);
                assert.deepEqual(waits, [0, time + VT_RADIO_SECONDS[first] + radioPadding - time]);
                heard[team].push(...notes);
            }
            for (const [team, names] of heard.entries()) {
                const id = team ? 'de-medic' : 'en-medic';
                const expected = new Set(['', '-2', '-3', '-4'].map(suffix => 'radio/' + id + suffix + '.ogg'));
                for (let i = 0; i < names.length; i += 4) assert.deepEqual(new Set(names.slice(i, i + 4)), expected);
                assert.ok(names.every((file, i) => file !== names[i - 1]));
            }
            // A successful request must reach the caller's side even behind a long HQ report.
            for (const team of [0, 1]) {
                const lang = team ? 'de' : 'en', picks = [];
                const hq = team ? 'tank-stop' : 'tank-repair';
                for (const id of radioClips(lang + '-' + hq)) VT_RADIO_SECONDS[id] = 3.2;
                for (let i = 0; i < 6; i++) {
                    const time = 106 + i * 10, start = played.length, lines = [];
                    const strike = { ...message('airstrike', time), team, id: 3 };
                    const order = { ...message(hq, time), team, command: true };
                    calls.consume([order, { ...strike, team: 1 - team }, strike],
                        { ...scene, time, camera: { ...actors[1], team } }, world,
                        (e, delay) => { if (e.code === 'airstrike') lines.push([e.clip, e.id, delay]); });
                    await flush();
                    const voice = played.slice(start).map(label).filter(n => n.includes('-airstrike'));
                    assert.equal(lines.length, 1);
                    const [clip, caller, delay] = lines[0];
                    assert.ok(clip.startsWith(lang + '-airstrike') && caller === 3 && delay > 3 && delay < 4);
                    assert.deepEqual(voice, ['radio/' + clip + '.ogg']);
                    picks.push(clip);
                }
                const expected = ['', '-2', '-3'].map(suffix => lang + '-airstrike' + suffix);
                for (const i of [0, 3]) assert.deepEqual(picks.slice(i, i + 3).sort(), expected);
                assert.notEqual(picks[2], picks[3]);
            }
            const listener = { ...actors[1], team: 1, y: 0 };
            const sample = { ...scene, time: 130, camera: listener };
            const warning = { ...listener, type: 'shout', code: 'grenade', time: 130, x: listener.x + 5 };
            const received = [], before = played.length;
            const receive = (e, wait) => received.push([e.code, wait]);
            calls.consume([{ ...warning, x: listener.x + 25 }], sample, world, receive);
            assert.deepEqual(received, []);
            const report = (team, code) => ({ ...message(code, 130), team, command: true });
            calls.consume([{ ...warning, team: 0 }, warning, report(0, 'tank-repair'), report(1, 'tank-stop')],
                sample, world, receive);
            calls.consume([warning], sample, world, receive);
            await flush();
            assert.deepEqual(received, [['tank-stop', 0], ['grenade', 0]]);
            const sources = played.slice(before).map(label);
            assert.equal(sources.filter(x => x.startsWith('warning/')).length, 1);
            assert.ok(sources.some(x => x.startsWith('warning/de-grenade')));
            assert.ok(sources.some(x => x.startsWith('radio/de-tank-stop')));
            assert.ok(!sources.some(x => x.startsWith('radio/en-tank-repair')));
            // Alternating nearby teams must not share or reset the warning rotation.
            const firstWarning = played.slice(before).find(n => label(n).startsWith('warning/'));
            const warnings = [[], [label(firstWarning)]];
            // The mock has no audio clock to retire one-shots.
            const finishWarning = n => { n.stop(); n.onended(); };
            finishWarning(firstWarning);
            const expected = ['en', 'de'].map(lang =>
                ['', '-2', '-3', '-4'].map(suffix => 'warning/' + lang + '-grenade' + suffix));
            globalThis.VT_SPEECH_SECONDS = Object.fromEntries(expected.flat().map(id => [id, 1.52]));
            for (let i = 0; i < 15; i++) {
                const team = i % 2, time = 133 + i * 3, start = played.length, durations = [];
                const shout = { ...warning, time, team };
                const caption = e => durations.push(e.duration);
                calls.consume([shout], { ...sample, time }, world, caption);
                calls.consume([{ ...shout, time: time + 1.25 }], { ...sample, time: time + 1.25 }, world, caption);
                await flush();
                assert.deepEqual(durations, [1.52], 'a second shout interrupted a long warning');
                const voices = played.slice(start).filter(n => label(n).startsWith('warning/'));
                assert.equal(voices.length, 1);
                assert.equal(voices[0].playbackRate.value, 1);
                warnings[team].push(label(voices[0]));
                finishWarning(voices[0]);
            }
            for (const [team, names] of warnings.entries()) {
                const files = new Set(expected[team].map(id => id + '.ogg'));
                for (const i of [0, 4]) assert.deepEqual(new Set(names.slice(i, i + 4)), files);
                assert.ok(names.every((file, i) => file !== names[i - 1]));
            }
            for (const team of [0, 1]) for (const code of ['thirty', 'win', 'defeat']) {
                const id = (team ? 'de-' : 'en-') + code;
                const takes = [];
                for (let i = 0; i < 10; i++) {
                    const start = played.length, time = 200 + i * 7;
                    let clip;
                    if (code === 'thirty') {
                        const heard = [];
                        calls.consume([{ ...message('medic', time), team }, { ...report(team, code), time }],
                            { ...sample, time, camera: { ...listener, team } }, world,
                            (e, wait) => heard.push([e.clip, wait]));
                        [clip] = heard.at(-1);
                        assert.equal(heard.at(-1)[1], 0);
                    } else clip = calls.end(code === 'win' ? team : 1 - team, team);
                    await flush();
                    const speech = played.slice(start).map(label).filter(n => n.startsWith('radio/'));
                    assert.deepEqual(speech, ['radio/' + clip + '.ogg']);
                    assert.notEqual(clip, takes.at(-1));
                    takes.push(clip);
                }
                const expected = new Set(['', '-2', '-3', '-4', '-5'].map(suffix => id + suffix));
                for (const i of [0, 5]) assert.deepEqual(new Set(takes.slice(i, i + 5)), expected);
            }
            calls.dispose();
        } finally {
            if (previousSpeech === undefined) delete globalThis.VT_SPEECH_SECONDS;
            else globalThis.VT_SPEECH_SECONDS = previousSpeech;
            if (previousDurations === undefined) delete globalThis.VT_RADIO_SECONDS;
            else globalThis.VT_RADIO_SECONDS = previousDurations;
        }
        world.burning = [{ x: -45, y: 1, z: 2 }];
        frame.index = 5;
        frame.time = 17;
        frame.flights = [{ arrival: 17, x: -39, z: -6, dx: 1, dz: 0, bombs: [{ tx: -45, tz: 2, drop: 17 }] }];
        audio.consume([], frame, world);
        audio.consume([], frame, world);
        await flush();
        const fire = played.find(n => label(n) === 'foley/fire.ogg');
        assert.ok(fire.loop && fire.next.next.pan.target > 0);
        const nearFire = fire.next.gain.target;
        const ear = actors[frame.player];
        world.burning = [];
        frame.debris = [{ x: ear.x, y: ear.y, z: ear.z - 7, born: 10, life: 15 }];
        audio.consume([], frame, world);
        assert.ok(fire.next.gain.target > 0 && fire.next.gain.target < nearFire && fire.next.next.pan.target < 0);
        frame.debris[0].z = ear.z - 1;
        audio.consume([], frame, world);
        assert.ok(fire.next.gain.target > 0.9);
        frame.debris[0].life = 7;
        audio.consume([], frame, world);
        assert.equal(fire.next.gain.target, 0);
        delete frame.debris;
        await flush();
        assert.equal(played.filter(n => label(n) === 'foley/fire.ogg').length, 1);
        assert.equal(played.filter(n => label(n) === 'foley/prop.ogg').length, 1);
        assert.equal(played.filter(n => label(n) === 'foley/airfall.ogg').length, 1);
        world.burning = [];
        audio.consume([], frame, world);
        assert.equal(fire.next.gain.target, 0);
        const beds = ['sea', 'wind', 'ridge', 'rain', 'works', 'rail', 'frost'];
        for (const [index, name] of beds.entries()) {
            audio.start(index);
            await flush();
            assert.equal(label(played.at(-1)), 'foley/' + name + '.ogg');
        }
        // Force a late tunnel decode and a stale radio while changing maps.
        world.pass = false;
        world.tunnel = true;
        actors[1].y = -3;
        frame.index = 4;
        const before = played.length;
        audio.consume([], frame, world);
        audio.end(0, 0);
        audio.start(2);
        await flush();
        assert.deepEqual(played.slice(before).map(label), ['foley/ridge.ogg']);
        for (const winner of [0, 1, 2]) for (const team of [0, 1, null]) {
            const start = played.length;
            audio.end(winner, team);
            await flush();
            const notes = played.slice(start);
            if (winner === 2) {
                assert.equal(notes.length, 0);
                continue;
            }
            const anthem = winner ? 'music/iron.ogg' : 'music/dawn.ogg';
            assert.equal(notes.filter(n => label(n) === anthem && !n.loop).length, 1);
            const side = team ?? winner;
            const id = (side ? 'de-' : 'en-') + (side === winner ? 'win' : 'defeat');
            const choices = radioClips(id).map(clip => 'radio/' + clip + '.ogg');
            const voice = notes.find(n => choices.includes(label(n)));
            const carrier = notes.find(n => label(n) === 'foley/static.ogg');
            assert.ok(carrier.loop && carrier.offset > 0 && carrier.at < voice.at);
            assert.ok(carrier.until > voice.at + voice.buffer.duration);
            assert.ok(notes.find(n => label(n) === anthem).at > carrier.until, 'anthem masks the result');
            assert.ok(Math.abs(carrier.until - carrier.at - voice.buffer.duration - radioPadding) < 1e-6);
            assert.equal(notes.filter(n => label(n) === 'foley/switch.ogg').length, 2);
            const duck = notes.find(n => label(n) === anthem).next.next.gain.moves;
            assert.deepEqual(duck.slice(-2).map(([v]) => v), [0.54, 1]);
        }
        const from = played.length;
        const empty = { type: 'empty', code: 'grenade', id: frame.player };
        audio.consume([empty, { ...empty, id: -1 }], frame, world);
        await flush();
        const blips = played.slice(from).filter(n => n.buffer.sampleRate === 24000 &&
            n.buffer.getChannelData(0).length === 2400);
        assert.equal(blips.length, 1, 'one private rejection blip');
        const wave = blips[0].buffer.getChannelData(0);
        assert.ok(wave.some(n => n > 0.6) && Math.abs(wave.at(-1)) < 0.0001);
        audio.dispose();
        assert.ok(played.every((n) => n.stopped));
        // A failed preload and one failed shot should not poison the cache.
        const fetchClip = globalThis.fetch;
        let attempts = 0;
        globalThis.fetch = async path => path === 'foley/shot-mp40.ogg' && ++attempts <= 2 ?
            { ok: false } : fetchClip(path);
        const retry = createAudio(path => path, { volume: 0.7 });
        retry.start(0);
        await flush();
        assert.equal(attempts, 1);
        const listener = { id: 1, x: 0, y: 0, z: 0, yaw: 0, role: 0 };
        const free = { index: 0, actors: [{ ...listener, id: 0, role: 1, team: 1 }], player: -1,
            camera: listener, botsOnly: true };
        for (const clip of ['shot2', 'shot-mp40']) {
            const start = played.length;
            retry.consume([{ ...shot(0), slot: 3, y: 0, z: 8 }], free, { site: { blocks: [] } });
            await flush();
            const reports = played.slice(start).filter(n => String(label(n)).startsWith('foley/shot'));
            assert.deepEqual(reports.map(label), ['foley/' + clip + '.ogg']);
            assert.ok(reports[0].next.pan.value > .9);
        }
        retry.dispose();
        globalThis.fetch = fetchClip;
        checkMechanical();
        await checkWoundedAudio(played);
        await voiceRaces(context, played);
        await localVoices(context, played);
        await physicalAudio(played);
        await actionSounds(played);
        await background(context, played);
        await filmAudio(context, played);
    } finally {
        if (previousWindow === undefined) delete globalThis.window;
        else globalThis.window = previousWindow;
        if (previousAudio === undefined) delete globalThis.AudioContext;
        else globalThis.AudioContext = previousAudio;
        globalThis.fetch = previousFetch;
    }
}

function observerTerrain() {
    const g = createMatch({ index: 6, botsOnly: true }), w = g.world;
    const scene = new Scene(), material = new MeshBasicMaterial();
    town(w, scene, material, material);
    const s = snapshot(g), pilot = observerControls(undefined, () => w);
    const camera = pilot.view(s, 0).camera;
    let time = 0;
    function fly(frames, ...keys) {
        for (const k of keys) pilot.key(s, k, true);
        for (let i = 0; i < frames; i++) pilot.view(s, time += 100);
        for (const k of keys) pilot.key(s, k, false);
    }

    // Both bores must stay open under the overhanging snow, while the
    // same coordinates seen from above must stop at the rendered summit.
    for (const [z, ceiling] of [[-4, 6.65], [13, 4.55]]) {
        Object.assign(camera, { x: -30, y: 1.5, z, yaw: 0, pitch: 0 });
        fly(18, 'up', 'sprint');
        assert.ok(camera.x > -4 && camera.y > 2.4 && camera.y < 3, 'blocked bore or missed incline');
        Object.assign(camera, { x: -17, y: 2 });
        fly(12, 'jump');
        assert.ok(camera.y < ceiling && camera.y > ceiling - 0.4, 'flew into rock from below');
        camera.y = 36;
        fly(28, 'duck', 'sprint');
        assert.ok(camera.y > 14 && camera.y < 26, 'missed the rendered snow cap');
    }

    Object.assign(camera, { x: -30, y: 1, z: 6 });
    fly(8, 'up', 'sprint');
    assert.ok(camera.x < -27 && camera.x > -29 && camera.y < 2, 'crossed a cliff or snapped to its top');
    const z = camera.z;
    fly(2, 'up', 'right', 'jump', 'sprint');
    assert.ok(camera.x < -27 && camera.z > z && camera.y > 2, 'lost control along a cliff');
    Object.assign(camera, { x: -17, y: 15, z: -20 });
    fly(10, 'duck');
    assert.ok(camera.y > 10.2 && camera.y < 10.6, 'missed the saddle trail');

    Object.assign(camera, { x: 13, y: 9, z: 17 });
    fly(12, 'duck');
    assert.ok(camera.y > 4.93 && camera.y < 5.3);
    breach(w, { x: 13, y: 4.935, z: 17, kind: 'support' });
    fly(8, 'duck');
    assert.ok(camera.y > 3 && camera.y < 4.9, 'did not follow the excavated snow');
    w.box(-51, 0, 1, 6, 6, 'wall');
    Object.assign(camera, { x: -55, y: 1, z: 0 });
    fly(5, 'up', 'sprint');
    assert.ok(camera.x > -49 && camera.y === 1, 'a building stopped free flight');
    breach(w, { x: -55, y: 0, z: 0, kind: 'support' });
    camera.x = -55;
    fly(8, 'duck');
    assert.ok(camera.y < 0 && camera.y > streetHeight(w, -55, 0), 'missed the crater floor');
    scene.traverse(m => {
        m.geometry?.dispose();
        m.material?.dispose();
        if (m.isInstancedMesh) m.dispose();
    });
}

function observerFlight() {
    observerTerrain();
    const s = snapshot(createMatch({botsOnly:true}));
    const original = JSON.stringify(s);
    const eye = { x: 14.13, z: 1.75, y: 6.32, yaw: -1.32, pitch: 0.24 };
    const controls = observerControls(() => eye);
    const origin = {...controls.view(s,0).camera};
    controls.key(s,'up',true);
    controls.key(s,'jump',true);
    controls.look(.5,.4);
    const before = {...controls.view(s,100).camera};
    assert.ok(before.x>origin.x && before.y>origin.y && before.pitch>origin.pitch);
    controls.stop();
    assert.deepEqual(controls.view(s,800).camera,before);
    controls.cycle(s,1);
    assert.equal(controls.view(s,900).player,0);
    controls.cycle(s,-1);
    const followed=controls.view(s,1000);
    assert.equal(followed.player,15);
    assert.equal(followed.camera,null);
    assert.equal(followed.team,1);
    assert.ok(controls.following());
    controls.key(s,'use',true);
    assert.deepEqual(controls.view(s,1030).camera,before,'interact recalls the parked camera');
    controls.key(s,'use',true);
    assert.equal(controls.view(s,1060).player,15);
    controls.key(s,'flight',true);
    assert.ok(!controls.following());
    assert.deepEqual(controls.view(s,1100).camera,eye,'Space preserves the rendered eye');
    assert.notEqual(controls.view(s).camera,eye);
    controls.key(s,'jump',false);
    controls.key(s,'use',true);
    controls.key(s,'jump',true);
    const detached = controls.view(s,1150).camera;
    assert.equal(detached.y, s.actors[15].y + 0.9 * s.actors[15].height);
    controls.key(s,'use',true);
    assert.equal(controls.view(s,1200).player,15);
    assert.equal(JSON.stringify(s),original,'watching modified a snapshot');
    s.actors[15].hp=0;
    s.actors[0].hp=0;
    assert.equal(controls.view(s,1300).player,1);
    for(const a of s.actors) a.hp=0;
    assert.deepEqual(controls.view(s,1400).camera,detached);
    s.leg++;
    assert.deepEqual(controls.view(s,1500).camera,origin);

    for (const index of [0,4]) {
        const match = createMatch({index,botsOnly:true});
        const s = snapshot(match);
        const pilot = observerControls(undefined, () => match.world);
        const camera = pilot.view(s,0).camera;
        const {ports,via} = match.world.tunnel;
        Object.assign(camera, {x: via.x, y: 1.4, z: via.z});
        pilot.key(s, 'duck', true);
        for (let i=1;i<=8;i++) pilot.view(s,100*i);
        assert.ok(camera.y>0, 'free camera fell through intact pavement');
        Object.assign(camera, {x: ports[0].x, z: ports[0].z});
        for (let i=9;i<=16;i++) pilot.view(s,100*i);
        assert.ok(camera.y < -1.5, 'free camera cannot enter the opening');
        pilot.key(s, 'duck', false);
        pilot.key(s, 'jump', true);
        for (let i=17;i<=25;i++) pilot.view(s,100*i);
        assert.ok(camera.y>0, 'free camera cannot exit');
        const bot = s.actors[0];
        Object.assign(bot, { x: via.x, y: -3.8, z: via.z, lean: 0, climbing: true, height: 1.75 });
        pilot.watch(s, 0);
        pilot.key(s, 'flight', true);
        const released = { ...pilot.view(s, 2600).camera };
        assert.equal(released.y, bot.y + bot.height * 0.9);
        assert.equal(released.x, via.x);
        assert.deepEqual(pilot.view(s, 2700).camera, released, 'no ascent on detach');
    }

    const motion=playback();
    const round=createMatch({botsOnly:true});
    for(let i=0;i<20;i+=2){
        round.tick=i;
        round.actors[0].x=Math.floor(i/4);
        motion.push(snapshot(round), i/0.12);
    }
    const p=motion.sample(18/.12);
    assert.equal(p.actors[0].x,3,'bot in slot zero was not interpolated');
}

function cameras() {
    const s = snapshot(createMatch({index: 0}));
    const self = s.actors[s.player];
    const mates = s.actors.filter(a => a.id !== self.id && a.team === self.team);
    assert.equal(follow(s), -1);
    self.hp = 0;
    self.down = 30;
    assert.equal(follow(s), -1);
    self.down = 0;
    const first = follow(s);
    assert.equal(first, mates[0].id);
    assert.equal(follow(s, first, -1), mates.at(-1).id);
    assert.equal(follow(s, first, 1), mates[1].id);
    mates[0].hp = 0;
    assert.equal(follow(s, first), mates[1].id);
    for (const a of mates) a.hp = 0;
    assert.equal(follow(s), -1);
    const m = playback();
    const g = createMatch({index: 0});
    const bot = g.actors[1];
    let last = 0;
    for (let tick = 0; tick <= 40; tick++) {
        const now = tick * 1000 / 120;
        if (!(tick % 2)) {
            g.tick = tick;
            const update = Math.max(0, tick - (tick + 3) % 4);
            bot.x = .05 * update;
            bot.yaw = update % 8 < 4 ? 3.13 : -3.13;
            g.actors[0].x = tick;
            m.push(snapshot(g), now);
        }
        const frame = m.sample(now);
        const pose = frame.actors[1];
        assert.equal(frame.actors[0].x, g.actors[0].x);
        if (tick >= 10) {
            assert.ok(Math.abs(pose.x - last - .05) < .001, 'staggered bot motion');
            assert.ok(Math.abs(pose.yaw) > 3, 'long rotation around angle wrap');
        }
        last = pose.x;
    }
    bot.hp = 0;
    m.push(snapshot(g), 345);
    assert.equal(m.sample(345).actors[1].hp, 0);
    bot.hp = 100;
    bot.x = 37;
    m.push(snapshot(g), 350);
    assert.equal(m.sample(350).actors[1].x, 37, 'blended past revive');

    // Server ACKs over a fluctuating 300 ms link arrive in bursts. A
    // continuous forward command must never alternate between stop and sprint.
    const local = playback();
    const update = { ...snapshot(g), serial: 4, online: 'play' };
    const me = update.actors[update.player];
    const walking = { ...me, dx: .1, dy: 0, dz: 0, travel: .1, x: 0, pace: 0 };
    local.push(update, 0);
    local.prediction(walking, 0);
    let at = local.sample(0).actors[update.player].x;
    for (let i = 1; i < 80; i++) {
        const now = i * 1000 / 60;
        const x = .1 * i + (i % 12 < 6 ? -.36 : .36);
        if (i % 4 === 0) local.push({ ...update, tick: update.tick + i * 2 }, now);
        local.prediction({ ...walking, x, pace: x }, now);
        const point = local.sample(now).actors[update.player].x;
        assert.ok(point - at > .085 && point - at < .115, 'server correction broke the stride');
        at = point;
    }
    const stop = at - .23;
    for (let i = 80; i < 110; i++) {
        const now = i * 1000 / 60;
        local.prediction({ ...walking, x: stop, dx: 0, travel: 0 }, now);
        at = local.sample(now).actors[update.player].x;
    }
    assert.ok(Math.abs(at - stop) < .001, 'standing camera did not reconcile');
    local.push({ ...update, serial: 5, tick: update.tick + 222 }, 1850);
    assert.equal(local.sample(1850).actors[update.player].x, me.x, 'previous life leaked across spawn');

    // Ease into a reversal without crossing the edge. Height changes should
    // span several worker samples and stop when the pose clock is held.
    const smooth = playback();
    for (let tick = 1; tick <= 37; tick += 4) {
        g.tick = tick;
        g.time = tick / 120;
        bot.x = tick === 9 ? 1 : 0;
        bot.height = tick >= 9 ? 1.15 : 1.75;
        smooth.push(snapshot(g), tick / 0.12);
        if (tick < 13) continue;
        const now = (tick + 1) / 0.12;
        const pose = smooth.sample(now).actors[1];
        assert.ok(pose.x >= 0 && pose.x <= 1);
        assert.equal(smooth.sample(now).actors[1].height, pose.height, 'held frame advanced crouch');
        if (tick === 13) {
            assert.ok(pose.x > 0.8 && pose.x < 0.9, 'did not slow before reversal');
            assert.ok(pose.height < 1.75 && pose.height > 1.65);
        }
        if (tick === 21) assert.ok(pose.height > 1.4 && pose.height < 1.55, 'instant stance change');
        if (tick === 37) assert.equal(pose.height, 1.15);
    }
    bot.x += 8;
    bot.height = 1.75;
    g.tick += 4;
    smooth.push(snapshot(g), g.tick / 0.12);
    assert.equal(smooth.sample(g.tick / 0.12).actors[1].height, 1.75, 'stale stance after a discontinuity');
}
function smokePressure() {
    const budget = smokeBudget(), eye = {x: 0, y: 1, z: 0};
    const plumes = Array.from({length: 32}, () => [0, 1, -3, 0, 2, 3, 2]);
    let t = 0;
    const frame = (dt, ms = dt, auto = true) => budget(t += dt, ms, auto, plumes, eye);
    for (let n = 0; n < 8; n++) assert.equal(frame(16), false);
    assert.equal(frame(90), false, 'one upload stall changed the smoke pass');
    assert.equal(frame(16), false);
    for (let n = 0; n < 8; n++) assert.equal(frame(70, 10), false, 'idle GPU on a capped display');
    for (let n = 0; n < 3; n++) assert.equal(frame(70), false);
    assert.equal(frame(70), true, 'dense smoke at 14 FPS kept full cost');
    assert.equal(frame(16), true);
    for (let n = 0; n < 60; n++) frame(16);
    assert.equal(frame(16), false, 'smoke did not recover');
    for (let n = 0; n < 12; n++) {
        frame(33, 42);
        frame(12, 38);
    }
    assert.equal(frame(33, 42), true, 'paired WebGPU submissions hid sustained pressure');
    for (let n = 0; n < 8; n++) assert.equal(frame(70, 70, false), false, 'manual quality changed');
    eye.z = 100;
    for (let n = 0; n < 8; n++) assert.equal(frame(70), false, 'distant smoke reduced quality');
}
function meshCuts() {
    const scene = new Scene(), material = new MeshBasicMaterial();
    const patches = new Scene(), base = new Scene();
    for (const [target, group] of [[base, new Batch()], [patches, new Batch(null, null, 2)]]) {
        group.box(1, 0.1, 1, 0.2, 0.4, 0.6, 0x7d6146, 0.7);
        group.box(3, 1, 1, 0.4, 1, 2, 0x888888);
        group.finish(target, material);
    }
    const regular = base.children[0].geometry, packed = patches.children[0].geometry;
    for (const name of ['position', 'color', 'normal'])
        assert.deepEqual(packed.attributes[name].array, regular.attributes[name].array, name);
    assert.deepEqual(packed.index.array, regular.index.array);
    regular.dispose();
    packed.dispose();
    const w = createMatch({index: 0}).world;
    const carving = excavation(w, Batch);
    const b = new Batch(null, carving);
    b.box(1, 1, 1, 2, 2, 2, 0xaaaaaa);
    b.box(4, 1, 1, 1, 1, 1, 0x444444);
    b.finish(scene, material);
    const geometry = scene.children[0].geometry;
    const original = geometry.index.array;
    const reference = geometry.clone();
    reference.computeVertexNormals();
    assert.deepEqual(geometry.attributes.normal.array, reference.attributes.normal.array);
    reference.dispose();
    const writes = [];
    let destroyed = 0;
    const cache = meshCache({
        createBuffer({ size, usage }) {
            const bytes = new ArrayBuffer(size);
            return { usage, getMappedRange: () => bytes, unmap() {}, destroy() { destroyed++; } };
        },
        queue: { writeBuffer(buffer, offset, data) {
            assert.ok(buffer.usage & 4);
            assert.equal((offset | data.byteLength) % 4, 0);
            writes.push([offset, data.length, data.every(x => x === 0)]);
        } },
    }, { VERTEX: 1, INDEX: 2, COPY_DST: 4 });
    const first = cache.get(geometry);
    const log = [[.8, .8, -.1, 1.2, 1.2, .125, -1, 0]];
    carving.sync(log);
    assert.equal(cache.get(geometry), first);
    cache.get(geometry);
    assert.deepEqual(writes, [[0, 36, true]], 'old wall still drawn or written twice');
    assert.equal(geometry.index.updateRanges.length, 0);
    assert.ok(original.slice(0, 36).every(n => n === 0));
    assert.ok(original.slice(36).every(n => n >= 24));
    assert.equal(scene.children[1].geometry.index.count, 5 * 36);
    assert.deepEqual(geometry.drawRange, {start: 36, count: 36});
    carving.sync(log);
    assert.equal(w.cuts.length, 1);
    const remnant = scene.children[1];
    log.push([...log[0]]);
    carving.sync(log);
    assert.equal(scene.children[1], remnant, 'a strike through empty space rebuilt a surviving patch');
    log.push([3, 0, 0, 5, 2, 2, -1, 2]);
    carving.sync(log);
    assert.equal(geometry.drawRange.count, 0, 'spent batch still submitted to the shadow and colour passes');
    assert.equal(scene.children[1], remnant, 'removing an intact neighbour reuploaded an unrelated patch');
    assert.ok(original.every(n => n === 0));
    assert.equal(carving.surface(4, 1, 0), 0);
    log.push([0, 0, 0, 2, 2, 2, -1, 2]);
    carving.sync(log);
    assert.equal(scene.children.length, 1);
    scene.traverse(m => m.geometry?.dispose());
    cache.dispose();
    assert.equal(destroyed, 2, 'retired WebGPU vertices or indices leaked');
    material.dispose();
}
function severedChassis() {
    const world = createMatch({index: 2}).world;
    const scene = new Scene(), material = new MeshBasicMaterial();
    const cut = world.carving = excavation(world, Batch);
    const body = new Batch(null, cut), trim = new Batch(null, cut);
    const lorry = world.street.find(o => o.model === 'lorry');
    const {x, z, owner} = lorry;
    streetscape(lorry, 2, body, trim);
    body.finish(scene, material);
    trim.finish(scene, material);
    function highest() {
        let peak = -Infinity;
        for (const mesh of scene.children) {
            const {index, attributes: {position}} = mesh.geometry;
            for (let i = 0; i < index.count; i += 3) {
                if (index.getX(i) === index.getX(i + 1)) continue;
                for (let j = 0; j < 3; j++) peak = Math.max(peak, position.getY(index.getX(i + j)));
            }
        }
        return peak;
    }
    assert.ok(highest() > 1.5);
    // Keep the tyre contact patches. The high frame and rail ends must go with the chassis.
    const slice = [x - 4, 0.07, z - 3, x + 4, 0.34, z + 3, world.walls[owner].serial, FRACTURE];
    cut.sync([slice]);
    const remaining = highest();
    assert.ok(remaining > 0 && remaining < 0.071, 'unsupported lorry trim at ' + remaining);
    scene.traverse(m => m.geometry?.dispose());
    material.dispose();
}

function streetDamage() {
    const g = createMatch({index: 0, mode: 'panzerfaust'}), w = g.world;
    const view = createMatch({index: 0, mode: g.mode}).world;
    const scene = new Scene(), material = new MeshBasicMaterial(), history = {};
    const cut = view.carving = excavation(view, Batch);
    const render = highGround(view, scene, material, material, [], null, history);
    const batch = new Batch(null, cut);
    const car = w.street.find(o => o.model === 'car');
    const stall = w.street.find(o => o.model === 'stall');
    for (const o of [car, stall]) streetscape(o, 0, batch, batch);
    batch.finish(scene, material);
    const {x, z} = car;
    const ray = (world, u, y) => trace(world, x + u, y, z + 2, 0, 0, -1, 4);
    const hit = (x, y, z) => {
        g.time++;
        blast(g, {owner: 0, team: 0, kind: 'launcher', x, y, z});
        const s = snapshot(g);
        cut.sync(s.cuts, s.events);
        render(s, g.time + .2, s.events, false);
        assert.equal(view.cuts.length, w.cuts.length);
        for (const id of [...car.sections, ...stall.sections])
            assert.deepEqual(view.walls[id].solids, w.walls[id].solids, 'collision replay diverged');
        return history.showers.at(-1).stones;
    };
    const strike = () => hit(x + .7, 1.04, z + 1.05);
    const farSide = ray(w, -1.2, .9);
    assert.ok(ray(w, .4, 1.34) < 2);
    const metal = strike();
    assert.ok(metal.some(b => b.material === 'metal'));
    assert.ok(metal.some(b => b.path.length > 1 && b.path.at(-1).resting));
    assert.equal(ray(w, .4, 1.34), 4, 'the struck end should be open');
    assert.equal(ray(w, -1.2, .9), farSide, 'undamaged side vanished');
    assert.ok(!w.debris.length && !clear(w, x + .65, z));
    strike();
    assert.equal(ray(w, -1.2, .9), 4);
    assert.ok(ray(w, -1.2, .3) < 2 && w.debris.length === 1, 'wreck lost low cover or fire');
    g.actors[0].way = [1];
    strike();
    assert.ok(clear(w, x + .65, z) && clear(view, x + .65, z));
    assert.equal(g.actors[0].way, null, 'opening did not invalidate routes');
    assert.equal(w.debris.length, 1, 'wreck ignited more than once');
    assert.ok(!stall.stress);
    const wood = hit(stall.x, .6, stall.z + .9);
    assert.ok(wood.some(b => b.material === 'wood'));
    const root = w.walls[stall.owner];
    assert.ok(root.pending && !root.gone && root.solids.length);
    assert.ok(stall.sections.slice(1).every(id => !w.walls[id].solids.length));
    g.time += .28;
    equipmentTick(g, .01);
    assert.ok(root.gone, 'destroyed stall still blocks movement');
    const ground = {x: -55, y: 0, z: 0, kind: 'launcher'};
    breach(w, ground);
    const last = w.cuts.length;
    assert.ok(streetHeight(w, -55, 0) < 0);
    breach(w, ground);
    assert.equal(w.cuts.length, last, 'identical floor contacts grew the cut log');
    scene.traverse(m => {
        m.geometry?.dispose();
        if (m.isInstancedMesh) {
            m.material.dispose();
            m.dispose();
        }
    });
    material.dispose();
}

function impacts() {
    const g = createMatch({index: 0}), view = createMatch({index: 0}).world;
    const scene = new Scene(), material = new MeshBasicMaterial(), history = {};
    const render = highGround(view, scene, material, material, [], null, history);
    const cut = view.carving = excavation(view, Batch);
    const pavement = new Batch(null, cut);
    pavement.box(-55, .035, 0, 3, .07, 3, 0x888888);
    pavement.finish(scene, material);
    const drops = scene.getObjectByName('Blood droplets');
    const pools = scene.getObjectByName('Blood pools');
    const rubble = scene.getObjectByName('Masonry fragments');
    const [player, victim] = g.actors;
    Object.assign(player, {x: -56, z: 0, yaw: 0, pitch: 0});
    Object.assign(victim, {x: -55, z: 0, yaw: Math.PI, shield: 0, hp: 1});
    fire(g, player);
    const s = snapshot(g), a = s.actors[1];
    assert.equal(a.hp, 0);
    render(s, .09, s.events, false);
    assert.ok(drops.count && !pools.count, 'blood must start at the hit, not the floor');
    render(s, .16, [], false, true);
    assert.equal(drops.count, 0);
    render(s, 1, [], false);
    const early = pools.count;
    render(s, 1.07, [{ type: 'blast', time: 1.04, x: a.x - 1, y: 0, z: a.z,
        strikes: [{ id: a.id, x: a.x, y: 1, z: a.z, fragment: 3 }] }], false);
    assert.ok(drops.count > 60);
    render(s, 1.09, [], false, true);
    assert.equal(drops.count, 0);
    render(s, 4, [], false);
    assert.ok(early > 0 && pools.count > early);
    for (let i = 0; i < pools.count; i++) {
        const height = pools.instanceMatrix.array[16 * i + 13];
        assert.ok(height > .07 && height < .09, 'pool hidden by pavement');
    }
    const version = pools.instanceMatrix.version;
    render(s, 9, [], false);
    assert.equal(pools.instanceMatrix.version, version, 'settled pool changed');
    const regular = pools.count;
    a.fall.overrun = { at: 9, dx: 1, dz: 0, side: -1 };
    const contact = { ...a.fall.overrun, type: 'overrun', time: 9, x: a.x, y: a.y, z: a.z, id: 1 };
    render(s, 9.13, [contact], false);
    assert.ok(drops.count > 115, 'missing follow-through from the track');
    render(s, 9.98, [], false);
    assert.ok(pools.count > regular && !drops.count);
    delete a.fall.overrun;
    a.hp = 60;
    render(s, 10, [], false);
    assert.equal(pools.count, 0, 'pool survived a revival');
    const house = view.structures.find(b => !b.tower);
    const deck = view.decks[0];
    for (const [x, y, z] of [[house.x, house.levels[1], house.z], [deck.start + 3, 1.6, deck.z]]) {
        Object.assign(a, {x, y, z, hp: 0, hit: 11, life: a.life + 1});
        render(s, 14, [], false);
        assert.ok(pools.count > 0);
        for (let i = 0; i < pools.count; i++) {
            const m = pools.instanceMatrix.array;
            const floor = x === house.x ? y : (m[16 * i + 12] - deck.start) * 3.2 / 6;
            assert.ok(Math.abs(m[16 * i + 13] - floor) < .02, 'stain above or below the floor');
        }
    }
    const batch = new Batch(null, cut);
    batch.box(-52.25, 3.5, -12, 5.5, 7, .42, 0x915c35);
    batch.finish(scene, material);
    g.time = 16;
    blast(g, {owner: 0, team: 0, kind: 'launcher', x: -51.4, y: 1.15, z: -11.65});
    const hit = snapshot(g);
    cut.sync(hit.cuts, hit.events);
    render(hit, 16.25, hit.events, false);
    assert.ok(rubble.count > 100 && rubble.count <= 236);
    assert.ok(history.showers[0].stones.every(stone => stone.color === 0x915c35));
    const rocks = history.showers[0].stones;
    assert.ok(rocks.some(b => b.cursor && b.cursor.t < 0.5), 'all debris traced to expiry on impact');
    // Compare the same late sample reached in small steps and in one jump.
    // The alternate renderer has its own independent contact cursors.
    const stepped = new Scene(), replayHistory = { showers: structuredClone(history.showers) };
    const advance = highGround(view, stepped, material, material, [], null, replayHistory);
    for (let frame = 1; frame <= 45; frame++) advance(hit, 16.25 + frame / 60, [], false);
    const sampled = stepped.getObjectByName('Masonry fragments');
    const switched = new Scene();
    const update = highGround(view, switched, material, material, [], null, history);
    update(hit, 16.25, [], false);
    assert.equal(switched.getObjectByName('Masonry fragments').count, rubble.count);
    switched.traverse(m => {
        m.geometry?.dispose();
        if (m.isInstancedMesh) {
            m.material.dispose();
            m.dispose();
        }
    });
    const poses = rubble.instanceMatrix.array.slice();
    render(hit, 16.54, [], false);
    assert.notDeepEqual(poses, rubble.instanceMatrix.array);
    render(hit, 17, [], false);
    assert.equal(rubble.count, sampled.count);
    assert.deepEqual(rubble.instanceMatrix.array.slice(0, rubble.count * 16),
        sampled.instanceMatrix.array.slice(0, sampled.count * 16));
    assert.deepEqual(rocks.map(b => b.path), replayHistory.showers[0].stones.map(b => b.path));
    stepped.traverse(m => {
        m.geometry?.dispose();
        if (m.isInstancedMesh) {
            m.material.dispose();
            m.dispose();
        }
    });
    render(hit, 18.2, [], false);
    assert.equal(rubble.count, 0);
    g.time = 19;
    blast(g, {owner: 0, team: 0, kind: 'launcher', x: -51.4, y: 1.15, z: -11.65});
    const repeat = snapshot(g);
    cut.sync(repeat.cuts, repeat.events);
    render(repeat, 19.2, repeat.events, false);
    assert.equal(rubble.count, 0, 'empty opening shed new material');
    const slab = deck.walkway;
    Object.assign(a, { x: slab.x, z: slab.z, y: 3.2, hp: 0, hit: 20, life: a.life + 1 });
    render(s, 24, [], false);
    assert.ok(pools.count > 0, 'missing stain on walkway');
    cut.sync([...view.cuts, [slab.x0, 2.9, slab.z0, slab.x1, 3.3, slab.z1, slab.serial, 2]], []);
    render(s, 24.5, [], false);
    assert.equal(pools.count, 0, 'stain floated after support loss');
    render(s, 0, [], true);
    assert.equal(pools.count + drops.count + rubble.count, 0);
    scene.traverse(m => {
        m.geometry?.dispose();
        m.material?.dispose();
        if (m.isInstancedMesh) m.dispose();
    });
}

function cathedralVisit() {
    const { world: w } = createMatch({ index: 0 });
    const c = w.cathedral, lift = c.tower.lift;
    assert.ok(c && w.access.includes(lift) && w.structures.includes(c.tower));
    assert.deepEqual(lift.levels, [c.top]);
    assert.ok(c.top > c.eaves && c.top >= 15);
    assert.ok(c.pews.length >= 10 && c.piers.length >= 6 && c.windows.length >= 12);
    assert.ok(!w.rooms.some((r) => r.block === w.site.cathedral));
    for (const b of [...c.pews, ...c.piers, c.altar, c.organ]) assert.ok(!clear(w, b.x, b.z));
    for (const side of [-1, 1]) {
        for (let d = 0; d < c.end + 1; d += 0.125) {
            assert.ok(clear(w, c.x, c.z + side * d), 'blocked nave');
            if (d < c.half + 1) assert.ok(clear(w, c.x + side * d, c.z), 'blocked transept');
        }
    }
    assert.ok(trace(w, c.x, 0.5, c.z, 0, 1, 0, 20) > 10, 'house ceiling inside nave');
    for (let i = 0; i <= 80; i++) {
        const d = i / 80;
        assert.ok(clear(w, lift.x, lift.z, d * c.top), 'obstruction in ladder shaft');
        assert.ok(clear(w, c.x + d * (lift.x - c.x), lift.z), 'blocked ladder approach');
    }
    const parts = [], lights = [], lamps = [];
    cathedralView(c, (...b) => parts.push(b), (...b) => {
        lights.push(b);
        return b;
    }, lamps);
    const sconces = lights.filter(b => b.bulb);
    assert.equal(sconces.length, 8);
    assert.equal(sconces.filter(b => lamps.includes(b.bulb.source)).length, 4);
    assert.ok(lights.length && lamps.length);
    const strips = lights.filter(b => Math.abs(b[1] - (c.top - 3.17)) < 0.001 && b[4] > 2.5);
    assert.equal(strips.length, 2 * 4 * 3 * 3);
    for (const b of strips) {
        const red = b[6] >> 16, blue = b[6] & 255;
        assert.ok(blue >= red && blue - red < 30 && blue < 235, 'saturated or glaring tower glass');
    }
    for (const [x, y, z, width, height, depth, color] of [...parts, ...lights]) {
        assert.ok([x, y, z, width, height, depth, color].every(Number.isFinite));
        assert.ok(Math.min(width, height, depth) > 0);
        if (y + height / 2 < 0.1 || y - height / 2 > c.top + 1.77) continue;
        assert.ok(Math.abs(x - lift.x) >= width / 2 + 0.38 || Math.abs(z - lift.z) >= depth / 2 + 0.38,
            'rendered obstruction in ladder shaft');
    }
    // A broken rose panel opens on both faces without taking the next one with it.
    const pane = c.windows.find((p) => p.id === 0);
    const x = pane.x + 0.16, y = pane.y + 0.13;
    const ray = (u, hit) => trace(w, u, y, pane.z + 1, 0, 0, -1, 2, hit);
    const scene = new Scene();
    const mirror = excavation(createMatch({ index: 0 }).world, Batch, scene);
    for (const state of ['cracked', 'shattered']) {
        const hit = {};
        const distance = ray(x, hit);
        assert.equal(chipAt(w, hit.box, { tx: x, ty: y, tz: pane.z + 1 - distance }, 2, 1), state);
        mirror.sync(w.cuts);
        assert.equal(scene.children.length, Number(state === 'cracked'));
    }
    assert.equal(ray(x), 2);
    assert.ok(ray(x + 0.8) < 1);
    for (let index = 1; index < sites.length; index++) assert.equal(createMatch({ index }).world.cathedral, null);
}

function districtDetails(world, boxes) {
    const { site, index } = world, group = { changed: new Map() };
    // Test the actual assembled roof, including all twelve courses on pitched roofs.
    for (const [i, block] of site.blocks.entries()) {
        const height = block[4];
        if (world.homes.includes(i) || i === site.cathedral || damagedFront(world, i, windowRows(height))) continue;
        const frame = world.frames[i];
        const roof = boxes.filter(b => b.frame === frame && b[4] > height).map(box => ({ box, group }));
        assert.ok(roof.length);
        assert.equal(looseTrim(frame, roof).size, 0, site.name + ' unsupported roof detail on block ' + i);
        assert.equal(looseTrim({ parts: [] }, roof).size, roof.length, 'roof trim supported itself after collapse');
    }
    const pins = new Set(boxes.map(b => b.mount).filter(Boolean));
    assert.ok(pins.size > world.rooms.length, site.name + ' missing wall fittings');
    for (const [x, y, z] of pins) {
        assert.ok(world.walls.some(a => a.x0 <= x && x <= a.x1 && a.z0 <= z && z <= a.z1 &&
            a.y <= y && y <= a.y + a.h), site.name + ' unsupported wall fitting at ' + [x, y, z]);
    }
    const skyline = [];
    outskirts((x, y, z, w, h, d, colour) => {
        assert.ok([x, y, z, w, h, d, colour].every(Number.isFinite) && Math.min(w, h, d) > 0);
        assert.ok(Math.abs(z) - d / 2 > 39, 'backdrop in the destructible street grid');
        skyline.push({ group, box: [x - w / 2, y - h / 2, z - d / 2, x + w / 2, y + h / 2, z + d / 2] });
    }, index, site);
    assert.ok(skyline.length > 0 && skyline.length < 250, site.name + ' skyline budget');
    assert.equal(looseTrim({ parts: [] }, skyline).size, 0, site.name + ' disconnected skyline');
    for (const rich of [false, true]) {
        let count = 0;
        ridges((x, y, z, w, h, d) => {
            assert.ok(Math.abs(x) - w / 2 >= 60 || Math.abs(z) - d / 2 >= 39,
                site.name + ' ridge inside the perimeter at ' + [x, y, z]);
            count++;
        }, index, rich);
        assert.ok(count >= 64 * (rich ? 13 : 7));
    }
}

function furnishedRooms() {
    const studies = new Set();
    for (let index = 0; index < sites.length; index++) {
        const { world: w } = createMatch({ index });
        assert.equal(w.rooms.length + Number(!!w.cathedral), w.site.blocks.length + 6);
        let tableaux = 0;
        for (const room of w.rooms) {
            const [x, z, width, depth] = w.site.blocks[room.block];
            assert.ok(room.pieces.length >= 4);
            for (const p of room.pieces) {
                assert.equal(clear(w, p.x, p.z, room.y, 0.1), false, p.kind + ' lacks collision');
                if (!room.floor) {
                    assert.ok(Math.abs(x - p.x) >= 1.5 + (p.axis ? p.d : p.w) / 2);
                    assert.ok(Math.abs(z - p.z) >= 1.5 + (p.axis ? p.w : p.d) / 2);
                }
            }
            if (room.floor) {
                const s = w.structures.find((b) => b.x === x && b.z === z);
                const y = s.levels[room.floor - 1];
                for (const axis of [0, 1])
                    for (const side of [-1, 1])
                        for (const k of [-1, 1]) {
                            const tx = x + (axis ? side * (width / 2 - 0.62) : k * width * 0.22);
                            const tz = z + (axis ? k * depth * 0.22 : side * (depth / 2 - 0.62));
                            const ax = s.lift.x - 1.29,
                                az = s.lift.z - (axis && side > 0 ? 1.29 : 0);
                            for (let step = 0; step <= 40; step++) {
                                const t = step / 40;
                                assert.ok(clear(w, ax + t * (tx - ax), az + t * (tz - az), y), 'window access blocked');
                            }
                        }
            }
            let parts = 0;
            civilian(index, room, () => parts++);
            if (parts) {
                assert.equal(room.floor, 0);
                assert.ok(parts > 20);
                tableaux++;
            }
            const [painting, poster] = room.prints;
            assert.ok(painting.painting && !poster.painting);
            studies.add(painting.id);
            for (const p of room.prints) {
                assert.ok(p.w > 0.6);
                for (const pane of w.facadeGlass.values()) {
                    if (pane.wall.block !== room.block || pane.axis !== (p.axis ? 0 : 2) ||
                        pane.normal !== -p.face || pane.bounds[1] > p.y + p.h / 2) continue;
                    assert.ok(Math.abs((p.axis ? p.z : p.x) - pane.mid) > p.w / 2 + 0.66,
                        'wall art obscures glass');
                }
                const nx = p.axis ? p.face : 0,
                    nz = p.axis ? 0 : p.face;
                for (const k of [-0.5, 0.5]) {
                    const px = p.x + (p.axis ? 0 : k * p.w);
                    const pz = p.z + (p.axis ? k * p.w : 0);
                    const backing = trace(w, px, p.y, pz, -nx, 0, -nz, 1);
                    assert.ok(backing > 0 && backing < 0.1, 'print across a window or doorway');
                }
            }
            const boxes = [];
            furnishings(
                { ...w, rooms: [room] },
                (...b) => boxes.push(b),
                (...b) => boxes.push(b),
            );
            assert.ok(boxes.every((b) => b.slice(0, 7).every(Number.isFinite) && Math.min(...b.slice(3, 6)) > 0));
            const p = painting;
            const back = boxes.find(([x, y, z]) => Math.abs(y - p.y) < 0.0001 && Math.hypot(x - p.x, z - p.z) < 0.05);
            assert.ok(back);
            const clearance = p.face * (p.axis ? p.x - back[0] : p.z - back[2]) - back[p.axis ? 3 : 5] / 2;
            assert.ok(clearance > 0 && clearance < 0.01, 'frame covers the painting');
        }
        assert.equal(tableaux, 2);
    }
    assert.equal(studies.size, 6);
}

function firingEffects() {
    const overlay = new Scene(),
        lamp = new PointLight();
    const fx = muzzleEffects(overlay);
    const tools = handTools(overlay),
        camera = new PerspectiveCamera();
    const rig = armory(JSON.parse(readFileSync('ui/3d/voxel-territory/kit.json')));
    const first = rig.soldier(0, 0, 0, true),
        bot = rig.soldier(0, 0, 0);
    const g = createMatch({ index: 3, role: 0 });
    g.time = 5;
    fire(g, g.actors[0]);
    const s = snapshot(g),
        p = s.actors[0];
    const shot = s.events.find((e) => e.type === 'shot');
    assert.ok(shot);
    const core = overlay.getObjectByName('vt-flash-core');
    const remote = fx.world.getObjectByName('vt-flash-core');
    const smoke = overlay.getObjectByName('vt-flash-haze');
    function frame(events, local, reduced = false, model = local ? first : bot) {
        lamp.intensity = 0;
        fx.begin(s, events, reduced);
        const a = fx.present(p);
        model.update(
            a,
            s.time,
            false,
            () => 0,
            () => true,
            reduced,
        );
        const node = (local && tools(a, s.time, 0, reduced)) || model.prop;
        fx.draw(a, node, camera, local ? lamp : null);
        fx.finish();
        return node;
    }
    frame([], true);
    assert.equal(core.visible, false, 'a pose alone replayed a flash');
    frame([shot], true);
    assert.ok(core.visible && lamp.intensity > 0 && !remote.visible);
    s.time += 0.025;
    frame([], false);
    assert.ok(!core.visible && remote.visible, 'switching camera duplicated a flash');
    s.time += 0.065;
    frame([], true);
    assert.ok(!core.visible && smoke.visible && lamp.intensity === 0);
    s.time += 0.3;
    frame([], true);
    assert.ok(!smoke.visible && !core.visible);
    for (const slot of [2, 3, 5, 6])
        for (const local of [false, true]) {
            s.time++;
            p.slot = slot === 5 ? 3 : slot;
            const event = {
                ...shot,
                slot,
                time: s.time,
                type: slot < 5 ? 'shot' : 'launch',
                code: slot === 5 ? 'launcher' : slot === 6 ? 'mortar' : '',
            };
            const node = frame([event], local);
            const cells = local ? core : remote;
            assert.ok(cells.visible && cells.count >= 3);
            assert.equal(p.slot, slot === 5 ? 3 : slot, 'changed the selected slot');
            const matrix = new Matrix4();
            cells.getMatrixAt(0, matrix);
            const point = node.worldToLocal(new Vector3().setFromMatrixPosition(matrix));
            assert.ok(
                point.z < node.geometry.boundingBox.min.z && Math.hypot(point.x, point.y) < 0.06,
                'detached flash',
            );
            frame([event], local, true);
            assert.ok(!remote.visible && !core.visible && !smoke.visible && !lamp.intensity);
        }
    frame([{ ...shot, time: s.time, type: 'swing' }], true);
    assert.ok(!core.visible && !smoke.visible);
    // The scout's animation pivot groups the opaque receiver and scope glass.
    // Exercise both the spectator and hand paths across weapon changes.
    p.role = 4;
    for (const local of [false, true]) {
        const scout = rig.soldier(0, p.role, 0, local);
        const { prop } = scout;
        const glass = prop.getObjectByName('Scope glass');
        const receiver = prop.children.find(part => part !== glass);
        assert.ok(glass && receiver?.isMesh);
        // The lens may precede the barrel in draw order.
        prop.children.reverse();
        for (const slot of [3, 2, 3]) {
            p.slot = slot;
            s.time++;
            const node = frame([{ ...shot, slot, time: s.time }], local, false, scout);
            const mesh = node === prop ? receiver : node;
            const cells = local ? core : remote;
            assert.ok(cells.visible && cells.count > 0);
            const matrix = new Matrix4();
            cells.getMatrixAt(0, matrix);
            const point = mesh.worldToLocal(new Vector3().setFromMatrixPosition(matrix));
            mesh.geometry.computeBoundingBox();
            assert.ok(point.z < mesh.geometry.boundingBox.min.z && Math.hypot(point.x, point.y) < 0.06,
                'scout flash detached from active barrel');
        }
    }
    s.time++;
    fx.begin(s, [{ ...shot, slot: 3, time: s.time }], false);
    fx.draw(p, new Scene(), camera);
    fx.finish();
    assert.ok(!remote.visible && !core.visible, 'missing weapon emitted a flash');
    rig.dispose();
    for (const group of [fx.world, overlay])
        group.traverse((m) => {
            m.geometry?.dispose();
            m.material?.dispose();
            if (m.isInstancedMesh) m.dispose();
        });
}

function concussion() {
    const w = createMatch({ index: 6 }).world;
    const [x, z] = w.site.blocks[w.homes[0]];
    const eye = { x, y: 0, z, yaw: 0, pitch: 0 };
    const frame = { player: 0, actors: [eye], time: 2, leg: 0 };
    const shot = { type: 'blast', x: x + 6, y: 1, z, time: 2, code: 'launcher' };
    const pulse = cameraPulse();
    const near = pulse(frame, [shot], false);
    const far = cameraPulse()(frame, [{ ...shot, x: x + 17 }], false);
    assert.ok(near.pitch > far.pitch && far.pitch > 0 && near.roll && near.yaw);
    assert.deepEqual(pulse(frame, [shot, shot], false), near, 'blasts accumulated');
    assert.equal(pulse({ ...frame, time: 2.55 }, [], false), null);
    assert.equal(pulse(frame, [shot], true), null);
    for (const code of ['support', 'mortar']) {
        const rapid = cameraPulse();
        const impact = { ...shot, code };
        const a = rapid(frame, [impact], false);
        assert.ok(a.yaw > near.yaw);
        const b = rapid({ ...frame, time: 2.045 }, [], false);
        const c = rapid({ ...frame, time: 2.09 }, [], false);
        assert.ok(b.yaw < 0 && c.yaw > 0 && c.yaw < a.yaw, 'short damped oscillation');
        assert.equal(rapid({ ...frame, time: 2.39 }, [], false), null);
        assert.equal(rapid(frame, [impact], true), null);
        assert.equal(rapid(frame, [{ ...impact, x: x + 45 }], false), null);
    }
    assert.deepEqual([eye.pitch, eye.yaw], [0, 0]);
    assert.equal(pulse(frame, [{ ...shot, x: x + 45 }], false), null);
    const history = {}, rendered = [];
    const draw = fallingPlaster(w, history, (_, x, y, z, size) => rendered.push({ x, y, z, size }), {}, true);
    draw(frame, 2, [{ ...shot, code: 'grenade' }], false);
    assert.equal(history.plaster.length, 0);
    draw(frame, 2, [shot], false);
    const ceiling = history.plaster.find(b => b.y < 3.2);
    assert.ok(ceiling && history.plaster.length <= 180);
    const slab = w.walls[ceiling.slab];
    assert.equal(slab.kind, 'landing');
    slab.solids = [];
    draw(frame, 2.23, [], false);
    assert.ok(!history.plaster.some(b => b.slab === ceiling.slab));
    assert.ok(rendered.length > 0 && rendered.every(b => b.size < 0.08 && b.y > 0));
    draw(frame, 5, [], false);
    assert.equal(history.plaster.length, 0);
    draw(frame, 6, [{ ...shot, time: 6 }], true);
    assert.equal(history.plaster.length, 0);
}

export async function checkPresentation() {
    checkRetention();
    checkBullets();
    concussion();
    checkInstruments();
    checkCollapse();
    await adapters();
    indirectLight(gpuLight());
    indirectLight(lens({ getContext: () => ({ getInternalformatParameter: () => [] }) }));
    cathedralVisit();
    furnishedRooms();
    firingEffects();
    impacts();
    streetDamage();
    severedChassis();
    cameras();
    observerFlight();
    smokePressure();
    meshCuts();
    tunnelDamage();
    graphics();
    facades();
    newsprint();
    architecture();
    districtFires();
    treatmentPose();
    checkCasualties();
    checkClosingScene();
    falls();
    recoveries();
    checkCrawling();
    locomotion();
    climbing();
    checkContact();
    effects();
    checkScars();
    textureTransfers();
    smokeStains();
    smokeScreens();
    await sound();
}
