import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { createCityLife } from './sysworld-life.js';
import { createMemoryHologram } from './sysworld-hologram.js';
import { createDrones } from './sysworld-drones.js';
import { createExperience } from './sysworld-experience.js';
import { createNature } from './sysworld-nature.js';
import { createMarkers } from './sysworld-nature-markers.js';
import { HOME, INTRO, STREET_FOV, TOUR, TOUR_SECONDS, homeView, keepAbove } from './sysworld-shots.js';
import { waterEmitters } from './sysworld-waterways.js';
import { interiors, groundHeight, daylight } from './sysworld-exploration.js';
import { springStep, hopStep, HOP_SPEED } from './sysworld-footing.js';
import { createCompanion } from './sysworld-companion.js';
import { createContactShadows } from './sysworld-contact.js';
import {createTraffic,fixedSteps} from './sysworld-traffic.js';
import {installCityColliders,kitCatalog} from './sysworld-colliders.js';
import { createCityDraws } from './sysworld-draws.js';
import { createLobbyRender } from './sysworld-lobby-render.js';
import { createHarbour } from './sysworld-harbour.js';
import { createGulls } from './sysworld-gulls.js';
import { createSealife } from './sysworld-sealife.js';
import { createSoundFrame } from './sysworld-sound-frame.js';
import { mapPoint, unmapPoint } from './sysworld-land.js';
import { installLand, markUpright, shapeModel } from './sysworld-land-view.js';
import { createViewRig } from './sysworld-view.js';
import { createIslandCity } from './sysworld-island-city.js';
import { compileObjects } from './sysworld-compile.js';
import { districts, cityItems } from './sysworld-island-city-layout.js';
import { createStops, screenRect } from './sysworld-stops.js';
import { createVisit } from './sysworld-visit.js';
import { createBoat } from './sysworld-boat.js';
import { createBoatSpray } from './sysworld-boat-spray.js';
import { createIsleProps } from './sysworld-isle-props.js';
import { createTerminalStands } from './sysworld-terminal-stands.js';
import { createArcadeHall } from './sysworld-arcade-hall.js';
import { createBooth } from './sysworld-booth.js';
import { ISLES } from './sysworld-isles.js';
export { createCityAmbience } from './sysworld-audio.js';

// Metres, Y up. Stable district anchors shared with the accessible map (sysworld-island-city-layout.js).
export { districts };
const tiers = { low: { lod: 2, dpr: 1 }, medium: { lod: 1, dpr: 1.25 }, high: { lod: 0, dpr: 1.5 }, ultra: { lod: 0, dpr: 2 } };
// Automatic quality: GPU milliseconds where they can be measured, else the frame time. Down fast, up slowly.
const AUTO = { order: ['low', 'medium', 'high'], gpu: [13, 5.5], frame: [.028, .0172], down: [90, 5], up: [600, 30] };
// Craft and gulls live on the world sea: their models get their own world-space materials.
const WORLD_DESIGNS = new Set(['gull']);
// The furniture, lamps and masts that stand in the city, as placements.
export const placements = cityItems().items.map(i => ({ asset: i.asset, x: i.x, z: i.z, y: i.y, angle: i.angle, scale: [1, 1, 1] }));
// Which kit a design comes from: v3 wins where both ship an id.
export function kitFor(id, v3Catalog) { return v3Catalog?.has(id) ? 'v3' : 'v1'; }
// Walking levels the view (phase 6): the pitch eases towards level with this time constant unless the user steered it
// within STEER_HOLD seconds; entering a lobby levels it at once.
export const PITCH_TAU = 1.5, STEER_HOLD = .8;
export function easePitch(pitch, dt, tau = PITCH_TAU) { return dt > 0 && tau > 0 && Number.isFinite(pitch) ? pitch * Math.exp(-dt / tau) : pitch; }
// How long the arrival screen waits for the gardens, counted from the moment the city stands. On a slow line the city is
// then revealed without them and they follow.
export const GARDEN_PATIENCE_MS = 20000;
// The longest the arrival screen waits for the graphics card to finish the first picture.
const FIRST_LIGHT_MS = 6000;
// The islands' models load once the camera or the boat comes this near one, or this long after the first picture.
const ISLES_NEAR = 260, ISLES_AFTER = 8;
// Keys while a screen or the booth holds the view: the walk on an island stands still.
const NO_KEYS = new Set();
export async function createCity(host, options) {
  let disposed = false, visible = true, mode = 'orbit', quality = options.quality || 'auto';
  let stills = null, veil = null, veilTimer = 0;   // the arrival picture; dispose() may run before it is ever shown
  let tier = quality === 'auto' ? 'high' : quality, generation = 0, flight = null;
  let frames = 0, measured = 0, sampleFrames = 0, lastQualityChange = 0, loadBytes = 0;
  let tourTime = 0, tourIndex = 0, selected = null, reduced = options.reducedMotion;
  let width = 1, height = 1, failed = false, observer = null, life = null, companion = null, city = null;
  // The world visit, the things on the water and at the quay, and whether the view is carried in world metres.
  let visit = null, boat = null, spray = null, isleProps = null, stands = null, arcadeHall = null, booth = null;
  let visitPose = null, posed = false, islesStarted = false, firstPicture = 0, pacing = 0;
  const stops = createStops();
  const abort = new AbortController(), requests = new Set(), cache = new Map();
  const geoSet = new Set(), keys = new Set(), cleanup = [];
  installLand(THREE);   // before the first shader compiles: every built-in material maps plan space to the island
  const tessellation = { before: 0, after: 0 };
  const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: false, powerPreference: 'high-performance' });
  renderer.info.autoReset = false;
  // the status query blocks until a program has linked; link failures still surface as GL errors
  renderer.debug.checkShaderErrors = false;
  const canvas = renderer.domElement;
  canvas.className = 'sysworld-gl'; canvas.tabIndex = 0;
  canvas.setAttribute('aria-label', options.label);
  host.append(canvas);
  const scene = new THREE.Scene();
  // `camera` is the plan-space camera of the simulation; `view` is what gets rendered (sysworld-view.js).
  const camera = new THREE.PerspectiveCamera(HOME.fov, 1, .15, 9000);
  const rig = createViewRig(camera), view = rig.camera;
  const homeLook = new THREE.Vector3(), homeFrom = new THREE.Vector3();
  const homeAt = () => homeView(camera.aspect, homeFrom, homeLook).clone();
  let dolly = null;
  homeView(16 / 9, view.position, homeLook); view.lookAt(homeLook); rig.toPlan();
  const traffic=createTraffic(),visitor=traffic.register('visitor',{circles:[{x:0,z:0,r:.38}],minY:-.4,maxY:.4,reach:.38},camera.position,100);
  const controls = new OrbitControls(view, canvas);
  controls.target.copy(homeLook); controls.enableDamping = true; controls.dampingFactor = .085;
  controls.minDistance = 14; controls.maxDistance = 520; controls.maxPolarAngle = Math.PI * .495;
  controls.update();
  // The arrival screen's progress: each stage reports how far it is and counts by the time it takes.
  const SHARE = { ground: .34, city: .3, gardens: .32, life: .04 }, reached = { ground: 0, city: 0, gardens: 0, life: 0 };
  let step = '';
  const progress = (stage, part) => {
    if (part <= reached[stage]) return;
    reached[stage] = Math.min(1, part);
    // the gardens and the residents load side by side; the shown step only moves on
    const now = reached.life && reached.gardens === 1 ? 'residents' : reached.gardens ? 'gardens' : reached.city ? 'city' : reached.ground < .8 ? 'terrain' : 'sea';
    if (now !== step) options.onStep?.(step = now);
    options.onProgress?.(Object.keys(SHARE).reduce((sum, key) => sum + SHARE[key] * reached[key], 0), 1);
  };
  // Sky, terrain, sea, sun, post chain, weather, running water and planting (sysworld-nature.js).
  const nature = createNature({ renderer, scene, resourceURL: options.resourceURL, quality: tier, reduced: !!reduced, signal: abort.signal,
    onThunder: delay => options.onThunder?.(delay), onProgress: (stage, part) => progress(stage === 'gardens' ? 'gardens' : 'ground', part) });
  const world = new THREE.Group();
  scene.add(world);
  // static and moving meshes are merged into few draws (sysworld-draws.js)
  const draws = createCityDraws(scene, { compile: true });
  scene.onBeforeRender = draws.prepare;
  // Enterable lobbies: interiors load on approach, hide each building's `lobby` stand-in and own the `city.pane` glass.
  const lobbyRender = createLobbyRender({ group: world, doors: () => experience?.lobbies,
    load: (id, lod) => model(id, lod, 'v3') });
  const contact = createContactShadows(scene);
  const memoryDistrict = districts.find(d => d.id === 'memory');
  const hologram = createMemoryHologram(scene, memoryDistrict, { roof: 21, label: options.memoryLabel });
  const drones = createDrones(scene,{traffic});
  let moodKey = '', environment = null, roofs = [], soundFrame = null;
  let experience=null;
  const markers = createMarkers(world, districts), districtState = {};
  const v = new THREE.Vector3(), ray = new THREE.Raycaster(), pointer = new THREE.Vector2();
  options.signal?.addEventListener('abort', dispose, { once: true });
  let manifest;
  try {
    if (options.signal?.aborted) throw Error('Disposed');
    const manifestResponse = await fetch(options.assetURL('manifest.json'), { signal: abort.signal });
    if (!manifestResponse.ok) throw Error('City manifest unavailable');
    manifest = await manifestResponse.json();
  } catch (error) { dispose(); throw error; }
  const catalog = new Map(manifest.assets.map(a => [a.id, a]));
  // Kit v3 is optional until its designs ship: an absent or empty manifest leaves the catalog empty.
  const catalog3 = new Map();
  try {
    const response = await fetch(options.resourceURL('/3d/system-world/v3/manifest.json'), { signal: abort.signal });
    const kit = response.ok ? await response.json() : null;
    if (kit?.schema_version === 3 && Array.isArray(kit.assets)) for (const a of kit.assets) catalog3.set(a.id, a);
  } catch (error) { if (abort.signal.aborted) { dispose(); throw error; } }
  installCityColliders(traffic,kitCatalog(catalog,catalog3),districts);
  try { resize(); await Promise.race([nature.built, nature.ready]); } catch (error) { dispose(); throw error; }
  // Landmarks, ground, furniture, lamps, boats and the small life (sysworld-island-city.js).
  city = createIslandCity({ renderer, scene, resourceURL: options.resourceURL, quality: tier, reduced: !!reduced,
    signal: abort.signal, traffic, land: nature.terrain, ownPlants: false, samples: tier === 'low' ? 2 : 4, draws, onProgress: part => progress('city', part) });
  city.ready.catch(() => {});
  // The first picture of the island: sky, sea and terrain, shown while the city still loads.
  try { await nature.ready; } catch (error) { dispose(); throw error; }
  nature.update(0, 0, view); nature.render(scene, view, 0);
  try { await city.ready; } catch (error) { dispose(); throw error; }
  // The planting runs beside the residents. A failure only leaves the island without its gardens.
  const planted = plant().catch(error => { if (!disposed) console.warn('sysworld: gardens failed to load', error); })
    .then(() => { if (!disposed) progress('gardens', 1); });
  let patienceTimer = 0;
  const patience = new Promise(resolve => {
    const release = () => { clearTimeout(patienceTimer); resolve(); };
    patienceTimer = setTimeout(release, GARDEN_PATIENCE_MS);
    abort.signal.addEventListener('abort', release, { once: true });
    if (abort.signal.aborted) release();
  });
  // Upright plan-space copies for what stands in the city; world copies for craft and islands.
  const standing = async (id, lod) => { const { root } = await city.kit.load(id, lod); markUpright(root); return root; };
  const sound = (kind, x, y, z, id) => options.onSound?.(kind, x, y, z, id);
  // Before the visit: the boat keeps clear of the harbour craft.
  const harbour = createHarbour({ group: world, load: islandBoat, seaHeight: nature.seaHeight });
  const still = () => !!reduced;
  visit = createVisit({ rig, ground: nature.ground, sea: nature.seaHeight, circles: () => harbour.circles(), reduced: still,
    addStop: stops.add, onChange: value => options.onVisit?.(value), onSound: sound });
  boat = createBoat({ group: world, load: islandBoat });
  // the sky is rebuilt with a change of quality: the spray reads it when it needs it
  spray = createBoatSpray({ uniforms: nature.seaLight, get sky() { return nature.sky; } }); scene.add(spray.mesh);
  isleProps = createIsleProps({ group: world, load: islandBoat, addStop: stops.add, discover: id => experience.discover(id), onSound: sound, reduced: still,
    onStory: story => options.onStory?.(story), onScope: view => options.onScope?.(view), sea: nature.seaHeight });
  visit.useSeats(isleProps.view);
  stands = createTerminalStands({ group: world, load: standing, loadWorld: islandBoat, ground: (x, z) => nature.ground(x, z), addStop: stops.add, traffic, onSound: sound });
  arcadeHall = createArcadeHall({ group: world, load: standing, addStop: stops.add, traffic, onSound: sound, reduced: still });
  booth = createBooth({ group: world, load: standing, addStop: stops.add, traffic, onSound: sound, reduced: still });
  experience=createExperience(scene,{
    island:city,stops,visit,boothDoor:()=>booth.door(),onScreen:value=>options.onScreen?.(value),onStop:value=>options.onStop?.(value),
    onHold:()=>{keys.clear();if(document.pointerLockElement===canvas)document.exitPointerLock();},
    shadows:contact,
    camera,districts,tier,traffic,kit3:catalog3,shape:root=>shapeModel(root,geoSet,tessellation),reduced:()=>reduced,active:()=>visible&&!failed&&mode!=='map'&&!reduced&&!options.replaying?.(),
    assetURL:file=>options.resourceURL('/3d/system-world/v2/'+file),
    clear:(from,to)=>traffic.clear(visitor,{...from,heading:0},{...to,heading:0},false),onFlight:state=>options.onFlight?.(state),
    onInteraction:options.onInteraction,onScope:state=>options.onScope?.(state),onDiscover:options.onDiscover,onSound:options.onSound,onGait:options.onGait,onTerminal:options.onTerminal,onSociety:options.onSociety,
    onEnvironment:indoor=>{nature.setIndoor(indoor);options.onEnvironment?.(indoor);},
    onError:options.onError,onReady:()=>{nature.light?.invalidate();},
  });
  const kits = {
    v1: { catalog, url: file => options.assetURL(file), loader: () => new GLTFLoader() },
    v3: { catalog: catalog3, url: file => options.resourceURL('/3d/system-world/v3/' + file), loader: () => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder) },
  };
  // Harbour craft and gulls load after the first display.
  const lifeLoad = (id, lod) => catalog3.has(id) ? model(id, lod, 'v3') : Promise.reject(Error('Kit v3 design missing: ' + id));
  const gulls = createGulls({ group: world, load: lifeLoad });
  // Sea life: plain GLBs from the System World, chat and abyss kits, loaded after first display (outside the byte accounting); a failed load leaves the sea empty.
  const seaLoader = new GLTFLoader(), sealife = createSealife({ group: world, water: nature.seaLight, wake: nature.wake.uniforms, load: (folder, file) => seaLoader.loadAsync(options.resourceURL('/3d/' + folder + file)).then(gltf => gltf.scene) });
  // The harbour craft come from the island's own kit, on the city's materials.
  async function islandBoat(id, lod) { return (await city.kit.load(id, lod, { world: true })).root; }
  async function model(id, lod, kit = 'v1') {
    const key = kit + ':' + id + ':' + lod, offshore = WORLD_DESIGNS.has(id);
    // The island kit wins for any design it has: its own materials, no dress.
    if (!offshore && city?.kit && city.manifest?.assets.some(a => a.id === id)) {
      if (!cache.has(key)) cache.set(key, city.model(id, lod).then(({ root }) => { root.traverse(n => { if (n.isMesh) lobbyRender.adopt(n); }); return root; })
        .catch(e => { cache.delete(key); throw e; }));
      return cache.get(key);
    }
    if (!cache.has(key)) cache.set(key, (async () => {
      const kitSource = kits[kit], item = kitSource.catalog.get(id)?.lods.find(l => l.level === lod);
      if (!item || !/^[a-z0-9-]+\.lod[0-2]\.glb$/.test(item.file)) throw Error('Invalid city asset');
      const controller = new AbortController(); requests.add(controller);
      const timer = setTimeout(() => controller.abort(), 15000);
      try {
        const response = await fetch(kitSource.url(item.file), { signal: controller.signal });
        if (!response.ok) throw Error('City asset unavailable');
        const bytes = await response.arrayBuffer();
        if (disposed) throw Error('Disposed');
        if (kit === 'v3') await MeshoptDecoder.ready;
        const gltf = await kitSource.loader().parseAsync(bytes, '');
        if (disposed) { gltf.scene.traverse(n => { if(n.isMesh) { n.geometry.dispose(); n.material.dispose(); } }); throw Error('Disposed'); }
        loadBytes += bytes.byteLength;
        gltf.scene.traverse(n => {
          if (!n.isMesh) return;
          geoSet.add(n.geometry); n.castShadow = true; n.receiveShadow = true;
          // lobby panes (city.pane) take their own glass before the island dress
          lobbyRender.adopt(n);
        });
        // older kits wear the island materials; gulls fly in world space
        if (offshore) for (const m of dressWorld(gltf.scene)) m.defines = { ...m.defines, SW_WORLD: '' };
        else {
          await city.dress(gltf.scene, id, { upright: false });
          shapeModel(gltf.scene, geoSet, tessellation);
          if (districts.some(d => d.asset === id)) markUpright(gltf.scene);
        }
        return gltf.scene;
      } finally { clearTimeout(timer); requests.delete(controller); }
    })().catch(e => { cache.delete(key); throw e; }));
    return cache.get(key);
  }
  function dressWorld(root) {
    const found = new Set();
    root.traverse(n => { if (n.isMesh) for (const m of [].concat(n.material)) found.add(m); });
    return found;
  }
  // Loads what depends on the tier: the drone model. The city, its levels and the residents follow setTier.
  // `first`: the caller reports the city as ready, once everything in it can be drawn.
  async function rebuild(first = false) {
    const token = ++generation, lod = tiers[tier].lod, kit = kitFor('service-drone', catalog3);
    try {
      const drone = await model('service-drone', lod, kit);
      if (disposed || token !== generation) return;
      drones.setTemplate(drone);
      life?.attachLandmarks(city.landmarks);
      // the orbit camera stays above the landmarks' roofs
      roofs = city.districts.map(d => {
        const at = mapPoint(new THREE.Vector3(d.x, 0, d.z));
        return { x: at.x, z: at.z, radius: d.radius * .8, top: at.y + d.height + 3 };
      });
      nature.light?.invalidate(); if (!first) options.onReady?.();
      return true;
    } catch (e) { if (!disposed && token === generation) options.onError?.(e); }
  }
  function resize() {
    if (disposed) return;
    width = Math.max(1, host.clientWidth); height = Math.max(1, host.clientHeight);
    const dpr = Math.min(devicePixelRatio || 1, tiers[tier].dpr, Math.sqrt(3840 * 2160 / (width * height)));
    renderer.setPixelRatio(dpr); renderer.setSize(width, height, false); nature.resize(width, height, dpr);
    camera.aspect = width / height; camera.updateProjectionMatrix(); rig.lens(view.near);
    hologram.setPointScale(height * dpr);
  }
  function setQuality(value) {
    quality = value in tiers || value === 'auto' ? value : 'auto';
    tier = quality === 'auto' ? 'high' : quality;
    applyTier(); return rebuild();
  }
  function applyTier() {
    void nature.setTier(tier); city?.setTier(tier); lobbyRender.setTier(tier); harbour.setTier(tier); gulls.setTier(tier); sealife.setTier(tier); experience.setTier(tier); drones.setTier(tier);
    boat.setTier(tier); isleProps.setTier(tier); stands.setTier(tier); arcadeHall.setTier(tier); booth.setTier(tier);
    resize(); options.onQuality?.(quality, tier);
  }
  const free = (a, b) => traffic.clear(visitor, { ...a, heading: 0 }, { ...b, heading: 0 }, false);
  // A straight world segment as the colliders see it: short plan chords.
  function worldClear(from, to) {
    const steps = Math.max(1, Math.ceil(from.distanceTo(to) / 4)), a = unmapPoint(from.clone()), b = new THREE.Vector3();
    for (let i = 1; i <= steps; i++) {
      unmapPoint(b.lerpVectors(from, to, i / steps));
      if (!free(a, b)) return false;
      a.copy(b);
    }
    return true;
  }
  // Blocked straight line: the plan-space planner finds a way out from under roofs and up, the rest is over the top.
  function detour(start, end) {
    const altitude = Math.max(camera.position.y, 110), nodes = [camera.position.clone()], previous = [-1], queue = [0];
    let exit = -1;
    for (const radius of [3, 8, 16]) for (let i = 0; i < 8; i++) nodes.push(new THREE.Vector3(nodes[0].x + Math.cos(i * Math.PI / 4) * radius, nodes[0].y, nodes[0].z + Math.sin(i * Math.PI / 4) * radius));
    for (const r of interiors) if (Math.hypot(nodes[0].x - r.x, nodes[0].z - r.z) < 24) for (const z of [r.z, r.doorZ - r.front * 2, r.doorZ + r.front * 3]) nodes.push(new THREE.Vector3(r.x, nodes[0].y, z));
    while (queue.length) {
      const current = queue.shift(), p = nodes[current], above = new THREE.Vector3(p.x, altitude, p.z);
      if (free(p, above)) { exit = current; break; }
      for (let i = 1; i < nodes.length; i++) if (previous[i] === undefined && p.distanceTo(nodes[i]) <= 20 && free(p, nodes[i])) { previous[i] = current; queue.push(i); }
    }
    if (exit < 0) return null;
    const plan = [new THREE.Vector3(nodes[exit].x, altitude, nodes[exit].z)];
    for (let i = exit; i >= 0; i = previous[i]) plan.unshift(nodes[i]);
    const points = [start];
    for (let i = 1; i < plan.length; i++) {
      const steps = Math.max(1, Math.ceil(plan[i - 1].distanceTo(plan[i]) / 4));
      for (let j = 1; j <= steps; j++) points.push(mapPoint(new THREE.Vector3().lerpVectors(plan[i - 1], plan[i], j / steps)));
    }
    const over = end.clone(); over.y = Math.max(end.y, points[points.length - 1].y);
    if (!worldClear(over, end)) return null;
    points.push(over, end);
    return points;
  }
  // position and target are world points.
  function flyTo(position, target) {
    flight = null; rig.cut();
    const end = position.clone(), planEnd = unmapPoint(position.clone());
    const safe = traffic.findFree(visitor, planEnd); if (!safe) return;
    if (Math.hypot(safe.x - planEnd.x, safe.y - planEnd.y, safe.z - planEnd.z) > .01) mapPoint(safe, end);
    if (reduced) { crossFade(); view.position.copy(end); controls.target.copy(target); view.lookAt(target); controls.update(); rig.toPlan(); Object.assign(visitor, safe); return; }
    const start = view.position.clone();
    const points = worldClear(start, end) ? [start, end] : detour(start, end);
    if (!points) return;
    const lengths = [0];
    for (let i = 1; i < points.length; i++) lengths.push(lengths[i - 1] + points[i - 1].distanceTo(points[i]));
    // The look-at point starts where the view already looks, so the first frame does not turn.
    const reach = Math.max(20, controls.target.distanceTo(start));
    const targetStart = view.getWorldDirection(new THREE.Vector3()).multiplyScalar(reach).add(start);
    // From an island or the sea the way home is long: more time the longer the path.
    const base = points.length === 2 ? 1.6 : 3.2, away = Math.hypot(start.x, start.z) > 170;
    flight = { points, lengths, targetStart, end, target: target.clone(), time: 0,
      duration: away ? Math.max(base, Math.min(5, lengths[lengths.length - 1] / 110)) : base };
  }
  function settleCamera(){traffic.relocate(visitor,camera.position);camera.position.set(visitor.x,visitor.y,visitor.z);}
  function focus(id) {
    const d = districts.find(d => d.id === id); if (!d) return;
    selected = id; markers.select(id, !reduced); markers.hover(hovered);
    if (mode === 'street') {
      drop(); options.onCut?.(); camera.position.set(d.x, 2.4 + groundHeight(d.x, d.z + d.radius + 7), d.z + d.radius + 7); camera.lookAt(d.x, d.height * .4, d.z);
      settleCamera();
    } else {
      const shot = TOUR.find(s => s.id === id);
      setLens(shot.fov);
      flyTo(new THREE.Vector3(...shot.position), new THREE.Vector3(...shot.target));
    }
  }
  // Ends rides, held views and the visit before the camera is placed somewhere; true when the view was away.
  function drop() {
    const away = posed;
    experience.endRide(); visitPose = null; posed = false;
    return away;
  }
  function lockPointer() { if (mode === 'street') return canvas.requestPointerLock(); }
  function setMode(value) {
    const before = mode, away = drop();
    experience.society.suspend();
    keys.clear(); flight = null; hop.vy = 0; mode = value; dolly = null; setLens(mode === 'street' ? STREET_FOV : HOME.fov); controls.enabled = mode === 'orbit' || mode === 'tour';
    visitor.minY=mode==='street'?-2.3:-.4;visitor.ignore=visitor.follow=null;
    visitor.circles[0].r=visitor.reach=mode==='street'?.24:.38;
    if (document.pointerLockElement === canvas) document.exitPointerLock();
    if (mode === 'street') {
      options.onCut?.(); clearHover(); camera.position.set(18, 2.4 + groundHeight(18, 57), 57); camera.lookAt(0, 26, -12);
      settleCamera();
      if (before !== 'street' || away) { if (reduced) rig.cut(); else rig.glide(); }
    } else if (mode !== 'map') {
      settleCamera();
      flyTo(homeAt(), homeLook);
    }
    tourTime = 0; tourIndex = 0; options.onMode?.(mode);
  }
  function setLens(fov) { if (camera.fov !== fov) { camera.fov = fov; camera.updateProjectionMatrix(); rig.lens(view.near); } }
  // Reduced motion shows stills that cross-fade instead of flying: the old picture lies over the canvas and fades out.
  function dropVeil() { clearTimeout(veilTimer); veil?.remove(); veil = null; }
  function crossFade() {
    dropVeil();
    // before the first picture there is nothing to fade from
    if (disposed || failed || !frames || !canvas.parentNode || !nature.render(scene, view, 0)) return;
    veil = document.createElement('canvas'); veil.width = canvas.width; veil.height = canvas.height;
    veil.getContext('2d').drawImage(canvas, 0, 0);
    veil.setAttribute('aria-hidden', 'true');
    veil.style.cssText = 'position:absolute;left:' + canvas.offsetLeft + 'px;top:' + canvas.offsetTop + 'px;width:' + canvas.clientWidth + 'px;height:' + canvas.clientHeight + 'px;pointer-events:none;transition:opacity 1.2s linear';
    canvas.after(veil);
    const fading = veil;
    requestAnimationFrame(() => requestAnimationFrame(() => { fading.style.opacity = '0'; }));
    veilTimer = setTimeout(dropVeil, 1500);
  }
  function placeStill(position, target) { view.position.copy(position); controls.target.copy(target); view.lookAt(controls.target); rig.toPlan(); settleCamera(); }
  // The first picture costs far more than those after it (uploads, the programs of the passes). It is drawn behind the
  // arrival screen from where the opening begins, and the screen waits until the graphics card is done with it.
  async function firstLight() {
    const from = view.position.clone(), facing = view.quaternion.clone(), gl = renderer.getContext();
    view.position.set(...INTRO.positions[0]); view.lookAt(...INTRO.targets[0]); view.updateMatrixWorld();
    nature.update(0, 0, view); light();
    nature.render(scene, view, 0);
    view.position.copy(from); view.quaternion.copy(facing); view.updateMatrixWorld();
    const done = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0), until = performance.now() + FIRST_LIGHT_MS;
    gl.flush();
    while (done && !disposed && performance.now() < until && gl.getSyncParameter(done, gl.SYNC_STATUS) !== gl.SIGNALED) await new Promise(next => setTimeout(next, 12));
    if (done) gl.deleteSync(done);
  }
  // The opening without flight: the reef, the beach, the harbour and the home view, each held for a moment.
  const STILL_SECONDS = 2.3;
  function showStill(index) {
    const last = index >= INTRO.positions.length - 1;
    if (index > 0) crossFade();
    if (last) { placeStill(homeAt(), homeLook); stills = null; options.onArrival?.(false); return; }
    placeStill(v.set(...INTRO.positions[index]), new THREE.Vector3(...INTRO.targets[index]));
    stills = { index, time: 0 };
  }
  // Any input ends the flight or the tour where it is.
  const cancelTour = () => {
    if (flight?.curve) options.onArrival?.(false);
    if (stills) { stills = null; dropVeil(); placeStill(homeAt(), homeLook); options.onArrival?.(false); }
    flight = null; dolly = null;
    if (mode === 'tour') { mode = 'orbit'; options.onMode?.(mode); }
  };
  controls.addEventListener('start', cancelTour);
  // Whatever the visitor looks through right now: a telescope of the city or the one on the island.
  const zoomBy = delta => experience.zoom(delta) || visit.zoom(delta);
  function listen(node, event, fn, config) { node.addEventListener(event, fn, config); cleanup.push(() => node.removeEventListener(event, fn, config)); }
  let down = null, dragging = false;
  const euler = new THREE.Euler(0, 0, 0, 'YXZ');
  let steeredAt = -Infinity, lastLobby = null;
  function levelView(dt) { euler.setFromQuaternion(camera.quaternion); euler.x = dt === Infinity ? 0 : easePitch(euler.x, dt); camera.quaternion.setFromEuler(euler); }
  function look(dx, dy) {
    if (experience.held()) return;
    if (visit.active()) { visit.look(dx, dy); return; }
    steeredAt = performance.now();
    const k = .0025 * camera.fov / 43;
    euler.setFromQuaternion(camera.quaternion); euler.y -= dx * k; euler.x = THREE.MathUtils.clamp(euler.x - dy * k, -1.35, 1.35);
    camera.quaternion.setFromEuler(euler);
  }
  listen(canvas, 'pointerdown', e => { canvas.focus({ preventScroll: true }); cancelTour(); down = [e.clientX, e.clientY]; dragging = false; if (mode === 'street' && document.pointerLockElement !== canvas) canvas.setPointerCapture(e.pointerId); });
  let hovered = null, hoverAt = -1e9;
  function setHover(id) {
    if (id === hovered) return; hovered = id; canvas.style.cursor = id ? 'pointer' : '';
    markers.hover(id);
    options.onHover?.(id);
  }
  function clearHover() { setHover(null); }
  function hover(e) {
    if (mode === 'street' || mode === 'map' || down || e.timeStamp - hoverAt < 80) return;
    hoverAt = e.timeStamp; const rect = canvas.getBoundingClientRect();
    pointer.set((e.clientX - rect.left) / rect.width * 2 - 1, 1 - (e.clientY - rect.top) / rect.height * 2);
    ray.setFromCamera(pointer, view);
    setHover(city.pick(ray)?.district || null);
  }
  listen(canvas, 'pointerleave', clearHover);
  listen(canvas, 'pointermove', e => {
    if (mode === 'street' && (document.pointerLockElement === canvas || down)) look(e.movementX, e.movementY);
    hover(e);
    if (down && Math.hypot(e.clientX-down[0],e.clientY-down[1]) > 5) dragging = true;
  });
  listen(canvas, 'pointerup', e => {
    if (down && !dragging && mode !== 'street') {
      const rect = canvas.getBoundingClientRect(); pointer.set((e.clientX-rect.left)/rect.width*2-1,1-(e.clientY-rect.top)/rect.height*2);
      ray.setFromCamera(pointer, view); const hit = city.pick(ray);
      if (hit) options.onSelect?.(hit.district);
    }
    // A click while walking takes the mouse back for looking around (Escape or a panel had freed it).
    if (down && !dragging && mode === 'street' && e.pointerType === 'mouse' && !experience.held() && document.pointerLockElement !== canvas) lockPointer()?.catch?.(() => {});
    down = null;
  });
  listen(canvas, 'pointercancel', () => { down = null; keys.clear(); });
  listen(canvas, 'keydown', e => {
    if ((flight || stills) && mode !== 'street') cancelTour();
    // Escape steps back from a telescope, a screen, the booth or the visit; else it leaves for the overview.
    if (e.key === 'Escape') { if (experience.scoping()) experience.endRide(); else if (!experience.stepBack()) setMode('orbit'); e.preventDefault(); return; }
    if (mode === 'street' && e.code === 'KeyV' && !e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey && visit.active()) { visit.toggleView(); e.preventDefault(); return; }
    if (mode === 'street' && ['+', '=', '-'].includes(e.key) && zoomBy(e.key === '-' ? 240 : -240)) { e.preventDefault(); return; }
    if(mode==='street'&&e.code==='KeyE'&&!e.repeat){experience.interact();e.preventDefault();return;}
    if (mode === 'street' && ['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ShiftLeft'].includes(e.code)) {
      keys.add(e.code); e.preventDefault(); e.stopPropagation();
    }
    // Hover pack: Space climbs and C descends; shortcuts such as Ctrl+C keep their meaning.
    if (mode === 'street' && ['Space','KeyC'].includes(e.code) && !e.ctrlKey && !e.metaKey && !e.altKey) {
      keys.add(e.code); e.preventDefault(); e.stopPropagation();
      // Walking the street, the same Space hops once per press; key repeat does not chain jumps.
      if (e.code === 'Space' && !e.repeat) startHop();
    }
  });
  listen(canvas, 'keyup', e => keys.delete(e.code));
  listen(canvas, 'wheel', e => { if (flight || stills) cancelTour(); if (mode === 'street' && zoomBy(e.deltaY)) e.preventDefault(); }, { passive: false });
  listen(canvas, 'blur', () => keys.clear());
  listen(window, 'blur', () => { keys.clear(); down = null; });
  listen(canvas, 'webglcontextlost', e => { e.preventDefault(); failed = true; keys.clear(); options.onContextLost?.(); });
  observer = new ResizeObserver(resize); observer.observe(host);
  // The visitor's eye follows the ground with the residents' critically damped spring.
  const eye = { y: NaN, v: 0 };
  // Street hop: Space jumps while walking. Not offered on a ride, on the hover pack or under
  // reduced motion (rides are instant there as well); the arc runs on the same fixed step.
  const hop = { vy: 0, y: NaN };
  function startHop() {
    if (mode !== 'street' || reduced || hop.vy !== 0 || experience.hovering() || experience.isRiding()) return;
    const stand = 2.4 + experience.floor(camera.position.x, camera.position.z);
    if (camera.position.y > stand + .05) return; // still easing down onto the floor
    hop.vy = HOP_SPEED; hop.y = camera.position.y;
  }
  function move(dt) {
    if (visit.active()) { hop.vy = 0; eye.y = NaN; return; }
    const speed = (keys.has('ShiftLeft') ? 25 : 11) * dt;
    let forward = Number(keys.has('KeyW') || keys.has('ArrowUp')) - Number(keys.has('KeyS') || keys.has('ArrowDown'));
    let right = Number(keys.has('KeyD') || keys.has('ArrowRight')) - Number(keys.has('KeyA') || keys.has('ArrowLeft'));
    // A hover-pack flight runs even without a key held, so the velocity can ease out.
    if (experience.hovering()) { experience.fly(dt, { forward, right, up: Number(keys.has('Space')) - Number(keys.has('KeyC')), boost: keys.has('ShiftLeft') }); eye.y = NaN; return; }
    if (forward || right) {
      if (experience.walkRide(forward, dt, right)) return;
      const scale = speed / Math.hypot(forward, right);
      camera.getWorldDirection(v); v.y = 0; v.normalize();
      const dx = (v.x * forward - v.z * right) * scale, dz = (v.z * forward + v.x * right) * scale;
      const allowed = (x,z)=>experience.move(x,z,camera.position)&&traffic.clear(visitor,visitor,{x,y:2.4+experience.floor(x,z),z,heading:0});
      if (allowed(camera.position.x + dx, camera.position.z)) camera.position.x += dx;
      if (allowed(camera.position.x, camera.position.z + dz)) camera.position.z += dz;
      if (performance.now() - steeredAt > STEER_HOLD * 1000) levelView(reduced ? Infinity : dt);
    }
    if (experience.isRiding()) { eye.y = NaN; return; }
    // The hop owns the height while airborne; landing hands the floor back to the spring.
    if (hop.vy !== 0) {
      // Anything else that placed the camera (ride, teleport, traffic correction) ends the hop.
      if (Math.abs(camera.position.y - hop.y) > 1e-6) { hop.vy = 0; }
      else {
        camera.position.y = hopStep(hop, 2.4 + experience.floor(camera.position.x, camera.position.z), dt);
        return;
      }
    }
    // Anything else that placed the camera (a visit, a landing, a refused step) restarts the spring there.
    if (!(Math.abs(camera.position.y - eye.y) < 1e-6)) { eye.y = camera.position.y; eye.v = 0; }
    camera.position.y = springStep(eye, 2.4 + experience.floor(camera.position.x, camera.position.z), reduced ? 0 : dt);
  }
  let simulationTime=0;
  const plannedAt=new THREE.Vector3(),listenAt=new THREE.Vector3();
  const simulate=fixedSteps(step=>{
    traffic.begin();simulationTime+=reduced?0:step;
    if(mode==='street')move(step);
    experience.update(step,!reduced,mode);
    const previousCarrier=visitor.follow;visitor.follow=experience.rideBody();visitor.ignore=visitor.follow||previousCarrier;
    life?.update(step,!reduced);drones.update(step,simulationTime,!reduced);
    traffic.propose(visitor,{...camera.position,heading:0},(_,p)=>camera.position.set(p.x,p.y,p.z));
    traffic.solve(step);experience.settle(reduced?0:step);experience.syncRide?.();
    if(visitor.follow)Object.assign(visitor,{x:camera.position.x,y:camera.position.y,z:camera.position.z});
    visitor.ignore=visitor.follow;
  });
  function update(dt, elapsed) {
    if (disposed || !visible || failed || mode === 'map') return;
    let travelling=null,flightTime=0,requested=null;
    if (mode !== 'street') {
      if (stills && (stills.time += dt) >= STILL_SECONDS) showStill(stills.index + 1);
      if (mode === 'tour') {
        tourTime -= dt;
        if (tourTime <= 0) tourCut();
      }
      if (flight) {
        travelling = flight; flightTime = flight.time;
        flight.time += dt; const p = Math.min(1, flight.time / flight.duration), eased = p * p * (3 - 2 * p);
        if (flight.curve) {
          flight.curve.getPoint(eased, view.position);
          flight.look.getPoint(eased, controls.target);
        } else {
          const along = eased * flight.lengths[flight.lengths.length - 1];
          let index = 0; while (index < flight.points.length - 2 && flight.lengths[index + 1] < along) index++;
          const span = flight.lengths[index + 1] - flight.lengths[index];
          view.position.lerpVectors(flight.points[index], flight.points[index + 1], span > 0 ? Math.min(1, (along - flight.lengths[index]) / span) : 1);
          controls.target.lerpVectors(flight.targetStart, flight.target, eased);
        }
        view.lookAt(controls.target);
        if (p === 1) { if (flight.curve) options.onArrival?.(false); flight = null; }
      } else if (dolly) {
        dolly.time += dt;
        const p = Math.min(1, dolly.time / TOUR_SECONDS) - .5;
        view.position.set(...dolly.shot.position).addScaledVector(v.set(...dolly.shot.drift), p);
        controls.target.set(...dolly.shot.target);
        view.lookAt(controls.target);
      } else {
        controls.update();
        // the orbit view never dips below ground, sea or roofs
        if (keepAbove(view.position, nature.ground, roofs)) view.lookAt(controls.target);
      }
      rig.toPlan();
      if(travelling)requested=camera.position.clone();
    }
    plannedAt.copy(camera.position);
    if(!simulate(Math.min(.1,Math.max(0,dt)))){traffic.begin();traffic.propose(visitor,{...camera.position,heading:0},(_,p)=>camera.position.set(p.x,p.y,p.z));traffic.solve(0);}
    // The rendered camera: mapped from the plan camera on the ground, pushed along with it in the orbit views. A visit
    // or a held view carries it in world metres instead, and the plan camera follows.
    let carried = null;
    if (mode === 'street') {
      visitPose = visit.advance(nature.holding ? 0 : dt, elapsed, experience.held() ? NO_KEYS : keys);
      carried = experience.world(camera.fov, camera.aspect) || visitPose;
    }
    if (!!carried !== posed) { posed = !!carried; if (reduced) rig.cut(); else rig.glide(carried); }
    if (carried) rig.carry(dt, carried);
    else if (mode === 'street') rig.fromPlan(dt);
    else if (camera.position.distanceToSquared(plannedAt) > 1e-10) { mapPoint(camera.position, view.position); view.lookAt(controls.target); }
    if (lobbyRender.update(camera.position, city.landmarks)) nature.light.invalidate();
    // Entering a lobby on foot levels the view at once: the hall, not its ceiling (phase 6).
    const hall = mode === 'street' && !experience.isRiding() ? experience.lobby() : null;
    if (hall && hall !== lastLobby) levelView(Infinity);
    lastLobby = hall;
    if(travelling){
      if(camera.position.distanceToSquared(requested)>.000001){travelling.wait=(travelling.wait||0)+dt;travelling.time=flightTime;flight=travelling.wait<6?travelling:null;}
      else travelling.wait=0;
    }
    camera.getWorldDirection(v);
    // The sound layer listens from where the view rests: on the street you stand
    // on, or on the district the overview is centred on. Measuring from the
    // camera itself would put every resident hundreds of metres away.
    const overhead=mode!=='street'&&camera.position.y>15;
    if(overhead)unmapPoint(listenAt.copy(controls.target));
    options.onListener?.(camera.position.x,camera.position.y,camera.position.z,v.x,v.z,
      overhead?listenAt.x:camera.position.x,overhead?listenAt.z:camera.position.z,visit.active()?visit.ear():null);
    const busy = !!options.busy?.();
    companion?.update(dt, !reduced && visible && mode !== 'map' && !options.replaying?.());
    // the tour wears a film's letterbox
    const post = nature.post.options;
    post.letterbox += ((mode === 'tour' ? 1 : 0) - post.letterbox) * (reduced ? 1 : Math.min(1, dt * 3));
    rig.camera.updateMatrixWorld();
    if (!rig.gliding()) experience.report(view, width, height);
    nature.update(dt, elapsed, view);
    const mood = light();
    // City life (phase 4): the atmosphere's wind moves leaves and banners; the atmosphere clock drives the harbour.
    const wind = nature.wind, seaTime = nature.time;
    // under reduced motion the city stands still (dt 0, the clock held by nature)
    city.update(reduced ? 0 : dt, seaTime, view);
    city.setWet(nature.look.wet || 0);
    harbour.update(seaTime, mood.day, wind, !reduced);
    gulls.update(seaTime, harbour.barge());
    sealife.update(seaTime, camera, !reduced, view);
    // Soundscape (phase 5): one reused frame after the listener (onListener above) and the wind; the audio reads the
    // clocks, trams, the companion's gait, door openness and wind from it. Nothing here allocates.
    if (soundFrame) options.onSoundFrame?.(soundFrame.fill(elapsed, seaTime, wind, mood.weather, reduced));
    // Window interiors: lit share, lobbies and glass sheen follow the time of day; no motion freezes them.
    lobbyRender.setLighting(mood.day);
    markers.update(dt, !reduced);
    const boatState = visit.boatState(), step = reduced ? 0 : dt, night = 1 - mood.day;
    nature.wake.step(step, boatState);
    boat.update(dt, boatState, view, visit.view());
    nature.wake.uniforms.swWakeLamp.value=boatState?boat.beam:0;
    spray.step(step, boatState);
    isleProps.update(step, seaTime, night); isleProps.onWater(nature.wake.uniforms); stands.update(view); arcadeHall.update(step, view, night); booth.update(step, night);
    const key = [busy, mood.day.toFixed(1), mood.evening.toFixed(1), mood.weather].join();
    if (key !== moodKey) { moodKey = key; options.onMood?.({ busy, day: mood.day, evening: mood.evening, weather: mood.weather }); }
    hologram.update(dt, camera, !reduced);
    travel(dt);
    renderer.info.reset(); if (!nature.render(scene, view, dt)) return; frames++;
    // Cold shader compilation can occupy the main thread longer than the
    // fetch timeout. Start the optional harbour traffic after that first draw.
    if (frames === 1) {
      firstPicture = elapsed;
      void planted.then(() => { if (!disposed) { harbour.start(); gulls.start(); sealife.start(); soundscape(); boat.start(); stands.start(); arcadeHall.start(); booth.start(); } });
    }
    if (!islesStarted && (elapsed - firstPicture > ISLES_AFTER || nearIsle(view.position) || nearIsle(visit.boatState()))) { islesStarted = true; isleProps.start(); }
    // A ride or a game is no reason to change the quality.
    if (quality === 'auto' && dt > 0 && dt < .2 && !pacing && !visit.active() && !experience.held()) autoTier(dt, elapsed);
  }
  function nearIsle(at) {
    if (!at) return false;
    for (const i of ISLES) if (Math.hypot(at.x - i.centre[0], at.z - i.centre[1]) < ISLES_NEAR) return true;
    return false;
  }
  // The city's beds, pits, lawns and fountains go to nature, which plants them with the rest of the island.
  async function plant() {
    await city.attachWater(nature.water);
    if (disposed) return;
    await nature.plant({ list: city.plantList, grassField: fields => city.ground.grassField(fields), fountains: city.fountains });
  }
  function autoTier(dt, elapsed) {
    const gpu = nature.gpuMs, limits = gpu === null ? AUTO.frame : AUTO.gpu;
    measured += gpu === null ? dt : gpu; sampleFrames++;
    if (sampleFrames < AUTO.down[0]) return;
    const average = measured / sampleFrames, index = AUTO.order.indexOf(tier), since = elapsed - lastQualityChange;
    let next = tier;
    if (average > limits[0] && index > 0 && since > AUTO.down[1]) next = AUTO.order[index - 1];
    else if (average < limits[1] && index >= 0 && index < 2 && sampleFrames >= AUTO.up[0] && since > AUTO.up[1]) next = AUTO.order[index + 1];
    if (next === tier) { if (average >= limits[1] || sampleFrames >= AUTO.up[0]) { measured = 0; sampleFrames = 0; } return; }
    measured = 0; sampleFrames = 0; tier = next; lastQualityChange = elapsed; applyTier(); void rebuild();
  }
  function weatherStats() { const { time, weather } = nature.phase(); return { time, weather, daylight: daylight(time).amount, indoor: !!experience?.lobby(), strikes: nature.strikes }; }
  // Time of day and weather for everything that is not nature; the same object is reused.
  const mooded = { day: 1, evening: 0, weather: 'clear' };
  function light() {
    const { time, weather } = nature.phase(), now = daylight(time);
    mooded.day = now.amount; mooded.evening = now.evening; mooded.weather = weather;
    const key = [now.amount.toFixed(2), now.evening.toFixed(2), weather, nature.look.horizon[2].toFixed(2)].join();
    if (key !== environment) {
      environment = key;
      city.setPhase(nature.look);
    }
    return mooded;
  }
  // Running water, the shore and the green of the island, for the sound layer.
  function soundscape() {
    options.onSoundscape?.({ emitters: waterEmitters(), shore: nature.shoreDistance, green: (x, z) => nature.terrain?.maskAt(x, z, greenAt).y || 0 });
  }
  const greenAt = new THREE.Vector3(), travelled = new THREE.Vector3(), travelState = { hover: false, scenic: false, cabin: false, speed: 0, boat: null, ear: null };
  let wasTravelling = false;
  function travel(dt) {
    travelState.hover = mode === 'street' && experience.hovering();
    travelState.scenic = !!flight || !!dolly;
    travelState.cabin = mode === 'street' && !!experience.rideBody()?.startsWith('tram');
    const away = visit.active();
    travelState.boat = away ? visit.boatState() : null; travelState.ear = away ? visit.ear() : null;
    const moving = travelState.hover || travelState.scenic || travelState.cabin || away;
    travelState.speed = moving && dt > 0 ? Math.min(80, travelled.distanceTo(view.position) / dt) : 0;
    travelled.copy(view.position);
    if (moving || wasTravelling) options.onTravel?.(travelState);
    wasTravelling = moving;
  }
  // The next shot of the tour: a cut, then a slow dolly.
  function tourCut() {
    const shot = TOUR[tourIndex++ % TOUR.length];
    tourTime = TOUR_SECONDS; flight = null; dolly = reduced ? null : { shot, time: 0 };
    options.onCut?.(); if (reduced) crossFade(); setLens(shot.fov);
    view.position.set(...shot.position).addScaledVector(v.set(...shot.drift), -.5); controls.target.set(...shot.target); view.lookAt(controls.target);
    if (shot.id) { selected = shot.id; markers.select(shot.id, !reduced); options.onTourFocus?.(shot.id); }
  }
  function setData(entities, events) {
    life?.setData(entities, events);
    for (const d of districts) city?.setActivity(d.id, entities.find(e => e.id === d.id)?.state === 'running' ? 1 : 0);
    districts.forEach((d, i) => {
      const e = entities.find(e => e.id === d.id);
      districtState[d.id] = !e || e.stale ? 'stale' : e.state === 'error' ? 'error' : e.state === 'running' ? 'running' : 'idle';
    }); markers.setStates(districtState);
  }
  function dispose() {
    if (disposed) return; disposed = true; dropVeil(); stills = null; generation++; abort.abort(); requests.forEach(c => c.abort());
    keys.clear(); if(document.pointerLockElement === canvas) document.exitPointerLock();
    visit?.leave({cut:true}); visit?.dispose(); boat?.dispose(); spray?.dispose(); isleProps?.dispose(); stands?.dispose(); arcadeHall?.dispose(); booth?.dispose(); stops.clear();
    options.signal?.removeEventListener('abort', dispose); cleanup.forEach(fn => fn()); observer?.disconnect(); controls.dispose();
    delete scene.onBeforeRender;
    draws.dispose();
    life?.dispose();companion?.dispose();experience?.dispose(); markers.dispose(); hologram.dispose(); drones.dispose();contact.dispose();traffic.dispose(); lobbyRender.dispose(); harbour.dispose(); gulls.dispose(); sealife.dispose(); city?.dispose();
    geoSet.forEach(g => g.dispose());
    nature.dispose();
    renderer.dispose(); renderer.forceContextLoss(); canvas.remove(); cache.clear();
  }
  life = createCityLife(scene, districts, {traffic,society:experience.society,signal:options.signal, onError:options.onRobotError, active:()=>visible&&!failed&&mode!=='map'&&!options.replaying?.(), island:city, obstacles:[], shadows:contact});
  // A missing or broken companion never stops the city from loading.
  companion = createCompanion({scene, resourceURL:options.resourceURL, signal:abort.signal, shadows:contact, onError:options.onCompanionError});
  soundFrame = createSoundFrame({ traffic, experience, companion });
  hologram.setReducedMotion(!!reduced);
  let whole = false;
  try { applyTier(); whole = await rebuild(true); } catch(e) { dispose(); throw e; }
  progress('life', .4);
  // residents, machines and vehicles too: nothing of the city compiles on its first frame
  draws.adopt(scene);
  await compileObjects(renderer, scene, scene, { samples: tier === 'low' ? 2 : 4 });
  progress('life', 1);
  // the arrival screen dissolves into the planted island
  await Promise.race([planted, patience]);
  clearTimeout(patienceTimer);
  if (whole && !disposed) await firstLight();
  if (whole && !disposed) options.onReady?.();
  return {
    districts, canvas, update, focus(id) { cancelTour(); focus(id); }, setMode, setQuality, setData, dispose,
    interact(){experience.interact();},socialAction:experience.socialAction,
    visit(id){setMode('street');experience.visit(id);settleCamera();},enter(id){setMode('street');experience.destination(id);settleCamera();},
    // Jump to the harbour or an island by the sea ('harbour' | 'light' | 'palms' | 'bank' | 'ruin').
    goTo(id){cancelTour(); if(mode!=='street') setMode('street'); else if(visit.active()) experience.release(); else experience.endRide(); visit.goTo(id,true);},
    toggleView(){visit.toggleView();},
    leaveScreen(){experience.release('screen');},
    // The rectangle glass `id` covers right now, in pixels of the canvas host; null when there is no such glass.
    screenRect(id){const quad=id?stands.quad(id)||arcadeHall.quad(id):null;if(!quad)return null;rig.camera.updateMatrixWorld();return screenRect(quad,view,width,height);},
    setScreenCanvas(id,surface){stands.setCanvas(id,surface);arcadeHall.setAttract(id,surface);},
    // The telephone booth is in use: the door shuts, the receiver lifts and the view goes inside.
    setBooth(on){
      if(!on){experience.release('booth');return;}
      if(mode!=='street'||experience.held()==='booth')return;
      booth.setDoor(false);booth.setReceiver(true);
      experience.hold({kind:'booth',id:'booth',view:()=>booth.view(),release:()=>{booth.setDoor(true);booth.setReceiver(false);}});
    },
    setDuck(value){options.onDuck?.(value);},
    // Frames per second the city is drawn at while something else is in front; 0 draws every frame. Without an
    // argument: the current value.
    pace(fps){if(fps!==undefined)pacing=fps>0?Math.min(60,Math.max(10,fps)):0;return pacing;},
    // {time: 'local'|'day'|'evening'|'night', weather: 'clear'|'rain'|'fog'}; the look glides there. Before the first
    // drawn frame it applies at once: the stored choice is what the visitor sees first.
    setEnvironment(value){const options={instant:frames===0};nature.setPhase(value.time,options);nature.setWeather(value.weather,options);environment=null;},
    setVisible(value) { visible = value; if(!value) { simulate(0);experience.suspend();life?.update(0,false);keys.clear(); down = null; if(document.pointerLockElement===canvas) document.exitPointerLock(); } },
    // The desktop repeats the setting on every change of its attributes: only a real change ends rides.
    setReducedMotion(value) { if(!!value!==!!reduced){reduced = value; nature.setReduced(!!value); hologram.setReducedMotion(!!value);if(value){if(flight?.curve)options.onArrival?.(false);flight=null;dolly=null;hop.vy=0;experience.calm();experience.society.suspend();}} if(value && mode === 'tour') setMode('orbit'); },
    setHologram(texts, source) { hologram.setTexts(texts, source); experience.setMemory(texts); },
    setWorld(snapshot,replay) { experience.setWorld(snapshot,replay); },
    moveKey(key, pressed) { if(pressed) keys.add(key); else keys.delete(key); },
    lockPointer,
    project(id) { const d = districts.find(d => d.id === id); if(!d) return null; mapPoint(v.set(d.x,d.height+4,d.z)); const distance = view.position.distanceTo(v); v.project(view); return { x:(v.x+1)*width/2,y:(1-v.y)*height/2,visible:v.z<1 && v.z>-1,distance }; },
    // The frame is read in the same task as the render, so no preserved drawing buffer is needed.
    capture() { if (disposed || failed || !nature.render(scene, view, 0)) return Promise.resolve(null); return new Promise(resolve => canvas.toBlob(resolve, 'image/png')); },
    // Opening shot on first display: seven seconds from the lagoon reef over the harbour into the home view.
    intro() {
      if (mode !== 'orbit' || disposed) return;
      if (reduced) { options.onArrival?.(true); showStill(0); return; }
      const curve = points => new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)), false, 'centripetal');
      const end = homeAt().toArray();
      flight = { curve: curve([...INTRO.positions.slice(0, -1), end]), look: curve(INTRO.targets), time: 0, duration: INTRO.seconds };
      view.position.copy(flight.curve.getPoint(0)); controls.target.copy(flight.look.getPoint(0)); view.lookAt(controls.target);
      rig.toPlan(); settleCamera(); options.onArrival?.(true);
    },
    stats() { return { flying:!!flight,traffic:traffic.stats(),experience:experience.stats(),weather:weatherStats(), nature:nature.stats(),life:life?.stats(), hologram:hologram.stats(), city:city?.stats(), lobbies:lobbyRender.stats(), harbour:harbour.stats(), gulls:gulls.stats(), sealife:sealife.stats(), furniture:placements.length,drones:drones.stats(), companion:companion?.stats(), frames, tier, mode, focusedDistrict: selected, hovered, loadedBytes:loadBytes+experience.stats().bytes, cachedModels:cache.size,kitModels:{v1:[...cache.keys()].filter(k=>k.startsWith('v1:')).length,v3:[...cache.keys()].filter(k=>k.startsWith('v3:')).length}, calls:renderer.info.render.calls, triangles:renderer.info.render.triangles, geometries:renderer.info.memory.geometries, position:camera.position.toArray(), view:{position:view.position.toArray(),quaternion:view.quaternion.toArray(),gliding:rig.gliding()}, tessellation:{...tessellation}, pitch:+Math.asin(THREE.MathUtils.clamp(camera.getWorldDirection(new THREE.Vector3()).y,-1,1)).toFixed(3), fov:camera.fov, renderer:renderer.getContext().getParameter(renderer.getContext().getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL || renderer.getContext().RENDERER), disposed }; },
  };
}
