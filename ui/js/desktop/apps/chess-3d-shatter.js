/* AuraGo chess - classic set: the captured Staunton piece bursts into shards.
 *
 * The shards are cut from the piece's own triangles (Voronoi cells around
 * seeded points) and given a thickness, so they read as solid chunks with a
 * darker broken inside. All of them are one mesh: a small array of matrices
 * in the vertex shader moves them, a simple rigid body step with a few contact
 * points per shard makes them bounce, tumble and come to rest on the board.
 * Splinters and dust come along. Uses ChessDuelKit (chess-3d-duel-kit.js) for the dust.
 *
 * Cutting takes tens of milliseconds, too long for the moment of impact:
 * prepare(entry) does it ahead of time, a slice per update(), and smash() then
 * only places and shows the result.
 */
(function () {
  'use strict';

  const MAX_SHARDS = 22;
  const SPLINTERS = 80;
  const FIGURE_LIFT = 0.0012;
  const FADE_FROM = 1.35;
  const LIFE = 1.85;
  const STEP = 1 / 240;
  /* prepare() cuts in slices of this size while nothing is on screen yet. */
  const SLICE_MS = 4;

  function create(options) {
    const THREE = options.THREE;
    const group = options.group;
    const kit = window.ChessDuelKit;
    const GRAVITY = kit ? kit.GRAVITY : 9.81 / 22 * 1.2;
    const rnd = kit ? kit.random(4211) : Math.random;
    const range = (a, b) => a + (b - a) * rnd();
    const V = (x, y, z) => new THREE.Vector3(x, y, z);

    const matrices = [];
    for (let i = 0; i < MAX_SHARDS; i += 1) matrices.push(new THREE.Matrix4());
    const uniforms = { uShard: { value: matrices } };

    function patch(shader, depthOnly) {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>
          uniform mat4 uShard[${MAX_SHARDS}]; attribute float aShard; attribute float aInner; varying float vInner;`)
        .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n objectNormal = mat3(uShard[int(aShard)]) * objectNormal;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed = (uShard[int(aShard)] * vec4(transformed, 1.0)).xyz; vInner = aInner;');
      if (depthOnly) {
        /* the depth shader has no normals */
        shader.vertexShader = shader.vertexShader.replace('objectNormal = mat3(uShard[int(aShard)]) * objectNormal;', '');
        return;
      }
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vInner;')
        .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= 1.0 - vInner * 0.5;')
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, 0.92, vInner);')
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n metalnessFactor *= 1.0 - vInner * 0.85;');
    }

    const material = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, transparent: true, flatShading: false });
    material.onBeforeCompile = (shader) => patch(shader, false);
    material.customProgramCacheKey = () => 'chess-shard';
    const depth = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });
    depth.onBeforeCompile = (shader) => patch(shader, true);
    depth.customProgramCacheKey = () => 'chess-shard-depth';

    function emptyGeometry() {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(9), 3));
      g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(9), 3));
      g.setAttribute('aShard', new THREE.Float32BufferAttribute(new Float32Array(3), 1));
      g.setAttribute('aInner', new THREE.Float32BufferAttribute(new Float32Array(3), 1));
      return g;
    }
    const mesh = new THREE.Mesh(emptyGeometry(), material);
    mesh.customDepthMaterial = depth;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    mesh.visible = false;
    group.add(mesh);

    const chipGeometry = new THREE.TetrahedronGeometry(1, 0);
    const chipMaterial = new THREE.MeshStandardMaterial({ transparent: true, flatShading: true });
    const chips = new THREE.InstancedMesh(chipGeometry, chipMaterial, SPLINTERS);
    chips.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    chips.frustumCulled = false;
    chips.visible = false;
    chips.castShadow = false;
    group.add(chips);
    const chipList = [];
    for (let i = 0; i < SPLINTERS; i += 1) chipList.push({ p: V(), v: V(), axis: V(), spin: 0, angle: 0, size: 0, stretch: 1 });

    const noise = kit ? kit.noiseTexture(THREE, 64) : null;
    const dust = kit ? kit.billboards(THREE, 40, 'smoke', noise, 6) : null;
    if (dust) group.add(dust.mesh);

    let shards = [];
    let age = 0;
    let running = false;
    let floorY = 0;
    /* the set being cut or waiting for its smash */
    let job = null;

    const m4 = new THREE.Matrix4();
    const m4b = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const a = V();
    const b = V();
    const c = V();
    const r = V();
    const contact = V();
    const impulse = V();
    const UP = V(0, 1, 0);

    /* ---- cutting ---- */

    const directions = [];
    for (let i = 0; i < 72; i += 1) {
      const y = 1 - (i + 0.5) / 36;
      const ring = Math.sqrt(1 - y * y);
      directions.push(V(Math.cos(i * 2.39996) * ring, y, Math.sin(i * 2.39996) * ring));
    }

    /* The cutting functions are generators: each yield is a place to stop for this frame. */

    /* The meshes of the piece and where they stand now, in group space. Read
       at once, so a piece that moves while it is being cut stays in one piece. */
    function measure(entry) {
      group.updateWorldMatrix(true, false);
      entry.mesh.updateWorldMatrix(true, true);
      const inverse = new THREE.Matrix4().copy(group.matrixWorld).invert();
      const parts = [];
      entry.mesh.traverse((node) => {
        if (node.isMesh && node.material === entry.material) {
          parts.push({ geometry: node.geometry, world: new THREE.Matrix4().multiplyMatrices(inverse, node.matrixWorld) });
        }
      });
      return parts;
    }

    function originOf(entry) {
      group.updateWorldMatrix(true, false);
      entry.mesh.updateWorldMatrix(true, false);
      return group.worldToLocal(V(0, 0, 0).setFromMatrixPosition(entry.mesh.matrixWorld));
    }

    /* Triangles of the piece in group space, long ones split so the breaks can run anywhere. */
    function* triangles(parts) {
      const soup = [];
      for (const { geometry, world } of parts) {
        const position = geometry.getAttribute('position');
        const normal = geometry.getAttribute('normal');
        const index = geometry.index;
        const normalMatrix = new THREE.Matrix3().getNormalMatrix(world);
        const count = index ? index.count : position.count;
        const vert = (i) => {
          const k = index ? index.getX(i) : i;
          return { p: V().fromBufferAttribute(position, k).applyMatrix4(world), n: V().fromBufferAttribute(normal, k).applyMatrix3(normalMatrix).normalize() };
        };
        const mid = (u, v) => ({ p: u.p.clone().add(v.p).multiplyScalar(0.5), n: u.n.clone().add(v.n).normalize() });
        const split = (u, v, w, left) => {
          const uv = u.p.distanceTo(v.p);
          const vw = v.p.distanceTo(w.p);
          const wu = w.p.distanceTo(u.p);
          const longest = Math.max(uv, vw, wu);
          if (longest < 0.009 || left <= 0) { soup.push([u, v, w]); return; }
          if (longest === uv) { const m = mid(u, v); split(u, m, w, left - 1); split(m, v, w, left - 1); }
          else if (longest === vw) { const m = mid(v, w); split(u, v, m, left - 1); split(u, m, w, left - 1); }
          else { const m = mid(w, u); split(u, v, m, left - 1); split(m, v, w, left - 1); }
        };
        for (let i = 0; i + 2 < count; i += 3) {
          split(vert(i), vert(i + 1), vert(i + 2), 4);
          if (i % 192 === 0) yield;
        }
      }
      return soup;
    }

    function* cut(soup, count) {
      const box = new THREE.Box3();
      soup.forEach((t) => { box.expandByPoint(t[0].p); box.expandByPoint(t[1].p); box.expandByPoint(t[2].p); });
      const centre = box.getCenter(V());
      /* Seeds spread evenly: each new one is the farthest of a few random surface points. */
      const seeds = [];
      for (let i = 0; i < count; i += 1) {
        let best = null;
        let bestD = -1;
        for (let k = 0; k < 14; k += 1) {
          const t = soup[Math.floor(rnd() * soup.length)];
          const p = t[0].p.clone().lerp(t[1].p, rnd()).lerp(t[2].p, rnd() * 0.5);
          let d = Infinity;
          seeds.forEach((s) => { d = Math.min(d, s.distanceToSquared(p)); });
          if (d > bestD) { bestD = d; best = p; }
        }
        seeds.push(best);
        yield;
      }
      const cells = seeds.map(() => []);
      /* The space is bent before the cells are asked, so the breaks run in irregular lines. */
      const bend = (v) => {
        const x = v.p.x;
        const y = v.p.y;
        const z = v.p.z;
        v.w = V(x + Math.sin(y * 620 + z * 410) * 0.0019 + Math.sin(z * 1500 + y * 900) * 0.0006,
          y + Math.sin(z * 540 + x * 470) * 0.0024 + Math.sin(x * 1400 + z * 800) * 0.0007,
          z + Math.sin(x * 580 + y * 500) * 0.0019 + Math.sin(y * 1600 + x * 700) * 0.0006);
        v.seed = 0;
        let bestD = Infinity;
        for (let i = 0; i < seeds.length; i += 1) {
          const d = seeds[i].distanceToSquared(v.w);
          if (d < bestD) { bestD = d; v.seed = i; }
        }
      };
      const cross = (u, v, k) => ({ p: u.p.clone().lerp(v.p, k), n: u.n.clone().lerp(v.n, k).normalize(), w: u.w.clone().lerp(v.w, k) });
      /* The part of a polygon that is nearer to seed i than to seed j. */
      const clip = (polygon, i, j) => {
        const out = [];
        const side = polygon.map((v) => v.w.distanceToSquared(seeds[i]) - v.w.distanceToSquared(seeds[j]));
        for (let k = 0; k < polygon.length; k += 1) {
          const next = (k + 1) % polygon.length;
          const d0 = side[k];
          const d1 = side[next];
          if (d0 <= 0) out.push(polygon[k]);
          if ((d0 < 0 && d1 > 0) || (d0 > 0 && d1 < 0)) out.push(cross(polygon[k], polygon[next], d0 / (d0 - d1)));
        }
        return out;
      };
      for (let n = 0; n < soup.length; n += 1) {
        if (n % 32 === 31) yield;
        const t = soup[n];
        t.forEach((v) => { if (v.w === undefined) bend(v); });
        /* cells are convex: three corners in one cell means the whole triangle is */
        if (t[0].seed === t[1].seed && t[1].seed === t[2].seed) { cells[t[0].seed].push(t); continue; }
        for (let i = 0; i < seeds.length; i += 1) {
          let polygon = t;
          if (t[0].seed !== i) polygon = clip(polygon, i, t[0].seed);
          if (polygon.length && t[1].seed !== i && t[1].seed !== t[0].seed) polygon = clip(polygon, i, t[1].seed);
          if (polygon.length && t[2].seed !== i && t[2].seed !== t[0].seed && t[2].seed !== t[1].seed) polygon = clip(polygon, i, t[2].seed);
          for (let j = 0; j < seeds.length && polygon.length > 2; j += 1) {
            if (j !== i && j !== t[0].seed && j !== t[1].seed && j !== t[2].seed) polygon = clip(polygon, i, j);
          }
          for (let k = 2; k < polygon.length; k += 1) cells[i].push([polygon[0], polygon[k - 1], polygon[k]]);
        }
      }
      return { cells: cells.filter((cell) => cell.length), centre: centre, box: box };
    }

    function* build(cutting) {
      const position = [];
      const normal = [];
      const shard = [];
      const inner = [];
      const list = [];
      const axis = cutting.centre;
      const key = (p) => Math.round(p.x * 1e5) + ',' + Math.round(p.y * 1e5) + ',' + Math.round(p.z * 1e5);
      for (let id = 0; id < cutting.cells.length; id += 1) {
        const cell = cutting.cells[id];
        const centre = V(0, 0, 0);
        cell.forEach((t) => { centre.add(t[0].p).add(t[1].p).add(t[2].p); });
        centre.multiplyScalar(1 / (cell.length * 3));
        /* the broken inside lies towards the axis of the turned piece */
        const deep = (p) => {
          const to = V(axis.x, p.y + (axis.y - p.y) * 0.45, axis.z).sub(p);
          const d = to.length();
          const by = Math.min(0.0056, d * 0.75);
          return d > 1e-6 ? to.multiplyScalar(by / d).add(p) : p.clone();
        };
        const points = [];
        const seen = new Set();
        const push = (p, n, isInner) => {
          r.copy(p).sub(centre);
          position.push(r.x, r.y, r.z);
          normal.push(n.x, n.y, n.z);
          shard.push(id);
          inner.push(isInner);
          const corner = key(p);
          if (!seen.has(corner)) { seen.add(corner); points.push(r.clone()); }
        };
        const edges = new Map();
        for (let j = 0; j < cell.length; j += 1) {
          if (j % 48 === 47) yield;
          const t = cell[j];
          const low = [deep(t[0].p), deep(t[1].p), deep(t[2].p)];
          t.forEach((v) => push(v.p, v.n, 0));
          const n = b.copy(low[2]).sub(low[0]).cross(c.copy(low[1]).sub(low[0])).normalize().clone();
          [0, 2, 1].forEach((i) => push(low[i], n, 1));
          for (let i = 0; i < 3; i += 1) {
            const u = key(t[i].p);
            const v = key(t[(i + 1) % 3].p);
            const k = u < v ? u + '|' + v : v + '|' + u;
            if (edges.has(k)) edges.delete(k);
            else edges.set(k, [t[i].p, t[(i + 1) % 3].p, low[i], low[(i + 1) % 3]]);
          }
        }
        yield;
        /* walls along the rim of the cell close the chunk */
        edges.forEach(([p, s, dp, ds]) => {
          const n = b.copy(s).sub(p).cross(c.copy(dp).sub(p)).normalize().negate().clone();
          push(p, n, 1); push(dp, n, 1); push(s, n, 1);
          push(s, n, 1); push(dp, n, 1); push(ds, n, 1);
        });
        /* contact points: the outermost vertex in many evenly spread directions */
        const support = new Set();
        for (let n = 0; n < directions.length; n += 1) {
          if (n % 12 === 0) yield;
          const d = directions[n];
          let best = null;
          let bestD = -Infinity;
          for (let i = 0; i < points.length; i += 1) {
            const v = points[i].dot(d);
            if (v > bestD) { bestD = v; best = points[i]; }
          }
          support.add(best);
        }
        let radius = 0;
        support.forEach((p) => { radius = Math.max(radius, p.length()); });
        list.push({ points: points, centre: centre, support: Array.from(support), radius: Math.max(0.003, radius), pos: centre.clone(), vel: V(0, 0, 0), spin: V(0, 0, 0), quat: new THREE.Quaternion(), still: 0, low: 0 });
        yield;
      }
      const geometry = new THREE.BufferGeometry();
      geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
      yield;
      geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
      yield;
      geometry.setAttribute('aShard', new THREE.Float32BufferAttribute(shard, 1));
      geometry.setAttribute('aInner', new THREE.Float32BufferAttribute(inner, 1));
      return { geometry: geometry, list: list };
    }

    function* cutPiece(parts) {
      const soup = yield* triangles(parts);
      if (!soup.length) return null;
      const cutting = yield* cut(soup, 16 + Math.floor(rnd() * 6));
      const built = yield* build(cutting);
      return { geometry: built.geometry, list: built.list, centre: cutting.centre, box: cutting.box };
    }

    function start(entry) {
      drop();
      if (rnd.reset) rnd.reset(4211);
      job = { entry: entry, origin: originOf(entry), steps: cutPiece(measure(entry)), done: false, result: null };
    }

    /* Runs the cutting for about `budget` milliseconds. */
    function advance(budget) {
      const until = performance.now() + budget;
      while (!job.done) {
        const step = job.steps.next();
        if (step.done) { job.done = true; job.result = step.value; } else if (performance.now() >= until) return;
      }
    }

    /* Frees a set that was cut but never shown. */
    function drop() {
      if (job && job.result) job.result.geometry.dispose();
      job = null;
    }

    function prepare(entry) {
      if (!entry || !entry.mesh || !entry.material) return;
      if (!job || job.entry !== entry) start(entry);
    }

    /* ---- motion ---- */

    function lowest(s) {
      let low = 0;
      let best = null;
      for (let i = 0; i < s.support.length; i += 1) {
        a.copy(s.support[i]).applyQuaternion(s.quat);
        if (best === null || a.y < low) { low = a.y; best = s.support[i]; }
      }
      contact.copy(best).applyQuaternion(s.quat);
      return low;
    }

    function stepShard(s, h) {
      if (s.still > 0.12) return;
      s.vel.y -= GRAVITY * h;
      s.pos.addScaledVector(s.vel, h);
      const w = s.spin.length();
      if (w > 1e-6) s.quat.premultiply(q.setFromAxisAngle(a.copy(s.spin).multiplyScalar(1 / w), w * h)).normalize();
      const low = lowest(s);
      const depthBelow = floorY - (s.pos.y + low);
      if (depthBelow <= 0) { s.still = 0; return; }
      s.pos.y += depthBelow;
      /* impulse at the contact point: bounce, friction and tumble in one */
      const inertia = s.radius * s.radius * 0.22;
      b.copy(s.spin).cross(contact).add(s.vel);
      if (b.y < 0) {
        const rn = c.copy(contact).cross(UP).lengthSq();
        const jn = -(1 + (b.y < -0.05 ? 0.32 : 0)) * b.y / (1 + rn / inertia);
        impulse.set(-b.x, 0, -b.z);
        const slide = impulse.length();
        if (slide > 1e-7) impulse.multiplyScalar(Math.min(jn * 0.6, slide * 0.35) / slide);
        impulse.y = jn;
        s.vel.add(impulse);
        s.spin.add(c.copy(contact).cross(impulse).multiplyScalar(1 / inertia));
      }
      s.spin.multiplyScalar(Math.exp(-5 * h));
      s.vel.x *= Math.exp(-4 * h);
      s.vel.z *= Math.exp(-4 * h);
      if (s.vel.lengthSq() < 0.0002 && s.spin.lengthSq() < 4) s.still += h; else s.still = 0;
    }

    function draw() {
      const k = Math.min(1, Math.max(0, (age - FADE_FROM) / (LIFE - FADE_FROM)));
      const scale = 1 - k * k * 0.6;
      material.opacity = 1 - k * k;
      chipMaterial.opacity = 1 - k;
      for (let i = 0; i < shards.length; i += 1) {
        const s = shards[i];
        const sink = lowest(s) * (scale - 1);
        m4.compose(a.set(s.pos.x, s.pos.y - sink, s.pos.z), s.quat, b.set(scale, scale, scale));
        /* the contact points are a selection: what is drawn is checked against every corner */
        const e = m4.elements;
        let low = Infinity;
        for (let j = 0; j < s.points.length; j += 1) {
          const p = s.points[j];
          low = Math.min(low, e[1] * p.x + e[5] * p.y + e[9] * p.z);
        }
        if (e[13] + low < floorY) e[13] = floorY - low;
        matrices[i].copy(m4);
      }
      for (let i = 0; i < SPLINTERS; i += 1) {
        const p = chipList[i];
        q.setFromAxisAngle(p.axis, p.angle);
        const size = p.size * (1 - k);
        m4b.compose(p.p, q, a.set(size * p.stretch, size * 0.6, size * 0.6));
        chips.setMatrixAt(i, m4b);
      }
      chips.instanceMatrix.needsUpdate = true;
    }

    function smash(entry, dir) {
      stop();
      if (!entry || !entry.mesh || !entry.material) { drop(); return; }
      const d = dir && dir.length === 3 ? V(dir[0], dir[1], dir[2]) : dir && dir.x !== undefined ? V(dir.x, dir.y, dir.z) : V(1, 0, 0);
      d.y = 0;
      if (d.lengthSq() < 1e-9) d.set(1, 0, 0);
      d.normalize();
      prepare(entry);
      advance(Infinity);
      const cutting = job.result;
      const origin = originOf(entry);
      const moved = V(0, 0, 0).subVectors(origin, job.origin);
      job = null;
      if (!cutting) return;
      floorY = origin.y - FIGURE_LIFT + 0.0002;
      /* the piece may have moved since it was cut */
      cutting.centre.add(moved);
      cutting.box.translate(moved);
      shards = cutting.list;
      shards.forEach((piece) => { piece.centre.add(moved); piece.pos.add(moved); });
      mesh.geometry.dispose();
      mesh.geometry = cutting.geometry;
      const source = entry.material;
      material.color.copy(source.color);
      material.roughness = source.roughness;
      material.metalness = source.metalness;
      material.envMapIntensity = source.envMapIntensity;
      chipMaterial.color.copy(source.color).multiplyScalar(0.65);
      chipMaterial.roughness = 0.75;
      chipMaterial.metalness = source.metalness * 0.3;
      const centre = cutting.centre;
      const top = cutting.box.max.y - cutting.box.min.y;
      shards.forEach((s) => {
        /* away from the axis, along the blow, the top of the piece fastest */
        const high = (s.centre.y - cutting.box.min.y) / Math.max(1e-6, top);
        const out = V(s.centre.x - centre.x, 0, s.centre.z - centre.z).normalize();
        s.vel.copy(out).multiplyScalar(range(0.04, 0.12) * (0.5 + high * 0.6));
        s.vel.addScaledVector(d, range(0.01, 0.1) * (0.3 + high));
        s.vel.y = range(-0.01, 0.06) + high * 0.09;
        s.spin.set(range(-1, 1), range(-0.6, 0.6), range(-1, 1)).multiplyScalar(range(4, 13));
      });
      chipList.forEach((p) => {
        const h = rnd();
        p.p.set(centre.x + range(-0.008, 0.008), cutting.box.min.y + h * top * 0.8, centre.z + range(-0.008, 0.008));
        p.v.set(range(-1, 1), 0, range(-1, 1)).normalize().multiplyScalar(range(0.03, 0.2)).addScaledVector(d, range(0, 0.1));
        p.v.y = range(0.01, 0.2);
        p.axis.set(range(-1, 1), range(-1, 1), range(-1, 1)).normalize();
        p.spin = range(-22, 22);
        p.angle = range(0, 6);
        p.size = 0.00045 + 0.0011 * rnd() * rnd();
        p.stretch = range(1, 2.6);
      });
      if (dust) {
        const colour = new THREE.Color().copy(source.color).lerp(new THREE.Color(0x9b8872), 0.6);
        for (let i = 0; i < 34; i += 1) {
          const p = dust.pool.make();
          const ang = range(0, 6.283);
          const rise = i < 10;
          p.x = centre.x + Math.cos(ang) * 0.008; p.z = centre.z + Math.sin(ang) * 0.008;
          p.y = floorY + (rise ? range(0.004, top * 0.6) : range(0.001, 0.004));
          const out = rise ? range(0.01, 0.05) : range(0.08, 0.14);
          p.vx = Math.cos(ang) * out + d.x * 0.02; p.vz = Math.sin(ang) * out + d.z * 0.02; p.vy = range(0.004, rise ? 0.04 : 0.014);
          p.drag = 3.4; p.s0 = 0.0035; p.s1 = range(0.009, 0.016); p.life = range(0.8, 1.6); p.a = range(0.3, 0.55);
          p.rot = range(0, 6); p.spin = range(-0.8, 0.8); p.seed = rnd(); p.fade = 0.06;
          p.r = colour.r; p.g = colour.g; p.b = colour.b;
        }
        dust.material.uniforms.uFloor.value = floorY;
        dust.step(0, floorY, null);
      }
      entry.mesh.visible = false;
      age = 0;
      running = true;
      mesh.visible = true;
      chips.visible = true;
      chips.count = SPLINTERS;
      draw();
    }

    function update(dt) {
      if (job && !job.done) advance(SLICE_MS);
      if (!running) return false;
      const d = Math.min(0.05, Math.max(0, dt || 0));
      age += d;
      let left = d;
      while (left > 1e-6) {
        const h = Math.min(STEP, left);
        for (let i = 0; i < shards.length; i += 1) stepShard(shards[i], h);
        left -= h;
      }
      const keep = Math.exp(-1.2 * d);
      for (let i = 0; i < SPLINTERS; i += 1) {
        const p = chipList[i];
        p.v.y -= GRAVITY * d;
        p.v.x *= keep; p.v.z *= keep;
        p.p.addScaledVector(p.v, d);
        p.angle += p.spin * d;
        const floor = floorY + p.size * 0.6;
        if (p.p.y < floor) {
          p.p.y = floor;
          p.v.y = p.v.y < -0.04 ? -p.v.y * 0.3 : 0;
          p.v.x *= 0.6; p.v.z *= 0.6; p.spin *= 0.55;
        }
      }
      draw();
      if (dust) dust.step(d, floorY, null);
      if (age >= LIFE && (!dust || !dust.pool.count)) stop();
      else if (age >= LIFE) { mesh.visible = chips.visible = false; }
      return running;
    }

    function finish() {
      stop();
      drop();
    }

    function stop() {
      running = false;
      shards = [];
      mesh.visible = false;
      chips.visible = false;
      if (dust) dust.clear();
    }

    function warm(renderer, scene, camera) {
      if (!renderer || !scene || !camera) return;
      const before = [mesh.visible, chips.visible, dust && dust.mesh.visible];
      matrices[0].makeScale(0, 0, 0);
      m4.makeScale(0, 0, 0);
      chips.setMatrixAt(0, m4);
      chips.count = 1;
      mesh.visible = chips.visible = true;
      if (dust) {
        dust.mesh.visible = true;
        dust.mesh.geometry.instanceCount = 1;
        dust.mesh.geometry.getAttribute('iA').array.fill(0, 0, 4);
      }
      renderer.compile(scene, camera);
      renderer.render(scene, camera);
      mesh.visible = before[0];
      chips.visible = before[1];
      chips.count = SPLINTERS;
      if (dust) { dust.mesh.visible = before[2]; dust.mesh.geometry.instanceCount = dust.pool.count; }
    }

    function dispose() {
      finish();
      group.remove(mesh);
      group.remove(chips);
      mesh.geometry.dispose();
      material.dispose();
      depth.dispose();
      chips.dispose();
      chipGeometry.dispose();
      chipMaterial.dispose();
      if (dust) { group.remove(dust.mesh); dust.dispose(); }
      if (noise) noise.dispose();
    }

    return { prepare: prepare, smash: smash, update: update, finish: finish, warm: warm, dispose: dispose };
  }

  window.ChessShatter = { create: create };
})();
