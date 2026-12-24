// The draw batches of sysworld-draws.js, without a GPU: what is merged, what each pass submits, and that the scene
// graph gets its meshes back unchanged.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createCityDraws, SHADOW_LAYER } from '../ui/js/desktop/apps/sysworld-draws.js';
import { retireMaterials } from '../ui/js/desktop/apps/sysworld-compile.js';
import { createScreen } from '../ui/js/desktop/apps/sysworld-sky-panorama.js';

const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(54, 1, .1, 100);
const renderer = { domElement: { height: 800 }, getDrawingBufferSize: v => v.set(800, 800), getRenderTarget: () => null };
const draws = createCityDraws(scene), street = new THREE.Group();
scene.add(street);
const sun = new THREE.OrthographicCamera(-60, 60, 60, -60, 0, 200);
sun.position.set(0, 100, 0); sun.lookAt(0, 0, 0); sun.updateMatrixWorld();

const box = new THREE.BoxGeometry(), paint = new THREE.MeshStandardMaterial(), odd = new THREE.MeshStandardMaterial();
const mesh = (material, x, z = -10) => {
  const m = new THREE.Mesh(box, material);
  m.position.set(x, 0, z);
  m.castShadow = true;
  street.add(m);
  return m;
};
const near = mesh(paint, 0), behind = mesh(paint, 0, 30), alone = mesh(odd, 2);
const trees = new THREE.InstancedMesh(box, paint, 3);
trees.castShadow = true;
[-2, 2, 40].forEach((x, i) => trees.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, 0, -10)));
street.add(trees);

function frame() {
  camera.updateMatrixWorld();
  scene.updateMatrixWorld();
  draws.prepare(renderer, scene, camera);
}
const batch = shadow => draws.group.children.find(b => b.layers.isEnabled(SHADOW_LAYER) === shadow);
// prepare() has listed the batches for `camera`; another one makes them list again
const inView = () => batch(false)._multiDrawCount;
const inShadow = () => { batch(true).onBeforeShadow(renderer, batch(true), camera, sun); return batch(true)._multiDrawCount; };

frame();
assert.equal(draws.group.children.length, 2, 'one batch per material and one for the casters');
assert.equal(inView(), 3, 'the box and two trees; behind the camera and far to the side are left out');
assert.equal(inShadow(), 6, 'the sun sees every caster, also the lone one');
assert.equal(near.layers.mask, 2 ** 31, 'a merged mesh is not drawn itself');
assert.equal(near.castShadow, false);
inShadow();
assert.ok(draws.group.children.every(b => b._indirectTexture.version > 0), 'every list texture is uploaded, also one that only names instance 0');
assert.equal(alone.layers.mask, 1, 'a batch of one would save nothing');
assert.equal(alone.castShadow, false, 'its shadow is still merged');

behind.position.z = -12; frame();
assert.equal(inView(), 4, 'matrices are followed');
near.visible = false; frame();
assert.equal(inView(), 3);
assert.equal(inShadow(), 5);
near.visible = true;
trees.count = 1; frame();
assert.equal(inView(), 3, 'instance counts are followed');
trees.userData.swNoCast = true; frame();
assert.equal(inShadow(), 3);

const nothing = new THREE.Frustum(...Array.from({ length: 6 }, () => new THREE.Plane(new THREE.Vector3(0, 1, 0), -1e9)));
assert.equal(batch(true).intersectsFrustum(nothing), false, 'a cascade that is not redrawn gets no draw at all');

street.remove(near); frame();
assert.equal(near.layers.mask, 1, 'a removed mesh is handed back');
assert.equal(near.castShadow, true);
draws.dispose();
for (const m of [behind, alone, trees]) { assert.equal(m.layers.mask, 1); assert.equal(m.castShadow, true); }
assert.equal(draws.group.parent, null);

// Materials that only bake something go after the driver has reported on their programs, never in the same breath:
// Chrome answers a program deleted before that with a WebGL error.
{
  let reported = false, gone = 0, drawn = null;
  const material = new THREE.ShaderMaterial(), programs = new Map([['key', { isReady: () => reported }]]);
  material.addEventListener('dispose', () => gone++);
  const gpu = { properties: { get: m => (m === material ? { programs } : {}) }, setRenderTarget() {}, render: m => { drawn = m.geometry; } };
  const done = retireMaterials(gpu, [material, new THREE.ShaderMaterial()]);
  await new Promise(resolve => setTimeout(resolve, 60));
  assert.equal(gone, 0, 'a material outlives the compilation of its program');
  reported = true;
  await done;
  assert.equal(gone, 1);
  // what is compiled ahead with another geometry than the drawing one is compiled for nothing
  const screen = createScreen(gpu);
  screen.draw(material, null);
  assert.equal(screen.geometry, drawn);
}
console.log('draws: ok');
