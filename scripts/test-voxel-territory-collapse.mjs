import assert from 'node:assert/strict';
import { BoxGeometry, InstancedMesh, MeshBasicMaterial, MeshLambertMaterial, Raycaster, Scene, Vector3 } from 'three';
import { ladderLayout } from '../ui/js/desktop/apps/voxel-territory/rungs.js';
import { fell } from '../ui/js/desktop/apps/voxel-territory/timber.js';
import { looseTrim } from '../ui/js/desktop/apps/voxel-territory/trim-support.js';
import { settledStones } from '../ui/js/desktop/apps/voxel-territory/retention.js';
import { detached } from '../ui/js/desktop/apps/voxel-territory/stability.js';
import { structureSound } from '../ui/js/desktop/apps/voxel-territory/collapse-sound.js';
import { projectileView } from '../ui/js/desktop/apps/voxel-territory/projectile-view.js';
import { heatTick } from '../ui/js/desktop/apps/voxel-territory/heat.js';
import { activate, blast, equipmentTick, impactCover } from '../ui/js/desktop/apps/voxel-territory/devices.js';
import { settleBranches } from '../ui/js/desktop/apps/voxel-territory/tree-view.js';
import { applyCut, chipAt, DECOR, FALL, FRAME, TREE, RUBBLE, LADDER, PAVING, HILL } from '../ui/js/desktop/apps/voxel-territory/erosion.js';
import { spur } from '../ui/js/desktop/apps/voxel-territory/frostpass.js';
import { excavation } from '../ui/js/desktop/apps/voxel-territory/excavation.js';
import { bounceGrid, cutBounce } from '../ui/js/desktop/apps/voxel-territory/radiance.js';
import { fallingMasonry, rubbleMesh } from '../ui/js/desktop/apps/voxel-territory/collapse-view.js';
import { createMatch, move, snapshot } from '../ui/js/desktop/apps/voxel-territory/match.js';
import { Batch, machinery, town } from '../ui/js/desktop/apps/voxel-territory/scenery.js';
import { highGround } from '../ui/js/desktop/apps/voxel-territory/landview.js';
import { landscape } from '../ui/js/desktop/apps/voxel-territory/online-state.js';
import { mapVersion } from '../ui/js/desktop/apps/voxel-territory/online-wire.js';
import { approach, syncBreaks } from '../ui/js/desktop/apps/voxel-territory/landscape.js';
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

function lostBotFooting() {
    for (const tower of [false, true]) {
        const g = match(), w = g.world;
        const s = w.structures.find(b => b.tower === tower);
        const x = s.x - 0.85, z = s.z, y = s.levels[tower ? 0 : 1];
        const a = g.actors[0];
        const slab = w.frames[s.frame].parts.find(b => b.kind === 'landing' &&
            b.x0 < x && b.x1 > x && Math.abs(b.y + b.h - y) < 0.01);
        const cut = (end) => applyCut(w, [x - 0.94, y - 0.23, z - 0.94, end, y + 0.03, z + 0.94, slab.serial, 2]);
        const reset = () => Object.assign(a, { x, y, z, apex: y, vy: 0, hp: 140,
            strideX: 0, strideZ: 0, goal: null, perch: { lift: s.lift, x, y, z } });
        const step = () => { g.time += 1 / 30; steer(g, a, 1 / 30); };
        // A boot still catches the rim but the centre is over empty space.
        reset();
        cut(x + 0.27);
        assert.ok(floorAt(w, x, z, y) < y - 1);
        assert.equal(floorAt(w, x, z, y, false, 0.34), y);
        for (let i = 0; i < 12; i++) step();
        assert.equal(floorAt(w, a.x, a.z, y), y, 'bot stranded on the edge of a blast hole');
        assert.ok(a.x > x && a.x < x + 0.55 && a.y === y);
        // Remove the remaining lip. Waiting for orders, working on a repair
        // or holding a high position must never suspend gravity.
        cut(x + 0.94);
        for (const action of tower ? ['watch'] : ['wait', 'task', 'watch']) {
            reset();
            a.task = action === 'task' ? { kind: 'repair', last: g.time } : null;
            if (action === 'watch') a.goal = a.perch;
            const before = g.events.filter(e => e.type === 'land').length;
            step();
            assert.ok(a.y < y && a.vy < 0 && !a.task && !a.perch, 'missing initial fall for ' + action);
            for (let i = 0; i < 35 && a.vy; i++) step();
            assert.equal(a.y, tower ? 0 : s.levels[0]);
            assert.ok(a.vy === 0 && (tower ? !a.hp && a.down > g.time : a.hp < 140 && a.hp > 0));
            assert.equal(g.events.filter(e => e.type === 'land').length, before + 1);
        }
    }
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
    const pane = meshAt(x - 0.48, y - 0.64);
    assert.ok(pane.userData.windowGlass && pane.transparent && !pane.depthWrite && pane.opacity < 0.15);
    assert.equal(meshAt(next - 0.48, y - 0.64), pane);
    const through = new Raycaster(new Vector3(x - 0.48, y - 0.64, -10), new Vector3(0, 0, -1), 0, 3.8);
    assert.ok(through.intersectObjects(scene.children, true).every(h => h.object.material === pane),
        'opaque wall or trim behind the transparent pane');
    const sight = u => trace(w, u, y - 0.64, -10, 0, 0, -1, 3.8, null, true);
    assert.equal(sight(x - 0.48), 3.8);
    assert.ok(sight(x) < 3.8 && sight(x - 0.63) < 3.8, 'saw through a mullion or jamb');
    assert.ok(trace(w, x - 0.48, y - 0.64, -10, 0, 0, -1, 3.8) < 3.8, 'intact glass lost contact');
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
    assert.equal(meshAt(next - 0.48, y - 0.64), pane, 'neighbouring window lost its glass');
    assert.equal(meshAt(x - 0.63, y - 0.64), mat, 'intact jamb removed');
    blast(g, hit);
    assert.equal(w.cuts.filter(c => c[7] === 1).length, 1, 'same pane shattered twice');
    // A breach clipping the bottom of an intact pane must not create
    // additional walking clearance above the cut in the masonry.
    const backZ = -24;
    const low = { ...hit, x: -53.25, y: 0.6, z: backZ - 0.25 };
    const upperGlass = () => meshAt(low.x + 0.4, 2.4, backZ - 2, 1);
    assert.equal(upperGlass(), pane);
    blast(g, low);
    assert.equal(w.cuts.filter(c => c[7] === 1).length, 2, 'intact glass survived a glancing hit');
    view.carving.sync(w.cuts, g.events);
    scene.updateMatrixWorld();
    assert.equal(upperGlass(), undefined, 'glancing hit left a pane or backing in the aperture');
    for (const world of [w, view]) {
        assert.equal(trace(world, low.x, 2.4, backZ - 2, 0, 0, 1, 3.8), 3.8, 'invisible glass above breach');
        assert.ok(trace(world, low.x + 0.63, 2.4, backZ - 2, 0, 0, 1, 3.8) < 3.8, 'lost the jamb');
        assert.equal(trace(world, low.x, 1.15, backZ - 2, 0, 0, 1, 3.8), 3.8, 'breach still blocks sight');
    }
    assert.ok(!clear(w, low.x, backZ, 0, 0.45), 'broken glass widened the bot route');
    const backing = w.walls.find(a => a.block === 0 && a.z === backZ && low.x > a.x0 && low.x < a.x1);
    assert.equal(chipAt(w, backing, { tx: low.x + 0.63, ty: 2.4, tz: backing.z0 }, 2, -1), 'chip');
    scene.traverse(o => o.geometry?.dispose());
    pane.dispose();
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

function severedShafts() {
    const tested = new Set();
    for (let index = 0; index < 7; index++) {
        const g = createMatch({ index, botsOnly: true }), w = g.world;
        assert.equal(new Set(w.rungSets.map(l => l.tag)).size, w.rungSets.length);
        for (const l of w.rungSets) {
            if (l.side) continue;
            const kind = l.deck ? 'bridge' : l.tower ? 'tower' : 'house';
            if (tested.has(kind)) continue;
            tested.add(kind);
            const { x, z, top } = ladderLayout(l), y = top / 2;
            const a = g.actors[0];
            Object.assign(a, { x: l.x, y, z, rungs: l, climbing: true, shield: 60, vy: 0,
                landingAt: l, crossing: { ladder: l, level: top }, perch: { lift: l } });
            breach(g, x, y, z);
            assert.ok(l.gaps && !w.access.includes(l) && !w.ladders.includes(l));
            assert.ok(!a.rungs && !a.climbing && !a.crossing && !a.perch && !a.landingAt);
            assert.ok(snapshot(g).lostLadders.includes(l.tag));
            a.crossing = { ladder: l, level: top }; // A queued order from the previous tick.
            move(g, a, 0, 0, 1 / 30, 1);
            assert.ok(!a.climbing && !a.crossing && a.y < y);
            const replay = makeWorld(index);
            for (const c of w.cuts) applyCut(replay, c);
            assert.ok(replay.rungSets.find(r => r.tag === l.tag).gaps);
        }
    }
    assert.deepEqual(tested, new Set(['bridge', 'tower', 'house']));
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

function throughCeiling() {
    const g = match(), view = makeWorld(0);
    const scene = new Scene(), mat = new MeshLambertMaterial(), light = new MeshBasicMaterial();
    view.carving = excavation(view, Batch, scene, mat);
    const lamps = view.lights = town(view, scene, mat, light);
    highGround(view, scene, mat, light, lamps);
    // Look straight through three stacked landings from the first floor.
    const { x, z } = view.structures[1];
    const sky = () => {
        scene.updateMatrixWorld();
        const ray = new Raycaster(new Vector3(x, 4.4, z), new Vector3(0, 1, 0), 0, 12);
        return ray.intersectObjects(scene.children.filter(m => !m.isInstancedMesh && m.visible), true);
    };
    assert.ok(sky().length);
    assert.ok(lamps.some(l => l[0] === x && l[2] === z && l[1] > 4));
    for (const y of [6.4, 9.6, 12.8]) breach(g, x, y, z);
    advance(g, 9);
    view.carving.sync(g.world.cuts);
    assert.equal(sky().length, 0, 'floor finish or pendant light suspended across the breach');
    assert.ok(!lamps.some(l => l[0] === x && l[2] === z && l[1] > 4));
    assert.ok(lamps.some(l => l[0] === x && l[2] === z && l[1] < 4));
    assert.equal(trace(view, x, 4.4, z, 0, 1, 0, 12), 12);
    // A voxel failure can end exactly at the slab top under a projecting plank.
    const net = landscape({ index: 0, world: 1, checksum: mapVersion(view) });
    const slab = view.frames[10].parts.find(b => b.kind === 'landing' && b.x < x);
    const edge = slab.x, top = slab.y + slab.h;
    const cut = [edge - 1, slab.y, z - 1, edge + 1, top, z + 1, slab.serial, 2];
    net.apply({ world: 1, n: 1, batch: [[0, 0, 1, 0, 0, [cut]]] });
    view.carving.sync([...g.world.cuts, ...net.world.cuts]);
    scene.updateMatrixWorld();
    for (const [px, supported] of [[edge, false], [edge - 1.5, true]]) {
        const floor = floorAt(net.world, px, z, top, false, 0.34);
        assert.equal(floor === top, supported);
        const ray = new Raycaster(new Vector3(px, top + 0.3, z), new Vector3(0, -1, 0), 0, 0.4);
        assert.equal(ray.intersectObjects(scene.children.filter(m => !m.isInstancedMesh && m.visible), true).length > 0,
            supported, 'rendered planks disagree with the replicated floor');
    }
    scene.traverse(m => {
        m.geometry?.dispose();
        m.material?.dispose();
        if (m.isInstancedMesh) m.dispose();
    });
}

function bridgeBearings() {
    for (let index = 0; index < 7; index++) for (const side of [0, 1]) {
        const w = makeWorld(index), d = w.decks[side], slab = d.walkway;
        const g = createMatch({ index, botsOnly: true });
        const frame = g.world.frames[d.frame], post = d.supports[side];
        const cut = (b, x0, y0, x1, y1, type = 2) =>
            applyCut(g.world, [x0, y0, b.z0, x1, y1, b.z1, type === PAVING ? -1 : b.serial, type]);
        const rail = d.rails[0];
        cut(rail, rail.x - 0.1, 3.8, rail.x + 0.1, 4.1);
        advance(g, 2);
        assert.ok(!frame.failing, 'handrail was treated as a bearing');
        switch ((index + side) % 4) {
            case 0: cut(post, post.x0, 1, post.x1, 1.25, 0); break;
            case 1: cut(d.stairs, d.stairs.x1 - 0.7, 0, d.stairs.x1, 3.3); break;
            case 2: cut(slab, slab.x - 0.1, 2.9, slab.x + 0.1, 3.3); break;
            default: cut(post, post.x0, -0.5, post.x1, 0.1, PAVING); break;
        }
        advance(g, 1);
        assert.ok(frame.failing && !frame.gone, 'missing bridge strain on site ' + index);
        advance(g, 22);
        assert.ok(frame.gone && frame.parts.every(b => b.gone));
        for (const c of g.world.cuts) applyCut(w, c);
        assert.ok(!w.ladders.includes(d.lift) && d.rails.every(p => p.gone));
        assert.ok(floorAt(w, slab.x, slab.z, 3.2) < 3 && !w.frames[w.decks[1 - side].frame].gone);
    }
}

function structuralReplay() {
    for (let index = 0; index < 6; index++) {
        const g = createMatch({ index, botsOnly: true }), w = g.world;
        const s = w.structures[0];
        const frame = w.frames[s.frame], tower = w.frames.find(f => f.kind === 'tower');
        const bridge = w.frames[w.decks[0].frame];
        const standard = w.frames.find(f => f.parts.some(a => a.kind === 'roof'));
        for (const f of w.frames) assert.equal(detached(f).length, 0, 'unconnected new structure');
        const level = s.levels[1];
        breach(g, s.x, level, s.z);
        advance(g, 1);
        assert.equal(floorAt(w, s.x, s.z, level), s.levels[0]);
        assert.equal(trace(w, s.x, level + 0.6, s.z, 0, -1, 0, 1.4), 1.4);
        assert.equal(floorAt(w, s.x - 3, s.z, level), level, 'lost neighbouring boards');
        const roof = standard.parts.find(a => a.kind === 'roof');
        assert.ok(trace(w, roof.x, roof.y + 1, roof.z, 0, -1, 0, 2) < 1);
        breach(g, roof.x, roof.y, roof.z);
        advance(g, 1);
        assert.equal(trace(w, roof.x, roof.y + 1, roof.z, 0, -1, 0, 2), 2);
        // Keep all ground supports. Cut a ring around an island of floor.
        const level3 = s.levels[2];
        const slab = frame.parts.find(a => a.kind === 'landing' && Math.abs(a.y + a.h - level3) < 0.01 && a.x0 < s.x);
        for (const k of [-1, 1]) {
            const x = s.x + 0.8 * k, z = s.z + 0.8 * k;
            applyCut(w, [x - 0.16, slab.y - 0.04, s.z - 1, x + 0.16, level3 + 0.05, s.z + 1, slab.serial, 2]);
            applyCut(w, [s.x - 1, slab.y - 0.04, z - 0.16, s.x + 1, level3 + 0.05, z + 0.16, slab.serial, 2]);
        }
        assert.equal(floorAt(w, s.x, s.z, level3), level3);
        advance(g, 1);
        assert.ok(floorAt(w, s.x, s.z, level3) < level3 && !frame.failing);
        assert.equal(detached(frame).length, 0);
        const actor = g.actors[0];
        actor.rungs = s.lift;
        actor.climbing = true;
        const failures = [frame, tower, bridge, w.landmark];
        for (const f of failures) for (const b of f.supports)
            applyCut(w, [b.x0, 0.45, b.z0, b.x1, 0.94, b.z1, b.serial, 2]);
        advance(g, 1);
        for (const f of failures) assert.ok(f.failing && !f.gone, 'missing failure delay');
        advance(g, 18);
        assert.ok(!actor.rungs && !actor.climbing);
        for (const f of failures) {
            assert.ok(f.gone && f.parts.every(b => b.gone && !b.solids.length));
            assert.ok(f.access.every(l => l.gaps && !w.access.includes(l) && !w.ladders.includes(l)));
        }
        assert.ok(!w.frames[w.structures[1].frame].gone, 'lost independent building');
        advance(g, 74);
        assert.equal(w.cuts.filter(c => c[7] === FRAME).length, failures.length);
        const state = snapshot(g), copy = makeWorld(index);
        for (const c of state.cuts) applyCut(copy, c);
        assert.deepEqual(copy.frames.filter(f => f.gone).map(f => f.index), state.lostFrames);
        for (const f of failures) {
            assert.ok(floorAt(copy, f.x, f.z, 25) < 3, 'floating floor on replay');
            assert.equal(trace(copy, f.x, 25, f.z, 0, -1, 0, 22), 22, 'floating collision after replay');
        }
        assert.ok(w.rubble.length && w.rubble.length === copy.rubble.length);
        const fire = w.debris.find(f => f.support !== undefined);
        assert.ok(fire && fire.life === 18, 'missing structural fire');
        const b = w.walls[fire.support];
        applyCut(w, [b.x0, 0, b.z0, b.x1, b.h, b.z1, b.serial, 2]);
        heatTick(g);
        assert.ok(!w.debris.includes(fire), 'burning air over removed rubble');
        assert.equal(state.events.filter(e => e.whole && e.type === 'collapse').length, failures.length);
        assert.equal(state.events.filter(e => e.whole && e.type === 'settle').length, failures.length);
    }
}

function fallingTree() {
    const g = match(), w = g.world, a = w.trees[0];
    const hit = { box: a, distance: 1, range: 1, axis: 0 };
    const contact = { tx: a.x0, ty: 1, tz: a.z };
    for (const kind of ['launcher', 'mortar']) {
        const one = match(), t = one.world.trees[0];
        blast(one, { owner: 0, team: 0, kind, x: t.x0 - 0.02, y: 1.2, z: t.z });
        assert.ok(t.gone && t.fall, kind + ' did not fell the tree');
    }
    for (let i = 0; i < 9; i++) {
        impactCover(g, hit, { ...contact }, 1, 0, 0, i % 2 ? 80 : 16, g.actors[0]);
        advance(g, 1);
        assert.ok(!a.gone && !a.fall && !w.cuts.some(c => c[7] === TREE));
    }
    assert.equal(a.trunkHits, 9);
    assert.ok(!w.trees[1].trunkHits);
    impactCover(g, hit, contact, 1, 0, 0, 16, g.actors[0]);
    assert.ok(a.gone && a.fall && g.events.some(e => e.type === 'timber'));
    assert.equal(w.cuts.filter(c => c[7] === TREE).length, 1);
    const view = makeWorld(0), scene = new Scene(), mat = new MeshBasicMaterial();
    view.carving = excavation(view, Batch, scene, mat);
    town(view, scene, mat, mat);
    view.carving.sync(w.cuts);
    view.animateTrees(0.7);
    const node = scene.getObjectByName('Falling tree 0');
    assert.ok(node.visible && node.quaternion.w > 0.1 && node.quaternion.w < 1);
    const contactTime = w.falling.find(piece => piece.timber && piece.serial === a.serial).land;
    advance(g, 90);
    view.carving.sync(w.cuts);
    const crown = scene.getObjectByName('Fallen crown 0');
    assert.ok(!node.visible && crown?.visible && crown.children.length > 0);
    const [, ux, uz, extent, pivot] = a.fall;
    const trunk = scene.getObjectByName('Fallen trunk 0');
    assert.ok(trunk?.children.length && trunk.children.every(mesh => mesh.geometry.index.count));
    const tip = new Vector3(a.x + ux * extent, 0, a.z + uz * extent);
    const lift = age => {
        view.animateTrees(contactTime + age);
        const height = trunk.localToWorld(tip.clone()).y;
        assert.ok(Math.abs(crown.localToWorld(tip.clone()).y - height) < 1e-6);
        assert.ok(height >= -1e-6 && height < 0.19);
        return height;
    };
    assert.ok(lift(0) < 1e-6 && lift(0.05) < 1e-6 && crown.scale.y < 0.94);
    const arc = Array.from({ length: 90 }, (_, i) => lift(0.05 + i / 120));
    const peaks = arc.filter((v, i) => v > arc[i - 1] && v >= arc[i + 1]);
    assert.ok(peaks.length === 2 && peaks[0] > 0.06 && peaks[1] > 0 && peaks[1] < peaks[0] * 0.2);
    assert.ok(arc.at(-1) === 0 && crown.scale.y === 1 && trunk.quaternion.w === 1);
    view.animateTrees(g.time);
    const stump = w.rubble.find(r => r.timber?.[2] === -1);
    assert.ok(stump && stump.h === pivot && w.rubble.some(r => r.timber?.[2] > 0));
    let foliage = 0, high = 0;
    for (const mesh of crown.children) {
        const points = mesh.geometry.attributes.position;
        for (let k = 0; k < points.count; k++) {
            const x = points.getX(k) - a.x, z = points.getZ(k) - a.z;
            if (Math.hypot(x - ux * extent, z - uz * extent) < 3) foliage++;
            high = Math.max(high, points.getY(k));
            assert.ok(points.getY(k) >= 0);
        }
    }
    assert.ok(foliage > 500 && high > 1, 'the crown disappeared or was flattened');
    view.animateTrees(g.time + 60);
    assert.ok(crown.visible && crown.parent === scene);
    assert.deepEqual(view.rubble.map(r => r.timber), w.rubble.map(r => r.timber));
    assert.equal(trace(w, a.x - 0.5, 1.7, a.z, 1, 0, 0, 1), 1);
    // A graphics switch after impact goes straight to the settled Ultra
    // crown, without first stepping the animation or duplicating the foliage.
    const replay = makeWorld(0), target = new Scene();
    replay.carving = excavation(replay, Batch, target, mat);
    town(replay, target, mat, mat, { matter() {} });
    replay.carving.sync(w.cuts);
    replay.animateTrees(g.time + 60);
    assert.deepEqual(replay.trees[0].fall, a.fall);
    assert.equal(target.children.filter(m => m.name === crown.name && m.visible && m.children.length).length, 1);
    assert.ok(!target.getObjectByName(node.name).visible);
    target.traverse(m => m.geometry?.dispose());

    const sample = match();
    const heights = sample.world.trees.map(tree => {
        fell(sample, tree, -1, 0);
        return tree.fall[4];
    });
    assert.ok(Math.min(...heights) < 0.35 && Math.max(...heights) > 0.8, 'uniform stump heights');
    scene.traverse(m => m.geometry?.dispose());
    mat.dispose();
}

function severSupports(w, frame) {
    for (const b of frame.supports)
        applyCut(w, [b.x0, 0.45, b.z0, b.x1, 0.94, b.z1, b.serial, 2]);
}

function gantries() {
    for (let index = 0; index < 6; index++) {
        for (const raised of [false, true]) {
            const g = createMatch({ index, mode: raised ? 'panzerfaust' : 'objective' });
            const w = g.world, { beam, posts, frame } = w.gate, [x, z] = w.site.gate;
            const post = posts[index % 2];
            assert.equal(w.open, raised);
            assert.ok(trace(w, x - 2, raised ? 6 : 1, z, 1, 0, 0, 4) < 4);
            applyCut(w, [post.x0, 0.6, post.z0, post.x0 + 0.1, 0.8, post.z1, post.serial, 2]);
            advance(g, 1);
            assert.ok(!frame.failing, 'a notch cannot break the entire gate');
            if (raised) breach(g, post.x, 0.8, post.z);
            else applyCut(w, [beam.x0, beam.y, z - 0.5, beam.x1, beam.y + beam.h, z + 0.5, beam.serial, 2]);
            advance(g, 1);
            assert.ok(frame.failing && !frame.gone);
            advance(g, 20);
            assert.ok(frame.gone && frame.parts.every(a => a.gone));
            const state = snapshot(g);
            assert.ok(state.gateGone && state.lostFrames.includes(frame.index));
            assert.equal(state.events.filter(e => e.type === 'collapse' && e.code === 'gate').length, 1);
            assert.equal(g.stage, 0, 'physical damage completed an objective');
            assert.equal(clear(w, x, z), true);
            for (const h of [1, 4.2, 6])
                assert.equal(trace(w, x - 2, h, z, 1, 0, 0, 4), 4, 'retired gate still occludes rays');
            if (index || !raised) continue;
            // Replay on both sides of a quality change. Include the rotating
            // leaf, the lights and a neighbouring building with a long cable.
            const house = w.frames[0];
            severSupports(w, house);
            advance(g, 21);
            assert.ok(house.gone);
            const events = state.events.concat(snapshot(g).events);
            for (const live of [true, false]) {
                const scene = new Scene(), mat = new MeshLambertMaterial(), light = new MeshBasicMaterial();
                const view = makeWorld(index);
                view.carving = excavation(view, Batch, scene, mat);
                const members = [], register = view.carving.register;
                view.carving.register = (mesh, boxes) => {
                    register(mesh, boxes);
                    boxes.forEach((b, i) => {
                        if (b.frame === view.gate.frame || b.frame === view.frames[0] || b.cable?.includes(view.frames[0]))
                            members.push({ mesh, i });
                    });
                };
                const lamps = town(view, scene, mat, light, live ? { matter() {} } : null);
                highGround(view, scene, mat, light, lamps);
                const update = machinery(view, scene, mat, light);
                update(state, 0);
                const leaf = scene.getObjectByName('Checkpoint gate');
                assert.ok(leaf.visible && leaf.position.y === 4 && members.length > 200);
                if (live) {
                    const tree = scene.getObjectByName('Falling tree ' + (view.trees.length - 1));
                    for (const mesh of tree.children) {
                        mesh.geometry.computeBoundingBox();
                        assert.ok(mesh.geometry.boundingBox.max.x < 7 && mesh.geometry.boundingBox.min.x > -7,
                            'facade ivy was attached to the last tree');
                    }
                    view.carving.sync(state.cuts, events);
                }
                view.carving.sync(w.cuts, live ? events : []);
                update(state, 2);
                assert.ok(!leaf.visible && view.gate.frame.gone);
                assert.ok(members.every(({ mesh, i }) => mesh.geometry.index.array[i * 36 + 2] === 0),
                    'surviving triangles on a released assembly');
                assert.ok(!view.frames[1].gone);
                if (live) assert.ok(events.find(e => e.code === 'gate' && e.type === 'collapse')
                    .masonry.pieces.some(b => b[4] > 7), 'raised leaf did not fall');
                scene.traverse(m => m.geometry?.dispose());
                mat.dispose();
                light.dispose();
            }
        }
    }
}

function fallingDamage() {
    const place = (a, x, y, z) => Object.assign(a, { x, y, z, height: 1.75, hp: 120, shield: 0, braced: 0 });
    const g = createMatch(), w = g.world, s = w.structures[0], [lower, upper] = s.levels;
    const slab = w.frames[s.frame].parts.find(b => b.kind === 'landing' && Math.abs(b.y + b.h - upper) < 0.01 && b.x0 < s.x);
    // The impact is from the isolated slab itself, with no blast or fire.
    for (const k of [-1, 1]) {
        const x = s.x + 1.1 * k, z = s.z + 1.1 * k;
        applyCut(w, [x - 0.16, upper - 0.2, s.z - 1.3, x + 0.16, upper + 0.05, s.z + 1.3, slab.serial, 2]);
        applyCut(w, [s.x - 1.3, upper - 0.2, z - 0.16, s.x + 1.3, upper + 0.05, z + 0.16, slab.serial, 2]);
    }
    const [player, protectedBot, outside, shielded, escaping] = g.actors;
    place(player, s.x, lower, s.z);
    place(protectedBot, s.x, 0, s.z);
    place(outside, s.x + 3, lower, s.z);
    place(shielded, s.x, lower, s.z).shield = 2;
    place(escaping, s.x, lower, s.z);
    for (let i = 0; i < 7; i++) {
        advance(g, 1);
        steer(g, escaping, 1 / 30);
        steer(g, protectedBot, 1 / 30);
    }
    assert.equal(player.hp, 120, 'crushed before physical contact');
    assert.ok(escaping.escape, 'upper floor failed to react to falling masonry');
    assert.equal(protectedBot.escape, null, 'safe under an intact intermediate floor');
    for (let i = 0; i < 55; i++) {
        advance(g, 1);
        steer(g, escaping, 1 / 30);
    }
    assert.equal(escaping.y, lower, 'escape ran off a ledge');
    assert.ok(player.human && player.hp > 0 && player.hp < 120 && player.hitAt > 0);
    assert.equal(g.events.filter(e => e.type === 'crush' && e.id === player.id).length, 1);
    for (const a of [protectedBot, outside, shielded, escaping]) assert.equal(a.hp, 120);

    const tower = w.structures[2], frame = w.frames[tower.frame];
    place(player, tower.x, 0, tower.z);
    place(outside, tower.x - 0.8, 0, tower.z);
    severSupports(w, frame);
    advance(g, 16);
    assert.equal(player.hp, 120);
    advance(g, 68);
    for (const a of [player, outside]) {
        assert.ok(!a.hp && a.down > g.time && a.deaths === 1);
        assert.equal(g.events.filter(e => e.type === 'down' && e.id === a.id).length, 1);
    }
    assert.deepEqual(g.score, [0, 0]);
    const partial = createMatch();
    const bot = partial.actors[1];
    breach(partial);
    place(bot, -52.2, 0, -11.3);
    advance(partial, 49);
    assert.ok(bot.hp < 120 && partial.events.some(e => e.type === 'crush' && e.id === bot.id));
}

function flightAndSound() {
    const g = createMatch({ index: 0, mode: 'panzerfaust' }), p = g.actors[g.player];
    Object.assign(p, { x: -43, y: 0, z: -7, yaw: 0.13, pitch: 0.21, next: 0 });
    assert.ok(activate(g, p, 'launcher'));
    advance(g, 3);
    const state = snapshot(g), meshes = [];
    const render = projectileView(n => {
        const mesh = new InstancedMesh(new BoxGeometry(), new MeshBasicMaterial(), n);
        meshes.push(mesh);
        return mesh;
    });
    render(state, g.time, [], false, false);
    const [body, trail] = meshes;
    assert.ok(body.count >= 5 && trail.count > 4);
    const near = body.instanceMatrix.array.slice(12, 15);
    assert.ok(near.every(Number.isFinite));
    const m = state.shells[0];
    assert.ok(near[1] > m.y && m.owner === g.player);
    state.camera = { x: 0, y: 10, z: 0 };
    render(state, g.time, [], false, false);
    assert.ok(Math.abs(body.instanceMatrix.array[13] - m.y) < 0.001);
    render(state, g.time, [], true, false);
    assert.equal(body.count + trail.count, 0);
    for (const mesh of meshes) {
        mesh.geometry.dispose();
        mesh.material.dispose();
        mesh.dispose();
    }
    const sounds = [];
    const play = (id, gain, delay, rate) => {
        sounds.push(id);
        assert.ok(gain > 0 && delay >= 0 && rate > 0 && rate < 2);
    };
    for (const type of ['strain', 'timber', 'collapse', 'settle'])
        structureSound({ type, z: 3, whole: true, duration: 1.8, panes: [{}] }, 6, play);
    structureSound({ type: 'settle', z: 2, code: 'timber' }, 12, play);
    structureSound({ type: 'settle', z: 0, whole: false }, 50, play);
    assert.deepEqual(sounds, ['strain', 'trunk-snap', 'timber', 'fall', 'glass', 'impact', 'rubble', 'branches']);
}

function wallFittings() {
    const w = makeWorld(0), scene = new Scene(), mat = new MeshLambertMaterial(), light = new MeshBasicMaterial();
    const mounts = new Map(), carving = excavation(w, Batch, scene, mat);
    w.carving = { ...carving, register(mesh, boxes) {
        carving.register(mesh, boxes);
        boxes.forEach((b, i) => {
            if (!b.mount) return;
            if (!mounts.has(b.mount)) mounts.set(b.mount, []);
            mounts.get(b.mount).push(() => mesh.geometry.index.array[i * 36 + 1] !== 0);
        });
    } };
    town(w, scene, mat, light);
    const racks = [...mounts].filter(([p, parts]) => p[1] === 1.938 && parts.length > 20);
    const support = ([x, y, z]) => w.walls.find(a => x > a.x0 && x < a.x1 && z > a.z0 && z < a.z1 &&
        y > a.y && y < a.y + a.h);
    const [pin, coat] = racks.find(([p]) => support(p).kind === 'panel');
    const [second, neighbor] = racks.find(([p]) => support(p).kind === 'panel' && support(p) !== support(pin));
    assert.ok(coat.every(visible => visible()) && neighbor.every(visible => visible()));
    syncBreaks(w, [support(pin).id]);
    assert.ok(!coat.some(visible => visible()), 'coat survived a broken panel without cuts');
    assert.ok(neighbor.every(visible => visible()), 'unrelated coat was removed');
    const [x, y, z] = second;
    // Remove just the mounting point behind the rack, clear of the fabric.
    carving.sync([[x - 0.03, y - 0.03, z - 0.03, x + 0.03, y + 0.03, z + 0.03, support(second).serial, 2]]);
    assert.ok(!neighbor.some(visible => visible()), 'coat survived a severed attachment');
    scene.traverse(m => m.geometry?.dispose());
    mat.dispose();
    light.dispose();
}

function groundedRubble() {
    // A crater anywhere on the map causes a footing check at registration,
    // before an intact pile has a list of individual collision fragments.
    for (const gate of [true, false]) for (const replay of [false, true]) {
        const map = makeWorld(4), root = new Scene(), mat = new MeshLambertMaterial();
        const carving = map.carving = excavation(map, Batch, root, mat);
        const edits = [
            [12, -1.5, 12, 14, 0.1, 14, -1, PAVING],
            [-0.62, 0, -0.84, 0.62, 1.4, 0.84, gate ? map.gate.frame.serial : -1, RUBBLE],
        ];
        if (!replay) carving.sync(edits);
        edits.push([-3, 0.29, -3, 3, 0.57, 3, map.rubble[0]?.serial ?? map.walls.length, 2]);
        const masonry = { first: 2, end: 3 };
        carving.sync(edits, [{ masonry }]);
        assert.ok(masonry.pieces.some(b => b[1] >= 0.57), 'upper courses stayed suspended after a prior crater');
        let visible = 0;
        for (const { geometry: g } of root.children) {
            for (const i of g.index.array) if (i) {
                assert.ok(g.attributes.position.getY(i) < 0.291, 'floating gate or rubble');
                visible++;
            }
            g.dispose();
        }
        assert.ok(visible, 'supported base disappeared');
        mat.dispose();
    }
    const w = makeWorld(0), scene = new Scene();
    const log = [[-1.1, 0, -0.85, 1.1, 1.2, 0.85, -1, RUBBLE]];
    w.carving = excavation(w, Batch, scene, new MeshLambertMaterial());
    w.carving.sync(log);
    const pile = w.rubble[0];
    for (const h of [0.23, 0.68, 0.87, 1.2, 1.65]) {
        const stones = [];
        rubbleMesh({ box(x, y, z, w, h, d) {
            assert.ok(h > 0);
            if (y - h / 2 > 0.003) assert.ok(stones.some(b =>
                Math.abs(b.x - x) < (b.w + w) / 2 && Math.abs(b.z - z) < (b.d + d) / 2 &&
                b.top >= y - h / 2 - 0.001), 'stone generated without support');
            stones.push({ x, z, w, d, top: y + h / 2 });
        } }, { ...pile, h }, w.site);
    }
    const hit = { first: 1, end: 2 };
    log.push([-3, 0.24, -3, 3, 0.39, 3, pile.serial, 2]);
    w.carving.sync(log, [{ masonry: hit }]);
    assert.ok(hit.pieces.some(b => b[1] > 0.4), 'upper stones did not drop');
    for (const mesh of scene.children) {
        const g = mesh.geometry;
        for (const i of g.index.array) if (i) assert.ok(g.attributes.position.getY(i) <= 0.241, 'floating remnant');
        g.dispose();
    }
}

function deepCrater() {
    const w = makeWorld(1), scene = new Scene(), material = new MeshLambertMaterial();
    w.carving = excavation(w, Batch, scene, material);
    const brush = new Batch(null, w.carving);
    brush.underbrush = true;
    brush.box(0, 0.6, 0, 0.8, 0.6, 0.8, 0x536431);
    brush.finish(scene, material);
    const pile = [-1, 0, -0.75, 1, 1.15, 0.75, -1, RUBBLE];
    const log = [[0, 0.5, -1, 1, 1, 1, -1, DECOR], pile];
    w.carving.sync(log);
    assert.ok(!w.rubble[0].gone);
    log.push([-2, -1.5, -2, 2, 0.2, 2, -1, PAVING]);
    w.carving.sync(log);
    assert.ok(w.rubble[0].gone && !w.rubble[0].solids.length);
    for (const mesh of scene.children)
        assert.ok(!mesh.geometry.index.array.some(Boolean), 'suspended stones or partially cut brush');
    log.push(pile);
    w.carving.sync(log);
    assert.equal(w.rubble[1].y, -1.5);
    const copy = makeWorld(1);
    for (const cut of log) applyCut(copy, cut);
    assert.deepEqual(copy.rubble.map(b => [b.y, b.gone]), w.rubble.map(b => [b.y, b.gone]));
    const crown = [[0, 2, 0, 0.4, 2.2, 0.4], [0, 0.7, 0, 0.5, 1.2, 0.5], [2.4, 0.6, 0, 3, 0.9, 0.5]];
    const [upper, lower, rim] = crown;
    settleBranches(w, crown);
    assert.ok(Math.abs(lower[1] + 1.5) < 1e-6 && Math.abs(rim[1]) < 1e-6 &&
        Math.abs(upper[1] - lower[4]) < 1e-6, 'each bough must touch its support');
    for (const mesh of scene.children) mesh.geometry.dispose();
    material.dispose();
}

function detachedTrim() {
    const group = { changed: new Map() };
    const post = { box: [0, 0, 0, 1, 1, 1], group };
    const platform = { box: [0, 1.01, 0, 2, 1.16, 1], group };
    const rim = { box: [2, 1.16, 1, 2.8, 1.4, 2], group };
    const frame = { parts: [{ solids: [[0, 1.06, 0, 1, 1.16, 1]] }] };
    assert.deepEqual([...looseTrim(frame, [post, platform, rim]).keys()], [rim]);
    group.changed.set(post, []);
    assert.ok(looseTrim(frame, [post, platform]).has(platform), 'unrooted collision proxy');

    const w = makeWorld(1), history = { inView: () => true };
    const geo = new BoxGeometry(), material = new MeshBasicMaterial();
    const pool = n => Object.assign(new InstancedMesh(geo, material, n), { count: 0 });
    const stones = settledStones(w, pool, history), source = pool(1);
    source.count = 1;
    source.setColorAt(0, material.color);
    source.matrix.makeScale(2, 0.1, 0.6).setPosition(0, 1, 0);
    source.setMatrixAt(0, source.matrix);
    assert.ok(!stones.keep(source), 'a bounding sphere cannot hold a horizontal plank in the air');
    source.matrix.setPosition(0, 0.05, 0);
    source.setMatrixAt(0, source.matrix);
    assert.ok(stones.keep(source));
    stones.update(false);
    applyCut(w, [-1, -1.5, -1, 1, 0.2, 1, -1, PAVING]);
    stones.update(false);
    assert.equal(history.stones.length, 0, 'retained piece over crater');
    geo.dispose();
    material.dispose();
}

function hillCraters() {
    for (let index = 0; index < 7; index++) {
        const g = createMatch({ index, botsOnly: true }), w = g.world;
        const { x, z } = w.pass ? spur : w.slopes[9];
        const top = floorAt(w, x, z), i = cell(x, z);
        const strike = kind => blast(g, { x, y: floorAt(w, x, z) + 0.08, z, kind, owner: 0, team: 0 });
        const ground = () => floorAt(w, x, z);
        for (let j = 0; j < 3; j++) {
            const before = ground();
            strike('mortar');
            assert.ok(ground() < before - 0.2 && clear(w, x, z, ground()));
            assert.ok(Math.abs(w.level[i] - ground()) < 1e-5);
            assert.ok(w.walk[i]);
        }
        assert.ok(w.cuts.some(c => c[7] === HILL));
        const reachable = new Set([i]);
        for (const n of reachable) {
            for (const k of w.links[n]) reachable.add(k);
            if (reachable.size > 200) break;
        }
        assert.ok(reachable.size > 200, 'isolated bot in crater on ' + index);
        const player = { ...g.actors[0], x, z, y: ground(), vy: 0, human: true };
        for (let j = 0; j < 35; j++) move(g, player, 3, 0, 1 / 30);
        assert.ok(player.x > x + 3, 'blocked crater exit on ' + index);
        if (index !== 0 && !w.pass) continue;
        const scene = new Scene(), view = makeWorld(index);
        const mat = new MeshLambertMaterial(), light = new MeshBasicMaterial();
        view.carving = excavation(view, Batch, scene, mat);
        highGround(view, scene, mat, light, []);
        // Rebuild a late viewer, then apply a new strike incrementally.
        for (const live of [false, true]) {
            if (live) strike(w.pass ? 'support' : 'launcher');
            view.carving.sync(w.cuts, live ? g.events : []);
            scene.updateMatrixWorld();
            const hit = new Raycaster(new Vector3(x, top + 1, z), new Vector3(0, -1, 0), 0, top + 2)
                .intersectObjects(scene.children, true)[0];
            assert.ok(Math.abs(hit.point.y - ground()) < 0.001);
            if (index === 0) {
                const lip = w.slopes[9].z0 - 0.004;
                const edge = new Raycaster(new Vector3(x, top + 1, lip), new Vector3(0, -1, 0), 0, top + 2)
                    .intersectObjects(scene.children, true)[0];
                assert.ok(Math.abs(edge.point.y - floorAt(w, x, lip)) < 0.001, 'unsupported grass over the crater');
            }
            assert.equal(floorAt(view, x, z), ground());
            for (let dx = -16; dx <= 16; dx++) for (let dz = -16; dz <= 16; dz++) {
                const u = Math.round(x) + dx / 8, v = Math.round(z) + dz / 8;
                const contact = {};
                const surface = top + 1 - trace(view, u, top + 1, v, 0, -1, 0, top + 2, contact);
                if (contact.box?.kind === 'rock') continue; // Exposed bedrock beside the Frostpass firing position.
                assert.ok(Math.abs(surface - floorAt(w, u, v)) < 1e-5, 'hill edge at ' + [index, u, v]);
            }
        }
        scene.traverse(m => m.geometry?.dispose());
        mat.dispose();
        light.dispose();
    }
}

export function checkCollapse() {
    hillCraters();
    lostBotFooting();
    detachedTrim();
    bridgeBearings();
    deepCrater();
    groundedRubble();
    wallFittings();
    gantries();
    fallingDamage();
    throughCeiling();
    structuralReplay();
    fallingTree();
    flightAndSound();
    blastedWindow();
    brokenAccess();
    severedShafts();
    groundAndRungs();
    support();
    cover();
    floors();
    replay();
    accessAndHeat();
}
