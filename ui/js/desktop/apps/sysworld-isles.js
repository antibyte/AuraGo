// The four small islands the visitor can land on and the berths of the race boat (data only, world metres, sea at y = 0).
// The ground comes from assets/system-world/island/isles_land.py, the props from models/isles.py: when a place moves there,
// it moves here too. scripts/test-system-world-isles.mjs compares both.
import { toWorld, landAngle, landHeight } from './sysworld-land.js';

export const DECK_Y = .585, DECK_HALF = 1.1, BEAM_GAP = 2.62, TURN_GAP = 6.5;
const freeze = v => { if (v && typeof v === 'object') { Object.values(v).forEach(freeze); Object.freeze(v); } return v; };

// jetty: foot x, z, outward direction, segments of 4 m. blocks: x, z, radius. decks: x, z, radius, y (the highest one counts).
// stops: id, x, z, range. trails: polylines a plant must keep clear of; pads: x, z, radius.
export const ISLES = freeze([
  { id: 'light', centre: [56, 226], reach: 34, jetty: [46.6, 209.2, -.12, -.993, 4],
    trails: [[[46.6, 209.2], [47.4, 213], [51.6, 215.6], [56.6, 216.4], [58.6, 220.2], [56, 223.4]], [[56, 226], [61.5, 229.6], [64.6, 232.6]]],
    pads: [[55, 228, 6.4], [65.2, 233.4, 3.4]], decks: [],
    blocks: [[55, 228, 3.2], [67, 231.6, .3], [64, 235.2, .7], [61.6, 231.9, .9], [63, 229.4, .55], [66.2, 234.6, .45]],
    stops: [['lighthouse', 56, 223.9, 2.2], ['bench', 64.4, 235.6, 1.8], ['terminal', 66.2, 234.6, 2]] },
  { id: 'palms', centre: [196, 90], reach: 42, jetty: [212.6, 104.6, .92, .39, 4],
    trails: [[[212.6, 104.6], [208.6, 102.6], [204, 98.6], [200.4, 94.6]], [[200.4, 94.6], [193.6, 92.6], [189.2, 92.4], [184.8, 92.2]]],
    pads: [[199.4, 93.4, 4.6], [184.6, 92.4, 4.6]], decks: [],
    blocks: [[210.2, 105, .16], [206.8, 99.6, .16], [201.8, 99, .16], [195, 91, .16], [191.2, 94, .16], [187, 90.6, .16], [199.4, 93.4, .75],
      [200.48, 95.37, .55], [201.61, 93, .55], [198.4, 91.38, .55], [197.17, 93.71, .55], [195.3, 95.9, .16], [197.8, 89.2, .16], [203.6, 91, .16],
      [202.4, 97.6, .16], [183, 90, .8], [182.4, 92.6, .8], [183.2, 95.4, .8], [184.6, 91.3, .3], [184.9, 94.1, .15]],
    stops: [['fire', 200.6, 93.6, 2.2], ['lounger', 183.6, 92.7, 1.7], ['bottle', 178.8, 96.6, 1.8]] },
  { id: 'bank', centre: [232, 41], reach: 23, jetty: [238.4, 47.2, .55, .835, 3],
    trails: [[[238.4, 47.2], [235.4, 43.6], [230.4, 42.6], [224.6, 45.4]], [[235.4, 43.6], [240.8, 37.8], [244.6, 34.8]]],
    pads: [[244.4, 35, 2.6], [229.6, 42.4, 6]], decks: [],
    blocks: [[233.41, 40.2, 1.35], [232.11, 40.95, 1.35], [230.81, 41.7, 1.35], [229.6, 42.4, 1.35], [228.39, 43.1, 1.35], [227.09, 43.85, 1.35],
      [225.79, 44.6, 1.35], [236.4, 39.6, .5], [234, 37.4, .4], [234.9, 36.9, .4], [233.3, 36.2, .4], [244.8, 34.8, .55]],
    stops: [['chest', 244.2, 35.3, 2]] },
  { id: 'ruin', centre: [-198, 95], reach: 46, jetty: [-178.8, 98.4, .995, .1, 4],
    trails: [[[-178.8, 98.4], [-182, 99.2], [-186.4, 102.4], [-191.6, 104.4], [-196.8, 103.2], [-200, 99.4], [-200.6, 96.2]],
      [[-200.6, 91], [-193.6, 88.4], [-188.6, 87.4]]],
    pads: [[-200.8, 89.8, 9], [-188, 87.2, 2.7]],
    decks: [[-200.8, 89.8, 6.45, 10.37], [-200.8, 89.8, 5.95, 10.54], [-200.8, 89.8, 5.5, 10.71]],
    blocks: [[-199.27, 94.56, .56], [-196.77, 92.76, .56], [-195.8, 89.82, .56], [-196.74, 86.88, .56], [-199.24, 85.05, .56], [-202.33, 85.04, .56],
      [-204.83, 86.84, .5], [-205.8, 89.78, .56], [-204.86, 92.72, .56], [-202.36, 94.55, .5], [-200.8, 89.8, .85], [-208, 91, .7], [-206.9, 93.6, .7],
      [-205.2, 97.2, .7], [-195.6, 81.6, .7], [-192.9, 82.6, .7], [-207.4, 86.2, .56], [-206.2, 84.6, .39], [-194.4, 95.4, .49], [-193.6, 94.4, .32],
      [-203.8, 98.6, .42], [-198.4, 80.8, .52], [-188, 87.2, .4], [-197.2, 92.9, .3], [-197.7, 93.5, .3]],
    stops: [['altar', -199.6, 90.8, 2.2], ['chimes', -197.09, 88.61, 1.9], ['telescope', -188, 87.2, 1.7]] },
]);

// A jetty as a frame: u runs from its foot out to sea, v across it; the berth side is v < 0.
function frame([x, z, ax, az, segments]) {
  const l = Math.hypot(ax, az), ox = ax / l, oz = az / l;
  return { x, z, ox, oz, length: segments * 4, at: (u, v) => [x + ox * u - oz * v, z + oz * u + ox * v] };
}
export const JETTIES = Object.freeze(ISLES.map(isle => Object.freeze({ id: isle.id, ...frame(isle.jetty) })));

const angle = a => Math.atan2(Math.sin(a), Math.cos(a));
const berthAt = (id, x, z, heading, step, turn, catchAt, swing = 0) =>
  Object.freeze({ id, x, z, heading: angle(heading), step: Object.freeze(step), turn: Object.freeze(turn), catch: catchAt, swing });

// step: where the visitor stands ashore and where he looks (yaw: the view goes to (-sin yaw, -cos yaw), as in the street view).
// turn: the place beside the berth where the boat swings round before it slides to the fenders.
// swing: how far the bow turns from the berth out to sea while the boat casts off (radians).
function isleBerth(j) {
  const u = j.length - 3.6, [x, z] = j.at(u, -BEAM_GAP), [sx, sz] = j.at(u, -.35), [tx, tz] = j.at(u, -TURN_GAP);
  return berthAt(j.id, x, z, Math.atan2(-j.oz, j.ox), { x: sx, y: DECK_Y, z: sz, yaw: Math.atan2(j.ox, j.oz) }, { x: tx, z: tz }, 9);
}
// The quay of the city harbour: plan places, the bow to the east along the quay. Straight on lie the water stairs and
// the bend of the quay, so casting off turns the bow to the open sea.
export const HARBOUR_PLAN = Object.freeze({ boat: Object.freeze([29, 84.5]), step: Object.freeze([29, 78.6]), turn: Object.freeze([29, 89.5]) });
function harbourBerth() {
  const [bx, bz] = HARBOUR_PLAN.boat, [sx, sz] = HARBOUR_PLAN.step, [tx, tz] = HARBOUR_PLAN.turn;
  const b = toWorld(bx, bz), s = toWorld(sx, sz), t = toWorld(tx, tz), a = landAngle(bx, bz);
  return berthAt('harbour', b.x, b.z, -a, { x: s.x, y: landHeight(sx, sz), z: s.z, yaw: Math.atan2(b.x - s.x, b.z - s.z), plan: { x: sx, z: sz } }, { x: t.x, z: t.z }, 9, Math.PI / 3);
}
export const BERTHS = Object.freeze([harbourBerth(), ...JETTIES.map(isleBerth)]);
export const berth = id => BERTHS.find(b => b.id === id) || null;
export const isle = id => ISLES.find(i => i.id === id) || null;

// The island (with its jetty) a world point belongs to, or null.
export function isleAt(x, z, margin = 0) {
  for (const i of ISLES) if (Math.hypot(x - i.centre[0], z - i.centre[1]) < i.reach + margin) return i;
  return null;
}

function toLine(x, z, line) {
  let best = Infinity;
  for (let i = 1; i < line.length; i++) {
    const [ax, az] = line[i - 1], dx = line[i][0] - ax, dz = line[i][1] - az;
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    best = Math.min(best, Math.hypot(x - ax - t * dx, z - az - t * dz));
  }
  return best;
}
// Metres from the nearest thing a visitor can reach or that stands on the ground (trail, levelled place, prop, jetty);
// 0 on it, Infinity away from the islands. The rock is not broken up there (sysworld-terrain-cliffs.js).
export function pathDistance(x, z) {
  const i = isleAt(x, z, 4);
  if (!i) return Infinity;
  let best = Infinity;
  for (const line of i.trails) best = Math.min(best, toLine(x, z, line) - 1.45);
  for (const list of [i.pads, i.blocks]) for (const [px, pz, r] of list) best = Math.min(best, Math.hypot(x - px, z - pz) - r);
  const j = JETTIES[ISLES.indexOf(i)], u = (x - j.x) * j.ox + (z - j.z) * j.oz, v = -(x - j.x) * j.oz + (z - j.z) * j.ox;
  best = Math.min(best, Math.hypot(Math.max(0, -2.5 - u, u - j.length), Math.max(0, Math.abs(v) - 1.4)));
  return Math.max(0, best);
}
// True where wild plants may grow: off the trails, the levelled places, the jetties and the props of the islands.
export function clearOfPaths(x, z, radius = 0) {
  const i = isleAt(x, z, 4);
  if (!i) return true;
  if (i.trails.some(line => toLine(x, z, line) < 1.45 + radius)) return false;
  if (i.pads.some(([px, pz, r]) => Math.hypot(x - px, z - pz) < r + radius * .5)) return false;
  if (i.blocks.some(([px, pz, r]) => Math.hypot(x - px, z - pz) < r + .5 + radius)) return false;
  const j = JETTIES[ISLES.indexOf(i)], u = (x - j.x) * j.ox + (z - j.z) * j.oz, v = -(x - j.x) * j.oz + (z - j.z) * j.ox;
  return !(u > -2.5 && u < j.length + 1 && Math.abs(v) < 2.2 + radius);
}
