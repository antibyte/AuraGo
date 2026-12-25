// The information terminals: stands, their canvas textures and their E stops.
//
// createTerminalStands({group, load, addStop, traffic, onSound, loadWorld, ground}) -> {start(), setTier(tier),
//   setCanvas(id, canvas), quad(id), update(view), dispose()}
//   load(id, lod) resolves an upright plan-space kit copy, loadWorld(id, lod) a world-space one, ground(x, z) is the
//   island height in world metres; without loadWorld and ground the lighthouse stand is left out. Stops have kind
//   'sea-terminal' and a `screen` whose quad is quad(id): the glass corners in world metres, TL TR BR BL as the
//   reader sees them, or null while the stand is not loaded. setCanvas ignores ids it does not own.
// Every canvas set on a stand gets canvas.swStand = {near, here {x, z}, berths {id: {x, z}}, isles [{id, x, z}],
//   live() -> {people, trams}} in world metres, for the pages (sysworld-terminal.js); near: the viewer is within 25 m.
import * as THREE from 'three';
import { standPoint, toWorld, landAngle } from './sysworld-land.js';
import { planQuad } from './sysworld-stops.js';
import { walkHeight } from './sysworld-island-city-walk.js';
import { ISLES, BERTHS } from './sysworld-isles.js';

// angle: the direction the glass faces (front = sin, cos; 0 = south), so the reader stands on that side.
// Plan metres in the city, world metres at the lighthouse.
export const TERMINALS = Object.freeze([
  { id: 'quay', x: 30, z: 73, angle: 0 },
  { id: 'market', x: 55, z: -51, angle: 0 },
  { id: 'atrium', x: 0, z: -61.5, angle: 0 },
  // on the level landing: a slope along the glass would shear the picture
  { id: 'west', x: -79, z: 7.2, angle: Math.PI / 2 },
  { id: 'plaza', x: 8, z: 32, angle: 0 },
  { id: 'light', x: 66.2, z: 234.6, angle: -2.47, world: true },
].map(Object.freeze));

// The glass in the model's own metres: 0.80 x 0.50, leaning back 38 degrees. TL TR BR BL.
export const GLASS = Object.freeze([[-.4, 1.3126, -.1331], [.4, 1.3126, -.1331], [.4, .9186, .1747], [-.4, .9186, .1747]].map(Object.freeze));
const NEAR = 25, DETAIL = 18, FAR = 150, RANGE = 2.1;

export function createTerminalStands({ group, load, addStop, traffic, loadWorld, ground }) {
  const stands = TERMINALS.filter(def => !def.world || (loadWorld && ground)).map(def => {
    const at = def.world ? { x: def.x, z: def.z } : toWorld(def.x, def.z);
    return { def, at: { x: at.x, z: at.z }, y: 0, quad: null, levels: null, screens: [], canvas: null, texture: null, material: null, info: null };
  });
  const byId = new Map(stands.map(s => [s.def.id, s]));
  let tier = 'high', started = false, disposed = false, sky = null;

  // ---- what the map pages need to know about the world ---------------------------------------------------------
  const berths = Object.fromEntries(BERTHS.map(b => [b.id, { x: b.x, z: b.z }]));
  const isles = ISLES.map(i => ({ id: i.id, x: i.centre[0], z: i.centre[1] }));
  const people = [], trams = [], pool = [], spot = { x: 0, z: 0 };
  function gather(prefix, count, out, used) {
    for (let i = 0; i < count; i++) {
      const body = traffic?.body(prefix + i);
      if (!body || body.enabled === false) continue;
      const p = pool[used] ||= { x: 0, z: 0, heading: 0 };
      toWorld(body.x, body.z, spot);
      p.x = spot.x; p.z = spot.z; p.heading = body.heading + landAngle(body.x, body.z);
      out.push(p);
      used++;
    }
    return used;
  }
  function live() {
    people.length = 0; trams.length = 0;
    let used = gather('resident-', 48, people, 0);
    used = gather('patrol-', 8, people, used);
    gather('tram-', 4, trams, used);
    return { people, trams };
  }
  for (const s of stands) s.info = { near: false, here: s.at, berths, isles, live };

  // ---- the glass -----------------------------------------------------------------------------------------------
  // The grade exposes the city by phase (day .86, evening 1, night 1.8); the glass keeps its own brightness. The
  // kit's screen material shares the sky uniform, whose x is the lamp level of the phase (0, .55, 1).
  function findSky(material) {
    if (sky || !material?.onBeforeCompile) return;
    try {
      const probe = { uniforms: {}, vertexShader: '', fragmentShader: '' };
      material.onBeforeCompile(probe);
      sky = probe.uniforms.swSky || null;
    } catch (_) { /* a material that needs a real shader: the glass keeps one brightness */ }
  }
  const brightness = () => {
    const lamps = sky?.value?.x;
    if (!(lamps >= 0)) return 1;
    return lamps < .55 ? 1.1 - .1 * lamps / .55 : 1 - .38 * Math.min(1, (lamps - .55) / .45);
  };
  function glassMaterial(world) {
    // rough for the lights: a polished glass mirrored the sun and the lamps as white discs over the text
    const material = new THREE.MeshPhysicalMaterial({ color: 0x000000, emissive: 0xffffff, roughness: .62, metalness: 0, envMapIntensity: .2, specularIntensity: .3 });
    material.name = 'terminal-glass';
    if (world) { material.defines = { ...material.defines, SW_WORLD: '' }; material.userData.world = true; }
    // dark until the first picture arrives
    material.emissiveIntensity = 0;
    return material;
  }
  function paint(stand) {
    if (!stand.material || !stand.canvas) return;
    if (stand.texture?.image !== stand.canvas) {
      stand.texture?.dispose();
      const texture = new THREE.CanvasTexture(stand.canvas);
      texture.flipY = false;
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.anisotropy = 8;
      const fresh = !stand.texture;
      stand.texture = texture;
      stand.material.emissiveMap = texture;
      if (fresh) stand.material.needsUpdate = true;
    }
    stand.texture.needsUpdate = true;
  }

  // ---- loading -------------------------------------------------------------------------------------------------
  function cornersOf(stand) {
    const { def } = stand, cos = Math.cos(def.angle), sin = Math.sin(def.angle);
    const turned = GLASS.map(([x, y, z]) => ({ x: def.x + x * cos + z * sin, y: stand.y + y, z: def.z - x * sin + z * cos }));
    return def.world ? turned : planQuad(turned, def.x, def.z);
  }
  async function build(stand) {
    const { def } = stand, fetch = def.world ? loadWorld : load;
    stand.y = def.world ? ground(def.x, def.z) : walkHeight(def.x, def.z);
    const roots = await Promise.all([0, 1, 2].map(lod => fetch('info-terminal', lod)));
    if (disposed) return;
    stand.material = glassMaterial(!!def.world);
    for (const root of roots) {
      root.position.set(def.x, stand.y, def.z);
      root.rotation.y = def.angle;
      root.visible = false;
      root.traverse(n => {
        if (!n.isMesh || n.userData.swName !== 'screen') return;
        findSky(n.material);
        n.material = stand.material;
        n.castShadow = false;
        stand.screens.push(n);
      });
      root.name = 'terminal-' + def.id;
      group.add(root);
    }
    stand.levels = roots;
    stand.quad = cornersOf(stand);
    paint(stand);
    // traffic is the city's plan space; the lighthouse stand has its block in sysworld-isles.js
    if (!def.world) traffic?.solid('terminal:' + def.id, { x: def.x, z: def.z, heading: def.angle, min: [-.46, stand.y - .5, -.4], max: [.46, stand.y + 2.3, .4] });
    addStop({ kind: 'sea-terminal', id: def.id, x: def.x, z: def.z, range: RANGE, world: !!def.world, screen: { quad: () => stand.quad, fill: .86 } });
  }

  return {
    start() {
      if (started || disposed) return;
      started = true;
      for (const stand of stands) build(stand).catch(error => console.warn('System World: terminal ' + stand.def.id + ' unavailable', error));
    },
    setTier(next) { tier = next; },
    setCanvas(id, canvas) {
      const stand = byId.get(id);
      if (!stand || !canvas || disposed) return;
      canvas.swStand = stand.info;
      stand.canvas = canvas;
      paint(stand);
    },
    quad: id => byId.get(id)?.quad || null,
    update(view) {
      if (disposed || !view) return;
      const glow = brightness(), eye = view.position;
      for (let i = 0; i < stands.length; i++) {
        const stand = stands[i], distance = Math.hypot(eye.x - stand.at.x, eye.z - stand.at.z);
        stand.info.near = distance < NEAR;
        if (!stand.levels) continue;
        const level = distance > FAR ? -1 : distance > DETAIL ? 2 : tier === 'low' ? 1 : 0;
        for (let k = 0; k < 3; k++) stand.levels[k].visible = k === level;
        stand.material.emissiveIntensity = stand.texture ? glow : 0;
      }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      for (const stand of stands) {
        traffic?.removeSolid('terminal:' + stand.def.id);
        // geometry and materials of the model belong to the kit; the glass is ours
        for (const root of stand.levels || []) group.remove(root);
        stand.texture?.dispose();
        stand.material?.dispose();
        stand.levels = stand.canvas = stand.texture = stand.material = stand.quad = null;
        stand.screens.length = 0;
      }
    },
  };
}
