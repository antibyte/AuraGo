// Materials of the island's model kit, keyed by the names the Blender sources use (island/kit.py). They are three's
// standard and physical materials (lights, shadows, environment) with the surface worked out in
// sysworld-materials-shaders.js. Everything that changes with the time of day or with activity is a uniform.
// The same material serves plan space (bent by sysworld-land-view.js) and, with defines.SW_WORLD, world space.
import { PHASES } from './sysworld-phases.js';
import { createMaterialSets, createNoiseTexture } from './sysworld-terrain-textures.js';
import { prepare, splitGlass, lightCores } from './sysworld-materials-geometry.js';
import * as G from './sysworld-materials-shaders.js';
import * as GLASS from './sysworld-materials-glass.js';
import { roomOf, enterRoom, createRooms, addRoomLight } from './sysworld-materials-room.js';

const K = G.KIND;
// kind, picture set, tile in metres, base roughness, tint (linear), normal strength, extras
const TABLE = {
  stone: { kind: K.stone, set: 'travertine', tile: 2.2, rough: .40, tint: [1.16, 1.13, 1.08], bump: .55 },
  plaster: { kind: K.picture, set: 'plaster', tile: 2.0, rough: .72, tint: [.94, .915, .86], bump: .22 },
  lime: { kind: K.plain, rough: .80, tint: [.90, .86, .79], bump: .30 },
  ashlar: { kind: K.picture, set: 'ashlar', tile: 3.0, rough: .80, tint: [1.26, 1.17, 1.01], bump: .8 },
  paving: { kind: K.paving, set: 'travertine', tile: 2.0, rough: .30, tint: [.72, .70, .67], bump: .5 },
  soil: { kind: K.picture, set: 'soil', tile: 1.4, rough: .97, tint: [.95, .86, .76], bump: .8 },
  bronze: { kind: K.metal, set: 'bronze', tile: 1.1, rough: .32, metal: 1, tint: [.86, .59, .30], bump: .12 },
  copper: { kind: K.metal, set: 'bronze', tile: .9, rough: .44, metal: 1, tint: [.86, .47, .31], bump: .22 },
  steel: { kind: K.metal, set: 'bronze', tile: 1.3, rough: .30, metal: 1, tint: [.58, .59, .60], bump: .15 },
  wood: { kind: K.wood, set: 'teak', tile: 1.2, rough: .40, tint: [.96, .93, .9], bump: .45 },
  fabric: { kind: K.cloth, set: 'linen', tile: .55, rough: .88, tint: [.80, .72, .57], bump: .8, cloth: true },
  linen: { kind: K.cloth, set: 'linen', tile: .55, rough: .88, tint: [.80, .72, .57], bump: .8, side: 2 },
  red: { kind: K.cloth, set: 'linen', tile: .55, rough: .86, tint: [.46, .040, .028], bump: .8, cloth: true },
  water: { kind: K.water, rough: .045, tint: [.02, .12, .14] },
  dark: { kind: K.plain, rough: .40, metal: .35, tint: [.030, .026, .022], bump: .5 },
  white: { kind: K.plain, rough: .26, tint: [.92, .89, .84], bump: .04, coat: [1, .08] },
  visor: { kind: K.plain, rough: .07, tint: [.002, .003, .005], bump: 0, coat: [.6, .04], env: .35 },
  rubber: { kind: K.plain, rough: .76, tint: [.017, .017, .019], bump: .6 },
  rope: { kind: K.plain, rough: .92, tint: [.32, .235, .12], bump: 1.4 },
  leather: { kind: K.plain, rough: .52, tint: [.16, .070, .030], bump: .9 },
  terracotta: { kind: K.plain, rough: .74, tint: [.46, .165, .072], bump: .9 },
  leaf: { kind: K.plain, rough: .58, tint: [.045, .125, .018], bump: 1.0, side: 2 },
  warm: { kind: K.warm, rough: .35, tint: [1, 1, 1] },
  aqua: { kind: K.aqua, rough: .30, tint: [1, 1, 1] },
  glass: { glass: true },
  dome: { clear: true },
  flask: { clear: true, flask: true },
  // The race boat, the games hall, the booth and the terminals.
  satin: { kind: K.metal, set: 'bronze', tile: 1.1, rough: .58, metal: 1, tint: [.80, .56, .30], bump: .10 },
  lacquer: { kind: K.plain, rough: .16, tint: [.42, .018, .016], bump: .03, coat: [1, .05] },
  mahogany: { kind: K.wood, set: 'teak', tile: .9, rough: .22, tint: [.62, .26, .15], bump: .16, coat: [1, .06] },
  hide: { kind: K.plain, rough: .50, tint: [.78, .69, .55], bump: .5 },
  maple: { kind: K.plain, rough: .34, tint: [.78, .60, .36], bump: .1, coat: [.7, .10] },
  print: { kind: K.plain, rough: .34, tint: [.08, .10, .18], bump: 0 },
  carpet: { kind: K.cloth, set: 'linen', tile: .5, rough: .96, tint: [.07, .055, .11], bump: .9 },
  screen: { kind: K.plain, rough: .12, tint: [.006, .012, .016], bump: 0, coat: [1, .04] },
};
export const MATERIAL_NAMES = Object.freeze(Object.keys(TABLE));
const ACTIVE = new Set(['warm', 'aqua', 'glass', 'dome']);
// glass of these is a wall with rooms behind it; the glass of everything else is a window to look through
const BUILDINGS = new Set(['agent-spire', 'knowledge-atrium', 'operations-beacon', 'compute-foundry', 'integration-gate', 'mission-terminal', 'memory-archive']);

// load(file, 'json' | 'blob' | 'buffer') fetches a file below /3d/system-world/; only needed without `sets`
export async function createMaterials({ THREE, renderer, quality = 'high', phase = 'day', reduced = false, sets = null, noise = null, load = null }) {
  const level = { low: 0, medium: 1, high: 2, ultra: 3 }[quality] ?? 2;
  const ownSets = !sets, ownNoise = !noise;
  sets ||= await createMaterialSets({ renderer, quality, load });
  await sets.ready;
  noise ||= createNoiseTexture();
  const rooms = { value: createRooms() };

  const shared = {
    ...sets.uniforms, swNoise: { value: noise }, swTime: { value: 0 },
    swSunDir: { value: new THREE.Vector3(0, 1, 0) }, swSunLight: { value: new THREE.Vector3() }, swSky: { value: new THREE.Vector4() },
  };
  const noFade = { value: new THREE.Vector2() };
  const cache = new Map(), activities = new Map(), programs = new Set();

  function activity(id) {
    if (!activities.has(id)) activities.set(id, { target: 0, uniform: { value: 0 } });
    return activities.get(id);
  }

  function build(name, spec, { world, id, fade }) {
    const family = spec.glass ? 'glass' : spec.clear ? 'clear' : spec.coat ? 'coat' : spec.cloth ? 'cloth' : 'surface';
    const material = spec.coat ? new THREE.MeshPhysicalMaterial({ clearcoat: spec.coat[0], clearcoatRoughness: spec.coat[1] })
      : new THREE.MeshStandardMaterial();
    material.name = name;
    material.vertexColors = !spec.glass && !spec.clear;
    material.defines = { ...material.defines, SW_Q: level };
    if (spec.glass) material.defines.SW_GLASS = '';
    if (spec.coat) material.defines.SW_COAT = '';
    if (spec.env) material.envMapIntensity = spec.env;
    if (name === 'aqua' && id.startsWith('robot-')) material.defines.SW_SIGNAL = '';
    if (spec.cloth) { material.defines.SW_CLOTH = ''; material.side = THREE.DoubleSide; }
    if (spec.side) material.side = THREE.DoubleSide;
    if (spec.clear) {
      material.defines.SW_CLEAR = '';
      if (spec.flask) material.defines.SW_FLASK = '';
      Object.assign(material, {
        transparent: true, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 1.6,
        blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      });
    }
    if (world) { material.defines.SW_WORLD = ''; material.userData.world = true; }
    const own = { swFade: fade || noFade, swActivity: id ? activity(id).uniform : { value: 0 } };
    if (!spec.glass && !spec.clear) {
      Object.assign(own, {
        swKind: { value: spec.kind }, swLayer: { value: spec.set ? sets.layerIndex[spec.set] : 0 }, swTile: { value: spec.tile || 1 },
        swRough: { value: spec.rough }, swMetal: { value: spec.metal || 0 }, swBump: { value: spec.bump || 0 },
        swTint: { value: new THREE.Vector3(...spec.tint) },
      });
    }
    const pars = spec.glass ? GLASS.GLASS_PARS : spec.clear ? GLASS.CLEAR_PARS : G.SURFACE_PARS;
    const main = spec.glass ? GLASS.GLASS_MAIN : spec.clear ? GLASS.CLEAR_MAIN : G.SURFACE_MAIN;
    material.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, shared, own);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>' + G.VERTEX_PARS)
        .replace('#include <begin_vertex>', G.VERTEX_MAIN);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\n' + pars)
        .replace('#include <clipping_planes_fragment>', '#include <clipping_planes_fragment>\nswDiscardFaded();')
        .replace('#include <normal_fragment_maps>', main);
      if (!spec.glass && !spec.clear) shader.fragmentShader = shader.fragmentShader.replace('#include <aomap_fragment>', G.SURFACE_AO);
      if (!spec.glass && !spec.clear) addRoomLight(shader, rooms, G.SURFACE_AO);
    };
    const variant = material.defines.SW_SIGNAL === '' ? '-signal' : spec.flask ? '-flask' : '';
    material.customProgramCacheKey = () => 'sysworld-model-' + family + variant;
    programs.add(family + (world ? '-world' : ''));
    return material;
  }

  function get(name, { world = false, id = '', fade = null } = {}) {
    const spec = TABLE[name];
    if (!spec) throw Error('sysworld materials: unknown material "' + name + '"');
    const who = ACTIVE.has(name) ? id : '';
    const key = name + '|' + (world ? 'w' : 'p') + '|' + who + '|' + (fade ? fade.key : '');
    let material = cache.get(key);
    if (!material) {
      material = build(name, spec, { world, id: who, fade });
      material.userData.fadeKey = fade?.key;
      cache.set(key, material);
    }
    return material;
  }

  // Shadows of moving cloth move with it.
  const depths = new Map();
  function clothDepth(world) {
    let depth = depths.get(world);
    if (depth) return depth;
    depth = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
    depth.defines = { SW_CLOTH: '', ...(world ? { SW_WORLD: '' } : {}) };
    depth.onBeforeCompile = shader => {
      shader.uniforms.swTime = shared.swTime;
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>' + G.VERTEX_PARS)
        .replace('#include <begin_vertex>', G.VERTEX_MAIN);
    };
    depth.customProgramCacheKey = () => 'sysworld-model-depth';
    depths.set(world, depth);
    return depth;
  }

  /* Replaces every material below `root` by the island material of the same name. Geometry is expected in metres
     (sysworld-kit.js bakes the packed, quantised meshes). `id` names the design: it decides whether glass has rooms
     behind it and which activity the lights follow. */
  function apply(root, { id = '', world = false, fade = null } = {}) {
    const meshes = [], matrix = new THREE.Matrix4();
    root.updateMatrixWorld(true);
    const inverse = root.matrixWorld.clone().invert();
    root.traverse(n => { if (n.isMesh) meshes.push(n); });
    for (const mesh of meshes) mesh.userData.swName ||= mesh.material.name;
    const cores = BUILDINGS.has(id) ? lightCores(root) : [];
    for (const mesh of meshes) {
      let name = mesh.userData.swName;
      if (!TABLE[name]) continue;
      prepare(mesh.geometry, name);
      const dress = (target, material) => {
        target.userData.swName = material;
        // a part with a pivot of its own (a door leaf) has its lamps around itself
        matrix.multiplyMatrices(inverse, target.parent ? target.parent.matrixWorld : target.matrixWorld);
        if (!ACTIVE.has(material)) enterRoom(target.geometry, roomOf(id, Math.hypot(matrix.elements[12], matrix.elements[13], matrix.elements[14]) > .01));
        target.material = get(material, { world, id, fade });
        target.castShadow = !TABLE[material].clear;
        target.receiveShadow = true;
        if (world) target.userData.world = true;
        if (TABLE[material].cloth) target.customDepthMaterial = clothDepth(world);
        else if (world && !TABLE[material].clear) target.customDepthMaterial = worldDepth();
      };
      if (name === 'glass') {
        const { inside, clear } = splitGlass(mesh.geometry, cores, !BUILDINGS.has(id), matrix.multiplyMatrices(inverse, mesh.matrixWorld));
        if (!inside) name = 'dome';
        else if (clear) {
          const pane = new THREE.Mesh(clear);
          pane.name = mesh.name + '_panes';
          mesh.geometry = inside;
          dress(pane, 'dome');
          mesh.add(pane);
        }
      }
      dress(mesh, name);
    }
    return root;
  }

  let flat = null;
  function worldDepth() {
    return flat ||= Object.assign(new THREE.MeshDepthMaterial(), { defines: { SW_WORLD: '' } });
  }

  function setPhase(next) {
    const p = typeof next === 'string' ? PHASES[next] : next;
    shared.swSunDir.value.set(p.sun[0], p.sun[1], p.sun[2]).normalize();
    shared.swSunLight.value.set(p.sunColor[0], p.sunColor[1], p.sunColor[2]).multiplyScalar(p.sunPower);
    const rooms = Math.min(.7, Math.max(.1, .1 + .9 * p.lamps - .3 * p.stars));
    shared.swSky.value.set(p.lamps, p.stars > .5 ? (p.stars - .5) * 2 : 0, p.warmth, rooms);
  }
  setPhase(phase);

  return {
    get, apply, setPhase, sets,
    setReduced(value) { reduced = !!value; },
    setActivity(id, value) { activity(id).target = Math.min(1, Math.max(0, value)); },
    update(dt, elapsed) {
      // reduced motion: cloth, water and light pulses stand still
      if (!reduced) shared.swTime.value = elapsed % 3600;
      const step = Math.min(1, dt * 2);
      for (const a of activities.values()) a.uniform.value += (a.target - a.uniform.value) * step;
    },
    // forgets the materials of one cross-fade
    release(fade) {
      for (const [key, material] of cache) if (material.userData.fadeKey === fade.key) { material.dispose(); cache.delete(key); }
    },
    stats: () => ({
      materials: cache.size, families: [...programs].sort(),
      textureBytes: ownSets ? sets.bytes : 0, noiseBytes: Math.round(256 * 256 * 4 * 4 / 3),
    }),
    dispose() {
      for (const material of cache.values()) material.dispose();
      for (const depth of depths.values()) depth.dispose();
      flat?.dispose();
      rooms.value.dispose();
      cache.clear(); depths.clear(); activities.clear();
      if (ownSets) sets.dispose();
      if (ownNoise) noise.dispose();
    },
  };
}
