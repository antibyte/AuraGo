// Where the city ground may put something that stands: clear of buildings, furniture, living places, the tram and
// every walking link. Pure (no three.js).
import { pedestrianGraph } from './sysworld-ground.js';
import { lobbyGraph, PODIUMS, FLIGHT } from './sysworld-lobbies.js';
import { furnishing, footprint, RESERVED, SURFACES } from './sysworld-furnishing.js';
import { hoverPads, stations, interiors, dronePad } from './sysworld-layout.js';
import { segmentHits, climbsWall } from './sysworld-city-plan.js';

let cache = null;
export function obstacles() {
  if (cache) return cache;
  const rects = [], links = [];
  const add = (x0, z0, x1, z1, kind = 'solid') => rects.push([x0, z0, x1, z1, kind]);
  for (const p of PODIUMS) {
    add(p.x0 - .3, p.z0 - .3, p.x1 + .3, p.z1 + .3, 'podium');
    for (const f of p.stairs) add(f.x - f.width / 2 - .8, p.z1, f.x + f.width / 2 + .8, p.z1 + FLIGHT + 2.5);
  }
  for (const item of furnishing()) {
    if (item.area === 'neon') continue;
    const [x0, z0, x1, z1] = footprint(item), grow = item.asset.startsWith('tree') ? .9 : .25;
    add(x0 - grow, z0 - grow, x1 + grow, z1 + grow, item.asset.startsWith('tree') ? 'tree' : 'solid');
  }
  // the old data towers leave the scene with the beauty pass, their plots become gardens
  for (const r of RESERVED) if (!r.id.startsWith('tower-')) add(r.box[0] - .25, r.box[1] - .25, r.box[2] + .25, r.box[3] + .25, r.kind === 'living' ? 'living' : 'solid');
  for (const h of hoverPads) add(h.x - 2, h.z - 2, h.x + 2, h.z + 2);
  for (const s of stations) add(s.platformX - 5, s.platformZ - 2.5, s.platformX + 5, s.platformZ + 2.5);
  for (const r of interiors) add(r.x - 6.4, r.z - 7, r.x + 6.4, r.z + 6.4);
  add(dronePad.x - 4.5, dronePad.z - 4.5, dronePad.x + 4.5, dronePad.z + 4.5);
  for (const graph of [pedestrianGraph(), lobbyGraph()]) {
    for (const link of graph.links) {
      const [a, b] = Array.isArray(link) ? link : [link.a, link.b], p = graph.nodes[a], q = graph.nodes[b];
      if (p.kind === 'grid' || q.kind === 'grid' || climbsWall(p, q)) continue;
      links.push([p, q]);
    }
  }
  return (cache = { rects, links, surfaces: SURFACES });
}

// True when the rectangle overlaps no obstacle (grown by `gap`) and no walking link comes within `walk` of it.
export function free(rect, { gap = .1, walk = .5, taken = [] } = {}) {
  const { rects, links } = obstacles();
  const clash = r => rect[0] < r[2] + gap && rect[2] > r[0] - gap && rect[1] < r[3] + gap && rect[3] > r[1] - gap;
  if (rects.some(clash) || taken.some(clash)) return false;
  return !links.some(([a, b]) => segmentHits(a, b, rect, walk));
}

// The walking links of the city, split into those on one level and those that would climb a retaining wall (the
// design removes the latter from the walking graph).
export function walkingLinks() {
  const out = { level: [], climbing: [] };
  for (const [name, graph] of [['street', pedestrianGraph()], ['lobby', lobbyGraph()]]) {
    for (const link of graph.links) {
      const [a, b] = Array.isArray(link) ? link : [link.a, link.b], p = graph.nodes[a], q = graph.nodes[b];
      if (p.kind === 'grid' || q.kind === 'grid') continue;
      (climbsWall(p, q) ? out.climbing : out.level).push({ graph: name, a, b, p, q });
    }
  }
  return out;
}
