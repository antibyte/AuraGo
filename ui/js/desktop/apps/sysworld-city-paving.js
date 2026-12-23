// The one continuous city floor (heights only: the settings are drawn by sysworld-city-ground-shaders.js), the
// data map that shades it near walls, beds and lamps, and the setting of each plot.
import * as THREE from 'three';
import { floorY, floorWorld, planY, canalOpen, streetRegion, deckAt, nearLine, COPING_OUT, FACE_SM, FACE_MN, STREET_EDGE, RIM, DECKS, COLUMNS, walls, streets } from './sysworld-city-plan.js';
import { streetProfile, rampRun, zebras, kerb } from './sysworld-ground.js';
import { PODIUMS } from './sysworld-lobbies.js';
import { CITY } from './sysworld-land.js';

const AUTO = [0, 0];

function gridLines(from, to, exact, step) {
  const all = [from, to, ...exact.filter(v => v > from && v < to)];
  for (let v = Math.ceil(from / step) * step; v < to; v += step) all.push(v);
  all.sort((a, b) => a - b);
  const out = [from];
  for (const v of all) if (v - out[out.length - 1] > .045) out.push(v);
  out[out.length - 1] = to;
  return out;
}

export function floorLines(quality = 'high') {
  const step = quality === 'low' ? 4 : 2.5, x = [], z = [];
  const corners = [kerb.line, ...(quality === 'low' ? [] : [kerb.line + .06, 4.12]), kerb.line + kerb.run, 3.75, kerb.line + kerb.droppedRun, streets.halfWidth];
  for (const line of streets.xs) for (const d of [...corners, STREET_EDGE, COPING_OUT]) x.push(line - d, line + d);
  for (const line of streets.zs) for (const d of corners) z.push(line - d, line + d);
  const crossing = [-2.0, -kerb.opening, kerb.opening, 2.0];
  for (const c of streets.xs) for (const s of [-8, 8]) for (const d of crossing) x.push(c + s + d);
  for (const c of streets.zs) for (const s of [-8, 8]) for (const d of crossing) z.push(c + s + d);
  x.push(-RIM, RIM, -84.5, -84.36, 84.36, 84.5);
  z.push(FACE_MN, FACE_SM, streets.quayZ, streets.quayZ - .5, streets.quayZ - .64, -93.5, -93.36, ...DECKS.flatMap(d => [d.from, d.to]));
  return { x: gridLines(CITY[0], CITY[2], x, step), z: gridLines(CITY[1], CITY[3], z, step) };
}

// The kerb leaves the lines of the grid in two places: it rounds every street corner, and it opens slantwise beside
// every zebra. Those patches get a mesh of their own that follows the edge of the kerb; the grid skips their cells.
function kerbPatches(x, z) {
  const R = kerb.cornerRadius, near = kerb.line, far = near + R, list = [];
  const exact = (lines, v) => lines.some(l => Math.abs(l - v) < 1e-6);
  const add = patch => {
    const { x0, x1, z0, z1 } = patch;
    if (![x0, x1].every(v => exact(x, v)) || ![z0, z1].every(v => exact(z, v))) return;
    if ([x0 + .01, x1 - .01].some(px => [z0 + .01, z1 - .01].some(pz => canalOpen(px, pz)))) return;
    list.push(patch);
  };
  const box = (ax, bx, az, bz) => ({ x0: Math.min(ax, bx), x1: Math.max(ax, bx), z0: Math.min(az, bz), z1: Math.max(az, bz) });
  for (const cx of streets.xs) for (const cz of streets.zs) for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const at = (qx, qz) => [cx + sx * (near + qx), cz + sz * (near + qz)];
    add({ ...box(...[0, R].map(q => at(q, q)[0]), ...[0, R].map(q => at(q, q)[1])), corner: true, at });
  }
  for (const c of zebras()) for (const dir of [-1, 1]) for (const side of [-1, 1]) {
    const s0 = c.at + dir * kerb.opening, s1 = s0 + dir * kerb.flare, d0 = c.line + side * near, d1 = c.line + side * far;
    const alongX = c.axis === 'x';
    add({ ...(alongX ? box(s0, s1, d0, d1) : box(d0, d1, s0, s1)), corner: false,
      at: (s, d) => { const a = c.at + dir * s, b = c.line + side * (near + d); return alongX ? [a, b] : [b, a]; } });
  }
  return list;
}

function layPatch(builder, patch, x, z, quality) {
  const { x0, x1, z0, z1, at } = patch, mx = (x0 + x1) / 2, mz = (z0 + z1) / 2, R = kerb.cornerRadius;
  // two rows of [x, z] and the centre that tells which terrace they belong to; wound to face up
  const strip = (a, b, cx = mx, cz = mz) => {
    const m = a.length >> 1, e = [a[m][0] - a[m - 1][0], a[m][1] - a[m - 1][1]], f = [b[m][0] - a[m][0], b[m][1] - a[m][1]];
    const rows = [a, b].map(row => row.map(([px, pz]) => [px, floorY(px, pz, cx, cz), pz, px, pz]));
    builder.grid('ground', e[1] * f[0] - e[0] * f[1] > 0 ? rows : rows.reverse(), AUTO);
  };
  if (patch.corner) {
    const n = quality === 'low' ? 6 : 12, turns = Array.from({ length: n + 1 }, (_, i) => i / n * Math.PI / 2);
    // the rings meet the grid lines of the neighbouring cells, so no seam opens
    const inside = (lines, lo, hi, zero) => lines.filter(v => v > lo + 1e-6 && v < hi - 1e-6).map(v => Math.abs(v - zero));
    const [zx, zz] = at(0, 0);
    const depths = [0, ...inside(x, x0, x1, zx), ...inside(z, z0, z1, zz), R].sort((a, b) => a - b).filter((v, i, all) => !i || v - all[i - 1] > 1e-4);
    const ring = d => turns.map(a => at(R - (R - d) * Math.cos(a), R - (R - d) * Math.sin(a)));
    strip(turns.map((a, i) => (i * 2 <= n ? at(0, R - R * Math.tan(a)) : at(R - R / Math.tan(a), 0))), ring(0));
    for (let i = 0; i + 1 < depths.length; i++) strip(ring(depths[i]), ring(depths[i + 1]));
    return;
  }
  // from the opening to the full kerb, cut where the grid lines cross
  const alongX = Math.abs(at(1, 0)[0] - at(0, 0)[0]) > .5, origin = alongX ? at(0, 0)[0] : at(0, 0)[1];
  const cuts = [kerb.opening, ...(alongX ? x : z).filter(v => (alongX ? v > x0 + 1e-6 && v < x1 - 1e-6 : v > z0 + 1e-6 && v < z1 - 1e-6)).map(v => Math.abs(v - origin)), kerb.opening + kerb.flare].sort((a, b) => a - b);
  for (let i = 0; i + 1 < cuts.length; i++) {
    const steps = Array.from({ length: 4 }, (_, k) => cuts[i] + (cuts[i + 1] - cuts[i]) * k / 3), [cx, cz] = at((cuts[i] + cuts[i + 1]) / 2, R / 2);
    strip(steps.map(s => at(s, 0)), steps.map(s => at(s, rampRun(s))), cx, cz);
    strip(steps.map(s => at(s, rampRun(s))), steps.map(s => at(s, R)), cx, cz);
  }
}

export function* buildFloor(builder, quality) {
  const { x, z } = floorLines(quality), patches = kerbPatches(x, z);
  for (let i = 0; i < patches.length; i++) {
    layPatch(builder, patches[i], x, z, quality);
    if (i % 16 === 15) yield;
  }
  for (let j = 0; j + 1 < z.length; j++, yield) for (let i = 0; i + 1 < x.length; i++) {
    const cx = (x[i] + x[i + 1]) / 2, cz = (z[j] + z[j + 1]) / 2;
    if (canalOpen(cx, cz) || patches.some(p => cx > p.x0 && cx < p.x1 && cz > p.z0 && cz < p.z1)) continue;
    const at = (px, pz) => [px, floorY(px, pz, cx, cz), pz, px, pz];
    builder.quad('ground', at(x[i], z[j]), at(x[i], z[j + 1]), at(x[i + 1], z[j + 1]), at(x[i + 1], z[j]), AUTO);
  }
}

// ---- what each plot is paved with: 0 fan around its centre, 1 garden court, 2 herringbone, 3 square grid ---------
export function plotSettings() {
  const type = new Float32Array(25), centre = [];
  const xs = [[-85, -73], [-61, -24], [-12, 12], [24, 61], [73, 85]], zs = [[-94, -83], [-71, -38], [-26, 7], [19, 53], [65, 74]];
  for (let row = 0; row < 5; row++) for (let col = 0; col < 5; col++) {
    const k = row * 5 + col, [x0, x1] = xs[col], [z0, z1] = zs[row];
    const podium = PODIUMS.find(p => p.x0 < x1 && p.x1 > x0 && p.z0 < z1 && p.z1 > z0);
    centre.push(new THREE.Vector2(podium ? (podium.x0 + podium.x1) / 2 : (x0 + x1) / 2, podium ? (podium.z0 + podium.z1) / 2 : (z0 + z1) / 2));
    type[k] = podium ? 0 : col === 0 || col === 4 ? (row % 2 ? 2 : 1) : row === 0 ? 1 : row === 4 ? 3 : 2;
  }
  return { type, centre };
}

// ---- ground map: r shade, g damp, b lamp light, a moss ----------------------------------------------------------
export const MAP = Object.freeze({ x0: -90, z0: -99, width: 180, depth: 184, size: 768 });

export function groundMap({ shades = [], damps = [], lamps = [] }) {
  const n = MAP.size, data = new Uint8Array(n * n * 4), sx = n / MAP.width, sz = n / MAP.depth;
  // rounded-box falloff around [x0, z0, x1, z1]
  const stamp = (channel, x0, z0, x1, z1, reach, strength) => {
    const i0 = Math.max(0, Math.floor((x0 - reach - MAP.x0) * sx)), i1 = Math.min(n - 1, Math.ceil((x1 + reach - MAP.x0) * sx));
    const j0 = Math.max(0, Math.floor((z0 - reach - MAP.z0) * sz)), j1 = Math.min(n - 1, Math.ceil((z1 + reach - MAP.z0) * sz));
    for (let j = j0; j <= j1; j++) {
      const z = MAP.z0 + (j + .5) / sz, dz = Math.max(z0 - z, 0, z - z1);
      for (let i = i0; i <= i1; i++) {
        const x = MAP.x0 + (i + .5) / sx, d = Math.hypot(Math.max(x0 - x, 0, x - x1), dz);
        if (d >= reach) continue;
        const k = (j * n + i) * 4 + channel, v = strength * (1 - d / reach) ** 2 * 255;
        if (v > data[k]) data[k] = v;
      }
    }
  };
  for (const s of shades) stamp(0, s[0], s[1], s[2], s[3], s[4] ?? 1.1, s[5] ?? .8);
  for (const s of shades) stamp(3, s[0], s[1], s[2], s[3], (s[4] ?? 1.1) * 1.6, .85);
  for (const s of damps) stamp(1, s[0], s[1], s[2], s[3], s[4] ?? .7, s[5] ?? .8);
  for (const [x, z, reach = 7, strength = 1] of lamps) stamp(2, x, z, x, z, reach, strength);
  const texture = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.anisotropy = 4;
  texture.needsUpdate = true;
  return texture;
}

export function wallShades() {
  const out = [];
  for (const w of walls()) {
    if (w.kind === 'cross') { out.push([w.x, w.z - .1, w.x + w.len, w.z + .3, 1.6, .9]); continue; }
    for (let u = 0; u < w.len; u += 2) {
      if (w.hi(u) - w.lo(u) < .5) continue;
      const z = w.zAt(u);
      out.push([w.x - .1, z - 1, w.x + .1, z + 1, 1.5, .85]);
    }
  }
  return out;
}

