// The one continuous city floor (heights only: the settings are drawn by sysworld-city-ground-shaders.js), the
// data map that shades it near walls, beds and lamps, and the setting of each plot.
import * as THREE from 'three';
import { floorY, floorWorld, planY, canalOpen, streetRegion, deckAt, nearLine, COPING_OUT, FACE_SM, FACE_MN, STREET_EDGE, RIM, DECKS, COLUMNS, walls, streets } from './sysworld-city-plan.js';
import { streetProfile, kerb } from './sysworld-ground.js';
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

export function* buildFloor(builder, quality) {
  const { x, z } = floorLines(quality);
  for (let j = 0; j + 1 < z.length; j++, yield) for (let i = 0; i + 1 < x.length; i++) {
    const cx = (x[i] + x[i + 1]) / 2, cz = (z[j] + z[j + 1]) / 2;
    if (canalOpen(cx, cz)) continue;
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

