import { completeRevive } from './test-voxel-territory-fieldwork.mjs';
import assert from 'node:assert/strict';
import { breach, streetHeight } from '../ui/js/desktop/apps/voxel-territory/erosion.js';
import { blockedLane } from '../ui/js/desktop/apps/voxel-territory/detour.js';
import { createMatch, snapshot } from '../ui/js/desktop/apps/voxel-territory/match.js';
import { crossingRoute } from '../ui/js/desktop/apps/voxel-territory/flank.js';
import { roadHeight } from '../ui/js/desktop/apps/voxel-territory/frostpass.js';
import { dist } from '../ui/js/desktop/apps/voxel-territory/maps.js';
import { think, steer } from '../ui/js/desktop/apps/voxel-territory/squad.js';
import { cover } from '../ui/js/desktop/apps/voxel-territory/teamplay.js';
import { checkGroups } from './test-voxel-territory-groups.mjs';
import { checkPerception } from './test-voxel-territory-perception.mjs';
import { cell, clear, field, nearest, point, rebuild, trace, visible } from '../ui/js/desktop/apps/voxel-territory/world.js';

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

function street(index = 0, attack = 0) {
    const g = createMatch({ index, attack, botsOnly: true, seed: 1000 });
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

function cratePause() {
    for (const destroyed of [false, true]) {
        const g = street();
        const bot = place(g, 0, -41, -1), enemy = place(g, 8, -32, -3);
        Object.assign(bot, { hp: 38, reload: 2, yaw: Math.atan2(-2, 9) });
        run(g, [bot], 12);
        const stop = bot.crateStop;
        assert.ok(stop && !visible(g.world, bot, enemy));
        assert.equal(bot.height, 1.15);
        if (destroyed) {
            stop.box.gone = true;
            rebuild(g.world);
            think(g, bot);
            assert.equal(bot.crateStop, null, 'held on to a destroyed crate');
            continue;
        }
        for (let i = 0; i < 5; i++) {
            run(g, [bot], 6);
            assert.equal(bot.crateStop, stop, 'lost the chosen side when ducking');
            assert.equal(bot.height, 1.15);
            assert.equal(bot.job, 'cover');
        }
        run(g, [bot], 12);
        assert.ok(!bot.crateStop && bot.peekUntil > g.time, 'failed to leave cover');
        assert.equal(bot.height, 1.75);
    }
}

function craterCrossing() {
    const g = street();
    const a = place(g, 0, -45, -11), b = place(g, 3, -45, -9);
    place(g, 8, -24, -11);
    think(g, a);
    think(g, b);
    const { plan, pair } = b;
    assert.ok(pair && plan.kind === 'advance');
    const impact = p => breach(g.world, { x: p.x, z: p.z, y: 0.01, kind: 'mortar' });
    impact(b);
    run(g, [a, b], 7);
    assert.equal(b.y, -0.25);
    assert.ok(b.pair === pair && b.plan === plan && !b.crossing, 'lost the street route in a crater');
    run(g, [a, b], 10);
    assert.equal(b.y, 0);
    assert.ok(b.pair === pair && b.plan === plan);
    impact(plan.spot);
    think(g, b);
    assert.ok(b.pair === pair && b.plan && b.plan !== plan);
    assert.equal(streetHeight(g.world, b.plan.spot.x, b.plan.spot.z), 0);
}

function craterExit() {
    for (const sign of [1, -1]) {
        const g = street(3), w = g.world;
        // The street graph sees a direct route above the sunken obstruction.
        // At boot height the only way out of the room is behind the group.
        for (const bin of w.bins) bin.length = 0;
        w.decks = [];
        w.structures = [];
        w.access = [];
        w.ladders = [];
        const offset = sign === 1 ? 0 : 0.25;
        breach(w, { x: offset, z: -offset, y: 0.01, kind: 'support' });
        for (const z of [-3, 3]) w.box(-3 * sign, z, 10, 0.35, 3, 'wall', -1.6);
        w.rubble.push(w.box(sign, 0, 0.7, 6, 1.58, 'rubble', -1.6));
        rebuild(w);
        const team = [0, 1, 2, 3].map(id => {
            const a = place(g, id, -1.2 * id * sign, (id ? id % 2 ? 0.6 : -0.6 : 0) - offset);
            a.y = a.apex = streetHeight(w, a.x, a.z);
            return a;
        });
        assert.equal(team[0].y, -1.5);
        g.order = { x: 12 * sign, z: 0, ids: team.map(a => a.id), code: 'help' };
        const costs = field(w, g.order), original = costs.slice(), exited = new Set();
        assert.ok(costs[cell(sign, 0)] < costs[cell(0, 0)]);
        for (let frame = 0; frame < 600; frame++) {
            g.tick += 4;
            g.time = g.tick / 120;
            for (const a of team) {
                const { x, z } = a;
                if (!frame || (frame + a.id) % 6 === 0) think(g, a);
                steer(g, a, 1 / 30);
                assert.ok(Math.hypot(a.x - x, a.z - z) < 0.38, 'jumped through the rubble');
                assert.ok(clear(w, a.x, a.z, a.y, 0.34, a.height), 'cut through a solid');
                if (a.x * sign < -8.5 && a.y === 0) exited.add(a);
            }
        }
        assert.equal(exited.size, team.length, 'missed rear exit');
        assert.ok(team.every(a => dist(a, g.order) < 1.6), 'returned to the blocked doorway');
        assert.ok(team.some(a => a.diverted && a.diverted !== a.blockedLane), 'ignored team warning');
        assert.deepEqual(costs, original, 'changed shared routing costs');
    }
}

function circling() {
    const g = street(3), a = place(g, 0, 0, 0), goal = { x: 12, z: 0 };
    breach(g.world, { x: 3, y: 0.01, z: 0, kind: 'support' });
    for (const z of [1.1, -1.1, 1.1]) {
        a.z = z;
        assert.equal(blockedLane(g, a, goal, false), undefined);
        g.time += 1.4;
    }
    a.z = -1.1;
    const lane = blockedLane(g, a, goal, false);
    assert.ok(lane, 'pacing counted as progress');
    const peer = place(g, 1, -2, 0), enemy = place(g, 8, -2, 0);
    assert.equal(blockedLane(g, peer, goal, false), lane);
    assert.equal(blockedLane(g, enemy, goal, false), undefined);
    g.time = lane.until;
    assert.equal(blockedLane(g, peer, goal, false), undefined, 'stale warning');
}

function freshStart() {
    const g = street();
    const a = place(g, 0, -45, -11), medic = place(g, 1, -45, -10);
    place(g, 8, -24, -11);
    think(g, a);
    assert.ok(a.plan && a.pair && a.memory);
    Object.assign(a, { hp: 0, down: g.time + 30, strideX: 3, strideZ: -2 });
    medic.skillAt = 0;
    assert.ok(completeRevive(g, medic));
    assert.ok(!a.plan && !a.pair && !a.memory && !a.prone);
    assert.equal(Math.hypot(a.strideX, a.strideZ), 0);
    think(g, medic);
    assert.ok(!medic.pair || medic.pair === a.pair);
}

// A stationary test actor with enough health to outlast a complete detour.
// The observer starts in real cover. The second bot joins two seconds later.
function strongpoint([index, attack, x, z, bx, bz, tx, tz]) {
    const g = street(index, attack);
    const a = place(g, 0, x, z), target = place(g, 8, tx, tz);
    Object.assign(target, { height: 1.15, hp: 10000 });
    const spot = { x, z, y: 0, height: 1.15, cell: nearest(g.world, x, z) };
    const hide = cover(g.world, spot, target);
    assert.ok(hide && visible(g.world, spot, target));
    a.yaw = Math.atan2(tz - z, tx - x);
    a.plan = { kind: 'hold', stage: 0, path: [], settled: true, spot, hide, until: 20 };
    run(g, [a], 60);
    const b = place(g, 3, bx, bz);
    Object.assign(b, { job: attack ? 'guard' : 'work', yaw: a.yaw, passageAfter: 0, timeCheck: 10 });
    return { g, a, b, target };
}

function flanks() {
    const lane = [0, 0, -47, -11, -43, -9, -24, -11];
    const tunnels = [
        [0, 0, 4, -13, -30, -5, 22, -16],
        [0, 1, 6, -13, 29, -11, -9, -15],
        [4, 0, 10, 16, -40, -11, 28, 14],
        [4, 1, -3, -10, 40, 17, -16, -11],
    ];
    for (const route of [lane, ...tunnels]) {
        const { g, a, b, target } = strongpoint(route);
        const viaTunnel = route !== lane;
        const start = g.time;
        run(g, [a, b], 6);
        const op = g.flanks[a.team];
        assert.equal(op?.runner, b.id);
        assert.equal(op.support, a.id);
        assert.equal(!!op.tunnel, viaTunnel);
        let crossed = false, supporting = false;
        for (let frame = 0; frame < 1100 && !op.route?.settled; frame += 6) {
            run(g, [a, b], 6);
            if (b.y < -4 && dist(b, g.world.tunnel.via) < 1.3) crossed = true;
            if (a.lastShot > start && g.time - a.lastShot < 0.21 && a.plan?.hide && b.speed > 1) supporting = true;
            if (!viaTunnel) assert.ok(dist(b, target) > 4, 'shortcut across the held position');
        }
        assert.ok(supporting, 'the observer must engage while the runner moves');
        assert.equal(crossed, viaTunnel);
        assert.ok(op.route?.settled && !b.crossing && !b.passageTrip && b.y === 0);
        assert.ok((b.x - target.x) * op.dx + (b.z - target.z) * op.dz > 1.8);
        const arrived = g.time;
        run(g, [a, b], 54);
        assert.ok(b.lastShot > arrived && visible(g.world, b, target), 'no clear view from the far side');
    }

    // The closer candidate has a shorter route, but should stay in place
    // if already engaged, hurt or following a player command.
    for (const state of ['clear', 'hit', 'engaged', 'hurt', 'order']) {
        const { g, a, b, target } = strongpoint(lane);
        const near = place(g, 7, -38, -9);
        if (state === 'hit') near.hitAt = g.time;
        if (state === 'engaged') near.target = target;
        if (state === 'hurt') near.hp = near.max * 0.7;
        if (state === 'order') g.order = { ids: [near.id], code: 'here', x: -47, z: -11 };
        think(g, a);
        assert.equal(g.flanks[a.team].runner, state === 'clear' ? near.id : b.id, state);
    }

    const { g, a, b, target } = strongpoint(lane);
    target.speed = 4;
    think(g, a);
    assert.equal(g.flanks[a.team]?.runner, undefined, 'moving contact triggered a diversion');
    target.speed = 0;
    run(g, [a, b], 6);
    const op = g.flanks[a.team];
    const location = { ...op.focus };
    g.world.smoke.push({ x: target.x, y: 1, z: target.z, radius: 5 });
    target.z += 2;
    run(g, [a, b], 12);
    assert.deepEqual(op.focus, location);
    assert.ok(!a.target && !b.target);
    g.order = { ids: [b.id], code: 'here', x: -47, z: -11 };
    run(g, [a, b], 6);
    assert.ok(!b.passageTrip && b.job === 'order' && g.flanks[a.team].runner == null);

    // A replacement in the same cover can take over, but an old report
    // alone cannot keep the assignment alive through prolonged smoke.
    const next = strongpoint(lane);
    run(next.g, [next.a, next.b], 6);
    const active = next.g.flanks[next.a.team];
    next.a.hp = 0;
    const relief = place(next.g, 2, next.a.x, next.a.z);
    relief.plan = next.a.plan;
    run(next.g, [relief, next.b], 30);
    assert.equal(active.support, relief.id);
    assert.equal(active.runner, next.b.id);
    assert.ok(relief.plan.hide && relief.target === next.target && next.b.job === 'flank');
    const shot = relief.lastShot;
    next.g.world.smoke.push({ x: next.target.x, y: 1, z: next.target.z, radius: 5 });
    run(next.g, [relief, next.b], 198);
    assert.equal(relief.lastShot, shot);
    assert.ok(next.g.flanks[relief.team]?.runner == null && next.b.job !== 'flank');
}

function tunnelContacts() {
    for (const [index, left, right, z] of [[0, -7, 2, -16], [4, -23, -15, -4], [6, -24, -10, -4], [6, -24, -10, 13]]) {
        const g = street(index);
        const bots = [place(g, 5, left, z), place(g, g.teamSize + 5, right, z)];
        for (const a of bots) {
            a.y = a.apex = index === 6 ? roadHeight(a.x) : -4.8;
            if (g.world.tunnel) a.passageTrip = crossingRoute(g.world.tunnel, a.team).slice(1);
        }
        const pending = bots.map(a => a.passageTrip?.[0]);
        run(g, bots, 1);
        const view = snapshot(g);
        for (const a of bots) {
            assert.equal(a.job, 'defendTunnel');
            assert.ok(view.actors[a.id].fighting);
            if (index !== 6) assert.ok(a.defense.screened, 'missed connected recess');
        }
        run(g, bots, 96);
        assert.ok(g.events.some(e => e.type === 'shot'), 'never peeked to fire');
        assert.ok(bots[0].x < left + 1 && bots[1].x > right - 1, 'charged through contact');
        for (const [i, a] of bots.entries()) assert.equal(a.passageTrip?.[0], pending[i]);
        // The last observed point survives a short interruption. Do not
        // keep tracking the opponent while the two ends are screened.
        const a = bots[0], b = bots[1];
        const memory = a.memory.x;
        g.world.smoke.push({ x: (left + right) / 2, y: a.y + 1, z, radius: 5 });
        b.x += 0.45;
        run(g, [a], 18);
        assert.equal(a.target, null);
        assert.equal(a.memory.x, memory);
        assert.equal(a.job, 'defendTunnel');
        b.hp = 0;
        run(g, [a], 124);
        assert.ok(!a.defense);
        if (index !== 6) {
            assert.equal(a.job, 'passage');
            assert.equal(a.passageTrip[0], pending[0]);
        }
    }
}

export function checkTeamplay() {
    tunnelContacts();
    checkPerception();
    checkGroups();
    craterCrossing();
    craterExit();
    circling();
    relay();
    guardPost();
    lostCover();
    cratePause();
    freshStart();
    flanks();
}
