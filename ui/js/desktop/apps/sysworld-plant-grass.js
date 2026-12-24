// Meadow grass and wildflowers around the camera: cells are generated once, kept in a fixed pool and copied into
// the instance buffers whenever the camera moves on. World space, metres.
import * as THREE from 'three';
import { grassMaterial } from './sysworld-plant-material.js';
import { seeded, readMask } from './sysworld-plant-scatter.js';

const CELL = 6;
const TIERS = {
  low: { radius: 24, density: 1.3, flowers: .05 },
  medium: { radius: 32, density: 2.4, flowers: .08 },
  high: { radius: 45, density: 3.0, flowers: .11 },
  ultra: { radius: 60, density: 4.0, flowers: .13 },
};

// A clump of curved, tapering blades; `segments` 1 gives single triangles for the far ring.
function clump(blades, segments, spread, seed, wide) {
  const rnd = seeded(seed), position = [], normal = [], blade = [], index = [];
  for (let b = 0; b < blades; b++) {
    const a = rnd() * Math.PI * 2, r = Math.sqrt(rnd()) * spread, lean = .25 + rnd() * .75, turn = a + (rnd() - .5) * 1.8;
    const height = .14 + rnd() * rnd() * .34, width = (.006 + rnd() * .006) * wide, shade = rnd();
    const dx = Math.sin(turn), dz = Math.cos(turn), sx = dz, sz = -dx;
    const first = position.length / 3;
    for (let s = 0; s <= segments; s++) {
      const t = s / segments, w = s === segments ? 0 : width * (1 - t * .55);
      const out = lean * height * t * t * .8, up = height * (t - lean * t * t * .3);
      const x = Math.sin(a) * r + dx * out, z = Math.cos(a) * r + dz * out;
      const slope = Math.atan2(lean * height * 1.6 * t, height * (1 - lean * t * .6));
      const nx = -dx * Math.cos(slope), ny = Math.sin(slope), nz = -dz * Math.cos(slope);
      for (const side of s === segments ? [0] : [-1, 1]) {
        position.push(x + sx * w * side, up, z + sz * w * side);
        normal.push(nx, ny, nz);
        blade.push(t, shade);
      }
    }
    for (let s = 0; s < segments; s++) {
      const i = first + s * 2;
      if (s === segments - 1) index.push(i, i + 1, i + 2);
      else index.push(i, i + 1, i + 3, i, i + 3, i + 2);
    }
  }
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  geometry.setAttribute('aBlade', new THREE.Float32BufferAttribute(blade, 2));
  geometry.setIndex(index);
  return geometry;
}

/** `flowers`: [{capacity => mesh bucket}] made by sysworld-plants.js from the flower species. */
export function createGrass({ shared, quality, field, flowers }) {
  const tier = TIERS[quality] || TIERS.high;
  const { heightAt, maskAt, normalAt, bounds, density = 1 } = field;
  const radius = tier.radius, reach = Math.ceil(radius / CELL) + 1;
  const perCell = Math.ceil(CELL * CELL * tier.density * Math.max(1, density));
  const scratch = new THREE.Vector3();
  const slots = (reach * 2 + 1) ** 2 + 2 * (reach * 2 + 1);
  const pool = new Float32Array(slots * perCell * 6), counts = new Int32Array(slots), keys = new Array(slots).fill(null), used = new Int32Array(slots);
  const lookup = new Map();
  let clock = 0, generated = 0;
  const ground = new THREE.Color().setRGB(.15, .22, .032);
  const uniforms = { ...shared, uGround: { value: ground } };
  const near = Math.min(13, radius * .4);

  const ringMesh = (geometry, ring, capacity) => {
    const data = new THREE.InstancedInterleavedBuffer(new Float32Array(capacity * 6), 6);
    data.setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('iPos', new THREE.InterleavedBufferAttribute(data, 4, 0));
    geometry.setAttribute('iRot', new THREE.InterleavedBufferAttribute(data, 2, 4));
    const material = grassMaterial(uniforms, ring);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'sysworld-grass';
    mesh.frustumCulled = false;
    mesh.receiveShadow = true;
    mesh.userData.world = true;
    geometry.instanceCount = 0;
    return { mesh, data, capacity, count: 0 };
  };
  const rings = [
    ringMesh(clump(20, 2, .24, 11, 1.3), new THREE.Vector4(-3, -2, near - 4, near + 2), Math.ceil(Math.PI * (near + 8) ** 2 * tier.density * Math.max(1, density))),
    ringMesh(clump(7, 1, .34, 23, 3.0), new THREE.Vector4(near - 4, near + 2, radius * .8, radius), Math.ceil(Math.PI * (radius + 6) ** 2 * tier.density * .55 * Math.max(1, density))),
  ];

  function generate(slot, i, j) {
    const rnd = seeded((Math.imul(i, 73856093) ^ Math.imul(j, 19349663)) >>> 0 || 1);
    const base = slot * perCell * 6, step = CELL / Math.ceil(Math.sqrt(perCell)), side = Math.ceil(Math.sqrt(perCell));
    let n = 0;
    for (let a = 0; a < side && n < perCell; a++) for (let b = 0; b < side && n < perCell; b++) {
      const x = i * CELL + (a + rnd()) * step, z = j * CELL + (b + rnd()) * step, keep = rnd(), size = rnd(), yaw = rnd() * 6.283, hue = rnd();
      if (bounds && (x < bounds[0] || z < bounds[1] || x > bounds[2] || z > bounds[3])) continue;
      const y = heightAt(x, z);
      if (y < 1.8) continue;
      const mask = readMask(maskAt(x, z, scratch));
      let cover = mask.lush * (1 - mask.rock) * (1 - mask.sand);
      if (cover < .06) continue;
      if (normalAt) { const n = normalAt(x, z, scratch); cover *= THREE.MathUtils.smoothstep(n.y ?? n[1], .72, .9); }
      // bare patches and thick tufts
      const patch = Math.sin(x * .31 + Math.sin(z * .23) * 2) * Math.sin(z * .27 + Math.sin(x * .19) * 2);
      if (keep > Math.min(1, cover * 1.9) * (.72 + .4 * patch) * density) continue;
      // no tuft on the very edge of a rock: half of it would stand in the air
      if (y - Math.min(heightAt(x + .45, z), heightAt(x - .45, z), heightAt(x, z + .45), heightAt(x, z - .45)) > .55) continue;
      const o = base + n * 6;
      pool[o] = x; pool[o + 1] = y - .02; pool[o + 2] = z;
      pool[o + 3] = .65 + size * .6 + cover * .25 + patch * .18;
      pool[o + 4] = yaw;
      // hue drifts over patches so the meadow has broad colour fields
      pool[o + 5] = (hue * .35 + .5 + .42 * Math.sin(x * .09 + z * .05) * Math.sin(z * .11 - x * .04)) % 1;
      n++;
    }
    counts[slot] = n;
    generated++;
  }

  function cell(i, j) {
    const key = (i + 4096) * 8192 + (j + 4096);
    let slot = lookup.get(key);
    if (slot === undefined) {
      let oldest = 0;
      for (let s = 0; s < slots; s++) {
        if (keys[s] === null) { oldest = s; break; }
        if (used[s] < used[oldest]) oldest = s;
      }
      if (keys[oldest] !== null) lookup.delete(keys[oldest]);
      slot = oldest;
      keys[slot] = key;
      lookup.set(key, slot);
      generate(slot, i, j);
    }
    used[slot] = clock;
    return slot;
  }

  const push = (ring, offset) => {
    if (ring.count >= ring.capacity) return;
    const to = ring.data.array, at = ring.count++ * 6;
    for (let k = 0; k < 6; k++) to[at + k] = pool[offset + k];
  };

  const eye = new THREE.Vector3(), look = new THREE.Vector3(), lastEye = new THREE.Vector3(1e9, 0, 0), lastLook = new THREE.Vector3();
  const frustum = new THREE.Frustum(), matrix = new THREE.Matrix4(), box = new THREE.Box3();

  function update(camera) {
    eye.setFromMatrixPosition(camera.matrixWorld);
    camera.getWorldDirection(look);
    if (eye.distanceToSquared(lastEye) < 1 && look.dot(lastLook) > .985) return;
    lastEye.copy(eye); lastLook.copy(look);
    clock++;
    matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    frustum.setFromProjectionMatrix(matrix);
    for (const ring of rings) ring.count = 0;
    for (const f of flowers) f.begin();
    // high above the ground the clumps are smaller than a pixel
    const visible = eye.y - Math.max(0, heightAt(eye.x, eye.z)) < radius * .75;
    const ci = Math.floor(eye.x / CELL), cj = Math.floor(eye.z / CELL);
    if (visible) for (let di = -reach; di <= reach; di++) for (let dj = -reach; dj <= reach; dj++) {
      const i = ci + di, j = cj + dj, cx = (i + .5) * CELL, cz = (j + .5) * CELL;
      const distance = Math.hypot(cx - eye.x, cz - eye.z);
      if (distance > radius + CELL) continue;
      const slot = cell(i, j), n = counts[slot];
      if (!n) continue;
      const y = pool[slot * perCell * 6 + 1];
      // generous box: the camera may still turn by a few degrees before the next rebuild
      box.min.set(cx - CELL * 1.6, y - 5, cz - CELL * 1.6); box.max.set(cx + CELL * 1.6, y + 6, cz + CELL * 1.6);
      if (!frustum.intersectsBox(box)) continue;
      const base = slot * perCell * 6;
      for (let k = 0; k < n; k++) {
        const o = base + k * 6;
        if (distance < near + 2 + CELL * .8) push(rings[0], o);
        if (distance > near - 4 - CELL * .8 && !(k & 1)) push(rings[1], o);
      }
      const bloom = Math.round(n * tier.flowers);
      // wildflowers come in drifts of one kind
      const drift = Math.sin(cx * .13 + Math.sin(cz * .07) * 3) + Math.sin(cz * .11 - cx * .05);
      for (let k = 0; k < bloom; k++) {
        const o = base + ((k * 37 + 11) % n) * 6;
        const kind = flowers[((drift > .5 ? 0 : drift < -.5 ? 1 : 2) + (k % 5 === 0 ? 1 : 0)) % flowers.length];
        kind.push(pool[o] + .2, pool[o + 1], pool[o + 2] + .15, pool[o + 3] * .72, pool[o + 4] * 2.3, pool[o + 5], Math.hypot(pool[o] - eye.x, pool[o + 2] - eye.z), radius * .9);
      }
    }
    for (const ring of rings) {
      ring.mesh.geometry.instanceCount = ring.count;
      ring.mesh.visible = ring.count > 0;
      ring.data.clearUpdateRanges();
      ring.data.addUpdateRange(0, ring.count * 6);
      ring.data.needsUpdate = true;
    }
    for (const f of flowers) f.end();
  }

  return {
    meshes: rings.map(r => r.mesh), update, ground,
    invalidate() { lastEye.set(1e9, 0, 0); },
    stats: () => ({
      clumps: rings[0].count + rings[1].count,
      triangles: rings.reduce((s, r) => s + r.count * r.mesh.geometry.index.count / 3, 0),
      cellsGenerated: generated,
    }),
    dispose() {
      for (const r of rings) { r.mesh.removeFromParent(); r.mesh.geometry.dispose(); r.mesh.material.dispose(); }
      lookup.clear();
    },
  };
}
