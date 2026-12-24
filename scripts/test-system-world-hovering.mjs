// Nothing hovers: wild plants, fallen blocks and the props of the small islands against the triangles that are drawn (the
// cliffs are moved away from the height field), and the open gondolas against the sea. node scripts/test-system-world-hovering.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { prepareIsland, scatterFromFields } from '../ui/js/desktop/apps/sysworld-nature-build.js';
import { heightGrid } from '../ui/js/desktop/apps/sysworld-terrain-cliffs.js';
import { createBoulders } from '../ui/js/desktop/apps/sysworld-terrain-boulders.js';
import { ISLES } from '../ui/js/desktop/apps/sysworld-isles.js';
import { boats } from '../ui/js/desktop/apps/sysworld-island-city-layout.js';
import { HULL_CUT_GLSL } from '../ui/js/desktop/apps/sysworld-sea-shaders.js';

const island = new URL('../ui/3d/system-world/island/', import.meta.url), meta = JSON.parse(readFileSync(new URL('terrain.json', island)));
const buffer = name => { const b = readFileSync(new URL(name, island)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const heights = new Uint16Array(buffer('height.bin')), field = heightGrid(meta, heights), HANGS = new Set(['bougainhang', 'vine']);

// The highest triangle over a point, found through buckets of four metres.
function surface(pieces) {
  const B = 4, buckets = new Map();
  pieces.forEach(({ position: p, index }, k) => {
    for (let t = 0; t < index.length; t += 3) {
      const v = [index[t] * 3, index[t + 1] * 3, index[t + 2] * 3], xs = v.map(i => p[i]), zs = v.map(i => p[i + 2]);
      for (let i = Math.floor(Math.min(...xs) / B); i <= Math.floor(Math.max(...xs) / B); i++)
        for (let j = Math.floor(Math.min(...zs) / B); j <= Math.floor(Math.max(...zs) / B); j++) {
          const key = i * 1e4 + j;
          if (!buckets.has(key)) buckets.set(key, []);
          buckets.get(key).push(k, t);
        }
    }
  });
  return (x, z) => {
    const list = buckets.get(Math.floor(x / B) * 1e4 + Math.floor(z / B)) || [];
    let top = -Infinity;
    for (let q = 0; q < list.length; q += 2) {
      const { position: p, index } = pieces[list[q]], t = list[q + 1], a = index[t] * 3, b = index[t + 1] * 3, c = index[t + 2] * 3;
      const d = (p[b + 2] - p[c + 2]) * (p[a] - p[c]) + (p[c] - p[b]) * (p[a + 2] - p[c + 2]);
      if (Math.abs(d) < 1e-9) continue;
      const u = ((p[b + 2] - p[c + 2]) * (x - p[c]) + (p[c] - p[b]) * (z - p[c + 2])) / d, v = ((p[c + 2] - p[a + 2]) * (x - p[c]) + (p[a] - p[c]) * (z - p[c + 2])) / d;
      if (u > -1e-6 && v > -1e-6 && u + v < 1 + 1e-6) top = Math.max(top, u * p[a + 1] + v * p[b + 1] + (1 - u - v) * p[c + 1]);
    }
    return top;
  };
}

const report = {};
for (const quality of ['low', 'high']) {
  const built = prepareIsland({ meta, bin: buffer('terrain.bin'), heights: heights.slice(), quality }), drawn = surface(built.pieces);
  // --- trails, levelled places and props of the islands stand on the height field: the drawn ground has to be there ---
  let points = 0;
  for (const isle of ISLES) {
    const test = (x, z, what) => {
      const h = field.sample(field.data, x, z);
      if (h < .3) return;
      points++;
      assert(Math.abs(h - drawn(x, z)) < .15, `${quality} ${isle.id}: ${what} at ${x.toFixed(1)}, ${z.toFixed(1)} is ${(h - drawn(x, z)).toFixed(2)} m off the drawn ground`);
    };
    for (const [what, list] of [['levelled place', isle.pads], ['prop', isle.blocks]]) for (const [x, z, r] of list)
      for (let k = 0; k < 12; k++) for (const f of [0, .5, 1]) test(x + Math.sin(k * Math.PI / 6) * r * f, z + Math.cos(k * Math.PI / 6) * r * f, what);
    for (const line of isle.trails) for (let k = 1; k < line.length; k++) {
      const [a, b] = [line[k - 1], line[k]], length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      for (let u = 0; u < length; u += .5) test(a[0] + (b[0] - a[0]) * u / length, a[1] + (b[1] - a[1]) * u / length, 'trail');
    }
  }
  // --- wild plants, on lush ground everywhere (the painted masks only thin them out) ---
  const masks = new Uint8ClampedArray(64 * 64 * 4).map((_, i) => i % 4 === 1 ? 210 : i % 4 === 0 ? 30 : 0);
  const plant = ground => scatterFromFields({ meta, heights: heights.slice(), drawn: ground, masks, maskSize: 64, quality });
  const planned = plant(field.data), plants = plant(built.drawn);
  assert(plants.length > planned.length * .9, `${quality}: ${plants.length} of ${planned.length} plants keep a place`);
  const loose = plants.filter(e => e.y - drawn(e.x, e.z) > (HANGS.has(e.kind) ? .5 : .1));
  assert.deepEqual(loose.slice(0, 5), [], `${quality}: ${loose.length} plants hover`);
  // --- fallen blocks ---
  const surfaceAt = (x, z) => field.sample(built.drawn, x, z), at = new THREE.Vector3(), turn = new THREE.Quaternion(), size = new THREE.Vector3(), m = new THREE.Matrix4();
  const stones = createBoulders({ field, ground: surfaceAt, meta, maskAt: (x, z, out) => out.set(.5, .2, 0), material: new THREE.MeshBasicMaterial(), quality });
  let blocks = 0;
  for (const mesh of stones.group.children) for (let i = 0; i < mesh.count; i++) {
    mesh.getMatrixAt(i, m); m.decompose(at, turn, size); blocks++;
    const ground = drawn(at.x, at.z);
    if (ground > -Infinity) assert(at.y - size.y * .55 < ground + .4, `${quality}: a block hovers at ${at.x.toFixed(1)}, ${at.z.toFixed(1)}`);
  }
  stones.dispose();
  report[quality] = { points, plants: plants.length, dropped: planned.length - plants.length, blocks };
}

// --- the gondolas: each one has its place in the sea's cut, bow and stern the right way round ---------------------------
const cuts = [...HULL_CUT_GLSL.match(/swGondola\[\d\]=[^;]*;/)[0].matchAll(/vec4\((-?[\d.]+),(-?[\d.]+),(-?[\d.]+),(-?[\d.]+)\)/g)].map(c => c.slice(1).map(Number));
const open = boats().filter(b => b.asset === 'gondola');
assert.equal(cuts.length, open.length, 'every gondola keeps the sea out');
open.forEach((b, i) => {
  const bow = new THREE.Vector3(1, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), b.yaw);
  for (const [k, v] of [b.x, b.z, bow.x, bow.z].entries()) assert(Math.abs(cuts[i][k] - v) < 1e-4, `gondola ${i}: the cut lies where the boat does`);
});
console.log('hovering ok', JSON.stringify(report));
