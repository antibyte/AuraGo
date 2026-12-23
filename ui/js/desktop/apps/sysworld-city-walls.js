// The terraces: retaining walls of coursed limestone with buttresses, two orders of arches, fountains, doors and a
// moulded cornice; the walls of the climbing streets; the grand stairs.
import { walls, frame, along, planY, floorWorld, terraceOf, STREET_EDGE, WALL_THICK, FACE_SM, FACE_MN, LINES } from './sysworld-city-plan.js';
import { balustradeRun } from './sysworld-city-kitbag.js';
import { free } from './sysworld-city-space.js';
import { LEVELS, landHeight } from './sysworld-land.js';

const rand = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

// ---- stairs -----------------------------------------------------------------------------------------------------
// Flights that run down along the face of a terrace wall: a landing level with the upper floor, two flights and a
// landing between them. {face, xTop, dir, run, lo, hi, x0, x1, gap: [from, to] of the opening at the top}
export const STAIR_WIDTH = 2.0;
const HEAD = 1.7, REST = 1.2;
let stairCache = null;
export function stairs() {
  if (stairCache) return stairCache;
  const out = [];
  for (const [face, hi, lo] of [[FACE_SM, LEVELS[1], LEVELS[0]], [FACE_MN, LEVELS[2], LEVELS[1]]]) {
    const run = (hi - lo) * 1.3 + HEAD + REST;
    for (const [xTop, dir] of [[27.6, 1], [58.4, -1], [31, 1], [-9.2, 1], [9.2, -1], [-58.4, 1], [-26, -1]]) {
      const x0 = Math.min(xTop, xTop + dir * run), x1 = x0 + run;
      if (out.some(s => s.face === face && x0 < s.x1 + 3 && x1 > s.x0 - 3)) continue;
      if (!free([x0, face + .05, x1, face + STAIR_WIDTH + .15], { gap: 0, walk: .25 })) continue;
      out.push({ face, xTop, dir, run, lo, hi, x0, x1, gap: [Math.min(xTop, xTop + dir * HEAD), Math.max(xTop, xTop + dir * HEAD)] });
    }
  }
  return (stairCache = out);
}
// world height of the flight `s` at distance t from its top end
export function stairHeight(s, t) {
  const flight = (s.run - HEAD - REST) / 2, mid = (s.hi + s.lo) / 2;
  if (t <= HEAD) return s.hi;
  if (t <= HEAD + flight) return s.hi - (s.hi - mid) * (t - HEAD) / flight;
  if (t <= HEAD + flight + REST) return mid;
  return Math.max(s.lo, mid - (mid - s.lo) * (t - HEAD - flight - REST) / flight);
}

function buildStair(mason, bag, s) {
  const flight = (s.run - HEAD - REST) / 2, steps = Math.round((s.hi - s.lo) / 2 / .175), mid = (s.hi + s.lo) / 2;
  const rise = (s.hi - s.lo) / 2 / steps, tread = flight / steps;
  const f = frame(s.x0, s.face + STAIR_WIDTH, 0, 1, s.run, () => s.lo, () => s.hi, 'stair'), base = () => s.lo;
  const u = t => (s.dir > 0 ? t : s.run - t);
  const slab = (t0, t1, Y) => {
    const a = Math.min(u(t0), u(t1)), b = Math.max(u(t0), u(t1)), h = Y - s.lo;
    mason.set({ style: 1, ao: 1, tone: (h * 3.7) % 1 }).box(f, a, b, -STAIR_WIDTH, .06, h - .07, h, base, { bottom: false });
    mason.set({ style: 0, ao: .9, tone: .4 }).box(f, a, b, -STAIR_WIDTH, 0, 0, h - .07, base, { bottom: false });
  };
  slab(0, HEAD, s.hi);
  for (let i = 0; i < steps; i++) slab(HEAD + i * tread, HEAD + (i + 1) * tread, s.hi - (i + 1) * rise);
  slab(HEAD + flight, HEAD + flight + REST, mid);
  for (let i = 0; i < steps - 1; i++) slab(HEAD + flight + REST + i * tread, HEAD + flight + REST + (i + 1) * tread, mid - (i + 1) * rise);
  // the parapet follows the pitch of the flights
  const marks = [0, HEAD, HEAD + flight, HEAD + flight + REST, s.run - .1];
  for (let k = 0; k + 1 < marks.length; k++) {
    const t0 = marks[k], t1 = marks[k + 1], a = Math.min(u(t0), u(t1)), b = Math.max(u(t0), u(t1));
    const top = uu => stairHeight(s, s.dir > 0 ? uu : s.run - uu) - s.lo + .72;
    mason.set({ style: 0, ao: 1, tone: .7 }).panel(f, a, b, uu => top(uu) - .86, top, .08, base);
    mason.set({ style: 0, ao: .8 }).panel(frame(s.x0 + b, f.z - .2, 0, -1, b - a, base, base, 'cheek'), 0, b - a, v => top(b - v) - .86, v => top(b - v), 0, base);
    mason.set({ style: 1, ao: 1 }).sweep(f, [[.08, -.04], [.17, .02], [.17, .14], [-.24, .14], [-.24, -.04]],
      { u0: a, u1: b, base: uu => s.lo + top(uu), caps: true });
    const xa = s.x0 + a, xb = s.x0 + b;
    bag.block(xa, f.z - .22, xb, f.z + .18, stairHeight(s, t1) - .2, stairHeight(s, t0) + 1.1);
  }
  for (const [t, lamp] of [[.1, true], [HEAD + flight + REST / 2, false], [s.run - .15, true]]) {
    const x = s.x0 + u(t), Y = stairHeight(s, t) + .86;
    bag.place(lamp ? 'quay-lantern' : 'balustrade-urn', x, f.z - .03, Y, 0);
    if (lamp) bag.lamp(x, f.z, Y + 1.6, 5, .9);
    else bag.plant('bougain', x, f.z - .03, Y + 1.4, .55);
  }
  const foot = s.x0 + u(s.run + .5);
  bag.plant('cypress', foot, s.face + .6, s.lo, .9);
  bag.plant('lavender', foot + s.dir * .7, s.face + 1.4, s.lo, .9);
  bag.shades.push([s.x0, s.face, s.x1, s.face + STAIR_WIDTH + .2, 1.2, .8]);
  bag.supports.push({ x0: s.x0, x1: s.x1, z0: s.face - .1, z1: s.face + STAIR_WIDTH - .2, Y: (x) => stairHeight(s, s.dir * (x - s.xTop)) });
}

// ---- furnishings of an arch --------------------------------------------------------------------------------------
function fillArch(mason, trim, bag, f, base, kind, u, sill, spring, half, depth, size) {
  const at = (uu, d) => along(f, uu, d), foot = base(u);
  const yaw = Math.atan2(f.nx, f.nz);
  if (kind === 'door') {
    // a panelled teak door with bronze straps, and a step
    const w = half - .24;
    trim.panel(f, 'wood', u - w, u + w, sill + .02, v => spring + Math.sqrt(Math.max(0, w * w - (v - u) ** 2)) * .92, -depth + .09, base);
    for (const v of [sill + .5, sill + 1.25, sill + 2]) trim.box(f, 'bronze', u - w, u - .05, -depth + .09, -depth + .12, v, v + .07, base);
    for (const v of [sill + .5, sill + 1.25, sill + 2]) trim.box(f, 'bronze', u + .05, u + w, -depth + .09, -depth + .12, v, v + .07, base);
    trim.box(f, 'bronze', u - .035, u + .035, -depth + .09, -depth + .13, sill, spring + w * .9, base);
    mason.set({ style: 1, ao: .85 }).box(f, u - half - .2, u + half + .2, -.05, .5, 0, sill, base);
  } else if (kind === 'fountain') {
    // a wall fountain: a half basin on the floor and a lion-mouth spout above a shell
    const r = half + .12, n = 14, rim = [];
    for (let i = 0; i <= n; i++) { const a = Math.PI * i / n; rim.push([u - r * Math.cos(a), Math.sin(a) * (r * .62) - .12]); }
    mason.set({ style: 1, ao: 1 }).ring(f, rim, [[.02, 0], [.02, .42], [.1, .46], [.1, .56], [-.12, .56], [-.16, .44], [-.16, .1]], base);
    mason.set({ style: 5, ao: .7 }).fan(f, u, -.12, rim, .2, base);
    trim.disc(f, 'bronze', u, spring - .1, -depth + .06, .3, base);
    trim.box(f, 'bronze', u - .06, u + .06, -depth + .06, -depth + .34, spring - .2, spring - .1, base);
    const p = at(u, -depth + .36), q = at(u, r * .32);
    bag.spouts.push({ x: p.x, y: planY(p.x, p.z, foot + spring - .2), z: p.z, nx: f.nx, nz: f.nz, fall: spring - .2 - .4 });
    bag.basins.push({ x: q.x, y: planY(q.x, q.z, foot + .4), z: q.z, rx: r - .18, rz: r * .5, yaw });
    bag.damps.push([q.x - r, q.z - .6, q.x + r, q.z + .8, .9, 1]);
  } else if (kind === 'garden') {
    mason.set({ style: 1, ao: .75 }).box(f, u - half + .05, u + half - .05, -depth, .06, 0, sill + .12, base);
    for (const [k, off, s] of [['fern', -.55, .9], ['hibiscus', .1, .75], ['fern', .65, .8]]) {
      const p = at(u + off * half / 1.35, -depth * .5);
      bag.plant(k, p.x, p.z, foot + sill + .1, s * size, yaw + off);
    }
    const p = at(u, -.1);
    bag.plant('vine', p.x, p.z, foot + spring + half - .05, .7, yaw);
  } else {
    // an open lantern niche: a hanging bronze lamp and a bench
    trim.box(f, 'bronze', u - .015, u + .015, -.34, -.31, spring + half - .7, spring + half - .02, base);
    trim.lantern(f, u, spring + half - .95, -.33, base);
    mason.set({ style: 1, ao: .9 }).box(f, u - half + .18, u + half - .18, -depth, -depth + .5, sill + .38, sill + .5, base);
    const p = at(u, .4);
    bag.lamp(p.x, p.z, foot + spring, 4, .8);
  }
}

// ---- one wall ----------------------------------------------------------------------------------------------------
function buildWall(mason, trim, bag, w, quality, seed) {
  const rnd = rand(seed), rich = quality !== 'low', height = u => Math.max(0, w.hi(u) - w.lo(u));
  const cross = w.kind === 'cross';
  // the part that is tall enough to build
  let from = 0, to = w.len;
  while (from < to && height(from) < .06) from += .25;
  while (to > from && height(to) < .06) to -= .25;
  if (to - from < .5) return;
  // The foot of a ramp wall: where less than half a metre is left, a level stone block takes the place of the wall
  // (plinth and cornice are taller than that and would cross each other).
  let foot = null;
  if (!cross) {
    const rising = height(from) < height(to), end = rising ? from : to;
    let u = end;
    while (u > from - .01 && u < to + .01 && height(u) < .5) u += rising ? .1 : -.1;
    if (Math.abs(u - end) > .05 && u > from && u < to) {
      foot = rising ? [end - .15, u + .1] : [u - .1, end + .15];
      if (rising) from = u; else to = u;
    }
  }
  if (to - from < .5) return;
  // At the terrace face the floor below a ramp wall jumps to the upper level: a stone that reaches past the end of the
  // wall keeps the level of the end, or it would be torn up by a storey.
  const inside = u => Math.min(to, Math.max(from, u)), base = u => w.lo(inside(u)), top = u => w.hi(inside(u));
  if (foot) {
    mason.set({ style: 1, ao: .95, tone: .6 }).box(w, foot[0], foot[1], -WALL_THICK - .06, .5, 0, .54, base, { bottom: false });
    mason.set({ style: 1, ao: 1, tone: .4 }).box(w, foot[0] - .07, foot[1] + .07, -WALL_THICK - .13, .57, .54, .66, base);
  }
  const bays = Math.max(1, Math.round((to - from) / 5.6)), bay = (to - from) / bays;
  const stair = u => cross && stairs().some(s => s.face === w.z && w.x + u > s.x0 - .9 && w.x + u < s.x1 + .9);
  const kinds = ['fountain', 'door', 'garden', 'lantern'];
  const openings = [];
  for (let i = 0; i < bays; i++) {
    const u0 = from + i * bay, u1 = u0 + bay, mid = (u0 + u1) / 2, low = Math.min(height(u0), height(u1));
    const tone = rnd(), H = u => height(u);
    mason.set({ style: 0, ao: 1, tone });
    const half = Math.min(1.35, (bay - 1.75) / 2), tall = low > 3.3 && half > .7;
    if (!tall) { mason.panel(w, u0, u1, 0, H, 0, base, { step: 1.2 }); continue; }
    const sill = .5, spring = Math.min(2.45, low - half - 1.15), split = low > 6.2 ? 4.7 : null;
    const kind = stair(mid) ? 'none' : kinds[(i + seed) % kinds.length];
    if (kind === 'none') mason.panel(w, u0, u1, 0, split ? split : H, 0, base);
    else {
      const depth = kind === 'garden' ? .5 : .68, floorSill = kind === 'door' ? .14 : kind === 'fountain' ? .02 : sill;
      mason.niche(w, u0, u1, 0, split || H, base, { centre: mid, half, sill: floorSill, spring, depth, segments: rich ? 12 : 7 });
      mason.voussoirs(w, base, { centre: mid, half, spring, width: .36, proud: .12, stones: rich ? 11 : 7 });
      // imposts carry the arch
      mason.set({ style: 1, ao: 1 });
      for (const side of [-1, 1]) mason.box(w, mid + side * half - (side < 0 ? .44 : 0), mid + side * half + (side < 0 ? 0 : .44), 0, .14, spring - .22, spring, base);
      fillArch(mason, trim, bag, w, base, kind, mid, floorSill, spring, half, depth, 1);
      openings.push([mid - half - .1, mid + half + .1, floorSill < .3]);
    }
    if (split) {
      // the upper order: a small blind arcade above the string course
      const n = bay > 5 ? 3 : 2, room = bay - 1.1, each = room / n, r = Math.min(.5, each / 2 - .16);
      const sill2 = split + .48, spring2 = Math.min(sill2 + .75, low - r - .95);
      for (let k = 0; k < n; k++) {
        const c = mid - room / 2 + each * (k + .5), a = k === 0 ? u0 : c - each / 2, b = k === n - 1 ? u1 : c + each / 2;
        mason.set({ style: 0, ao: 1, tone }).niche(w, a, b, split, H, base, { centre: c, half: r, sill: sill2, spring: spring2, depth: .42, segments: rich ? 8 : 5 });
        mason.voussoirs(w, base, { centre: c, half: r, spring: spring2, width: .16, proud: .07, stones: 7, keystone: false });
        mason.set({ style: 1, ao: .95 }).box(w, c - r - .1, c + r + .1, 0, .16, sill2 - .12, sill2, base);
        if (rich && (i + k) % 3 === 0) { const p = along(w, c, .02); bag.plant(k % 2 ? 'fern' : 'agapanthus', p.x, p.z, base(c) + sill2, .5, Math.atan2(w.nx, w.nz)); }
        else if ((i + k) % 3 === 1) {
          // a lit window behind a bronze screen
          trim.panel(w, 'warm', c - r + .06, c + r - .06, sill2 + .02, v => spring2 + Math.sqrt(Math.max(0, (r - .06) ** 2 - (v - c) ** 2)), -.4, base);
          for (const off of [-r / 2.6, r / 2.6]) trim.box(w, 'bronze', c + off - .012, c + off + .012, -.4, -.37, sill2, spring2 + r * .8, base);
          trim.box(w, 'bronze', c - r, c + r, -.4, -.37, spring2 - .02, spring2 + .02, base);
        }
      }
    }
  }
  // plinth between the door openings
  mason.set({ style: 1, ao: .9, tone: .3 });
  let start = from, last = to;
  while (start < last && height(start) < 1.25) start += .2;
  while (last > start && height(last) < 1.25) last -= .2;
  for (const [a, b, door] of [...openings.filter(o => o[2]), [last, last, false]]) {
    if (a - start > .3) mason.sweep(w, [[0, 0], [.2, 0], [.2, .42], [.12, .52], [0, .56]], { u0: start, u1: a, base, caps: true, shade: [.6, .8, 1, 1] });
    start = b;
    if (!door) continue;
  }
  // string course
  const tallFrom = from, tallTo = to;
  let runStart = null;
  for (let u = tallFrom; u <= tallTo + 1e-6; u += .4) {
    const tall = height(u) > 6.2 && u + .4 <= tallTo + 1e-6;
    if (tall && runStart === null) runStart = u;
    if (!tall && runStart !== null) {
      mason.set({ style: 1, ao: 1 }).sweep(w, [[0, 4.42], [.07, 4.48], [.09, 4.56], [.24, 4.62], [.24, 4.78], [0, 4.86]], { u0: runStart, u1: u, base, caps: true, shade: [.6, .7, .8, 1, 1] });
      runStart = null;
    }
  }
  // cornice and coping
  mason.set({ style: 1, ao: 1, tone: .5 }).sweep(w, [[0, -.66], [.07, -.6], [.09, -.46], [.24, -.36], [.3, -.26], [.46, -.2], [.46, -.02], [.4, .03], [-.04, .03]],
    { u0: from, u1: to, base: top, caps: true, step: cross ? 2.4 : 1.2, shade: [.55, .65, .6, .7, .85, 1, 1, 1] });
  if (rich && quality !== 'medium') for (let u = from + .25; u < to - .2; u += .46) {
    if (height(u) < 1.4) continue;
    mason.set({ style: 1, ao: .8 }).box(w, u, u + .2, 0, .2, -.6, -.45, top, { bottom: true });
  }
  if (!cross) {
    // the street side of the coping
    mason.set({ style: 1, ao: 1 }).sweep(w, [[-.04, .03], [-WALL_THICK - .02, .03], [-WALL_THICK - .02, -.2]], { u0: from, u1: to, base: top, step: 1.2 });
  }
  // buttresses
  for (let i = 0; i <= bays; i++) {
    const u = from + i * bay, H = height(Math.min(to - .1, Math.max(from + .1, u)));
    if (H < 2.4 || stair(u)) continue;
    const a = Math.max(from, u - .46), b = Math.min(to, u + .46), tall = H > 6.2;
    mason.set({ style: 1, ao: .9, tone: rnd() }).box(w, a - .06, b + .06, 0, .56, 0, .62, base);
    mason.set({ style: 0, ao: .97 }).box(w, a, b, 0, .48, .62, Math.min(4.3, H - .62), base, { bottom: false });
    if (tall) {
      mason.set({ style: 1, ao: 1 }).box(w, a - .05, b + .05, 0, .56, 4.3, 4.52, base);
      mason.set({ style: 0, ao: 1 }).box(w, a + .08, b - .08, 0, .36, 4.52, H - .6, base, { bottom: false });
    }
    const p = along(w, u, .26);
    bag.block(Math.min(p.x, along(w, a, 0).x) - (w.nx ? .3 : 0), Math.min(p.z, along(w, a, 0).z) - (w.nz ? .3 : 0),
      Math.max(p.x, along(w, b, .56).x) + (w.nx ? .3 : 0), Math.max(p.z, along(w, b, .56).z) + (w.nz ? .3 : 0), base(u), base(u) + 2.5);
    // a wall lantern on a bronze arm
    if (H > 3.6) {
      trim.box(w, 'bronze', u - .03, u + .03, .48, .72, 3.22, 3.27, base);
      trim.lantern(w, u, 2.86, .74, base);
      const l = along(w, u, .8);
      bag.lamp(l.x, l.z, base(u) + 3, 5.5, 1);
    }
    bag.stamp(p.x, p.z, 1.2, .8, Math.atan2(w.nx, w.nz), 'buttress');
  }
  // hanging flowers over the cornice
  for (let u = from + 1.4; u < to - 1; u += 2.6 + rnd() * 3.4) {
    if (height(u) < 2.4) continue;
    const p = along(w, u, .5), r = rnd();
    bag.plant(r < .7 ? 'bougainhang' : 'vine', p.x, p.z, top(u) + .02, .75 + rnd() * .5, Math.atan2(w.nx, w.nz));
    if (r < .3) bag.plant('bougain', p.x - w.nx * .3, p.z - w.nz * .3, top(u), .5 + rnd() * .2, r * 20);
  }
  // planting at the foot, between the arches
  for (let i = 1; i < bays; i++) {
    const u = from + i * bay, p = along(w, u + (rnd() < .5 ? -.85 : .85), .42);
    if (!stair(u) && height(u) > 2 && rnd() < .6) bag.plant(rnd() < .5 ? 'grass' : 'fern', p.x, p.z, floorWorld(p.x, p.z), .55 + rnd() * .35, rnd() * 6);
  }
}

// Balustrades along the tops of the walls, gaps where stairs arrive.
function railWalls(bag) {
  for (const w of walls()) {
    if (w.kind === 'cross') {
      const gaps = stairs().filter(s => s.face === w.z && s.x0 < w.x + w.len && s.x1 > w.x).map(s => ({ x0: s.gap[0], x1: s.gap[1] })).sort((a, b) => a.x0 - b.x0);
      let x = w.x + .1;
      for (const s of [...gaps, { x0: w.x + w.len - .1, x1: 0 }]) {
        if (s.x0 - x > 1) balustradeRun(bag, x, w.z + .2, s.x0, w.z + .2, () => w.hi(0) + .03);
        x = s.x1;
      }
      continue;
    }
    // ramp walls: along the street edge, wherever the drop is worth guarding
    const street = w.edge + w.nx * -.14;
    let z0 = null;
    const zLo = w.from, zHi = w.to;
    for (let z = zLo; z <= zHi + 1e-6; z += .5) {
      const drop = landHeight(w.edge, z) - terraceOf(z), tall = drop > .55 && z + .5 <= zHi + 1e-6;
      if (tall && z0 === null) z0 = z;
      if (!tall && z0 !== null) {
        if (z - z0 > 1.5) balustradeRun(bag, street, z0, street, z, (x, pz) => landHeight(x, pz) + .02);
        z0 = null;
      }
    }
  }
}

// Where the climbing street dips below the upper terrace (the first metres of a ramp) a low face closes the step.
function closeSteps(mason) {
  for (const w of walls()) {
    if (w.kind !== 'ramp') continue;
    const a = w.from, b = w.face, side = frame(w.edge, w.nx > 0 ? a : b, -w.nx, 0, b - a, () => w.upper, () => w.upper, 'step');
    const zAt = u => (w.nx > 0 ? a + u : b - u);
    mason.set({ style: 1, ao: .9 }).panel(side, 0, b - a, u => Math.min(0, landHeight(w.edge, zAt(u)) - w.upper), 0, 0, () => w.upper, { step: .8 });
  }
}

// Stone piers where the walls of a street and of a terrace meet.
function corners(mason, bag) {
  const inner = LINES.flatMap(l => [l - STREET_EDGE - WALL_THICK, l + STREET_EDGE + WALL_THICK]);
  for (const [face, hi, lo] of [[FACE_SM, LEVELS[1], LEVELS[0]], [FACE_MN, LEVELS[2], LEVELS[1]]]) {
    for (const x of inner) {
      const f = frame(x - .62, face, 0, 1, 1.24, () => lo, () => hi, 'corner'), H = hi - lo;
      mason.set({ style: 1, ao: .85, tone: .7 }).box(f, -.06, 1.3, -.55, .72, 0, .7, () => lo);
      mason.set({ style: 4, ao: 1 }).box(f, 0, 1.24, -.5, .64, .7, H - .65, () => lo, { bottom: false });
      mason.set({ style: 1, ao: 1 }).box(f, -.16, 1.4, -.66, .82, H - .65, H - .42, () => lo);
      mason.box(f, -.06, 1.3, -.56, .72, H - .42, H + .5, () => lo);
      mason.box(f, -.2, 1.44, -.7, .86, H + .5, H + .68, () => lo);
      bag.place('balustrade-urn', x, face + .06, hi + .66, 0);
      bag.plant('bougain', x, face + .06, hi + 2, .55);
      bag.plant('bougainhang', x, face + .9, hi + .6, .9, 0);
      bag.block(x - .7, face - .6, x + .7, face + .75, lo, hi + 1.4);
    }
  }
}

export function* buildWalls(mason, trim, bag, quality) {
  let seed = 3;
  for (const w of walls()) { buildWall(mason, trim, bag, w, quality, (seed += 7)); yield; }
  closeSteps(mason);
  corners(mason, bag);
  for (const s of stairs()) buildStair(mason, bag, s);
  railWalls(bag);
  for (const w of walls()) {
    if (w.kind === 'cross') bag.block(w.x, w.z - .15, w.x + w.len, w.z + .15, w.lo(0) - .2, w.hi(0) + 1.1);
  }
}
