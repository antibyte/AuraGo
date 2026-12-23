// Soft contact shadows under props and residents: a picture of each design's footprint, taken from its own mesh,
// darkens the ground where feet, legs and plinths meet it. Metres. Costs one draw per design.
import * as THREE from 'three';
import { landActive, tessellate } from './sysworld-land-view.js';

const CELL = .05, MARGIN = .4, HIGH = .55, LIMIT = 128;
// afloat or larger than a shadow of this kind can stand for
const NONE = new Set(['sail-skiff', 'harbour-launch', 'harbour-barge', 'gondola', 'harbour-buoy', 'jetty', 'canal-arch', 'lighthouse']);

function blur(grid, w, h, radius) {
  const out = new Float32Array(grid.length);
  for (const [step, along, across, stride] of [[1, w, h, w], [w, h, w, 1]]) {
    for (let j = 0; j < across; j++) for (let i = 0; i < along; i++) {
      let sum = 0;
      for (let k = -radius; k <= radius; k++) sum += grid[j * stride + Math.min(along - 1, Math.max(0, i + k)) * step];
      out[j * stride + i * step] = sum / (2 * radius + 1);
    }
    grid.set(out);
  }
}

// Coverage of everything near the ground, seen from above; null for designs that do not stand on it.
function footprint(root) {
  root.updateMatrixWorld(true);
  const inverse = root.matrixWorld.clone().invert(), box = new THREE.Box3(), triangles = [], v = new THREE.Vector3(), m = new THREE.Matrix4();
  root.traverse(node => {
    if (!node.isMesh) return;
    const position = node.geometry.attributes.position, index = node.geometry.index;
    m.multiplyMatrices(inverse, node.matrixWorld);
    const points = [];
    for (let i = 0; i < position.count; i++) points.push(v.fromBufferAttribute(position, i).applyMatrix4(m).clone());
    for (let i = 0; i < (index ? index.count : position.count); i += 3) {
      const t = [0, 1, 2].map(k => points[index ? index.getX(i + k) : i + k]);
      if (Math.min(t[0].y, t[1].y, t[2].y) >= HIGH) continue;
      triangles.push(t);
      for (const p of t) if (p.y < HIGH) box.expandByPoint(p);
    }
  });
  if (!triangles.length || box.min.y > .25 || box.min.y < -.3) return null;
  box.min.x -= MARGIN; box.min.z -= MARGIN; box.max.x += MARGIN; box.max.z += MARGIN;
  const sx = box.max.x - box.min.x, sz = box.max.z - box.min.z;
  if (Math.max(sx, sz) > 16) return null;
  const cell = Math.max(CELL, Math.max(sx, sz) / LIMIT), w = Math.ceil(sx / cell), h = Math.ceil(sz / cell), grid = new Float32Array(w * h);
  for (const [a, b, c] of triangles) {
    const n = Math.min(64, Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) / cell * 1.6) || 1);
    for (let i = 0; i <= n; i++) for (let j = 0; j <= n - i; j++) {
      const u = i / n, s = j / n, r = 1 - u - s;
      const y = a.y * r + b.y * u + c.y * s;
      if (y >= HIGH) continue;
      const x = Math.floor((a.x * r + b.x * u + c.x * s - box.min.x) / cell), z = Math.floor((a.z * r + b.z * u + c.z * s - box.min.z) / cell);
      if (x < 0 || z < 0 || x >= w || z >= h) continue;
      grid[z * w + x] = Math.max(grid[z * w + x], 1 - .7 * Math.max(0, y) / HIGH);
    }
  }
  // a tight core where things touch, a wide faint halo around it
  const tight = grid.slice(), wide = grid.slice();
  for (let k = 0; k < 2; k++) { blur(tight, w, h, Math.max(1, Math.round(.05 / cell))); blur(wide, w, h, Math.max(2, Math.round(.16 / cell))); }
  const data = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) data[i * 4 + 1] = Math.round(255 * Math.min(1, tight[i] * .75 + wide[i] * .65));
  const texture = new THREE.DataTexture(data, w, h);
  texture.magFilter = texture.minFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return { texture, box, w: w * cell, h: h * cell };
}

export function createContactShadows() {
  const cache = new Map(), owned = [];

  // The decal of one design: geometry in the design's own axes, built once from a loaded level.
  function decal(id, root, world) {
    if (NONE.has(id)) return null;
    const key = id + '|' + (world ? 1 : 0);
    if (cache.has(key)) return cache.get(key);
    const found = footprint(root);
    let made = null;
    if (found) {
      let geometry = new THREE.PlaneGeometry(found.w, found.h).rotateX(-Math.PI / 2)
        .translate(found.box.min.x + found.w / 2, .012, found.box.min.z + found.h / 2);
      // rows of the picture run towards +z
      const uv = geometry.attributes.uv;
      for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
      if (!world && landActive()) geometry = tessellate(geometry, 2.5);
      const material = new THREE.MeshBasicMaterial({
        color: 0x000000, alphaMap: found.texture, transparent: true, opacity: .82, depthWrite: false,
        polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
      });
      if (world) material.defines = { SW_WORLD: '' };
      owned.push(geometry, material, found.texture);
      made = { geometry, material };
    }
    cache.set(key, made);
    return made;
  }

  return {
    decal,
    dispose() {
      for (const item of owned) item.dispose();
      owned.length = 0;
      cache.clear();
    },
  };
}
