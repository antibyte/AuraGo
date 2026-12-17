import assert from 'node:assert/strict';
import { approach, climbAccess } from '../ui/js/desktop/apps/voxel-territory/landscape.js';
import { createMatch, fire } from '../ui/js/desktop/apps/voxel-territory/match.js';
import { breath } from '../ui/js/desktop/apps/voxel-territory/marksmanship.js';
import { contactZone } from '../ui/js/desktop/apps/voxel-territory/rules.js';
import { steer } from '../ui/js/desktop/apps/voxel-territory/squad.js';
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
    const rail = w.ladders[0];
    const y = w.tunnel.via.y;
    Object.assign(a, { x: rail.x, y, z: rail.z, vy: 0 });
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
    burst();
    ladder();
}
