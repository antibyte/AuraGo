// The island city as the living systems see it, without a renderer: real kit models for robots and tram (loaded from
// disk), no materials, and the city's real colliders. Shared by the living-city node tests.
import { readFile } from 'node:fs/promises';
import * as THREE from 'three';
import { createKit } from '../ui/js/desktop/apps/sysworld-kit.js';
import { skinRigid } from '../ui/js/desktop/apps/sysworld-island-city-dress.js';
import { installIslandColliders } from '../ui/js/desktop/apps/sysworld-island-city-layout.js';
import { installCityColliders } from '../ui/js/desktop/apps/sysworld-colliders.js';

const base = new URL('../ui/3d/system-world/', import.meta.url);
const load = async (url, type) => {
  const data = await readFile(new URL(url, base));
  return type === 'json' ? JSON.parse(data) : data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
};

export async function islandStub(traffic, catalog3, districts) {
  const cache = new Map();
  const get = name => cache.get(name) || cache.set(name, Object.assign(new THREE.MeshStandardMaterial(), { name })).get(name);
  const kit = createKit({ materials: { get, apply(model) { model.traverse(n => { if (n.isMesh) n.material = get(n.material.name); }); }, release() {} }, load });
  const manifest = await kit.ready, skins = new Map();
  if (traffic) {
    installCityColliders(traffic, catalog3, districts);
    installIslandColliders(traffic, { catalog: new Map(manifest.assets.map(a => [a.id, a])) });
  }
  return {
    ready: Promise.resolve(), manifest,
    async model(id, level = 1) {
      const loaded = await kit.load(id, level);
      if (id.startsWith('robot-')) {
        const key = id + '|' + level;
        if (!skins.has(key)) skins.set(key, {});
        skinRigid(loaded.root, skins.get(key));
      }
      return loaded;
    },
    async dress() {},
  };
}
