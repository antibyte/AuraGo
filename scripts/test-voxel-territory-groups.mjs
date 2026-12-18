import assert from 'node:assert/strict';
import { createMatch, snapshot, step } from '../ui/js/desktop/apps/voxel-territory/match.js';
import { sites } from '../ui/js/desktop/apps/voxel-territory/maps.js';
import { coordinate, routePreference } from '../ui/js/desktop/apps/voxel-territory/groups.js';
import { vergeGoal } from '../ui/js/desktop/apps/voxel-territory/tactics.js';
import { observerControls } from '../ui/js/desktop/apps/voxel-territory/observer.js';
import { clear, field, nearest } from '../ui/js/desktop/apps/voxel-territory/world.js';
import { think } from '../ui/js/desktop/apps/voxel-territory/squad.js';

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
            const costs = field(g.world, g.objective);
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
    assert.equal(createMatch({ index: 6, teamSize: 8 }).duration, 345);
    assert.equal(createMatch({ index: 6, teamSize: 16 }).duration, 360);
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

export function checkGroups() {
    rosters();
    teamwork(8);
    teamwork(16);
    console.log('Both roster sizes, relay groups, shared sightings and route costs passed');
}
