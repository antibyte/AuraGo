// What the model materials need to know about a mesh, worked out once per geometry: the metric size of every
// connected piece (stone joints skip narrow ribs, wood grain runs along the long side), how freely cloth moves,
// and which "glass" is really a pane to look through.
import * as THREE from 'three';

const GUARD_HEIGHT = 1.35;       // glass pieces lower than this are balustrades and clerestory bands

// Connected pieces by shared vertex index. Returns the piece of every vertex and the number of pieces.
function pieces(geometry) {
  const count = geometry.attributes.position.count, index = geometry.index;
  const parent = new Int32Array(count);
  for (let i = 0; i < count; i++) parent[i] = i;
  const find = i => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  const length = index ? index.count : count;
  for (let t = 0; t < length; t += 3) {
    const a = find(index ? index.getX(t) : t), b = find(index ? index.getX(t + 1) : t + 1), c = find(index ? index.getX(t + 2) : t + 2);
    parent[b] = a; parent[find(c)] = a;
  }
  const of = new Int32Array(count), seen = new Map();
  for (let i = 0; i < count; i++) {
    const root = find(i);
    if (!seen.has(root)) seen.set(root, seen.size);
    of[i] = seen.get(root);
  }
  return { of, count: seen.size };
}

// `matrix` brings the positions into metres, for meshes whose node carries a scale.
function measure(geometry, matrix = null) {
  const { of, count } = pieces(geometry);
  const p = geometry.attributes.position, uv = geometry.attributes.uv;
  const list = Array.from({ length: count }, () => ({ box: new THREE.Box3(), u0: Infinity, u1: -Infinity, v0: Infinity, v1: -Infinity }));
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    const piece = list[of[i]];
    v.fromBufferAttribute(p, i);
    if (matrix) v.applyMatrix4(matrix);
    piece.box.expandByPoint(v);
    if (!uv) continue;
    piece.u0 = Math.min(piece.u0, uv.getX(i)); piece.u1 = Math.max(piece.u1, uv.getX(i));
    piece.v0 = Math.min(piece.v0, uv.getY(i)); piece.v1 = Math.max(piece.v1, uv.getY(i));
  }
  return { of, list };
}

// Slabs lie on a level floor the way a mason lays them, straight from above: round floors come as rings, whose own
// coordinates squeeze the slabs towards the middle and leave a seam where the ring closes.
function layFlat(geometry, of, list) {
  const p = geometry.attributes.position, uv = geometry.attributes.uv, out = new Float32Array(p.count * 2);
  const level = list.map(({ box }) => box.max.y - box.min.y < .1 * Math.max(box.max.x - box.min.x, box.max.z - box.min.z));
  for (const piece of list) piece.u0 = piece.v0 = Infinity, piece.u1 = piece.v1 = -Infinity;
  for (let i = 0; i < p.count; i++) {
    const piece = list[of[i]], u = level[of[i]] ? p.getX(i) : uv.getX(i), v = level[of[i]] ? p.getZ(i) : uv.getY(i);
    out[i * 2] = u; out[i * 2 + 1] = v;
    piece.u0 = Math.min(piece.u0, u); piece.u1 = Math.max(piece.u1, u);
    piece.v0 = Math.min(piece.v0, v); piece.v1 = Math.max(piece.v1, v);
  }
  geometry.setAttribute('uv', new THREE.BufferAttribute(out, 2));
}

// Adds swInfo (and a white COLOR_0 where a mesh has none, or the baked occlusion would read as black).
export function prepare(geometry, name) {
  if (geometry.userData.swReady) return geometry;
  geometry.userData.swReady = true;
  const p = geometry.attributes.position, uv = geometry.attributes.uv;
  if (!geometry.attributes.color) {
    geometry.setAttribute('color', new THREE.BufferAttribute(new Uint8Array(p.count * 3).fill(255), 3, true));
  }
  if (!geometry.attributes.normal) geometry.computeVertexNormals();
  const { of, list } = measure(geometry);
  if (name === 'paving' && uv) layFlat(geometry, of, list);
  const info = new Float32Array(p.count * 4);
  const cloth = name === 'fabric' || name === 'red';
  for (let i = 0; i < p.count; i++) {
    const piece = list[of[i]], wide = piece.u1 - piece.u0, long = piece.v1 - piece.v0;
    info[i * 4] = Math.max(0, wide);
    info[i * 4 + 1] = Math.max(0, long);
    // a tall aqua piece is a vessel of liquid: z = height inside it, w marks it
    const tall = piece.box.max.y - piece.box.min.y;
    if (name === 'aqua' && tall > 1) {
      info[i * 4 + 2] = (p.getY(i) - piece.box.min.y) / tall;
      info[i * 4 + 3] = 1;
    }
    if (!cloth || !uv) continue;
    const h = piece.box.max.y - piece.box.min.y, span = Math.max(piece.box.max.x - piece.box.min.x, piece.box.max.z - piece.box.min.z);
    const nu = (uv.getX(i) - piece.u0) / (wide || 1), nv = (uv.getY(i) - piece.v0) / (long || 1);
    // a tall narrow cloth hangs from its top; everything else is held at its edges and billows in the middle
    info[i * 4 + 2] = h > span * 1.6 ? Math.min(1, (piece.box.max.y - p.getY(i)) / (h || 1))
      : Math.max(0, Math.sin(Math.PI * nu) * Math.sin(Math.PI * nv));
  }
  geometry.setAttribute('swInfo', new THREE.BufferAttribute(info, 4));
  return geometry;
}

/* Splits a "glass" mesh into rooms behind glass and panes to look through: low guards, and vessels that enclose a
   light core (tanks, the beacon shaft). `cores` are the boxes of the model's aqua pieces in the mesh's space.
   Returns { inside, clear }; either may be null. */
export function splitGlass(geometry, cores, allClear, matrix = null) {
  if (allClear) return { inside: null, clear: geometry };
  const { of, list } = measure(geometry, matrix);
  const centre = new THREE.Vector3(), size = new THREE.Vector3(), other = new THREE.Vector3();
  const see = list.map(piece => {
    piece.box.getSize(size);
    if (size.y < GUARD_HEIGHT) return true;
    const round = Math.min(size.x, size.z) > .4 * Math.max(size.x, size.z);
    return round && cores.some(core => piece.box.containsPoint(core.getCenter(centre)) && core.getSize(other).y > .45 * size.y);
  });
  if (!see.includes(true)) return { inside: geometry, clear: null };
  if (!see.includes(false)) return { inside: null, clear: geometry };
  const index = geometry.index, total = index ? index.count : geometry.attributes.position.count;
  const sets = [[], []];
  for (let t = 0; t < total; t += 3) {
    const a = index ? index.getX(t) : t;
    sets[see[of[a]] ? 1 : 0].push(a, index ? index.getX(t + 1) : t + 1, index ? index.getX(t + 2) : t + 2);
  }
  const [inside, clear] = sets.map(set => {
    const part = new THREE.BufferGeometry();
    for (const key in geometry.attributes) part.setAttribute(key, geometry.attributes[key]);
    part.setIndex(set);
    part.userData.swReady = true;
    const box = new THREE.Box3(), v = new THREE.Vector3();
    for (const i of set) box.expandByPoint(v.fromBufferAttribute(part.attributes.position, i));
    part.boundingBox = box;
    part.boundingSphere = box.getBoundingSphere(new THREE.Sphere());
    return part;
  });
  return { inside, clear };
}

// Boxes of the connected aqua pieces below `root`, in root space.
export function lightCores(root) {
  const cores = [];
  root.updateMatrixWorld(true);
  const inverse = root.matrixWorld.clone().invert(), matrix = new THREE.Matrix4();
  root.traverse(n => {
    if (!n.isMesh || (n.userData.swName || n.material.name) !== 'aqua') return;
    matrix.multiplyMatrices(inverse, n.matrixWorld);
    for (const piece of measure(n.geometry, matrix).list) cores.push(piece.box);
  });
  return cores;
}
