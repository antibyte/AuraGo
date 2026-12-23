// The island city: materials, kit, the seven landmarks, the ground, plants, furniture, lamps, boats and the small
// life. One object the scene creates, updates and disposes.
//
// createIslandCity({renderer, scene, resourceURL, quality, reduced, signal, traffic, land, ownPlants, onReady, onProgress})
//   resourceURL(path)  URL of '/3d/...' files            land   the terrain ({heightAt, materials}), may be a promise
//   traffic            createTraffic(); the city's solids are installed into it
//   ownPlants          false when the nature module draws the plants: take `plantList` (world space) from `ready`
// Returns {ready, group, landmarks, kit, materials, plantList, update(dt, elapsed, viewCamera, state), setTier,
// setPhase, setActivity(district, 0..1), setWet, colliders, supports(x, z), pick(raycaster), stats(), dispose()}.
import * as THREE from 'three';
import { PHASES } from './sysworld-phases.js';
import { createMaterials } from './sysworld-materials.js';
import { createKit } from './sysworld-kit.js';
import { createCityGround } from './sysworld-city-ground.js';
import { installLand, markUpright } from './sysworld-land-view.js';
import { createColumns, pickColumns } from './sysworld-pick.js';
import { mapPoint, landScale, landAngle } from './sysworld-land.js';
import { districts, cityItems, boats, installIslandColliders, islandSolids, NO_SHADOW, SMALL } from './sysworld-island-city-layout.js';
import { walkHeight } from './sysworld-island-city-walk.js';
import { createIslandLife } from './sysworld-island-city-life.js';
import { livingPlaces, landmarkPlaces } from './sysworld-island-city-places.js';
import { LOBBIES } from './sysworld-lobbies.js';
import { groundHeight } from './sysworld-exploration.js';
import { compileObjects, standIn } from './sysworld-compile.js';
import { dressModel, rigParts } from './sysworld-island-city-dress.js';
import { interiors, skyDeck } from './sysworld-layout.js';

const UP = new THREE.Vector3(0, 1, 0), HIGH = 40;
const URN_SPOTS = [[-7.5, 23, 5], [0, 23, 5], [7.5, 23, 5]];   // foundry urn mouths, local

export function createIslandCity({ renderer, scene, resourceURL, quality = 'high', reduced = false, signal = null, traffic = null,
  land = null, ownPlants = true, onReady = null, onProgress = null, samples = 4, draws = null }) {
  installLand(THREE);
  const base = resourceURL('/');
  const group = new THREE.Group(), landmarks = new THREE.Group();
  group.name = 'sysworld-island-city'; landmarks.name = 'sysworld-landmarks';
  group.add(landmarks);
  const handles = [], props = [], targets = [], owned = [], shown = new Map();
  let materials = null, kit = null, ground = null, plants = null, life = null, disposed = false;
  let phase = PHASES.day, tier = quality, high = false, wet = 0, frame = 0;
  const activity = new Map(), sun = new THREE.Vector3(), eye = new THREE.Vector3(), at = new THREE.Vector3();
  const plantList = [];
  const lamps = [];

  const fetchAs = async (url, type) => {
    const response = await fetch(resourceURL('/3d/system-world/' + url), { signal });
    if (!response.ok) throw Error('sysworld island city: ' + response.status + ' ' + url);
    return response[type === 'blob' ? 'blob' : type === 'json' ? 'json' : 'arrayBuffer']();
  };
  const planMatrix = p => new THREE.Matrix4().compose(new THREE.Vector3(p.x, p.y, p.z),
    new THREE.Quaternion().setFromAxisAngle(UP, p.angle || 0), new THREE.Vector3(1, 1, 1));
  const toWorld = (x, y, z, size, yaw, kind) => {
    mapPoint(at.set(x, y, z));
    return { kind, x: at.x, y: at.y, z: at.z, size: size * landScale(x, z), yaw: yaw - landAngle(x, z) };
  };
  // Progress by the time a stage takes: from one share of the whole to the next, by the number of finished loads.
  const step = part => onProgress?.(part);
  const counted = (loads, from, to) => {
    let done = 0;
    return Promise.all(loads.map(load => load.then(value => { step(from + (to - from) * ++done / loads.length); return value; })));
  };
  let settled;
  const ready = new Promise((resolve, reject) => { settled = { resolve, reject }; });

  // A kit model that moves (robot-*, tram): its own nodes and clips; the robots' parts are merged by the draw batches.
  async function model(id, level = 1) {
    await materialsReady;
    const loaded = await kit.load(id, level);
    if (id.startsWith('robot-')) rigParts(loaded.root);
    return loaded;
  }
  let materialsDone;
  const materialsReady = new Promise(resolve => { materialsDone = resolve; });

  // One invisible mesh per landmark casts for all of its parts: the coarse level, merged.
  async function caster(district) {
    const source = await kit.load(district.asset, 1);
    source.root.updateMatrixWorld(true);
    const positions = [], index = [], v = new THREE.Vector3();
    source.root.traverse(n => {
      if (!n.isMesh || /glass|dome|water/.test(n.userData.swName || '')) return;
      const p = n.geometry.attributes.position, i = n.geometry.index, start = positions.length / 3;
      for (let k = 0; k < p.count; k++) { v.fromBufferAttribute(p, k).applyMatrix4(n.matrixWorld); positions.push(v.x, v.y, v.z); }
      for (let k = 0; k < i.count; k++) index.push(start + i.getX(k));
    });
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geometry.setIndex(index);
    geometry.computeVertexNormals(); geometry.computeBoundingSphere();
    const material = new THREE.MeshStandardMaterial({ colorWrite: false, depthWrite: false });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'sysworld-caster-' + district.asset;
    mesh.position.set(district.x, 0, district.z);
    mesh.castShadow = true; mesh.receiveShadow = false;
    markUpright(mesh);
    owned.push(geometry, material);
    targets.push({ district: district.id, columns: createColumns({ positions, index, x: district.x, z: district.z }) });
    group.add(mesh);
  }

  // The slowest shaders of the city and its residents take the driver seconds each: they start before the meshes exist.
  function heavyShaders() {
    const of = (name, options) => materials.get(name, options), world = { world: true }, robot = { id: 'robot-courier' };
    const list = [...ground.materials.map(m => standIn(m)), standIn(of('bronze')), standIn(of('fabric')), standIn(of('visor')), standIn(of('dome', world), { instanced: true })];
    if (draws) list.push(...[of('bronze'), of('bronze', world), of('fabric'), of('red', world), of('white'), of('white', world), of('linen'), of('aqua', robot)]
      .map(m => standIn(m, { batched: true })));
    return list;
  }

  async function build() {
    const terrain = await land;
    await terrain?.materials?.ready;
    materials = await createMaterials({ THREE, renderer, base, quality, reduced, sets: terrain?.materials || null });
    if (disposed) return;
    materials.setPhase(phase);
    kit = createKit({ base, materials, quality });
    const manifest = await kit.ready;
    api.manifest = manifest;
    materialsDone();
    step(.1);
    ground = createCityGround({ materials, sets: materials.sets, kit, quality, land: terrain, reduced });
    ground.setPhase(phase);
    group.add(ground.group);
    const shaders = compileObjects(renderer, scene, heavyShaders(), { samples });

    for (const d of districts) {
      const handle = kit.landmark(d.asset, new THREE.Matrix4().makeTranslation(d.x, 0, d.z));
      handle.district = d;
      handle.group.userData.district = d.id;
      handles.push(handle);
      landmarks.add(handle.group);
    }
    await counted(handles.map(h => h.ready), .1, .3);
    await counted(districts.map(caster), .3, .35);

    const { items, lamps: lampItems } = cityItems();
    const byAsset = new Map();
    for (const item of items) {
      if (!byAsset.has(item.asset)) byAsset.set(item.asset, []);
      byAsset.get(item.asset).push(planMatrix(item));
    }
    for (const [asset, matrices] of byAsset) {
      const handle = kit.instances(asset, matrices);
      props.push(handle); group.add(handle.group);
    }
    const afloat = new Map();
    for (const b of boats()) {
      if (!afloat.has(b.asset)) afloat.set(b.asset, []);
      afloat.get(b.asset).push(planMatrix({ x: b.x, y: 0, z: b.z, angle: b.yaw }));
    }
    for (const [asset, matrices] of afloat) {
      const handle = kit.instances(asset, matrices, { world: true });
      props.push(handle); group.add(handle.group);
    }
    // the three quay pavilions (their doors, lifts, walls and furniture belong to sysworld-experience.js)
    for (const room of interiors) {
      const handle = kit.landmark('quay-pavilion', new THREE.Matrix4().makeTranslation(room.x, 0, room.z));
      props.push(handle); group.add(handle.group);
    }
    await counted(props.map(p => p.ready), .35, .6);
    await ground.ready;
    if (disposed) return;
    step(.65);

    // planting: the ground's beds and tree pits, and the troughs the models bring with them
    for (const [kind, x, y, z, size, yaw, space] of ground.plantSpots) {
      plantList.push(space === 'world' ? { kind, x, y, z, size, yaw } : toWorld(x, y, z, size, yaw, kind));
    }
    const gardens = plantList.filter((_, i) => i % 9 === 0).map(p => new THREE.Vector3(p.x, p.y, p.z));
    const local = new THREE.Vector3();
    const addSpots = (asset, px, py, pz, angle) => {
      for (const [kind, x, y, z, size, yaw] of kit.spots(asset) || []) {
        local.set(x, y, z).applyAxisAngle(UP, angle);
        // upright models keep their shape: their troughs sit on the ground of the model's own anchor
        mapPoint(at.set(px, py, pz));
        const s = landScale(px, pz), turn = -landAngle(px, pz), ax = at.x, ay = at.y, az = at.z;
        local.applyAxisAngle(UP, turn).multiplyScalar(s);
        plantList.push({ kind, x: ax + local.x, y: ay + local.y, z: az + local.z, size: size * s, yaw: yaw + angle + turn });
      }
    };
    for (const d of districts) addSpots(d.asset, d.x, 0, d.z, 0);
    for (const item of items) addSpots(item.asset, item.x, item.y, item.z, item.angle);
    for (const room of interiors) addSpots('quay-pavilion', room.x, 0, room.z, 0);
    // the living machines, civic landmarks and sky deck stand upright, placed like sysworld-experience.js places them
    for (const p of livingPlaces) addSpots(p.id, p.x, groundHeight(p.x, p.z), p.z, 0);
    for (const l of landmarkPlaces) addSpots(l.id, l.x, l.y < 0 ? l.y : groundHeight(l.x, l.z), l.z, l.angle || 0);
    addSpots('sky-deck', skyDeck.x, skyDeck.floor, skyDeck.z, 0);
    // hall interiors follow the land point by point (sysworld-lobby-render.js); the low tier never loads them
    const planted = new Set();
    if (quality !== 'low') for (const { asset, origin } of LOBBIES) {
      if (planted.has(asset)) continue;
      planted.add(asset);
      for (const [kind, x, y, z, size, yaw] of kit.spots(asset) || []) plantList.push(toWorld(origin[0] + x, y, origin[1] + z, size, yaw, kind));
    }

    api.fountains.push(...ground.fountains);
    // the living fountain's water is drawn by the island's water like every other
    for (const p of livingPlaces) if (p.id === 'kinetic-fountain') {
      const world = mapPoint(new THREE.Vector3(p.x, groundHeight(p.x, p.z), p.z));
      api.fountains.push({ kind: p.id, x: world.x, y: world.y, z: world.z, angle: -landAngle(p.x, p.z), scale: landScale(p.x, p.z) });
    }
    for (const b of ground.basins || []) if (!b.round) {
      const world = mapPoint(new THREE.Vector3(b.x, b.y, b.z));
      api.fountains.push({ kind: 'niche', x: world.x, y: world.y, z: world.z, angle: b.yaw - landAngle(b.x, b.z), scale: landScale(b.x, b.z) });
    }
    const catalog = new Map(manifest.assets.map(a => [a.id, a]));
    if (traffic) installIslandColliders(traffic, { catalog, ground: ground.colliders });
    api.colliders = islandSolids({ catalog, ground: ground.colliders });
    step(.7);

    // the meadow grows on the city's lawns too
    if (terrain) api.grass = ground.grassField({ heightAt: terrain.heightAt, maskAt: terrain.maskAt, normalAt: terrain.normalAt });
    if (ownPlants) {
      const { createPlants } = await import('./sysworld-plants.js');
      plants = await createPlants({ renderer, quality, reduced, load: file => fetchAs('island/plants/' + file, 'blob') });
      if (disposed) { plants.dispose(); return; }
      plants.setPhase(phase);
      plants.set(plantList);
      if (api.grass) plants.addGrass(api.grass);
      group.add(plants.group);
    }
    step(.75);

    for (const l of lampItems) {
      // the lantern hangs at the end of the arm, 2.0 m out and 6.0 m up
      mapPoint(at.set(l.x, l.y, l.z));
      const s = landScale(l.x, l.z), turn = -landAngle(l.x, l.z);
      lamps.push(new THREE.Vector3(2.0, 6.0, 0).applyAxisAngle(UP, turn).multiplyScalar(s).add(at));
    }
    const urns = URN_SPOTS.map(([x, y, z]) => {
      const d = districts.find(v => v.id === 'infra');
      mapPoint(at.set(d.x, 0, d.z));
      const s = landScale(d.x, d.z);
      return new THREE.Vector3(x, y, z).applyAxisAngle(UP, -landAngle(d.x, d.z)).multiplyScalar(s).add(at);
    });
    life = createIslandLife({ scene: group, gardens, urns, lamps, quality, reduced });
    life.setPhase(phase);
    life.settle();
    life.group.visible = tier !== 'low';
    // the merged draws first: shaders compile for what will really be drawn, while the arrival screen is up
    draws?.adopt(group);
    await Promise.all([shaders, compileObjects(renderer, scene, draws ? [group, draws.group] : group, { samples })]);
    if (disposed) return;
    scene.add(group);
    step(1);
    onReady?.();
  }

  // swNoCast also reaches the merged shadow casters (sysworld-draws.js).
  function silence(mesh) { mesh.castShadow = false; mesh.userData.swNoCast = true; }

  // Parts of a landmark never cast: its merged caster does.
  function mute(handle) {
    if (shown.get(handle) === handle.level && !(frame % 30 === 0)) return;
    shown.set(handle, handle.level);
    handle.group.traverse(n => { if (n.isMesh) silence(n); });
  }

  const api = {
    group, landmarks, plantList, colliders: [], districts, manifest: null, grass: null,
    ready,
    model,
    // Re-dresses a model of the older kits (living places, lobby interiors) in the island's materials.
    async dress(root, id, options) { await materialsReady; return dressModel(materials, root, id, options); },
    get kit() { return kit; },
    get materials() { return materials; },
    get ground() { return ground; },
    update(dt, elapsed, viewCamera) {
      if (disposed || !materials || !viewCamera) return;
      frame++;
      materials.update(dt, elapsed);
      ground?.update(dt, elapsed, viewCamera);
      for (const handle of handles) { handle.update(viewCamera, dt); mute(handle); }
      eye.setFromMatrixPosition(viewCamera.matrixWorld);
      const far = eye.y > HIGH + 17;
      for (const prop of props) {
        if (prop.id === 'quay-pavilion') { prop.update(viewCamera, dt); continue; }
        if (SMALL.has(prop.id)) prop.group.visible = !far && tier !== 'low';
        if (prop.group.visible) prop.update(viewCamera);
        if (NO_SHADOW.has(prop.id)) for (const mesh of prop.group.children) silence(mesh);
      }
      high = far;
      plants?.update(elapsed, viewCamera, sun);
      life?.update(dt);
    },
    // Geometry and textures keep the quality they were built with; the low tier drops the small props and the
    // swarms (petals, butterflies, fireflies, birds, steam, halos).
    setTier(value) { tier = value; if (life) life.group.visible = value !== 'low'; },
    setPhase(next) {
      phase = typeof next === 'string' ? PHASES[next] : next;
      sun.fromArray(phase.sun).normalize();
      materials?.setPhase(phase); ground?.setPhase(phase); plants?.setPhase(phase);
      life?.setPhase(phase);
    },
    // canal and wall fountains, in the format createWater takes (world metres); after `ready`
    fountains: [],
    // the memory archive's falls and pools, drawn by the water renderer
    async attachWater(water) {
      await ready;
      const d = districts.find(x => x.id === 'memory');
      const loaded = await kit.load(d.asset, 0);
      loaded.root.position.set(d.x, 0, d.z);
      water.attachModel?.(loaded.root, kit.spots(d.asset));
    },
    // still pictures: lamps and levels at their final state
    settle() { life?.settle(); },
    setActivity(district, value) {
      const d = districts.find(x => x.id === district);
      if (!d) return;
      activity.set(district, value);
      materials?.setActivity(d.asset, value);
    },
    setWet(value) { wet = value; ground?.setWet(value); },
    supports: walkHeight,
    // The district under the pointer: {district, distance} or null. `raycaster` is in world space.
    pick(raycaster) {
      const hit = pickColumns(raycaster.ray, targets);
      return hit && { district: hit.target.district, distance: hit.distance };
    },
    stats() {
      return {
        tier, high, wet, lamps: lamps.length, plants: plantList.length, activity: Object.fromEntries(activity),
        levels: Object.fromEntries(handles.map(h => [h.id, h.level])),
        ground: ground?.stats(), kit: kit?.stats(), materials: materials?.stats(),
      };
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      life?.dispose(); plants?.dispose(); ground?.dispose();
      for (const h of [...handles, ...props]) h.dispose();
      for (const item of owned) item.dispose();
      kit?.dispose(); materials?.dispose();
      group.removeFromParent();
    },
  };
  signal?.addEventListener('abort', () => api.dispose(), { once: true });
  build().then(settled.resolve, settled.reject);
  return api;
}
