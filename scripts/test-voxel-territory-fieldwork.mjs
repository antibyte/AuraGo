import assert from 'node:assert/strict';
import { steer, think } from '../ui/js/desktop/apps/voxel-territory/squad.js';
import { strikeRefuge } from '../ui/js/desktop/apps/voxel-territory/evacuation.js';
import { revive } from '../ui/js/desktop/apps/voxel-territory/supplies.js';
import { createMatch, snapshot, step } from '../ui/js/desktop/apps/voxel-territory/match.js';
import { activate, blast, equipmentTick } from '../ui/js/desktop/apps/voxel-territory/devices.js';
import { pressure, pressureStep } from '../ui/js/desktop/apps/voxel-territory/pressure.js';
import { airTarget, aircraft } from '../ui/js/desktop/apps/voxel-territory/airstrike.js';
import { flyover } from '../ui/js/desktop/apps/voxel-territory/flyover.js';
import { fragmentRays, chipSurvivors } from '../ui/js/desktop/apps/voxel-territory/shrapnel.js';
import { applyCut, burstGlass, breach, chipAt, FALL, streetHeight } from '../ui/js/desktop/apps/voxel-territory/erosion.js';
import { trace, floorAt, makeWorld } from '../ui/js/desktop/apps/voxel-territory/world.js';
import { sites } from '../ui/js/desktop/apps/voxel-territory/maps.js';
import { Scene, Box3, Vector3 } from 'three';

// Advance only the medic in fixtures that exercise an unrelated system.
export function completeRevive(g, medic) {
    const start = g.time;
    for (let frame = 0; frame < 105; frame++) {
        g.time = start + frame / 30;
        assert.equal(revive(g, medic), false, 'revive completed early');
    }
    g.time = start + 3.5;
    g.tick = Math.round(g.time * 120);
    return revive(g, medic);
}

function fixture(role, index = 0, teamSize = 8) {
    const g = createMatch({ role, index, teamSize });
    const a = g.actors[g.player];
    for (const other of g.actors) if (a !== other) other.hp = other.down = other.respawn = 0;
    Object.assign(a, { x: -56, y: 0, z: 0, yaw: 0, pitch: -0.15, shield: 0 });
    return [g, a];
}

function attend() {
    for (const distance of [0.08, 2.12]) {
        const [g, medic] = fixture(1);
        Object.assign(medic, { human: false, yaw: Math.PI });
        const patient = Object.assign(g.actors[2], { down: 30, x: medic.x + distance, y: 0, z: 0 });
        const start = g.time;
        assert.equal(revive(g, medic), false);
        for (let frame = 0; frame <= 105; frame++) {
            g.time = start + frame / 30;
            steer(g, medic, 1 / 30);
            if (frame === 45) {
                const gap = Math.hypot(patient.x - medic.x, patient.z - medic.z);
                assert.ok(gap > 0.55 && gap < 0.73, 'treatment distance ' + gap);
                assert.ok(Math.cos(medic.yaw) > 0.99 && medic.pitch < -0.5);
            }
            if (frame < 105) assert.equal(patient.hp, 0);
        }
        assert.ok(patient.hp > 0 && !snapshot(g).actors[medic.id].work);
    }
}

function simultaneousCare() {
    const [g, first] = fixture(1, 0, 16);
    const second = g.actors.find(a => a.team === first.team && a.role === 1 && a !== first);
    Object.assign(first, { x: -56.66, yaw: 0 });
    Object.assign(second, { x: -55.34, y: 0, z: 0, yaw: Math.PI, hp: 100 });
    const patient = Object.assign(g.actors[2], { x: -56.06, y: 0, z: 0, down: 30 });
    revive(g, first);
    revive(g, second);
    assert.equal(first.task.target, patient);
    assert.equal(second.task, null, 'two syringes on one casualty');
    assert.equal(patient.owner, first.id);

    // Let go and hand over immediately, without inheriting elapsed work.
    g.time = 0.025;
    first.task = null;
    revive(g, second);
    assert.equal(second.task.target, patient);
    assert.equal(second.task.until, g.time + 3.5);
    second.task = null;
    first.human = false;
    const other = Object.assign(g.actors[3], { x: -55.94, y: 0, z: 0, down: 30 });
    revive(g, first);
    revive(g, second);
    assert.equal(first.task.target, patient);
    assert.equal(second.task.target, other);
    const start = g.time;
    for (let frame = 0; frame <= 105; frame++) {
        g.time = start + frame / 30;
        if (frame === 30) [patient.x, other.x] = [other.x, patient.x];
        steer(g, first, 1 / 30);
        steer(g, second, 1 / 30);
        if (frame >= 12 && frame < 105) {
            assert.equal(first.task.target, patient);
            assert.equal(second.task.target, other);
            assert.ok(Math.hypot(first.x - second.x, first.z - second.z) > 1.4);
            assert.equal(g.revived, 0);
        }
    }
    assert.ok(patient.hp && other.hp);
    assert.equal(g.revived, 2);
    assert.equal(first.syringes, 9);
    assert.equal(second.syringes, 9);
}

function work() {
    const [g, a] = fixture(1);
    const b = Object.assign(g.actors[2], { down: 30, x: -55, y: 0, z: 0 });
    step(g, { slot: 5, shoot: true });
    for (let i = 0; i < 180; i++) step(g, { shoot: true });
    assert.deepEqual(snapshot(g).actors[a.id].work, { kind: 'syringe', left: 2, patient: b.id });
    step(g);
    assert.equal(a.task, null);
    assert.equal(snapshot(g).actors[a.id].work, null);
    for (let i = 0; i < 420; i++) step(g, { shoot: true });
    assert.equal(a.syringes, 10);
    assert.equal(b.hp, 0);
    step(g, { shoot: true });
    assert.ok(b.hp && a.syringes === 9);
    assert.equal(activate(g, a, 'bomb'), false);

    const [h, e] = fixture(2);
    const run = (n, input) => { for (let j = 0; j < n; j++) step(h, input); };
    run(501, { slot: 6, shoot: true });
    step(h, { slot: 3 });
    assert.ok(!e.task && !h.devices.length && e.charge === 1);
    run(840, { slot: 6, shoot: true });
    assert.equal(h.devices.length, 0);
    step(h, { shoot: true });
    const device = h.devices[0];
    assert.ok(device && device.until === h.time + 12);
    device.team = 1 - e.team;
    e.role = 4;
    run(120, { slot: 5, use: true });
    assert.equal(e.scan, 0);
    assert.equal(e.slot, 3, 'empty smoke slot should be rejected');
    e.role = 2;
    run(120, { slot: 5, use: true });
    assert.ok(e.scan > 0);
    step(h);
    assert.equal(e.scan, 0);
    run(830, { use: true });
    assert.ok(h.devices.length);
    run(12, { use: true });
    assert.ok(!h.devices.length);
}

function windowsAndGround() {
    let cathedral = false;
    for (const [index] of sites.entries()) {
        const [g] = fixture(3, index), w = g.world;
        const p = { x: -53, y: 0.1, z: -28 };
        const panes = burstGlass(w, p, 1);
        assert.ok(panes.length);
        for (const [id, pane] of w.facadeGlass) {
            const c = pane.bounds;
            const d = Math.hypot((c[0]+c[3])/2-p.x, (c[1]+c[4])/2-p.y, (c[2]+c[5])/2-p.z);
            assert.equal(w.glass.get(id) === 2, d <= 100, 'glass distance on ' + index);
        }
        assert.equal(burstGlass(w, p, 2).length, 0);
        burstGlass(w, { x: 0, y: 1, z: 0 }, 3);
        if (w.cathedral) {
            cathedral = true;
            for (const b of w.cathedral.windows) assert.equal(w.glass.get('glass/' + b.x + '/' + b.z), 2);
        }
        assert.equal(burstGlass(w, { x: 0, y: 1, z: 0 }, 4).length, 0);
        const x = -54, z = 0;
        breach(w, { kind: 'support', x, y: 0.09, z });
        const bottom = streetHeight(w, x, z);
        assert.ok(bottom <= (w.tunnel ? -0.625 : -1.5));
        assert.ok(streetHeight(w, x + 3.6, z) > bottom);
        assert.equal(floorAt(w, x, z, bottom), bottom);
        assert.ok(Math.abs(trace(w, x, 0.5, z, 0, -1, 0, 4) - (0.5 - bottom)) < 0.01);
    }
    assert.ok(cathedral);
}

function wave() {
    for (const distance of [0, 1, 10, 25, 40, 49.9]) {
        const [g, a] = fixture(3);
        if (!distance) a.x = -46;
        const x = a.x;
        pressure(g, a, a, { kind: 'support', x: x - distance, z: 0 }, 10, 210, distance);
        for (let j = 1; a.shock && j < 660; j++) {
            g.time = j / 120;
            pressureStep(g, a);
        }
        assert.ok(!a.shock);
        assert.ok(Math.abs(Math.abs(a.x - x) - 10 * (1 - distance / 50) ** 2) < 0.003, 'flight distance ' + distance);
    }
}

function sortie(size) {
    const [g, a] = fixture(3, 0, size);
    const calls = () => g.events.filter(e => e.type === 'radio' && e.code === 'airstrike')
        .map(e => [e.id, e.team]);
    assert.equal(activate(g, a, 'support'), false);
    step(g, { slot: 9 });
    assert.ok(airTarget(g.world, a));
    a.role = 4;
    assert.equal(activate(g, a, 'support'), false);
    a.role = 3;
    a.pitch = 1.1;
    step(g, { shoot: true });
    assert.equal(g.strikesUsed, 0);
    assert.deepEqual(calls(), [], 'invalid mark announced a strike');
    a.pitch = -0.15;
    const preview = snapshot(g).airMark;
    step(g, { shoot: true });
    const f = g.flights[0];
    assert.deepEqual(calls(), [[a.id, a.team]], 'announce the caller once at confirmation');
    assert.equal(f.arrival - g.time, 10);
    assert.ok(!g.shells.length && f.bombs.length >= 4 && f.bombs.length <= 6);
    assert.equal(snapshot(g).remainingCalls, 1);
    assert.equal(snapshot(g).flights[0].warningRadius, 25, 'warn during the entire approach');
    const scene = new Scene(), planes = flyover(scene);
    planes(snapshot(g), f.arrival - 6, false);
    assert.equal(scene.children.length, 0);
    for (const b of f.bombs) {
        assert.ok(Math.hypot(b.tx - preview.x, b.tz - preview.z) <= 15.001);
        const at = aircraft(f, b.drop);
        assert.equal(at.x, b.x);
        assert.equal(at.z, b.z);
        assert.ok(b.y < at.y);
    }
    for (let i = -1; i < 150; i++) {
        g.time = f.arrival + i / 30;
        equipmentTick(g, 1 / 30);
        const view = snapshot(g);
        planes(view, g.time, false);
        assert.equal(view.flights[0].warningRadius, f.bombs.every(b => b.spent) ? 0 : 25,
            'clear the warning with the last impact, even while the plane is still visible');
        if (i === -1) assert.equal(view.flights[0].bombs.length, 0);
        if (i === 0) {
            assert.equal(view.flights[0].bombs.length, 1);
            const extent = new Box3().setFromObject(scene.children[0]).getSize(new Vector3());
            assert.ok(extent.length() > 19 && extent.y > 2);
        }
        if (i === 17) assert.ok(view.flights[0].bombs[0].y < 32);
    }
    assert.ok(f.bombs.every(b => b.spent));
    assert.ok(g.world.glass.size > 0);
    g.time = f.arrival + 8;
    equipmentTick(g, 1 / 30);
    planes(snapshot(g), g.time, false);
    assert.ok(!g.flights.length && scene.children.every(o => !o.visible));
    const quiet = snapshot(g), active = () => scene.children.filter(o => o.visible);
    planes(quiet, 40, false);
    const patrol = active();
    assert.equal(patrol.length, 2);
    assert.ok(patrol.every(o => o.position.y > 44 && Math.abs(o.position.z) > 65));
    const x = patrol[0].position.x;
    planes(quiet, 41, false);
    assert.ok(patrol[0].position.x > x && !quiet.flights.length && g.strikesUsed === 1);
    planes(quiet, 41, true);
    const slow = patrol[0].position.x;
    planes(quiet, 42, true);
    assert.ok(patrol[0].position.x - slow < 14 && patrol[0].rotation.x === 0);
    planes(quiet, 60, false);
    assert.equal(active().length, 0);
    planes(quiet, 147, false);
    assert.deepEqual(active(), [patrol[0]]);
    planes(null, 147, false);
    assert.equal(active().length, 0);
    const other = g.actors[size + 3];
    Object.assign(other, { x: -56, z: 0, y: 0, hp: 100, human: false, showSlot: 7, showUntil: g.time + 0.5,
        pitch: -0.15, yaw: 0, charge: 1 });
    assert.ok(activate(g, other, 'support'));
    other.charge = 1;
    other.next = 0;
    assert.equal(activate(g, other, 'support'), false);
    assert.equal(other.charge, 1);
    assert.deepEqual(calls(), [[other.id, other.team]], 'only the accepted bot strike should be reported');
    assert.equal(snapshot(g).remainingCalls, 0);
}

function raidWarning() {
    const [g, caller] = fixture(3, 0, 16);
    step(g, { slot: 9 });
    step(g, { shoot: true });
    const f = g.flights[0];
    const bot = Object.assign(g.actors[1], { x: -55, y: 0, z: 1, hp: 100, prone: true, height: 0.68 });
    const foe = Object.assign(g.actors[16], { x: -55, y: 0, z: 2, hp: 100 });
    assert.ok(!strikeRefuge(g, caller) && !strikeRefuge(g, foe), 'human or opponent got the bot order');
    assert.ok(!strikeRefuge(g, { ...bot, y: -4 }), 'evacuated a protected tunnel');
    assert.ok(!strikeRefuge(g, { ...bot, x: 45 }), 'distant teammate interrupted');
    assert.ok(strikeRefuge(g, { ...bot, x: f.x + 26, z: f.z, strideX: -5 }), 'missed approaching walker');
    foe.hp = 0;
    const distance = p => Math.hypot(p.x - f.x, p.z - f.z);
    for (let frame = 0; frame < 300; frame++) {
        g.tick += 4;
        g.time += 1 / 30;
        if (!(frame % 6)) think(g, bot);
        steer(g, bot, 1 / 30);
        assert.equal(bot.job, 'airCover');
        if (frame >= 255) assert.ok(distance(bot) > 25, 'failed to leave the footprint or walked back in');
    }
    assert.ok(!bot.prone && !bot.using);
    // The last bomb is still falling. A second order near the original
    // refuge has to supersede the first exit without losing either warning.
    for (const b of f.bombs.slice(0, -1)) b.spent = true;
    think(g, bot);
    assert.equal(bot.job, 'airCover');
    const second = { team: bot.team, x: bot.x, z: bot.z, bombs: [{}] };
    g.flights.push(second);
    think(g, bot);
    assert.ok(distance(bot.goal) >= 30 && Math.hypot(bot.goal.x - second.x, bot.goal.z - second.z) >= 30);
    f.bombs.at(-1).spent = true;
    think(g, bot);
    assert.equal(bot.job, 'airCover');
    second.bombs[0].spent = true;
    think(g, bot);
    assert.notEqual(bot.job, 'airCover', 'lingering plane blocked the mission');
}

function weakenedWalls() {
    for (const [kind, distance, damage, falls] of [
        ['support', 30, 'chip', true], ['support', 30.01, 'chip', false],
        ['support', 18, 'glass', false], ['support', 18, 'intact', false],
        ['mortar', 18, 'breach', false], ['support', 18, 'breach', true],
        ['support', 20, 'upstairs', true],
    ]) {
        const [g, player] = fixture(3), w = g.world;
        const upper = damage === 'upstairs';
        const wall = upper ? w.frames[w.homes[0]].parts.find(a =>
            a.kind === 'upperWall' && a.y > 4 && a.h > 1 && a.x === -31 && a.z === -32) :
            w.frames[0].supports.find(a => a.z === -12 && a.x < -48);
        const x = upper ? wall.x : -52, y = upper ? wall.y + 0.2 : 0.6;
        const advance = n => {
            for (let i = 0; i < n; i++) {
                g.time += 1 / 30;
                equipmentTick(g, 1 / 30);
            }
        };
        const pane = [...w.facadeGlass].find(([, p]) => p.wall === wall);
        if (damage === 'glass') {
            const c = pane[1].bounds;
            assert.equal(chipAt(w, wall, { tx: (c[0]+c[3])/2, ty: (c[1]+c[4])/2, tz: wall.z1 }, 2, 1), 'cracked');
        } else if (damage === 'breach') {
            applyCut(w, [x - 0.4, 0.5, wall.z0, x + 0.4, 1.1, wall.z1, wall.serial, 2]);
        } else if (damage !== 'intact') {
            assert.equal(chipAt(w, wall, { tx: x, ty: y, tz: wall.z1 }, 2, 1), 'chip');
        }
        advance(6);
        const pending = () => w.falling.filter(f => f.serial === wall.serial && f.lo !== undefined);
        assert.equal(pending().length, 0, 'damage was stable before the strike');
        const bomb = { kind, owner: player.id, team: player.team, x, y, z: wall.z1 + distance };
        blast(g, bomb);
        assert.equal(pending().length, Number(falls), [kind, distance, damage].join(' '));
        if (kind === 'support' && pane) assert.equal(w.glass.get(pane[0]), 2);
        if (falls) {
            const f = pending()[0];
            assert.ok(Math.abs(f.release - g.time - 0.16 - distance / 343) < 1e-6);
            blast(g, bomb);
            assert.deepEqual(pending(), [f], 'overlapping pressure waves must not duplicate a fall');
            advance(5);
            assert.ok(!f.released && !w.rubble.some(b => Math.abs(b.z - wall.z) < 3));
        }
        advance(12);
        const cuts = w.cuts.filter(c => c[6] === wall.serial && c[7] === FALL);
        assert.equal(cuts.length > 0, falls);
        if (!falls) continue;
        assert.ok(pending()[0].blocks.length > 0, 'real wall mass must enter the debris solver');
        assert.equal(trace(w, x, upper ? y : 3.8, wall.z + 2, 0, 0, -1, 4), 4);
        advance(70);
        const replay = makeWorld(0);
        for (const cut of w.cuts) applyCut(replay, cut);
        assert.deepEqual(replay.walls[wall.serial].solids, wall.solids);
        assert.ok(w.rubble.some(b => Math.abs(b.z - wall.z) < 3 && Math.abs(b.x - x) < 4));
    }
}

function wallFragments() {
    const [g, a] = fixture(0), w = g.world;
    const wall = w.walls.find(b => b.kind === 'wall' && b.w > 2 && b.d < 1);
    const p = { x: wall.x, y: 1.55, z: wall.z1 + 1.6, owner: a.id, team: a.team, kind: 'grenade' };
    blast(g, p);
    const hits = g.events.find(e => e.type === 'blast').splinters;
    const masonry = hits.filter(h => h.part === wall.serial && h.cut === 'chip');
    assert.ok(masonry.length >= 2 && hits.length <= 6, 'minor cuts outside the main crater');
    const mirror = makeWorld(0);
    for (const cut of w.cuts) applyCut(mirror, cut);
    for (const h of masonry) {
        assert.equal(w.cuts[h.cutIndex][6], wall.serial);
        for (const world of [w, mirror])
            assert.ok(trace(world, h.tx, h.ty, h.tz + 0.2, 0, 0, -1, 0.5) > 0.31, 'missing replayable chip');
    }

    // Two parallel panels. Removing the first must not send its hits to
    // the second one. A surviving prop takes damage on its own surface.
    const boxes = [1, 2].map((z, serial) => ({ serial, kind: serial ? 'wall' : 'crate', x: 0, y: 0, z,
        x0: -4, x1: 4, z0: z - 0.2, z1: z + 0.2, d: 0.4, w: 8, h: 5 }));
    const world = { walls: boxes, bins: Array(121 * 81).fill(boxes), cuts: [] };
    const point = { x: 0, y: 1.1, z: 0, kind: 'grenade' };
    const rays = fragmentRays(world, point, 4.8), marks = [];
    assert.ok(rays.length && rays.every(r => r.part === boxes[0]));
    boxes[0].gone = true;
    chipSurvivors(world, point, rays, marks);
    assert.equal(world.cuts.length, 0);
    boxes[0].gone = false;
    chipSurvivors(world, point, rays, marks);
    assert.ok(marks.length && marks.every(h => h.surface === 'crate' && h.part === 0));
    assert.equal(fragmentRays(world, { ...point, z: -6 }, 4.8).length, 0);
}

export function checkFieldwork() {
    wallFragments();
    attend();
    simultaneousCare();
    work();
    windowsAndGround();
    weakenedWalls();
    wave();
    sortie(8);
    sortie(16);
    raidWarning();
    console.log('Timed work, strike quotas, aircraft, pressure, glass and crater checks passed');
}
