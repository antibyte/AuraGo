// Geometry builder of the city ground. Everything is emitted in plan space with world target heights, so the island
// mapping puts each vertex exactly where it belongs: vertical masonry stays vertical over a draped slope.
// Meshes are collected per material and per map sector (for culling).
import * as THREE from 'three';
import { planY } from './sysworld-city-plan.js';

export const sectorOf = (x, z) => (x < -28 ? 0 : x < 28 ? 1 : 2) + (z < -10 ? 0 : 3);

export function createBuilder({ tags = 4, zones = false, sectors = true } = {}) {
  const buckets = new Map();
  let current = null;
  function bucket(name, x, z) {
    const key = name + '|' + (sectors ? sectorOf(x, z) : 0);
    let b = buckets.get(key);
    if (!b) buckets.set(key, b = { name, pos: [], uv: [], data: [], index: [], count: 0 });
    return (current = b);
  }
  function vert(b, x, y, z, u, v, data) {
    b.pos.push(x, y, z); b.uv.push(u, v);
    if (data) b.data.push(...data);
    return b.count++;
  }
  // corners as [x, y, z, u, v], counter-clockwise seen from the front
  function quad(name, a, b, c, d, data) {
    const k = bucket(name, (a[0] + c[0]) / 2, (a[2] + c[2]) / 2);
    const i = vert(k, ...a, data), j = vert(k, ...b, data), l = vert(k, ...c, data), m = vert(k, ...d, data);
    k.index.push(i, j, l, i, l, m);
  }
  function tri(name, a, b, c, data) {
    const k = bucket(name, a[0], a[2]);
    k.index.push(vert(k, ...a, data), vert(k, ...b, data), vert(k, ...c, data));
  }
  // smooth strip between rows of [x, y, z, u, v] (rows run the same way; row 0 to row n turns towards the front)
  function grid(name, rows, data) {
    const k = bucket(name, rows[0][0][0], rows[0][0][2]);
    const ids = rows.map(r => r.map(p => vert(k, ...p, data)));
    for (let j = 0; j + 1 < ids.length; j++) for (let i = 0; i + 1 < ids[j].length; i++) {
      k.index.push(ids[j][i], ids[j][i + 1], ids[j + 1][i + 1], ids[j][i], ids[j + 1][i + 1], ids[j + 1][i]);
    }
  }

  function geometries() {
    const out = [];
    for (const b of buckets.values()) {
      if (!b.index.length) continue;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(b.pos), 3));
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(b.uv), 2));
      if (zones) g.setAttribute('swZone', new THREE.BufferAttribute(new Float32Array(b.data), 2));
      else if (tags) g.setAttribute('swData', new THREE.BufferAttribute(new Float32Array(b.data), 4));
      g.setIndex(new THREE.BufferAttribute(b.count > 65535 ? new Uint32Array(b.index) : new Uint16Array(b.index), 1));
      g.computeVertexNormals();
      g.computeBoundingBox(); g.computeBoundingSphere();
      out.push({ name: b.name, geometry: g });
    }
    buckets.clear();
    return out;
  }
  return { quad, tri, grid, geometries, get current() { return current; } };
}

// ---- masonry along a straight face -----------------------------------------------------------------------------
// frame: see sysworld-city-plan.js frame(). (u along the face, v above `base(u)` in world metres, d out of the face)
export function createMason(builder, { tone = 0, wet = -100, quality = 'high' } = {}) {
  const lean = quality === 'low';
  let style = 0, ao = 1, name = 'stone', t = tone, water = wet;
  const data = k => [ao * k, water, style, t];
  const at = (f, u, v, d, base) => {
    const x = f.x + f.tx * u + f.nx * d, z = f.z + f.tz * u + f.nz * d;
    return [x, planY(x, z, base(u) + v), z];
  };
  const steps = (u0, u1, step) => {
    const n = Math.max(1, Math.ceil((u1 - u0) / step - 1e-6));
    return Array.from({ length: n + 1 }, (_, i) => u0 + (u1 - u0) * i / n);
  };
  const p = (f, u, v, d, base, uu, vv) => [...at(f, u, v, d, base), uu, vv];

  const api = {
    at,
    set(options) {
      if (options.style !== undefined) style = options.style;
      if (options.ao !== undefined) ao = options.ao;
      if (options.tone !== undefined) t = options.tone;
      if (options.wet !== undefined) water = options.wet;
      if (options.name !== undefined) name = options.name;
      return api;
    },
    // Sweeps a profile of [d, v] points (traced bottom-front upwards and back: the outside is on the left-hand side
    // of nobody, simply in front) along the face. Every segment is flat shaded. caps closes the two ends.
    sweep(f, profile, { u0 = 0, u1 = f.len, base, step = 2.4, caps = false, shade = null } = {}) {
      // the low tier keeps the silhouette of a moulding and drops every other fillet
      if (lean && profile.length > 3) {
        const keep = profile.map((_, i) => i === 0 || i === profile.length - 1 || i % 2 === 0);
        profile = profile.filter((_, i) => keep[i]);
        if (shade) shade = shade.filter((_, i) => keep[i]);
      }
      const us = steps(u0, u1, step);
      let run = 0;
      for (let s = 0; s + 1 < profile.length; s++) {
        const [d0, v0] = profile[s], [d1, v1] = profile[s + 1], length = Math.hypot(d1 - d0, v1 - v0);
        const flat = Math.abs(v1 - v0) < Math.abs(d1 - d0);
        for (let i = 0; i + 1 < us.length; i++) {
          const a = us[i], b = us[i + 1], k = shade ? shade[s] : 1;
          const va = flat ? run + base(a) : base(a) + v0, vb = flat ? run + base(b) : base(b) + v0;
          const wa = flat ? run + length + base(a) : base(a) + v1, wb = flat ? run + length + base(b) : base(b) + v1;
          builder.quad(name, p(f, a, v0, d0, base, a, va), p(f, b, v0, d0, base, b, vb), p(f, b, v1, d1, base, b, wb), p(f, a, v1, d1, base, a, wa), data(k));
        }
        run += length;
      }
      if (caps) for (const [u, turn] of [[u0, false], [u1, true]]) {
        for (let s = 1; s + 1 < profile.length; s++) {
          const q = [profile[0], profile[s], profile[s + 1]].map(([d, v]) => p(f, u, v, d, base, d + u, base(u) + v));
          if (turn) builder.tri(name, q[0], q[2], q[1], data(.85)); else builder.tri(name, q[0], q[1], q[2], data(.85));
        }
      }
      return api;
    },
    // a flat panel in the plane d, from v0(u) to v1(u)
    panel(f, u0, u1, v0, v1, d, base, { step = 2.4, k = 1 } = {}) {
      const us = steps(u0, u1, step), lo = typeof v0 === 'function' ? v0 : () => v0, hi = typeof v1 === 'function' ? v1 : () => v1;
      for (let i = 0; i + 1 < us.length; i++) {
        const a = us[i], b = us[i + 1];
        if (u1 - u0 < 1e-3 || (hi(a) - lo(a) < 1e-3 && hi(b) - lo(b) < 1e-3)) continue;
        builder.quad(name, p(f, a, lo(a), d, base, a, base(a) + lo(a)), p(f, b, lo(b), d, base, b, base(b) + lo(b)),
          p(f, b, hi(b), d, base, b, base(b) + hi(b)), p(f, a, hi(a), d, base, a, base(a) + hi(a)), data(k));
      }
      return api;
    },
    // block from u0..u1, d0..d1, v0..v1: front, top, both sides, bottom
    box(f, u0, u1, d0, d1, v0, v1, base, { bottom = true, step = 2.4, k = 1 } = {}) {
      const us = steps(u0, u1, step);
      for (let i = 0; i + 1 < us.length; i++) {
        const a = us[i], b = us[i + 1];
        const q = (u, v, d, uu, vv) => p(f, u, v, d, base, uu, vv);
        builder.quad(name, q(a, v0, d1, a, base(a) + v0), q(b, v0, d1, b, base(b) + v0), q(b, v1, d1, b, base(b) + v1), q(a, v1, d1, a, base(a) + v1), data(k));
        builder.quad(name, q(a, v1, d1, a, d1), q(b, v1, d1, b, d1), q(b, v1, d0, b, d0), q(a, v1, d0, a, d0), data(k));
        if (bottom) builder.quad(name, q(a, v0, d0, a, d0), q(b, v0, d0, b, d0), q(b, v0, d1, b, d1), q(a, v0, d1, a, d1), data(k * .6));
      }
      const q = (u, v, d) => p(f, u, v, d, base, d + u, base(u) + v);
      builder.quad(name, q(u0, v0, d0), q(u0, v0, d1), q(u0, v1, d1), q(u0, v1, d0), data(k * .85));
      builder.quad(name, q(u1, v0, d1), q(u1, v0, d0), q(u1, v1, d0), q(u1, v1, d1), data(k * .85));
      return api;
    },
    // An arched recess in a wall: the wall around it (u0..u1, v0..v1 at d = 0), the reveals and the back face.
    niche(f, u0, u1, v0, v1, base, { centre, half, sill, spring, depth, segments = 10, back = true }) {
      if (lean) segments = Math.min(segments, 6);
      const left = centre - half, right = centre + half, top = u => spring + Math.sqrt(Math.max(0, half * half - (u - centre) ** 2));
      const hi = typeof v1 === 'function' ? v1 : () => v1;
      api.panel(f, u0, left, v0, v1, 0, base);
      api.panel(f, right, u1, v0, v1, 0, base);
      const us = Array.from({ length: segments + 1 }, (_, i) => centre - half * Math.cos(Math.PI * i / segments));
      for (let i = 0; i < segments; i++) {
        const a = us[i], b = us[i + 1], q = (u, v, d, uu, vv) => p(f, u, v, d, base, uu, vv);
        if (sill > v0) builder.quad(name, q(a, v0, 0, a, base(a) + v0), q(b, v0, 0, b, base(b) + v0), q(b, sill, 0, b, base(b) + sill), q(a, sill, 0, a, base(a) + sill), data(1));
        builder.quad(name, q(a, top(a), 0, a, base(a) + top(a)), q(b, top(b), 0, b, base(b) + top(b)), q(b, hi(b), 0, b, base(b) + hi(b)), q(a, hi(a), 0, a, base(a) + hi(a)), data(1));
        // soffit of the arch
        builder.quad(name, q(a, top(a), -depth, a, 0), q(b, top(b), -depth, b, 0), q(b, top(b), 0, b, depth), q(a, top(a), 0, a, depth), data(.55));
        // sill
        builder.quad(name, q(a, sill, 0, a, 0), q(b, sill, 0, b, 0), q(b, sill, -depth, b, depth), q(a, sill, -depth, a, depth), data(.8));
        if (back) builder.quad(name, q(a, sill, -depth, a, base(a) + sill), q(b, sill, -depth, b, base(b) + sill), q(b, top(b), -depth, b, base(b) + top(b)), q(a, top(a), -depth, a, base(a) + top(a)), data(.34));
      }
      const q = (u, v, d) => p(f, u, v, d, base, d, base(u) + v);
      builder.quad(name, q(left, sill, 0), q(left, sill, -depth), q(left, spring, -depth), q(left, spring, 0), data(.6));
      builder.quad(name, q(right, sill, -depth), q(right, sill, 0), q(right, spring, 0), q(right, spring, -depth), data(.6));
      return api;
    },
    // a profile of [offset, v] carried round a polyline of [u, d] points (half basins, curved steps)
    ring(f, rim, profile, base) {
      const normal = i => {
        const a = rim[Math.max(0, i - 1)], b = rim[Math.min(rim.length - 1, i + 1)], du = b[0] - a[0], dd = b[1] - a[1], l = Math.hypot(du, dd) || 1;
        return [-dd / l, du / l];
      };
      let run = 0;
      for (let k = 0; k + 1 < profile.length; k++) {
        const [o0, v0] = profile[k], [o1, v1] = profile[k + 1], length = Math.hypot(o1 - o0, v1 - v0);
        let s = 0;
        for (let i = 0; i + 1 < rim.length; i++) {
          const next = s + Math.hypot(rim[i + 1][0] - rim[i][0], rim[i + 1][1] - rim[i][1]);
          const q = (j, o, v, uu, vv) => { const n = normal(j); return p(f, rim[j][0] + n[0] * o, v, rim[j][1] + n[1] * o, base, uu, vv); };
          builder.quad(name, q(i, o0, v0, s, run), q(i + 1, o0, v0, next, run), q(i + 1, o1, v1, next, run + length), q(i, o1, v1, s, run + length), data(1));
          s = next;
        }
        run += length;
      }
      return api;
    },
    fan(f, u, d, rim, v, base) {
      const q = (uu, dd) => p(f, uu, v, dd, base, uu, dd);
      for (let i = 0; i + 1 < rim.length; i++) builder.tri(name, q(u, d), q(...rim[i]), q(...rim[i + 1]), data(.6));
      return api;
    },
    // The ring of wedge stones around an arch, alternately proud, with a keystone. rise < half gives a flat arch.
    voussoirs(f, base, { centre, half, spring, rise = half, width = .34, proud = .1, stones = 11, d = 0, keystone = true, start = d - .02 }) {
      if (lean && stones) stones = Math.max(5, Math.round(stones * .5) | 1);
      const keep = { style, t };
      style = 2;
      const point = (a, r) => [centre - (half + r) * Math.cos(a), spring + (rise + r) * Math.sin(a)];
      for (let i = 0; i < stones; i++) {
        const a0 = Math.PI * i / stones, a1 = Math.PI * (i + 1) / stones, key = keystone && i === (stones - 1) / 2;
        const out = d + (key ? proud * 2 : i % 2 ? proud * .62 : proud), outer = width * (key ? 1.35 : i % 2 ? .9 : 1);
        t = ((i * 0.618 + tone * 7) % 1) * .9;
        const q = (a, r, dd) => { const [u, v] = point(a, r); return p(f, u, v, dd, base, u * 1.3 + i, base(u) + v); };
        builder.quad(name, q(a0, outer, out), q(a0, 0, out), q(a1, 0, out), q(a1, outer, out), data(1));
        builder.quad(name, q(a0, outer, start), q(a0, outer, out), q(a1, outer, out), q(a1, outer, start), data(.9));
        builder.quad(name, q(a0, 0, out), q(a0, 0, start), q(a1, 0, start), q(a1, 0, out), data(.6));
        builder.quad(name, q(a0, 0, start), q(a0, 0, out), q(a0, outer, out), q(a0, outer, start), data(.75));
        builder.quad(name, q(a1, 0, out), q(a1, 0, start), q(a1, outer, start), q(a1, outer, out), data(.75));
      }
      style = keep.style; t = keep.t;
      return api;
    },
  };
  return api;
}

// Bronze, teak and lamp glass of the walls, in the island's kit materials.
export function createTrim(builder) {
  const mason = createMason(builder);
  const api = {
    panel(f, name, u0, u1, v0, v1, d, base) { mason.set({ name }).panel(f, u0, u1, v0, v1, d, base, { step: (u1 - u0) / 8 }); return api; },
    box(f, name, u0, u1, d0, d1, v0, v1, base) { mason.set({ name }).box(f, u0, u1, d0, d1, v0, v1, base); return api; },
    disc(f, name, u, v, d, r, base) {
      mason.set({ name });
      const rim = Array.from({ length: 13 }, (_, i) => [Math.cos(i * Math.PI / 6) * r, Math.sin(i * Math.PI / 6) * r]);
      for (let i = 0; i < 12; i++) {
        const q = (a, b, dd) => [...mason.at(f, u + a, v + b, dd, base), a, b];
        builder.tri(name, q(0, 0, d + .06), q(...rim[i], d + .015), q(...rim[i + 1], d + .015));
        builder.tri(name, q(...rim[i + 1], d), q(...rim[i + 1], d + .015), q(...rim[i], d + .015));
        builder.tri(name, q(...rim[i + 1], d), q(...rim[i], d + .015), q(...rim[i], d));
      }
      return api;
    },
    // a six-sided lantern, its foot at (u, v, d)
    lantern(f, u, v, d, base) {
      const ring = (r, h) => Array.from({ length: 7 }, (_, i) => {
        const a = i * Math.PI / 3;
        return [...mason.at(f, u + Math.sin(a) * r, v + h, d + Math.cos(a) * r, base), i * r, h];
      });
      builder.grid('warm', [ring(.08, .06), ring(.13, .34)]);
      builder.grid('bronze', [ring(.001, -.05), ring(.09, .02), ring(.085, .065)]);
      builder.grid('bronze', [ring(.13, .34), ring(.19, .38), ring(.07, .5), ring(.001, .56)]);
      return api;
    },
  };
  return api;
}
