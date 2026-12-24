import * as THREE from 'three';
import { cityDistance } from './sysworld-terrain-cliffs.js';
import { falls, HEAD_FALL, alongFall } from './sysworld-waterways.js';
// Fallen limestone blocks along the foot of the cliffs and in the shallows, instanced and seeded.

const COUNT = { low: 500, medium: 1100, high: 1900, ultra: 2800 };

function random(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

// An angular block: a subdivided icosahedron cut by random planes.
function block(rand, detail) {
  const geometry = new THREE.IcosahedronGeometry(1, detail);
  const planes = Array.from({ length: 11 }, () => {
    const n = new THREE.Vector3(rand() * 2 - 1, rand() * 2 - 1, rand() * 2 - 1).normalize();
    return [n, .55 + rand() * .32];
  });
  const p = geometry.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    for (const [n, d] of planes) { const over = v.dot(n) - d; if (over > 0) v.addScaledVector(n, -over); }
    const rough = 1 + .09 * Math.sin(v.x * 9.1 + v.y * 4.3) * Math.sin(v.z * 8.3 - v.y * 6.7);
    v.multiplyScalar(rough);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  // Flat facets: broken stone has edges.
  geometry.computeVertexNormals();
  geometry.setAttribute('swShade', new THREE.BufferAttribute(new Int8Array(p.count * 4), 4, true));
  return geometry;
}

// Points along the falling water; no block may stand in front of a curtain or in its plunge pool.
function fallPath() {
  const points = [[HEAD_FALL.x, HEAD_FALL.lipZ], [HEAD_FALL.x, HEAD_FALL.footZ]];
  for (const fall of falls()) {
    const end = fall.lengths[fall.lengths.length - 1];
    for (let u = 0; u <= end; u += 1.5) { const at = alongFall(fall, u); points.push([at.x, at.z]); }
  }
  return points;
}

// The height field decides where blocks lie; `ground` is the drawn surface they rest on.
export function createBoulders({ field, ground, meta, maskAt, material, depthMaterial, quality = 'high' }) {
  const rand = random(0xB01D), count = COUNT[quality] || COUNT.high;
  const group = new THREE.Group();
  group.name = 'sysworld-boulders';
  const shapes = [0, 1, 2, 3].map(() => block(rand, quality === 'low' || quality === 'medium' ? 1 : 2));
  const places = shapes.map(() => []);
  const h = (x, z) => field.sample(field.data, x, z);
  const mask = new THREE.Vector3(), m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), at = new THREE.Vector3(), e = new THREE.Euler();
  const water = fallPath(), dry = (x, z, size) => water.every(([a, b]) => Math.hypot(x - a, z - b) > 4.2 + size);
  let placed = 0, cluster = null;
  for (let tries = 0; tries < count * 160 && placed < count; tries++) {
    let x, z, size;
    if (cluster && cluster.left > 0) {
      cluster.left--;
      x = cluster.x + (rand() - .5) * cluster.size * 4.5; z = cluster.z + (rand() - .5) * cluster.size * 4.5;
      size = cluster.size * (.18 + rand() * rand() * .6);
    } else {
      x = meta.centre[0] + (rand() - .5) * meta.size * .9; z = meta.centre[1] + (rand() - .5) * meta.size * .9;
      size = .5 + rand() ** 3 * 3.1;
      const y = h(x, z);
      // At the waterline below steep ground.
      // Every other draw looks for the foot of an inland face instead.
      const inland = tries & 1;
      if (inland ? y < 1.4 || y > 60 : y > 1.4 || y < -2.6) continue;
      const rise = Math.max(h(x + 5, z), h(x - 5, z), h(x, z + 5), h(x, z - 5)) - y;
      if (inland) {
        const own = Math.abs(h(x + 1.2, z) - h(x - 1.2, z)) + Math.abs(h(x, z + 1.2) - h(x, z - 1.2));
        if (rise < 5.5 || own > 2.6 || rand() > .3) continue;
        size = .4 + rand() ** 3 * 2.2;
      } else if (rise < 3.2 && rand() > .025) continue;
      if (maskAt(x, z, mask).z > .2) continue;
      cluster = { x, z, size, left: 3 + (rand() * 9 | 0), high: !!inland };
    }
    const y = h(x, z);
    if (y > (cluster && cluster.high ? 62 : 3.5) || y < -4 || cityDistance(x, z) < 5 || maskAt(x, z, mask).z > .35) continue;
    // Blocks rest on ledges and beaches; none sticks to a wall.
    if (y > 1.5 && Math.abs(h(x + 1.2, z) - h(x - 1.2, z)) + Math.abs(h(x, z + 1.2) - h(x, z - 1.2)) > 2.4) continue;
    if (z < -90 && Math.abs(x) < 50 && !dry(x, z, size)) continue;
    // The harbour basin stays clear.
    if (Math.abs(x) < 110 && z > 55 && z < 190) continue;
    const lowest = d => Math.min(ground(x, z), ground(x + d, z), ground(x - d, z), ground(x, z + d), ground(x, z - d));
    // On the brink of a face the drawn rock may lie well below its grid: the block slides down to the next point of it.
    const brink = lowest(.65), rest = brink < ground(x, z) - .4 - size * .5 ? brink : lowest(size * .45);
    at.set(x, rest + size * (rand() * .3 - .05), z);
    q.setFromEuler(e.set((rand() - .5) * .8, rand() * 6.283, (rand() - .5) * .8));
    s.set(size * (.8 + rand() * .6), size * (.55 + rand() * .55), size * (.8 + rand() * .6));
    places[placed % shapes.length].push(m.compose(at, q, s).clone());
    placed++;
  }
  const meshes = shapes.map((geometry, i) => {
    const mesh = new THREE.InstancedMesh(geometry, material, Math.max(1, places[i].length));
    places[i].forEach((matrix, k) => mesh.setMatrixAt(k, matrix));
    mesh.count = places[i].length;
    mesh.computeBoundingSphere();
    mesh.name = 'sysworld-boulder';
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.customDepthMaterial = depthMaterial;
    mesh.userData.world = true;
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
    return mesh;
  });
  const faces = shapes.reduce((sum, g, i) => sum + g.attributes.position.count / 3 * places[i].length, 0);
  return {
    group,
    setMaterial(next) { meshes.forEach(mesh => { mesh.material = next; }); },
    stats: () => ({ count: placed, triangles: faces, bufferBytes: placed * 64 + shapes.reduce((sum, g) => sum + g.attributes.position.count * 36, 0) }),
    dispose() { shapes.forEach(g => g.dispose()); meshes.forEach(mesh => mesh.dispose()); },
  };
}
