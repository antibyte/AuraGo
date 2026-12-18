import { completeRevive } from './test-voxel-territory-fieldwork.mjs';
import assert from 'node:assert/strict';
import { createMatch, ability, move, step, snapshot } from '../ui/js/desktop/apps/voxel-territory/match.js';
import { incapacitate } from '../ui/js/desktop/apps/voxel-territory/rules.js';
import { painTick } from '../ui/js/desktop/apps/voxel-territory/pain.js';
import { think, steer } from '../ui/js/desktop/apps/voxel-territory/squad.js';
import { groundStep, inView, seesEnemy } from '../ui/js/desktop/apps/voxel-territory/perception.js';
import { blast, equipmentTick } from '../ui/js/desktop/apps/voxel-territory/devices.js';
import { clear, visible } from '../ui/js/desktop/apps/voxel-territory/world.js';

function pair(index = 0) {
    const g = createMatch({ botsOnly: true, index, attack: 0 });
    g.time = 3;
    for (const actor of g.actors) Object.assign(actor, { hp: 0, shield: 0 });
    const [a, mate] = g.actors, b = g.actors[8];
    Object.assign(a, { x: -47, z: 0, y: 0, hp: 100, movingUntil: 30, goal: { x: -47, z: 0 }, deviceAt: 50 });
    Object.assign(b, { x: -55, z: 0, y: 0, hp: 100, speed: 5.8 });
    return { g, a, b, mate };
}

function eyes() {
    for (let i = 0; i < 6; i++) {
        const { g, a, b } = pair(i);
        const range = i === 0 || i === 4 ? 75 : 150;
        b.x = a.x + range;
        assert.ok(inView(g.world, a, b));
        b.x += 0.001;
        assert.ok(!inView(g.world, a, b));
        b.x -= 0.001;
        b.y = 4;
        assert.ok(!inView(g.world, a, b), 'range includes height');
    }
    const { g, a, b } = pair();
    Object.assign(b, { x: a.x - 1.5, lastShot: g.time, mark: 100 });
    Object.assign(a, { alert: 20, role: 4 });
    assert.ok(visible(g.world, a, b));
    think(g, a);
    assert.equal(a.target, null, 'nearby marked noise behind an alerted bot');
    assert.equal(a.memory, null);
    b.mark = 0;
    assert.equal(ability(g, a), false, 'scout cannot mark behind its back');
    assert.equal(b.mark, 0);
    a.yaw = Math.PI;
    think(g, a);
    assert.equal(a.target, b);
    const last = a.memory.x;
    b.x = a.x + 1.5;
    steer(g, a, 1 / 30);
    assert.equal(a.target, null);
    assert.equal(a.memory.x, last);
    assert.equal(a.lastShot, -5);
    // Test a long, unobstructed line above the skyline, in daylight and at night.
    for (const index of [0, 1]) {
        const { g, a, b } = pair(index);
        a.y = b.y = 30;
        b.x = a.x + 75;
        assert.ok(seesEnemy(g, a, b));
        b.x++;
        assert.equal(seesEnemy(g, a, b), index === 1);
        a.target = b;
        steer(g, a, 1 / 30);
        assert.equal(!!a.target, index === 1);
        a.pitch = 1.4;
        assert.ok(!inView(g.world, a, b));
    }
}

function ears() {
    const emit = (g, b) => groundStep(g, b, 0.95);
    const isolated = () => {
        const p = pair();
        p.b.x = p.a.x - 5.99;
        return p;
    };
    for (const edit of [
        ({ a, b }) => b.x = a.x - 6,
        ({ b }) => b.y = 1,
        ({ b }) => b.vy = 0.5,
        ({ b }) => b.prone = true,
        ({ b }) => b.speed = 0,
        ({ b }) => b.team = 0,
        ({ a }) => a.human = true,
        ({ mate, a }) => Object.assign(mate, { hp: 1, x: a.x + 20, y: 0, z: a.z }),
        ({ a, b }) => Object.assign(b, { role: 4, speed: 3, x: a.x - 2.001 }),
        ({ a, b }) => Object.assign(b, { x: a.x - 1, y: -2 }),
    ]) {
        const p = isolated();
        edit(p);
        emit(p.g, p.b);
        assert.equal(p.a.listen, null, String(edit));
    }
    for (const role of [2, 4]) {
        const { g, b, a, mate } = isolated();
        Object.assign(mate, { hp: 80, x: a.x, z: a.z + 20.01, y: 0 });
        Object.assign(b, { role, speed: 3, x: a.x, z: a.z + (role === 4 ? 2 : 5.99) });
        emit(g, b);
        assert.equal(a.listen?.yaw, Math.PI / 2);
        assert.equal(snapshot(g).actors[a.id].listenYaw, undefined);
        g.time += 0.08;
        b.z -= 10;
        assert.equal(snapshot(g).actors[a.id].listenYaw, Math.PI / 2);
        assert.equal(a.yaw, 0);
    }
    const { g, b, a, mate } = isolated();
    Object.assign(mate, { x: a.x, z: a.z + 1, y: 0, down: 15 });
    emit(g, b);
    assert.ok(a.listen, 'downed ally cannot keep watch');
    mate.hp = 80;
    steer(g, a, 1 / 30);
    assert.equal(a.listen, null, 'teammate joined during reaction');
    mate.hp = 0;
    emit(g, b);
    assert.equal(a.listen, null, 'do not pivot on every footfall');

    for (const [role, speed, audible] of [[4, 3, false], [4, 5.8, true], [2, 3, true]]) {
        const { g, a, b } = pair();
        Object.assign(b, { role, human: true, height: speed === 3 ? 1.18 : 1.75, x: -53.4 });
        for (let i = 0; i < 24; i++) move(g, b, speed, 0, 1 / 120);
        assert.equal(!!a.listen, audible);
        assert.equal(a.target, null);
        assert.equal(a.memory, null);
        assert.equal(b.mark, 0);
        if (!audible) {
            a.yaw = Math.PI;
            think(g, a);
            assert.equal(a.target, b, 'quiet does not mean invisible');
            continue;
        }
        // A step gives the historical bearing only. Walk off to the side
        // under smoke, then wait for a fresh optical contact.
        const old = a.listen.yaw;
        b.z += 2;
        g.world.smoke.push({ x: -50, y: 1.3, z: 1, radius: 2 });
        for (let i = 0; i < 26; i++) {
            const before = a.yaw;
            g.time += 1 / 30;
            steer(g, a, 1 / 30);
            assert.ok(Math.abs(a.yaw - before) <= 5 / 30 + 1e-8);
            if (i < 3) assert.equal(a.yaw, 0);
        }
        assert.ok(Math.cos(a.yaw - old) > 0.999);
        think(g, a);
        assert.equal(a.target, null);
        assert.equal(a.memory, null);
        g.world.smoke.length = 0;
        think(g, a);
        assert.equal(a.target, b);
    }
}

function casualty(draw = 0.25, distance = 4) {
    const p = pair();
    const { g, a, b } = p;
    g.painRandom = () => draw;
    b.x = a.x - distance;
    b.hitAt = g.time;
    incapacitate(g, b, a, false);
    g.tick = 360;
    step(g);
    assert.ok(!a.response && !b.pain.at, 'a fall alone alerted a bot');
    // Jump to the first cue without changing the listener's starting point.
    g.tick = Math.ceil(b.pain.due * 120) - 1;
    step(g);
    assert.equal(snapshot(g).actors[b.id].painAt, g.time);
    return p;
}

function callsForHelp() {
    // Each stopwatch leg starts with the same independent cue stream.
    const round = createMatch({ botsOnly: true, mode: 'stopwatch' });
    const first = round.painRandom();
    round.tick = round.duration * 120 - 1;
    step(round);
    assert.equal(round.leg, 1);
    assert.equal(round.painRandom(), first);

    for (const [draw, slot] of [[0.25, 2], [0.75, 1]]) {
        const { g, a, b } = casualty(draw, 5);
        const start = a.x;
        assert.equal(a.response?.slot, slot, 'exactly five metres');
        assert.equal(a.target, null);
        assert.equal(a.memory, null);
        const before = g.score.slice();
        for (let i = 0; i < 540 && b.down; i++) {
            step(g);
            if (Math.abs(a.x - b.x) > 1.15) assert.equal(b.integrity, 40);
        }
        const actions = g.events.filter(e => e.id === a.id && ['shot', 'swing'].includes(e.type));
        assert.ok(actions.length && actions.every(e => e.victim === b.id && e.hit &&
            (slot === 2 ? e.type === 'shot' && e.slot === 2 : e.type === 'swing')));
        assert.ok(start - actions[0].x > 3.8, 'must approach before acting');
        assert.equal(a.pistol, slot === 2 ? 5 : 8);
        assert.ok(!b.down && !b.pain && Math.abs(b.respawn - g.time - 10) < 1e-6);
        assert.deepEqual(g.score, before, 'duplicate score');
        assert.equal(b.deaths, 1);
    }
    assert.equal(casualty(0.25, 5.001).a.response, null);
    for (const change of [
        ({ b }) => b.team = 0,
        ({ b }) => b.y = 1,
        ({ a }) => a.human = true,
        ({ a }) => a.launcherOnly = true,
        ({ a }) => a.job = 'assist',
        ({ g }) => g.world.smoke.push({ x: -49, y: 1, z: 0, radius: 2 }),
    ]) {
        const p = pair();
        p.b.x = p.a.x - 5;
        incapacitate(p.g, p.b, p.a, false);
        change(p);
        p.b.pain = { due: 3, at: 0 };
        painTick(p.g, p.b);
        assert.equal(p.a.response, null, String(change));
    }
    const { g, a, b, mate } = pair();
    b.x = -51;
    incapacitate(g, b, a, false);
    Object.assign(mate, { hp: 100, x: -50, z: 0, y: 0, pistol: 0 });
    g.painRandom = () => 0.1;
    b.pain = { due: g.time, at: 0 };
    painTick(g, b);
    assert.equal(mate.response?.slot, 1, 'closest responder with empty sidearm');
    assert.equal(a.response, null);
    think(g, mate);
    // A stage change invalidates all goals between two AI decisions.
    mate.goal = null;
    g.devices.push({ kind: 'mine', team: 0, x: -49.5, y: 0, z: 0 });
    steer(g, mate, 1 / 30);
    assert.equal(mate.x, -50);

    for (const reason of ['smoke', 'revive', 'move']) {
        const { g, a, b } = casualty();
        think(g, a);
        assert.equal(a.job, 'check');
        if (reason === 'smoke') g.world.smoke.push({ x: -49, y: 1, z: 0, radius: 2 });
        if (reason === 'move') b.x += 1;
        if (reason === 'revive') {
            const medic = Object.assign(g.actors[9], { hp: 100, x: b.x, y: 0, z: 1 });
            assert.ok(completeRevive(g, medic));
            assert.equal(b.pain, null);
        }
        steer(g, a, 1 / 30);
        assert.equal(a.response, null, reason);
        assert.equal(b.integrity, 40);
    }
}

function escapeTogether() {
    const { g, a, mate, b } = pair();
    blast(g, { owner: 0, team: 0, kind: 'launcher', x: -52.2, y: 1.25, z: -11.65 });
    Object.assign(a, { x: -52.2, z: -11.3, hp: 120, height: 0.68, prone: true, yaw: Math.PI / 2 });
    Object.assign(mate, { x: -51.3, y: 0, z: -10.8, hp: 120 });
    b.hp = 0;
    for (let i = 0; i < 60; i++) {
        g.time += 1 / 30;
        equipmentTick(g, 1 / 30);
        for (const bot of [a, mate]) {
            if (i % 6 === 5) think(g, bot);
            steer(g, bot, 1 / 30);
            if (!i) {
                assert.equal(bot.job, 'withdraw', 'react before the next decision');
                assert.ok(bot.escape && !bot.prone && !g.world.falling[0].released);
            }
            assert.ok(clear(g.world, bot.x, bot.z, bot.y, 0.34, bot.height));
            assert.equal(bot.hp, 120);
        }
    }
    for (const bot of [a, mate]) {
        assert.equal(bot.escape, null);
        assert.notEqual(bot.job, 'withdraw');
    }
}

function contactCalls() {
    const { g, a, b, mate } = pair();
    for (const actor of [a, b, mate]) {
        Object.assign(actor, { role: 4, hp: 100, yaw: actor === b ? 0 : Math.PI });
    }
    Object.assign(mate, { x: a.x, z: a.z, y: a.y });
    const report = (actor, time) => {
        g.time = time;
        actor.charge = 1;
        assert.ok(ability(g, actor));
        assert.equal((actor === b ? a : b).mark, time + 4, 'quiet reports still renew marks');
    };
    const calls = team => g.events.filter(e => e.team === team && e.code === 'contact').map(e => e.time);
    report(a, 3);
    report(mate, 3);
    report(b, 3);
    report(a, 18);
    for (let t = 20; t <= 52; t += 2) report(t % 4 ? a : mate, t);
    assert.deepEqual(calls(a.team), [3], 'sustained sightings repeated over radio');
    assert.deepEqual(calls(b.team), [3], 'other team lost its own first call');
    report(mate, 64);
    assert.deepEqual(calls(a.team), [3, 64], 'fresh contact after a quiet interval');
}

export function checkPerception() {
    contactCalls();
    eyes();
    ears();
    callsForHelp();
    escapeTogether();
}
