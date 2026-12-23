// Tiling noise for the running water, built at start-up (deterministic). `noise`: R soft fbm, G fine streak fbm,
// B foam lace (cell borders), A second soft fbm. `wave`: RG slope of a ripple field, stored as slope*.5+.5.
import * as THREE from 'three';

const N = 256;

function random(seed) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6D2B79F5) >>> 0; let t = s; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

function fbm(rand, first, octaves, gain) {
  const out = new Float32Array(N * N);
  for (let o = 0, cells = first, amp = 1; o < octaves; o++, cells *= 2, amp *= gain) {
    const grid = Float32Array.from({ length: cells * cells }, rand);
    for (let y = 0; y < N; y++) {
      const fy = y * cells / N, y0 = fy | 0, v = fy - y0, sv = v * v * (3 - 2 * v), y1 = (y0 + 1) % cells;
      for (let x = 0; x < N; x++) {
        const fx = x * cells / N, x0 = fx | 0, u = fx - x0, su = u * u * (3 - 2 * u), x1 = (x0 + 1) % cells;
        const a = grid[y0 * cells + x0] + (grid[y0 * cells + x1] - grid[y0 * cells + x0]) * su;
        const b = grid[y1 * cells + x0] + (grid[y1 * cells + x1] - grid[y1 * cells + x0]) * su;
        out[y * N + x] += (a + (b - a) * sv - .5) * amp;
      }
    }
  }
  return out;
}

// Stretches a field so that its mean is .5 and about 2% of it clips at each end: thresholds keep their coverage.
function levelled(field) {
  const sorted = Float32Array.from(field).sort(), low = sorted[N * N / 50 | 0], high = sorted[N * N * 49 / 50 | 0];
  return field.map(v => Math.min(1, Math.max(0, (v - low) / (high - low))));
}

function lace(rand, cells) {
  const points = Array.from({ length: cells * cells }, () => [rand(), rand()]);
  const warpX = fbm(rand, 8, 3, .55), warpY = fbm(rand, 8, 3, .55), out = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x, px = x * cells / N + warpX[i] * .9, py = y * cells / N + warpY[i] * .9;
    let first = 9, second = 9;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const cx = Math.floor(px) + dx, cy = Math.floor(py) + dy, p = points[((cy % cells + cells) % cells) * cells + (cx % cells + cells) % cells];
      const d = Math.hypot(px - cx - p[0], py - cy - p[1]);
      if (d < first) { second = first; first = d; } else if (d < second) second = d;
    }
    out[i] = Math.pow(1 - Math.min(1, (second - first) * 1.5), 2.2);
  }
  return out;
}

function texture(data) {
  const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

export function createWaterTextures(seed = 0x3a7e12) {
  const rand = random(seed);
  const r = levelled(fbm(rand, 4, 5, .58)), g = levelled(fbm(rand, 16, 4, .7)), b = lace(rand, 11), a = levelled(fbm(rand, 6, 4, .55));
  const height = fbm(rand, 8, 4, .46);
  const noise = new Uint8Array(N * N * 4), wave = new Uint8Array(N * N * 4);
  let peak = 1e-6;
  const sx = new Float32Array(N * N), sy = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const i = y * N + x;
    sx[i] = height[y * N + (x + 1) % N] - height[y * N + (x + N - 1) % N];
    sy[i] = height[((y + 1) % N) * N + x] - height[((y + N - 1) % N) * N + x];
    peak = Math.max(peak, Math.abs(sx[i]), Math.abs(sy[i]));
  }
  for (let i = 0; i < N * N; i++) {
    noise.set([r[i] * 255, g[i] * 255, b[i] * 255, a[i] * 255], i * 4);
    wave.set([(sx[i] / peak * .5 + .5) * 255, (sy[i] / peak * .5 + .5) * 255, 0, 255], i * 4);
  }
  const out = { noise: texture(noise), wave: texture(wave), bytes: Math.round(N * N * 4 * 2 * 4 / 3) };
  out.dispose = () => { out.noise.dispose(); out.wave.dispose(); };
  return out;
}
export { random };
