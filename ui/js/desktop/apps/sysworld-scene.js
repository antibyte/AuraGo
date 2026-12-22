import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { Pass, FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { CopyShader } from 'three/addons/shaders/CopyShader.js';
import { createCityLife } from './sysworld-life.js';
import { obstaclesFrom } from './sysworld-navigation.js';
import { createMemoryHologram } from './sysworld-hologram.js';
import { createAtmosphere, roofTop, aviationPoints } from './sysworld-atmosphere.js';
import { createFlow } from './sysworld-flow.js';
import { createDrones } from './sysworld-drones.js';
import { createExperience } from './sysworld-experience.js';
import { createWeather } from './sysworld-weather.js';
import { interiors, groundHeight } from './sysworld-exploration.js';
import { springStep, hopStep, HOP_SPEED } from './sysworld-footing.js';
import { streets, towers, surfaces as groundLevels } from './sysworld-layout.js';
import { createCompanion } from './sysworld-companion.js';
import { createContactShadows } from './sysworld-contact.js';
import {createTraffic,fixedSteps} from './sysworld-traffic.js';
import {installCityColliders,kitCatalog} from './sysworld-colliders.js';
import { createSurfaces } from './sysworld-surfaces.js';
import { createWindows } from './sysworld-windows.js';
import { createHarbourKit } from './sysworld-harbour-kit.js';
import { createCityDraws } from './sysworld-draws.js';
import { createStreetscape } from './sysworld-streetscape.js';
import { createLobbyRender } from './sysworld-lobby-render.js';
import { streetModules, plotSlabs, island } from './sysworld-ground.js';
import { furnishing, SIZES as furnitureSizes, NEAR, NEAR_HEIGHT, SURFACES } from './sysworld-furnishing.js';
import { createPartInstances, partOf } from './sysworld-parts.js';
import { createHarbour } from './sysworld-harbour.js';
import { createGulls } from './sysworld-gulls.js';
import { createSealife } from './sysworld-sealife.js';
import { createParticles } from './sysworld-particles.js';
import { createSoundFrame } from './sysworld-sound-frame.js';
import { createFurnitureSets, setDesigns, FURNITURE_LOD } from './sysworld-furniture-lod.js';
import { createFoliage, treeScale, foliageTint, isFoliage } from './sysworld-foliage.js';
import { LAND_MV, mapPoint, unmapPoint } from './sysworld-land.js';
import { installLand, landBox, landLight, landRaycast, markUpright, shapeModel, triangleCount, worldSpace } from './sysworld-land-view.js';
import { createPlaceholderIsland } from './sysworld-land-island.js';
import { createViewRig } from './sysworld-view.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
export { createCityAmbience } from './sysworld-audio.js';

// Metres, Y up. Stable district anchors are shared with the accessible map.
export const districts = [
  { id: 'agent', asset: 'agent-spire', x: 0, z: -12, height: 87, radius: 13 },
  { id: 'infra', asset: 'compute-foundry', x: -43, z: -53, height: 24, radius: 18 },
  { id: 'integrations', asset: 'integration-gate', x: 43, z: -10, height: 34, radius: 14 },
  { id: 'missions', asset: 'mission-terminal', x: 43, z: 36, height: 23, radius: 15 },
  { id: 'memory', asset: 'memory-archive', x: -43, z: -10, height: 37, radius: 14 },
  { id: 'graph', asset: 'knowledge-atrium', x: -43, z: 36, height: 28, radius: 17 },
  { id: 'operations', asset: 'operations-beacon', x: 0, z: 36, height: 22, radius: 6 },
];
const tiers = {
  low: { lod: 2, dpr: 1, shadow: 0, bloom: false },
  medium: { lod: 1, dpr: 1.25, shadow: 1024, bloom: false },
  high: { lod: 0, dpr: 1.5, shadow: 2048, bloom: true },
  ultra: { lod: 0, dpr: 2, shadow: 4096, bloom: true },
};
const NIGHT_ENV = .2;   // scene.environmentIntensity at night (day .48); range .08-.3
const home = new THREE.Vector3(84, 80, 196);   // plan; the view stands at its mapped point
// Craft and gulls live on the world sea: their models get their own world-space materials.
const WORLD_DESIGNS = new Set(['harbour-launch', 'harbour-barge', 'sail-skiff', 'harbour-buoy', 'gull']);

// Renders the scene into a multisampled HDR target and resolves it into the composer's plain
// buffers, so bloom blends onto a resolved texture instead of a multisampled one. The copy also
// zeroes NaN/Inf pixels: multisampled edge extrapolation can push shader inputs out of range,
// and a single NaN would spread through the bloom mip chain and black out the whole frame.
class SceneCapturePass extends Pass {
  constructor(scene, camera, samples) {
    super(); this.scene = scene; this.camera = camera; this.needsSwap = false;
    this.target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples });
    this.quad = new FullScreenQuad(new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.clone(CopyShader.uniforms), vertexShader: CopyShader.vertexShader, depthTest: false, depthWrite: false,
      fragmentShader: 'uniform sampler2D tDiffuse;varying vec2 vUv;void main(){vec4 c=texture2D(tDiffuse,vUv);if(any(isnan(c))||any(isinf(c)))c=vec4(0.0,0.0,0.0,1.0);gl_FragColor=c;}',
    }));
  }
  render(renderer, writeBuffer, readBuffer) {
    const autoClear = renderer.autoClear; renderer.autoClear = false;
    renderer.setRenderTarget(this.target); renderer.clear(); renderer.render(this.scene, this.camera);
    this.quad.material.uniforms.tDiffuse.value = this.target.texture;
    renderer.setRenderTarget(this.renderToScreen ? null : readBuffer); this.quad.render(renderer);
    renderer.autoClear = autoClear;
  }
  setSize(width, height) { this.target.setSize(width, height); }
  dispose() { this.target.dispose(); this.quad.material.dispose(); this.quad.dispose(); }
}
const homeTarget = new THREE.Vector3(0, 28, -12);
// Stands on its own spot of ground, like the buildings and towers: trees, lamps and the street furniture.
const UPRIGHT = new Set([...furnishing().map(f => f.asset), 'street-lamp']);
// Architectural scale reference: skyline uses the same compact building kit. The placement
// list is static so the robot navigator and tests derive the same street obstacles.
// Shared kit materials are keyed by name plus vertex colours: a v3 material with baked AO
// (COLOR_0) must never be reused by a v1/v2 mesh without that attribute.
export function sharedMaterialKey(material) { return material.name + (material.vertexColors ? '|vertex-colours' : ''); }
// Kit v3 placements, instanced like `placements` but loaded from ui/3d/system-world/v3/.
// Kit v3 streets: fixed-length modules, never stretched (layout and order from sysworld-ground.js).
// Kit v3 placements, instanced like `placements` but loaded from ui/3d/system-world/v3/: the street modules (fixed
// length, never stretched; sysworld-ground.js) and the phase 4 furniture and signs (sysworld-furnishing.js).
export const streetPlacements = streetModules().map(m => ({ asset: m.id, x: m.x, z: m.z, y: 0, angle: m.angle, scale: [1, 1, 1] }));
// A tree grows: every placement gets its own size, so a row of trees is not a row of clones.
// The size belongs to the placement, so the crown, the trunk and the shadow grow together.
export const kitPlacements = [...streetPlacements, ...furnishing().map(f => ({ asset: f.asset, x: f.x, z: f.z, y: f.y, angle: f.angle, scale: isFoliage(f.asset) ? treeScale(f.x, f.z) : [1, 1, 1], area: f.area }))];
const FURNISHED = new Map();   // phase 6: furniture design -> piece count; the worthwhile ones get near and far sets (setDesigns)
for (const f of furnishing()) if (f.asset !== 'banner-mast') FURNISHED.set(f.asset, (FURNISHED.get(f.asset) || 0) + 1);
// Designs kit v3 took over from v1 in phase 2. Wherever both kits ship an id, v3 wins: districts,
// skyline, towers, lamps and planters load the v3 design (kitFor), colliders read its bounds.
export const supersededV1 = ['agent-spire', 'memory-archive', 'integration-gate', 'mission-terminal', 'compute-foundry', 'knowledge-atrium',
  'operations-beacon', 'data-tower-a', 'data-tower-b', 'skybridge', 'street-lamp', 'planter'];
export function kitFor(id, v3Catalog) { return v3Catalog?.has(id) ? 'v3' : 'v1'; }
// Walking levels the view (phase 6): the pitch eases towards level with this time constant unless the user steered it
// within STEER_HOLD seconds; entering a lobby levels it at once.
export const PITCH_TAU = 1.5, STEER_HOLD = .8;
export function easePitch(pitch, dt, tau = PITCH_TAU) { return dt > 0 && tau > 0 && Number.isFinite(pitch) ? pitch * Math.exp(-dt / tau) : pitch; }
export const placements = [];
{
  const place = (asset, x, z, y = 0, angle = 0, scale = [1, 1, 1]) => placements.push({ asset, x, z, y, angle, scale });
  const {xs,zs} = streets;
  // Lamps and planters stand 5 cm into the pavement. Each planter sits on the block-centre side of
  // its lamp (towards x = +-43), clear of every zebra crossing and its dropped kerb.
  const sunk = groundLevels.pavement - .05;
  for (const z of zs) for (const x of [-55, -31, 31, 55]) {
    place('street-lamp', x, z - 4.5, sunk); place('planter', x + 4 * Math.sign(Math.sign(x) * 43 - x), z - 4.5, sunk);
  }
  for (const {x,z,scale:s} of towers) {
    place('data-tower-a', x, z, 0, 0, [1,s,1]);
  }
  place('skybridge', 39.75, -55, 15);
  place('server-rack', -55, -36.7, groundLevels.pavement); place('server-rack', -49, -36.7, groundLevels.pavement);
  // Distant buildings are scenery, never presented as additional real entities. The seeded
  // skyline is jittered, leaves gaps, turns some towers and rises towards the middle; a
  // lower far row behind it adds depth that the fog keeps faint.
  let seed = 7919; const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (let row = 0; row < 4; row++) for (let col = 0; col < 12; col++) {
    const jx = random(), jz = random(), tall = random(), gap = random(), wide = random(), turn = random();
    if (gap < .23 || (row === 3 && col % 2 === 0)) continue;
    const x = (col - 5.5) * 22 + (jx - .5) * 12, z = -143 - row * 29 + (jz - .5) * 14, centre = 1 - Math.min(1, Math.abs(x) / 150);
    const s = (.34 + tall * tall * 1.18 + .34 * centre) * (row ? .91 : .64), w = .7 + .34 * wide;
    place(jx > .5 ? 'data-tower-a' : 'data-tower-b', x, z, -3, turn < .3 ? Math.PI / 2 : 0, [w, s, w]);
  }
  for (let i = 0; i < 8; i++) {
    const x = (i - 3.5) * 62 + (random() - .5) * 16, z = -270 - random() * 12;
    place(random() < .5 ? 'data-tower-a' : 'data-tower-b', x, z, -3, 0, [1.1, .55 + random() * 1.1, 1.1]);
  }
}
// Street robots also steer around the kit pieces standing in a street band (the pavement furniture).
const inStreet = p => streets.xs.some(x => Math.abs(p.x - x) <= streets.halfWidth) || streets.zs.some(z => Math.abs(p.z - z) <= streets.halfWidth);
export const obstacles = [...obstaclesFrom([...placements, ...kitPlacements.filter(p => furnitureSizes[p.asset] && inStreet(p))], furnitureSizes), ...interiors.flatMap(r=>[-3,3].flatMap(dx=>[-3,3].map(dz=>({x:r.x+dx,z:r.z+dz,r:4.25,asset:'interior'}))))];

export async function createCity(host, options) {
  let disposed = false, visible = true, mode = 'orbit', quality = options.quality || 'auto';
  let tier = quality === 'auto' ? 'high' : quality, generation = 0, flight = null;
  let frames = 0, measured = 0, sampleFrames = 0, lastQualityChange = 0, loadBytes = 0;
  let tourTime = 0, tourIndex = 0, selected = null, reduced = options.reducedMotion;
  let width = 1, height = 1, objects = [], failed = false, observer = null, life = null, companion = null;
  const abort = new AbortController(), requests = new Set(), cache = new Map(), materials = new Map();
  const geoSet = new Set(), matSet = new Set(), keys = new Set(), cleanup = [];
  installLand(THREE);   // before the first shader compiles: every built-in material maps plan space to the island
  const tessellation = { before: 0, after: 0 };
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: false });
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = .98;
  // Shadows: three removed the soft PCF variant, so the city uses the plain
  // filtered map like the other 3D apps and keeps the console clean.
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false; renderer.info.autoReset = false;
  const canvas = renderer.domElement;
  canvas.className = 'sysworld-gl'; canvas.tabIndex = 0;
  canvas.setAttribute('aria-label', options.label);
  host.append(canvas);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x08121e); scene.fog = new THREE.FogExp2(0x08121e, .004);
  // `camera` is the plan-space camera of the simulation; `view` is what gets rendered (sysworld-view.js).
  const camera = new THREE.PerspectiveCamera(43, 1, .3, 1800);
  const rig = createViewRig(camera), view = rig.camera;
  const homeLook = mapPoint(homeTarget.clone()), homeView = mapPoint(home.clone());
  const homeAt = () => camera.aspect < 1 ? homeView.clone().sub(homeLook).multiplyScalar(1.3).add(homeLook) : homeView.clone();
  view.position.copy(homeView); view.lookAt(homeLook); rig.toPlan();
  const traffic=createTraffic(),visitor=traffic.register('visitor',{circles:[{x:0,z:0,r:.38}],minY:-.4,maxY:.4,reach:.38},camera.position,100);
  const controls = new OrbitControls(view, canvas);
  controls.target.copy(homeLook); controls.enableDamping = true; controls.dampingFactor = .085;
  controls.minDistance = 12; controls.maxDistance = 410; controls.maxPolarAngle = Math.PI * .485;
  controls.update();
  // Tileable surface detail, pane lighting and rain wetness for the UV-less kit; pavilion floors stay dry.
  let expectedBytes = 0;
  const reportProgress = () => { const s = surfaces?.progress(); options.onProgress?.(loadBytes + (s?.bytes || 0), expectedBytes + (s?.expected || 0)); };
  const surfaces = createSurfaces(renderer, { url: file => options.resourceURL('/3d/system-world/textures/v1/' + file), onProgress: () => reportProgress(),
    shelters: interiors.map(r => [r.x - r.width / 2, r.z - r.depth / 2, r.x + r.width / 2, r.z + r.depth / 2]) });
  // Runtime foliage: the street trees get their own canopy and bark (sysworld-foliage.js).
  const foliage = createFoliage({ surfaces });
  // Kit v3 window panes share one interior-mapped glass material (sysworld-windows.js).
  const windows = createWindows();
  const harbourKit = createHarbourKit(scene, windows, { resourceURL: options.resourceURL, signal: abort.signal, backdrop: false,
    onReady: () => { renderer.shadowMap.needsUpdate = true; } });
  const pmrem = new THREE.PMREMGenerator(renderer), room = new RoomEnvironment();
  worldSpace(room);   // the studio room of the environment map is not on the island
  const environment = pmrem.fromScene(room, .05);
  scene.environment = environment.texture; scene.environmentIntensity = .48; windows.setEnvironment(environment.texture);
  room.dispose(); pmrem.dispose();
  const hemisphere = new THREE.HemisphereLight(0xc0dcff, 0x10202d, .8);scene.add(hemisphere);
  const sun = new THREE.DirectionalLight(0xc8deff, 3.2);
  sun.position.set(-70, 145, 85); sun.castShadow = true;
  // The frustum follows the walkable city, not the distant skyline, so the
  // shadow map spends its resolution where the visitor actually stands.
  Object.assign(sun.shadow.camera, { left: -125, right: 125, top: 125, bottom: -125, near: 1, far: 420 });
  sun.shadow.normalBias = .09; sun.shadow.bias = -.00015; sun.shadow.radius = 2.4; scene.add(sun);
  const rim = new THREE.DirectionalLight(0xffb572, 2.4); rim.position.set(90, 80, -120); scene.add(rim);
  // A dim upward bounce keeps the shadow sides of the districts readable
  // without flattening the key light.
  const bounce = new THREE.DirectionalLight(0xd89a6a, .42); bounce.position.set(-10, -40, 30); scene.add(bounce);
  const reactorLight = new THREE.PointLight(0x62dfff, 0, 75, 2);
  reactorLight.position.set(0, 34, -12); scene.add(landLight(reactorLight));
  const renderTarget = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType });
  const composer = new EffectComposer(renderer, renderTarget);
  composer.addPass(new SceneCapturePass(scene, view, Math.min(4, renderer.capabilities.maxSamples)));
  // HDR threshold selects luminous windows/signals; dark work surfaces never bloom.
  // A wider, slightly lower threshold gives the new emissive landmarks and the
  // night windows a softer halo instead of a hard edge.
  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), .28, .68, 1.06);
  composer.addPass(bloom); composer.addPass(new OutputPass());
  const world = new THREE.Group(), staticCity = new THREE.Group(), landmarks = new THREE.Group();
  scene.add(world); world.add(staticCity, landmarks);
  const draws = createCityDraws(scene);
  scene.onBeforeRender = draws.prepare;
  const streetDay = { value: 1 }, [footprints, flowers] = createStreetscape([...placements, ...kitPlacements], streetDay);
  for (const mesh of [footprints, flowers]) { geoSet.add(mesh.geometry); matSet.add(mesh.material); }
  // Enterable lobbies: interiors load on approach, hide each building's `lobby` stand-in and own the `city.pane` glass.
  const lobbyRender = createLobbyRender({ group: world, doors: () => experience?.lobbies,
    load: (id, lod) => { if (!cache.has('v3:' + id + ':' + lod)) expectedBytes += catalog3.get(id)?.lods.find(l => l.level === lod)?.bytes || 0; return model(id, lod, 'v3'); } });
  const contact = createContactShadows(scene);
  const terrain = createPlaceholderIsland(scene, options.resourceURL, { signal: abort.signal });
  function ownMesh(geometry, material) {
    geoSet.add(geometry); matSet.add(material); return new THREE.Mesh(geometry, material);
  }
  // Island body: board-formed concrete quay walls on the sides. Its dark road-like top only shows
  // through hairline seams between the street modules. Plot and quay slabs sit flush at ground level.
  const groundMaterial = new THREE.MeshStandardMaterial({ color: 0x1d2a31, metalness: .05, roughness: .82 });
  const seamMaterial = new THREE.MeshStandardMaterial({ color: 0x15191d, metalness: .05, roughness: .9 });
  matSet.add(groundMaterial); matSet.add(seamMaterial);
  // The ground slabs are divided finely enough to follow the bend, the ramps and the terrace walls (landBox).
  function follow(geometry, plain) {
    tessellation.before += plain; tessellation.after += triangleCount(geometry);
    geoSet.add(geometry);
    return geometry;
  }
  const slabs = (rects, bottom, top) => mergeGeometries(rects.map(r => {
    const g = landBox(r.x0, r.x1, r.bottom ?? bottom, r.top ?? top, r.z0, r.z1); g.clearGroups(); return g;
  }));
  const bodyGeometry = landBox(streets.minX, streets.maxX, island.bottom, island.top, streets.minZ, streets.maxZ);
  const ground = new THREE.Mesh(follow(bodyGeometry, 12), [groundMaterial, groundMaterial, seamMaterial, groundMaterial, groundMaterial, groundMaterial]);
  ground.receiveShadow = ground.castShadow = true; world.add(ground);
  surfaces.apply(groundMaterial, 'world', 'ground'); surfaces.apply(seamMaterial, 'world', 'city.road');
  const plots = new THREE.Mesh(follow(slabs(plotSlabs()), plotSlabs().length * 12), groundMaterial);
  plots.name = 'plots'; plots.receiveShadow = plots.castShadow = true; world.add(plots);
  // Lawn and paving over the purpose plots (backlog item 7): 2 cm slabs, one draw each, surface maps of
  // the leaf and setts kinds (the lawn is not `city.leaf`, so it never sways).
  const lawnMaterial = new THREE.MeshStandardMaterial({ name: 'lawn', color: 0x33502f, metalness: 0, roughness: .92 });
  const pavingMaterial = new THREE.MeshStandardMaterial({ name: 'paving', color: 0x6f6a62, metalness: .05, roughness: .75 });
  matSet.add(lawnMaterial); matSet.add(pavingMaterial); surfaces.apply(lawnMaterial, 'world', 'lawn'); surfaces.apply(pavingMaterial, 'world', 'city.setts');
  for (const [kind, material] of [['lawn', lawnMaterial], ['paving', pavingMaterial]]) {
    const rects = SURFACES.filter(s => s.kind === kind);
    if (!rects.length) continue;
    const mesh = new THREE.Mesh(follow(slabs(rects, 0, .02), rects.length * 12), material);
    mesh.name = kind; mesh.receiveShadow = true; world.add(mesh);
  }
  // Sky, clouds, stars, moon, animated sea, mist, dust, spire beacon, lamp cones, searchlights,
  // aviation lights and the cinematic grade.
  const atmosphere = createAtmosphere(scene, { sunDirection: sun.position, lamps: placements.filter(p => p.asset === 'street-lamp'), backdrop: false });
  composer.addPass(atmosphere.post);
  // Decorative data traffic between the districts. Fixed routes, bounded pool,
  // never a reading of the system.
  const flow = createFlow(scene, { anchors: districts.map(d => ({ id: d.id, x: d.x, z: d.z, height: d.height })) });
  const memoryDistrict = districts.find(d => d.id === 'memory');
  const hologram = createMemoryHologram(scene, memoryDistrict, { roof: 21, label: options.memoryLabel });
  const drones = createDrones(scene,{traffic,surfaces});
  const weather = createWeather(scene,{sun,rim,hemisphere,atmosphere,surfaces,onThunder:delay=>options.onThunder?.(delay)});
  const particles = createParticles(scene);
  let moodKey = '', nearHidden = null, soundFrame = null, furnitureSets = null;
  let banners = null, bannerAngle = 0;
  const bannerTurn = new THREE.Matrix4(), bannerRotation = () => bannerTurn.makeRotationY(bannerAngle);
  // Banner cloth swings about the mast with the wind (zero wind: at rest).
  function swingBanners(wind, time) {
    if (!banners) return;
    for (let i = 0; i < banners.bases.length; i++) { bannerAngle = wind.strength * (.22 + .16 * Math.sin(time * 1.7 + i * 2.1)); banners.parts.set(i, banners.bases[i], bannerRotation); }
    banners.parts.commit();
  }
  let experience=null;
  // Selection: dashed, slowly turning, pulsing in the district's state colour. Hover: a quiet solid ring.
  const ringTime = { value: 0 }, ringGeometry = new THREE.RingGeometry(1, 1.045, 96); geoSet.add(ringGeometry);
  const ringMaterial = (opacity, dashes) => { const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { color: { value: new THREE.Color(0x8ee8ee) }, time: ringTime, opacity: { value: opacity }, dashes: { value: dashes } },
    vertexShader: LAND_MV + 'varying vec2 vP;void main(){vP=position.xy;gl_Position=projectionMatrix*landMv(vec4(position,1.0));}',
    fragmentShader: 'uniform vec3 color;uniform float time,opacity,dashes;varying vec2 vP;void main(){float a=atan(vP.y,vP.x)/6.2831853;float dash=dashes>0.5?step(0.3,fract(a*dashes-time*0.35)):1.0;gl_FragColor=vec4(color,opacity*dash*(0.8+0.2*sin(time*2.2)));}' });
    matSet.add(m); return m; };
  const selection = new THREE.Mesh(ringGeometry, ringMaterial(.9, 18)), hoverRing = new THREE.Mesh(ringGeometry, ringMaterial(.38, 0));
  for (const ring of [selection, hoverRing]) { ring.rotation.x = -Math.PI / 2; ring.visible = false; world.add(ring); }
  // A single expanding ripple marks a new selection. It is one reused mesh and
  // one draw call, and it never runs while reduced motion is active.
  const rippleMaterial = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { color: { value: new THREE.Color(0x8ee8ee) }, alpha: { value: 0 } },
    vertexShader: LAND_MV + 'varying vec2 vP;void main(){vP=position.xy;gl_Position=projectionMatrix*landMv(vec4(position,1.0));}',
    fragmentShader: 'uniform vec3 color;uniform float alpha;varying vec2 vP;void main(){float a=atan(vP.y,vP.x)/6.2831853;gl_FragColor=vec4(color,alpha*(0.55+0.45*sin(a*3.0)));}' });
  matSet.add(rippleMaterial);
  const ripple = new THREE.Mesh(new THREE.RingGeometry(.9, 1, 96), rippleMaterial);
  geoSet.add(ripple.geometry); ripple.rotation.x = -Math.PI / 2; ripple.visible = false; world.add(ripple);
  let rippleTime = 2;
  const stateColours = { error: 0xff7868, running: 0x75f4d1, stale: 0x7b8b9b, idle: 0x7cbfe3 }, districtState = {};
  const tintSelection = () => selection.material.uniforms.color.value.setHex(stateColours[districtState[selected]] ?? 0x8ee8ee);
  const beaconMaterial = new THREE.MeshBasicMaterial({ color: new THREE.Color(2, 2, 2), toneMapped: false });
  const beacons = new THREE.InstancedMesh(new THREE.OctahedronGeometry(.43), beaconMaterial, districts.length);
  geoSet.add(beacons.geometry); matSet.add(beaconMaterial); world.add(beacons);
  const scratch = new THREE.Object3D(), v = new THREE.Vector3(), ray = new THREE.Raycaster(), pointer = new THREE.Vector2();
  districts.forEach((d, i) => { scratch.position.set(d.x, d.height + 2, d.z); scratch.updateMatrix(); beacons.setMatrixAt(i, scratch.matrix); beacons.setColorAt(i, new THREE.Color(0x80909e)); });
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
  installCityColliders(traffic,kitCatalog(catalog,catalog3),districts,placements,kitPlacements);
  // The island under the city. A missing terrain file leaves the city usable.
  try { await terrain.load(); } catch (error) { if (abort.signal.aborted) { dispose(); throw error; } console.warn(error); }
  experience=createExperience(scene,{
    shadows:contact,
    onPoseModels:draws.bindPoses,
    camera,districts,tier,traffic,kit3:catalog3,shape:root=>shapeModel(root,geoSet,tessellation),reduced:()=>reduced,active:()=>visible&&!failed&&mode!=='map'&&!reduced&&!options.replaying?.(),
    assetURL:file=>options.resourceURL('/3d/system-world/v2/'+file),surfaces,foliage,
    clear:(from,to)=>traffic.clear(visitor,{...from,heading:0},{...to,heading:0},false),onFlight:state=>options.onFlight?.(state),
    onInteraction:options.onInteraction,onScope:state=>options.onScope?.(state),onDiscover:options.onDiscover,onSound:options.onSound,onGait:options.onGait,onTerminal:options.onTerminal,onSociety:options.onSociety,
    onEnvironment:indoor=>{weather.setIndoor(indoor);options.onEnvironment?.(indoor);},
    onError:options.onError,onReady:()=>{renderer.shadowMap.needsUpdate=true;},
  });
  const kits = {
    v1: { catalog, url: file => options.assetURL(file), loader: () => new GLTFLoader() },
    v3: { catalog: catalog3, url: file => options.resourceURL('/3d/system-world/v3/' + file), loader: () => new GLTFLoader().setMeshoptDecoder(MeshoptDecoder) },
  };
  // Harbour craft and gulls load after the first display (not part of expectedBytes).
  const lifeLoad = (id, lod) => catalog3.has(id) ? model(id, lod, 'v3') : Promise.reject(Error('Kit v3 design missing: ' + id));
  const harbour = createHarbour({ group: world, load: lifeLoad }); const gulls = createGulls({ group: world, load: lifeLoad });
  // Sea life: plain GLBs from the System World, chat and abyss kits, loaded after first display (outside the byte accounting); a failed load leaves the sea empty.
  const seaLoader = new GLTFLoader(), sealife = createSealife({ group: world, water: atmosphere.water(), load: (folder, file) => seaLoader.loadAsync(options.resourceURL('/3d/' + folder + file)).then(gltf => gltf.scene) });
  async function model(id, lod, kit = 'v1') {
    const key = kit + ':' + id + ':' + lod, offshore = WORLD_DESIGNS.has(id);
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
        loadBytes += bytes.byteLength; reportProgress();
        gltf.scene.traverse(n => {
          if (!n.isMesh) return;
          geoSet.add(n.geometry); n.castShadow = true; n.receiveShadow = true;
          // Window panes (city.window) take the shared interior material on every path that loads
          // a model (instanced city, district clones, LOD rebuilds, skyline). It never enters the
          // shared-material map and sysworld-surfaces.js leaves it alone.
          windows.adopt(n); lobbyRender.adopt(n);
          const source = Array.isArray(n.material) ? n.material : [n.material];
          const shared = source.map(m => {
            if (windows.owns(m) || lobbyRender.owns(m)) return m;
            const name = sharedMaterialKey(m) + (offshore ? '|world' : '');
            if (materials.has(name)) { const original = m; m = materials.get(name); original.dispose(); }
            else {
              // Smooth metal turns specular glints into night bloom flares: kit metals keep at least roughness .45.
              if (m.isMeshStandardMaterial && m.metalness > .5) m.roughness = Math.max(m.roughness, .45);
              if (offshore) m.defines = { ...m.defines, SW_WORLD: '' };
              materials.set(name, m); matSet.add(m);
            }
            return m;
          });
          n.material = Array.isArray(n.material) ? shared : shared[0];
          surfaces.prepare(n);
        });
        // The street trees: a rebuilt canopy and a bark trunk (sysworld-foliage.js). The kit file
        // itself is untouched, so the manifest, its hashes and the asset pipeline stay as they are.
        if (kit === 'v3') foliage.upgrade(gltf.scene, id, lod);
        if (!offshore) shapeModel(gltf.scene, geoSet, tessellation);
        if (UPRIGHT.has(id) || districts.some(d => d.asset === id) || placements.some(p => p.asset === id)) markUpright(gltf.scene);
        return gltf.scene;
      } finally { clearTimeout(timer); requests.delete(controller); }
    })().catch(e => { cache.delete(key); throw e; }));
    return cache.get(key);
  }
  function clearGroup(group) {
    group.traverse(n => { if (n.isInstancedMesh) n.dispose(); });
    group.clear();
  }
  async function rebuild() {
    const token = ++generation, config = tiers[tier], lod = config.lod;
    const ids = [...new Set([...placements.map(p => p.asset), ...districts.map(d => d.asset), 'service-drone'])];
    const kitIds = [...new Set(kitPlacements.map(p => p.asset))].filter(id => catalog3.has(id));
    // A v3 design replaces the v1 design with the same id everywhere it is placed.
    const kitOf = id => kitFor(id, catalog3);
    const size = (id, level, kit = kitOf(id)) => (kit === 'v3' ? catalog3 : catalog).get(id)?.lods.find(l => l.level === level)?.bytes || 0;
    const pending = (id, level, kit = kitOf(id)) => cache.has(kit + ':' + id + ':' + level) ? 0 : size(id, level, kit);
    const setIds = setDesigns(new Map([...FURNISHED].filter(([id]) => kitIds.includes(id))), catalog3, lod);   // designs drawn as near and far sets at this tier
    // At distance a single drain or kerb bevel covers less than one pixel.
    // Reuse the furniture batches and hysteresis, retaining the exact street profile.
    if (lod < 2) for (const id of ['street-zebra', 'street-drain', 'street-plain', 'street-crossing']) {
      if (kitIds.includes(id)) setIds.add(id);
    }
    expectedBytes = ids.reduce((sum, id) => sum + pending(id, lod), loadBytes)
      + kitIds.reduce((sum, id) => sum + pending(id, lod, 'v3'), 0)
      + ([...setIds].reduce((sum, id) => sum + pending(id, FURNITURE_LOD.level, 'v3'), 0));
    try {
      const loaded = new Map(await Promise.all(ids.map(async id => [id, await model(id, lod, kitOf(id))])));
      const kit = new Map(await Promise.all(kitIds.map(async id => [id, await model(id, lod, 'v3')])));
      const farKit = new Map(await Promise.all([...setIds].map(async id => [id, await model(id, FURNITURE_LOD.level, 'v3')])));
      if (disposed || token !== generation) return;
      clearGroup(staticCity); clearGroup(landmarks); objects = [];
      const batches = new Map();
      const add = (p, template) => {
        template.updateMatrixWorld(true);
        const matrix = new THREE.Matrix4().compose(new THREE.Vector3(p.x, p.y, p.z),
          new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), p.angle), new THREE.Vector3(...p.scale));
        template.traverse(n => {
          if (!n.isMesh || (p.asset === 'banner-mast' && partOf(n, ['banner']))) return;
          if (!batches.has(n.uuid)) batches.set(n.uuid, { node: n, matrices: [], colours: [], near: NEAR.has(p.asset) });
          const batch = batches.get(n.uuid);
          batch.matrices.push(new THREE.Matrix4().multiplyMatrices(matrix, n.matrixWorld));
          // A grove is not one green: the leaves of every tree get their own tone (sysworld-foliage.js).
          const colour = foliageTint(p.asset, n.material?.name, p.x, p.z);
          batch.colours.push(colour || [1, 1, 1]);
        });
      };
      const inCity = placements.filter(p => p.z >= streets.minZ);
      for (const p of inCity) add(p, loaded.get(p.asset));
      for (const p of kitPlacements) if (kit.has(p.asset) && !farKit.has(p.asset)) add(p, kit.get(p.asset));
      for (const { node, matrices, colours, near } of batches.values()) {
        const mesh = new THREE.InstancedMesh(node.geometry, node.material, matrices.length);
        matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
        if (colours.some(c => c[0] !== 1 || c[1] !== 1 || c[2] !== 1)) {
          const buffer = new Float32Array(matrices.length * 3);
          colours.forEach((c, i) => buffer.set(c, i * 3));
          mesh.instanceColor = new THREE.InstancedBufferAttribute(buffer, 3); mesh.instanceColor.needsUpdate = true;
        }
        mesh.castShadow = true; mesh.receiveShadow = true; mesh.userData.near = near; mesh.userData.fixed = true; staticCity.add(mesh);
      }
      // Furniture (phase 6): near and far sets per design instead of one city-wide batch (sysworld-furniture-lod.js).
      furnitureSets = farKit.size ? createFurnitureSets({ pieces: kitPlacements.filter(p => farKit.has(p.asset)), near: kit, far: farKit, isNear: id => NEAR.has(id), tint: (asset, material, p) => foliageTint(asset, material, p.x, p.z) }) : null;
      if (furnitureSets) { furnitureSets.meshes.forEach(m => staticCity.add(m)); furnitureSets.sync(camera.position, 0, true); }
      staticCity.add(footprints);
      if (lod < 2) staticCity.add(flowers);
      draws.bindStreets(staticCity);
      // The banner cloth gets its own instances (sysworld-parts.js); the mast stays in the static batch.
      const masts = kitPlacements.filter(p => p.asset === 'banner-mast' && kit.has(p.asset));
      banners = masts.length ? { parts: createPartInstances(kit.get('banner-mast'), masts.length, { only: ['banner'], movable: ['banner'] }),
        bases: masts.map(p => new THREE.Matrix4().compose(new THREE.Vector3(p.x, p.y, p.z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), p.angle), new THREE.Vector3(1, 1, 1))) } : null;
      if (banners) { banners.parts.meshes.forEach(m => staticCity.add(m)); swingBanners({ strength: 0 }, 0); }
      nearHidden = null;
      for (const d of districts) {
        const mesh = loaded.get(d.asset).clone(true); mesh.position.set(d.x, 0, d.z);
        mesh.userData.district = d.id; landmarks.add(mesh); objects.push(mesh);
      }
      harbourKit.invalidate();
      life?.attachLandmarks(landmarks); drones.setTemplate(loaded.get('service-drone'));
      // Aviation lights stand on the centre of each tower's roof, turned and scaled with the placement (phase 6).
      const roofs = new Map(['data-tower-a', 'data-tower-b'].map(id => [id, roofTop(loaded.get(id))]));
      atmosphere.setAviation(aviationPoints(inCity, roofs));
      renderer.shadowMap.needsUpdate = true; options.onReady?.();
    } catch (e) { if (!disposed && token === generation) options.onError?.(e); }
  }
  function resize() {
    if (disposed) return;
    width = Math.max(1, host.clientWidth); height = Math.max(1, host.clientHeight);
    const dpr = Math.min(devicePixelRatio || 1, tiers[tier].dpr, Math.sqrt(3840 * 2160 / (width * height)));
    renderer.setPixelRatio(dpr); renderer.setSize(width, height, false); composer.setPixelRatio(dpr); composer.setSize(width, height);
    camera.aspect = width / height; camera.updateProjectionMatrix(); rig.lens(view.near);
    hologram.setPointScale(height * dpr); atmosphere.setPointScale(height * dpr); flow.setPointScale(height * dpr); particles.setPointScale(height * dpr);
  }
  function setQuality(value) {
    quality = value in tiers || value === 'auto' ? value : 'auto';
    tier = quality === 'auto' ? 'high' : quality;
    applyTier(); return rebuild();
  }
  function applyTier() {
    const config = tiers[tier];
    renderer.shadowMap.enabled = config.shadow > 0;
    if (config.shadow && sun.shadow.mapSize.x !== config.shadow) {
      sun.shadow.mapSize.set(config.shadow, config.shadow);
      sun.shadow.map?.dispose(); sun.shadow.map = null;
    }
    renderer.shadowMap.needsUpdate = true; bloom.enabled = config.bloom; surfaces.setTier(tier); windows.setTier(tier); harbourKit.setTier(tier, districts); lobbyRender.setTier(tier); harbour.setTier(tier); gulls.setTier(tier); sealife.setTier(tier); particles.setTier(tier); atmosphere.setTier(tier);experience.setTier(tier);weather.setTier(tier);drones.setTier(tier);flow.setTier(tier);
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
    if (reduced) { view.position.copy(end); controls.target.copy(target); view.lookAt(target); controls.update(); rig.toPlan(); Object.assign(visitor, safe); return; }
    const start = view.position.clone();
    const points = worldClear(start, end) ? [start, end] : detour(start, end);
    if (!points) return;
    const lengths = [0];
    for (let i = 1; i < points.length; i++) lengths.push(lengths[i - 1] + points[i - 1].distanceTo(points[i]));
    // The look-at point starts where the view already looks, so the first frame does not turn.
    const reach = Math.max(20, controls.target.distanceTo(start));
    const targetStart = view.getWorldDirection(new THREE.Vector3()).multiplyScalar(reach).add(start);
    flight = { points, lengths, targetStart, end, target: target.clone(), time: 0, duration: points.length === 2 ? 1.6 : 3.2 };
  }
  function settleCamera(){traffic.relocate(visitor,camera.position);camera.position.set(visitor.x,visitor.y,visitor.z);}
  function focus(id) {
    const d = districts.find(d => d.id === id); if (!d) return;
    selected = id; selection.position.set(d.x, .55, d.z); selection.scale.setScalar(d.radius * 1.3); selection.visible = true; tintSelection();
    // The ripple marks the change of selection without touching the camera.
    ripple.position.set(d.x, .62, d.z); ripple.scale.setScalar(d.radius * 1.3 * .35);
    rippleMaterial.uniforms.color.value.setHex(stateColours[districtState[id]] ?? 0x8ee8ee);
    rippleMaterial.uniforms.alpha.value = 0; rippleTime = 0; ripple.visible = !reduced;
    hoverRing.visible = !!hovered && hovered !== selected;
    if (mode === 'street') {
      experience.endRide(); options.onCut?.(); camera.position.set(d.x, 2.4 + groundHeight(d.x, d.z + d.radius + 7), d.z + d.radius + 7); camera.lookAt(d.x, d.height * .4, d.z);
      settleCamera();
    } else {
      flyTo(mapPoint(new THREE.Vector3(d.x + d.radius * 2.7, d.height * .7 + 18, d.z + d.radius * 4)),
        mapPoint(new THREE.Vector3(d.x, d.height * .4, d.z)));
    }
  }
  function setMode(value) {
    const before = mode;
    experience.endRide();
    experience.society.suspend();
    keys.clear(); flight = null; hop.vy = 0; mode = value; controls.enabled = mode === 'orbit' || mode === 'tour';
    visitor.minY=mode==='street'?-2.3:-.4;visitor.ignore=visitor.follow=null;
    visitor.circles[0].r=visitor.reach=mode==='street'?.24:.38;
    if (document.pointerLockElement === canvas) document.exitPointerLock();
    if (mode === 'street') {
      options.onCut?.(); clearHover(); camera.position.set(18, 2.4 + groundHeight(18, 57), 57); camera.lookAt(0, 26, -12);
      settleCamera();
      if (before !== 'street') { if (reduced) rig.cut(); else rig.glide(); }
    } else if (mode !== 'map') {
      settleCamera();
      flyTo(homeAt(), homeLook);
    }
    tourTime = 0; tourIndex = 0; options.onMode?.(mode);
  }
  const cancelTour = () => { flight=null;if (mode === 'tour') { mode = 'orbit'; options.onMode?.(mode); } };
  controls.addEventListener('start', cancelTour);
  function listen(node, event, fn, config) { node.addEventListener(event, fn, config); cleanup.push(() => node.removeEventListener(event, fn, config)); }
  let down = null, dragging = false;
  const euler = new THREE.Euler(0, 0, 0, 'YXZ');
  let steeredAt = -Infinity, lastLobby = null;
  function levelView(dt) { euler.setFromQuaternion(camera.quaternion); euler.x = dt === Infinity ? 0 : easePitch(euler.x, dt); camera.quaternion.setFromEuler(euler); }
  function look(dx, dy) {
    steeredAt = performance.now();
    const k = .0025 * camera.fov / 43;
    euler.setFromQuaternion(camera.quaternion); euler.y -= dx * k; euler.x = THREE.MathUtils.clamp(euler.x - dy * k, -1.35, 1.35);
    camera.quaternion.setFromEuler(euler);
  }
  listen(canvas, 'pointerdown', e => { canvas.focus({ preventScroll: true }); cancelTour(); down = [e.clientX, e.clientY]; dragging = false; if (mode === 'street') canvas.setPointerCapture(e.pointerId); });
  let hovered = null, hoverAt = -1e9;
  function setHover(id) {
    if (id === hovered) return; hovered = id; canvas.style.cursor = id ? 'pointer' : '';
    const d = districts.find(d => d.id === id); hoverRing.visible = !!d && id !== selected;
    if (d) { hoverRing.position.set(d.x, .56, d.z); hoverRing.scale.setScalar(d.radius * 1.3); }
    options.onHover?.(id);
  }
  function clearHover() { setHover(null); }
  function hover(e) {
    if (mode === 'street' || mode === 'map' || down || e.timeStamp - hoverAt < 80) return;
    hoverAt = e.timeStamp; const rect = canvas.getBoundingClientRect();
    pointer.set((e.clientX - rect.left) / rect.width * 2 - 1, 1 - (e.clientY - rect.top) / rect.height * 2);
    ray.setFromCamera(pointer, view); let obj = landRaycast(ray, objects)?.object;
    while (obj && !obj.userData.district) obj = obj.parent;
    setHover(obj?.userData.district || null);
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
      ray.setFromCamera(pointer, view); const hit = landRaycast(ray, objects);
      if (hit) { let obj = hit.object; while (obj && !obj.userData.district) obj = obj.parent; if(obj) options.onSelect?.(obj.userData.district); }
    }
    down = null;
  });
  listen(canvas, 'pointercancel', () => { down = null; keys.clear(); });
  listen(canvas, 'keydown', e => {
    if (e.key === 'Escape') { if (experience.scoping()) experience.endRide(); else setMode('orbit'); e.preventDefault(); return; }
    if (mode === 'street' && ['+', '=', '-'].includes(e.key) && experience.zoom(e.key === '-' ? 240 : -240)) { e.preventDefault(); return; }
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
  listen(canvas, 'wheel', e => { if (mode === 'street' && experience.zoom(e.deltaY)) e.preventDefault(); }, { passive: false });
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
      if (mode === 'tour') {
        tourTime -= dt;
        if (tourTime <= 0) { const id = districts[tourIndex++ % districts.length].id; focus(id); options.onTourFocus?.(id); tourTime = 7; }
      }
      if (flight) {
        travelling=flight;flightTime=flight.time;
        flight.time += dt; const p = Math.min(1, flight.time / flight.duration), eased = p*p*(3-2*p);
        const along=eased*flight.lengths[flight.lengths.length-1];
        let index=0; while(index<flight.points.length-2&&flight.lengths[index+1]<along)index++;
        const span=flight.lengths[index+1]-flight.lengths[index];
        view.position.lerpVectors(flight.points[index],flight.points[index+1],span>0?Math.min(1,(along-flight.lengths[index])/span):1);
        controls.target.lerpVectors(flight.targetStart, flight.target, eased);
        view.lookAt(controls.target);
        if (p === 1) flight = null;
      }else{
        controls.update();
        // The orbit view never dives into the island.
        const floor=terrain.ground(view.position.x,view.position.z)+2.5;
        if(view.position.y<floor){view.position.y=floor;view.lookAt(controls.target);}
      }
      rig.toPlan();
      if(travelling)requested=camera.position.clone();
    }
    plannedAt.copy(camera.position);
    if(!simulate(Math.min(.1,Math.max(0,dt)))){traffic.begin();traffic.propose(visitor,{...camera.position,heading:0},(_,p)=>camera.position.set(p.x,p.y,p.z));traffic.solve(0);}
    // The rendered camera: mapped from the plan camera on the ground, pushed along with it in the orbit views.
    if (mode === 'street') rig.fromPlan(dt);
    else if (camera.position.distanceToSquared(plannedAt) > 1e-10) { mapPoint(camera.position, view.position); view.lookAt(controls.target); }
    if (lobbyRender.update(camera.position, landmarks)) renderer.shadowMap.needsUpdate = true;
    // Entering a lobby on foot levels the view at once: the hall, not its ceiling (phase 6).
    const hall = mode === 'street' && !experience.isRiding() ? experience.lobby() : null;
    if (hall && hall !== lastLobby) levelView(Infinity);
    lastLobby = hall;
    // Small furniture (NEAR) is sub-pixel from the orbit views: hidden above NEAR_HEIGHT, fewer draw calls.
    const far = camera.position.y > NEAR_HEIGHT;
    if (far !== nearHidden) { nearHidden = far; staticCity.traverse(n => { if (n.userData.near) n.visible = !far; }); renderer.shadowMap.needsUpdate = true; }
    furnitureSets?.sync(camera.position, elapsed);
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
      overhead?listenAt.x:camera.position.x,overhead?listenAt.z:camera.position.z);
    const busy = !!options.busy?.();
    if(weather.update(dt,elapsed,!reduced))renderer.shadowMap.needsUpdate=true;
    // A dim idle glow keeps the spire core from going pitch black between jobs;
    // the busy pulse stays the readable signal, reduced motion keeps both off.
    reactorLight.intensity = reduced ? 0 : (busy ? 180 + Math.sin(elapsed*2)*35 : 12);
    atmosphere.setBusy(busy); atmosphere.setCinematic(mode === 'tour'); atmosphere.update(dt, elapsed, camera, !reduced, view); surfaces.update(dt, !reduced);
    companion?.update(dt, !reduced && visible && mode !== 'map' && !options.replaying?.());
    const mood = weather.mood();
    streetDay.value = mood.day;
    flowers.material.color.setScalar(.115 + .8 * mood.day + .12 * mood.evening);
    // City life (phase 4): the atmosphere's wind moves leaves and banners; the atmosphere clock drives the harbour.
    const wind = atmosphere.wind(), seaTime = atmosphere.seaTime?.() ?? elapsed; surfaces.setWind(wind); swingBanners(wind, seaTime);
    harbour.update(seaTime, mood.day, wind, !reduced);
    gulls.update(seaTime, harbour.barge());
    sealife.update(seaTime, camera, !reduced, view);
    particles.setMood(mood.day, mood.weather); particles.update(dt, !reduced, wind);
    // Soundscape (phase 5): one reused frame after the listener (onListener above) and the wind; the audio reads the
    // clocks, trams, the companion's gait, door openness and wind from it. Nothing here allocates.
    if (soundFrame) options.onSoundFrame?.(soundFrame.fill(elapsed, seaTime, wind, mood.weather, reduced));
    flow.update(dt,!reduced,1-(mood.day||0));
    // Window interiors: lit share, lobbies and glass sheen follow the time of day; no motion freezes them.
    windows.setLighting(mood.day, mood.evening, mood.weather === 'clear' ? 0 : 1, scene.fog.color); lobbyRender.setLighting(mood.day); windows.update(dt, !reduced);
    harbourKit.update(camera, mood.day, view);
    if(!reduced){
      // The selection ripple opens out from the district and fades away.
      if(rippleTime<1.4){rippleTime+=dt;const p=Math.min(1,rippleTime/1.4);
        const d=districts.find(d=>d.id===selected);
        if(d){ripple.scale.setScalar(d.radius*1.3*(.35+p*1.05));rippleMaterial.uniforms.alpha.value=(1-p)*.55;}
        if(p>=1)ripple.visible=false;
      }
      // The district beacons breathe so the skyline never looks frozen.
      for(let i=0;i<districts.length;i++){
        const d=districts[i];scratch.position.set(d.x,d.height+2,d.z);
        scratch.scale.setScalar(1+Math.sin(elapsed*1.7+i*1.13)*.13);
        scratch.updateMatrix();beacons.setMatrixAt(i,scratch.matrix);
      }
      beacons.instanceMatrix.needsUpdate=true;
    }
    if (!reduced) ringTime.value += Math.min(.1, Math.max(0, dt));
    const key = [busy, mood.day.toFixed(1), mood.evening.toFixed(1), mood.weather].join();
    bloom.strength = .2 + .15 * (1 - mood.day); bloom.threshold = 1.06 + .26 * THREE.MathUtils.smoothstep(mood.day, 0, 1); renderer.toneMappingExposure = .95 + .05 * (1 - mood.day);
    scene.environmentIntensity = NIGHT_ENV + (.48 - NIGHT_ENV) * mood.day;
    if (key !== moodKey) { moodKey = key; options.onMood?.({ busy, day: mood.day, evening: mood.evening, weather: mood.weather }); }
    hologram.update(dt, camera, !reduced);
    renderer.info.reset(); composer.render(); frames++;
    // Cold shader compilation can occupy the main thread longer than the
    // fetch timeout. Start the optional harbour traffic after that first draw.
    if (frames === 1) { harbour.start(); gulls.start(); sealife.start(); }
    if (quality === 'auto' && dt > 0 && dt < .2 && elapsed - lastQualityChange > 12) {
      measured += dt; sampleFrames++;
      if (sampleFrames >= 180) {
        const avg = measured / sampleFrames, order = ['low','medium','high'], index = order.indexOf(tier);
        const next = avg > .028 && index > 0 ? order[index-1] : avg < .017 && index < 2 ? order[index+1] : tier;
        sampleFrames = 0; measured = 0;
        if(next !== tier) { tier = next; lastQualityChange = elapsed; applyTier(); void rebuild(); }
      }
    }
  }
  function setData(entities, events) {
    life?.setData(entities, events);
    districts.forEach((d, i) => {
      const e = entities.find(e => e.id === d.id);
      districtState[d.id] = !e || e.stale ? 'stale' : e.state === 'error' ? 'error' : e.state === 'running' ? 'running' : 'idle';
      beacons.setColorAt(i, new THREE.Color(stateColours[districtState[d.id]]));
    }); beacons.instanceColor.needsUpdate = true; tintSelection();
  }
  function dispose() {
    if (disposed) return; disposed = true; generation++; abort.abort(); requests.forEach(c => c.abort());
    keys.clear(); if(document.pointerLockElement === canvas) document.exitPointerLock();
    options.signal?.removeEventListener('abort', dispose); cleanup.forEach(fn => fn()); observer?.disconnect(); controls.dispose();
    delete scene.onBeforeRender;
    draws.dispose();
    life?.dispose();companion?.dispose();experience?.dispose();weather.dispose(); hologram.dispose(); drones.dispose();contact.dispose();traffic.dispose(); atmosphere.dispose(); terrain.dispose(); surfaces.dispose(); foliage.dispose(); harbourKit.dispose(); windows.dispose(); lobbyRender.dispose(); harbour.dispose(); gulls.dispose(); sealife.dispose(); particles.dispose(); flow.dispose(); clearGroup(staticCity); clearGroup(landmarks); beacons.dispose();
    geoSet.forEach(g => g.dispose()); matSet.forEach(m => m.dispose());
    composer.passes.forEach(p => p.dispose?.()); composer.dispose(); environment.dispose(); sun.shadow.dispose();
    renderer.dispose(); renderer.forceContextLoss(); canvas.remove(); cache.clear(); materials.clear();
  }
  life = createCityLife(scene, districts, {traffic,society:experience.society,robotURL:options.resourceURL('/3d/system-world/white-robot.glb'), signal:options.signal, onError:options.onRobotError, active:()=>visible&&!failed&&mode!=='map'&&!options.replaying?.(), obstacles, shadows:contact});
  // A missing or broken companion never stops the city from loading.
  companion = createCompanion({scene, resourceURL:options.resourceURL, signal:abort.signal, shadows:contact, onError:options.onCompanionError});
  soundFrame = createSoundFrame({ traffic, experience, companion });
  hologram.setReducedMotion(!!reduced); windows.setReducedMotion(!!reduced);
  try { applyTier(); await rebuild(); } catch(e) { dispose(); throw e; }
  return {
    districts, canvas, update, focus(id) { cancelTour(); focus(id); }, setMode, setQuality, setData, dispose,
    interact(){experience.interact();},socialAction:experience.socialAction,
    visit(id){setMode('street');experience.visit(id);settleCamera();},enter(id){setMode('street');experience.destination(id);settleCamera();},
    setEnvironment(value){weather.set(value);renderer.shadowMap.needsUpdate=true;},
    setVisible(value) { visible = value; if(!value) { simulate(0);experience.suspend();life?.update(0,false);keys.clear(); down = null; if(document.pointerLockElement===canvas) document.exitPointerLock(); } },
    setReducedMotion(value) { reduced = value; hologram.setReducedMotion(!!value); windows.setReducedMotion(!!value);if(value){flight=null;hop.vy=0;experience.endRide();experience.society.suspend();} if(value && mode === 'tour') setMode('orbit'); },
    setHologram(texts, source) { hologram.setTexts(texts, source); experience.setMemory(texts); },
    setWorld(snapshot,replay) { experience.setWorld(snapshot,replay); },
    moveKey(key, pressed) { if(pressed) keys.add(key); else keys.delete(key); },
    lockPointer() { if(mode === 'street') return canvas.requestPointerLock(); },
    project(id) { const d = districts.find(d => d.id === id); if(!d) return null; mapPoint(v.set(d.x,d.height+4,d.z)); const distance = view.position.distanceTo(v); v.project(view); return { x:(v.x+1)*width/2,y:(1-v.y)*height/2,visible:v.z<1 && v.z>-1,distance }; },
    // The frame is read in the same task as the render, so no preserved drawing buffer is needed.
    capture() { if (disposed || failed) return Promise.resolve(null); composer.render(); return new Promise(resolve => canvas.toBlob(resolve, 'image/png')); },
    // Opening shot on first display: a wide glide into the home view; any input cancels it.
    intro() {
      if (reduced || mode !== 'orbit' || disposed) return;
      const end = homeAt();
      view.position.copy(end).sub(homeLook).applyAxisAngle(new THREE.Vector3(0, 1, 0), -.55).multiplyScalar(1.22).add(homeLook); view.position.y += 34;
      view.lookAt(homeLook); controls.target.copy(homeLook); rig.toPlan(); settleCamera(); flyTo(end, homeLook); if (flight) flight.duration = 3.6;
    },
    stats() { return { flying:!!flight,traffic:traffic.stats(),experience:experience.stats(),weather:weather.stats(),life:life?.stats(), hologram:hologram.stats(), furnitureLod:furnitureSets?furnitureSets.stats():null, atmosphere:atmosphere.stats(), surfaces:surfaces.stats(), windows:windows.stats(), harbourKit:harbourKit.stats(), lobbies:lobbyRender.stats(), harbour:harbour.stats(), gulls:gulls.stats(), sealife:sealife.stats(), particles:particles.stats(), furniture:kitPlacements.length-streetPlacements.length,nearHidden,drones:drones.stats(), flow:flow.stats(), companion:companion?.stats(), frames, tier, mode, focusedDistrict: selected, hovered, loadedBytes:loadBytes+harbourKit.bytes()+experience.stats().bytes+surfaces.stats().bytes, cachedModels:cache.size,kitModels:{v1:[...cache.keys()].filter(k=>k.startsWith('v1:')).length,v3:[...cache.keys()].filter(k=>k.startsWith('v3:')).length}, calls:renderer.info.render.calls, triangles:renderer.info.render.triangles, geometries:renderer.info.memory.geometries, position:camera.position.toArray(), view:{position:view.position.toArray(),quaternion:view.quaternion.toArray(),gliding:rig.gliding()}, tessellation:{...tessellation}, pitch:+Math.asin(THREE.MathUtils.clamp(camera.getWorldDirection(new THREE.Vector3()).y,-1,1)).toFixed(3), fov:camera.fov, renderer:renderer.getContext().getParameter(renderer.getContext().getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL || renderer.getContext().RENDERER), disposed }; },
  };
}
