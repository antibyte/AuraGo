import assert from 'node:assert/strict';
import { createMatch, step } from '../ui/js/desktop/apps/voxel-territory/match.js';
import { controlQueue, mouseAim } from '../ui/js/desktop/apps/voxel-territory/player-input.js';
import { simulationClock } from '../ui/js/desktop/apps/voxel-territory/simulation-clock.js';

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

export function checkPlayerInput() {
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
