import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Vector3 } from 'three';
import { structureTick } from '../ui/js/desktop/apps/voxel-territory/collapse.js';
import { blast } from '../ui/js/desktop/apps/voxel-territory/devices.js';
import { applyCut, bounds, FRACTURE, PAVING } from '../ui/js/desktop/apps/voxel-territory/erosion.js';
import { createMatch, snapshot, step } from '../ui/js/desktop/apps/voxel-territory/match.js';
import { sites } from '../ui/js/desktop/apps/voxel-territory/maps.js';
import { exposure } from '../ui/js/desktop/apps/voxel-territory/precipitation.js';
import { pressure, pressureStep } from '../ui/js/desktop/apps/voxel-territory/pressure.js';
import { incapacitate, joinWave } from '../ui/js/desktop/apps/voxel-territory/rules.js';
import { armory } from '../ui/js/desktop/apps/voxel-territory/units.js';
import { groundMap } from '../ui/js/desktop/apps/voxel-territory/verges.js';
import { voxelFailure } from '../ui/js/desktop/apps/voxel-territory/voxel-failure.js';
import { clear, floorAt, makeWorld, rebuild } from '../ui/js/desktop/apps/voxel-territory/world.js';

function failure(w, a) {
    const loose = voxelFailure(w, a);
    assert.deepEqual(loose, voxelFailure(w, a, null), 'voxel backend divergence');
    return loose;
}

function bonds() {
    // A wide, thin floor left on two short bearings used to keep breaking
    // one voxel at a time, rebuilding navigation on every physics tick.
    for (const kind of ['loft', 'roof']) {
        const w = makeWorld(4);
        const floor = w.box(0, 0, 12, 12, 0.23, kind, 3.29);
        const supports = [-5.76, 5.76].map(x => w.box(x, 0, 0.4, 2, 3.29, 'wall'));
        const parts = [floor, ...supports];
        for (const p of parts) p.member = w.frames.length;
        w.frames.push({ parts });
        for (let pass = 0; pass <= 8; pass++) {
            const loose = failure(w, floor);
            if (!loose.length) break;
            assert.ok(pass < 8, kind + ' did not settle');
            for (const { b } of loose) applyCut(w, [...b, floor.serial, 2]);
        }
        assert.ok(floor.solids?.length && floor.solids.length < 60, kind + ' failed to preserve compact supported ends');
    }
    // All authored structures and complete street assemblies start stable.
    for (let i = 0; i < sites.length; i++) {
        const w = makeWorld(i);
        for (const f of w.frames) for (const a of f.parts) {
            if (a.kind === 'gate' || a.kind === 'raisedGate') continue;
            assert.equal(voxelFailure(w, a).length, 0, 'unloaded ' + i + '/' + a.serial);
        }
        for (const hut of w.yards) {
            assert.equal(failure(w, w.walls[hut.owner]).length, 0, 'unsupported boards ' + hut.style);
            for (let d = 0; d < hut.d / 2 + 1.1; d += 0.125)
                assert.ok(clear(w, hut.x, hut.z + d * hut.face, 0, 0.45), 'obstructed entrance ' + hut.style);
        }
        for (const obj of w.street) if (obj.sections) assert.equal(failure(w, w.walls[obj.owner]).length, 0);
    }
    // A ground hit can entirely miss the prop while removing its footing.
    // The edit log must also detach the parts outside the collision hull.
    for (const model of ['tank', 'cart', 'stall', 'lorry', 'car']) {
        const g = createMatch({ index: 2 }), w = g.world;
        const obj = w.street.find(o => o.model === model);
        const a = w.walls[obj.owner];
        applyCut(w, [a.x0 - 0.1, -1.6, a.z0 - 0.1, a.x1 + 0.1, 0.1, a.z1 + 0.1, -1, PAVING]);
        assert.ok(failure(w, a).length, 'pavement still supports ' + model);
        for (let i = 0; i < 10; i++) {
            g.time += 1 / 30;
            structureTick(g);
        }
        const replay = makeWorld(2);
        for (const cut of w.cuts) applyCut(replay, cut);
        for (const id of obj.sections) {
            assert.equal(w.walls[id].solids?.length, 0, 'suspended collider ' + model);
            assert.deepEqual(replay.walls[id].solids, w.walls[id].solids);
        }
    }
    // Both solids are still connected to the street. Only the single-cell
    // neck fails. Follow its progressive fracture through an actual match.
    for (const width of [1, 8]) {
        const g = createMatch({ index: 0 }), w = g.world;
        const a = w.box(-40, -34, 2, 2, 1.375, 'crate');
        for (const axis of [0, 2]) {
            const cut = bounds(a);
            cut[axis] += width / 8;
            cut[4] = 1;
            applyCut(w, [...cut, a.serial, 2]);
        }
        const loose = failure(w, a);
        assert.equal(!!loose.length, width === 1);
        for (const { b } of loose)
            for (let i = 0; i < 3; i++) assert.equal(b[i + 3] - b[i], 0.125);
        for (let tick = 0; tick < 40; tick++) {
            g.time += 1 / 30;
            structureTick(g);
        }
        assert.equal(w.voxelQueue.size, 0);
        assert.equal(g.events.some(e => e.type === 'collapse'), width === 1);
        assert.equal(w.falling.length, 0);
    }
    // The thin stall posts must separate from the canopy with no sub-cell
    // strips remaining above the cut. Replay uses only the worker edit log.
    const g = createMatch({ index: 0 }), w = g.world, copy = makeWorld(0);
    const stall = w.street.find(o => o.model === 'stall'), a = w.walls[stall.owner];
    applyCut(w, [a.x - 2, 1.58, a.z - 2, a.x + 2, 1.74, a.z + 2, a.serial, FRACTURE]);
    assert.ok(failure(w, a).length);
    structureTick(g);
    assert.ok(w.falling.some(f => f.blocks.length && f.pitch));
    for (const cut of w.cuts) applyCut(copy, cut);
    for (const id of stall.sections) {
        const part = w.walls[id];
        assert.deepEqual(copy.walls[id].solids, part.solids);
        for (const b of part.solids || [bounds(part)]) assert.ok(b[4] <= 1.58);
    }
}

function shelter() {
    const w = makeWorld(3), house = w.frames[w.homes[0]];
    const { x, z } = house, data = groundMap(w.index).pixels;
    const original = data.slice(), rain = exposure(w);
    const near = (a, b) => assert.ok(Math.abs(a - b) < 0.001, a + ' expected ' + b);
    near(rain.ceiling(x, z), 12.8);
    const slabs = house.parts.filter(a => a.kind === 'landing' && x >= a.x0 && x <= a.x1 && z >= a.z0 && z <= a.z1);
    assert.equal(slabs.length, 4);
    for (const a of slabs.sort((a, b) => b.y - a.y)) {
        const before = rain.texture.version;
        applyCut(w, [x - 0.6, a.y, z - 0.6, x + 0.6, a.y + a.h, z + 0.6, a.serial, 2]);
        rain.sync();
        assert.ok(rain.texture.version > before);
        near(rain.ceiling(x, z), a.y + a.h - 3.2);
        near(rain.ceiling(x + 1, z), 12.8);
        rain.sync();
        assert.equal(rain.texture.version, before + 1);
    }
    // Each roof consists of several overlapping courses. A hole must pass
    // through all of them before rain reaches the occupant.
    for (const hut of w.yards) {
        const { x, z, owner, eaves } = hut;
        assert.ok(rain.ceiling(x, z) > 2);
        applyCut(w, [x - 0.41, eaves, z - 0.41, x + 0.41, eaves + 1, z + 0.41, owner, FRACTURE]);
        rain.sync();
        near(rain.ceiling(x, z), 0);
        assert.ok(rain.ceiling(x + 0.7, z) > 2);
    }
    assert.deepEqual(data, original);
    const rgba = rain.texture.image.data;
    for (let i = 3; i < data.length; i += 4) assert.equal(rgba[i] & 3, data[i] & 3);
    rain.texture.dispose();
}

function fixture() {
    const g = createMatch({ index: 0 });
    const a = g.actors[0];
    Object.assign(a, { x: -40, y: 0, z: -34, shield: 0, hp: 120, hitYaw: 0, yaw: 0, hitAt: 0 });
    const fire = (kind, d = 1) => blast(g, { kind, owner: a.id, team: a.team, x: a.x - d, y: 0.1, z: a.z });
    return { g, a, fire };
}

function trajectories() {
    const fly = (kind, d, wall = 0) => {
        const { g, a, fire } = fixture();
        if (wall) {
            g.world.box(a.x + wall, a.z, 0.12, 4, 3, 'rock');
            rebuild(g.world);
        }
        fire(kind, d);
        const hp = a.hp, thrown = !!a.fall?.launch;
        let high = 0;
        for (let i = 0; i < 540 && a.shock; i++) {
            step(g);
            high = Math.max(a.y, high);
        }
        assert.ok(!a.shock);
        if (hp) assert.ok(!a.fall);
        return { hp, high, dx: a.x + 40, thrown };
    };
    for (const kind of ['launcher', 'mortar', 'bomb']) {
        const { high, dx, thrown } = fly(kind, 1);
        assert.ok(thrown && high > 0.5 && Math.abs(dx - 2) < 0.01);
    }
    const short = fly('grenade', 1);
    assert.ok(short.thrown && short.dx > 0.18 && short.dx < 0.35 && short.high < 0.1 && short.hp > 0);
    const medium = fly('launcher', 4), far = fly('launcher', 9.99), outside = fly('launcher', 10);
    assert.ok(medium.dx > 0.5 && medium.dx < 1 && medium.hp > 0 && medium.hp < far.hp);
    assert.ok(far.dx > 0 && far.dx < 0.001 && far.hp === 119 && !far.thrown);
    assert.deepEqual(outside, { hp: 120, high: 0, dx: 0, thrown: false });
    assert.ok(fly('launcher', 1, 1).dx < 0.65);
    assert.deepEqual(fly('launcher', 1, -0.5), outside);
    const { g, a, fire } = fixture();
    a.shield = 2;
    fire('launcher');
    assert.ok(!a.shock && a.hp === 120);
    a.shield = 0;
    g.friendly = false;
    const ally = g.actors[1];
    Object.assign(ally, { x: a.x, y: 0, z: a.z, shield: 0 });
    fire('grenade');
    assert.ok(!ally.shock && a.shock?.topple);
}

function recovery() {
    // Landing is a contact with the actual step, never a fixed end point.
    for (const sign of [-1, 1]) {
        const { g, a } = fixture(), w = g.world;
        const { start, z } = w.decks[0], x = start + 2.7;
        Object.assign(a, { x, z, y: floorAt(w, x, z), hp: 130 });
        pressure(g, a, a, { kind: 'launcher', x: x - sign, z }, 6, 150, 1);
        for (let t = 0; t < 540 && a.shock; t++) step(g);
        assert.equal(a.y, floorAt(w, a.x, z, a.y));
        assert.ok(sign > 0 ? a.x > x && a.x < x + 2 : a.x < x - 2);
    }
    const { g, a } = fixture(), w = g.world;
    Object.assign(a, { human: false, prone: true, height: 0.68, plan: { kind: 'sentry' } });
    w.box(a.x + 0.67, a.z, 0.32, 2, 0.1, 'awning', 1.07);
    rebuild(w);
    pressure(g, a, a, { kind: 'grenade', x: a.x - 1, z: a.z }, 4.8, 104, 1);
    assert.ok(!a.prone && !a.plan);
    for (let t = 0; t < 540 && a.shock; t++) {
        g.time += 1 / 120;
        pressureStep(g, a);
    }
    assert.ok(a.hp && !a.shock && !a.prone && a.height >= 1.18);
    // A downed body behind a wall must not receive the visual-only kick.
    const victim = fixture();
    incapacitate(victim.g, victim.a, null, false);
    victim.g.world.box(victim.a.x - 0.5, victim.a.z, 0.1, 2, 2, 'rock');
    rebuild(victim.g.world);
    victim.fire('bomb');
    assert.ok(!victim.a.shock && !victim.a.fall.slide);
}

function grenadeRange() {
    const { a, g, fire } = fixture();
    Object.assign(a, { role: 1, braced: 20, hp: 156 });
    g.friendly = false;
    const ally = Object.assign(g.actors[1], { x: a.x, y: 0, z: a.z, shield: 0 });
    const enemy = Object.assign(g.actors[g.actors.length - 1], { x: a.x, y: 0, z: a.z, shield: 0 });
    fire('grenade', 0.999);
    for (const victim of [a, enemy]) {
        assert.equal(victim.hp, 0);
        assert.equal(victim.down, 0);
        assert.equal(victim.respawn, g.time + 10);
        assert.ok(victim.fall.launch && !victim.fall.fragment);
    }
    assert.ok(ally.hp && !ally.shock);
    assert.equal(a.kills, 1);
    g.time += 2;
    fire('grenade', 0.2);
    assert.equal(a.respawn, 10);
    assert.equal(a.deaths, 1);
    assert.equal(a.kills, 1);

    const edge = fixture();
    edge.a.hp = 80;
    edge.fire('grenade', 1);
    assert.ok(edge.a.down && !edge.a.respawn, 'one metre still allows a revive');
    edge.fire('grenade', 0.9);
    assert.ok(!edge.a.down && edge.a.respawn && edge.a.deaths === 1);

    const cover = fixture();
    cover.g.world.box(cover.a.x - 0.42, cover.a.z, 0.14, 2, 2, 'rock');
    cover.fire('grenade', 0.85);
    assert.equal(cover.a.hp, 120, 'fatal through cover');
}

function lethalThrow() {
    const { g, a } = fixture();
    const parts = new Map(), original = { ...a };
    const source = { kind: 'bomb', x: a.x - 1, z: a.z };
    let count = 0;
    for (let tick = 0; tick < 160; tick++) {
        g.tick = tick;
        Object.assign(a, original);
        pressure(g, a, a, source, 7, 155, 1);
        assert.equal(a.hp, 0);
        if (!a.fall.fragment) {
            assert.ok(a.down);
            continue;
        }
        count++;
        assert.ok(!a.down && a.respawn && a.fall.launch);
        if (!parts.has(a.fall.fragment)) parts.set(a.fall.fragment, snapshot(g).actors[0]);
        for (const [kind, d, hp] of [['grenade', 1, 1], ['bomb', 3, 1], ['bomb', 1, 200]]) {
            Object.assign(a, original, { hp });
            pressure(g, a, a, { ...source, kind }, 7, 155, d);
            assert.ok(!a.fall?.fragment);
        }
    }
    assert.ok(count > 20 && count < 78 && parts.size === 5);
    const kit = armory(JSON.parse(readFileSync('ui/3d/voxel-territory/kit.json')));
    for (const actor of parts.values()) {
        const unit = kit.soldier(0, 0, 0);
        const render = (actor, t, reduced) => {
            unit.update(actor, t, false, () => 0, undefined, reduced, g.world, []);
            return unit.root.getObjectByName('Detached voxel part');
        };
        const piece = render(actor, 0.21, false);
        const start = piece.getWorldPosition(new Vector3());
        const end = render(actor, 2, false).getWorldPosition(new Vector3());
        assert.ok(end.distanceTo(start) > 0.4 && end.y >= 0 && end.y < 0.36);
        assert.ok(!render(actor, 2.1, true));
        assert.ok(render(actor, 2.2, false));
        assert.ok(!render({ ...actor, life: actor.life + 1, hp: 100, fall: null }, 10, false));
        const body = unit.root.children[0];
        assert.ok(body.children.filter(c => !c.isMesh || c.children.length).every(n => n.visible));
        assert.ok(unit.root.children.every(n => n.visible));
    }
    kit.dispose();
}

function knockdownTiming() {
    const kit = armory(JSON.parse(readFileSync('ui/3d/voxel-territory/kit.json')));
    const pauses = new Set();
    for (let id = 0; id < 8; id++) {
        const { g } = fixture();
        const a = g.actors[id];
        Object.assign(a, { x: -40, y: 0, z: -34, shield: 0, hp: 120, yaw: id * 1.4 });
        const unit = kit.soldier(0, 1, 0), torso = unit.root.children[0];
        const ground = () => 0;
        pressure(g, a, a, { kind: 'grenade', x: a.x - 1, z: a.z }, 4.8, 94, 1);
        const launch = a.fall.launch;
        let landed, previous, braced, raised;
        for (let tick = 1; tick <= 520 && a.shock; tick++) {
            g.time = tick / 120;
            assert.equal(pressureStep(g, a), true);
            if (a.shock?.landed) landed ??= g.time;
            if (tick % 2 && a.shock) continue;
            const actor = snapshot(g).actors[id];
            unit.update(actor, g.time, false, ground);
            const y = torso.getWorldPosition(new Vector3()).y;
            if (landed && g.time > landed + 0.6 && g.time < launch.riseAt)
                assert.ok(y < 0.53 && a.height < 0.6, 'raised while stunned');
            if (g.time >= launch.riseAt) {
                if (previous !== undefined) assert.ok(Math.abs(y - previous) < 0.09, 'snapped upright ' + id);
                const t = (g.time - launch.riseAt) / launch.riseTime;
                if (t > 0.28 && t < 0.45 && y < 0.6) braced = true;
                if (t > 0.9 && y > 0.77) raised = true;
            }
            previous = y;
        }
        const pause = Math.round((launch.riseAt - landed) * 1000);
        pauses.add(pause);
        assert.ok(pause >= 700 && pause <= 1500);
        assert.ok(!a.shock && !a.fall && a.hp && a.height === 1.75 && braced && raised);
        assert.ok(g.time - launch.riseAt >= 1.649 && g.time - launch.riseAt <= 2.051);
    }
    assert.ok(pauses.size >= 5);
    kit.dispose();
}

function bodies() {
    const kit = armory(JSON.parse(readFileSync('ui/3d/voxel-territory/kit.json')));
    function travel(dead, kind, rate) {
        const { g, a, fire } = fixture();
        const unit = kit.soldier(0, 1, 0);
        const sample = () => {
            const s = snapshot(g);
            unit.update(s.actors[0], s.time, false, () => 0, undefined, false, { bins: [], cuts: [] }, s.events);
            return unit.root.children[0].getWorldPosition(new Vector3());
        };
        incapacitate(g, a, null, false);
        if (dead) joinWave(g, a);
        const before = [a.down, a.respawn, a.deaths, ...g.score];
        g.time = 3;
        const rest = sample();
        fire(kind);
        sample();
        let peak = 0;
        for (let i = 1; i <= 180; i++) {
            g.time = 3 + i / 120;
            if (a.shock) pressureStep(g, a);
            peak = Math.max(peak, a.y);
            if (!(i % (120 / rate))) sample();
        }
        assert.ok(!a.shock && peak < 0.05 && !a.hp);
        assert.deepEqual([a.down, a.respawn, a.deaths, ...g.score], before);
        const delta = sample().sub(rest);
        assert.ok(Math.abs(delta.x - (a.x + 40)) < 0.16);
        return delta.x;
    }
    const moved = travel(false, 'mortar', 30);
    assert.ok(moved > 0.4 && moved < 0.9);
    assert.ok(Math.abs(travel(true, 'mortar', 60) - moved) < 1e-6);
    assert.ok(travel(true, 'grenade', 30) < 0.18);
    kit.dispose();
}

export function checkVoxels() {
    bonds();
    shelter();
    trajectories();
    grenadeRange();
    lethalThrow();
    recovery();
    knockdownTiming();
    bodies();
}
