// Where the city meets the island: the harbour quay wall in the south, and in the west, north and east either a
// retaining wall (the land drops away), a garden wall (the land rises) or paving that breaks up into the meadow.
// heightAt is the terrain's height in world metres.
import { frame, planY, floorWorld, LINES, HALF, DEPTH, POOLS } from './sysworld-city-plan.js';
import { balustradeRun } from './sysworld-city-kitbag.js';
import { vault } from './sysworld-city-canals.js';
import { DECKS } from './sysworld-waterways.js';
import { toWorld, CITY } from './sysworld-land.js';

const SEA = () => 0;
const rand = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const WATER_STAIRS = [-50, 44];

// ---- the harbour front ------------------------------------------------------------------------------------------
export function buildQuay(mason, trim, bag, quality) {
  // the face stands a little proud of the city edge: the ground's height-field rim reaches this far
  const z = CITY[3] + .75, top = 2.5, quayDeck = DECKS[DECKS.length - 1];
  const spans = [[CITY[0], LINES[0] - HALF - .2], [LINES[0] + HALF + .2, LINES[1] - HALF - .2], [LINES[1] + HALF + .2, CITY[2]]];
  const face = (a, b) => frame(a, z, 0, 1, b - a, SEA, SEA, 'quay');
  const wale = [[0, -1], [.34, -.8], [.34, .16], [.22, .34], [0, .42]];
  for (const [a, b] of spans) {
    const f = face(a, b), len = b - a;
    mason.set({ style: 4, ao: 1, wet: .34, tone: .3 }).panel(f, 0, len, -4, 2.2, 0, SEA, { step: 2.4 });
    mason.set({ style: 1, ao: 1, wet: .34 }).sweep(f, wale, { base: SEA, caps: true, shade: [.5, .8, 1, 1] });
    mason.set({ style: 1, ao: 1, wet: -100, tone: .5 }).sweep(f, [[0, 2.04], [.1, 2.12], [.12, 2.24], [.28, 2.32], [.3, 2.46], [.22, 2.525], [-1.32, 2.512]],
      { base: SEA, caps: true, shade: [.55, .65, .75, .9, 1, 1] });
    const bays = Math.max(1, Math.round(len / 7.6)), each = len / bays;
    for (let i = 0; i <= bays; i++) {
      const u = Math.min(len - .5, Math.max(.5, i * each));
      mason.set({ style: 4, ao: .96, wet: .34, tone: .8 }).box(f, u - .5, u + .5, 0, .3, -4, 2.04, SEA, { bottom: false });
      if (i === bays) continue;
      const mid = i * each + each / 2, x = a + mid;
      if (WATER_STAIRS.some(s => Math.abs(x - s) < 6)) continue;
      // fender timbers with bronze straps, and a mooring ring between them
      for (const off of [-1.1, 1.1]) {
        trim.box(f, 'wood', mid + off - .16, mid + off + .16, .02, .34, -1.1, 1.95, SEA);
        for (const y of [.25, 1.55]) trim.box(f, 'bronze', mid + off - .19, mid + off + .19, .34, .37, y, y + .09, SEA);
      }
      trim.disc(f, 'dark', mid, 1.5, .0, .13, SEA);
      for (let k = 0; k < 10; k++) {
        const s = k * Math.PI / 5, n = (k + 1) * Math.PI / 5;
        trim.box(f, 'dark', mid + Math.cos((s + n) / 2) * .26 - .075, mid + Math.cos((s + n) / 2) * .26 + .075, .1, .15, 1.24 + Math.sin((s + n) / 2) * .26 - .04, 1.24 + Math.sin((s + n) / 2) * .26 + .04, SEA);
      }
    }
    bag.block(a, z - .45, b, z + .1, top - 6, top + 1);
    bag.shades.push([a, z - .5, b, z, .4, .35]);
  }
  // stairs down to the water, running along the wall
  for (const x of WATER_STAIRS) {
    const steps = 16, tread = .34, rise = 2.75 / steps, f = face(x - 3.4, x - 3.4 + 2 + steps * tread);
    const slab = (u0, u1, h) => {
      mason.set({ style: 1, ao: .95, wet: .34, tone: (h * 1.9) % 1 }).box(f, u0, u1, 0, 1.6, -3.2, h, SEA, { bottom: false });
      mason.set({ style: 4, ao: .9, wet: .34 }).box(f, u0, u1, 1.6, 1.86, -3.2, h + .12, SEA, { bottom: false });
    };
    slab(0, 2, top);
    for (let i = 0; i < steps; i++) slab(2 + i * tread, 2 + (i + 1) * tread, top - (i + 1) * rise);
    bag.place('balustrade-pier', x - 3.3, z - .25, top, 0);
    bag.place('balustrade-pier', x - 1.3, z - .25, top, 0);
  }
  // the canal mouths: a sculpted lip, a vaulted arch with its keystone and a crest with urns above
  for (const line of LINES) {
    const v = vault(line, quayDeck), level = POOLS[line][POOLS[line].length - 1].level;
    // the arch stays on the city edge, where the water leaves the canal: a recess between two piers
    const width = HALF * 2 + .4, mid = width / 2, f = frame(line - mid, CITY[3], 0, 1, width, SEA, SEA, 'mouth');
    mason.set({ style: 1, ao: 1, wet: level, tone: .25 }).sweep(f,
      [[.34, -4], [.34, level - .9], [.24, level - .48], [.12, level - .22], [-.04, level - .11], [-.3, level - .1], [-.55, level - .26], [-.6, level - DEPTH]],
      { base: SEA, u0: .2, u1: width - .2, step: 1.5 });
    const n = quality === 'low' ? 8 : 16;
    mason.set({ style: 0, ao: 1, wet: level, tone: .6 });
    for (let i = 0; i < n; i++) {
      const a = mid - HALF * Math.cos(Math.PI * i / n), b = mid - HALF * Math.cos(Math.PI * (i + 1) / n);
      mason.panel(f, a, b, u => v.at(u - mid), 2.2, .02, SEA);
    }
    mason.voussoirs(f, SEA, { centre: mid, half: HALF, spring: v.spring, rise: v.rise, width: .26, proud: .2, stones: 15, d: .02 });
    for (const [a, b] of [[-.25, .25], [width - .25, width + .25]]) {
      mason.set({ style: 4, ao: 1, wet: level, tone: .9 }).box(f, a, b, -.3, 1.02, -4, 2.1, SEA, { bottom: false });
      mason.set({ style: 1, ao: 1, wet: -100 }).box(f, a - .08, b + .08, -.55, 1.12, 2.1, 2.54, SEA);
      bag.place('balustrade-urn', line - width / 2 + (a + b) / 2, z - .05, 2.54, 0);
    }
    mason.set({ style: 1, ao: 1, wet: -100, tone: .5 }).sweep(f, [[.1, 2.16], [.3, 2.3], [.34, 2.46], [.24, 2.56], [-.55, 2.53]], { base: SEA, u0: .2, u1: width - .2, caps: true });
    // a low crest over the arch with a bronze sun: one smooth curve, closed towards the sea and towards the city
    const crest = u => 2.56 + .72 * Math.sqrt(Math.max(0, 1 - ((u - mid) / (mid - .5)) ** 2)), arcs = quality === 'low' ? 10 : 20;
    // equal steps of the angle, so that the steep ends get as many facets as the crown
    const along = i => mid - (mid - .5) * Math.cos(Math.PI * i / arcs), back = frame(line + mid, CITY[3] - .3, 0, -1, width, SEA, SEA, 'crest');
    for (let i = 0; i < arcs; i++) {
      const a = along(i), b = along(i + 1);
      mason.set({ style: 0, ao: 1 }).panel(f, a, b, 2.5, crest, .06, SEA);
      mason.set({ style: 0, ao: .85 }).panel(back, width - b, width - a, 2.5, u => crest(width - u), 0, SEA);
      mason.set({ style: 1, ao: 1 }).box(f, a, b, -.38, .14, -.04, .1, crest)
        .panel(back, width - b, width - a, u => crest(width - u) - .04, u => crest(width - u) + .1, .08, SEA);
    }
    trim.disc(f, 'bronze', mid, 2.9, .06, .26, SEA);
    for (let k = 0; k < 8; k++) {
      const s = k * Math.PI / 4;
      trim.box(f, 'bronze', mid + Math.cos(s) * .38 - .035, mid + Math.cos(s) * .38 + .035, .07, .1, 2.9 + Math.sin(s) * .34 - .035, 2.9 + Math.sin(s) * .34 + .035, SEA);
    }
    bag.block(line - width / 2 - .3, CITY[3] - .5, line + width / 2 + .3, CITY[3] + .2, -2, 4);
    bag.plant('bougainhang', line - 2.6, CITY[3] + .34, 2.5, .8, 0);
    bag.plant('bougainhang', line + 2.6, CITY[3] + .34, 2.5, .8, 0);
  }
}

// ---- west, north, east -------------------------------------------------------------------------------------------
const SIDES = [
  { from: [CITY[0], CITY[3]], to: [CITY[0], CITY[1]], n: [-1, 0] },
  { from: [CITY[0], CITY[1]], to: [CITY[2], CITY[1]], n: [0, -1] },
  { from: [CITY[2], CITY[1]], to: [CITY[2], CITY[3]], n: [1, 0] },
];

export function buildRim(mason, ground, bag, heightAt, quality) {
  const rnd = rand(4243), step = 1.5, w = { x: 0, z: 0 };
  const terrain = (x, z) => { toWorld(x, z, w); return heightAt(w.x, w.z); };
  for (const side of SIDES) {
    const [ax, az] = side.from, [bx, bz] = side.to, [nx, nz] = side.n;
    const length = Math.hypot(bx - ax, bz - az), count = Math.ceil(length / step);
    const samples = Array.from({ length: count + 1 }, (_, i) => {
      const x = ax + (bx - ax) * i / count, z = az + (bz - az) * i / count;
      const floor = floorWorld(x - nx * .1, z - nz * .1), near = terrain(x + nx * 1.6, z + nz * 1.6), far = terrain(x + nx * 2.8, z + nz * 2.8);
      const gap = nz < 0 && LINES.some(l => Math.abs(x - l) < HALF + 1.1);
      const rise = Math.max(near, far) - floor, fall = floor - Math.min(near, far);
      return { x, z, floor, gap, rise, fall, low: Math.min(near, far), kind: gap ? 'gap' : fall > 1.1 ? 'drop' : rise > .9 ? 'bank' : 'open' };
    });
    // no single samples of one kind
    for (let i = 1; i < count; i++) if (samples[i - 1].kind === samples[i + 1].kind && samples[i].kind !== 'gap') samples[i].kind = samples[i - 1].kind;
    for (let i = 0; i < count; i++) {
      const a = samples[i], b = samples[i + 1];
      if (a.kind === 'gap' || b.kind === 'gap') continue;
      const kind = a.kind === b.kind ? a.kind : a.kind === 'open' ? b.kind : a.kind;
      const len = Math.hypot(b.x - a.x, b.z - a.z);
      const lerp = (u0, u1) => u => u0 + (u1 - u0) * u / len;
      // the face frame runs along up x n: its origin is the end that lies "left" seen from outside
      const make = (dx, dz, out) => {
        const tx = dz, tz = -dx, forward = (b.x - a.x) * tx + (b.z - a.z) * tz > 0, p = forward ? a : b, q = forward ? b : a;
        return { f: frame(p.x + out * nx, p.z + out * nz, dx, dz, len, SEA, SEA, 'rim'), p, q };
      };
      if (kind === 'drop') {
        const { f, p, q } = make(nx, nz, .06);
        const top = lerp(p.floor, q.floor), foot = lerp(Math.min(p.low, p.floor - 1.4) - .8, Math.min(q.low, q.floor - 1.4) - .8);
        mason.set({ style: 0, ao: 1, wet: -100, tone: rnd() }).panel(f, 0, len, u => foot(u), u => top(u) - .2, 0, SEA);
        mason.set({ style: 1, ao: 1 }).sweep(f, [[0, -.34], [.1, -.26], [.2, -.16], [.2, .03], [-.42, .035]], { base: top, shade: [.55, .7, .9, 1] });
        if (i % 4 === 1) mason.set({ style: 4, ao: .92 }).box(f, len / 2 - .45, len / 2 + .45, 0, .55, foot(len / 2), top(len / 2) - .34, SEA, { bottom: false });
        balustradeRun(bag, a.x - nx * .14, a.z - nz * .14, b.x - nx * .14, b.z - nz * .14, (x, z) => floorWorld(x, z) + .03, { urns: i % 4 === 0, span: 3, last: i === count - 1 });
        if (i % 3 === 0) bag.plant(rnd() < .5 ? 'vine' : 'bougainhang', a.x + nx * .28, a.z + nz * .28, a.floor, .8 + rnd() * .5, Math.atan2(nx, nz));
      } else if (kind === 'bank') {
        // a garden wall holding the soil of the rising ground, facing the city
        const { f, p, q } = make(-nx, -nz, .12);
        const top = lerp(p.floor + Math.min(1.7, Math.max(.6, p.rise * .6)), q.floor + Math.min(1.7, Math.max(.6, q.rise * .6))), floor = lerp(p.floor, q.floor);
        mason.set({ style: 0, ao: .95, wet: -100, tone: rnd() }).panel(f, 0, len, u => floor(u) - .15, u => top(u) - .12, 0, SEA);
        mason.set({ style: 1, ao: 1 }).sweep(f, [[0, -.16], [.1, -.1], [.1, .04], [-.55, .06], [-.55, -.3]], { base: top, shade: [.65, .9, 1, .8] });
        if (i % 4 === 2) mason.set({ style: 4, ao: .95 }).box(f, len / 2 - .4, len / 2 + .4, -.1, .34, floor(len / 2), top(len / 2) - .14, SEA, { bottom: false });
        bag.block(Math.min(a.x, b.x) - .5, Math.min(a.z, b.z) - .5, Math.max(a.x, b.x) + .5, Math.max(a.z, b.z) + .5, a.floor - .5, a.floor + 2);
        bag.shades.push([Math.min(a.x, b.x), Math.min(a.z, b.z), Math.max(a.x, b.x), Math.max(a.z, b.z), 1.2, .75]);
        if (rnd() < .5) bag.plant('bougainhang', (a.x + b.x) / 2 - nx * .1, (a.z + b.z) / 2 - nz * .1, a.floor + Math.min(1.7, Math.max(.6, a.rise * .6)), .6 + rnd() * .3, Math.atan2(-nx, -nz));
        for (let k = 0; k < 2; k++) bag.plant(['shrub', 'lavender', 'grass', 'agapanthus'][(i + k) % 4], a.x + nx * (.9 + rnd() * .8), a.z + nz * (.9 + rnd() * .8), Math.max(a.floor + .5, terrain(a.x + nx * 1.3, a.z + nz * 1.3)), .7 + rnd() * .5, rnd() * 6);
      }
      // the apron: broken paving and earth running out into the terrain
      const depth = q => (q.kind === 'open' ? 4.6 : 3.2);
      if (kind !== 'drop') {
        const start = kind === 'bank' ? .7 : -.02, rows = kind === 'bank' ? 3 : 5;
        const point = (q, k) => {
          const t = k / rows, d = start + (depth(q) - start) * t, x = q.x + nx * d, z = q.z + nz * d;
          const skirt = q.floor + (terrain(q.x + nx * 2.2, q.z + nz * 2.2) - q.floor) * Math.min(1, Math.max(0, d / 2.2));
          let Y = Math.max(terrain(x, z) + .07, d < 2.2 ? skirt + .05 : -1e9);
          if (kind === 'open' && d < .3) Y = q.floor + .004;
          if (kind === 'bank') { const wall = q.floor + Math.min(1.7, Math.max(.6, q.rise * .6)) - .04; Y = Math.max(Y, wall * (1 - t) + Y * t); }
          if (k === rows) Y -= .22;
          return [x, planY(x, z, Y), z, x, z];
        };
        for (let k = 0; k < rows; k++) {
          const zone = [5, kind === 'bank' ? .55 + .45 * k / rows : (k + .5) / rows];
          const p0 = point(a, k), p1 = point(b, k), p2 = point(b, k + 1), p3 = point(a, k + 1);
          // counter-clockwise seen from above
          const flip = (p1[0] - p0[0]) * (p3[2] - p0[2]) - (p1[2] - p0[2]) * (p3[0] - p0[0]) > 0;
          if (flip) ground.quad('ground', p0, p3, p2, p1, zone); else ground.quad('ground', p0, p1, p2, p3, zone);
        }
      }
      if (kind === 'open') {
        // tumbled wall stones and meadow plants
        if (rnd() < .42) {
          const d = 1.1 + rnd() * .5, high = .3 + rnd() * .4, x = a.x + nx * d, z = a.z + nz * d;
          const { f } = make(-nx, -nz, d), base = Math.max(terrain(x, z), a.floor - .4);
          mason.set({ style: 4, ao: .95, wet: -100, tone: rnd() }).box(f, .1, len * (.5 + rnd() * .5), -.22, .2, base - .3, base + high, SEA, { bottom: false });
          mason.set({ style: 1, ao: 1 }).box(f, .06, len * .5, -.27, .26, base + high, base + high + .1, SEA);
        }
        for (let k = 0; k < (quality === 'low' ? 1 : 3); k++) {
          const d = 1.2 + rnd() * 3.6, x = a.x + nx * d + (b.x - a.x) * rnd(), z = a.z + nz * d + (b.z - a.z) * rnd();
          const pick = rnd();
          const kindName = pick < .28 ? 'grass' : pick < .46 ? 'lavender' : pick < .62 ? 'shrub' : pick < .74 ? 'daisy' : pick < .84 ? 'agapanthus' : pick < .92 ? 'olive' : d > 3 ? 'pine' : 'cypress';
          bag.plant(kindName, x, z, terrain(x, z) + .02, .7 + rnd() * .45, rnd() * 6.28);
        }
      }
    }
  }
}
