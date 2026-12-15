import assert from 'node:assert/strict';
import { BoxGeometry, InstancedMesh, MeshBasicMaterial, MeshLambertMaterial, Raycaster, Scene, Vector3 } from 'three';
import { blast, equipmentTick } from '../ui/js/desktop/apps/voxel-territory/devices.js';
import { applyCut, chipAt, FALL, RUBBLE, LADDER, PAVING } from '../ui/js/desktop/apps/voxel-territory/erosion.js';
import { excavation } from '../ui/js/desktop/apps/voxel-territory/excavation.js';
import { bounceGrid, cutBounce } from '../ui/js/desktop/apps/voxel-territory/radiance.js';
import { fallingMasonry } from '../ui/js/desktop/apps/voxel-territory/collapse-view.js';
import { createMatch, move, snapshot } from '../ui/js/desktop/apps/voxel-territory/match.js';
import { Batch, town } from '../ui/js/desktop/apps/voxel-territory/scenery.js';
import { highGround } from '../ui/js/desktop/apps/voxel-territory/landview.js';
import { approach } from '../ui/js/desktop/apps/voxel-territory/landscape.js';
import { station } from '../ui/js/desktop/apps/voxel-territory/vantage.js';
import { steer, think } from '../ui/js/desktop/apps/voxel-territory/squad.js';
import { cell, clear, field, floorAt, makeWorld, nearest, trace, visible } from '../ui/js/desktop/apps/voxel-territory/world.js';

const match = () => createMatch({ index: 0, botsOnly: true });
function advance(g, count) {
    for (let i = 0; i < count; i++) {
        g.time += 1 / 30;
        equipmentTick(g, 1 / 30);
    }
}
function breach(g, x = -52.2, y = 1.25, z = -11.65) {
    blast(g, { owner: 0, team: 0, kind: 'launcher', x, y, z });
}

function support() {
    const g = match(), w = g.world;
    const wall = w.walls.find((a) => a.bearing === 0 && a.z === -12 && a.x < -48);
    chipAt(w, wall, { tx: -52, ty: 0.6, tz: wall.z1 }, 2, 1);
    // A wide, shallow scar and two disconnected through-gaps are stable.
    const cut = (x, right, depth) => applyCut(w, [x, 0.5, depth, right, 0.75, wall.z1 + 0.03, wall.serial, 2]);
    cut(-54, -50, wall.z);
    cut(-54, -52.4, wall.z0);
    cut(-51.6, -50, wall.z0);
    advance(g, 6);
    assert.equal(w.falling.length, 0);
    cut(-52.4, -51.6, wall.z0);
    advance(g, 1);
    assert.equal(w.falling.length, 1);
    assert.equal(w.rubble.length, 0);
    assert.ok(trace(w, -52, 4, -10, 0, 0, -1, 4) < 2);
    advance(g, 6);
    assert.equal(trace(w, -52, 4, -10, 0, 0, -1, 4), 4);
    assert.equal(w.rubble.length, 0, 'cover appeared in mid-air');
    const p = g.actors[2];
    Object.assign(p, { x: -51.4, z: -10.7, y: 0 });
    advance(g, 52);
    assert.ok(clear(w, p.x, p.z), 'the pile trapped a player');
    assert.equal(g.events.filter((e) => e.type === 'collapse').length, 1);
    assert.equal(g.events.filter((e) => e.type === 'settle').length, 1);
}

function cover() {
    const g = match(), w = g.world;
    const a = g.actors[0], b = g.actors[8];
    for (const actor of g.actors) actor.shield = 40;
    breach(g);
    advance(g, 1);
    Object.assign(a, { x: -51, z: -10, y: 0, role: 0, deviceAt: 50 });
    think(g, a);
    assert.equal(a.job, 'withdraw');
    const path = field(w, { x: -51, z: -8 });
    const blocked = cell(-51, -11);
    assert.ok(path[blocked]);
    a.way = { x: -51, z: -11 };
    Object.assign(a, { x: -49, z: -9, yaw: -Math.PI / 2, shield: 0, hp: 39 });
    Object.assign(b, { x: -52, z: -15, y: 0, shield: 0 });
    advance(g, 84);
    assert.equal(a.way, null);
    const detour = field(w, { x: -51, z: -8 });
    assert.notEqual(detour, path);
    assert.equal(detour[blocked], 0);
    assert.ok(detour[cell(b.x, b.z)], 'the other side must remain reachable');
    const core = w.rubble[0];
    assert.ok(core.h > 1.15 && !clear(w, core.x, core.z));
    assert.equal(floorAt(w, core.x, core.z, 3.2), core.h);
    assert.ok(visible(w, a, b));
    for (let i = 0; i < 36; i++) {
        if (i % 6 === 0) think(g, a);
        assert.equal(a.job, 'cover');
        g.time += 1 / 30;
        steer(g, a, 1 / 30);
    }
    assert.ok(Math.hypot(a.x - a.goal.x, a.z - a.goal.z) < 0.5);
    assert.equal(a.height, 1.15);
    assert.equal(a.target, null);
    assert.ok(!visible(w, b, a), 'bot did not reach actual concealment');
    assert.ok(!w.smoke.length && !w.blasts.length);
    breach(g, core.x, 0.75, core.z);
    advance(g, 25);
    assert.ok(clear(w, core.x, core.z));
    assert.equal(floorAt(w, core.x, core.z, 3.2), 0);
    assert.equal(g.events.filter((e) => e.type === 'collapse').length, 1);
}

function floors() {
    const g = match(), w = g.world;
    const p = g.actors[0];
    Object.assign(p, { x: -34.75, z: -16.9, y: 6.4, shield: 40 });
    const s = w.structures[0];
    p.perch = { x: p.x, z: p.z, y: 6.4, lift: s.lift };
    assert.equal(floorAt(w, p.x, p.z, p.y), 6.4);
    breach(g, -34.75, 1.3, -15.65);
    advance(g, 8);
    assert.equal(floorAt(w, p.x, p.z, 12.8), 0);
    assert.equal(floorAt(w, s.x, s.z, 12.8), 12.8);
    assert.ok(p.perch.returning);
    move(g, p, 0, 0, 1 / 30);
    assert.ok(p.y < 6.4 && p.vy < 0);
    assert.equal(g.events.find((e) => e.type === 'collapse').panes.length, 0, 'open lookout shed glass');
    breach(g, -22.8, 1.3, -16.5);
    advance(g, 55);
    assert.equal(trace(w, -24, 6, -19.3, 1, 0, 0, 3), 3, 'broken lancet still blocks a ray');
    assert.ok(trace(w, -24, 6, -11, 1, 0, 0, 3) < 2, 'distant stained glass was lost');
    for (const l of w.access)
        for (const level of l.levels)
            assert.equal(floorAt(w, l.exitX ?? l.x - 1.29, l.z, level), level, 'unsupported ladder dismount');
}

function blastedWindow() {
    // The lit pane above the Hafenamt straddles the wall and the arch.
    const g = match(), w = g.world, view = makeWorld(0);
    const scene = new Scene(), mat = new MeshLambertMaterial(), light = new MeshBasicMaterial();
    const grid = bounceGrid();
    const x = -49.75, y = 5.035, z = -12;
    view.carving = excavation(view, Batch, scene, mat);
    town(view, scene, mat, light, {
        matter() {},
        emission(px, py, pz, width, height, depth, color) {
            if (px === x && py === y && pz === z + 0.295)
                grid.paint(px, py, pz, width, height, depth, color, 1, true);
        },
    });
    const glow = grid.bake(new Uint8Array(0), true);
    const meshAt = (u, v, from = -10, dz = -1) => {
        const ray = new Raycaster(new Vector3(u, v, from), new Vector3(0, 0, dz), 0, 3.8);
        return ray.intersectObjects(scene.children, true)[0]?.object.material;
    };
    const next = x + 3.5;
    scene.updateMatrixWorld();
    assert.equal(meshAt(x - 0.48, y - 0.64), light);
    assert.equal(meshAt(next - 0.48, y - 0.64), light);
    assert.ok(glow.image.data.some(Boolean));
    const wall = w.walls.find(a => a.block === 0 && a.z === z && a.x < x);
    assert.equal(chipAt(w, wall, { tx: x - 0.4, ty: y - 0.5, tz: wall.z1 }, 2, 1), 'cracked');
    view.carving.sync(w.cuts);
    assert.ok(scene.children.some(o => o.isLineSegments));
    const hit = { owner: 0, team: 0, kind: 'grenade', x: x + 0.18, y: y + 0.38, z: z + 0.35 };
    blast(g, hit);
    view.carving.sync(w.cuts, g.events);
    scene.updateMatrixWorld();
    cutBounce(glow, w.cuts, 0);
    for (const u of [x - 0.54, x, x + 0.54]) {
        for (const v of [y - 0.7, y, y + 0.7]) {
            assert.equal(meshAt(u, v), undefined, 'glass or frame left in the opening');
            for (const world of [w, view])
                assert.equal(trace(world, u, v, -10, 0, 0, -1, 3.8), 3.8, 'invisible pane at the arch');
        }
    }
    assert.ok(!scene.children.some(o => o.isLineSegments), 'crack left in the air');
    assert.ok(!glow.image.data.some(Boolean), 'broken pane still lights the facade');
    assert.equal(meshAt(next - 0.48, y - 0.64), light, 'neighbouring window lost its glass');
    assert.equal(meshAt(x - 0.63, y - 0.64), mat, 'intact jamb removed');
    blast(g, hit);
    assert.equal(w.cuts.filter(c => c[7] === 1).length, 1, 'same pane shattered twice');
    // A breach clipping the bottom of an intact pane must not create
    // additional walking clearance above the cut in the masonry.
    const backZ = -24;
    const low = { ...hit, x: -53.25, y: 0.6, z: backZ - 0.25 };
    const upperGlass = () => meshAt(low.x + 0.4, 2.4, backZ - 2, 1);
    assert.equal(upperGlass(), light);
    blast(g, low);
    assert.equal(w.cuts.filter(c => c[7] === 1).length, 2, 'intact glass survived a glancing hit');
    view.carving.sync(w.cuts, g.events);
    scene.updateMatrixWorld();
    assert.equal(upperGlass(), mat, 'glancing hit left glowing glass or removed the backing');
    for (const world of [w, view]) {
        assert.ok(trace(world, low.x, 2.4, backZ - 2, 0, 0, 1, 3.8) < 3.8, 'saw through surviving masonry');
        assert.equal(trace(world, low.x, 1.15, backZ - 2, 0, 0, 1, 3.8), 3.8, 'breach still blocks sight');
    }
    assert.ok(!clear(w, low.x, backZ, 0, 0.45), 'broken glass widened the bot route');
    const backing = w.walls.find(a => a.block === 0 && a.z === backZ && low.x > a.x0 && low.x < a.x1);
    assert.equal(chipAt(w, backing, { tx: low.x, ty: 2.4, tz: backing.z0 }, 2, -1), 'chip');
    scene.traverse(o => o.geometry?.dispose());
    glow.dispose();
    mat.dispose();
    light.dispose();
}

function replay() {
    const g = match(), w = g.world;
    const scene = new Scene(), view = makeWorld(0);
    const mat = new MeshLambertMaterial(), light = new MeshBasicMaterial();
    view.carving = excavation(view, Batch, scene, mat);
    town(view, scene, mat, light);
    const distance = (x, y) => {
        scene.updateMatrixWorld();
        const ray = new Raycaster(new Vector3(x, y, -9), new Vector3(0, 0, -1), 0, 5);
        return ray.intersectObjects(scene.children, true)[0]?.distance ?? 5;
    };
    const front = (world, x, y) => trace(world, x, y, -9, 0, 0, -1, 5);
    assert.ok(distance(-49.21, 5) < 3);
    const intact = distance(-46.25, 5);
    breach(g);
    advance(g, 1);
    const first = snapshot(g);
    view.carving.sync(first.cuts, first.events);
    assert.ok(distance(-49.21, 5) < 3);
    advance(g, 8);
    const collapse = snapshot(g, first.cuts.length);
    assert.ok(collapse.cuts.length && collapse.cuts.every((c) => c[7] === FALL));
    const fall = collapse.events.find((e) => e.type === 'collapse');
    view.carving.sync(first.cuts.concat(collapse.cuts), collapse.events);
    assert.ok(fall.masonry.pieces.length > 10);
    // The second pane extends past the breach. Probe the far side as well as the frame.
    assert.deepEqual(fall.panes.map((p) => p.tx), [-53.25, -49.75]);
    for (const x of [-50.37, -49.75, -49.21]) {
        assert.equal(distance(x, 5), 5, 'floating window at ' + x);
        assert.equal(front(w, x, 5), 5);
    }
    assert.equal(distance(-46.25, 5), intact);
    assert.ok(front(w, -46.25, 5) < 3);
    let mesh;
    const draw = fallingMasonry((n) => (mesh = new InstancedMesh(new BoxGeometry(), mat, n)), {});
    draw(collapse.events, fall.time + 0.1, false);
    assert.ok(mesh.count > 30 && mesh.count <= 960);
    const before = mesh.instanceMatrix.array[13];
    draw([], fall.time + 0.5, false);
    assert.ok(mesh.instanceMatrix.array[13] < before);
    draw([], fall.time + 0.6, true);
    assert.equal(mesh.count, 0);
    draw([], fall.time + 0.7, false);
    assert.equal(mesh.count, 0, 'old fragments replayed');
    advance(g, 60);
    assert.ok(w.cuts.some((c) => c[7] === RUBBLE));
    view.carving.sync(w.cuts);
    view.carving.sync(w.cuts);
    assert.equal(view.rubble.length, w.rubble.length);
    assert.equal(view.rubble[0].serial, w.rubble[0].serial);
    assert.ok(distance(-51.5, 1.15) < 2);
    assert.equal(front(w, -51.5, 1.15), front(view, -51.5, 1.15));
    const core = w.rubble[0];
    breach(g, core.x, 0.75, core.z);
    view.carving.sync(w.cuts);
    assert.equal(distance(-51.5, 1.15), 5);
    const switched = makeWorld(0);
    for (const c of w.cuts) applyCut(switched, c);
    assert.equal(front(w, -51.5, 1.15), front(switched, -51.5, 1.15));
    assert.equal(switched.falling.length, 0);
    assert.equal(makeWorld(0).rubble.length, 0);
    scene.traverse((o) => o.geometry?.dispose());
    mesh.geometry.dispose();
    mesh.dispose();
    mat.dispose();
    light.dispose();
}

function accessAndHeat() {
    for (let index = 0; index < 6; index++) {
        const g = createMatch({ index, botsOnly: true }), w = g.world;
        const [burning, ...rest] = w.burning;
        breach(g, burning.x, 1.15, burning.z);
        for (const a of w.walls)
            if (a.y === 0 && w.homes.includes(a.bearing)) breach(g, a.x, 1.15, a.z);
        advance(g, 65);
        assert.ok(w.rubble.length, 'expected rubble in ' + w.site.name);
        assert.deepEqual(w.burning, rest, 'a lost window still emits heat');
        for (const l of w.access) {
            assert.ok(clear(w, l.x, l.z, 0, 0.33), 'blocked ladder foot');
            for (const y of l.levels)
                assert.equal(floorAt(w, l.exitX ?? l.x - 1.29, l.z, y), y, 'lost dismount on ' + w.site.name);
        }
        for (const p of w.tunnel?.ports || [])
            for (const b of w.rubble)
                assert.ok(Math.abs(b.x - p.x) > p.half + b.w / 2 || Math.abs(b.z - p.z) > 1 + b.d / 2);
    }
}

function brokenAccess() {
    for (let index = 0; index < 6; index++) {
        const g = createMatch({ index, botsOnly: true }), w = g.world;
        const houses = w.structures.filter(s => s.roof);
        for (const { roof: l, lift } of houses) {
            const [a, b] = g.actors;
            Object.assign(a, { x: l.x, y: 6, z: l.z, rungs: l, climbing: true, shield: 60,
                crossing: { ladder: l, level: l.levels[0] }, perch: { lift: l } });
            breach(g, l.wall, 6, l.z);
            assert.ok(!w.access.includes(l) && w.access.includes(lift));
            assert.ok(!a.climbing && !a.crossing && !a.rungs && !a.perch);
            assert.ok(snapshot(g, w.cuts.length).lostLadders.includes(l.tag));
            move(g, a, 0, 0, 1 / 30);
            assert.ok(a.y < 6, 'climber suspended on missing rungs');
            Object.assign(b, { x: l.x, z: l.z, y: 0, yaw: l.side > 0 ? Math.PI : 0 });
            assert.equal(approach(w, b, 1, false), 0);
            assert.equal(station(g, b, 'order', { x: l.exitX, z: l.z, y: l.levels[0] }), null);
            assert.equal(w.cuts.filter(c => c[7] === LADDER && c[6] === l.tag).length, 1);
        }
        const fresh = createMatch({ index, botsOnly: true });
        assert.equal(fresh.world.access.filter(l => l.side).length, 2);
        const r = fresh.world.structures[1].roof;
        breach(fresh, r.wall, 4.1, r.z - r.end * 1.35);
        assert.ok(r.gaps[0][1] < r.levels[0]);
        advance(fresh, 12);
        assert.ok(r.gaps.at(-1)[1] > r.levels[0], 'grips survived loss of the roof edge');
        const { x, z, h } = w.slopes[9];
        blast(g, { x, y: h + 0.05, z, owner: 0, team: 0, kind: 'mortar' });
        const ground = floorAt(w, x, z, h);
        assert.ok(ground < h - 0.2 && clear(w, x, z, ground));
        assert.ok(Math.abs(trace(w, x, h + 1, z, 0, -1, 0, 2) - (h + 1 - ground)) < 1e-6);
    }
}

function groundAndRungs() {
    const g = match(), w = g.world, l = w.structures[0].roof;
    const x = -42.02, z = 0.03;
    blast(g, { x, y: 0.13, z, kind: 'mortar', owner: 0, team: 0 });
    const first = w.cuts.length;
    assert.ok(first > 1 && w.cuts.some(c => c[7] === PAVING));
    assert.equal(floorAt(w, x, z), -0.25);
    assert.equal(floorAt(w, x + 1.04, z), -0.125);
    assert.equal(floorAt(w, x + 1.6, z), 0);
    assert.equal(nearest(w, x, z, -0.25), nearest(w, x, z, 0));
    assert.equal(trace(w, x, -0.1, z, 0, 1, 0, 2), 2);
    const a = g.actors[0];
    Object.assign(a, { x, y: 0, z, vy: 0 });
    for (let i = 0; i < 12; i++) move(g, a, 0, 0, 1 / 30);
    assert.equal(a.y, -0.25);
    for (let i = 0; i < 24; i++) move(g, a, 3, 0, 1 / 30);
    assert.equal(a.y, 0);
    breach(g, l.wall, 6, l.z);
    for (const replay of [false, true]) {
        const scene = new Scene(), view = makeWorld(0);
        const mat = new MeshLambertMaterial(), light = new MeshBasicMaterial();
        view.carving = excavation(view, Batch, scene, mat);
        town(view, scene, mat, light);
        highGround(view, scene, mat, light, []);
        scene.updateMatrixWorld();
        const rail = l.x + (l.side > 0 ? -0.3 : 0.48);
        const metal = y => new Raycaster(new Vector3(rail + l.side * 0.4, y, l.z + 0.46),
            new Vector3(-l.side, 0, 0), 0, 0.55).intersectObjects(scene.children, true).length;
        assert.ok(metal(6));
        if (!replay) view.carving.sync(w.cuts.slice(0, first), g.events);
        view.carving.sync(w.cuts, replay ? [] : g.events);
        scene.updateMatrixWorld();
        assert.ok(!metal(6) && metal(2) && metal(10));
        assert.ok(!view.access.some(a => a.tag === l.tag));
        const hit = new Raycaster(new Vector3(x, 1, z), new Vector3(0, -1, 0), 0, 2)
            .intersectObjects(scene.children, true)[0];
        assert.ok(Math.abs(hit.point.y - floorAt(view, x, z)) < 0.001);
        assert.ok(Math.abs(trace(view, x, 1, z, 0, -1, 0, 2) - hit.distance) < 1e-6);
        scene.traverse(m => m.geometry?.dispose());
        mat.dispose();
        light.dispose();
    }
}

export function checkCollapse() {
    blastedWindow();
    brokenAccess();
    groundAndRungs();
    support();
    cover();
    floors();
    replay();
    accessAndHeat();
}
