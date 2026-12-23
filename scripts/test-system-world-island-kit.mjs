import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import * as THREE from '../node_modules/three/build/three.module.js';
import { createKit } from '../ui/js/desktop/apps/sysworld-kit.js';

const root = new URL('../ui/3d/system-world/', import.meta.url);
const load = async (url, type) => {
  const data = await readFile(new URL(url, root));
  return type === 'json' ? JSON.parse(data) : data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
};
// stands in for createMaterials: world models get a depth material of their own
function fakeMaterials() {
  const depth = new THREE.MeshDepthMaterial(), cache = new Map();
  const get = (name) => cache.get(name) || cache.set(name, Object.assign(new THREE.MeshStandardMaterial(), { name })).get(name);
  return {
    depth, get,
    apply(model, { world }) {
      model.traverse(n => { if (n.isMesh && world) { n.customDepthMaterial = depth; n.userData.world = true; } });
    },
    release() {},
  };
}

test('clones of kit models keep their depth material and world mark', async () => {
  const materials = fakeMaterials();
  const kit = createKit({ materials, load });
  await kit.ready;
  const meshes = model => { const out = []; model.traverse(n => { if (n.isMesh && n.name !== 'contact') out.push(n); }); return out; };
  const copy = await kit.load('bench', 2, { world: true });
  const landmark = kit.landmark('operations-beacon', new THREE.Matrix4(), { world: true });
  await landmark.force(2);
  for (const list of [meshes(copy.root), meshes(landmark.group)]) {
    assert.ok(list.length > 0);
    for (const mesh of list) {
      assert.equal(mesh.customDepthMaterial, materials.depth);
      assert.equal(mesh.userData.world, true);
    }
  }
  kit.dispose();
});
