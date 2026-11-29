// Runtime foliage: the generated crowns stay inside the kit's envelope and triangle budget, keep a
// sun-above gradient, give the trunk bark and leave the metalwork alone, and grow the bed's grass.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { canopyGeometry, createFoliage, DESIGNS, isFoliage, treeScale, foliageTint } from '../ui/js/desktop/apps/sysworld-foliage.js';

// The generator is pure: the same design and level of detail always grow the same tree.
const box = new THREE.Box3(new THREE.Vector3(0, 8021, 0), new THREE.Vector3(12822, 16383, 13074));
const a = canopyGeometry('tree-round', 0, box), b = canopyGeometry('tree-round', 0, box);
assert.deepEqual(Array.from(a.getAttribute('position').array), Array.from(b.getAttribute('position').array), 'the canopy is not deterministic');
assert.deepEqual(Array.from(a.getAttribute('color').array), Array.from(b.getAttribute('color').array), 'the canopy colours are not deterministic');
assert.notDeepEqual(Array.from(a.getAttribute('position').array), Array.from(canopyGeometry('tree-column', 0, box).getAttribute('position').array), 'two designs grow the same tree');

// The crown keeps the kit's envelope: it never reaches past the authored crown.
const crown = a.getAttribute('position');
let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
for (let i = 0; i < crown.count; i++) {
  minX = Math.min(minX, crown.getX(i)); maxX = Math.max(maxX, crown.getX(i));
  minY = Math.min(minY, crown.getY(i)); maxY = Math.max(maxY, crown.getY(i));
  minZ = Math.min(minZ, crown.getZ(i)); maxZ = Math.max(maxZ, crown.getZ(i));
}
assert.ok(minX >= box.min.x - 1 && maxX <= box.max.x + 1 && minY >= box.min.y - 1 && maxY <= box.max.y + 1
  && minZ >= box.min.z - 1 && maxZ <= box.max.z + 1, 'the crown leaves the authored envelope');
assert.ok(maxX - minX > (box.max.x - box.min.x) * .5, 'the crown collapsed to nothing');

// The gradient: the lit top is brighter than the shaded heart, and no vertex is black.
const colour = a.getAttribute('color');
let lowest = Infinity, highest = -Infinity, atTop = 0, atBottom = 0;
for (let i = 0; i < colour.count; i++) {
  const value = colour.getX(i);
  lowest = Math.min(lowest, value); highest = Math.max(highest, value);
  const h = (crown.getY(i) - box.min.y) / (box.max.y - box.min.y);
  if (h > .8) atTop += value; else if (h < .2) atBottom += value;
}
// The colours multiply the leaf's own albedo: they stay inside a sane range around one.
assert.ok(lowest > .2 && highest <= 1.35, 'the canopy colours leave their range: ' + lowest + '..' + highest);
assert.ok(atTop / colour.count * 4 > atBottom / colour.count * 4, 'the canopy is darker on top than below');

// Every design grows a crown, and the count matches the table.
for (const [id, spec] of Object.entries(DESIGNS)) {
  assert.ok(isFoliage(id), id + ' is not a foliage design');
  for (const lod of [0, 1, 2]) {
    const geometry = canopyGeometry(id, lod, box);
    assert.ok(geometry.index.count / 3 > 0, id + ' has no triangles at LOD ' + lod);
    assert.ok(geometry.getAttribute('color').count === geometry.getAttribute('position').count, id + ' misses colours');
    assert.ok(geometry.getAttribute('normal').count === geometry.getAttribute('position').count, id + ' misses normals');
  }
  assert.ok(spec.part, id + ' has no soft part');
}

// The bed grows its ornamental grass: more vertices than the same design without blades would have.
const bed = canopyGeometry('flower-bed', 0, box);
const bedNoGrass = canopyGeometry('planter', 0, box);
assert.ok(bed.getAttribute('position').count > bedNoGrass.getAttribute('position').count, 'the bed lost its grass');

// The real kit: every crown stays inside the triangle budget the kit spent on it.
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const foliage = createFoliage();
for (const id of Object.keys(DESIGNS)) {
  for (const lod of [0, 1, 2]) {
    const bytes = await fs.readFile(`ui/3d/system-world/v3/${id}.lod${lod}.glb`);
    const gltf = await loader.parseAsync(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), '');
    let before = 0, after = 0;
    gltf.scene.traverse(n => {
      if (!n.isMesh) return;
      const materials = Array.isArray(n.material) ? n.material : [n.material];
      if (materials.length === 1 && materials[0]?.name === 'city.leaf') before += n.geometry.index.count / 3;
    });
    assert.ok(foliage.upgrade(gltf.scene, id, lod), id + ' was not upgraded');
    gltf.scene.traverse(n => {
      if (!n.isMesh) return;
      const materials = Array.isArray(n.material) ? n.material : [n.material];
      if (materials.length === 1 && materials[0]?.name === 'city.leaf') after += n.geometry.index.count / 3;
    });
    assert.ok(after > 0, id + ' lost its leaves at LOD ' + lod);
    assert.ok(after <= before, id + ' LOD ' + lod + ' spends ' + after + ' triangles, the kit spends ' + before);
  }
}

// The upgrade leaves a design it does not own alone, and routes the bark to the trunk only.
{
  const leaf = new THREE.MeshStandardMaterial({ name: 'city.leaf', vertexColors: true });
  const bronze = new THREE.MeshStandardMaterial({ name: 'city.bronze' });
  const iron = new THREE.MeshStandardMaterial({ name: 'city.iron' });
  const root = new THREE.Group(); root.name = 'tree-round';
  const crown = new THREE.Group(); crown.name = 'crown';
  crown.add(new THREE.Mesh(new THREE.BoxGeometry(), leaf));
  const structure = new THREE.Group(); structure.name = 'structure';
  structure.add(new THREE.Mesh(new THREE.BoxGeometry(), bronze), new THREE.Mesh(new THREE.BoxGeometry(), iron));
  root.add(crown, structure);
  assert.ok(foliage.upgrade(root, 'tree-round', 0), 'the tree was not upgraded');
  assert.equal(crown.children[0].material, leaf, 'the crown kept a foreign material');
  assert.ok(structure.children[0].material.name === 'city.bark', 'the trunk has no bark');
  assert.equal(structure.children[1].material, iron, 'the grate lost its iron');
  const other = new THREE.Group(); other.name = 'street-lamp';
  const lamp = new THREE.Mesh(new THREE.BoxGeometry(), bronze); other.add(lamp);
  assert.equal(foliage.upgrade(other, 'street-lamp', 0), false, 'a lamp was treated as foliage');
  assert.equal(lamp.material, bronze, 'the lamp lost its bronze');
}
foliage.dispose();
assert.equal(foliage.stats().canopies, 0, 'the canopy geometries were not released');

// A tree's size and tone come from its place: deterministic, and inside the agreed range.
for (const [x, z] of [[-59, -84.6], [79, -88.5], [82.2, -43]]) {
  const scale = treeScale(x, z);
  assert.deepEqual(scale, treeScale(x, z), 'the tree size is not deterministic');
  assert.ok(scale[0] >= .89 && scale[0] <= 1.11, 'the tree size leaves its range: ' + scale[0]);
  const tint = foliageTint('tree-round', 'city.leaf', x, z);
  assert.ok(tint && tint.every(v => v > .5 && v < 1.3), 'the tree tone leaves its range');
  assert.equal(foliageTint('tree-round', 'city.iron', x, z), null, 'the grate was tinted');
}
console.log(`System World foliage: ${Object.keys(DESIGNS).length} designs rebuilt inside the kit's envelope and triangle budget, bark, grass and per-tree tone verified.`);
