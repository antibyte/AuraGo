// The island without its city: sky, terrain, sea, sun, post, weather, running water and the planting. World space,
// metres, seconds. createNature() returns at once; `ready` resolves when the first picture can be drawn, plant()
// adds the gardens and the water. A change of tier builds the new parts beside the old ones and then swaps them.
import * as THREE from 'three';
import { createSky } from './sysworld-sky.js';
import { createLight } from './sysworld-light.js';
import { createPost } from './sysworld-post.js';
import { createTerrain } from './sysworld-terrain.js';
import { createMaterialSets } from './sysworld-terrain-textures.js';
import { createSea } from './sysworld-sea.js';
import { createWater } from './sysworld-water.js';
import { createPlants, scatterIsland } from './sysworld-plants.js';
import { createWake } from './sysworld-wake.js';
import { createRain } from './sysworld-nature-weather.js';
import { createTimeline } from './sysworld-nature-time.js';
import { createJobs } from './sysworld-nature-jobs.js';
import { createGpuTimer } from './sysworld-nature-gpu.js';
import { cityPolygon } from './sysworld-nature-build.js';
import { windAt } from './sysworld-atmosphere.js';
import { compileObjects } from './sysworld-compile.js';
import { prepareSeaTextures } from './sysworld-sea-textures.js';

const WATER_FLOW = { clear: .6, fog: .65, rain: 1 };
const rest = () => new Promise(resolve => setTimeout(resolve, 0));
const FIRST_FILES = 36;   // about as many files as the ground needs, for its progress before all are asked for

export function createNature({ renderer, scene, resourceURL, quality = 'high', reduced = false, signal = null, onProgress = null,
  onThunder = null, time = 'local', weather = 'clear', now = () => new Date() }) {
  const timeline = createTimeline({ mode: time, weather, now }), look = timeline.look;
  const jobs = createJobs(resourceURL('/js/vendor/system-world/nature-worker.js'));
  // One wake map for the life of the renderer: the sea of every tier samples the same uniforms.
  const wake = createWake(renderer);
  wake.setTier(quality);
  const timer = createGpuTimer(renderer);
  const wind = { x: 1, z: 0, strength: 0 }, air = { x: 0, z: 0 };
  const sunDirection = new THREE.Vector3(0, 1, 0), haze = new THREE.Color();
  const seaLight = { day: { value: 1 }, dusk: { value: 0 }, sunDir: { value: new THREE.Vector3() }, sunColor: { value: new THREE.Color() }, shallow: { value: new THREE.Color() }, sky: { value: new THREE.Color() },
    // for the boat's spray: the sun as the sea gets it, the air's drift (m/s) and the tier it counts its drops by
    sunLight: { value: new THREE.Color() }, wind: { value: new THREE.Vector2() }, tier: { value: quality } };
  let tier = quality, parts = null, light = null, disposed = false, holding = true, elapsedNow = 0, indoor = false;
  let width = 1, height = 1, dpr = 1, planting = null, floor = null, building = null;
  const fallSpots = [];
  const lastCamera = new THREE.PerspectiveCamera();
  lastCamera.position.set(112, 62, 176);
  lastCamera.lookAt(0, 22, -24);

  const alive = () => { if (disposed || signal?.aborted) throw Error('Disposed'); };
  const report = (stage, fraction) => onProgress?.(stage, fraction);
  let asked = 0, arrived = 0;   // files of the first picture: terrain, stone, water
  const load = async (url, type) => {
    asked++;
    const response = await fetch(resourceURL('/3d/system-world/' + url), { signal });
    if (!response.ok) throw Error('sysworld nature: ' + response.status + ' ' + url);
    const body = await response[type]();
    arrived++;
    if (!parts) report('cliffs', .1 + .6 * arrived / Math.max(FIRST_FILES, asked));
    return body;
  };

  // The stone, sand and wood of the whole world outlive a change of quality: the city draws with them too.
  let sets = null;
  async function stones(q) {
    if (sets) { const kept = await sets; await kept.use(q); return kept; }
    sets = createMaterialSets({ renderer, load, quality: q });
    return sets;
  }

  async function createBase(q) {
    // files, worker and driver get their work first: they are busy while the sky is painted here
    const seaReady = prepareSeaTextures(renderer);
    const land = createTerrain({ load, quality: q, materials: stones(q === 'low' || q === 'medium' ? 'low' : q), prepare: input => jobs.run('island', input) });
    seaReady.catch(() => {}); land.catch(() => {});
    const sky = createSky({ renderer, quality: q, reduced });
    sky.setPhase(look, { instant: true });
    await rest();
    alive();
    const post = createPost({ renderer, quality: q });
    const terrain = await land;
    alive();
    report('cliffs', .7);
    report('sea', .8);
    const seaShaders = await seaReady;
    alive();
    const sea = createSea({
      renderer, island: { meta: terrain.meta, heights: terrain.heights, field: terrain.seaField }, quality: q, reduced, wake,
      sky: { glsl: sky.panorama.GLSL, uniforms: sky.panorama.uniforms }, grabUniforms: post.grab.uniforms,
    });
    seaShaders.dispose();
    terrain.setSea({ wetnessGLSL: sea.wetnessGLSL, uniforms: sea.wetnessUniforms });
    post.grab.attach(sea.mesh);
    post.setSky({ horizonTexture: sky.horizonTexture });
    const rain = createRain({ quality: q, ground: terrain.surfaceAt, seaHeight: sea.seaHeight, reduced, onThunder });
    if (floor) rain.setFloor(floor);
    return { sky, post, terrain, sea, rain, plants: null, water: null };
  }

  const meshesOf = p => [p.sky.mesh, p.terrain.group, p.sea.mesh, p.rain.group, p.plants?.group, p.water?.group].filter(Boolean);
  function disposeParts(p) {
    p.water?.dispose(); p.plants?.dispose(); p.rain.dispose(); p.sea.dispose(); p.terrain.dispose(); p.post.dispose();
    p.sky.mesh.removeFromParent(); p.sky.dispose();
  }

  // The planting and the running water of one tier, built from what plant() was given.
  async function garden(p, q) {
    const { list, grassField, fountains } = planting;
    const { terrain, sky, post } = p;
    const water = createWater({
      renderer, quality: q, reduced, terrain: { heightAt: terrain.heightAt, normalAt: terrain.normalAt, group: terrain.group },
      sky: { glsl: sky.panorama.GLSL, uniforms: sky.panorama.uniforms }, grabUniforms: post.grab.uniforms, fountains,
    });
    if (q !== 'low') post.grab.attach(water.grabMesh);
    for (const [root, spots] of fallSpots) water.attachModel?.(root, spots);
    await rest();
    alive();
    const plants = await createPlants({
      renderer, quality: q, reduced, alive: () => !disposed && !signal?.aborted,
      load: file => load('island/plants/' + file, 'blob'),
    });
    alive();
    report('gardens', .6);
    const wild = await jobs.run('scatter', { meta: terrain.meta, heights: terrain.heights.slice(), drawn: terrain.drawn.slice(), masks: terrain.masks.data.slice(), maskSize: terrain.masks.size, quality: q });
    alive();
    plants.set(list.length ? wild.concat(list) : wild);
    await rest();
    const inCity = cityPolygon();
    const fields = { heightAt: terrain.surfaceAt, normalAt: terrain.normalAt, maskAt: terrain.maskAt, bounds: [-320, -360, 320, 240] };
    const bare = { x: 0, y: 0, z: 0 };
    plants.addGrass(grassField ? { bounds: fields.bounds, ...grassField(fields) }
      : { ...fields, maskAt: (x, z, out) => (inCity(x, z) ? bare : terrain.maskAt(x, z, out)) });
    return { water, plants };
  }

  function addLight() {
    light = createLight({ quality: tier });
    scene.add(light.group);
    light.attach(renderer);
    parts.post.setSun(light);
    light.setPhase(look);
  }

  function apply(p, instant = false) {
    p.sky.setPhase(look, { instant });
    p.post.setPhase(look);
    p.sea.setPhase(look);
    p.water?.setPhase(look);
    p.water?.setFlow(WATER_FLOW[timeline.weather]);
    p.plants?.setPhase(look);
  }
  function relight() {
    sunDirection.fromArray(look.sun).normalize();
    haze.fromArray(look.horizon);
    seaLight.day.value = 1 - Math.min(1, look.stars);
    seaLight.dusk.value = Math.min(1, Math.max(0, (look.warmth - .1) * 7));
    seaLight.sunDir.value.copy(sunDirection);
    seaLight.sunColor.value.fromArray(look.sunColor);
    seaLight.sunLight.value.fromArray(look.sunColor).multiplyScalar(look.sunPower);
    seaLight.shallow.value.fromArray(look.seaShallow);
    seaLight.sky.value.fromArray(look.horizon);
    light?.setPhase(look);
  }

  // An instant choice is on screen with the next frame, the painted sky included; a choice that changes nothing
  // visible repaints nothing. Any other choice glides.
  let snap = false;
  const picture = () => JSON.stringify(look, (_, v) => (typeof v === 'number' ? Math.round(v * 1000) : v));
  function choose(choice, options) {
    const before = picture();
    timeline.set(choice, options);
    if (!options?.instant || picture() === before) return;
    snap = true;
    relight();
  }

  const compile = roots => compileObjects(renderer, scene, roots, { samples: parts.post.stats().samples });

  function show(p) {
    scene.add(...meshesOf(p));
    p.post.setSize(width, height, dpr);
    scene.environment = p.sky.environment;
  }

  renderer.toneMapping = THREE.NoToneMapping;
  relight();

  // resolves with everything in place but the shaders: the city can start while those are compiled
  let placed;
  const built = new Promise(resolve => { placed = resolve; });
  const ready = (async () => {
    report('cliffs', .1);
    parts = await createBase(tier);
    apply(parts, true);
    show(parts);
    addLight();
    relight();
    placed();
    await Promise.all([parts.post.compile(), compile(scene)]);   // after addLight(): the shadow type is part of every program
    alive();
    holding = false;
    report('cliffs', 1);
  })();

  const water = {
    attachModel(root, spots) { fallSpots.push([root, spots]); parts?.water?.attachModel?.(root, spots); },
  };

  async function rebuild(next) {
    holding = false;
    const made = await createBase(next);
    apply(made, true);
    if (planting) Object.assign(made, await garden(made, next));
    alive();
    holding = true;
    const old = parts;
    for (const mesh of meshesOf(old)) mesh.removeFromParent();
    light.group.removeFromParent();
    light.dispose();
    parts = made;
    tier = next;
    seaLight.tier.value = next;
    show(parts);
    addLight();
    disposeParts(old);
    apply(parts);
    relight();
    scene.traverse(object => { const m = object.material; if (m) for (const one of Array.isArray(m) ? m : [m]) one.needsUpdate = true; });
    await Promise.all([parts.post.compile(), compile(scene)]);   // after addLight(): the shadow type is part of every program
    timer.reset();
    holding = false;
  }

  const api = {
    ready, built, look, water, wake,
    get terrain() { return parts?.terrain; },
    get sea() { return parts?.sea; },
    get sky() { return parts?.sky; },
    get post() { return parts?.post; },
    get plants() { return parts?.plants; },
    get light() { return light; },
    get flash() { return parts?.rain.flash || 0; },
    get gpuMs() { return timer.ms; },
    get time() { return elapsedNow; },
    get strikes() { return parts?.rain.stats().strikes || 0; },
    get tier() { return tier; },
    get holding() { return holding; },
    wind, haze, sunDirection, seaLight,
    ground: (x, z) => parts?.terrain.surfaceAt(x, z) ?? 0,
    seaHeight: (x, z, t = elapsedNow) => parts?.sea.seaHeight(x, z, t) ?? 0,
    shoreDistance: (x, z) => parts?.sea.shoreDistance(x, z) ?? 0,
    // where rain lands on something higher than the terrain (the city's floors)
    setFloor(fn) { floor = fn; parts?.rain.setFloor(fn); },
    setIndoor(value) { indoor = !!value; },
    phase: () => ({ time: timeline.mode, weather: timeline.weather, look }),
    setPhase(mode, options) { choose({ time: mode }, options); },
    setWeather(value, options) { choose({ weather: value }, options); },
    /* Gardens and running water. list: plants of the city in world space; grassField(terrain) may widen the meadow
       onto the city's lawns; fountains: in createWater's form. */
    async plant({ list = [], grassField = null, fountains = [] } = {}) {
      await ready;
      planting = { list, grassField, fountains };
      report('gardens', .1);
      const made = await garden(parts, tier);
      Object.assign(parts, made);
      apply(parts);
      // drawn only once their shaders stand, or the picture would wait for them
      const groups = [made.water.group, made.plants.group];
      await compile(groups);
      alive();
      scene.add(...groups);
      report('gardens', 1);
    },
    setTier(next) {
      if (next === tier && !building) return building || Promise.resolve();
      wake.setTier(next); wake.clear();
      const run = (building || ready).then(() => (next === tier || disposed ? null : rebuild(next)));
      building = run.catch(error => { if (!disposed) console.error('sysworld nature: tier change failed', error); holding = false; })
        .finally(() => { if (building === mine) building = null; });
      const mine = building;
      return building;
    },
    setReduced(value) { reduced = !!value; parts?.rain.setReduced(reduced); },
    resize(w, h, ratio = 1) { width = w; height = h; dpr = ratio; parts?.post.setSize(w, h, ratio); },
    update(dt, elapsed, viewCamera) {
      if (!parts || disposed) return;
      elapsedNow = reduced ? elapsedNow : elapsed;
      if (timeline.step(dt)) { apply(parts, snap); snap = false; relight(); }
      lastCamera.copy(viewCamera, false);
      windAt(elapsedNow, timeline.weather, wind);
      const speed = 2 + wind.strength * 7;
      air.x = wind.x * speed; air.z = wind.z * speed;
      seaLight.wind.value.set(air.x, air.z);
      const { sky, terrain, sea, rain, plants, water: falls } = parts;
      sky.update(reduced ? 0 : dt, elapsedNow);
      terrain.update(elapsedNow);
      sea.update(reduced ? 0 : dt, elapsedNow, viewCamera);
      light.update(viewCamera);
      falls?.setWind(air.x, air.z);
      falls?.update(reduced ? 0 : dt, elapsedNow, viewCamera);
      plants?.setWind(wind.x, wind.z, .5 + wind.strength);
      plants?.update(elapsedNow, viewCamera, sunDirection);
      rain.update(Math.min(dt, .1), viewCamera, { amount: look.wet, wind: air, horizon: look.horizon, dark: look.lamps, indoor });
      scene.environment = sky.environment;
      scene.environmentIntensity = look.ambient * (1 + rain.flash * 1.8);
    },
    render(target, viewCamera, dt = 0) {
      if (!parts || holding || disposed) return false;
      timer.begin();
      parts.post.options.exposure = 1 + (parts.rain.flash || 0) * .35;
      parts.post.render(target, viewCamera, dt);
      timer.end();
      return true;
    },
    // the passes after the scene render, for timing
    replay(viewCamera = lastCamera) { parts?.post.replay(viewCamera); },
    stats() {
      if (!parts) return { tier, ready: false };
      const { sky, terrain, sea, post, rain, plants, water: falls } = parts;
      return {
        tier, ready: !holding, time: timeline.mode, weather: timeline.weather, gpuMs: timer.ms, jobs: jobs.stats(),
        sky: sky.stats(), terrain: terrain.stats(), sea: sea.stats(), post: post.stats(), light: light.stats(),
        rain: rain.stats(), plants: plants?.stats() ?? null, water: falls?.stats() ?? null,
      };
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      jobs.dispose();
      timer.dispose();
      wake.dispose();
      if (parts) {
        for (const mesh of meshesOf(parts)) mesh.removeFromParent();
        disposeParts(parts);
      }
      light?.group.removeFromParent();
      light?.dispose();
      sets?.then(s => s.dispose(), () => {});
      scene.environment = null;
      parts = null;
    },
  };
  return api;
}
export { scatterIsland };
