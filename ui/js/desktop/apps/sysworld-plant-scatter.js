// Planting of the wild island from the terrain fields. Pure and seeded: the same island grows every time.
// Entries are { kind, x, y, z, size, yaw } in world metres, as createPlants().set() takes them.

export function seeded(seed) {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** maskAt may answer [rock, lush, sand], { rock, lush, sand } or a vector (x rock, y lush, z sand), all 0..1. */
export function readMask(m) {
  if (Array.isArray(m) || ArrayBuffer.isView(m)) return { rock: m[0], lush: m[1], sand: m[2] };
  return m.rock === undefined ? { rock: m.x, lush: m.y, sand: m.z } : m;
}

const smooth = (a, b, v) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

function noise(seed) {
  const hash = (i, j) => { const s = Math.sin(i * 127.1 + j * 311.7 + seed * 17.3) * 43758.5453; return s - Math.floor(s); };
  return (x, z) => {
    const i = Math.floor(x), j = Math.floor(z);
    let fx = x - i, fz = z - j;
    fx = fx * fx * (3 - 2 * fx); fz = fz * fz * (3 - 2 * fz);
    const a = hash(i, j) + (hash(i + 1, j) - hash(i, j)) * fx, b = hash(i, j + 1) + (hash(i + 1, j + 1) - hash(i, j + 1)) * fx;
    return a + (b - a) * fz;
  };
}

// Occupancy of discs in a hash grid: trees keep their crowns apart, the understory may crowd under them.
function spacing(cell) {
  const map = new Map(), none = [];
  const key = (i, j) => (i + 2048) * 4096 + j + 2048;
  return {
    free(x, z, r) {
      const i = Math.floor(x / cell), j = Math.floor(z / cell), span = Math.ceil((r + cell) / cell);
      for (let a = i - span; a <= i + span; a++) for (let b = j - span; b <= j + span; b++) {
        for (const o of map.get(key(a, b)) || none) {
          const d = r + o[2];
          if ((o[0] - x) ** 2 + (o[1] - z) ** 2 < d * d) return false;
        }
      }
      return true;
    },
    add(x, z, r) {
      const k = key(Math.floor(x / cell), Math.floor(z / cell));
      if (!map.has(k)) map.set(k, []);
      map.get(k).push([x, z, r]);
    },
  };
}

const COUNTS = { low: .35, medium: .65, high: 1, ultra: 1.25 };

// `exclude` may be costly (the plan-to-world inverse): sample it once per lattice point and test the square around.
function memoised(exclude, step = 1.5) {
  const seen = new Map();
  const at = (i, j) => {
    const key = (i + 4096) * 8192 + j + 4096;
    let v = seen.get(key);
    if (v === undefined) seen.set(key, v = !!exclude(i * step, j * step));
    return v;
  };
  return (x, z) => {
    const i = Math.floor(x / step), j = Math.floor(z / step);
    return at(i, j) || at(i + 1, j) || at(i, j + 1) || at(i + 1, j + 1);
  };
}

export function scatterIsland({ heightAt, maskAt, normalAt, seed = 1, exclude: outside = null, bounds = [-420, -420, 420, 420], quality = 'high' }) {
  const rnd = seeded(seed), share = COUNTS[quality] ?? 1, list = [], exclude = outside && memoised(outside);
  const grove = noise(seed + 1), kindField = noise(seed + 2), bedField = noise(seed + 3);
  const trees = spacing(8), shrubs = spacing(4), beds = spacing(2);
  const [x0, z0, x1, z1] = bounds;
  const pick = table => {
    let total = 0;
    for (const [, w] of table) total += w;
    let v = rnd() * total;
    for (const [k, w] of table) if ((v -= w) <= 0) return k;
    return table[0][0];
  };
  const nearestWater = (x, z) => {
    for (let d = 5; d <= 45; d += 5) for (let k = 0; k < 12; k++) {
      const a = k * Math.PI / 6;
      if (heightAt(x + Math.sin(a) * d, z + Math.cos(a) * d) < .3) return { d, dx: Math.sin(a), dz: Math.cos(a) };
    }
    return null;
  };
  // the crest of a ridge or the summit: ground that falls away to both sides
  const ridge = (x, y, z) => y > 80 || (y > 16 && y - (heightAt(x + 13, z) + heightAt(x - 13, z) + heightAt(x, z + 13) + heightAt(x, z - 13)) / 4 > 2.4);
  // open lawns with a margin, so that the crowns around them do not close them again
  const open = (x, z) => grove(x / 37 + 4, z / 37 + 7) * .8 + grove(x / 13, z / 13 + 5) * .2 < .47;
  const clearing = (x, z) => open(x, z) || open(x + 4, z) || open(x - 4, z) || open(x, z + 4) || open(x, z - 4);
  const site = (x, z) => {
    if (exclude?.(x, z)) return null;
    const y = heightAt(x, z);
    if (!(y >= 1.8)) return null;
    const mask = readMask(maskAt(x, z)), n = normalAt(x, z);
    const water = y < 12 ? nearestWater(x, z) : null;
    // the first 15 m of sand behind the water stay free
    if (mask.sand > .25 && water && water.d < 15) return null;
    return { y, rock: mask.rock, lush: mask.lush, sand: mask.sand, up: n.y ?? n[1], nx: n.x ?? n[0], nz: n.z ?? n[2], water };
  };
  const push = (kind, x, y, z, size, yaw = rnd() * Math.PI * 2, tilt = 0) => list.push({ kind, x, y, z, size, yaw, tilt });
  // is there beach within reach? (palms stand behind it and on small islets)
  const shore = (x, z) => {
    let sand = 0, sea = 0;
    for (let k = 0; k < 8; k++) {
      const a = k * Math.PI / 4;
      for (const d of [9, 22]) {
        const px = x + Math.sin(a) * d, pz = z + Math.cos(a) * d;
        if (heightAt(px, pz) < .6) sea++;
        else sand = Math.max(sand, readMask(maskAt(px, pz)).sand);
      }
    }
    return { sand, islet: sea >= 9 };
  };

  // ---- cypress rows: short avenues along the contour ----
  let rows = Math.round(34 * share), count = 0;
  for (let attempt = 0; attempt < 4000 && rows > 0; attempt++) {
    let x = x0 + rnd() * (x1 - x0), z = z0 + rnd() * (z1 - z0);
    const start = site(x, z);
    if (!start || start.up < .84 || start.lush < .3 || start.sand > .25 || start.y > 70) continue;
    const length = 5 + Math.floor(rnd() * 8);
    let tx = -start.nz, tz = start.nx;
    const t = Math.hypot(tx, tz) || 1;
    tx /= t; tz /= t;
    let planted = 0;
    for (let i = 0; i < length; i++) {
      const s = site(x, z);
      if (!s || s.up < .8 || s.sand > .3 || !trees.free(x, z, 1.1)) break;
      trees.add(x, z, 1.2);
      push('cypress', x, s.y - .15, z, .72 + rnd() * .38);
      planted++;
      const c = -s.nz, d = s.nx, l = Math.hypot(c, d);
      if (l > .05) { const sign = c * tx + d * tz < 0 ? -1 : 1; tx = tx * .5 + c / l * sign * .5; tz = tz * .5 + d / l * sign * .5; }
      x += tx * 3.3; z += tz * 3.3;
    }
    if (planted > 2) { rows--; count += planted; }
  }

  // ---- palms: loose groups behind the beach and on islets, leaning out to the water ----
  const stands = spacing(16);
  const lean = (s, amount) => s.water ? [Math.atan2(s.water.dx, s.water.dz) + (rnd() - .5) * .9, amount] : [rnd() * Math.PI * 2, amount * .4];
  let palms = Math.round(95 * share);
  for (let attempt = 0; attempt < 30000 && palms > 0; attempt++) {
    const x = x0 + rnd() * (x1 - x0), z = z0 + rnd() * (z1 - z0), s = site(x, z);
    if (!s || s.up < .8 || s.y > 11) continue;
    const coast = shore(x, z);
    if (!(coast.sand > .3 || coast.islet) || !stands.free(x, z, 9)) continue;
    stands.add(x, z, 9);
    const size = 3 + Math.floor(rnd() * 5);
    for (let i = 0, tries = 0; i < size && tries < 40 && palms > 0; tries++) {
      const px = x + (rnd() - .5) * 13, pz = z + (rnd() - .5) * 13, q = site(px, pz);
      if (!q || q.up < .78 || !trees.free(px, pz, 1.25)) continue;
      trees.add(px, pz, 1.25);
      const [yaw, tilt] = lean(q, .06 + rnd() * .15);
      push(pick([['palm', 6], ['fanpalm', 1.5], ['banana', q.sand < .2 ? .6 : 0]]), px, q.y - .2, pz, .7 + rnd() * .42, yaw, tilt);
      i++; palms--; count++;
    }
  }

  // ---- ridge crests: bare rock with single pines bent by the wind ----
  let bent = Math.round(45 * share);
  for (let attempt = 0; attempt < 40000 && bent > 0; attempt++) {
    const x = x0 + rnd() * (x1 - x0), z = z0 + rnd() * (z1 - z0), s = site(x, z);
    if (!s || s.up < .66 || s.y < 16 || !ridge(x, s.y, z) || !trees.free(x, z, 6)) continue;
    trees.add(x, z, 3);
    push('pine', x, s.y - .35, z, .5 + rnd() * .3, 1.05 + (rnd() - .5) * .5, .19 + rnd() * .13);
    bent--; count++;
  }

  // ---- trees: stands with clearings between them, a third of pines and carobs still young ----
  const treeGoal = Math.round(2700 * share);
  const groves = spacing(14);
  const wild = (x, z) => {
    const s = site(x, z);
    return !s || s.up < .68 || s.rock > .72 || s.sand > .3 || ridge(x, s.y, z) ? null : s;
  };
  const speciesAt = (x, z, s) => {
    const v = kindField(x / 55, z / 55);
    if (s.y > 38 || s.rock > .2 || x > 110) return v > .5 ? pick([['pine', 8], ['carob', 1.5], ['cypress', .4]]) : pick([['carob', 6], ['pine', 3], ['olive', 2]]);
    return v > .62 ? pick([['pine', 4], ['carob', 2], ['jacaranda', 1.1]]) : v > .36 ? pick([['carob', 4], ['olive', 3], ['pine', 1.5], ['jacaranda', 1]])
      : pick([['olive', 3], ['jacaranda', 2.2], ['carob', 2], ['cypress', 1]]);
  };
  const plant = (kind, x, z, s, edge) => {
    const young = (kind === 'pine' || kind === 'carob') && rnd() < .26 + edge * .2;
    const size = (young ? .55 + rnd() * .25 : .8 + rnd() * .38 - edge * .08) * (s.y > 70 ? .75 : 1) * (s.rock > .25 ? .75 : 1);
    const radius = ({ pine: 3.4, carob: 3.0, jacaranda: 3.3, olive: 1.8, cypress: 1.1 })[kind] * size;
    if (!trees.free(x, z, radius * .34)) return;
    trees.add(x, z, radius * .34);
    push(kind, x, s.y - .18 - (1 - s.up) * .8, z, size);
    count++;
  };
  for (let attempt = 0; attempt < treeGoal * 40 && count < treeGoal; attempt++) {
    const x = x0 + rnd() * (x1 - x0), z = z0 + rnd() * (z1 - z0);
    const s = wild(x, z);
    if (!s) continue;
    if (clearing(x, z)) {
      if (rnd() < .012) plant(speciesAt(x, z, s), x, z, s, 0);
      continue;
    }
    if (!groves.free(x, z, 3.8)) continue;
    groves.add(x, z, 3.8);
    const main = speciesAt(x, z, s), members = 6 + Math.floor(rnd() ** 1.3 * 18), spread = 2 + Math.sqrt(members) * 1.6;
    for (let i = 0; i < members && count < treeGoal; i++) {
      const a = rnd() * Math.PI * 2, out = Math.sqrt(rnd()), px = x + Math.sin(a) * out * spread, pz = z + Math.cos(a) * out * spread;
      const q = wild(px, pz);
      if (q && !clearing(px, pz)) plant(rnd() < .8 ? main : speciesAt(px, pz, q), px, pz, q, out);
    }
  }

  // ---- hanging plants over cliff lips ----
  const lipGoal = Math.round(420 * share);
  let lips = 0;
  const city = (x, z) => !!(exclude && (exclude(x + 45, z) || exclude(x - 45, z) || exclude(x, z + 45) || exclude(x, z - 45) || exclude(x + 30, z + 30) || exclude(x - 30, z - 30)));
  for (let attempt = 0; attempt < lipGoal * 260 && lips < lipGoal; attempt++) {
    const x = x0 + rnd() * (x1 - x0), z = z0 + rnd() * (z1 - z0), s = site(x, z);
    if (!s || s.y < 5 || s.up < .7) continue;
    let ox = 0, oz = 0, drop = 0;
    const turn = rnd() * 6.28;
    for (let k = 0; k < 8; k++) {
      const a = turn + k * Math.PI / 4, d = s.y - heightAt(x + Math.sin(a) * 2.6, z + Math.cos(a) * 2.6);
      if (d > drop) { drop = d; ox = Math.sin(a); oz = Math.cos(a); }
    }
    if (drop < 3.2) continue;
    const near = city(x, z);
    if (!near && rnd() > .45) continue;
    // walk out to the lip itself
    let px = x, pz = z;
    for (let k = 0; k < 6 && heightAt(px + ox * .5, pz + oz * .5) > s.y - .9; k++) { px += ox * .5; pz += oz * .5; }
    if (exclude?.(px, pz) || !shrubs.free(px, pz, 1.1)) continue;
    shrubs.add(px, pz, 1.2);
    const kind = pick([['bougainhang', near ? 5 : 1.4], ['vine', 4], ['bougain', near ? 1.5 : .3], ['shrub', 1]]);
    const size = .8 + rnd() * .5;
    push(kind, px + ox * .25, heightAt(px, pz) + (kind === 'bougainhang' || kind === 'vine' ? .15 : -.35), pz + oz * .25, size, Math.atan2(ox, oz));
    lips++;
  }

  // ---- shrubs: under the groves, on ledges and cliff tops ----
  const shrubGoal = Math.round(6000 * share);
  let bushes = 0;
  for (let attempt = 0; attempt < shrubGoal * 40 && bushes < shrubGoal; attempt++) {
    const x = x0 + rnd() * (x1 - x0), z = z0 + rnd() * (z1 - z0), s = site(x, z);
    if (!s || s.up < .62 || s.sand > .5) continue;
    const g = grove(x / 23 + 9, z / 23) * .65 + grove(x / 7, z / 7) * .35;
    const ledge = s.rock > .25 && s.up > .78;
    const thin = ridge(x, s.y, z) ? .15 : clearing(x, z) ? .3 : 1;
    if (rnd() > (smooth(.32, .7, g) * (.45 + .55 * s.lush) + (ledge ? .4 : .16)) * thin) continue;
    const flowering = bedField(x / 26, z / 26) > .66;
    const kind = s.sand > .15 ? pick([['shrub', 3], ['grass', 3], ['agapanthus', 1]])
      : flowering && !ledge ? pick([['shrub', 3], ['hibiscus', 2], ['bougain', 1.4], ['lavender', 2]]) : pick([['shrub', 8], ['fern', s.y < 40 ? 1 : .3], ['bougain', .25], ['grass', .8]]);
    const size = (.55 + rnd() * rnd() * 1.1) * (ledge ? .75 : 1);
    if (!shrubs.free(x, z, size * .42)) continue;
    shrubs.add(x, z, size * .42);
    push(kind, x, s.y - .12 - (1 - s.up) * .6, z, size);
    bushes++;
  }

  // ---- flower beds and tufts in the open meadow, in drifts of one kind ----
  const bedGoal = Math.round(3200 * share);
  let flowers = 0;
  for (let attempt = 0; attempt < bedGoal * 30 && flowers < bedGoal; attempt++) {
    const x = x0 + rnd() * (x1 - x0), z = z0 + rnd() * (z1 - z0), s = site(x, z);
    if (!s || s.up < .82 || s.lush < .2 || s.sand > .35 || s.rock > .3) continue;
    if (bedField(x / 13, z / 13) < .55) continue;
    const family = kindField(x / 17 + 3, z / 17);
    const kind = family > .66 ? 'lavender' : family > .52 ? 'daisy' : family > .4 ? 'grass' : family > .28 ? 'agapanthus' : 'fern';
    const n = 4 + Math.floor(rnd() * 7);
    for (let i = 0; i < n && flowers < bedGoal; i++) {
      const px = x + (rnd() - .5) * 4, pz = z + (rnd() - .5) * 4, q = site(px, pz);
      if (!q || q.up < .8 || !beds.free(px, pz, .3)) continue;
      beds.add(px, pz, .32);
      push(kind, px, q.y - .03, pz, .7 + rnd() * .6);
      flowers++;
    }
  }
  return list;
}

// Half the width of what must touch the ground, in metres at size 1: trunks with their roots, the feet of bushes.
const FOOT = { cypress: .35, pine: .6, carob: .6, jacaranda: .5, olive: .6, palm: .4, fanpalm: .4, banana: .35, shrub: .55, hibiscus: .45, bougain: .5 };
const HANGS = new Set(['bougainhang', 'vine']);

// Moves planned plants onto the drawn ground (`surfaceAt`; the cliffs stand up to five metres off the height field):
// upright ones down to the lowest point under their foot, hanging ones to the real lip of the rock. A plant without a
// place to stand is left out.
export function settle(list, heightAt, surfaceAt) {
  return list.filter(e => {
    if (HANGS.has(e.kind)) {
      const ox = Math.sin(e.yaw), oz = Math.cos(e.yaw), step = .4;
      let x = e.x - ox * 3, z = e.z - oz * 3, y = surfaceAt(x, z), k = 0;
      for (; k < 24; k++) {
        const next = surfaceAt(x + ox * step, z + oz * step);
        if (next < y - .7) break;
        x += ox * step; z += oz * step; y = next;
      }
      if (k === 24 || y - surfaceAt(x + ox * 2.4, z + oz * 2.4) < 1.8) return false;
      // the crown lies on the edge; a needle of rock is too narrow for it
      const w = .5 * Math.min(1.2, e.size), side = Math.min(surfaceAt(x + oz * w, z - ox * w), surfaceAt(x - oz * w, z + ox * w));
      y = Math.min(y, surfaceAt(x - ox * .4, z - oz * .4));
      if (y < 1.8 || side < y - .8) return false;
      e.x = x - ox * .12; e.z = z - oz * .12; e.y = Math.min(y, side + .3);
      return true;
    }
    const r = (FOOT[e.kind] || .25) * e.size, planned = e.y - heightAt(e.x, e.z);
    let low = surfaceAt(e.x, e.z), high = low;
    for (let k = 0; k < 8; k++) {
      const h = surfaceAt(e.x + Math.sin(k * Math.PI / 4) * r, e.z + Math.cos(k * Math.PI / 4) * r);
      if (h < low) low = h; else if (h > high) high = h;
    }
    if (low < 1.2 || high - low > .35 + r * 1.3) return false;
    e.y = low + planned;
    return true;
  });
}
