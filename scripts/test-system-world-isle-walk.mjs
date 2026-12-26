// Walking on the four small islands: every stop is reachable on foot from the berth by the module's own movement
// rules, one path per island is walked with real steps, and no amount of wandering leads into water, off the jetty,
// up a rock face or into a corner without a way out.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createIsleWalk, walkLimits as L } from '../ui/js/desktop/apps/sysworld-isle-walk.js';
import { heightGrid } from '../ui/js/desktop/apps/sysworld-terrain-cliffs.js';
import { ISLES, BERTHS, JETTIES, DECK_Y } from '../ui/js/desktop/apps/sysworld-isles.js';

const island = new URL('../ui/3d/system-world/island/', import.meta.url);
const meta = JSON.parse(readFileSync(new URL('terrain.json', island))), bin = readFileSync(new URL('height.bin', island));
const field = heightGrid(meta, new Uint16Array(bin.buffer, bin.byteOffset, bin.length / 2));
const ground = (x, z) => field.sample(field.data, x, z);
const walk = createIsleWalk({ ground }), DT = 1 / 60, CELL = .25, report = {};
const heading = (dx, dz) => Math.atan2(-dx, -dz);

for (const [number, isle] of ISLES.entries()) {
  const berth = BERTHS.find(b => b.id === isle.id), jetty = JETTIES[number];
  const start = walk.enter(berth.step);
  assert(Math.hypot(start.x - berth.step.x, start.z - berth.step.z) < 1e-9, `${isle.id}: the berth step is standable`);
  assert(start.ground === 'plank' && Math.abs(start.floor - DECK_Y) < 1e-9 && Math.abs(start.y - DECK_Y - L.eye) < 1e-9);
  // every place reachable from the berth on a 25 cm grid
  const seen = new Map(), key = (i, j) => i + ',' + j, at = (i, j) => [berth.step.x + i * CELL, berth.step.z + j * CELL];
  seen.set(key(0, 0), null);
  const queue = [[0, 0]];
  for (let head = 0; head < queue.length; head++) {
    const [i, j] = queue[head], [x, z] = at(i, j);
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
      if ((!di && !dj) || seen.has(key(i + di, j + dj))) continue;
      const [nx, nz] = at(i + di, j + dj);
      if (!walk.canStep(x, z, nx, nz)) continue;
      assert(Math.hypot(nx - isle.centre[0], nz - isle.centre[1]) < isle.reach + 20, `${isle.id}: the walk stays on the island`);
      seen.set(key(i + di, j + dj), key(i, j)); queue.push([i + di, j + dj]);
    }
  }
  let longest = null;
  for (const [id, sx, sz, range] of isle.stops) {
    let best = null, far = range * .85;
    for (const [i, j] of queue) { const [x, z] = at(i, j), d = Math.hypot(x - sx, z - sz); if (d <= far) { far = d; best = key(i, j); } }
    assert(best, `${isle.id}: ${id} is reachable on foot`);
    const path = [];
    for (let k = best; k; k = seen.get(k)) path.push(at(...k.split(',').map(Number)));
    if (!longest || path.length > longest.path.length) longest = { id, range, sx, sz, path: path.reverse() };
  }
  // walk the longest of those paths
  walk.enter(berth.step);
  let pose = walk.enter(berth.step), time = 0, highest = 0, kinds = new Set();
  for (let n = 1; n < longest.path.length; n++) {
    const [tx, tz] = longest.path[Math.min(longest.path.length - 1, n + 1)];
    for (let i = 0; i < 90 && Math.hypot(tx - pose.x, tz - pose.z) > .2; i++) {
      pose = walk.step(DT, { forward: Math.min(1, Math.hypot(tx - pose.x, tz - pose.z) * 1.5), right: 0, yaw: heading(tx - pose.x, tz - pose.z) });
      time += DT; kinds.add(pose.ground); highest = Math.max(highest, pose.floor);
    }
  }
  assert(Math.hypot(pose.x - longest.sx, pose.z - longest.sz) <= longest.range, `${isle.id}: walked to ${longest.id}, ended ${Math.hypot(pose.x - longest.sx, pose.z - longest.sz)} away after ${time} s`);
  assert(kinds.has('plank') && kinds.size >= 2, `${isle.id}: footstep grounds ${[...kinds]}`);
  report[isle.id] = { cells: queue.length, walked: longest.id, seconds: +time.toFixed(0), grounds: [...kinds] };

  // wandering with a fixed sequence of turns, running into everything
  let seed = 7 + number, yaw = 0, worstDrop = 0;
  const random = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  pose = walk.enter(berth.step);
  let previous = pose.floor;
  for (let leg = 0; leg < 500; leg++) {
    yaw = random() * Math.PI * 2;
    const run = random() > .5, frames = 20 + Math.floor(random() * 100);
    for (let i = 0; i < frames; i++) {
      pose = walk.step(DT, { forward: 1, right: 0, run, yaw });
      assert(walk.canStand(pose.x, pose.z), `${isle.id}: only standable places (${pose.x}, ${pose.z})`);
      const u = (pose.x - jetty.x) * jetty.ox + (pose.z - jetty.z) * jetty.oz, v = -(pose.x - jetty.x) * jetty.oz + (pose.z - jetty.z) * jetty.ox;
      if (u > -.5 && u < jetty.length && Math.abs(v) < 1) assert(walk.surface(pose.x, pose.z) >= DECK_Y - 1e-9, 'never through the jetty');
      assert(walk.surface(pose.x, pose.z) >= -L.wade - 1e-9, `${isle.id}: not into deep water`);
      worstDrop = Math.max(worstDrop, Math.abs(pose.floor - previous)); previous = pose.floor;
    }
    if (leg % 10 === 0) {
      // never stuck: from here some direction leads a metre away within a second
      const from = { x: pose.x, z: pose.z };
      let free = false;
      for (let d = 0; d < 16 && !free; d++) {
        pose = walk.enter(from);
        for (let i = 0; i < 60; i++) pose = walk.step(DT, { forward: 1, right: 0, yaw: d / 16 * Math.PI * 2 });
        free = Math.hypot(pose.x - from.x, pose.z - from.z) > 1;
      }
      assert(free, `${isle.id}: stuck at ${from.x}, ${from.z}`);
      pose = walk.enter(from); previous = pose.floor;
    }
  }
  assert(worstDrop < .2, `${isle.id}: the eye never jumps (${worstDrop} m in a frame)`);
}
// pace: soft start and stop, walking and running speed, the bob
{
  const berth = BERTHS.find(b => b.id === 'light'), out = { x: -.0, z: 0 };
  let pose = walk.enter(berth.step);
  const toLand = berth.step.yaw;
  pose = walk.step(DT, { forward: 1, right: 0, yaw: toLand });
  assert(pose.speed > 0 && pose.speed < .6, `soft start ${pose.speed}`);
  let bob = 0;
  for (let i = 0; i < 60; i++) { pose = walk.step(DT, { forward: 1, right: 0, yaw: toLand }); bob = Math.max(bob, Math.abs(pose.bob)); }
  assert(Math.abs(pose.speed - L.walk) < .05, `walking ${pose.speed}`);
  assert(bob > .01 && bob <= L.bob + 1e-9, `bob ${bob}`);
  for (let i = 0; i < 40; i++) pose = walk.step(DT, { forward: 1, right: 0, run: true, yaw: toLand });
  assert(Math.abs(pose.speed - L.run) < .1, `running ${pose.speed}`);
  Object.assign(out, { x: pose.x, z: pose.z });
  for (let i = 0; i < 60; i++) pose = walk.step(DT, { forward: 0, right: 0, yaw: toLand });
  const rest = Math.hypot(pose.x - out.x, pose.z - out.z);
  assert(pose.speed === 0 && rest > .3 && rest < 1, `soft stop over ${rest} m`);
  // the temple's round steps
  walk.enter(BERTHS.find(b => b.id === 'ruin').step);
  const step = walk.enter({ x: -200.8, z: 92 });
  assert(step.ground === 'stone' && step.floor > 10.4, `on the temple steps ${step.floor} ${step.ground}`);
}
console.log('isle walk ok', JSON.stringify(report));
