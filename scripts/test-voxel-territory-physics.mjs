import { checkWoundedJoints } from './test-voxel-territory-joints.mjs';
import { checkLandings } from './test-voxel-territory-landings.mjs';
import { checkVoxels } from './test-voxel-territory-voxels.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { MeshBasicMaterial, MeshLambertMaterial, Object3D, Scene, Vector3 } from 'three';
import { excavation } from '../ui/js/desktop/apps/voxel-territory/excavation.js';
import { Batch, town } from '../ui/js/desktop/apps/voxel-territory/scenery.js';
import { highGround } from '../ui/js/desktop/apps/voxel-territory/landview.js';
import { sites } from '../ui/js/desktop/apps/voxel-territory/maps.js';
import { structureTick } from '../ui/js/desktop/apps/voxel-territory/collapse.js';
import { applyCut, bounds, breach, RUBBLE } from '../ui/js/desktop/apps/voxel-territory/erosion.js';
import { failedCourse, punchedFloor } from '../ui/js/desktop/apps/voxel-territory/storeys.js';
import { cell, floorAt, makeWorld, rebuild, walkCosts, field, nearest, trace, visible } from '../ui/js/desktop/apps/voxel-territory/world.js';
import { detached, stability } from '../ui/js/desktop/apps/voxel-territory/stability.js';
import { bearingPads, bearingPressure } from '../ui/js/desktop/apps/voxel-territory/bearing-load.js';
import { kernel, routeField } from '../ui/js/desktop/apps/voxel-territory/physics.js';
import { bodyFrom, simulate } from '../ui/js/desktop/apps/voxel-territory/dynamics.js';
import { chooseChunks, tumble } from '../ui/js/desktop/apps/voxel-territory/tumbling.js';
import { edgeView } from '../ui/js/desktop/apps/voxel-territory/edge-pose.js';
import { tryLedgeFall, ledgeStep } from '../ui/js/desktop/apps/voxel-territory/ledge.js';
import { pressureStep } from '../ui/js/desktop/apps/voxel-territory/pressure.js';
import { createMatch, snapshot, fire } from '../ui/js/desktop/apps/voxel-territory/match.js';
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
        rebuild(w, true);
        const opened = w.links;
        rebuild(w);
        assert.deepEqual(opened, w.links, 'incremental gate route mismatch on ' + w.index);
        assert.notEqual(before, field(w, target));
        assert.deepEqual(field(w, target), walkCosts(w, nearest(w, 52, 0)));
    }
    const a = worlds[0];
    assert.deepEqual(routeField(a.links, 2), walkCosts(a, 2), 'a second world reused a stale graph');
    assert.equal(routeField([Array(11).fill(0)], 0), null, 'oversize rows require fallback');

    // Fresh rubble straddles a zone boundary and must retain its wall serial.
    const ref = makeWorld(0);
    ref.breachZones = null;
    ref.open = true;
    const rubble = [8.4, 0, -7.9, 9.2, 1, -7.1, -1, RUBBLE];
    const hit = { x: 7.9, z: -8.1, y: 0.6, kind: 'launcher' };
    for (const w of [a, ref]) {
        applyCut(w, rubble.slice());
        const id = w.walls.length - 1;
        breach(w, hit);
        assert.ok(w.cuts.some(c => c[6] === id && c[7] === 2));
    }
    assert.deepEqual(a.cuts, ref.cuts, 'indexed blast order');

    const pass = worlds[6];
    const shot = (tick) => trace(pass, 13, 9, 17, 0, -1, 0, 9, null, false, { tick }, pass.slopes);
    for (let tick = 1; tick <= 8; tick++) {
        const y = floorAt(pass, 13, 17, 5);
        pass.serverTick = tick;
        breach(pass, { kind: 'launcher', x: 13, y, z: 17 });
        assert.ok(Math.abs(shot(tick - 1) - (9 - y)) < 1e-6, 'hill rewind lost its old surface');
        assert.ok(Math.abs(shot(tick) - (9 - floorAt(pass, 13, 17, 5))) < 1e-6);
        rebuild(pass, true);
        const { walk, level, links } = pass;
        rebuild(pass);
        assert.deepEqual(walk, pass.walk);
        assert.deepEqual(level, pass.level);
        assert.deepEqual(links, pass.links);
    }
    const rows = pass.slopes.reduce((n, a) => n + (a.holes?.size || 0), 0);
    assert.ok(pass.cuts.length > 2000 && rows < 1000, 'deep excavations should share ray index rows');
}

function repeatedSight() {
    const obstacle = { kind: 'gate', x0: -0.5, x1: 0.5, y: 0, h: 3, z0: -1, z1: 1 };
    const w = { bins: Array(121 * 81).fill([obstacle]), smoke: [], blasts: [] };
    const a = { x: -3, z: 0, y: 0, height: 1.8, human: true };
    const b = { ...a, x: 3 };
    const hint = {};
    function check(expected) {
        assert.equal(visible(w, a, b, hint), expected);
        assert.equal(visible(w, a, b), expected);
    }
    check(false);
    assert.equal(hint.box, obstacle);
    w.open = true;
    check(true);
    w.open = false;
    check(false);
    b.z = 4;
    check(true);
    b.z = 0;
    check(false);
    obstacle.gone = true;
    w.smoke.push({ x: 0, y: 1.5, z: 0, radius: 2 });
    check(false);
    w.smoke.length = 0;
    check(true);
}

function bearing() {
    const pads = [], load = { x: 0, z: 0, mass: 10, original: 10 };
    for (const x of [-2, 2]) bearingPads(pads, x - 0.3, -1, x + 0.3, 1);
    assert.ok(Math.abs(bearingPressure(load, pads, 2.4) - 1) < 1e-8);
    load.x = 1.7;
    assert.ok(bearingPressure(load, pads, 2.4) > 1.8);
    load.x = 3;
    assert.equal(bearingPressure(load, pads, 2.4), Infinity);
    load.x = 0;
    assert.ok(Math.abs(bearingPressure(load, pads, 2.4) - 1) < 1e-8);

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

function upperTrim(index, frameId, log, events) {
    // Rebuild from the edit log as well as during the live collapse.
    for (const live of [true, false]) {
        const view = makeWorld(index), frame = view.frames[frameId];
        const scene = new Scene(), mat = new MeshLambertMaterial(), light = new MeshBasicMaterial();
        const carving = view.carving = excavation(view, Batch, scene, mat);
        const register = carving.register, high = [], low = [];
        carving.register = (mesh, boxes) => {
            register(mesh, boxes);
            boxes.forEach((b, i) => {
                if (b.frame !== frame) return;
                if (b[1] > 7.32) high.push({ mesh, i });
                if (b[4] < 3.1) low.push({ mesh, i });
            });
        };
        const lamps = town(view, scene, mat, light);
        highGround(view, scene, mat, light, lamps);
        carving.sync(log, live ? events : []);
        const visible = ({ mesh, i }) => mesh.geometry.index.array[i * 36 + 2] !== 0;
        assert.ok(high.length > 100 && !high.some(visible), 'roof or trim suspended above the fracture');
        assert.ok(low.some(visible), 'lost the intact base');
        scene.traverse(m => m.geometry?.dispose());
        mat.dispose();
        light.dispose();
    }
}

function storeys() {
    const pier = a => a.kind === 'upperWall' && Math.abs(a.y - 7.31) < 0.001;
    for (const index of sites.keys()) {
        const g = createMatch({ index }), w = g.world;
        const frame = w.frames.find(f => f.parts.filter(pier).length === 12);
        const piers = frame.parts.filter(pier);
        const cut = a => applyCut(w, [...bounds(a), a.serial, 2]);
        const floor = (y, world = w) => floorAt(world, frame.x, frame.z, y);
        cut(piers[0]);
        structureTick(g);
        assert.equal(failedCourse(frame), null);
        assert.equal(floor(12.8), 12.8);
        for (const a of piers.slice(1, -1)) cut(a);
        assert.ok(!stability(frame).failed && failedCourse(frame).y > 7);
        structureTick(g);
        assert.equal(floor(12.8), 6.4, 'one remaining pier held an entire storey');
        assert.equal(floor(3.2), 3.2);
        assert.equal(detached(frame).length, 0);
        const f = w.falling[0], hit = f.impacts.at(-1);
        assert.ok(hit && hit.time > 0 && hit.a.y > 0);
        const before = w.cuts.length;
        assert.deepEqual(punchedFloor({ ...hit, work: 0.0001 }), []);
        g.time = f.started + hit.time - 0.001;
        structureTick(g);
        assert.equal(w.cuts.length, before, 'deck broke before impact');
        g.time += 0.002;
        structureTick(g);
        assert.ok(w.cuts.length > before, 'no impact fracture');
        assert.deepEqual(punchedFloor(hit), [], 'repeated fracture created new material');
        for (let k = 0; k < 150; k++) {
            g.time += 1 / 30;
            structureTick(g);
        }
        assert.equal(w.falling.length, 0);
        assert.ok(!frame.gone && !frame.failing);
        const view = makeWorld(index);
        for (const c of w.cuts) applyCut(view, c);
        for (const a of frame.parts) assert.deepEqual(view.walls[a.serial].solids, a.solids);
        assert.equal(floor(12.8, view), floor(12.8));
        if (index === 6) upperTrim(index, frame.index, w.cuts, g.events);
    }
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

function sweptContacts() {
    // At 24 m/s a small corner can cross this entire panel in one tick.
    const wall = { x0: 0.16, x1: 0.19, y: 0, h: 2, z0: -0.5, z1: 0.5 };
    const bins = [];
    bins[cell(0, 0)] = [wall];
    const shot = (x, y, z, vx, vy, vz) => {
        const body = bodyFrom([new Vector3(x, y, z)], [0.038], [1]);
        body.velocity.set([vx, vy, vz]);
        simulate(body, () => 0, { bins }, 4, 0.18);
        return body;
    };
    assert.ok(shot(0, 1, 0, 24, 0, 0).p[0] <= 0.1221);
    assert.ok(shot(0.39, 1, 0, -24, 0, 0).p[0] >= 0.2279);
    assert.ok(shot(0, 1, 0.44, 24, 0, 21).p[0] > 0.39, 'corner snag outside sweep');
    wall.solids = [[0.16, 0, -0.5, 0.19, 0.8, 0.5], [0.16, 1.2, -0.5, 0.19, 2, 0.5]];
    assert.ok(shot(0, 1, 0, 24, 0, 0).p[0] > 0.39, 'breach was still blocked');
    wall.solids = [[-0.5, 0.82, -0.5, 0.5, 0.85, 0.5]];
    assert.ok(shot(0, 1, 0, 0, -24, 0).p[1] >= 0.887);
    assert.ok(shot(0, 0.6, 0, 0, 24, 0).p[1] <= 0.783);
}

function hinges() {
    for (const sign of [-1, 1]) {
        const make = () => {
            const b = bodyFrom([new Vector3(0, 1.85, 0), new Vector3(0, 1.5, sign * 0.15),
                new Vector3(0, 1.15, 0), new Vector3(-sign, 1, 0), new Vector3(sign, 1, 0)],
            Array(5).fill(0.1), [Infinity, 2, Infinity, Infinity, Infinity]);
            b.hinges = Float64Array.of(0, 1, 2, 3, 4, 0.46);
            b.bind(0, 1, 0.4);
            b.bind(1, 2, 0.4);
            return b;
        };
        const a = make(), b = make();
        for (let k = 0; k < 30; k++) {
            simulate(a, () => 0, null, 9, 0.13);
            simulate(b, () => 0, null, 9, 0.13, null);
            assert.deepEqual(a.p, b.p);
        }
        assert.equal(a.p[1], 1.85);
        assert.ok(a.p[12] * sign < -0.1, 'limb remained bent backwards');
    }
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
    // A pressure pulse wakes an already settled body. Feed the same event
    // through different frame boundaries and through a shielding plane.
    const pulse = { type: 'blast', time: 3.07, x: -1.6, y: 3.52, z: 0, radius: 6 };
    const wall = { x0: -1.4, x1: -1.35, z0: -4, z1: 4, y: 0, h: 9 };
    const kicked = (hz, shield, reduced = false) => {
        const actor = unit();
        const bins = shield ? Array(121 * 81).fill([wall]) : [];
        const room = { cuts: [], bins };
        const draw = (t, events) => {
            actor.update(a, t, false, () => floor, undefined, reduced, room, events);
            return actor.root.children[0].children[2].getWorldPosition(new Vector3());
        };
        const before = draw(3, []);
        for (let k = 0; k < hz / 2; k++) draw(3 + k / hz, k === 0 ? [pulse] : []);
        return draw(3.5, []).sub(before);
    };
    const displacement = kicked(144, false);
    assert.ok(displacement.length() > 0.14);
    assert.ok(displacement.distanceTo(kicked(30, false)) < 1e-7);
    assert.ok(kicked(30, true).length() < 0.01, 'solid wall did not block the pulse');
    assert.ok(kicked(30, false, true).length() < 0.01, 'reduced motion replayed a pulse');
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

function overTheEdge() {
    const kit = armory(JSON.parse(readFileSync('ui/3d/voxel-territory/kit.json')));
    for (const kind of ['sill', 'rail']) {
        const g = createMatch({ index: 0 }), w = g.world;
        const a = g.actors[0], enemy = g.actors[8];
        const wall = w.walls.find(b => b.kind === kind && b.y > 2 && b.w > b.d &&
            b.z === (kind === 'sill' ? -16 : -3.9));
        const start = { x: wall.x + (kind === 'sill' ? wall.w * 0.34 : 0), y: wall.y,
            z: wall.z - wall.d / 2 - 0.38, yaw: Math.PI / 2, pitch: 0, speed: 0, height: 1.75,
            vy: 0, shield: 0, shock: null, fall: null };
        const ground = (x, z, y) => floorAt(w, x, z, y);
        const unit = () => kit.soldier(0, 1, 0);
        const pose = (actor, t) => {
            actor.update(snapshot(g).actors[0], t, false, ground, undefined, false, w);
            const body = actor.root.children[0];
            return [body, body.children[2], ...body.children.slice(3, 5).map(upper => upper.children[0].children[0])]
                .map((node, i) => node.localToWorld(new Vector3(0, i === 1 ? 0.168 : 0, 0)));
        };
        g.tick = 1;
        for (const skip of [{ hp: 11 }, { yaw: -Math.PI / 2 }, { z: start.z - 1 }, { prone: true }, { vy: 2 }]) {
            Object.assign(a, start, { hp: 1, prone: false }, skip);
            tryLedgeFall(g, a, enemy);
            assert.equal(a.fall, null);
        }
        // Both lethal outcomes and the near-lethal case use the same opening.
        for (const tick of [1, 6, 0]) {
            wall.gone = false;
            g.tick = tick || 1;
            g.time = 0;
            Object.assign(a, start, { hp: 1, prone: false, down: 0 });
            Object.assign(enemy, start, { z: start.z - 1.05, next: 0, slot: 2, pistol: 5 });
            if (tick) fire(g, enemy, 0, a);
            else {
                a.hp = 10;
                tryLedgeFall(g, a, enemy);
                assert.equal(a.hp, 10);
            }
            const edge = a.fall?.ledge;
            assert.ok(edge && !!edge.drop === (tick !== 1), kind + ' outcome ' + tick);
            const deaths = a.deaths, actor = unit();
            let lastEye;
            for (let i = 1; i <= 480; i++) {
                g.time = i / 120;
                if (!ledgeStep(g, a) && a.shock) pressureStep(g, a);
                if (i % 4 === 0) pose(actor, g.time);
                const eye = new Vector3(a.x, a.y + 0.43, a.z);
                edgeView(eye, a, g.time);
                if (lastEye) assert.ok(eye.distanceTo(lastEye) < 0.17, 'camera jumped across rim');
                if (i < 90 && eye.y <= edge.lip) assert.ok(eye.z > edge.z + 0.1);
                lastEye = eye;
            }
            const [hips, head, left, right] = pose(actor, g.time);
            assert.ok(head.distanceTo(pose(unit(), g.time)[1]) < 0.001, 'late spectator diverged');
            if (tick === 1) {
                assert.ok(Math.abs(hips.y - edge.lip) < 0.2 && head.z > edge.z);
                assert.ok(lastEye.distanceTo(head) < 0.23);
                assert.ok(head.y < edge.lip - 0.24 && left.y < head.y && right.y < head.y);
                assert.ok(a.down && !a.shock && !a.crawlAt);
                wall.gone = true;
                for (let i = 481; i <= 780; i++) {
                    g.time = i / 120;
                    if (!ledgeStep(g, a) && a.shock) pressureStep(g, a);
                }
                assert.ok(pose(actor, g.time)[1].y < 0.6, 'sleeping body stayed anchored to a missing edge');
            } else assert.ok(hips.y < 0.65 && head.y < 0.65);
            assert.ok(edge.released && a.z > edge.z && a.y === 0 && !a.shock);
            assert.equal(a.deaths, deaths + (tick ? 0 : 1), 'incorrect landing damage or duplicate kill');
        }
    }
    kit.dispose();
}

function fragmentedSupport() {
    // A dense wall exceeding the former 2048-piece limit, a broken column
    // and a row of unsupported furniture exercise both directed contacts.
    const cells = Array.from({ length: 2400 }, (_, i) => {
        const x = (i % 80) * 0.26, y = Math.floor(i / 80) * 0.25;
        return [x, y, 0, x + .24, y + .25, .25];
    });
    cells.splice(808, 1);
    const frame = { parts: [{ kind: 'wall', solids: cells },
        { kind: 'furniture', solids: [[0, 7.518, 0, .24, 8, .25], [0, 8.04, 0, .24, 9, .25]] }] };
    assert.ok(kernel.held.length >= cells.length + 2);
    const loose = detached(frame);
    assert.equal(loose.length, 20);
    assert.deepEqual(loose, detached(frame, null));
}

export function checkPhysics() {
    assert.ok(kernel, 'expected a working WebAssembly module under Node');
    navigation();
    repeatedSight();
    fragmentedSupport();
    bearing();
    storeys();
    contacts();
    sweptContacts();
    hinges();
    fallingBody();
    checkWoundedJoints();
    checkLandings();
    overTheEdge();
    checkVoxels();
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
