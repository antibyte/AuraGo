// The two mountain falls: curtains on the ballistic arc from each lip, the stream bed between them, the plunge
// pools, side trickles, boulders, the wet rock beside the water and the sources of spray. World space, metres.
import * as THREE from 'three';
import { falls, alongFall, HEAD_FALL } from './sysworld-waterways.js';
import { random } from './sysworld-water-textures.js';
import { createRock } from './sysworld-water-geometry.js';

const G = 9.81;
const BOX = [-48, -208, 42, -94];
const clamp01 = v => Math.min(1, Math.max(0, v));
const smooth = (a, b, v) => { const t = clamp01((v - a) / (b - a)); return t * t * (3 - 2 * t); };

// Lip and foot of every steep stage, read from the rock itself.
function profile(rock, fall) {
  const total = fall.lengths[fall.lengths.length - 1], at = { x: 0, z: 0, dx: 0, dz: 0 };
  // world point at path distance u, `off` metres beside the path
  const point = (u, off) => {
    alongFall(fall, Math.min(total, Math.max(0, u)), at);
    const x = at.x - at.dz * off, z = at.z + at.dx * off, back = u < 0 ? u : 0;
    return [x + at.dx * back, z + at.dz * back];
  };
  const ground = (u, off = 0) => { const [x, z] = point(u, off); return rock.height(x, z); };
  const stages = fall.stages.map((stage, i) => {
    let lip = stage.foot + 1;
    while (lip < stage.lip + 6 && ground(lip) < stage.high - .6) lip += .2;
    lip = Math.min(lip, stage.lip + 4) + .35;
    const foot = stage.foot - (i ? 0 : .2);
    const top = ground(lip) + .32;
    const bottom = i ? ground(foot) + .35 : fall.pool.level;
    const time = Math.sqrt(2 * Math.max(1, top - bottom) / G);
    const speed = Math.min(3.1, Math.max(1.3, (lip - foot) / time));
    return { lip, foot, top, bottom, time, speed, height: top - bottom, half: i ? [2.5, 3.4][i - 1] : 3.5 };
  });
  // the highest u that still belongs to stage i's flight
  return { total, point, ground, stages };
}

// One layer of a curtain: rows follow the flight time, columns span the width; rock under it lifts the water.
function curtain(sheets, prof, stage, { kind, seed, width, lift, speed, from = -.3, columns = 18 }) {
  const rows = [], v = stage.speed * speed;
  for (let tau = from; tau < 0; tau += .09) rows.push(tau);
  const end = stage.time + .1;
  for (let i = 0, n = Math.ceil(12 + stage.height * 1.5); i <= n; i++) rows.push(end * i / n);
  const grid = rows.map(tau => {
    const u = stage.lip - v * tau, half = stage.half * width * (.86 + .5 * smooth(0, stage.time, tau)) * (tau < 0 ? .8 : 1);
    const fallY = tau < 0 ? null : stage.top + lift - G / 2 * tau * tau;
    const bed = prof.ground(u);
    const row = [];
    for (let c = 0; c <= columns; c++) {
      const off = (c / columns * 2 - 1) * half;
      const on = Math.min(prof.ground(u, off), bed + .9) + .24 + lift;
      let y = tau < 0 ? prof.ground(u, off * .9) + .3 + lift : Math.max(fallY, on);
      if (tau < 0) y = Math.min(y, stage.top + lift + .35);
      // the flight ends on the water of the foot
      y = Math.max(y, stage.bottom - .05);
      // the lip bulges forward in the middle
      const bow = tau < 0 ? 0 : (1 - (off / half) ** 2) * Math.min(tau, .8) * .5;
      const [x, z] = prof.point(u - bow, off);
      row.push({ p: [x, y, z], across: off, tau: tau + Math.sin(off * 2.7 + seed) * .02, half });
    }
    return row;
  });
  const first = sheets.count, columnsCount = columns + 1;
  const sub = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3();
  grid.forEach((row, r) => row.forEach((q, c) => {
    const down = grid[Math.min(grid.length - 1, r + 1)][c].p, up = grid[Math.max(0, r - 1)][c].p;
    const right = row[Math.min(columns, c + 1)].p, left = row[Math.max(0, c - 1)].p;
    a.set(down[0] - up[0], down[1] - up[1], down[2] - up[2]);
    b.set(right[0] - left[0], right[1] - left[1], right[2] - left[2]);
    sub.crossVectors(a, b).normalize();
    // away from the rock: forwards (towards the foot) and upwards
    const [fx, fz] = prof.point(stage.lip - 1, 0), [lx, lz] = prof.point(stage.lip, 0);
    if (sub.x * (fx - lx) + sub.z * (fz - lz) + sub.y * .5 < 0) sub.negate();
    sheets.vertex({ position: q.p, aOut: [sub.x, sub.y, sub.z], aSheet: [q.across, q.tau, q.half, seed], aKind: [kind, 1] });
  }));
  sheets.grid(first, grid.length, columnsCount);
}

// The veil from the summit rim: one tall arc that opens as it falls and rides the rock where a ledge stands out.
function veil(sheets, drops, mist, rand, rock) {
  const { x, lipZ, footZ } = HEAD_FALL;
  const rim = Math.max(rock.height(x, lipZ), rock.height(x - .8, lipZ), rock.height(x + .8, lipZ)) + .4;
  const foot = rock.height(x, footZ) + .4;
  const time = Math.sqrt(2 * (rim - foot) / G), speed = (footZ - lipZ) / time;
  const halfAt = k => 1.7 + 2.6 * k ** .8;
  const surfaceAt = (px, z, fallY) => Math.max(fallY, Math.min(rock.height(px, z), fallY + 5) + .5, foot - .3);
  for (const [seed, width, lift, lead, columns] of [[11.3, 1, 0, 0, 16], [14.9, .55, .7, .06, 10]]) {
    const first = sheets.count, rows = 66;
    let y = Infinity;
    const column = new Array(columns + 1).fill(Infinity);
    for (let r = 0; r <= rows; r++) {
      const tau = -.25 + (time + .25) * r / rows, t = Math.max(0, tau), half = halfAt(t / time) * width;
      for (let c = 0; c <= columns; c++) {
        const side = c / columns * 2 - 1, px = x + side * half + Math.sin(t * 2.2 + seed) * .25;
        const z = lipZ + speed * t * (1 + lead) + lift + side * side * -.35 + Math.min(0, tau) * 4;
        // water never climbs again once it has fallen
        y = column[c] = Math.min(column[c], surfaceAt(px, z, rim - G / 2 * t * t) + (tau < 0 ? tau : 0));
        sheets.vertex({ position: [px, y, z], aOut: [0, .25, .97], aSheet: [side * half, tau + Math.sin(side * 3 + seed) * .03, half, seed], aKind: [6, 1] });
      }
    }
    sheets.grid(first, rows + 1, columns + 1);
  }
  // where it strikes the ledges and the stream, water bursts and the rest drifts off as mist
  for (const [k, count, heaps, puffs] of [[.45, 70, 8, 9], [.72, 110, 14, 14], [1, 220, 90, 0]]) {
    const t = time * k, z = lipZ + speed * t, y = surfaceAt(x, z, rim - G / 2 * t * t), half = halfAt(k);
    for (let i = 0; i < count; i++) {
      const a = rand() * Math.PI * 2, out = 1 + rand() * 3.5, up = 1 + rand() * 4.5;
      drops.vertex({ iOrigin: [x + (rand() * 2 - 1) * half * .7, y + .2, z], iVel: [Math.cos(a) * out, up, Math.abs(Math.sin(a)) * out * .7 + .6],
        iParam: [1 + rand() * 1.2, rand(), k < 1 ? .025 + rand() * .05 : .05 + rand() * .1, 1], iEnv: [y - 4, 1] });
    }
    for (let i = 0; i < heaps; i++) {
      drops.vertex({ iOrigin: [x + (rand() * 2 - 1) * half, y + rand() * .5, z + rand() * .8], iVel: [(rand() - .5) * 2.4, 1 + rand() * 3.4, .5 + rand()],
        iParam: [.7 + rand() * .9, rand(), .5 + rand() * .8, 2], iEnv: [y - 1, 1] });
    }
    for (let i = 0; i < puffs; i++) {
      mist.vertex({ iOrigin: [x + (rand() * 2 - 1) * half * .8, y + rand() * .6, z + .3 + rand() * .8], iVel: [(rand() - .5) * 1.2, .5 + rand() * .7, .7 + rand() * .8],
        iParam: [2 + rand() * 2.2, rand(), .9 + rand() * 1.1, .95], iEnv: [foot, 1] });
    }
  }
  for (let i = 0; i < 80; i++) {
    const k = .25 + .75 * Math.sqrt(rand()), t = time * k, z = lipZ + speed * t, low = i < 26;
    drops.vertex({ iOrigin: [x + (rand() * 2 - 1) * halfAt(k), surfaceAt(x, z, rim - G / 2 * t * t), z + .5], iVel: [(rand() - .5) * .8, -1 - rand() * 2, .3 + rand() * .5],
      iParam: [1.4 + rand(), rand(), .1 + rand() * .16, 0], iEnv: [foot, 1] });
    mist.vertex({ iOrigin: [x + (rand() * 2 - 1) * halfAt(k) * 1.2, low ? foot + rand() * 2 : surfaceAt(x, z, rim - G / 2 * t * t), (low ? footZ : z) + rand() * 1.5],
      iVel: [(rand() - .5) * .9, .2 + rand() * .8, .3 + rand() * .7], iParam: [7 + rand() * 6, rand(), 2.2 + rand() * 3, .75], iEnv: [foot, 1] });
  }
  return { x, y: foot - .4, z: footZ, rim };
}

// The white water that carries the veil down to the upper stages.
function chute(sheets, prof, from, to, seed) {
  const columns = 8, first = sheets.count;
  let tau = -.2, previous = null, rows = 0;
  for (let u = from; u >= to; u -= .5, rows++) {
    const half = 2.1 + .4 * Math.sin(u * .37 + seed);
    const y = prof.ground(u) + .75;
    if (previous !== null) tau += Math.max(.07, (previous - y) / 7);
    previous = y;
    for (let c = 0; c <= columns; c++) {
      const side = c / columns * 2 - 1, off = side * half + Math.sin(u * .9 + seed) * .35;
      const [x, z] = prof.point(u, off);
      sheets.vertex({ position: [x, Math.min(prof.ground(u, off) + .5, y + .5), z], aOut: [0, .9, .44], aSheet: [side * half, tau, half, seed], aKind: [6, 1] });
    }
  }
  sheets.grid(first, rows, columns + 1);
}

// A thin thread of water down the rock beside the fall.
function trickle(sheets, prof, stage, off, seed, width) {
  const rows = [];
  let tau = -.2, previous = null;
  for (let u = stage.lip + .8; u >= stage.foot - .2; u -= .18) {
    const wander = Math.sin(u * 2.1 + seed * 5) * .22 + Math.sin(u * 5.3 + seed) * .1;
    const y = prof.ground(u, off + wander) + .14;
    if (previous !== null) tau += Math.max(.02, (previous - y) / 7);
    previous = y;
    rows.push({ u, off: off + wander, y: Math.max(y, stage.bottom - .1), tau });
    if (y < stage.bottom) break;
  }
  const first = sheets.count, [fx, fz] = prof.point(stage.lip - 1, 0), [lx, lz] = prof.point(stage.lip, 0);
  const n = Math.hypot(fx - lx, fz - lz) || 1, out = [(fx - lx) / n, .35, (fz - lz) / n];
  for (const row of rows) {
    for (let c = 0; c <= 2; c++) {
      const across = (c - 1) * width, [x, z] = prof.point(row.u - .12, row.off + across);
      sheets.vertex({ position: [x, row.y, z], aOut: out, aSheet: [across, row.tau, width, seed], aKind: [2, 1] });
    }
  }
  sheets.grid(first, rows.length, 3);
}

function sprayOfStage(drops, mist, rand, prof, stage, index) {
  const [lx, lz] = prof.point(stage.lip, 0), [fx, fz] = prof.point(stage.lip - 1, 0);
  const n = Math.hypot(fx - lx, fz - lz) || 1, dx = (fx - lx) / n, dz = (fz - lz) / n;
  const main = index === 0;
  // clots thrown from the lip fly the same arc as the curtain
  for (let i = 0, count = main ? 340 : 130; i < count; i++) {
    const off = (rand() * 2 - 1) * stage.half * .95, out = stage.speed * (.85 + rand() * .45);
    const [x, z] = prof.point(stage.lip - .3 - rand() * .4, off);
    drops.vertex({
      iOrigin: [x, stage.top + .15 + rand() * .2, z],
      iVel: [dx * out + -dz * (rand() - .5) * .5, rand() * .8 - .2, dz * out + dx * (rand() - .5) * .5],
      iParam: [stage.time * (.96 + rand() * .08), rand(), (main ? .13 : .1) + rand() * rand() * .24, 0],
      iEnv: [stage.bottom, 1],
    });
  }
  const impact = prof.point(stage.foot, 0);
  // the boil: white heaps that swell and burst at the foot
  for (let i = 0, count = main ? 210 : 60; i < count; i++) {
    const a = rand() * Math.PI * 2, r = Math.sqrt(rand()) * stage.half * 1.25;
    drops.vertex({
      iOrigin: [impact[0] + Math.cos(a) * r, stage.bottom + rand() * .25, impact[1] + Math.sin(a) * r * .7],
      iVel: [Math.cos(a) * 1.1 + dx * .7, 1.3 + rand() * rand() * (main ? 4.2 : 2.6), Math.sin(a) * .7 + dz * .5],
      iParam: [.55 + rand() * .7, rand(), (main ? .3 : .2) + rand() * .42, 2],
      iEnv: [stage.bottom, 1],
    });
  }
  // thrown drops
  for (let i = 0, count = main ? 300 : 80; i < count; i++) {
    const a = rand() * Math.PI * 2, out = .8 + rand() * 3.2, up = 2 + rand() * (main ? 5.5 : 3.5);
    drops.vertex({
      iOrigin: [impact[0] + Math.cos(a) * stage.half * .5, stage.bottom + .2, impact[1] + Math.sin(a) * stage.half * .4],
      iVel: [Math.cos(a) * out + dx * 1.2, up, Math.sin(a) * out * .7 + dz * 1.2],
      iParam: [2 * up / G * (.9 + rand() * .2), rand(), .035 + rand() * .06, 1],
      iEnv: [stage.bottom, 1],
    });
  }
  // mist: dense low cloud at the foot, thinner banks rising out of the gorge
  for (let i = 0, count = main ? 46 : 14; i < count; i++) {
    const bank = i % 3 === 0, a = rand() * Math.PI * 2, r = rand() * stage.half * 1.3;
    mist.vertex({
      iOrigin: [impact[0] + Math.cos(a) * r + dx * .8, stage.bottom + (bank ? 2 + rand() * 3 : .4 + rand()), impact[1] + Math.sin(a) * r * .6 + dz * .8],
      iVel: [dx * (.25 + rand() * .5) + (rand() - .5) * .5, bank ? .5 + rand() * .7 : .15 + rand() * .45, dz * (.25 + rand() * .5) + (rand() - .5) * .3],
      iParam: [bank ? 9 + rand() * 6 : 3.5 + rand() * 3, rand(), (main ? 1.8 : 1.1) * (bank ? 2.1 : 1) * (.7 + rand() * .7), bank ? .55 : 1],
      iEnv: [stage.bottom, 1],
    });
  }
}

// Surface of the stream between the curtains: level across, following the bed, foaming where it runs steep.
function stream(surface, prof, fall, stones, top) {
  const spans = [];
  let from = top - .2;
  for (let i = prof.stages.length - 1; i >= 0; i--) {
    const s = prof.stages[i];
    spans.push([from, s.lip - .15]);
    from = s.foot + .1;
  }
  const columns = 10;
  for (const [a, b] of spans) {
    if (a - b < 1) continue;
    const steps = Math.ceil((a - b) / .45), first = surface.count;
    let run = 0;
    for (let r = 0; r <= steps; r++) {
      const u = a + (b - a) * r / steps;
      const bed = prof.ground(u), ahead = prof.ground(u - .7), behind = prof.ground(u + .7);
      const slope = Math.max(0, (behind - ahead) / 1.4), speed = Math.min(5, 1.1 + 3 * slope);
      // towards a lip the stream gathers into the width of its curtain
      const head = smooth(prof.stages[2].lip, prof.stages[2].lip + 8, u);
      let half = Math.min(3.2, Math.max(1.1 + 1.3 * head, fall.halfWidth(u) * .8 + .4)), rush = 0;
      prof.stages.forEach(s => {
        const near = 1 - smooth(0, 6, u - s.lip);
        if (u < s.lip - .5) return;
        half += (s.half * 1.02 - half) * near;
        rush = Math.max(rush, 1 - smooth(0, 3.5, u - s.lip));
      });
      const level = (bed * 2 + behind) / 3 + .3;
      const [x0, z0] = prof.point(u, 0), [x1, z1] = prof.point(u - .5, 0), len = Math.hypot(x1 - x0, z1 - z0) || 1;
      const flow = [(x1 - x0) / len * speed, (z1 - z0) / len * speed];
      run += (a - b) / steps;
      for (let c = 0; c <= columns; c++) {
        const side = c / columns * 2 - 1, off = side * half * 1.2;
        // the stream ends in the same curve as the lip it pours over
        let bend = 0;
        for (const s of prof.stages) if (u >= s.lip - .5) bend = Math.max(bend, 1 - smooth(0, 2.2, u - s.lip));
        const [x, z] = prof.point(u + bend * Math.min(1, side * side) * .75, off), rockY = prof.ground(u + bend * Math.min(1, side * side) * .75, off);
        // never hanging in the air: over a drop the water follows the rock down
        const y = Math.min(rockY + .6, Math.max(level, Math.min(rockY, level + .3) + .05));
        let foam = clamp01((slope - .18) * 1.3) + smooth(.55, 1, Math.abs(side)) * .2;
        for (const s of stones) {
          const du = s.u - u, dv = off - s.off;
          // white water piles up in front of a stone and tears away behind it
          if (du > -s.r * 1.6 && du < s.r * 6) foam += Math.exp(-((dv / (s.r * (1 + Math.max(0, du) * .25))) ** 2) * 1.8) * (du < 0 ? .75 : .8 * Math.exp(-du / (s.r * 2.6)));
        }
        for (const s of prof.stages) if (Math.abs(u - s.foot) < 6) foam += Math.exp(-Math.abs(u - s.foot) / 2.2) * .9;
        foam += Math.exp(-Math.abs(u - prof.total) / 5) * 1.2;
        surface.vertex({ position: [x, y, z], aFlow: flow, aData: [y - rockY, clamp01(foam * .72 + rush * .45), 0, 1], aCoord: [side, run], aKind: 2 });
      }
    }
    surface.grid(first, steps + 1, columns + 1);
  }
}

// The plunge pool: a level disc over the carved basin, its foam and lines driven outwards from the impact.
function plunge(surface, prof, fall) {
  const stage = prof.stages[0], level = fall.pool.level, impact = prof.point(stage.foot, 0);
  const rows = 40, columns = 36, first = surface.count, from = -.7, to = stage.foot + 1.6;
  for (let r = 0; r <= rows; r++) {
    const u = from + (to - from) * r / rows;
    for (let c = 0; c <= columns; c++) {
      const off = (c / columns * 2 - 1) * 7.5;
      const [x, z] = prof.point(u, off), depth = level - prof.ground(u, off);
      const dx = x - impact[0], dz = z - impact[1], d = Math.hypot(dx, dz) || 1e-3;
      const near = Math.exp(-d / 3.2), [cx, cz] = prof.point(0, 0);
      const out = 2.2 / (1 + d * .45), south = smooth(2, 9, d);
      const sx = cx - x, sz = cz + 6 - z, sl = Math.hypot(sx, sz) || 1;
      const flow = [dx / d * out * (1 - south) + sx / sl * .35 * south, dz / d * out * (1 - south) + sz / sl * .35 * south + .1];
      const foam = clamp01(near * 2.1 - .12);
      surface.vertex({ position: [x, level + near * near * .12, z], aFlow: flow, aData: [depth, foam, 0, 1], aCoord: [off, u], aKind: 1 });
    }
  }
  surface.grid(first, rows + 1, columns + 1);
}

function placeStones(prof, fall, rand) {
  const stones = [];
  for (let u = 19; u < prof.total - 6; u += .9 + rand() * 1.6) {
    if (prof.stages.some(s => u > s.foot - 1 && u < s.lip + .8)) continue;
    const half = Math.min(3.2, fall.halfWidth(u) * .8 + .4);
    stones.push({ u, off: (rand() * 2 - 1) * half * .85, r: .22 + rand() * rand() * .65, turn: rand() * 6.28 });
  }
  // a few big ones stand round the impact
  const foot = prof.stages[0].foot;
  for (const [du, off, r] of [[-1.6, -5.1, 1.1], [-2.2, 4.8, .8], [-.6, 5.2, 1.35], [-5.5, -4.4, .7], [-8, 4.6, .55], [-3.4, -5.3, .65]])
    stones.push({ u: foot + du, off, r, turn: rand() * 6.28, pool: true });
  return stones;
}

function boulders(list, quality) {
  const geometry = new THREE.IcosahedronGeometry(1, quality === 'low' ? 1 : 3);
  const p = geometry.attributes.position, v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    // hard facets: a few cut planes over a lumpy ball
    let k = 1 + .2 * Math.sin(v.x * 3.1 + v.y * 2.3) * Math.sin(v.z * 2.7 + 1) + .07 * Math.sin(v.x * 9 + v.z * 7) * Math.sin(v.y * 8 + 2);
    for (const [nx, ny, nz, d] of [[.8, .5, .3, .78], [-.6, .7, .38, .72], [.1, .96, -.25, .7], [-.3, .2, -.93, .8], [.5, -.1, .86, .82]]) {
      const over = (v.x * nx + v.y * ny + v.z * nz) * k - d;
      if (over > 0) k -= over / Math.max(1, (v.x * nx + v.y * ny + v.z * nz)) * .9;
    }
    p.setXYZ(i, v.x * k, v.y * k, v.z * k);
  }
  // no shared vertices: the facets stay hard
  geometry.computeVertexNormals();
  const material = new THREE.MeshStandardMaterial({ color: new THREE.Color(.16, .14, .105), roughness: .34, metalness: 0 });
  material.defines = { SW_WORLD: '' };
  material.userData.world = true;
  const mesh = new THREE.InstancedMesh(geometry, material, list.length);
  const o = new THREE.Object3D();
  list.forEach((s, i) => {
    o.position.set(s.x, s.y, s.z);
    o.rotation.set(Math.sin(s.turn) * .35, s.turn, Math.cos(s.turn * 1.7) * .35);
    o.scale.set(s.r, s.r * .78, s.r * .92);
    o.updateMatrix();
    mesh.setMatrixAt(i, o.matrix);
  });
  mesh.name = 'sysworld-water-boulders';
  mesh.userData.world = true;
  mesh.receiveShadow = mesh.castShadow = true;
  return mesh;
}

// The rock beside the water, copied from the terrain's own triangles so the wet film can never float or cut.
function wetRock(rock, profiles) {
  const samples = [];
  for (const { prof } of profiles) for (let u = 0; u <= prof.total; u += 1) {
    const [x, z] = prof.point(u, 0);
    samples.push([x, z, u < prof.stages[0].lip + 2 ? 6.5 : 5]);
  }
  for (let z = HEAD_FALL.lipZ; z < HEAD_FALL.footZ; z += 1) samples.push([HEAD_FALL.x, z, 6]);
  // one stamped grid instead of a search per terrain corner
  const CELL = .5, cols = Math.ceil((BOX[2] - BOX[0]) / CELL) + 1, rows = Math.ceil((BOX[3] - BOX[1]) / CELL) + 1;
  const grid = new Float32Array(cols * rows);
  for (const [sx, sz, reach] of samples) {
    const i0 = Math.max(0, Math.floor((sx - reach - BOX[0]) / CELL)), i1 = Math.min(cols - 1, Math.ceil((sx + reach - BOX[0]) / CELL));
    const j0 = Math.max(0, Math.floor((sz - reach - BOX[1]) / CELL)), j1 = Math.min(rows - 1, Math.ceil((sz + reach - BOX[1]) / CELL));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const d = Math.hypot(BOX[0] + i * CELL - sx, BOX[1] + j * CELL - sz);
      if (d < reach) grid[j * cols + i] = Math.max(grid[j * cols + i], 1 - smooth(reach * .35, reach, d));
    }
  }
  const wetAt = (x, z) => {
    const i = Math.round((x - BOX[0]) / CELL), j = Math.round((z - BOX[1]) / CELL);
    return i >= 0 && i < cols && j >= 0 && j < rows ? grid[j * cols + i] : 0;
  };
  const position = [], normal = [], wet = [];
  if (rock.exact) {
    const T = rock.tris;
    for (let t = 0; t < T.length; t += 9) {
      const w = [0, 3, 6].map(k => wetAt(T[t + k], T[t + k + 2]));
      if (w[0] + w[1] + w[2] <= .01) continue;
      for (let k = 0; k < 9; k++) { position.push(T[t + k]); normal.push(rock.normals[t + k]); }
      wet.push(...w);
    }
  } else {
    for (const { prof } of profiles) for (let u = 0; u < 74; u += .8) for (let off = -7; off < 7; off += .8) {
      for (const [du, dv] of [[0, 0], [.8, 0], [0, .8], [0, .8], [.8, 0], [.8, .8]]) {
        const [x, z] = prof.point(u + du, off + dv);
        position.push(x, rock.height(x, z) + .08, z); normal.push(0, 1, 0); wet.push(wetAt(x, z));
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  geometry.setAttribute('aWet', new THREE.Float32BufferAttribute(wet, 1));
  return geometry;
}

export function buildFalls({ terrain, quality, surface, sheets, drops, mist }) {
  const rand = random(0x51f4 + 7);
  const rock = createRock(terrain, BOX);
  const level = { low: 0, medium: 1, high: 2, ultra: 3 }[quality] ?? 2;
  const profiles = falls().map(fall => ({ fall, prof: profile(rock, fall) }));
  const stonesAll = [], impacts = [];
  profiles.forEach(({ fall, prof }, f) => {
    const stones = placeStones(prof, fall, rand);
    // both streams rise under the veil and share their first stretch
    const top = f ? prof.total - (fall.lengths[6] - fall.lengths[5]) : prof.total;
    stream(surface, prof, fall, stones, top);
    chute(sheets, prof, top, prof.stages[2].lip - .4, 21 + f * 3.3);
    plunge(surface, prof, fall);
    prof.stages.forEach((stage, i) => {
      const seed = f * 1.7 + i * .63;
      curtain(sheets, prof, stage, { kind: 0, seed, width: 1, lift: 0, speed: 1, columns: level ? 18 : 10 });
      if (level) curtain(sheets, prof, stage, { kind: 1, seed: seed + 2.31, width: 1.28, lift: .12, speed: 1.22, from: .02, columns: 16 });
      if (level > 1 && i === 0) curtain(sheets, prof, stage, { kind: 1, seed: seed + 5.17, width: .62, lift: .28, speed: 1.55, from: .08, columns: 10 });
      sprayOfStage(drops, mist, rand, prof, stage, i);
      const p = prof.point(stage.foot, 0);
      impacts.push({ x: p[0], y: stage.bottom, z: p[1], main: i === 0 });
    });
    const main = prof.stages[0];
    for (const [off, width, i] of [[-4.5, .34, 0], [4.7, .42, 1], [-5.4, .22, 2], [5.7, .2, 3]]) {
      if (level || i < 2) trickle(sheets, prof, main, off, f * 3.1 + i, width);
    }
    for (const s of stones) {
      // a stone never climbs the gorge walls
      if (prof.ground(s.u, s.off) > (s.pool ? fall.pool.level + .9 : prof.ground(s.u, 0) + 1.1)) continue;
      const [x, z] = prof.point(s.u, s.off);
      stonesAll.push({ x, z, y: prof.ground(s.u, s.off) + s.r * (s.pool ? .3 : .25), r: s.r, turn: s.turn });
    }
  });
  const head = veil(sheets, drops, mist, rand, rock);
  impacts.push({ x: head.x, y: head.y, z: head.z, main: true });
  return { boulders: boulders(stonesAll, quality), wet: wetRock(rock, profiles), impacts, profiles, exact: rock.exact };
}
