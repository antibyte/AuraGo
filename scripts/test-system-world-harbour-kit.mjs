// Check provenance, meshopt payloads, instancing and ownership without a GPU.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir, stat } from 'node:fs/promises';
import { setTimeout as delay } from 'node:timers/promises';
import { validateBytes } from 'gltf-validator';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { createWindows } from '../ui/js/desktop/apps/sysworld-windows.js';
import { CREW } from '../ui/js/desktop/apps/sysworld-studios.js';
import { airshipPose, createHarbourKit, unpackHarbourMesh } from '../ui/js/desktop/apps/sysworld-harbour-kit.js';

const root = new URL('../ui/3d/system-world/', import.meta.url);
const dir = new URL('v4/', root), source = new URL('../assets/system-world/', import.meta.url);
const read = (base, file) => readFile(new URL(file, base));
const sha = data => createHash('sha256').update(data).digest('hex');
const manifest = JSON.parse(await read(dir, 'manifest.json'));
const { models } = JSON.parse(await read(source, 'harbour-tripo.json'));
assert.deepEqual(Object.keys(models).sort(), ['meridian', ...CREW].sort());
assert.equal(manifest.blender, '5.2.2 LTS');
assert.equal(manifest.packer, 'gltfpack@1.3.0');
for (const [file, hash] of Object.entries(manifest.sources))
  assert.equal(sha((await read(source, file)).toString().replaceAll('\r\n', '\n')), hash, file);
const districts = ['agent','memory','graph','integrations','missions','infra','operations'];
const names = districts.concat('estuary','strait','studio','pavilions',Object.keys(models));
const files = names.flatMap(id => [0,1,2].map(n => id + '.lod' + n + '.glb')).sort();
assert.deepEqual(manifest.files.map(f => f.file).sort(), files);
assert.deepEqual((await readdir(dir)).filter(f => f.endsWith('.glb')).sort(), files);
const notice = (await read(dir, 'NOTICE.txt')).toString();
for (const [id, model] of Object.entries(models)) {
  assert.ok(notice.includes(id) && notice.includes('Tripo Studio'));
  assert.match(model.sha256, /^[a-f0-9]{64}$/);
  assert.ok(model.task_id && model.export_id && model.model_id && model.prompt_text);
}
let bytes = 0;
for (const path of await readdir(root, { recursive: true })) {
  const entry = await stat(new URL(path.replaceAll('\\', '/'), root));
  if (entry.isFile()) bytes += entry.size;
}
assert.ok(bytes < 200 * 1024 ** 2, 'complete kit exceeds 200 MiB');

// Node has no image decoder. Exercise GLTFLoader's real blob path, and verify
// JPEG headers separately. The desktop survey checks the actual pixels.
globalThis.self = globalThis;
let decoded = 0, closed = 0;
globalThis.createImageBitmap = async blob => {
  const data = new Uint8Array(await blob.arrayBuffer());
  assert.deepEqual([...data.slice(0, 3)], [255, 216, 255]);
  decoded++;
  return { width: 1024, height: 1024, close() { closed++; } };
};
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
await MeshoptDecoder.ready;
const catalog = new Map(), triangles = new Map(), visors = new Map();
for (const row of manifest.files) {
  const { file } = row, [id, lod] = file.split('.');
  const data = await read(dir, file);
  assert.equal(sha(data), row.sha256, file);
  assert.equal(row.bytes, data.length);
  assert.equal(row.origin, models[id] ? 'Tripo Studio' : 'MIT');
  assert.ok(row.triangles > 0 && row.triangles <= (triangles.get(id) ?? 20000), file);
  triangles.set(id, row.triangles);
  const doc = JSON.parse(data.toString('utf8', 20, 20 + data.readUInt32LE(12)));
  assert.ok(doc.extensionsRequired.includes('EXT_meshopt_compression'));
  assert.ok(![...doc.buffers, ...doc.images || []].some(v => v.uri));
  const result = await validateBytes(new Uint8Array(data));
  assert.equal(result.issues.numErrors, 0, file + JSON.stringify(result.issues.messages.slice(0, 4)));
  const gltf = await loader.parseAsync(data.buffer.slice(data.byteOffset, data.byteOffset + data.length), '');
  const { geometry, map } = unpackHarbourMesh(gltf.scene);
  assert.equal(geometry.index.count, row.triangles * 3);
  assert.equal(!!map, id === 'meridian' || (CREW.includes(id) && lod === 'lod2'), file);
  assert.ok(geometry.attributes.uv && geometry.attributes.normal, file);
  geometry.computeBoundingBox();
  for (const bound of ['min','max']) {
    const actual = geometry.boundingBox[bound].toArray();
    assert.ok(actual.every((n, k) => Math.abs(n - row.bounds[bound][k]) < .09), file + ': bounds');
  }
  if (CREW.includes(id)) {
    // The simplified shells must retain both eye contours even at a grazing angle.
    // Count unique points inside the protected region, ignoring texture seams.
    const { color, position } = geometry.attributes, visor = new Set();
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
      if (z > .1 && y > .58 && Math.abs(x) < .192)
        visor.add([x,y,z].map(v => Math.round(v * 1000)).join(','));
    }
    assert.ok(visor.size > 100, file + ': visor geometry missing');
    if (lod === 'lod0') visors.set(id, visor.size);
    assert.equal(visor.size, visors.get(id), file + ': visor changed during decimation');
    for (let k = 0; k < 3; k++) {
      let marked = 0;
      for (let i = 0; i < color.count; i++) if (color.getComponent(i, k) > .5) marked++;
      assert.ok(marked > 10 && marked < color.count, file + ': joint mask ' + k);
    }
  }
  geometry.dispose();
  map?.dispose();
  map?.image.close();
  catalog.set(file, data);
}

const ship = new THREE.Object3D();
for (let t = 0; t < 235; t += .25) {
  airshipPose(t, ship);
  const { x, y, z } = ship.position;
  assert.ok(Math.hypot(Math.max(0, Math.abs(x) - 140), Math.max(0, -150 - z, z - 130)) > 22);
  if (z < -150 && Math.abs(x) < 160) assert.ok(y > 120, 'clears skyline');
  const direction = ship.getWorldDirection(new THREE.Vector3()), p = ship.position.clone();
  airshipPose(t + .01, ship);
  assert.ok(direction.dot(ship.position.clone().sub(p).normalize()) > .9, 'heading follows motion');
}

const nativeFetch = globalThis.fetch, requests = new Map();
const controller = new AbortController();
globalThis.fetch = async (url, opts) => {
  if (!String(url).startsWith('/3d/')) return nativeFetch(url, opts);
  assert.equal(opts.signal, controller.signal);
  assert.match(url, /^\/3d\/system-world\/v4\/[\w.-]+\.glb\?v=test$/);
  const file = url.split('/').pop().split('?')[0];
  requests.set(file, (requests.get(file) || 0) + 1);
  assert.ok(catalog.has(file));
  if (file === 'engineer.lod2.glb') return new Response(null, { status: 404 });
  return new Response(catalog.get(file));
};
const waitFor = async condition => {
  for (let i = 0; i < 250 && !condition(); i++) await delay(10);
  assert.ok(condition(), 'model loading did not settle');
};
const scene = new THREE.Scene(), windows = createWindows();
let updates = 0;
const kit = createHarbourKit(scene, windows, { resourceURL: path => path + '?v=test',
  signal: controller.signal, onReady() { updates++; } });
const places = districts.map(id => ({ id, x: 0, z: 0 }));
kit.setTier('low', places);
await waitFor(() => updates === 1);
assert.equal(kit.stats().assets, 10);
assert.ok(![...requests.keys()].some(file => models[file.split('.')[0]]));
kit.setTier('high', places);
await waitFor(() => updates === 2 && kit.stats().studios.levels === 3);
assert.equal(kit.stats().failures, 1);
assert.equal(kit.stats().assets, 11);
assert.equal(scene.getObjectByName('studio-engineer'), undefined);
assert.ok(scene.getObjectByName('studio-archivist'));
assert.ok([...requests.values()].every(n => n === 1), 'each file requested once');
const airship = scene.getObjectByName('harbour-meridian');
const camera = new THREE.PerspectiveCamera(), p = airship.position.clone();
const lights = scene.getObjectByName('bridge-running-lights');
assert.equal(lights.material.uniforms.clock, windows.uniforms.winTime);
kit.update(camera, 0);
assert.equal(lights.visible, true);
windows.setReducedMotion(true);
windows.update(.1, true);
kit.update(camera, 1);
assert.equal(lights.visible, false);
assert.ok(p.equals(airship.position), 'reduced motion');
windows.setReducedMotion(false);
windows.update(.1, true);
kit.update(camera, 1);
assert.ok(p.distanceTo(airship.position) > .1);
kit.setTier('medium', places);
kit.setTier('low', places);
await waitFor(() => updates === 3);
kit.update(camera, 0);
assert.equal(lights.visible, false);
assert.equal(airship.visible, false);
kit.setTier('ultra', places);
kit.dispose();
controller.abort();
windows.dispose();
await delay(60);
assert.equal(scene.children.length, 0, 'pending assets never reattach');
assert.equal(updates, 3);
assert.equal(closed, decoded, 'release all image bitmaps');
globalThis.fetch = nativeFetch;
console.log('System World harbour kit passed, %d GLBs, %d total model bytes.', files.length, bytes);
