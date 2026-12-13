import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Box3, Vector3, Scene, MeshBasicMaterial } from 'three';
import { highGround } from '../ui/js/desktop/apps/voxel-territory/landview.js';
import { sites } from '../ui/js/desktop/apps/voxel-territory/maps.js';
import { AUTO, ULTRA, graphicsControl } from '../ui/js/desktop/apps/voxel-territory/graphics.js';
import { windowRows } from '../ui/js/desktop/apps/voxel-territory/scenery.js';
import { armory } from '../ui/js/desktop/apps/voxel-territory/units.js';
import { createAudio } from '../ui/js/desktop/apps/voxel-territory/audio.js';
import { createMatch, fire, snapshot, ability } from '../ui/js/desktop/apps/voxel-territory/match.js';

function graphics() {
    const controller = graphicsControl(true);
    let time = 0;
    function run(seconds, fps, selected = AUTO, menu = false, device = controller, dpr = 1) {
        for (let i = 0; i < seconds * fps; i++) device.frame(selected, (time += 1 / fps), 1600, 900, dpr, menu);
        return device.status();
    }
    const best = { choice: AUTO, level: ULTRA, scale: 1, fps: 0, ultraAvailable: true };
    assert.deepEqual(run(12, 3, AUTO, true), best, 'menu timing affected play');
    assert.deepEqual(run(8, 60), { ...best, fps: 60 });
    time += 1.4;
    assert.equal(run(3, 60).scale, 1, 'one isolated stall lowered detail');
    assert.equal(run(1, 50).scale, 1, 'short slow section lowered detail');
    controller.suspend();
    time += 50;
    assert.equal(run(0.5, 25).scale, 1, 'pause or warm-up affected quality');
    const trimmed = run(2.7, 51);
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
    assert.equal(run(3, 3, AUTO, true, cpu).level, 0, 'heavy first frame on software renderer');
    assert.equal(run(12, 90, AUTO, false, cpu).scale, 0.73, 'software hint blocks recovery');
    assert.equal(run(2, 20, ULTRA, false, cpu).level, ULTRA, 'software hint overrides a manual choice');
    const fallback = graphicsControl(false);
    assert.equal(run(12, 90, AUTO, false, fallback).level, 2);
    assert.equal(run(2, 60, ULTRA, false, fallback).level, 2);
    assert.equal(controller.status().level, ULTRA, 'controllers shared state');
}

function facades() {
    for (const site of sites) {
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
        assert.ok(end.head.distanceTo(sample(a, 7).head) < 1e-6, 'resting body moves');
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
    const revived = snapshot(game).actors[1];
    assert.equal(revived.fall, null);
    assert.ok(sample(revived, 2).head.y > 1.35);
    assert.equal(root.rotation.x, 0);
    rig.dispose();
}

function effects() {
    // Exercise the real world batches and instance pools without a WebGL context.
    const g = createMatch({ index: 1 }),
        scene = new Scene(),
        material = new MeshBasicMaterial();
    const history = {};
    const render = highGround(g.world, scene, material, material, [], null, history);
    const pools = scene.children.filter((m) => m.isInstancedMesh);
    const count = () => pools.reduce((n, m) => n + m.count, 0);
    const s = snapshot(g);
    const b = g.world.fragile[0];
    const hit = { type: 'shot', surface: b.kind, axis: 0, facing: -1, tx: b.x0, ty: 1, tz: b.z, cover: b.id };
    render(s, 1, [], false);
    const baseline = count();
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
    assert.ok(pools.filter((m) => m.count && m.material.transparent && !m.material.depthWrite).length >= 3);
    const glow = scene.children.find((m) => m.isPointLight && m.intensity > 0);
    assert.ok(glow);
    const peak = glow.intensity;
    render(s, 6.21, [], false, true);
    assert.ok(glow.intensity < peak, 'reduced effects still at full intensity');
    render(s, 7.6, [], false);
    assert.ok(count() > baseline, 'missing smoke');
    const upgraded = new Scene();
    const field = { matter() {} };
    const redraw = highGround(g.world, upgraded, material, material, [], field, history);
    redraw(s, 7.61, [], false);
    assert.ok(upgraded.children.some((m) => m.isInstancedMesh && m.material.isShaderMaterial && m.count),
        'lost active smoke on quality change');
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
    scene.traverse((m) => m.geometry?.dispose());
    material.dispose();
    for (const pool of pools) {
        pool.dispose();
        pool.material.dispose();
    }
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
        update(p, 9, false);
        assert.ok(prop.visible, 'item missing after dismount');
    }
    kit.dispose();
}

// Exercise the real async buffer queue with silent nodes. The game must retain
// personal playback slots even if bot events arrive first in a worker snapshot.
async function sound() {
    const played = [];
    const node = () => ({
        gain: { setTargetAtTime() {} }, frequency: {}, pan: {}, playbackRate: {}, threshold: {}, ratio: {},
        connect(n) { this.next = n; return n; },
        start() { played.push(this); },
        stop() { this.stopped = true; },
    });
    const context = {
        createGain: node, createWaveShaper: node, createBiquadFilter: node,
        createDynamicsCompressor: node, createBufferSource: node, createStereoPanner: node,
        currentTime: 0, destination: {}, state: 'running', async close() {}, decodeAudioData: (data) => data,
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
        const shot = (id) => ({ type: 'shot', id, x: 0, z: 0.42, tx: 20, tz: 2 });
        const events = [...Array.from({ length: 60 }, () => shot(0)), shot(1)];
        audio.consume(events, { actors, player: 1 }, world);
        await new Promise((resolve) => setImmediate(resolve));
        const shots = played.filter((n) => n.buffer === 'foley/shot1.ogg');
        assert.ok(shots.length > 2);
        const own = shots.at(-1).next;
        assert.equal(own.pan.value, 0);
        assert.ok(shots[0].next.pan.value > 0);
        const curve = own.next.next.curve;
        const middle = (curve.length - 1) / 2;
        const localGain = own.next.gain.value * curve[middle + 1] * middle;
        assert.ok(localGain > 2 * shots[0].next.next.gain.value);
        audio.dispose();
        assert.ok(played.every((n) => n.stopped));
    } finally {
        if (previousWindow === undefined) delete globalThis.window;
        else globalThis.window = previousWindow;
        if (previousAudio === undefined) delete globalThis.AudioContext;
        else globalThis.AudioContext = previousAudio;
        globalThis.fetch = previousFetch;
    }
}

export async function checkPresentation() {
    graphics();
    facades();
    falls();
    climbing();
    effects();
    await sound();
}
