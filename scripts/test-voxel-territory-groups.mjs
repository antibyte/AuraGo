import assert from 'node:assert/strict';
import { createMatch, snapshot, step } from '../ui/js/desktop/apps/voxel-territory/match.js';
import { sites } from '../ui/js/desktop/apps/voxel-territory/maps.js';
import { coordinate, routePreference } from '../ui/js/desktop/apps/voxel-territory/groups.js';
import { routesFor } from '../ui/js/desktop/apps/voxel-territory/depot.js';
import { vergeGoal } from '../ui/js/desktop/apps/voxel-territory/tactics.js';
import { observerControls } from '../ui/js/desktop/apps/voxel-territory/observer.js';
import { clear, field, nearest } from '../ui/js/desktop/apps/voxel-territory/world.js';
import { steer, think } from '../ui/js/desktop/apps/voxel-territory/squad.js';
import { canSabotage, demolitionGoal, reserveCharge } from '../ui/js/desktop/apps/voxel-territory/demolition.js';
import { descent, detour, freeFeet } from '../ui/js/desktop/apps/voxel-territory/detour.js';
import { blast } from '../ui/js/desktop/apps/voxel-territory/devices.js';
import { structureTick } from '../ui/js/desktop/apps/voxel-territory/collapse.js';
import { avoid } from '../ui/js/desktop/apps/voxel-territory/vantage.js';

function rosters() {
    for (const index of sites.keys()) {
        const g = createMatch({ index, team: 1, teamSize: 16, role: 4, seed: 414 + index });
        const s = snapshot(g);
        assert.equal(s.teamSize, 16);
        assert.equal(s.player, 16);
        assert.equal(s.actors[s.player].role, 4);
        assert.equal(s.groups, undefined);
        assert.equal(g.actors.filter(a => a.human).length, 1);
        assert.equal(new Set(s.actors.map(a => a.name)).size, 32);
        assert.equal(new Set(s.actors.map(a => [a.x, a.z].join(','))).size, 32);
        for (const team of [0, 1]) {
            const members = s.actors.filter(a => a.team === team);
            assert.equal(members.length, 16);
            assert.equal(new Set(members.map(a => a.role)).size, 5);
            const costs = field(routesFor(g, members[0]), g.objective);
            for (const a of members) {
                assert.ok(clear(g.world, a.x, a.z, a.y));
                assert.ok(costs[nearest(g.world, a.x, a.z, a.y)], 'unreachable deployment on ' + sites[index].name);
            }
        }
        for (let i = 0; i < 24; i++) step(g);
        assert.ok(g.actors.every(a => a.human || (a.goal && a.job !== 'run')), 'missed a decision tick');
    }
    const g = createMatch({ team: 1, teamSize: 16, botsOnly: true, mode: 'stopwatch' });
    const cam = observerControls();
    cam.view(snapshot(g));
    cam.cycle(snapshot(g), -1);
    assert.equal(cam.view(snapshot(g)).watching, 31);
    const paused = snapshot(g);
    assert.ok(cam.watch(paused, 17));
    paused.actors[18].hp = 0;
    assert.ok(!cam.watch(paused, 18));
    assert.ok(!cam.watch({ ...paused, botsOnly: false }, 22));
    assert.equal(cam.view(paused).watching, 17);
    g.actors[31].points = 12;
    g.tick = 120 * g.duration - 1;
    step(g);
    assert.equal(g.leg, 1);
    assert.equal(g.actors.length, 32);
    assert.equal(g.player, 16);
    assert.equal(g.actors[31].points, 12);
    assert.ok(g.actors.every(a => !a.human && !a.pair));
    assert.deepEqual(g.flanks, []);
    assert.deepEqual(g.reports, []);
    for (const mode of ['survival', 'panzerfaust']) {
        const game = createMatch({ teamSize: 16, mode, botsOnly: true });
        for (let i = 0; i < 48; i++) step(game);
        assert.equal(game.actors.length, 32);
        assert.ok(game.actors.every(a => a.goal && (mode === 'survival' || a.slot === 5)));
    }
    assert.equal(createMatch({ teamSize: 12 }).teamSize, 8);
    assert.equal(createMatch({ index: 5, teamSize: 8 }).duration, 1320);
    assert.equal(createMatch({ index: 5, teamSize: 16 }).duration, 1380);
    for (const teamSize of [8, 16]) {
        const options = { index: 6, teamSize };
        assert.equal(createMatch(options).duration, 900);
        assert.equal(createMatch({ ...options, mode: 'survival' }).duration, 180);
        assert.equal(createMatch({ ...options, mode: 'panzerfaust' }).duration, 300);
    }
}

function teamwork(teamSize) {
    const g = createMatch({ index: 0, botsOnly: true, seed: 1000, teamSize });
    for (const a of g.actors) a.hp = 0;
    g.tick = 360;
    g.time = 3;
    const place = (id, x, z) => {
        const a = g.actors[id];
        return Object.assign(a, { x, z, y: 0, hp: a.max, job: 'work', shield: 0,
            skillAt: 200, deviceAt: 200, passageAfter: 100, lastX: x, lastZ: z, timeCheck: 10 });
    };
    const a = place(0, -45, -11), b = place(3, -45, -9);
    const enemy = place(teamSize, -24, -11);
    think(g, a);
    think(g, b);
    const group = a.pair;
    assert.deepEqual(group.ids, [0, 3]);
    const c = place(5, -46, -13), medic = place(1, -45, -10);
    medic.job = 'assist';
    g.time += 0.6;
    coordinate(g, a, a.memory);
    assert.equal(group.ids.length, 2, 'quiet pair should leave the extra bot free');
    a.hitAt = g.time;
    g.time += 0.46;
    think(g, a);
    assert.equal(c.pair, group);
    assert.equal(medic.pair, null);
    assert.deepEqual(snapshot(g).groups, [[3, 0, 5]]);
    // The third bot can plan against the report without inheriting sight.
    c.yaw = Math.PI;
    think(g, c);
    assert.equal(c.target, null);
    assert.equal(c.memory, null);
    assert.equal(c.plan?.focus, a.memory);
    assert.notEqual(c.plan.spot.cell, a.plan.spot.cell);
    const before = c.plan.focus.z;
    enemy.z += 5;
    assert.equal(c.plan.focus.z, before);
    b.reload = 1.5;
    coordinate(g, a, a.memory);
    assert.notEqual(group.lead, b.id);
    assert.equal(group.danger.x, a.x);
    const out = g.actors[group.lead];
    out.hp = 0;
    out.down = g.time + 30;
    const survivor = out === a ? c : a;
    coordinate(g, survivor, a.memory);
    assert.equal(group.ids.length, 2);
    assert.ok(group.ids.includes(group.lead) && !group.ids.includes(out.id));
    assert.equal(out.pair, null);
    g.time += 2;
    coordinate(g, survivor, null);
    assert.ok(!a.pair && !b.pair && !c.pair);
    assert.deepEqual(snapshot(g).groups, []);

    const engineer = place(2, g.objective.x + 1, g.objective.z);
    Object.assign(engineer, { deviceAt: 0, job: 'verge', goal: null, vergeUntil: g.time + 1 });
    assert.equal(vergeGoal(g, engineer), null);
    assert.ok(engineer.tryVerge > g.time);

    // Crowd preferences depend on friendly movement and expire with the
    // observed event. They never use hidden opponents as cost sources.
    for (const bot of g.actors) bot.hp = bot.down = 0;
    Object.assign(a, { hp: a.max, plan: null, job: 'work' });
    place(teamSize, a.x + 1, a.z);
    assert.equal(routePreference(g, a), undefined);
    b.down = g.time + 30;
    const prefer = routePreference(g, a);
    assert.ok(prefer({ x: a.x, z: a.z + 1 }) > prefer({ x: a.x, z: a.z - 1 }));
    g.time += 6;
    assert.equal(routePreference(g, a), undefined);
}

function trappedWalkers() {
    const g = createMatch({ index: 1, teamSize: 16, botsOnly: true, seed: 1000 });
    const a = g.actors[12], w = g.world;
    for (const b of g.actors) if (b !== a) b.hp = 0;
    const s = w.structures.find(s => s.roof);
    Object.assign(a, { x: s.x, z: s.z, y: s.roof.levels[0], vy: 0 });
    descent(w, a);
    assert.ok(a.perch?.returning && a.perch.lift === s.roof);
    a.perch = null;
    s.roof.gaps = [[1, 2]];
    descent(w, a);
    assert.ok(!a.perch, 'reused severed ladder');
    a.recover = detour(g, a, g.objective);
    assert.ok(a.recover && a.recover.y === a.y, 'no safe lateral move on isolated roof');
    g.devices = [{ kind: 'mine', team: a.team, x: a.x + 0.9, y: a.y, z: a.z }];
    assert.deepEqual(avoid(g, a, 1, 0), [1, 0]);
    Object.assign(a, { x: s.x - 3, z: s.z - s.d / 2 + 0.45, y: 0, height: 1.75 });
    assert.ok(!clear(w, a.x, a.z, a.y, 0.34));
    assert.ok(freeFeet(g, a) && clear(w, a.x, a.z, a.y, 0.34, a.height));
    assert.ok(a.z > s.z - s.d / 2, 'escaped through solid wall');

    // At an inside corner each first step runs along the other wall.
    // The regular 34 cm movement radius fits with just 5 mm to spare.
    Object.assign(a, { x: s.x, z: s.z, y: 0 });
    const corner = [
        { x0: a.x - 1, x1: a.x - 0.345, z0: a.z - 1, z1: a.z + 2, y: 0, h: 2 },
        { z0: a.z - 1, z1: a.z - 0.345, x0: a.x - 1, x1: a.x + 2, y: 0, h: 2 },
    ];
    w.bins = w.bins.map(() => corner);
    const step = detour(g, a, g.objective);
    assert.ok(step && (step.x > a.x || step.z > a.z), 'pinned in a walkable corner');
}

function engineerRaids() {
    {
        const g = createMatch({ index: 2, teamSize: 16, botsOnly: true, seed: 1000 });
        for (const b of g.actors) b.hp = b.down = 0;
        const a = g.actors.find(b => b.role === 2);
        const s = g.world.structures.find(s => s.tower);
        const ally = g.actors.find(b => b !== a && b.team === a.team);
        Object.assign(a, { hp: 100, charge: 1, deviceAt: 0, x: s.x, z: s.z, y: 0, shield: 0 });
        g.contacts = [[], []];
        const contacts = g.contacts[a.team];
        g.time = 44;
        const enemies = g.actors.filter(b => b.team !== a.team);
        contacts.push({ x: s.x + 6, z: s.z, y: 0, at: 44, id: enemies[0].id, life: enemies[0].life });
        assert.ok(!demolitionGoal(g, a), 'single passer-by');
        contacts.push({ x: s.x + 7, z: s.z, y: 0, at: 44, id: enemies[1].id, life: enemies[1].life });
        Object.assign(ally, { x: s.x, z: s.z, y: s.levels[0], hp: 100 });
        g.time += 2;
        assert.ok(!demolitionGoal(g, a), 'friendly sniper above');
        ally.hp = 0;
        g.time += 2;
        assert.equal(demolitionGoal(g, a)?.s, s, 'enemy group near a commanding tower');
        enemies[1].life++;
        assert.ok(!demolitionGoal(g, a), 'respawn did not cancel the old plan');
        assert.ok(!s.claimUntil, 'cancelled plan still reserved the tower');
    }
    for (const tower of [true, false]) {
        const g = createMatch({ index: 0, teamSize: 16, botsOnly: true, seed: 1000 });
        for (const b of g.actors) b.hp = b.down = 0;
        const a = g.actors.find(b => b.role === 2);
        const s = g.world.structures.find(s => !!s.tower === tower);
        Object.assign(a, { hp: 100, charge: 1, deviceAt: 0, x: s.x, z: s.z, y: 0, shield: 0, scan: 0 });
        g.time = 42;
        g.tick = 5040;
        g.contacts = [[], []];
        const enemy = g.actors.find(b => b.team !== a.team);
        const contact = { x: s.x, z: s.z, y: s.levels[0], at: 20, id: enemy.id, life: enemy.life };
        g.contacts[a.team][enemy.id] = contact;
        assert.ok(!demolitionGoal(g, a), 'old sighting');
        a.assessAt = 0;
        contact.at = g.time;
        enemy.life++;
        assert.ok(!demolitionGoal(g, a), 'sighting from previous life');
        a.assessAt = 0;
        contact.life = enemy.life;
        const plan = demolitionGoal(g, a);
        assert.equal(plan?.s, s);
        for (let i = 0; i < 420 && !g.devices.length; i++) {
            if (!(i % 6)) think(g, a);
            steer(g, a, 1 / 30);
            g.time += 1 / 30;
            g.tick += 4;
        }
        const bomb = g.devices[0];
        assert.equal(bomb?.kind, 'bomb');
        assert.ok(!bomb.depot && a.retreat && g.time > 49 && !canSabotage(g, a));
        g.time = bomb.until;
        blast(g, bomb);
        structureTick(g);
        assert.ok(s.parts.some(b => b.solids?.length || b.gone), 'no structural damage');
        assert.ok(g.world.falling.length, 'no detached pieces');
    }
    const g = createMatch({ index: 6, botsOnly: true });
    const a = g.actors.find(b => b.team === g.attack && b.role === 2);
    assert.equal(reserveCharge(g, a), false);
    g.stage = 1;
    g.progress = 0.75;
    assert.ok(reserveCharge(g, a));
    g.progress = 0;
    g.time = g.duration * 0.8;
    assert.ok(reserveCharge(g, a) && !demolitionGoal(g, a));
    g.objective.kind = 'demolish';
    g.time = 1;
    assert.ok(reserveCharge(g, a));
}

export function checkGroups() {
    trappedWalkers();
    engineerRaids();
    rosters();
    teamwork(8);
    teamwork(16);
    console.log('Both roster sizes, relay groups, shared sightings and route costs passed');
}
