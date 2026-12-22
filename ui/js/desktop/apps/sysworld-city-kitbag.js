// What the builders of the city ground collect besides their meshes: kit placements, planting spots, colliders,
// walkable heights, contact stamps, lamps and the stamps of the ground map.
import { planY } from './sysworld-city-plan.js';

export function createBag() {
  const bag = {
    pieces: {}, plantSpots: [], colliders: [], contact: [], lamps: [], shades: [], damps: [], spouts: [], basins: [],
    openings: [], supports: [], fountains: [],
    // a kit design standing at world height Y; sx stretches it along its own x, on which it climbs `rise` world
    // metres per unit
    place(id, x, z, Y, yaw = 0, sx = 1, rise = 0) { (bag.pieces[id] ||= []).push([x, planY(x, z, Y), z, yaw, sx, rise]); },
    plant(kind, x, z, Y, size = 1, yaw = 0) { bag.plantSpots.push([kind, x, planY(x, z, Y), z, size, yaw, 'plan']); },
    // a wall or rail between world heights Y0..Y1 (plan y is relative to the draped ground at its middle)
    block(minX, minZ, maxX, maxZ, Y0, Y1) {
      const x = (minX + maxX) / 2, z = (minZ + maxZ) / 2;
      bag.colliders.push({ minX, maxX, minZ, maxZ, minY: Math.min(0, planY(x, z, Y0)), maxY: planY(x, z, Y1) });
    },
    // a warm light: pool on the ground (reach metres) and a mirror image on wet or polished stone at world height
    lamp(x, z, Y, reach = 6, strength = 1) { bag.lamps.push({ x, z, Y, reach, strength }); },
    stamp(x, z, w, d, angle, kind) { bag.contact.push({ x, z, w, d, angle, kind }); },
  };
  return bag;
}

// A run of balustrade from a to b with piers about every six metres and urns on every other pier. Y(x, z) gives
// the world height of its foot.
export function balustradeRun(bag, ax, az, bx, bz, Y, { urns = true, lanterns = false, span = 6.2, first = true, last = true } = {}) {
  const dx = bx - ax, dz = bz - az, length = Math.hypot(dx, dz);
  if (length < .5) return;
  const yaw = Math.atan2(-dz, dx), spans = Math.max(1, Math.round(length / span)), each = length / spans;
  const at = u => [ax + dx * u / length, az + dz * u / length];
  for (let s = 0; s <= spans; s++) {
    if ((s === 0 && !first) || (s === spans && !last)) continue;
    const [x, z] = at(s * each), tall = lanterns && (s === 0 || s === spans);
    bag.place(tall ? 'quay-lantern' : urns && s % 2 === 0 ? 'balustrade-urn' : 'balustrade-pier', x, z, Y(x, z), yaw);
    if (tall) bag.lamp(x, z, Y(x, z) + 1.6, 5.5, .9);
  }
  for (let s = 0; s < spans; s++) {
    const inner = each - .42, count = Math.max(1, Math.round(inner / 2)), scale = inner / (count * 2);
    for (let i = 0; i < count; i++) {
      const u = s * each + .21 + (i + .5) * 2 * scale, [x, z] = at(u), foot = Y(...at(u - scale)), head = Y(...at(u + scale));
      bag.place('balustrade', x, z, (foot + head) / 2, yaw, scale, (head - foot) / 2);
    }
  }
  const [mx, mz] = at(length / 2), foot = Y(mx, mz);
  bag.block(Math.min(ax, bx) - .2, Math.min(az, bz) - .2, Math.max(ax, bx) + .2, Math.max(az, bz) + .2,
    Math.min(foot, Y(ax, az), Y(bx, bz)) - .3, Math.max(foot, Y(ax, az), Y(bx, bz)) + 1.1);
}
