// Island dress for the models that are not part of the island kit (living places, sky deck, lift, telescopes, lobby
// interiors) and the resident robots: old city.* materials become the island's, and a robot's rigid parts are
// drawn as one skinned mesh per material.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { markUpright } from './sysworld-land-view.js';

// old material -> island material. Vertex-coloured ivory and warm parts were light fixtures.
const MAP = {
  'city.titanium': 'white', 'city.bronze': 'bronze', 'city.ivory': 'white', 'city.graphite': 'bronze', 'city.cyan': 'aqua',
  'city.glass': 'glass', 'city.jade': 'aqua', 'city.ceramic': 'white', 'city.stone': 'stone', 'city.warm': 'warm',
  'city.leaf': 'leaf', 'city.garden-glass': 'dome', 'city.robot-rubber': 'rubber', 'city.lantern-glow': 'warm',
  'city.window': 'glass', 'city.iron': 'bronze', 'city.marking': 'stone', 'city.setts': 'paving', 'city.kerb': 'stone',
  'city.road': 'paving', 'city.tactile': 'bronze', 'city.pane': 'dome',
};
// parts that are large plates in the old models read as plaster and timber rather than white shell
const BY_DESIGN = {
  // room furniture of the quay pavilions: teak, stone and bronze, no flat cyan
  console: { 'city.titanium': 'wood', 'city.graphite': 'wood', 'city.cyan': 'bronze', 'city.ivory': 'stone' },
  bench: { 'city.titanium': 'wood', 'city.graphite': 'bronze' },
  hologram: { 'city.graphite': 'stone', 'city.cyan': 'bronze', 'city.jade': 'glass' }, 'archive-shelf': { 'city.titanium': 'wood', 'city.graphite': 'wood' },
  cargo: { 'city.titanium': 'wood', 'city.graphite': 'bronze' }, floor: { 'city.titanium': 'stone', 'city.graphite': 'stone' },
  wall: { 'city.titanium': 'plaster', 'city.graphite': 'plaster' }, ceiling: { 'city.titanium': 'plaster', 'city.graphite': 'wood' },
};
export function islandName(material, design = '') {
  if (!material.name.startsWith('city.')) return material.name;
  if (material.vertexColors && material.name === 'city.ivory') return 'warm';
  return BY_DESIGN[design]?.[material.name] || (design.startsWith('lobby-') && material.name === 'city.titanium' ? 'plaster' : null) || MAP[material.name] || 'white';
}

// Quantised attributes (packed kits) as floats, so that they can be transformed and merged.
function floats(g) {
  const out = new THREE.BufferGeometry();
  for (const [key, a] of Object.entries(g.attributes)) {
    const data = new Float32Array(a.count * a.itemSize);
    for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) data[i * a.itemSize + k] = a.getComponent(i, k);
    out.setAttribute(key, new THREE.BufferAttribute(data, a.itemSize));
  }
  out.setIndex(g.index);
  return out;
}
// A node that only places its mesh is baked into the geometry.
function inMetres(mesh, animated) {
  const g = mesh.geometry;
  if (g.userData.swMetres) return;
  const quantised = !(g.attributes.position.array instanceof Float32Array) || g.attributes.position.isInterleavedBufferAttribute;
  if (!quantised) { g.userData.swMetres = true; return; }
  const out = floats(g);
  out.userData.swMetres = true;
  mesh.geometry = out;
  if (!animated && !mesh.children.length) {
    mesh.updateMatrix();
    out.applyMatrix4(mesh.matrix);
    mesh.position.set(0, 0, 0); mesh.quaternion.identity(); mesh.scale.set(1, 1, 1);
  }
}

// Re-dresses a loaded model in place. `id` names the design for the materials.
export function dressModel(materials, root, id, { animated = false, upright = true } = {}) {
  if (root.userData.swDressed) return root;
  const meshes = [];
  root.traverse(n => { if (n.isMesh) meshes.push(n); });
  for (const mesh of meshes) {
    const material = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
    mesh.userData.swName = islandName(material, id);
    inMetres(mesh, animated);
    mesh.material = material;
    if (mesh.userData.swName !== material.name) { mesh.material = material.clone(); mesh.material.name = mesh.userData.swName; }
  }
  materials.apply(root, { id });
  if (upright) markUpright(root);
  root.userData.swDressed = true;
  return root;
}

// One SkinnedMesh per material for a model of rigid parts: its nodes are the bones, so clips, foot placing and
// named lookups keep working. `cache` keeps the merged geometry of one model level; call for every clone.
export function skinRigid(root, cache, keep = /parcel/) {
  root.updateMatrixWorld(true);
  const rootInverse = root.matrixWorld.clone().invert(), meshes = [];
  root.traverse(n => { if (n.isMesh && n.name !== 'contact' && !keep.test(n.name) && !keep.test(n.parent?.name || '')) meshes.push(n); });
  if (!cache.parts) {
    const byMaterial = new Map();
    meshes.forEach((mesh, bone) => {
      const g = floats(mesh.geometry), matrix = rootInverse.clone().multiply(mesh.matrixWorld);
      g.applyMatrix4(matrix);
      const count = g.attributes.position.count, index = new Uint8Array(count * 4), weight = new Float32Array(count * 4);
      for (let i = 0; i < count; i++) { index[i * 4] = bone; weight[i * 4] = 1; }
      g.setAttribute('skinIndex', new THREE.BufferAttribute(index, 4));
      g.setAttribute('skinWeight', new THREE.BufferAttribute(weight, 4));
      if (!byMaterial.has(mesh.material)) byMaterial.set(mesh.material, []);
      byMaterial.get(mesh.material).push(g);
    });
    cache.parts = [...byMaterial].map(([material, list]) => {
      const names = list.map(g => Object.keys(g.attributes)).reduce((a, b) => a.filter(k => b.includes(k)));
      for (const g of list) for (const key of Object.keys(g.attributes)) if (!names.includes(key)) g.deleteAttribute(key);
      const geometry = mergeGeometries(list);
      // The land mapping's upright anchor was per part; the merged body stands on the robot's own origin.
      const upright = new Float32Array(geometry.attributes.position.count * 4);
      for (let i = 0; i < upright.length; i += 4) upright[i] = 1;
      geometry.setAttribute('swUpright', new THREE.BufferAttribute(upright, 4));
      list.forEach(g => g.dispose());
      geometry.computeBoundingSphere();
      geometry.boundingSphere.radius += .6;   // limbs swing outside the bind pose
      return { material, geometry };
    });
  }
  // every drawn part is its own bone: it follows whatever node it hangs on
  const inverses = meshes.map(mesh => mesh.matrixWorld.clone().invert().multiply(root.matrixWorld));
  const skeleton = new THREE.Skeleton(meshes, inverses);
  for (const { material, geometry } of cache.parts) {
    const skinned = new THREE.SkinnedMesh(geometry, material);
    skinned.name = 'body';
    skinned.castShadow = true; skinned.receiveShadow = true;
    skinned.boundingSphere = geometry.boundingSphere;
    root.add(skinned);
    skinned.bind(skeleton, new THREE.Matrix4());
  }
  // the parts stay as bones; their own drawing goes
  for (const mesh of meshes) mesh.layers.disableAll();
  return root;
}
