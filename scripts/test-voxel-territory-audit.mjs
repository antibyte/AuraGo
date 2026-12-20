import assert from 'node:assert/strict';
import { createMatch, snapshot, step } from '../ui/js/desktop/apps/voxel-territory/match.js';
import { cell, field, HEIGHT, makeWorld, nearest, rebuild, walkCosts, WIDTH } from '../ui/js/desktop/apps/voxel-territory/world.js';
import { kernel, routeField } from '../ui/js/desktop/apps/voxel-territory/physics.js';
import { placeConvoy } from '../ui/js/desktop/apps/voxel-territory/convoy.js';
import { vehicleAccess } from '../ui/js/desktop/apps/voxel-territory/escort.js';
import { routePreference } from '../ui/js/desktop/apps/voxel-territory/groups.js';
import { points, serviceGrade } from '../ui/js/desktop/apps/voxel-territory/rules.js';
import { applyCut, fallParts } from '../ui/js/desktop/apps/voxel-territory/erosion.js';
import { airstrikePressure, structureTick } from '../ui/js/desktop/apps/voxel-territory/collapse.js';

function solo(index) {
    const g = createMatch({ index });
    for (const a of g.actors) if (!a.human) Object.assign(a, { hp: 0, down: 0, respawn: Infinity });
    return [g, g.actors[g.player], g.world];
}

function advance(g) {
    for (let i = 0; i < 12; i++) step(g, {});
}

function objectives() {
    const [g, p, w] = solo(0);
    const o = g.objective = { x: -53, z: 0, kind: 'escort', part: 1, path: [[-53, 0], [-43, 0]], service: 0 };
    placeConvoy(w, o);
    Object.assign(p, { x: -53, z: 3.8, y: 0 });
    const wall = w.box(-53, 2, 2, 0.25, 3, 'wall');
    assert.equal(vehicleAccess(w, o, p), 'blocked');
    advance(g);
    assert.equal(o.x, -53, 'pushing through cover');
    wall.gone = true;
    advance(g);
    assert.ok(o.moving && o.x > -53);

    const [foundry, player, world] = solo(4);
    Object.assign(player, { x: -14, z: 8, y: 0, apex: 0 });
    advance(foundry);
    assert.equal(foundry.flagTime, 0, 'capture beneath the walkway');
    const y = snapshot(foundry).flagY;
    assert.equal(y, 3.2);
    Object.assign(player, { x: -15, z: 9, y, apex: y });
    advance(foundry);
    assert.ok(foundry.flagTime > 0);
    world.frames[world.decks[0].frame].gone = true;
    assert.equal(snapshot(foundry).flagY, 0, 'flag follows the remaining floor');
}

function returnLeg() {
    const g = createMatch({ mode: 'stopwatch', xp: [35, 0, 0, 0, 0, 0, 0] });
    for (const a of g.actors) points(g, a, 95);
    const saved = g.actors.map(a => ({ xp: a.xp.slice(), grade: serviceGrade(a.xp), points: a.points }));
    g.tick = g.duration * 120 - 1;
    step(g, {});
    assert.equal(g.leg, 1);
    assert.equal(g.actors[g.player].xp, g.xp);
    for (const a of g.actors) {
        assert.deepEqual({ xp: a.xp, grade: serviceGrade(a.xp), points: a.points }, saved[a.id]);
    }
}

function routes() {
    const a = { x: 0, z: 0, y: 0, job: 'guard', seed: 0, life: 0 };
    const b = { x: 2, z: 0, y: 0, hp: 100 };
    const g = { actors: [a, b], time: 0 };
    const living = routePreference(g, a);
    assert.ok(living(a) > 0);
    assert.equal(living({ x: -0.61, z: 0 }), 0);
    Object.assign(b, { hp: 0, down: 30, x: 9 });
    const injured = routePreference(g, a);
    assert.ok(injured(a) > 0);
    assert.equal(injured({ x: -9, z: 0 }), 0);

    const w = makeWorld(0);
    const layer = WIDTH * HEIGHT;
    for (const offset of [0, layer]) for (const sign of [-1, 1]) {
        const walk = new Uint8Array(layer * 2);
        const i = cell(sign * 58, 0) + offset;
        walk[i + sign * 3] = walk[i - sign * 4] = 1;
        assert.equal(nearest({ walk, tunnel: w.tunnel, maxZ: 37 }, sign * 58, 0, offset ? -4 : 0), i - sign * 4);
    }
    const target = { x: -49, z: 0 };
    const goal = nearest(w, target.x, target.z);
    const original = w.links, originalCosts = field(w, target);
    const wall = w.box(-53, 0, 1.5, 1.5, 3, 'wall');
    for (const gone of [false, true]) {
        wall.gone = gone;
        rebuild(w, true);
        if (kernel) assert.equal(kernel.loaded === w.links, true, 'local graph upload');
        const costs = walkCosts(w, goal);
        assert.deepEqual(field(w, target), costs);
        if (kernel) assert.deepEqual(routeField(w.links, goal), costs);
    }
    assert.deepEqual(walkCosts({ walk: w.walk, links: original }, goal), originalCosts);
}

function strike() {
    const g = createMatch({ botsOnly: true, teamSize: 16, seed: 1000 });
    const w = g.world;
    for (const f of w.frames) {
        if (f.kind !== 'building') continue;
        for (const a of f.supports) {
            if (Math.hypot(a.x, a.z) > 27 || a.kind !== 'wall' || a.h < 1) continue;
            const x = a.w < a.d ? a.x1 : a.x, z = a.w < a.d ? a.z : a.z1;
            if (w.cuts.length >= 11) continue;
            applyCut(w, [x - 0.06, 0.5, z - 0.06, x + 0.06, 0.62, z + 0.06, a.serial, 0]);
        }
    }
    structureTick(g);
    airstrikePressure(g, { x: 0, y: 1, z: 0 });
    g.time = 0.3;
    return g;
}

// Gate deterministic work and replay parity. Host timings are diagnostics,
// never a flaky pass/fail condition on a shared runner.
function pressure() {
    const g = strike(), w = g.world;
    const pending = w.falling.slice();
    assert.ok(pending.length >= 8);
    assert.deepEqual(fallParts(w, [], 0, 0), []);
    const times = [];
    let left = pending.length;
    while (left && times.length < pending.length) {
        const t = performance.now();
        structureTick(g);
        times.push(performance.now() - t);
        const waiting = pending.filter(f => !f.released).length;
        assert.ok(left - waiting > 0 && left - waiting <= 2, 'facade budget or progress');
        left = waiting;
        g.time += 1 / 30;
    }
    assert.equal(left, 0);
    for (const f of pending) {
        assert.ok(f.blocks.length && f.land >= f.started + f.duration);
    }
    const replay = makeWorld(0);
    for (const cut of w.cuts) applyCut(replay, cut);
    assert.deepEqual(replay.walls.map(a => a.solids), w.walls.map(a => a.solids));
    if (process.env.AURAGO_VT_BENCH !== '1') return;
    const live = createMatch({ botsOnly: true, teamSize: 16, seed: 1000 });
    const steps = [], snapshots = [];
    for (let i = 0; i < 2400; i++) {
        const t = performance.now();
        step(live);
        steps.push(performance.now() - t);
        if (i % 4 === 3) {
            const start = performance.now();
            structuredClone(snapshot(live, live.world.cuts.length));
            snapshots.push(performance.now() - start);
        }
    }
    const p95 = values => +values.sort((a, b) => a - b)[Math.floor(values.length * 0.95)].toFixed(3);
    console.log('32 actors, CPU time in ms', { stepP95: p95(steps), snapshotAndCloneP95: p95(snapshots),
        pressurePeak: +Math.max(...times).toFixed(3), facades: pending.length, cuts: w.cuts.length });
}

async function workerGate() {
    const saved = new Map(), frames = [];
    function stub(name, value) {
        saved.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
        Object.defineProperty(globalThis, name, { value, configurable: true });
    }
    try {
        stub('self', {});
        stub('postMessage', value => frames.push(structuredClone(value)));
        let tick;
        stub('setInterval', fn => { tick = fn; });
        await import('../ui/js/desktop/apps/voxel-territory/worker.js');
        const send = (kind, options) => self.onmessage({ data: { kind, options } });
        send('start', { xp: [95, 0, 0, 0, 0, 0, 0] });
        send('resetRanks');
        send('resetRanks');
        assert.equal(frames.length, 1, 'one in flight even when paused');
        send('received');
        send('received');
        assert.equal(frames.length, 2, 'flush the newest paused state once');
        assert.equal(frames[0].xp[0], 95);
        assert.equal(frames[1].xp[0], 0);
        send('resetRanks');
        self.onmessage({ data: { kind: 'pause', paused: false } });
        for (let i = 0; i < 40; i++) self.onmessage({ data: { kind: 'order', code: 'help' } });
        tick();
        tick();
        assert.equal(frames.length, 3, 'an event burst must not bypass the gate');
        send('received');
        assert.equal(frames.length, 4);
        assert.equal(frames[3].events.length, 80, 'lost events under backpressure');
        assert.equal(frames[3].tick, frames[2].tick, 'advanced through a full queue');
    } finally {
        for (const [name, descriptor] of saved) {
            if (descriptor) Object.defineProperty(globalThis, name, descriptor);
            else delete globalThis[name];
        }
    }
}

export async function checkAudit() {
    objectives();
    returnLeg();
    routes();
    pressure();
    await workerGate();
    console.log('Objective access, flag elevation, return ranks, routes, pressure budget and worker delivery passed');
}
