import assert from 'node:assert/strict';
import { MeshBasicMaterial, MeshLambertMaterial, PointLight, Scene } from 'three';
import { bulbs, takeRotation } from '../ui/js/desktop/apps/voxel-territory/audio-takes.js';
import { postReceiver } from '../ui/js/desktop/apps/voxel-territory/post-radio.js';
import { bulb, fixtureDamage } from '../ui/js/desktop/apps/voxel-territory/lamp-damage.js';
import { makeWorld } from '../ui/js/desktop/apps/voxel-territory/world.js';
import { sites } from '../ui/js/desktop/apps/voxel-territory/maps.js';
import { Batch, town } from '../ui/js/desktop/apps/voxel-territory/scenery.js';
import { excavation } from '../ui/js/desktop/apps/voxel-territory/excavation.js';
import { FALL } from '../ui/js/desktop/apps/voxel-territory/erosion.js';
import { highGround } from '../ui/js/desktop/apps/voxel-territory/landview.js';
import { undergroundView } from '../ui/js/desktop/apps/voxel-territory/underground.js';
import { bounceGrid } from '../ui/js/desktop/apps/voxel-territory/radiance.js';

async function rangeAndCancellation() {
    const param = () => ({ value: 0, setTargetAtTime(v) { this.value = v; }, cancelScheduledValues() {} });
    const output = {}, started = [], stopped = [];
    let release, requests = 0;
    const levels = [], sources = [];
    const pan = param();
    const context = {
        currentTime: 9,
        createGain() {
            const gain = param();
            levels.push(gain);
            return { gain, connect: () => output, disconnect() {} };
        },
        createStereoPanner: () => ({ pan, connect: node => node, disconnect() {} }),
        createBufferSource: () => ({
            connect() {}, disconnect() {},
            start(at, offset) { sources.push(this); started.push([this.loop, offset]); },
            stop(at) { stopped.push(at); },
        }),
    };
    let expected = 'foley/post-radio';
    const receiver = postReceiver(context, output, id => {
        assert.equal(id, expected);
        requests++;
        return new Promise(resolve => { release = resolve; });
    });
    const state = { time: 23, mode: 'campaign', winner: -1, post: { x: 0, y: 0, z: 0, owner: -1 } };
    const ear = { x: 0, y: 1.18, z: 4, yaw: 0 };
    state.camera = ear;
    const tick = () => receiver.update(state, ear);
    tick();
    assert.equal(requests, 0);
    ear.z = 3.99;
    tick();
    tick();
    assert.equal(requests, 1);
    ear.z = 5;
    tick();
    release({ duration: 10 });
    await Promise.resolve();
    assert.deepEqual(started, [], 'late decode started outside the audible radius');
    ear.z = 1;
    tick();
    release({ duration: 10 });
    await Promise.resolve();
    assert.deepEqual(started, [[true, 3]]);
    const gain = levels[0], close = gain.value;
    assert.ok(close >= 1 && pan.value < 0);
    ear.z = 2.55;
    tick();
    assert.ok(gain.value >= 0.8 && gain.value < close, 'static buried by the outdoor ambience');
    ear.z = 3.99;
    tick();
    assert.ok(gain.value > 0 && gain.value < 0.001, 'hard edge at four metres');
    ear.z = -3;
    tick();
    assert.ok(pan.value > 0 && gain.value < close);
    ear.y += 4;
    tick();
    assert.equal(stopped.length, 1, 'flying above the set');
    ear.y = 0;
    ear.z = 0;
    state.camera = null;
    for (const mode of ['survival', 'panzerfaust']) {
        state.mode = mode;
        tick();
    }
    assert.equal(started.length, 1);
    state.mode = 'campaign';
    state.post.owner = 1;
    tick();
    tick();
    assert.equal(gain.value, 0, 'old receiver faded back up during a camera change');
    sources[0].onended();
    assert.ok(levels[1].value > 0);
    receiver.stop();
    receiver.stop();
    assert.equal(started.length, 2);
    assert.equal(stopped.length, 2);
    state.post = null;
    state.mode = 'survival';
    state.camera = ear;
    state.time = 68.5;
    const set = { x: 0, y: 0, z: 0 }, radios = new Map([[set, []]]);
    const world = { index: 0, carving: { radios } };
    const listen = () => receiver.update(state, ear, world);
    expected = 'music/valve-tripoli';
    ear.y = 3;
    listen();
    assert.equal(requests, 2, 'a receiver three metres below the camera was decoded');
    ear.y = 0;
    ear.z = -1;
    listen();
    radios.clear();
    listen();
    release({ duration: 30 });
    await Promise.resolve();
    assert.equal(started.length, 2, 'a destroyed receiver started after decode');
    radios.set(set, []);
    listen();
    release({ duration: 30 });
    await Promise.resolve();
    assert.deepEqual(started.at(-1), [true, 8.5]);
    assert.ok(pan.value > 0 && levels.at(-1).value > 0.5);
    ear.z = 2.99;
    listen();
    assert.ok(pan.value < 0 && levels.at(-1).value < 0.001 && levels.at(-1).value > 0);
    ear.z = 3;
    listen();
    assert.equal(stopped.length, 3);
    state.camera = null;
    ear.y = -1.53;
    ear.z = 1;
    state.time += 2;
    listen();
    assert.deepEqual(started.at(-1), [true, 10.5]);
    for (const [site, station] of ['tripoli', 'tripoli', 'tripoli', 'rhein', 'rhein', 'alpen', 'alpen'].entries()) {
        world.index = site;
        const change = expected !== 'music/valve-' + station;
        expected = 'music/valve-' + station;
        const before = requests;
        listen();
        assert.equal(requests - before, Number(change));
        if (change) {
            release({ duration: 30 });
            await Promise.resolve();
        }
    }
    radios.clear();
    listen();
    assert.equal(stopped.length, started.length, 'the last destroyed set is still playing');
    const next = takeRotation(bulbs);
    let last;
    for (let i = 0; i < 10; i++) {
        const batch = Array.from({ length: 5 }, next);
        assert.equal(new Set(batch).size, 5);
        assert.notEqual(batch[0], last);
        last = batch.at(-1);
    }
}

function fixtures() {
    const history = {};
    function build(saved, bounce) {
        const w = makeWorld(0), scene = new Scene(), light = new MeshBasicMaterial();
        w.carving = excavation(w, Batch, scene, new MeshLambertMaterial());
        w.lights = [];
        const b = new Batch(null, w.carving);
        for (const x of [0, 4]) bulb(b.box(x, 2.5, 0, 0.4, 0.25, 0.4, 0xffd697), [x, 2.4, 0], w.lights);
        b.finish(scene, light, false);
        const first = [...w.carving.bulbs][0];
        return { w, first, update: fixtureDamage(w, saved, bounce) };
    }
    const grid = bounceGrid();
    grid.paint(0, 2.5, 0, 0.4, 0.25, 0.4, 0xffd697, 1, true);
    const texture = grid.bake(new Uint8Array(0), true);
    const version = texture.version;
    const { w, first, update } = build(history, texture);
    const shot = { type: 'shot', time: 1, x: -7, ey: 2.5, z: 0, tx: -0.5, ty: 2.5, tz: 0 };
    const cues = [];
    update([shot, { ...shot, ey: 2, ty: 2, tx: 1 }], false, cues);
    assert.equal(cues.length, 0, 'shot behind cover or below the glass');
    shot.tx = 1;
    update([shot, shot], false, cues);
    assert.deepEqual(cues.map(c => c.type), ['bulb']);
    assert.equal(first.group.mesh.geometry.drawRange.start, 36);
    assert.ok(first.group.patches.length, 'missing broken rim');
    assert.ok(texture.version > version, 'indirect emission remained');
    assert.deepEqual(w.lights, [[4, 2.4, 0]]);
    const replay = build(history);
    assert.deepEqual(replay.w.lights, w.lights);
    replay.update([shot], false, cues);
    assert.equal(cues.length, 1, 'quality switch replayed sound');
    const blast = { type: 'blast', time: 2, x: 4, y: 2.4, z: 3.3, code: 'grenade' };
    update([blast, { ...blast, code: 'smoke', z: 0 }], false, cues);
    assert.equal(cues.length, 1);
    const wall = w.box(4, 1.2, 1, 0.4, 4, 'wall');
    blast.z = 2;
    update([blast], false, cues);
    assert.equal(cues.length, 1, 'blast through wall');
    wall.gone = true;
    update([blast, blast], false, cues);
    assert.equal(cues.length, 2);
    assert.equal(w.lights.length, 0);
    assert.equal(build({}).w.lights.length, 2, 'new round did not restore lamps');
    texture.dispose();
}

function authoredLights() {
    for (const [index] of sites.entries()) {
        const w = makeWorld(index), scene = new Scene(), mat = new MeshLambertMaterial(), light = new MeshBasicMaterial();
        w.carving = excavation(w, Batch, scene, mat);
        w.lights = town(w, scene, mat, light);
        highGround(w, scene, mat, light, w.lights);
        if (w.tunnel) undergroundView(w, scene, mat, light, Array.from({ length: 4 }, () => new PointLight()), Batch);
        const entries = [...w.carving.bulbs], cues = [];
        assert.ok(entries.length > 10, 'missing lamps on ' + sites[index].name);
        assert.ok(!entries.some(e => e.box[6] === 0xff8a30 && e.box[1] > 22), 'chimney heat is not glass');
        const history = {}, update = fixtureDamage(w, history, null);
        const shots = entries.map(({ box: b }) => {
            const x = (b[0] + b[3]) / 2, z = (b[2] + b[5]) / 2;
            return { type: 'shot', time: 5, x, ey: b[1] - 0.01, z, tx: x, ty: b[4], tz: z };
        });
        update(shots, false, cues);
        assert.equal(cues.length, entries.length);
        for (const entry of entries) {
            const src = entry.box.bulb.source;
            if (src) assert.ok(Array.isArray(src) ? !w.lights.includes(src) : src.broken);
        }
        if (index === 4) assert.ok(cues.some(c => c.y < -1), 'no foundry tunnel bulbs');
        const radios = w.carving.radios;
        assert.ok(radios.size >= 2, 'missing sideboard sets on ' + sites[index].name);
        const [[set, parts], [other, remaining]] = radios;
        const original = radios.size;
        assert.equal(parts.length, 14, 'case, top, woven grille, tuning scale, knobs and supporting board');
        const through = { type: 'shot', time: 6, x: set.x - 1, ey: set.y, z: set.z,
            tx: set.x + 1, ty: set.y, tz: set.z };
        update([{ ...through, tx: set.x - 0.5 }, { ...set, type: 'blast', code: 'smoke' }], false, cues);
        assert.ok(radios.has(set), 'a blocked shot or smoke damaged the radio');
        update([through, through], false, cues);
        assert.equal(radios.size, original - 1);
        assert.ok(history.brokenRadios.has(set.key));
        for (const entry of parts) assert.equal(!!entry.empty, !entry.box.radioStand);
        const frame = w.frames.indexOf(remaining[0].box.frame);
        assert.ok(frame >= 0);
        const { x, z } = other, top = remaining.find(e => e.box.radioStand).box[4];
        // Lose only the supporting board, without intersecting the set.
        w.carving.sync([[x - 0.9, top - 0.08, z - 0.9, x + 0.9, top, z + 0.9, -1, FALL, 0, frame]]);
        update([], true, cues);
        assert.ok(!radios.has(other), 'receiver survived loss of support');
        assert.ok(remaining.every(e => e.box.radioStand || e.empty));
        if (index === 0) {
            const rebuilt = makeWorld(index);
            rebuilt.carving = excavation(rebuilt, Batch, scene, mat);
            rebuilt.lights = town(rebuilt, scene, mat, light);
            assert.equal(rebuilt.carving.radios.size, original);
            fixtureDamage(rebuilt, history, null);
            assert.equal(rebuilt.carving.radios.size, radios.size, 'quality switch restored broken receivers');
        }
        scene.traverse(n => n.geometry?.dispose());
        mat.dispose();
        light.dispose();
    }
}

export async function checkFixtures() {
    await rangeAndCancellation();
    fixtures();
    authoredLights();
    console.log('Command post and domestic radio range, regional loops, fixture hits, collapse and replay passed');
}
