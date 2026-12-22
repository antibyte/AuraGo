import * as THREE from 'three';
import { landActive, mapSphere } from './sysworld-land-view.js';

// Each street/furniture mesh covers the whole island. Keep its complete instance
// list outside the draw buffer. A LOD sort replaces the list, a camera move only
// changes which indices need to be drawn. City placements are in world metres.
function streetBatch(mesh) {
  const capacity = mesh.instanceMatrix.count, mask = mesh.layers.mask;
  const matrices = new Float32Array(capacity * 16);
  const tints = mesh.instanceColor && new Float32Array(capacity * 3);
  const bounds = Array.from({ length: capacity }, () => new THREE.Sphere());
  const indices = new Int32Array(capacity), matrix = new THREE.Matrix4();
  const geometry = mesh.geometry;
  if (!geometry.boundingSphere) geometry.computeBoundingSphere();
  let version = -1, size = 0;
  function read() {
    size = mesh.count;
    matrices.set(mesh.instanceMatrix.array);
    if (tints) tints.set(mesh.instanceColor.array);
    for (let i = 0; i < size; i++) {
      mesh.getMatrixAt(i, matrix);
      bounds[i].copy(geometry.boundingSphere).applyMatrix4(matrix);
      bounds[i].radius += .5; // wind displacement of leaf tips
      if (landActive()) mapSphere(bounds[i]);   // the view frustum lives on the island
      indices[i] = i;
    }
    if (size) mesh.computeBoundingSphere();
    version = mesh.instanceMatrix.version;
  }
  function draw(view, changed) {
    if (mesh.instanceMatrix.version !== version) read();
    else if (!changed) return;
    const target = mesh.instanceMatrix.array, colours = mesh.instanceColor?.array;
    let k = 0, upload = false;
    for (let i = 0; i < size; i++) {
      if (view && !view.intersectsSphere(bounds[i])) continue;
      if (indices[k] !== i) {
        for (let j = 0; j < 16; j++) target[16*k+j] = matrices[16*i+j];
        if (tints) for (let j = 0; j < 3; j++) colours[3*k+j] = tints[3*i+j];
        indices[k] = i;
        upload = true;
      }
      k++;
    }
    mesh.count = k;
    mesh.layers.mask = k ? mask : 0;
    if (upload) {
      mesh.instanceMatrix.needsUpdate = true;
      if (tints) mesh.instanceColor.needsUpdate = true;
      version = mesh.instanceMatrix.version;
    }
  }
  return draw;
}

// GLTFLoader gives the residents rigid, individually animated joint meshes.
// Draw a given part once across the fleet. Keep the original transform trees
// for animation, the foot solver and per-parent visibility (e.g. a docked pack).
function poseBatch(parts) {
  const first = parts[0], draw = new THREE.InstancedMesh(first.geometry, first.material, parts.length);
  draw.name = 'poses-' + first.userData.worldAsset + '-' + first.userData.worldPart;
  draw.castShadow = first.castShadow;
  draw.receiveShadow = first.receiveShadow;
  draw.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  draw.frustumCulled = false;
  const masks = parts.map(part => part.layers.mask);
  for (const part of parts) part.layers.disableAll();
  function sync(view) {
    let count = 0;
    outer: for (const part of parts) {
      for (let node = part; node; node = node.parent) if (!node.visible) continue outer;
      if (view && !view.intersectsObject(part)) continue;
      draw.setMatrixAt(count++, part.matrixWorld);
    }
    draw.count = count;
    draw.visible = count > 0;
    if (count) draw.instanceMatrix.needsUpdate = true;
  }
  function dispose() {
    parts.forEach((part, i) => { part.layers.mask = masks[i]; });
    draw.removeFromParent();
    draw.dispose(); // geometry and materials belong to the template cache
  }
  return { draw, sync, dispose };
}

export function createCityDraws(scene) {
  const poses = [], streets = [], group = new THREE.Group();
  group.name = 'city-poses';
  scene.add(group);
  const frustum = new THREE.Frustum(), clip = new THREE.Matrix4(), last = new THREE.Matrix4();
  let refresh = true;
  function bindPoses(bindings) {
    for (const batch of poses) batch.dispose();
    poses.length = 0;
    const groups = new Map();
    for (const mesh of bindings) {
      if (!/^(robot-|hover-pack$|door$|tram$|telescope$)/.test(mesh.userData.worldAsset)) continue;
      if (mesh.isInstancedMesh || mesh.isSkinnedMesh || mesh.morphTargetInfluences ||
          Array.isArray(mesh.material) || mesh.material.transparent || mesh.layers.mask !== 1) continue;
      const key = mesh.geometry.uuid + ':' + mesh.material.uuid;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(mesh);
    }
    for (const parts of groups.values()) if (parts.length > 1) {
      const batch = poseBatch(parts);
      group.add(batch.draw);
      poses.push(batch);
    }
  }
  function bindStreets(staticCity) {
    for (const draw of streets) draw(null, true);
    streets.length = 0;
    for (const mesh of staticCity.children) {
      // The window solver needs every facade, even behind the viewer. Animated
      // banners own their buffers and rewrite them every frame.
      if (mesh.isInstancedMesh && mesh.instanceMatrix.count > 1 && (mesh.userData.fixed || mesh.userData.furniture)
          && mesh.material.name !== 'city.window') streets.push(streetBatch(mesh));
    }
    refresh = true;
  }
  // Called after the renderer has updated all world matrices. Shadow refreshes
  // need off-camera casters too, including the frame following a quality change.
  function prepare(renderer, world, camera) {
    const shadows = renderer.shadowMap.enabled && (renderer.shadowMap.needsUpdate || renderer.shadowMap.autoUpdate);
    clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const changed = refresh || shadows || !last.equals(clip);
    if (changed && !shadows) {
      last.copy(clip);
      frustum.setFromProjectionMatrix(clip);
    }
    refresh = shadows;
    const view = shadows ? null : frustum;
    for (const draw of streets) draw(view, changed);
    for (const batch of poses) batch.sync(view);
  }
  function dispose() {
    for (const draw of streets) draw(null, true);
    for (const batch of poses) batch.dispose();
    streets.length = poses.length = 0;
    group.removeFromParent();
  }
  return { bindStreets, bindPoses, prepare, dispose };
}
