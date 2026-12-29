import assert from 'node:assert/strict';
import { approach, climbAccess } from '../ui/js/desktop/apps/voxel-territory/landscape.js';
import { createMatch, fire, step } from '../ui/js/desktop/apps/voxel-territory/match.js';
import { breath } from '../ui/js/desktop/apps/voxel-territory/marksmanship.js';
import { contactZone } from '../ui/js/desktop/apps/voxel-territory/rules.js';
import { ladderLayout } from '../ui/js/desktop/apps/voxel-territory/rungs.js';
import { steer, think } from '../ui/js/desktop/apps/voxel-territory/squad.js';
import { revive } from '../ui/js/desktop/apps/voxel-territory/supplies.js';
import { focusHeight } from '../ui/js/desktop/apps/voxel-territory/world.js';

function setup(role) {
    const g = createMatch({ index: 0, role, team: 0 });
    g.time = 10;
    const a = g.actors[g.player];
    for (const other of g.actors) if (a !== other) other.hp = other.down = other.respawn = 0;
    Object.assign(a, { x: -56, y: 0, z: 0, yaw: Math.PI / 2, pitch: 0, shield: 0, next: 0, ready: 0 });
    return [g, a];
}

function aid() {
    const [g, medic] = setup(1);
    const patient = Object.assign(g.actors.find(b => b !== medic && b.team === medic.team),
        { down: 30, x: -55, y: 0, z: 0 });
    for (let i = 0; i <= 30; i++) {
        g.time = 10 + i / 30;
        assert.equal(revive(g, medic), false);
    }
    assert.equal(medic.task.target, patient);
    assert.ok(focusHeight(medic) < 0.7);
    const shooter = Object.assign(g.actors.find(b => b.team !== medic.team),
        { hp: 100, x: -55.32, z: -4, y: 0, height: 1.75, yaw: Math.PI / 2, next: 0, slot: 2, pistol: 8 });
    const h = 0.79 - shooter.height * 0.9;
    shooter.pitch = Math.atan2(h, 4);
    const hit = range => contactZone(shooter, medic, 0, Math.sin(shooter.pitch), Math.cos(shooter.pitch), range);
    assert.equal(hit(6)?.zone, 'head', 'side shot missed the bent head');
    assert.equal(hit(2), null, 'shot went through cover');
    const before = medic.hp;
    fire(g, shooter);
    assert.ok(medic.hp < before, 'healing prevented damage');
    shooter.x = medic.x;
    assert.equal(contactZone(shooter, medic, 0, 0, 1, 6), null, 'phantom upright medic');
}

function marksmanship() {
    const [g, a] = setup(0);
    g.random = () => 0.85;
    function cone() {
        fire(g, a, 0.009);
        const e = g.events.filter(e => e.type === 'shot').at(-1);
        assert.equal(e.time, g.time);
        return Math.abs(Math.atan2(e.tx - a.x, e.tz - a.z));
    }
    const first = cone();
    for (let i = 0; i < 4; i++) {
        g.time = a.next + 0.005;
        assert.ok(cone() > first);
    }
    g.time += 0.5;
    assert.ok(Math.abs(cone() - first) < 1e-6);
    const [s, sniper] = setup(4);
    s.random = () => 0.5;
    const offset = breath(sniper, s.time);
    assert.ok(Math.abs(offset.yaw) > 0.001);
    fire(s, sniper, 0.002, undefined, true);
    const round = s.events.find(e => e.type === 'shot');
    assert.ok(Math.abs(Math.atan2(round.tz - sniper.z, round.tx - sniper.x) - sniper.yaw - offset.yaw) < 1e-6);
    sniper.height = 0.5;
    assert.ok(Math.abs(breath(sniper, s.time).yaw) < Math.abs(offset.yaw) * 0.1);
}

function duel(difficulty, botsOnly, online = false) {
    // The same roster slot can be a human or a watched bot.
    const g = createMatch({ difficulty, botsOnly, team: difficulty % 2, teamSize: 8 });
    if (online) g.online = { orders: [null, null], credit() {} };
    g.time = 10;
    for (const actor of g.actors) actor.hp = actor.shield = 0;
    const target = g.actors[g.player], bot = g.actors.find(a => a.team !== target.team);
    Object.assign(target, { x: -56, y: 0, z: 7, hp: 100 });
    Object.assign(bot, { x: -56, y: 0, z: 0, yaw: Math.PI / 2, hp: 100, focus: 0.5, charge: 0 });
    think(g, bot);
    assert.equal(bot.target, target);
    const ready = bot.ready;
    g.time += 0.2;
    think(g, bot);
    assert.equal(bot.ready, ready, 'tracking a visible target restarted the reaction delay');
    Object.assign(bot, { goal: { x: bot.x, z: bot.z }, job: 'guard', slot: 3, pitch: -0.07 });
    g.random = () => 0.85;
    g.time = ready - 1 / 30;
    steer(g, bot, 1 / 30);
    assert.ok(bot.lastShot < 10, 'bot fired before acquiring the target');
    g.time = ready;
    steer(g, bot, 1 / 30);
    const shot = g.events.find(e => e.type === 'shot');
    assert.equal(shot?.time, ready);
    return { delay: Math.round((ready - 10) * 1000), error: Math.abs(Math.atan2(shot.tx + 56, shot.tz)) };
}

function difficultyLevels() {
    for (const [level, baseline, extra, spread] of [[0, 515, 80, 1.06], [1, 385, 50, 1.03], [2, 255, 0, 1]]) {
        const peer = duel(level, true), player = duel(level, false);
        assert.equal(peer.delay, baseline);
        assert.equal(player.delay, baseline + extra);
        assert.ok(Math.abs(player.error / peer.error - spread) < 1e-6);
        for (const [botsOnly, offline] of [[true, peer], [false, player]]) {
            const online = duel(level, botsOnly, true);
            assert.equal(online.delay, offline.delay);
            assert.ok(Math.abs(online.error / offline.error - 1.05) < 1e-6);
        }
    }
}

function burst() {
    const [g, bot] = setup(0);
    const [b, c] = g.actors.filter(a => a.team !== bot.team);
    for (const t of [b, c]) Object.assign(t,
        { x: -56 + (t === b ? 0 : 0.8), z: 7, y: 0, hp: 500, shield: 0, disguise: 0 });
    Object.assign(bot, { human: false, target: b, goal: { x: -56, z: 0 }, job: 'guard', pitch: -0.07 });
    g.random = () => 0.93; // An isolated contact would be a single shot.
    const start = bot.ammo;
    for (let i = 0; i < 13; i++) {
        g.time = 10 + i / 30;
        steer(g, bot, 1 / 30);
    }
    assert.ok(start - bot.ammo >= 3, 'did not burst against a visible group');
    b.hp = 0;
    const left = bot.ammo;
    g.time += 0.15;
    steer(g, bot, 1 / 30);
    assert.equal(bot.ammo, left, 'kept firing after contact was lost');
}

function ladder() {
    const [g, a] = setup(0);
    const w = g.world;
    // Sandstorm, first watchtower outside the cathedral. Approach the drawn
    // ladder, including from inside the old blind zone past the boot anchor.
    const tower = w.structures.find(s => s.tower && s !== w.cathedral.tower).lift;
    const face = ladderLayout(tower);
    for (const [gap, side, yaw] of [[0.1, 0.12, 0], [1, 0.5, 0], [0.55, -0.55, Math.PI / 4],
        [0.55, 0.55, -Math.PI / 4]]) {
        Object.assign(a, { x: face.x - gap, z: face.z + side, y: 0, vy: 0, apex: 0, yaw,
            energy: 1, rungs: null, climbing: false });
        for (let n = 0; n < 65; n++) {
            const { x, z } = a;
            step(g, { up: true, sprint: true });
            assert.ok(a.x < face.x && Math.hypot(a.x - x, a.z - z) <= 8.6 / 120 + 1e-8);
            assert.ok(Math.cos(a.yaw - yaw) > 0.999999);
        }
        assert.ok(a.rungs === tower && a.y > 0.48, 'missed the watchtower ladder');
    }
    // A lateral correction must not leave the held forward key disabled.
    Object.assign(a, { x: face.x - 0.42, y: 0, apex: 0, z: face.z, vy: 0, yaw: 0 });
    for (let n = 0; n < 8; n++) step(g, { up: true, right: true, sprint: true });
    assert.ok(a.x < face.x && !a.climbing);
    for (let n = 0; n < 12; n++) step(g, { up: true });
    assert.ok(a.rungs === tower);
    Object.assign(a, { x: face.x + 0.8, z: face.z, y: 0, vy: 0, apex: 0, yaw: Math.PI, rungs: null, climbing: false });
    for (let n = 0; n < 25; n++) step(g, { up: true, sprint: true });
    assert.ok(a.x > face.x && !a.climbing, 'walked through the back of the ladder');
    tower.gaps = [[0, face.top]];
    for (let n = 0; n < 15; n++) step(g, { up: true, sprint: true });
    assert.ok(a.x < face.x && !a.climbing, 'destroyed ladder still blocks the player');
    delete tower.gaps;
    const rail = w.ladders[0];
    // Run under the walkway and out past the back of the ladder, then
    // across its face. Neither trajectory should give control to the rail.
    for (const [x, z, yaw, input] of [
        [-1.7, 0, 0, { up: true, sprint: true }],
        [0, -1.5, Math.PI / 2, { up: true, sprint: true }],
        [0.35, 0.1, Math.PI, { up: true, right: true }],
    ]) {
        Object.assign(a, { x: rail.x + x, y: 0, z: rail.z + z, yaw });
        for (let i = 0; i < 60; i++) {
            const { x, z } = a;
            step(g, input);
            assert.ok(!a.climbing && a.y === 0, 'grabbed the ladder while running past');
            assert.ok(Math.cos(a.yaw - yaw) > 0.999999, 'turned without mouse input');
            assert.ok(Math.hypot(a.x - x, a.z - z) <= 8.6 / 120 + 1e-8, 'jumped to the rail');
        }
    }
    Object.assign(a, { x: rail.x - 0.91, y: rail.levels[0], z: rail.z, yaw: Math.PI / 2 });
    step(g, { down: true });
    assert.ok(!a.climbing, 'backpedalling across the deck caught the ladder');
    Object.assign(a, { x: rail.x + 0.28, y: 0, z: rail.z + 0.08, yaw: Math.PI + 0.17, vy: 0 });
    step(g, { up: true });
    assert.ok(a.climbing);
    step(g, { lookX: 0.36, lookY: -0.14 });
    for (let i = 0; i < 50; i++) step(g, { up: true });
    assert.ok(Math.cos(a.yaw - Math.PI - 0.53) > 0.999999 && a.pitch === -0.14, 'ladder overrode mouse aim');
    // Reversing immediately at the well entrance must retrace the rim,
    // even while the player is still lining up with the shaft.
    for (const p of w.tunnel.ports) {
        const yaw = p.side < 0 ? 0 : Math.PI;
        Object.assign(a, { x: p.x + 2.02 * p.side, y: 0, z: p.z, yaw, vy: 0, rungs: null, climbing: false });
        for (let i = 0; i < 5 && !a.climbing; i++) step(g, { up: true });
        assert.ok(a.climbing);
        for (let i = 0; i < 10 && a.climbing; i++) {
            const x = a.x;
            step(g, { down: true });
            assert.ok((a.x - x) * p.side >= 0 && Math.abs(a.x - x) <= 2.1 / 120 + 1e-8, 'jumped into the well');
        }
        assert.ok(!a.climbing && a.y === 0 && Math.cos(a.yaw - yaw) > 0.999999);
    }
    const y = w.tunnel.via.y;
    Object.assign(a, { x: rail.x, y, z: rail.z, vy: 0, rungs: null });
    for (const human of [true, false]) {
        a.human = human;
        assert.equal(approach(w, a, 1, true), 0);
        a.rungs = rail;
        a.crossing = { ladder: rail, level: rail.levels[0] };
        assert.equal(climbAccess(w, a, 1, 1 / 30), false);
        assert.equal(a.y, y);
        assert.ok(!a.rungs);
    }
}

export function checkEngagements() {
    aid();
    marksmanship();
    difficultyLevels();
    burst();
    ladder();
}
