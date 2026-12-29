import { completeRevive } from './test-voxel-territory-fieldwork.mjs';
import { checkPlayerInput } from './test-voxel-territory-input.mjs';
import assert from 'node:assert/strict';
import { spawns, STEP } from '../ui/js/desktop/apps/voxel-territory/maps.js';
import { createMatch, step, spawn, fire, giveOrder, snapshot } from '../ui/js/desktop/apps/voxel-territory/match.js';
import { simulationClock } from '../ui/js/desktop/apps/voxel-territory/simulation-clock.js';
import { collect, dropPack, revive, postTick } from '../ui/js/desktop/apps/voxel-territory/supplies.js';
import { activate } from '../ui/js/desktop/apps/voxel-territory/devices.js';
import { incapacitate, damage, refresh, health, points, contactZone, SENSE } from '../ui/js/desktop/apps/voxel-territory/rules.js';
import { clear, field, nearest } from '../ui/js/desktop/apps/voxel-territory/world.js';
import { think } from '../ui/js/desktop/apps/voxel-territory/squad.js';
import { useEquipment } from '../ui/js/desktop/apps/voxel-territory/tactics.js';

function setup(options = {}) {
    const g = createMatch(options);
    const [p, medic, engineer, support, scout, , , , enemy] = g.actors;
    for (const a of g.actors) Object.assign(a, { x: 52, z: 0, y: 0, shield: 0 });
    Object.assign(p, { x: -56, z: 0, yaw: 0 });
    return { g, p, medic, engineer, support, scout, enemy };
}

function hits() {
    const { g, p, enemy } = setup();
    assert.equal(p.hp, 120);
    assert.equal(enemy.max, 120);
    Object.assign(enemy, { x: -50, z: 0 });
    function hit(height) {
        p.next = 0;
        p.pitch = Math.atan2(height - p.height * 0.9, 6);
        fire(g, p);
        return g.events.filter((e) => e.type === 'shot').at(-1).code;
    }
    assert.equal(hit(1.05), 'body');
    assert.equal(enemy.hp, 102);
    assert.equal(enemy.down, 0);
    assert.equal(hit(0.35), 'legs');
    assert.equal(enemy.hp, 89);
    enemy.hp = enemy.max;
    assert.equal(hit(1.59), 'head');
    assert.ok(g.events.findLast(e => e.type === 'shot').helmetHit);
    assert.equal(enemy.hp, 80, 'first head hit is reduced by the helmet');
    assert.equal(snapshot(g).actors[8].helmet, false);
    hit(1.59);
    assert.equal(g.events.findLast(e => e.type === 'shot').helmetHit, false);
    assert.equal(enemy.hp, 30);
    hit(1.59);
    assert.equal(enemy.hp, 0);
    assert.equal(p.heads, 3);
    assert.equal(p.kills, 1);
    assert.equal(p.xp[5], 5);
    assert.ok(enemy.down);
    for (let i = 0; i < 3; i++) hit(0.19);
    assert.equal(enemy.down, 0);
    assert.equal(enemy.respawn, 10);
    assert.equal(p.kills, 1, 'already downed players give no extra credit');
    Object.assign(enemy, { height: 1.18 });
    assert.equal(contactZone(p, enemy, 1, (1.17 - 1.575) / 6, 0, 10)?.zone, 'head');
    Object.assign(enemy, { height: 0.68, yaw: Math.PI });
    const angle = Math.atan2(0.29 - 1.575, 6 - 1.56);
    assert.equal(contactZone(p, enemy, Math.cos(angle), Math.sin(angle), 0, 10)?.zone, 'head');
    assert.equal(contactZone(p, enemy, 1, 0, 0, 10), null);
}

function locations() {
    for (let index = 0; index < 6; index++) {
        const { g, p } = setup({ index });
        const w = g.world,
            costs = field(w, { x: -54, z: 0 });
        assert.equal(g.packs.filter((item) => item.kind === 'health').length, 7);
        assert.equal(g.packs.filter((item) => item.kind === 'ammo').length, 5);
        for (const item of [...g.packs, g.post]) {
            assert(clear(w, item.x, item.z, 0, 0.4));
            assert.ok(costs[nearest(w, item.x, item.z)] > 0);
        }
        const item = g.packs[0];
        Object.assign(p, { x: item.x, z: item.z, reserve: p.capacity });
        collect(g);
        assert.equal(item.ready, 0);
        p.hp -= 23;
        collect(g);
        assert.equal(p.hp, p.max - 3);
        assert.equal(item.ready, 8);
        g.time = 4;
        collect(g);
        assert.equal(p.hp, p.max - 3);
        g.time = 8;
        collect(g);
        assert.equal(p.hp, p.max);
        g.time = 16;
        p.hp = 0;
        collect(g);
        assert.equal(p.hp, 0);
    }
}

function packs() {
    const { g, p, enemy, support } = setup({ role: 1 });
    const before = p.ammo;
    step(g, { slot: 6, shoot: true });
    const bag = g.packs.at(-1);
    assert.equal(p.ammo, before);
    assert.equal(bag.owner, p.id);
    assert.equal(bag.kind, 'health');
    assert.ok(p.charge >= 0.75 && p.charge < 0.751);
    Object.assign(enemy, { x: bag.x, z: bag.z, hp: 70 });
    collect(g);
    assert.equal(enemy.hp, 70, 'airborne bag');
    g.time = 1;
    collect(g);
    assert.equal(enemy.hp, 90, 'opponent may take the bag');
    assert.equal(p.points, 0);
    assert(!g.packs.includes(bag));
    p.charge = 0.49;
    assert(!dropPack(g, p));
    p.charge = 0.5;
    assert(dropPack(g, p, p));
    p.hp = 80;
    g.time = 2;
    collect(g);
    assert.equal(p.hp, 100, 'self pickup');
    assert.equal(p.points, 0);
    Object.assign(support, { x: -55, z: 0 });
    p.syringes--;
    p.reserve = 0;
    assert(dropPack(g, support, p));
    g.time = 3;
    collect(g);
    assert.equal(p.syringes, p.limit);
    assert.equal(p.reserve, 36);
    assert.equal(support.xp[3], 1);
    p.charge = 1;
    p.xp[1] = 50;
    assert(dropPack(g, p));
    assert.equal(p.charge, 0.85);
    g.time = 34;
    collect(g);
    assert.equal(g.packs.length, 12, 'unclaimed drops expire');
    const b = g.packs[0];
    Object.assign(p, { x: b.x, z: b.z, y: 3.2, hp: 50 });
    collect(g);
    assert.equal(p.hp, 50, 'no pickup from another floor');
    Object.assign(p, { x: -41.6, z: -21, y: 0 });
    g.packs = [{ x: -40.54, y: 0, z: -21, owner: -1, height: 0.3, ready: 0, kind: 'health' }];
    collect(g);
    assert.equal(p.hp, 50, 'no pickup through a wall');
}

function casualties() {
    const { g, p, medic, enemy } = setup();
    p.hp = 1;
    damage(g, p, enemy, 'body', 5);
    assert.equal(p.hp, 0);
    g.tick = 17 * 120;
    step(g);
    assert.equal(p.hp, 0, 'medic window stays open');
    assert.equal(p.down, 30);
    giveOrder(g, 'medic');
    const responder = g.actors[g.order.ids[0]];
    Object.assign(responder, { x: -55, z: 0, charge: 0 });
    think(g, responder);
    assert.equal(p.hp, 0);
    assert.ok(completeRevive(g, responder));
    assert.equal(p.hp, 60);
    assert.equal(p.shield, g.time + 2, 'reviving does not grant a full spawn shield');
    assert.equal(responder.syringes, 9);
    assert.equal(responder.xp[1], 4);
    assert.equal(g.order, null);
    assert.equal(p.respawn, 0);
    Object.assign(medic, { x: -55, z: 0, skillAt: 0, syringes: 0 });
    p.hp = 1;
    damage(g, p, enemy, 'body', 5);
    assert(!revive(g, medic));
    medic.syringes = 1;
    medic.xp[1] = 90;
    assert(completeRevive(g, medic));
    assert.equal(p.hp, p.base);
    p.hp = 1;
    damage(g, p, enemy, 'body', 5);
    step(g, { jump: true });
    assert.equal(p.down, 0);
    assert.equal(p.respawn, g.time + 10);
    assert(!revive(g, medic));
    g.tick += 1198;
    step(g, { jump: true });
    assert.equal(p.hp, 0);
    g.role = 4;
    step(g);
    assert.equal(p.role, 4);
    assert.equal(p.hp, p.max);
    assert.equal(p.life, 2);
    assert.equal(p.helmet, true);
}

function deadlines() {
    for (const [mode, respawnDelay] of [['objective'], ['objective', 3], ['stopwatch', 3], ['survival', 3]]) {
        const { g, p, medic, enemy } = setup({ mode, respawnDelay });
        const deadline = 30 + (respawnDelay ?? 10);
        assert.equal(snapshot(g).respawnDelay, deadline - 30);
        p.hp = enemy.hp = 1;
        damage(g, p, enemy, 'body', 4);
        damage(g, enemy, p, 'body', 4);
        assert.equal(enemy.down, 30);
        g.tick = 30 * 120 - 2;
        step(g);
        assert.ok(p.down && enemy.down);
        step(g);
        assert.equal(p.down, 0);
        assert.equal(p.respawn, mode === 'survival' ? 0 : deadline);
        assert.equal(enemy.respawn, p.respawn);
        Object.assign(medic, { x: p.x, z: p.z });
        assert.ok(!revive(g, medic));
        g.tick = deadline * 120 - 2;
        step(g);
        assert.equal(p.hp, 0);
        step(g);
        assert.equal(p.hp > 0, mode !== 'survival');
        assert.equal(enemy.hp > 0, mode !== 'survival');
        if (!p.hp) continue;
        assert.equal(p.shield, deadline + 5);
        assert.equal(enemy.shield, p.shield);
        g.tick += 598;
        step(g);
        Object.assign(p, { x: -54, y: 0, z: 0, yaw: 0, pitch: -0.07 });
        Object.assign(enemy, { x: -50, y: 0, z: 0 });
        const hp = enemy.hp;
        fire(g, p);
        assert.equal(p.shield, 0, 'firing ends protection even on a miss');
        assert.equal(enemy.hp, hp, 'the last tick before expiry is protected');
        step(g);
        p.next = 0;
        fire(g, p);
        assert.ok(enemy.hp < hp, 'the first tick at five seconds is vulnerable');
    }
    const { g, p } = setup({ role: 4 });
    assert.ok(activate(g, p, 'satchel'));
    // At this offset adding five seconds to the float clock can cost an extra tick.
    g.tick = 1206;
    g.time = g.tick * STEP;
    spawn(g, p);
    assert.equal(p.shield, (g.tick + 600) * STEP);
    assert.ok(activate(g, p, 'satchel'));
    assert.equal(g.devices[0].until, g.time);
    assert.equal(p.shield, 0, 'detonating a previously planted satchel ends protection');

    const { g: game, p: bot, enemy: target } = setup();
    bot.human = false;
    spawn(game, bot);
    Object.assign(bot, { x: -56, z: 0, yaw: 0, target });
    target.x = -44;
    game.tick = 239;
    game.time = game.tick * STEP;
    assert.equal(useEquipment(game, bot), false);
    game.tick++;
    game.time = game.tick * STEP;
    assert.ok(useEquipment(game, bot), 'spawn protection does not delay a bot launcher for five seconds');
    assert.equal(bot.shield, 0);
}

function progression() {
    const { g, p, medic, engineer } = setup({ xp: [1, 2, 3, 4, 5] });
    assert.deepEqual(g.xp, [1, 2, 3, 4, 5, 0, 0]);
    points(g, p, 90, SENSE);
    health(g, p);
    assert.equal(p.max, 135);
    medic.hp = 97;
    refresh(g, medic);
    assert.equal(medic.hp, 100);
    medic.hp = medic.base;
    refresh(g, medic);
    assert.equal(medic.hp, 122);
    Object.assign(engineer, { x: g.post.x, z: g.post.z, using: true });
    for (let i = 0; i < 81; i++) postTick(g, 0.05);
    assert.equal(g.post.owner, engineer.team);
    const check = setup({ role: 1, xp: [0, 140, 0, 0, 0] });
    assert.equal(check.p.syringes, 12);
    step(check.g, { slot: 5 });
    step(check.g, { slot: 5, shoot: true });
    assert.equal(check.p.syringes, 11);
    assert.ok(check.p.braced > 10);
}

function motionAndKit() {
    const { g, p } = setup({ role: 1 });
    const clip = p.ammo;
    step(g, { leanRight: true, shoot: true });
    assert(p.lean > 0);
    assert.equal(p.ammo, clip);
    step(g, { prone: true, up: true, shoot: true, slot: 6, reload: true });
    assert.equal(p.slot, 3);
    assert.equal(p.ammo, clip);
    assert.equal(p.reload, 0);
    step(g, { shoot: true });
    assert.equal(p.ammo, clip - 1);
    p.energy = 0;
    step(g, { jump: true });
    assert.equal(p.vy, 0);
    const scout = setup({ role: 4 });
    step(scout.g, { slot: 7, shoot: true });
    assert.equal(scout.p.slot, 7);
    assert.equal(scout.p.ammo, 10, 'binoculars preserve the precision rifle clip');
    step(scout.g, { slot: 3 });
    assert.equal(scout.p.slot, 3);
    const { g: rescue, p: helper, engineer } = setup({ role: 1 });
    Object.assign(engineer, { x: helper.x + 1, z: helper.z, hp: 0, down: 10 });
    step(rescue, { slot: 5, shoot: true });
    for (let i = 0; i < 419; i++) step(rescue, { shoot: true });
    assert.equal(helper.syringes, 10);
    assert.equal(engineer.hp, 0);
    step(rescue, { shoot: true });
    assert.equal(helper.syringes, 9);
    assert.equal(engineer.hp, Math.ceil(engineer.base / 2));
}

function supportAndRoutes() {
    const { g, medic, p } = setup();
    p.hp = 55;
    Object.assign(medic, { x: -54, z: 0 });
    giveOrder(g, 'medic');
    think(g, medic);
    assert.equal(p.hp, 55, 'the request does not directly heal the player');
    assert.equal(g.packs.at(-1).owner, medic.id);
    g.time = 0.5;
    collect(g);
    assert.equal(p.hp, 75);
    assert.equal(medic.xp[1], 1);
    assert.equal(g.order, null);
    g.stage = 1;
    g.flag = g.team;
    const sp = spawns(g);
    assert.deepEqual(sp[0], { x: -54, z: 0, base: true });
    assert.equal(sp[1].x, g.world.site.flag[0]);
    g.baseSpawn = true;
    Object.assign(p, { hp: 0, down: 0, respawn: 1 });
    g.tick = 119;
    step(g);
    assert(p.x < -50);
}

function convoy() {
    const { g, p } = setup({ role: 2 });
    const [x, z, kind, path] = g.world.site.route[2];
    g.stage = 2;
    g.objective = { x, z, kind, path, part: 1, broken: true, service: 0 };
    g.world.open = true;
    Object.assign(p, { x, z });
    for (let i = 0; i < 30; i++) step(g);
    assert.equal(g.progress, 0);
    g.objective.service = 0.99;
    for (let i = 0; i < 18; i++) step(g, { slot: 5, shoot: true });
    assert.equal(g.objective.broken, false);
    assert(g.progress > 0);
    const game = setup({ index: 2, mode: 'stopwatch', role: 2 });
    const s = game.g;
    s.stage = 2;
    s.objective = { x: game.p.x, z: game.p.z, kind: 'transmit' };
    s.tick = 120 * 90 - 1;
    s.progress = 0.9999999;
    step(s, { use: true });
    assert(s.first.won);
    assert.equal(s.duration, 90);
    assert.equal(s.leg, 1);
    assert.equal(s.attack, 1);
    s.tick = 90 * 120 - 1;
    step(s);
    assert.equal(s.winner, 0, 'successful first run wins if the return leg times out');
}

function formats() {
    const { g, p, enemy } = setup({ mode: 'survival' });
    for (const a of g.actors) if (a.team === 1) a.hp = 0;
    points(g, p, 10);
    assert.equal(p.points, 0);
    assert.equal(enemy.respawn, 0);
    g.tick = 5;
    step(g);
    assert.equal(g.winner, p.team);
    const quick = setup({ respawnDelay: 3 });
    incapacitate(quick.g, quick.p, quick.enemy, false);
    step(quick.g, { jump: true });
    const deadline = quick.g.time + 3;
    step(quick.g, { jump: true });
    assert.equal(quick.p.respawn, deadline, 'giving up starts one short countdown');
    const rockets = setup({ mode: 'panzerfaust', respawnDelay: 3 });
    incapacitate(rockets.g, rockets.p, rockets.enemy, false);
    assert.equal(rockets.p.respawn, 3);
    const game = createMatch({ mode: 'stopwatch', respawnDelay: 3 });
    game.tick = game.duration * 120 - 1;
    step(game);
    assert.equal(game.leg, 1);
    assert.equal(game.respawnDelay, 3);
    assert.equal(game.attack, 1);
    assert.equal(game.first.won, false);
    game.tick = game.duration * 120 - 1;
    step(game);
    assert.equal(game.winner, 2, 'double timeout is a draw');
}

function observerIsolation() {
    const clean = createMatch({ botsOnly:true, mode:'stopwatch' });
    const watched = createMatch({ botsOnly:true, mode:'stopwatch', team:1, role:4 });
    assert.equal(watched.actors.filter(a => a.human).length,0);
    assert.deepEqual(watched.actors.map(a=>a.role),clean.actors.map(a=>a.role));
    giveOrder(watched,'here',0,0);
    assert.equal(watched.order,null);
    assert.equal(watched.commands,0);
    for(let i=0;i<600;i++){
        step(watched,{up:true,shoot:true,jump:true,slot:4,lookX:1,use:true});
        step(clean);
    }
    const a=snapshot(watched);
    assert.equal(a.botsOnly,true);
    assert.deepEqual(a.actors,snapshot(clean).actors);
    watched.world.debris.push({born:0,life:8});
    watched.tick=watched.duration*120-1;
    step(watched);
    assert.equal(watched.leg,1);
    assert.ok(watched.botsOnly && watched.actors.every(a=>!a.human));
    assert.deepEqual(watched.world.debris,[]);
}

function panzerfaust() {
    const mode = 'panzerfaust';
    const g = createMatch({mode, role: 4, xp: Array(7).fill(200)});
    const p = g.actors[g.player];
    const kit = a => a.role === 0 && a.slot === 5 && a.rockets === Infinity &&
        !a.ammo && !a.reserve && !a.pistol && !a.spare && !a.shells && !a.grenades;
    assert.equal(g.duration, 300);
    assert.ok(g.world.open && g.packs.every(b => b.kind === 'health'));
    assert.equal(g.actors.length, 16);
    assert.ok(g.actors.every(kit));
    for (const item of ['grenade', 'mortar', 'mine', 'support', 'smoke']) assert.equal(activate(g, p, item), false);
    giveOrder(g, 'medic');
    giveOrder(g, 'supply');
    assert.ok(!g.order);
    p.pitch = 1.02;
    p.charge = 0;
    for (let i = 0; i < 380; i++) step(g, {shoot: true, slot: 1 + i % 10, reload: true, use: true, skill: true});
    const launches = g.events.filter(e => e.id === p.id && e.type === 'launch');
    assert.equal(launches.length, 4);
    assert.ok(launches.every(e => e.code === 'launcher'));
    assert.ok(snapshot(g).actors[g.player].charge < 1);
    const enemy = g.actors.find(a => a.team !== p.team);
    const score = g.score[enemy.team];
    incapacitate(g, p, enemy, false);
    assert.equal(g.score[enemy.team], score + 1);
    assert.ok(!p.down && Math.abs(p.respawn - g.time - 10) < 1e-6);
    for (let i = 0; i < 1199; i++) step(g, {jump: true});
    assert.equal(p.hp, 0);
    step(g);
    assert.ok(p.hp > 0 && g.actors.every(kit));
    assert.ok(g.xp.every(n => !n));
    for (const [blue, red, winner] of [[4, 3, 0], [1, 7, 1], [3, 3, 2]]) {
        const bots = createMatch({mode, botsOnly: true, index: winner});
        if (!winner) {
            for (let i = 0; i < 2400; i++) step(bots);
            const shots = bots.events.filter(e => e.type === 'launch');
            assert.ok(shots.some(e => e.team === 0) && shots.some(e => e.team === 1));
            assert.ok(shots.every(e => e.code === 'launcher') && bots.actors.every(kit));
            assert.ok(!bots.events.some(e => ['shot', 'swing', 'skill'].includes(e.type)));
        }
        bots.score = [blue, red];
        bots.tick = 300 * 120 - 1;
        step(bots);
        assert.equal(bots.winner, winner);
    }
    const normal = createMatch({role: 4});
    assert.equal(normal.actors[normal.player].role, 4);
    assert.ok(normal.actors[normal.player].ammo > 0);
}

function cathedralSprint() {
    for (const teamSize of [8, 16]) for (const sprint of [true, false]) {
        const g = createMatch({ index: 0, seed: 123, teamSize });
        const p = g.actors[g.player], c = g.world.cathedral, portal = c.z + c.end;
        Object.assign(p, { x: c.x, y: 0, z: portal - 3, yaw: Math.PI / 2 });
        const input = { up: true, sprint }, clock = simulationClock();
        const advance = (frame, render) => {
            const count = clock.due(g, frame * 1000 / 60);
            for (let n = 0; n < count; n++) step(g, input);
            if (render) clock.presented(g, g.tick, g.leg);
        };
        for (let frame = 1; frame <= 5; frame++) advance(frame, true);
        const before = p.z, tick = g.tick;
        assert.ok(Math.abs(before - (portal - 3) - (sprint ? 8.6 : 5.8) * 5 / 60) < 1e-6);
        // The worker still receives timer callbacks while the renderer stalls.
        // A delivery acknowledgement is not proof of a new displayed pose.
        for (let frame = 6; frame <= 60; frame++) advance(frame, false);
        assert.equal(g.tick - tick, 6);
        assert.ok(p.z > before && p.z - before <= 0.43001 && p.z < portal);
        const stopped = p.z;
        input.up = false;
        clock.presented(g, g.tick, g.leg);
        advance(61, true);
        assert.equal(g.tick, tick + 8);
        assert.equal(p.z, stopped);
        input.up = true;
        for (let frame = 62; frame <= 96; frame++) advance(frame, true);
        assert.ok(p.z > portal && p.life === 1 && p.hp > 0);
        clock.reset(1800);
        const next = { leg: 1, tick: 0 };
        clock.presented(next, 1000, 0);
        assert.equal(clock.due(next, 3000), 6);
        next.tick = 6;
        clock.presented(next, 5, 0);
        clock.presented(next, 700, 1);
        assert.equal(clock.due(next, 3020), 0);
    }
}

function finalWarning() {
    for (const mode of ['objective', 'stopwatch', 'survival', 'panzerfaust']) {
        const g = createMatch({ mode });
        if (mode === 'stopwatch') {
            g.leg = 1;
            g.duration = 8951 / 120;
        }
        g.tick = Math.round(g.duration * 120) - 30 * 120 - 2;
        const warnings = () => g.events.filter(e => e.code === 'thirty');
        step(g);
        assert.equal(warnings().length, 0);
        step(g);
        assert.deepEqual(warnings().map(e => e.team), [0, 1]);
        assert.ok(warnings().every(e => e.command && e.id === -1 && Math.abs(e.time + 30 - g.duration) < 1e-6));
        step(g);
        assert.equal(warnings().length, 2);
    }
}

export function checkTeamRules() {
    checkPlayerInput();
    cathedralSprint();
    finalWarning();
    panzerfaust();
    observerIsolation();
    hits();
    locations();
    packs();
    casualties();
    deadlines();
    progression();
    motionAndKit();
    supportAndRoutes();
    convoy();
    formats();
}
