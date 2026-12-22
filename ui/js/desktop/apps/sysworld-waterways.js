// Layout of the island's running water, shared by the city ground (basins, copings, bridges), the water renderer,
// the sound emitters, the colliders and the tests. No three.js imports: node tests load this file.
//
// Two canals replace the carriageways of the inner north-south streets (plan x = -18 and 18). Each starts in the
// plunge pool of a waterfall north of the city, runs through the north terrace, steps down both ramps in pools with
// low falls, passes under every cross street and leaves through an arch in the quay wall.
// Plan coordinates are the flat street grid, world coordinates the island (sysworld-land.js). A pool is level in
// world space: `level` is a world height, never scaled.
import { landHeight, toWorld, ZS } from './sysworld-land.js';

export const LINES = Object.freeze([-18, 18]);
export const HALF = 3.0;                 // half width of the water between the basin walls (plan metres)
export const COPING = Object.freeze([3.0, 3.42]);   // stone edge with the balustrade, inside the former kerb line
export const FREEBOARD = .72;            // world metres from the paving down to the water at the lower end of a pool
export const DEPTH = 1.15;               // world metres of water
export const DECK_HALF = 9.3;            // a cross street and its two zebras share one broad bridge
export const QUAY = Object.freeze([73.2, 80]);      // the quay strip bridges the mouth
export const NORTH = -94, SOUTH = 80;
export const ARCH = Object.freeze({ z: -54.5, half: 1.25, rise: .85 });   // the footbridge over the quiet reach

// Covered stretches in plan z, north to south. kind 'street' carries a cross street, 'quay' the harbour walk.
export const DECKS = Object.freeze([
  ...ZS.map(z => Object.freeze({ kind: 'street', from: z - DECK_HALF, to: z + DECK_HALF })),
  Object.freeze({ kind: 'quay', from: QUAY[0], to: QUAY[1] }),
]);
// Open stretches between them.
export const REACHES = Object.freeze([
  Object.freeze({ id: 'spring', from: NORTH, to: DECKS[0].from }),
  Object.freeze({ id: 'quiet', from: DECKS[0].to, to: DECKS[1].from }),
  Object.freeze({ id: 'upper-stairs', from: DECKS[1].to, to: DECKS[2].from }),
  Object.freeze({ id: 'lower-stairs', from: DECKS[2].to, to: DECKS[3].from }),
  Object.freeze({ id: 'mouth', from: DECKS[3].to, to: DECKS[4].from }),
]);
const STEPS = Object.freeze({ 'upper-stairs': 7, 'lower-stairs': 7 });

// Pools of one canal, north to south: {from, to, level, drop, kind, reach}. `drop` is the fall at the lower lip (0 when
// the next pool has the same level); the last pool drops to the sea. A pool that runs under a deck is 'covered'.
export function pools(line) {
  const cuts = [];
  const add = (from, to, reach) => cuts.push({ from, to, reach });
  add(NORTH, REACHES[1].to, 'terrace');                  // spring, first deck and quiet reach are one still pool
  add(REACHES[1].to, REACHES[2].from, 'terrace');
  for (const id of ['upper-stairs', 'lower-stairs']) {
    const r = REACHES.find(v => v.id === id), n = STEPS[id];
    for (let i = 0; i < n; i++) add(r.from + (r.to - r.from) * i / n, r.from + (r.to - r.from) * (i + 1) / n, id);
    if (id === 'upper-stairs') add(r.to, REACHES[3].from, 'plaza');
  }
  add(REACHES[3].to, SOUTH, 'mouth');
  const out = cuts.map(c => ({ ...c, level: landHeight(line, c.to) - FREEBOARD }));
  // The still pools of the north terrace share one level; levels never rise downstream.
  out[0].level = out[1].level = landHeight(line, REACHES[1].to) - FREEBOARD;
  for (let i = 1; i < out.length; i++) out[i].level = Math.min(out[i].level, out[i - 1].level);
  out.forEach((p, i) => { p.drop = p.level - (i + 1 < out.length ? out[i + 1].level : 0); });
  return out;
}

export function poolAt(line, z, list = pools(line)) {
  for (const p of list) if (z >= p.from && z <= p.to) return p;
  return null;
}

// null outside a canal, else {line, across, deck, open}: across is the signed distance from its centre (plan metres).
export function canalAt(x, z, margin = 0) {
  if (z < NORTH || z > SOUTH) return null;
  for (const line of LINES) {
    if (Math.abs(x - line) > HALF + margin) continue;
    const deck = DECKS.find(d => z >= d.from && z <= d.to) ?? null;
    return { line, across: x - line, deck, open: !deck && Math.abs(z - ARCH.z) > ARCH.half };
  }
  return null;
}

// Rise of the footbridge walkway above the paving (plan metres), 0 elsewhere.
export function archHeight(x, z) {
  if (Math.abs(z - ARCH.z) > ARCH.half) return 0;
  for (const line of LINES) {
    const t = Math.abs(x - line) / (HALF + 1.6);
    if (t < 1) return ARCH.rise * Math.cos(t * Math.PI / 2) ** 1.4;
  }
  return 0;
}

// Waterfalls in world space, as carved into the massif by assets/system-world/island/island.py: `path` runs from the
// plunge pool up to the spring. The terrain is the truth for heights; `stages` names the steep curtains by the path
// distance of their foot and lip and the carved heights there.
// The veil at the head of the gorge where both streams rise: it leaves the rim at lipZ and lands at the path end.
export const HEAD_FALL = Object.freeze({ x: -11.4, lipZ: -199, footZ: -190, low: 90, high: 123, radius: 14 });

export function falls() {
  return LINES.map((line, i) => {
    const a = toWorld(line, -93.5, { x: 0, z: 0 }), b = toWorld(line, -107, { x: 0, z: 0 });
    const path = [[a.x, a.z], [b.x, b.z], [b.x * 1.05, b.z - 7], [b.x * 1.25 - 3, b.z - 24], [b.x * .9 - 5, b.z - 44], [-10, -172], [-12, -190]];
    const L = [0];
    for (let k = 1; k < path.length; k++) L.push(L[k - 1] + Math.hypot(path[k][0] - path[k - 1][0], path[k][1] - path[k - 1][1]));
    const stages = [
      { foot: L[1] - 2.2, lip: L[1] + .4, low: 15.2, high: 35.5 },
      { foot: L[3], lip: L[3] + 1.6, low: 38, high: 47 },
      { foot: L[4], lip: L[4] + 1.6, low: 49, high: 60 },
    ];
    // Carved half width of the bed along the path.
    const halfWidth = u => {
      const xs = [0, L[1] - 1, L[1] + 1, L[6]], ys = [5.4, 4.6, 2.6, 1.2];
      for (let k = 1; k < xs.length; k++) if (u <= xs[k]) return ys[k - 1] + (ys[k] - ys[k - 1]) * Math.max(0, u - xs[k - 1]) / (xs[k] - xs[k - 1]);
      return ys[3];
    };
    return { id: i ? 'east-fall' : 'west-fall', line, path, lengths: L, stages, halfWidth, head: HEAD_FALL, pool: { level: pools(line)[0].level, from: 0, to: L[1] - 1.2 } };
  });
}

export function alongFall(fall, u, out = { x: 0, z: 0, dx: 0, dz: 0 }) {
  const { path, lengths: L } = fall;
  let k = 1;
  while (k < L.length - 1 && u > L[k]) k++;
  const t = Math.max(0, u - L[k - 1]) / (L[k] - L[k - 1]), p = path[k - 1], q = path[k];
  out.x = p[0] + (q[0] - p[0]) * t; out.z = p[1] + (q[1] - p[1]) * t;
  out.dx = (q[0] - p[0]) / (L[k] - L[k - 1]); out.dz = (q[1] - p[1]) / (L[k] - L[k - 1]);
  return out;
}

// Where running water sounds, in world metres: {id, sound, x, y, z, radius, gain}.
export function waterEmitters() {
  const out = [];
  for (const fall of falls()) for (const [k, s] of fall.stages.entries()) {
    const p = alongFall(fall, s.foot);
    out.push({ id: `${fall.id}-${k}`, sound: 'waterfall', x: p.x, y: s.low + 1.5, z: p.z, radius: k ? 7 : 11, gain: k ? .55 : 1 });
  }
  out.push({ id: 'head-fall', sound: 'waterfall', x: HEAD_FALL.x, y: HEAD_FALL.low + 1.5, z: HEAD_FALL.footZ, radius: HEAD_FALL.radius, gain: .9 });
  for (const line of LINES) for (const [k, p] of pools(line).entries()) {
    if (p.drop < .3) continue;
    const w = toWorld(line, p.to), mouth = p.reach === 'mouth';
    out.push({ id: `canal${line}-${k}`, sound: mouth ? 'waterfall' : 'stream', x: w.x, y: p.level - p.drop / 2, z: w.z, radius: mouth ? 4 : 3, gain: mouth ? .35 : .6 });
  }
  return out;
}

