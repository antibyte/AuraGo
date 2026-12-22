// PLACEHOLDER island: the baked terrain with a plain standard material and a flat sea at y = 0, in world space.
// The terrain and sea makers replace this module; the scene only needs load, ground(x, z) and dispose.
import * as THREE from 'three';
import { worldSpace } from './sysworld-land-view.js';

export function createPlaceholderIsland(scene, resourceURL, { signal } = {}) {
  const group = new THREE.Group(); group.name = 'island-placeholder'; scene.add(group);
  const geometries = [], materials = [], textures = [];
  let meta = null, heights = null, disposed = false;
  const get = async file => {
    const response = await fetch(resourceURL('/3d/system-world/island/' + file), { signal });
    if (!response.ok) throw Error('Island file unavailable: ' + file);
    return response;
  };
  async function load() {
    const info = await (await get('terrain.json')).json();
    const [bin, heightBin, maskBlob] = await Promise.all([get('terrain.bin').then(r => r.arrayBuffer()),
      get('height.bin').then(r => r.arrayBuffer()), get('masks.webp').then(r => r.blob())]);
    const bitmap = await createImageBitmap(maskBlob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    if (disposed) { bitmap.close?.(); return; }
    meta = info; heights = new Uint16Array(heightBin);
    const masks = new THREE.Texture(bitmap); masks.flipY = false; masks.needsUpdate = true; textures.push(masks);
    const material = new THREE.MeshStandardMaterial({ name: 'island.placeholder', roughness: .95 });
    material.onBeforeCompile = shader => {
      shader.uniforms.islandMasks = { value: masks };
      shader.uniforms.islandBox = { value: new THREE.Vector3(meta.centre[0], meta.centre[1], meta.size) };
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vIsland;uniform vec3 islandBox;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvIsland=(position.xz-islandBox.xy)/islandBox.z+.5;');
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vIsland;uniform sampler2D islandMasks;')
        .replace('#include <color_fragment>', 'vec3 mk=texture2D(islandMasks,vIsland).rgb;diffuseColor.rgb=mix(mix(mix(vec3(.24,.2,.1),vec3(.12,.2,.04),mk.g),vec3(.55,.48,.36),mk.r),vec3(.8,.68,.45),mk.b);');
    };
    materials.push(material);
    for (const chunk of meta.chunks) {
      const packed = new Uint16Array(bin, chunk.vertexOffset, chunk.vertices * 4), position = new Float32Array(chunk.vertices * 3);
      for (let i = 0; i < chunk.vertices; i++) {
        position[i * 3] = packed[i * 4] * meta.step - meta.size / 2 + meta.centre[0];
        position[i * 3 + 1] = meta.low + packed[i * 4 + 1] / 65535 * (meta.high - meta.low);
        position[i * 3 + 2] = packed[i * 4 + 2] * meta.step - meta.size / 2 + meta.centre[1];
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
      geometry.setIndex(new THREE.BufferAttribute(new (chunk.wide ? Uint32Array : Uint16Array)(bin, chunk.indexOffset, chunk.indices), 1));
      geometry.computeVertexNormals(); geometries.push(geometry);
      const mesh = new THREE.Mesh(geometry, material);
      mesh.castShadow = mesh.receiveShadow = true; group.add(mesh);
    }
    const water = new THREE.MeshStandardMaterial({ name: 'island.sea', color: 0x0d5a75, roughness: .25, metalness: 0, transparent: true, opacity: .86 });
    const plane = new THREE.PlaneGeometry(9000, 9000); plane.rotateX(-Math.PI / 2);
    materials.push(water); geometries.push(plane);
    const sea = new THREE.Mesh(plane, water); sea.name = 'island-sea'; sea.receiveShadow = true; group.add(sea);
    worldSpace(group);
  }
  // Terrain height at world (x, z); sea level outside the baked square.
  function ground(x, z) {
    if (!heights) return 0;
    const n = meta.heightGrid;
    const i = Math.floor((x - meta.centre[0] + meta.size / 2) / meta.size * n), j = Math.floor((z - meta.centre[1] + meta.size / 2) / meta.size * n);
    if (i < 0 || j < 0 || i >= n || j >= n) return 0;
    return meta.low + heights[j * n + i] / 65535 * (meta.high - meta.low);
  }
  return {
    group, load, ground,
    dispose() {
      disposed = true; group.removeFromParent();
      geometries.forEach(g => g.dispose()); materials.forEach(m => m.dispose());
      textures.forEach(t => { t.dispose(); t.image?.close?.(); });
    },
  };
}
