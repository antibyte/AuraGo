// Layout of the island city's ground: floor levels, retaining walls, stairs, canal edges, bridges. Pure (no three.js),
// so node tests load it. Plan metres; "Y" is a world height, "y" a plan height above the draped ground.
//
// The mapping (sysworld-land.js) drapes the plan over a steep slope where terraces meet. The city ground replaces
// those slopes: plot floors are flat up to a vertical wall face, street cuttings keep the draped ramp.
import { landHeight, landScale, LEVELS, XS, CITY, WALL_SM, WALL_MN } from './sysworld-land.js';
import { streets } from './sysworld-layout.js';
import { streetProfile } from './sysworld-ground.js';
import { LINES, HALF, COPING, DECKS, ARCH, DEPTH, pools, poolAt, archHeight } from './sysworld-waterways.js';

export const FACE_SM = WALL_SM[1], FACE_MN = WALL_MN[1];   // the cross walls stand here and face south (downhill)
export const STREET_EDGE = 6.2, WALL_THICK = .35;          // ramp walls: from the cutting edge outwards to the plot
export const RIM = 60.4;                                   // inner edge of the ramped outer band
export const COPING_OUT = COPING[1] + .03;                 // the floor ends here beside an open canal
export const POOLS = Object.freeze(Object.fromEntries(LINES.map(l => [l, pools(l)])));
const INNER = [XS[1], XS[2]];

export const nearLine = x => (x < 0 ? LINES[0] : LINES[1]);
export const planY = (x, z, Y) => (Y - landHeight(x, z)) / landScale(x, z);
export const terraceOf = z => (z < FACE_MN ? LEVELS[2] : z < FACE_SM ? LEVELS[1] : LEVELS[0]);
export const streetRegion = x => Math.abs(x) >= RIM || INNER.some(l => Math.abs(x - l) <= STREET_EDGE);
export const deckAt = z => DECKS.find(d => z >= d.from - 1e-6 && z <= d.to + 1e-6) || null;

// World height of the finished floor; (cx, cz) is the centre of the piece the point belongs to, so that the two
// sides of a wall keep their own level.
export function floorWorld(x, z, cx = x, cz = z) {
  return streetRegion(cx) ? landHeight(x, z) : terraceOf(cz);
}

// Plan y of the paving surface, street profile (lowered carriageway, kerbs) included.
export function floorY(x, z, cx = x, cz = z) {
  const profile = streetProfile(x, z);
  return planY(x, z, floorWorld(x, z, cx, cz)) + (profile ? profile.height : 0);
}

export function canalOpen(x, z) {
  return Math.abs(x - nearLine(x)) < COPING_OUT && !deckAt(z);
}

// ---- retaining walls ------------------------------------------------------------------------------------------
// A wall face: origin (x, z) at u = 0, outward normal (nx, nz), tangent = up x normal, length, and world heights of
// foot and top along u.
export function frame(x, z, nx, nz, len, lo, hi, kind, extra = {}) {
  return { x, z, nx, nz, tx: nz, tz: -nx, len, lo, hi, kind, ...extra };
}
export const along = (f, u, d = 0) => ({ x: f.x + f.tx * u + f.nx * d, z: f.z + f.tz * u + f.nz * d });

const faceIn = STREET_EDGE + WALL_THICK, rimFace = RIM - WALL_THICK;
export const COLUMNS = Object.freeze([
  [-rimFace, XS[1] - faceIn], [XS[1] + faceIn, XS[2] - faceIn], [XS[2] + faceIn, rimFace],
].map(c => Object.freeze(c)));

let wallCache = null;
export function walls() {
  if (wallCache) return wallCache;
  const out = [];
  for (const [face, hiY, loY, from, to] of [[FACE_SM, LEVELS[1], LEVELS[0], WALL_SM[0], 52], [FACE_MN, LEVELS[2], LEVELS[1], WALL_MN[0], 6]]) {
    for (const [a, b] of COLUMNS) {
      out.push(frame(a, face, 0, 1, b - a, () => loY, () => hiY, 'cross', { face }));
    }
    // ramp walls: the climbing street stands above the plots on both sides of its cutting
    // [face x, outward normal, cutting edge x]
    const sides = [[INNER[0] - faceIn, -1, INNER[0] - STREET_EDGE], [INNER[0] + faceIn, 1, INNER[0] + STREET_EDGE],
      [INNER[1] - faceIn, -1, INNER[1] - STREET_EDGE], [INNER[1] + faceIn, 1, INNER[1] + STREET_EDGE], [-rimFace, 1, -RIM], [rimFace, -1, RIM]];
    for (const [x, nx, edge] of sides) {
      // the wall runs from the upper terrace down the ramp until the street is level with the lower plot
      const len = to - from, z0 = nx > 0 ? to : from;                // u runs along t = (0, -nx)
      const zAt = u => z0 - nx * u;
      const hi = u => { const z = zAt(u); return z < face ? Math.max(hiY, landHeight(edge, z)) : landHeight(edge, z); };
      const lo = u => (zAt(u) < face - 1e-6 ? hiY : loY);
      out.push(frame(x, z0, nx, 0, len, lo, hi, 'ramp', { face, edge, zAt, from, to, upper: hiY }));
    }
  }
  return (wallCache = out);
}

// Thin rectangles [x0, z0, x1, z1] over every wall that is tall enough to matter; walking links cross these only by
// climbing a wall.
let bandCache = null;
export function wallBands() {
  if (bandCache) return bandCache;
  const out = [];
  for (const w of walls()) {
    if (w.kind === 'cross') { out.push([w.x, w.z - .2, w.x + w.len, w.z + .2]); continue; }
    let z0 = null;
    for (let z = Math.min(w.zAt(0), w.zAt(w.len)); z <= Math.max(w.zAt(0), w.zAt(w.len)) + 1e-6; z += .25) {
      const u = (w.z - z) * w.nx, tall = w.hi(u) - terraceOf(z) > .5;
      if (tall && z0 === null) z0 = z;
      if (!tall && z0 !== null) { out.push([Math.min(w.x, w.edge), z0, Math.max(w.x, w.edge), z]); z0 = null; }
    }
    if (z0 !== null) out.push([Math.min(w.x, w.edge), z0, Math.max(w.x, w.edge), Math.max(w.zAt(0), w.zAt(w.len))]);
  }
  return (bandCache = out);
}

export function segmentHits(a, b, r, grow = 0) {
  let t0 = 0, t1 = 1;
  for (const [p, d, lo, hi] of [[a.x, b.x - a.x, r[0] - grow, r[2] + grow], [a.z, b.z - a.z, r[1] - grow, r[3] + grow]]) {
    if (Math.abs(d) < 1e-9) { if (p < lo || p > hi) return false; continue; }
    let u = (lo - p) / d, v = (hi - p) / d;
    if (u > v) [u, v] = [v, u];
    t0 = Math.max(t0, u); t1 = Math.min(t1, v);
    if (t0 > t1) return false;
  }
  return true;
}
export const climbsWall = (a, b) => wallBands().some(r => segmentHits(a, b, r));

// ---- canal edges ----------------------------------------------------------------------------------------------
export const REACH_SPANS = Object.freeze([[CITY[1], DECKS[0].from], [DECKS[0].to, DECKS[1].from], [DECKS[1].to, DECKS[2].from],
  [DECKS[2].to, DECKS[3].from], [DECKS[3].to, DECKS[4].from]].map(s => Object.freeze(s)));
// Stairs down to the water inside the basins: {line, side, z, pool, run}. They descend southwards from the paving.
export function waterStairs() {
  const out = [];
  for (const line of LINES) for (const side of [-1, 1]) {
    for (const z of side === (line < 0 ? 1 : -1) ? [-37, 37.9] : [-52, -10.8]) {
      const pool = poolAt(line, z + 2, POOLS[line]);
      const drop = landHeight(line, z) - pool.level;
      const run = Math.min(pool.to - z - .5, 1.9 + drop * 1.15);
      out.push({ line, side, z, run, level: pool.level, drop });
    }
  }
  return out;
}

export function waterY(line, z) { return poolAt(line, z, POOLS[line])?.level ?? 0; }
export const floorOfPool = level => level - DEPTH;

export { archHeight, ARCH, LINES, HALF, COPING, DECKS, DEPTH, poolAt, streets };
