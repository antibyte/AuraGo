// Fixed pieces of the plots: the lawns of the purpose plots, reflecting basins, shade pergolas and the tree pits. Every standing piece is checked against buildings, furniture and walking links.
import { frame, floorY, floorWorld, planY, walls, FACE_SM, FACE_MN } from './sysworld-city-plan.js';
import { free, obstacles } from './sysworld-city-space.js';
import { stairs } from './sysworld-city-walls.js';
import { furnishing } from './sysworld-furnishing.js';
import { PLOTS, BOTANIC, GROVE } from './sysworld-city-garden.js';

const rand = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
// no bed straddles a retaining wall, a flight of stairs or the space in front of an arch
function reserved() {
  const out = [];
  for (const w of walls()) {
    if (w.kind === 'cross') out.push([w.x, w.z - 3.2, w.x + w.len, w.z + 1.5]);
    else out.push([w.x - .9, Math.min(w.zAt(0), w.zAt(w.len)), w.x + .9, Math.max(w.zAt(0), w.zAt(w.len))]);
  }
  for (const s of stairs()) out.push([s.x0 - 1.5, s.face - 1, s.x1 + 1.5, s.face + 3.5]);
  return out;
}

function surface(ground, x0, z0, x1, z1, lift, zone) {
  const nx = Math.max(1, Math.ceil((x1 - x0) / 2.4)), nz = Math.max(1, Math.ceil((z1 - z0) / 2.4)), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const p = (x, z) => [x, floorY(x, z, cx, cz) + lift, z, x, z];
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const a = x0 + (x1 - x0) * i / nx, b = x0 + (x1 - x0) * (i + 1) / nx, c = z0 + (z1 - z0) * j / nz, d = z0 + (z1 - z0) * (j + 1) / nz;
    ground.quad('ground', p(a, c), p(a, d), p(b, d), p(b, c), [zone, 0]);
  }
}

// a moulded stone edge round a rectangle
function edging(mason, x0, z0, x1, z1, height, width) {
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  const sides = [[x0, z1, 0, 1, x1 - x0], [x1, z1, 1, 0, z1 - z0], [x1, z0, 0, -1, x1 - x0], [x0, z0, -1, 0, z1 - z0]];
  for (const [x, z, nx, nz, len] of sides) {
    const f = frame(x, z, nx, nz, len, () => 0, () => 0, 'edge');
    const base = u => floorWorld(f.x + f.tx * u, f.z + f.tz * u, cx, cz);
    mason.sweep(f, [[0, -.02], [0, height - .1], [.035, height - .07], [.04, height - .02], [0, height], [-width, height], [-width - .02, height - .12]],
      { base, shade: [.75, .85, 1, 1, 1, .8] });
  }
}

const FLOWERS = ['lavender', 'agapanthus', 'daisy', 'grass', 'fern'];

export function* buildBeds(mason, ground, bag, quality) {
  const rnd = rand(20261222), rich = quality === 'high' || quality === 'ultra', taken = reserved(), placed = [];
  mason.set({ style: 1, ao: 1, wet: -100 });

  // lawns on the plots that have a purpose of their own
  for (const s of obstacles().surfaces) {
    if (s.kind !== 'lawn') continue;
    surface(ground, s.x0, s.z0, s.x1, s.z1, .03, 1);
    edging(mason.set({ tone: rnd() }), s.x0 - .16, s.z0 - .16, s.x1 + .16, s.z1 + .16, .06, .16);
    for (let i = 0; i < (rich ? 70 : 30); i++) {
      const x = s.x0 + .5 + rnd() * (s.x1 - s.x0 - 1), edge = rnd() < .5 ? s.z0 + .5 + rnd() * .6 : s.z1 - .5 - rnd() * .6;
      if (free([x - .3, edge - .3, x + .3, edge + .3], { walk: .2, gap: -.2 })) bag.plant(FLOWERS[i % 4], x, edge, floorWorld(x, edge) + .02, .55 + rnd() * .3, rnd() * 6);
    }
  }

  yield;
  // shade pergolas and reflecting basins, where a plot has room
  const spot = (plot, w, h, gap, tries, walk = .6) => {
    for (let i = 0; i < tries; i++) {
      const x0 = plot[0] + rnd() * Math.max(0, plot[2] - plot[0] - w), z0 = plot[1] + rnd() * Math.max(0, plot[3] - plot[1] - h);
      const rect = [x0, z0, x0 + w, z0 + h];
      if (rect[2] <= plot[2] && rect[3] <= plot[3] && free(rect, { gap, walk, taken: [...taken, ...placed] })) return rect;
    }
    return null;
  };
  let pergolas = 0, basins = 0;
  for (const plot of [...PLOTS].sort(() => rnd() - .5)) {
    yield;
    if ([BOTANIC, GROVE].some(c => c.x > plot[0] && c.x < plot[2] && c.z > plot[1] && c.z < plot[3])) continue;
    if (pergolas < 4) {
      const r = spot(plot, 7, 2.7, .4, 90);
      if (r) {
        const x = (r[0] + r[2]) / 2, z = (r[1] + r[3]) / 2;
        bag.place('arcade', x, z, floorWorld(x, z), 0);
        for (const off of [-2, 0, 2]) bag.plant('bougainhang', x + off, z + .9, floorWorld(x, z) + 4.6, .8, 0);
        bag.plant('bougain', x - 3, z, floorWorld(x, z) + .4, .8); bag.plant('bougain', x + 3, z, floorWorld(x, z) + .4, .8);
        for (const off of [-3, 3]) bag.block(x + off - .35, z - 1.1, x + off + .35, z + 1.1, floorWorld(x, z), floorWorld(x, z) + 4.6);
        placed.push(r); pergolas++;
        continue;
      }
    }
    if (basins < 5) {
      const r = spot(plot, 3.8, 3.8, .5, 90);
      if (!r) continue;
      const x = (r[0] + r[2]) / 2, z = (r[1] + r[3]) / 2, Y = floorWorld(x, z), radius = 1.55, n = rich ? 24 : 14;
      const f = frame(x, z, 0, 1, 0, () => Y, () => Y, 'basin'), base = () => Y;
      const rim = Array.from({ length: n + 3 }, (_, i) => { const a = (i - 1) * Math.PI * 2 / n; return [-Math.cos(a) * radius, Math.sin(a) * radius]; });
      mason.set({ style: 1, ao: 1, tone: rnd() }).ring(f, rim.slice(1, n + 2), [[.14, 0], [.14, .08], [.04, .12], [.05, .34], [.16, .38], [.16, .46], [-.22, .46], [-.24, .14]], base);
      mason.set({ style: 5, ao: .8 }).fan(f, 0, 0, rim.slice(1, n + 2), .14, base);
      bag.basins.push({ x, y: planY(x, z, Y + .36), z, rx: radius - .24, rz: radius - .24, yaw: 0, round: true });
      bag.block(x - radius - .2, z - radius - .2, x + radius + .2, z + radius + .2, Y, Y + .5);
      bag.damps.push([x - radius, z - radius, x + radius, z + radius, .9, .7]);
      bag.shades.push([x - radius * .6, z - radius * .6, x + radius * .6, z + radius * .6, 1.2, .6]);
      bag.stamp(x, z, 3.6, 3.6, 0, 'basin');
      placed.push(r); basins++;
    }
  }

  // a square stone pit round every tree of the furnished city
  for (const item of furnishing()) {
    if (!item.asset.startsWith('tree')) continue;
    const { x, z } = item, r = .72;
    // a pit that would lie on a slope or across a wall is left out
    if (Math.abs(floorWorld(x, z - r) - floorWorld(x, z + r)) > .4 || Math.abs(z - FACE_SM) < 3.5 || Math.abs(z - FACE_MN) < 3.5) continue;
    surface(ground, x - r + .14, z - r + .14, x + r - .14, z + r - .14, .014, 2);
    edging(mason.set({ style: 1, ao: 1, tone: rnd() }), x - r, z - r, x + r, z + r, .05, .14);
    for (let k = 0; k < (rich ? 5 : 2); k++) bag.plant(FLOWERS[k % FLOWERS.length], x + Math.cos(k * 1.3 + x) * .42, z + Math.sin(k * 1.3 + x) * .42, floorWorld(x, z) + .02, .34 + rnd() * .18, rnd() * 6);
    bag.damps.push([x - .5, z - .5, x + .5, z + .5, .7, .6]);
    bag.shades.push([x - .3, z - .3, x + .3, z + .3, 1, .5]);
  }
  return { pergolas, basins, taken: placed };
}
