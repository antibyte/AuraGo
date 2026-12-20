import assert from 'node:assert/strict';
import { createMatch, step } from '../ui/js/desktop/apps/voxel-territory/match.js';
import { controlQueue, mouseAim } from '../ui/js/desktop/apps/voxel-territory/player-input.js';
import { simulationClock } from '../ui/js/desktop/apps/voxel-territory/simulation-clock.js';
import { bindings } from '../ui/js/desktop/apps/voxel-territory/store.js';
import { steer } from '../ui/js/desktop/apps/voxel-territory/squad.js';
import { shovePose } from '../ui/js/desktop/apps/voxel-territory/equipment.js';

const report = (timeStamp, movementX, movementY = 0) => ({ timeStamp, movementX, movementY });

// Sprint down the nave, reverse the strafe and turn during a single slow
// frame. Compare every step with six individually delivered simulation ticks.
function cathedralTurn(batch, glitch) {
    const game = createMatch({ index: 0, seed: 123, teamSize: 16 });
    const p = game.actors[game.player], c = game.world.cathedral;
    Object.assign(p, { x: c.x, y: 0, z: c.z + c.end - 3, yaw: Math.PI / 2 });
    const keys = {}, clock = simulationClock(), aim = mouseAim(), poses = [];
    const inputs = controlQueue(e => {
        if (e.kind === 'input') keys[e.action] = e.down;
        else {
            keys.lookX = (keys.lookX || 0) + e.dx;
            keys.lookY = (keys.lookY || 0) + e.dy;
        }
    });
    const key = (at, action, down = true) => inputs.push({ kind: 'input', action, down, at }, at);
    const turn = (dx, dy, at) => inputs.push({ kind: 'look', dx, dy, at }, at);
    const frame = i => {
        if (batch && i !== 6) return;
        const now = i * 1000 / 120;
        for (let n = clock.due(game, now); n > 0; n--) {
            inputs.advance(clock.boundary(n - 1), now);
            step(game, keys);
            poses.push([p.x, p.y, p.z, p.yaw, p.pitch]);
        }
        clock.presented(game, game.tick, game.leg);
    };
    key(0, 'up');
    key(0, 'sprint');
    key(0, 'right');
    aim.read(report(2, 9), null, 0.0022, turn);
    frame(1);
    aim.read(report(12, 10), null, 0.0022, turn);
    frame(2);
    key(22, 'right', false);
    key(22, 'left');
    if (glitch) aim.read(report(24, 1100, -690), null, 0.0022, turn);
    frame(3);
    frame(4);
    aim.read(report(36, -8), null, 0.0022, turn);
    frame(5);
    frame(6);
    assert.equal(poses.length, 6);
    assert.ok(poses[1][0] < poses[0][0] && poses[2][0] > poses[1][0]);
    assert.ok(Math.abs(p.yaw - Math.PI / 2 - 11 * 0.0022) < 1e-8 && p.pitch === 0);
    assert.ok(p.z > c.z + c.end - 2.7 && p.z < c.z + c.end);
    return poses;
}

function closeContact() {
    assert.equal(bindings.shove, 'KeyT');
    assert.equal(new Set(Object.values(bindings)).size, Object.keys(bindings).length);
    const g = createMatch({ index: 0, teamSize: 8, friendly: false });
    const human = g.actors[g.player], bot = g.actors[8];
    for (const a of g.actors) a.hp = 0;
    function pair(a, b, x, y, z) {
        const pose = { x, y, z, hp: 100, height: 1.75, pitch: 0, vy: 0, apex: y, shield: 0, disguise: 0,
            next: 0, shovedAt: -5, ready: 0, shock: null, fall: null, prone: false, target: null, goal: null };
        Object.assign(a, pose, { z: z - 1.1, yaw: Math.PI / 2, target: b });
        Object.assign(b, pose, { yaw: -Math.PI / 2 });
    }
    for (const kind of ['rail', 'sill']) {
        const wall = g.world.walls.find(b => b.kind === kind && b.y > 2 && b.w > b.d &&
            b.z === (kind === 'sill' ? -16 : -3.9));
        const x = wall.x + (kind === 'sill' ? wall.w * 0.34 : 0), z = wall.z - wall.d / 2 - 0.38;
        for (const [a, b] of [[human, bot], [bot, human]]) {
            pair(a, b, x, wall.y, z);
            const keys = { shove: true };
            if (a.human) {
                step(g, keys);
                assert.equal(keys.shove, false);
            } else steer(g, a, 1 / 30);
            assert.equal(b.fall?.ledge?.serial, wall.serial, kind + ' not cleared');
            assert.ok(b.shock?.topple && b.shock.owner === a.id && b.hp === 100);
            assert.ok(shovePose(a, g.time + 0.13, false) > 0.95);
            a.hp = 0;
            for (let i = 0; i < 215; i++) step(g);
            assert.ok(b.z > wall.z && b.y < wall.y - 1 && b.hp < 100, kind + ' landing');
        }
        for (const skip of [{ disguise: g.time + 3 }, { team: bot.team }, { shield: g.time + 2 }, { z: z - 2 }]) {
            pair(bot, human, x, wall.y, z);
            Object.assign(human, skip);
            steer(g, bot, 1 / 30);
            assert.ok(!human.shock && bot.shovedAt < 0);
            human.team = g.team;
        }
        if (kind === 'sill') {
            pair(bot, human, wall.x, wall.y, z);
            steer(g, bot, 1 / 30);
            assert.ok(!human.shock, 'pushed through the masonry between windows');
        }
    }
    pair(human, bot, -56, 0, 0);
    bot.team = human.team;
    step(g, { shove: true });
    assert.ok(!bot.shock, 'friendly fire off');
    bot.team = 1 - human.team;
    step(g, { shove: true });
    assert.ok(!bot.shock, 'repeat during cooldown');
    pair(human, bot, -56, 0, 0);
    step(g, { shove: true });
    for (let i = 0; i < 60; i++) step(g);
    assert.ok(bot.z > 1.9 && bot.z < 2.3 && bot.hp === 100, 'clear level shove');
}

export function checkPlayerInput() {
    closeContact();
    assert.deepEqual(cathedralTurn(true, true), cathedralTurn(false, false));
    const aim = mouseAim();
    let x = 0, y = 0;
    const turn = (dx, dy) => { x += dx; y += dy; };
    // A real 180-degree flick, even when merged into one DOM event, must
    // survive an isolated bad sample and a fast reversal at high sensitivity.
    const samples = Array.from({ length: 60 }, (_, i) => report(2 * i, 8, 1));
    samples.splice(31, 0, report(61, 190, -4));
    aim.read(report(118, 670, 56), samples, 0.0066, turn);
    assert.ok(x > Math.PI && Math.abs(x - 480 * 0.0066) < 1e-8 && Math.abs(y + 60 * 0.0066) < 1e-8);
    aim.read(report(120, -12, -3), [report(120, 0)], 0.0066, turn);
    aim.reset(150);
    for (const e of [report(135, 14), report(151, NaN, 1), report(152, 0, Infinity), report(153, 0, 900)])
        aim.read(e, [], 0.0022, turn);
    assert.ok(Math.abs(x - 468 * 0.0066) < 1e-8 && Math.abs(y + 57 * 0.0066) < 1e-8);
    const seen = [], queue = controlQueue(e => seen.push(e.at));
    queue.push({ kind: 'input', at: 29 }, 30);
    queue.push({ kind: 'look', at: 20 }, 30);
    queue.advance(25, 30);
    assert.deepEqual(seen, [20]);
    queue.clear();
    queue.push({ kind: 'input', at: 35, down: true }, 35);
    for (let at = 36; at < 300; at++) queue.push({ kind: 'look', at }, at);
    queue.push({ kind: 'input', at: 300, down: false }, 300);
    queue.advance(400, 400);
    assert.deepEqual(seen, [20, 35, 300]);
}
