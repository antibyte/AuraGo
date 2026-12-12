import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createCityDraws } from '../ui/js/desktop/apps/sysworld-draws.js';
import { createStreetscape } from '../ui/js/desktop/apps/sysworld-streetscape.js';
import { createPartInstances } from '../ui/js/desktop/apps/sysworld-parts.js';
import { placements, kitPlacements } from '../ui/js/desktop/apps/sysworld-scene.js';

const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(54, 1, .1, 100);
const renderer = { shadowMap: { enabled: true, needsUpdate: false } };
const draws = createCityDraws(scene), street = new THREE.Group();
scene.add(street);
function frame(shadow = false) {
  renderer.shadowMap.needsUpdate = shadow;
  camera.updateMatrixWorld();
  scene.updateMatrixWorld();
  draws.prepare(renderer, scene, camera);
}
const box = new THREE.BoxGeometry(), paint = new THREE.MeshStandardMaterial();
const trees = new THREE.InstancedMesh(box, paint, 4);
trees.userData.furniture = 'far';
function sort(xs) {
  trees.count = xs.length;
  xs.forEach((x, i) => {
    trees.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, 0, -10));
    trees.setColorAt(i, new THREE.Color((x+40)/80, .1, .5));
  });
  trees.instanceMatrix.needsUpdate = trees.instanceColor.needsUpdate = true;
}
function positions(xs) {
  assert.equal(trees.count, xs.length);
  assert.equal(trees.layers.test(camera.layers), !!xs.length);
  xs.forEach((x, i) => {
    assert.equal(trees.instanceMatrix.array[i*16+12], x);
    assert.ok(Math.abs(trees.instanceColor.getX(i) - (x+40)/80) < 1e-6);
  });
}
const pane = new THREE.MeshBasicMaterial({ name: 'city.window' });
const windows = new THREE.InstancedMesh(box, pane, 2);
windows.userData.fixed = true;
windows.setMatrixAt(0, new THREE.Matrix4().makeTranslation(-40, 0, 60));
street.add(trees, windows);
sort([-20, 2, 0, 28]);
draws.bindStreets(street);
frame();
positions([2, 0]);
assert.equal(windows.count, 2, 'the studio solver still sees all facades');
const version = trees.instanceMatrix.version;
frame();
assert.equal(trees.instanceMatrix.version, version, 'a stationary view reuses GPU buffers');
frame(true);
positions([-20, 2, 0, 28]);
frame();
positions([2, 0]);
camera.position.x = 28;
frame();
positions([28]);
sort([0, -20]);
frame();
positions([]);
sort([30, 26, -20]);
frame();
positions([30, 26]);
camera.position.x = 0;
frame();
positions([]);
camera.fov = 145;
camera.updateProjectionMatrix();
frame();
positions([30, 26, -20]);
camera.fov = 54;
camera.updateProjectionMatrix();

// Joint transforms, a parcel's own visibility and a hidden parent must all
// survive rebinding when a different model tier finishes loading.
const residents = Array.from({ length: 4 }, (_, i) => {
  const root = new THREE.Group(), hand = new THREE.Mesh(box, paint);
  hand.userData = { worldAsset: 'robot-courier', worldPart: 'hand' };
  root.position.set(i === 3 ? 42 : i, 0, -10);
  hand.position.y = 1;
  root.add(hand);
  scene.add(root);
  return hand;
});
draws.bindPoses(residents);
const joint = () => scene.getObjectByName('poses-robot-courier-hand');
frame();
assert.equal(joint().count, 3);
assert.ok(residents.every(p => !p.layers.test(camera.layers)));
residents[0].visible = false;
residents[1].parent.visible = false;
residents[2].parent.rotation.y = Math.PI/2;
residents[2].position.z = .5;
frame();
assert.equal(joint().count, 1);
assert.ok(Math.abs(joint().instanceMatrix.array[12]-2.5) < 1e-5);
frame(true);
assert.equal(joint().count, 2, 'offscreen shadow casters, never hidden parts');
const small = new THREE.BoxGeometry(.8, .8, .8);
let released = 0;
joint().addEventListener('dispose', () => released++);
for (const part of residents) part.geometry = small;
draws.bindPoses(residents);
frame();
assert.equal(released, 1);
assert.equal(joint().geometry, small);
assert.equal(joint().count, 1);
draws.dispose();
assert.ok(residents.every(p => p.layers.test(camera.layers)));
assert.equal(joint(), undefined);
positions([30, 26, -20]);

const craft = new THREE.Group();
craft.add(new THREE.Mesh(box, paint));
const parts = createPartInstances(craft, 1);
for (const x of [90, 0, -150]) {
  parts.set(0, new THREE.Matrix4().makeTranslation(x, 0, -10));
  parts.commit();
  assert.equal(parts.meshes[0].boundingSphere.center.x, x);
}
parts.dispose();
const [marks, flowers] = createStreetscape([...placements, ...kitPlacements], { value: 1 });
assert.ok(marks.count > 150 && flowers.count > 100);
assert.ok(flowers.count * flowers.geometry.attributes.position.count / 3 <= 8000);
for (const mesh of [marks, flowers]) {
  assert.ok(mesh.userData.near && mesh.userData.fixed);
  assert.ok(mesh.instanceMatrix.array.every(Number.isFinite));
  mesh.dispose();
  mesh.geometry.dispose();
  mesh.material.dispose();
}
trees.dispose();
windows.dispose();
for (const resource of [small, box, paint, pane]) resource.dispose();
console.log('System World draws passed: static visibility, LOD colours, poses, offscreen shadows, harbour bounds and two street detail draws.');
