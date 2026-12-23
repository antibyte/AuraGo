// What the pointer hits (sysworld-pick.js) and the stone textures the whole world shares across a change of quality
// (sysworld-terrain-textures.js), both without a GPU.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createColumns, pickColumns } from '../ui/js/desktop/apps/sysworld-pick.js';
import { createMaterialSets } from '../ui/js/desktop/apps/sysworld-terrain-textures.js';
import { mapPoint } from '../ui/js/desktop/apps/sysworld-land.js';

// an open dome of thin ribs beside a solid tower: nothing but its ribs is solid, and it still counts as a building
const target = (district, geometry, x, z) => ({ district, columns: createColumns({ positions: Array.from(geometry.attributes.position.array), index: Array.from(geometry.index.array), x, z }) });
const targets = [
  target('dome', new THREE.TorusGeometry(9, .3, 6, 40).rotateX(Math.PI / 2).translate(0, 12, 0), -40, 20),
  target('tower', new THREE.BoxGeometry(8, 40, 8).translate(0, 20, 0), 0, 0),
];
const ray = new THREE.Ray(), eye = new THREE.Vector3(90, 90, 170);
const at = (x, y, z) => { const p = new THREE.Vector3(x, y, z); mapPoint(p); return pickColumns(ray.set(eye, p.sub(eye).normalize()), targets); };
const hit = at(0, 20, 0);
assert.equal(hit?.target.district, 'tower');
assert.ok(Math.abs(hit.distance - mapPoint(new THREE.Vector3(0, 20, 0)).distanceTo(eye)) < 8, 'the distance is that of the wall');
assert.equal(at(-31, 12, 20)?.target.district, 'dome');
assert.equal(at(0, 60, 0), null, 'the sky above the tower is nobody');
assert.equal(at(40, 1, 40), null, 'neither is the street beside it');
eye.set(0, 60, -120);
assert.equal(at(0, 30, 0)?.target.district, 'tower', 'from behind as well');

// terrain and city bind `uniforms` once; a new quality must reach them, and only then may the old arrays go
globalThis.createImageBitmap = async () => ({ width: 1024, height: 1024, close() {} });
const gone = [], renderer = { autoClear: true, capabilities: { getMaxAnisotropy: () => 16 }, initRenderTarget() {}, getRenderTarget: () => null, setRenderTarget() {}, render() {} };
const sets = await createMaterialSets({ renderer, load: async () => ({}), quality: 'high' });
await sets.ready;
const bound = { ...sets.uniforms }, first = bound.swColor.value;
first.renderTarget?.addEventListener('dispose', () => gone.push('color'));
await sets.use('ultra');
assert.equal(bound.swColor.value, first, 'the same size keeps the same arrays');
await sets.use('low');
assert.equal(sets.size, 512);
assert.notEqual(bound.swColor.value, first);
assert.equal(bound.swColor.value.image.width, 512);
assert.equal(bound.swDetail.value.image.width, 512);
assert.equal(bound.swColor, sets.uniforms.swColor, 'whoever bound the uniforms sees the new arrays');
if (first.renderTarget) assert.deepEqual(gone, ['color']);
sets.dispose();
console.log('pick: districts, sky and street told apart; one set of stone textures for every quality');
