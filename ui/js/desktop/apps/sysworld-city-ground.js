// The ground of the island city: paving, terraces, stairs, canal basins, bridges, quay, tram track, planted beds.
// Everything that is stone, brass, wood or soil; the water belongs to sysworld-water-*.js.
//
// createCityGround({materials, sets, kit, quality, land, reduced})
//   materials  createMaterials() of the island; sets its texture arrays (default materials.sets); kit createKit()
//   land       the terrain (anything with heightAt(worldX, worldZ) in world metres)
// returns {group, ready, setPhase(phase), setWet(0..1), update(dt, elapsed, viewCamera), plantSpots, colliders,
// supports(x, z), contact, stats(), dispose()} plus spouts and basins for the water renderer. Lists are complete
// when `ready` resolves. All positions are plan space; plan y is measured above the draped ground.
import * as THREE from 'three';
import { PHASES } from './sysworld-phases.js';
import { installLand } from './sysworld-land-view.js';
import { mapPoint, unmapPoint, landScale, landAngle, CITY } from './sysworld-land.js';
import { createNoiseTexture } from './sysworld-terrain-textures.js';
import { LAMPS, RESERVED } from './sysworld-furnishing.js';
import * as G from './sysworld-city-ground-shaders.js';
import * as S from './sysworld-city-stone-shaders.js';
import { planY, terraceOf, streetRegion, canalOpen, floorWorld, archHeight, climbsWall } from './sysworld-city-plan.js';
import { createBuilder, createMason, createTrim } from './sysworld-city-mesh.js';
import { createBag } from './sysworld-city-kitbag.js';
import { buildFloor, plotSettings, groundMap, wallShades } from './sysworld-city-paving.js';
import { buildWalls } from './sysworld-city-walls.js';
import { buildCanals } from './sysworld-city-canals.js';
import { buildQuay, buildRim } from './sysworld-city-edges.js';
import { buildBeds } from './sysworld-city-beds.js';
import { createGarden, plantTrees } from './sysworld-city-garden.js';
import { obstacles } from './sysworld-city-space.js';
import { createPieces, kitAttributes } from './sysworld-city-pieces.js';

const LAMP_SLOTS = 14, BUDGET_MS = 10;
const pause = () => new Promise(resolve => setTimeout(resolve, 0));

export function createCityGround({ materials, sets = null, kit, quality = 'high', land = null, reduced = false }) {
  installLand(THREE);
  const textures = sets || materials.sets;
  const group = new THREE.Group();
  group.name = 'sysworld-city-ground';
  const bag = createBag(), owned = [], meshes = [];
  const noise = createNoiseTexture(0x2c17);
  const blank = new THREE.DataTexture(new Uint8Array(4), 1, 1);
  blank.needsUpdate = true;
  const settings = plotSettings();
  const shared = {
    swColor: { value: textures.color }, swDetail: { value: textures.detail }, swNoise: { value: noise }, swMap: { value: blank },
    swWet: { value: 0 }, swTime: { value: 0 }, swSunLight: { value: new THREE.Vector3() }, swGlowUniform: { value: new THREE.Vector4() },
    swPlot: { value: settings.type }, swCentre: { value: settings.centre },
    swLamps: { value: Array.from({ length: LAMP_SLOTS }, () => new THREE.Vector3(0, -1e4, 0)) },
  };

  function material(name, parts) {
    const m = new THREE.MeshStandardMaterial();
    m.name = 'sysworld-city-' + name;
    m.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, shared);
      shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>' + parts.vertexPars)
        .replace('#include <begin_vertex>', parts.vertex);
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\n' + parts.pars)
        .replace('#include <normal_fragment_maps>', parts.main)
        .replace('#include <aomap_fragment>', parts.ao);
    };
    m.customProgramCacheKey = () => 'sysworld-city-' + name;
    owned.push(m);
    return m;
  }
  const ground = material('ground', { vertexPars: G.GROUND_VERTEX_PARS, vertex: G.GROUND_VERTEX, pars: G.GROUND_PARS, main: G.GROUND_MAIN, ao: G.GROUND_AO });
  const stone = material('stone', { vertexPars: S.STONE_VERTEX_PARS, vertex: S.STONE_VERTEX, pars: S.STONE_PARS, main: S.STONE_MAIN, ao: S.STONE_AO });

  const dress = (list, pick, casts) => {
    for (const { name, geometry } of list) {
      const mesh = new THREE.Mesh(geometry, pick(name, geometry));
      mesh.name = 'sysworld-city-' + name;
      mesh.castShadow = casts;
      mesh.receiveShadow = true;
      mesh.matrixAutoUpdate = false;
      group.add(mesh);
      meshes.push(mesh);
    }
  };

  let pieces = null, disposed = false, stats = { slices: [] }, summary = {}, lawnAt = () => false;
  const lampAt = [], lampOrder = [], eye = new THREE.Vector3(1e9, 0, 0), probe = new THREE.Vector3();

  async function build() {
    await pause();
    const started = performance.now();
    let mark = started;
    const slice = async name => {
      stats.slices.push([name, +(performance.now() - mark).toFixed(1)]);
      await pause();
      mark = performance.now();
    };
    const stoneBuilder = createBuilder({ tags: 4 }), groundBuilder = createBuilder({ zones: true }), trimBuilder = createBuilder({ tags: 0, sectors: false });
    const mason = createMason(stoneBuilder, { quality }), trim = createTrim(trimBuilder);
    // runs a builder, handing the frame back whenever a few milliseconds have passed
    const run = async (name, steps) => {
      let step = steps.next(), longest = 0;
      while (!step.done) {
        step = steps.next();
        if (performance.now() - mark > BUDGET_MS) {
          longest = Math.max(longest, performance.now() - mark);
          await pause();
          mark = performance.now();
        }
      }
      stats.slices.push([name, +Math.max(longest, performance.now() - mark).toFixed(1)]);
      await pause();
      mark = performance.now();
      return step.value;
    };
    await run('floor', buildFloor(groundBuilder, quality));
    obstacles();                        // the furnishing rules and walking graph, cached for everything below
    await slice('obstacles');
    await run('walls', buildWalls(mason, trim, bag, quality));
    await run('canals', buildCanals(mason, trim, stoneBuilder, groundBuilder, bag, quality));
    buildQuay(mason, trim, bag, quality);
    if (land?.heightAt) buildRim(mason, groundBuilder, bag, (x, z) => land.heightAt(x, z), quality);
    await slice('edges');
    const fixed = await run('beds', buildBeds(mason, groundBuilder, bag, quality));
    stats.gardenFrom = bag.plantSpots.length;   // everything planted after this is the garden pass
    const garden = createGarden(groundBuilder, stoneBuilder, mason, bag, quality);
    const planted = plantTrees(bag);
    await slice('trees');
    await run('garden', garden.build(fixed.taken));
    const green = garden.result();
    lawnAt = green.lawn;
    summary = { pergolas: fixed.pergolas, basins: fixed.basins, ...planted, plantedMin: +green.shareMin.toFixed(2), plantedMean: +green.shareMean.toFixed(2) };
    for (const f of bag.fountains) {
      mapPoint(probe.set(f.x, planY(f.x, f.z, f.Y), f.z));
      api.fountains.push({ x: probe.x, y: probe.y, z: probe.z, kind: 'kinetic-fountain', scale: landScale(f.x, f.z), angle: -landAngle(f.x, f.z) });
    }
    await slice('grass mask');
    if (disposed) return;

    dress(groundBuilder.geometries(), () => ground, false);
    for (const mesh of meshes) mesh.renderOrder = 1;   // after what stands on it, so hidden paving is never shaded
    await slice('ground buffers');
    dress(stoneBuilder.geometries(), () => stone, true);
    await slice('stone buffers');
    dress(trimBuilder.geometries(), (name, geometry) => {
      kitAttributes(geometry);
      return materials.get(name, name === 'warm' ? { id: 'city' } : {});
    }, true);

    for (const p of LAMPS) bag.lamp(p.x + 1.9, p.z, terraceOrStreet(p.x, p.z) + 6.3, 9, 1);
    for (const r of RESERVED) if (r.id.startsWith('quay-lantern')) bag.lamp(r.x, r.z, floorWorld(r.x, r.z) + 1.6, 6, .9);
    for (const l of bag.lamps) {
      probe.set(l.x, planY(l.x, l.z, l.Y), l.z);
      lampAt.push(mapPoint(probe).clone());
    }
    shared.swMap.value = groundMap({
      shades: [...wallShades(), ...bag.shades], damps: bag.damps, lamps: bag.lamps.map(l => [l.x, l.z, l.reach, l.strength]),
    });
    await slice('ground map');
    stats.buildMs = +(performance.now() - started).toFixed(1);
    // the low tier stands a plain pier (it carries a lamp pearl) where the others set lanterns and urns
    const { 'quay-lantern': lanterns = [], 'balustrade-urn': urns = [], ...rest } = bag.pieces;
    const placements = quality === 'low' ? { ...rest, 'balustrade-pier': [...(rest['balustrade-pier'] || []), ...lanterns, ...urns] } : bag.pieces;
    pieces = await createPieces({ kit, placements, quality, group });
    eye.set(1e9, 0, 0);
    stats.readyMs = +(performance.now() - started).toFixed(1);
  }
  const terraceOrStreet = (x, z) => (streetRegion(x) ? floorWorld(x, z) : terraceOf(z));

  function setPhase(phase) {
    const p = typeof phase === 'string' ? PHASES[phase] : phase;
    shared.swSunLight.value.set(p.sunColor[0], p.sunColor[1], p.sunColor[2]).multiplyScalar(p.sunPower);
    const night = p.stars > .5 ? Math.min(1, (p.stars - .5) * 2) : 0;
    // lamps, pools of light, warmth, the brass inlay of the track
    shared.swGlowUniform.value.set(p.lamps, night + p.lamps * .08, p.warmth, p.lamps * (.25 + .75 * night));
  }
  setPhase('day');

  // the lamps nearest the eye mirror in the stone
  function pickLamps(from) {
    lampOrder.length = 0;
    for (let i = 0; i < lampAt.length; i++) lampOrder.push(i);
    lampOrder.sort((a, b) => lampAt[a].distanceToSquared(from) - lampAt[b].distanceToSquared(from));
    for (let k = 0; k < LAMP_SLOTS; k++) {
      const i = lampOrder[k];
      if (i === undefined) shared.swLamps.value[k].set(0, -1e4, 0); else shared.swLamps.value[k].copy(lampAt[i]);
    }
  }

  const position = new THREE.Vector3();
  const api = {
    group,
    materials: [ground, stone],
    plantSpots: bag.plantSpots, colliders: bag.colliders, contact: bag.contact, spouts: bag.spouts, basins: bag.basins,
    ready: null,
    fountains: [],
    // the meadow's grass also grows on the city's lawns: hand the result to plants.addGrass() once `ready`
    grassField(terrain) {
      const plan = { x: 0, y: 0, z: 0 };
      const inCity = (x, z) => {
        if (Math.abs(x) > 150 || Math.abs(z) > 150) return false;
        unmapPoint({ x, y: 0, z }, plan);
        return plan.x > CITY[0] && plan.x < CITY[2] && plan.z > CITY[1] && plan.z < CITY[3];
      };
      return {
        ...terrain,
        heightAt: (x, z) => (inCity(x, z) ? (lawnAt(plan.x, plan.z) ? floorWorld(plan.x, plan.z) + .05 : -100) : terrain.heightAt(x, z)),
        maskAt: (x, z, out) => (inCity(x, z) ? [0, lawnAt(plan.x, plan.z) ? .34 : 0, 0] : terrain.maskAt(x, z, out)),
        normalAt: (x, z, out) => (inCity(x, z) ? [0, 1, 0] : terrain.normalAt(x, z, out)),
      };
    },
    setPhase,
    setWet(value) { shared.swWet.value = Math.min(1, Math.max(0, value)); },
    update(dt, elapsed, viewCamera) {
      if (!reduced) shared.swTime.value = elapsed % 3600;
      if (!viewCamera || !pieces) return;
      position.setFromMatrixPosition(viewCamera.matrixWorld);
      if (position.distanceToSquared(eye) < 2.25) return;
      eye.copy(position);
      pieces.update(eye);
      pickLamps(eye);
    },
    // walkable plan height above the paving: the footbridge, the grand stairs and the flat terraces
    supports(x, z) {
      for (const s of bag.supports) {
        if (x < s.x0 || x > s.x1 || z < s.z0 || z > s.z1) continue;
        return s.arch ? archHeight(x, z) + .012 : planY(x, z, s.Y(x));
      }
      if (streetRegion(x) || canalOpen(x, z)) return 0;
      const h = planY(x, z, terraceOf(z));
      return Math.abs(h) < 1e-3 ? 0 : h;
    },
    climbsWall,
    stats() {
      let triangles = 0, bytes = 0;
      for (const mesh of meshes) {
        const g = mesh.geometry;
        triangles += g.index.count / 3;
        bytes += g.index.array.byteLength;
        for (const key in g.attributes) bytes += g.attributes[key].array.byteLength;
      }
      const kitStats = pieces ? pieces.stats() : { triangles: 0, draws: 0, instances: 0 };
      return {
        ...stats, ...summary, meshTriangles: triangles, kitTriangles: kitStats.triangles, triangles: triangles + kitStats.triangles,
        draws: meshes.length + kitStats.draws, kitInstances: kitStats.instances, bufferBytes: bytes,
        textureBytes: Math.round((256 * 256 + shared.swMap.value.image.width ** 2) * 4 * 4 / 3),
        colliders: bag.colliders.length, plantSpots: bag.plantSpots.length, lamps: lampAt.length,
      };
    },
    dispose() {
      disposed = true;
      pieces?.dispose();
      for (const mesh of meshes) mesh.geometry.dispose();
      for (const m of owned) m.dispose();
      noise.dispose(); blank.dispose();
      if (shared.swMap.value !== blank) shared.swMap.value.dispose();
      meshes.length = 0;
      group.clear();
      group.removeFromParent();
    },
  };
  api.ready = build();
  return api;
}
