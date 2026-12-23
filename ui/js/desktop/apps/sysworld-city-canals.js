// Stone of the two canals: basin walls and floors, weirs, water stairs, copings with their balustrades, the arched
// bridges under the cross streets and the footbridge. No water: the water renderer fills the pools.
// Here v is the world height itself (base 0).
import { frame, planY, archHeight, waterStairs, POOLS, REACH_SPANS, ARCH, LINES, HALF, DECKS, DEPTH, poolAt } from './sysworld-city-plan.js';
import { balustradeRun } from './sysworld-city-kitbag.js';
import { landHeight, CITY } from './sysworld-land.js';

const SEA = () => 0;
const rand = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;

// The vault of a bridge: a segmental arch over the water, its crown safely below the carriageway.
export function vault(line, deck) {
  const low = Math.min(landHeight(line, deck.from), landHeight(line, deck.to), landHeight(line, (deck.from + deck.to) / 2));
  const level = poolAt(line, (deck.from + deck.to) / 2, POOLS[line]).level, crown = low - .34, spring = Math.min(level + .06, crown - .42);
  return { spring, crown, rise: crown - spring, level, at: dx => spring + (crown - spring) * Math.sqrt(Math.max(0, 1 - (dx / HALF) ** 2)) };
}

function slabFloor(builder, x0, x1, z0, z1, Y, data) {
  const n = Math.max(1, Math.ceil((z1 - z0) / 2.4));
  for (let j = 0; j < n; j++) {
    const a = z0 + (z1 - z0) * j / n, b = z0 + (z1 - z0) * (j + 1) / n;
    for (let i = 0; i < 2; i++) {
      const p = x0 + (x1 - x0) * i / 2, q = x0 + (x1 - x0) * (i + 1) / 2, v = (x, z) => [x, planY(x, z, Y), z, x, z];
      builder.quad('stone', v(p, a), v(p, b), v(q, b), v(q, a), data);
    }
  }
}

function basinWalls(mason, builder, bag, line) {
  const pools = POOLS[line];
  pools.forEach((pool, index) => {
    const bed = pool.level - DEPTH;
    // cut at every bridge face, so that walls under a deck stop at the springing
    const cuts = [pool.from, pool.to, ...DECKS.flatMap(d => [d.from, d.to]).filter(z => z > pool.from + .01 && z < pool.to - .01)].sort((a, b) => a - b);
    for (let c = 0; c + 1 < cuts.length; c++) {
      const a = cuts[c], b = cuts[c + 1], deck = DECKS.find(d => (a + b) / 2 > d.from && (a + b) / 2 < d.to);
      for (const side of [-1, 1]) {
        const x = line + side * HALF, nx = -side;
        const f = frame(x, nx > 0 ? b : a, nx, 0, b - a, SEA, SEA, 'basin'), zAt = u => (nx > 0 ? b - u : a + u);
        const top = deck ? vault(line, deck).spring : u => landHeight(x, zAt(u)) - .2;
        mason.set({ style: 0, ao: deck ? .55 : .95, wet: pool.level, tone: (index * .31) % 1 }).panel(f, 0, b - a, bed, top, 0, SEA, { step: 1.3 });
        // a projecting ledge just above the water
        mason.set({ style: 1, ao: .9 }).sweep(f, [[0, pool.level - .3], [.12, pool.level - .24], [.12, pool.level - .06], [0, pool.level - .02]], { base: SEA, step: 2.4, caps: true, shade: [.6, .9, 1] });
      }
    }
    slabFloor(builder, line - HALF, line + HALF, pool.from, pool.to, bed, [.62, pool.level, 5, (index * .17) % 1]);
  });
}

function weirs(mason, bag, line) {
  const pools = POOLS[line];
  for (let i = 0; i + 1 < pools.length; i++) {
    const p = pools[i], next = pools[i + 1];
    if (p.drop < .02) continue;
    const z = p.to, lip = p.level - .07, low = next.level - DEPTH;
    const f = frame(line - HALF, z, 0, 1, HALF * 2, SEA, SEA, 'weir');
    mason.set({ style: 1, ao: .95, wet: p.level, tone: .2 }).sweep(f,
      [[.02, low], [.02, lip - .34], [.1, lip - .2], [.13, lip - .09], [.08, lip - .025], [-.04, lip], [-.26, lip - .02], [-.44, lip - .16], [-.46, p.level - DEPTH]],
      { base: SEA, step: 1.5 });
    // cheek stones guide the water over the lip
    for (const [u0, u1] of [[0, .46], [HALF * 2 - .46, HALF * 2]]) {
      mason.set({ style: 4, ao: .9, wet: p.level }).box(f, u0, u1, -.62, .2, low, p.level + .26, SEA, { bottom: false });
      mason.set({ style: 1, ao: 1 }).box(f, u0 - .05, u1 + .05, -.68, .26, p.level + .26, p.level + .4, SEA);
    }
    bag.plant('fern', line - HALF + .28, z - .25, p.level + .4, .6, i);
    bag.plant('fern', line + HALF - .28, z - .25, p.level + .4, .5, i * 2.3);
  }
}

function copings(mason, bag, line, rnd) {
  const stairsHere = waterStairs().filter(s => s.line === line);
  for (const [from, to] of REACH_SPANS) {
    for (const side of [-1, 1]) {
      const x = line + side * HALF, nx = -side, len = to - from;
      const f = frame(x, nx > 0 ? to : from, nx, 0, len, SEA, SEA, 'coping'), zAt = u => (nx > 0 ? to - u : from + u);
      const base = u => landHeight(x, zAt(u));
      mason.set({ style: 1, ao: 1, wet: -100, tone: .4 }).sweep(f, [[0, -.26], [.1, -.2], [.13, -.08], [.11, .03], [.03, .09], [-.47, .09], [-.47, -.04]],
        { base, step: 1.25, caps: true, shade: [.6, .75, .9, 1, 1, 1] });
      // the balustrade, open where stairs lead down and where the footbridge starts
      const gaps = stairsHere.filter(s => s.side === side && s.z >= from && s.z < to).map(s => [s.z - .25, s.z + 1.35]);
      if (ARCH.z > from && ARCH.z < to) gaps.push([ARCH.z - ARCH.half - .1, ARCH.z + ARCH.half + .1]);
      gaps.sort((a, b) => a[0] - b[0]);
      let z = from + .25;
      const bx = x + side * .2, foot = (px, pz) => landHeight(px, pz) + .085;
      for (const [a, b] of [...gaps, [to - .25, 0]]) {
        if (a - z > .8) balustradeRun(bag, bx, z, bx, a, foot, { span: 6.4 });
        z = b;
      }
      // the whole edge holds walkers back, gaps included
      for (let a = from; a < to - .01; a += 3) {
        const b = Math.min(to, a + 3);
        if (ARCH.z + ARCH.half > a && ARCH.z - ARCH.half < b) continue;
        bag.block(bx - .2, a, bx + .2, b, landHeight(bx, b) - .2, landHeight(bx, a) + 1.1);
      }
      bag.shades.push([x + side * .46, from, x + side * .46, to, .7, .6]);
      bag.damps.push([x + side * .5, from, x + side * .6, to, .5, .45]);
      // green spilling over the edge into the basin
      for (let zz = from + 1 + rnd() * 3; zz < to - 1; zz += 3.2 + rnd() * 4) {
        if (Math.abs(zz - ARCH.z) < 2) continue;
        const kind = rnd();
        bag.plant(kind < .55 ? 'vine' : kind < .8 ? 'bougainhang' : 'fern', line + side * 2.92, zz, landHeight(x, zz) - (kind < .8 ? .03 : .34), .55 + rnd() * .5, nx > 0 ? Math.PI / 2 : -Math.PI / 2);
      }
    }
  }
}

function bridges(mason, trim, builder, bag, line, quality) {
  const segments = quality === 'low' ? 8 : 16;
  for (const deck of DECKS) {
    const v = vault(line, deck), quay = deck.kind === 'quay';
    // the barrel under the deck
    const n = Math.max(1, Math.ceil((deck.to - deck.from) / 2.4));
    const rows = Array.from({ length: n + 1 }, (_, j) => {
      const z = deck.from + (deck.to - deck.from) * j / n;
      return Array.from({ length: segments + 1 }, (_, i) => {
        const dx = -HALF * Math.cos(Math.PI * i / segments), Y = v.at(dx);
        return [line + dx, planY(line + dx, z, Y), z, z, dx * 1.2];
      });
    });
    builder.grid('stone', rows, [.42, v.level, 0, .5]);
    for (const [z, nz] of [[deck.from, -1], [deck.to, 1]]) {
      if (quay && nz > 0) continue;                 // the mouth belongs to the quay wall
      const width = HALF * 2 + .94, f = frame(line - nz * width / 2, z, 0, nz, width, SEA, SEA, 'bridge');
      const mid = width / 2, deckTop = u => landHeight(line + (u - mid) * f.tx, z);
      const bed = poolAt(line, z - nz * .1, POOLS[line]).level - DEPTH;
      mason.set({ style: 0, ao: 1, wet: v.level, tone: .6, name: 'stone' });
      const n2 = segments;
      for (let i = 0; i < n2; i++) {
        const a = mid - HALF * Math.cos(Math.PI * i / n2), b = mid - HALF * Math.cos(Math.PI * (i + 1) / n2);
        mason.panel(f, a, b, u => v.at(u - mid), u => deckTop(u) - .2, 0, SEA);
      }
      for (const [a, b] of [[0, mid - HALF], [mid + HALF, width]]) mason.panel(f, a, b, bed, u => deckTop(u) - .2, 0, SEA);
      mason.voussoirs(f, SEA, { centre: mid, half: HALF, spring: v.spring, rise: v.rise, width: .3, proud: .12, stones: quality === 'low' ? 11 : 17 });
      // moulded string under the parapet, covering the edge of the deck
      mason.set({ style: 1, ao: 1, wet: -100, tone: .5 }).sweep(f, [[0, -.3], [.1, -.25], [.13, -.16], [.24, -.11], [.24, .035], [-.34, .045]],
        { base: deckTop, step: 1.2, caps: true, shade: [.55, .65, .8, .95, 1] });
      const pz = z - nz * .16;
      balustradeRun(bag, line - 3.22, pz, line + 3.22, pz, (x, zz) => landHeight(x, zz) + .04, { lanterns: true, span: 6.5 });
      // lamps under the string and the bridge's shade on the canal walls
      for (const u of [.24, width - .24]) {
        trim.box(f, 'bronze', u - .03, u + .03, 0, .3, deckTop(u) - .42, deckTop(u) - .38, SEA);
        trim.lantern(f, u, deckTop(u) - .98, .3, SEA);
        const x = f.x + f.tx * u, lz = z + nz * .4;
        bag.lamp(x, lz, deckTop(u) - .7, 4.5, .9);
      }
      bag.shades.push([line - HALF, z, line + HALF, z + nz * .5, .8, .6]);
    }
  }
}

function waterSteps(mason, bag) {
  for (const s of waterStairs()) {
    const nx = -s.side, x = s.line + s.side * HALF, top = landHeight(x, s.z), landing = 1.0;
    const drop = top - (s.level - .1), steps = Math.ceil(drop / .2), rise = drop / steps, tread = (s.run - landing) / steps;
    const f = frame(x, nx > 0 ? s.z + s.run : s.z, nx, 0, s.run, SEA, SEA, 'steps');
    const u = t => (nx > 0 ? s.run - t : t);                // t metres south of the top
    let t = 0, height = top + .07;
    const slab = (length, h) => {
      const a = Math.min(u(t), u(t + length)), b = Math.max(u(t), u(t + length));
      mason.set({ style: 1, ao: .9, wet: s.level, tone: (h * 2.3) % 1 }).box(f, a, b, 0, .84, s.level - .7, h, SEA, { bottom: false });
      t += length;
    };
    slab(landing, height);
    for (let i = 0; i < steps; i++) { height -= rise; slab(tread, height); }
    bag.damps.push([x - .6, s.z - .2, x + .6, s.z + 1.2, .6, .7]);
    bag.openings.push({ x, z: s.z + .5, line: s.line });
  }
}

function footbridge(mason, builder, ground, bag, line) {
  const span = HALF + 1.6, n = 24, z0 = ARCH.z - ARCH.half + .2, z1 = ARCH.z + ARCH.half - .2;
  const walk = x => archHeight(x, ARCH.z);
  const rows = [];
  for (let i = 0; i <= n; i++) {
    const x = line - span + 2 * span * i / n;
    rows.push({ x, y: planY(x, ARCH.z, landHeight(x, ARCH.z)) + walk(x) + .012 });
  }
  for (let i = 0; i < n; i++) {
    const a = rows[i], b = rows[i + 1], p = (r, z) => [r.x, r.y, z, r.x, z];
    ground.quad('ground', p(a, z0), p(a, z1), p(b, z1), p(b, z0), [0, 0]);
  }
  // the soffit
  const under = [z0, (z0 + z1) / 2, z1].map(z => Array.from({ length: 17 }, (_, i) => {
    const dx = -HALF + 2 * HALF * i / 16, x = line + dx;
    return [x, planY(x, z, landHeight(x, z)) + walk(x) - .36 - .5 * (dx / HALF) ** 2, z, z, dx * 1.2];
  }));
  builder.grid('stone', under, [.45, POOLS[line][1].level, 0, .3]);
  for (const z of [ARCH.z - ARCH.half + .16, ARCH.z + ARCH.half - .16]) {
    bag.place('canal-arch', line, z, landHeight(line, z), 0, span / 3.8);
    // the newel ends stand beside the walk along the canal, which must stay free
    bag.block(line - span + .45, z - .2, line + span - .45, z + .2, landHeight(line, z) - .2, landHeight(line, z) + 2.2);
  }
  bag.supports.push({ x0: line - span, x1: line + span, z0, z1, arch: true });
}

export function* buildCanals(mason, trim, builder, ground, bag, quality) {
  const rnd = rand(91);
  for (const line of LINES) {
    basinWalls(mason, builder, bag, line);
    yield;
    weirs(mason, bag, line);
    yield;
    copings(mason, bag, line, rnd);
    yield;
    bridges(mason, trim, builder, bag, line, quality);
    yield;
    footbridge(mason, builder, ground, bag, line);
    // the mouth of the gorge at the north edge: piers with urns beside the water
    for (const side of [-1, 1]) {
      const x = line + side * (HALF + .5), z = CITY[1] + .5, top = landHeight(line, z), f = frame(x - .55, z, 0, 1, 1.1, SEA, SEA, 'pier');
      mason.set({ style: 4, ao: 1, wet: POOLS[line][0].level }).box(f, 0, 1.1, -.5, .5, POOLS[line][0].level - DEPTH, top + .7, SEA, { bottom: false });
      mason.set({ style: 1, ao: 1, wet: -100 }).box(f, -.12, 1.22, -.62, .62, top + .7, top + .92, SEA);
      bag.place('balustrade-urn', x, z, top + .9, 0);
      bag.plant('bougain', x, z, top + 2.3, .55);
      bag.block(x - .65, z - .6, x + .65, z + .6, top - 1, top + 2.4);
    }
  }
  waterSteps(mason, bag);
}
