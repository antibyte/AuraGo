// The island table of the app against the one that shaped the ground (assets/system-world/island/isles_land.py),
// the depth at every berth, and open water from the harbour to each island.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ISLES, BERTHS, JETTIES, BEAM_GAP, clearOfPaths } from '../ui/js/desktop/apps/sysworld-isles.js';
import { heightGrid } from '../ui/js/desktop/apps/sysworld-terrain-cliffs.js';

const root = new URL('../', import.meta.url), island = new URL('ui/3d/system-world/island/', root);
const meta = JSON.parse(readFileSync(new URL('terrain.json', island))), bin = readFileSync(new URL('height.bin', island));
const field = heightGrid(meta, new Uint16Array(bin.buffer, bin.byteOffset, bin.length / 2));
const ground = (x, z) => field.sample(field.data, x, z);

// --- the Python table ------------------------------------------------------------------------------------------------
const python = readFileSync(new URL('assets/system-world/island/isles_land.py', root), 'utf8');
const table = python.slice(python.indexOf('ISLES = {'), python.indexOf('\ndef trail_at'));
// The value of `key=` inside one entry: a balanced tuple, list or a number, read as JSON.
function value(entry, key) {
  const from = entry.indexOf(key + '=');
  assert(from >= 0, `isles_land.py: ${key}`);
  let i = from + key.length + 1, depth = 0, text = '';
  for (; i < entry.length; i++) {
    const c = entry[i];
    if (c === '(' || c === '[') depth++;
    if (c === ')' || c === ']') depth--;
    if (depth < 0 || (depth === 0 && c === ',')) break;
    text += c;
    if (depth === 0 && (c === ')' || c === ']')) break;
  }
  return JSON.parse(text.replace(/\(/g, '[').replace(/\)/g, ']').replace(/(^|[^\d])\.(\d)/g, '$10.$2').replace(/,\s*\]/g, ']'));
}
const names = [...table.matchAll(/^ {4}'(\w+)': dict\(/gm)];
assert.deepEqual(names.map(m => m[1]), ISLES.map(i => i.id), 'the same islands in the same order');
names.forEach((match, n) => {
  const entry = table.slice(match.index, n + 1 < names.length ? names[n + 1].index : table.length), isle = ISLES[n], id = isle.id;
  assert.deepEqual(value(entry, 'centre'), [...isle.centre], `${id}: centre`);
  assert.equal(value(entry, 'reach'), isle.reach, `${id}: reach`);
  const [x, z, [ox, oz], segments] = value(entry, 'jetty');
  assert.deepEqual([x, z, ox, oz, segments], [...isle.jetty], `${id}: jetty`);
  assert.deepEqual(value(entry, 'trails').map(t => t.map(p => [p[0], p[1]])), isle.trails.map(t => t.map(p => [...p])), `${id}: trails`);
  assert.deepEqual(value(entry, 'pads').map(p => [p[0], p[1], p[2]]), isle.pads.map(p => [...p]), `${id}: pads`);
});

// --- berths ----------------------------------------------------------------------------------------------------------
const depths = {};
for (const b of BERTHS) {
  const fx = Math.cos(b.heading), fz = -Math.sin(b.heading);
  let least = Infinity;
  // under the hull at the fenders and where the boat swings round
  for (let along = -4.4; along <= 4.7; along += .5) for (const side of [-1.1, 0, 1.1])
    least = Math.min(least, -ground(b.x + fx * along - fz * side, b.z + fz * along + fx * side));
  for (let a = 0; a < 32; a++) for (const r of [0, 2.5, 4.8]) least = Math.min(least, -ground(b.turn.x + Math.cos(a / 32 * Math.PI * 2) * r, b.turn.z + Math.sin(a / 32 * Math.PI * 2) * r));
  assert(least > (b.id === 'harbour' ? .9 : 1.4), `${b.id}: water at the berth ${least} m`);
  depths[b.id] = +least.toFixed(2);
}
for (const [i, j] of JETTIES.entries()) {
  const b = BERTHS.find(q => q.id === j.id), [x, z] = j.at(j.length - 3.6, -BEAM_GAP);
  assert(Math.hypot(b.x - x, b.z - z) < 1e-9, `${j.id}: the berth lies beside its jetty`);
  assert(!clearOfPaths(...j.at(j.length / 2, 0)) && !clearOfPaths(...ISLES[i].trails[0][1]), `${j.id}: no wild plants on jetty and trail`);
}

// --- open water ------------------------------------------------------------------------------------------------------
const CELL = 2, SPAN = 300, N = SPAN * 2 / CELL + 1;
const wet = (i, j) => ground(i * CELL - SPAN, j * CELL - SPAN) <= -1;
const cell = p => [Math.round((p.x + SPAN) / CELL), Math.round((p.z + SPAN) / CELL)];
const seen = new Int32Array(N * N).fill(-1), [si, sj] = cell(BERTHS[0]);
assert(wet(si, sj), 'the harbour berth is in the water');
seen[sj * N + si] = 0;
const queue = [[si, sj]];
for (let head = 0; head < queue.length; head++) {
  const [i, j] = queue[head];
  for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const a = i + di, b = j + dj;
    if (a < 0 || b < 0 || a >= N || b >= N || seen[b * N + a] >= 0 || !wet(a, b)) continue;
    seen[b * N + a] = seen[j * N + i] + 1; queue.push([a, b]);
  }
}
const metres = {};
for (const b of BERTHS.slice(1)) {
  const [i, j] = cell(b), far = seen[j * N + i];
  assert(far >= 0, `${b.id}: reachable by water from the harbour`);
  metres[b.id] = far * CELL;
}
console.log('isles ok', JSON.stringify({ depths, metres }));
