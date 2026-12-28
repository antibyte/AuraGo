import assert from 'node:assert/strict';
import { Vector3 } from 'three';
import { voxelFailure, wakeVoxels } from '../ui/js/desktop/apps/voxel-territory/voxel-failure.js';
import { bodyFrom, contactsChanged, simulate } from '../ui/js/desktop/apps/voxel-territory/dynamics.js';
import { fallingBlocks, fallingContacts, startFall } from '../ui/js/desktop/apps/voxel-territory/falling-blocks.js';
import { createMatch } from '../ui/js/desktop/apps/voxel-territory/match.js';
import { postTick } from '../ui/js/desktop/apps/voxel-territory/supplies.js';
import { cell, field, nearest, rebuild, walkCosts } from '../ui/js/desktop/apps/voxel-territory/world.js';
import { sites } from '../ui/js/desktop/apps/voxel-territory/maps.js';
import { blast, equipmentTick } from '../ui/js/desktop/apps/voxel-territory/devices.js';

function supports() {
    const a = { kind: 'wall', member: 0, x0: 0, x1: 1, z0: 0, z1: 1, y: 1, h: 1 };
    const b = { ...a, y: 0 };
    const w = { walls: [a, b], frames: [{ parts: [a, b] }] };
    for (const [box, detached] of [
        [[-1, 0, -1, -0.01, 1, -0.01], true],
        [[-1, 0, -1, 0, 1, 0], true],
        [[-1, 0, 0, 0, 1, 1], true],
        [[0, 0, 0, 1, 0.975, 1], true],
        [[0, 0, 0, 1, 0.98, 1], false],
        [[0, 0, 0, 1, 1, 1], false],
        [[0.45, 0, 0, 0.55, 1, 1], false],
        [[-1, 0, 0, 0, 2, 1], false],
        [[-1, 0, 0, -0.01, 2, 1], false],
    ]) {
        b.solids = [box];
        const loose = voxelFailure(w, a);
        assert.deepEqual(loose, voxelFailure(w, a, null));
        assert.equal(!!loose.length, detached, 'support ' + box);
    }
    // A previous cut narrows the actual bearing. The old outer box still
    // touches the neighbour after the second blast has severed the seam.
    a.solids = [[0.25, 1, 0, 1, 2, 1]];
    b.solids = [[0, 0, 0, 0.75, 1, 1]];
    assert.equal(voxelFailure(w, a).length, 0);
    b.solids[0][3] = 0.25;
    w.cuts = [[0.25, 0, 0, 0.75, 1, 1, 1, 2]];
    wakeVoxels(w, 0);
    assert.ok(w.voxelQueue.has(a));
    assert.deepEqual(voxelFailure(w, a).map(p => p.b), a.solids);
    assert.deepEqual(voxelFailure(w, a), voxelFailure(w, a, null));
}

function sleeping() {
    const floor = () => 0;
    const fixed = bodyFrom([new Vector3(0, 0.65, 0)], [0.12], [Infinity]);
    simulate(fixed, floor, null, 2, 0);
    const pin = fixed.p.slice();
    assert.equal(contactsChanged(fixed, floor, null), false, 'unrelated edit near a fixed pivot');
    assert.deepEqual(fixed.p, pin);
    // 0.3 - 0.1 rounds just below 0.2. A refreshed contact is still valid.
    const wall = { x0: 0.3, x1: 0.8, z0: -1, z1: 1, y: 0, h: 1 };
    const scene = { bins: { [cell(0.2, 0)]: [wall] } };
    const point = bodyFrom([new Vector3(0.2, 0.3, 0)], [0.1], [1]);
    point.p.set([0.1, -59, 0.2, -38, 39, 100], 4);
    assert.equal(contactsChanged(point, floor, scene), false, 'round-off at an intact face');
    wall.gone = true;
    assert.equal(contactsChanged(point, floor, scene), true, 'face actually removed');

    for (const axis of ['x', 'z']) for (const sign of [-1, 1]) {
        const wall = { x0: -1, x1: 1, z0: -1, z1: 1, y: 0, h: 2 };
        wall[axis + (sign > 0 ? 0 : 1)] = 0.375 * sign;
        const w = { bins: { [cell(0, 0)]: [wall] } };
        const position = new Vector3(0, 0.625, 0);
        position[axis] = 0.25 * sign;
        const resting = bodyFrom([position], [0.125], [1]);
        const off = bodyFrom([new Vector3(0, 0.125, 0)], [0.125], [1]);
        for (const body of [resting, off]) simulate(body, floor, w, 2, 0);
        assert.equal(contactsChanged(resting, floor, w), false, 'intact wall');
        wall.gone = true;
        assert.equal(contactsChanged(off, floor, w), false, 'unrelated neighbour');
        assert.equal(contactsChanged(resting, floor, w), true, 'released ' + axis + sign);
        assert.equal(contactsChanged(resting, floor, w), false, 'same edit twice');
    }
}

function impacts() {
    const g = createMatch({ index: 0 }), a = g.actors[0];
    g.actors = [a];
    Object.assign(a, { x: -51, y: 0, z: -9, height: 1.8, shield: 0, hp: 300 });
    const piece = (size, delay) => ({ x: a.x, y: 4 + size / 2, z: a.z, w: size, h: size,
        d: size, vx: 0, vz: 0, impact: 0.84, delay });
    function fall(first, second, shield = false) {
        g.time = 0;
        g.events.length = 0;
        a.hp = 300;
        a.shield = shield ? 2 : 0;
        const f = { land: 2 };
        startFall(g, f, []);
        f.blocks = [piece(first, 0), piece(second, 0.4)];
        g.time = 0.65;
        fallingContacts(g, f);
        const initial = a.hp;
        g.time += 0.12;
        fallingContacts(g, f);
        assert.equal(a.hp, initial, 'a lingering piece dealt damage twice');
        g.time = 1.1;
        fallingContacts(g, f);
        assert.equal(g.events.filter(e => e.type === 'crush').length, shield ? 0 : 1);
        return 300 - a.hp;
    }
    const loss = fall(0.16, 1);
    assert.ok(loss > 120 && loss <= 180);
    assert.equal(fall(1, 0.16), loss);
    assert.equal(fall(1, 1), loss);
    assert.equal(fall(1, 1, true), 0);
    a.shield = 0;
    for (let i = 0; i < 2; i++) {
        const f = { land: 1 };
        startFall(g, f, []);
        f.blocks = [piece(0.16, 0)];
        g.time += 0.7;
        fallingContacts(g, f);
    }
    assert.equal(g.events.filter(e => e.type === 'crush').length, 2);
    const pieces = [[-51, 4, -9, -50, 5, -8], [-50, 2, -8, -49.9, 2.1, -7.9], [-50, 0, -9, -49, 0.25, -8]];
    const opts = { x: -51, z: -9, side: 1, width: 3, depth: 3 };
    const visible = fallingBlocks(g.world, opts, pieces);
    startFall(g, opts, pieces);
    assert.deepEqual(opts.blocks, visible.filter(b => b.impact > 0.23 && b.w * b.h * b.d >= 0.004));
    // A slim beam in the next bin must catch even the leading edge of a
    // long trajectory. Removing its support must reopen exactly that path.
    const falling = [[-53, 8, -9, -52.8, 8.2, -8.8]];
    const burst = { ...opts, x: -55, z: -8.9, blastOrigin: true };
    const [free] = fallingBlocks(g.world, burst, falling);
    const beam = g.world.box(-51.5, -8.9, 0.25, 0.3, 0.6, 'loft', 3.4);
    const [held] = fallingBlocks(g.world, burst, falling);
    assert.equal(held.deck, beam);
    assert.ok(held.impact < free.impact);
    beam.gone = true;
    assert.deepEqual(fallingBlocks(g.world, burst, falling), [free]);
}

function posts() {
    const g = createMatch({ index: 0 }), p = g.post;
    const active = [g.actors[0], g.actors.at(-1)];
    g.actors = active;
    const run = () => { for (let i = 0; i < 81; i++) postTick(g, 0.05); };
    for (const owner of [0, 1]) {
        const a = active[owner], b = active[1 - owner];
        for (const actor of active) Object.assign(actor, { x: p.x, z: p.z, y: 0, hp: 100, using: true, role: 2 });
        p.owner = -1;
        run();
        assert.equal(p.owner, -1);
        p.owner = owner;
        p.team = 1 - owner;
        p.progress = 0.3;
        b.role = 4;
        run();
        assert.equal(p.progress, 0.3);
        assert.equal(p.owner, owner);
        b.using = false;
        run();
        assert.equal(p.owner, owner);
        assert.equal(p.progress, 0);
        b.using = true;
        for (const state of [{ using: false }, { hp: 0 }, { role: 0 }, { x: p.x + 3 }]) {
            Object.assign(a, { using: true, hp: 100, role: 2, x: p.x }, state);
            p.owner = owner;
            run();
            assert.equal(p.owner, -1);
        }
        a.x = p.x + 2;
        const barrier = g.world.box(p.x + 1, p.z, 0.25, 2, 3, 'wall');
        p.owner = owner;
        run();
        assert.equal(p.owner, -1, 'defended through an obstruction');
        barrier.gone = true;
    }
}

function routes() {
    for (let index = 0; index < sites.length; index++) {
        const g = createMatch({ index, teamSize: 16, botsOnly: true }), w = g.world;
        const target = g.objective, costs = field(w, target);
        const high = w.box(-42, -9, 1, 1, 1, 'wall', 15);
        rebuild(w, true);
        high.gone = true;
        rebuild(w, true);
        assert.equal(field(w, target), costs, 'overhead edits invalidated routes');
        for (let j = 0; j < 80; j++) {
            field(w, { x: j - 40, z: 0 });
            assert.equal(field(w, target), costs);
        }
        assert.ok(w.fields.size <= 64);
        const { x, z } = w.fragile[0];
        for (let tick = 0; tick < 80; tick++) {
            if (tick % 6 === 0 && tick <= 12) blast(g, { owner: 0, team: 0, kind: 'launcher', x: x + tick / 5, y: 1, z });
            g.time += 1 / 30;
            equipmentTick(g, 1 / 30);
            if (![0, 12, 79].includes(tick)) continue;
            const incremental = [w.walk, w.level, w.links, field(w, target)];
            rebuild(w);
            const goal = nearest(w, target.x, target.z, target.y);
            assert.deepEqual(incremental, [w.walk, w.level, w.links, walkCosts(w, goal)], 'map ' + index + ', tick ' + tick);
        }
    }
}

export function checkIntegrity() {
    supports();
    sleeping();
    impacts();
    posts();
    routes();
}
