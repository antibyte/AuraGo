// Water that belongs to kit models: their flat `water` surfaces, the sheets marked `fall` in the plants files, and
// the jets of fountains and wall niches. Everything is baked into the shared world-space buffers.
import * as THREE from 'three';
import { mapPoint } from './sysworld-land.js';
import { random } from './sysworld-water-textures.js';

const G = 9.81;

function sheetRows(sheets, rows, seed, kind, columns, half) {
  const first = sheets.count;
  for (const row of rows) for (let c = 0; c <= columns; c++) {
    const { p, out, across } = row.at(c / columns * 2 - 1);
    sheets.vertex({ position: p, aOut: out, aSheet: [across, row.tau, half, seed], aKind: [kind, 1] });
  }
  sheets.grid(first, rows.length, columns + 1);
}

function disc(surface, x, y, z, radius) {
  const rings = 8, spokes = 36, first = surface.count;
  for (let r = 0; r <= rings; r++) for (let c = 0; c <= spokes; c++) {
    const a = c / spokes * Math.PI * 2, l = radius * r / rings;
    surface.vertex({
      position: [x + Math.cos(a) * l, y, z + Math.sin(a) * l], aFlow: [Math.cos(a) * .12, Math.sin(a) * .12],
      aData: [.3, 0, 0, 1], aCoord: [Math.cos(a) * l, Math.sin(a) * l], aKind: 3,
    });
  }
  surface.grid(first, rings + 1, spokes + 1);
}

// Ballistic bead chain from `from` to `to` that reaches `rise` metres above the start.
function jet(drops, rand, from, to, rise, count, size, floor) {
  const up = Math.sqrt(2 * G * Math.max(.01, rise)), fallTo = to[1] - from[1];
  const time = (up + Math.sqrt(Math.max(0, up * up - 2 * G * fallTo))) / G;
  const seed = rand();
  for (let i = 0; i < count; i++) {
    const j = () => (rand() - .5) * .025;
    drops.vertex({
      iOrigin: from, iVel: [(to[0] - from[0]) / time + j(), up + j(), (to[2] - from[2]) / time + j()],
      iParam: [time, (seed + i / count) % 1, size * (.8 + rand() * .4), 3], iEnv: [floor, 1],
    });
  }
  return time;
}

function splash(drops, rand, x, y, z, count, spread, up, size) {
  for (let i = 0; i < count; i++) {
    const a = rand() * Math.PI * 2, v = rand() * spread, h = .4 + rand() * up;
    drops.vertex({
      iOrigin: [x + Math.cos(a) * .05, y + .01, z + Math.sin(a) * .05], iVel: [Math.cos(a) * v, h, Math.sin(a) * v],
      iParam: [2 * h / G + .03, rand(), size * (.6 + rand()), 1], iEnv: [y, 1],
    });
  }
}

// {x, y, z, kind, scale, angle}: y is the model's ground (kinetic-fountain) or the niche's water surface.
export function buildFountains(list, { surface, sheets, drops, discs }) {
  const rand = random(0x6a09);
  const rings = [];
  for (const f of list) {
    const s = f.scale || 1;
    if (f.kind === 'niche') {
      const a = f.angle || 0, fx = Math.sin(a), fz = Math.cos(a);
      const spout = [f.x - fx * .3 * s, f.y + .78 * s, f.z - fz * .3 * s], hit = [f.x + fx * .08 * s, f.y, f.z + fz * .08 * s];
      jet(drops, rand, spout, hit, .012 * s, 110, .032 * s, f.y);
      splash(drops, rand, hit[0], f.y, hit[2], 14, .3, .7, .012 * s);
      if (discs) disc(surface, f.x, f.y, f.z, .46 * s);
      rings.push([hit[0], hit[2], .08 * s, f.y]);
      continue;
    }
    const water = f.y + .46 * s, bowl = f.y + 1.447 * s;
    if (discs) { disc(surface, f.x, water, f.z, 2.64 * s); disc(surface, f.x, bowl, f.z, 1.1 * s); }
    // twelve arcs from the rim towards the bowl
    for (let i = 0; i < 12; i++) {
      const a = i / 12 * Math.PI * 2, c = Math.cos(a), n = Math.sin(a);
      const to = [f.x + c * 1.62 * s, water, f.z + n * 1.62 * s];
      jet(drops, rand, [f.x + c * 2.55 * s, f.y + .64 * s, f.z + n * 2.55 * s], to, .72 * s, 150, .017 * s, water);
      splash(drops, rand, to[0], water, to[2], 9, .5, 1.1, .013 * s);
    }
    // the crown: a plume out of the pearl that opens and falls back into the bowl
    for (let i = 0; i < 9; i++) {
      const a = i / 9 * Math.PI * 2 + .3, r = i ? .82 : .05;
      jet(drops, rand, [f.x, f.y + 2.45 * s, f.z], [f.x + Math.cos(a) * r * s, bowl, f.z + Math.sin(a) * r * s], (i ? .42 : .85) * s, 90, .019 * s, bowl);
    }
    splash(drops, rand, f.x, bowl, f.z, 30, .9, 1.2, .014 * s);
    // the bowl overflows all round
    const time = Math.sqrt(2 * (bowl - water) / G), rows = [];
    for (let k = 0; k <= 10; k++) {
      const tau = time * k / 10 - .06, t = Math.max(0, tau), r = (tau < 0 ? 1.12 : 1.215 + .28 * t) * s;
      const y = bowl + (tau < 0 ? .03 * s : .028 * s - G / 2 * t * t);
      rows.push({
        tau, at(side) {
          const a = side * Math.PI, c = Math.cos(a), n = Math.sin(a);
          return { p: [f.x + c * r, Math.max(water, y), f.z + n * r], out: [c * .9, .42, n * .9], across: a * 1.25 * s };
        },
      });
    }
    sheetRows(sheets, rows, f.x * .31, 5, 72, 40);
    for (let i = 0; i < 40; i++) {
      const a = i / 40 * Math.PI * 2;
      splash(drops, rand, f.x + Math.cos(a) * 1.33 * s, water, f.z + Math.sin(a) * 1.33 * s, 3, .35, .6, .014 * s);
    }
    rings.push([f.x, f.z, 1.34 * s, water], [f.x, f.z, 1.62 * s, water], [f.x, f.z, .82 * s, bowl]);
  }
  return rings;
}

// Bakes a loaded kit model: hides its flat water and adds it, and its fall sheets, to the island's water.
// root: the placed model (plan space unless root.userData.world); spots: kit.spots(id) or root.userData.spots.
export function bakeModel(root, spots, { surface, sheets, drops }) {
  root.updateMatrixWorld(true);
  const world = !!root.userData.world;
  const rand = random(0x1f3b);
  const v = new THREE.Vector3(), m = new THREE.Matrix4(), instance = new THREE.Matrix4();
  const place = (x, y, z, matrix) => {
    v.set(x, y, z).applyMatrix4(matrix);
    if (!world) mapPoint(v);
    return [v.x, v.y, v.z];
  };
  const baked = [];
  root.traverse(mesh => {
    if (!mesh.isMesh || (mesh.userData.swName || mesh.material?.name) !== 'water') return;
    const P = mesh.geometry.attributes.position, index = mesh.geometry.index;
    const copies = mesh.isInstancedMesh ? mesh.count : 1;
    for (let i = 0; i < copies; i++) {
      m.copy(mesh.matrixWorld);
      if (mesh.isInstancedMesh) { mesh.getMatrixAt(i, instance); m.multiply(instance); }
      const first = surface.count;
      for (let k = 0; k < P.count; k++) {
        const p = place(P.getX(k), P.getY(k), P.getZ(k), m);
        surface.vertex({ position: p, aFlow: [.06, .09], aData: [.32, 0, 0, 1], aCoord: [p[0], p[2]], aKind: 3 });
      }
      const n = index ? index.count : P.count;
      for (let k = 0; k < n; k += 3) surface.tri(first + (index ? index.getX(k) : k), first + (index ? index.getX(k + 1) : k + 1), first + (index ? index.getX(k + 2) : k + 2));
    }
    baked.push(mesh);
  });
  for (const mesh of baked) mesh.visible = false;

  const falls = (spots || []).filter(s => s[0] === 'fall').sort((a, b) => a[2] - b[2]);
  falls.forEach((spot, i) => {
    const [, x, y, z, size, yaw] = spot;
    const bottom = i ? falls[i - 1][2] + .05 : .9;
    const height = Math.max(.3, y - bottom), time = Math.sqrt(2 * height / G), speed = .75;
    const dx = Math.sin(yaw), dz = Math.cos(yaw), rows = [];
    for (let k = -3; k <= 18; k++) {
      const tau = k < 0 ? k * .12 : time * k / 18, t = Math.max(0, tau);
      const reach = speed * tau, drop = G / 2 * t * t;
      rows.push({
        tau, at(side) {
          const across = side * size / 2 * (1 + .12 * t);
          const px = x + dx * reach + dz * across, pz = z + dz * reach - dx * across;
          const p = place(px, Math.max(bottom, y - drop), pz, root.matrixWorld);
          const q = place(px + dx, Math.max(bottom, y - drop), pz + dz, root.matrixWorld);
          const l = Math.hypot(q[0] - p[0], q[2] - p[2]) || 1;
          return { p, out: [(q[0] - p[0]) / l * .95, .3, (q[2] - p[2]) / l * .95], across };
        },
      });
    }
    sheetRows(sheets, rows, i * 1.9 + x, 3, 14, size / 2);
    const foot = place(x + dx * speed * time, bottom, z + dz * speed * time, root.matrixWorld);
    splash(drops, rand, foot[0], foot[1] + .03, foot[2], 60, 1.1, 2.2, .03);
  });
  return { surfaces: baked.length, falls: falls.length };
}
