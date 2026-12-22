import * as THREE from 'three';
// Shore data of the sea, derived once from the island height field (metres, sea level 0):
// R signed distance to the waterline (positive inland), G height, B swell exposure, A beachness.
const EXPOSURE_GRID = 256, FAR = 1e12;
export const SWELL_TRAVEL = -.40; // radians from +x towards +z: the swell runs east-north-east

const bits = new Float32Array(1), word = new Uint32Array(bits.buffer);
// Same result as THREE.DataUtils.toHalfFloat for the value range here, several times faster for millions of values.
function half(v) {
  bits[0] = v;
  const x = word[0], sign = x >>> 16 & 0x8000, e = (x >>> 23 & 0xff) - 112;
  return e <= 0 ? sign : sign | e << 10 | (x & 0x7fffff) >>> 13;
}
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

function metres(heights, meta) {
  if (heights instanceof Float32Array) return heights;
  const u = heights instanceof Uint16Array ? heights : new Uint16Array(heights.buffer || heights);
  const out = new Float32Array(u.length), scale = (meta.high - meta.low) / 65535;
  for (let i = 0; i < u.length; i++) out[i] = meta.low + u[i] * scale;
  return out;
}

// Felzenszwalb/Huttenlocher lower envelope, one dimension.
function envelope(f, n, d, v, z) {
  let k = 0; v[0] = 0; z[0] = -FAR; z[1] = FAR;
  for (let q = 1; q < n; q++) {
    let s = (f[q] + q * q - f[v[k]] - v[k] * v[k]) / (2 * q - 2 * v[k]);
    while (s <= z[k]) { k--; s = (f[q] + q * q - f[v[k]] - v[k] * v[k]) / (2 * q - 2 * v[k]); }
    v[++k] = q; z[k] = s; z[k + 1] = FAR;
  }
  k = 0;
  for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; const r = q - v[k]; d[q] = r * r + f[v[k]]; }
}

// Squared distance in cells from every cell to the seeds (seed values hold the sub-cell offset squared).
function edt(grid, n) {
  const f = new Float64Array(n), d = new Float64Array(n), v = new Int32Array(n), z = new Float64Array(n + 1);
  for (let x = 0; x < n; x++) {
    for (let y = 0; y < n; y++) f[y] = grid[y * n + x];
    envelope(f, n, d, v, z);
    for (let y = 0; y < n; y++) grid[y * n + x] = d[y];
  }
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) f[x] = grid[y * n + x];
    envelope(f, n, d, v, z);
    for (let x = 0; x < n; x++) grid[y * n + x] = d[x];
  }
  return grid;
}

function signedDistance(h, n, cell) {
  const wet = new Float32Array(n * n).fill(1e9), dry = new Float32Array(n * n).fill(1e9);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x, a = h[i], land = a > 0;
    let best = 1e9;
    const test = j => { const b = h[j]; if ((b > 0) !== land) { const t = a / (a - b); if (t < best) best = t; } };
    if (x > 0) test(i - 1); if (x < n - 1) test(i + 1); if (y > 0) test(i - n); if (y < n - 1) test(i + n);
    if (best < 2) (land ? dry : wet)[i] = best * best;
  }
  edt(wet, n); edt(dry, n);
  const out = new Float32Array(n * n);
  for (let i = 0; i < n * n; i++) out[i] = h[i] > 0 ? Math.min(Math.sqrt(dry[i]), 4000) * cell : -Math.min(Math.sqrt(wet[i]), 4000) * cell;
  return out;
}

export function bilinear(data, n, px, py) {
  const x = clamp(px, 0, n - 1), y = clamp(py, 0, n - 1), i = Math.min(n - 2, x | 0), j = Math.min(n - 2, y | 0), u = x - i, v = y - j, k = j * n + i;
  return (data[k] * (1 - u) + data[k + 1] * u) * (1 - v) + (data[k + n] * (1 - u) + data[k + n + 1] * u) * v;
}

// Share of the swell that reaches a water cell: land casts a shadow down-wave that refills by diffraction.
function exposure(h, n, size) {
  const g = EXPOSURE_GRID, step = n / g, cell = size / g;
  const land = new Uint8Array(g * g);
  for (let y = 0; y < g; y++) for (let x = 0; x < g; x++) land[y * g + x] = h[((y + .5) * step | 0) * n + ((x + .5) * step | 0)] > .15 ? 1 : 0;
  const sum = new Float32Array(g * g), lit = new Float32Array(g * g);
  const spread = [-.55, -.28, 0, .28, .55];
  for (const offset of spread) {
    // the swell runs mostly towards +x, so one pass over the columns visits every upwind cell first
    const slant = Math.tan(SWELL_TRAVEL + offset), refill = Math.hypot(1, slant) * cell / 150;
    for (let x = 0; x < g; x++) for (let y = 0; y < g; y++) {
      const i = y * g + x;
      if (land[i]) { lit[i] = 0; continue; }
      const from = y - slant;
      let prev = 1;
      if (x > 0 && from >= 0 && from <= g - 1) {
        const j = Math.min(g - 2, from | 0), f = from - j;
        prev = lit[j * g + x - 1] * (1 - f) + lit[(j + 1) * g + x - 1] * f;
      }
      lit[i] = prev + (1 - prev) * refill;
    }
    for (let i = 0; i < g * g; i++) sum[i] += lit[i] / spread.length;
  }
  return blur(blur(sum, g, 3), g, 3);
}

function blur(src, n, radius) {
  const tmp = new Float32Array(n * n), out = new Float32Array(n * n), w = 2 * radius + 1;
  for (let y = 0; y < n; y++) {
    let s = 0;
    for (let x = -radius; x <= radius; x++) s += src[y * n + clamp(x, 0, n - 1)];
    for (let x = 0; x < n; x++) { tmp[y * n + x] = s / w; s += src[y * n + Math.min(n - 1, x + radius + 1)] - src[y * n + Math.max(0, x - radius)]; }
  }
  for (let x = 0; x < n; x++) {
    let s = 0;
    for (let y = -radius; y <= radius; y++) s += tmp[clamp(y, 0, n - 1) * n + x];
    for (let y = 0; y < n; y++) { out[y * n + x] = s / w; s += tmp[Math.min(n - 1, y + radius + 1) * n + x] - tmp[Math.max(0, y - radius) * n + x]; }
  }
  return out;
}

// A shore is a beach where the ground four metres inland is still low.
function beachness(h, s, n, cell) {
  const g = 256, step = n / g, raw = new Float32Array(g * g), weight = new Float32Array(g * g);
  const at = (data, x, y) => bilinear(data, n, x, y);
  for (let y = 0; y < g; y++) for (let x = 0; x < g; x++) {
    const px = (x + .5) * step - .5, py = (y + .5) * step - .5, d = at(s, px, py);
    if (Math.abs(d) > 24) continue;
    let nx = at(s, px + 3, py) - at(s, px - 3, py), ny = at(s, px, py + 3) - at(s, px, py - 3);
    const len = Math.hypot(nx, ny) || 1; nx /= len; ny /= len;
    const reach = (4 - d) / cell, inland = at(h, px + nx * reach, py + ny * reach);
    raw[y * g + x] = 1 - smooth(1.25, 2.1, inland); weight[y * g + x] = 1;
  }
  const a = blur(raw, g, 2), b = blur(weight, g, 2);
  for (let i = 0; i < g * g; i++) a[i] = b[i] > .01 ? a[i] / b[i] : 0;
  return { data: a, size: g };
}

// The pure part (runs in the island worker).
export function computeSeaField(meta, heights) {
  const started = performance.now();
  const source = meta.heightGrid || Math.round(Math.sqrt(heights.length || heights.byteLength / 2));
  const fine = metres(heights, meta), size = meta.size, cx = meta.centre[0], cz = meta.centre[1];
  // Half the height grid (1.25 m) carries everything the water needs and is four times quicker to derive.
  const n = source / 2, cell = size / n, h = new Float32Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = y * 2 * source + x * 2; h[y * n + x] = (fine[i] + fine[i + 1] + fine[i + source] + fine[i + source + 1]) * .25; }
  const s = signedDistance(h, n, cell), swell = exposure(h, n, size), beach = beachness(h, s, n, cell);
  const data = new Uint16Array(n * n * 4), expo = new Float32Array(n * n);
  for (let y = 0; y < n; y++) {
    const ey = (y + .5) * EXPOSURE_GRID / n - .5, by = (y + .5) * beach.size / n - .5;
    for (let x = 0; x < n; x++) {
      const i = y * n + x, e = clamp(bilinear(swell, EXPOSURE_GRID, (x + .5) * EXPOSURE_GRID / n - .5, ey), 0, 1);
      expo[i] = .12 + .88 * e * Math.sqrt(Math.sqrt(e));
      data[i * 4] = half(clamp(s[i], -900, 900));
      data[i * 4 + 1] = half(h[i]);
      data[i * 4 + 2] = half(expo[i]);
      data[i * 4 + 3] = half(bilinear(beach.data, beach.size, (x + .5) * beach.size / n - .5, by));
    }
  }
  return { n, size, cx, cz, h, s, expo, data, ms: performance.now() - started };
}

export function createSeaField({ meta, heights, field = null }) {
  const started = performance.now();
  const { n, size, cx, cz, h, s, expo, data } = field || computeSeaField(meta, heights);
  const texture = new THREE.DataTexture(data, n, n, THREE.RGBAFormat, THREE.HalfFloatType);
  texture.magFilter = texture.minFilter = THREE.LinearFilter; texture.needsUpdate = true;

  // Bilinear between texel centres exactly as the GPU samples the field; outside the island it is open deep water.
  const out = { height: 0, exposure: 1 };
  function sample(x, z) {
    const u = (x - cx) / size + .5, v = (z - cz) / size + .5;
    const inside = smooth(0, .03, Math.min(u, 1 - u, v, 1 - v)), px = u * n - .5, py = v * n - .5;
    out.height = -30 + (bilinear(h, n, px, py) + 30) * inside;
    out.exposure = 1 + (bilinear(expo, n, px, py) - 1) * inside;
    return out;
  }

  return {
    texture, sample, size, centre: [cx, cz], resolution: n,
    distanceAt: (x, z) => bilinear(s, n, ((x - cx) / size + .5) * n - .5, ((z - cz) / size + .5) * n - .5),
    bytes: n * n * 8, buildMs: performance.now() - started,
    dispose() { texture.dispose(); },
  };
}
