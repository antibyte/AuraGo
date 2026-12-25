import * as THREE from 'three';
import { createTerrainMaterial } from './sysworld-terrain-material.js';
import { heightGrid } from './sysworld-terrain-cliffs.js';
import { prepareIsland } from './sysworld-nature-build.js';
import { createBoulders } from './sysworld-terrain-boulders.js';
import { createFarIslands } from './sysworld-terrain-far.js';
// The island ground outside the city, the sea floor and the islands on the horizon. World space, metres, sea y = 0.
// load(url, type) fetches relative to 3d/system-world/; type is the Response method: 'json', 'arrayBuffer' or 'blob'.
// sea: { wetnessGLSL, uniforms } from the sea module, or null; setSea() adds it later.

function dataTexture(data, size) {
  const texture = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

async function mapTexture(load, url) {
  const blob = await load(url, 'blob');
  const bitmap = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const texture = new THREE.Texture(bitmap);
  texture.flipY = false;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

// materials: the shared sets (or their promise), owned by the caller; prepare(input) may run the pure build elsewhere
// (the island worker).
export async function createTerrain({ load, quality = 'high', materials, sea = null, prepare = prepareIsland }) {
  const started = performance.now();
  const meta = await load('island/terrain.json', 'json');
  const [bin, heightBytes, surface, masks, sets] = await Promise.all([
    load('island/terrain.bin', 'arrayBuffer'), load('island/height.bin', 'arrayBuffer'),
    mapTexture(load, 'island/surface.webp'), mapTexture(load, 'island/masks.webp'),
    materials,
  ]);
  const heights = new Uint16Array(heightBytes);
  // the worker gets its own copy of the heights; terrain.bin is not needed here afterwards
  const built = await prepare({ meta, bin, heights: heights.slice(), quality });
  const noise = dataTexture(built.noise, 256);
  noise.wrapS = noise.wrapT = THREE.RepeatWrapping;
  const field = heightGrid(meta, heights);
  const aux = dataTexture(built.aux, field.n);
  const time = { value: 0 };

  // Mask pixels for placement queries.
  const probe = new OffscreenCanvas(masks.image.width, masks.image.height).getContext('2d', { willReadFrequently: true });
  probe.drawImage(masks.image, 0, 0);
  const maskData = probe.getImageData(0, 0, masks.image.width, masks.image.height).data, maskSize = masks.image.width;

  const inputs = { sets, noise, surface, masks, aux, meta, quality, time };
  const seaInputs = source => source?.wetnessGLSL ? { wetnessGLSL: source.wetnessGLSL, uniforms: source.uniforms } : null;
  const clockOf = source => source?.uniforms?.swSeaClock || time;
  let material = createTerrainMaterial({ ...inputs, sea: seaInputs(sea), time: clockOf(sea) });
  let rockMaterial = createTerrainMaterial({ ...inputs, sea: seaInputs(sea), time: clockOf(sea), boulder: true });
  const depthMaterial = new THREE.MeshDepthMaterial();
  depthMaterial.defines = { SW_WORLD: '' };
  depthMaterial.userData.world = true;

  const group = new THREE.Group();
  group.name = 'sysworld-terrain';
  const chunks = [];
  let triangles = 0, bufferBytes = 0;
  const { skirt, pieces } = built;
  for (const piece of [skirt.strip, ...pieces, skirt.face]) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(piece.position, 3));
    geometry.setAttribute('normal', new THREE.BufferAttribute(piece.normal, 3));
    geometry.setAttribute('swShade', new THREE.BufferAttribute(piece.shade, 4, true));
    geometry.setIndex(new THREE.BufferAttribute(piece.index, 1));
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    // The face of the city skirt is plain rock and takes its normal from the mesh.
    const mesh = new THREE.Mesh(geometry, piece === skirt.face ? rockMaterial : material);
    mesh.name = piece === skirt.face ? 'sysworld-terrain-skirt' : 'sysworld-terrain-chunk';
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.customDepthMaterial = depthMaterial;
    mesh.userData.world = true;
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
    chunks.push(mesh);
    triangles += piece.index.length / 3;
    bufferBytes += piece.position.byteLength * 2 + piece.shade.byteLength + piece.index.byteLength;
  }

  const boulders = createBoulders({ field, ground: surfaceAt, meta, maskAt, material: rockMaterial, depthMaterial, quality });
  group.add(boulders.group);
  const far = await createFarIslands({ load, noise });
  group.add(far.group);

  function heightAt(x, z) { return field.sample(field.data, x, z); }
  // The ground as it is drawn: for everything that stands, falls or walks on it.
  function surfaceAt(x, z) { return field.sample(built.drawn, x, z); }
  function normalAt(x, z, out = new THREE.Vector3()) {
    const e = field.cell;
    return out.set(heightAt(x - e, z) - heightAt(x + e, z), 2 * e, heightAt(x, z - e) - heightAt(x, z + e)).normalize();
  }
  // out.x rock, out.y lush, out.z sand (0..1); any object with x, y, z or a new vector.
  function maskAt(x, z, out = new THREE.Vector3()) {
    const u = (x - meta.centre[0]) / meta.size + .5, v = (z - meta.centre[1]) / meta.size + .5;
    const i = Math.min(maskSize - 1, Math.max(0, u * maskSize | 0)), j = Math.min(maskSize - 1, Math.max(0, v * maskSize | 0)), k = (j * maskSize + i) * 4;
    out.x = maskData[k] / 255; out.y = maskData[k + 1] / 255; out.z = maskData[k + 2] / 255;
    return out;
  }

  function setSea(source) {
    const old = [material, rockMaterial];
    material = createTerrainMaterial({ ...inputs, sea: seaInputs(source), time: clockOf(source) });
    rockMaterial = createTerrainMaterial({ ...inputs, sea: seaInputs(source), time: clockOf(source), boulder: true });
    chunks.forEach(mesh => { mesh.material = mesh.name === 'sysworld-terrain-skirt' ? rockMaterial : material; });
    boulders.setMaterial(rockMaterial);
    old.forEach(m => m.dispose());
  }

  const buildMs = performance.now() - started;
  return {
    group, meta, heights, materials: sets, noise, seaField: built.sea, masks: { data: maskData, size: maskSize }, drawn: built.drawn, heightAt, surfaceAt, normalAt, maskAt, setSea,
    setPhase() {},   // lights, environment and fog of the scene carry the time of day
    update(elapsed) { time.value = elapsed; },
    stats() {
      const rocks = boulders.stats(), islands = far.stats();
      return {
        quality, buildMs, chunks: chunks.length, triangles, boulders: rocks.count, boulderTriangles: rocks.triangles,
        farTriangles: islands.triangles,
        bufferBytes: bufferBytes + rocks.bufferBytes + islands.bufferBytes,
        textureBytes: sets.bytes + islands.textureBytes + Math.round((noise.image.width ** 2 + field.n ** 2 + surface.image.width ** 2 + maskSize ** 2) * 4 * 4 / 3),
      };
    },
    dispose() {
      chunks.forEach(mesh => mesh.geometry.dispose());
      boulders.dispose();
      far.dispose();
      for (const t of [noise, aux, surface, masks]) t.dispose();
      surface.image.close(); masks.image.close();
      material.dispose(); rockMaterial.dispose(); depthMaterial.dispose();
      group.clear();
    },
  };
}
