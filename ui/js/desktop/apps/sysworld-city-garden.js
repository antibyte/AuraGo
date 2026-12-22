// The garden city: trees for every tree place, lawns with curved outlines wherever a plot is not built on or walked
// on, flower borders, hedges and groves, the botanical garden in the north east and the pine grove behind the spire.
// Lawns are contours of a distance field (links, buildings, plot edge, walls), so they can never close a way.
import { frame, planY, floorWorld, walls, segmentHits, FACE_SM, FACE_MN } from './sysworld-city-plan.js';
import { obstacles, free } from './sysworld-city-space.js';
import { stairs } from './sysworld-city-walls.js';
import { furnishing, SURFACES } from './sysworld-furnishing.js';
import { PODIUMS, DOORS, FLIGHT } from './sysworld-lobbies.js';

export const PLOTS = [];
for (const [z0, z1] of [[-93.4, -83.4], [-70.6, -38.4], [-25.6, 6.6], [19.4, 52.6], [65.4, 72.8]]) {
  for (const [x0, x1] of [[-84.6, -73.3], [-60.4, -24.9], [-11.2, 11.2], [24.9, 59.6], [73.3, 84.6]]) PLOTS.push([x0, z0, x1, z1]);
}
export const BOTANIC = Object.freeze({ x: 42.25, z: -54.5 });
export const GROVE = Object.freeze({ x: 0, z: -54.5 });

const rand = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const hash = (i, j) => { const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return s - Math.floor(s); };
function noise(x, z) {
  const i = Math.floor(x), j = Math.floor(z), a = x - i, b = z - j, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b);
  const top = hash(i, j) + (hash(i + 1, j) - hash(i, j)) * u, low = hash(i, j + 1) + (hash(i + 1, j + 1) - hash(i, j + 1)) * u;
  return top + (low - top) * v;
}

// crown radius and whether the crown starts above the tram, at size 1
const CROWN = { pine: [7.6, true], jacaranda: [6.4, false], palm: [4.9, true], fanpalm: [3.2, true], cypress: [1.5, false], olive: [3.4, false], carob: [5.2, false], banana: [2.0, false] };
const FLOWERS = ['lavender', 'agapanthus', 'daisy', 'grass'];
const BUSHES = ['hibiscus', 'shrub', 'bougain', 'shrub'];
const DENSITY = { low: .28, medium: .55, high: 1, ultra: 1.2 };

const boxDistance = (x, z, r) => {
  const dx = Math.max(r[0] - x, x - r[2]), dz = Math.max(r[1] - z, z - r[3]);
  return dx > 0 || dz > 0 ? Math.hypot(Math.max(dx, 0), Math.max(dz, 0)) : Math.max(dx, dz);
};
const lineDistance = (x, z, a, b) => {
  const dx = b.x - a.x, dz = b.z - a.z, t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - a.x - dx * t, z - a.z - dz * t);
};

// ---- trees ------------------------------------------------------------------------------------------------------
// The tram's own lines (the outer ring): a low crown keeps its width away from them.
const tramDistance = (x, z) => Math.min(Math.abs(Math.abs(x) - 67), Math.abs(z + 77), Math.abs(z - 59));
const buildingDistance = (x, z) => Math.min(
  ...PODIUMS.map(p => boxDistance(x, z, [p.x0, p.z0, p.x1, p.z1])),
  ...DOORS.map(d => Math.hypot(x - d.x, z - d.z)));

function fits(kind, size, x, z) {
  const [radius, high] = CROWN[kind];
  return (high || tramDistance(x, z) - radius * size > 1.5) && buildingDistance(x, z) > radius * size * (high ? .45 : .7);
}
// one kind per street section: palms along the harbour boulevard, jacarandas on the middle cross street, fan palms
// on the upper one, stone pines on the north terrace, cypresses along the canals, olives and carobs on the plots
function sectionKind(x, z, i) {
  if (Math.abs(z - 59) < 9.5) return 'palm';
  if (Math.abs(z - 13) < 9.5) return 'jacaranda';
  if (Math.abs(z + 32) < 9.5) return 'fanpalm';
  if (Math.abs(z + 77) < 9.5) return 'pine';
  if (Math.abs(Math.abs(x) - 18) < 9) return 'cypress';
  if (Math.abs(x) > 58) return 'palm';
  return i % 2 ? 'olive' : 'carob';
}
function tree(bag, kind, x, z, size, yaw, lift = .02, solid = true) {
  let k = kind, s = size;
  if (!fits(k, s, x, z)) s = .75;
  if (!fits(k, s, x, z)) { k = Math.abs(x) > 58 ? 'fanpalm' : 'cypress'; s = .85; }
  const Y = floorWorld(x, z);
  bag.plant(k, x, z, Y + lift, s, yaw);
  // furnished tree places carry their collider with the furnishing
  if (solid) bag.block(x - .28, z - .28, x + .28, z + .28, Y, Y + 3);
  bag.stamp(x, z, CROWN[k][0] * s * 1.4, CROWN[k][0] * s * 1.4, 0, 'tree');
  return k;
}
export function plantTrees(bag) {
  let n = 0;
  for (const item of furnishing()) {
    if (!item.asset.startsWith('tree')) continue;
    const { x, z } = item;
    // nothing stands inside a terrace wall
    if (Math.abs(z - FACE_SM) < .8 || Math.abs(z - FACE_MN) < .8) continue;
    const column = item.asset === 'tree-column';
    const plot = item.area !== 'street';
    const kind = plot && column ? 'cypress' : sectionKind(x, z, n);
    tree(bag, kind, x, z, .78 + hash(n, 3) * .2, hash(n, 7) * 6.283, .02, false);
    n++;
  }
  // cypress pairs beside the flights up to the landmarks and at the foot of the wall stairs
  const pairs = [];
  for (const p of PODIUMS) for (const f of p.stairs) for (const s of [-1, 1]) pairs.push([f.x + s * (f.width / 2 + 2.3), p.z1 + 1.1]);
  for (const s of stairs()) for (const x of [s.x0 - .9, s.x1 + .9]) pairs.push([x, s.face + 2.9]);
  let cypresses = 0;
  for (const [x, z] of pairs) {
    if (!free([x - .4, z - .4, x + .4, z + .4], { gap: 0, walk: .5 })) continue;
    tree(bag, 'cypress', x, z, .8, x);
    cypresses++;
  }
  return { avenue: n, cypresses };
}

// ---- lawns ------------------------------------------------------------------------------------------------------
const STEP = .9, STEP_LOW = 1.5;

function surroundings(plot, extra) {
  const { rects, links } = obstacles(), grown = [plot[0] - 3, plot[1] - 3, plot[2] + 3, plot[3] + 3];
  const near = r => r[0] < grown[2] && r[2] > grown[0] && r[1] < grown[3] && r[3] > grown[1];
  const hard = [];
  for (const r of rects) if (near(r)) hard.push([r, r[4] === 'tree' ? -.3 : r[4] === 'podium' ? .15 : r[4] === 'living' ? .1 : .45]);
  // the paved slabs of the seaward plots become gardens too: their furniture stays clear on its own
  const seaward = Math.abs(plot[0] + plot[2]) > 150;
  for (const s of SURFACES) if (!(seaward && s.kind === 'paving') && near([s.x0, s.z0, s.x1, s.z1])) hard.push([[s.x0, s.z0, s.x1, s.z1], .4, null, true]);
  for (const w of walls()) {
    const r = w.kind === 'cross' ? [w.x, w.z - .2, w.x + w.len, w.z + .2]
      : [w.x - .2, Math.min(w.zAt(0), w.zAt(w.len)), w.x + .2, Math.max(w.zAt(0), w.zAt(w.len))];
    if (near(r)) hard.push([r, .3, 'wall']);
  }
  for (const s of stairs()) { const r = [s.x0, s.face, s.x1, s.face + 2.2]; if (near(r)) hard.push([r, .5]); }
  for (const r of extra) if (near(r)) hard.push([r, .5]);
  const ways = links.filter(([a, b]) => segmentHits(a, b, grown, 0));
  // The walking graph joins the nodes of a plot by every shortcut there is. Paved paths follow the straight and the
  // short links; the long diagonals cross the lawn at grade, and nothing that stands is put on any link.
  const mains = ways.filter(([a, b]) => Math.abs(a.x - b.x) < .6 || Math.abs(a.z - b.z) < .6 || Math.hypot(a.x - b.x, a.z - b.z) < 7);
  return { hard, ways, mains };
}

// Marching squares over the field; returns the lawn's outline segments and its area.
function carpet(ground, stone, plot, field, lift, step) {
  const nx = Math.max(2, Math.ceil((plot[2] - plot[0]) / step)), nz = Math.max(2, Math.ceil((plot[3] - plot[1]) / step));
  const dx = (plot[2] - plot[0]) / nx, dz = (plot[3] - plot[1]) / nz, cx = (plot[0] + plot[2]) / 2, cz = (plot[1] + plot[3]) / 2;
  const v = new Float32Array((nx + 1) * (nz + 1));
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    v[j * (nx + 1) + i] = i === 0 || j === 0 || i === nx || j === nz ? -1 : field(plot[0] + i * dx, plot[1] + j * dz);
  }
  const point = (x, z, up = lift) => [x, floorWorld(x, z, cx, cz) + up, z, x, z];
  // plan y from the world height
  const vertex = (x, z, up) => { const p = point(x, z, up); return [x, planY(x, z, p[1]), z, x, z]; };
  const segments = [];
  let area = 0;
  for (let j = 0; j < nz; j++) {
    let run = -1;
    const z0 = plot[1] + j * dz, z1 = z0 + dz;
    const flush = i => {
      if (run < 0) return;
      const a = plot[0] + run * dx, b = plot[0] + i * dx;
      ground.quad('ground', vertex(a, z0, lift), vertex(a, z1, lift), vertex(b, z1, lift), vertex(b, z0, lift), [1, 0]);
      run = -1;
    };
    for (let i = 0; i < nx; i++) {
      // corners in drawing order: (x0,z0) (x0,z1) (x1,z1) (x1,z0)
      const k = j * (nx + 1) + i, c = [v[k], v[k + nx + 1], v[k + nx + 2], v[k + 1]];
      const inside = c.filter(f => f > 0).length;
      if (inside === 4) {
        area += dx * dz;
        if (run < 0) run = i; else if (i - run >= 2) { flush(i); run = i; }
        continue;
      }
      flush(i);
      if (!inside) continue;
      const x0 = plot[0] + i * dx, at = [[x0, z0], [x0, z1], [x0 + dx, z1], [x0 + dx, z0]];
      const poly = [], cut = [];
      for (let e = 0; e < 4; e++) {
        const a = c[e], b = c[(e + 1) % 4];
        if (a > 0) poly.push(at[e]);
        if ((a > 0) !== (b > 0)) {
          const t = a / (a - b), p = at[e], q = at[(e + 1) % 4], m = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
          poly.push(m);
          cut.push({ m, leaving: a > 0 });
        }
      }
      for (let e = 1; e + 1 < poly.length; e++) ground.tri('ground', vertex(...poly[0], lift), vertex(...poly[e], lift), vertex(...poly[e + 1], lift), [1, 0]);
      area += dx * dz * inside / 4;
      // outline pieces run from where the polygon leaves the lawn to where it comes back
      for (let e = 0; e < cut.length; e++) {
        if (!cut[e].leaving) continue;
        const a = cut[e].m, b = cut[(e + 1) % cut.length].m;
        if (Math.hypot(b[0] - a[0], b[1] - a[1]) > .04) segments.push([a, b]);
      }
    }
    flush(nx);
  }
  // a low stone kerb along the outline; a lawn speck gets none (its kerb would lie on the paving as a loose sliver)
  for (const [a, b] of joined(segments, 2.5)) {
    const tx = b[0] - a[0], tz = b[1] - a[1], len = Math.hypot(tx, tz), ox = -tz / len * .13, oz = tx / len * .13;
    // towards the paving: the side on which the field falls
    const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2, out = field(mx + ox * 2, mz + oz * 2) < field(mx - ox * 2, mz - oz * 2) ? 1 : -1;
    const ex = tx / len * .03, ez = tz / len * .03;
    const p = [a[0] - ex, a[1] - ez], q = [b[0] + ex, b[1] + ez], po = [p[0] + ox * out, p[1] + oz * out], qo = [q[0] + ox * out, q[1] + oz * out];
    const corner = (m, up, u, w) => { const s = vertex(m[0], m[1], up); return [s[0], s[1], s[2], u, w]; };
    const top = lift + .035, data = [1, -100, 1, hash(a[0] * 3, a[1] * 3)];
    const face = (c0, c1, c2, c3) => (out > 0 ? stone.quad('stone', c3, c2, c1, c0, data) : stone.quad('stone', c0, c1, c2, c3, data));
    face(corner(p, top, 0, 0), corner(q, top, len, 0), corner(qo, top, len, .13), corner(po, top, 0, .13));
    face(corner(po, top, 0, .1), corner(qo, top, len, .1), corner(qo, -.01, len, 0), corner(po, -.01, 0, 0));
  }
  return { segments, area };
}

// The segments of outlines that are at least `min` metres long together (ends within 15 cm are joined).
function joined(segments, min) {
  const parent = segments.map((_, i) => i), find = i => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
  const cells = new Map();
  segments.forEach((segment, i) => {
    for (const [x, z] of segment) for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      const key = (Math.round(x / .15) + dx) + ',' + (Math.round(z / .15) + dz);
      for (const j of cells.get(key) || []) parent[find(j)] = find(i);
    }
    for (const [x, z] of segment) {
      const key = Math.round(x / .15) + ',' + Math.round(z / .15);
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push(i);
    }
  });
  const length = new Map();
  segments.forEach(([a, b], i) => length.set(find(i), (length.get(find(i)) || 0) + Math.hypot(b[0] - a[0], b[1] - a[1])));
  return segments.filter((_, i) => length.get(find(i)) >= min);
}

// open ground of a plot in m2 (not built on, not a paved market or plaza) and the part the purpose lawns cover
function openArea(plot, hard) {
  let open = 0, lawn = 0;
  for (let z = plot[1] + .5; z < plot[3]; z += 1) for (let x = plot[0] + .5; x < plot[2]; x += 1) {
    const surface = SURFACES.find(s => x > s.x0 && x < s.x1 && z > s.z0 && z < s.z1);
    if ((surface?.kind === 'paving' && Math.abs(x) < 73) || hard.some(([r, , wall, slab]) => !wall && !slab && boxDistance(x, z, r) < 0)) continue;
    open++;
    if (surface) lawn++;
  }
  return { open, lawn };
}

export function createGarden(ground, stone, mason, bag, quality) {
  const rnd = rand(880301), density = DENSITY[quality] ?? 1, lawns = [], shares = [];
  const put = (kind, x, z, size, lift = .03) => bag.plant(kind, x, z, floorWorld(x, z) + lift, size, rnd() * 6.283);
  const inPlot = (p, c) => c.x > p[0] && c.x < p[2] && c.z > p[1] && c.z < p[3];

  function plant(plot, extra = [], paths = null) {
    const { hard, ways, mains } = surroundings(plot, extra);
    const clear = (x, z, r) => !ways.some(([a, b]) => lineDistance(x, z, a, b) < r);
    const field = (x, z) => {
      let f = Math.min(x - plot[0], plot[2] - x, z - plot[1], plot[3] - z) - .35;
      for (const [r, margin] of hard) { f = Math.min(f, boxDistance(x, z, r) - margin * .8); if (f < -.5) return f; }
      for (const [a, b] of mains) f = Math.min(f, lineDistance(x, z, a, b) - .68);
      if (paths) f = Math.min(f, paths(x, z));
      // the outline swings, always away from what it keeps clear
      return f - noise(x / 3.1, z / 3.1) * .35;
    };
    const rim = Math.abs(plot[0] + plot[2]) > 150, { segments, area } = carpet(ground, stone, plot, field, .035, quality === 'low' ? STEP_LOW : STEP);
    lawns.push({ plot, field });
    const ground_ = openArea(plot, hard);
    if (ground_.open > 20) shares.push(Math.min(1, (area + ground_.lawn) / ground_.open));

    // flower borders in long runs, hedges towards the streets
    for (const [a, b] of segments) {
      const x = (a[0] + b[0]) / 2, z = (a[1] + b[1]) / 2, len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      // the inward normal of the outline
      let nx = (b[1] - a[1]) / len, nz = -(b[0] - a[0]) / len;
      if (field(x + nx * .4, z + nz * .4) < field(x - nx * .4, z - nz * .4)) { nx = -nx; nz = -nz; }
      const outer = Math.min(x - plot[0], plot[2] - x, z - plot[1], plot[3] - z) < 1.4;
      if (!clear(x + nx * .5, z + nz * .5, .55)) continue;
      if (outer) {
        if (rnd() < .5 * density) put('shrub', x + nx * .55, z + nz * .55, .48 + rnd() * .1);
      } else if (noise(x / 5.5 + 9, z / 5.5) > .4 && rnd() < .7 * density) {
        const kind = FLOWERS[Math.floor(noise(x / 7, z / 7 + 4) * 7) % FLOWERS.length];
        put(kind, x + nx * (.3 + rnd() * .25), z + nz * (.3 + rnd() * .25), .55 + rnd() * .3);
      }
    }
    // shrub and leaf groups in the wider parts, a tree where there is room for one
    for (let z = plot[1] + 1.8; z < plot[3] - 1; z += 3.4) for (let x = plot[0] + 1.8; x < plot[2] - 1; x += 3.4) {
      const px = x + (rnd() - .5) * 2, pz = z + (rnd() - .5) * 2, room = field(px, pz);
      if (room < .9 || rnd() > .62 * density || !clear(px, pz, 1.35)) continue;
      const group = noise(px / 9, pz / 9 + 17);
      const kind = group < .42 ? BUSHES[Math.floor(rnd() * 4)] : group < .56 ? 'monstera' : group < .72 ? 'fern' : FLOWERS[Math.floor(rnd() * 4)];
      for (let k = 0; k < 3; k++) put(kind, px + Math.cos(k * 2.1) * .55, pz + Math.sin(k * 2.1) * .55, (kind === 'shrub' || kind === 'hibiscus' || kind === 'bougain' ? .55 : .75) + rnd() * .25);
    }
    if (!paths) {
      for (let z = plot[1] + 3; z < plot[3] - 2; z += rim ? 6.5 : 7.5) for (let x = plot[0] + 3; x < plot[2] - 2; x += rim ? 6.5 : 7.5) {
        const px = x + (rnd() - .5) * 2.5, pz = z + (rnd() - .5) * 2.5;
        if (field(px, pz) < (rim ? .8 : 1.4) || rnd() > .85 || !clear(px, pz, .9)) continue;
        const kind = rim ? 'palm' : ['olive', 'carob', 'olive', 'jacaranda', 'cypress'][Math.floor(rnd() * 5)];
        tree(bag, kind, px, pz, .75 + rnd() * .12, rnd() * 6.283, .04);
      }
    }
    // planted strips at the foot of the retaining walls
    for (const [r, , wall] of hard) {
      if (!wall) continue;
      for (let x = r[0] + .6; x < r[2] - .5; x += 1.05 / Math.max(.4, density)) {
        const z = r[3] + .65;
        if (x > plot[0] && x < plot[2] && z > plot[1] && z < plot[3] && field(x, z) > .05 && noise(x / 2.2, z) > .3 && clear(x, z, .55)) {
          put(['lavender', 'agapanthus', 'fern'][Math.floor(noise(x / 6, 2) * 9) % 3], x, z, .6 + rnd() * .3);
        }
      }
    }
  }

  // ---- the botanical garden -----------------------------------------------------------------------------------
  function botanic(plot) {
    const { x: cx, z: cz } = BOTANIC, high = quality === 'high' || quality === 'ultra';
    const paths = (x, z) => {
      const r = Math.hypot(x - cx, z - cz), cross = r < 13 ? Math.min(Math.abs(x - cx), Math.abs(z - cz)) - 1.15 : 99;
      return Math.min(r - 5.6, Math.abs(r - 12.9) - 1.15, cross);
    };
    plant(plot, [], paths);
    const Y = floorWorld(cx, cz);
    bag.place('kinetic-fountain', cx, cz, Y, 0);
    bag.fountains.push({ x: cx, z: cz, Y, scale: 1 });
    bag.block(cx - 2.9, cz - 2.9, cx + 2.9, cz + 2.9, Y, Y + 3.2);
    bag.stamp(cx, cz, 7, 7, 0, 'basin');
    bag.damps.push([cx - 1.5, cz - 1.5, cx + 1.5, cz + 1.5, 2.6, .55]);
    for (const s of [-1, 1]) {
      const z = cz + s * 12.9;
      bag.place('arcade', cx, z, floorWorld(cx, z), 0);
      for (const off of [-2, 0, 2]) bag.plant('bougainhang', cx + off, z + .9, floorWorld(cx, z) + 4.6, .8, 0);
      for (const off of [-3, 3]) {
        bag.block(cx + off - .25, z - 1.2, cx + off + .25, z - .8, floorWorld(cx, z), floorWorld(cx, z) + 4);
        bag.block(cx + off - .25, z + .8, cx + off + .25, z + 1.2, floorWorld(cx, z), floorWorld(cx, z) + 4);
        put('bougain', cx + off * 1.25, z, .8);
      }
    }
    const around = (radius, angle) => [cx + Math.sin(angle) * radius, cz + Math.cos(angle) * radius];
    for (let k = 0; k < 8; k++) {
      const a = (k + .5) * Math.PI / 4, [bx, bz] = around(4.9, a);
      if (free([bx - .9, bz - .9, bx + .9, bz + .9], { gap: -.2, walk: .5 })) {
        bag.place('bench', bx, bz, floorWorld(bx, bz), a + Math.PI);
        bag.block(bx - .8, bz - .8, bx + .8, bz + .8, floorWorld(bx, bz), floorWorld(bx, bz) + 1);
      }
      const [lx, lz] = around(14.6, a);
      if (free([lx - .35, lz - .35, lx + .35, lz + .35], { gap: 0, walk: .5 })) {
        bag.place('quay-lantern', lx, lz, floorWorld(lx, lz), 0);
        bag.lamp(lx, lz, floorWorld(lx, lz) + 1.6, 5.5, .9);
        bag.block(lx - .3, lz - .3, lx + .3, lz + .3, floorWorld(lx, lz), floorWorld(lx, lz) + 2);
      }
    }
    // four quarters, each with its own tree and its own colour
    const QUARTERS = [['jacaranda', 'agapanthus', 'fanpalm'], ['olive', 'lavender', 'banana'], ['carob', 'hibiscus', 'palm'], ['palm', 'daisy', 'banana']];
    QUARTERS.forEach(([main, flower, second], q) => {
      const a = (q + .5) * Math.PI / 2, [tx, tz] = around(9.2, a);
      tree(bag, main, tx, tz, .76, q * 1.7, .04);
      for (const s of [-.45, .45]) { const [sx, sz] = around(10.6, a + s); tree(bag, second, sx, sz, .75, s * 9, .04); }
      for (let i = 0; i < (high ? 26 : 12); i++) {
        const [fx, fz] = around(6.15 + rnd() * .7, a + (rnd() - .5) * 1.1);
        if (paths(fx, fz) > .15) put(flower, fx, fz, .6 + rnd() * .3);
      }
    });
  }

  // ---- the pine grove behind the spire ------------------------------------------------------------------------
  function grove(plot) {
    const { x: cx, z: cz } = GROVE;
    plant(plot, [], (x, z) => {
      const r = Math.hypot(x - cx, z - cz);
      return Math.min(Math.abs(r - 3.6) - 1.0, Math.abs(x - cx) < 1.0 && Math.abs(z - cz) > 4 ? -.2 : 99);
    });
    for (const [dx, dz] of [[0, 0], [.9, .9], [-.9, .9], [.9, -.9], [-.9, -.9], [1.3, 0], [-1.3, 0]]) {
      if (!free([cx + dx - .35, cz + dz - .35, cx + dx + .35, cz + dz + .35], { gap: 0, walk: .6 })) continue;
      tree(bag, 'pine', cx + dx, cz + dz, .8, 1, .04);
      break;
    }
    for (const [i, [x, z]] of [[-6.5, -46], [6.8, -47], [-7.5, -57], [7.4, -59.5], [-4.6, -66.5], [5, -68]].entries()) {
      if (free([x - .4, z - .4, x + .4, z + .4], { gap: 0, walk: .5 })) tree(bag, 'pine', x, z, .75 + (i % 3) * .06, i * 1.9, .04);
    }
    // a seat of stone in four arcs round the middle pine
    const Y = floorWorld(cx, cz), base = () => Y, f = frame(cx, cz, 0, 1, 0, base, base, 'seat');
    for (let q = 0; q < 4; q++) {
      const rim = Array.from({ length: 9 }, (_, i) => { const a = q * Math.PI / 2 + .32 + (Math.PI / 2 - .64) * (i - 1) / 6; return [-Math.cos(a) * 4.45, Math.sin(a) * 4.45]; });
      mason.set({ style: 1, ao: 1, tone: rnd(), wet: -100 }).ring(f, rim.slice(1, 8), [[.02, 0], [.02, .1], [-.04, .36], [.1, .4], [.1, .47], [-.42, .47], [-.42, 0]], base);
      const m = q * Math.PI / 2 + Math.PI / 4, sx = cx + Math.cos(m) * 4.6, sz = cz + Math.sin(m) * 4.6;
      bag.block(sx - 1.2, sz - 1.2, sx + 1.2, sz + 1.2, Y, Y + .5);
      bag.stamp(sx, sz, 3.4, 1.2, Math.PI / 2 - m, 'seat');
    }
  }

  return {
    *build(taken) {
      for (const plot of PLOTS) {
        if (inPlot(plot, BOTANIC)) botanic(plot);
        else if (inPlot(plot, GROVE)) grove(plot);
        else plant(plot, taken);
        yield;
      }
    },
    result() {
      // where grass may grow: a raster of the lawns in plan metres
      const x0 = -86, z0 = -95, w = 344, h = 344, cell = .5, mask = new Uint8Array(w * h);
      for (const { plot, field } of lawns) {
        for (let j = Math.ceil((plot[1] - z0) / cell); z0 + j * cell < plot[3]; j++) {
          for (let i = Math.ceil((plot[0] - x0) / cell); x0 + i * cell < plot[2]; i++) if (field(x0 + i * cell, z0 + j * cell) > .25) mask[j * w + i] = 1;
        }
      }
      return {
        lawn: (x, z) => { const i = Math.round((x - x0) / cell), j = Math.round((z - z0) / cell); return i >= 0 && j >= 0 && i < w && j < h && mask[j * w + i] === 1; },
        shareMin: Math.min(...shares), shareMean: shares.reduce((a, b) => a + b, 0) / shares.length, shares,
      };
    },
  };
}
