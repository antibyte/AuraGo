// Walking rules of the island city (pure): the walkable height over the draped ground, the canals, the retaining
// walls and the collider corrections. Plan metres; "plan y" is measured above the draped ground, "world" heights
// are metres above the sea (sysworld-land.js).
import { landHeight, landScale } from './sysworld-land.js';
import { PODIUMS, lobbyGround } from './sysworld-lobbies.js';
import { streetProfile } from './sysworld-ground.js';
import { canalAt, archHeight, ARCH, LINES, HALF, DECKS, REACHES } from './sysworld-waterways.js';
import { planY, terraceOf, streetRegion, walls, climbsWall } from './sysworld-city-plan.js';
import { stairs, stairHeight, STAIR_WIDTH } from './sysworld-city-walls.js';

// Largest world height difference between two samples STEP metres apart that a walker takes.
const STEP = .25, RISE = .4;

const podiumNear = (x, z) => PODIUMS.find(p => x >= p.x0 && x <= p.x1 && z >= p.z0 && z <= p.z1 + 1.7) || null;
// A building stands level on the terrace of its own middle; its podium and flights do too.
export const podiumLevel = p => terraceOf((p.z0 + p.z1) / 2);

export function onStair(x, z) {
  return stairs().find(s => x >= s.x0 && x <= s.x1 && z >= s.face - .1 && z <= s.face + STAIR_WIDTH - .2) || null;
}
// The landing at the head of a flight: here, and only here, a cross wall is stepped over.
const stairHead = (x, z) => stairs().some(s => x >= s.gap[0] - .1 && x <= s.gap[1] + .1 && z >= s.face - 1.2 && z <= s.face + STAIR_WIDTH);

export const onFootbridge = (x, z) => Math.abs(z - ARCH.z) <= ARCH.half && LINES.some(l => Math.abs(x - l) <= HALF + 1.6);

// Plan y of the floor under (x, z): footbridge, grand stair, podium, street profile or terrace.
export function walkHeight(x, z) {
  const street = streetProfile(x, z), profile = street ? street.height : 0;
  if (onFootbridge(x, z)) return archHeight(x, z) + .012 + profile;
  const stair = onStair(x, z);
  if (stair) return planY(x, z, stairHeight(stair, stair.dir * (x - stair.xTop)));
  const lifted = lobbyGround(x, z);
  if (lifted !== null) {
    const podium = podiumNear(x, z);
    return planY(x, z, podium ? podiumLevel(podium) : terraceOf(z)) + lifted;
  }
  if (streetRegion(x)) return profile;
  const flat = planY(x, z, terraceOf(z));
  return (Math.abs(flat) < 1e-3 ? 0 : flat) + profile;
}
export const worldHeight = (x, z) => landHeight(x, z) + walkHeight(x, z) * landScale(x, z);

// Open canal water under (x, z), `margin` metres beside it included. Decks and the footbridge are dry.
export function onWater(x, z, margin = 0) {
  const c = canalAt(x, z, margin);
  return !!c && !c.deck && Math.abs(z - ARCH.z) > ARCH.half;
}

const samples = (a, b) => Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / STEP));

// True when the straight walk a-b enters no water, climbs no retaining wall and takes no step higher than RISE.
export function walkFree(a, b, margin = .2) {
  const n = samples(a, b);
  let x = a.x, z = a.z, height = worldHeight(x, z);
  // a leg that meets no wall band as a whole has no sample step that does
  const walled = climbsWall(a, b);
  for (let i = 1; i <= n; i++) {
    const nx = a.x + (b.x - a.x) * i / n, nz = a.z + (b.z - a.z) * i / n, next = worldHeight(nx, nz);
    if (onWater(nx, nz, margin) && !onWater(x, z, margin)) return false;
    if (Math.abs(next - height) > RISE) return false;
    if (walled && climbsWall({ x, z }, { x: nx, z: nz }) && !(stairHead(x, z) && stairHead(nx, nz))) return false;
    x = nx; z = nz; height = next;
  }
  return true;
}

// Traffic boxes over the open water of both canals: nobody walks, rolls or lands there. The footbridge stays open.
export function canalSolids() {
  const out = [];
  for (const line of LINES) for (const reach of REACHES) {
    const cut = reach.from < ARCH.z && reach.to > ARCH.z
      ? [[reach.from, ARCH.z - ARCH.half], [ARCH.z + ARCH.half, reach.to]] : [[reach.from, reach.to]];
    for (const [from, to] of cut) out.push({ x: 0, z: 0, heading: 0, min: [line - HALF + .15, -30, from + .3], max: [line + HALF - .15, .6, to - .3] });
  }
  return out;
}

// The city ground blocks every cross wall from foot to rail; the flights need their opening at the head.
export function openStairHeads(colliders) {
  const crosses = walls().filter(w => w.kind === 'cross'), out = [];
  for (const c of colliders) {
    const wall = crosses.find(w => Math.abs(c.minZ - (w.z - .15)) < 1e-6 && Math.abs(c.minX - w.x) < 1e-6 && Math.abs(c.maxX - w.x - w.len) < 1e-6);
    if (!wall) { out.push(c); continue; }
    let pieces = [[c.minX, c.maxX]];
    for (const s of stairs()) {
      if (Math.abs(s.face - wall.face) > 1e-6) continue;
      pieces = pieces.flatMap(([a, b]) => s.gap[1] <= a || s.gap[0] >= b ? [[a, b]] : [[a, s.gap[0]], [s.gap[1], b]]).filter(([a, b]) => b - a > .05);
    }
    for (const [minX, maxX] of pieces) out.push({ ...c, minX, maxX });
  }
  return out;
}

export { DECKS };
