import assert from 'node:assert/strict';
import { createMatch } from '../ui/js/desktop/apps/voxel-territory/match.js';
import { dist } from '../ui/js/desktop/apps/voxel-territory/maps.js';
import { think, steer } from '../ui/js/desktop/apps/voxel-territory/squad.js';
import { revive } from '../ui/js/desktop/apps/voxel-territory/supplies.js';
import { nearest, point, rebuild, trace, visible } from '../ui/js/desktop/apps/voxel-territory/world.js';

// Measure from the actual pose at shot time, independently of any planned cover.
// Count lower-body protection or a screened crouching position one step away.
export function protectedSpot(w, a) {
    const x = Math.cos(a.yaw), z = Math.sin(a.yaw);
    if (trace(w, a.x, a.y + 0.48, a.z, x, 0.06, z, 2.25) < 2.25) return true;
    const here = nearest(w, a.x, a.z, a.y);
    for (const cell of w.links[here]) {
        const p = point(cell);
        if (w.level[cell] === a.y && dist(p, a) <= 1.65 &&
            trace(w, p.x, a.y + 1, p.z, x, 0.04, z, 2.25) < 2.25) return true;
    }
    return false;
}

function street() {
    const g = createMatch({ index: 0, botsOnly: true, seed: 1000 });
    g.tick = 360;
    g.time = 3;
    for (const a of g.actors) a.hp = 0;
    return g;
}

function place(g, id, x, z) {
    const a = g.actors[id];
    return Object.assign(a, {
        x, z, hp: a.max, shield: 0, yaw: a.team ? Math.PI : 0,
        job: a.team ? 'guard' : 'work', deviceAt: 200, skillAt: 200,
        lastX: x, lastZ: z, timeCheck: 4.4, passageAfter: 100,
    });
}

function run(g, actors, frames) {
    for (let frame = 0; frame < frames; frame++) {
        g.tick += 4;
        g.time = g.tick / 120;
        for (const a of actors) {
            if (frame % 6 === 0) think(g, a);
            steer(g, a, 1 / 30);
        }
    }
}

function relay() {
    const g = street();
    const a = place(g, 0, -45, -11), b = place(g, 3, -45, -9);
    const enemy = place(g, 8, -24, -11);
    run(g, [a, b], 36);
    assert.ok(a.pair && a.pair === b.pair);
    assert.equal(a.pair.lead, b.id);
    assert.equal(a.plan.kind, 'hold');
    assert.equal(b.plan.kind, 'advance');
    assert.ok(dist(a.goal, b.goal) > 1.4);
    assert.ok(a.plan.settled && a.speed < 0.1 && a.height === 1.15 && b.speed > 1);
    assert.ok(protectedSpot(g.world, a) && visible(g.world, a, enemy));
    assert.ok(a.plan.hide && !visible(g.world, { ...a.plan.hide, height: 1.15 }, enemy));
    assert.ok(a.lastShot > 3 && b.lastShot < 3);
    const origin = { x: a.x, z: a.z };
    run(g, [a, b], 54);
    assert.equal(a.pair.lead, a.id, 'arrival must hand off the next move');
    assert.ok(b.plan.settled && b.speed < 0.1);
    assert.ok(dist(a.goal, origin) > 1, 'a turn must change position on an open approach');
    const seen = { ...a.memory };
    g.world.smoke.push({ x: -33, y: 1, z: -9, radius: 5 });
    enemy.z += 2;
    const rounds = a.ammo;
    run(g, [a, b], 12);
    assert.equal(a.target, null);
    assert.equal(b.target, null);
    assert.deepEqual(a.memory, seen);
    assert.equal(a.ammo, rounds);
    run(g, [a, b], 54);
    assert.ok(!a.pair && !b.pair && !a.plan && !b.plan);
}

function guardPost() {
    const g = street();
    const a = place(g, 8, -25, -10), b = place(g, 13, -24, -10);
    run(g, [a, b], 60);
    assert.ok(a.prone && !b.prone && a.plan.kind === 'sentry');
    assert.equal(a.height, 0.68);
    assert.equal(a.speed, 0);
    assert.ok(visible(g.world, a, a.plan.focus));
    const at = { x: a.x, z: a.z };
    const foe = place(g, 1, -35, -8);
    run(g, [a, b], 30);
    assert.ok(a.prone && !b.prone && a.target === foe && a.lastShot > 5);
    assert.equal(dist(at, a), 0);
    g.world.smoke.push({ x: a.x, y: 1, z: a.z, radius: 2 });
    run(g, [a], 6);
    assert.ok(!a.prone && !a.target);
    g.world.smoke.length = 0;
    foe.hp = 0;
    a.postAfter = 0;
    run(g, [a], 60);
    assert.ok(a.prone);
    g.order = { ids: [a.id], code: 'here', x: -35, z: -10 };
    run(g, [a], 6);
    assert.equal(a.job, 'order');
    assert.ok(!a.plan && !a.pair && !a.prone && a.speed > 0);
}

function lostCover() {
    const g = street();
    const a = place(g, 0, -45, -11), b = place(g, 3, -45, -9);
    const enemy = place(g, 8, -24, -11);
    run(g, [a, b], 36);
    const plan = a.plan;
    a.hitAt = g.time;
    run(g, [a, b], 18);
    assert.ok(dist(a, plan.hide) < 0.1 && !visible(g.world, enemy, a), 'stopped outside the corner');
    const impact = {};
    const dx = enemy.x - a.x, dz = enemy.z - a.z, d = Math.hypot(dx, dz);
    trace(g.world, a.x, 1, a.z, dx / d, 0, dz / d, d, impact);
    assert.equal(impact.box.kind, 'wall');
    impact.box.gone = true;
    rebuild(g.world);
    assert.ok(visible(g.world, enemy, a));
    think(g, a);
    assert.notEqual(a.plan, plan, 'kept a destroyed screen');
}

function freshStart() {
    const g = street();
    const a = place(g, 0, -45, -11), medic = place(g, 1, -45, -10);
    place(g, 8, -24, -11);
    think(g, a);
    assert.ok(a.plan && a.pair && a.memory);
    Object.assign(a, { hp: 0, down: g.time + 30, strideX: 3, strideZ: -2 });
    medic.skillAt = 0;
    assert.ok(revive(g, medic));
    assert.ok(!a.plan && !a.pair && !a.memory && !a.prone);
    assert.equal(Math.hypot(a.strideX, a.strideZ), 0);
    think(g, medic);
    assert.ok(!medic.pair || medic.pair === a.pair);
}

export function checkTeamplay() {
    relay();
    guardPost();
    lostCover();
    freshStart();
}
