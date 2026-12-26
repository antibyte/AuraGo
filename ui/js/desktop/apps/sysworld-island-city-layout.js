// What stands where in the island city (pure): district anchors, furniture and lamps of the kit, trees, boats,
// and the solids of everything that stands. Plan metres; boats are placed on the sea in world metres.
import { furnishing, LAMPS, RESERVED } from './sysworld-furnishing.js';
import { toWorld, landAngle } from './sysworld-land.js';
import { walkHeight, onWater, canalSolids, openStairHeads } from './sysworld-island-city-walk.js';
import { wallBands } from './sysworld-city-plan.js';

export const districts = Object.freeze([
  { id: 'agent', asset: 'agent-spire', x: 0, z: -12, height: 103, radius: 14 },
  { id: 'infra', asset: 'compute-foundry', x: -43, z: -53, height: 25, radius: 13 },
  { id: 'integrations', asset: 'integration-gate', x: 43, z: -10, height: 45, radius: 14 },
  { id: 'missions', asset: 'mission-terminal', x: 43, z: 36, height: 28, radius: 18 },
  { id: 'memory', asset: 'memory-archive', x: -43, z: -10, height: 22, radius: 16 },
  { id: 'graph', asset: 'knowledge-atrium', x: -43, z: 36, height: 33, radius: 13 },
  { id: 'operations', asset: 'operations-beacon', x: 0, z: 36, height: 29, radius: 6 },
].map(d => Object.freeze(d)));

const inWall = (x, z) => wallBands().some(r => x > r[0] - .6 && x < r[2] + .6 && z > r[1] - .6 && z < r[3] + .6);
const fits = (x, z) => !onWater(x, z, 1) && !inWall(x, z);

// Designs that become plants; the plant system draws them with wind and seasons of light.
const DROPPED = new Set(['zebra-sign']);
// Kit designs that cast no shadow: thin or small, their shadow is noise in the far cascades.
export const NO_SHADOW = new Set(['street-lamp', 'bollard', 'litter-bin', 'mooring-post', 'info-pylon', 'utility-cabinet', 'quay-lantern', 'charge-post']);
// Sub-pixel from the orbit views: hidden when the camera is high.
export const SMALL = new Set(['bollard', 'litter-bin', 'utility-cabinet', 'mooring-post', 'charge-post', 'info-pylon']);
// Trunk and post radii for the things the kit manifest gives no collider for.
const RESERVED_ASSETS = new Set(['garden', 'bench', 'arcade', 'quay-lantern', 'planter']);

let cache = null;
export function cityItems() {
  if (cache) return cache;
  const items = [], trees = [];
  for (const f of furnishing()) {
    if (f.area === 'neon' || DROPPED.has(f.asset) || !fits(f.x, f.z)) continue;
    // trees are planted by the city ground (sysworld-city-garden.js decides the species); here only their trunks
    if (f.asset.startsWith('tree-')) { trees.push({ x: f.x, z: f.z, y: walkHeight(f.x, f.z) }); continue; }
    items.push({ asset: f.asset, x: f.x, z: f.z, y: walkHeight(f.x, f.z), angle: f.angle });
  }
  for (const r of RESERVED) {
    const asset = r.id.replace(/-\d+$/, '').replace('garden-bench', 'bench');
    if (!RESERVED_ASSETS.has(asset) || !fits(r.x, r.z)) continue;
    items.push({ asset, x: r.x, z: r.z, y: walkHeight(r.x, r.z), angle: r.angle });
  }
  const lamps = [];
  for (const p of LAMPS) if (fits(p.x, p.z)) {
    const lamp = { asset: 'street-lamp', x: p.x, z: p.z, y: walkHeight(p.x, p.z), angle: 0 };
    lamps.push(lamp); items.push(lamp);
  }
  return (cache = Object.freeze({ items: Object.freeze(items), trees: Object.freeze(trees), lamps: Object.freeze(lamps) }));
}

// Boats moored along the quay: world space, on the water south of the quay wall, lying along it.
// The berth at x 29 belongs to the race boat (sysworld-isles.js HARBOUR_PLAN).
const BOATS = [['gondola', -52, 84.2], ['sail-skiff', -34, 85.5], ['harbour-launch', -9, 86], ['gondola', 9, 83.8],
  ['gondola', 51, 84]];
export const boats = () => BOATS.map(([asset, x, z]) => {
  const w = toWorld(x, z, { x: 0, z: 0 });
  return { asset, x: w.x, z: w.z, yaw: -landAngle(x, z) };
});

// Landmark parts that reach the ground, local [x, z, half] (from the Blender sources of the island kit). Lobby
// walls, spire struts and foundry urns come from sysworld-lobbies.js.
const FEET = {
  'mission-terminal': [[-15.6, 11.7, .9], [15.6, 11.7, .9], [-15.6, -12, .9], [15.6, -12, .9], [14.3, -9.4, 1.6]],
  'integration-gate': [[-12.2, 7.2, 1.1], [12.2, 7.2, 1.1], [-12.2, -7.2, 1.1], [12.2, -7.2, 1.1]],
};

// Traffic boxes of the whole island city. `ground` is the collider list of createCityGround, `catalog` a Map or
// manifest of the island kit (for the furniture's own boxes).
export function islandSolids({ catalog = null, ground = [] } = {}) {
  const out = [], add = (id, box) => out.push([id, box]);
  canalSolids().forEach((box, i) => add('canal:' + i, box));
  openStairHeads(ground).forEach((c, i) => add('ground:' + i,
    { x: 0, z: 0, heading: 0, min: [c.minX, c.minY, c.minZ], max: [c.maxX, c.maxY, c.maxZ] }));
  for (const d of districts) (FEET[d.asset] || []).forEach(([x, z, half], i) => {
    const y = walkHeight(d.x + x, d.z + z);
    // the terminal's back right leg comes down under the grand stair: the flight's head passes above its foot
    const top = d.asset === 'mission-terminal' && x > 0 && z < 0 ? 4 : 8;
    add('landmark:' + d.id + ':' + i, { x: d.x, z: d.z, heading: 0, min: [x - half, y - 1, z - half], max: [x + half, y + top, z + half] });
  });
  const assets = catalog instanceof Map ? catalog : new Map((catalog?.assets || []).map(a => [a.id, a]));
  const { items, trees } = cityItems();
  items.forEach((p, i) => {
    const boxes = p.asset === 'street-lamp' ? [[-.2, 0, -.2, .2, 6.6, .2]] : assets.get(p.asset)?.navigation?.colliders || [];
    boxes.forEach((b, k) => add('item:' + i + ':' + k,
      { owner: 'item:' + i, x: p.x, z: p.z, heading: p.angle, min: [b[0], p.y + b[1], b[2]], max: [b[3], p.y + b[4], b[5]] }));
  });
  trees.forEach((t, i) => add('tree:' + i, { x: t.x, z: t.z, heading: 0, min: [-.3, t.y - .5, -.3], max: [.3, t.y + 4, .3] }));
  return out;
}

export function installIslandColliders(traffic, options) {
  for (const [id, box] of islandSolids(options)) traffic.solid('island:' + id, box);
}
