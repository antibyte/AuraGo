import * as THREE from 'three';
import { createMaterialSets, createNoiseTexture } from './sysworld-terrain-textures.js';
import { createTerrainMaterial } from './sysworld-terrain-material.js';
import { buildCliffs, buildSkirt, heightGrid, boxBlur } from './sysworld-terrain-cliffs.js';
import { createBoulders } from './sysworld-terrain-boulders.js';
import { createFarIslands } from './sysworld-terrain-far.js';
// The island ground outside the city, the sea floor and the islands on the horizon. World space, metres, sea y = 0.
// load(url, type) fetches relative to 3d/system-world/; type is the Response method: 'json', 'arrayBuffer' or 'blob'.
// sea: { wetnessGLSL, uniforms } from the sea module, or null; setSea() adds it later.

async function mapTexture(load, url) {
  const blob = await load(url, 'blob');
  const bitmap = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const texture = new THREE.Texture(bitmap);
  texture.flipY = false;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

// Shape hints the shader needs: R sharp convex edges, G hollows and feet of faces, B bumps of the sea floor.
function shapeTexture(field) {
  const { n, data } = field;
  const near = boxBlur(data, n, 2), wide = boxBlur(boxBlur(data, n, 9), n, 9), reef = boxBlur(data, n, 7);
  const out = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) {
    const h = data[i];
    out[i * 4] = Math.min(255, Math.max(0, (h - near[i]) * 330));
    out[i * 4 + 1] = Math.min(255, Math.max(0, (wide[i] - h) * 55));
    out[i * 4 + 2] = h < -.5 ? Math.min(255, Math.max(0, (h - reef[i]) * 300)) : 0;
    out[i * 4 + 3] = 255;
  }
  const texture = new THREE.DataTexture(out, n, n, THREE.RGBAFormat);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

export async function createTerrain({ renderer, load, quality = 'high', sea = null }) {
  const started = performance.now();
  const meta = await load('island/terrain.json', 'json');
  const [bin, heightBytes, surface, masks, sets] = await Promise.all([
    load('island/terrain.bin', 'arrayBuffer'), load('island/height.bin', 'arrayBuffer'),
    mapTexture(load, 'island/surface.webp'), mapTexture(load, 'island/masks.webp'),
    createMaterialSets({ renderer, load, quality }),
  ]);
  const heights = new Uint16Array(heightBytes);
  const noise = createNoiseTexture();
  const field = heightGrid(meta, heights);
  const aux = shapeTexture(field);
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
  const skirt = buildSkirt(field), pieces = buildCliffs(meta, bin, field, quality);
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

  const boulders = createBoulders({ field, meta, maskAt, material: rockMaterial, depthMaterial, quality });
  group.add(boulders.group);
  const far = await createFarIslands({ load, noise });
  group.add(far.group);

  function heightAt(x, z) { return field.sample(field.data, x, z); }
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
    group, meta, heights, materials: sets, heightAt, normalAt, maskAt, setSea,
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
      sets.dispose();
      for (const t of [noise, aux, surface, masks]) t.dispose();
      surface.image.close(); masks.image.close();
      material.dispose(); rockMaterial.dispose(); depthMaterial.dispose();
      group.clear();
    },
  };
}
