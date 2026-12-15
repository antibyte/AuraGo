import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Object3D, Vector3 } from 'three';
import { sites } from '../ui/js/desktop/apps/voxel-territory/maps.js';
import { cell, makeWorld, rebuild, walkCosts, field, nearest } from '../ui/js/desktop/apps/voxel-territory/world.js';
import { detached, stability } from '../ui/js/desktop/apps/voxel-territory/stability.js';
import { bearingPads, bearingPressure } from '../ui/js/desktop/apps/voxel-territory/bearing-load.js';
import { kernel, routeField } from '../ui/js/desktop/apps/voxel-territory/physics.js';
import { bodyFrom, simulate } from '../ui/js/desktop/apps/voxel-territory/dynamics.js';
import { chooseChunks, tumble } from '../ui/js/desktop/apps/voxel-territory/tumbling.js';
import { createMatch, snapshot } from '../ui/js/desktop/apps/voxel-territory/match.js';
import { armory } from '../ui/js/desktop/apps/voxel-territory/units.js';

function navigation() {
    const worlds = sites.map((_, i) => makeWorld(i));
    for (const w of worlds) {
        for (const f of w.frames) {
            assert.equal(stability(f).failed, false, 'unloaded frame ' + w.index + '/' + f.index);
            assert.deepEqual(detached(f), [], 'unsupported initial frame ' + w.index + '/' + f.index);
            // Remove one entire support at a time, including second-floor islands.
            for (const b of f.supports) {
                const state = b.gone;
                b.gone = true;
                assert.deepEqual(detached(f), detached(f, null));
                b.gone = state;
            }
        }
        const target = { x: 52, z: 0 };
        const before = field(w, target);
        const copy = before.slice();
        for (let i = 0; i < w.walk.length; i += 307) {
            if (w.walk[i]) assert.deepEqual(routeField(w.links, i), walkCosts(w, i));
        }
        assert.deepEqual(before, copy);
        w.open = true;
        rebuild(w);
        assert.notEqual(before, field(w, target));
        assert.deepEqual(field(w, target), walkCosts(w, nearest(w, 52, 0)));
    }
    const a = worlds[0];
    assert.deepEqual(routeField(a.links, 2), walkCosts(a, 2), 'a second world reused a stale graph');
    assert.equal(routeField([Array(11).fill(0)], 0), null, 'oversize rows require fallback');
}

function bearing() {
    const pads = [], load = { x: 0, z: 0, mass: 10, original: 10 };
    for (const x of [-2, 2]) bearingPads(pads, x - 0.3, -1, x + 0.3, 1);
    assert.ok(Math.abs(bearingPressure(load, pads, 2.4) - 1) < 1e-8);
    load.x = 1.7;
    assert.ok(bearingPressure(load, pads, 2.4) > 1.8);
    load.x = 3;
    assert.equal(bearingPressure(load, pads, 2.4), Infinity);

    // Keep exactly the same supports, redistribute the mass of the upper storey.
    const wall = x => ({ x, y: 0, z: 0, w: 0.6, h: 2, d: 2, x0: x - 0.3, x1: x + 0.3, z0: -1, z1: 1 });
    const supports = [wall(-2), wall(2)];
    const floor = { x: 0, y: 2, z: 0, w: 12, h: 1, d: 3 };
    const f = { kind: 'building', x: 0, z: 0, width: 12, depth: 3, supports, parts: [...supports, floor] };
    assert.ok(!stability(f).failed);
    floor.solids = [[0, 2, -1.5, 6, 3, 1.5]];
    const overloaded = stability(f);
    assert.ok(overloaded.failed && overloaded.x > 0, 'unbalanced load did not overturn to the right');
    floor.solids = [[-3, 2, -1.5, 3, 3, 1.5]];
    assert.ok(!stability(f).failed, 'a centered load of equal mass was rejected');
}

function contacts() {
    const flat = () => 0;
    const body = () => {
        const b = bodyFrom([new Vector3(0, 2, 0), new Vector3(0.7, 2, 0), new Vector3(1.1, 2, 0)],
            [0.12, 0.1, 0.14], [5, 2, 1]);
        b.bind(0, 1);
        b.bind(1, 2);
        b.bind(0, 2, 0.43, 1.08);
        b.velocity[0] = 1.4;
        b.velocity[11] = 0.6;
        return b;
    };
    const a = body(), b = body();
    for (let i = 0; i < 80; i++) {
        simulate(a, flat, null, 9, 0.14);
        simulate(b, flat, null, 9, 0.14, null);
        assert.deepEqual(a.p, b.p);
        for (let j = 0; j < 3; j++) assert.ok(a.p[10 * j + 1] >= a.radii[j]);
    }
    assert.ok(a.p[1] < 0.15 && a.p[21] < 0.19);
    // A surviving strip of a cut wall still blocks movement. A hole in
    // that same collider lets the detached object cross.
    const wall = { solids: [[0.3, 0, -1, 0.6, 3, 1]] };
    const bins = [];
    bins[cell(0, 0)] = [wall];
    const slide = () => {
        const piece = bodyFrom([new Vector3(0, 1, 0)], [0.08], [1]);
        piece.velocity[0] = 4;
        for (let i = 0; i < 10; i++) simulate(piece, flat, { bins }, 5, 0.2);
        return piece.p[0];
    };
    assert.ok(slide() <= 0.221);
    wall.solids[0][1] = 1.5;
    assert.ok(slide() > 0.5);

    const chunks = Array.from({ length: 60 }, () => ({
        x: 0, z: 0, w: 0.56, d: 0.4, h: 0.25, vx: 1.1, vz: 0.3, spin: 0.75, floor: 0.125, impact: 0.62,
    }));
    assert.equal(chooseChunks(chunks, 8), 8);
    assert.equal(chunks.filter(c => c.rigid).length, 8);
    const node = new Object3D();
    tumble(chunks[0], node, 0.45, false, null);
    assert.ok(node.position.y > 0.09 && node.position.y < 0.45 && node.position.x > 0.5);
    assert.ok(Math.abs(node.quaternion.length() - 1) < 1e-6);
}

function fallingBody() {
    const rig = armory(JSON.parse(readFileSync('ui/3d/voxel-territory/kit.json')));
    const a = { ...snapshot(createMatch({ index: 6 })).actors[1], hp: 0, hit: 0, x: 0, z: 0,
        y: 3.2, height: 1.75, yaw: 0, fall: { from: 0.2, speed: 4 } };
    const map = { cuts: [], bins: [] };
    let floor = 3.2;
    const sample = (actor, t, reduced = false) => {
        actor.update(a, t, false, () => floor, undefined, reduced, map);
        return actor.root.children[0].children[2].getWorldPosition(new Vector3());
    };
    const unit = () => rig.soldier(0, 1, 0);
    const high = unit(), low = unit(), late = unit();
    for (let i = 0; i <= 144; i++) sample(high, i / 144);
    for (let i = 0; i <= 30; i++) sample(low, i / 30);
    assert.ok(sample(high, 1).distanceTo(sample(low, 1)) < 1e-7);
    assert.ok(sample(high, 1).distanceTo(sample(late, 1)) < 1e-7);
    assert.ok(sample(high, 1).distanceTo(sample(unit(), 1, true)) > 0.02);
    const rest = sample(high, 3);
    assert.ok(rest.y > 3.2 && rest.y < 3.85);
    floor = 0;
    map.cuts.push([]);
    assert.ok(sample(high, 3.02).distanceTo(rest) < 0.01);
    assert.ok(sample(high, 4.5).y < 0.64, 'sleeping body floated after the slab was removed');
    assert.equal(a.y, 3.2, 'visual state changed the game actor');

    // A second fall can begin just before the original motion would settle.
    const edge = unit();
    a.y = floor = 14.5;
    sample(edge, 1.12);
    floor = 0;
    map.cuts.push([]);
    const inAir = sample(edge, 1.56);
    assert.ok(inAir.y > 10 && inAir.y < 14, 'body did not follow the collapsing slab');
    assert.ok(edge.prop.getWorldPosition(new Vector3()).y > 10, 'loose item teleported');
    assert.ok(sample(edge, 3.7).y < 0.75, 'mid-fall support loss left the body suspended');
    assert.ok(edge.prop.getWorldPosition(new Vector3()).y < 0.2);
    rig.dispose();
}

export function checkPhysics() {
    assert.ok(kernel, 'expected a working WebAssembly module under Node');
    navigation();
    bearing();
    contacts();
    fallingBody();
    console.log('Physics, navigation, support loads, debris and ragdoll checks passed');
}

// Optional local microbenchmark. Include marshaling and destination copies,
// avoid the shared field cache, and alternate the first backend per sample.
function benchmark() {
    assert.ok(kernel);
    const w = makeWorld(6), goals = [];
    w.walk.forEach((v, i) => { if (v) goals.push(i); });
    const frame = w.frames.filter(f => f.kind === 'building').sort((a, b) => b.parts.length - a.parts.length)[0];
    const measure = (label, repetitions, js, wasm) => {
        const times = [[], []];
        for (let round = 0; round < 10; round++) {
            const sums = [0, 0];
            for (let k = 0; k < 2; k++) {
                const index = (round + k) % 2, test = index ? wasm : js;
                const start = performance.now();
                for (let i = 0; i < repetitions; i++) sums[index] += test(goals[(i * 103) % goals.length]);
                if (round) times[index].push(performance.now() - start);
            }
            assert.equal(sums[0], sums[1]);
        }
        const [jsMs, wasmMs] = times.map(a => a.sort((a, b) => a - b)[4]);
        console.log(label, repetitions, 'median ms', { js: jsMs.toFixed(2), wasm: wasmMs.toFixed(2) });
    };
    const middle = goals[Math.floor(goals.length / 2)];
    measure('Route fields', 500, g => walkCosts(w, g)[middle], g => routeField(w.links, g)[middle]);
    measure('Support graph (' + frame.parts.length + ' parts)', 1000,
        () => detached(frame, null).length, () => detached(frame).length);
}

if (process.argv.includes('--bench-physics')) benchmark();
