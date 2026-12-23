// What the pointer means: one block of columns per landmark, each column with the lowest and the highest point of
// the building above it. Open domes and arches count as the building they belong to, and asking costs microseconds
// where testing the triangles of a landmark along the bent ray took tens of milliseconds.
import * as THREE from 'three';
import { mapSphere } from './sysworld-land-view.js';
import { unmapPoint } from './sysworld-land.js';

const CELL = 1.5, STEP = 1, SLACK = .4;

// positions, index: triangles in the local plan space of the building that stands at (x, z)
export function createColumns({ positions, index, x, z }) {
  const box = new THREE.Box3().setFromArray(positions), nx = Math.ceil((box.max.x - box.min.x) / CELL) + 1, nz = Math.ceil((box.max.z - box.min.z) / CELL) + 1;
  const low = new Float32Array(nx * nz).fill(Infinity), high = new Float32Array(nx * nz).fill(-Infinity);
  const put = (px, py, pz) => {
    const k = Math.round((pz - box.min.z) / CELL) * nx + Math.round((px - box.min.x) / CELL);
    if (py < low[k]) low[k] = py;
    if (py > high[k]) high[k] = py;
  };
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i] * 3, b = index[i + 1] * 3, c = index[i + 2] * 3;
    const span = Math.max(Math.hypot(positions[b] - positions[a], positions[b + 2] - positions[a + 2]), Math.hypot(positions[c] - positions[a], positions[c + 2] - positions[a + 2]),
      Math.hypot(positions[c] - positions[b], positions[c + 2] - positions[b + 2]));
    const n = Math.max(1, Math.ceil(span / CELL));
    for (let u = 0; u <= n; u++) for (let v = 0; u + v <= n; v++) {
      const p = u / n, q = v / n, r = 1 - p - q;
      put(positions[a] * r + positions[b] * p + positions[c] * q, positions[a + 1] * r + positions[b + 1] * p + positions[c + 1] * q,
        positions[a + 2] * r + positions[b + 2] * p + positions[c + 2] * q);
    }
  }
  box.translate(new THREE.Vector3(x, 0, z));
  const bounds = mapSphere(box.getBoundingSphere(new THREE.Sphere()));
  return {
    bounds,
    has(p) {
      const i = Math.round((p.x - box.min.x) / CELL), j = Math.round((p.z - box.min.z) / CELL);
      if (i < 0 || j < 0 || i >= nx || j >= nz) return false;
      return p.y > low[j * nx + i] - SLACK && p.y < high[j * nx + i] + SLACK;
    },
  };
}

const at = new THREE.Vector3(), plan = new THREE.Vector3();
// The first of `targets` ({columns, ...}) that the world-space ray meets: {target, distance} or null.
export function pickColumns(ray, targets) {
  let best = null;
  for (const target of targets) {
    const { bounds, has } = target.columns, along = at.subVectors(bounds.center, ray.origin).dot(ray.direction);
    const off = at.lengthSq() - along * along, r2 = bounds.radius * bounds.radius;
    if (off > r2) continue;
    const half = Math.sqrt(r2 - off), end = Math.min(along + half, best ? best.distance : Infinity);
    for (let t = Math.max(0, along - half); t < end; t += STEP) {
      if (has(unmapPoint(ray.at(t, at), plan))) { best = { target, distance: t }; break; }
    }
  }
  return best;
}
