// Turns the baked height-field triangles into rock: steep faces get extra vertices and are pushed along their own
// downhill direction into beds, joints and buttresses. A height field cannot hold ledges, so this happens at load.
// Every change is a function of the position alone, which keeps shared edges and chunk borders closed.
// No three.js here: typed arrays in, typed arrays out.
import { CITY, toWorld, landHeight } from './sysworld-land.js';
import { falls, LINES, DEPTH } from './sysworld-waterways.js';
import { pathDistance } from './sysworld-isles.js';

const LEVEL = Object.freeze({ low: 3.6, medium: 2.3, high: 1.5, ultra: 1.15 });
// Constants of the plan-to-world map (assets/system-world/island/land.py): the city edge must not move.
const R = 95, A2R = .030, A2I = .125, A3R = .018, A3I = -.012;

const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

// Distance (plan metres) outside the city rectangle; 0 inside it.
export function cityDistance(X, Z, inside = null) {
  if (X * X + Z * Z > 190 * 190) return 100;
  const tu = X / R, tv = Z / R;
  let u = tu, v = tv;
  for (let k = 0; k < 8; k++) {
    const u2 = u * u - v * v, v2 = 2 * u * v;
    const fr = u + A2R * u2 - A2I * v2 + A3R * (u2 * u - v2 * v) - A3I * (u2 * v + v2 * u) - tu;
    const fi = v + A2R * v2 + A2I * u2 + A3R * (u2 * v + v2 * u) + A3I * (u2 * u - v2 * v) - tv;
    const dr = 1 + 2 * (A2R * u - A2I * v) + 3 * (A3R * u2 - A3I * v2), di = 2 * (A2R * v + A2I * u) + 3 * (A3R * v2 + A3I * u2);
    const q = dr * dr + di * di;
    u -= (fr * dr + fi * di) / q; v -= (fi * dr - fr * di) / q;
  }
  const px = u * R, pz = v * R;
  if (inside) { inside.depth = Math.min(px - CITY[0], CITY[2] - px, pz - CITY[1], CITY[3] - pz); inside.x = px; inside.z = pz; }
  return Math.hypot(Math.max(CITY[0] - px, 0, px - CITY[2]), Math.max(CITY[1] - pz, 0, pz - CITY[3]));
}

const FALLS = [-18, 18].map(x => {
  const p = toWorld(x, -93.5), q = toWorld(x, -107), a = [p.x, p.z], b = [q.x, q.z];
  return [a, b, [b[0] * 1.05, b[1] - 7], [b[0] * 1.25 - 3, b[1] - 24], [b[0] * .9 - 5, b[1] - 44], [-10, -172]];
});

function fallDistance(x, z) {
  let best = 1e9;
  for (const line of FALLS) for (let i = 0; i + 1 < line.length; i++) {
    const [ax, az] = line[i], [bx, bz] = line[i + 1], dx = bx - ax, dz = bz - az;
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)));
    best = Math.min(best, Math.hypot(x - ax - t * dx, z - az - t * dz));
  }
  return best;
}

// The slender sea stacks (x, z, radius; ISLETS in island.py). The forms of a great face would turn them into knobs.
// The first two carry the ruin now (isles_land.py): they keep the finer rock, but their crown is ground to walk on.
const STACKS = [[-196, 96, 17], [-216, 118, 10], [-178, 40, 7], [214, -120, 13], [-190, -60, 9], [-176, -44, 5], [-170, 62, 4], [-30, -312, 14]];
const NEEDLES = STACKS.slice(2);
function slender(x, z, stacks = STACKS) {
  let w = 0;
  for (const [a, b, r] of stacks) w = Math.max(w, smooth(r * 2.2 + 9, r * 1.4 + 5, Math.hypot(x - a, z - b)));
  return w;
}

// The highest drawn surface over every point of the height grid (metres): what stands on the ground has to use this one,
// because the cliffs are moved away from the height field. Points without a triangle keep the height field.
export function drawnGround(field, pieces) {
  const { n, cell, ox, oz, data } = field, out = new Float32Array(n * n).fill(-Infinity);
  for (const { position: p, index } of pieces) for (let t = 0; t < index.length; t += 3) {
    const a = index[t] * 3, b = index[t + 1] * 3, c = index[t + 2] * 3;
    const ax = (p[a] - ox) / cell - .5, az = (p[a + 2] - oz) / cell - .5, bx = (p[b] - ox) / cell - .5, bz = (p[b + 2] - oz) / cell - .5;
    const cx = (p[c] - ox) / cell - .5, cz = (p[c + 2] - oz) / cell - .5, det = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    if (Math.abs(det) < 1e-9) continue;
    const i1 = Math.min(n - 1, Math.floor(Math.max(ax, bx, cx))), j1 = Math.min(n - 1, Math.floor(Math.max(az, bz, cz)));
    for (let j = Math.max(0, Math.ceil(Math.min(az, bz, cz))); j <= j1; j++) for (let i = Math.max(0, Math.ceil(Math.min(ax, bx, cx))); i <= i1; i++) {
      const u = ((bz - cz) * (i - cx) + (cx - bx) * (j - cz)) / det, v = ((cz - az) * (i - cx) + (ax - cx) * (j - cz)) / det;
      if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
      const y = u * p[a + 1] + v * p[b + 1] + (1 - u - v) * p[c + 1];
      if (y > out[j * n + i]) out[j * n + i] = y;
    }
  }
  for (let k = 0; k < out.length; k++) if (out[k] === -Infinity) out[k] = data[k];
  return out;
}

function hash(x, y, z) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 1274126177);
  h = Math.imul(h ^ h >>> 13, 1103515245);
  return ((h ^ h >>> 16) >>> 0) / 4294967296;
}

function noise(x, y, z) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), u = x - i, v = y - j, w = z - k;
  const a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v), c = w * w * (3 - 2 * w);
  const mix = (p, q, t) => p + (q - p) * t;
  return mix(mix(mix(hash(i, j, k), hash(i + 1, j, k), a), mix(hash(i, j + 1, k), hash(i + 1, j + 1, k), a), b),
    mix(mix(hash(i, j, k + 1), hash(i + 1, j, k + 1), a), mix(hash(i, j + 1, k + 1), hash(i + 1, j + 1, k + 1), a), b), c) - .5;
}

// Height field helpers over the uint16 grid (metres).
export function heightGrid(meta, heights) {
  const n = meta.heightGrid, data = new Float32Array(n * n), scale = (meta.high - meta.low) / 65535;
  for (let i = 0; i < data.length; i++) data[i] = meta.low + heights[i] * scale;
  const cell = meta.size / n, ox = meta.centre[0] - meta.size / 2, oz = meta.centre[1] - meta.size / 2;
  const sample = (src, x, z) => {
    const px = Math.min(n - 1.001, Math.max(0, (x - ox) / cell - .5)), pz = Math.min(n - 1.001, Math.max(0, (z - oz) / cell - .5));
    const i = px | 0, j = pz | 0, u = px - i, v = pz - j, k = j * n + i;
    return (src[k] * (1 - u) + src[k + 1] * u) * (1 - v) + (src[k + n] * (1 - u) + src[k + n + 1] * u) * v;
  };
  return { n, data, cell, ox, oz, sample };
}

export function boxBlur(src, n, radius) {
  const tmp = new Float32Array(n * n), out = new Float32Array(n * n), w = 2 * radius + 1;
  for (let y = 0; y < n; y++) {
    const row = y * n;
    let s = 0;
    for (let x = -radius; x <= radius; x++) s += src[row + Math.min(n - 1, Math.max(0, x))];
    for (let x = 0; x < n; x++) { tmp[row + x] = s / w; s += src[row + Math.min(n - 1, x + radius + 1)] - src[row + Math.max(0, x - radius)]; }
  }
  const sum = new Float32Array(n);
  for (let y = -radius; y <= radius; y++) { const row = Math.max(0, y) * n; for (let x = 0; x < n; x++) sum[x] += tmp[row + x]; }
  for (let y = 0; y < n; y++) {
    const add = Math.min(n - 1, y + radius + 1) * n, drop = Math.max(0, y - radius) * n;
    for (let x = 0; x < n; x++) { out[y * n + x] = sum[x] / w; sum[x] += tmp[add + x] - tmp[drop + x]; }
  }
  return out;
}

function vertexNormals(position, index, count) {
  const out = new Float32Array(count * 3);
  for (let t = 0; t < index.length; t += 3) {
    const a = index[t] * 3, b = index[t + 1] * 3, c = index[t + 2] * 3;
    const ux = position[b] - position[a], uy = position[b + 1] - position[a + 1], uz = position[b + 2] - position[a + 2];
    const vx = position[c] - position[a], vy = position[c + 1] - position[a + 1], vz = position[c + 2] - position[a + 2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const i of [a, b, c]) { out[i] += nx; out[i + 1] += ny; out[i + 2] += nz; }
  }
  for (let i = 0; i < out.length; i += 3) {
    const l = Math.hypot(out[i], out[i + 1], out[i + 2]) || 1;
    out[i] /= l; out[i + 1] /= l; out[i + 2] /= l;
  }
  return out;
}

// How far the face at this point stands out (negative: cut back), in metres, and how sheltered it is.
const form = { off: 0, dark: 0 }, near = { f1: 0, f2: 0, a: 0, b: 0 };

// The two nearest blocks of a jittered lattice: their distances and the offset each block has at this point.
function blocks(x, y, z) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
  near.f1 = near.f2 = 9; near.a = near.b = 0;
  for (let c = -1; c <= 1; c++) for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
    const p = i + a, q = j + b, r = k + c;
    const ux = x - p - hash(p, q, r), uy = y - q - hash(q, r, p), uz = z - r - hash(r, p, q);
    const d = ux * ux + uy * uy + uz * uz;
    if (d >= near.f2) continue;
    // Each block is pushed in or out as a whole, with its own tilt: flat faces and sharp steps.
    const off = (hash(p + 17, q, r) - .5) * 2.6 + ux * (hash(p, q + 31, r) - .5) * 1.5 + uy * (hash(p, q, r + 47) - .65) * 1.3;
    if (d < near.f1) { near.f2 = near.f1; near.b = near.a; near.f1 = d; near.a = off; } else { near.f2 = d; near.b = off; }
  }
  return near;
}

function rockForm(x, y, z) {
  const wx = x + noise(x / 15, y / 15, z / 15) * 9, wy = y + noise(z / 12, x / 12, y / 12) * 6, wz = z + noise(y / 15, z / 15, x / 15) * 9;
  // Scale 1: broad bays and headlands of the face.
  const bays = noise(wx / 31, wy / 90, wz / 31) * 7.5 + noise(wx / 13 + 5, wy / 34, wz / 13) * 2.2;
  // Scale 2: fractured blocks of very different size.
  const size = 8.5 + noise(x / 40, y / 40, z / 40) * 7;
  const c = blocks(wx / size, wy / (size * .75), wz / size);
  const border = Math.sqrt(c.f2) - Math.sqrt(c.f1);
  const block = c.a + (c.b - c.a) * .5 * (1 - smooth(0, .12, border));
  const clean = smooth(-.12, .2, noise(x / 27 + 9, y / 21, z / 27));
  // A few deep, leaning fissures.
  const v = Math.abs(noise((wx + wy * .35) / 17, wy / 75, (wz - wy * .2) / 17) + noise(wx / 6, wy / 19, wz / 6) * .12);
  const fissure = smooth(.05, 0, v) * smooth(-.05, .18, noise(x / 33, y / 26, z / 33 + 4));
  // Tilted bedding: some beds are ledges, some overhang, most barely show.
  const t = (y + x * .13 + z * .07 + noise(x / 23, y / 40, z / 23) * 8 + noise(x / 7, y / 9, z / 7) * 1.6) / 5.2;
  const k = Math.floor(t), f = t - k, pick = hash(k, 5, 11);
  const amp = (pick > .4 ? (pick - .4) * 5.4 : .35) * smooth(-.25, .15, noise(x / 21, k * 3.7, z / 21));
  const profile = hash(k, 7, 3) < .6 ? smooth(0, .8, f) - smooth(.84, 1, f) - .45 : smooth(0, .12, f) - smooth(.2, 1, f) - .4;
  const bed = profile * amp;
  // Set-backs every dozen metres or so give the height of a face its steps.
  const u = (y + x * .09 - z * .05 + noise(x / 29, y / 50, z / 29) * 9) / 12.5, g = u - Math.floor(u);
  const step = (smooth(0, .86, g) - smooth(.88, 1, g) - .45) * 2.6 * smooth(-.2, .2, noise(x / 33, Math.floor(u) * 5.1, z / 33));
  form.off = step + bays + block * (.55 + 1.05 * clean) + bed * 1.2 - fissure * 3.6 + noise(x / 2.9, y / 2.6, z / 2.9) * .55;
  form.off = Math.max(-5.5, Math.min(5, form.off));
  form.dark = Math.min(1, Math.max(0, fissure * .95 + Math.max(0, -bed) * .35 + (1 - smooth(0, .09, border)) * .25 * clean));
  return form;
}

// A clean edge around the city: a strip of ground up to the paving and a face that drops below it, so the ragged
// rim of the height-field triangles (which lies inside the city rectangle) is never seen.
export function buildSkirt(field) {
  const h = (x, z) => field.sample(field.data, x, z);
  const [x0, z0, x1, z1] = CITY;
  const rim = [];
  const edge = (ax, az, bx, bz, nx, nz) => {
    const steps = Math.ceil(Math.hypot(bx - ax, bz - az) / .7);
    for (let i = 0; i < steps; i++) rim.push([ax + (bx - ax) * i / steps, az + (bz - az) * i / steps, nx, nz]);
  };
  edge(x0, z0, x1, z0, 0, -1); edge(x1, z0, x1, z1, 1, 0); edge(x1, z1, x0, z1, 0, 1); edge(x0, z1, x0, z0, -1, 0);
  const rows = rim.map(([px, pz, nx, nz]) => {
    const at = d => { const w = toWorld(px + nx * d, pz + nz * d); return [w.x, w.z]; };
    const top = landHeight(px, pz), out = at(2.2), ground = h(out[0], out[1]);
    if (ground < top - .9) {      // water or a gorge: only a backing face just inside the edge
      const [x, z] = at(-.3), low = Math.min(ground, top) - 2;
      return { strip: [[x, top - .15, z], [x, top - .15, z]], face: [[x, top - .15, z], [x, low, z]] };
    }
    const [x, z] = at(0), [ix, iz] = at(-.15);
    return { strip: [[out[0], ground + .04, out[1]], [x, top - .02, z]], face: [[x, top - .02, z], [ix, top - 2.6, iz]] };
  });
  const ribbon = (key, flip) => {
    const count = rows.length, position = new Float32Array(count * 6), index = new Uint16Array(count * 6);
    rows.forEach((row, i) => { position.set(row[key][0], i * 6); position.set(row[key][1], i * 6 + 3); });
    for (let i = 0; i < count; i++) {
      const a = i * 2, b = ((i + 1) % count) * 2;
      index.set(flip ? [a, b, a + 1, a + 1, b, b + 1] : [a, a + 1, b, b, a + 1, b + 1], i * 6);
    }
    const normal = vertexNormals(position, index, count * 2);
    for (let i = 1; i < normal.length; i += 3) if (normal[i - 1] === 0 && normal[i] === 0 && normal[i + 1] === 0) normal[i] = 1;
    return { position, normal, shade: new Int8Array(count * 8), index };
  };
  return { strip: ribbon('strip', false), face: ribbon('face', true) };
}

export function buildCliffs(meta, bin, field, quality = 'high') {
  const limit = LEVEL[quality] || LEVEL.high, { n, cell, sample, data } = field;
  const soft = boxBlur(boxBlur(data, n, 2), n, 2);
  // One mesh out of the chunks, so refinement never cracks at a chunk border.
  const grid = Math.round(meta.size / meta.step) + 1, ids = new Int32Array(grid * grid).fill(-1);
  let total = 0, corners = 0;
  for (const c of meta.chunks) { total += c.vertices; corners += c.indices; }
  let pos = new Float32Array(total * 3 * 3), state = new Uint8Array(total * 3), verts = 0;
  const addVertex = (x, y, z) => {
    if (verts === state.length) {
      const p = new Float32Array(pos.length * 2), q = new Uint8Array(state.length * 2);
      p.set(pos); q.set(state); pos = p; state = q;
    }
    pos[verts * 3] = x; pos[verts * 3 + 1] = y; pos[verts * 3 + 2] = z;
    return verts++;
  };
  let index = new Uint32Array(corners), at = 0;
  for (const c of meta.chunks) {
    const v = new Uint16Array(bin, c.vertexOffset, c.vertices * 4), ix = new (c.wide ? Uint32Array : Uint16Array)(bin, c.indexOffset, c.indices);
    const map = new Uint32Array(c.vertices);
    for (let i = 0; i < c.vertices; i++) {
      const key = v[i * 4 + 2] * grid + v[i * 4];
      if (ids[key] < 0) ids[key] = addVertex(v[i * 4] * meta.step - meta.size / 2 + meta.centre[0], meta.low + v[i * 4 + 1] / 65535 * (meta.high - meta.low), v[i * 4 + 2] * meta.step - meta.size / 2 + meta.centre[1]);
      map[i] = ids[key];
    }
    for (let i = 0; i < ix.length; i++) index[at++] = map[ix[i]];
  }

  const slope = (src, x, z, e) => {
    const gx = (sample(src, x + e, z) - sample(src, x - e, z)) / (2 * e), gz = (sample(src, x, z + e) - sample(src, x, z - e)) / (2 * e);
    return [gx, gz, Math.hypot(gx, gz)];
  };
  // 0 unknown, 1 flat, 2 steep, 3 beside a trail, a levelled place or a prop of the small islands
  const steep = i => {
    if (!state[i]) {
      const x = pos[i * 3], z = pos[i * 3 + 2];
      state[i] = pathDistance(x, z) < 3 ? 3 : pos[i * 3 + 1] > -6 && slope(soft, x, z, cell * 2)[2] > .85 ? 2 : 1;
    }
    return state[i] > 1;
  };
  // The baked triangles may miss the height field by half a metre; where things stand, small ones follow it closely.
  const FINE = .9;
  // Midpoints by edge, in an open-addressed table.
  const BITS = 21, SIZE = 1 << BITS, keyA = new Int32Array(SIZE), keyB = new Int32Array(SIZE), value = new Int32Array(SIZE);
  const mid = (a, b) => {
    const lo = a < b ? a : b, hi = a < b ? b : a;
    let slot = (Math.imul(lo, 0x9e3779b1) ^ Math.imul(hi, 0x85ebca6b)) >>> (32 - BITS);
    while (keyB[slot]) {
      if (keyA[slot] === lo && keyB[slot] === hi) return value[slot];
      slot = (slot + 1) & (SIZE - 1);
    }
    const dx = pos[a * 3] - pos[b * 3], dy = pos[a * 3 + 1] - pos[b * 3 + 1], dz = pos[a * 3 + 2] - pos[b * 3 + 2];
    let m = -1;
    if (steep(a) | steep(b)) {
      const fine = state[a] === 3 || state[b] === 3, most = fine ? Math.min(FINE, limit) : limit;
      if (dx * dx + dy * dy + dz * dz > most * most) {
        const x = (pos[a * 3] + pos[b * 3]) / 2, z = (pos[a * 3 + 2] + pos[b * 3 + 2]) / 2;
        m = addVertex(x, fine ? sample(data, x, z) : (pos[a * 3 + 1] + pos[b * 3 + 1]) / 2, z);
      }
    }
    keyA[slot] = lo; keyB[slot] = hi; value[slot] = m;
    return m;
  };
  // Triangles that need no further cut go to `done`; only the others are visited again.
  const done = [];
  let work = [];
  for (let t = 0; t < index.length; t += 3) (steep(index[t]) || steep(index[t + 1]) || steep(index[t + 2]) ? work : done).push(index[t], index[t + 1], index[t + 2]);
  for (let pass = 0; pass < 5 && work.length; pass++) {
    keyB.fill(0);
    const next = [];
    for (let t = 0; t < work.length; t += 3) {
      let a = work[t], b = work[t + 1], c = work[t + 2];
      let ab = mid(a, b), bc = mid(b, c), ca = mid(c, a);
      const k = (ab >= 0) + (bc >= 0) + (ca >= 0);
      if (!k) { done.push(a, b, c); continue; }
      if (k === 3) { next.push(a, ab, ca, ab, b, bc, ca, bc, c, ab, bc, ca); continue; }
      // Rotate until edge ab is split (one edge) or edges ab and bc are (two edges).
      for (let r = 0; r < 2 && !(ab >= 0 && (k === 1 || bc >= 0)); r++) [a, b, c, ab, bc, ca] = [b, c, a, bc, ca, ab];
      if (k === 1) next.push(a, ab, c, ab, b, c);
      else next.push(ab, b, bc, a, ab, bc, a, bc, c);
    }
    work = next;
  }
  for (let i = 0; i < work.length; i++) done.push(work[i]);

  const count = verts, base = pos.slice(0, count * 3), moved = base.slice(), crevice = new Float32Array(count);
  const tris = Uint32Array.from(done);
  const wide = boxBlur(boxBlur(data, n, 9), n, 9);
  const under = { depth: -1, x: 0, z: 0 };
  const entry = falls().map(fall => fall.pool.level - DEPTH - .5);
  for (let i = 0; i < count; i++) {
    const x = base[i * 3], y = base[i * 3 + 1], z = base[i * 3 + 2];
    if (y < -8) continue;
    const d = cityDistance(x, z, x * x + z * z < 36100 ? under : (under.depth = -1, under));
    // The stream runs level from the plunge pool into the canal: no rim of ground across its mouth.
    if (d < 2.5 && under.z < -80) for (let k = 0; k < 2; k++) {
      const side = Math.abs(under.x - LINES[k]);
      if (side < 4.6) moved[i * 3 + 1] = Math.min(moved[i * 3 + 1], entry[k] + Math.max(0, side - 3.6) * 1.6 + Math.max(0, d - 1) * .4);
    }
    // Under the city the ground stays out of the way of its paving.
    if (d <= 0) { if (under.depth > .05) moved[i * 3 + 1] -= .8; continue; }
    const [gx, gz, g] = slope(soft, x, z, cell * 2.5);
    // No ledge or block where a visitor walks or something stands on an island.
    const calm = smooth(.6, 4.5, pathDistance(x, z));
    const fade = calm * smooth(1.6, 6, d) * (Math.abs(x) < 70 && z < -90 ? .25 + .75 * smooth(3, 11, fallDistance(x, z)) : 1);
    // Scree piles up where a face meets gentler ground.
    const hollow = sample(wide, x, z) - y;
    if (hollow > .7 && g < 1.3 && y > -2) {
      const lift = Math.min(2.6, (hollow - .7) * .55) * smooth(1.3, .5, g) * fade;
      moved[i * 3 + 1] += lift * (.8 + noise(x / 3.1, y / 3.1, z / 3.1) * 1.3);
    }
    const w = smooth(.55, 1.7, g) * fade * smooth(-8, -3, y);
    if (y > 5 && x * x + z * z > 150 * 150) {
      const slim = slender(x, z, NEEDLES), tooth = Math.abs(noise(x / 6.5 + 3, 0, z / 6.5)) + Math.abs(noise(x / 2.7, 7, z / 2.7)) * .4;
      if (slim > 0) moved[i * 3 + 1] -= slim * smooth(5, 14, y) * Math.min(.45 * y, tooth * 15);
    }
    if (w <= 0) continue;
    const inv = 1 / Math.max(g, 1e-5), dx = -gx * inv, dz = -gz * inv;
    const slim = slender(x, z);
    let form = rockForm(x, y, z);
    if (slim > 0) {
      // Finer beds and blocks, a foot undercut by the surf and a crown broken into teeth.
      const off = form.off, dark = form.dark;
      form = rockForm(x * 2.3, y * 1.9, z * 2.3);
      const surf = -1.3 * smooth(3.4, 1.6, y) * smooth(-1.5, .8, y);
      form.off = off + (form.off * .40 - .06 * Math.max(0, y - 6) + surf - off) * slim;
      form.dark = dark + (form.dark - dark) * slim;
    }
    moved[i * 3] += dx * form.off * w; moved[i * 3 + 2] += dz * form.off * w;
    moved[i * 3 + 1] += noise(x / 3.3, y / 3.3, z / 3.3) * .45 * w * smooth(.2, 1.5, y);
    crevice[i] = form.dark * w;
  }

  const nb = vertexNormals(base, tris, count), nd = vertexNormals(moved, tris, count);
  const shade = new Int8Array(count * 4);
  for (let i = 0; i < count; i++) {
    for (let k = 0; k < 3; k++) shade[i * 4 + k] = Math.round(Math.max(-1, Math.min(1, (nd[i * 3 + k] - nb[i * 3 + k]) / 2)) * 127);
    shade[i * 4 + 3] = Math.round(crevice[i] * 127);
  }

  // Back into 4 x 4 pieces for frustum culling.
  const buckets = Array.from({ length: 16 }, () => []), half = meta.size / 2;
  for (let t = 0; t < tris.length; t += 3) {
    const a = tris[t] * 3, b = tris[t + 1] * 3, c = tris[t + 2] * 3;
    const u = (base[a] + base[b] + base[c]) / 3 - meta.centre[0] + half, v = (base[a + 2] + base[b + 2] + base[c + 2]) / 3 - meta.centre[1] + half;
    buckets[Math.min(3, Math.max(0, v / meta.size * 4 | 0)) * 4 + Math.min(3, Math.max(0, u / meta.size * 4 | 0))].push(tris[t], tris[t + 1], tris[t + 2]);
  }
  const local = new Int32Array(count);
  return buckets.filter(b => b.length).map(bucket => {
    local.fill(-1);
    const order = [], idx = new Uint32Array(bucket.length);
    for (let i = 0; i < bucket.length; i++) {
      const v = bucket[i];
      if (local[v] < 0) { local[v] = order.length; order.push(v); }
      idx[i] = local[v];
    }
    const position = new Float32Array(order.length * 3), normal = new Float32Array(order.length * 3), extra = new Int8Array(order.length * 4);
    order.forEach((v, i) => {
      for (let k = 0; k < 3; k++) { position[i * 3 + k] = moved[v * 3 + k]; normal[i * 3 + k] = nd[v * 3 + k]; }
      for (let k = 0; k < 4; k++) extra[i * 4 + k] = shade[v * 4 + k];
    });
    return { position, normal, shade: extra, index: order.length > 65535 ? idx : Uint16Array.from(idx) };
  });
}
